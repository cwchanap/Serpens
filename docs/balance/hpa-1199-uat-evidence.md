# HPA-1199 Electronics UAT — Evidence (base vs head)

Status: evidence document for the HPA-1199 electronics-UAT bug-fix branch. Every number below is quoted from the measured artifacts under
`.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/` (plus the cited Task 9 / Task 10 / Task 15 artifacts for historical checkpoints and screenshots); nothing
is projected or invented, and aggregates computed with read-only scripts from the recorded JSON state exactly what was computed. This branch is scoped as a UAT fix; Section 6 discloses that the measured economy moved materially beyond that footprint.

## 1. Scope and identities

This document was regenerated after the final review found pre-rebase, non-ancestor SHAs in the previous version. Every commit cited below is
an ancestor of the branch head (`final-review-artifacts/identity-verification.txt`); no measured number is carried forward merely by relabelling
an old SHA.

| Identity | Value | Verified |
| --- | --- | --- |
| Pinned base commit | `0c7f81507398ffe829878956fcae30f8fdfb0fb8` | ancestor of HEAD |
| Corrected bot-harness commit | `a710ea817d4491d11184e52b51114909eb38c27e` | ancestor of HEAD |
| Rejected interim stock checkpoint 550/275/550 | `fb6221d7930003bd1d9d82c1fe1db4c2d6252d44` — historical only; superseded because its Gate A/economy result failed | ancestor of HEAD |
| Shipped stock retune 150/75/150 | `18dbfd21cf505bf11fa0498a1b4584187168b802` | ancestor of HEAD |
| Game/balance input boundary | `aa3bd06a452b8aac5d0398b15db5e000ca7deba0`; `git diff --name-only aa3bd06a..b0ddde0f -- src/lib/game tests/balance src/lib/scenarios src/lib/persistence src/lib/assets` is empty | `final-review-artifacts/identity-verification.txt` |
| Final measurement runtime | `b0ddde0f71fa181d0ee54d157379f03ae5fa4341` (`fix(route): close startup save-read and scenario adoption edge cases`) | ancestor of HEAD; HEAD when measured |
| Route fix waves after the measured game-input boundary | `16a52e98bc046fb88cfac180bd6196872f93af80`, `f2a24be9ec875d3f33c8b5b1a1ad14911b8fed20`, `b0ddde0f71fa181d0ee54d157379f03ae5fa4341`; these touch route/UI/i18n/persistence-facing tests only, not `src/lib/game` or `tests/balance` | `git show --name-only` |
| Earlier final-review fix waves | `600da75e56c0d26f0bebec5b048f660ab542ef8e` (startup adoption reset), `773dac35d23d9f73ab273cb5075fe951b7dcf9a0` (stock modal tab row), `3e6441a3faa0cf66ade7cfe2a88916044cb0e280` (late-autosave adoption guard) | ancestors of HEAD |
| Measurement harness (8 files) | byte-identical between the reconstructed base and head runs; `tests/balance/bots.ts` sha256 is `f74db3a10ad9221ab283487b96b68a40066a89ade371436fb75f31adcb4e4d51` | `final-review-artifacts/base/harness.sha256`, `final-review-artifacts/head/harness.sha256`, `diff` exit 0 |

The evidence/comment refresh that lands after `b0ddde0f` is expected to touch only this document and comments in `stock.ts` /
`stockDefaults.spec.ts`; it does not change simulation or harness behavior, so `b0ddde0f` remains the measured runtime identity.

**Harness-correction disclosure.** The base side is not a raw checkout execution: it is `git archive 0c7f815` plus HEAD's corrected
`tests/balance/bots.ts` and `tests/balance/progressionBots.spec.ts`. The other six harness files are already byte-identical between base and
HEAD. No `src/lib/game` file is copied into the base tree. This makes the before/after comparison use the same corrected harness while keeping
the pinned base simulation runtime.

The eight byte-identical harness hashes are:

```text
baa8f43abb796d64d0531f0407fb2ed220fa4fd838437a273a6749f7b7a81036  tests/balance/run.ts
e28259d65be9ca07988fd7081edfa20f9f334a7e33518fe045aa4709afc67fd9  tests/balance/measure.ts
f74db3a10ad9221ab283487b96b68a40066a89ade371436fb75f31adcb4e4d51  tests/balance/bots.ts
9a154de0b48cc93e56cc4360f2883e25407fb7388f8596cb93075b1d4b7b666a  tests/balance/progressionRun.ts
ead8c827198c14fbe2cbad0eabf12b02e07b2124508480f98787027e2f838127  tests/balance/progressionCalibration.ts
43e7d5ae4a80d6a87a3b9aca130fe8b46fd38039695c13049adb3fd1c5dc32c7  tests/balance/progressionClaimTrace.ts
505549a74f5a38d0caa4bf69455ed556f75ee77da5a1c6370486030656b7ba03  tests/balance/progressionDiff.ts
b5875cfe2ee6506cf34b616376f704d8cdde3423f92d36cce84b33f0fdd5e63f  tests/balance/progressionBots.spec.ts
```

**Measurement artifacts.** New artifacts live under
`.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/` (`base/` and `head/`). Older task directories remain useful for
screenshots and task notes, but their pre-rebase measurement SHAs are not cited as source identities here.

Measurement commands (50 seeds `20260501`–`20260550`, comma list stored in `final-review-artifacts/seeds.txt`; 365 days per run):

```sh
bun run balance --seeds "$(cat .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/seeds.txt)" --days 365 --bots idle,retail-steady,advisor --output .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/head/balance
bun tests/balance/run.ts --seeds "$(cat .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/seeds.txt)" --days 365 --bots idle,retail-steady,advisor --output <workspace>/final-review-artifacts/base/balance   # from the reconstructed base tree
bun tests/balance/progressionRun.ts --seeds "$(cat .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/seeds.txt)" --days 365 --output <side>/progression   # once in each tree
bun tests/balance/progressionDiff.ts --base .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/base/progression.json --head .superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/head/progression.json
```

The sweep CLIs append `.json`/`.md` themselves, so the outputs above are exactly `balance.json`, `balance.md` and `progression.json` — unlike
the previous document's accidental `.json.json` names.

## 2. Gate A — base and head, side by side (50 seeds × 365 days × 450 runs)

Both verdicts from `base/balance.md` / `head/balance.md` (`retail-steady` unless noted):

| Gate A item | Base `0c7f815` (corrected harness) | Head `b0ddde0f` |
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

Tier reach and claim-day percentiles (`calibrateTier`, days; from `summary-final-review.md`, quoting p10/median/p90):

| Tier | Base reach | Base claim day p10/med/p90 | Head reach | Head claim day p10/med/p90 |
| --- | --- | --- | --- | --- |
| local-shop | 184/200 | 30 / 58 / 237.7 | 192/200 | 17 / 23 / 111 |
| neighborhood-chain | 166/200 | 43 / 57 / 288 | 192/200 | 17 / 29 / 120 |
| regional-supplier | 158/200 | 120 / 204 / 295 | 187/200 | 50 / 155 / 246 |
| multi-city-operator | 42/200 | 197 / 211 / 253 | 94/200 | 162 / 232 / 288 |
| market-leader | 41/200 | 227 / 241 / 283 | 93/200 | 192 / 262 / 318 |

Per-archetype tier reach and median claim day, base → head (T3 reach/median and T5 reach verbatim from `base/progression.log:8–17` /
`head/progression.log:8–17`; the remaining cells are computed read-only from the same artifacts' `progression.json` `runs[].claims` —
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
are all `regional-supplier-local-units` blockers, `head/progression.log:13`) even though pooled T3 improved (158/200 → 187/200). Head T5
reach is boutique 50/50, electronics 32/50, grocery 11/50, convenience 0/50; base had only boutique 41/50.

Per-archetype claim-day p10 / median / p90 with reach (n/50), base → head — every cell derived read-only with the project's own
`quantile` helper (`tests/balance/progressionCalibration.ts`; extraction script and raw output: `final-review-artifacts/summarize.py` and `final-review-artifacts/summary-final-review.md`):

| Archetype | Side | T1 local-shop | T2 neighborhood | T3 regional | T4 multi-city | T5 market-leader |
| --- | --- | --- | --- | --- | --- | --- |
| convenience | base | 176.9/239/326.7 (34/50) | 201.9/274/358 (18/50) | 201.9/274/358 (18/50) | — (0/50) | — (0/50) |
| convenience | head | 108.1/111/112 (42/50) | 108.1/120/145.2 (42/50) | 108.1/120/145.2 (42/50) | — (0/50) | — (0/50) |
| boutique | base | 30/30/45 (50/50) | 43/43/50 (50/50) | 197/211/253 (42/50) | 197/211/253 (42/50) | 227/241/283 (41/50) |
| boutique | head | 17/17/18 (50/50) | 17/17/18 (50/50) | 162/162/226.4 (50/50) | 162/162/226.4 (50/50) | 192/192/256.4 (50/50) |
| electronics | base | 48/49/60 (50/50) | 57/57/269.8 (50/50) | 140.3/169/295 (50/50) | — (0/50) | — (0/50) |
| electronics | head | 19/19/23 (50/50) | 22/22/29 (50/50) | 164.8/239/341.2 (45/50) | 232/239/246 (32/50) | 262/269/276 (32/50) |
| grocery | base | 78.9/86/150 (50/50) | 85/144.5/267 (48/50) | 85/144.5/267 (48/50) | — (0/50) | — (0/50) |
| grocery | head | 44.9/46/56 (50/50) | 50/50/56 (50/50) | 50/50/56 (50/50) | 288/288/329.3 (12/50) | 318/318/353 (11/50) |

Reading the tails: electronics T3 is the one regression (p90 295 → 341, reach 50 → 45); boutique T1/T2 compress to a 1-day p10–p90 band
(17–18d) on head, i.e. the early ladder is effectively deterministic for that archetype; convenience's T1–T3 p10/p90 collapse to a
~37-day band (108–145d); **16 of the 42** head convenience runs that reached T3 claimed all three tiers on the same day, while the other 26
took at least eight days from T1 to T3 (computed read-only from `head/progression.json` `runs[].claims`).

Final cash per archetype (p10 / median / p90; negative count; peak book value median; store count median) from `summary-final-review.md`:

| Archetype | Base cash p10/med/p90 | Head cash p10/med/p90 | Base neg | Head neg | Base peak BV med | Head peak BV med | Base stores med | Head stores med |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| convenience | -40,098 / -17,773 / -14,816.4 | -46,094.1 / -38,286 / -33,281.6 | 50/50 | 50/50 | 78,418 | 126,799 | 2 | 4 |
| boutique | -98,119.4 / -26,040.5 / 5,370.6 | 276,622.8 / 1,179,146.5 / 1,343,375.5 | 39/50 | 0/50 | 802,016.5 | 2,213,430.5 | 11 | 11 |
| electronics | -96,927 / -51,464 / -29,813.5 | -54,020.7 / 199,503.5 / 403,312.5 | 50/50 | 20/50 | 233,657.5 | 1,048,240.5 | 5 | 11 |
| grocery | -66,936.2 / -39,320 / -34,123.8 | -107,826.9 / -86,773 / -66,588.8 | 50/50 | 50/50 | 106,867.5 | 261,581 | 3 | 9 |

Negative-run total: **189/200 → 120/200** (improvement concentrated in boutique 39→0 and electronics 50→20; convenience and grocery stay at
50/50 with deeper median losses).

Computed from `progression.json` `runs[].maxStoreLevel` with this read-only command:

```sh
bun -e 'for (const s of ["base","head"]) { const j = JSON.parse(require("fs").readFileSync(`.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/final-review-artifacts/${s}/progression.json`)); for (const a of ["convenience","boutique","electronics","grocery"]) { const v = j.runs.filter(r => r.archetypeId === a).map(r => r.maxStoreLevel).sort((x,y) => x-y); console.log(s, a, "median", (v[24]+v[25])/2, "max", v[49]); } }'
```

the median max store level moved convenience **2→2**, boutique **4→4**, electronics **2→4**, grocery **2→3** (the max across the 50 runs in each archetype reads 2/4/3/2 → 2/4/4/4).

Credit (verbatim from the summary extraction):

- BASE: `{"runsUsingCredit":200,"borrowCount":2520,"totalBorrowed":33187000,"maxSingleBorrow":54000,"borrowCountByClaimsAtBorrow":{"0":855,"1":461,"2":694,"3":267,"4":93,"5":150},"repaidCount":1120,"totalRepaid":7186393}`
- HEAD: `{"runsUsingCredit":200,"borrowCount":2294,"totalBorrowed":36865000,"maxSingleBorrow":79000,"borrowCountByClaimsAtBorrow":{"0":528,"1":178,"2":830,"3":616,"4":96,"5":46},"repaidCount":949,"totalRepaid":4690409}`

Pacing (peak book-value median ratio, `progression.log`): base **10.23 (FAIL)** → head **17.46 (FAIL)**. The pacing gate fails on both sides;
head is further from target.

## 4. Idle negative control — verdict holds

From `summary-final-review.md`: BASE zeroClaim 200/200; peak report BV min/median/max 24,697/36,056/42,218; `tier1NonDecorative=true (max 42218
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
`base`/`head/balance.md`) — i.e. the idle bots' cash generation changed too, not just their inventory valuation input. The second
idle lever is the bounded morale pull (see §6): base-side store morale decays to 0 ⇒ the staff-limit morale factor in `resolveStaffLimit` reads
×(0.72 + 0/220) = ×0.72, head-side morale converges to ≈73 (the task-10 fixed point) ⇒ ×1.05 — ≈ +46% sales capacity per store
(`src/lib/game/simulateDay.ts:552`, morale factor at `:570`), so idle stores clear the positive-window bar more often even without hiring.

## 5. Unit economics, scenario guard, and the stock anchor

- Unit economics: `stockDefaults`/`retailSupply`/`placement` passed 95/95 in 3 files and `tests/balance/stockRetune.spec.ts` passed 2/2 (`unit-economics.log`, `stock-retune.log`, exits 0). This final-head run re-verifies the `< 20` anchor pin via `stockDefaults.spec.ts`; the exact trace values below come from `anchor-trace.ts`.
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
- Whole-run unmet demand (computed read-only from `base`/`head/balance.json` — per archetype, the median across its 50
  `retail-steady` runs of the whole-run `missedDemandShare` / `stockoutShare` columns; the md's aggregate table has no missed/stockout columns):
  missed demand convenience **17.5% → 5.5%**, boutique **5.3% → 3.3%**, electronics **3.9% → 1.7%**, grocery **38.4% → 9.7%**; stockout share convenience
  **7.4% → 3.3%**, boutique **4.0% → 2.2%**, electronics **2.9% → 0.9%**, grocery **10.2% → 1.8%** — the medians fell from base to final head in every archetype.
- Stock anchor — **remeasured on the pinned base and final head** with `final-review-artifacts/anchor-trace.ts` (Harbor City electronics,
  seed 20260503, tile `harbor-city-32-20`, 28 days). Base `0c7f815`: `revenue=24854 zero-revenue-days=20 imported-units=736
  import-spend=16244 stockout-lost-units=2994 final-cash=45431` (`base/anchor-trace.json`). Head `b0ddde0f`: `revenue=43952
  zero-revenue-days=16 imported-units=1232 import-spend=27160 stockout-lost-units=2388 final-cash=53613` (`head/anchor-trace.json`).
  The final-head `stockDefaults.spec.ts` trace also passes the pinned `< 20` zero-revenue-day bound.

**Plainly: the shelf is NOT fully fixed.** The retuned store still posts 16 zero-revenue days out of 28 (57% of the pinned window) where the
pre-fix base left 20 and the reverted 550 interim left none. The `< 20` pin is a regression bound, not a fix claim; the residual is inherited by
this branch (no further stock retuning is in scope here — see Section 6). **UAT #1 is therefore only partly fixed.** The 16/28 and 2,388-unit
figures are fresh final-head measurements, not carried-forward checkpoint numbers.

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

These effects are **not separated on a matched harness**: the stock-only checkpoint `18dbfd21` measured pacing 19.78 on the *older* harness
(`task-9-artifacts/retuned-head/progression.log:17`) vs the final 17.46 on the corrected harness (`head/progression.log:17`), so that gap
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
| — | Finding-5 fix-round-1 re-check: stock table in populated state | (same Finding-5 references) | `stock-populated-1440.png`, `stock-populated-800-scrolled.png` | receipt checks PASS; the tab/heading overlap seen here is CLOSED by fix B (`773dac35`) — see next row |
| — | Populated stock modal after fix B (final-review item) | `stock-populated-1440-tab-overlap-crop.png` (pre-fix) | `task-16-artifacts/visual/stock-populated-1440-after-fixB.png`, `stock-populated-800-scrolled-after-fixB.png` | PASS — tab row full height above a fully legible heading; STATUS/LATEST receipts readable |

## 8. Acceptance status

Focused/static verification at `b0ddde0f` (`final-review-artifacts/focused-route-verification.txt`): `bun run check` passed with 0 errors
and 0 warnings; `bun run lint` (Prettier + ESLint) exited 0; `git diff --check main...HEAD` exited 0; the focused controller suite passed
186/186, and the focused mounted startup-resume suite passed 14/14.

Server suite (full `--project server` run at `b0ddde0f`, `acceptance-server.log`):

```text
 Test Files  144 passed (144)
      Tests  4447 passed (4447)
```

Client unit suite (`--project client`) at runtime head `b0ddde0f`: **7 files failed / 72 passed; 21 tests failed / 1157 passed of 1178**
(`final-review-artifacts/acceptance-client.log`, exit 1 after 1,366 s under shared-vm load). The failing files were `mapSession` (2),
`simulationClock` (1), `saveUi` (8), `RouteHeaderPage` (2), `manualSaveFeedbackPage` (6), `managementPanelEntry` (1) and
`retailSupplySourcePage` (1). Every failure is timeout/locator-wait style rather than a behavioral mismatch (nineteen test-timeouts, including the one 120 s
`simulationClock` case, plus two `locator.click` waits); the log contains no `AssertionError`. A fully green client run requires a quieter runner or CI and is **not** claimed here.

Full E2E suite at runtime head `b0ddde0f`: **76 passed / 24 failed of 100** in 1.7 h, exit 1
(`final-review-artifacts/acceptance-e2e.log`). The standard suite and test configuration were used, with one infrastructure-only deviation:
port 4173 was occupied by another workspace on this shared VM, so a temporary config pointed the same `build && preview` web server at port
48231. The failures are dominated by browser-launch, test/locator/expect polling timeouts under load; the log also contains several rendered-state
expect mismatches (notably empty canvas attributes), so they are **not** represented as timeout-only. No fully green E2E run is claimed here.

Browser-install disclosure: Playwright's own downloader repeatedly stalled while extracting the ARM64 browser zips on this shared VM. The
downloaded zips were extracted with the system `unzip` into the expected cache directories and the browser binaries were smoke-tested
(`chromium --version` → Chromium 147.0.7727.0; `firefox --version` → Mozilla Firefox 148.0.2). The final command above then completed its
`playwright install` step without downloading before starting the test run. The host still reports missing optional Linux browser dependencies;
Chromium headless-shell is what this suite uses.

Plan deviation (disclosed, controller ruling): the E2E browser walk ("sandbox live walk") does not exercise a Lean/Deep refill quantity change, the
forecast/planner readout under policy switch, filling the post-upgrade staffing gap, or morale. That agreement is instead pinned as a pure-function
property at identical quantities (19/25/31 = Lean/Par/Deep effective refill targets) in the retailSupply/placement/supplyPlanner specs
(`retailSupply.spec.ts:1145–1146`, `placement.spec.ts:955`, `supplyPlanner.spec.ts:359–374`); `src/routes/stockPolicyParity.spec.ts` separately pins
threshold parity across alerts, navigation and refill (Lean 30/75, Par 40/100, Deep 50/125).

Route-review regression coverage for the final state-machine fixes is in the focused suites above: normal startup scenario adoption increments
`scenarioRunSyncEpoch`, repository-creation failure publishes `sandboxSaveRead: 'failed'`, a healed retry distinguishes `empty`/`found`/`failed`
without auto-loading a found autosave, and scenario lifecycle transitions clear stale `startupAdoptedGame` state.
