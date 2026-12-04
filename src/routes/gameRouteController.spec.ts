import { describe, expect, it, vi } from 'vitest';

const { tauriLoadMock } = vi.hoisted(() => ({ tauriLoadMock: vi.fn() }));

vi.mock('@tauri-apps/plugin-store', () => ({ load: tauriLoadMock }));

import { currentScenarioDefinition, resolveScenarioDefinition } from '$lib/scenarios/catalog';
import type {
	ManualTransferInput,
	RecurringRouteInput,
	RecurringRouteUpdateInput
} from '$lib/game/interCityLogistics';
import { createTwoIndustryCityGame } from '$lib/game/interCityLogistics.testUtils';
import { createNewGame } from '$lib/game/state';
import { buildRail } from '$lib/game/railPlacement';
import { buildRailNetwork, deriveRailSegments } from '$lib/game/rail';
import { simulateDay } from '$lib/game/simulateDay';
import { openStoreAtTile } from '$lib/game/placement';
import {
	createCityTileLookup,
	getOccupiedStoreTileIds,
	getStoreFootprintPlacementBlockReason
} from '$lib/game/storeFootprint';
import {
	STARTER_STORE_CAP,
	openWorldCity as openWorldCityTransition,
	refreshWorldProgress
} from '$lib/game/world';
import { evaluateScenario, startScenario as startScenarioTransition } from '$lib/scenarios/runtime';
import {
	buildIndustrialBuilding,
	getIndustrialPlacementBlockReason
} from '$lib/game/industryPlacement';
import type { BrandId, EventDecisionItem, GameState, WorldCityId } from '$lib/game/types';
import {
	createEmptySaveStore,
	decodeSaveStoreSnapshot,
	validateSaveStoreSnapshot
} from '$lib/persistence/saveCodec';
import {
	SaveRepositoryFromDriver,
	type SaveStoreDriver
} from '$lib/persistence/saveStoreRepository';
import { SAVE_SCHEMA_VERSION } from '$lib/persistence/saveTypes';
import type { SaveRepository } from '$lib/persistence/saveRepository';
import type {
	DecodeSaveStoreResult,
	SaveSlotMetadata,
	SaveStoreSnapshot,
	SaveSummary
} from '$lib/persistence/saveTypes';
import { createScenarioMemoryRepository } from '$lib/persistence/scenarioMemoryRepository';
import type { ScenarioMemoryRepository } from '$lib/persistence/scenarioMemoryRepository';
import {
	SAVE_STORE_KEY,
	createTauriSaveRepository,
	type StoreLike
} from '$lib/persistence/tauriSaveRepository';
import { createEmptyScenarioStore } from '$lib/persistence/scenarioCodec';
import { runRecord } from '$lib/persistence/scenarioRepository.testUtils';
import type { ScenarioRepository, ScenarioSaveOutcome } from '$lib/persistence/scenarioRepository';
import type {
	ScenarioDefinition,
	ScenarioDefinitionRef,
	ScenarioPersistenceSummary,
	ScenarioRun
} from '$lib/scenarios/types';
import {
	GameRouteController,
	createMutationAvailability,
	type GameRouteControllerOptions,
	type GameRouteControllerState
} from './gameRouteController';

class MemorySaveStoreDriver implements SaveStoreDriver {
	constructor(private snapshot: unknown = createEmptySaveStore()) {}

	async read(): Promise<DecodeSaveStoreResult> {
		return decodeSaveStoreSnapshot(this.snapshot);
	}

	async write(snapshot: SaveStoreSnapshot): Promise<void> {
		this.snapshot = structuredClone(snapshot);
	}
}

function deferred<T>(): {
	promise: Promise<T>;
	resolve(value: T): void;
	reject(error: unknown): void;
} {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	});
	return { promise, resolve, reject };
}

function createSaveRepository(): SaveRepository {
	return new SaveRepositoryFromDriver(new MemorySaveStoreDriver());
}

/** A `SaveRepository` whose manual-slot methods are spies for call assertions. */
function createRecordingSaveRepository(
	overrides: {
		createManualSlot?: (name: string, game: GameState) => Promise<SaveSlotMetadata>;
		overwriteManualSlot?: (
			slotId: string,
			name: string,
			game: GameState
		) => Promise<SaveSlotMetadata>;
		deleteManualSlot?: (slotId: string) => Promise<void>;
		getSummary?: () => Promise<SaveSummary>;
	} = {}
): {
	all: SaveRepository;
	createManualSlot: ReturnType<typeof vi.fn>;
	overwriteManualSlot: ReturnType<typeof vi.fn>;
	deleteManualSlot: ReturnType<typeof vi.fn>;
	saveAuto: ReturnType<typeof vi.fn>;
} {
	const slots: SaveSlotMetadata[] = [];
	const slotMetadata = (id: string, name: string, game: GameState): SaveSlotMetadata => ({
		id,
		name,
		kind: 'manual',
		updatedAt: '2026-07-22T00:00:00.000Z',
		day: game.day,
		cash: game.cash,
		storeCount: game.stores.length,
		activeCityId: game.activeCityId
	});
	const createManualSlot = vi.fn(
		overrides.createManualSlot ??
			(async (name: string, game: GameState) => {
				const metadata = slotMetadata(`manual-${slots.length + 1}`, name, game);
				slots.push(metadata);
				return metadata;
			})
	);
	const overwriteManualSlot = vi.fn(
		overrides.overwriteManualSlot ??
			(async (slotId: string, name: string, game: GameState) => {
				const slot = slots.find((entry) => entry.id === slotId);
				if (!slot) throw new Error(`unknown slot ${slotId}`);
				slot.name = name;
				slot.day = game.day;
				return { ...slot };
			})
	);
	const deleteManualSlot = vi.fn(
		overrides.deleteManualSlot ??
			(async (slotId: string) => {
				const index = slots.findIndex((entry) => entry.id === slotId);
				if (index === -1) throw new Error(`unknown slot ${slotId}`);
				slots.splice(index, 1);
			})
	);
	const getSummary = vi.fn(
		overrides.getSummary ??
			(async (): Promise<SaveSummary> => ({
				autoSave: null,
				manualSlots: slots.map((slot) => ({ ...slot })),
				diagnostics: []
			}))
	);
	const saveAuto = vi.fn(
		async (game: GameState): Promise<SaveSlotMetadata> => ({
			...slotMetadata('autosave', 'autosave', game),
			id: 'autosave',
			name: 'autosave',
			kind: 'auto'
		})
	);
	return {
		all: {
			getSummary,
			getAutoSave: vi.fn(async () => null),
			saveAuto,
			createManualSlot,
			overwriteManualSlot,
			loadManualSlot: vi.fn(async () => null),
			deleteManualSlot
		},
		createManualSlot,
		overwriteManualSlot,
		deleteManualSlot,
		saveAuto
	};
}

const FIRST_PROFIT_REF: ScenarioDefinitionRef = { scenarioId: 'first-profit', version: 1 };

function firstProfitDefinition(): ScenarioDefinition {
	const definition = resolveScenarioDefinition(FIRST_PROFIT_REF);
	if (!definition) throw new Error('first-profit definition missing from catalog');
	return definition;
}

/** A definition based on first-profit but with objectives that complete on day 1. */
function completingDefinition(): ScenarioDefinition {
	const base = firstProfitDefinition();
	return {
		...base,
		requiredObjectives: [
			{
				id: 'cash-nonnegative',
				labelKey: 'scenarioDefinitions.firstProfit.objectives.cumulativeNetIncome',
				query: { metric: 'cash' },
				comparator: 'gte',
				target: 0,
				window: { kind: 'current' }
			}
		],
		failures: []
	};
}

/** A definition based on first-profit but with a failure that triggers immediately. */
function failingDefinition(): ScenarioDefinition {
	const base = firstProfitDefinition();
	return {
		...base,
		requiredObjectives: [
			{
				id: 'cash-nonnegative',
				labelKey: 'scenarioDefinitions.firstProfit.objectives.cumulativeNetIncome',
				query: { metric: 'cash' },
				comparator: 'gte',
				target: 0,
				window: { kind: 'current' }
			}
		],
		failures: [
			{
				id: 'always-fails',
				labelKey: 'scenarioDefinitions.firstProfit.failures.negativeCash',
				query: { metric: 'cash' },
				comparator: 'lt',
				target: 1_000_000_000,
				window: { kind: 'current' }
			}
		]
	};
}

function flushMicrotasks(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

function validManualTransferInput(
	overrides: Partial<ManualTransferInput> = {}
): ManualTransferInput {
	return {
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'water',
		quantity: 5,
		...overrides
	};
}

function validRecurringRouteInput(
	overrides: Partial<RecurringRouteInput> = {}
): RecurringRouteInput {
	return {
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'water',
		capacity: 30,
		frequencyDays: 3,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 1,
		...overrides
	};
}

function createControllerLogisticsGame(): GameState {
	return createTwoIndustryCityGame({ day: 1 });
}

interface ControllerHarness {
	controller: GameRouteController;
	states: GameRouteControllerState[];
	sfx: ReturnType<typeof vi.fn>;
	saveRepository: SaveRepository;
	scenarioRepository: ScenarioMemoryRepository;
	onStateChange: ReturnType<typeof vi.fn>;
	onSaveSummary: ReturnType<typeof vi.fn>;
	onScenarioSummary: ReturnType<typeof vi.fn>;
	onScenarioTerminalRun: ReturnType<typeof vi.fn>;
	onAutoSave: ReturnType<typeof vi.fn>;
	onAutoSaveError: ReturnType<typeof vi.fn>;
	onReadOnlySelection: ReturnType<typeof vi.fn>;
	onAcceptedGameChange: ReturnType<typeof vi.fn>;
}

function createHarness(options?: {
	saveRepository?: SaveRepository;
	createSaveRepository?: () => Promise<SaveRepository>;
	scenarioRepository?: ScenarioRepository;
	createScenarioRepository?: () => Promise<ScenarioRepository>;
	resolveDefinition?: (ref: ScenarioDefinitionRef) => ScenarioDefinition | undefined;
}): ControllerHarness {
	const states: GameRouteControllerState[] = [];
	const sfx = vi.fn();
	const onSaveSummary = vi.fn();
	const onScenarioSummary = vi.fn();
	const onScenarioTerminalRun = vi.fn();
	const onAutoSave = vi.fn();
	const onAutoSaveError = vi.fn();
	const onReadOnlySelection = vi.fn();
	const onAcceptedGameChange = vi.fn();
	const onStateChange = vi.fn((state: Readonly<GameRouteControllerState>) => {
		states.push({ ...state });
	});

	const saveRepository = options?.saveRepository ?? createSaveRepository();
	const resolveDefinition = options?.resolveDefinition ?? resolveScenarioDefinition;
	const scenarioRepository =
		options?.scenarioRepository ?? createScenarioMemoryRepository(undefined, resolveDefinition);

	const controllerOptions: GameRouteControllerOptions = {
		createSaveRepository: async () =>
			options?.createSaveRepository ? await options.createSaveRepository() : saveRepository,
		createScenarioRepository: async () =>
			options?.createScenarioRepository
				? await options.createScenarioRepository()
				: (scenarioRepository as ScenarioRepository),
		resolveScenarioDefinition: resolveDefinition,
		playSfx: sfx,
		onStateChange,
		onSaveSummary,
		onScenarioSummary,
		onScenarioTerminalRun,
		onAutoSave,
		onAutoSaveError,
		onReadOnlySelection,
		onAcceptedGameChange
	};

	const controller = new GameRouteController(controllerOptions);
	return {
		controller,
		states,
		sfx,
		saveRepository,
		scenarioRepository: scenarioRepository as ScenarioMemoryRepository,
		onStateChange,
		onSaveSummary,
		onScenarioSummary,
		onScenarioTerminalRun,
		onAutoSave,
		onAutoSaveError,
		onReadOnlySelection,
		onAcceptedGameChange
	};
}

async function startScenario(
	controller: GameRouteController,
	definition: ScenarioDefinition = firstProfitDefinition(),
	seed: number = definition.officialSeed
): Promise<ScenarioRun> {
	const result = await controller.startScenarioRun(definition, seed);
	expect(result).toEqual({ status: 'committed' });
	const run = controller.state.activeScenarioRun;
	if (!run) throw new Error('scenario run not active after start');
	return run;
}

function failingScenarioRepository(
	overrides: Partial<ScenarioRepository> = {}
): ScenarioRepository {
	const base: ScenarioPersistenceSummary = {
		activeRunsByScenarioId: {},
		bestResultsByDefinitionKey: {},
		diagnostics: []
	};
	return {
		getSummary: async () => base,
		loadActiveRun: async () => null,
		loadActiveRunWithRevision: async () => null,
		saveActiveRun: async () => {
			throw new Error('write failed');
		},
		removeActiveRun: async () => ({ status: 'removed' as const }),
		commitTerminalRun: async () => {
			throw new Error('no terminal');
		},
		...overrides
	} as ScenarioRepository;
}

describe('createMutationAvailability', () => {
	it('enables every command in sandbox mode regardless of pending state or definition', () => {
		const availability = createMutationAvailability({
			playMode: 'sandbox',
			pending: true,
			definition: null
		});
		expect(availability).toMatchObject({
			pending: false,
			advanceDay: true,
			resolveDecision: true,
			updatePolicy: true,
			openWorldCity: true,
			setRetailSupplySource: true,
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
			scopedPolicy: true,
			delegation: true,
			manageLogistics: true
		});
	});

	it('disables commands not in the definition allowedCommands in scenario mode', () => {
		const definition = firstProfitDefinition();
		const availability = createMutationAvailability({
			playMode: 'scenario',
			pending: false,
			definition
		});
		expect(availability.pending).toBe(false);
		expect(availability.advanceDay).toBe(true);
		expect(availability.updatePolicy).toBe(true);
		expect(availability.setRetailSupplySource).toBe(false);
		expect(availability.scopedPolicy).toBe(false);
		expect(availability.delegation).toBe(false);
		expect(availability.manageLogistics).toBe(false);
		expect(availability.releaseStaff).toBe(false);
		expect(availability.openStore).toBe(false);
		expect(availability.financeRetailStore).toBe(false);
		expect(availability.financeIndustrialBuilding).toBe(false);
		expect(availability.buildRail).toBe(false);
	});

	it('exposes finance-only retail and industry expansion paths without granting cash commands', () => {
		const definition = {
			...firstProfitDefinition(),
			allowedCommands: ['financeRetailStore', 'financeIndustrialBuilding'] as const
		};
		const availability = createMutationAvailability({
			playMode: 'scenario',
			pending: false,
			definition
		});

		expect(availability.openStore).toBe(false);
		expect(availability.financeRetailStore).toBe(true);
		expect(availability.buildIndustrialBuilding).toBe(false);
		expect(availability.financeIndustrialBuilding).toBe(true);
	});

	it('marks pending and disables all commands while a scenario command is pending', () => {
		const definition = firstProfitDefinition();
		const availability = createMutationAvailability({
			playMode: 'scenario',
			pending: true,
			definition
		});
		expect(availability.pending).toBe(true);
		expect(availability.advanceDay).toBe(false);
		expect(availability.setRetailSupplySource).toBe(false);
		expect(availability.scopedPolicy).toBe(false);
		expect(availability.delegation).toBe(false);
		expect(availability.manageLogistics).toBe(false);
	});

	it('exposes retail supply selection only when a scenario definition permits it', () => {
		const definition = {
			...firstProfitDefinition(),
			allowedCommands: ['setRetailSupplySource'] as const
		};
		const availability = createMutationAvailability({
			playMode: 'scenario',
			pending: false,
			definition
		});

		expect(availability.setRetailSupplySource).toBe(true);
		expect(availability.advanceDay).toBe(false);
	});

	it('disables every command in scenario mode when the definition is null', () => {
		const availability = createMutationAvailability({
			playMode: 'scenario',
			pending: false,
			definition: null
		});
		expect(availability.pending).toBe(false);
		expect(availability.manageLogistics).toBe(false);
		const values = Object.entries(availability).filter(([key]) => key !== 'pending');
		expect(values.every(([, value]) => value === false)).toBe(true);
	});
});

describe('GameRouteController', () => {
	describe('initializeSaves', () => {
		it('publishes the summary when no sandbox game is loaded', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			expect(harness.onSaveSummary).toHaveBeenCalledTimes(1);
		});

		it('initialization is read-only: an in-memory sandbox is kept and the stored autosave is never rewritten', async () => {
			const saveRepository = createSaveRepository();
			const storedSandbox = createNewGame('convenience', 42);
			storedSandbox.cash = 12_345;
			await saveRepository.saveAuto(storedSandbox);
			const harness = createHarness({ saveRepository });
			// A public loadSandboxGame before initialization must not turn startup
			// into an autosave write that replaces data this session never read.
			const inMemory = createNewGame('convenience', 7);
			harness.controller.loadSandboxGame(inMemory);
			harness.onAutoSave.mockClear();
			await harness.controller.initializeSaves();
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
			// The read gate still resolves so founding/mutations may autosave later.
			expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
			// The explicit in-memory choice survives and the summary publishes.
			expect(harness.controller.state.sandboxGame).toBe(inMemory);
			expect(harness.onSaveSummary).toHaveBeenCalledTimes(1);
			// The stored autosave the session never adopted is untouched.
			expect((await saveRepository.getAutoSave())?.game.cash).toBe(12_345);
		});
	});

	describe('initializeScenarios', () => {
		it('marks scenarios ready and publishes the summary when the store is empty', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			expect(harness.controller.state.scenariosReady).toBe(true);
			expect(harness.controller.state.activeScenarioRun).toBeNull();
			expect(harness.onScenarioSummary).toHaveBeenCalledTimes(1);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
		});

		it('resumes an active run and switches to scenario mode when no sandbox is selected', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			harness.onScenarioSummary.mockClear();

			// A fresh controller sharing the same repository should resume the run.
			const harness2 = createHarness({ scenarioRepository });
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.scenariosReady).toBe(true);
			expect(harness2.controller.state.activeScenarioRun).not.toBeNull();
			expect(harness2.controller.state.playMode).toBe('scenario');
		});

		it('preserves an already-loaded sandbox game when resuming an active run', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);

			const harness2 = createHarness({ scenarioRepository });
			harness2.controller.loadSandboxGame(createNewGame('convenience', 7));
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.activeScenarioRun).not.toBeNull();
			expect(harness2.controller.state.playMode).toBe('sandbox');
		});

		it('surfaces a persistence-read-failed error with a retry when getSummary throws', async () => {
			const harness = createHarness({
				createScenarioRepository: async () =>
					failingScenarioRepository({
						getSummary: async () => {
							throw new Error('storage down');
						}
					})
			});
			await harness.controller.initializeScenarios();
			expect(harness.controller.state.scenariosReady).toBe(false);
			expect(harness.controller.state.scenarioOperationError?.code).toBe('persistence-read-failed');
			expect(harness.controller.state.retryScenarioOperation).not.toBeNull();
		});

		it('surfaces diagnostics as a persistence-read-failed error while still marking scenarios ready', async () => {
			// Build a raw store with a valid run plus an unknown scenario id key.
			// The codec emits a diagnostic for the unknown key but still returns
			// the valid run, so scenariosReady stays true.
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const driver = (scenarioRepository as ScenarioMemoryRepository).memoryDriver;
			const raw = await driver.read();
			const validRecord = raw.snapshot.activeRunsByScenarioId['first-profit']!;
			const corruptInitial = {
				schemaVersion: raw.snapshot.schemaVersion,
				activeRunsByScenarioId: {
					'first-profit': validRecord,
					'unknown-scenario': validRecord
				},
				bestResultsByDefinitionKey: raw.snapshot.bestResultsByDefinitionKey
			};
			const corruptRepository = createScenarioMemoryRepository(corruptInitial);

			const harness2 = createHarness({ scenarioRepository: corruptRepository });
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.scenariosReady).toBe(true);
			expect(harness2.controller.state.scenarioOperationError?.code).toBe(
				'persistence-read-failed'
			);
			expect(harness2.controller.state.scenarioOperationError?.diagnostics.length).toBeGreaterThan(
				0
			);
			expect(harness2.controller.state.retryScenarioOperation).not.toBeNull();
		});
	});

	it('clears a previously staged active run when re-initialization finds no active runs in the summary', async () => {
		const scenarioRepository = createScenarioMemoryRepository();
		const harness = createHarness({ scenarioRepository });
		await harness.controller.initializeScenarios();
		await startScenario(harness.controller);
		expect(harness.controller.state.activeScenarioRun).not.toBeNull();

		// Another tab abandons the run, removing it from the store.
		await harness.controller.abandonScenarioRun();

		// Re-initialize. The summary no longer lists any active run, so
		// the outer else path clears the previously staged activeScenarioRun
		// instead of leaving it paired with a null revision.
		await harness.controller.initializeScenarios();
		expect(harness.controller.state.activeScenarioRun).toBeNull();
		expect(harness.controller.state.activeScenarioRevision).toBeNull();
		expect(harness.controller.state.scenariosReady).toBe(true);
	});

	it('clears a previously staged active run when the re-read returns no record during re-initialization', async () => {
		const scenarioRepository = createScenarioMemoryRepository();
		const harness = createHarness({ scenarioRepository });
		await harness.controller.initializeScenarios();
		await startScenario(harness.controller);
		const run = harness.controller.state.activeScenarioRun!;
		expect(harness.controller.state.activeScenarioRevision).toBe(1);

		// Simulate the race: the summary still lists the run, but the
		// re-read returns null (the run was removed between the summary
		// read and the re-read). Mock getSummary to return the stale
		// summary and loadActiveRunWithRevision to return null.
		const staleSummary: ScenarioPersistenceSummary = {
			activeRunsByScenarioId: { 'first-profit': run },
			bestResultsByDefinitionKey: {},
			diagnostics: []
		};
		vi.spyOn(harness.scenarioRepository, 'getSummary').mockResolvedValue(staleSummary);
		vi.spyOn(harness.scenarioRepository, 'loadActiveRunWithRevision').mockResolvedValue(null);

		await harness.controller.initializeScenarios();
		expect(harness.controller.state.activeScenarioRun).toBeNull();
		expect(harness.controller.state.activeScenarioRevision).toBeNull();
		expect(harness.controller.state.scenariosReady).toBe(true);
	});

	describe('sandbox load and resume', () => {
		it('loadSandboxGame switches to sandbox mode and clears scenario errors', () => {
			const harness = createHarness();
			const game = createNewGame('convenience', 5);
			harness.controller.loadSandboxGame(game, 'sfx.save.loaded');
			expect(harness.controller.state.sandboxGame).toBe(game);
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.sfx).toHaveBeenCalledWith('sfx.save.loaded');
		});

		it('resumeAutoSave returns unavailable before initialization, missing when empty, and loaded when present', async () => {
			const harness = createHarness();
			expect(await harness.controller.resumeAutoSave()).toBe('unavailable');
			await harness.controller.initializeSaves();
			expect(await harness.controller.resumeAutoSave()).toBe('missing');
			const game = createNewGame('convenience', 9);
			await harness.saveRepository.saveAuto(game);
			const result = await harness.controller.resumeAutoSave();
			expect(result).toBe('loaded');
			expect(harness.controller.state.sandboxGame).not.toBeNull();
		});

		it('does not notify the accepted-change observer on sandbox load or autosave resume', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			await harness.saveRepository.saveAuto(createNewGame('convenience', 9));

			expect(await harness.controller.resumeAutoSave()).toBe('loaded');
			harness.controller.loadSandboxGame(createNewGame('convenience', 5));

			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('loadManualSave returns unavailable, missing, and loaded appropriately', async () => {
			const harness = createHarness();
			expect(await harness.controller.loadManualSave('slot-1')).toBe('unavailable');
			await harness.controller.initializeSaves();
			expect(await harness.controller.loadManualSave('slot-1')).toBe('missing');
			const game = createNewGame('convenience', 11);
			await harness.saveRepository.createManualSlot('my save', game);
			const summary = await harness.saveRepository.getSummary();
			const slotId = summary.manualSlots[0]!.id;
			const result = await harness.controller.loadManualSave(slotId);
			expect(result).toBe('loaded');
		});
	});

	describe('startup sandbox resume and New Game', () => {
		/** A save-store driver with an unreadable store, recording every write attempt. */
		class FailingReadSaveStoreDriver implements SaveStoreDriver {
			writes: SaveStoreSnapshot[] = [];

			async read(): Promise<DecodeSaveStoreResult> {
				throw new Error('storage read failed');
			}

			async write(snapshot: SaveStoreSnapshot): Promise<void> {
				this.writes.push(snapshot);
			}
		}

		/** A save-store driver whose reads fail only until the test heals them. */
		class TransientReadFailureSaveStoreDriver implements SaveStoreDriver {
			writes: SaveStoreSnapshot[] = [];
			failReads = true;

			constructor(public snapshot: SaveStoreSnapshot) {}

			async read(): Promise<DecodeSaveStoreResult> {
				if (this.failReads) throw new Error('storage read failed');
				return decodeSaveStoreSnapshot(this.snapshot);
			}

			async write(snapshot: SaveStoreSnapshot): Promise<void> {
				this.writes.push(snapshot);
				this.snapshot = structuredClone(snapshot);
			}
		}

		/** A save-store driver that can park explicit reads until the test releases them. */
		class GatedReadSaveStoreDriver implements SaveStoreDriver {
			readonly readStarted = deferred<void>();
			readonly releaseRead = deferred<void>();
			gateReads = false;

			constructor(private snapshot: SaveStoreSnapshot) {}

			async read(): Promise<DecodeSaveStoreResult> {
				if (this.gateReads) {
					this.readStarted.resolve(undefined);
					await this.releaseRead.promise;
				}
				return decodeSaveStoreSnapshot(this.snapshot);
			}

			async write(snapshot: SaveStoreSnapshot): Promise<void> {
				this.snapshot = structuredClone(snapshot);
			}
		}

		/**
		 * Seeds a memory scenario repository with an active first-profit run at a
		 * non-zero revision (so CAS preservation is observable) plus a sandbox
		 * autosave, building both store snapshots directly for speed.
		 */
		async function seedPersistedState() {
			const definition = firstProfitDefinition();
			const started = startScenarioTransition(definition, definition.officialSeed);
			if (!started.ok) throw new Error('fixture scenario start failed');
			const run = started.value;
			const revision = 3;
			const scenarioRepository = createScenarioMemoryRepository({
				...createEmptyScenarioStore(),
				activeRunsByScenarioId: { [run.definition.scenarioId]: runRecord(run, revision) }
			});
			const saveRepository = createSaveRepository();
			const savedSandbox = createNewGame('convenience', 42);
			await saveRepository.saveAuto(savedSandbox);
			return { scenarioRepository, saveRepository, savedSandbox, run, revision };
		}

		async function createStartupAdoptedHarness() {
			const persisted = await seedPersistedState();
			const harness = createHarness({
				saveRepository: persisted.saveRepository,
				scenarioRepository: persisted.scenarioRepository
			});
			await harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			if (!harness.controller.state.startupAdoptedGame) {
				throw new Error('fixture did not produce a startup-adopted game');
			}
			return { ...persisted, harness };
		}

		function foundingInput(game: GameState) {
			return {
				archetypeId: 'convenience' as const,
				city: game.cities[0]!,
				tileId: 'harbor-city-1-1',
				seed: 123
			};
		}

		it('resumes the persisted scenario when sandbox initialization resolves first, keeping the saved sandbox staged', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, revision } =
				await seedPersistedState();
			const scenarioGate = deferred<ScenarioRepository>();
			const harness = createHarness({
				saveRepository,
				createScenarioRepository: async () => {
					await scenarioGate.promise;
					return scenarioRepository;
				}
			});

			// Both initializers race; the sandbox save read wins the boot order.
			const scenarioInit = harness.controller.initializeScenarios();
			await harness.controller.initializeSaves();

			// Automatic adoption stages the saved sandbox without flipping
			// playMode and without claiming an explicit sandbox selection.
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			expect(harness.controller.state.playMode).toBe('sandbox');

			scenarioGate.resolve(scenarioRepository);
			await scenarioInit;

			// The active persisted scenario is the view in this boot order too.
			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.scenariosReady).toBe(true);
			expect(harness.controller.state.activeScenarioRun).not.toBeNull();
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
			// A view-visible startup adoption is an external adoption: the route
			// synchronizer needs the epoch bump as its reset signal even though
			// the pre-adoption playMode was sandbox.
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(1);
			// The saved sandbox stays staged for a later return to sandbox.
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			// A successful startup never mutates the stored autosave.
			expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
		});

		it('clears startup adoption when an explicit scenario start commits', async () => {
			const { harness } = await createStartupAdoptedHarness();
			const definition = currentScenarioDefinition('two-city-supply-run');
			if (!definition) throw new Error('two-city-supply-run definition missing from catalog');

			const result = await harness.controller.startScenarioRun(definition, definition.officialSeed);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
		});

		it('clears startup adoption when an explicit scenario resume commits', async () => {
			const { harness } = await createStartupAdoptedHarness();

			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
		});

		it('clears startup adoption when an explicit scenario restart commits', async () => {
			const { harness } = await createStartupAdoptedHarness();

			const result = await harness.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
		});

		it('clears startup adoption when an explicit scenario import commits', async () => {
			const { harness } = await createStartupAdoptedHarness();
			const definition = currentScenarioDefinition('two-city-supply-run');
			if (!definition) throw new Error('two-city-supply-run definition missing from catalog');

			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed,
				false
			);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
		});

		it('clears startup adoption when abandoning a startup-adopted scenario returns to the staged sandbox', async () => {
			const { harness } = await createStartupAdoptedHarness();
			expect(harness.controller.state.sandboxGame).not.toBeNull();

			const result = await harness.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun).toBeNull();
			expect(harness.controller.state.sandboxGame).not.toBeNull();
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
		});

		it('stages a retried scenario initialization without stealing the sandbox view', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, run, revision } =
				await seedPersistedState();
			let summaryCalls = 0;
			const flakyScenarioRepository = failingScenarioRepository({
				getSummary: async () => {
					summaryCalls += 1;
					if (summaryCalls === 1) throw new Error('scenario store read failed');
					return scenarioRepository.getSummary();
				},
				loadActiveRunWithRevision: (scenarioId) =>
					scenarioRepository.loadActiveRunWithRevision(scenarioId)
			});
			const harness = createHarness({
				saveRepository,
				createScenarioRepository: async () => flakyScenarioRepository
			});

			// The first boot attempt fails before the sandbox autosave adopts; the
			// player is then already in the restored sandbox when they retry.
			await harness.controller.initializeScenarios();
			expect(harness.controller.state.scenarioOperationError?.code).toBe('persistence-read-failed');
			await harness.controller.initializeSaves();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			const retry = harness.controller.state.retryScenarioOperation;
			expect(retry).not.toBeNull();
			const syncEpoch = harness.controller.state.scenarioRunSyncEpoch;

			await retry!();

			// The catalog/run reconcile in the background: no mode theft and no
			// external-adoption epoch bump that would reset the sandbox view.
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			expect(harness.controller.state.activeScenarioRun).toEqual(run);
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(syncEpoch);
		});

		it('stages the sandbox autosave without leaving scenario mode when scenario initialization resolves first', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, revision } =
				await seedPersistedState();
			const saveGate = deferred<SaveRepository>();
			const harness = createHarness({
				scenarioRepository,
				createSaveRepository: async () => {
					await saveGate.promise;
					return saveRepository;
				}
			});

			const savesInit = harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();

			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.activeScenarioRun).not.toBeNull();
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);

			saveGate.resolve(saveRepository);
			await savesInit;

			// Only sandboxGame is staged; the resumed challenge stays the view.
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
			// Returning to sandbox deliberately shows the staged autosave.
			harness.controller.returnToSandbox();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
		});

		it('stages a late-resolving autosave after Return to sandbox found no sandbox in memory', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, revision } =
				await seedPersistedState();
			// The startup save read is parked on repository creation while the
			// scenario initializer adopts the active run (slow/stalled store).
			const saveGate = deferred<SaveRepository>();
			const harness = createHarness({
				scenarioRepository,
				createSaveRepository: async () => {
					await saveGate.promise;
					return saveRepository;
				}
			});

			const savesInit = harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.sandboxGame).toBeNull();

			// Returning to an EMPTY sandbox is a navigation, not a decision about
			// sandbox content: the stored autosave must not be silently discarded.
			harness.controller.returnToSandbox();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.sandboxGame).toBeNull();

			saveGate.resolve(saveRepository);
			await savesInit;

			// The saved game is staged so the player sees it instead of
			// unknowingly overwriting it by founding on the empty screen; the
			// sandbox view (playMode) is unchanged and the Saves dialog's Resume
			// targets the still-stored autosave.
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.startupAdoptedGame).toBe(true);
			expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
			expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
		});

		it('still suppresses autosave adoption after a confirmed New Game made while the save read is pending', async () => {
			const { scenarioRepository, saveRepository, savedSandbox } = await seedPersistedState();
			const saveGate = deferred<SaveRepository>();
			const harness = createHarness({
				scenarioRepository,
				createSaveRepository: async () => {
					await saveGate.promise;
					return saveRepository;
				}
			});

			const savesInit = harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();

			// The player loads a sandbox save by hand while the startup read is
			// still parked, then confirms New Game: the founding screen is a real
			// decision about sandbox content and must survive the late read.
			harness.controller.loadSandboxGame(createControllerLogisticsGame());
			harness.controller.startNewSandboxGame();
			expect(harness.controller.state.sandboxGame).toBeNull();
			expect(harness.controller.state.playMode).toBe('sandbox');

			saveGate.resolve(saveRepository);
			await savesInit;

			// The late-resolving stored autosave must NOT be adopted over the
			// confirmed founding screen; the stored record stays untouched.
			expect(harness.controller.state.sandboxGame).toBeNull();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
			expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
			expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
		});

		it('drops a pending autosave resume when New Game is confirmed before the read resolves', async () => {
			const storedGame = createNewGame('convenience', 42);
			const driver = new GatedReadSaveStoreDriver(createEmptySaveStore());
			const saveRepository = new SaveRepositoryFromDriver(driver);
			await saveRepository.saveAuto(storedGame);
			const harness = createHarness({ saveRepository });
			await harness.controller.initializeSaves();
			expect(harness.controller.state.sandboxGame).toEqual(storedGame);

			driver.gateReads = true;
			const resume = harness.controller.resumeAutoSave();
			await driver.readStarted.promise;
			harness.controller.startNewSandboxGame();
			driver.releaseRead.resolve(undefined);

			await expect(resume).resolves.toBe('dropped');
			expect(harness.controller.state.sandboxGame).toBeNull();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
			expect((await saveRepository.getAutoSave())?.game).toEqual(storedGame);
			expect(harness.sfx).not.toHaveBeenCalledWith('sfx.save.loaded');
		});

		it('drops a pending manual load when New Game is confirmed before the read resolves', async () => {
			const manualGame = createNewGame('grocery', 99);
			const driver = new GatedReadSaveStoreDriver(createEmptySaveStore());
			const saveRepository = new SaveRepositoryFromDriver(driver);
			const slot = await saveRepository.createManualSlot('Manual', manualGame);
			const harness = createHarness({ saveRepository });
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 42));

			driver.gateReads = true;
			const load = harness.controller.loadManualSave(slot.id);
			await driver.readStarted.promise;
			harness.controller.startNewSandboxGame();
			driver.releaseRead.resolve(undefined);

			await expect(load).resolves.toBe('dropped');
			expect(harness.controller.state.sandboxGame).toBeNull();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
			expect(harness.sfx).not.toHaveBeenCalledWith('sfx.save.loaded');
		});

		it('keeps an explicit sandbox load made while the scenario revision re-read is awaiting', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, run, revision } =
				await seedPersistedState();
			const revisionGate = deferred<{ run: ScenarioRun; revision: number }>();
			let loadCalls = 0;
			const gatedScenarioRepository = failingScenarioRepository({
				getSummary: () => scenarioRepository.getSummary(),
				loadActiveRunWithRevision: async (scenarioId) => {
					loadCalls += 1;
					if (loadCalls === 1) return revisionGate.promise;
					return scenarioRepository.loadActiveRunWithRevision(scenarioId);
				}
			});
			const harness = createHarness({
				saveRepository,
				scenarioRepository: gatedScenarioRepository
			});
			await harness.controller.initializeSaves();

			const init = harness.controller.initializeScenarios();
			await flushMicrotasks();
			expect(loadCalls).toBe(1);

			// The user deliberately loads a sandbox save (Saves panel Resume)
			// while scenario initialization is parked on the revision re-read.
			await harness.controller.resumeAutoSave();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);

			revisionGate.resolve({ run, revision });
			await init;

			// The explicit sandbox decision wins; the run is still staged for the
			// catalog with its atomic revision so run/revision CAS is preserved.
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			expect(harness.controller.state.activeScenarioRun).toEqual(run);
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
		});

		it('keeps the confirmed New Game founding screen while the scenario revision re-read awaits', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, run, revision } =
				await seedPersistedState();
			// Defer the revision re-read itself (not repository creation): the
			// final adoption point is what a confirmed New Game must survive.
			const revisionGate = deferred<{ run: ScenarioRun; revision: number }>();
			let loadCalls = 0;
			const gatedScenarioRepository = failingScenarioRepository({
				getSummary: () => scenarioRepository.getSummary(),
				loadActiveRunWithRevision: async (scenarioId) => {
					loadCalls += 1;
					if (loadCalls === 1) return revisionGate.promise;
					return scenarioRepository.loadActiveRunWithRevision(scenarioId);
				}
			});
			const harness = createHarness({
				saveRepository,
				scenarioRepository: gatedScenarioRepository
			});
			const scenarioInit = harness.controller.initializeScenarios();
			await harness.controller.initializeSaves();
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			await flushMicrotasks();
			expect(loadCalls).toBe(1);

			// The user confirms New Game while the revision re-read is parked.
			harness.controller.startNewSandboxGame();
			expect(harness.controller.state.sandboxGame).toBeNull();
			expect(harness.controller.state.playMode).toBe('sandbox');

			revisionGate.resolve({ run, revision });
			await scenarioInit;

			// The in-flight initializer cannot override the chosen founding
			// screen; the run stays staged for the catalog with its atomic
			// revision so run/revision CAS is preserved.
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.sandboxGame).toBeNull();
			expect(harness.controller.state.activeScenarioRun).toEqual(run);
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
			expect(harness.controller.state.scenariosReady).toBe(true);
			// Memory-only clear: the stored autosave is untouched.
			expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
		});

		it('adopts the scenario when the player cancels New Game while initialization is pending', async () => {
			const { scenarioRepository, saveRepository, savedSandbox, run, revision } =
				await seedPersistedState();
			const revisionGate = deferred<{ run: ScenarioRun; revision: number }>();
			let loadCalls = 0;
			const gatedScenarioRepository = failingScenarioRepository({
				getSummary: () => scenarioRepository.getSummary(),
				loadActiveRunWithRevision: async (scenarioId) => {
					loadCalls += 1;
					if (loadCalls === 1) return revisionGate.promise;
					return scenarioRepository.loadActiveRunWithRevision(scenarioId);
				}
			});
			const harness = createHarness({
				saveRepository,
				scenarioRepository: gatedScenarioRepository
			});
			const scenarioInit = harness.controller.initializeScenarios();
			await harness.controller.initializeSaves();

			// Arming the confirm and cancelling is a UI-only no-op: no explicit
			// sandbox decision is issued while the revision re-read is parked.
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);

			revisionGate.resolve({ run, revision });
			await scenarioInit;

			// With no explicit decision, the persisted scenario wins the view and
			// the staged sandbox stays for a later return.
			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.activeScenarioRun).toEqual(run);
			expect(harness.controller.state.activeScenarioRevision).toBe(revision);
			expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
		});

		it(
			'New Game clears memory only: the stored autosave survives and returns on reload before founding',
			{ timeout: 30_000 },
			async () => {
				const saveRepository = createSaveRepository();
				const savedSandbox = createNewGame('convenience', 42);
				await saveRepository.saveAuto(savedSandbox);
				const harness = createHarness({ saveRepository });
				await harness.controller.initializeSaves();
				expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);

				harness.controller.startNewSandboxGame();
				expect(harness.controller.state.sandboxGame).toBeNull();
				expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);

				// Reload = fresh controller instance: the intent flag is not persisted,
				// so the prior autosave is adopted again.
				const reloaded = createHarness({ saveRepository });
				await reloaded.controller.initializeSaves();
				expect(reloaded.controller.state.sandboxGame).toEqual(savedSandbox);
				expect(reloaded.controller.state.playMode).toBe('sandbox');
			}
		);

		// Founding writes run the full save-codec strict pass several times; allow
		// for that cost instead of the 10s default.
		it(
			'a successful founding after New Game replaces the autosave and keeps manual slots',
			{ timeout: 30_000 },
			async () => {
				const saveRepository = createSaveRepository();
				const savedSandbox = createNewGame('convenience', 42);
				await saveRepository.saveAuto(savedSandbox);
				const manualSlot = await saveRepository.createManualSlot('Kept', savedSandbox);
				const harness = createHarness({ saveRepository });
				await harness.controller.initializeSaves();
				harness.controller.startNewSandboxGame();

				const result = await harness.controller.foundStore(foundingInput(savedSandbox));
				await flushMicrotasks(); // founding autosave write is fire-and-forget

				expect(result.status).toBe('sandbox-committed');
				const stored = await saveRepository.getAutoSave();
				expect(stored?.game.stores.map((store) => store.tileId)).toEqual(['harbor-city-1-1']);
				expect(stored?.game).not.toEqual(savedSandbox);
				const summary = await saveRepository.getSummary();
				expect(summary.manualSlots.map((slot) => slot.id)).toEqual([manualSlot.id]);
			}
		);

		it('blocks founding while the startup save read is unresolved and after a failed read', async () => {
			const driver = new FailingReadSaveStoreDriver();
			const failingRepository = new SaveRepositoryFromDriver(driver);
			const savedSandbox = createNewGame('convenience', 42);
			const pristineSnapshot = validateSaveStoreSnapshot({
				...createEmptySaveStore(),
				autoSave: {
					schemaVersion: SAVE_SCHEMA_VERSION,
					metadata: {
						id: 'autosave',
						name: 'autosave',
						kind: 'auto',
						updatedAt: '2026-08-01T12:00:00.000Z',
						day: savedSandbox.day,
						cash: savedSandbox.cash,
						storeCount: savedSandbox.stores.length,
						activeCityId: savedSandbox.activeCityId
					},
					game: savedSandbox
				}
			});
			driver.writes.push(pristineSnapshot);
			const harness = createHarness({
				createSaveRepository: async () => failingRepository
			});

			// Before any initialization the read status is unresolved.
			expect(await harness.controller.foundStore(foundingInput(savedSandbox))).toEqual({
				status: 'unavailable'
			});
			expect(harness.controller.state.sandboxGame).toBeNull();

			// A failed read rejects initialization and keeps founding blocked.
			await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');
			expect(await harness.controller.foundStore(foundingInput(savedSandbox))).toEqual({
				status: 'unavailable'
			});
			expect(harness.controller.state.sandboxGame).toBeNull();
			// No write landed: the stored autosave would have been clobbered.
			expect(driver.writes).toHaveLength(1);
		});

		it('resumeAutoSave resolves the read gate when it successfully reads an empty autosave slot', async () => {
			const driver = new TransientReadFailureSaveStoreDriver(createEmptySaveStore());
			const saveRepository = new SaveRepositoryFromDriver(driver);
			const harness = createHarness({ saveRepository });
			const founding = foundingInput(createNewGame('convenience', 42));

			await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');
			expect(harness.controller.state.sandboxSaveRead).toBe('failed');
			expect(await harness.controller.foundStore(founding)).toEqual({ status: 'unavailable' });

			driver.failReads = false;
			expect(await harness.controller.resumeAutoSave()).toBe('missing');
			expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
			expect(await harness.controller.foundStore(founding)).toEqual(
				expect.objectContaining({ status: 'sandbox-committed' })
			);
		});

		it(
			'after a transient startup read failure, a manual load resolves the gate and mutations autosave',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const manualRecord = {
					schemaVersion: SAVE_SCHEMA_VERSION,
					metadata: {
						id: 'manual-1',
						name: 'Loaded',
						kind: 'manual' as const,
						updatedAt: '2026-08-01T12:00:00.000Z',
						day: savedSandbox.day,
						cash: savedSandbox.cash,
						storeCount: savedSandbox.stores.length,
						activeCityId: savedSandbox.activeCityId
					},
					game: savedSandbox
				};
				const seededSnapshot = validateSaveStoreSnapshot({
					...createEmptySaveStore(),
					autoSave: {
						schemaVersion: SAVE_SCHEMA_VERSION,
						metadata: {
							id: 'autosave',
							name: 'autosave',
							kind: 'auto' as const,
							updatedAt: '2026-08-01T12:00:00.000Z',
							day: savedSandbox.day,
							cash: savedSandbox.cash,
							storeCount: savedSandbox.stores.length,
							activeCityId: savedSandbox.activeCityId
						},
						game: savedSandbox
					},
					manualSlots: [manualRecord]
				});
				const driver = new TransientReadFailureSaveStoreDriver(seededSnapshot);
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});

				// Startup hits the transient read failure: nothing is adopted.
				await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');

				// The store heals and the player explicitly loads a manual slot: the
				// loaded game becomes the session autosave follows.
				driver.failReads = false;
				expect(await harness.controller.loadManualSave('manual-1')).toBe('loaded');
				expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');

				// Ordinary sandbox mutations commit in memory and autosave instead of
				// silently dropping the session's progress.
				const advanced = await harness.controller.advanceDay();
				expect(advanced.status).toBe('sandbox-committed');
				await flushMicrotasks();
				expect(driver.writes.length).toBeGreaterThan(0);
				const stored = decodeSaveStoreSnapshot(driver.snapshot);
				expect(stored.snapshot.autoSave?.game.day).toBe(2);
				expect(stored.snapshot.manualSlots.map((slot) => slot.metadata.id)).toEqual(['manual-1']);
			}
		);

		it(
			'a stale initial read failure preserves an explicit manual load whose mutations autosave',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const seedDriver = new MemorySaveStoreDriver();
				const manualSlot = await new SaveRepositoryFromDriver(seedDriver).createManualSlot(
					'Loaded',
					savedSandbox
				);
				const seededSnapshot = (await seedDriver.read()).snapshot;

				class DeferredInitialReadFailureSaveStoreDriver implements SaveStoreDriver {
					writes: SaveStoreSnapshot[] = [];
					readCalls = 0;
					readonly initialReadStarted = deferred<void>();
					readonly releaseInitialRead = deferred<void>();

					constructor(public snapshot: SaveStoreSnapshot) {}

					async read(): Promise<DecodeSaveStoreResult> {
						this.readCalls += 1;
						if (this.readCalls === 1) {
							this.initialReadStarted.resolve(undefined);
							await this.releaseInitialRead.promise;
							throw new Error('initial storage read failed');
						}
						return decodeSaveStoreSnapshot(this.snapshot);
					}

					async write(snapshot: SaveStoreSnapshot): Promise<void> {
						this.writes.push(snapshot);
						this.snapshot = structuredClone(snapshot);
					}
				}

				const driver = new DeferredInitialReadFailureSaveStoreDriver(seededSnapshot);
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});
				const initialization = harness.controller.initializeSaves();
				await driver.initialReadStarted.promise;

				// Manual loads do not wait for the parked startup read; a successful
				// explicit load is the player's chosen session and resolves the gate.
				expect(await harness.controller.loadManualSave(manualSlot.id)).toBe('loaded');

				driver.releaseInitialRead.resolve(undefined);
				await expect(initialization).rejects.toThrow('initial storage read failed');

				const advanced = await harness.controller.advanceDay();
				expect(advanced.status).toBe('sandbox-committed');
				await flushMicrotasks();
				expect(driver.writes.length).toBeGreaterThan(0);
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				const stored = decodeSaveStoreSnapshot(driver.snapshot);
				expect(stored.snapshot.autoSave?.game.day).toBe(savedSandbox.day + 1);
			}
		);

		it(
			'heals the gate through the panel autosave Resume: the read autosave may be replaced again',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const seededSnapshot = validateSaveStoreSnapshot({
					...createEmptySaveStore(),
					autoSave: {
						schemaVersion: SAVE_SCHEMA_VERSION,
						metadata: {
							id: 'autosave',
							name: 'autosave',
							kind: 'auto' as const,
							updatedAt: '2026-08-01T12:00:00.000Z',
							day: savedSandbox.day,
							cash: savedSandbox.cash,
							storeCount: savedSandbox.stores.length,
							activeCityId: savedSandbox.activeCityId
						},
						game: savedSandbox
					}
				});
				const driver = new TransientReadFailureSaveStoreDriver(seededSnapshot);
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});
				await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');

				// The store heals and the player resumes the autosave from the
				// Saves panel: an explicit, successful read of the autosave itself.
				driver.failReads = false;
				expect(await harness.controller.resumeAutoSave()).toBe('loaded');
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');

				// Founding is available again and replaces the (now seen) autosave.
				const result = await harness.controller.foundStore(foundingInput(savedSandbox));
				await flushMicrotasks();
				expect(result.status).toBe('sandbox-committed');
				expect(driver.writes.length).toBeGreaterThan(0);
				const stored = decodeSaveStoreSnapshot(driver.snapshot);
				expect(stored.snapshot.autoSave?.game.stores.map((store) => store.tileId)).toEqual([
					'harbor-city-1-1'
				]);
			}
		);

		it(
			'retrySandboxSaveRead resolves the gate when the healed store reads back empty',
			{ timeout: 30_000 },
			async () => {
				const driver = new TransientReadFailureSaveStoreDriver(createEmptySaveStore());
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});
				const founding = foundingInput(createNewGame('convenience', 42));
				await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');
				expect(await harness.controller.foundStore(founding)).toEqual({ status: 'unavailable' });

				// Storage heals and the store is EMPTY: a successful empty read is
				// a resolved read — there is no unseen data left to protect.
				driver.failReads = false;
				await expect(harness.controller.retrySandboxSaveRead()).resolves.toBe('empty');
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				// The retry itself loads and writes nothing.
				expect(harness.controller.state.sandboxGame).toBeNull();
				expect(driver.writes).toHaveLength(0);

				// Founding is available again and may now create the autosave.
				const result = await harness.controller.foundStore(founding);
				await flushMicrotasks();
				expect(result.status).toBe('sandbox-committed');
				expect(driver.writes.length).toBeGreaterThan(0);
			}
		);

		it(
			'retrySandboxSaveRead keeps the gate closed and loads nothing while the healed store holds data',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const seededSnapshot = validateSaveStoreSnapshot({
					...createEmptySaveStore(),
					autoSave: {
						schemaVersion: SAVE_SCHEMA_VERSION,
						metadata: {
							id: 'autosave',
							name: 'autosave',
							kind: 'auto' as const,
							updatedAt: '2026-08-01T12:00:00.000Z',
							day: savedSandbox.day,
							cash: savedSandbox.cash,
							storeCount: savedSandbox.stores.length,
							activeCityId: savedSandbox.activeCityId
						},
						game: savedSandbox
					}
				});
				const driver = new TransientReadFailureSaveStoreDriver(seededSnapshot);
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});
				await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');

				// Storage heals but the store holds an unseen autosave: the retry
				// must NOT treat the nonempty read as consent to overwrite.
				driver.failReads = false;
				await expect(harness.controller.retrySandboxSaveRead()).resolves.toBe('found');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');
				expect(harness.onSaveSummary).toHaveBeenCalledWith(
					expect.objectContaining({
						autoSave: expect.objectContaining({ kind: 'auto', day: savedSandbox.day })
					})
				);
				// No implicit load: nothing is staged, no mode changes, no writes.
				expect(harness.controller.state.sandboxGame).toBeNull();
				expect(harness.controller.state.playMode).toBe('sandbox');
				expect(driver.writes).toHaveLength(0);
				expect(await harness.controller.foundStore(foundingInput(savedSandbox))).toEqual({
					status: 'unavailable'
				});

				// The explicit panel Resume stays the recovery path for stored data.
				expect(await harness.controller.resumeAutoSave()).toBe('loaded');
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			}
		);

		it(
			'a stale retry failure preserves an explicit autosave resume that resolved the gate',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const seededSnapshot = validateSaveStoreSnapshot({
					...createEmptySaveStore(),
					autoSave: {
						schemaVersion: SAVE_SCHEMA_VERSION,
						metadata: {
							id: 'autosave',
							name: 'autosave',
							kind: 'auto' as const,
							updatedAt: '2026-08-01T12:00:00.000Z',
							day: savedSandbox.day,
							cash: savedSandbox.cash,
							storeCount: savedSandbox.stores.length,
							activeCityId: savedSandbox.activeCityId
						},
						game: savedSandbox
					}
				});
				class StaleRetryFailureSaveStoreDriver implements SaveStoreDriver {
					readCalls = 0;
					readonly retryReadStarted = deferred<void>();
					readonly releaseRetryRead = deferred<void>();

					constructor(private snapshot: SaveStoreSnapshot) {}

					async read(): Promise<DecodeSaveStoreResult> {
						this.readCalls += 1;
						if (this.readCalls === 1) throw new Error('storage read failed');
						if (this.readCalls === 2) {
							this.retryReadStarted.resolve(undefined);
							await this.releaseRetryRead.promise;
							throw new Error('retry read failed');
						}
						return decodeSaveStoreSnapshot(this.snapshot);
					}

					async write(snapshot: SaveStoreSnapshot): Promise<void> {
						this.snapshot = structuredClone(snapshot);
					}
				}

				const driver = new StaleRetryFailureSaveStoreDriver(seededSnapshot);
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});
				await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');

				const retry = harness.controller.retrySandboxSaveRead();
				await driver.retryReadStarted.promise;
				const resume = harness.controller.resumeAutoSave();

				driver.releaseRetryRead.resolve(undefined);
				expect(await retry).toBe('failed');
				expect(await resume).toBe('loaded');
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				expect(harness.controller.state.sandboxGame).toEqual(savedSandbox);
			}
		);

		it(
			'retrySandboxSaveRead leaves the gate failed and stored data untouched when the read still fails',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const driver = new TransientReadFailureSaveStoreDriver(createEmptySaveStore());
				const harness = createHarness({
					createSaveRepository: async () => new SaveRepositoryFromDriver(driver)
				});
				await expect(harness.controller.initializeSaves()).rejects.toThrow('storage read failed');

				// The store is still broken: the retry changes nothing.
				await expect(harness.controller.retrySandboxSaveRead()).resolves.toBe('failed');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');
				expect(harness.controller.state.sandboxGame).toBeNull();
				expect(driver.writes).toHaveLength(0);
				expect(await harness.controller.foundStore(foundingInput(savedSandbox))).toEqual({
					status: 'unavailable'
				});
			}
		);

		it(
			'retrySandboxSaveRead recreates the repository when initialization failed before creating one',
			{ timeout: 30_000 },
			async () => {
				const saveRepository = createSaveRepository();
				let factoryCalls = 0;
				const harness = createHarness({
					createSaveRepository: async () => {
						factoryCalls += 1;
						if (factoryCalls === 1) throw new Error('repository creation failed');
						return saveRepository;
					}
				});
				const founding = foundingInput(createNewGame('convenience', 42));
				await expect(harness.controller.initializeSaves()).rejects.toThrow(
					'repository creation failed'
				);
				// The read never ran because repository creation itself failed; that
				// is a failed startup read, not an indefinitely pending one.
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');

				// Storage heals: the retry may attempt repository creation again.
				await expect(harness.controller.retrySandboxSaveRead()).resolves.toBe('empty');
				expect(factoryCalls).toBe(2);
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				const result = await harness.controller.foundStore(founding);
				await flushMicrotasks();
				expect(result.status).toBe('sandbox-committed');
			}
		);

		it(
			'retrySandboxSaveRead reports failure and publishes failed when repository creation fails before initialization',
			{ timeout: 30_000 },
			async () => {
				let factoryCalls = 0;
				const harness = createHarness({
					createSaveRepository: async () => {
						factoryCalls += 1;
						throw new Error('repository creation failed');
					}
				});

				await expect(harness.controller.retrySandboxSaveRead()).resolves.toBe('failed');
				expect(factoryCalls).toBe(1);
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');
			}
		);

		it(
			'retrySandboxSaveRead heals through a real Tauri repository whose load failed then recovered',
			{ timeout: 30_000 },
			async () => {
				expect.assertions(7);
				// The REAL Tauri repository over the mocked plugin-store load: the
				// initial load() and its immediate reconnect both reject (the
				// repository wraps the rejected connection promise), then storage
				// heals.
				const stagedValues = new Map<string, unknown>();
				const store: StoreLike & { values: Map<string, unknown> } = {
					values: new Map<string, unknown>(),
					async get<T>(key: string) {
						return this.values.get(key) as T | null | undefined;
					},
					async set(key: string, value: unknown) {
						stagedValues.set(key, value);
					},
					async save() {
						for (const [key, value] of stagedValues) this.values.set(key, value);
						stagedValues.clear();
					}
				};
				tauriLoadMock
					.mockRejectedValueOnce(new Error('store load failed'))
					.mockRejectedValueOnce(new Error('store load failed'))
					.mockResolvedValue(store);
				const harness = createHarness({
					createSaveRepository: async () => createTauriSaveRepository()
				});
				const founding = foundingInput(createNewGame('convenience', 42));

				// Startup: the Tauri store connection fails and the gate closes.
				await expect(harness.controller.initializeSaves()).rejects.toThrow('store load failed');
				expect(harness.controller.state.sandboxSaveRead).toBe('failed');
				expect(await harness.controller.foundStore(founding)).toEqual({ status: 'unavailable' });

				// Storage heals (the mocked load now resolves): the retry must
				// reconnect through the SAME repository instead of re-awaiting the
				// cached rejection forever. The empty healed store resolves the gate.
				await harness.controller.retrySandboxSaveRead();
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				expect(harness.controller.state.sandboxGame).toBeNull();

				// Founding commits and the autosave lands in the healed store.
				const result = await harness.controller.foundStore(founding);
				await flushMicrotasks();
				expect(result.status).toBe('sandbox-committed');
				const storedSnapshot = validateSaveStoreSnapshot(store.values.get(SAVE_STORE_KEY));
				expect(storedSnapshot.autoSave?.game.stores[0]?.tileId).toBe(founding.tileId);
			}
		);

		it(
			'retrySandboxSaveRead sequences behind the pending initialization without creating a second repository',
			{ timeout: 30_000 },
			async () => {
				expect.assertions(13);
				const { scenarioRepository, run, revision } = await seedPersistedState();
				// The first read fails (storage still broken), later reads succeed:
				// a deterministic stand-in for "storage heals between the initial
				// read and the sequenced retry".
				class SequencedHealSaveStoreDriver implements SaveStoreDriver {
					writes: SaveStoreSnapshot[] = [];
					readCalls = 0;

					constructor(private snapshot: SaveStoreSnapshot) {}

					async read(): Promise<DecodeSaveStoreResult> {
						this.readCalls += 1;
						if (this.readCalls === 1) throw new Error('storage read failed');
						return decodeSaveStoreSnapshot(this.snapshot);
					}

					async write(snapshot: SaveStoreSnapshot): Promise<void> {
						this.writes.push(snapshot);
						this.snapshot = structuredClone(snapshot);
					}
				}

				const driver = new SequencedHealSaveStoreDriver(createEmptySaveStore());
				const saveGate = deferred<SaveRepository>();
				let factoryCalls = 0;
				const harness = createHarness({
					scenarioRepository,
					createSaveRepository: async () => {
						factoryCalls += 1;
						await saveGate.promise;
						return new SaveRepositoryFromDriver(driver);
					}
				});
				const init = harness.controller.initializeSaves();
				await flushMicrotasks();
				expect(factoryCalls).toBe(1);

				// Opening Saves while the startup read is parked on repository
				// creation must not start a second creation: the retry sequences
				// behind the initialization, writes nothing, and the gate stays put.
				const retry = harness.controller.retrySandboxSaveRead();
				await flushMicrotasks();
				expect(factoryCalls).toBe(1);
				expect(harness.controller.state.sandboxSaveRead).toBe('unresolved');
				expect(driver.writes).toHaveLength(0);

				// The initial read answers first — and fails while storage is
				// still broken.
				saveGate.resolve(new SaveRepositoryFromDriver(driver));
				await expect(init).rejects.toThrow('storage read failed');

				// The healed (empty) retry read lands AFTER the initial failure
				// (read #1 = the failed startup read, read #2 = the retry): the
				// late initial failure did not lock the gate again, and the retry
				// created no repository of its own.
				await retry;
				expect(driver.readCalls).toBe(2);
				expect(harness.controller.state.sandboxSaveRead).toBe('resolved');
				expect(factoryCalls).toBe(1);
				expect(harness.controller.state.sandboxGame).toBeNull();
				expect(driver.writes).toHaveLength(0);

				// The retry set no explicit sandbox intent: a later scenario
				// initialization still adopts the active run.
				await harness.controller.initializeScenarios();
				expect(harness.controller.state.playMode).toBe('scenario');
				expect(harness.controller.state.activeScenarioRevision).toBe(revision);
				expect(harness.controller.state.activeScenarioRun).toEqual(run);
			}
		);

		it(
			'treats an invalid autosave as absent: founding screen with diagnostics and stored siblings preserved',
			{ timeout: 30_000 },
			async () => {
				const savedSandbox = createNewGame('convenience', 42);
				const siblingRecord = {
					schemaVersion: SAVE_SCHEMA_VERSION,
					metadata: {
						id: 'manual-1',
						name: 'Sibling',
						kind: 'manual' as const,
						updatedAt: '2026-08-01T12:00:00.000Z',
						day: savedSandbox.day,
						cash: savedSandbox.cash,
						storeCount: savedSandbox.stores.length,
						activeCityId: savedSandbox.activeCityId
					},
					game: savedSandbox
				};
				const corruptSnapshot = {
					...createEmptySaveStore(),
					autoSave: {
						schemaVersion: SAVE_SCHEMA_VERSION,
						metadata: siblingRecord.metadata,
						game: null
					},
					manualSlots: [siblingRecord]
				};
				const saveRepository = new SaveRepositoryFromDriver(
					new MemorySaveStoreDriver(corruptSnapshot)
				);

				const harness = createHarness({ saveRepository });
				await harness.controller.initializeSaves();

				// The corrupt autosave is dropped (absent), the manual slot survives,
				// and the diagnostics surface through the published summary.
				expect(harness.controller.state.sandboxGame).toBeNull();
				expect(harness.onSaveSummary).toHaveBeenCalledTimes(1);
				const summary = harness.onSaveSummary.mock.calls[0]![0] as SaveSummary;
				expect(summary.diagnostics.length).toBeGreaterThan(0);
				expect(summary.manualSlots.map((slot) => slot.id)).toEqual(['manual-1']);

				// Founding is safe now: the new autosave replaces only the corrupt slot.
				const result = await harness.controller.foundStore(foundingInput(savedSandbox));
				await flushMicrotasks();
				expect(result.status).toBe('sandbox-committed');
				expect((await saveRepository.getAutoSave())?.game.stores).toHaveLength(1);
				expect((await saveRepository.getSummary()).manualSlots.map((slot) => slot.id)).toEqual([
					'manual-1'
				]);
			}
		);
	});

	describe('manual save slots', () => {
		it('returns silently before the save repository is ready', async () => {
			const harness = createHarness();
			expect(await harness.controller.saveManualSlot('Mine')).toBeNull();
			expect(await harness.controller.deleteManualSlot('manual-1')).toBe(false);
			await expect(harness.controller.refreshSaveSummary()).resolves.toBeUndefined();
			expect(harness.onSaveSummary).not.toHaveBeenCalled();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('returns null without writing when no game is loaded in any mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			expect(await harness.controller.saveManualSlot('No game')).toBeNull();
			const summary = await harness.saveRepository.getSummary();
			expect(summary.manualSlots).toEqual([]);
		});

		it('creates a manual slot from the raw sandbox game, leaving the summary refresh to the caller', async () => {
			const repository = createRecordingSaveRepository();
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 21);
			harness.controller.loadSandboxGame(game);
			harness.onSaveSummary.mockClear();

			const metadata = await harness.controller.saveManualSlot('My Save');

			expect(metadata?.name).toBe('My Save');
			expect(repository.createManualSlot).toHaveBeenCalledTimes(1);
			expect(repository.createManualSlot).toHaveBeenCalledWith('My Save', game);
			expect(repository.overwriteManualSlot).not.toHaveBeenCalled();
			// The write must not await the summary read: the page sets success
			// feedback in this window, then refreshes on its own.
			expect(harness.onSaveSummary).not.toHaveBeenCalled();
			await harness.controller.refreshSaveSummary();
			expect(harness.onSaveSummary).toHaveBeenCalledTimes(1);
			expect(harness.onSaveSummary).toHaveBeenCalledWith(await repository.all.getSummary());
			// Manual saves never route through the autosave path.
			expect(repository.saveAuto).not.toHaveBeenCalled();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('overwrites an existing slot when a slot id is given', async () => {
			const repository = createRecordingSaveRepository();
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 22);
			harness.controller.loadSandboxGame(game);
			const created = await harness.controller.saveManualSlot('First name');
			expect(created).not.toBeNull();

			const renamed = await harness.controller.saveManualSlot('Second name', created!.id);

			expect(repository.overwriteManualSlot).toHaveBeenCalledTimes(1);
			expect(repository.overwriteManualSlot).toHaveBeenCalledWith(created!.id, 'Second name', game);
			expect(renamed?.name).toBe('Second name');
			const summary = await repository.all.getSummary();
			expect(summary.manualSlots).toHaveLength(1);
			expect(summary.manualSlots[0]?.name).toBe('Second name');
		});

		it('saves the active scenario run game, not the sandbox game, while a challenge is active', async () => {
			const repository = createRecordingSaveRepository();
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 30));
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			expect(harness.controller.state.playMode).toBe('scenario');

			const metadata = await harness.controller.saveManualSlot('Challenge copy');

			expect(metadata?.name).toBe('Challenge copy');
			expect(repository.createManualSlot).toHaveBeenCalledTimes(1);
			expect(repository.createManualSlot).toHaveBeenCalledWith('Challenge copy', run.game);
			expect(repository.createManualSlot.mock.calls[0]?.[1]).not.toBe(
				harness.controller.state.sandboxGame
			);
		});

		it('deletes a manual slot, leaving the summary refresh to the caller', async () => {
			const repository = createRecordingSaveRepository();
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 23));
			const created = await harness.controller.saveManualSlot('Doomed');
			await harness.controller.refreshSaveSummary();
			harness.onSaveSummary.mockClear();

			expect(await harness.controller.deleteManualSlot(created!.id)).toBe(true);

			expect(repository.deleteManualSlot).toHaveBeenCalledWith(created!.id);
			// Delete resolves without waiting on the summary read.
			expect(harness.onSaveSummary).not.toHaveBeenCalled();
			await harness.controller.refreshSaveSummary();
			const summary = await repository.all.getSummary();
			expect(summary.manualSlots).toEqual([]);
			expect(harness.onSaveSummary).toHaveBeenCalledTimes(1);
			expect(repository.saveAuto).not.toHaveBeenCalled();
		});

		it('propagates repository errors from save, delete, and summary refresh', async () => {
			const repository = createRecordingSaveRepository({
				createManualSlot: async () => {
					throw new Error('create boom');
				}
			});
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 24));
			await expect(harness.controller.saveManualSlot('Failing')).rejects.toThrow('create boom');

			const failingDelete = createRecordingSaveRepository({
				deleteManualSlot: async () => {
					throw new Error('delete boom');
				}
			});
			const harness2 = createHarness({ saveRepository: failingDelete.all });
			await harness2.controller.initializeSaves();
			await expect(harness2.controller.deleteManualSlot('manual-1')).rejects.toThrow('delete boom');

			const failingSummary = createRecordingSaveRepository({
				getSummary: async () => {
					throw new Error('summary boom');
				}
			});
			const harness3 = createHarness({ saveRepository: failingSummary.all });
			await expect(harness3.controller.initializeSaves()).rejects.toThrow('summary boom');
			await expect(harness3.controller.refreshSaveSummary()).rejects.toThrow('summary boom');
		});

		it('keeps a deferred summary out of the slot-write path and publishes it once it resolves', async () => {
			// `initializeSaves` consumes the first summary read; every later
			// read parks on the gate, like a slow Tauri store read.
			const summaryGate = deferred<SaveSummary>();
			let summaryReads = 0;
			const repository = createRecordingSaveRepository({
				getSummary: async () => {
					summaryReads += 1;
					return summaryReads === 1
						? { autoSave: null, manualSlots: [], diagnostics: [] }
						: summaryGate.promise;
				}
			});
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 25));
			harness.onSaveSummary.mockClear();

			// The write resolves while the summary read is still pending, which
			// is the window the page uses to set success feedback.
			await expect(
				harness.controller.saveManualSlot('Written then pending')
			).resolves.toMatchObject({
				name: 'Written then pending'
			});
			expect(harness.onSaveSummary).not.toHaveBeenCalled();

			const refreshed = harness.controller.refreshSaveSummary();
			summaryGate.resolve({ autoSave: null, manualSlots: [], diagnostics: [] });
			await expect(refreshed).resolves.toBeUndefined();
			expect(harness.onSaveSummary).toHaveBeenCalledTimes(1);
			expect(harness.onSaveSummary).toHaveBeenCalledWith({
				autoSave: null,
				manualSlots: [],
				diagnostics: []
			});
		});

		it('propagates a rejected deferred summary refresh so callers surface the error after their own feedback', async () => {
			const summaryGate = deferred<SaveSummary>();
			let summaryReads = 0;
			const repository = createRecordingSaveRepository({
				getSummary: async () => {
					summaryReads += 1;
					return summaryReads === 1
						? { autoSave: null, manualSlots: [], diagnostics: [] }
						: summaryGate.promise;
				}
			});
			const harness = createHarness({ saveRepository: repository.all });
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 28));

			// The write still succeeds even though the summary read will fail;
			// the rejection surfaces on the caller's refresh.
			await expect(harness.controller.saveManualSlot('Written then lost')).resolves.toMatchObject({
				name: 'Written then lost'
			});
			summaryGate.reject(new Error('summary boom'));
			await expect(harness.controller.refreshSaveSummary()).rejects.toThrow('summary boom');
		});

		it('loading a manual slot does not trigger an autosave', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 26));
			const created = await harness.controller.saveManualSlot('Roundtrip');
			harness.onAutoSave.mockClear();

			expect(await harness.controller.loadManualSave(created!.id)).toBe('loaded');
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});
	});

	describe('selectReadOnlyTile', () => {
		it('forwards the kind and tile id to the callback', () => {
			const harness = createHarness();
			harness.controller.selectReadOnlyTile('industry', 'industry-city-2-3');
			expect(harness.onReadOnlySelection).toHaveBeenCalledWith('industry', 'industry-city-2-3');
		});

		it('is a no-op when no callback is configured', () => {
			const controller = new GameRouteController({
				createSaveRepository: async () => createSaveRepository(),
				createScenarioRepository: async () => createScenarioMemoryRepository(),
				resolveScenarioDefinition: resolveScenarioDefinition,
				playSfx: vi.fn()
			});
			expect(() => controller.selectReadOnlyTile('retail', 't-1')).not.toThrow();
		});
	});

	describe('dismissScenarioOperationError', () => {
		it('clears the error and retry when present', async () => {
			const harness = createHarness({
				createScenarioRepository: async () =>
					failingScenarioRepository({
						getSummary: async () => {
							throw new Error('storage down');
						}
					})
			});
			await harness.controller.initializeScenarios();
			expect(harness.controller.state.scenarioOperationError).not.toBeNull();
			harness.controller.dismissScenarioOperationError();
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});

		it('is a no-op when there is no error or retry', () => {
			const harness = createHarness();
			const before = harness.controller.state;
			harness.controller.dismissScenarioOperationError();
			expect(harness.controller.state).toBe(before);
		});
	});

	describe('startScenarioRun', () => {
		it('persists the run, switches to scenario mode, and refreshes the summary', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();
			const result = await harness.controller.startScenarioRun(definition, definition.officialSeed);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.activeScenarioRun).not.toBeNull();
			expect(harness.controller.state.activeScenarioRun?.eligibility).toBe('ranked');
		});

		it('returns rejected and surfaces the error when the definition cannot start', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();
			const broken: ScenarioDefinition = {
				...definition,
				start: {
					...definition.start,
					foundingStore: {
						...definition.start.foundingStore,
						cityId: 'does-not-exist' as WorldCityId
					}
				}
			};
			const result = await harness.controller.startScenarioRun(broken, definition.officialSeed);
			expect(result).toEqual({ status: 'rejected' });
			expect(harness.controller.state.scenarioOperationError).not.toBeNull();
		});

		it('returns unavailable when the scenario repository is missing', async () => {
			const harness = createHarness();
			const definition = firstProfitDefinition();
			const result = await harness.controller.startScenarioRun(definition, definition.officialSeed);
			expect(result).toEqual({ status: 'unavailable' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
		});

		it('returns confirmation-required with the existing runId when an active run exists and confirmed is false', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const firstRunId = harness.controller.state.activeScenarioRun!.runId;

			// Starting with a different seed creates a new run that conflicts.
			const definition = firstProfitDefinition();
			const result = await harness.controller.startScenarioRun(
				definition,
				definition.officialSeed + 1
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: firstRunId,
				expectedRevision: 1
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(firstRunId);
		});

		it('starts and persists when confirmed is true with the expected runId', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const originalRunId = harness.controller.state.activeScenarioRun!.runId;
			const definition = firstProfitDefinition();
			const result = await harness.controller.startScenarioRun(
				definition,
				definition.officialSeed + 1,
				true,
				originalRunId
			);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun?.runId).not.toBe(originalRunId);
		});

		it('returns confirmation-required when a confirmed start loses the compare-and-swap', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const definition = firstProfitDefinition();

			// Step 1: unconfirmed start discovers the existing run and returns
			// its runId as the expected identity.
			const confirmResult = await harness.controller.startScenarioRun(
				definition,
				definition.officialSeed + 1,
				false
			);
			expect(confirmResult).toEqual({
				status: 'confirmation-required',
				expectedRunId: harness.controller.state.activeScenarioRun!.runId,
				expectedRevision: 1
			});
			if (confirmResult.status !== 'confirmation-required') {
				throw new Error('Expected confirmation-required');
			}
			const expectedRunId = confirmResult.expectedRunId!;

			// Another tab replaces the run between confirmation and commit.
			const replacementStarted = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!replacementStarted.ok) throw new Error('replacement start failed');
			const replacement = replacementStarted.value;
			await scenarioRepository.saveActiveRun(replacement, { replace: true });

			// Step 2: confirmed start with the stale expectedRunId. The
			// compare-and-swap detects the identity mismatch and refuses the
			// write instead of silently clobbering the newer run.
			const result = await harness.controller.startScenarioRun(
				definition,
				definition.officialSeed + 1,
				true,
				expectedRunId
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: replacement.runId,
				expectedRevision: 2
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(replacement.runId);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});

		it('returns failed and arms a retry when saveActiveRun throws', async () => {
			const harness = createHarness({
				createScenarioRepository: async () => failingScenarioRepository()
			});
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();
			const result = await harness.controller.startScenarioRun(definition, definition.officialSeed);
			expect(result).toEqual({ status: 'failed' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
			expect(harness.controller.state.retryScenarioOperation).not.toBeNull();
		});

		it('returns confirmation-required when another tab advances the same run between dialog-open and confirm-click', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const existingRun = harness.controller.state.activeScenarioRun!;
			const definition = firstProfitDefinition();

			// Step 1: unconfirmed start discovers the existing run and returns
			// its (runId, revision) pair as the confirmation token.
			const confirmResult = await harness.controller.startScenarioRun(
				definition,
				definition.officialSeed + 1,
				false
			);
			expect(confirmResult.status).toBe('confirmation-required');
			if (confirmResult.status !== 'confirmation-required') {
				throw new Error('Expected confirmation-required');
			}
			const expectedRunId = confirmResult.expectedRunId!;
			const expectedRevision = confirmResult.expectedRevision!;
			expect(expectedRunId).toBe(existingRun.runId);
			expect(expectedRevision).toBe(1);

			// Another tab advances the SAME run (runId unchanged, revision
			// bumped from 1 to 2) between dialog-open and confirm-click. This
			// is the race the revision token closes: without binding the
			// confirmed write to the stale revision, the confirmed call would
			// re-read the now-bumped revision, the runId check would pass, the
			// fresh-revision check would pass, and the replacement would
			// silently clobber the other tab's progress.
			await scenarioRepository.saveActiveRun(existingRun, { expectedRevision: 1 });

			// Step 2: confirmed start with the stale (runId, revision) token.
			// The CAS detects the revision mismatch and refuses the write,
			// re-surfacing confirmation with the newer revision.
			const result = await harness.controller.startScenarioRun(
				definition,
				definition.officialSeed + 1,
				true,
				expectedRunId,
				expectedRevision
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: existingRun.runId,
				expectedRevision: 2
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(existingRun.runId);
			expect(harness.controller.state.activeScenarioRevision).toBe(2);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});
	});

	describe('resumeScenarioRun', () => {
		it('returns unavailable before scenarios are initialized', async () => {
			const harness = createHarness();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'unavailable' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('persistence-read-failed');
		});

		it('returns unavailable when no run is stored', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'unavailable' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('missing-run');
		});

		it('loads the run and switches to scenario mode', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			harness.controller.returnToSandbox();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.playMode).toBe('scenario');
			expect(harness.controller.state.activeScenarioRun).not.toBeNull();
		});

		it('keeps the run reference stable when resuming a content-identical active run', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const before = harness.controller.state.activeScenarioRun;
			harness.controller.returnToSandbox();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun).toBe(before);
		});

		it('does not notify the accepted-change observer on resume or external snapshot adoption', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			// Another tab advances the same run; this tab then resumes the newer snapshot.
			const other = createHarness({ scenarioRepository });
			await other.controller.initializeScenarios();
			await other.controller.advanceDay();
			harness.controller.returnToSandbox();
			const epochBefore = harness.controller.state.scenarioRunSyncEpoch;
			harness.onAcceptedGameChange.mockClear();

			expect(await harness.controller.resumeScenarioRun('first-profit')).toEqual({
				status: 'committed'
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(run.runId);
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(epochBefore + 1);
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('returns failed and arms a retry when loadActiveRun throws', async () => {
			const harness = createHarness({
				createScenarioRepository: async () =>
					failingScenarioRepository({
						loadActiveRun: async () => {
							throw new Error('read failed');
						},
						loadActiveRunWithRevision: async () => {
							throw new Error('read failed');
						}
					})
			});
			await harness.controller.initializeScenarios();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'failed' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('persistence-read-failed');
			expect(harness.controller.state.retryScenarioOperation).not.toBeNull();
		});
	});

	describe('scenarioRunSyncEpoch (external snapshot adoption signal)', () => {
		it('does not bump the epoch on an ordinary local command publish', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const epochBefore = harness.controller.state.scenarioRunSyncEpoch;
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(epochBefore);
		});

		it('does not bump the epoch on a no-op resume of a content-identical run', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const epochBefore = harness.controller.state.scenarioRunSyncEpoch;
			harness.controller.returnToSandbox();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(epochBefore);
		});

		it('bumps the epoch when resume adopts a changed persisted snapshot for the same runId', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			const epochBefore = harness.controller.state.scenarioRunSyncEpoch;
			// Another tab advances the same run (same runId, newer snapshot).
			const other = createHarness({ scenarioRepository });
			await other.controller.initializeScenarios();
			await other.controller.advanceDay();
			// This tab still holds the stale in-memory run. Returning to sandbox
			// keeps it; resuming loads the now-advanced stored snapshot (same
			// runId, different content) so the adopt path must fire.
			harness.controller.returnToSandbox();
			const result = await harness.controller.resumeScenarioRun('first-profit');
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(run.runId);
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(epochBefore + 1);
		});

		it('bumps the epoch when a save conflict surfaces a same-runId replacement', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			const epochBefore = harness.controller.state.scenarioRunSyncEpoch;
			// Construct a same-runId, different-content snapshot (another tab
			// advanced the same run).
			const advanced: ScenarioRun = {
				...run,
				game: { ...run.game, day: run.game.day + 1 }
			};
			const conflictOutcome: ScenarioSaveOutcome = {
				status: 'conflict',
				activeRun: advanced,
				revision: 0
			};
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockResolvedValue(conflictOutcome);
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'confirmation-required' });
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(run.runId);
			expect(harness.controller.state.scenarioRunSyncEpoch).toBe(epochBefore + 1);
		});
	});

	describe('restartScenarioRun', () => {
		it('returns unavailable before scenarios are initialized', async () => {
			const harness = createHarness();
			const result = await harness.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'unavailable' });
		});

		it('returns unavailable when no run is stored', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const result = await harness.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'unavailable' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('missing-run');
		});

		it('returns unavailable when the stored run version does not match the ref', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const result = await harness.controller.restartScenarioRun({
				scenarioId: 'first-profit',
				version: 99
			});
			expect(result).toEqual({ status: 'unavailable' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('stale-definition');
		});

		it('returns rejected when the definition cannot be resolved', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			// Use a controller whose resolver returns undefined for every ref,
			// so the run matches the ref but the definition is unresolvable.
			const controller2 = new GameRouteController({
				createSaveRepository: async () => createSaveRepository(),
				createScenarioRepository: async () => scenarioRepository,
				resolveScenarioDefinition: () => undefined,
				playSfx: vi.fn()
			});
			await controller2.initializeScenarios();
			const result = await controller2.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'rejected' });
			expect(controller2.state.scenarioOperationError?.code).toBe('stale-definition');
		});

		it('restarts the run with the stored seed and refreshes the summary', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const originalRunId = harness.controller.state.activeScenarioRun!.runId;
			const result = await harness.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun?.runId).not.toBe(originalRunId);
		});

		it('returns failed with a read-phase error when loadActiveRun throws', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const failing = failingScenarioRepository({
				loadActiveRun: async () => {
					throw new Error('read failed');
				},
				loadActiveRunWithRevision: async () => {
					throw new Error('read failed');
				}
			});
			const harness2 = createHarness({
				createScenarioRepository: async () => failing
			});
			await harness2.controller.initializeScenarios();
			const result = await harness2.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'failed' });
			expect(harness2.controller.state.scenarioOperationError?.code).toBe(
				'persistence-read-failed'
			);
		});

		it('returns failed with a write-phase error when saveActiveRun throws', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const storedRun = harness.controller.state.activeScenarioRun!;

			const failing = failingScenarioRepository({
				loadActiveRun: async () => storedRun,
				loadActiveRunWithRevision: async () => ({ run: storedRun, revision: 0 }),
				saveActiveRun: async () => {
					throw new Error('write failed');
				}
			});
			const harness2 = createHarness({
				createScenarioRepository: async () => failing
			});
			await harness2.controller.initializeScenarios();
			const result = await harness2.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'failed' });
			expect(harness2.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
		});

		it('returns confirmation-required when another tab replaced the run between read and write', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);

			// Simulate another tab replacing the run between the controller's
			// loadActiveRun read and the saveActiveRun write. The controller
			// passes the loaded run's runId as the compare-and-swap identity;
			// the repository's internal read finds a different runId and
			// refuses the save. Mock saveActiveRun to return that conflict.
			const definition = firstProfitDefinition();
			const replacementStarted = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!replacementStarted.ok) throw new Error('replacement start failed');
			const replacement = replacementStarted.value;
			const conflictOutcome: ScenarioSaveOutcome = {
				status: 'conflict',
				activeRun: replacement,
				revision: 0
			};
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockResolvedValue(conflictOutcome);

			const result = await harness.controller.restartScenarioRun(FIRST_PROFIT_REF);
			expect(result).toEqual({ status: 'confirmation-required' });
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(replacement.runId);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});
	});

	describe('importScenarioRun', () => {
		it('returns unavailable before scenarios are initialized', async () => {
			const harness = createHarness();
			const definition = firstProfitDefinition();
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed,
				false
			);
			expect(result).toEqual({ status: 'unavailable' });
		});

		it('returns confirmation-required with the existing runId when an active run exists and confirmed is false (import)', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const existingRunId = harness.controller.state.activeScenarioRun!.runId;
			const definition = firstProfitDefinition();
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				false
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: existingRunId,
				expectedRevision: 1
			});
		});

		it('starts and persists when confirmed is true', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const originalRunId = harness.controller.state.activeScenarioRun!.runId;
			const definition = firstProfitDefinition();
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				true
			);
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun?.runId).not.toBe(originalRunId);
		});

		it('returns rejected when the definition cannot start', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();
			const broken: ScenarioDefinition = {
				...definition,
				start: {
					...definition.start,
					foundingStore: {
						...definition.start.foundingStore,
						cityId: 'missing-city' as WorldCityId
					}
				}
			};
			const result = await harness.controller.importScenarioRun(
				broken,
				definition.officialSeed,
				false
			);
			expect(result).toEqual({ status: 'rejected' });
		});

		it('returns failed with a read-phase error when loadActiveRun throws', async () => {
			const harness = createHarness({
				createScenarioRepository: async () =>
					failingScenarioRepository({
						loadActiveRun: async () => {
							throw new Error('read failed');
						},
						loadActiveRunWithRevision: async () => {
							throw new Error('read failed');
						}
					})
			});
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed,
				false
			);
			expect(result).toEqual({ status: 'failed' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('persistence-read-failed');
		});

		it('returns failed with a write-phase error when saveActiveRun throws', async () => {
			const harness = createHarness({
				createScenarioRepository: async () => failingScenarioRepository()
			});
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed,
				false
			);
			expect(result).toEqual({ status: 'failed' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
		});

		it('returns confirmation-required when a confirmed import loses the compare-and-swap', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const definition = firstProfitDefinition();

			// Step 1: unconfirmed import discovers the existing run and returns
			// its runId as the expected identity.
			const confirmResult = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				false
			);
			expect(confirmResult).toEqual({
				status: 'confirmation-required',
				expectedRunId: harness.controller.state.activeScenarioRun!.runId,
				expectedRevision: 1
			});
			if (confirmResult.status !== 'confirmation-required') {
				throw new Error('Expected confirmation-required');
			}
			const expectedRunId = confirmResult.expectedRunId!;

			// Another tab replaces the run between confirmation and commit.
			const replacementStarted = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!replacementStarted.ok) throw new Error('replacement start failed');
			const replacement = replacementStarted.value;
			await scenarioRepository.saveActiveRun(replacement, { replace: true });

			// Step 2: confirmed import with the stale expectedRunId. The
			// compare-and-swap detects the identity mismatch and refuses the
			// write instead of silently clobbering the newer run.
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				true,
				expectedRunId
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: replacement.runId,
				expectedRevision: 2
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(replacement.runId);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});

		it('returns confirmation-required when an import into an empty slot loses the compare-and-swap', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			const definition = firstProfitDefinition();

			// No existing run — the unconfirmed import proceeds to save with
			// expectedRunId: null (expecting absence). Before the write lands,
			// another tab starts a run. Mock saveActiveRun to return the
			// conflict the repository would produce.
			const other = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!other.ok) throw new Error('other start failed');
			const conflictOutcome: ScenarioSaveOutcome = {
				status: 'conflict',
				activeRun: other.value,
				revision: 0
			};
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockResolvedValue(conflictOutcome);

			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				false
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: other.value.runId,
				expectedRevision: 0
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(other.value.runId);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
		});

		it('returns confirmation-required when another tab advances the same run between import dialog-open and confirm-click', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const existingRun = harness.controller.state.activeScenarioRun!;
			const definition = firstProfitDefinition();

			// Step 1: unconfirmed import discovers the existing run and returns
			// its (runId, revision) pair as the confirmation token.
			const confirmResult = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				false
			);
			expect(confirmResult.status).toBe('confirmation-required');
			if (confirmResult.status !== 'confirmation-required') {
				throw new Error('Expected confirmation-required');
			}
			const expectedRunId = confirmResult.expectedRunId!;
			const expectedRevision = confirmResult.expectedRevision!;
			expect(expectedRunId).toBe(existingRun.runId);
			expect(expectedRevision).toBe(1);

			// Another tab advances the SAME run (runId unchanged, revision
			// bumped from 1 to 2) between dialog-open and confirm-click.
			await scenarioRepository.saveActiveRun(existingRun, { expectedRevision: 1 });

			// Step 2: confirmed import with the stale (runId, revision) token.
			// The CAS detects the revision mismatch and refuses the write.
			const result = await harness.controller.importScenarioRun(
				definition,
				definition.officialSeed + 1,
				true,
				expectedRunId,
				expectedRevision
			);
			expect(result).toEqual({
				status: 'confirmation-required',
				expectedRunId: existingRun.runId,
				expectedRevision: 2
			});
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(existingRun.runId);
			expect(harness.controller.state.activeScenarioRevision).toBe(2);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});
	});

	describe('abandonScenarioRun', () => {
		it('returns unavailable when no run is active', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const result = await harness.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'unavailable' });
		});

		it('removes the run and returns to sandbox mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const result = await harness.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun).toBeNull();
			expect(harness.controller.state.playMode).toBe('sandbox');
		});

		it('clears the startup-adoption flag when abandoning leaves no game, so founding is not treated as adoption', async () => {
			// Persisted run, EMPTY autosave: initialization adopts the run alone,
			// then abandoning it leaves both games absent.
			const definition = firstProfitDefinition();
			const started = startScenarioTransition(definition, definition.officialSeed);
			if (!started.ok) throw new Error('fixture scenario start failed');
			const run = started.value;
			const scenarioRepository = createScenarioMemoryRepository({
				...createEmptyScenarioStore(),
				activeRunsByScenarioId: { [run.definition.scenarioId]: runRecord(run, 3) }
			});
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			expect(harness.controller.state.startupAdoptedGame).toBe(true);
			expect(harness.controller.state.sandboxGame).toBeNull();

			const result = await harness.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun).toBeNull();
			expect(harness.controller.state.sandboxGame).toBeNull();
			// A stale flag here would pause the next appearing game (the founding
			// below) as if it were a startup adoption.
			expect(harness.controller.state.startupAdoptedGame).toBe(false);

			const game = createNewGame('convenience', 1);
			const founding = await harness.controller.foundStore({
				archetypeId: 'convenience',
				city: game.cities[0]!,
				tileId: 'harbor-city-1-1',
				seed: 123
			});
			expect(founding.status).toBe('sandbox-committed');
			expect(harness.controller.state.startupAdoptedGame).toBe(false);
		});

		it('returns failed and arms a retry when commitTerminalRun throws', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			vi.spyOn(harness.scenarioRepository, 'commitTerminalRun').mockRejectedValue(
				new Error('commit failed')
			);
			const result = await harness.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'failed' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
			expect(harness.controller.state.retryScenarioOperation).not.toBeNull();
		});

		it('refuses to commit a terminal over a run advanced by another tab and surfaces the preserved run', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness1 = createHarness({ scenarioRepository });
			await harness1.controller.initializeScenarios();
			await startScenario(harness1.controller);
			const run = harness1.controller.state.activeScenarioRun!;

			// harness2 resumes the same run (gets revision 1).
			const harness2 = createHarness({ scenarioRepository });
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.activeScenarioRun?.runId).toBe(run.runId);
			expect(harness2.controller.state.activeScenarioRevision).toBe(1);

			// harness1 advances the run (revision becomes 2, game state
			// changes). harness2's in-memory run is now stale.
			await harness1.controller.advanceDay();
			expect(harness1.controller.state.activeScenarioRevision).toBe(2);

			// harness2 abandons. The repository must refuse the terminal
			// commit because the stored revision (2) no longer matches
			// harness2's tracked revision (1). The preserved run is surfaced
			// so the UI can offer Resume instead of silently destroying
			// progress.
			const commitSpy = vi.spyOn(harness2.scenarioRepository, 'commitTerminalRun');
			const result = await harness2.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'confirmation-required' });
			expect(harness2.controller.state.activeScenarioRun?.runId).toBe(run.runId);
			expect(harness2.controller.state.activeScenarioRun?.game.day).toBe(run.game.day + 1);
			expect(harness2.controller.state.activeScenarioRevision).toBe(2);
			// The run is still in storage.
			const stored = await scenarioRepository.loadActiveRun(run.definition.scenarioId);
			expect(stored?.runId).toBe(run.runId);
			expect(commitSpy).toHaveBeenCalledWith(
				expect.objectContaining({
					definition: run.definition,
					status: 'abandoned'
				}),
				{ expectedRevision: 1 }
			);
		});

		it('rereads an atomic run/revision pair when the tracked revision is null and refuses to commit a terminal over a run advanced by another tab', async () => {
			// When the tracked revision is null (init read failure,
			// post-terminal replacement, or re-init after removal), the
			// abandon must NOT call commitTerminalRun with an undefined
			// expectedRevision — that would omit the revision CAS and clear
			// the active entry on runId alone. Another tab can advance the
			// same run (same runId, bumped revision) between this tab's last
			// observation and the abandon; the runId check passes and the
			// stale tab commits a stale terminal over the newer revision.
			// The reread catches this: it re-reads an atomic run/revision
			// pair, compares the full run state, and surfaces a conflict if
			// they differ.
			const scenarioRepository = createScenarioMemoryRepository();
			const harness1 = createHarness({ scenarioRepository });
			await harness1.controller.initializeScenarios();
			await startScenario(harness1.controller);
			const run = harness1.controller.state.activeScenarioRun!;

			// harness2 resumes the same run but simulates a null tracked
			// revision (init read failure path) by failing the init re-read.
			// The summary still lists the run, so the controller stages it
			// with a null revision (the documented init-failure fallback).
			const harness2 = createHarness({ scenarioRepository });
			const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
			loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.activeScenarioRevision).toBeNull();

			// harness1 advances the run (revision becomes 2, game state
			// changes). harness2's in-memory run is now stale.
			await harness1.controller.advanceDay();
			expect(harness1.controller.state.activeScenarioRevision).toBe(2);

			// harness2 abandons with a null revision. The reread must
			// detect the content difference and surface a conflict instead
			// of calling commitTerminalRun with an undefined expectedRevision.
			const commitSpy = vi.spyOn(harness2.scenarioRepository, 'commitTerminalRun');
			const result = await harness2.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'confirmation-required' });
			expect(harness2.controller.state.activeScenarioRun?.runId).toBe(run.runId);
			expect(harness2.controller.state.activeScenarioRun?.game.day).toBe(run.game.day + 1);
			// commitTerminalRun must NOT have been called — the reread
			// detected the content difference and refused before reaching
			// the terminal commit call.
			expect(commitSpy).not.toHaveBeenCalled();
		});

		it('rereads and successfully commits the terminal when the tracked revision is null and the stored run still matches', async () => {
			// When the tracked revision is null but the reread confirms the
			// stored run is identical to the in-memory run, the abandon
			// proceeds with the reread's revision bound to the terminal
			// commit's CAS.
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const run = harness.controller.state.activeScenarioRun!;
			expect(harness.controller.state.activeScenarioRevision).toBe(1);

			// Stage the run with a null revision by failing the init re-read
			// on a second controller sharing the same repository. The summary
			// still lists the run, so the controller stages it with a null
			// revision (the documented init-failure fallback).
			const harness2 = createHarness({ scenarioRepository });
			const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
			loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.activeScenarioRevision).toBeNull();

			const commitSpy = vi.spyOn(harness2.scenarioRepository, 'commitTerminalRun');
			const result = await harness2.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'committed' });
			expect(harness2.controller.state.activeScenarioRun).toBeNull();
			// commitTerminalRun must have been called with the reread's
			// revision (1), not undefined, and the abandoned terminal run.
			expect(commitSpy).toHaveBeenCalledWith(
				expect.objectContaining({
					definition: run.definition,
					status: 'abandoned',
					result: expect.objectContaining({ outcome: 'abandoned' })
				}),
				{ expectedRevision: 1 }
			);
		});

		it('rereads and surfaces confirmation-required when the run was removed by another tab and the tracked revision is null', async () => {
			// When the tracked revision is null and the reread returns no
			// record (another tab abandoned the run between this tab's last
			// observation and the reread), surface the absence as a
			// confirmation-required so the UI reconciles instead of
			// claiming a successful abandon that did nothing.
			const scenarioRepository = createScenarioMemoryRepository();
			const harness1 = createHarness({ scenarioRepository });
			await harness1.controller.initializeScenarios();
			await startScenario(harness1.controller);

			// harness2 stages the run with a null revision by failing the
			// init re-read (the documented init-failure fallback).
			const harness2 = createHarness({ scenarioRepository });
			const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
			loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
			await harness2.controller.initializeScenarios();
			expect(harness2.controller.state.activeScenarioRevision).toBeNull();

			// harness1 abandons first, removing the run from storage.
			await harness1.controller.abandonScenarioRun();

			const commitSpy = vi.spyOn(harness2.scenarioRepository, 'commitTerminalRun');
			const result = await harness2.controller.abandonScenarioRun();
			expect(result).toEqual({ status: 'confirmation-required' });
			expect(harness2.controller.state.activeScenarioRun).toBeNull();
			expect(harness2.controller.state.activeScenarioRevision).toBeNull();
			// commitTerminalRun must NOT have been called — the reread
			// returned no record and the abandon refused.
			expect(commitSpy).not.toHaveBeenCalled();
		});
	});

	describe('commitMutation sandbox paths', () => {
		it('returns a typed decision rejection without state, autosave, or sound', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			const stateChangesBefore = harness.onStateChange.mock.calls.length;
			const sfxCallsBefore = harness.sfx.mock.calls.length;

			const result = await harness.controller.resolveDecision('missing-decision', 'missing-option');

			expect(result).toEqual({
				status: 'decision-rejected',
				code: 'decision-not-found',
				context: { decisionId: 'missing-decision' }
			});
			expect(harness.controller.state.sandboxGame).toBe(game);
			expect(harness.onStateChange).toHaveBeenCalledTimes(stateChangesBefore);
			expect(harness.sfx).toHaveBeenCalledTimes(sfxCallsBefore);
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('returns a typed finance rejection without publishing or autosaving', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			const stateChangesBefore = harness.onStateChange.mock.calls.length;
			const result = await harness.controller.repayFinanceLoan('missing-loan', 100);

			expect(result).toEqual({
				status: 'domain-rejected',
				code: 'loanNotFound',
				context: { loanId: 'missing-loan' }
			});
			expect(harness.controller.state.sandboxGame).toBe(game);
			expect(harness.onStateChange.mock.calls.length).toBe(stateChangesBefore);
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('commits a manual transfer through one publish and autosave', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createControllerLogisticsGame();
			harness.controller.loadSandboxGame(game);
			harness.onStateChange.mockClear();
			harness.onAutoSave.mockClear();

			const result = await harness.controller.dispatchManualTransfer(validManualTransferInput());

			expect(result).toEqual({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.state.sandboxGame?.logistics.transferOrders).toHaveLength(1);
			expect(harness.onStateChange).toHaveBeenCalledTimes(1);
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(1);
			const saved = await harness.saveRepository.getAutoSave();
			expect(saved?.game.logistics.transferOrders).toHaveLength(1);
		});

		it('returns the exact logistics failure without publishing or autosaving', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createControllerLogisticsGame();
			harness.controller.loadSandboxGame(game);
			harness.onStateChange.mockClear();
			harness.onAutoSave.mockClear();

			const result = await harness.controller.dispatchManualTransfer(
				validManualTransferInput({ quantity: 0 })
			);

			expect(result).toEqual({ status: 'logistics-rejected', reason: 'invalid-quantity' });
			expect(harness.controller.state.sandboxGame).toBe(game);
			expect(harness.onStateChange).not.toHaveBeenCalled();
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('routes recurring route create/edit/pause/resume/reprioritize/remove through the boundary', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createControllerLogisticsGame());
			harness.onAutoSave.mockClear();

			const created = await harness.controller.createRecurringRoute(validRecurringRouteInput());
			expect(created).toEqual({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.state.sandboxGame?.logistics.recurringRoutes[0]?.id).toBe(
				'route-1'
			);

			const update: RecurringRouteUpdateInput = {
				originCityId: 'breadbasket-basin',
				destinationCityId: 'industry-city',
				materialId: 'grain',
				capacity: 17,
				frequencyDays: 5,
				leadTimeDays: 4,
				transportCostPerUnit: 3
			};
			expect(await harness.controller.updateRecurringRoute('route-1', update)).toEqual({
				status: 'sandbox-committed',
				changed: true
			});
			expect(await harness.controller.pauseRecurringRoute('route-1')).toEqual({
				status: 'sandbox-committed',
				changed: true
			});
			expect(await harness.controller.resumeRecurringRoute('route-1')).toEqual({
				status: 'sandbox-committed',
				changed: true
			});
			expect(await harness.controller.reprioritizeRecurringRoute('route-1', 0)).toEqual({
				status: 'sandbox-committed',
				changed: true
			});
			expect(await harness.controller.removeRecurringRoute('route-1')).toEqual({
				status: 'sandbox-committed',
				changed: true
			});
			expect(harness.controller.state.sandboxGame?.logistics.recurringRoutes).toEqual([]);
		});

		it('returns route-not-found as a typed logistics rejection', async () => {
			const harness = createHarness();
			harness.controller.loadSandboxGame(createControllerLogisticsGame());

			expect(await harness.controller.pauseRecurringRoute('route-missing')).toEqual({
				status: 'logistics-rejected',
				reason: 'route-not-found'
			});
		});

		it('returns route-not-found from update, resume, reprioritize, and remove as typed logistics rejections', async () => {
			const harness = createHarness();
			harness.controller.loadSandboxGame(createControllerLogisticsGame());
			const update: RecurringRouteUpdateInput = {
				originCityId: 'industry-city',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water',
				capacity: 30,
				frequencyDays: 3,
				leadTimeDays: 2,
				transportCostPerUnit: 2
			};

			expect(await harness.controller.updateRecurringRoute('route-missing', update)).toEqual({
				status: 'logistics-rejected',
				reason: 'route-not-found'
			});
			expect(await harness.controller.resumeRecurringRoute('route-missing')).toEqual({
				status: 'logistics-rejected',
				reason: 'route-not-found'
			});
			expect(await harness.controller.reprioritizeRecurringRoute('route-missing', 0)).toEqual({
				status: 'logistics-rejected',
				reason: 'route-not-found'
			});
			expect(await harness.controller.removeRecurringRoute('route-missing')).toEqual({
				status: 'logistics-rejected',
				reason: 'route-not-found'
			});
		});

		it('returns invalid-capacity as a typed logistics rejection from createRecurringRoute', async () => {
			const harness = createHarness();
			harness.controller.loadSandboxGame(createControllerLogisticsGame());

			expect(
				await harness.controller.createRecurringRoute(validRecurringRouteInput({ capacity: 0 }))
			).toEqual({ status: 'logistics-rejected', reason: 'invalid-capacity' });
		});

		it('rejects scenario-shaped route inputs in sandbox mode as typed logistics failures', async () => {
			const harness = createHarness();
			harness.controller.loadSandboxGame(createControllerLogisticsGame());
			const full = validRecurringRouteInput();
			const scenarioCreate = {
				originCityId: full.originCityId,
				destinationCityId: full.destinationCityId,
				materialId: full.materialId,
				capacity: full.capacity,
				frequencyDays: full.frequencyDays,
				priority: full.priority
			};

			expect(await harness.controller.createRecurringRoute(scenarioCreate)).toEqual({
				status: 'logistics-rejected',
				reason: 'invalid-lead-time-days'
			});
			expect(await harness.controller.updateRecurringRoute('route-1', scenarioCreate)).toEqual({
				status: 'logistics-rejected',
				reason: 'invalid-lead-time-days'
			});
			// A half-shaped input (exactly one rate field present) also takes the
			// sandbox transition path, never the scenario command.
			expect(
				await harness.controller.createRecurringRoute({ ...scenarioCreate, leadTimeDays: 2 })
			).toEqual({ status: 'logistics-rejected', reason: 'invalid-lead-time-days' });
		});

		it('returns insufficient-origin-stock as a typed logistics rejection from dispatchManualTransfer', async () => {
			const harness = createHarness();
			harness.controller.loadSandboxGame(createControllerLogisticsGame());

			expect(
				await harness.controller.dispatchManualTransfer(validManualTransferInput({ quantity: 999 }))
			).toEqual({
				status: 'logistics-rejected',
				reason: 'insufficient-origin-stock'
			});
		});

		it('commits a successful finance action exactly once in sandbox mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 3));
			const result = await harness.controller.borrowWorkingCapital(1_000, 56);

			expect(result).toMatchObject({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.state.sandboxGame?.finance.loans).toHaveLength(2);
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(1);
		});

		it('classifies an expected-cost mismatch as a typed domain rejection', async () => {
			const harness = createHarness();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame({
				...game,
				world: {
					revealedCityIds: ['harbor-city', 'industry-city', 'campus-junction'],
					openedCityIds: ['harbor-city', 'industry-city'],
					claimedMilestoneIds: []
				}
			});

			expect(await harness.controller.financeWorldCity('campus-junction', 0)).toEqual({
				status: 'domain-rejected',
				code: 'purchaseCostChanged',
				context: { expectedCost: 0, purchaseCost: 18_000 }
			});
		});
		it('routes payOff, refinance, financeRetailStore, and financeIndustrialBuilding through commitMutation', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 3));

			expect(await harness.controller.payOffFinanceLoan('missing-loan')).toMatchObject({
				status: 'domain-rejected',
				code: 'loanNotFound'
			});
			expect(await harness.controller.refinanceFinanceLoan('missing-loan', 56)).toMatchObject({
				status: 'domain-rejected',
				code: 'loanNotFound'
			});
			expect(
				await harness.controller.financeRetailStore('harbor-city-1-1', 'convenience', 0)
			).toMatchObject({ status: 'domain-rejected' });
			expect(
				await harness.controller.financeIndustrialBuilding('industry-city-1-1', 'warehouse', 0)
			).toMatchObject({ status: 'domain-rejected' });
		});
		it('returns unavailable when no sandbox game is loaded and the mutation requires one', async () => {
			const harness = createHarness();
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'unavailable' });
		});

		it('commits a sandbox mutation and plays the cue', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			const result = await harness.controller.advanceDay();
			expect(result.status).toBe('sandbox-committed');
			expect((result as { changed: boolean }).changed).toBe(true);
			expect(harness.controller.state.sandboxGame?.day).toBe(game.day + 1);
			expect(harness.sfx).toHaveBeenCalledWith('sfx.time.advance-day');
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalled();
		});

		it('updates a store product brand only through the sandbox mutation boundary', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 3));
			harness.onStateChange.mockClear();
			harness.onAutoSave.mockClear();
			harness.sfx.mockClear();

			const result = await harness.controller.updateStoreProductBrand(
				'store-1',
				'bottled-water',
				'budget-bay' as BrandId
			);

			expect(result).toEqual({ status: 'sandbox-committed', changed: true });
			expect(
				harness.controller.state.sandboxGame?.stores[0]?.products.find(
					(product) => product.productId === 'bottled-water'
				)?.brandId
			).toBe('budget-bay');
			expect(harness.sfx).toHaveBeenCalledWith('sfx.stock.edit');
			expect(harness.onStateChange).toHaveBeenCalledTimes(1);
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(1);
		});

		it('autosaves sandbox demolition and rejects the same command in scenario mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const base = createNewGame('convenience', 20260512);
			const tile = base.industryCities[0]!.tiles.find(
				(tile) => getIndustrialPlacementBlockReason(base, tile.id, 'grain-farm') === null
			)!;
			const game = buildIndustrialBuilding(base, { tileId: tile.id, buildingTypeId: 'grain-farm' });
			harness.controller.loadSandboxGame(game);
			const result = await harness.controller.demolishIndustrialBuilding(
				game.industrialBuildings[0]!.id
			);
			expect(result).toEqual({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.game?.industrialBuildings).toHaveLength(0);
			expect(harness.controller.game?.cash).toBe(game.cash);
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(1);
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const scenarioGame = harness.controller.game;
			expect(await harness.controller.demolishIndustrialBuilding('missing')).toEqual({
				status: 'unavailable'
			});
			expect(harness.controller.game).toBe(scenarioGame);
		});

		it('does not expose the sandbox-only brand mutation to scenario mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const unavailable = await harness.controller.updateStoreProductBrand(
				'store-1',
				'bottled-water',
				'budget-bay' as BrandId
			);

			expect(unavailable).toEqual({ status: 'unavailable' });
		});

		it('reports unchanged when the transition returns the same game reference', async () => {
			const harness = createHarness();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			// upgradeStore returns the same reference when the store id does not exist.
			const result = await harness.controller.upgradeStore('nonexistent-store');
			expect(result).toEqual({ status: 'sandbox-committed', changed: false });
		});

		it('reports unchanged for a sandbox inventory-target edit matching the stored values', async () => {
			const harness = createHarness();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			const product = game.stores[0]!.products[0]!;

			const result = await harness.controller.updateStoreInventoryTargets(
				'store-1',
				product.productId,
				product.reorderThreshold,
				product.targetStock
			);

			expect(result).toEqual({ status: 'sandbox-committed', changed: false });
			expect(harness.controller.state.sandboxGame).toBe(game);
		});

		it('preflights retail supply selections so only a changed sandbox selection publishes and autosaves', async () => {
			const missingGame = createHarness();
			expect(
				await missingGame.controller.setRetailSupplySource('harbor-city', 'industry-city')
			).toEqual({ status: 'unavailable' });

			const harness = createHarness();
			await harness.controller.initializeSaves();
			harness.controller.loadSandboxGame(createNewGame('convenience', 3));
			harness.onStateChange.mockClear();
			harness.onAutoSave.mockClear();
			harness.sfx.mockClear();

			expect(await harness.controller.setRetailSupplySource('harbor-city', null)).toEqual({
				status: 'sandbox-committed',
				changed: true
			});
			expect(harness.controller.state.sandboxGame?.retailSupplyAssignments).toEqual([
				{ retailCityId: 'harbor-city', supplyCityId: null }
			]);
			expect(harness.onStateChange).toHaveBeenCalledTimes(1);
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(1);
			expect(harness.sfx).not.toHaveBeenCalled();

			const unchanged = harness.controller.state.sandboxGame;
			harness.onStateChange.mockClear();
			harness.onAutoSave.mockClear();
			harness.sfx.mockClear();
			expect(await harness.controller.setRetailSupplySource('harbor-city', null)).toEqual({
				status: 'unchanged'
			});
			expect(harness.controller.state.sandboxGame).toBe(unchanged);
			expect(harness.onStateChange).not.toHaveBeenCalled();
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
			expect(harness.sfx).not.toHaveBeenCalled();

			harness.onStateChange.mockClear();
			harness.onAutoSave.mockClear();
			harness.sfx.mockClear();
			expect(
				await harness.controller.setRetailSupplySource('harbor-city', 'breadbasket-basin')
			).toEqual({ status: 'rejected' });
			expect(harness.controller.state.sandboxGame).toBe(unchanged);
			expect(harness.onStateChange).not.toHaveBeenCalled();
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
			expect(harness.sfx).not.toHaveBeenCalled();
		});

		it('commits a successful event decision resolution in sandbox mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const base = createNewGame('grocery', 55);
			const decision: EventDecisionItem = {
				kind: 'event',
				id: 'event-instance-1',
				eventId: 'fixture-event',
				definitionVersion: 1,
				generatedOnDay: 1,
				expiresOnDay: 3,
				target: { kind: 'company' },
				copy: { key: 'events.fixture', params: {} },
				options: [
					{
						id: 'accept',
						effects: [{ kind: 'cash-adjust', amount: 500 }],
						modifiers: []
					}
				]
			};
			const game: GameState = { ...base, decisions: [decision] };
			harness.controller.loadSandboxGame(game);

			const result = await harness.controller.resolveDecision(decision.id, 'accept');

			expect(result).toMatchObject({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.state.sandboxGame?.decisions).toEqual([]);
			expect(harness.controller.state.sandboxGame?.cash).toBe(base.cash + 500);
		});

		it('returns a typed decision rejection with financeFailure for finance-unavailable', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const base = createNewGame('grocery', 55);
			const decision: EventDecisionItem = {
				kind: 'event',
				id: 'event-instance-1',
				eventId: 'fixture-event',
				definitionVersion: 1,
				generatedOnDay: 1,
				expiresOnDay: 3,
				target: { kind: 'company' },
				copy: { key: 'events.fixture', params: {} },
				options: [
					{
						id: 'accept',
						effects: [
							{ kind: 'score-adjust', score: 'profit', amount: -10 },
							{
								kind: 'finance-borrow',
								purpose: 'emergency',
								amount: 200_000,
								termDays: 56
							}
						],
						modifiers: []
					}
				]
			};
			const game: GameState = { ...base, decisions: [decision] };
			harness.controller.loadSandboxGame(game);

			const result = await harness.controller.resolveDecision(decision.id, 'accept');

			expect(result).toMatchObject({
				status: 'decision-rejected',
				code: 'finance-unavailable',
				financeFailure: 'insufficientCredit'
			});
			expect(harness.controller.state.sandboxGame).toBe(game);
			await flushMicrotasks();
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('commits scoped policy and delegation mutations through sandbox autosave', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			const manager = game.staff.find((member) => member.role === 'manager');
			if (!manager) throw new Error('Expected a starter manager');
			harness.controller.loadSandboxGame(game);

			expect(
				await harness.controller.setPolicyOverride(
					{ kind: 'store', storeId: 'store-1' },
					{ pricing: 'premium' }
				)
			).toEqual({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.state.sandboxGame?.policyOverrides).toContainEqual({
				scope: { kind: 'store', storeId: 'store-1' },
				values: { pricing: 'premium' }
			});
			expect(
				await harness.controller.clearPolicyOverrideField(
					{ kind: 'store', storeId: 'store-1' },
					'pricing'
				)
			).toEqual({ status: 'sandbox-committed', changed: true });
			expect(
				await harness.controller.setPolicyOverride(
					{ kind: 'store', storeId: 'store-1' },
					{ pricing: 'premium', service: 'highTouch' }
				)
			).toEqual({ status: 'sandbox-committed', changed: true });
			expect(
				await harness.controller.resetPolicyOverrideScope({ kind: 'store', storeId: 'store-1' })
			).toEqual({ status: 'sandbox-committed', changed: true });
			expect(
				await harness.controller.setManagerDelegation({
					managerId: manager.id,
					scope: { kind: 'store', storeId: 'store-1' },
					playbook: 'protect-margin',
					authority: { pricing: true, inventory: false, staffing: false, supply: false },
					enabled: true
				})
			).toEqual({ status: 'sandbox-committed', changed: true });
			expect(harness.controller.state.sandboxGame?.managerDelegations).toContainEqual({
				managerId: manager.id,
				scope: { kind: 'store', storeId: 'store-1' },
				playbook: 'protect-margin',
				authority: { pricing: true, inventory: false, staffing: false, supply: false },
				enabled: true
			});
			expect(await harness.controller.removeManagerDelegation(manager.id)).toEqual({
				status: 'sandbox-committed',
				changed: true
			});

			expect(harness.controller.state.sandboxGame?.policyOverrides).toEqual([]);
			expect(harness.controller.state.sandboxGame?.managerDelegations).toEqual([]);
			await flushMicrotasks();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(6);
		});

		it('notifies the accepted-change observer once with the prior and published sandbox game for a cued command', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			harness.onAcceptedGameChange.mockClear();
			harness.sfx.mockClear();

			expect(await harness.controller.advanceDay()).toEqual({
				status: 'sandbox-committed',
				changed: true
			});

			expect(harness.sfx).toHaveBeenCalledWith('sfx.time.advance-day');
			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			const [previous, next] = harness.onAcceptedGameChange.mock.calls[0]!;
			expect(previous).toBe(game);
			expect(next).toBe(harness.controller.state.sandboxGame);
			expect(next.day).toBe(game.day + 1);
			// The success cue plays before the observer, preserving the existing order.
			expect(harness.sfx.mock.invocationCallOrder[0]!).toBeLessThan(
				harness.onAcceptedGameChange.mock.invocationCallOrder[0]!
			);
		});

		it('notifies the accepted-change observer once for a changed sandbox command without a cue', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			harness.onAcceptedGameChange.mockClear();
			harness.sfx.mockClear();

			expect(await harness.controller.setRetailSupplySource('harbor-city', null)).toEqual({
				status: 'sandbox-committed',
				changed: true
			});

			expect(harness.sfx).not.toHaveBeenCalled();
			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			const [previous, next] = harness.onAcceptedGameChange.mock.calls[0]!;
			expect(previous).toBe(game);
			expect(next).toBe(harness.controller.state.sandboxGame);
			expect(next).not.toBe(game);
		});

		it('does not notify the accepted-change observer for unchanged or rejected sandbox commands', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 3);
			harness.controller.loadSandboxGame(game);
			harness.onAcceptedGameChange.mockClear();

			// upgradeStore returns the same reference when the store id does not exist.
			expect(await harness.controller.upgradeStore('nonexistent-store')).toEqual({
				status: 'sandbox-committed',
				changed: false
			});
			expect(await harness.controller.repayFinanceLoan('missing-loan', 100)).toMatchObject({
				status: 'domain-rejected',
				code: 'loanNotFound'
			});
			expect(harness.controller.state.sandboxGame).toBe(game);
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('notifies the accepted-change observer with a null prior game when founding without a sandbox game', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 1);

			await harness.controller.foundStore({
				archetypeId: 'convenience',
				city: game.cities[0]!,
				tileId: 'harbor-city-1-1',
				seed: 123
			});

			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			const [previous, next] = harness.onAcceptedGameChange.mock.calls[0]!;
			expect(previous).toBeNull();
			expect(next).toBe(harness.controller.state.sandboxGame);
		});

		it('foundStore allows a missing sandbox game', async () => {
			const harness = createHarness();
			// Founding may only discard in-memory state after the startup save read
			// resolved, so the founding gate requires an initialized save repository.
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 1);
			const result = await harness.controller.foundStore({
				archetypeId: 'convenience',
				city: game.cities[0]!,
				tileId: 'harbor-city-1-1',
				seed: 123
			});
			expect(result.status).toBe('sandbox-committed');
			expect(harness.controller.state.sandboxGame).not.toBeNull();
		});
	});

	describe('commitMutation sandbox progression claims', () => {
		/** Inflates the newest real report so the tier-1 peak-book-value goal passes. */
		function withTier1PeakEvidence(simulated: GameState): GameState {
			return {
				...simulated,
				reports: simulated.reports.map((report, index) =>
					index === simulated.reports.length - 1
						? { ...report, companyBookValueAfter: 80_000 }
						: report
				)
			};
		}

		/** Tier-1-ready game: two stores plus a decoded report peaking above $70k. */
		function createTier1ReadyGame(): GameState {
			const funded = {
				...withTier1PeakEvidence(simulateDay(createNewGame('convenience', 20260512))),
				cash: 60_000
			};
			return refreshWorldProgress(
				openStoreAtTile(funded, {
					tileId: findPlaceableTile(funded),
					archetypeId: 'convenience'
				})
			);
		}

		/** Same, but with a single store so the next purchase completes tier 1. */
		function createTier1PurchaseReadyGame(): GameState {
			return refreshWorldProgress({
				...withTier1PeakEvidence(simulateDay(createNewGame('convenience', 20260512))),
				cash: 60_000
			});
		}

		function findPlaceableTile(game: GameState): string {
			const city = game.cities.find((candidate) => candidate.id === game.activeCityId)!;
			const tileLookup = createCityTileLookup(city);
			const occupiedTileIds = getOccupiedStoreTileIds(city, game.stores, tileLookup);
			const tile = city.tiles.find(
				(candidate) =>
					getStoreFootprintPlacementBlockReason(tileLookup, candidate, occupiedTileIds) === null
			)!;
			return tile.id;
		}

		it('claims earned progression tiers on an accepted sandbox advanceDay', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createTier1ReadyGame();
			harness.controller.loadSandboxGame(game);

			const result = await harness.controller.advanceDay();

			expect(result).toEqual({ status: 'sandbox-committed', changed: true });
			const next = harness.controller.state.sandboxGame!;
			expect(next.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: next.day }]);
			// Exactly +1 store slot for the one new claim, on top of any world cap change.
			expect(next.storeCap).toBe(game.storeCap + 1);
			expect(
				next.decisions.some((decision) => decision.id === 'progression-tier-claimed-local-shop')
			).toBe(true);

			const [previous, published] = harness.onAcceptedGameChange.mock.calls[0]!;
			expect(previous).toBe(game);
			expect(published).toBe(next);
		});

		it('claims earned progression tiers on a mid-day store purchase', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createTier1PurchaseReadyGame();
			harness.controller.loadSandboxGame(game);

			const result = await harness.controller.openStore(findPlaceableTile(game), 'convenience');

			expect(result).toEqual({ status: 'sandbox-committed', changed: true });
			const next = harness.controller.state.sandboxGame!;
			expect(next.stores).toHaveLength(2);
			expect(next.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: next.day }]);
			expect(next.storeCap).toBe(game.storeCap + 1);
		});

		it('awards the world city cap bonus and the tier claim in one sandbox commit', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createTier1ReadyGame();
			harness.controller.loadSandboxGame(game);
			expect(game.world.revealedCityIds).toContain('campus-junction');

			const result = await harness.controller.openWorldCity('campus-junction');

			expect(result).toEqual({ status: 'sandbox-committed', changed: true });
			const next = harness.controller.state.sandboxGame!;
			expect(next.world.openedCityIds).toContain('campus-junction');
			expect(next.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: next.day }]);
			// +1 campus storeCapBonus (+ any same-commit world milestone), +1 claim
			// reward — the claim lands on top of the world's own cap transition.
			expect(next.storeCap).toBe(openWorldCityTransition(game, 'campus-junction').storeCap + 1);
		});

		it('autosaves the claimed game and keeps rewards exactly-once across save/reload', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createTier1ReadyGame();
			harness.controller.loadSandboxGame(game);
			await harness.controller.advanceDay();
			const claimed = harness.controller.state.sandboxGame!;

			await flushMicrotasks();
			expect(harness.onAutoSaveError).not.toHaveBeenCalled();
			expect(harness.onAutoSave).toHaveBeenCalledTimes(1);

			const reloaded = createHarness({ saveRepository: harness.saveRepository });
			await reloaded.controller.initializeSaves();
			expect(await reloaded.controller.resumeAutoSave()).toBe('loaded');
			const resumed = reloaded.controller.state.sandboxGame!;
			expect(resumed.progression.claims).toEqual(claimed.progression.claims);
			expect(resumed.storeCap).toBe(claimed.storeCap);

			// The reloaded game is a claim fixed point: the next command awards nothing new.
			await reloaded.controller.advanceDay();
			const later = reloaded.controller.state.sandboxGame!;
			expect(later.progression.claims).toEqual(claimed.progression.claims);
			expect(later.storeCap).toBe(claimed.storeCap);
			await flushMicrotasks();
			expect(reloaded.onAutoSaveError).not.toHaveBeenCalled();
		});

		it('does not award claims when founding a fresh sandbox game', async () => {
			const harness = createHarness();
			await harness.controller.initializeSaves();
			const game = createNewGame('convenience', 1);

			await harness.controller.foundStore({
				archetypeId: 'convenience',
				city: game.cities[0]!,
				tileId: 'harbor-city-1-1',
				seed: 123
			});

			const founded = harness.controller.state.sandboxGame!;
			expect(founded.progression.claims).toEqual([]);
			expect(founded.storeCap).toBe(STARTER_STORE_CAP);
		});

		it('never claims progression tiers on scenario commits', async () => {
			const base = firstProfitDefinition();
			const definition: ScenarioDefinition = {
				...base,
				requiredObjectives: [
					{
						id: 'unreachable',
						labelKey: 'scenarioDefinitions.firstProfit.objectives.cumulativeNetIncome',
						query: { metric: 'cash' } as const,
						comparator: 'gte' as const,
						target: 1_000_000_000,
						window: { kind: 'current' } as const
					}
				],
				failures: []
			};
			const started = startScenarioTransition(definition, definition.officialSeed);
			if (!started.ok) throw new Error('scenario setup failed');
			// A scenario game that satisfies tier-1 goals must still not claim.
			const funded = {
				...withTier1PeakEvidence(simulateDay(started.value.game)),
				cash: 60_000
			};
			const scenarioGame = refreshWorldProgress(
				openStoreAtTile(funded, {
					tileId: findPlaceableTile(funded),
					archetypeId: 'convenience'
				})
			);
			const run: ScenarioRun = {
				...started.value,
				game: scenarioGame,
				evaluation: evaluateScenario(definition, scenarioGame, false)
			};
			const repository = createScenarioMemoryRepository(undefined, () => definition);
			const harness = createHarness({
				scenarioRepository: repository,
				resolveDefinition: () => definition
			});
			await repository.saveActiveRun(run);
			await harness.controller.initializeScenarios();

			const result = await harness.controller.advanceDay();

			expect(result).toEqual({ status: 'committed' });
			const after = harness.controller.state.activeScenarioRun!;
			expect(after.status).toBe('active');
			expect(after.game.progression.claims).toEqual([]);
			expect(after.game.storeCap).toBe(scenarioGame.storeCap);
		});
	});

	describe('commitMutation scenario paths', () => {
		it('uses live command availability without publishing, saving, or playing denial feedback', async () => {
			let definition: ScenarioDefinition | undefined = firstProfitDefinition();
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');
			const autoSaveSpy = vi.spyOn(harness.saveRepository, 'saveAuto');
			harness.onStateChange.mockClear();
			harness.sfx.mockClear();

			// Resolve at invocation time, not from the definition used to start the run.
			definition = { ...definition!, allowedCommands: [] };
			expect(await harness.controller.advanceDay()).toEqual({ status: 'unavailable' });
			expect(await harness.controller.selectWorldCity('industry-city')).toEqual({
				status: 'unavailable'
			});
			definition = undefined;
			expect(await harness.controller.updatePolicy({ pricing: 'premium' })).toEqual({
				status: 'unavailable'
			});
			expect(harness.controller.state.activeScenarioRun).toBe(run);
			expect(harness.onStateChange).not.toHaveBeenCalled();
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
			expect(harness.sfx).not.toHaveBeenCalled();
			expect(saveSpy).not.toHaveBeenCalled();
			expect(autoSaveSpy).not.toHaveBeenCalled();
		});

		it('returns busy for commands and lifecycle operations while a scenario command is pending', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			const gate = deferred<void>();
			const original = harness.scenarioRepository.saveActiveRun.bind(harness.scenarioRepository);
			const saveSpy = vi
				.spyOn(harness.scenarioRepository, 'saveActiveRun')
				.mockImplementation(async (...args) => {
					await gate.promise;
					return original(...args);
				});
			const first = harness.controller.advanceDay();
			expect(harness.controller.state.scenarioCommandPending).toBe(true);
			harness.onStateChange.mockClear();
			harness.sfx.mockClear();
			try {
				expect(await harness.controller.advanceDay()).toEqual({ status: 'busy' });
				expect(await harness.controller.selectWorldCity('industry-city')).toEqual({
					status: 'busy'
				});
				expect(await harness.controller.pauseRecurringRoute('route-1')).toEqual({
					status: 'busy'
				});
				expect(await harness.controller.startScenarioRun(firstProfitDefinition(), 42)).toEqual({
					status: 'busy'
				});
				expect(await harness.controller.resumeScenarioRun('first-profit')).toEqual({
					status: 'busy'
				});
				expect(await harness.controller.restartScenarioRun(FIRST_PROFIT_REF)).toEqual({
					status: 'busy'
				});
				expect(
					await harness.controller.importScenarioRun(firstProfitDefinition(), 42, false)
				).toEqual({ status: 'busy' });
				expect(await harness.controller.abandonScenarioRun()).toEqual({ status: 'busy' });
				expect(harness.controller.state.activeScenarioRun).toBe(run);
				expect(harness.onStateChange).not.toHaveBeenCalled();
				expect(harness.sfx).not.toHaveBeenCalled();
				expect(saveSpy).toHaveBeenCalledTimes(1);
			} finally {
				gate.resolve();
			}
			expect(await first).toEqual({ status: 'committed' });
			expect(harness.controller.game?.day).toBe(run.game.day + 1);
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});

		it('commits capability-gated rail demolition while industrial demolition stays sandbox-only', async () => {
			const definition: ScenarioDefinition = {
				...firstProfitDefinition(),
				allowedCommands: ['demolishRail'],
				content: {
					...firstProfitDefinition().content,
					buildingTypeIds: ['water-bottler', 'warehouse']
				}
			};
			// Reuse runtime.spec.ts builtRailFixture's seed, buildings, and direct rail path.
			let game = { ...createNewGame('convenience', 280_001), cash: 1_000_000 };
			game = buildIndustrialBuilding(game, {
				tileId: 'industry-city-26-6',
				buildingTypeId: 'water-bottler'
			});
			game = buildIndustrialBuilding(game, {
				tileId: 'industry-city-30-6',
				buildingTypeId: 'warehouse'
			});
			const [origin, destination] = game.industrialBuildings;
			game = buildRail(game, {
				originBuildingId: origin.id,
				waypoints: [],
				destinationBuildingId: destination.id
			});
			const city = game.industryCities.find((city) => city.id === game.activeIndustryCityId)!;
			const segment = deriveRailSegments(buildRailNetwork(city), game.industrialBuildings)[0]!;
			const started = startScenarioTransition(definition, definition.officialSeed);
			if (!started.ok) throw new Error('Rail demolition scenario failed to start');
			const run = { ...started.value, game, evaluation: evaluateScenario(definition, game, false) };
			const repository = createScenarioMemoryRepository(undefined, () => definition);
			await repository.saveActiveRun(run);
			const harness = createHarness({
				scenarioRepository: repository,
				resolveDefinition: () => definition
			});
			await harness.controller.initializeSaves();
			await harness.controller.initializeScenarios();
			const before = harness.controller.state;
			const saveSpy = vi.spyOn(repository, 'saveActiveRun');
			expect(await harness.controller.demolishIndustrialBuilding(origin.id)).toEqual({
				status: 'unavailable'
			});
			expect(harness.controller.state).toBe(before);
			expect(saveSpy).not.toHaveBeenCalled();
			expect(await harness.controller.demolishRail(city.id, segment.id)).toEqual({
				status: 'committed'
			});
			const nextCity = harness.controller.game!.industryCities.find(
				(candidate) => candidate.id === city.id
			)!;
			expect(
				deriveRailSegments(buildRailNetwork(nextCity), harness.controller.game!.industrialBuildings)
			).toHaveLength(0);
			expect(harness.controller.game!.industrialBuildings).toHaveLength(2);
			expect(saveSpy).toHaveBeenCalledTimes(1);
			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			expect(harness.onAutoSave).not.toHaveBeenCalled();
		});
		it('keeps scoped policy and delegation writes unavailable in scenario mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			const manager = run.game.staff.find((member) => member.role === 'manager');
			if (!manager) throw new Error('Expected a scenario manager');
			const before = harness.controller.state.activeScenarioRun;
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');
			const scope = { kind: 'store' as const, storeId: 'store-1' };

			expect(await harness.controller.setPolicyOverride(scope, { pricing: 'premium' })).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.clearPolicyOverrideField(scope, 'pricing')).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.resetPolicyOverrideScope(scope)).toEqual({
				status: 'unavailable'
			});
			expect(
				await harness.controller.setManagerDelegation({
					managerId: manager.id,
					scope,
					playbook: 'protect-margin',
					authority: { pricing: true, inventory: false, staffing: false, supply: false },
					enabled: true
				})
			).toEqual({ status: 'unavailable' });
			expect(await harness.controller.removeManagerDelegation(manager.id)).toEqual({
				status: 'unavailable'
			});
			expect(harness.controller.state.activeScenarioRun).toBe(before);
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('keeps sandbox-only logistics writes unavailable in scenario mode without a ScenarioCommand', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');

			expect(await harness.controller.dispatchManualTransfer(validManualTransferInput())).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.createRecurringRoute(validRecurringRouteInput())).toEqual({
				status: 'unavailable'
			});
			const update: RecurringRouteUpdateInput = {
				originCityId: 'industry-city',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water',
				capacity: 30,
				frequencyDays: 3,
				leadTimeDays: 2,
				transportCostPerUnit: 2
			};
			expect(await harness.controller.updateRecurringRoute('route-1', update)).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.reprioritizeRecurringRoute('route-1', 0)).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.removeRecurringRoute('route-1')).toEqual({
				status: 'unavailable'
			});
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('makes scenario route commands unavailable when not allowed, without saving', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');

			const full = validRecurringRouteInput();
			const scenarioCreate = {
				originCityId: full.originCityId,
				destinationCityId: full.destinationCityId,
				materialId: full.materialId,
				capacity: full.capacity,
				frequencyDays: full.frequencyDays,
				priority: full.priority
			};
			expect(await harness.controller.createRecurringRoute(scenarioCreate)).toEqual({
				status: 'unavailable'
			});
			const scenarioUpdate = { ...scenarioCreate };
			expect(await harness.controller.updateRecurringRoute('route-1', scenarioUpdate)).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.pauseRecurringRoute('route-1')).toEqual({
				status: 'unavailable'
			});
			expect(await harness.controller.resumeRecurringRoute('route-1')).toEqual({
				status: 'unavailable'
			});
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('commits scenario route commands with canonical quotes through the persistence gate', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const definition = currentScenarioDefinition('two-city-supply-run');
			if (!definition) throw new Error('two-city-supply-run definition missing from catalog');
			await startScenario(harness.controller, definition);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');

			const create = await harness.controller.createRecurringRoute({
				originCityId: 'industry-city',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water',
				capacity: 120,
				frequencyDays: 1,
				priority: 0
			});
			expect(create).toEqual({ status: 'committed' });
			const run = harness.controller.state.activeScenarioRun;
			if (!run) throw new Error('scenario run not active after route create');
			const route = run.game.logistics.recurringRoutes[0];
			// The command supplies no freight rates; the route carries the
			// canonical city-pair quote the runtime injected.
			expect(route).toMatchObject({
				originCityId: 'industry-city',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water',
				capacity: 120,
				leadTimeDays: 2,
				transportCostPerUnit: 2,
				state: 'active'
			});

			const update = await harness.controller.updateRecurringRoute(route.id, {
				originCityId: 'industry-city',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water',
				capacity: 60,
				frequencyDays: 2
			});
			expect(update).toEqual({ status: 'committed' });
			expect(saveSpy).toHaveBeenCalled();
			const updatedRun = harness.controller.state.activeScenarioRun;
			expect(updatedRun?.game.logistics.recurringRoutes[0]).toMatchObject({
				capacity: 60,
				frequencyDays: 2,
				leadTimeDays: 2,
				transportCostPerUnit: 2
			});

			expect(await harness.controller.pauseRecurringRoute(route.id)).toEqual({
				status: 'committed'
			});
			expect(await harness.controller.resumeRecurringRoute(route.id)).toEqual({
				status: 'committed'
			});
		});

		it('maps a scenario route quote rejection to a typed logistics rejection without persisting', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const definition = currentScenarioDefinition('two-city-supply-run');
			if (!definition) throw new Error('two-city-supply-run definition missing from catalog');
			await startScenario(harness.controller, definition);
			const before = harness.controller.state.activeScenarioRun;
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');

			// Allowlisted endpoints pass the capability gate; the runtime quote
			// rejects the same-city pair.
			expect(
				await harness.controller.createRecurringRoute({
					originCityId: 'industry-city',
					destinationCityId: 'industry-city',
					materialId: 'water',
					capacity: 120,
					frequencyDays: 1,
					priority: 0
				})
			).toEqual({ status: 'logistics-rejected', reason: 'same-city' });
			expect(harness.controller.state.activeScenarioRun).toBe(before);
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('maps a scenario finance domain rejection without persisting or advancing the run', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['repayLoan'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const before = harness.controller.state.activeScenarioRun!;
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');
			const result = await harness.controller.repayFinanceLoan('missing-loan', 100);

			expect(result).toEqual({
				status: 'domain-rejected',
				code: 'loanNotFound',
				context: { loanId: 'missing-loan' }
			});
			expect(harness.controller.state.activeScenarioRun).toBe(before);
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('rejects a malformed scenario loan id without persistence retry', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['payOffLoan'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');

			expect(await harness.controller.payOffFinanceLoan(null as unknown as string)).toEqual({
				status: 'rejected'
			});
			expect(harness.controller.state.scenarioOperationError?.code).toBe('invalid-command');
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('carries the failing transition decision context on a rejected scenario command', async () => {
			const base = firstProfitDefinition();
			const definition = {
				...base,
				allowedCommands: ['openStore'] as const,
				content: {
					...base.content,
					// Whitelist the founding store's own tile: the command passes
					// the capability gate, then openStoreAtTile appends a
					// location-unavailable system decision and the postcondition
					// check rejects it as invalid-command.
					retailPlacements: [
						{
							cityId: 'harbor-city' as const,
							tileId: 'harbor-city-29-35',
							archetypeId: 'convenience' as const
						}
					]
				}
			};
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const result = await harness.controller.openStore('harbor-city-29-35', 'convenience');

			expect(result).toEqual({ status: 'rejected' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe('invalid-command');
			// The blocked opening's system-decision context must survive the
			// executeScenarioCommand → scenarioOperationError conversion so the
			// banner can render the actual refusal reason, not just the code.
			expect(harness.controller.state.scenarioOperationError?.decisionContext?.code).toBe(
				'locationGeneric'
			);
		});

		it('does not duplicate a pending scenario borrowing command', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['borrow'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const saveOriginal = harness.scenarioRepository.saveActiveRun.bind(
				harness.scenarioRepository
			);
			let releaseSave: (() => void) | undefined;
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockImplementation(async (...args) => {
				await new Promise<void>((resolve) => {
					releaseSave = resolve;
				});
				return saveOriginal(...args);
			});

			const first = harness.controller.borrowWorkingCapital(1_000, 56);
			await Promise.resolve();
			await Promise.resolve();
			expect(await harness.controller.borrowWorkingCapital(1_000, 56)).toEqual({
				status: 'busy'
			});
			releaseSave?.();
			expect(await first).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun?.game.finance.loans).toHaveLength(2);
		});

		it('retries the exact borrowing payload after a persistence failure', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['borrow'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');
			saveSpy.mockRejectedValueOnce(new Error('transient write failure'));

			expect(await harness.controller.borrowWorkingCapital(1_000, 56)).toEqual({
				status: 'failed'
			});
			const retry = harness.controller.state.retryScenarioOperation;
			expect(retry).not.toBeNull();
			await retry?.();

			const loan = harness.controller.state.activeScenarioRun?.game.finance.loans.at(-1);
			expect(loan).toMatchObject({
				purpose: 'workingCapital',
				originalPrincipal: 1_000,
				termDays: 56
			});
			expect(saveSpy).toHaveBeenCalledTimes(2);
		});
		it('notifies the accepted-change observer once with the attempted and persisted scenario games for a cued command', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const before = harness.controller.state.activeScenarioRun!;
			harness.onAcceptedGameChange.mockClear();
			harness.sfx.mockClear();

			expect(await harness.controller.advanceDay()).toEqual({ status: 'committed' });

			expect(harness.sfx).toHaveBeenCalledWith('sfx.time.advance-day');
			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			const [previous, next] = harness.onAcceptedGameChange.mock.calls[0]!;
			expect(previous).toBe(before.game);
			expect(next).toEqual(harness.controller.state.activeScenarioRun?.game);
			expect(next.day).toBe(before.game.day + 1);
			expect(harness.sfx.mock.invocationCallOrder[0]!).toBeLessThan(
				harness.onAcceptedGameChange.mock.invocationCallOrder[0]!
			);
		});

		it('notifies the accepted-change observer once for a persisted scenario command without a cue', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['setRetailSupplySource'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller, definition);
			harness.onAcceptedGameChange.mockClear();
			harness.sfx.mockClear();

			expect(await harness.controller.setRetailSupplySource('harbor-city', null)).toEqual({
				status: 'committed'
			});

			expect(harness.sfx).not.toHaveBeenCalled();
			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			const [previous, next] = harness.onAcceptedGameChange.mock.calls[0]!;
			expect(previous).toBe(run.game);
			expect(next).toEqual(harness.controller.state.activeScenarioRun?.game);
			expect(next.retailSupplyAssignments).toEqual([
				{ retailCityId: 'harbor-city', supplyCityId: null }
			]);
		});

		it('does not notify the accepted-change observer for unchanged or rejected scenario commands', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			harness.onAcceptedGameChange.mockClear();

			expect(await harness.controller.updatePolicy(run.game.policy)).toEqual({
				status: 'unchanged'
			});
			// openStore is not in STANDARD_RETAIL_COMMANDS.
			expect(await harness.controller.openStore('harbor-city-2-2', 'convenience')).toEqual({
				status: 'unavailable'
			});
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('does not notify the accepted-change observer when the scenario persistence write fails', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			harness.onAcceptedGameChange.mockClear();
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockRejectedValueOnce(
				new Error('write failed')
			);

			expect(await harness.controller.advanceDay()).toEqual({ status: 'failed' });
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('does not notify the accepted-change observer when a save conflict refuses the scenario command', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const definition = firstProfitDefinition();
			const started = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!started.ok) throw new Error('replacement start failed');
			const conflictOutcome: ScenarioSaveOutcome = {
				status: 'conflict',
				activeRun: started.value,
				revision: 0
			};
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockResolvedValue(conflictOutcome);
			harness.onAcceptedGameChange.mockClear();

			expect(await harness.controller.advanceDay()).toEqual({ status: 'confirmation-required' });
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('commits an allowed scenario command and persists the run', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const before = harness.controller.state.activeScenarioRun!;
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.activeScenarioRun?.game.day).toBe(before.game.day + 1);
			expect(harness.sfx).toHaveBeenCalledWith('sfx.time.advance-day');
		});

		it('returns unavailable when the command is not allowed by the definition', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			// openStore is not in STANDARD_RETAIL_COMMANDS.
			const result = await harness.controller.openStore('harbor-city-2-2', 'convenience');
			expect(result).toEqual({ status: 'unavailable' });
			expect(harness.controller.state.scenarioOperationError).toBeNull();
		});

		it('returns a typed rejection when a decision target is missing', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const before = harness.controller.state.activeScenarioRun;
			const sfxCalls = harness.sfx.mock.calls.length;
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');
			const result = await harness.controller.resolveDecision('no-such-decision', 'no-such-option');
			expect(result).toEqual({
				status: 'decision-rejected',
				code: 'decision-not-found',
				context: { decisionId: 'no-such-decision' }
			});
			expect(harness.controller.state.activeScenarioRun).toBe(before);
			expect(harness.sfx).toHaveBeenCalledTimes(sfxCalls);
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('returns a typed decision rejection with financeFailure for a scenario finance-borrow failure', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['resolveDecision'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const run = harness.controller.state.activeScenarioRun!;
			const decision: EventDecisionItem = {
				kind: 'event',
				id: 'event-instance-1',
				eventId: 'fixture-event',
				definitionVersion: 1,
				generatedOnDay: run.game.day,
				expiresOnDay: run.game.day + 2,
				target: { kind: 'company' },
				copy: { key: 'events.fixture', params: {} },
				options: [
					{
						id: 'accept',
						effects: [
							{
								kind: 'finance-borrow',
								purpose: 'emergency',
								amount: 200_000,
								termDays: 56
							}
						],
						modifiers: []
					}
				]
			};
			(run.game as GameState).decisions = [decision];
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');
			const result = await harness.controller.resolveDecision(decision.id, 'accept');
			expect(result).toMatchObject({
				status: 'decision-rejected',
				code: 'finance-unavailable',
				financeFailure: 'insufficientCredit'
			});
			expect(saveSpy).not.toHaveBeenCalled();
		});

		it('returns unavailable when the definition can no longer be resolved', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);

			const controller2 = new GameRouteController({
				createSaveRepository: async () => createSaveRepository(),
				createScenarioRepository: async () => scenarioRepository,
				resolveScenarioDefinition: () => undefined,
				playSfx: vi.fn()
			});
			await controller2.initializeScenarios();
			const result = await controller2.advanceDay();
			expect(result).toEqual({ status: 'unavailable' });
			expect(controller2.state.scenarioOperationError).toBeNull();
		});

		it('returns failed and arms a retry when persistence throws', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockRejectedValue(
				new Error('write failed')
			);
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'failed' });
			expect(harness.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
			expect(harness.controller.state.retryScenarioOperation).not.toBeNull();
		});

		it('surfaces the stored run and returns confirmation-required on a save conflict', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			// Build a replacement run directly via the runtime (not the controller,
			// which would conflict with the already-persisted run).
			const definition = firstProfitDefinition();
			const started = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!started.ok) throw new Error('replacement start failed');
			const replacement = started.value;
			const conflictOutcome: ScenarioSaveOutcome = {
				status: 'conflict',
				activeRun: replacement,
				revision: 0
			};
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockResolvedValue(conflictOutcome);
			const result = await harness.controller.advanceDay();
			// The conflict is not a persistence-write failure — the write was
			// refused by compare-and-swap. Surface the stored replacement and
			// return confirmation-required so the UI can offer Resume. No retry
			// is armed (it would be dead: the conflict already replaced
			// activeScenarioRun, so the retry's isValid guard is false).
			expect(result).toEqual({ status: 'confirmation-required' });
			expect(harness.controller.state.activeScenarioRun?.runId).toBe(replacement.runId);
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();
		});

		it('suppresses the success sound effect when a save conflict refuses the command (P3)', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			const definition = firstProfitDefinition();
			const started = await import('$lib/scenarios/runtime').then((m) =>
				m.startScenario(definition, definition.officialSeed + 5)
			);
			if (!started.ok) throw new Error('replacement start failed');
			const replacement = started.value;
			const conflictOutcome: ScenarioSaveOutcome = {
				status: 'conflict',
				activeRun: replacement,
				revision: 0
			};
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockResolvedValue(conflictOutcome);
			harness.sfx.mockClear();
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'confirmation-required' });
			// The command was refused by compare-and-swap, so the success
			// sound effect must NOT play — playing it would mislead the user
			// into thinking the advance-day command landed.
			expect(harness.sfx).not.toHaveBeenCalled();
		});

		it('returns unchanged when the command produces an identical game', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller);
			// updatePolicy with the same values is a no-op (deeplyEqual detects it).
			const result = await harness.controller.updatePolicy(run.game.policy);
			expect(result).toEqual({ status: 'unchanged' });
		});

		it('commits a changed allowed retail supply selection and does not persist an unchanged selection', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['setRetailSupplySource'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller, definition);
			const saveSpy = vi.spyOn(harness.scenarioRepository, 'saveActiveRun');

			expect(
				await harness.controller.setRetailSupplySource('harbor-city', 'industry-city')
			).toEqual({ status: 'unchanged' });
			expect(harness.controller.state.activeScenarioRun).toBe(run);
			expect(saveSpy).not.toHaveBeenCalled();
			expect(harness.controller.state.retryScenarioOperation).toBeNull();

			expect(await harness.controller.setRetailSupplySource('harbor-city', null)).toEqual({
				status: 'committed'
			});
			expect(saveSpy).toHaveBeenCalledTimes(1);
			expect(harness.controller.state.activeScenarioRun?.game.retailSupplyAssignments).toEqual([
				{ retailCityId: 'harbor-city', supplyCityId: null }
			]);
		});

		it('rejects invalid, forbidden-content, and disallowed retail supply commands without persistence retries', async () => {
			const allowedBase = firstProfitDefinition();
			const invalidDefinition = {
				...allowedBase,
				content: {
					...allowedBase.content,
					cityIds: [...allowedBase.content.cityIds, 'breadbasket-basin' as const]
				},
				allowedCommands: ['setRetailSupplySource'] as const
			};
			const invalidHarness = createHarness({ resolveDefinition: () => invalidDefinition });
			await invalidHarness.controller.initializeScenarios();
			const invalidRun = await startScenario(invalidHarness.controller, invalidDefinition);
			const invalidSave = vi.spyOn(invalidHarness.scenarioRepository, 'saveActiveRun');

			expect(
				await invalidHarness.controller.setRetailSupplySource('harbor-city', 'breadbasket-basin')
			).toEqual({ status: 'retail-supply-rejected', reason: 'invalid-supply-city' });
			expect(invalidHarness.controller.state.activeScenarioRun).toBe(invalidRun);
			expect(invalidHarness.controller.state.retryScenarioOperation).toBeNull();
			expect(invalidSave).not.toHaveBeenCalled();

			const forbiddenDefinition = {
				...allowedBase,
				allowedCommands: ['setRetailSupplySource'] as const
			};
			const forbiddenHarness = createHarness({ resolveDefinition: () => forbiddenDefinition });
			await forbiddenHarness.controller.initializeScenarios();
			await startScenario(forbiddenHarness.controller, forbiddenDefinition);
			const forbiddenSave = vi.spyOn(forbiddenHarness.scenarioRepository, 'saveActiveRun');

			expect(
				await forbiddenHarness.controller.setRetailSupplySource('harbor-city', 'breadbasket-basin')
			).toEqual({ status: 'rejected' });
			expect(forbiddenHarness.controller.state.scenarioOperationError?.code).toBe(
				'forbidden-content'
			);
			expect(forbiddenHarness.controller.state.retryScenarioOperation).toBeNull();
			expect(forbiddenSave).not.toHaveBeenCalled();

			const disallowedHarness = createHarness();
			await disallowedHarness.controller.initializeScenarios();
			await startScenario(disallowedHarness.controller);
			const disallowedSave = vi.spyOn(disallowedHarness.scenarioRepository, 'saveActiveRun');

			expect(await disallowedHarness.controller.setRetailSupplySource('harbor-city', null)).toEqual(
				{ status: 'unavailable' }
			);
			expect(disallowedHarness.controller.state.scenarioOperationError).toBeNull();
			expect(disallowedHarness.controller.state.retryScenarioOperation).toBeNull();
			expect(disallowedSave).not.toHaveBeenCalled();
		});

		it('returns busy while an allowed retail supply selection is awaiting its scenario write', async () => {
			const base = firstProfitDefinition();
			const definition = { ...base, allowedCommands: ['setRetailSupplySource'] as const };
			const harness = createHarness({ resolveDefinition: () => definition });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, definition);
			const saveOriginal = harness.scenarioRepository.saveActiveRun.bind(
				harness.scenarioRepository
			);
			let releaseSave: (() => void) | undefined;
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockImplementation(async (...args) => {
				await new Promise<void>((resolve) => {
					releaseSave = resolve;
				});
				return saveOriginal(...args);
			});

			const first = harness.controller.setRetailSupplySource('harbor-city', null);
			await Promise.resolve();
			await Promise.resolve();
			expect(harness.controller.state.scenarioCommandPending).toBe(true);
			expect(await harness.controller.setRetailSupplySource('harbor-city', null)).toEqual({
				status: 'busy'
			});
			releaseSave?.();
			expect(await first).toEqual({ status: 'committed' });
		});
	});

	it('re-reads an atomic run/revision pair when the tracked revision is null and binds the write to the fresh revision', async () => {
		const scenarioRepository = createScenarioMemoryRepository();
		const harness = createHarness({ scenarioRepository });
		await harness.controller.initializeScenarios();
		await startScenario(harness.controller);
		const run = harness.controller.state.activeScenarioRun!;

		// Stage the run with a null revision by failing the init re-read
		// on a second controller sharing the same repository. The summary
		// still lists the run, so the controller stages it with a null
		// revision (the documented init-failure fallback).
		const harness2 = createHarness({ scenarioRepository });
		const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
		loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
		await harness2.controller.initializeScenarios();
		expect(harness2.controller.state.activeScenarioRun?.runId).toBe(run.runId);
		expect(harness2.controller.state.activeScenarioRevision).toBeNull();

		// Issue a command. The persist step must re-read (because the
		// tracked revision is null) and bind the write to the fresh
		// revision instead of writing without CAS.
		const saveSpy = vi.spyOn(harness2.scenarioRepository, 'saveActiveRun');
		const result = await harness2.controller.advanceDay();
		expect(result).toEqual({ status: 'committed' });
		expect(saveSpy).toHaveBeenCalledWith(
			expect.anything(),
			expect.objectContaining({ expectedRevision: 1 })
		);
		expect(harness2.controller.state.activeScenarioRevision).toBe(2);
	});

	it('surfaces a conflict when the re-read returns the same runId but a different game state and the tracked revision is null', async () => {
		const scenarioRepository = createScenarioMemoryRepository();
		const harness1 = createHarness({ scenarioRepository });
		await harness1.controller.initializeScenarios();
		await startScenario(harness1.controller);
		const run = harness1.controller.state.activeScenarioRun!;

		// Stage the run with a null revision on a second controller sharing
		// the same repository. The summary still lists the run, so the
		// controller stages it with a null revision (the documented
		// init-failure fallback).
		const harness2 = createHarness({ scenarioRepository });
		const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
		loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
		await harness2.controller.initializeScenarios();
		expect(harness2.controller.state.activeScenarioRun?.runId).toBe(run.runId);
		expect(harness2.controller.state.activeScenarioRevision).toBeNull();

		// Another tab advances the same run (same runId, bumped revision,
		// different game state) between harness2's prepare and persist.
		// harness2's in-memory run is now stale (day-1) while the stored
		// run is day-2.
		await harness1.controller.advanceDay();
		expect(harness1.controller.state.activeScenarioRun?.game.day).toBe(run.game.day + 1);

		// harness2 issues a command computed from its stale in-memory run.
		// The persist step re-reads (because the tracked revision is null)
		// and must detect that the re-read run differs from the in-memory
		// run it prepared against — surfacing a conflict instead of writing
		// the stale-state-derived result over the other tab's progress.
		const saveSpy = vi.spyOn(harness2.scenarioRepository, 'saveActiveRun');
		const result = await harness2.controller.advanceDay();
		expect(result).toEqual({ status: 'confirmation-required' });
		expect(harness2.controller.state.activeScenarioRun?.runId).toBe(run.runId);
		expect(harness2.controller.state.activeScenarioRun?.game.day).toBe(run.game.day + 1);
		expect(harness2.controller.state.scenarioOperationError).toBeNull();
		expect(harness2.controller.state.retryScenarioOperation).toBeNull();
		expect(saveSpy).not.toHaveBeenCalled();
	});

	it('surfaces a conflict when the re-read returns no record and the tracked revision is null', async () => {
		const scenarioRepository = createScenarioMemoryRepository();
		const harness = createHarness({ scenarioRepository });
		await harness.controller.initializeScenarios();
		await startScenario(harness.controller);

		// Stage the run with a null revision on a second controller.
		const harness2 = createHarness({ scenarioRepository });
		const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
		loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
		await harness2.controller.initializeScenarios();
		expect(harness2.controller.state.activeScenarioRevision).toBeNull();

		// Another tab removes the run between init and the next command.
		// The persist step's re-read returns null — surface a conflict
		// instead of writing without CAS (which would resurrect the run).
		loadSpy.mockResolvedValueOnce(null);
		const result = await harness2.controller.advanceDay();
		expect(result).toEqual({ status: 'confirmation-required' });
		expect(harness2.controller.state.activeScenarioRun).toBeNull();
		expect(harness2.controller.state.scenarioOperationError).toBeNull();
		expect(harness2.controller.state.retryScenarioOperation).toBeNull();
	});

	it('surfaces a conflict when the re-read returns a different runId and the tracked revision is null', async () => {
		const scenarioRepository = createScenarioMemoryRepository();
		const harness = createHarness({ scenarioRepository });
		await harness.controller.initializeScenarios();
		await startScenario(harness.controller);

		// Stage the run with a null revision on a second controller.
		const harness2 = createHarness({ scenarioRepository });
		const loadSpy = vi.spyOn(harness2.scenarioRepository, 'loadActiveRunWithRevision');
		loadSpy.mockRejectedValueOnce(new Error('transient read failure'));
		await harness2.controller.initializeScenarios();
		expect(harness2.controller.state.activeScenarioRevision).toBeNull();

		// Another tab replaces the run between init and the next command.
		// The persist step's re-read returns a different runId — surface
		// the replacement as a conflict instead of writing without CAS.
		const definition = firstProfitDefinition();
		const replacementStarted = await import('$lib/scenarios/runtime').then((m) =>
			m.startScenario(definition, definition.officialSeed + 5)
		);
		if (!replacementStarted.ok) throw new Error('replacement start failed');
		const replacement = replacementStarted.value;
		loadSpy.mockResolvedValueOnce({ run: replacement, revision: 1 });
		const result = await harness2.controller.advanceDay();
		expect(result).toEqual({ status: 'confirmation-required' });
		expect(harness2.controller.state.activeScenarioRun?.runId).toBe(replacement.runId);
		expect(harness2.controller.state.scenarioOperationError).toBeNull();
		expect(harness2.controller.state.retryScenarioOperation).toBeNull();
	});

	describe('terminal scenario commands', () => {
		// The completing/failing definitions modify first-profit's objectives/failures.
		// The repository's resolver must return these modified definitions so the run
		// encodes/decodes consistently.
		function completingResolver(ref: ScenarioDefinitionRef): ScenarioDefinition | undefined {
			if (ref.scenarioId === 'first-profit' && ref.version === 1) return completingDefinition();
			return resolveScenarioDefinition(ref);
		}

		function failingResolver(ref: ScenarioDefinitionRef): ScenarioDefinition | undefined {
			if (ref.scenarioId === 'first-profit' && ref.version === 1) return failingDefinition();
			return resolveScenarioDefinition(ref);
		}

		it('notifies the accepted-change observer with the pre-terminal and terminal games after the active run clears', async () => {
			const harness = createHarness({ resolveDefinition: completingResolver });
			await harness.controller.initializeScenarios();
			const before = await startScenario(harness.controller, completingDefinition());
			harness.onAcceptedGameChange.mockClear();

			expect(await harness.controller.advanceDay()).toEqual({ status: 'committed' });

			// The terminal publish clears the active run, so the observer must not read controller.game.
			expect(harness.controller.game).toBeNull();
			expect(harness.onAcceptedGameChange).toHaveBeenCalledTimes(1);
			const [previous, next] = harness.onAcceptedGameChange.mock.calls[0]!;
			const terminalRun = harness.onScenarioTerminalRun.mock.calls[0]![0] as ScenarioRun;
			expect(previous).toBe(before.game);
			expect(next).toBe(terminalRun.game);
		});

		it('does not notify the accepted-change observer when the terminal commit loses the compare-and-swap', async () => {
			const harness = createHarness({ resolveDefinition: completingResolver });
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller, completingDefinition());
			const commitSpy = vi
				.spyOn(harness.scenarioRepository, 'commitTerminalRun')
				.mockResolvedValue({ status: 'conflict', activeRun: run, revision: 0 });
			harness.onAcceptedGameChange.mockClear();

			expect(await harness.controller.advanceDay()).toEqual({ status: 'confirmation-required' });
			expect(commitSpy).toHaveBeenCalledTimes(1);
			expect(harness.onScenarioTerminalRun).not.toHaveBeenCalled();
			expect(harness.onAcceptedGameChange).not.toHaveBeenCalled();
		});

		it('publishes a completed result, notifies the terminal-run callback, and refreshes the summary', async () => {
			const harness = createHarness({ resolveDefinition: completingResolver });
			await harness.controller.initializeScenarios();
			const run = await startScenario(harness.controller, completingDefinition());
			// The completing definition satisfies its sole objective at start, so the
			// next advanceDay completes the scenario.
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.lastScenarioResult).not.toBeNull();
			expect(harness.controller.state.lastScenarioResult?.outcome).toBe('completed');
			expect(harness.onScenarioTerminalRun).toHaveBeenCalledWith(
				expect.objectContaining({ runId: run.runId })
			);
		});

		it('publishes a failed result when a failure condition triggers', async () => {
			const harness = createHarness({ resolveDefinition: failingResolver });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, failingDefinition());
			const result = await harness.controller.advanceDay();
			expect(result).toEqual({ status: 'committed' });
			expect(harness.controller.state.lastScenarioResult?.outcome).toBe('failed');
		});

		it('drops the terminal run from the summary when the post-terminal refresh fails', async () => {
			const harness = createHarness({ resolveDefinition: completingResolver });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, completingDefinition());
			harness.onScenarioSummary.mockClear();
			vi.spyOn(harness.scenarioRepository, 'getSummary').mockRejectedValue(
				new Error('refresh failed')
			);
			await harness.controller.advanceDay();
			expect(harness.controller.state.lastScenarioResult?.outcome).toBe('completed');
			// The summary was updated in-memory to drop the terminal run.
			expect(harness.onScenarioSummary).toHaveBeenCalled();
			const lastSummary = harness.onScenarioSummary.mock.calls.at(
				-1
			)![0] as ScenarioPersistenceSummary;
			expect(lastSummary.activeRunsByScenarioId['first-profit']).toBeUndefined();
		});

		it('updates the summary with the replacement run when the post-terminal refresh fails but a run is retained', async () => {
			const harness = createHarness({ resolveDefinition: completingResolver });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller, completingDefinition());
			// Make getSummary fail, but have commitTerminalRun return a replacement
			// active run alongside the actual terminal result from the completing run.
			const storedRun = harness.controller.state.activeScenarioRun!;
			const replacementRun: ScenarioRun = {
				...storedRun,
				runId: crypto.randomUUID(),
				result: null,
				status: 'active'
			};
			vi.spyOn(harness.scenarioRepository, 'commitTerminalRun').mockImplementation(async (run) => ({
				activeRun: replacementRun,
				terminalResult: run.result,
				bestUpdated: false
			}));
			vi.spyOn(harness.scenarioRepository, 'getSummary').mockRejectedValue(
				new Error('refresh failed')
			);
			await harness.controller.advanceDay();
			expect(harness.controller.state.lastScenarioResult?.outcome).toBe('completed');
			const lastSummary = harness.onScenarioSummary.mock.calls.at(
				-1
			)![0] as ScenarioPersistenceSummary;
			expect(lastSummary.activeRunsByScenarioId['first-profit']?.runId).toBe(replacementRun.runId);
		});
	});

	describe('retry behavior', () => {
		it('invalidates an earlier retry when a new operation arms a fresh retry', async () => {
			const harness = createHarness({
				createScenarioRepository: async () =>
					failingScenarioRepository({
						getSummary: async () => {
							throw new Error('storage down');
						},
						loadActiveRun: async () => {
							throw new Error('read failed');
						},
						loadActiveRunWithRevision: async () => {
							throw new Error('read failed');
						}
					})
			});
			await harness.controller.initializeScenarios();
			const firstRetry = harness.controller.state.retryScenarioOperation!;
			// Trigger a second failure to arm a new retry.
			await harness.controller.resumeScenarioRun('first-profit');
			const secondRetry = harness.controller.state.retryScenarioOperation!;
			expect(secondRetry).not.toBe(firstRetry);
			// Invoking the first retry should be a no-op (epoch mismatch).
			await firstRetry();
			expect(harness.controller.state.scenarioOperationError?.code).toBe('persistence-read-failed');
		});

		it('a valid retry re-attempts the operation', async () => {
			const scenarioRepository = createScenarioMemoryRepository();
			const harness = createHarness({ scenarioRepository });
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			// First attempt fails.
			vi.spyOn(harness.scenarioRepository, 'saveActiveRun').mockRejectedValueOnce(
				new Error('transient')
			);
			await harness.controller.advanceDay();
			expect(harness.controller.state.scenarioOperationError?.code).toBe(
				'persistence-write-failed'
			);
			const retry = harness.controller.state.retryScenarioOperation!;
			expect(retry).not.toBeNull();
			await retry();
			expect(harness.controller.state.scenarioOperationError).toBeNull();
		});
	});

	describe('returnToSandbox', () => {
		it('switches playMode to sandbox and clears scenario errors', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			harness.controller.returnToSandbox();
			expect(harness.controller.state.playMode).toBe('sandbox');
			expect(harness.controller.state.scenarioOperationError).toBeNull();
			expect(harness.controller.state.activeScenarioRun).not.toBeNull();
		});
	});

	describe('game getter', () => {
		it('returns the sandbox game in sandbox mode', () => {
			const harness = createHarness();
			const game = createNewGame('convenience', 2);
			harness.controller.loadSandboxGame(game);
			expect(harness.controller.game).toBe(game);
		});

		it('returns the active scenario run game in scenario mode', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			await startScenario(harness.controller);
			expect(harness.controller.game).toBe(harness.controller.state.activeScenarioRun!.game);
		});

		it('returns null in scenario mode with no active run', async () => {
			const harness = createHarness();
			await harness.controller.initializeScenarios();
			expect(harness.controller.game).toBeNull();
		});
	});
});
