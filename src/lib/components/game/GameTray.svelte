<script lang="ts">
	import type { Snippet } from 'svelte';
	import GameShellTabs from './GameShellTabs.svelte';
	import { focusNonModalShell, type GameShellTab, type GameShellVariant } from './gameShell';

	interface Props {
		title: string;
		closeLabel: string;
		onClose: () => void;
		tabs?: readonly GameShellTab[];
		activeTab?: string;
		tabsLabel?: string;
		onSelectTab?: (tabId: string) => void;
		variant?: GameShellVariant;
		scrollResetKey?: string;
		children: Snippet;
	}

	let {
		title,
		closeLabel,
		onClose,
		tabs = [],
		activeTab,
		tabsLabel,
		onSelectTab = () => {},
		variant = 'normal',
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

<div
	class={['game-tray', { wide: variant === 'wide' }]}
	role="dialog"
	aria-labelledby={`${titleId}-title`}
	data-shell="tray"
	data-variant={variant}
	tabindex="-1"
	{@attach focusNonModalShell}
>
	<div class="game-tray-top">
		<header class="game-tray-header">
			<h2 id={`${titleId}-title`}>{title}</h2>
			<button type="button" class="game-shell-close" aria-label={closeLabel} onclick={onClose}>
				<svg aria-hidden="true" viewBox="0 0 24 24">
					<path d="M5 5l14 14M19 5L5 19" />
				</svg>
			</button>
		</header>
		{#if tabs.length > 1}
			<GameShellTabs {tabs} {activeTab} label={tabsLabel ?? title} onSelect={onSelectTab} />
		{/if}
	</div>
	<div class="game-tray-body" bind:this={body}>
		{@render children()}
	</div>
</div>

<style>
	.game-tray {
		position: fixed;
		left: 50%;
		bottom: calc(var(--frame-bar-bottom) + var(--frame-time-height) + var(--frame-gap));
		transform: translateX(-50%);
		z-index: 40;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
		width: min(56rem, calc(100vw - 2 * var(--frame-edge-left)));
		max-width: calc(100vw - 2 * var(--frame-edge-right));
		max-height: min(
			56dvh,
			calc(
				100dvh - var(--frame-edge-top) - var(--frame-bar-bottom) - var(--frame-time-height) - 2 *
					var(--frame-gap)
			)
		);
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

	.game-tray.wide {
		left: var(--frame-edge-left);
		right: var(--frame-edge-right);
		width: auto;
		max-width: none;
		transform: none;
	}

	.game-tray-top {
		display: contents;
	}

	.game-tray-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding-right: 0.9rem;
	}

	.game-tray-header h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 400;
		line-height: 1.05;
		color: var(--frame-cream);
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

	.game-tray-body {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}

	@media (max-width: 600px) {
		.game-tray,
		.game-tray.wide {
			left: 0;
			right: 0;
			bottom: calc(var(--frame-edge-bottom) + var(--frame-time-height) + 14px);
			width: auto;
			max-width: none;
			transform: none;
			/* Reserve the top 3rem of the inset phone map instead of measuring
			   only the strip: the tray rises as a bottom sheet while leaving a
			   usable map peek above it. */
			max-height: calc(
				100dvh - var(--frame-edge-top) - var(--frame-edge-bottom) - var(--frame-time-height) -
					14px - 3rem
			);
			border-radius: 16px 16px 0 0;
		}

		.game-tray-header {
			padding-right: 2.6rem;
		}

		.game-shell-close {
			top: 0.4rem;
			right: 0.7rem;
			width: 38px;
			height: 38px;
			border-width: 2px;
		}
	}

	@media (min-width: 601px) and (max-width: 1140px) and (max-height: 480px) {
		.game-tray {
			bottom: var(--frame-float-bottom);
			max-height: calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom));
			gap: 0.25rem;
			padding: 0.25rem 0.75rem;
		}

		.game-tray-top {
			display: flex;
			align-items: center;
			gap: 0.5rem;
		}

		.game-tray-header {
			flex: 0 0 auto;
			padding-right: 0;
		}

		.game-tray-top :global(.game-shell-tabs) {
			flex: 1 1 auto;
			flex-wrap: nowrap;
			min-width: 0;
			overflow-x: auto;
		}
	}
</style>
