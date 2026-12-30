import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { DISTRICT_GROUND_ART, getStoreArt } from '$lib/assets/gameArt';
import type { GameRouteCommitResult } from '$lib/game/commandResult';
import { createNewGame } from '$lib/game/state';
import type {
	DailyReport,
	DailyStoreReport,
	GameState,
	NeighborhoodId,
	StaffMember,
	Store
} from '$lib/game/types';
import { createI18n } from '$lib/i18n';
import StoreDrawer from './StoreDrawer.svelte';

const base = createNewGame('convenience', 20260518);

function makeStore(overrides: Partial<Store> = {}): Store {
	return { ...base.stores[0]!, id: 'store-1', ...overrides };
}

function gameWith(stores: Store[], overrides: Partial<GameState> = {}): GameState {
	return { ...base, cash: 100_000, stores, ...overrides };
}

function person(id: string, role: StaffMember['role'], storeId = 'store-1'): StaffMember {
	return {
		id,
		name: `Person ${id}`,
		role,
		monthlySalary: 2_800,
		skill: 60,
		morale: 70,
		assignedStoreId: storeId,
		hiredOnDay: 1,
		level: 1,
		xp: 0
	};
}

const report = {
	storeId: 'store-1',
	revenue: 84,
	grossMargin: 48,
	importSpend: 5,
	netIncome: -36,
	productReports: [],
	warnings: []
} as unknown as DailyStoreReport;

function drawerProps(game: GameState, extra: Record<string, unknown> = {}) {
	return {
		i18n: createI18n('en'),
		game,
		store: game.stores[0]!,
		latestReport: null,
		openProductId: null,
		onOpenProduct: vi.fn(),
		onSelectStore: vi.fn(),
		onManageStaff: vi.fn(),
		onUpgradeStore: vi.fn(async () => ({ status: 'committed' }) as GameRouteCommitResult),
		onSetRule: vi.fn(),
		...extra
	};
}

function renderDrawer(game: GameState, extra: Record<string, unknown> = {}) {
	const props = drawerProps(game, extra);
	return { props, ...render(StoreDrawer, props) };
}

const figure = (key: string) =>
	document.querySelector(`[data-figure="${key}"] dd`)?.textContent?.trim();

/** A command that stays open until the test settles it. */
function pendingCommand() {
	const settlers: ((result: GameRouteCommitResult | null) => void)[] = [];
	const command = vi.fn(
		() => new Promise<GameRouteCommitResult | null>((resolve) => settlers.push(resolve))
	);
	return { command, settle: (result: GameRouteCommitResult | null) => settlers.shift()!(result) };
}

describe('StoreDrawer', () => {
	it('shows the storefront, the level and the four figures', async () => {
		expect.assertions(4);
		renderDrawer(gameWith([makeStore({ level: 2, reputation: 63, staffMorale: 78 })]), {
			latestReport: report
		});

		await expect
			.element(page.getByTestId('store-art-convenience'))
			.toHaveAttribute('src', getStoreArt('convenience').path);
		await expect.element(page.getByRole('img', { name: 'Level 2 / 10' })).toBeVisible();
		expect(['revenue', 'profit', 'reputation', 'morale'].map(figure)).toEqual([
			'$84',
			'-$36',
			'63',
			'78'
		]);
		await expect.element(page.getByText('Revenue/day')).toBeInTheDocument();
	});

	it.each<NeighborhoodId>([
		'downtown',
		'campus',
		'residential',
		'mall',
		'transit',
		'industrial',
		'suburb',
		'parkEdge'
	])('uses the %s district ground as the hero background', (neighborhoodId) => {
		expect.assertions(1);
		const store = makeStore({
			location: { ...base.stores[0]!.location, neighborhoodId }
		});
		renderDrawer(gameWith([store]));

		const hero = document.querySelector('header.hero');
		expect(hero?.getAttribute('style')).toContain(DISTRICT_GROUND_ART[neighborhoodId][0]!);
	});

	it('invents no revenue or profit before the first report', async () => {
		expect.assertions(2);
		renderDrawer(gameWith([makeStore()]));

		expect(figure('revenue')).toBe('—');
		expect(figure('profit')).toBe('—');
	});

	it('steps through the stores with the arrows and wraps', async () => {
		expect.assertions(2);
		const { props } = renderDrawer(
			gameWith(['store-1', 'store-2', 'store-3'].map((id) => makeStore({ id })))
		);

		await page.getByRole('button', { name: 'Next store' }).click();
		expect(props.onSelectStore).toHaveBeenLastCalledWith('store-2');
		await page.getByRole('button', { name: 'Previous store' }).click();
		expect(props.onSelectStore).toHaveBeenLastCalledWith('store-3');
	});

	it('has no arrows with one store', async () => {
		expect.assertions(1);
		renderDrawer(gameWith([makeStore()]));

		await expect.element(page.getByRole('button', { name: 'Next store' })).not.toBeInTheDocument();
	});

	it('marks a low product, opens its shelf, and shows later products locked', async () => {
		expect.assertions(5);
		const products = base.stores[0]!.products.map((product) =>
			product.productId === 'bottled-water' ? { ...product, lots: [] } : product
		);
		const { props } = renderDrawer(gameWith([makeStore({ products })]));

		const water = page.getByTestId('product-card-bottled-water');
		await expect.element(water).toHaveAttribute('data-stock-status', 'Out of stock');
		await expect
			.element(page.getByTestId('product-card-snacks'))
			.toHaveAttribute('data-stock-status', 'Healthy');
		await expect.element(water).toHaveAccessibleName(/Bottled Water: .*0 in stock, Out of stock/);
		await water.click();
		expect(props.onOpenProduct).toHaveBeenCalledWith('bottled-water');
		await expect
			.element(page.getByTestId('locked-product-soft-drinks'))
			.toHaveTextContent('Soft Drinks unlocks at level 4');
	});

	it('marks a product whose whole stock spoils before the next refill', async () => {
		expect.assertions(3);
		const grocery = createNewGame('grocery', 2).stores[0]!;
		const products = grocery.products
			.filter((product) => product.productId === 'produce')
			.map((product) => ({
				...product,
				reorderThreshold: 30,
				lots: [{ receivedDay: 1, quantity: 76 }]
			}));
		const store = { ...grocery, id: 'store-1', products };
		const { rerender } = renderDrawer(gameWith([store], { day: 7 }));
		const card = page.getByTestId('product-card-produce');
		await expect.element(card).toHaveAttribute('data-stock-status', 'Healthy');

		await rerender(drawerProps(gameWith([store], { day: 8 })));
		await expect.element(card).toHaveAttribute('data-stock-status', 'At risk');
		await expect.element(card).toHaveAccessibleName(/76 in stock, At risk/);
	});

	it('shows the team, the missing roles and opens Staff', async () => {
		expect.assertions(4);
		const { props } = renderDrawer(
			gameWith([makeStore()], { staff: [person('a', 'general'), person('b', 'general')] })
		);

		await expect
			.element(page.getByRole('img', { name: 'Person a, General, level 1' }))
			.toBeInTheDocument();
		await expect.element(page.getByRole('img', { name: 'Manager missing' })).toBeVisible();
		await expect.element(page.getByRole('img', { name: 'Staff missing' })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Manage staff' }).click();
		expect(props.onManageStaff).toHaveBeenCalledTimes(1);
	});

	it('warns about low morale at the same level as the Staff drawer', async () => {
		expect.assertions(1);
		const staff = [49, 50].map((morale) => ({ ...person(`m${morale}`, 'general'), morale }));
		renderDrawer(gameWith([makeStore()], { staff }));

		const badges = Array.from(document.querySelectorAll('[data-face-badge]'));
		expect(badges.map((badge) => badge.getAttribute('data-face-badge'))).toEqual([
			'alert',
			'smile'
		]);
	});

	it("sets the store's own rules", async () => {
		expect.assertions(1);
		const { props } = renderDrawer(gameWith([makeStore()]));

		await page.getByRole('button', { name: /^Pricing:/ }).click();

		expect(props.onSetRule).toHaveBeenCalledWith(
			{ kind: 'store', storeId: 'store-1' },
			'pricing',
			'premium'
		);
	});

	it('keeps the day and scope of the result behind the details', async () => {
		expect.assertions(4);
		const game = gameWith([makeStore()], {
			reports: [{ day: 12, storeReports: [report] } as unknown as DailyReport]
		});
		renderDrawer(game, { latestReport: report });

		const result = page.getByTestId('store-operating-result');
		await expect.element(result).not.toBeVisible();
		await page.getByText('Details').click();
		await expect.element(result).toBeVisible();
		await expect.element(result).toHaveTextContent('-$36 (Day 12)');
		await expect.element(page.getByText(/External imports and shared payroll/)).toBeVisible();
	});

	it.each([
		[37, '$37'],
		[0, null]
	])('shows an inventory loss of %i in the details', async (inventoryLossExpense, text) => {
		expect.assertions(1);
		const latestReport = { ...report, inventoryLossExpense };
		renderDrawer(
			gameWith([makeStore()], {
				reports: [{ day: 12, storeReports: [latestReport] } as unknown as DailyReport]
			}),
			{ latestReport }
		);

		const row = Array.from(document.querySelectorAll('[data-testid="store-details"] dt')).find(
			(term) => term.textContent === 'Inventory loss expense'
		);
		expect(row?.nextElementSibling?.textContent ?? null).toBe(text);
	});

	it('replaces stale shortage warnings with the current ones', async () => {
		expect.assertions(2);
		renderDrawer(gameWith([makeStore()], { staff: [person('a', 'manager')] }), {
			latestReport: {
				...report,
				warnings: [{ code: 'shortManager', storeId: 'store-1', count: 1 }]
			}
		});

		const warnings = page.getByRole('list', { name: /warnings/, includeHidden: true });
		await expect.element(warnings).toHaveTextContent('short 2 general staff');
		await expect.element(warnings).not.toHaveTextContent('manager');
	});
});

describe('StoreDrawer upgrade', () => {
	const upgradeButton = () => page.getByRole('button', { name: /^Upgrade/ });
	const status = () => page.getByTestId('upgrade-status');

	it('shows the next level, its price and what changes', async () => {
		expect.assertions(5);
		const { props } = renderDrawer(gameWith([makeStore({ level: 3 })]));

		const facts = page.getByTestId('upgrade-facts');
		await expect.element(facts).toHaveTextContent('Level 3 → 4');
		await expect.element(facts).toHaveTextContent('Unlocks Soft Drinks');
		await expect
			.element(facts)
			.toHaveTextContent('Staffing 1 manager + 2 general → 1 manager + 3 general');
		// Milestone levels are excluded from the revenue model: no increase is claimed.
		await expect.element(facts).not.toHaveTextContent('Revenue');
		await page.getByRole('button', { name: 'Upgrade — $24,000' }).click();
		expect(props.onUpgradeStore).toHaveBeenCalledWith('store-1');
	});

	it('stops at the highest level', async () => {
		expect.assertions(1);
		renderDrawer(gameWith([makeStore({ level: 10 })]));

		await expect.element(page.getByRole('button', { name: 'Max level' })).toBeDisabled();
	});

	it('says when the cash is missing', async () => {
		expect.assertions(2);
		renderDrawer(gameWith([makeStore({ level: 2 })], { cash: 0 }));

		await expect.element(upgradeButton()).toBeDisabled();
		await expect.element(page.getByText('Not enough cash.')).toBeVisible();
	});

	it('says when a challenge locks upgrades', async () => {
		expect.assertions(2);
		renderDrawer(gameWith([makeStore({ level: 2 })]), {
			canUpgradeStore: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(upgradeButton()).toBeDisabled();
		await expect.element(page.getByText('Unavailable in this challenge.')).toBeVisible();
	});

	it('sends one command at a time', async () => {
		expect.assertions(4);
		const { command, settle } = pendingCommand();
		renderDrawer(gameWith([makeStore({ level: 2 })]), { onUpgradeStore: command });
		const button = upgradeButton().element() as HTMLButtonElement;

		// Dispatched clicks bypass the disabled attribute, so this checks the handler guard.
		button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await expect.element(upgradeButton()).toBeDisabled();
		button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(command).toHaveBeenCalledTimes(1);

		settle({ status: 'committed' });
		await expect.element(status()).toHaveTextContent('Upgrade complete.');
		await expect.element(upgradeButton()).toBeEnabled();
	});

	it('keeps the focus on the upgrade button while it works', async () => {
		expect.assertions(3);
		const { command, settle } = pendingCommand();
		renderDrawer(gameWith([makeStore({ level: 2 })]), { onUpgradeStore: command });

		await upgradeButton().click();
		await expect.element(upgradeButton()).toHaveAttribute('aria-disabled', 'true');
		settle({ status: 'committed' });
		await expect.element(status()).toBeVisible();
		await expect.element(upgradeButton()).toHaveFocus();
	});

	it('leads to the shelf of a newly unlocked product', async () => {
		expect.assertions(2);
		const { props } = renderDrawer(gameWith([makeStore({ level: 3 })]));

		await upgradeButton().click();
		const review = page.getByRole('button', { name: /Review Soft Drinks stock & supply/ });
		await expect.element(review).toBeVisible();
		await review.click();

		expect(props.onOpenProduct).toHaveBeenCalledWith('soft-drinks');
	});

	it.each([
		['unchanged', { status: 'unchanged' }, 'Level is already up to date.'],
		[
			'sandbox-committed without change',
			{ status: 'sandbox-committed', changed: false },
			'Level is already up to date.'
		],
		['busy', { status: 'busy' }, 'Upgrade was not applied.'],
		['failed', { status: 'failed' }, 'Upgrade was not applied.'],
		['unavailable', { status: 'unavailable' }, 'Upgrade was not applied.'],
		['rejected', { status: 'rejected' }, 'Upgrade was not applied.'],
		['missing', null, 'Upgrade was not applied.']
	] as const)('claims nothing for a result that is %s', async (_label, result, text) => {
		expect.assertions(3);
		renderDrawer(gameWith([makeStore({ level: 3 })]), {
			onUpgradeStore: vi.fn(async () => result as GameRouteCommitResult | null)
		});

		await upgradeButton().click();

		await expect.element(status()).toHaveTextContent(text);
		await expect.element(status()).not.toHaveTextContent('Staffing');
		await expect.element(page.getByTestId('upgrade-review-stock-supply')).not.toBeInTheDocument();
	});

	it('reports a rejecting command as not applied', async () => {
		expect.assertions(2);
		renderDrawer(gameWith([makeStore({ level: 2 })]), {
			onUpgradeStore: vi.fn(async () => {
				throw new Error('network failure');
			})
		});

		await upgradeButton().click();

		await expect.element(status()).toHaveTextContent('Upgrade was not applied.');
		await expect.element(upgradeButton()).toBeEnabled();
	});

	it('keeps the acknowledgement when the same store is published again', async () => {
		expect.assertions(1);
		const { command, settle } = pendingCommand();
		const { props, rerender } = renderDrawer(gameWith([makeStore({ level: 2 })]), {
			onUpgradeStore: command
		});

		await upgradeButton().click();
		const upgraded = gameWith([makeStore({ level: 3 })]);
		await rerender({ ...props, game: upgraded, store: upgraded.stores[0]! });
		settle({ status: 'committed' });

		await expect.element(status()).toHaveTextContent('Upgrade complete.');
	});

	it('drops the acknowledgement when another store is shown', async () => {
		expect.assertions(3);
		const game = gameWith([makeStore({ level: 2 }), makeStore({ id: 'store-2', level: 2 })]);
		const { props, rerender } = renderDrawer(game);

		await upgradeButton().click();
		await expect.element(status()).toHaveTextContent('Upgrade complete.');
		await rerender({ ...props, store: game.stores[1]! });
		await expect.element(status()).not.toBeInTheDocument();
		await rerender({ ...props, store: game.stores[0]! });
		await expect.element(status()).not.toBeInTheDocument();
	});

	it('drops a late result after the player went to another store and back', async () => {
		expect.assertions(2);
		const { command, settle } = pendingCommand();
		const game = gameWith([makeStore({ level: 2 }), makeStore({ id: 'store-2', level: 2 })]);
		const { props, rerender } = renderDrawer(game, { onUpgradeStore: command });

		await upgradeButton().click();
		await rerender({ ...props, store: game.stores[1]! });
		await rerender({ ...props, store: game.stores[0]! });
		settle({ status: 'committed' });

		await expect.element(upgradeButton()).toBeEnabled();
		await expect.element(status()).not.toBeInTheDocument();
	});
});

// The card, the shelf, the alerts and the refill all read the levels of the
// store's own stock rule (base 40/100: Lean 30/75, Deep 50/125).
describe('StoreDrawer stock rule', () => {
	it.each([
		['lean', 35, 'Healthy'],
		['balanced', 39, 'Needs import'],
		['balanced', 40, 'Healthy'],
		['generous', 40, 'Needs import']
	] as const)('under %s, %i units are %s', async (inventory, quantity, expected) => {
		expect.assertions(1);
		const store = makeStore({
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity }],
					reorderThreshold: 40,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		});
		renderDrawer(
			gameWith([store], {
				policyOverrides: [{ scope: { kind: 'store', storeId: store.id }, values: { inventory } }]
			})
		);

		await expect
			.element(page.getByTestId('product-card-snacks'))
			.toHaveAttribute('data-stock-status', expected);
	});
});
