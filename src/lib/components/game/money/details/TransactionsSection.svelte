<script lang="ts">
	import type { FinanceTransaction } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		transactions: FinanceTransaction[];
	}

	let { i18n, transactions }: Props = $props();

	const newestFirst = $derived([...transactions].reverse());
</script>

<MoneyCard title={i18n.t('financePanel.ui.transactionActivity')}>
	{#if newestFirst.length > 0}
		<ol data-testid="ledger-transactions">
			{#each newestFirst as { id, day, kind, cashDelta, principalAmount, interestAmount } (id)}
				<li>
					<strong>{i18n.t(`financePanel.transactions.${kind}`)}</strong>
					· {i18n.t('financePanel.ui.day', { day: i18n.format.integer(day) })}
					· {i18n.t('financePanel.ui.cash')}
					{i18n.format.signedCurrency(cashDelta)} · {i18n.t('financePanel.ui.principal')}
					{i18n.format.currency(principalAmount)} · {i18n.t('financePanel.ui.interest')}
					{i18n.format.currency(interestAmount)}
				</li>
			{/each}
		</ol>
	{:else}
		<p>{i18n.t('financePanel.ui.noActivity')}</p>
	{/if}
</MoneyCard>
