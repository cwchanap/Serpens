<!-- src/lib/components/game/ShortcutCheatSheet.svelte -->
<script lang="ts">
	import { GAME_DESTINATIONS, type GameShortcutKey } from '$lib/game/navigation';
	import type { I18nBundle } from '$lib/i18n';

	type ShortcutActionKey =
		| 'build'
		| 'cameraPan'
		| 'mapViews'
		| 'goals'
		| 'stores'
		| 'rules'
		| 'staff'
		| 'chains'
		| 'routes'
		| 'moneyDetails'
		| 'money'
		| 'events'
		| 'pauseResume'
		| 'escape'
		| 'cheatSheet';

	interface Props {
		i18n: I18nBundle;
	}

	let { i18n }: Props = $props();

	// Presentation metadata keyed by the table's shortcut key: routing letters
	// and destinations come from GAME_DESTINATIONS, labels and display order here.
	const SHORTCUT_ACTION_KEYS: Record<GameShortcutKey, ShortcutActionKey> = {
		b: 'build',
		t: 'stores',
		p: 'rules',
		h: 'staff',
		g: 'chains',
		l: 'routes',
		r: 'moneyDetails',
		f: 'money',
		o: 'goals',
		c: 'events',
		escape: 'escape'
	};

	const SHORTCUT_ORDER: Record<ShortcutActionKey, number> = {
		build: 0,
		cameraPan: 1,
		mapViews: 2,
		goals: 3,
		stores: 4,
		rules: 5,
		staff: 6,
		chains: 7,
		routes: 8,
		moneyDetails: 9,
		money: 10,
		events: 11,
		pauseResume: 12,
		escape: 13,
		cheatSheet: 14
	};

	const OTHER_SHORTCUTS: Array<{ keys: string; actionKey: ShortcutActionKey }> = [
		{ keys: 'W / A / S / D', actionKey: 'cameraPan' },
		{ keys: '1 / 2 / 3', actionKey: 'mapViews' },
		{ keys: 'Space', actionKey: 'pauseResume' },
		{ keys: '?', actionKey: 'cheatSheet' }
	];

	function shortcutKeyLabel(key: GameShortcutKey): string {
		return key === 'escape' ? 'Esc' : key.toUpperCase();
	}

	const shortcuts: Array<{ keys: string; actionKey: ShortcutActionKey }> = [
		...GAME_DESTINATIONS.flatMap((destination) =>
			destination.shortcuts.map(({ key }) => ({
				keys: shortcutKeyLabel(key),
				actionKey: SHORTCUT_ACTION_KEYS[key]
			}))
		),
		...OTHER_SHORTCUTS
	].sort((left, right) => SHORTCUT_ORDER[left.actionKey] - SHORTCUT_ORDER[right.actionKey]);
</script>

<div class="cheat-sheet paper">
	<dl>
		{#each shortcuts as shortcut (shortcut.keys)}
			<div class="row">
				<dt><kbd class="keycap">{shortcut.keys}</kbd></dt>
				<dd>{i18n.t(`shortcutCheatSheet.actions.${shortcut.actionKey}`)}</dd>
			</div>
		{/each}
	</dl>
</div>

<style>
	.cheat-sheet {
		padding: 1.1rem 1.2rem;
		color: var(--ink-700);
	}

	dl {
		display: grid;
		gap: 0.5rem;
		margin: 0;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.85rem;
	}

	dt {
		flex: 0 0 6rem;
	}

	dd {
		margin: 0;
		font-family: var(--font-body);
		color: var(--ink-500);
	}
</style>
