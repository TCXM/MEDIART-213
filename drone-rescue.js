import { MathUtils, Vector3 } from 'three';
import { streetPath } from './street-motion.js';

const depot = [11, -4.92];
const deckHeight = .21;
const hub = [9, -1.5];
const road = [depot, [11, -4.1], [9, -4.1], hub];
const stops = {
    north: { lane: [...road, [-7.8, -1.5]], pad: [-7.8, -.98] },
    south: { lane: [...road, [9, 2.5], [7.8, 2.5]], pad: [7.8, 1.98] },
    field: { lane: [...road, [-16.9, -1.5], [-16.9, -6.7]], pad: [-17.42, -6.7] }
};

export function createDroneRescue(kit) {
    const { box, group, mesh, batch } = kit;
    const up = new Vector3(0, 1, 0), here = new Vector3(), load = new Vector3(), axis = new Vector3();
    let incident, truck, boom, hook, light;
    const smoke = [], sparks = [];
    const ease = MathUtils.smoothstep;
    function makeTruck(world) {
        truck = group(world);
        box(truck, 0, .055, 0, .61, .092, .21, '#566d64');
        box(truck, .17, .145, 0, .22, .20, .203, '#c4aa75');
        box(truck, .283, .245, 0, .012, .065, .165, '#698d88');
        box(truck, -.134, .145, 0, .34, .035, .245, '#819b8f');
        for (const x of [-.2, .206]) for (const z of [-.106, .106]) {
            mesh(truck, 'cylinder', '#394b44', x, .058, z, .057, .035, .057).rotation.x = Math.PI / 2;
            mesh(truck, 'cylinder', '#a9ac8d', x, .058, z * 1.18, .026, .01, .026).rotation.x = Math.PI / 2;
        }
        box(truck, .005, .16, 0, .045, .22, .05, '#b3a16d');
        light = mesh(truck, 'sphere', '#e6b969', .17, .371, 0, .028, .021, .025, true);
        light.userData.dynamic = true;
        boom = mesh(truck, 'cylinder', '#d9bb79', 0, 0, 0, .019, 1, .019);
        boom.userData.dynamic = true;
        hook = mesh(truck, 'cylinder', '#54695e', 0, 0, 0, .009, 1, .009);
        hook.userData.dynamic = true;
        batch(truck);
        truck.visible = false;
        for (let i = 0; i < 7; i++) {
            const puff = mesh(world, 'sphere', ['#536157', '#758174', '#a0a693'][i % 3], 0, 0, 0, .1, .1, .1);
            puff.castShadow = false; puff.visible = false;
            smoke.push(puff);
        }
        for (let i = 0; i < 12; i++) {
            const spark = mesh(world, 'box', i % 3 ? '#efb561' : '#fff0a5', 0, 0, 0, .035, .035, .035, true);
            spark.castShadow = false; spark.visible = false;
            sparks.push(spark);
        }
    }
    function register(craft, district, world) {
        const site = stops[district];
        if (!truck) makeTruck(world);
        const [x, z] = site.pad;
        const pad = group(world, x, 0, z);
        box(pad, 0, .006, 0, .52, .016, .50, '#a4a38b');
        for (const side of [-1, 1]) box(pad, side * .19, .024, 0, .024, .003, .40, '#c9bd90');
        craft.userData.pick = {
            type: 'drone',
            activate() {
                if (incident) return false;
                const path = streetPath(site.lane, { radius: .21, closed: false });
                incident = {
                    craft, site, path, origin: craft.getWorldPosition(new Vector3()),
                    rotation: craft.rotation.clone(), travel: Math.max(4, path.getLength() / 3.2),
                    rotorAngle: craft.userData.rotorAngle, time: 0
                };
                craft.userData.recovering = true;
                return true;
            }
        };
    }
    function placeCraft(craft, x, y, z) {
        craft.position.copy(craft.parent.worldToLocal(here.set(x, y, z)));
    }
    function placeTruck(path, at, turn) {
        const point = path.getPoint(at), dir = path.getTangent(at);
        const bridge = Math.abs(point.x - 9) < .25;
        const rise = bridge ? MathUtils.clamp((1.88 - Math.abs(point.y - .62)) / .98, 0, 1) : 0;
        truck.position.set(point.x, .04 + .432 * rise, point.y);
        const ramp = bridge && rise > 0 && rise < 1;
        const pitch = ramp ? Math.atan(-Math.sign(point.y - .62) * dir.y * .432 / .98) * Math.cos(turn) : 0;
        truck.rotation.set(0, -Math.atan2(dir.y, dir.x) + turn, pitch, 'YXZ');
        truck.updateMatrixWorld(true);
    }
    function align(part, start, end) {
        part.position.lerpVectors(start, end, .5);
        axis.subVectors(end, start);
        part.scale.y = Math.max(.001, axis.length());
        part.quaternion.setFromUnitVectors(up, axis.normalize());
    }
    function crashEffects(age, x, y, z, padX, padZ, still) {
        // The first wisps mark the failing motor. A heavier puff lingers
        // over the pad after touchdown, separate from the brief spark burst.
        smoke.forEach((puff, i) => {
            const start = .25 + i * .16;
            const life = Math.max(0, age - start);
            const fade = 1 - ease(life, .74, 1.25);
            puff.visible = age > start && fade > 0;
            const settled = age >= 1.56;
            puff.position.set((settled ? padX : x) - .11 + life * .11,
                (settled ? deckHeight : y) + .10 + life * .33,
                (settled ? padZ : z) + Math.sin(i * 2.3) * (.035 + life * .08));
            const size = (.043 + .122 * life) * fade;
            puff.scale.set(size, size * .83, size);
        });
        sparks.forEach((spark, i) => {
            const airborne = i < 4;
            const start = airborne ? .53 + i * .11 : 1.56 + (i % 2) * .095;
            const life = age - start, duration = airborne ? .27 : .46;
            spark.visible = !still && life > 0 && life < duration;
            if (!spark.visible) return;
            const angle = i * 2.4, spread = life * (airborne ? .53 : .92);
            const fade = 1 - life / duration;
            spark.position.set((airborne ? x : padX) + Math.cos(angle) * spread,
                (airborne ? y : deckHeight) + .055 + life * .67 - life * life * 1.5,
                (airborne ? z : padZ) + Math.sin(angle) * spread);
            spark.rotation.set(.62 + life * 4, angle, .55 - life * 3);
            spark.scale.set(.026 * fade, (.055 + .10 * fade) * fade, .026 * fade);
        });
    }
    function update(dt, still) {
        if (!incident) return;
        const { craft, site, path, origin, rotation, travel } = incident;
        const [padX, padZ] = site.pad;
        const patrol = craft.getWorldPosition(new Vector3());
        const age = incident.time += dt * (still ? 1.7 : 1);
        const pickup = 1.9 + travel, back = pickup + 2.6, repair = back + travel, launch = repair + 3.1;
        const touchdown = 1.56, coast = .52;
        const falling = Math.min(age, touchdown);
        const afterImpact = MathUtils.clamp(age - touchdown, 0, coast);
        // Integrate speed instead of easing the angle itself: propellers
        // keep turning in the same direction while they lose momentum.
        const spin = 21 * falling - 6 * falling ** 2 / touchdown
            + 9 * afterImpact - 4.5 * afterImpact ** 2 / coast;
        const restart = Math.max(0, age - (launch - .38));
        const spinup = Math.min(.8, restart);
        const revivedSpin = 21 * spinup ** 2 / 1.6 + 21 * Math.max(0, restart - .8);
        const bend = .66 * ease(age, touchdown, touchdown + .29) * (1 - ease(age, launch - .75, launch - .38));
        craft.userData.setRotorPose(incident.rotorAngle + spin + revivedSpin, bend);
        craft.userData.grounded = age >= touchdown;
        truck.visible = age > 1.45 && age < launch + .75;
        light.visible = truck.visible && Math.floor(age * 4) % 2 === 0;
        boom.visible = hook.visible = false;
        if (age < pickup) {
            const slide = ease(age, .08, 1.45), fall = MathUtils.clamp((age - .55) / 1.01, 0, 1) ** 2;
            const wobble = ease(age, 0, .24) * (1 - ease(age, 1.22, 1.56)) * (still ? .38 : 1);
            const skid = Math.sin(age * 13) * .20 * wobble;
            const bounce = age > 1.56 ? Math.max(0, Math.sin((age - 1.56) * 13)) * .13 * (1 - ease(age, 1.57, 1.83)) : 0;
            const x = MathUtils.lerp(origin.x, padX, slide) + skid;
            const y = MathUtils.lerp(origin.y + .10 * Math.sin(age * 19) * wobble, deckHeight, fall) + bounce;
            const z = MathUtils.lerp(origin.z, padZ, slide) - skid * .64;
            placeCraft(craft, x, y, z);
            craft.rotation.set(MathUtils.lerp(rotation.x, .36, fall) + .65 * Math.sin(age * 15) * wobble,
                rotation.y + 1.25 * fall + Math.sin(age * 10) * .48 * wobble,
                MathUtils.lerp(rotation.z, .21, fall) + .74 * Math.cos(age * 13) * wobble);
            crashEffects(age, x, y, z, padX, padZ, still);
            placeTruck(path, ease(age, 1.45, pickup), 0);
        } else if (age < repair) {
            const lift = ease(age, pickup + .35, pickup + 1.45);
            const turn = ease(age, back - .94, back);
            placeTruck(path, 1 - ease(age, back, repair), Math.PI * turn);
            load.set(-.13, .32, 0);
            truck.localToWorld(load);
            if (lift < 1) {
                load.x = MathUtils.lerp(padX, load.x, lift);
                load.y = MathUtils.lerp(deckHeight, load.y, lift) + .12 * Math.sin(Math.PI * lift);
                load.z = MathUtils.lerp(padZ, load.z, lift);
            }
            placeCraft(craft, load.x, load.y, load.z);
            craft.rotation.set(.36 * (1 - lift), truck.rotation.y - craft.parent.rotation.y, .21 * (1 - lift));
            if (age < back - .94) {
                const tip = truck.worldToLocal(load).add(new Vector3(0, .17, 0));
                const pivot = new Vector3(.005, .38, 0);
                tip.lerp(pivot, 1 - ease(age, pickup, pickup + .32) + ease(age, pickup + 1.46, pickup + 1.64));
                align(boom, pivot, tip);
                align(hook, tip, tip.clone().add(new Vector3(0, -.11, 0)));
                boom.visible = hook.visible = true;
            }
        } else {
            placeTruck(path, 0, Math.PI);
            if (age < launch) {
                load.set(-.13, .32, 0); truck.localToWorld(load);
                placeCraft(craft, load.x, load.y, load.z);
                craft.rotation.set(0, truck.rotation.y - craft.parent.rotation.y, 0);
                // The truck's service jib sweeps the rotor tips at the bay.
                const check = ease(age, repair, repair + .5) - ease(age, launch - .6, launch);
                const pivot = new Vector3(.005, .38, 0);
                const tip = new Vector3(-.16, .53, .13 * Math.sin((age - repair) * 4)).lerp(pivot, 1 - check);
                align(boom, pivot, tip);
                align(hook, tip, tip.clone().add(new Vector3(0, -.09, 0)));
                boom.visible = hook.visible = check > .04;
            } else {
                const rise = ease(age, launch, launch + 1.05);
                const merge = ease(age, launch + 1, launch + 3);
                craft.userData.grounded = false;
                placeCraft(craft, MathUtils.lerp(depot[0], patrol.x, merge),
                    MathUtils.lerp(MathUtils.lerp(.36, 3.65, rise), patrol.y, merge), MathUtils.lerp(depot[1], patrol.z, merge));
                if (merge === 1) {
                    craft.userData.recovering = false;
                    incident = null;
                }
            }
        }
    }
    return { register, update, get active() { return Boolean(incident); } };
}
