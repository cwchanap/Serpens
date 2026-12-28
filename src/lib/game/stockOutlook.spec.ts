import { describe, expect, it } from 'vitest';
import { buildStockOutlook, getStockStep } from './stockOutlook';
import type { StockRecoveryView } from './stockRecovery';

function view(overrides: Partial<StockRecoveryView> = {}): StockRecoveryView {
	return {
		eligibility: 'eligible-at-current-stock',
		nextCheckDay: 7,
		effectiveLevels: { reorderThreshold: 20, targetStock: 60 },
		salesDaysUntilRefill: 5,
		cycleCap: 70,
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

const shelf = (quantity: number) => ({
	lots: quantity > 0 ? [{ receivedDay: 1, quantity }] : []
});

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

describe('getStockStep', () => {
	it('grows with the target', () => {
		expect([10, 20, 50, 200].map(getStockStep)).toEqual([1, 5, 10, 20]);
	});
});
