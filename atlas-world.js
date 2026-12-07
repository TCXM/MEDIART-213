/* Shared landscape coordinates: navigation, renderer and delivery route agree. */
export const WORLD_BOUNDS = Object.freeze({ minX: -24, maxX: 17, minZ: -13, maxZ: 13 });
export const MAP_MAX_ZOOM = 10;
export const REGIONS = [
    { id: 'city', name: 'City', u: 0, v: 0, zoom: 2, color: '#bdd3c3' },
    { id: 'farmland', name: 'Farmland', u: -11.5, v: -6, zoom: 2.8, color: '#d4de91' },
    { id: 'village', name: 'Village', u: -11, v: 5, zoom: 2.8, color: '#e6bf91' },
    { id: 'suburbs', name: 'Suburbs', u: 1.5, v: 9, zoom: 2.8, color: '#b6cbb2' },
    { id: 'industry', name: 'Industry', u: 11, v: -6, zoom: 2.8, color: '#c5b6d5' },
    { id: 'waterfront', name: 'Waterfront', u: 9, v: 1, zoom: 2.8, color: '#9ed9d2' }
];
export const FOOD_STOPS = ['farm', 'riverside', 'kitchen'];
export const DELIVERY_LEGS = {
    road: [[-11.5, -5.05], [-11.5, -4.25], [-9.5, -4.25], [-9.5, -1.5], [9, -1.5], [9, 2.5], [10.8, 2.5], [10.8, 1.92]],
    water: [[11.51, 1.14], [10.8, .74], [-3.25, .74], [-4.04, .14]],
    porter: [[-4.04, -.13], [-3.5, -.3], [-3.5, -2.5], [-4, -2.5], [-4, -2.62]]
};
export const FOOD_PATHS = [DELIVERY_LEGS.road, [...DELIVERY_LEGS.water, ...DELIVERY_LEGS.porter]];
