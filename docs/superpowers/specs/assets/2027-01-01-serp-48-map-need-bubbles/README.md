# SERP-48 map need bubbles evidence

Screenshots and measurements from the production build, captured 2027-01-02 in headless Chromium with software rendering (SwiftShader, no GPU), on the 56×48 starter city.

- `before/`: both maps before the change (`a97e91c1`), from saves with a low product, a store without workers, a city without a warehouse and a building without a rail link.
- `after/`: the same saves after the change (`9d61125a`, including the full-texture frame fix for bubble pictures).
- `after/one-time/`: zoom, overlapping-building and draw-call captures from the one-time checks.

## Fixtures

All captures start from a save with the simulation paused on day 1 and the opening guidance dismissed.

- Shops (`before`/`after` shops): Harbor City with store-1 (`store-stock`, the first product emptied) and store-2 (`store-understaffed`, no workers).
- Industry (`before`/`after` industry): Industry City with a packaging plant at 27,10 (`industry-rail-disconnected`) and a snack factory at 33,12 (`industry-warehouse-missing`).
- Industry overlap (`after/one-time/industry-overlap.jpg`): packaging plant at 28,10 and snack factory at 30,12, one behind the other.

## Screenshots

- `shops-1440x900.jpg`, `shops-390x844.jpg`: both need bubbles (produce and workers) over their stores on the shops map.
- `industry-1440x900.jpg`, `industry-390x844.jpg`: the rail and warehouse bubbles over their buildings on the industry map.
- `after/one-time/zoom-{0.6,1.2,2.2}.jpg` and `zoom-…-crop.jpg`: one shops bubble at the three zooms, with a 140×130 crop around the card.
- `after/one-time/industry-overlap.jpg`: two factories one in front of the other; each card is whole.
- `after/one-time/shops-0.6-bubbles.jpg`: the zoomed-out shops map used for the draw-call count.

## One-time checks

- **Zoom:** the red card border spans x=48–91 in each 140×130 crop, 44 pixels wide at zoom 0.6, 1.2 and 2.2. The picture is recognizable in each. The earlier mockup let the card grow a little with zoom; the design fixed it at 44 screen pixels.
- **Visual parity with `need-bubbles-shops.jpg`, `need-bubbles-industry.jpg` and `need-bubbles-phone.jpg`:** the card is cream with rounded corners, a red border and a small tail pointing down at the roof, with the product, people, rail or warehouse picture inside. Differences: our saved games put needs over different stores/buildings (the shops save also has a people bubble on store-2; the industry save has a rail bubble on the plant and a warehouse bubble on the snack factory rather than the mockup's factory-blocked examples), and the alert column matches those saves. The city pieces sit in the same place where the same save is used.
- **Never hidden:** the shops capture shows a street store surrounded by taller buildings; both cards are whole. In `industry-overlap.jpg` the front factory covers part of the back one; both cards are whole.
- **Map quality:** no black triangles in the ground in any capture. Draw calls were counted per rendered frame (12 rAF intervals after settling) at desktop 1440×900, paused, zoom 0.6, in `after/one-time/draw-calls.json`.

  Isolated bubble comparison: the baseline build `a97e91c1` (no bubble code) and the final build were loaded with the same save, same camera attributes (`view-x -1037.6667`, `view-y 62.0000`, `view-width 2400.0000`, `view-height 1500.0000`, `zoom 0.6000`) and the same pause state, normal view only.

  | Shops map, zoom 0.6 | Bubbles drawn | Draw calls per frame (12 intervals, all equal) |
  | --- | ---: | ---: |
  | Baseline `a97e91c1` (no bubbles) | 0 | 763 |
  | Final build | 2 | 766 |

  The two bubbles add 3 draw calls per frame in total.

  A second measurement on the final build toggled **Inspect land**: 766 calls with bubbles, 763 with Inspect land on (bubbles hidden) and 766 after turning it off. Inspect land also fades scenery and stores, hides scenery shadows and draws occupied outlines, so that 766/763 difference is between display modes, not an isolated measure of the bubbles; the baseline/final comparison above isolates the bubbles.
