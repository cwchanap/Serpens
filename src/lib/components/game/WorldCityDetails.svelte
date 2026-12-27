<script lang="ts">
	import { asset } from '$app/paths';
	import { getIndustrialBuildingArt, getProductArt, getStoreArt } from '$lib/assets/gameArt';
	import HudIcon from './HudIcon.svelte';
	import { localizeTransfer } from '$lib/components/game/logisticsPanel';
	import { localizeWorldCityStatus } from '$lib/i18n/gameCopy';
	import type { I18nBundle } from '$lib/i18n';
	import type { RouteOperationalSummary } from '$lib/game/logisticsReadModels';
	import type { ProductId, TransferOrder } from '$lib/game/types';
	import type { WorldCityStatus } from '$lib/game/world';

	interface Props {
		status: WorldCityStatus;
		i18n: I18nBundle;
		onOpenCity: (cityId: string) => void;
		onFinanceCity: (cityId: string) => void;
		canOpenWorldCity?: boolean;
		canFinanceWorldCity?: boolean;
		allowedCityIds?: readonly string[];
		disabledReason?: string | null;
		logisticsRouteSummaries?: readonly RouteOperationalSummary[];
		latestDeliveredTransfer?: TransferOrder | null;
	}

	let {
		status,
		i18n,
		onOpenCity,
		onFinanceCity,
		canOpenWorldCity = true,
		canFinanceWorldCity = true,
		allowedCityIds = [status.city.id],
		disabledReason = null,
		logisticsRouteSummaries = [],
		latestDeliveredTransfer = null
	}: Props = $props();

	const selectedStatus = $derived(localizeWorldCityStatus(status, i18n));
	const allowedCitySet = $derived(new Set(allowedCityIds));
	const specialties = $derived(
		Object.entries(selectedStatus.city.retailDemandProfile)
			.filter(([, multiplier]) => multiplier > 1)
			.sort((a, b) => b[1] - a[1])
	);
	const cityRoutes = $derived(
		logisticsRouteSummaries.filter(
			({ route }) =>
				route.originCityId === selectedStatus.city.id ||
				route.destinationCityId === selectedStatus.city.id
		).length
	);
	const latestDelivery = $derived(
		selectedStatus.city.kind === 'industry' &&
			latestDeliveredTransfer?.status === 'delivered' &&
			latestDeliveredTransfer.destinationCityId === selectedStatus.city.id
			? localizeTransfer(latestDeliveredTransfer, i18n)
			: null
	);

	function inspectorReasonId(): string {
		return `world-city-${selectedStatus.city.id}-reason`;
	}

	function deliveryTitleId(): string {
		return `world-city-${selectedStatus.city.id}-delivery-title`;
	}
</script>

<div class="world-inspector paper" id={`world-city-${selectedStatus.city.id}-inspector`}>
	<div class="city-hero" title={selectedStatus.city.specialtySummary}>
		<img
			class="city-cover"
			src={asset(
				selectedStatus.city.kind === 'retail'
					? getStoreArt('boutique').path
					: getIndustrialBuildingArt('snack-factory')
			)}
			alt=""
			width="380"
			height="140"
		/>
		<p class="eyebrow">
			{i18n.t(`worldMap.cityEyebrow.${selectedStatus.city.kind}` as never)} · {selectedStatus.stateLabel}
		</p>
		<h2>{selectedStatus.city.name}</h2>
	</div>
	<p class="city-description sr-only">{selectedStatus.city.specialtySummary}</p>
	<dl class="city-metrics">
		<div>
			<dt>
				{i18n.t(
					selectedStatus.city.kind === 'retail' ? 'worldMap.peakDemand' : 'worldMap.resources'
				)}
			</dt>
			<dd>
				{selectedStatus.city.kind === 'retail'
					? `${i18n.format.decimal(Math.max(1, ...specialties.map(([, value]) => value)))}×`
					: (selectedStatus.city.industryResourceProfile?.resourceIds.length ?? 0)}
			</dd>
		</div>
		<div>
			<dt>
				{i18n.t(
					selectedStatus.city.kind === 'retail' ? 'worldMap.storeCapacity' : 'worldMap.buildings'
				)}
			</dt>
			<dd>
				{selectedStatus.city.kind === 'retail'
					? `+${selectedStatus.city.storeCapBonus}`
					: selectedStatus.buildingCount}
			</dd>
		</div>
		<div>
			<dt aria-label={i18n.t('worldMap.routes')}>{i18n.t('worldMap.routesShort')}</dt>
			<dd>{cityRoutes}</dd>
		</div>
	</dl>
	{#if specialties.length}<div class="specialties" aria-label={i18n.t('worldMap.specialties')}>
			<span>{i18n.t('worldMap.specialties')}</span>
			{#each specialties as [productId, multiplier] (productId)}<img
					src={asset(getProductArt(productId as ProductId).path)}
					alt={i18n.labels.productCategory(productId as ProductId)}
					title={`${i18n.labels.productCategory(productId as ProductId)} · ${multiplier}×`}
					width="32"
					height="32"
				/>{/each}
		</div>{/if}
	{#if latestDelivery}
		<section class="latest-delivery" aria-labelledby={deliveryTitleId()}>
			<p class="eyebrow" id={deliveryTitleId()}>{i18n.t('worldMap.latestDeliveryTitle')}</p>
			<p>
				{i18n.t('worldMap.latestDeliveryRow', {
					day: i18n.format.integer(latestDelivery.arrivalOnDay),
					quantity: i18n.format.integer(latestDelivery.quantity),
					material: latestDelivery.materialLabel,
					origin: latestDelivery.originLabel,
					destination: latestDelivery.destinationLabel
				})}
			</p>
		</section>
	{/if}
	<div class="city-actions">
		{#if selectedStatus.state === 'revealed' && allowedCitySet.has(selectedStatus.city.id)}
			{#if canOpenWorldCity}
				<button
					type="button"
					class="open-city"
					aria-label={i18n.t('worldMap.openForCash', {
						cash: i18n.format.currency(selectedStatus.city.openingCost)
					})}
					disabled={!selectedStatus.canOpen}
					aria-describedby={selectedStatus.blockedReason ? inspectorReasonId() : undefined}
					onclick={() => {
						if (selectedStatus.canOpen) onOpenCity(selectedStatus.city.id);
					}}
				>
					<HudIcon name="lock" />{i18n.format.currency(selectedStatus.city.openingCost)}
				</button>
			{/if}
			{#if selectedStatus.financeOffer && canFinanceWorldCity}
				<button
					type="button"
					class="finance-city"
					aria-label={i18n.t('financePanel.financedPurchase.financeOpening')}
					title={i18n.t('financePanel.financedPurchase.financeOpening')}
					onclick={() => onFinanceCity(selectedStatus.city.id)}
				>
					<HudIcon name="finance" />
				</button>
			{/if}
			{#if !canOpenWorldCity && (!selectedStatus.financeOffer || !canFinanceWorldCity) && disabledReason}
				<p id={inspectorReasonId()} class="blocked-reason">
					{disabledReason}
				</p>
			{/if}
			{#if selectedStatus.blockedReason && canOpenWorldCity}
				<p id={inspectorReasonId()} class="blocked-reason">
					{selectedStatus.blockedReason}
				</p>
			{/if}
		{:else if selectedStatus.state === 'revealed'}
			<p id={inspectorReasonId()} class="blocked-reason">
				{disabledReason}
			</p>
		{:else if selectedStatus.state === 'locked'}
			<p id={inspectorReasonId()} class="blocked-reason">
				{selectedStatus.blockedReason}
			</p>
		{:else}
			<p>
				{i18n.t('copy.worldCity.openedSummary' as never, {
					storeCount: i18n.format.integer(selectedStatus.storeCount),
					buildingCount: i18n.format.integer(selectedStatus.buildingCount)
				})}
			</p>
		{/if}
	</div>
</div>

<style>
	.world-inspector {
		display: grid;
		gap: 12px;
		align-content: start;
		padding: 12px;
		color: var(--ink-700);
	}

	.eyebrow {
		margin: 0;
		color: var(--brass-700);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
	}

	h2 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.25rem;
		font-weight: 400;
	}

	.world-inspector p {
		margin: 0;
		font-size: 11px;
		line-height: 1.3;
	}

	.open-city {
		border: 1px solid var(--ink-900);
		border-radius: 2px;
		background: var(--moss);
		color: var(--paper-50);
		padding: 8px 12px;
		font-family: var(--font-ui);
		font-size: 0.88rem;
		font-weight: 700;
	}

	.open-city:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.finance-city {
		border: 1px solid var(--brass-700);
		border-radius: 2px;
		background: var(--paper-50);
		color: var(--ink-700);
		padding: 0.55rem 0.8rem;
		font-family: var(--font-ui);
		font-size: 0.84rem;
		font-weight: 700;
	}

	.blocked-reason {
		color: var(--ink-500);
	}

	.city-hero {
		position: relative;
		height: 150px;
		margin: -12px -12px 0;
		padding: 100px 12px 8px;
		isolation: isolate;
		background: #201708;
		color: var(--paper-50);
	}
	.city-hero::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: -1;
		background: linear-gradient(transparent 30%, #201708 100%);
	}
	.city-cover {
		position: absolute;
		inset: 0;
		z-index: -2;
		width: 100%;
		height: 150px;
		object-fit: cover;
		object-position: center;
	}
	.city-metrics {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin: 0;
	}
	.city-metrics > div {
		background: var(--paper-50);
		padding: 10px 6px;
		border: 1px solid var(--paper-edge);
		text-align: center;
	}
	.city-metrics dt {
		font: 700 9px var(--font-ui);
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--brass-700);
	}
	.city-metrics dd {
		margin: 0.2rem 0 0;
		font: 700 18px var(--font-mono);
	}
	.specialties {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		background: var(--paper-50);
		padding: 8px;
		border: 1px solid var(--paper-edge);
		min-height: 50px;
	}
	.specialties img {
		object-fit: contain;
	}
	.latest-delivery {
		display: grid;
		gap: 4px;
		background: var(--paper-50);
		padding: 8px;
		border: 1px solid var(--paper-edge);
	}
	.city-hero .eyebrow {
		color: var(--brass-300);
		font-size: 10px;
		letter-spacing: 0.14em;
	}
	.city-hero h2 {
		font: 700 26px/1.1 var(--font-display);
	}
	.city-actions {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 8px;
	}
	.city-actions > p {
		grid-column: 1 / -1;
	}
	.city-actions button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		height: 44px;
	}
	.open-city {
		font-family: var(--font-mono);
	}
	.open-city:only-child {
		grid-column: 1 / -1;
	}
	.city-actions :global(svg),
	.city-actions :global(.hud-icon-image) {
		width: 18px;
		height: 18px;
	}
	.specialties > span {
		font-size: 9px;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
