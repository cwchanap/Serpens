<script lang="ts">
	import type { Snippet } from 'svelte';
	import { focusTrap } from '$lib/a11y/focusTrap';
	import GameShellTabs from './GameShellTabs.svelte';
	import type { GameShellTab, GameShellVariant } from './gameShell';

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
		dismissOnBackdrop?: boolean;
		closeDisabled?: boolean;
		/** Hides the page behind the dialog completely (e.g. no playable game to show). */
		opaqueBackdrop?: boolean;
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
		dismissOnBackdrop = true,
		closeDisabled = false,
		opaqueBackdrop = false,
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

<div class={['game-modal-backdrop', { opaque: opaqueBackdrop }]}>
	{#if dismissOnBackdrop}
		<button
			type="button"
			class="game-modal-dismiss"
			tabindex="-1"
			aria-hidden="true"
			onmousedown={(event) => event.preventDefault()}
			onclick={onClose}
		></button>
	{/if}
	<div
		class={['game-modal', { wide: variant === 'wide' }]}
		role="dialog"
		aria-modal="true"
		aria-labelledby={`${titleId}-title`}
		data-shell="modal"
		data-variant={variant}
		tabindex="-1"
		{@attach focusTrap}
	>
		<header class="game-modal-header">
			<h2 id={`${titleId}-title`}>{title}</h2>
			<button
				type="button"
				class="game-shell-close"
				aria-label={closeLabel}
				disabled={closeDisabled}
				onclick={onClose}
			>
				<svg aria-hidden="true" viewBox="0 0 24 24">
					<path d="M5 5l14 14M19 5L5 19" />
				</svg>
			</button>
		</header>
		{#if tabs.length > 1}
			<GameShellTabs {tabs} {activeTab} label={tabsLabel ?? title} onSelect={onSelectTab} />
		{/if}
		<div class="game-modal-body" bind:this={body}>
			{@render children()}
		</div>
	</div>
</div>

<style>
	.game-modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: grid;
		place-items: center;
		padding: 1rem;
		background: rgb(26 15 5 / 0.62);
	}

	.game-modal-backdrop.opaque {
		background: var(--walnut-900);
	}

	.game-modal-dismiss {
		position: absolute;
		inset: 0;
		padding: 0;
		border: 0;
		background: transparent;
	}

	.game-modal {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		width: min(48rem, calc(100vw - 2rem));
		max-height: calc(100dvh - 2rem);
		padding: 1.1rem 1.25rem 1.25rem;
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

	.game-modal.wide {
		width: min(70rem, calc(100vw - 2rem));
	}

	.game-modal-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding-right: 0.9rem;
	}

	.game-modal-header h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.65rem;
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

	.game-shell-close:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.game-shell-close svg {
		width: 1.1rem;
		height: 1.1rem;
		stroke: currentColor;
		stroke-width: 2.6;
		stroke-linecap: round;
	}

	.game-modal-body {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
	}

	@media (max-width: 600px) {
		.game-modal-backdrop {
			padding: 0.5rem;
		}

		.game-modal,
		.game-modal.wide {
			width: calc(100vw - 1rem);
			max-height: calc(100dvh - 1rem);
			padding: 1rem;
		}

		.game-modal-header {
			padding-right: 2.4rem;
		}

		.game-shell-close {
			top: 0.4rem;
			right: 0.5rem;
			width: 38px;
			height: 38px;
			border-width: 2px;
		}
	}
</style>
