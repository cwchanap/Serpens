import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { getSupportedBrands } from '$lib/game/brands';
import type { GameRouteCommitResult } from '$lib/game/commandResult';
import { getProductDefinition } from '$lib/game/products';
import { createNewGame } from '$lib/game/state';
import type {
	DailyProductReport,
	DailyReport,
	DailyStoreReport,
	GameState,
	ProductId,
	StoreProduct
} from '$lib/game/types';
import { createI18n } from '$lib/i18n';
import ProductShelf from './ProductShelf.svelte';

const WATER: ProductId = 'bottled-water';

function shelfProduct(
	productId: ProductId = WATER,
	quantity = 10,
	overrides: Partial<StoreProduct> = {}
): StoreProduct {
	return {
		productId,
		brandId: 'common-ground',
		lots: quantity > 0 ? [{ receivedDay: 1, quantity }] : [],
		reorderThreshold: 4,
		targetStock: 16,
		sellingPrice: 5,
		...overrides
	};
}

function gameWith(product: StoreProduct, overrides: Partial<GameState> = {}): GameState {
	const base = createNewGame('convenience', 292_601);
	return { ...base, stores: [{ ...base.stores[0]!, products: [product] }], ...overrides };
}

/** Seven closed days that sold the given units each, seen from day 3 of the cycle. */
function salesHistory(productId: ProductId, units: number[]): DailyReport[] {
	return units.map((unitsSold, index) => ({
		day: index + 1,
		storeReports: [
			{
				storeId: 'store-1',
				productReports: [{ productId, unitsSold, stockoutLostDemand: 0 }],
				replenishment: null
			}
		]
	})) as unknown as DailyReport[];
}

function storeReport(
	productId: ProductId,
	overrides: Partial<DailyProductReport> = {}
): DailyStoreReport {
	const definition = getProductDefinition(productId);
	return {
		storeId: 'store-1',
		productReports: [
			{
				productId,
				brandId: 'common-ground',
				name: definition.name,
				unitsSold: 12,
				demandMissed: 2,
				revenue: 60,
				costOfGoods: 36,
				grossMargin: 24,
				endingStock: 10,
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
				averageAgeDays: null,
				oldestSellableAgeDays: null,
				trendMultiplier: 1,
				obsolescenceMultiplier: 1,
				baseSellingPrice: 5,
				effectiveSellingPrice: 5,
				markdownAmount: 0,
				...overrides
			}
		]
	} as unknown as DailyStoreReport;
}

function shelfProps(game: GameState, extra: Record<string, unknown> = {}) {
	const store = game.stores[0]!;
	return {
		i18n: createI18n('en'),
		game,
		store,
		product: store.products[0]!,
		latestReport: null,
		onClose: vi.fn(),
		onUpdate: vi.fn(async () => ({ status: 'committed' }) as GameRouteCommitResult),
		onUpdateBrand: vi.fn(),
		onManageSupplySource: vi.fn(),
		onPlanSupply: vi.fn(),
		...extra
	};
}

function renderShelf(game: GameState, extra: Record<string, unknown> = {}) {
	const props = shelfProps(game, extra);
	return { props, ...render(ProductShelf, props) };
}

const field = (name: string) => page.getByRole('spinbutton', { name });

/** Types a value and leaves the field, the way a player commits an edit. */
async function type(name: string, value: string): Promise<void> {
	await field(name).fill(value);
	await userEvent.tab();
}

describe('ProductShelf', () => {
	it('shows the product, its price, stock and levels', async () => {
		expect.assertions(6);
		renderShelf(gameWith(shelfProduct()));

		await expect.element(page.getByRole('heading', { name: 'Bottled Water' })).toBeVisible();
		await expect.element(field('Selling price for Bottled Water')).toHaveValue(5);
		await expect.element(field('Reorder threshold for Bottled Water')).toHaveValue(4);
		await expect.element(field('Target stock for Bottled Water')).toHaveValue(16);
		await expect.element(page.getByTestId('shelf-stock')).toHaveTextContent('10');
		await expect
			.element(page.getByRole('combobox', { name: 'Brand for Bottled Water' }))
			.toHaveValue('common-ground');
	});

	it('takes focus when it opens', async () => {
		expect.assertions(1);
		renderShelf(gameWith(shelfProduct()));

		await expect.element(page.getByTestId('product-shelf')).toHaveFocus();
	});

	it('shows the empty days and the delivery day in the coming week', async () => {
		expect.assertions(3);
		// 10 a day with 15 on the shelf: enough today, used up tomorrow, then empty
		// until the check on day 7 refills it.
		const game = gameWith(shelfProduct(WATER, 15, { reorderThreshold: 20, targetStock: 60 }), {
			day: 3,
			reports: salesHistory(WATER, [10, 10])
		});
		renderShelf(game);

		const days = page.getByRole('list', { name: /next seven days/i }).getByRole('listitem');
		await expect.element(days.first()).toBeVisible();
		expect(days.elements().map((day) => day.getAttribute('data-shelf-state'))).toEqual([
			'stocked',
			'last',
			'empty',
			'empty',
			'empty',
			'stocked',
			'stocked'
		]);
		expect(days.elements().findIndex((day) => day.hasAttribute('data-delivery'))).toBe(4);
	});

	it('raises and lowers the price and the levels with one tap', async () => {
		expect.assertions(4);
		const { props } = renderShelf(gameWith(shelfProduct()));

		await page.getByRole('button', { name: 'Raise: Selling price for Bottled Water' }).click();
		expect(props.onUpdate).toHaveBeenLastCalledWith('store-1', WATER, { sellingPrice: 6 });
		await page.getByRole('button', { name: 'Raise: Target stock for Bottled Water' }).click();
		expect(props.onUpdate).toHaveBeenLastCalledWith('store-1', WATER, { targetStock: 17 });
		await page.getByRole('button', { name: 'Lower: Reorder threshold for Bottled Water' }).click();
		expect(props.onUpdate).toHaveBeenLastCalledWith('store-1', WATER, { reorderThreshold: 3 });
		expect(props.onUpdate).toHaveBeenCalledTimes(3);
	});

	it('never lowers the target under the reorder level', async () => {
		expect.assertions(2);
		const { props } = renderShelf(
			gameWith(shelfProduct(WATER, 10, { reorderThreshold: 95, targetStock: 100 }))
		);

		await page.getByRole('button', { name: 'Lower: Target stock for Bottled Water' }).click();
		expect(props.onUpdate).toHaveBeenLastCalledWith('store-1', WATER, { targetStock: 95 });
		await props.onUpdate.mock.results[0]!.value;
		expect(props.onUpdate).toHaveBeenCalledTimes(1);
	});

	it.each([
		['Selling price for Bottled Water', '7', { sellingPrice: 7 }],
		['Target stock for Bottled Water', '120', { targetStock: 120 }],
		['Reorder threshold for Bottled Water', '8', { reorderThreshold: 8 }]
	])('sends one typed update for %s', async (name, value, patch) => {
		expect.assertions(2);
		const { props } = renderShelf(gameWith(shelfProduct()));

		await type(name, value);

		expect(props.onUpdate).toHaveBeenCalledTimes(1);
		expect(props.onUpdate).toHaveBeenCalledWith('store-1', WATER, patch);
	});

	it('keeps the focus on the minus button at the lowest price', async () => {
		expect.assertions(3);
		const props = shelfProps(gameWith(shelfProduct(WATER, 10, { sellingPrice: 2 })));
		const view = render(ProductShelf, props);
		const lower = page.getByRole('button', { name: 'Lower: Selling price for Bottled Water' });

		await lower.click();
		await view.rerender({ product: { ...props.product, sellingPrice: 1 } });
		await expect.element(lower).toHaveAttribute('aria-disabled', 'true');
		await expect.element(lower).toHaveFocus();

		(lower.element() as HTMLButtonElement).click();
		expect(props.onUpdate).toHaveBeenCalledTimes(1);
	});

	it('accepts the stored levels in its number fields', async () => {
		expect.assertions(3);
		renderShelf(gameWith(shelfProduct(WATER, 10, { reorderThreshold: 12.5 })));
		const input = (name: string) => field(name).element() as HTMLInputElement;

		expect(input('Reorder threshold for Bottled Water').validity.valid).toBe(true);
		expect(input('Target stock for Bottled Water').validity.valid).toBe(true);
		// The same floor as the minus button.
		expect(input('Target stock for Bottled Water').min).toBe('13');
	});

	it.each([
		['an overstocked shelf', { reorderThreshold: 5, targetStock: 10 }],
		['a zero target', { reorderThreshold: 0, targetStock: 0 }]
	])('keeps the level labels apart and on the bar with %s', async (_, levels) => {
		expect.assertions(2);
		renderShelf(gameWith(shelfProduct(WATER, 100, levels)));
		const box = (id: string) => page.getByTestId(id).element().getBoundingClientRect();
		const bar = page.getByTestId('effective-reorder').element().parentElement!;

		expect(box('effective-reorder').right).toBeLessThan(box('effective-target').left);
		expect(box('effective-reorder').left).toBeGreaterThanOrEqual(bar.getBoundingClientRect().left);
	});

	it('shows the demand of a slow product instead of zero', async () => {
		expect.assertions(1);
		renderShelf(
			gameWith(shelfProduct(), { day: 10, reports: salesHistory(WATER, [0, 0, 1, 0, 0, 1, 0]) })
		);

		await expect.element(page.getByText('0.3 / day')).toBeVisible();
	});

	it('ignores an empty number and shows the stored one again', async () => {
		expect.assertions(2);
		const product = shelfProduct();
		const { props } = renderShelf(gameWith(product));

		await type('Selling price for Bottled Water', '');

		expect(props.onUpdate).not.toHaveBeenCalled();
		await expect
			.element(field('Selling price for Bottled Water'))
			.toHaveValue(product.sellingPrice);
	});

	it('offers only compatible brands and sends the picked one', async () => {
		expect.assertions(3);
		const { props } = renderShelf(gameWith(shelfProduct('snacks')));
		const brand = page.getByRole('combobox', { name: 'Brand for Snacks' });

		expect(
			Array.from(brand.element().querySelectorAll('option')).map((option) => option.value)
		).toEqual(getSupportedBrands('snacks').map((item) => item.id));
		await brand.selectOptions('budget-bay');

		expect(props.onUpdateBrand).toHaveBeenCalledWith('store-1', 'snacks', 'budget-bay');
		expect(props.onUpdate).not.toHaveBeenCalled();
	});

	it('locks each setting on its own and says why', async () => {
		expect.assertions(5);
		renderShelf(gameWith(shelfProduct()), {
			canUpdateInventoryTargets: false,
			canUpdateBrand: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(field('Selling price for Bottled Water')).toBeEnabled();
		await expect.element(field('Reorder threshold for Bottled Water')).toBeDisabled();
		await expect
			.element(page.getByRole('button', { name: 'Raise: Target stock for Bottled Water' }))
			.toBeDisabled();
		await expect
			.element(page.getByRole('combobox', { name: 'Brand for Bottled Water' }))
			.toBeDisabled();
		await expect.element(page.getByText('Unavailable in this challenge.')).toBeVisible();
	});

	it('hands over to the supply source and to supply planning', async () => {
		expect.assertions(2);
		const { props } = renderShelf(gameWith(shelfProduct()));

		await page.getByRole('button', { name: 'Manage supply source' }).click();
		await page.getByRole('button', { name: 'Plan supply' }).click();

		expect(props.onManageSupplySource).toHaveBeenCalledWith('harbor-city');
		expect(props.onPlanSupply).toHaveBeenCalledWith(WATER);
	});

	it('shows imports for a product that no warehouse can supply', async () => {
		expect.assertions(5);
		const boutique = createNewGame('boutique', 292_507);
		const { props } = renderShelf(
			gameWith(shelfProduct('apparel', 0), {
				stores: [{ ...boutique.stores[0]!, products: [shelfProduct('apparel', 0)] }]
			})
		);

		const source = page.getByRole('button', { name: 'Manage supply source' });
		await expect.element(source).toHaveAccessibleName(/Always imported/);
		await expect.element(source).toHaveTextContent('—');
		await expect.element(source).not.toHaveClass('on');
		await expect
			.element(page.getByTestId('product-shelf'))
			.toHaveTextContent('No warehouse can supply this product');
		await source.click();
		expect(props.onManageSupplySource).toHaveBeenCalledWith('harbor-city');
	});

	it.each([
		['discount', 34, '-$2', true],
		['discount', 36, '-$0.32', true],
		['standard', 34, '+$2', false],
		['standard', 32, '$0', false]
	] as const)('shows what a unit earns under the %s rule at $%i', async (...row) => {
		expect.assertions(3);
		const [pricing, sellingPrice, amount, loss] = row;
		const base = createNewGame('electronics', 292_507);
		const games = base.stores[0]!.products.find((product) => product.productId === 'games')!;
		renderShelf(gameWith({ ...games, sellingPrice }, { policy: { ...base.policy, pricing } }));

		const margin = page.getByTestId('unit-margin');
		await expect.element(margin).toHaveTextContent(amount);
		expect(margin.element().classList.contains('loss')).toBe(loss);
		expect(margin.element().getAttribute('title')).toContain(amount);
	});

	it('shows the days left beside the stock', async () => {
		expect.assertions(2);
		const reports = salesHistory(WATER, [10, 10]);
		const { rerender } = renderShelf(gameWith(shelfProduct(WATER, 35), { day: 3, reports }));
		await expect.element(page.getByTestId('days-left')).toHaveTextContent('3 days');

		await rerender(shelfProps(gameWith(shelfProduct(WATER, 35))));
		await expect.element(page.getByTestId('days-left')).not.toBeInTheDocument();
	});

	it('does not claim future stock before the first sales', async () => {
		expect.assertions(1);
		renderShelf(gameWith(shelfProduct()));

		await expect
			.element(page.getByRole('listitem', { name: 'Day 2: not known yet' }))
			.toHaveTextContent('?');
	});

	it('says that stock spoils before it can be sold', async () => {
		expect.assertions(4);
		renderShelf(
			gameWith(shelfProduct('produce', 72), {
				day: 11,
				reports: salesHistory('produce', [5, 5])
			})
		);

		// The units are still on the shelf, but they are no healthy stock.
		await expect.element(page.getByTestId('shelf-stock')).toHaveTextContent('72');
		await expect.element(page.getByTestId('stock-status')).toHaveTextContent('At risk');
		await expect
			.element(page.getByTestId('product-pressure'))
			.toHaveTextContent('All of it spoils before today’s sales');

		await expect
			.element(page.getByRole('listitem', { name: 'Day 11: stock spoils before sales' }))
			.toBeVisible();
	});

	it('warns days before the stock spoils without claiming a sales shortage', async () => {
		expect.assertions(4);
		const game = gameWith(shelfProduct('produce', 72), {
			day: 9,
			reports: salesHistory('produce', [2, 2])
		});
		// Only a grocery store restocks produce and shows the refill details.
		renderShelf({
			...game,
			stores: game.stores.map((store) => ({ ...store, archetypeId: 'grocery' as const }))
		});

		await expect.element(page.getByTestId('stock-status')).toHaveTextContent('At risk');
		await expect
			.element(page.getByRole('listitem', { name: 'Day 11: stock spoils before sales' }))
			.toBeVisible();
		await expect.element(page.getByTestId('recovery-eligibility')).toBeInTheDocument();
		await expect.element(page.getByTestId('recovery-cycle')).not.toBeInTheDocument();
	});

	it('disables supply planning where the planner cannot help', async () => {
		expect.assertions(2);
		renderShelf(gameWith(shelfProduct()), { canPlanSupply: false });

		await expect.element(page.getByRole('button', { name: 'Plan supply' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Manage supply source' })).toBeEnabled();
	});

	it.each([
		[1280, 'Close product'],
		[390, 'Back']
	])('closes from its own button at %ipx', async (width, name) => {
		expect.assertions(1);
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		try {
			await page.viewport(width, 844);
			const { props } = renderShelf(gameWith(shelfProduct()));

			await page.getByRole('button', { name }).click();

			expect(props.onClose).toHaveBeenCalledTimes(1);
		} finally {
			await page.viewport(viewport.width, viewport.height);
		}
	});
});

describe('ProductShelf save note', () => {
	const REORDER = 'Reorder threshold for Bottled Water';

	it('quotes the stored levels and the next check, and leaves the stock alone', async () => {
		expect.assertions(4);
		let resolveUpdate: (result: GameRouteCommitResult) => void = () => {};
		const onUpdate = vi.fn(
			() =>
				new Promise<GameRouteCommitResult>((resolve) => {
					resolveUpdate = resolve;
				})
		);
		const { props, rerender } = renderShelf(gameWith(shelfProduct(WATER, 0)), { onUpdate });

		await type(REORDER, '8');
		expect(onUpdate).toHaveBeenCalledTimes(1);

		// The route committed and normalized the stored state before resolving.
		const updated = gameWith(shelfProduct(WATER, 0, { reorderThreshold: 8 }));
		await rerender({
			...props,
			game: updated,
			store: updated.stores[0]!,
			product: updated.stores[0]!.products[0]!
		});
		resolveUpdate({ status: 'committed' });

		const status = page.getByTestId('inventory-status');
		await expect.element(status).toHaveTextContent('Saved: reorder 8, target 16');
		await expect.element(status).toHaveTextContent('Next check: closing day 7 after sales');
		await expect.element(page.getByTestId('shelf-stock')).toHaveTextContent('0');
	});

	it('quotes a fractional reorder level without rounding it', async () => {
		expect.assertions(1);
		renderShelf(gameWith(shelfProduct(WATER, 0, { reorderThreshold: 12.5 })));

		await type(REORDER, '13');

		await expect
			.element(page.getByTestId('inventory-status'))
			.toHaveTextContent('Saved: reorder 12.5');
	});

	it.each([
		['unchanged', { status: 'unchanged' }],
		['sandbox-committed without change', { status: 'sandbox-committed', changed: false }]
	] as const)('is neutral for a result that is %s', async (_label, result) => {
		expect.assertions(2);
		renderShelf(gameWith(shelfProduct(WATER, 0)), {
			onUpdate: vi.fn(async () => result as GameRouteCommitResult)
		});

		await type(REORDER, '8');

		await expect
			.element(page.getByTestId('inventory-status'))
			.toHaveTextContent('No settings changed: reorder 4, target 16');
		await expect.element(field(REORDER)).toHaveValue(4);
	});

	it.each([
		['failed', { status: 'failed' }],
		['busy', { status: 'busy' }],
		['rejected', { status: 'rejected' }],
		['unavailable', { status: 'unavailable' }],
		['null', null]
	] as const)('never claims success for a %s result', async (_label, result) => {
		expect.assertions(3);
		renderShelf(gameWith(shelfProduct(WATER, 0)), {
			onUpdate: vi.fn(async () => result as GameRouteCommitResult | null)
		});

		await type(REORDER, '8');

		const status = page.getByTestId('inventory-status');
		await expect.element(status).toHaveTextContent('Inventory settings were not saved.');
		await expect.element(status).not.toHaveTextContent('Saved:');
		await expect.element(field(REORDER)).toHaveValue(4);
	});

	it('stays silent when another product took the place before the save settled', async () => {
		expect.assertions(2);
		let resolveUpdate: (result: GameRouteCommitResult) => void = () => {};
		const onUpdate = vi.fn(
			() =>
				new Promise<GameRouteCommitResult>((resolve) => {
					resolveUpdate = resolve;
				})
		);
		const { props, rerender } = renderShelf(gameWith(shelfProduct(WATER, 0)), { onUpdate });
		await type(REORDER, '8');

		const other = gameWith(shelfProduct('snacks'));
		await rerender({
			...props,
			game: other,
			store: other.stores[0]!,
			product: other.stores[0]!.products[0]!
		});
		resolveUpdate({ status: 'committed' });
		await new Promise((resolve) => setTimeout(resolve, 0));

		await expect.element(page.getByRole('heading', { name: 'Snacks' })).toBeVisible();
		await expect.element(page.getByTestId('inventory-status')).not.toBeInTheDocument();
	});
});

describe('ProductShelf details', () => {
	it.each([
		['stockout', { stockoutLostDemand: 4 }, 'Last-day stockout loss: 4 units'],
		['waste', { wasteUnits: 2 }, 'Waste: 2 units'],
		['shrink', { shrinkUnits: 3 }, 'Shrink: 3 units'],
		['markdown', { markdownAmount: 5 }, 'Markdown: $5'],
		['obsolescence', { obsolescenceMultiplier: 0.8 }, 'Obsolescence: 80% demand'],
		['freshness', { averageAgeDays: 4 }, 'Freshness: 60%']
	] as const)('names %s pressure from the latest report', async (kind, overrides, text) => {
		expect.assertions(2);
		renderShelf(gameWith(shelfProduct('produce')), {
			latestReport: storeReport('produce', overrides)
		});

		const pressure = page.getByTestId('product-pressure');
		await expect.element(pressure).toHaveAttribute('data-pressure-kind', kind);
		await expect.element(pressure).toHaveTextContent(text);
	});

	it.each([
		['live-stockout', 0, 'Out of stock now'],
		['live-reorder', 2, 'Needs import now']
	] as const)('names %s pressure without a report', async (kind, stock, text) => {
		expect.assertions(3);
		renderShelf(gameWith(shelfProduct(WATER, stock)));

		const pressure = page.getByTestId('product-pressure');
		await expect.element(pressure).toHaveAttribute('data-pressure-kind', kind);
		await expect.element(pressure).toHaveTextContent(text);
		await expect.element(page.getByTestId('report-evidence')).not.toBeInTheDocument();
	});

	it('keeps the report figures of a product without pressure', async () => {
		expect.assertions(4);
		renderShelf(gameWith(shelfProduct()), { latestReport: storeReport(WATER) });

		await expect
			.element(page.getByTestId('product-pressure'))
			.toHaveAttribute('data-pressure-kind', 'neutral');
		await expect.element(page.getByTestId('stock-status')).toHaveTextContent('Healthy');
		await expect.element(page.getByTestId('latest-report')).toHaveTextContent('12 sold / 2 missed');
		await expect.element(page.getByTestId('report-evidence')).toHaveTextContent('$24');
	});

	it('explains a product at risk before the next check', async () => {
		expect.assertions(2);
		renderShelf(
			gameWith(shelfProduct('snacks', 20), {
				reports: salesHistory('snacks', [10, 10, 10, 10, 10, 10, 10])
			})
		);

		await expect
			.element(page.getByTestId('product-pressure'))
			.toHaveTextContent('At risk before refill');
		await expect
			.element(page.getByTestId('recovery-cycle'))
			.toHaveTextContent(
				'about 70 units of sales over a full seven-day cycle — about 70 units across the 7-sales-day window up to the next check on day 7'
			);
	});

	it('prorates the need to the sales days left', async () => {
		expect.assertions(1);
		renderShelf(
			gameWith(shelfProduct('snacks', 10), {
				day: 7,
				reports: salesHistory('snacks', [10, 10, 10, 10, 10, 10, 11])
			})
		);

		await expect
			.element(page.getByTestId('recovery-cycle'))
			.toHaveTextContent(
				'about 71 units of sales over a full seven-day cycle — about 11 units across the 1-sales-day window up to the next check on day 7'
			);
	});

	it('says that coverage is unverified without sales history', async () => {
		expect.assertions(1);
		renderShelf(gameWith(shelfProduct('snacks', 20)));

		await expect
			.element(page.getByTestId('recovery-coverage'))
			.toHaveTextContent('coverage unverified');
	});

	it('shows the supply city, the next check and why it qualifies', async () => {
		expect.assertions(4);
		renderShelf(gameWith(shelfProduct(WATER, 0)));

		const shelf = page.getByTestId('product-shelf');
		await expect.element(shelf).toHaveTextContent('Supply city: Industry City');
		await expect.element(shelf).toHaveTextContent('Next check: closing day 7');
		await expect.element(shelf).toHaveTextContent('not a guaranteed delivery');
		await expect
			.element(page.getByTestId('recovery-eligibility'))
			.toHaveTextContent('below the reorder threshold');
	});

	it.each([
		['no assigned city', [], 'No supply city is assigned'],
		[
			'an unavailable city',
			[{ retailCityId: 'harbor-city', supplyCityId: 'breadbasket-basin' }],
			'Assigned supply city Breadbasket Basin is unavailable'
		]
	] as const)('says that imports cover shortages with %s', async (_label, assignments, text) => {
		expect.assertions(1);
		renderShelf(
			gameWith(shelfProduct(WATER, 0), {
				retailSupplyAssignments: [...assignments] as GameState['retailSupplyAssignments']
			})
		);

		await expect.element(page.getByTestId('product-shelf')).toHaveTextContent(text);
	});

	it('warns outside the details when a zero reorder level blocks refills', async () => {
		expect.assertions(1);
		renderShelf(gameWith(shelfProduct(WATER, 0, { reorderThreshold: 0 })));

		await expect.element(page.getByTestId('zero-threshold')).toBeVisible();
	});

	it.each([
		[3, 0, 'restocked from city inventory'],
		[4, 2, 'restocked from city inventory and imports'],
		[0, 5, 'restocked by imports']
	])('labels a past refill of %i stored and %i imported units', async (stored, imported, text) => {
		expect.assertions(3);
		const receipt = {
			day: 3,
			storeReports: [
				{
					storeId: 'store-1',
					productReports: [{ productId: WATER, warehouseUnits: stored, importedUnits: imported }],
					replenishment: {
						retailCityId: 'harbor-city',
						configuredSupplyCityId: 'industry-city',
						resolvedSupplyCityId: 'industry-city'
					}
				}
			]
		} as unknown as DailyReport;
		renderShelf(gameWith(shelfProduct(WATER, 0), { reports: [receipt] }));

		const evidence = page.getByTestId('receipt-evidence');
		await expect.element(evidence).toHaveTextContent('day 3');
		await expect.element(evidence).toHaveTextContent(text);
		await expect.element(evidence).toHaveTextContent('past record');
	});
});

// The pins and the status follow the store's stock rule (base 40/100:
// Lean 30/75, Deep 50/125), the same levels the alerts and refills use.
describe('ProductShelf stock rule levels', () => {
	function renderWithRule(inventory: GameState['policy']['inventory']): void {
		const game = gameWith(shelfProduct('snacks', 35, { reorderThreshold: 40, targetStock: 100 }));
		renderShelf({ ...game, policy: { ...game.policy, inventory } });
	}

	it.each([
		['lean', '30', '75', 'Healthy'],
		['balanced', '40', '100', 'Needs import'],
		['generous', '50', '125', 'Needs import']
	] as const)('shows the %s levels', async (rule, reorder, target, status) => {
		expect.assertions(3);
		renderWithRule(rule);

		await expect.element(page.getByTestId('effective-reorder')).toHaveTextContent(reorder);
		await expect.element(page.getByTestId('effective-target')).toHaveTextContent(target);
		await expect.element(page.getByTestId('stock-status')).toHaveTextContent(status);
	});

	it('explains the difference from the set levels only when a rule moves them', async () => {
		expect.assertions(1);
		renderWithRule('lean');

		await expect.element(page.getByTestId('product-shelf')).toHaveTextContent('40 → 30 (Lean)');
	});
});
