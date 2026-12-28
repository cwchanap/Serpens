import { describe, expect, it } from 'vitest';
import { resolveShortcutAction, type ShortcutContext } from './keyboardShortcuts';

function context(overrides: Partial<ShortcutContext> = {}): ShortcutContext {
	return {
		key: 'b',
		isTypingTarget: false,
		isInteractiveTarget: false,
		hasModifier: false,
		hasBlockingOverlay: false,
		openModalDestination: null,
		activeMapView: 'retail',
		hasGame: true,
		mode: 'sandbox',
		...overrides
	};
}

describe('resolveShortcutAction', () => {
	it('toggles the build menu on "b"/"B" and blocks it on the world map', () => {
		expect.assertions(3);
		expect(resolveShortcutAction(context({ key: 'b' }))).toEqual({ type: 'toggle-build' });
		expect(resolveShortcutAction(context({ key: 'B' }))).toEqual({ type: 'toggle-build' });
		expect(resolveShortcutAction(context({ key: 'b', activeMapView: 'world' }))).toBeNull();
	});

	it('maps every destination shortcut letter in a founded sandbox game', () => {
		expect.assertions(10);
		expect(resolveShortcutAction(context({ key: 'o' }))).toEqual({
			type: 'toggle-destination',
			destination: 'goals',
			tab: null
		});
		expect(resolveShortcutAction(context({ key: 't' }))).toEqual({
			type: 'toggle-destination',
			destination: 'stores',
			tab: 'stores'
		});
		expect(resolveShortcutAction(context({ key: 'p' }))).toEqual({
			type: 'toggle-destination',
			destination: 'stores',
			tab: 'stores'
		});
		expect(resolveShortcutAction(context({ key: 'h' }))).toEqual({
			type: 'toggle-destination',
			destination: 'staff',
			tab: 'staff'
		});
		expect(resolveShortcutAction(context({ key: 'g' }))).toEqual({
			type: 'toggle-destination',
			destination: 'supply',
			tab: 'chains'
		});
		expect(resolveShortcutAction(context({ key: 'l' }))).toEqual({
			type: 'toggle-destination',
			destination: 'supply',
			tab: 'routes'
		});
		expect(resolveShortcutAction(context({ key: 'r' }))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'details'
		});
		expect(resolveShortcutAction(context({ key: 'f' }))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'ledger'
		});
		expect(resolveShortcutAction(context({ key: 'c' }))).toEqual({
			type: 'toggle-destination',
			destination: 'events',
			tab: null
		});
		expect(resolveShortcutAction(context({ key: 'L' }))).toEqual({
			type: 'toggle-destination',
			destination: 'supply',
			tab: 'routes'
		});
	});

	it('opens the daily result with O before founding and in a challenge', () => {
		expect.assertions(2);
		expect(resolveShortcutAction(context({ key: 'o', hasGame: false }))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'details'
		});
		expect(resolveShortcutAction(context({ key: 'o', mode: 'scenario' }))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'details'
		});
	});

	it('maps every shortcut letter in a challenge as well (O opens the daily result)', () => {
		expect.assertions(11);
		const challenge = (key: string) => context({ key, mode: 'scenario' });
		expect(resolveShortcutAction(challenge('b'))).toEqual({ type: 'toggle-build' });
		expect(resolveShortcutAction(challenge('t'))).toEqual({
			type: 'toggle-destination',
			destination: 'stores',
			tab: 'stores'
		});
		expect(resolveShortcutAction(challenge('p'))).toEqual({
			type: 'toggle-destination',
			destination: 'stores',
			tab: 'stores'
		});
		expect(resolveShortcutAction(challenge('h'))).toEqual({
			type: 'toggle-destination',
			destination: 'staff',
			tab: 'staff'
		});
		expect(resolveShortcutAction(challenge('g'))).toEqual({
			type: 'toggle-destination',
			destination: 'supply',
			tab: 'chains'
		});
		expect(resolveShortcutAction(challenge('l'))).toEqual({
			type: 'toggle-destination',
			destination: 'supply',
			tab: 'routes'
		});
		expect(resolveShortcutAction(challenge('r'))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'details'
		});
		expect(resolveShortcutAction(challenge('f'))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'ledger'
		});
		expect(resolveShortcutAction(challenge('o'))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'details'
		});
		expect(resolveShortcutAction(challenge('c'))).toEqual({
			type: 'toggle-destination',
			destination: 'events',
			tab: null
		});
		expect(resolveShortcutAction(challenge('W'))).toBeNull();
	});

	it('keeps other letters working while a drawer/tray is open', () => {
		expect.assertions(3);
		expect(resolveShortcutAction(context({ key: 'h' }))).toEqual({
			type: 'toggle-destination',
			destination: 'staff',
			tab: 'staff'
		});
		expect(resolveShortcutAction(context({ key: '1' }))).toEqual({ type: 'view', view: 'retail' });
		expect(resolveShortcutAction(context({ key: ' ' }))).toEqual({ type: 'toggle-pause' });
	});

	it('allows a modal its own letter again but blocks every other letter', () => {
		expect.assertions(8);
		expect(
			resolveShortcutAction(
				context({ key: 'o', hasBlockingOverlay: true, openModalDestination: 'goals' })
			)
		).toEqual({ type: 'toggle-destination', destination: 'goals', tab: null });
		expect(
			resolveShortcutAction(
				context({ key: 'c', hasBlockingOverlay: true, openModalDestination: 'events' })
			)
		).toEqual({ type: 'toggle-destination', destination: 'events', tab: null });
		expect(
			resolveShortcutAction(
				context({ key: 'c', hasBlockingOverlay: true, openModalDestination: 'goals' })
			)
		).toBeNull();
		expect(
			resolveShortcutAction(
				context({ key: 'o', hasBlockingOverlay: true, openModalDestination: 'events' })
			)
		).toBeNull();
		expect(
			resolveShortcutAction(
				context({ key: 'b', hasBlockingOverlay: true, openModalDestination: 'goals' })
			)
		).toBeNull();
		expect(
			resolveShortcutAction(
				context({ key: 'o', hasBlockingOverlay: true, openModalDestination: null })
			)
		).toBeNull();
		expect(resolveShortcutAction(context({ key: 'o', hasBlockingOverlay: true }))).toBeNull();
		// Outside text fields only: typing still owns the key.
		expect(
			resolveShortcutAction(
				context({
					key: 'o',
					isTypingTarget: true,
					hasBlockingOverlay: true,
					openModalDestination: 'goals'
				})
			)
		).toBeNull();
	});

	it('toggles pause on Space only when a game exists', () => {
		expect.assertions(2);
		expect(resolveShortcutAction(context({ key: ' ' }))).toEqual({ type: 'toggle-pause' });
		expect(resolveShortcutAction(context({ key: ' ', hasGame: false }))).toBeNull();
	});

	it('leaves WASD unclaimed for the active Phaser map', () => {
		expect.assertions(4);
		expect(resolveShortcutAction(context({ key: 'w' }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'a' }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 's' }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'd' }))).toBeNull();
	});

	it('switches views on 1/2/3', () => {
		expect.assertions(3);
		expect(resolveShortcutAction(context({ key: '1' }))).toEqual({ type: 'view', view: 'retail' });
		expect(resolveShortcutAction(context({ key: '2' }))).toEqual({
			type: 'view',
			view: 'industry'
		});
		expect(resolveShortcutAction(context({ key: '3' }))).toEqual({ type: 'view', view: 'world' });
	});

	it('ignores shortcuts while typing or when a non-letter modal is open', () => {
		expect.assertions(6);
		expect(resolveShortcutAction(context({ key: 'b', isTypingTarget: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'o', isTypingTarget: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'l', isTypingTarget: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'L', hasModifier: true }))).toBeNull();
		expect(
			resolveShortcutAction(
				context({ key: 'o', hasBlockingOverlay: true, openModalDestination: null })
			)
		).toBeNull();
		expect(resolveShortcutAction(context({ key: ' ', hasBlockingOverlay: true }))).toBeNull();
	});

	it('suppresses only activation keys when a focused interactive control owns the keypress', () => {
		expect.assertions(5);
		expect(resolveShortcutAction(context({ key: ' ', isInteractiveTarget: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'Enter', isInteractiveTarget: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'o', isInteractiveTarget: true }))).toEqual({
			type: 'toggle-destination',
			destination: 'goals',
			tab: null
		});
		expect(resolveShortcutAction(context({ key: 'b', isInteractiveTarget: true }))).toEqual({
			type: 'toggle-build'
		});
		expect(resolveShortcutAction(context({ key: 'f', isInteractiveTarget: true }))).toEqual({
			type: 'toggle-destination',
			destination: 'money',
			tab: 'ledger'
		});
	});

	it('leaves Cmd/Ctrl/Alt combinations to the browser', () => {
		expect.assertions(3);
		expect(resolveShortcutAction(context({ key: 'o', hasModifier: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: 'b', hasModifier: true }))).toBeNull();
		expect(resolveShortcutAction(context({ key: '2', hasModifier: true }))).toBeNull();
	});

	it('returns null for unmapped keys', () => {
		expect.assertions(1);
		expect(resolveShortcutAction(context({ key: 'q' }))).toBeNull();
	});
});
