<script lang="ts">
	import type { Snippet } from 'svelte';
	import GameShellTabs from './GameShellTabs.svelte';
	import { focusNonModalShell, type GameShellTab, type GameShellVariant } from './gameShell';

	interface Props {
		title: string;
		/** Shown in the header in place of the visible title, with the tabs beside it. */
		lead?: Snippet;
		closeLabel: string;
		onClose: () => void;
		tabs?: readonly GameShellTab[];
		activeTab?: string;
		tabsLabel?: string;
		onSelectTab?: (tabId: string) => void;
		variant?: GameShellVariant;
		/** Keeps the title for assistive tech only; the content shows its own heading. */
		titleHidden?: boolean;
		/** Second pane beside the drawer; replaces the drawer's content on narrow windows. */
		pane?: Snippet;
		scrollResetKey?: string;
		children: Snippet;
	}

	let {
		title,
		lead,
		closeLabel,
		onClose,
		tabs = [],
		activeTab,
		tabsLabel,
		onSelectTab = () => {},
		variant = 'normal',
		titleHidden = false,
		pane,
		scrollResetKey,
		children
	}: Props = $props();

	const titleId = $props.id();
	let body = $state<HTMLDivElement | undefined>();

	$effect(() => {
		void scrollResetKey;
		if (!body) return;
		body.scrollTop = 0;
		body.scrollLeft = 0;
	});
</script>

{#snippet shellTabs(iconOnly: boolean)}
	<GameShellTabs {tabs} {activeTab} {iconOnly} label={tabsLabel ?? title} onSelect={onSelectTab} />
{/snippet}

<div
	class={['game-drawer', { wide: variant === 'wide', 'has-pane': pane !== undefined }]}
	role="dialog"
	aria-labelledby={`${titleId}-title`}
	data-shell="drawer"
	data-variant={variant}
	tabindex="-1"
	{@attach focusNonModalShell}
>
	<header class={['game-drawer-header', { 'title-hidden': titleHidden && !lead }]}>
		<h2 id={`${titleId}-title`} class={{ 'sr-only': titleHidden || lead }}>{title}</h2>
		{#if lead}
			{@render lead()}
			{@render shellTabs(true)}
		{/if}
		<button type="button" class="game-shell-close" aria-label={closeLabel} onclick={onClose}>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M5 5l14 14M19 5L5 19" />
			</svg>
		</button>
	</header>
	{#if !lead}{@render shellTabs(false)}{/if}
	<div class="game-drawer-body" bind:this={body}>
		{@render children()}
	</div>
	{#if pane}
		<div class="game-drawer-pane">
			{@render pane()}
		</div>
	{/if}
</div>

<style>
	.game-drawer {
		position: fixed;
		top: var(--frame-edge-top);
		right: var(--frame-edge-right);
		bottom: var(--frame-float-bottom);
		z-index: 40;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		width: var(--frame-drawer-width);
		max-width: calc(100vw - var(--frame-edge-left) - var(--frame-edge-right));
		max-height: calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom));
		padding: 1rem 1.1rem 1.1rem;
		border: 2px solid var(--frame-outline);
		border-radius: 16px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 5px 0 var(--frame-outline),
			0 12px 22px rgb(0 0 0 / 0.45);
		color: var(--frame-cream);
		box-sizing: border-box;
		font-family: var(--font-ui);
		container: shell / inline-size;
	}

	.game-drawer.wide {
		width: var(--frame-drawer-wide-width);
	}

	.game-drawer-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding-right: 0.9rem;
	}

	.game-drawer-header h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.6rem;
		font-weight: 400;
		line-height: 1.05;
		color: var(--frame-cream);
	}

	.game-drawer-header.title-hidden {
		display: contents;
	}

	.game-shell-close {
		position: absolute;
		top: -12px;
		right: -12px;
		z-index: 2;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 3px solid var(--frame-outline);
		border-radius: 50%;
		background: linear-gradient(var(--action-red), var(--action-red-dark));
		box-shadow: inset 0 2px 0 rgb(255 255 255 / 0.35);
		color: var(--frame-cream);
	}

	.game-shell-close svg {
		width: 1.1rem;
		height: 1.1rem;
		stroke: currentColor;
		stroke-width: 2.6;
		stroke-linecap: round;
	}

	.game-drawer-body {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}

	.game-drawer-pane {
		position: absolute;
		right: calc(100% + var(--frame-gap));
		bottom: 0;
		display: flex;
		width: 430px;
		max-height: 100%;
	}

	/* No room beside the drawer: the pane takes the place of its content. */
	@media (max-width: 980px) {
		.has-pane > .game-drawer-body,
		.has-pane > .game-drawer-header h2 {
			display: none;
		}

		.game-drawer-pane {
			position: static;
			flex: 0 1 auto;
			width: auto;
			min-height: 0;
			max-height: none;
		}
	}

	@media (max-width: 600px) {
		.game-drawer,
		.game-drawer.wide {
			top: auto;
			left: 0;
			right: 0;
			/* Rise above the bar and time cluster so the frame controls stay
			   reachable, leaving the top of the map visible below the strip. */
			bottom: calc(var(--frame-float-bottom) + var(--placement-status-clearance, 0px));
			width: auto;
			max-width: none;
			max-height: calc(
				100dvh - var(--frame-edge-top) - var(--frame-float-bottom) -
					var(--placement-status-clearance, 0px) - 4rem
			);
			padding-top: 1.35rem;
			border-radius: 22px 22px 0 0;
		}

		.game-drawer::before {
			content: '';
			position: absolute;
			top: 9px;
			left: 50%;
			width: 54px;
			height: 5px;
			margin-left: -27px;
			border-radius: 4px;
			/* Lighter than the wood-light sheet top so the grabber is visible. */
			background: #8d6a43;
		}

		.game-drawer-header {
			padding-right: 2.6rem;
		}

		.game-shell-close {
			top: 0.6rem;
			right: 0.7rem;
			width: 38px;
			height: 38px;
			border-width: 2px;
		}
	}
</style>
