# HPA-1091 — Harbor opening solvency diagnostic implementation plan

**Status: design-only draft; revised after [review](https://github.com/cwchanap/Serpens/pull/79#pullrequestreview-6213124694).** Extend this same PR. No production changes or experiment execution at this checkpoint.

Design: [2026-12-06-hpa-1091-harbor-expansion-diagnostic-design.md](../specs/2026-12-06-hpa-1091-harbor-expansion-diagnostic-design.md). Ticket: [HPA-1091](https://linear.app/cwchanap/issue/HPA-1091/balance-diagnostic-isolate-harbor-single-store-solvency-and-the-cost). Baseline main `00b727f94c1b5b7f1b075f77b5b97f242605df4f`.

## Reuse and file scope

| File | Work |
| --- | --- |
| tests/balance/harborSelfFunding.ts | Widen shared runner/setup/targets/evidence narrowly; extract common validity and solvency helpers; preserve historical wrapper and CLI |
| tests/balance/harborSelfFunding.spec.ts | Keep existing assertions; adjust only types/fixtures for explicit modes if necessary; add targeted boundary coverage where relevant |
| tests/balance/harborExpansionDiagnostic.ts | Thin one/two setup, fixed four slots, verdict and report wrapper |
| tests/balance/harborExpansionDiagnostic.spec.ts | Synthetic verdict/exit and mode checks; memoized real-matrix/prefix regression |
| docs/balance/hpa-1091-harbor-expansion-diagnostic.md | Recorded result, commands, decision and execution SHAs, limitations |

Reuse `runBot`, `runStaffingPlaybook`, `createFoundingGame` in bots.ts, `openSecondHarborStore`, receipt construction and existing stock/finance/report validation in harborSelfFunding.ts, `summarizeReports` in reports.ts for month windows. No production source changes, new dependency, parallel evidence pipeline, or general experiment framework. Keep prior design/evidence frozen.

## Task 1 — Commit decision rule first

- [ ] Extract existing overlapping solvency checks into a shared pure helper; preserve HPA-1147's treatment failure order/messages and distinct upgrade and comparison criteria. Implement pure HPA-1091 one/two verdict with pinned seeds, horizon, stock targets, no-upgrade schedule and new credit/free receipts classified INVALID. Both valid one-store arms must pass paid-stock, cash, payroll, debt service and positive month-two income/OCF for GO. Two-store economics are independent observations, not a matrix GO condition.
- [ ] Synthetic tests cover valid GO/NO-GO, mixed seeds and zero/negative income or OCF; missing/duplicate/unexpected slots or invalid evidence takes precedence; CLI exit mapping. Reuse existing detailed predicate tests rather than duplicating them. No payback-label tests; terminal differences are numeric evidence.
- [ ] Commit the pure decision/pinned choices and tests before the first HPA-1091 live matrix ticks. This commit is the decision pre-registration, not a freeze of the entire runner. Subsequent live integration tests/debugging are allowed on the fixed inputs.

## Task 2 — Widen the existing harness

- [ ] Export/reuse setup receipt builder and parameterize setup validation by declared count. Always call the existing staffing playbook for one store; use openSecondHarborStore for two. Reuse the seeded founding recipe; compare actual pre-setup cash/tile/founding-loan identity, no repeated determinism preflight or matching post-expansion staff.
- [ ] Widen target application to at least one store, verify both SKUs and exact native target readback with no cash/lots granted. Use the same 450/400 command loop for both configurations.
- [ ] Extract the narrow shared runner or add explicit setup/upgrade options, preserving HPA-1147's default signature, positional test seams and matched-start preflight. New modes use one/two stores, both paid targets, upgradeDay null. Retain real receipts, native 63 idle ticks and invalid-result tagging. A required but missing upgrade remains invalid for old mode, an unexpected upgrade is invalid for new mode; never fabricate an upgrade receipt.
- [ ] Widen summarizeHarborArm's shared traversal with explicit expected store count and upgrade expectation; keep catalog, lot reconciliation, paid bounds, observable cash and native payroll/loan evidence. Add month-two OCF. Reuse shared validity and fixed-slot checks, not legacy control-vs-treatment matched post-setup requirements for the new policy comparison. Retain historical type/receipt contracts, reasons, order and formatting in the old wrapper. Test count mismatch and missing/unexpected upgrade mode; verify no-upgrade continuity from setup through final close.
- [ ] Run the old spec, then run the historical CLI and compare stdout exactly against the frozen fenced “CLI output (verbatim)” text including final newline, with no normalization. Fail on mismatch; do not update the historical evidence to make it green.

## Task 3 — Thin expansion diagnostic and integration test

- [ ] Execute exactly the fixed one/two slots in order. Reuse runner, summary/validation, solvency and formatting. Print per-arm paid bounds, cash, payroll, income, OCF, financing, debt-adjusted cash and failure reasons; per seed print numeric deltas from design §3. Use summarizeReports(reports.slice(0, 30)).thirtyDay and summarizeReports(reports.slice(0, 60)).thirtyDay for month totals; sum additional full-window values only where needed. Do not reimplement daily cash reconciliation or add a payback verdict. CLI uses existing direct-execution pattern; imports stay silent.
- [ ] Add one memoized live integration test on the fixed matrix (after Task 1 commit): verify four valid arms, exact one/two setups, target/readback and no upgrade, ordered 63 days, native receipt integrity, cash continuity, independent verdicts. On the same source use the HPA-1147 treatment arms to deep-compare every report 1–61 for each matching two-store seed; the first schedule difference is the upgrade hook before day 62. Do not compare to an unavailable historical raw report dump or use expected favorable economic outputs. Test new configuration boundaries only; share existing tests.
- [ ] A setup/runner defect may be fixed using the same declared matrix; no parameter rescue, new seed or alternate candidate. Record any post-live decision/protocol changes and their effect, rather than pretending the execution code was pre-locked.

## Task 4 — Evidence and acceptance

Run on the implementation runner:

```sh
# First commit the pure decision + synthetic tests (Task 1).
bun run test:unit -- --run --project server tests/balance/harborSelfFunding.spec.ts
bun tests/balance/harborSelfFunding.ts
# Compare stdout against the frozen verbatim block, including trailing newline.
bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts
# MCP end-to-end: execute the new CLI, capture stdout/stderr/exit.
bun tests/balance/harborExpansionDiagnostic.ts
bun run check
bun run lint
bun run test:unit -- --run
git diff --check
```

- [ ] Record decision commit and actual execution SHA, commands and CLI output, all four arm observations and matched numeric deltas, old CLI regression and same-source day 1–61 check. Show cash/financing attribution and actual setup capital, distinguish income from OCF. Include a short limitation about native RNG/events diverging, not a separate event-analysis pipeline. Disclose any post-live decision/protocol change and effect; no authorization ledger, separate lock ceremony or extra manual replay.
- [ ] MCP executes the new CLI end-to-end using the real native setup, targets, ticks, evidence, verdict and exit. Confirm deterministic results consistent with the memoized integration test; no additional ad hoc replay requirement. GO/NO-GO exit 0, INVALID exits nonzero and remains incomplete. Valid negative economics are not a test failure.
- [ ] Existing HPA-1147 spec and byte-identical CLI regression green; no relaxed historical checks. The full unit suite includes the unchanged launch scenario calibration contracts; no separate redundant scenario run needed. Check/lint/full suite pass.
- [ ] Evidence recommends the next bounded action per the decision rule, without changing economy constants or closing HPA-717. No UI, visual mockup/screenshot, browser, backend or native-platform acceptance applicable to this headless diagnostic.
- [ ] One PR throughout; no separate implementation PR.

## Risks and mitigations

The largest risks are duplicating evidence logic, accidentally weakening the historical required-upgrade checks, and discovering a native setup bug after seeing live results. Reuse the existing code with explicit mode/count boundaries, old spec and byte-exact regression; lock only decision inputs/predicates before live debugging. The report-prefix comparison tests the new no-upgrade two-store path against the actual old path. Implementation size should stay small; no artificial line-count cap or extra framework.