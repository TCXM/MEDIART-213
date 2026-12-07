import { test, expect } from '@playwright/test';
import {
    STREETS, REGIONAL_STREETS, CITY_CIRCUITS, streetClearance, settlementDensity, createSettlementLots,
    reservedForScene, fieldContains, pointAlongStreet, distanceToSegment
} from '../landscape-layout.js';

test('block circuits stay on streets and leave multiple frontages per block', () => {
    const lots = createSettlementLots([], []).filter(l => l.inBlock && l.kind !== 'garden');
    for (const corners of CITY_CIRCUITS) {
        const [[west, north], [east], [, south]] = corners;
        expect(lots.filter(l => l.x > west && l.x < east && l.z > north && l.z < south).length).toBeGreaterThan(1);
        corners.forEach((a, i) => {
            const b = corners[(i + 1) % corners.length];
            for (let t = 0; t <= 1; t += .1) {
                expect(streetClearance(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]))).toBeLessThan(0);
            }
        });
    }
});

test('settlement density and building height taper rather than ending at the old city rectangle', () => {
    expect(settlementDensity(0, 0)).toBeGreaterThan(settlementDensity(4, 3));
    expect(settlementDensity(4, 3)).toBeGreaterThan(settlementDensity(7, 5));
    expect(Math.abs(settlementDensity(6.99, 3) - settlementDensity(7.01, 3))).toBeLessThan(.01);
    const lots = createSettlementLots([], []);
    const kinds = new Set(lots.map(lot => lot.kind));
    for (const kind of ['tower', 'midrise', 'terrace', 'cottage', 'workshop']) expect(kinds.has(kind)).toBe(true);
    const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean(lots.filter(l => l.density > .5).map(l => l.height)))
        .toBeGreaterThan(mean(lots.filter(l => l.density < .15).map(l => l.height)));
    expect(lots.some(l => Math.abs(l.x) > 7 || l.z > 6)).toBe(true);
    expect(createSettlementLots([], [])).toEqual(lots);
});

test('generated lots keep roads, scenes and growing plots clear', () => {
    const places = [{ u: -2, v: -3 }, { u: -8, v: -5, region: 'farmland' }];
    const stories = [{ u: 1, v: 4 }];
    const lots = createSettlementLots(places, stories);
    expect(lots.length).toBeGreaterThan(60);
    for (const lot of lots) {
        expect(lot.clearance).toBeGreaterThanOrEqual(.34);
        expect(reservedForScene(lot.x, lot.z, places, stories, .12)).toBe(false);
        expect(fieldContains(lot.x, lot.z, .5)).toBe(false);
        expect(lot.z < 0 || lot.z > 1).toBe(true);
    }
});

function segmentsMeet(a, b, c, d) {
    const cross = (x, y) => x[0] * y[1] - x[1] * y[0];
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    const ca = [c[0] - a[0], c[1] - a[1]], denominator = cross(r, s);
    if (Math.abs(denominator) < 1e-8) {
        return [a, b].some(p => distanceToSegment(...p, c, d) < 1e-6)
            || [c, d].some(p => distanceToSegment(...p, a, b) < 1e-6);
    }
    const t = cross(ca, s) / denominator, u = cross(ca, r) / denominator;
    return t >= -1e-6 && t <= 1 + 1e-6 && u >= -1e-6 && u <= 1 + 1e-6;
}
function streetsMeet(a, b) {
    return a.points.slice(1).some((end, i) => b.points.slice(1).some((other, j) => segmentsMeet(a.points[i], end, b.points[j], other)));
}
test('regional lanes and city streets form one connected road network', () => {
    const connected = new Set([0]);
    let changed = true;
    while (changed) {
        changed = false;
        STREETS.forEach((street, i) => {
            if (!connected.has(i) && [...connected].some(j => streetsMeet(street, STREETS[j]))) {
                connected.add(i); changed = true;
            }
        });
    }
    expect(connected.size).toBe(STREETS.length);
    const avenue = REGIONAL_STREETS.find(street => street.id === 'suburban-avenue');
    const p = pointAlongStreet(avenue, 6);
    expect(Number.isFinite(p.angle)).toBe(true);
    expect(avenue.points.slice(1).some((end, i) => distanceToSegment(p.x, p.z, avenue.points[i], end) < 1e-6)).toBe(true);
});
