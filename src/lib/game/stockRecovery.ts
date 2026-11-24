import { getArchetype } from './archetypes';
import { resolveWorldCityId } from './cityInventory';
import {
	getNextReplenishmentCheckDay,
	getRetailReplenishmentOutcome,
	resolveRetailSupplyContext
} from './retailSupply';
import { getEffectiveStockLevels, getStoreProductStock } from './stock';
import type {
	CompanyPolicy,
	GameState,
	ProductId,
	RetailReplenishmentContext,
	RetailReplenishmentOutcome
} from './types';

export type StockRecoveryEligibility =
	| 'eligible-at-current-stock'
	| 'not-below-threshold'
	| 'blocked-by-zero-threshold'
	| 'not-replenishable-product';

export type StockRecoverySupplyMode =
	| 'assigned-city-with-import-fallback'
	| 'unassigned-import-fallback'
	| 'unavailable-source-import-fallback';

export interface StockReceiptEvidence {
	day: number;
	warehouseUnits: number;
	importedUnits: number;
	outcome: RetailReplenishmentOutcome;
}

export interface StockRecoveryView {
	eligibility: StockRecoveryEligibility;
	nextCheckDay: number;
	supplyContext: RetailReplenishmentContext;
	supplyMode: StockRecoverySupplyMode;
	lastReceipt: StockReceiptEvidence | null;
}

/**
 * Pure per-product recovery read model for one store, composed from the
 * shared stock, retail-supply, archetype, and completed-report rules. It
 * never consumes RNG, mutates state, or simulates future days.
 */
export function buildStoreStockRecoveryViews(
	game: GameState,
	storeId: string,
	// Caller-owned policy resolution (simulate-day map or per-store resolve);
	// defaults to the stored Par base until a caller passes the store's
	// effective inventory policy.
	inventoryPolicy: CompanyPolicy['inventory'] = 'balanced'
): ReadonlyMap<ProductId, StockRecoveryView> {
	const views = new Map<ProductId, StockRecoveryView>();
	const store = game.stores.find((candidate) => candidate.id === storeId);
	const retailCityId = store ? resolveWorldCityId(store.cityId) : undefined;
	if (!store || !retailCityId) {
		return views;
	}

	const startingProductIds = getArchetype(store.archetypeId).startingProductIds;
	const context = resolveRetailSupplyContext(game, retailCityId);
	const supplyMode: StockRecoverySupplyMode =
		context.resolvedSupplyCityId !== null
			? 'assigned-city-with-import-fallback'
			: context.configuredSupplyCityId === null
				? 'unassigned-import-fallback'
				: 'unavailable-source-import-fallback';
	const nextCheckDay = getNextReplenishmentCheckDay(game.day);

	for (const product of store.products) {
		const currentStock = getStoreProductStock(product);
		const effective = getEffectiveStockLevels(product, inventoryPolicy);
		const eligibility: StockRecoveryEligibility = !startingProductIds.includes(product.productId)
			? 'not-replenishable-product'
			: currentStock <= 0 && effective.reorderThreshold === 0
				? 'blocked-by-zero-threshold'
				: currentStock < effective.reorderThreshold
					? 'eligible-at-current-stock'
					: 'not-below-threshold';

		views.set(product.productId, {
			eligibility,
			nextCheckDay,
			supplyContext: context,
			supplyMode,
			lastReceipt: findLastReceipt(game, storeId, product.productId)
		});
	}

	return views;
}

/**
 * Newest-first search through completed daily reports. A receipt exists only
 * when the closing-day report carried replenishment context and recorded
 * positive warehouse/import quantities.
 */
function findLastReceipt(
	game: GameState,
	storeId: string,
	productId: ProductId
): StockReceiptEvidence | null {
	for (let index = game.reports.length - 1; index >= 0; index -= 1) {
		const report = game.reports[index]!;
		const storeReport = report.storeReports.find((candidate) => candidate.storeId === storeId);
		if (!storeReport?.replenishment) {
			continue;
		}
		const productReport = storeReport.productReports.find(
			(candidate) => candidate.productId === productId
		);
		if (!productReport) {
			continue;
		}
		// The shared outcome rule doubles as the positive-quantity filter: a
		// report that moved no warehouse or import units yields no outcome.
		const outcome = getRetailReplenishmentOutcome(storeReport.replenishment, productReport);
		if (!outcome) {
			continue;
		}

		return {
			day: report.day,
			warehouseUnits: productReport.warehouseUnits,
			importedUnits: productReport.importedUnits,
			outcome
		};
	}

	return null;
}
