import { isTypingElement, resolveShortcutAction } from '$lib/game/keyboardShortcuts';
import type { DestinationEntry, GameDestinationId } from '$lib/game/navigation';
import type { MapViewId } from '$lib/game/mapViewKeepAlive';
import {
	resolveEscapeTarget,
	selectOverlayGates,
	type OverlayId,
	type OverlaySnapshot
} from './routeOverlays';

/** Selection kinds the root may clear on Escape, mirroring the map session. */
export type RouteSelectionKind = 'worldCity' | 'retailTile' | 'industryTile' | 'logisticsRoute';

interface RouteKeyboardOptions {
	/** Root-derived read-only overlay snapshot; read at event time, never copied. */
	getOverlaySnapshot(): OverlaySnapshot;
	/** Derived root flag: a modal surface blocks shortcuts. */
	getBlocksShortcuts?(): boolean;
	/** Open modal destination when it has a toggling letter (goals/events), else null. */
	getOpenModalDestination(): GameDestinationId | null;
	getActiveMapView(): MapViewId;
	getHasGame(): boolean;
	getMode(): 'sandbox' | 'scenario';
	unlockAudio(): void;
	toggleCheatSheet(): void;
	/** Root dispatch switch; owns silent-vs-user-close semantics per overlay. */
	closeOverlay(id: OverlayId): void;
	cancelConstruction(): void;
	/** Root dispatch: any clear also drops the paired logistics selection. */
	clearSelection(kind: RouteSelectionKind): void;
	openGameMenu(): void;
	toggleBuild(): void;
	toggleDestination(entry: DestinationEntry): void;
	togglePause(): void;
	showView(view: MapViewId): void;
}

// Interactive controls (buttons, links, disclosure summaries, and ARIA
// interactive roles) own their native activation keys — Space activates a
// button, so the global shortcut handler must not hijack it and call
// preventDefault(). Mnemonic letters are not native activations, so they stay
// global hotkeys even from focused controls; dedicated keys (`?`, Escape) are
// handled separately and stay unaffected by both guards.
const INTERACTIVE_CONTROL_SELECTOR =
	'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"]';

function isInteractiveControl(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) {
		return false;
	}
	return target.closest(INTERACTIVE_CONTROL_SELECTOR) !== null;
}

/**
 * Route keyboard owner: the page's single window keydown handler, as an
 * event-time adapter rather than overlay state. Every input is a live getter
 * over the existing owners; every effect is an explicit named operation back
 * to the page's dispatch switches. Escape results owned elsewhere (finance,
 * the scenario catalog and the industry canvas) are left untouched.
 */
export function createRouteKeyboard(options: RouteKeyboardOptions) {
	function handleKeydown(event: KeyboardEvent): void {
		options.unlockAudio();

		// Leave Cmd/Ctrl/Alt combinations to the browser/OS (e.g. Cmd+D, Cmd+S) —
		// only bare keypresses (Shift allowed) drive game shortcuts.
		const hasModifier = event.metaKey || event.ctrlKey || event.altKey;

		if (event.key === '?' && !hasModifier) {
			// `?` is a true toggle: it opens the cheat sheet when no modal is
			// active, and closes it when the cheat sheet itself is the open
			// surface. It stays suppressed when a *different* modal is open.
			const snapshot = options.getOverlaySnapshot();
			const isCheatSheetOpen = snapshot.openOverlays.has('cheat-sheet');
			const blocksShortcuts =
				options.getBlocksShortcuts !== undefined
					? options.getBlocksShortcuts()
					: selectOverlayGates(snapshot).blocksShortcuts;
			if (!isTypingElement(event.target) && (!blocksShortcuts || isCheatSheetOpen)) {
				event.preventDefault();
				options.toggleCheatSheet();
			}
			return;
		}

		if (event.key === 'Escape') {
			const resolution = resolveEscapeTarget({
				...options.getOverlaySnapshot(),
				allowMenuFallback: !hasModifier && !isTypingElement(event.target)
			});
			switch (resolution.type) {
				case 'close-overlay':
					// Closing a modal re-enables the map keyboard before Phaser's window
					// listener runs; it skips prevented events, so this press ends here.
					event.preventDefault();
					options.closeOverlay(resolution.overlay);
					break;
				case 'cancel-placement':
					event.stopImmediatePropagation();
					options.cancelConstruction();
					break;
				case 'clear-selection':
					event.stopImmediatePropagation();
					options.clearSelection(resolution.kind);
					break;
				case 'open-game-menu':
					event.stopImmediatePropagation();
					options.openGameMenu();
					break;
				case 'external-owned':
				case 'none':
					break;
			}
			return;
		}

		const blocksShortcuts =
			options.getBlocksShortcuts !== undefined
				? options.getBlocksShortcuts()
				: selectOverlayGates(options.getOverlaySnapshot()).blocksShortcuts;

		const action = resolveShortcutAction({
			key: event.key,
			isTypingTarget: isTypingElement(event.target),
			isInteractiveTarget: isInteractiveControl(event.target),
			hasModifier,
			hasBlockingOverlay: blocksShortcuts,
			openModalDestination: options.getOpenModalDestination(),
			activeMapView: options.getActiveMapView(),
			hasGame: options.getHasGame(),
			mode: options.getMode()
		});

		if (!action) {
			return;
		}

		event.preventDefault();

		if (action.type === 'toggle-build') {
			options.toggleBuild();
		} else if (action.type === 'toggle-destination') {
			options.toggleDestination({
				destination: action.destination,
				tab: action.tab
			});
		} else if (action.type === 'toggle-pause') {
			options.togglePause();
		} else if (action.type === 'view') {
			options.showView(action.view);
		}
	}

	return { handleKeydown };
}
