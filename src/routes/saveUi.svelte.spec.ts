import '$lib/styles/tokens.css';
import { flushSync } from 'svelte';
import { page } from 'vitest/browser';
import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createNewGame } from '$lib/game/state';
import { createI18n, type I18nBundle } from '$lib/i18n';
import { createBrowserSaveRepository } from '$lib/persistence/browserSaveRepository';
import { createSaveRepository } from '$lib/persistence/saveRepositoryFactory';
import { SaveDataError } from '$lib/persistence/saveCodec';
import { DEFAULT_AUDIO_PREFERENCES } from '$lib/audio/audioPreferences';
import { GameRouteController } from './gameRouteController';
import MapInspectorHost from './MapInspectorHost.svelte';
import ManagementPanelHost from './ManagementPanelHost.svelte';
import { createSaveUi, type SaveUiCommands } from './saveUi.svelte';
import SavePanelHost from './SavePanelHost.svelte';
import RetailSimulationPage from './+page.svelte';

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
vi.mock('./saveUi.svelte', { spy: true });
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
afterEach(() => vi.restoreAllMocks());

function repository() {
	const storage = new Map<string, string>();
	return createBrowserSaveRepository({
		getItem: (key) => storage.get(key) ?? null,
		setItem: (key, value) => void storage.set(key, value),
		removeItem: (key) => void storage.delete(key)
	});
}

it('save UI relocalizes feedback and resets only loaded results', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const repo = repository();
	let game = $state.raw<ReturnType<typeof createNewGame> | null>(null);
	let i18n = $state.raw<I18nBundle>(createI18n('en'));
	const onLoaded = vi.fn();
	const onOpen = vi.fn();
	const playSfx = vi.fn();
	const controller = new GameRouteController({
		createSaveRepository: async () => repo,
		createScenarioRepository: async () => {
			throw new Error('not used');
		},
		resolveScenarioDefinition: () => undefined,
		playSfx,
		onStateChange: (state) => {
			game = state.sandboxGame;
		},
		onSaveSummary: (summary) => ui.acceptSummary(summary)
	});
	const ui = createSaveUi({
		getGame: () => game,
		getI18n: () => i18n,
		getPlayMode: () => 'sandbox',
		commands: controller,
		playSfx,
		onOpen,
		onLoaded,
		onNewGame: () => {}
	});
	const view = render(SavePanelHost, {
		ui,
		get game() {
			return game;
		},
		get i18n() {
			return i18n;
		}
	});
	try {
		await ui.initialize();
		controller.loadSandboxGame(createNewGame('convenience', 71));
		ui.open();
		expect(onOpen).toHaveBeenCalledTimes(1);
		await ui.saveManualSlot('Live');
		await expect.element(page.getByRole('status')).toHaveTextContent('Saved Live');
		ui.acceptAutoSave({ ...ui.manualSlots[0], day: 1234 });
		await expect.element(page.getByRole('status')).toHaveTextContent('Auto-saved day 1,234');
		flushSync(() => {
			const next = createI18n('ja');
			i18n = { ...next, format: { ...next.format, integer: (value) => `DAY-${value}` } };
		});
		await expect.element(page.getByRole('status')).toHaveTextContent('DAY-1234');
		expect(page.getByRole('status').element().textContent).not.toContain('Auto-saved');
		ui.close();
		ui.acceptAutoSaveError(new Error('hidden error'));
		ui.open();
		// open() clears stale feedback asynchronously, after the summary
		// refresh confirmed the store is readable again.
		await expect.poll(() => ui.error).toBeNull();
		await ui.loadManualSlot(ui.manualSlots[0].id);
		expect(onLoaded).toHaveBeenCalledTimes(1);
	} finally {
		await view.unmount();
	}
});

for (const operation of ['auto', 'manual'] as const) {
	for (const outcome of ['loaded', 'missing', 'unavailable', 'throw'] as const) {
		it(`${operation} ${outcome} preserves the mounted route except for successful load reset`, async () => {
			const repo = repository();
			const game = createNewGame('convenience', 71);
			await repo.saveAuto(game);
			const slot = await repo.createManualSlot('Existing', game);
			vi.mocked(createSaveRepository).mockResolvedValue(repo);
			const log = vi.spyOn(console, 'error').mockImplementation(() => {});
			const view = render(RetailSimulationPage);
			try {
				await page.getByRole('button', { name: /^menu$/i }).click();
				await page.getByRole('button', { name: /^saves$/i }).click();
				const ui = vi.mocked(createSaveUi).mock.results.at(-1)!.value;
				const options = vi.mocked(createSaveUi).mock.calls.at(-1)![0];
				await ui.resumeAutoSave();
				ui.close();
				await page.getByTestId('opening-guidance-dismiss').click();
				const controller = options.commands as GameRouteController;
				controller.selectReadOnlyTile('retail', game.stores[0].tileId);
				await expect.element(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();
				// A running clock must stay running on unsuccessful loads.
				await page.getByRole('button', { name: /^resume$/i }).click();
				const onLoaded = vi.spyOn(options, 'onLoaded');
				const load = vi.spyOn(
					controller,
					operation === 'auto' ? 'resumeAutoSave' : 'loadManualSave'
				);
				if (outcome === 'throw') load.mockRejectedValueOnce(new Error('load boom'));
				else load.mockResolvedValueOnce(outcome);
				await (operation === 'auto' ? ui.resumeAutoSave() : ui.loadManualSlot(slot.id));
				if (outcome === 'loaded') {
					expect(onLoaded).toHaveBeenCalledTimes(1);
					await expect
						.element(page.getByRole('dialog', { name: /tile details/i }))
						.not.toBeInTheDocument();
					await expect.element(page.getByTestId('opening-guidance')).toBeVisible();
					await expect
						.element(page.getByRole('main'))
						.toHaveAttribute('data-simulation-paused', 'true');
				} else {
					expect(onLoaded).not.toHaveBeenCalled();
					await expect.element(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();
					await expect.element(page.getByTestId('opening-guidance')).not.toBeInTheDocument();
					await expect
						.element(page.getByRole('main'))
						.toHaveAttribute('data-simulation-paused', 'false');
					if (outcome === 'throw')
						expect(log).toHaveBeenCalledWith(
							'Save operation failed:',
							expect.objectContaining({ message: 'load boom' })
						);
				}
			} finally {
				await view.unmount();
			}
		});
	}
}

it('opening saves hides management without its stronger close cleanup', async () => {
	vi.mocked(createSaveRepository).mockResolvedValue(repository());
	const view = render(RetailSimulationPage);
	try {
		await page.getByRole('button', { name: /^menu$/i }).click();
		await page.getByRole('button', { name: /^saves$/i }).click();
		const ui = vi.mocked(createSaveUi).mock.results.at(-1)!.value;
		const options = vi.mocked(createSaveUi).mock.calls.at(-1)![0];
		const onLoaded = vi.spyOn(options, 'onLoaded');
		ui.close();
		flushSync(() => {
			vi.mocked(MapInspectorHost).mock.calls.at(-1)![1].onManageLogisticsRoute!('retained-route');
		});
		const panel = vi.mocked(ManagementPanelHost).mock.calls.at(-1)![1];
		expect(panel.ui.focusedLogisticsRouteId).toBe('retained-route');
		flushSync(() => ui.open());
		await expect.element(page.getByRole('dialog', { name: /saves/i })).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: /supply/i })).not.toBeInTheDocument();
		// The owner keeps the logistics focus even while the host is hidden.
		expect(panel.ui.focusedLogisticsRouteId).toBe('retained-route');
		expect(onLoaded).not.toHaveBeenCalled();
	} finally {
		await view.unmount();
	}
});

it('save observers map errors without losing live localization', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	let i18n = $state.raw(createI18n('en'));
	const controller = new GameRouteController({
		createSaveRepository: async () => repository(),
		createScenarioRepository: async () => {
			throw new Error('not used');
		},
		resolveScenarioDefinition: () => undefined,
		playSfx: () => {}
	});
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		getPlayMode: () => 'sandbox',
		commands: controller,
		playSfx: () => {},
		onOpen: () => {},
		onLoaded: () => {},
		onNewGame: () => {}
	});
	for (const code of ['storage-unavailable', 'slot-not-found', 'corrupt'] as const) {
		ui.acceptAutoSaveError(new SaveDataError('bad save', code));
		expect(ui.error).toBeTruthy();
		expect(ui.status).toBe('');
	}
	const english = ui.error;
	i18n = createI18n('ja');
	expect(ui.error).not.toBe(english);
	expect(log).toHaveBeenCalledTimes(3);
	await ui.saveManualSlot('No game');
	await ui.deleteManualSlot('not ready');
	expect(ui.manualSlots).toEqual([]);
});

it('initialize surfaces errors and unknown manual slots fall back to the slot id name', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const i18n = createI18n('en');
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {
			throw new Error('boom');
		}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead: vi.fn(async () => 'empty' as const),
		sandboxSaveRead: 'resolved' as const
	};
	const onLoaded = vi.fn();
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded,
		onNewGame: () => {}
	});

	await ui.initialize();
	expect(ui.error).toBeTruthy();
	expect(log).toHaveBeenCalled();

	await ui.loadManualSlot('ghost-slot');
	expect(onLoaded).toHaveBeenCalledTimes(1);
	expect(ui.status).toBe(i18n.t('route.save.loadedManualSlot', { name: 'ghost-slot' }));
});

it('dropped auto and manual loads stay silent and do not reset the route', async () => {
	const i18n = createI18n('en');
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'dropped' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'dropped' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead: vi.fn(async () => 'empty' as const),
		sandboxSaveRead: 'resolved' as const
	};
	const onLoaded = vi.fn();
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded,
		onNewGame: () => {}
	});

	await ui.resumeAutoSave();
	expect(onLoaded).not.toHaveBeenCalled();
	expect(ui.status).toBe('');
	expect(ui.error).toBeNull();

	await ui.loadManualSlot('slot-1');
	expect(onLoaded).not.toHaveBeenCalled();
	expect(ui.status).toBe('');
	expect(ui.error).toBeNull();
});

it('save panel buttons reach the session', async () => {
	const i18n = createI18n('en');
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead: vi.fn(async () => 'empty' as const),
		sandboxSaveRead: 'resolved' as const
	};
	const onLoaded = vi.fn();
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded,
		onNewGame: () => {}
	});
	const view = render(SavePanelHost, { ui, game: null, i18n });
	try {
		await ui.initialize();
		ui.open();
		ui.acceptSummary({
			autoSave: null,
			manualSlots: [
				{
					id: 'slot-1',
					name: 'Live',
					kind: 'manual',
					updatedAt: '2026-08-01T00:00:00Z',
					day: 3,
					cash: 1_000,
					storeCount: 1,
					activeCityId: 'harbor-city'
				}
			],
			diagnostics: []
		});

		await page.getByRole('button', { name: i18n.t('savePanel.load') }).click();
		expect(commands.loadManualSave).toHaveBeenCalledWith('slot-1');
		expect(onLoaded).toHaveBeenCalledOnce();

		await page.getByRole('button', { name: i18n.t('savePanel.close') }).click();
		expect(ui.isOpen).toBe(false);
	} finally {
		await view.unmount();
	}
});

it('opening Saves keeps the startup diagnostic until the save read resolves', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const i18n = createI18n('en');
	let saveRead = $state<'unresolved' | 'resolved' | 'failed'>('failed');
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {
			throw new Error('storage read failed');
		}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead: vi.fn(async () => 'empty' as const),
		get sandboxSaveRead() {
			return saveRead;
		}
	};
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded: () => {},
		onNewGame: () => {}
	});
	const view = render(SavePanelHost, { ui, game: null, i18n });
	try {
		// Startup read failure publishes the diagnostic.
		await ui.initialize();
		expect(ui.error).toBeTruthy();

		// Opening Saves refreshes the summary, but with an unresolved/failed
		// read the refresh is a no-op or fails again — the diagnostic the
		// player already saw must not be erased before any explanation exists.
		ui.open();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(ui.error).toBeTruthy();

		// Once the read resolves (e.g. the panel autosave Resume healed it),
		// a fresh open clears the stale feedback.
		saveRead = 'resolved';
		ui.close();
		ui.open();
		await expect.poll(() => ui.error).toBeNull();
	} finally {
		log.mockRestore();
		await view.unmount();
	}
});

it('new game confirm reaches the session once, cancel never does, and an active challenge disables the action', async () => {
	const i18n = createI18n('en');
	let playMode = $state<'sandbox' | 'scenario'>('sandbox');
	let game = $state.raw<ReturnType<typeof createNewGame> | null>(createNewGame('convenience', 71));
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead: vi.fn(async () => 'empty' as const),
		sandboxSaveRead: 'resolved' as const
	};
	const onLoaded = vi.fn();
	const onNewGame = vi.fn();
	const ui = createSaveUi({
		getGame: () => game,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => playMode,
		playSfx: () => {},
		onOpen: () => {},
		onLoaded,
		onNewGame
	});
	const view = render(SavePanelHost, {
		ui,
		get game() {
			return game;
		},
		i18n
	});
	try {
		ui.open();
		const newGameButton = page.getByRole('button', { name: i18n.t('savePanel.newGame') });
		const section = page.getByRole('region', { name: i18n.t('savePanel.newGameSection') });
		await expect.element(section).toHaveTextContent(i18n.t('savePanel.newGameHint'));

		// An active challenge disables the action.
		flushSync(() => {
			playMode = 'scenario';
		});
		await expect.element(newGameButton).toBeDisabled();
		flushSync(() => {
			playMode = 'sandbox';
		});
		// No current game also disables it (founding screen has nothing to clear).
		flushSync(() => {
			game = null;
		});
		await expect.element(newGameButton).toBeDisabled();
		flushSync(() => {
			game = createNewGame('convenience', 71);
		});
		await expect.element(newGameButton).toBeEnabled();

		// Cancel is a no-op: no command, no view reset, panel stays open.
		await newGameButton.click();
		await page.getByRole('button', { name: i18n.t('savePanel.cancelNewGame') }).click();
		expect(commands.startNewSandboxGame).not.toHaveBeenCalled();
		expect(onNewGame).not.toHaveBeenCalled();
		expect(ui.isOpen).toBe(true);

		// Confirm clears memory through the session, resets the view to the
		// founding screen (New Game's own reset, not the shared load reset)
		// and closes the panel so the founding screen is visible.
		await newGameButton.click();
		await page.getByRole('button', { name: i18n.t('savePanel.confirmNewGame') }).click();
		expect(commands.startNewSandboxGame).toHaveBeenCalledTimes(1);
		expect(onNewGame).toHaveBeenCalledTimes(1);
		expect(onLoaded).not.toHaveBeenCalled();
		expect(ui.isOpen).toBe(false);
	} finally {
		await view.unmount();
	}
});

it('opening Saves retries an unresolved startup read and clears healed diagnostics', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const i18n = createI18n('en');
	let saveRead = $state<'unresolved' | 'resolved' | 'failed'>('failed');
	// The safe retry heals the gate (successful EMPTY read) while open runs.
	const retrySandboxSaveRead = vi.fn(async () => {
		saveRead = 'resolved';
		return 'empty' as const;
	});
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {
			throw new Error('storage read failed');
		}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead,
		get sandboxSaveRead() {
			return saveRead;
		}
	};
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded: () => {},
		onNewGame: () => {}
	});
	const view = render(SavePanelHost, { ui, game: null, i18n });
	try {
		await ui.initialize();
		expect(ui.error).toBeTruthy();

		// Opening Saves retries the failed read; the healed (resolved) gate
		// lets the stale startup diagnostic clear.
		ui.open();
		await expect.poll(() => ui.error).toBeNull();
		expect(retrySandboxSaveRead).toHaveBeenCalledTimes(1);

		// A resolved gate is not retried again on the next open.
		ui.close();
		ui.open();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(retrySandboxSaveRead).toHaveBeenCalledTimes(1);
	} finally {
		log.mockRestore();
		await view.unmount();
	}
});

it('a retry that stays failed keeps the startup diagnostic visible', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const i18n = createI18n('en');
	const saveRead = $state<'unresolved' | 'resolved' | 'failed'>('failed');
	// Storage is still broken: the retry cannot resolve the gate.
	const retrySandboxSaveRead = vi.fn(async () => 'failed' as const);
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {
			throw new Error('storage read failed');
		}),
		refreshSaveSummary: vi.fn(async () => {}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead,
		get sandboxSaveRead() {
			return saveRead;
		}
	};
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded: () => {},
		onNewGame: () => {}
	});
	const view = render(SavePanelHost, { ui, game: null, i18n });
	try {
		await ui.initialize();
		expect(ui.error).toBeTruthy();

		ui.open();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(retrySandboxSaveRead).toHaveBeenCalledTimes(1);
		// The gate stayed closed, so the explanation stays visible.
		expect(ui.error).toBeTruthy();
	} finally {
		log.mockRestore();
		await view.unmount();
	}
});

it('feedback recorded while the open summary refresh is pending survives the late clear', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	const i18n = createI18n('en');
	let releaseSummary!: () => void;
	const summaryGate = new Promise<void>((resolve) => {
		releaseSummary = resolve;
	});
	const commands: SaveUiCommands = {
		initializeSaves: vi.fn(async () => {}),
		refreshSaveSummary: vi.fn(async () => {
			await summaryGate;
		}),
		resumeAutoSave: vi.fn(async () => 'missing' as const),
		saveManualSlot: vi.fn(async () => null),
		loadManualSave: vi.fn(async () => 'loaded' as const),
		deleteManualSlot: vi.fn(async () => true),
		startNewSandboxGame: vi.fn(() => {}),
		retrySandboxSaveRead: vi.fn(async () => 'empty' as const),
		sandboxSaveRead: 'resolved' as const
	};
	const ui = createSaveUi({
		getGame: () => null,
		getI18n: () => i18n,
		commands,
		getPlayMode: () => 'sandbox',
		playSfx: () => {},
		onOpen: () => {},
		onLoaded: () => {},
		onNewGame: () => {}
	});
	const view = render(SavePanelHost, { ui, game: null, i18n });
	try {
		await ui.initialize();
		ui.open();
		// A newer feedback lands while the summary read is still pending.
		ui.acceptAutoSaveError(new Error('late failure'));
		releaseSummary();
		await new Promise((resolve) => setTimeout(resolve, 0));
		// The open's late clear must not wipe the newer feedback.
		expect(ui.error).toBeTruthy();
		expect(log).toHaveBeenCalledWith(
			'Save operation failed:',
			expect.objectContaining({ message: 'late failure' })
		);
	} finally {
		log.mockRestore();
		await view.unmount();
	}
});
