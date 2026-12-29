<script lang="ts">
	import { tick } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { asset } from '$app/paths';
	import { getIndustrialBuildingArt, getProductArt } from '$lib/assets/gameArt';
	import { resolveStoreInventoryPolicy } from '$lib/game/alerts';
	import { getSupportedBrands, resolveBrandEconomics } from '$lib/game/brands';
	import { isGameRouteCommitted, type GameRouteCommitResult } from '$lib/game/commandResult';
	import { resolveEffectivePolicy } from '$lib/game/policyInheritance';
	import { getProductDefinition, getProductFreshnessPercent } from '$lib/game/products';
	import { getStoreProductStatus, type StoreProductStatus } from '$lib/game/stock';
	import { buildStockOutlook, getStockStep, type StockOutlookDay } from '$lib/game/stockOutlook';
	import {
		buildStoreStockRecoveryViews,
		getProjectedCycleNeed,
		type StockRecoveryView
	} from '$lib/game/stockRecovery';
	import type {
		BrandId,
		DailyStoreReport,
		GameState,
		ProductId,
		Store,
		StoreProduct,
		StoreProductPatch
	} from '$lib/game/types';
	import { getUnitMargin } from '$lib/game/unitMargin';
	import type { I18nBundle } from '$lib/i18n';
	import { formatStockDays, localizeStockStatus, tScoped } from '$lib/i18n/gameCopy';
	import { focusNonModalShell } from './gameShell';
	import HudIcon from './HudIcon.svelte';

	interface Props {
		i18n: I18nBundle;
		game: GameState;
		store: Store;
		product: StoreProduct;
		latestReport: DailyStoreReport | null;
		/** Moves the focus into the pane when it opens. */
		takeFocus?: boolean;
		onClose: () => void;
		onUpdate: (
			storeId: string,
			productId: ProductId,
			patch: StoreProductPatch
		) => Promise<GameRouteCommitResult | null>;
		onUpdateBrand: (storeId: string, productId: ProductId, brandId: BrandId) => void;
		onManageSupplySource: (retailCityId: string) => void;
		onPlanSupply: (productId: ProductId) => void;
		canUpdateSellingPrice?: boolean;
		canUpdateInventoryTargets?: boolean;
		canUpdateBrand?: boolean;
		canPlanSupply?: boolean;
		disabledReason?: string | null;
	}

	let {
		i18n,
		game,
		store,
		product,
		latestReport,
		takeFocus = true,
		onClose,
		onUpdate,
		onUpdateBrand,
		onManageSupplySource,
		onPlanSupply,
		canUpdateSellingPrice = true,
		canUpdateInventoryTargets = true,
		canUpdateBrand = true,
		canPlanSupply = true,
		disabledReason = null
	}: Props = $props();

	const headingId = $props.id();
	const productId = $derived(product.productId);
	const productName = $derived(i18n.labels.productCategory(productId));
	const definition = $derived(getProductDefinition(productId));
	const unitCost = $derived(resolveBrandEconomics(definition, product.brandId).unitCost);
	// In whole cents, so that rounding noise never reads as a loss.
	const unitMargin = $derived(
		Math.round(
			getUnitMargin(
				store,
				product,
				resolveEffectivePolicy(game, { kind: 'store', storeId: store.id }).values.pricing,
				game.day
			) * 100
		) / 100
	);
	const report = $derived(
		latestReport?.productReports.find((candidate) => candidate.productId === productId) ?? null
	);
	const freshnessPercent = $derived(
		getProductFreshnessPercent(productId, report ? report.averageAgeDays : null)
	);

	// The store's effective stock rule, resolved once: the status, the week and
	// the pins read the same levels as the alerts and the actual refill.
	const inventoryPolicy = $derived(resolveStoreInventoryPolicy(game, store.id));
	const recovery = $derived<StockRecoveryView>(
		buildStoreStockRecoveryViews(game, store.id, inventoryPolicy).get(productId)!
	);
	const levels = $derived(recovery.effectiveLevels);
	// Units the sales until the refill ask for; null without completed reports.
	const cycleNeed = $derived(
		recovery.cycleCap === null
			? null
			: getProjectedCycleNeed(recovery.cycleCap, recovery.salesDaysUntilRefill)
	);
	const outlook = $derived(buildStockOutlook(product, recovery, game.day));
	const status = $derived<StoreProductStatus>(getStoreProductStatus(product, recovery));

	const meterMax = $derived(Math.max(1, levels.targetStock, outlook.stock));
	const reorderAt = $derived((levels.reorderThreshold / meterMax) * 100);
	// The labels stay on the bar and apart, also where the pins are close together.
	const targetLabelAt = $derived(Math.max(29, Math.min((levels.targetStock / meterMax) * 100, 90)));
	const reorderLabelAt = $derived(Math.max(9, Math.min(reorderAt, targetLabelAt - 20)));

	// Goods that no factory makes are imported whatever supply city is set.
	const importOnly = $derived(definition.productionMaterialId === null);
	const supplyCityId = $derived(importOnly ? null : recovery.supplyContext.resolvedSupplyCityId);
	const supplyCityName = $derived(supplyCityId ? i18n.labels.worldCity(supplyCityId).name : '');
	const warehouseUnits = $derived.by(() => {
		const materialId = definition.productionMaterialId;
		if (!supplyCityId || !materialId) return 0;
		return (
			game.cityInventories.find((inventory) => inventory.cityId === supplyCityId)?.materials[
				materialId
			] ?? 0
		);
	});

	/** One decimal for slow products, which would round to zero a day. */
	function formatDemand(units: number): string {
		return units < 10
			? i18n.format.decimal(Math.round(units * 10) / 10)
			: i18n.format.integer(units);
	}

	const DAY_LABEL = {
		stocked: 'productShelf.dayStocked',
		last: 'productShelf.dayLast',
		empty: 'productShelf.dayEmpty',
		unknown: 'productShelf.dayUnknown'
	} as const;

	function dayLabel(day: StockOutlookDay): string {
		const params = { day: i18n.format.integer(day.day) };
		const shelf = i18n.t(day.spoiled ? 'productShelf.daySpoiled' : DAY_LABEL[day.state], params);
		return day.delivery ? `${shelf}. ${i18n.t('productShelf.dayDelivery', params)}` : shelf;
	}

	type PressureKind =
		| 'live-spoiled'
		| 'stockout'
		| 'waste'
		| 'shrink'
		| 'markdown'
		| 'obsolescence'
		| 'freshness'
		| 'live-stockout'
		| 'live-reorder'
		| 'live-at-risk'
		| 'neutral';

	const pressureKind = $derived.by<PressureKind>(() => {
		if (outlook.days[0]!.spoiled) return 'live-spoiled';
		if (report) {
			if (report.stockoutLostDemand > 0) return 'stockout';
			if (report.wasteUnits > 0) return 'waste';
			if (report.shrinkUnits > 0) return 'shrink';
			if (report.markdownAmount > 0) return 'markdown';
			if (report.obsolescenceMultiplier < 1) return 'obsolescence';
			if (freshnessPercent !== null && freshnessPercent < 100) return 'freshness';
		}
		switch (status) {
			case 'Out of stock':
				return 'live-stockout';
			case 'Needs import':
				return 'live-reorder';
			case 'At risk':
				return 'live-at-risk';
			default:
				return 'neutral';
		}
	});
	const pressureText = $derived.by(() => {
		switch (pressureKind) {
			case 'live-spoiled':
				return i18n.t('productShelf.pressure.liveSpoiled');
			case 'live-stockout':
				return i18n.t('productShelf.pressure.liveStockout');
			case 'live-reorder':
				return i18n.t('productShelf.pressure.liveReorder');
			case 'live-at-risk':
				return i18n.t('productShelf.pressure.liveAtRisk');
			default:
				return tScoped(i18n, 'productShelf.pressure', pressureKind, {
					units: i18n.format.integer(
						pressureKind === 'stockout'
							? (report?.stockoutLostDemand ?? 0)
							: pressureKind === 'waste'
								? (report?.wasteUnits ?? 0)
								: (report?.shrinkUnits ?? 0)
					),
					amount: i18n.format.currency(report?.markdownAmount ?? 0),
					percent:
						pressureKind === 'freshness'
							? i18n.format.integer(freshnessPercent ?? 100)
							: i18n.format.percent(report?.obsolescenceMultiplier ?? 1)
				});
		}
	});

	const supplyText = $derived.by(() => {
		if (importOnly) return i18n.t('productShelf.recovery.supplyImportOnly');
		if (recovery.supplyMode === 'unassigned-import-fallback') {
			return i18n.t('productShelf.recovery.supplyUnassigned');
		}
		const cityName = i18n.labels.worldCity(
			recovery.supplyContext.configuredSupplyCityId ?? ''
		).name;
		return recovery.supplyMode === 'assigned-city-with-import-fallback'
			? i18n.t('productShelf.recovery.supplyAssigned', { cityName })
			: i18n.t('productShelf.recovery.supplyUnavailable', { cityName });
	});

	type NumberField = 'sellingPrice' | 'reorderThreshold' | 'targetStock';
	const stockStep = $derived(getStockStep(product.targetStock));
	const FIELD_MIN: Readonly<Record<NumberField, number>> = {
		sellingPrice: 1,
		reorderThreshold: 0,
		targetStock: 0
	};

	function canEdit(field: NumberField): boolean {
		return field === 'sellingPrice' ? canUpdateSellingPrice : canUpdateInventoryTargets;
	}

	/** The fill level can never sit under the reorder level, so minus stops there. */
	function minimum(field: NumberField): number {
		return field === 'targetStock' ? Math.ceil(product.reorderThreshold) : FIELD_MIN[field];
	}

	let saveNote = $state<{ kind: 'saved' | 'unchanged' | 'not-saved'; text: string } | null>(null);

	/**
	 * Awaits the commit result and says what happened. The quoted values come from
	 * the stored product, never from the attempted input, and shelf stock is never
	 * claimed to have moved: new levels apply at the next weekly check.
	 */
	async function commit(field: NumberField, value: number, input?: HTMLInputElement) {
		if (!canEdit(field)) return;
		if (!Number.isFinite(value)) {
			if (input) input.value = String(product[field]);
			return;
		}
		const source = { storeId: store.id, productId };
		const result = await onUpdate(source.storeId, source.productId, { [field]: value });
		await tick();
		// Escape can commit the edit and close the shelf, or the player moved on.
		if (!section?.isConnected || store.id !== source.storeId || productId !== source.productId) {
			return;
		}
		// The one-way value only rewrites the field when the stored value changes.
		if (input) input.value = String(product[field]);
		if (field === 'sellingPrice') return;

		const params = {
			reorder: i18n.format.decimal(product.reorderThreshold),
			target: i18n.format.integer(product.targetStock)
		};
		if (isGameRouteCommitted(result)) {
			saveNote = {
				kind: 'saved',
				text: `${i18n.t('productShelf.settingsStatus.saved', params)} ${i18n.t(
					'productShelf.settingsStatus.savedNextCheck',
					{ day: i18n.format.integer(recovery.nextCheckDay) }
				)}`
			};
		} else if (
			result?.status === 'unchanged' ||
			(result?.status === 'sandbox-committed' && !result.changed)
		) {
			saveNote = {
				kind: 'unchanged',
				text: i18n.t('productShelf.settingsStatus.unchanged', params)
			};
		} else {
			saveNote = { kind: 'not-saved', text: i18n.t('productShelf.settingsStatus.notSaved') };
		}
	}

	function changeBrand(event: Event): void {
		const brandId = (event.currentTarget as HTMLSelectElement).value as BrandId;
		if (canUpdateBrand) onUpdateBrand(store.id, productId, brandId);
	}

	let section = $state<HTMLElement | null>(null);
	// An alert opens the drawer and this pane together. Waiting a tick lets the
	// drawer take its own focus first, so this pane ends up with it.
	const focusPane: Attachment<HTMLElement> = (node) => {
		let release: ReturnType<typeof focusNonModalShell> | null = null;
		let mounted = true;
		void tick().then(() => {
			if (!mounted) return;
			const previous = document.activeElement;
			release = focusNonModalShell(node);
			// The focus stays where it was, but closing the pane still returns it there.
			if (!takeFocus && previous instanceof HTMLElement) previous.focus({ preventScroll: true });
		});
		return () => {
			mounted = false;
			// On narrow windows the drawer's content is hidden until this pane is gone,
			// so focus can only return to the product card after the update.
			void tick().then(() => release?.());
		};
	};
</script>

<!-- At the lowest value minus stays focusable: a disabled button drops the focus,
and the next Space would pause the game. -->
{#snippet stepper(field: NumberField, label: string, step: number)}
	{@const atMinimum = product[field] <= minimum(field)}
	<div class="stepper">
		<button
			type="button"
			aria-label={i18n.t('productShelf.lower', { label })}
			disabled={!canEdit(field)}
			aria-disabled={atMinimum || undefined}
			onclick={() => {
				if (!atMinimum) void commit(field, Math.max(minimum(field), product[field] - step));
			}}>−</button
		>
		<span class="amount">
			{#if field === 'sellingPrice'}<span aria-hidden="true">$</span>{/if}
			<input
				type="number"
				min={minimum(field)}
				step={field === 'reorderThreshold' ? 'any' : 1}
				value={product[field]}
				style:width={`${String(product[field]).length + 0.6}ch`}
				disabled={!canEdit(field)}
				aria-label={label}
				onchange={(event) => commit(field, event.currentTarget.valueAsNumber, event.currentTarget)}
			/>
		</span>
		<button
			type="button"
			aria-label={i18n.t('productShelf.raise', { label })}
			disabled={!canEdit(field)}
			onclick={() => commit(field, product[field] + step)}>+</button
		>
	</div>
{/snippet}

<section
	class="shelf"
	aria-labelledby={`${headingId}-title`}
	data-testid="product-shelf"
	data-product-id={productId}
	tabindex="-1"
	bind:this={section}
	{@attach focusPane}
>
	<button type="button" class="back" onclick={onClose}>
		<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 4 7 12l8 8" /></svg>
		{i18n.t('productShelf.back')}
	</button>
	<button type="button" class="close" aria-label={i18n.t('productShelf.close')} onclick={onClose}>
		<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" /></svg>
	</button>

	<div class="shelf-body">
		<header>
			<img
				class="product-art"
				src={asset(getProductArt(productId).path)}
				alt=""
				width="104"
				height="104"
			/>
			<div class="pricing">
				<h3 id={`${headingId}-title`}>{productName}</h3>
				<div class="price-row">
					{@render stepper(
						'sellingPrice',
						i18n.t('productShelf.inputLabels.sellingPrice', { categoryName: productName }),
						1
					)}
					<span
						class={['margin', { loss: unitMargin < 0 }]}
						data-testid="unit-margin"
						title={i18n.t('productShelf.margin', {
							amount: i18n.format.signedUnitCurrency(unitMargin)
						})}
					>
						<HudIcon name="coin" />{i18n.format.signedUnitCurrency(unitMargin)}
					</span>
				</div>
			</div>
		</header>

		{#if disabledReason && !(canUpdateSellingPrice && canUpdateInventoryTargets && canUpdateBrand)}
			<p class="note" role="status">{disabledReason}</p>
		{/if}

		<ol class="card week" aria-label={i18n.t('productShelf.week')}>
			{#each outlook.days as day (day.day)}
				<li
					class={[day.state, { delivery: day.delivery }]}
					title={dayLabel(day)}
					aria-label={dayLabel(day)}
					data-delivery={day.delivery || undefined}
					data-shelf-state={day.state}
				>
					{#if day.delivery}
						<HudIcon name="truck" />
					{:else if day.state === 'empty'}
						<HudIcon name="alert" />
					{:else if day.state === 'unknown'}
						<b aria-hidden="true">?</b>
					{:else}
						<img src={asset(getProductArt(productId).path)} alt="" width="32" height="32" />
					{/if}
					<span aria-hidden="true">{i18n.format.integer(day.day)}</span>
				</li>
			{/each}
		</ol>

		<div class="card stock">
			<div class="meter">
				<div
					class={['fill', { low: status !== 'Healthy' }]}
					style:width={`${(outlook.stock / meterMax) * 100}%`}
				></div>
				<i class="pin" style:left={`${reorderAt}%`}></i>
				<i class="pin" style:left={`${(levels.targetStock / meterMax) * 100}%`}></i>
				<span
					class="pin-label"
					style:left={`${reorderLabelAt}%`}
					data-testid="effective-reorder"
					title={i18n.t('productShelf.reorderPin', {
						units: i18n.format.decimal(levels.reorderThreshold)
					})}
				>
					<HudIcon name="truck" />{i18n.format.decimal(levels.reorderThreshold)}
				</span>
				<span
					class="pin-label"
					style:left={`${targetLabelAt}%`}
					data-testid="effective-target"
					title={i18n.t('productShelf.targetPin', {
						units: i18n.format.integer(levels.targetStock)
					})}
				>
					<HudIcon name="box" />{i18n.format.integer(levels.targetStock)}
				</span>
			</div>
			<div class="stock-line">
				<strong
					data-testid="shelf-stock"
					title={i18n.t('productShelf.stock', {
						stock: i18n.format.integer(outlook.stock),
						target: i18n.format.integer(levels.targetStock)
					})}>{i18n.format.integer(outlook.stock)}</strong
				>
				{#if outlook.daysLeft !== null}
					<span data-testid="days-left">
						<HudIcon name="clock" />{formatStockDays(outlook.daysLeft, i18n)}
					</span>
				{/if}
				{#if outlook.dailyDemand !== null}
					<span
						title={i18n.t('productShelf.demandLabel', {
							units: formatDemand(outlook.dailyDemand)
						})}
					>
						<HudIcon name="people" />{i18n.t('productShelf.demand', {
							units: formatDemand(outlook.dailyDemand)
						})}
					</span>
				{:else}
					<span><HudIcon name="people" />{i18n.t('productShelf.demandUnknown')}</span>
				{/if}
			</div>
			<div class="levels">
				<span
					title={i18n.t('productShelf.inputLabels.reorderThreshold', { categoryName: productName })}
				>
					<HudIcon name="truck" />
				</span>
				{@render stepper(
					'reorderThreshold',
					i18n.t('productShelf.inputLabels.reorderThreshold', { categoryName: productName }),
					stockStep
				)}
				<span title={i18n.t('productShelf.inputLabels.targetStock', { categoryName: productName })}>
					<HudIcon name="box" />
				</span>
				{@render stepper(
					'targetStock',
					i18n.t('productShelf.inputLabels.targetStock', { categoryName: productName }),
					stockStep
				)}
			</div>
			{#if saveNote}
				<p
					class={['save-note', { unsaved: saveNote.kind === 'not-saved' }]}
					role="status"
					data-testid="inventory-status"
				>
					{saveNote.text}
				</p>
			{/if}
			{#if recovery.eligibility === 'blocked-by-zero-threshold'}
				<p class="save-note unsaved" data-testid="zero-threshold">
					{i18n.t('productShelf.recovery.eligibility.blocked-by-zero-threshold')}
				</p>
			{/if}
		</div>

		<div class="sources">
			<button
				type="button"
				class={['card', { on: supplyCityId !== null }]}
				aria-label={`${i18n.t('productShelf.actions.manageSupplySource')}. ${
					supplyCityId
						? i18n.t('productShelf.warehouse', {
								units: i18n.format.integer(warehouseUnits),
								cityName: supplyCityName
							})
						: i18n.t(importOnly ? 'productShelf.importOnly' : 'productShelf.noWarehouse')
				}`}
				title={i18n.t('productShelf.actions.manageSupplySource')}
				onclick={() => onManageSupplySource(store.cityId)}
			>
				<img
					class={{ off: supplyCityId === null }}
					src={asset(getIndustrialBuildingArt('warehouse'))}
					alt=""
					width="44"
					height="44"
				/>
				{#if supplyCityId}
					{i18n.format.integer(warehouseUnits)}
					<HudIcon name="check" />
				{:else}
					—
				{/if}
			</button>
			<div
				class={['card', { on: supplyCityId === null }]}
				title={i18n.t('productShelf.importLabel', { price: i18n.format.currency(unitCost) })}
			>
				<HudIcon name="ship" />
				{i18n.t('productShelf.importEach', { price: i18n.format.currency(unitCost) })}
				{#if !supplyCityId}<HudIcon name="check" />{/if}
			</div>
		</div>

		<div class="more">
			<select
				value={product.brandId}
				disabled={!canUpdateBrand}
				aria-label={i18n.t('productShelf.inputLabels.brand', { categoryName: productName })}
				onchange={changeBrand}
			>
				{#each getSupportedBrands(productId) as brand (brand.id)}
					<option value={brand.id}>{brand.name}</option>
				{/each}
			</select>
			<button type="button" disabled={!canPlanSupply} onclick={() => onPlanSupply(productId)}>
				<HudIcon name="globe" />{i18n.t('productShelf.actions.planSupply')}
			</button>
		</div>

		<details>
			<summary>{i18n.t('productShelf.details')}</summary>
			<div class="card facts">
				<p data-pressure-kind={pressureKind} data-testid="product-pressure">
					<strong data-testid="stock-status">{localizeStockStatus(status, i18n)}</strong>
					{#if pressureKind !== 'neutral'}· {pressureText}{/if}
				</p>
				{#if inventoryPolicy !== 'balanced'}
					{#each [{ base: product.reorderThreshold, effective: levels.reorderThreshold, icon: 'truck' as const }, { base: product.targetStock, effective: levels.targetStock, icon: 'box' as const }] as level (level.icon)}
						<p>
							<HudIcon name={level.icon} />
							{i18n.t('productShelf.effectiveLevels', {
								base: i18n.format.decimal(level.base),
								effective: i18n.format.decimal(level.effective),
								policy: i18n.labels.policyValue('inventory', inventoryPolicy)
							})}
						</p>
					{/each}
				{/if}
				{#if report}
					<p data-testid="latest-report">
						{i18n.t('productShelf.latestReport', {
							sold: i18n.format.integer(report.unitsSold),
							missed: i18n.format.integer(report.demandMissed)
						})}
					</p>
					<ul data-testid="report-evidence">
						<li>
							{i18n.t('productShelf.evidence.shelfPrice', {
								price: i18n.format.currency(report.baseSellingPrice)
							})}
						</li>
						<li>
							{i18n.t('productShelf.evidence.effectivePrice', {
								price: i18n.format.currency(report.effectiveSellingPrice)
							})}
						</li>
						<li>
							{i18n.t('productShelf.evidence.grossMargin', {
								amount: i18n.format.currency(report.grossMargin)
							})}
						</li>
						{#if freshnessPercent !== null}
							<li>
								{i18n.t('productShelf.evidence.freshness', {
									percent: i18n.format.integer(freshnessPercent)
								})}
							</li>
						{/if}
						{#if report.stockoutLostDemand > 0}
							<li>
								{i18n.t('productShelf.evidence.stockout', {
									units: i18n.format.integer(report.stockoutLostDemand)
								})}
							</li>
						{/if}
						{#if report.wasteUnits > 0}
							<li>
								{i18n.t('productShelf.evidence.waste', {
									units: i18n.format.integer(report.wasteUnits)
								})}
							</li>
						{/if}
						{#if report.shrinkUnits > 0}
							<li>
								{i18n.t('productShelf.evidence.shrink', {
									units: i18n.format.integer(report.shrinkUnits)
								})}
							</li>
						{/if}
						{#if report.obsolescenceMultiplier < 1}
							<li>
								{i18n.t('productShelf.evidence.obsolescence', {
									percent: i18n.format.percent(report.obsolescenceMultiplier)
								})}
							</li>
						{/if}
						{#if report.markdownAmount > 0}
							<li>
								{i18n.t('productShelf.evidence.markdown', {
									amount: i18n.format.currency(report.markdownAmount)
								})}
							</li>
						{/if}
					</ul>
				{:else}
					<p>{i18n.t('productShelf.noReport')}</p>
				{/if}
				{#if recovery.eligibility !== 'not-replenishable-product'}
					<p>{supplyText}</p>
					<p>
						{i18n.t('productShelf.recovery.nextCheck', {
							day: i18n.format.integer(recovery.nextCheckDay)
						})}
					</p>
					<p data-testid="recovery-eligibility">
						{tScoped(i18n, 'productShelf.recovery.eligibility', recovery.eligibility)}
					</p>
					{#if recovery.cycleCap === null}
						<p data-testid="recovery-coverage">
							{i18n.t('productShelf.recovery.coverageUnverified')}
						</p>
					{:else if cycleNeed !== null && outlook.stock < cycleNeed}
						<p data-testid="recovery-cycle">
							{i18n.t('productShelf.recovery.cycleRisk', {
								cap: i18n.format.integer(recovery.cycleCap),
								need: i18n.format.integer(cycleNeed),
								days: i18n.format.integer(recovery.salesDaysUntilRefill),
								day: i18n.format.integer(recovery.nextCheckDay)
							})}
						</p>
					{/if}
					{#if recovery.lastReceipt}
						<p data-testid="receipt-evidence">
							{i18n.t('productShelf.recovery.receipt', {
								day: i18n.format.integer(recovery.lastReceipt.day),
								warehouse: i18n.format.integer(recovery.lastReceipt.warehouseUnits),
								imported: i18n.format.integer(recovery.lastReceipt.importedUnits),
								outcome: tScoped(
									i18n,
									'productShelf.recovery.receiptOutcomes',
									recovery.lastReceipt.outcome
								)
							})}
						</p>
					{/if}
				{/if}
			</div>
		</details>
	</div>
</section>

<style>
	.shelf {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		min-height: 0;
		border: 2px solid var(--frame-outline);
		border-radius: 16px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 5px 0 var(--frame-outline),
			0 12px 22px rgb(0 0 0 / 0.45);
		box-sizing: border-box;
		color: var(--frame-cream);
	}

	.shelf-body {
		display: grid;
		align-content: start;
		gap: 10px;
		min-height: 0;
		padding: 14px 16px 16px;
		overflow: auto;
		overscroll-behavior: contain;
	}

	header {
		display: flex;
		align-items: center;
		gap: 14px;
	}

	.product-art {
		width: 104px;
		height: 104px;
		object-fit: contain;
		filter: drop-shadow(0 6px 5px rgb(0 0 0 / 0.45));
	}

	.pricing {
		display: grid;
		gap: 8px;
		min-width: 0;
	}

	h3 {
		margin: 0;
		font: 400 27px/1.05 var(--font-display);
	}

	.price-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 12px;
	}

	.margin {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: #a8e39f;
		font: 700 17px var(--font-ui);
	}

	.margin.loss {
		color: #ffb3a4;
	}

	.margin :global(img) {
		width: 20px;
		height: 20px;
	}

	.stepper {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.stepper button {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		flex: none;
		padding: 0;
		border: 1px solid #b08a4c;
		border-radius: 11px;
		background: linear-gradient(var(--frame-cream), #ecd5a2);
		box-shadow: 0 3px 0 #b08a4c;
		color: var(--frame-ink);
		font: 700 24px/1 var(--font-ui);
	}

	.stepper button:is(:disabled, [aria-disabled='true']) {
		opacity: 0.45;
	}

	.amount {
		display: inline-flex;
		align-items: baseline;
		justify-content: center;
		font: 700 26px/1 var(--font-ui);
	}

	.amount input {
		appearance: textfield;
		min-width: 0;
		padding: 2px 0;
		border: 0;
		border-bottom: 2px dashed transparent;
		border-radius: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: center;
	}

	.amount input:hover:not(:disabled),
	.amount input:focus {
		border-bottom-color: currentColor;
	}

	.amount input::-webkit-inner-spin-button {
		appearance: none;
	}

	.card {
		border: 2px solid var(--frame-cream-3);
		border-radius: 12px;
		background: var(--frame-cream);
		box-shadow: 0 3px 0 rgb(0 0 0 / 0.25);
		color: var(--frame-ink);
	}

	.week {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 5px;
		margin: 0;
		padding: 9px;
		list-style: none;
	}

	.week li {
		display: grid;
		place-items: center;
		align-content: center;
		gap: 2px;
		height: 58px;
		border-radius: 9px;
		background: #efdcb0;
		color: var(--frame-ink-2);
		font: 700 13px/1 var(--font-ui);
	}

	.week b {
		height: 30px;
		font: 700 24px/30px var(--font-ui);
	}

	.week li.last {
		background: #f8dfa4;
	}

	.week li.empty {
		background: #f5c9bd;
		color: var(--action-red-dark);
	}

	.week li.delivery {
		background: #cfe8d0;
		box-shadow: inset 0 0 0 2px var(--action-green);
		color: var(--action-green-dark);
	}

	.week img,
	.week :global(.hud-icon-image) {
		width: 30px;
		height: 30px;
		object-fit: contain;
	}

	.stock {
		padding: 6px 12px 10px;
	}

	.meter {
		position: relative;
		height: 24px;
		margin: 30px 4px 6px;
		border-radius: 9px;
		background: #dcc494;
		box-shadow: inset 0 2px 3px rgb(0 0 0 / 0.25);
	}

	.fill {
		height: 100%;
		border-radius: 9px;
		background: linear-gradient(#6fbd78, var(--action-green));
	}

	.fill.low {
		background: linear-gradient(#f3bb55, #d9912a);
	}

	.pin {
		position: absolute;
		top: -6px;
		bottom: -3px;
		width: 4px;
		margin-left: -2px;
		border-radius: 2px;
		background: var(--frame-outline);
	}

	.pin-label {
		position: absolute;
		top: -29px;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 7px;
		border-radius: 7px;
		background: var(--frame-outline);
		color: var(--frame-cream);
		font: 700 14px/1.4 var(--font-ui);
		transform: translateX(-50%);
	}

	.pin-label :global(img) {
		width: 17px;
		height: 17px;
	}

	.stock-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font: 700 15px var(--font-ui);
		color: var(--frame-ink-2);
	}

	.stock-line strong {
		color: var(--frame-ink);
		font-size: 19px;
	}

	.stock-line span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.levels {
		display: grid;
		grid-template-columns: auto 1fr auto 1fr;
		align-items: center;
		gap: 4px 6px;
		margin-top: 6px;
	}

	.levels .stepper {
		justify-content: space-between;
		gap: 2px;
	}

	.levels .amount {
		font-size: 18px;
	}

	.levels :global(.hud-icon-image) {
		width: 22px;
		height: 22px;
	}

	.save-note {
		margin: 8px 0 0;
		color: var(--action-green-dark);
		font: 600 13px/1.3 var(--font-ui);
	}

	.save-note.unsaved {
		color: var(--action-red-dark);
	}

	.note {
		margin: 0;
		font: 600 13px/1.3 var(--font-ui);
	}

	.sources {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}

	.sources .card {
		display: flex;
		align-items: center;
		gap: 9px;
		min-height: 54px;
		padding: 4px 10px;
		font: 700 16px var(--font-ui);
		text-align: left;
	}

	.sources .on {
		border-color: var(--action-green);
	}

	.sources img {
		width: 44px;
		height: 44px;
		object-fit: contain;
	}

	.sources img.off {
		filter: grayscale(1);
		opacity: 0.6;
	}

	.more {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 10px;
	}

	.more select,
	.more button {
		min-width: 0;
		min-height: 44px;
		padding: 4px 10px;
		border: 2px solid var(--frame-brass);
		border-radius: 11px;
		background: var(--frame-wood-deep);
		color: var(--frame-cream);
		font: 600 14px var(--font-ui);
	}

	.more button {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
	}

	.more button:disabled,
	.more select:disabled {
		opacity: 0.55;
	}

	.more :global(img) {
		width: 20px;
		height: 20px;
	}

	summary {
		padding: 4px 2px;
		color: var(--frame-cream-2);
		cursor: pointer;
		font: 600 14px var(--font-ui);
	}

	.facts {
		display: grid;
		gap: 7px;
		margin-top: 6px;
		padding: 11px 13px;
		font: 13px/1.4 var(--font-ui);
	}

	.facts p,
	.facts ul {
		margin: 0;
	}

	.facts ul {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 3px 10px;
		padding: 0;
		list-style: none;
	}

	.facts :global(img) {
		display: inline;
		width: 16px;
		height: 16px;
		vertical-align: -3px;
	}

	.close {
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

	.close svg,
	.back svg {
		width: 1.1rem;
		height: 1.1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.back {
		display: none;
	}

	/* Matches GameDrawer: here the shelf takes the place of the store. */
	@media (max-width: 980px) {
		.shelf {
			border: 0;
			border-radius: 0;
			background: none;
			box-shadow: none;
		}

		.shelf-body {
			padding: 8px 0 4px;
		}

		.close {
			display: none;
		}

		.back {
			display: inline-flex;
			align-items: center;
			align-self: flex-start;
			gap: 6px;
			min-height: 44px;
			padding: 4px 16px 4px 10px;
			border: 2px solid var(--frame-brass);
			border-radius: 11px;
			background: var(--frame-wood-deep);
			color: var(--frame-cream);
			font: 700 15px var(--font-ui);
		}
	}
</style>
