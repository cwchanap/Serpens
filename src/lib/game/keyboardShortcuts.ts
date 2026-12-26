import type { MapViewId } from './mapViewKeepAlive';
import {
	resolveDestinationShortcut,
	type DestinationOpenContext,
	type GameDestinationId,
	type GameTabId
} from './navigation';

export type ShortcutAction =
	| { type: 'toggle-build' }
	| { type: 'toggle-pause' }
	| { type: 'view'; view: MapViewId }
	| {
			type: 'toggle-destination';
			destination: GameDestinationId;
			tab: GameTabId | null;
	  };

export interface ShortcutContext {
	key: string;
	isTypingTarget: boolean;
	/**
	 * The keypress originates from a focused interactive control (button, link,
	 * summary, or an ARIA interactive role such as `button`/`menuitem`/`tab`).
	 * Only the control's native activation keys (Space/Enter) are suppressed so
	 * the browser can activate it; other keys (mnemonic letters, view digits)
	 * remain global hotkeys.
	 */
	isInteractiveTarget: boolean;
	/** A Cmd/Ctrl/Alt modifier is held — leave the keypress to the browser/OS. */
	hasModifier: boolean;
	/** A modal surface is open — blocks every shortcut except its own letter. */
	hasBlockingOverlay: boolean;
	/** The open modal destination when it toggles with its own letter (goals/events). */
	openModalDestination: GameDestinationId | null;
	activeMapView: MapViewId;
	hasGame: boolean;
	mode: DestinationOpenContext['mode'];
}

export function isTypingElement(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) {
		return false;
	}
	const tag = target.tagName;
	return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function resolveShortcutAction(context: ShortcutContext): ShortcutAction | null {
	if (context.isTypingTarget || context.hasModifier) {
		return null;
	}

	const openContext: DestinationOpenContext = {
		hasGame: context.hasGame,
		mode: context.mode
	};
	const key = context.key.toLowerCase();

	// A modal blocks every shortcut except its own letter, which closes it
	// again outside text fields (O then O, C then C, as ? does for shortcuts).
	if (context.hasBlockingOverlay) {
		const modal = context.openModalDestination;
		if (modal !== 'goals' && modal !== 'events') return null;
		const entry = resolveDestinationShortcut(context.key, openContext);
		if (!entry || entry.destination !== modal || entry.tab !== null) return null;
		return { type: 'toggle-destination', destination: entry.destination, tab: entry.tab };
	}

	// A focused interactive control owns only its native activation keys
	// (Space/Enter); mnemonic letters and view digits stay global hotkeys.
	if (context.isInteractiveTarget && (key === ' ' || key === 'enter')) {
		return null;
	}

	const entry = resolveDestinationShortcut(context.key, openContext);
	if (entry) {
		if (entry.destination === 'build') {
			return context.activeMapView === 'world' ? null : { type: 'toggle-build' };
		}
		if (entry.destination === 'menu') return null;
		return { type: 'toggle-destination', destination: entry.destination, tab: entry.tab };
	}

	// Space is a simulation control, not panel navigation, so it works while a
	// drawer or tray is open. Native controls still own Space via the guard above.
	if (key === ' ') {
		return context.hasGame ? { type: 'toggle-pause' } : null;
	}

	switch (key) {
		case '1':
			return { type: 'view', view: 'retail' };
		case '2':
			return { type: 'view', view: 'industry' };
		case '3':
			return { type: 'view', view: 'world' };
		default:
			return null;
	}
}
