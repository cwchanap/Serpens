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
import type { GameState } from '$lib/game/types';
import { createFoundingGame } from './bots';
import {
	HARBOR_SEEDS,
	applyHarborStockTargets,
	diffGameStateLeaves,
	openSecondHarborStore,
	runHarborSelfFundingArm,
	runHarborSelfFundingMatrix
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
