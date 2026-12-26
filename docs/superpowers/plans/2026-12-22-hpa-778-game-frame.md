# HPA-778: Game frame and navigation implementation plan

- **Ticket:** [HPA-778](https://linear.app/cwchanap/issue/HPA-778/ui-1-game-frame-bottom-bar-top-strip-picture-alerts-shared-drawer-and)
- **Spec:** [2026-12-22-hpa-778-game-frame-design.md](../specs/2026-12-22-hpa-778-game-frame-design.md)
- **Delivery:** one draft PR. Each step below is one or more commits that leave check, lint and the affected tests passing. The one gap: tests for phone sizes and for floating parts may fail after step 4 and must pass again after step 5.

## Ground rules

- `gameRouteController`, game rules, save format and Phaser scenes do not change.
- No aliases for old panel ids and no layout flag. Old components are deleted, not kept beside the new ones.
- Panel content is moved, not redesigned.
- Follow `CLAUDE.md` for Svelte work: read the docs sections first, run the autofixer on every changed component.
- Checks on game results in the E2E suites are not edited. These layout expectations do change, in the cutover commit:
  - the world map no longer stops time;
  - the map is no longer paused while the build tray or a panel drawer is open (`data-map-paused`);
  - store detail is no longer a modal dialog;
  - the menu no longer lists the panels, apart from Events.

## Steps

### 1. Shared E2E helpers, against the old layout

- [ ] Take "before" screenshots at 1440×900, 1280×720 and 390×844 for the PR.
- [ ] Move the repeated layout steps of `retail-sim`, `recovery-guidance` and `time-flow` into one shared helper module.
- [ ] Panel helpers take a meaning, not a label: goals, daily, rules, stores, staff, reports, finance, chains, routes, advisor, events. Today goals and daily both resolve to the Dashboard. Before founding, the goals helper opens daily in the new layout.
- [ ] Also cover: open and close the build menu, open the alert list and follow an alert, open store detail without relying on `aria-modal`, read the disabled reason, switch map, open the menu and saves, read cash and day, pause.
- [ ] Replace direct layout selectors in the tests with these helpers. The full E2E suite passes with no app code changed.

### 2. New parts beside the old layout: pure modules, look and shells

- [ ] Add the destination and tab table next to `ManagementPanelId`, with unit tests.
- [ ] Add the exhaustive alert table and the alert read model, with unit tests. Switch alert text to the light finance snapshot.
- [ ] Add the wood, brass, cream and frame-edge tokens.
- [ ] Extend `HudIcon` with the ticket's names, the typed `UI_ICON_ART` registry and the line-icon fallback.
- [ ] Build the drawer (normal and wide), tray and modal, including tabs, close button, focus behavior and phone form, with component tests.

### 3. New parts beside the old layout: frame components

- [ ] Build the top strip, bottom bar, alert column and time controls, including their phone form, with component tests. They are not mounted on the page yet.

### 4. Cutover

One commit switches the page over, because the state, the shells and the old frame depend on each other.

- [ ] Make `management` the owner of destination and tab, including the advisor. Add the page's one close-the-others helper and send every open, map selection and construction start through it. Close store detail on a map switch.
- [ ] Reduce `routeOverlays.ts` to the surface rules in the spec, drop `isMenuOpen`, and add the typing-focus gate for the map keys.
- [ ] Move panels into the shells:
  - drawer: stores and rules, staff, money, all map selection cards, store detail, and the world city details, extracted from `WorldMap` into their own component;
  - tray: build menu, chains, routes, advisor;
  - modal: goals, events, menu, saves, challenge catalog and results, shortcut help, finance review.
- [ ] Remove the panels' own backdrops, windows and focus traps, make their breakpoints follow the shell, and move their dialog and Escape tests to the shell specs.
- [ ] Compute the store supply view only while the Stores tab is open, like the finance and routes views.
- [ ] Mount the frame on all three maps. Remove the world map's time gate in the same commit, with the time controls visible and Build dimmed there, and turn its old time test around using the fake clock.
- [ ] Keep the Events menu entry, the finished-goals trophy, the disabled reason, the save-check retry and the alert count announcement.
- [ ] Point alerts, guidance, shortcuts, labels and translations at the new ids. Delete `ManagementPanelId`, `TopBar`, `ControlDesk`, `RouteHeader`, the menu's panel list and the old rail gap in `MapSurfaceHost`.
- [ ] Switch the E2E helpers to the new layout and update the expectations listed under Ground rules. Unit tests cover every shortcut letter in a normal game and in a challenge, every Escape case, and every alert and guidance target.

### 5. Floating parts and phone

- [ ] Position the guidance card, placement plaque, challenge strip and world city list from the frame-edge tokens.
- [ ] Finish the 600 px layout on the page: the map inset and the medallion's map switch.

### 6. Finish

- [ ] Complete the accessible names in all three languages and remove unused messages and styles.
- [ ] Update the route and overlay sections of `CLAUDE.md`.
- [ ] Run the acceptance checks below and put before and after screenshots in the PR.

## E2E acceptance criteria (MCP)

An agent runs all of these with Playwright or the browser MCP tools against the preview build, in Chromium only. None needs a person.

**Behavior**

- [ ] **Live drawer:** with the Stores drawer open, dragging the map moves it, clicking another store swaps the drawer to that store, and the day advances. The same holds for a building on the industry map and with the Supply tray open.
- [ ] **What stops time:** the day does not advance during each modal or while placing a store, building or rail, and resumes afterwards.
- [ ] **World map:** the day advances on the world map and Build is disabled there. This replaces the old test that expected time to stop.
- [ ] **Reachability:** a table-driven test opens every destination and tab by mouse, before founding, in a normal game and in a challenge, and checks the panel's heading. It uses the shortcut where one is assigned and keyboard tab navigation for the rest (advisor and daily). O opens daily before founding and in a challenge. Events opens by mouse with no decision and no effect, and Goals opens by mouse after all steps are done. Saves, language, audio, shortcut help, challenge actions, rail building and the save-check retry are reached too.
- [ ] **One panel:** at no point in the reachability test are two panels open. Opening a destination cancels a placement or rail route, and starting one closes the destination. With store detail open, switching to another map and back and then clicking a store shows its tile card, not store detail. Escape closes surfaces in the spec's order.
- [ ] **Modal letters:** O then O opens and closes Goals, C then C does the same for Events, and another letter does nothing while either is open.
- [ ] **Typing:** entering a value in a store's stock field while days pass keeps the text, does not move the map and does not trigger shortcuts. After the drawer closes, WASD moves the map again.
- [ ] **Alerts:** a seeded game with several alert kinds shows them in urgency order, at most five plus "+N"; a single alert opens its place, a group opens its list, badges match the read model, and "+N" counts hidden pictures. A minor effect that raises no alert still shows the effects picture, which opens Events.
- [ ] **Grouped stock:** two stores short of the same product, one also short of a second, give one picture with 2, two different store targets and 2 on the Stores badge.
- [ ] **Alert fixes:** a missing-warehouse alert starts warehouse placement when a legal tile exists and inspects the building when none does. A rail alert starts a route from the stranded building. A blocked-factory alert inspects it.
- [ ] **Icons:** a registered name shows its image and an unregistered one shows the line icon.

**Layout**

- [ ] At 1440×900, 1280×720 and 390×844, on all three maps, in a normal game and in a challenge, the bounding boxes of the strip, alert column, bar, time controls, guidance card and challenge strip do not overlap and stay inside the screen.
- [ ] At both desktop sizes, no drawer or tray covers the whole map and no backdrop uses blur.
- [ ] At 390×844, every map row can be brought clear of the strip and the bar.
- [ ] Every icon-only control has a non-empty accessible name in each of the three languages, and no name falls back to a message key.

**Visual parity**

- [ ] Capture the City screen at 1440×900 and the Phone screen at 390×844, with a drawer closed and open. The agent compares them with the same screens of `serpens-ui-mockup.html` for position, size, color and order of frame parts, and lists every difference in the PR. Allowed differences: the content of panels not redesigned yet, line icons until HPA-785 lands, and the phone map inset.

**Suites**

- [ ] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and `bun run test:e2e` pass. CI skips draft PRs, so run them in the working container while each PR is a draft; after each PR is marked ready, confirm GitHub CI repeats them for that revision and use the container results as the evidence if it does not.
