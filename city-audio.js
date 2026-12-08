import { STREETS, streetClearance } from './landscape-layout.js';

const clamp = n => Math.max(0, Math.min(1, n));
const near = (distance, radius) => clamp(1 - distance / radius) ** 2;
const roads = STREETS.filter(s => !s.id.startsWith('bridge-'));
const score = [
    [45, 52, 55, 59, 64], [41, 48, 52, 55, 60], [48, 55, 59, 62, 67],
    [43, 50, 57, 59, 64], [45, 52, 57, 60, 64], [41, 48, 55, 57, 64],
    [38, 45, 53, 57, 60], [43, 50, 55, 57, 62]
];
// The places share a harmonic palette, with their own pacing and melody.
const streetScore = { duration: 6.4, shift: 0, notes: [3, 4, 2, 4], sound: 'keys' };
const sceneScores = {
    kitchen:   { duration: 4.3, shift: 0,  notes: [2, 4, 3, 2], sound: 'wood' },
    workshop:  { duration: 4.8, shift: -2, notes: [2, 3, 2, 4, 3], sound: 'wood' },
    transit:   { duration: 3.9, shift: 2,  notes: [2, 3, 4, 3], sound: 'keys' },
    garden:    { duration: 6.1, shift: 5,  notes: [3, 2, 4], sound: 'bell' },
    commons:   { duration: 3.2, shift: 5,  notes: [2, 3, 4, 3, 4], sound: 'wood' },
    care:      { duration: 6.2, shift: -2, notes: [3, 4, 3], sound: 'keys' },
    farm:      { duration: 5.2, shift: 0,  notes: [4, 2, 3, 4], sound: 'wood' },
    riverside: { duration: 6.6, shift: -5, notes: [2, 3, 4], sound: 'bell' },
    village:   { duration: 4.6, shift: 2,  notes: [4, 3, 2, 3], sound: 'wood' },
    suburb:    { duration: 5.4, shift: 0,  notes: [3, 2, 4, 3], sound: 'keys' },
    factory:   { duration: 4.1, shift: -5, notes: [2, 3, 2, 3], sound: 'wood' }
};
const instruments = {
    keys: { hold: 1.65, overtone: 2, attack: .024 },
    bell: { hold: 2.2, overtone: 2.8, attack: .016 },
    wood: { hold: .69, overtone: 3.97, attack: .012 }
};
const midiHz = midi => 440 * 2 ** ((midi - 69) / 12);
const cueSettings = {
    step: [260, .14, .22], fabric: [1250, .33, .22], water: [1830, .26, .2],
    cart: [380, .28, .19], plate: [2300, .19, .14], dock: [320, .32, .22],
    shuttleDoor: [610, .44, .19], clap: [1250, .15, .23], candle: [880, .35, .21],
    stove: [1120, .46, .15], bag: [760, .23, .20], crate: [240, .21, .26],
    can: [970, .16, .17], tool: [1460, .21, .19], chess: [540, .12, .18]
};

export function createCityAudio() {
    let ctx, master, music, scoreBus, musicDuck, timer, enabled = false, lastMix = -1;
    let chord = 0, nextChord = 0, nextBird = 0, countryside = 0;
    let currentPlace, listener, effects, roomSend, texture, cheering;
    const lastCue = {};
    const layers = {};
    const recordings = {};
    function tone(hz, at, hold, level, output, type = 'sine', rise = .05, bend = hz) {
        const osc = ctx.createOscillator(), envelope = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(hz, at);
        osc.frequency.exponentialRampToValueAtTime(bend, at + hold);
        envelope.gain.setValueAtTime(.00001, at);
        envelope.gain.exponentialRampToValueAtTime(level, at + rise);
        envelope.gain.exponentialRampToValueAtTime(.00001, at + hold);
        osc.connect(envelope).connect(output);
        osc.start(at); osc.stop(at + hold + .02);
    }
    function schedule() {
        if (!enabled || document.hidden || ctx.state !== 'running') return;
        const now = ctx.currentTime;
        nextChord = Math.max(nextChord, now + .045);
        if (nextChord < now + .5) {
            const theme = sceneScores[currentPlace] || streetScore;
            const instrument = instruments[theme.sound];
            const notes = score[chord++ % score.length].map(note => note + theme.shift);
            notes.forEach((midi, i) => {
                tone(midiHz(midi), nextChord + i * .13, theme.duration + 1,
                    i ? .024 : .043, scoreBus, 'sine', Math.min(1.4, theme.duration / 5));
            });
            for (const [i, note] of theme.notes.entries()) {
                const hz = midiHz(notes[note] + 12);
                const at = nextChord + .32 + (i + (i % 2) * .16) * (theme.duration - .6) / theme.notes.length;
                tone(hz, at, instrument.hold, i === 0 ? .063 : .045, scoreBus, 'sine', instrument.attack);
                tone(hz * instrument.overtone, at, .37, .014, scoreBus, 'sine', .013);
            }
            nextChord += theme.duration;
        }
        if (countryside > .025 && now >= nextBird) {
            const hz = 1290 + Math.random() * 350;
            tone(hz, now + .04, .18, .021 * countryside, master, 'sine', .036, hz * 1.21);
            tone(hz * 1.13, now + .24, .19, .016 * countryside, master, 'sine', .04, hz);
            nextBird = now + 5 + Math.random() * 6;
        }
    }
    function startScore() {
        const now = ctx.currentTime;
        if (scoreBus) {
            const previous = scoreBus;
            previous.gain.setTargetAtTime(0, now, .14);
            window.setTimeout(() => previous.disconnect(), 900);
        }
        scoreBus = ctx.createGain();
        scoreBus.gain.setValueAtTime(0, now);
        scoreBus.gain.setTargetAtTime(1, now, .16);
        scoreBus.connect(musicDuck);
        chord = 0;
        nextChord = now + .09;
    }
    async function loadRecording(context, name) {
        try {
            const response = await fetch(new URL(`./assets/audio/${name}.m4a`, import.meta.url));
            if (!response.ok) return;
            const buffer = await context.decodeAudioData(await response.arrayBuffer());
            if (ctx !== context || context.state === 'closed') return;
            recordings[name] = buffer;
            if (name !== 'crowd') return;
            const source = context.createBufferSource();
            const gain = context.createGain();
            source.buffer = buffer;
            source.loop = true;
            gain.gain.value = .88;
            source.connect(gain).connect(layers.crowd.gain);
            source.start();
            layers.crowd.synth.gain.setTargetAtTime(.22, context.currentTime, .3);
        } catch {
            // Synthesized room tone and claps are available without recordings.
        }
    }
    function setup() {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return false;
        ctx = new Audio();
        master = ctx.createGain(); master.gain.value = 0;
        const limiter = ctx.createDynamicsCompressor();
        // Catch peaks without pulling the rest of the mix down on each pass.
        limiter.threshold.value = -5;
        limiter.knee.value = 4;
        limiter.ratio.value = 4;
        limiter.attack.value = .008;
        limiter.release.value = .42;
        master.connect(limiter).connect(ctx.destination);
        music = ctx.createGain(); music.gain.value = .63;
        music.connect(master);
        musicDuck = ctx.createGain();
        musicDuck.connect(music);
        startScore();
        effects = ctx.createGain(); effects.gain.value = .82; effects.connect(master);
        const room = ctx.createDelay(.15); room.delayTime.value = .047;
        roomSend = ctx.createGain(); roomSend.gain.value = 0;
        effects.connect(roomSend).connect(room).connect(master);
        const echo = ctx.createDelay(1);
        echo.delayTime.value = .37;
        const tail = ctx.createGain(); tail.gain.value = .23;
        music.connect(echo).connect(tail).connect(master); tail.connect(echo);
        const noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
        texture = noise;
        const data = noise.getChannelData(0);
        let seed = 4108;
        for (let i = 0; i < data.length; i++) {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            data[i] = seed / 2147483648 - 1;
        }
        const voices = [];
        function layer(id, frequency, shape) {
            const gain = ctx.createGain(), pan = ctx.createStereoPanner(), synth = ctx.createGain();
            gain.gain.value = 0; gain.connect(pan).connect(master);
            const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
            filter.type = shape; filter.frequency.value = frequency;
            source.buffer = noise; source.loop = true;
            source.connect(filter).connect(synth).connect(gain);
            source.start(0, Object.keys(layers).length * .51);
            layers[id] = { gain, pan, filter, synth };
            return synth;
        }
        const traffic = layer('road', 410, 'lowpass');
        const engine = ctx.createOscillator(), engineLevel = ctx.createGain();
        engine.type = 'triangle'; engine.frequency.value = 53; engineLevel.gain.value = .075;
        engine.connect(engineLevel).connect(traffic); engine.start();
        layer('river', 540, 'bandpass');
        layer('country', 680, 'lowpass');
        const murmur = layer('crowd', 420, 'bandpass');
        // Low, overlapping voiced formants suggest a gathering, with no
        // intelligible speech or repetitive samples.
        for (const [i, hz] of [109, 141, 169, 193].entries()) {
            const voice = ctx.createOscillator(), formant = ctx.createBiquadFilter(), level = ctx.createGain();
            voice.type = 'triangle'; voice.frequency.value = hz;
            formant.type = 'bandpass'; formant.frequency.value = 360 + i * 125; formant.Q.value = 2;
            level.gain.value = .028;
            voice.connect(formant).connect(level).connect(murmur); voice.start();
            voices.push({ voice, hz });
        }
        const motor = layer('drone', 460, 'bandpass');
        for (const [hz, amount] of [[104, .17], [208, .13], [312, .062], [416, .029]]) {
            const rotor = ctx.createOscillator(), level = ctx.createGain();
            rotor.type = 'sine'; rotor.frequency.value = hz;
            level.gain.value = amount;
            rotor.connect(level).connect(motor); rotor.start();
        }
        layer('machine', 240, 'lowpass');
        const hull = layer('boat', 185, 'lowpass');
        const propeller = ctx.createOscillator(), propellerLevel = ctx.createGain();
        propeller.type = 'triangle';
        propeller.frequency.value = 64; propellerLevel.gain.value = .105;
        propeller.connect(propellerLevel).connect(hull); propeller.start();
        timer = window.setInterval(() => {
            schedule();
            if (enabled && !document.hidden) voices.forEach(({ voice, hz }, i) =>
                voice.frequency.setTargetAtTime(hz + 6 * Math.sin(ctx.currentTime * (2.3 + i) + i), ctx.currentTime, .12));
        }, 190);
        loadRecording(ctx, 'crowd');
        loadRecording(ctx, 'cheer');
        return true;
    }
    function level(id, gain, pan = 0) {
        const fade = id === 'boat' ? .68 : id === 'drone' ? (gain ? .38 : .08) : .24;
        layers[id].gain.gain.setTargetAtTime(gain, ctx.currentTime, fade);
        layers[id].pan.pan.setTargetAtTime(pan, ctx.currentTime, .18);
    }
    function setPlace(place) {
        if (currentPlace === place) return;
        currentPlace = place;
        listener = null;
        lastMix = -1;
        if (!ctx) return;
        if (cheering) { cheering.stop(); cheering = null; }
        musicDuck.gain.cancelScheduledValues(ctx.currentTime);
        musicDuck.gain.setTargetAtTime(1, ctx.currentTime, .28);
        roomSend.gain.setTargetAtTime(['kitchen', 'workshop', 'factory', 'commons'].includes(place) ? .12 : 0, ctx.currentTime, .28);
        startScore();
        schedule();
    }
    function mix(view, readEmitters, place) {
        if (!enabled || !view) return;
        setPlace(place);
        listener = view;
        if (ctx.currentTime - lastMix < .075) return;
        lastMix = ctx.currentTime;
        const { u, v, zoom, width, height, rightX, rightZ } = view;
        const close = place ? 1 : clamp((zoom - 1.35) / 3);
        const street = place ? 0 : near(streetClearance(u, v, roads), 1.8);
        const city = near(Math.abs(u), 12);
        countryside = place === 'farm' || place === 'village' || place === 'garden' ? .67
            : place ? 0 : clamp((Math.abs(u) - 7) / 8 + (Math.abs(v) - 5) / 13) * close;
        const nearest = {};
        for (const { kind, x, z, screen } of readEmitters()) {
            const dx = x - u, dz = z - v;
            const screenX = screen ? (screen.x / width - .5) * 2 : 0;
            const screenY = screen ? (screen.y / height - .5) * 2 : 0;
            const center = screen?.visible ? near(Math.hypot(screenX, screenY), .82) : 0;
            let intensity = near(Math.hypot(dx, dz), 2.65);
            let balance = (dx * rightX + dz * rightZ) / 2;
            if (kind === 'drone') {
                // Include the height of the drone: the point on the ground
                // beneath it is not necessarily what the viewer is looking at.
                intensity = center;
                balance = screenX;
            } else if (kind === 'boat') {
                intensity *= center;
                balance = screenX;
            }
            if (!nearest[kind]) nearest[kind] = { energy: 0, weightedPan: 0 };
            const energy = intensity ** 2;
            nearest[kind].energy += energy;
            nearest[kind].weightedPan += energy * Math.max(-.85, Math.min(.85, balance));
        }
        const strength = id => 1 - Math.exp(-1.8 * Math.sqrt(nearest[id]?.energy || 0));
        const pan = id => (nearest[id]?.weightedPan || 0) / Math.max(.01, nearest[id]?.energy || 0);
        // The birthday is a few friends at one table. Leave space for the
        // party's timed sounds instead of looping a busy café behind them.
        const indoorCrowd = { kitchen: .09, transit: .06, workshop: .043, care: .037, village: .055 }[place] || 0;
        const localRoad = place === 'transit' ? .046 : place === 'suburb' ? .024 : 0;
        level('road', close * (street * (.07 + .1 * city) + .30 * strength('road') + localRoad), pan('road'));
        level('crowd', place === 'commons' ? 0 : close * (.075 * strength('crowd') + indoorCrowd), pan('crowd'));
        // The still canal has no broad rushing bed. Keep a trace of water
        // only at the dock; the moving boat is the audible outdoor source.
        level('river', place === 'riverside' ? .022 : 0);
        level('boat', .12 * close ** 2 * strength('boat'), pan('boat'));
        level('country', .21 * countryside);
        const droneZoom = clamp((zoom - 4) / 2);
        const droneFocus = droneZoom * droneZoom * (3 - 2 * droneZoom) * strength('drone');
        level('drone', .65 * droneFocus, pan('drone'));
        level('machine', close * (.35 * strength('machine') + (place === 'factory' ? .2 : place === 'farm' ? .055 : 0)), pan('machine'));
        const foreground = Math.max(street * .25, strength('road') * .65, droneFocus, indoorCrowd * 3);
        music.gain.setTargetAtTime((place ? .84 : .66) - close * (.18 + .21 * foreground), ctx.currentTime, .55);
        layers.road.filter.frequency.setTargetAtTime(235 + 520 * close * strength('road'), ctx.currentTime, .24);
        layers.crowd.filter.frequency.setTargetAtTime(345 + 330 * close * strength('crowd'), ctx.currentTime, .24);
    }
    function cue(kind, x, z) {
        if (!enabled || document.hidden || !listener || ctx.state !== 'running') return;
        const { u, v, zoom, rightX, rightZ } = listener;
        const dx = x - u, dz = z - v;
        const gain = currentPlace ? .88 : clamp((zoom - 2.1) / 2) * near(Math.hypot(dx, dz), 2.4);
        const at = ctx.currentTime + .012;
        if (gain < .035 || at - (lastCue[kind] ?? -1) < (kind === 'step' ? .15 : kind === 'clap' ? .08 : .21)) return;
        lastCue[kind] = at;
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-.8, Math.min(.8, (dx * rightX + dz * rightZ) / 1.7));
        if (kind === 'cheer') {
            if (currentPlace !== 'commons') return;
            const buffer = recordings.cheer;
            if (buffer) {
                const source = ctx.createBufferSource(), envelope = ctx.createGain();
                source.buffer = buffer;
                envelope.gain.setValueAtTime(.001, at);
                envelope.gain.linearRampToValueAtTime(.63 * gain, at + .04);
                envelope.gain.setValueAtTime(.63 * gain, at + buffer.duration - .30);
                envelope.gain.linearRampToValueAtTime(0, at + buffer.duration);
                source.connect(envelope).connect(pan).connect(effects);
                if (cheering) cheering.stop();
                cheering = source;
                source.onended = () => { if (cheering === source) cheering = null; };
                source.start(at);
            } else {
                pan.connect(effects);
                [72, 76, 79].forEach((note, i) => tone(midiHz(note), at + i * .085, .72, .10 * gain, pan, 'triangle', .04));
            }
            musicDuck.gain.cancelScheduledValues(at);
            musicDuck.gain.setTargetAtTime(.53, at, .12);
            musicDuck.gain.setTargetAtTime(1, at + 2.4, .46);
            return;
        }
        if (kind === 'busker') {
            pan.connect(effects);
            [67, 69, 72, 74, 72, 69].forEach((note, i) => {
                tone(midiHz(note), at + i * .29, .78, .20 * gain, pan, 'triangle', .02);
            });
            return;
        }
        if (!cueSettings[kind]) return;
        const [frequency, length, volume] = cueSettings[kind];
        const envelope = ctx.createGain(), filter = ctx.createBiquadFilter();
        filter.type = 'bandpass'; filter.frequency.value = frequency; filter.Q.value = .7;
        envelope.gain.setValueAtTime(.00001, at);
        envelope.gain.exponentialRampToValueAtTime(volume * gain, at + .015);
        envelope.gain.exponentialRampToValueAtTime(.00001, at + length);
        const source = ctx.createBufferSource();
        source.buffer = texture;
        source.connect(filter).connect(envelope).connect(pan).connect(effects);
        source.start(at, Math.random() * 3, length);
        if (kind === 'shuttleDoor') tone(360, at + .18, .30, .026 * gain, pan, 'sine', .045, 220);
        if (kind === 'plate' || kind === 'dock' || kind === 'cart') {
            const hz = kind === 'plate' ? 1510 : kind === 'dock' ? 159 : 260;
            tone(hz, at, .22, .065 * gain, pan, 'sine', .012, hz * .91);
            if (kind === 'plate') tone(hz * 1.63, at + .027, .18, .032 * gain, pan);
        }
        if (kind === 'can' || kind === 'tool' || kind === 'chess') {
            const hz = kind === 'chess' ? 490 : kind === 'can' ? 880 : 1120;
            tone(hz, at, .20, .067 * gain, pan, 'sine', .009);
        }
    }
    function visibility() {
        if (!ctx) return;
        master.gain.setTargetAtTime(enabled && !document.hidden ? .72 : 0, ctx.currentTime, .18);
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', event => {
        if (event.persisted) return;
        clearInterval(timer);
        if (ctx && ctx.state !== 'closed') ctx.close();
        ctx = null; enabled = false;
    });
    return {
        mix, cue, setPlace, get enabled() { return enabled; },
        async toggle() {
            if (!ctx && !setup()) return false;
            if (!enabled) await ctx.resume();
            enabled = !enabled;
            visibility(); schedule();
            return enabled;
        }
    };
}
