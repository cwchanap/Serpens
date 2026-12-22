# HPA-778: Game frame and navigation design

- **Ticket:** [HPA-778 - [UI] 1. Game frame: bottom bar, top strip, picture alerts, shared drawer and tray](https://linear.app/cwchanap/issue/HPA-778/ui-1-game-frame-bottom-bar-top-strip-picture-alerts-shared-drawer-and)
- **Parent:** [HPA-777 - UI redesign](https://linear.app/cwchanap/issue/HPA-777/ui-redesign-the-game-screen-map-first-pictures-instead-of-text)
- **Mockups:** attached to HPA-778: the frame image, the phone image, and `serpens-ui-mockup.html` (screens **City** and **Phone**). Where the ticket and the mockup differ, the ticket wins.
- **Plan:** [2026-12-22-hpa-778-game-frame.md](../plans/2026-12-22-hpa-778-game-frame.md)

## Goal

The map fills the screen, five illustrated buttons sit at the bottom, and panels open beside the map while the game keeps running. This ticket builds the frame and the shared shells. Nine later UI tickets fill them.

## Scope

In scope:

- Frame look (wood, brass, cream) as design tokens, and the name-to-art icon component.
- Bottom bar, top strip, alert column, time controls.
- One drawer, one tray and one modal, with every existing panel moved into one of them.
- New destinations and tabs, and the overlay policy that goes with them.
- The same frame, with time running, on the retail, industry and world maps.
- Phone layout at 600 px and below.
- Translated accessible names in `en`, `zh-Hant` and `ja`.

Not in scope:

- Redesigning panel content (HPA-779, 780, 781, 782, 783, 788, 842, 893), map bubbles (HPA-892), new art (HPA-785 to 787).
- Game rules, save format, `gameRouteController`, Phaser scenes.
- Aliases for the old panel ids, a layout switch or a feature flag. The old layout is deleted in the same PR.
- Tablet-specific layouts, drawer animation, resizable or remembered drawers, more than one open panel.

## Architecture

The page stays a composition root and the route-owner pattern stays. Four pieces change.

| Piece | Responsibility | Replaces |
| --- | --- | --- |
| Navigation model (pure, `src/lib/game/`) | Destinations, tabs, shortcut letters, default tab per destination | `ManagementPanelId` and its label and shortcut maps |
| Shells (`GameDrawer`, `GameTray`, `GameModal`) | Frame, title, tabs, close button, focus, phone form | Each panel's own backdrop and window |
| Frame (`TopStrip`, `BottomBar`, `AlertColumn`, `TimeControls`) | Always-visible controls; read models in, commands out | `TopBar`, `ControlDesk`, `RouteHeader`'s layout |
| Overlay policy (`routeOverlays.ts`) | What pauses, what blocks, what Escape closes | The same file, with simpler rules |

### Navigation model

One pure module owns this table. Alerts, guidance, shortcuts, labels and hosts all import it.

| Destination | Shell | Tabs (first is default) | Shortcuts |
| --- | --- | --- | --- |
| Build | tray | none | B |
| Stores | drawer | stores, rules | T, P |
| Staff | drawer | staff | H |
| Supply | tray | chains, routes, advisor | G, L |
| Money | drawer | daily, reports, finance | R, F |
| Goals | modal | none | O |
| Events | modal | none | C |
| Menu | modal | none | Escape when nothing is open, as today |

- `rules` holds today's Policies panel, `routes` holds Logistics, `events` holds Decisions with the active effects.
- Today's Dashboard splits: the company steps go to `goals`; the daily result and scorecard go to `daily`, unchanged. First-result guidance opens `daily`.
- **O in a challenge** opens `daily`, because a challenge has no company steps. The letter always opens something.
- `advisor` is a temporary tab so that the Supply Advisor needs no window of its own. HPA-781 merges it.
- Store detail, tile, route, rail, building and world-city cards are **selections**, not destinations. They open in the drawer.

### One open panel

A destination and a map selection are the same thing to the player: the open panel. The route owns one rule, in one place: opening a destination clears the selection, and selecting something on the map closes the destination. Selecting another store or building swaps the drawer's content. The finance review is the one exception: it opens over the building step it confirms, as today. Owners keep the state they own today; no panel manager or global store is added.

### Shells

- **Drawer:** right side. Normal width follows the mockup (392 px). A wide variant serves panels that are not redesigned yet, and is capped at 60% of the screen on desktop so the map stays usable.
- **Tray:** above the bottom bar, capped so that map stays visible above it.
- **Modal:** centered, dims the map without blurring it, holds focus. Used by goals, events, menu, saves, challenge catalog and results, shortcut help and the finance review.
- Panel bodies lose their own backdrops, windows and close buttons. Their content does not change.
- Old panels adapt to screen width today, which is wrong inside a drawer. The shell becomes the size container and the panels' existing breakpoints follow it. This is the only styling change made to panel content.
- Drawers and trays are non-modal dialogs. They take focus on open and return it on close, but never trap it or make the map inert, so `focusTrap` stays modal-only.

### What stops time, and what Escape closes

`routeOverlays.ts` moves from one policy row per panel to one per kind of surface.

| Surface | Stops time | Pauses map | Blocks shortcuts |
| --- | --- | --- | --- |
| Modal | yes | yes | yes |
| Placing a store, building or rail | yes | no | yes |
| Drawer, tray, selection | no | no | no |
| World map | no | no | no, except Build |

- Escape resolves in this order: modal, rail or placement step, drawer or tray, selection, then the menu. Today's exceptions stay: dialogs and the rail canvas that handle Escape themselves keep it, and a finance commit in progress still lets the map render.
- With a drawer open, Space and 1/2/3 must work. While a text field or select has focus, both the page shortcuts and the map's WASD keys are off. The route passes this through the existing `keyboardEnabled` input, so scenes do not change.
- **New exposure:** store detail and the Supply Advisor will now see days pass while open. Number inputs already survive a day tick because they are rewritten only when the stored value changes. The advisor recomputes its plan on every game change, so the plan measures it at top speed and, only if it causes long frames, limits it to opening, selecting and a manual refresh.

### Frame parts

- **Top strip:** city medallion with the three-map switch; the current step's goals as counters from `evaluateProgression`; cash with the last report's net change; gear. The goal strip hides in a challenge and when all steps are done. The industry material counts are dropped, as the ticket says.
- **Bottom bar:** five buttons, plus the rail button beside Build on the industry map. Build is dimmed on the world map. The disabled reason and the save-check retry button sit just above the bar.
- **Time controls:** play and pause, speed, day, and dots to the next delivery from `getNextReplenishmentCheckDay`.
- **Menu:** today's menu content without its panel list, because the bar now reaches every panel at every size. Shortcut help opens from here.
- The page's `data-*` attributes stay, since E2E tests rely on them.

### Alerts

`alerts.ts` keeps its collection order, because guidance and cash recovery read the first match. It gains a separate urgency ranking that the frame and HPA-892 share:

1. missed loan payment
2. low cash
3. waiting decision
4. out of stock
5. factory blocked, warehouse missing, rail disconnected
6. understaffed store
7. everything else

One pure read model turns alerts into pictures: subject art, count or days left, target, and the bar button it belongs to. The column, the "+N" list and the bar badges all read it, so their numbers cannot disagree.

- Badges: stock alerts count on Stores, staffing and manager alerts on Staff, loan and cash alerts on Money, factory, warehouse, rail and route alerts on Supply. Decisions and effects have no bar button, so they show only in the column.
- One alert goes straight to its place through `alertNavigation.ts`; a group opens a short picture list.
- Five pictures at most, then "+N". The effects picture is separate, comes last, and shows while any effect runs.
- The screen-reader announcement of the alert count moves here from the bell.

### Icons

`HudIcon` becomes the single name-to-art component. It shows the image registered in `UI_ICON_ART` (`gameArt.ts`) and falls back to a line icon. This PR creates the registry empty if HPA-785 has not merged. Names are the list in the ticket. Product, building and staff pictures keep their current sources.

### Look and placement tokens

New tokens join `src/lib/styles/tokens.css`; fonts and existing tokens stay.

| Group | Values from the mockup |
| --- | --- |
| Wood | `#4a2e18`, `#341f10`, `#6b4424` |
| Brass | `#d9a441`, `#f3cf7a` |
| Cream | `#fff6df`, `#f6e4bd`, `#e8cf9a` |
| Ink | `#3a2413`, `#6b4e33` |
| Actions | green `#4d9a57` / `#2f6f3c`, red `#cf4a37` / `#96301f`, blue `#3a86ad`, amber `#eba433` |

Frame edges are also tokens: the space taken by the strip, bar and alert column. Everything that floats over the map (guidance card, placement plaque, challenge strip, world city list, drawer, tray) positions itself from these instead of its own hard-coded offsets.

### Phone layout

At 600 px and below: compact strip, full-width bar, a small time cluster above the bar, and drawers that rise from the bottom and leave the top of the map visible. The gear stays, and tapping the medallion opens the map switch.

**One deliberate difference from the mockup:** on phones the map area is inset by the strip and bar heights. The camera stops at the map's edge, so a full-width bar would otherwise hide the last rows for good. On desktop the frame parts leave gaps, so the map runs edge to edge.

## Trade-offs

- **Old panels in new shells look mixed until their tickets land.** Accepted, because it keeps this PR to the frame and lets later tickets each replace one body.
- **The PR is large.** Splitting it would leave two navigation systems in the code. It stays one PR, with helper-first commits that each keep the tests passing.
- **No scene changes.** Phone insets and keyboard gating are handled around the canvas, which avoids touching two renderers.

## Verification

Automated only: unit tests for the navigation table, overlay policy, urgency ranking and alert read model; component tests for shells and frame parts; E2E for live drawers, reachability, layout and time on the world map; screenshot comparison with the mockups. The plan lists the exact checks.
