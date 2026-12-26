import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DestinationEntry } from '$lib/game/navigation';
import type { MapViewId } from '$lib/game/mapViewKeepAlive';
import { createStoreDetailFocus } from './storeDetailFocus.svelte';
import { createRouteKeyboard, type RouteSelectionKind } from './routeKeyboard';
import { selectOverlayGates, type OverlayId, type OverlaySnapshot } from './routeOverlays';

interface OwnerFlags {
	finance: boolean;
	financePending: boolean;
	save: boolean;
	catalog: boolean;
	results: boolean;
	cheatSheet: boolean;
	gameMenu: boolean;
	goals: boolean;
	events: boolean;
	buildMenu: boolean;
	management: boolean;
	storeDetail: boolean;
	placementActive: boolean;
	railActive: boolean;
}

const ALL_SELECTIONS = {
	worldCity: true,
	retailTile: true,
	industryTile: true,
	logisticsRoute: true
};

type VoidSpy = ReturnType<typeof vi.fn<() => void>>;
type DestinationSpy = ReturnType<typeof vi.fn<(entry: DestinationEntry) => void>>;
type ViewSpy = ReturnType<typeof vi.fn<(view: MapViewId) => void>>;

interface KeyboardHarness {
	owners: OwnerFlags;
	selected: {
		worldCity: boolean;
		retailTile: boolean;
		industryTile: boolean;
		logisticsRoute: boolean;
	};
	spies: {
		unlockAudio: VoidSpy;
		toggleCheatSheet: VoidSpy;
		openGameMenu: VoidSpy;
		cancelConstruction: VoidSpy;
		toggleDestination: DestinationSpy;
		togglePause: VoidSpy;
		showView: ViewSpy;
		openBuildMenu: VoidSpy;
		hideBuildMenu: VoidSpy;
		closeBuildMenuWithSfx: VoidSpy;
		cancelRailStep: VoidSpy;
		dismissFinance: VoidSpy;
	};
	closeOverlayCalls: OverlayId[];
	clearSelectionCalls: RouteSelectionKind[];
	storeDetailFocus: ReturnType<typeof createStoreDetailFocus>;
	snapshotSpy: ReturnType<typeof vi.fn<() => OverlaySnapshot>>;
	canvas: HTMLDivElement;
	input: HTMLInputElement;
	select: HTMLSelectElement;
	button: HTMLButtonElement;
	focusedLogisticsRouteId(): string | null;
	setFocusedLogisticsRoute(routeId: string | null): void;
	setHasGame(hasGame: boolean): void;
	setMode(mode: 'sandbox' | 'scenario'): void;
	setActiveMapView(view: MapViewId): void;
	snapshot(): OverlaySnapshot;
	press(key: string, target?: HTMLElement, init?: KeyboardEventInit): KeyboardEvent;
	cleanup(): void;
}

const mounted: KeyboardHarness[] = [];

function mountKeyboardHarness(
	initial: Partial<OwnerFlags> = {},
	initialSelection: KeyboardHarness['selected'] = {
		worldCity: false,
		retailTile: false,
		industryTile: false,
		logisticsRoute: false
	}
): KeyboardHarness {
	const owners: OwnerFlags = {
		finance: false,
		financePending: false,
		save: false,
		catalog: false,
		results: false,
		cheatSheet: false,
		gameMenu: false,
		goals: false,
		events: false,
		buildMenu: false,
		management: false,
		storeDetail: false,
		placementActive: false,
		railActive: false,
		...initial
	};
	const selected = { ...initialSelection };
	let activeMapView: MapViewId = 'retail';
	let hasGame = true;
	let mode: 'sandbox' | 'scenario' = 'sandbox';
	let focusedLogisticsRouteId: string | null = null;

	const storeDetailFocus = createStoreDetailFocus(() => selected.retailTile);

	const spies: KeyboardHarness['spies'] = {
		unlockAudio: vi.fn<() => void>(),
		toggleCheatSheet: vi.fn<() => void>(),
		openGameMenu: vi.fn<() => void>(),
		cancelConstruction: vi.fn<() => void>(),
		toggleDestination: vi.fn<(entry: DestinationEntry) => void>(),
		togglePause: vi.fn<() => void>(),
		showView: vi.fn<(view: MapViewId) => void>(),
		openBuildMenu: vi.fn<() => void>(),
		hideBuildMenu: vi.fn<() => void>(),
		closeBuildMenuWithSfx: vi.fn<() => void>(),
		cancelRailStep: vi.fn<() => void>(),
		dismissFinance: vi.fn<() => void>()
	};
	const closeOverlayCalls: OverlayId[] = [];
	const clearSelectionCalls: RouteSelectionKind[] = [];

	function snapshot(): OverlaySnapshot {
		const openOverlays = new Set<OverlayId>();
		if (owners.finance) openOverlays.add('finance-review');
		if (owners.save) openOverlays.add('save-panel');
		if (owners.catalog) openOverlays.add('scenario-catalog');
		if (owners.results) openOverlays.add('scenario-results');
		if (owners.cheatSheet) openOverlays.add('cheat-sheet');
		if (owners.gameMenu) openOverlays.add('game-menu');
		if (owners.goals) openOverlays.add('goals');
		if (owners.events) openOverlays.add('events');
		if (owners.management) openOverlays.add('management-panel');
		if (owners.buildMenu) openOverlays.add('build-menu');
		if (owners.storeDetail) openOverlays.add('store-detail');
		return {
			openOverlays,
			isPlacementActive: owners.placementActive,
			isRailBuildActive: owners.railActive,
			isFinanceReviewPending: owners.financePending,
			selected: { ...selected },
			allowMenuFallback: false
		};
	}

	function closeOverlay(id: OverlayId): void {
		closeOverlayCalls.push(id);
		switch (id) {
			case 'save-panel':
				owners.save = false;
				break;
			case 'cheat-sheet':
				owners.cheatSheet = false;
				break;
			case 'game-menu':
				owners.gameMenu = false;
				break;
			case 'goals':
				owners.goals = false;
				break;
			case 'events':
				owners.events = false;
				break;
			case 'management-panel':
				owners.management = false;
				break;
			case 'build-menu':
				spies.hideBuildMenu();
				owners.buildMenu = false;
				break;
			case 'store-detail':
				storeDetailFocus.close();
				owners.storeDetail = false;
				break;
			case 'finance-review':
			case 'scenario-catalog':
			case 'scenario-results':
				break;
		}
	}

	function clearSelection(kind: RouteSelectionKind): void {
		clearSelectionCalls.push(kind);
		selected[kind] = false;
		if (kind !== 'logisticsRoute') selected.logisticsRoute = false;
		focusedLogisticsRouteId = null;
	}

	const canvas = document.createElement('div');
	canvas.addEventListener('keydown', (event) => {
		if (event.key === 'Escape' && selectOverlayGates(snapshot()).railKeyboardEnabled) {
			spies.cancelRailStep();
		}
	});
	canvas.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		spies.cancelRailStep();
	});

	function financeCapture(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || !owners.finance) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (!owners.financePending) spies.dismissFinance();
	}
	window.addEventListener('keydown', financeCapture, true);

	const snapshotSpy = vi.fn<() => OverlaySnapshot>(snapshot);

	const keyboard = createRouteKeyboard({
		getOverlaySnapshot: snapshotSpy,
		getBlocksShortcuts: () => selectOverlayGates(snapshot()).blocksShortcuts,
		getOpenModalDestination: () => (owners.goals ? 'goals' : owners.events ? 'events' : null),
		getActiveMapView: () => activeMapView,
		getHasGame: () => hasGame,
		getMode: () => mode,
		unlockAudio: spies.unlockAudio,
		toggleCheatSheet: () => {
			spies.toggleCheatSheet();
			owners.cheatSheet = !owners.cheatSheet;
		},
		closeOverlay,
		cancelConstruction: () => {
			spies.cancelConstruction();
			owners.placementActive = false;
		},
		clearSelection,
		openGameMenu: () => {
			spies.openGameMenu();
			owners.gameMenu = true;
		},
		toggleBuild: () => {
			if (owners.buildMenu) {
				spies.closeBuildMenuWithSfx();
				owners.buildMenu = false;
			} else {
				spies.openBuildMenu();
				owners.buildMenu = true;
			}
		},
		toggleDestination: (entry) => {
			spies.toggleDestination(entry);
		},
		togglePause: spies.togglePause,
		showView: (view) => {
			spies.showView(view);
			activeMapView = view;
		}
	});
	window.addEventListener('keydown', keyboard.handleKeydown);

	const input = document.createElement('input');
	const select = document.createElement('select');
	const button = document.createElement('button');
	button.type = 'button';
	document.body.append(canvas, input, select, button);

	function press(
		key: string,
		target: HTMLElement = document.body,
		init: KeyboardEventInit = {}
	): KeyboardEvent {
		const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
		target.dispatchEvent(event);
		return event;
	}

	function cleanup(): void {
		window.removeEventListener('keydown', keyboard.handleKeydown);
		window.removeEventListener('keydown', financeCapture, true);
		canvas.remove();
		input.remove();
		select.remove();
		button.remove();
	}

	const harness: KeyboardHarness = {
		owners,
		selected,
		spies,
		closeOverlayCalls,
		clearSelectionCalls,
		storeDetailFocus,
		snapshotSpy,
		canvas,
		input,
		select,
		button,
		focusedLogisticsRouteId: () => focusedLogisticsRouteId,
		setFocusedLogisticsRoute: (routeId) => (focusedLogisticsRouteId = routeId),
		setHasGame: (value) => (hasGame = value),
		setMode: (value) => (mode = value),
		setActiveMapView: (value) => (activeMapView = value),
		snapshot,
		press,
		cleanup
	};
	mounted.push(harness);
	return harness;
}

function withOpenModal(h: KeyboardHarness, modal: 'goals' | 'events'): void {
	h.owners[modal] = true;
}

describe('route keyboard adapter', () => {
	afterEach(() => {
		for (const harness of mounted) harness.cleanup();
		mounted.length = 0;
		document.body.replaceChildren();
	});

	it('toggles the cheat sheet for bare ? and locks typing targets and other modals out', () => {
		const h = mountKeyboardHarness();
		expect(h.press('?').defaultPrevented).toBe(true);
		expect(h.spies.toggleCheatSheet).toHaveBeenCalledTimes(1);
		expect(h.spies.unlockAudio).toHaveBeenCalledTimes(1);

		expect(h.press('?', h.input).defaultPrevented).toBe(false);
		expect(h.spies.toggleCheatSheet).toHaveBeenCalledTimes(1);

		expect(h.press('?').defaultPrevented).toBe(true);
		expect(h.spies.toggleCheatSheet).toHaveBeenCalledTimes(2);

		h.owners.save = true;
		expect(h.press('?').defaultPrevented).toBe(false);
		expect(h.spies.toggleCheatSheet).toHaveBeenCalledTimes(2);

		h.owners.cheatSheet = true;
		expect(h.press('?').defaultPrevented).toBe(true);
		expect(h.spies.toggleCheatSheet).toHaveBeenCalledTimes(3);

		expect(h.press('?', document.body, { metaKey: true }).defaultPrevented).toBe(false);
		expect(h.spies.toggleCheatSheet).toHaveBeenCalledTimes(3);
	});

	it('leaves Cmd/Ctrl/Alt combinations to the browser', () => {
		const h = mountKeyboardHarness();
		for (const modifier of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) {
			expect(h.press('o', document.body, modifier).defaultPrevented).toBe(false);
		}
		expect(h.spies.toggleDestination).not.toHaveBeenCalled();

		expect(h.press('o', document.body, { shiftKey: true }).defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenCalledWith({ destination: 'goals', tab: null });

		h.press('Escape', document.body, { ctrlKey: true });
		expect(h.spies.openGameMenu).not.toHaveBeenCalled();
	});

	it('maps every shortcut letter and resolves O to daily before founding or in a challenge', () => {
		const h = mountKeyboardHarness();
		for (const [key, entry] of [
			['t', { destination: 'stores', tab: 'stores' }],
			['p', { destination: 'stores', tab: 'rules' }],
			['h', { destination: 'staff', tab: 'staff' }],
			['g', { destination: 'supply', tab: 'chains' }],
			['l', { destination: 'supply', tab: 'routes' }],
			['r', { destination: 'money', tab: 'reports' }],
			['f', { destination: 'money', tab: 'finance' }],
			['c', { destination: 'events', tab: null }]
		] as const) {
			h.spies.toggleDestination.mockClear();
			expect(h.press(key).defaultPrevented).toBe(true);
			expect(h.spies.toggleDestination).toHaveBeenLastCalledWith(entry);
		}
		h.spies.toggleDestination.mockClear();
		expect(h.press('o').defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenLastCalledWith({ destination: 'goals', tab: null });

		h.setHasGame(false);
		h.spies.toggleDestination.mockClear();
		expect(h.press('o').defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenLastCalledWith({
			destination: 'money',
			tab: 'daily'
		});

		h.setHasGame(true);
		h.setMode('scenario');
		h.spies.toggleDestination.mockClear();
		expect(h.press('o').defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenLastCalledWith({
			destination: 'money',
			tab: 'daily'
		});
	});

	it('allows only the open modal its own letter to toggle', () => {
		const h = mountKeyboardHarness();
		withOpenModal(h, 'goals');
		expect(h.press('o').defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenLastCalledWith({ destination: 'goals', tab: null });
		h.spies.toggleDestination.mockClear();
		expect(h.press('c').defaultPrevented).toBe(false);
		expect(h.spies.toggleDestination).not.toHaveBeenCalled();
		expect(h.press('b').defaultPrevented).toBe(false);
		expect(h.press('1').defaultPrevented).toBe(false);
		expect(h.press(' ').defaultPrevented).toBe(false);
		expect(h.press('o', h.input).defaultPrevented).toBe(false);

		h.owners.goals = false;
		withOpenModal(h, 'events');
		expect(h.press('c').defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenLastCalledWith({
			destination: 'events',
			tab: null
		});
		h.spies.toggleDestination.mockClear();
		expect(h.press('o').defaultPrevented).toBe(false);
		expect(h.spies.toggleDestination).not.toHaveBeenCalled();
	});

	it('ignores mnemonics from typing targets and Space from interactive controls', () => {
		const h = mountKeyboardHarness();
		expect(h.press('o', h.input).defaultPrevented).toBe(false);
		expect(h.spies.toggleDestination).not.toHaveBeenCalled();

		expect(h.press(' ', h.button).defaultPrevented).toBe(false);
		expect(h.spies.togglePause).not.toHaveBeenCalled();

		expect(h.press('o', h.button).defaultPrevented).toBe(true);
		expect(h.spies.toggleDestination).toHaveBeenCalledWith({ destination: 'goals', tab: null });

		expect(h.press(' ').defaultPrevented).toBe(true);
		expect(h.spies.togglePause).toHaveBeenCalledTimes(1);
		h.setHasGame(false);
		expect(h.press(' ').defaultPrevented).toBe(false);
		expect(h.spies.togglePause).toHaveBeenCalledTimes(1);
	});

	it('keeps the Escape menu fallback out of typing targets and modifiers', () => {
		const h = mountKeyboardHarness();
		h.press('Escape', h.input);
		expect(h.spies.openGameMenu).not.toHaveBeenCalled();
		h.press('Escape', document.body, { metaKey: true });
		expect(h.spies.openGameMenu).not.toHaveBeenCalled();

		h.press('Escape');
		expect(h.spies.openGameMenu).toHaveBeenCalledTimes(1);

		h.owners.cheatSheet = true;
		h.press('Escape', h.input);
		expect(h.closeOverlayCalls).toEqual(['cheat-sheet']);
	});

	it('walks the new Escape order: modal, rail/placement, dock, store detail, selection, menu', () => {
		const h = mountKeyboardHarness(
			{
				save: true,
				cheatSheet: true,
				gameMenu: true,
				goals: true,
				events: true,
				buildMenu: true,
				management: true,
				storeDetail: true,
				railActive: true,
				placementActive: true
			},
			{ ...ALL_SELECTIONS }
		);

		const modalOrder: OverlayId[] = ['save-panel', 'cheat-sheet', 'game-menu', 'goals', 'events'];
		for (const overlay of modalOrder) {
			h.press('Escape');
			expect(h.closeOverlayCalls).toEqual([overlay]);
			h.closeOverlayCalls.length = 0;
		}

		// Active rail owns the next Escape on the canvas; the page leaves it alone.
		h.press('Escape');
		expect(h.closeOverlayCalls).toEqual([]);
		expect(h.spies.cancelConstruction).not.toHaveBeenCalled();

		// Placement follows the rail.
		h.owners.railActive = false;
		h.press('Escape');
		expect(h.spies.cancelConstruction).toHaveBeenCalledTimes(1);
		h.owners.placementActive = false;

		// Drawer/tray follows placement: build-menu, then management-panel.
		h.press('Escape');
		expect(h.closeOverlayCalls).toEqual(['build-menu']);
		h.closeOverlayCalls.length = 0;
		h.press('Escape');
		expect(h.closeOverlayCalls).toEqual(['management-panel']);
		h.closeOverlayCalls.length = 0;

		// Store detail closes before the selection clear.
		h.press('Escape');
		expect(h.closeOverlayCalls).toEqual(['store-detail']);
		h.closeOverlayCalls.length = 0;

		// Selections clear in order; the paired logistics clear folds in.
		h.press('Escape');
		expect(h.clearSelectionCalls).toEqual(['worldCity']);
		expect(h.selected).toEqual({
			worldCity: false,
			retailTile: true,
			industryTile: true,
			logisticsRoute: false
		});
		expect(h.focusedLogisticsRouteId()).toBeNull();
		h.press('Escape');
		expect(h.clearSelectionCalls).toEqual(['worldCity', 'retailTile']);
		h.press('Escape');
		expect(h.clearSelectionCalls).toEqual(['worldCity', 'retailTile', 'industryTile']);

		// logisticsRoute was pair-cleared, so the next Escape falls back to the menu.
		h.press('Escape');
		expect(h.spies.openGameMenu).toHaveBeenCalledTimes(1);
	});

	it('stops handled Escape events before a later window listener (the Phaser cancel-build key)', () => {
		const h = mountKeyboardHarness({ gameMenu: true, railActive: true });
		let laterListenerEscapes = 0;
		const laterListener = (event: KeyboardEvent) => {
			if (event.key === 'Escape') laterListenerEscapes += 1;
		};
		window.addEventListener('keydown', laterListener);
		try {
			// Closing the modal consumes the press: the rail stays armed.
			h.press('Escape');
			expect(h.closeOverlayCalls).toEqual(['game-menu']);
			expect(laterListenerEscapes).toBe(0);
			expect(h.owners.railActive).toBe(true);

			// With no modal open, the rail owns Escape and later listeners see it.
			h.press('Escape');
			expect(laterListenerEscapes).toBe(1);
		} finally {
			window.removeEventListener('keydown', laterListener);
		}
	});

	it('blocks finance dismissal while its confirmation is pending', () => {
		const h = mountKeyboardHarness({ finance: true, financePending: true });
		h.press('Escape');
		expect(h.spies.dismissFinance).not.toHaveBeenCalled();
		expect(h.closeOverlayCalls).toEqual([]);
		expect(h.spies.cancelConstruction).not.toHaveBeenCalled();

		h.owners.financePending = false;
		h.press('Escape');
		expect(h.spies.dismissFinance).toHaveBeenCalledTimes(1);
	});

	it('leaves catalog and results Escape ownership to their dialogs', () => {
		for (const owner of ['catalog', 'results'] as const) {
			const h = mountKeyboardHarness({ [owner]: true });
			h.press('Escape');
			expect(h.closeOverlayCalls).toEqual([]);
			expect(h.clearSelectionCalls).toEqual([]);
			expect(h.spies.openGameMenu).not.toHaveBeenCalled();
			h.cleanup();
			mounted.pop();
		}
	});

	it('keeps Space and view digits working with a drawer or tray open', () => {
		const h = mountKeyboardHarness({ management: true, buildMenu: true });
		h.press('h');
		expect(h.spies.toggleDestination).toHaveBeenCalledWith({
			destination: 'staff',
			tab: 'staff'
		});
		h.press('1');
		expect(h.spies.showView).toHaveBeenCalledWith('retail');
		h.press(' ');
		expect(h.spies.togglePause).toHaveBeenCalledTimes(1);
		expect(h.press('b').defaultPrevented).toBe(true);
	});

	it('cancels placement on Escape while the map keeps running', () => {
		const h = mountKeyboardHarness({ placementActive: true });
		expect(selectOverlayGates(h.snapshot()).isMapPaused).toBe(false);
		expect(h.press('b').defaultPrevented).toBe(false);
		expect(h.spies.openBuildMenu).not.toHaveBeenCalled();
		h.press('Escape');
		expect(h.spies.cancelConstruction).toHaveBeenCalledTimes(1);
		expect(h.closeOverlayCalls).toEqual([]);
	});

	it('keeps view shortcuts available on the world map where Build is disabled', () => {
		const h = mountKeyboardHarness();
		h.press('3');
		expect(h.spies.showView).toHaveBeenCalledWith('world');
		expect(h.press('b').defaultPrevented).toBe(false);
		expect(h.spies.openBuildMenu).not.toHaveBeenCalled();
		h.press('1');
		expect(h.spies.showView).toHaveBeenCalledWith('retail');
	});

	it('targets post-initialization owner changes at dispatch time', () => {
		const h = mountKeyboardHarness();
		h.owners.storeDetail = true;
		h.selected.retailTile = true;
		h.storeDetailFocus.openDirect('pantry');
		expect(h.storeDetailFocus.focusedProductId).toBe('pantry');

		h.press('Escape');
		expect(h.closeOverlayCalls).toEqual(['store-detail']);
		expect(h.storeDetailFocus.isOpen).toBe(false);
		expect(h.storeDetailFocus.focusedProductId).toBeNull();

		h.press('Escape');
		expect(h.clearSelectionCalls).toEqual(['retailTile']);
	});

	it('clears the management logistics focus with the logistics selection', () => {
		const h = mountKeyboardHarness();
		h.selected.logisticsRoute = true;
		h.setFocusedLogisticsRoute('route-9');

		h.press('Escape');
		expect(h.clearSelectionCalls).toEqual(['logisticsRoute']);
		expect(h.selected.logisticsRoute).toBe(false);
		expect(h.focusedLogisticsRouteId()).toBeNull();
	});

	it('closes the build menu silently on Escape while b keeps its close sound', () => {
		const h = mountKeyboardHarness({ buildMenu: true });
		h.press('Escape');
		expect(h.spies.hideBuildMenu).toHaveBeenCalledTimes(1);
		expect(h.spies.closeBuildMenuWithSfx).not.toHaveBeenCalled();
		expect(h.owners.buildMenu).toBe(false);

		h.press('b');
		expect(h.spies.openBuildMenu).toHaveBeenCalledTimes(1);
		h.press('b');
		expect(h.spies.closeBuildMenuWithSfx).toHaveBeenCalledTimes(1);
	});

	it('pops exactly one rail waypoint per canvas Escape and never also cancels at the window', () => {
		const h = mountKeyboardHarness({ railActive: true });
		h.press('Escape', h.canvas);
		expect(h.spies.cancelRailStep).toHaveBeenCalledTimes(1);
		expect(h.spies.cancelConstruction).not.toHaveBeenCalled();
		expect(h.closeOverlayCalls).toEqual([]);
		expect(h.clearSelectionCalls).toEqual([]);
		expect(h.spies.unlockAudio).toHaveBeenCalledTimes(1);
	});

	it('cancels exactly once on canvas right-click', () => {
		const h = mountKeyboardHarness({ railActive: true });
		h.canvas.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(h.spies.cancelRailStep).toHaveBeenCalledTimes(1);
		expect(h.spies.cancelConstruction).not.toHaveBeenCalled();
	});

	it('gives a captured finance Escape to the dialog alone, even over active rail', () => {
		const h = mountKeyboardHarness({ finance: true, railActive: true });
		h.press('Escape', h.canvas);
		expect(h.spies.dismissFinance).toHaveBeenCalledTimes(1);
		expect(h.spies.cancelRailStep).not.toHaveBeenCalled();
		expect(h.spies.unlockAudio).not.toHaveBeenCalled();
		expect(h.closeOverlayCalls).toEqual([]);
	});

	it('uses getBlocksShortcuts to avoid reading the overlay snapshot on normal shortcuts', () => {
		const h = mountKeyboardHarness();
		h.snapshotSpy.mockClear();
		h.press('b');
		expect(h.spies.openBuildMenu).toHaveBeenCalledTimes(1);
		expect(h.snapshotSpy).not.toHaveBeenCalled();
	});
});
