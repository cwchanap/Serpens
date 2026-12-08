# HPA-1102 — Delayed Harbor expansion implementation plan

**Design-only draft.** Implement in this same PR after design review, not in a second PR. See [design](../specs/2026-12-08-hpa-1102-harbor-delayed-expansion-design.md). Baseline `0d4806b5716f22911387d357750e01f6bc783c52`; no live results yet.

## Files

| Path | Change |
| --- | --- |
| `tests/balance/harborDelayedExpansion.ts` | Fixed protocol, narrow runner, summary, pure decision and CLI |
| `tests/balance/harborDelayedExpansion.spec.ts` | Synthetic decision/evidence tests and memoized native integration |
| `tests/balance/harborSelfFunding.ts` | Narrow shared per-store paid-target helper; reuse existing helpers |
| `tests/balance/harborSelfFunding.spec.ts` | Add focused helper coverage if needed, keep existing assertions |
| `docs/balance/hpa-1102-harbor-delayed-expansion.md` | Reproducible execution evidence, verdict and next step |

No production files or baseline documents to change.

## 1. Register the decision before any new live ticks

- [ ] In the new module declare two existing seeds, three ordered arm IDs, day 31, horizon 93, payroll days 30/60/90, final operating window 61–90. Use existing SKU/target constants. Define explicit store births, native open outcome (opened / blocked), coverage, receipts, complete vs invalid slot, evidence and judgment.
- [ ] Implement pure validity/solvency/paired verdict helpers first. Reuse `collectFixedMatrixSlots` and format/exit mapping without widening legacy unions. Never infer expected count from arbitrary supplied rows. Reject incomplete/nonfinite required evidence, duplicate/missing/unknown seed/arm slots and malformed opening receipts; suppress affected paired deltas.
- [ ] Write synthetic tests covering all-six valid GO; seed-specific blocked, real staffing shortage, negative cash, payroll, loan arrears, paid-stock zero, zero/nonpositive month-three income or OCF, delayed profitable but nonpositive incremental contribution => valid NO-GO. Test NO-GO even if the other seed passes; valid failing immediate control alone does not fail GO. INVALID beats a simultaneous economic failure; malformed dates/slot/coverage/receipt/cash/provenance are INVALID.
- [ ] Include synthetic validity tests for missing/duplicate/out-of-order days, wrong fixed tile, absent day-31 receipt, forged changed/no-open result, unexpected extra store/level/SKU, new-store row before day31, missing row after birth, opening-lot double-count, free receipts, negative or mismatched stock, continuity across the actual opening debit, missing payroll day and unexpected borrowing. Include a legitimate blocked native decision case with no economic mutation; do not turn an insufficient-cash policy outcome into a harness failure.
- [ ] Run only pure synthetic tests (separate describe/name filter), type check and existing focused legacy specs if needed; no new-protocol native ticks. Commit protocol and pure tests. Record decision SHA before adding/running live integration. If later corrections are needed, disclose whether they change policy/decision or only wiring; no retrospective threshold/seed/date changes.

## 2. Wire native actions and receipts

- [ ] Use `runBot` in `tests/balance/bots.ts` (its day callback precedes advanceDay; no separate simulation loop). On day1 use `bestExpansionCandidate` on original founded state for the fixed tile per seed; immediate uses `openSecondHarborStore`, one/delayed use `setupSingleHarborStore`, both from `harborSelfFunding.ts`. Check selected/actual tile and founding identity, post-target state and actual setup receipt. Keep exact order of old commands.
- [ ] Extract a narrow per-store target helper from `applyHarborStockTargets`; retain old guard/reason/default semantics. Day31 issue exactly one cash-only `openStore` command on the fixed tile in delayed arm. Capture pre/post states, check whether the store was actually added rather than only ok/changed. For a native blocked decision, record reason and unchanged economic fields; keep native resulting state (including decision queue), no staffing/target action or retry; continue closes. Reject malformed outcomes as INVALID.
- [ ] On successful opening, use the actual new store ID, verify native opening debit via `getExpansionSetupCost`, capture opening lots and run `runStaffingPlaybook` with local typed BotLedger. Record coverage on both stores; a real documented market shortage is policy failure. Apply the new-store-only targets with native commands; validate all with `targetStateReasons`, including founding target persistence, no grant and no unintended side effect. No post-opening discretionary actions.
- [ ] Before each payroll close record `calculateMonthlyPayroll` on live staff. Capture day-1 and day-31 receipt boundaries and terminal native finance state; verify hook did not advance clock or replace founding loan. Native failures retain measured report count and reason.
- [ ] Unit-test opening classification on a blocked state (including decision-only change), successful receipt, target helper preserves founding values and native rejected/no-op command handling. Use synthetic states for pre-live checks; any new real ticks only after step 1 commit.

## 3. Summarize and compare

- [ ] In the dedicated summary derive expected store IDs/SKUs from validated opening receipts and fixed arm schedule (one store for blocked delayed, two only after an effective opening). Walk reports once, validating exact ordered day/active product rows; accumulate paid receipts/spend, sold, waste, shrink, cash, monthly and cumulative income/OCF/financing. For the new store seed nonpaid opening units only at its birth; never reset the existing store's counts. Reuse native stock getter and finance helpers.
- [ ] Check cash continuity with actual day-31 receipt exception; include pre-finance cash and direct-action boundaries in minimum. Validate reconciliation with cumulative OCF/financing and setup debits; assert final cash, stock conservation, payroll 30/60/90 and original loan service/arrears. Distinguish bad evidence from valid bad economics. Apply the frozen pure decision; print all arm rows plus paired same-calendar deltas and explicit failure reasons; exit via `exitCodeFor`. No fake zeroes for absent evidence, no deltas for invalid pair.
- [ ] Synthetic CLI/output tests: six ordered rows; GO/NO-GO exit 0, INVALID nonzero, deterministic text, escaped reasons, no misleading pair delta for invalid slots. Commit implementation before running the first new matrix and capture revision.

## 4. Native E2E and regression (MCP execution)

- [ ] Memoize the six native runs in the integration spec (one matrix per suite). Assert validity, actual native command/target readback and opening boundaries; report equality of one/delayed days 1–30, and new one/immediate reports 1–63 with old HPA-1091 one/two results from same-source `runExpansionArm`. Do not require the economic verdict to be GO; assert it matches the pure rule and complete evidence.
- [ ] Execute via terminal MCP (or equivalent connected execution environment), from repository root:

  ```sh
  bun run test:unit -- --run --project server tests/balance/harborDelayedExpansion.spec.ts tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
  ```

- [ ] Execute the real entrypoint twice and both legacy CLIs with exit/stdout/stderr captured. Use a temporary directory outside the repo, shell fail-fast, and compare both historical outputs to the exact fenced evidence blocks. No whitespace normalization. Example (POSIX shell):

  ```sh
  set -eu
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  bun tests/balance/harborDelayedExpansion.ts > "$tmp/new-1" 2> "$tmp/new-1.err"
  bun tests/balance/harborDelayedExpansion.ts > "$tmp/new-2" 2> "$tmp/new-2.err"
  diff -u "$tmp/new-1" "$tmp/new-2"
  test ! -s "$tmp/new-1.err"
  test ! -s "$tmp/new-2.err"
  bun tests/balance/harborSelfFunding.ts > "$tmp/old-1147" 2> "$tmp/old-1147.err"
  bun tests/balance/harborExpansionDiagnostic.ts > "$tmp/old-1091" 2> "$tmp/old-1091.err"
  test ! -s "$tmp/old-1147.err"
  test ! -s "$tmp/old-1091.err"
  extract() {
    awk '/^## CLI output \(verbatim\)$/{section=1;next}
      section && $0 == "```text" {body=1;next}
      body && $0 == "```" {exit}
      body{print}' "$1"
  }
  extract docs/balance/hpa-1147-harbor-self-funding.md > "$tmp/ref-1147"
  extract docs/balance/hpa-1091-harbor-expansion-diagnostic.md > "$tmp/ref-1091"
  test -s "$tmp/ref-1147"
  test -s "$tmp/ref-1091"
  diff -u "$tmp/ref-1147" "$tmp/old-1147"
  diff -u "$tmp/ref-1091" "$tmp/old-1091"
  cat "$tmp/new-1"
  ```

  If the new CLI exits nonzero, record raw output and exit, stop acceptance and diagnose INVALID rather than tuning. Capture SHA and hashes of successful runs, verify the exact extraction against the actual evidence fence (use a byte-preserving extraction if the shell tool alters bytes).
- [ ] Run `bun run check`, `bun run lint`, `bun run test:unit -- --run` (both projects), `git diff --check`. If Chromium headless revision is missing, install the pinned Playwright browser with `bunx playwright install chromium` and rerun; do not claim missing-client suite passed. No new app UI/backend/platform-specific E2E or visual screenshot check, since the change is only the test harness. CLI execution via MCP is the affected end-to-end acceptance.

## 5. Evidence and review

- [ ] Evidence document: protocol commit and execution SHAs, fixed slot order and target/tile/day receipts, exact CLI output and exit, per-seed solvency/marginal results and cash equations, full checks with actual execution revisions, any post-live corrections, limitations and the next bounded action. Preserve evidence even for valid NO-GO; INVALID cannot close task. Do not mark HPA-717 complete or claim annual progression/payback.
- [ ] Keep implementation/evidence in this draft PR; link HPA-1102, summarize GO/NO-GO without changing decision criteria, and confirm only harness/tests/docs changed. No separate implementation PR or human acceptance criterion.
