/**
 * HPA-1091 expansion diagnostic pins: synthetic cases exercise the decision
 * rule and output formatting without native ticks; the memoized live cases run
 * the fixed matrix once and compare its same-source prefix. Historical
 * detailed predicate tests stay in harborSelfFunding.spec.ts.
 */
import { describe, expect, it, vi } from 'vitest';
import {
	EXPANSION_ARM_STORE_COUNTS,
	EXPANSION_ARMS,
	EXPANSION_SLOTS,
	EXPANSION_UPGRADE_DAY,
	evaluateExpansionArmSolvent,
	formatExpansionDiagnosticDeltas,
	formatExpansionDiagnosticTable,
	judgeExpansionFromSummaries,
	main,
	runExpansionMatrix,
	summarizeExpansionMatrix,
	type ExpansionArm,
	type ExpansionArmEvidence,
	type ExpansionArmRunComplete,
	type ExpansionArmRunResult,
	type ExpansionArmSummary
} from './harborExpansionDiagnostic';
import {
	HARBOR_RUN_DAYS,
	HARBOR_SEEDS,
	HARBOR_TARGET_PRODUCT_IDS,
	exitCodeFor,
	formatMoney,
	foundingIdentityReasons,
	harborFoundingIdentity,
	harborTargetFor,
	runHarborSelfFundingArm,
	type ArmResult,
	type BaseArmEvidence,
	type HarborDiagnosticArmResult,
	type HarborPaidStockSalesBound,
	type UpgradeReceipt
} from './harborSelfFunding';

const [FIRST_SEED, SECOND_SEED] = HARBOR_SEEDS;

/** One synthetic paid-provenance bound for the pinned SKU order. */
function paidBound(
	storeId: string,
	productId: 'bottled-water' | 'snacks'
): HarborPaidStockSalesBound {
	return {
		storeId,
		productId,
		paidImportUnits: 40,
		paidImportSpend: 400,
		openingFreeUnits: 180,
		otherFreeUnits: 0,
		cumulativeSold: 220,
		lowerBound: 40
	};
}

/** The pinned bounds for an arm's declared store count: every store × both SKUs. */
function paidBounds(storeCount: number): HarborPaidStockSalesBound[] {
	return Array.from({ length: storeCount }, (_, index) =>
		(['bottled-water', 'snacks'] as const).map((productId) =>
			paidBound(`store-${index + 1}`, productId)
		)
	).flat();
}

/** A solvent arm's narrow evidence; overrides isolate one predicate at a time. */
function armEvidence(
	arm: ExpansionArm,
	overrides: Partial<ExpansionArmEvidence> = {}
): ExpansionArmEvidence {
	return {
		reportsComplete: true,
		newPrincipalBorrowed: 0,
		refinancedPrincipal: 0,
		unexpectedSkus: [],
		productCatalogUnchanged: true,
		unexpectedFreeReceipts: 0,
		invalidReasons: [],
		paidStockSalesBounds: paidBounds(EXPANSION_ARM_STORE_COUNTS[arm]),
		payrollAt: { 30: 1_000, 60: 1_000 },
		expectedPayroll: 1_000,
		minObservableCash: 5_000,
		missedPayments: 0,
		terminalArrears: false,
		operatingIncomeDays31To60: 750,
		operatingCashFlowDays31To60: 750,
		...overrides
	};
}

/** Deterministic setup store ids for the synthetic matrix: founding store, plus a second store for `two`. */
function expectedStoreIdsFor(arm: ExpansionArm): string[] {
	return Array.from(
		{ length: EXPANSION_ARM_STORE_COUNTS[arm] },
		(_, index) => `store-${index + 1}`
	);
}

function completeSummary(
	seed: number,
	arm: ExpansionArm,
	overrides: Partial<ExpansionArmEvidence> = {}
): ExpansionArmSummary {
	return {
		seed,
		arm,
		status: 'complete',
		expectedStoreIds: expectedStoreIdsFor(arm),
		evidence: armEvidence(arm, overrides)
	};
}

function allSolventSummaries(): ExpansionArmSummary[] {
	return EXPANSION_SLOTS.map((slot) => completeSummary(slot.seed, slot.arm));
}

/** All four summaries, with overrides applied to exactly one slot. */
function summariesWith(
	seed: number,
	arm: ExpansionArm,
	overrides: Partial<ExpansionArmEvidence>
): ExpansionArmSummary[] {
	return EXPANSION_SLOTS.map((slot) =>
		completeSummary(slot.seed, slot.arm, slot.seed === seed && slot.arm === arm ? overrides : {})
	);
}

/** Full shared-core evidence for output-format tests; only displayed fields vary. */
function baseArmEvidence(overrides: Partial<BaseArmEvidence> = {}): BaseArmEvidence {
	return {
		reportsComplete: true,
		cashAt: { 7: 10_000, 30: 9_000, 60: 8_000, 62: 7_000, 63: 6_000 },
		minObservableCash: 5_000,
		payrollAt: { 30: 1_000, 60: 1_000 },
		expectedPayroll: 1_000,
		missedPayments: 0,
		scheduledPayments: 6,
		onTimePayments: 6,
		scheduledPaymentsAtEnd: 8,
		onTimePaymentsAtEnd: 8,
		terminalArrears: false,
		newPrincipalBorrowed: 0,
		refinancedPrincipal: 0,
		operatingIncomeDays31To60: 750,
		operatingCashFlowDays31To60: 750,
		totalOperatingCashFlow: 1_500,
		totalFinancingCashFlow: -600,
		totalImportSpend: 4_000,
		firstPaidOrder: null,
		paidStockSalesBounds: paidBounds(1),
		productCatalogUnchanged: true,
		unexpectedFreeReceipts: 0,
		unexpectedSkus: [],
		invalidReasons: [],
		debtAdjustedCashAt63: 5_000,
		...overrides
	};
}

/** One complete synthetic run with the arm's declared paid-stock coverage. */
function completeRun(
	seed: number,
	arm: ExpansionArm,
	setupDebit: number,
	evidence: Partial<BaseArmEvidence> = {}
): ExpansionArmRunComplete {
	return {
		status: 'complete',
		seed,
		arm,
		expectedStoreIds: expectedStoreIdsFor(arm),
		setupDebit,
		evidence: baseArmEvidence({
			paidStockSalesBounds: paidBounds(EXPANSION_ARM_STORE_COUNTS[arm]),
			...evidence
		})
	};
}

/**
 * Four valid runs with pre-computed two-minus-one differences; income and
 * operating-cash-flow deltas differ so a field swap cannot pass. The cash-flow
 * fields compose exactly (cash 63 Δ = −setup debit Δ + total OCF Δ + financing Δ).
 */
function deltaFixtureRuns(): ExpansionArmRunResult[] {
	return [
		completeRun(FIRST_SEED, 'one', 0, {
			operatingIncomeDays31To60: 750,
			operatingCashFlowDays31To60: 800,
			totalOperatingCashFlow: 1_500,
			totalFinancingCashFlow: -600,
			cashAt: { 7: 10_000, 30: 9_000, 60: 8_000, 62: 7_000, 63: 6_000 },
			debtAdjustedCashAt63: 5_000
		}),
		completeRun(FIRST_SEED, 'two', 22_000, {
			operatingIncomeDays31To60: 1_250,
			operatingCashFlowDays31To60: 1_450,
			totalOperatingCashFlow: 3_000,
			totalFinancingCashFlow: -800,
			cashAt: { 7: 10_000, 30: 9_000, 60: 8_000, 62: 7_000, 63: -14_700 },
			debtAdjustedCashAt63: -16_000
		}),
		completeRun(SECOND_SEED, 'one', 0, {
			operatingIncomeDays31To60: 100,
			operatingCashFlowDays31To60: 200,
			totalOperatingCashFlow: 1_000,
			totalFinancingCashFlow: -600,
			cashAt: { 7: 10_000, 30: 9_000, 60: 8_000, 62: 7_000, 63: 5_000 },
			debtAdjustedCashAt63: 4_900
		}),
		completeRun(SECOND_SEED, 'two', 20_000, {
			operatingIncomeDays31To60: -150,
			operatingCashFlowDays31To60: -80,
			totalOperatingCashFlow: 500,
			totalFinancingCashFlow: 0,
			cashAt: { 7: 10_000, 30: 9_000, 60: 8_000, 62: 7_000, 63: -14_900 },
			debtAdjustedCashAt63: 3_000
		})
	];
}

const UPGRADE_RECEIPT: UpgradeReceipt = {
	day: 62,
	storeId: 'store-1',
	ok: true,
	changed: true,
	levelBefore: 1,
	levelAfter: 2,
	cashBefore: 5_000,
	cashAfter: -3_000,
	grantedUnits: 0,
	grantedUnitsByProduct: []
};

describe('HPA-1091 expansion protocol pins', () => {
	it('pins one/two order on the reused Harbor seeds with a null upgrade schedule', () => {
		expect(EXPANSION_ARMS).toEqual(['one', 'two']);
		expect(EXPANSION_ARM_STORE_COUNTS).toEqual({ one: 1, two: 2 });
		expect(EXPANSION_UPGRADE_DAY).toBeNull();
		expect(EXPANSION_SLOTS).toEqual([
			{ seed: FIRST_SEED, arm: 'one' },
			{ seed: FIRST_SEED, arm: 'two' },
			{ seed: SECOND_SEED, arm: 'one' },
			{ seed: SECOND_SEED, arm: 'two' }
		]);
	});
});

describe('HPA-1091 per-arm solvency (shared criteria plus income/OCF)', () => {
	it('scores a fully solvent arm with no failures', () => {
		expect(evaluateExpansionArmSolvent(armEvidence('one'))).toEqual([]);
		expect(evaluateExpansionArmSolvent(armEvidence('two'))).toEqual([]);
	});

	it('requires strictly positive month-two operating income', () => {
		expect(
			evaluateExpansionArmSolvent(armEvidence('one', { operatingIncomeDays31To60: 0 }))
		).toEqual(['criterion 3: days 31-60 operating income 0 is not positive']);
		expect(
			evaluateExpansionArmSolvent(armEvidence('one', { operatingIncomeDays31To60: -250 }))
		).toEqual(['criterion 3: days 31-60 operating income -250 is not positive']);
	});

	it('requires strictly positive month-two operating cash flow', () => {
		// Positive income alone is not enough: OCF is judged independently.
		expect(
			evaluateExpansionArmSolvent(armEvidence('one', { operatingCashFlowDays31To60: 0 }))
		).toEqual(['criterion 3: days 31-60 operating cash flow 0 is not positive']);
		expect(
			evaluateExpansionArmSolvent(armEvidence('one', { operatingCashFlowDays31To60: -1 }))
		).toEqual(['criterion 3: days 31-60 operating cash flow -1 is not positive']);
	});

	it('reuses the shared criteria 1–2 predicate and reason order', () => {
		const failures = evaluateExpansionArmSolvent(
			armEvidence('one', {
				paidStockSalesBounds: [
					{ ...paidBound('store-1', 'bottled-water'), paidImportUnits: 0, lowerBound: 0 },
					paidBound('store-1', 'snacks')
				],
				payrollAt: { 30: 500, 60: null },
				minObservableCash: -10,
				missedPayments: 2,
				terminalArrears: true
			})
		);
		expect(failures).toEqual([
			'store store-1 bottled-water has no paid import receipts (paidImportUnits 0)',
			'store store-1 bottled-water paid-stock sales lower bound is 0',
			'payroll at close 30 was 500, expected full 1,000',
			'payroll at close 60 was —, expected full 1,000',
			'negative observable cash: minimum -10',
			'2 missed scheduled installment(s) since setup',
			'terminal loan arrears'
		]);
	});
});

describe('HPA-1091 paid-stock evidence coverage (validity before economics)', () => {
	it('judges a missing (store, SKU) pair INVALID before any economics', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', {
				paidStockSalesBounds: [paidBound('store-1', 'bottled-water')]
			})
		);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm is missing paid-stock evidence for store store-1 snacks'
			}
		]);
		// No economic verdict is produced for an uninterpretable arm.
		const oneStore = judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'one')!;
		expect(oneStore.solvent).toBe(false);
		expect(oneStore.failures).toEqual([]);
	});

	it('judges empty paid-stock evidence INVALID', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', { paidStockSalesBounds: [] })
		);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid.map((entry) => entry.reason)).toEqual([
			'one-store arm is missing paid-stock evidence for store store-1 bottled-water',
			'one-store arm is missing paid-stock evidence for store store-1 snacks'
		]);
	});

	it('judges a two-store arm covering only one store INVALID, never GO', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'two', { paidStockSalesBounds: paidBounds(1) })
		);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'two',
				reason: 'two-store arm is missing paid-stock evidence for store store-2 bottled-water'
			},
			{
				seed: FIRST_SEED,
				arm: 'two',
				reason: 'two-store arm is missing paid-stock evidence for store store-2 snacks'
			}
		]);
		expect(
			judged.arms.find((entry) => entry.arm === 'two' && entry.seed === FIRST_SEED)!.failures
		).toEqual([]);
	});

	it('judges a duplicated (store, SKU) row INVALID', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', {
				paidStockSalesBounds: [
					paidBound('store-1', 'bottled-water'),
					paidBound('store-1', 'bottled-water'),
					paidBound('store-1', 'snacks')
				]
			})
		);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason:
					'one-store arm has 2 paid-stock evidence rows for store store-1 bottled-water, expected exactly 1'
			}
		]);
	});

	it('judges rows for the wrong store INVALID even when the row count matches', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', {
				paidStockSalesBounds: [
					paidBound('store-9', 'bottled-water'),
					paidBound('store-9', 'snacks')
				]
			})
		);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid.map((entry) => entry.reason)).toEqual([
			'one-store arm is missing paid-stock evidence for store store-1 bottled-water',
			'one-store arm is missing paid-stock evidence for store store-1 snacks',
			'one-store arm has paid-stock evidence outside the expected stores/SKUs: store-9 bottled-water',
			'one-store arm has paid-stock evidence outside the expected stores/SKUs: store-9 snacks'
		]);
	});

	it('judges a declared store-count mismatch against the arm identity INVALID', () => {
		const summaries = summariesWith(FIRST_SEED, 'two', {});
		const twoIndex = summaries.findIndex(
			(summary) => summary.seed === FIRST_SEED && summary.arm === 'two'
		);
		summaries[twoIndex] = {
			seed: FIRST_SEED,
			arm: 'two',
			status: 'complete',
			expectedStoreIds: ['store-1'],
			evidence: armEvidence('two', { paidStockSalesBounds: paidBounds(1) })
		};
		const judged = judgeExpansionFromSummaries(summaries);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'two',
				reason: 'two-store arm declares 1 distinct store id(s), expected 2'
			}
		]);
	});
});

describe('HPA-1091 fixed-matrix verdict', () => {
	it('returns GO when both one-store arms are solvent, whatever the two-store arms do', () => {
		const judged = judgeExpansionFromSummaries([
			completeSummary(FIRST_SEED, 'one'),
			completeSummary(FIRST_SEED, 'two', {
				operatingIncomeDays31To60: 0,
				minObservableCash: -250
			}),
			completeSummary(SECOND_SEED, 'one'),
			completeSummary(SECOND_SEED, 'two', { operatingCashFlowDays31To60: -100 })
		]);

		expect(judged.verdict).toBe('GO');
		expect(judged.invalid).toEqual([]);
		expect(judged.arms.map(({ seed, arm, solvent }) => ({ seed, arm, solvent }))).toEqual([
			{ seed: FIRST_SEED, arm: 'one', solvent: true },
			{ seed: FIRST_SEED, arm: 'two', solvent: false },
			{ seed: SECOND_SEED, arm: 'one', solvent: true },
			{ seed: SECOND_SEED, arm: 'two', solvent: false }
		]);
	});

	it('returns NO-GO when a one-store arm has nonpositive month-two income', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', { operatingIncomeDays31To60: 0 })
		);

		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
		const oneStore = judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'one')!;
		expect(oneStore.solvent).toBe(false);
		expect(oneStore.failures).toEqual([
			'criterion 3: days 31-60 operating income 0 is not positive'
		]);
	});

	it('returns NO-GO on mixed seeds when one one-store arm has negative operating cash flow', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(SECOND_SEED, 'one', { operatingCashFlowDays31To60: -400 })
		);

		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
		expect(
			judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'one')!.solvent
		).toBe(true);
		expect(
			judged.arms.find((entry) => entry.seed === SECOND_SEED && entry.arm === 'one')!.failures
		).toEqual(['criterion 3: days 31-60 operating cash flow -400 is not positive']);
	});

	it('INVALID takes precedence over a NO-GO economic result in the same matrix', () => {
		const summaries = summariesWith(FIRST_SEED, 'two', { newPrincipalBorrowed: 5_000 });
		const oneStoreIndex = summaries.findIndex(
			(summary) => summary.seed === FIRST_SEED && summary.arm === 'one'
		);
		summaries[oneStoreIndex] = completeSummary(FIRST_SEED, 'one', {
			operatingIncomeDays31To60: 0
		});

		const judged = judgeExpansionFromSummaries(summaries);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'two',
				reason: 'two-store arm borrowed new principal: 5,000'
			}
		]);
		// The NO-GO economics are present in the SAME matrix; INVALID still wins.
		expect(
			judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'one')!.solvent
		).toBe(false);
	});
});

describe('HPA-1091 expansion evidence validity', () => {
	it('judges new credit INVALID on either arm', () => {
		const borrowed = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', { newPrincipalBorrowed: 1_000 })
		);
		expect(borrowed.verdict).toBe('INVALID');
		expect(borrowed.invalid).toEqual([
			{ seed: FIRST_SEED, arm: 'one', reason: 'one-store arm borrowed new principal: 1,000' }
		]);

		const refinanced = judgeExpansionFromSummaries(
			summariesWith(SECOND_SEED, 'two', { refinancedPrincipal: 2_000 })
		);
		expect(refinanced.verdict).toBe('INVALID');
		expect(refinanced.invalid).toEqual([
			{ seed: SECOND_SEED, arm: 'two', reason: 'two-store arm refinanced principal: 2,000' }
		]);
	});

	it('judges unexpected free receipts INVALID on either arm', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(SECOND_SEED, 'two', { unexpectedFreeReceipts: 12 })
		);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: SECOND_SEED,
				arm: 'two',
				reason: 'two-store arm received 12 unexpected free receipt unit(s) (warehouse or non-paid)'
			}
		]);
	});

	it('judges any upgrade receipt INVALID under the null upgrade schedule', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', { upgrade: UPGRADE_RECEIPT })
		);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm carries an unexpected upgrade receipt on day 62'
			}
		]);
	});

	it('orders common, mode-specific and summary invalid reasons historically', () => {
		const judged = judgeExpansionFromSummaries(
			summariesWith(FIRST_SEED, 'one', {
				reportsComplete: false,
				unexpectedSkus: ['ghost-store/*'],
				productCatalogUnchanged: false,
				unexpectedFreeReceipts: 3,
				invalidReasons: ['setup receipt lists 1 store(s), expected 2']
			})
		);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm reports are not the complete ordered days 1..63'
			},
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm has unexpected report SKUs outside the pinned pairs: ghost-store/*'
			},
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm store product catalog changed across the run'
			},
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm received 3 unexpected free receipt unit(s) (warehouse or non-paid)'
			},
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm: setup receipt lists 1 store(s), expected 2'
			}
		]);
	});
});

describe('HPA-1091 fixed-matrix slot accounting', () => {
	it('judges a missing slot INVALID while the present arms still judge', () => {
		const summaries = allSolventSummaries().filter(
			(summary) => !(summary.seed === SECOND_SEED && summary.arm === 'two')
		);
		const judged = judgeExpansionFromSummaries(summaries);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: SECOND_SEED,
				arm: 'two',
				reason: `missing matrix slot: no arm for seed ${SECOND_SEED} arm two`
			}
		]);
		expect(judged.arms.map((entry) => [entry.seed, entry.arm])).toEqual([
			[FIRST_SEED, 'one'],
			[FIRST_SEED, 'two'],
			[SECOND_SEED, 'one']
		]);
	});

	it('judges a duplicate slot INVALID and does not judge it economically', () => {
		const judged = judgeExpansionFromSummaries([
			...allSolventSummaries(),
			completeSummary(FIRST_SEED, 'one')
		]);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{ seed: FIRST_SEED, arm: 'one', reason: `duplicate matrix slot: seed ${FIRST_SEED} arm one` }
		]);
		expect(judged.arms.map((entry) => [entry.seed, entry.arm])).toEqual([
			[FIRST_SEED, 'two'],
			[SECOND_SEED, 'one'],
			[SECOND_SEED, 'two']
		]);
	});

	it('judges an unexpected slot INVALID and keeps its own reason', () => {
		const judged = judgeExpansionFromSummaries([
			...allSolventSummaries(),
			{ seed: 999, arm: 'one', status: 'invalid', reason: 'native setup failed' }
		]);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: 999,
				arm: 'one',
				reason: 'unknown matrix slot: seed 999 arm one — native setup failed'
			}
		]);
	});

	it('routes an invalid-status arm’s own reason into INVALID', () => {
		const summaries = allSolventSummaries();
		summaries[0] = {
			seed: FIRST_SEED,
			arm: 'one',
			status: 'invalid',
			reason: 'native target command rejected'
		};
		const judged = judgeExpansionFromSummaries(summaries);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{ seed: FIRST_SEED, arm: 'one', reason: 'native target command rejected' }
		]);
		expect(judged.arms.map((entry) => entry.arm)).toEqual(['two', 'one', 'two']);
	});

	it('judges the empty matrix INVALID with all four slots missing', () => {
		const judged = judgeExpansionFromSummaries([]);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid.map((entry) => entry.reason)).toEqual(
			EXPANSION_SLOTS.map(
				({ seed, arm }) => `missing matrix slot: no arm for seed ${seed} arm ${arm}`
			)
		);
		expect(judged.arms).toEqual([]);
	});
});

describe('HPA-1091 CLI exit mapping', () => {
	it('maps GO and NO-GO to exit 0 and INVALID to a nonzero exit', () => {
		expect(exitCodeFor('GO')).toBe(0);
		expect(exitCodeFor('NO-GO')).toBe(0);
		expect(exitCodeFor('INVALID')).toBe(1);
		expect(exitCodeFor('PASS')).toBe(0);
		// @ts-expect-error — the verdict contract is the supported literal union.
		exitCodeFor('INVAILD');
	});
});

const FIRST_SEED_DELTA_LINES = [
	`expansion deltas seed ${FIRST_SEED} (two − one)`,
	'  operating income days 31-60: +500',
	'  operating cash flow days 31-60: +650',
	'  actual setup debit: +22,000',
	'  total operating cash flow: +1,500',
	'  total financing cash flow: -200',
	'  cash 63: -20,700',
	'  debt-adjusted cash 63: -21,000',
	'  cash 63 = −setup debit Δ + total OCF Δ + financing Δ: (-22,000) + (+1,500) + (-200) = (-20,700)'
];

const SECOND_SEED_DELTA_LINES = [
	`expansion deltas seed ${SECOND_SEED} (two − one)`,
	'  operating income days 31-60: -250',
	'  operating cash flow days 31-60: -280',
	'  actual setup debit: +20,000',
	'  total operating cash flow: -500',
	'  total financing cash flow: +600',
	'  cash 63: -19,900',
	'  debt-adjusted cash 63: -1,900',
	'  cash 63 = −setup debit Δ + total OCF Δ + financing Δ: (-20,000) + (-500) + (+600) = (-19,900)'
];

/** Expected literal table header; a removed/merged column fails regardless of the renderer. */
const EXPECTED_TABLE_COLUMNS = [
	'| seed',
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
	'reason |'
];

const EXPECTED_TABLE_COLUMN_COUNT = 23;

describe('HPA-1091 output formatting and CLI (synthetic, no ticks)', () => {
	it('formats signed two-minus-one deltas from the shared summary', () => {
		const runs = deltaFixtureRuns();
		const judged = judgeExpansionFromSummaries(runs);

		expect(judged.invalid).toEqual([]);
		expect(judged.verdict).toBe('GO');
		expect(formatExpansionDiagnosticDeltas(judged, runs)).toBe(
			[...FIRST_SEED_DELTA_LINES, ...SECOND_SEED_DELTA_LINES].join('\n')
		);
	});

	it('suppresses numeric deltas and labels the table row for an invalid arm', () => {
		const runs = deltaFixtureRuns();
		runs[2] = { status: 'invalid', seed: SECOND_SEED, arm: 'one', reason: 'native setup failed' };
		const judged = judgeExpansionFromSummaries(runs);

		expect(judged.invalid).toEqual([
			{ seed: SECOND_SEED, arm: 'one', reason: 'native setup failed' }
		]);
		const deltas = formatExpansionDiagnosticDeltas(judged, runs);
		expect(deltas).toBe(
			[
				...FIRST_SEED_DELTA_LINES,
				`expansion deltas seed ${SECOND_SEED} (two − one)`,
				'  unavailable: one-store arm native setup failed'
			].join('\n')
		);
		expect(deltas).not.toContain(`expansion deltas seed ${SECOND_SEED} (two − one)\n  operating`);

		const lines = formatExpansionDiagnosticTable(judged, runs).split('\n');
		expect(lines).toHaveLength(6);
		expect(EXPECTED_TABLE_COLUMNS).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
		expect(lines[0]!.split(' | ')).toEqual(EXPECTED_TABLE_COLUMNS);
		for (const line of lines) {
			expect(line.split(' | ')).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
		}

		const solventRow = lines.find((line) => line.startsWith(`| ${FIRST_SEED} | one |`))!;
		expect(solventRow).toContain(`| SOLVENT | 0 |`);

		const invalidRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | one |`))!;
		expect(invalidRow).toContain('| INVALID |');
		expect(invalidRow.endsWith('| native setup failed |')).toBe(true);

		const nonSolventRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | two |`))!;
		expect(nonSolventRow).toContain('| non-solvent |');
		expect(nonSolventRow).toContain(
			'criterion 3: days 31-60 operating income -150 is not positive'
		);
		expect(nonSolventRow).toContain(
			'criterion 3: days 31-60 operating cash flow -80 is not positive'
		);
	});

	it('normalizes forged non-complete and empty-reason runner entries to a deterministic INVALID reason', () => {
		const fallback = `invalid matrix slot: seed ${FIRST_SEED} arm one`;
		const forgedEntries = [
			{ status: 'running', seed: FIRST_SEED, arm: 'one' },
			{ status: 'invalid', seed: FIRST_SEED, arm: 'one', reason: '' }
		] as unknown as HarborDiagnosticArmResult<ExpansionArm>[];

		for (const forged of forgedEntries) {
			expect(summarizeExpansionMatrix([forged])).toEqual([
				{ status: 'invalid', seed: FIRST_SEED, arm: 'one', reason: fallback }
			]);
		}
	});

	it('formats a reasonless invalid arm from the judged INVALID reason instead of throwing', () => {
		const runs = deltaFixtureRuns();
		runs[2] = { status: 'invalid', seed: SECOND_SEED, arm: 'one' } as ExpansionArmRunResult;
		const fallback = `invalid matrix slot: seed ${SECOND_SEED} arm one`;
		const judged = judgeExpansionFromSummaries(runs);

		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([{ seed: SECOND_SEED, arm: 'one', reason: fallback }]);

		let table = '';
		expect(() => {
			table = formatExpansionDiagnosticTable(judged, runs);
		}).not.toThrow();
		const invalidRow = table
			.split('\n')
			.find((line) => line.startsWith(`| ${SECOND_SEED} | one |`))!;
		expect(invalidRow).toContain('| INVALID |');
		expect(invalidRow.endsWith(`| ${fallback} |`)).toBe(true);
		expect(table).not.toContain('undefined');

		const deltas = formatExpansionDiagnosticDeltas(judged, runs);
		expect(deltas).toContain(
			`expansion deltas seed ${SECOND_SEED} (two − one)\n  unavailable: one-store arm ${fallback}`
		);
		expect(deltas).not.toContain('undefined');
	});

	it('renders the INVALID row when a complete run lacks evidence', () => {
		const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const runs = deltaFixtureRuns();
			runs[2] = {
				...(runs[2] as ExpansionArmRunComplete),
				evidence: undefined
			} as unknown as ExpansionArmRunResult;
			const reason = 'one-store arm carried no solvency evidence';

			expect(main(runs)).toBe(1);

			expect(logSpy.mock.calls).toHaveLength(3);
			expect(logSpy.mock.calls[0]![0]).toBe('verdict: INVALID');
			const table = String(logSpy.mock.calls[1]![0]);
			const lines = table.split('\n');
			expect(lines).toHaveLength(6);
			for (const line of lines) {
				expect(line.split(' | ')).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
			}
			const invalidRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | one |`))!;
			expect(invalidRow).toContain('| INVALID |');
			expect(invalidRow.endsWith(`| ${reason} |`)).toBe(true);
			expect(table).not.toContain('undefined');

			const deltas = String(logSpy.mock.calls[2]![0]);
			expect(deltas).toContain(
				`expansion deltas seed ${SECOND_SEED} (two − one)\n  unavailable: one-store arm INVALID: ${reason}`
			);
			expect(deltas).not.toContain('undefined');
			expect(errorSpy.mock.calls.map((call) => call[0])).toEqual([
				`harbor-expansion INVALID: seed ${SECOND_SEED} arm one: ${reason}`
			]);
		} finally {
			logSpy.mockRestore();
			errorSpy.mockRestore();
		}
	});

	it('escapes Markdown table separators, backslashes and newlines without changing stderr reasons', () => {
		const backslash = String.fromCharCode(92);
		const reason = `target rejected | stock unchanged\nsecond line ${backslash}|`;
		const runs = deltaFixtureRuns();
		runs[2] = { status: 'invalid', seed: SECOND_SEED, arm: 'one', reason };
		const judged = judgeExpansionFromSummaries(runs);

		const lines = formatExpansionDiagnosticTable(judged, runs).split('\n');
		expect(lines).toHaveLength(6);
		for (const line of lines) {
			expect(line.split(' | ')).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
		}
		const invalidRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | one |`))!;
		expect(invalidRow).toContain(
			`target rejected ${backslash}| stock unchanged<br>second line ${backslash.repeat(3)}|`
		);
		expect(invalidRow).not.toContain(reason);

		const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			expect(main(runs)).toBe(1);
			expect(errorSpy).toHaveBeenCalledWith(
				`harbor-expansion INVALID: seed ${SECOND_SEED} arm one: ${reason}`
			);
		} finally {
			logSpy.mockRestore();
			errorSpy.mockRestore();
		}
	});

	it('maps the CLI verdict to stdout lines and exit codes', () => {
		const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const runs = deltaFixtureRuns();
			const judged = judgeExpansionFromSummaries(runs);
			expect(judged.verdict).toBe('GO');
			expect(main(runs)).toBe(0);
			expect(logSpy.mock.calls.map((call) => call[0])).toEqual([
				'verdict: GO',
				formatExpansionDiagnosticTable(judged, runs),
				formatExpansionDiagnosticDeltas(judged, runs)
			]);
			expect(errorSpy).not.toHaveBeenCalled();

			logSpy.mockClear();
			errorSpy.mockClear();
			expect(main([])).toBe(1);
			expect(logSpy.mock.calls[0]![0]).toBe('verdict: INVALID');
			expect(logSpy.mock.calls).toHaveLength(3);
			expect(errorSpy.mock.calls.map((call) => call[0])).toEqual(
				EXPANSION_SLOTS.map(
					({ seed, arm }) =>
						`harbor-expansion INVALID: seed ${seed} arm ${arm}: missing matrix slot: no arm for seed ${seed} arm ${arm}`
				)
			);
		} finally {
			logSpy.mockRestore();
			errorSpy.mockRestore();
		}
	});
});

/** The real four-arm matrix, executed exactly once and shared by every live assertion. */
let expansionLiveMemo: ReturnType<typeof runExpansionMatrix> | undefined;
function realExpansionMatrix(): ReturnType<typeof runExpansionMatrix> {
	expansionLiveMemo ??= runExpansionMatrix();
	return expansionLiveMemo;
}

/** Same-source HPA-1147 treatment arms (targets + day-62 upgrade), run once. */
let treatmentLiveMemo: ArmResult[] | undefined;
function realTreatmentArms(): ArmResult[] {
	treatmentLiveMemo ??= HARBOR_SEEDS.map((seed) => runHarborSelfFundingArm(seed, 'treatment'));
	return treatmentLiveMemo;
}

describe('HPA-1091 live fixed matrix (memoized, native)', () => {
	it('runs four valid no-upgrade arms with native receipts, continuity and the same-source day 1–61 prefix', () => {
		const arms = realExpansionMatrix();
		expect(arms.map(({ seed, arm }) => ({ seed, arm }))).toEqual(EXPANSION_SLOTS);

		for (const result of arms) {
			expect(result.status, result.status === 'invalid' ? result.reason : '').toBe('complete');
			if (result.status !== 'complete') continue;
			const expectedCount = EXPANSION_ARM_STORE_COUNTS[result.arm];
			const { game, setup, day1 } = result;

			// Day-1 setup only, then 63 ordered native closes (terminal day 64).
			expect(setup.day).toBe(1);
			expect(setup.reportsLength).toBe(0);
			expect(game.day).toBe(1 + HARBOR_RUN_DAYS);
			expect(game.reports.map((report) => report.day)).toEqual(
				Array.from({ length: HARBOR_RUN_DAYS }, (_, index) => index + 1)
			);

			// Declared setup: the exact distinct Harbor level-1 stores with both
			// pinned SKUs, full coverage, no extra credit/industry/routes/
			// delegation/claims.
			expect(setup.stores).toHaveLength(expectedCount);
			expect(game.stores).toHaveLength(expectedCount);
			expect(setup.stores.map((store) => store.id)).toEqual(game.stores.map((store) => store.id));
			expect(new Set(game.stores.map((store) => store.tileId)).size).toBe(expectedCount);
			for (const store of game.stores) {
				expect(store.cityId).toBe('harbor-city');
				expect(store.level).toBe(1);
				for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
					expect(
						store.products.some((product) => product.productId === productId),
						`${store.id} is missing ${productId}`
					).toBe(true);
				}
			}
			for (const storeReceipt of setup.stores) {
				expect(storeReceipt.level).toBe(1);
				expect(storeReceipt.coverage).toBe(100);
				expect(storeReceipt.shortage).toEqual({ manager: 0, general: 0 });
				expect(storeReceipt.openingLots.map((lot) => lot.productId).sort()).toEqual(
					[...HARBOR_TARGET_PRODUCT_IDS].sort()
				);
			}
			expect(setup.loans).toHaveLength(1);
			expect(setup.loans[0]!.purpose).toBe('founding');
			expect(setup.industrialBuildings).toBe(0);
			expect(setup.recurringRoutes).toBe(0);
			expect(setup.managerDelegations).toBe(0);
			expect(setup.progressionClaims).toBe(0);

			// Actual target readback (never the echoed TargetsReceipt) and no upgrade.
			expect(result.upgrade).toBeUndefined();
			expect(result.targets?.commands).toHaveLength(
				expectedCount * HARBOR_TARGET_PRODUCT_IDS.length
			);
			for (const store of game.stores) {
				for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
					const product = store.products.find((item) => item.productId === productId);
					expect(product, `${store.id} is missing ${productId}`).toBeDefined();
					expect(product!.reorderThreshold).toBe(harborTargetFor(productId));
					expect(product!.targetStock).toBe(harborTargetFor(productId));
				}
			}
			// The day-1 snapshot is the post-target state; targets moved no cash.
			expect(day1.cash).toBe(setup.cashAfter);

			// Cash continuity: setup close feeds report 1, each close the next
			// report's pre-finance boundary, and the final state the last close.
			const reports = game.reports;
			expect(reports[0]!.cashBefore).toBe(setup.cashAfter);
			for (let index = 1; index < reports.length; index += 1) {
				expect(reports[index]!.cashBefore).toBe(reports[index - 1]!.cashAfter);
			}
			expect(game.cash).toBe(reports.at(-1)!.cashAfter);
		}

		// The shared summary carries no evidence-level defect on any arm.
		const summaries = summarizeExpansionMatrix(arms);
		expect(summaries.map(({ seed, arm }) => ({ seed, arm }))).toEqual(EXPANSION_SLOTS);
		for (const summary of summaries) {
			expect(summary.status, summary.status === 'invalid' ? summary.reason : '').toBe('complete');
			if (summary.status !== 'complete') continue;
			const evidence = summary.evidence;
			expect(evidence.invalidReasons).toEqual([]);
			expect(evidence.reportsComplete).toBe(true);
			expect(evidence.productCatalogUnchanged).toBe(true);
			expect(evidence.newPrincipalBorrowed).toBe(0);
			expect(evidence.refinancedPrincipal).toBe(0);
			expect(evidence.unexpectedSkus).toEqual([]);
			expect(evidence.unexpectedFreeReceipts).toBe(0);
			expect(evidence.upgrade).toBeUndefined();
			expect(summary.expectedStoreIds).toHaveLength(EXPANSION_ARM_STORE_COUNTS[summary.arm]);
			expect(evidence.paidStockSalesBounds).toHaveLength(
				EXPANSION_ARM_STORE_COUNTS[summary.arm] * HARBOR_TARGET_PRODUCT_IDS.length
			);
		}

		// Same seeded founding identity across the two arms of each seed.
		for (const seed of HARBOR_SEEDS) {
			const one = arms.find((entry) => entry.seed === seed && entry.arm === 'one');
			const two = arms.find((entry) => entry.seed === seed && entry.arm === 'two');
			expect(one?.status).toBe('complete');
			expect(two?.status).toBe('complete');
			if (one?.status !== 'complete' || two?.status !== 'complete') continue;
			expect(
				foundingIdentityReasons(
					harborFoundingIdentity(one.setup),
					harborFoundingIdentity(two.setup)
				)
			).toEqual([]);
		}

		// Independent per-arm verdicts under the pinned rule: both one-store arms
		// govern GO, two-store solvency is reported but never changes it.
		const judged = judgeExpansionFromSummaries(summaries);
		expect(judged.invalid, judged.invalid.map((entry) => entry.reason).join('; ')).toEqual([]);
		expect(judged.arms.map(({ seed, arm }) => ({ seed, arm }))).toEqual(EXPANSION_SLOTS);
		for (const arm of judged.arms) {
			expect(arm.invalidReasons).toEqual([]);
			expect(arm.solvent).toBe(arm.failures.length === 0);
		}
		const oneStoreSolvent = judged.arms
			.filter((entry) => entry.arm === 'one')
			.every((entry) => entry.solvent);
		expect(judged.verdict).toBe(oneStoreSolvent ? 'GO' : 'NO-GO');

		// Same-source prefix: each no-upgrade two-store arm deep-equals the
		// HPA-1147 treatment through report 61; the day-62 upgrade hook (before
		// that tick) is the first legitimate divergence.
		const treatments = realTreatmentArms();
		for (const seed of HARBOR_SEEDS) {
			const twoStore = arms.find((entry) => entry.seed === seed && entry.arm === 'two');
			const treatment = treatments.find(
				(entry) => entry.seed === seed && entry.arm === 'treatment'
			);
			expect(twoStore?.status).toBe('complete');
			expect(treatment?.status).toBe('complete');
			if (twoStore?.status !== 'complete' || treatment?.status !== 'complete') continue;
			expect(twoStore.game.reports.slice(0, HARBOR_RUN_DAYS - 2)).toEqual(
				treatment.game.reports.slice(0, HARBOR_RUN_DAYS - 2)
			);
		}
	});
});

describe('HPA-1091 founding identity across the fixed-matrix arms', () => {
	it('judges a seed whose two-store setup debit is mutated INVALID and suppresses its deltas', () => {
		const arms = realExpansionMatrix();
		const index = arms.findIndex((arm) => arm.seed === FIRST_SEED && arm.arm === 'two');
		const mutated = structuredClone(arms[index]!);
		const one = arms.find((arm) => arm.seed === FIRST_SEED && arm.arm === 'one');
		expect(mutated.status).toBe('complete');
		expect(one?.status).toBe('complete');
		if (mutated.status !== 'complete' || one?.status !== 'complete') return;

		// The arch-review $1 debit mutation: same receipt lineage, off-by-$1 founding cash.
		const expectedCash = harborFoundingIdentity(one.setup).foundingCash;
		mutated.setup.debit += 1;
		const mutatedCash = harborFoundingIdentity(mutated.setup).foundingCash;
		expect(mutatedCash).toBe(expectedCash + 1);

		const runs = summarizeExpansionMatrix(
			arms.map((arm, position) => (position === index ? mutated : arm))
		);
		const oneRun = runs.find((run) => run.seed === FIRST_SEED && run.arm === 'one');
		const twoRun = runs.find((run) => run.seed === FIRST_SEED && run.arm === 'two');
		expect(oneRun?.status).toBe('invalid');
		expect(twoRun?.status).toBe('invalid');
		if (oneRun?.status !== 'invalid' || twoRun?.status !== 'invalid') return;
		const reason = `founding identity does not match between the one-store and two-store arms: founding cash ${formatMoney(mutatedCash)} does not match ${formatMoney(expectedCash)}`;
		expect(oneRun.reason).toBe(reason);
		expect(twoRun.reason).toBe(reason);

		const judged = judgeExpansionFromSummaries(runs);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{ seed: FIRST_SEED, arm: 'one', reason },
			{ seed: FIRST_SEED, arm: 'two', reason }
		]);

		const deltas = formatExpansionDiagnosticDeltas(judged, runs);
		expect(deltas).toContain(
			`expansion deltas seed ${FIRST_SEED} (two − one)\n  unavailable: one-store arm ${reason}`
		);
		expect(deltas).not.toContain('one-store arm one-store arm');
		expect(deltas).not.toContain('two-store arm two-store arm');
		expect(deltas).not.toContain(`expansion deltas seed ${FIRST_SEED} (two − one)\n  operating`);
	});

	it('does not blame the two-store arm when the one-store founding identity is mutated', () => {
		const arms = realExpansionMatrix();
		const index = arms.findIndex((arm) => arm.seed === FIRST_SEED && arm.arm === 'one');
		const mutated = structuredClone(arms[index]!);
		expect(mutated.status).toBe('complete');
		if (mutated.status !== 'complete') return;
		mutated.setup.debit += 1;

		const runs = summarizeExpansionMatrix(
			arms.map((arm, position) => (position === index ? mutated : arm))
		);
		const seedRuns = runs.filter((run) => run.seed === FIRST_SEED);
		expect(seedRuns.map((run) => run.status)).toEqual(['invalid', 'invalid']);
		for (const run of seedRuns) {
			if (run.status !== 'invalid') continue;
			expect(run.reason).toContain(
				'founding identity does not match between the one-store and two-store arms:'
			);
			expect(run.reason).not.toContain('two-store arm founding identity');
		}
	});

	it('records a forged complete arm with no setup receipt INVALID instead of throwing', () => {
		const arms = realExpansionMatrix();
		const index = arms.findIndex((arm) => arm.seed === FIRST_SEED && arm.arm === 'two');
		const mutated = structuredClone(arms[index]!);
		expect(mutated.status).toBe('complete');
		if (mutated.status !== 'complete') return;

		// Only a forged object can lack its receipt; the CLI runner always produces one.
		mutated.setup = undefined as never;

		let runs: ExpansionArmRunResult[];
		expect(() => {
			runs = summarizeExpansionMatrix(
				arms.map((arm, position) => (position === index ? mutated : arm))
			);
		}).not.toThrow();

		const judged = judgeExpansionFromSummaries(runs!);
		expect(judged.verdict).toBe('INVALID');
		const reasons = judged.invalid
			.filter((item) => item.seed === FIRST_SEED && item.arm === 'two')
			.map((item) => item.reason);
		expect(reasons.some((reason) => reason.includes('missing setup receipt'))).toBe(true);
	});
});
