# SERP-58: Angled shops map implementation plan

- **Ticket:** [SERP-58](https://app.plane.so/cwchanap/browse/SERP-58/)
- **Spec:** [2026-12-30-serp-58-angled-shops-map-design.md](../specs/2026-12-30-serp-58-angled-shops-map-design.md)
- **Delivery:** one draft PR on `main`.

## Ground rules

- No change to game rules, saves or `CityMapSnapshot`. The only new file in `src/lib/game/` is the scenery rule.
- No flat fallback and no switch. The flat map code is deleted in this PR.
- The industry map looks and behaves as before. Its existing tests pass without changes to what they expect.
- Shared map code does not import retail or industry types.
- No new art. If a picture looks wrong, file an [Art] ticket instead of fixing it here.

## Steps

`check`, `lint` and the unit tests pass at the end of every step. The E2E tests pass from step 6 on.

### 1. Before pictures and numbers

- [ ] Take "before" screenshots of the shops map at 1440×900 and 390×844: normal, a selected store, and placing a store.
- [ ] Measure the flat map's frame time with the method in "Speed" below, so that the PR can compare before and after.

### 2. Scenery rule

- [ ] Add `cityScenery.ts` with its two steps: lay out the city, then clear the way for stores and rivals.
- [ ] Add `CITY_SCENERY_ART` and `DISTRICT_GROUND_ART` to `gameArt.ts`, both complete records, as the spec's contract says. The old district sets stay until step 5.
- [ ] Unit tests:
  - The same city gives the same pieces. The starter city's number of pieces is fixed in a test and lies between 800 and 1,100.
  - No piece stands on a road, river, transit or locked tile, no two pieces share a tile, and all four tiles of a large piece are in one district.
  - Two retail cities get different skylines.
  - Each district only gets its own kinds of pieces, and suburbs get fewer houses per free tile than residential areas.
  - Opening a store on any valid site only removes pieces. The rest stay the same.
  - The fronts of stores and rivals are clear, for every valid site and every free tile of the starter city.
  - With the real picture files, no city building covers any part of a rival marker, for a rival on every free tile of the starter city. It uses the same marker size as the scene. This test fails with two clear rows, and it also guards against taller art later.

### 3. Shared map code

- [ ] Give `mapView.ts` scenery: drawn in one order with the other pictures, at its painted scale, never measured or picked, kept between snapshots, with its own fade and its own shadow layer.
- [ ] Make the map view's cancel callback optional.
- [ ] Move the placement preview, the teal outlines of existing buildings, the footprint that a click will use, and the activity ring out of `industryMapScene.ts` into a shared module. The industry map uses it from there.
- [ ] Unit tests: a click through scenery reaches the store behind it or the ground, the narrow tree keeps its painted size, fading rebuilds nothing and hides the city's shadows, and new store pictures leave the scenery and its shadows alone. `mapSceneMock.ts` learns to give each picture its own size.

### 4. Shops map cutover

- [ ] Rewrite `cityMapScene.ts` on the map view: ground by district and grouped by picture, roads and river with today's rotation rules, locked tint, stores, rival markers, activity, selection.
- [ ] Draw the placement state: faded city, half see-through stores with their teal outline, one diamond per tile in today's colours, the site outline on hover, and ground-only clicks.
- [ ] Set `render.maxTextures: 1` in `CityMap.svelte`, and check it in its spec.
- [ ] Publish `data-city-scenery-count` and `data-city-scenery-faded`. Remove `data-terrain-decoration-sprite-count`. Keep the other attribute names.
- [ ] Delete the flat camera, hover, picking, bobbing and drawing code, and the flat helpers in `mapCameraFrame.ts`.
- [ ] In the same step, so that the unit tests end green: rewrite `cityMapScene.spec.ts` on `mapSceneMock.ts`, without the camera, hover, picking and drag tests that `mapView.spec.ts` already has. Delete `cameraKeyboardPan.spec.ts`, which only covers the flat map, and trim `mapCameraFrame.spec.ts`.

### 5. Old art, code part (any machine)

- [ ] Move the background of `StoreDrawer.svelte` to `DISTRICT_GROUND_ART`, with no fallback. Its component test covers all eight `NeighborhoodId` values, and `gameArt.spec.ts` checks that each file exists.
- [ ] Remove the 17 entries and the old district sets from `gameArt.ts`, narrow `TerrainArtId`, and update `gameArt.spec.ts`. The files themselves stay for now, so `assets:check` and all suites pass.

### 6. E2E tests and notes

- [ ] Remove the flat branch from the click helper in `gameE2eHelpers.ts`.
- [ ] Update the E2E tests that assume a flat shops map: the map edges test in `game-frame.e2e.ts`, the 320×568 bottom-row test and the terrain counts in `retail-sim.e2e.ts`. Keep what they protect: every tile can be brought out from under the frame.
- [ ] Add the permanent tests below.
- [ ] Update `CLAUDE.md`: both maps are angled, how scenery works, which ground a district has, and the end of "Shops map: still flat", the tree and residential tile rules and the district tile sets.
- [ ] Put before and after screenshots and the speed numbers in the PR.

### 7. Old art, files (last commit, on a machine with write access)

- [ ] Ask the owner before using the saved DVC login.
- [ ] Delete the 17 files, update the pointer of the `terrain` folder, and push to Drive before the Git push.
- [ ] In the same commit, add the test that the `terrain` folder holds exactly the registered files.

## E2E acceptance criteria (MCP)

An agent runs all of these with Playwright or the browser MCP tools against the preview build, in Chromium only. None needs a person.

### Permanent tests

These become Playwright tests in a new `city-map.e2e.ts`, or in `game-frame.e2e.ts` where the frame matters.

**Picking**

- [ ] **Right tile everywhere:** at zooms 0.6, 1.2 and 2.2, a click on the centre of free tiles opens the card of that tile. The sample has the four map corners, the middle of each edge, and tiles behind buildings downtown.
- [ ] **Store downtown:** a store is opened in the middle of downtown. A click on its roof and a click on its front both open its drawer.
- [ ] **Empty pixels:** a click beside a store's roof, inside the picture's box but on no visible pixel, does not open the store.
- [ ] **Placing behind a store:** a store is placed on land that the picture of another store covers.

**Everything the map does today**

- [ ] At 1440×900 with the mouse, and at 390×844 with touch: drag, select a tile, select a store, place a store, and cancel a placement. Wheel zoom, WASD and Escape are checked at 1440×900.
- [ ] **Founding:** a new game's first store can be placed at both sizes.
- [ ] **Placing state:** the canvas says that the city is faded while a store is placed, and that it is not after building and after cancelling.
- [ ] **Opening a store:** the number of city pieces goes down after a store opens downtown, and is the same after saving and loading.
- [ ] **Camera:** after dragging far past each of the four sides, the middle of the free part of the canvas is still over the map. The first view centres on the first store.
- [ ] **Store drawer:** the background picture loads for the store downtown. The component test covers the other districts.
- [ ] **Industry map and saves:** the existing E2E tests for both pass.

### One-time checks for the PR

The agent runs these once and puts the results in the PR.

**Visual parity**

- [ ] Capture the shops map at 1440×900 and 390×844 and compare it with `angled-shops.jpg` and the mockup's Angled shops view: angle, store size and footing, ground per district, density of buildings and trees, shadows, slab and dark background. List every difference. Allowed differences: rival markers, the frame, the exact place of each piece, and the final art.
- [ ] Capture placing a store at both sizes and compare it with `angled-placing.jpg`: strength of the fade and land colours. Allowed difference: stores are half see-through.
- [ ] Capture a store and a rival in the middle of downtown. The whole marker and most of the store are visible. A test save may put the rival there.
- [ ] Capture the store drawer for a store downtown and one in a residential area.
- [ ] Load the same save twice. The two screenshots of the city are the same.
- [ ] At zooms 0.6, 0.83, 1.2, 1.37 and 2.2, a screenshot of the inside of the map shows no black triangles and no stripes between tiles.

**Speed**

- [ ] Drag the fully zoomed-out map at 390×844 with the processor slowed down 4 times. Record the time to prepare a frame, the number of draw calls and the frames per second, before and after.
- [ ] On a machine with a graphics card, the result is at least 30 frames per second. A cloud container has none, so there the PR gives the before and after numbers and says that this check is still open.
- [ ] If it is too slow, thin out the trees first and measure again. Packing the city pictures into one texture is the next step.

**Structure and suites**

- [ ] `cityMapScene.ts` has no projection maths, camera movement, hover or picking code of its own.
- [ ] The save format is unchanged: no change to `saveCodec.ts`, and a save made on `main` opens.
- [ ] No file refers to the 17 deleted pictures, and `bun run assets:check` passes after step 7.
- [ ] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and `bun run test:e2e` pass. CI skips draft PRs and doesn't run the E2E tests on PRs, so the agent runs them itself. This needs the game assets (`bun run assets:pull`).
