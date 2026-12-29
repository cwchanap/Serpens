<script lang="ts">
	import { asset } from '$app/paths';
	import {
		getIndustrialBuildingArt,
		getStoreArt,
		WORLD_MAP_ART,
		type UiIconName
	} from '$lib/assets/gameArt';
	import type { MapViewId } from '$lib/game/mapViewKeepAlive';
	import { evaluateProgression, type ProgressionGoalEvaluation } from '$lib/game/progression';
	import type { GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { evaluateMetric, METRIC_REGISTRY } from '$lib/scenarios/metrics';
	import type { ObjectiveEvidence, ScenarioMetricQuery } from '$lib/scenarios/types';
	import { on } from 'svelte/events';
	import type { Attachment } from 'svelte/attachments';
	import { innerHeight, innerWidth } from 'svelte/reactivity/window';
	import HudIcon from './HudIcon.svelte';

	interface Props {
		i18n: I18nBundle;
		activeMapView: MapViewId;
		title: string;
		game: GameState | null;
		mode?: 'sandbox' | 'scenario';
		menuOpen?: boolean;
		onSelectView: (view: MapViewId) => void;
		onOpenGoals: () => void;
		onOpenMenu: () => void;
	}

	let {
		i18n,
		activeMapView,
		title,
		game,
		mode = 'sandbox',
		menuOpen = false,
		onSelectView,
		onOpenGoals,
		onOpenMenu
	}: Props = $props();

	const uid = $props.id();
	const mapSwitchId = `${uid}-map-switch`;
	const goalsProgressId = `${uid}-goals-progress`;

	const MAP_VIEWS: readonly {
		id: MapViewId;
		labelKey: 'route.mapEyebrow.retail' | 'route.mapEyebrow.industry' | 'route.mapEyebrow.world';
		icon: UiIconName;
	}[] = [
		{ id: 'retail', labelKey: 'route.mapEyebrow.retail', icon: 'retail' },
		{ id: 'industry', labelKey: 'route.mapEyebrow.industry', icon: 'industry' },
		{ id: 'world', labelKey: 'route.mapEyebrow.world', icon: 'world' }
	];

	const GOAL_ICONS: Readonly<Partial<Record<ScenarioMetricQuery['metric'], UiIconName>>> = {
		'store-count': 'stores',
		'peak-company-book-value': 'chart',
		'max-store-level': 'star',
		'opened-city-count': 'globe',
		'retail-local-units': 'box',
		'post-tier4-profitable-operating-month': 'coin'
	};

	const viewportWidth = $derived(innerWidth.current ?? 1440);
	const viewportHeight = $derived(innerHeight.current ?? 900);
	// Below this the map buttons no longer fit beside the goals and cash, so the
	// strip takes its phone form. Short landscape windows reuse that form. Keep
	// in step with the media query in the styles.
	const compact = $derived(
		viewportWidth <= 900 || (viewportWidth <= 1140 && viewportHeight <= 480)
	);
	let mapSwitchOpen = $state(false);

	let medallionButton = $state<HTMLButtonElement | null>(null);

	const dismissMapSwitch: Attachment<HTMLElement> = (node) => {
		const detachPointer = on(window, 'pointerdown', (event) => {
			if (!node.contains(event.target as Node)) {
				mapSwitchOpen = false;
			}
		});
		// Handled here so the page does not open its menu over the switch.
		const detachEscape = on(node, 'keydown', (event) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			closeMapSwitch();
		});
		const detachFocus = on(node, 'focusout', (event) => {
			const next = event.relatedTarget;
			if (next instanceof Node && !node.contains(next)) mapSwitchOpen = false;
		});
		return () => {
			detachPointer();
			detachEscape();
			detachFocus();
		};
	};

	function toggleMapSwitch(): void {
		mapSwitchOpen = !mapSwitchOpen;
		// WebKit does not focus a clicked button, and Escape needs focus in here.
		medallionButton?.focus({ preventScroll: true });
	}

	/** The switch buttons are about to be hidden, so focus moves to the medallion first. */
	function closeMapSwitch(): void {
		mapSwitchOpen = false;
		medallionButton?.focus({ preventScroll: true });
	}

	const medallionArt = $derived.by(() => {
		switch (activeMapView) {
			case 'industry':
				return getIndustrialBuildingArt('warehouse');
			case 'world':
				return WORLD_MAP_ART.markers.retail.path;
			case 'retail':
				return getStoreArt('convenience').path;
		}
	});

	const showGoals = $derived(game !== null && mode === 'sandbox');
	const progression = $derived(showGoals && game ? evaluateProgression(game) : null);
	const currentTier = $derived(progression?.currentTier ?? null);
	const allTiersClaimed = $derived(progression?.allTiersClaimed ?? false);
	const lastReport = $derived(game?.reports.at(-1) ?? null);

	const completeSummary = $derived.by(() => {
		if (!game || !progression?.allTiersClaimed) return null;
		const claimedOnDay = game.progression.claims.at(-1)?.claimedOnDay ?? game.day;
		const peakBookValue = evaluateMetric(
			game,
			{ metric: 'peak-company-book-value' },
			{ kind: 'run-to-date' }
		).actual;
		return { claimedOnDay, peakBookValue, storeCap: game.storeCap };
	});

	const trophySummary = $derived(
		completeSummary
			? [
					i18n.t('progression.panel.claimedOnDay', {
						day: i18n.format.integer(completeSummary.claimedOnDay)
					}),
					i18n.t('progression.panel.peakBookValue', {
						value: i18n.format.currency(completeSummary.peakBookValue)
					}),
					i18n.t('progression.panel.storeCap', {
						cap: i18n.format.integer(completeSummary.storeCap)
					})
				].join(' · ')
			: ''
	);

	const nextMilestoneLabel = $derived(
		currentTier
			? i18n.t('progression.panel.nextMilestone', { tier: i18n.t(currentTier.tier.titleKey) })
			: ''
	);

	function formatGoalValue(evidence: ObjectiveEvidence, value: number): string {
		switch (METRIC_REGISTRY[evidence.metric].format) {
			case 'currency':
				return i18n.format.currency(value);
			case 'percent':
				return i18n.format.percent(value);
			default:
				return i18n.format.decimal(value);
		}
	}

	const compactFormats = $derived.by(() => {
		const locale = i18n.locale;
		return {
			number: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
			currency: new Intl.NumberFormat(locale, {
				style: 'currency',
				currency: 'USD',
				currencyDisplay: 'narrowSymbol',
				notation: 'compact',
				maximumFractionDigits: 1
			}),
			signedCurrency: new Intl.NumberFormat(locale, {
				style: 'currency',
				currency: 'USD',
				currencyDisplay: 'narrowSymbol',
				notation: 'compact',
				signDisplay: 'exceptZero',
				maximumFractionDigits: 1
			}),
			percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
		};
	});

	/** Six figures no longer fit beside three goals on a phone. */
	function formatCash(cash: number): string {
		return viewportWidth <= 600 && Math.abs(cash) >= 100_000
			? compactFormats.currency.format(cash)
			: i18n.format.currency(cash);
	}

	function formatGoalValueCompact(evidence: ObjectiveEvidence, value: number): string {
		switch (METRIC_REGISTRY[evidence.metric].format) {
			case 'currency':
				return compactFormats.currency.format(value);
			case 'percent':
				return compactFormats.percent.format(value);
			default:
				return compactFormats.number.format(value);
		}
	}

	function goalIcon(goal: ProgressionGoalEvaluation): UiIconName {
		return GOAL_ICONS[goal.evidence.metric] ?? 'trophy';
	}

	function goalLabel(goal: ProgressionGoalEvaluation): string {
		const target = formatGoalValue(goal.evidence, goal.evidence.target);
		return i18n.t(goal.goal.labelKey, { target });
	}

	function goalProgressLabel(goal: ProgressionGoalEvaluation): string {
		return `${goalLabel(goal)} — ${i18n.t('scenarioObjectives.actualTarget', {
			actual: formatGoalValue(goal.evidence, goal.evidence.actual),
			target: formatGoalValue(goal.evidence, goal.evidence.target)
		})}`;
	}

	const goalProgressSummary = $derived(
		currentTier ? i18n.format.list(currentTier.goals.map(goalProgressLabel)) : ''
	);

	function selectView(view: MapViewId): void {
		if (mapSwitchOpen) closeMapSwitch();
		onSelectView(view);
	}
</script>

<header
	class={['top-strip', { 'switch-open': mapSwitchOpen }]}
	aria-label={i18n.t('topBar.statusBar')}
	data-frame-part="top-strip"
	{@attach compact && mapSwitchOpen && dismissMapSwitch}
>
	<div class="city-block">
		{#if compact}
			<button
				bind:this={medallionButton}
				type="button"
				class="medallion medallion-button"
				aria-label={i18n.t('gameMenu.mapView')}
				aria-expanded={mapSwitchOpen}
				aria-controls={mapSwitchId}
				title={i18n.t('gameMenu.mapView')}
				onclick={toggleMapSwitch}
			>
				<img src={asset(medallionArt)} alt="" />
			</button>
		{:else}
			<span class="medallion" aria-hidden="true">
				<img src={asset(medallionArt)} alt="" />
			</span>
		{/if}
		<h1 class="city-title" {title}>{title}</h1>
		<nav
			id={mapSwitchId}
			class={['map-switch', { open: mapSwitchOpen }]}
			aria-label={i18n.t('gameMenu.mapView')}
		>
			{#each MAP_VIEWS as view (view.id)}
				<button
					type="button"
					class="map-view-button"
					aria-label={i18n.t(view.labelKey)}
					title={i18n.t(view.labelKey)}
					aria-pressed={activeMapView === view.id}
					onclick={() => selectView(view.id)}
				>
					<HudIcon name={view.icon} />
				</button>
			{/each}
		</nav>
	</div>

	{#if currentTier}
		<button
			type="button"
			class="goals"
			aria-label={nextMilestoneLabel}
			aria-describedby={goalsProgressId}
			title={nextMilestoneLabel}
			onclick={onOpenGoals}
		>
			<span class="goal-medallion" aria-hidden="true">
				<HudIcon name={currentTier.goals[0] ? goalIcon(currentTier.goals[0]) : 'trophy'} />
			</span>
			{#each currentTier.goals as goal (goal.goal.id)}
				<span
					class={['goal-counter', { done: goal.passes }]}
					data-goal-id={goal.goal.id}
					data-done={goal.passes ? 'true' : 'false'}
					title={goalProgressLabel(goal)}
					aria-hidden="true"
				>
					<span class="goal-tile"><HudIcon name={goalIcon(goal)} /></span>
					<span class="goal-value"
						>{formatGoalValueCompact(goal.evidence, goal.evidence.actual)}/{formatGoalValueCompact(
							goal.evidence,
							goal.evidence.target
						)}</span
					>
				</span>
			{/each}
			<span id={goalsProgressId} class="sr-only">{goalProgressSummary}</span>
		</button>
	{:else if showGoals && allTiersClaimed}
		<button
			type="button"
			class="goals-trophy"
			aria-label={i18n.t('frame.goals.complete')}
			title={trophySummary}
			onclick={onOpenGoals}
		>
			<HudIcon name="trophy" />
		</button>
	{/if}

	<div class="resources">
		{#if game}
			<div class="cash-group">
				<HudIcon name="coin" />
				<span class="sr-only">{i18n.t('topBar.cash')}: {i18n.format.currency(game.cash)}</span>
				<span
					class="cash-value"
					aria-hidden="true"
					title={i18n.format.currency(game.cash)}
					data-testid="cash-readout">{formatCash(game.cash)}</span
				>
				{#if lastReport}
					<span
						class={[
							'cash-change',
							{
								positive: lastReport.netCashChange > 0,
								negative: lastReport.netCashChange < 0
							}
						]}
					>
						<span class="sr-only"
							>{i18n.t('frame.cash.change', {
								change: i18n.format.signedCurrency(lastReport.netCashChange)
							})}</span
						>
						{#if lastReport.netCashChange > 0}
							<HudIcon name="up" />
						{:else if lastReport.netCashChange < 0}
							<HudIcon name="down" />
						{/if}
						<span class="cash-change-value" aria-hidden="true"
							>{i18n.format.signedCurrency(lastReport.netCashChange)}</span
						>
					</span>
				{/if}
			</div>
		{/if}
		<button
			type="button"
			class="gear-button"
			aria-label={i18n.t('gameMenu.menu')}
			title={i18n.t('gameMenu.menu')}
			aria-expanded={menuOpen}
			data-testid="game-menu-trigger"
			onclick={onOpenMenu}
		>
			<HudIcon name="gear" />
		</button>
	</div>
</header>

<style>
	.top-strip,
	.top-strip * {
		box-sizing: border-box;
	}

	.top-strip {
		position: fixed;
		top: var(--frame-strip-top);
		left: 16px;
		right: 16px;
		height: var(--frame-strip-height);
		z-index: 30;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
		align-items: center;
		gap: 12px;
		pointer-events: none;
		color: var(--frame-cream);
		font-family: var(--font-ui);
	}

	/* The open phone map switch stays above open drawers/trays (40) and the
	   alert list (41), while modals (60) still cover the strip. */
	.top-strip.switch-open {
		z-index: 42;
	}

	.top-strip > * {
		pointer-events: auto;
	}

	.city-block,
	.goals,
	.resources {
		height: 100%;
		border: 2px solid var(--frame-outline);
		border-radius: 16px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 5px 0 var(--frame-outline),
			0 12px 22px rgb(0 0 0 / 0.35);
		color: var(--frame-cream);
	}

	.city-block {
		grid-column: 1;
		justify-self: start;
		position: relative;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 0 16px 0 86px;
		min-width: 0;
		max-width: 100%;
	}

	.medallion {
		position: absolute;
		left: -2px;
		top: 50%;
		transform: translateY(-50%);
		width: 80px;
		height: 80px;
		border: 3px solid var(--frame-outline);
		border-radius: 50%;
		background: radial-gradient(var(--frame-brass-light), var(--frame-brass));
		box-shadow:
			0 0 0 3px var(--frame-outline),
			inset 0 0 0 3px var(--frame-brass-light);
		display: grid;
		place-items: center;
		overflow: hidden;
		padding: 0;
	}

	.medallion img {
		width: 66px;
		height: 66px;
		object-fit: contain;
		display: block;
	}

	.medallion-button {
		cursor: pointer;
	}

	.city-title {
		margin: 0;
		font-family: var(--font-display);
		font-size: 25px;
		font-weight: 400;
		line-height: 1.05;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--frame-cream);
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		border: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.map-switch {
		display: flex;
		flex: none;
		gap: 6px;
	}

	.map-view-button {
		width: 48px;
		height: 48px;
		padding: 0;
		border: 0;
		border-radius: 12px;
		background: #2c1a0d;
		color: var(--frame-cream);
		display: grid;
		place-items: center;
		cursor: pointer;
	}

	.map-view-button[aria-pressed='true'] {
		background: var(--frame-cream);
		color: var(--frame-ink);
		box-shadow: 0 0 0 2px var(--frame-brass-light);
	}

	.map-view-button :global(svg),
	.map-view-button :global(img) {
		width: 24px;
		height: 24px;
	}

	.goals {
		grid-column: 2;
		justify-self: center;
		position: relative;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 0 18px 0 74px;
		font: inherit;
		cursor: pointer;
	}

	.goal-medallion {
		position: absolute;
		left: -8px;
		top: 50%;
		transform: translateY(-50%);
		width: 72px;
		height: 72px;
		border: 3px solid var(--frame-outline);
		border-radius: 50%;
		background: radial-gradient(#fff1c9, #e0a93f);
		box-shadow:
			0 0 0 3px var(--frame-outline),
			inset 0 0 0 4px var(--frame-brass-light);
		display: grid;
		place-items: center;
		color: var(--frame-ink);
	}

	.goal-medallion :global(svg),
	.goal-medallion :global(img) {
		width: 30px;
		height: 30px;
	}

	.goal-counter {
		display: inline-grid;
		justify-items: center;
		align-items: center;
		min-width: 48px;
		color: var(--frame-cream-2);
	}

	.goal-tile {
		width: 48px;
		height: 48px;
		border-radius: 12px;
		background: #2c1a0d;
		display: grid;
		place-items: center;
	}

	.goal-tile :global(svg),
	.goal-tile :global(img) {
		width: 26px;
		height: 26px;
	}

	.goal-value {
		position: relative;
		z-index: 1;
		margin-top: -11px;
		padding: 1px 6px;
		border-radius: 8px;
		background: var(--frame-cream);
		color: var(--frame-ink);
		box-shadow: 0 0 0 2px var(--frame-outline);
		font-size: 12px;
		font-weight: 700;
		line-height: 1.25;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.goal-counter.done .goal-value {
		background: var(--action-green);
		color: #fff;
	}

	.goals-trophy {
		grid-column: 2;
		justify-self: center;
		width: 56px;
		height: 56px;
		padding: 0;
		border: 2px solid var(--frame-outline);
		border-radius: 14px;
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 4px 0 var(--frame-outline),
			0 8px 14px rgb(0 0 0 / 0.35);
		color: var(--frame-brass-light);
		display: grid;
		place-items: center;
		cursor: pointer;
	}

	.goals-trophy :global(svg),
	.goals-trophy :global(img) {
		width: 28px;
		height: 28px;
	}

	.resources {
		grid-column: 3;
		justify-self: end;
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 0 12px 0 16px;
	}

	.cash-group {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.cash-group > :global(svg),
	.cash-group > :global(img) {
		width: 24px;
		height: 24px;
		color: var(--frame-brass-light);
	}

	.cash-value {
		font-size: 24px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
		white-space: nowrap;
	}

	.cash-change {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		font-size: 14px;
		font-weight: 700;
		color: var(--frame-cream-2);
		white-space: nowrap;
	}

	.cash-change :global(svg),
	.cash-change :global(img) {
		width: 12px;
		height: 12px;
	}

	.cash-change.positive {
		color: #a8e39f;
	}

	.cash-change.negative {
		color: #ffb0a1;
	}

	.gear-button {
		width: 46px;
		height: 46px;
		padding: 0;
		border: 0;
		border-radius: 12px;
		background: #2c1a0d;
		color: var(--frame-cream-2);
		display: grid;
		place-items: center;
		cursor: pointer;
		flex: none;
	}

	.gear-button :global(svg),
	.gear-button :global(img) {
		width: 22px;
		height: 22px;
	}

	button:focus-visible {
		outline: 3px solid #7fd0f5;
		outline-offset: 2px;
	}

	button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	@media (max-width: 1279px) {
		.top-strip {
			grid-template-columns: minmax(0, 1fr) auto auto;
		}

		.city-block {
			gap: 10px;
			padding: 0 10px 0 82px;
		}

		.map-switch {
			gap: 4px;
		}

		.map-view-button {
			width: 44px;
			height: 44px;
		}

		.goals {
			gap: 8px;
			padding: 0 12px;
		}

		.goal-medallion {
			display: none;
		}

		.resources {
			gap: 10px;
		}

		.cash-value {
			font-size: 20px;
		}
	}

	@media (max-width: 900px), (max-width: 1140px) and (max-height: 480px) {
		.top-strip {
			top: var(--frame-strip-top);
			left: 10px;
			right: 10px;
			height: var(--frame-strip-height);
			padding: 0 8px 0 66px;
			display: flex;
			align-items: center;
			gap: 8px;
			pointer-events: auto;
			background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
			border: 2px solid var(--frame-outline);
			border-radius: 14px;
			box-shadow:
				inset 0 0 0 2px var(--frame-brass),
				0 5px 0 var(--frame-outline),
				0 10px 18px rgb(0 0 0 / 0.35);
		}

		.top-strip > * {
			pointer-events: auto;
		}

		.city-block,
		.goals,
		.goals-trophy,
		.resources {
			height: auto;
			border: 0;
			border-radius: 0;
			background: none;
			box-shadow: none;
			padding: 0;
		}

		.city-block {
			position: static;
			order: 1;
			width: 0;
			flex: none;
			min-width: 0;
		}

		.medallion {
			left: -2px;
			top: 50%;
			transform: translateY(-50%);
			width: 60px;
			height: 60px;
			box-shadow:
				0 0 0 3px var(--frame-outline),
				inset 0 0 0 3px var(--frame-brass-light);
		}

		.medallion img {
			width: 48px;
			height: 48px;
		}

		.city-title {
			position: absolute;
			width: 1px;
			height: 1px;
			margin: -1px;
			padding: 0;
			border: 0;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.map-switch {
			position: absolute;
			top: calc(100% + 8px);
			/* Right of the alert column so the popover never sits under it. */
			left: var(--frame-edge-left);
			z-index: 2;
			display: none;
			flex-direction: column;
			gap: 6px;
			padding: 8px;
			border: 2px solid var(--frame-outline);
			border-radius: 12px;
			background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
			box-shadow:
				inset 0 0 0 2px var(--frame-brass),
				0 5px 0 var(--frame-outline),
				0 10px 18px rgb(0 0 0 / 0.35);
		}

		.map-switch.open {
			display: flex;
		}

		.map-view-button {
			width: 44px;
			height: 44px;
		}

		.goals {
			order: 3;
			margin-left: auto;
			gap: 4px;
		}

		.goal-medallion {
			display: none;
		}

		.goal-counter {
			min-width: 34px;
		}

		.goal-tile {
			width: 34px;
			height: 34px;
			border-radius: 9px;
		}

		.goal-tile :global(svg),
		.goal-tile :global(img) {
			width: 18px;
			height: 18px;
		}

		.goal-value {
			margin-top: -8px;
			padding: 0 3px;
			border-radius: 6px;
			font-size: 9px;
		}

		.goals-trophy {
			order: 3;
			margin-left: auto;
			width: 40px;
			height: 40px;
			border: 2px solid var(--frame-outline);
			border-radius: 10px;
			background: #2c1a0d;
			box-shadow: none;
		}

		.goals-trophy :global(svg),
		.goals-trophy :global(img) {
			width: 22px;
			height: 22px;
		}

		.resources {
			display: contents;
		}

		.cash-group {
			order: 2;
			gap: 4px;
		}

		.cash-group > :global(svg),
		.cash-group > :global(img) {
			width: 20px;
			height: 20px;
		}

		.cash-value {
			font-size: 17px;
		}

		.cash-change {
			display: none;
		}

		.gear-button {
			order: 4;
			width: 40px;
			height: 40px;
			border-radius: 10px;
		}

		.gear-button :global(svg),
		.gear-button :global(img) {
			width: 20px;
			height: 20px;
		}
	}

	@media (max-width: 380px) {
		.cash-group > :global(svg),
		.cash-group > :global(img) {
			display: none;
		}
	}
</style>
