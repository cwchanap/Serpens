/**
 * HPA-1102 delayed Harbor expansion — Task 1: native delayed-arm invariants
 * plus focused pins for the new shared-core exports/options. The delayed arm
 * (single-store day-1 setup + paid targets, day-31 native opening of the tile
 * captured in the arm's own day-1 setup wrapper on the untouched founded state
 * the runner supplies, 93 idle closes) runs once per pinned seed and is
 * memoized. A recognized day-31 policy failure is verified as the hook's
 * reason plus the 30-close stop count only — no forced economic
 * verdict, no prefix replay. Silent on success; every assertion reads native
 * helpers, never a copied formula.
 */
import { describe, expect, it } from 'vitest';
import { getTileById } from '$lib/game/city';
import { getTotalAmountDue } from '$lib/game/finance';
import { getExpansionSetupCost } from '$lib/game/state';
import { summarizeStoreStaffing } from '$lib/game/staffing';
import type { ProductId } from '$lib/game/types';
import { bestExpansionCandidate, createFoundingGame } from './bots';
import {
	HARBOR_SEEDS,
	HARBOR_TARGET_PRODUCT_IDS,
	applyHarborStoreStockTargets,
	armValidityReasons,
	assertPostSetupInvariants,
	createDelayedHarborStoreHook,
	formatMoney,
	harborTargetFor,
	markdownTableCell,
	openHarborStoreOnTile,
	openSecondHarborStore,
	paidStockCoverageReasons,
	runHarborDiagnosticArm,
	runHarborSelfFundingArm,
	setupSingleHarborStore,
	solvencyFailures,
	summarizeHarborArm,
	summarizeHarborDiagnosticArm,
	summarizeHarborHorizonArm,
	type DelayedHarborStoreHook,
	type HarborCompleteArm,
	type HarborDiagnosticArmResult,
	type SetupReceipt
} from './harborSelfFunding';

/** The HPA-1102 horizon: 93 native closes, terminal day 94. */
const HARBOR_DELAYED_DAYS = 93;

interface DelayedArmRun {
	result: HarborDiagnosticArmResult<'delayed'>;
	hook: DelayedHarborStoreHook;
}

/** The real delayed arm per seed, executed exactly once and shared by every test. */
const delayedRuns = new Map<number, DelayedArmRun>();
function delayedArm(seed: number): DelayedArmRun {
	const memo = delayedRuns.get(seed);
	if (memo) return memo;
	// The expansion tile is captured INSIDE the runner's day-1 setup wrapper,
	// on the untouched founded state the runner supplies — the only allowed
	// `createDelayedHarborStoreHook` call site (no separately founded game
	// outside the run, no hook built before the runner). The same wiring is
	// what the Task-2 matrix will use.
	let hook: DelayedHarborStoreHook | undefined;
	const result = runHarborDiagnosticArm<'delayed'>({
		seed,
		arm: 'delayed',
		setup: (state, runSeed) => {
			hook = createDelayedHarborStoreHook(state, runSeed);
			return setupSingleHarborStore(state, runSeed);
		},
		expectedStoreCount: 1,
		applyTargets: true,
		validateTargetReadback: true,
		upgradeDay: null,
		days: HARBOR_DELAYED_DAYS,
		onDay: (state, day) => hook!.onDay(state, day)
	});
	if (!hook) throw new Error('delayed arm setup wrapper never created the day-31 hook');
	const run = { result, hook };
	delayedRuns.set(seed, run);
	return run;
}

describe('HPA-1102 shared-core exports (Task 1 pins)', () => {
	it('runHarborDiagnosticArm honors days and the post-day-one onDay seam', () => {
		const seen: number[] = [];
		const result = runHarborDiagnosticArm({
			seed: HARBOR_SEEDS[0],
			arm: 'probe',
			setup: setupSingleHarborStore,
			expectedStoreCount: 1,
			applyTargets: false,
			upgradeDay: null,
			days: 3,
			onDay: (state, day) => {
				seen.push(day);
				return state;
			}
		});
		if (result.status !== 'complete') throw new Error('probe arm did not complete');
		expect(result.game.reports).toHaveLength(3);
		expect(seen).toEqual([2, 3]);

		// The horizon summary reads the terminal close even when the horizon
		// length is not a named checkpoint day (7/30/60/62/63/90/93).
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			days: 3,
			expectUpgrade: false
		});
		expect(evidence.invalidReasons).toEqual([]);
		expect(evidence.debtAdjustedCashAt63).toBeNull();
		expect(evidence.debtAdjustedCashAtHorizon).toBe(
			result.game.reports[2]!.cashAfter - getTotalAmountDue(result.game)
		);
	});

	it('runs the post-day-one hook on the upgrade day too', () => {
		const seen: number[] = [];
		const result = runHarborDiagnosticArm({
			seed: HARBOR_SEEDS[0],
			arm: 'probe',
			setup: setupSingleHarborStore,
			expectedStoreCount: 1,
			applyTargets: false,
			upgradeDay: 62,
			days: 62,
			onDay: (state, day) => {
				seen.push(day);
				return state;
			}
		});
		if (result.status !== 'complete') throw new Error('probe arm did not complete');
		expect(result.upgrade).toBeDefined();
		// Days 2..62 — the upgrade day (62) included, after the upgrade.
		expect(seen).toEqual(Array.from({ length: 61 }, (_, index) => index + 2));
	});

	it('armValidityReasons names the declared horizon days', () => {
		const evidence = {
			reportsComplete: false,
			newPrincipalBorrowed: 0,
			refinancedPrincipal: 0,
			unexpectedSkus: [],
			productCatalogUnchanged: true,
			unexpectedFreeReceipts: 0,
			invalidReasons: []
		};
		const [withDays] = armValidityReasons(evidence, {
			role: 'delayed',
			upgradeDay: null,
			freeReceiptsInvalid: false,
			catalogComparable: false,
			days: 93
		});
		expect(withDays).toBe('delayed arm reports are not the complete ordered days 1..93');
		const [defaultDays] = armValidityReasons(evidence, {
			role: 'control',
			upgradeDay: null,
			freeReceiptsInvalid: false,
			catalogComparable: false
		});
		expect(defaultDays).toBe('control arm reports are not the complete ordered days 1..63');
	});

	it('solvencyFailures skips only its payroll loop with checkPayroll false', () => {
		const evidence = {
			paidStockSalesBounds: [
				{
					storeId: 's1',
					productId: 'bottled-water' as ProductId,
					paidImportUnits: 0,
					paidImportSpend: 0,
					openingFreeUnits: 0,
					otherFreeUnits: 0,
					cumulativeSold: 0,
					lowerBound: 0
				}
			],
			payrollAt: { 30: 1, 60: 2 },
			expectedPayroll: 3,
			minObservableCash: -5,
			missedPayments: 1,
			terminalArrears: true
		};
		const withPayroll = solvencyFailures(evidence);
		const withoutPayroll = solvencyFailures(evidence, { checkPayroll: false });
		expect(withPayroll.filter((reason) => reason.startsWith('payroll at close'))).toHaveLength(2);
		expect(withoutPayroll.filter((reason) => reason.startsWith('payroll at close'))).toHaveLength(
			0
		);
		// Non-payroll reasons unchanged, in the same order.
		expect(withoutPayroll).toEqual(
			withPayroll.filter((reason) => !reason.startsWith('payroll at close'))
		);
	});

	it('markdownTableCell escapes cell-breaking characters', () => {
		expect(markdownTableCell('a|b')).toBe('a\\|b');
		expect(markdownTableCell('a\\b')).toBe('a\\\\b');
		expect(markdownTableCell('a\nb')).toBe('a<br>b');
		expect(markdownTableCell('a\r\nb')).toBe('a<br>b');
	});

	it('paidStockCoverageReasons reports missing, duplicate and out-of-set rows', () => {
		const bound = (storeId: string, productId: ProductId) => ({
			storeId,
			productId,
			paidImportUnits: 1,
			paidImportSpend: 1,
			openingFreeUnits: 0,
			otherFreeUnits: 0,
			cumulativeSold: 0,
			lowerBound: 0
		});
		const evidence = { paidStockSalesBounds: [bound('s1', 'bottled-water')] };
		expect(paidStockCoverageReasons(evidence, ['s1', 's2'], 2, 'delayed')).toEqual([
			'delayed arm is missing paid-stock evidence for store s1 snacks',
			'delayed arm is missing paid-stock evidence for store s2 bottled-water',
			'delayed arm is missing paid-stock evidence for store s2 snacks'
		]);
		const duplicate = paidStockCoverageReasons(
			{ paidStockSalesBounds: [bound('s1', 'bottled-water'), bound('s1', 'bottled-water')] },
			['s1'],
			1,
			'delayed'
		);
		expect(duplicate).toEqual([
			'delayed arm has 2 paid-stock evidence rows for store s1 bottled-water, expected exactly 1',
			'delayed arm is missing paid-stock evidence for store s1 snacks'
		]);
	});

	it('assertPostSetupInvariants keeps the historical defaults and accepts the delayed pins', () => {
		const founded = createFoundingGame('convenience', HARBOR_SEEDS[0]).game;
		expect(() => assertPostSetupInvariants(founded, 1)).not.toThrow();
		expect(() => assertPostSetupInvariants(founded, 2)).toThrow(
			'setup expected exactly 2 stores, got 1'
		);
		expect(() => assertPostSetupInvariants(founded, 1, 2)).toThrow('setup advanced the day to 1');
		expect(() => assertPostSetupInvariants(founded, 1, 1, 3)).toThrow('setup produced 0 reports');
	});

	it('openHarborStoreOnTile returns the native cash-only command result', () => {
		const founded = createFoundingGame('convenience', HARBOR_SEEDS[0]).game;
		const candidate = bestExpansionCandidate(founded)!;
		const opened = openHarborStoreOnTile(founded, candidate.tile.id);
		if (!opened.ok || !opened.changed) throw new Error('openStore on the best tile was rejected');
		expect(opened.game.stores).toHaveLength(2);
		expect(founded.cash - opened.game.cash).toBe(
			getExpansionSetupCost(candidate.tile, 'convenience')
		);
		const rejected = openHarborStoreOnTile(founded, 'not-a-tile');
		expect(rejected.ok).toBe(false);
	});

	it('applyHarborStoreStockTargets scopes commands to the given stores and rejects no-ops', () => {
		const seed = HARBOR_SEEDS[0];
		const founded = createFoundingGame('convenience', seed).game;
		const { game } = openSecondHarborStore(founded, seed);
		const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
		const [founding, second] = [...game.stores].sort(byId);
		const targeted = applyHarborStoreStockTargets(game, [second!]);
		const secondAfter = targeted.stores.find((store) => store.id === second!.id)!;
		const foundingAfter = targeted.stores.find((store) => store.id === founding!.id)!;
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const product = secondAfter.products.find((candidate) => candidate.productId === productId)!;
			expect(product.reorderThreshold).toBe(harborTargetFor(productId));
			expect(product.targetStock).toBe(harborTargetFor(productId));
			// The founding store is untouched by the new-store-only commands.
			const before = game.stores
				.find((store) => store.id === founding!.id)!
				.products.find((candidate) => candidate.productId === productId)!;
			expect(foundingAfter.products.find((candidate) => candidate.productId === productId)).toEqual(
				before
			);
		}
		// The founding store's targets were never re-issued: a re-run against an
		// already-targeted store fails the existing no-change guard.
		expect(() => applyHarborStoreStockTargets(targeted, [second!])).toThrow(
			'did not change the game'
		);
	});
});

describe('HPA-1102 native delayed arm (Task 1 invariants)', () => {
	for (const seed of HARBOR_SEEDS) {
		it(`opens and runs the delayed arm natively for seed ${seed}`, () => {
			const { result, hook } = delayedArm(seed);
			if (result.status === 'invalid') {
				// A recognized day-31 policy failure is an accounted outcome:
				// verify the hook's own reason and the stop count only. Any other
				// failure fails the reason comparison below and surfaces INVALID.
				expect(result.reason).toBe(hook.policyFailureReason);
				expect(hook.policyFailureReason).toBeDefined();
				expect(result.reportsAtFailure).toBe(30);
				return;
			}
			expect(hook.policyFailureReason).toBeUndefined();
			expect(hook.receipt).toBeDefined();
			const receipt = hook.receipt!;
			const game = result.game;

			// Complete ordered horizon: 93 native closes, terminal day 94.
			expect(game.reports.map((report) => report.day)).toEqual(
				Array.from({ length: HARBOR_DELAYED_DAYS }, (_, index) => index + 1)
			);
			expect(game.day).toBe(HARBOR_DELAYED_DAYS + 1);

			// Day-one setup is the single founding store, present on the arm.
			expect(result.day1.stores).toHaveLength(1);
			expect(result.setup.day).toBe(1);
			const foundingId = result.setup.stores[0]!.id;

			// Day-31 receipt: both stores, the new one on the captured tile.
			expect(receipt.day).toBe(31);
			expect(receipt.stores).toHaveLength(2);
			expect(new Set(receipt.stores.map((store) => store.id)).size).toBe(2);
			const newReceipt = receipt.stores.find((store) => store.id !== foundingId)!;
			expect(newReceipt.tileId).toBe(hook.tileId);

			// The native open debited exactly the native setup cost of that tile.
			const city = game.cities.find((candidate) => candidate.id === 'harbor-city')!;
			expect(receipt.debit).toBe(
				getExpansionSetupCost(getTileById(city, hook.tileId)!, 'convenience')
			);

			// Receipt-boundary cash continuity: close 30 → open debit → close 31.
			const report30 = game.reports[29]!;
			const report31 = game.reports[30]!;
			expect(report30.cashAfter).toBe(receipt.cashAfter + receipt.debit);
			expect(report31.cashBefore).toBe(receipt.cashAfter);

			// Store births: two stores, the new one born exactly at day 31.
			expect(game.stores).toHaveLength(2);
			const newStore = game.stores.find((store) => store.tileId === hook.tileId)!;
			expect(newStore.cityId).toBe('harbor-city');
			expect(newStore.level).toBe(1);
			for (const report of game.reports.slice(0, 30)) {
				expect(report.storeReports.some((row) => row.storeId === newStore.id)).toBe(false);
			}

			// Full staffing on both stores (native readback).
			for (const store of game.stores) {
				const summary = summarizeStoreStaffing(game, store);
				expect(summary.shortage.manager).toBe(0);
				expect(summary.shortage.general).toBe(0);
			}

			// Pinned target readback on the terminal state, both stores.
			for (const store of game.stores) {
				for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
					const product = store.products.find((candidate) => candidate.productId === productId)!;
					expect(product.reorderThreshold).toBe(harborTargetFor(productId));
					expect(product.targetStock).toBe(harborTargetFor(productId));
				}
			}

			// Horizon evidence over the ordered receipts: valid and complete. The
			// empty invalidReasons simultaneously proves first-appearance bound
			// seeding (a day-31 reseed of the founding bounds would break the
			// final-stock balance) and the receipt-boundary cash continuity.
			const evidence = summarizeHarborHorizonArm(result, {
				expectedInitialStoreCount: 1,
				expectedFinalStoreCount: 2,
				days: HARBOR_DELAYED_DAYS,
				receipts: [result.setup, receipt],
				expectUpgrade: false,
				expectTargets: true
			});
			expect(evidence.invalidReasons).toEqual([]);
			expect(evidence.reportsComplete).toBe(true);
			expect(evidence.upgrade).toBeUndefined();
			expect(evidence.unexpectedSkus).toEqual([]);
			expect(evidence.unexpectedFreeReceipts).toBe(0);
			expect(evidence.paidStockSalesBounds).toHaveLength(4);
			for (const bound of evidence.paidStockSalesBounds) {
				// Bounds seed from the store's FIRST receipt only: the founding
				// store's opening units come from the day-one receipt, the new
				// store's from its day-31 first appearance.
				const firstReceipt = bound.storeId === foundingId ? result.setup : receipt;
				const lot = firstReceipt.stores
					.find((store) => store.id === bound.storeId)!
					.openingLots.find((entry) => entry.productId === bound.productId)!;
				expect(bound.openingFreeUnits).toBe(lot.quantity);
				expect(bound.lowerBound).toBeLessThanOrEqual(bound.paidImportUnits);
			}

			// Checkpoints and horizon accumulators read straight off the reports.
			expect(evidence.cashAt[7]).toBe(game.reports[6]!.cashAfter);
			expect(evidence.cashAt[30]).toBe(report30.cashAfter);
			expect(evidence.cashAt[60]).toBe(game.reports[59]!.cashAfter);
			expect(evidence.cashAt[63]).toBe(game.reports[62]!.cashAfter);
			expect(evidence.cashAt[90]).toBe(game.reports[89]!.cashAfter);
			expect(evidence.cashAt[93]).toBe(game.reports[92]!.cashAfter);
			expect(evidence.payrollAt[30]).toBe(report30.payrollCost);
			expect(evidence.payrollAt[60]).toBe(game.reports[59]!.payrollCost);
			expect(evidence.payrollAt[90]).toBe(game.reports[89]!.payrollCost);
			expect(evidence.totalDirectDebits).toBe(result.setup.debit + receipt.debit);
			expect(evidence.debtAdjustedCashAt63).toBe(
				game.reports[62]!.cashAfter - getTotalAmountDue(game)
			);
			expect(evidence.debtAdjustedCashAtHorizon).toBe(
				game.reports[92]!.cashAfter - getTotalAmountDue(game)
			);
			const sumWindow = (
				from: number,
				to: number,
				field: 'operatingIncome' | 'operatingCashFlow'
			) => game.reports.slice(from - 1, to).reduce((total, report) => total + report[field], 0);
			expect(evidence.operatingIncomeDays31To60).toBe(sumWindow(31, 60, 'operatingIncome'));
			expect(evidence.operatingCashFlowDays31To60).toBe(sumWindow(31, 60, 'operatingCashFlow'));
			expect(evidence.operatingIncomeDays61To90).toBe(sumWindow(61, 90, 'operatingIncome'));
			expect(evidence.operatingCashFlowDays61To90).toBe(sumWindow(61, 90, 'operatingCashFlow'));

			// The legacy 63-day projection keeps exactly the BaseArmEvidence keys
			// (no 90/93 checkpoints, payroll 90, 61–90 windows, direct-debit sum
			// or terminal debt-adjusted cash).
			const legacy = summarizeHarborDiagnosticArm(result, {
				expectedStoreCount: 1,
				expectUpgrade: false,
				expectTargets: true
			});
			expect(Object.keys(legacy).sort()).toEqual([
				'cashAt',
				'debtAdjustedCashAt63',
				'expectedPayroll',
				'firstPaidOrder',
				'invalidReasons',
				'minObservableCash',
				'missedPayments',
				'newPrincipalBorrowed',
				'onTimePayments',
				'onTimePaymentsAtEnd',
				'operatingCashFlowDays31To60',
				'operatingIncomeDays31To60',
				'paidStockSalesBounds',
				'payrollAt',
				'productCatalogUnchanged',
				'refinancedPrincipal',
				'reportsComplete',
				'scheduledPayments',
				'scheduledPaymentsAtEnd',
				'terminalArrears',
				'totalFinancingCashFlow',
				'totalImportSpend',
				'totalOperatingCashFlow',
				'unexpectedFreeReceipts',
				'unexpectedSkus',
				'upgrade'
			]);
			expect(Object.keys(legacy.cashAt).sort()).toEqual(['30', '60', '62', '63', '7']);
			expect(Object.keys(legacy.payrollAt).sort()).toEqual(['30', '60']);
		});
	}
});

describe('HPA-1102 horizon summary receipt enforcement', () => {
	/** The real completed delayed arm (memoized) for receipt-declaration mutations. */
	function completedDelayedArm(seed: number) {
		const run = delayedArm(seed);
		if (run.result.status !== 'complete') {
			throw new Error(`delayed arm did not complete: ${run.result.reason}`);
		}
		if (!run.hook.receipt) throw new Error('completed delayed arm has no day-31 receipt');
		return { result: run.result, day31Receipt: run.hook.receipt };
	}

	it('rejects a declared 1→2 arm whose only declared receipt is the day-one setup', () => {
		const { result } = completedDelayedArm(HARBOR_SEEDS[0]);
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [result.setup],
			expectUpgrade: false,
			expectTargets: true
		});
		// The summary must not pass a declared 1→2 arm on one-store evidence:
		// the missing day-31 receipt, the day-one receipt's count against the
		// declared FINAL count (the single receipt is both first and last),
		// the broken day-31 receipt boundary and the terminal cash that no
		// longer reconciles with the declared debits are all flagged.
		const report30 = result.game.reports[29]!;
		const report31 = result.game.reports[30]!;
		let reconciliationCash = result.setup.cashAfter;
		let totalOperating = 0;
		let totalFinancing = 0;
		for (const report of result.game.reports) {
			reconciliationCash += report.operatingCashFlow + report.financingCashFlow;
			totalOperating += report.operatingCashFlow;
			totalFinancing += report.financingCashFlow;
		}
		expect(evidence.invalidReasons).toEqual([
			'declared 1→2 expansion carries no day-31 opening receipt',
			'setup receipt lists 1 store(s), expected 2',
			`setup receipt does not carry two distinct store ids: [${result.setup.stores[0]!.id}]`,
			`cash continuity: report 31 cashBefore ${formatMoney(report31.cashBefore)} does not match report 30 cashAfter ${formatMoney(report30.cashAfter)}`,
			`cash continuity: terminal cash ${formatMoney(result.game.reports[92]!.cashAfter)} does not equal founding cash ${formatMoney(result.setup.debit + result.setup.cashAfter)} - total direct debits ${formatMoney(result.setup.debit)} + operating cash flow ${formatMoney(totalOperating)} + financing cash flow ${formatMoney(totalFinancing)} (expected ${formatMoney(reconciliationCash)})`
		]);
	});

	it('flags the terminal and last-receipt counts on a setup-only 1→2 declaration', () => {
		// A completed ONE-store arm declared as a 1→2 expansion with only its
		// day-one receipt: the single receipt is checked against BOTH counts
		// (it lists 1 store, the declared final count is 2) and the terminal
		// store count is checked against the declared final count even though
		// no later receipt exists and no upgrade ran.
		const result = runHarborDiagnosticArm({
			seed: HARBOR_SEEDS[0],
			arm: 'probe',
			setup: setupSingleHarborStore,
			expectedStoreCount: 1,
			applyTargets: false,
			upgradeDay: null,
			days: 3
		});
		if (result.status !== 'complete') throw new Error('probe arm did not complete');
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: 3,
			receipts: [result.setup],
			expectUpgrade: false
		});
		expect(evidence.invalidReasons).toEqual([
			'declared 1→2 expansion carries no day-31 opening receipt',
			'setup receipt lists 1 store(s), expected 2',
			`setup receipt does not carry two distinct store ids: [${result.setup.stores[0]!.id}]`,
			'terminal state holds 1 store(s), expected 2'
		]);
	});

	it('rejects a day-30 opening receipt followed by a no-op day-31 receipt', () => {
		// The LAST receipt's day alone cannot pin the opening: a day-30
		// receipt that opens the new store plus a day-31 no-op receipt passes
		// that check. The FIRST appearance of a store beyond the day-one
		// receipt must sit at the day-31 delayed opening instead.
		const { result, day31Receipt } = completedDelayedArm(HARBOR_SEEDS[0]);
		const newStoreId = day31Receipt.stores.find(
			(store) => store.id !== result.setup.stores[0]!.id
		)!.id;
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [
				result.setup,
				{ ...structuredClone(day31Receipt), day: 30 },
				structuredClone(day31Receipt)
			],
			expectUpgrade: false,
			expectTargets: true
		});
		expect(evidence.invalidReasons).toContain(
			`store ${newStoreId} first appears in the day-30 receipt, required day 31`
		);
		// The historical last-receipt-day check alone would have PASSED this
		// fixture — the new first-appearance reason is what flags it.
		expect(evidence.invalidReasons).not.toContain(
			'day-31 receipt is not the required day-31 delayed opening'
		);
		expect(evidence.invalidReasons.length).toBeGreaterThan(0);
	});

	it('rejects an out-of-horizon receipt day and still reconciles its debit', () => {
		// A day-94 receipt in the 93-day horizon has no report at its boundary
		// — itself invalid — and its declared debit must still count in the
		// terminal cash reconciliation. The debit is inflated by 100 so a
		// reconciliation that omitted the out-of-horizon receipt would
		// silently pass; the exact mismatch proves it is included.
		const { result, day31Receipt } = completedDelayedArm(HARBOR_SEEDS[0]);
		const day94: SetupReceipt = {
			...structuredClone(day31Receipt),
			day: 94,
			debit: day31Receipt.debit + 100
		};
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [result.setup, day94],
			expectUpgrade: false,
			expectTargets: true
		});
		expect(evidence.invalidReasons).toContain(
			'day-94 receipt lies outside the 1..93 report horizon'
		);
		let reconciliationCash = result.setup.cashAfter - day94.debit;
		let totalOperating = 0;
		let totalFinancing = 0;
		for (const report of result.game.reports) {
			reconciliationCash += report.operatingCashFlow + report.financingCashFlow;
			totalOperating += report.operatingCashFlow;
			totalFinancing += report.financingCashFlow;
		}
		const totalDirectDebits = result.setup.debit + day94.debit;
		expect(evidence.totalDirectDebits).toBe(totalDirectDebits);
		expect(evidence.invalidReasons).toContain(
			`cash continuity: terminal cash ${formatMoney(result.game.reports[92]!.cashAfter)} does not equal founding cash ${formatMoney(result.setup.debit + result.setup.cashAfter)} - total direct debits ${formatMoney(totalDirectDebits)} + operating cash flow ${formatMoney(totalOperating)} + financing cash flow ${formatMoney(totalFinancing)} (expected ${formatMoney(reconciliationCash)})`
		);
		// Without the out-of-horizon debit the accumulator would have matched
		// the real terminal cash — the mismatch is caused by the +100 alone.
		let reconciliationWithoutDay94 = result.setup.cashAfter - day31Receipt.debit;
		for (const report of result.game.reports) {
			reconciliationWithoutDay94 += report.operatingCashFlow + report.financingCashFlow;
		}
		expect(reconciliationWithoutDay94).toBe(result.game.reports[92]!.cashAfter);
	});

	it('rejects a non-integer receipt day inside the horizon and still reconciles its debit', () => {
		// Numeric range is not receipt-day coverage: a day-31.5 receipt sits
		// inside 1..93 but no report carries that day, so it has no boundary to
		// check and must be flagged itself. Its declared debit still counts in
		// the reconciliation (inflated by 100 so a reconciliation that omitted
		// it would silently pass; the exact mismatch proves it is included).
		const { result, day31Receipt } = completedDelayedArm(HARBOR_SEEDS[0]);
		const day315: SetupReceipt = {
			...structuredClone(day31Receipt),
			day: 31.5,
			debit: day31Receipt.debit + 100
		};
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [result.setup, structuredClone(day31Receipt), day315],
			expectUpgrade: false,
			expectTargets: true
		});
		expect(evidence.invalidReasons).toContain(
			'day-31.5 receipt has no matching report in the horizon'
		);
		let reconciliationCash = result.setup.cashAfter - day31Receipt.debit - day315.debit;
		let totalOperating = 0;
		let totalFinancing = 0;
		for (const report of result.game.reports) {
			reconciliationCash += report.operatingCashFlow + report.financingCashFlow;
			totalOperating += report.operatingCashFlow;
			totalFinancing += report.financingCashFlow;
		}
		const totalDirectDebits = result.setup.debit + day31Receipt.debit + day315.debit;
		expect(evidence.totalDirectDebits).toBe(totalDirectDebits);
		expect(evidence.invalidReasons).toContain(
			`cash continuity: terminal cash ${formatMoney(result.game.reports[92]!.cashAfter)} does not equal founding cash ${formatMoney(result.setup.debit + result.setup.cashAfter)} - total direct debits ${formatMoney(totalDirectDebits)} + operating cash flow ${formatMoney(totalOperating)} + financing cash flow ${formatMoney(totalFinancing)} (expected ${formatMoney(reconciliationCash)})`
		);
		// Without the day-31.5 debit the accumulator would have matched the
		// real terminal cash — the mismatch is caused by that receipt alone.
		let reconciliationWithoutDay315 = result.setup.cashAfter - day31Receipt.debit;
		for (const report of result.game.reports) {
			reconciliationWithoutDay315 += report.operatingCashFlow + report.financingCashFlow;
		}
		expect(reconciliationWithoutDay315).toBe(result.game.reports[92]!.cashAfter);
	});

	it('requires the delayed opening receipt to sit at the day-31 boundary', () => {
		const { result, day31Receipt } = completedDelayedArm(HARBOR_SEEDS[0]);
		const late: SetupReceipt = { ...structuredClone(day31Receipt), day: 35 };
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [result.setup, late],
			expectUpgrade: false,
			expectTargets: true
		});
		expect(evidence.invalidReasons).toContain(
			'day-35 receipt is not the required day-31 delayed opening'
		);
		const newStoreId = late.stores.find((store) => store.id !== result.setup.stores[0]!.id)!.id;
		expect(evidence.invalidReasons).toContain(
			`store ${newStoreId} has report rows before its day-35 opening receipt`
		);
	});

	it('rejects receipts declared out of day order', () => {
		const { result, day31Receipt } = completedDelayedArm(HARBOR_SEEDS[0]);
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [day31Receipt, result.setup],
			expectUpgrade: false,
			expectTargets: true
		});
		expect(evidence.invalidReasons).toContain(
			'day-1 receipt day 1 does not follow the previous receipt day 31'
		);
	});

	it('enforces the declared final count on the last receipt and the terminal state', () => {
		const { result, day31Receipt } = completedDelayedArm(HARBOR_SEEDS[0]);
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 1,
			days: HARBOR_DELAYED_DAYS,
			receipts: [result.setup, day31Receipt],
			expectUpgrade: false,
			expectTargets: true
		});
		const day31Ids = day31Receipt.stores.map((store) => store.id).join(', ');
		expect(evidence.invalidReasons).toContain('day-31 receipt lists 2 store(s), expected 1');
		expect(evidence.invalidReasons).toContain(
			`day-31 receipt does not carry 1 distinct store ids: [${day31Ids}]`
		);
		expect(evidence.invalidReasons).toContain('terminal state holds 2 store(s), expected 1');
	});
});

describe('HPA-1102 legacy store-slicing reason-array regression', () => {
	/** The real HPA-1147 treatment arm (memoized); every call hands out a fresh clone. */
	let legacyTreatmentMemo: HarborCompleteArm | undefined;
	function clonedLegacyTreatmentArm(): HarborCompleteArm {
		legacyTreatmentMemo ??= (() => {
			const result = runHarborSelfFundingArm(HARBOR_SEEDS[0]!, 'treatment');
			if (result.status !== 'complete') {
				throw new Error(`HPA-1147 treatment arm did not complete: ${result.reason}`);
			}
			return result;
		})();
		return structuredClone(legacyTreatmentMemo);
	}

	it('pins the exact legacy reason arrays for a treatment arm whose terminal store disappeared', () => {
		// The store-slicing shape from earlier rounds: a real HPA-1147 treatment
		// arm whose terminal `game.stores` is sliced to one store, summarized
		// through BOTH legacy projections. Their reasons are parity-verified
		// against the pre-horizon module (45e8fe4c): the terminal store-count
		// check is scoped to declared expansions/later receipts, so a legacy
		// single-receipt arm gains NO terminal-count reason — the disappeared
		// store is reported through the historical productCatalogUnchanged and
		// day-1 snapshot checks instead. Re-introducing the unconditional
		// `terminal state holds …` reason fails this exact-array pin.
		const sliced = clonedLegacyTreatmentArm();
		sliced.game.stores = sliced.game.stores.slice(1);

		const viaArm = summarizeHarborArm(sliced);
		expect(viaArm.invalidReasons).toStrictEqual([]);
		expect(viaArm.productCatalogUnchanged).toBe(false);

		const viaDiagnostic = summarizeHarborDiagnosticArm(sliced, {
			expectedStoreCount: 2,
			expectUpgrade: true
		});
		expect(viaDiagnostic.invalidReasons).toStrictEqual([]);
		expect(viaDiagnostic.productCatalogUnchanged).toBe(false);
	});
});
