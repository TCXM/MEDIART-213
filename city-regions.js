/* Rural, suburban and working landscapes. Uses the same low-poly kit as the city. */
import { MathUtils, Vector3 } from 'three';
import { CROPS } from './food-journey.js';
import { createWorkingMachines } from './field-machines.js';
import { streetMotion } from './street-motion.js';
import { STREETS, REGIONAL_STREETS, CITY_CIRCUITS, FIELD_PLOTS, createSettlementLots, streetClearance, reservedForScene, fieldContains, pointAlongStreet } from './landscape-layout.js';

const buildingInfo = {
    tower: ['Apartment tower', 'Housing', 'Homes along the central streets, with shared space on the roof.'],
    midrise: ['Neighborhood apartments', 'Housing', 'Compact homes within walking distance of the river and local services.'],
    terrace: ['Terrace homes', 'Housing', 'Street-facing homes with a small planted entrance.'],
    cottage: ['Garden house', 'Housing', 'A small home set back from the lane behind a front garden.'],
    workshop: ['Repair workshop', 'Local industry', 'A small street-facing workshop for maintaining carts and equipment.'],
    factory: ['Repair hall', 'Local industry', 'A larger work bay with space for tools, parts and deliveries.'],
    greenhouse: ['Greenhouse', 'Food growing', 'Protected growing space among the western fields.']
};
function labelBuilding(model, x, z, kind, roof) {
    const [name, category, description] = buildingInfo[kind];
    const icon = kind === 'greenhouse' ? 'sprout' : ['workshop', 'factory'].includes(kind) ? 'tool' : 'home';
    model.userData.pick = { type: 'building', roof, item: { u: x, v: z, name, category, description, icon } };
}
export function createRegionalBuilders(kit) {
    const { group, box, mesh, tree, planter, bench, person, robot, table, lamp, building, riverLaunch, batch, material, animate, getAction, getJourney, isDetail } = kit;
    const machines = createWorkingMachines(kit);
    function house(g, x, z, color = '#d7cfac', scale = 1, setback = .69 * scale) {
        const h = group(g, x, 0, z);
        h.scale.setScalar(scale);
        box(h, 0, 0, 0, .9, .55, .75, color);
        mesh(h, 'gable', '#7e8a76', 0, .725, 0, 1, .35, .9);
        box(h, -.19, .18, .38, .17, .17, .015, '#8fb8b2', true);
        box(h, .2, 0, .38, .16, .34, .025, '#58786a');
        const curb = Math.max(.38, setback / scale);
        box(h, .2, .008, (.37 + curb) / 2, .17, .015, curb - .37, '#c4b79b');
        planter(h, -.28, .53);
        kit.near(h, layer => {
            for (const x of [-.29, -.09]) box(layer, x, .17, .394, .045, .2, .024, '#697d70');
            box(layer, -.19, .158, .395, .25, .024, .04, '#c5baa0');
            box(layer, -.19, .26, .394, .17, .014, .012, '#d6cbb2');
            mesh(layer, 'cylinder', '#b39e75', .253, .156, .399, .013, .012, .013).rotation.x = Math.PI / 2;
            box(layer, -.34, .62, -.21, .105, .25, .12, '#998575');
            box(layer, -.34, .865, -.21, .134, .032, .148, '#b8ac92');
        });
        return h;
    }
    function crate(g, x, z, y = 0, color = '#c87858') {
        const c = group(g, x, y, z);
        box(c, 0, 0, 0, .28, .15, .22, '#b99468');
        for (const dz of [-.115, .115]) {
            box(c, 0, .07, dz, .3, .025, .018, '#dec395');
            box(c, 0, .14, dz, .3, .025, .018, '#dec395');
        }
        c.userData.produce = [];
        for (let i = 0; i < 3; i++) c.userData.produce.push(mesh(c, 'sphere', color, -.08 + i * .08, .17, 0, .05, .045, .05));
        if (isDetail) kit.near(c, layer => {
            for (const x of [-.13, .13]) for (const z of [-.117, .117]) {
                box(layer, x, .012, z, .019, .14, .014, '#ac865d');
                for (const y of [.045, .126]) mesh(layer, 'sphere', '#697965', x, y, z * 1.06, .006, .006, .004);
            }
            for (let i = 0; i < 3; i++) {
                const sprig = mesh(layer, 'sphere', '#677f52', -.08 + i * .08, .212, .003, .022, .008, .011);
                sprig.rotation.y = i * 2;
            }
        });
        return c;
    }
    function crops(g, x, z, w = 2.5, d = 2, color = '#9eae63') {
        box(g, x, .005, z, w, .025, d, '#88785a');
        const rows = Math.max(2, Math.floor(d / .32));
        for (let r = 0; r < rows; r++) {
            const rz = z - d / 2 + .18 + r * .32;
            box(g, x, .035, rz, w - .15, .04, .12, '#6b6546');
            for (let dx = -w / 2 + .2; dx < w / 2; dx += .25) {
                mesh(g, 'sphere', color, x + dx, .105, rz, .09, .075, .075);
            }
        }
        kit.near(group(g, x, 0, z), layer => {
            // Each plant crown belongs to one of the existing furrows.
            for (let r = 0; r < rows; r++) {
                const rz = -d / 2 + .18 + r * .32;
                for (let dx = -w / 2 + .2; dx < w / 2; dx += .5) {
                    for (const side of [-1, 1]) {
                        const leaf = mesh(layer, 'sphere', side > 0 ? '#97af71' : '#6d915e', dx + side * .044, .166, rz, .024, .065, .032);
                        leaf.rotation.z = -side * .62;
                    }
                }
            }
        });
    }
    function greenhouse(g, x, z, w = 1.2, d = 1.7) {
        box(g, x, 0, z, w, .45, d, '#a4c8b5');
        box(g, x, .46, z, w + .05, .06, d + .05, '#cfdec0');
        for (let dz = -d / 2; dz <= d / 2 + .01; dz += .3) {
            box(g, x, 0, z + dz, w + .02, .025, .025, '#e3dfbd');
            for (const dx of [-w / 2, w / 2]) box(g, x + dx, 0, z + dz, .025, .5, .025, '#e3dfbd');
            box(g, x, .5, z + dz, w, .025, .025, '#e3dfbd');
        }
    }
    function fence(g, x, z, length, horizontal = true) {
        const f = group(g, x, 0, z);
        if (!horizontal) f.rotation.y = Math.PI / 2;
        for (let dx = -length / 2; dx <= length / 2; dx += .4) box(f, dx, 0, 0, .035, .25, .035, '#b9b38b');
        for (const y of [.1, .2]) box(f, 0, y, 0, length, .025, .025, '#ccc39b');
    }
    function factoryHall(g, x, z, scale = 1) {
        const h = group(g, x, 0, z);
        h.scale.setScalar(scale);
        box(h, 0, 0, 0, 1.8, .7, 1.15, '#7c8a87');
        for (let i = 0; i < 3; i++) {
            const roof = box(h, -.61 + i * .61, .78, 0, .6, .055, 1.24, '#bdc3ae');
            roof.rotation.z = .25;
            box(roof, 0, .5, .06, .58, .32, .52, '#497184');
        }
        box(h, -.4, 0, .59, .65, .5, .025, '#344f53');
        for (let i = 0; i < 4; i++) box(h, .15 + i * .16, .4, .59, .1, .15, .018, '#b6cbbb', true);
        mesh(h, 'cylinder', '#9aaba1', .72, .55, -.7, .18, 1.1, .18);
        return h;
    }
    function wheelServiceArm(g) {
        const robot = group(g);
        robot.userData.dynamic = true;
        box(robot, -.32, .267, .29, .19, .036, .13, '#566e64');
        mesh(robot, 'cylinder', '#869988', -.32, .35, .29, .062, .10, .062);
        const shoulder = new Vector3(-.32, .405, .29);
        const elbow = new Vector3(), wrist = new Vector3(), axis = new Vector3();
        const up = new Vector3(0, 1, 0);
        const joint = (radius, color) => mesh(robot, 'sphere', color, 0, 0, 0, radius, radius, radius);
        joint(.052, '#516860').position.copy(shoulder);
        const elbowJoint = joint(.043, '#627d70'), wristJoint = joint(.031, '#647d73');
        const upper = mesh(robot, 'cylinder', '#d1aa6d', 0, 0, 0, .037, 1, .037);
        const forearm = mesh(robot, 'cylinder', '#c6b78e', 0, 0, 0, .026, 1, .026);
        const driver = group(robot);
        mesh(driver, 'cylinder', '#738f80', 0, 0, -.022, .027, .056, .027).rotation.x = Math.PI / 2;
        mesh(driver, 'cylinder', '#4d6258', 0, 0, -.061, .015, .024, .015).rotation.x = Math.PI / 2;
        box(driver, 0, .012, -.065, .023, .011, .016, '#c7b484');
        const light = mesh(robot, 'sphere', '#a6d6a9', -.32, .36, .357, .015, .015, .012, true);
        function link(part, a, b) {
            part.position.lerpVectors(a, b, .5);
            axis.subVectors(b, a);
            part.scale.y = axis.length();
            part.quaternion.setFromUnitVectors(up, axis.normalize());
        }
        return (engage, driverAngle) => {
            // Service the fastener at twelve o'clock. The socket only extends
            // after the fixture has indexed the next bolt into that position.
            wrist.set(MathUtils.lerp(-.41, -.65, engage), MathUtils.lerp(.55, .446, engage), MathUtils.lerp(.35, .249, engage));
            axis.subVectors(wrist, shoulder);
            const height = Math.sqrt(Math.max(0, .231 ** 2 - axis.lengthSq() / 4));
            axis.normalize();
            elbow.copy(up).addScaledVector(axis, -axis.y).normalize().multiplyScalar(height)
                .addScaledVector(shoulder, .5).addScaledVector(wrist, .5);
            link(upper, shoulder, elbow); link(forearm, elbow, wrist);
            elbowJoint.position.copy(elbow); wristJoint.position.copy(wrist);
            driver.position.copy(wrist); driver.rotation.z = driverAngle;
            light.visible = engage > .96;
        };
    }
    function lane(g, a, b, width, color = '#76846f', y = .025) {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const road = box(g, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, length, .012, width, color);
        road.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    function terrace(g, x, z, variant) {
        const t = group(g, x, 0, z);
        const h = .52 + variant * .3;
        box(t, 0, 0, 0, .72, h, .64, '#8b9a89');
        box(t, 0, h, 0, .77, .035, .69, '#b5baa2');
        for (const dx of [-.22, 0, .22]) {
            box(t, dx, .27, .33, .12, .12, .015, '#c9d1b0', true);
            box(t, dx, h - .19, .33, .12, .1, .015, '#a2c1b3', true);
        }
        box(t, .1, 0, .33, .13, .24, .025, '#4e6b60');
        planter(t, -.2, .44, 0, .22);
    }
    function landscape(g, places, stories) {
        // Streets continue through districts; only their grain and width change.
        for (const street of STREETS) for (let i = 1; i < street.points.length; i++) {
            if (street.id.startsWith('bridge-')) continue; // Deck and ramps span the canal.
            const a = street.points[i - 1], b = street.points[i];
            const bank = street.id.endsWith('-bank');
            const paved = bank || street.id.startsWith('city-') || street.width >= .2;
            const width = street.width;
            lane(g, a, b, width + (bank ? .17 : paved ? .065 : .035), paved ? '#a3a794' : '#a49676', .009);
            lane(g, a, b, width, paved ? '#63736d' : '#a09473', .023);
            if (i < street.points.length - 1) mesh(g, 'cylinder', paved ? '#63736d' : '#a09473', b[0], .028, b[1], width / 2, .012, width / 2);
            if (bank) {
                for (let x = a[0] + .27; x < b[0] - .15; x += .52) {
                    if (streetClearance(x, a[1], STREETS.filter(s => s !== street)) < .25) continue;
                    box(g, x, .035, a[1], .16, .003, .014, '#c5bc96');
                }
                for (const x of [-4.5, -.5, 4.5, 9]) for (const side of [-1, 1]) {
                    for (let stripe = -2; stripe <= 2; stripe++) box(g, x + side * .37, .037, a[1] + stripe * .058, .095, .003, .029, '#cfceaf');
                }
            }
        }
        const lots = createSettlementLots(places, stories);
        for (const lot of lots) {
            const { kind, height, variant } = lot;
            const parcel = group(g, lot.x, 0, lot.z);
            parcel.rotation.y = lot.facing;
            if (kind !== 'garden') {
                const roof = kind === 'tower' || kind === 'midrise' ? height + .22 : kind === 'terrace' ? .66 + variant * .3 : .7;
                labelBuilding(parcel, lot.x, lot.z, kind, roof);
            }
            if (kind === 'tower' || kind === 'midrise') {
                building(parcel, 0, 0, height, variant > .72 ? '#9c907a' : variant > .4 ? '#617e74' : '#627e7b', variant);
            } else if (kind === 'terrace') terrace(parcel, 0, 0, variant);
            else if (kind === 'workshop') factoryHall(parcel, 0, 0, .42);
            else if (kind === 'garden') {
                planter(parcel, -.13, 0, 0, .42);
                tree(parcel, .18, -.18, .65);
            } else house(parcel, 0, 0, variant > .5 ? '#b6bca1' : '#a7b59e', .72, lot.setback);
            if (kind !== 'garden' && kind !== 'cottage') {
                const dx = kind === 'terrace' ? .1 : kind === 'workshop' ? -.4 * .42 : 0;
                const threshold = kind === 'workshop' ? .59 * .42 : .34;
                if (lot.setback > threshold) lane(parcel, [dx, threshold], [dx, lot.setback], .11, '#b7b49a', .012);
            }
        }

        // Homes follow the same lanes out of town, with gardens appearing first
        // and larger growing plots only further out. No separate village slab.
        const occupied = lots.map(({ x, z }) => ({ x, z }));
        for (const id of ['village-lane', 'village-link', 'suburban-avenue', 'garden-street', 'east-bank-lane']) {
            const street = REGIONAL_STREETS.find(item => item.id === id);
            const length = street.points.slice(1).reduce((sum, b, i) => sum + Math.hypot(b[0] - street.points[i][0], b[1] - street.points[i][1]), 0);
            for (let d = .9; d < length - .4; d += 1.65) for (const side of [-1, 1]) {
                const p = pointAlongStreet(street, d);
                const nx = Math.sin(p.angle) * side, nz = Math.cos(p.angle) * side;
                const x = p.x + nx * .85, z = p.z + nz * .85;
                if (reservedForScene(x, z, places, stories, .35) || fieldContains(x, z, .5)) continue;
                if (streetClearance(x, z) < .5 || occupied.some(o => Math.hypot(o.x - x, o.z - z) < .95)) continue;
                const home = house(g, x, z, side > 0 ? '#b5bca2' : '#c0c2aa', .75, .85 - street.width / 2);
                home.rotation.y = Math.atan2(-nx, -nz);
                labelBuilding(home, x, z, 'cottage', .68);
                if (Math.floor(d) % 3 === 0) {
                    tree(g, x + nx * .4, z + nz * .4, .7);
                    fence(g, x + nx * .5, z + nz * .5, .6);
                }
                occupied.push({ x, z });
            }
        }

        for (const plot of FIELD_PLOTS) {
            const field = group(g, plot.x, 0, plot.z);
            field.rotation.y = -plot.angle;
            const [name, icon, description] = plot.use === 'grain'
                ? ['Grain fields', 'grain', 'The harvester cuts one row at a time and turns at the end of the field.']
                : plot.use === 'fertilize'
                    ? ['Drone-tended beds', 'drone', 'A farm drone spreads fertilizer in straight passes above the beds.']
                    : ['Growing beds', 'sprout', 'Rows of vegetables share this strip of cultivated land.'];
            field.userData.pick = { type: 'site', roof: .22, item: {
                u: plot.x, v: plot.z, name, icon, description, category: 'Food growing', visitId: 'farm'
            } };
            if (plot.use === 'grain') machines.harvest(field, plot);
            else crops(field, 0, 0, plot.w, plot.d, plot.crop);
            if (plot.use === 'fertilize') machines.fertilize(field, plot);
            // Short hedges are field boundaries, not borders around a district.
            for (let i = 0; i < plot.w; i += .6) tree(field, -plot.w / 2 + i, -plot.d / 2 - .22, .38);
        }
        // The couriers circle two city blocks, staying above the street grid.
        for (const [index, phase] of [[0, 1], [6, 5]]) {
            const craft = machines.drone(g, false);
            kit.registerDrone(craft, index === 0 ? 'north' : 'south');
            const loop = streetMotion(CITY_CIRCUITS[index], { radius: .4 });
            animate(t => {
                const p = loop(t + phase, .47);
                const next = loop(t + phase + .18, .47);
                craft.position.set(p.x, 3.25 + .06 * Math.sin(t + phase), p.z);
                craft.rotation.set(-.45 * Math.sin(next.angle - p.angle), p.angle, -.035, 'YXZ');
            });
        }
        const glasshouse = group(g, -11.4, 0, -8.7);
        greenhouse(glasshouse, 0, 0, .9, 1.15);
        labelBuilding(glasshouse, -11.4, -8.7, 'greenhouse', .54);
        lane(g, [-11.5, -5.15], [-11.5, -4.25], .22, '#a09473');
        lane(g, [-11, 5.6], [-11, 6.9], .12);
        labelBuilding(house(g, -13.5, -6.4, '#b8bba0', .75), -13.5, -6.4, 'cottage', .68);
        lane(g, [-13.35, -5.89], [-13.2, -4.25], .12, '#a2aa8b');
        lane(g, [-13.2, -4.25], [-11.5, -4.25], .12, '#a2aa8b');
        lane(g, [-12.95, -10.8], [-12.8, -7.8], .075, '#6c9c8c', .018);
        for (let i = 0; i < 7; i++) tree(g, -15.9 + i * .52, -2.3 + Math.sin(i) * .24, .8);

        // Industry grows out of the eastern mixed-use streets. Smaller repair
        // shops, homes and loading courts lead to the larger halls further out.
        for (const [x, z, scale] of [[13.5, -9, 1.05], [13.7, -6.6, .95]]) {
            const hall = factoryHall(g, x, z, scale);
            hall.rotation.y = Math.PI / 2;
            labelBuilding(hall, x, z, 'factory', 1.15 * scale);
            box(g, x + .85, .008, z, .8, .015, 1.05, '#8f9987');
            lane(g, [x + .65, z], [15.2, z], .22);
            for (let i = 0; i < 2; i++) crate(g, x + .8, z + .5 + i * .28);
            occupied.push({ x, z });
        }
        for (const [x, z] of [[8, -3], [7, -6], [5, -7]]) {
            if (reservedForScene(x, z, places, stories, .2) || occupied.some(o => Math.hypot(o.x - x, o.z - z) < 1)) continue;
            labelBuilding(factoryHall(g, x, z, .44), x, z, 'workshop', .53);
            occupied.push({ x, z });
        }
        lane(g, [11, -5.3], [11, -4.1], .22);

        // The green corridor crosses the settlement edge instead of enclosing it.
        const pond = group(g, .5, 0, -10.4);
        pond.userData.pick = { type: 'site', roof: .08, item: {
            u: .5, v: -10.4, name: 'Watershed pond', icon: 'water', category: 'Water & habitat',
            description: 'A low basin beside the woodland path that holds rainwater.'
        } };
        mesh(pond, 'cylinder', '#6e9c8c', 0, .018, 0, 1.65, .025, .85);
        mesh(pond, 'cylinder', '#6e9c8c', 1.2, .018, .3, .8, .025, .65);
        bench(g, -.6, -9.35); bench(g, 1.4, -9.25);
        lane(g, [-2, -8.6], [-.6, -9.35], .09, '#a4ac91');
        for (let i = 0; i < 240; i++) {
            const x = -16 + ((i * 7.31) % 32), z = -12 + ((i * 3.77) % 24);
            if (z > -.6 && z < 2 || fieldContains(x, z, .5) || reservedForScene(x, z, places, stories, .3)) continue;
            if (streetClearance(x, z) < .35 || occupied.some(o => Math.hypot(o.x - x, o.z - z) < .65)) continue;
            if (Math.hypot((x - .5) / 1.9, (z + 10.3) / 1.1) < 1.1) continue;
            tree(g, x, z, .6 + (i % 4) * .22);
        }
        for (const [x, z] of [[-4, -10.5], [4.6, -11.2]]) {
            const turbine = group(g, x, 0, z);
            turbine.userData.pick = { type: 'site', roof: 1.78, item: {
                u: x, v: z, name: 'Wind turbine', icon: 'wind', category: 'Local energy',
                description: 'A small turbine on the ridge helps supply the neighborhood.'
            } };
            box(turbine, 0, 0, 0, .04, 1.3, .04, '#bdc8ad');
            const rotor = group(turbine, 0, 1.3, .04); rotor.userData.dynamic = true;
            mesh(rotor, 'sphere', '#d4d9be', 0, 0, 0, .06, .06, .06);
            for (let blade = 0; blade < 3; blade++) {
                const hub = group(rotor); hub.rotation.z = blade * Math.PI * 2 / 3;
                box(hub, 0, .04, 0, .045, .44, .025, '#d4d9be');
            }
            animate(t => { rotor.rotation.z = t * .35; });
        }
        for (const street of REGIONAL_STREETS.filter(s => ['village-lane', 'suburban-avenue', 'works-street'].includes(s.id))) {
            for (let d = 1.5; d < 12; d += 3.2) {
                const p = pointAlongStreet(street, d);
                const x = p.x + Math.sin(p.angle) * .24, z = p.z + Math.cos(p.angle) * .24;
                if (!reservedForScene(x, z, places, stories)) lamp(g, x, z);
            }
        }
    }
    function landmark(parent, place, large = false) {
        const g = group(parent, large ? 0 : place.u, 0, large ? 0 : place.v);
        g.userData.pick = { type: 'place', item: place, roof: place.id === 'riverside' ? 1.18 : 1.02 };
        const c = place.color, id = place.id;
        if (large) box(g, 0, -.015, 0, 3.5, .05, 2.9, id === 'factory' ? '#8c9685' : '#93a47c');
        let helper, moving, moored, rider, handoffProp, serviceArm, attendant, vendor;
        let previousTransfer = 0, previousBeat = 0;
        const result = group(g); result.userData.dynamic = true;
        const cargo = crate(g, .4, .45, .03);
        cargo.userData.dynamic = true;
        if (id === 'farm') {
            crops(g, -.85, -.35, 1.25, 1.5, '#8ba962');
            crops(g, .7, -.7, 1.35, .8, '#c2b874');
            box(g, .62, 0, .1, 1.4, .07, .85, '#c2b58f');
            box(g, .65, .78, -.08, 1.5, .06, .42, c);
            [-.02, 1.3].forEach(x => box(g, x, 0, -.15, .035, .8, .035, '#839478'));
            for (const x of [.07, .33, .59, .85, 1.11]) box(g, x, .76, -.08, .028, .026, .45, '#87977b');
            table(g, .7, .18, .75, .35);
            box(g, .2, .041, 1.17, .38, .116, .17, '#9e9f83');
            crate(g, .98, -.19, .072, '#a9a676');
            box(g, -.82, .033, .51, 1.36, .027, .036, '#749284');
            attendant = kit.faceActivity(person(g, 1.09, .46, '#d0b281', .07), .7, .35);
            helper = robot(g, .08, .55);
        } else if (id === 'riverside') {
            if (large) box(g, 0, .04, -.45, 4.9, .035, 1.1, '#4a8688');
            box(g, 0, .08, .25, 2.5, .08, .6, '#b6a07b');
            for (let x = -1.1; x < 1.2; x += .35) box(g, x, .16, .25, .015, .012, .6, '#d1bf96');
            for (const x of [-1.12, 1.12]) {
                box(g, x, .039, -.045, .084, .24, .075, '#84795d');
                box(g, x, .19, .005, .108, .041, .089, '#77877a');
            }
            for (const x of [.34, .78]) {
                box(g, x, .16, .42, .045, .98, .045, '#839b90');
                box(g, x, 1.11, -.04, .045, .05, .97, c);
            }
            box(g, .56, 1.08, -.45, .48, .06, .05, c);
            moving = group(g, -.35, .85, .3); moving.userData.dynamic = true;
            box(moving, 0, -.3, 0, .025, .3, .025, '#d4d8bc');
            box(moving, 0, -.32, 0, .18, .025, .08, '#c7d7be');
            moored = riverLaunch(g, .71, .075, -.45);
            moored.rotation.y = Math.PI;
            moored.userData.dynamic = true;
            if (isDetail) kit.soundSource('boat', moored, () => moored.visible && kit.isLiving() && (kit.sceneAge() % 12) / 12 > .68);
            batch(moored);
            if (isDetail) moored.traverse(o => { if (o.isMesh) kit.clipAtStreetEnds(o, 2.45); });
            attendant = kit.faceActivity(person(g, -.16, .665, '#a7bca7', .04), .59, .22);
            helper = robot(g, -.85, .65);
        } else if (id === 'village') {
            house(g, -1.05, -.5, '#dec8a1', .8);
            box(g, .65, .65, -.45, 1.1, .05, .6, c);
            [-.48, .48].forEach(dx => box(g, .65 + dx, 0, -.6, .025, .68, .025, '#8f9e7c'));
            table(g, .65, -.35, .85, .38);
            for (const x of [.42, .81]) {
                crate(g, x, -.35, .265, x < .5 ? '#c99865' : '#86a65d').scale.setScalar(.69);
            }
            mesh(g, 'cylinder', '#afb59b', -.1, .16, .1, .24, .32, .24);
            bench(g, -1.08, .77);
            attendant = kit.faceActivity(person(g, -.48, .52, '#b09fb8', .04), -.26, .58);
            vendor = kit.faceActivity(person(g, .83, .27, '#b8bb90', .04), -.48, .52);
            vendor.userData.arms[1].userData.dynamic = true;
            helper = robot(g, .3, .65);
            handoffProp = group(g);
            handoffProp.userData.dynamic = true;
            handoffProp.rotation.y = Math.PI;
            mesh(handoffProp, 'cylinder', '#739c8a', 0, .045, 0, .058, .09, .058);
            mesh(handoffProp, 'torus', '#618675', .062, .059, 0, .035, .042, .022);
            box(handoffProp, -.07, .044, 0, .092, .023, .023, '#91b1a0').rotation.z = -.51;
            mesh(handoffProp, 'cylinder', '#839c89', -.112, .074, 0, .027, .019, .027);
        } else if (id === 'suburb') {
            house(g, -.95, -.5, '#d4d7b8', .8);
            house(g, .95, -.5, '#d8c6b2', .8);
            box(g, 0, .02, .95, 3.3, .025, .42, '#677b74');
            box(g, -.1, .029, .664, 1.19, .047, .15, '#c4ba96');
            for (const x of [-.53, -.38, -.23, -.08, .07, .22]) box(g, x, .047, 1.143, .09, .004, .012, '#d7d2ac');
            bench(g, 0, .16);
            const stopSign = group(g, 1.24, 0, .28);
            box(stopSign, 0, 0, 0, .035, .75, .035, '#879f8b');
            box(stopSign, 0, .75, 0, .25, .15, .045, c);
            box(stopSign, -.04, .779, .029, .127, .068, .012, '#536f67');
            for (const x of [-.068, -.014]) mesh(stopSign, 'cylinder', '#dbc391', x, .785, .038, .011, .008, .011).rotation.x = Math.PI / 2;
            rider = person(g, -.3, .48, '#a2bba7', .045);
            rider.userData.dynamic = true;
            moving = kit.shuttle(g, '#829d8b', true); moving.userData.dynamic = true;
        } else {
            box(g, 0, 0, -.95, 3, .85, .065, '#7f8d87');
            for (let i = 0; i < 4; i++) {
                const roof = box(g, -.95 + i * .65, .88, -.7, .62, .05, .65, c);
                roof.rotation.z = .2;
            }
            table(g, -.65, .12, .85, .5);
            box(g, .65, .18, -.1, .45, .08, 1.1, '#5e7473');
            for (let i = 0; i < 6; i++) box(g, .65, .26, -.52 + i * .17, .47, .025, .025, '#b8c5b1');
            if (large) {
                for (const x of [.46, .84]) {
                    for (const z of [-.54, .32]) box(g, x, .039, z, .035, .16, .04, '#72877b');
                    box(g, x, .264, -.1, .025, .049, 1.1, '#879c8a');
                }
                for (const [z, fill] of [[-.36, '#c4b184'], [.19, '#92b09a']]) {
                    box(g, .65, .285, z, .24, .045, .17, '#7a9387');
                    for (const x of [.57, .65, .73]) mesh(g, 'cylinder', fill, x, .352, z, .026, .045, .026);
                }
            }
            attendant = kit.faceActivity(person(g, -.92, .482, '#b8a0bf', .04), -.77, .12);
            if (large) {
                const panel = box(g, -.94, .281, .30, .16, .029, .08, '#6a8777');
                panel.rotation.x = -.24;
                for (const x of [-.98, -.942]) box(g, x, .311, .315, .018, .004, .023, '#c1dbab', true);
            }
            moving = group(g, -.65, .407, .12); moving.userData.dynamic = true;
            const wheel = mesh(moving, 'cylinder', '#52666a', 0, 0, 0, .14, .07, .14);
            wheel.rotation.x = Math.PI / 2;
            const hub = mesh(moving, 'cylinder', '#afad8c', 0, 0, .041, .064, .017, .064);
            hub.rotation.x = Math.PI / 2;
            for (let i = 0; i < 5; i++) {
                const angle = Math.PI / 2 + i * Math.PI * 2 / 5;
                mesh(moving, 'sphere', '#e2d3ae', Math.cos(angle) * .039, Math.sin(angle) * .039, .055, .009, .009, .006);
            }
            for (const x of [-.83, -.49]) box(g, x, .275, .12, .038, .14, .13, '#778b7c');
            if (large) serviceArm = wheelServiceArm(g);
            const spanner = group(g, -.38, .277, -.045);
            box(spanner, 0, 0, 0, .105, .016, .025, '#72887d');
            mesh(spanner, 'torus', '#b9c4ad', -.052, .009, 0, .023, .021, .026).rotation.x = Math.PI / 2;
        }
        if (helper) helper.userData.dynamic = true;
        if (attendant) attendant.userData.arms[0].userData.dynamic = true;
        const grip = vendor ? new Vector3() : null;
        if (id === 'riverside') kit.near(g, layer => {
            const trolley = group(layer);
            trolley.userData.dynamic = true;
            box(trolley, 0, 0, 0, .48, .046, .075, '#879783');
            for (const x of [-.22, .22]) {
                mesh(trolley, 'cylinder', '#556b60', x, .043, 0, .04, .025, .04).rotation.z = Math.PI / 2;
            }
            const cable = mesh(layer, 'cylinder', '#54665a', 0, 0, 0, .009, 1, .009);
            cable.userData.dynamic = true;
            for (const x of [-1.09, -.82]) mesh(layer, 'cylinder', '#6f8173', x, .198, .12, .031, .074, .031);
            for (let turn = 0; turn < 4; turn++) {
                mesh(layer, 'torus', '#b49b78', -.95, .172 + turn * .01, .12, .092, .057, .046).rotation.x = Math.PI / 2;
            }
            return () => {
                trolley.position.set(.56, 1.055, moving.position.z);
                const length = Math.max(.02, 1.055 - moving.position.y);
                cable.position.set(moving.position.x, 1.055 - length / 2, moving.position.z);
                cable.scale.y = length;
            };
        });
        animate(t => {
            const j = getJourney();
            const progress = isDetail ? getAction() : 0;
            cargo.userData.produce.forEach(o => { o.material = material(CROPS[j.crop].color); });
            result.traverse(o => {
                if (o.userData.produce) o.userData.produce.forEach(produce => { produce.material = material(CROPS[j.crop].color); });
            });
            result.visible = progress > .5;
            if (id === 'riverside') helper.position.set(-.85 + .38 * progress, .04, .73);
            if (moving) {
                if (id === 'suburb') {
                    if (isDetail) kit.stagePickup(moving, rider, true);
                    else { moving.position.set(-.21, .04, .95); moving.userData.entry.ramp.visible = false; }
                }
                else if (id === 'riverside') moving.position.y = .85 - Math.sin(progress * Math.PI) * .25;
                else if (serviceArm) {
                    const turn = kit.isLiving() ? kit.sceneAge() / 2.35 : progress * 5;
                    const fastener = Math.floor(turn), beat = turn - fastener;
                    const index = MathUtils.smoothstep(beat, .03, .24);
                    moving.rotation.z = (fastener + index) * Math.PI * 2 / 5;
                    const engage = MathUtils.smoothstep(beat, .29, .45) - MathUtils.smoothstep(beat, .72, .92);
                    serviceArm(engage, MathUtils.smoothstep(beat, .47, .70) * Math.PI * 2);
                    if (previousBeat < .46 && beat >= .46) kit.soundCue?.('tool', -.65, .16);
                    previousBeat = beat;
                    const check = MathUtils.smoothstep(beat, .76, .86) - MathUtils.smoothstep(beat, .89, .99);
                    kit.lookAtActivity(attendant, MathUtils.lerp(-.65, -.942, check), .42 - .10 * check, .20 + .115 * check, .12 * check);
                    kit.reachActivity(attendant, 0, -.942, .319, .332, check);
                }
            }
            if (handoffProp) {
                const beat = kit.isLiving() ? (kit.sceneAge() % 9) / 9 : progress;
                const ease = MathUtils.smoothstep;
                const delivery = ease(beat, .07, .37) * (kit.isLiving() ? 1 - ease(beat, .65, .91) : 1);
                helper.position.set(.32 - .66 * delivery, .04, .69);
                helper.rotation.y = -Math.PI / 2;
                const take = ease(beat, .48, .57);
                const lift = ease(beat, .48, .60);
                const carry = ease(beat, .70, .86);
                const hand = kit.reachActivity(attendant, 0, -.402, .297 + .079 * lift - .163 * carry,
                    .66 - .06 * lift - .017 * carry, ease(beat, .35, .48));
                g.worldToLocal(hand.getWorldPosition(grip));
                handoffProp.position.set(MathUtils.lerp(helper.position.x, grip.x + .062, take),
                    MathUtils.lerp(.233 + .038 * take, grip.y - .059, take), MathUtils.lerp(.66, grip.z, take));
                if (previousBeat < .55 && beat >= .55) kit.soundCue?.('can', handoffProp.position.x, handoffProp.position.z);
                previousBeat = beat;
                kit.lookAtActivity(attendant, handoffProp.position.x, handoffProp.position.y + .07, handoffProp.position.z);
                kit.lookAtActivity(vendor, -.48, .37, .52, Math.sin(t * 1.8) * .06);
                kit.reachActivity(vendor, 1, .73, .4 + .025 * Math.sin(t * 8), .39, ease(beat, .58, .68) - ease(beat, .77, .92));
            }
            cargo.visible = id === 'farm' && isDetail;
            if (id === 'riverside') {
                moored.visible = isDetail || !kit.boatAway();
                const transfer = !kit.isLiving() && j.dispatched ? 1 : progress;
                if (isDetail && previousTransfer < .26 && transfer >= .26 && transfer - previousTransfer < .25) kit.soundCue?.('tool', .48, .16);
                if (isDetail && previousTransfer < .94 && transfer >= .94 && transfer - previousTransfer < .25) kit.soundCue?.('dock', .59, -.45);
                previousTransfer = transfer;
                const lift = Math.sin(transfer * Math.PI);
                cargo.visible = (j.packed || kit.isLiving()) && moored.visible;
                const beat = (kit.sceneAge() % 12) / 12;
                const landed = kit.isLiving() && beat >= .65;
                const departure = landed ? Math.min(1, (beat - .68) / .27) : 0;
                const drift = Math.max(0, departure) ** 1.5 * 3.68;
                moored.position.x = .71 - drift;
                moored.visible &&= departure < 1;
                cargo.visible &&= moored.visible && .59 - drift > -2.47;
                cargo.position.set(landed ? .59 - drift : .4 + .19 * transfer, landed ? .215 : .165 + .05 * transfer + .36 * lift, landed ? -.45 : .35 - .8 * transfer);
                moving.position.set(.4 + .19 * transfer, .635 + .05 * transfer + .36 * lift, .35 - .8 * transfer);
                const signal = MathUtils.smoothstep(transfer, .12, .33) - MathUtils.smoothstep(transfer, .77, .95);
                kit.lookAtActivity(attendant, landed ? moored.position.x : moving.position.x, landed ? .32 : moving.position.y - .2, moving.position.z);
                kit.reachActivity(attendant, 0, .11, .43 + .021 * Math.sin(t * 7), .59, signal);
            } else if (id === 'farm') {
                const ease = (value, start, end) => {
                    const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
                    return t * t * (3 - 2 * t);
                };
                const beat = kit.isLiving() ? (kit.sceneAge() % 10) / 10 : progress;
                const load = ease(beat, .12, .28), travel = ease(beat, .30, .59), unload = ease(beat, .60, .71);
                const back = kit.isLiving() ? ease(beat, .76, .99) : 0;
                const cartX = .7 - .5 * travel, cartZ = .49 + .42 * travel;
                cargo.position.set(cartX, .265 - .021 * load - .087 * unload, .18 + .31 * load + .42 * travel + .26 * unload);
                if ((previousBeat < .28 && beat >= .28) || (previousBeat < .71 && beat >= .71)) {
                    kit.soundCue?.('crate', cargo.position.x, cargo.position.z);
                }
                previousBeat = beat;
                helper.position.set(cartX + .50 * back, .045, cartZ - .42 * back);
                helper.rotation.y = -.83 * Math.sin(Math.PI * travel) + 2.3 * back;
                cargo.visible &&= beat < .91 || !kit.isLiving();
                kit.lookAtActivity(attendant, cargo.position.x, cargo.position.y + .14, cargo.position.z);
                const signal = ease(beat, .15, .28) - ease(beat, .38, .52);
                kit.reachActivity(attendant, 0, .89, .36, .50 + .05 * travel, signal);
            }
        });
        batch(g);
        return g;
    }
    return { landscape, landmark, crate };
}
