import { describe, expect, test } from 'vitest';
import { createNewGame } from './state';
import {
	buildStockRiskStatusContexts,
	buildStoreStockRecoveryViews,
	getSalesDaysUntilRefill,
	getSellableDemandCap
} from './stockRecovery';
import type {
	DailyProductReport,
	DailyReport,
	GameState,
	ProductId,
	RetailReplenishmentContext,
	StoreProduct
} from './types';

const assignedContext: RetailReplenishmentContext = {
	retailCityId: 'harbor-city',
	configuredSupplyCityId: 'industry-city',
	resolvedSupplyCityId: 'industry-city'
};

const unassignedContext: RetailReplenishmentContext = {
	retailCityId: 'harbor-city',
	configuredSupplyCityId: null,
	resolvedSupplyCityId: null
};

function product(
	productId: ProductId,
	overrides: Partial<StoreProduct> & { initialQuantity?: number } = {}
): StoreProduct {
	const { initialQuantity = 50, ...productOverrides } = overrides;
	return {
		productId,
		brandId: 'common-ground',
		lots: initialQuantity > 0 ? [{ receivedDay: 1, quantity: initialQuantity }] : [],
		reorderThreshold: 10,
		targetStock: 60,
		sellingPrice: 5,
		...productOverrides
	};
}

function storeGame(products: StoreProduct[], overrides: Partial<GameState> = {}): GameState {
	const game = createNewGame('convenience', 292_601);
	return {
		...game,
		stores: [{ ...game.stores[0]!, products }],
		...overrides
	};
}

function receiptReport(
	day: number,
	storeId: string,
	productReports: Pick<DailyProductReport, 'productId' | 'warehouseUnits' | 'importedUnits'>[],
	replenishment: RetailReplenishmentContext | null
): DailyReport {
	return {
		day,
		storeReports: [
			{
				storeId,
				productReports: productReports.map((report) => ({ ...report })),
				replenishment
			}
		]
	} as unknown as DailyReport;
}

function viewFor(game: GameState, productId: ProductId) {
	const view = buildStoreStockRecoveryViews(game, game.stores[0]!.id).get(productId);
	if (!view) {
		throw new Error(`expected a recovery view for ${productId}`);
	}
	return view;
}

describe('buildStoreStockRecoveryViews', () => {
	test('returns an empty map when the store id is unknown', () => {
		expect.assertions(1);
		const game = storeGame([product('snacks', { initialQuantity: 4 })]);

		expect(buildStoreStockRecoveryViews(game, 'store-missing').size).toBe(0);
	});

	test('returns an empty map when the store city does not resolve to a world city', () => {
		expect.assertions(1);
		const game = storeGame([product('snacks', { initialQuantity: 4 })]);
		game.stores = [{ ...game.stores[0]!, cityId: 'not-a-world-city' }];

		expect(buildStoreStockRecoveryViews(game, game.stores[0]!.id).size).toBe(0);
	});

	test('exposes only recovery context and never row-owned product values', () => {
		expect.assertions(7);
		const liveProduct = product('snacks', { initialQuantity: 4 });
		const game = storeGame([liveProduct]);
		const view = viewFor(game, 'snacks');

		// The row already owns stock/status/threshold/target and the map key
		// owns the product identity; the view adds only the missing context:
		// the effective levels, the inclusive day math, and the cycle-risk
		// projection derived from completed reports (task 7).
		expect(Object.keys(view).sort()).toEqual([
			'atRisk',
			'cycleCap',
			'effectiveLevels',
			'eligibility',
			'lastReceipt',
			'nextCheckDay',
			'salesDaysUntilRefill',
			'shortOfDemand',
			'supplyContext',
			'supplyMode'
		]);
		expect('productId' in view).toBe(false);
		expect('currentStock' in view).toBe(false);
		expect('status' in view).toBe(false);
		expect('reorderThreshold' in view).toBe(false);
		expect('targetStock' in view).toBe(false);
		// Day 1 game: the first closing-day check is day 7.
		expect(view.nextCheckDay).toBe(7);
	});

	test('reports eligible-at-current-stock below the reorder threshold', () => {
		expect.assertions(1);
		const view = viewFor(storeGame([product('snacks', { initialQuantity: 9 })]), 'snacks');

		expect(view.eligibility).toBe('eligible-at-current-stock');
	});

	test('reports not-below-threshold exactly at the reorder threshold', () => {
		expect.assertions(1);
		const view = viewFor(storeGame([product('snacks', { initialQuantity: 10 })]), 'snacks');

		expect(view.eligibility).toBe('not-below-threshold');
	});

	test('eligibility follows the caller-supplied effective inventory policy', () => {
		expect.assertions(2);
		// Stock 9 sits between lean's effective threshold (round(10 × 0.75) = 8)
		// and the stored Par threshold (10): lean sees it healthy, the Par base
		// (and generous, round(10 × 1.25) = 13) still see it below threshold.
		const game = storeGame([product('snacks', { initialQuantity: 9 })]);

		expect(
			buildStoreStockRecoveryViews(game, game.stores[0]!.id, 'lean').get('snacks')!.eligibility
		).toBe('not-below-threshold');
		expect(
			buildStoreStockRecoveryViews(game, game.stores[0]!.id, 'generous').get('snacks')!.eligibility
		).toBe('eligible-at-current-stock');
	});

	test('reports blocked-by-zero-threshold for an empty shelf with threshold zero', () => {
		expect.assertions(1);
		const view = viewFor(
			storeGame([product('snacks', { initialQuantity: 0, reorderThreshold: 0 })]),
			'snacks'
		);

		expect(view.eligibility).toBe('blocked-by-zero-threshold');
	});

	test('reports not-replenishable-product outside the archetype catalog', () => {
		expect.assertions(1);
		// Apparel never belongs to the convenience archetype, mirroring the
		// authoritative replenishment guard.
		const view = viewFor(storeGame([product('apparel', { initialQuantity: 4 })]), 'apparel');

		expect(view.eligibility).toBe('not-replenishable-product');
	});

	test('reports assigned-city-with-import-fallback for a resolved supply city', () => {
		expect.assertions(3);
		const view = viewFor(storeGame([product('snacks', { initialQuantity: 4 })]), 'snacks');

		expect(view.supplyMode).toBe('assigned-city-with-import-fallback');
		expect(view.supplyContext.configuredSupplyCityId).toBe('industry-city');
		expect(view.supplyContext.resolvedSupplyCityId).toBe('industry-city');
	});

	test('reports unassigned-import-fallback without a supply assignment', () => {
		expect.assertions(3);
		const game: GameState = {
			...storeGame([product('snacks', { initialQuantity: 4 })]),
			retailSupplyAssignments: []
		};
		const view = viewFor(game, 'snacks');

		expect(view.supplyMode).toBe('unassigned-import-fallback');
		expect(view.supplyContext.configuredSupplyCityId).toBeNull();
		expect(view.supplyContext.resolvedSupplyCityId).toBeNull();
	});

	test('reports unavailable-source-import-fallback for a configured but unavailable source', () => {
		expect.assertions(3);
		const game: GameState = {
			...storeGame([product('snacks', { initialQuantity: 4 })]),
			retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: 'breadbasket-basin' }]
		};
		const view = viewFor(game, 'snacks');

		expect(view.supplyMode).toBe('unavailable-source-import-fallback');
		expect(view.supplyContext.configuredSupplyCityId).toBe('breadbasket-basin');
		expect(view.supplyContext.resolvedSupplyCityId).toBeNull();
	});

	test('selects the latest receipt newest-first by report day', () => {
		expect.assertions(2);
		const game = storeGame([product('snacks', { initialQuantity: 4 })], {
			reports: [
				receiptReport(
					7,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 5, importedUnits: 0 }],
					assignedContext
				),
				receiptReport(
					14,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 2, importedUnits: 3 }],
					assignedContext
				)
			]
		});
		const view = viewFor(game, 'snacks');

		expect(view.lastReceipt?.day).toBe(14);
		expect(view.lastReceipt).toMatchObject({
			warehouseUnits: 2,
			importedUnits: 3,
			outcome: 'mixed'
		});
	});

	test.each([
		[
			'local-only receipt as city-inventory',
			{ warehouseUnits: 5, importedUnits: 0 },
			assignedContext,
			'city-inventory'
		],
		['mixed receipt as mixed', { warehouseUnits: 3, importedUnits: 2 }, assignedContext, 'mixed'],
		[
			'assigned import-only receipt as import-only',
			{ warehouseUnits: 0, importedUnits: 4 },
			assignedContext,
			'import-only'
		],
		[
			'unassigned import receipt as unassigned-import',
			{ warehouseUnits: 0, importedUnits: 4 },
			unassignedContext,
			'unassigned-import'
		]
	] as const)('classifies a %s', (_label, quantities, replenishment, expectedOutcome) => {
		expect.assertions(1);
		const game = storeGame([product('snacks', { initialQuantity: 4 })], {
			reports: [
				receiptReport(7, 'store-1', [{ productId: 'snacks', ...quantities }], replenishment)
			]
		});

		expect(viewFor(game, 'snacks').lastReceipt?.outcome).toBe(expectedOutcome);
	});

	test('skips reports without replenishment context for this store and keeps searching older days', () => {
		expect.assertions(2);
		const game = storeGame([product('snacks', { initialQuantity: 4 })], {
			reports: [
				receiptReport(
					7,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 5, importedUnits: 0 }],
					assignedContext
				),
				// Another store's report carries no evidence for this store.
				receiptReport(
					14,
					'store-2',
					[{ productId: 'snacks', warehouseUnits: 9, importedUnits: 0 }],
					assignedContext
				),
				// A day this store reported but attempted no replenishment.
				receiptReport(
					21,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 8, importedUnits: 0 }],
					null
				)
			]
		});

		const view = viewFor(game, 'snacks');
		expect(view.lastReceipt?.day).toBe(7);
		expect(view.lastReceipt?.warehouseUnits).toBe(5);
	});

	test('skips reports whose product row is missing and keeps searching older days', () => {
		expect.assertions(2);
		const game = storeGame([product('snacks', { initialQuantity: 4 })], {
			reports: [
				receiptReport(
					7,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 5, importedUnits: 0 }],
					assignedContext
				),
				// The store replenished on day 14, but not this product.
				receiptReport(
					14,
					'store-1',
					[{ productId: 'produce', warehouseUnits: 9, importedUnits: 0 }],
					assignedContext
				)
			]
		});

		const view = viewFor(game, 'snacks');
		expect(view.lastReceipt?.day).toBe(7);
		expect(view.lastReceipt?.warehouseUnits).toBe(5);
	});

	test('keeps historical receipt evidence visible when current stock is empty again', () => {
		expect.assertions(3);
		const game = storeGame([product('snacks', { initialQuantity: 0 })], {
			reports: [
				receiptReport(
					7,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 6, importedUnits: 0 }],
					assignedContext
				)
			]
		});
		const view = viewFor(game, 'snacks');

		// Empty shelf again, but still below its (non-zero) threshold.
		expect(view.eligibility).toBe('eligible-at-current-stock');
		expect(view.lastReceipt?.day).toBe(7);
		expect(view.lastReceipt).toMatchObject({
			warehouseUnits: 6,
			importedUnits: 0,
			outcome: 'city-inventory'
		});
	});

	test('leaves lastReceipt null without positive receipt quantities', () => {
		expect.assertions(2);
		const game = storeGame([product('snacks', { initialQuantity: 4 })], {
			reports: [
				receiptReport(
					7,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 0, importedUnits: 0 }],
					assignedContext
				)
			]
		});

		expect(viewFor(game, 'snacks').lastReceipt).toBeNull();
		expect(
			viewFor(storeGame([product('snacks', { initialQuantity: 4 })]), 'snacks').lastReceipt
		).toBeNull();
	});

	test('reading recovery views leaves the game state untouched', () => {
		expect.assertions(6);
		const game = storeGame([product('snacks', { initialQuantity: 4 })], {
			reports: [
				receiptReport(
					7,
					'store-1',
					[{ productId: 'snacks', warehouseUnits: 5, importedUnits: 0 }],
					assignedContext
				)
			]
		});
		const snapshot = structuredClone(game);

		buildStoreStockRecoveryViews(game, game.stores[0]!.id);

		expect(game).toEqual(snapshot);
		expect(game.rngState).toBe(snapshot.rngState);
		expect(game.cash).toBe(snapshot.cash);
		expect(game.reports).toEqual(snapshot.reports);
		expect(game.stores[0]!.products[0]!.lots).toEqual(snapshot.stores[0]!.products[0]!.lots);
		expect(game.retailSupplyAssignments).toEqual(snapshot.retailSupplyAssignments);
	});
});

describe('inclusive sales-day math', () => {
	test.each([
		[1, 7],
		[6, 2],
		[7, 1],
		[8, 7],
		[14, 1]
	])('day %i leaves %i sales days until refill', (day, expected) => {
		expect.assertions(1);
		// Sales happen before the check-day refill, so the check day itself
		// counts as a sales day: salesDaysUntilRefill = nextCheckDay - day + 1.
		expect(getSalesDaysUntilRefill(day)).toBe(expected);
	});
});

function salesReport(
	day: number,
	storeId: string,
	productReports: Pick<
		DailyProductReport,
		'productId' | 'unitsSold' | 'stockoutLostDemand' | 'demandMissed'
	>[]
): DailyReport {
	return {
		day,
		storeReports: [
			{
				storeId,
				productReports: productReports.map((report) => ({ ...report })),
				replenishment: null
			}
		]
	} as unknown as DailyReport;
}

function flatSalesHistory(storeId: string, unitsSold: number): DailyReport[] {
	return Array.from({ length: 7 }, (_, index) =>
		salesReport(index + 1, storeId, [
			{ productId: 'snacks', unitsSold, stockoutLostDemand: 0, demandMissed: 0 }
		])
	);
}

describe('getSellableDemandCap', () => {
	test('caps a flat 12/day at exactly 84 across a full seven-report cycle', () => {
		expect.assertions(1);
		const game = storeGame([product('snacks')], { reports: flatSalesHistory('store-1', 12) });

		expect(getSellableDemandCap(game, 'store-1', 'snacks')).toBe(84);
	});

	test('counts stockout loss as sellable demand and never demandMissed', () => {
		expect.assertions(1);
		const game = storeGame([product('snacks')], {
			reports: Array.from({ length: 7 }, (_, index) =>
				salesReport(index + 1, 'store-1', [
					{ productId: 'snacks', unitsSold: 3, stockoutLostDemand: 3, demandMissed: 100 }
				])
			)
		});

		expect(getSellableDemandCap(game, 'store-1', 'snacks')).toBe(42);
	});

	test('reads only the newest seven reports of the retained window', () => {
		expect.assertions(1);
		const olderZeroDays = Array.from({ length: 3 }, (_, index) =>
			salesReport(index + 1, 'store-1', [
				{ productId: 'snacks', unitsSold: 0, stockoutLostDemand: 0, demandMissed: 0 }
			])
		);
		const game = storeGame([product('snacks')], {
			reports: [...olderZeroDays, ...flatSalesHistoryShifted('store-1', 12, 4)]
		});

		expect(getSellableDemandCap(game, 'store-1', 'snacks')).toBe(84);
	});

	test('averages short history over the available days only', () => {
		expect.assertions(1);
		const game = storeGame([product('snacks')], {
			reports: [
				salesReport(1, 'store-1', [
					{ productId: 'snacks', unitsSold: 6, stockoutLostDemand: 0, demandMissed: 0 }
				])
			]
		});

		expect(getSellableDemandCap(game, 'store-1', 'snacks')).toBe(42);
	});

	test('returns null without usable report history for the store product', () => {
		expect.assertions(3);

		expect(getSellableDemandCap(storeGame([product('snacks')]), 'store-1', 'snacks')).toBeNull();
		expect(
			getSellableDemandCap(
				storeGame([product('snacks')], { reports: flatSalesHistory('store-2', 12) }),
				'store-1',
				'snacks'
			)
		).toBeNull();
		expect(
			getSellableDemandCap(
				storeGame([product('snacks')], { reports: flatSalesHistory('store-1', 12) }),
				'store-1',
				'soft-drinks'
			)
		).toBeNull();
	});
});

function flatSalesHistoryShifted(
	storeId: string,
	unitsSold: number,
	startDay: number
): DailyReport[] {
	return Array.from({ length: 7 }, (_, index) =>
		salesReport(startDay + index, storeId, [
			{ productId: 'snacks', unitsSold, stockoutLostDemand: 0, demandMissed: 0 }
		])
	);
}

describe('cycle risk read model', () => {
	test('a covered product with known history carries the cap and never flags risk', () => {
		expect.assertions(4);
		// 5/day caps at 35; effective target 60 and stock 50 both cover it.
		const game = storeGame([product('snacks')], { reports: flatSalesHistory('store-1', 5) });
		const view = viewFor(game, 'snacks');

		expect(view.cycleCap).toBe(35);
		expect(view.salesDaysUntilRefill).toBe(7);
		expect(view.atRisk).toBe(false);
		expect(view.effectiveLevels.targetStock).toBe(60);
	});

	test('at risk follows current stock against the projected need, even when the target covers the cap', () => {
		expect.assertions(4);
		// 10/day caps at 70; day 1 projects ceil(70 × 7 / 7) = 70 units of need.
		const riskyGame = storeGame([product('snacks')], {
			reports: flatSalesHistory('store-1', 10)
		});

		expect(viewFor(riskyGame, 'snacks').atRisk).toBe(true);
		// An 80 target covers the 70 cap on paper, but the 50 units actually on
		// the shelf still cannot reach the refill — current stock, not target
		// sizing, is the immediate run-dry risk.
		const coveredTarget = storeGame([product('snacks', { targetStock: 80 })], {
			reports: flatSalesHistory('store-1', 10)
		});
		expect(viewFor(coveredTarget, 'snacks').atRisk).toBe(true);
		// 70 on hand meets the projected need even though the 60 target sits
		// under the cap.
		const coveredStock = storeGame([product('snacks', { initialQuantity: 70 })], {
			reports: flatSalesHistory('store-1', 10)
		});
		expect(viewFor(coveredStock, 'snacks').atRisk).toBe(false);
		// Strict comparison: stock exactly at the projected need is not at risk.
		expect(viewFor(coveredStock, 'snacks').cycleCap).toBe(70);
	});

	test('flags a shelf below the remaining cycle need even when its target covers the full cap', () => {
		expect.assertions(3);
		// Review regression: 20/day caps at 140. Target 150 covers that full
		// cycle, but only 80 units are on hand at day 8 and the 75 reorder
		// threshold does not trigger, so the shelf can empty long before day 14.
		const game = storeGame(
			[product('snacks', { targetStock: 150, reorderThreshold: 75, initialQuantity: 80 })],
			{ day: 8, reports: flatSalesHistory('store-1', 20) }
		);
		const view = viewFor(game, 'snacks');

		expect(view.cycleCap).toBe(140);
		expect(view.salesDaysUntilRefill).toBe(7);
		expect(view.atRisk).toBe(true);
	});

	// Fix round 1: the day-7 projection must take the ceiling of a FRACTIONAL
	// need — caps divisible by seven never exercise the rounding.
	test('the day-7 projection ceilings a fractional need', () => {
		expect.assertions(4);
		// 6 days of 10 and one of 11 → total 71 → cap 71; day 7 leaves 1 sales
		// day: need ceil(71 × 1 / 7) = ceil(10.14…) = 11.
		const reports = [
			...Array.from({ length: 6 }, (_, index) =>
				salesReport(index + 1, 'store-1', [
					{ productId: 'snacks', unitsSold: 10, stockoutLostDemand: 0, demandMissed: 0 }
				])
			),
			salesReport(7, 'store-1', [
				{ productId: 'snacks', unitsSold: 11, stockoutLostDemand: 0, demandMissed: 0 }
			])
		];
		const justUnder = storeGame([product('snacks', { initialQuantity: 10, targetStock: 16 })], {
			day: 7,
			reports
		});
		const view = viewFor(justUnder, 'snacks');

		expect(view.cycleCap).toBe(71);
		expect(view.salesDaysUntilRefill).toBe(1);
		// 10 < 11 → at risk; 11 = the ceiled need → not at risk (strict).
		expect(view.atRisk).toBe(true);
		const justCovered = storeGame([product('snacks', { initialQuantity: 11, targetStock: 16 })], {
			day: 7,
			reports
		});
		expect(viewFor(justCovered, 'snacks').atRisk).toBe(false);
	});

	// Fix round 1: the lightweight alert-path contexts share the exact risk
	// rule and effective levels of the full views, minus receipt evidence.
	test('buildStockRiskStatusContexts matches the views without receipt searches', () => {
		expect.assertions(5);
		const risky = storeGame([product('snacks', { initialQuantity: 20 })], {
			reports: flatSalesHistory('store-1', 10)
		});
		const storeId = risky.stores[0]!.id;
		const contexts = buildStockRiskStatusContexts(risky, storeId, 'balanced');
		const view = viewFor(risky, 'snacks');

		expect(contexts.get('snacks')).toEqual({
			effectiveLevels: view.effectiveLevels,
			atRisk: view.atRisk
		});
		expect(contexts.get('snacks')?.atRisk).toBe(true);
		// Policy still scales the effective levels in the context, but the
		// immediate run-dry projection itself is target-independent.
		expect(
			buildStockRiskStatusContexts(risky, storeId, 'generous').get('snacks')?.atRisk ?? false
		).toBe(true);
		// No history → no risk flag (coverage unverified, never certified).
		const noHistory = storeGame([product('snacks', { initialQuantity: 4 })]);
		const noHistoryContexts = buildStockRiskStatusContexts(
			noHistory,
			noHistory.stores[0]!.id,
			'balanced'
		);
		expect(noHistoryContexts.get('snacks')?.atRisk ?? false).toBe(false);
		expect(noHistoryContexts.get('snacks')).toEqual({
			effectiveLevels: { reorderThreshold: 10, targetStock: 60 }
		});
	});

	test('the projected need follows the inclusive sales-day math', () => {
		expect.assertions(2);
		// 10/day caps at 70; stock 20.
		const base = product('snacks', { initialQuantity: 20 });
		// Day 6 leaves 2 inclusive sales days: need ceil(70 × 2 / 7) = 20 —
		// stock exactly at the need is not at risk.
		const day6 = storeGame([base], { day: 6, reports: flatSalesHistory('store-1', 10) });
		expect(viewFor(day6, 'snacks').atRisk).toBe(false);
		// Day 5 leaves 3 inclusive sales days: need ceil(70 × 3 / 7) = 30 —
		// 20 on hand falls short and flags risk.
		const day5 = storeGame([base], { day: 5, reports: flatSalesHistory('store-1', 10) });
		const view = viewFor(day5, 'snacks');
		expect(view.atRisk).toBe(true);
	});

	test('never flags before-refill cycle risk for a product the store cannot replenish', () => {
		expect.assertions(2);
		const reports = Array.from({ length: 7 }, (_, index) =>
			salesReport(index + 1, 'store-1', [
				{ productId: 'apparel', unitsSold: 10, stockoutLostDemand: 0, demandMissed: 0 }
			])
		);
		const view = viewFor(
			storeGame([product('apparel', { initialQuantity: 20 })], { reports }),
			'apparel'
		);

		expect(view.eligibility).toBe('not-replenishable-product');
		expect(view.atRisk).toBe(false);
	});

	test('without usable report history the cap stays null and risk never fires', () => {
		expect.assertions(2);
		const view = viewFor(storeGame([product('snacks', { initialQuantity: 4 })]), 'snacks');

		expect(view.cycleCap).toBeNull();
		expect(view.atRisk).toBe(false);
	});

	test('risk is independent of the caller-supplied inventory policy target', () => {
		expect.assertions(6);
		// 10/day caps at 70; stock 20 is under the projected need no matter how
		// the policy scales the stored target.
		const game = storeGame([product('snacks', { targetStock: 80, initialQuantity: 20 })], {
			reports: flatSalesHistory('store-1', 10)
		});
		const storeId = game.stores[0]!.id;
		const balanced = buildStoreStockRecoveryViews(game, storeId, 'balanced').get('snacks')!;
		const lean = buildStoreStockRecoveryViews(game, storeId, 'lean').get('snacks')!;
		const generous = buildStoreStockRecoveryViews(game, storeId, 'generous').get('snacks')!;

		expect(balanced.atRisk).toBe(true);
		expect(lean.atRisk).toBe(true);
		expect(generous.atRisk).toBe(true);
		expect(balanced.effectiveLevels.targetStock).toBe(80);
		expect(lean.effectiveLevels.targetStock).toBe(60);
		expect(generous.effectiveLevels.targetStock).toBe(100);
	});
});

describe('stock that spoils before the refill', () => {
	// Produce keeps for ten days: a lot from day 1 is gone on day 11, and the
	// refill after day 7 comes on day 14.
	function produceGame(
		lots: StoreProduct['lots'],
		{ day = 9, soldPerDay = 2 }: { day?: number; soldPerDay?: number | null } = {}
	): GameState {
		const reports =
			soldPerDay === null
				? []
				: [
						salesReport(day - 1, 'store-1', [
							{
								productId: 'produce',
								unitsSold: soldPerDay,
								stockoutLostDemand: 0,
								demandMissed: 0
							}
						])
					];
		const game = createNewGame('grocery', 292_601);
		return {
			...game,
			day,
			reports,
			stores: [{ ...game.stores[0]!, products: [product('produce', { lots })] }]
		};
	}

	function riskOf(game: GameState): boolean {
		const viewRisk = viewFor(game, 'produce').atRisk;
		const alertRisk =
			buildStockRiskStatusContexts(game, game.stores[0]!.id).get('produce')?.atRisk ?? false;
		expect(alertRisk).toBe(viewRisk);
		return viewRisk;
	}

	test('warns days ahead although the units would cover the demand', () => {
		expect(riskOf(produceGame([{ receivedDay: 1, quantity: 60 }]))).toBe(true);
	});

	test('tells a spoilage warning apart from a sales shortage', () => {
		const spoiling = viewFor(produceGame([{ receivedDay: 1, quantity: 60 }]), 'produce');
		const short = viewFor(produceGame([{ receivedDay: 7, quantity: 5 }]), 'produce');

		expect(spoiling).toMatchObject({ atRisk: true, shortOfDemand: false });
		expect(short).toMatchObject({ atRisk: true, shortOfDemand: true });
	});

	test('warns without sales reports, because the spoil day is certain', () => {
		expect(riskOf(produceGame([{ receivedDay: 1, quantity: 60 }], { soldPerDay: null }))).toBe(
			true
		);
	});

	test('warns when the younger units left over are too few', () => {
		const lots = [
			{ receivedDay: 1, quantity: 60 },
			{ receivedDay: 7, quantity: 5 }
		];
		expect(riskOf(produceGame(lots))).toBe(true);
	});

	test('stays quiet when younger units cover the days to the refill', () => {
		const lots = [
			{ receivedDay: 1, quantity: 60 },
			{ receivedDay: 7, quantity: 20 }
		];
		expect(riskOf(produceGame(lots))).toBe(false);
	});

	test('stays quiet when the refill comes before the spoil day', () => {
		expect(riskOf(produceGame([{ receivedDay: 7, quantity: 60 }]))).toBe(false);
		expect(riskOf(produceGame([{ receivedDay: 1, quantity: 60 }], { day: 7 }))).toBe(false);
	});
});
