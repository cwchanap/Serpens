import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { UI_ICON_ART } from '$lib/assets/gameArt';
import { getIndustryTilesByResource } from '$lib/game/industry';
import { buildIndustrialBuilding } from '$lib/game/industryPlacement';
import type { MapNeed, MapNeeds } from '$lib/game/mapNeeds';
import { createNewGame } from '$lib/game/state';
import type { GameState, RecurringRoute, TransferOrder, WorldCityId } from '$lib/game/types';
import { createCityMapSnapshot, type CityMapSnapshot } from '$lib/game/mapRender';
import { createIndustryMapSnapshot, type IndustryMapSnapshot } from '$lib/game/industryMapRender';
import type { MapActivityBatch } from '$lib/game/mapActivityFeedback';
import type { MutationAvailability } from './gameRouteController';
import { createI18n, type I18nBundle } from '$lib/i18n';
import { createRoutePreviewGame } from './routePreviewGame';
import { createMapSession, type MapSessionCommands } from './mapSession.svelte';
import CityMap from '$lib/components/game/CityMap.svelte';
import IndustryMap from '$lib/components/game/IndustryMap.svelte';
import MapSurfaceHost from './MapSurfaceHost.svelte';

vi.mock('phaser');
vi.mock('$lib/components/game/CityMap.svelte', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/components/game/CityMap.svelte')>();
	return { ...original, default: vi.fn(original.default) };
});
vi.mock('$lib/components/game/IndustryMap.svelte', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/components/game/IndustryMap.svelte')>();
	return { ...original, default: vi.fn(original.default) };
});
vi.mock('$lib/game/mapRender', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/mapRender')>();
	return { ...actual, createCityMapSnapshot: vi.fn(actual.createCityMapSnapshot) };
});
vi.mock('$lib/game/industryMapRender', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/game/industryMapRender')>();
	return { ...actual, createIndustryMapSnapshot: vi.fn(actual.createIndustryMapSnapshot) };
});

function allAvailability(overrides: Partial<MutationAvailability> = {}): MutationAvailability {
	return {
		pending: false,
		advanceDay: true,
		resolveDecision: true,
		updatePolicy: true,
		scopedPolicy: true,
		delegation: true,
		openWorldCity: true,
		setRetailSupplySource: true,
		manageLogistics: true,
		createRecurringRoute: true,
		updateRecurringRoute: true,
		pauseRecurringRoute: true,
		resumeRecurringRoute: true,
		openStore: true,
		upgradeStore: true,
		hireStaff: true,
		assignStaff: true,
		unassignStaff: true,
		releaseStaff: true,
		promoteStaff: true,
		updateStoreSellingPrice: true,
		updateStoreInventoryTargets: true,
		updateStoreProductBrand: true,
		buildIndustrialBuilding: true,
		upgradeIndustrialBuilding: true,
		buildRail: true,
		upgradeRail: true,
		demolishRail: true,
		borrow: true,
		repayLoan: true,
		payOffLoan: true,
		refinanceLoan: true,
		financeWorldCity: true,
		financeRetailStore: true,
		financeIndustrialBuilding: true,
		foundStore: true,
		...overrides
	};
}

function worldGame(): GameState {
	const base = createNewGame('convenience', 20260830);
	const route: RecurringRoute = {
		id: 'route-1',
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'water',
		capacity: 30,
		frequencyDays: 3,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 1,
		state: 'active',
		nextDispatchOnDay: 7
	};
	return { ...base, logistics: { ...base.logistics, recurringRoutes: [route] } };
}

const delivered: TransferOrder = {
	id: 'transfer-7',
	source: { kind: 'manual' },
	originCityId: 'industry-city',
	destinationCityId: 'breadbasket-basin',
	materialId: 'water',
	quantity: 12,
	createdOnDay: 5,
	dispatchedOnDay: 6,
	arrivalOnDay: 9,
	transportCost: 24,
	status: 'delivered'
};

interface Holder {
	game: GameState | null;
	fallback: GameState;
	availability: MutationAvailability;
	allowedWorldCityIds: WorldCityId[];
}

function baseHolder(): Holder {
	return {
		game: worldGame(),
		fallback: createRoutePreviewGame(),
		availability: allAvailability(),
		allowedWorldCityIds: ['harbor-city', 'industry-city', 'breadbasket-basin', 'garden-borough']
	};
}

function emptyNeeds(): MapNeeds {
	return { stores: new Map(), buildings: new Map() };
}

function gameWithStoreAndBuilding(): GameState {
	const base = { ...worldGame(), cash: 100_000 };
	const city = base.industryCities[0]!;
	const grainTile = getIndustryTilesByResource(city, 'grain-field')[0]!;
	return buildIndustrialBuilding(base, {
		tileId: grainTile.id,
		buildingTypeId: 'grain-farm'
	});
}

interface SurfaceProps {
	session: ReturnType<typeof createMapSession>;
	game: GameState | null;
	fallback: GameState;
	i18n: I18nBundle;
	retailPlacementPreview: null;
	industryPlacementPreview: null;
	railPreviewRender: null;
	activity: MapActivityBatch;
	isMapPaused: boolean;
	railKeyboardEnabled: boolean;
	needs: MapNeeds;
	railActive: boolean;
	disabledReason: string | null;
	onCancelRailBuild: () => void;
}

function mountSurface(holder: Holder = baseHolder(), overrides: Partial<SurfaceProps> = {}) {
	const live = $state(holder);
	const commands = {
		selectReadOnlyTile: vi.fn(),
		selectWorldCity: vi.fn(async () => ({ status: 'sandbox-committed' as const })),
		openWorldCity: vi.fn(async () => ({ status: 'sandbox-committed' as const }))
	};
	const session = createMapSession({
		getGame: () => live.game,
		getFallback: () => live.fallback,
		getI18n: () => createI18n('en'),
		getAvailability: () => live.availability,
		getAllowedWorldCityIds: () => live.allowedWorldCityIds,
		getWorldSelectionAvailable: () => true,
		getFocusedLogisticsRouteId: () => null,
		tryConstructionClick: () => false,
		onCancelConstruction: () => {},
		onClearLogisticsFocus: () => {},
		onReviewPurchase: () => {},
		commands: commands as unknown as MapSessionCommands
	});
	commands.selectReadOnlyTile.mockImplementation((kind: 'retail' | 'industry', tileId: string) =>
		session.acceptReadOnlySelection(kind, tileId)
	);
	const props: SurfaceProps = {
		session,
		game: live.game,
		fallback: live.fallback,
		i18n: createI18n('en'),
		retailPlacementPreview: null,
		industryPlacementPreview: null,
		railPreviewRender: null,
		activity: { seq: 0, activities: [] },
		isMapPaused: false,
		railKeyboardEnabled: true,
		needs: emptyNeeds(),
		railActive: false,
		disabledReason: null,
		onCancelRailBuild: vi.fn(),
		...overrides
	};
	const result = render(MapSurfaceHost, props);
	/** Re-renders with the holder's current live values, as the page would. */
	function sync(): void {
		void result.rerender({
			...props,
			game: live.game,
			fallback: live.fallback
		});
	}
	return { result, session, commands, holder: live, props, sync };
}

describe('MapSurfaceHost', () => {
	it('keeps visited surfaces mounted and exposes only the active surface', async () => {
		const mounted = mountSurface({ ...baseHolder(), game: null });
		mounted.session.setView('world');

		// Await each view's surface before counting: template updates flush
		// asynchronously after the session write.
		await expect.element(page.getByRole('region', { name: /world map/i })).toBeVisible();
		expect(document.querySelectorAll('.map-surface')).toHaveLength(2);
		expect(document.querySelectorAll('.active-map-surface')).toHaveLength(1);
		await expect
			.element(page.getByRole('region', { name: /industry map/i }))
			.not.toBeInTheDocument();
		await page.getByRole('button', { name: /^Harbor City$/i }).click();
		// The pre-game world node forwards through the session's selection.
		expect(mounted.session.selectedWorldCityId).toBe('harbor-city');

		mounted.session.setView('retail');
		await expect.element(page.getByRole('region', { name: /city map/i })).toBeVisible();
		mounted.session.setView('industry');
		await expect.element(page.getByRole('region', { name: /industry map/i })).toBeVisible();

		expect(document.querySelectorAll('.map-surface')).toHaveLength(3);
		expect(document.querySelectorAll('.active-map-surface')).toHaveLength(1);
	});

	it('forwards world logistics route summaries and selection through the active surface', async () => {
		const mounted = mountSurface();
		mounted.session.setView('world');

		await expect.element(page.getByTestId('world-logistics-routes')).toBeVisible();
		await expect
			.element(page.getByTestId('world-logistics-route-route-1'))
			.toHaveAttribute('data-selected', 'false');
		const routeButton = page.getByRole('button', {
			name: /Industry City to Breadbasket Basin.*Water/i
		});
		await expect.element(routeButton).toBeVisible();
		await routeButton.click();
		expect(mounted.session.selectedLogisticsRouteId).toBe('route-1');
		await expect
			.element(page.getByTestId('world-logistics-route-route-1'))
			.toHaveAttribute('data-selected', 'true');

		// Selecting an unrecognized city id still clears the logistics route selection
		mounted.session.clearSelection('logisticsRoute');
		expect(mounted.session.selectedLogisticsRouteId).toBeNull();
	});

	it('exposes the latest delivered transfer for the selected world city through the session', async () => {
		const mounted = mountSurface({
			...baseHolder(),
			game: {
				...worldGame(),
				logistics: { ...worldGame().logistics, transferOrders: [delivered] }
			}
		});
		mounted.session.setView('world');
		await expect.element(page.getByRole('region', { name: /world map/i })).toBeVisible();
		// Breadbasket Basin is a locked industry city: inspecting it keeps the
		// world view while the delivered transfer surfaces for it.
		await mounted.session.selectWorldCity('breadbasket-basin');
		await vi.waitFor(() => {
			expect(mounted.session.latestDeliveredTransfer?.id).toBe('transfer-7');
		});
	});

	it('derives both map snapshots itself from the live game or fallback', async () => {
		const mounted = mountSurface();
		const store = mounted.holder.game!.stores[0]!;
		// Settle the mount and visit both surfaces (an unvisited surface never
		// derives its snapshot), then observe only selection-driven recomputes.
		await expect.element(page.getByRole('region', { name: /city map/i })).toBeVisible();
		mounted.session.setView('industry');
		await expect.element(page.getByRole('region', { name: /industry map/i })).toBeVisible();
		vi.mocked(createCityMapSnapshot).mockClear();
		vi.mocked(createIndustryMapSnapshot).mockClear();

		mounted.session.acceptReadOnlySelection('retail', store.tileId);
		await vi.waitFor(() => {
			expect(vi.mocked(createCityMapSnapshot).mock.lastCall?.[1]).toBe(store.tileId);
		});
		expect(vi.mocked(createCityMapSnapshot).mock.lastCall?.[0]).toBe(mounted.holder.game);

		mounted.session.acceptReadOnlySelection('industry', '3,3');
		await vi.waitFor(() => {
			expect(vi.mocked(createIndustryMapSnapshot).mock.lastCall?.[1]).toBe('3,3');
		});
		expect(vi.mocked(createIndustryMapSnapshot).mock.lastCall?.[0]).toBe(mounted.holder.game);

		// A missing game falls back to the single per-instance preview game.
		mounted.holder.game = null;
		mounted.sync();
		await vi.waitFor(() => {
			expect(vi.mocked(createCityMapSnapshot).mock.lastCall?.[0]).toBe(mounted.holder.fallback);
		});
		expect(vi.mocked(createIndustryMapSnapshot).mock.lastCall?.[0]).toBe(mounted.holder.fallback);
		// Placement previews thread straight through to the render inputs.
		expect(vi.mocked(createIndustryMapSnapshot).mock.lastCall?.[3]).toBeNull();
	});

	it('passes store and building needs into the active snapshots and clears them with the alert', async () => {
		const game = gameWithStoreAndBuilding();
		const store = game.stores[0]!;
		const building = game.industrialBuildings[0]!;
		const otherCityStore = { ...store, id: 'store-other-city', cityId: 'campus-junction' };
		const otherCityBuilding = {
			...building,
			id: 'building-other-city',
			cityId: 'breadbasket-basin'
		};
		const storeNeed: MapNeed = {
			kind: 'store-understaffed',
			picture: UI_ICON_ART.people,
			tone: 'danger'
		};
		const buildingNeed: MapNeed = {
			kind: 'industry-rail-disconnected',
			picture: UI_ICON_ART.rail,
			tone: 'danger'
		};
		const otherNeed: MapNeed = {
			kind: 'store-stock',
			picture: UI_ICON_ART.alert,
			tone: 'danger'
		};
		const needs: MapNeeds = {
			stores: new Map([
				[store.id, storeNeed],
				[otherCityStore.id, otherNeed]
			]),
			buildings: new Map([
				[building.id, buildingNeed],
				[otherCityBuilding.id, otherNeed]
			])
		};
		const mounted = mountSurface(
			{
				...baseHolder(),
				game: {
					...game,
					stores: [store, otherCityStore],
					industrialBuildings: [building, otherCityBuilding]
				}
			},
			{ needs }
		);
		await expect.element(page.getByRole('region', { name: /city map/i })).toBeVisible();
		mounted.session.setView('industry');
		await expect.element(page.getByRole('region', { name: /industry map/i })).toBeVisible();

		const cityProps = () =>
			vi.mocked(CityMap).mock.calls.at(-1)![1] as { snapshot?: CityMapSnapshot };
		const industryProps = () =>
			vi.mocked(IndustryMap).mock.calls.at(-1)![1] as { snapshot?: IndustryMapSnapshot };

		await vi.waitFor(() => {
			const snapshot = cityProps().snapshot;
			expect(snapshot?.stores.map((entry) => entry.id)).toEqual([store.id]);
			expect(snapshot?.stores[0]?.need).toEqual(storeNeed);
		});
		await vi.waitFor(() => {
			const snapshot = industryProps().snapshot;
			expect(snapshot?.buildings.map((entry) => entry.id)).toEqual([building.id]);
			expect(snapshot?.buildings[0]?.need).toEqual(buildingNeed);
		});

		await mounted.result.rerender({ ...mounted.props, needs: emptyNeeds() });
		await vi.waitFor(() => {
			expect(cityProps().snapshot?.stores[0]?.need).toBeNull();
		});
		await vi.waitFor(() => {
			expect(industryProps().snapshot?.buildings[0]?.need).toBeNull();
		});
	});

	it('forwards rail build mode to the industry map', async () => {
		const mounted = mountSurface();
		await expect.element(page.getByRole('region', { name: /city map/i })).toBeVisible();
		mounted.session.setView('industry');
		await expect.element(page.getByRole('region', { name: /industry map/i })).toBeVisible();
		const railActive = () =>
			(vi.mocked(IndustryMap).mock.calls.at(-1)![1] as { railActive?: boolean }).railActive;
		expect(railActive()).toBe(false);

		await mounted.result.rerender({ ...mounted.props, railActive: true });
		await vi.waitFor(() => expect(railActive()).toBe(true));

		await mounted.result.rerender({ ...mounted.props, railActive: false });
		await vi.waitFor(() => expect(railActive()).toBe(false));
	});

	it('forwards Inspect land from the session to the city map', async () => {
		const mounted = mountSurface();
		await expect.element(page.getByRole('region', { name: /city map/i })).toBeVisible();
		const inspectLand = () => vi.mocked(CityMap).mock.calls.at(-1)![1] as { inspectLand?: boolean };
		expect(inspectLand().inspectLand).toBe(false);

		mounted.session.setInspectLand(true);
		await vi.waitFor(() => {
			expect(inspectLand().inspectLand).toBe(true);
		});

		mounted.session.setInspectLand(false);
		await vi.waitFor(() => {
			expect(inspectLand().inspectLand).toBe(false);
		});
	});
});
