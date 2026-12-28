<script lang="ts">
	import { tick } from 'svelte';
	import { asset } from '$app/paths';
	import { getProductArt, getStoreArt } from '$lib/assets/gameArt';
	import { buildStockStatusContextsByStore } from '$lib/game/alerts';
	import { summarizeStoreStaffing } from '$lib/game/staffing';
	import { getAffectedStockProductIds, getStoreProductStatus } from '$lib/game/stock';
	import type { DailyStoreReport, GameState, ProductId, Store, WorldCityId } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { localizeStockStatus, storeDisplayName } from '$lib/i18n/gameCopy';
	import HudIcon from './HudIcon.svelte';
	import {
		buildRetailCitySupplyViews,
		RETAIL_SUPPLY_IMPORTS_ONLY_VALUE,
		type RetailCitySupplyView
	} from './retailSupplySources';
	import RuleButtons from './RuleButtons.svelte';
	import type { SetRule } from './ruleButtons';

	interface Props {
		i18n: I18nBundle;
		game: GameState;
		latestReports: DailyStoreReport[];
		/** City whose supply choice takes focus after a supply handoff. */
		focusedSupplyCityId?: string | null;
		/** The handoff is answered; keeping it would take the focus back on every new day. */
		onSupplyFocused?: () => void;
		onOpenStore: (storeId: string, productId: ProductId | null) => void;
		onBuildStore: () => void;
		onSetSupplySource: (retailCityId: string, supplyCityId: string | null) => void;
		onSetRule: SetRule;
		canBuildStore?: boolean;
		canSetSupplySource?: boolean;
		canUpdateCompanyRules?: boolean;
		canUpdateScopedRules?: boolean;
		disabledReason?: string | null;
	}

	let {
		i18n,
		game,
		latestReports,
		focusedSupplyCityId = null,
		onSupplyFocused,
		onOpenStore,
		onBuildStore,
		onSetSupplySource,
		onSetRule,
		canBuildStore = true,
		canSetSupplySource = true,
		canUpdateCompanyRules = true,
		canUpdateScopedRules = true,
		disabledReason = null
	}: Props = $props();

	const supplyViews = $derived(buildRetailCitySupplyViews(game, i18n));
	const stockContexts = $derived(buildStockStatusContextsByStore(game));
	const grouped = $derived(supplyViews.length > 1);

	interface StoreRow {
		store: Store;
		name: string;
		revenue: string;
		profit: number | null;
		missing: { productId: ProductId; label: string } | null;
		shortStaffed: boolean;
	}

	const rows = $derived(
		game.stores.map((store, index): StoreRow => {
			const report = latestReports.find((candidate) => candidate.storeId === store.id);
			const contexts = stockContexts.get(store.id);
			const name = storeDisplayName(store, index + 1, i18n);
			const missingId = getAffectedStockProductIds(store.products, contexts)[0];
			const missing = store.products.find((product) => product.productId === missingId);
			const { shortage } = summarizeStoreStaffing(game, store);
			return {
				store,
				name,
				revenue: report ? i18n.format.currency(report.revenue) : '—',
				profit: report?.netIncome ?? null,
				missing: missing
					? {
							productId: missing.productId,
							label: i18n.t('storesList.missingProduct', {
								storeName: name,
								product: i18n.labels.productCategory(missing.productId),
								status: localizeStockStatus(
									getStoreProductStatus(missing, contexts?.get(missing.productId)),
									i18n
								)
							})
						}
					: null,
				shortStaffed: shortage.manager + shortage.general > 0
			};
		})
	);

	const lastStoreArt = $derived(getStoreArt(game.stores.at(-1)?.archetypeId ?? 'convenience'));

	$effect(() => {
		const view = supplyViews.find((candidate) => candidate.retailCityId === focusedSupplyCityId);
		if (!view) return;
		let cancelled = false;
		void tick().then(() => {
			if (cancelled) return;
			const select = document.getElementById(view.selectId);
			select?.scrollIntoView({ block: 'nearest' });
			select?.focus();
			onSupplyFocused?.();
		});
		return () => {
			cancelled = true;
		};
	});

	function changeSource(view: RetailCitySupplyView, select: HTMLSelectElement): void {
		const next = select.value === RETAIL_SUPPLY_IMPORTS_ONLY_VALUE ? null : select.value;
		if (view.currentSelection === next) return;
		onSetSupplySource(view.retailCityId, next);
		// The committed game state moves the choice; a refused change leaves it.
		select.value = view.currentSelection ?? RETAIL_SUPPLY_IMPORTS_ONLY_VALUE;
	}
</script>

{#snippet supplySource(view: RetailCitySupplyView)}
	<label class="supply" title={view.currentSummary}>
		<HudIcon name="truck" />
		<span class="sr-only">{view.selectLabel}</span>
		<select
			id={view.selectId}
			disabled={!canSetSupplySource}
			value={view.currentSelection ?? RETAIL_SUPPLY_IMPORTS_ONLY_VALUE}
			aria-describedby={view.descriptionId}
			onchange={(event) => changeSource(view, event.currentTarget)}
		>
			<option value={RETAIL_SUPPLY_IMPORTS_ONLY_VALUE}>{view.importsOnlyLabel}</option>
			{#each view.sourceOptions as source (source.supplyCityId)}
				<option value={source.supplyCityId}>
					{source.label} · {source.usage}
				</option>
			{/each}
		</select>
		<span id={view.descriptionId} class="sr-only">
			{view.controlDescription}
			{view.currentSummary}
		</span>
	</label>
{/snippet}

{#snippet storeRows(cityRows: readonly StoreRow[])}
	<ul class="rows">
		{#each cityRows as row (row.store.id)}
			<li class="card row" data-testid={`store-row-${row.store.id}`}>
				<button
					type="button"
					class="open"
					aria-label={i18n.t('storesList.open', {
						storeName: row.name,
						level: i18n.format.integer(row.store.level)
					})}
					onclick={() => onOpenStore(row.store.id, null)}
				>
					<img class="storefront" src={asset(getStoreArt(row.store.archetypeId).path)} alt="" />
					<span class="name">
						{row.name}
						<span class="level"><HudIcon name="star" />{i18n.format.integer(row.store.level)}</span>
					</span>
					<span class="figures">
						<span title={i18n.t('storeDrawer.revenuePerDay')}>
							<HudIcon name="coin" />{row.revenue}
						</span>
						{#if row.profit !== null}
							<span
								class={row.profit < 0 ? 'loss' : 'gain'}
								title={i18n.t('storeDrawer.profitPerDay')}
							>
								<HudIcon name={row.profit < 0 ? 'down' : 'up'} />{i18n.format.currency(row.profit)}
							</span>
						{/if}
					</span>
				</button>
				{#if row.missing}
					{@const missing = row.missing}
					<button
						type="button"
						class="missing"
						aria-label={missing.label}
						title={missing.label}
						onclick={() => onOpenStore(row.store.id, missing.productId)}
					>
						<img src={asset(getProductArt(missing.productId).path)} alt="" />
						<span class="mark"><HudIcon name="alert" /></span>
					</button>
				{:else if row.shortStaffed}
					{@const label = i18n.t('storesList.missingStaff', { storeName: row.name })}
					<span class="missing" role="img" aria-label={label} title={label}>
						<HudIcon name="people" />
						<span class="mark"><HudIcon name="alert" /></span>
					</span>
				{:else}
					<span class="fine" title={i18n.t('storesList.nothingMissing')}>
						<HudIcon name="check" label={i18n.t('storesList.nothingMissing')} />
					</span>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="stores-list" data-testid="stores-list">
	{#if grouped}
		{#each supplyViews as view (view.retailCityId)}
			{@const cityName = i18n.labels.worldCity(view.retailCityId).name}
			<section aria-labelledby={`${view.selectId}-heading`}>
				<header>
					<h3 id={`${view.selectId}-heading`}>{cityName}</h3>
					{@render supplySource(view)}
				</header>
				<RuleButtons
					{i18n}
					{game}
					scope={{ kind: 'city', cityId: view.retailCityId as WorldCityId }}
					label={i18n.t('rules.city', { cityName })}
					disabled={!canUpdateScopedRules}
					{disabledReason}
					{onSetRule}
				/>
				{@render storeRows(rows.filter((row) => row.store.cityId === view.retailCityId))}
			</section>
		{/each}
	{:else}
		{@render storeRows(rows)}
	{/if}

	<button
		type="button"
		class="row build"
		aria-label={i18n.t('storesList.build')}
		title={!canBuildStore && disabledReason ? disabledReason : i18n.t('storesList.build')}
		disabled={!canBuildStore}
		onclick={onBuildStore}
	>
		<img class="storefront" src={asset(lastStoreArt.path)} alt="" />
		<span aria-hidden="true">+</span>
	</button>

	<footer>
		{#if grouped}
			<h3>{i18n.t('rules.company')}</h3>
		{:else}
			{#each supplyViews as view (view.retailCityId)}
				{@render supplySource(view)}
			{/each}
		{/if}
		<RuleButtons
			{i18n}
			{game}
			scope={null}
			label={i18n.t('rules.company')}
			disabled={!canUpdateCompanyRules}
			{disabledReason}
			{onSetRule}
		/>
	</footer>
</div>

<style>
	.stores-list {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-height: 100%;
		padding: 8px 2px 0;
		box-sizing: border-box;
	}

	section {
		display: grid;
		gap: 10px;
	}

	section header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	h3 {
		margin: 0;
		font: 400 20px/1.1 var(--font-display);
	}

	.supply {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.supply :global(img) {
		width: 24px;
		height: 24px;
	}

	select {
		flex: 1;
		min-width: 0;
		min-height: 44px;
		padding: 4px 10px;
		border: 2px solid var(--frame-brass);
		border-radius: 11px;
		background: var(--frame-wood-deep);
		color: var(--frame-cream);
		font: 600 14px var(--font-ui);
	}

	select:disabled {
		opacity: 0.6;
	}

	.rows {
		display: grid;
		gap: 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.row {
		position: relative;
		display: flex;
		align-items: center;
		min-height: 74px;
		box-sizing: border-box;
		border-radius: 12px;
	}

	.card {
		border: 2px solid var(--frame-cream-3);
		background: var(--frame-cream);
		box-shadow: 0 3px 0 rgb(0 0 0 / 0.25);
		color: var(--frame-ink);
	}

	.open {
		display: grid;
		flex: 1;
		align-content: center;
		gap: 5px;
		min-width: 0;
		min-height: 70px;
		padding: 6px 4px 6px 100px;
		border: 0;
		background: none;
		text-align: left;
	}

	.storefront {
		position: absolute;
		bottom: 1px;
		left: 3px;
		width: 92px;
		height: 84px;
		object-fit: contain;
		object-position: bottom;
		pointer-events: none;
	}

	.name,
	.figures,
	.figures span,
	.level {
		display: flex;
		align-items: center;
	}

	.name {
		gap: 9px;
		font: 400 20px/1.1 var(--font-display);
	}

	.level {
		gap: 2px;
		color: var(--frame-ink-2);
		font: 700 14px var(--font-ui);
	}

	.level :global(img) {
		width: 16px;
		height: 16px;
	}

	.figures {
		gap: 12px;
		color: var(--frame-ink-2);
		font: 700 15px var(--font-ui);
	}

	.figures span {
		gap: 4px;
	}

	.figures :global(img) {
		width: 18px;
		height: 18px;
	}

	.figures .gain {
		color: var(--action-green-dark);
	}

	.figures .loss {
		color: var(--action-red-dark);
	}

	.missing,
	.fine {
		position: relative;
		display: grid;
		flex: none;
		place-items: center;
		width: 48px;
		height: 48px;
		margin-right: 12px;
	}

	.missing {
		padding: 2px;
		border: 3px solid var(--action-red);
		border-radius: 12px;
		background: var(--frame-cream);
		box-sizing: border-box;
	}

	.missing > img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.mark {
		position: absolute;
		top: -10px;
		right: -10px;
	}

	.mark :global(img) {
		width: 20px;
		height: 20px;
	}

	.build {
		justify-content: center;
		padding-left: 92px;
		border: 2px dashed var(--frame-brass);
		background: rgb(255 246 223 / 0.16);
		color: var(--frame-cream-2);
		font: 700 34px/1 var(--font-ui);
	}

	.build .storefront {
		filter: grayscale(1) brightness(0.8);
		opacity: 0.8;
	}

	.build:disabled {
		opacity: 0.55;
	}

	footer {
		position: sticky;
		bottom: 0;
		display: grid;
		gap: 10px;
		margin-top: auto;
		padding: 10px 0 4px;
		background: linear-gradient(transparent, var(--frame-wood-deep) 14%);
	}
</style>
