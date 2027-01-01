# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`AGENTS.md` is a symlink to this file — keep them in sync by editing `CLAUDE.md` only.

## Project Configuration

- **Language**: TypeScript
- **Package Manager**: bun
- **Stack**: SvelteKit (Svelte 5, runes mode forced) + Vite + Tailwind v4 + Phaser 4 + Tauri 2
- **Adapter**: `@sveltejs/adapter-static` with SPA fallback (`index.html`); the app is a single-page client build that doubles as the Tauri frontend.

## Commands

Run via `bun run <script>` (or `npm run` — both work):

- `dev` — Vite dev server (port 5544). Needs the game assets, see "Game assets (DVC)".
- `build` / `preview` — production build / preview server (port 4173, used by Playwright).
- `check` — `svelte-kit sync && svelte-check` for type/diagnostics.
- `lint` — `prettier --check . && eslint .`. `format` writes Prettier fixes.
- `test:unit` — Vitest. Two projects are configured in `vite.config.ts`:
  - `client` — browser project (Playwright/Chromium headless), matches `src/**/*.svelte.{test,spec}.{js,ts}`.
  - `server` — node, matches the rest of `src/**/*.{test,spec}.{js,ts}`.
  - Run a single file: `bun run test:unit -- src/lib/game/city.spec.ts --run`. Filter by name with `-t "<pattern>"`. `--project client` / `--project server` restricts to one environment.
  - `test:coverage` — Vitest one-shot run with v8 coverage.
- `test:e2e` — Playwright (`testMatch: **/*.e2e.{ts,js}`). It builds + previews the app first; expect a slow first run. Single test: `bun run test:e2e -- src/routes/retail-sim.e2e.ts -g "<name>"`.
- `test` — runs unit (`--run`) then e2e.
- `tauri:dev` / `tauri:build` — desktop app via `src-tauri/`. Tauri's `beforeDevCommand` invokes `bun run dev`.

`vite.config.ts` enforces `expect: { requireAssertions: true }` — every Vitest test must contain an `expect`.

## Game assets (DVC)

Everything under `static/assets/game/` is stored in a private Google Drive folder through DVC, not in Git. Git keeps one `.dvc` pointer per folder (`audio`, `city`, `events`, `industry`, `products`, `rail`, `shops`, `staff`, `terrain`, `ui`, `world`). UI fonts and app icons stay in Git.

- **Get the files**: `bun run assets:pull`, after a clone and after any Git pull or branch switch that changes a `.dvc` file. It needs Python 3.12, installs the pinned DVC into `.venv-dvc`, and runs `dvc pull`.
- **Sign in once.** Credentials go in `.dvc/config.local` or the environment and are never committed.
  - To pull and push as yourself: set `gdrive_client_id` and `gdrive_client_secret` of your own Google OAuth client with `.venv-dvc/bin/dvc remote modify --local gdrive_storage <option> <value>`. The first pull opens a browser.
  - To only pull (CI, cloud agents): put the Viewer service account's JSON key in `GDRIVE_CREDENTIALS_DATA`. The script then pulls through the `gdrive_readonly` remote, which leaves your own sign-in settings alone. Unset the variable before you push art as yourself.
- **Change art or audio**: edit the files, `.venv-dvc/bin/dvc add static/assets/game/<folder>`, `.venv-dvc/bin/dvc push -j 4`, then commit the pointer. A new folder works the same way. Push to DVC before you push to Git, or CI cannot find the files.
- `bun run assets:check` compares the files with the pointers without DVC or network access. `build` stops on any mismatch. The pre-commit hook compares with the staged pointers and stops on edited, stale or untracked folders, so edited art is not left out of a commit, but allows missing ones. `dev` stops only when a folder is missing.
- CI restores the files with `.github/actions/restore-assets`, from the Actions cache or from Drive with the `GDRIVE_CREDENTIALS_DATA` repository secret.

## Architecture

### Game = pure logic in `src/lib/game/` + Svelte UI in `src/routes/+page.svelte` + Phaser map renderer

The retail-simulation game is a deterministic, seed-driven state machine. The single source of truth is a `GameState` object (see `src/lib/game/types.ts`); every interaction is a pure transition that returns a new `GameState`.

Key modules in `src/lib/game/`:

- `types.ts` — domain types (`GameState`, `City`, `Store`, `CompanyPolicy`, archetypes, terrain, industry types, etc.). There is no `MAX_STORES` constant: the store limit is the persisted `GameState.storeCap`, which starts at `STARTER_STORE_CAP` (3) and grows through incremental world-milestone bonuses (`refreshWorldProgress` in `world.ts`), per-city `storeCapBonus` from each `openWorldCity` city opening, plus one slot per claimed progression tier (`claimEarnedTiers` in `progression.ts`).
- `rng.ts` — seeded RNG; `state.rngState` is advanced through transitions to keep simulations reproducible from a `seed`.
- `city.ts` — city/tile generation and placement validation (`generateCity`, `getTileById`, `getTilePlacementBlockReason`). `getNeighborhood` lays out districts geographically by tile position (`downtown`, `campus`, `mall`, `residential`, `suburb`, `parkEdge`, `transit`); each `NeighborhoodId` has a `NEIGHBORHOOD_PROFILES` entry that seeds per-tile `demand`/`rent`/`footTraffic`/`customerFit` (jittered by the seeded RNG), and `rent` is what drives a tile's land/setup cost. `getTilesByNeighborhood` filters tiles by district.
- `archetypes.ts` — store archetype definitions and tuning knobs.
- `placement.ts` — opening forecast and store-creation transitions (`forecastOpening`, `getRecommendedArchetypes`, `createFoundingGameAtTile`, `openStoreAtTile`).
- `placementPreview.ts` — drives the **building-first** UX: builds `RetailBuildMenuOption[]` / industry equivalents with valid/invalid tile sets, setup-cost and revenue ranges, and disabled reasons. The map highlights valid tiles before the user clicks. This is the active placement workflow — prefer it over calling `forecastOpening` directly from UI code.
- `simulateDay.ts` — daily tick: applies policy, generates events, produces a `DailyReport`, advances RNG/day.
- `events.ts` / `reports.ts` — event sampling and report aggregation (`summarizeReports`).
- `financeMetrics.ts` / `reportDetails.ts` — read models behind the Money drawer (`src/lib/components/game/money/`): loan coins, loan action quotes, cash-flow bars and every Details section. `quoteLoanAction` runs the real `finance.ts` transition, so a review cannot disagree with what confirming does; keep figures here, not in the components.
- `state.ts` — policy and decision transitions (`DEFAULT_POLICY`, `updatePolicy`, `resolveDecision`), plus store **land/setup cost** via `getExpansionSetupCost`: it scales with the tile's district `rent` and adds a per-terrain `TERRAIN_SETUP_COST_PREMIUM` (commercial > residential), so district choice drives both opening cost and projected daily rent.
- `staffing.ts` — staff requirements per archetype, hiring candidate market (refreshed every 7 days), and hiring/firing transitions.
- `stock.ts` — store product catalog, warehouse imports (7-day cycle), daily product sales resolution, and `StoreProductStatus` (`Out of stock` / `Needs import` / `Healthy`).
- `industry.ts`, `industryPlacement.ts`, `industryProduction.ts` — parallel industry simulation: deterministic district-based `IndustryCity`, raw resources (farmland/forest/mine anchors), `MaterialDefinition` + `ProductionRecipe`, industrial building placement, and daily production chain that feeds warehouses consumed by `stock.ts`. Building types carry a `tier` (1–3) used only for build-menu grouping and chain badges — Tier 1 chains (bottled water, produce, pantry) are the 2–3 building onboarding chains.
- `mapRender.ts` / `industryMapRender.ts` — convert `GameState` / `IndustryCity` into `CityMapSnapshot` / `IndustryMapSnapshot` for the renderers. Tests live as `*.spec.ts` next to each module.
- `cityScenery.ts` — pure, deterministic city scenery for the shops map: `layoutCityScenery` places buildings and trees by district from the city id and tile positions alone (hash-based, never the game RNG), and `clearCityScenery` removes pieces on and in front of stores and rivals. Built in the scene from the snapshot, never saved or part of `CityMapSnapshot`.
- `stockOutlook.ts` — the next seven days of one product's shelf (days left, next delivery, empty or spoiled days) for the store drawer and shelf. It ages lots with `applyProductInventoryAging`; without sales reports future days are `unknown`. `spoilsBeforeRefill` is the expiry half of the shared "At risk" rule in `stockRecovery.ts`, so alerts, the Stores list, the drawer and the shelf agree.
- `unitMargin.ts` — what one unit earns today after the pricing rule, markdown and store level, for the shelf.
- `leveling.ts` — store/industrial-building leveling model: revenue/throughput/upgrade-cost curves, milestone levels (4, 7, 10) that gate product categories and staff-capacity bonuses. **Read the file header before touching balance**: milestone levels are deliberately excluded from the revenue multiplier, and upgrade cost uses the _pre-upgrade_ level — naive formulas silently change game balance.
- `world.ts` — multi-city world progression: `WorldProgress` / `WorldCityState`, the starter cities (`harbor-city`, `industry-city`), and milestone-gated unlock logic for opening additional cities.
- `companyBookValue.ts` — pure company book-value proxy (estimated owned assets minus debt) recomputed from immutable location and catalog data via `getCompanyBookValue`: an estimate, not a historical receipt ledger. Feeds the TopStrip goal progress, Goals modal summary and the peak-book-value metrics used by scenarios and the progression ladder.
- `progression.ts` — authored five-step progression ladder (design §2): pure tier catalog `PROGRESSION_TIERS` with monotone metric goals and a uniform per-tier reward, read-only `evaluateProgression` view (plus `evaluateCurrentTier` for always-mounted readers), and `claimEarnedTiers` append-only receipt transition (+1 store slot and +$25,000 credit underwriting base/hard bound per claim). Drives the TopStrip goal counters, completed-goals trophy and the Goals modal progression view; no background timers.
- `productChainGraph.ts` — warehouse-flow graph (material → recipe → warehouse nodes with `ProductChainHealth`) linking industry output to retail demand, plus the shared metric/health helpers used by both graph builders.
- `productChainTree.ts` — tree-per-product chain view builder: duplicates shared sub-chains per branch (path-suffixed node ids) for a crossing-free layout; also owns `buildStoreCategoryChainSummaries`. `productChainGraph.ts` retains the warehouse-flow graph and the shared metric/health helpers.

The game route (`src/routes/+page.svelte`, ~1200 lines) is a composition root, not a state owner. `src/routes/gameRouteController.ts` is the single authority for domain transitions, scenario commands/CAS, persistence (autosave plus manual save/scenario repositories) and state publication; the page subscribes through its synchronous `onStateChange` callback and never mutates games directly. Per-route feature owners, created once during page initialization, own the temporary UI workflows:

- `managementUi.svelte.ts` (+ `ManagementPanelHost.svelte`) — one owner for the open destination and tab of Stores, Staff, Supply, Money, Goals and Events (`activeDestination`/`activeTab`) plus the panel-scoped focus atoms. Goals resolves to Money/Details before founding or in a scenario; `isEntryActive`/`isAdvisorTabActive` drive the shell and the Supply advisor tab; expensive projections (`financeMetrics`, `logisticsView`) are computed only while their tab is active.
- `supplyPlannerUi.svelte.ts` — Supply Advisor owner as an ordinary Supply tab: no own open flag (`isOpen` derives from `isAdvisorTabActive()`), durable category/horizon context and lazy plan/handoff actions; opening it calls the page's open helper.
- `constructionUi.svelte.ts` with `placementSession`/`railBuildSession`/`purchaseReviewSession` (+ `ConstructionControls.svelte`) — build tray open state, armed retail/industry placement and rail route build; invokes page callbacks (`onMenuOpen`, `onStartPlacement`) so starting placement/tray opens route through the page's close-other helper. Its placement plaque is positioned from `--frame-*` tokens.
- `mapSession.svelte.ts` (+ `MapSurfaceHost.svelte`, `MapInspectorHost.svelte`) and `retailInspection.svelte.ts` — active/visited map views, the four selection ids, active cities, the Show tracks / Inspect land toggles (reset on placement, load and restart), world read models and the store drawer with its open product shelf; reports selections via optional `onSelection(kind)` and view switches via `onViewChanged(view)` so the root can close competing surfaces (map switching closes store detail). `MapInspectorHost` renders every selection in the wide drawer of `GameDock` (`StoreDrawer` with its `ProductShelf` pane, `TileInspector`, `IndustryTileInspector`, `RailSegmentInspector`, `LogisticsRouteInspector`, `WorldCityDetails`); `WorldCityDetails` is the extracted world-city inspector body and `WorldMap` keeps nodes/routes/markers only.
- `saveUi.svelte.ts` (+ `SavePanelHost`), `scenarioUi.svelte.ts` (+ `ScenarioCatalogHost`, `ScenarioResultsHost`, `ScenarioProgressHost`), `routeAudio.svelte.ts`, `routeLocale.svelte.ts`, `simulationClock.svelte.ts`.
- Page-local modal flags: `isGameMenuOpen` (menu modal) and `isCheatSheetOpen` (shortcut help). Saves, challenge catalog/results, and `FinancePurchaseReviewHost` (finance review modal with its own capture-phase Escape ownership) are page-mounted.

Owners receive live getter inputs (never setup-time snapshots) and narrow `Pick<GameRouteController, …>` command ports, always invoked as `commands.method(...)` to preserve binding; they never run domain transitions, duplicate autosave, or hold global stores/context. The root keeps the controller projections, scenario identity comparison with the three ordered reset protocols (`resetTransientViewState`, `resetViewStateAfterLoad`, `closePlannerOverlays`), alert/guidance orchestration, the read-only `OverlaySnapshot` from `routeOverlays.ts`, and screen composition. Map snapshots are derived inside the hosts from the live game (or the page's single `createRoutePreviewGame()` fallback) and passed to `<CityMap>`.

Stores and stock live in one drawer: `StoreDrawer.svelte` (figures, product cards, team, rules, upgrade) with `ProductShelf.svelte` as its second pane (`GameDock`'s `pane`, which replaces the drawer content on narrow windows). `StoresList.svelte` is the Stores destination. The five policies appear only as `RuleButtons.svelte`, at the company, city and store level; both hosts write them through `createRuleSetter` in `src/routes/policyRules.ts`. Less-used figures go in the closed details views, so the open drawer and shelf stay at 60 words or fewer (checked in `retail-sim.e2e.ts`).

### Frame, shells and navigation (`HPA-778`)

- `src/lib/game/navigation.ts` — one pure destination/tab/shortcut table (`GAME_DESTINATIONS`, `GAME_DESTINATION_TABLE`, `GAME_DESTINATION_SHORTCUTS`, `resolveDestinationEntry`, `resolveDestinationShortcut`). Destinations: build (tray, `B`), stores (drawer, `stores`, `T`/`P`; company rules sit at the bottom of the stores list), staff (drawer, `staff`, `H`), supply (tray, `chains`/`routes`/`advisor`, `G`/`L`), money (drawer, `ledger`/`details`, `R`/`F`), goals (modal, `O`), events (modal, `C`), menu (modal, Escape fallback). Goals opens Money details before founding or in a challenge. Alerts, guidance, shortcuts, labels and hosts all read this table.
- `src/lib/game/alerts.ts` / `alertReadModel.ts` — `collectGameAlerts` keeps its collection order; `GameAlert` has no panel id. Exhaustive `ALERT_KIND_TABLE` beside `GameAlertKind` gives each kind its urgency, tone, destination lead, preferred fix and bar badge (adding a kind without a row fails type check), consumed by `alertNavigation.ts`, `mapNavigationRoute.ts` and `AlertColumn`/`BottomBar`. `buildAlertReadModel` turns alerts into pictures (subject art, count or days left, targets, badge, max five pictures then `+N` hidden pictures, grouped stock count per picture, separate effects picture while any modifier runs). `routeGuidance.ts` points handoffs at the new destinations/tabs and preserves live alert targets.
- Frame parts are mounted on all three maps by the page: `TopStrip.svelte` (medallion map switch / phone medallion popover, city title, current tier goal counters from `evaluateCurrentTier` or completed-goals trophy, cash with last report's net change, gear menu button), `BottomBar.svelte` (Build, industry-only rail toggle, Stores/Staff/Supply/Money with read-model badges, disabled reason and save-read retry above the bar; Build disabled on the world map), `AlertColumn.svelte` and `TimeControls.svelte` (play/pause, speed, day, delivery dots from `getNextReplenishmentCheckDay`). Frame parts expose `data-frame-part` (`top-strip`, `alert-column`, `time-controls`, `bottom-bar`) for tests.
- `GameDock.svelte` renders a right drawer (normal width `--frame-drawer-width` 392px or wide capped at `min(60vw, 60rem)`) or a tray above the bottom bar. On phones both clear the measured save-read Retry row. `GameModal.svelte` holds the centered modal with `focusTrap`. Both components set `container: shell / inline-size` for moved panel breakpoints, labelled close buttons, and `data-shell`/`data-variant`. Drawers and trays are non-modal dialogs: focus in on open, return on close, never inert or trap the page; on phones ≤600px drawers rise as bottom sheets above the frame controls.
- `HudIcon.svelte` is the one name-to-art component: names registered in `UI_ICON_ART` (`gameArt.ts`, typed partial map over `UI_ICON_NAMES`) render their image, other names render the line icon. Panel bodies keep their own product/building/staff art.
- Deleted at cutover: `TopBar`, `ControlDesk`, `RouteHeader`, `ManagementPanelId` (and old panel-id aliases/layout flags) and `SupplyAdvisorHost`. The menu modal (`GameMenu`) keeps map view, language, Events, shortcut help, challenge actions and audio; it does not list management panels.
- Accessible names are translated in `en`, `ja` and `zh-Hant` (`messages/*.ts`, parity checked in `locales.spec.ts`); every icon-only control has an `aria-label`, and locale keys must not fall back to message keys.

### Overlay policy, one-panel rule and keyboard (`routeOverlays.ts`, `routeKeyboard.ts`)

- The root owns one `closeOtherPanels({ keepPlacement, keepSelection, clearManagementFocus })` helper. Every destination open, map selection, construction start, store-detail open and planner close routes through it, so at most one panel/selection is open: opening a destination clears the selection and cancels placement/rail; starting placement or rail build closes the destination; selecting something on the map closes the destination; selecting another store/building swaps the drawer content; switching maps closes store detail (which replaces its tile card in the drawer). Menu, saves and shortcut help may open over a placement and return; finance review opens over the building step it confirms.
- `routeOverlays.ts` derives surface policy from one snapshot instead of one row per panel: `modal` stops time, pauses the map and blocks shortcuts; `placement` (placing a store, building or rail) stops time and blocks shortcuts without pausing the map; `dock` (drawer, tray, selection) does nothing; `world` map does nothing (Build is disabled there). `selectOverlayGates` returns `{ isMapPaused, stopsTime, blocksShortcuts, railKeyboardEnabled }`. Time keeps running with store detail, Supply Advisor, drawers, trays and on the world map.
- Escape order (`resolveEscapeTarget`): external-owned dialogs (finance review, scenario catalog/results keep Escape) → modal order `save-panel`, `cheat-sheet`, `game-menu`, `goals`, `events` → rail canvas → placement cancel → dock order `build-menu`, `management-panel` → `store-detail` → world city / retail tile / industry tile / logistics route selection → menu fallback (only when `allowMenuFallback` is set for a bare Escape outside typing).
- `routeKeyboard.ts` is the page's single window keydown adapter over live getters; `keyboardShortcuts.ts` is its pure resolver. `isMenuOpen` is gone: "Blocks shortcuts" is the only shortcut gate, so Space and 1/2/3 keep working with a drawer or tray open. A modal's own letter closes/toggles it outside text fields (O for Goals, C for Events); every other letter is blocked while a modal is open. Focused interactive controls own native Space/Enter; letters and digits stay global hotkeys. While a text/reset/select/contenteditable field has focus page shortcuts are off, and the page tracks `focusin`/`focusout` (`typingFieldFocused`) to feed `railKeyboardEnabled = gate && !typingFieldFocused` into both Phaser maps (the scene reads held WASD each frame, so key-event checks alone are not enough). The page re-reads the focused element on every focus change and in a capture-phase keydown, so a field removed with its panel never leaves the gate stuck.

### Frame tokens and phone layout (`tokens.css`, `+page.svelte`)

- `src/lib/styles/tokens.css` holds the HPA-778 wood/brass/cream/ink/action colors plus `--frame-*` edge and clearance tokens (strip, bar, alert column, drawer width, time cluster clearance, `--frame-float-bottom`). Floating parts (`OpeningGuidance`/`CashRecoveryGuidance` card, `ConstructionControls` placement plaque, `.scenario-progress` challenge strip, `WorldMap` city list, `GameDock`) position from these tokens; measured `--og-card-h` and `--scenario-strip-h` feed clearance for the guidance card and challenge strip.
- ≤600px phone layout: compact `TopStrip` with medallion map-switch popover, full-width `BottomBar`, compact `TimeControls` row above the bar, bottom-sheet drawers/trays/modal above frame controls, and the map surface inset between the strip and bar (`.map-surface-area` `top`/`bottom`; `CityMap`/`IndustryMap` drop their 520px floor inside the phone inset while the small time cluster floats over the map corner).
- Intermediate widths: 601–900px keeps the compact medallion `TopStrip` with visible city title, cash change and compact cash notation at ≥$1M; 601–1140px collapses `TimeControls` to a row above the bar with `--frame-float-bottom` derived from `--frame-time-clearance` and `.bar-notice` anchored left/capped. Above 1140px the desktop time column returns; above 900px the three-region desktop `TopStrip` returns. At those intermediate widths, short landscape windows (≤480px tall) reuse the compact frame chrome; on the world map the city list takes a narrow lane beside the challenge strip and guidance column, which scroll independently. In windows ≤560px tall at any width above 600px, the tray puts its title and tabs on one row so the body keeps room for a 40px action.

Stores and stock live in one drawer: `StoreDrawer.svelte` (figures, product cards, team, rules, upgrade) with `ProductShelf.svelte` as its second pane (`GameDock`'s `pane`, which replaces the drawer content on narrow windows). `StoresList.svelte` is the Stores destination. The five policies appear only as `RuleButtons.svelte`, at the company, city and store level; both hosts write them through `createRuleSetter` in `src/routes/policyRules.ts`. Less-used figures go in the closed details views, so the open drawer and shelf stay at 60 words or fewer (checked in `retail-sim.e2e.ts`).

### Map rendering: Phaser scenes driven by snapshots

Two snapshot-driven renderers share the same angled map view:

- `CityMap.svelte` + `src/lib/phaser/cityMapScene.ts` — the retail city.
- `IndustryMap.svelte` + `src/lib/phaser/industryMapScene.ts` — the industry city.

Each scene is **snapshot-driven**: it never reaches into game state, only renders the latest snapshot and emits `tileSelected` events back to the Svelte component. Both maps are **angled** (2:1 isometric, one tile = 64×32 map px) and set `data-map-projection="isometric"` on their canvas. `src/lib/phaser/mapProjection.ts` holds the tile maths; `src/lib/phaser/mapView.ts` holds everything a map needs that is not about its domain: camera (first view centres on the first standing thing or the map middle, the player's view is kept, zoom limits, frame margin clamp), pan and zoom, picking, hover and selection outlines, draw order, standing pictures, scenery, and the jump to a covered site. `src/lib/phaser/mapOverlay.ts` holds the shared placement preview, occupied outlines and activity rings. The scene only says what to draw; put new shared map code in `mapView.ts`, never in a scene.

- **Picking**: a visible pixel of a solid picture (store, industrial building or resource) selects it, anything else selects the ground. The scene marks pictures as see-through, and clicks pass through those: resources while rail is routed, buildings and resources that the new building doesn't need while one is placed, all of them with Show tracks on the industry map, and all stores with Inspect land on the shops map. Scenery never takes a click or hover, so clicks reach the store or ground behind it.
- **Ground by district**: the shops scene draws `DISTRICT_GROUND_ART[tile.neighborhood]` from `gameArt.ts` — downtown and mall paving, the grass variants for campus/residential/suburb/park edge, the transit tile for transit, and the industrial tile for `industrial` (retail cities never produce it). The record is complete over `NeighborhoodId`, with no fallback. `StoreDrawer.svelte` also uses `DISTRICT_GROUND_ART` for its hero background. Roads and the river keep their pictures, connectors and feature-aware rotation on top of the ground; locked edge tiles get the industry map's dark tint.
- **City scenery**: the scene lays out the base pieces from the snapshot with `cityScenery.ts` and `CITY_SCENERY_ART`; it is not saved and not in `CityMapSnapshot`. On each snapshot the scene detects standing-blocker changes (store footprints or rival positions) and calls `clearCityScenery` to replace the visible scenery through `mapView.setScenery`, which also rebuilds its shadows; `mapView` keeps scenery across unrelated snapshots and hides pieces outside the current camera view each frame. A new city/terrain map resets everything. Scenery keeps its painted scale, casts shadows only for buildings, fades to 13% while a store is placed or Inspect land is on, and hides its shadows while faded.
- **Inspect land**: shops-map toggle in place of Show tracks, shown only while the active city has a store and hidden during placement, while the build tray or Goals is open, while challenge objectives are expanded, and while a side drawer is open at 700px or narrower (`.map-toggle.drawer-open`). While on, the city is faded, stores turn half see-through with their teal outline, no placement colours show, and clicks go to the ground tile — except a store's own footprint tiles still open that store. It resets on placement, load and restart, like Show tracks; it is not saved. Placement on either map fades the map and makes standing pictures see-through so clicks build on the ground.
- Both `CityMap.svelte` and `IndustryMap.svelte` set `render.maxTextures: 1`. With more, Phaser 4.1.0 leaves black triangles in the turned ground at some zooms.
- Node tests of the scenes use `src/lib/phaser/mapSceneMock.ts`.

- `src/lib/assets/gameArt.ts` enumerates terrain/store/scenery image assets and is the single place to register new sprites; tests in `gameArt.spec.ts` enforce that every registered asset path under `static/assets/game/` is wired up and that retired terrain pictures stay out of production source.
- **Image assets must be created with image-generation tools, not drawing/generation scripts.** Do not create terrain, road, river, building, storefront, icon, or other game art by scripting pixels/shapes with Node/Python/canvas/PNG libraries. Use the available image-generation/editing workflow for raster art, then register and test the finished files in `gameArt.ts`.
- Terrain feature sprite orientation is asset-specific: `road-tile.png` is natively horizontal, while `river-tile.png` is natively vertical. Keep `cityMapScene.ts` rotation logic feature-aware instead of sharing one road/river rotation rule. Complex road/river connectors are registered through `ROAD_TERRAIN_CONNECTOR_ART` / `RIVER_TERRAIN_CONNECTOR_ART`; do not reintroduce the legacy `roadIntersection` art id or `road-intersection-tile.png` path. Connector variants should be derived from the same straight road/river palette and linework so corners, tees, and intersections match the base tiles.
- Retail cities should not generate `industrial` terrain; industrial terrain belongs to `IndustryCity`. Retail road grids should divide districts with connected row/column dividers while leaving river tiles as river so both networks remain contiguous.
- The tile's `neighborhood` flows through `mapRender.ts` into `CityMapSnapshot` and selects its district ground; city buildings and trees come from `cityScenery.ts` and `CITY_SCENERY_ART`, not from standalone terrain decoration tiles. Register new ground or scenery pictures in `gameArt.ts`; pick per-tile variants deterministically, never randomly per frame.
- The canvas exposes `data-*` attributes (`data-map-projection`, `data-store-sprite-count`, `data-terrain-asset-mode`, `data-terrain-base-sprite-count`, `data-terrain-feature-sprite-count`, `data-city-scenery-count`, `data-city-scenery-faded`, etc.) that e2e tests read to assert the renderer settled — see `src/routes/retail-sim.e2e.ts` for expected counts (e.g. base sprites = `width * height` = 2688 on the 56×48 starter city). The old `data-terrain-decoration-sprite-count` is gone. Update those asserts when changing terrain or scenery generation.

### Persistence: pluggable repository + factory

`src/lib/persistence/` defines `SaveRepository` with three backends and a runtime factory:

- `browserSaveRepository.ts` — `localStorage`-backed (default in the browser/preview).
- `tauriSaveRepository.ts` — uses `@tauri-apps/plugin-store`; loaded **dynamically** in `saveRepositoryFactory.ts` only when `isTauri()` is true. Don't statically import it from non-Tauri code paths.
- `saveStoreRepository.ts` — in-memory implementation used by tests.
- `saveCodec.ts` handles serialization; `saveTypes.ts` defines slot metadata. There is one auto-save plus N named manual slots.

When introducing a new persisted field, update `saveCodec.ts` and the repository tests together.

**Pre-release save policy:** Pre-release saves are unsupported. Do not add persistence migration paths before a released save schema needs preserving. `saveCodec.ts` retains the 28x24 retail-city regeneration as a current-schema normalization safety net, not a schema migration.

### Tauri shell

`src-tauri/` is the Rust desktop wrapper. `tauri.conf.json` points `frontendDist` at `../build` (output of `bun run build`) and uses `bun run dev` as the dev command. Capabilities live in `src-tauri/capabilities/`.

## Testing conventions

- Unit specs live next to their source as `<name>.spec.ts`.
- Svelte component specs use the `.svelte.spec.ts` suffix and run in the `client` (browser) Vitest project; non-Svelte specs run in `server` (node).
- E2e specs use the `*.e2e.ts` suffix and live alongside the route they exercise (`src/routes/retail-sim.e2e.ts`, `src/routes/time-flow.e2e.ts`, `src/routes/recovery-guidance.e2e.ts`, `src/routes/game-frame.e2e.ts`, `src/routes/industry-map.e2e.ts`, `src/routes/city-map.e2e.ts`). Playwright awaits the canvas's `data-*` attributes before clicking — preserve that pattern when adding map-related e2e tests. To click a tile, call `clickCanvasTile` from the shared helpers: it uses the shared angled projection (`tileCenter`) and drags the map until the click reaches the canvas. Shared layout/navigation helpers live in `src/routes/gameE2eHelpers.ts` (meaning-based `panel`, `openPanel`, `panelCloseButton`, `followAlert`, `switchMap`, `openMenu`, `openSaves`, frame-part locators); frame parts expose `data-frame-part`, shells `data-shell`/`data-variant`.
- Because runes mode is forced (`svelte.config.js`), component code and `.svelte.spec.ts` tests must use `$state` / `$derived` / `$effect` rather than legacy `let` reactivity. Client specs that measure frame geometry import `$lib/styles/tokens.css`; route-level client specs mock Phaser (drawers/trays no longer pause the map).

## Svelte MCP tools (mandatory for Svelte work)

You have access to the official Svelte MCP server. When writing or modifying Svelte code:

1. **`list-sections`** — call FIRST to discover relevant docs sections; analyze the `use_cases` field.
2. **`get-documentation`** — fetch ALL relevant sections identified above before writing code.
3. **`svelte-autofixer`** — run on every Svelte snippet you produce; keep calling it until it returns no issues. This is required before delivering Svelte code.
4. **`playground-link`** — only after user confirmation, and never for code already written to project files.

## Other notes

- `prettier-plugin-tailwindcss` orders class lists; don't fight it.
- ESLint config (`eslint.config.js`) extends typescript-eslint + `eslint-plugin-svelte` and uses `includeIgnoreFile(.gitignore)` — files ignored by git are also lint-ignored.
- `tsconfig.json` extends `.svelte-kit/tsconfig.json`; if path-alias issues appear after pulling, run `bun run prepare` (which calls `svelte-kit sync`).
