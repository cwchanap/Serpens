<script lang="ts">
	import { getCashFlowCeiling, type CashFlowDay } from '$lib/game/reportDetails';
	import type { I18nBundle } from '$lib/i18n';
	import HudIcon from '../HudIcon.svelte';
	import { CASH_FLOW_WINDOWS, type CashFlowWindow } from './moneyLedger';
	import MoneyCard from './MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		/** Completed days inside the selected window, oldest first. */
		days: CashFlowDay[];
		windowDays: CashFlowWindow;
		onSelectWindow: (days: CashFlowWindow) => void;
	}

	let { i18n, days, windowDays, onSelectWindow }: Props = $props();

	const latest = $derived(days.at(-1));
	const ceiling = $derived(getCashFlowCeiling(days));

	function describeDay({ day, income, spending }: CashFlowDay): string {
		return i18n.t('moneyLedger.cashFlow.day', {
			day: i18n.format.integer(day),
			income: i18n.format.currency(income),
			spending: i18n.format.currency(spending)
		});
	}
</script>

{#snippet bar(kind: 'income' | 'spending', amount: number)}
	<i
		class={[kind, { 'off-scale': amount > ceiling }]}
		style:height={`${Math.min(1, amount / ceiling) * 100}%`}
	></i>
{/snippet}

<MoneyCard title={i18n.t('moneyLedger.cashFlow.title')} quietTitle>
	<div class="cash-flow">
		<div class="windows" role="group" aria-label={i18n.t('moneyLedger.cashFlow.window')}>
			{#each CASH_FLOW_WINDOWS as option (option)}
				<button
					type="button"
					aria-pressed={windowDays === option}
					aria-label={i18n.format.days(option)}
					onclick={() => onSelectWindow(option)}
				>
					{i18n.t('financePanel.ui.daysShort', { days: i18n.format.integer(option) })}
				</button>
			{/each}
		</div>
		{#if latest}
			<ol class="bars" data-testid="cash-flow-bars">
				{#each days as day (day.day)}
					<li title={describeDay(day)}>
						<span class="sr-only">{describeDay(day)}</span>
						{@render bar('income', day.income)}
						{@render bar('spending', day.spending)}
					</li>
				{/each}
			</ol>
			<dl
				class="latest"
				title={i18n.t('dailyResult.dayCompletedResult', { day: i18n.format.integer(latest.day) })}
			>
				<div class="income">
					<dt title={i18n.t('moneyLedger.cashFlow.income')}>
						<span class="sr-only">{i18n.t('moneyLedger.cashFlow.income')}</span>
					</dt>
					<dd data-testid="cash-flow-income">{i18n.format.currency(latest.income)}</dd>
				</div>
				<div class="spending">
					<dt title={i18n.t('moneyLedger.cashFlow.spending')}>
						<span class="sr-only">{i18n.t('moneyLedger.cashFlow.spending')}</span>
					</dt>
					<dd data-testid="cash-flow-spending">{i18n.format.currency(latest.spending)}</dd>
				</div>
				<div class={['result', { loss: latest.result < 0 }]}>
					<dt title={i18n.t('reportsPanel.metrics.operatingIncome')}>
						<HudIcon name="coin" />
						<span class="sr-only">{i18n.t('reportsPanel.metrics.operatingIncome')}</span>
					</dt>
					<dd data-testid="cash-flow-result">{i18n.format.signedCurrency(latest.result)}</dd>
				</div>
			</dl>
		{:else}
			<p>{i18n.t('dailyResult.empty')}</p>
		{/if}
	</div>
</MoneyCard>

<style>
	.cash-flow {
		--spending: #e39b7f;
		display: grid;
		gap: 0.5rem;
	}

	.windows {
		display: flex;
		justify-content: flex-end;
		gap: 0.25rem;
	}

	.windows button {
		min-width: 2.75rem;
		min-height: 1.75rem;
		padding: 0 0.5rem;
		border: 0;
		border-radius: 8px;
		background: var(--frame-cream-2);
		color: var(--frame-ink-2);
		font-size: 0.8rem;
		font-weight: 700;
	}

	.windows button[aria-pressed='true'] {
		background: var(--frame-ink);
		color: var(--frame-cream);
	}

	.bars {
		display: flex;
		align-items: flex-end;
		gap: 3px;
		height: 88px;
		margin: 0;
		padding: 0;
		border-bottom: 2px solid var(--frame-cream-3);
		list-style: none;
	}

	.bars li {
		position: relative;
		display: flex;
		flex: 1 1 0;
		align-items: flex-end;
		justify-content: center;
		gap: 1px;
		height: 100%;
		border-radius: 4px 4px 0 0;
	}

	.bars li:hover {
		background: var(--frame-cream-2);
	}

	.bars i {
		flex: 0 1 12px;
		min-height: 1px;
		border-radius: 3px 3px 0 0;
	}

	.bars .income {
		background: var(--action-green);
	}

	.bars .spending {
		background: var(--spending);
	}

	/* A torn top says the bar goes on past the scale. */
	.bars .off-scale {
		border-radius: 0;
		clip-path: polygon(
			0 5px,
			50% 0,
			100% 5px,
			100% 9px,
			50% 4px,
			0 9px,
			0 12px,
			50% 7px,
			100% 12px,
			100% 100%,
			0 100%
		);
	}

	.latest {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin: 0;
		font-size: 1rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.latest div {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.latest dd {
		margin: 0;
	}

	.latest .income dt,
	.latest .spending dt {
		width: 0.85rem;
		height: 0.85rem;
		border-radius: 3px;
		background: var(--action-green);
	}

	.latest .spending dt {
		background: var(--spending);
	}

	.latest .result {
		font-size: 1.15rem;
		color: var(--action-green-dark);
	}

	.latest .result.loss {
		color: var(--action-red-dark);
	}

	p {
		margin: 0;
	}
</style>
