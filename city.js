/* Accessible atlas controller. HTML content remains usable if 3D is unavailable. */
import './city-data.js';
import './city-stories.js';
import { REGIONS, FOOD_STOPS, MAP_MAX_ZOOM } from './atlas-world.js';
import { CROPS, restoreJourney, transitionJourney, nextFoodStop } from './food-journey.js';
import { createCityAudio } from './city-audio.js';

const places = window.CITY_PLACES;
const stories = window.CITY_STORIES;
const byId = new Map(places.map(place => [place.id, place]));
const $ = id => document.getElementById(id);
const host = $('map-canvas');
const sceneHost = $('scene-canvas');
const sceneDialog = $('scene-dialog');
const aboutDialog = $('about-dialog');
const welcomeDialog = $('welcome-dialog');
const buildingCard = $('building-card');
let cardTarget = null;
const showInterface = new URLSearchParams(location.search).get('interface') === 'full';
const audio = createCityAudio();
const soundButton = $('city-sound');
const soundHome = showInterface ? document.querySelector('.top-actions') : document.body;
if (showInterface) soundHome.prepend(soundButton);
function syncSoundView() {
    const view = sceneDialog.open ? sceneView : atlas;
    if (view) view.audioFrame(audio.mix);
    else audio.mix({ u: 0, v: 0, zoom: 1, rightX: 1, rightZ: 0 }, () => [], state.place?.id);
}
soundButton.addEventListener('click', async () => {
    soundButton.disabled = true;
    try {
        const on = await audio.toggle();
        const label = on ? 'Turn off city sound' : 'Turn on city sound';
        soundButton.setAttribute('aria-pressed', String(on));
        soundButton.setAttribute('aria-label', label);
        soundButton.title = label;
        syncSoundView();
    } catch {
        $('announcement').textContent = 'City sound is unavailable in this browser.';
    } finally {
        soundButton.disabled = false;
    }
});
document.body.classList.toggle('map-only', !showInterface);
if (!showInterface) {
    host.setAttribute('aria-label', '3D regional map. Drag or use arrow keys to pan. Right-drag, Shift-drag or use Q and E to rotate. Scroll, pinch or use plus and minus to zoom. Home resets the view.');
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const state = { place: null, paused: reducedMotion.matches, night: false, routes: true, action: 0, acting: false };
const actions = {
    kitchen: ['Serve breakfast', 'Breakfast is ready. The resident chose the recipe; the robot helped lift and carry.'],
    workshop: ['Fold together', 'One more skill to share. A resident guides the fold; the robot holds the fabric.'],
    transit: ['Call a shuttle', 'Your shared ride has arrived. The route and destination remain a human choice.'],
    garden: ['Water the garden', 'A little water for tomorrow’s harvest. People choose what grows here.'],
    commons: ['Make a wish', 'The candles go out, and the friends cheer. The plate cart has already moved aside.'],
    care: ['Send a helping hand', 'Delivered. The robot carries the bag, leaving more time for human care.'],
    farm: ['Pack & send crate', 'The grower chose the harvest. The robot carried the crate to the riverside.'],
    riverside: ['Send to kitchen', 'The porter checked the destination. The loading robot transferred the crate for the kitchen.'],
    village: ['Lend a watering can', 'A neighbor chose to lend the watering can. The cart carried it; the gardening advice came from a person.'],
    suburb: ['Call a neighborhood pickup', 'The shuttle is waiting at the shared stop. Residents choose when and where to travel.'],
    factory: ['Inspect & repair the cart', 'A technician checked the wheel and approved the repair. The robot held the heavy assembly.']
};
let atlas = null, sceneView = null, createCityView = null, returnFocus = null;
let activeStory = null, storyIndex = -1, frame = null, lastFrame = 0, currentMoment = 0;
const visited = new Set();
const markerButtons = new Map();
const storyButtons = new Map();
const regionLabels = new Map();
let journey = restoreJourney(), journeyPanelOpen = false, focusedRegion = 'overview';
let dockMenu = '', dockTarget = null, trackingLaunch = false;
let film = null;
try {
    const saved = JSON.parse(sessionStorage.getItem('common-ground-explored') || '[]');
    if (Array.isArray(saved)) saved.filter(id => byId.has(id)).forEach(id => visited.add(id));
} catch { /* Storage is optional. */ }
try { journey = restoreJourney(JSON.parse(sessionStorage.getItem('common-ground-food') || '{}')); } catch { /* Optional. */ }
journeyPanelOpen = journey.active;

const regionIcons = { city: 'city', farmland: 'grain', village: 'sprout', suburbs: 'home', industry: 'tool', waterfront: 'boat' };
const placeIcons = {
    kitchen: 'cup', workshop: 'tool', transit: 'bridge', garden: 'sprout', commons: 'music', care: 'care',
    farm: 'grain', riverside: 'boat', village: 'home', suburb: 'home', factory: 'tool'
};
function atlasIcon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    icon.setAttribute('class', 'atlas-icon');
    icon.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', `#icon-${name}`);
    icon.append(use);
    return icon;
}
function dockOptions(label, entries) {
    const title = document.createElement('h3');
    title.textContent = label;
    const row = document.createElement('div');
    row.className = 'dock-options';
    for (const [text, choose, current, icon] of entries) {
        const button = document.createElement('button');
        if (icon) button.append(atlasIcon(icon));
        button.append(text);
        if (current) button.setAttribute('aria-current', current);
        button.addEventListener('click', choose);
        row.append(button);
    }
    $('dock-tray').append(title, row);
}
function drawDock() {
    const tray = $('dock-tray');
    tray.replaceChildren();
    tray.hidden = !dockMenu || !!dockTarget;
    $('dock-home').hidden = !!dockTarget;
    $('dock-context').hidden = !dockTarget;
    $('dock-places').setAttribute('aria-expanded', String(!dockTarget && dockMenu === 'places'));
    $('dock-routes').setAttribute('aria-expanded', String(!dockTarget && dockMenu === 'routes'));
    if (dockTarget) {
        $('dock-action').disabled = false;
        $('dock-name').textContent = dockTarget.item.short;
        $('dock-action').textContent = trackingLaunch ? 'Release' : 'Follow →';
    } else if (dockMenu === 'places') {
        const district = focusedRegion === 'overview' ? 'city' : focusedRegion;
        dockOptions('Districts', REGIONS.map(r => [r.name, () => {
            atlas?.glide(r, state.paused);
            focusedRegion = r.id; drawDock();
            tray.querySelector('[aria-current="location"]').focus();
        }, r.id === district ? 'location' : null, regionIcons[r.id]]));
        const nearby = places.filter(p => (p.region || 'city') === district);
        const destinations = nearby.map(p => [p.short, () => enterDockPlace(p), null, placeIcons[p.id]]);
        if (atlas && ['city', 'waterfront'].includes(district)) destinations.push(['River launch', () => selectDock({ type: 'boat', item: { short: 'River launch' } }, true), null, 'boat']);
        dockOptions('Visit', destinations);
    } else if (dockMenu === 'routes') {
        dockOptions('Choose a harvest', Object.entries(CROPS).map(([id, crop]) => [crop.name, () => startFilm(id), null, id === 'greens' ? 'sprout' : 'grain']));
    }
}
function clearDock() {
    closeBuildingCard();
    atlas?.stopTracking(); atlas?.highlight(null);
    dockTarget = null; dockMenu = ''; trackingLaunch = false;
    atlas?.setRoutes(false); drawDock(); $('dock-places').focus();
}
function backInDock() {
    atlas?.stopTracking(); atlas?.highlight(null);
    if (dockTarget) {
        dockTarget = null; trackingLaunch = false;
    } else {
        dockMenu = '';
    }
    drawDock();
    const focus = $('dock-tray').querySelector('[aria-current], button');
    (focus || $('dock-places')).focus({ preventScroll: true });
}
function selectDock(target, locate = false) {
    if (film) return;
    if (!target || !['place', 'boat'].includes(target.type)) {
        if (dockTarget || dockMenu) backInDock();
        return;
    }
    if (target.type === 'place') return enterDockPlace(target.item);
    atlas?.stopTracking(); trackingLaunch = false;
    dockTarget = target;
    atlas?.highlight(null);
    if (locate && target.type === 'boat') atlas?.locateLaunch(state.paused);
    drawDock(); $('dock-action').focus({ preventScroll: true });
}
function enterDockPlace(place) {
    closeBuildingCard();
    atlas?.stopTracking(); atlas?.highlight(null);
    dockTarget = null; dockMenu = ''; trackingLaunch = false;
    drawDock();
    const source = $('dock-places');
    if (!atlas || !$('map-loading').hidden) { openPlace(place.id, source); return; }
    const street = atlas.viewPoint();
    atlas.glide({ ...place, zoom: 5 }, state.paused, () => {
        openPlace(place.id, source);
        atlas.glide(street, true);
    });
}
function closeBuildingCard() {
    cardTarget = null;
    buildingCard.hidden = true;
}
function positionBuildingCard({ project }) {
    if (!cardTarget) return;
    const { item, roof } = cardTarget;
    const point = project(item.u, roof ?? ((item.z || 0) / 46 + .7), item.v);
    buildingCard.hidden = !point.visible;
    if (buildingCard.hidden) return;
    const rect = host.getBoundingClientRect();
    const x = point.x + rect.left, y = point.y + rect.top;
    const left = Math.max(10, Math.min(innerWidth - buildingCard.offsetWidth - 10, x - buildingCard.offsetWidth / 2));
    buildingCard.style.left = `${left}px`;
    const above = y - buildingCard.offsetHeight - 13;
    buildingCard.classList.toggle('below-roof', above < 8);
    buildingCard.style.top = `${above < 8 ? Math.max(10, y + 13) : above}px`;
    buildingCard.style.setProperty('--card-tip', `${Math.max(10, Math.min(buildingCard.offsetWidth - 10, x - left))}px`);
}
function inspectMap(target) {
    if (film) return;
    if (target?.type === 'drone') {
        closeBuildingCard();
        if (target.activate()) syncPlayback();
        return;
    }
    if (!target || target.type === 'boat') {
        closeBuildingCard();
        selectDock(target);
        return;
    }
    cardTarget = target;
    const { item } = target;
    $('building-icon').replaceChildren(atlasIcon(item.icon || placeIcons[item.id] || 'compass'));
    $('building-category').textContent = target.type === 'story' ? 'Street story' : item.category;
    $('building-name').textContent = item.name || item.title;
    $('building-copy').textContent = item.description || item.copy;
    $('building-enter').hidden = target.type !== 'place' && !item.visitId;
    $('building-enter').querySelector('span').textContent = item.visitId === 'farm' ? 'Visit Edge Farm' : 'Enter the scene';
    atlas?.render();
    $('announcement').textContent = $('building-name').textContent;
}
$('building-close').addEventListener('click', () => { closeBuildingCard(); host.focus({ preventScroll: true }); });
$('building-enter').addEventListener('click', () => {
    const place = cardTarget?.type === 'place' ? cardTarget.item : byId.get(cardTarget?.item.visitId);
    if (place) enterDockPlace(place);
});
$('welcome-start').addEventListener('click', () => welcomeDialog.close());
welcomeDialog.addEventListener('close', () => {
    try { sessionStorage.setItem('common-ground-welcome', 'seen'); } catch { /* Optional. */ }
    host.focus({ preventScroll: true });
});
if (!showInterface) {
    $('explore-dock').hidden = false;
    $('interior-dock').hidden = false;
    $('interior-rail').append($('scene-action'));
    $('interior-choice').append($('crop-choice'), $('meal-choice'));
    $('street-return').addEventListener('click', closeScene);
    $('dock-next-stop').addEventListener('click', () => {
        const place = byId.get($('dock-next-stop').dataset.stop);
        sceneDialog.addEventListener('close', () => selectDock({ type: 'place', item: place }, true), { once: true });
        closeScene();
    });
    for (const menu of ['places', 'routes']) $('dock-' + menu).addEventListener('click', () => {
        closeBuildingCard();
        atlas?.stopTracking();
        dockMenu = dockMenu === menu ? '' : menu;
        drawDock();
        if (dockMenu) $('dock-tray').querySelector('button')?.focus();
    });
    $('dock-back').addEventListener('click', backInDock);
    $('dock-action').addEventListener('click', () => {
        trackingLaunch = !trackingLaunch;
        if (trackingLaunch) atlas?.followLaunch(state.paused);
        else atlas?.stopTracking();
        drawDock();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && film) { event.preventDefault(); endFilm(false); }
        else if (event.key === 'Escape' && cardTarget) closeBuildingCard();
        else if (event.key === 'Escape' && !sceneDialog.open && (dockTarget || dockMenu)) backInDock();
    });
}

function updateVisited() {
    $('progress').textContent = `${String(visited.size).padStart(2, '0')} / ${String(places.length).padStart(2, '0')} EXPLORED`;
    document.querySelectorAll('[data-place]').forEach(button => {
        const seen = visited.has(button.dataset.place);
        button.dataset.visited = String(seen);
        const arrow = button.querySelector('.district-arrow');
        if (arrow) arrow.textContent = seen ? '✓' : '↗';
    });
    try { sessionStorage.setItem('common-ground-explored', JSON.stringify([...visited])); } catch { /* Optional. */ }
}

let directoryRegion = null;
places.forEach(place => {
    const region = place.region || 'city';
    if (directoryRegion !== region) {
        const heading = document.createElement('h3');
        heading.className = 'district-region';
        heading.textContent = REGIONS.find(item => item.id === region)?.name || region;
        $('district-list').append(heading); directoryRegion = region;
    }
    const item = document.createElement('button');
    item.type = 'button'; item.className = 'district-button'; item.dataset.place = place.id;
    item.style.setProperty('--place-color', place.color);
    item.innerHTML = `<span class="district-number">${place.number}</span><span class="district-name">${place.short}</span><span class="district-arrow" aria-hidden="true">↗</span>`;
    item.setAttribute('aria-label', `Explore ${place.name}`);
    $('district-list').append(item);
    const marker = document.createElement('button');
    marker.type = 'button'; marker.className = 'map-marker'; marker.dataset.place = place.id;
    marker.style.setProperty('--place-color', place.color);
    marker.innerHTML = `<span class="marker-dot" aria-hidden="true"></span><span class="marker-name">${place.short}</span>`;
    marker.setAttribute('aria-label', `Enter ${place.name}`);
    marker.hidden = true;
    $('map-markers').append(marker);
    markerButtons.set(place.id, marker);
    [item, marker].forEach(button => button.addEventListener('click', () => openPlace(place.id, button)));
});
stories.forEach(story => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'story-marker'; button.textContent = '✦';
    button.hidden = true; button.dataset.story = story.id;
    button.style.setProperty('--story-color', story.color);
    button.setAttribute('aria-label', `Discover: ${story.title}`);
    button.addEventListener('click', () => revealStory(story));
    $('story-markers').append(button); storyButtons.set(story.id, button);
});
updateVisited();
for (const region of [{ id: 'overview', name: 'Overview' }, ...REGIONS]) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = region.name;
    button.dataset.region = region.id;
    button.setAttribute('aria-pressed', String(region.id === focusedRegion));
    button.addEventListener('click', () => focusRegion(region.id));
    $('region-nav').append(button);
    if (region.id !== 'overview') {
        const label = document.createElement('span');
        label.className = 'region-label'; label.textContent = region.name.toUpperCase();
        $('region-labels').append(label); regionLabels.set(region.id, label);
    }
}
function focusRegion(id) {
    focusedRegion = id;
    document.querySelectorAll('[data-region]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.region === id)));
    activeStory = null; $('street-story').hidden = true;
    if (id === 'overview') atlas?.reset();
    else atlas?.focus(REGIONS.find(region => region.id === id));
    $('announcement').textContent = id === 'overview' ? 'Showing the whole region.' : `Exploring ${REGIONS.find(region => region.id === id).name}.`;
}

function updateOverlays({ zoom, project, width }) {
    for (const place of places) {
        const point = project(place.u, 1.05, place.v);
        const marker = markerButtons.get(place.id);
        marker.hidden = !point.visible || zoom < 1.8;
        marker.style.left = `${point.x}px`; marker.style.top = `${point.y}px`;
    }
    for (const region of REGIONS) {
        const point = project(region.u, .1, region.v - (region.id === 'city' ? 6.1 : 2.3));
        const label = regionLabels.get(region.id);
        if (!label) continue;
        label.hidden = !point.visible || zoom > 2.5 || width < 700;
        label.style.left = `${point.x}px`; label.style.top = `${point.y}px`;
    }
    for (const story of stories) {
        const point = project(story.u, (story.z || 0) / 46 + .85, story.v);
        const button = storyButtons.get(story.id);
        button.hidden = !point.visible || (zoom < 1.65 && activeStory?.id !== story.id);
        button.style.left = `${point.x}px`; button.style.top = `${point.y}px`;
        button.style.transform = 'translate(-50%, -100%)';
        button.setAttribute('aria-pressed', String(activeStory?.id === story.id));
    }
    $('zoom-level').textContent = `${Math.round(zoom * 100)}%`;
    $('zoom-in').disabled = zoom >= MAP_MAX_ZOOM;
    $('zoom-out').disabled = zoom <= .65;
}
function applyJourney(event) {
    journey = transitionJourney(journey, event);
    syncJourney();
}
function syncJourney() {
    if (!film) try { sessionStorage.setItem('common-ground-food', JSON.stringify(journey)); } catch { /* Optional. */ }
    atlas?.setJourney(journey); sceneView?.setJourney(journey);
    $('journey-panel').hidden = !journeyPanelOpen;
    const crop = CROPS[journey.crop], meal = crop.meals[journey.meal];
    $('journey-summary').textContent = journey.served
        ? `${meal} is shared. The journey from the Edge Farm is complete.`
        : journey.dispatched ? `${crop.name} from the Edge Farm have reached the Common Table. Choose breakfast.`
        : journey.packed ? `${crop.name} from the Edge Farm are at the Riverside Exchange. Check the destination.`
        : 'Choose a harvest, send a crate, then prepare a shared breakfast. You can also visit the stops in any order.';
    const complete = [journey.packed, journey.dispatched, journey.served];
    document.querySelectorAll('[data-route-place]').forEach((button, index) => {
        button.dataset.complete = String(complete[index]);
        button.querySelector('span').textContent = complete[index] ? '✓' : String(index + 1);
        if (!journey.served && FOOD_STOPS[index] === nextFoodStop(journey)) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
    });
    $('continue-food').textContent = journey.served ? 'Visit the shared table →'
        : !journey.packed ? 'Start at the farm →' : !journey.dispatched ? 'Continue to riverside →' : 'Continue to kitchen →';
    $('follow-food').firstChild.textContent = journey.served ? 'Breakfast is shared ✓ ' : 'Follow the food → ';
    if (!state.place) return;
    const id = state.place.id;
    $('scene-journey').hidden = !FOOD_STOPS.includes(id);
    $('crop-choice').hidden = id !== 'farm';
    $('meal-choice').hidden = id !== 'kitchen';
    $('harvest-crop').value = journey.crop;
    [...$('breakfast-meal').options].forEach((option, index) => { option.textContent = crop.meals[index]; });
    $('breakfast-meal').value = String(journey.meal);
    $('scene-action').disabled = id === 'riverside' && !journey.packed;
    if (!showInterface) {
        const next = id === 'riverside' && !journey.packed ? 'farm' : null;
        $('dock-next-stop').hidden = !next;
        if (next) {
            $('dock-next-stop').dataset.stop = next;
            $('dock-next-stop').textContent = `Go to ${byId.get(next).short} →`;
        }
        $('interior-choice').hidden = !['farm', 'kitchen'].includes(id);
        $('interior-choice').querySelector('summary').textContent = id === 'farm' ? crop.name : meal;
        if ($('scene-action').disabled) {
            $('interior-note').textContent = 'Pack a crate at the farm first.';
            $('interior-note').hidden = false;
        }
    }
    $('route-prerequisite').hidden = id !== 'riverside' || journey.packed;
    if (id === 'farm') {
        $('scene-route-status').textContent = journey.packed ? `${crop.name} have been packed for the Common Table. Changing crops starts a new delivery.` : 'You choose the harvest. A field robot carries the packed crate to the river landing.';
        $('scene-action').textContent = journey.packed ? 'Replay packing →' : 'Pack & send crate →';
    } else if (id === 'riverside') {
        $('scene-route-status').textContent = !journey.packed ? 'No crate has arrived yet. Visit the Edge Farm to choose a harvest; you can still read this scene now.'
            : journey.dispatched ? `${crop.name} from the Edge Farm have reached the Common Table.`
            : `${crop.name} from the Edge Farm. Destination: the Common Table. You confirm the destination; the robot helps transfer the load.`;
        $('scene-action').textContent = journey.dispatched ? 'Replay transfer →' : 'Send to kitchen →';
    } else if (id === 'kitchen') {
        $('scene-route-status').textContent = journey.dispatched ? `Delivered: ${crop.name.toLowerCase()} from the Edge Farm, via the Riverside Exchange.`
            : 'Try breakfast with pantry ingredients, or follow the food route to bring a harvest from the Edge Farm.';
        $('scene-action').textContent = journey.served ? 'Serve again →' : 'Serve breakfast →';
    }
    const showNext = (id === 'farm' && journey.packed) || (id === 'riverside' && journey.dispatched) || id === 'kitchen';
    $('scene-route-next').hidden = !showNext;
    $('scene-route-next').textContent = id === 'farm' ? 'Follow the crate to riverside →'
        : id === 'riverside' ? 'Follow the crate to kitchen →'
        : journey.served ? 'Return to the regional atlas →' : !journey.dispatched ? 'Follow the food from the farm →' : 'Review the food journey →';
}
$('follow-food').addEventListener('click', () => {
    journeyPanelOpen = true; applyJourney({ type: 'start' });
    focusRegion(byId.get(nextFoodStop(journey)).region || 'city');
    atlas?.focus(byId.get(nextFoodStop(journey)));
    $('continue-food').focus({ preventScroll: true });
});
$('close-journey').addEventListener('click', () => {
    journeyPanelOpen = false; syncJourney(); $('follow-food').focus({ preventScroll: true });
});
$('continue-food').addEventListener('click', () => openPlace(nextFoodStop(journey), $('continue-food')));
document.querySelectorAll('[data-route-place]').forEach(button => button.addEventListener('click', () => openPlace(button.dataset.routePlace, button)));
$('reset-food').addEventListener('click', () => { applyJourney({ type: 'reset' }); applyJourney({ type: 'start' }); });
$('harvest-crop').addEventListener('change', event => {
    $('interior-note').hidden = true;
    state.action = 0; state.acting = false; sceneView?.setAction(0);
    applyJourney({ type: 'crop', crop: event.target.value });
    $('action-status').textContent = 'Harvest choice updated. Pack the new crate to begin its journey.';
});
$('breakfast-meal').addEventListener('change', event => {
    $('interior-note').hidden = true;
    state.action = 0; state.acting = false; sceneView?.setAction(0);
    applyJourney({ type: 'meal', meal: Number(event.target.value) });
    $('action-status').textContent = 'You chose the recipe. Serve breakfast when you are ready.';
});
$('route-prerequisite').addEventListener('click', () => openPlace('farm'));
$('scene-route-next').addEventListener('click', () => {
    journeyPanelOpen = true; applyJourney({ type: 'start' });
    if (state.place.id === 'farm') openPlace('riverside');
    else if (state.place.id === 'riverside') openPlace('kitchen');
    else if (!journey.dispatched) openPlace('farm');
    else { closeScene(); focusRegion('overview'); }
});
function inspect(target, point) {
    $('street-label').hidden = !target || !point;
    if (!target || !point) return;
    $('street-label-name').textContent = target.type === 'place' ? target.item.short : target.item.title;
    $('street-label').style.left = `${Math.max(100, Math.min(host.clientWidth - 100, point.x))}px`;
    $('street-label').style.top = `${Math.max(100, point.y - 18)}px`;
    $('street-label').style.setProperty('--label-color', target.item.color);
}
function hidePlaces() {
    if ($('places-panel').matches(':popover-open')) $('places-panel').hidePopover();
}
function revealStory(story) {
    activeStory = story; storyIndex = stories.indexOf(story);
    hidePlaces();
    $('street-story').hidden = false;
    $('street-title').textContent = story.title; $('street-copy').textContent = story.copy;
    $('street-story').style.setProperty('--accent', story.color);
    atlas?.focus(story);
    $('announcement').textContent = story.title;
}
function dismissStory() {
    $('street-story').hidden = true;
    const button = activeStory && storyButtons.get(activeStory.id);
    activeStory = null;
    atlas?.render();
    if (button && !button.hidden) button.focus({ preventScroll: true });
    else host.focus({ preventScroll: true });
}
$('close-story').addEventListener('click', dismissStory);
['discover-story', 'next-story'].forEach(id => $(id).addEventListener('click', () => {
    revealStory(stories[(storyIndex + 1) % stories.length]);
    $('close-story').focus({ preventScroll: true });
}));
function setMoment(moment) {
    currentMoment = moment;
    const [title, copy] = state.place.moments[moment];
    $('moment-title').textContent = title; $('moment-copy').textContent = copy;
    $('moment-label').textContent = ['01 / ARRIVE', '02 / JOIN IN', '03 / IMAGINE'][moment];
    document.querySelectorAll('[data-moment]').forEach(button => button.setAttribute('aria-pressed', String(Number(button.dataset.moment) === moment)));
    sceneView?.setMoment(moment);
}
function sceneUnavailable() {
    sceneHost.classList.add('render-unavailable');
    if (!sceneHost.querySelector('.render-message')) {
        const message = document.createElement('p');
        message.className = 'render-message';
        message.textContent = 'The 3D scene is unavailable. You can still explore the story and actions below.';
        sceneHost.append(message);
    }
}
function ensureScene() {
    if (!state.place) return;
    if (!createCityView) { sceneUnavailable(); return; }
    try {
        if (!sceneView) sceneView = createCityView(sceneHost, {
            places, stories, detail: true, compactInterior: !showInterface,
            onSoundFrame: sample => { if (audio.enabled && sceneDialog.open) sample(audio.mix); },
            onSoundCue: (...cue) => { if (sceneDialog.open) audio.cue(...cue); },
            onFailure: sceneUnavailable,
            onRestore() {
                sceneHost.classList.remove('render-unavailable');
                sceneHost.querySelector('.render-message')?.remove();
            }
        });
        sceneView.setPlace(state.place);
        sceneView.setLiving(!showInterface && !film);
        sceneView.setNight(state.night);
        sceneView.setMoment(currentMoment);
        sceneView.resize();
        sceneHost.classList.remove('render-unavailable');
        sceneHost.querySelector('.render-message')?.remove();
    } catch (error) {
        console.warn('Scene renderer unavailable:', error);
        sceneView?.dispose(); sceneView = null;
        sceneUnavailable();
    }
}
function openPlace(id, source) {
    if (!byId.has(id)) return;
    closeBuildingCard();
    if (!sceneDialog.open) returnFocus = source || markerButtons.get(id);
    state.place = byId.get(id); state.action = 0; state.acting = false;
    activeStory = null; $('street-story').hidden = true; inspect(null); hidePlaces();
    const place = state.place;
    $('scene-location').textContent = `${place.number} / ${place.name.toUpperCase()}`;
    $('scene-category').textContent = place.category;
    $('scene-time').textContent = place.time; $('scene-title').textContent = place.title;
    $('scene-description').textContent = place.description; $('scene-question').textContent = place.question;
    sceneHost.setAttribute('aria-label', `${place.name}. Drag to orbit; scroll to zoom. Keyboard: Q/E to orbit, +/- to zoom, Home to reset. ${place.description}`);
    sceneDialog.style.setProperty('--accent', place.color);
    document.querySelector('.scene-notes').open = false;
    $('scene-action').textContent = `${actions[id][0]} →`;
    $('interior-name').textContent = place.short;
    $('interior-note').hidden = true;
    $('interior-choice').open = false;
    $('action-status').textContent = 'Make a small moment happen.';
    $('next-place').textContent = `Next: ${places[(places.indexOf(place) + 1) % places.length].short} →`;
    visited.add(id); updateVisited(); setMoment(0);
    if (!sceneDialog.open) sceneDialog.showModal();
    if (showInterface) $('close-scene').before(soundButton);
    else sceneDialog.append(soundButton);
    audio.setPlace(id);
    sceneDialog.scrollTop = 0;
    ensureScene();
    syncSoundView();
    syncJourney();
    $(showInterface ? 'close-scene' : 'street-return').focus({ preventScroll: true });
    history.replaceState(null, '', `#${id}`);
    $('announcement').textContent = `Exploring ${place.name}.`;
    syncPlayback();
}
$('scene-action').addEventListener('click', () => {
    if (state.acting) return;
    if (state.place.id === 'riverside' && !journey.packed) return;
    sceneView?.setLiving(false);
    const instant = state.paused || !sceneView || sceneHost.classList.contains('render-unavailable');
    state.action = instant ? 1 : 0;
    state.acting = !instant;
    setMoment(1);
    sceneView?.setAction(state.action);
    $('scene-action').disabled = !instant;
    $('scene-action').textContent = instant ? 'Replay ↻' : 'In progress…';
    if (instant) {
        if (state.place.id === 'commons') audio.cue('cheer', -.12, .04);
        finishSceneAction();
    }
    else $('action-status').textContent = 'A moment in motion…';
    syncPlayback();
});
function finishSceneAction() {
    const id = state.place.id;
    $('scene-action').disabled = false;
    $('scene-action').textContent = 'Replay ↻';
    if (FOOD_STOPS.includes(id) && (id !== 'kitchen' || journey.dispatched)) journeyPanelOpen = true;
    if (id === 'farm') applyJourney({ type: 'pack' });
    else if (id === 'riverside') applyJourney({ type: 'dispatch' });
    else if (id === 'kitchen' && journey.dispatched) applyJourney({ type: 'serve' });
    let result = actions[id][1];
    if (id === 'farm') result = `${CROPS[journey.crop].name} are packed and have reached the Riverside Exchange. The grower chose; the robot carried.`;
    if (id === 'kitchen') result = `${CROPS[journey.crop].meals[journey.meal]} is ready. The resident chose the recipe; the robot helped lift and carry.${journey.dispatched ? ' Made with the Edge Farm harvest.' : ' Pantry preview only; the farm delivery has not arrived.'}`;
    $('action-status').textContent = result;
    if (!showInterface) {
        const foodReceipt = {
            farm: `${CROPS[journey.crop].name} packed for the riverside.`,
            riverside: 'Crate delivered to the Common Table.',
            kitchen: `${CROPS[journey.crop].meals[journey.meal]} is ready.`
        };
        $('interior-note').textContent = foodReceipt[id] || `${actions[id][1].split('.')[0]}.`;
        $('interior-note').hidden = false;
    }
    sceneView?.setJourney(journey);
}
function closeScene() {
    // Clear the fragment synchronously, before a fast reload can reopen the scene.
    history.replaceState(null, '', location.pathname + location.search);
    sceneDialog.close();
}
$('close-scene').addEventListener('click', closeScene);
sceneDialog.addEventListener('close', () => {
    // The tour may have opened its next scene before this close event runs.
    if (sceneDialog.open) return;
    if (showInterface) soundHome.prepend(soundButton);
    else soundHome.append(soundButton);
    history.replaceState(null, '', location.pathname + location.search);
    state.place = null; state.acting = false;
    audio.setPlace();
    syncSoundView();
    if (returnFocus?.isConnected && !returnFocus.hidden) returnFocus.focus({ preventScroll: true });
    else host.focus({ preventScroll: true });
    syncPlayback();
});
document.querySelectorAll('[data-moment]').forEach(button => button.addEventListener('click', () => setMoment(Number(button.dataset.moment))));
$('next-place').addEventListener('click', () => openPlace(places[(places.indexOf(state.place) + 1) % places.length].id));
window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (byId.has(id)) openPlace(id);
    else if (sceneDialog.open) sceneDialog.close();
});
$('about-button').addEventListener('click', () => { aboutDialog.showModal(); syncPlayback(); });
$('close-about').addEventListener('click', () => aboutDialog.close());
aboutDialog.addEventListener('close', syncPlayback);
[sceneDialog, aboutDialog].forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
}));

// One clock drives camera, freight and scene actions. No chained timeouts
// survive an exit, and a hidden tab resumes at the frame it left.
const filmShots = [
    { kind: 'approach', stop: 'farm', seconds: 2.1, label: 'The morning harvest' },
    { kind: 'inside', stop: 'farm', seconds: 4, label: 'Packing the crate', event: 'pack' },
    { kind: 'road', stop: 'riverside', seconds: 14, label: 'Farm lane → Riverside Exchange' },
    { kind: 'inside', stop: 'riverside', seconds: 4, label: 'Loading the river launch', event: 'dispatch' },
    { kind: 'water', seconds: 10, label: 'Upstream to the city landing' },
    { kind: 'unload', seconds: 2.8, label: 'Unloading at the quay' },
    { kind: 'porter', stop: 'kitchen', seconds: 5, label: 'The last stretch to the kitchen' },
    { kind: 'inside', stop: 'kitchen', seconds: 4.5, label: 'Preparing breakfast', event: 'serve' },
    { kind: 'table', seconds: 2.4, label: 'Breakfast is shared' }
];
function startFilm(crop) {
    clearDock();
    film = { index: -1, elapsed: 0, paused: false, saved: journey, origin: atlas?.viewPoint() };
    journey = restoreJourney({ active: true, crop });
    document.body.classList.add('route-playing');
    $('route-player').hidden = false;
    $('route-playback').textContent = 'Pause';
    atlas?.setCameraLocked(true);
    syncJourney(); atlas?.setRoutes(true, false);
    advanceFilm(); syncPlayback();
}
function endFilm(complete) {
    const old = film;
    if (!old) return;
    film = null;
    document.body.classList.remove('route-playing');
    document.body.append($('route-player')); $('route-player').hidden = true;
    if (sceneDialog.open) closeScene();
    sceneView?.setCameraLocked(false);
    atlas?.setCameraLocked(false); atlas?.showFreight(null);
    if (!complete) journey = old.saved;
    syncJourney(); clearDock();
    if (complete) atlas?.glide({ ...byId.get('kitchen'), zoom: 3 }, state.paused);
    else if (old.origin) atlas?.glide(old.origin, state.paused);
    syncPlayback();
}
function advanceFilm() {
    const previous = filmShots[film.index];
    if (previous?.event) applyJourney({ type: previous.event });
    const shot = filmShots[++film.index];
    if (!shot) { endFilm(true); return; }
    film.elapsed = 0;
    film.from = atlas?.viewPoint();
    if (shot.kind === 'inside') {
        atlas?.showFreight(null);
        openPlace(shot.stop, $('dock-routes'));
        sceneView?.setCameraLocked(true);
    } else if (shot.kind !== 'table' && sceneDialog.open) {
        document.body.append($('route-player')); closeScene();
    }
    (sceneDialog.open ? sceneDialog : document.body).append($('route-player'));
    $('route-caption').textContent = shot.label;
    $('route-playback').focus({ preventScroll: true });
}
const mix = (a, b, t) => a + (b - a) * t;
function smooth(t) {
    const p = Math.max(0, Math.min(1, t));
    return p * p * (3 - 2 * p);
}
function filmFrame(dt) {
    const shot = filmShots[film.index];
    const reduced = reducedMotion.matches;
    const duration = reduced ? (shot.kind === 'approach' ? .65 : 1.8) : shot.seconds;
    film.elapsed += dt;
    const p = Math.min(1, film.elapsed / duration);
    // Reduced motion uses still frames with the same stops and completion events.
    const pose = reduced ? (p < .4 ? .08 : p < .8 ? .56 : 1) : p;
    if (shot.kind === 'inside') sceneView?.setAction(smooth((pose - .1) / .75));
    else if (shot.kind !== 'table' && atlas) {
        const from = film.from;
        const stop = shot.stop && byId.get(shot.stop);
        let point, zoom;
        if (shot.kind === 'approach') {
            const t = smooth(pose);
            point = { u: mix(from.u, stop.u, t), v: mix(from.v, stop.v, t) };
            zoom = mix(from.zoom, 5, t);
        } else if (shot.kind === 'unload') {
            point = atlas.showFreight('unload', smooth(pose), journey.crop);
            zoom = mix(from.zoom, 5, smooth(pose));
        } else {
            const travel = smooth((pose - .12) / .76);
            const vehicle = atlas.showFreight(shot.kind, travel, journey.crop);
            // First reveal the route in its surroundings, then pick up the
            // carrier, finally settle at the door before cutting to the interior.
            const reveal = smooth(pose / .15);
            const follow = smooth((pose - .15) / .17);
            const arrive = smooth((pose - .85) / .15);
            const wide = shot.kind === 'porter' ? 2.6 : 1.35;
            const midX = mix(from.u, vehicle.u * .6, reveal);
            const midZ = mix(from.v, vehicle.v * .6, reveal);
            point = { u: mix(mix(midX, vehicle.u, follow), stop?.u ?? vehicle.u, arrive),
                v: mix(mix(midZ, vehicle.v, follow), stop?.v ?? vehicle.v, arrive) };
            zoom = mix(mix(mix(from.zoom, wide, reveal), 3.6, follow), 5, arrive);
        }
        atlas.filmCamera({ ...point, zoom }); atlas.render(reduced ? 0 : dt);
    }
    if (p === 1) advanceFilm();
}
$('route-playback').addEventListener('click', () => {
    if (!film) return;
    film.paused = !film.paused;
    $('route-playback').textContent = film.paused ? 'Resume' : 'Pause';
    syncPlayback();
});
$('route-exit').addEventListener('click', () => endFilm(false));
function animate(now) {
    frame = null;
    const dt = lastFrame ? Math.min((now - lastFrame) / 1000, film ? .25 : .05) : 0;
    lastFrame = now;
    if (film) {
        if (document.hidden || film.paused) return;
        filmFrame(dt);
        if (film && frame === null) frame = requestAnimationFrame(animate);
        return;
    }
    if (state.paused && atlas?.droneRecoveryActive && !sceneDialog.open && !document.hidden) {
        atlas.render(dt, true);
        if (atlas.droneRecoveryActive) frame = requestAnimationFrame(animate);
        return;
    }
    if (document.hidden || state.paused || aboutDialog.open) return;
    if (sceneDialog.open) {
        if (state.acting) {
            state.action = Math.min(1, state.action + dt / 2.5);
            sceneView?.setAction(state.action);
            if (state.action === 1) { state.acting = false; finishSceneAction(); }
        }
        sceneView?.render(dt);
    } else atlas?.render(dt);
    if (frame === null) frame = requestAnimationFrame(animate);
}
function syncPlayback() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null; lastFrame = 0;
    $('motion-toggle').textContent = state.paused ? 'Play motion ▷' : 'Pause motion Ⅱ';
    $('motion-toggle').setAttribute('aria-pressed', String(state.paused));
    $('scene-motion').textContent = state.paused ? 'Play motion' : 'Pause motion';
    $('living-motion').textContent = state.paused ? '▶' : 'Ⅱ';
    $('living-motion').setAttribute('aria-label', state.paused ? 'Play motion' : 'Pause motion');
    if (state.paused && state.acting) {
        state.action = 1; state.acting = false; sceneView?.setAction(1);
        finishSceneAction();
    }
    if (sceneDialog.open) sceneView?.render();
    else atlas?.render();
    const rescuing = atlas?.droneRecoveryActive && !sceneDialog.open;
    if (!document.hidden && (film ? !film.paused : (!state.paused || rescuing) && !aboutDialog.open && (atlas || sceneView))) frame = requestAnimationFrame(animate);
}
['motion-toggle', 'scene-motion', 'living-motion'].forEach(id => $(id).addEventListener('click', () => {
    state.paused = !state.paused;
    if (!state.paused && !showInterface && sceneDialog.open && !film && !state.acting) sceneView?.setLiving(true);
    syncPlayback();
}));
reducedMotion.addEventListener('change', event => { if (event.matches) { state.paused = true; syncPlayback(); } });
document.addEventListener('visibilitychange', syncPlayback);
$('day-toggle').addEventListener('click', event => {
    state.night = !state.night; document.body.classList.toggle('night', state.night);
    event.currentTarget.setAttribute('aria-pressed', String(state.night));
    event.currentTarget.textContent = state.night ? '☀ Day' : '☾ Night';
    atlas?.setNight(state.night); sceneView?.setNight(state.night);
});
$('routes-toggle').addEventListener('click', event => {
    state.routes = !state.routes;
    event.currentTarget.setAttribute('aria-pressed', String(state.routes));
    atlas?.setRoutes(state.routes);
});
$('zoom-in').addEventListener('click', () => atlas?.zoom(1.22));
$('zoom-out').addEventListener('click', () => atlas?.zoom(1 / 1.22));
$('rotate-left').addEventListener('click', () => atlas?.rotate(-Math.PI / 8));
$('rotate-right').addEventListener('click', () => atlas?.rotate(Math.PI / 8));
$('reset-view').addEventListener('click', () => {
    focusRegion('overview');
});
function cameraKeys(event, view, allowPan) {
    if (!view || film) return;
    const operations = {
        q: () => view.rotate(-Math.PI / 12), e: () => view.rotate(Math.PI / 12),
        '+': () => view.zoom(1.22), '=': () => view.zoom(1.22),
        '-': () => view.zoom(1 / 1.22), Home: () => view.reset()
    };
    if (allowPan) Object.assign(operations, {
        ArrowLeft: () => view.pan(-.5, 0), ArrowRight: () => view.pan(.5, 0),
        ArrowUp: () => view.pan(0, -.5), ArrowDown: () => view.pan(0, .5)
    });
    const operation = operations[event.key];
    if (operation) { event.preventDefault(); operation(); }
}
host.addEventListener('keydown', event => cameraKeys(event, atlas, true));
sceneHost.addEventListener('keydown', event => cameraKeys(event, sceneView, false));
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !sceneDialog.open && !aboutDialog.open && activeStory) dismissStory();
    if (event.key === 'Tab' || event.key === 'Escape') inspect(null);
});
function atlasUnavailable() {
    $('map-loading').hidden = false;
    $('map-loading').textContent = showInterface ? '3D is unavailable. Use Places to explore every story and action.' : 'The 3D map is unavailable.';
    $('map-markers').hidden = true; $('story-markers').hidden = true;
    document.querySelectorAll('.map-tools button, #routes-toggle').forEach(button => { button.disabled = true; });
}
// Import failures (including unsupported WebGL) never remove the HTML directory.
try {
    ({ createCityView } = await import('./city-3d.js'));
    atlas = createCityView(host, {
        places, stories,
        onChange: showInterface ? updateOverlays : positionBuildingCard,
        onSoundFrame: sample => { if (audio.enabled && !sceneDialog.open) sample(audio.mix); },
        onSoundCue: (...cue) => { if (!sceneDialog.open) audio.cue(...cue); },
        onInspect: showInterface ? inspect : undefined,
        onPick: showInterface ? target => {
            if (target?.type === 'place') openPlace(target.item.id);
            if (target?.type === 'story') { revealStory(target.item); $('close-story').focus({ preventScroll: true }); }
        } : inspectMap,
        onManualCamera() {
            if (trackingLaunch) { trackingLaunch = false; drawDock(); }
        },
        onFailure: atlasUnavailable,
        onRestore() {
            $('map-loading').hidden = true;
            $('map-markers').hidden = false; $('story-markers').hidden = false;
            document.querySelectorAll('.map-tools button, #routes-toggle').forEach(button => { button.disabled = false; });
            atlas?.render();
        }
    });
    if (!showInterface) atlas.setRoutes(false);
    $('map-loading').hidden = true;
    $('map-markers').hidden = false; $('story-markers').hidden = false;
} catch (error) {
    console.warn('Atlas renderer unavailable:', error);
    atlasUnavailable();
}
if (byId.has(location.hash.slice(1))) openPlace(location.hash.slice(1));
else if (!showInterface) {
    let seen;
    try { seen = sessionStorage.getItem('common-ground-welcome'); } catch { /* Optional. */ }
    if (!seen) welcomeDialog.showModal();
}
syncJourney();
syncPlayback();
