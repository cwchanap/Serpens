# HPA-1199 Electronics UAT — Evidence (base vs head)

Status: evidence document for the HPA-1199 electronics-UAT bug-fix branch. Every number below is quoted from the measured artifacts under
`.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/task-16-artifacts/` (and the cited Task 9 / Task 15 artifacts); nothing is projected or
invented. This branch is scoped as a UAT fix; Section 6 discloses that the measured economy moved materially beyond that footprint.

## 1. Scope and identities

| Identity | Value | Verified |
| --- | --- | --- |
| Pinned base commit | `0c7f81507398ffe829878956fcae30f8fdfb0fb8` | `git rev-parse` |
| Head measurement runtime | `777169480b614c3484004d7ec67f48395b35f169` | `git rev-parse` |
| Acceptance/verification runtime (HEAD) | `2bba58350f0246897fd3fac7e38ec42420a8a3bb` | `git rev-parse` |
| Intermediate stock-only gate (Task 9) | `da4b4a19f2d041e8efcdedb8cdf2e4af2f15a580` — historical/harness-mismatched: measured with the older harness (`tests/balance/bots.ts` sha256 `9b66ecf8…`) | `git rev-parse` |
| Measurement harness (8 files) | byte-identical between the base and head runs, e.g. `51afb98b42a59d36ba7370462cbfbd1adf20118dd88578bf6211b14666f75b36  tests/balance/bots.ts` (identical in `base-final/harness.sha256` and `head-final/harness.sha256`, and in the current worktree) | `sha256sum` |

**Harness-correction disclosure.** The base side was not measured from a checkout of the raw base commit: the runtime is `git archive 0c7f815`
plus HEAD's `tests/balance/bots.ts` and `progressionBots.spec.ts` (the corrected harness; `svelte-kit sync` is required for the `$lib` path alias
— the un-synced attempt is preserved as `base-final/balance.failed-alias.log`). With this corrected harness the base reproduces the ticket's
historical reference **exactly**: T3 158/200, T4 42/200, T5 41/200, 189/200 negative runs, electronics median cash −$51,464. The base and head
sweeps are therefore directly comparable, and both sides use the same harness.

**Source identity of the head numbers.** `git diff --stat 77716948..2bba5835 -- src/lib tests/balance` is empty (verified for this document), so
the balance/progression numbers measured at `77716948` describe the same `src/lib` + harness code as the `2bba5835` acceptance run below.

Measurement commands (50 seeds `20260501`–`20260550`, 365 days per run):

```sh
bun tests/balance/run.ts --seeds 20260501,…,20260550 --days 365 --bots idle,retail-steady,advisor --output <dir>/balance
bun tests/balance/progressionRun.ts --seeds 20260501,…,20260550 --days 365 --output <dir>/progression
bun tests/balance/progressionDiff.ts --base <base>/progression.json --head <head>/progression.json
bun run test:unit -- src/lib/scenarios/{runtime,capabilities,commandGate,scoring}.spec.ts --run --project server
```

## 2. Gate A — base and head, side by side (50 seeds × 365 days × 450 runs)

Both verdicts from `base-final/balance.json.md` / `head-final/balance.json.md` (`retail-steady` unless noted):

| Gate A item | Base `0c7f815` (corrected harness) | Head `77716948` |
| --- | --- | --- |
| viability (30d window by day 90) | PASS — convenience 42/50 (84.0%), boutique 50/50 (100.0%), electronics 41/50 (82.0%), grocery 50/50 (100.0%) | PASS — convenience 42/50 (84.0%), boutique 50/50 (100.0%), electronics 40/50 (80.0%), grocery 50/50 (100.0%) |
| boundedness | PASS — max \|cash\| 678,780; max principal 14,000; max cumulative imports 1,582,909u; max waste 5,336u over 450 runs; ceiling 1,000,000,000 | PASS — max \|cash\| 712,757; max principal 14,000; max cumulative imports 1,595,702u; max waste 0u/0 over 450 runs; ceiling 1,000,000,000 |
| managed-vs-idle (d61–90 income, per seed) | PASS — convenience 50/50, boutique 50/50, electronics 50/50, grocery 50/50 (all 100.0%) | PASS — convenience 50/50 (100.0%), boutique 50/50 (100.0%), electronics 46/50 (92.0%), grocery 50/50 (100.0%) |
| forecast (openings within ±25%) | PASS — 716/716/717 eligible openings, share 100.0% (excluded-and-counted: 1 incomplete, 200 idle) | PASS — 646/734/734 eligible openings, share 88.0% (excluded-and-counted: 0 incomplete, 200 idle); electronics 112/150, grocery 101/150 |
| advisor (served-chain composite) | PASS — 50/50 (100.0%); stall windows (informational): 50 construction-sequencing pause days 18–29; 0 repeated unapplied | PASS — 50/50 (100.0%); stall windows (informational): 50 construction-sequencing pause days 18–29; 0 repeated unapplied |
| **overall** | **PASS (5/5)** | **PASS (5/5)** |

**Within-PASS regressions (head vs base).** Three gate items still pass with degraded margins, and the forecast share dropped from 100.0% to
88.0% while remaining above its 5/5 threshold (the pass survives only via the global opening pool; electronics 112/150 and grocery 101/150 are
each below 80% individually):

- electronics viability: 41/50 → 40/50 (82.0% → 80.0%, exactly at the threshold);
- managed-vs-idle electronics: 50/50 → 46/50 (100.0% → 92.0%);
- forecast share: 100.0% → 88.0% (716/716/717 → 646/734/734).

**Within-PASS improvement.** Boundedness waste fell from 5,336u (max over 450 runs) to 0u/0 — the stock retune eliminated end-of-cycle waste in
every measured run.

## 3. Progression base → head (200 progression runs + 200 idle controls)

Tier reach and claim-day percentiles (`calibrateTier`, days; from `summary-base-vs-head.md`, quoting p10/median/p90):

| Tier | Base reach | Base claim day p10/med/p90 | Head reach | Head claim day p10/med/p90 |
| --- | --- | --- | --- | --- |
| local-shop | 184/200 | 30 / 58 / 237.7 | 192/200 | 17 / 23 / 111 |
| neighborhood-chain | 166/200 | 43 / 57 / 288 | 192/200 | 17 / 29 / 120 |
| regional-supplier | 158/200 | 120 / 204 / 295 | 187/200 | 50 / 155 / 246 |
| multi-city-operator | 42/200 | 197 / 211 / 253 | 94/200 | 162 / 232 / 288 |
| market-leader | 41/200 | 227 / 241 / 283 | 93/200 | 192 / 262 / 318 |

Final cash per archetype (p10 / median / p90; negative count; peak book value median; store count median) from `summary-base-vs-head.md`:

| Archetype | Base cash p10/med/p90 | Head cash p10/med/p90 | Base neg | Head neg | Base peak BV med | Head peak BV med | Base stores med | Head stores med |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| convenience | −40,098 / −17,773 / −14,816 | −46,094 / −38,286 / −33,282 | 50/50 | 50/50 | 78,418 | 126,799 | 2 | 4 |
| boutique | −98,119 / −26,040 / +5,371 | +276,623 / +1,179,147 / +1,343,376 | 39/50 | 0/50 | 802,017 | 2,213,431 | 11 | 11 |
| electronics | −96,927 / −51,464 / −29,813 | −54,021 / +199,504 / +403,313 | 50/50 | 20/50 | 233,658 | 1,048,241 | 5 | 11 |
| grocery | −66,936 / −39,320 / −34,124 | −107,827 / −86,773 / −66,589 | 50/50 | 50/50 | 106,868 | 261,581 | 3 | 9 |

Negative-run total: **189/200 → 120/200** (improvement concentrated in boutique 39→0 and electronics 50→20; convenience and grocery stay at
50/50 with deeper median losses). Max store level medians moved convenience 2→2, boutique 4→4, electronics 3→4, grocery 2→4.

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

Explanation: the default stock lot was retuned over this branch (demandWeight ×70 lot / ×90 target → ×150 target with lot = target = 150 and
reorder = 75 in `src/lib/game/stock.ts`), which raises the opening inventory book value of every founded store — idle runs included. The
mismatch is a book-value input shift, not an idle-bot behavior change (zeroClaim 200/200 on both sides).

## 5. Unit economics, scenario guard, and the stock anchor

- Unit economics: `Test Files  4 passed (4)` / `Tests  63 passed (63)` (`unit-economics.log`, exit 0).
- Scenario guard: `Test Files  4 passed (4)` / `Tests  168 passed (168)` (`scenario-guard.log`, exit 0).
- Stock anchor (Harbor City electronics, seed 20260503, tile `harbor-city-32-20`, 28 days — `stockDefaults.spec.ts` trace, pinned `< 20`
  zero-revenue days): `revenue=43952.00 zero-revenue-days=16 imported-units=1232 import-spend=27160.00 stockout-lost-units=2369
  debt-adjusted-cash=44613.00`. Per-archetype anchor zero days at 150: convenience 16, boutique 17, electronics 16, grocery 8 — all under the
  20-day pin.

**Plainly: the shelf is NOT fully fixed.** The retuned store still posts 16 zero-revenue days out of 28 (57% of the pinned window) where the
pre-fix base left 20 and the reverted 550 interim left none. The `< 20` pin is a regression bound, not a fix claim; the residual is inherited by
this branch (no further stock retuning is in scope here — see Section 6).

## 6. Honest assessment

Disclose regressions; HPA-1147 economics are not smuggled into this PR. The UAT fixes themselves are behavior/UI corrections, but the branch also
carries an economy retune (Task 9's stock defaults), and the measurements above show it re-paced progression materially:

- T1/T2 now land around day 17–29 at the medians (base: day 57–58) — effectively near-automatic;
- T4/T5 reach roughly doubles (42→94 and 41→93 of 200);
- boutique (−$26,040 → +$1,179,147 median) and electronics (−$51,464 → +$199,504 median) flip profitable; the negative-run total falls
  189/200 → 120/200;
- while convenience (−$17,773 → −$38,286 median) and grocery (−$39,320 → −$86,773 median, with median store count rising 3 → 9 at deeper
  negative cash) get **worse**, and pacing worsens (10.23 → 17.46 peak book-value median ratio, FAIL on both sides).

This is not a gate failure — Gate A passes 5/5 on both sides and the idle control holds — but it is a pacing/economy shift well beyond a pure
UAT-fix footprint, and it is exactly what the ticket's "economy-number review before merge" exists to judge. Founding profitability and marginal
expansion economics are HPA-1147's scope; no further retuning is proposed or made here.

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
| — | Finding-5 fix-round-1 re-check: stock table in populated state | (same Finding-5 references) | `stock-populated-1440.png`, `stock-populated-800-scrolled.png` | captured |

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
clock at startup (`simulationClock.svelte.spec.ts` failed 5/11 in isolation on HEAD, 11/11 on pinned base). The fix (commits `ab235a7d`, then
`2bba5835`) scopes the pause to startup adoption only, via a new `GameRouteControllerState.startupAdoptedGame` flag set by the two initialize
adoption paths and cleared by explicit user selection; the stalled-startup-resume protection asserted by `startupResumePage` / `routeLocale`
is retained.
