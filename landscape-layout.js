/* Continuous settlement rules shared by placement, street drawing and tests.
   Districts are destinations, not rectangular zones with hard edges. */
export const REGIONAL_STREETS = [
    { id: 'north-bank', width: .36, points: [[-23.5, -1.5], [16.6, -1.5]] },
    { id: 'south-bank', width: .36, points: [[-23.5, 2.5], [16.6, 2.5]] },
    { id: 'wharf-access', width: .21, points: [[10.8, 2.5], [10.8, 1.92]] },
    { id: 'orchard-track', width: .17, points: [[-16.9, -1.5], [-16.9, -6.7], [-17.1, -11.8]] },
    { id: 'granary-track', width: .17, points: [[-16.9, -6.7], [-22.7, -6.7]] },
    { id: 'pasture-track', width: .18, points: [[-17.2, 2.5], [-17.2, 7], [-15.8, 8.8]] },
    { id: 'farm-lane', width: .19, points: [[-8.5, -12], [-9.5, -9], [-9.5, -4.25], [-9.5, -1.5]] },
    { id: 'farm-access', width: .13, points: [[-11.5, -4.25], [-9.5, -4.25]] },
    { id: 'village-lane', width: .2, points: [[-6.5, 4.5], [-8, 5.1], [-9.2, 6.9], [-12.8, 6.9], [-15.8, 8.8]] },
    { id: 'village-link', width: .18, points: [[-11.5, 2.5], [-12.9, 3.2], [-12.8, 6.9], [-11.8, 9.2], [-9.5, 11.8]] },
    { id: 'suburban-avenue', width: .24, points: [[-6.5, 4.5], [-6, 6.6], [-4.5, 8.3], [0, 10], [4.5, 9.7], [6.5, 7], [6.5, 4.5]] },
    { id: 'garden-street', width: .17, points: [[-.5, 4.5], [-.4, 6.6], [2.8, 7.1], [5, 7.7], [6.5, 7]] },
    { id: 'works-street', width: .24, points: [[6.5, -4.5], [8, -4.1], [13.4, -4.1], [15.6, -6.8], [15, -10.8]] },
    { id: 'works-link', width: .19, points: [[9, -1.5], [9, -4.1], [8.7, -7.9], [7, -9.3], [4, -8.5]] },
    { id: 'east-bank-lane', width: .2, points: [[6.5, 4.5], [9, 4.7], [11.8, 5.5], [15.3, 5.1]] },
    { id: 'woodland-lane', width: .16, points: [[-6.5, -5.5], [-7.3, -7.5], [-5, -9], [-2, -8.6], [1, -7.8], [4, -8.5], [6.5, -5.5]] },
    ...[-11.5, -4.5, -.5, 4.5, 9].map(x => ({
        id: `bridge-${x}`, width: .28, points: [[x, -1.5], [x, 2.5]]
    }))
];

// Through traffic uses the embankments. Cross streets serve whole blocks;
// only the kitchen delivery lane needs to continue to the north landing.
const northCrossings = [-6.5, -3.5, -.5, 4.5, 6.5];
const southCrossings = [-6.5, -4.5, -.5, 4.5, 6.5];
export const CITY_STREETS = [
    ...northCrossings.map(x => ({ id: `city-north-${x}`, width: .2, points: [[x, -5.5], [x, -1.5]] })),
    ...southCrossings.map(x => ({ id: `city-south-${x}`, width: .18, points: [[x, 2.5], [x, 4.5]] })),
    { id: 'city-north-collector', width: .23, points: [[-6.5, -5.5], [6.5, -5.5]] },
    { id: 'city-south-collector', width: .22, points: [[-6.5, 4.5], [6.5, 4.5]] },
    { id: 'city-workshop-street', width: .15, points: [[-.5, -3.5], [4.5, -3.5]] },
    { id: 'city-landing-lane', width: .14, points: [[-3.5, -1.5], [-3.5, -.19]] },
    { id: 'city-kitchen-court', width: .12, points: [[-3.5, -2.5], [-4, -2.5]] }
];
// Traffic and aerial couriers use the same block boundaries as the renderer.
export const CITY_CIRCUITS = [];
for (const [crossings, top, bottom] of [[northCrossings, -5.5, -1.5], [southCrossings, 2.5, 4.5]]) {
    for (let i = 1; i < crossings.length; i++) {
        const west = crossings[i - 1], east = crossings[i];
        CITY_CIRCUITS.push([[west, top], [east, top], [east, bottom], [west, bottom]]);
    }
}
export const STREETS = [...REGIONAL_STREETS, ...CITY_STREETS];

export const FIELD_PLOTS = [
    { x: -20.2, z: -9.5, w: 5.6, d: 4.4, angle: .025, crop: '#c6ac63', use: 'grain' },
    { x: -20.5, z: -4.3, w: 5.1, d: 3.7, angle: -.035, crop: '#839b62', use: 'fertilize' },
    { x: -20.3, z: 5.1, w: 5.4, d: 3.6, angle: .04, crop: '#849b63' },
    { x: -20, z: 9.8, w: 5.9, d: 4, angle: -.06, crop: '#a4ac70' },
    { x: -14.8, z: -9, w: 2.8, d: 3.6, angle: -.08, crop: '#a4af6e' },
    { x: -14.7, z: -4.5, w: 2.5, d: 3.2, angle: .08, crop: '#88a776' },
    { x: -11.3, z: -10.5, w: 2.7, d: 1.8, angle: -.12, crop: '#b7b47d' },
    { x: -8.2, z: -10.1, w: 1.6, d: 1.8, angle: -.12, crop: '#a9b27a' },
    { x: -8.1, z: -3.5, w: 1.1, d: 1.5, angle: .05, crop: '#8ba373' },
    { x: -14.4, z: 10.4, w: 2.6, d: 1.9, angle: -.18, crop: '#aab37a' },
    { x: -11.4, z: 10.7, w: 2, d: 1.45, angle: -.12, crop: '#94a575' },
    { x: -8.6, z: 9.5, w: 1.6, d: 1.7, angle: -.15, crop: '#b3b684' }
];

function segmentFraction(x, z, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const length2 = dx * dx + dz * dz;
    return length2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / length2)) : 0;
}
export function distanceToSegment(x, z, a, b) {
    const t = segmentFraction(x, z, a, b);
    return Math.hypot(x - a[0] - t * (b[0] - a[0]), z - a[1] - t * (b[1] - a[1]));
}
export function streetFrontage(x, z, streets = STREETS) {
    let best;
    for (const street of streets) {
        if (street.id.startsWith('bridge-')) continue;
        for (let i = 1; i < street.points.length; i++) {
            const a = street.points[i - 1], b = street.points[i], t = segmentFraction(x, z, a, b);
            const dx = a[0] + t * (b[0] - a[0]) - x;
            const dz = a[1] + t * (b[1] - a[1]) - z;
            const setback = Math.hypot(dx, dz) - street.width / 2;
            if (!best || setback < best.setback) best = { setback, facing: Math.atan2(dx, dz) };
        }
    }
    return best;
}
export function streetClearance(x, z, streets = STREETS) {
    let clearance = Infinity;
    for (const street of streets) for (let i = 1; i < street.points.length; i++) {
        clearance = Math.min(clearance, distanceToSegment(x, z, street.points[i - 1], street.points[i]) - street.width / 2);
    }
    return clearance;
}
export function settlementDensity(x, z) {
    // Smooth falloff with a slight river-corridor bias, not a city-sized rectangle.
    const r = Math.hypot((x - .3) / 9.4, (z + .7) / 8.3);
    return Math.max(0, Math.min(1, 1 - r));
}
export function fieldContains(x, z, margin = 0) {
    return FIELD_PLOTS.some(p => {
        const dx = x - p.x, dz = z - p.z;
        const px = dx * Math.cos(p.angle) + dz * Math.sin(p.angle);
        const pz = -dx * Math.sin(p.angle) + dz * Math.cos(p.angle);
        return Math.abs(px) < p.w / 2 + margin && Math.abs(pz) < p.d / 2 + margin;
    });
}
export function reservedForScene(x, z, places, stories, margin = 0) {
    return places.some(p => Math.abs(x - p.u) < (p.region ? 1.95 : .84) + margin && Math.abs(z - p.v) < (p.region ? 1.65 : .81) + margin)
        || stories.some(p => Math.abs(x - p.u) < .85 + margin && Math.abs(z - p.v) < .79 + margin);
}
export function createSettlementLots(places, stories) {
    let seed = 2040;
    const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const lots = [];
    for (let x = -10; x <= 10; x++) for (let row = -8; row <= 10; row++) {
        const central = Math.abs(x) <= 6;
        // The embankments have wider footways: set the first building row
        // back from them rather than dropping an entire row of frontage.
        const z = central && row === -2 ? -2.1 : central && row === 3 ? 3.1 : row;
        if (z >= 0 && z <= 1) continue;
        if (reservedForScene(x, z, places, stories, .12) || fieldContains(x, z, .5)) continue;
        const clearance = streetClearance(x, z);
        if (clearance < .34 || clearance > 1.5) continue;
        const density = settlementDensity(x, z);
        const variant = random();
        const inBlock = central && ((row >= -5 && row <= -2) || (row >= 3 && row <= 4));
        if (inBlock ? clearance > .98 : variant > .45 + density * .5) continue;
        let kind = density > .54 ? 'tower' : density > .3 ? 'midrise' : density > .12 ? 'terrace' : 'cottage';
        if (variant > (inBlock ? .95 : .79) && density < .7) kind = 'garden';
        // Little workshops mix into the eastern fringe before the large works.
        if (x >= 6 && z < -2 && variant < .38) kind = 'workshop';
        const height = .42 + density * (inBlock && variant < .68 ? 1.55 : 2.45) + random() * .32;
        const { facing, setback } = streetFrontage(x, z);
        lots.push({ x, z, density, kind, height, variant, clearance, facing, setback, inBlock });
    }
    return lots;
}

export function pointAlongStreet(street, distance) {
    const lengths = street.points.slice(1).map((b, i) => Math.hypot(b[0] - street.points[i][0], b[1] - street.points[i][1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    let remaining = ((distance % total) + total) % total;
    for (let i = 0; i < lengths.length; i++) {
        if (remaining <= lengths[i] || i === lengths.length - 1) {
            const a = street.points[i], b = street.points[i + 1], t = remaining / lengths[i];
            return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, angle: -Math.atan2(b[1] - a[1], b[0] - a[0]) };
        }
        remaining -= lengths[i];
    }
}
