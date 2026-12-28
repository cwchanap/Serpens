import { describe, expect, it } from 'vitest';
import {
	GAME_DESTINATIONS,
	GAME_DESTINATION_SHORTCUTS,
	GAME_DESTINATION_TABLE,
	getDefaultGameTab,
	getGameDestination,
	resolveDestinationEntry,
	resolveDestinationShortcut,
	type GameDestinationId
} from './navigation';

const expectedTable: Array<{
	id: GameDestinationId;
	shell: 'drawer' | 'tray' | 'modal';
	tabs: string[];
	shortcuts: Array<{ key: string; tab: string | null }>;
}> = [
	{ id: 'build', shell: 'tray', tabs: [], shortcuts: [{ key: 'b', tab: null }] },
	{
		id: 'stores',
		shell: 'drawer',
		tabs: ['stores', 'rules'],
		shortcuts: [
			{ key: 't', tab: 'stores' },
			{ key: 'p', tab: 'rules' }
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
	{ id: 'goals', shell: 'modal', tabs: [], shortcuts: [{ key: 'o', tab: null }] },
	{ id: 'events', shell: 'modal', tabs: [], shortcuts: [{ key: 'c', tab: null }] },
	{ id: 'menu', shell: 'modal', tabs: [], shortcuts: [{ key: 'escape', tab: null }] }
];

describe('navigation model', () => {
	it('matches the destination and tab table from the design spec', () => {
		expect.assertions(9);
		expect(
			GAME_DESTINATIONS.map(({ id, shell, tabs, shortcuts }) => ({
				id,
				shell,
				tabs: [...tabs],
				shortcuts: shortcuts.map(({ key, tab }) => ({ key, tab }))
			}))
		).toEqual(expectedTable);
		for (const row of expectedTable) {
			expect(getGameDestination(row.id)).toBe(GAME_DESTINATION_TABLE[row.id]);
		}
	});

	it('uses the first listed tab as the default and none when tabs are empty', () => {
		expect.assertions(8);
		expect(getDefaultGameTab('build')).toBeNull();
		expect(getDefaultGameTab('stores')).toBe('stores');
		expect(getDefaultGameTab('staff')).toBe('staff');
		expect(getDefaultGameTab('supply')).toBe('chains');
		expect(getDefaultGameTab('money')).toBe('daily');
		expect(getDefaultGameTab('goals')).toBeNull();
		expect(getDefaultGameTab('events')).toBeNull();
		expect(getDefaultGameTab('menu')).toBeNull();
	});

	it('maps every shortcut key to its destination and tab', () => {
		expect.assertions(1);
		expect(GAME_DESTINATION_SHORTCUTS).toEqual({
			b: { destination: 'build', tab: null },
			t: { destination: 'stores', tab: 'stores' },
			p: { destination: 'stores', tab: 'rules' },
			h: { destination: 'staff', tab: 'staff' },
			g: { destination: 'supply', tab: 'chains' },
			l: { destination: 'supply', tab: 'routes' },
			r: { destination: 'money', tab: 'reports' },
			f: { destination: 'money', tab: 'finance' },
			o: { destination: 'goals', tab: null },
			c: { destination: 'events', tab: null },
			escape: { destination: 'menu', tab: null }
		});
	});

	it('resolves each shortcut to its destination and tab', () => {
		expect.assertions(12);
		const context = { hasGame: true, mode: 'sandbox' as const };
		expect(resolveDestinationShortcut('b', context)).toEqual({
			destination: 'build',
			tab: null
		});
		expect(resolveDestinationShortcut('t', context)).toEqual({
			destination: 'stores',
			tab: 'stores'
		});
		expect(resolveDestinationShortcut('P', context)).toEqual({
			destination: 'stores',
			tab: 'rules'
		});
		expect(resolveDestinationShortcut('h', context)).toEqual({
			destination: 'staff',
			tab: 'staff'
		});
		expect(resolveDestinationShortcut('g', context)).toEqual({
			destination: 'supply',
			tab: 'chains'
		});
		expect(resolveDestinationShortcut('l', context)).toEqual({
			destination: 'supply',
			tab: 'routes'
		});
		expect(resolveDestinationShortcut('r', context)).toEqual({
			destination: 'money',
			tab: 'reports'
		});
		expect(resolveDestinationShortcut('f', context)).toEqual({
			destination: 'money',
			tab: 'finance'
		});
		expect(resolveDestinationShortcut('o', context)).toEqual({
			destination: 'goals',
			tab: null
		});
		expect(resolveDestinationShortcut('c', context)).toEqual({
			destination: 'events',
			tab: null
		});
		expect(resolveDestinationShortcut('Escape', context)).toEqual({
			destination: 'menu',
			tab: null
		});
		expect(resolveDestinationShortcut('x', context)).toBeNull();
	});

	it('opens daily with O before founding and in a challenge', () => {
		expect.assertions(4);
		expect(resolveDestinationShortcut('o', { hasGame: false, mode: 'sandbox' })).toEqual({
			destination: 'money',
			tab: 'daily'
		});
		expect(resolveDestinationShortcut('o', { hasGame: true, mode: 'scenario' })).toEqual({
			destination: 'money',
			tab: 'daily'
		});
		expect(resolveDestinationShortcut('o', { hasGame: false, mode: 'scenario' })).toEqual({
			destination: 'money',
			tab: 'daily'
		});
		expect(resolveDestinationEntry('goals', { hasGame: true, mode: 'sandbox' })).toEqual({
			destination: 'goals',
			tab: null
		});
	});
});
