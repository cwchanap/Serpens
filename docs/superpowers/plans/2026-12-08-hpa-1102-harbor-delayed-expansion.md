# HPA-1102 — Delayed Harbor expansion implementation plan

**Design-only draft**, revised after [review round 1](https://github.com/cwchanap/Serpens/pull/80#pullrequestreview-6252650477). Implement in this same PR after design review. See [design](../specs/2026-12-08-hpa-1102-harbor-delayed-expansion-design.md). Baseline `0d4806b5716f22911387d357750e01f6bc783c52`; no live results yet.

## Files

| Path | Change |
| --- | --- |
| `tests/balance/harborSelfFunding.ts` | Extend existing runner and summary; share native opening and per-store target helpers |
| `tests/balance/harborDelayedExpansion.ts` | Thin fixed protocol, decision and CLI |
| `tests/balance/harborDelayedExpansion.spec.ts` | Native invariant/matrix integration and small decision table |
| `docs/balance/hpa-1102-harbor-delayed-expansion.md` | Execution evidence, verdict and next step |

Keep prior specs/assertions and evidence unchanged. No production code, assets or baseline document changes.

## 1. Extend the shared core and exercise a native arm early

- [ ] Add optional `days` (default 63) and post-day-one `onDay` to `runHarborDiagnosticArm`. Preserve legacy day-one/upgrade paths. Extract the native fixed-tile opening/staffing code from `openSecondHarborStore` and a per-store target helper from `applyHarborStockTargets`, keeping their existing day-one guards, messages and order.
- [ ] Extend the existing summary accumulation with horizon and ordered `SetupReceipt[]` (default original setup only). Store birth/paid-stock opening lots come from first receipt appearance, not each receipt's current lots. Apply existing report/finance/stock/catalog checks over the active store lifetimes; cash continuity crosses actual receipt boundaries. Use a horizon-aware evidence face and existing 63-day projection; derive final complete-month window and checkpoint/payroll/terminal cash fields from horizon in the same report traversal. Preserve the historical summary shapes and reason order; do not fork the summary.
- [ ] Implement the minimal delayed hook in the new module: capture candidate tile on original day-one state, single-store setup + paid targets; at day31 open that tile once via shared helper, check actual new store/debit, staff via the existing playbook, apply only new-store targets, read back both, build one native `SetupReceipt`. Capture before-boundary prefix only for matched-prefix evidence. A proven native blocked opening or staffing shortfall stops the arm before close31 with reason and 30 reports; no continuation mode, retry or alternate tile. Other hook failures stay INVALID. Keep this outcome local to HPA-1102 rather than changing historical runner contracts.
- [ ] After design review, run a native delayed-arm invariant spec early (not after building a full CLI). Assert the real opening/stock birth/cash boundary and target/coverage readback, or a proven native policy failure; do not assert a particular economic verdict. Reuse the same memoized arm when expanding to the matrix. The revised design fixes inputs/gates before these live ticks; no extra decision-commit ritual. Preserve results and disclose any deviation, never retune based on observed results.
- [ ] Run the existing HPA-1147 and HPA-1091 focused specs during the shared-core change. Historical 63-day paths use the defaults.

## 2. Decision table and matrix

- [ ] Declare the two shared seeds, three ordered arms, day 31, horizon 93 and final operating window 61–90. Wire one/immediate via the existing setup functions and extended core; delayed via the single hook. Six slots; all complete trajectories have 93 native reports and terminal day94. For each seed validate founding identity and same pinned immediate/delayed tile, compare one/delayed day-one state and closes 1–30 (including stopped arm's prefix).
- [ ] Use shared slot accounting/validity and reuse paid-stock, minimum-cash and loan solvency checks; extract the payroll portion of the historical predicate only as needed to preserve its old results and reason order. No HPA-1102 payroll snapshot/equality gate: print the actual report costs at 30/60/90. A proven stopped policy failure is an accounted slot with NO-GO outcome, not a completed trajectory or generic INVALID. The verdict must still inspect all six slots so INVALID wins even when another arm fails.
- [ ] Keep a small pure decision table (about six tests, using parameterized rows for economic gates): valid GO; paid-stock/cash/loan/income/OCF or nonpositive incremental contribution failure; one seed failing even if the other passes; genuine day-31 policy failure; failing immediate arm alone does not fail GO; INVALID/missing slot takes precedence. No exhaustive forged input fixtures or separate payroll/receipt classification framework. Native invariant tests and existing regression tests cover the shared mechanics.
- [ ] Expand the early native integration to one memoized six-slot matrix. Check complete arms' ordered reports, actual setup/expansion debit and pinned tile, receipts' first-appearance lots, native stock/finance/cash continuity, exact active stores, target readback, and the one/delayed prefix. Explicitly verify any stopped arm's native reason and 30-report prefix; no unavailable terminal metrics. Assert the decision matches the fixed rule, not that it returns GO. Do not add a separate one/immediate-vs-HPA-1091 replay; legacy CLI diffs guard the reused runner.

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

  If the new CLI exits nonzero, retain raw output and reason, stop acceptance and diagnose INVALID rather than tuning. A valid NO-GO is a completed diagnostic, including a proven stopped policy failure. Byte-identical rerun is the determinism check; no hash bookkeeping.
- [ ] Run `bun run check`, `bun run lint`, `bun run test:unit -- --run` (both projects) and `git diff --check`. Install the pinned Playwright browser with `bunx playwright install chromium` if needed and rerun. No app UI/backend/platform changes, so no visual screenshot or native platform E2E; CLI is the affected E2E surface.

## 4. Evidence and review

- [ ] Record actual execution revision, fixed protocol/tile, native CLI transcript and exit, per-seed outcomes/marginal contributions, cash equations, actual checks and any protocol deviation. Expected NO-GO on 20260515 is a hypothesis, not a required outcome; investigate the actual first failed gate. If recurring contribution is the problem, examine 20260515's two-store demand/stock/margin/payroll relative to its matched one-store control. GO licenses a separate pacing/payback investigation, not tuning or roadmap closure.
- [ ] Keep implementation and evidence in this draft PR. Confirm only harness/tests/docs changed; no second PR, no new sweep, no human acceptance gate.
