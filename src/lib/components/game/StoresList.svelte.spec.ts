import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createNewGame } from '$lib/game/state';
import type { DailyStoreReport, GameState, StaffMember, Store } from '$lib/game/types';
import { createI18n } from '$lib/i18n';
import { RETAIL_SUPPLY_IMPORTS_ONLY_VALUE } from './retailSupplySources';
import StoresList from './StoresList.svelte';

const base = createNewGame('convenience', 20260518);

function makeStore(overrides: Partial<Store> = {}): Store {
	return { ...base.stores[0]!, id: 'store-1', ...overrides };
}

const outOfWater = makeStore({
	products: base.stores[0]!.products.map((product) =>
		product.productId === 'bottled-water' ? { ...product, lots: [] } : product
	)
});

function crew(storeId: string): StaffMember[] {
	return (['manager', 'general', 'general'] as const).map((role, index) => ({
		id: `${storeId}-${index}`,
		name: `Person ${index}`,
		role,
		monthlySalary: 2_800,
		skill: 60,
		morale: 70,
		assignedStoreId: storeId,
		hiredOnDay: 1,
		level: 1,
		xp: 0
	}));
}

/** A second shop city with one store, on top of the given stores. */
function twoCityGame(): GameState {
	const second = { ...base.cities[0]!, id: 'campus-junction', name: 'Campus Junction' };
	return {
		...base,
		cities: [...base.cities, second],
		world: {
			...base.world,
			openedCityIds: [...base.world.openedCityIds, 'campus-junction']
		},
		retailSupplyAssignments: [
			...base.retailSupplyAssignments,
			{ retailCityId: 'campus-junction', supplyCityId: 'industry-city' }
		],
		stores: [makeStore(), makeStore({ id: 'store-2', cityId: 'campus-junction' })]
	} as GameState;
}

function renderList(game: GameState, extra: Record<string, unknown> = {}) {
	const props = {
		i18n: createI18n('en'),
		game,
		latestReports: [] as DailyStoreReport[],
		onOpenStore: vi.fn(),
		onBuildStore: vi.fn(),
		onSetSupplySource: vi.fn(),
		onSetRule: vi.fn(),
		...extra
	};
	return { props, ...render(StoresList, props) };
}

const supplySelect = (cityName: string) =>
	page.getByLabelText(`Local supply source for ${cityName}`);

describe('StoresList', () => {
	it('marks a store whose produce spoils before the next refill', async () => {
		expect.assertions(1);
		const grocery = createNewGame('grocery', 2).stores[0]!;
		const products = grocery.products
			.filter((product) => product.productId === 'produce')
			.map((product) => ({
				...product,
				reorderThreshold: 30,
				lots: [{ receivedDay: 1, quantity: 76 }]
			}));
		renderList({ ...base, day: 9, stores: [{ ...grocery, id: 'store-1', products }] });

		await expect
			.element(page.getByTestId('store-row-store-1').getByRole('button', { name: /At risk/ }))
			.toBeVisible();
	});

	it('shows a row per store with its figures and opens it', async () => {
		expect.assertions(4);
		const { props } = renderList(
			{ ...base, stores: [makeStore(), makeStore({ id: 'store-2' })] },
			{ latestReports: [{ storeId: 'store-2', revenue: 90, netIncome: -11 }] }
		);

		await expect.element(page.getByTestId('store-row-store-1')).toHaveTextContent('—');
		const row = page.getByTestId('store-row-store-2');
		await expect.element(row).toHaveTextContent('$90');
		await expect.element(row).toHaveTextContent('-$11');
		await row.getByRole('button').first().click();
		expect(props.onOpenStore).toHaveBeenCalledWith('store-2', null);
	});

	it('shows the missing product and opens its shelf', async () => {
		expect.assertions(1);
		const { props } = renderList({ ...base, stores: [outOfWater] });

		await page.getByRole('button', { name: /Bottled Water.*Out of stock/i }).click();

		expect(props.onOpenStore).toHaveBeenCalledWith('store-1', 'bottled-water');
	});

	it('shows missing staff, or that nothing is missing', async () => {
		expect.assertions(2);
		renderList({
			...base,
			stores: [makeStore(), makeStore({ id: 'store-2' })],
			staff: crew('store-2')
		});

		await expect
			.element(page.getByTestId('store-row-store-1').getByRole('img', { name: /staff/i }))
			.toBeVisible();
		await expect
			.element(page.getByTestId('store-row-store-2').getByRole('img', { name: /nothing/i }))
			.toBeVisible();
	});

	it('opens the build tray from the last row', async () => {
		expect.assertions(1);
		const { props } = renderList(base);

		await page.getByRole('button', { name: 'Open a new store' }).click();

		expect(props.onBuildStore).toHaveBeenCalledTimes(1);
	});

	it('sets company rules', async () => {
		expect.assertions(2);
		const { props } = renderList(base);

		await page
			.getByRole('group', { name: 'Company rules' })
			.getByRole('button', { name: /^Pricing:/ })
			.click();

		expect(props.onSetRule).toHaveBeenCalledWith(null, 'pricing', 'premium');
		await expect
			.element(page.getByRole('heading', { name: 'Harbor City' }))
			.not.toBeInTheDocument();
	});

	it('groups stores, supply and rules by city once there are two', async () => {
		expect.assertions(4);
		const { props } = renderList(twoCityGame());

		const campus = page.getByRole('region', { name: 'Campus Junction' });
		await expect.element(campus.getByTestId('store-row-store-2')).toBeVisible();
		await expect.element(campus.getByTestId('store-row-store-1')).not.toBeInTheDocument();
		await expect.element(supplySelect('Campus Junction')).toBeVisible();
		await campus.getByRole('button', { name: /^Pricing:/ }).click();
		expect(props.onSetRule).toHaveBeenCalledWith(
			{ kind: 'city', cityId: 'campus-junction' },
			'pricing',
			'premium'
		);
	});

	it('locks what a challenge does not allow', async () => {
		expect.assertions(3);
		renderList(base, {
			canBuildStore: false,
			canSetSupplySource: false,
			canUpdateCompanyRules: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByRole('button', { name: 'Open a new store' })).toBeDisabled();
		await expect.element(supplySelect('Harbor City')).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /^Pricing:/ })).toBeDisabled();
	});
});

describe('StoresList supply city', () => {
	it('sends a changed source once and ignores the current one', async () => {
		expect.assertions(4);
		const { props } = renderList(base);
		const select = supplySelect('Harbor City');
		await expect.element(select).toHaveValue('industry-city');

		await select.selectOptions('industry-city');
		expect(props.onSetSupplySource).not.toHaveBeenCalled();
		await select.selectOptions(RETAIL_SUPPLY_IMPORTS_ONLY_VALUE);
		expect(props.onSetSupplySource).toHaveBeenCalledTimes(1);
		expect(props.onSetSupplySource).toHaveBeenCalledWith('harbor-city', null);
	});

	it('keeps the stored source until the change is committed', async () => {
		expect.assertions(2);
		const { props, rerender } = renderList(base);
		const select = supplySelect('Harbor City');

		await select.selectOptions(RETAIL_SUPPLY_IMPORTS_ONLY_VALUE);
		await expect.element(select).toHaveValue('industry-city');
		await rerender({
			...props,
			game: {
				...base,
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }]
			}
		});
		await expect.element(select).toHaveValue(RETAIL_SUPPLY_IMPORTS_ONLY_VALUE);
	});

	it('focuses the source a supply handoff points at', async () => {
		expect.assertions(1);
		renderList(base, { focusedSupplyCityId: 'harbor-city' });

		await expect.element(supplySelect('Harbor City')).toHaveFocus();
	});

	it('answers a supply handoff once, so a new day leaves the focus alone', async () => {
		expect.assertions(3);
		const onSupplyFocused = vi.fn();
		const { props, rerender } = renderList(base, {
			focusedSupplyCityId: 'harbor-city',
			onSupplyFocused
		});
		await expect.element(supplySelect('Harbor City')).toHaveFocus();
		expect(onSupplyFocused).toHaveBeenCalledTimes(1);

		// The owner drops the request; the player moves on and the day changes.
		await rerender({ ...props, focusedSupplyCityId: null });
		const row = page.getByTestId('stores-list').getByRole('button').first();
		(row.element() as HTMLElement).focus();
		await rerender({ ...props, focusedSupplyCityId: null, game: { ...base, day: base.day + 1 } });
		await new Promise((resolve) => setTimeout(resolve, 0));
		await expect.element(row).toHaveFocus();
	});

	it('focuses nothing for a city that is not open', async () => {
		expect.assertions(1);
		renderList(base, { focusedSupplyCityId: 'campus-junction' });
		await new Promise((resolve) => setTimeout(resolve, 0));

		await expect.element(supplySelect('Harbor City')).not.toHaveFocus();
	});
});
