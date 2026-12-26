<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { MapViewId } from '$lib/game/mapViewKeepAlive';
	import { SUPPORTED_LOCALE_METADATA, type I18nBundle, type SupportedLocale } from '$lib/i18n';

	interface Props {
		activeMapView: MapViewId;
		i18n: I18nBundle;
		activeLocale: SupportedLocale;
		onSelectView: (view: MapViewId) => void;
		onSelectLocale: (locale: SupportedLocale) => void;
		onOpenEvents: () => void;
		onOpenShortcutHelp: () => void;
		menuContent?: Snippet;
	}

	let {
		activeMapView,
		i18n,
		activeLocale,
		onSelectView,
		onSelectLocale,
		onOpenEvents,
		onOpenShortcutHelp,
		menuContent
	}: Props = $props();

	const views: Array<{
		id: MapViewId;
		eyebrowKey: 'route.mapEyebrow.retail' | 'route.mapEyebrow.industry' | 'route.mapEyebrow.world';
	}> = [
		{ id: 'retail', eyebrowKey: 'route.mapEyebrow.retail' },
		{ id: 'industry', eyebrowKey: 'route.mapEyebrow.industry' },
		{ id: 'world', eyebrowKey: 'route.mapEyebrow.world' }
	];

	function handleLocaleChange(event: Event): void {
		onSelectLocale((event.currentTarget as HTMLSelectElement).value as SupportedLocale);
	}
</script>

<div class="game-menu">
	<div class="menu-section">
		<p class="menu-label">{i18n.t('gameMenu.mapView')}</p>
		<div class="views" role="group" aria-label={i18n.t('gameMenu.mapView')}>
			{#each views as view (view.id)}
				<button
					type="button"
					class="view-tab"
					class:active-view={activeMapView === view.id}
					aria-label={i18n.t(view.eyebrowKey)}
					aria-pressed={activeMapView === view.id}
					onclick={() => onSelectView(view.id)}
				>
					{i18n.labels.mapView(view.id)}
				</button>
			{/each}
		</div>
	</div>
	<div class="menu-section">
		<label class="menu-label" for="language-selector">{i18n.t('gameMenu.language')}</label>
		<select
			id="language-selector"
			class="language-selector"
			aria-label={i18n.t('gameMenu.language')}
			data-testid="language-selector"
			value={activeLocale}
			onchange={handleLocaleChange}
		>
			{#each SUPPORTED_LOCALE_METADATA as locale (locale.id)}
				<option value={locale.id}>{locale.label}</option>
			{/each}
		</select>
	</div>
	<div class="menu-section menu-entries">
		<button type="button" class="menu-entry" onclick={onOpenEvents}>
			{i18n.labels.destination('events')}
		</button>
		<button type="button" class="menu-entry" onclick={onOpenShortcutHelp}>
			{i18n.t('shortcutCheatSheet.dialog')}
		</button>
	</div>
	{#if menuContent}
		{@render menuContent()}
	{/if}
</div>

<style>
	.game-menu {
		display: grid;
		gap: 0.7rem;
		width: 100%;
		color: var(--frame-cream);
	}

	.menu-section {
		display: grid;
		gap: 0.4rem;
	}

	.menu-label {
		margin: 0;
		font-family: var(--font-ui);
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--brass-300);
	}

	.views {
		display: flex;
		border: 1px solid var(--brass-500);
		border-radius: 2px;
		overflow: hidden;
	}

	.view-tab {
		flex: 1;
		border: 0;
		border-right: 1px solid var(--brass-500);
		background: var(--paper-50);
		color: var(--ink-500);
		font-family: var(--font-ui);
		font-size: 0.85rem;
		font-weight: 600;
		padding: 0.5rem 0.85rem;
	}

	.views .view-tab:last-child {
		border-right: 0;
	}

	.view-tab.active-view {
		background: var(--paper-300);
		color: var(--ink-900);
		font-weight: 700;
	}

	.language-selector {
		width: 100%;
		border: 1px solid var(--paper-edge);
		border-radius: 2px;
		background: var(--paper-50);
		color: var(--ink-700);
		font-family: var(--font-ui);
		font-size: 0.85rem;
		padding: 0.55rem 0.65rem;
	}

	.menu-entry {
		width: 100%;
		text-align: left;
		border: 1px solid var(--paper-edge);
		border-radius: 2px;
		background: var(--paper-50);
		color: var(--ink-700);
		font-family: var(--font-ui);
		font-size: 0.85rem;
		font-weight: 600;
		padding: 0.45rem 0.6rem;
	}

	.menu-entry:hover,
	.menu-entry:focus-visible {
		background: var(--paper-200);
		border-color: var(--brass-500);
	}
</style>
