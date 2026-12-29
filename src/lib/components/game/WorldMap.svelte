<script lang="ts">
	import { asset } from '$app/paths';
	import { WORLD_MAP_ART } from '$lib/assets/gameArt';
	import HudIcon from './HudIcon.svelte';
	import WorldLogisticsRoutes from '$lib/components/game/WorldLogisticsRoutes.svelte';
	import { localizeWorldCityStatus } from '$lib/i18n/gameCopy';
	import type { LocalizedWorldCityStatus } from '$lib/i18n/localizedTypes';
	import type { I18nBundle } from '$lib/i18n';
	import type { RouteOperationalSummary } from '$lib/game/logisticsReadModels';
	import type { WorldCityStatus } from '$lib/game/world';

	interface Props {
		statuses: WorldCityStatus[];
		i18n: I18nBundle;
		selectedCityId: string | null;
		onSelectCity: (cityId: string) => void;
		allowedCityIds?: readonly string[];
		selectionDisabled?: boolean;
		selectionDisabledReason?: string | null;
		disabledReason?: string | null;
		logisticsRouteSummaries?: readonly RouteOperationalSummary[];
		selectedLogisticsRouteId?: string | null;
		onSelectLogisticsRoute?: (routeId: string) => void;
	}

	let {
		statuses,
		i18n,
		selectedCityId,
		onSelectCity,
		allowedCityIds = statuses.map((status) => status.city.id),
		selectionDisabled = false,
		selectionDisabledReason = null,
		disabledReason = null,
		logisticsRouteSummaries = [],
		selectedLogisticsRouteId = null,
		onSelectLogisticsRoute = () => {}
	}: Props = $props();
	const allowedCitySet = $derived(new Set(allowedCityIds));

	const localizedStatuses = $derived(
		statuses.map((status) => localizeWorldCityStatus(status, i18n))
	);

	function markerPath(status: LocalizedWorldCityStatus): string {
		if (status.state === 'locked') {
			return WORLD_MAP_ART.markers.locked.path;
		}

		return status.city.kind === 'retail'
			? WORLD_MAP_ART.markers.retail.path
			: WORLD_MAP_ART.markers.industry.path;
	}

	function cityDescriptionId(status: LocalizedWorldCityStatus): string {
		return `world-city-${status.city.id}-description`;
	}

	function cityRequirementId(status: LocalizedWorldCityStatus): string {
		return `world-city-${status.city.id}-requirement`;
	}

	function cityTitleId(status: LocalizedWorldCityStatus): string {
		return `world-city-${status.city.id}-title`;
	}

	function cityDescriptionIds(status: LocalizedWorldCityStatus): string {
		return status.state === 'locked' && status.blockedReason
			? `${cityDescriptionId(status)} ${cityRequirementId(status)}`
			: cityDescriptionId(status);
	}

	function routeCityName(cityId: string): string {
		return i18n.labels.worldCity(cityId).name;
	}

	function routeStateLabel(summary: RouteOperationalSummary): string {
		return i18n.t(`logisticsPanel.states.${summary.route.state}` as never);
	}

	function routeConditionLabel(summary: RouteOperationalSummary): string {
		return i18n.t(`logisticsPanel.conditions.${summary.condition}` as never);
	}

	function routeButtonLabel(summary: RouteOperationalSummary): string {
		return i18n.t('worldMap.routeSummary' as never, {
			origin: routeCityName(summary.route.originCityId),
			destination: routeCityName(summary.route.destinationCityId),
			material: i18n.labels.material(summary.route.materialId),
			state: routeStateLabel(summary),
			condition: routeConditionLabel(summary)
		});
	}
</script>

<section class="world-map" aria-label={i18n.t('worldMap.ariaLabel')}>
	<div class="world-map-viewport">
		<img
			data-testid="world-map-background"
			class="world-map-background"
			src={asset(WORLD_MAP_ART.background.path)}
			alt=""
			aria-hidden="true"
			width="1024"
			height="1024"
			decoding="async"
			fetchpriority="high"
		/>
		<WorldLogisticsRoutes
			routes={logisticsRouteSummaries}
			cities={localizedStatuses.map((status) => status.city)}
			selectedRouteId={selectedLogisticsRouteId}
			onSelectRoute={onSelectLogisticsRoute}
		/>
		<div class="world-marker-layer" aria-hidden="true">
			{#each localizedStatuses as status (status.city.id)}
				<img
					data-testid={`world-city-marker-${status.city.id}`}
					class={{
						'world-city-marker': true,
						retail: status.city.kind === 'retail',
						industry: status.city.kind === 'industry',
						opened: status.state === 'opened',
						revealed: status.state === 'revealed',
						locked: status.state === 'locked'
					}}
					src={asset(markerPath(status))}
					alt=""
					aria-hidden="true"
					width="96"
					height="96"
					style={`--world-x: ${status.city.worldX}%; --world-y: ${status.city.worldY}%;`}
				/>
			{/each}
		</div>
	</div>

	<div class="world-node-list" aria-label={i18n.t('worldMap.cities')}>
		<div class="world-city-group" role="group" aria-label={i18n.t('worldMap.cities')}>
			{#each localizedStatuses as status (status.city.id)}
				<button
					type="button"
					class={{
						'world-node-card': true,
						retail: status.city.kind === 'retail',
						industry: status.city.kind === 'industry',
						opened: status.state === 'opened',
						revealed: status.state === 'revealed',
						locked: status.state === 'locked'
					}}
					aria-labelledby={cityTitleId(status)}
					aria-describedby={cityDescriptionIds(status)}
					aria-current={selectedCityId === status.city.id ? 'true' : undefined}
					aria-expanded={selectedCityId === status.city.id}
					disabled={selectionDisabled || !allowedCitySet.has(status.city.id)}
					onclick={() => {
						if (!selectionDisabled && allowedCitySet.has(status.city.id))
							onSelectCity(status.city.id);
					}}
				>
					<img
						class="city-list-art"
						src={asset(markerPath(status))}
						alt=""
						width="40"
						height="40"
					/><strong id={cityTitleId(status)}>{status.city.name}</strong>
					<span class="sr-only" id={cityDescriptionId(status)}>
						{status.kindLabel} - {status.stateLabel}. {status.city.specialtySummary}
					</span>
					{#if status.state === 'opened'}
						<span class="city-operating">
							<HudIcon name={status.city.kind === 'retail' ? 'retail' : 'industry'} />
							{i18n.format.integer(
								status.city.kind === 'retail' ? status.storeCount : status.buildingCount
							)}
							<span
								>{status.city.kind === 'retail'
									? i18n.t('worldMap.revenuePerDay', {
											revenue: i18n.format.currency(status.latestRevenue ?? 0)
										})
									: i18n.t('worldMap.stockHeld', {
											stock: i18n.format.integer(status.warehouseStock ?? 0)
										})}</span
							>
						</span>
					{:else if status.state === 'revealed'}
						<span class="city-operating"
							><HudIcon name="lock" />{i18n.format.currency(status.city.openingCost)}</span
						>
					{/if}
					{#if status.state === 'locked' && status.blockedReason}
						<small id={cityRequirementId(status)}>{status.blockedReason}</small>
					{/if}
					{#if !allowedCitySet.has(status.city.id) && disabledReason}
						<small>{disabledReason}</small>
					{/if}
				</button>
			{/each}
		</div>
		{#if logisticsRouteSummaries.length > 0}
			<div class="world-route-group" role="group" aria-label={i18n.t('worldMap.routes')}>
				{#each logisticsRouteSummaries as summary (summary.route.id)}
					<button
						type="button"
						class={{
							'world-node-card': true,
							'world-route-card': true,
							active: summary.route.state === 'active',
							paused: summary.route.state === 'paused',
							selected: selectedLogisticsRouteId === summary.route.id
						}}
						aria-label={routeButtonLabel(summary)}
						aria-current={selectedLogisticsRouteId === summary.route.id ? 'true' : undefined}
						onclick={() => onSelectLogisticsRoute(summary.route.id)}
					>
						<strong>
							{routeCityName(summary.route.originCityId)} → {routeCityName(
								summary.route.destinationCityId
							)}
						</strong>
						<span>{i18n.labels.material(summary.route.materialId)}</span>
						<small>{routeStateLabel(summary)} · {routeConditionLabel(summary)}</small>
					</button>
				{/each}
			</div>
		{/if}
	</div>
	{#if selectionDisabled && selectionDisabledReason}
		<p class="blocked-reason" role="status">{selectionDisabledReason}</p>
	{/if}
</section>

<style>
	.world-map {
		container-type: size;
		position: relative;
		height: 100%;
		min-height: 0;
		overflow: hidden;
		background: var(--walnut-900);
		color: var(--paper-100);
	}

	.world-map-viewport {
		position: absolute;
		width: max(100cqw, 100cqh);
		height: max(100cqw, 100cqh);
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
	}

	.world-map-background {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		object-position: center;
		filter: saturate(0.9) contrast(0.94) brightness(0.82);
	}

	.world-marker-layer {
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
	}

	.world-city-marker {
		position: absolute;
		left: var(--world-x);
		top: var(--world-y);
		width: clamp(2.5rem, 6vw, 4.2rem);
		height: clamp(2.5rem, 6vw, 4.2rem);
		object-fit: contain;
		transform: translate(-50%, -82%);
		filter: drop-shadow(0 0.28rem 0.22rem rgba(18, 13, 8, 0.5));
	}

	.world-city-marker.revealed {
		filter: drop-shadow(0 0 0.45rem rgba(245, 232, 192, 0.88))
			drop-shadow(0 0.28rem 0.22rem rgba(18, 13, 8, 0.5));
	}

	.world-city-marker.locked {
		opacity: 0.64;
		filter: grayscale(0.22) drop-shadow(0 0.22rem 0.18rem rgba(18, 13, 8, 0.45));
	}

	.world-node-list {
		--world-list-top: calc(var(--frame-edge-top) + var(--scenario-strip-space, 0px));
		position: absolute;
		left: var(--frame-edge-left);
		/* Below the challenge strip when the page shows one. */
		top: var(--world-list-top);
		bottom: calc(var(--frame-edge-bottom) + var(--frame-gap));
		z-index: 3;
		display: grid;
		gap: 0.5rem;
		width: min(20rem, calc(100% - var(--frame-edge-left) - var(--frame-edge-right)));
		overflow: auto;
	}

	.world-city-group,
	.world-route-group {
		display: grid;
		gap: 0.5rem;
	}

	.world-route-group {
		border-top: 1px solid color-mix(in srgb, var(--brass-500) 52%, transparent);
		padding-top: 0.5rem;
	}

	.world-node-card {
		display: grid;
		gap: 0.2rem;
		width: 100%;
		border: 1px solid var(--brass-500);
		border-radius: 2px;
		background: var(--paper-100);
		color: var(--ink-700);
		padding: 0.6rem 0.7rem;
		text-align: left;
		box-shadow: var(--shadow-paper);
	}

	.world-node-card:hover,
	.world-node-card:focus-visible,
	.world-node-card[aria-current='true'] {
		border-color: var(--paper-50);
		outline: 2px solid var(--brass-300);
		outline-offset: 1px;
	}

	.world-node-card.industry {
		border-left: 0.35rem solid var(--moss);
	}

	.world-node-card.retail {
		border-left: 0.35rem solid var(--brass-500);
	}

	.world-route-card {
		border-left: 0.35rem solid var(--moss);
	}

	.world-route-card.paused {
		border-left-style: dashed;
		background: var(--paper-200);
	}

	.world-route-card.selected {
		border-color: var(--wax-red);
		outline: 2px solid var(--wax-red);
		outline-offset: 1px;
	}

	.world-node-card.locked {
		color: var(--ink-500);
		background: var(--paper-200);
	}

	strong {
		font-family: var(--font-display);
		font-size: 1rem;
		font-weight: 400;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	span,
	small,
	p {
		font-family: var(--font-ui);
		min-width: 0;
		overflow-wrap: anywhere;
	}

	span {
		color: var(--brass-700);
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	small {
		font-size: 0.82rem;
		line-height: 1.35;
	}

	/* Desktop maps run edge-to-edge behind the in-flow guidance card, so the
	   list itself reserves the measured card height plus the card's bottom
	   clearance. Phones instead inset the map surface above the card. */
	@media (min-width: 601px) {
		:global(.map-layout.opening-guidance-visible .map-surface) .world-node-list {
			--world-list-bottom-reserve: calc(
				var(--frame-float-bottom) + var(--og-card-h, 0px) + var(--frame-gap)
			);
			/* The reserve is only a preference in short windows: lift toward the
			   frame top when that preserves it, never above the challenge strip. */
			top: max(
				calc(var(--frame-edge-top) + var(--scenario-strip-space, 0px)),
				min(
					var(--world-list-top),
					calc(100% - var(--world-list-bottom-reserve) - var(--world-list-reserve))
				)
			);
			bottom: var(--world-list-bottom-reserve);
		}
	}

	/* Inside the page's positioned map surface the world map fills the phone
	   inset instead of keeping the standalone 34rem floor. */
	@media (max-width: 600px), (max-width: 1140px) and (max-height: 480px) {
		:global(.map-surface) .world-map {
			min-height: 0;
		}
	}

	@media (max-width: 820px) {
		.world-map {
			min-height: 34rem;
		}

		.world-node-list {
			--world-list-top: max(
				calc(50% + 0.5rem),
				calc(var(--frame-edge-top) + var(--scenario-strip-space, 0px))
			);
		}
	}
	/* Up to 1140px the time controls sit in a row above the bar, which can
	   reach under the list. */
	@media (max-width: 1140px) {
		.world-node-list {
			bottom: var(--frame-float-bottom);
		}
	}
	@media (max-width: 600px) {
		/* The page's phone map surface already starts below the strip. Without
		   guidance it ends at the bar, so the list keeps the time cluster's
		   extra clearance; with guidance the surface already ends at the card. */
		:global(.map-surface) .world-node-list {
			--world-list-top: max(calc(50% + 0.5rem), var(--scenario-strip-space, 0px));
			bottom: calc(var(--frame-float-bottom) - var(--frame-edge-bottom));
		}

		:global(.map-layout.opening-guidance-visible .map-surface) .world-node-list {
			bottom: var(--frame-gap);
		}
	}

	@media (min-width: 601px) and (max-width: 1140px) and (max-height: 480px) {
		:global(.map-surface) .world-node-list,
		:global(.map-layout.opening-guidance-visible .map-surface) .world-node-list {
			--world-list-top: var(--frame-edge-top);
			top: var(--world-list-top);
			bottom: var(--frame-float-bottom);
			width: var(--world-list-width, min(14rem, 36vw));
		}
	}

	.world-city-group .world-node-card {
		position: relative;
		padding-left: 3.6rem;
		min-height: 74px;
		align-content: center;
	}
	.city-list-art {
		position: absolute;
		left: 0.5rem;
		top: 0.5rem;
		object-fit: contain;
	}
	.world-node-card > span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.world-node-card > small {
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.world-node-list {
		align-content: start;
	}
	.city-operating,
	.city-operating span {
		color: var(--ink-700);
		font: 12px var(--font-mono);
		letter-spacing: 0;
		text-transform: none;
	}
	.city-operating {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.city-operating :global(svg),
	.city-operating :global(.hud-icon-image) {
		width: 14px;
		height: 14px;
		flex-shrink: 0;
	}
	.world-node-card strong {
		font-weight: 700;
	}
	.world-node-card.locked small {
		color: var(--wax-red);
		font: 12px var(--font-mono);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
