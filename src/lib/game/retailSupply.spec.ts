import { describe, expect, test } from 'vitest';
import { createNewGame } from './state';
import { resolveBrandEconomics } from './brands';
import { MATERIALS } from './industry';
import { getProductDefinition } from './products';
import { simulateDay } from './simulateDay';
import {
	applyWeeklyReplenishment,
	getNextReplenishmentCheckDay,
	getRetailReplenishmentOutcome,
	isReplenishmentDay,
	resolveRetailSupplyContext,
	setRetailSupplySource
} from './retailSupply';
import { DEFAULT_SIMULATION_RULES } from './simulationRules';
import type { SimulationRuleSource, SimulationRules } from './simulationRules';
import type {
	DailyProductReport,
	GameState,
	MaterialId,
	ProductId,
	RetailReplenishmentContext,
	StoreProduct
} from './types';
import { createOpenedMultiCityFixture } from './cityInventory.testUtils';
import { resolveEffectivePolicy } from './policyInheritance';
import {
	consumeStoreProductStock,
	getEffectiveStockLevels,
	getStoreProductStock,
	type EffectivePolicyByStoreId
} from './stock';
import { createSaveRecord, validateSaveRecord } from '../persistence/saveCodec';
import { openWorldCity } from './world';

const scenarioSource: SimulationRuleSource = {
	kind: 'scenario',
	sourceId: 'scenario:test:modifier:0'
};

const eventSource: SimulationRuleSource = {
	kind: 'event-modifier',
	sourceId: 'event-modifier-3',
	modifierId: 'event-modifier-3',
	eventId: 'supplier-opportunity',
	instanceId: 'event-instance-2',
	explanation: { key: 'events.supplierOpportunity.explanation', params: {} }
};

function withOneReplenishmentProduct(game: GameState): GameState {
	const product: StoreProduct = {
		productId: 'snacks',
		brandId: 'common-ground',
		lots: [{ receivedDay: 1, quantity: 4 }],
		reorderThreshold: 10,
		targetStock: 25,
		sellingPrice: 5
	};

	return {
		...game,
		stores: [{ ...game.stores[0]!, products: [product] }]
	};
}

function withIndustrySnacks(game: GameState, snacks: number): GameState {
	return withIndustryMaterials(game, { snacks });
}

/** Per-store policy resolution for callers without a simulate-day map. */
function effectivePolicyMap(game: GameState): EffectivePolicyByStoreId {
	return new Map(
		game.stores.map((store) => [
			store.id,
			resolveEffectivePolicy(game, { kind: 'store', storeId: store.id }).values
		])
	);
}

function withIndustryMaterials(
	game: GameState,
	materials: Partial<Record<MaterialId, number>>
): GameState {
	return {
		...game,
		cityInventories: game.cityInventories.map((inventory) =>
			inventory.cityId === 'industry-city'
				? {
						...inventory,
						materials
					}
				: inventory
		)
	};
}

function createReplenishmentStore(
	game: GameState,
	id: string,
	cityId: 'harbor-city' | 'campus-junction'
): GameState['stores'][number] {
	return {
		...game.stores[0]!,
		id,
		name: id,
		cityId,
		tileId: `${cityId}-${id}`,
		products: [
			{
				productId: 'bottled-water',
				brandId: 'common-ground',
				lots: [],
				reorderThreshold: 1,
				targetStock: 10,
				sellingPrice: 3
			}
		]
	};
}

describe('retail supply assignment', () => {
	test('uses the existing seven-day replenishment cadence', () => {
		expect.assertions(4);

		expect(isReplenishmentDay(0)).toBe(false);
		expect(isReplenishmentDay(1)).toBe(false);
		expect(isReplenishmentDay(7)).toBe(true);
		expect(isReplenishmentDay(14)).toBe(true);
	});

	test('assigns an opened industrial source and supports an explicit imports-only source', () => {
		expect.assertions(6);
		const game = createNewGame('convenience', 292_501);
		const importsOnly = setRetailSupplySource(game, 'harbor-city', null);
		const restored = setRetailSupplySource(importsOnly.game, 'harbor-city', 'industry-city');

		expect(importsOnly).toMatchObject({ ok: true, changed: true });
		expect(importsOnly.game).not.toBe(game);
		expect(importsOnly.game.retailSupplyAssignments).toEqual([
			{ retailCityId: 'harbor-city', supplyCityId: null }
		]);
		expect(restored).toMatchObject({ ok: true, changed: true });
		expect(restored.game.retailSupplyAssignments).toEqual([
			{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' }
		]);
		expect(restored.game.cityInventories).toBe(game.cityInventories);
	});

	test('does not create a new game state when assigning the current source', () => {
		expect.assertions(3);
		const game = createNewGame('convenience', 292_502);
		const result = setRetailSupplySource(game, 'harbor-city', 'industry-city');

		expect(result).toMatchObject({ ok: true, changed: false });
		expect(result.game).toBe(game);
		expect(result.game.retailSupplyAssignments).toBe(game.retailSupplyAssignments);
	});

	test.each([
		['unknown retail city', 'missing-city', null, 'invalid-retail-city'],
		['closed retail city', 'campus-junction', null, 'invalid-retail-city'],
		['unsupported retail city', 'industry-city', null, 'invalid-retail-city'],
		['unknown supply city', 'harbor-city', 'missing-city', 'invalid-supply-city'],
		['closed supply city', 'harbor-city', 'breadbasket-basin', 'invalid-supply-city'],
		['unsupported supply city', 'harbor-city', 'harbor-city', 'invalid-supply-city']
	] as const)(
		'rejects an %s without mutating the game',
		(_label, retailCityId, supplyCityId, reason) => {
			expect.assertions(3);
			const game = createNewGame('convenience', 292_503);
			const result = setRetailSupplySource(game, retailCityId, supplyCityId);

			expect(result).toMatchObject({ ok: false, reason });
			expect(result.game).toBe(game);
			expect(result.game.retailSupplyAssignments).toBe(game.retailSupplyAssignments);
		}
	);

	test('inserts a new assignment in catalog order when no existing entry matches', () => {
		expect.assertions(3);
		const base = createNewGame('convenience', 292_509);
		const game: GameState = { ...base, retailSupplyAssignments: [] };

		const result = setRetailSupplySource(game, 'harbor-city', 'industry-city');

		expect(result).toMatchObject({ ok: true, changed: true });
		expect(result.game).not.toBe(game);
		expect(result.game.retailSupplyAssignments).toEqual([
			{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' }
		]);
	});

	test('sorts multiple new assignments by catalog order', () => {
		expect.assertions(2);
		const base = createNewGame('convenience', 292_512);
		const opened = openWorldCity(
			{
				...base,
				cash: 1_000_000,
				world: {
					...base.world,
					revealedCityIds: [...base.world.revealedCityIds, 'campus-junction']
				}
			},
			'campus-junction'
		);
		const game: GameState = { ...opened, retailSupplyAssignments: [] };

		const withCampus = setRetailSupplySource(game, 'campus-junction', 'industry-city');
		const withHarbor = setRetailSupplySource(withCampus.game, 'harbor-city', 'industry-city');

		expect(withHarbor).toMatchObject({ ok: true, changed: true });
		expect(withHarbor.game.retailSupplyAssignments).toEqual([
			{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' },
			{ retailCityId: 'campus-junction', supplyCityId: 'industry-city' }
		]);
	});

	test('updates only the matching assignment and leaves siblings untouched', () => {
		expect.assertions(3);
		const base = createNewGame('convenience', 292_520);
		const opened = openWorldCity(
			{
				...base,
				cash: 1_000_000,
				world: {
					...base.world,
					revealedCityIds: [...base.world.revealedCityIds, 'campus-junction']
				}
			},
			'campus-junction'
		);
		// Start with two assignments both sourcing from industry-city.
		const game: GameState = {
			...opened,
			retailSupplyAssignments: [
				{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' },
				{ retailCityId: 'campus-junction', supplyCityId: 'industry-city' }
			]
		};

		// Switch only harbor-city to imports-only; campus-junction must stay.
		const result = setRetailSupplySource(game, 'harbor-city', null);

		expect(result).toMatchObject({ ok: true, changed: true });
		expect(result.game.retailSupplyAssignments).toEqual([
			{ retailCityId: 'harbor-city', supplyCityId: null },
			{ retailCityId: 'campus-junction', supplyCityId: 'industry-city' }
		]);
		expect(result.game).not.toBe(game);
	});
});

describe('retail replenishment outcomes', () => {
	const availableSupply: RetailReplenishmentContext = {
		retailCityId: 'harbor-city',
		configuredSupplyCityId: 'industry-city',
		resolvedSupplyCityId: 'industry-city'
	};

	test.each([
		['zero replenishment', availableSupply, { warehouseUnits: 0, importedUnits: 0 }, null],
		[
			'local replenishment',
			availableSupply,
			{ warehouseUnits: 7, importedUnits: 0 },
			'city-inventory'
		],
		['mixed replenishment', availableSupply, { warehouseUnits: 4, importedUnits: 3 }, 'mixed'],
		[
			'import-only replenishment',
			availableSupply,
			{ warehouseUnits: 0, importedUnits: 6 },
			'import-only'
		],
		[
			'imports-only configuration',
			{
				retailCityId: 'harbor-city',
				configuredSupplyCityId: null,
				resolvedSupplyCityId: null
			},
			{ warehouseUnits: 0, importedUnits: 6 },
			'unassigned-import'
		],
		[
			'unavailable configured source',
			{
				retailCityId: 'harbor-city',
				configuredSupplyCityId: 'industry-city',
				resolvedSupplyCityId: null
			},
			{ warehouseUnits: 0, importedUnits: 6 },
			'source-unavailable-import'
		]
	] as const)('derives %s from replenishment facts', (_name, context, report, expected) => {
		expect(getRetailReplenishmentOutcome(context, report)).toBe(expected);
	});
});

describe('replenishment cadence and supply context', () => {
	test.each([
		['the day before a check day', 6, 7],
		['on a check day', 7, 7],
		['the day after a check day', 8, 14]
	] as const)('resolves the next check %s (%i -> %i)', (_label, currentDay, expected) => {
		expect.assertions(1);
		expect(getNextReplenishmentCheckDay(currentDay)).toBe(expected);
	});

	test('resolves the configured and available supply city for an assigned retail city', () => {
		expect.assertions(1);
		const game = createNewGame('convenience', 292_530);

		expect(resolveRetailSupplyContext(game, 'harbor-city')).toEqual({
			retailCityId: 'harbor-city',
			configuredSupplyCityId: 'industry-city',
			resolvedSupplyCityId: 'industry-city'
		});
	});

	test('resolves null configured and resolved cities without a supply assignment', () => {
		expect.assertions(1);
		const game: GameState = {
			...createNewGame('convenience', 292_530),
			retailSupplyAssignments: []
		};

		expect(resolveRetailSupplyContext(game, 'harbor-city')).toEqual({
			retailCityId: 'harbor-city',
			configuredSupplyCityId: null,
			resolvedSupplyCityId: null
		});
	});

	test('keeps the configured id but resolves null for an unavailable source city', () => {
		expect.assertions(1);
		const game: GameState = {
			...createNewGame('convenience', 292_530),
			retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: 'breadbasket-basin' }]
		};

		expect(resolveRetailSupplyContext(game, 'harbor-city')).toEqual({
			retailCityId: 'harbor-city',
			configuredSupplyCityId: 'breadbasket-basin',
			resolvedSupplyCityId: null
		});
	});
});

describe('weekly retail replenishment', () => {
	test('rejects invalid store ownership before grouping stores for replenishment', () => {
		expect.assertions(1);
		const base = withOneReplenishmentProduct(createNewGame('convenience', 292_523));
		const game: GameState = {
			...base,
			stores: [{ ...base.stores[0]!, cityId: 'industry-city' }]
		};

		// The deliberately invalid store cannot be policy-resolved at the
		// caller; the map value is irrelevant because the ownership assertion
		// fires before any store is read.
		expect(() =>
			applyWeeklyReplenishment({
				game,
				effectivePolicyByStoreId: new Map([[game.stores[0]!.id, game.policy]]),
				storeReports: new Map()
			})
		).toThrow(/city ownership/i);
	});

	test.each([
		{
			name: 'debits a fully stocked source city',
			snacks: 21,
			assignment: 'industry-city',
			expected: {
				warehouseUnits: 21,
				warehouseValue: 168,
				importedUnits: 0,
				importCost: 2,
				importSpend: 0,
				remainingSnacks: 0,
				context: {
					retailCityId: 'harbor-city',
					configuredSupplyCityId: 'industry-city',
					resolvedSupplyCityId: 'industry-city'
				}
			}
		},
		{
			name: 'mixes a partial source city with paid imports',
			snacks: 12,
			assignment: 'industry-city',
			expected: {
				warehouseUnits: 12,
				warehouseValue: 96,
				importedUnits: 9,
				importCost: 2,
				importSpend: 18,
				remainingSnacks: 0,
				context: {
					retailCityId: 'harbor-city',
					configuredSupplyCityId: 'industry-city',
					resolvedSupplyCityId: 'industry-city'
				}
			}
		},
		{
			name: 'imports when the resolved source has no relevant stock',
			snacks: 0,
			assignment: 'industry-city',
			expected: {
				warehouseUnits: 0,
				warehouseValue: 0,
				importedUnits: 21,
				importCost: 2,
				importSpend: 42,
				remainingSnacks: 0,
				context: {
					retailCityId: 'harbor-city',
					configuredSupplyCityId: 'industry-city',
					resolvedSupplyCityId: 'industry-city'
				}
			}
		},
		{
			name: 'imports for an explicit imports-only assignment',
			snacks: 21,
			assignment: null,
			expected: {
				warehouseUnits: 0,
				warehouseValue: 0,
				importedUnits: 21,
				importCost: 2,
				importSpend: 42,
				remainingSnacks: 21,
				context: {
					retailCityId: 'harbor-city',
					configuredSupplyCityId: null,
					resolvedSupplyCityId: null
				}
			}
		},
		{
			name: 'imports without mutating a usable inventory for an unavailable source',
			snacks: 21,
			assignment: 'breadbasket-basin',
			expected: {
				warehouseUnits: 0,
				warehouseValue: 0,
				importedUnits: 21,
				importCost: 2,
				importSpend: 42,
				remainingSnacks: 21,
				context: {
					retailCityId: 'harbor-city',
					configuredSupplyCityId: 'breadbasket-basin',
					resolvedSupplyCityId: null
				}
			}
		}
	] as const)('$name', ({ snacks, assignment, expected }) => {
		expect.assertions(10);
		const game = withOneReplenishmentProduct(
			withIndustrySnacks(createNewGame('convenience', 292_504), snacks)
		);
		const assigned = {
			...game,
			retailSupplyAssignments: game.retailSupplyAssignments!.map((candidate) => ({
				...candidate,
				supplyCityId: assignment
			}))
		};
		const result = applyWeeklyReplenishment({
			game: assigned,
			effectivePolicyByStoreId: effectivePolicyMap(assigned),
			storeReports: new Map()
		});
		const store = result.stores[0]!;
		const report = result.productReports.get(store.id)![0]!;
		const inventory = result.cityInventories!.find(
			(candidate) => candidate.cityId === 'industry-city'
		)!;

		expect(getStoreProductStock(store.products[0]!)).toBe(25);
		expect(report.warehouseUnits).toBe(expected.warehouseUnits);
		expect(report.warehouseValue).toBe(expected.warehouseValue);
		expect(report.importedUnits).toBe(expected.importedUnits);
		expect(report.importCost).toBe(expected.importCost);
		expect(report.importSpend).toBe(expected.importSpend);
		expect(report).not.toHaveProperty('replenishmentOutcome');
		expect(result.importSpend).toBe(expected.importSpend);
		expect(result.storeReplenishmentContexts.get(store.id)).toEqual(expected.context);
		expect(inventory.materials.snacks).toBe(expected.remainingSnacks);
	});

	test('treats a missing assignment record as imports-only without consuming a city', () => {
		expect.assertions(6);
		const game: GameState = {
			...withOneReplenishmentProduct(withIndustrySnacks(createNewGame('convenience', 292_513), 21)),
			retailSupplyAssignments: []
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const report = result.productReports.get(game.stores[0]!.id)![0]!;

		expect(report.warehouseUnits).toBe(0);
		expect(report.importedUnits).toBe(21);
		expect(report).not.toHaveProperty('replenishmentOutcome');
		expect(result.cityInventories[0]!.materials.snacks).toBe(21);
		expect(result.storeReplenishmentContexts.get(game.stores[0]!.id)).toEqual({
			retailCityId: 'harbor-city',
			configuredSupplyCityId: null,
			resolvedSupplyCityId: null
		});
		expect(result).not.toHaveProperty('warehouse');
	});

	test('falls back to imports when a configured source inventory is missing', () => {
		expect.assertions(5);
		const base = withOneReplenishmentProduct(createNewGame('convenience', 292_514));
		const game: GameState = {
			...base,
			cityInventories: []
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const report = result.productReports.get(game.stores[0]!.id)![0]!;

		expect(report.warehouseUnits).toBe(0);
		expect(report.importedUnits).toBe(21);
		expect(report).not.toHaveProperty('replenishmentOutcome');
		expect(result.cityInventories).toEqual([]);
		expect(result.cityInventories).not.toBe(game.cityInventories);
	});

	test('merges replenishment fields onto the existing daily sales row', () => {
		expect.assertions(13);
		const game = withOneReplenishmentProduct(
			withIndustrySnacks(createNewGame('convenience', 292_515), 12)
		);
		const storeId = game.stores[0]!.id;
		const storeReports: Map<string, DailyProductReport[]> = new Map([
			[
				storeId,
				[
					{
						productId: 'snacks',
						brandId: 'common-ground',
						name: 'Snacks',
						unitsSold: 2,
						demandMissed: 1,
						revenue: 10,
						costOfGoods: 6,
						grossMargin: 4,
						endingStock: 4,
						warehouseUnits: 0,
						warehouseValue: 0,
						importedUnits: 0,
						importCost: 99,
						importSpend: 0,
						wasteUnits: 0,
						wasteValue: 0,
						shrinkUnits: 0,
						shrinkValue: 0,
						stockoutLostDemand: 0,
						averageAgeDays: null,
						oldestSellableAgeDays: null,
						trendMultiplier: 1,
						obsolescenceMultiplier: 1,
						baseSellingPrice: 5,
						effectiveSellingPrice: 5,
						markdownAmount: 0
					}
				]
			]
		]);

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports
		});
		const report = result.productReports.get(storeId)![0]!;

		expect(report.unitsSold).toBe(2);
		expect(report.demandMissed).toBe(1);
		expect(report.revenue).toBe(10);
		expect(report.costOfGoods).toBe(6);
		expect(report.grossMargin).toBe(4);
		expect(report.endingStock).toBe(25);
		expect(report.warehouseUnits).toBe(12);
		expect(report.warehouseValue).toBe(96);
		expect(report.importedUnits).toBe(9);
		expect(report.importCost).toBe(2);
		expect(report.importSpend).toBe(18);
		expect(result.stores[0]!.products[0]!.lots).toEqual([{ receivedDay: 1, quantity: 25 }]);
		expect(report).not.toHaveProperty('replenishmentOutcome');
	});

	test('applies import modifiers only to the paid shortage and preserves local valuation', () => {
		expect.assertions(7);
		const game = withOneReplenishmentProduct(
			withIndustrySnacks(createNewGame('convenience', 292_505), 12)
		);
		const rules: SimulationRules = {
			importCostMultipliers: [
				{
					source: scenarioSource,
					scope: 'retail-product',
					target: { kind: 'ids', ids: ['snacks'] },
					multiplier: 2
				},
				{
					source: eventSource,
					scope: 'retail-product',
					target: { kind: 'all' },
					multiplier: 0.9
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map(),
			rules
		});
		const report = result.productReports.get(game.stores[0]!.id)![0]!;

		expect(report.warehouseUnits).toBe(12);
		expect(report.warehouseValue).toBe(96);
		expect(report.importedUnits).toBe(9);
		expect(report.importCost).toBe(2);
		// 9 × cost 2 × scenario ×2 × event ×0.9 = 32.4 → 32 (round-2 snacks cost 2)
		expect(report.importSpend).toBe(32);
		expect(result.importSpend).toBe(32);
		expect(result.importCostApplications).toEqual([
			{
				scope: 'retail-product',
				targetId: 'snacks',
				baselineCost: 18,
				resolvedMultiplier: 1.8,
				actualCost: 32,
				contributions: [
					{ source: eventSource, multiplier: 0.9 },
					{ source: scenarioSource, multiplier: 2 }
				]
			}
		]);
	});

	test('composes a branded import cost once with the active supplier modifier', () => {
		expect.assertions(8);
		const base = withIndustrySnacks(
			withOneReplenishmentProduct(createNewGame('convenience', 292_516)),
			12
		);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							...base.stores[0]!.products[0]!,
							brandId: 'budget-bay',
							lots: [{ receivedDay: 1, quantity: 4 }],
							reorderThreshold: 10,
							targetStock: 25,
							sellingPrice: 5
						}
					]
				}
			]
		};
		const rules: SimulationRules = {
			importCostMultipliers: [
				{
					source: scenarioSource,
					scope: 'retail-product',
					target: { kind: 'ids', ids: ['snacks'] },
					multiplier: 2
				},
				{
					source: eventSource,
					scope: 'retail-product',
					target: { kind: 'all' },
					multiplier: 0.9
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map(),
			rules
		});
		const report = result.productReports.get(game.stores[0]!.id)![0]!;

		expect(report.brandId).toBe('budget-bay');
		expect(report.importCost).toBe(1.68);
		expect(report.warehouseUnits).toBe(12);
		expect(report.warehouseValue).toBe(96);
		expect(report.importedUnits).toBe(9);
		// 9 × 1.68 × scenario ×2 × event ×0.9 = 27.2 → 27 (round-2 snacks cost 2)
		expect(report.importSpend).toBe(27);
		expect(result.importCostApplications[0]!.baselineCost).toBe(15.12);
		expect(result.importCostApplications[0]!.actualCost).toBe(27);
	});

	test('keeps omitted and explicit default modifiers deeply equal', () => {
		expect.assertions(1);
		const base = createNewGame('electronics', 292_509);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: base.stores[0]!.products.map((product) => ({
						...product,
						lots: [],
						reorderThreshold: 5,
						targetStock: 10
					}))
				}
			]
		};
		const input = {
			game,
			storeReports: new Map(),
			effectivePolicyByStoreId: effectivePolicyMap(game)
		};

		expect(applyWeeklyReplenishment(input)).toEqual(
			applyWeeklyReplenishment({ ...input, rules: DEFAULT_SIMULATION_RULES })
		);
	});

	test('rounds import spend after applying a retail product modifier to the entire shortage', () => {
		expect.assertions(1);
		const base = createNewGame('electronics', 292_510);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'accessories',
							brandId: 'common-ground',
							lots: [],
							reorderThreshold: 1,
							targetStock: 3,
							sellingPrice: 22
						}
					]
				}
			]
		};
		const rules: SimulationRules = {
			importCostMultipliers: [
				{
					source: scenarioSource,
					scope: 'retail-product',
					target: { kind: 'ids', ids: ['accessories'] },
					multiplier: 1.5
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map(),
			rules
		});

		expect(result.productReports.get(game.stores[0]!.id)![0]!.importSpend).toBe(50);
	});

	test('does not apply an industrial-material modifier to a retail product import', () => {
		expect.assertions(2);
		const base = createNewGame('electronics', 292_511);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'games',
							brandId: 'common-ground',
							lots: [],
							reorderThreshold: 1,
							targetStock: 3,
							sellingPrice: 48
						}
					]
				}
			]
		};
		const input = {
			game,
			storeReports: new Map(),
			effectivePolicyByStoreId: effectivePolicyMap(game)
		};
		const rules: SimulationRules = {
			importCostMultipliers: [
				{
					source: scenarioSource,
					scope: 'industrial-material',
					target: { kind: 'ids', ids: ['games'] },
					multiplier: 2
				}
			]
		};

		const result = applyWeeklyReplenishment({ ...input, rules });

		expect(result).toEqual(applyWeeklyReplenishment(input));
		expect(result.importCostApplications).toEqual([]);
	});

	test('keeps one-retail-city shortage allocation in original store-array order', () => {
		expect.assertions(6);
		const base = withIndustryMaterials(createNewGame('convenience', 292_512), {
			'bottled-water': 10
		});
		const storeIds = [
			'store-2',
			'store-10',
			'store-1',
			'store-3',
			'store-4',
			'store-5',
			'store-6',
			'store-7',
			'store-8',
			'store-9'
		];
		const game: GameState = {
			...base,
			stores: storeIds.map((storeId) => createReplenishmentStore(base, storeId, 'harbor-city'))
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const first = result.productReports.get('store-2')![0]!;
		const second = result.productReports.get('store-10')![0]!;

		expect(game.stores.slice(0, 2).map((store) => store.id)).toEqual(['store-2', 'store-10']);
		expect(result.stores.map((store) => store.id)).toEqual(storeIds);
		expect(result.cityInventories[0]!.materials['bottled-water']).toBe(0);
		expect(first.warehouseUnits).toBe(10);
		expect(first.importedUnits).toBe(0);
		expect(second.importedUnits).toBe(10);
	});

	test('resolves shared-source contention by retail city before restoring global store order', () => {
		expect.assertions(7);
		const base = createOpenedMultiCityFixture();
		const game: GameState = {
			...base,
			cityInventories: base.cityInventories.map((inventory) =>
				inventory.cityId === 'industry-city'
					? {
							...inventory,
							materials: { 'bottled-water': 20 }
						}
					: inventory
			),
			stores: [
				createReplenishmentStore(base, 'store-2', 'harbor-city'),
				createReplenishmentStore(base, 'store-campus', 'campus-junction'),
				createReplenishmentStore(base, 'store-10', 'harbor-city')
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const reports = new Map(
			[...result.productReports.entries()].map(([storeId, productReports]) => [
				storeId,
				productReports[0]!
			])
		);

		expect(result.stores.map((store) => store.id)).toEqual(['store-2', 'store-campus', 'store-10']);
		expect(reports.get('store-2')!.warehouseUnits).toBe(10);
		expect(reports.get('store-2')!.importedUnits).toBe(0);
		expect(reports.get('store-10')!.warehouseUnits).toBe(10);
		expect(reports.get('store-10')!.importedUnits).toBe(0);
		expect(reports.get('store-campus')!.warehouseUnits).toBe(0);
		expect(reports.get('store-campus')!.importedUnits).toBe(10);
	});

	test('aggregates import spend in store-report order across retail cities', () => {
		expect.assertions(5);
		const base = createOpenedMultiCityFixture();
		const campusStore: GameState['stores'][number] = {
			...createReplenishmentStore(base, 'store-campus', 'campus-junction'),
			products: [
				{
					productId: 'bottled-water',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 1,
					targetStock: 1,
					sellingPrice: 3
				},
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 1,
					targetStock: 1,
					sellingPrice: 5
				}
			]
		};
		const harborStore: GameState['stores'][number] = {
			...createReplenishmentStore(base, 'store-harbor', 'harbor-city'),
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 1,
					targetStock: 4e15,
					sellingPrice: 5
				}
			]
		};
		const game: GameState = {
			...base,
			cityInventories: base.cityInventories.map((inventory) => ({
				...inventory,
				materials: {}
			})),
			stores: [campusStore, harborStore],
			policyOverrides: [
				{
					scope: { kind: 'store', storeId: 'store-harbor' },
					values: { inventory: 'generous' }
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const storeOrderTotal = result.stores.reduce(
			(storeTotal, store) =>
				storeTotal +
				(result.productReports.get(store.id) ?? []).reduce(
					(productTotal, report) => productTotal + report.importSpend,
					0
				),
			0
		);

		expect(result.stores.map((store) => store.id)).toEqual(['store-campus', 'store-harbor']);
		expect(result.productReports.get('store-campus')!.map((report) => report.importSpend)).toEqual([
			1, 2
		]);
		expect(result.productReports.get('store-harbor')![0]!.importSpend).toBe(1e16);
		expect(storeOrderTotal).toBe(10_000_000_000_000_004);
		expect(result.importSpend).toBe(storeOrderTotal);
	});

	test('preserves authored product order while appending replenishment reports', () => {
		expect.assertions(3);
		const base = createNewGame('convenience', 292_506);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'snacks',
							brandId: 'common-ground',
							lots: [],
							reorderThreshold: 1,
							targetStock: 2,
							sellingPrice: 5
						},
						{
							productId: 'bottled-water',
							brandId: 'common-ground',
							lots: [],
							reorderThreshold: 1,
							targetStock: 2,
							sellingPrice: 3
						}
					]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const storeId = game.stores[0]!.id;

		expect(result.stores[0]!.products.map((product) => product.productId)).toEqual([
			'snacks',
			'bottled-water'
		]);
		expect(result.productReports.get(storeId)!.map((report) => report.productId)).toEqual([
			'snacks',
			'bottled-water'
		]);
		expect(result.storeReplenishmentContexts.get(storeId)).toEqual({
			retailCityId: 'harbor-city',
			configuredSupplyCityId: 'industry-city',
			resolvedSupplyCityId: 'industry-city'
		});
	});

	test('imports unsupported categories without consuming a city inventory material', () => {
		expect.assertions(6);
		const base = withIndustrySnacks(createNewGame('boutique', 292_507), 12);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'apparel',
							brandId: 'common-ground',
							lots: [{ receivedDay: 1, quantity: 4 }],
							reorderThreshold: 10,
							targetStock: 25,
							sellingPrice: 38
						}
					]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const report = result.productReports.get(game.stores[0]!.id)![0]!;

		expect(getStoreProductStock(result.stores[0]!.products[0]!)).toBe(25);
		expect(result.cityInventories[0]!.materials.snacks).toBe(12);
		expect('apparel' in result.cityInventories[0]!.materials).toBe(false);
		expect(report.warehouseUnits).toBe(0);
		expect(report.importedUnits).toBe(21);
		expect(report).not.toHaveProperty('replenishmentOutcome');
	});

	test('leaves non-attempted products and their store context untouched', () => {
		expect.assertions(4);
		const base = createNewGame('convenience', 292_508);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'snacks',
							brandId: 'common-ground',
							lots: [{ receivedDay: 1, quantity: 30 }],
							reorderThreshold: 10,
							targetStock: 100,
							sellingPrice: 5
						}
					]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});

		expect(getStoreProductStock(result.stores[0]!.products[0]!)).toBe(30);
		expect(result.importSpend).toBe(0);
		expect(result.productReports.size).toBe(0);
		expect(result.storeReplenishmentContexts.get(game.stores[0]!.id)).toBeNull();
	});

	test('skips replenishment for a product whose category is not in the archetype starting categories', () => {
		expect.assertions(3);
		const base = createNewGame('convenience', 292_510);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'nonexistent-category' as ProductId,
							brandId: 'common-ground',
							lots: [{ receivedDay: 1, quantity: 4 }],
							reorderThreshold: 10,
							targetStock: 25,
							sellingPrice: 5
						}
					]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});

		expect(getStoreProductStock(result.stores[0]!.products[0]!)).toBe(4);
		expect(result.importSpend).toBe(0);
		expect(result.productReports.size).toBe(0);
	});

	test('skips replenishment when needed units is zero despite stock below reorder threshold', () => {
		expect.assertions(3);
		const base = createNewGame('convenience', 292_511);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'snacks',
							brandId: 'common-ground',
							lots: [{ receivedDay: 1, quantity: 5 }],
							reorderThreshold: 10,
							targetStock: 5,
							sellingPrice: 5
						}
					]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});

		expect(getStoreProductStock(result.stores[0]!.products[0]!)).toBe(5);
		expect(result.importSpend).toBe(0);
		expect(result.productReports.size).toBe(0);
	});
});

// HPA-1199 UAT #1 step 2: the inventory policy scales the effective reorder
// threshold and target at read time; stored Par values are never rewritten.
describe('policy-scaled effective stock levels', () => {
	// Zero stock sits below every policy's effective threshold, so the live
	// report adds the FULL effective target (round(25 × 0.75) = 19, 25,
	// round(25 × 1.25) = 31) when the refill runs — invoked directly here,
	// bypassing the day-7 gate — the exact quantity the placement forecast
	// infers and the supply planner pins as its seven-day ceiling (see those
	// sibling specs).
	function gameWithPolicy(inventory: 'lean' | 'balanced' | 'generous', seed = 292_601): GameState {
		const base = withOneReplenishmentProduct(createNewGame('convenience', seed));
		const emptyShelf = {
			...base.stores[0]!,
			products: [{ ...base.stores[0]!.products[0]!, lots: [] }]
		};
		return { ...base, policy: { ...base.policy, inventory }, stores: [emptyShelf] };
	}

	function refilled(game: GameState): {
		product: StoreProduct;
		report: DailyProductReport;
		importSpend: number;
	} {
		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		return {
			product: result.stores[0]!.products[0]!,
			report: result.productReports.get(result.stores[0]!.id)![0]!,
			importSpend: result.importSpend
		};
	}

	test('refill quantity and report follow lean < balanced < generous effective targets', () => {
		expect.assertions(11);
		const lean = refilled(gameWithPolicy('lean'));
		const balanced = refilled(gameWithPolicy('balanced'));
		const generous = refilled(gameWithPolicy('generous'));

		// Effective targets: round(25 × 0.75) = 19, 25, round(25 × 1.25) = 31.
		expect(getStoreProductStock(lean.product)).toBe(19);
		expect(getStoreProductStock(balanced.product)).toBe(25);
		expect(getStoreProductStock(generous.product)).toBe(31);
		expect(getStoreProductStock(lean.product)).toBeLessThan(getStoreProductStock(balanced.product));
		expect(getStoreProductStock(balanced.product)).toBeLessThan(
			getStoreProductStock(generous.product)
		);

		// The report claims the ACTUAL post-refill stock, not the stored Par target.
		expect(lean.report.endingStock).toBe(19);
		expect(balanced.report.endingStock).toBe(25);
		expect(generous.report.endingStock).toBe(31);
		// Units ADDED equal the same effective targets (zero stock at the
		// check) — the exact numbers the placement and supplyPlanner siblings
		// pin for this stored base.
		expect(lean.report.warehouseUnits + lean.report.importedUnits).toBe(19);
		expect(balanced.report.warehouseUnits + balanced.report.importedUnits).toBe(25);
		expect(generous.report.warehouseUnits + generous.report.importedUnits).toBe(31);
	});

	test('trigger uses the effective threshold: stock in the lean/par gap skips lean refills', () => {
		expect.assertions(3);
		// Stock 9: below the balanced threshold (10) but at/above lean's 8.
		function withStock(inventory: 'lean' | 'balanced'): GameState {
			const base = gameWithPolicy(inventory);
			return {
				...base,
				stores: [
					{
						...base.stores[0]!,
						products: [{ ...base.stores[0]!.products[0]!, lots: [{ receivedDay: 1, quantity: 9 }] }]
					}
				]
			};
		}

		const lean = applyWeeklyReplenishment({
			game: withStock('lean'),
			effectivePolicyByStoreId: effectivePolicyMap(withStock('lean')),
			storeReports: new Map()
		});
		const balanced = applyWeeklyReplenishment({
			game: withStock('balanced'),
			effectivePolicyByStoreId: effectivePolicyMap(withStock('balanced')),
			storeReports: new Map()
		});

		expect(getStoreProductStock(lean.stores[0]!.products[0]!)).toBe(9);
		expect(lean.productReports.size).toBe(0);
		expect(getStoreProductStock(balanced.stores[0]!.products[0]!)).toBe(25);
	});

	test('an empty shelf with a fractional stored threshold still refills under lean', () => {
		expect.assertions(3);
		const base = gameWithPolicy('lean');
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [{ ...base.stores[0]!.products[0]!, reorderThreshold: 0.4 }]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const product = result.stores[0]!.products[0]!;
		const report = result.productReports.get(result.stores[0]!.id)![0]!;

		expect(getStoreProductStock(product)).toBe(19);
		expect(report.warehouseUnits + report.importedUnits).toBe(19);
		expect(report.endingStock).toBe(19);
	});

	test('per-store scoped policies refill each store to its own effective target', () => {
		expect.assertions(4);
		const single = withOneReplenishmentProduct(
			withIndustrySnacks(createNewGame('convenience', 292_602), 100)
		);
		const game: GameState = {
			...single,
			stores: [single.stores[0]!, { ...single.stores[0]!, id: 'store-2', name: 'store-2' }],
			policy: { ...single.policy, inventory: 'lean' },
			policyOverrides: [
				{ scope: { kind: 'store', storeId: 'store-2' }, values: { inventory: 'generous' } }
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const store1 = result.stores.find((store) => store.id === 'store-1')!;
		const store2 = result.stores.find((store) => store.id === 'store-2')!;

		expect(getStoreProductStock(store1.products[0]!)).toBe(19);
		expect(getStoreProductStock(store2.products[0]!)).toBe(31);
		// Neither store's stored Par base was rewritten by its policy.
		expect(store1.products[0]!.targetStock).toBe(25);
		expect(store2.products[0]!.targetStock).toBe(25);
	});

	test('city-supply fallback and FIFO accounting stay intact under scaled quantities', () => {
		expect.assertions(9);
		// Only 10 snacks sit in the industry-city warehouse; generous needs 27,
		// so the shortfall imports and the spend follows the ACTUAL shortage.
		// Day 5 keeps the founding lot (day 1) and the refill lot (day 5)
		// distinct so FIFO order stays observable: the founding lot is
		// re-added explicitly because the shared gameWithPolicy fixture holds
		// zero stock for the cross-reader agreement checks above.
		const base = gameWithPolicy('generous', 292_603);
		const game: GameState = {
			...base,
			day: 5,
			stores: [
				{
					...base.stores[0]!,
					products: [{ ...base.stores[0]!.products[0]!, lots: [{ receivedDay: 1, quantity: 4 }] }]
				}
			]
		};
		const withShortCity = withIndustrySnacks(game, 10);
		const result = applyWeeklyReplenishment({
			game: withShortCity,
			effectivePolicyByStoreId: effectivePolicyMap(withShortCity),
			storeReports: new Map()
		});
		const report = result.productReports.get(result.stores[0]!.id)![0]!;
		const product = result.stores[0]!.products[0]!;
		const unitCost = resolveBrandEconomics(
			getProductDefinition('snacks'),
			'common-ground'
		).unitCost;

		expect(report.warehouseUnits).toBe(10);
		expect(report.importedUnits).toBe(17);
		expect(report.warehouseValue).toBe(10 * MATERIALS.snacks.localValue);
		expect(report.importSpend).toBe(17 * unitCost);
		expect(result.importSpend).toBe(17 * unitCost);
		// FIFO lot order: founding lot first, day-5 refill lot (warehouse and
		// import arrivals share the receivedDay and merge) second.
		expect(product.lots).toEqual([
			{ receivedDay: 1, quantity: 4 },
			{ receivedDay: 5, quantity: 27 }
		]);
		// Consumption drains the oldest lot first via the shared helper.
		const consumed = consumeStoreProductStock(product, 5);
		expect(consumed.lots).toEqual([{ receivedDay: 5, quantity: 26 }]);
		// The report ends at the stock the resulting product actually holds.
		expect(report.endingStock).toBe(31);
		expect(report.endingStock).toBe(getStoreProductStock(product));
	});

	test('a codec-admitted fractional Par threshold still refills at zero stock', () => {
		expect.assertions(2);
		// The codec accepts threshold 0.4; rounding it to 0 under Par used to
		// make stock 0 >= 0 skip the order entirely.
		const base = createNewGame('convenience', 292_606);
		const game: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					products: [
						{
							productId: 'snacks',
							brandId: 'common-ground',
							lots: [],
							reorderThreshold: 0.4,
							targetStock: 25,
							sellingPrice: 5
						}
					]
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});

		expect(getStoreProductStock(result.stores[0]!.products[0]!)).toBe(25);
		expect(result.productReports.get(result.stores[0]!.id)![0]!.endingStock).toBe(25);
	});

	test('a codec-admitted extreme target under Deep orders exactly the savable FIFO bound', () => {
		expect.assertions(7);
		// targetStock 8e15 passes save-codec validation; generous ×1.25 would
		// scale the order to 1e16 — more than any FIFO lot can hold. The bound
		// caps the order at MAX_SAFE_INTEGER - 1 because a single lot of
		// MAX_SAFE_INTEGER itself is rejected by save validation
		// (requirePositiveSafeInteger): this is the largest savable refill.
		// The report derives its ending stock from the updated product, so
		// ordered == added == reported, spend covers only what entered, and
		// the refilled game roundtrips through the real save codec.
		const base = createNewGame('convenience', 292_604);
		// Override ONLY the snacks entry so the store keeps its full unlocked
		// product list — the codec rejects a store whose products differ from
		// its unlocked set, and the roundtrip below must encode a real game.
		const game: GameState = {
			...base,
			policy: { ...base.policy, inventory: 'generous' },
			stores: [
				{
					...base.stores[0]!,
					products: base.stores[0]!.products.map((product) =>
						product.productId === 'snacks'
							? {
									...product,
									lots: [],
									reorderThreshold: 8_000_000_000_000_000,
									targetStock: 8_000_000_000_000_000
								}
							: product
					)
				}
			]
		};

		const result = applyWeeklyReplenishment({
			game,
			effectivePolicyByStoreId: effectivePolicyMap(game),
			storeReports: new Map()
		});
		const product = result.stores[0]!.products.find((entry) => entry.productId === 'snacks')!;
		const report = result.productReports.get(result.stores[0]!.id)![0]!;
		const unitCost = resolveBrandEconomics(
			getProductDefinition('snacks'),
			'common-ground'
		).unitCost;
		const refilledGame: GameState = {
			...game,
			stores: result.stores,
			cityInventories: result.cityInventories
		};
		const decoded = validateSaveRecord(
			createSaveRecord(refilledGame, {
				id: 'manual-extreme-refill',
				name: 'Extreme Refill',
				kind: 'manual',
				updatedAt: new Date('2026-01-01T00:00:00.000Z')
			})
		).game;

		expect(getEffectiveStockLevels(product, 'generous').targetStock).toBe(
			Number.MAX_SAFE_INTEGER - 1
		);
		// One lot of exactly the savable bound — MAX_SAFE_INTEGER itself would
		// fail the codec's positive-safe-integer lot check.
		expect(product.lots).toEqual([
			{ receivedDay: game.day, quantity: Number.MAX_SAFE_INTEGER - 1 }
		]);
		expect(report.warehouseUnits + report.importedUnits).toBe(Number.MAX_SAFE_INTEGER - 1);
		expect(getStoreProductStock(product)).toBe(Number.MAX_SAFE_INTEGER - 1);
		expect(report.endingStock).toBe(Number.MAX_SAFE_INTEGER - 1);
		expect(result.importSpend).toBe(Math.round((Number.MAX_SAFE_INTEGER - 1) * unitCost));
		// The refilled game (extreme lot included) survives real save encoding
		// and validation unchanged.
		expect(decoded).toEqual(refilledGame);
	});

	test('policy scaling never draws RNG: identical seeds keep identical rngState', () => {
		expect.assertions(2);
		function runEightDays(inventory: 'lean' | 'balanced' | 'generous'): GameState {
			let game = gameWithPolicy(inventory, 202_605_03);
			for (let index = 0; index < 8; index += 1) {
				game = simulateDay(game);
			}
			return game;
		}

		const first = runEightDays('balanced');
		const second = runEightDays('balanced');
		const generous = runEightDays('generous');

		expect(second.rngState).toBe(first.rngState);
		// Even across inventory policies the draw sequence is untouched.
		expect(generous.rngState).toBe(first.rngState);
	});
});
