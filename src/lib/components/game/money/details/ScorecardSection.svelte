<script lang="ts">
	import type { DailyReport, Scorecard, ScoreKey } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		scorecard: Scorecard;
		latest: DailyReport | null;
	}

	let { i18n, scorecard, latest }: Props = $props();

	const SCORE_KEYS: readonly ScoreKey[] = [
		'profit',
		'customerSatisfaction',
		'staffMorale',
		'marketPosition'
	];
</script>

<MoneyCard title={i18n.t('scorecard.title')}>
	<dl class="figures">
		{#each SCORE_KEYS as key (key)}
			<div>
				<dt>{i18n.labels.scoreKey(key)}</dt>
				<dd>{i18n.format.integer(scorecard[key])} / 100</dd>
			</div>
		{/each}
	</dl>
	<p>{i18n.t('scorecard.profitScoreHint')}</p>
	{#if latest}
		<p>
			{i18n.t('scorecard.lastOperatingCashFlow', {
				day: i18n.format.integer(latest.day),
				amount: i18n.format.currency(latest.operatingCashFlow)
			})}
		</p>
	{/if}
</MoneyCard>
