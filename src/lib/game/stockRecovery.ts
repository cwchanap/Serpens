import { getArchetype } from './archetypes';
import { resolveWorldCityId } from './cityInventory';
import {
	getNextReplenishmentCheckDay,
	getRetailReplenishmentOutcome,
	REPLENISHMENT_INTERVAL_DAYS,
	resolveRetailSupplyContext
} from './retailSupply';
import { spoilsBeforeRefill } from './stockOutlook';
import {
	getEffectiveStockLevels,
	getStoreProductStock,
	type EffectiveStockLevels,
	type StockStatusContextByProduct
} from './stock';
import type {
	CompanyPolicy,
	GameState,
	ProductId,
	RetailReplenishmentContext,
	RetailReplenishmentOutcome,
	StoreProduct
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
	/** Effective policy levels this view's eligibility and risk resolved against. */
	effectiveLevels: EffectiveStockLevels;
	/** Inclusive sales days from today through the next check day (day 7 → 1). */
	salesDaysUntilRefill: number;
	/**
	 * Seven-day sellable-demand cap from completed reports; null when no usable
	 * report history exists, meaning seven-day coverage is unverified, never
	 * certified.
	 */
	cycleCap: number | null;
	/**
	 * Known history AND current stock under ceil(cap × days / 7). Target sizing
	 * does not clear the immediate risk — a large target cannot sell units that
	 * are not on shelf.
	 */
	shortOfDemand: boolean;
	/** The shelf runs out before the refill: short of demand, or it spoils first. */
	atRisk: boolean;
	supplyContext: RetailReplenishmentContext;
	supplyMode: StockRecoverySupplyMode;
	lastReceipt: StockReceiptEvidence | null;
}

/**
 * Next check day is a sales day too — sales happen before the check-day
 * refill — so the count is inclusive: day 1 → 7, day 6 → 2, day 7 → 1,
 * day 8 → 7, day 14 → 1. The exclusive form would falsely reach 0 on day 7.
 */
export function getSalesDaysUntilRefill(currentDay: number): number {
	return getNextReplenishmentCheckDay(currentDay) - currentDay + 1;
}

/**
 * Shared prorated projection: the slice of the seven-day cap that must
 * survive across the inclusive sales days up to the refill. The ceiling is
 * the only stock margin (day 7 with a cap of 71 projects 11, not 10.14).
 * Exported so the recovery row and the risk rule quote the same number.
 */
export function getProjectedCycleNeed(cycleCap: number, salesDaysUntilRefill: number): number {
	return Math.ceil((cycleCap * salesDaysUntilRefill) / REPLENISHMENT_INTERVAL_DAYS);
}

/** The truthful risk rule, shared verbatim by the views and the lightweight alert contexts. */
function resolveShelfRisk(
	product: StoreProduct,
	cycleCap: number | null,
	currentDay: number,
	replenishable: boolean
): Pick<StockRecoveryView, 'shortOfDemand' | 'atRisk'> {
	const shortOfDemand =
		replenishable &&
		cycleCap !== null &&
		getStoreProductStock(product) <
			getProjectedCycleNeed(cycleCap, getSalesDaysUntilRefill(currentDay));
	const atRisk =
		shortOfDemand ||
		spoilsBeforeRefill(product, cycleCap, currentDay, getNextReplenishmentCheckDay(currentDay));
	return { shortOfDemand, atRisk };
}

/**
 * HPA-502: ceil(7 × average recent daily sellable demand) for one store
 * product, from the retained daily reports. Sellable demand is
 * `unitsSold + stockoutLostDemand` (never `demandMissed`). Seven days matches
 * the replenishment cadence, so the bound covers one full order cycle; the
 * ceil's fractional rounding is the entire stock margin (flat 12/day demand
 * caps at exactly 84) — no additive margin is added on top. Short history
 * averages the available days; no report entry for the product returns null
 * (no proposal). Extracted verbatim from managerDelegation so the manager
 * playbook and this recovery read model share one demand-cap rule.
 */
export function getSellableDemandCap(
	game: GameState,
	storeId: string,
	productId: ProductId
): number | null {
	const sellableByDay = game.reports
		.slice(-REPLENISHMENT_INTERVAL_DAYS)
		.flatMap((report) =>
			(report.storeReports ?? [])
				.filter((storeReport) => storeReport.storeId === storeId)
				.flatMap((storeReport) =>
					(storeReport.productReports ?? [])
						.filter((productReport) => productReport.productId === productId)
						.map(
							(productReport) =>
								(productReport.unitsSold ?? 0) + (productReport.stockoutLostDemand ?? 0)
						)
				)
		);
	if (sellableByDay.length === 0) return null;
	const totalSellable = sellableByDay.reduce((total, sellable) => total + sellable, 0);
	return Math.ceil((REPLENISHMENT_INTERVAL_DAYS * totalSellable) / sellableByDay.length);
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
	const salesDaysUntilRefill = getSalesDaysUntilRefill(game.day);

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
		// Truthful cycle risk (HPA-1199 UAT #2): known history AND current
		// stock under the inclusive projected need. No history means coverage is
		// unverified — never certified.
		const cycleCap = getSellableDemandCap(game, storeId, product.productId);
		const risk = resolveShelfRisk(
			product,
			cycleCap,
			game.day,
			startingProductIds.includes(product.productId)
		);

		views.set(product.productId, {
			eligibility,
			nextCheckDay,
			effectiveLevels: effective,
			salesDaysUntilRefill,
			cycleCap,
			...risk,
			supplyContext: context,
			supplyMode,
			lastReceipt: findLastReceipt(game, storeId, product.productId)
		});
	}

	return views;
}

/**
 * Lightweight per-product status contexts for one store with the cycle-risk
 * flag precomputed — the exact risk rule of `buildStoreStockRecoveryViews`
 * minus the supply context and the full-history receipt search, so the
 * all-store alert path (and every status owner) stays cheap. Risk reaches
 * `stock.ts` only as this precomputed context flag; there is no
 * stock → stockRecovery dependency.
 */
export function buildStockRiskStatusContexts(
	game: GameState,
	storeId: string,
	// Caller-owned policy resolution (simulate-day map or per-store resolve);
	// defaults to the stored Par base until a caller passes the store's
	// effective inventory policy.
	inventoryPolicy: CompanyPolicy['inventory'] = 'balanced'
): StockStatusContextByProduct {
	const store = game.stores.find((candidate) => candidate.id === storeId);
	if (!store) {
		return new Map();
	}
	const startingProductIds = getArchetype(store.archetypeId).startingProductIds;
	return new Map(
		store.products.map((product) => {
			const effective = getEffectiveStockLevels(product, inventoryPolicy);
			const { atRisk } = resolveShelfRisk(
				product,
				getSellableDemandCap(game, storeId, product.productId),
				game.day,
				startingProductIds.includes(product.productId)
			);
			return [
				product.productId,
				atRisk ? { effectiveLevels: effective, atRisk: true } : { effectiveLevels: effective }
			] as const;
		})
	);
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
