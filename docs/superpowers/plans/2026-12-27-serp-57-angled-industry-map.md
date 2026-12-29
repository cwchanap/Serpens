# SERP-57: Angled industry map implementation plan

- **Ticket:** [SERP-57](https://app.plane.so/cwchanap/browse/SERP-57/)
- **Spec:** [2026-12-27-serp-57-angled-industry-map-design.md](../specs/2026-12-27-serp-57-angled-industry-map-design.md)
- **Delivery:** one draft PR on `main`.

## Ground rules

- No change to game logic in `src/lib/game/`, `cityMapScene.ts`, saves or the snapshot. The only new UI is the Show tracks button.
- No flat fallback and no switch. The old industry drawing code is deleted in this PR.
- Existing tests change only where they click on the map or check screen positions. Unit tests for code that moves to the shared module move with it.
- Shared code must not import industry types. Nothing is added only for the shops map.

## Steps

### 1. One click helper, on the flat maps

- [ ] Take "before" screenshots of the industry map at 1440×900 and 390×844: normal, a selected building, placing, and routing rail.
- [ ] Merge the two copies of `clickCanvasTile` (`retail-sim.e2e.ts`, `game-frame.e2e.ts`) in `gameE2eHelpers.ts`, and move `clickCanvasWorldPoint` there from `retail-sim.e2e.ts`.
- [ ] Teach them to drag the map until `elementFromPoint` returns the canvas at the point to click, also at 390×844. The E2E tests that click on a map pass with no app change.

### 2. Projection

- [ ] Add the pure `mapProjection.ts` with unit tests: both directions, footprint outline, draw order for 1×1 and 2×2 neighbours on every side, and keeping a point over the map.

### 3. Map view

- [ ] Add `mapView.ts`: the turned ground layer, the one-time picture measurement, standing pictures, picking, camera, hover, tap and cancel.
- [ ] Unit test in Node with masks passed in: picking (visible pixel, empty pixel, front over back, ground only, missing picture), picture size and footing, the camera rule after each kind of movement, the first view, drag against tap, and hover cleared when the pointer leaves the canvas.

### 4. Industry map cutover

- [ ] Draw ground, water, rail with its busy and full colours, locked tiles and the slab through the map view.
- [ ] Draw resources, buildings and shadows. Remove the bobbing, and leave out resources that a building covers.
- [ ] Draw the placement preview as one diamond per tile, with 2×2 outlines only for resource land and existing buildings.
- [ ] Move outlines, the rail preview, the activity ring with its material picture, and the status markers to the new shapes. Markers float above the top of the picture and keep their screen size.
- [ ] Use ground-only clicks and half see-through buildings while a placement preview is set.
- [ ] Work out the winning anchor of every tile once per preview, and outline that footprint on hover. Scene tests compare it with `resolveIndustryPlacementAnchorTileId` for all four cells of the water pump's only site, and for a tile that several valid anchors cover, building on the case in `placementPreview.spec.ts`.
- [ ] Move the jump to resource land to the map view, with the check that a site is really exposed. Unit tests cover a site that is exposed, one that is on the canvas but covered, one that is off screen, and a second snapshot for the same building.
- [ ] Set `render.maxTextures: 1` where `IndustryMap.svelte` creates the Phaser game, and check it in `IndustryMap.svelte.spec.ts`.
- [ ] Publish the projection name and the status marker positions on the canvas.
- [ ] Delete the scene's own camera, hover, picking and flat drawing code.

### 5. Show tracks

- [ ] Keep the on or off state in the map session. Turn it off when a placement or a route starts and when a game is loaded or restarted.
- [ ] Show the button in the plaque's slot of `ConstructionControls.svelte`, on the industry map only, with its text in English, Traditional Chinese and Japanese.
- [ ] Pass the state through `IndustryMap.svelte` to the scene: see-through buildings, ground-only clicks and tinted track.
- [ ] Component test: the button is hidden on the other maps and while placing or routing, and shows whether it is on.

### 6. Tests and notes

- [ ] Switch the click helper to `mapProjection.ts` for the industry map.
- [ ] Rewrite the status marker E2E test. It reads the marker's position from the canvas and works out the tile behind it with `mapProjection.ts`, instead of expecting the tile one row up.
- [ ] Update the rail production E2E test, which expects both factories on screen after zooming out to 0.6.
- [ ] Sort the unit tests on purpose, not by what happens to fail:
  - **Move to `mapView.spec.ts`:** pointer, drag, click slop, wheel, hover, camera fit, the jump to resource land, and the map limits. The limit tests now check the centre rule instead of `setBounds`.
  - **Delete:** the interaction zone, the bobbing, the merged preview rows, and the fixed count of graphics objects.
  - **Split:** `cameraKeyboardPan.spec.ts` keeps the shops map. The industry half moves to `mapView.spec.ts`, plus one test that the scene connects the keys.
- [ ] Add the permanent acceptance tests below.
- [ ] Update the map notes in `CLAUDE.md`: tile size for each map, how a test clicks a tile, and that shared map code lives in one module. Remove "mirror the change across both scenes" for the parts that are now shared, and note that the shops map joins in SERP-58.
- [ ] Put before and after screenshots in the PR.

## E2E acceptance criteria (MCP)

An agent runs all of these with Playwright or the browser MCP tools against the preview build, in Chromium only. None needs a person.

### Permanent tests

These become Playwright tests in `retail-sim.e2e.ts`, or in `game-frame.e2e.ts` where the frame or the phone size matters.

**Picking**

- [ ] **Right tile everywhere:** at zooms 0.6, 1.2 and 2.2, a click on the centre of free ground tiles opens the card of that tile. The sample includes the four map corners, the middle of each edge and the middle of the map.
- [ ] **Front and back:** with two buildings where one partly covers the other, a click on the shared area selects the front one, and a click on a visible part of the back one selects the back one.
- [ ] **Empty pixels:** a click beside a roof, inside the picture's box but on no visible pixel, selects the ground tile there.
- [ ] **Placing behind a building:** a building is placed on land that the picture of another building covers. Existing buildings are half see-through while placing and solid again afterwards.
- [ ] **Rail:** a route starts with a click on a factory and ends with a click on another factory's roof, and the rail is built.
- [ ] **Markers:** a click on a blocked building's status marker selects the building or tile behind the marker, and the marker has the same screen size at the smallest and largest zoom.

- [ ] **Hidden track:** in the seed 42 convenience game, with packaging plants at (26,6) and (29,6) and a direct rail between them, a normal click on tile (28,6) selects a plant. With Show tracks on, the same click opens the rail card for `seg:28,6`. The test upgrades the segment, then demolishes it, and both plants are still there. It runs with the mouse at 1440×900 and with touch at 390×844. After Show tracks is turned off, a roof click selects the plant again.

**Everything the map does today**

- [ ] At 1440×900 with the mouse, and at 390×844 with touch: drag, select a tile, select a building, place a building, route rail, and cancel a build. Wheel zoom, WASD, Escape and right-click are checked at 1440×900.
- [ ] **Camera:** after dragging far past each of the four sides, the tile in the middle of the part that the frame leaves free is still on the map. The first view centres on the first building, and on the middle of the map in an empty industry city.
- [ ] **Hover:** the outline goes away when the pointer moves from the map onto the frame. A unit test may cover this.
- [ ] **Resource land:** drag the map until the pump site lies behind the bottom bar, then start placing a water pump. After the camera settles and **before any helper drags the map**, `elementFromPoint` returns the canvas at the centre of at least one tile of the site. Then pan away and cause another snapshot while the pump is still armed: the camera stays where the player left it. Runs at both sizes.
- [ ] **Placing outline:** a click on tile (4,20) with the pump armed builds it at (3,19).
- [ ] **Shops map and saves:** the existing E2E tests for both pass.

### One-time checks for the PR

The agent runs these once and puts the results in the PR.

**Visual parity**

- [ ] Capture the industry map at 1440×900 and 390×844 in the normal state, and compare it with `angled-industry.jpg` and the mockup's Angled industry view: angle, building size and footing, ground, rail, shadows, slab and dark background. List every difference in the PR. Allowed differences: the need bubble, the frame, the city's own layout, and the art from SERP-55.
- [ ] Capture placing a building, routing rail, a selected building, and blocked and stalled markers at 1440×900. Check them against the ticket, because the mockup does not show them. The preview colours have the same strength on every tile.
- [ ] Capture Show tracks on, and with a segment's card open, at 1440×900 and 390×844. Compare them with the Show tracks mockup: button place and look, see-through buildings, tinted track, selected outline.
- [ ] At zooms 0.6, 0.83, 1.2, 1.37 and 2.2, a screenshot of the inside of the map has no pixel in the canvas background colour that belongs to a missing piece of ground, and no white stripes between tiles.

**Structure and suites**

- [ ] `cityMapScene.ts` has no change in the diff.
- [ ] `industryMapScene.ts` has no projection maths, camera movement, hover or picking code of its own.
- [ ] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and `bun run test:e2e` pass. CI skips draft PRs, so run them in the working container while the PR is a draft. This needs the game assets (`bun run assets:pull`).
