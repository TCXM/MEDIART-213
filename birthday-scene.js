import { MathUtils } from 'three';

export function birthdayScene(g, { box, group, mesh, person, faceActivity, lookAtActivity, robot, table, cue }) {
    const ease = MathUtils.smoothstep;
    const cakeX = -.12, cakeZ = .04;
    table(g, cakeX, cakeZ, .91, .48, .047);
    box(g, cakeX, .315, cakeZ, .84, .008, .19, '#c28980');
    mesh(g, 'cylinder', '#d5d9b6', cakeX, .33, cakeZ, .149, .013, .149);
    mesh(g, 'cylinder', '#b98263', cakeX, .376, cakeZ, .125, .084, .125);
    mesh(g, 'cylinder', '#f1c8a6', cakeX, .415, cakeZ, .129, .028, .129);
    for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        mesh(g, 'sphere', '#bf7065', cakeX + .095 * Math.cos(a), .44, cakeZ + .095 * Math.sin(a), .025, .019, .023);
    }
    for (const [x, base] of [[.19, '#c99a82'], [.30, '#a6b595']]) {
        box(g, x, .047, -.41, .093, .12, .095, base);
        box(g, x, .049, -.41, .021, .126, .101, '#e5c899');
        mesh(g, 'torus', '#daa47c', x, .181, -.41, .024, .021, .026).rotation.x = Math.PI / 2;
    }

    const flames = [], smoke = [];
    for (const [i, x] of [-.055, .002, .054].entries()) {
        const z = cakeZ + (i - 1) * .027;
        box(g, cakeX + x, .421, z, .016, .066, .016, ['#d78367', '#769986', '#e0b573'][i]);
        const flame = mesh(g, 'sphere', '#ffb761', cakeX + x, .504, z, .013, .027, .013, true);
        const puff = mesh(g, 'sphere', '#c5c9ac', cakeX + x, .50, z, .018, .021, .018);
        for (const part of [flame, puff]) { part.userData.dynamic = true; part.castShadow = false; }
        flames.push(flame); smoke.push(puff);
    }
    box(g, -.03, .622, -.445, 1.24, .012, .01, '#7b836d');
    for (let i = 0; i < 8; i++) {
        const flag = mesh(g, 'cone', ['#cf8d76', '#e2bc7a', '#91a789', '#b497a7'][i % 4],
            -.575 + i * .151, .572 + .009 * Math.cos(i), -.428, .061, .12, .02);
        flag.rotation.z = Math.PI + .16 * Math.sin(i);
    }
    for (const [x, z, color] of [[-.54, .16, '#e2c193'], [.08, .17, '#abc2a2'], [-.43, -.116, '#c9938a']]) {
        mesh(g, 'cylinder', color, x, .355, z, .028, .065, .028);
        mesh(g, 'torus', '#f3ddba', x, .387, z, .027, .027, .017).rotation.x = Math.PI / 2;
    }
    const celebrant = faceActivity(person(g, -.18, .403, '#d6ae76', .052), cakeX, cakeZ);
    celebrant.rotation.order = 'YXZ';
    celebrant.userData.dynamic = true;
    mesh(celebrant.userData.head, 'cone', '#c58370', 0, .144, 0, .045, .10, .045);
    const friends = [
        person(g, -.637, .035, '#a6beaa', .048),
        person(g, -.37, -.284, '#bc91a1', .048),
        person(g, .29, -.19, '#96a8c0', .048)
    ];
    friends.forEach(friend => {
        faceActivity(friend, cakeX, cakeZ);
        friend.userData.arms.forEach(arm => { arm.userData.dynamic = true; });
    });

    // The cart stays at the end of the table, outside the guests' circle.
    const cart = robot(g, .67, .51, .049);
    cart.userData.dynamic = true;
    const tray = box(cart, 0, .21, 0, .18, .016, .173, '#879e84');
    const fork = box(cart, .075, .227, 0, .06, .013, .105, '#aebb9f');
    const plates = group(g);
    plates.userData.dynamic = true;
    for (let i = 0; i < 3; i++) mesh(plates, 'cylinder', '#e3d6a5', 0, i * .013, 0, .061, .012, .061);
    let last = 0;
    const lastClaps = friends.map(() => -1);
    return (beat, seconds) => {
        const approach = ease(beat, .03, .23);
        const rollAway = ease(beat, .39, .55);
        const slide = ease(beat, .28, .34);
        cart.position.z = .51 - .36 * approach + .36 * rollAway;
        cart.rotation.y = Math.PI * (1 + ease(beat, .38, .43));
        tray.position.y = .218 + .071 * (ease(beat, .23, .27) - ease(beat, .34, .38));
        const reach = ease(beat, .28, .34) - ease(beat, .35, .39);
        fork.position.x = .063 + .14 * reach;
        fork.scale.x = .06 + .28 * reach;
        fork.position.y = tray.position.y + .013;
        plates.position.set(MathUtils.lerp(cart.position.x, .265, slide),
            MathUtils.lerp(cart.position.y + tray.position.y + .016, .333, slide),
            MathUtils.lerp(cart.position.z, .15, slide));
        const lean = ease(beat, .43, .55) - ease(beat, .59, .68);
        const bow = .43 * lean;
        celebrant.rotation.x = bow;
        celebrant.position.y = .052 + .15 * (1 - Math.cos(bow));
        celebrant.userData.legs.forEach(leg => { leg.rotation.x = -bow; });
        celebrant.userData.arms.forEach((arm, i) => { arm.rotation.x = -.24 * lean * (1 + i * .14); });
        lookAtActivity(celebrant, cakeX, .49, cakeZ, -.13 * lean);
        flames.forEach((flame, i) => {
            flame.visible = beat < .565 + i * .008;
            flame.scale.y = .025 + .004 * Math.sin(seconds * 9 + i);
            const age = beat - (.565 + i * .008);
            smoke[i].visible = age >= 0 && age < .11;
            smoke[i].position.set(flame.position.x + age * .3, .51 + age * 1.18, flame.position.z + age * .35);
            smoke[i].scale.setScalar((.012 + age * .35) * Math.max(0, 1 - age / .11));
        });
        const clap = ease(beat, .58, .66) * (1 - ease(beat, .87, .98));
        friends.forEach((friend, i) => {
            const hands = seconds * 15 + i * .9;
            const tap = .46 + .21 * Math.cos(hands);
            lookAtActivity(friend, MathUtils.lerp(cakeX, celebrant.position.x, clap), .48, MathUtils.lerp(cakeZ, celebrant.position.z, clap), tap * .07 * clap);
            friend.userData.arms.forEach((arm, side) => {
                arm.rotation.set(-1.23 * clap, 0, (side ? -1 : 1) * tap * clap, 'XYZ');
            });
            const contact = Math.floor(hands / (2 * Math.PI));
            if (clap > .7 && contact !== lastClaps[i]) cue?.('clap', friend.position.x, friend.position.z);
            lastClaps[i] = contact;
        });
        if (beat - last < .20) {
            if (last < .345 && beat >= .345) cue?.('plate', .27, .15);
            if (last < .548 && beat >= .548) cue?.('candle', cakeX, cakeZ);
            if (last < .585 && beat >= .585) cue?.('cheer', cakeX, cakeZ);
        }
        last = beat;
    };
}
