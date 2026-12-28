<script lang="ts">
	import type { FinanceMetrics } from '$lib/game/financeMetrics';
	import type { I18nBundle } from '$lib/i18n';
	import { LOAN_TERMS } from '../moneyLedger';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		creditAssessments: FinanceMetrics['creditAssessments'];
	}

	let { i18n, creditAssessments }: Props = $props();
</script>

<MoneyCard title={i18n.t('financePanel.ui.creditOffer')}>
	<p>{i18n.t('financePanel.ui.creditExplanation')}</p>
	{#each LOAN_TERMS as termDays (termDays)}
		{@const credit = creditAssessments[termDays]}
		<article data-testid={`credit-terms-${termDays}`}>
			<h4>{i18n.labels.loanTerm(termDays)}</h4>
			<dl class="figures">
				<div>
					<dt>{i18n.t('financePanel.ui.availableCredit')}</dt>
					<dd>{i18n.format.currency(credit.availableCredit)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.credit.baseApr')}</dt>
					<dd>{i18n.format.apr(credit.baseRateBps)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.credit.adjustments')}</dt>
					<dd>
						{i18n.t('financePanel.ui.healthAdjustment', {
							amount: i18n.format.apr(credit.healthPenaltyBps)
						})} · {i18n.t('financePanel.ui.historyAdjustment', {
							amount: i18n.format.apr(credit.historyPenaltyBps)
						})}
					</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.finalApr')}</dt>
					<dd>{i18n.format.apr(credit.annualInterestRateBps)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.operatingCashFlow')}</dt>
					<dd>
						{i18n.format.currency(credit.weeklyOperatingCashFlow)}
						{i18n.t('financePanel.ui.perWeek')}
					</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.principalHeadroom')}</dt>
					<dd>{i18n.format.currency(credit.principalHeadroom)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.serviceHeadroom')}</dt>
					<dd>
						{i18n.format.currency(credit.weeklyServiceHeadroom)}
						{i18n.t('financePanel.ui.perWeek')}
					</dd>
				</div>
			</dl>
			{#if credit.reasons.length > 0}
				<p>
					{credit.reasons
						.map((reason) => i18n.t(`financePanel.credit.reasons.${reason}`))
						.join(' · ')}
				</p>
			{/if}
		</article>
	{/each}
</MoneyCard>
