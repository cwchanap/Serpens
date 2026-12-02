import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import TileInspector from './TileInspector.svelte';
import type { GameRouteCommitResult } from '$lib/game/commandResult';
import { getProductArt, getStoreArt } from '$lib/assets/gameArt';
import { createNewGame } from '$lib/game/state';
import { initializeStoreProducts } from '$lib/game/stock';
import { createI18n, type I18nBundle } from '$lib/i18n';
import type {
	CityTile,
	DailyReport,
	DailyStoreReport,
	GameState,
	ProductId,
	StaffMember,
	StaffRole,
	Store
} from '$lib/game/types';

const tile: CityTile = {
	id: 'harbor-city-1-1',
	cityId: 'harbor-city',
	x: 1,
	y: 1,
	neighborhood: 'downtown',
	terrain: 'commercial',
	feature: null,
	demand: 72,
	rent: 190,
	footTraffic: 76,
	customerFit: 70,
	locked: false
};

const store: Store = {
	id: 'store-1',
	level: 1,
	name: 'Founding Store',
	archetypeId: 'convenience',
	location: { neighborhoodId: 'downtown', x: 1, y: 1 },
	cityId: 'harbor-city',
	tileId: tile.id,
	mapX: 1,
	mapY: 1,
	daysOpen: 0,
	reputation: 50,
	stockHealth: 80,
	products: initializeStoreProducts('convenience'),
	staffMorale: 75,
	staffCapacity: 70,
	localDemand: 72,
	managerQuality: 60
};

const defaultGame: GameState = {
	...createNewGame('convenience', 20260518),
	stores: [store]
};

const latestStoreReport: DailyStoreReport = {
	storeId: 'store-1',
	revenue: 84,
	costOfGoods: 36,
	grossMargin: 48,
	operatingCosts: 120,
	importSpend: 0,
	netIncome: -36,
	customersServed: 12,
	demandMissed: 2,
	staffingCoverage: 100,
	staffingShortage: { manager: 0, general: 0 },
	stockHealth: 80,
	staffMorale: 75,
	reputation: 50,
	brandReputationAdjustment: 0,
	marketPosition: 40,
	productReports: [
		{
			productId: 'bottled-water',
			brandId: 'common-ground',
			name: 'Bottled Water',
			unitsSold: 12,
			demandMissed: 2,
			revenue: 60,
			costOfGoods: 36,
			grossMargin: 24,
			endingStock: 58,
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
	replenishment: null,
	warnings: []
};

function renderInspector(
	overrides: Partial<{
		game: GameState;
		tile: CityTile | null;
		store: Store | null;
		latestStoreReport: DailyStoreReport | null;
		onClose: () => void;
		onUpgradeStore: (storeId: string) => Promise<GameRouteCommitResult | null>;
		onOpenDetails: (productId: ProductId | null) => void;
		onClickFeedback: () => void;
		i18n: I18nBundle;
		canUpgradeStore: boolean;
		disabledReason: string;
	}> = {}
) {
	const props = {
		game: defaultGame,
		tile,
		store: null,
		latestStoreReport: null,
		onClose: vi.fn(),
		onOpenDetails: vi.fn(),
		i18n: createI18n('en'),
		...overrides
	};

	render(TileInspector, props);

	return props;
}

describe('TileInspector storefront art', () => {
	it('does not show convenience storefront art for an empty selected tile', async () => {
		renderInspector({ store: null });

		await expect.element(page.getByTestId('store-art-convenience')).not.toBeInTheDocument();
	});

	it('shows electronics storefront art for an electronics store tile', async () => {
		const electronicsArt = getStoreArt('electronics');

		renderInspector({
			store: {
				...store,
				archetypeId: 'electronics',
				products: initializeStoreProducts('electronics')
			}
		});

		const image = page.getByTestId('store-art-electronics');
		await expect.element(image).toBeVisible();
		await expect.element(image).toHaveAttribute('src', electronicsArt.path);
	});

	it('omits the storefront art when the archetype has no registered art', async () => {
		expect.assertions(2);
		renderInspector({
			store: { ...store, archetypeId: 'unknown' as Store['archetypeId'] }
		});

		await expect.element(page.getByRole('heading', { name: 'Founding Store' })).toBeVisible();
		await expect.element(page.getByTestId('store-art-unknown')).not.toBeInTheDocument();
	});
});

describe('TileInspector basic card', () => {
	it('shows staffing coverage from the assigned staff', async () => {
		renderInspector({ game: { ...defaultGame, staff: [] }, store });
		expect(
			(page.getByRole('meter', { name: 'Store staffing' }).element() as HTMLMeterElement).value
		).toBe(0);
		await expect.element(page.getByText('0 / 3', { exact: true })).toBeVisible();
	});
	it('shows store identity, an out-of-stock attention flag, and opens details', async () => {
		expect.assertions(4);
		const onOpenDetails = vi.fn();
		const outOfStockStore: Store = {
			...store,
			id: 'store-basic',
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

		renderInspector({ store: outOfStockStore, latestStoreReport, onOpenDetails });

		await expect.element(page.getByRole('heading', { name: 'Founding Store' })).toBeVisible();
		await expect.element(page.getByText(/out of stock/i)).toBeVisible();
		await page.getByRole('button', { name: /open details/i }).click();
		expect(onOpenDetails).toHaveBeenCalledTimes(1);
		// Normal Details always opens the detail unfocused.
		expect(onOpenDetails).toHaveBeenCalledWith(null);
	});

	// Fix round 1: a cycle-risk-only store gets the attention flag — the
	// summary describes it as at risk, never out-of-stock.
	it('shows an at-risk attention flag for a product above its threshold', async () => {
		expect.assertions(2);
		const riskyStore: Store = {
			...store,
			id: 'store-risky',
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 12 }],
					reorderThreshold: 10,
					targetStock: 16,
					sellingPrice: 5
				}
			]
		};
		// Seven flat 10-unit sales days cap the cycle at 70: target 16 under
		// the cap, 12 on hand under the projected need — risk with full shelves.
		const riskyGame: GameState = {
			...defaultGame,
			stores: [riskyStore],
			reports: Array.from({ length: 7 }, (_, index) => ({
				day: index + 1,
				storeReports: [
					{
						storeId: 'store-risky',
						productReports: [{ productId: 'snacks', unitsSold: 10, stockoutLostDemand: 0 }],
						replenishment: null
					}
				]
			})) as GameState['reports']
		};

		renderInspector({ game: riskyGame, store: riskyStore, latestStoreReport });

		await expect.element(page.getByText('1 product at risk')).toBeVisible();
		expect(document.querySelector('.attention')?.textContent).not.toContain('out of stock');
	});

	it('shows the vital gauges (revenue, stock health, staff morale)', async () => {
		expect.assertions(3);

		renderInspector({ store, latestStoreReport });

		await expect.element(page.getByText('Revenue/day')).toBeVisible();
		await expect.element(page.getByRole('meter', { name: 'Stock health' })).toBeVisible();
		await expect.element(page.getByRole('meter', { name: 'Staff morale' })).toBeVisible();
	});

	it('does not render the stock/chain/staff tabs on the basic card', async () => {
		expect.assertions(3);

		renderInspector({ store, latestStoreReport });

		await expect.element(page.getByRole('tab', { name: 'Stock' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('tab', { name: 'Product Chain' })).not.toBeInTheDocument();
		await expect.element(page.getByRole('tab', { name: 'Staff' })).not.toBeInTheDocument();
	});
});

describe('TileInspector store operating result', () => {
	const positiveReport: DailyStoreReport = { ...latestStoreReport, netIncome: 42 };
	const gameWithReport = (day: number, storeReport: DailyStoreReport): GameState => ({
		...defaultGame,
		reports: [{ day, storeReports: [storeReport] } as unknown as DailyReport]
	});

	it('shows an em dash result without a day or scope disclosure when there is no store report', async () => {
		expect.assertions(4);
		renderInspector({ store });

		const result = page.getByTestId('store-operating-result');
		await expect.element(result).toHaveTextContent('—');
		await expect.element(result).not.toHaveTextContent('$0');
		await expect.element(page.getByText(/^Day \d/)).not.toBeInTheDocument();
		await expect.element(page.getByText('What this result includes')).not.toBeInTheDocument();
	});

	it('shows a positive store result as an unsigned currency value', async () => {
		expect.assertions(2);
		renderInspector({ store, latestStoreReport: positiveReport });

		await expect.element(page.getByTestId('store-operating-result')).toHaveTextContent('$42');
		await expect.element(page.getByText(/\+\$/)).not.toBeInTheDocument();
	});

	it('shows a negative store result as a currency value', async () => {
		expect.assertions(1);
		renderInspector({ store, latestStoreReport });

		await expect.element(page.getByTestId('store-operating-result')).toHaveTextContent('-$36');
	});

	it('labels both the revenue and the result with the completed day from the latest report', async () => {
		expect.assertions(3);
		renderInspector({ game: gameWithReport(12, latestStoreReport), store, latestStoreReport });

		// Whitespace must separate the amount from the day so the line does not
		// read as "-$36Day 12" to assistive tech and text extraction.
		await expect.element(page.getByText('-$36 Day 12')).toBeVisible();
		expect(page.getByText('Day 12', { exact: true }).elements()).toHaveLength(2);
		await expect.element(page.getByText('Day 0')).not.toBeInTheDocument();
	});

	it('keeps the scope explanation behind a collapsed disclosure and expands it on demand', async () => {
		expect.assertions(4);
		renderInspector({ store, latestStoreReport });

		const summary = page.getByText('What this result includes');
		await expect.element(summary).toBeVisible();
		await expect.element(page.getByText(/External imports and shared payroll/)).not.toBeVisible();
		await summary.click();
		await expect.element(page.getByText(/External imports and shared payroll/)).toBeVisible();
		await expect
			.element(page.getByText(/gross margin, store operating costs, and inventory loss only/))
			.toBeVisible();
	});

	it('uses the newly selected store report only when another store is selected', async () => {
		expect.assertions(4);
		const baseProps = {
			game: gameWithReport(9, latestStoreReport),
			tile,
			store,
			latestStoreReport,
			onOpenDetails: vi.fn(),
			onClose: vi.fn(),
			i18n: createI18n('en')
		};
		const instance = render(TileInspector, baseProps);
		await expect.element(page.getByTestId('store-operating-result')).toHaveTextContent('-$36');

		const otherStore: Store = { ...store, id: 'store-2', name: 'Second Store' };
		const otherReport: DailyStoreReport = {
			...latestStoreReport,
			storeId: otherStore.id,
			netIncome: 57
		};
		instance.rerender({
			...baseProps,
			game: {
				...defaultGame,
				stores: [store, otherStore],
				reports: [
					{ day: 10, storeReports: [latestStoreReport, otherReport] } as unknown as DailyReport
				]
			},
			store: otherStore,
			latestStoreReport: otherReport
		});
		await expect.element(page.getByTestId('store-operating-result')).toHaveTextContent('$57');
		await expect.element(page.getByTestId('store-operating-result')).not.toHaveTextContent('-$36');
		expect(page.getByText('Day 10', { exact: true }).elements()).toHaveLength(2);
	});

	it('keeps the upgrade card reachable alongside the store result', async () => {
		expect.assertions(3);
		const level2Store: Store = { ...store, id: 'store-result-upgrade', level: 2 };
		renderInspector({
			game: {
				...defaultGame,
				cash: 100_000,
				stores: [level2Store],
				reports: [gameWithReport(4, latestStoreReport).reports[0]]
			},
			store: level2Store,
			latestStoreReport
		});

		await expect.element(page.getByTestId('store-operating-result')).toBeVisible();
		await expect.element(page.getByTestId('upgrade-card')).toBeVisible();
		await expect.element(page.getByRole('button', { name: /Upgrade/i })).toBeEnabled();
	});
});

describe('TileInspector store upgrade', () => {
	it('shows store level and fires upgrade callback', async () => {
		expect.assertions(3);
		const onClickFeedback = vi.fn();
		const onUpgradeStore = vi.fn();
		const level2Store: Store = { ...store, id: 'store-upgrade-1', level: 2 };
		const richGame: GameState = {
			...defaultGame,
			cash: 100_000,
			stores: [level2Store]
		};

		renderInspector({
			game: richGame,
			store: level2Store,
			onClickFeedback,
			onUpgradeStore
		});

		const heading = page.getByTitle(/Level 2 \/ 10/i);
		await expect.element(heading).toBeInTheDocument();

		const button = page.getByRole('button', { name: /Upgrade/i });
		await button.click();
		expect(onUpgradeStore).toHaveBeenCalledWith('store-upgrade-1');
		expect(onClickFeedback).not.toHaveBeenCalled();
	});

	it('shows Max level button text and hides the cash hint at MAX_STORE_LEVEL', async () => {
		expect.assertions(4);
		const maxStore: Store = { ...store, id: 'store-max', level: 10 };
		const richGame: GameState = {
			...defaultGame,
			cash: 1_000_000,
			stores: [maxStore]
		};

		renderInspector({ game: richGame, store: maxStore });

		await expect.element(page.getByTitle(/Level 10 \/ 10/i)).toBeInTheDocument();
		const button = page.getByRole('button', { name: /Max level/i });
		await expect.element(button).toBeDisabled();
		await expect.element(page.getByText('Not enough cash.')).not.toBeInTheDocument();
		await expect.element(page.getByTestId('upgrade-card')).not.toBeInTheDocument();
	});

	it('shows the cash hint when the store can upgrade but cash is insufficient', async () => {
		expect.assertions(4);
		const level2Store: Store = { ...store, id: 'store-broke', level: 2 };
		const brokeGame: GameState = {
			...defaultGame,
			cash: 0,
			stores: [level2Store]
		};

		renderInspector({ game: brokeGame, store: level2Store });

		await expect.element(page.getByTitle(/Level 2 \/ 10/i)).toBeInTheDocument();
		const button = page.getByRole('button', { name: /Upgrade/i });
		await expect.element(button).toBeDisabled();
		await expect.element(page.getByText('Not enough cash.')).toBeVisible();
		await expect.element(page.getByTestId('upgrade-card')).toBeVisible();
	});

	it('shows the visible upgrade card for an ordinary level (2 → 3)', async () => {
		expect.assertions(5);
		const level2Store: Store = { ...store, id: 'store-ordinary', level: 2 };
		const richGame: GameState = {
			...defaultGame,
			cash: 100_000,
			stores: [level2Store]
		};

		renderInspector({ game: richGame, store: level2Store });

		await expect.element(page.getByTestId('upgrade-card')).toBeVisible();
		await expect.element(page.getByText(/Level 2 → 3/)).toBeVisible();
		await expect.element(page.getByText('Cost $16,000')).toBeVisible();
		await expect.element(page.getByText('Revenue ×1.1 → ×1.2')).toBeVisible();
		await expect.element(page.getByText('Next milestone: Soft Drinks at Level 4')).toBeVisible();
	});

	it('shows the milestone card with the Soft Drinks unlock, capacity, and staffing changes (3 → 4)', async () => {
		expect.assertions(9);
		const level3Store: Store = { ...store, id: 'store-milestone', level: 3 };
		const richGame: GameState = {
			...defaultGame,
			cash: 100_000,
			stores: [level3Store]
		};

		renderInspector({ game: richGame, store: level3Store });

		await expect.element(page.getByTestId('upgrade-card')).toBeVisible();
		await expect.element(page.getByText(/Level 3 → 4/)).toBeVisible();
		await expect.element(page.getByText('Cost $24,000')).toBeVisible();
		await expect.element(page.getByText('Unlocks Soft Drinks')).toBeVisible();
		const unlockImage = page.getByTestId('upgrade-unlock').getByRole('img');
		await expect.element(unlockImage).toHaveAttribute('src', getProductArt('soft-drinks').path);
		await expect.element(unlockImage).toHaveAttribute('alt', 'Soft Drinks');
		await expect.element(page.getByText('Staff capacity 70 → 78')).toBeVisible();
		await expect
			.element(page.getByText('Staffing 1 manager + 2 general → 1 manager + 3 general'))
			.toBeVisible();
		// Milestone levels are excluded from the revenue model — no increase is claimed.
		await expect.element(page.getByTestId('upgrade-revenue')).not.toBeInTheDocument();
	});

	it('localizes the milestone unlock image alt in Japanese', async () => {
		expect.assertions(1);
		const level3Store: Store = { ...store, id: 'store-milestone-ja', level: 3 };
		const richGame: GameState = {
			...defaultGame,
			cash: 100_000,
			stores: [level3Store]
		};

		renderInspector({ game: richGame, store: level3Store, i18n: createI18n('ja') });

		const unlockImage = page.getByTestId('upgrade-unlock').getByRole('img');
		await expect.element(unlockImage).toHaveAttribute('alt', 'ソフトドリンク');
	});
});

describe('TileInspector upgrade acknowledgement', () => {
	const upgradableGame = (storeId: string, level: number): { game: GameState; store: Store } => ({
		game: { ...defaultGame, cash: 100_000, stores: [{ ...store, id: storeId, level }] },
		store: { ...store, id: storeId, level }
	});

	function renderUpgradable(
		overrides: Partial<{
			game: GameState;
			store: Store;
			onUpgradeStore: (storeId: string) => Promise<GameRouteCommitResult | null>;
			onOpenDetails: (productId: ProductId | null) => void;
		}> = {}
	) {
		const target = upgradableGame('store-ack', 2);
		return renderInspector({
			game: overrides.game ?? target.game,
			store: overrides.store ?? target.store,
			onUpgradeStore: overrides.onUpgradeStore,
			onOpenDetails: overrides.onOpenDetails
		});
	}

	it('allows one pending upgrade command, keeping the button disabled until it settles', async () => {
		expect.assertions(5);
		let resolveCommand: (result: GameRouteCommitResult | null) => void = () => {};
		const command = new Promise<GameRouteCommitResult | null>((resolve) => {
			resolveCommand = resolve;
		});
		const onUpgradeStore = vi.fn(() => command);
		renderUpgradable({ onUpgradeStore });

		const button = page.getByRole('button', { name: /Upgrade/i });
		await button.click();
		expect(onUpgradeStore).toHaveBeenCalledTimes(1);
		await expect.element(button).toBeDisabled();

		// A click while pending waits for the control to re-enable instead of
		// issuing a second command.
		const secondClick = button.click();
		expect(onUpgradeStore).toHaveBeenCalledTimes(1);
		resolveCommand({ status: 'committed' });
		await secondClick;
		expect(onUpgradeStore).toHaveBeenCalledTimes(2);
		await expect.element(button).toBeEnabled();
	});

	it('acknowledges a committed upgrade as a success without the stock handoff', async () => {
		expect.assertions(3);
		renderUpgradable({ onUpgradeStore: async () => ({ status: 'committed' }) });

		await page.getByRole('button', { name: /Upgrade/i }).click();

		const status = page.getByTestId('upgrade-status');
		await expect.element(status).toHaveTextContent('Upgrade complete.');
		await expect.element(status).not.toHaveTextContent('Upgrade was not applied.');
		await expect.element(page.getByTestId('upgrade-review-stock-supply')).not.toBeInTheDocument();
	});

	it('offers the review-stock handoff for a milestone-unlock success', async () => {
		expect.assertions(5);
		const onOpenDetails = vi.fn();
		const milestone = upgradableGame('store-milestone-ack', 3);
		renderInspector({
			game: milestone.game,
			store: milestone.store,
			onUpgradeStore: async () => ({ status: 'committed' }),
			onOpenDetails
		});

		await page.getByRole('button', { name: /Upgrade/i }).click();

		await expect.element(page.getByTestId('upgrade-review-stock-supply')).toBeVisible();
		const reviewCta = page.getByRole('button', { name: /Review Soft Drinks stock & supply/ });
		await expect.element(reviewCta).toHaveTextContent('Soft Drinks');
		await reviewCta.click();
		expect(onOpenDetails).toHaveBeenCalledTimes(1);
		// The milestone CTA deep-links the unlocked product row.
		expect(onOpenDetails).toHaveBeenCalledWith('soft-drinks');
		await expect.element(page.getByTestId('upgrade-status')).toHaveTextContent('Upgrade complete.');
	});

	it.each([
		{ label: 'unchanged result', result: { status: 'unchanged' } as GameRouteCommitResult },
		{
			label: 'sandbox-committed result without change',
			result: { status: 'sandbox-committed', changed: false } as GameRouteCommitResult
		}
	])('stays neutral for a $label', async ({ result }) => {
		expect.assertions(3);
		renderUpgradable({ onUpgradeStore: async () => result });

		await page.getByRole('button', { name: /Upgrade/i }).click();

		const status = page.getByTestId('upgrade-status');
		await expect.element(status).toHaveTextContent('Level is already up to date.');
		await expect.element(status).not.toHaveTextContent('Upgrade complete.');
		await expect.element(page.getByText('Upgrade was not applied.')).not.toBeInTheDocument();
	});

	it.each([
		{ label: 'busy result', result: { status: 'busy' } as GameRouteCommitResult },
		{ label: 'failed result', result: { status: 'failed' } as GameRouteCommitResult },
		{ label: 'unavailable result', result: { status: 'unavailable' } as GameRouteCommitResult },
		{ label: 'rejected result', result: { status: 'rejected' } as GameRouteCommitResult },
		{ label: 'missing result', result: null }
	])('reports the upgrade as not applied for a $label', async ({ result }) => {
		expect.assertions(3);
		renderUpgradable({ onUpgradeStore: async () => result });

		await page.getByRole('button', { name: /Upgrade/i }).click();

		const status = page.getByTestId('upgrade-status');
		await expect.element(status).toHaveTextContent('Upgrade was not applied.');
		await expect.element(status).not.toHaveTextContent('Upgrade complete.');
		await expect.element(page.getByTestId('upgrade-review-stock-supply')).not.toBeInTheDocument();
	});

	it('acknowledges a milestone staffing increase and shows current shortages on success', async () => {
		expect.assertions(3);
		// Boutique L3 (1 manager + 3 general) fully staffed; the L3 → L4 milestone
		// raises the requirement to 1 + 4, so the committed ack must acknowledge
		// the increase and surface the new shortage once the upgraded game
		// republishes.
		const level3Boutique: Store = {
			...store,
			id: 'store-boutique-upgrade',
			level: 3,
			archetypeId: 'boutique',
			products: initializeStoreProducts('boutique')
		};
		const boutiqueRoster = (assignedCount: { manager: number; general: number }): StaffMember[] => {
			const roles: StaffRole[] = [
				...Array.from({ length: assignedCount.manager }, () => 'manager' as StaffRole),
				...Array.from({ length: assignedCount.general }, () => 'general' as StaffRole)
			];
			return roles.map((role, index) => ({
				id: `staff-boutique-${index + 1}`,
				name: `Boutique Staff ${index + 1}`,
				role,
				monthlySalary: role === 'manager' ? 4_600 : 2_800,
				skill: 60,
				morale: 70,
				assignedStoreId: 'store-boutique-upgrade',
				hiredOnDay: 1,
				level: 1,
				xp: 0
			}));
		};
		const game: GameState = {
			...defaultGame,
			cash: 100_000,
			stores: [level3Boutique],
			staff: boutiqueRoster({ manager: 1, general: 3 })
		};
		const baseProps = {
			game,
			tile,
			store: level3Boutique,
			latestStoreReport: null,
			onUpgradeStore: async () => ({ status: 'committed' }) as GameRouteCommitResult,
			onOpenDetails: vi.fn(),
			onClose: vi.fn(),
			i18n: createI18n('en')
		};
		const instance = render(TileInspector, baseProps);

		await page.getByRole('button', { name: /Upgrade/i }).click();

		const status = page.getByTestId('upgrade-status');
		await expect.element(status).toHaveTextContent('Upgrade complete.');
		await expect
			.element(status)
			.toHaveTextContent('Staffing 1 manager + 3 general → 1 manager + 4 general');

		// The committed upgrade republishes the game state (game + selected store
		// together); the live shortage (requirement 4, assigned 3) becomes part
		// of the acknowledgement.
		instance.rerender({
			...baseProps,
			game: { ...game, stores: [{ ...level3Boutique, level: 4 }] },
			store: { ...level3Boutique, level: 4 }
		});
		await expect.element(status).toHaveTextContent('Founding Store is short 1 general staff');
	});

	it.each([
		{
			label: 'a no-op result',
			result: { status: 'unchanged' } as GameRouteCommitResult,
			ackText: 'Level is already up to date.'
		},
		{ label: 'a rejecting callback', result: null, ackText: 'Upgrade was not applied.' }
	])(
		'does not acknowledge a staffing increase or shortages for $label',
		async ({ result, ackText }) => {
			expect.assertions(3);
			const level3Boutique: Store = {
				...store,
				id: 'store-boutique-noop',
				level: 3,
				archetypeId: 'boutique',
				products: initializeStoreProducts('boutique')
			};
			const boutiqueGame: GameState = {
				...defaultGame,
				cash: 100_000,
				stores: [level3Boutique],
				// Live shortage exists, so a success ack would surface it — a
				// no-op/rejected upgrade must not acknowledge one.
				staff: [
					{
						id: 'staff-boutique-1',
						name: 'Boutique Manager',
						role: 'manager' as StaffRole,
						monthlySalary: 4_600,
						skill: 60,
						morale: 70,
						assignedStoreId: 'store-boutique-noop',
						hiredOnDay: 1,
						level: 1,
						xp: 0
					}
				]
			};

			renderInspector({
				game: boutiqueGame,
				store: level3Boutique,
				onUpgradeStore: async () => result
			});

			await page.getByRole('button', { name: /Upgrade/i }).click();

			const status = page.getByTestId('upgrade-status');
			await expect.element(status).toHaveTextContent(ackText);
			await expect.element(status).not.toHaveTextContent('Staffing 1 manager + 3 general');
			await expect.element(status).not.toHaveTextContent('is short');
		}
	);

	it('clears the acknowledgement when the store changes and never replays it', async () => {
		expect.assertions(3);
		const storeA = { ...store, id: 'store-switch-a', level: 2 };
		const storeB = { ...store, id: 'store-switch-b', level: 2 };
		const game: GameState = { ...defaultGame, cash: 100_000, stores: [storeA, storeB] };
		const baseProps = {
			game,
			tile,
			latestStoreReport: null,
			onUpgradeStore: async () => ({ status: 'committed' }) as GameRouteCommitResult,
			onOpenDetails: vi.fn(),
			onClose: vi.fn(),
			i18n: createI18n('en')
		};
		const instance = render(TileInspector, { ...baseProps, store: storeA });

		await page.getByRole('button', { name: /Upgrade/i }).click();
		await expect.element(page.getByTestId('upgrade-status')).toHaveTextContent('Upgrade complete.');

		instance.rerender({ ...baseProps, store: storeB });
		await expect.element(page.getByTestId('upgrade-status')).not.toBeInTheDocument();

		// Returning to the original store must not replay the retired status.
		instance.rerender({ ...baseProps, store: storeA });
		await expect.element(page.getByTestId('upgrade-status')).not.toBeInTheDocument();
	});

	it('rejects handler re-entry while the first command is still pending', async () => {
		expect.assertions(5);
		let resolveCommand: (result: GameRouteCommitResult | null) => void = () => {};
		const onUpgradeStore = vi.fn(
			() =>
				new Promise<GameRouteCommitResult | null>((resolve) => {
					resolveCommand = resolve;
				})
		);
		renderUpgradable({ onUpgradeStore });

		const button = page.getByRole('button', { name: /Upgrade/i });
		await expect.element(button).toBeEnabled();
		const buttonElement = button.element() as HTMLButtonElement;

		// A raw dispatched click provably reaches the handler: the first one
		// sets `upgradePending`, which disables the button.
		buttonElement.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await expect.element(button).toBeDisabled();
		expect(onUpgradeStore).toHaveBeenCalledTimes(1);

		// The same raw dispatch while pending must be rejected by the
		// handler-level guard, not only by the disabled attribute (dispatched
		// events bypass disabled-element suppression, and Svelte's delegation
		// still invokes `onclick` when `event.target` is the button itself).
		buttonElement.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await Promise.resolve();
		expect(onUpgradeStore).toHaveBeenCalledTimes(1);

		resolveCommand({ status: 'committed' });
		await expect.element(page.getByTestId('upgrade-status')).toHaveTextContent('Upgrade complete.');
	});

	it('clears the previous acknowledgement when a second upgrade attempt starts', async () => {
		expect.assertions(3);
		let resolveSecond: (result: GameRouteCommitResult | null) => void = () => {};
		const onUpgradeStore = vi
			.fn<() => Promise<GameRouteCommitResult | null>>()
			.mockResolvedValueOnce({ status: 'committed' })
			.mockImplementationOnce(
				() =>
					new Promise<GameRouteCommitResult | null>((resolve) => {
						resolveSecond = resolve;
					})
			);
		renderUpgradable({ onUpgradeStore });

		const button = page.getByRole('button', { name: /Upgrade/i });
		await button.click();
		await expect.element(page.getByTestId('upgrade-status')).toHaveTextContent('Upgrade complete.');

		// The retry's pending window must not show the first attempt's ack.
		await button.click();
		await expect.element(page.getByTestId('upgrade-status')).not.toBeInTheDocument();

		resolveSecond({ status: 'committed' });
		await expect.element(page.getByTestId('upgrade-status')).toHaveTextContent('Upgrade complete.');
	});

	it('reports a rejecting upgrade callback as not applied', async () => {
		expect.assertions(3);
		renderUpgradable({
			onUpgradeStore: vi.fn(async () => {
				throw new Error('network failure');
			})
		});

		const button = page.getByRole('button', { name: /Upgrade/i });
		await button.click();

		await expect
			.element(page.getByTestId('upgrade-status'))
			.toHaveTextContent('Upgrade was not applied.');
		await expect.element(button).toBeEnabled();
		await expect.element(page.getByTestId('upgrade-review-stock-supply')).not.toBeInTheDocument();
	});

	it('drops a stale settled result when the store changed while the command was pending', async () => {
		expect.assertions(2);
		let resolveCommand: (result: GameRouteCommitResult | null) => void = () => {};
		const onUpgradeStore = vi.fn(
			() =>
				new Promise<GameRouteCommitResult | null>((resolve) => {
					resolveCommand = resolve;
				})
		);
		const storeA = { ...store, id: 'store-stale-a', level: 2 };
		const storeB = { ...store, id: 'store-stale-b', level: 2 };
		const game: GameState = { ...defaultGame, cash: 100_000, stores: [storeA, storeB] };
		const baseProps = {
			game,
			tile,
			latestStoreReport: null,
			onUpgradeStore,
			onOpenDetails: vi.fn(),
			onClose: vi.fn(),
			i18n: createI18n('en')
		};
		const instance = render(TileInspector, { ...baseProps, store: storeA });

		await page.getByRole('button', { name: /Upgrade/i }).click();
		instance.rerender({ ...baseProps, store: storeB });
		resolveCommand({ status: 'committed' });

		// Wait for the pending window to close before asserting absence —
		// the dropped/published result settles in the same microtask.
		await expect.element(page.getByRole('button', { name: /Upgrade/i })).toBeEnabled();
		await expect.element(page.getByTestId('upgrade-status')).not.toBeInTheDocument();
	});

	it('still acknowledges when the same store republishes while the command is pending', async () => {
		expect.assertions(2);
		let resolveCommand: (result: GameRouteCommitResult | null) => void = () => {};
		const onUpgradeStore = vi.fn(
			() =>
				new Promise<GameRouteCommitResult | null>((resolve) => {
					resolveCommand = resolve;
				})
		);
		const selectedStore = { ...store, id: 'store-republish', level: 2 };
		const game: GameState = { ...defaultGame, cash: 100_000, stores: [selectedStore] };
		const baseProps = {
			game,
			tile,
			latestStoreReport: null,
			onUpgradeStore,
			onOpenDetails: vi.fn(),
			onClose: vi.fn(),
			i18n: createI18n('en')
		};
		const instance = render(TileInspector, { ...baseProps, store: selectedStore });

		await page.getByRole('button', { name: /Upgrade/i }).click();
		// A committed upgrade publishes the new GameState synchronously, so the
		// page hands the inspector a new Store object with the same id before
		// the command promise settles. Same selection — the result is not stale.
		instance.rerender({ ...baseProps, store: { ...selectedStore, level: 3 } });
		resolveCommand({ status: 'committed' });

		await expect.element(page.getByRole('button', { name: /Upgrade/i })).toBeEnabled();
		await expect.element(page.getByTestId('upgrade-status')).toHaveTextContent('Upgrade complete.');
	});

	it('drops a stale settled result when selection returned to the source store while pending', async () => {
		expect.assertions(2);
		let resolveCommand: (result: GameRouteCommitResult | null) => void = () => {};
		const onUpgradeStore = vi.fn(
			() =>
				new Promise<GameRouteCommitResult | null>((resolve) => {
					resolveCommand = resolve;
				})
		);
		const storeA = { ...store, id: 'store-revisit-a', level: 2 };
		const storeB = { ...store, id: 'store-revisit-b', level: 2 };
		const game: GameState = { ...defaultGame, cash: 100_000, stores: [storeA, storeB] };
		const baseProps = {
			game,
			tile,
			latestStoreReport: null,
			onUpgradeStore,
			onOpenDetails: vi.fn(),
			onClose: vi.fn(),
			i18n: createI18n('en')
		};
		const instance = render(TileInspector, { ...baseProps, store: storeA });

		await page.getByRole('button', { name: /Upgrade/i }).click();
		// Selecting away and back must still retire the pending attempt's
		// result — the acknowledgement contract is one-shot per selection,
		// not per store id.
		instance.rerender({ ...baseProps, store: storeB });
		instance.rerender({ ...baseProps, store: storeA });
		resolveCommand({ status: 'committed' });

		// The button re-enables in the same finally that drops or publishes
		// the result, so once it is enabled any stale ack is already visible.
		await expect.element(page.getByRole('button', { name: /Upgrade/i })).toBeEnabled();
		await expect.element(page.getByTestId('upgrade-status')).not.toBeInTheDocument();
	});
});

describe('TileInspector empty tile details', () => {
	it('shows tile stats without construction controls for an empty selected tile', async () => {
		renderInspector({ store: null });

		await expect.element(page.getByRole('heading', { name: 'Tile 1, 1' })).toBeVisible();
		await expect.element(page.getByText('Demand')).toBeVisible();
		await expect.element(page.getByText('$190')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Store type' })).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: /open .* here/i }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('dialog', { name: 'Confirm store opening' }))
			.not.toBeInTheDocument();
	});

	it('shows road tile details without placement feedback or construction buttons', async () => {
		const roadTile: CityTile = { ...tile, feature: 'road' };

		renderInspector({ tile: roadTile });

		await expect.element(page.getByText('Road', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: /Open Boutique Goods here/ }))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('Road location')).not.toBeInTheDocument();
	});

	it('shows river tile details without placement feedback or construction buttons', async () => {
		const riverTile: CityTile = { ...tile, feature: 'river' };

		renderInspector({ tile: riverTile });

		await expect.element(page.getByText('River', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: /Open Grocery Market here/ }))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('River location')).not.toBeInTheDocument();
	});

	it('localizes road and river feature labels in Japanese', async () => {
		expect.assertions(2);
		const japanese = createI18n('ja');
		const roadTile: CityTile = { ...tile, feature: 'road' };

		renderInspector({ tile: roadTile, i18n: japanese });

		await expect.element(page.getByText('道路', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Road', { exact: true })).not.toBeInTheDocument();
	});
});

describe('TileInspector null tile', () => {
	it('shows the select-tile prompt when no tile is selected', async () => {
		expect.assertions(2);
		renderInspector({ tile: null });

		await expect.element(page.getByRole('heading', { name: 'Select a city tile' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Tile 1, 1' })).not.toBeInTheDocument();
	});
});

describe('TileInspector close button', () => {
	it('fires click feedback and close when the × button is pressed', async () => {
		expect.assertions(2);
		const onClickFeedback = vi.fn();
		const onClose = vi.fn();
		renderInspector({ onClickFeedback, onClose });

		await page.getByRole('button', { name: /close tile inspector/i }).click();
		expect(onClickFeedback).toHaveBeenCalledTimes(1);
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});

describe('TileInspector localization', () => {
	it('renders a localized fixed label outside English', async () => {
		expect.assertions(2);

		renderInspector({ tile: null, i18n: createI18n('ja') });

		await expect.element(page.getByRole('heading', { name: '都市タイルを選択' })).toBeVisible();
		await expect
			.element(page.getByRole('heading', { name: 'Select a city tile' }))
			.not.toBeInTheDocument();
	});
});

describe('TileInspector capability', () => {
	it('combines challenge permission with level and affordability guards', async () => {
		expect.assertions(4);
		const onUpgradeStore = vi.fn();
		const upgradeable = { ...store, level: 2 };
		renderInspector({
			game: { ...defaultGame, cash: 1_000_000, stores: [upgradeable] },
			store: upgradeable,
			onUpgradeStore,
			canUpgradeStore: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByRole('button', { name: /upgrade/i })).toBeDisabled();
		await expect.element(page.getByText('Unavailable in this challenge.')).toBeVisible();
		expect(onUpgradeStore).not.toHaveBeenCalled();
		await expect.element(page.getByTestId('upgrade-card')).toBeVisible();
	});
});

// HPA-1199 UAT #1/#6: the inspector badge, meter, attention line, and tooltip
// must follow the store's policy-effective levels (Par base 40/100 → Lean
// 30/75, Deep 50/125), not the stored base.
describe('TileInspector stock levels vs inventory policy', () => {
	const policyProduct = (quantity: number): Store['products'][number] => ({
		productId: 'snacks',
		brandId: 'common-ground',
		lots: [{ receivedDay: 1, quantity }],
		reorderThreshold: 40,
		targetStock: 100,
		sellingPrice: 5
	});
	const policyGame = (
		inventory: 'lean' | 'balanced' | 'generous',
		quantity: number
	): GameState => ({
		...defaultGame,
		policy: { ...defaultGame.policy, inventory },
		stores: [{ ...store, products: [policyProduct(quantity)] }]
	});

	function productTile(): HTMLElement {
		const image = page.getByRole('img', { name: 'Snacks' }).element() as HTMLImageElement;
		return image.closest('.product') as HTMLElement;
	}

	function renderPolicy(inventory: 'lean' | 'balanced' | 'generous', quantity: number): void {
		const game = policyGame(inventory, quantity);
		renderInspector({ game, store: game.stores[0]! });
	}

	it('shows the Par badge strictly below the stored threshold with no effective suffix', async () => {
		expect.assertions(3);
		renderPolicy('balanced', 39);

		expect(productTile().classList.contains('low-stock')).toBe(true);
		expect(productTile().title).toBe('Snacks · 39 / 100');
		await expect.element(page.getByText('1 product needs import')).toBeVisible();
	});

	it('hides the badge exactly at the effective threshold (strict <)', async () => {
		expect.assertions(2);
		renderPolicy('balanced', 40);

		expect(productTile().classList.contains('low-stock')).toBe(false);
		await expect.element(page.getByText('1 product needs import')).not.toBeInTheDocument();
	});

	it('marks an empty shelf low-stock even when its threshold is zero', async () => {
		expect.assertions(2);
		const zeroThresholdGame = policyGame('balanced', 0);
		zeroThresholdGame.stores[0]!.products[0]!.reorderThreshold = 0;
		renderInspector({ game: zeroThresholdGame, store: zeroThresholdGame.stores[0]! });

		expect(productTile().classList.contains('low-stock')).toBe(true);
		expect((productTile().querySelector('meter') as HTMLMeterElement).value).toBe(0);
	});

	it('follows Lean levels: healthy shelf, effective tooltip, and meter target', async () => {
		expect.assertions(4);
		renderPolicy('lean', 35);

		expect(productTile().classList.contains('low-stock')).toBe(false);
		expect(productTile().title).toBe('Snacks · 35 / 75 (100)');
		expect((productTile().querySelector('meter') as HTMLMeterElement).max).toBe(75);
		await expect.element(page.getByText('1 product needs import')).not.toBeInTheDocument();
	});

	it('follows Deep levels: badge, effective tooltip, and attention line', async () => {
		expect.assertions(3);
		renderPolicy('generous', 35);

		expect(productTile().classList.contains('low-stock')).toBe(true);
		expect(productTile().title).toBe('Snacks · 35 / 125 (100)');
		await expect.element(page.getByText('1 product needs import')).toBeVisible();
	});

	// The mounted inspector must combine caller-owned scoped-policy contexts
	// with the shared cycle-risk read model. The risk cases below vary current
	// stock because target sizing no longer clears an acute run-dry risk.
	const scopedGame = (withOverride: boolean, quantity = 20): GameState => {
		const scopedStore: Store = {
			...store,
			id: 'store-scoped',
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity }],
					reorderThreshold: 10,
					// Target sizing does not clear the acute risk; current stock does.
					targetStock: 80,
					sellingPrice: 5
				}
			]
		};
		return {
			...defaultGame,
			stores: [scopedStore],
			policyOverrides: withOverride
				? [
						{
							scope: { kind: 'store' as const, storeId: scopedStore.id },
							values: { inventory: 'lean' as const }
						}
					]
				: [],
			// Seven flat 10-unit sales days cap the cycle at 70; day 1 projects a
			// 70-unit need across the 7 inclusive sales days to the next check.
			reports: Array.from({ length: 7 }, (_, index) => ({
				day: index + 1,
				storeReports: [
					{
						storeId: scopedStore.id,
						productReports: [{ productId: 'snacks', unitsSold: 10, stockoutLostDemand: 0 }],
						replenishment: null
					}
				]
			})) as GameState['reports']
		};
	};

	it('flags cycle risk on the mounted inspector when the shelf cannot cover the cycle', async () => {
		expect.assertions(4);
		const leanGame = scopedGame(true);
		renderInspector({ game: leanGame, store: leanGame.stores[0]! });

		expect(productTile().title).toBe('Snacks · 20 / 60 (80)');
		expect((productTile().querySelector('meter') as HTMLMeterElement).max).toBe(60);
		expect(productTile().style.getPropertyValue('--meter-color')).toBe('var(--brass-700)');
		await expect.element(page.getByText('1 product at risk')).toBeVisible();
	});

	it('uses the scoped effective threshold at the low-stock boundary', async () => {
		expect.assertions(4);
		const boundaryGame = scopedGame(true, 8);
		renderInspector({ game: boundaryGame, store: boundaryGame.stores[0]! });

		expect(productTile().classList.contains('low-stock')).toBe(false);
		expect(productTile().title).toBe('Snacks · 8 / 60 (80)');
		await expect.element(page.getByText('1 product needs import')).not.toBeInTheDocument();
		await expect.element(page.getByText('1 product at risk')).toBeVisible();
	});

	it('shows Needs import below the scoped effective threshold', async () => {
		expect.assertions(3);
		const lowGame = scopedGame(true, 7);
		renderInspector({ game: lowGame, store: lowGame.stores[0]! });

		expect(productTile().classList.contains('low-stock')).toBe(true);
		await expect.element(page.getByText('1 product needs import')).toBeVisible();
		await expect.element(page.getByText('1 product at risk')).not.toBeInTheDocument();
	});

	it('clears the risk attention line when current stock covers the projected need', async () => {
		expect.assertions(4);
		const coveredGame = scopedGame(false, 70);
		renderInspector({ game: coveredGame, store: coveredGame.stores[0]! });

		expect(productTile().title).toBe('Snacks · 70 / 80');
		expect((productTile().querySelector('meter') as HTMLMeterElement).max).toBe(80);
		// 70 on hand meets the 70-unit projection: no risk line and no masked
		// higher tier either.
		await expect.element(page.getByText('1 product at risk')).not.toBeInTheDocument();
		await expect.element(page.getByText(/needs import/i)).not.toBeInTheDocument();
	});
});
