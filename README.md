# Common Ground

An interactive 3D atlas of an imagined region in 2040, shared by people and robots.

**MEDIART 213 · Week 2 & 3 A2: Future Telling**

## View the current 3D atlas

Run `python3 -m http.server 8215` in this folder and open http://localhost:8215 in a modern browser. No build step or npm installation is needed to view it. The Three.js ES modules require a local server (not a double-clicked `file://` page).

The default view has a small bottom dock: **Places** locates districts and landmarks; **Routes** asks for a crop, then plays the field-to-breakfast journey automatically. Pause or exit at any point. The camera follows the crate by road, boat and porter cart before entering the kitchen. Outside the tour you can enter buildings or follow the river launch yourself. The controls below describe the earlier full interface at http://localhost:8215/?interface=full.

The landscape fills the screen. Drag to wander, right-drag or Shift-drag to orbit, scroll to zoom, and select one of eleven places. The rotate buttons also change the viewpoint. Use the region buttons to visit the city, farmland, village, suburbs, industry and waterfront. Switch to night to see the lights.

The ground spans 41 × 26 world units. Towers taper into mid-rise blocks, terraces, garden homes and rural clusters. Shared streets connect the city to farms, the village, suburban lanes and repair works. Courier drones circle the city streets; in the western fields a fertilizer drone works the beds and a combine cuts grain in looping passes.

## Follow the food

Choose **Follow the food → Start at the farm**:

1. **Edge Farm:** choose tomatoes or leafy greens, then pack and send a crate.
2. **Riverside Exchange:** check its origin and destination, then send it to the Common Table.
3. **Common Table:** choose toast or a warm bowl using the delivered vegetables, then serve breakfast.

The same crop and delivery state appear across the scenes and on the atlas. Crates, crop color, served food and route highlights respond to progress. Choosing a different crop resets the delivery; changing the recipe only requires serving again. Progress is remembered for the browser tab, and **Start over** begins a fresh route. The route is optional: every scene can be read independently, and kitchen actions without a delivery are clearly labeled pantry previews.

The village, suburban stop and repair works each have their own human–robot activity. These are illustrative fictional scenes, not agricultural or industrial simulations.

Longer stories are tucked under **Field notes**; **Places** opens the location directory. Touch gestures, keyboard controls, and a motion toggle are also available.

Landmark markers stay out of the overview. At 180% zoom, small unnumbered dots appear; hover or focus a dot to reveal its name. You can select the miniature directly or use **Places** at any zoom.

Zoom closer to discover **12 little street stories**: a canal café, repair stall, rooftop harvest, drying laundry, book exchange, chess game, market, musician, parcel dock, bus stop, rain garden, and bakery. Select a ✦, or use **Places → Find a little story**. Planting, street furniture and solar roofs reward a closer look; zoom reaches 550%.

Keyboard: focus the atlas and use arrows to pan, Q/E to orbit, +/− to zoom, Home to reset. Scenes support Q/E, +/− and Home. Motion can be paused; reduced-motion settings are respected. If WebGL is unavailable, use **Places** to read every scene and complete the food journey with text controls.

## Assignment versions

- [Week 1 — Future Vision](https://github.com/TCXM/MEDIART-213/tree/week-1-future-vision)
- [Week 2 & 3 A2 — Future Telling: Common Ground (current)](https://github.com/TCXM/MEDIART-213/tree/week-2-3-a2-future-telling)

The A2 tag preserves the original p5.js submission. The working branch now contains the Three.js upgrade; earlier drafts remain in Git history.

Built with HTML, CSS, and locally bundled Three.js 0.180.0. Original procedural low-poly models and coding assistance; imagined scenarios, not predictions or robot simulations. Google Fonts is optional; system fonts work offline.

The opening guide introduces the atlas. Click a building to inspect it, or use
**Places** to go straight into a scene. The speaker button enables scene-specific
arrangements, spatial ambience and sounds timed to the action.
[Recording credits](assets/audio/SOURCES.md).

[Design reflection](reflection.md) · [Implementation](docs/implementation.md) · [Assignment scope](docs/requirements.md) · [Three.js license](assets/vendor/three.LICENSE.txt)

## Browser checks

With Google Chrome and Python 3 installed, run `npm ci` followed by `npm test`.
