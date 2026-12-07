/* Small, serializable state machine. Rendering and storage are deliberately separate. */
export const CROPS = {
    tomatoes: { name: 'Tomatoes', color: '#c87858', meals: ['Tomato toast', 'Warm tomato bowl'] },
    greens: { name: 'Leafy greens', color: '#83b369', meals: ['Greens on toast', 'Warm greens bowl'] }
};
export function restoreJourney(saved = {}) {
    const crop = Object.hasOwn(CROPS, saved?.crop) ? saved.crop : 'tomatoes';
    const packed = saved?.packed === true;
    const dispatched = packed && saved?.dispatched === true;
    return {
        active: saved?.active === true || packed,
        crop, meal: saved?.meal === 1 ? 1 : 0,
        packed, dispatched, served: dispatched && saved?.served === true
    };
}
export function transitionJourney(state, event) {
    const next = { ...restoreJourney(state) };
    switch (event.type) {
        case 'start': next.active = true; break;
        case 'crop':
            if (Object.hasOwn(CROPS, event.crop) && event.crop !== next.crop) {
                return { ...restoreJourney(), active: true, crop: event.crop };
            }
            break;
        case 'meal':
            if (event.meal === 0 || event.meal === 1) {
                // A different breakfast requires a new serving action, not a new delivery.
                if (next.meal !== event.meal) next.served = false;
                next.meal = event.meal;
            }
            break;
        case 'pack': next.active = true; next.packed = true; break;
        case 'dispatch':
            if (next.packed) { next.active = true; next.dispatched = true; }
            break;
        case 'serve':
            if (next.dispatched) { next.active = true; next.served = true; }
            break;
        case 'reset': return restoreJourney();
    }
    return next;
}
export function nextFoodStop(state) {
    if (!state.packed) return 'farm';
    if (!state.dispatched) return 'riverside';
    return 'kitchen';
}
