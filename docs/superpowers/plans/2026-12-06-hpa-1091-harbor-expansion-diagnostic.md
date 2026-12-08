# HPA-1091 — Harbor opening solvency diagnostic implementation plan

**Status: design-only draft; revised after [round 1](https://github.com/cwchanap/Serpens/pull/79#pullrequestreview-6213124694) and [round 2](https://github.com/cwchanap/Serpens/pull/79#pullrequestreview-6213438600).** Extend this same PR. No production changes or experiment execution at this checkpoint.

Design: [2026-12-06-hpa-1091-harbor-expansion-diagnostic-design.md](../specs/2026-12-06-hpa-1091-harbor-expansion-diagnostic-design.md). Ticket: [HPA-1091](https://linear.app/cwchanap/issue/HPA-1091/balance-diagnostic-isolate-harbor-single-store-solvency-and-the-cost). Baseline main `00b727f94c1b5b7f1b075f77b5b97f242605df4f`.

## Reuse and file scope

| File | Work |
| --- | --- |
| tests/balance/harborSelfFunding.ts | Widen shared runner/setup/targets/evidence narrowly; extract common validity and solvency helpers; preserve historical wrapper and CLI |
| tests/balance/harborSelfFunding.spec.ts | Keep existing types, fixtures and assertions unchanged; run historical regression |
| tests/balance/harborExpansionDiagnostic.ts | Thin one/two setup, fixed four slots, verdict and report wrapper |
| tests/balance/harborExpansionDiagnostic.spec.ts | Synthetic verdict/exit and mode checks; memoized real-matrix/prefix regression |
| docs/balance/hpa-1091-harbor-expansion-diagnostic.md | Recorded result, commands, decision and execution SHAs, limitations |

Reuse `runBot`, `runStaffingPlaybook`, `createFoundingGame` in bots.ts, `openSecondHarborStore`, receipt construction and existing stock/finance/report validation in harborSelfFunding.ts, and the existing single report traversal. No production source changes, new dependency, parallel evidence pipeline, or general experiment framework. Keep prior design/evidence frozen.

## Task 1 — Commit 1: verified decision rule and shared pure helpers

- [ ] Extract `solvencyFailures`, `armValidityReasons`, `collectFixedMatrixSlots` and shared formatting/exit helpers from harborSelfFunding.ts. Keep old signatures, public types, error messages and reason order. Preserve HPA-1147's upgrade/pair-specific checks and free-receipt semantics; common arm reasons precede mode-specific reasons, then summary invalid reasons.
- [ ] Define BaseArmEvidence with optional upgrade and the new OCF fields, separate from unchanged historical ArmEvidence; use a narrow structural pick for the pure expansion verdict so Task 1 does not depend on a future runner or computed evidence. Reuse old pinned constants (seeds, days, targets); define new one/two order and null upgrade schedule. Pure `evaluateExpansionArmSolvent` and `judgeExpansionFromSummaries` require valid evidence for all four slots, then both one-store arms solvent, using shared criteria 1–2 plus positive month-two income and OCF. New credit/free receipts INVALID; two-store economics are independent.
- [ ] Synthetic tests cover GO/NO-GO, mixed seeds and zero/negative income/OCF, missing/duplicate/unexpected slots, INVALID precedence and exit mapping. Reuse existing detailed predicate tests. No HPA-1091 live runner or test in this commit.
- [ ] Before committing, run and pass the following commands. The existing HPA-1147 spec may execute its historical matrix; the new spec contains only synthetic tests at this point.

```sh
bun run check
bun run test:unit -- --run --project server tests/balance/harborSelfFunding.spec.ts
bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts
```

- [ ] Commit the verified decision and pinned choices before the first HPA-1091 live tick. Subsequent runner debugging on the same fixed matrix is allowed; no rescue sweeps.

## Task 2 — Commit 2: widen shared core, preserve historical wrappers

- [ ] Export/reuse setup receipt builder (no new receipt fields). Parameterize `assertPostSetupInvariants(game, expectedStoreCount = 2)` and `applyHarborStockTargets(game, expectedStoreCount = 2)` by exact count (1 | 2). Always run staffing playbook for one store; existing openSecondHarborStore for two. Compare actual founding cash/tile/loan from the existing receipt fields (debit + cashAfter, stores[0].tileId, founding loan identity/original principal), not repeated determinism preflight or matching staff.
- [ ] Extract `runHarborDiagnosticArm<TArm extends string>(options)` and `summarizeHarborDiagnosticArm(arm, { expectedStoreCount, expectUpgrade })` inside harborSelfFunding.ts. Core result/evidence allows absent upgrade; historical wrappers retain exact signatures, positional setup/preflight seam and non-optional upgrade types. No legacy fixture/type edits or dummy receipts. Old required-upgrade missing remains INVALID; new no-upgrade unexpected receipt INVALID.
- [ ] Share `targetStateReasons(before, after)`: actual SKU target readback, native stockHealth, stripped deep equality allowing only pinned fields and derived health. Validate during each new arm's target commands; in completed-arm validation compare actual day1 cash/lots, expected identities/targets/health with setup receipt. Hardcoded TargetsReceipt is not evidence of readback. Preserve old Par/matched-start checks.
- [ ] In the shared single report traversal add `operatingCashFlowDays31To60`, `totalOperatingCashFlow`, `totalFinancingCashFlow` alongside existing income. Keep stock, payroll, loan, paid-bound and observable cash checks. No redundant report summations. Strict setup-to-first, day-to-day and final-state cash continuity only when expectUpgrade is false; historical mode retains its upgrade boundary checks and existing synthetic economic-failure behavior. Use shared validity/slot helpers from Commit 1, not a new decision implementation.
- [ ] Add new mode-boundary tests (wrong count, required missing/unexpected upgrade, target/no-grant and no-upgrade continuity). Leave historical tests unchanged.
- [ ] Gate widening with the existing HPA-1147 spec and automated exact CLI stdout diff against frozen evidence, without editing the evidence or normalizing whitespace. Run the following from repo root (failure of any command fails the gate):

```sh
(
  set -eu
  bun run test:unit -- --run --project server tests/balance/harborSelfFunding.spec.ts
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  awk '
    /^## CLI output \(verbatim\)$/ { section=1; next }
    section && /^```text$/ { block=1; next }
    block && /^```$/ { closed=1; exit }
    block { print }
    END { if (!closed) exit 1 }
  ' docs/balance/hpa-1147-harbor-self-funding.md > "$tmp/expected"
  bun tests/balance/harborSelfFunding.ts > "$tmp/actual"
  diff -u "$tmp/expected" "$tmp/actual"
)
```

## Task 3 — Complete Commit 2: thin expansion CLI and integration test

- [ ] Wire native runner and summary to the already committed pure decision code. Execute the four fixed one/two slots in order. Render per-arm evidence and signed numeric deltas from the shared summary; no wrapper-level report re-summing or payback label. CLI uses existing direct-execution pattern; imports stay silent.
- [ ] Add one memoized live integration test after Commit 1: all four valid arms, expected setups, actual target readback/no upgrade, ordered 63 days, native receipt integrity, cash continuity and independent verdicts. Use same-source old treatment arms to deep-compare reports 1–61 for each matching seed; schedule differs first at day-62 upgrade hook. No favorable economic outcome assertion or unavailable raw historical report fixture.
- [ ] Run the new spec and check/lint before committing the runner and integration tests. Correct runner defects only on the declared matrix. Disclose any post-live decision/protocol corrections and effects; no parameter/seed rescue.

## Task 4 — Evidence and acceptance

Run on the implementation runner:

```sh
# Complete Task 1 pre-commit checks and Task 2 automated historical diff first.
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

The largest risks are duplicating evidence logic, accidentally weakening the historical required-upgrade checks, and discovering a native setup bug after seeing live results. Reuse the existing code with explicit mode/count boundaries, old spec and automated byte-exact regression; verify and commit shared pure decision inputs/predicates before live debugging. The report-prefix comparison tests the new no-upgrade two-store path against the actual old path. Implementation size should stay small; no artificial line-count cap or extra framework.