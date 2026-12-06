# HPA-1091 — Harbor opening solvency diagnostic implementation plan

**Status: draft plan only.** Extend this same PR; no production changes or experiment execution at planning checkpoint.

Design: [2026-12-06-hpa-1091-harbor-expansion-diagnostic-design.md](../specs/2026-12-06-hpa-1091-harbor-expansion-diagnostic-design.md). Ticket: [HPA-1091](https://linear.app/cwchanap/issue/HPA-1091/balance-diagnostic-isolate-harbor-single-store-solvency-and-the-cost). Baseline main `00b727f94c1b5b7f1b075f77b5b97f242605df4f`.

## Scope and reuse

| Existing module | Reuse |
| --- | --- |
| tests/balance/bots.ts | createFoundingGame, runBot idle hook, runStaffingPlaybook |
| tests/balance/harborSelfFunding.ts | HARBOR_SEEDS, openSecondHarborStore, applyHarborStockTargets for two stores; read prior receipt/validation patterns, do not reuse its upgrade-required verdict |
| src/lib/scenarios/runtime.ts | native applyGameCommand, including target changes and daily advance |
| src/lib/game/types.ts, simulateDay.ts, reports.ts | native DailyReport/Store reports, cash identity, report windows |
| src/lib/game/finance.ts, staffing.ts, stock.ts | native finance, payroll, stock and coverage helpers |
| vite.config.ts | server project already includes tests/**/*.spec.ts |

Add `tests/balance/harborExpansionDiagnostic.ts`, `tests/balance/harborExpansionDiagnostic.spec.ts`, `docs/balance/hpa-1091-harbor-expansion-diagnostic.md`. Keep previous report and design files frozen. Prefer no changes to prior harness; a narrow shared target-loop extraction is permitted only if duplication warrants it and prior behavior remains covered. No new dependencies or generic framework.

## Task 1 — Build synthetic validation and verdict tests

- [ ] Define typed arm keys (one/two), fixed seeds, horizon, receipt/evidence DTOs and decision functions. Write table-driven synthetic tests first; no actual experimental ticks here.
- [ ] Test exactly two seeds × two arms, duplicate/missing/unexpected keys, day ordering, matched founding snapshot and unchanged founding configuration, store count and SKU set, failed native setup, unauthorized debt/grants/actions, bad lot and cash reconciliation, missing/invalid values.
- [ ] Test valid economic failure separately: zero paid sales, negative cash at pre-finance boundary even if close recovers, payroll mismatch, missed installment, terminal arrears, zero/negative days 31–60 income or cash flow. Include mixed seeds, both solvent, both failing, and independent recurring/payback signs. Test raw delta reconciliation including setup and finance, equal terminal delta, and the positive setup-cost requirement. Never interpret missing evidence as a zero.
- [ ] Test deterministic formatting, fixed row order and CLI return mapping (GO/NO-GO = 0; INVALID = nonzero) through synthetic evidence. Importing module must not execute or print.

## Task 2 — Implement native runner and evidence

- [ ] Capture identical native founding snapshots before branching; verify real hook state. Use native staffing for one store and prior cash-only second-store helper for two. Apply the same per-store 450/400 targets with native commands and verify actual target readback without stock/cash grants. Validate both setups before their first tick, preserving true setup cash difference and native RNG; do not repair invalid setups.
- [ ] Run idle with only day-one setup and no upgrade/other actions. Capture native reports and final state. Use explicit narrow result union for complete vs invalid, including reasons and observed tick count where known. Complete other independently valid arms in fixed order; no alternative seed/tile.
- [ ] Summarize actual cash, payroll, repayments, per-SKU paid provenance bounds, native income/OCF, paired bridge and debt-adjusted terminal cash. Keep pure summarization and decision code independent of the runner. Reuse existing native utilities and typed receipts; no copied upgrade logic. Include event divergence as context rather than a causal attribution.
- [ ] Add direct-execution guard consistent with `harborSelfFunding.ts` (`pathToFileURL` and `import.meta.url`). CLI prints a compact deterministic Markdown table and per-seed classifications with failure/invalid reasons and cash bridge; no timestamps/host paths. Synthetic unit test seams do not alter direct execution.
- [ ] Run synthetic focused tests, type check and lint. Keep prior harness specs intact. Record the complete implementation/predicate commit SHA **before** any live experimental matrix ticks. No pre-lock live runner test, debugging trial, or manual seed probe. Preserve the actual chronology in the evidence.

## Task 3 — Execute and record the locked diagnostic

- [ ] On implementation handoff, ensure Linear scope still matches design; if it changes, reconcile before execution. Recheck source identity, commit the fixed runnable protocol and tests, record SHA, tool/runtime versions and ordered matrix. No live runs in the design-only checkpoint.
- [ ] Via MCP execution, run the exact CLI on the locked commit, retain stdout/stderr/exit, and execute one exact deterministic verification replay; compare bytes and exit codes. No additional experimental arms, parameter changes or rescue retries.
- [ ] Record all four per-arm setups, cash/stock/loan observations, window totals, exact deltas, reconciliation, classifications and known limitations in the new evidence Markdown. Distinguish observed negative cash from accounting profit; show the full setup cost in the terminal comparison. Log all invalid/missing arms; do not call invalid a completed economic result. Preserve original locked result if later fixes are required; disclose changes and whether they affect it.
- [ ] Report next-step implication per design. Do not retune, modify scenarios, waive HPA-717 thresholds or declare broad balance acceptance. Large outputs stay out of Git.

Suggested commands on the implementation runner (Bun, existing workspace dependencies):

```sh
bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts
bun run check
bun run lint
# Commit the complete protocol before the following native experimental execution.
bun tests/balance/harborExpansionDiagnostic.ts
# Exact deterministic replay, compare stdout/stderr/exit on the same code.
bun run test:unit -- --run --project server src/lib/scenarios/runtime.spec.ts -t "launch scenario calibration contracts"
bun run test:unit -- --run
git diff --check
```

Use ordinary CI for full unit coverage; run the focused prior harborSelfFunding.spec.ts if the previous target helper is touched, with any exact real-matrix verification after the new protocol is locked. A green unrelated/stale run cannot certify the new evidence.

## End-to-end acceptance (automated)

- [ ] MCP executes the diagnostic CLI from the locked implementation commit, including real native founding, opening, staffing, target commands, 63 daily closes for each of the four arms, finance and inventory observations, deterministic reports and exit status. Compare same-source replay byte-for-byte. A valid GO or NO-GO satisfies the diagnostic deliverable, not the wider economy; INVALID is explicitly reported and remains an incomplete diagnostic, not a successful result.
- [ ] For both pairs, the pre-branch snapshots match; no unapproved mutation, credit, later action, or grant; receipts reconcile, paid-stock bounds are evidence-based, and all per-arm and paired verdicts follow design §4. No forced positive outcome. All economic failures disclosed.
- [ ] Focused synthetic tests, check/lint, full unit suite, unchanged launch scenario calibration contracts pass. Any source change after lock is documented accurately.
- [ ] New evidence file records protocol chronology, command/result, per-arm and pair outcomes, limitations and recommended next bounded action; historical HPA-1147 evidence and HPA-717 roadmap remain intact.
- [ ] No player-facing UI, mockup, screenshot, browser acceptance or native acceptance is applicable to the headless harness; no backend service or platform-specific change. No new assets. If scope grows to runtime/UI, split into a separate task rather than silently widening this one.

Single PR throughout: start with these two documents, then runner/tests and locked evidence on this branch. Do not open an implementation-only follow-up PR for this ticket.