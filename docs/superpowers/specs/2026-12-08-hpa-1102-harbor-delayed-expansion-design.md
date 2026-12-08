# HPA-1102 — Delay Harbor expansion until after the first payroll

**Status: proposed design only.** No implementation or new simulation results. One ticket / one PR; implementation and evidence will extend this draft.

- Linear: [HPA-1102](https://linear.app/cwchanap/issue/HPA-1102); parent [HPA-717](https://linear.app/cwchanap/issue/HPA-717).
- Baseline: main `0d4806b5716f22911387d357750e01f6bc783c52` (merged PR #79).
- Prior evidence: [HPA-1091](../../balance/hpa-1091-harbor-expansion-diagnostic.md), [HPA-1147](../../balance/hpa-1147-harbor-self-funding.md), [economy pass](../../balance/economy-pass.md).

## 1. Hypothesis and scope

HPA-1091 established that both single-store arms are SOLVENT through close 63: minimum cash 29,795 / 29,380. Immediate expansion consumed 22,691 / 22,240. Seed 20260515 fell to −3,727 and month-two income/operating cash flow (OCF) were −1,989 / −1,429. Seed 20260503's immediate expansion was solvent but still ended 17,519 below the single-store arm in cash. HPA-1091 explicitly directs a delay investigation before economic changes.

Test whether waiting through the first payroll and then opening the same second store produces a solvent, incrementally productive business on both seeds. Day 31 is a single preselected calendar boundary, not a discovered optimal opening time. The common 93-close horizon gives the delayed store 63 native operating closes, including payroll closes 60 and 90; it avoids declaring victory simply because the second payroll was moved beyond the observation window.

No production code, economy constants, scenario pins, progression, bot policies, save/UI/art, upgrade, emergency credit, free grants, event decisions, alternative seed/tile/date/stock-target sweeps or annual progression test. This is a finite native diagnostic, not an automatic expansion policy, annual payback finding or HPA-717 completion.

## 2. Registered experiment

| Arm | Day 1 (before close) | Day 31 (before close) | Through close 93 |
| --- | --- | --- | --- |
| one | Founding store, staff, paid targets | No action | Idle |
| immediate | Same founding recipe, open second store, staff, paid targets | No action | Idle |
| delayed | Identical to one | Open same second-store tile, staff, targets on new store only | Idle |

- Seeds, order: 20260503 one/immediate/delayed, then 20260515 one/immediate/delayed. Convenience in Harbor City. Exactly six slots; no extra treatment arms.
- Native `runBot('idle', 'convenience', seed, 93, onDay)` executes the day hook before `advanceDay`. Day 31 follows close 30 (first payroll). Terminal day 94.
- For each seed use the existing deterministic `bestExpansionCandidate` on the untouched day-one founded state to fix the second tile. Record its actual ID and require the immediate opening and delayed attempt to use that ID; do not re-rank candidates on day 31 or choose based on economics. Require Harbor. The one and delayed day-one setup states and reports 1–30 must deep-equal; verify same founding identity across all three.
- The old native target recipe is water reorder = target = 450, snacks = 400 for every active store. Day-one immediate and one-store paths use existing helpers. The delayed day-31 commands affect only the new store; the founding targets are read back, not reissued (the existing helper rejects no-change commands).
- Native `openStore` via `applyGameCommand`, not `financeRetailStoreOpening`. No extra funding. Native `runStaffingPlaybook` over the resulting stores; observe coverage and shortages, with no retries outside this single hook. Actual cash debit includes all opening-boundary changes. Opening lots supplied by the normal native store creation are accounted for as nonpaid opening provenance, not a new subsidy or paid import.

### Command outcome

Require an effective opening to add exactly one distinct level-1 convenience store on the fixed tile, in Harbor, with the founding store unchanged in identity/catalog. Inspect actual before/after states, not just ok/changed. In `placement.ts` / `state.ts` a blocked opening can append a location/cash/cap decision without adding a store; this is a valid blocked outcome when the native reason and economic no-change are proven (cash, stock, staff, loans, store IDs and levels unchanged). Keep the actual returned state including its native decision; do not resolve it, retry, substitute a tile or synthesize an opening. Continue native closes on the resulting single-store state. A successful opening but real hiring-market shortfall, documented by the native playbook/coverage, is a valid policy NO-GO; complete the trajectory with actual staffing and targets. A malformed receipt, unexplained state change, missing hook, target command failure/readback mismatch or impossible store/catalog is INVALID. Day-one setup failures are INVALID because those arms must reproduce the historical same-source controls.

## 3. Minimal harness changes

Current `tests/balance/harborSelfFunding.ts` has fixed 63-day runner, day-one-only setup/receipt and a report accumulator that assumes all stores exist at day one, with one expected payroll. Do not pretend a day-31 opening was day-one setup or repurpose the day-62 upgrade seam.

- New `tests/balance/harborDelayedExpansion.ts` owns the fixed slots, one day-31 hook, small typed receipt/summary, verdict and deterministic CLI. Use `runBot` directly; do not duplicate the day loop or build a general scheduler. Reuse `setupSingleHarborStore`, `openSecondHarborStore`, `buildSetupReceipt`, `harborFoundingIdentity` / `foundingIdentityReasons`, `HARBOR_SEEDS`, `HARBOR_TARGET_PRODUCT_IDS`, `harborTargetFor`, `targetStateReasons`, `collectFixedMatrixSlots`, formatting and `exitCodeFor` where their existing contracts fit.
- Extract only a per-store paid-target command helper from `applyHarborStockTargets`, preserving old order/guards; use it for the new store, then validate all targets with `targetStateReasons`. Use the existing staffing playbook/typed BotLedger and native `summarizeStoreStaffing`; capture its real result and coverage, not a fabricated fully staffed state. No changes to existing 63-day runner, historical result or evidence contracts.
- Record day-one post-target snapshot, setup receipt, actual selected tile and opening outcome with day, command result, before/after cash, stores/levels/lots, payroll, original loan identity and actual coverage. For day 31 capture pre-open, after-open and post-staff/target boundary as narrow receipts; no full per-day state duplication. Opening cash must equal native `getExpansionSetupCost` for a successful cash-only command; itemize any other native boundary cash movement rather than hiding it.
- A small dedicated 93-day summary traverses the native `DailyReport` list once. Share the existing paid-stock provenance arithmetic via a narrow helper if useful; use the existing stock/finance native helpers rather than a second simulation. The old fixed-day solvency helper assumes payroll 30 and 60 are equal to the setup receipt, so evaluate the new three scheduled payrolls against their own native pre-close snapshots instead of falsifying legacy inputs. No general-purpose diagnostic framework.

## 4. Validity and measurements

Validity precedes economics. Exact expected seed/arm slots, complete ordered reports 1–93, terminal day 94, day-one identity/targets, correct opening day/tile/outcome, exact store/SKU membership before and after opening, no unauthorized actions or new credit/free receipts. Guard missing/duplicate evidence and report reasons (INVALID, no paired deltas for affected slots). Compare one/delayed reports 1–30; compare one/immediate reports 1–63 against the same-source HPA-1091 runs. No historical evidence file modifications.

- Cash: include initial/post-setup, all report cashBefore, cashBefore + OCF, cashAfter, pre/post day-31 boundary and terminal cash in minimum observable cash. Cash continuity: setup cashAfter = report 1 cashBefore; between every consecutive close, require equality except the recorded day-31 opening boundary. Then close30 cashAfter = opening cashBefore and actual post-command cash = close31 cashBefore; terminal state = close93 cashAfter. Validate opening debit and reconcile cash93 = founding cash − actual setup/opening debits + cumulative OCF + financing cash flow. No double-count of direct capital or financing.
- Paid stock: declare each expected (store, SKU) and birth day; day-one receipts supply founding/initial store opening lots, day-31 actual new-store lots supply only its new entries (do not reseed founding lots). Validate no new-store report before its birth and exact store/product rows during its lifetime. Accumulate paid imported units/spend, sales, waste, shrink and nonpaid receipts. Native opening lots are conservatively nonpaid. Other free receipts or unpriced positive imports invalidate; no warehouse supply. Lower bound = max(0, sold − opening units − other nonpaid units), cannot exceed paid units. Reconcile final lots against opening + received − sold − waste − shrink. Zero paid imports/sales are economic failures, not missing evidence.
- Payroll: collect actual expected native `calculateMonthlyPayroll` from staff immediately before each payroll close 30, 60, 90 (after any scheduled hook). Verify against report.payrollCost; report both. The native `simulateDay` computes payroll from productionGame.staff before XP; don't multiply a day-one value by number of stores.
- Finance: original founding loan ID/principal, lifetime scheduled/on-time/missed counts since setup, terminal arrears and total due; no borrowed/refinanced principal, new loans or hidden financial actions. Preserve native loan lifecycle and repayment history. Report missed or late service as economics, not INVALID merely because cash is negative.
- Metrics: cash at closes 7, 30, 60, 63, 90, 93, minimum observable cash, income and OCF in closes 31–60 and 61–90, total OCF, total financing, capital debit, terminal debt-adjusted cash (cash − native total amount due), paid-stock bounds, payroll and finance. Include store-level sold/import counts and coverage as useful attribution, not new acceptance thresholds.

## 5. Precommitted decision

For valid arms report SOLVENT iff: expected store/SKU paid imports and lower-bound sales are positive; nonnegative observable cash; full actual payroll at 30/60/90; no missed or late scheduled installments or terminal arrears; strictly positive company income AND OCF during closes 61–90. For delayed opening, separately require an effective opening and full coverage at the hook. Report failed criteria. A blocked delayed arm is evaluated on its actual one-store trajectory but cannot count as successful expansion.

Matrix GO iff all six arms are valid AND both delayed arms meet opening/coverage and solvency AND each delayed arm has strictly positive incremental income AND OCF over its same-seed one-store control during closes 61–90. Otherwise valid NO-GO. INVALID takes precedence; GO/NO-GO exit 0, INVALID nonzero. One/immediate solvency is diagnostic, not a separate gate. No threshold adjustment or rescue after looking at data.

For each seed, print same-calendar delayed minus one and delayed minus immediate deltas: final-month income/OCF, setup/opening debit, cumulative OCF/financing, cash93 and debt-adjusted cash93. Include the capital/cash equation. A negative terminal capital-adjusted delta can coexist with positive recurring contribution; neither proves annual payback. Native events and RNG can diverge after the opening; this is a policy contrast, not isolated causal attribution for each event or identical post-opening staffing. GO only licenses a separate review of expansion pacing/payback; NO-GO directs analysis of the first failed gate (affordability, staff, cash or recurring contribution). No tuning or roadmap closure.

## 6. Acceptance

- Before any new-protocol live tick, commit fixed inputs, pure validity/verdict and synthetic tests; record SHAs of pre-live protocol and actual execution and all post-live changes. No live experimental execution during design review.
- MCP-executed end-to-end CLI, six exact native runs; rerun byte-identically, record stdout/stderr/exit, validation reasons, observed results and next step in `docs/balance/hpa-1102-harbor-delayed-expansion.md`. Valid NO-GO completes the diagnostic; INVALID requires correction of evidence, not an alternate policy.
- Both historical diagnostic specs and CLI stdout byte-for-byte against frozen evidence, and same-source prefix checks. `bun run check`, `bun run lint`, full `bun run test:unit -- --run` (server and client; install matching Playwright browser if needed), `git diff --check`. Existing scenario contracts remain green.
- No app UI, backend, assets or platform-specific changes, so browser screenshot/visual parity and native platform E2E do not apply. CLI is the affected end-to-end surface; no human acceptance step.
