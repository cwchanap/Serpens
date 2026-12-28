<script lang="ts">
	import type { UiIconName } from '$lib/assets/gameArt';
	import type { FinanceMetrics } from '$lib/game/financeMetrics';
	import type { Scorecard, ScoreKey } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import HudIcon from '../HudIcon.svelte';
	import MoneyCard from './MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		scorecard: Scorecard;
		metrics: Pick<FinanceMetrics, 'cashRunway' | 'debtServiceCoverage'>;
	}

	let { i18n, scorecard, metrics }: Props = $props();

	const SCORES: readonly { key: ScoreKey; icon: UiIconName }[] = [
		{ key: 'profit', icon: 'coin' },
		{ key: 'customerSatisfaction', icon: 'smile' },
		{ key: 'staffMorale', icon: 'heart' },
		{ key: 'marketPosition', icon: 'crown' }
	];

	const runway = $derived(
		metrics.cashRunway.kind === 'ninetyPlus'
			? i18n.t('financePanel.ui.ninetyPlusDays')
			: i18n.format.days(metrics.cashRunway.days)
	);
	const coverage = $derived(
		metrics.debtServiceCoverage === null
			? '—'
			: `${i18n.format.decimal(metrics.debtServiceCoverage)}×`
	);
</script>

<MoneyCard title={i18n.t('moneyLedger.health.title')} quietTitle>
	<div class="health">
		<div class="scores">
			{#each SCORES as { key, icon } (key)}
				{@const label = i18n.labels.scoreKey(key)}
				{@const score = scorecard[key]}
				<div class="score" title={label}>
					<HudIcon name={icon} />
					<div
						class="bar"
						role="meter"
						aria-label={label}
						aria-valuemin="0"
						aria-valuemax="100"
						aria-valuenow={score}
					>
						<div class={{ low: score < 40 }} style:width={`${score}%`}></div>
					</div>
					<strong>{i18n.format.integer(score)}</strong>
				</div>
			{/each}
		</div>
		<dl>
			<div>
				<dt>{i18n.t('financePanel.metrics.cashRunway')}</dt>
				<dd>{runway}</dd>
			</div>
			<div>
				<dt>{i18n.t('financePanel.metrics.debtServiceCoverage')}</dt>
				<dd>{coverage}</dd>
			</div>
		</dl>
	</div>
</MoneyCard>

<style>
	.health {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
		align-items: center;
		gap: 0.9rem;
	}

	.scores {
		display: grid;
		gap: 0.25rem;
	}

	.score {
		display: grid;
		grid-template-columns: 1.15rem minmax(0, 1fr) 1.6rem;
		align-items: center;
		gap: 0.4rem;
	}

	.score :global(:is(img, svg)) {
		width: 1.15rem;
		height: 1.15rem;
	}

	.score strong {
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.bar {
		height: 9px;
		overflow: hidden;
		border-radius: 5px;
		background: var(--frame-cream-3);
	}

	.bar div {
		height: 100%;
		border-radius: 5px;
		background: var(--action-green);
	}

	.bar .low {
		background: var(--action-red);
	}

	dl {
		display: grid;
		gap: 0.4rem;
		margin: 0;
	}

	dt {
		color: var(--frame-ink-2);
		font-size: 0.75rem;
		line-height: 1.15;
	}

	dd {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.25rem;
		line-height: 1.1;
	}
</style>
