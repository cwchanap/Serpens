import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StoreOverview from './StoreOverview.svelte';
import { initializeStoreProducts } from '$lib/game/stock';
import { createI18n } from '$lib/i18n';
import type { DailyStoreReport, StaffMember, Store } from '$lib/game/types';

const store: Store = {
	id: 'store-1',
	level: 1,
	name: 'Founding Store',
	archetypeId: 'boutique',
	location: { neighborhoodId: 'downtown', x: 1, y: 1 },
	cityId: 'harbor-city',
	tileId: 'harbor-city-1-1',
	mapX: 1,
	mapY: 1,
	daysOpen: 1,
	reputation: 50,
	stockHealth: 80,
	products: initializeStoreProducts('boutique'),
	staffMorale: 75,
	staffCapacity: 70,
	localDemand: 72,
	managerQuality: 60
};

const staleReport: DailyStoreReport = {
	storeId: store.id,
	revenue: 1_200,
	costOfGoods: 420,
	grossMargin: 780,
	operatingCosts: 300,
	importSpend: 125,
	netIncome: 480,
	customersServed: 42,
	demandMissed: 0,
	staffingCoverage: 100,
	staffingShortage: { manager: 0, general: 0 },
	stockHealth: 90,
	staffMorale: 82,
	reputation: 55,
	brandReputationAdjustment: 0,
	marketPosition: 45,
	productReports: [
		{
			productId: 'snacks',
			brandId: 'common-ground',
			name: 'Snacks',
			unitsSold: 6,
			demandMissed: 1,
			revenue: 36,
			costOfGoods: 18,
			grossMargin: 18,
			endingStock: 14,
			warehouseUnits: 3,
			warehouseValue: 24,
			importedUnits: 2,
			importCost: 3,
			importSpend: 6,
			wasteUnits: 0,
			wasteValue: 0,
			shrinkUnits: 0,
			shrinkValue: 0,
			stockoutLostDemand: 0,
			averageAgeDays: null,
			oldestSellableAgeDays: null,
			trendMultiplier: 1,
			obsolescenceMultiplier: 1,
			baseSellingPrice: 6,
			effectiveSellingPrice: 6,
			markdownAmount: 0
		}
	],
	inventoryLossExpense: 0,
	replenishment: null,
	warnings: []
};

const staffMember = (id: string, role: StaffMember['role']): StaffMember => ({
	id,
	name: `Staff ${id}`,
	role,
	monthlySalary: role === 'manager' ? 4_600 : 2_800,
	skill: 60,
	morale: 70,
	assignedStoreId: 'store-1',
	hiredOnDay: 1,
	level: 1,
	xp: 0
});

describe('StoreOverview', () => {
	it('shows current staff coverage while preserving stock and import metrics', async () => {
		expect.assertions(6);

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			staff: [],
			latestReports: [staleReport]
		});

		const storeRegion = page.getByRole('region', { name: 'Stores' });

		await expect.element(storeRegion.getByText('100%', { exact: true })).not.toBeInTheDocument();
		await expect.element(storeRegion.getByText('0/1 mgr, 0/3 gen')).toBeVisible();
		await expect.element(storeRegion.getByText('Stock')).toBeVisible();
		await expect.element(storeRegion.getByText(/^External imports$/)).toBeVisible();
		await expect.element(storeRegion.getByText('90')).toBeVisible();
		await expect.element(storeRegion.getByText('$125')).toBeVisible();
	});

	it('shows latest product local supply and external import source split', async () => {
		expect.assertions(3);

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			staff: [],
			latestReports: [staleReport]
		});

		const storeRegion = page.getByRole('region', { name: 'Stores' });
		const productSources = storeRegion.getByRole('list', {
			name: 'Founding Store product source split'
		});

		await expect.element(productSources.getByText('Snacks')).toBeVisible();
		await expect.element(productSources.getByText('3 local supply')).toBeVisible();
		await expect.element(productSources.getByText('2 external imports')).toBeVisible();
	});

	it('lists store warnings when the latest report includes them', async () => {
		expect.assertions(2);

		const reportWithWarnings: DailyStoreReport = {
			...staleReport,
			warnings: [{ code: 'stockPressure', storeId: 'store-1' }]
		};

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			staff: [],
			latestReports: [reportWithWarnings]
		});

		const storeRegion = page.getByRole('region', { name: 'Stores' });
		const warningsList = storeRegion.getByRole('list', { name: 'Founding Store warnings' });

		await expect.element(warningsList.getByText('Founding Store has stock pressure')).toBeVisible();
		await expect.element(storeRegion.getByText('No current warnings.')).not.toBeInTheDocument();
	});

	it('localizes known store warnings in non-English locales', async () => {
		expect.assertions(3);

		const reportWithWarnings: DailyStoreReport = {
			...staleReport,
			warnings: [
				{ code: 'stockPressure', storeId: 'store-1' },
				{ code: 'reputationSlipping', storeId: 'store-1' }
			]
		};

		render(StoreOverview, {
			i18n: createI18n('zh-Hant'),
			stores: [store],
			staff: [],
			latestReports: [reportWithWarnings]
		});

		const warningsList = page.getByRole('list', { name: 'Founding Store警告' });

		await expect.element(warningsList.getByText('Founding Store 有庫存壓力')).toBeVisible();
		await expect.element(warningsList.getByText('Founding Store 聲譽正在下滑')).toBeVisible();
		await expect
			.element(warningsList.getByText('Founding Store has stock pressure'))
			.not.toBeInTheDocument();
	});

	// HPA-1199 task 11: with no report yet, a new 0% staffed store still warns
	// from current staffing — the overview's single shortage source.
	it('falls back to store defaults and warns current shortages for a new 0% staffed store before its first day', async () => {
		expect.assertions(7);

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [{ ...store, daysOpen: 0 }],
			staff: [],
			latestReports: []
		});

		const storeRegion = page.getByRole('region', { name: 'Stores' });

		await expect.element(storeRegion.getByText('80', { exact: true })).toBeVisible();
		await expect.element(storeRegion.getByText('$0').first()).toBeVisible();
		await expect
			.element(storeRegion.getByRole('list', { name: 'Founding Store product source split' }))
			.not.toBeInTheDocument();
		const warningsList = storeRegion.getByRole('list', { name: 'Founding Store warnings' });
		await expect.element(warningsList.getByText('Founding Store is short 1 manager')).toBeVisible();
		await expect
			.element(warningsList.getByText('Founding Store is short 3 general staff'))
			.toBeVisible();
		await expect.element(storeRegion.getByText('No current warnings.')).not.toBeInTheDocument();
		await expect
			.element(page.getByText('Founding Store has stock pressure'))
			.not.toBeInTheDocument();
	});

	it('replaces the report stale shortage warnings with current values, keeping other historical warnings', async () => {
		expect.assertions(4);

		const staleShortageReport: DailyStoreReport = {
			...staleReport,
			warnings: [
				{ code: 'shortManager', storeId: 'store-1', count: 1 },
				{ code: 'stockPressure', storeId: 'store-1' },
				{ code: 'shortGeneral', storeId: 'store-1', count: 1 }
			]
		};

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			// Manager covered; generals still short 3 — current values must win.
			staff: [staffMember('staff-1', 'manager')],
			latestReports: [staleShortageReport]
		});

		const warningsList = page.getByRole('list', { name: 'Founding Store warnings' });

		await expect.element(warningsList.getByText('Founding Store has stock pressure')).toBeVisible();
		await expect
			.element(warningsList.getByText('Founding Store is short 1 manager'))
			.not.toBeInTheDocument();
		await expect
			.element(warningsList.getByText('Founding Store is short 1 general staff'))
			.not.toBeInTheDocument();
		await expect
			.element(warningsList.getByText('Founding Store is short 3 general staff'))
			.toBeVisible();
	});

	it('keeps current shortage warnings in the daily-report warning order', async () => {
		expect.assertions(1);

		const reportInDailyOrder: DailyStoreReport = {
			...staleReport,
			warnings: [
				{ code: 'stockPressure', storeId: 'store-1' },
				{ code: 'shortManager', storeId: 'store-1', count: 1 },
				{ code: 'shortGeneral', storeId: 'store-1', count: 3 },
				{ code: 'missedProductDemand', storeId: 'store-1' }
			]
		};

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			// Manager covered; generals remain short. The live replacement must
			// stay before missedProductDemand exactly as the daily report orders it.
			staff: [staffMember('staff-1', 'manager')],
			latestReports: [reportInDailyOrder]
		});

		const warningsList = page
			.getByRole('list', { name: 'Founding Store warnings' })
			.element() as HTMLElement;
		const items = [...warningsList.querySelectorAll('li')];
		expect(items.map((item) => item.textContent)).toEqual([
			'Founding Store has stock pressure',
			'Founding Store is short 3 general staff',
			'Founding Store missed product demand'
		]);
	});

	it('drops the report shortage warnings once current staffing covers the requirement', async () => {
		expect.assertions(4);

		const staleShortageReport: DailyStoreReport = {
			...staleReport,
			warnings: [
				{ code: 'shortManager', storeId: 'store-1', count: 1 },
				{ code: 'stockPressure', storeId: 'store-1' },
				{ code: 'shortGeneral', storeId: 'store-1', count: 2 }
			]
		};

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			staff: [
				staffMember('staff-1', 'manager'),
				...[2, 3, 4].map((n) => staffMember(`staff-${n}`, 'general'))
			],
			latestReports: [staleShortageReport]
		});

		const warningsList = page.getByRole('list', { name: 'Founding Store warnings' });

		await expect.element(warningsList.getByText('Founding Store has stock pressure')).toBeVisible();
		await expect
			.element(warningsList.getByText('Founding Store is short 1 manager'))
			.not.toBeInTheDocument();
		await expect
			.element(warningsList.getByText('Founding Store is short 2 general staff'))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('No current warnings.')).not.toBeInTheDocument();
	});

	it('shows product source split for products sourced only via imports', async () => {
		expect.assertions(3);

		const importOnlyReport: DailyStoreReport = {
			...staleReport,
			productReports: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					name: 'Snacks',
					unitsSold: 6,
					demandMissed: 1,
					revenue: 36,
					costOfGoods: 18,
					grossMargin: 18,
					endingStock: 14,
					warehouseUnits: 0,
					warehouseValue: 0,
					importedUnits: 5,
					importCost: 3,
					importSpend: 15,
					wasteUnits: 0,
					wasteValue: 0,
					shrinkUnits: 0,
					shrinkValue: 0,
					stockoutLostDemand: 0,
					averageAgeDays: null,
					oldestSellableAgeDays: null,
					trendMultiplier: 1,
					obsolescenceMultiplier: 1,
					baseSellingPrice: 6,
					effectiveSellingPrice: 6,
					markdownAmount: 0
				}
			]
		};

		render(StoreOverview, {
			i18n: createI18n('en'),
			stores: [store],
			staff: [],
			latestReports: [importOnlyReport]
		});

		const productSources = page.getByRole('list', {
			name: 'Founding Store product source split'
		});

		await expect.element(productSources.getByText('Snacks')).toBeVisible();
		await expect.element(productSources.getByText('0 local supply')).toBeVisible();
		await expect.element(productSources.getByText('5 external imports')).toBeVisible();
	});
});
