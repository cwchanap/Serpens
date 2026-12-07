/**
 * HPA-1091 synthetic verdict pins: no live runner in this commit. Every case
 * is a hand-built narrow evidence pick over the four pinned slots, so the
 * decision rule (validity precedence, shared criteria, positive month-two
 * income and OCF, two-store independence, slot accounting and exit mapping)
 * is exercised without any native tick. Historical detailed predicate tests
 * stay in harborSelfFunding.spec.ts.
 */
import { describe, expect, it } from 'vitest';
import {
	EXPANSION_ARM_STORE_COUNTS,
	EXPANSION_ARMS,
	EXPANSION_SLOTS,
	EXPANSION_UPGRADE_DAY,
	evaluateExpansionArmSolvent,
	judgeExpansionFromSummaries,
	type ExpansionArm,
	type ExpansionArmEvidence,
	type ExpansionArmSummary
} from './harborExpansionDiagnostic';
import {
	HARBOR_SEEDS,
	exitCodeFor,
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
	});
});
