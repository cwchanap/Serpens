# HPA-1102 — Delay Harbor expansion until after the first payroll

**Status: proposed design only, revised after [review round 1](https://github.com/cwchanap/Serpens/pull/80#pullrequestreview-6252650477).** No implementation or new simulation results. One ticket / one PR; implementation and evidence will extend this draft.

- Linear: [HPA-1102](https://linear.app/cwchanap/issue/HPA-1102); parent [HPA-717](https://linear.app/cwchanap/issue/HPA-717).
- Baseline: main `0d4806b5716f22911387d357750e01f6bc783c52` (merged PR #79).
- Prior evidence: [HPA-1091](../../balance/hpa-1091-harbor-expansion-diagnostic.md), [HPA-1147](../../balance/hpa-1147-harbor-self-funding.md), [economy pass](../../balance/economy-pass.md).

## 1. Hypothesis and scope

HPA-1091 established single-store solvency through close 63 on both seeds. Immediate expansion consumed 22,691 / 22,240; seed 20260515 fell to −3,727 and month-two income/operating cash flow (OCF) were −1,989 / −1,429. HPA-1091 explicitly directs a delay investigation before economic changes.

**Expected outcome: NO-GO is plausible, particularly on seed 20260515.** Founding cash was 32,000 on both seeds; waiting through close 30 leaves only 29,795 / 29,380 (−2,205 / −2,620), not more opening capital. At unchanged setup cost the remaining cash would be 7,104 / 7,140, before day-31 operations. The immediate two-store arm on 20260515 already showed recurring weakness: days 31–60 income −1,989 vs +3,297 for one store (−5,286 incremental); payroll 21,756 vs 11,274; paid-stock water bounds 2,737 / 2,711 vs 3,600. A delay does not change the pricing or cost formulas. It may still alter demand allocation, starting inventory, employee availability/quality, and subsequent native RNG/events; those are the unknowns to measure, not grounds for predicting a rescue. Compare a fixed day-31 opening with the matched controls. Ninety-three closes give a successful delayed store 63 operating closes including payrolls 60 and 90.

No production code, economy constants, scenario pins, progression, bot policies, save/UI/art, upgrade, emergency credit, free grants, event decisions, alternative seed/tile/date/stock-target sweeps or annual progression test. This is a finite diagnostic, not an automatic expansion policy, annual payback finding or HPA-717 completion.

## 2. Fixed experiment

| Arm | Day 1 (before close) | Day 31 (before close) | Through close 93 |
| --- | --- | --- | --- |
| one | Founding store, staff, paid targets | No action | Idle |
| immediate | Same founding recipe, open second store, staff, paid targets | No action | Idle |
| delayed | Identical to one | Open same second-store tile, staff, targets on new store only | Idle if successful |

- Seeds and order: 20260503 one/immediate/delayed, then 20260515 one/immediate/delayed. Convenience in Harbor City. Six fixed slots, 93 native daily closes for each successful trajectory (terminal day 94).
- Use the existing shared Harbor runner, with its `runBot('idle', 'convenience', seed, days, onDay)` hook executed before `advanceDay`. Day 31 is immediately after close 30, not a cash-triggered policy.
- Fix the second tile on the untouched day-one founded state using `bestExpansionCandidate`; compare its ID per seed across immediate and delayed. Require Harbor. No re-ranking or fallback. The one and delayed arms' day-one setup states and reports 1–30 must match; compare founding identity across all three.
- Water reorder = target = 450; snacks = 400 from each store's opening. Day-one targets use existing helpers. Day 31 sets only new-store targets and reads back all; do not reissue the founding targets (native no-change commands fail the existing helper).
- Use the native cash-only `openStore` command and existing staffing playbook; no finance-opening path, upgrades or other discretionary actions. Opening lots are ordinary native nonpaid opening provenance, not paid imports.

### Native opening/coverage failure

Expect opening to be affordable (both close-30 cash balances exceed their historical native setup debits; unchanged tile/archetype cost and initial cap 3). Do not build a separate 93-day trajectory for blocked opening or staffing shortage. At the day-31 hook, verify an effective new level-1 store on the pinned tile, native debit, staffing and targets. Native rejection or an accepted no-store result (including a native location/cash/cap decision), or a demonstrated staffing shortfall, is a **policy failure**: record the specific native reason and matched 30-close prefix, stop before close 31, and continue the other matrix slots. No retry, fabricated receipt or post-failure simulation. Generic unexpected exceptions, missing hook/receipt, target failures and contradictory successful-open state are INVALID, not automatically NO-GO. Day-one setup failures are INVALID (fixed controls).

Use a narrow local outcome captured in the hook closure; the shared runner can keep its existing error contract. Only a recognized native policy failure at the exact day-31 boundary with 30 valid matched closes maps to NO-GO; other runner errors remain INVALID. Do not label an aborted arm SOLVENT or report its unavailable close-93 deltas. No new engine mode or decision-queue preservation contract.

## 3. Extend the existing Harbor core

Reuse `tests/balance/harborSelfFunding.ts`, not a parallel runner or report summarizer. The existing shared functions already provide day-one setup, native simulation, report traversal, stock/finance/continuity checks and formatting.

- `runHarborDiagnosticArm`: accept `days` (default 63) and an optional post-day-one `onDay(state, day)` passthrough. HPA-1102 uses 93 and the single day-31 hook. Preserve historical upgrade handling, day-one guards and error order. The HPA-1102 module owns its local opening receipt/outcome; no scheduler.
- Extract `openHarborStoreOnTile(game, seed, tileId)` from `openSecondHarborStore`'s native command block and reuse the existing staffing helper. Keep the day-one wrapper's existing guards; use a small typed/native failure distinction only where necessary for the day-31 policy outcome. Build one existing `SetupReceipt` for each successful boundary via `buildSetupReceipt(cashBefore, game)` after staffing/targets; verify actual store addition and native debit at the hook. No second receipt schema. Extract a per-store target helper; retain old command order/guards.
- Extend the shared `summarizeHarborDiagnosticArm` accumulation with `days` and ordered `receipts: SetupReceipt[]` (default day-one receipt only). A store is born at the first receipt that lists it; use its opening lots once. Validate cash continuity against each receipt boundary. Catalog comparisons use the expected active store IDs/products at each boundary and terminal state. A later receipt must not reset founding lots, founding loan identity or historical repayment counters. Keep the existing day-one snapshot/upgrade checks.
- Derive final complete-month window from the horizon (63 → 31–60; 93 → 61–90) and collect complete-month income/OCF, cash checkpoints and actual payrolls in the same traversal. Include the terminal debt-adjusted cash and total direct setup debits. Use a small common horizon-aware evidence face with a 63-day projection for legacy `BaseArmEvidence`/`ArmEvidence` callers so existing keys, runtime shapes and historical reason order stay intact. The incomplete-report reason must reflect the selected horizon. No generic event framework and no duplicate report loop.
- New `tests/balance/harborDelayedExpansion.ts` is a thin protocol/decision/CLI module over that core: one/immediate reuse existing setup/target recipe with 93 days; delayed uses one-store setup and closure for the single day-31 hook. Reuse `armValidityReasons`, paid-stock and cash/loan solvency checks, `collectFixedMatrixSlots` and `exitCodeFor`. Separate the legacy payroll predicate from the shared solvency conditions without passing a bogus day-31 payroll to the old 30/60 equality gate.

## 4. Evidence and measurements

Keep existing native invariant checks; do not add an adversarial/forged-receipt validation framework. Exact six slots, valid founding identity, fixed tile and hook, matched one/delayed prefix, complete ordered reports 1–93 for finished trajectories, expected active stores/SKUs, native target readback, no upgrades/grants/new credit, stock and cash reconciliation. An aborted policy-failure slot accounts for a valid attempt, not a full trajectory; check its captured prefix against the matched one-store arm and do not summarize it as if it ran 93 days. Use the shared slot audit with an HPA-1102 accounted-slot outcome (completed trajectory or proven day-31 policy failure); do not widen historical raw-arm result contracts. Missing/duplicate slots and other integrity failures still take precedence.

- Cash: include pre/post receipt boundaries, native cashBefore, pre-finance cash and cashAfter. At a successful day-31 boundary close30 cashAfter equals receipt cashAfter + debit, and receipt cashAfter equals close31 cashBefore. Otherwise apply existing continuity, including terminal cash. Reconcile terminal cash with founding cash − sum of direct debits + cumulative OCF + financing cash flow. Verify day-31 debit against `getExpansionSetupCost`.
- Stock: initialize each store/SKU bound from first appearance in a valid receipt, reject reports before birth, use the existing accumulation/paid-sales bound and final stock balance. New-store opening lots are nonpaid; other free receipts remain invalid. Verify native active-store/catalog transitions without new synthetic permutations of every malformed row.
- Payroll: report native `payrollCost` at closes 30/60/90. `simulateDay.ts` always charges the full `calculateMonthlyPayroll` on payroll days; unaffordable payroll is captured by cash. No payroll snapshots or separate HPA-1102 equality gate. HPA-1147/HPA-1091 payroll predicates stay unchanged.
- Finance: retain original founding loan identity, cumulative financing and native repayment history, no missed/late scheduled installment or terminal arrears for solvency, no new principal or refinance. A paid-off founding loan remains valid native history.
- Output: cash at closes 7, 30, 60, 63, 90, 93; minimum observable cash; actual payrolls; income and OCF for 31–60 and 61–90; full-run operating/financing flows; direct setup/expansion debits; paid-stock bounds; coverage; terminal cash minus native total amount due. One/delayed equality for closes 1–30 is a meaningful protocol check; no extra one/immediate historical prefix replay because the shared runner and byte-exact historical CLI gates already cover that path.

## 5. Fixed decision

A valid completed arm is SOLVENT iff paid imports and conservative paid-stock sales bounds are positive for every active store/SKU; observable cash is nonnegative; scheduled loan payments are timely with no terminal arrears; and both company income and OCF during closes 61–90 are strictly positive. Full staffing/effective opening at day 31 is an additional delayed-policy prerequisite. Print native payrolls but do not make payroll equality a separate criterion.

GO iff all six slots are accounted for without integrity defects, both delayed arms successfully open and staff, both are SOLVENT, and each delayed arm has strictly positive incremental income AND OCF during 61–90 versus its same-seed one-store control. Otherwise valid NO-GO (including a proven blocked opening/shortage); INVALID takes precedence even if another slot is a policy failure. One/immediate solvency is diagnostic, not a separate gate. GO/NO-GO exit 0; INVALID nonzero. Freeze this rule in the design before any live execution; no threshold/seed/tile/date changes after observing results.

Print delayed-minus-one and delayed-minus-immediate same-calendar deltas for valid completed pairs: final-month income/OCF, actual direct debits, cumulative OCF/financing, cash93 and debt-adjusted cash93. Suppress unavailable deltas for stopped or invalid arms. Negative terminal cash differences may coexist with positive recurring contribution; neither proves annual payback. Native RNG/events may diverge after expansion, so this measures the policy, not an isolated event effect.

GO licenses a separate pacing/payback review only. Expected NO-GO next step: investigate seed 20260515's two-store recurring contribution (sales/paid-stock availability, demand allocation, payroll and margin) relative to its one-store control; if the actual first failed gate is opening/staffing instead, report that first. No tuning or roadmap closure in this PR.

## 6. Acceptance

- This revised design fixes the rule before live execution. After design review, build and test the shared core with a native delayed-arm invariant spec early. No economic-result-dependent edits to the protocol; disclose any necessary deviations. Record actual execution revision in evidence, not a separate decision-commit ceremony.
- Small decision-table tests cover GO, parameterized genuine gate failures, a passing other seed, a failing immediate-only control, a proven day-31 policy failure and INVALID precedence; retain existing historical tests. One memoized native matrix verifies validity, fixed tile/debit, birth/continuity/stock, actual targets and the 30-close matched prefix. No extra historical replay or forged-input matrix.
- MCP-executed native CLI E2E: six accounted slots, deterministic byte-identical rerun, valid result (GO or NO-GO), both old CLI transcripts byte-exact and their specs green. Record output, exit, execution revision, findings and next step in `docs/balance/hpa-1102-harbor-delayed-expansion.md`. INVALID requires fixing evidence, not alternate policy.
- `bun run check`, `bun run lint`, full `bun run test:unit -- --run` (both projects), `git diff --check`. No app UI/backend/assets/platform change; screenshot, visual parity and native platform E2E are N/A. CLI is the affected end-to-end surface; no human acceptance criterion.
