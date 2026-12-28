import '$lib/styles/tokens.css';
import { flushSync } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createNewGame } from '$lib/game/state';
import type { GameState } from '$lib/game/types';
import {
	createBrowserSaveRepository,
	BROWSER_SAVE_STORAGE_KEY
} from '$lib/persistence/browserSaveRepository';
import {
	createAutoSaveRecord,
	createEmptySaveStore,
	validateSaveStoreSnapshot
} from '$lib/persistence/saveCodec';
import { createSaveRepository } from '$lib/persistence/saveRepositoryFactory';
import { DEFAULT_AUDIO_PREFERENCES } from '$lib/audio/audioPreferences';
import type { RecurringRouteInput } from '$lib/game/interCityLogistics';
import MapInspectorHost from './MapInspectorHost.svelte';
import ManagementPanelHost from './ManagementPanelHost.svelte';
import { createMapSession } from './mapSession.svelte';
import RetailSimulationPage from './+page.svelte';

vi.mock('phaser');

vi.mock('$lib/persistence/saveRepositoryFactory', () => ({ createSaveRepository: vi.fn() }));
vi.mock('./saveUi.svelte', { spy: true });
vi.mock('./mapSession.svelte', { spy: true });
vi.mock('./MapInspectorHost.svelte', async (importOriginal) => {
	const original = await importOriginal<typeof import('./MapInspectorHost.svelte')>();
	return { ...original, default: vi.fn(original.default) };
});
vi.mock('./ManagementPanelHost.svelte', async (importOriginal) => {
	const original = await importOriginal<typeof import('./ManagementPanelHost.svelte')>();
	return { ...original, default: vi.fn(original.default) };
});
vi.mock('$lib/audio/audioController', () => ({
	createGameAudioController: () => ({
		unlock: async () => {},
		setActiveBgm: () => {},
		playSfx: async () => {},
		getPreferences: () => DEFAULT_AUDIO_PREFERENCES,
		updatePreferences: () => {},
		destroy: async () => {}
	})
}));
afterEach(() => {
	vi.restoreAllMocks();
	window.history.replaceState(null, '', window.location.pathname);
});

function repository(game: GameState | null = null) {
	const storage = new Map<string, string>();
	if (game !== null) {
		storage.set(
			BROWSER_SAVE_STORAGE_KEY,
			JSON.stringify(
				validateSaveStoreSnapshot({
					...createEmptySaveStore(),
					autoSave: createAutoSaveRecord(game, new Date('2026-08-01T12:00:00.000Z'))
				})
			)
		);
	}
	return createBrowserSaveRepository({
		getItem: (key) => storage.get(key) ?? null,
		setItem: (key, value) => void storage.set(key, value),
		removeItem: (key) => void storage.delete(key)
	});
}

function seededGame(): GameState {
	return { ...createNewGame('convenience', 20260810), cash: 1_000_000 };
}

function mountSeededPage(game: GameState = seededGame()) {
	vi.mocked(createSaveRepository).mockResolvedValue(repository(game));
	window.history.replaceState(null, '', '?ui-comparison=1');
	return render(RetailSimulationPage);
}

function mountedSession() {
	return vi.mocked(createMapSession).mock.results.at(-1)!.value;
}

function routePreset(): RecurringRouteInput {
	return {
		originCityId: 'breadbasket-basin',
		destinationCityId: 'industry-city',
		materialId: 'grain',
		capacity: 12,
		frequencyDays: 1,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 0
	};
}

/** The live management owner the page handed to its (mocked) panel host. */
function managementUi() {
	return vi.mocked(ManagementPanelHost).mock.calls.at(-1)![1].ui;
}

/** Seeds logistics handoff state through the real page wiring. */
function seedInspectorHandoff(handoff: { routeId: string } | RecurringRouteInput): void {
	const props = vi.mocked(MapInspectorHost).mock.calls.at(-1)![1];
	flushSync(() => {
		if ('routeId' in handoff) props.onManageLogisticsRoute!(handoff.routeId);
		else props.onAddIndustryRoute!(handoff);
	});
}

/** Hides management through Saves — the hide that keeps the focus atoms. */
async function hideThroughSaves(): Promise<void> {
	const { createSaveUi } = await import('./saveUi.svelte');
	const ui = vi.mocked(createSaveUi).mock.results.at(-1)!.value;
	flushSync(() => ui.open());
	flushSync(() => ui.close());
}

it('reopens routes fresh from the Supply bar/tabs and from the l shortcut after a hide', async () => {
	expect.assertions(9);
	vi.mocked(createSaveRepository).mockResolvedValue(repository());
	await page.viewport(1280, 800);
	const view = render(RetailSimulationPage);
	try {
		// Supply bar button: a planner preset must not survive the saves hide.
		seedInspectorHandoff(routePreset());
		expect(managementUi().logisticsRoutePreset).toEqual(routePreset());
		await hideThroughSaves();
		expect(managementUi().logisticsRoutePreset).toEqual(routePreset());
		await page
			.getByRole('navigation', { name: /main bar/i })
			.getByRole('button', { name: /^supply(?: \(|$)/i })
			.click();
		await page
			.getByRole('dialog', { name: 'Supply' })
			.getByRole('button', { name: 'Routes', exact: true })
			.click();
		expect(managementUi().activeDestination).toBe('supply');
		expect(managementUi().activeTab).toBe('routes');
		expect(managementUi().logisticsRoutePreset).toBeNull();

		// A focused-route handoff must not survive the hide either.
		seedInspectorHandoff({ routeId: 'stale-route' });
		expect(managementUi().focusedLogisticsRouteId).toBe('stale-route');
		await hideThroughSaves();
		await userEvent.keyboard('l');
		expect(managementUi().activeDestination).toBe('supply');
		expect(managementUi().activeTab).toBe('routes');
		expect(managementUi().focusedLogisticsRouteId).toBeNull();
	} finally {
		await view.unmount();
	}
});

it('keeps the placement cancel control clear of desktop frame chrome', async () => {
	await page.viewport(1280, 720);
	const view = mountSeededPage();
	try {
		await expect.element(page.getByTestId('opening-guidance')).toBeVisible();
		// Dismiss through the DOM as setup: this test's subject is the placement
		// Cancel control, not whether the guidance Dismiss button itself is clickable.
		const dismiss = await page.getByTestId('opening-guidance-dismiss').element();
		if (!(dismiss instanceof HTMLElement))
			throw new Error('Guidance dismiss is not an HTML element');
		dismiss.click();
		await expect.element(page.getByTestId('opening-guidance')).not.toBeInTheDocument();

		const mainBar = page.getByRole('navigation', { name: /main bar/i });
		await mainBar.getByRole('button', { name: /^build$/i }).click();
		await page
			.getByRole('dialog', { name: /build menu/i })
			.getByRole('button', { name: /build convenience store/i })
			.click();
		const placementStatus = page.getByRole('status', { name: /placement status/i });
		await expect.element(placementStatus).toBeVisible();

		const cancel = await placementStatus.getByRole('button', { name: /^cancel$/i }).element();
		const box = cancel.getBoundingClientRect();
		const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
		expect(cancel === hit || cancel.contains(hit)).toBe(true);

		const placementBox = (await placementStatus.element()).getBoundingClientRect();
		const chromeTops = Array.from(
			document.querySelectorAll('[data-frame-part="bottom-bar"], [data-frame-part="time-controls"]')
		).map((element) => element.getBoundingClientRect().top);
		expect(placementBox.bottom).toBeLessThanOrEqual(Math.min(...chromeTops) + 1);

		await placementStatus.getByRole('button', { name: /^cancel$/i }).click();
		await expect.element(placementStatus).not.toBeInTheDocument();
	} finally {
		await view.unmount();
	}
});

it('keeps placement cancel reachable above the rejection drawer on phones', async () => {
	await page.viewport(390, 720);
	const game = seededGame();
	const view = mountSeededPage(game);
	try {
		await expect.element(page.getByTestId('opening-guidance')).toBeVisible();
		const dismiss = await page.getByTestId('opening-guidance-dismiss').element();
		if (!(dismiss instanceof HTMLElement))
			throw new Error('Guidance dismiss is not an HTML element');
		dismiss.click();
		await expect.element(page.getByTestId('opening-guidance')).not.toBeInTheDocument();

		const mainBar = page.getByRole('navigation', { name: /main bar/i });
		await mainBar.getByRole('button', { name: /^build$/i }).click();
		await page
			.getByRole('dialog', { name: /build menu/i })
			.getByRole('button', { name: /build convenience store/i })
			.click();
		const placementStatus = page.getByRole('status', { name: /placement status/i });
		await expect.element(placementStatus).toBeVisible();

		const retailCity = game.cities.find((city) => city.id === game.activeCityId);
		const roadTile = retailCity?.tiles.find((tile) => tile.feature === 'road');
		if (!roadTile) throw new Error('Seeded city has no road tile');
		flushSync(() => mountedSession().selectRetailTile(roadTile.id));
		await expect.element(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();

		const cancel = await placementStatus.getByRole('button', { name: /^cancel$/i }).element();
		const cancelBox = cancel.getBoundingClientRect();
		const hit = document.elementFromPoint(
			cancelBox.x + cancelBox.width / 2,
			cancelBox.y + cancelBox.height / 2
		);
		expect(cancel === hit || cancel.contains(hit)).toBe(true);

		const drawer = await page.getByRole('dialog', { name: /tile details/i }).element();
		const drawerBox = drawer.getBoundingClientRect();
		expect(drawerBox.bottom).toBeLessThanOrEqual(cancelBox.top + 1);
		const restingDrawerBottom = window.innerHeight - 152;
		expect(drawerBox.bottom).toBeLessThan(restingDrawerBottom - 1);

		await placementStatus.getByRole('button', { name: /^cancel$/i }).click();
		await expect.element(placementStatus).not.toBeInTheDocument();
		flushSync(() => mountedSession().selectRetailTile(game.stores[0]!.tileId));
		const resetDrawer = await page.getByRole('dialog', { name: /tile details/i }).element();
		expect(resetDrawer.getBoundingClientRect().bottom).toBeCloseTo(restingDrawerBottom, 0);
	} finally {
		await view.unmount();
	}
});

it('keeps placement cancel reachable beside the wide drawer above the phone breakpoint', async () => {
	await page.viewport(768, 1024);
	const game = seededGame();
	const view = mountSeededPage(game);
	try {
		await expect.element(page.getByTestId('opening-guidance')).toBeVisible();

		await userEvent.keyboard('2');
		await expect.element(page.getByRole('heading', { name: /industry city/i })).toBeVisible();

		const mainBar = page.getByRole('navigation', { name: /main bar/i });
		await mainBar.getByRole('button', { name: /^build$/i }).click();
		await page
			.getByRole('dialog', { name: /build menu/i })
			.getByRole('button', { name: /build water pump/i })
			.click();
		const placementStatus = page.getByRole('status', { name: /placement status/i });
		await expect.element(placementStatus).toBeVisible();

		const industryCity = game.industryCities.find((city) => city.id === game.activeIndustryCityId)!;
		const plainTile = industryCity.tiles.find((tile) => !tile.locked && tile.resource === null)!;
		flushSync(() => mountedSession().selectIndustryTile(plainTile.id));
		await expect.element(placementStatus).toHaveTextContent(/requires water source/i);
		await expect
			.element(page.getByRole('dialog', { name: /industry tile details/i }))
			.toBeVisible();

		const cancel = await placementStatus.getByRole('button', { name: /^cancel$/i }).element();
		const cancelBox = cancel.getBoundingClientRect();
		const hit = document.elementFromPoint(
			cancelBox.x + cancelBox.width / 2,
			cancelBox.y + cancelBox.height / 2
		);
		expect(cancel === hit || cancel.contains(hit)).toBe(true);

		await placementStatus.getByRole('button', { name: /^cancel$/i }).click();
		await expect.element(placementStatus).not.toBeInTheDocument();
	} finally {
		await view.unmount();
	}
});

it('keeps destination, retail placement and rail placement mutually exclusive', async () => {
	await page.viewport(1280, 800);
	const view = mountSeededPage();
	try {
		const session = mountedSession();
		await vi.waitFor(() => expect(session.selectedTileId).not.toBeNull());
		const mainBar = page.getByRole('navigation', { name: /main bar/i });

		// Opening a destination clears the map selection left from bootstrap.
		await mainBar.getByRole('button', { name: /^money(?: \(|$)/i }).click();
		await expect.element(page.getByRole('dialog', { name: 'Money' })).toBeVisible();
		expect(managementUi().activeDestination).toBe('money');
		expect(session.selectedTileId).toBeNull();

		// The build tray replaces the destination; choosing an option starts placement.
		await mainBar.getByRole('button', { name: /^build$/i }).click();
		await expect.element(page.getByRole('dialog', { name: /build menu/i })).toBeVisible();
		expect(managementUi().activeDestination).toBeNull();
		await page
			.getByRole('dialog', { name: /build menu/i })
			.getByRole('button', { name: /build convenience store/i })
			.click();
		await expect.element(page.getByRole('status', { name: /placement status/i })).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: /build menu/i })).not.toBeInTheDocument();

		// Opening a destination cancels the armed placement.
		await mainBar.getByRole('button', { name: /^stores(?: \(|$)/i }).click();
		await expect.element(page.getByRole('dialog', { name: 'Stores' })).toBeVisible();
		await expect
			.element(page.getByRole('status', { name: /placement status/i }))
			.not.toBeInTheDocument();
		expect(managementUi().activeDestination).toBe('stores');

		// Rail construction is a construction start too: starting it closes the
		// destination, and opening a destination cancels it.
		await userEvent.keyboard('2');
		await expect.element(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
		await mainBar.getByRole('button', { name: /^supply(?: \(|$)/i }).click();
		await expect.element(page.getByRole('dialog', { name: 'Supply' })).toBeVisible();
		await mainBar.getByRole('button', { name: 'Build rail', exact: true }).click();
		await expect.element(page.getByRole('status', { name: /placement status/i })).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: 'Supply' })).not.toBeInTheDocument();
		expect(managementUi().activeDestination).toBeNull();
		await mainBar.getByRole('button', { name: /^money(?: \(|$)/i }).click();
		await expect.element(page.getByRole('dialog', { name: 'Money' })).toBeVisible();
		await expect
			.element(page.getByRole('status', { name: /placement status/i }))
			.not.toBeInTheDocument();
	} finally {
		await view.unmount();
	}
});

it('closes a destination on map selection and clears a store selection on destination open', async () => {
	await page.viewport(1280, 800);
	const game = seededGame();
	const store = game.stores[0]!;
	const view = mountSeededPage(game);
	try {
		const session = mountedSession();
		await vi.waitFor(() => expect(session.selectedTileId).not.toBeNull());
		const tileDialog = page.getByRole('dialog', { name: /tile details/i });
		await expect.element(tileDialog).toBeVisible();
		const mainBar = page.getByRole('navigation', { name: /main bar/i });

		await mainBar.getByRole('button', { name: /^money(?: \(|$)/i }).click();
		await expect.element(page.getByRole('dialog', { name: 'Money' })).toBeVisible();
		await expect.element(tileDialog).not.toBeInTheDocument();
		expect(session.selectedTileId).toBeNull();

		// Selecting a map tile closes the open destination and opens its card.
		session.selectRetailTile(store.tileId);
		await expect.element(tileDialog).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: 'Money' })).not.toBeInTheDocument();
		expect(managementUi().activeDestination).toBeNull();
	} finally {
		await view.unmount();
	}
});

it('closes store detail when switching maps so the next store click shows its tile card', async () => {
	await page.viewport(1280, 800);
	const game = seededGame();
	const store = game.stores[0]!;
	const view = mountSeededPage(game);
	try {
		const session = mountedSession();
		await vi.waitFor(() => expect(session.selectedTileId).not.toBeNull());
		await page.getByRole('button', { name: /open details/i }).click();
		const storeDetail = page.getByRole('dialog').filter({
			has: page.getByRole('tab', { name: /^stock$/i })
		});
		await expect.element(storeDetail).toBeVisible();

		await page.getByRole('button', { name: /industry city map/i }).click();
		await expect.element(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
		await expect.element(storeDetail).not.toBeInTheDocument();

		await page.getByRole('button', { name: /retail city map/i }).click();
		await expect.element(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
		session.selectRetailTile(store.tileId);
		await expect.element(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();
		await expect.element(storeDetail).not.toBeInTheDocument();
	} finally {
		await view.unmount();
	}
});

it('inerts the frame behind the page-level finance review modal', async () => {
	await page.viewport(1280, 800);
	const base = createNewGame('convenience', 20260810);
	const game: GameState = {
		...base,
		cash: 10_000,
		world: {
			...base.world,
			revealedCityIds: [...base.world.revealedCityIds, 'breadbasket-basin']
		}
	};
	const view = mountSeededPage(game);
	try {
		const session = mountedSession();
		await vi.waitFor(() => expect(session.selectedTileId).not.toBeNull());
		await page.getByRole('button', { name: /world map/i }).click();
		await expect.element(page.getByRole('region', { name: /world map/i })).toBeVisible();
		await page
			.getByRole('group', { name: 'Cities', exact: true })
			.getByRole('button', { name: /breadbasket basin/i })
			.click();
		await expect.element(page.getByRole('dialog', { name: 'City details' })).toBeVisible();
		await page.getByRole('button', { name: 'Finance opening', exact: true }).click();
		await expect.element(page.getByRole('dialog', { name: 'Review financing' })).toBeVisible();

		await vi.waitFor(() => {
			for (const part of ['top-strip', 'alert-column', 'time-controls', 'bottom-bar']) {
				expect(document.querySelector(`[data-frame-part="${part}"]`)?.hasAttribute('inert')).toBe(
					true
				);
			}
		});
	} finally {
		await view.unmount();
	}
});
