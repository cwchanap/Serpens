# Task 10 Report — Step 3: store morale bounded convergence (HPA-1199)

Worktree: `/home/opc/orca/workspaces/Serpens/docs-hpa-1199-electronics-uat-bug-fixes-design-a`
Base: `f6ec3fb2` on the existing branch `docs/hpa-1199-electronics-uat-fixes`. No agents spawned, nothing pushed.

## Spec → implementation mapping

Binding spec (`docs/superpowers/specs/2026-11-21-hpa-1199-electronics-uat-design.md` §2): "`simulateDay.ts:615–625` subtracts an unconditional `3` morale points/day even when default staffing/service policies contribute zero. Replace the drift with a bounded pull toward the assigned employees' average morale while keeping manager quality, staffing/service tier, shortage and overload penalties. `summarizeStoreStaffing` already falls back to store morale when no employees are assigned, avoiding a new zero-staff algorithm."

| Spec requirement | Implementation |
| --- | --- |
| Replace the unconditional `-3` with a bounded pull toward assigned employees' average morale | `simulateDay.ts` `buildStoreOperationProfile`: `assignedMoralePull = clamp((averageMorale − store.staffMorale) / 4, −2, +2)` replaces the `- 3` term. Bounded per-day (±2), zero when the store already sits at the team average |
| Keep manager quality, staffing/service tier benefits | `store.managerQuality / 40`, `STAFFING[policy.staffing].morale`, `SERVICE[policy.service].morale`, and the existing `assignedMoraleDelta = (averageMorale − 60) / 18` benefit all retained verbatim |
| Keep shortage penalties | `managerPenalty` (5 when a manager is missing) and `generalPenalty` (2 × missing generals) retained verbatim |
| Keep overload penalty | `(staffLimit <= store.staffCapacity * 0.45 ? 2 : 0)` retained verbatim |
| Keep score clamps | Wrapped in the existing `clampScore` (0–100, rounds) — unchanged |
| Zero staff: existing summary fallback, no new algorithm | No code path added; `summarizeStoreStaffing` falls back `averageMorale → store.staffMorale`, so the pull is exactly 0 for empty stores (pinned by a dedicated test) |
| Determinism | Pure arithmetic on existing state + seeded rng; no new rng draws, no `Date.now()` |

**Scope:** source change is 8 added lines + 2 rewritten lines in `simulateDay.ts` only — the existing simulation owner. No new subsystem, no staffing.ts source change, no UI/i18n changes, no stock retune, no balance-guard threshold changes.

## RED → GREEN (TDD)

New describe block `store morale bounded convergence (HPA-1199 step 3)` in `src/lib/game/simulateDay.spec.ts` — 8 deterministic tests:

1. **Fully-staffed default-policy 60-day trace** (seed `424242`, convenience): guard-pins assigned roster = 3, shortage `{0,0}`, assigned average morale 67.33 ∈ [60, 80], default policy `efficient`/`balanced` (zero morale contribution). Pins explicit **floor ≥ 35** on every day of the trace, the pinned convergence path `[62,65,67,69,70,71,72,73,73]`, day-60 = 73, final month constant at 73, employee morale untouched by the pull, `staffCapacity` never mutated, plus **repeated-seed determinism**: full `GameState` deep-equal after 60 days, identical `rngState`, identical morale path.
2. **Poor assigned morale (20)**: bounded pull drags store morale down to a fixed point (day-1 55 → day-30 18), clamped in [0,100], repeat-deterministic.
3. **Zero staff** (unassign + release all): summary fallback makes the pull exactly zero — pinned path `[48,38,27,16,4,0,0,0]` is pure manager-quality minus shortage/overload arithmetic; clamps at 0 without NaN; repeat-deterministic.
4. **Short staffed** (one general released): general shortage penalty retained — stabilizes at 59 < fully-staffed 73; repeat-deterministic.
5. **Policy tiers** (store-scope overrides): staffing minimal → 58 < efficient → 73 < staffing-service → 100 (clamp); service speed → 69 < highTouch → 100 (clamp); repeat-deterministic.
6. **Manager quality**: mq 10 → 68 < default 57 → 73 < mq 90 → 100 (clamp retained).
7. **Capacity/overload penalty**: twin fixtures identical in every morale input, differing only in assigned staff skill (0 vs 100); staffing `minimal` + team morale 0 puts the skill-0 twin's staff limit under 45% of capacity (jitter-safe margins) — day-1 morale 10 vs 12, gap exactly the retained −2.
8. **Aggregate scorecard**: `scorecard.staffMorale` = 72 at day 60, ≥ 35, repeat-identical.

### RED raw output (old `-3` implementation stashed)

`bun run test:unit -- src/lib/game/simulateDay.spec.ts -t "store morale bounded convergence" --run`

```
 Test Files  1 failed (1)
      Tests  8 failed | 72 skipped (80)
```
All 8 new tests failed (main trace sank to 0: `58,57,…,1,0,0`; scorecard 1 ≠ 72; overload twins 9 ≠ 10, etc.). Full raw output: `task-10-artifacts/task10-red.txt`.

### GREEN raw output (bounded pull applied)

```
 Test Files  1 passed (1)
      Tests  8 passed | 72 skipped (80)
```
Full raw output: `task-10-artifacts/task10-green.txt`.

## Numeric morale trace (seed 424242, convenience, fully staffed, default policy)

- **RED (old `-3`)**, day 1–60: `57,56,55,54,…` linear −1/day, hits the 0 clamp on day 58 and stays 0 (drift-to-zero bug reproduced).
- **GREEN (bounded pull)**, day 0 start 58 → day 1–60: `62,65,67,69,70,71,72,73,73,73,…,73` — converges to the fixed point **73** by day 8 and holds for the remaining 52 days. Minimum after day 1 = **62** (floor ≥ 35 holds every day).
- Poor morale 20: `58,55,52,49,46,43,40,37,34,31,28,25,23,21,20,19,18,18,…` fixed point 18.
- Zero staff: `58,48,38,27,16,4,0,0,…` (retained shortage/overload penalties drive the sink; pull provably zero from the pinned steps).
- Short staffed: 59 from day 1, flat 59 (−2 general penalty vs 73 fully staffed).
- Policy/manager/clamp tier endpoints (day 60): minimal 58, efficient 73, staffing-service 100, speed 69, highTouch 100, mq10 68, mq90 100.

## Affected-suite runs (all `bun run test:unit -- … --run`)

| Command | Result |
| --- | --- |
| simulateDay + invariants + staffing + scenarios scoring/runtime/catalog/metrics/setup/commandGate/validation | 5 failed → after re-pins: **551 passed** |
| stock, stockDefaults, retailUnitEconomics, retailSupply, finance, financeMetrics, reports, alerts, state, world, placement, leveling, companyBookValue, equality, saveCodec | **1043 passed** |
| tests/balance: bots, measure, run, chainEvidence, stockRetune | **80 passed** |
| tests/balance: progressionRun, progressionBots, progressionClaimTrace, progressionDiff, progressionCalibration | 1 real failure (tier-3 claim day, re-pinned below) → **56 passed** on re-run |
| `bun run check` | **0 errors, 0 warnings** |
| `bun run lint` | failed once on scratch probes/formatting → scratch removed, prettier applied → **clean** |

### Re-pinned economy evidence (exact pins kept; nothing weakened)

All scenario **outcomes, medals and deadlines are unchanged** (per the task rule, this is why no NEEDS_CONTEXT): fresh-market no-action still `failed`/day-15/`medal null`; fresh-market reference still `completed`/day-15/`gold`/zero waste; rival-next-door reference still `completed`/day-15/`gold`. Only continuous metric evidence moved:

- `src/lib/scenarios/runtime.spec.ts`: no-action score 992 → **1000** (medal still null); no-action produce units-sold 984 → **1004** (still under the 1,300 volume floor — still fails); reference produce units-sold 1820 → **1822**; rival produce trailing market share 0.5283957845433255 → **0.5286885245901639**; rival cumulative net income 5,918 → **5,929**. Each carries an inline "Task 10 …" comment matching the file's re-pin history convention.
- `src/lib/game/simulateDay.spec.ts` 28-day finance snapshot (seed 277_280): convenience day-22 cashAfter 32,178 → **32,226**; electronics cashAfter 50,509/52,064/53,595 → **51,085/52,832/54,603**; grocery rows 44,004/45,007/46,012 → **44,112/45,163/46,225** (day-15 cashBefore 45,264 → 45,276, day-22 46,294 → 46,318). Boutique rows unchanged. Rows documented with a Task 10 comment.
- `src/lib/game/simulateDay.spec.ts` `warnings use post-day store health`: fixture starting `staffMorale` 35 → 30 so the post-day value still lands under the 30-point warning branch (the bounded pull adds at most +2/day); assertion strictness unchanged.
- `tests/balance/progressionBots.spec.ts`: electronics tier-3 `regional-supplier` claim day 155 → **190** (see Concerns).

## Full unit suite (once, recorded honestly)

Combined `bun run test:unit -- --run` starves the serialized chromium client project on this ARM VM (70 client timeouts; `vite.config.ts` documents exactly this starvation mode), so the two projects were also run separately for a usable record:

- **Server project** (`--project server`): **4366 passed / 10 failed** — raw: `task-10-artifacts/task10-server-full.txt`. All 10 failures are `Test timed out in 10000/30000/60000ms` CPU-contention timeouts in heavy bot/persistence specs; the same tests pass standalone (bots 80/80, progressionBots 12/12 measured earlier in this session). Timing proof the margin is pre-existing: `claims tier 1` runs 25.57s on the **base commit** vs 28.06s with this change, both against a 30s cap. Serialized re-run of the six affected files: `task-10-artifacts/task10-server-serial-retry.txt` (still timeout-flaky when the machine is hot — environmental, not deterministic logic).
- **Client project** (`--project client`, serialized by its `maxWorkers: 1` config): **1099 passed / 31 failed** — raw: `task-10-artifacts/task10-client-full.txt`. 30 failures are chromium/locator timeouts (environmental; the sample failing test passes in isolation on base — verified by stashing). The single real assertion failure is the known **FinancePanel `expected 326 to be less than or equal to 320`** baseline, explicitly listed as unresolved in the task. No test weakened.

## Files changed

1. `src/lib/game/simulateDay.ts` — bounded `assignedMoralePull` replaces the unconditional `-3` (8 added + 2 rewritten lines; all penalties/benefits/clamps retained).
2. `src/lib/game/simulateDay.spec.ts` — new 8-test morale convergence block; 28-day finance snapshot re-pin; warnings fixture `staffMorale` 35 → 30.
3. `src/lib/scenarios/runtime.spec.ts` — five continuous metric pins re-seated (outcomes/medals unchanged), inline Task 10 comments.
4. `tests/balance/progressionBots.spec.ts` — tier-3 claim-day pin 155 → 190 with mechanism comment.
5. `.superpowers/sdd/2026-11-21-hpa-1199-electronics-uat/task-10-report.md` + `task-10-artifacts/` (RED/GREEN/full-suite raw outputs).

## Concerns (for the controller's final post-morale rerun)

1. **Progression tier-3 claim window widened 155 → 190** — now past the 162 pre-retune baseline that the old pin's comment once guarded. All HPA-720 regression invariants still pass (real copper-mine + assembly chain, non-imported circuit boards, ≥25 local warehouse units, goal passes, tier claimed within the 365-day reference). Re-pinned honestly with a mechanism note; flagging for the final balance rerun.
2. **Scenario/balance continuous metrics drifted upward** (scores, cash, net income, units). No outcome/medal/threshold moved, but the 50-seed sweep and Gate A rerun remain the controller's final call, as planned.
3. **Equilibrium sits slightly above the team average** (retained manager-quality/`assignedMoraleDelta` benefits offset the pull), e.g. fixed point 73 vs team average 67.3 — convergent and stable, documented by pinned traces.
4. **Zero-staff stores still sink to the 0 clamp** under retained manager+general shortage and overload penalties — direction unchanged from the old code (which sank even faster); the spec explicitly blesses the fallback with no new zero-staff algorithm.
5. Server-side heavy bot tests sit within ~2–4s of their per-test timeout caps on this VM under parallel load (pre-existing, reproducible on base). Not touched per "do not weaken tests".
