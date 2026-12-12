/**
 * HPA-1147 Harbor self-funding Task 1 pins: real-runtime matched-start and
 * fixed-run checks over the two declared seeds, through the native engine
 * transitions only (`createFoundingGame`, `applyGameCommand`, the harness in
 * `./harborSelfFunding`). Silent on success; every assertion runs against
 * native helpers (`calculateStockHealth`, `getStoreUpgradeCost`), never a
 * copied formula.
 */
import { describe, expect, it, vi } from 'vitest';
import { getTileById } from '$lib/game/city';
import { getLifetimeRepaymentHistory, getTotalAmountDue, hasLoanArrears } from '$lib/game/finance';
import { getStoreUpgradeCost } from '$lib/game/leveling';
import { calculateStockHealth, getStoreProductStock } from '$lib/game/stock';
import { DEFAULT_POLICY, getExpansionSetupCost } from '$lib/game/state';
import { calculateMonthlyPayroll, summarizeStoreStaffing } from '$lib/game/staffing';
import type { DailyProductReport } from '$lib/game/types';
import { createFoundingGame } from './bots';
import {
	HARBOR_SEEDS,
	aggregateHarborVerdict,
	applyHarborStockTargets,
	armValidityReasons,
	exitCodeFor,
	formatHarborSelfFundingAttribution,
	formatHarborSelfFundingTable,
	formatMoney,
	formatSignedDelta,
	foundingIdentityReasons,
	harborFoundingIdentity,
	harborSelfFundingVerdict,
	judgeHarborSelfFunding,
	main,
	openSecondHarborStore,
	runHarborDiagnosticArm,
	runHarborSelfFundingArm,
	runHarborSelfFundingMatrix,
	setupSingleHarborStore,
	summarizeHarborArm,
	summarizeHarborDiagnosticArm,
	targetStateReasons,
	type ArmEvidence,
	type ArmResult,
	type HarborArm,
	type HarborCompleteArm,
	type HarborDiagnosticCompleteArm,
	type HarborJudgment,
	type PairVerdict
} from './harborSelfFunding';

const HARBOR_RUN_DAYS = 63;

/** The real fixed matrix, executed exactly once and shared by every test. */
let matrixMemo: ArmResult[] | undefined;
function realMatrix(): ArmResult[] {
	matrixMemo ??= runHarborSelfFundingMatrix();
	return matrixMemo;
}

describe('HPA-1147 Harbor self-funding setup (native day-1 pins)', () => {
	for (const seed of HARBOR_SEEDS) {
		it(`opens a fully staffed second Harbor store for seed ${seed}`, () => {
			const founded = createFoundingGame('convenience', seed).game;
			const foundedAgain = createFoundingGame('convenience', seed).game;
			const { game, receipt } = openSecondHarborStore(founded, seed);

			// Setup consumes the founded game without mutating it and is deterministic.
			expect(foundedAgain).toEqual(founded);

			// Day 1, zero reports.
			expect(game.day).toBe(1);
			expect(game.reports).toHaveLength(0);

			// Two distinct legal level-1 Harbor tiles.
			expect(game.stores).toHaveLength(2);
			const [founding, second] = game.stores;
			expect(founding!.tileId).toBe(founded.stores[0]!.tileId);
			expect(second!.tileId).not.toBe(founding!.tileId);
			for (const store of game.stores) {
				expect(store.cityId).toBe('harbor-city');
				expect(store.level).toBe(1);
			}
			const city = game.cities[0]!;
			expect(getTileById(city, founding!.tileId)).toBeDefined();
			expect(getTileById(city, second!.tileId)).toBeDefined();

			// Full role coverage on both stores.
			for (const store of game.stores) {
				const summary = summarizeStoreStaffing(game, store);
				expect(summary.shortage.manager).toBe(0);
				expect(summary.shortage.general).toBe(0);
				expect(summary.coverage).toBe(100);
			}

			// Exactly the one original founding loan, no extra credit.
			expect(game.finance.loans).toHaveLength(1);
			expect(game.finance.loans[0]!.purpose).toBe('founding');

			// No industry, routes, delegation, tier claims.
			expect(game.industrialBuildings).toHaveLength(0);
			expect(game.logistics.recurringRoutes).toHaveLength(0);
			expect(game.managerDelegations).toHaveLength(0);
			expect(game.progression.claims).toHaveLength(0);

			// Receipt mirrors the state and the native setup-cost quote.
			expect(receipt.day).toBe(1);
			expect(receipt.cashAfter).toBe(game.cash);
			expect(receipt.debit).toBe(founded.cash - game.cash);
			expect(receipt.debit).toBe(
				getExpansionSetupCost(getTileById(city, second!.tileId)!, 'convenience')
			);
			expect(receipt.reportsLength).toBe(0);
			expect(receipt.stores.map((store) => store.id)).toEqual(game.stores.map((store) => store.id));
			for (const [index, storeReceipt] of receipt.stores.entries()) {
				const store = game.stores[index]!;
				expect(storeReceipt.tileId).toBe(store.tileId);
				expect(storeReceipt.level).toBe(store.level);
				for (const lot of storeReceipt.openingLots) {
					const product = store.products.find((item) => item.productId === lot.productId)!;
					expect(lot.quantity).toBe(getStoreProductStock(product));
				}
			}

			// Opening lots are pinned: convenience level 1 stocks 180 water / 150 snacks.
			for (const storeReceipt of receipt.stores) {
				const lots = new Map(storeReceipt.openingLots.map((lot) => [lot.productId, lot.quantity]));
				expect(lots.get('bottled-water')).toBe(180);
				expect(lots.get('snacks')).toBe(150);
			}

			// The loan is the untouched founding loan — deep-equal to the pre-setup loans.
			expect(game.finance.loans).toEqual(founded.finance.loans);
			expect(receipt.loans).toEqual(
				founded.finance.loans.map((loan) => ({
					id: loan.id,
					purpose: loan.purpose,
					originalPrincipal: loan.originalPrincipal,
					remainingPrincipal: loan.remainingPrincipal
				}))
			);

			// Payroll is the native calculation over the actual staff.
			expect(receipt.monthlyPayroll).toBe(calculateMonthlyPayroll(game.staff));

			// Native finance observations recorded for the verdict's start→end deltas.
			expect(receipt.totalAmountDue).toBe(getTotalAmountDue(game));
			expect(receipt.hasArrears).toBe(false);
			expect(receipt.repaymentHistory).toEqual(getLifetimeRepaymentHistory(game.finance));
		});
	}
});

describe('HPA-1147 Harbor self-funding fixed run', () => {
	it('completes the fixed-order matrix with in-order reports and native upgrade receipts', () => {
		const results = realMatrix();

		expect(results.map(({ seed, arm }) => ({ seed, arm }))).toEqual(
			HARBOR_SEEDS.flatMap((seed) => [
				{ seed, arm: 'control' as const },
				{ seed, arm: 'treatment' as const }
			])
		);

		for (const result of results) {
			expect(result.status, result.status === 'invalid' ? result.reason : '').toBe('complete');
			if (result.status !== 'complete') continue;
			const { game, setup, upgrade, arm } = result;

			expect(setup.day).toBe(1);
			expect(game.reports.map((report) => report.day)).toEqual(
				Array.from({ length: HARBOR_RUN_DAYS }, (_, index) => index + 1)
			);

			// Native quote reflected: a real level-up debits exactly the native
			// quote; anything else leaves cash and level untouched.
			// The 8,000 quote is pinned unconditionally: a price change that makes
			// every attempt unaffordable must not silently skip this check.
			expect(getStoreUpgradeCost(1)).toBe(8_000);
			if (upgrade.changed) {
				expect(upgrade.ok).toBe(true);
				expect(upgrade.levelBefore).toBe(1);
				expect(upgrade.levelAfter).toBe(2);
				expect(upgrade.cashBefore - upgrade.cashAfter).toBe(
					getStoreUpgradeCost(upgrade.levelBefore)
				);
			} else {
				expect(upgrade.ok).toBe(true);
				expect(upgrade.levelAfter).toBe(upgrade.levelBefore);
				expect(upgrade.cashAfter).toBe(upgrade.cashBefore);
			}
			expect(upgrade.day).toBe(62);
			expect(upgrade.storeId).toBe(setup.stores[0]!.id);

			if (arm === 'treatment') {
				expect(result.targets).toBeDefined();
				expect(result.targets!.commands).toHaveLength(4);
			} else {
				expect(result.targets).toBeUndefined();
			}

			expect(setup.stores).toHaveLength(2);
		}
	});

	it('fails an arm pre-tick when its day-1 state diverges from the expected snapshot', () => {
		const seed = HARBOR_SEEDS[0];
		// Deliberately wrong expectation: the pre-setup founding game, not the
		// post-setup matched start the arm will actually produce.
		const wrong = createFoundingGame('convenience', seed).game;
		const result = runHarborSelfFundingArm(seed, 'control', openSecondHarborStore, {
			control: wrong,
			treatment: wrong
		});

		expect(result.status).toBe('invalid');
		if (result.status === 'invalid') {
			// The integrity throw came from the day-1 hook, before advanceDay.
			expect(result.reason).toContain(
				'post-setup state diverges from the matched-start expectation'
			);
			// Zero ticks, proven by measurement: no reports had closed when the
			// integrity error was raised (validation moving after the first tick
			// would make this count positive).
			expect(result.reportsAtFailure).toBe(0);
			// The arm never returned a ticked game (no reports ran).
			expect('game' in result).toBe(false);
		}
	});

	it('keeps the historical matched-start reason for a wrong-store-count setup', () => {
		const seed = HARBOR_SEEDS[0];
		const control = realMatrix().find((result) => result.seed === seed && result.arm === 'control');
		expect(control?.status).toBe('complete');
		if (control?.status !== 'complete') return;

		// A one-store result through the historical seam: the matched-start hook
		// fires before the no-upgrade count guard, so the historical rejection
		// reason and order are preserved.
		const result = runHarborSelfFundingArm(seed, 'control', setupSingleHarborStore, {
			control: control.day1,
			treatment: control.day1
		});

		expect(result.status).toBe('invalid');
		if (result.status !== 'invalid') return;
		expect(result.reason).toContain('post-setup state diverges from the matched-start expectation');
		expect(result.reason).not.toContain('setup produced');
		expect(result.reportsAtFailure).toBe(0);
	});

	it('fails the seed gate when a control reorder field is not at native Par defaults', () => {
		const seed = HARBOR_SEEDS[0];
		let mutatedStoreId = '';
		const results = runHarborSelfFundingMatrix((game, runSeed) => {
			const opened = openSecondHarborStore(game, runSeed);
			if (runSeed === seed) {
				// Mutate one control reorder field before the arms' pre-tick check:
				// the gate consumes this same setup and must reject the arm.
				mutatedStoreId = opened.receipt.stores[0]!.id;
				const store = opened.game.stores.find((candidate) => candidate.id === mutatedStoreId)!;
				const water = store.products.find((product) => product.productId === 'bottled-water')!;
				water.reorderThreshold = 123;
			}
			return opened;
		});

		const mutated = results.filter((result) => result.seed === seed);
		expect(mutated.map((result) => result.status)).toEqual(['invalid', 'invalid']);
		for (const result of mutated) {
			if (result.status === 'invalid') {
				expect(result.reason).toContain(
					`control arm is not at native Par defaults: ${mutatedStoreId}/bottled-water`
				);
				expect(result.reportsAtFailure).toBe(0);
			}
		}
		// The untouched seed still runs complete.
		expect(
			results
				.filter((result) => result.seed !== seed)
				.every((result) => result.status === 'complete')
		).toBe(true);
		expect(judgeHarborSelfFunding(results).verdict).toBe('INVALID');
	});

	it('fails the seed gate with the Par-defaults reason when a control field equals its treatment value', () => {
		const seed = HARBOR_SEEDS[0];
		let mutatedStoreId = '';
		const results = runHarborSelfFundingMatrix((game, runSeed) => {
			const opened = openSecondHarborStore(game, runSeed);
			if (runSeed === seed) {
				// Mutate one control water field to exactly its treatment value
				// (450/450), keeping stockHealth consistent so the treatment target
				// command is a genuine no-op: the gate must report the Par-defaults
				// reason BEFORE applying targets, not the no-op.
				mutatedStoreId = opened.receipt.stores[0]!.id;
				const store = opened.game.stores.find((candidate) => candidate.id === mutatedStoreId)!;
				const water = store.products.find((product) => product.productId === 'bottled-water')!;
				water.reorderThreshold = 450;
				water.targetStock = 450;
				store.stockHealth = calculateStockHealth(store.products);
			}
			return opened;
		});

		const mutated = results.filter((result) => result.seed === seed);
		expect(mutated.map((result) => result.status)).toEqual(['invalid', 'invalid']);
		for (const result of mutated) {
			if (result.status === 'invalid') {
				expect(result.reason).toContain(
					`control arm is not at native Par defaults: ${mutatedStoreId}/bottled-water`
				);
				// Not the treatment no-op reason the old ordering produced.
				expect(result.reason).not.toContain('did not change the game');
				expect(result.reportsAtFailure).toBe(0);
			}
		}
		expect(judgeHarborSelfFunding(results).verdict).toBe('INVALID');
	});

	it('keeps control Par validation on stored native defaults when the default inventory policy scales', () => {
		const originalPolicy = DEFAULT_POLICY.inventory;
		DEFAULT_POLICY.inventory = 'lean';
		try {
			const results = runHarborSelfFundingMatrix();
			expect(results.map((result) => result.status)).toEqual([
				'complete',
				'complete',
				'complete',
				'complete'
			]);
		} finally {
			DEFAULT_POLICY.inventory = originalPolicy;
		}
	});
	it('records an injected setup failure as invalid arms without throwing and still runs the other seed', () => {
		const [firstSeed, secondSeed] = HARBOR_SEEDS;
		const results = runHarborSelfFundingMatrix((game, seed) => {
			if (seed === firstSeed) {
				throw new Error('injected staffing shortfall');
			}
			return openSecondHarborStore(game, seed);
		});

		expect(results.map((result) => [result.seed, result.arm, result.status])).toEqual([
			[firstSeed, 'control', 'invalid'],
			[firstSeed, 'treatment', 'invalid'],
			[secondSeed, 'control', 'complete'],
			[secondSeed, 'treatment', 'complete']
		]);
		for (const result of results) {
			if (result.status === 'invalid') {
				expect(result.reason).toBe('injected staffing shortfall');
			} else {
				expect(result.game.reports.map((report) => report.day)).toEqual(
					Array.from({ length: HARBOR_RUN_DAYS }, (_, index) => index + 1)
				);
			}
		}
	});
});

describe('HPA-1147 Harbor self-funding verdict, judge and table (Task 2)', () => {
	const SEED = HARBOR_SEEDS[0]!;

	function cloneCompleteArm(seed: number, arm: HarborArm): HarborCompleteArm {
		const result = realMatrix().find(
			(candidate) => candidate.seed === seed && candidate.arm === arm
		);
		expect(result?.status).toBe('complete');
		return structuredClone(result) as HarborCompleteArm;
	}

	/** Carry a cash delta through both sides of every close from `startDay`. */
	function shiftCashFromClose(arm: HarborCompleteArm, startDay: number, delta: number): void {
		for (const report of arm.game.reports) {
			if (report.day < startDay) continue;
			report.cashBefore += delta;
			report.cashAfter += delta;
		}
		arm.game.cash += delta;
	}

	/**
	 * Keep a mutated upgrade receipt coherent: a different debit changes the
	 * cash entering close 62 and then carries through every later close.
	 */
	function alignReportsAfterUpgradeCash(arm: HarborCompleteArm): void {
		const report62 = arm.game.reports.find((report) => report.day === 62)!;
		shiftCashFromClose(arm, 62, arm.upgrade.cashAfter - report62.cashBefore);
	}

	/** All four real arms, deep-cloned and ready for focused mutations. */
	function clonedMatrix(): HarborCompleteArm[] {
		return HARBOR_SEEDS.flatMap((seed) =>
			(['control', 'treatment'] as const).map((arm) => cloneCompleteArm(seed, arm))
		);
	}

	function expectedMainLogCalls(judged: HarborJudgment): string[] {
		const output = [`verdict: ${judged.verdict}`, formatHarborSelfFundingTable(judged)];
		const attribution = formatHarborSelfFundingAttribution(judged);
		if (attribution) output.push(attribution);
		return output;
	}

	function productReportsFor(
		arm: HarborCompleteArm,
		storeId: string,
		productId: string
	): DailyProductReport[] {
		const found: DailyProductReport[] = [];
		for (const report of arm.game.reports) {
			const productReport = report.storeReports
				.find((storeReport) => storeReport.storeId === storeId)
				?.productReports.find((entry) => entry.productId === productId);
			if (productReport) found.push(productReport);
		}
		return found;
	}

	/** Focused mutation: zero paid-stock sales on exactly one (store, SKU) pair. */
	function zeroPairSales(arm: HarborCompleteArm, storeId: string, productId: string): number {
		let removedUnits = 0;
		for (const productReport of productReportsFor(arm, storeId, productId)) {
			removedUnits += productReport.unitsSold;
			productReport.unitsSold = 0;
		}
		return removedUnits;
	}

	function finalProduct(arm: HarborCompleteArm, storeId: string, productId: string) {
		return arm.game.stores
			.find((store) => store.id === storeId)!
			.products.find((product) => product.productId === productId)!;
	}

	function addFinalStock(
		arm: HarborCompleteArm,
		storeId: string,
		productId: string,
		quantity: number
	): void {
		finalProduct(arm, storeId, productId).lots[0]!.quantity += quantity;
	}

	function setFinalStock(
		arm: HarborCompleteArm,
		storeId: string,
		productId: string,
		quantity: number
	): void {
		finalProduct(arm, storeId, productId).lots = [{ receivedDay: 1, quantity }];
	}

	/** Focused mutation: remove every paid import receipt on one (store, SKU) pair. */
	function zeroPairImports(arm: HarborCompleteArm, storeId: string, productId: string): void {
		for (const productReport of productReportsFor(arm, storeId, productId)) {
			productReport.importedUnits = 0;
			productReport.importSpend = 0;
		}
	}

	it('summarizes the real treatment arm strictly from native reports and receipts', () => {
		const arm = cloneCompleteArm(SEED, 'treatment');
		const evidence = summarizeHarborArm(arm);
		const reportByDay = new Map(arm.game.reports.map((report) => [report.day, report]));

		expect(evidence.reportsComplete).toBe(true);
		for (const day of [7, 30, 60, 62, 63] as const) {
			expect(evidence.cashAt[day]).toBe(reportByDay.get(day)!.cashAfter);
		}
		expect(evidence.minObservableCash).toBeLessThanOrEqual(evidence.cashAt[63]!);
		expect(evidence.payrollAt[30]).toBe(reportByDay.get(30)!.payrollCost);
		expect(evidence.payrollAt[60]).toBe(reportByDay.get(60)!.payrollCost);
		expect(evidence.expectedPayroll).toBe(arm.setup.monthlyPayroll);

		const endHistory = getLifetimeRepaymentHistory(arm.game.finance);
		expect(evidence.missedPayments).toBe(
			endHistory.missedPaymentCount - arm.setup.repaymentHistory.missedPaymentCount
		);
		expect(evidence.scheduledPayments).toBe(
			endHistory.scheduledPaymentCount - arm.setup.repaymentHistory.scheduledPaymentCount
		);
		expect(evidence.onTimePayments).toBe(
			endHistory.onTimePaymentCount - arm.setup.repaymentHistory.onTimePaymentCount
		);
		// End-of-run lifetime repayment counts carried for the CLI table.
		expect(evidence.scheduledPaymentsAtEnd).toBe(endHistory.scheduledPaymentCount);
		expect(evidence.onTimePaymentsAtEnd).toBe(endHistory.onTimePaymentCount);
		// Real arms carry interpretable evidence: no missing receipts/lots, no
		// report SKUs outside the pinned pairs, and no upgrade-granted units.
		expect(evidence.invalidReasons).toEqual([]);
		expect(evidence.unexpectedSkus).toEqual([]);
		expect(evidence.upgrade.grantedUnits).toBe(0);
		expect(evidence.upgrade.grantedUnitsByProduct).toEqual([]);
		expect(evidence.terminalArrears).toBe(arm.game.finance.loans.some(hasLoanArrears));
		expect(evidence.newPrincipalBorrowed).toBe(
			arm.game.reports.reduce((total, report) => total + report.principalBorrowed, 0)
		);
		expect(evidence.refinancedPrincipal).toBe(
			arm.game.reports.reduce((total, report) => total + report.refinancedPrincipal, 0)
		);
		expect(evidence.operatingIncomeDays31To60).toBe(
			arm.game.reports
				.filter((report) => report.day >= 31 && report.day <= 60)
				.reduce((total, report) => total + report.operatingIncome, 0)
		);
		expect(evidence.totalImportSpend).toBe(
			arm.game.reports.reduce((total, report) => total + report.importSpend, 0)
		);
		expect(evidence.debtAdjustedCashAt63).toBe(
			reportByDay.get(63)!.cashAfter - getTotalAmountDue(arm.game)
		);
		expect(evidence.upgrade).toEqual(arm.upgrade);
		// The historical evidence contract must not leak the expansion-only
		// cash-flow fields at runtime (deep-equal consumers see exactly ArmEvidence).
		expect('operatingCashFlowDays31To60' in evidence).toBe(false);
		expect('totalOperatingCashFlow' in evidence).toBe(false);
		expect('totalFinancingCashFlow' in evidence).toBe(false);

		expect(evidence.paidStockSalesBounds).toHaveLength(4);
		const firstStore = arm.setup.stores[0]!;
		const waterBound = evidence.paidStockSalesBounds.find(
			(bound) => bound.storeId === firstStore.id && bound.productId === 'bottled-water'
		)!;
		expect(waterBound.openingFreeUnits).toBe(180);
		for (const bound of evidence.paidStockSalesBounds) {
			expect(bound.lowerBound).toBe(
				Math.max(0, bound.cumulativeSold - bound.openingFreeUnits - bound.otherFreeUnits)
			);
		}

		// First paid order is the earliest report entry with imported units AND spend.
		const earliestImport = arm.game.reports
			.flatMap((report) =>
				report.storeReports.flatMap((storeReport) =>
					storeReport.productReports.map((productReport) => ({
						day: report.day,
						storeId: storeReport.storeId,
						productReport
					}))
				)
			)
			.find(
				(entry) => entry.productReport.importedUnits > 0 && entry.productReport.importSpend > 0
			);
		if (earliestImport) {
			expect(evidence.firstPaidOrder).toEqual({
				day: earliestImport.day,
				storeId: earliestImport.storeId,
				productId: earliestImport.productReport.productId,
				units: earliestImport.productReport.importedUnits,
				spend: earliestImport.productReport.importSpend
			});
		} else {
			expect(evidence.firstPaidOrder).toBeNull();
		}
	});

	it('judges dropped-report evidence invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.game.reports.splice(39, 1); // drop day 40

		const judged = judgeHarborSelfFunding([
			control,
			treatment,
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'control'),
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'treatment')
		]);
		expect(judged.verdict).toBe('INVALID');
		// The pair verdict folds each arm once, finds the incomplete one and the
		// judge collects its reason for BOTH slots of the seed; the untouched
		// seed still yields its valid pair.
		expect(judged.pairs.map((pair) => pair.seed)).toEqual([...HARBOR_SEEDS]);
		for (const arm of ['control', 'treatment'] as const) {
			expect(judged.invalid).toContainEqual({
				seed: SEED,
				arm,
				reason: 'treatment arm reports are not the complete ordered days 1..63'
			});
		}
		expect(judged.invalid.every((entry) => entry.seed === SEED)).toBe(true);

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.pass).toBe(false);
		// An incomplete arm is invalid evidence on BOTH sides of the comparison,
		// surfaced as an explicit invalid-evidence reason (never a NO-GO failure).
		expect(pair.invalidReasons).toContain(
			'treatment arm reports are not the complete ordered days 1..63'
		);
		expect(pair.failures).toEqual([]);
	});

	it('judges an invalid arm result INVALID', () => {
		const invalid: ArmResult = {
			status: 'invalid',
			seed: SEED,
			arm: 'treatment',
			reason: 'injected invalid arm',
			reportsAtFailure: 0
		};

		const arms: ArmResult[] = clonedMatrix();
		arms[1] = invalid; // the (SEED, treatment) slot, in fixed matrix order
		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.pairs.map((pair) => pair.seed)).toEqual([HARBOR_SEEDS[1]]);
		expect(judged.invalid).toEqual([
			{ seed: SEED, arm: 'treatment', reason: 'injected invalid arm' }
		]);
	});

	it('fails a zero paid-stock sales bound on one pair and names it', () => {
		const arms = clonedMatrix();
		const judgedTreatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		const storeId = judgedTreatment.setup.stores[1]!.id;
		addFinalStock(
			judgedTreatment,
			storeId,
			'snacks',
			zeroPairSales(judgedTreatment, storeId, 'snacks')
		);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), judgedTreatment);
		const zeroed = pair.treatment.paidStockSalesBounds.find(
			(bound) => bound.storeId === storeId && bound.productId === 'snacks'
		);
		expect(zeroed?.lowerBound).toBe(0);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain(`store ${storeId} snacks paid-stock sales lower bound is 0`);
		// Isolation precondition: exactly ONE of the four bounds is zeroed — the
		// other three paid-stock sales bounds stay strictly positive.
		const others = pair.treatment.paidStockSalesBounds.filter(
			(bound) => !(bound.storeId === storeId && bound.productId === 'snacks')
		);
		expect(others).toHaveLength(3);
		for (const bound of others) {
			expect(bound.lowerBound).toBeGreaterThan(0);
		}

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
		expect(judged.pairs.find((candidate) => candidate.seed === SEED)?.pass).toBe(false);
	});

	it('fails a pair with no paid import receipts and names it', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const storeId = treatment.setup.stores[1]!.id;
		zeroPairImports(treatment, storeId, 'snacks');
		zeroPairSales(treatment, storeId, 'snacks');
		const openingSnacks = treatment.setup.stores
			.find((store) => store.id === storeId)!
			.openingLots.find((lot) => lot.productId === 'snacks')!.quantity;
		setFinalStock(treatment, storeId, 'snacks', openingSnacks);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		const zeroed = pair.treatment.paidStockSalesBounds.find(
			(bound) => bound.storeId === storeId && bound.productId === 'snacks'
		);
		expect(zeroed?.paidImportUnits).toBe(0);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain(
			`store ${storeId} snacks has no paid import receipts (paidImportUnits 0)`
		);
	});

	it('judges paid-stock sales above paid imports as invalid evidence', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const storeId = treatment.setup.stores[0]!.id;
		productReportsFor(treatment, storeId, 'bottled-water')[0]!.unitsSold += 100_000;

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		const bound = pair.treatment.paidStockSalesBounds.find(
			(candidate) => candidate.storeId === storeId && candidate.productId === 'bottled-water'
		)!;
		expect(bound.lowerBound).toBeGreaterThan(bound.paidImportUnits);
		expect(pair.invalidReasons).toContain(
			`treatment arm: store ${storeId} bottled-water paid-stock sales lower bound ${bound.lowerBound} exceeds paid import units ${bound.paidImportUnits}`
		);
		expect(pair.failures).toEqual([]);
	});

	it('fails a short payroll close 30', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const report30 = treatment.game.reports.find((report) => report.day === 30)!;
		report30.payrollCost = treatment.setup.monthlyPayroll - 1;

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.failures.some((failure) => failure.startsWith('payroll at close 30 was '))).toBe(
			true
		);
	});

	it('fails negative observable cash', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const report45 = treatment.game.reports.find((report) => report.day === 45)!;
		report45.cashBefore = -1_000;
		report45.operatingCashFlow = 0;
		report45.cashAfter = -1_000;

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.minObservableCash).toBeLessThan(0);
		expect(pair.pass).toBe(false);
		expect(
			pair.failures.some((failure) => failure.startsWith('negative observable cash: minimum '))
		).toBe(true);
	});

	it('fails a missed scheduled installment', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.game.finance.loans[0]!.missedPaymentCount += 1;

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.missedPayments).toBe(1);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('1 missed scheduled installment(s) since setup');
	});

	it('fails terminal loan arrears', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.game.finance.loans[0]!.overdueInterest += 100;

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.terminalArrears).toBe(true);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('terminal loan arrears');
	});

	it('judges day-1 report borrowing as invalid evidence', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		// Day-1 reports count too: every report's principalBorrowed folds in.
		treatment.game.reports.find((report) => report.day === 1)!.principalBorrowed += 500;

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.treatment.newPrincipalBorrowed).toBe(500);
		expect(pair.invalidReasons).toContain('treatment arm borrowed new principal: 500');
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
	});

	it('judges a final loan set that differs from the setup receipt as invalid evidence', () => {
		const arms = clonedMatrix();
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		const extra = structuredClone(treatment.game.finance.loans[0]!);
		extra.id = 'loan-2';
		extra.originalPrincipal = 5_000;
		extra.remainingPrincipal = 5_000;
		treatment.game.finance.loans.push(extra);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(
			pair.invalidReasons.some(
				(reason) => reason.includes('new borrow/refinance') && reason.includes('loan-2')
			)
		).toBe(true);
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
	});

	it('judges a duplicated final loan id as invalid evidence naming the count', () => {
		const arms = clonedMatrix();
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		// Duplicate the founding loan (same id `loan-1`, same principal): ids
		// and principals still match the receipt, so only the count catches it.
		treatment.game.finance.loans.push(structuredClone(treatment.game.finance.loans[0]!));

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(
			pair.invalidReasons.some(
				(reason) =>
					reason.includes('new borrow/refinance') &&
					reason.includes('2 loan(s)') &&
					reason.includes('1 loan(s)')
			)
		).toBe(true);
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
	});

	it('judges new principal borrowing as invalid evidence (either arm)', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		treatment.game.reports.find((report) => report.day === 50)!.principalBorrowed += 500;

		// Isolation precondition: only the borrow sum moved, and the verdict
		// names it as invalid evidence instead of an economic failure.
		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.treatment.newPrincipalBorrowed).toBeGreaterThan(0);
		expect(pair.invalidReasons).toContain(
			`treatment arm borrowed new principal: ${pair.treatment.newPrincipalBorrowed}`
		);
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid.some((entry) => entry.arm === 'treatment')).toBe(true);
	});

	it('judges refinanced principal as invalid evidence', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		treatment.game.reports.find((report) => report.day === 50)!.refinancedPrincipal += 300;

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.treatment.refinancedPrincipal).toBeGreaterThan(0);
		expect(pair.invalidReasons).toContain(
			`treatment arm refinanced principal: ${pair.treatment.refinancedPrincipal}`
		);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
	});

	it('judges unmatched setup receipts as invalid evidence', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		// Mutate ONE setup receipt field so the arms are no longer matched.
		control.setup.monthlyPayroll += 1;
		// Isolation precondition: the receipts now differ, reported as `unmatched setup receipts`.
		expect(control.setup.monthlyPayroll).not.toBe(treatment.setup.monthlyPayroll);

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.invalidReasons).toContain('unmatched setup receipts');
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.pairs[0]?.invalidReasons.length).toBeGreaterThan(0);
	});

	it('judges unequal day-1 starts invalid even when setup receipts match', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.day1.cash += 1;

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.invalidReasons).toContain(
			'matched-start arms differ outside the pinned target/stockHealth fields'
		);
		expect(pair.failures).toEqual([]);
	});

	it('judges a non-pinned day-1 treatment target invalid even though stripped states match', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const storeId = treatment.setup.stores[0]!.id;
		const product = treatment.day1.stores
			.find((store) => store.id === storeId)!
			.products.find((candidate) => candidate.productId === 'bottled-water')!;
		product.targetStock += 1;

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.invalidReasons).toContain(
			`matched-start target for ${storeId}/bottled-water is 450/451, expected 450/450`
		);
		expect(pair.failures).toEqual([]);
	});

	it('judges an incomplete CONTROL arm invalid', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		control.game.reports.splice(39, 1); // drop day 40

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
		// The pair verdict reports the incomplete control; the judge collects
		// that reason for both slots of the seed.
		expect(judged.pairs.map((pair) => pair.seed)).toEqual([...HARBOR_SEEDS]);
		expect(judged.pairs.find((pair) => pair.seed === SEED)?.failures).toEqual([]);
		for (const arm of ['control', 'treatment'] as const) {
			expect(judged.invalid).toContainEqual({
				seed: SEED,
				arm,
				reason: 'control arm reports are not the complete ordered days 1..63'
			});
		}
	});

	it('judges missing setup, upgrade or day-1 receipts invalid without throwing', () => {
		const control = cloneCompleteArm(SEED, 'control');
		// Forge a complete-status arm that actually LACKS the upgrade receipt
		// (cast: the exported type keeps the field required). The verdict must
		// summarize the mutated arm itself and record invalid evidence — never
		// throw and never borrow a summary from the intact arm.
		const noUpgrade = {
			...cloneCompleteArm(SEED, 'treatment'),
			upgrade: undefined
		} as unknown as HarborCompleteArm;
		const upgradePair = harborSelfFundingVerdict(control, noUpgrade);
		expect(upgradePair.pass).toBe(false);
		expect(upgradePair.invalidReasons).toContain('treatment arm: missing upgrade receipt');
		expect(upgradePair.failures).toEqual([]);

		const noSetup = {
			...cloneCompleteArm(SEED, 'treatment'),
			setup: undefined
		} as unknown as HarborCompleteArm;
		const setupPair = harborSelfFundingVerdict(control, noSetup);
		expect(setupPair.pass).toBe(false);
		expect(setupPair.invalidReasons).toContain('treatment arm: missing setup receipt');
		expect(setupPair.failures).toEqual([]);

		const noDay1 = {
			...cloneCompleteArm(SEED, 'treatment'),
			day1: undefined
		} as unknown as HarborCompleteArm;
		const day1Pair = harborSelfFundingVerdict(control, noDay1);
		expect(day1Pair.pass).toBe(false);
		expect(day1Pair.invalidReasons).toContain('treatment arm: missing day-1 snapshot');
		expect(day1Pair.failures).toEqual([]);

		// The judge collects the pair's role-prefixed receipt reason; still no throw.
		const judged = judgeHarborSelfFunding([
			control,
			noUpgrade,
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'control'),
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'treatment')
		]);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toContainEqual({
			seed: SEED,
			arm: 'treatment',
			reason: 'treatment arm: missing upgrade receipt'
		});
	});

	it('judges duplicate and unknown matrix slots invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const duplicateJudged = judgeHarborSelfFunding([
			control,
			cloneCompleteArm(SEED, 'treatment'),
			structuredClone(control)
		]);
		expect(duplicateJudged.verdict).toBe('INVALID');
		expect(duplicateJudged.pairs).toEqual([]);
		expect(duplicateJudged.invalid).toContainEqual({
			seed: SEED,
			arm: 'control',
			reason: `duplicate matrix slot: seed ${SEED} arm control`
		});

		// A complete arm must not silently fill a slot that also carries an
		// invalid-status one: the duplicate is listed AND the invalid arm's own
		// reason is appended.
		const invalidArm: ArmResult = {
			status: 'invalid',
			seed: SEED,
			arm: 'treatment',
			reason: 'injected invalid arm',
			reportsAtFailure: 0
		};
		const mixedJudged = judgeHarborSelfFunding([
			cloneCompleteArm(SEED, 'control'),
			invalidArm,
			cloneCompleteArm(SEED, 'treatment'),
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'control'),
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'treatment')
		]);
		expect(mixedJudged.verdict).toBe('INVALID');
		expect(mixedJudged.invalid).toContainEqual({
			seed: SEED,
			arm: 'treatment',
			reason: `duplicate matrix slot: seed ${SEED} arm treatment`
		});
		expect(mixedJudged.invalid).toContainEqual({
			seed: SEED,
			arm: 'treatment',
			reason: 'injected invalid arm'
		});

		// A slot with no arm at all is missing; a partial matrix can never
		// exit as a silent NO-GO.
		const missingJudged = judgeHarborSelfFunding([
			cloneCompleteArm(SEED, 'control'),
			cloneCompleteArm(SEED, 'treatment')
		]);
		expect(missingJudged.verdict).toBe('INVALID');
		expect(missingJudged.invalid).toContainEqual({
			seed: HARBOR_SEEDS[1]!,
			arm: 'control',
			reason: `missing matrix slot: no arm for seed ${HARBOR_SEEDS[1]} arm control`
		});
		expect(missingJudged.invalid).toContainEqual({
			seed: HARBOR_SEEDS[1]!,
			arm: 'treatment',
			reason: `missing matrix slot: no arm for seed ${HARBOR_SEEDS[1]} arm treatment`
		});

		const unknown: ArmResult = {
			status: 'invalid',
			seed: 999,
			arm: 'control',
			reason: 'unrelated',
			reportsAtFailure: 0
		};
		const unknownJudged = judgeHarborSelfFunding([
			cloneCompleteArm(SEED, 'control'),
			cloneCompleteArm(SEED, 'treatment'),
			unknown
		]);
		expect(unknownJudged.verdict).toBe('INVALID');
		// The invalid-status unknown arm's OWN reason survives the unknown-slot
		// entry instead of being dropped at the continue.
		expect(unknownJudged.invalid).toContainEqual({
			seed: 999,
			arm: 'control',
			reason: 'unknown matrix slot: seed 999 arm control — unrelated'
		});
	});

	it('records a forged non-complete matrix status INVALID instead of throwing', () => {
		const forged = {
			status: 'running',
			seed: SEED,
			arm: 'control'
		} as unknown as ArmResult;
		const arms: ArmResult[] = clonedMatrix();
		arms[0] = forged;

		let judged: HarborJudgment | undefined;
		expect(() => {
			judged = judgeHarborSelfFunding(arms);
		}).not.toThrow();
		expect(judged?.verdict).toBe('INVALID');
		expect(judged?.invalid).toContainEqual({
			seed: SEED,
			arm: 'control',
			reason: `invalid matrix slot: seed ${SEED} arm control`
		});
	});

	it('fails an unexpected warehouse receipt as free provenance', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const mutatedStore = treatment.game.reports[20]!.storeReports[0]!;
		const mutatedProduct = mutatedStore.productReports[0]!;
		mutatedProduct.warehouseUnits = 10;
		addFinalStock(treatment, mutatedStore.storeId, mutatedProduct.productId, 10);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.unexpectedFreeReceipts).toBeGreaterThanOrEqual(10);
		// Warehouse units are ALWAYS subtracted into the pair's free units —
		// also when the same report carries paid imports.
		const bound = pair.treatment.paidStockSalesBounds.find(
			(candidate) =>
				candidate.storeId === mutatedStore.storeId &&
				candidate.productId === mutatedProduct.productId
		);
		expect(bound?.otherFreeUnits).toBeGreaterThanOrEqual(10);
		expect(pair.pass).toBe(false);
		expect(
			pair.failures.some((failure) => failure.includes('unexpected free receipt unit(s)'))
		).toBe(true);
	});

	it('judges an upgrade that granted free units invalid', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.upgrade = { ...treatment.upgrade, grantedUnits: 12 };

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.upgrade.grantedUnits).toBe(12);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			"treatment arm day-62 upgrade granted 12 free unit(s) across the store's products"
		);
		expect(pair.failures).toEqual([]);
	});

	it('lowers the granted pair bound by the upgrade grant and names the grant', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const storeId = treatment.upgrade.storeId;
		const baseline = harborSelfFundingVerdict(
			cloneCompleteArm(SEED, 'control'),
			cloneCompleteArm(SEED, 'treatment')
		);
		const waterBound = baseline.treatment.paidStockSalesBounds.find(
			(bound) => bound.storeId === storeId && bound.productId === 'bottled-water'
		)!;
		treatment.upgrade = {
			...treatment.upgrade,
			grantedUnits: 12,
			grantedUnitsByProduct: [{ productId: 'bottled-water', quantity: 12 }]
		};

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		const granted = pair.treatment.paidStockSalesBounds.find(
			(bound) => bound.storeId === storeId && bound.productId === 'bottled-water'
		)!;
		// The grant is free provenance: it must lower that pair's paid-stock
		// sales bound by exactly the granted units.
		expect(granted.otherFreeUnits).toBe(waterBound.otherFreeUnits + 12);
		expect(granted.lowerBound).toBe(waterBound.lowerBound - 12);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			"treatment arm day-62 upgrade granted 12 free unit(s) across the store's products"
		);
		expect(pair.failures).toEqual([]);
	});

	it('judges unexpected report rows outside the pinned four pairs invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		// An unexpected SKU on a setup store is named per product.
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const mutatedStore = treatment.game.reports[10]!.storeReports[0]!;
		mutatedStore.productReports.push({ ...mutatedStore.productReports[0]!, productId: 'produce' });

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.treatment.unexpectedSkus).toEqual([`${mutatedStore.storeId}/produce`]);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			`treatment arm has unexpected report SKUs outside the pinned pairs: ${mutatedStore.storeId}/produce`
		);
		expect(pair.failures).toEqual([]);

		// A whole store row that is not a setup store is unexpected as
		// `store/*`; none of its product rows fold into any bound.
		const rogue = cloneCompleteArm(SEED, 'treatment');
		const rogueReport = rogue.game.reports[10]!;
		rogueReport.storeReports.push({
			...rogueReport.storeReports[0]!,
			storeId: 'store-99',
			productReports: rogueReport.storeReports[0]!.productReports.map((productReport) => ({
				...productReport
			}))
		});
		const roguePair = harborSelfFundingVerdict(control, rogue);
		expect(roguePair.treatment.unexpectedSkus).toEqual(['store-99/*']);
		expect(
			roguePair.treatment.paidStockSalesBounds.every((bound) => bound.storeId !== 'store-99')
		).toBe(true);
		expect(roguePair.pass).toBe(false);
		expect(roguePair.invalidReasons).toContain(
			'treatment arm has unexpected report SKUs outside the pinned pairs: store-99/*'
		);
		expect(roguePair.failures).toEqual([]);
	});

	it('flags a rogue store row even when its product reports are empty', () => {
		const arms = clonedMatrix();
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		treatment.game.reports[10]!.storeReports.push({
			...treatment.game.reports[10]!.storeReports[0]!,
			storeId: 'rogue',
			productReports: []
		});

		// With no product rows the per-product loop never fires, yet the row
		// itself must be flagged as `rogue/*`.
		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.unexpectedSkus).toEqual(['rogue/*']);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			'treatment arm has unexpected report SKUs outside the pinned pairs: rogue/*'
		);
		expect(pair.failures).toEqual([]);

		// The rogue row makes the evidence invalid even though reports are complete.
		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).not.toEqual([]);
	});

	it('judges a product catalog change across the run invalid, including a disappeared store', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const store = treatment.game.stores[0]!;
		store.products = [...store.products, { ...store.products[0]!, productId: 'produce' }];

		const evidence = summarizeHarborArm(treatment);
		expect(evidence.productCatalogUnchanged).toBe(false);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			'treatment arm store product catalog changed across the run'
		);
		expect(pair.failures).toEqual([]);

		const disappeared = cloneCompleteArm(SEED, 'treatment');
		disappeared.game.stores = disappeared.game.stores.slice(1);
		expect(summarizeHarborArm(disappeared).productCatalogUnchanged).toBe(false);
		const disappearedPair = harborSelfFundingVerdict(
			cloneCompleteArm(SEED, 'control'),
			disappeared
		);
		expect(disappearedPair.invalidReasons).toContain(
			'treatment arm store product catalog changed across the run'
		);
		expect(disappearedPair.failures).toEqual([]);
	});

	it('judges unreported stock movement invalid per store and product', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const storeId = treatment.setup.stores[0]!.id;
		const store = treatment.game.stores.find((candidate) => candidate.id === storeId)!;
		const water = store.products.find((product) => product.productId === 'bottled-water')!;
		water.lots.push({ receivedDay: 63, quantity: 5 });

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(
			pair.invalidReasons.some(
				(reason) =>
					reason.includes(`store ${storeId} bottled-water`) &&
					reason.includes('stock does not balance')
			)
		).toBe(true);
		expect(pair.failures).toEqual([]);
	});

	it('judges a rogue control report row invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		control.game.reports[10]!.storeReports.push({
			...control.game.reports[10]!.storeReports[0]!,
			storeId: 'rogue',
			productReports: []
		});

		const pair = harborSelfFundingVerdict(control, cloneCompleteArm(SEED, 'treatment'));
		expect(pair.invalidReasons).toContain(
			'control arm has unexpected report SKUs outside the pinned pairs: rogue/*'
		);
		expect(pair.failures).toEqual([]);
	});

	it('judges a control catalog change invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		control.game.stores = control.game.stores.slice(1);

		const pair = harborSelfFundingVerdict(control, cloneCompleteArm(SEED, 'treatment'));
		expect(pair.invalidReasons).toContain(
			'control arm store product catalog changed across the run'
		);
		expect(pair.failures).toEqual([]);
	});

	it('judges control upgrade-granted units invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		control.upgrade = { ...control.upgrade, grantedUnits: 3 };

		const pair = harborSelfFundingVerdict(control, cloneCompleteArm(SEED, 'treatment'));
		expect(pair.invalidReasons).toContain(
			"control arm day-62 upgrade granted 3 free unit(s) across the store's products"
		);
		expect(pair.failures).toEqual([]);
	});

	it('fails a rejected day-62 upgrade', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.upgrade = { ...treatment.upgrade, ok: false };

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('day-62 upgrade was rejected');
	});

	it('fails an accepted day-62 upgrade no-op', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.upgrade = {
			...treatment.upgrade,
			changed: false,
			levelAfter: 1,
			cashAfter: treatment.upgrade.cashBefore
		};
		alignReportsAfterUpgradeCash(treatment);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('day-62 upgrade was an accepted no-op');
	});

	it('fails a wrong day-62 upgrade debit', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.upgrade = {
			...treatment.upgrade,
			cashAfter: treatment.upgrade.cashBefore - 7_999
		};
		alignReportsAfterUpgradeCash(treatment);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('day-62 upgrade debit was 7,999, expected exactly 8,000');
	});

	it('judges upgrade cash boundaries that do not match the adjacent reports invalid', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const report61 = treatment.game.reports.find((report) => report.day === 61)!;
		const report62 = treatment.game.reports.find((report) => report.day === 62)!;
		treatment.upgrade = {
			...treatment.upgrade,
			cashBefore: report61.cashAfter + 1,
			cashAfter: report62.cashBefore - 1
		};

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(
			pair.invalidReasons.some(
				(reason) => reason.includes('upgrade cashBefore') && reason.includes('report 61 cashAfter')
			)
		).toBe(true);
		expect(
			pair.invalidReasons.some(
				(reason) => reason.includes('upgrade cashAfter') && reason.includes('report 62 cashBefore')
			)
		).toBe(true);
		expect(pair.failures).toEqual([]);
	});

	it('judges an upgrade receipt recorded on a day other than 62 invalid on either arm', () => {
		const arms = clonedMatrix();
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		// Otherwise a valid real 1→2 transition with the 8,000 debit — but the
		// receipt claims day 61.
		treatment.upgrade = { ...treatment.upgrade, day: 61 };

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			'treatment arm day-62 upgrade receipt records day 61, expected 62'
		);
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');

		const control = cloneCompleteArm(SEED, 'control');
		control.upgrade = { ...control.upgrade, day: 61 };
		const controlPair = harborSelfFundingVerdict(control, cloneCompleteArm(SEED, 'treatment'));
		expect(controlPair.invalidReasons).toContain(
			'control arm day-62 upgrade receipt records day 61, expected 62'
		);
		expect(controlPair.failures).toEqual([]);
	});

	it('judges an upgrade receipt targeting a store other than the founding store invalid', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const foundingStoreId = treatment.setup.stores[0]!.id;
		const secondStoreId = treatment.setup.stores[1]!.id;
		treatment.upgrade = { ...treatment.upgrade, storeId: secondStoreId };

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.invalidReasons).toContain(
			`treatment arm day-62 upgrade receipt targets ${secondStoreId}, expected founding store ${foundingStoreId}`
		);
		expect(pair.failures).toEqual([]);
	});

	it('fails nonpositive days 31-60 operating income', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		for (const report of treatment.game.reports) {
			if (report.day >= 31 && report.day <= 60) report.operatingIncome = 0;
		}

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.operatingIncomeDays31To60).toBe(0);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('criterion 3: days 31-60 operating income 0 is not positive');
	});

	it('judges forged setup receipts that cannot pin four distinct bounds invalid', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const [firstStoreId, secondStoreId] = treatment.setup.stores.map((store) => store.id);

		// Two store rows sharing one id would collapse the four (store, SKU)
		// bounds into two keys. Forge BOTH receipts identically so the duplicate
		// ids are the only defect.
		const duplicated = [
			treatment.setup.stores[0]!,
			{ ...treatment.setup.stores[1]!, id: firstStoreId }
		];
		const dupTreatment = { ...treatment, setup: { ...treatment.setup, stores: duplicated } };
		const dupControl = { ...control, setup: structuredClone(dupTreatment.setup) };
		const dupPair = harborSelfFundingVerdict(dupControl, dupTreatment);
		expect(dupPair.invalidReasons).toContain(
			`treatment arm: setup receipt does not carry two distinct store ids: [${firstStoreId}, ${firstStoreId}]`
		);
		expect(dupPair.failures).toEqual([]);

		// A receipt listing fewer than two stores cannot pin the four pairs.
		const single = [treatment.setup.stores[0]!];
		const singlePair = harborSelfFundingVerdict(
			{ ...control, setup: { ...control.setup, stores: structuredClone(single) } },
			{ ...treatment, setup: { ...treatment.setup, stores: structuredClone(single) } }
		);
		expect(singlePair.invalidReasons).toContain(
			'treatment arm: setup receipt lists 1 store(s), expected 2'
		);
		expect(singlePair.failures).toEqual([]);

		// A missing opening lot is invalid evidence, never a substituted zero
		// bound.
		const lotLess = treatment.setup.stores.map((store) =>
			store.id === secondStoreId
				? { ...store, openingLots: store.openingLots.filter((lot) => lot.productId !== 'snacks') }
				: store
		);
		const lotLessPair = harborSelfFundingVerdict(
			{ ...control, setup: { ...control.setup, stores: structuredClone(lotLess) } },
			{ ...treatment, setup: { ...treatment.setup, stores: structuredClone(lotLess) } }
		);
		expect(lotLessPair.invalidReasons).toContain(
			`treatment arm: setup receipt for store ${secondStoreId} is missing the opening lot for snacks`
		);
		expect(lotLessPair.failures).toEqual([]);
	});

	it('judges duplicate opening lots invalid naming the store and product', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const firstStoreId = treatment.setup.stores[0]!.id;
		// Duplicate store-1's water lot on BOTH receipts so the duplicated lot
		// is the only defect (the setups stay matched).
		const duplicatedStores = treatment.setup.stores.map((store) =>
			store.id === firstStoreId
				? {
						...store,
						openingLots: [
							...store.openingLots,
							{ ...store.openingLots.find((lot) => lot.productId === 'bottled-water')! }
						]
					}
				: store
		);
		const dupTreatment = { ...treatment, setup: { ...treatment.setup, stores: duplicatedStores } };
		const dupControl = { ...control, setup: structuredClone(dupTreatment.setup) };

		const pair = harborSelfFundingVerdict(dupControl, dupTreatment);
		expect(pair.invalidReasons).toContain(
			`treatment arm: setup receipt for store ${firstStoreId} lists 2 opening lots for bottled-water, expected exactly 1`
		);
		// INVALID evidence, not a predicate run: no economic failure is computed.
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding([
			dupControl,
			dupTreatment,
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'control'),
			cloneCompleteArm(HARBOR_SEEDS[1]!, 'treatment')
		]);
		expect(judged.verdict).toBe('INVALID');
	});

	it('judges positive operating income that does not improve on control NO-GO (criterion 3)', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		const treatment = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'treatment'
		)!;
		// Isolation precondition: the treatment's days 31-60 income stays
		// positive on its own (30 reports at 4 each = 120) but no longer
		// improves on its control, whose income is raised above it.
		for (const report of treatment.game.reports) {
			if (report.day >= 31 && report.day <= 60) report.operatingIncome = 4;
		}
		for (const report of control.game.reports) {
			if (report.day >= 31 && report.day <= 60) report.operatingIncome += 1_000_000;
		}

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.invalid).toEqual([]);
		expect(judged.verdict).toBe('NO-GO');
		const pair = judged.pairs.find((candidate) => candidate.seed === SEED)!;
		expect(pair.treatment.operatingIncomeDays31To60).toBe(120);
		expect(pair.treatment.operatingIncomeDays31To60).toBeGreaterThan(0);
		expect(pair.treatment.operatingIncomeDays31To60).toBeLessThanOrEqual(
			pair.control.operatingIncomeDays31To60
		);
		expect(
			pair.failures.some(
				(failure) =>
					failure.startsWith('criterion 3: days 31-60 operating income ') &&
					failure.includes('is not above control')
			)
		).toBe(true);
		expect(pair.failures.some((failure) => failure.includes('is not positive'))).toBe(false);
	});

	it('fails non-improving debt-adjusted cash at 63', () => {
		const control = cloneCompleteArm(SEED, 'control');
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const controlReport63 = control.game.reports.find((report) => report.day === 63)!;
		controlReport63.cashAfter += 1_000_000;
		controlReport63.financingCashFlow += 1_000_000;
		control.game.cash += 1_000_000;

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.pass).toBe(false);
		expect(
			pair.failures.some((failure) => failure.startsWith('criterion 3: debt-adjusted cash at 63 ('))
		).toBe(true);
	});

	it('judges unauthorized control free receipts invalid before the treatment comparison', () => {
		const control = cloneCompleteArm(SEED, 'control');
		control.game.reports[20]!.storeReports[0]!.productReports[0]!.warehouseUnits = 10;

		const pair = harborSelfFundingVerdict(control, cloneCompleteArm(SEED, 'treatment'));
		expect(pair.control.unexpectedFreeReceipts).toBeGreaterThanOrEqual(10);
		expect(pair.invalidReasons).toContain(
			'control arm received 10 unexpected free receipt unit(s) (warehouse or non-paid)'
		);
		expect(pair.failures).toEqual([]);
	});

	it('does not treat a failing control as invalid evidence', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		control.game.finance.loans[0]!.overdueInterest += 500;
		const report30 = control.game.reports.find((report) => report.day === 30)!;
		report30.payrollCost = 0;
		const cashDelta = -10_000 - report30.cashAfter;
		report30.operatingCashFlow += cashDelta;
		report30.cashAfter += cashDelta;
		shiftCashFromClose(control, 31, cashDelta);
		control.upgrade = {
			...control.upgrade,
			cashBefore: control.upgrade.cashBefore + cashDelta,
			cashAfter: control.upgrade.cashAfter + cashDelta
		};

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.invalid).toEqual([]);
		expect(['PASS', 'NO-GO']).toContain(judged.verdict);
	});

	it('adds the upgrade-debit-excluding attribution only when the control did not upgrade, using the actual debit', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const forcedControl = cloneCompleteArm(SEED, 'control');
		forcedControl.upgrade = {
			...forcedControl.upgrade,
			changed: false,
			levelAfter: 1,
			cashAfter: forcedControl.upgrade.cashBefore
		};
		alignReportsAfterUpgradeCash(forcedControl);

		const forcedPair = harborSelfFundingVerdict(forcedControl, treatment);
		const attribution = forcedPair.attributionExcludingUpgradeDebit;
		expect(attribution).toBeDefined();
		// The add-back is the treatment's ACTUAL debit, not a pinned 8,000.
		const actualDebit = treatment.upgrade.cashBefore - treatment.upgrade.cashAfter;
		expect(actualDebit).toBe(8_000);
		const treatmentEvidence = summarizeHarborArm(treatment);
		const controlEvidence = summarizeHarborArm(forcedControl);
		expect(attribution?.treatmentDebtAdjustedCashPlusDebit).toBe(
			treatmentEvidence.debtAdjustedCashAt63! + actualDebit
		);
		expect(attribution?.delta).toBe(
			treatmentEvidence.debtAdjustedCashAt63! + actualDebit - controlEvidence.debtAdjustedCashAt63!
		);

		// A no-op upgrade that debited $0 adds back nothing; a differently
		// debited upgrade adds back its own debit.
		const noDebitControl = cloneCompleteArm(SEED, 'control');
		const noDebitTreatment = cloneCompleteArm(SEED, 'treatment');
		noDebitTreatment.upgrade = {
			...noDebitTreatment.upgrade,
			changed: false,
			levelAfter: 1,
			cashAfter: noDebitTreatment.upgrade.cashBefore
		};
		alignReportsAfterUpgradeCash(noDebitTreatment);
		noDebitControl.upgrade = {
			...noDebitControl.upgrade,
			changed: false,
			levelAfter: 1,
			cashAfter: noDebitControl.upgrade.cashBefore
		};
		alignReportsAfterUpgradeCash(noDebitControl);
		const noDebitPair = harborSelfFundingVerdict(noDebitControl, noDebitTreatment);
		expect(noDebitPair.attributionExcludingUpgradeDebit).toBeDefined();
		expect(noDebitPair.attributionExcludingUpgradeDebit?.treatmentDebtAdjustedCashPlusDebit).toBe(
			noDebitPair.treatment.debtAdjustedCashAt63!
		);
		const otherDebitTreatment = cloneCompleteArm(SEED, 'treatment');
		otherDebitTreatment.upgrade = {
			...otherDebitTreatment.upgrade,
			cashAfter: otherDebitTreatment.upgrade.cashBefore - 7_999
		};
		alignReportsAfterUpgradeCash(otherDebitTreatment);
		const otherDebitPair = harborSelfFundingVerdict(forcedControl, otherDebitTreatment);
		expect(
			otherDebitPair.attributionExcludingUpgradeDebit?.treatmentDebtAdjustedCashPlusDebit
		).toBe(otherDebitPair.treatment.debtAdjustedCashAt63! + 7_999);

		// On the real run: present iff the control's upgrade was not a real transition.
		const realPair = judgeHarborSelfFunding(realMatrix()).pairs.find(
			(candidate) => candidate.seed === SEED
		)!;
		if (realPair.control.upgrade.changed) {
			expect(realPair.attributionExcludingUpgradeDebit).toBeUndefined();
		} else {
			expect(realPair.attributionExcludingUpgradeDebit).toBeDefined();
		}

		// The attribution prints as its OWN labelled section, separate from the
		// verdict table, and names the actual debit.
		const judged = judgeHarborSelfFunding([forcedControl, treatment]);
		const attributionText = formatHarborSelfFundingAttribution(judged);
		expect(attributionText).toContain(`attribution seed ${SEED}`);
		expect(attributionText).toContain('actual upgrade debit 8,000');
		const table = formatHarborSelfFundingTable(judged);
		expect(table).not.toContain('attribution');
	});

	it('prints the pair verdict only on treatment rows', () => {
		const judged = judgeHarborSelfFunding(clonedMatrix());
		const rows = formatHarborSelfFundingTable(judged).split('\n');
		const controlRow = rows.find((row) => row.startsWith(`| ${SEED} | control |`))!;
		const treatmentRow = rows.find((row) => row.startsWith(`| ${SEED} | treatment |`))!;

		expect(controlRow.split('|')[3]?.trim()).toBe('—');
		expect(treatmentRow.split('|')[3]?.trim()).toBe('pass');
	});

	it('aggregates synthetic pair verdicts without any live economic result', () => {
		/** Synthetic pair verdict: `aggregateHarborVerdict` reads only `pass`. */
		function syntheticPair(seed: number, pass: boolean): PairVerdict {
			return {
				seed,
				pass,
				failures: pass ? [] : ['synthetic predicate failure'],
				invalidReasons: [],
				control: {} as unknown as ArmEvidence,
				treatment: {} as unknown as ArmEvidence
			};
		}

		// Two passing pinned pairs and no invalid reasons ⇒ PASS.
		expect(
			aggregateHarborVerdict(
				[syntheticPair(HARBOR_SEEDS[0], true), syntheticPair(HARBOR_SEEDS[1], true)],
				[]
			)
		).toBe('PASS');
		// Any failing pinned pair ⇒ NO-GO (a valid economic result, never a suite failure).
		expect(
			aggregateHarborVerdict(
				[syntheticPair(HARBOR_SEEDS[0], true), syntheticPair(HARBOR_SEEDS[1], false)],
				[]
			)
		).toBe('NO-GO');
		// Empty, partial and duplicate matrices are missing evidence, never PASS/NO-GO.
		expect(aggregateHarborVerdict([], [])).toBe('INVALID');
		expect(aggregateHarborVerdict([syntheticPair(HARBOR_SEEDS[0], true)], [])).toBe('INVALID');
		expect(
			aggregateHarborVerdict(
				[syntheticPair(HARBOR_SEEDS[0], true), syntheticPair(HARBOR_SEEDS[0], true)],
				[]
			)
		).toBe('INVALID');
		// Any invalid reason ⇒ INVALID, even when every pair passes.
		expect(
			aggregateHarborVerdict(
				[syntheticPair(HARBOR_SEEDS[0], true), syntheticPair(HARBOR_SEEDS[1], true)],
				['bad evidence']
			)
		).toBe('INVALID');
	});

	it('judges the real four-arm matrix PASS or NO-GO, never INVALID', () => {
		const judged = judgeHarborSelfFunding(realMatrix());
		expect(judged.invalid).toEqual([]);
		expect(judged.pairs.map((pair) => pair.seed)).toEqual([...HARBOR_SEEDS]);
		expect(['PASS', 'NO-GO']).toContain(judged.verdict);
	});

	it('prints the verdict, table and attribution and returns success from main', () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const arms = clonedMatrix();
		const judged = judgeHarborSelfFunding(arms);

		expect(judged.verdict).not.toBe('INVALID');
		expect(main(arms)).toBe(0);
		expect(log.mock.calls.map(([message]) => message)).toEqual(expectedMainLogCalls(judged));
		expect(error).not.toHaveBeenCalled();
	});

	it('prints invalid reasons to stderr and returns nonzero from main', () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const arms: ArmResult[] = clonedMatrix();
		arms[1] = {
			status: 'invalid',
			seed: SEED,
			arm: 'treatment',
			reason: 'injected invalid arm',
			reportsAtFailure: 0
		};
		const judged = judgeHarborSelfFunding(arms);

		expect(judged.verdict).toBe('INVALID');
		expect(main(arms)).toBe(1);
		expect(log.mock.calls.map(([message]) => message)).toEqual(expectedMainLogCalls(judged));
		expect(error.mock.calls.map(([message]) => message)).toEqual(
			judged.invalid.map(
				(entry) =>
					`harbor-self-funding INVALID: seed ${entry.seed} arm ${entry.arm}: ${entry.reason}`
			)
		);
	});

	it('prints nothing when imported as a module', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		vi.resetModules();
		const imported = await import('./harborSelfFunding');

		expect(imported.main).not.toBe(main);
		expect(log).not.toHaveBeenCalled();
		expect(error).not.toHaveBeenCalled();
	});

	it('maps the verdict to the CLI exit code', () => {
		expect(exitCodeFor('PASS')).toBe(0);
		expect(exitCodeFor('GO')).toBe(0);
		expect(exitCodeFor('NO-GO')).toBe(0);
		expect(exitCodeFor('INVALID')).toBe(1);
	});
});

describe('HPA-1091 diagnostic core mode boundaries (Task 2)', () => {
	const SEED = HARBOR_SEEDS[0]!;

	function cloneCompleteArm(seed: number, arm: HarborArm): HarborCompleteArm {
		const result = realMatrix().find(
			(candidate) => candidate.seed === seed && candidate.arm === arm
		);
		expect(result?.status).toBe('complete');
		return structuredClone(result) as HarborCompleteArm;
	}

	/**
	 * Real two-store no-upgrade evidence, run once per seed and cloned for each
	 * mutation test. Unlike the historical treatment arm, no store reaches level 2.
	 */
	const noUpgradeLiveArms = new Map<number, HarborDiagnosticCompleteArm<HarborArm>>();
	function noUpgradeArm(seed: number): HarborDiagnosticCompleteArm<HarborArm> {
		let arm = noUpgradeLiveArms.get(seed);
		if (!arm) {
			const result = runHarborDiagnosticArm<HarborArm>({
				seed,
				arm: 'treatment',
				setup: openSecondHarborStore,
				expectedStoreCount: 2,
				applyTargets: true,
				validateTargetReadback: true,
				upgradeDay: null
			});
			expect(result.status, result.status === 'invalid' ? result.reason : '').toBe('complete');
			arm = result as HarborDiagnosticCompleteArm<HarborArm>;
			noUpgradeLiveArms.set(seed, arm);
		}
		return structuredClone(arm);
	}

	it('sets up the one-store arm as a fully staffed founding store on the shared receipt', () => {
		const founded = createFoundingGame('convenience', SEED).game;
		const { game, receipt } = setupSingleHarborStore(founded, SEED);

		expect(game.day).toBe(1);
		expect(game.reports).toHaveLength(0);
		expect(game.stores).toHaveLength(1);
		const staffing = summarizeStoreStaffing(game, game.stores[0]!);
		expect(staffing.shortage).toEqual({ manager: 0, general: 0 });
		expect(staffing.coverage).toBe(100);
		expect(receipt.day).toBe(1);
		expect(receipt.cashAfter).toBe(game.cash);
		expect(receipt.debit).toBe(founded.cash - game.cash);
		expect(receipt.stores).toHaveLength(1);
		expect(receipt.stores[0]!.tileId).toBe(founded.stores[0]!.tileId);
		expect(receipt.monthlyPayroll).toBe(calculateMonthlyPayroll(game.staff));
		expect(receipt.loans).toHaveLength(1);
		expect(receipt.loans[0]!.purpose).toBe('founding');

		// Founding identity is compared from the existing receipt fields only
		// (debit + cashAfter, stores[0].tileId, founding loan) and matches the
		// two-store setup for the same seed.
		const twoStore = openSecondHarborStore(createFoundingGame('convenience', SEED).game, SEED);
		expect(
			foundingIdentityReasons(
				harborFoundingIdentity(twoStore.receipt),
				harborFoundingIdentity(receipt)
			)
		).toEqual([]);
		const identity = harborFoundingIdentity(receipt);
		expect(
			foundingIdentityReasons(identity, { ...identity, foundingCash: identity.foundingCash + 1 })
		).toEqual([
			`founding cash ${formatMoney(identity.foundingCash + 1)} does not match ${formatMoney(identity.foundingCash)}`
		]);
	});

	it('rejects a declared store count that disagrees with the setup', () => {
		const tooFew = runHarborDiagnosticArm({
			seed: SEED,
			arm: 'one',
			setup: openSecondHarborStore,
			expectedStoreCount: 1,
			applyTargets: true,
			upgradeDay: null
		});
		expect(tooFew.status).toBe('invalid');
		if (tooFew.status === 'invalid') {
			expect(tooFew.reportsAtFailure).toBe(0);
			expect(tooFew.reason).toBe('setup produced 2 store(s) and a 2-store receipt, expected 1');
		}

		const tooMany = runHarborDiagnosticArm({
			seed: SEED,
			arm: 'two',
			setup: setupSingleHarborStore,
			expectedStoreCount: 2,
			applyTargets: true,
			upgradeDay: null
		});
		expect(tooMany.status).toBe('invalid');
		if (tooMany.status === 'invalid') {
			expect(tooMany.reportsAtFailure).toBe(0);
			expect(tooMany.reason).toBe('setup produced 1 store(s) and a 1-store receipt, expected 2');
		}

		// The summarizer honours the declared count on forged evidence too.
		const declaredOne = summarizeHarborDiagnosticArm(noUpgradeArm(SEED), {
			expectedStoreCount: 1,
			expectUpgrade: false
		});
		expect(declaredOne.invalidReasons).toContain('setup receipt lists 2 store(s), expected 1');
		expect(declaredOne.invalidReasons).toContain('day-1 state holds 2 store(s), expected 1');
	});

	it('rejects a wrong store count before the first tick even with an upgrade scheduled', () => {
		const result = runHarborDiagnosticArm({
			seed: SEED,
			arm: 'control',
			setup: setupSingleHarborStore,
			expectedStoreCount: 2,
			applyTargets: false,
			upgradeDay: 62
		});

		expect(result.status).toBe('invalid');
		if (result.status !== 'invalid') return;
		expect(result.reason).toBe('setup produced 1 store(s) and a 1-store receipt, expected 2');
		expect(result.reportsAtFailure).toBe(0);
	});

	it('keeps a required missing upgrade INVALID and rejects a no-upgrade receipt', () => {
		const unupgraded = noUpgradeArm(SEED);

		const required = summarizeHarborDiagnosticArm(unupgraded, {
			expectedStoreCount: 2,
			expectUpgrade: true
		});
		expect(required.invalidReasons).toContain('missing upgrade receipt');

		// The same repaired evidence is valid in no-upgrade mode.
		const noUpgrade = summarizeHarborDiagnosticArm(unupgraded, {
			expectedStoreCount: 2,
			expectUpgrade: false
		});
		expect(noUpgrade.invalidReasons).toEqual([]);
		expect(noUpgrade.upgrade).toBeUndefined();

		// An unexpected receipt is INVALID through the shared validity helper,
		// never silently tolerated.
		const unexpectedReceipt = summarizeHarborDiagnosticArm(
			{ ...unupgraded, upgrade: cloneCompleteArm(SEED, 'treatment').upgrade },
			{ expectedStoreCount: 2, expectUpgrade: false }
		);
		expect(unexpectedReceipt.invalidReasons).toEqual([]);
		expect(
			armValidityReasons(unexpectedReceipt, {
				role: 'two-store',
				upgradeDay: null,
				freeReceiptsInvalid: true,
				catalogComparable: true
			})
		).toContain('two-store arm carries an unexpected upgrade receipt on day 62');
	});

	it('rejects upgraded stores in no-upgrade evidence', () => {
		const upgraded = noUpgradeArm(SEED);
		const finalStore = upgraded.game.stores[0]!;
		finalStore.level = 2;
		expect(
			summarizeHarborDiagnosticArm(upgraded, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(
			`final store ${finalStore.id} is level ${finalStore.level}, expected 1 in no-upgrade mode`
		);

		const day1Upgraded = noUpgradeArm(SEED);
		const day1Store = day1Upgraded.day1.stores[0]!;
		day1Store.level = 2;
		expect(
			summarizeHarborDiagnosticArm(day1Upgraded, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(`day-1 store ${day1Store.id} is level 2, expected 1 in no-upgrade mode`);
	});

	it('keeps the day-1 target expectation independent of no-upgrade mode', () => {
		const untargeted = noUpgradeArm(SEED);
		delete untargeted.targets;
		for (const store of untargeted.day1.stores) {
			for (const product of store.products) {
				if (product.productId !== 'bottled-water' && product.productId !== 'snacks') continue;
				product.reorderThreshold = 1;
				product.targetStock = 1;
			}
			store.stockHealth = calculateStockHealth(store.products);
		}

		const withoutTargets = summarizeHarborDiagnosticArm(untargeted, {
			expectedStoreCount: 2,
			expectUpgrade: false,
			expectTargets: false
		});
		expect(withoutTargets.invalidReasons).toEqual([]);

		const withTargets = summarizeHarborDiagnosticArm(untargeted, {
			expectedStoreCount: 2,
			expectUpgrade: false,
			expectTargets: true
		});
		expect(
			withTargets.invalidReasons.some((reason) => reason.startsWith('day-1 target for '))
		).toBe(true);
	});

	it('keeps the day-1 target expectation independent of the upgrade schedule', () => {
		const upgraded = cloneCompleteArm(SEED, 'treatment');
		const store = upgraded.day1.stores[0]!;
		const product = store.products.find((candidate) => candidate.productId === 'bottled-water')!;
		product.reorderThreshold = 1;
		product.targetStock = 1;
		store.stockHealth = calculateStockHealth(store.products);

		const withoutTargets = summarizeHarborDiagnosticArm(upgraded, {
			expectedStoreCount: 2,
			expectUpgrade: true,
			expectTargets: false
		});
		expect(withoutTargets.invalidReasons).toEqual([]);

		const withTargets = summarizeHarborDiagnosticArm(upgraded, {
			expectedStoreCount: 2,
			expectUpgrade: true,
			expectTargets: true
		});
		expect(withTargets.invalidReasons).toContain(
			`day-1 target for ${store.id}/bottled-water is 1/1, expected 450/450`
		);
	});

	it('does not invent a catalog change when the day-1 snapshot is missing', () => {
		const noDay1 = {
			...noUpgradeArm(SEED),
			day1: undefined
		} as unknown as HarborDiagnosticCompleteArm<HarborArm>;
		const evidence = summarizeHarborDiagnosticArm(noDay1, {
			expectedStoreCount: 2,
			expectUpgrade: false
		});

		expect(evidence.invalidReasons).toContain('missing day-1 snapshot');
		const reasons = armValidityReasons(evidence, {
			role: 'two-store',
			upgradeDay: null,
			freeReceiptsInvalid: true,
			catalogComparable: true
		});
		expect(reasons.some((reason) => reason.includes('missing day-1 snapshot'))).toBe(true);
		expect(reasons).not.toContain('two-store arm store product catalog changed across the run');
	});

	it('validates the actual target readback and grants no stock', () => {
		const opened = openSecondHarborStore(createFoundingGame('convenience', SEED).game, SEED).game;
		const targeted = applyHarborStockTargets(opened, 2);

		expect(targetStateReasons(opened, targeted)).toEqual([]);
		// Only the eight pinned target fields moved: stock quantities and the
		// native health derivation are what the readback claims.
		for (const store of targeted.stores) {
			const before = opened.stores.find((candidate) => candidate.id === store.id)!;
			expect(store.products.map((product) => getStoreProductStock(product))).toEqual(
				before.products.map((product) => getStoreProductStock(product))
			);
			expect(store.stockHealth).toBe(calculateStockHealth(store.products));
		}

		const firstStoreId = targeted.stores[0]!.id;
		const wrongTarget = structuredClone(targeted);
		wrongTarget.stores[0]!.products.find(
			(product) => product.productId === 'bottled-water'
		)!.targetStock = 449;
		expect(targetStateReasons(opened, wrongTarget)).toContain(
			`target readback for ${firstStoreId}/bottled-water is 450/449, expected 450/450`
		);

		const missingSku = structuredClone(targeted);
		missingSku.stores[0]!.products = missingSku.stores[0]!.products.filter(
			(product) => product.productId !== 'snacks'
		);
		missingSku.stores[0]!.stockHealth = calculateStockHealth(missingSku.stores[0]!.products);
		expect(targetStateReasons(opened, missingSku)).toContain(
			`target readback for ${firstStoreId}/snacks is missing, expected 400/400`
		);

		const wrongHealth = structuredClone(targeted);
		wrongHealth.stores[0]!.stockHealth += 1;
		expect(
			targetStateReasons(opened, wrongHealth).some((reason) => reason.includes('stockHealth'))
		).toBe(true);

		const granted = structuredClone(targeted);
		granted.stores[0]!.products[0]!.lots[0]!.quantity += 1;
		expect(targetStateReasons(opened, granted)).toContain(
			'target commands changed state outside the pinned target/stockHealth fields'
		);
	});

	it('requires strict cash continuity only in no-upgrade mode', () => {
		const evidence = summarizeHarborDiagnosticArm(noUpgradeArm(SEED), {
			expectedStoreCount: 2,
			expectUpgrade: false
		});
		expect(evidence.reportsComplete).toBe(true);
		expect(evidence.invalidReasons).toEqual([]);
		expect(evidence.operatingCashFlowDays31To60).toBe(
			noUpgradeArm(SEED)
				.game.reports.filter((report) => report.day >= 31 && report.day <= 60)
				.reduce((total, report) => total + report.operatingCashFlow, 0)
		);
		expect(evidence.totalOperatingCashFlow).toBe(
			noUpgradeArm(SEED).game.reports.reduce((total, report) => total + report.operatingCashFlow, 0)
		);
		expect(evidence.totalFinancingCashFlow).toBe(
			noUpgradeArm(SEED).game.reports.reduce((total, report) => total + report.financingCashFlow, 0)
		);

		const setupCashAfter = noUpgradeArm(SEED).setup.cashAfter;
		const brokenFirst = noUpgradeArm(SEED);
		brokenFirst.game.reports[0]!.cashBefore += 1;
		expect(
			summarizeHarborDiagnosticArm(brokenFirst, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(
			`cash continuity: setup cashAfter ${formatMoney(setupCashAfter)} does not match report 1 cashBefore ${formatMoney(brokenFirst.game.reports[0]!.cashBefore)}`
		);

		const brokenDay = noUpgradeArm(SEED);
		const report40 = brokenDay.game.reports.find((report) => report.day === 40)!;
		const report39 = brokenDay.game.reports.find((report) => report.day === 39)!;
		report40.cashBefore += 1;
		expect(
			summarizeHarborDiagnosticArm(brokenDay, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(
			`cash continuity: report 40 cashBefore ${formatMoney(report40.cashBefore)} does not match report 39 cashAfter ${formatMoney(report39.cashAfter)}`
		);

		const brokenFinal = noUpgradeArm(SEED);
		brokenFinal.game.cash += 1;
		const report63 = brokenFinal.game.reports.find((report) => report.day === 63)!;
		expect(
			summarizeHarborDiagnosticArm(brokenFinal, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(
			`cash continuity: final state cash ${formatMoney(brokenFinal.game.cash)} does not match report 63 cashAfter ${formatMoney(report63.cashAfter)}`
		);

		// Historical mode keeps its upgrade boundary checks and accepts the
		// legitimate day-62 cash step instead of flagging continuity.
		expect(
			summarizeHarborDiagnosticArm(cloneCompleteArm(SEED, 'treatment'), {
				expectedStoreCount: 2,
				expectUpgrade: true
			}).invalidReasons
		).toEqual([]);
	});

	it('pins the complete legacy reason array for a count-wrong two-store arm', () => {
		// One receipt-store removed from the setup receipt of a real two-store
		// no-upgrade arm. The day-one receipt count and distinct-id checks must
		// fire exactly once, in the historical order, before the day-1
		// snapshot mismatch — no duplicated reasons.
		const arm = noUpgradeArm(SEED);
		const ids = arm.setup.stores.map((store) => store.id);
		arm.setup.stores = [arm.setup.stores[0]!];
		const evidence = summarizeHarborDiagnosticArm(arm, {
			expectedStoreCount: 2,
			expectUpgrade: false
		});
		expect(evidence.invalidReasons).toEqual([
			`setup receipt lists 1 store(s), expected 2`,
			`setup receipt does not carry two distinct store ids: [${ids[0]}]`,
			`day-1 store ids [${ids.join(', ')}] do not match setup receipt [${ids[0]}]`
		]);
	});

	it('reconciles terminal cash with founding cash, direct debits and stated flows', () => {
		// A stated flow that disagrees with the cash movement must invalidate
		// the evidence: the terminal close no longer equals founding cash −
		// direct debits + cumulative operating + financing cash flow.
		const arm = noUpgradeArm(SEED);
		arm.game.reports.find((report) => report.day === 41)!.operatingCashFlow += 500;
		const evidence = summarizeHarborDiagnosticArm(arm, {
			expectedStoreCount: 2,
			expectUpgrade: false
		});
		let reconciliationCash = arm.setup.cashAfter;
		let totalOperating = 0;
		let totalFinancing = 0;
		for (const report of arm.game.reports) {
			reconciliationCash += report.operatingCashFlow + report.financingCashFlow;
			totalOperating += report.operatingCashFlow;
			totalFinancing += report.financingCashFlow;
		}
		const terminal = arm.game.reports.find((report) => report.day === 63)!.cashAfter;
		const report41 = arm.game.reports.find((report) => report.day === 41)!;
		const expectedClose41 =
			report41.cashBefore + report41.operatingCashFlow + report41.financingCashFlow;
		expect(evidence.invalidReasons).toEqual([
			`cash reconciliation: report 41 cashAfter ${formatMoney(report41.cashAfter)} does not equal cashBefore ${formatMoney(report41.cashBefore)} + operating cash flow ${formatMoney(report41.operatingCashFlow)} + financing cash flow ${formatMoney(report41.financingCashFlow)} (expected ${formatMoney(expectedClose41)})`,
			`cash continuity: terminal cash ${formatMoney(terminal)} does not equal founding cash ${formatMoney(arm.setup.debit + arm.setup.cashAfter)} - total direct debits ${formatMoney(arm.setup.debit)} + operating cash flow ${formatMoney(totalOperating)} + financing cash flow ${formatMoney(totalFinancing)} (expected ${formatMoney(reconciliationCash)})`
		]);
	});

	it('reconciles every close before using its stated cash flow', () => {
		// Move 100 of stated operating cash flow from close 60 to close 61
		// without touching cash balances: the full-run sum and terminal
		// reconciliation are unchanged, so only per-close reconciliation can
		// catch the malformed evidence.
		const arm = noUpgradeArm(SEED);
		const report60 = arm.game.reports.find((report) => report.day === 60)!;
		const report61 = arm.game.reports.find((report) => report.day === 61)!;
		report60.operatingCashFlow -= 100;
		report61.operatingCashFlow += 100;
		const evidence = summarizeHarborDiagnosticArm(arm, {
			expectedStoreCount: 2,
			expectUpgrade: false
		});
		const reasonFor = (report: typeof report60) => {
			const expected = report.cashBefore + report.operatingCashFlow + report.financingCashFlow;
			return `cash reconciliation: report ${report.day} cashAfter ${formatMoney(report.cashAfter)} does not equal cashBefore ${formatMoney(report.cashBefore)} + operating cash flow ${formatMoney(report.operatingCashFlow)} + financing cash flow ${formatMoney(report.financingCashFlow)} (expected ${formatMoney(expected)})`;
		};
		expect(evidence.invalidReasons).toEqual([reasonFor(report60), reasonFor(report61)]);
	});

	it('formats a rounded zero delta without negative zero', () => {
		expect(formatSignedDelta(-0)).toBe('0');
		expect(formatSignedDelta(-0.4)).toBe('0');
	});

	it('validates each day-1 store tile and the complete product set against the receipt', () => {
		const storeId = noUpgradeArm(SEED).day1.stores[0]!.id;
		const receiptTileId = noUpgradeArm(SEED).setup.stores.find(
			(entry) => entry.id === storeId
		)!.tileId;

		// A store moved to a different tile than the setup receipt records.
		const changedTile = noUpgradeArm(SEED);
		changedTile.day1.stores.find((candidate) => candidate.id === storeId)!.tileId =
			`${receiptTileId}-moved`;
		expect(
			summarizeHarborDiagnosticArm(changedTile, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(
			`day-1 store ${storeId} is on tile ${receiptTileId}-moved, setup receipt records ${receiptTileId}`
		);

		// An extra day-1 SKU the setup receipt never recorded.
		const extraProduct = noUpgradeArm(SEED);
		const extraStore = extraProduct.day1.stores.find((candidate) => candidate.id === storeId)!;
		const unrecorded = {
			...structuredClone(extraStore.products[0]!),
			productId: 'produce' as const
		};
		extraStore.products.push(unrecorded);
		expect(
			summarizeHarborDiagnosticArm(extraProduct, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(
			`day-1 store ${storeId} has SKU produce (stock ${getStoreProductStock(unrecorded)}) that the setup receipt does not record`
		);

		// The other direction: a recorded setup SKU missing from the day-1 state.
		const missingProduct = noUpgradeArm(SEED);
		const missingStore = missingProduct.day1.stores.find((candidate) => candidate.id === storeId)!;
		missingStore.products = missingStore.products.filter(
			(product) => product.productId !== 'snacks'
		);
		expect(
			summarizeHarborDiagnosticArm(missingProduct, {
				expectedStoreCount: 2,
				expectUpgrade: false
			}).invalidReasons
		).toContain(`day-1 store ${storeId} is missing setup SKU snacks`);
	});
});
