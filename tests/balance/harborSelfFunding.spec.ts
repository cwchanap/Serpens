/**
 * HPA-1147 Harbor self-funding Task 1 pins: real-runtime matched-start and
 * fixed-run checks over the two declared seeds, through the native engine
 * transitions only (`createFoundingGame`, `applyGameCommand`, the harness in
 * `./harborSelfFunding`). Silent on success; every assertion runs against
 * native helpers (`calculateStockHealth`, `getStoreUpgradeCost`), never a
 * copied formula.
 */
import { describe, expect, it } from 'vitest';
import { getTileById } from '$lib/game/city';
import { getLifetimeRepaymentHistory, getTotalAmountDue } from '$lib/game/finance';
import { getStoreUpgradeCost } from '$lib/game/leveling';
import { calculateStockHealth, getStoreProductStock } from '$lib/game/stock';
import { getExpansionSetupCost } from '$lib/game/state';
import { calculateMonthlyPayroll, summarizeStoreStaffing } from '$lib/game/staffing';
import type { DailyProductReport, GameState } from '$lib/game/types';
import { createFoundingGame } from './bots';
import {
	HARBOR_SEEDS,
	applyHarborStockTargets,
	diffGameStateLeaves,
	formatHarborSelfFundingAttribution,
	formatHarborSelfFundingTable,
	harborSelfFundingVerdict,
	judgeHarborSelfFunding,
	openSecondHarborStore,
	runHarborSelfFundingArm,
	runHarborSelfFundingMatrix,
	summarizeHarborArm,
	type ArmResult,
	type HarborArm,
	type HarborCompleteArm
} from './harborSelfFunding';

const HARBOR_RUN_DAYS = 63;

/** Pinned treatment protocol: water 450/450, snacks 400/400 in both stores. */
const TREATMENT_TARGETS: Record<string, number> = {
	'bottled-water': 450,
	snacks: 400
};

function expectedMatchedDiffPaths(game: GameState): string[] {
	const paths: string[] = [];
	game.stores.forEach((store, storeIndex) => {
		store.products.forEach((product, productIndex) => {
			if (product.productId in TREATMENT_TARGETS) {
				paths.push(`stores.${storeIndex}.products.${productIndex}.reorderThreshold`);
				paths.push(`stores.${storeIndex}.products.${productIndex}.targetStock`);
			}
		});
		paths.push(`stores.${storeIndex}.stockHealth`);
	});
	return paths.sort();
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

describe('HPA-1147 Harbor self-funding matched start', () => {
	it('never treats an empty array as an empty object when diffing leaves', () => {
		const withArray = { logistics: { recurringRoutes: [] } } as unknown as GameState;
		const withObject = { logistics: { recurringRoutes: {} } } as unknown as GameState;
		expect(diffGameStateLeaves(withArray, withObject)).toHaveLength(1);
		expect(diffGameStateLeaves(withArray, withArray)).toHaveLength(0);
	});

	it('diffs absent-vs-undefined keys and same-key arrays of different lengths', () => {
		// An own key set to `undefined` is not the same shape as an absent key.
		const explicitUndefined = { day: undefined } as unknown as GameState;
		const absentKey = {} as unknown as GameState;
		expect(diffGameStateLeaves(explicitUndefined, absentKey)).toHaveLength(1);
		expect(diffGameStateLeaves(absentKey, explicitUndefined)).toHaveLength(1);

		// Identical own keys, different lengths: only the length check can tell
		// (a trailing hole adds length without adding a key).
		const trailingHole: unknown[] = [1];
		trailingHole.length = 2;
		const dense = [1];
		const withTrailingHole = { reports: trailingHole } as unknown as GameState;
		const withDense = { reports: dense } as unknown as GameState;
		expect(diffGameStateLeaves(withTrailingHole, withDense)).toHaveLength(1);
		expect(diffGameStateLeaves(withDense, withTrailingHole)).toHaveLength(1);
	});

	it('does not equalize array holes with undefined entries or non-index array keys', () => {
		// A hole is an absent index, not an own key set to `undefined`.
		const holed: unknown[] = [];
		holed.length = 2;
		holed[1] = 1;
		const explicitUndefined = [undefined, 1];
		const withHole = { reports: holed } as unknown as GameState;
		const withUndefined = { reports: explicitUndefined } as unknown as GameState;
		expect(diffGameStateLeaves(withHole, withUndefined)).toHaveLength(1);
		expect(diffGameStateLeaves(withUndefined, withHole)).toHaveLength(1);
		// Equal shapes still diff to zero.
		expect(diffGameStateLeaves(withHole, withHole)).toHaveLength(0);
		expect(diffGameStateLeaves(withUndefined, withUndefined)).toHaveLength(0);

		// Non-index own keys on arrays are part of the shape.
		const marked = Object.assign([], { marker: 1 }) as unknown[];
		const withMarker = { reports: marked } as unknown as GameState;
		const withPlain = { reports: [] } as unknown as GameState;
		expect(diffGameStateLeaves(withMarker, withPlain)).toHaveLength(1);
		expect(diffGameStateLeaves(withPlain, withMarker)).toHaveLength(1);
	});

	for (const seed of HARBOR_SEEDS) {
		it(`keeps control and treatment matched except the pinned target leaves for seed ${seed}`, () => {
			const foundedA = createFoundingGame('convenience', seed).game;
			const foundedB = createFoundingGame('convenience', seed).game;
			expect(foundedB).toEqual(foundedA);

			const control = openSecondHarborStore(foundedA, seed).game;
			const treatmentBeforeTargets = openSecondHarborStore(foundedB, seed).game;
			// Before edits: identical matched snapshots.
			expect(diffGameStateLeaves(control, treatmentBeforeTargets)).toEqual([]);

			const treatment = applyHarborStockTargets(treatmentBeforeTargets);
			const diffs = diffGameStateLeaves(control, treatment);
			expect(diffs.map((diff) => diff.path).sort()).toEqual(expectedMatchedDiffPaths(control));

			for (const diff of diffs) {
				if (diff.path.endsWith('.reorderThreshold') || diff.path.endsWith('.targetStock')) {
					const parent = diff.path.slice(0, diff.path.lastIndexOf('.'));
					const product = parent
						.split('.')
						.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], control) as {
						productId: string;
					};
					expect(diff.treatment).toBe(TREATMENT_TARGETS[product.productId]!);
				}
			}

			// stockHealth is the native helper's value in each arm.
			for (const arm of [control, treatment]) {
				for (const store of arm.stores) {
					expect(store.stockHealth).toBe(calculateStockHealth(store.products));
				}
			}
		});
	}
});

describe('HPA-1147 Harbor self-funding fixed run', () => {
	it('completes the fixed-order matrix with in-order reports and native upgrade receipts', () => {
		const results = runHarborSelfFundingMatrix();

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

	/** The real fixed matrix, executed exactly once and shared by every test. */
	let matrixMemo: ArmResult[] | undefined;
	function realMatrix(): ArmResult[] {
		matrixMemo ??= runHarborSelfFundingMatrix();
		return matrixMemo;
	}

	function cloneCompleteArm(seed: number, arm: HarborArm): HarborCompleteArm {
		const result = realMatrix().find(
			(candidate) => candidate.seed === seed && candidate.arm === arm
		);
		expect(result?.status).toBe('complete');
		return structuredClone(result) as HarborCompleteArm;
	}

	/** All four real arms, deep-cloned and ready for focused mutations. */
	function clonedMatrix(): HarborCompleteArm[] {
		return HARBOR_SEEDS.flatMap((seed) =>
			(['control', 'treatment'] as const).map((arm) => cloneCompleteArm(seed, arm))
		);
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
	function zeroPairSales(arm: HarborCompleteArm, storeId: string, productId: string): void {
		for (const productReport of productReportsFor(arm, storeId, productId)) {
			productReport.unitsSold = 0;
		}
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
		expect(evidence.terminalArrears).toBe(
			arm.game.finance.loans.some((loan) => loan.overdueInterest > 0 || loan.overduePrincipal > 0)
		);
		expect(evidence.newPrincipalBorrowed).toBe(
			arm.game.reports
				.filter((report) => report.day > 1)
				.reduce((total, report) => total + report.principalBorrowed, 0)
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

		// First paid order is the earliest report entry with imported units.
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
			.find((entry) => entry.productReport.importedUnits > 0);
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

	it('judges the real four-arm matrix to PASS or NO-GO on complete evidence', () => {
		const results = realMatrix();
		expect(results.map((result) => [result.seed, result.arm])).toEqual(
			HARBOR_SEEDS.flatMap((seed) => [
				[seed, 'control' as const],
				[seed, 'treatment' as const]
			])
		);
		for (const result of results) {
			expect(result.status, result.status === 'invalid' ? result.reason : '').toBe('complete');
			if (result.status === 'complete') {
				expect(result.game.reports.map((report) => report.day)).toEqual(
					Array.from({ length: HARBOR_RUN_DAYS }, (_, index) => index + 1)
				);
			}
		}

		const judged = judgeHarborSelfFunding(results);
		expect(judged.invalid).toEqual([]);
		expect(judged.pairs.map((pair) => pair.seed)).toEqual([...HARBOR_SEEDS]);
		expect(['PASS', 'NO-GO']).toContain(judged.verdict);
		if (judged.verdict === 'PASS') {
			expect(judged.pairs.every((pair) => pair.pass)).toBe(true);
		}
	});

	// Counts `length`/`Symbol.iterator` reads on a proxied `game.reports` —
	// numeric index reads pass through uncounted, so the counter tracks whole
	// report traversals, not element lookups.
	function countedReportsArm(
		arm: HarborCompleteArm,
		counter: { traversals: number }
	): HarborCompleteArm {
		const reports = new Proxy(arm.game.reports, {
			get(target, prop) {
				if (prop === 'length' || prop === Symbol.iterator) counter.traversals += 1;
				return Reflect.get(target, prop);
			}
		});
		return { ...arm, game: { ...arm.game, reports } };
	}

	it('binds the judge to exactly one real report traversal per arm', () => {
		// Learn the real fold's per-call traversal count k on one proxied arm.
		const calibration = { traversals: 0 };
		summarizeHarborArm(countedReportsArm(cloneCompleteArm(SEED, 'control'), calibration));
		const k = calibration.traversals;
		expect(k).toBeGreaterThan(0);

		// The judge must hit exactly k per arm — one fold of the real
		// `summarizeHarborArm` per arm, no extra traversal and none skipped.
		const counters = new Map<string, { traversals: number }>();
		const arms = clonedMatrix().map((arm) => {
			const counter = { traversals: 0 };
			counters.set(`${arm.seed}|${arm.arm}`, counter);
			return countedReportsArm(arm, counter);
		});
		const judged = judgeHarborSelfFunding(arms);
		expect(judged.invalid).toEqual([]);
		expect(counters.size).toBe(4);
		for (const [slot, counter] of counters) {
			expect(counter.traversals, slot).toBe(k);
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
		zeroPairSales(judgedTreatment, storeId, 'snacks');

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
		// Isolation precondition: the setup receipts now differ, and the strict
		// whole-receipt comparator names the differing leaf.
		expect(control.setup.monthlyPayroll).not.toBe(treatment.setup.monthlyPayroll);

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.invalidReasons).toContain('unmatched setup: monthlyPayroll');
		expect(pair.failures).toEqual([]);

		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.pairs[0]?.invalidReasons.length).toBeGreaterThan(0);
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

	it('judges missing setup or upgrade receipts invalid without throwing', () => {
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

	it('fails an unexpected warehouse receipt as free provenance', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const mutatedStore = treatment.game.reports[20]!.storeReports[0]!;
		const mutatedProduct = mutatedStore.productReports[0]!;
		mutatedProduct.warehouseUnits = 10;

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

	it('fails an upgrade that granted free units', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		treatment.upgrade = { ...treatment.upgrade, grantedUnits: 12 };

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.treatment.upgrade.grantedUnits).toBe(12);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain(
			"day-62 upgrade granted 12 free unit(s) across the store's products"
		);
	});

	it('fails unexpected report rows outside the pinned four pairs', () => {
		const control = cloneCompleteArm(SEED, 'control');
		// An unexpected SKU on a setup store is named per product.
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const mutatedStore = treatment.game.reports[10]!.storeReports[0]!;
		mutatedStore.productReports.push({ ...mutatedStore.productReports[0]!, productId: 'produce' });

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.treatment.unexpectedSkus).toEqual([`${mutatedStore.storeId}/produce`]);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain(
			`unexpected report SKUs outside the pinned pairs: ${mutatedStore.storeId}/produce`
		);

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
		expect(roguePair.failures).toContain(
			'unexpected report SKUs outside the pinned pairs: store-99/*'
		);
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
		expect(pair.failures).toContain('unexpected report SKUs outside the pinned pairs: rogue/*');

		// Evidence is structurally complete: a predicate failure, hence NO-GO.
		const judged = judgeHarborSelfFunding(arms);
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
	});

	it('fails a product catalog change across the upgrade', () => {
		const treatment = cloneCompleteArm(SEED, 'treatment');
		const store = treatment.game.stores[0]!;
		store.products = [...store.products, { ...store.products[0]!, productId: 'produce' }];

		const evidence = summarizeHarborArm(treatment);
		expect(evidence.productCatalogUnchanged).toBe(false);

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('store product catalog changed across the upgrade');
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

		const pair = harborSelfFundingVerdict(cloneCompleteArm(SEED, 'control'), treatment);
		expect(pair.pass).toBe(false);
		expect(pair.failures).toContain('day-62 upgrade debit was 7,999, expected exactly 8,000');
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

		const pair = harborSelfFundingVerdict(control, treatment);
		expect(pair.pass).toBe(false);
		expect(
			pair.failures.some((failure) => failure.startsWith('criterion 3: debt-adjusted cash at 63 ('))
		).toBe(true);
	});

	it('does not treat a failing control as invalid evidence', () => {
		const arms = clonedMatrix();
		const control = arms.find(
			(candidate) => candidate.seed === SEED && candidate.arm === 'control'
		)!;
		control.game.finance.loans[0]!.overdueInterest += 500;
		const report30 = control.game.reports.find((report) => report.day === 30)!;
		report30.payrollCost = 0;
		report30.cashBefore = -10_000;
		report30.cashAfter = -10_000;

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
		noDebitControl.upgrade = {
			...noDebitControl.upgrade,
			changed: false,
			levelAfter: 1,
			cashAfter: noDebitControl.upgrade.cashBefore
		};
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

	it('renders a deterministic Markdown table with one row per arm and invalid-arm reasons', () => {
		const judged = judgeHarborSelfFunding(realMatrix());
		const table = formatHarborSelfFundingTable(judged);
		expect(table).toBe(formatHarborSelfFundingTable(judgeHarborSelfFunding(realMatrix())));

		const lines = table.split('\n');
		expect(lines).toHaveLength(6); // header, separator, four arm rows in fixed order
		expect(lines[0]).toContain('| seed | arm | pair verdict |');
		// Scheduled vs on-time installment counts (end-of-run lifetime values).
		expect(lines[0]).toContain('| scheduled payments | on-time payments |');
		expect(table).toContain(String(HARBOR_SEEDS[0]));
		expect(table).toContain(String(HARBOR_SEEDS[1]));
		// No timings, no host paths.
		expect(table).not.toContain('/home');
		expect(table).not.toContain('node_modules');
		expect(table).not.toMatch(/\b\d+ms\b/);

		const invalid: ArmResult = {
			status: 'invalid',
			seed: HARBOR_SEEDS[1]!,
			arm: 'control',
			reason: 'injected invalid arm',
			reportsAtFailure: 0
		};
		const invalidTable = formatHarborSelfFundingTable(judgeHarborSelfFunding([invalid]));
		expect(invalidTable.split('\n')).toHaveLength(6);
		expect(invalidTable).toContain('INVALID');
		expect(invalidTable).toContain('injected invalid arm');
	});
});
