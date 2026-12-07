/* Procedural low-poly city. World axes: x = u, z = v, y = height.
   All geometry is local; no models, textures, services or runtime CDN requests. */
import * as THREE from 'three';
import { OrbitControls } from './assets/vendor/OrbitControls.js';
import { WORLD_BOUNDS, FOOD_PATHS, DELIVERY_LEGS, MAP_MAX_ZOOM } from './atlas-world.js';
import { restoreJourney, CROPS } from './food-journey.js';
import { createRegionalBuilders } from './city-regions.js';
import { REGIONAL_STREETS, CITY_CIRCUITS, settlementDensity } from './landscape-layout.js';
import { streetMotion, streetPath } from './street-motion.js';
import { detailLayers } from './miniature-detail.js';

const UP = new THREE.Vector3(0, 1, 0);
const INITIAL_OFFSET = new THREE.Vector3(15, 17, 15);

export function createCityView(host, { places, stories, detail = false, compactInterior = false, onChange, onPick, onInspect, onManualCamera, onFailure = () => {}, onRestore = () => {} }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.append(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-10, 10, 8, -8, .1, 150);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false; // Pause really stops, and camera changes render on demand.
    controls.minPolarAngle = Math.PI / 8;
    controls.maxPolarAngle = Math.PI / 2.55;
    controls.minZoom = detail ? .7 : .65;
    controls.maxZoom = detail ? 2.5 : MAP_MAX_ZOOM;
    controls.enablePan = !detail;
    controls.screenSpacePanning = false;
    controls.mouseButtons.LEFT = detail ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
    controls.touches.ONE = detail ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    const ambient = new THREE.HemisphereLight('#d6ede2', '#253d42', 2.8);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight('#ffe4bd', 3.4);
    sun.position.set(-8, 20, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 85 });
    if (detail) Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -.0003;
    sun.shadow.normalBias = detail ? .004 : .035;
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#8db4d8', .8);
    fill.position.set(8, 8, -10);
    scene.add(fill);
    let world = new THREE.Group();
    scene.add(world);
    let width = 1, height = 1, alive = true, contextLost = false;
    let animations = [], emissives = [], routes, selectedPlace = null, action = 0, night = false, currentMoment = 0;
    let journey = restoreJourney();
    let foodRoutes = [], routeVisible = true;
    let launch, selectionRing, following = false, flight = null;
    let freight = null, currentLeg = null;
    const closeups = detailLayers({ group, batch, interior: detail });
    const geometries = {
        box: new THREE.BoxGeometry(1, 1, 1),
        sphere: new THREE.IcosahedronGeometry(1, 1),
        cylinder: new THREE.CylinderGeometry(1, 1, 1, detail ? 20 : 8),
        cone: new THREE.ConeGeometry(1, 1, 6),
        torus: new THREE.TorusGeometry(1, .12, 4, 20)
    };
    // A shared triangular-prism roof connects the village/suburban vocabulary
    // to the city's simple geometric architecture without tent-like cones.
    geometries.gable = new THREE.BufferGeometry();
    geometries.gable.setAttribute('position', new THREE.Float32BufferAttribute([
        -.5, -.5, -.5, .5, -.5, -.5, 0, .5, -.5,
        -.5, -.5, .5, .5, -.5, .5, 0, .5, .5
    ], 3));
    geometries.gable.setIndex([0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3]);
    geometries.gable.computeVertexNormals();
    // Plan view of a river launch: square transom, broad working deck and a
    // narrowing bow. The bevel rounds the chine where the hull meets water.
    const hullOutline = new THREE.Shape();
    hullOutline.moveTo(-.49, -.13);
    for (const [x, z] of [[-.42, -.19], [.18, -.19], [.38, -.13], [.53, 0],
        [.38, .13], [.18, .19], [-.42, .19], [-.49, .13]]) hullOutline.lineTo(x, z);
    hullOutline.closePath();
    geometries.hull = new THREE.ExtrudeGeometry(hullOutline, {
        depth: .08, bevelEnabled: true, bevelThickness: .025, bevelSize: .018, bevelSegments: 1
    });
    geometries.hull.rotateX(-Math.PI / 2);
    const materials = new Map();
    function material(color, glow = false) {
        const key = `${color}:${glow}`;
        if (!materials.has(key)) {
            const m = new THREE.MeshStandardMaterial({ color, roughness: .86, metalness: .03, flatShading: true });
            if (glow) { m.emissive.set(color); m.emissiveIntensity = night ? 1.2 : .12; emissives.push(m); }
            materials.set(key, m);
        }
        return materials.get(key);
    }
    function mesh(parent, kind, color, x, y, z, sx, sy, sz, glow = false) {
        const m = new THREE.Mesh(geometries[kind], material(color, glow));
        m.position.set(x, y, z); m.scale.set(sx, sy, sz);
        m.castShadow = kind !== 'torus'; m.receiveShadow = true;
        parent.add(m);
        return m;
    }
    const box = (g, x, y, z, w, h, d, c, glow = false) => mesh(g, 'box', c, x, y + h / 2, z, w, h, d, glow);
    function group(parent, x = 0, y = 0, z = 0) {
        const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g;
    }
    function tree(g, x, z, scale = 1, y = 0) {
        box(g, x, y, z, .045 * scale, .32 * scale, .045 * scale, '#8a7760');
        mesh(g, 'sphere', '#60896a', x, y + .4 * scale, z, .19 * scale, .25 * scale, .18 * scale);
        mesh(g, 'sphere', '#89ad7a', x - .06 * scale, y + .49 * scale, z, .13 * scale, .17 * scale, .13 * scale);
    }
    function planter(g, x, z, y = 0, w = .4) {
        box(g, x, y, z, w, .11, .22, '#ad8867');
        box(g, x, y + .11, z, w * .9, .012, .18, '#514f3e');
        for (let i = 0; i < 3; i++) mesh(g, 'sphere', '#82aa6b', x - w * .3 + i * w * .3, y + .18, z, .055, .07, .065);
    }
    function bench(g, x, z, angle = 0) {
        const b = group(g, x, 0, z); b.rotation.y = angle;
        box(b, 0, .12, 0, .48, .055, .19, '#bd9c75');
        box(b, 0, .18, -.08, .48, .15, .04, '#bd9c75');
        [-.17, .17].forEach(dx => box(b, dx, 0, 0, .035, .15, .13, '#546a63'));
    }
    function person(g, x, z, color = '#d0a58d', y = 0) {
        const a = group(g, x, y, z);
        a.userData.legs = [-.035, .035].map(dx => {
            const hip = group(a, dx, .15, 0);
            box(hip, 0, -.15, 0, .04, .15, .055, '#425b66');
            return hip;
        });
        box(a, 0, .14, 0, .12, .15, .07, color);
        mesh(a, 'sphere', '#e1bd96', 0, .345, 0, .065, .07, .06);
        mesh(a, 'sphere', '#5a5448', 0, .382, -.008, .065, .038, .057);
        const arms = [-.085, .085].map(dx => {
            const shoulder = group(a, dx, .285, 0);
            box(shoulder, 0, -.128, 0, .032, .13, .04, color);
            if (detail) mesh(shoulder, 'sphere', '#e1bd96', 0, -.135, .007, .021, .029, .021);
            return shoulder;
        });
        a.userData.arms = arms;
        if (detail) {
            for (const side of [-1, 1]) {
                box(a, side * .035, .003, .014, .049, .034, .082, '#526459');
                mesh(a, 'sphere', '#574a40', side * .023, .35, .053, .007, .008, .005);
            }
            box(a, 0, .184, .037, .094, .072, .007, '#b5b89b');
            box(a, -.027, .21, .043, .03, .026, .006, color);
        }
        return a;
    }
    function robot(g, x, z, y = 0) {
        const r = group(g, x, y, z);
        box(r, 0, .035, 0, .16, .13, .19, '#bdd3c3');
        box(r, 0, .12, -.01, .14, .075, .14, '#deeadb');
        box(r, 0, .145, .065, .09, .033, .012, '#26494e');
        [-.028, .028].forEach(dx => box(r, dx, .155, .073, .014, .009, .005, '#9de7db', true));
        [-.09, .09].forEach(dx => mesh(r, 'cylinder', '#34484c', dx, .04, 0, .035, .022, .035).rotation.z = Math.PI / 2);
        if (detail) {
            box(r, 0, .117, 0, .17, .012, .195, '#617c72');
            for (const x of [-.064, .064]) box(r, x, .06, .099, .018, .025, .011, '#e3be80', true);
            for (const z of [-.05, -.022, .006]) box(r, .081, .081, z, .006, .029, .012, '#577169');
            mesh(r, 'cylinder', '#6e8979', -.04, .21, -.04, .012, .035, .012);
        }
        return r;
    }
    function table(g, x, z, w = .65, d = .4, y = 0) {
        box(g, x, y + .22, z, w, .045, d, '#c5aa82');
        [-1, 1].forEach(dx => [-1, 1].forEach(dz => box(g, x + dx * (w / 2 - .05), y, z + dz * (d / 2 - .05), .035, .24, .035, '#697b6a')));
    }
    function lamp(g, x, z) {
        box(g, x, 0, z, .025, .65, .025, '#78948a');
        box(g, x + .05, .65, z, .13, .035, .075, '#ffe0a0', true);
    }
    function building(g, x, z, h, color, variant = .5) {
        closeups.add(group(g, x, 0, z), layer => {
            for (let floor = .2; floor < h - .1; floor += .24) {
                box(layer, 0, floor - .024, .354, .61, .018, .035, '#99a995');
                box(layer, .342, floor - .024, 0, .035, .018, .62, '#83988b');
            }
            box(layer, -.27, .08, -.354, .022, h - .08, .022, '#91a497');
            box(layer, .044, .11, .366, .014, .067, .013, '#d5c29a');
        });
        box(g, x, 0, z, .66, h, .68, color);
        box(g, x, h, z, .7, .045, .72, '#82998a');
        for (let y = .2; y < h - .1; y += .24) {
            for (const dx of [-.2, 0, .2]) {
                box(g, x + dx, y, z + .345, .085, .085, .012, '#c3c9a0', true);
                box(g, x + .336, y, z + dx, .012, .085, .085, '#9bbdb2', true);
            }
        }
        if (variant < .35) {
            for (let i = 0; i < 3; i++) {
                const panel = box(g, x - .2 + i * .2, h + .06, z, .16, .018, .43, '#365e74');
                panel.rotation.x = -.15;
            }
        } else if (variant < .7) {
            planter(g, x - .14, z - .15, h + .045, .28);
            planter(g, x + .14, z + .15, h + .045, .28);
        } else box(g, x, h + .045, z, .28, .16, .3, '#648379');
        box(g, x, 0, z + .35, .16, .26, .02, '#29454a');
        if (variant > .46) {
            box(g, x, .27, z + .385, .34, .034, .09, '#c6ac82');
            box(g, x, .015, z + .39, .25, .025, .09, '#9aab99');
        }
    }
    // Batch static decoration by shared geometry/material, while keeping people,
    // vehicles and selectable landmarks separate for animation and raycasting.
    function batch(root) {
        root.updateMatrixWorld(true);
        const inverse = root.matrixWorld.clone().invert();
        const batches = new Map();
        root.traverse(o => {
            if (!o.isMesh) return;
            for (let parent = o; parent && parent !== root; parent = parent.parent) {
                if (parent.userData.dynamic) return;
            }
            const key = `${o.geometry.uuid}:${o.material.uuid}`;
            if (!batches.has(key)) batches.set(key, []);
            batches.get(key).push(o);
        });
        for (const meshes of batches.values()) {
            if (meshes.length < 2) continue;
            const first = meshes[0];
            const instanced = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);
            instanced.castShadow = first.castShadow; instanced.receiveShadow = true;
            meshes.forEach((o, i) => {
                instanced.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
                o.removeFromParent();
            });
            instanced.computeBoundingSphere();
            root.add(instanced);
        }
    }
    // Each destination occupies a street-grid lot. Only the detail view
    // constructs furniture, people and the animated interior.
    function cityFrontage(parent, place) {
        const g = group(parent, place.u, 0, place.v);
        if (place.id === 'garden') g.rotation.y = Math.PI;
        g.userData.pick = { type: 'place', item: place };
        const { id, color } = place;
        const [height, walls] = {
            kitchen: [1.05, '#ae8569'], workshop: [1.32, '#798a89'],
            transit: [.73, '#788d84'], garden: [1.14, '#879c82'],
            commons: [1.22, '#a38d81'], care: [1.52, '#a7ad95']
        }[id];
        const glass = '#759e9b';
        box(g, 0, 0, 0, .81, height, .71, walls);
        box(g, 0, height, 0, .84, .045, .75, '#a8b29e');
        // A glazed entrance, shopfront and upper windows on all four faces.
        box(g, 0, .02, .362, .165, .34, .018, '#3c5958');
        for (const side of [-1, 1]) {
            box(g, side * .24, .105, .361, .205, .225, .016, glass, true);
            for (let y = .49; y < height - .16; y += .33) {
                for (const offset of [-.205, .205]) {
                    box(g, offset, y, side * .358, .24, .14, .012, glass, true);
                    box(g, side * .408, y, offset, .012, .14, .17, glass, true);
                }
            }
        }
        if (id === 'kitchen') {
            for (let i = 0; i < 7; i++) {
                const stripe = box(g, (i - 3) * .105, .37, .38, .105, .03, .083, i % 2 ? '#e1cea3' : '#b76f52');
                stripe.rotation.x = .17;
            }
            box(g, -.23, height + .045, -.17, .14, .27, .14, '#897464');
            box(g, -.23, height + .315, -.17, .19, .035, .19, '#a89b83');
        } else if (id === 'workshop') {
            for (const x of [-.25, 0, .25]) {
                mesh(g, 'gable', '#7c9c9c', x, height + .135, 0, .25, .18, .68);
            }
            box(g, -.23, .03, .376, .28, .32, .015, '#5a736c');
            for (const y of [.1, .18, .26]) box(g, -.23, y, .386, .26, .014, .01, '#96a39a');
        } else if (id === 'garden') {
            box(g, 0, height + .045, -.05, .6, .19, .48, glass);
            mesh(g, 'gable', '#aaccb7', 0, height + .355, -.05, .64, .24, .51);
            for (const x of [-.28, 0, .28]) box(g, x, height + .045, .196, .018, .19, .015, '#d0d4b6');
        } else if (id === 'transit') {
            const tower = group(g, -.235, height + .045, -.12);
            box(tower, 0, 0, 0, .235, .39, .23, walls);
            const face = mesh(tower, 'cylinder', '#e9dfbf', 0, .26, .121, .09, .016, .09);
            face.rotation.x = Math.PI / 2;
            box(tower, 0, .25, .135, .012, .075, .01, '#475a51');
            box(tower, .025, .25, .135, .06, .012, .01, '#475a51');
        } else if (id === 'commons') {
            mesh(g, 'gable', '#8a7d73', 0, height + .19, 0, .84, .29, .75);
            for (const x of [-.32, -.145, .145, .32]) box(g, x, .02, .387, .04, .4, .05, '#c5b699');
        } else {
            // A stepped upper floor gives the clinic a planted roof terrace.
            box(g, 0, height + .045, -.1, .68, .36, .42, walls);
            box(g, 0, height + .405, -.1, .7, .035, .45, '#97a794');
            box(g, 0, height + .14, .115, .49, .14, .012, glass, true);
            for (const x of [-.22, .22]) planter(g, x, .245, height + .045, .21);
        }
        if (id !== 'kitchen') box(g, 0, .39, .38, id === 'transit' ? .8 : .46, .04, .085, color);
        closeups.add(g, layer => {
            for (const side of [-1, 1]) {
                box(layer, side * .24, .203, .376, .212, .012, .013, '#e1d2af');
                box(layer, side * .24, .103, .377, .013, .227, .012, '#cfbea0');
                box(layer, side * .24, .08, .374, .234, .025, .04, '#ad9c7e');
            }
            box(layer, .052, .12, .378, .014, .085, .016, '#c8ae7d');
            box(layer, -.36, .035, -.355, .023, height, .023, '#89998a');
            if (id === 'kitchen') {
                for (const x of [-.29, .29]) {
                    box(layer, x, .305, .392, .016, .082, .045, '#746952');
                    box(layer, x, .019, .393, .13, .087, .055, '#b18a68');
                    mesh(layer, 'sphere', '#86a377', x, .13, .393, .073, .046, .046);
                }
            }
        });
        batch(g);
        return g;
    }
    function pavilion(parent, place, large = false) {
        if (place.region) return regional.landmark(parent, place, large);
        if (!large) return cityFrontage(parent, place);
        const g = group(parent);
        g.userData.pick = { type: 'place', item: place };
        const c = place.color, id = place.id;
        box(g, 0, -.025, 0, 1.55, .07, 1.35, '#789387');
        box(g, 0, .05, -.53, 1.5, .62, .075, '#41665e');
        box(g, -.72, .05, 0, .06, .62, 1.1, '#628579');
        // The roof and front wall are omitted inside the scene viewer.
        box(g, 0, .69, -.48, 1.58, .08, .24, c);
        let pot = null, fabric = null;
        const diners = [], servings = [];
        if (id === 'kitchen') {
            box(g, -.39, .06, -.33, .46, .32, .28, '#dbd0ae');
            box(g, -.39, .38, -.33, .5, .035, .31, '#668279');
            pot = group(g, -.4, .46, -.33);
            mesh(pot, 'cylinder', '#71847e', 0, 0, 0, .105, .105, .105);
            mesh(pot, 'cylinder', '#aa7353', 0, .055, 0, .096, .008, .096);
            mesh(pot, 'torus', '#bfc7b4', 0, .057, 0, .101, .101, .039).rotation.x = Math.PI / 2;
            for (const x of [-.123, .123]) box(pot, x, .024, 0, .045, .019, .032, '#495c54');
            for (const x of [-.49, -.37, -.25]) mesh(g, 'cylinder', '#53665d', x, .33, -.18, .025, .016, .025).rotation.x = Math.PI / 2;
            box(g, .12, .48, -.46, .69, .027, .14, '#b09271');
            for (let i = 0; i < 4; i++) {
                const x = -.12 + .14 * i;
                mesh(g, 'cylinder', ['#bc956b', '#91a087'][i % 2], x, .563, -.46, .044, .11, .044);
                mesh(g, 'cylinder', '#e0ceaa', x, .626, -.46, .046, .018, .046);
            }
            table(g, .17, .2, .85, .36);
            for (let i = 0; i < 3; i++) {
                mesh(g, 'cylinder', '#f3dfb5', -.12 + i * .28, .275, .2, .075, .012, .075);
                const guest = person(g, -.12 + i * .28, .48, ['#ba8a75', '#91b3a0', '#ada4c5'][i]);
                guest.rotation.y = Math.PI + (i - 1) * .15;
                guest.userData.arms[1].userData.dynamic = true;
                diners.push(guest);
            }
            person(g, -.1, -.24, '#c9ad7a').rotation.y = -1.85;
        } else if (id === 'workshop') {
            table(g, 0, .05, .92, .48);
            box(g, -.085, .27, .05, .17, .014, .22, '#99a9bf');
            fabric = group(g, 0, .284, .05);
            box(fabric, .085, 0, 0, .17, .012, .22, '#afb7d5');
            for (const z of [-.092, .092]) box(fabric, .085, .012, z, .16, .003, .009, '#e5dac2');
            for (const x of [-.28, .34]) {
                mesh(g, 'cylinder', '#a88967', x, .324, -.08, .037, .09, .037);
                for (const y of [.288, .358]) mesh(g, 'cylinder', '#d2bc96', x, y, -.08, .046, .009, .046);
            }
            for (let i = 0; i < 4; i++) box(g, -.45 + i * .28, .27, -.47, .1, .08 + i * .025, .08, ['#d6a875', '#b2cdb1'][i % 2]);
            person(g, -.38, .4, '#b5b4d5');
            person(g, .4, -.12, '#8eb5a0');
        } else if (id === 'transit') {
            const canopy = box(g, -.28, .72, -.15, .75, .055, .65, c);
            canopy.rotation.z = -.07;
            box(g, -.55, .06, -.15, .035, .65, .035, '#b2cbbb');
            bench(g, -.25, -.28);
            box(g, .57, .06, -.4, .14, .47, .05, '#d3d8b5');
            box(g, .57, .28, -.365, .1, .18, .012, '#345c61');
            person(g, -.3, .3, '#c4a0b9');
        } else if (id === 'garden') {
            for (let i = 0; i < 3; i++) {
                planter(g, -.35, -.27 + i * .32, .06, .6);
                planter(g, .35, -.27 + i * .32, .06, .45);
            }
            person(g, -.55, .5, '#c7b784');
            box(g, .63, .06, -.34, .15, .36, .18, '#80adac');
        } else if (id === 'commons') {
            table(g, -.25, .08, .65, .36);
            bench(g, -.25, .43);
            box(g, .4, .06, -.2, .38, .12, .46, c);
            [-.2, .2, .53].forEach((x, i) => person(g, x, i % 2 ? .35 : -.25, ['#d5a383', '#99bca6', '#b5a5cb'][i]));
            for (let i = 0; i < 5; i++) mesh(g, 'sphere', '#ffe0a0', -.6 + i * .3, .8 + Math.sin(i) * .04, -.4, .025, .025, .025, true);
        } else {
            bench(g, -.35, .14);
            tree(g, -.5, -.3, .9, .06);
            person(g, -.3, .38, '#ad9ec0');
            person(g, .1, .3, '#8eb5a0');
            box(g, .49, .06, -.39, .26, .38, .2, '#eee1b8');
            box(g, .49, .27, -.28, .16, .04, .015, '#9db89e');
        }
        const helper = robot(g, .55, .25, .06);
        const arm = group(g, -.58, .39, -.32);
        helper.userData.dynamic = true; arm.userData.dynamic = true;
        if (pot) pot.userData.dynamic = true;
        if (fabric) fabric.userData.dynamic = true;
        if (id === 'commons') g.children.filter(o => o.userData.arms).forEach(o => { o.userData.dynamic = true; });
        let poseArm;
        if (pot) {
            // Two rigid links meet at a raised elbow; the wrist stays on the
            // left handle throughout the lift, pour and return.
            const shoulder = new THREE.Vector3(-.62, .56, -.33);
            const wrist = new THREE.Vector3(), elbow = new THREE.Vector3(), axis = new THREE.Vector3();
            const pin = (r, color) => mesh(arm, 'sphere', color, 0, 0, 0, r, r, r);
            arm.position.set(0, 0, 0);
            box(arm, shoulder.x, .39, shoulder.z, .092, .17, .09, '#718679');
            pin(.05, c).position.copy(shoulder);
            const hinge = pin(.047, '#799184'), grip = pin(.025, '#4a6860');
            const links = [c, '#bcccb7'].map(color => mesh(arm, 'cylinder', color, 0, 0, 0, .024, 1, .024));
            function link(part, a, b) {
                part.position.lerpVectors(a, b, .5);
                axis.subVectors(b, a);
                part.scale.y = axis.length();
                part.quaternion.setFromUnitVectors(UP, axis.normalize());
            }
            poseArm = () => {
                wrist.set(-.124, .033, 0).applyQuaternion(pot.quaternion).add(pot.position);
                axis.subVectors(wrist, shoulder);
                const rise = Math.sqrt(Math.max(0, .34 ** 2 - axis.lengthSq() / 4));
                axis.normalize();
                elbow.copy(UP).addScaledVector(axis, -axis.y).normalize().multiplyScalar(rise)
                    .addScaledVector(shoulder, .5).addScaledVector(wrist, .5);
                link(links[0], shoulder, elbow); link(links[1], elbow, wrist);
                hinge.position.copy(elbow); grip.position.copy(wrist);
            };
        } else if (id === 'workshop') {
            box(arm, 0, 0, 0, .07, .2, .07, c);
            box(arm, .11, .16, 0, .25, .05, .05, '#c5d9cd');
        }
        const result = group(g);
        result.userData.dynamic = true;
        const delivered = id === 'kitchen' ? regional.crate(g, .55, -.28, .06) : null;
        if (delivered) delivered.userData.dynamic = true;
        if (id === 'kitchen') {
            for (let i = 0; i < 3; i++) {
                const dish = group(result, -.12 + i * .28, .283, .2);
                const toast = group(dish);
                box(toast, 0, 0, 0, .093, .018, .078, '#ad794c');
                box(toast, 0, .018, 0, .082, .005, .067, '#ddbd81');
                const bowl = group(dish);
                mesh(bowl, 'sphere', '#94aaa0', 0, .021, 0, .059, .028, .059);
                mesh(bowl, 'cylinder', '#c6ac7c', 0, .045, 0, .053, .008, .053);
                mesh(bowl, 'torus', '#ded4b4', 0, .049, 0, .054, .054, .022).rotation.x = Math.PI / 2;
                const garnish = group(dish);
                for (const dx of [-.023, .003, .026]) mesh(garnish, 'sphere', '#c67850', dx, 0, dx * .52, .019, .009, .016);
                servings.push({ dish, toast, bowl, garnish });
            }
        } else if (id === 'garden') {
            for (let i = 0; i < 5; i++) mesh(result, 'sphere', '#acdfe2', .04, .2 + i * .045, -.14 + i * .025, .016, .025, .016);
        } else if (id === 'care') {
            box(result, .3, .09, .3, .12, .12, .1, '#d7ba86');
            box(result, .3, .21, .3, .055, .035, .025, '#b8b699');
        } else if (id === 'commons') {
            for (let i = 0; i < 3; i++) box(result, .3 + i * .1, .38 + i * .07, -.2, .035, .1, .035, '#e6c8b8');
        }
        animations.push(t => {
            const progress = action || (id === 'kitchen' && journey.served ? 1 : 0);
            if (delivered) {
                delivered.visible = journey.dispatched;
                delivered.userData.produce.forEach(o => { o.material = material(CROPS[journey.crop].color); o.visible = !journey.served; });
            }
            helper.position.x = id === 'garden' ? .68 - Math.max(0, progress) * .64 : .68 - Math.max(0, progress) * .08;
            helper.position.z = .4 - Math.max(0, progress) * .55;
            if (!pot) arm.rotation.z = -progress * .8;
            result.visible = progress > .25;
            if (pot) {
                const phase = THREE.MathUtils.smoothstep;
                const lift = phase(progress, .04, .28) - phase(progress, .81, 1);
                const reach = phase(progress, .2, .45) - phase(progress, .72, .9);
                const tilt = phase(progress, .39, .54) - phase(progress, .65, .76);
                pot.position.set(-.4 + .28 * reach, .46 + .2 * lift, -.33 + .4 * reach);
                pot.rotation.z = -.44 * tilt;
                poseArm();
                servings.forEach(({ dish, toast, bowl, garnish }, i) => {
                    dish.visible = progress >= .5 + i * .07;
                    toast.visible = journey.meal === 0;
                    bowl.visible = !toast.visible;
                    garnish.position.y = toast.visible ? .029 : .055;
                    garnish.children.forEach(o => { o.material = material(CROPS[journey.crop].color); });
                    const reach = phase(progress, .48 + i * .07, .73 + i * .07);
                    diners[i].userData.arms[1].rotation.x = -.83 * reach;
                });
            }
            if (fabric) {
                const fold = THREE.MathUtils.smoothstep(progress, .14, .86);
                fabric.rotation.z = Math.PI * fold;
                fabric.position.y = .284 + .014 * fold;
            }
            if (id === 'care') result.position.z = .3 - Math.max(0, progress) * .3;
            if (id === 'garden') helper.rotation.y = progress * 2;
            if (id === 'commons') g.children.filter(o => o.userData.arms).forEach((o, i) => { o.rotation.y = Math.sin(t + i) * .2 * progress; });
        });
        batch(g);
        return g;
    }
    function shuttle(g, color = '#a6c5bd') {
        const s = group(g);
        box(s, 0, .07, 0, .55, .17, .24, color);
        box(s, -.04, .24, 0, .38, .11, .22, '#cadbd0');
        box(s, .01, .25, .116, .27, .07, .008, '#385968');
        for (const x of [-.18, .18]) for (const z of [-.13, .13]) {
            const w = mesh(s, 'cylinder', '#2f4247', x, .055, z, .055, .035, .055);
            w.rotation.x = Math.PI / 2;
        }
        return s;
    }
    function streetStory(parent, story) {
        const elevation = (story.z || 0) / 46;
        const base = group(parent, story.u, 0, story.v);
        base.userData.pick = { type: 'story', item: story };
        if (elevation) building(base, 0, 0, elevation, '#42675e', .5);
        const g = group(base, 0, elevation, 0);
        box(g, 0, 0, 0, .95, .035, .8, '#667c69');
        const kind = story.kind;
        if (['cafe', 'bakery', 'market'].includes(kind)) {
            table(g, 0, 0, .7, .32);
            box(g, 0, .62, -.08, .86, .04, .55, story.color);
            [-.35, .35].forEach(x => box(g, x, 0, -.25, .025, .64, .025, '#899f8b'));
            if (kind === 'market') for (let i = 0; i < 3; i++) planter(g, -.22 + i * .22, 0, .27, .18);
            else mesh(g, 'cylinder', '#e5d3a8', .1, .3, 0, .045, .07, .045);
        } else if (['roof', 'rain'].includes(kind)) {
            planter(g, -.2, -.15); planter(g, .22, .18);
            if (kind === 'rain') mesh(g, 'cylinder', '#7daaa2', .22, .2, -.18, .14, .4, .14);
        } else if (kind === 'books') {
            box(g, -.1, 0, -.1, .45, .48, .17, '#bcaa83');
            for (let i = 0; i < 6; i++) box(g, -.26 + i * .06, .18, .001, .04, .19, .07, ['#9cb7bb', '#c89787', '#d6c79d'][i % 3]);
        } else if (kind === 'bus') {
            const bus = shuttle(g, story.color); bus.position.z = -.12;
            bench(g, -.1, .25);
        } else if (kind === 'dock') {
            box(g, 0, .04, 0, .85, .06, .52, '#a58c6c');
            box(g, -.14, .1, 0, .2, .18, .2, '#c1a37c');
        } else if (kind === 'laundry') {
            [-.33, .33].forEach(x => box(g, x, 0, 0, .02, .57, .02, '#b9c5ad'));
            box(g, 0, .56, 0, .7, .012, .012, '#d5d3b0');
            [-.2, 0, .2].forEach((x, i) => box(g, x, .33, 0, .13, .22, .015, ['#9ebfd1', '#ded5ad', '#aaadce'][i]));
        } else {
            table(g, 0, -.12, .48, .34);
            bench(g, 0, .28);
            if (kind === 'chess') for (let i = 0; i < 4; i++) box(g, -.12 + i * .08, .27, -.12, .025, .04, .025, i % 2 ? '#34463f' : '#e9dab2');
            if (kind === 'music') box(g, .25, .03, -.1, .15, .22, .14, '#4b505c');
            if (kind === 'repair') box(g, 0, .27, -.12, .17, .12, .1, '#728e89');
        }
        person(g, -.27, .23, '#cead8d', .035);
        robot(g, .29, .24, .035);
        batch(base);
        return base;
    }
    function riverLaunch(parent, x, waterline, z) {
        const boat = group(parent, x, waterline, z);
        mesh(boat, 'hull', '#385f61', 0, .008, 0, 1, 1, 1);
        mesh(boat, 'hull', '#c1a27a', 0, .11, 0, .97, .24, .94);
        for (const side of [-1, 1]) {
            box(boat, -.1, .079, side * .203, .59, .018, .01, '#dfbf8b');
            for (const dx of [-.31, .14]) {
                mesh(boat, 'sphere', '#404f50', dx, .082, side * .204, .028, .054, .021);
            }
        }
        // Low wheelhouse leaves room under the bridges and forward of the
        // cabin for a produce crate to be lowered at the exchange.
        box(boat, -.235, .133, 0, .31, .145, .275, '#ddd2af');
        box(boat, -.076, .18, 0, .012, .079, .21, '#53777b');
        for (const side of [-1, 1]) for (const dx of [-.31, -.17]) {
            box(boat, dx, .18, side * .14, .102, .073, .01, '#53777b');
        }
        box(boat, -.235, .278, 0, .35, .027, .31, '#859b89');
        for (const dx of [-.09, .035, .16, .285]) {
            box(boat, dx, .136, 0, .008, .005, .29, '#927c61');
        }
        for (const dz of [-.09, .09]) mesh(boat, 'cylinder', '#506366', .31, .155, dz, .022, .046, .022);
        const ring = mesh(boat, 'torus', '#cf815c', -.23, .312, 0, .072, .072, .045);
        ring.rotation.x = Math.PI / 2;
        closeups.add(boat, layer => {
            for (const side of [-1, 1]) {
                for (const x of [-.4, -.16, .09, .27]) {
                    mesh(layer, 'cylinder', '#b9c1ae', x, .19, side * .154, .008, .11, .008);
                }
                box(layer, -.065, .24, side * .154, .68, .012, .014, '#d0cbb0');
                box(layer, -.29, .31, side * .12, .034, .022, .027, side > 0 ? '#c78164' : '#82ae94');
            }
            for (let i = 0; i < 3; i++) {
                mesh(layer, 'torus', '#b59971', .31, .147 + i * .006, .006, .041, .032, .027).rotation.x = Math.PI / 2;
            }
        });
        return boat;
    }
    const regional = createRegionalBuilders({
        group, box, mesh, tree, planter, bench, person, robot, table, lamp, building, riverLaunch, batch, material, near: closeups.add,
        animate: fn => animations.push(fn), getAction: () => action,
        getJourney: () => journey, boatAway: () => ['water', 'unload', 'porter'].includes(currentLeg), isDetail: detail
    });
    function routeLine(parent, points, color, crossesBridge) {
        const g = group(parent);
        for (let i = 1; i < points.length; i++) {
            const [ax, az] = points[i - 1], [bx, bz] = points[i];
            const distance = Math.hypot(bx - ax, bz - az);
            for (let d = .1; d < distance; d += .28) {
                const t = d / distance;
                const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
                const height = crossesBridge && Math.abs(x - 9) < .2 ? .432 * THREE.MathUtils.clamp((1.88 - Math.abs(z - .62)) / .98, 0, 1) : 0;
                const line = box(g, x, .056 + height, z, .14, .007, .025, color, true);
                line.rotation.y = -Math.atan2(bz - az, bx - ax);
            }
        }
        batch(g);
        return g;
    }
    function syncFoodRoutes() {
        foodRoutes.forEach((route, index) => {
            route.visible = routeVisible && journey.active;
            const complete = index === 0 ? journey.packed : journey.dispatched;
            route.traverse(o => { if (o.isMesh) o.material = material(complete ? '#a4ddaf' : '#edce85', true); });
        });
    }
    function makeAtlas() {
        const ground = group(world);
        const width = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
        const depth = WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ;
        const center = (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) / 2;
        box(ground, center, -.4, 0, width, .38, depth, '#5f765c');
        // A single softly colored surface replaces the old dark city rectangle
        // and the five contrasting district-sized panels.
        geometries.terrain = new THREE.PlaneGeometry(width, depth, width * 2, depth * 2);
        geometries.terrain.rotateX(-Math.PI / 2);
        geometries.terrain.translate(center, 0, 0);
        const vertices = geometries.terrain.attributes.position;
        const colors = [];
        const rural = new THREE.Color('#526f4e'), urban = new THREE.Color('#526b61');
        for (let i = 0; i < vertices.count; i++) {
            const x = vertices.getX(i), z = vertices.getZ(i);
            const color = rural.clone().lerp(urban, Math.pow(settlementDensity(x, z), .7));
            color.multiplyScalar(1 + Math.sin(x * .7 + z * .4) * .025);
            colors.push(color.r, color.g, color.b);
        }
        geometries.terrain.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        const terrainMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
        materials.set('terrain', terrainMaterial);
        const surface = new THREE.Mesh(geometries.terrain, terrainMaterial);
        surface.position.y = -.004; surface.receiveShadow = true;
        ground.add(surface);
        regional.landscape(ground, places, stories);
        box(ground, -4.04, .055, -.09, .58, .07, .4, '#ae9674');
        for (const dx of [-.22, .22]) mesh(ground, 'cylinder', '#6e7869', -4.04 + dx, .12, .055, .027, .09, .027);
        // Keep the canal uninterrupted by streets; its surface uses real depth.
        box(ground, center, .025, .62, width - .05, .015, 1.48, '#427d83');
        for (let x = WORLD_BOUNDS.minX + .5; x < WORLD_BOUNDS.maxX - .2; x += .8) {
            box(ground, x, .043, .25 + (Math.floor(x) % 3) * .15, .35, .006, .012, '#7caaa0');
        }
        // Bridges join the same bank streets used by the settlement network.
        for (const x of [-4.5, -.5, 4.5, -11.5, 9]) {
            box(ground, x, .39, .62, .44, .08, 1.8, '#a5b39a');
            for (const side of [-1, 1]) {
                const ramp = box(ground, x, .215, .62 + side * 1.39, .44, .06, 1.08, '#a5b39a');
                ramp.rotation.x = side * Math.atan2(.43, .98);
                for (const offset of [-.16, .16]) box(ground, x + offset, .035, .62 + side * .77, .075, .355, .12, '#7e9284');
            }
            for (const dx of [-.23, .23]) {
                box(ground, x + dx, .47, .62, .018, .12, 1.8, '#bcd1b8');
            }
        }
        for (const z of [-.2, 1.43]) {
            for (let x = WORLD_BOUNDS.minX + .5; x < WORLD_BOUNDS.maxX; x++) {
                const urbanBank = Math.abs(x) < 7.5;
                box(ground, x, .035, z, .99, urbanBank ? .05 : .025, urbanBank ? .09 : .13, urbanBank ? '#a0ad93' : '#82936d');
                if (urbanBank && Math.floor(x) % 2 === 0) lamp(ground, x + .32, z + (z < 0 ? -.14 : .14));
            }
        }
        batch(ground);
        places.forEach(place => pavilion(world, place));
        stories.forEach(story => streetStory(world, story));
        routes = group(world);
        for (const z of [-1.5, 2.5, 4.5]) for (let x = -6.7; x < 7; x += .38) box(routes, x, .028, z, .15, .008, .025, '#c5bf87', true);
        batch(routes);
        geometries.selection = new THREE.RingGeometry(.96, 1, 48).rotateX(-Math.PI / 2);
        foodRoutes = FOOD_PATHS.map((points, i) => {
            const route = routeLine(world, points, '#edce85', i === 0);
            const stops = i === 0 ? ['farm', 'riverside'] : ['kitchen'];
            for (const id of stops) {
                const place = places.find(p => p.id === id);
                const radius = place.region ? 1.8 : .61;
                const ring = mesh(route, 'selection', '#edce85', place.u, .055, place.v, radius, 1, radius, true);
                ring.castShadow = false;
                ring.raycast = () => {};
            }
            return route;
        });
        syncFoodRoutes();
        // A country cart and a local suburban shuttle connect the outer districts.
        const countryCart = shuttle(world, '#c8b78b');
        const farmLane = streetMotion(REGIONAL_STREETS.find(street => street.id === 'farm-lane').points, { closed: false });
        animations.push(t => {
            const p = farmLane(t + 7, .13);
            countryCart.position.set(p.x, .04, p.z); countryCart.rotation.y = p.angle;
        });
        const localBus = shuttle(world, '#c4d2b7');
        const suburbanLane = streetMotion(REGIONAL_STREETS.find(street => street.id === 'suburban-avenue').points);
        animations.push(t => {
            const p = suburbanLane(t + 25, .16);
            localBus.position.set(p.x, .04, p.z); localBus.rotation.y = p.angle;
        });
        for (let i = 0; i < CITY_CIRCUITS.length; i++) {
            const car = shuttle(world, i % 2 ? '#9ebeb3' : '#d6bc91');
            car.scale.setScalar(.68);
            const circuit = streetMotion(CITY_CIRCUITS[i]);
            animations.push(t => {
                const p = circuit(t + i * 5, .18 + .012 * (i % 3));
                car.position.set(p.x, .038, p.z); car.rotation.y = p.angle;
            });
        }
        for (let i = 0; i < 24; i++) {
            const walker = person(world, 0, 0, ['#d6b08f', '#a9c2ad', '#b7aaca'][i % 3]);
            const z = i % 2 ? -1.22 : 2.22;
            const walk = streetMotion([[-6.75, z], [6.75, z]], { closed: false });
            walker.scale.setScalar(.85);
            animations.push(t => {
                const p = walk(t + i * 13.7, .09 + .006 * (i % 4));
                const stride = Math.sin(t * (3.9 + .12 * (i % 4)) + i) * p.pace;
                walker.position.set(p.x, .025 + .009 * Math.abs(stride), z);
                walker.rotation.y = p.angle + Math.PI / 2;
                walker.userData.legs.forEach((leg, j) => { leg.rotation.x = (j ? 1 : -1) * stride * .28; });
                walker.userData.arms.forEach((arm, j) => { arm.rotation.x = (j ? -1 : 1) * stride * .22; });
            });
        }
        const boat = riverLaunch(world, 0, .04, .62);
        launch = boat;
        boat.userData.pick = { type: 'boat', item: { short: 'River launch', title: 'River launch', color: '#d9c592' } };
        selectionRing = mesh(world, 'selection', '#e3c488', 0, .058, 0, 1, 1, 1, true);
        selectionRing.visible = false;
        selectionRing.castShadow = false;
        selectionRing.raycast = () => {};
        regional.crate(boat, .12, 0, .14).scale.setScalar(.85);
        batch(boat);
        const wake = group(world);
        for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
            const ripple = mesh(wake, 'sphere', '#83aaa2', -.53 - i * .19, 0, side * (.13 + i * .045), .095, .004, .014);
            ripple.rotation.y = side * .21;
        }
        batch(wake);
        const west = WORLD_BOUNDS.minX + 1.6, east = WORLD_BOUNDS.maxX - 1.6;
        const run = east - west, radius = .24, leg = run + Math.PI * radius;
        animations.push(t => {
            const distance = (t * .18 - west) % (2 * leg);
            const sign = distance < leg ? 1 : -1;
            const along = distance % leg;
            const turn = Math.max(0, along - run) / radius;
            const x = sign > 0 ? west + Math.min(along, run) : east - Math.min(along, run);
            boat.position.set(x + sign * radius * Math.sin(turn), .039 + .004 * Math.sin(t * 1.5), .62 - sign * radius * Math.cos(turn));
            boat.rotation.y = (sign > 0 ? 0 : Math.PI) - turn;
            boat.rotation.x = .013 * Math.sin(t * 1.3);
            wake.position.set(boat.position.x, .049, boat.position.z);
            wake.rotation.y = boat.rotation.y;
            wake.scale.x = 1 + .07 * Math.sin(t * 2);
        });
    }
    function clearWorld() {
        closeups.clear();
        world.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
        world.removeFromParent();
        world = new THREE.Group(); scene.add(world); animations = []; routes = null; foodRoutes = [];
    }
    function setPlace(place) {
        clearWorld();
        selectedPlace = place; action = 0; currentMoment = 0;
        const decor = group(world);
        const outer = Boolean(place.region);
        box(decor, 0, -.24, 0, outer ? 5 : 3.8, .24, outer ? 4.5 : 3.4, '#48655a');
        box(decor, 0, 0, 0, outer ? 4.9 : 3.7, .015, outer ? 4.4 : 3.3, '#748b73');
        box(decor, 0, .018, outer ? 1.8 : 1.15, outer ? 4.8 : 3.6, .015, .36, '#b3b49a');
        const edge = outer ? 2 : 1.35;
        tree(decor, -edge, outer ? -1.6 : -.95, 1.8); tree(decor, edge, outer ? -1.6 : -.9, 1.5);
        if (!outer) { planter(decor, -1.25, .5, .02, .7); bench(decor, 1.25, .35, Math.PI / 2); }
        lamp(decor, edge, outer ? 1.7 : 1);
        batch(decor);
        pavilion(world, place, true);
        if (place.id === 'transit') {
            const bus = shuttle(world, place.color);
            bus.scale.setScalar(1.5);
            animations.push(() => { bus.position.set(1.5 - action * 1.3, .03, .85); });
        }
        reset();
        render(0);
    }
    function resize() {
        const rect = host.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        width = rect.width; height = rect.height;
        renderer.setSize(width, height);
        const aspect = width / height;
        let span = detail
            ? (selectedPlace?.region ? Math.max(5.4, 4.6 / aspect) : (aspect < .8 ? 3.7 : 3.05))
            : Math.max(31, 49 / aspect);
        if (compactInterior) span = Math.max(span, 3.7 / aspect);
        camera.left = -span * aspect / 2; camera.right = span * aspect / 2;
        // On phones the narrative occupies the lower screen. Move the visual
        // center above it, so the packing table/robot remain visible.
        const verticalOffset = detail && aspect < .8 ? span * (compactInterior ? .045 : .17) : 0;
        camera.top = span / 2 - verticalOffset;
        camera.bottom = -span / 2 - verticalOffset;
        camera.updateProjectionMatrix();
        render(0);
    }
    function reset() {
        controls.target.set(detail ? 0 : (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) / 2, detail ? -.1 : .25, 0);
        camera.position.copy(controls.target).add(INITIAL_OFFSET);
        camera.zoom = 1;
        camera.updateProjectionMatrix(); controls.update(); render(0);
    }
    function zoom(factor) {
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
        camera.updateProjectionMatrix(); render(0);
    }
    function rotate(angle) {
        const offset = camera.position.clone().sub(controls.target).applyAxisAngle(UP, angle);
        camera.position.copy(controls.target).add(offset); controls.update(); render(0);
    }
    function pan(dx, dz) {
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const forward = new THREE.Vector3().crossVectors(right, UP);
        right.y = 0; right.normalize(); forward.normalize();
        const movement = right.multiplyScalar(dx / camera.zoom).add(forward.multiplyScalar(dz / camera.zoom));
        const target = controls.target.clone().add(movement);
        target.x = THREE.MathUtils.clamp(target.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
        target.z = THREE.MathUtils.clamp(target.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
        camera.position.add(target.clone().sub(controls.target)); controls.target.copy(target); controls.update(); render(0);
    }
    function focus(item) {
        const target = new THREE.Vector3(item.u, (item.z || 0) / 46, item.v);
        camera.position.add(target.clone().sub(controls.target)); controls.target.copy(target);
        camera.zoom = item.zoom || 2.8; camera.updateProjectionMatrix(); controls.update(); render(0);
    }
    function viewPoint() {
        return { u: controls.target.x, v: controls.target.z, y: controls.target.y, zoom: camera.zoom };
    }
    function showFreight(leg, progress, crop) {
        if (!freight && leg) {
            freight = {};
            for (const [id, points] of Object.entries(DELIVERY_LEGS)) {
                const boat = id === 'water';
                const carrier = boat ? riverLaunch(world, 0, 0, 0) : group(world);
                if (!boat) {
                    box(carrier, 0, .075, 0, .56, .075, .24, '#79897a');
                    box(carrier, .18, .15, 0, .16, .16, .22, '#d8c8a1');
                    box(carrier, .21, .22, 0, .12, .08, .225, '#648785');
                    for (const x of [-.18, .18]) for (const z of [-.115, .115]) {
                        mesh(carrier, 'cylinder', '#45534d', x, .063, z, .062, .04, .062).rotation.x = Math.PI / 2;
                    }
                    if (id === 'porter') carrier.scale.setScalar(.78);
                }
                const load = regional.crate(carrier, boat ? .12 : -.095, 0, boat ? .14 : .15);
                load.scale.setScalar(.85);
                load.userData.dynamic = true;
                batch(carrier);
                carrier.visible = false;
                freight[id] = { carrier, load, path: streetPath(points, { radius: .17, closed: false }) };
            }
        }
        currentLeg = leg;
        if (!freight) return;
        for (const [id, part] of Object.entries(freight)) part.carrier.visible = id === leg;
        if (!leg) return;
        if (leg === 'unload') {
            const landing = showFreight('porter', 0, crop);
            const destination = freight.porter.load.getWorldPosition(new THREE.Vector3());
            const arrival = showFreight('water', 1, crop);
            currentLeg = leg;
            freight.porter.carrier.visible = true;
            freight.porter.load.visible = false;
            const { carrier, load } = freight.water;
            carrier.worldToLocal(destination);
            load.position.lerp(destination, progress);
            load.position.y += .17 * Math.sin(progress * Math.PI);
            return { u: (landing.u + arrival.u) / 2, v: (landing.v + arrival.v) / 2 };
        }
        const { carrier, load, path } = freight[leg];
        load.position.set(leg === 'water' ? .12 : -.095, leg === 'water' ? .14 : .15, 0);
        load.visible = true;
        if (leg === 'porter') {
            freight.water.carrier.visible = true;
            freight.water.load.visible = false;
        }
        const p = path.getPoint(progress), dir = path.getTangent(progress);
        let y = leg === 'water' ? .04 : .038;
        if (leg === 'road' && Math.abs(p.x - 9) < .22) {
            const ramp = THREE.MathUtils.clamp((1.88 - Math.abs(p.y - .62)) / .98, 0, 1);
            y += .432 * ramp;
        }
        carrier.position.set(p.x, y, p.y);
        carrier.rotation.y = -Math.atan2(dir.y, dir.x);
        load.userData.produce.forEach(o => { o.material = material(CROPS[crop].color); });
        return { u: p.x, v: p.y, y };
    }
    function moveView(x, y, z, level) {
        camera.position.x += x - controls.target.x;
        camera.position.y += y - controls.target.y;
        camera.position.z += z - controls.target.z;
        controls.target.set(x, y, z);
        camera.zoom = level;
        camera.updateProjectionMatrix();
    }
    function glide(item, instant, done) {
        const from = viewPoint();
        const distance = Math.hypot(item.u - from.u, item.v - from.v);
        flight = { from, to: item, elapsed: 0, duration: .42 + Math.min(.65, distance * .035), done };
        if (instant) {
            flight = null;
            moveView(item.u, item.y || 0, item.v, item.zoom || 2.8);
            render(); done?.();
        }
    }
    function project(x, y, z) {
        const q = new THREE.Vector3(x, y, z).project(camera);
        return { x: (q.x + 1) * width / 2, y: (1 - q.y) * height / 2, visible: q.z > -1 && q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1 };
    }
    let time = 0;
    function render(dt = 0) {
        if (!alive || contextLost) return;
        time += Math.min(dt, .05);
        animations.forEach(fn => fn(time));
        if (flight) {
            const { from, to, done } = flight;
            flight.elapsed += dt;
            const p = Math.min(1, flight.elapsed / flight.duration);
            const ease = p * p * p * (10 + p * (6 * p - 15));
            moveView(THREE.MathUtils.lerp(from.u, following ? launch.position.x : to.u, ease), THREE.MathUtils.lerp(from.y, to.y || 0, ease),
                THREE.MathUtils.lerp(from.v, following ? launch.position.z : to.v, ease), from.zoom * Math.pow((to.zoom || 2.8) / from.zoom, ease));
            if (p === 1) { flight = null; done?.(); }
        } else if (following) moveView(launch.position.x, .1, launch.position.z, camera.zoom);
        closeups.update(camera, controls.target, width, time);
        renderer.render(scene, camera);
        onChange?.({ zoom: camera.zoom, project, width, height });
    }
    function setNight(value) {
        night = value;
        ambient.intensity = night ? .9 : 2.8;
        sun.intensity = night ? .55 : 3.4;
        sun.color.set(night ? '#a8c4ef' : '#ffe4bd');
        fill.intensity = night ? .45 : .8;
        renderer.toneMappingExposure = night ? 1 : 1.25;
        emissives.forEach(m => { m.emissiveIntensity = night ? 1.4 : .12; });
        render(0);
    }
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    function pick(event) {
        const r = renderer.domElement.getBoundingClientRect();
        pointer.set((event.clientX - r.left) / r.width * 2 - 1, -(event.clientY - r.top) / r.height * 2 + 1);
        raycaster.setFromCamera(pointer, camera);
        const hit = raycaster.intersectObject(world, true)[0];
        let object = hit?.object;
        while (object && !object.userData.pick) object = object.parent;
        return object?.userData.pick || null;
    }
    let down = null, multiple = false;
    const pointers = new Set();
    function interruptCamera() {
        if (!flight && !following) return;
        flight = null; following = false; onManualCamera?.();
    }
    controls.addEventListener('start', interruptCamera);
    host.addEventListener('keydown', interruptCamera);
    renderer.domElement.addEventListener('pointerdown', e => {
        pointers.add(e.pointerId);
        if (pointers.size > 1) { multiple = true; down = null; }
        else { multiple = false; down = { x: e.clientX, y: e.clientY, button: e.button, moved: false }; }
    });
    renderer.domElement.addEventListener('pointerup', e => {
        pointers.delete(e.pointerId);
        if (down && !down.moved && !multiple && down.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5 && !detail) onPick?.(pick(e));
        down = null;
    });
    renderer.domElement.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); down = null; });
    renderer.domElement.addEventListener('pointermove', e => {
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) >= 5) down.moved = true;
        if (e.buttons || detail || !onInspect) return;
        const target = pick(e);
        renderer.domElement.style.cursor = target ? 'pointer' : 'grab';
        onInspect(target, { x: e.clientX - host.getBoundingClientRect().left, y: e.clientY - host.getBoundingClientRect().top });
    });
    renderer.domElement.addEventListener('pointerleave', () => onInspect?.(null));
    renderer.domElement.addEventListener('webglcontextlost', e => {
        e.preventDefault(); contextLost = true; onFailure();
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => { contextLost = false; onRestore(); resize(); });
    controls.addEventListener('change', () => {
        if (!detail) {
            const target = controls.target.clone();
            controls.target.x = THREE.MathUtils.clamp(target.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
            controls.target.z = THREE.MathUtils.clamp(target.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
            camera.position.add(controls.target.clone().sub(target));
        }
        onInspect?.(null); render(0);
    });
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    if (!detail) makeAtlas();
    reset(); resize();
    return {
        render, reset, resize, zoom, rotate, pan, focus, setPlace, setNight,
        viewPoint, glide, showFreight,
        filmCamera(p) { moveView(p.u, p.y || 0, p.v, p.zoom); },
        setCameraLocked(value) { controls.enabled = !value; if (value) { flight = null; following = false; } },
        locateLaunch(instant) {
            glide({ u: launch.position.x, v: launch.position.z, y: .1, zoom: 4.4 }, instant);
        },
        stopTracking() { flight = null; following = false; },
        followLaunch(instant) {
            following = true;
            glide({ u: launch.position.x, v: launch.position.z, y: .1, zoom: 4.4 }, instant);
        },
        highlight(place) {
            selectionRing.visible = Boolean(place);
            if (place) {
                selectionRing.position.set(place.u, .058, place.v);
                selectionRing.scale.setScalar(place.region ? 1.85 : .56);
            }
            render();
        },
        setRoutes(value, transit = value) { routeVisible = value; if (routes) routes.visible = transit; syncFoodRoutes(); render(0); },
        setJourney(value) { journey = restoreJourney(value); syncFoodRoutes(); render(0); },
        setAction(value) { action = value; render(0); },
        setMoment(value) {
            currentMoment = value;
            if (detail && selectedPlace) {
                // Shift the camera slightly between field-note moments, without
                // replacing the scene or losing the user's chosen zoom.
                const targetY = value === 2 ? .15 : -.1;
                camera.position.y += targetY - controls.target.y;
                controls.target.y = targetY;
                controls.update();
            }
            render(0);
        },
        get zoomLevel() { return camera.zoom; },
        get stats() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, moment: currentMoment }; },
        dispose() {
            alive = false; observer.disconnect(); controls.dispose();
            host.removeEventListener('keydown', interruptCamera);
            clearWorld();
            Object.values(geometries).forEach(g => g.dispose());
            materials.forEach(m => m.dispose());
            renderer.dispose(); renderer.domElement.remove();
        }
    };
}
