<!-- src/lib/components/game/ShortcutCheatSheet.svelte -->
<script lang="ts">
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

	const shortcuts: Array<{ keys: string; actionKey: ShortcutActionKey }> = [
		{ keys: 'B', actionKey: 'build' },
		{ keys: 'W / A / S / D', actionKey: 'cameraPan' },
		{ keys: '1 / 2 / 3', actionKey: 'mapViews' },
		{ keys: 'O', actionKey: 'goals' },
		{ keys: 'T', actionKey: 'stores' },
		{ keys: 'P', actionKey: 'rules' },
		{ keys: 'H', actionKey: 'staff' },
		{ keys: 'G', actionKey: 'chains' },
		{ keys: 'L', actionKey: 'routes' },
		{ keys: 'R', actionKey: 'moneyDetails' },
		{ keys: 'F', actionKey: 'money' },
		{ keys: 'C', actionKey: 'events' },
		{ keys: 'Space', actionKey: 'pauseResume' },
		{ keys: 'Esc', actionKey: 'escape' },
		{ keys: '?', actionKey: 'cheatSheet' }
	];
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
