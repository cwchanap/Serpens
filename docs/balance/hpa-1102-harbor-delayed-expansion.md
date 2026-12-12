# HPA-1102 — Delay Harbor expansion until after the first payroll — evidence

Ticket: [HPA-1102](https://linear.app/cwchanap/issue/HPA-1102) · PR: [#80](https://github.com/cwchanap/Serpens/pull/80) · **Status: execution evidence at `80ce8c47` — verdict NO-GO, exit 0; both delayed arms opened and staffed on day 31; seed 20260503 passes every gate, seed 20260515's delayed arm is non-solvent with negative days 61–90 income/OCF and negative incremental contribution**. Parent [HPA-717](https://linear.app/cwchanap/issue/HPA-717) remains open.

- Design: [2026-12-08-hpa-1102-harbor-delayed-expansion-design.md](../superpowers/specs/2026-12-08-hpa-1102-harbor-delayed-expansion-design.md) · Plan: [2026-12-08-hpa-1102-harbor-delayed-expansion.md](../superpowers/plans/2026-12-08-hpa-1102-harbor-delayed-expansion.md).
- Prior evidence: [HPA-1091](hpa-1091-harbor-expansion-diagnostic.md) · [HPA-1147](hpa-1147-harbor-self-funding.md).
- Baseline: main `0d4806b5` (merged PR #79).

One ticket, one PR: the design, the shared-core implementation and this evidence live in PR [#80](https://github.com/cwchanap/Serpens/pull/80). No production source, economy constant, scenario pin, asset, save schema or UI change is part of this diagnostic. No new seed, tile, target, upgrade, rescue sweep or annual run was executed, and no parameter was tuned after any result.

## Protocol record

- Fixed protocol (design §2, frozen before any live run): seeds and order 20260503 one/immediate/delayed, then 20260515 one/immediate/delayed — six fixed slots, Convenience archetype, Harbor City, 93 native daily closes per successful trajectory (terminal day 94), gate window closes 61–90. **one** = founding store, staffing playbook, paid targets, then idle. **immediate** = the same seeded founding recipe plus a cash-only day-1 opening of the best legal Harbor candidate, then staffing and paid targets. **delayed** = identical to **one** through close 30 and opens the same pinned second-store tile on day 31 — immediately after close 30, before close 31, not a cash-triggered policy — then the staffing playbook and the pinned targets on the new store only. Water reorder = target = 450 and snacks reorder = target = 400 from each store's opening; day 31 sets only the new store's targets and never re-issues the founding targets.
- Native cash-only `openStore`; no finance-opening path, upgrades, emergency credit, free grants, event decisions, rescue or alternate tile/date. The hook verifies the day-31 debit against `getExpansionSetupCost` before staffing and targeting.
- Pinned second tiles, verified from the runs' own receipts during this evidence round: `harbor-city-29-17` (20260503) and `harbor-city-17-22` (20260515), each equal to the immediate arm's second-store tile on the same seed; day-31 opening debits 22,691 (20260503) and 22,240 (20260515), equal to the immediate arms' setup debits. Both delayed arms opened and staffed on day 31 (new store `store-2` in both receipts; the day-31 receipt lists two stores with zero `shortage` on both seeds), so opening/staffing is NOT the failed gate.
- Decision rule (design §5, frozen before any live execution): a valid completed arm is SOLVENT iff paid imports and conservative paid-stock sales bounds are positive for every active store/SKU, observable cash is nonnegative, scheduled installments are timely with no terminal arrears, and days 61–90 company income AND operating cash flow are strictly positive (payrolls are printed only — no payroll-equality gate). GO iff all six slots are accounted for without integrity defects, both delayed arms open and staff, both are SOLVENT, and each delayed arm has strictly positive incremental 61–90 income AND OCF versus its same-seed one-store control; otherwise valid NO-GO; INVALID takes precedence. GO/NO-GO exit 0, INVALID nonzero.
- Revisions: the design and plan were frozen in the PR at `45e8fe4c` before any live run. The first live six-slot run at `cb5cd28e` already returned NO-GO / exit 0 with the same headline numbers (20260515 delayed: min cash −3,624; 61–90 income −2,004 / OCF −1,420; incremental −5,185 / −4,984). Nothing was tuned after any result; the executed evidence below is at `80ce8c47` (clean tree).

## Command

```sh
bun tests/balance/harborDelayedExpansion.ts
```

Exit code `0` — a complete valid NO-GO exits successfully by design; only missing/invalid evidence exits nonzero. Executed at `80ce8c47`: 45 stdout lines, 0 bytes on stderr; the acceptance script ran the CLI twice more — byte-identical (below); re-executed at `7b7dabe5` with byte-identical output (see Acceptance). The CLI prints only the verdict line, the six-slot evidence table and the per-seed delayed-minus-control deltas.

## CLI output (verbatim)

```text
verdict: NO-GO
| seed | arm | arm verdict | direct debits | cash 7 | cash 30 | cash 60 | cash 63 | cash 90 | cash 93 | min cash | paid-stock bounds (store×sku: lower bound) | paid-stock coverage | payroll 30 | payroll 60 | payroll 90 | missed (Δ since setup) | on-time/scheduled (lifetime) | terminal arrears | new borrow/refi | op income 31-60 | op cash flow 31-60 | op income 61-90 | op cash flow 61-90 | total OCF | total financing | debt-adj cash 93 | reason |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20260503 | one | SOLVENT | 0 | 31,728 | 29,795 | 31,250 | 31,546 | 32,879 | 32,989 | 29,795 | store-1×bottled-water: 5,697; store-1×snacks: 4,812 | 1/1 stores × 2 skus | 10,767 | 10,767 | 10,767 | 0 | 12/12 | no | 0/0 | 3,750 | 4,159 | 3,801 | 4,317 | 9,109 | -8,120 | 32,989 |  |
| 20260503 | immediate | SOLVENT | 22,691 | 8,765 | 7,880 | 13,733 | 14,027 | 19,422 | 19,748 | 7,880 | store-1×bottled-water: 5,552; store-1×snacks: 4,921; store-2×bottled-water: 5,553; store-2×snacks: 4,926 | 2/2 stores × 2 skus | 21,437 | 21,437 | 21,437 | 0 | 12/12 | no | 0/0 | 7,724 | 8,557 | 7,570 | 8,377 | 18,559 | -8,120 | 19,748 |  |
| 20260503 | delayed | SOLVENT | 22,691 | 31,728 | 29,795 | 11,567 | 11,939 | 17,994 | 18,450 | 7,104 | store-1×bottled-water: 5,556; store-1×snacks: 4,856; store-2×bottled-water: 3,756; store-2×snacks: 3,331 | 2/2 stores × 2 skus | 10,767 | 20,761 | 20,761 | 0 | 12/12 | no | 0/0 | 6,610 | 7,167 | 8,295 | 9,115 | 17,261 | -8,120 | 18,450 |  |
| 20260515 | one | SOLVENT | 0 | 31,728 | 29,380 | 30,396 | 30,532 | 31,272 | 31,558 | 29,380 | store-1×bottled-water: 5,544; store-1×snacks: 4,938 | 1/1 stores × 2 skus | 11,274 | 11,274 | 11,274 | 0 | 12/12 | no | 0/0 | 3,297 | 3,720 | 3,181 | 3,564 | 7,678 | -8,120 | 31,558 |  |
| 20260515 | immediate | non-solvent | 22,240 | 9,216 | 406 | -3,727 | -2,972 | -8,151 | -7,271 | -9,123 | store-1×bottled-water: 4,201; store-1×snacks: 3,915; store-2×bottled-water: 4,161; store-2×snacks: 3,840 | 2/2 stores × 2 skus | 21,756 | 21,756 | 21,756 | 1 | 11/12 | no | 0/0 | -1,989 | -1,429 | -2,256 | -1,735 | -8,910 | -8,121 | -7,271 | negative observable cash: minimum -9,123; 1 missed scheduled installment(s) since setup; days 61-90 operating income -2,256 is not positive; days 61-90 operating cash flow -1,735 is not positive |
| 20260515 | delayed | non-solvent | 22,240 | 31,728 | 29,380 | 1,512 | 2,369 | -2,596 | -1,736 | -3,624 | store-1×bottled-water: 4,617; store-1×snacks: 4,237; store-2×bottled-water: 2,809; store-2×snacks: 2,582 | 2/2 stores × 2 skus | 11,274 | 21,875 | 21,875 | 0 | 12/12 | no | 0/0 | -2,839 | -2,924 | -2,004 | -1,420 | -3,376 | -8,120 | -1,736 | negative observable cash: minimum -3,624; days 61-90 operating income -2,004 is not positive; days 61-90 operating cash flow -1,420 is not positive; incremental days 61-90 operating income vs the one-store control -5,185 is not positive; incremental days 61-90 operating cash flow vs the one-store control -4,984 is not positive |
delayed deltas seed 20260503 (delayed − one)
  operating income days 61-90: +4,494
  operating cash flow days 61-90: +4,798
  actual direct debits: +22,691
  total operating cash flow: +8,152
  total financing cash flow: 0
  cash 93: -14,539
  debt-adjusted cash 93: -14,539
  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (-22,691) + (+8,152) + (0) = (-14,539)
delayed deltas seed 20260503 (delayed − immediate)
  operating income days 61-90: +725
  operating cash flow days 61-90: +738
  actual direct debits: 0
  total operating cash flow: -1,298
  total financing cash flow: 0
  cash 93: -1,298
  debt-adjusted cash 93: -1,298
  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (0) + (-1,298) + (0) = (-1,298)
delayed deltas seed 20260515 (delayed − one)
  operating income days 61-90: -5,185
  operating cash flow days 61-90: -4,984
  actual direct debits: +22,240
  total operating cash flow: -11,054
  total financing cash flow: 0
  cash 93: -33,294
  debt-adjusted cash 93: -33,294
  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (-22,240) + (-11,054) + (0) = (-33,294)
delayed deltas seed 20260515 (delayed − immediate)
  operating income days 61-90: +252
  operating cash flow days 61-90: +315
  actual direct debits: 0
  total operating cash flow: +5,534
  total financing cash flow: +1
  cash 93: +5,535
  debt-adjusted cash 93: +5,535
  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (0) + (+5,534) + (+1) = (+5,535)
```

## Results per seed/arm

All six pinned slots are complete, evidence-valid trajectories — no INVALID and no policy-failure slot. Every arm has 93 ordered reports (days 1–93), exactly the declared store count per phase, both pinned SKUs per store, no upgrades, no new borrowing or refinance and no terminal arrears (the 20260515 immediate arm alone misses one scheduled installment). Staffing evidence is the day-31 receipts' zero `shortage` on both seeds; per-window `staffingCoverage` was measured only for the one and delayed arms over closes 61–90. Paid-stock coverage is 1/1 stores × 2 skus on the one-store arms and 2/2 × 2 on immediate/delayed, with every bound positive.

| seed | arm | verdict | debits | cash 7 | cash 30 | cash 60 | cash 63 | cash 90 | cash 93 | min cash | payroll 30 / 60 / 90 | missed | on-time | income 31–60 | OCF 31–60 | income 61–90 | OCF 61–90 | total OCF | financing | debt-adj cash 93 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20260503 | one | SOLVENT | 0 | 31,728 | 29,795 | 31,250 | 31,546 | 32,879 | 32,989 | 29,795 | 10,767 / 10,767 / 10,767 | 0 | 12/12 | 3,750 | 4,159 | 3,801 | 4,317 | 9,109 | -8,120 | 32,989 |
| 20260503 | immediate | SOLVENT | 22,691 | 8,765 | 7,880 | 13,733 | 14,027 | 19,422 | 19,748 | 7,880 | 21,437 / 21,437 / 21,437 | 0 | 12/12 | 7,724 | 8,557 | 7,570 | 8,377 | 18,559 | -8,120 | 19,748 |
| 20260503 | delayed | SOLVENT | 22,691 | 31,728 | 29,795 | 11,567 | 11,939 | 17,994 | 18,450 | 7,104 | 10,767 / 20,761 / 20,761 | 0 | 12/12 | 6,610 | 7,167 | 8,295 | 9,115 | 17,261 | -8,120 | 18,450 |
| 20260515 | one | SOLVENT | 0 | 31,728 | 29,380 | 30,396 | 30,532 | 31,272 | 31,558 | 29,380 | 11,274 / 11,274 / 11,274 | 0 | 12/12 | 3,297 | 3,720 | 3,181 | 3,564 | 7,678 | -8,120 | 31,558 |
| 20260515 | immediate | non-solvent | 22,240 | 9,216 | 406 | -3,727 | -2,972 | -8,151 | -7,271 | -9,123 | 21,756 / 21,756 / 21,756 | 1 | 11/12 | -1,989 | -1,429 | -2,256 | -1,735 | -8,910 | -8,121 | -7,271 |
| 20260515 | delayed | non-solvent | 22,240 | 31,728 | 29,380 | 1,512 | 2,369 | -2,596 | -1,736 | -3,624 | 11,274 / 21,875 / 21,875 | 0 | 12/12 | -2,839 | -2,924 | -2,004 | -1,420 | -3,376 | -8,120 | -1,736 |

Paid-stock lower bounds (per store × SKU, from the CLI table):

- 20260503 one: store-1 water 5,697 / snacks 4,812. immediate: store-1 water 5,552 / snacks 4,921; store-2 water 5,553 / snacks 4,926. delayed: store-1 water 5,556 / snacks 4,856; store-2 water 3,756 / snacks 3,331.
- 20260515 one: store-1 water 5,544 / snacks 4,938. immediate: store-1 water 4,201 / snacks 3,915; store-2 water 4,161 / snacks 3,840. delayed: store-1 water 4,617 / snacks 4,237; store-2 water 2,809 / snacks 2,582.

### Seed 20260503 — delayed arm SOLVENT, incremental contribution positive

- **one (SOLVENT):** minimum observable cash 29,795, never negative; 12/12 installments on time; days 61–90 income 3,801 and OCF 4,317, both strictly positive.
- **immediate (SOLVENT):** day-1 second-store setup debited 22,691; minimum cash 7,880; 12/12 on time; days 61–90 income 7,570 / OCF 8,377.
- **delayed (SOLVENT):** opened `store-2` on `harbor-city-29-17` on day 31, debit 22,691, both stores fully staffed. Cash stays one-store through close 30 (29,795), drops to 11,567 at close 60 after the opening, minimum 7,104 — never negative. Payroll 10,767 at close 30 (founding store only), then 20,761. Days 61–90 income 8,295 and OCF 9,115; incremental versus one: +4,494 / +4,798. Every solvency criterion holds.

### Seed 20260515 — delayed arm non-solvent, incremental contribution negative

- **one (SOLVENT):** minimum cash 29,380; 12/12 on time; days 61–90 income 3,181 / OCF 3,564.
- **immediate (non-solvent, diagnostic — not a gate):** setup debited 22,240; minimum cash −9,123; misses 1 of 12 scheduled installments. Printed failures, in order: `negative observable cash: minimum -9,123; 1 missed scheduled installment(s) since setup; days 61-90 operating income -2,256 is not positive; days 61-90 operating cash flow -1,735 is not positive`. **First failed gate: negative observable cash** (minimum −9,123).
- **delayed (non-solvent):** opened `store-2` on `harbor-city-17-22` on day 31, debit 22,240, both stores fully staffed. Cash stays at 29,380 through close 30, 1,512 at close 60, then −2,596 at close 90; minimum −3,624. Payroll 11,274 at close 30, then 21,875. Days 61–90 income −2,004 and OCF −1,420; incremental versus one: −5,185 / −4,984. Printed failures, in order: `negative observable cash: minimum -3,624; days 61-90 operating income -2,004 is not positive; days 61-90 operating cash flow -1,420 is not positive; incremental days 61-90 operating income vs the one-store control -5,185 is not positive; incremental days 61-90 operating cash flow vs the one-store control -4,984 is not positive`. **First failed gate: negative observable cash** (minimum −3,624), with the recurring-contribution and incremental gates failing in the same window; opening/staffing passed.

## Delayed-minus-one and delayed-minus-immediate deltas

Exactly as the CLI prints them (same-calendar windows; no annual payback is claimed anywhere — a negative terminal cash difference may coexist with positive recurring contribution and neither proves payback):

- **20260503, delayed − one:** 61–90 income +4,494; 61–90 OCF +4,798; direct debits +22,691; total OCF +8,152; financing 0; cash 93 −14,539; debt-adjusted cash 93 −14,539. Cash equation: `(−22,691) + (+8,152) + (0) = (−14,539)`.
- **20260503, delayed − immediate:** 61–90 income +725; 61–90 OCF +738; direct debits 0; total OCF −1,298; financing 0; cash 93 −1,298; debt-adjusted −1,298. Cash equation: `(0) + (−1,298) + (0) = (−1,298)` — delaying cost 1,298 of lifetime OCF on the passing seed, against the two two-store arms' close-93 cash of 18,450 (delayed) versus 19,748 (immediate); the one-store control ends at 32,989.
- **20260515, delayed − one:** 61–90 income −5,185; 61–90 OCF −4,984; direct debits +22,240; total OCF −11,054; financing 0; cash 93 −33,294; debt-adjusted −33,294. Cash equation: `(−22,240) + (−11,054) + (0) = (−33,294)`.
- **20260515, delayed − immediate:** 61–90 income +252; 61–90 OCF +315; direct debits 0; total OCF +5,534; financing +1; cash 93 +5,535; debt-adjusted +5,535 — delaying improves the failing seed's terminal cash by 5,535 over opening on day 1, but leaves the arm non-solvent with negative incremental contribution versus the one-store control, so it does not rescue the GO gates.

## Seed 20260515 delayed arm: the failed gates and the economics of the cash decline

The 20260515 delayed arm fails its gates in the printed order: `negative observable cash: minimum -3,624`, then days 61–90 operating income (−2,004), then days 61–90 operating cash flow (−1,420), then the two incremental gates versus the one-store control (−5,185 / −4,984). This section is the economic explanation of that cash decline — the second store's recurring contribution and the demand split — not a re-ranking of the gates.

**Method.** Read-only aggregation over the six fixed trajectories returned by `runDelayedExpansionMatrix()` at `80ce8c47` — the same native matrix behind the transcript above; no new protocol or sweep. Per seed and per arm (`one`, `delayed`), a scratch script summed `DailyProductReport` fields per store and SKU (`bottled-water`, `snacks`) plus store totals over the gate window (closes 61–90): Σ `unitsSold`, `demandMissed`, `stockoutLostDemand`, `revenue`, `grossMargin`, `importSpend`, `markdownAmount`; min and mean `endingStock`; revenue-weighted mean `effectiveSellingPrice` (Σ revenue × effectiveSellingPrice ÷ Σ revenue); store-level Σ `customersServed` and mean `staffingCoverage`. For the delayed second store it additionally tabulated, per interval (closes 31–60, 61–90, 91–93), just Σ `stockoutLostDemand`, Σ `demandMissed` and min/mean `endingStock` (per-day store total). Per store over the gate window it also sums store-level `operatingCosts` and `inventoryLossExpense` (both carried by `DailyStoreReport`), and per seed/arm it sums company report `operatingIncome`, `grossMargin`, `operatingCosts`, `inventoryLossExpense` and `payrollCost` over closes 61–90, printing both sides of the engine identity `operatingIncome = round(grossMargin − operatingCosts − inventoryLossExpense)` (`src/lib/game/simulateDay.ts`; company `operatingCosts` contains `payrollCost`) — the identity holds exactly in all four arms, so the second store's standalone window net is computed from measured components: gross margin − payroll increment − second-store `operatingCosts` − second-store `inventoryLossExpense`. Reports before a store's birth are excluded by the window filter.

**Findings** (all numbers from the aggregation output and the CLI table):

1. **Second-store gross margin vs payroll increment.** Closes 61–90 on 20260515: the second store alone produces gross margin 15,310 against a payroll increment of 10,601 (delayed payroll 21,875 − one-store control 11,274) — it covers its own payroll with 4,709 to spare. On 20260503: 20,080 against 9,994 (20,761 − 10,767). Payroll coverage alone is NOT the failed gate. But the store reports measure every store's non-payroll operating burden directly: Σ store `operatingCosts` is exactly 5,580 per store over the window on both seeds and Σ store `inventoryLossExpense` is 0 everywhere (all four measured stores), so each store's non-payroll operating burden is identical at 5,580. The second store's standalone window net is gross margin − payroll increment − `operatingCosts` − `inventoryLossExpense` = 15,310 − 10,601 − 5,580 − 0 = **−871** on 20260515, versus 20,080 − 9,994 − 5,580 − 0 = **+4,506** on 20260503.
2. **Demand allocation.** On 20260515 the delayed founding store's own gate-window units fall from 3,663 (control) to 2,868 (−795) and revenue from 25,418 to 19,970 (−5,448; gross margin 20,035 → 15,721, −4,314), while the second store sells 2,794 units / 19,444 revenue. On 20260503 the founding store is flat (+21 units; revenue −108; gross margin −12). The two effects sum exactly to the printed incremental income: −871 + (−4,314) = −5,185 on 20260515; +4,506 + (−12) = +4,494 on 20260503. The native evidence supports the founding-store margin loss as the largest single component of the failure — as a policy-window observation, not a causal per-event claim (native RNG/events diverge after day 31).
3. **Stock availability.** The 20260515 second store has NO unmet demand in the gate window: `demandMissed` 0, `stockoutLostDemand` 0, ending stock min 284 / mean 556.37 (per-day store total). Per-interval stockout table for the delayed arm's second store on each seed (Σ `stockoutLostDemand` | Σ `demandMissed` | ending stock min / mean): 20260515 — closes 31–60: 127 | 127 | 0 / 526.67, closes 61–90: 0 | 0 | 284 / 556.37, closes 91–93: 0 | 0 | 663 / 756.33 (all of its full-life lost units — 127 total — fall before the gate window); 20260503 — closes 31–60: 772 | 772 | 0 / 403.23, closes 61–90: 549 | 549 | 15 / 406.3, closes 91–93: 124 | 124 | 563 / 707.67 (1,445 lost units, 772 of them before the gate window); the same-seed 20260515 one-store control itself missed 577 units (`demandMissed`, gate window). Stock availability is NOT the failed gate.
4. **Price/markdown.** Measured for the `one` and `delayed` arms over closes 61–90 only (immediate arms and other windows were not measured for price): revenue-weighted `effectiveSellingPrice` is 6 (water) and 8 (snacks) on both seeds, and Σ `markdownAmount` is 0 there. The measured evidence shows no price or markdown movement and does not support a pricing effect.

## Validity, matched prefix and historical regression

- Founding identity equality (cash, founding tile, founding loan) across each seed's completed arms is enforced by the summarizer's cross-arm validation and passed on the live matrix (no INVALID rows, judged invalid list empty).
- Pinned tile equality immediate vs delayed, with debits: verified from the runs' receipts — `harbor-city-29-17` / 22,691 (20260503) and `harbor-city-17-22` / 22,240 (20260515), equal on both seeds.
- The one and delayed arms' day-one states and reports 1–30 are deep-equal — asserted by the summarizer's matched-prefix check (`isDeepStrictEqual` on the day-1 states and on report slices 1–30) and passed on the live matrix; the day-31 hook is the first legitimate divergence.
- No INVALID or policy-failure slots: all six slots are complete trajectories, so the NO-GO is a valid economic verdict, not an evidence defect.
- Paid-stock coverage 2/2 stores × 2 skus on immediate/delayed and 1/1 × 2 on one-store arms, all bounds positive (above). Stock and cash reconciliation hold: receipt-boundary continuity (close-30 cashAfter = day-31 receipt cashAfter + debit; close-31 cashBefore = receipt cashAfter), per-store/SKU paid-stock bounds, and terminal cash = founding cash − Σ direct debits + cumulative OCF + financing (the CLI's cash equations), all enforced by the shared horizon summarizer.
- Focused specs at `80ce8c47`: 3 files, **165 passed (165)** (delayed-expansion, expansion-diagnostic and self-funding specs; the memoized native delayed-arm spec asserts the day-31 receipt, tile, setup-cost debit, store birth, staffing, target readback and bounds); re-run at `7b7dabe5`: 3 files, **170 passed (170)**.
- Both historical CLIs byte-exact: the plan §3 POSIX script (exit 0) diffs `bun tests/balance/harborSelfFunding.ts` and `bun tests/balance/harborExpansionDiagnostic.ts` against the frozen transcripts in `docs/balance/hpa-1147-harbor-self-funding.md` and `docs/balance/hpa-1091-harbor-expansion-diagnostic.md` — both identical, all stderr empty, and the new CLI's two runs byte-identical.

## Decision

**NO-GO (valid).** Seed 20260503 passes every gate: its delayed arm is SOLVENT (minimum cash 7,104, never negative; days 61–90 income 8,295 and OCF 9,115) with strictly positive incremental income +4,494 and OCF +4,798 versus the one-store control. Seed 20260515's delayed arm is non-solvent (negative observable cash −3,624; days 61–90 income −2,004 and OCF −1,420) and fails both incremental gates (−5,185 / −4,984). Both delayed arms opened and staffed on day 31, so the failed GO prerequisite is recurring-contribution economics on 20260515 — not opening or staffing. GO would have required both delayed arms SOLVENT and strictly positive incremental 61–90 income AND OCF on both seeds; the passing 20260503 alone is insufficient. GO would have licensed only a separate pacing/payback review; this NO-GO directs the next bounded step below. No tuning was done and HPA-717 stays open.

## Deviations

**Protocol deviations: none.** No seed, arm order, tile, date, target, threshold, predicate or evidence field changed after the design freeze.

Execution notes (not protocol deviations): acceptance commands (a)–(c) were executed by the controller through its connected shell because implementer runs hit usage limits and timeouts on the overloaded host; the pinned Playwright headless shell (`chromium_headless_shell-1217`) was installed manually after `bunx playwright install chromium` hung twice on the same host. Neither affects the protocol or the recorded results.

## Limitations

- **Native RNG/events divergence after day 31.** The delayed and one arms share reports 1–30 byte-level (deep-equal) and diverge from the day-31 opening on; the 61–90 contrasts are fixed-protocol policy observations, not controlled per-event effects, and this diagnostic makes no causal claim about an individual event.
- **Horizon.** 93 closes are not annual payback; no annual payback is claimed in either direction, and terminal cash differences do not establish longer-run payback or failure.
- **Scope.** Two seeds, one city, one archetype, one fixed second-store candidate rule, one target pair and one delay date (day 31). Other tiles, seeds, targets, delay dates or rescue runs were not tested.
- **No legal insolvency claim.** Negative observable cash is an evidence predicate, not a legal or accounting insolvency finding: the 20260515 delayed arm paid full payroll (21,875 at closes 60/90) and all 12 scheduled installments on time while observable cash was negative.

## Next bounded step

Per design §5: a **separate diagnostic into seed 20260515's weak second-store recurring contribution** — demand allocation and tile-level customer fit versus the payroll plus fixed operating overhead each added store carries — before any economy or progression constant change (the direction HPA-1091 already set). Nothing is tuned in this PR, HPA-717 is not closed, and no new sweep runs here.

## Acceptance

All outcomes at `80ce8c47` (clean tree), then the same light acceptance re-run at `7b7dabe5` (clean tree); the full unit suite was executed at `7b7dabe5` (clean tree). The diagnostic's executed evidence above therefore remains at `7b7dabe5`; the branch's final code revision is now the review-fix wave described at the end of this section, on top of `35e26834` (malformed-evidence hardening) and `f47d3d22` (post-review hardening) — those waves touched only shared validity checks, the diagnostic judge/table reasons and tests, and the CLI transcript embedded in this document is byte-identical at every revision. Artifacts in the SDD workspace:

```sh
$ bun run test:unit -- --run --project server tests/balance/harborDelayedExpansion.spec.ts tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  3 passed (3)
      Tests  165 passed (165)
FOCUSED-EXIT=0

$ bun tests/balance/harborDelayedExpansion.ts   # single run, then the plan §3 POSIX script (two more runs)
CLI-EXIT=0          # 45 stdout lines, 0 bytes stderr, transcript above
SCRIPT-EXIT=0       # the two CLI runs byte-identical; both historical CLIs byte-exact vs their frozen transcripts

$ bun run check && bun run lint && git diff --check
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0 / DIFF-CHECK-EXIT=0

$ # light acceptance re-run at `7b7dabe5` (clean tree)
$ bun run test:unit -- --run --project server tests/balance/harborDelayedExpansion.spec.ts tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  3 passed (3)
      Tests  170 passed (170)
FOCUSED-EXIT=0

$ bun tests/balance/harborDelayedExpansion.ts   # single run, then the plan §3 POSIX script (two more runs)
CLI-EXIT=0          # 45 stdout lines, 0 bytes stderr, byte-identical to the transcript above
SCRIPT-EXIT=0       # the two CLI runs byte-identical; both historical CLIs byte-exact vs their frozen transcripts

$ bun run check && bun run lint && git diff --check
svelte-check found 0 errors and 0 warnings
# prettier + eslint clean; git diff --check clean
CHECK-EXIT=0 / LINT-EXIT=0 / DIFF-CHECK-EXIT=0

$ bun run test:unit -- --run   # full unit suite, both projects — the plan's literal command at 7b7dabe5 (clean tree), controller-executed on the shared host
# did not complete green there (4 cores, external load 10–16): every failure was a timeout in a src/routes/*.svelte.spec.ts
# client file this branch does not touch (the branch changes nothing under src/); the server project — which holds every
# test this branch adds or changes — was fully green in both runs.
# run 2 (load 10–16), exit 1: Test Files  7 failed | 219 passed (226), Tests  19 failed | 5778 passed (5797)
# run 3 (started at load ≈ 1.5), exit 1: Test Files  2 failed | 224 passed (226), Tests  7 failed | 5790 passed (5797)
#   run 3's failures: src/routes/manualSaveFeedbackPage.svelte.spec.ts (6) and src/routes/mapSession.svelte.spec.ts (1);
#   isolated reruns at the same revision, default budgets: Tests  6 passed (6) and Tests  23 passed (23)
$ bun run test:unit -- --run --maxWorkers=1   # run 4: same test set, serialized, default budgets — exit 1 (external load spike ≈ 13)
# Test Files  3 failed | 223 passed (226), Tests  15 failed | 5782 passed (5797)
# timeouts only, in mapSession, saveUi and manualSaveFeedbackPage .svelte.spec.ts
$ bun run test:unit -- --run --maxWorkers=1 --testTimeout=60000 --hookTimeout=60000   # same test set, serialized, 60 s per-test and per-hook budgets — scheduling and time budgets only, no test or assertion changed
 Test Files  226 passed (226)
      Tests  5797 passed (5797)
FULL-SUITE-EXIT=0

# the repository's CI `Unit Tests` job (bun run test:coverage, default budgets) skips draft pull requests and runs once the PR is marked ready for review

$ git diff --name-only 0d4806b5..HEAD   # code under test at f47d3d22; the list is unchanged from the listing at 7b7dabe5 (doc-only commits and the test-only hardening wave change no file here)
docs/balance/hpa-1102-harbor-delayed-expansion.md
docs/superpowers/plans/2026-12-08-hpa-1102-harbor-delayed-expansion.md
docs/superpowers/specs/2026-12-08-hpa-1102-harbor-delayed-expansion-design.md
tests/balance/harborDelayedExpansion.spec.ts
tests/balance/harborDelayedExpansion.ts
tests/balance/harborExpansionDiagnostic.ts
tests/balance/harborSelfFunding.spec.ts
tests/balance/harborSelfFunding.ts
```

### Post-review hardening at `f47d3d22`

After the whole-branch review and its fix wave, the remaining deferred review items were addressed in `tests/balance/harborSelfFunding.ts` and `tests/balance/harborDelayedExpansion.spec.ts` only — nothing in the fixed protocol, the decision rule, the renderer or any `src/` file changed:

- per-close report-row coverage in the shared traversal (one reason per store, and per store × pinned SKU, missing after the store's opening receipt; it cannot fire on native reports, which always carry one row per store and product);
- with `compareTerminalToLastReceipt`, the last receipt is the sole terminal-catalog authority for every HPA-1102 arm, with a regression driven through the diagnostic's own summarizer and judge;
- an injectable staffing seam proving that only the typed `HarborStaffingShortageError` is a policy stop (a plain error with the same text is not), driven on a real day-31 state;
- a NaN-safe native oracle; both suppressed delta pairs asserted; a single parameterized receipt-day case that skips on a legitimate policy stop;
- a comment mapping each forged-input test group to its spec anchor.

Acceptance at `f47d3d22` (clean tree, 2026-12-11 16:02–16:23 UTC):

- Focused specs: exit 0 — `Test Files  3 passed (3)`, `Tests  176 passed (176)`.
- `bun tests/balance/harborDelayedExpansion.ts`: exit 0, 45 stdout lines, 0 bytes stderr, byte-identical to the transcript embedded in this document (unchanged since `80ce8c47`).
- Plan §3 POSIX script, verbatim: exit 0 (new CLI twice byte-identical; all stderr empty; both historical CLIs byte-exact against their frozen transcripts).
- `bun run check`: `svelte-check found 0 errors and 0 warnings`; `bun run lint`: prettier + eslint clean; `git diff --check`: clean.
- Full suite, same test set, serialized with 60 s budgets — `bun run test:unit -- --run --maxWorkers=1 --testTimeout=60000 --hookTimeout=60000`: **exit 0 — `Test Files  226 passed (226)`, `Tests  5803 passed (5803)`**.
- Known toolchain noise only: the focused-spec log's single warning is Node's `DEP0205` `module.register()` deprecation warning, emitted by `@tailwindcss/node` while Vite loads the config — a dependency, not changed by this branch.

### Malformed-evidence hardening at `35e26834` and the review-fix wave

`35e26834` superseded the acceptance record above: it hardened malformed-evidence validation in `tests/balance/harborDelayedExpansion.ts` and `tests/balance/harborSelfFunding.ts`, added coverage in both specs, and updated the plan's acceptance script (no production, protocol, decision-rule or evidence change). The PR had left draft by then, so the repository CI ran on that revision: `Unit Tests`, `Build & Lint`, `Rust Tests`, `E2E Tests` and `codecov/patch` all completed successfully (verified on PR #80 at `35e26834`, 2026-12-12) — the draft-skip note in the `f47d3d22` transcript above no longer applies.

The review-fix wave on top of `35e26834` (2026-12-12) removed the stale one-arm `policy-failure` incremental gate branch (a forged non-delayed stop is already INVALID) and made the table's slot-invalid reason follow the judged audit reasons — joined, mirroring the delta block and stderr — before falling back to the slot's own summary reason. Acceptance for this wave (local, clean tree apart from the wave itself):

- Focused specs (`harborDelayedExpansion.spec.ts`, `harborExpansionDiagnostic.spec.ts`, `harborSelfFunding.spec.ts`, `--project server`): exit 0 — `Test Files  3 passed (3)`, `Tests  185 passed (185)` (includes one regression test per fix above).
- `bun tests/balance/harborDelayedExpansion.ts`: exit 0, 45 stdout lines, 0 bytes stderr, byte-identical to the transcript embedded in this document.
- CI for this wave's revision runs on push; no CI result is claimed here for it.
