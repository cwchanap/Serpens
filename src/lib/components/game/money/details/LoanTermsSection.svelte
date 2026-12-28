<script lang="ts">
	import {
		estimateNextLoanPayment,
		getLoanArrearsAmount,
		getPayoffAmount
	} from '$lib/game/finance';
	import type { FinanceMetrics } from '$lib/game/financeMetrics';
	import type { LoanInstrument } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		/** Every loan the company has taken, closed ones included. */
		loans: LoanInstrument[];
		metrics: FinanceMetrics;
	}

	let { i18n, loans, metrics }: Props = $props();

	function describeNextPayment(loan: LoanInstrument): string {
		if (loan.nextPaymentDay === null) return i18n.t('financePanel.ui.noPaymentScheduled');
		const day = i18n.t('financePanel.ui.day', { day: i18n.format.integer(loan.nextPaymentDay) });
		return `${i18n.format.currency(estimateNextLoanPayment(loan))} · ${day}`;
	}
</script>

<MoneyCard title={i18n.t('moneyLedger.details.loanTerms')}>
	<dl class="figures">
		<div>
			<dt>{i18n.t('financePanel.metrics.outstandingPrincipal')}</dt>
			<dd>{i18n.format.currency(metrics.outstandingPrincipal)}</dd>
		</div>
		<div>
			<dt>{i18n.t('financePanel.metrics.amountDue')}</dt>
			<dd>{i18n.format.currency(metrics.amountDue)}</dd>
		</div>
	</dl>
	{#each loans as loan (loan.id)}
		<article data-testid={`loan-terms-${loan.id}`}>
			<h4>{i18n.labels.loanPurpose(loan.purpose)} · {i18n.labels.loanStatus(loan.status)}</h4>
			<dl class="figures">
				<div>
					<dt>{i18n.t('financePanel.ui.originalPrincipal')}</dt>
					<dd>{i18n.format.currency(loan.originalPrincipal)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.remainingPrincipal')}</dt>
					<dd>{i18n.format.currency(loan.remainingPrincipal)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.apr')}</dt>
					<dd>{i18n.format.apr(loan.annualInterestRateBps)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.term')}</dt>
					<dd>{i18n.labels.loanTerm(loan.termDays)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.arrears')}</dt>
					<dd>{i18n.format.currency(getLoanArrearsAmount(loan))}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.metrics.nextPayment')}</dt>
					<dd>{describeNextPayment(loan)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.payoffQuote')}</dt>
					<dd>{i18n.format.currency(getPayoffAmount(loan))}</dd>
				</div>
			</dl>
		</article>
	{/each}
</MoneyCard>
