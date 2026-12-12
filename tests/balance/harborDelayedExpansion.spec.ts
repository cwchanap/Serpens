/**
 * HPA-1102 delayed Harbor expansion. Task 1: native delayed-arm invariants
 * plus focused pins for the new shared-core exports/options. The delayed arm
 * (single-store day-1 setup + paid targets, day-31 native opening of the tile
 * captured in the arm's own day-1 setup wrapper on the untouched founded state
 * the runner supplies, 93 idle closes) runs once per pinned seed, inside the
 * memoized six-slot matrix every native test reads. A recognized day-31 policy failure is verified as the hook's
 * reason plus the 30-close stop count only — no forced economic
 * verdict, no prefix replay. Task 2 adds the pure fixed-rule decision table
 * over synthetic slot summaries and one memoized live six-slot matrix whose
 * verdict must equal an inline restatement of the fixed rule computed from
 * the summaries alone (never pinned to a literal verdict).
 * Silent on success; every assertion reads native helpers, never a copied
 * formula.
 */
import { describe, expect, it, vi, type TestContext } from 'vitest';
import { getTileById } from '$lib/game/city';
import { getTotalAmountDue } from '$lib/game/finance';
import { getExpansionSetupCost } from '$lib/game/state';
import { summarizeStoreStaffing } from '$lib/game/staffing';
import type { GameState, ProductId } from '$lib/game/types';
import { bestExpansionCandidate, createFoundingGame } from './bots';
import {
	DELAYED_EXPANSION_DAYS,
	DELAYED_EXPANSION_OPEN_DAY,
	DELAYED_EXPANSION_SLOTS,
	formatDelayedExpansionDeltas,
	formatDelayedExpansionTable,
	judgeDelayedExpansionFromSummaries,
	main,
	runDelayedExpansionMatrix,
	summarizeDelayedExpansionMatrix,
	type DelayedExpansionArm,
	type DelayedExpansionArmEvidence,
	type DelayedExpansionArmRun,
	type DelayedExpansionArmRunComplete,
	type DelayedExpansionArmRunResult,
	type DelayedExpansionSlotSummary,
	type DelayedExpansionTrajectorySlot
} from './harborDelayedExpansion';
import {
	HARBOR_SEEDS,
	HARBOR_TARGET_PRODUCT_IDS,
	HarborStaffingShortageError,
	applyHarborStoreStockTargets,
	armValidityReasons,
	assertPostSetupInvariants,
	createDelayedHarborStoreHook,
	exitCodeFor,
	formatMoney,
	harborFoundingIdentity,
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
	type HorizonArmEvidence,
	type SetupReceipt
} from './harborSelfFunding';

/** The HPA-1102 horizon: 93 native closes, terminal day 94. */
const HARBOR_DELAYED_DAYS = 93;

interface DelayedArmRun {
	result: HarborDiagnosticArmResult<'delayed'>;
	hook: DelayedHarborStoreHook;
}

/**
 * ONE memo for every native run in this spec: the six pinned slots are
 * simulated exactly once and both task suites read the same trajectories —
 * the Task-1 delayed-arm helper below derives from this matrix.
 */
let delayedMatrixMemo: ReturnType<typeof runDelayedExpansionMatrix> | undefined;
function realDelayedMatrix(): ReturnType<typeof runDelayedExpansionMatrix> {
	delayedMatrixMemo ??= runDelayedExpansionMatrix();
	return delayedMatrixMemo;
}

/** The real delayed arm per seed, derived from the memoized matrix (one native simulation per trajectory). */
function delayedArm(seed: number): DelayedArmRun {
	const run = realDelayedMatrix().find((entry) => entry.seed === seed && entry.arm === 'delayed')!;
	if (!run.hook) throw new Error('delayed arm setup wrapper never created the day-31 hook');
	// The filter pins arm === 'delayed'; the result is the same trajectory the
	// Task-1 helper always typed as the delayed arm's own result.
	return { result: run.result as HarborDiagnosticArmResult<'delayed'>, hook: run.hook };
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

	it('rejects a non-positive or non-integer diagnostic horizon before simulation', () => {
		for (const days of [3.5, Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
			let setupCalls = 0;
			const result = runHarborDiagnosticArm({
				seed: HARBOR_SEEDS[0],
				arm: 'probe',
				setup: () => {
					setupCalls += 1;
					throw new Error('setup must not run for an invalid horizon');
				},
				expectedStoreCount: 1,
				applyTargets: false,
				upgradeDay: null,
				days
			});
			expect(result).toEqual({
				status: 'invalid',
				seed: HARBOR_SEEDS[0],
				arm: 'probe',
				reason: `days must be a positive safe integer, got ${days}`,
				reportsAtFailure: 0
			});
			expect(setupCalls).toBe(0);
		}

		const fractional = runHarborDiagnosticArm({
			seed: HARBOR_SEEDS[0],
			arm: 'probe',
			setup: setupSingleHarborStore,
			expectedStoreCount: 1,
			applyTargets: false,
			upgradeDay: null,
			days: 3.5
		});
		expect(fractional.status).toBe('invalid');
		if (fractional.status === 'invalid') {
			expect(fractional.reason).toBe('days must be a positive safe integer, got 3.5');
		}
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
			// A 93-close horizon has no exact day-63 amount-due snapshot in the
			// summarized evidence; the terminal amount due belongs to close 93.
			expect(evidence.debtAdjustedCashAt63).toBeNull();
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

/**
 * Forged-input groups and their design anchors: receipt enforcement → spec §3
 * ordered receipts (required day-31 receipt, ordered receipt days, in-horizon
 * coverage) and §4 cash reconciliation over every declared debit; terminal-
 * vs-last-receipt → spec §3; typed shortage / no-hook / cross-arm isolation →
 * §2 policy-failure mapping and pinned-tile comparison; legacy store-slicing
 * regression → legacy projections unchanged; decision table → spec §6
 * synthetic summaries; formatting → spec §5 (Output); per-close row coverage
 * → spec §3 "gate report rows by birth day" / §4 "reject reports before
 * birth" and whole-branch review F1.
 */
describe('HPA-1102 horizon summary receipt enforcement', () => {
	/**
	 * The real completed delayed arm (memoized) for receipt-declaration
	 * mutations. A legitimate non-complete arm (e.g. a day-31 policy stop) is
	 * NOT a spec failure: the test skips with a reason instead of asserting
	 * completion as a precondition.
	 */
	function completedDelayedArm(ctx: TestContext, seed: number) {
		const run = delayedArm(seed);
		if (run.result.status !== 'complete') {
			ctx.skip(
				`real delayed arm for seed ${seed} is not a completed trajectory: ${run.result.reason}`
			);
		}
		if (!run.hook.receipt) throw new Error('completed delayed arm has no day-31 receipt');
		return { result: run.result, day31Receipt: run.hook.receipt };
	}

	it('rejects a declared 1→2 arm whose only declared receipt is the day-one setup', (ctx) => {
		const { result } = completedDelayedArm(ctx, HARBOR_SEEDS[0]);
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

	it('rejects a day-30 opening receipt followed by a no-op day-31 receipt', (ctx) => {
		// The LAST receipt's day alone cannot pin the opening: a day-30
		// receipt that opens the new store plus a day-31 no-op receipt passes
		// that check. The FIRST appearance of a store beyond the day-one
		// receipt must sit at the day-31 delayed opening instead.
		const { result, day31Receipt } = completedDelayedArm(ctx, HARBOR_SEEDS[0]);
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

	/**
	 * Both uncovered-receipt shapes through one body: a receipt day that no
	 * report covers is itself invalid, yet its declared (+100-inflated) debit
	 * must still reach the terminal cash reconciliation — the exact mismatch
	 * proves it is included, and subtracting only the genuine day-31 debit
	 * reconciles, proving the forged receipt is the sole cause.
	 */
	type UncoveredReceiptCase = [
		label: string,
		forgedDay: number,
		/** Whether the genuine day-31 receipt stays declared before the forged one. */
		keepsDay31Receipt: boolean,
		uncoveredReason: string
	];
	describe.each<UncoveredReceiptCase>([
		// A day-94 receipt lies outside the 1..93 report horizon: no report
		// carries its boundary (the forged receipt REPLACES the day-31 one).
		[
			'an out-of-horizon receipt day',
			94,
			false,
			'day-94 receipt lies outside the 1..93 report horizon'
		],
		// A day-31.5 receipt sits inside the horizon but no report carries that
		// day: numeric range alone is not receipt-day coverage (the genuine
		// day-31 receipt stays declared before it).
		[
			'a non-integer receipt day inside the horizon',
			31.5,
			true,
			'day-31.5 receipt has no matching report in the horizon'
		]
	])('rejects %s', (_label, forgedDay, keepsDay31Receipt, uncoveredReason) => {
		it('and still reconciles its debit', (ctx: TestContext) => {
			const { result, day31Receipt } = completedDelayedArm(ctx, HARBOR_SEEDS[0]);
			const forged: SetupReceipt = {
				...structuredClone(day31Receipt),
				day: forgedDay,
				debit: day31Receipt.debit + 100
			};
			const receipts = keepsDay31Receipt
				? [result.setup, structuredClone(day31Receipt), forged]
				: [result.setup, forged];
			const evidence = summarizeHarborHorizonArm(result, {
				expectedInitialStoreCount: 1,
				expectedFinalStoreCount: 2,
				days: HARBOR_DELAYED_DAYS,
				receipts,
				expectUpgrade: false,
				expectTargets: true
			});
			expect(evidence.invalidReasons).toContain(uncoveredReason);
			let reconciliationCash = result.setup.cashAfter;
			for (const receipt of receipts.slice(1)) reconciliationCash -= receipt.debit;
			let totalOperating = 0;
			let totalFinancing = 0;
			for (const report of result.game.reports) {
				reconciliationCash += report.operatingCashFlow + report.financingCashFlow;
				totalOperating += report.operatingCashFlow;
				totalFinancing += report.financingCashFlow;
			}
			const totalDirectDebits = receipts.reduce((total, receipt) => total + receipt.debit, 0);
			expect(evidence.totalDirectDebits).toBe(totalDirectDebits);
			expect(evidence.invalidReasons).toContain(
				`cash continuity: terminal cash ${formatMoney(result.game.reports[92]!.cashAfter)} does not equal founding cash ${formatMoney(result.setup.debit + result.setup.cashAfter)} - total direct debits ${formatMoney(totalDirectDebits)} + operating cash flow ${formatMoney(totalOperating)} + financing cash flow ${formatMoney(totalFinancing)} (expected ${formatMoney(reconciliationCash)})`
			);
			// Without the forged +100 the accumulator would have matched the real
			// terminal cash — the mismatch is caused by the forged receipt alone.
			let reconciliationWithoutForged = result.setup.cashAfter - day31Receipt.debit;
			for (const report of result.game.reports) {
				reconciliationWithoutForged += report.operatingCashFlow + report.financingCashFlow;
			}
			expect(reconciliationWithoutForged).toBe(result.game.reports[92]!.cashAfter);
		});
	});

	it('requires the delayed opening receipt to sit at the day-31 boundary', (ctx) => {
		const { result, day31Receipt } = completedDelayedArm(ctx, HARBOR_SEEDS[0]);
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

	it('rejects receipts declared out of day order', (ctx) => {
		const { result, day31Receipt } = completedDelayedArm(ctx, HARBOR_SEEDS[0]);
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

	it('enforces the declared final count on the last receipt and the terminal state', (ctx) => {
		const { result, day31Receipt } = completedDelayedArm(ctx, HARBOR_SEEDS[0]);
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

describe('HPA-1102 terminal-vs-last-receipt comparison mode', () => {
	/** The real seed-20260503 one-store run (memoized), guarded to a completed trajectory. */
	function realOneStoreRun(ctx: TestContext) {
		const run = realDelayedMatrix().find(
			(entry) => entry.seed === FIRST_SEED && entry.arm === 'one'
		)!;
		if (run.result.status !== 'complete') {
			ctx.skip(
				`real one-store arm for seed ${FIRST_SEED} is not a completed trajectory: ${run.result.reason}`
			);
		}
		return run.result;
	}

	it('flags a one-store arm whose day-one receipt reverses the terminal product order', (ctx) => {
		const result = realOneStoreRun(ctx);
		const forgedSetup = structuredClone(result.setup);
		forgedSetup.stores[0]!.openingLots.reverse();
		const storeId = forgedSetup.stores[0]!.id;
		const terminalProductIds = result.game.stores
			.find((store) => store.id === storeId)!
			.products.map((product) => product.productId);
		const receiptProductIds = forgedSetup.stores[0]!.openingLots.map((lot) => lot.productId);
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: 1,
			days: HARBOR_DELAYED_DAYS,
			receipts: [forgedSetup],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		// The day-one receipt is the LAST declared receipt here: with the flag
		// on, its ordered opening-lot ids are compared to the terminal store.
		expect(evidence.invalidReasons).toEqual([
			`terminal store ${storeId} product ids [${terminalProductIds.join(', ')}] do not match the day-1 receipt ordered ids [${receiptProductIds.join(', ')}]`
		]);
	});

	it('invalidates the one-store judgment on the same reversed day-one receipt (HPA-1102 path)', (ctx: TestContext) => {
		// The same forge through the HPA-1102 path: the FULL cloned matrix with
		// the first seed's one-store arm's day-one receipt lots reversed —
		// the judgment must turn INVALID via the terminal-vs-last-receipt
		// identity reason carried on that slot's evidence.
		const runs: DelayedExpansionArmRun[] = realDelayedMatrix().map((run) => ({
			...run,
			// Results are cloned so the memoized matrix stays pristine; the
			// hooks are read-only in the summarizer and shared by reference.
			result: structuredClone(run.result)
		}));
		const oneRun = runs.find(
			(candidate) => candidate.seed === FIRST_SEED && candidate.arm === 'one'
		)!;
		if (oneRun.result.status !== 'complete') {
			ctx.skip(
				`real one-store arm for seed ${FIRST_SEED} is not a completed trajectory: ${oneRun.result.reason}`
			);
		}
		for (const store of oneRun.result.setup.stores) store.openingLots.reverse();
		const summaries = summarizeDelayedExpansionMatrix(runs);
		const storeId = oneRun.result.setup.stores[0]!.id;
		const terminalProductIds = oneRun.result.game.stores
			.find((store) => store.id === storeId)!
			.products.map((product) => product.productId);
		const receiptProductIds = oneRun.result.setup.stores[0]!.openingLots.map(
			(lot) => lot.productId
		);
		const productOrderReason = `terminal store ${storeId} product ids [${terminalProductIds.join(', ')}] do not match the day-1 receipt ordered ids [${receiptProductIds.join(', ')}]`;
		// The slot stays a completed trajectory; the identity reason lives in
		// its evidence — exactly that one reason, nothing else.
		expect(trajectorySlot(summaries, FIRST_SEED, 'one').evidence.invalidReasons).toEqual([
			productOrderReason
		]);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(
			judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'one')?.invalidReasons
		).toEqual([`one-store arm: ${productOrderReason}`]);
	});

	it('keeps the legacy projection unchanged on the same reversed day-one receipt', (ctx) => {
		const pristine = realOneStoreRun(ctx);
		const forged = structuredClone(pristine);
		forged.setup.stores[0]!.openingLots.reverse();
		const legacyOptions = {
			expectedStoreCount: 1 as const,
			expectUpgrade: false,
			expectTargets: true
		};
		// Parity: the legacy projection's reasons on the forged receipt equal its
		// reasons on the pristine run — no new terminal-vs-receipt reason, and
		// the historical day-one-to-final checks are order-blind.
		expect(summarizeHarborDiagnosticArm(forged, legacyOptions).invalidReasons).toEqual(
			summarizeHarborDiagnosticArm(pristine, legacyOptions).invalidReasons
		);
	});

	it('treats the last receipt as the sole terminal-catalog authority for flag-on arms', (ctx) => {
		// W2 pin: with `compareTerminalToLastReceipt` the day-one snapshot is
		// never a catalog authority — permuting ONLY the snapshot's product
		// order yields no catalog and no identity reason (the matching day-one
		// receipt stays the sole authority), while the legacy projection still
		// flags the same forge through its historical day1→final comparison.
		const pristine = realOneStoreRun(ctx);
		const forged = structuredClone(pristine);
		forged.day1.stores[0]!.products.reverse();
		const evidence = summarizeHarborHorizonArm(forged, {
			expectedInitialStoreCount: 1,
			days: HARBOR_DELAYED_DAYS,
			receipts: [forged.setup],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		expect(evidence.productCatalogUnchanged).toBe(true);
		expect(
			evidence.invalidReasons.filter(
				(reason) =>
					reason.includes('store product catalog changed') ||
					reason.includes('do not match the day-1 receipt ordered ids')
			)
		).toEqual([]);
		const legacy = summarizeHarborDiagnosticArm(forged, {
			expectedStoreCount: 1,
			expectUpgrade: false,
			expectTargets: true
		});
		expect(legacy.productCatalogUnchanged).toBe(false);
		expect(
			armValidityReasons(legacy, {
				role: 'one-store',
				upgradeDay: null,
				freeReceiptsInvalid: true,
				catalogComparable: true
			})
		).toContain('one-store arm store product catalog changed across the run');
	});
});

describe('HPA-1102 per-close report-row coverage', () => {
	/** Only the per-close coverage reasons: a deleted row also causes stock-balance reasons, which stay out of the pin. */
	function coverageReasons(evidence: HorizonArmEvidence): string[] {
		return evidence.invalidReasons.filter((reason) => reason.includes('has no report row'));
	}

	/** The real completed seed-20260503 one-store run (memoized) as a fresh clone. */
	function clonedOneStoreRun(ctx: TestContext) {
		const run = realDelayedMatrix().find(
			(entry) => entry.seed === FIRST_SEED && entry.arm === 'one'
		)!;
		if (run.result.status !== 'complete') {
			ctx.skip(
				`real one-store arm for seed ${FIRST_SEED} is not a completed trajectory: ${run.result.reason}`
			);
		}
		return structuredClone(run.result);
	}

	it('flags a deleted store row and a deleted pinned-SKU row on the one-store arm', (ctx: TestContext) => {
		const forged = clonedOneStoreRun(ctx);
		const storeId = forged.setup.stores[0]!.id;
		// Close 40 keeps the store row but loses its pinned snacks row; close 41
		// loses the whole store row: the SKU reason is DISCOVERED first (close
		// 40 before 41) yet the store reason must still be EMITTED before it
		// (stores sort ahead of their SKUs), so discovery order cannot pass.
		const close40 = forged.game.reports.find((report) => report.day === 40)!;
		const row40 = close40.storeReports.find((row) => row.storeId === storeId)!;
		row40.productReports = row40.productReports.filter(
			(row) => row.productId !== HARBOR_TARGET_PRODUCT_IDS[1]
		);
		const close41 = forged.game.reports.find((report) => report.day === 41)!;
		close41.storeReports = close41.storeReports.filter((row) => row.storeId !== storeId);
		const evidence = summarizeHarborHorizonArm(forged, {
			expectedInitialStoreCount: 1,
			days: HARBOR_DELAYED_DAYS,
			receipts: [forged.setup],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		// Exactly the two coverage reasons — count 1, the right first closes,
		// and the day-1 birth day.
		expect(coverageReasons(evidence)).toEqual([
			`store ${storeId} has no report row on 1 close(s) after its day-1 opening receipt (first close 41)`,
			`store ${storeId} ${HARBOR_TARGET_PRODUCT_IDS[1]} has no report row on 1 close(s) (first close 40)`
		]);
	});

	it('flags duplicated active store and pinned-SKU rows', (ctx: TestContext) => {
		const forged = clonedOneStoreRun(ctx);
		const storeId = forged.setup.stores[0]!.id;
		const close40 = forged.game.reports.find((report) => report.day === 40)!;
		const storeRow40 = close40.storeReports.find((row) => row.storeId === storeId)!;
		close40.storeReports.push({ ...storeRow40, productReports: [] });
		const close41 = forged.game.reports.find((report) => report.day === 41)!;
		const storeRow41 = close41.storeReports.find((row) => row.storeId === storeId)!;
		const duplicatedProductRow = storeRow41.productReports.find(
			(row) => row.productId === HARBOR_TARGET_PRODUCT_IDS[0]
		)!;
		storeRow41.productReports.push({ ...duplicatedProductRow });
		const duplicatedProductId = duplicatedProductRow.productId;

		const evidence = summarizeHarborHorizonArm(forged, {
			expectedInitialStoreCount: 1,
			days: HARBOR_DELAYED_DAYS,
			receipts: [forged.setup],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		expect(evidence.invalidReasons).toContain(
			`store ${storeId} has multiple report rows on 1 close(s) after its day-1 opening receipt (first close 40)`
		);
		expect(evidence.invalidReasons).toContain(
			`store ${storeId} ${duplicatedProductId} has multiple report rows on 1 close(s) (first close 41)`
		);
	});

	it("flags a deleted delayed-arm row with the new store's day-31 birth day", (ctx: TestContext) => {
		const run = delayedArm(FIRST_SEED);
		if (run.result.status !== 'complete') {
			ctx.skip(
				`real delayed arm for seed ${FIRST_SEED} is not a completed trajectory: ${run.result.reason}`
			);
		}
		const day31Receipt = run.hook.receipt;
		if (!day31Receipt) throw new Error('completed delayed arm has no day-31 receipt');
		const forged = structuredClone(run.result);
		const close45 = forged.game.reports.find((report) => report.day === 45)!;
		close45.storeReports = close45.storeReports.filter((row) => row.storeId !== 'store-2');
		const evidence = summarizeHarborHorizonArm(forged, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [forged.setup, day31Receipt],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		// The birth day is the store's FIRST receipt appearance (day 31), so the
		// reason names day 31 — not the close where the row went missing.
		expect(coverageReasons(evidence)).toEqual([
			'store store-2 has no report row on 1 close(s) after its day-31 opening receipt (first close 45)'
		]);
	});

	it('orders coverage reasons across stores and within a store by pinned SKU', (ctx: TestContext) => {
		const run = delayedArm(FIRST_SEED);
		if (run.result.status !== 'complete') {
			ctx.skip(
				`real delayed arm for seed ${FIRST_SEED} is not a completed trajectory: ${run.result.reason}`
			);
		}
		const forged = structuredClone(run.result);
		// store-2 loses its whole row on closes 45 and 47: one store reason,
		// counting 2 at first close 45 (a missing store row suppresses the
		// per-SKU scan for that close, so store-2 gets no SKU reasons).
		for (const day of [45, 47]) {
			const close = forged.game.reports.find((report) => report.day === day)!;
			close.storeReports = close.storeReports.filter((row) => row.storeId !== 'store-2');
		}
		// store-1 keeps every store row (the per-SKU scan keeps running) but
		// loses one pinned SKU per close: snacks on close 50, water on 52 —
		// two per-SKU reasons, count 1 each. Snacks is DISCOVERED first (close
		// 50 before 52), so pinned-SKU order — not close order — must put
		// water's reason first.
		const close50 = forged.game.reports.find((report) => report.day === 50)!;
		const row50 = close50.storeReports.find((row) => row.storeId === 'store-1')!;
		row50.productReports = row50.productReports.filter(
			(row) => row.productId !== HARBOR_TARGET_PRODUCT_IDS[1]
		);
		const close52 = forged.game.reports.find((report) => report.day === 52)!;
		const row52 = close52.storeReports.find((row) => row.storeId === 'store-1')!;
		row52.productReports = row52.productReports.filter(
			(row) => row.productId !== HARBOR_TARGET_PRODUCT_IDS[0]
		);
		const evidence = summarizeHarborHorizonArm(forged, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [forged.setup, run.hook.receipt!],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		// Pin only these three reasons — by their indices in invalidReasons
		// (the forged rows also cause stock-balance reasons, which stay out of
		// the pin): store-1's SKU reasons in pinned-SKU order, then store-2's
		// store reason. Cross-store AND within-store order at once, with the
		// exact counts and first closes baked into the searched messages.
		const reasons = evidence.invalidReasons;
		const waterAt = reasons.indexOf(
			`store store-1 ${HARBOR_TARGET_PRODUCT_IDS[0]} has no report row on 1 close(s) (first close 52)`
		);
		const snacksAt = reasons.indexOf(
			`store store-1 ${HARBOR_TARGET_PRODUCT_IDS[1]} has no report row on 1 close(s) (first close 50)`
		);
		const store2At = reasons.indexOf(
			'store store-2 has no report row on 2 close(s) after its day-31 opening receipt (first close 45)'
		);
		expect(waterAt).toBeGreaterThanOrEqual(0);
		expect(snacksAt).toBeGreaterThan(waterAt);
		expect(store2At).toBeGreaterThan(snacksAt);
	});

	it('reports no coverage reasons on the untouched arms', (ctx: TestContext) => {
		const one = clonedOneStoreRun(ctx);
		const oneEvidence = summarizeHarborHorizonArm(one, {
			expectedInitialStoreCount: 1,
			days: HARBOR_DELAYED_DAYS,
			receipts: [one.setup],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		expect(coverageReasons(oneEvidence)).toEqual([]);
		const delayedRun = delayedArm(FIRST_SEED);
		if (delayedRun.result.status !== 'complete') {
			ctx.skip(
				`real delayed arm for seed ${FIRST_SEED} is not a completed trajectory: ${delayedRun.result.reason}`
			);
		}
		const delayedEvidence = summarizeHarborHorizonArm(delayedRun.result, {
			expectedInitialStoreCount: 1,
			expectedFinalStoreCount: 2,
			days: HARBOR_DELAYED_DAYS,
			receipts: [delayedRun.result.setup, delayedRun.hook.receipt!],
			expectUpgrade: false,
			expectTargets: true,
			compareTerminalToLastReceipt: true
		});
		expect(coverageReasons(delayedEvidence)).toEqual([]);
	});
});

describe('HPA-1102 typed staffing-shortage recognition', () => {
	it('records the typed shortage error as the policy stop with its message preserved', () => {
		// Force the shortage purely: a real founded, staffed game with an empty
		// candidate market — the playbook cannot hire for the day-31 store, so
		// coverage genuinely fails. No evidence is forged.
		const seed = HARBOR_SEEDS[0];
		const founded = setupSingleHarborStore(createFoundingGame('convenience', seed).game, seed).game;
		const shortMarket = { ...founded, hiringCandidates: [] };
		const hook = createDelayedHarborStoreHook(shortMarket, seed);
		let thrown: unknown;
		try {
			hook.onDay(shortMarket, DELAYED_EXPANSION_OPEN_DAY);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toBeInstanceOf(HarborStaffingShortageError);
		const shortage = thrown as HarborStaffingShortageError;
		expect(shortage.message).toMatch(
			/^store .+ not fully staffed after playbook \(manager shortage \d+, general shortage \d+\)$/u
		);
		// The hook maps exactly this typed error to the policy-stop reason.
		expect(hook.policyFailureReason).toBe(shortage.message);
	});

	it('an ordinary same-text error stays an ordinary failure and the typed shortage is recognized, both through the hook', () => {
		const message =
			'store store-2 not fully staffed after playbook (manager shortage 1, general shortage 2)';
		const seed = HARBOR_SEEDS[0];
		const founded = setupSingleHarborStore(createFoundingGame('convenience', seed).game, seed).game;
		// The real day-31 state: a native one-store run (setup + paid targets)
		// advanced to the open day — the exact state the runner hands the hook
		// on the actual day-31 boundary.
		let day31: GameState | undefined;
		const prefix = runHarborDiagnosticArm({
			seed,
			arm: 'probe',
			setup: setupSingleHarborStore,
			expectedStoreCount: 1,
			applyTargets: true,
			upgradeDay: null,
			days: DELAYED_EXPANSION_OPEN_DAY,
			onDay: (state, day) => {
				if (day === DELAYED_EXPANSION_OPEN_DAY) day31 = state;
				return state;
			}
		});
		if (prefix.status !== 'complete') {
			throw new Error(`day-31 prefix run did not complete: ${prefix.reason}`);
		}
		if (!day31) throw new Error('day-31 prefix run never reached the day-31 hook');
		// (i) A plain Error with the shortage's exact text, thrown by the
		// injected staff on a real day-31 hook call: rethrown unchanged — the
		// same error instance, never wrapped — and recognition stays off.
		const plainShortage = new Error(message);
		const plainHook = createDelayedHarborStoreHook(founded, seed, {
			staff: () => {
				throw plainShortage;
			}
		});
		let plainThrown: unknown;
		try {
			plainHook.onDay(day31, DELAYED_EXPANSION_OPEN_DAY);
		} catch (error) {
			plainThrown = error;
		}
		expect(plainThrown).toBe(plainShortage);
		expect(plainThrown).not.toBeInstanceOf(HarborStaffingShortageError);
		expect((plainThrown as Error).message).toBe(message);
		expect(plainHook.policyFailureReason).toBeUndefined();

		// (ii) The typed shortage through the same seam on the same call shape:
		// recognized as the policy stop; the typed error itself propagates
		// unchanged (no replacement throw), with its message preserved.
		const typedShortage = new HarborStaffingShortageError(message);
		const typedHook = createDelayedHarborStoreHook(founded, seed, {
			staff: () => {
				throw typedShortage;
			}
		});
		let typedThrown: unknown;
		try {
			typedHook.onDay(day31, DELAYED_EXPANSION_OPEN_DAY);
		} catch (error) {
			typedThrown = error;
		}
		expect(typedThrown).toBe(typedShortage);
		expect(typedHook.policyFailureReason).toBe(message);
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

/**
 * Synthetic slot summaries for the pure decision table: every fixture is a
 * VALID completed trajectory or a recognized policy-failure slot — no forged
 * runner results, no stopped-prefix scaffolding. Mutations flip exactly one
 * gate at a time.
 */
const FIRST_SEED = HARBOR_SEEDS[0];
const SECOND_SEED = HARBOR_SEEDS[1];

function receiptFixture(day: number, storeIds: readonly string[]): SetupReceipt {
	return {
		day,
		debit: 0,
		cashAfter: 20_000,
		stores: storeIds.map((id) => ({
			id,
			tileId: `tile-${id}`,
			level: 1,
			coverage: 100,
			shortage: { manager: 0, general: 0 },
			openingLots: HARBOR_TARGET_PRODUCT_IDS.map((productId) => ({ productId, quantity: 12 }))
		})),
		monthlyPayroll: 0,
		loans: [],
		totalAmountDue: 0,
		hasArrears: false,
		repaymentHistory: {
			scheduledPaymentCount: 0,
			onTimePaymentCount: 0,
			missedPaymentCount: 0,
			missRate: 0
		},
		reportsLength: DELAYED_EXPANSION_DAYS,
		industrialBuildings: 0,
		recurringRoutes: 0,
		managerDelegations: 0,
		progressionClaims: 0
	};
}

function evidenceFixture(
	storeIds: readonly string[],
	overrides: Partial<DelayedExpansionArmEvidence> = {}
): DelayedExpansionArmEvidence {
	const base: DelayedExpansionArmEvidence = {
		paidStockSalesBounds: storeIds.flatMap((storeId) =>
			HARBOR_TARGET_PRODUCT_IDS.map((productId) => ({
				storeId,
				productId,
				paidImportUnits: 10,
				paidImportSpend: 120,
				openingFreeUnits: 2,
				otherFreeUnits: 0,
				cumulativeSold: 8,
				lowerBound: 6
			}))
		),
		payrollAt: { 30: 11_000, 60: 11_000 },
		expectedPayroll: 11_000,
		minObservableCash: 5_000,
		missedPayments: 0,
		terminalArrears: false,
		operatingIncomeDays61To90: 3_000,
		operatingCashFlowDays61To90: 2_000,
		reportsComplete: true,
		newPrincipalBorrowed: 0,
		refinancedPrincipal: 0,
		unexpectedSkus: [],
		productCatalogUnchanged: true,
		unexpectedFreeReceipts: 0,
		invalidReasons: [],
		upgrade: undefined
	};
	return { ...base, ...overrides };
}

/** One valid trajectory slot; the one-store control's flows sit below the delayed arm's. */
function slotFixture(seed: number, arm: DelayedExpansionArm): DelayedExpansionTrajectorySlot {
	const foundingId = `store-${seed}-founding`;
	const secondId = `store-${seed}-second`;
	if (arm === 'delayed') {
		const receipts = [
			receiptFixture(1, [foundingId]),
			receiptFixture(DELAYED_EXPANSION_OPEN_DAY, [foundingId, secondId])
		];
		return {
			status: 'complete',
			outcome: 'trajectory',
			seed,
			arm,
			expectedStoreIds: [foundingId, secondId],
			receipts,
			evidence: evidenceFixture([foundingId, secondId], {
				operatingIncomeDays61To90: 4_000,
				operatingCashFlowDays61To90: 3_000
			}),
			directDebit: 9_999,
			tileId: `tile-${secondId}`
		};
	}
	const storeIds = arm === 'one' ? [foundingId] : [foundingId, secondId];
	return {
		status: 'complete',
		outcome: 'trajectory',
		seed,
		arm,
		expectedStoreIds: storeIds,
		receipts: [receiptFixture(1, storeIds)],
		evidence: evidenceFixture(storeIds),
		directDebit: arm === 'one' ? 0 : 9_999
	};
}

function validMatrix(): DelayedExpansionSlotSummary[] {
	return DELAYED_EXPANSION_SLOTS.map(({ seed, arm }) => slotFixture(seed, arm));
}

function trajectorySlot(
	summaries: readonly DelayedExpansionSlotSummary[],
	seed: number,
	arm: DelayedExpansionArm
): DelayedExpansionTrajectorySlot {
	const slot = summaries.find(
		(entry): entry is DelayedExpansionTrajectorySlot =>
			entry.status === 'complete' &&
			entry.outcome === 'trajectory' &&
			entry.seed === seed &&
			entry.arm === arm
	);
	if (!slot) throw new Error(`fixture missing trajectory slot ${seed}/${arm}`);
	return slot;
}

describe('HPA-1102 delayed-expansion decision table (pure)', () => {
	it('GO when all six slots are valid trajectories passing every gate', () => {
		const judged = judgeDelayedExpansionFromSummaries(validMatrix());
		expect(judged.verdict).toBe('GO');
		expect(judged.invalid).toEqual([]);
		expect(judged.policyFailures).toEqual([]);
		expect(judged.arms.map(({ seed, arm }) => ({ seed, arm }))).toEqual(DELAYED_EXPANSION_SLOTS);
		for (const arm of judged.arms) {
			expect(arm.invalidReasons).toEqual([]);
			expect(arm.failures).toEqual([]);
			expect(arm.gateFailures).toEqual([]);
			expect(arm.solvent).toBe(true);
			if (arm.arm === 'delayed') {
				expect(arm.openedAndStaffed).toBe(true);
				expect(arm.incrementalIncomeDays61To90).toBeGreaterThan(0);
				expect(arm.incrementalCashFlowDays61To90).toBeGreaterThan(0);
			}
		}
		expect(exitCodeFor(judged.verdict)).toBe(0);
	});

	/** The exact single solvency failure each case must produce — nothing else. */
	type SolvencyCase = [
		string,
		(slot: DelayedExpansionTrajectorySlot, summaries: DelayedExpansionSlotSummary[]) => void,
		(slot: DelayedExpansionTrajectorySlot) => string
	];
	it.each<SolvencyCase>([
		[
			'zero paid import units on one store/SKU',
			(slot) => {
				slot.evidence.paidStockSalesBounds[0]!.paidImportUnits = 0;
			},
			(slot) =>
				`store ${slot.evidence.paidStockSalesBounds[0]!.storeId} ${slot.evidence.paidStockSalesBounds[0]!.productId} has no paid import receipts (paidImportUnits 0)`
		],
		[
			'a zero paid-stock sales lower bound',
			(slot) => {
				slot.evidence.paidStockSalesBounds[0]!.lowerBound = 0;
			},
			(slot) =>
				`store ${slot.evidence.paidStockSalesBounds[0]!.storeId} ${slot.evidence.paidStockSalesBounds[0]!.productId} paid-stock sales lower bound is 0`
		],
		[
			'negative observable cash',
			(slot) => {
				slot.evidence.minObservableCash = -1;
			},
			() => 'negative observable cash: minimum -1'
		],
		[
			'a missed scheduled installment',
			(slot) => {
				slot.evidence.missedPayments = 1;
			},
			() => '1 missed scheduled installment(s) since setup'
		],
		[
			'terminal loan arrears',
			(slot) => {
				slot.evidence.terminalArrears = true;
			},
			() => 'terminal loan arrears'
		],
		[
			'zero days 61-90 operating income',
			(slot, summaries) => {
				slot.evidence.operatingIncomeDays61To90 = 0;
				// The one-store control goes negative so the incremental gate
				// PASSES (0 − (−1) > 0) and only the solvency gate fails.
				trajectorySlot(summaries, SECOND_SEED, 'one').evidence.operatingIncomeDays61To90 = -1;
			},
			() => 'days 61-90 operating income 0 is not positive'
		],
		[
			'zero days 61-90 operating cash flow',
			(slot, summaries) => {
				slot.evidence.operatingCashFlowDays61To90 = 0;
				trajectorySlot(summaries, SECOND_SEED, 'one').evidence.operatingCashFlowDays61To90 = -1;
			},
			() => 'days 61-90 operating cash flow 0 is not positive'
		]
	])('NO-GO when a delayed arm reports %s', (_label, mutate, expectedReason) => {
		const summaries = validMatrix();
		const slot = trajectorySlot(summaries, SECOND_SEED, 'delayed');
		mutate(slot, summaries);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
		const failed = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		)!;
		// Exactly the one broken solvency criterion — no gate or other failure.
		expect(failed.solvent).toBe(false);
		expect(failed.failures).toEqual([expectedReason(slot)]);
		expect(failed.gateFailures).toEqual([]);
		// The other seed's delayed arm still passes every gate.
		expect(
			judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'delayed')!.failures
		).toEqual([]);
		expect(exitCodeFor(judged.verdict)).toBe(0);
	});

	it.each([
		['zero incremental days 61-90 operating income', { operatingIncomeDays61To90: 3_000 }],
		['negative incremental days 61-90 operating cash flow', { operatingCashFlowDays61To90: 1_999 }]
	])('NO-GO when the delayed arm shows %s vs its one-store control', (_label, overrides) => {
		const summaries = validMatrix();
		const slot = trajectorySlot(summaries, SECOND_SEED, 'delayed');
		slot.evidence = { ...slot.evidence, ...overrides };
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		const failed = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		)!;
		// Solvency alone passes; exactly the one incremental gate fails.
		expect(failed.solvent).toBe(true);
		expect(failed.failures).toEqual([]);
		expect(failed.gateFailures).toHaveLength(1);
		expect(failed.gateFailures[0]).toContain('incremental');
	});

	it('NO-GO when the one-store control reports NaN 61-90 income (NaN delta is not positive)', () => {
		const summaries = validMatrix();
		trajectorySlot(summaries, SECOND_SEED, 'one').evidence.operatingIncomeDays61To90 = NaN;
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		// The control's own non-solvency is diagnostic; the NaN incremental
		// delta must still fail the gate — NO-GO, never GO.
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
		const failed = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		)!;
		expect(failed.solvent).toBe(true);
		expect(failed.failures).toEqual([]);
		expect(failed.gateFailures).toEqual([
			'incremental days 61-90 operating income vs the one-store control NaN is not positive'
		]);
		expect(failed.incrementalIncomeDays61To90).toBeNaN();
		expect(exitCodeFor(judged.verdict)).toBe(0);
	});

	it('NO-GO when exactly one seed fails its delayed gates', () => {
		const summaries = validMatrix();
		trajectorySlot(summaries, SECOND_SEED, 'delayed').evidence.operatingCashFlowDays61To90 = 0;
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		expect(
			judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'delayed')!.failures
		).toEqual([]);
		const failed = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		)!;
		// The solvency OCF gate and the incremental OCF gate are separate lists.
		expect(failed.failures).toEqual(['days 61-90 operating cash flow 0 is not positive']);
		expect(failed.gateFailures).toEqual([
			'incremental days 61-90 operating cash flow vs the one-store control -2,000 is not positive'
		]);
	});

	it('NO-GO on a recognized policy-failure slot, carrying its reason without economics', () => {
		const reason =
			'day-31 openStore on tile tile-store-x-second was rejected by policy: {"reason":"placement"}';
		const summaries = validMatrix().map(
			(slot): DelayedExpansionSlotSummary =>
				slot.seed === FIRST_SEED && slot.arm === 'delayed'
					? {
							status: 'complete',
							outcome: 'policy-failure',
							seed: slot.seed,
							arm: slot.arm,
							reason
						}
					: slot
		);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.invalid).toEqual([]);
		expect(judged.policyFailures).toEqual([{ seed: FIRST_SEED, arm: 'delayed', reason }]);
		// The stopped slot itself carries no economic judgment beyond the reason.
		const stopped = judged.arms.find(
			(entry) => entry.seed === FIRST_SEED && entry.arm === 'delayed'
		)!;
		expect(stopped.solvent).toBe(false);
		expect(stopped.failures).toEqual([]);
		expect(stopped.invalidReasons).toEqual([]);
		expect(exitCodeFor(judged.verdict)).toBe(0);
	});

	it('INVALID when a non-delayed arm carries a policy-failure stop', () => {
		const summaries = validMatrix();
		summaries[1] = {
			status: 'complete',
			outcome: 'policy-failure',
			seed: FIRST_SEED,
			arm: 'immediate',
			reason: 'policy stop'
		} as unknown as DelayedExpansionSlotSummary;
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.policyFailures).toEqual([]);
		const reason = 'immediate arm carries a policy-failure stop, valid only on the delayed arm';
		expect(judged.invalid).toEqual([{ seed: FIRST_SEED, arm: 'immediate', reason }]);
		expect(
			judged.arms.find((entry) => entry.seed === FIRST_SEED && entry.arm === 'immediate')
				?.invalidReasons
		).toEqual([reason]);
	});

	it('INVALID forged one-arm policy stop adds no incremental gate failure to the delayed arm', () => {
		const summaries = validMatrix();
		summaries[0] = {
			status: 'complete',
			outcome: 'policy-failure',
			seed: FIRST_SEED,
			arm: 'one',
			reason: 'policy stop'
		} as unknown as DelayedExpansionSlotSummary;
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: FIRST_SEED,
				arm: 'one',
				reason: 'one-store arm carries a policy-failure stop, valid only on the delayed arm'
			}
		]);
		const delayed = judged.arms.find(
			(entry) => entry.seed === FIRST_SEED && entry.arm === 'delayed'
		)!;
		expect(delayed.invalidReasons).toEqual([]);
		expect(delayed.gateFailures).toEqual([]);
	});

	it('INVALID when expectedStoreIds omit a final-receipt store', () => {
		const summaries = validMatrix();
		const slot = trajectorySlot(summaries, SECOND_SEED, 'delayed');
		const [foundingId, secondId] = slot.expectedStoreIds;
		slot.expectedStoreIds = [foundingId!];
		slot.evidence.paidStockSalesBounds = slot.evidence.paidStockSalesBounds.filter(
			(bound) => bound.storeId !== secondId
		);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		const failed = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		)!;
		expect(failed.invalidReasons).toEqual([
			`delayed arm expected store ids [${foundingId}] do not match the day-31 final receipt store ids [${foundingId}, ${secondId}]`,
			`delayed arm is missing paid-stock evidence for store ${secondId} bottled-water`,
			`delayed arm is missing paid-stock evidence for store ${secondId} snacks`
		]);
	});

	it('stays GO when only an immediate arm is non-solvent (diagnostic only)', () => {
		const summaries = validMatrix();
		const slot = trajectorySlot(summaries, SECOND_SEED, 'immediate');
		slot.evidence.minObservableCash = -1;
		slot.evidence.terminalArrears = true;
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('GO');
		const immediate = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'immediate'
		)!;
		expect(immediate.solvent).toBe(false);
		expect(immediate.failures).toHaveLength(2);
		expect(judged.arms.find((entry) => entry.arm === 'delayed')!.solvent).toBe(true);
	});

	it('INVALID takes precedence over a policy failure elsewhere', () => {
		const summaries = validMatrix().flatMap((slot): DelayedExpansionSlotSummary[] => {
			if (slot.seed === FIRST_SEED && slot.arm === 'delayed') {
				return [
					{
						status: 'complete',
						outcome: 'policy-failure',
						seed: slot.seed,
						arm: slot.arm,
						reason: 'policy stop'
					}
				];
			}
			if (slot.seed === SECOND_SEED && slot.arm === 'immediate') {
				return [
					{
						status: 'invalid',
						seed: slot.seed,
						arm: slot.arm,
						reason: 'immediate arm reports are not the complete ordered days 1..93'
					}
				];
			}
			return [slot];
		});
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.policyFailures).toHaveLength(1);
		expect(
			judged.invalid.some(
				(entry) =>
					entry.seed === SECOND_SEED &&
					entry.arm === 'immediate' &&
					entry.reason.includes('not the complete ordered days 1..93')
			)
		).toBe(true);
		expect(exitCodeFor(judged.verdict)).toBe(1);
	});

	it('INVALID when a slot is missing', () => {
		const summaries = validMatrix().filter(
			(slot) => !(slot.seed === SECOND_SEED && slot.arm === 'delayed')
		);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{
				seed: SECOND_SEED,
				arm: 'delayed',
				reason: 'missing matrix slot: no arm for seed 20260515 arm delayed'
			}
		]);
		expect(exitCodeFor(judged.verdict)).toBe(1);
	});

	it.each([
		[
			'a shortage on the new store',
			(opening: SetupReceipt, foundingId: string) => {
				const second = opening.stores.find((store) => store.id !== foundingId)!;
				second.shortage = { manager: 1, general: 0 };
			}
		]
	])('NO-GO when the delayed day-31 staffing prerequisite fails on %s', (_label, mutate) => {
		const summaries = validMatrix();
		const slot = trajectorySlot(summaries, SECOND_SEED, 'delayed');
		mutate(slot.receipts.at(-1)!, slot.expectedStoreIds[0]!);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		const failed = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		)!;
		// Solvency passes; only the staffing prerequisite gate fails.
		expect(failed.solvent).toBe(true);
		expect(failed.failures).toEqual([]);
		expect(failed.openedAndStaffed).toBe(false);
		expect(failed.gateFailures).toHaveLength(1);
		expect(failed.gateFailures[0]).toContain('day-31');
	});

	it('INVALID when the delayed final receipt carries fewer than the protocol stores', () => {
		const summaries = validMatrix();
		const slot = trajectorySlot(summaries, SECOND_SEED, 'delayed');
		const [foundingId, secondId] = slot.expectedStoreIds;
		slot.receipts.at(-1)!.stores = slot.receipts.at(-1)!.stores.slice(0, 1);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		const mismatch = `delayed arm expected store ids [${foundingId}, ${secondId}] do not match the day-31 final receipt store ids [${foundingId}]`;
		const reasons = [
			mismatch,
			'delayed arm declares 1 distinct store id(s), expected 2',
			`delayed arm has paid-stock evidence outside the expected stores/SKUs: ${secondId} bottled-water`,
			`delayed arm has paid-stock evidence outside the expected stores/SKUs: ${secondId} snacks`
		];
		expect(judged.invalid).toEqual(
			reasons.map((reason) => ({ seed: SECOND_SEED, arm: 'delayed', reason }))
		);
		expect(
			judged.arms.find((entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed')
				?.invalidReasons
		).toEqual(reasons);
	});
});

describe('HPA-1102 missing setup receipt handling', () => {
	it('maps a completed run without its setup receipt to a slot-local INVALID without throwing', (ctx: TestContext) => {
		const runs = realDelayedMatrix();
		const original = runs.find((run) => run.seed === FIRST_SEED && run.arm === 'one')!;
		if (original.result.status !== 'complete') {
			ctx.skip(
				`real one-store arm for seed ${FIRST_SEED} is not a completed trajectory: ${original.result.reason}`
			);
		}
		const forgedResult = structuredClone(original.result);
		Reflect.deleteProperty(forgedResult, 'setup');
		const forgedRun: DelayedExpansionArmRun = {
			seed: FIRST_SEED,
			arm: 'one',
			result: forgedResult
		};

		expect(summarizeDelayedExpansionMatrix([forgedRun])).toEqual([
			{ status: 'invalid', seed: FIRST_SEED, arm: 'one', reason: 'missing setup receipt' }
		]);

		const baseline = summarizeDelayedExpansionMatrix(runs);
		const summaries = summarizeDelayedExpansionMatrix(
			runs.map((run) => (run === original ? forgedRun : run))
		);
		for (const slot of baseline) {
			const after = summaries.find(
				(candidate) => candidate.seed === slot.seed && candidate.arm === slot.arm
			)!;
			if (slot.seed === FIRST_SEED && slot.arm === 'one') {
				expect(after).toEqual({
					status: 'invalid',
					seed: FIRST_SEED,
					arm: 'one',
					reason: 'missing setup receipt'
				});
			} else {
				expect(after).toEqual(slot);
			}
		}
	});

	it('excludes a delayed run without its setup receipt from the pinned-tile comparison', (ctx: TestContext) => {
		const runs = realDelayedMatrix();
		const original = runs.find((run) => run.seed === FIRST_SEED && run.arm === 'delayed')!;
		if (original.result.status !== 'complete') {
			ctx.skip(
				`real delayed arm for seed ${FIRST_SEED} is not a completed trajectory: ${original.result.reason}`
			);
		}
		if (!original.hook) {
			ctx.skip(`real delayed arm for seed ${FIRST_SEED} has no day-31 hook`);
		}
		const forgedResult = structuredClone(original.result);
		Reflect.deleteProperty(forgedResult, 'setup');
		const forgedRun: DelayedExpansionArmRun = {
			...original,
			result: forgedResult,
			hook: { ...original.hook, tileId: 'forged-pinned-tile' }
		};

		const baseline = summarizeDelayedExpansionMatrix(runs);
		const summaries = summarizeDelayedExpansionMatrix(
			runs.map((run) => (run === original ? forgedRun : run))
		);
		const slot = (seed: number, arm: DelayedExpansionArm, matrix: DelayedExpansionArmRunResult[]) =>
			matrix.find((candidate) => candidate.seed === seed && candidate.arm === arm)!;
		expect(slot(FIRST_SEED, 'delayed', summaries)).toEqual({
			status: 'invalid',
			seed: FIRST_SEED,
			arm: 'delayed',
			reason: 'missing setup receipt'
		});
		expect(slot(FIRST_SEED, 'immediate', summaries)).toEqual(
			slot(FIRST_SEED, 'immediate', baseline)
		);
	});
});

/**
 * No-hook summarizer path (decision-table-free): a delayed run with no hook
 * and an invalid runner result summarizes as that runner reason — never a
 * throw — and the judge returns INVALID through the normal path.
 */
describe('HPA-1102 delayed run without a day-31 hook', () => {
	it('summarizes an invalid no-hook delayed run with its own reason and judges INVALID', () => {
		const reason = 'no legal expansion candidate in any opened retail city';
		const runs: DelayedExpansionArmRun[] = [
			{
				seed: SECOND_SEED,
				arm: 'delayed',
				result: {
					status: 'invalid',
					seed: SECOND_SEED,
					arm: 'delayed',
					reason,
					reportsAtFailure: 0
				}
			}
		];
		const summaries = summarizeDelayedExpansionMatrix(runs);
		expect(summaries).toEqual([{ status: 'invalid', seed: SECOND_SEED, arm: 'delayed', reason }]);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
	});

	it('classifies a forged complete no-hook delayed run before any cross-arm check', (ctx: TestContext) => {
		// The real matrix with the seed-20260503 delayed run replaced by a
		// forged complete result carrying NO hook but a day-1 state and a
		// reports-1–30 field that differ from the one-store arm — so both
		// cross-arm prefix checks WOULD fire if the slot participated in them.
		const runs = realDelayedMatrix();
		const baseline = summarizeDelayedExpansionMatrix(runs);
		const original = runs.find((run) => run.seed === FIRST_SEED && run.arm === 'delayed')!;
		const originalResult = original.result;
		if (originalResult.status !== 'complete') {
			ctx.skip(
				`real delayed arm for seed ${FIRST_SEED} is not a completed trajectory: ${originalResult.reason}`
			);
		}
		const forged = structuredClone(originalResult);
		forged.day1.cash -= 1;
		forged.game.reports[0]!.revenue += 1;
		const forgedRuns: DelayedExpansionArmRun[] = runs.map((run) =>
			run === original ? { seed: run.seed, arm: run.arm, result: forged } : run
		);
		const summaries = summarizeDelayedExpansionMatrix(forgedRuns);
		for (const slot of baseline) {
			const after = summaries.find(
				(candidate) => candidate.seed === slot.seed && candidate.arm === slot.arm
			)!;
			if (slot.seed === FIRST_SEED && slot.arm === 'delayed') {
				// Exactly the slot's own evidence defect — never a cross-arm reason.
				expect(after).toEqual({
					status: 'invalid',
					seed: FIRST_SEED,
					arm: 'delayed',
					reason: 'delayed arm produced no day-31 hook'
				});
			} else {
				// The forged seed's one/immediate slots and the other seed's
				// slots are untouched: complete trajectories, no cross-arm reason.
				expect(after).toEqual(slot);
			}
		}
		expect(judgeDelayedExpansionFromSummaries(summaries).verdict).toBe('INVALID');
	});
});

/**
 * Runner-invalid delayed runs that DO carry a hook (controller classification
 * ruling): only the recognized day-30 policy stop enters the pinned-tile
 * check — an accounted NO-GO slot on a matching tile, a shared cross-arm
 * INVALID on a mismatch — while any other runner-invalid run keeps its own
 * reason and never contaminates its seed's one/immediate slots.
 */
describe('HPA-1102 runner-invalid delayed runs and cross-arm isolation', () => {
	/**
	 * The real seed-20260503 immediate-arm tile anchors, guarded to a
	 * completed IMMEDIATE trajectory — the only trajectory these anchors
	 * read; a non-complete real arm skips the test instead of failing it.
	 */
	function realFirstSeedTiles(ctx: TestContext): {
		immediateSecondTileId: string;
		foundingTileId: string;
	} {
		const immediate = realDelayedMatrix().find(
			(run) => run.seed === FIRST_SEED && run.arm === 'immediate'
		)!;
		if (immediate.result.status !== 'complete') {
			ctx.skip(
				`real immediate arm for seed ${FIRST_SEED} is not a completed trajectory: ${immediate.result.reason}`
			);
		}
		return {
			immediateSecondTileId: immediate.result.setup.stores[1]!.tileId,
			// The founding tile cannot host the second store: guaranteed to differ.
			foundingTileId: immediate.result.setup.stores[0]!.tileId
		};
	}

	/** The real matrix with the seed-20260503 delayed run replaced by the forged run. */
	function withForgedDelayedRun(forged: DelayedExpansionArmRun): DelayedExpansionArmRun[] {
		return realDelayedMatrix().map((run) =>
			run.seed === FIRST_SEED && run.arm === 'delayed' ? forged : run
		);
	}

	it('keeps a runner-invalid hooked delayed run out of every cross-arm check', (ctx) => {
		const { foundingTileId, immediateSecondTileId } = realFirstSeedTiles(ctx);
		expect(foundingTileId).not.toBe(immediateSecondTileId);
		const baseline = summarizeDelayedExpansionMatrix(realDelayedMatrix());
		const runnerReason = 'openStore on tile harbor-city-1-1 did not change the game';
		// Runner-invalid at 0 reports (not a recognized policy stop) with a hook
		// whose pinned tile MISMATCHES the immediate arm — the pinned-tile check
		// would fire if this run participated in it.
		const summaries = summarizeDelayedExpansionMatrix(
			withForgedDelayedRun({
				seed: FIRST_SEED,
				arm: 'delayed',
				result: {
					status: 'invalid',
					seed: FIRST_SEED,
					arm: 'delayed',
					reason: runnerReason,
					reportsAtFailure: 0
				},
				hook: { tileId: foundingTileId, onDay: (state) => state }
			})
		);
		for (const slot of baseline) {
			const after = summaries.find(
				(candidate) => candidate.seed === slot.seed && candidate.arm === slot.arm
			)!;
			if (slot.seed === FIRST_SEED && slot.arm === 'delayed') {
				// Exactly the runner's own reason — never a cross-arm reason.
				expect(after).toEqual({
					status: 'invalid',
					seed: FIRST_SEED,
					arm: 'delayed',
					reason: runnerReason
				});
			} else {
				// The forged seed's one/immediate slots and the other seed's
				// slots are untouched: no cross-arm contamination.
				expect(after).toEqual(slot);
			}
		}
		expect(judgeDelayedExpansionFromSummaries(summaries).verdict).toBe('INVALID');
	});

	it('invalidates both arm slots when a recognized policy stop pins a mismatching tile', (ctx) => {
		const { foundingTileId, immediateSecondTileId } = realFirstSeedTiles(ctx);
		const policyFailureReason = `day-31 openStore on tile ${immediateSecondTileId} was rejected by policy: {}`;
		const summaries = summarizeDelayedExpansionMatrix(
			withForgedDelayedRun({
				seed: FIRST_SEED,
				arm: 'delayed',
				result: {
					status: 'invalid',
					seed: FIRST_SEED,
					arm: 'delayed',
					reason: policyFailureReason,
					reportsAtFailure: 30
				},
				hook: { tileId: foundingTileId, onDay: (state) => state, policyFailureReason }
			})
		);
		const crossReason = `immediate arm second-store tile ${immediateSecondTileId} does not match the delayed arm's pinned tile ${foundingTileId}`;
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'delayed')).toEqual({
			status: 'invalid',
			seed: FIRST_SEED,
			arm: 'delayed',
			reason: crossReason
		});
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'immediate')).toEqual({
			status: 'invalid',
			seed: FIRST_SEED,
			arm: 'immediate',
			reason: crossReason
		});
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		// The demoted slot is no longer an accounted policy failure.
		expect(judged.policyFailures).toEqual([]);
	});

	it('overrides an earlier founding mismatch on the immediate slot with the policy-stop tile reason', (ctx) => {
		const runs = realDelayedMatrix();
		const baseline = summarizeDelayedExpansionMatrix(runs);
		const { foundingTileId, immediateSecondTileId } = realFirstSeedTiles(ctx);
		// Fault (i): off-by-$1 founding cash on the one-store arm — the seed's
		// founding-identity check fires FIRST and flags one + immediate.
		const originalOne = runs.find((run) => run.seed === FIRST_SEED && run.arm === 'one')!;
		const mutatedOne = structuredClone(originalOne);
		expect(mutatedOne.result.status).toBe('complete');
		if (mutatedOne.result.status !== 'complete') return;
		mutatedOne.result.setup.debit += 1;
		const immediateResult = runs.find(
			(run) => run.seed === FIRST_SEED && run.arm === 'immediate'
		)!.result;
		expect(immediateResult.status).toBe('complete');
		if (immediateResult.status !== 'complete') return;
		const foundingReason = `founding identity does not match across the seed's completed arms: founding cash ${formatMoney(harborFoundingIdentity(immediateResult.setup).foundingCash)} does not match ${formatMoney(harborFoundingIdentity(mutatedOne.result.setup).foundingCash)}`;
		// Fault (ii): a recognized policy stop whose pinned tile differs from
		// the immediate arm's second-store tile — the tile check fires SECOND.
		const policyFailureReason = `day-31 openStore on tile ${immediateSecondTileId} was rejected by policy: {}`;
		const forgedDelayed: DelayedExpansionArmRun = {
			seed: FIRST_SEED,
			arm: 'delayed',
			result: {
				status: 'invalid',
				seed: FIRST_SEED,
				arm: 'delayed',
				reason: policyFailureReason,
				reportsAtFailure: 30
			},
			hook: { tileId: foundingTileId, onDay: (state) => state, policyFailureReason }
		};
		const summaries = summarizeDelayedExpansionMatrix(
			runs.map((run) =>
				run.seed !== FIRST_SEED
					? run
					: run.arm === 'one'
						? mutatedOne
						: run.arm === 'delayed'
							? forgedDelayed
							: run
			)
		);
		const tileReason = `immediate arm second-store tile ${immediateSecondTileId} does not match the delayed arm's pinned tile ${foundingTileId}`;
		// The one-store slot keeps the founding-identity defect visible.
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'one')).toEqual({
			status: 'invalid',
			seed: FIRST_SEED,
			arm: 'one',
			reason: foundingReason
		});
		// The immediate slot's tile reason OVERRIDES the earlier founding reason:
		// both members of the policy-stop pair carry the same reason.
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'immediate')).toEqual({
			status: 'invalid',
			seed: FIRST_SEED,
			arm: 'immediate',
			reason: tileReason
		});
		// The delayed slot is invalid with the same tile reason — no accounted
		// policy-failure slot remains.
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'delayed')).toEqual({
			status: 'invalid',
			seed: FIRST_SEED,
			arm: 'delayed',
			reason: tileReason
		});
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.policyFailures).toEqual([]);
		// The other seed's slots are untouched.
		for (const slot of baseline) {
			if (slot.seed === FIRST_SEED) continue;
			expect(
				summaries.find((candidate) => candidate.seed === slot.seed && candidate.arm === slot.arm)
			).toEqual(slot);
		}
	});

	it('keeps a recognized policy stop on the pinned tile an accounted NO-GO slot', (ctx) => {
		const { immediateSecondTileId } = realFirstSeedTiles(ctx);
		const baseline = summarizeDelayedExpansionMatrix(realDelayedMatrix());
		const policyFailureReason = `day-31 openStore on tile ${immediateSecondTileId} was rejected by policy: {}`;
		const policyFailureSlot = {
			status: 'complete' as const,
			outcome: 'policy-failure' as const,
			seed: FIRST_SEED,
			arm: 'delayed' as const,
			reason: policyFailureReason
		};
		// The hook pins the SAME tile as the immediate arm's second store.
		const summaries = summarizeDelayedExpansionMatrix(
			withForgedDelayedRun({
				seed: FIRST_SEED,
				arm: 'delayed',
				result: {
					status: 'invalid',
					seed: FIRST_SEED,
					arm: 'delayed',
					reason: policyFailureReason,
					reportsAtFailure: 30
				},
				hook: { tileId: immediateSecondTileId, onDay: (state) => state, policyFailureReason }
			})
		);
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'delayed')).toEqual(
			policyFailureSlot
		);
		// The immediate slot is untouched.
		expect(summaries.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'immediate')).toEqual(
			baseline.find((slot) => slot.seed === FIRST_SEED && slot.arm === 'immediate')
		);
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.policyFailures).toEqual([
			{ seed: FIRST_SEED, arm: 'delayed', reason: policyFailureReason }
		]);
	});
});

/* --- HPA-1102 output fixtures: full horizon evidence, deterministic numbers --- */

/** Full horizon evidence (the narrow fixture's fields plus every display-only field the table reads). */
function horizonEvidenceFixture(
	storeIds: readonly string[],
	overrides: Partial<HorizonArmEvidence> = {}
): HorizonArmEvidence {
	const base: HorizonArmEvidence = {
		paidStockSalesBounds: storeIds.flatMap((storeId) =>
			HARBOR_TARGET_PRODUCT_IDS.map((productId) => ({
				storeId,
				productId,
				paidImportUnits: 10,
				paidImportSpend: 120,
				openingFreeUnits: 2,
				otherFreeUnits: 0,
				cumulativeSold: 8,
				lowerBound: 6
			}))
		),
		payrollAt: { 30: 11_000, 60: 11_000, 90: 11_000 },
		expectedPayroll: 11_000,
		minObservableCash: 5_000,
		missedPayments: 0,
		terminalArrears: false,
		reportsComplete: true,
		newPrincipalBorrowed: 0,
		refinancedPrincipal: 0,
		unexpectedSkus: [],
		productCatalogUnchanged: true,
		unexpectedFreeReceipts: 0,
		invalidReasons: [],
		upgrade: undefined,
		cashAt: { 7: 8_000, 30: 6_500, 60: 4_000, 62: 3_900, 63: 3_800, 90: 3_700, 93: null },
		operatingIncomeDays31To60: 2_500,
		operatingCashFlowDays31To60: 2_000,
		operatingIncomeDays61To90: 3_000,
		operatingCashFlowDays61To90: 2_000,
		totalOperatingCashFlow: 6_000,
		totalFinancingCashFlow: -1_000,
		totalImportSpend: 240,
		firstPaidOrder: null,
		scheduledPayments: 2,
		onTimePayments: 2,
		scheduledPaymentsAtEnd: 3,
		onTimePaymentsAtEnd: 3,
		debtAdjustedCashAt63: 3_000,
		debtAdjustedCashAtHorizon: null,
		totalDirectDebits: 0
	};
	return { ...base, ...overrides };
}

/**
 * One fully valid trajectory slot with arm-level display numbers. Each seed's
 * delayed-vs-baseline cash composition identity holds exactly
 * (cash 93 Δ = −direct debits Δ + total OCF Δ + financing Δ) so the
 * interpretation line is meaningful in the frozen transcript.
 */
function horizonSlotFixture(
	seed: number,
	arm: DelayedExpansionArm
): DelayedExpansionArmRunComplete {
	const foundingId = `store-${seed}-founding`;
	const secondId = `store-${seed}-second`;
	if (arm === 'delayed') {
		const firstSeed = seed === FIRST_SEED;
		const directDebit = firstSeed ? 22_000 : 22_500;
		return {
			status: 'complete',
			outcome: 'trajectory',
			seed,
			arm,
			expectedStoreIds: [foundingId, secondId],
			receipts: [
				receiptFixture(1, [foundingId]),
				receiptFixture(DELAYED_EXPANSION_OPEN_DAY, [foundingId, secondId])
			],
			evidence: horizonEvidenceFixture([foundingId, secondId], {
				operatingIncomeDays61To90: firstSeed ? 4_000 : 4_500,
				operatingCashFlowDays61To90: firstSeed ? 3_000 : 3_600,
				totalOperatingCashFlow: firstSeed ? 10_000 : 10_500,
				totalFinancingCashFlow: firstSeed ? -1_200 : -1_150,
				totalDirectDebits: directDebit,
				cashAt: {
					7: 8_000,
					30: 6_500,
					60: 4_000,
					62: 3_900,
					63: 3_800,
					90: 3_700,
					93: firstSeed ? 13_800 : 13_850
				},
				debtAdjustedCashAtHorizon: firstSeed ? 13_000 : 13_050
			}),
			directDebit,
			tileId: `tile-${secondId}`
		};
	}
	if (arm === 'immediate') {
		return {
			status: 'complete',
			outcome: 'trajectory',
			seed,
			arm,
			expectedStoreIds: [foundingId, secondId],
			receipts: [receiptFixture(1, [foundingId, secondId])],
			evidence: horizonEvidenceFixture([foundingId, secondId], {
				operatingIncomeDays61To90: 3_500,
				operatingCashFlowDays61To90: 2_500,
				totalOperatingCashFlow: 9_000,
				totalFinancingCashFlow: -1_100,
				totalDirectDebits: 20_000,
				cashAt: { 7: 8_000, 30: 6_500, 60: 4_000, 62: 3_900, 63: 3_800, 90: 3_700, 93: 14_900 },
				debtAdjustedCashAtHorizon: 14_400
			}),
			directDebit: 20_000
		};
	}
	return {
		status: 'complete',
		outcome: 'trajectory',
		seed,
		arm,
		expectedStoreIds: [foundingId],
		receipts: [receiptFixture(1, [foundingId])],
		evidence: horizonEvidenceFixture([foundingId], {
			cashAt: { 7: 8_000, 30: 6_500, 60: 4_000, 62: 3_900, 63: 3_800, 90: 3_700, 93: 32_000 },
			debtAdjustedCashAtHorizon: 31_000
		}),
		directDebit: 0
	};
}

function horizonValidMatrix(): DelayedExpansionArmRunComplete[] {
	return DELAYED_EXPANSION_SLOTS.map(({ seed, arm }) => horizonSlotFixture(seed, arm));
}

const FIRST_SEED_DELTA_BLOCKS = [
	`delayed deltas seed ${FIRST_SEED} (delayed − one)`,
	'  operating income days 61-90: +1,000',
	'  operating cash flow days 61-90: +1,000',
	'  actual direct debits: +22,000',
	'  total operating cash flow: +4,000',
	'  total financing cash flow: -200',
	'  cash 93: -18,200',
	'  debt-adjusted cash 93: -18,000',
	'  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (-22,000) + (+4,000) + (-200) = (-18,200)',
	`delayed deltas seed ${FIRST_SEED} (delayed − immediate)`,
	'  operating income days 61-90: +500',
	'  operating cash flow days 61-90: +500',
	'  actual direct debits: +2,000',
	'  total operating cash flow: +1,000',
	'  total financing cash flow: -100',
	'  cash 93: -1,100',
	'  debt-adjusted cash 93: -1,400',
	'  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (-2,000) + (+1,000) + (-100) = (-1,100)'
];

const SECOND_SEED_DELTA_BLOCKS = [
	`delayed deltas seed ${SECOND_SEED} (delayed − one)`,
	'  operating income days 61-90: +1,500',
	'  operating cash flow days 61-90: +1,600',
	'  actual direct debits: +22,500',
	'  total operating cash flow: +4,500',
	'  total financing cash flow: -150',
	'  cash 93: -18,150',
	'  debt-adjusted cash 93: -17,950',
	'  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (-22,500) + (+4,500) + (-150) = (-18,150)',
	`delayed deltas seed ${SECOND_SEED} (delayed − immediate)`,
	'  operating income days 61-90: +1,000',
	'  operating cash flow days 61-90: +1,100',
	'  actual direct debits: +2,500',
	'  total operating cash flow: +1,500',
	'  total financing cash flow: -50',
	'  cash 93: -1,050',
	'  debt-adjusted cash 93: -1,350',
	'  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (-2,500) + (+1,500) + (-50) = (-1,050)'
];

/** Expected literal table header; a removed/merged column fails regardless of the renderer. */
const EXPECTED_TABLE_COLUMNS = [
	'| seed',
	'arm',
	'arm verdict',
	'direct debits',
	'cash 7',
	'cash 30',
	'cash 60',
	'cash 63',
	'cash 90',
	'cash 93',
	'min cash',
	'paid-stock bounds (store×sku: lower bound)',
	'paid-stock coverage',
	'payroll 30',
	'payroll 60',
	'payroll 90',
	'missed (Δ since setup)',
	'on-time/scheduled (lifetime)',
	'terminal arrears',
	'new borrow/refi',
	'op income 31-60',
	'op cash flow 31-60',
	'op income 61-90',
	'op cash flow 61-90',
	'total OCF',
	'total financing',
	'debt-adj cash 93',
	'reason |'
];

const EXPECTED_TABLE_COLUMN_COUNT = 28;

describe('HPA-1102 output formatting and CLI (synthetic, no ticks)', () => {
	it('formats the deterministic table for a fully valid six-slot judgment', () => {
		const summaries = horizonValidMatrix();
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('GO');
		expect(judged.invalid).toEqual([]);

		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		expect(lines).toHaveLength(8);
		expect(EXPECTED_TABLE_COLUMNS).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
		expect(lines[0]!.split(' | ')).toEqual(EXPECTED_TABLE_COLUMNS);
		for (const line of lines) {
			expect(line.split(' | ')).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
		}

		// One full trajectory row pinned cell-for-cell (the delayed arm on the first seed).
		const delayedRow = lines.find((line) => line.startsWith(`| ${FIRST_SEED} | delayed |`))!;
		const expectedDelayedRow = [
			`| ${FIRST_SEED}`,
			'delayed',
			'SOLVENT',
			'22,000',
			'8,000',
			'6,500',
			'4,000',
			'3,800',
			'3,700',
			'13,800',
			'5,000',
			[
				`store-${FIRST_SEED}-founding×bottled-water: 6`,
				`store-${FIRST_SEED}-founding×snacks: 6`,
				`store-${FIRST_SEED}-second×bottled-water: 6`,
				`store-${FIRST_SEED}-second×snacks: 6`
			].join('; '),
			'2/2 stores × 2 skus',
			'11,000',
			'11,000',
			'11,000',
			'0',
			'3/3',
			'no',
			'0/0',
			'2,500',
			'2,000',
			'4,000',
			'3,000',
			'10,000',
			'-1,200',
			'13,000',
			' |'
		].join(' | ');
		expect(delayedRow).toBe(expectedDelayedRow);

		const oneRow = lines.find((line) => line.startsWith(`| ${FIRST_SEED} | one |`))!;
		expect(oneRow).toContain('| SOLVENT | 0 |');
		const immediateRow = lines.find((line) => line.startsWith(`| ${FIRST_SEED} | immediate |`))!;
		expect(immediateRow).toContain('| SOLVENT | 20,000 |');
	});

	it('formats the four available delayed delta blocks from the shared summary', () => {
		const summaries = horizonValidMatrix();
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('GO');
		expect(formatDelayedExpansionDeltas(judged, summaries)).toBe(
			[...FIRST_SEED_DELTA_BLOCKS, ...SECOND_SEED_DELTA_BLOCKS].join('\n')
		);
	});

	it('suppresses only the blocked delta pair and labels the table row for an invalid arm', () => {
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		summaries[3] = {
			status: 'invalid',
			seed: SECOND_SEED,
			arm: 'one',
			reason: 'native setup failed'
		};
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		expect(judged.invalid).toEqual([
			{ seed: SECOND_SEED, arm: 'one', reason: 'native setup failed' }
		]);

		const deltas = formatDelayedExpansionDeltas(judged, summaries);
		expect(deltas).toBe(
			[
				...FIRST_SEED_DELTA_BLOCKS,
				`delayed deltas seed ${SECOND_SEED} (delayed − one)`,
				'  unavailable: one-store arm native setup failed',
				...SECOND_SEED_DELTA_BLOCKS.slice(9)
			].join('\n')
		);
		expect(deltas).not.toContain(`delayed deltas seed ${SECOND_SEED} (delayed − one)\n  operating`);

		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		expect(lines).toHaveLength(8);
		for (const line of lines) {
			expect(line.split(' | ')).toHaveLength(EXPECTED_TABLE_COLUMN_COUNT);
		}
		const invalidRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | one |`))!;
		expect(invalidRow.split(' | ')[2]).toBe('INVALID');
		expect(invalidRow.split(' | ').filter((cell) => cell === '—')).toHaveLength(24);
		expect(invalidRow.endsWith('| native setup failed |')).toBe(true);
		// The delayed arm itself stays valid: SOLVENT is exactly its own economics.
		const delayedRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | delayed |`))!;
		expect(delayedRow).toContain('| SOLVENT | 22,500 |');
	});

	it('renders a policy-failure slot row without economics and suppresses its delta pairs', () => {
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		const reason = 'no legal expansion candidate on day 31';
		summaries[5] = {
			status: 'complete',
			outcome: 'policy-failure',
			seed: SECOND_SEED,
			arm: 'delayed',
			reason
		};
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('NO-GO');
		expect(judged.policyFailures).toEqual([{ seed: SECOND_SEED, arm: 'delayed', reason }]);

		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		const stoppedRow = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | delayed |`))!;
		expect(stoppedRow.split(' | ')[2]).toBe('policy-failure');
		expect(stoppedRow.split(' | ').filter((cell) => cell === '—')).toHaveLength(24);
		expect(stoppedRow.endsWith(`| ${reason} |`)).toBe(true);

		expect(formatDelayedExpansionDeltas(judged, summaries)).toBe(
			[
				...FIRST_SEED_DELTA_BLOCKS,
				`delayed deltas seed ${SECOND_SEED} (delayed − one)`,
				`  unavailable: delayed arm stopped by policy failure: ${reason}`,
				`delayed deltas seed ${SECOND_SEED} (delayed − immediate)`,
				`  unavailable: delayed arm stopped by policy failure: ${reason}`
			].join('\n')
		);
	});

	it('renders an invalid completed trajectory as an INVALID row without any figures', () => {
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		trajectorySlot(summaries, SECOND_SEED, 'delayed').evidence.reportsComplete = false;
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		const judgedArm = judged.arms.find(
			(entry) => entry.seed === SECOND_SEED && entry.arm === 'delayed'
		);
		const invalidReasons = ['delayed arm reports are not the complete ordered days 1..93'];
		expect(judgedArm?.invalidReasons).toEqual(invalidReasons);

		// A judged-invalid COMPLETED trajectory must render exactly like an
		// INVALID row: `—` in every numeric cell, never its usable figures.
		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		const row = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | delayed |`))!;
		const cells = row.split(' | ');
		expect(cells[2]).toBe('INVALID');
		expect(cells.filter((cell) => cell === '—')).toHaveLength(24);
		expect(row.endsWith(`| ${invalidReasons.join('; ')} |`)).toBe(true);

		// Its delta pairs are suppressed by the trajectory's joined reasons.
		const deltas = formatDelayedExpansionDeltas(judged, summaries);
		expect(deltas).toContain(
			`delayed deltas seed ${SECOND_SEED} (delayed − one)\n  unavailable: delayed arm ${invalidReasons.join('; ')}`
		);
		expect(deltas).toContain(
			`delayed deltas seed ${SECOND_SEED} (delayed − immediate)\n  unavailable: delayed arm ${invalidReasons.join('; ')}`
		);
		expect(deltas).toContain(FIRST_SEED_DELTA_BLOCKS[1]!);
	});

	it("suppresses duplicated-slot deltas with the audit reason, not the first entry's stop", () => {
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		const stopReason = 'no legal expansion candidate on day 31';
		// A second summary for the same seed+arm whose FIRST entry is a
		// policy-failure slot: the duplicate audit must win over that stop.
		summaries.splice(5, 0, {
			status: 'complete',
			outcome: 'policy-failure',
			seed: SECOND_SEED,
			arm: 'delayed',
			reason: stopReason
		});
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		const duplicateReason = `duplicate matrix slot: seed ${SECOND_SEED} arm delayed`;
		expect(judged.invalid).toEqual([
			{ seed: SECOND_SEED, arm: 'delayed', reason: duplicateReason }
		]);

		expect(formatDelayedExpansionDeltas(judged, summaries)).toBe(
			[
				...FIRST_SEED_DELTA_BLOCKS,
				`delayed deltas seed ${SECOND_SEED} (delayed − one)`,
				`  unavailable: delayed arm ${duplicateReason}`,
				`delayed deltas seed ${SECOND_SEED} (delayed − immediate)`,
				`  unavailable: delayed arm ${duplicateReason}`
			].join('\n')
		);
		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		const row = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | delayed |`))!;
		expect(row.endsWith(`| ${duplicateReason} |`)).toBe(true);
		expect(row).not.toContain(stopReason);
	});

	it("shows the duplicate audit reason in the table when a duplicated slot's first entry is invalid", () => {
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		const entryReason = 'slot evidence rejected';
		summaries.splice(5, 0, {
			status: 'invalid',
			seed: SECOND_SEED,
			arm: 'delayed',
			reason: entryReason
		});
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		const duplicateReason = `duplicate matrix slot: seed ${SECOND_SEED} arm delayed`;
		expect(judged.invalid).toEqual([
			{ seed: SECOND_SEED, arm: 'delayed', reason: duplicateReason },
			{ seed: SECOND_SEED, arm: 'delayed', reason: entryReason }
		]);
		const joined = `${duplicateReason}; ${entryReason}`;
		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		const row = lines.find((line) => line.startsWith(`| ${SECOND_SEED} | delayed |`))!;
		expect(row.endsWith(`| ${joined} |`)).toBe(true);
		expect(formatDelayedExpansionDeltas(judged, summaries)).toContain(
			`delayed deltas seed ${SECOND_SEED} (delayed − one)\n  unavailable: delayed arm ${joined}`
		);
	});

	it('carries the missing-slot audit reason in the unavailable delta line', () => {
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		summaries.splice(3, 1); // drop the second seed's one-store slot
		const judged = judgeDelayedExpansionFromSummaries(summaries);
		expect(judged.verdict).toBe('INVALID');
		const missingReason = `missing matrix slot: no arm for seed ${SECOND_SEED} arm one`;
		expect(judged.invalid).toEqual([{ seed: SECOND_SEED, arm: 'one', reason: missingReason }]);

		expect(formatDelayedExpansionDeltas(judged, summaries)).toBe(
			[
				...FIRST_SEED_DELTA_BLOCKS,
				`delayed deltas seed ${SECOND_SEED} (delayed − one)`,
				`  unavailable: one-store arm ${missingReason}`,
				...SECOND_SEED_DELTA_BLOCKS.slice(9)
			].join('\n')
		);
	});

	it('escapes Markdown table separators, backslashes and newlines without changing stderr reasons', () => {
		const backslash = String.fromCharCode(92);
		const reason = `target rejected | stock unchanged\nsecond line ${backslash}|`;
		const summaries: DelayedExpansionArmRunResult[] = horizonValidMatrix();
		summaries[3] = { status: 'invalid', seed: SECOND_SEED, arm: 'one', reason };
		const judged = judgeDelayedExpansionFromSummaries(summaries);

		const lines = formatDelayedExpansionTable(judged, summaries).split('\n');
		expect(lines).toHaveLength(8);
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
			expect(main(summaries)).toBe(1);
			expect(errorSpy).toHaveBeenCalledWith(
				`harbor-delayed-expansion INVALID: seed ${SECOND_SEED} arm one: ${reason}`
			);
			expect(logSpy.mock.calls[0]![0]).toBe('verdict: INVALID');
		} finally {
			logSpy.mockRestore();
			errorSpy.mockRestore();
		}
	});

	it('maps the CLI verdict to stdout lines, stderr INVALID reasons and exit codes', () => {
		const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const summaries = horizonValidMatrix();
			const judged = judgeDelayedExpansionFromSummaries(summaries);
			expect(judged.verdict).toBe('GO');
			expect(main(summaries)).toBe(0);
			expect(logSpy.mock.calls.map((call) => call[0])).toEqual([
				'verdict: GO',
				formatDelayedExpansionTable(judged, summaries),
				formatDelayedExpansionDeltas(judged, summaries)
			]);
			expect(errorSpy).not.toHaveBeenCalled();

			logSpy.mockClear();
			errorSpy.mockClear();
			// A recognized policy failure is a valid NO-GO: exit 0, empty stderr.
			const stopped: DelayedExpansionArmRunResult[] = horizonValidMatrix();
			stopped[5] = {
				status: 'complete',
				outcome: 'policy-failure',
				seed: SECOND_SEED,
				arm: 'delayed',
				reason: 'no legal expansion candidate on day 31'
			};
			expect(main(stopped)).toBe(0);
			expect(logSpy.mock.calls[0]![0]).toBe('verdict: NO-GO');
			expect(logSpy.mock.calls).toHaveLength(3);
			expect(errorSpy).not.toHaveBeenCalled();

			logSpy.mockClear();
			errorSpy.mockClear();
			expect(main([])).toBe(1);
			expect(logSpy.mock.calls[0]![0]).toBe('verdict: INVALID');
			expect(logSpy.mock.calls).toHaveLength(3);
			expect(errorSpy.mock.calls.map((call) => call[0])).toEqual(
				DELAYED_EXPANSION_SLOTS.map(
					({ seed, arm }) =>
						`harbor-delayed-expansion INVALID: seed ${seed} arm ${arm}: missing matrix slot: no arm for seed ${seed} arm ${arm}`
				)
			);
		} finally {
			logSpy.mockRestore();
			errorSpy.mockRestore();
		}
	});
});

describe('HPA-1102 native six-slot delayed-expansion matrix (memoized)', () => {
	it('runs the fixed protocol natively and decides by the fixed rule', () => {
		const runs = realDelayedMatrix();
		expect(runs.map(({ seed, arm }) => ({ seed, arm }))).toEqual(DELAYED_EXPANSION_SLOTS);

		for (const run of runs) {
			const { arm, result } = run;
			if (arm === 'delayed') expect(run.hook, 'delayed arm carries its hook').toBeDefined();
			else expect(run.hook).toBeUndefined();
			if (result.status === 'invalid') {
				// A recognized day-31 policy failure: verify the hook's own reason
				// and the stop count only; no trajectory assertions.
				if (run.hook?.policyFailureReason !== undefined) {
					expect(result.reason).toBe(run.hook.policyFailureReason);
					expect(result.reportsAtFailure).toBe(30);
				}
				continue;
			}
			// Completed trajectory: 93 ordered native closes, terminal day 94.
			expect(result.game.reports.map((report) => report.day)).toEqual(
				Array.from({ length: DELAYED_EXPANSION_DAYS }, (_, index) => index + 1)
			);
			expect(result.game.day).toBe(DELAYED_EXPANSION_DAYS + 1);
			const expectedStores = arm === 'one' ? 1 : 2;
			expect(result.game.stores).toHaveLength(expectedStores);
			// Pinned target readback on every active store (day-1 setup, day-31
			// hook for the delayed arm's new store).
			for (const store of result.game.stores) {
				for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
					const product = store.products.find((candidate) => candidate.productId === productId);
					expect(product, `${store.id} is missing ${productId}`).toBeDefined();
					expect(product!.reorderThreshold).toBe(harborTargetFor(productId));
					expect(product!.targetStock).toBe(harborTargetFor(productId));
				}
			}
			if (arm === 'delayed') {
				const hook = run.hook!;
				expect(hook.policyFailureReason).toBeUndefined();
				expect(hook.receipt).toBeDefined();
				const receipt = hook.receipt!;
				expect(receipt.day).toBe(DELAYED_EXPANSION_OPEN_DAY);
				expect(receipt.stores).toHaveLength(2);
				// The opened store sits on the tile pinned by the arm's own day-1 wrapper.
				expect(receipt.stores.find((store) => store.tileId === hook.tileId)).toBeDefined();
				for (const store of receipt.stores) {
					expect(store.shortage).toEqual({ manager: 0, general: 0 });
				}
				const city = result.game.cities.find((candidate) => candidate.id === 'harbor-city')!;
				expect(receipt.debit).toBe(
					getExpansionSetupCost(getTileById(city, hook.tileId)!, 'convenience')
				);
			}
		}

		const summaries = summarizeDelayedExpansionMatrix(runs);
		expect(summaries.map(({ seed, arm }) => ({ seed, arm }))).toEqual(DELAYED_EXPANSION_SLOTS);

		const judged = judgeDelayedExpansionFromSummaries(summaries);
		// Cross-arm checks and per-slot validity pass: no INVALID entry anywhere
		// (a founding/tile/prefix mismatch would surface here with its reason).
		expect(judged.invalid, judged.invalid.map((entry) => entry.reason).join('; ')).toEqual([]);

		for (const summary of summaries) {
			const run = runs.find((entry) => entry.seed === summary.seed && entry.arm === summary.arm)!;
			if (summary.status === 'complete' && summary.outcome === 'policy-failure') {
				expect(run.result.status).toBe('invalid');
				if (run.result.status === 'invalid') {
					expect(summary.reason).toBe(run.result.reason);
					expect(run.result.reportsAtFailure).toBe(30);
				}
				continue;
			}
			if (summary.status !== 'complete' || summary.outcome !== 'trajectory') {
				throw new Error(
					`slot ${summary.seed}/${summary.arm} is not a completed trajectory: ${
						summary.status === 'invalid' ? summary.reason : 'unexpected complete outcome'
					}`
				);
			}
			const evidence = summary.evidence;
			expect(evidence.invalidReasons, evidence.invalidReasons.join('; ')).toEqual([]);
			expect(evidence.reportsComplete).toBe(true);
			expect(evidence.productCatalogUnchanged).toBe(true);
			expect(evidence.newPrincipalBorrowed).toBe(0);
			expect(evidence.refinancedPrincipal).toBe(0);
			expect(evidence.unexpectedSkus).toEqual([]);
			expect(evidence.unexpectedFreeReceipts).toBe(0);
			expect(evidence.upgrade).toBeUndefined();
			const expectedStores = summary.arm === 'one' ? 1 : 2;
			expect(summary.expectedStoreIds).toHaveLength(expectedStores);
			expect(evidence.paidStockSalesBounds).toHaveLength(
				expectedStores * HARBOR_TARGET_PRODUCT_IDS.length
			);
			expect(summary.directDebit).toBe(evidence.totalDirectDebits);
			// The declared store ids are the actual terminal active stores.
			if (run.result.status === 'complete') {
				expect([...summary.expectedStoreIds].sort()).toEqual(
					run.result.game.stores.map((store) => store.id).sort()
				);
			}
			// The delayed slot pins its expansion tile, and the immediate arm's
			// second store sits on that same tile.
			if (summary.arm === 'delayed') {
				expect(summary.tileId).toBeDefined();
				expect(summary.receipts).toHaveLength(2);
				expect(summary.receipts.at(-1)!.day).toBe(DELAYED_EXPANSION_OPEN_DAY);
				const immediate = summaries.find(
					(entry) => entry.seed === summary.seed && entry.arm === 'immediate'
				);
				if (immediate?.status === 'complete' && immediate.outcome === 'trajectory') {
					expect(immediate.receipts[0]!.stores[1]!.tileId).toBe(summary.tileId);
				}
			}
		}

		// The verdict must follow the fixed rule (spec §5), restated inline over
		// the summaries alone — a judge returning any valid verdict
		// unconditionally would fail here. Solvency is recomputed from the
		// evidence, not read from the judgment; INVALID keeps precedence.
		let anyInvalid = false;
		let anyNoGo = false;
		for (const summary of summaries) {
			if (summary.status === 'invalid') {
				anyInvalid = true;
				continue;
			}
			if (summary.outcome === 'policy-failure') {
				anyNoGo = true;
				continue;
			}
			if (summary.arm !== 'delayed') continue;
			const evidence = summary.evidence;
			const solventInline =
				evidence.paidStockSalesBounds.every(
					(row) => row.paidImportUnits > 0 && row.lowerBound > 0
				) &&
				evidence.minObservableCash >= 0 &&
				evidence.missedPayments === 0 &&
				!evidence.terminalArrears &&
				evidence.operatingIncomeDays61To90 > 0 &&
				evidence.operatingCashFlowDays61To90 > 0;
			const opening = summary.receipts.at(-1)!;
			const openedAndStaffedInline =
				opening.stores.length === 2 &&
				opening.stores.every(
					(store) => store.shortage.manager === 0 && store.shortage.general === 0
				);
			const control = summaries.find((entry) => entry.seed === summary.seed && entry.arm === 'one');
			const controlEvidence =
				control && control.status === 'complete' && control.outcome === 'trajectory'
					? control.evidence
					: undefined;
			const armJudgment = judged.arms.find(
				(entry) => entry.seed === summary.seed && entry.arm === summary.arm
			)!;
			expect(armJudgment.solvent).toBe(solventInline);
			expect(armJudgment.openedAndStaffed).toBe(openedAndStaffedInline);
			if (
				!solventInline ||
				!openedAndStaffedInline ||
				!controlEvidence ||
				// NaN-safe: a NaN delta is not positive, so the gate fires.
				!(evidence.operatingIncomeDays61To90 - controlEvidence.operatingIncomeDays61To90 > 0) ||
				!(evidence.operatingCashFlowDays61To90 - controlEvidence.operatingCashFlowDays61To90 > 0)
			) {
				anyNoGo = true;
			}
		}
		const expectedVerdict: 'GO' | 'NO-GO' | 'INVALID' = anyInvalid
			? 'INVALID'
			: anyNoGo
				? 'NO-GO'
				: 'GO';
		expect(judged.verdict).toBe(expectedVerdict);
		expect(exitCodeFor(judged.verdict)).toBe(expectedVerdict === 'INVALID' ? 1 : 0);
		expect(exitCodeFor('INVALID')).toBe(1);
		expect(judged.arms).toHaveLength(6);
	});
});
