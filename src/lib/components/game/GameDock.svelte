<script lang="ts">
	import type { GameShellKind } from '$lib/game/navigation';
	import type { Snippet } from 'svelte';
	import GameShellTabs from './GameShellTabs.svelte';
	import { focusNonModalShell, type GameShellTab, type GameShellVariant } from './gameShell';

	interface Props {
		kind: Exclude<GameShellKind, 'modal'>;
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
		kind,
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
	class={['game-dock', kind, { wide: variant === 'wide', 'has-pane': pane !== undefined }]}
	role="dialog"
	aria-labelledby={`${titleId}-title`}
	data-shell={kind}
	data-variant={variant}
	tabindex="-1"
	{@attach focusNonModalShell}
>
	{#if kind === 'tray'}
		<div class="game-dock-top">
			<header class="game-dock-header">
				<h2 id={`${titleId}-title`}>{title}</h2>
				<button type="button" class="game-shell-close" aria-label={closeLabel} onclick={onClose}>
					<svg aria-hidden="true" viewBox="0 0 24 24">
						<path d="M5 5l14 14M19 5L5 19" />
					</svg>
				</button>
			</header>
			{@render shellTabs(false)}
		</div>
	{:else}
		<header class={['game-dock-header', { 'title-hidden': titleHidden && !lead }]}>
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
	{/if}
	<div class="game-dock-body" bind:this={body}>
		{@render children()}
	</div>
	{#if pane}
		<div class="game-dock-pane">
			{@render pane()}
		</div>
	{/if}
</div>

<style>
	.game-dock {
		position: fixed;
		bottom: var(--frame-float-bottom);
		z-index: 40;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		padding: 1rem 1.1rem 1.1rem;
		border: 2px solid var(--frame-outline);
		border-radius: 16px;
		background: var(--frame-plate-bg);
		box-shadow: var(--frame-plate-shadow-raised);
		color: var(--frame-cream);
		box-sizing: border-box;
		font-family: var(--font-ui);
		container: shell / inline-size;
	}

	@media (width > 600px) {
		.drawer {
			top: var(--frame-edge-top);
			right: var(--frame-edge-right);
			width: var(--frame-drawer-width);
			max-width: calc(100vw - var(--frame-edge-left) - var(--frame-edge-right));
			max-height: calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom));
		}
		.drawer.wide {
			width: var(--frame-drawer-wide-width);
		}
		.tray {
			left: 50%;
			transform: translateX(-50%);
			width: min(56rem, calc(100vw - 2 * var(--frame-edge-left)));
			max-width: calc(100vw - 2 * var(--frame-edge-right));
			max-height: min(
				56dvh,
				calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom) - var(--frame-gap))
			);
		}
		.tray.wide {
			left: var(--frame-edge-left);
			right: var(--frame-edge-right);
			width: auto;
			max-width: none;
			transform: none;
		}
	}

	.tray .game-dock-header h2 {
		font-size: 1.5rem;
	}

	.game-dock-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding-right: 0.9rem;
	}

	.game-dock-header h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.6rem;
		font-weight: 400;
		line-height: 1.05;
		color: var(--frame-cream);
	}

	.game-dock-header.title-hidden {
		display: contents;
	}

	.game-dock-top {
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

	.game-dock-body {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}

	.game-dock-pane {
		position: absolute;
		right: calc(100% + var(--frame-gap));
		bottom: 0;
		display: flex;
		width: 430px;
		max-height: 100%;
	}

	/* No room beside the drawer: the pane takes the place of its content. */
	@media (max-width: 980px) {
		.has-pane > .game-dock-body,
		.has-pane > .game-dock-header h2 {
			display: none;
		}

		.game-dock-pane {
			position: static;
			flex: 0 1 auto;
			width: auto;
			min-height: 0;
			max-height: none;
		}
	}

	@media (max-width: 600px) {
		.game-dock {
			/* Keep the recovery row reachable even when the translated hint wraps. */
			--bottom: calc(
				var(--frame-float-bottom) + var(--retry-height, 0px) +
					var(--placement-status-clearance, 0px)
			);
			--available: calc(100dvh - var(--frame-edge-top) - var(--bottom) - 4rem);
			left: 0;
			right: 0;
			bottom: var(--bottom);
			max-height: var(--available);
			border-radius: 16px 16px 0 0;
		}

		.tray {
			max-height: min(56dvh, var(--available));
		}
		.tray .game-shell-close {
			top: 0.4rem;
		}

		.drawer {
			padding-top: 1.35rem;
			border-radius: 22px 22px 0 0;
		}

		.drawer::before {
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

		.game-dock-header {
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

	/* Taller than the frame's 480px limit: the full-size frame leaves the tray less room. */
	@media (width > 600px) and (max-height: 560px) {
		.tray {
			max-height: calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom));
			gap: 0.25rem;
			padding: 0.25rem 0.75rem;
		}

		.game-dock-top {
			display: flex;
			align-items: center;
			gap: 0.5rem;
			padding-right: 1.25rem;
		}

		.tray .game-dock-header {
			flex: 0 0 auto;
			padding-right: 0;
		}

		.game-dock-top :global(.game-shell-tabs) {
			flex: 1 1 auto;
			flex-wrap: nowrap;
			min-width: 0;
			overflow-x: auto;
		}
	}

	/*
	 * Compact landscape phones (the frame's ≤1140×480 chrome) stack the save-read
	 * Retry row above the time controls, exactly like portrait phones do.
	 */
	@media (width > 600px) and (max-width: 1140px) and (max-height: 480px) {
		.game-dock {
			bottom: calc(var(--frame-float-bottom) + var(--retry-height, 0px));
		}

		.drawer,
		.tray {
			max-height: calc(
				100dvh - var(--frame-edge-top) - var(--frame-float-bottom) - var(--retry-height, 0px)
			);
		}
	}
</style>
