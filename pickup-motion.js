function ease(value, start, end) {
    const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
    return t * t * (3 - 2 * t);
}

// A service repeats by alternating two trips, not by reversing a pickup.
export function pickupPose(clock, living) {
    const trip = living ? Math.floor(clock / 10) : 0;
    const phase = living ? clock / 10 - trip : clock;
    const dropoff = trip % 2 === 1;
    const arrive = ease(phase, .02, living ? .34 : .51);
    const depart = living ? ease(phase, .76, .98) : 0;
    const open = ease(phase, living ? .36 : .53, living ? .46 : .69)
        * (living ? 1 - ease(phase, .64, .74) : 1);
    const crossing = ease(phase, living ? .47 : .72, living ? .62 : .99);
    const threshold = dropoff ? 1 - crossing : crossing;
    const home = !living ? 0 : dropoff ? ease(phase, .63, .91) : 1 - ease(phase, .03, .28);
    return {
        dropoff, x: -2.2 + 1.99 * arrive + 2.41 * depart,
        open, threshold, home, riderVisible: threshold < .89,
        stride: dropoff ? crossing + home : 1 - home + crossing
    };
}
