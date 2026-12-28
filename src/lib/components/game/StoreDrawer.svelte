<script lang="ts">
	import { asset } from '$app/paths';
	import {
		getProductArt,
		getStoreArt,
		NEIGHBORHOOD_TERRAIN_ART,
		TERRAIN_ART
	} from '$lib/assets/gameArt';
	import { resolveStoreInventoryPolicy } from '$lib/game/alerts';
	import { getArchetype } from '$lib/game/archetypes';
	import { isGameRouteCommitted, type GameRouteCommitResult } from '$lib/game/commandResult';
	import { getProductUnlockLevel, MAX_STORE_LEVEL } from '$lib/game/leveling';
	import {
		getAssignedStaff,
		getStaffingShortageWarnings,
		summarizeStoreStaffing
	} from '$lib/game/staffing';
	import { getStoreOrdinal, previewStoreUpgrade, type StoreUpgradePreview } from '$lib/game/state';
	import { getStoreProductStatus } from '$lib/game/stock';
	import { buildStockOutlook } from '$lib/game/stockOutlook';
	import { buildStoreStockRecoveryViews } from '$lib/game/stockRecovery';
	import type { DailyStoreReport, GameState, ProductId, Store } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import {
		formatStoreLocation,
		localizeReportWarning,
		localizeStockStatus,
		storeDisplayName
	} from '$lib/i18n/gameCopy';
	import HudIcon from './HudIcon.svelte';
	import RuleButtons from './RuleButtons.svelte';
	import type { SetRule } from './ruleButtons';
	import StaffPortrait from './StaffPortrait.svelte';

	interface Props {
		i18n: I18nBundle;
		game: GameState;
		store: Store;
		latestReport: DailyStoreReport | null;
		/** Product whose shelf is open beside the drawer. */
		openProductId: ProductId | null;
		onOpenProduct: (productId: ProductId) => void;
		onSelectStore: (storeId: string) => void;
		onManageStaff: () => void;
		onUpgradeStore: (storeId: string) => Promise<GameRouteCommitResult | null>;
		onSetRule: SetRule;
		canUpgradeStore?: boolean;
		canUpdateRules?: boolean;
		disabledReason?: string | null;
	}

	let {
		i18n,
		game,
		store,
		latestReport,
		openProductId,
		onOpenProduct,
		onSelectStore,
		onManageStaff,
		onUpgradeStore,
		onSetRule,
		canUpgradeStore = true,
		canUpdateRules = true,
		disabledReason = null
	}: Props = $props();

	const ordinal = $derived(getStoreOrdinal(game.stores, store.id));
	const storeName = $derived(storeDisplayName(store, ordinal, i18n));
	const heroTile = $derived(
		(NEIGHBORHOOD_TERRAIN_ART[store.location.neighborhoodId]?.[0] ?? TERRAIN_ART.commercial).path
	);

	function neighbor(offset: -1 | 1): string {
		const { stores } = game;
		return stores[(ordinal - 1 + offset + stores.length) % stores.length]!.id;
	}

	const recoveryViews = $derived(
		buildStoreStockRecoveryViews(game, store.id, resolveStoreInventoryPolicy(game, store.id))
	);
	const products = $derived(
		store.products.map((product) => {
			const view = recoveryViews.get(product.productId)!;
			const outlook = buildStockOutlook(product, view, game.day);
			const status = getStoreProductStatus(product, view);
			return {
				id: product.productId,
				name: i18n.labels.productCategory(product.productId),
				price: i18n.format.currency(product.sellingPrice),
				status,
				fill: Math.min(100, (outlook.stock / Math.max(1, view.effectiveLevels.targetStock)) * 100),
				stock: outlook.stock,
				days:
					outlook.daysLeft === null
						? '—'
						: i18n.t(`storeDrawer.daysLeft.${outlook.daysLeft === 1 ? 'one' : 'other'}`, {
								count: outlook.daysLeft > 99 ? '99+' : outlook.daysLeft
							})
			};
		})
	);
	const lockedProducts = $derived(
		getArchetype(store.archetypeId)
			.startingProductIds.map((id, index) => ({ id, level: getProductUnlockLevel(index) }))
			.filter(({ id }) => !store.products.some((product) => product.productId === id))
	);

	const team = $derived(
		getAssignedStaff(game.staff, store.id).toSorted(
			(left, right) => Number(right.role === 'manager') - Number(left.role === 'manager')
		)
	);
	const staffing = $derived(summarizeStoreStaffing(game, store));
	const missingRoles = $derived([
		...Array.from({ length: staffing.shortage.manager }, () => 'manager' as const),
		...Array.from({ length: staffing.shortage.general }, () => 'general' as const)
	]);

	// Report shortage rows may be a day stale, so current ones replace them.
	const warnings = $derived([
		...getStaffingShortageWarnings(staffing, store.id),
		...(latestReport?.warnings ?? []).filter(
			(warning) => warning.code !== 'shortManager' && warning.code !== 'shortGeneral'
		)
	]);
	const reportDay = $derived(latestReport ? (game.reports.at(-1)?.day ?? null) : null);
	const revenueHistory = $derived(
		game.reports
			.slice(-14)
			.map((report) => report.storeReports.find((item) => item.storeId === store.id)?.revenue ?? 0)
	);
	const revenuePoints = $derived(
		revenueHistory
			.map(
				(value, index) =>
					`${(index / Math.max(1, revenueHistory.length - 1)) * 160},${36 - (value / Math.max(1, ...revenueHistory)) * 32}`
			)
			.join(' ')
	);

	// Shown whatever the cash or command availability is.
	const upgrade = $derived(previewStoreUpgrade(store));
	const canAffordUpgrade = $derived(upgrade !== null && game.cash >= upgrade.cost);
	const upgradeHint = $derived(
		!canUpgradeStore
			? disabledReason
			: upgrade && !canAffordUpgrade
				? i18n.t('storeDrawer.notEnoughCash')
				: null
	);

	function staffingChange(preview: StoreUpgradePreview): string | null {
		const { staffingRequirementBefore: before, staffingRequirementAfter: after } = preview;
		if (before.manager === after.manager && before.general === after.general) return null;
		return i18n.t('storeDrawer.upgradeCard.staffing', {
			beforeManagers: i18n.format.integer(before.manager),
			beforeGeneral: i18n.format.integer(before.general),
			afterManagers: i18n.format.integer(after.manager),
			afterGeneral: i18n.format.integer(after.general)
		});
	}

	const upgradeFacts = $derived.by(() => {
		if (!upgrade) return [];
		const facts = [
			i18n.t('storeDrawer.upgradeCard.levelTransition', {
				from: i18n.format.integer(upgrade.currentLevel),
				to: i18n.format.integer(upgrade.nextLevel)
			})
		];
		if (upgrade.revenueMultiplierBefore !== upgrade.revenueMultiplierAfter) {
			facts.push(
				i18n.t('storeDrawer.upgradeCard.revenueMultiplier', {
					before: i18n.format.decimal(upgrade.revenueMultiplierBefore),
					after: i18n.format.decimal(upgrade.revenueMultiplierAfter)
				})
			);
		}
		if (upgrade.unlockedProductId) {
			facts.push(
				i18n.t('storeDrawer.upgradeCard.unlocksProduct', {
					product: i18n.labels.productCategory(upgrade.unlockedProductId)
				})
			);
		}
		if (upgrade.staffCapacityBefore !== upgrade.staffCapacityAfter) {
			facts.push(
				i18n.t('storeDrawer.upgradeCard.staffCapacity', {
					before: i18n.format.integer(upgrade.staffCapacityBefore),
					after: i18n.format.integer(upgrade.staffCapacityAfter)
				})
			);
		}
		const staffingFact = staffingChange(upgrade);
		if (staffingFact) facts.push(staffingFact);
		return facts;
	});

	type UpgradeAckKind = 'success' | 'unchanged' | 'not-applied';
	let upgradePending = $state(false);
	let upgradeAck = $state<{ kind: UpgradeAckKind; preview: StoreUpgradePreview } | null>(null);

	// Showing another store retires the acknowledgement and any attempt still in
	// flight, also when the player comes back to the same store before it settles.
	let visit = 0;
	let visitedStoreId: string | null = null;
	$effect(() => {
		if (store.id === visitedStoreId) return;
		visitedStoreId = store.id;
		visit += 1;
		upgradeAck = null;
	});

	async function handleUpgrade(): Promise<void> {
		if (upgradePending || !canUpgradeStore || !upgrade || !canAffordUpgrade) return;
		const preview = upgrade;
		const sourceVisit = visit;
		upgradePending = true;
		upgradeAck = null;
		try {
			const result = await onUpgradeStore(store.id).catch(() => null);
			if (visit !== sourceVisit) return;
			const kind: UpgradeAckKind = isGameRouteCommitted(result)
				? 'success'
				: result?.status === 'unchanged' ||
					  (result?.status === 'sandbox-committed' && !result.changed)
					? 'unchanged'
					: 'not-applied';
			upgradeAck = { kind, preview };
		} finally {
			upgradePending = false;
		}
	}
</script>

<div class="store" data-testid="store-drawer" data-store-id={store.id}>
	<header class="hero" style:background-image={`url("${asset(heroTile)}")`}>
		<img
			class="storefront"
			src={asset(getStoreArt(store.archetypeId).path)}
			alt=""
			data-testid={`store-art-${store.archetypeId}`}
		/>
		{#if game.stores.length > 1}
			<div class="arrows">
				<button
					type="button"
					aria-label={i18n.t('storeDrawer.previous')}
					onclick={() => onSelectStore(neighbor(-1))}>‹</button
				>
				<button
					type="button"
					aria-label={i18n.t('storeDrawer.next')}
					onclick={() => onSelectStore(neighbor(1))}>›</button
				>
			</div>
		{/if}
		<div class="name">
			<strong aria-hidden="true">{storeName}</strong>
			<span
				class="level"
				role="img"
				aria-label={i18n.t('storeDrawer.level', {
					level: i18n.format.integer(store.level),
					max: i18n.format.integer(MAX_STORE_LEVEL)
				})}
				title={i18n.t('storeDrawer.level', {
					level: i18n.format.integer(store.level),
					max: i18n.format.integer(MAX_STORE_LEVEL)
				})}
			>
				<HudIcon name="star" />{i18n.format.integer(store.level)}
			</span>
		</div>
	</header>

	<dl class="figures">
		{#each [{ key: 'revenue', icon: 'coin' as const, label: i18n.t('storeDrawer.revenuePerDay'), value: latestReport ? i18n.format.currency(latestReport.revenue) : '—', tone: '' }, { key: 'profit', icon: 'chart' as const, label: i18n.t('storeDrawer.profitPerDay'), value: latestReport ? i18n.format.signedCurrency(latestReport.netIncome) : '—', tone: latestReport ? (latestReport.netIncome < 0 ? 'loss' : 'gain') : '' }, { key: 'reputation', icon: 'smile' as const, label: i18n.t('storeDrawer.reputation'), value: i18n.format.integer(store.reputation), tone: '' }, { key: 'morale', icon: 'heart' as const, label: i18n.t('storeDrawer.staffMorale'), value: i18n.format.integer(store.staffMorale), tone: '' }] as figure (figure.key)}
			<div class="card" title={figure.label} data-figure={figure.key}>
				<dt><HudIcon name={figure.icon} /><span class="sr-only">{figure.label}</span></dt>
				<dd class={figure.tone}>{figure.value}</dd>
			</div>
		{/each}
	</dl>

	<div class="products">
		{#each products as product (product.id)}
			<button
				type="button"
				class={['card', 'product', { low: product.status !== 'Healthy' }]}
				aria-label={i18n.t('storeDrawer.product', {
					product: product.name,
					price: product.price,
					stock: i18n.format.integer(product.stock),
					status: localizeStockStatus(product.status, i18n)
				})}
				aria-pressed={product.id === openProductId}
				title={product.name}
				data-testid={`product-card-${product.id}`}
				data-stock-status={product.status}
				onclick={() => onOpenProduct(product.id)}
			>
				<span class="tag">{product.price}</span>
				{#if product.status !== 'Healthy'}
					<span class="low-mark"><HudIcon name="alert" /></span>
				{/if}
				<img src={asset(getProductArt(product.id).path)} alt="" width="74" height="74" />
				<span class="bar"><i style:width={`${product.fill}%`}></i></span>
				<span class="days"><HudIcon name="clock" />{product.days}</span>
			</button>
		{/each}
		{#if lockedProducts.length > 0}
			<ul class={['locked', { row: products.length % 3 === 0 }]}>
				{#each lockedProducts as product (product.id)}
					{@const label = i18n.t('storeDrawer.lockedProduct', {
						product: i18n.labels.productCategory(product.id),
						level: i18n.format.integer(product.level)
					})}
					<li class="card" title={label} data-testid={`locked-product-${product.id}`}>
						<span class="sr-only">{label}</span>
						<img src={asset(getProductArt(product.id).path)} alt="" width="34" height="34" />
						<HudIcon name="lock" />
						<span class="tag" aria-hidden="true">
							<HudIcon name="star" />{i18n.format.integer(product.level)}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<div class="card team" role="group" aria-label={i18n.t('storeDrawer.team')}>
		{#each team as person (person.id)}
			<span
				class="person"
				title={i18n.t('staffPanel.levelProgress.inline', {
					role: i18n.t(`staffPanel.role.${person.role}`),
					level: i18n.format.integer(person.level),
					skill: i18n.format.integer(person.skill),
					morale: i18n.format.integer(person.morale)
				})}
				data-role={person.role}
			>
				<span class="sr-only">{person.name}, {i18n.t(`staffPanel.role.${person.role}`)}</span>
				<span class="portrait"><StaffPortrait personId={person.id} /></span>
				{#if person.role === 'manager'}<span class="crown"><HudIcon name="crown" /></span>{/if}
				<span class="mood"><HudIcon name={person.morale < 40 ? 'alert' : 'smile'} /></span>
			</span>
		{/each}
		{#each missingRoles as role, index (index)}
			{@const label = i18n.t(
				role === 'manager' ? 'storeDrawer.missingManager' : 'storeDrawer.missingGeneral'
			)}
			<span class="person missing" role="img" aria-label={label} title={label}>
				<HudIcon name={role === 'manager' ? 'crown' : 'people'} />
			</span>
		{/each}
		<button
			type="button"
			class="add"
			aria-label={i18n.t('storeDrawer.manageStaff')}
			title={i18n.t('storeDrawer.manageStaff')}
			onclick={onManageStaff}>+</button
		>
	</div>

	{#key store.id}
		<RuleButtons
			{i18n}
			{game}
			scope={{ kind: 'store', storeId: store.id }}
			label={i18n.t('rules.store', { storeName })}
			disabled={!canUpdateRules}
			{disabledReason}
			{onSetRule}
		/>
	{/key}

	{#if upgradeAck}
		{@const staffingFact =
			upgradeAck.kind === 'success' ? staffingChange(upgradeAck.preview) : null}
		{@const unlocked = upgradeAck.kind === 'success' ? upgradeAck.preview.unlockedProductId : null}
		<div class="card acknowledgement" data-testid="upgrade-status">
			<p role="status">
				{upgradeAck.kind === 'success'
					? i18n.t('storeDrawer.upgradeStatus.success')
					: upgradeAck.kind === 'unchanged'
						? i18n.t('storeDrawer.upgradeStatus.unchanged')
						: i18n.t('storeDrawer.upgradeStatus.notApplied')}
			</p>
			{#if staffingFact}<p>{staffingFact}</p>{/if}
			{#if unlocked}
				<button
					type="button"
					data-testid="upgrade-review-stock-supply"
					onclick={() => onOpenProduct(unlocked)}
				>
					{i18n.t('storeDrawer.upgradeStatus.reviewStockSupply', {
						product: i18n.labels.productCategory(unlocked)
					})}
				</button>
			{/if}
		</div>
	{/if}

	<details data-testid="store-details">
		<summary>{i18n.t('storeDrawer.details')}</summary>
		<div class="card facts">
			<p>
				{formatStoreLocation(store.location, i18n)} · {i18n.t('storeDrawer.level', {
					level: i18n.format.integer(store.level),
					max: i18n.format.integer(MAX_STORE_LEVEL)
				})} · {i18n.t('storeDrawer.dayOpen', { day: i18n.format.integer(store.daysOpen) })}
			</p>
			{#if revenueHistory.length > 1}
				<svg
					viewBox="0 0 160 40"
					role="img"
					aria-label={i18n.t('storeDrawer.trend', { days: revenueHistory.length })}
				>
					<polyline points={revenuePoints} />
				</svg>
			{/if}
			<dl>
				<div>
					<dt>{i18n.t('storeDrawer.stockHealth')}</dt>
					<dd>{i18n.format.integer(store.stockHealth)}</dd>
				</div>
				<div>
					<dt>{i18n.t('storeDrawer.coverage')}</dt>
					<dd>
						{i18n.format.percent(staffing.coverage / 100)} · {i18n.t('staffPanel.coverageShort', {
							managerAssigned: i18n.format.integer(staffing.assigned.manager),
							managerRequired: i18n.format.integer(staffing.requirement.manager),
							generalAssigned: i18n.format.integer(staffing.assigned.general),
							generalRequired: i18n.format.integer(staffing.requirement.general)
						})}
					</dd>
				</div>
				{#if latestReport && reportDay !== null}
					<div>
						<dt>{i18n.t('storeDrawer.grossMargin')}</dt>
						<dd>{i18n.format.currency(latestReport.grossMargin)}</dd>
					</div>
					<div>
						<dt>{i18n.t('storeDrawer.imports')}</dt>
						<dd>{i18n.format.currency(latestReport.importSpend)}</dd>
					</div>
					<div>
						<dt>{i18n.t('storeDrawer.storeResult.label')}</dt>
						<dd data-testid="store-operating-result">
							{i18n.format.currency(latestReport.netIncome)} ({i18n.t(
								'storeDrawer.storeResult.day',
								{ day: i18n.format.integer(reportDay) }
							)})
						</dd>
					</div>
				{/if}
			</dl>
			{#if latestReport}
				<p>{i18n.t('storeDrawer.storeResult.scopeIncluded')}</p>
				<p>{i18n.t('storeDrawer.storeResult.scopeExcluded')}</p>
			{/if}
			{#if warnings.length > 0}
				<ul class="warnings" aria-label={i18n.t('storeDrawer.warnings', { storeName })}>
					{#each warnings as warning (warning.code)}
						<li>{localizeReportWarning(warning, game.stores, i18n)}</li>
					{/each}
				</ul>
			{:else}
				<p>{i18n.t('storeDrawer.noWarnings')}</p>
			{/if}
			{#if upgradeFacts.length > 0}
				<h4>{i18n.t('storeDrawer.upgradeCard.heading')}</h4>
				<ul data-testid="upgrade-facts">
					{#each upgradeFacts as fact (fact)}<li>{fact}</li>{/each}
				</ul>
			{/if}
		</div>
	</details>

	<footer>
		{#if upgradeHint}<p class="hint">{upgradeHint}</p>{/if}
		<button
			type="button"
			class="upgrade"
			disabled={!canUpgradeStore || !upgrade || !canAffordUpgrade || upgradePending}
			aria-label={upgrade
				? i18n.t('storeDrawer.upgrade', { cost: i18n.format.currency(upgrade.cost) })
				: i18n.t('storeDrawer.maxLevel')}
			onclick={handleUpgrade}
		>
			{#if upgrade}
				<HudIcon name="star" />{i18n.format.integer(upgrade.nextLevel)}
				<HudIcon name="coin" />{i18n.format.currency(upgrade.cost)}
			{:else}
				<HudIcon name="star" />{i18n.t('storeDrawer.maxLevel')}
			{/if}
		</button>
	</footer>
</div>

<style>
	.store {
		display: grid;
		align-content: start;
		gap: 9px;
		min-height: 100%;
		/* Room for the storefront and tags that stick out of their cards. */
		padding: 18px 5px 0;
		box-sizing: border-box;
	}

	.hero {
		position: relative;
		height: 108px;
		border-radius: 12px;
		background-size: 48px;
		box-shadow:
			inset 0 0 0 2px var(--frame-outline),
			inset 0 0 0 200px rgb(20 10 4 / 0.35);
	}

	.storefront {
		position: absolute;
		bottom: -5px;
		left: 2px;
		height: 130px;
		filter: drop-shadow(0 8px 6px rgb(0 0 0 / 0.65));
	}

	.arrows {
		position: absolute;
		top: 8px;
		right: 34px;
		display: flex;
		gap: 6px;
	}

	.arrows button {
		width: 40px;
		height: 40px;
		padding: 0 0 4px;
		border: 0;
		border-radius: 10px;
		background: rgb(0 0 0 / 0.55);
		color: var(--frame-cream);
		font: 700 24px/1 var(--font-ui);
	}

	.name {
		position: absolute;
		right: 12px;
		bottom: 8px;
		display: grid;
		justify-items: end;
		max-width: 56%;
	}

	.name strong {
		max-width: 100%;
		overflow: hidden;
		font: 400 27px/1.1 var(--font-display);
		text-overflow: ellipsis;
		text-shadow: 0 2px 4px #000;
		white-space: nowrap;
	}

	.level {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font: 700 18px/1 var(--font-ui);
		text-shadow: 0 1px 3px #000;
	}

	.level :global(img) {
		width: 22px;
		height: 22px;
	}

	.card {
		border: 2px solid var(--frame-cream-3);
		border-radius: 12px;
		background: var(--frame-cream);
		box-shadow: 0 3px 0 rgb(0 0 0 / 0.25);
		box-sizing: border-box;
		color: var(--frame-ink);
	}

	.figures {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		margin: 0;
	}

	.figures > div {
		display: grid;
		justify-items: center;
		gap: 3px;
		padding: 4px 2px;
	}

	.figures dt :global(img) {
		width: 22px;
		height: 22px;
	}

	.figures dd {
		margin: 0;
		font: 700 17px/1.1 var(--font-ui);
	}

	.gain {
		color: var(--action-green-dark);
	}

	.loss {
		color: var(--action-red-dark);
	}

	.products {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}

	.product {
		position: relative;
		display: grid;
		justify-items: center;
		gap: 4px;
		padding: 5px 8px 5px;
	}

	.product.low {
		border-color: var(--action-red);
		box-shadow:
			inset 0 0 0 1px var(--action-red),
			0 3px 0 rgb(0 0 0 / 0.25);
	}

	.product[aria-pressed='true'] {
		outline: 3px solid #7cc6ee;
		outline-offset: 1px;
	}

	.product > img {
		width: 66px;
		height: 66px;
		object-fit: contain;
	}

	.tag {
		position: absolute;
		top: -6px;
		right: -5px;
		padding: 2px 7px;
		border-radius: 8px;
		background: var(--action-green-dark);
		color: var(--frame-cream);
		font: 700 14px/1.3 var(--font-ui);
	}

	.low-mark {
		position: absolute;
		top: -7px;
		left: -7px;
	}

	.bar {
		width: 100%;
		height: 11px;
		overflow: hidden;
		border-radius: 6px;
		background: #dcc494;
	}

	.bar i {
		display: block;
		height: 100%;
		border-radius: 6px;
		background: var(--action-green);
	}

	.low .bar i {
		background: var(--action-amber);
	}

	.days {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font: 700 14px/1.2 var(--font-ui);
	}

	.low .days {
		color: var(--action-red-dark);
	}

	.days :global(img) {
		width: 17px;
		height: 17px;
	}

	.locked {
		display: grid;
		gap: 8px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.locked.row {
		grid-column: 1 / -1;
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}

	.locked li {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		padding: 3px 26px 3px 6px;
	}

	.locked li > img {
		width: 34px;
		height: 34px;
		object-fit: contain;
		filter: grayscale(1);
		opacity: 0.55;
	}

	.locked li > :global(.hud-icon-image) {
		width: 18px;
		height: 18px;
		opacity: 1;
		filter: none;
	}

	.locked .tag {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		background: #6d5940;
		font-size: 13px;
	}

	.locked .tag :global(img) {
		width: 13px;
		height: 13px;
	}

	.team {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 12px;
		padding: 5px 12px;
	}

	.person {
		position: relative;
		width: 46px;
		height: 46px;
	}

	.portrait {
		display: block;
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--frame-brass);
	}

	.crown,
	.mood {
		position: absolute;
	}

	.crown {
		top: -11px;
		left: 50%;
		transform: translateX(-50%);
	}

	.mood {
		right: -7px;
		bottom: -5px;
	}

	.crown :global(img),
	.mood :global(img) {
		width: 20px;
		height: 20px;
	}

	.missing {
		display: grid;
		place-items: center;
		border: 2px dashed var(--action-red);
		border-radius: 50%;
		box-sizing: border-box;
		background: #f5c9bd;
	}

	.add {
		width: 46px;
		height: 46px;
		margin-left: auto;
		padding: 0;
		border: 3px dashed #b08a4c;
		border-radius: 50%;
		background: none;
		color: #8a6428;
		font: 700 26px/1 var(--font-ui);
	}

	.acknowledgement {
		display: grid;
		gap: 5px;
		padding: 9px 12px;
		font: 600 13px/1.35 var(--font-ui);
	}

	.acknowledgement p,
	.hint {
		margin: 0;
	}

	.acknowledgement button {
		min-height: 40px;
		border: 1px solid #b08a4c;
		border-radius: 10px;
		background: linear-gradient(var(--frame-cream), #ecd5a2);
		font: inherit;
	}

	summary {
		padding: 1px 2px;
		color: var(--frame-cream-2);
		cursor: pointer;
		font: 600 14px var(--font-ui);
	}

	.facts {
		display: grid;
		gap: 8px;
		margin-top: 6px;
		padding: 11px 13px;
		font: 13px/1.4 var(--font-ui);
	}

	.facts p,
	.facts ul,
	.facts dl,
	.facts dd,
	.facts h4 {
		margin: 0;
	}

	.facts h4 {
		font: 700 13px var(--font-ui);
	}

	.facts dl {
		display: grid;
		gap: 3px;
	}

	.facts dl > div {
		display: flex;
		justify-content: space-between;
		gap: 10px;
	}

	.facts dd {
		font-weight: 700;
		text-align: right;
	}

	.facts ul {
		padding-left: 1.1rem;
		list-style: disc;
	}

	.facts .warnings {
		color: var(--action-red-dark);
	}

	.facts svg {
		width: 100%;
		height: 44px;
	}

	.facts polyline {
		fill: none;
		stroke: var(--action-green);
		stroke-width: 2;
	}

	footer {
		position: sticky;
		bottom: 0;
		align-self: end;
		/* The fade shows that the content goes on below the button. */
		padding: 9px 0 5px;
		background: linear-gradient(transparent, var(--frame-wood-deep) 9px);
	}

	.hint {
		padding-bottom: 4px;
		font: 600 13px/1.3 var(--font-ui);
		text-align: center;
	}

	.upgrade {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 100%;
		min-height: 48px;
		border: 0;
		border-radius: 11px;
		background: linear-gradient(#6fbd78, var(--action-green-dark));
		box-shadow: 0 4px 0 #1f4c29;
		color: #fff;
		font: 700 18px var(--font-ui);
	}

	.upgrade:disabled {
		opacity: 0.6;
	}

	.upgrade :global(img:nth-of-type(2)) {
		margin-left: 10px;
	}

	/* The phone sheet is short: a lower storefront lets the rules show. */
	@media (max-width: 600px) {
		.hero {
			height: 98px;
		}

		.arrows {
			top: 3px;
		}

		.storefront {
			height: 112px;
		}
	}
</style>
