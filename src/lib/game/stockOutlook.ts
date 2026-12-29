import { applyProductInventoryAging } from './productDynamics';
import { getProductDefinition } from './products';
import { REPLENISHMENT_INTERVAL_DAYS } from './retailSupply';
import { addStoreProductStockLot, consumeStoreProductStock, getStoreProductStock } from './stock';
import type { StockRecoveryView } from './stockRecovery';
import type { StoreProduct } from './types';

export type StockOutlookState = 'stocked' | 'last' | 'empty' | 'unknown';

export interface StockOutlookDay {
	day: number;
	/**
	 * Shelf when sales start: enough for the day, the day's sales use it up, or
	 * empty. Unknown while no sales report says how fast the stock goes.
	 */
	state: StockOutlookState;
	/** The shelf is empty because its last units spoil before this day's sales. */
	spoiled: boolean;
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

/** Longer coverage reads as "99+ days", so counting stops here. */
const MAX_DAYS_LEFT = 100;

/** The day's spoilage and shrink, by the rules of the daily simulation. */
function ageShelf(product: StoreProduct, day: number) {
	return applyProductInventoryAging({
		product,
		definition: getProductDefinition(product.productId),
		closingDay: day
	});
}

/**
 * Display-only projection of one product's shelf over the coming week: flat
 * average demand, the simulation's aging of each lot, and the same check day,
 * reorder level and target the weekly refill uses. It never consumes RNG or
 * simulates the day.
 */
export function buildStockOutlook(
	product: StoreProduct,
	view: StockRecoveryView,
	currentDay: number
): StockOutlook {
	const stock = getStoreProductStock(product);
	const week = REPLENISHMENT_INTERVAL_DAYS;
	const { cycleCap } = view;
	const { reorderThreshold, targetStock } = view.effectiveLevels;
	const replenishable = view.eligibility !== 'not-replenishable-product';

	// Counted in sevenths of a unit: a day then sells exactly the weekly demand,
	// and no rounding error can tip a comparison. Without demand the projection
	// sells nothing: the shelf holds at most this much, so a shelf that is empty
	// or due for a refill is certain and anything else is unknown.
	const scale = cycleCap === null ? 1 : week;
	const opening: StoreProduct = {
		...product,
		lots: product.lots.map((lot) => ({ ...lot, quantity: lot.quantity * scale }))
	};

	let shelf = opening;
	let known = true;
	const days = Array.from({ length: week }, (_, offset) => {
		const day = currentDay + offset;
		const aging = ageShelf(shelf, day);
		const available = getStoreProductStock(aging.product);
		shelf = consumeStoreProductStock(aging.product, cycleCap ?? 0);
		const closing = getStoreProductStock(shelf);
		const state: StockOutlookState =
			available <= 0 ? 'empty' : !known ? 'unknown' : closing <= 0 ? 'last' : 'stocked';
		const spoiled = known && available <= 0 && aging.wasteUnits > 0;
		const delivery =
			replenishable && day === view.nextCheckDay && closing < reorderThreshold * scale;
		if (delivery) {
			shelf = addStoreProductStockLot(shelf, {
				receivedDay: day,
				quantity: targetStock * scale - closing
			});
		}
		known = cycleCap !== null || delivery;
		return { day, state, spoiled, delivery };
	});

	return {
		stock,
		dailyDemand: cycleCap === null ? null : cycleCap / week,
		daysLeft: stock <= 0 ? 0 : cycleCap ? countDaysLeft(opening, cycleCap, currentDay) : null,
		days
	};
}

/** Days in a row that open with enough unspoiled stock for the whole day. */
function countDaysLeft(opening: StoreProduct, dailySales: number, currentDay: number): number {
	let shelf = opening;
	let days = 0;
	while (days < MAX_DAYS_LEFT) {
		shelf = ageShelf(shelf, currentDay + days).product;
		if (getStoreProductStock(shelf) < dailySales) break;
		shelf = consumeStoreProductStock(shelf, dailySales);
		days += 1;
	}
	return days;
}

/** Plus/minus step for reorder and target controls, scaled to the product's target. */
export function getStockStep(targetStock: number): number {
	if (targetStock >= 200) return 20;
	if (targetStock >= 50) return 10;
	if (targetStock >= 20) return 5;
	return 1;
}
