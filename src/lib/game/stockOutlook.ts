import { REPLENISHMENT_INTERVAL_DAYS } from './retailSupply';
import { getStoreProductStock } from './stock';
import type { StockRecoveryView } from './stockRecovery';
import type { StoreProduct } from './types';

export type StockOutlookState = 'stocked' | 'last' | 'empty';

export interface StockOutlookDay {
	day: number;
	/** Shelf at opening: enough for the day, the day's sales use it up, or empty. */
	state: StockOutlookState;
	/** The weekly check after this day's sales is expected to refill the shelf. */
	delivery: boolean;
}

export interface StockOutlook {
	stock: number;
	/** Average units customers buy or ask for per day; null without sales reports. */
	dailyDemand: number | null;
	/** Whole days of sales left on the shelf; null while demand is unknown or zero. */
	daysLeft: number | null;
	/** Today and the six days after it, so exactly one weekly check is in view. */
	days: StockOutlookDay[];
}

/**
 * Display-only projection of one product's shelf over the coming week: flat
 * average demand, and the same check day, reorder level and target the weekly
 * refill uses. It never consumes RNG or simulates the day.
 */
export function buildStockOutlook(
	product: Pick<StoreProduct, 'lots'>,
	view: StockRecoveryView,
	currentDay: number
): StockOutlook {
	const stock = getStoreProductStock(product);
	const week = REPLENISHMENT_INTERVAL_DAYS;
	const { cycleCap } = view;
	const { reorderThreshold, targetStock } = view.effectiveLevels;
	const replenishable = view.eligibility !== 'not-replenishable-product';

	// Counted in sevenths of a unit: a day then sells exactly the weekly demand,
	// and no rounding error can tip a comparison.
	let remaining = stock * week;
	const days = Array.from({ length: week }, (_, offset) => {
		const day = currentDay + offset;
		const closing = Math.max(0, remaining - (cycleCap ?? 0));
		const state: StockOutlookState = remaining <= 0 ? 'empty' : closing <= 0 ? 'last' : 'stocked';
		const delivery =
			replenishable && day === view.nextCheckDay && closing < reorderThreshold * week;
		remaining = delivery ? targetStock * week : closing;
		return { day, state, delivery };
	});

	return {
		stock,
		dailyDemand: cycleCap === null ? null : cycleCap / week,
		daysLeft: stock <= 0 ? 0 : cycleCap ? Math.floor((stock * week) / cycleCap) : null,
		days
	};
}

/** Plus/minus step for reorder and target controls, scaled to the product's target. */
export function getStockStep(targetStock: number): number {
	if (targetStock >= 200) return 20;
	if (targetStock >= 50) return 10;
	if (targetStock >= 20) return 5;
	return 1;
}
