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

/**
 * Whole units sold on the nth day from today at a flat weekly demand. The parts
 * add up to the exact demand after every seven days.
 */
function getDailySales(cycleCap: number, offset: number): number {
	const soldBefore = (days: number) => Math.ceil((cycleCap * days) / REPLENISHMENT_INTERVAL_DAYS);
	return soldBefore(offset + 1) - soldBefore(offset);
}

/** One projected day: the simulation's spoilage and shrink, then flat sales. */
function projectDay(shelf: StoreProduct, day: number, sales: number) {
	const aging = applyProductInventoryAging({
		product: shelf,
		definition: getProductDefinition(shelf.productId),
		closingDay: day
	});
	return {
		available: getStoreProductStock(aging.product),
		wasteUnits: aging.wasteUnits,
		shelf: consumeStoreProductStock(aging.product, sales)
	};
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
	const { cycleCap } = view;
	const { reorderThreshold, targetStock } = view.effectiveLevels;
	const replenishable = view.eligibility !== 'not-replenishable-product';

	// Without demand the projection sells nothing: the shelf holds at most this
	// much, so a shelf that is empty or due for a refill is certain and anything
	// else is unknown.
	let shelf = product;
	let known = true;
	const days = Array.from({ length: REPLENISHMENT_INTERVAL_DAYS }, (_, offset) => {
		const day = currentDay + offset;
		const sales = cycleCap === null ? 0 : getDailySales(cycleCap, offset);
		const projected = projectDay(shelf, day, sales);
		const { available } = projected;
		shelf = projected.shelf;
		const closing = getStoreProductStock(shelf);
		const state: StockOutlookState =
			available <= 0 ? 'empty' : !known ? 'unknown' : closing <= 0 ? 'last' : 'stocked';
		const spoiled = known && available <= 0 && projected.wasteUnits > 0;
		const delivery = replenishable && day === view.nextCheckDay && closing < reorderThreshold;
		if (delivery) {
			shelf = addStoreProductStockLot(shelf, {
				receivedDay: day,
				quantity: targetStock - closing
			});
		}
		known = cycleCap !== null || delivery;
		return { day, state, spoiled, delivery };
	});

	return {
		stock,
		dailyDemand: cycleCap === null ? null : cycleCap / REPLENISHMENT_INTERVAL_DAYS,
		daysLeft: stock <= 0 ? 0 : cycleCap ? countDaysLeft(product, cycleCap, currentDay) : null,
		days
	};
}

/** Days in a row that open with enough unspoiled stock for all of the day's sales. */
function countDaysLeft(product: StoreProduct, cycleCap: number, currentDay: number): number {
	let shelf = product;
	let days = 0;
	while (days < MAX_DAYS_LEFT) {
		const sales = getDailySales(cycleCap, days);
		const projected = projectDay(shelf, currentDay + days, sales);
		if (projected.available <= 0 || projected.available < sales) break;
		shelf = projected.shelf;
		days += 1;
	}
	return days;
}

/**
 * Spoilage leaves too little on the shelf for a day's sales on or before the
 * next check day. Without demand it takes an empty shelf, which is certain.
 */
export function spoilsBeforeRefill(
	product: StoreProduct,
	cycleCap: number | null,
	currentDay: number,
	nextCheckDay: number
): boolean {
	// Most products keep forever, and every alert check comes through here.
	if (getProductDefinition(product.productId).dynamics.shelfLifeDays === undefined) return false;

	let shelf = product;
	let spoiled = false;
	for (let day = currentDay; day <= nextCheckDay; day += 1) {
		const sales = cycleCap === null ? 0 : getDailySales(cycleCap, day - currentDay);
		const projected = projectDay(shelf, day, sales);
		spoiled ||= projected.wasteUnits > 0;
		if (spoiled && (projected.available <= 0 || projected.available < sales)) return true;
		shelf = projected.shelf;
	}
	return false;
}

/** Plus/minus step for reorder and target controls, scaled to the product's target. */
export function getStockStep(targetStock: number): number {
	if (targetStock >= 200) return 20;
	if (targetStock >= 50) return 10;
	if (targetStock >= 20) return 5;
	return 1;
}
