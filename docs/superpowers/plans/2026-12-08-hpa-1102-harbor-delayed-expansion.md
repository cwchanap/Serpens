# HPA-1102 — Delayed Harbor expansion implementation plan

**Design-only draft**, revised after [round 1](https://github.com/cwchanap/Serpens/pull/80#pullrequestreview-6252650477) and [round 2](https://github.com/cwchanap/Serpens/pull/80#pullrequestreview-6253615149). Implement in this same PR after design review. See [design](../specs/2026-12-08-hpa-1102-harbor-delayed-expansion-design.md). Baseline `0d4806b5716f22911387d357750e01f6bc783c52`; no live results yet.

## Files

| Path | Change |
| --- | --- |
| `tests/balance/harborSelfFunding.ts` | Extend shared runner and horizon summary; export native opening/staffing/targets, coverage and formatter helpers |
| `tests/balance/harborExpansionDiagnostic.ts` | Move two private helpers to shared core and import them; retain existing behavior |
| `tests/balance/harborDelayedExpansion.ts` | Thin fixed protocol, decision and CLI |
| `tests/balance/harborDelayedExpansion.spec.ts` | Native invariant/matrix integration and small decision table |
| `docs/balance/hpa-1102-harbor-delayed-expansion.md` | Execution evidence, verdict and next step |

Keep prior specs/assertions and evidence unchanged. No production code, assets or baseline document changes.

## 1. Extend the shared core and exercise a native arm early

- [ ] Add optional `days = HARBOR_RUN_DAYS` and post-day-one `onDay` to `runHarborDiagnosticArm`. Preserve legacy day-one/upgrade paths and error contract. Extract/export `openHarborStoreOnTile` (native command result), `staffHarborStores`, and `applyHarborStoreStockTargets`. Keep historical wrappers, guards, messages and ordering. Parameterize/export `assertPostSetupInvariants` with expected count/day/report count (legacy defaults 2/1/0; delayed 2/31/30).
- [ ] Move the existing single-pass summary into `summarizeHarborHorizonArm(result, options): HorizonArmEvidence`. Accept `days`, ordered `receipts` (default day-one), `expectedInitialStoreCount`, `expectedFinalStoreCount` (defaults to initial) and existing upgrade/targets options. One: 1→1; immediate: 2→2; delayed: 1→2, day-31 receipt required. Apply initial count to day-one distinct IDs and `day1SnapshotReasons`, final count to last receipt/terminal stores. Use ordered receipt `openingLots` product IDs and stable store identities to compare each existing store across boundaries and terminal catalog against last receipt, with no second full state snapshot. First appearance alone initializes opening lots and birth day; do not reseed founding stock or loan history. Validate receipt-boundary cash continuity and existing stock/finance checks; retain historical upgrade catalog/boundary semantics.
- [ ] Accumulate cash at 7/30/60/62/63/90/93, payroll at 30/60/90, both income/OCF windows 31–60 and 61–90 within horizon, total direct debits, cumulative OCF/financing and terminal debt-adjusted cash in the existing traversal. Keep `summarizeHarborDiagnosticArm` and `summarizeHarborArm` thin legacy projections to unchanged 63-day shapes. Add optional `days` to `ArmValidityOptions` for correct incomplete-report reason (default 63); add optional `checkPayroll` to `solvencyFailures` (default true), guarding only its existing payroll loop. Move/export `paidStockCoverageReasons` and `markdownTableCell` from `harborExpansionDiagnostic.ts` and update imports; no copied implementations.
- [ ] Implement delayed setup wrapper: capture candidate on untouched day-one state, single-store setup + paid targets. Day31 open that tile once, verify native debit, run existing staffing helper, apply only new-store targets, validate with unchanged `targetStateReasons`, assert boundary invariants and build one existing receipt. Only a native rejected open with `decisionContext` or explicit staffing-shortage error sets local `policyFailureReason` and aborts; no accepted-no-store branch (runtime already rejects it), prefix capture or continuation. Match that local reason plus runner INVALID with `reportsAtFailure: 30` to the minimal accounted policy-failure slot; other errors stay INVALID.
- [ ] After design review, run a native delayed-arm invariant spec early: verify real opening/stock birth/cash boundary and target/coverage readback if complete; if a recognized policy failure occurs, verify reason and stop count only. No forced economic verdict. Expand the same memoized native arm into the matrix; no extra decision-commit ritual. Preserve results and disclose deviations; never retune after seeing them.
- [ ] Run existing HPA-1147/HPA-1091 focused specs during core changes; their callers keep the defaults and existing assertions.

## 2. Decision table and matrix

- [ ] Declare shared seeds, three ordered arms, day 31, horizon 93 and gate window 61–90. Wire one/immediate through shared runner with existing setups; delayed through the single hook. Six slots; completed trajectories have 93 native reports and terminal day94. For each seed compare actual founding identity across completed arms, the pinned immediate/delayed tile, and completed one/delayed day-one state and reports 1–30.
- [ ] Reuse `collectFixedMatrixSlots`, `armValidityReasons` with days 93, shared `paidStockCoverageReasons` with expected final receipt store IDs, and `solvencyFailures(evidence, { checkPayroll: false })`; print actual payrolls 30/60/90. Use a minimal local `{ status: 'complete', outcome: 'policy-failure', reason }` for recognized stopped slots only; no economic summary or terminal deltas. Preserve INVALID precedence across all six slots. No new shared status or failure classifier.
- [ ] Small pure decision table (about six tests, parameterized for economic gates): valid GO; paid-stock/cash/loan/income/OCF or nonpositive incremental contribution failure; one seed failing while other passes; minimal stopped policy-failure row; failing immediate arm alone does not fail GO; INVALID/missing slot takes precedence. Native invariant and existing regression specs cover shared mechanics; no forged-input matrix or stopped-prefix integration scaffolding.
- [ ] Expand early native integration to one memoized six-slot matrix. Check completed reports, fixed tile/debit, receipt store lifetimes/first-appearance lots, stock/finance/cash continuity, exact active stores and targets, one/delayed matched prefix. If a native policy failure actually occurs, assert reason and runner stop count only; do not simulate or retain its prefix. Assert decision follows fixed rule, not that it returns GO. No separate historical prefix replay; the byte-exact old CLI diffs protect reused paths.

## 3. CLI and native E2E acceptance (MCP execution)

- [ ] Render six slots deterministically in fixed order with actual debit, checkpoint and minimum cash, paid-stock bounds, payroll, finance, operating windows and cumulative OCF/financing. Print valid completed paired same-calendar deltas; for aborted/invalid arms print reason and suppress unavailable deltas. Use shared formatter and `exitCodeFor`. GO or NO-GO exit 0; INVALID nonzero.
- [ ] Execute via terminal MCP (or equivalent connected execution environment), from repo root:

  ```sh
  bun run test:unit -- --run --project server tests/balance/harborDelayedExpansion.spec.ts tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
  ```

- [ ] Run the real CLI twice and both historical CLIs; compare raw outputs with no normalization. Example POSIX shell, using temp files outside repo:

  ```sh
  set -eu
  tmp="$(mktemp -d)"
  cleanup() {
    status=$?
    if [ "$status" -eq 0 ]; then
      rm -rf "$tmp"
    else
      printf 'acceptance logs retained in %s\n' "$tmp" >&2
    fi
  }
  trap cleanup EXIT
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

  If the new CLI exits nonzero, retain raw output and reason, stop acceptance and diagnose INVALID rather than tuning. A valid NO-GO is a completed diagnostic, including a proven stopped policy failure. Byte-identical rerun is the determinism check; no hash bookkeeping.
- [ ] Run `bun run check`, `bun run lint`, `bun run test:unit -- --run` (both projects) and `git diff --check`. Install the pinned Playwright browser with `bunx playwright install chromium` if needed and rerun. No app UI/backend/platform changes, so no visual screenshot or native platform E2E; CLI is the affected E2E surface.

## 4. Evidence and review

- [ ] Record actual execution revision, fixed protocol/tile, native CLI transcript and exit, per-seed outcomes/marginal contributions, cash equations, actual checks and any protocol deviation. Expected NO-GO on 20260515 is a hypothesis, not a required outcome; investigate the actual first failed gate. If recurring contribution is the problem, examine 20260515's two-store demand/stock/margin/payroll relative to its matched one-store control. GO licenses a separate pacing/payback investigation, not tuning or roadmap closure.
- [ ] Keep implementation and evidence in this draft PR. Confirm only harness/tests/docs changed; no second PR, no new sweep, no human acceptance gate.
