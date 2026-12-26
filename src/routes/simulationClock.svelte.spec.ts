import '$lib/styles/tokens.css';
import { page } from 'vitest/browser';
import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { DEFAULT_AUDIO_PREFERENCES } from '$lib/audio/audioPreferences';
import { createNewGame } from '$lib/game/state';
import { simulateDay } from '$lib/game/simulateDay';
import type { GameState } from '$lib/game/types';
import { createBrowserSaveRepository } from '$lib/persistence/browserSaveRepository';
import type { SaveRepository } from '$lib/persistence/saveRepository';
import { createSaveRepository } from '$lib/persistence/saveRepositoryFactory';
import { createBrowserScenarioRepository } from '$lib/persistence/browserScenarioRepository';
import { createScenarioMemoryRepository } from '$lib/persistence/scenarioMemoryRepository';
import type { ScenarioRepository } from '$lib/persistence/scenarioRepository';
import { runRecord, snapshot } from '$lib/persistence/scenarioRepository.testUtils';
import { createScenarioRepository } from '$lib/persistence/scenarioRepositoryFactory';
import { resolveScenarioDefinition } from '$lib/scenarios/catalog';
import { evaluateScenario, startScenario } from '$lib/scenarios/runtime';
import RetailSimulationPage from './+page.svelte';
import { createSimulationClock } from './simulationClock.svelte';
import type {
	GameRouteCommitResult,
	GameRouteController,
	GameRouteControllerOptions,
	GameRouteControllerState
} from './gameRouteController';

vi.mock('phaser', () => ({
	default: {
		AUTO: 0,
		Game: class {
			destroy(): void {}
		},
		Scene: class {},
		Scale: { RESIZE: 0, CENTER_BOTH: 0 }
	}
}));

/**
 * Mounted-route clock contract: the auto-tick timer's lifecycle may depend
 * only on the primitive hasGame/pause/speed/tickPending/blocked/rearm inputs.
 * Every test below mounts the real route under fake timers so the assertions
 * exercise actual Svelte effect lifetime, not a node-only timer stub.
 */
const harness = vi.hoisted(() => ({
	controllers: [] as Array<{
		controller: import('./gameRouteController').GameRouteController;
		options: import('./gameRouteController').GameRouteControllerOptions;
	}>,
	advanceDay: undefined as unknown as Mock<
		() => Promise<import('$lib/game/commandResult').GameRouteCommitResult>
	>
}));

vi.mock('./gameRouteController', async (importOriginal) => {
	const original = await importOriginal<typeof import('./gameRouteController')>();
	return {
		...original,
		GameRouteController: class extends original.GameRouteController {
			constructor(options: GameRouteControllerOptions) {
				super(options);
				harness.controllers.push({ controller: this as GameRouteController, options });
			}

			override advanceDay(): Promise<GameRouteCommitResult> {
				return harness.advanceDay();
			}
		}
	};
});
vi.mock('$lib/persistence/saveRepositoryFactory', () => ({ createSaveRepository: vi.fn() }));
vi.mock('$lib/persistence/scenarioRepositoryFactory', () => ({
	createScenarioRepository: vi.fn()
}));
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

interface Deferred<T> {
	promise: Promise<T>;
	resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((resolvePromise) => {
		resolve = resolvePromise;
	});
	return { promise, resolve };
}

function mapStorage() {
	const storage = new Map<string, string>();
	return {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => void storage.set(key, value),
		removeItem: (key: string) => void storage.delete(key)
	};
}

function saveRepository() {
	return createBrowserSaveRepository(mapStorage());
}

function scenarioRepository() {
	return createBrowserScenarioRepository(mapStorage(), resolveScenarioDefinition);
}

/** Past the sandbox opening window (8 reports) with the given cash position. */
function crisisGame(seed: number, cash: number): GameState {
	let game: GameState = createNewGame('convenience', seed);
	for (let day = 0; day < 8; day += 1) game = simulateDay(game);
	return { ...game, cash };
}

/** A memory scenario repository seeded with an active first-profit run. */
function seedActiveScenarioRun(): ScenarioRepository {
	const definition = resolveScenarioDefinition({ scenarioId: 'first-profit', version: 1 });
	if (!definition) throw new Error('first-profit definition missing from catalog');
	const started = startScenario(definition, definition.officialSeed);
	if (!started.ok) throw new Error('fixture scenario start failed');
	const run = started.value;
	return createScenarioMemoryRepository(
		snapshot({ [run.definition.scenarioId]: runRecord(run, 3) })
	);
}

/** Delegates to `base`, holding the save summary read behind `gate`. */
function gatedSaveSummary(base: SaveRepository, gate: Deferred<void>): SaveRepository {
	return {
		getSummary: () => gate.promise.then(() => base.getSummary()),
		getAutoSave: () => base.getAutoSave(),
		saveAuto: (game) => base.saveAuto(game),
		createManualSlot: (name, game) => base.createManualSlot(name, game),
		overwriteManualSlot: (slotId, name, game) => base.overwriteManualSlot(slotId, name, game),
		loadManualSlot: (slotId) => base.loadManualSlot(slotId),
		deleteManualSlot: (slotId) => base.deleteManualSlot(slotId)
	};
}

/** Delegates to `base`, holding the scenario summary read behind `gate`. */
function gatedScenarioSummary(base: ScenarioRepository, gate: Deferred<void>): ScenarioRepository {
	return {
		getSummary: () => gate.promise.then(() => base.getSummary()),
		loadActiveRun: (scenarioId) => base.loadActiveRun(scenarioId),
		loadActiveRunWithRevision: (scenarioId) => base.loadActiveRunWithRevision(scenarioId),
		saveActiveRun: (run, options) => base.saveActiveRun(run, options),
		removeActiveRun: (scenarioId, options) => base.removeActiveRun(scenarioId, options),
		commitTerminalRun: (run, options) => base.commitTerminalRun(run, options)
	};
}

function gameMenuExpanded(): string {
	return page.getByTestId('game-menu-trigger').element().getAttribute('aria-expanded') ?? 'false';
}

type MountedRoute = ReturnType<typeof render>;

const ROUTE_MOUNT_TIMEOUT = 120_000;

let mounted: MountedRoute | null = null;

async function settle(steps = 4): Promise<void> {
	for (let i = 0; i < steps; i += 1) {
		await vi.advanceTimersByTimeAsync(0);
	}
}

async function mountRoute(repositories?: {
	saveRepository?: SaveRepository;
	scenarioRepository?: ScenarioRepository;
}): Promise<{ view: MountedRoute; controller: GameRouteController }> {
	vi.mocked(createSaveRepository).mockResolvedValue(
		repositories?.saveRepository ?? saveRepository()
	);
	vi.mocked(createScenarioRepository).mockResolvedValue(
		repositories?.scenarioRepository ?? scenarioRepository()
	);
	// Render and settle under real timers (scenario init, renderer boot),
	// then freeze time before any clock input is driven. Freezing earlier
	// would make the first fake advance fire the whole boot timer backlog.
	const view = render(RetailSimulationPage);
	mounted = view;
	// Manual polling with real timers: scenario init resolves via microtasks
	// plus at most a few real ticks. A gated scenario repository keeps
	// scenariosReady pending, so the wait is skipped for it.
	if (!repositories?.scenarioRepository) {
		for (
			let i = 0;
			i < 100 && !harness.controllers.at(-1)!.controller.state.scenariosReady;
			i += 1
		) {
			await new Promise((resolve) => globalThis.setTimeout(resolve, 20));
		}
	}
	await new Promise((resolve) => globalThis.setTimeout(resolve, 250));
	vi.useFakeTimers();
	await settle();
	return { view, controller: harness.controllers.at(-1)!.controller };
}

/** Feeds the route a controller-shaped state patch, exactly like the real publish path. */
function publish(patch: Partial<GameRouteControllerState>): void {
	const entry = harness.controllers.at(-1)!;
	entry.options.onStateChange?.({ ...entry.controller.state, ...patch });
}

function press(key: string): void {
	window.dispatchEvent(new KeyboardEvent('keydown', { key }));
}

function mainAttribute(name: string): string {
	return page.getByRole('main').element().getAttribute(name) ?? '';
}

async function startPausedScenario(controller: GameRouteController): Promise<void> {
	const definition = resolveScenarioDefinition({ scenarioId: 'first-profit', version: 1 })!;
	const result = await controller.startScenarioRun(definition, definition.officialSeed);
	expect(['committed', 'sandbox-committed']).toContain(result.status);
	await settle();
	// Starting a run resets transient view state, which pauses the auto-tick.
	expect(mainAttribute('data-simulation-paused')).toBe('true');
	await page.getByRole('button', { name: 'Resume', exact: true }).click();
	await settle();
}

beforeEach(() => {
	harness.controllers.length = 0;
	harness.advanceDay = vi.fn(
		async (): Promise<GameRouteCommitResult> => ({ status: 'sandbox-committed', changed: true })
	);
});

afterEach(async () => {
	if (mounted) {
		await mounted.unmount();
		mounted = null;
	}
	// A pending fake timer at teardown (e.g. the re-armed day clock) makes the
	// browser runner's post-test timer restore cost seconds; clear the queue
	// of the already-unmounted page's timers first.
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.restoreAllMocks();
	localStorage.clear();
});
const NON_DAY_SPEED_CASES = [
	// Brief anchors: at speed 1 advance 2,000ms, publish, then 2,999ms + 1ms.
	// Speeds 2 and 5 repeat the same deadline shape scaled to their interval.
	{ speed: 1, interval: 5_000, lead: 2_000 },
	{ speed: 2, interval: 2_500, lead: 1_000 },
	{ speed: 5, interval: 1_000, lead: 400 }
] as const;

it.each(NON_DAY_SPEED_CASES)(
	'keeps the armed day deadline across non-day publications at $speed× speed',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async ({ speed, interval, lead }) => {
		const { controller } = await mountRoute();
		await startPausedScenario(controller);
		if (speed !== 1) {
			await page.getByRole('button', { name: `${speed}×`, exact: true }).click();
			await settle(); // re-armed with the full interval of the new speed
		}

		// Partway into the current interval, before any deadline.
		vi.advanceTimersByTime(lead);

		// Non-day publications before the deadline: a replaced game object…
		const run = controller.state.activeScenarioRun!;
		publish({ activeScenarioRun: { ...run, game: { ...run.game } } });
		// …a real, committed policy command (First Profit starts at pricing
		// 'premium', so 'standard' is a genuine change: the scenario pending
		// window opens and closes around the persisted publish of a fresh game)…
		expect(run.game.policy.pricing).toBe('premium');
		const policy = await controller.updatePolicy({ pricing: 'standard' });
		expect(policy.status).toBe('committed');
		expect(controller.state.activeScenarioRun!.game.policy.pricing).toBe('standard');
		// …and an explicit pending window that opens and closes before the deadline.
		publish({ scenarioCommandPending: true });
		publish({ scenarioCommandPending: false });
		await settle();

		vi.advanceTimersByTime(interval - lead - 1); // 1ms before the original deadline
		expect(harness.advanceDay).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1); // exactly the original deadline
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		await settle();
	}
);

it(
	'rearms after a permission-blocked fire without overlapping ticks',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		const { controller } = await mountRoute();
		await startPausedScenario(controller);
		// Armed at 5,000ms (speed 1).

		// Permission is false at the deadline: the fire skips the day command.
		publish({ scenarioCommandPending: true });
		await settle();
		vi.advanceTimersByTime(5_000); // deadline: skip, bump rearm
		await settle(); // flush the re-arm
		expect(harness.advanceDay).not.toHaveBeenCalled();

		// The skip re-arms; once permission returns, the next full interval fires one day.
		publish({ scenarioCommandPending: false });
		await settle();
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);

		// An unresolved day promise prevents a second day while it is in flight:
		// advancing a full interval (+1ms) past the fire would land a second
		// tick if tickPending did not gate the timer.
		const pendingDay = deferred<GameRouteCommitResult>();
		harness.advanceDay.mockImplementationOnce(() => pendingDay.promise);
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(2);
		vi.advanceTimersByTime(5_001);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(2);

		// Settling the day clears tickPending and finally allows the next schedule.
		pendingDay.resolve({ status: 'sandbox-committed', changed: true });
		await settle();
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(3);
	}
);

it(
	'cancels the armed timer on pause and re-arms on resume',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		const { controller } = await mountRoute();
		controller.loadSandboxGame(createNewGame('convenience', 20261102));
		await settle(); // armed (a direct sandbox load does not pause)
		vi.advanceTimersByTime(1_000);
		await page.getByRole('button', { name: 'Pause', exact: true }).click();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('true');
		vi.advanceTimersByTime(5_001);
		expect(harness.advanceDay).not.toHaveBeenCalled();

		await page.getByRole('button', { name: 'Resume', exact: true }).click();
		await settle();
		vi.advanceTimersByTime(4_999);
		expect(harness.advanceDay).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		await settle();
	}
);

it(
	'arms the clock when a direct sandbox load lands on a freshly mounted route',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		const { controller } = await mountRoute();
		controller.loadSandboxGame(createNewGame('convenience', 20261120));
		await settle(); // armed (a direct load is an explicit selection, not a startup adoption)
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		vi.advanceTimersByTime(5_000);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		await settle();
	}
);

it(
	'keeps the armed clock and dismissed guidance when a stalled save summary releases after a direct load',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		// Empty autosave (nothing to adopt); the save SUMMARY read stalls past
		// the direct load below, so save initialization finishes late.
		const summaryGate = deferred<void>();
		const { controller } = await mountRoute({
			saveRepository: gatedSaveSummary(saveRepository(), summaryGate)
		});
		// The direct load owns the view: armed, cash crisis guidance dismissible.
		controller.loadSandboxGame(crisisGame(20261121, -4_000));
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		await expect.element(page.getByTestId('cash-recovery-guidance')).toBeVisible();
		await page.getByTestId('cash-recovery-dismiss').click();
		await settle();
		await expect.element(page.getByTestId('cash-recovery-guidance')).not.toBeInTheDocument();

		// The summary read releases: initialization finishing must NOT run the
		// startup load reset (pause + guidance re-arm) on a game it never
		// adopted.
		summaryGate.resolve();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		await expect.element(page.getByTestId('cash-recovery-guidance')).not.toBeInTheDocument();
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
	}
);

it(
	'keeps the sandbox view armed when a late scenario initialization only stages the run for the catalog',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		// Empty autosave (no adoption); the scenario summary read stalls, so the
		// startup staging happens after the explicit sandbox load below.
		const summaryGate = deferred<void>();
		const { controller } = await mountRoute({
			scenarioRepository: gatedScenarioSummary(seedActiveScenarioRun(), summaryGate)
		});
		controller.loadSandboxGame(createNewGame('convenience', 20261122));
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		// The open game menu is view state the staging publish must not reset.
		await page.getByTestId('game-menu-trigger').click();
		await settle();
		expect(gameMenuExpanded()).toBe('true');

		summaryGate.resolve();
		await settle();
		// The staged run is catalog state only: no view reset (menu stays open,
		// clock stays armed for the visible sandbox).
		expect(gameMenuExpanded()).toBe('true');
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await settle();
		expect(gameMenuExpanded()).toBe('false');
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
	}
);

it(
	'keeps the founded view armed when a stalled save summary releases after founding over an adopted sandbox',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		// The autosave EXISTS (startup adoption stages it and pauses the route);
		// the save SUMMARY read stalls past the founding below, so save
		// initialization finishes late.
		const summaryGate = deferred<void>();
		const withAutosave = saveRepository();
		await withAutosave.saveAuto(createNewGame('convenience', 42));
		const { controller } = await mountRoute({
			saveRepository: gatedSaveSummary(withAutosave, summaryGate)
		});
		// The adopted autosave owns the route: visible and paused.
		expect(controller.state.sandboxGame).not.toBeNull();
		expect(mainAttribute('data-simulation-paused')).toBe('true');

		// Founding replaces the adopted game while the summary read is pending.
		const founding = await controller.foundStore({
			archetypeId: 'convenience',
			city: controller.state.sandboxGame!.cities[0]!,
			tileId: 'harbor-city-1-1',
			seed: 123
		});
		expect(founding.status).toBe('sandbox-committed');
		await settle();
		// The founding starts paused (the adopted game it replaced was paused);
		// resuming it is the player's explicit choice.
		await page.getByRole('button', { name: 'Resume', exact: true }).click();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		// A fresh founding shows its opening guidance; dismissing it is founding
		// view state the late initialization must not undo.
		await expect.element(page.getByTestId('opening-guidance')).toBeVisible();
		await page.getByTestId('opening-guidance-dismiss').click();
		await settle();
		await expect.element(page.getByTestId('opening-guidance')).not.toBeInTheDocument();

		// The summary read releases: initialization finishing must NOT run the
		// startup load reset (pause + guidance re-arm) on the freshly founded
		// game it never adopted.
		summaryGate.resolve();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		await expect.element(page.getByTestId('opening-guidance')).not.toBeInTheDocument();
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
	}
);

it(
	'keeps the resumed adopted game armed and the open panel intact when a stalled save summary releases',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		// The autosave EXISTS: startup adoption stages it and pauses the route
		// while the save SUMMARY read below is still pending.
		const summaryGate = deferred<void>();
		const withAutosave = saveRepository();
		await withAutosave.saveAuto(createNewGame('convenience', 42));
		const { controller } = await mountRoute({
			saveRepository: gatedSaveSummary(withAutosave, summaryGate)
		});
		// The adopted autosave owns the route: visible and paused.
		expect(controller.state.sandboxGame).not.toBeNull();
		expect(mainAttribute('data-simulation-paused')).toBe('true');

		// While the summary read is pending, the player resumes the ADOPTED
		// game itself and opens the game menu — explicit view state.
		await page.getByRole('button', { name: 'Resume', exact: true }).click();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		await page.getByTestId('game-menu-trigger').click();
		await settle();
		expect(gameMenuExpanded()).toBe('true');

		// The summary read releases: initialization finishing is metadata-only
		// — the startup view reset happened at adoption time (before the player
		// acted), so the resume survives and the open menu stays.
		summaryGate.resolve();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		expect(gameMenuExpanded()).toBe('true');

		// Close the menu (an open menu blocks the auto-tick) and confirm the
		// clock is still armed: one day fires at the full speed-1 interval.
		window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await settle();
		expect(gameMenuExpanded()).toBe('false');
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
	}
);

it(
	'resets the resumed-run view when a retry adopts a newer snapshot of the same run',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		// First scenario summary read stalls then fails (retry offered); the
		// retry's own summary read stalls past the resume below.
		const base = seedActiveScenarioRun();
		let summaryCalls = 0;
		const firstReadGate = deferred<void>();
		const retryGate = deferred<void>();
		const failingThenGatedScenarioRepository: ScenarioRepository = {
			getSummary: () => {
				summaryCalls += 1;
				if (summaryCalls === 1) {
					return firstReadGate.promise.then(() => {
						throw new Error('storage read failed');
					});
				}
				return retryGate.promise.then(() => base.getSummary());
			},
			loadActiveRun: (scenarioId) => base.loadActiveRun(scenarioId),
			loadActiveRunWithRevision: (scenarioId) => base.loadActiveRunWithRevision(scenarioId),
			saveActiveRun: (run, options) => base.saveActiveRun(run, options),
			removeActiveRun: (scenarioId, options) => base.removeActiveRun(scenarioId, options),
			commitTerminalRun: (run, options) => base.commitTerminalRun(run, options)
		};
		const { controller } = await mountRoute({
			scenarioRepository: failingThenGatedScenarioRepository
		});
		// An explicit sandbox selection owns the view while initialization is
		// still pending.
		controller.loadSandboxGame(createNewGame('convenience', 20261123));
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');

		// The read fails: the catalog retry is offered, and the player triggers
		// it (the retry is now pending on its own summary read).
		firstReadGate.resolve();
		await settle();
		const retry = controller.state.retryScenarioOperation;
		expect(retry).not.toBeNull();
		void retry!();
		await settle();

		// While the retry is pending, the player resumes the run: scenario mode
		// adopts it (view reset pauses the clock), then the player resumes time.
		const resume = await controller.resumeScenarioRun('first-profit');
		expect(resume.status).toBe('committed');
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('true');
		await page.getByRole('button', { name: 'Resume', exact: true }).click();
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');

		// Another tab advances the SAME run (same runId, same status) while the
		// retry is in flight: the codec requires the evaluation to track the
		// advanced embedded game.
		const displayed = (await base.loadActiveRun('first-profit'))!;
		const advancedGame = simulateDay(displayed.game);
		await base.saveActiveRun({
			...displayed,
			game: advancedGame,
			evaluation: evaluateScenario(
				resolveScenarioDefinition(displayed.definition)!,
				advancedGame,
				false
			)
		});

		// The open game menu is view state an adoption reset must clear.
		await page.getByTestId('game-menu-trigger').click();
		await settle();
		expect(gameMenuExpanded()).toBe('true');

		// The retry resolves: adopting a newer snapshot of the DISPLAYED run is
		// not catalog-only staging — it must reset the view (menu closed, clock
		// paused) even though the earlier sandbox selection was explicit.
		retryGate.resolve();
		await settle();
		expect(gameMenuExpanded()).toBe('false');
		expect(mainAttribute('data-simulation-paused')).toBe('true');
		vi.advanceTimersByTime(5_000);
		await settle();
		expect(harness.advanceDay).not.toHaveBeenCalled();
	}
);

it(
	're-arms with the full interval of the newly selected speed',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		const { controller } = await mountRoute();
		controller.loadSandboxGame(createNewGame('convenience', 20261103));
		await settle(); // armed at speed 1 (5,000ms)

		await page.getByRole('button', { name: '2×', exact: true }).click();
		await settle(); // re-armed: a fresh 2,500ms interval
		vi.advanceTimersByTime(2_499);
		expect(harness.advanceDay).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		await settle();

		await page.getByRole('button', { name: '5×', exact: true }).click();
		await settle(); // re-armed: a fresh 1,000ms interval
		vi.advanceTimersByTime(999);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1);
		expect(harness.advanceDay).toHaveBeenCalledTimes(2);
		await settle();
	}
);

it(
	'keeps the auto-tick running on the world view and on return',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		const { controller } = await mountRoute();
		controller.loadSandboxGame(createNewGame('convenience', 20261104));
		await settle();
		press('3'); // the world view keeps time running
		await settle();
		expect(mainAttribute('data-simulation-blocked')).toBe('false');
		vi.advanceTimersByTime(5_000);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		await settle();

		press('1');
		await settle();
		expect(mainAttribute('data-simulation-blocked')).toBe('false');
		vi.advanceTimersByTime(4_999);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1);
		expect(harness.advanceDay).toHaveBeenCalledTimes(2);
		await settle();
	}
);

it(
	'cancels the timer when the game disappears and re-arms on a new game',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		const { controller } = await mountRoute();
		controller.loadSandboxGame(createNewGame('convenience', 20261105));
		await settle();
		vi.advanceTimersByTime(2_000);
		publish({ sandboxGame: null });
		await settle();
		expect(mainAttribute('data-play-mode')).toBe('sandbox');
		vi.advanceTimersByTime(5_001);
		expect(harness.advanceDay).not.toHaveBeenCalled();

		publish({ sandboxGame: createNewGame('convenience', 20261106) });
		await settle();
		vi.advanceTimersByTime(4_999);
		expect(harness.advanceDay).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(harness.advanceDay).toHaveBeenCalledTimes(1);
		await settle();
	}
);

it(
	'does nothing without a game and keeps the pause control locked',
	{ timeout: ROUTE_MOUNT_TIMEOUT },
	async () => {
		await mountRoute();
		// Past a full speed-1 interval nothing may fire: without a game the
		// clock never arms a timer.
		vi.advanceTimersByTime(6_001);
		expect(harness.advanceDay).not.toHaveBeenCalled();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		// Space is the pause-toggle shortcut; without a game it toggles nothing.
		press(' ');
		await settle();
		expect(mainAttribute('data-simulation-paused')).toBe('false');
		const pauseButton = page.getByRole('button', { name: 'Pause', exact: true }).element();
		expect((pauseButton as HTMLButtonElement).disabled).toBe(true);
	}
);

it('clears the armed timer on unmount', { timeout: ROUTE_MOUNT_TIMEOUT }, async () => {
	const { view, controller } = await mountRoute();
	controller.loadSandboxGame(createNewGame('convenience', 20261107));
	await settle();
	await view.unmount();
	mounted = null;
	vi.advanceTimersByTime(6_001);
	expect(harness.advanceDay).not.toHaveBeenCalled();
});

it('guards tick fires and pause toggles without mounting the route', async () => {
	const advanceDay = vi.fn(async () => ({ status: 'sandbox-committed' as const, changed: true }));
	let hasGame = true;
	let clock!: ReturnType<typeof createSimulationClock>;
	const destroy = $effect.root(() => {
		clock = createSimulationClock({
			getHasGame: () => hasGame,
			getBlocked: () => false,
			getCanAdvance: () => true,
			advanceDay
		});
	});
	try {
		expect(clock.tickPending).toBe(false);
		clock.pause();
		await clock.runTick();
		expect(advanceDay).not.toHaveBeenCalled();

		clock.togglePause();
		const pending = clock.runTick();
		expect(clock.tickPending).toBe(true);
		await pending;
		expect(clock.tickPending).toBe(false);
		expect(advanceDay).toHaveBeenCalledTimes(1);

		hasGame = false;
		clock.togglePause();
		expect(clock.paused).toBe(false);
		await clock.runTick();
		expect(advanceDay).toHaveBeenCalledTimes(1);
	} finally {
		destroy();
	}
});
