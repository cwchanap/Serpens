import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getProductDefinition } from '$lib/game/products';
import type { DailyProductReport, DailyStoreReport, GameState, Store } from '$lib/game/types';
import { createEmptyFinanceState } from '$lib/game/finance';
import { createNewGame } from '$lib/game/state';
import { createI18n } from '$lib/i18n';
import StoreDetailModal from './StoreDetailModal.svelte';

function store(): Store {
	return {
		id: 'store-1',
		level: 3,
		name: 'Corner Market',
		archetypeId: 'convenience',
		location: { neighborhoodId: 'downtown', x: 0, y: 0 },
		cityId: 'harbor-city',
		tileId: 'tile-1',
		mapX: 1,
		mapY: 1,
		daysOpen: 5,
		reputation: 60,
		stockHealth: 80,
		products: [
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 40 }],
				reorderThreshold: 10,
				targetStock: 50,
				sellingPrice: 5
			}
		],
		staffMorale: 70,
		staffCapacity: 2,
		localDemand: 50,
		managerQuality: 40
	};
}

function game(): GameState {
	const base = createNewGame('convenience', 1);

	return {
		...base,
		day: 5,
		cash: 5000,
		finance: createEmptyFinanceState(5),
		stores: [store()],
		staff: [],
		hiringCandidates: []
	};
}

function props() {
	return {
		game: game(),
		i18n: createI18n('en'),
		store: store(),
		staff: [],
		hiringCandidates: [],
		latestStoreReport: null,
		onUpdateStoreProduct: vi.fn(),
		onUpdateStoreProductBrand: vi.fn(),
		onHireStaff: vi.fn(),
		onAssignStaff: vi.fn(),
		onUnassignStaff: vi.fn(),
		onClose: vi.fn(),
		onClickFeedback: vi.fn(),
		onManageSupplySource: vi.fn(),
		onPlanSupply: vi.fn()
	};
}

function pressureReport(): DailyStoreReport {
	const definition = getProductDefinition('devices');
	const productReport: DailyProductReport = {
		productId: 'devices',
		brandId: 'common-ground',
		name: definition.name,
		unitsSold: 2,
		demandMissed: 1,
		revenue: 408,
		costOfGoods: 360,
		grossMargin: 48,
		endingStock: 8,
		warehouseUnits: 0,
		warehouseValue: 0,
		importedUnits: 0,
		importCost: definition.importCost,
		importSpend: 0,
		wasteUnits: 0,
		wasteValue: 0,
		shrinkUnits: 0,
		shrinkValue: 0,
		stockoutLostDemand: 0,
		averageAgeDays: 20,
		oldestSellableAgeDays: 30,
		trendMultiplier: 1,
		obsolescenceMultiplier: 0.55,
		baseSellingPrice: 240,
		effectiveSellingPrice: 204,
		markdownAmount: 72
	};

	return {
		storeId: 'store-1',
		revenue: 408,
		costOfGoods: 360,
		grossMargin: 48,
		operatingCosts: 120,
		importSpend: 0,
		netIncome: -72,
		customersServed: 2,
		demandMissed: 1,
		staffingCoverage: 100,
		staffingShortage: { manager: 0, general: 0 },
		stockHealth: 50,
		staffMorale: 70,
		reputation: 60,
		brandReputationAdjustment: 0,
		marketPosition: 50,
		productReports: [productReport],
		inventoryLossExpense: 0,
		warnings: [],
		replenishment: null
	};
}

describe('StoreDetailModal', () => {
	// The policy-resolving OWNER mounts end-to-end — the modal resolves the
	// store's scoped inventory policy, builds the recovery views itself, and
	// the shared At-risk tier reaches the stock table without injected views.
	function scopedPolicyGame(inventory: 'lean' | null): GameState {
		const riskyStore = {
			...store(),
			products: [
				{
					productId: 'snacks' as const,
					brandId: 'common-ground' as const,
					lots: [{ receivedDay: 1, quantity: 20 }],
					reorderThreshold: 10,
					// Target sizing does not clear the acute risk; current stock does.
					targetStock: 80,
					sellingPrice: 5
				}
			]
		};
		const base = game();
		return {
			...base,
			day: 1,
			stores: [riskyStore],
			policyOverrides:
				inventory === null
					? []
					: [
							{
								scope: { kind: 'store' as const, storeId: riskyStore.id },
								values: { inventory }
							}
						],
			// Seven flat 10-unit sales days cap the cycle at 70; 20 on hand sits
			// under the day-1 projected need of 70.
			reports: Array.from({ length: 7 }, (_, index) => ({
				day: index + 1,
				storeReports: [
					{
						storeId: riskyStore.id,
						productReports: [{ productId: 'snacks', unitsSold: 10, stockoutLostDemand: 0 }],
						replenishment: null
					}
				]
			})) as GameState['reports']
		};
	}

	it('flags scoped-policy cycle risk in the table through the mounted owner', async () => {
		expect.assertions(4);
		const riskyGame = scopedPolicyGame('lean');
		render(StoreDetailModal, { ...props(), game: riskyGame, store: riskyGame.stores[0]! });

		// Twenty on hand is below the 70-unit projection → At risk in the table.
		await expect.element(page.getByText('At risk', { exact: true })).toBeVisible();
		await expect.element(page.getByTestId('store-recovery-snacks')).toBeVisible();
		await expect
			.element(page.getByTestId('recovery-cycle-snacks'))
			.toHaveTextContent(
				'about 70 units of sales over a full seven-day cycle — about 70 units across the 7-sales-day window up to the next check on day 7'
			);
		await expect
			.element(page.getByTestId('effective-target-snacks'))
			.toHaveTextContent('80 → 60 (Lean)');
	});

	it('shows a shelf at the projected need as Healthy', async () => {
		expect.assertions(3);
		const coveredGame = scopedPolicyGame(null);
		coveredGame.stores[0]!.products[0]!.lots = [{ receivedDay: 1, quantity: 70 }];
		render(StoreDetailModal, { ...props(), game: coveredGame, store: coveredGame.stores[0]! });

		// Strict comparison: exactly 70 on hand covers the 70-unit projection.
		await expect.element(page.getByTestId('store-product-row-snacks')).toBeVisible();
		await expect.element(page.getByText('At risk', { exact: true })).not.toBeInTheDocument();
		await expect.element(page.getByTestId('effective-target-snacks')).not.toBeInTheDocument();
	});

	it('opens on the Stock tab and switches to Staff', async () => {
		expect.assertions(3);
		render(StoreDetailModal, props());
		await expect.element(page.getByRole('dialog', { name: /corner market/i })).toBeVisible();
		await expect
			.element(page.getByRole('tab', { name: /stock/i }))
			.toHaveAttribute('aria-selected', 'true');
		await page.getByRole('tab', { name: /staff/i }).click();
		await expect
			.element(page.getByRole('tab', { name: /staff/i }))
			.toHaveAttribute('aria-selected', 'true');
	});

	it('closes via the close button', async () => {
		expect.assertions(1);
		const p = props();
		render(StoreDetailModal, p);
		await page.getByRole('button', { name: /close store details/i }).click();
		expect(p.onClose).toHaveBeenCalledTimes(1);
	});

	it('closes via the backdrop', async () => {
		expect.assertions(1);
		const p = props();
		render(StoreDetailModal, p);
		const backdrop = document.querySelector<HTMLButtonElement>('.backdrop-button')!;
		backdrop.click();
		expect(p.onClose).toHaveBeenCalledTimes(1);
	});

	it('moves to the next tab on ArrowRight and fires click feedback', async () => {
		expect.assertions(3);
		const p = props();
		render(StoreDetailModal, p);
		const stockTab = page.getByRole('tab', { name: /stock/i });
		await stockTab.click();
		p.onClickFeedback.mockClear();

		(document.activeElement ?? document.body).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
		);

		const productChainTab = page.getByRole('tab', { name: /product chain/i });
		await expect.element(productChainTab).toHaveAttribute('aria-selected', 'true');
		expect(p.onClickFeedback).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(productChainTab.element());
	});

	it('wraps to the last tab on ArrowLeft from the first tab', async () => {
		expect.assertions(1);
		const p = props();
		render(StoreDetailModal, p);
		const stockTab = page.getByRole('tab', { name: /stock/i });
		await stockTab.click();

		(document.activeElement ?? document.body).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true })
		);

		await expect
			.element(page.getByRole('tab', { name: /staff/i }))
			.toHaveAttribute('aria-selected', 'true');
	});

	it('wraps to the first tab on ArrowDown from the last tab', async () => {
		expect.assertions(1);
		const p = props();
		render(StoreDetailModal, p);
		await page.getByRole('tab', { name: /staff/i }).click();

		(document.activeElement ?? document.body).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
		);

		await expect
			.element(page.getByRole('tab', { name: /stock/i }))
			.toHaveAttribute('aria-selected', 'true');
	});

	it('wraps to the last tab on ArrowUp from the first tab', async () => {
		expect.assertions(1);
		const p = props();
		render(StoreDetailModal, p);
		await page.getByRole('tab', { name: /stock/i }).click();

		(document.activeElement ?? document.body).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })
		);

		await expect
			.element(page.getByRole('tab', { name: /staff/i }))
			.toHaveAttribute('aria-selected', 'true');
	});

	it('ignores non-arrow keys on the tablist', async () => {
		expect.assertions(2);
		const p = props();
		render(StoreDetailModal, p);
		await page.getByRole('tab', { name: /stock/i }).click();
		p.onClickFeedback.mockClear();

		(document.activeElement ?? document.body).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
		);

		await expect
			.element(page.getByRole('tab', { name: /stock/i }))
			.toHaveAttribute('aria-selected', 'true');
		expect(p.onClickFeedback).not.toHaveBeenCalled();
	});

	it('threads independent stock and staff capabilities to both tabs', async () => {
		expect.assertions(5);
		const p = props();
		render(StoreDetailModal, {
			...p,
			canUpdateSellingPrice: false,
			canUpdateInventoryTargets: false,
			canUpdateBrand: false,
			canHireStaff: false,
			canAssignStaff: false,
			canUnassignStaff: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByRole('spinbutton', { name: /selling price/i })).toBeDisabled();
		await expect
			.element(page.getByRole('spinbutton', { name: /reorder threshold/i }))
			.toBeDisabled();
		await expect.element(page.getByRole('combobox', { name: /brand/i })).toBeDisabled();
		await page.getByRole('tab', { name: /staff/i }).click();
		expect(document.querySelector('.detail-panel.active [role="status"]')?.textContent).toBe(
			'Unavailable in this challenge.'
		);
		await expect.element(page.getByRole('tab', { name: /stock/i })).toBeVisible();
	});

	it('threads an explicit brand callback from the stock tab', async () => {
		expect.assertions(2);
		const p = props();
		p.store.products[0]!.productId = 'snacks';
		p.onUpdateStoreProductBrand = vi.fn();
		render(StoreDetailModal, p);

		await page.getByRole('combobox', { name: 'Brand for Snacks' }).selectOptions('budget-bay');

		expect(p.onUpdateStoreProductBrand).toHaveBeenCalledTimes(1);
		expect(p.onUpdateStoreProductBrand).toHaveBeenCalledWith('store-1', 'snacks', 'budget-bay');
	});

	it('summarizes markdown and obsolescence pressure in the detail warning area', async () => {
		expect.assertions(4);
		const pressureStore: Store = {
			...store(),
			products: [
				{
					productId: 'devices',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 10 }],
					reorderThreshold: 3,
					targetStock: 12,
					sellingPrice: 240
				}
			]
		};
		const p = props();
		render(StoreDetailModal, {
			...p,
			store: pressureStore,
			game: { ...p.game, stores: [pressureStore] },
			latestStoreReport: pressureReport()
		});

		const summary = page.getByTestId('product-pressure-summary');
		await expect.element(summary).toBeVisible();
		await expect.element(summary).toHaveTextContent(/Devices.*obsolescence.*55%/i);
		await expect.element(summary).toHaveTextContent(/Devices.*markdown.*\$72/i);
		await expect.element(summary).toHaveAttribute('role', 'status');
	});

	it('summarizes waste, shrink, stockout, freshness, and inventory-loss pressure together', async () => {
		expect.assertions(6);
		const produceReport: DailyProductReport = {
			productId: 'produce',
			brandId: 'common-ground',
			name: 'Produce',
			unitsSold: 4,
			demandMissed: 2,
			revenue: 16,
			costOfGoods: 8,
			grossMargin: 8,
			endingStock: 6,
			warehouseUnits: 0,
			warehouseValue: 0,
			importedUnits: 0,
			importCost: 2,
			importSpend: 0,
			wasteUnits: 3,
			wasteValue: 6,
			shrinkUnits: 1,
			shrinkValue: 2,
			stockoutLostDemand: 2,
			averageAgeDays: 4,
			oldestSellableAgeDays: 6,
			trendMultiplier: 1,
			obsolescenceMultiplier: 1,
			baseSellingPrice: 4,
			effectiveSellingPrice: 4,
			markdownAmount: 0
		};
		const report: DailyStoreReport = {
			storeId: 'store-1',
			revenue: 16,
			costOfGoods: 8,
			grossMargin: 8,
			operatingCosts: 10,
			importSpend: 0,
			netIncome: -10,
			customersServed: 4,
			demandMissed: 2,
			staffingCoverage: 100,
			staffingShortage: { manager: 0, general: 0 },
			stockHealth: 50,
			staffMorale: 70,
			reputation: 60,
			brandReputationAdjustment: 0,
			marketPosition: 50,
			productReports: [produceReport],
			inventoryLossExpense: 8,
			warnings: [],
			replenishment: null
		};
		const produceStore: Store = {
			...store(),
			products: [
				{
					productId: 'produce',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 10 }],
					reorderThreshold: 3,
					targetStock: 12,
					sellingPrice: 4
				}
			]
		};
		const p = props();
		render(StoreDetailModal, {
			...p,
			store: produceStore,
			game: { ...p.game, stores: [produceStore] },
			latestStoreReport: report
		});

		const summary = page.getByTestId('product-pressure-summary');
		await expect.element(summary).toBeVisible();
		await expect.element(summary).toHaveTextContent(/Produce.*3 units of waste/i);
		await expect.element(summary).toHaveTextContent(/Produce.*1 units of shrink/i);
		await expect.element(summary).toHaveTextContent(/Produce.*2 units of demand lost to stockout/i);
		await expect.element(summary).toHaveTextContent(/Produce.*freshness is 60%/i);
		await expect.element(summary).toHaveTextContent(/Inventory loss expense: \$8/i);
	});

	it('focuses the alerted product row after mount settles and keeps it out of the tab cycle', async () => {
		expect.assertions(4);
		const p = props();
		render(StoreDetailModal, { ...p, focusedProductId: 'snacks' });

		const row = page.getByTestId('store-product-row-snacks');
		await expect.poll(() => document.activeElement).toBe(row.element());
		await expect.element(row).toHaveAttribute('tabindex', '-1');

		// The programmatically focused row is not a Tab stop: pressing Tab while
		// it holds focus is left to the browser's normal focus cycle.
		const rowTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
		row.element().dispatchEvent(rowTab);
		expect(rowTab.defaultPrevented).toBe(false);
		expect(document.activeElement).toBe(row.element());
	});

	it('wraps Tab from the last modal control back to the first modal control, skipping rows', async () => {
		expect.assertions(2);
		const p = props();
		render(StoreDetailModal, { ...p, focusedProductId: 'snacks' });

		const row = page.getByTestId('store-product-row-snacks');
		await expect.poll(() => document.activeElement).toBe(row.element());

		// The recovery action row sits after the stock controls and owns the
		// last tab stop; Tab wraps from there to the first modal control.
		const manageSupply = page.getByRole('button', { name: 'Manage supply source' });
		await manageSupply.click();
		const cycleTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
		manageSupply.element().dispatchEvent(cycleTab);

		const closeButton = page.getByRole('button', { name: /close store details/i });
		expect(document.activeElement).toBe(closeButton.element());
	});

	it('keeps focus on the normal modal controls when no product is focused', async () => {
		expect.assertions(2);
		render(StoreDetailModal, props());

		await expect.element(page.getByRole('dialog', { name: /corner market/i })).toBeVisible();
		await expect
			.poll(() => document.activeElement)
			.toBe(page.getByRole('button', { name: /close store details/i }).element());
	});

	it('derives recovery context from game state and threads the supply handoffs', async () => {
		expect.assertions(4);
		const unhealthyStore: Store = {
			...store(),
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 10,
					targetStock: 50,
					sellingPrice: 5
				}
			]
		};
		const p = props();
		render(StoreDetailModal, {
			...p,
			store: unhealthyStore,
			game: { ...p.game, stores: [unhealthyStore] },
			focusedProductId: 'snacks',
			plannerProductIds: ['snacks']
		});

		const detail = page.getByTestId('store-recovery-snacks');
		await expect.element(detail).toBeVisible();
		await expect.element(detail).toHaveTextContent('Next check: closing day 7');

		await page.getByRole('button', { name: 'Manage supply source' }).click();
		expect(p.onManageSupplySource).toHaveBeenCalledWith('harbor-city');
		await page.getByRole('button', { name: 'Plan supply' }).click();
		expect(p.onPlanSupply).toHaveBeenCalledWith('snacks');
	});

	// HPA-1199 UAT #1/#6: recovery eligibility must follow the store's
	// effective inventory policy (Par base 10 → Lean 8 / Deep 13), not the
	// stored Par base. Stock 8 sits between the Lean and Par thresholds.
	it('lets the store inventory policy drive recovery eligibility', async () => {
		expect.assertions(3);
		const lowStockStore: Store = {
			...store(),
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 8 }],
					reorderThreshold: 10,
					targetStock: 50,
					sellingPrice: 5
				}
			]
		};
		const p = props();
		const par = render(StoreDetailModal, {
			...p,
			store: lowStockStore,
			game: { ...p.game, stores: [lowStockStore] },
			focusedProductId: 'snacks'
		});

		// Par: stock 8 is below the Par threshold 10 → eligible, status Needs import.
		const detail = page.getByTestId('store-recovery-snacks');
		await expect.element(detail).toHaveTextContent('below the reorder threshold');
		await expect.element(page.getByText('Needs import', { exact: true })).toBeVisible();
		par.unmount();

		// Lean: threshold 8 → the shelf is healthy and not eligible yet.
		const leanGame = { ...p.game, policy: { ...p.game.policy, inventory: 'lean' as const } };
		const lean = render(StoreDetailModal, {
			...p,
			store: lowStockStore,
			game: { ...leanGame, stores: [lowStockStore] },
			focusedProductId: 'snacks'
		});
		await expect
			.element(page.getByTestId('store-recovery-snacks'))
			.toHaveTextContent('not eligible yet');
		lean.unmount();
	});

	it('renders the neutral pressure summary when the latest report has no pressure', async () => {
		expect.assertions(2);
		const neutralReport: DailyStoreReport = {
			storeId: 'store-1',
			revenue: 0,
			costOfGoods: 0,
			grossMargin: 0,
			operatingCosts: 0,
			importSpend: 0,
			netIncome: 0,
			customersServed: 0,
			demandMissed: 0,
			staffingCoverage: 100,
			staffingShortage: { manager: 0, general: 0 },
			stockHealth: 100,
			staffMorale: 70,
			reputation: 60,
			brandReputationAdjustment: 0,
			marketPosition: 50,
			productReports: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					name: 'Snacks',
					unitsSold: 0,
					demandMissed: 0,
					revenue: 0,
					costOfGoods: 0,
					grossMargin: 0,
					endingStock: 40,
					warehouseUnits: 0,
					warehouseValue: 0,
					importedUnits: 0,
					importCost: 2,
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
			],
			inventoryLossExpense: 0,
			warnings: [],
			replenishment: null
		};
		const p = props();
		render(StoreDetailModal, { ...p, latestStoreReport: neutralReport });

		const summary = page.getByTestId('product-pressure-summary');
		await expect.element(summary).toBeVisible();
		await expect.element(summary).toHaveTextContent(/No product pressure detected/i);
	});

	it('keeps the tab row above the stock heading under a max-height deficit and scrolls the body instead', async () => {
		// Task 15 round-1 evidence: with a populated modal at 1440px the
		// grid-template-rows had 3 tracks for 4 children, so the flexible
		// track landed on the TABLIST row and collapsed to ~1px under the
		// modal's max-height deficit while the tab buttons (overflow
		// visible) painted down over the "Store #1 stock" heading. The
		// deficit must be absorbed by the scrollable panels body instead.
		const tallStore: Store = {
			...store(),
			products: (
				[
					'bottled-water',
					'soft-drinks',
					'snacks',
					'essentials',
					'household',
					'apparel',
					'home-goods',
					'devices'
				] as const
			).map((productId) => ({
				productId,
				brandId: 'common-ground' as const,
				lots: [{ receivedDay: 1, quantity: 40 }],
				reorderThreshold: 10,
				targetStock: 50,
				sellingPrice: 5
			}))
		};
		const originalViewport = { width: window.innerWidth, height: window.innerHeight };
		await page.viewport(1440, 600);
		const view = render(StoreDetailModal, {
			...props(),
			game: { ...game(), stores: [tallStore] },
			store: tallStore,
			// Populated reports: the pressure summary and the table's latest
			// column carry real content, like the overflowing capture.
			latestStoreReport: pressureReport()
		});
		try {
			const tablist = page.getByRole('tablist').element();
			const tabs = [...tablist.querySelectorAll<HTMLButtonElement>('button[role="tab"]')];
			expect(tabs.length).toBe(3);
			const tablistRect = tablist.getBoundingClientRect();
			const tabHeights = tabs.map((tab) => tab.getBoundingClientRect().height);
			const tabButtonsBottom = Math.max(...tabs.map((tab) => tab.getBoundingClientRect().bottom));
			const heading = document.getElementById(`${tallStore.id}-stock-heading`);
			expect(heading).not.toBeNull();
			const headingRect = heading!.getBoundingClientRect();
			const body = document.querySelector<HTMLElement>('.detail-panels');
			expect(body).not.toBeNull();

			// Row not collapsed: the tablist band is at least as tall as its
			// own buttons (collapsed bug measured 1px vs ~35px buttons).
			expect(tablistRect.height).toBeGreaterThanOrEqual(Math.max(...tabHeights));
			// No overlap: the heading sits BELOW the tab row, so the buttons'
			// bottom must not cross the heading's top (bug: 266 > 246).
			expect(tabButtonsBottom).toBeLessThanOrEqual(headingRect.top + 0.75);
			// The body is the scrollable element absorbing the deficit.
			expect(getComputedStyle(body!).overflowY).toBe('auto');
			expect(body!.scrollHeight).toBeGreaterThan(body!.clientHeight);
		} finally {
			await view.unmount();
			await page.viewport(originalViewport.width, originalViewport.height);
		}
	});
});
