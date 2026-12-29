# SERP-57: Angled industry map and shared map view design

- **Ticket:** [SERP-57 - [Map] 1. Industry map at an angle, with one shared map view](https://app.plane.so/cwchanap/browse/SERP-57/)
- **Parent:** [SERP-54 - Turn both maps to an angled 2.5D view](https://app.plane.so/cwchanap/browse/SERP-54/)
- **Mockups:** `angled-industry.jpg`, attached to the ticket, and [serpens-2-5d-mockup.html](https://drive.google.com/file/d/1L5L2Oq_eVJpJ8vncUBjt8mtI_h-lVeqK/view) (Angled view, Industry map). Where the ticket and the mockup differ, the ticket wins.
- **Show tracks mockup:** [serp-57-show-tracks-mockup.html](https://drive.google.com/file/d/1S45Qhix23iMrtaTjlZLkdIDh5Btj1lyQ/view), with `show-tracks-desktop-segment-open.jpg` and `show-tracks-phone.jpg` attached to the ticket.
- **Plan:** [2026-12-27-serp-57-angled-industry-map.md](../plans/2026-12-27-serp-57-angled-industry-map.md)

## Goal

The industry map is drawn at an angle with buildings that stand up. The code that does it lives in one shared module that the shops map (SERP-58) can use as it is. The ticket needs no new art.

## Scope

In scope:

- One shared map view in `src/lib/phaser/`: projection, draw order, picking and camera.
- The industry map draws everything through it: ground, water, rail, resources, buildings, status markers, hover, selection, activity, both build previews, and the jump to resource land.
- The industry map's flat drawing, camera, hover and picking code is deleted.
- A **Show tracks** button on the industry map, so that track behind buildings can still be upgraded and demolished. The plan review added this. It is the only new control.
- One E2E click helper that works on the angled industry map and the still flat shops map.
- The map notes in `CLAUDE.md`.

Not in scope:

- The shops map. `cityMapScene.ts` is not touched, so its copies of the camera and hover code stay until SERP-58.
- Any change to the grid, footprints, placement rules, saves or `IndustryMapSnapshot`.
- A flat and angled switch, camera rotation, pinch zoom, hills, need bubbles, new art.
- Options that only the shops map needs, such as scenery that can't be clicked. SERP-58 adds them.

## Starting point

- **SERP-37 is on `main`** (#87, #88, #89). It keeps the map edges clear of the game frame and counts each Escape press once in both flat scenes. The map view takes over both for the industry map. The leftover clean-up in #81 is not needed.
- **SERP-55 is not a blocker.** Its cleaned pictures (PR #92, on `main`) keep the same paths. The drawing rules below work with the old and the new files.

## Architecture

| Part | Responsibility | Knows about |
| --- | --- | --- |
| `mapProjection.ts`, pure | Tile to map point and back, footprint outline, draw order, keeping a point over the map | Numbers only. No Phaser, so unit tests and E2E tests can import it |
| `mapView.ts`, a class the scene owns | Turned ground layer, standing pictures, picking, camera (drag, wheel, keys, resize, first view, jump), hover, tap and cancel events | Phaser and the projection. No industry types |
| `industryMapScene.ts` | What to draw for a snapshot: art, tints, preview colours, status markers, activity | The snapshot and the map view |

The scene **owns** a map view and does not inherit from one. That keeps the shared part small, and SERP-58 can adopt it without a common base class. The shops map creates its own Phaser game and is not affected.

Outside the Phaser code, two things change:

- `IndustryMap.svelte` sets `render.maxTextures: 1`, which Phaser only reads when the game is created, and gets one new prop that says whether Show tracks is on.
- The map session keeps that on or off state, and `ConstructionControls.svelte` shows the button. The game controller, the saves and the snapshot don't change.

### Projection

- One tile is a 64×32 diamond in map pixels. Tile x runs to the lower right and tile y to the lower left.
- The top corner of tile 0,0 is the map origin, so the left half of the map has negative x. Nothing may assume that the map starts at 0.
- Zoom limits stay at 0.6 to 2.2, because a tile covers the same area as today.

### Ground

- Ground, water and rail pictures sit in one layer that is squashed to half height, and each picture is turned 45° inside it. Rail keeps its current rotation table on top of that.
- Every ground picture is drawn without its outer 2 pixels. It uses a smaller frame of the same file, scaled up to fill the tile. Phaser's crop would only hide the edge and leave a gap.
- Locked edge tiles keep their dark tint. The thin line around every tile goes away, as in the mockup.
- A slab edge is drawn along the two front sides of the map.

### Standing pictures

The files have empty margins of different sizes, so one rule places them all:

- When the scene starts, the map view measures each picture once and keeps its size, the bounds of its visible part and a mask of its visible pixels. Hover and clicks only read this stored result, never the picture.
- The visible part is scaled to 0.98 of the footprint's width, keeping its proportions: 125 map pixels for a building and 63 for a resource. Its lowest edge sits on the footprint's front corner.
- The same measurement gives the top of the picture for the status marker.
- The measuring step is passed in, so Node unit tests can give their own masks without a browser canvas.
- When a picture is missing, nothing is drawn for it, as today. Its footprint then stands in for picking and for the marker height.

There is no height limit. Of the 36 pictures before SERP-55, 35 were at most about as tall as they are wide.

Draw order follows the centre of the footprint, from back to front. This is correct for the 1×1 and 2×2 footprints that the game has. A resource under a building is not drawn. Each building gets one soft shadow on the ground, and the bobbing is removed.

From bottom to top: ground, rail, placement preview, shadows, standing pictures, rail preview, then outlines, activity and status markers.

### Build previews

- **Placing:** each tile gets one diamond, so see-through colours never stack. It has the valid colour when any valid 2×2 anchor covers it, and otherwise the invalid colour. This matches the click, which already moves to the valid anchor that covers the tile.
- **Resource land:** the few valid anchors keep their brighter colour and also get a 2×2 outline.
- **Hover while placing** outlines the 2×2 footprint that the click will use. For each new preview, the industry scene works out the anchor of every tile once, with the same order as `resolveIndustryPlacementAnchorTileId`: the tile itself when it is a valid anchor, then the first valid anchor in preview order that covers it, then the tile itself. For example, the only pump site in the starter city is (3,19), so pointing at (4,20) outlines (3,19) to (4,20). The map view only gets the footprint to draw. The click still reports the ground tile under the pointer, and the existing resolver decides.
- **Existing buildings** keep their teal outline while placing, now as a diamond, because the half see-through picture alone does not show where the footprint ends.
- **Rail** keeps one smaller diamond per cell. The path lies above the standing pictures, because a building can hide all of it.

### Picking

| State | A click or hover means |
| --- | --- |
| Normal | The front-most building or resource with a visible pixel under the pointer, otherwise the ground tile |
| Routing rail | The front-most building with a visible pixel under the pointer, otherwise the ground tile. Resources are drawn half see-through |
| `placementPreview` is set | A resource that the building needs, if it has a visible pixel under the pointer, otherwise the ground tile. Existing buildings and the other resources are drawn half see-through |
| Show tracks is on | Always the ground tile. Buildings and resources are drawn half see-through |

One rule covers all four rows: a solid picture takes the click, and a see-through one lets it pass.

- A building is reported as its own anchor tile through the existing `tileSelected` event. Selection and rail routing already accept any tile of a footprint.
- A resource picture stands for its own tile. About half of it rises in front of the tiles behind, so without this rule a click on the top of the spring would be refused while placing a pump.
- Outlines, status markers and activity never take clicks.
- Pointer events come from the scene's input, not from a rectangular zone. Roofs that rise above the map's back edge stay clickable, and dragging or cancelling also works from the dark area. The hover outline is cleared when the pointer leaves the canvas, including when it moves onto the frame or a drawer.

### Show tracks

Buildings can hide a whole rail segment. With packaging plants at (26,6) and (29,6), the one-cell segment at (28,6) is fully behind the front plant, so a normal click can't open its card.

- **Show tracks** is an on and off button, off at first. While it is on, buildings and resources are half see-through, every rail cell gets a light tint, and a click means the ground tile. Clicking a track opens today's rail card with its upgrade and demolish buttons. The tint is needed because track has little contrast with the industrial ground.
- It stays on until the player turns it off, so several segments can be checked in a row. Time keeps running, and Escape does nothing here, because it is a way of looking and not a build step.
- The button sits in the slot of the placement plaque and is only shown on the industry map while nothing is being placed or routed, and while the challenge objectives are closed, because the open list can reach down to that slot. Starting a placement or a route, or loading or restarting a game, turns it off. Routing therefore keeps its roof clicks.
- It stays usable when building rail is blocked, because looking at a segment is always allowed. The card already disables what isn't allowed.
- It is a normal button with a text label and the existing rail icon, so it works the same with mouse, touch and keyboard. The label is added in all three languages.

### Camera

- The limit is a rule about the centre: the middle of the part of the canvas that the game frame leaves free, converted to a tile position, is kept inside the map. So any tile can be moved out from under the frame, also while the guidance card is open. The covered edges come from `getFrameMargin`, as on the shops map. Phaser's rectangular camera limits don't fit a diamond and are not used. The rule applies after every drag, wheel, key pan, resize and jump.
- The first view puts the first building in the middle of that free part, or the middle of the map when there is no building. Its zoom follows the canvas width: 1.2 at 1440 px and 0.75 at 390 px, which gives about the mockup's building size.
- A user's own pan and zoom are kept, also when the guidance card opens or closes, and a city change frames the map again, as today.
- The jump to resource land still happens at most once per armed building, and only when the player can't see any valid land. Seeing it now means that the centre of at least one tile of a valid site is on the canvas **and** not covered by the frame. The camera rectangle alone is not enough, because the frame floats over the map.
- The map view asks the browser which element is on top at that point. It does this once, on the first frame drawn after the preview arrives, when the build tray has closed and the plaque is shown. The check is passed in, like the measuring step, so the projection stays pure and Node tests can give their own answer. The jump puts the site in the middle of the free part.

### Canvas attributes and tests

- The canvas keeps its existing attribute names. The view attributes now report the real camera rectangle, which can be negative or reach past the map.
- `data-map-projection="isometric"` marks the industry canvas. The shared click helper reads it, uses `mapProjection.ts` for the angled map, and keeps the flat formula for the shops map. SERP-58 removes the flat branch.
- At 1440 px the whole angled map no longer fits at the smallest zoom, so zooming out is not enough to reach every tile. The helper also drags until the browser reports the canvas as the top element at that point, so it never clicks the frame.
- The canvas also lists the map position of each status marker. The marker's height comes from the measured picture, so a test can't work it out from the tile alone.

## Tried before writing this

A throwaway page with Phaser 4.1.0, today's art, 2,688 ground tiles and 75 buildings, in headless Chromium without a graphics card:

- The turned ground layer, the placement rule and the draw order gave the look of the mockup.
- Five sample points at each of the zooms 0.6, 1.2 and 2.2 returned the right tile.
- **Black triangles appeared in the ground** at zooms such as 0.83, 1.2 and 1.9. Limiting Phaser to one texture per draw batch (`render.maxTextures: 1`) removed them at every zoom tried. Preparing a frame went from about 1 ms to 2 ms. The industry map uses this setting.

Not known: whether a real graphics card shows the triangles too. The setting is harmless there. SERP-58 draws far more standing pictures, so it should measure this setting again.

## Trade-offs

- **Measuring pictures at run time** instead of trimming the files: a few milliseconds at start, but no art rule that a new picture could break.
- **Pixel picking** instead of a box around each building: a little more code, but the ticket asks that any visible part of a building selects it, and that the building behind it stays selectable.
- **Outlines stay above buildings**, as today, so a selected building behind another one can still be found.
- **Rail routing can't put a waypoint on land hidden behind a building.** The ticket accepts this, because routes start and end on buildings.
- **A button for hidden track** instead of making track win over roofs: normal clicks stay simple, at the cost of one more control on the industry map.
