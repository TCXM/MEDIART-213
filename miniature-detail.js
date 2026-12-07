import { Vector3 } from 'three';

// In an orthographic atlas, camera distance is constant even when the user
// zooms. Use screen scale and proximity to the orbit target instead.
export function detailLayers({ group, batch, interior }) {
    const sites = [], position = new Vector3();
    let clock = 0;
    function discard(site) {
        site.layer.traverse(o => { if (o.isInstancedMesh) o.dispose(); });
        site.layer.removeFromParent();
        site.layer = null; site.motion = null;
    }
    function add(anchor, build) {
        sites.push({ anchor, build, layer: null, used: 0 });
    }
    function update(camera, focus, width, time) {
        const pixels = width * camera.zoom / (camera.right - camera.left);
        const nearby = [];
        for (const site of sites) {
            if (site.layer) site.layer.visible = false;
            if (!interior && (camera.zoom < 2 || pixels < 19)) continue;
            let visible = true;
            for (let p = site.anchor; p; p = p.parent) if (!p.visible) { visible = false; break; }
            if (!visible) continue;
            site.anchor.getWorldPosition(position);
            site.distance = Math.hypot(position.x - focus.x, position.z - focus.z);
            if (interior || site.distance < Math.min(5, 300 / pixels) + (site.used === clock && site.layer ? .35 : 0)) nearby.push(site);
        }
        clock++;
        nearby.sort((a, b) => a.distance - b.distance);
        for (const site of nearby.slice(0, interior ? nearby.length : 10)) {
            if (!site.layer) {
                site.layer = group(site.anchor);
                site.motion = site.build(site.layer);
                batch(site.layer);
            }
            site.layer.visible = true; site.used = clock;
            site.motion?.(time);
        }
        const idle = sites.filter(site => site.layer && !site.layer.visible).sort((a, b) => b.used - a.used);
        idle.slice(5).forEach(discard);
    }
    return { add, update, clear() { sites.length = 0; } };
}
