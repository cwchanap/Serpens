# HPA-778: Game frame and navigation implementation plan

- **Ticket:** [HPA-778](https://linear.app/cwchanap/issue/HPA-778/ui-1-game-frame-bottom-bar-top-strip-picture-alerts-shared-drawer-and)
- **Spec:** [2026-12-22-hpa-778-game-frame-design.md](../specs/2026-12-22-hpa-778-game-frame-design.md)
- **Delivery:** one draft PR. Each step below is one or more commits that leave check, lint and the affected tests passing.

## Ground rules

- `gameRouteController`, game rules, save format and Phaser scenes do not change.
- No aliases for old panel ids and no layout flag. Old components are deleted, not kept beside the new ones.
- Panel content is moved, not redesigned.
- Follow `CLAUDE.md` for Svelte work: read the docs sections first, run the autofixer on every changed component.
- Checks on game results in the E2E suites are not edited. The one exception is the world-map time test.

## Steps

### 1. Shared E2E helpers, against the old layout

- [ ] Take "before" screenshots at 1440×900, 1280×720 and 390×844 for the PR.
- [ ] Move the repeated layout steps of `retail-sim`, `recovery-guidance` and `time-flow` into one shared helper module: open a panel, close it, switch map, open the menu, open saves, open store detail, read cash and day, pause.
- [ ] Replace direct layout selectors in the tests with these helpers. The full E2E suite passes with no app code changed.

### 2. Look, icons and shells

- [ ] Add the wood, brass, cream and frame-edge tokens.
- [ ] Extend `HudIcon` with the ticket's names, the `UI_ICON_ART` registry and the line-icon fallback.
- [ ] Build the drawer (normal and wide), tray and modal, including tabs, close button, focus behavior and phone form, with component tests.

### 3. Navigation model and overlay policy

- [ ] Add the destination and tab table and remove `ManagementPanelId`. Point alerts, guidance, shortcuts, labels and translations at the new ids.
- [ ] Reduce `routeOverlays.ts` to the surface rules in the spec, separating "stops time" from "blocks shortcuts".
- [ ] Apply the one-open-panel rule at the route level, and turn off page and map keys while a text field has focus.
- [ ] Unit tests cover every shortcut letter in a normal game and in a challenge, every Escape case, and every alert and guidance target.

### 4. Move panels into the shells

- [ ] Drawer: stores and rules, staff, money (daily result with scorecard, reports, finance), all map selection cards, store detail.
- [ ] Tray: build menu, chains, routes, advisor.
- [ ] Modal: goals, events, menu, saves, challenge catalog and results, shortcut help, finance review.
- [ ] Remove the panels' own backdrops and windows, and make their breakpoints follow the shell's width.
- [ ] Measure the advisor and the finance panel open at top speed on a late-game save. If a day tick causes frames over 50 ms, limit the slow one to recompute on open, selection and refresh. Record the numbers in the PR.

### 5. Frame parts and alerts

- [ ] Add the urgency ranking to `alerts.ts` without changing collection order, and the pure alert read model, with unit tests.
- [ ] Build the bottom bar, top strip, alert column and time controls.
- [ ] Replace the header and control desk with them, then delete `TopBar`, `ControlDesk` and the parts of `RouteHeader` and `GameMenu` they made redundant.
- [ ] Keep the disabled reason, the save-check retry and the alert count announcement.

### 6. All maps, floating parts and phone

- [ ] Show the frame on the world map, let time run there and dim Build. Move the world city details into the drawer.
- [ ] Position the guidance card, placement plaque, challenge strip and world city list from the frame-edge tokens.
- [ ] Add the 600 px layout, including the map inset and the medallion's map switch.

### 7. Finish

- [ ] Complete the accessible names in all three languages and remove unused messages and styles.
- [ ] Update the route and overlay sections of `CLAUDE.md`.
- [ ] Run the acceptance checks below and put before and after screenshots in the PR.

## E2E acceptance criteria (MCP)

An agent runs all of these with Playwright or the browser MCP tools against the preview build, in Chromium only. None needs a person.

**Behavior**

- [ ] **Live drawer:** with the Stores drawer open, dragging the map moves it, clicking another store swaps the drawer to that store, and the day advances. The same holds for a building on the industry map and with the Supply tray open.
- [ ] **What stops time:** the day does not advance during each modal or while placing a store, building or rail, and resumes afterwards.
- [ ] **World map:** the day advances on the world map and Build is disabled there. This replaces the old test that expected time to stop.
- [ ] **Reachability:** a table-driven test opens every destination and tab by mouse and by its shortcut, in a normal game and in a challenge, and checks the panel's heading. Saves, language, audio, shortcut help, challenge actions, rail building and the save-check retry are reached too.
- [ ] **One panel:** at no point in the reachability test are two panels open. Escape closes surfaces in the spec's order.
- [ ] **Typing:** entering a value in a store's stock field while days pass keeps the text, does not move the map and does not trigger shortcuts.
- [ ] **Alerts:** a seeded game with several alert kinds shows them in urgency order, at most five plus "+N"; a single alert opens its place, a group opens its list, badges match the read model, and a running effect shows the effects picture.
- [ ] **Icons:** a registered name shows its image and an unregistered one shows the line icon.

**Layout**

- [ ] At 1440×900, 1280×720 and 390×844, on all three maps, in a normal game and in a challenge, the bounding boxes of the strip, alert column, bar, time controls, guidance card and challenge strip do not overlap and stay inside the screen.
- [ ] At both desktop sizes, no drawer or tray covers the whole map and no backdrop uses blur.
- [ ] At 390×844, every map row can be brought clear of the strip and the bar.
- [ ] Every icon-only control has a non-empty accessible name in each of the three languages, and no name falls back to a message key.

**Visual parity**

- [ ] Capture the City screen at 1440×900 and the Phone screen at 390×844, with a drawer closed and open. The agent compares them with the same screens of `serpens-ui-mockup.html` for position, size, color and order of frame parts, and lists every difference in the PR. Allowed differences: the content of panels not redesigned yet, line icons until HPA-785 lands, and the phone map inset.

**Suites**

- [ ] `bun run check`, `bun run lint`, `bun run test:unit -- --run` and `bun run test:e2e` pass. CI skips draft PRs, so run them in the working container while the PR is a draft; GitHub CI repeats them once the PR is marked ready.
