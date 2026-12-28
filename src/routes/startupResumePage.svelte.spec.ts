import '$lib/styles/tokens.css';
import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { DEFAULT_AUDIO_PREFERENCES } from '$lib/audio/audioPreferences';
import type { GameState } from '$lib/game/types';
import { createNewGame } from '$lib/game/state';
import { createBrowserSaveRepository } from '$lib/persistence/browserSaveRepository';
import type { SaveRepository } from '$lib/persistence/saveRepository';
import type { SaveSummary } from '$lib/persistence/saveTypes';
import { createScenarioMemoryRepository } from '$lib/persistence/scenarioMemoryRepository';
import type { ScenarioRepository } from '$lib/persistence/scenarioRepository';
import { runRecord, snapshot } from '$lib/persistence/scenarioRepository.testUtils';
import { resolveScenarioDefinition } from '$lib/scenarios/catalog';
import { startScenario } from '$lib/scenarios/runtime';
import type { ScenarioDefinitionRef } from '$lib/scenarios/types';
import RetailSimulationPage from './+page.svelte';
import { createSaveRepository } from '$lib/persistence/saveRepositoryFactory';
import { createScenarioRepository } from '$lib/persistence/scenarioRepositoryFactory';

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

afterEach(() => vi.restoreAllMocks());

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

async function sandboxSaveRepository(autoGame?: GameState) {
	const storage = new Map<string, string>();
	const repository = createBrowserSaveRepository({
		getItem: (key) => storage.get(key) ?? null,
		setItem: (key, value) => void storage.set(key, value),
		removeItem: (key) => void storage.delete(key)
	});
	if (autoGame) await repository.saveAuto(autoGame);
	return repository;
}

const FIRST_PROFIT_REF: ScenarioDefinitionRef = { scenarioId: 'first-profit', version: 1 };

/**
 * Returns a fresh scenario repository seeded with an active first-profit run
 * at a non-zero revision (atomic run + revision, like the production codec
 * writes). The run is started from the catalog definition so its persisted
 * evaluation matches what the page's definition resolver decodes.
 */
function seedActiveScenarioRun(ref: ScenarioDefinitionRef = FIRST_PROFIT_REF): ScenarioRepository {
	const definition = resolveScenarioDefinition(ref);
	if (!definition) throw new Error(`${ref.scenarioId} definition missing from catalog`);
	const started = startScenario(definition, definition.officialSeed);
	if (!started.ok) throw new Error('fixture scenario start failed');
	const run = started.value;
	return createScenarioMemoryRepository(
		snapshot({ [run.definition.scenarioId]: runRecord(run, 3) })
	);
}

/**
 * A repository whose store reads fail until `heal()` flips them — the transient
 * startup failure + healed storage fixture for in-page recovery tests.
 */
function healingSaveRepository(base: SaveRepository): {
	repository: SaveRepository;
	heal(): void;
} {
	let failReads = true;
	const read = <T>(operation: () => Promise<T>): Promise<T> =>
		failReads ? Promise.reject(new Error('storage read failed')) : operation();
	return {
		repository: {
			getSummary: () => read(() => base.getSummary()),
			getAutoSave: () => read(() => base.getAutoSave()),
			saveAuto: (game) => base.saveAuto(game),
			createManualSlot: (name, game) => base.createManualSlot(name, game),
			overwriteManualSlot: (slotId, name, game) => base.overwriteManualSlot(slotId, name, game),
			loadManualSlot: (slotId) => base.loadManualSlot(slotId),
			deleteManualSlot: (slotId) => base.deleteManualSlot(slotId)
		},
		heal() {
			failReads = false;
		}
	};
}

async function openSaves() {
	await page.getByRole('button', { name: /^menu$/i }).click();
	await page.getByRole('button', { name: /^saves$/i }).click();
}

function foundingHint(text = 'Found a store to start time.') {
	return page.getByText(text, { exact: true });
}

const SAVE_READ_FAILED_HINT =
	'Saved data must be read before founding. Retry the read, or resume a found save from Saves.';
const SAVE_READ_PENDING_HINT = 'Checking saved data before founding…';

/**
 * The founding screen: sandbox mode, time locked. `expectPaused` is false for
 * a fresh mount where nothing ever ran — pausing only happens on the
 * automatic-restore/load/New Game view-state resets.
 */
async function expectFoundingScreen(expectPaused = true, hint?: string) {
	const main = page.getByRole('main');
	await expect.element(main).toHaveAttribute('data-play-mode', 'sandbox');
	await expect.element(foundingHint(hint)).toBeVisible();
	if (expectPaused) {
		await expect.element(main).toHaveAttribute('data-simulation-paused', 'true');
	}
}

/**
 * A restored sandbox game: paused, time unlocked, no founding hint. (The
 * founding hint renders only while no game is in memory, which is the same
 * condition that enables the desk's resume control — covered by the e2e.)
 */
async function expectRestoredSandbox() {
	const main = page.getByRole('main');
	await expect.element(main).toHaveAttribute('data-play-mode', 'sandbox');
	await expect.element(main).toHaveAttribute('data-simulation-paused', 'true');
	await expect.element(foundingHint()).not.toBeInTheDocument();
}

describe('startup autosave resume and New Game flow', () => {
	it('keeps opening guidance controls clear of desktop frame chrome', async () => {
		vi.mocked(createSaveRepository).mockResolvedValue(
			await sandboxSaveRepository(createNewGame('convenience', 42))
		);
		vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());
		await page.viewport(1280, 720);
		const view = render(RetailSimulationPage);
		try {
			await expectRestoredSandbox();
			await expect.element(page.getByTestId('opening-guidance')).toBeVisible();
			for (const testId of ['opening-guidance-action', 'opening-guidance-dismiss'] as const) {
				const control = await page.getByTestId(testId).element();
				const box = control.getBoundingClientRect();
				const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
				expect(control === hit || control.contains(hit)).toBe(true);
			}

			const card = await page.getByTestId('opening-guidance').element();
			const cardBox = card.getBoundingClientRect();
			const chromeTops = Array.from(
				document.querySelectorAll(
					'[data-frame-part="bottom-bar"], [data-frame-part="time-controls"]'
				)
			).map((element) => element.getBoundingClientRect().top);
			expect(cardBox.bottom).toBeLessThanOrEqual(Math.min(...chromeTops) + 1);
		} finally {
			await view.unmount();
		}
	});

	it(
		'resumes the persisted challenge when sandbox initialization resolves first, with the sandbox staged for return',
		{ timeout: 60_000 },
		async () => {
			const saveRepository = await sandboxSaveRepository(createNewGame('convenience', 42));
			const scenarioRepository = seedActiveScenarioRun();
			const scenarioGate = deferred<ScenarioRepository>();
			vi.mocked(createSaveRepository).mockResolvedValue(saveRepository);
			vi.mocked(createScenarioRepository).mockImplementation(async () => {
				await scenarioGate.promise;
				return scenarioRepository;
			});

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				// Sandbox boot wins: the autosave is adopted automatically, paused,
				// without any URL parameter.
				await expectRestoredSandbox();

				// The persisted scenario then wins the active view.
				const main = page.getByRole('main');
				scenarioGate.resolve(scenarioRepository);
				await expect.element(main).toHaveAttribute('data-play-mode', 'scenario');
				await expect
					.element(page.getByRole('region', { name: 'Objectives' }))
					.toHaveTextContent('Day 1 of 14');

				// The saved sandbox stays staged: returning to sandbox shows it.
				await page.getByTestId('game-menu-trigger').click();
				await page.getByRole('button', { name: /return to sandbox/i }).click();
				await expectRestoredSandbox();
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'resumes the persisted challenge when scenario initialization resolves first and stages the sandbox silently',
		{ timeout: 60_000 },
		async () => {
			const saveRepository = await sandboxSaveRepository(createNewGame('convenience', 42));
			const scenarioRepository = seedActiveScenarioRun();
			const saveGate = deferred<SaveRepository>();
			vi.mocked(createScenarioRepository).mockResolvedValue(scenarioRepository);
			vi.mocked(createSaveRepository).mockImplementation(async () => {
				await saveGate.promise;
				return saveRepository;
			});

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				const main = page.getByRole('main');
				await expect.element(main).toHaveAttribute('data-play-mode', 'scenario');
				await expect
					.element(page.getByRole('region', { name: 'Objectives' }))
					.toHaveTextContent('Day 1 of 14');

				// The sandbox save read lands afterwards: it stages the autosave
				// without pulling the player out of the challenge.
				saveGate.resolve(saveRepository);
				await expect.element(main).toHaveAttribute('data-scenario-command-pending', 'false');
				await expect.element(main).toHaveAttribute('data-play-mode', 'scenario');
				expect((await saveRepository.getAutoSave())?.game).toEqual(
					createNewGame('convenience', 42)
				);

				await page.getByTestId('game-menu-trigger').click();
				await page.getByRole('button', { name: /return to sandbox/i }).click();
				await expectRestoredSandbox();
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'caps the expanded mobile challenge panel above the control dock',
		{ timeout: 60_000 },
		async () => {
			// Two-City Supply Run has no opening-guidance card, so this measures the
			// no-card cap rather than the stricter guidance-card cap.
			vi.mocked(createSaveRepository).mockResolvedValue(await sandboxSaveRepository());
			vi.mocked(createScenarioRepository).mockResolvedValue(
				seedActiveScenarioRun({ scenarioId: 'two-city-supply-run', version: 1 })
			);

			await page.viewport(390, 844);
			const view = render(RetailSimulationPage);
			try {
				await expect.element(page.getByRole('main')).toHaveAttribute('data-play-mode', 'scenario');
				await page.getByRole('button', { name: 'Show objective details' }).click();
				await expect.element(page.getByText('Avoid negative cash', { exact: true })).toBeVisible();

				const strip = document.querySelector('.scenario-progress');
				const dock = document.querySelector('[data-frame-part="bottom-bar"]');
				expect(strip).not.toBeNull();
				expect(dock).not.toBeNull();
				const stripBox = strip!.getBoundingClientRect();
				const dockBox = dock!.getBoundingClientRect();
				const maxHeight = Number.parseFloat(getComputedStyle(strip!).maxHeight);
				expect(stripBox.top + maxHeight).toBeLessThanOrEqual(dockBox.top + 1);
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'ui-comparison keeps the sandbox view even when a challenge is persisted',
		{ timeout: 60_000 },
		async () => {
			const saveRepository = await sandboxSaveRepository(createNewGame('convenience', 42));
			const scenarioRepository = seedActiveScenarioRun();
			vi.mocked(createSaveRepository).mockResolvedValue(saveRepository);
			vi.mocked(createScenarioRepository).mockResolvedValue(scenarioRepository);

			const originalUrl = window.location.href;
			window.history.replaceState(null, '', '/?ui-comparison=1');
			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				await expectRestoredSandbox();
				await expect.element(page.getByRole('main')).toHaveAttribute('data-play-mode', 'sandbox');
			} finally {
				await view.unmount();
				window.history.replaceState(null, '', originalUrl);
			}
		}
	);

	it(
		'New Game cancel keeps the game; confirm returns to founding and a remount restores the stored autosave',
		{ timeout: 120_000 },
		async () => {
			const savedSandbox = createNewGame('convenience', 42);
			const saveRepository = await sandboxSaveRepository(savedSandbox);
			// No persisted challenge: the ordinary sandbox boot owns the view.
			vi.mocked(createSaveRepository).mockResolvedValue(saveRepository);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			const first = render(RetailSimulationPage);
			try {
				await expectRestoredSandbox();

				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });

				// Cancel: the inline confirm offers a way back and nothing changes.
				await panel.getByRole('button', { name: /^new game$/i }).click();
				await panel.getByRole('button', { name: /^cancel$/i }).click();
				await panel.getByRole('button', { name: /^close$/i }).click();
				await expectRestoredSandbox();
				expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);

				// Confirm: memory-only clear back to the founding screen.
				await openSaves();
				const confirmingPanel = page.getByRole('dialog', { name: /saves/i });
				await confirmingPanel.getByRole('button', { name: /^new game$/i }).click();
				await confirmingPanel.getByRole('button', { name: /confirm new game/i }).click();
				await expectFoundingScreen();
				// The stored autosave was not deleted by the confirmation.
				expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
			} finally {
				await first.unmount();
			}

			// Reload before founding again: a fresh mount restores the old save.
			await page.viewport(1280, 800);
			const reloaded = render(RetailSimulationPage);
			try {
				await expectRestoredSandbox();
				expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
			} finally {
				await reloaded.unmount();
			}
		}
	);

	it(
		'New Game while scenario initialization is pending keeps the founding screen and the stored autosave',
		{ timeout: 60_000 },
		async () => {
			const savedSandbox = createNewGame('convenience', 42);
			const saveRepository = await sandboxSaveRepository(savedSandbox);
			const scenarioRepository = seedActiveScenarioRun();
			const scenarioGate = deferred<ScenarioRepository>();
			vi.mocked(createSaveRepository).mockResolvedValue(saveRepository);
			vi.mocked(createScenarioRepository).mockImplementation(async () => {
				await scenarioGate.promise;
				return scenarioRepository;
			});

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				const main = page.getByRole('main');
				await expectRestoredSandbox();

				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });
				await panel.getByRole('button', { name: /^new game$/i }).click();
				await panel.getByRole('button', { name: /confirm new game/i }).click();
				await expectFoundingScreen();

				// The in-flight scenario initializer resolves after the explicit
				// New Game decision: the founding screen must stay.
				scenarioGate.resolve(scenarioRepository);
				// data-scenarios-ready flips only when initialization actually
				// finished — retry-available is already false while init is pending.
				await expect.element(main).toHaveAttribute('data-scenarios-ready', 'true');
				await expect.element(main).toHaveAttribute('data-play-mode', 'sandbox');
				await expectFoundingScreen();

				// The explicit sandbox founding must not lose the scenario: the
				// persisted run/revision stay intact and resumable.
				const survivingScenario =
					await scenarioRepository.loadActiveRunWithRevision('first-profit');
				expect(survivingScenario?.revision).toBe(3);
				expect(survivingScenario?.run.status).toBe('active');

				// Memory-only: the stored autosave is untouched.
				expect((await saveRepository.getAutoSave())?.game).toEqual(savedSandbox);
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'a failed sandbox save read keeps the founding screen, surfaces the diagnostic, and preserves stored data',
		{ timeout: 60_000 },
		async () => {
			const writes: string[] = [];
			const failingRepository: SaveRepository = {
				getSummary: async () => {
					throw new Error('storage read failed');
				},
				getAutoSave: async () => {
					throw new Error('storage read failed');
				},
				saveAuto: async () => {
					writes.push('saveAuto');
					throw new Error('storage write failed');
				},
				createManualSlot: async () => {
					throw new Error('storage write failed');
				},
				overwriteManualSlot: async () => {
					throw new Error('storage write failed');
				},
				loadManualSlot: async () => null,
				deleteManualSlot: async () => {}
			};
			vi.mocked(createSaveRepository).mockResolvedValue(failingRepository);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());
			const log = vi.spyOn(console, 'error').mockImplementation(() => {});

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				// The founding screen survives the failed read; no game is invented.
				await expectFoundingScreen(false, SAVE_READ_FAILED_HINT);

				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });
				await expect.element(panel.getByRole('alert')).toBeVisible();
				expect(log).toHaveBeenCalledWith(
					'Save operation failed:',
					expect.objectContaining({ message: 'storage read failed' })
				);
				// No write attempted: stored data is preserved untouched.
				expect(writes).toHaveLength(0);

				// Founding looks unavailable where the player tries to found: the
				// control desk explains the save-read gate and offers its retry.
				await expect.element(page.getByRole('button', { name: /^build$/i })).toBeDisabled();
				await expect
					.element(
						page.getByText(
							'Saved data must be read before founding. Retry the read, or resume a found save from Saves.',
							{ exact: true }
						)
					)
					.toBeVisible();
				await expect
					.element(page.getByRole('button', { name: /^retry save read$/i }))
					.toBeVisible();
			} finally {
				log.mockRestore();
				await view.unmount();
			}
		}
	);

	it(
		'a failed save repository creation keeps its diagnostic visible when Saves opens',
		{ timeout: 60_000 },
		async () => {
			const log = vi.spyOn(console, 'error').mockImplementation(() => {});
			vi.mocked(createSaveRepository).mockRejectedValue(new Error('repository creation failed'));
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				await expectFoundingScreen(false, SAVE_READ_FAILED_HINT);

				// Opening Saves must NOT erase the startup diagnostic: repository
				// creation failed, so the refresh inside open is a silent no-op and
				// this alert is the only explanation the player gets.
				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });
				await expect.element(panel.getByRole('alert')).toBeVisible();
			} finally {
				log.mockRestore();
				await view.unmount();
			}
		}
	);

	it(
		'hides Retry save read while repository creation is pending and shows it after creation fails',
		{ timeout: 60_000 },
		async () => {
			const log = vi.spyOn(console, 'error').mockImplementation(() => {});
			const creationGate = deferred<SaveRepository>();
			vi.mocked(createSaveRepository).mockImplementation(() => creationGate.promise);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				await expectFoundingScreen(false, SAVE_READ_PENDING_HINT);
				await expect
					.element(page.getByRole('button', { name: /^retry save read$/i }))
					.not.toBeInTheDocument();

				creationGate.reject(new Error('repository creation failed'));
				await expectFoundingScreen(false, SAVE_READ_FAILED_HINT);
				await expect
					.element(page.getByRole('button', { name: /^retry save read$/i }))
					.toBeVisible();
			} finally {
				log.mockRestore();
				await view.unmount();
			}
		}
	);

	it(
		'a healed empty store recovers through Saves: founding unlocks without a reload',
		{ timeout: 60_000 },
		async () => {
			const healing = healingSaveRepository(await sandboxSaveRepository());
			vi.mocked(createSaveRepository).mockResolvedValue(healing.repository);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				await expectFoundingScreen(false, SAVE_READ_FAILED_HINT);
				const build = page.getByRole('button', { name: /^build$/i });
				await expect.element(build).toBeDisabled();

				// Storage heals to an EMPTY store; the retry beside the disabled
				// founding control performs the read without opening Saves first.
				healing.heal();
				await page.getByRole('button', { name: /^retry save read$/i }).click();
				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });
				// The successful empty read resolved the gate, so the startup
				// diagnostic clears...
				await expect.element(panel.getByRole('alert')).not.toBeInTheDocument();
				await panel.getByRole('button', { name: /^close$/i }).click();

				// ...and founding unlocks without any reload. (The founding screen
				// is time-locked by the no-game condition; the clock pause flag
				// only flips on an actual restore/load reset, so no pause is
				// expected here — same contract as the failed-read test below.)
				await expect.element(build).toBeEnabled();
				await expectFoundingScreen(false);
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'a healed store holding data opens Saves from the retry and recovers through the explicit panel Resume',
		{ timeout: 60_000 },
		async () => {
			const savedSandbox = createNewGame('convenience', 42);
			const healing = healingSaveRepository(await sandboxSaveRepository(savedSandbox));
			vi.mocked(createSaveRepository).mockResolvedValue(healing.repository);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				await expectFoundingScreen(false, SAVE_READ_FAILED_HINT);
				const build = page.getByRole('button', { name: /^build$/i });
				await expect.element(build).toBeDisabled();

				healing.heal();
				await page.getByRole('button', { name: /^retry save read$/i }).click();
				const panel = page.getByRole('dialog', { name: /saves/i });
				await expect.element(panel).toBeVisible();
				// A nonempty store is NOT consent to overwrite: the diagnostic and
				// the founding gate stay closed while the summary lists the save.
				const resume = panel.getByRole('button', { name: /^resume$/i });
				await expect.element(resume).toBeEnabled();
				await expect.element(panel.getByRole('alert')).toBeVisible();
				await expect.element(build).toBeDisabled();

				// The explicit Resume loads the stored game and clears the gate.
				await resume.click();
				await expectRestoredSandbox();
				await panel.getByRole('button', { name: /^close$/i }).click();
				await expect.element(build).toBeEnabled();
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'pauses the restored game at adoption, before the save summary read releases',
		{ timeout: 60_000 },
		async () => {
			const savedSandbox = createNewGame('convenience', 42);
			const base = await sandboxSaveRepository(savedSandbox);
			// The summary read stalls past any tick interval: the controller
			// publishes the restored sandbox BEFORE this read resolves. Explicit
			// delegation — spreading drops the repository's prototype methods.
			const gatedSummaryRepository: SaveRepository = {
				getSummary: () => new Promise<SaveSummary>(() => {}),
				getAutoSave: () => base.getAutoSave(),
				saveAuto: (game) => base.saveAuto(game),
				createManualSlot: (name, game) => base.createManualSlot(name, game),
				overwriteManualSlot: (slotId, name, game) => base.overwriteManualSlot(slotId, name, game),
				loadManualSlot: (slotId) => base.loadManualSlot(slotId),
				deleteManualSlot: (slotId) => base.deleteManualSlot(slotId)
			};
			vi.mocked(createSaveRepository).mockResolvedValue(gatedSummaryRepository);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				// Restored AND paused while the summary read is still pending —
				// the pause must be part of adopting the game, not an after-effect
				// of the summary read, or a stalled store could let the simulation
				// advance and overwrite the restored snapshot.
				await expectRestoredSandbox();
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'confirmed New Game from the world map returns to the retail founding view',
		{ timeout: 120_000 },
		async () => {
			const saveRepository = await sandboxSaveRepository(createNewGame('convenience', 42));
			vi.mocked(createSaveRepository).mockResolvedValue(saveRepository);
			vi.mocked(createScenarioRepository).mockResolvedValue(createScenarioMemoryRepository());

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				const main = page.getByRole('main');
				await expectRestoredSandbox();

				// Walk to the world map before confirming.
				await page.getByRole('button', { name: 'World Map', exact: true }).click();
				await expect.element(main).toHaveAttribute('data-active-map-view', 'world');

				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });
				await panel.getByRole('button', { name: /^new game$/i }).click();
				await panel.getByRole('button', { name: /confirm new game/i }).click();

				// The founding screen is the RETAIL view: the dialog must not
				// close onto the world map with Build still disabled.
				await expect.element(main).toHaveAttribute('data-active-map-view', 'retail');
				await expectFoundingScreen();
				await expect.element(page.getByRole('button', { name: /^build$/i })).toBeEnabled();
			} finally {
				await view.unmount();
			}
		}
	);

	it(
		'cancelling New Game while scenario initialization is pending leaves the scenario winning the view',
		{ timeout: 60_000 },
		async () => {
			const saveRepository = await sandboxSaveRepository(createNewGame('convenience', 42));
			const scenarioRepository = seedActiveScenarioRun();
			const scenarioGate = deferred<ScenarioRepository>();
			vi.mocked(createSaveRepository).mockResolvedValue(saveRepository);
			vi.mocked(createScenarioRepository).mockImplementation(async () => {
				await scenarioGate.promise;
				return scenarioRepository;
			});

			await page.viewport(1280, 800);
			const view = render(RetailSimulationPage);
			try {
				const main = page.getByRole('main');
				await expectRestoredSandbox();

				// Arm and cancel while startup is pending: a cancel issues no
				// explicit sandbox decision, so the persisted scenario must still
				// win the view when initialization resolves.
				await openSaves();
				const panel = page.getByRole('dialog', { name: /saves/i });
				await panel.getByRole('button', { name: /^new game$/i }).click();
				await panel.getByRole('button', { name: /^cancel$/i }).click();
				await panel.getByRole('button', { name: /^close$/i }).click();
				await expectRestoredSandbox();

				scenarioGate.resolve(scenarioRepository);
				await expect.element(main).toHaveAttribute('data-play-mode', 'scenario');
				await expect
					.element(page.getByRole('region', { name: 'Objectives' }))
					.toHaveTextContent('Day 1 of 14');
				// The staged sandbox autosave is untouched by the cancel round.
				expect((await saveRepository.getAutoSave())?.game).toEqual(
					createNewGame('convenience', 42)
				);
			} finally {
				await view.unmount();
			}
		}
	);
});
