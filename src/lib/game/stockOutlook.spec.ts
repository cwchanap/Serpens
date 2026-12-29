import { describe, expect, it } from 'vitest';
import { simulateDay } from './simulateDay';
import { createNewGame } from './state';
import { buildStockOutlook, getStockStep } from './stockOutlook';
import { buildStoreStockRecoveryViews, type StockRecoveryView } from './stockRecovery';
import type { GameState, ProductId, StoreProduct } from './types';

function view(overrides: Partial<StockRecoveryView> = {}): StockRecoveryView {
	return {
		eligibility: 'eligible-at-current-stock',
		nextCheckDay: 7,
		effectiveLevels: { reorderThreshold: 20, targetStock: 60 },
		salesDaysUntilRefill: 5,
		cycleCap: 70,
		shortOfDemand: false,
		atRisk: false,
		supplyContext: {
			retailCityId: 'harbor-city',
			configuredSupplyCityId: null,
			resolvedSupplyCityId: null
		},
		supplyMode: 'unassigned-import-fallback',
		lastReceipt: null,
		...overrides
	};
}

const shelf = (quantity: number, productId: ProductId = 'bottled-water', receivedDay = 1) =>
	({
		productId,
		lots: quantity > 0 ? [{ receivedDay, quantity }] : []
	}) as StoreProduct;

/** The outlook of a product in the first store of a running game. */
function outlookIn(game: GameState, productId: ProductId) {
	const store = game.stores[0]!;
	return buildStockOutlook(
		store.products.find((product) => product.productId === productId)!,
		buildStoreStockRecoveryViews(game, store.id).get(productId)!,
		game.day
	);
}

const states = (outlook: ReturnType<typeof buildStockOutlook>) =>
	outlook.days.map((day) => day.state);

describe('buildStockOutlook', () => {
	it('counts the whole days of sales on the shelf', () => {
		const outlook = buildStockOutlook(shelf(25), view(), 3);

		expect(outlook).toMatchObject({ stock: 25, dailyDemand: 10, daysLeft: 2 });
	});

	it('empties the shelf and refills it after the check day', () => {
		const { days } = buildStockOutlook(shelf(15), view(), 3);

		expect(days.map((day) => day.day)).toEqual([3, 4, 5, 6, 7, 8, 9]);
		expect(days.map((day) => day.state)).toEqual([
			'stocked',
			'last',
			'empty',
			'empty',
			'empty',
			'stocked',
			'stocked'
		]);
		expect(days.filter((day) => day.delivery).map((day) => day.day)).toEqual([7]);
	});

	it('expects no delivery while the shelf stays above the reorder level', () => {
		const { days } = buildStockOutlook(shelf(200), view(), 3);

		expect(days.some((day) => day.delivery)).toBe(false);
	});

	it('counts exact weeks and levels without rounding errors', () => {
		expect(buildStockOutlook(shelf(9), view({ cycleCap: 9 }), 3).daysLeft).toBe(7);

		// Seven days of 4/7 units leave exactly the reorder level, which needs no refill.
		const { days } = buildStockOutlook(shelf(24), view({ cycleCap: 4, nextCheckDay: 14 }), 8);
		expect(days.some((day) => day.delivery)).toBe(false);
	});

	it('expects no delivery with a zero reorder level or a product without refills', () => {
		const levels = { reorderThreshold: 0, targetStock: 60 };
		const blocked = buildStockOutlook(shelf(0), view({ effectiveLevels: levels }), 3);
		const fixed = buildStockOutlook(
			shelf(0),
			view({ eligibility: 'not-replenishable-product' }),
			3
		);

		expect([...blocked.days, ...fixed.days].some((day) => day.delivery)).toBe(false);
	});

	it('does not guess the days left without sales reports', () => {
		expect(buildStockOutlook(shelf(25), view({ cycleCap: null }), 3)).toMatchObject({
			dailyDemand: null,
			daysLeft: null
		});
		expect(buildStockOutlook(shelf(0), view({ cycleCap: null }), 3).daysLeft).toBe(0);
	});
});

describe('buildStockOutlook without sales reports', () => {
	const unknown = (overrides: Partial<StockRecoveryView> = {}) =>
		view({ cycleCap: null, ...overrides });

	it('knows only what is on the shelf today', () => {
		const outlook = buildStockOutlook(shelf(25), unknown(), 3);

		expect(states(outlook)).toEqual([
			'stocked',
			'unknown',
			'unknown',
			'unknown',
			'unknown',
			'unknown',
			'unknown'
		]);
		expect(outlook.days.some((day) => day.delivery)).toBe(false);
	});

	it('still expects the refill that the current stock already asks for', () => {
		const low = buildStockOutlook(shelf(5), unknown(), 5);
		expect(states(low)).toEqual([
			'stocked',
			'unknown',
			'unknown',
			'stocked',
			'unknown',
			'unknown',
			'unknown'
		]);
		expect(low.days.filter((day) => day.delivery).map((day) => day.day)).toEqual([7]);

		const none = buildStockOutlook(shelf(0), unknown(), 5);
		expect(states(none).slice(0, 4)).toEqual(['empty', 'empty', 'empty', 'stocked']);
	});

	it('promises nothing for a new store', () => {
		const outlook = outlookIn(createNewGame('convenience', 292_507), 'bottled-water');

		expect(new Set(states(outlook).slice(1))).toEqual(new Set(['unknown']));
	});
});

describe('buildStockOutlook for perishable stock', () => {
	it('empties the shelf when the last lot spoils before sales', () => {
		// Received on day 1 with a shelf life of ten days: gone on day 11.
		const outlook = buildStockOutlook(
			shelf(700, 'produce'),
			view({
				cycleCap: 7,
				nextCheckDay: 14,
				effectiveLevels: { reorderThreshold: 30, targetStock: 60 }
			}),
			9
		);

		expect(outlook.daysLeft).toBe(2);
		expect(states(outlook)).toEqual([
			'stocked',
			'stocked',
			'empty',
			'empty',
			'empty',
			'empty',
			'stocked'
		]);
		expect(outlook.days.filter((day) => day.spoiled).map((day) => day.day)).toEqual([11]);
		expect(outlook.days.filter((day) => day.delivery).map((day) => day.day)).toEqual([14]);
	});

	it('keeps younger lots and sells the oldest first', () => {
		const product = {
			productId: 'produce',
			lots: [
				{ receivedDay: 1, quantity: 100 },
				{ receivedDay: 7, quantity: 30 }
			]
		} as StoreProduct;

		const outlook = buildStockOutlook(product, view({ cycleCap: 70, nextCheckDay: 14 }), 10);
		expect(states(outlook).slice(0, 4)).toEqual(['stocked', 'stocked', 'stocked', 'last']);
		expect(outlook.days.some((day) => day.spoiled)).toBe(false);
	});

	it('loses whole units to shrink, like the simulation', () => {
		// Two percent of ten units is nothing, so one sale a day leaves exactly the
		// reorder level on the check day.
		const levels = { reorderThreshold: 3, targetStock: 20 };
		const outlook = buildStockOutlook(
			shelf(10, 'produce'),
			view({ cycleCap: 7, effectiveLevels: levels }),
			1
		);

		expect(outlook.daysLeft).toBe(10);
		expect(outlook.days.some((day) => day.delivery)).toBe(false);
	});

	it('agrees with the simulation on the day the stock spoils', () => {
		let game = createNewGame('grocery', 292_507);
		const [store, ...others] = game.stores;
		game = {
			...game,
			stores: [
				{
					...store!,
					products: store!.products.map((product) =>
						product.productId === 'produce'
							? { ...product, sellingPrice: 14, reorderThreshold: 30 }
							: product
					)
				},
				...others
			]
		};
		while (game.day < 11) game = simulateDay(game);

		const outlook = outlookIn(game, 'produce');
		const sold = simulateDay(game)
			.reports.at(-1)!
			.storeReports[0]!.productReports.find((report) => report.productId === 'produce')!;

		expect(outlook.stock).toBeGreaterThan(0);
		expect(sold.unitsSold).toBe(0);
		expect(outlook.daysLeft).toBe(0);
		expect(states(outlook).slice(0, 4)).toEqual(['empty', 'empty', 'empty', 'empty']);
		expect(outlook.days[0]!.spoiled).toBe(true);
	});
});

describe('getStockStep', () => {
	it('grows with the target', () => {
		expect([10, 20, 50, 200].map(getStockStep)).toEqual([1, 5, 10, 20]);
	});
});
