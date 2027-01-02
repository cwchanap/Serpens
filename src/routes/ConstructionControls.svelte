<script lang="ts">
	import BuildMenu from '$lib/components/game/BuildMenu.svelte';
	import GameDock from '$lib/components/game/GameDock.svelte';
	import HudIcon from '$lib/components/game/HudIcon.svelte';
	import type { ProductId } from '$lib/game/types';
	import type { MapViewId } from '$lib/game/mapViewKeepAlive';
	import type { I18nBundle } from '$lib/i18n';
	import type { createConstructionUi } from './constructionUi.svelte';

	interface Props {
		ui: ReturnType<typeof createConstructionUi>;
		i18n: I18nBundle;
		view: MapViewId;
		/** True while the guidance card owns the bottom strip: the plaque slots above it. */
		guidanceVisible: boolean;
		/** True when the strip-to-guidance gap cannot fit the map toggle. */
		mapToggleBelowGuidance: boolean;
		/** True while a side drawer owns the right edge: the plaque stays clear of it. */
		drawerOpen: boolean;
		/** True while the challenge objectives are open: they can reach down to the plaque's slot. */
		objectivesExpanded: boolean;
		/** True while the Goals modal is open: it covers the toggle's slot. */
		goalsOpen: boolean;
		showTracks: boolean;
		inspectLand: boolean;
		activeCityHasStore: boolean;
		onToggleTracks(): void;
		onToggleInspectLand(): void;
		onOpenAdvisor(productId?: ProductId): void;
	}

	let {
		ui,
		i18n,
		view,
		guidanceVisible,
		mapToggleBelowGuidance,
		drawerOpen,
		objectivesExpanded,
		goalsOpen,
		showTracks,
		inspectLand,
		activeCityHasStore,
		onToggleTracks,
		onToggleInspectLand,
		onOpenAdvisor
	}: Props = $props();

	let statusElement = $state<HTMLElement | null>(null);
	let statusHeight = $state(0);

	$effect(() => {
		const layout = statusElement?.closest<HTMLElement>('.map-layout');
		if (!layout) return;
		const guidanceClearance = guidanceVisible ? 'var(--og-card-h, 0px) + 0.5rem + ' : '';
		layout.style.setProperty(
			'--placement-status-clearance',
			`calc(${guidanceClearance}${statusHeight}px + 0.5rem)`
		);
		return () => layout.style.removeProperty('--placement-status-clearance');
	});
</script>

{#if ui.isPlacementModeActive}
	<div
		bind:this={statusElement}
		bind:clientHeight={statusHeight}
		class="plaque-slot placement-status plaque z-[26]"
		class:opening-guidance-visible={guidanceVisible}
		class:drawer-open={drawerOpen}
		role="status"
		aria-label={i18n.t('route.placement.status')}
	>
		<span>{ui.placementStatusText}</span>
		<button type="button" class="btn-danger" onclick={ui.cancel}>
			{i18n.t('route.placement.cancel')}
		</button>
	</div>
{:else if view === 'industry' && !ui.isMenuOpen && !objectivesExpanded}
	<button
		type="button"
		class="plaque-slot map-toggle z-[26]"
		class:opening-guidance-visible={guidanceVisible}
		class:below-guidance={mapToggleBelowGuidance}
		class:drawer-open={drawerOpen}
		aria-pressed={showTracks}
		onclick={onToggleTracks}
	>
		<HudIcon name="rail" />
		{i18n.t('mapRenderer.showTracks')}
	</button>
{:else if view === 'retail' && activeCityHasStore && !ui.isMenuOpen && !goalsOpen && !objectivesExpanded}
	<button
		type="button"
		class="plaque-slot map-toggle z-[26]"
		class:opening-guidance-visible={guidanceVisible}
		class:below-guidance={mapToggleBelowGuidance}
		class:drawer-open={drawerOpen}
		aria-pressed={inspectLand}
		onclick={onToggleInspectLand}
	>
		<HudIcon name="footsteps" />
		{i18n.t('mapRenderer.inspectLand')}
	</button>
{/if}
{#if ui.isMenuOpen && view !== 'world'}
	<GameDock
		kind="tray"
		title={i18n.t('buildMenu.dialog')}
		closeLabel={i18n.t('buildMenu.close')}
		onClose={ui.closeMenu}
		variant="wide"
		scrollResetKey={view}
	>
		{#key view}
			<BuildMenu
				activeMapView={view === 'industry' ? 'industry' : 'retail'}
				{i18n}
				retailOptions={ui.retailBuildOptions}
				industryOptions={ui.industrialBuildOptions}
				industryLockedReason={ui.industryLockedReason}
				availableMaterialIds={ui.availableMaterialIds}
				storeProductIds={ui.storeProductIds}
				canOpenStore={ui.canOpenStore}
				canFinanceRetailStore={ui.canFinanceRetailStore}
				canBuildIndustrialBuilding={ui.canBuildIndustrialBuilding}
				canFinanceIndustrialBuilding={ui.canFinanceIndustrialBuilding}
				allowedRetailArchetypeIds={ui.allowedRetailArchetypeIds}
				allowedIndustryBuildingTypeIds={ui.allowedIndustryBuildingTypeIds}
				disabledReason={ui.menuDisabledReason}
				onChooseRetail={ui.armRetail}
				onChooseIndustry={ui.armIndustry}
				{onOpenAdvisor}
			/>
		{/key}
	</GameDock>
{/if}

<style>
	.plaque-slot {
		position: absolute;
		left: 6rem;
		bottom: var(--frame-float-bottom);
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.placement-status {
		max-width: min(32rem, calc(100vw - var(--frame-edge-left) - var(--frame-edge-right)));
		padding: 0.65rem 0.8rem;
	}

	/* While the guidance card owns the bottom strip, the plaque takes the
	   non-overlapping slot directly above the measured card. --frame-float-bottom
	   is the same clearance the card uses above the bottom bar and time controls;
	   the measured card height is inherited through --og-card-h from the root layout. */
	.plaque-slot.opening-guidance-visible {
		bottom: calc(var(--frame-float-bottom) + var(--og-card-h, 0px) + 0.5rem);
	}

	/* The page uses this only for cramped short-landscape layouts, where the
	   lane below guidance is clear of the right-hand time controls. The card's
	   bottom edge is frame-float-bottom from the viewport bottom, so subtracting
	   the toggle height plus 0.5rem puts the toggle directly under it. */
	.plaque-slot.map-toggle.below-guidance {
		bottom: calc(var(--frame-float-bottom) - 48px - 0.5rem);
	}

	/* Above the phone breakpoint a side drawer owns the right edge of the map:
	   cap the plaque to the free band beside the wide drawer and let Cancel
	   wrap under the message instead of disappearing beneath it. */
	@media (min-width: 601px) {
		.placement-status.drawer-open {
			max-width: calc(
				100vw - 6rem - var(--frame-edge-right) - var(--frame-drawer-wide-width) - 0.5rem
			);
			flex-wrap: wrap;
		}
	}

	.placement-status span {
		min-width: 0;
		color: var(--ink-700);
		font-family: var(--font-body);
		font-size: 0.9rem;
		font-style: italic;
	}

	.map-toggle {
		min-height: 48px;
		padding: 0 16px 0 10px;
		border: 2px solid var(--frame-outline);
		border-radius: 14px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 4px 0 var(--frame-outline),
			0 8px 14px rgb(0 0 0 / 0.35);
		color: var(--frame-cream);
		font-family: var(--font-ui);
		font-size: 14px;
		font-weight: 700;
		cursor: pointer;
	}

	.map-toggle:hover,
	.map-toggle:focus-visible {
		color: #fff;
	}

	.map-toggle[aria-pressed='true'] {
		background: #2c1a0d;
		box-shadow:
			inset 0 0 0 3px var(--frame-brass-light),
			0 4px 0 var(--frame-outline);
	}

	.map-toggle :global(svg),
	.map-toggle :global(img) {
		width: 28px;
		height: 28px;
	}

	@media (max-width: 600px) {
		.placement-status {
			left: 0.5rem;
		}
	}

	/* The drawer leaves no room beside it here, or is a bottom sheet over the whole width. */
	@media (max-width: 700px) {
		.map-toggle.drawer-open {
			display: none;
		}
	}
</style>
