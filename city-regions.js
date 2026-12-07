/* Rural, suburban and working landscapes. Uses the same low-poly kit as the city. */
import { CROPS } from './food-journey.js';
import { createWorkingMachines } from './field-machines.js';
import { streetMotion } from './street-motion.js';
import { STREETS, REGIONAL_STREETS, CITY_CIRCUITS, FIELD_PLOTS, createSettlementLots, streetClearance, reservedForScene, fieldContains, pointAlongStreet } from './landscape-layout.js';
export function createRegionalBuilders(kit) {
    const { group, box, mesh, tree, planter, bench, person, robot, table, lamp, building, riverLaunch, batch, material, animate, getAction, getJourney, isDetail } = kit;
    const machines = createWorkingMachines(kit);
    function house(g, x, z, color = '#d7cfac', scale = 1) {
        const h = group(g, x, 0, z);
        h.scale.setScalar(scale);
        box(h, 0, 0, 0, .9, .55, .75, color);
        mesh(h, 'gable', '#7e8a76', 0, .725, 0, 1, .35, .9);
        box(h, -.19, .18, .38, .17, .17, .015, '#8fb8b2', true);
        box(h, .2, 0, .38, .16, .34, .025, '#58786a');
        box(h, .2, .008, .53, .2, .015, .32, '#c4b79b');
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
            if (lot.inBlock) {
                // A short threshold, not another lane around the parcel.
                box(parcel, 0, .003, .398, .32, .009, .13, '#aab09b');
            }
            if (kind === 'tower' || kind === 'midrise') {
                building(parcel, 0, 0, height, variant > .72 ? '#9c907a' : variant > .4 ? '#617e74' : '#627e7b', variant);
            } else if (kind === 'terrace') terrace(parcel, 0, 0, variant);
            else if (kind === 'workshop') factoryHall(parcel, 0, 0, .42);
            else if (kind === 'garden') {
                planter(parcel, -.13, 0, 0, .42);
                tree(parcel, .18, -.18, .65);
            } else house(parcel, 0, 0, variant > .5 ? '#b6bca1' : '#a7b59e', .72);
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
                const home = house(g, x, z, side > 0 ? '#b5bca2' : '#c0c2aa', .75);
                home.rotation.y = Math.atan2(-nx, -nz);
                lane(g, [x - nx * .3, z - nz * .3], [p.x, p.z], .075, '#a9ae96');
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
            if (plot.use === 'grain') machines.harvest(field, plot);
            else crops(field, 0, 0, plot.w, plot.d, plot.crop);
            if (plot.use === 'fertilize') machines.fertilize(field, plot);
            // Short hedges are field boundaries, not borders around a district.
            for (let i = 0; i < plot.w; i += .6) tree(field, -plot.w / 2 + i, -plot.d / 2 - .22, .38);
        }
        // The couriers circle two city blocks, staying above the street grid.
        for (const [index, phase] of [[0, 1], [6, 5]]) {
            const craft = machines.drone(g, false);
            const loop = streetMotion(CITY_CIRCUITS[index], { radius: .4 });
            animate(t => {
                const p = loop(t + phase, .47);
                const next = loop(t + phase + .18, .47);
                craft.position.set(p.x, 2.7 + .06 * Math.sin(t + phase), p.z);
                craft.rotation.set(-.45 * Math.sin(next.angle - p.angle), p.angle, -.035, 'YXZ');
            });
        }
        greenhouse(g, -11.4, -8.7, .9, 1.15);
        lane(g, [-11.5, -5.15], [-11.5, -4.25], .22, '#a09473');
        lane(g, [-11, 5.6], [-11, 6.9], .12);
        house(g, -13.5, -6.4, '#b8bba0', .75);
        lane(g, [-13.5, -5.85], [-13.2, -4.25], .12, '#a2aa8b');
        lane(g, [-13.2, -4.25], [-11.5, -4.25], .12, '#a2aa8b');
        lane(g, [-12.95, -10.8], [-12.8, -7.8], .075, '#6c9c8c', .018);
        for (let i = 0; i < 7; i++) tree(g, -15.9 + i * .52, -2.3 + Math.sin(i) * .24, .8);

        // Industry grows out of the eastern mixed-use streets. Smaller repair
        // shops, homes and loading courts lead to the larger halls further out.
        for (const [x, z, scale] of [[13.5, -9, 1.05], [13.7, -6.6, .95]]) {
            const hall = factoryHall(g, x, z, scale);
            hall.rotation.y = Math.PI / 2;
            box(g, x + .85, .008, z, .8, .015, 1.05, '#8f9987');
            lane(g, [x + .65, z], [15.2, z], .22);
            for (let i = 0; i < 2; i++) crate(g, x + .8, z + .5 + i * .28);
            occupied.push({ x, z });
        }
        for (const [x, z] of [[8, -3], [7, -6], [5, -7]]) {
            if (reservedForScene(x, z, places, stories, .2) || occupied.some(o => Math.hypot(o.x - x, o.z - z) < 1)) continue;
            factoryHall(g, x, z, .44);
            occupied.push({ x, z });
        }
        lane(g, [11, -5.3], [11, -4.1], .22);

        // The green corridor crosses the settlement edge instead of enclosing it.
        mesh(g, 'cylinder', '#6e9c8c', .5, .018, -10.4, 1.65, .025, .85);
        mesh(g, 'cylinder', '#6e9c8c', 1.7, .018, -10.1, .8, .025, .65);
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
        g.userData.pick = { type: 'place', item: place };
        const c = place.color, id = place.id;
        if (large) box(g, 0, -.015, 0, 3.5, .05, 2.9, id === 'factory' ? '#8c9685' : '#93a47c');
        let helper, moving, moored;
        const result = group(g); result.userData.dynamic = true;
        const cargo = crate(g, .4, .45, .03);
        cargo.userData.dynamic = true;
        if (id === 'farm') {
            crops(g, -.85, -.35, 1.25, 1.5, '#8ba962');
            crops(g, .7, -.7, 1.35, .8, '#c2b874');
            box(g, .62, 0, .1, 1.4, .07, .85, '#c2b58f');
            box(g, .65, .78, -.08, 1.5, .06, .42, c);
            [-.02, 1.3].forEach(x => box(g, x, 0, -.15, .035, .8, .035, '#839478'));
            table(g, .7, .18, .75, .35);
            person(g, 1.15, .55, '#d0b281');
            helper = robot(g, .08, .55);
        } else if (id === 'riverside') {
            if (large) box(g, 0, .04, -.45, 3.45, .035, 1.1, '#4a8688');
            box(g, 0, .08, .25, 2.5, .08, .6, '#b6a07b');
            for (let x = -1.1; x < 1.2; x += .35) box(g, x, .16, .25, .015, .012, .6, '#d1bf96');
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
            person(g, -.35, .65, '#a7bca7');
            helper = robot(g, -.85, .65);
        } else if (id === 'village') {
            house(g, -1.05, -.5, '#dec8a1', .8);
            box(g, .65, .65, -.45, 1.1, .05, .6, c);
            [-.48, .48].forEach(dx => box(g, .65 + dx, 0, -.6, .025, .68, .025, '#8f9e7c'));
            table(g, .65, -.35, .85, .38);
            mesh(g, 'cylinder', '#afb59b', -.1, .16, .1, .24, .32, .24);
            bench(g, -.6, .75);
            person(g, -.75, .45, '#b09fb8'); person(g, .85, .35, '#b8bb90');
            helper = robot(g, .3, .65);
            box(result, -.5, .13, .65, .12, .13, .1, '#a6c6af');
        } else if (id === 'suburb') {
            house(g, -.95, -.5, '#d4d7b8', .8);
            house(g, .95, -.5, '#d8c6b2', .8);
            box(g, 0, .02, .8, 3.3, .025, .36, '#bac1a6');
            bench(g, 0, .16);
            box(g, .45, 0, .2, .035, .75, .035, '#879f8b');
            box(g, .45, .75, .2, .25, .15, .045, c);
            person(g, -.3, .48, '#a2bba7');
            helper = robot(g, -.85, .45);
            moving = group(g, 1.1, 0, .85); moving.userData.dynamic = true;
            box(moving, 0, .07, 0, .65, .2, .26, '#b6c9b0');
            box(moving, 0, .27, 0, .48, .09, .24, '#657f83');
        } else {
            box(g, 0, 0, -.95, 3, .85, .065, '#7f8d87');
            for (let i = 0; i < 4; i++) {
                const roof = box(g, -.95 + i * .65, .88, -.7, .62, .05, .65, c);
                roof.rotation.z = .2;
            }
            table(g, -.65, .12, .85, .5);
            box(g, .65, .18, -.1, .45, .08, 1.1, '#5e7473');
            for (let i = 0; i < 6; i++) box(g, .65, .26, -.52 + i * .17, .47, .025, .025, '#b8c5b1');
            person(g, -.9, .6, '#b8a0bf');
            helper = robot(g, -.1, .5);
            moving = group(g, -.65, .36, .12); moving.userData.dynamic = true;
            const wheel = mesh(moving, 'cylinder', '#52666a', 0, 0, 0, .14, .07, .14);
            wheel.rotation.x = Math.PI / 2;
            box(result, .65, .3, .45, .22, .2, .25, '#b0c8b7');
        }
        helper.userData.dynamic = true;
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
        animate(() => {
            const j = getJourney();
            const progress = isDetail ? getAction() : 0;
            cargo.userData.produce.forEach(o => { o.material = material(CROPS[j.crop].color); });
            result.traverse(o => {
                if (o.userData.produce) o.userData.produce.forEach(produce => { produce.material = material(CROPS[j.crop].color); });
            });
            result.visible = progress > .5;
            helper.position.x = id === 'farm' ? .08 + progress * .28 : helper.position.x;
            helper.position.z = id === 'riverside' ? .65 - progress * .5 : helper.position.z;
            if (moving) {
                if (id === 'suburb') moving.position.x = 1.1 - progress * .8;
                else if (id === 'riverside') moving.position.y = .85 - Math.sin(progress * Math.PI) * .25;
                else moving.rotation.z = progress * Math.PI / 2;
            }
            cargo.visible = id === 'farm' && isDetail;
            if (id === 'riverside') {
                moored.visible = isDetail || !kit.boatAway();
                const transfer = j.dispatched ? 1 : progress;
                const lift = Math.sin(transfer * Math.PI);
                cargo.visible = j.packed && moored.visible;
                cargo.position.set(.4 + .19 * transfer, .165 + .05 * transfer + .36 * lift, .35 - .8 * transfer);
                moving.position.set(cargo.position.x, cargo.position.y + .47, cargo.position.z);
            } else if (id === 'farm') {
                const roll = progress * progress * (3 - 2 * progress);
                cargo.position.set(.7 * (1 - roll), .27 - .08 * roll, .18 + .76 * roll);
                helper.position.set(cargo.position.x - .2, 0, cargo.position.z + .1);
            }
        });
        batch(g);
        return g;
    }
    return { landscape, landmark, crate };
}
