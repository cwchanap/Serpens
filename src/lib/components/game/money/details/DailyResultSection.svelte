<script lang="ts">
	import type { DailyCashContributorKind, DailyResultView } from '$lib/game/reports';
	import type { I18nBundle, TranslationKey } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		view: DailyResultView | null;
		/** Null before the company exists. */
		currentCash: number | null;
	}

	let { i18n, view, currentCash }: Props = $props();

	const CONTRIBUTOR_LABEL_KEYS: Record<DailyCashContributorKind, TranslationKey> = {
		'import-spend': 'dailyResult.contributors.importSpend',
		'principal-repaid': 'dailyResult.contributors.principalRepayment',
		'interest-paid': 'dailyResult.contributors.interestPayment',
		'principal-borrowed': 'dailyResult.contributors.loanProceeds'
	};

	const headlines = $derived.by(() => {
		if (view === null) return [];
		const { latest, comparison } = view;
		return [
			{
				testId: 'daily-result-revenue',
				label: i18n.t('reportsPanel.metrics.revenue'),
				value: latest.revenue,
				delta: comparison?.revenueDelta
			},
			{
				testId: 'daily-result-operating-income',
				label: i18n.t('reportsPanel.metrics.operatingIncome'),
				value: latest.operatingIncome,
				delta: comparison?.operatingIncomeDelta
			},
			{
				testId: 'daily-result-net-cash-change',
				label: i18n.t('reportsPanel.metrics.netCashChange'),
				value: latest.netCashChange,
				delta: comparison?.netCashChangeDelta
			}
		];
	});
</script>

<MoneyCard title={i18n.t('dailyResult.title')}>
	<div class="daily-result" data-testid="daily-result">
		{#if view === null}
			<p data-testid="daily-result-empty">{i18n.t('dailyResult.empty')}</p>
		{:else}
			<h4 data-testid="daily-result-day">
				{i18n.t('dailyResult.dayCompletedResult', { day: i18n.format.integer(view.latest.day) })}
			</h4>
			<dl class="figures headline">
				{#each headlines as { testId, label, value, delta } (testId)}
					<div>
						<dt>{label}</dt>
						<dd>
							<!-- The testid targets the number alone so exact-value checks do not
							     have to match the delta subline as well. -->
							<span data-testid={testId}>{i18n.format.currency(value)}</span>
							{#if delta !== undefined && view.comparison}
								<small data-testid={`${testId}-delta`}>
									{i18n.format.signedCurrency(delta)}
									{i18n.t('dailyResult.vsDay', {
										day: i18n.format.integer(view.comparison.previousDay)
									})}
								</small>
							{/if}
						</dd>
					</div>
				{/each}
			</dl>
		{/if}

		{#if currentCash !== null}
			<dl class="figures">
				<div data-testid="daily-result-current-cash">
					<dt>{i18n.t('dailyResult.currentCash')}</dt>
					<dd>{i18n.format.currency(currentCash)}</dd>
				</div>
			</dl>
		{/if}

		{#if view !== null}
			<dl class="figures" data-testid="daily-result-bridge">
				<div data-testid="daily-result-bridge-operating">
					<dt>{i18n.t('reportsPanel.metrics.operatingCashFlow')}</dt>
					<dd>{i18n.format.currency(view.latest.operatingCashFlow)}</dd>
				</div>
				<div data-testid="daily-result-bridge-financing">
					<dt>{i18n.t('reportsPanel.metrics.financingCashFlow')}</dt>
					<dd>{i18n.format.currency(view.latest.financingCashFlow)}</dd>
				</div>
				<div data-testid="daily-result-bridge-net">
					<dt>{i18n.t('reportsPanel.metrics.netCashChange')}</dt>
					<dd>{i18n.format.currency(view.latest.netCashChange)}</dd>
				</div>
			</dl>
			<p>
				{#if view.latest.operatingIncome > 0 && view.latest.netCashChange < 0}
					{i18n.t('dailyResult.explanation.operatingProfitCashFall')}
				{:else}
					{i18n.t('dailyResult.explanation.neutral')}
				{/if}
			</p>
			{#if view.contributors.length > 0}
				<h4>{i18n.t('dailyResult.contributors.title')}</h4>
				<dl class="figures">
					{#each view.contributors as contributor (contributor.kind)}
						<div data-testid="daily-result-contributor">
							<dt>{i18n.t(CONTRIBUTOR_LABEL_KEYS[contributor.kind])}</dt>
							<dd>{i18n.format.signedCurrency(contributor.amount)}</dd>
						</div>
					{/each}
				</dl>
			{/if}
		{/if}
	</div>
</MoneyCard>

<style>
	.daily-result {
		display: grid;
		gap: 0.6rem;
	}

	.headline dd {
		font-size: 1.1rem;
	}

	small {
		display: block;
		font-size: 0.78rem;
		font-weight: 400;
	}
</style>
