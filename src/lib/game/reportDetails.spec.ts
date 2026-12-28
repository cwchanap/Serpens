import { describe, expect, it } from 'vitest';
import { createRouteDispatchAttempt } from './logisticsReport.testUtils';
import {
	buildBrandPerformanceRows,
	buildCashFlowDays,
	buildCityMovements,
	buildMarketSnapshotRows,
	buildProductRevenueRows,
	buildStockPressureRows,
	buildStoreRevenueRows,
	getCashFlowCeiling,
	getDailyKeyFigures,
	getDispatchUtilization,
	type CashFlowDay
} from './reportDetails';
import { simulateDay } from './simulateDay';
import { createNewGame } from './state';
import type { DailyMarketReport, DailyReport, GameState } from './types';

function playDays(days: number): GameState {
	let game = createNewGame('grocery', 44);
	for (let day = 0; day < days; day++) game = simulateDay(game);
	return game;
}

function flowDay(income: number, spending: number): CashFlowDay {
	return { day: 1, income, spending, result: income - spending };
}

const game = playDays(9);
const latest = game.reports.at(-1)!;

describe('cash flow days', () => {
	it('splits each recent day into income, spending and the reported operating income', () => {
		const days = buildCashFlowDays(game.reports, 7);
		expect(days.map(({ day }) => day)).toEqual(game.reports.slice(-7).map(({ day }) => day));
		expect(days.at(-1)).toEqual({
			day: latest.day,
			income: latest.revenue,
			spending: latest.revenue - latest.operatingIncome,
			result: latest.operatingIncome
		});
		expect(buildCashFlowDays([], 7)).toEqual([]);
	});

	it('keeps a payroll day from flattening the ordinary days', () => {
		const ordinary = Array.from({ length: 6 }, () => flowDay(320, 280));
		expect(getCashFlowCeiling(ordinary)).toBe(320);
		expect(getCashFlowCeiling([...ordinary, flowDay(310, 5_000)])).toBe(320);
	});

	it('keeps every day on the scale once a company has grown', () => {
		const small = Array.from({ length: 7 }, () => flowDay(1_000, 800));
		const grown = Array.from({ length: 7 }, () => flowDay(4_000, 3_200));
		expect(getCashFlowCeiling([...small, ...grown])).toBe(4_000);
		expect(getCashFlowCeiling([...small, flowDay(4_000, 3_200)])).toBe(4_000);
		expect(getCashFlowCeiling([flowDay(100, 90), flowDay(400, 350)])).toBe(400);
	});

	it('keeps spending on the scale when it stays high', () => {
		const calm = Array.from({ length: 5 }, () => flowDay(300, 200));
		const costly = Array.from({ length: 2 }, () => flowDay(300, 2_000));
		expect(getCashFlowCeiling([...calm, ...costly])).toBe(2_000);
	});

	it('scales a single day, an idle day and no days at all', () => {
		expect(getCashFlowCeiling([flowDay(90, 400)])).toBe(400);
		expect(getCashFlowCeiling([flowDay(0, 0)])).toBe(1);
		expect(getCashFlowCeiling([])).toBe(1);
	});
});

describe('report details', () => {
	it('derives the key figures of a day, with no margin rate on a day without sales', () => {
		expect(getDailyKeyFigures(latest)).toMatchObject({
			marginRate: latest.grossMargin / latest.revenue,
			customersServed: latest.storeReports[0]!.customersServed
		});
		expect(getDailyKeyFigures({ ...latest, revenue: 0 }).marginRate).toBe(0);
	});

	it('lists the latest revenue of each store with its history over the window', () => {
		const store = latest.storeReports[0]!;
		expect(buildStoreRevenueRows(game.reports, 7)).toEqual([
			{
				storeId: store.storeId,
				revenue: store.revenue,
				history: game.reports.slice(-7).map((report) => report.storeReports[0]!.revenue)
			}
		]);
		expect(buildStoreRevenueRows([], 7)).toEqual([]);
	});

	it('adds up products and brands across stores', () => {
		const store = latest.storeReports[0]!;
		const twice = [store, { ...store, storeId: 'store-copy' }];
		const product = store.productReports[0]!;
		expect(
			buildProductRevenueRows(twice).find(({ productId }) => productId === product.productId)
		).toEqual({ productId: product.productId, revenue: product.revenue * 2 });

		const brand = buildBrandPerformanceRows(twice).find(
			({ brandId }) => brandId === product.brandId
		)!;
		const units = store.productReports
			.filter(({ brandId }) => brandId === product.brandId)
			.reduce((total, { unitsSold }) => total + unitsSold, 0);
		expect(brand.unitsSold).toBe(units * 2);
	});

	it('lists only the products under stock pressure', () => {
		const store = latest.storeReports[0]!;
		const calm = {
			...store.productReports[0]!,
			averageAgeDays: 0,
			wasteUnits: 0,
			shrinkUnits: 0,
			stockoutLostDemand: 0,
			markdownAmount: 0,
			obsolescenceMultiplier: 1
		};
		const short = { ...calm, stockoutLostDemand: 3 };
		expect(buildStockPressureRows([{ ...store, productReports: [calm] }])).toEqual([]);
		expect(buildStockPressureRows([{ ...store, productReports: [short] }])).toMatchObject([
			{ storeId: store.storeId, report: short }
		]);
	});

	it('names the strongest rival of a market, and none once it has left', () => {
		const rival = { ...game.competitors[0]!, id: 'rival-strong' };
		const report = {
			cityId: 'harbor-city',
			productId: 'water',
			competitors: [
				{ competitorId: 'rival-weak', share: 0.1 },
				{ competitorId: 'rival-strong', share: 0.4 }
			]
		} as unknown as DailyMarketReport;
		const [here] = buildMarketSnapshotRows([report], [rival]);
		expect(here!.strongestRival!.competitorId).toBe('rival-strong');
		expect(here!.currentRival).toBe(rival);
		expect(buildMarketSnapshotRows([report], [])[0]!.currentRival).toBeNull();
	});

	it('adds up produced and used units per city', () => {
		const report: DailyReport = {
			...latest,
			storeReports: [],
			productionReport: {
				...latest.productionReport,
				produced: [
					{ materialId: 'water', quantity: 4, cityId: 'industry-city' },
					{ materialId: 'grain', quantity: 6, cityId: 'industry-city' }
				] as DailyReport['productionReport']['produced'],
				consumed: [
					{ materialId: 'water', quantity: 2 }
				] as DailyReport['productionReport']['consumed']
			}
		};
		expect(buildCityMovements(report)).toEqual([
			{ kind: 'production', id: 'production-industry-city', cityId: 'industry-city', units: 10 },
			{ kind: 'consumption', id: 'consumption-unavailable', cityId: null, units: 2 }
		]);
	});

	it('measures how full a dispatch was, and zero without capacity', () => {
		const attempt = createRouteDispatchAttempt({ capacity: 20, dispatchedQuantity: 15 });
		expect(getDispatchUtilization(attempt)).toBe(0.75);
		expect(getDispatchUtilization({ ...attempt, capacity: 0 })).toBe(0);
	});
});
