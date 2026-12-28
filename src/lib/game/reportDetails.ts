import { getProductFreshnessPercent } from './products';
import { getRetailReplenishmentOutcome } from './retailSupply';
import type {
	DailyMarketCompetitorReport,
	DailyMarketReport,
	DailyMaterialMovement,
	DailyProductReport,
	DailyReport,
	DailyRouteDispatchAttempt,
	DailyStoreReport,
	GameState
} from './types';

/** Read models behind the Money ledger bars and its Details sections. */

export interface CashFlowDay {
	day: number;
	income: number;
	/** Everything the day cost to run, so `income - spending` is the operating income. */
	spending: number;
	result: number;
}

export function buildCashFlowDays(reports: readonly DailyReport[], days: number): CashFlowDay[] {
	return reports.slice(-days).map((report) => ({
		day: report.day,
		income: report.revenue,
		spending: report.revenue - report.operatingIncome,
		result: report.operatingIncome
	}));
}

/** Spending this many times above the ordinary days (such as payroll) runs off the chart. */
const SPENDING_SPIKE_RATIO = 3;

/**
 * Top of the income/spending scale. A rare spending spike, at most one day in
 * seven, is left off so a monthly payroll does not flatten the days around it.
 * Income always fits, and so does spending that stays high.
 */
export function getCashFlowCeiling(days: readonly CashFlowDay[]): number {
	const spending = days.map((day) => day.spending).sort((left, right) => right - left);
	const ordinary = Math.max(
		1,
		...days.map((day) => day.income),
		...spending.slice(Math.floor(days.length / 7))
	);
	return Math.max(
		ordinary,
		...spending.filter((amount) => amount <= ordinary * SPENDING_SPIKE_RATIO)
	);
}

export interface DailyKeyFigures {
	/** Gross margin as a share of revenue; zero on a day without sales. */
	marginRate: number;
	customersServed: number;
	spoilageValue: number;
	railShipmentUnits: number;
}

export function getDailyKeyFigures(report: DailyReport): DailyKeyFigures {
	return {
		marginRate: report.revenue > 0 ? report.grossMargin / report.revenue : 0,
		customersServed: report.storeReports.reduce((total, store) => total + store.customersServed, 0),
		spoilageValue: report.storeReports
			.flatMap((store) => store.productReports)
			.reduce((total, product) => total + product.wasteValue, 0),
		railShipmentUnits: (report.productionReport.railShipments ?? []).reduce(
			(total, shipment) => total + shipment.quantity,
			0
		)
	};
}

export interface StoreRevenueRow {
	storeId: string;
	revenue: number;
	history: number[];
}

/** Latest-day revenue per store, with that store's revenue over the last `days` reports. */
export function buildStoreRevenueRows(
	reports: readonly DailyReport[],
	days: number
): StoreRevenueRow[] {
	const window = reports.slice(-days);
	return (window.at(-1)?.storeReports ?? []).map(({ storeId, revenue }) => ({
		storeId,
		revenue,
		history: window.flatMap((report) =>
			report.storeReports.filter((store) => store.storeId === storeId).map((store) => store.revenue)
		)
	}));
}

export interface ProductRevenueRow {
	productId: DailyProductReport['productId'];
	revenue: number;
}

export function buildProductRevenueRows(
	storeReports: readonly DailyStoreReport[]
): ProductRevenueRow[] {
	const rows = new Map<DailyProductReport['productId'], ProductRevenueRow>();
	for (const { productId, revenue } of storeReports.flatMap((store) => store.productReports)) {
		const row = rows.get(productId);
		if (row) row.revenue += revenue;
		else rows.set(productId, { productId, revenue });
	}
	return [...rows.values()];
}

export interface StockPressureRow {
	id: string;
	storeId: string;
	report: DailyProductReport;
	freshnessPercent: number | null;
}

export function buildStockPressureRows(
	storeReports: readonly DailyStoreReport[]
): StockPressureRow[] {
	return storeReports.flatMap(({ storeId, productReports }) =>
		productReports.flatMap((report) => {
			const freshnessPercent = getProductFreshnessPercent(report.productId, report.averageAgeDays);
			const pressured =
				report.wasteUnits > 0 ||
				report.shrinkUnits > 0 ||
				report.stockoutLostDemand > 0 ||
				report.markdownAmount > 0 ||
				report.obsolescenceMultiplier < 1 ||
				(freshnessPercent !== null && freshnessPercent < 100);
			return pressured
				? [{ id: `${storeId}-${report.productId}`, storeId, report, freshnessPercent }]
				: [];
		})
	);
}

export interface BrandPerformanceRow {
	brandId: DailyProductReport['brandId'];
	unitsSold: number;
	revenue: number;
	grossMargin: number;
}

export function buildBrandPerformanceRows(
	storeReports: readonly DailyStoreReport[]
): BrandPerformanceRow[] {
	const rows = new Map<DailyProductReport['brandId'], BrandPerformanceRow>();
	for (const report of storeReports.flatMap((store) => store.productReports)) {
		const { brandId, unitsSold, revenue, grossMargin } = report;
		const row = rows.get(brandId);
		if (row) {
			row.unitsSold += unitsSold;
			row.revenue += revenue;
			row.grossMargin += grossMargin;
		} else {
			rows.set(brandId, { brandId, unitsSold, revenue, grossMargin });
		}
	}
	return [...rows.values()];
}

export interface MarketSnapshotRow {
	id: string;
	report: DailyMarketReport;
	strongestRival: DailyMarketCompetitorReport | null;
	/** The rival as it is today; null once it has left the market. */
	currentRival: GameState['competitors'][number] | null;
}

export function buildMarketSnapshotRows(
	reports: readonly DailyMarketReport[],
	competitors: GameState['competitors']
): MarketSnapshotRow[] {
	return reports.map((report, index) => {
		const strongestRival =
			[...report.competitors].sort((left, right) => right.share - left.share)[0] ?? null;
		return {
			id: `${report.cityId}-${report.productId}-${index}`,
			report,
			strongestRival,
			currentRival:
				competitors.find((competitor) => competitor.id === strongestRival?.competitorId) ?? null
		};
	});
}

/** City ids are null when the report did not record where the units moved. */
export type CityMovement =
	| { kind: 'production' | 'consumption'; id: string; cityId: string | null; units: number }
	| {
			kind: 'local-supply';
			id: string;
			sourceCityId: string | null;
			retailCityId: string;
			units: number;
	  }
	| { kind: 'external-import'; id: string; retailCityId: string; units: number };

function sumMovementsByCity(
	kind: 'production' | 'consumption',
	movements: readonly DailyMaterialMovement[]
): CityMovement[] {
	const unitsByCity = new Map<string | null, number>();
	for (const { cityId = null, quantity } of movements) {
		unitsByCity.set(cityId, (unitsByCity.get(cityId) ?? 0) + quantity);
	}
	return [...unitsByCity].map(([cityId, units]) => ({
		kind,
		id: `${kind}-${cityId ?? 'unavailable'}`,
		cityId,
		units
	}));
}

function getStoreReplenishmentMovements(report: DailyStoreReport): CityMovement[] {
	const context = report.replenishment;
	if (!context) return [];

	let localUnits = 0;
	let importedUnits = 0;
	for (const product of report.productReports) {
		const outcome = getRetailReplenishmentOutcome(context, product);
		if (outcome === 'city-inventory' || outcome === 'mixed') localUnits += product.warehouseUnits;
		if (
			outcome === 'mixed' ||
			outcome === 'import-only' ||
			outcome === 'unassigned-import' ||
			outcome === 'source-unavailable-import'
		) {
			importedUnits += product.importedUnits;
		}
	}

	const movements: CityMovement[] = [];
	if (localUnits > 0) {
		movements.push({
			kind: 'local-supply',
			id: `local-${report.storeId}`,
			sourceCityId: context.resolvedSupplyCityId,
			retailCityId: context.retailCityId,
			units: localUnits
		});
	}
	if (importedUnits > 0) {
		movements.push({
			kind: 'external-import',
			id: `imports-${report.storeId}`,
			retailCityId: context.retailCityId,
			units: importedUnits
		});
	}
	return movements;
}

export function buildCityMovements(report: DailyReport): CityMovement[] {
	return [
		...sumMovementsByCity('production', report.productionReport.produced),
		...sumMovementsByCity('consumption', report.productionReport.consumed),
		...report.storeReports.flatMap(getStoreReplenishmentMovements)
	];
}

/** Share of a route's capacity that one dispatch used. */
export function getDispatchUtilization(attempt: DailyRouteDispatchAttempt): number {
	return attempt.capacity > 0 ? attempt.dispatchedQuantity / attempt.capacity : 0;
}
