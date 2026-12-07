import { Path, Vector2 } from 'three';

// Trim each junction by a short distance and join its two lanes with a
// tangent quadratic. Distances along the path are in map units, not frames.
export function streetPath(points, { radius = .18, closed = true } = {}) {
    const corners = points.map(([x, z]) => new Vector2(x, z));
    const path = new Path();
    for (let i = 0; i < corners.length; i++) {
        const corner = corners[i];
        if (!closed && i === 0) { path.moveTo(corner.x, corner.y); continue; }
        if (!closed && i === corners.length - 1) { path.lineTo(corner.x, corner.y); continue; }
        const before = corners[(i + corners.length - 1) % corners.length];
        const after = corners[(i + 1) % corners.length];
        const trim = Math.min(radius, before.distanceTo(corner) / 3, after.distanceTo(corner) / 3);
        const entry = corner.clone().lerp(before, trim / before.distanceTo(corner));
        const exit = corner.clone().lerp(after, trim / after.distanceTo(corner));
        if (i === 0) path.moveTo(entry.x, entry.y);
        else path.lineTo(entry.x, entry.y);
        path.quadraticCurveTo(corner.x, corner.y, exit.x, exit.y);
    }
    if (closed) path.closePath();
    return path;
}
export function streetMotion(points, options = {}) {
    const { closed = true } = options;
    const path = streetPath(points, options);
    const length = path.getLength();
    const position = new Vector2(), tangent = new Vector2();
    return (time, speed) => {
        let distance, heading = 0, pace = 1;
        if (closed) distance = (time * speed) % length;
        else {
            // Accelerate out of a stop, brake into the next, then turn in place.
            const ramp = .85, pause = 1.4, travel = length / speed + ramp;
            const leg = travel + pause, phase = time % (2 * leg);
            const returning = phase >= leg, t = phase % leg;
            const start = Math.min(1, t / ramp);
            const end = Math.min(1, Math.max(0, (travel - t) / ramp));
            pace = Math.min(start, end);
            distance = t < ramp ? speed * t * start / 2
                : t < travel - ramp ? speed * (t - ramp / 2) : length - speed * ramp * end * end / 2;
            if (returning) distance = length - distance;
            const turn = Math.max(0, (t - travel) / pause);
            heading = Math.PI * (Number(returning) + turn * turn * (3 - 2 * turn));
        }
        const u = Math.min(1, Math.max(0, distance / length));
        path.getPoint(u, position);
        path.getTangent(u, tangent);
        return { x: position.x, z: position.y, angle: heading - Math.atan2(tangent.y, tangent.x), pace };
    };
}
