# SERP-58 angled shops map evidence

Screenshots and speed numbers from the production build, captured 2026-12-31 in headless Chromium with software rendering (SwiftShader, no GPU) on the 56×48 starter city.

- `before/`: the flat shops map before the change (`main` merge base `a146d2dd`).
- `after/`: the angled shops map with scenery, Inspect land and the shared map view.

## Screenshots

- `normal`: 1440×900 and 390×844, first store downtown.
- `selected-store`: store drawer after selecting the downtown store.
- `placing`: store placement, with the city faded and the placement preview.
- `placing-hover`: desktop placement with the pointer over a tile (hover outline).
- `inspect-on`, `inspect-tile`: Inspect land on, and the tile card behind the store (tile 25,18).
- `slab`: desktop and phone views panned to the front map edge, showing the slab edge and dark background.
- `store-and-rival-downtown`: a store and rival marker in downtown.
- `store-drawer-downtown`, `store-drawer-residential`: store drawer ground backgrounds after the change.

## Speed

Method: 390×844, CPU throttled 4×, fully zoomed out at zoom 0.6, mouse dragged continuously for about 4 seconds. `framePrepareMs` is the rAF callback duration (time to prepare a frame), draw calls count WebGL `drawArrays`/`drawElements` calls per frame, and `fps = (frames − 1) / seconds` over the span from the first to the last rAF start.

| Metric                 | Before (flat) | After (angled) |
| ---------------------- | ------------: | -------------: |
| Frames sampled         |            57 |             10 |
| Seconds (first–last)   |        4.2642 |         5.1532 |
| FPS                    |         13.13 |           1.75 |
| Frame prepare median   |       48.70ms |         81.5ms |
| Frame prepare mean     |       51.57ms |         79.1ms |
| Draw calls median/mean |             8 |            915 |

The container has no graphics card, so the plan's ≥30 FPS check on real hardware remains open.

After the first measurement, review added viewport culling for off-screen scenery. A same-method production-preview drag at 390×844 measured median draw calls of 215 at the opening zoom (0.75) and 313 at zoom 0.6 (means 210.7 and 309.8). Frame times in that follow-up run are not comparable because the shared VM was heavily loaded; the draw-call counts are the useful result.

## Other one-time checks

- Determinism: loading the same save twice gave identical city pixels; the only 7 differing pixels were inside the animated time controls.
- Zoom captures at 0.6, 0.83, 1.2, 1.37 and 2.2 showed no black triangles or stripes between tiles.
- Front slab, placement hover, store+rival, drawer backgrounds and Inspect land are shown in the captures above.
