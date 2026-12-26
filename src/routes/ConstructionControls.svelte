<script lang="ts">
	import BuildMenu from '$lib/components/game/BuildMenu.svelte';
	import GameTray from '$lib/components/game/GameTray.svelte';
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
		/** True while a side drawer owns the right edge: the plaque stays clear of it. */
		drawerOpen: boolean;
		onOpenAdvisor(productId?: ProductId): void;
	}

	let { ui, i18n, view, guidanceVisible, drawerOpen, onOpenAdvisor }: Props = $props();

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
		class="placement-status plaque z-[26]"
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
{/if}
{#if ui.isMenuOpen && view !== 'world'}
	<GameTray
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
	</GameTray>
{/if}

<style>
	.placement-status {
		position: absolute;
		left: 6rem;
		bottom: var(--frame-float-bottom);
		display: flex;
		align-items: center;
		gap: 0.6rem;
		max-width: min(32rem, calc(100vw - var(--frame-edge-left) - var(--frame-edge-right)));
		padding: 0.65rem 0.8rem;
	}

	/* While the guidance card owns the bottom strip, the plaque takes the
	   non-overlapping slot directly above the measured card. --frame-float-bottom
	   is the same clearance the card uses above the bottom bar and time controls;
	   the measured card height is inherited through --og-card-h from the root layout. */
	.placement-status.opening-guidance-visible {
		bottom: calc(var(--frame-float-bottom) + var(--og-card-h, 0px) + 0.5rem);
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

	@media (max-width: 600px) {
		.placement-status {
			left: 0.5rem;
		}
	}
</style>
