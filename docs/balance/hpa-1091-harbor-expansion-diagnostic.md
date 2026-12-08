# HPA-1091 — Harbor single-store solvency and marginal expansion — evidence

Ticket: [HPA-1091](https://linear.app/cwchanap/issue/HPA-1091/balance-diagnostic-isolate-harbor-single-store-solvency-and-the-cost) · PR: [#79](https://github.com/cwchanap/Serpens/pull/79) · **Status: execution evidence — verdict GO; both one-store arms SOLVENT and all four arms valid; two-store solvency reported separately (20260503 SOLVENT, 20260515 non-solvent)**. [HPA-717](https://linear.app/cwchanap/issue/HPA-717/roadmap-make-the-long-game-finishable-for-every-store-type) remains open.

One ticket, one PR: the design and this evidence live in PR [#79](https://github.com/cwchanap/Serpens/pull/79); there is no separate implementation PR. No production source, economy constant, scenario pin, asset, save schema or UI change is part of this diagnostic. No new seed, tile, target, upgrade, rescue sweep or annual run was executed.

## Protocol record

- Decision commit: `d6c8f87e854191ab33c2fc04ea4461ac3d2622d0` (`d6c8f87e`, 2026-12-07T17:24Z) — the first implementation commit, containing the shared pure helpers, the structural evidence type including month-two OCF, the pinned protocol choices, the pure GO rule and its synthetic tests. No HPA-1091 live matrix tick happened before it.
- Last pre-live revision: `f04967579c859df74474ab161075aba85b840266` (`f0496757`, 2026-12-07T19:01Z).
- First live-matrix commit: `cab4d13760da32c871799e5194e1e24a7336df5a` (`cab4d137`, 2026-12-07T19:13Z), so the whole decision/protocol range precedes all live HPA-1091 results (design §4 pre-registration order).
- Execution revisions are labeled per transcript below, not globally. The initial CLI transcript and first acceptance block ran at `3d7f774e13d927fa9a356db6f776abc2ea6dc23c` (`3d7f774e`, 2026-12-07T19:37Z); the docs-only commits `ee6baa66` and `37286287` did not change that executed code. The first post-fix focused re-run ran at `09075fb678af21a8f1e66e8d43115c7ee2978506` (`09075fb6`, 2026-12-07T20:51Z), and the missing-setup hardening gates ran at `3147f6b9f4d4001549875b8e4f78e78367e0db43` (`3147f6b9`, 2026-12-08T02:03Z). The level/table hardening gates ran at `4d23f106936bfbd4d0bc3da41f942ad2bfb1adc7` (`4d23f106`, 2026-12-08T03:24Z), the validation-decoupling/output gates ran at `0c47372977de70c6837a32bab636348c3bc304d3` (`0c473729`, 2026-12-08T04:49Z), the invalid-evidence hardening gates ran at `386c8d6f83542a9dda48416d133818dbbad48c9f` (`386c8d6f`, 2026-12-08T06:56Z), and the latest missing-evidence output gates ran at `e751026df031061cedb8c8859cd2b7e8d8aaa20b` (`e751026d`, 2026-12-08T07:35Z). Those later commits change the balance tests/harness, so they are not covered by the initial `3d7f774e` attribution; the full-server suite result is separately attributed to `37286287` below.
- Fixed protocol (design §2): seed/arm order 20260503 one, 20260503 two, 20260515 one, 20260515 two; Convenience, Harbor City, 63 native daily closes (terminal day 64); **one** = native founding store plus the staffing playbook; **two** = the same seeded founding recipe plus a cash-only day-one opening of the existing best legal Harbor candidate, then the staffing playbook; water reorder = target = 450 and snacks reorder = target = 400 in every store; native idle ticks after setup, with no upgrade or later discretionary action in either arm.
- Rule (design §3): an arm is **SOLVENT** only if it is valid evidence and all of: positive paid import units and paid-stock sales bound for each expected store × SKU; no negative observable cash (including the pre-finance boundary); full actual payroll at closes 30/60; no missed scheduled installment or terminal arrears; days 31–60 operating income **and** operating cash flow strictly positive. Matrix **GO** iff all four arms are valid and both one-store arms are SOLVENT; otherwise a valid **NO-GO**; **INVALID** takes precedence. Two-store solvency is reported per arm and never changes the verdict. GO/NO-GO exit 0; INVALID exits nonzero and remains incomplete.

## Command

```sh
bun tests/balance/harborExpansionDiagnostic.ts
```

Exit code `0` — a complete valid GO (as a complete valid NO-GO) exits successfully by design; only missing/invalid evidence exits nonzero. Executed end-to-end on the implementation runner: real native setup, paid targets, 63 native ticks per arm, evidence, verdict and exit. Two consecutive runs at the initial execution revision `3d7f774e` produced byte-identical stdout (`diff` clean, identical SHA-256 `4def4c35…a045e8`) and 0 bytes on stderr. The CLI prints only the verdict line, the per-arm table and the per-seed deltas — no timings or host paths. The memoized integration test drives the same four arms through the same shared functions and asserts the same receipts, continuity and same-source prefix (below), so the CLI result is consistent with the integration run; the valid non-solvent 20260515 two-store economics is a legitimate result, not a test failure.

## CLI output (verbatim)

```text
verdict: GO
| seed | arm | arm verdict | setup debit | cash 7 | cash 30 | cash 60 | cash 63 | min cash | paid-stock bounds (store×sku: lower bound) | payroll 30 | payroll 60 | payroll expected | missed (Δ since setup) | on-time/scheduled (lifetime) | terminal arrears | new borrow/refi | op income 31-60 | op cash flow 31-60 | total OCF | total financing | debt-adj cash 63 | reason |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20260503 | one | SOLVENT | 0 | 31,728 | 29,795 | 31,250 | 31,546 | 29,795 | store-1×bottled-water: 3,600; store-1×snacks: 3,200 | 10,767 | 10,767 | 10,767 | 0 | 8/8 | no | 0/0 | 3,750 | 4,159 | 4,978 | -5,432 | 28,868 |  |
| 20260503 | two | SOLVENT | 22,691 | 8,765 | 7,880 | 13,733 | 14,027 | 7,880 | store-1×bottled-water: 3,600; store-1×snacks: 3,200; store-2×bottled-water: 3,600; store-2×snacks: 3,200 | 21,437 | 21,437 | 21,437 | 0 | 8/8 | no | 0/0 | 7,724 | 8,557 | 10,150 | -5,432 | 11,349 |  |
| 20260515 | one | SOLVENT | 0 | 31,728 | 29,380 | 30,396 | 30,532 | 29,380 | store-1×bottled-water: 3,600; store-1×snacks: 3,200 | 11,274 | 11,274 | 11,274 | 0 | 8/8 | no | 0/0 | 3,297 | 3,720 | 3,964 | -5,432 | 27,854 |  |
| 20260515 | two | non-solvent | 22,240 | 9,216 | 406 | -3,727 | -2,972 | -3,727 | store-1×bottled-water: 2,737; store-1×snacks: 2,555; store-2×bottled-water: 2,711; store-2×snacks: 2,503 | 21,756 | 21,756 | 21,756 | 0 | 8/8 | no | 0/0 | -1,989 | -1,429 | -7,300 | -5,432 | -5,650 | negative observable cash: minimum -3,727; criterion 3: days 31-60 operating income -1,989 is not positive; criterion 3: days 31-60 operating cash flow -1,429 is not positive |
expansion deltas seed 20260503 (two − one)
  operating income days 31-60: +3,974
  operating cash flow days 31-60: +4,398
  actual setup debit: +22,691
  total operating cash flow: +5,172
  total financing cash flow: 0
  cash 63: -17,519
  debt-adjusted cash 63: -17,519
  cash 63 = −setup debit Δ + total OCF Δ + financing Δ: (-22,691) + (+5,172) + (0) = (-17,519)
expansion deltas seed 20260515 (two − one)
  operating income days 31-60: -5,286
  operating cash flow days 31-60: -5,149
  actual setup debit: +22,240
  total operating cash flow: -11,264
  total financing cash flow: 0
  cash 63: -33,504
  debt-adjusted cash 63: -33,504
  cash 63 = −setup debit Δ + total OCF Δ + financing Δ: (-22,240) + (-11,264) + (0) = (-33,504)
```

## Results per seed/arm

All four pinned arms are complete and evidence-valid: exactly the declared one/two distinct Harbor level-1 stores, both pinned SKUs per store, 100 % staffing coverage with no manager/general shortage, exactly the founding loan, no prior reports, no industry/routes/delegation/claims, target readback of 450/400 on the native post-command state (not the echoed `TargetsReceipt`), 63 ordered reports (days 1–63), cash continuity from setup to report 1, between reports and from the final state to the last close, no upgrade receipt, no new borrowing or refinance, no free receipts and an unchanged level-1 catalog.

| seed | arm | verdict | setup debit | cash 7 | cash 30 | cash 60 | cash 63 | min cash | payroll 30 / 60 / expected | installments on-time / scheduled | missed | arrears | income 31–60 | OCF 31–60 | total OCF | total financing | debt-adj cash 63 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 20260503 | one | SOLVENT | 0 | 31,728 | 29,795 | 31,250 | 31,546 | 29,795 | 10,767 / 10,767 / 10,767 | 8/8 | 0 | no | 3,750 | 4,159 | 4,978 | -5,432 | 28,868 |
| 20260503 | two | SOLVENT | 22,691 | 8,765 | 7,880 | 13,733 | 14,027 | 7,880 | 21,437 / 21,437 / 21,437 | 8/8 | 0 | no | 7,724 | 8,557 | 10,150 | -5,432 | 11,349 |
| 20260515 | one | SOLVENT | 0 | 31,728 | 29,380 | 30,396 | 30,532 | 29,380 | 11,274 / 11,274 / 11,274 | 8/8 | 0 | no | 3,297 | 3,720 | 3,964 | -5,432 | 27,854 |
| 20260515 | two | non-solvent | 22,240 | 9,216 | 406 | -3,727 | -2,972 | -3,727 | 21,756 / 21,756 / 21,756 | 8/8 | 0 | no | -1,989 | -1,429 | -7,300 | -5,432 | -5,650 |

Paid-stock lower bounds (actual, per expected store × SKU):

- 20260503 one: store-1×bottled-water 3,600; store-1×snacks 3,200.
- 20260503 two: store-1×water 3,600; store-1×snacks 3,200; store-2×water 3,600; store-2×snacks 3,200.
- 20260515 one: store-1×bottled-water 3,600; store-1×snacks 3,200.
- 20260515 two: store-1×water 2,737; store-1×snacks 2,555; store-2×water 2,711; store-2×snacks 2,503.

### Seed 20260503

- **one (SOLVENT):** close-7/30/60/63 cash 31,728 / 29,795 / 31,250 / 31,546; minimum 29,795, never negative. Full actual payroll 10,767 at closes 30/60, equal to expected; 8/8 scheduled installments on time, none missed, no terminal arrears; no new credit or refinance. Both paid bounds positive. Days 31–60 operating income 3,750 and operating cash flow 4,159, both strictly positive; full-run operating cash flow 4,978 against -5,432 financing cash flow (loan service); close-63 debt-adjusted cash 28,868.
- **two (SOLVENT):** the day-one cash-only second-store setup debited 22,691. Close-7/30/60/63 cash 8,765 / 7,880 / 13,733 / 14,027; minimum 7,880, never negative. Full actual payroll 21,437 at closes 30/60, equal to expected; 8/8 on time, none missed, no arrears; no new credit or refinance. All four paid bounds positive. Days 31–60 income 7,724 and OCF 8,557; full-run OCF 10,150 against -5,432 financing; close-63 debt-adjusted cash 11,349. Every SOLVENT criterion holds.

### Seed 20260515

- **one (SOLVENT):** close-7/30/60/63 cash 31,728 / 29,380 / 30,396 / 30,532; minimum 29,380, never negative. Full actual payroll 11,274 at closes 30/60, equal to expected; 8/8 on time, none missed, no arrears; no new credit or refinance. Both paid bounds positive. Days 31–60 income 3,297 and OCF 3,720; full-run OCF 3,964 against -5,432 financing; close-63 debt-adjusted cash 27,854.
- **two (non-solvent, valid evidence):** the second-store setup debited 22,240. Close-7/30/60/63 cash 9,216 / 406 / -3,727 / -2,972; minimum -3,727. Full actual payroll 21,756 at closes 30/60, equal to expected; 8/8 installments on time, none missed and no terminal arrears; no new credit or refinance. All four paid bounds positive, so criterion 1 holds. Days 31–60 income -1,989 and OCF -1,429; full-run OCF -7,300 against -5,432 financing; close-63 debt-adjusted cash -5,650. The printed failures are exactly: `negative observable cash: minimum -3,727; criterion 3: days 31-60 operating income -1,989 is not positive; criterion 3: days 31-60 operating cash flow -1,429 is not positive`. The arm still paid full payroll and all installments on time while observable cash was negative, so this is an evidence-predicate failure, not a legal insolvency claim.

## Two-minus-one deltas, capital and cash/financing attribution

The required numeric two-minus-one differences, exactly as the CLI prints them:

- **20260503:** Δ operating income days 31–60 **+3,974**; Δ operating cash flow days 31–60 **+4,398**; Δ actual setup debit **+22,691**; Δ cumulative OCF **+5,172**; Δ financing cash flow **0**; Δ close-63 cash **-17,519**; Δ debt-adjusted cash 63 **-17,519**.
- **20260515:** Δ operating income days 31–60 **-5,286**; Δ operating cash flow days 31–60 **-5,149**; Δ actual setup debit **+22,240**; Δ cumulative OCF **-11,264**; Δ financing cash flow **0**; Δ close-63 cash **-33,504**; Δ debt-adjusted cash 63 **-33,504**.

**Cash composition.** Financing cash flow is -5,432 in every arm (company-wide loan service), so the financing delta is 0 on both seeds and each raw close-63 cash delta is exactly `−Δsetup debit + ΔOCF + 0`: `(-22,691) + (+5,172) = -17,519` for 20260503 and `(-22,240) + (-11,264) = -33,504` for 20260515. Actual setup capital is the day-one cash debit of the second store from the shared setup receipt: **22,691** (20260503) and **22,240** (20260515); the one-store arms' setup debit is 0 (the founding-store setup leaves the setup cash debit at zero in this configuration). The debt-adjusted measure is close-63 cash minus the native total amount due; that amount due (`cash 63 − debt-adjusted cash 63`) is 2,678 in all four arms, so Δ debt-adjusted cash equals Δ raw cash on both seeds — the expansion capital is already charged through the cash path, not netted out.

**Income versus OCF.** Operating income is the accrual report figure; operating cash flow is the separate native cash measure accumulated over the same closes 31–60. They are distinct and not netted: the rule requires both strictly positive. Observed pairs (income / OCF): 3,750 / 4,159 (20260503 one), 7,724 / 8,557 (20260503 two), 3,297 / 3,720 (20260515 one), -1,989 / -1,429 (20260515 two). For the failing 20260515 two-store arm, OCF is 560 above accrual income but remains negative, so it does not rescue the criterion.

## Historical regression and same-source prefix

- **Old HPA-1147 spec (initial execution revision `3d7f774e`):** `bun run test:unit -- --run --project server tests/balance/harborSelfFunding.spec.ts` — exit 0, 1 file passed, 66 tests passed. Later hardening waves added tests; their per-revision counts are grouped under Acceptance below. The historical spec gained tests for the widened core in this branch but no existing assertion was removed or relaxed (`git diff` shows no deleted lines in that file).
- **Byte-exact old CLI:** extracting the frozen `## CLI output (verbatim)` fenced block from `docs/balance/hpa-1147-harbor-self-funding.md` and `diff -u` it against `bun tests/balance/harborSelfFunding.ts` (raw bytes, including the final newline, no whitespace normalization) produced no output, exit 0; stdout is byte-identical to the frozen reference (`verdict: NO-GO` included) and stderr is 0 bytes.
- **Same-source days 1–61:** the memoized live integration test `runs four valid no-upgrade arms with native receipts, continuity and the same-source day 1–61 prefix` deep-compares each no-upgrade two-store arm's reports 1–61 to a fresh same-source HPA-1147 treatment arm for the same seed. Both comparisons are equal; the day-62 upgrade hook is the first legitimate divergence, and the no-upgrade arms have no upgrade. This is the in-suite check — no unavailable historical report dump is used and no separate replay is required. As a cross-check, the 20260515 no-upgrade two-store arm's minimum cash (-3,727) and close-63 cash (-2,972) coincide with the frozen HPA-1147 treatment values, consistent with that run's day-62 upgrade being an accepted no-op.

## Invalid/missing arms

None. All four arms (2 seeds × one/two) are complete and valid: the judgment's `invalid` list is empty, every arm carries `invalidReasons: []`, and no slot is missing or duplicated. Evidence defects would have made the matrix INVALID with a nonzero exit; they did not occur, so the GO is a valid economic verdict.

## Decision

**GO.** Both one-store arms are SOLVENT on both seeds and all four arms are valid, so the pinned matrix rule returns GO with exit 0. The new information is the one-store trajectory: a stocked, fully staffed single Harbor convenience store covers its recurring obligations through two payrolls on both seeds, at minimum observable cash 29,795 (20260503) and 29,380 (20260515) and positive month-two income/OCF.

Two-store solvency, reported separately and not governing the verdict: 20260503 two-store is SOLVENT; 20260515 two-store is non-solvent (negative observable cash minimum -3,727; days 31–60 income -1,989 and OCF -1,429). Opening the second store on day 1 cost 22,691 / 22,240 in actual setup capital and left close-63 cash below the one-store arm by 17,519 / 33,504: the capital outflow was only partly offset by 5,172 more lifetime operating cash on 20260503, and compounded by 11,264 less on 20260515, with identical financing on both seeds.

Next bounded action under the decision rule: GO opens a **separately scoped expansion investigation**, and because the 20260515 two-store arm fails, that investigation starts on the delay branch — first establish whether delaying the same second store avoids the month-two cash trough — before considering any economy change. The rule authorizes no tuning: no economy constants, credits, free stock, progression/bot changes or scenario repins were changed here, and this GO completes the diagnostic only, not wider acceptance. HPA-717 and its gates remain open.

## Post-live corrections

**None to the decision rule or protocol.** No seed, target, day window, upgrade schedule, evidence field or economic predicate was changed after the first live tick, and there is no rescue sweep, no repeated run to change an outcome and no alternate parameter.

For completeness, implementation-only changes after the first live tick are disclosed with their effect: the cash-composition line's signed terms were parenthesized (formatting only; values, verdict and protocol unchanged), `e3a1f04e` changed the CLI `main` seam's input type (from raw arm results to summarized runs, for synthetic output tests) and added output/CLI tests, and `3d7f774e` changed synthetic test fixtures/column assertions only. The latter two were verified to leave live stdout byte-identical and the GO verdict unchanged, and the live evidence here was re-executed on the final revision (`3d7f774e`) above. No authorization ledger, separate lock ceremony or additional manual replay was used; determinism is covered by the two byte-identical CLI runs and the memoized integration test.

**`09075fb6` fix wave (wiring only; no effect on the recorded GO).** After docs HEAD `37286287`, three review findings were fixed without touching the protocol, seeds, targets, evidence fields, predicates or production code: (1) `summarizeExpansionMatrix` now compares every seed's one-store and two-store setup receipts' founding identity (cash, founding tile, founding loan) and invalidates the two-store arm with that reason, suppressing the pair's deltas (previously a forged $1 debit still printed GO with an off-by-$1 cash equation); (2) the shared runner's declared-store-count guard now applies to the no-upgrade protocol only, so the historical HPA-1147 matched-start rejection order and reason are preserved; (3) `exitCodeFor` accepts only the supported verdict literals (`PASS | GO | NO-GO | INVALID`), so a typo cannot map to exit 0. Re-running `bun tests/balance/harborExpansionDiagnostic.ts` at `09075fb6` produced stdout byte-identical to the recorded evidence above (sha256 `4def4c35…`, exit 0, empty stderr, identical across two runs): the live arms' founding identities match, so no printed value or verdict changed. The historical CLI remained byte-identical to its frozen reference, and each fix has a test that fails without it.

**`3147f6b9` robustness fix (wiring only; no effect on the recorded GO).** A forged complete arm with `setup` missing could throw during founding-identity comparison before the existing missing-receipt INVALID guard. `3147f6b9` skips identity comparison when either receipt is missing and adds a mutation-checked regression test. The focused gates re-run at `3147f6b9` remained green, with the expansion CLI still byte-identical to the recorded transcript and the historical CLI byte-identical to its frozen reference.

**`4d23f106` review-hardening wave (validity/output wiring only; no effect on the recorded GO).** Four later review findings were fixed across `4d23f106` and this documentation update without touching the protocol, seeds, targets, evidence fields, economic predicates or production code: this document now labels each validation transcript with the revision that produced it; the documented historical regression shell gate now puts the spec under `set -eu`; Markdown evidence-table cells escape pipes and normalize embedded line breaks to `<br>` while stderr keeps the original reason; and no-upgrade evidence now invalidates any day-1 or final store above level 1, with the valid no-upgrade test fixture built from a native no-upgrade run rather than a repaired level-2 treatment arm. Re-running the focused gates at `4d23f106` produced the same recorded stdout sha256 `4def4c35…`, exit 0 and empty stderr across two CLI runs, and the historical CLI remained byte-identical. The recorded values and GO verdict are unchanged.

**`0c473729` review-hardening wave (validity/output wiring only; no effect on the recorded GO).** Another review batch was fixed without touching the protocol, seeds, targets, evidence fields, economic predicates or production code: the runner's store-count guard now applies before the first tick in every mode while the historical matched-start check keeps precedence; target readback validation and day-1 target evidence are explicit target-protocol options rather than consequences of the upgrade schedule; forged non-complete matrix slots become INVALID instead of throwing; historical `ArmEvidence` no longer carries expansion-only cash-flow fields at runtime; a missing day-1 snapshot no longer also fabricates a catalog-change reason; a founding-identity mismatch is a neutral pair-level INVALID for both arms because the comparison cannot prove which side was corrupted without a duplicate founding preflight; Markdown cells escape backslashes before pipes; rounded signed deltas normalize negative zero; and the second-store staffing ledger receives pre-open founding cash (a latent ledger correction with no current consumer). Re-running the focused gates at `0c473729` produced the same recorded stdout sha256 `4def4c35…`, exit 0 and empty stderr across two CLI runs, and the historical CLI remained byte-identical. The recorded values and GO verdict are unchanged.

**`386c8d6f` review-hardening wave (validity/output wiring only; no effect on the recorded GO).** A follow-up review batch was fixed without touching the protocol, seeds, targets, evidence fields, economic predicates or production code: `expectTargets` day-1 target readback now runs whenever configured, including upgrade-scheduled evidence, while the historical `summarizeHarborArm` remains a non-target summary; forged non-complete matrix entries and empty/missing invalid reasons normalize to a deterministic INVALID reason, and the table/delta output falls back to the judged INVALID reason instead of throwing or printing `undefined`; target-command readback flags a missing pinned SKU rather than skipping it; and stale test/harness comments were corrected, with console spies restored in `finally`. Re-running the focused gates at `386c8d6f` produced the same recorded stdout sha256 `4def4c35…`, exit 0 and empty stderr across two CLI runs, and the historical CLI remained byte-identical. The recorded values and GO verdict are unchanged.

**`e751026d` missing-evidence output fix (wiring only; no effect on the recorded GO).** A forged complete run missing its `evidence` payload already judged INVALID, but the table formatter dereferenced the absent payload before it could print that row. The formatter now routes missing evidence through the invalid-row path with the judged INVALID reason, keeping the four-row table, suppressed deltas and stderr reason intact; a synthetic CLI regression test covers exit 1 and the rendered output. Re-running the focused gates at `e751026d` produced the same recorded stdout sha256 `4def4c35…`, exit 0 and empty stderr across two CLI runs, and the historical CLI remained byte-identical. The recorded values and GO verdict are unchanged.

## Limitations

- **Native RNG/events divergence.** Both arms use the same seeded founding recipe, but the two-store arm opens a second store on day 1, so the native RNG stream and event draws diverge from the one-store arm from that point. The contrast is a fixed-protocol policy contrast, not a controlled per-event effect; this diagnostic has no separate event-analysis pipeline and makes no causal claim about an individual event. The only byte-level cross-harness equivalence claimed is the no-upgrade two-store arm versus the same-source HPA-1147 treatment through report 61 (before its day-62 upgrade hook), which passed.
- **Horizon.** A negative close-63 delta does not establish longer-term payback failure; this is not annual payback, local-chain profitability or full-ladder acceptance.
- **Scope.** One city, one archetype, two fixed seeds, one fixed target pair, one fixed second-store candidate policy and 63 native closes. Other tiles, seeds, targets, upgrade timings or rescue runs were not tested.
- **No legal insolvency claim.** The 20260515 two-store arm paid full payroll and all scheduled installments on time with no arrears while observable cash was negative; the negative-cash result is an evidence predicate, not a legal or accounting insolvency finding.

## Acceptance

Outcomes are grouped by the revision that produced them. The first transcript is the initial execution at `3d7f774e`; later focused blocks are separate post-fix validations, not part of that initial transcript. No seed, target, arm, predicate or printed value changed in any later wave.

Initial execution transcript at `3d7f774e` (docs commits `ee6baa66`/`37286287` on top did not change the executed code):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts
 Test Files  1 passed (1)
      Tests  29 passed (29)
   Duration  3.94s
SPEC-EXIT=0

$ bun run test:unit -- --run --project server tests/balance/harborSelfFunding.spec.ts
 Test Files  1 passed (1)
      Tests  66 passed (66)
   Duration  25.83s
HIST-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-IDENTICAL   # sha256 4def4c35f82b3c884d0f6d1246de556e288df9619babc52fd3105407bfa045e8
STDERR-IDENTICAL   # both empty, 0 bytes

$ bun run check
svelte-check found 0 errors and 0 warnings
CHECK-EXIT=0

$ bun run lint
All matched files use Prettier code style!
LINT-EXIT=0

$ git diff --check
DIFF-CHECK-EXIT=0
```

Post-fix focused re-run at `09075fb6` (the founding-identity/store-count/exit-contract wave):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  2 passed (2)
      Tests  97 passed (97)   # 30 expansion + 67 historical
BOTH-SPECS-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2 after the fixes
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-BYTE-IDENTICAL-TO-RECORDED   # sha256 4def4c35…; runs identical to each other and to the fence above
STDERR-IDENTICAL   # both empty, 0 bytes

$ diff -u <frozen HPA-1147 CLI block> <(bun tests/balance/harborSelfFunding.ts)
HIST-CLI-DIFF-EXIT=0

$ bun run check && bun run lint
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0
```

Missing-setup hardening gates at `3147f6b9` (one regression test added; otherwise the same acceptance outputs):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  2 passed (2)
      Tests  98 passed (98)   # 31 expansion + 67 historical
BOTH-SPECS-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-BYTE-IDENTICAL-TO-RECORDED   # sha256 4def4c35…; runs identical to each other and to the fence above
STDERR-IDENTICAL   # both empty, 0 bytes

$ diff -u <frozen HPA-1147 CLI block> <(bun tests/balance/harborSelfFunding.ts)
HIST-CLI-DIFF-EXIT=0

$ bun run check && bun run lint
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0
```

Review-hardening validation at `4d23f106` (measured after the level/table/gate fixes; this docs update does not change the executed code):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  2 passed (2)
      Tests  100 passed (100)   # 32 expansion + 68 historical
BOTH-SPECS-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-BYTE-IDENTICAL-TO-RECORDED   # sha256 4def4c35f82b3c884d0f6d1246de556e288df9619babc52fd3105407bfa045e8
STDERR-IDENTICAL   # both empty, 0 bytes

$ diff -u <frozen HPA-1147 CLI block> <(bun tests/balance/harborSelfFunding.ts)
HIST-CLI-DIFF-EXIT=0

$ bun run check && bun run lint && git diff --check
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0 / DIFF-CHECK-EXIT=0
```

Review-hardening validation at `0c473729` (measured after the validation-decoupling/output fixes; this docs update does not change the executed code):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  2 passed (2)
      Tests  106 passed (106)   # 33 expansion + 73 historical
BOTH-SPECS-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-BYTE-IDENTICAL-TO-RECORDED   # sha256 4def4c35f82b3c884d0f6d1246de556e288df9619babc52fd3105407bfa045e8
STDERR-IDENTICAL   # both empty, 0 bytes

$ diff -u <frozen HPA-1147 CLI block> <(bun tests/balance/harborSelfFunding.ts)
HIST-CLI-DIFF-EXIT=0

$ bun run check && bun run lint && git diff --check
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0 / DIFF-CHECK-EXIT=0
```

Latest invalid-evidence hardening validation at `386c8d6f` (measured after the target-readback/reasonless-invalid fixes; this docs update does not change the executed code):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  2 passed (2)
      Tests  109 passed (109)   # 35 expansion + 74 historical
BOTH-SPECS-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-BYTE-IDENTICAL-TO-RECORDED   # sha256 4def4c35f82b3c884d0f6d1246de556e288df9619babc52fd3105407bfa045e8
STDERR-IDENTICAL   # both empty, 0 bytes

$ diff -u <frozen HPA-1147 CLI block> <(bun tests/balance/harborSelfFunding.ts)
HIST-CLI-DIFF-EXIT=0

$ bun run check && bun run lint && git diff --check
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0 / DIFF-CHECK-EXIT=0
```

Missing-evidence output validation at `e751026d` (measured after the invalid-row fix; this docs update does not change the executed code):

```sh
$ bun run test:unit -- --run --project server tests/balance/harborExpansionDiagnostic.spec.ts tests/balance/harborSelfFunding.spec.ts
 Test Files  2 passed (2)
      Tests  110 passed (110)   # 36 expansion + 74 historical
BOTH-SPECS-EXIT=0

$ bun tests/balance/harborExpansionDiagnostic.ts   # run 1 and run 2
CLI1-EXIT=0
CLI2-EXIT=0
STDOUT-BYTE-IDENTICAL-TO-RECORDED   # sha256 4def4c35f82b3c884d0f6d1246de556e288df9619babc52fd3105407bfa045e8
STDERR-IDENTICAL   # both empty, 0 bytes

$ diff -u <frozen HPA-1147 CLI block> <(bun tests/balance/harborSelfFunding.ts)
HIST-CLI-DIFF-EXIT=0

$ bun run check && bun run lint && git diff --check
svelte-check found 0 errors and 0 warnings
All matched files use Prettier code style!
CHECK-EXIT=0 / LINT-EXIT=0 / DIFF-CHECK-EXIT=0
```

The full-server suite result below is a separate measurement at `37286287` (2026-12-07T20:31Z), before the `09075fb6`/`3147f6b9`/`4d23f106`/`0c473729`/`386c8d6f`/`e751026d` focused hardening commits; it is not part of either the initial `3d7f774e` transcript or the later post-fix focused checks. The brief's full unit gate, `bun run test:unit -- --run` (both projects), is **not** green in this environment: the browser (client) project cannot launch, and that acceptance gap is retained rather than explained away. What happened, precisely:

- The pinned Playwright is 1.59.1 (`bunx playwright --version`; `@playwright/test` and `playwright` `^1.59.1` in `package.json`). Its registry (`node_modules/playwright-core/browsers.json`) requires Chromium revision **1217** for both `chromium` and `chromium-headless-shell`.
- `/home/opc/.cache/ms-playwright/` contains `chromium-1217` (full build) but **no** `chromium_headless_shell-1217`. The cached headless shells are revisions 1223, 1248 and 1255 — other Playwright revisions that the pinned 1.59.1 registry does not accept. The full `chromium-1217` binary itself works headless (`chromium.launch({ headless: true, channel: 'chromium' })` → Chrome for Testing 147.0.7727.0), so this is a missing artifact for the pinned revision, not a broken browser install.
- The committed client instance (`vite.config.ts`: `{ browser: 'chromium', headless: true }`) takes Playwright's default headless path, which resolves the missing headless shell. A scoped attempt reproduces the failure before any test runs:

```sh
$ bun run test:unit -- --run --project client src/lib/vitest-examples/Welcome.svelte.spec.ts
Error: browserType.launch: Executable doesn't exist at /home/opc/.cache/ms-playwright/chromium_headless_shell-1217/chrome-linux/headless_shell
 Test Files   (1)
      Tests  no tests
CLIENT-SCOPED-EXIT=1
```

No browser was installed and no test/config file was changed (both out of scope for this evidence round), so the **client/browser project is unverified** and the both-project gate remains a retained gap. This does not depend on the diff: this branch changes only `tests/balance/harbor*` and docs, none of which the client project imports.

The server project, run standalone, **is green** (retry after the first attempt tripped the host load):

```sh
$ bun run test:unit -- --run --project server
 Test Files  146 passed (146)
      Tests  4544 passed (4544)
   Duration  436.81s (transform 22.11s, setup 0ms, import 85.93s, tests 1123.66s, environment 223ms)
SERVER-FULL2-EXIT=0
```

Load context and the first attempt, for an honest record rather than a blanket "environmental" claim:

- First server-only run in the same round: exit 1, 145 files passed / 1 failed, 4542 tests passed / 2 failed (4544); the two failures were 30 s timeouts in `tests/balance/progressionBots.spec.ts` (`claims tier 1 …` 34.9 s; `opens stores only inside its store cap …` 41.0 s). Host load average was 13.92 on 4 vCPUs at start and 17.50 at end (`uptime`), from unrelated sessions on this shared host.
- Immediately after, the whole `progressionBots.spec.ts` file passed standalone: 12/12, 81.58 s at load 16.81 (`bun run test:unit -- --run --project server tests/balance/progressionBots.spec.ts`, exit 0).
- The green retry above started at load 10.69 (load rose to 23.41 by the end) and passed all 4544 tests. The earlier both-project invocation (`bun run test:unit -- --run`) failed on the missing client browser plus the same progressionBots timeouts (144 files passed / 2 failed, 4541/4544, exit 1).
- Those specs import only `$lib/game` modules and `./progressionCalibration`, no file this branch changes; no timeout or test config was tuned. The green standalone server run therefore establishes the suite result; the earlier timeouts are host-contention flakes, while the client project gap is recorded above as unresolved in this environment.

Everything else passed, including the unchanged launch scenario calibration contracts in `src/lib/scenarios/runtime.spec.ts` (part of the 4544 passing server tests), so no separate redundant scenario run was needed.

`git diff --name-only origin/main..HEAD` after this docs commit: the HPA-1091 plan and design docs under `docs/superpowers/`, this evidence doc, and the four `tests/balance/harbor*` files — no `src/**`, no assets, no binary artifacts, no fixture or scenario repins.

No player-facing browser, screenshot, backend or native-platform acceptance applies: this is a headless diagnostic with no player-facing UI or runtime change, and a valid GO completes this diagnostic, not wider acceptance. The only browser involved is the repository's client unit project, whose unverified status is recorded above as a retained environment gap.
