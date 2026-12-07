# Common Ground — implementation

The current site is a Three.js 3D city atlas, expanding the original A2 project.
Serve the repository with `python3 -m http.server 8215` and open
http://localhost:8215. ES modules require HTTP; double-clicking `index.html`
is no longer supported. No build step or application dependency installation
is required for viewing.

## File map

- `index.html`: directory, map controls, native scene and about dialogs.
- `style.css`, `immersive.css`: responsive HTML overlays and scene layouts.
- `city-data.js`: eleven imagined places, coordinates and narrative moments.
- `atlas-world.js`: shared region centers, 41 × 26 world bounds and food paths.
- `field-machines.js`: aerial couriers, field-local flight paths and animated harvest rows.
- `landscape-layout.js`: continuous settlement density, connected streets,
  field plots and deterministic road-/scene-aware building placement.
- `city-regions.js`: agricultural landscape, village/suburban homes, factory
  halls, the watershed park and five regional scene builders.
- `food-journey.js`: pure validated state transitions for crop, crate and meal.
- `city-stories.js`: twelve short street stories, separated from drawing code.
- `city-3d.js`: procedural geometry, orthographic cameras, OrbitControls,
  lighting, depth-tested rendering, raycasting, animation and resource cleanup.
- `city.js`: accessible navigation, camera buttons/keys, narrative actions,
  playback scheduling, session progress and graceful rendering fallback.
- `assets/vendor/three.module.js`, `three.core.js`, `OrbitControls.js`:
  locally bundled Three.js 0.180.0, MIT license in `three.LICENSE.txt`.
- `tests/atlas.spec.js`, `tests/journey.spec.js`: browser and state regression tests.

The original drawing sources and p5.js bundle are archived in the
`week-2-3-a2-future-telling` tag.

## World and rendering

The map uses real 3D geometry, not preprojected polygons. World coordinates
are `x = u`, `z = v`; height is measured on `y` (legacy story elevations
are converted using `height / 46`). Each landmark is an open-sided cutaway
with a distinct activity, also used as the basis of its larger scene diorama.
The city grows into farmland, village homes, suburban lanes, repair works and
a riverside exchange. The ground spans 41 × 26 units, compared with the earlier
14.8 × 12.7 slab. One vertex-colored terrain surface blends urban and rural
tones; there are no district-sized panels or separate dark city rectangle.
Building heights and types follow a smooth density field: towers, mid-rise
blocks, terraces and cottages. Smaller workshops mix into the eastern fringe.
Shared street polylines connect the neighborhoods; rural and suburban homes
orient toward those lanes, and generated lots avoid roads, scene footprints
and rotated growing plots. Agriculture uses individual fields and hedges,
not a separate farm-colored base. Regional landmarks sit directly in the
landscape; standalone floors are retained only in the detail dioramas.

The river continues across the region with five bridges. Urban quays soften
into green banks upstream and downstream. Loading aprons belong to individual
industrial halls. The suburban shuttle and country cart follow the same
street polylines used for drawing, rather than crossing open ground.
Region buttons focus the camera without restricting free movement.

An orthographic camera retains the isometric model-like appearance.
Orbiting changes the actual viewing direction; the depth buffer determines
occlusion. This is not a physics or collision simulation. Opaque buildings
can still correctly hide people behind them; rotation reveals another view.

Static geometry is instanced by shared geometry/material. Animated groups
remain separate. Geometry and materials are cached per view, and scene
changes dispose of old instance buffers without destroying shared resources.
Pixel ratio is capped at 1.75. Each view has a ResizeObserver, including
dialog and orientation changes.

## Interaction

- Atlas: left-drag pans, right-drag or Shift-drag orbits, wheel zooms.
  Touch uses one-finger pan and two-finger pan/pinch.
- Scene: left-drag or one-finger drag orbits; wheel/pinch zooms.
- Map keyboard: arrows pan, Q/E orbit, +/− zoom, Home resets.
  Scene keyboard: Q/E, +/−, Home.
- Dedicated rotate, zoom and reset buttons offer pointer alternatives.
- Landmarks and street miniatures support raycast selection as well as
  projected HTML buttons. A drag or multi-touch gesture is not a selection.
- HTML landmark buttons remain the reliable, keyboard-accessible entry
  points even when buildings obscure a scene. The Places directory accesses
  all eleven scenes and the twelve stories without targeting the canvas.
- Story badges appear at 165% zoom. Selecting a story focuses its location
  at 280%; Escape dismisses the nonmodal caption.

Actions run a 2.5-second illustrative sequence, then retain the result.
Examples include served plates, folded fabric, an arriving shuttle, watering,
music, a delivered bag, packing vegetables, transferring a crate, lending a
watering can and inspecting a cart wheel. Narratives explain human decisions and robotic
assistance. Field notes keep their three moments and questions.

## Food journey

The route is optional and non-linear: farm, riverside and kitchen can be
opened in any order. The farm offers tomatoes or leafy greens; the kitchen
offers two recipes for the selected crop. Riverside transfer requires a
packed crate, and route completion requires a transfer before serving.
Without a delivery, the kitchen remains usable as an explicitly labeled
pantry preview, without incorrectly advancing the food journey.

`food-journey.js` restores and validates session state. Changing crop clears
packing, transfer and serving; changing meal clears only serving. Replay
operations are idempotent. Progress is committed when an action animation
finishes, or immediately when paused/reduced-motion or 3D is unavailable.
Closing an unfinished scene cancels that action rather than completing it
in the background. All state remains in memory if storage is blocked.

`city.js` synchronizes the progress panel, scene controls, recipe labels,
origin text, and renderer state. `setJourney()` updates route colors, crop
colors, the crate at the landing/kitchen and the served meal. The rendered
crate locations are illustrative states, not a continuous logistics simulation.
Animated scene replay can reenact packing or transfer after the route advances.

Day/night changes actual lighting and emissive windows/lamps. Routes and
ambient motion can be toggled. Paused or reduced-motion operation shows an
action's final state immediately. There is no background animation loop while
paused, hidden, or in the About dialog; opening a scene suspends atlas motion.
Camera input still redraws paused views on demand.

## Resilience and privacy

Exploration and food-route progress live only in this tab's `sessionStorage`; there are no
accounts, servers or real robot connections. URL fragments such as `#garden`
open the corresponding scene. Rendering errors or unavailable WebGL leave the
directory, scene text, field notes and action feedback usable. Context loss
shows a message; restored contexts resume rendering. Without JavaScript,
the page links to the project reflection.

Three.js and geometry load locally. Existing optional Google Fonts may
request external resources; system font fallbacks work without them.
The Word proposal and historical Class Log are not rewritten by this upgrade.
The A2 tag preserves the original p5.js submission; the working branch is
the newer 3D iteration.

## Tests

Run `npm ci`, then `npm test`. Tests use installed Google Chrome and Python 3
for a local server; rendering uses SwiftShader in headless Chrome. The suite
covers local 3D loading, camera controls, night/routes, street stories, all
eleven scenes, keyboard/focus return, mobile layout, direct links, touch
gestures, state validation, complete food journeys, persistence, crop changes,
out-of-order access, blocked storage and the no-WebGL fallback.
Layout tests verify density falloff, road/scene/field clearances, deterministic
placement and a single connected street network.
Browser screenshots are written to ignored
`test-results/`. These checks do not replace testing on physical phones.
