import {
	assertValidEntityCityOwnership,
	compareWorldCityIds,
	getCityInventory,
	removeCityInventoryMaterial,
	resolveWorldCityId,
	supportsCityInventory
} from './cityInventory';
import { getArchetype } from './archetypes';
import { resolveBrandEconomics } from './brands';
import { MATERIALS } from './industry';
import { getProductDefinition } from './products';
import {
	DEFAULT_SIMULATION_RULES,
	resolveImportCostMultiplier,
	type ImportCostApplicationEvidence,
	type SimulationRules
} from './simulationRules';
import {
	addStoreProductStockLot,
	calculateStockHealth,
	getEffectiveStockLevels,
	getStoreProductStock,
	type EffectivePolicyByStoreId
} from './stock';
import { getWorldCityDefinition } from './world';
import type {
	CityInventory,
	DailyProductReport,
	GameState,
	ProductDefinition,
	RetailReplenishmentContext,
	RetailReplenishmentOutcome,
	RetailSupplyAssignment,
	Store,
	WorldCityId
} from './types';

export const REPLENISHMENT_INTERVAL_DAYS = 7;

export type RetailSupplyAssignmentFailure = 'invalid-retail-city' | 'invalid-supply-city';

export type RetailSupplyAssignmentResult =
	| { ok: true; game: GameState; changed: boolean }
	| { ok: false; game: GameState; reason: RetailSupplyAssignmentFailure };

export interface WeeklyReplenishmentInput {
	game: GameState;
	storeReports: Map<string, DailyProductReport[]>;
	/** Per-store effective policy (built by simulateDay or resolved per store). */
	effectivePolicyByStoreId: EffectivePolicyByStoreId;
	rules?: SimulationRules;
}

export interface WeeklyReplenishmentResult {
	stores: Store[];
	productReports: Map<string, DailyProductReport[]>;
	cityInventories: CityInventory[];
	importSpend: number;
	importCostApplications: ImportCostApplicationEvidence[];
	storeReplenishmentContexts: Map<string, RetailReplenishmentContext | null>;
}

export function isReplenishmentDay(day: number): boolean {
	return day > 0 && day % REPLENISHMENT_INTERVAL_DAYS === 0;
}

/**
 * Next closing day whose post-sales replenishment check will run, from the
 * shared seven-day cadence. The current day counts when it is already a
 * check day (6 -> 7, 7 -> 7, 8 -> 14).
 */
export function getNextReplenishmentCheckDay(currentDay: number): number {
	const interval = REPLENISHMENT_INTERVAL_DAYS;
	return Math.max(1, Math.ceil(currentDay / interval)) * interval;
}

export function getRetailReplenishmentOutcome(
	context: RetailReplenishmentContext,
	report: Pick<DailyProductReport, 'warehouseUnits' | 'importedUnits'>
): RetailReplenishmentOutcome | null {
	if (report.warehouseUnits === 0 && report.importedUnits === 0) {
		return null;
	}
	if (report.warehouseUnits > 0 && report.importedUnits > 0) {
		return 'mixed';
	}
	if (report.warehouseUnits > 0) {
		return 'city-inventory';
	}
	if (context.configuredSupplyCityId === null) {
		return 'unassigned-import';
	}
	if (context.resolvedSupplyCityId === null) {
		return 'source-unavailable-import';
	}
	return 'import-only';
}

export function setRetailSupplySource(
	game: GameState,
	retailCityId: string,
	supplyCityId: string | null
): RetailSupplyAssignmentResult {
	const retailCity = resolveRetailCityForAssignment(game, retailCityId);
	if (!retailCity.ok) {
		return { ok: false, game, reason: retailCity.reason };
	}

	const supplyCity =
		supplyCityId === null
			? { ok: true as const, cityId: null }
			: resolveSupplyCity(game, supplyCityId);
	if (!supplyCity.ok) {
		return { ok: false, game, reason: supplyCity.reason };
	}

	const assignments = game.retailSupplyAssignments;
	const existing = assignments.find((assignment) => assignment.retailCityId === retailCity.cityId);
	if (existing?.supplyCityId === supplyCity.cityId) {
		return { ok: true, game, changed: false };
	}

	const nextAssignment: RetailSupplyAssignment = {
		retailCityId: retailCity.cityId,
		supplyCityId: supplyCity.cityId
	};
	const retailSupplyAssignments = existing
		? assignments.map((assignment) =>
				assignment.retailCityId === retailCity.cityId ? nextAssignment : assignment
			)
		: [...assignments, nextAssignment].sort((left, right) =>
				compareWorldCityIds(left.retailCityId, right.retailCityId)
			);

	return { ok: true, game: { ...game, retailSupplyAssignments }, changed: true };
}

export function applyWeeklyReplenishment(
	input: WeeklyReplenishmentInput
): WeeklyReplenishmentResult {
	assertValidEntityCityOwnership(input.game);
	const rules = input.rules ?? DEFAULT_SIMULATION_RULES;
	const productReports = cloneProductReports(input.storeReports);
	const cityInventoriesByCityId = new Map<WorldCityId, CityInventory>(
		input.game.cityInventories.map((inventory) => [inventory.cityId, inventory])
	);
	const updatedStores = new Map<string, Store>();
	const storeReplenishmentContexts = new Map<string, RetailReplenishmentContext | null>();
	const importCostApplications: ImportCostApplicationEvidence[] = [];
	const importSpendByStoreId = new Map<string, number>();

	for (const retailCityId of getRetailCityIdsInReplenishmentOrder(input.game)) {
		const context = resolveRetailSupplyContext(input.game, retailCityId);
		const cityStores = input.game.stores.filter((store) => store.cityId === retailCityId);

		for (const store of cityStores) {
			let attemptedReplenishment = false;
			let storeImportSpend = 0;
			const inventoryPolicy = input.effectivePolicyByStoreId.get(store.id)?.inventory ?? 'balanced';
			const startingProductIds = getArchetype(store.archetypeId).startingProductIds;
			const products = store.products.map((product) => {
				const stock = getStoreProductStock(product);
				const effective = getEffectiveStockLevels(product, inventoryPolicy);
				if (stock >= effective.reorderThreshold) {
					return product;
				}

				if (!startingProductIds.includes(product.productId)) {
					return product;
				}

				const productDefinition = getProductDefinition(product.productId);
				const neededUnits = Math.max(0, effective.targetStock - stock);
				if (neededUnits === 0) {
					return product;
				}

				attemptedReplenishment = true;
				const replenishment = replenishProduct({
					context,
					product: productDefinition,
					neededUnits,
					cityInventoriesByCityId
				});
				const brandEconomics = resolveBrandEconomics(productDefinition, product.brandId);
				const baselineCost = replenishment.importedUnits * brandEconomics.unitCost;
				const costResolution = resolveImportCostMultiplier(
					rules,
					'retail-product',
					productDefinition.id
				);
				const spend = Math.round(baselineCost * costResolution.multiplier);

				if (
					replenishment.importedUnits > 0 &&
					baselineCost > 0 &&
					costResolution.contributions.length > 0
				) {
					importCostApplications.push({
						scope: 'retail-product',
						targetId: productDefinition.id,
						baselineCost,
						resolvedMultiplier: costResolution.multiplier,
						actualCost: spend,
						contributions: costResolution.contributions
					});
				}

				storeImportSpend += spend;
				// Build the updated product first: the safe-integer bound in
				// getEffectiveStockLevels keeps neededUnits within the FIFO
				// headroom (target - stock <= MAX_SAFE_INTEGER - 1 - stock, the
				// largest lot save validation admits), so the lot writer never
				// clamps and the report can derive the ACTUAL post-refill stock
				// from what entered instead of over-claiming.
				const updatedProduct = addStoreProductStockLot(product, {
					receivedDay: input.game.day,
					quantity: neededUnits
				});
				mergeReplenishmentReport(productReports, store.id, productDefinition, {
					endingStock: getStoreProductStock(updatedProduct),
					warehouseUnits: replenishment.warehouseUnits,
					warehouseValue: replenishment.warehouseValue,
					importedUnits: replenishment.importedUnits,
					importSpend: spend,
					baseSellingPrice: product.sellingPrice,
					importCost: brandEconomics.unitCost,
					brandId: product.brandId
				});

				return updatedProduct;
			});

			importSpendByStoreId.set(store.id, storeImportSpend);
			updatedStores.set(store.id, {
				...store,
				products,
				stockHealth: calculateStockHealth(products)
			});
			storeReplenishmentContexts.set(store.id, attemptedReplenishment ? context : null);
		}
	}

	const cityInventories = input.game.cityInventories.map(
		(inventory) => cityInventoriesByCityId.get(inventory.cityId) ?? inventory
	);
	// Daily close sums store reports in game-store order; use the same grouping
	// so large and small charges reconcile exactly under IEEE addition.
	const importSpend = input.game.stores.reduce(
		(total, store) => total + (importSpendByStoreId.get(store.id) ?? 0),
		0
	);

	return {
		stores: input.game.stores.map((store) => updatedStores.get(store.id) ?? store),
		productReports,
		cityInventories,
		importSpend,
		importCostApplications,
		storeReplenishmentContexts
	};
}

function resolveRetailCityForAssignment(
	game: GameState,
	cityId: string
): { ok: true; cityId: WorldCityId } | { ok: false; reason: 'invalid-retail-city' } {
	const definition = getWorldCityDefinition(cityId);
	if (
		!definition ||
		!game.world.openedCityIds.includes(definition.id) ||
		definition.kind !== 'retail' ||
		!game.cities.some((city) => city.id === definition.id)
	) {
		return { ok: false, reason: 'invalid-retail-city' };
	}

	return { ok: true, cityId: definition.id };
}

function resolveSupplyCity(
	game: GameState,
	cityId: string
): { ok: true; cityId: WorldCityId } | { ok: false; reason: 'invalid-supply-city' } {
	const resolvedCityId = resolveWorldCityId(cityId);
	if (
		!resolvedCityId ||
		!game.world.openedCityIds.includes(resolvedCityId) ||
		!supportsCityInventory(game, resolvedCityId)
	) {
		return { ok: false, reason: 'invalid-supply-city' };
	}

	return { ok: true, cityId: resolvedCityId };
}

function getRetailCityIdsInReplenishmentOrder(game: GameState): WorldCityId[] {
	const cityIds = new Set<WorldCityId>();

	for (const store of game.stores) {
		const cityId = resolveWorldCityId(store.cityId);
		if (cityId && getWorldCityDefinition(cityId)?.kind === 'retail') {
			cityIds.add(cityId);
		}
	}

	return [...cityIds].sort(compareWorldCityIds);
}

export function resolveRetailSupplyContext(
	game: GameState,
	retailCityId: WorldCityId
): RetailReplenishmentContext {
	const configuredSupplyCityId =
		game.retailSupplyAssignments.find((assignment) => assignment.retailCityId === retailCityId)
			?.supplyCityId ?? null;
	const access = configuredSupplyCityId ? getCityInventory(game, configuredSupplyCityId) : null;

	return {
		retailCityId,
		configuredSupplyCityId,
		resolvedSupplyCityId: access?.ok ? access.inventory.cityId : null
	};
}

function replenishProduct(input: {
	context: RetailReplenishmentContext;
	product: ProductDefinition;
	neededUnits: number;
	cityInventoriesByCityId: Map<WorldCityId, CityInventory>;
}): {
	warehouseUnits: number;
	warehouseValue: number;
	importedUnits: number;
} {
	const materialId = input.product.productionMaterialId;
	const sourceCityId = input.context.resolvedSupplyCityId;
	if (sourceCityId && materialId) {
		const sourceInventory = input.cityInventoriesByCityId.get(sourceCityId)!;
		const removal = removeCityInventoryMaterial(sourceInventory, materialId, input.neededUnits);
		input.cityInventoriesByCityId.set(sourceCityId, removal.inventory);

		return {
			warehouseUnits: removal.quantityRemoved,
			warehouseValue: removal.quantityRemoved * MATERIALS[materialId].localValue,
			importedUnits: removal.shortage
		};
	}

	return {
		warehouseUnits: 0,
		warehouseValue: 0,
		importedUnits: input.neededUnits
	};
}

function cloneProductReports(
	reports: Map<string, DailyProductReport[]>
): Map<string, DailyProductReport[]> {
	return new Map(
		[...reports.entries()].map(([storeId, storeReports]) => [
			storeId,
			storeReports.map((report) => ({ ...report }))
		])
	);
}

function mergeReplenishmentReport(
	reports: Map<string, DailyProductReport[]>,
	storeId: string,
	product: ProductDefinition,
	refill: {
		endingStock: number;
		warehouseUnits: number;
		warehouseValue: number;
		importedUnits: number;
		importSpend: number;
		importCost: number;
		brandId: DailyProductReport['brandId'];
		baseSellingPrice?: number;
	}
): void {
	const storeReports = reports.get(storeId) ?? [];
	const existingIndex = storeReports.findIndex((report) => report.productId === product.id);
	const replenishedFields = {
		brandId: refill.brandId,
		endingStock: refill.endingStock,
		warehouseUnits: refill.warehouseUnits,
		warehouseValue: refill.warehouseValue,
		importedUnits: refill.importedUnits,
		importCost: refill.importCost,
		importSpend: refill.importSpend
	};

	if (existingIndex >= 0) {
		storeReports[existingIndex] = { ...storeReports[existingIndex]!, ...replenishedFields };
		reports.set(storeId, storeReports);
		return;
	}

	reports.set(storeId, [
		...storeReports,
		{
			productId: product.id,
			name: product.name,
			unitsSold: 0,
			demandMissed: 0,
			revenue: 0,
			costOfGoods: 0,
			grossMargin: 0,
			wasteUnits: 0,
			wasteValue: 0,
			shrinkUnits: 0,
			shrinkValue: 0,
			stockoutLostDemand: 0,
			averageAgeDays: null,
			oldestSellableAgeDays: null,
			trendMultiplier: 1,
			obsolescenceMultiplier: 1,
			baseSellingPrice: refill.baseSellingPrice ?? product.defaultSellingPrice,
			effectiveSellingPrice: refill.baseSellingPrice ?? product.defaultSellingPrice,
			markdownAmount: 0,
			...replenishedFields
		}
	]);
}
