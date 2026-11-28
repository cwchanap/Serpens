import { describe, expect, test, vi } from 'vitest';

const { tauriLoadMock } = vi.hoisted(() => ({ tauriLoadMock: vi.fn() }));

vi.mock('@tauri-apps/plugin-store', () => ({ load: tauriLoadMock }));

import { simulateDay } from '$lib/game/simulateDay';
import { initializeCityInventory, initializeRetailSupplyAssignment } from '$lib/game/cityInventory';
import {
	DEFAULT_RETAIL_CITY_HEIGHT,
	DEFAULT_RETAIL_CITY_WIDTH,
	generateCity
} from '$lib/game/city';
import { createFoundingFinanceState } from '$lib/game/finance';
import { createInitialEventRuntime } from '$lib/game/eventSelection';
import { createNewGame } from '$lib/game/state';
import type { GameState } from '$lib/game/types';
import {
	STARTER_STORE_CAP,
	WORLD_CITY_CATALOG,
	createInitialWorldProgress,
	refreshWorldProgress
} from '$lib/game/world';
import {
	createTauriSaveRepository,
	createTauriSaveRepositoryFromStore,
	SAVE_STORE_KEY,
	type StoreLike
} from './tauriSaveRepository';

class FakeStore implements StoreLike {
	readonly values = new Map<string, unknown>();
	saveCount = 0;

	async get<T>(key: string): Promise<T | null | undefined> {
		return this.values.get(key) as T | null | undefined;
	}

	async set(key: string, value: unknown): Promise<void> {
		this.values.set(key, value);
	}

	async save(): Promise<void> {
		this.saveCount += 1;
	}
}

function createCanonicalFixtureGame(game: GameState): GameState {
	let canonical: GameState = {
		...game,
		cityInventories: [],
		retailSupplyAssignments: []
	};

	for (const city of WORLD_CITY_CATALOG) {
		if (city.kind === 'industry') {
			canonical = initializeCityInventory(canonical, city.id);
		}
	}
	for (const city of WORLD_CITY_CATALOG) {
		if (city.kind === 'retail') {
			canonical = initializeRetailSupplyAssignment(canonical, city.id);
		}
	}

	return canonical;
}

function createFixtureRetailCity(): GameState['cities'][number] {
	return generateCity({
		id: 'harbor-city',
		name: 'Harbor City',
		width: DEFAULT_RETAIL_CITY_WIDTH,
		height: DEFAULT_RETAIL_CITY_HEIGHT,
		seed: 20260505
	});
}

function createGame(overrides: Partial<GameState> = {}): GameState {
	const day = overrides.day ?? 2;
	const {
		cityInventories: overrideCityInventories,
		retailSupplyAssignments: overrideRetailSupplyAssignments,
		...otherOverrides
	} = overrides;
	const game: GameState = {
		seed: 20260505,
		rngState: 99,
		day,
		cash: 11000,
		finance: overrides.finance ?? createFoundingFinanceState(day, 1000),
		policy: {
			pricing: 'standard',
			inventory: 'balanced',
			staffing: 'efficient',
			marketing: 'awareness',
			service: 'balanced'
		},
		policyOverrides: [],
		managerDelegations: [],
		managerActionHistory: [],
		scorecard: {
			profit: 55,
			customerSatisfaction: 60,
			staffMorale: 65,
			marketPosition: 50
		},
		world: createInitialWorldProgress(),
		storeCap: STARTER_STORE_CAP,
		cities: [createFixtureRetailCity()],
		activeCityId: 'harbor-city',
		industryCities: [
			{
				id: 'industry-city',
				name: 'Industry City',
				width: 1,
				height: 1,
				tiles: [
					{
						id: 'industry-city-0-0',
						cityId: 'industry-city',
						x: 0,
						y: 0,
						terrain: 'industrial',
						resource: null,
						locked: false
					}
				],
				rails: []
			}
		],
		activeIndustryCityId: 'industry-city',
		industrialBuildings: [],
		cityInventories: [],
		retailSupplyAssignments: [],
		logistics: {
			transferOrders: [],
			recurringRoutes: [],
			nextTransferSequence: 1,
			nextRouteSequence: 1
		},
		stores: [],
		competitors: [],
		staff: [],
		hiringCandidates: [],
		events: overrides.events ?? createInitialEventRuntime(20260505),
		decisions: [],
		progression: { claims: [] },
		reports: [],
		...otherOverrides
	};
	const canonical = createCanonicalFixtureGame(game);
	const cityInventories = overrideCityInventories ?? canonical.cityInventories;

	return {
		...game,
		cityInventories,
		retailSupplyAssignments: overrideRetailSupplyAssignments ?? canonical.retailSupplyAssignments
	};
}

function createCurrentGame(overrides: Partial<GameState> = {}): GameState {
	return refreshWorldProgress(createGame(overrides));
}

describe('Tauri save repository', () => {
	test('persists save snapshot through the Tauri store key', async () => {
		expect.assertions(5);
		const store = new FakeStore();
		const repository = createTauriSaveRepositoryFromStore(
			Promise.resolve(store),
			() => new Date('2026-05-05T12:00:00.000Z')
		);

		await repository.saveAuto(createGame({ day: 6 }));
		const slot = await repository.createManualSlot('Desktop Run', createCurrentGame({ day: 7 }));
		const summary = await repository.getSummary();

		expect(store.saveCount).toBe(2);
		expect(store.values.has(SAVE_STORE_KEY)).toBe(true);
		expect(summary.autoSave?.day).toBe(6);
		expect(summary.manualSlots[0]?.id).toBe(slot.id);
		expect((await repository.loadManualSlot(slot.id))?.game.day).toBe(7);
	});

	test('persists simulated stock and production reports through the Tauri store key', async () => {
		expect.assertions(6);
		const store = new FakeStore();
		const repository = createTauriSaveRepositoryFromStore(
			Promise.resolve(store),
			() => new Date('2026-05-08T12:00:00.000Z')
		);
		const game = simulateDay(createNewGame('convenience', 20260508));

		const slot = await repository.createManualSlot('Stock Run', game);
		const saved = await repository.loadManualSlot(slot.id);
		const report = saved?.game.reports[0];
		const productReport = report?.storeReports[0]?.productReports[0];

		expect(saved?.game.stores[0]?.products.length).toBeGreaterThan(0);
		expect(report?.importSpend).toBeGreaterThanOrEqual(0);
		expect(report?.productionReport.importSpend).toBeGreaterThanOrEqual(0);
		expect(report?.storeReports[0]?.productReports.length).toBeGreaterThan(0);
		expect(productReport?.warehouseUnits).toBeGreaterThanOrEqual(0);
		expect(productReport?.warehouseValue).toBeGreaterThanOrEqual(0);
	});

	test('resets null save data stored under the Tauri store key', async () => {
		expect.assertions(2);
		const store = new FakeStore();
		store.values.set(SAVE_STORE_KEY, null);
		const repository = createTauriSaveRepositoryFromStore(Promise.resolve(store));

		const summary = await repository.getSummary();

		expect(summary.autoSave).toBeNull();
		expect(summary.manualSlots).toEqual([]);
	});

	test('uses the current wall-clock time when createTauriSaveRepositoryFromStore is built without a now clock', async () => {
		expect.assertions(3);
		const before = Date.now();
		const store = new FakeStore();
		const repository = createTauriSaveRepositoryFromStore(Promise.resolve(store));

		const metadata = await repository.saveAuto(createGame({ day: 6 }));
		const after = Date.now();

		expect(metadata.kind).toBe('auto');
		expect(Number(new Date(metadata.updatedAt))).toBeGreaterThanOrEqual(before);
		expect(Number(new Date(metadata.updatedAt))).toBeLessThanOrEqual(after);
	});

	test('uses the current wall-clock time when createTauriSaveRepository is built without a now clock', async () => {
		expect.assertions(3);
		const store = new FakeStore();
		tauriLoadMock.mockResolvedValue(store);

		const before = Date.now();
		const repository = createTauriSaveRepository();
		const metadata = await repository.saveAuto(createGame({ day: 6 }));
		const after = Date.now();

		expect(metadata.kind).toBe('auto');
		expect(Number(new Date(metadata.updatedAt))).toBeGreaterThanOrEqual(before);
		expect(Number(new Date(metadata.updatedAt))).toBeLessThanOrEqual(after);
	});

	test('reconnects after a failed load so a healed Tauri store recovers', async () => {
		expect.assertions(4);
		const store = new FakeStore();
		// Earlier tests in this file also drive tauriLoadMock; count only this
		// test's calls.
		tauriLoadMock.mockReset();
		// The initial connect AND its immediate in-operation reconnect both
		// fail, so the rejection surfaces to the caller...
		tauriLoadMock
			.mockRejectedValueOnce(new Error('store load failed'))
			.mockRejectedValueOnce(new Error('store load failed'))
			.mockResolvedValue(store);
		const repository = createTauriSaveRepository();

		await expect(repository.getSummary()).rejects.toThrow('store load failed');

		// ...but storage heals: the next operation reconnects through a fresh
		// load() instead of re-awaiting the cached rejection forever.
		const summary = await repository.getSummary();
		expect(summary.autoSave).toBeNull();
		expect(tauriLoadMock).toHaveBeenCalledTimes(3);
		// The recovered connection can write the autosave again.
		const metadata = await repository.saveAuto(createGame({ day: 6 }));
		expect(metadata.kind).toBe('auto');
	});

	test('concurrent callers of a failed connection share one reconnect', async () => {
		expect.assertions(7);
		const store = new FakeStore();
		tauriLoadMock.mockReset();
		tauriLoadMock.mockResolvedValue(store);

		let rejectInitial!: (error: Error) => void;
		tauriLoadMock.mockImplementationOnce(
			() =>
				new Promise<StoreLike>((_, reject) => {
					rejectInitial = reject;
				})
		);
		let resolveReconnect!: (store: StoreLike) => void;
		tauriLoadMock.mockImplementationOnce(
			() =>
				new Promise<StoreLike>((resolve) => {
					resolveReconnect = resolve;
				})
		);

		const repository = createTauriSaveRepository();

		// Two callers park on the same initial connection while it is pending.
		const first = repository.getSummary();
		const second = repository.getSummary();
		await flushAsyncBoundary();
		expect(tauriLoadMock).toHaveBeenCalledTimes(1);

		rejectInitial(new Error('store load failed'));
		await flushAsyncBoundary();

		// Both rejected callers resume onto ONE shared replacement load().
		expect(tauriLoadMock).toHaveBeenCalledTimes(2);

		resolveReconnect(store);

		const [firstSummary, secondSummary] = await Promise.all([first, second]);
		expect(firstSummary.autoSave).toBeNull();
		expect(secondSummary.autoSave).toBeNull();

		// The healed connection is reused as-is: no third load() may start, and
		// a later write still lands on the same store (no stale rejected
		// promise and no stalled replacement takes over the connection).
		const metadata = await repository.saveAuto(createGame({ day: 6 }));
		expect(metadata.kind).toBe('auto');
		expect(tauriLoadMock).toHaveBeenCalledTimes(2);
		expect(store.values.has(SAVE_STORE_KEY)).toBe(true);
	});

	test('concurrent callers reject together on a shared failed reconnect and recovery stays retryable', async () => {
		expect.assertions(5);
		const store = new FakeStore();
		tauriLoadMock.mockReset();
		tauriLoadMock.mockResolvedValue(store);

		let rejectInitial!: (error: Error) => void;
		tauriLoadMock.mockImplementationOnce(
			() =>
				new Promise<StoreLike>((_, reject) => {
					rejectInitial = reject;
				})
		);
		let rejectReconnect!: (error: Error) => void;
		tauriLoadMock.mockImplementationOnce(
			() =>
				new Promise<StoreLike>((_, reject) => {
					rejectReconnect = reject;
				})
		);

		const repository = createTauriSaveRepository();
		const first = repository.getSummary();
		const second = repository.getSummary();
		await flushAsyncBoundary();

		rejectInitial(new Error('store load failed'));
		await flushAsyncBoundary();

		// One shared reconnect covers both callers.
		expect(tauriLoadMock).toHaveBeenCalledTimes(2);

		rejectReconnect(new Error('reconnect failed'));
		// Attach the rejection handlers synchronously so the propagated shared
		// failure never counts as an unhandled rejection.
		const firstFailure = expect(first).rejects.toThrow('reconnect failed');
		const secondFailure = expect(second).rejects.toThrow('reconnect failed');
		await firstFailure;
		await secondFailure;

		// A healed store recovers through exactly one more shared load().
		const summary = await repository.getSummary();
		expect(summary.autoSave).toBeNull();
		expect(tauriLoadMock).toHaveBeenCalledTimes(3);
	});
});

function flushAsyncBoundary(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}
