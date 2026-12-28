<script lang="ts">
	import HudIcon from './HudIcon.svelte';
	import type { GameShellTab } from './gameShell';

	interface Props {
		tabs: readonly GameShellTab[];
		activeTab?: string;
		label: string;
		/** Show icons alone; each label becomes the tab's tooltip and accessible name. */
		iconOnly?: boolean;
		onSelect: (tabId: string) => void;
	}

	let { tabs, activeTab, label, iconOnly = false, onSelect }: Props = $props();
</script>

{#if tabs.length > 1}
	<nav class="game-shell-tabs" aria-label={label}>
		{#each tabs as tab (tab.id)}
			<button
				type="button"
				class="game-shell-tab"
				aria-pressed={tab.id === activeTab}
				data-tab-id={tab.id}
				title={iconOnly ? tab.label : undefined}
				onclick={() => onSelect(tab.id)}
			>
				{#if tab.icon}<HudIcon name={tab.icon} />{/if}
				<span class={{ 'sr-only': iconOnly }}>{tab.label}</span>
			</button>
		{/each}
	</nav>
{/if}

<style>
	.game-shell-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.game-shell-tab {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 2.5rem;
		padding: 0 0.85rem;
		border: 1px solid transparent;
		border-radius: 10px;
		background: rgb(0 0 0 / 0.22);
		color: var(--frame-cream-2);
		font-family: var(--font-ui);
		font-size: 0.9rem;
		font-weight: 700;
	}

	.game-shell-tab:hover {
		background: rgb(0 0 0 / 0.35);
		color: var(--frame-cream);
	}

	.game-shell-tab[aria-pressed='true'] {
		background: var(--frame-cream);
		color: var(--frame-ink);
		box-shadow: 0 0 0 2px var(--frame-brass-light);
	}
</style>
