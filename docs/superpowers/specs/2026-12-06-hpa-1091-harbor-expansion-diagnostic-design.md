# HPA-1091 — Harbor opening solvency and marginal expansion diagnostic

**Status: proposed; design-only draft.** Revised after [round 1](https://github.com/cwchanap/Serpens/pull/79#pullrequestreview-6213124694) and [round 2](https://github.com/cwchanap/Serpens/pull/79#pullrequestreview-6213438600). No new experimental ticks, implementation, balance change or acceptance claim.

- Linear: [HPA-1091](https://linear.app/cwchanap/issue/HPA-1091/balance-diagnostic-isolate-harbor-single-store-solvency-and-the-cost); parent HPA-717; prior HPA-721 (#73), HPA-1199 (#74–76), HPA-1147 (#78).
- Inspected base: main `00b727f94c1b5b7f1b075f77b5b97f242605df4f`.
- One ticket, one PR; extend this draft with implementation and evidence.

## 1. Question and non-goals

HPA-1147 closed under a checkpoint-specific waiver, not a balance pass. Its two fully staffed Harbor convenience stores with 450 water / 400 snacks paid-stock targets succeeded for seed 20260503; seed 20260515 had minimum cash −3,727 by close 60, days 31–60 operating income −1,989, and a day-62 accepted-no-op 8,000 upgrade. The latter was already negative before the upgrade.

**Hypothesis:** a stocked, fully staffed single Harbor convenience store can cover its recurring obligations through two payrolls; immediately opening a second store may erode liquidity or recurring company-wide cash. Measure both, not assume the outcome. The new information is principally the one-store trajectories; rerun the two-store arms cheaply on the same source without upgrades to obtain comparable day 62–63 cash.

Native transitions only. No production source changes, economy tuning, new credits or free stock, progression/bot changes, scenario repins, UI, assets, save migrations, alternate tiles/seeds/targets, rescue runs or annual sweeps. This is not annual payback or full ladder acceptance; HPA-717 and its gates remain open.

## 2. Fixed protocol and shared harness

| Dimension | Fixed choice |
| --- | --- |
| Seeds and order | 20260503 one, 20260503 two, 20260515 one, 20260515 two |
| Runtime | Convenience; Harbor City; 63 native daily closes (terminal day 64) |
| One | Native founding store; always run the staffing playbook; apply paid targets |
| Two | Same seeded founding recipe; cash-only day-one opening via the existing best legal Harbor candidate; staffing playbook; apply paid targets |
| Stock | Water reorder=target=450; snacks reorder=target=400 for every store |
| After setup | Native idle ticks; no upgrade or later discretionary action in either arm |

Use the existing `createFoundingGame` via `runBot` for both arms. No duplicate founding preflight solely to re-test determinism. Compare founding identity per seed from existing SetupReceipt fields (`debit + cashAfter`, `stores[0].tileId`, and founding loan identity/original principal); intentional expansion differences in staffing, lots, cash and RNG are not invalid. Use `runStaffingPlaybook` unconditionally for one store (idempotent with no shortage), `openSecondHarborStore` for two, and the shared `buildSetupReceipt` for actual setup cash debit, staffing/payroll, lots and original loan. Both arms must have the declared one/two distinct Harbor level-1 stores, both expected products per store, full coverage, day 1, no prior reports, extra credit, industry, routes, delegation or claims. Native setup/target failures are INVALID; no fallback. Verify actual post-target state rather than trusting `TargetsReceipt`, which currently echoes constants. Do not require identical founding-store staff after expansion: a native side effect is part of the policy contrast.

Widen `tests/balance/harborSelfFunding.ts` rather than duplicate its evidence pipeline:

- Parameterize `assertPostSetupInvariants(game, expectedStoreCount = 2)` and `applyHarborStockTargets(game, expectedStoreCount = 2)` by exact declared count (1 | 2). Historical callers keep the two-store default and guards; new callers pass one or two explicitly. Validate both expected SKUs and actual pinned values, never derive expected count from receipts.
- Extract typed core helpers inside this file: `runHarborDiagnosticArm<TArm extends string>(options)` with explicit arm, setup, expected count, paid-target policy and `upgradeDay: 62 | null`; `summarizeHarborDiagnosticArm(arm, { expectedStoreCount, expectUpgrade })` returning `BaseArmEvidence` with optional upgrade. Keep `runHarborSelfFundingArm(seed, arm, setup?, expected?)`, `summarizeHarborArm`, original ArmResult/ArmEvidence contracts (required upgrade), matched-start gate and positional test seams as thin historical wrappers. A required missing upgrade stays INVALID, including forged input; unexpected upgrade in no-upgrade mode is INVALID. No dummy receipt, optional-chaining churn or old fixture edits.
- Share `targetStateReasons(before, after)` from matchedStartStateReasons: check actual target/reorder readback and native stockHealth, then stripped-state deep equality allowing only pinned target fields and derived health. Invoke on each new arm before/after its day-one target commands; preserve old Par checks and reason ordering. For completed HPA-1091 arms also check day1 cash and opening lots against setup, actual expected store/SKU identities, target values and native health. Hardcoded buildTargetsReceipt output is not proof.
- Extract pure `solvencyFailures`, `collectFixedMatrixSlots`, and `armValidityReasons` before wiring the new runner. Share ordered complete reports, new borrowing, refinance, unexpected SKUs, catalog unchanged and summary invalid reasons. Keep legacy reason order: five common checks, mode-specific upgrade/free-receipt reasons, then summary reasons (a small ordered reason list suffices). Preserve historical pair/upgrade predicates. Reuse paid-stock bounds, stock reconciliation, cash, payroll and finance evidence; no generic framework.
- New `tests/balance/harborExpansionDiagnostic.ts` is a thin one/two wrapper taking a narrow structural pick of BaseArmEvidence including month-two OCF, plus slot/validity data. Both arms receive targets; do not reuse legacy control/treatment roles. Reuse existing Harbor constants rather than copying values.

## 3. Evidence and decision

Use the existing single native report traversal: accumulate `operatingCashFlowDays31To60`, `totalOperatingCashFlow` and `totalFinancingCashFlow` alongside existing month-two income. The thin wrapper renders these values without re-summing or slicing reports. Reuse paid-import and conservative paid-stock sales bounds and end-lot reconciliation. Report setup debit, cash checkpoints/minimum, paid bounds, actual/expected payroll, loan service/arrears, month-two income/OCF, full-run OCF/financing and terminal debt-adjusted cash. No extra monthly attribution columns or summing passes needed.

Validity precedes economics: exactly one of each pinned seed/arm, complete ordered 63 reports, valid native setup/target receipts with the declared store count, no unauthorized new borrowing/refinance or free receipts, no upgrade, unchanged level-1 catalog, consistent original loan set and valid stock evidence. Reuse existing invalid-arm machinery and checks. An incomplete or invalid pair cannot produce an economic verdict. Only in `expectUpgrade: false` mode, require first report cashBefore = setup cashAfter, consecutive cashBefore = previous cashAfter, and terminal state cash = last close. HPA-1147 retains its existing day-61/62 upgrade boundary checks: an upgrade changes cash between reports and legacy synthetic cash mutations must remain economic failures, not new INVALIDs. The engine already enforces per-day cash reconciliation in `simulateDay.ts`; no duplicate day-by-day ledger or separate algebraic validity gate. Compare actual founding cash per pair. Zero paid sales, negative cash, missed installments and nonpositive income/OCF are economic failures when evidence is valid.

For each valid arm **SOLVENT** requires all of:

1. Positive paid import units and conservative paid-stock sales bound for each expected store/SKU.
2. No negative observable cash (including pre-finance boundary), full actual payroll at closes 30/60, no missed scheduled installment or terminal arrears.
3. Days 31–60 cumulative operating income **and** operating cash flow strictly positive.

Extract shared `solvencyFailures` for criteria 1–2 only; keep HPA-1147's treatment free-receipt economic check, upgrade and matched comparisons unchanged, including ordering. HPA-1091 adds positive income/OCF to this helper's results. HPA-1091 treats new credit and unauthorized free receipts as INVALID for either arm (not duplicate economic predicates). For a valid non-solvent arm, print failure reasons. No legal insolvency claim.

For each seed print these **numeric** two-minus-one differences: Δ operating cash flow and Δ operating income days 31–60, Δ actual setup debit, Δ cumulative OCF and financing cash flow, Δ close-63 cash and Δ debt-adjusted cash63 (cash minus native total amount due). For interpretation show that raw cash delta is composed of −Δsetup + ΔOCF + Δfinancing; no extra verdict/gate. Debt-adjusted delta includes actual capital. Drop the short-horizon payback label: a negative 63-day delta does not establish long-term payback failure.

Matrix GO iff both one-store arms are SOLVENT and all four arms valid. Otherwise valid NO-GO; INVALID takes precedence. Report two-store solvency separately. GO points to a separately scoped expansion investigation (delay expansion if two-store arms fail; otherwise use the deltas); NO-GO points to recurring margin/payroll/stock attribution. No automatic policy changes. GO/NO-GO exit 0, INVALID nonzero. Reuse exit mapping and deterministic formatter conventions; keep historical PASS spelling for HPA-1147.

## 4. Regression, protocol and risks

**Historical regression gate:** existing HPA-1147 spec remains green; execute `bun tests/balance/harborSelfFunding.ts` and automate stdout comparison byte-for-byte via the plan's extraction and `diff -u` against the frozen “CLI output (verbatim)” fenced block in `docs/balance/hpa-1147-harbor-self-funding.md` (including final newline, no whitespace normalization). Do not edit the reference or relax old assertions. Preserve old INVALID guards and reason strings. On the same implementation source, deep-compare each no-upgrade two-store arm's reports 1–61 to its HPA-1147 treatment counterpart (same seed; day-62 upgrade happens before that tick). Memoize real matrices in the integration spec; do not compare to an unavailable historical full report dump. A mismatch blocks acceptance and requires investigation, not a new trial value.

**Simple pre-registration:** first implementation commit contains the shared pure helpers, structural evidence type including month-two OCF, pinned choices, pure decision rule and synthetic tests. Before committing, run type check, old HPA-1147 spec (its existing live tests are allowed) and new synthetic-only spec; all must pass. No HPA-1091 live matrix ticks before this commit. After it, live runner tests, setup debugging and fixed-arm execution are allowed. No rescue sweeps. Record the decision commit and actual execution SHA/commands in the evidence; disclose any post-live decision/protocol correction briefly with effect on results, preserving the original result when changed. No separate authorization ledger or repeated lock/re-pin process. Design review does not itself execute the experiment.

Risks: the main risk is a regression from widening the heavily validated old harness; default historical contract, existing spec and exact CLI fixture guard it. Optional upgrade handling must not weaken required-upgrade validity; use explicit expectation and tests for both modes. Same-source prefix equality catches changed two-store execution before the new no-upgrade period. Native event/RNG divergence after expansion is part of the contrast, not a controlled per-event effect; note this in limitations only. Keep the implementation small; estimate is not a line-count acceptance gate.

## 5. Acceptance

Pure synthetic verdict and new configuration-boundary tests; one memoized real-matrix integration test with same-source day 1–61 cross-check; old spec green and exact old CLI regression. MCP-executed end-to-end new CLI (native setup, all four arms, reports, verdict and exit status), with deterministic results consistent with the integration test; no additional manual replay ceremony required. `bun run check`, `bun run lint`, full unit suite (includes unchanged launch scenario contracts). Record evidence and limitations in `docs/balance/hpa-1091-harbor-expansion-diagnostic.md`. A valid GO or NO-GO completes this diagnostic, not wider acceptance; INVALID remains incomplete. No player-facing UI, screenshot/browser, native platform or backend acceptance applicable. Keep historical evidence frozen and all work in this PR.
