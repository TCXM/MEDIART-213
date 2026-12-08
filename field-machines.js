// Machinery is built in field coordinates: the crop, flight path and headland
// turns rotate with the plot. All motion uses the atlas playback clock.
export function createWorkingMachines({ group, mesh, box, batch, animate, near, soundSource, registerDrone }) {
    function rowCircuit(t, run, radius) {
        const bend = Math.PI * radius;
        const half = run + bend;
        const distance = t % (2 * half);
        const side = distance < half ? 1 : -1;
        const along = distance % half;
        if (along < run) return { x: side * (along - run / 2), z: -side * radius, yaw: side > 0 ? 0 : Math.PI, working: true };
        const angle = (along - run) / radius;
        return { x: side * (run / 2 + radius * Math.sin(angle)), z: -side * radius * Math.cos(angle),
            yaw: (side > 0 ? 0 : Math.PI) - angle, working: false };
    }
    function drone(parent, agricultural) {
        const body = group(parent);
        soundSource('drone', body);
        body.userData.dynamic = true;
        const color = agricultural ? '#d8a451' : '#ddded0';
        mesh(body, 'sphere', color, 0, 0, 0, .18, .09, .13);
        box(body, .09, -.025, 0, .09, .06, .16, '#395760');
        const blades = [];
        for (const side of [-1, 1]) {
            const arm = box(body, 0, 0, 0, .64, .033, .032, '#435b59');
            arm.rotation.y = side * Math.PI / 4;
            for (const end of [-1, 1]) {
                const blade = box(body, end * .22, .047, end * side * .22, .34, .014, .048, '#a7c4b6');
                blade.userData.dynamic = true;
                blades.push(blade);
            }
        }
        if (agricultural) {
            mesh(body, 'sphere', '#d5d8ad', 0, -.1, 0, .13, .1, .13);
            box(body, 0, -.19, 0, .05, .04, .52, '#647b74');
        } else box(body, -.02, -.14, 0, .18, .09, .16, '#bb9369');
        batch(body);
        near(body, layer => {
            for (const x of [-.22, .22]) for (const z of [-.22, .22]) {
                mesh(layer, 'cylinder', '#667e72', x, .024, z, .036, .041, .036);
            }
            for (const z of [-.105, .105]) {
                box(layer, -.016, -.18, z, .29, .018, .021, '#64766b');
                for (const x of [-.105, .075]) box(layer, x, -.17, z, .019, .108, .018, '#88968a');
            }
            mesh(layer, 'sphere', '#374e50', .139, -.059, 0, .044, .044, .044);
            mesh(layer, 'cylinder', '#80acab', .179, -.058, 0, .019, .008, .019).rotation.z = Math.PI / 2;
        });
        let time = 0, rotorOffset = 0;
        function poseRotors(angle, bend = 0) {
            body.userData.rotorAngle = angle;
            blades.forEach((blade, i) => {
                blade.rotation.y = (i % 2 ? -1 : 1) * angle;
                blade.rotation.z = i === 2 ? bend : 0;
            });
        }
        body.userData.setRotorPose = (angle, bend) => {
            rotorOffset = angle - time * 21;
            poseRotors(angle, bend);
        };
        animate(t => {
            time = t;
            if (!body.userData.recovering) poseRotors(t * 21 + rotorOffset);
        });
        return body;
    }
    function fertilize(field, plot) {
        const craft = drone(field, true);
        registerDrone(craft, 'field');
        const spray = group(craft, 0, -.2, 0);
        const grains = Array.from({ length: 12 }, (_, i) =>
            mesh(spray, 'sphere', '#d9d8a3', 0, 0, 0, .022, .024, .022));
        animate(t => {
            const p = rowCircuit(t * .46 + 1, plot.w - 2.2, .65);
            craft.position.set(p.x, .84 + .035 * Math.sin(t * 2), p.z);
            craft.rotation.y = p.yaw;
            spray.visible = p.working && !craft.userData.recovering;
            grains.forEach((grain, i) => {
                const fall = (t * 1.5 + i / 12) % 1;
                grain.position.set(-fall * .18, -fall * .53, (i % 2 ? 1 : -1) * (.19 + fall * (.1 + i % 3 * .08)));
            });
        });
    }
    function harvest(field, plot) {
        box(field, 0, .005, 0, plot.w, .025, plot.d, '#96825c');
        const run = plot.w - 2.5;
        const radius = .48;
        const machine = group(field);
        soundSource('machine', machine);
        machine.userData.dynamic = true;
        box(machine, 0, .16, 0, .62, .26, .4, '#ad7041');
        box(machine, .14, .42, 0, .24, .18, .32, '#547576');
        box(machine, .14, .60, 0, .29, .035, .37, '#ddc184');
        for (const x of [-.21, .19]) for (const z of [-.2, .2]) {
            mesh(machine, 'cylinder', '#3e4943', x, .16, z, .13, .09, .13).rotation.x = Math.PI / 2;
        }
        box(machine, .34, .14, 0, .28, .07, .68, '#927645');
        const reel = group(machine, .46, .22, 0);
        reel.userData.dynamic = true;
        for (let i = 0; i < 4; i++) {
            const angle = i * Math.PI / 2;
            box(reel, .08 * Math.cos(angle), .08 * Math.sin(angle), 0, .03, .03, .69, '#c4ad69');
        }
        batch(machine);
        near(machine, layer => {
            for (const z of [-.169, .169]) {
                box(layer, .14, .438, z, .014, .16, .012, '#e0c790');
                for (const x of [-.21, .19]) mesh(layer, 'cylinder', '#ac9267', x, .16, z * 1.45, .056, .017, .056).rotation.x = Math.PI / 2;
            }
            for (let i = 0; i < 7; i++) box(layer, .492, .135, -.27 + i * .09, .076, .014, .018, '#cbb78a');
            for (let i = 0; i < 4; i++) box(layer, -.22 + i * .063, .423, .02, .026, .014, .21, '#75694e');
        });
        const swaths = [];
        for (const z of [-1.6, -1.28, -.63, -.33, .33, .63, 1.28, 1.6]) {
            box(field, 0, .03, z, run, .045, .14, '#a49362');
            const wheat = group(field, 0, .075, z);
            wheat.scale.x = run;
            box(wheat, 0, 0, 0, 1, .095, .13, '#ad9657');
            for (let i = 0; i < 22; i++) {
                mesh(wheat, 'sphere', plot.crop, (i + .5) / 22 - .5, .13 + .016 * Math.sin(i), (i % 2 - .5) * .07, .021, .075, .07);
            }
            if (Math.abs(z) < 1) {
                wheat.userData.dynamic = true;
                batch(wheat);
                swaths.push(wheat);
            }
        }
        const turn = Math.PI * radius;
        const lastTurn = 2 * run + turn;
        const lap = lastTurn + turn;
        animate(t => {
            const distance = (t * .29 + .8) % lap;
            const p = rowCircuit(distance, run, radius);
            machine.position.set(p.x, .03, p.z);
            machine.rotation.y = p.yaw;
            reel.rotation.z = -t * 4;
            // Reset the diorama while the combine is off the rows, on its
            // last turn. The crops rise back up before the next pass.
            const regrowing = distance >= lastTurn;
            const growth = regrowing ? (distance - lastTurn) / turn : 1;
            for (const wheat of swaths) {
                const side = wheat.position.z < 0 ? 1 : -1;
                const delay = side < 0 ? run + turn : 0;
                const cut = regrowing ? 0 : Math.max(0, Math.min(run, distance - delay + .46));
                wheat.visible = cut < run && growth > 0;
                wheat.scale.y = growth;
                wheat.scale.x = Math.max(.001, run - cut);
                wheat.position.x = side * cut / 2;
            }
        });
    }
    return { drone, harvest, fertilize };
}
