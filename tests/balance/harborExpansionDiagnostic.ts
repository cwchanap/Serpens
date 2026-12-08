/**
 * HPA-1091 Harbor opening solvency and marginal expansion diagnostic. Four
 * pinned slots (each declared Harbor seed × a one-store arm and a two-store
 * arm) run 63 native idle days with the paid stock targets and NO upgrade;
 * both stores' staffing comes from the native policy, so expansion side
 * effects are part of the contrast. Two-store economics are reported
 * independently and never change the GO verdict.
 *
 * The module holds the pinned protocol choices, the pure verdict layer, the
 * thin native one/two runner + summary wired to the shared Harbor core, the
 * deterministic per-arm table and numeric two-minus-one deltas, and the CLI
 * entrypoint. Importing this module runs nothing and prints nothing.
 */

import { pathToFileURL } from 'node:url';
import {
	HARBOR_SEEDS,
	HARBOR_TARGET_PRODUCT_IDS,
	armValidityReasons,
	collectFixedMatrixSlots,
	exitCodeFor,
	foundingIdentityReasons,
	formatMoney,
	formatMoneyOrNull,
	formatSignedDelta,
	harborFoundingIdentity,
	openSecondHarborStore,
	runHarborDiagnosticArm,
	setupSingleHarborStore,
	slotKey,
	solvencyFailures,
	summarizeHarborDiagnosticArm,
	type BaseArmEvidence,
	type HarborDiagnosticArmResult,
	type HarborDiagnosticCompleteArm,
	type SetupReceipt,
	type SolvencyCriterionEvidence
} from './harborSelfFunding';

/** Fixed arm order inside each seed: the one-store arm, then the two-store arm. */
export const EXPANSION_ARMS = ['one', 'two'] as const;
export type ExpansionArm = (typeof EXPANSION_ARMS)[number];

/** Expected store count per arm: the founding store only, or founding plus the cash-only second store. */
export const EXPANSION_ARM_STORE_COUNTS: Record<ExpansionArm, 1 | 2> = {
	one: 1,
	two: 2
};

/** Both arms run the whole window with no upgrade or later discretionary action. */
export const EXPANSION_UPGRADE_DAY = null;

export interface ExpansionSlot {
	seed: number;
	arm: ExpansionArm;
}

/** The four pinned slots in protocol order, reusing the Harbor seed constants. */
export const EXPANSION_SLOTS: readonly ExpansionSlot[] = HARBOR_SEEDS.flatMap((seed) =>
	EXPANSION_ARMS.map((arm) => ({ seed, arm }))
);

/** Reason prefix per arm. */
const ARM_ROLES: Record<ExpansionArm, string> = {
	one: 'one-store',
	two: 'two-store'
};

/** Criteria inputs for `evaluateExpansionArmSolvent`: shared criteria 1–2 plus month-two income/OCF. */
export type ExpansionSolvencyEvidence = SolvencyCriterionEvidence &
	Pick<BaseArmEvidence, 'operatingIncomeDays31To60' | 'operatingCashFlowDays31To60'>;

/**
 * Narrow structural pick of BaseArmEvidence for the pure verdict: arm validity
 * plus solvency inputs only — no game state, receipts or display-only fields.
 */
export type ExpansionArmEvidence = ExpansionSolvencyEvidence &
	Pick<
		BaseArmEvidence,
		| 'reportsComplete'
		| 'newPrincipalBorrowed'
		| 'refinancedPrincipal'
		| 'unexpectedSkus'
		| 'productCatalogUnchanged'
		| 'unexpectedFreeReceipts'
		| 'invalidReasons'
		| 'upgrade'
	>;

/**
 * Paid-stock evidence coverage (criterion 1 evidence): exactly one row per
 * ACTUAL expected setup store id × pinned SKU for the arm's declared store
 * count. The expected ids come from the setup receipt, never from the report
 * rows themselves. Missing, duplicate, extra or wrong-store rows are INVALID
 * evidence — never a silent skip or an economic NO-GO.
 */
function paidStockCoverageReasons(
	evidence: Pick<ExpansionSolvencyEvidence, 'paidStockSalesBounds'>,
	expectedStoreIds: readonly string[],
	expectedStoreCount: number,
	role: string
): string[] {
	const reasons: string[] = [];
	const storeIds = [...new Set(expectedStoreIds)];
	if (storeIds.length !== expectedStoreCount) {
		reasons.push(
			`${role} arm declares ${storeIds.length} distinct store id(s), expected ${expectedStoreCount}`
		);
	}
	const bounds = evidence.paidStockSalesBounds;
	for (const storeId of storeIds) {
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const rows = bounds.filter(
				(bound) => bound.storeId === storeId && bound.productId === productId
			);
			if (rows.length === 0) {
				reasons.push(
					`${role} arm is missing paid-stock evidence for store ${storeId} ${productId}`
				);
			} else if (rows.length > 1) {
				reasons.push(
					`${role} arm has ${rows.length} paid-stock evidence rows for store ${storeId} ${productId}, expected exactly 1`
				);
			}
		}
	}
	for (const bound of bounds) {
		const expectedPair =
			storeIds.includes(bound.storeId) &&
			(HARBOR_TARGET_PRODUCT_IDS as readonly string[]).includes(bound.productId);
		if (!expectedPair) {
			reasons.push(
				`${role} arm has paid-stock evidence outside the expected stores/SKUs: ${bound.storeId} ${bound.productId}`
			);
		}
	}
	return reasons;
}

/**
 * Pure per-arm solvency for an HPA-1091 arm: shared criteria 1–2 plus
 * strictly positive days 31–60 cumulative operating income AND operating cash
 * flow (criterion 3). Returns the failure reasons in order; empty = SOLVENT.
 * Evidence validity (including paid-stock coverage against the expected setup
 * stores) is judged separately, before any economics.
 */
export function evaluateExpansionArmSolvent(evidence: ExpansionSolvencyEvidence): string[] {
	const failures = solvencyFailures(evidence);
	if (!(evidence.operatingIncomeDays31To60 > 0)) {
		failures.push(
			`criterion 3: days 31-60 operating income ${formatMoney(evidence.operatingIncomeDays31To60)} is not positive`
		);
	}
	if (!(evidence.operatingCashFlowDays31To60 > 0)) {
		failures.push(
			`criterion 3: days 31-60 operating cash flow ${formatMoney(evidence.operatingCashFlowDays31To60)} is not positive`
		);
	}
	return failures;
}

/** One slot as the runner/summarizer hands it to the pure verdict. */
export type ExpansionArmSummary =
	| {
			seed: number;
			arm: ExpansionArm;
			status: 'complete';
			/**
			 * Actual setup store ids the arm must cover: the founding store for
			 * `one`, the founding store plus the cash-only second Harbor store for
			 * `two`. Taken from the setup receipt, never derived from report rows.
			 */
			expectedStoreIds: readonly string[];
			evidence: ExpansionArmEvidence;
	  }
	| { seed: number; arm: ExpansionArm; status: 'invalid'; reason: string };

export interface ExpansionArmJudgment {
	seed: number;
	arm: ExpansionArm;
	/** True only for a valid arm whose evidence meets all three criteria. */
	solvent: boolean;
	/** Economic failures of a valid arm; empty when solvent. */
	failures: string[];
	invalidReasons: string[];
}

export type ExpansionVerdict = 'GO' | 'NO-GO' | 'INVALID';

export interface ExpansionJudgment {
	verdict: ExpansionVerdict;
	/** One entry per complete slot arm in fixed matrix order; accounting-invalid slots have none. */
	arms: ExpansionArmJudgment[];
	invalid: { seed: number; arm: ExpansionArm; reason: string }[];
}

/**
 * Pure fixed-matrix verdict: INVALID when the four pinned slots are not
 * exactly one complete arm each, any arm's reports/receipts evidence is
 * invalid (incomplete reports, new credit/refinance, unexpected SKUs, catalog
 * change, free receipts, any upgrade receipt), or its paid-stock evidence does
 * not cover exactly the actual expected setup stores × pinned SKUs (missing,
 * duplicate or wrong-store rows). Validity precedes economics. Otherwise GO
 * iff BOTH one-store arms are solvent, else NO-GO. Two-store solvency is
 * reported in `arms` but never changes the verdict. INVALID takes precedence
 * over an economic NO-GO.
 */
export function judgeExpansionFromSummaries(
	summaries: readonly ExpansionArmSummary[]
): ExpansionJudgment {
	const { complete, invalid } = collectFixedMatrixSlots<ExpansionArm, ExpansionArmSummary>(
		summaries,
		HARBOR_SEEDS,
		EXPANSION_ARMS
	);
	const arms: ExpansionArmJudgment[] = [];
	for (const seed of HARBOR_SEEDS) {
		for (const arm of EXPANSION_ARMS) {
			const summary = complete.get(slotKey(seed, arm));
			if (!summary) continue;
			const role = ARM_ROLES[arm];
			// Runtime presence guards: only a forged summary can lack these.
			const evidence = summary.evidence as ExpansionArmEvidence | undefined;
			if (!evidence) {
				const reason = `${role} arm carried no solvency evidence`;
				invalid.push({ seed, arm, reason });
				arms.push({ seed, arm, solvent: false, failures: [], invalidReasons: [reason] });
				continue;
			}
			const expectedStoreIds = (summary.expectedStoreIds ?? []) as readonly string[];
			const invalidReasons = [
				...armValidityReasons(evidence, {
					role,
					upgradeDay: EXPANSION_UPGRADE_DAY,
					freeReceiptsInvalid: true,
					catalogComparable: true
				}),
				...paidStockCoverageReasons(
					evidence,
					expectedStoreIds,
					EXPANSION_ARM_STORE_COUNTS[arm],
					role
				)
			];
			if (invalidReasons.length > 0) {
				for (const reason of invalidReasons) invalid.push({ seed, arm, reason });
				arms.push({ seed, arm, solvent: false, failures: [], invalidReasons });
				continue;
			}
			const failures = evaluateExpansionArmSolvent(evidence);
			arms.push({ seed, arm, solvent: failures.length === 0, failures, invalidReasons: [] });
		}
	}
	const oneStoreSolvent = arms
		.filter((entry) => entry.arm === 'one')
		.every((entry) => entry.solvent);
	const verdict: ExpansionVerdict =
		invalid.length > 0 ? 'INVALID' : oneStoreSolvent ? 'GO' : 'NO-GO';
	return { verdict, arms, invalid };
}

/**
 * Native runner for one pinned slot: both arms share the same seeded founding
 * recipe through `runBot`/`createFoundingGame`; `one` runs the founding-store
 * staffing playbook, `two` opens the cash-only best legal Harbor candidate on
 * day 1. Both apply the paid targets and run 63 native idle closes with no
 * upgrade. The shared core guards the declared store count and the target
 * readback before the first tick; a native failure is an invalid arm, never a
 * fallback.
 */
export function runExpansionArm(
	seed: number,
	arm: ExpansionArm
): HarborDiagnosticArmResult<ExpansionArm> {
	return runHarborDiagnosticArm<ExpansionArm>({
		seed,
		arm,
		setup: arm === 'one' ? setupSingleHarborStore : openSecondHarborStore,
		expectedStoreCount: EXPANSION_ARM_STORE_COUNTS[arm],
		applyTargets: true,
		validateTargetReadback: true,
		upgradeDay: EXPANSION_UPGRADE_DAY
	});
}

/** The four pinned slots in protocol order. */
export function runExpansionMatrix(): HarborDiagnosticArmResult<ExpansionArm>[] {
	return EXPANSION_SLOTS.map((slot) => runExpansionArm(slot.seed, slot.arm));
}

/** One pinned arm summarized for the pure verdict, plus its display-only setup debit. */
export interface ExpansionArmRunComplete extends Extract<
	ExpansionArmSummary,
	{ status: 'complete' }
> {
	/** Full shared-core evidence; the pure verdict reads only its narrow pick. */
	evidence: BaseArmEvidence;
	/** Actual setup cash debit from the setup receipt; deltas read it, no report re-summing. */
	setupDebit: number;
}

export type ExpansionArmRunResult =
	| ExpansionArmRunComplete
	| Extract<ExpansionArmSummary, { status: 'invalid' }>;

/**
 * Thin summary over the shared core: the single report traversal supplies all
 * evidence fields (including the month-two/full-run cash flows), the declared
 * count selects the no-upgrade mode, and the expected store ids come from the
 * ACTUAL setup receipt so the pure coverage gate validates real identities.
 */
export function summarizeExpansionArm(
	result: HarborDiagnosticCompleteArm<ExpansionArm>
): ExpansionArmRunComplete {
	// Runtime presence guard, mirroring the shared summarizer: only a forged
	// complete arm can lack its receipt, and that is recorded invalid there.
	const setup = result.setup as SetupReceipt | undefined;
	return {
		status: 'complete',
		seed: result.seed,
		arm: result.arm,
		expectedStoreIds: setup?.stores.map((store) => store.id) ?? [],
		setupDebit: setup?.debit ?? 0,
		evidence: summarizeHarborDiagnosticArm(result, {
			expectedStoreCount: EXPANSION_ARM_STORE_COUNTS[result.arm],
			expectUpgrade: EXPANSION_UPGRADE_DAY !== null,
			expectTargets: true
		})
	};
}

function nonEmptyReason(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

function fallbackInvalidReason(seed: number, arm: ExpansionArm): string {
	return `invalid matrix slot: seed ${seed} arm ${arm}`;
}

function invalidRunReason(
	judged: ExpansionJudgment,
	run: ExpansionArmRunResult | undefined,
	seed: number,
	arm: ExpansionArm
): string {
	const runReason = run?.status === 'invalid' ? (run.reason as unknown) : undefined;
	if (nonEmptyReason(runReason)) return runReason;
	const judgedReason = judged.invalid.find(
		(entry) => entry.seed === seed && entry.arm === arm
	)?.reason;
	if (nonEmptyReason(judgedReason)) return judgedReason;
	return run?.status === 'invalid' ? fallbackInvalidReason(seed, arm) : 'unjudged arm';
}

/** Summarize the fixed matrix in run order; invalid arms pass their own reason through. */
export function summarizeExpansionMatrix(
	results: readonly HarborDiagnosticArmResult<ExpansionArm>[]
): ExpansionArmRunResult[] {
	// Both arms must preserve the same seeded founding face (cash, tile,
	// founding loan); a mismatch means the pair's setup was not shared, so
	// both arms are invalid and the pair's deltas are suppressed.
	const foundingReasons = new Map<string, string>();
	for (const seed of HARBOR_SEEDS) {
		const one = results.find((result) => result.seed === seed && result.arm === 'one');
		const two = results.find((result) => result.seed === seed && result.arm === 'two');
		if (one?.status !== 'complete' || two?.status !== 'complete') continue;
		// Runtime presence guard, mirroring the arm summarizer: only a
		// forged complete arm can lack its receipt, and that is recorded
		// invalid there — never dereference into a throw here.
		if (!one.setup || !two.setup) continue;
		const reasons = foundingIdentityReasons(
			harborFoundingIdentity(one.setup),
			harborFoundingIdentity(two.setup)
		);
		if (reasons.length > 0) {
			// The comparison cannot prove which side was corrupted without a
			// duplicate founding preflight, so the pair-level mismatch invalidates both.
			const reason = `founding identity does not match between the one-store and two-store arms: ${reasons.join('; ')}`;
			foundingReasons.set(slotKey(seed, 'one'), reason);
			foundingReasons.set(slotKey(seed, 'two'), reason);
		}
	}
	return results.map((result) => {
		if (result.status !== 'complete') {
			const reason = (result as { reason?: unknown }).reason;
			return {
				status: 'invalid',
				seed: result.seed,
				arm: result.arm,
				reason: nonEmptyReason(reason) ? reason : fallbackInvalidReason(result.seed, result.arm)
			};
		}
		const foundingReason = foundingReasons.get(slotKey(result.seed, result.arm));
		if (foundingReason) {
			return { status: 'invalid', seed: result.seed, arm: result.arm, reason: foundingReason };
		}
		return summarizeExpansionArm(result);
	});
}

const EXPANSION_TABLE_HEADER = [
	'seed',
	'arm',
	'arm verdict',
	'setup debit',
	'cash 7',
	'cash 30',
	'cash 60',
	'cash 63',
	'min cash',
	'paid-stock bounds (store×sku: lower bound)',
	'payroll 30',
	'payroll 60',
	'payroll expected',
	'missed (Δ since setup)',
	'on-time/scheduled (lifetime)',
	'terminal arrears',
	'new borrow/refi',
	'op income 31-60',
	'op cash flow 31-60',
	'total OCF',
	'total financing',
	'debt-adj cash 63',
	'reason'
] as const;

function findRun(
	runs: readonly ExpansionArmRunResult[],
	seed: number,
	arm: ExpansionArm
): ExpansionArmRunResult | undefined {
	return runs.find((run) => run.seed === seed && run.arm === arm);
}

/** Serialize one Markdown table cell without letting its text split columns or rows. */
function markdownTableCell(value: string): string {
	return value
		.replaceAll('\\', '\\\\')
		.replaceAll('|', '\\|')
		.replace(/\r\n?|\n/g, '<br>');
}

function expansionInvalidRow(cells: string[], reason: string): string[] {
	return [
		...cells,
		...Array<string>(EXPANSION_TABLE_HEADER.length - cells.length - 1).fill('—'),
		reason
	];
}

/**
 * Deterministic Markdown evidence table: one row per pinned slot in protocol
 * order, every displayed value read from the shared summary (no report
 * re-summing). A valid non-solvent arm shows its failure reasons; an invalid
 * arm shows its own INVALID reasons. Two-store rows are reported separately
 * and never carry the matrix verdict.
 */
export function formatExpansionDiagnosticTable(
	judged: ExpansionJudgment,
	runs: readonly ExpansionArmRunResult[]
): string {
	const header = [...EXPANSION_TABLE_HEADER];
	const rows: string[][] = [header, header.map(() => '---')];
	for (const { seed, arm } of EXPANSION_SLOTS) {
		const run = findRun(runs, seed, arm);
		const judgedArm = judged.arms.find((entry) => entry.seed === seed && entry.arm === arm);
		if (!run || run.status !== 'complete' || !judgedArm) {
			rows.push(
				expansionInvalidRow(
					[String(seed), arm, 'INVALID'],
					invalidRunReason(judged, run, seed, arm)
				)
			);
			continue;
		}
		const evidence = run.evidence as BaseArmEvidence | undefined;
		if (!evidence) {
			rows.push(
				expansionInvalidRow(
					[String(seed), arm, 'INVALID'],
					invalidRunReason(judged, run, seed, arm)
				)
			);
			continue;
		}
		rows.push([
			String(seed),
			arm,
			judgedArm.invalidReasons.length > 0
				? 'INVALID'
				: judgedArm.solvent
					? 'SOLVENT'
					: 'non-solvent',
			formatMoney(run.setupDebit),
			formatMoneyOrNull(evidence.cashAt[7]),
			formatMoneyOrNull(evidence.cashAt[30]),
			formatMoneyOrNull(evidence.cashAt[60]),
			formatMoneyOrNull(evidence.cashAt[63]),
			formatMoney(evidence.minObservableCash),
			evidence.paidStockSalesBounds
				.map((bound) => `${bound.storeId}×${bound.productId}: ${formatMoney(bound.lowerBound)}`)
				.join('; '),
			formatMoneyOrNull(evidence.payrollAt[30]),
			formatMoneyOrNull(evidence.payrollAt[60]),
			formatMoney(evidence.expectedPayroll),
			String(evidence.missedPayments),
			`${evidence.onTimePaymentsAtEnd}/${evidence.scheduledPaymentsAtEnd}`,
			evidence.terminalArrears ? 'YES' : 'no',
			`${formatMoney(evidence.newPrincipalBorrowed)}/${formatMoney(evidence.refinancedPrincipal)}`,
			formatMoney(evidence.operatingIncomeDays31To60),
			formatMoney(evidence.operatingCashFlowDays31To60),
			formatMoney(evidence.totalOperatingCashFlow),
			formatMoney(evidence.totalFinancingCashFlow),
			formatMoneyOrNull(evidence.debtAdjustedCashAt63),
			judgedArm.invalidReasons.length > 0
				? judgedArm.invalidReasons.join('; ')
				: judgedArm.failures.join('; ')
		]);
	}
	return rows.map((row) => `| ${row.map(markdownTableCell).join(' | ')} |`).join('\n');
}

interface ExpansionNumericDeltas {
	operatingIncomeDays31To60: number;
	operatingCashFlowDays31To60: number;
	setupDebit: number;
	totalOperatingCashFlow: number;
	totalFinancingCashFlow: number;
	cashAt63: number | null;
	debtAdjustedCashAt63: number | null;
}

function expansionDeltas(
	judged: ExpansionJudgment,
	runs: readonly ExpansionArmRunResult[],
	seed: number
): { deltas: ExpansionNumericDeltas } | { unavailable: string } {
	const one = findRun(runs, seed, 'one');
	const two = findRun(runs, seed, 'two');
	const oneJudged = judged.arms.find((entry) => entry.seed === seed && entry.arm === 'one');
	const twoJudged = judged.arms.find((entry) => entry.seed === seed && entry.arm === 'two');
	const complete: Partial<Record<ExpansionArm, ExpansionArmRunComplete>> = {};
	for (const [arm, run, judgedArm] of [
		['one', one, oneJudged],
		['two', two, twoJudged]
	] as const) {
		if (!run || run.status !== 'complete') {
			return {
				unavailable: `${arm}-store arm ${run?.status === 'invalid' ? invalidRunReason(judged, run, seed, arm) : 'missing'}`
			};
		}
		if (!judgedArm || judgedArm.invalidReasons.length > 0) {
			return {
				unavailable: `${arm}-store arm INVALID${judgedArm ? `: ${judgedArm.invalidReasons.join('; ')}` : ''}`
			};
		}
		complete[arm] = run;
	}
	// Both arms are complete and valid above.
	const oneRun = complete.one!;
	const twoRun = complete.two!;
	const oneEvidence = oneRun.evidence;
	const twoEvidence = twoRun.evidence;
	const oneCash = oneEvidence.cashAt[63];
	const twoCash = twoEvidence.cashAt[63];
	const oneDebt = oneEvidence.debtAdjustedCashAt63;
	const twoDebt = twoEvidence.debtAdjustedCashAt63;
	return {
		deltas: {
			operatingIncomeDays31To60:
				twoEvidence.operatingIncomeDays31To60 - oneEvidence.operatingIncomeDays31To60,
			operatingCashFlowDays31To60:
				twoEvidence.operatingCashFlowDays31To60 - oneEvidence.operatingCashFlowDays31To60,
			setupDebit: twoRun.setupDebit - oneRun.setupDebit,
			totalOperatingCashFlow:
				twoEvidence.totalOperatingCashFlow - oneEvidence.totalOperatingCashFlow,
			totalFinancingCashFlow:
				twoEvidence.totalFinancingCashFlow - oneEvidence.totalFinancingCashFlow,
			cashAt63: oneCash === null || twoCash === null ? null : twoCash - oneCash,
			debtAdjustedCashAt63: oneDebt === null || twoDebt === null ? null : twoDebt - oneDebt
		}
	};
}

/**
 * Per-seed numeric two-minus-one differences from the shared summary fields
 * only (no report slicing). The final line shows the cash composition
 * `cash 63 Δ = −setup debit Δ + total OCF Δ + financing Δ` for interpretation;
 * it is not a verdict or gate, and no payback label is claimed.
 */
export function formatExpansionDiagnosticDeltas(
	judged: ExpansionJudgment,
	runs: readonly ExpansionArmRunResult[]
): string {
	const lines: string[] = [];
	for (const seed of HARBOR_SEEDS) {
		lines.push(`expansion deltas seed ${seed} (two − one)`);
		const result = expansionDeltas(judged, runs, seed);
		if ('unavailable' in result) {
			lines.push(`  unavailable: ${result.unavailable}`);
			continue;
		}
		const deltas = result.deltas;
		lines.push(
			`  operating income days 31-60: ${formatSignedDelta(deltas.operatingIncomeDays31To60)}`
		);
		lines.push(
			`  operating cash flow days 31-60: ${formatSignedDelta(deltas.operatingCashFlowDays31To60)}`
		);
		lines.push(`  actual setup debit: ${formatSignedDelta(deltas.setupDebit)}`);
		lines.push(`  total operating cash flow: ${formatSignedDelta(deltas.totalOperatingCashFlow)}`);
		lines.push(`  total financing cash flow: ${formatSignedDelta(deltas.totalFinancingCashFlow)}`);
		lines.push(`  cash 63: ${deltas.cashAt63 === null ? '—' : formatSignedDelta(deltas.cashAt63)}`);
		lines.push(
			`  debt-adjusted cash 63: ${deltas.debtAdjustedCashAt63 === null ? '—' : formatSignedDelta(deltas.debtAdjustedCashAt63)}`
		);
		if (deltas.cashAt63 !== null) {
			lines.push(
				`  cash 63 = −setup debit Δ + total OCF Δ + financing Δ: (${formatSignedDelta(-deltas.setupDebit)}) + (${formatSignedDelta(deltas.totalOperatingCashFlow)}) + (${formatSignedDelta(deltas.totalFinancingCashFlow)}) = (${formatSignedDelta(deltas.cashAt63)})`
			);
		}
	}
	return lines.join('\n');
}

/**
 * CLI entrypoint: judge the pinned runs, print the verdict line, the
 * deterministic per-arm table and the per-seed numeric deltas. Exit code via
 * `exitCodeFor`; INVALID reasons go to stderr. The runs parameter is the spec
 * seam (synthetic tests pass summaries directly); direct CLI execution runs
 * and summarizes the real fixed matrix.
 */
export function main(
	runs: readonly ExpansionArmRunResult[] = summarizeExpansionMatrix(runExpansionMatrix())
): number {
	const judged = judgeExpansionFromSummaries(runs);
	console.log(`verdict: ${judged.verdict}`);
	console.log(formatExpansionDiagnosticTable(judged, runs));
	console.log(formatExpansionDiagnosticDeltas(judged, runs));
	if (judged.verdict === 'INVALID') {
		for (const entry of judged.invalid) {
			console.error(
				`harbor-expansion INVALID: seed ${entry.seed} arm ${entry.arm}: ${entry.reason}`
			);
		}
	}
	return exitCodeFor(judged.verdict);
}

if (import.meta.url === (process.argv[1] ? pathToFileURL(process.argv[1]).href : '')) {
	process.exit(main());
}
