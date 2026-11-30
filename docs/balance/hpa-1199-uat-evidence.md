# HPA-1199 Electronics UAT — Evidence (base vs head)

Status: evidence document for the HPA-1199 electronics-UAT bug-fix branch. Every number below is quoted from the measured artifacts under
`.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/task-16-artifacts/` (and the cited Task 9 / Task 10 / Task 15 / Task 16 artifacts); nothing
is projected or invented, and the few aggregates computed with read-only scripts from the recorded JSON state exactly what was computed. This branch is scoped as a UAT fix; Section 6 discloses that the measured economy moved materially beyond that footprint.

## 1. Scope and identities

| Identity | Value | Verified |
| --- | --- | --- |
| Pinned base commit | `0c7f81507398ffe829878956fcae30f8fdfb0fb8` | `git rev-parse` |
| Head measurement runtime | `777169480b614c3484004d7ec67f48395b35f169` | `git rev-parse` |
| Acceptance/verification runtime (HEAD) | `2bba58350f0246897fd3fac7e38ec42420a8a3bb` | `git rev-parse` |
| Rejected stock interim 550/275/550 (Task 9) | `69336f6e0c6121b8102c35baf771af4eebc25ca2` — historical/harness-mismatched: measured with the older harness (`tests/balance/bots.ts` sha256 `9b66ecf8…`); not a final result (Gate A 2/5, idle tier-1 bound failed) | `git rev-parse` |
| Retuned stock checkpoint 150/75/150 (Task 9) | `da4b4a19f2d041e8efcdedb8cdf2e4af2f15a580` — historical/harness-mismatched: same older harness (`tests/balance/bots.ts` sha256 `9b66ecf8…`); not a final result (Gate A 5/5, pacing FAIL) | `git rev-parse` |
| Measurement harness (8 files) | byte-identical between the base and head runs, e.g. `51afb98b42a59d36ba7370462cbfbd1adf20118dd88578bf6211b14666f75b36  tests/balance/bots.ts` (identical in `base-final/harness.sha256` and `head-final/harness.sha256`, and in the current worktree) | `sha256sum` |

**Harness-correction disclosure.** The base side was not measured from a checkout of the raw base commit: the runtime is `git archive 0c7f815`
plus HEAD's `tests/balance/bots.ts` and `progressionBots.spec.ts` (the corrected harness; `svelte-kit sync` is required for the `$lib` path alias
— the un-synced attempt is preserved as `base-final/balance.failed-alias.log`). With this corrected harness the base reproduces the ticket's
historical reference **exactly**: T3 158/200, T4 42/200, T5 41/200, 189/200 negative runs, electronics median cash −$51,464. The base and head
sweeps are therefore directly comparable, and both sides use the same harness.

**Source identity of the head numbers.** `git diff --stat 77716948..2bba5835 -- src/lib tests/balance` is empty (verified for this document), so
the balance/progression numbers measured at `77716948` describe the same `src/lib` + harness code as the `2bba5835` acceptance run below.

**Intermediate Task 9 stock checkpoints — neither is a final result.** Both were measured mid-branch with the pre-correction harness
(`task-9-artifacts/base-harness.sha256` / `head-harness.sha256` record `9b66ecf8…  bots.ts`) and are kept only to document the retune decision;
their numbers are not comparable to the final Sections 2–3 tables:

- Rejected 550/275/550 interim (`69336f6e0c6121b8102c35baf771af4eebc25ca2`, artifacts under `task-9-artifacts/stock-head/`): Gate A
  **FAIL 2/5** — viability (convenience 1/50, grocery 39/50), managed-vs-idle (convenience 0/50, electronics 0/50, grocery 6/50) and forecast
  (share 42.6%) failed; boundedness and advisor passed (`stock-head/balance.md:28–34`). The idle book-value bound also failed:
  `tier1 non-decorative: false` (idle peak book value max 696,174 ≥ the 70,000 tier-1 target), pacing ratio 40.57 FAIL
  (`stock-head/progression.log:15–17`).
- Retuned 150/75/150 checkpoint (`da4b4a19f2d041e8efcdedb8cdf2e4af2f15a580`, artifacts under `task-9-artifacts/retuned-head/`): Gate A
  **PASS 5/5** (`retuned-head/balance.md:28–34`) but progression pacing failed at peak book-value median ratio **19.78** (FAIL;
  `retuned-head/progression.log:17`). The 150/75/150 defaults are what this branch ships; the final-head remeasurement in Sections 2–3 is the
  authoritative verdict.

Measurement commands (50 seeds `20260501`–`20260550`, 365 days per run):

```sh
bun tests/balance/run.ts --seeds "$(cat .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/task-16-artifacts/seeds.txt)" --days 365 --bots idle,retail-steady,advisor --output <dir>/balance.json
bun tests/balance/progressionRun.ts --seeds "$(cat .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/task-16-artifacts/seeds.txt)" --days 365 --output <dir>/progression.json
bun tests/balance/progressionDiff.ts --base <base>/progression.json.json --head <head>/progression.json.json
bun run test:unit -- src/lib/scenarios/{runtime,capabilities,commandGate,scoring}.spec.ts --run --project server
```

The seed argument is the exact comma list (`20260501` through `20260550`) stored in `task-16-artifacts/seeds.txt`, passed as
`--seeds "$(cat seeds.txt)"` — the CLI accepts no range/ellipsis shorthand. The tool appends `.json` to `--output`, so the commands pass
`--output <dir>/balance.json` / `--output <dir>/progression.json` to produce the recorded `balance.json.json` / `progression.json.json` filenames
(as recorded in `head-final/balance.json.md:6` and `head-final/progression.log:1`).

## 2. Gate A — base and head, side by side (50 seeds × 365 days × 450 runs)

Both verdicts from `base-final/balance.json.md` / `head-final/balance.json.md` (`retail-steady` unless noted):

| Gate A item | Base `0c7f815` (corrected harness) | Head `77716948` |
| --- | --- | --- |
| viability (30d window by day 90) | PASS — convenience 42/50 (84.0%), boutique 50/50 (100.0%), electronics 41/50 (82.0%), grocery 50/50 (100.0%) | PASS — convenience 42/50 (84.0%), boutique 50/50 (100.0%), electronics 40/50 (80.0%), grocery 50/50 (100.0%) |
| boundedness | PASS — max \|cash\| 678,780; max principal 14,000; max cumulative import spend 1,582,909; max waste 5,336u over 450 runs; ceiling 1,000,000,000 | PASS — max \|cash\| 712,757; max principal 14,000; max cumulative import spend 1,595,702; max waste 0u/0 over 450 runs; ceiling 1,000,000,000 |
| managed-vs-idle (d61–90 income, per seed) | PASS — convenience 50/50, boutique 50/50, electronics 50/50, grocery 50/50 (all 100.0%) | PASS — convenience 50/50 (100.0%), boutique 50/50 (100.0%), electronics 46/50 (92.0%), grocery 50/50 (100.0%) |
| forecast (openings within ±25%) | PASS — 716/716/717 eligible openings, share 100.0% (excluded-and-counted: 1 incomplete, 200 idle) | PASS — 646/734/734 eligible openings, share 88.0% (excluded-and-counted: 0 incomplete, 200 idle); electronics 112/150, grocery 101/150 |
| advisor (served-chain composite) | PASS — 50/50 (100.0%); stall windows (informational): 50 construction-sequencing pause days 18–29; 0 repeated unapplied | PASS — 50/50 (100.0%); stall windows (informational): 50 construction-sequencing pause days 18–29; 0 repeated unapplied |
| **overall** | **PASS (5/5)** | **PASS (5/5)** |

**Within-PASS regressions (head vs base).** Three gate items still pass with degraded margins, and the forecast share dropped from 100.0% to
88.0% while remaining above Gate A's single 80% cutoff — `viabilitySeedShare: 0.8` in `tests/balance/measure.ts:634–654` is one shared bar for
viability, managed-vs-idle and forecast (the forecast pass survives only via the global opening pool; electronics 112/150 and grocery 101/150 are
each below 80% individually):

- electronics viability: 41/50 → 40/50 (82.0% → 80.0%, exactly at the threshold);
- managed-vs-idle electronics: 50/50 → 46/50 (100.0% → 92.0%);
- forecast share: 100.0% → 88.0% (716/716/717 → 646/734/734).

**Within-PASS improvement.** Boundedness waste fell from 5,336u (max over 450 runs) to 0u/0 — the stock retune eliminated end-of-cycle waste in
every measured run. Note the boundedness import figure is cumulative import **spend** (the sum of daily `importSpend`, retail + industrial,
`tests/balance/measure.ts:165–166`), not units.

## 3. Progression base → head (200 progression runs + 200 idle controls)

Tier reach and claim-day percentiles (`calibrateTier`, days; from `summary-base-vs-head.md`, quoting p10/median/p90):

| Tier | Base reach | Base claim day p10/med/p90 | Head reach | Head claim day p10/med/p90 |
| --- | --- | --- | --- | --- |
| local-shop | 184/200 | 30 / 58 / 237.7 | 192/200 | 17 / 23 / 111 |
| neighborhood-chain | 166/200 | 43 / 57 / 288 | 192/200 | 17 / 29 / 120 |
| regional-supplier | 158/200 | 120 / 204 / 295 | 187/200 | 50 / 155 / 246 |
| multi-city-operator | 42/200 | 197 / 211 / 253 | 94/200 | 162 / 232 / 288 |
| market-leader | 41/200 | 227 / 241 / 283 | 93/200 | 192 / 262 / 318 |

Per-archetype tier reach and median claim day, base → head (T3 reach/median and T5 reach verbatim from `base-final/progression.log:8–17` /
`head-final/progression.log:8–17`; the remaining cells are computed read-only from the same artifacts' `progression.json.json` `runs[].claims` —
per archetype, the count and interpolated median of the 50 runs' claim days for that tier, since the calibration log prints per-archetype rows
only for T3/T5; computed cells reproduce the log's T3 values exactly):

| Tier | convenience base → head | boutique base → head | electronics base → head | grocery base → head |
| --- | --- | --- | --- | --- |
| T1 local-shop | 34/50 @ 239d → 42/50 @ 111d | 50/50 @ 30d → 50/50 @ 17d | 50/50 @ 49d → 50/50 @ 19d | 50/50 @ 86d → 50/50 @ 46d |
| T2 neighborhood-chain | 18/50 @ 274d → 42/50 @ 120d | 50/50 @ 43d → 50/50 @ 17d | 50/50 @ 57d → 50/50 @ 22d | 48/50 @ 144.5d → 50/50 @ 50d |
| T3 regional-supplier | 18/50 @ 274d → 42/50 @ 120d | 42/50 @ 211d → 50/50 @ 162d | **50/50 @ 169d → 45/50 @ 239d** | 48/50 @ 144.5d → 50/50 @ 50d |
| T4 multi-city-operator | 0/50 → 0/50 | 42/50 @ 211d → 50/50 @ 162d | 0/50 → 32/50 @ 239d | 0/50 → 12/50 @ 288d |
| T5 market-leader | 0/50 → 0/50 | 41/50 @ 241d → 50/50 @ 192d | 0/50 → 32/50 @ 269d | 0/50 → 11/50 @ 318d |

The pooled table above hides a per-archetype regression: **electronics T3 fell 50/50 → 45/50 with median claim day 169 → 239** (the 5 misses
are all `regional-supplier-local-units` blockers, `head-final/progression.log:13`) even though pooled T3 improved (158/200 → 187/200). Head T5
reach is boutique 50/50, electronics 32/50, grocery 11/50, convenience 0/50; base had only boutique 41/50.

Final cash per archetype (p10 / median / p90; negative count; peak book value median; store count median) from `summary-base-vs-head.md`:

| Archetype | Base cash p10/med/p90 | Head cash p10/med/p90 | Base neg | Head neg | Base peak BV med | Head peak BV med | Base stores med | Head stores med |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| convenience | −40,098 / −17,773 / −14,816 | −46,094 / −38,286 / −33,282 | 50/50 | 50/50 | 78,418 | 126,799 | 2 | 4 |
| boutique | −98,119 / −26,040 / +5,371 | +276,623 / +1,179,147 / +1,343,376 | 39/50 | 0/50 | 802,017 | 2,213,431 | 11 | 11 |
| electronics | −96,927 / −51,464 / −29,813 | −54,021 / +199,504 / +403,313 | 50/50 | 20/50 | 233,658 | 1,048,241 | 5 | 11 |
| grocery | −66,936 / −39,320 / −34,124 | −107,827 / −86,773 / −66,589 | 50/50 | 50/50 | 106,868 | 261,581 | 3 | 9 |

Negative-run total: **189/200 → 120/200** (improvement concentrated in boutique 39→0 and electronics 50→20; convenience and grocery stay at
50/50 with deeper median losses).

The summary's `maxLevel` column is a **max across the 50 runs per archetype, not a median** (`summarize.ts` prints
`Math.max(...maxStoreLevel)`). Computed from `progression.json.json` `runs[].maxStoreLevel` with this read-only command:

```sh
bun -e 'for (const s of ["base-final","head-final"]) { const j = JSON.parse(require("fs").readFileSync(`.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/task-16-artifacts/${s}/progression.json.json`)); for (const a of ["convenience","boutique","electronics","grocery"]) { const v = j.runs.filter(r => r.archetypeId === a).map(r => r.maxStoreLevel).sort((x,y) => x-y); console.log(s, a, "median", (v[24]+v[25])/2, "max", v[49]); } }'
```

the median max store level moved convenience **2→2**, boutique **4→4**, electronics **2→4**, grocery **2→3** (the summary's max-of-runs column
reads 2/4/3/2 → 2/4/4/4).

Credit (verbatim from the summary extraction):

- BASE: `{"runsUsingCredit":200,"borrowCount":2520,"totalBorrowed":33187000,"maxSingleBorrow":54000,"borrowCountByClaimsAtBorrow":{"0":855,"1":461,"2":694,"3":267,"4":93,"5":150},"repaidCount":1120,"totalRepaid":7186393}`
- HEAD: `{"runsUsingCredit":200,"borrowCount":2294,"totalBorrowed":36865000,"maxSingleBorrow":79000,"borrowCountByClaimsAtBorrow":{"0":528,"1":178,"2":830,"3":616,"4":96,"5":46},"repaidCount":949,"totalRepaid":4690409}`

Pacing (peak book-value median ratio, `progression.log`): base **10.23 (FAIL)** → head **17.46 (FAIL)**. The pacing gate fails on both sides;
head is further from target.

## 4. Idle negative control — verdict holds

From `summary-base-vs-head.md`: BASE zeroClaim 200/200; peak report BV min/median/max 24,697/36,056/42,218; `tier1NonDecorative=true (max 42218
< 70000)`. HEAD zeroClaim 200/200; peak report BV min/median/max 27,166/45,326/57,807; `tier1NonDecorative=true (max 57807 < 70000)`. The
tier-1 non-decorative bound (max < 70,000) holds on both sides, so no idle bot can reach progression by inaction.

The head's idle peak book value is nevertheless ~37% higher (42,218 → 57,807 max), and `progression-diff-base-vs-head.txt` flags it explicitly:

```text
idle-control mismatch: idle book-value aggregates differ between base and head
idle-control mismatch: tier1NonDecorative idle peak input differs between base and head
require-identical: PASS
```

Qualification: that `require-identical: PASS` is the ordinary diff mode's exit line, not evidence that the sides match — **all 200 progression
pairs differed** (`progression-diff-base-vs-head.txt` lines 1–5: each archetype reports 0 identical, 50 differing), and the PASS follows the two
idle-control mismatch flags immediately above it (lines 26–29).

Explanation: the default stock lot was retuned over this branch (demandWeight ×70 lot / ×90 target → ×150 target with lot = target = 150 and
reorder = 75 in `src/lib/game/stock.ts`), which raises the opening inventory book value of every founded store — idle runs included. The
zero-claim and tier-1 verdicts stand (zeroClaim 200/200 on both sides), but zero claims do **not** by themselves prove the drift is only
opening-inventory valuation: idle runs also gained positive 30-day operating-income windows by day 365 — electronics idle **0/50 → 26/50** and
boutique idle **0/50 → 50/50** (the `positive 30d window by day 365` column of the per-archetype × bot table in
`base-final`/`head-final/balance.json.md`) — i.e. the idle bots' cash generation changed too, not just their inventory valuation input.

## 5. Unit economics, scenario guard, and the stock anchor

- Unit economics: `Test Files  4 passed (4)` / `Tests  63 passed (63)` (`unit-economics.log`, exit 0). This run re-verifies the `< 20` anchor pin at final head via `stockDefaults.spec.ts`; it does **not** print the trace values below.
- Scenario guard: `Test Files  4 passed (4)` / `Tests  168 passed (168)` (`scenario-guard.log`, exit 0).
- Morale (Task 10, `task-10-report.md`, numeric morale trace, seed 424242, convenience, default policy; final values after Task 10's fix round
  widened the pull bound ±2 → ±4): the fully-staffed 60-day path starts at 58, converges to the fixed point **73** by day 8 and holds; minimum
  after day 1 is **62**, so the pinned ≥35 floor holds every day (`task-10-report.md:56`). Adverse cases stay penalized: the poor-morale fixture
  assigns staff morale **20** while the store's own morale starts at 58 and settles at the fixed point **18** (re-pinned path day 9 = 22,
  day 10 = 21; `moralePath[0]` is day 1 in `src/lib/game/simulateDay.spec.ts`; `task-10-report.md:27,57,129`); zero staff decays
  58,48,38,27,16,4,**0** — 58 is day 0, so the first 0 lands on **day 6**
  (`task-10-report.md:56–58`); short staffed holds flat 59 (`task-10-report.md:59`); day-60 policy/clamp endpoints: minimal 58, efficient 73,
  staffing-service 100 (clamp), speed 69, highTouch **77**, mq10 68, mq90 **76** (`task-10-report.md:60,129` — the fix round moved
  highTouch/mq90 off their clamps).
- Whole-run unmet demand (computed read-only from `base-final`/`head-final/balance.json.json` — per archetype, the median across its 50
  `retail-steady` runs of the whole-run `missedDemandShare` / `stockoutShare` columns; the md's aggregate table has no missed/stockout columns):
  missed demand convenience **17% → 6%**, boutique **5% → 3%**, electronics **4% → 2%**, grocery **38% → 10%**; stockout share convenience
  **7% → 3%**, boutique **4% → 2%**, electronics **3% → 1%**, grocery **10% → 2%** — the medians fell from base to final head in every archetype.
- Stock anchor — **Task 9 retune-phase measurement** (Harbor City electronics, seed 20260503, tile `harbor-city-32-20`, 28 days, measured at the
  `da4b4a19` retune checkpoint; source `task-9-retune-report.md` §5; `stockDefaults.spec.ts` trace, pinned `< 20` zero-revenue days):
  `revenue=43952.00 zero-revenue-days=16 imported-units=1232 import-spend=27160.00 stockout-lost-units=2369
  debt-adjusted-cash=44613.00`. Per-archetype anchor zero days at 150: convenience 16, boutique 17, electronics 16, grocery 8 — all under the
  20-day pin.

**Plainly: the shelf is NOT fully fixed.** The retuned store still posts 16 zero-revenue days out of 28 (57% of the pinned window) where the
pre-fix base left 20 and the reverted 550 interim left none. The `< 20` pin is a regression bound, not a fix claim; the residual is inherited by
this branch (no further stock retuning is in scope here — see Section 6).

## 6. Honest assessment

Disclose regressions; HPA-1147 economics are not smuggled into this PR. The UAT fixes themselves are behavior/UI corrections, but the branch also
carries an economy retune (Task 9's stock defaults), and the measurements above show it re-paced progression materially:

- T1/T2 claim-day medians now land at day **23** (T1) and **29** (T2) — p10 17 (base medians: 58 and 57) — substantially earlier;
- T4/T5 reach roughly doubles (42→94 and 41→93 of 200);
- boutique (−$26,040 → +$1,179,147 median) and electronics (−$51,464 → +$199,504 median) had **median final cash turn positive**; the
  negative-run total falls 189/200 → 120/200;
- while convenience (−$17,773 → −$38,286 median) and grocery (−$39,320 → −$86,773 median, with median store count rising 3 → 9 at deeper
  negative cash) get **worse**, and pacing worsens (10.23 → 17.46 peak book-value median ratio, FAIL on both sides).

Gate A passed 5/5 on both sides and the idle-control verdict holds, but progression pacing failed on both sides (peak book-value median ratio
10.23 → 17.46) — a pacing/economy shift well beyond a pure UAT-fix footprint, and it is exactly what the ticket's "economy-number review before
merge" exists to judge. Founding profitability and marginal expansion economics are HPA-1147's scope; no further retuning is proposed or made here.

## 7. Screenshots (Task 15 visual check — 9/9 PASS, plus fix-round-1 Finding-5 captures)

References live under `.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/uat/`; renders under
`.../task-15-artifacts/visual/`. Verdicts are from per-item pixel comparison of reference vs render (task-15-report §1).

| # | UAT item | Reference | Render | Verdict |
| --- | --- | --- | --- | --- |
| 1 | Accessories chain header icon showed a purse (`accessories.png` duplicated `fashion-accessories.png`) | `bug4-product-chains-purse.png`, `bug4-sprite-sheet.png` | `product-chains-accessories-1440.png` / `-800.png` — colorful accessory crates, no purse | PASS |
| 2 | Stock table: contradictory "Healthy" vs stockout stamp; LATEST column cut off at 1440 | `bugs1-6-stockout-healthy-latest.png` | `stock-status-1440.png` — chip agrees with stamp, LATEST fully visible; at 800 (`stock-status-800.png`) STATUS/LATEST sit in the table's `overflow-x: auto` region, scroll-reachable (note kept, no fix) | PASS at 1440 |
| 3 | Industry inspector eyebrow overlaps two-line title | `bug7-inspector-eyebrow.png` | `industry-inspector-1440.png` / `-800.png` — eyebrow on its own line | PASS |
| 4 | Quick filters / material header | (bug4 attachments) | `product-chains-overview-1440.png`, `industry-build-menu-1440.png` — nothing clipped/overlapping | PASS |
| 5 | Live staff warnings (0% coverage store said "No current warnings") | `bug5-store-no-warnings.png` | `stores-warnings-1440.png` / `-800.png` — red "Store #1 is short 1 general staff" | PASS |
| 6 | Candidate label | (bug5 context; T13 disambiguation) | `staff-candidates-1440.png` / `-800.png` — name / role / `Hire $/mo`, no ID suffix, nothing clipped | PASS |
| 7 | Logistics untranslated in JA / zh-Hant | `bug9-logistics-zh-hant.png` | `logistics-zhhant-1440.png` / `-800.png`, `logistics-ja-1440.png` / `-800.png` (+ menu/control-desk/industry-header JA/zhhant captures) — fully translated | PASS |
| 8 | Neutral Saves | (no dedicated reference) | `saves-1440.png` / `-800.png` — plain neutral panel, nothing clipped | PASS |
| 9 | Challenge-results hierarchy; terminal results separated from founding | `bug13-results-dialog.png` | `challenge-results-1440.png` / `-800.png` — eyebrow → subtitle → headline → medal/points → objective cards, uniform dark scrim | PASS |
| — | Finding-5 fix-round-1 re-check: stock table in populated state | (same Finding-5 references) | `stock-populated-1440.png`, `stock-populated-800-scrolled.png` | captured — receipt checks PASS; pre-existing tab/heading overlap remains (see Section 8) |

## 8. Acceptance status

Server suite (full `--project server` run at `2bba5835`, `acceptance-server.log`):

```text
 Test Files  144 passed (144)
      Tests  4425 passed (4425)
```

Client unit suite: `<!-- ACCEPTANCE: controller fills after final run -->`

Full E2E suite: `<!-- ACCEPTANCE: controller fills after final run -->`

Task 16a regression, found and fixed: Task 14 had added a "a game appearing while none was active starts PAUSED" rule to the page's
`synchronizeControllerState`, which also fired on the very first publication of a direct sandbox load or scenario start — freezing the simulation
clock at startup (`simulationClock.svelte.spec.ts` failed 5/11 in isolation on HEAD — **3 assertion failures + 2 timeouts** (one 120,000 ms test
timeout, one `locator.click` timeout), not five pause assertions (`task-16-artifacts/simclock-isolated.log`) — and 11/11 on pinned base). The fix
(commits `ab235a7d`, then `2bba5835`) scopes the pause to startup adoption only, via a new `GameRouteControllerState.startupAdoptedGame` flag set
by the two initialize adoption paths and cleared by explicit user selection. Retained coverage splits by pause path: `startupResumePage` asserts
the startup-adoption pause/resume path, while `routeLocale` checks day stability after an explicit pause (its specs pause via the Space shortcut;
task-16-report Finding 4).

Caveats carried from Tasks 15/16: the fix-round-1 populated stock-table capture passed its receipt checks (STATUS chip agrees with the stockout
stamp, LATEST receipts readable) but still shows the **pre-existing populated-modal tab/heading overlap** — the "Store #1 stock" heading renders
inside the tab row's band (tablist row compressed to 1 px; tab buttons paint to y≈266 vs heading glyphs y 251–261) — measured in
task-15-report's Finding-5 re-check and left pre-existing/out of scope there (task-15-report, Finding-5 section and residual note 4).
