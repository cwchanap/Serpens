<script lang="ts">
	import type { UiIconName } from '$lib/assets/gameArt';
	import type { AlertBadgeId } from '$lib/game/alerts';
	import type { MapViewId } from '$lib/game/mapViewKeepAlive';
	import { getGameDestination, type GameDestinationId } from '$lib/game/navigation';
	import type { I18nBundle, TranslationKey } from '$lib/i18n';
	import HudIcon from './HudIcon.svelte';

	type BarDestination = Extract<GameDestinationId, 'stores' | 'staff' | 'supply' | 'money'>;

	interface Props {
		i18n: I18nBundle;
		activeMapView?: MapViewId;
		activeDestination?: GameDestinationId | null;
		buildActive?: boolean;
		badges?: Partial<Record<AlertBadgeId, number>>;
		buildDisabled?: boolean;
		railDisabled?: boolean;
		railActive?: boolean;
		disabledReason?: string | null;
		onRetrySaveRead?: (() => void) | null;
		saveReadRetryPending?: boolean;
		onToggleBuild: () => void;
		onOpenDestination: (destination: GameDestinationId) => void;
		onToggleRailBuild?: () => void;
	}

	let {
		i18n,
		activeMapView = 'retail',
		activeDestination = null,
		buildActive = false,
		badges = {},
		buildDisabled = false,
		railDisabled = false,
		railActive = false,
		disabledReason = null,
		onRetrySaveRead = null,
		saveReadRetryPending = false,
		onToggleBuild,
		onOpenDestination,
		onToggleRailBuild = () => {}
	}: Props = $props();

	const DESTINATIONS: readonly {
		id: BarDestination;
		icon: UiIconName;
		labelKey: TranslationKey;
		badge: AlertBadgeId;
	}[] = [
		{
			id: 'stores',
			icon: 'stores',
			labelKey: 'frame.bar.stores',
			badge: 'stores'
		},
		{
			id: 'staff',
			icon: 'people',
			labelKey: 'frame.bar.staff',
			badge: 'staff'
		},
		{
			id: 'supply',
			icon: 'box',
			labelKey: 'frame.bar.supply',
			badge: 'supply'
		},
		{
			id: 'money',
			icon: 'coin',
			labelKey: 'frame.bar.money',
			badge: 'money'
		}
	];

	function shortcutKeys(id: GameDestinationId): string {
		return getGameDestination(id)
			.shortcuts.map(({ key }) => key.toUpperCase())
			.join(' ');
	}

	function shortcutLabel(id: GameDestinationId): string {
		return getGameDestination(id)
			.shortcuts.map(({ key }) => key.toUpperCase())
			.join(' / ');
	}

	const buildLabel = $derived(i18n.t('frame.bar.build'));
	const buildShortcuts = shortcutKeys('build');
	const buildShortcutLabel = shortcutLabel('build');
	const buildIsDisabled = $derived(buildDisabled || activeMapView === 'world');
	const showRail = $derived(activeMapView === 'industry');

	function badgeCount(badge: AlertBadgeId): number {
		return badges[badge] ?? 0;
	}

	function accessibleLabel(label: string, count: number): string {
		if (count === 0) return label;
		const alerts = i18n.t(count === 1 ? 'topBar.alertCount.one' : 'topBar.alertCount.other', {
			count: i18n.format.integer(count)
		});
		return i18n.t('frame.bar.badgeLabel', { label, alerts });
	}
</script>

<nav
	class={['bottom-bar', { 'world-view': activeMapView === 'world' }]}
	aria-label={i18n.t('frame.bar.label')}
	data-frame-part="bottom-bar"
>
	{#if disabledReason || onRetrySaveRead}
		<div class="bar-notice">
			{#if disabledReason}
				<p class="disabled-copy" role="status">{disabledReason}</p>
			{/if}
			{#if onRetrySaveRead}
				<button
					type="button"
					class="save-read-retry"
					aria-label={i18n.t('controlDesk.retrySaveRead')}
					title={i18n.t('controlDesk.retrySaveRead')}
					disabled={saveReadRetryPending}
					onclick={onRetrySaveRead}
				>
					{i18n.t('controlDesk.retrySaveRead')}
				</button>
			{/if}
		</div>
	{/if}

	<div class="bar-buttons">
		<button
			type="button"
			class={['bar-button', 'bar-build', { active: buildActive || activeDestination === 'build' }]}
			aria-label={buildLabel}
			aria-pressed={buildActive || activeDestination === 'build'}
			aria-keyshortcuts={buildShortcuts}
			title={`${buildLabel} (${buildShortcutLabel})`}
			disabled={buildIsDisabled}
			onclick={onToggleBuild}
		>
			<HudIcon name="hammer" />
			<span class="bar-label">{buildLabel}</span>
		</button>

		{#if showRail}
			<button
				type="button"
				class={['bar-button', 'rail-toggle', { active: railActive }]}
				aria-label={i18n.t('railBuild.toolbar')}
				aria-pressed={railActive}
				title={i18n.t('railBuild.toolbar')}
				disabled={railDisabled}
				onclick={onToggleRailBuild}
			>
				<HudIcon name="rail" />
			</button>
		{/if}

		{#each DESTINATIONS as destination (destination.id)}
			{@const label = i18n.t(destination.labelKey)}
			{@const count = badgeCount(destination.badge)}
			{@const shortcuts = shortcutKeys(destination.id)}
			{@const shortcutText = shortcutLabel(destination.id)}
			<button
				type="button"
				class={['bar-button', { active: activeDestination === destination.id }]}
				aria-label={accessibleLabel(label, count)}
				aria-pressed={activeDestination === destination.id}
				aria-keyshortcuts={shortcuts}
				title={`${label} (${shortcutText})`}
				onclick={() => onOpenDestination(destination.id)}
			>
				<HudIcon name={destination.icon} />
				<span class="bar-label">{label}</span>
				{#if count > 0}
					<span class="bar-badge" aria-hidden="true" data-badge={destination.badge}>{count}</span>
				{/if}
			</button>
		{/each}
	</div>
</nav>

<style>
	.bottom-bar,
	.bottom-bar * {
		box-sizing: border-box;
	}

	.bottom-bar {
		position: fixed;
		left: 50%;
		bottom: var(--frame-bar-bottom);
		transform: translateX(-50%);
		z-index: 30;
		height: var(--frame-bar-height);
		padding: 0 14px;
		border: 2px solid var(--frame-outline);
		border-radius: 18px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 5px 0 var(--frame-outline),
			0 12px 22px rgb(0 0 0 / 0.35);
		color: var(--frame-cream);
		font-family: var(--font-ui);
	}

	.bar-buttons {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 100%;
	}

	.bar-button {
		position: relative;
		display: grid;
		justify-items: center;
		align-content: center;
		gap: 4px;
		width: 92px;
		height: 84px;
		padding: 0 4px 6px;
		border: 0;
		border-radius: 14px;
		background: transparent;
		color: var(--frame-cream-2);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}

	.bar-button:hover,
	.bar-button:focus-visible {
		background: #2c1a0d;
		color: #fff;
	}

	.bar-button.active {
		background: #2c1a0d;
		color: #fff;
		box-shadow: inset 0 0 0 2px var(--frame-brass-light);
	}

	.bar-button :global(svg),
	.bar-button :global(img) {
		width: 36px;
		height: 36px;
	}

	.bar-build {
		width: 104px;
		background: linear-gradient(var(--action-green), var(--action-green-dark));
		color: #fff;
		box-shadow:
			inset 0 2px 0 #a4dba5,
			0 4px 0 #245a30;
	}

	.bar-build:hover,
	.bar-build:focus-visible {
		background: linear-gradient(#64b36c, #3f8a4a);
		color: #fff;
	}

	.bar-build.active {
		box-shadow:
			inset 0 0 0 2px var(--frame-brass-light),
			0 4px 0 #245a30;
	}

	.bar-build:disabled {
		opacity: 0.38;
		filter: grayscale(1);
		cursor: not-allowed;
	}

	.bar-build :global(svg),
	.bar-build :global(img) {
		width: 32px;
		height: 32px;
	}

	.rail-toggle {
		width: 56px;
		height: 64px;
		background: #2c1a0d;
	}

	.rail-toggle.active {
		background: var(--action-red);
		color: var(--frame-cream);
		box-shadow: inset 0 0 0 2px var(--frame-brass-light);
	}

	.rail-toggle:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.bar-label {
		font-size: 14px;
		font-weight: 700;
		line-height: 1;
		white-space: nowrap;
	}

	.bar-badge {
		position: absolute;
		top: -6px;
		right: 6px;
		min-width: 24px;
		height: 24px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--action-red);
		color: #fff;
		box-shadow: 0 0 0 2px var(--frame-cream);
		display: grid;
		place-items: center;
		font-size: 13px;
		font-weight: 700;
	}

	.bar-notice {
		position: absolute;
		left: 50%;
		bottom: calc(100% + 8px);
		transform: translateX(-50%);
		display: flex;
		align-items: center;
		gap: 8px;
		max-width: min(30rem, calc(100vw - 2rem));
		padding: 4px 10px;
		border: 2px solid var(--frame-outline);
		border-radius: 10px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 4px 0 var(--frame-outline),
			0 8px 14px rgb(0 0 0 / 0.35);
		color: var(--frame-cream);
	}

	.disabled-copy {
		margin: 0;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.2;
		color: var(--frame-cream);
		overflow-wrap: anywhere;
	}

	.save-read-retry {
		flex: none;
		padding: 4px 10px;
		border: 1px solid var(--frame-outline);
		border-radius: 8px;
		background: var(--frame-cream);
		color: var(--frame-ink);
		font: inherit;
		font-size: 12px;
		font-weight: 700;
		cursor: pointer;
	}

	.save-read-retry:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	button:focus-visible {
		outline: 3px solid #7fd0f5;
		outline-offset: 2px;
	}

	.world-view .bar-build {
		opacity: 0.38;
		filter: grayscale(1);
		cursor: not-allowed;
	}

	/* A centered bar would run under the time controls, so it moves left and shrinks to fit. */
	@media (max-width: 1240px) {
		.bottom-bar {
			left: var(--frame-edge-left);
			transform: none;
			max-width: calc(
				100vw - var(--frame-edge-left) - var(--frame-time-width) - var(--frame-edge-right)
			);
		}

		.bar-button {
			min-width: 0;
		}

		.bar-notice {
			left: 0;
			transform: none;
			max-width: min(30rem, 100%);
		}
	}

	@media (max-width: 800px) {
		.bottom-bar {
			left: 12px;
			max-width: calc(100vw - 12px - var(--frame-time-width) - var(--frame-edge-right));
			padding: 0 6px;
		}

		.bar-buttons {
			gap: 2px;
		}

		.bar-button {
			padding: 0 0 6px;
		}

		.bar-label {
			font-size: 12px;
		}
	}

	@media (max-width: 600px), (max-width: 1140px) and (max-height: 480px) {
		.bottom-bar {
			left: 8px;
			right: 8px;
			bottom: var(--frame-bar-bottom);
			max-width: none;
			height: var(--frame-bar-height);
			padding: 0 6px;
			border-radius: 18px;
		}

		.bar-buttons {
			gap: 2px;
		}

		.bar-button {
			flex: 1 1 0;
			width: auto;
			min-width: 0;
			height: 64px;
			padding: 0 2px 5px;
			gap: 2px;
		}

		.rail-toggle {
			flex: 0 0 42px;
			width: 42px;
			height: 56px;
		}

		.bar-button :global(svg),
		.bar-button :global(img) {
			width: 28px;
			height: 28px;
		}

		.bar-build :global(svg),
		.bar-build :global(img) {
			width: 24px;
			height: 24px;
		}

		.bar-label {
			font-size: 12px;
		}

		.bar-badge {
			top: -4px;
			right: 0;
			min-width: 20px;
			height: 20px;
			padding: 0 4px;
			font-size: 11px;
		}

		.bar-build {
			flex: 1.15 1 0;
		}

		.bar-notice {
			left: 8px;
			right: auto;
			bottom: calc(100% + var(--frame-time-height) + 14px);
			transform: none;
			max-width: calc(100% - 16px);
			flex-wrap: wrap;
			padding: 3px 8px;
		}

		.disabled-copy {
			font-size: 11px;
		}

		.save-read-retry {
			padding: 3px 8px;
			font-size: 11px;
		}
	}
</style>
