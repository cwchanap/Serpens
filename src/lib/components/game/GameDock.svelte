<script lang="ts">
	import type { GameShellKind } from '$lib/game/navigation';
	import type { Snippet } from 'svelte';
	import GameShellTabs from './GameShellTabs.svelte';
	import { focusNonModalShell, type GameShellTab, type GameShellVariant } from './gameShell';

	interface Props {
		kind: Exclude<GameShellKind, 'modal'>;
		title: string;
		closeLabel: string;
		onClose: () => void;
		tabs?: readonly GameShellTab[];
		activeTab?: string;
		onSelectTab?: (tabId: string) => void;
		variant?: GameShellVariant;
		children: Snippet;
	}

	let {
		kind,
		title,
		closeLabel,
		onClose,
		tabs = [],
		activeTab,
		onSelectTab = () => {},
		variant = 'normal',
		children
	}: Props = $props();

	const titleId = $props.id();
</script>

<div
	class={['game-dock', kind, { wide: variant === 'wide' }]}
	role="dialog"
	aria-labelledby={`${titleId}-title`}
	data-shell={kind}
	data-variant={variant}
	tabindex="-1"
	{@attach focusNonModalShell}
>
	<header class="game-dock-header">
		<h2 id={`${titleId}-title`}>{title}</h2>
		<button type="button" class="game-shell-close" aria-label={closeLabel} onclick={onClose}>
			<svg aria-hidden="true" viewBox="0 0 24 24">
				<path d="M5 5l14 14M19 5L5 19" />
			</svg>
		</button>
	</header>
	<GameShellTabs {tabs} {activeTab} label={title} onSelect={onSelectTab} />
	<div class="game-dock-body">
		{@render children()}
	</div>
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
				calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom) - 2 * var(--frame-gap))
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

	@media (max-width: 600px) {
		.game-dock {
			/* Keep the recovery row reachable even when the translated hint wraps. */
			--bottom: calc(var(--frame-float-bottom) + var(--retry-height, 0px));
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
</style>
