/**
 * HPA-778 navigation model: one pure table for destinations, their shell,
 * their tabs (first is default) and their shortcut keys. Replaces
 * `ManagementPanelId` and its label/shortcut maps at the Task 4 cutover.
 */

export type GameDestinationId =
	| 'build'
	| 'stores'
	| 'staff'
	| 'supply'
	| 'money'
	| 'goals'
	| 'events'
	| 'menu';

export type GameShellKind = 'drawer' | 'tray' | 'modal';

export type GameTabId =
	| 'stores'
	| 'staff'
	| 'managers'
	| 'chains'
	| 'routes'
	| 'advisor'
	| 'daily'
	| 'reports'
	| 'finance';

export type GameShortcutKey = 'b' | 't' | 'p' | 'h' | 'g' | 'l' | 'r' | 'f' | 'o' | 'c' | 'escape';

export interface DestinationShortcut {
	key: GameShortcutKey;
	/** Tab opened by this key; null when the destination has no tab. */
	tab: GameTabId | null;
}

export interface GameDestination {
	id: GameDestinationId;
	shell: GameShellKind;
	/** Tabs in display order; the first is the default. Empty when the destination has none. */
	tabs: readonly GameTabId[];
	/** Keyboard keys in lowercase. `escape` is the menu fallback when nothing is open. */
	shortcuts: readonly DestinationShortcut[];
}

const DESTINATION_LIST: readonly GameDestination[] = [
	{
		id: 'build',
		shell: 'tray',
		tabs: [],
		shortcuts: [{ key: 'b', tab: null }]
	},
	{
		id: 'stores',
		shell: 'drawer',
		tabs: ['stores'],
		shortcuts: [
			{ key: 't', tab: 'stores' },
			// Company rules sit at the bottom of the stores list.
			{ key: 'p', tab: 'stores' }
		]
	},
	{
		id: 'staff',
		shell: 'drawer',
		tabs: ['staff', 'managers'],
		shortcuts: [{ key: 'h', tab: 'staff' }]
	},
	{
		id: 'supply',
		shell: 'tray',
		tabs: ['chains', 'routes', 'advisor'],
		shortcuts: [
			{ key: 'g', tab: 'chains' },
			{ key: 'l', tab: 'routes' }
		]
	},
	{
		id: 'money',
		shell: 'drawer',
		tabs: ['daily', 'reports', 'finance'],
		shortcuts: [
			{ key: 'r', tab: 'reports' },
			{ key: 'f', tab: 'finance' }
		]
	},
	{
		id: 'goals',
		shell: 'modal',
		tabs: [],
		shortcuts: [{ key: 'o', tab: null }]
	},
	{
		id: 'events',
		shell: 'modal',
		tabs: [],
		shortcuts: [{ key: 'c', tab: null }]
	},
	{
		id: 'menu',
		shell: 'modal',
		tabs: [],
		shortcuts: [{ key: 'escape', tab: null }]
	}
];

export const GAME_DESTINATIONS: readonly GameDestination[] = Object.freeze(DESTINATION_LIST);

export const GAME_DESTINATION_TABLE: Readonly<Record<GameDestinationId, GameDestination>> =
	Object.freeze(
		Object.fromEntries(
			GAME_DESTINATIONS.map((destination) => [destination.id, destination])
		) as Record<GameDestinationId, GameDestination>
	);

export interface DestinationEntry {
	destination: GameDestinationId;
	tab: GameTabId | null;
}

export const GAME_DESTINATION_SHORTCUTS: Readonly<Record<GameShortcutKey, DestinationEntry>> =
	Object.freeze(
		Object.fromEntries(
			GAME_DESTINATIONS.flatMap((destination) =>
				destination.shortcuts.map(({ key, tab }) => [key, { destination: destination.id, tab }])
			)
		) as Record<GameShortcutKey, DestinationEntry>
	);

export function getGameDestination(id: GameDestinationId): GameDestination {
	return GAME_DESTINATION_TABLE[id];
}

export function getDefaultGameTab(id: GameDestinationId): GameTabId | null {
	return GAME_DESTINATION_TABLE[id].tabs[0] ?? null;
}

export interface DestinationOpenContext {
	hasGame: boolean;
	mode: 'sandbox' | 'scenario';
}

export function resolveDestinationEntry(
	destination: GameDestinationId,
	context: DestinationOpenContext
): DestinationEntry {
	// Company steps only exist in a founded sandbox game; elsewhere O opens
	// the daily result, which already has empty-state content.
	if (destination === 'goals' && (!context.hasGame || context.mode !== 'sandbox')) {
		return { destination: 'money', tab: 'daily' };
	}
	return { destination, tab: getDefaultGameTab(destination) };
}

/** Resolves a shortcut key to its destination and tab; null when unbound. */
export function resolveDestinationShortcut(
	key: string,
	context: DestinationOpenContext
): DestinationEntry | null {
	const normalized = key.toLowerCase();
	if (!Object.hasOwn(GAME_DESTINATION_SHORTCUTS, normalized)) return null;
	const entry = GAME_DESTINATION_SHORTCUTS[normalized as GameShortcutKey];
	if (entry.destination === 'goals') return resolveDestinationEntry('goals', context);
	return entry;
}
