# HPA-1091 — Harbor opening solvency and marginal expansion diagnostic

**Status: proposed; design-only draft.** No new experimental ticks, implementation, balance change or acceptance claim.

- Linear: [HPA-1091](https://linear.app/cwchanap/issue/HPA-1091/balance-diagnostic-isolate-harbor-single-store-solvency-and-the-cost)
- Parent: HPA-717; prior checkpoints HPA-721 (#73), HPA-1199 (#74–76), HPA-1147 (#78).
- Inspected base: main `00b727f94c1b5b7f1b075f77b5b97f242605df4f`. Pin actual execution commit separately.
- Delivery: one ticket, one PR, extending this draft with implementation/evidence later.

## 1. Question and non-goals

HPA-1147 is Done under a checkpoint-specific waiver, not a passing economy. The final evidence file records two fully staffed Harbor convenience stores with 450 water / 400 snacks paid-stock targets: 20260503 passed, while 20260515 had minimum cash −3,727, days 31–60 operating income −1,989 and a day-62 accepted-no-op 8,000 upgrade. Both had paid-stock sales and timely founding-loan service. The weaker arm was already negative at close 60, before the upgrade. Historic sweeps/pilots are not current certification.

**Hypothesis:** a stocked, fully staffed single Harbor convenience store can cover recurring obligations through two payrolls; adding a second store on day one may erode liquidity or recurring company-wide cash because of shared demand and additional staffing. Measure both, not assume the conclusion. This is a policy contrast at two pinned seeds, not a general estimate of demand elasticity or an annual payback proof.

Use native transitions only. No source tuning, store cost/price/demand changes, credits, free stock, new mechanics, progression changes, bot policy changes, scenario repins, art, UI or save migrations. Do not claim full ladder reach, local chain payback or accept Tier 5 operating-month rule. No alternate values, tiles, seeds, fallback trials, investment dates or annual sweeps in this slice.

## 2. Fixed experimental protocol

| Dimension | Fixed choice |
| --- | --- |
| Seeds and order | 20260503 one, 20260503 two, 20260515 one, 20260515 two |
| Runtime | convenience; Harbor City; 63 native daily closes (terminal day 64) |
| One | native founding store, fully staffed, paid targets |
| Two | same native founding snapshot, day-one cash-only second store via existing best legal Harbor candidate and staffing playbook; both fully staffed, same paid targets per store |
| Stock | native updateStoreInventoryTargets; water reorder=target=450, snacks reorder=target=400 for every store; verify actual values; no units or cash granted |
| After setup | runBot('idle', 'convenience', seed, 63, onDay); no upgrade in either arm, no later discretionary actions |

Before the first tick for a seed, verify the independently created founding snapshots deep-equal (`createFoundingGame` from bots.ts); in the run hook, check the actual day-one state against that snapshot. Build the one-store setup via the real staffing playbook if required and the two-store setup via `openSecondHarborStore` from harborSelfFunding.ts, which opens the best legal tile cash-only and fills shortages. Record all native setup results, not synthetic edits. Keep the founding store's tile, archetype, level, initial lots, price/brand and policy identical; confirm its staff roles, coverage and identities are unchanged by opening the second store, or classify the pair INVALID if this precondition fails. Use no alternate candidate or manual staff assignment outside the native playbook. Record actual starting cash, founding loan, staff/payroll and opening stock. Setup debit = founding cash minus post-setup cash; retain different actual setup costs, staff and native RNG/candidate differences rather than equalizing cash or copying post-expansion state. Verify native cash-only open changed one store to two, one founding loan, no new debt, exactly one/two distinct Harbor level-1 stores, two expected SKUs each, full coverage, no reports, progression claims, manager delegation, industry or recurring routes. Stock target edits must preserve cash, loans, lots and other state except targets and derived stockHealth. A setup rejected/no-op or missing receipt is INVALID, not a result to rescue.

Use the prior two-store target helper as-is; for one store issue the same two native commands (or narrowly extract the shared command loop only if warranted; preserve existing HPA-1147 default two-store contract and tests). Do not repurpose its upgrade-dependent verdict or rewrite its historical evidence. Native RNG/event streams can diverge after the intervention; record notable event/modifier differences; do not force common outcomes, disable events or attribute every difference to demand. No manual clock changes.

## 3. Evidence and cash reconciliation

Read native DailyReport, DailyStoreReport/product reports and finance helpers; no shadow simulator, cost estimate in place of a receipt, or second financial ledger. Reuse `calculateMonthlyPayroll`, `summarizeStoreStaffing`, `getLifetimeRepaymentHistory`, `getTotalAmountDue`, `hasLoanArrears`, stock helpers. Capture the setup snapshot and final state; record the following for each arm:

- founding cash, setup debit, post-setup cash, staff/payroll, store/tile/SKU lots; report order 1–63, close cash at 7/30/60/63, minimum observable cash across setup and report before/after/pre-finance boundaries, first negative day if any.
- Actual payroll at closes 30/60 versus setup monthly payroll, scheduled/on-time/missed installment deltas and terminal arrears; original loan ID/principal preserved, no new borrowing/refinance. Use native lifetime deltas, not inferred payment counts.
- Totals for days 1–30, 31–60 and 1–63: revenue, gross margin, operating costs (payroll subset, never double-count), import spend, operating income, operating cash flow, financing cash flow, principal and interest paid; inventory loss expense separately. Per-store revenue, sales, operating costs and paid receipts/sales bounds for each expected SKU, not gross receipts mistaken for cash profit.
- Conservative paid-stock sales lower bound = max(0, reported sold units − opening units − any legitimate nonpaid receipts); ensure it is <= paid import units, and reconcile end lots against opening + receipts − sales − waste − shrink using native counters. Unauthorized grants, unexpected product/store rows, invalid counters or incomplete/mismatched reports are INVALID. A complete zero-paid-sales bound is valid economic failure, not missing evidence. Report the lower bound rather than assert exact provenance.
- Company-wide bridge (native accounting): each day cashAfter = cashBefore + operatingCashFlow + financingCashFlow; also verify netCashChange, first cashBefore equals post-setup cash, subsequent cashBefore equals previous close (no later actions), final state equals close 63. `operatingIncome` includes COGS/inventory losses and is not a cash measure. Verify report identities and finite numbers; no book value counted as cash.

Define for each seed, with two minus one:

- Delta recurring OCF = sum OCF days 31–60 (also report 1–63); delta income same window.
- Delta setup debit = setupDebit(two) − setupDebit(one). Raw terminal cash delta = −delta setup debit + delta cumulative OCF + delta cumulative financing cash flow. Reconcile exactly using same founding cash.
- Debt-adjusted terminal delta = [cash63 − getTotalAmountDue(final)](two) − same(one). Includes real setup capital; do not add it back for the payback claim. Separately show raw terminal delta + delta setup debit as an explanatory capital-excluded subtotal, not a payback verdict. Report both absolute and delta amounts, even when negative.

## 4. Fixed decision rule (before real ticks)

Validity is separate from economics. Missing/duplicate seed/arm, incorrect report order/count, unmatched or invalid setup/receipt, unauthorized actions/grants/new credit, non-reconciled cash or stock, missing/corrupt evidence => INVALID. No economic verdict from an invalid pair; report all invalid/missing reasons, exit nonzero. A completed arm may have zero paid sales, negative cash, unpaid payroll/loan, or negative income; these are economic failures when native evidence is valid.

Per-arm **SOLVENT** requires all of:

1. Every expected store/SKU has positive paid import units and positive conservative paid-stock sales bound.
2. No negative observable cash; full actual payroll at closes 30/60; no missed scheduled installment or terminal arrears; no new borrowing/refinance.
3. Both days 31–60 cumulative operating income and operating cash flow strictly positive.

Otherwise **NOT SOLVENT**, with failed predicates. The term describes this bounded observation, not legal insolvency. Per seed, expansion recurring contribution is positive only when delta OCF (31–60) > 0; short-horizon debt-adjusted cash payback signal is positive only when terminal delta >= 0 with both arms solvent and incremental setup debit > 0. Else report not demonstrated; a negative result is not proof expansion can never pay back. Report cash-only/financing differences explicitly. No new economic target invented for the entire roadmap.

Matrix verdict: **GO** for a future, separately scoped staged expansion investigation only when both one-store arms are SOLVENT; otherwise **NO-GO** for that next step. Always report both two-store solvency and contribution/payback classifications, independently of matrix verdict. No automatic change to expansion policy: if both one-store arms are solvent but a two-store arm fails, investigate deferring expansion; if either one-store arm fails, prioritize recurring margin/payroll/stock attribution instead; if both configurations are solvent in both seeds, use measured contribution and payback to scope the next experiment, not declare full acceptance. Valid GO/NO-GO exits 0; INVALID exits nonzero. No rescue run or adjusted criteria.

## 5. Implementation boundaries and verification

New narrow diagnostic module and spec under tests/balance, new evidence Markdown under docs/balance; no production source change. Reuse runBot and native reports. Existing HPA-1147 wrapper, prior verdict and evidence stay stable; avoid general experiment framework, extra data formats and generated logs in Git.

**Protocol chronology:** the prior evidence explicitly corrected a retrospective authorization and an executable protocol that was not committed before live results. Do not repeat that. This draft does not authorize execution. At implementation handoff, reconcile scope in Linear if changed; commit complete runner, fixed inputs, pure validity/verdict and synthetic tests before any live experimental tick (including tests or manual probe of the matrix). Record immutable commit SHA and commands; no live matrix in pre-lock unit tests. After lock run the exact four arms; deterministic same-code replays are verification only, with no changed inputs. If implementation must change after results, disclose exact differences, whether verdict was affected, and preserve original evidence; never call a later revision the original lock.

Acceptance is automated and evidence-based: synthetic predicate/invalid coverage; MCP-executed CLI end-to-end on exact commit (including actual native day-one setup, ticks, readback, report and CLI exit), repeat output byte-identically; check/lint/full unit suite; existing launch scenario calibration contracts green on same source without fixture edits. No UI, browser or visual screenshot acceptance (no player-facing changes); no backend or platform-specific change. Record evidence and limitations even on valid NO-GO. Keep HPA-717 open and do not waive its gates.
