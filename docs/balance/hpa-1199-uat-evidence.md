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
| Final-review fix waves (route state-machine + UI; no simulation, scenario, persistence or balance module changed — `git diff --name-only 2bba5835..6f2d24f8 -- src/lib/game src/lib/scenarios src/lib/persistence src/lib/assets tests/balance` is empty — so all measurements above remain valid) | `70240615` (startup adoption reset at publish time — route state-machine logic, not UI-only), `6f2d24f8` (stock modal tab row), final-review round 2 `fe074f59` (late-autosave adoption guard in `gameRouteController.ts`; rerun coverage in §8) | `git rev-parse` |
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

Per-archetype claim-day p10 / median / p90 with reach (n/50), base → head — every cell derived read-only with the project's own
`quantile` helper (`tests/balance/progressionCalibration.ts`; script and raw output: `task-16-artifacts/per-archetype-percentiles.{ts,md}`):

| Archetype | Side | T1 local-shop | T2 neighborhood | T3 regional | T4 multi-city | T5 market-leader |
| --- | --- | --- | --- | --- | --- | --- |
| convenience | base | 177/239/327 (34/50) | 202/274/358 (18/50) | 202/274/358 (18/50) | — (0/50) | — (0/50) |
| convenience | head | 108/111/112 (42/50) | 108/120/145 (42/50) | 108/120/145 (42/50) | — (0/50) | — (0/50) |
| boutique | base | 30/30/45 (50/50) | 43/43/50 (50/50) | 197/211/253 (42/50) | 197/211/253 (42/50) | 227/241/283 (41/50) |
| boutique | head | 17/17/18 (50/50) | 17/17/18 (50/50) | 162/162/226 (50/50) | 162/162/226 (50/50) | 192/192/256 (50/50) |
| electronics | base | 48/49/60 (50/50) | 57/57/270 (50/50) | 140/169/295 (50/50) | — (0/50) | — (0/50) |
| electronics | head | 19/19/23 (50/50) | 22/22/29 (50/50) | **165/239/341 (45/50)** | 232/239/246 (32/50) | 262/269/276 (32/50) |
| grocery | base | 79/86/150 (50/50) | 85/145/267 (48/50) | 85/145/267 (48/50) | — (0/50) | — (0/50) |
| grocery | head | 45/46/56 (50/50) | 50/50/56 (50/50) | 50/50/56 (50/50) | 288/288/329 (12/50) | 318/318/353 (11/50) |

Reading the tails: electronics T3 is the one regression (p90 295 → 341, reach 50 → 45); boutique T1/T2 compress to a 1-day p10–p90 band
(17–18d) on head, i.e. the early ladder is effectively deterministic for that archetype; convenience's T1–T3 p10/p90 collapse to a
~37-day band (108–145d); **16 of the 42** head convenience runs that reached T3 claimed all three tiers on the same day, while the other 26
took at least eight days from T1 to T3 (computed read-only from `head-final/progression.json.json` `runs[].claims`).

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
tier-1 non-decorative bound (max < 70,000) holds on both sides, so none of the 200 measured idle runs on either side reached progression within the 365-day measurement window.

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
`base-final`/`head-final/balance.json.md`) — i.e. the idle bots' cash generation changed too, not just their inventory valuation input. The second
idle lever is the bounded morale pull (see §6): base-side store morale decays to 0 ⇒ the staff-limit morale factor in `resolveStaffLimit` reads
×(0.72 + 0/220) = ×0.72, head-side morale converges to ≈73 (the task-10 fixed point) ⇒ ×1.05 — ≈ +46% sales capacity per store
(`src/lib/game/simulateDay.ts:552`, morale factor at `:570`), so idle stores clear the positive-window bar more often even without hiring.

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
this branch (no further stock retuning is in scope here — see Section 6). **UAT #1 is therefore only partly fixed**, and the 16/28 figure is the
`da4b4a19` checkpoint measurement — it was **not** re-measured at the final head (the final-head rerun re-verified the `< 20` pin as a pass/fail
gate only; see the unit-economics bullet above).

## 6. Honest assessment

Disclose regressions; HPA-1147 economics are not smuggled into this PR. The UAT fixes themselves are behavior/UI corrections, but the branch also
carries an economy shift that **three levers jointly produce** — the effects are **not separated on a matched harness** — and the measurements
above show it re-paced progression materially:

- T1/T2 claim-day medians now land at day **23** (T1) and **29** (T2) — p10 17 (base medians: 58 and 57) — substantially earlier;
- T4/T5 reach roughly doubles (42→94 and 41→93 of 200);
- boutique (−$26,040 → +$1,179,147 median) and electronics (−$51,464 → +$199,504 median) had **median final cash turn positive**; the
  negative-run total falls 189/200 → 120/200;
- while convenience (−$17,773 → −$38,286 median) and grocery (−$39,320 → −$86,773 median, with median store count rising 3 → 9 at deeper
  negative cash) get **worse**, and pacing worsens (10.23 → 17.46 peak book-value median ratio, FAIL on both sides).

The three levers jointly (decomposition caveat below):

1. stock defaults 70/25/90 → 150/75/150 (`src/lib/game/stock.ts`, Task 9);
2. the bounded morale pull: base-side stores decay to morale 0 ⇒ `resolveStaffLimit`'s morale factor reads ×(0.72 + 0/220) = ×0.72
   (`src/lib/game/simulateDay.ts:552`, factor at `:570`); head-side morale converges to ≈73 (task-10 fixed point) ⇒ ×(0.72 + 73/220) ≈ ×1.05 —
   ≈ +46% sales capacity per store;
3. `hireCandidate` auto-assignment to the first store short in the hired role (this branch's UAT staffing fix; `src/lib/game/staffing.ts`,
   pinned in `staffing.spec.ts:252`).

These effects are **not separated on a matched harness**: the stock-only checkpoint `da4b4a19` measured pacing 19.78 on the *older* harness
(`task-9-artifacts/retuned-head/progression.log:17`) vs the final 17.46 on the corrected harness (`head-final/progression.log:17`), so that gap
is not a clean stock-only attribution — the joint shift is what Sections 2–5 record.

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
| — | Finding-5 fix-round-1 re-check: stock table in populated state | (same Finding-5 references) | `stock-populated-1440.png`, `stock-populated-800-scrolled.png` | receipt checks PASS; the tab/heading overlap seen here is CLOSED by fix B (`6f2d24f8`) — see next row |
| — | Populated stock modal after fix B (final-review item) | `stock-populated-1440-tab-overlap-crop.png` (pre-fix) | `task-16-artifacts/visual/stock-populated-1440-after-fixB.png`, `stock-populated-800-scrolled-after-fixB.png` | PASS — tab row full height above a fully legible heading; STATUS/LATEST receipts readable |

## 8. Acceptance status

Server suite (full `--project server` run at `2bba5835`, `acceptance-server.log`):

```text
 Test Files  144 passed (144)
      Tests  4425 passed (4425)
```

Client unit suite (`--project client`) at runtime head `2bba5835`: **4 files failed / 75 passed; 11 tests failed / 1151 passed** (779 s at load ≈ 10;
`task-16-artifacts/acceptance-client.log`). All 11 failures are time-budget failures (10 × the repo's 10 s default `testTimeout`, 1 × 120 s) with **zero
assertion failures**. Classification by isolated rerun of the 4 failing files (`client-failures-isolated.log`: **12 failed / 47 passed (59)** at load 12)
against a **pinned-base control with the identical 4 files** (`client-failures-isolated-BASE-CONTROL.log`: **12 failed / 37 passed (49)** at load 15–19):
**11 of the 12 failing cases overlap** (the `saveUi` ×8 "preserves the mounted route" family, `mapSession` :715/:750 and `RouteHeaderPage` :86); the
head-only case is the 120 s `simulationClock` timeout, the base-only case a second `RouteHeaderPage` timeout (:55 focus restore) — the two trees fail
at a similar **count** (12 vs 12; rates 20.3% of 59 vs 24.5% of 49 — not identical) with the same dominant 10-second-timeout family of heavy
mounted-route specs on this shared 4-core VM, though not an identical case list. The one
assertion regression this branch did introduce (the Task 16a startup adoption pause) is closed — `simulationClock.svelte.spec.ts` passes 17/17 in
quiet runs. A fully green client run requires a quiet runner or CI; it is **not** claimed here.

Full E2E suite (`bun run test:e2e`, standard config) at runtime head `6be2161a` (= `2bba5835`
runtime; the later commits `70240615` and `fe074f59` are route state-machine logic — rerun coverage below): raw full run **85 passed / 18 failed of
103** in 1.2 h at load 15–22 (`task-16-artifacts/acceptance-e2e.clean.log`), including **3 passing probe cases from 2 untracked files**
(`.strip-geometry.e2e.ts` ×2, `.visual-stock-fix5.e2e.ts` ×1) — the tracked suite is **82 passed / 18 failed of 100**, up from
47/52 before the Task 15 clock/selector/strip fixes. **All 18 are time-budget failures (45/60/90/120 s); no behavioral assertion failed in any run.**
Classification (`e2e-rerun-batch{1,2,3}.log`, load 7–12): **14 of 18 pass in isolation.** The 4 that persist were then run alone with per-step
timing on head AND on a pinned-base copy at matched load (`fixD-*.log`), and **fail identically on base**:

| Test (budget) | head | pinned base 0c7f815 | Verdict |
| --- | --- | --- | --- |
| `sandbox opening guidance … re-arms on load` (60 s) | timedOut 63.98 s / 63.79 s | timedOut 63.80 s / 63.92 s | pre-existing budget edge |
| `player can switch to the industry city map and back to retail` (60 s) | failed 63.3 s / 63.3 s | timedOut 62.9 s / failed 62.0 s | pre-existing budget edge |
| `player upgrades a store from the tile inspector` (45 s) | timedOut 48.4 s (46.5 s prior) | timedOut 47.1 s | pre-existing budget edge |
| `rail-fed production connects two industrial buildings` (90 s) | timedOut 93.6 s | timedOut 93.4 s | pre-existing budget edge |

Step profiles match head ↔ base: no single stalled step — dozens of 1–5 s browser round-trips under software rendering that sum past the budget
(the base guidance run contains a 19.7 s clock step). The full run's "Upgrade click waiting for stable" was budget expiry, not a layout
oscillation (trace step list shows ordinary click durations). **14 of the 18 pass in isolation; the 4 that persist reproduce on the pinned base at
matched durations; no behavioral assertion failed in any run.** No global timeout was
raised and no `test.slow()` was applied to these four: they fail on the pinned base too, so re-budgeting them is outside this PR's scope; a fully
green E2E run needs a quiet runner or CI and is **not** claimed here.

Plan deviation (disclosed, controller ruling): the E2E browser walk ("sandbox live walk") does not exercise a Lean/Deep refill quantity change, the
forecast/planner readout under policy switch, filling the post-upgrade staffing gap, or morale. That agreement is instead pinned as a pure-function
property at identical quantities (19/25/31 = Lean/Par/Deep effective refill targets) in the retailSupply/placement/supplyPlanner specs
(`retailSupply.spec.ts:1145–1146`, `placement.spec.ts:955`, `supplyPlanner.spec.ts:359–374`); `src/routes/stockPolicyParity.spec.ts` separately pins
threshold parity across alerts, navigation and refill (Lean 30/75, Par 40/100, Deep 50/125).

Re-verification at the final head after the route-logic commits (`70240615`, round-2 `fe074f59`): the startup client subset
(startupResumePage, routeLocale, saveUi, simulationClock, page; `--no-file-parallelism`, load 17–20) passed **83 / 93** with 10 load-driven timeout
failures and zero assertion failures (startupResumePage, routeLocale and page passed fully), and the 4-case E2E subset `startup autosave resumes|UI
comparison restores|sandbox live walk|scenario hire dispatches` recorded **3 passed / 1 failed** (`r2-e2e-subset.log`; the one failure is a 60 s
load-timeout in "UI comparison restores", zero assertion failures); that case then passed on an immediate unlogged retry — so 4/4 only with that
retry counted, and the retry log was not retained.

Task 16a regression, found and fixed: Task 14 had added a "a game appearing while none was active starts PAUSED" rule to the page's
`synchronizeControllerState`, which also fired on the very first publication of a direct sandbox load or scenario start — freezing the simulation
clock at startup (`simulationClock.svelte.spec.ts` failed 5/11 in isolation on HEAD — **3 assertion failures + 2 timeouts** (one 120,000 ms test
timeout, one `locator.click` timeout), not five pause assertions (`task-16-artifacts/simclock-isolated.log`) — and 11/11 on pinned base). The fix
(commits `ab235a7d`, then `2bba5835`) scopes the pause to startup adoption only, via a new `GameRouteControllerState.startupAdoptedGame` flag set
by the two initialize adoption paths and cleared by explicit user selection. Retained coverage splits by pause path: `startupResumePage` asserts
the startup-adoption pause/resume path, while `routeLocale` checks day stability after an explicit pause (its specs pause via the Space shortcut;
task-16-report Finding 4).

Final-review fix wave (after the whole-branch review): two further must-fix items were closed. **A** — a late save-summary read could still
re-pause the clock, clear selections and cancel construction on the *same* adopted game after the player had already pressed Resume
(`+page.svelte` `.then` callback ran `resetViewStateAfterLoad()` when the flag had not been cleared). Fixed in `70240615`: the startup view
reset now runs synchronously at adoption time inside `synchronizeControllerState`, and the initialization callback is metadata-only plus the
read-only `ui-comparison` highlight; the page's `startupAdoptedGame` mirror was deleted (net simplification). Covered by a mounted
deferred-summary test (adopt → pending summary → Resume → summary resolves → clock still armed, view intact); `simulationClock` 17/17.
**B** — the populated stock modal overlapped at 1440 px: under the modal's `max-height` deficit the tablist grid row collapsed to 1 px and the
tab buttons painted over the "Store #1 stock" heading (measured: buttons to y≈266 vs heading glyphs y 251–261). Root cause: the grid declared
two fixed tracks and one flexible track for four children, so the tablist landed in the flexible track. Fixed in `6f2d24f8` with one declaration —
`grid-template-rows: auto auto auto minmax(0, 1fr)` — so only the panels body absorbs the height deficit; mounted layout test RED→GREEN
(`StoreDetailModal` 21/21). Re-captured after the fix at 1440 px populated: the tab row is a full-height band above a fully legible heading
(`task-16-artifacts/visual/stock-populated-1440-after-fixB.png`; pre-fix overlap crop retained at
`task-15-artifacts/visual/stock-populated-1440-tab-overlap-crop.png`). The earlier caveat below is therefore superseded for the populated modal.

Superseded caveat (kept for traceability): the fix-round-1 populated stock-table capture passed its receipt checks (STATUS chip agrees with the
stockout stamp, LATEST receipts readable) but showed the populated-modal tab/heading overlap that fix B above closes — measured in
task-15-report's Finding-5 re-check and left out of scope there (task-15-report, Finding-5 section and residual note 4).
