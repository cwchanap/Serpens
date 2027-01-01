# SERP-58: Angled shops map with a standing city design

- **Ticket:** [SERP-58 - [Map] 2. Shops map at an angle with a standing city](https://app.plane.so/cwchanap/browse/SERP-58/)
- **Parent:** [SERP-54 - Turn both maps to an angled 2.5D view](https://app.plane.so/cwchanap/browse/SERP-54/)
- **Mockups:** `angled-shops.jpg` and `angled-placing.jpg`, attached to the ticket, and [serpens-2-5d-mockup.html](https://drive.google.com/file/d/1L5L2Oq_eVJpJ8vncUBjt8mtI_h-lVeqK/view) (Angled view, Shops map). Where the ticket and the mockup differ, the ticket wins.
- **Mockups for Inspect land:** `inspect-land-desktop-off.jpg`, `inspect-land-desktop-on.jpg`, `inspect-land-desktop-tile.jpg` and `inspect-land-phone.jpg`, attached to the ticket, and [inspect-land-mockup.html](https://drive.google.com/file/d/1onBOvzPQlpVN2yem2Qei8airgRBo9nsl/view), which uses the real map view and the real art.
- **Builds on:** [2026-12-27-serp-57-angled-industry-map-design.md](2026-12-27-serp-57-angled-industry-map-design.md)
- **Plan:** [2026-12-30-serp-58-angled-shops-map.md](../plans/2026-12-30-serp-58-angled-shops-map.md)

## Goal

The shops map is drawn at the same angle as the industry map, with stores and a city that stand up. It uses the shared map view from SERP-57, and the flat map code is gone. All art is already on `main`.

## Scope

In scope:

- The shops map draws everything through `mapView.ts`: ground, roads, river, transit, stores, rival markers, hover, selection, activity and the placement preview.
- City scenery by district: buildings downtown, in the mall and on the campus, houses in residential areas and suburbs, trees in parks.
- The city fades and stores turn half see-through while a store is placed.
- An **Inspect land** button, so that the land behind a store can still be read. It is the only new control.
- The flat drawing, camera, hover and picking code is deleted, with its helpers and tests.
- 17 old ground tiles and tree pictures are deleted, and the map notes in `CLAUDE.md` are updated.

Not in scope:

- Any change to tile positions, store sizes, placement rules, balance, saves or `CityMapSnapshot`.
- Need bubbles (SERP-48) and the best-land highlight (SERP-39). They are not on the map yet, so there is nothing to move.
- New art, new rival pictures, people, traffic, day and night, rotation, hills, the world map.
- A flat and angled switch, or a setting for how much scenery is shown.

## One change to the ticket: three clear rows in front of a rival

The ticket keeps **two** rows clear in front of a rival, and also asks that no city building hides a rival marker. With the real pictures, both can't be true. The marker lies flat on the ground, and the tallest downtown building is about 150 map pixels high, so it reaches over two rows.

Measured with a trial layout of the starter city, for a rival on each of the 1,967 tiles where the game may put one. That includes the 52 transit tiles:

| Clear rows in front | Tiles where part of the marker is hidden | Of these, downtown |
| --- | --- | --- |
| 2 | 71 (12 of them more than half hidden, the worst 83%) | 50 of 202 |
| 3 | 0 | 0 |

So a rival gets **three** clear rows, and the ticket's outcome holds. Stores keep the ticket's two rows, because a store picture is tall: in the same trial about 75% of a store stays visible on the worst of the 1,440 sites that the game allows, and 99% in the middle case. That covers all four storefronts, and the 47 sites that touch transit. Without any clear rows, a downtown store would be about half hidden.

## Architecture

| Part | Responsibility | Knows about |
| --- | --- | --- |
| `src/lib/game/cityScenery.ts`, new and pure | Which piece stands where, and which pieces must go because of stores and rivals | Snapshot tiles, stores and rivals. No Phaser, no file paths, no picture counts |
| `mapView.ts` | Gains one concept: scenery. The rest stays as it is | Phaser and the projection. No retail types |
| A small shared placement and activity module next to `mapView.ts` | Placement preview, the footprint a click will use, and the activity ring. Moved out of the industry scene | The projection and footprints. No industry or retail types |
| `cityMapScene.ts`, rewritten | What to draw for a snapshot: ground by district, stores, rivals, preview colours | The snapshot, the map view and the scenery rule |
| `gameArt.ts` | The ground of each district and the pictures of each kind of scenery | File paths |

The city scene **owns** a map view, like the industry scene. There is no base class. Today's flat scene has 1,203 lines; most of that is camera and input code that the map view already has.

Outside the map:

- `CityMap.svelte` sets `render.maxTextures: 1`, as `IndustryMap.svelte` does.
- `StoreDrawer.svelte` uses an old district tile as the background behind the store. It switches to the district's new ground from `gameArt.ts`. Otherwise the old tiles can't be deleted.
- The flat camera helpers in `mapCameraFrame.ts` go. Only the frame margin stays, which both maps use.

### Contract between the layout rule and the art

- `cityScenery.ts` exports a closed type `CitySceneryKind`: `downtown-large`, `downtown-small`, `mall-large`, `mall-small`, `campus-large`, `campus-small`, `home` and `tree`. A piece has a kind, a position, a size and a variant number that comes from its hash.
- `gameArt.ts` has `CITY_SCENERY_ART`, a complete record from kind to pictures. The scene takes the variant number modulo the number of pictures. So a new picture is one line in `gameArt.ts`, and a new kind that is missing from the record fails the type check.
- `gameArt.ts` also has `DISTRICT_GROUND_ART`, a complete record from `NeighborhoodId` to ground pictures. The city scene and the store drawer both read it, without a fallback. It replaces the partial `NEIGHBORHOOD_TERRAIN_ART`. `NeighborhoodId` has an eighth value, `industrial`, which retail cities never produce. It gets the industrial tile, so that the record is complete.
- `TerrainArtId` shrinks to the pictures that are left: green, transit, industrial, road and river.
- The lists that the map loads, and that `gameArt.spec.ts` checks against the files on disk, are derived from these records. So there is no second list that can miss a picture.

### Ground

| District | Ground |
| --- | --- |
| Downtown | Downtown paving |
| Mall | Mall paving |
| Campus, residential, suburb, park | The current grass tiles, with their variants |
| Transit | The current transit tile |
| Industrial (never in a retail city) | The current industrial tile |

- Roads and the river keep their pictures, connectors and rotation rules, and lie on top of the ground. Road art is natively horizontal and river art natively vertical, as today.
- Locked edge tiles get the same dark tint as on the industry map. The thin lines around tiles go away.
- Ground pictures of the same kind are drawn one after the other. Tiles don't overlap, so it looks the same, and it saves a lot of drawing work (see Speed).

### City scenery

The rule has two steps, and the order matters:

1. **Lay out the whole city** from the city's id, the districts and the tile positions alone. Same city, same result, always.
2. **Take away** what is in the way of stores and rivals.

Because step 1 never looks at stores, opening a store only removes pieces. Nothing else moves. The mockup does both in one pass, so there a new store can reshuffle its neighbours. That part of the mockup is not copied.

**Step 1.** Scenery may stand on tiles without a road, river, transit or lock. This is a rule for scenery only. The game also lets stores and rivals stand on transit, so step 2 and its tests use the game's own rules for where those can be.

A large piece needs four such tiles that all belong to the same district, so a downtown tower never reaches into the homes next to it. Large pieces go first, then small ones, then trees on what is left. The shares start from the mockup and may be tuned for looks:

| District | Large, 2×2 | Small, 1×1 | Trees on what is left |
| --- | --- | --- | --- |
| Downtown | 20% | up to 74% | 35% |
| Mall | 30% | up to 45% | 16% |
| Campus | 30% | about 10% | 34% |
| Residential | - | 40% houses | 30% |
| Suburb | - | 30% houses | 42% |
| Park | - | - | 50% |

The choice for a tile comes from a small hash of the city's id and the tile's position. Without the id, all three retail cities would have the same skyline, because they share one map of districts and roads. The rule does not use the game's random numbers, because that would change the simulation.

**Step 2.** A piece is removed when it touches one of these areas. "In front" means the rows along the two lower sides and the corner between them.

| Around | On its own tiles | In front |
| --- | --- | --- |
| Store | Nothing | Two rows: trees and bushes only |
| Rival | Nothing | Three rows: nothing at all, because one tree can cover the flat marker |

Scenery is worked out in the scene from the snapshot. It is not saved and not part of `CityMapSnapshot`.

### Scenery in the map view

Scenery is a second set of standing pictures, next to the pictures that can be clicked. It differs in five ways:

- **It never takes a click or a hover.** A click goes through it to a store behind it, or else to the ground tile. So a store can also be selected through the tree in front of it.
- **It keeps its painted scale.** The map view stretches the visible part of a building to the width of its footprint. That is right for stores and factories, but the narrow tree would become 168 map pixels high instead of 74, taller than any building. City pieces were all painted at one scale, so the width of the whole file is the width of the footprint. Scenery is therefore not measured when the map starts. That also saves 19 pixel masks that nothing would read.
- **It stays until it changes.** `setPictures` rebuilds every picture for each new snapshot, which is fine for 50 buildings. About 1,000 scenery pieces are only rebuilt when their input changes, not on every game day or selection. See below for what counts as a change.
- **It has its own fade.** Fading changes the strength of the pieces that are there, and rebuilds nothing.
- **It is hidden off-screen.** Each frame the map view compares every piece's picture bounds with the current camera view and hides the rest. This is visibility only; fading still uses alpha.
- **It has its own shadow layer.** `setPictures` clears the shared shadow layer on every snapshot, so city shadows can't live there. The scenery's shadows are only redrawn with the scenery. They are hidden while the city is faded, or they would darken the land colours.

**When the scenery is rebuilt.** The scene compares two things, and keeps them apart:

- **The map itself:** which city, its size and its terrain. This is today's terrain key. A change calls `setMap`, which also resets the camera, so nothing else may go into this key.
- **What stands in the way:** the footprints of the stores and the positions of the active rivals. A change rebuilds the scenery and its shadows, and leaves the camera alone.

Positions matter, not counts or ids. Two new games in Harbor City have the same city, the same `store-1` and the same rival ids, but on other tiles.

Stores and scenery share one draw order, so a store is correctly in front of one building and behind another. Buildings cast the shadow that factories have. Trees don't.

### Stores, rivals and activity

- Stores use the placement and picking rules for buildings from SERP-57. The bobbing goes away.
- A rival is today's orange marker, drawn as a flat disc on its tile, half a tile wide. It lies above the ground, the roads and the land colours, and below all shadows and pictures. A player's own store can stand in front of it. The ticket allows that.
- The marker's size is one shared value. The scene draws with it, and the test for hidden rivals measures with it, so the two can't drift apart.
- The activity ring is the same as on the industry map, without a material picture.
- Hover and selection use the shared outlines, also around a whole store.

### Placing a store

- The city fades to about 13%, as in the mockup. At the 50% that factories use, downtown is still too busy to read the colours of the land.
- Stores turn half see-through, as the ticket says. The mockup keeps them solid. They keep today's teal outline, because a half see-through picture does not show where the footprint ends. The shared placement module draws it for both maps, in the industry map's teal.
- Valid and invalid land keeps today's colours, with one diamond per tile. A tile is valid when any valid 2×2 site covers it, which is what a click already does. Hover outlines the site that the click will use.
- While placing, every click is the ground tile.

| State | A click or hover means |
| --- | --- |
| Normal | The front-most store under the pointer, also through scenery. Otherwise the ground tile |
| Placing a store | Always the ground tile |
| Inspect land is on | Always the ground tile. A tile of a store opens that store |

Escape and right-click keep today's behaviour on this map: the page handles Escape, and right-click does nothing. So the map view's cancel callback becomes optional, and without one it does not listen for Escape.

### Inspect land

At this angle a store covers land behind it. The tile directly behind it is fully covered by every one of the four storefronts, and the two tiles next to that one by 94% or more. Without help, their demand, rent, foot traffic and customer fit can't be read, because a click there opens the store. The flat map shows them today.

The answer is the one that Show tracks gives on the industry map: an on/off button that makes the pictures see-through and lets clicks pass.

- **While it is on:** the city fades as it does while placing. Stores turn half see-through with their teal outline. There are no valid and invalid colours. A click or tap opens the card of the ground tile and never builds anything. Time keeps running.
- **A store's own tiles still open the store,** as on the flat map. Only the part of the picture that reaches over other land lets the click through.
- **Where:** in the place of Show tracks, on the shops map only, and only when the city has a store. It hides when Show tracks would: while something is placed, while the build tray or the goals are open, and on a phone while a drawer covers its place.
- **Look:** the same button as Show tracks, with the existing `footsteps` icon and `aria-pressed`. The label is translated in all three languages: "Inspect land", "土地を調べる" and "查看土地".
- **State:** off at first, and turned off when a placement starts and when a game is loaded or restarted, like Show tracks. The map session keeps it as its own flag beside `showTracks`, so the industry map does not change. It is not saved.

Normal clicks stay as they are: the roof selects the store.

### Camera

The map view's rules apply as they are: zoom limits, first view, the player's own view kept, and the frame margin. The first view centres on the first store, or on the middle of the city when there is none.

### Canvas attributes and tests

- Existing attribute names stay, among them `data-store-marker-mode`, `data-terrain-base-sprite-count` and `data-terrain-feature-sprite-count`, which E2E tests read.
- The old tree count, `data-terrain-decoration-sprite-count`, goes. Two attributes are new: `data-city-scenery-count` and `data-city-scenery-faded`.
- The shops canvas now also says `data-map-projection="isometric"`, so the flat branch in the click helper goes away.

## Speed

A throwaway page with the real `mapView.ts`, Phaser 4.1.0, the real pictures, 2,688 ground tiles and 945 city pieces. It ran in headless Chromium without a graphics card, at 390×844, fully zoomed out, with the processor slowed down 4 times:

| Setting | Draw calls per frame | Time to prepare a frame, middle value |
| --- | --- | --- |
| No city, `maxTextures: 1` | 574 | 9.3 ms |
| City, `maxTextures: 1` | 1,371 | 17.3 ms |
| City, `maxTextures: 1`, ground grouped by picture | 809 | 13.7 ms |
| City, Phaser's default | 7 | 8.3 ms |

- **The black triangles are back with Phaser's default**, for example in the mall paving at zoom 0.83. So the shops map needs `maxTextures: 1` too.
- 30 frames per second leaves 33 ms for a frame, so the grouped version fits on the processor side. The page drew the building shadows, but left out road connectors and the graphics card's own time, so the PR still has to measure the real map.
- If the real map is too slow, thin out the trees first, as the ticket says. Trees are about 400 of the 1,000 pieces. If that is not enough, pack the city pictures into one texture when the map starts, because the cost follows the number of draw calls. Don't build either one in advance.

## Tried before writing this

The same page also showed:

- The layout rule gives 975 pieces in the starter city: 64 large buildings, 515 small ones and 396 trees. That matches the ticket's estimate. The trial left out the small campus buildings.
- The look matches the mockup, with districts that are easy to tell apart.
- A store downtown removes 7 pieces in the middle case and 13 at most.
- Building the whole set takes about 4 ms on the container's processor without the slowdown. That is fine when a store opens, and a waste on every game day.

## Trade-offs

- **One more button** instead of a hidden gesture such as a long press. It works the same with mouse and touch, players know it from the industry map, and it reuses the see-through path that is already there.
- **Clicks pass through scenery** instead of stopping at it. A click on a tree or roof that covers part of a store selects the store. The ticket only promises this for the visible part. This is simpler, and kinder to the player, than scenery that blocks.
- **Bare ground in front of stores and rivals.** Removed buildings are not replaced by trees. That would be a third step, and the open ground makes stores stand out.
- **Rules for districts live in code**, not in a data file. There are three retail cities and seven districts.
- **The scene is rewritten in one PR.** The flat and the angled map can't share a scene, and the ticket wants no fallback.

## Deleting the old art

17 files in `static/assets/game/terrain/` go: 6 residential, 3 downtown, 3 mall and 3 campus tiles, the commercial tile and the old tree picture. `industrial-tile.png` stays, because the industry map draws it.

The folder is stored with DVC. Deleting files changes its pointer, and the new pointer must be pushed to Drive **before** the Git push, or CI can't restore the folder. Cloud threads can only read that storage. So this step needs a machine with write access and the owner's go-ahead to use the saved login.

`build` stops when the files and the pointer don't match, and the E2E tests build first. So the work is split inside the one PR:

1. **Code, on any machine:** nothing refers to the 17 files any more, and the tests say so. The files stay in the folder, so the pointer still matches and every suite can run.
2. **Last commit, on a machine with write access:** delete the files, update the pointer and push it. This commit also adds a test that compares the `terrain` folder with the registered art, as the `city` folder already has. It would fail before the files are gone, and it stops leftovers later.
