/**
 * HPA-1091 Harbor opening solvency and marginal expansion diagnostic — pure
 * fixed decision rule. Four pinned slots (each declared Harbor seed × a
 * one-store arm and a two-store arm) run 63 native idle days with the paid
 * stock targets and NO upgrade; both stores' staffing comes from the native
 * policy, so expansion side effects are part of the contrast. Two-store
 * economics are reported independently and never change the GO verdict.
 *
 * This module holds only the pinned protocol choices and the pure verdict
 * layer. The native one/two runner and report wrapper come later and feed
 * `judgeExpansionFromSummaries`; importing this module runs nothing and
 * prints nothing.
 */

import {
	HARBOR_SEEDS,
	HARBOR_TARGET_PRODUCT_IDS,
	armValidityReasons,
	collectFixedMatrixSlots,
	formatMoney,
	slotKey,
	solvencyFailures,
	type BaseArmEvidence,
	type SolvencyCriterionEvidence
} from './harborSelfFunding';

/** Fixed arm order inside each seed: the one-store arm, then the two-store arm. */
export const EXPANSION_ARMS = ['one', 'two'] as const;
export type ExpansionArm = (typeof EXPANSION_ARMS)[number];

/** Expected store count per arm: the founding store only, or founding plus the cash-only second store. */
export const EXPANSION_ARM_STORE_COUNTS: Record<ExpansionArm, number> = {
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
 * Criterion 1 coverage: exactly one paid-stock evidence row per expected
 * store × pinned SKU for the arm's declared store count. Missing or duplicate
 * pairs are failures — an empty or partial bound list must never read as
 * solvent because `solvencyFailures` only inspects the bounds it receives.
 */
function paidStockCoverageFailures(
	evidence: Pick<ExpansionSolvencyEvidence, 'paidStockSalesBounds'>,
	expectedStoreCount: number
): string[] {
	const failures: string[] = [];
	const storeIds = [...new Set(evidence.paidStockSalesBounds.map((bound) => bound.storeId))];
	if (storeIds.length !== expectedStoreCount) {
		failures.push(
			`paid-stock evidence covers ${storeIds.length} store(s), expected ${expectedStoreCount}`
		);
	}
	for (const storeId of storeIds) {
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const rows = evidence.paidStockSalesBounds.filter(
				(bound) => bound.storeId === storeId && bound.productId === productId
			);
			if (rows.length === 0) {
				failures.push(`store ${storeId} ${productId} is missing paid-stock evidence`);
			} else if (rows.length > 1) {
				failures.push(
					`store ${storeId} ${productId} has ${rows.length} paid-stock evidence rows, expected exactly 1`
				);
			}
		}
	}
	return failures;
}

/**
 * Pure per-arm solvency for an HPA-1091 arm: shared criteria 1–2 plus
 * strictly positive days 31–60 cumulative operating income AND operating cash
 * flow (criterion 3). Criterion 1 first validates that the evidence covers
 * every expected store × pinned SKU for the declared store count. Returns the
 * failure reasons in order; empty = SOLVENT. Evidence validity is judged
 * separately, before any economics.
 */
export function evaluateExpansionArmSolvent(
	evidence: ExpansionSolvencyEvidence,
	expectedStoreCount: number
): string[] {
	const failures = paidStockCoverageFailures(evidence, expectedStoreCount);
	failures.push(...solvencyFailures(evidence));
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
	| { seed: number; arm: ExpansionArm; status: 'complete'; evidence: ExpansionArmEvidence }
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
 * exactly one complete arm each or any arm's evidence is invalid (incomplete
 * reports, new credit/refinance, unexpected SKUs, catalog change, free
 * receipts, any upgrade receipt); otherwise GO iff BOTH one-store arms are
 * solvent, else NO-GO. Two-store solvency is reported in `arms` but never
 * changes the verdict. INVALID takes precedence over an economic NO-GO.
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
			// Runtime presence guard: only a forged summary can lack evidence.
			const evidence = summary.evidence as ExpansionArmEvidence | undefined;
			if (!evidence) {
				const reason = `${ARM_ROLES[arm]} arm carried no solvency evidence`;
				invalid.push({ seed, arm, reason });
				arms.push({ seed, arm, solvent: false, failures: [], invalidReasons: [reason] });
				continue;
			}
			const invalidReasons = armValidityReasons(evidence, {
				role: ARM_ROLES[arm],
				upgradeDay: EXPANSION_UPGRADE_DAY,
				freeReceiptsInvalid: true,
				catalogComparable: true
			});
			if (invalidReasons.length > 0) {
				for (const reason of invalidReasons) invalid.push({ seed, arm, reason });
				arms.push({ seed, arm, solvent: false, failures: [], invalidReasons });
				continue;
			}
			const failures = evaluateExpansionArmSolvent(evidence, EXPANSION_ARM_STORE_COUNTS[arm]);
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
