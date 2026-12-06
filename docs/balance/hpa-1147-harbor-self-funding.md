# HPA-1147 — Self-funding Harbor opening — evidence

Ticket: [HPA-1147](https://linear.app/cwchanap/issue/HPA-1147/balance-follow-up-prove-a-self-funding-harbor-opening-before-retuning) · PR: [#78](https://github.com/cwchanap/Serpens/pull/78) · **Status: authorized execution evidence — verdict NO-GO; owner authorization is retrospective (2026-12-06)** (see the authorization record below). [HPA-717](https://linear.app/cwchanap/issue/HPA-717/roadmap-make-the-long-game-finishable-for-every-store-type) remains open.

Final harness/evidence-validation revision: `655e53eb2502cf31e69f82329e3310664181be50` (`655e53eb`). Original recorded protocol-code revision: `e8b080048450770ac9a87545dd24f217dc50b1b7` (`e8b08004`). The final revision preserves the recorded economic evidence and NO-GO; its table now prints an em dash in control-row pair-verdict cells because the pair verdict belongs to the treatment.

## Protocol-lock record

- Original recorded protocol-code revision: `e8b080048450770ac9a87545dd24f217dc50b1b7` (`e8b08004`, committed 2026-12-05T18:38:58Z). It is the first complete recorded verdict-code revision used for the evidence, but **not** a pre-experimental-tick code revision: `183ec3e9` had already added the fixed-run harness/spec executing the four-arm, 63-day matrix about 13 hours earlier, and verdict code was written and revised while those real results were available.
- Final replay/evidence-validation revision: `655e53eb2502cf31e69f82329e3310664181be50` (`655e53eb`). This post-review hardening revision is not relabeled as a pre-registration; it preserves the same economic predicate and is the current code revision used for deterministic verification replays.
- Intermediate execution/evidence revisions were `805aa0ec`, `c7a4ba3f`, `c7bd8f5`, `53f856cd` and `667a4292`. Earlier references that called `c7a4ba3f`, `c7bd8f5` or `e8b08004` "the pre-registration SHA" were imprecise. The design/predicate text was locked in the docs at `25e32360`; the executable verdict protocol was not fully locked before the first experimental ticks.
- Design and plan were byte-identical from design PR head `25e32360` through the original lock `e8b08004` (`git diff --stat 25e32360..e8b08004 -- docs/` is empty). Later Markdown edits are status/evidence records, not changes to design §5.
- Hypothesis (design §2): after constructing two fully staffed level-1 Harbor convenience stores, treatment sets water reorder/target to 450 and snacks reorder/target to 400 in both stores via four native inventory-target commands while control keeps current Par defaults; both arms then run 63 native idle ticks — can player-set paid weekly stock coverage fund two Harbor stores through two payrolls and a real upgrade?
- Predicate (design §5): per seed, treatment PASS requires complete ordered reports 1–63 and a valid matched setup; positive paid import receipts and a paid-stock sales bound > 0 for every one of the four (store, SKU) pairs; full actual payroll at closes 30/60; no negative observable cash; no missed installment or terminal arrears; a successful native cash-only 8,000 day-62 store-1 upgrade (an accepted no-op fails) with cash ≥ 0 through close 63; days 31–60 operating income > 0 and strictly above the matched control; and close-63 cash minus `getTotalAmountDue` strictly above the matched control. Both seeds must satisfy every predicate.

### Post-revision protocol amendment inventory

The `e8b08004` recorded revision was not byte-identical to the final harness. The complete semantic inventory is below; no amendment changed the pinned seeds, two-arm matrix, 63-day horizon, day-1 setup, treatment target values, unconditional day-62 store-1 upgrade command, native tick schedule, or any design §5 economic threshold/comparator.

| Change after the original recorded revision | Classification | Effect on the recorded run |
| --- | --- | --- |
| Setup loan receipts gained `originalPrincipal`; final loans are compared with the setup receipt by count, id and original principal, catching dropped, added or duplicated loan ids. | Evidence validation | No input, schedule, predicate or figure change. The recorded final loan sets match their setup receipts. |
| Upgrade receipts gained the actual hook day, targeted store id and granted units by product; the verdict validates day 62 and the founding store, checks the native 8,000 quote, and folds granted units into free provenance. | Evidence validation and provenance calculation | No schedule change — the command was already unconditional at day 62. Recorded grants are zero and receipts are valid, so figures and verdict are unchanged. |
| `newPrincipalBorrowed` now sums report borrowing on day 1 as well as later days instead of excluding day 1. | Evidence validation calculation | Stricter than the lock. Recorded new borrowing is zero either way, so output is unchanged. |
| Matched-start validation was simplified: custom leaf-diff machinery and the old pinned-bounds comparator were removed; the gate clones the validated post-setup control state, checks control native Par defaults before applying treatment targets, permits only the eight pinned inventory fields plus derived `stockHealth`, and deep-compares everything else. Hook pre-tick assertions still bind each independent arm to that validated snapshot; the redundant post-run deep-comparison revalidation and leaf-path reason strings were removed in favor of broader invalid reasons. | Evidence/integrity validation mechanics and reason reporting | Same matched-start requirement. Recorded arms pass; no figure or verdict change. |
| The pure `aggregateHarborVerdict` was extracted and CLI reporting gained the leading verdict line, treatment failure reasons, revised headers/formatting and explicit exit-code mapping. | Aggregation/reporting mechanics | Numeric evidence unchanged. The extraction at `c7bd8f5` omitted exact pinned-seed coverage; that flaw did not affect the recorded complete two-seed NO-GO and is corrected in `53f856cd`. |
| Spec coverage changed with the harness: leaf-comparator, pinned-target leaf-diff, older real-matrix judge and one-report-traversal tests were removed or replaced, and negative tests were added for day-1 borrowing, final-loan mismatches/duplicates, upgrade day/store/grants, aggregation and CLI exit codes. | Test coverage | No experimental input, schedule, predicate or figure change. |
| `53f856cd` post-review hardening: aggregation now requires exactly one pair for each pinned seed; `lowerBound > paidImportUnits` is invalid evidence; the pair verdict itself validates matched day-1 states; and unauthorized free receipts in the control invalidate that baseline. | Evidence validation and aggregation hardening | No input, command schedule, economic predicate or figure change. Live recorded evidence remains valid; its CLI stdout was byte-identical to `c7bd8f5`. |
| `667a4292` post-review hardening: rogue report rows/products, catalog changes, nonzero upgrade grants, and wrong-day/wrong-store upgrade receipts are invalid evidence on **both** arms instead of treatment economic failures; catalog comparison catches disappeared stores; missing day-1 snapshots return INVALID rather than throwing; native Par validation uses stored product defaults independent of mutable inventory policy; upgrade receipt day uses the native state day and receipt cash is checked against adjacent report cash boundaries; per-store/product final stock is reconciled against opening lots plus reported receipts minus sales/waste/shrink. | Evidence validation and integrity hardening | No input, command schedule, economic predicate or figure change. The real recorded evidence passes these checks, so all economic figures and the NO-GO are unchanged. |
| Control rows no longer print the treatment pair verdict; that cell is now an em dash. | Reporting correction | Table bytes change only in the two control-row verdict cells. No numeric evidence, attribution or verdict changes. |
| `655e53eb` post-review test hardening: `main` accepts an optional matrix seam so the spec covers success and INVALID output, stderr and exit codes without another live matrix; direct CLI execution still defaults to the real fixed matrix. | Test coverage and CLI test seam | No input, command schedule, economic predicate or figure change. Direct CLI stdout is byte-identical to the prior recorded output and the NO-GO is unchanged. |

Recorded-protocol comparison: the original `e8b08004` harness was replayed after the fact and exited 0. Its numeric per-arm evidence matches the final output exactly: seed 20260503 debt-adjusted close-63 cash control -32,726 / treatment 3,452 (Δ +36,178), with the treatment upgraded for 8,000; seed 20260515 control -32,913 / treatment -5,650 (Δ +27,263), treatment minimum cash -3,727, close-63 cash -2,972, days 31–60 operating income -1,989 and a day-62 accepted no-op upgrade. The overall NO-GO is therefore unchanged under the locked and final harnesses. Output bytes differ across the full recorded-protocol span because later CLI reporting added the verdict/reason output, revised table formatting, and the control-row verdict-cell correction; numeric evidence is unchanged.

## Scope-authorization record

Prior drafts said the revised method was "authorized 2026-12-05 via the design-to-impl handoff on PR #78." That claim is **not verified** and is corrected here.

- The two cited PR reviews are authored by `cwchanap` but have GitHub review state `COMMENTED`, not `APPROVED`: review `6199213898` submitted 2026-12-05T01:03:34Z and review `6199431615` submitted 2026-12-05T01:32:30Z. The follow-up review says "Ship with changes," but its revised shape still begins: "Reconcile Linear HPA-1147 to authorize this revised method before writing code."
- The explicit Linear reconciliation found on the ticket is comment `b766b127-bbf4-4d07-a55d-ac5b39b46f61` by `jack65786656`, created 2026-12-05T19:56:13Z. It says the paper screen → separate approval → scratch-trajectory procedure was replaced by one pre-registered native diagnostic. The ticket description was reconciled even later, at 2026-12-05T23:17:04Z.
- Both timestamps are after the original recorded protocol-code revision `e8b08004` (2026-12-05T18:38:58Z) and the first evidence commit `2deece88` (2026-12-05T18:55:10Z). No explicit pre-execution Linear amendment or approver was found in the available PR/Linear record.
- Explicit owner confirmation is now recorded in Linear comment `2566599e-16e2-462e-a973-62560b489488` by `jack65786656`, created 2026-12-06T19:22:29Z: the owner authorizes the amended pre-registered native diagnostic method used in PR #78 and accepts its fixed-protocol NO-GO evidence as authorized HPA-1147 closure evidence. The comment itself states that this confirmation is retrospective and does not rewrite the post-run reconciliation chronology.

Accordingly, this document does **not** claim that the original execution satisfied the pre-execution scope gate. The table is evidence from a fixed-protocol native diagnostic whose economic predicate text was locked in the design before results. The 2026-12-06 owner confirmation is retrospective, but explicit: it authorizes treating the measured NO-GO as authorized amended-scope closure evidence while preserving the actual chronology above.

## Command

```sh
bun tests/balance/harborSelfFunding.ts
```

Exit code `0` — a complete, valid economic NO-GO exits successfully by design (only missing/invalid evidence exits nonzero). Repeated runs on the final harness revision produced byte-identical stdout (`diff` clean); the CLI prints a `verdict: PASS | NO-GO | INVALID` line before the table and no timings or host paths.

## Scenario guard

- Authored launch calibration contracts are green on main `bb1949717f877818f327db07261ed36599806d58` (the branch merge-base) in [CI run 47454737490](https://github.com/cwchanap/Serpens/actions/runs/47454737490) (Unit Tests incl. coverage) — the design §3 unchanged-runtime guard.
- Focused guard on this branch, fixtures untouched: `bun run test:unit -- --run --project server src/lib/scenarios/runtime.spec.ts -t "launch scenario calibration contracts"` — exit 0, 16 passed | 64 skipped (80).

## Setup receipts

Deterministic read-only replay of the same fixed matrix (each seed's two arms are identical by construction — the matched-start gate validates the shared post-setup snapshot that treatment clones):

```sh
bun -e 'const { runHarborSelfFundingMatrix } = await import("./tests/balance/harborSelfFunding.ts");
console.log(JSON.stringify(runHarborSelfFundingMatrix().map((a) => a.status === "complete" ? { seed: a.seed, arm: a.arm, setup: a.setup, upgrade: a.upgrade } : { seed: a.seed, arm: a.arm, status: a.status, reason: a.reason }), null, 2))'
```

| seed | setup debit | post-setup cash | monthly payroll | founding loan | stores (id · tile · level) |
| --- | --- | --- | --- | --- | --- |
| 20260503 | 22,691 | 9,309 | 21,437 | loan-1 · founding · remaining principal 8,000 | store-1 · harbor-city-25-32 · L1; store-2 · harbor-city-29-17 · L1 |
| 20260515 | 22,240 | 9,760 | 21,756 | loan-1 · founding · remaining principal 8,000 | store-1 · harbor-city-26-25 · L1; store-2 · harbor-city-17-22 · L1 |

Every setup: day 1, coverage 100, zero manager/general shortage, opening lots 180 bottled-water / 150 snacks per store, one original founding loan, no reports, claims, industry, routes or extra credit.

## CLI output (verbatim)

```text
verdict: NO-GO
| seed | arm | pair verdict (per seed) | cash 7 | cash 30 | cash 60 | cash 62 | cash 63 | min cash | first paid order | total import spend | paid bound s1×water | paid bound s1×snacks | paid bound s2×water | paid bound s2×snacks | payroll 30 | payroll 60 | payroll expected | missed (Δ since setup) | scheduled (lifetime) | on-time (lifetime) | terminal arrears | new borrow/refi | op income 31-60 (Δ control) | upgrade ok·changed·level·cash·debit | debt-adj cash 63 (Δ control) | reason |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20260503 | control | — | 10,305 | -7,686 | -25,253 | -25,997 | -27,329 | -27,329 | d7 store-1×bottled-water 180u 180 | 8,640 | store-1×bottled-water: 1,440 | store-1×snacks: 1,200 | store-2×bottled-water: 1,440 | store-2×snacks: 1,200 | 21,437 | 21,437 | 21,437 | 4 | 8 | 4 | YES | 0/0 | -17,702 (control) | ok · no-op · L1→L1 · cash -25,625→-25,625 · debit 0 | -32,726 (control) |  |
| 20260503 | treatment | pass | 8,765 | 7,880 | 13,733 | 8,801 | 6,130 | 6,130 | d7 store-1×bottled-water 450u 450 | 22,500 | store-1×bottled-water: 3,600 | store-1×snacks: 3,200 | store-2×bottled-water: 3,600 | store-2×snacks: 3,200 | 21,437 | 21,437 | 21,437 | 0 | 8 | 8 | no | 0/0 | 7,724 (+25,426) | ok · changed · L1→L2 · cash 15,351→7,351 · debit 8,000 | 3,452 (+36,178) |  |
| 20260515 | control | — | 10,756 | -8,746 | -25,440 | -26,184 | -27,516 | -27,516 | d7 store-1×bottled-water 180u 180 | 8,640 | store-1×bottled-water: 1,440 | store-1×snacks: 1,200 | store-2×bottled-water: 1,440 | store-2×snacks: 1,200 | 21,756 | 21,756 | 21,756 | 4 | 8 | 4 | YES | 0/0 | -17,069 (control) | ok · no-op · L1→L1 · cash -25,812→-25,812 · debit 0 | -32,913 (control) |  |
| 20260515 | treatment | FAIL | 9,216 | 406 | -3,727 | -1,953 | -2,972 | -3,727 | d7 store-1×bottled-water 450u 450 | 18,064 | store-1×bottled-water: 2,737 | store-1×snacks: 2,555 | store-2×bottled-water: 2,711 | store-2×snacks: 2,503 | 21,756 | 21,756 | 21,756 | 0 | 8 | 8 | no | 0/0 | -1,989 (+15,080) | ok · no-op · L1→L1 · cash -2,833→-2,833 · debit 0 | -5,650 (+27,263) | negative observable cash: minimum -3,727; day-62 upgrade was an accepted no-op; cash at close 63 must be ≥ 0, got -2,972; criterion 3: days 31-60 operating income -1,989 is not positive |
attribution seed 20260503 (control did not upgrade; verdict unaffected): treatment debt-adjusted cash 63 3,452 + actual upgrade debit 8,000 = 11,452 vs control -32,726 (Δ +44,178)
attribution seed 20260515 (control did not upgrade; verdict unaffected): treatment debt-adjusted cash 63 -5,650 + actual upgrade debit 0 = -5,650 vs control -32,913 (Δ +27,263)
```

## Results per seed/arm

### Seed 20260503 — pair pass

- Control (pair baseline): close-7/30/60/62/63 cash 10,305 / -7,686 / -25,253 / -25,997 / -27,329; minimum observed cash -27,329; first paid order day 7, store-1 × bottled-water, 180u, spend 180; total import spend 8,640; paid-stock sales bounds store-1×water 1440, store-1×snacks 1200, store-2×water 1440, store-2×snacks 1200; actual payroll 21,437 at closes 30 and 60, equal to the expected matched staffing total; 4 of 8 scheduled installments missed (4 on time), terminal arrears YES; new borrow/refinance 0/0; days 31–60 operating income -17,702; day-62 upgrade attempt `ok · no-op · L1→L1 · cash -25,625→-25,625 · debit 0`; debt-adjusted close-63 cash -32,726. An economically failing control is valid evidence (design §5).
- Treatment (all §5 predicates pass): close cash 8,765 / 7,880 / 13,733 / 8,801 / 6,130; minimum observed cash 6,130 — never negative; first paid order day 7, store-1 × bottled-water, 450u, spend 450; total import spend 22,500; all four paid-stock sales bounds positive: store-1×water 3600, store-1×snacks 3200, store-2×water 3600, store-2×snacks 3200; actual payroll 21,437 at closes 30/60, equal to expected; 0 missed, 8/8 on time, no arrears; new borrow/refinance 0/0; days 31–60 operating income 7,724, +25,426 vs control; upgrade receipt `ok · changed · L1→L2 · cash 15,351→7,351 · debit 8,000` (granted units 0); debt-adjusted close-63 cash 3,452, +36,178 vs control.

### Seed 20260515 — pair FAIL

- Control (pair baseline): close-7/30/60/62/63 cash 10,756 / -8,746 / -25,440 / -26,184 / -27,516; minimum observed cash -27,516; first paid order day 7, store-1 × bottled-water, 180u, spend 180; total import spend 8,640; paid-stock sales bounds 1440 / 1200 / 1440 / 1200; actual payroll 21,756 at closes 30/60, equal to expected; 4 of 8 scheduled installments missed, terminal arrears YES; new borrow/refinance 0/0; days 31–60 operating income -17,069; day-62 upgrade attempt `ok · no-op · L1→L1 · cash -25,812→-25,812 · debit 0`; debt-adjusted close-63 cash -32,913.
- Treatment: close cash 9,216 / 406 / -3,727 / -1,953 / -2,972; minimum observed cash -3,727 at close 60 — the four evidenced negative closes are 60 / 61 / 62 / 63 (-3,727 / -2,833 / -1,953 / -2,972); first paid order day 7, store-1 × bottled-water, 450u, spend 450; total import spend 18,064; all four paid-stock sales bounds positive: store-1×water 2737, store-1×snacks 2555, store-2×water 2711, store-2×snacks 2503; actual payroll 21,756 at closes 30/60, equal to expected; 0 missed, 8/8 on time, no arrears; new borrow/refinance 0/0; days 31–60 operating income -1,989, +15,080 vs control but not positive; day-62 upgrade attempt `ok · no-op · L1→L1 · cash -2,833→-2,833 · debit 0` — company cash was -2,833 against the 8,000 cash-only quote, so the command was an accepted no-op (granted units 0); debt-adjusted close-63 cash -5,650, +27,263 vs control.

## Attribution (control did not upgrade; verdict unaffected)

Secondary capital-adjusted comparison, exactly as the CLI prints it:

```text
attribution seed 20260503 (control did not upgrade; verdict unaffected): treatment debt-adjusted cash 63 3,452 + actual upgrade debit 8,000 = 11,452 vs control -32,726 (Δ +44,178)
attribution seed 20260515 (control did not upgrade; verdict unaffected): treatment debt-adjusted cash 63 -5,650 + actual upgrade debit 0 = -5,650 vs control -32,913 (Δ +27,263)
```

## Invalid/missing arms

All four arms (2 seeds × control/treatment) are complete and valid: 63 ordered reports each, matched setups, no integrity failures; the judgment's invalid list is empty and no arm is missing.

## Decision

NO-GO preserved. Seed 20260503's treatment satisfies every predicate (pair pass; no failing predicate). Seed 20260515's treatment fails — first failing predicate: negative observable cash (minimum -3,727), followed by the day-62 accepted no-op upgrade, close-63 cash -2,972 < 0, and days 31–60 operating income -1,989 not positive. The CLI now prints these treatment-row reasons verbatim: `negative observable cash: minimum -3,727; day-62 upgrade was an accepted no-op; cash at close 63 must be ≥ 0, got -2,972; criterion 3: days 31-60 operating income -1,989 is not positive`. Both seeds must satisfy every predicate, so the verdict is NO-GO. No alternate lever, value sweep or extra seed was executed, and the predicate was not tuned from results. The repeated executions on record are permitted deterministic verification replays only: byte-identical re-runs of the CLI command (Command section) and the one-off read-only receipt replay used to populate the Setup receipts section — no rescue reruns exist (no alternate values, seeds, dates or repeated runs to change the verdict). Pre-execution scope authorization remains historically unverified; with the explicit retrospective owner confirmation recorded on 2026-12-06, this NO-GO is accepted as authorized closure evidence rather than self-certified closure evidence.

## Limitations

This diagnostic does not establish (design §5/§6): native progression, store-two payback, local chain profitability or yearly balance — a PASS would only have opened a separately scoped native adoption/payback investigation. HPA-717's items remain open: full per-archetype reach, timing/spacing, ≤3× equity, idle bounds, Gate A, scenario contracts, matched cash payback for marginal stores/local chains, productive local sales and same-source certification.

## Acceptance

Outcomes measured on the final committed tree (this docs commit on top of final harness revision `655e53eb`; code files untouched by this docs commit, so the executed code SHA is unchanged):

- `bun run check` — exit 0; "svelte-check found 0 errors and 0 warnings".
- `bun run lint` — exit 0; "All matched files use Prettier code style!" and eslint clean. The repo's `.prettierignore` excludes `docs/` by project convention, so an explicit `bunx prettier --write` on the three docs matches no files; the Markdown is kept tidy by hand under the repo's own ignore policy.
- `bun run test:unit -- --run --project server tests/balance/harborSelfFunding.spec.ts` — exit 0; 1 test file passed, 60 passed (60).
- `bun run test:unit -- --run --project server src/lib/scenarios/runtime.spec.ts -t "launch scenario calibration contracts"` — exit 0; 16 passed | 64 skipped (80); no fixture modified.
- `bun tests/balance/harborSelfFunding.ts; echo "exit=$?"` — `exit=0`; stdout byte-identical to the CLI output above (`verdict: NO-GO` line, table, attribution), and two consecutive runs at the final harness revision are byte-identical (`diff` clean).
- `git diff --name-only origin/main..HEAD` — exactly five files: `docs/balance/hpa-1147-harbor-self-funding.md`, `docs/superpowers/plans/2026-12-04-hpa-1147-harbor-self-funding.md`, `docs/superpowers/specs/2026-12-04-hpa-1147-harbor-self-funding-design.md`, `tests/balance/harborSelfFunding.spec.ts`, `tests/balance/harborSelfFunding.ts`. No `src/**` change, no binary artifacts, no fixture or scenario repins.

No browser, screenshot, web build, browser E2E or native desktop acceptance: N/A per design §6 (no player-facing UI or runtime change). No backend service introduced. Large logs stay out of Git (`.superpowers/` scratch is git-ignored).
