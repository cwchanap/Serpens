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
