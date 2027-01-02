# SERP-48: Need bubbles on the map design

- **Ticket:** [SERP-48 - [UI] 9. Need bubbles over stores and factories on the map](https://app.plane.so/cwchanap/browse/SERP-48/)
- **Parent:** [SERP-36 - Redesign the game screen](https://app.plane.so/cwchanap/browse/SERP-36/)
- **Mockups:** `need-bubbles-shops.jpg`, `need-bubbles-industry.jpg`, `need-bubbles-phone.jpg` and `need-bubbles-zoom-and-kinds.jpg`, attached to the ticket, with a clickable HTML version linked there. They show the bubbles on real captures of both angled maps, and replace the flat-map mockup for this ticket.
- **Builds on:** SERP-57 and SERP-58, both merged. Nothing blocks this ticket.
- **Plan:** [2027-01-01-serp-48-map-need-bubbles.md](../plans/2027-01-01-serp-48-map-need-bubbles.md)

## Goal

The player sees on the map itself which store or building needs help, and with what. One picture floats over it, and a click on the picture opens that store or building.

## Scope

In scope:

- One bubble per store on the shops map, and per building on the industry map, for the most urgent alert about it.
- The same bubble on both maps: look, size, draw order, hover and click.
- Canvas attributes that let tests count, find and click bubbles.

Not in scope:

- New alert kinds, and any change to alert rules, the alert column, panels, saves or balance.
- New art. All pictures exist.
- Counts, days left or animation on a bubble, and bubbles on the world map.
- New text. The alert column already names the same alerts for screen readers.

## What a bubble shows

Only alerts that name a store or a building can have a bubble. That is six of today's kinds. The order is the one of `ALERT_KIND_TABLE`, so the map agrees with the alert column.

| Order | Alert | Picture | Map |
| --- | --- | --- | --- |
| 1 | A product is sold out or too low (`store-stock`) | That product | Shops |
| 2 | Factory blocked (`factory-blocked`) | The alert icon | Industry |
| 3 | No warehouse in the city (`industry-warehouse-missing`) | A warehouse | Industry |
| 4 | No rail link (`industry-rail-disconnected`) | The rail icon | Industry |
| 5 | Too few workers (`store-understaffed`) | The people icon | Shops |
| 6 | A product will run short or spoil (`store-stock-risk`) | That product | Shops |

- **The picture is not always the one in the alert column.** For alerts 2 to 5, the column shows the store or the building itself. Above that same building it would say nothing. So the bubble shows what is missing, as the ticket asks.
- **Several products low:** the product is the one that the alert column shows for that store.
- **Factory blocked has no product to show.** Missing inputs are imported today, so a factory is only blocked when its city or recipe data is missing. That is rare, and the alert icon is honest about it.
- **Missing warehouse or rail** stays one alert per city, on one building. The other unlinked buildings keep their status dot.
- **Stalled alone is no alert.** A stalled building keeps its dot, unless it also has one of the alerts above. A factory without a warehouse or a rail link is often stalled too, because its goods pile up, and then the bubble shows. The dot goes exactly when a bubble is drawn, whatever the status.

## When bubbles show

Bubbles show in the normal view only. They are hidden:

- while a store or building is placed, as the ticket says;
- while rail is built, from the press on **Build rail** until it is done or cancelled, because clicks then pick the start and the waypoints;
- while **Inspect land** or **Show tracks** is on. This is new. Both buttons came after the ticket, and they exist to show and click the ground behind a building, which a bubble would cover.

So one rule covers all cases: no bubble while the map is in a mode where clicks are meant for the ground. Drawers, trays and the running clock don't matter. On the industry map the status dot comes back while the bubble is hidden.

The industry scene gets rail mode as its own on/off value, from the page's `construction.isRailActive`. It can't be read from the snapshot's `railPreview`: that is null until a start is picked, and again when a waypoint can't be reached.

## Look and behavior

- A cream card with rounded corners and a small tail that points at the top of the picture below it. The border has the color of the alert's `tone` in `ALERT_KIND_TABLE`, the same one as in the alert column. It is red for all six kinds today.
- **Always 44 screen pixels wide**, at every zoom, like the status dots. That is readable at the furthest zoom, and large enough to tap on a phone. The earlier mockup let it grow a little with the zoom; a fixed size is simpler and was about the same at the first view.
- It is drawn over everything else on the map: city, stores, factories, dots and outlines. That is a new top entry in `MAP_VIEW_DEPTH`, above the scenes' marker layer.
- At the furthest zoom, bubbles of stores that touch can overlap. The one nearer the viewer is on top, for drawing and for clicks. Where they overlap, it covers both the card and the picture of the other. Both stay visible in part. Spreading them out is not worth the code.
- **Click and hover:** the card belongs to its store or building, even over land or another building. It uses the same tile event as a click on the building, so nothing new is needed outside the map. A click beside the card works as before. Land under a card can be read with Inspect land.
- On the industry map the bubble replaces that building's status dot.

## Architecture

```text
page: alert read model ──┬─→ alert column (as today)
                         └─→ mapNeeds.ts ─→ map snapshots ─→ scenes ─→ bubble layer in the map view
```

| Part | Responsibility | Knows about |
| --- | --- | --- |
| `src/lib/game/mapNeeds.ts`, new and pure | Turns the alert read model into one need per store and building: its most urgent alert and the picture for it. Its table covers every alert kind, with null for those without a bubble, so a new kind fails the type check until someone decides | The alert read model, `gameArt.ts` |
| `mapRender.ts`, `industryMapRender.ts` | Each store and building in a snapshot gains `need`: the kind, the picture and the tone, or null. No colors | The result of `mapNeeds.ts` |
| `src/lib/phaser/mapBubbles.ts`, new | Draws the cards, and answers "which bubble is at this point" | Phaser types only, a footprint, a texture name and a border color. No loading, and no stores, factories or alerts |
| `mapView.ts` | Owns the bubble layer: asks it first when picking, resizes it on every zoom change, publishes its attributes, and removes it on shutdown | The bubble layer |
| The two scenes | Load the pictures, say which bubbles exist and when they are hidden, and turn the tone into a color with one shared table. The industry scene skips the dot under a bubble | Their snapshot |

Decisions:

- **The needs come from the alert read model that the page already has.** It is sorted by urgency, and it has already chosen the product for each stock alert. `mapNeeds.ts` goes through its visible pictures, then its hidden ones, and through every alert in each. The first alert that fits a store or building is its need. So nothing is sorted or chosen twice, `alerts.ts` and `alertReadModel.ts` don't change, and the map and the column can't disagree.
- **Grouping and the limit of five are for the column only.** Two stores that lack the same product share one picture there, but each has its own bubble. A need behind "+N" has one too.
- **The snapshot always holds the need.** Hiding is up to the scene, because Inspect land and Show tracks are scene switches that are not in the snapshot.
- **Bubbles are Phaser objects, not HTML over the canvas.** HTML would need its own copy of the camera, and would block dragging.
- **The card is drawn by code**, like the status dots and outlines. It is a frame, not game art. Only the picture inside is art.
- **Each bubble is one container** with its card and its picture, standing on the top of the building. A zoom change only changes its scale, and nearer bubbles cover farther ones whole. One drawing for all cards would put a far picture over a near card.
- **The map view, not the scenes, follows the zoom.** A wheel zoom doesn't draw the snapshot again, so clicks and the published centers use the live zoom. Otherwise both would be wrong after a zoom.
- **One list of pictures** in `gameArt.ts` holds everything that a bubble can show. Each scene adds it to the pictures that it loads today, under its own texture names, and leaves out doubles first: the industry map already has the warehouse and the electronic accessories. A need with a picture outside that list fails a test.
- **`mapBubbles.ts` loads nothing.** The E2E tests import a distance from it, and they run in Node, where `$app/paths` and Phaser itself can't be imported. `mapOverlay.ts` already follows this rule.
- Bubbles are rebuilt with each snapshot, like the standing pictures. There are a few dozen at most.

Two attributes on both canvases, for tests: `data-map-bubble-count` is the number of bubbles drawn now, so it is 0 while they are hidden. `data-map-bubbles` lists the id, the picture and the middle of the card for each, also after a zoom. `data-industry-status-markers` lists only the dots that are drawn.

## Risks

- **Existing E2E tests click on land and on status dots.** A bubble can now sit there. `readMarker` in `industry-map.e2e.ts` in particular looks for a dot over buildings that will have a rail or warehouse bubble. One test there uses a blocked building to show that a click goes through a dot, and that building would now have a bubble. The plan handles this as its own step.
- **Zoom.** The size, the click area and the published center of a bubble all depend on the zoom, and a zoom doesn't draw the snapshot again. Missing one of them gives clicks that are off by some pixels only after zooming. Unit tests zoom without a new snapshot.
- **Overlapping cards.** A far picture could show through a near card. One container per bubble prevents it, and a unit test checks the order.
- **More textures.** Both maps draw one texture per call (`render.maxTextures: 1`), so each bubble adds a few draw calls. Against the 915 calls measured for the zoomed-out shops map in SERP-58, this is small. The PR records the number.
