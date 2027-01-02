# SERP-48: Need bubbles on the map implementation plan

- **Ticket:** [SERP-48](https://app.plane.so/cwchanap/browse/SERP-48/)
- **Spec:** [2027-01-01-serp-48-map-need-bubbles-design.md](../specs/2027-01-01-serp-48-map-need-bubbles-design.md)
- **Delivery:** one draft PR on `main`. SERP-57 and SERP-58 are merged, so it can start now.

## Ground rules

- No change to alert rules, `alerts.ts`, `alertReadModel.ts`, the alert column, game rules or saves.
- Shared map code does not import alert, retail or industry types. `mapBubbles.ts` imports Phaser as a type only, and nothing from `$app`.
- No new art and no new text.

## Steps

`check`, `lint` and the unit tests pass at the end of every step. The E2E tests pass from step 5 on.

### 1. Before pictures

- [ ] Capture both maps at 1440×900 and 390×844 from saves that have a low product, a store without workers, a city without a warehouse and a building without a rail link. Keep the saves for the "after" pictures.

### 2. Needs from alerts

- [ ] Add the list of bubble pictures to `gameArt.ts`, and the pure `mapNeeds.ts`. It reads the alert read model: visible pictures, then hidden ones, every alert in each, first fit per store or building. Stock alerts keep the picture's product art. A table over every alert kind gives the other pictures, with null where there is no bubble.
- [ ] Unit tests: the picture for each of the six kinds; the most urgent alert wins when a store has several; alerts about money, events, managers and routes give no need; two stores that share one picture in the column each get a need; a need among the hidden pictures is found; every picture is in the list.

### 3. Snapshots

- [ ] Add `need` (kind, picture, tone) to the stores and buildings of the two snapshots.
- [ ] Derive the needs once in `+page.svelte`, from the alert read model that is there, and pass them through `MapSurfaceHost.svelte`. Before founding there are none.
- [ ] Pass `construction.isRailActive` the same way to the industry scene, next to `showTracks`.
- [ ] Unit and component tests: the need reaches the right store and building in the active city only, and goes away with the alert.

### 4. Bubble layer and scenes

- [ ] Add `mapBubbles.ts`, and let `mapView.ts` own it: one container per bubble, above all other layers, 44 screen pixels at every zoom, nearest on top, and first in picking and hover. It follows a zoom without a new snapshot, and goes away on shutdown.
- [ ] Use it in both scenes, with the spec's rule for when bubbles are hidden. Each scene adds the bubble pictures to those it loads, without doubles, and passes its own texture names. Skip the status dot exactly when that building's bubble is drawn, whatever its status.
- [ ] Publish `data-map-bubble-count` and `data-map-bubbles` from the map view, again on each zoom change. `data-industry-status-markers` lists only the dots that are drawn.
- [ ] Unit tests with `mapSceneMock.ts`: size at zooms 0.6, 1.2 and 2.2; a click on a card over another building or over land gives the card's own building; a click just beside it does not; the nearer of two overlapping cards wins, and covers the other's card and picture; hover over a card outlines its own building; after a wheel zoom without a new snapshot, the published center and the click area are right; no bubbles while placing, with Inspect land or Show tracks on, or in rail mode, also before a start is picked and when there is no path; the dot comes back when the bubble is hidden; a stalled building has a dot without a need and a bubble with one; no picture is loaded twice; shutdown leaves no bubble behind.

### 5. E2E tests and notes

- [ ] Fix the E2E tests whose click or dot now lies under a bubble. `readMarker` in `industry-map.e2e.ts` reads the top of a building from its bubble when there is no dot, with the distance exported by `mapBubbles.ts`. Other tests move to a free tile or use a game without that alert. Keep what each test protects.
- [ ] In the test for a click on a status marker in `industry-map.e2e.ts`, make the front warehouse stalled with 0 blocked days instead of blocked, so that it keeps a dot to click through. The plant behind it has no rail link, so it will have a rail bubble.
- [ ] Check with `bun run test:e2e -- --list` that Playwright can still load every test file, before the first full run.
- [ ] Add the permanent tests below.
- [ ] Update the map and alert notes in `CLAUDE.md`.
- [ ] Put before and after screenshots of both maps in the PR.

## E2E acceptance criteria (MCP)

An agent runs all of these with Playwright or the browser MCP tools against the preview build, in Chromium only. None needs a person.

### Permanent tests

In `city-map.e2e.ts` and `industry-map.e2e.ts`:

- [ ] **Low product:** a saved game with one low product shows one bubble with that product over that store. After the product is restocked, the count is 0.
- [ ] **Missing worker:** a second store without workers has the people picture. After the missing workers are hired and assigned, that bubble is gone.
- [ ] **Most urgent first:** a store with a low product and too few workers shows the product.
- [ ] **Warehouse, rail, dot:** a packaging plant that is stalled because its storage is full (seed 42, tile 28,10, after 11 production days) shows the warehouse picture and no status dot. With a warehouse at 30,12 but no track, the same plant shows the rail picture. Once they are linked, no bubble is left and the plant's dot is back. It is stalled all the time.
- [ ] **Same as the alert column:** for each of these games, the alert that the column lists for the store or building is the one that its bubble shows.
- [ ] **Click:** a click on a bubble opens the drawer of its store or building, also where the card covers another building or free land. Checked with the mouse at 1440×900 and with touch at 390×844, on both maps.
- [ ] **No alerts:** a game without store or building alerts has a count of 0 on both maps.
- [ ] **Hidden:** the count is 0 while a store or a building is placed, from the press on Build rail until rail building ends, and with Inspect land and Show tracks on. It is back to its old value after placing or rail building is cancelled and after each button is turned off. Completing the only missing rail link leaves 0.

### One-time checks for the PR

- [ ] **Visual parity:** capture both maps at 1440×900 and the shops map at 390×844, and compare them with `need-bubbles-shops.jpg`, `need-bubbles-industry.jpg` and `need-bubbles-phone.jpg`: size, border, tail, distance to the roof, and picture. List every difference. Allowed differences: which stores and buildings have a need, the alert column, and the exact place of city pieces.
- [ ] **Zoom:** capture a bubble at zooms 0.6, 1.2 and 2.2, and compare with `need-bubbles-zoom-and-kinds.jpg`. The picture can be recognized, and the card is 44 pixels wide in each.
- [ ] **Never hidden:** capture a store downtown with taller buildings around it, and two factories where one stands in front of the other. Each card is whole.
- [ ] **Map quality:** the captures show no black triangles in the ground. Record the draw calls of the zoomed-out shops map with and without bubbles.
- [ ] **Suites:** `bun run check`, `bun run lint`, `bun run test:unit -- --run` and `bun run test:e2e` pass. CI skips draft PRs and doesn't run the E2E tests on PRs, so the agent runs them itself. This needs the game assets (`bun run assets:pull`).
