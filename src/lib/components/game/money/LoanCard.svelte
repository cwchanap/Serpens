<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import {
		estimateNextLoanPayment,
		getLoanArrearsAmount,
		getPayoffAmount
	} from '$lib/game/finance';
	import { getLoanCoins, quoteLoanAction, type LoanAction } from '$lib/game/financeMetrics';
	import type { GameState, LoanInstrument } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import HudIcon from '../HudIcon.svelte';
	import { focusDrawer } from '../drawerFocus.svelte';
	import {
		describeFinanceFailure,
		LOAN_TERMS,
		parseWholeDollars,
		type LoanActionAvailability
	} from './moneyLedger';
	import MoneyCard from './MoneyCard.svelte';

	interface Props {
		game: GameState;
		i18n: I18nBundle;
		loan: LoanInstrument;
		/** An alert pointed at this loan: bring it into view with its actions open. */
		focused: boolean;
		busy: boolean;
		available: LoanActionAvailability;
		/** Shown in place of the actions while one of them is being reviewed. */
		review: Snippet | null;
		onReview: (action: LoanAction) => void;
	}

	let { game, i18n, loan, focused, busy, available, review, onReview }: Props = $props();

	const titleId = $props.id();
	let expanded = $state(false);
	let repayAmount = $state('');
	let repayFailure = $state<string | null>(null);
	let repayButton = $state<HTMLButtonElement>();

	const coins = $derived(getLoanCoins(loan));
	const coinsLabel = $derived(i18n.t('moneyLedger.loan.coins', { ...coins }));
	/** Nothing to open the actions for. A running command only disables them for a moment. */
	const locked = $derived(!busy && !available.repay && !available.payoff && !available.refinance);
	const arrears = $derived(getLoanArrearsAmount(loan));
	const name = $derived(
		`${i18n.labels.loanPurpose(loan.purpose)} · ${i18n.labels.loanStatus(loan.status)}`
	);

	function revealWhenFocused(card: HTMLElement): void {
		if (!focused) return;
		const actionable = !untrack(() => locked);
		expanded = actionable;
		void tick().then(() => {
			card.scrollIntoView({ block: 'nearest' });
			// A real button, because Space on anything else pauses the game.
			if (actionable) repayButton?.focus({ preventScroll: true });
			else focusDrawer(card);
		});
	}

	function reviewRepayment(): void {
		const amount = parseWholeDollars(repayAmount);
		if (amount === null) {
			repayFailure = describeFinanceFailure('invalidAmount', i18n);
			return;
		}
		const action: LoanAction = { kind: 'repay', loanId: loan.id, amount };
		const quote = quoteLoanAction(game, action);
		repayFailure = quote.ok ? null : describeFinanceFailure(quote.code, i18n);
		if (quote.ok) onReview(action);
	}
</script>

<MoneyCard title={name} quietTitle>
	<div
		id={`finance-loan-${loan.id}`}
		class={['loan', { focused }]}
		role="group"
		aria-label={name}
		{@attach revealWhenFocused}
	>
		<div class="row">
			<span class="principal" title={name}>
				<HudIcon name="bank" />
				<strong>
					<span class="sr-only">{i18n.t('financePanel.ui.remainingPrincipal')}</span>
					{i18n.format.currency(loan.remainingPrincipal)}
				</strong>
			</span>
			<span class="dues">
				{#if arrears > 0}
					<span class="due">
						<HudIcon name="alert" />
						{i18n.t('financePanel.ui.arrears')}
						<strong>{i18n.format.currency(arrears)}</strong>
					</span>
				{/if}
				{#if loan.nextPaymentDay !== null}
					<span
						class="due"
						title={`${i18n.t('financePanel.metrics.nextPayment')} · ${i18n.t(
							'financePanel.ui.day',
							{
								day: i18n.format.integer(loan.nextPaymentDay)
							}
						)}`}
					>
						<HudIcon name="clock" />
						<span class="sr-only">{i18n.t('financePanel.metrics.nextPayment')}</span>
						{i18n.format.daysFromNow(loan.nextPaymentDay - game.day)}
						<strong>{i18n.format.currency(estimateNextLoanPayment(loan))}</strong>
					</span>
				{/if}
			</span>
		</div>
		<div class="row">
			<span class="coins" role="img" aria-label={coinsLabel} title={coinsLabel}>
				{#each { length: coins.total }, index (index)}
					<span class={['coin', { repaid: index < coins.repaid }]}><HudIcon name="coin" /></span>
				{/each}
			</span>
			<button
				bind:this={repayButton}
				type="button"
				class="money-button"
				aria-expanded={expanded}
				aria-controls={review === null ? `loan-controls-${loan.id}` : undefined}
				disabled={review !== null || locked}
				onclick={() => (expanded = !expanded)}
			>
				<HudIcon name="check" />{i18n.t('moneyLedger.loan.repay')}
			</button>
		</div>
		{#if review}
			{@render review()}
		{:else}
			<div class="actions" id={`loan-controls-${loan.id}`} hidden={!expanded}>
				<label for={`repay-amount-${loan.id}`}>{i18n.t('financePanel.ui.repayAmount')}</label>
				<div class="entry">
					<input
						id={`repay-amount-${loan.id}`}
						inputmode="numeric"
						autocomplete="off"
						disabled={busy || !available.repay}
						aria-invalid={repayFailure !== null}
						aria-describedby={repayFailure ? `${titleId}-failure` : undefined}
						bind:value={repayAmount}
						oninput={() => (repayFailure = null)}
					/>
					<button
						type="button"
						class="money-button go"
						disabled={busy || !available.repay}
						aria-label={i18n.t('financePanel.ui.reviewRepayment')}
						onclick={reviewRepayment}
					>
						{i18n.t('financePanel.ui.compactReview')}
					</button>
				</div>
				{#if repayFailure}
					<p id={`${titleId}-failure`} class="failure" role="alert">{repayFailure}</p>
				{/if}
				<button
					type="button"
					class="money-button"
					disabled={busy || !available.payoff}
					onclick={() => onReview({ kind: 'payoff', loanId: loan.id })}
				>
					{i18n.t('moneyLedger.loan.payOff', {
						amount: i18n.format.currency(getPayoffAmount(loan))
					})}
				</button>
				<div class="terms" role="group" aria-labelledby={`${titleId}-refinance`}>
					<span id={`${titleId}-refinance`}>{i18n.t('financePanel.ui.refinance')}</span>
					{#each LOAN_TERMS as termDays (termDays)}
						<button
							type="button"
							class="money-button"
							disabled={busy || !available.refinance || loan.status === 'delinquent'}
							aria-label={`${i18n.t('financePanel.ui.refinance')} ${i18n.labels.loanTerm(termDays)}`}
							onclick={() => onReview({ kind: 'refinance', loanId: loan.id, termDays })}
						>
							{i18n.t('financePanel.ui.daysShort', { days: i18n.format.integer(termDays) })}
						</button>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</MoneyCard>

<style>
	.loan {
		display: grid;
		gap: 0.45rem;
		border-radius: 8px;
	}

	/* Marks the alert's loan for as long as the player is working in it. */
	.loan.focused:focus-within {
		outline: 3px solid var(--action-amber);
		outline-offset: 4px;
	}

	.row,
	.principal,
	.due {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.row {
		justify-content: space-between;
	}

	.principal strong {
		font-family: var(--font-display);
		font-size: 1.45rem;
		font-weight: 400;
		line-height: 1;
	}

	.dues {
		display: grid;
		justify-items: end;
		gap: 0.15rem;
	}

	.due {
		color: var(--action-red-dark);
		font-size: 0.95rem;
		font-variant-numeric: tabular-nums;
	}

	.due :global(:is(img, svg)) {
		width: 1.15rem;
		height: 1.15rem;
	}

	.coins {
		display: flex;
		flex: 1 1 0;
		gap: 2px;
		min-width: 0;
	}

	.coin {
		flex: 0 1 18px;
		min-width: 0;
		filter: grayscale(1);
		opacity: 0.32;
	}

	.coin.repaid {
		filter: none;
		opacity: 1;
	}

	.coin :global(:is(img, svg)) {
		display: block;
		width: 100%;
		height: auto;
	}

	.actions {
		display: grid;
		gap: 0.45rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--frame-cream-3);
	}

	.actions[hidden] {
		display: none;
	}

	label,
	.terms span {
		color: var(--frame-ink-2);
		font-size: 0.85rem;
	}

	.entry {
		display: flex;
		gap: 0.5rem;
	}

	.terms {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.terms span {
		flex: 1;
	}

	.failure {
		margin: 0;
		color: var(--action-red-dark);
		font-size: 0.85rem;
		font-weight: 700;
	}
</style>
