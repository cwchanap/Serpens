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
| Shells (`GameDock` for drawers and trays, `GameModal` for modals) | Frame, title, tabs, close button, focus, phone form | Each panel's own backdrop and window |
| Frame (`TopStrip`, `BottomBar`, `AlertColumn`, `TimeControls`) | Always-visible controls; read models in, commands out | `TopBar`, `ControlDesk`, `RouteHeader` |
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
- **O** opens `goals` once a sandbox game is founded. In a challenge and before founding there are no company steps, so it opens `daily`, which already has empty-state content.
- Every destination also has a permanent mouse path. Goals opens from the goal strip and Events from the menu, as well as from its pictures in the alert column.
- `advisor` is a temporary tab so that the Supply Advisor needs no window of its own. HPA-781 merges it.
- Store detail, tile, route, rail, building and world-city cards are **selections**, not destinations. They open in the drawer.

### One open panel

A destination and a map selection are the same thing to the player: the open panel. Today that state is spread over several owners, so three things change.

**One owner for the destination.** `management` holds the open destination and tab for Stores, Staff, Supply, Money, Goals and Events. The advisor becomes an ordinary Supply tab: `supplyPlannerUi` loses its own open flag and reads whether its tab is active, and planning a product opens that tab. `construction` keeps the build tray, and the page keeps the menu and shortcut-help flags.

**One rule on the page.** A single helper closes every other surface. Every open, every map selection and every construction start goes through it, and the map session reports selections to the page so that none can bypass it.

- Opening a destination clears the map selection. Selecting something on the map closes the destination, and selecting another store or building swaps the drawer's content.
- Opening a destination cancels a placement or rail route in progress. Starting one closes the open destination. The two never overlap, which keeps Escape and the map keys unambiguous.
- Menu, saves and shortcut help are modals. They may open over a placement and return to it, as today. The finance review also opens over the building step it confirms.

**One card per selection.** Store detail replaces the store's tile card in the drawer instead of stacking on it. Switching maps closes store detail, so it cannot reappear on the next store the player clicks.

No panel manager or global store is added.

### Shells

- **Drawer:** right side. Normal width follows the mockup (392 px). A wide variant serves panels that are not redesigned yet, and is capped at 60% of the screen on desktop so the map stays usable.
- **Tray:** above the bottom bar, capped so that map stays visible above it.
- **Modal:** centered, dims the map without blurring it, holds focus. Used by goals, events, menu, saves, challenge catalog and results, shortcut help and the finance review.
- Panel bodies lose their own backdrops, windows and close buttons. Their content does not change.
- Old panels adapt to screen width today, which is wrong inside a drawer. The shell becomes a named container measured by width only (`container: shell / inline-size`), and the panels' existing breakpoints follow it. Measuring height as well would collapse trays and modals that size to their content. This is the only styling change made to panel content.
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
- **A modal's own letter closes it again,** outside text fields, as `?` does for shortcut help today. So O then O, and C then C, still toggle. Every other letter stays blocked while a modal is open.
- `isMenuOpen` leaves the shortcut rules. Today it turns 1/2/3 off while a panel is open. "Blocks shortcuts" becomes the only gate.
- With a drawer open, Space and 1/2/3 must work. While a text field or select has focus, the page shortcuts and the map's WASD keys are both off. The scenes read held keys every frame, so checking the key event is not enough: the route tracks whether a typing field has focus and passes that through the existing `keyboardEnabled` input. Closing or swapping a panel must also clear it, so the shells always move focus out of removed content.
- **Days now pass while store detail and the Supply Advisor are open.** Number inputs already survive a day tick, because they are rewritten only when the stored value changes. The advisor recomputes its plan each day. On a day-121 bot game with 4 stores and 5 cities, one plan took 58 to 76 ms (median) in the cloud container, so at 5x speed it may cause a small hitch once a second. That is accepted for a tab HPA-781 replaces. No throttling or refresh button is added. Finance metrics took 0.1 ms on the same game, and Finance already runs with time moving today.

### Frame parts

- **Top strip:** city medallion with the three-map switch; the current step's goals as counters from `evaluateProgression`; cash with the last report's net change; gear. The goal strip hides in a challenge and before founding. When all steps are done it stays as a small trophy, which opens Goals with today's summary (claim day, peak value and store cap). The industry material counts are dropped, as the ticket says.
- **Bottom bar:** five buttons, plus the rail button beside Build on the industry map. Build is dimmed on the world map. The disabled reason and the save-check retry button sit just above the bar.
- **Time controls:** play and pause, speed, day, and dots to the next delivery from `getNextReplenishmentCheckDay`.
- **Menu:** today's menu content without its panel list, because the bar, strip and alert column now reach the panels at every size. One Events entry stays, since the alert column shows nothing when no decision waits and no effect runs. Shortcut help opens from here.
- The page's `data-*` attributes stay, since E2E tests rely on them.

### Alerts

`alerts.ts` keeps its collection order, because guidance and cash recovery read the first match. Alerts become plain facts: `managementPanelId` is removed from `GameAlert`. Beside `GameAlertKind`, one exhaustive table gives every kind its urgency, the place it leads to and its bar badge. Adding a kind without filling in its row fails the type check. HPA-892 reuses the urgency.

| Urgency | Kinds | Leads to | Badge |
| --- | --- | --- | --- |
| 1 | missed loan payment | Money, finance | Money |
| 2 | low cash runway | Money, finance | Money |
| 3 | waiting decision | Events | none |
| 4 | store stock shortage | the store | Stores |
| 5 | factory blocked | inspect the building | Supply |
| 5 | warehouse missing | start placing a warehouse, else inspect | Supply |
| 5 | rail disconnected | start a rail route from the building, else inspect | Supply |
| 6 | understaffed store | Staff | Staff |
| 7 | upcoming loan payment, covenant risk | Money, finance | Money |
| 8 | route origin stock, route capacity | the route | Supply |
| 9 | store stock risk | the store | Stores |
| 10 | manager exception | Staff | Staff |
| 11 | event effect | Events, or the route it affects | none, or Supply for a route |

- `alertNavigation.ts` and `mapNavigationRoute.ts` still find the live store, tile or route. They read the kind's destination and preferred fix from the table instead of deciding it again. The page's existing handler still checks that the fix is allowed, after any city switch, and inspects the building when it is not.
- Stock risk ranks with the rest, not with out of stock, because the shelf is not short yet.

One pure read model turns alerts into pictures: subject art, count or days left, targets and badge. Alerts with the same kind and subject share a picture.

| Alert | Subject |
| --- | --- |
| stock shortage, stock risk | the store's first affected product, the same one store detail focuses (`getAffectedStockProductIds`) |
| factory, warehouse, rail | the building type |
| loans, cash, covenant | the bank |
| understaffed store | the store type |
| manager exception | the manager |
| route | the material it carries |
| decision, event effect | the event |

- **Count:** a picture counts its alerts. Stock raises one alert per store, so two stores short of the same product give one picture with 2, a list with both stores, and 2 on the Stores badge. A second short product in one of them adds nothing.
- **"+N"** counts hidden pictures, not alerts.

The column, the "+N" list and the bar badges all read this model, so their numbers cannot disagree.

- Cash runway and debt coverage come from the light `getAlertFinanceSnapshot`, both in the read model and in the alert text (`gameCopy.ts`), which today runs full credit assessments it does not use.
- One alert goes straight to its place; a group opens a short picture list.
- Five pictures at most, then "+N". The effects picture is separate, comes last, and shows while any effect runs, even when no effect raises an alert. It always opens Events.
- The screen-reader announcement of the alert count moves here from the bell.

### Icons

`HudIcon` becomes the single name-to-art component. It shows the image registered in `UI_ICON_ART` (`gameArt.ts`) and falls back to a line icon. This PR creates the registry empty if HPA-785 has not merged. The ticket's names join the names `HudIcon` already accepts, which the old panels still use. The registry is typed as a partial map over that list of names, so a misspelled name fails the type check. Product, building and staff pictures keep their current sources.

### Look and placement tokens

New tokens join `src/lib/styles/tokens.css`; fonts and existing tokens stay.

| Group | Values from the mockup |
| --- | --- |
| Wood | `#4a2e18`, `#341f10`, `#6b4424` |
| Brass | `#d9a441`, `#f3cf7a` |
| Cream | `#fff6df`, `#f6e4bd`, `#e8cf9a` |
| Ink | `#3a2413`, `#6b4e33` |
| Actions | green `#4d9a57` / `#2f6f3c`, red `#cf4a37` / `#96301f`, blue `#3a86ad`, amber `#eba433` |

Frame edges are also tokens: the space taken by the strip, bar and alert column. Everything that floats over the map (guidance card, placement plaque, challenge strip, world city list, drawer, tray) positions itself from these instead of its own hard-coded offsets. The gap that `MapSurfaceHost` leaves for the old icon rail is removed, so the desktop map runs edge to edge.

### Phone layout

At 600 px and below: compact strip, full-width bar, a small time cluster above the bar, and drawers that rise from the bottom and leave the top of the map visible. The gear stays, and tapping the medallion opens the map switch.

**One deliberate difference from the mockup:** on phones the map area is inset by the strip and bar heights. The camera stops at the map's edge, so a full-width bar would otherwise hide the last rows for good. The small time cluster floats over the corner and is not part of the inset. On desktop the frame parts leave gaps, so no inset is needed.

## Trade-offs

- **Old panels in new shells look mixed until their tickets land.** Accepted, because it keeps this PR to the frame and lets later tickets each replace one body.
- **The PR is large.** Splitting it would leave two navigation systems in the code. It stays one PR. New parts are added beside the old layout first, then one cutover commit switches over and deletes the old parts, so nothing is rewritten only to be removed.
- **Opening a panel drops an unfinished rail route.** Accepted for one clear rule. Rail waypoints are quick to place again.
- **No scene changes.** Phone insets and keyboard gating are handled around the canvas, which avoids touching two renderers.

## Verification

Automated only: unit tests for the navigation table, overlay policy, alert table and alert read model; component tests for shells and frame parts; E2E for live drawers, reachability, layout and time on the world map; screenshot comparison with the mockups. The plan lists the exact checks.
