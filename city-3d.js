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
import { pickupPose } from './pickup-motion.js';
import { createDroneRescue } from './drone-rescue.js';
import { birthdayScene } from './birthday-scene.js';

const UP = new THREE.Vector3(0, 1, 0);
const INITIAL_OFFSET = new THREE.Vector3(15, 17, 15);

export function createCityView(host, { places, stories, detail = false, compactInterior = false, onChange, onPick, onInspect, onManualCamera, onSoundFrame, onSoundCue, onFailure = () => {}, onRestore = () => {} }) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.shadowMap.enabled = true;
    if (detail) renderer.localClippingEnabled = true;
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
    const audible = [], emitterPosition = new THREE.Vector3();
    function soundSource(kind, object, active) { audible.push({ kind, object, active }); }
    function readEmitters() {
        return audible.flatMap(({ kind, object, active }) => {
            if (!object.visible || object.userData.grounded || (active && !active())) return [];
            object.getWorldPosition(emitterPosition);
            const { x, y, z } = emitterPosition;
            const screen = kind === 'drone' || kind === 'boat' ? project(x, y, z) : null;
            return [{ kind, x, z, screen }];
        });
    }
    let living = false, sceneStart = 0;
    const sceneAge = () => time - sceneStart;
    const sceneProgress = () => {
        if (!living) return action;
        const seconds = { workshop: 8, garden: 9, riverside: 12, farm: 10 };
        const phase = ((time - sceneStart) / (seconds[selectedPlace.id] || 9)) % 1;
        return THREE.MathUtils.smoothstep(phase, .08, .52) * (1 - THREE.MathUtils.smoothstep(phase, .72, .98));
    };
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
            if (detail) box(hip, 0, -.147, .014, .049, .034, .082, '#526459');
            return hip;
        });
        box(a, 0, .14, 0, .12, .15, .07, color);
        const head = group(a, 0, .303);
        a.userData.head = head;
        mesh(head, 'sphere', '#e1bd96', 0, .042, 0, .065, .07, .06);
        mesh(head, 'sphere', '#5a5448', 0, .079, -.008, .065, .038, .057);
        const arms = [-.085, .085].map(dx => {
            const shoulder = group(a, dx, .285, 0);
            box(shoulder, 0, -.128, 0, .032, .13, .04, color);
            shoulder.userData.hand = group(shoulder, 0, -.135, .007);
            if (detail) mesh(shoulder.userData.hand, 'sphere', '#e1bd96', 0, 0, 0, .021, .029, .021);
            return shoulder;
        });
        a.userData.arms = arms;
        if (detail) {
            for (const side of [-1, 1]) {
                mesh(head, 'sphere', '#574a40', side * .023, .047, .053, .007, .008, .005);
            }
            box(a, 0, .184, .037, .094, .072, .007, '#b5b89b');
            box(a, -.027, .21, .043, .03, .026, .006, color);
        }
        return a;
    }
    function faceActivity(actor, x, z) {
        actor.rotation.y = Math.atan2(x - actor.position.x, z - actor.position.z);
        actor.userData.head.userData.dynamic = true;
        return actor;
    }
    function lookAtActivity(actor, x, y, z, nod = 0) {
        const dx = x - actor.position.x, dz = z - actor.position.z;
        const delta = Math.atan2(dx, dz) - actor.rotation.y;
        const head = actor.userData.head;
        head.rotation.set(THREE.MathUtils.clamp(Math.atan2(actor.position.y + .345 - y, Math.hypot(dx, dz)), -.38, .40) + nod,
            THREE.MathUtils.clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -.66, .66), 0, 'YXZ');
    }
    const reachDirection = new THREE.Vector3();
    const armDown = new THREE.Vector3(0, -1, 0);
    const reachRotation = new THREE.Quaternion();
    function reachActivity(actor, side, x, y, z, amount) {
        const arm = actor.userData.arms[side];
        reachDirection.set(x, y, z);
        actor.parent.localToWorld(reachDirection);
        actor.worldToLocal(reachDirection).sub(arm.position);
        reachRotation.setFromUnitVectors(armDown, reachDirection.normalize());
        arm.quaternion.identity().slerp(reachRotation, amount);
        return arm.userData.hand;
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
    function pickTarget(object) {
        for (let node = object; node; node = node.parent) {
            if (node.userData.pick) return node.userData.pick;
        }
        return null;
    }
    // Static instances keep their own building identity for raycasting.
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
            instanced.userData.instanceTargets = meshes.map(pickTarget);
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
        g.userData.pick.roof = height + (id === 'care' ? .44 : id === 'transit' || id === 'garden' ? .47 : .23);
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
        box(g, id === 'kitchen' ? .065 : 0, -.025, 0, id === 'kitchen' ? 1.68 : 1.55, .07, 1.35, '#789387');
        box(g, 0, .05, -.53, 1.5, .62, .075, '#41665e');
        box(g, -.72, .05, 0, .06, .62, 1.1, '#628579');
        // The roof and front wall are omitted inside the scene viewer.
        box(g, 0, .69, -.48, 1.58, .08, .24, c);
        let pot = null, fabric = null, steam = [], droplets = [], rider, shuttleBus, careBag, birthday, recipient, neighbor, cook, gardener;
        const makers = [], handPosition = new THREE.Vector3();
        let previousBeat = 0, previousProgress = 0;
        const diners = [], servings = [];
        if (id === 'kitchen') {
            box(g, -.39, .06, -.33, .46, .32, .28, '#dbd0ae');
            box(g, -.39, .38, -.33, .5, .035, .31, '#668279');
            pot = group(g, -.4, .46, -.33);
            mesh(pot, 'cylinder', '#71847e', 0, 0, 0, .105, .105, .105);
            mesh(pot, 'cylinder', '#aa7353', 0, .055, 0, .096, .008, .096);
            mesh(pot, 'torus', '#bfc7b4', 0, .057, 0, .101, .101, .039).rotation.x = Math.PI / 2;
            for (const x of [-.123, .123]) box(pot, x, .024, 0, .045, .019, .032, '#495c54');
            steam = Array.from({ length: 5 }, () => {
                const puff = mesh(g, 'sphere', '#e6e3c7', 0, 0, 0, .018, .018, .018);
                puff.userData.dynamic = true; puff.castShadow = false;
                return puff;
            });
            for (const x of [-.49, -.37, -.25]) mesh(g, 'cylinder', '#53665d', x, .33, -.18, .025, .016, .025).rotation.x = Math.PI / 2;
            box(g, .12, .48, -.46, .69, .027, .14, '#b09271');
            for (let i = 0; i < 4; i++) {
                const x = -.12 + .14 * i;
                mesh(g, 'cylinder', ['#bc956b', '#91a087'][i % 2], x, .563, -.46, .044, .11, .044);
                mesh(g, 'cylinder', '#e0ceaa', x, .626, -.46, .046, .018, .046);
            }
            table(g, .17, .2, .85, .36);
            for (let i = 0; i < 3; i++) {
                if (i < 2) mesh(g, 'cylinder', '#f3dfb5', -.12 + i * .28, .275, .2, .075, .012, .075);
                const guest = person(g, -.12 + i * .28, .46 + .025 * (i % 2), ['#ba8a75', '#91b3a0', '#ada4c5'][i], .045);
                guest.rotation.y = Math.PI + (i - 1) * .15;
                guest.userData.head.userData.dynamic = true;
                guest.userData.arms[1].userData.dynamic = true;
                diners.push(guest);
            }
            cook = faceActivity(person(g, -.07, -.27, '#c9ad7a', .045), -.4, -.33);
            cook.userData.arms[1].userData.dynamic = true;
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
            box(g, .07, .25, -.482, .8, .025, .105, '#a18f73');
            for (const x of [-.42, .37]) {
                box(g, x, .44, -.473, .017, .13, .021, '#849687');
                box(g, x + .036, .558, -.439, .09, .026, .09, '#d8c795');
            }
            makers.push(faceActivity(person(g, -.38, .373, '#b5b4d5', .045), -.07, .05),
                faceActivity(person(g, .53, -.17, '#8eb5a0', .045), .08, .05));
            makers.forEach(maker => { maker.userData.arms[0].userData.dynamic = true; });
        } else if (id === 'transit') {
            box(g, 0, .025, .87, 3.7, .02, .39, '#677b74');
            box(g, -.12, .05, .64, .84, .028, .12, '#c4ba96');
            const canopy = box(g, -.28, .72, -.15, .75, .055, .65, c);
            canopy.rotation.z = -.07;
            box(g, -.55, .06, -.15, .035, .65, .035, '#b2cbbb');
            bench(g, -.25, -.28);
            box(g, .57, .06, -.4, .14, .47, .05, '#d3d8b5');
            box(g, .57, .28, -.365, .1, .18, .012, '#345c61');
            rider = person(g, -.3, .34, '#c4a0b9', .046);
            rider.userData.dynamic = true;
            shuttleBus = shuttle(g, c, true);
            shuttleBus.userData.dynamic = true;
        } else if (id === 'garden') {
            for (let i = 0; i < 3; i++) {
                planter(g, -.35, -.27 + i * .32, .06, .48);
                planter(g, .35, -.27 + i * .32, .06, .45);
            }
            gardener = faceActivity(person(g, -.55, .5, '#c7b784', .045), .02, .1);
            gardener.userData.arms[0].userData.dynamic = true;
            box(g, .63, .06, -.34, .15, .36, .18, '#80adac');
            box(g, .63, .417, -.34, .174, .026, .204, '#a9bdad');
            box(g, .13, .098, -.515, .97, .024, .025, '#567f78');
            for (const x of [-.35, .35]) box(g, x, .098, -.37, .019, .022, .29, '#678f86');
            for (const z of [-.37, -.06, .26]) box(g, 0, .049, z, .22, .012, .09, '#9aa890');
            droplets = Array.from({ length: 7 }, () => {
                const drop = mesh(g, 'sphere', '#87b9b8', 0, 0, 0, .012, .018, .012);
                drop.userData.dynamic = true; drop.castShadow = false;
                return drop;
            });
        } else if (id === 'commons') {
            birthday = birthdayScene(g, { box, group, mesh, person, faceActivity, lookAtActivity, robot, table, cue: onSoundCue });
        } else {
            bench(g, -.35, .14);
            tree(g, -.5, -.3, .9, .06);
            neighbor = faceActivity(person(g, -.3, .41, '#ad9ec0', .045), .083, .38);
            recipient = faceActivity(person(g, .083, .38, '#8eb5a0', .045), .21, .28);
            recipient.userData.arms[0].userData.dynamic = true;
            recipient.userData.head.userData.dynamic = true;
            for (const x of [-.54, -.35, -.16]) box(g, x, .049, .36, .17, .012, .112, '#aaa991');
            box(g, .49, .06, -.39, .26, .38, .2, '#eee1b8');
            box(g, .49, .27, -.28, .16, .04, .015, '#9db89e');
        }
        const helper = ['transit', 'workshop', 'commons'].includes(id) ? null : robot(g, .55, .25, .06);
        let tray, forks, mast;
        if (pot) {
            tray = group(helper);
            box(tray, 0, 0, 0, .18, .014, .17, '#829d8a');
            for (const z of [-.044, .044]) box(tray, 0, .012, z, .164, .008, .024, '#ccb48e');
            forks = [-.043, .043].map(z => box(tray, 0, .009, z, 1, .011, .022, '#869d94'));
            mast = box(helper, .061, .16, 0, .027, 1, .068, '#71857b');
        }
        const arm = group(g, -.58, .39, -.32);
        if (helper) helper.userData.dynamic = true;
        arm.userData.dynamic = true;
        if (pot) pot.userData.dynamic = true;
        if (fabric) fabric.userData.dynamic = true;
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
            const base = new THREE.Vector3(.33, .32, -.11);
            const wrist = new THREE.Vector3(), axis = new THREE.Vector3();
            arm.position.set(0, 0, 0);
            box(arm, base.x, .265, base.z, .08, .078, .07, c);
            const link = mesh(arm, 'cylinder', '#c5d9cd', 0, 0, 0, .017, 1, .017);
            const clip = mesh(arm, 'sphere', '#607e73', 0, 0, 0, .022, .02, .019);
            poseArm = () => {
                wrist.set(.164, .01, -.08).applyQuaternion(fabric.quaternion).add(fabric.position);
                clip.position.copy(wrist);
                link.position.lerpVectors(base, wrist, .5);
                axis.subVectors(wrist, base);
                link.scale.y = axis.length();
                link.quaternion.setFromUnitVectors(UP, axis.normalize());
            };
        }
        const result = group(g);
        result.userData.dynamic = true;
        const delivered = id === 'kitchen' ? regional.crate(g, .55, -.28, .06) : null;
        if (delivered) delivered.userData.dynamic = true;
        if (id === 'kitchen') {
            for (let i = 0; i < 3; i++) {
                const dish = group(i === 2 ? g : result, -.12 + i * .28, .283, .2);
                if (i === 2) {
                    dish.userData.dynamic = true;
                    mesh(dish, 'cylinder', '#f3dfb5', 0, -.006, 0, .075, .012, .075);
                }
                const food = group(dish);
                const toast = group(food);
                box(toast, 0, 0, 0, .093, .018, .078, '#ad794c');
                box(toast, 0, .018, 0, .082, .005, .067, '#ddbd81');
                const bowl = group(food);
                mesh(bowl, 'sphere', '#94aaa0', 0, .021, 0, .059, .028, .059);
                mesh(bowl, 'cylinder', '#c6ac7c', 0, .045, 0, .053, .008, .053);
                mesh(bowl, 'torus', '#ded4b4', 0, .049, 0, .054, .054, .022).rotation.x = Math.PI / 2;
                const garnish = group(food);
                for (const dx of [-.023, .003, .026]) mesh(garnish, 'sphere', '#c67850', dx, 0, dx * .52, .019, .009, .016);
                servings.push({ dish, food, toast, bowl, garnish });
            }
        } else if (id === 'care') {
            careBag = group(g);
            careBag.userData.dynamic = true;
            box(careBag, 0, 0, 0, .112, .087, .072, '#ab8462');
            box(careBag, 0, .076, .026, .11, .019, .03, '#c3a279');
            mesh(careBag, 'torus', '#756b54', 0, .094, 0, .031, .029, .018);
        }
        animations.push(t => {
            const kitchenBeat = ((t - sceneStart) % 15) / 15;
            const progress = living ? (pot ? THREE.MathUtils.smoothstep(kitchenBeat, .03, .36) : sceneProgress())
                : action || (id === 'kitchen' && journey.served ? 1 : 0);
            if (delivered) {
                delivered.visible = journey.dispatched;
                delivered.userData.produce.forEach(o => { o.material = material(CROPS[journey.crop].color); o.visible = !journey.served; });
            }
            result.visible = progress > .25;
            if (pot) {
                const phase = THREE.MathUtils.smoothstep;
                const lift = phase(progress, .04, .28) - phase(progress, .81, 1);
                const reach = phase(progress, .2, .45) - phase(progress, .72, .9);
                const tilt = phase(progress, .39, .54) - phase(progress, .65, .76);
                pot.position.set(-.4 + .28 * reach, .46 + .2 * lift, -.33 + .4 * reach);
                pot.rotation.z = -.44 * tilt;
                poseArm();
                if (previousProgress < .39 && progress >= .39) onSoundCue?.('stove', pot.position.x, pot.position.z);
                lookAtActivity(cook, pot.position.x, pot.position.y, pot.position.z);
                reachActivity(cook, 1, -.23, .34, -.15, phase(progress, .02, .14) - phase(progress, .25, .42));
                steam.forEach((puff, i) => {
                    const rise = ((t - sceneStart) * .57 + i / steam.length) % 1;
                    puff.visible = living;
                    puff.position.set(pot.position.x + .046 * Math.sin(i + rise * 4),
                        pot.position.y + .073 + rise * .19, pot.position.z + .023 * Math.cos(i + rise * 3));
                    puff.scale.setScalar(.024 * Math.sin(Math.PI * rise));
                });
                const beat = living ? kitchenBeat : progress;
                if (previousBeat < .43 && beat >= .43 && beat - previousBeat < .25) onSoundCue?.('cart', .785, .2);
                if (previousBeat < .59 && beat >= .59 && beat - previousBeat < .25) onSoundCue?.('plate', .44, .2);
                if (living && previousBeat < .835 && beat >= .835) onSoundCue?.('plate', .7, .2);
                previousBeat = beat;
                const travel = phase(beat, .28, .43) - phase(beat, .86, .97);
                const raise = phase(beat, .44, .51) - phase(beat, .78, .86);
                const extension = phase(beat, .51, .59) - phase(beat, .62, .67)
                    + (living ? phase(beat, .75, .79) - phase(beat, .81, .85) : 0);
                const onTable = phase(beat, .51, .59) - (living ? phase(beat, .80, .85) : 0);
                helper.position.set(.785, .045, THREE.MathUtils.lerp(-.12, .2, travel));
                tray.position.y = .186 + .04 * raise;
                mast.scale.y = .052 + .04 * raise;
                mast.position.y = .154 + mast.scale.y / 2;
                forks.forEach(fork => {
                    fork.scale.x = .15 + .25 * extension;
                    fork.position.x = -.2 * extension;
                });
                servings.forEach(({ dish, food, toast, bowl, garnish }, i) => {
                    lookAtActivity(diners[i], dish.position.x, .285 + .048 * Math.sin(t * 1.2 + i), .2);
                    if (i === 2) {
                        dish.position.set(THREE.MathUtils.lerp(helper.position.x, .44, onTable),
                            THREE.MathUtils.lerp(helper.position.y + tray.position.y + .026, .283, onTable),
                            helper.position.z);
                        food.visible = beat >= .23 && (!living || beat < .75);
                        reachActivity(diners[i], 1, .44, .30, .32, phase(beat, .6, .68) - phase(beat, .73, .8));
                    } else {
                        dish.visible = progress >= .5 + i * .07 && (!living || beat < .78 + i * .03);
                        const reach = phase(progress, .48 + i * .07, .73 + i * .07)
                            * (living ? 1 - phase(beat, .65 + i * .04, .76 + i * .04) : 1);
                        reachActivity(diners[i], 1, dish.position.x, .30, .32, reach);
                    }
                    toast.visible = journey.meal === 0;
                    bowl.visible = !toast.visible;
                    garnish.position.y = toast.visible ? .029 : .055;
                    garnish.children.forEach(o => { o.material = material(CROPS[journey.crop].color); });
                });
            }
            if (fabric) {
                const fold = THREE.MathUtils.smoothstep(progress, .14, .86);
                fabric.rotation.z = Math.PI * fold;
                fabric.position.y = .284 + .014 * fold;
                poseArm();
                makers.forEach((maker, i) => lookAtActivity(maker, .08 * (1 - fold * 2), .29 + .1 * Math.sin(fold * Math.PI), .05,
                     .055 * Math.sin(t * 2.1 + i) * fold));
                reachActivity(makers[0], 0, -.29, .289, .257, THREE.MathUtils.smoothstep(fold, .7, .99));
                reachActivity(makers[1], 0, .425, .29, -.055, THREE.MathUtils.smoothstep(progress, .03, .15)
                    - THREE.MathUtils.smoothstep(progress, .22, .48));
                if ((previousProgress < .73 && progress >= .73) || (previousProgress > .25 && progress <= .25)) onSoundCue?.('fabric', 0, .05);
            }
            if (shuttleBus) stagePickup(shuttleBus, rider, false);
            if (careBag) {
                const ease = THREE.MathUtils.smoothstep;
                const beat = living ? (sceneAge() % 9) / 9 : progress;
                const arrival = ease(beat, .04, .37) * (living ? 1 - ease(beat, .72, .97) : 1);
                const handoff = ease(beat, .49, .57);
                helper.position.set(THREE.MathUtils.lerp(.55, .277, arrival), .045, .306);
                helper.rotation.y = -Math.PI / 2;
                const carry = ease(beat, .57, .81);
                const hand = reachActivity(recipient, 0, .21, .365 - .14 * carry, .34 + .09 * carry, ease(beat, .33, .49));
                const grip = g.worldToLocal(hand.getWorldPosition(handPosition));
                careBag.position.set(THREE.MathUtils.lerp(helper.position.x - .067 * arrival, grip.x, handoff),
                    THREE.MathUtils.lerp(.246 + .032 * handoff, grip.y - .114, handoff), THREE.MathUtils.lerp(.306 + .034 * arrival, grip.z, handoff));
                lookAtActivity(recipient, careBag.position.x, careBag.position.y + .1, careBag.position.z, .06 * Math.sin(t * 2) * carry);
                lookAtActivity(neighbor, THREE.MathUtils.lerp(recipient.position.x, careBag.position.x, arrival),
                    .29 + .05 * carry, careBag.position.z, .07 * carry);
                if (previousBeat < .56 && beat >= .56) onSoundCue?.('bag', grip.x, grip.z);
                previousBeat = beat;
            }
            if (id === 'garden') {
                helper.position.set(.01, .045, THREE.MathUtils.lerp(.55, -.26, progress));
                helper.rotation.y = Math.PI;
                const watering = THREE.MathUtils.smoothstep(progress, .68, .9);
                droplets.forEach((drop, i) => {
                    // Nozzle-to-bed arc, staggered so droplets don't travel as a rigid strip.
                    const fall = ((t - sceneStart) * 1.65 + i / droplets.length) % 1;
                    drop.visible = progress > .68;
                    drop.scale.set(.009 * (.6 + watering), .016, .009);
                    drop.position.set(THREE.MathUtils.lerp(helper.position.x + .075, .35 + .065 * Math.sin(i * 2), fall),
                        helper.position.y + .195 + .2 * fall - .28 * fall * fall,
                        THREE.MathUtils.lerp(helper.position.z, helper.position.z - .03, fall));
                });
                if (previousProgress <= .68 && progress > .68) onSoundCue?.('water', .35, -.27);
                lookAtActivity(gardener, helper.position.x, .24, helper.position.z);
                const inspectLeaf = THREE.MathUtils.smoothstep(progress, .10, .32) - THREE.MathUtils.smoothstep(progress, .53, .68);
                reachActivity(gardener, 0, -.48, .272, .40, inspectLeaf);
            }
            previousProgress = progress;
            if (birthday) birthday(living ? (sceneAge() % 13) / 13 : progress, living ? sceneAge() : progress * 5);
        });
        batch(g);
        return g;
    }
    function shuttle(g, color = '#a6c5bd', pickup = false) {
        const s = group(g);
        const shell = box(s, 0, .062, 0, .65, .124, .265, color);
        const cab = pickup ? group(group(s, 0, .184), 0, -.184) : s;
        if (pickup) {
            cab.parent.scale.y = 1.85;
            box(cab, -.199, .184, 0, .205, .166, .253, '#577877');
            box(cab, .181, .184, 0, .186, .166, .253, '#577877');
            box(cab, -.005, .184, .121, .189, .166, .018, '#49655e');
            box(s, 0, .182, -.055, .175, .016, .138, '#9c9e85');
        } else box(s, -.018, .184, 0, .57, .166, .253, '#577877');
        box(cab, -.023, .348, 0, .582, .035, .275, '#d8debe');
        box(cab, .273, .19, 0, .025, .153, .211, '#749a9a');
        box(cab, .287, .195, .029, .009, .143, .012, '#d3d7b9');
        for (const side of [-1, 1]) {
            if (pickup && side < 0) {
                for (const x of [-.21, .192]) box(s, x, .173, -.134, .19, .02, .013, '#d7dbba');
            } else box(s, -.006, .173, side * .134, .58, .02, .013, '#d7dbba');
            for (const x of [-.297, -.122, .104, .264]) box(cab, x, .188, side * .13, .019, .159, .019, '#bbc8ac');
            box(s, .324, .105, side * .092, .013, .027, .057, '#eaddaa');
            box(s, -.326, .108, side * .103, .013, .024, .033, '#b46f56');
        }
        for (const x of [-.206, .215]) for (const side of [-1, 1]) {
            mesh(s, 'cylinder', '#334840', x, .069, side * .128, .069, .043, .069).rotation.x = Math.PI / 2;
            mesh(s, 'cylinder', '#a2ad91', x, .069, side * .151, .032, .011, .032).rotation.x = Math.PI / 2;
        }
        if (pickup) {
            // Wraparound observation glass and a compact roof sensor pod.
            box(cab, .284, .337, 0, .028, .027, .229, '#66877e');
            const sensor = group(s, -.069, .552);
            box(sensor, 0, 0, 0, .151, .023, .116, '#7e998a');
            mesh(sensor, 'cylinder', '#435f5b', 0, .042, 0, .058, .062, .058);
            mesh(sensor, 'cylinder', '#95d1c1', 0, .066, 0, .06, .012, .06, true);
            mesh(sensor, 'cylinder', '#b6c9b1', 0, .078, 0, .051, .015, .051);
            for (const z of [-.103, .103]) {
                box(s, .305, .188, z, .04, .052, .052, '#45675e');
                mesh(s, 'cylinder', '#a8d4c4', .329, .215, z, .015, .013, .015).rotation.z = Math.PI / 2;
            }
            box(s, .335, .152, 0, .017, .014, .187, '#8fd6c3', true);
            const entryLights = [-1, 1].map(side => box(cab, .034, .341, side * .139, .152, .011, .013, '#99ddbe', true));
            const door = group(cab, 0, .183, -.156);
            door.userData.dynamic = true;
            box(door, 0, 0, 0, .186, .165, .02, '#9eb39d');
            box(door, 0, .075, -.012, .144, .073, .011, '#638887');
            box(door, -.06, .048, -.019, .025, .007, .008, '#ece1bc');
            const ramp = box(s, 0, .104, -.142, .169, .014, .32, '#a4ad96');
            ramp.userData.dynamic = true;
            s.userData.entry = { door, ramp, entryLights, open: false, shell, color, alternate: '#b1a17b' };
        }
        return s;
    }
    const roadClips = new Map();
    function clipAtStreetEnds(mesh, edge) {
        const key = `street-clip:${mesh.material.uuid}:${edge}`;
        if (!materials.has(key)) {
            const clipped = mesh.material.clone();
            clipped.clippingPlanes = [
                new THREE.Plane(new THREE.Vector3(1, 0, 0), edge),
                new THREE.Plane(new THREE.Vector3(-1, 0, 0), edge)
            ];
            clipped.clipShadows = true;
            materials.set(key, clipped);
            roadClips.set(clipped, mesh.material);
        }
        mesh.material = materials.get(key);
    }
    const sole = new THREE.Vector3();
    const liftFoot = new THREE.Vector3();
    const inverseRider = new THREE.Quaternion();
    function stagePickup(bus, rider, suburban) {
        const pose = pickupPose(living ? sceneAge() : action, living);
        const { open, threshold, home } = pose;
        bus.position.set(pose.x, .04, suburban ? .95 : .87);
        const entry = bus.userData.entry;
        const { door, ramp, entryLights, shell } = entry;
        if (!entry.open && open > .04 && (living || action < .95)) onSoundCue?.('shuttleDoor', bus.position.x, bus.position.z);
        entry.open = open > .04;
        entryLights.forEach(light => { light.visible = entry.open; });
        door.position.x = -.176 * open;
        ramp.visible = open > .02;
        const rampRun = .25, rampRise = .187;
        const sill = bus.position.z - .148;
        const sidewalk = .05;
        ramp.position.set(0, sidewalk - bus.position.y + rampRise * (1 - open / 2) - .006, -.148 - rampRun * open / 2);
        ramp.scale.z = Math.max(.001, Math.hypot(rampRun, rampRise) * open);
        ramp.rotation.x = -Math.atan2(rampRise, rampRun);
        rider.scale.setScalar(.82);
        const waitZ = suburban ? .49 : .413;
        const homeX = suburban ? -.85 : .96, homeZ = suburban ? .13 : .65;
        rider.position.x = THREE.MathUtils.lerp(-.21, homeX, home);
        rider.position.z = THREE.MathUtils.lerp(waitZ, bus.position.z - .070, threshold) + (homeZ - waitZ) * home;
        const rampHeight = z => home > 0 ? sidewalk
            : sidewalk + rampRise * THREE.MathUtils.clamp((z - sill + rampRun) / rampRun, 0, 1);
        const duck = .72 * THREE.MathUtils.smoothstep(threshold, .47, .86);
        const walkHome = Math.atan2(homeX + .21, homeZ - waitZ);
        const turn = THREE.MathUtils.smoothstep(home, 0, .14);
        const heading = pose.dropoff ? Math.PI : 0;
        const walking = walkHome + (pose.dropoff ? 0 : Math.PI);
        const delta = Math.atan2(Math.sin(walking - heading), Math.cos(walking - heading));
        const rest = THREE.MathUtils.smoothstep(home, .88, 1);
        const yaw = heading + delta * turn;
        rider.rotation.set(duck, yaw + Math.atan2(Math.sin(.7 - yaw), Math.cos(.7 - yaw)) * rest, 0, 'YXZ');
        rider.position.y = rampHeight(rider.position.z) + .123 * (1 - Math.cos(duck));
        const step = pose.stride * Math.PI * 4;
        const stride = Math.sin(step) * .34;
        const footfall = Math.floor(pose.stride * 4);
        const traveled = Math.abs(pose.stride - (entry.lastStride ?? pose.stride));
        if (pose.riderVisible && footfall !== entry.footfall && traveled > 0 && traveled < .2) {
            onSoundCue?.('step', rider.position.x, rider.position.z);
        }
        entry.footfall = footfall;
        entry.lastStride = pose.stride;
        inverseRider.copy(rider.quaternion).invert();
        for (let i = 0; i < 2; i++) {
            const leg = rider.userData.legs[i], side = i ? 1 : -1;
            leg.position.y = .15;
            leg.position.z = 0;
            leg.rotation.x = -duck + side * stride;
            // Plant the low end of the sole on the actual incline; the
            // other foot clears it while swinging through the stride.
            let clearance = -Infinity;
            for (const z of [-.027, .055]) {
                sole.set(0, -.147, z).applyQuaternion(leg.quaternion).add(leg.position)
                    .multiplyScalar(rider.scale.y).applyQuaternion(rider.quaternion).add(rider.position);
                clearance = Math.max(clearance, rampHeight(sole.z) - sole.y);
            }
            const swing = .018 * Math.max(0, side * Math.sin(step));
            liftFoot.set(0, (clearance + swing) / rider.scale.y, 0).applyQuaternion(inverseRider);
            leg.position.add(liftFoot);
            rider.userData.arms[i].rotation.x = -duck * .35 + (i ? -1 : 1) * stride * .65;
        }
        lookAtActivity(rider, rider.position.x + Math.sin(rider.rotation.y), .28, rider.position.z + Math.cos(rider.rotation.y), -.29 * duck);
        rider.visible = pose.riderVisible;
        const shellColor = material(pose.dropoff ? entry.alternate : entry.color);
        if ((roadClips.get(shell.material) || shell.material) !== shellColor) shell.material = shellColor;
        if (!entry.clipped) {
            bus.traverse(o => { if (o.isMesh) clipAtStreetEnds(o, suburban ? 1.65 : 1.85); });
            entry.clipped = true;
        } else if (shell.material === shellColor) clipAtStreetEnds(shell, suburban ? 1.65 : 1.85);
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
            if (kind === 'chess') {
                box(g, 0, .265, -.12, .356, .009, .246, '#786e56');
                for (let row = 0; row < 6; row++) for (let col = 0; col < 8; col++) {
                    box(g, (col - 3.5) * .042, .274, -.12 + (row - 2.5) * .037, .042, .004, .037,
                        (row + col) % 2 ? '#778975' : '#d6c6a1');
                }
                for (const [x, z, color] of [[-.07, -.18, '#eee0bd'], [.02, -.13, '#eee0bd'], [.05, -.058, '#40574d'], [-.065, -.08, '#40574d']]) {
                    mesh(g, 'cylinder', color, x, .294, z, .012, .032, .012);
                }
            }
            if (kind === 'music') box(g, .25, .03, -.1, .15, .22, .14, '#4b505c');
            if (kind === 'repair') box(g, 0, .27, -.12, .17, .12, .1, '#728e89');
        }
        if (kind === 'chess') {
            const players = [
                faceActivity(person(g, -.294, -.09, '#cead8d', .035), .03, -.12),
                faceActivity(person(g, .292, -.15, '#98ad95', .035), -.03, -.12)
            ];
            const pieces = [-1, 1].map(side => {
                const piece = mesh(g, 'cylinder', side < 0 ? '#eee0bd' : '#40574d', side * .147, .294, -.12, .013, .032, .013);
                piece.userData.dynamic = true;
                return piece;
            });
            players.forEach(player => { player.userData.arms[0].userData.dynamic = true; });
            const settled = players.map(() => true);
            animations.push(t => players.forEach((player, i) => {
                const ease = THREE.MathUtils.smoothstep;
                const turn = (t + (i ? 4 : 0)) / 8;
                const beat = turn % 1;
                const from = Math.floor(turn) % 2 ? .5 : -.5;
                const motion = ease(beat, .22, .39);
                const piece = pieces[i];
                piece.position.z = -.12 + (i ? -1 : 1) * (.062 + .037 * THREE.MathUtils.lerp(from, -from, motion));
                piece.position.y = .294 + .034 * Math.sin(Math.PI * motion);
                if (motion === 1 && !settled[i]) onSoundCue?.('chess', story.u + piece.position.x, story.v + piece.position.z);
                settled[i] = motion === 1;
                reachActivity(player, 0, piece.position.x, piece.position.y + .018, piece.position.z,
                    ease(beat, .12, .22) - ease(beat, .39, .50));
                const glance = ease(beat, .54, .67) - ease(beat, .75, .91);
                lookAtActivity(player, player.position.x * -.65 * glance, .28 + .133 * glance, -.12, .04 * Math.sin(t * 2 + i));
            }));
        } else {
            const neighbor = faceActivity(person(g, -.27, .26, '#cead8d', .035), .18, -.08);
            robot(g, .29, .24, .035);
            const sound = { cafe: 'plate', bakery: 'plate', market: 'crate', roof: 'water',
                rain: 'water', books: 'fabric', laundry: 'fabric', repair: 'tool', dock: 'dock',
                bus: 'shuttleDoor', music: 'busker' }[kind];
            let last = 0;
            animations.push(t => {
                lookAtActivity(neighbor, .18 + .065 * Math.sin(t * .62 + story.u), .27, -.08);
                const beat = Math.floor((t + (story.u + 7) * .2) / (kind === 'music' ? 5.6 : 8.2));
                if (sound && beat > last) onSoundCue?.(sound, story.u, story.v);
                last = beat;
            });
        }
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
    const rescue = createDroneRescue({ box, group, mesh, batch });
    const regional = createRegionalBuilders({
        group, box, mesh, tree, planter, bench, person, faceActivity, lookAtActivity, reachActivity, robot, table, lamp, building, riverLaunch, shuttle, stagePickup, clipAtStreetEnds,
        batch, material, near: closeups.add, soundSource, registerDrone: (craft, district) => rescue.register(craft, district, world),
        animate: fn => animations.push(fn), getAction: sceneProgress, sceneAge, isLiving: () => living, soundCue: onSoundCue,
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
            const bridge = group(ground, x, 0, .62);
            bridge.userData.pick = { type: 'site', roof: .59, item: {
                u: x, v: .62, icon: 'bridge', name: 'Canal bridge', category: 'Crossing',
                description: 'Ramps join the two bank streets, with clearance underneath for workboats.'
            } };
            box(bridge, 0, .39, 0, .44, .08, 1.8, '#a5b39a');
            for (const side of [-1, 1]) {
                const ramp = box(bridge, 0, .215, side * 1.39, .44, .06, 1.08, '#a5b39a');
                ramp.rotation.x = side * Math.atan2(.43, .98);
                for (const offset of [-.16, .16]) box(bridge, offset, .035, side * .77, .075, .355, .12, '#7e9284');
            }
            for (const dx of [-.23, .23]) {
                box(bridge, dx, .47, 0, .018, .12, 1.8, '#bcd1b8');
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
        soundSource('road', countryCart);
        const farmLane = streetMotion(REGIONAL_STREETS.find(street => street.id === 'farm-lane').points, { closed: false });
        animations.push(t => {
            const p = farmLane(t + 7, .13);
            countryCart.position.set(p.x, .04, p.z); countryCart.rotation.y = p.angle;
        });
        const localBus = shuttle(world, '#c4d2b7');
        soundSource('road', localBus);
        const suburbanLane = streetMotion(REGIONAL_STREETS.find(street => street.id === 'suburban-avenue').points);
        animations.push(t => {
            const p = suburbanLane(t + 25, .16);
            localBus.position.set(p.x, .04, p.z); localBus.rotation.y = p.angle;
        });
        for (let i = 0; i < CITY_CIRCUITS.length; i++) {
            const car = shuttle(world, i % 2 ? '#9ebeb3' : '#d6bc91');
            soundSource('road', car);
            car.scale.setScalar(.55);
            const circuit = streetMotion(CITY_CIRCUITS[i]);
            animations.push(t => {
                const p = circuit(t + i * 5, .18 + .012 * (i % 3));
                car.position.set(p.x + .060 * Math.sin(p.angle), .038, p.z + .060 * Math.cos(p.angle));
                car.rotation.y = p.angle;
            });
        }
        for (let i = 0; i < 24; i++) {
            const walker = person(world, 0, 0, ['#d6b08f', '#a9c2ad', '#b7aaca'][i % 3]);
            soundSource('crowd', walker);
            const z = i % 2 ? -1.22 : 2.22;
            const walk = streetMotion([[-6.75, z], [6.75, z]], { closed: false });
            let lastStep = 0;
            walker.scale.setScalar(.85);
            animations.push(t => {
                const p = walk(t + i * 13.7, .09 + .006 * (i % 4));
                const gait = t * (3.9 + .12 * (i % 4)) + i;
                const stride = Math.sin(gait) * p.pace;
                const step = Math.floor(gait / Math.PI);
                if (step !== lastStep && p.pace > .5) onSoundCue?.('step', p.x, z);
                lastStep = step;
                walker.position.set(p.x, .025 + .009 * Math.abs(stride), z);
                walker.rotation.y = p.angle + Math.PI / 2;
                walker.userData.legs.forEach((leg, j) => { leg.rotation.x = (j ? 1 : -1) * stride * .28; });
                walker.userData.arms.forEach((arm, j) => { arm.rotation.x = (j ? -1 : 1) * stride * .22; });
            });
        }
        const boat = riverLaunch(world, 0, .04, .62);
        soundSource('boat', boat);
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
        boat.userData.wake = wake;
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
        audible.length = 0;
        closeups.clear();
        world.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
        world.removeFromParent();
        world = new THREE.Group(); scene.add(world); animations = []; routes = null; foodRoutes = [];
    }
    function setPlace(place) {
        clearWorld();
        selectedPlace = place; action = 0; currentMoment = 0;
        living = false; sceneStart = time;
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
        const shuttleStop = detail && ['transit', 'suburb'].includes(selectedPlace?.id);
        controls.target.set(detail ? 0 : (WORLD_BOUNDS.minX + WORLD_BOUNDS.maxX) / 2, detail ? -.1 : .25, shuttleStop ? .32 : 0);
        camera.position.copy(controls.target).add(shuttleStop ? new THREE.Vector3(3.4, 2.2, -3) : INITIAL_OFFSET);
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
                if (boat) soundSource('boat', carrier, () => currentLeg === 'water');
                else soundSource('road', carrier);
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
        let y = leg === 'water' ? .04 : .038, pitch = 0;
        if (leg === 'road' && Math.abs(p.x - 9) < .22) {
            const fromDeck = p.y - .62;
            const ramp = THREE.MathUtils.clamp((1.88 - Math.abs(fromDeck)) / .98, 0, 1);
            y += .432 * ramp;
            const feet = Math.abs(fromDeck);
            const soften = THREE.MathUtils.smoothstep(feet, .87, 1.08) * (1 - THREE.MathUtils.smoothstep(feet, 1.71, 1.91));
            pitch = Math.atan(-Math.sign(fromDeck) * dir.y * .432 / .98) * soften;
        }
        carrier.position.set(p.x, y, p.y);
        carrier.rotation.set(0, -Math.atan2(dir.y, dir.x), pitch, 'YXZ');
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
    function render(dt = 0, still = false) {
        if (!alive || contextLost) return;
        if (!still) time += Math.min(dt, .05);
        animations.forEach(fn => fn(time));
        rescue.update(dt, still);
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
        onSoundFrame?.(audioFrame);
    }
    function audioFrame(output) {
        const right = camera.matrixWorld.elements;
        output({ ...viewPoint(), width, height, rightX: right[0], rightZ: right[2] }, readEmitters, selectedPlace?.id);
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
        for (const hit of raycaster.intersectObject(world, true)) {
            let visible = true;
            for (let node = hit.object; node; node = node.parent) if (!node.visible) { visible = false; break; }
            if (!visible) continue;
            return hit.object.userData.instanceTargets?.[hit.instanceId] || pickTarget(hit.object);
        }
        return null;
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
        viewPoint, glide, showFreight, audioFrame,
        get droneRecoveryActive() { return rescue.active; },
        filmCamera(p) { moveView(p.u, p.y || 0, p.v, p.zoom); },
        setCameraLocked(value) {
            controls.enabled = !value;
            if (launch) launch.visible = launch.userData.wake.visible = !value;
            if (value) { flight = null; following = false; }
        },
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
        setLiving(value) {
            if (living === value) return;
            living = value; sceneStart = time; render(0);
        },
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
