# SERP-48 map need bubbles evidence

Screenshots and measurements from the production build, captured 2027-01-02 in headless Chromium with software rendering (SwiftShader, no GPU), on the 56×48 starter city.

- `before/`: both maps before the change (`a97e91c1`), from saves with a low product, a store without workers, a city without a warehouse and a building without a rail link.
- `after/`: the same saves after the change (`e657fca9`; product code unchanged through `84b65a38`).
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
- **Map quality:** no black triangles in the ground in any capture. Draw calls were counted per rendered frame (12 rAF intervals after settling, paused, desktop 1440×900, zoom 0.6) with and without bubbles; see `after/one-time/draw-calls.json`.

  | Shops map, zoom 0.6 | Bubbles drawn | Draw calls per frame (median and mean) |
  | --- | ---: | ---: |
  | Normal view | 2 | 766 |
  | Inspect land on (bubbles hidden) | 0 | 763 |
  | Inspect land off again | 2 | 766 |

  The two bubbles add 3 draw calls in total; the ground and standing pictures are unchanged.
