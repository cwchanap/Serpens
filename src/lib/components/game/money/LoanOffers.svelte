<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MINIMUM_WORKING_CAPITAL_LOAN, projectLoanSchedule } from '$lib/game/finance';
	import { quoteLoanAction, type FinanceMetrics, type LoanAction } from '$lib/game/financeMetrics';
	import type { GameState, LoanTermDays } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import HudIcon from '../HudIcon.svelte';
	import { describeFinanceFailure, LOAN_TERMS, parseWholeDollars } from './moneyLedger';
	import MoneyCard from './MoneyCard.svelte';

	interface Props {
		game: GameState;
		i18n: I18nBundle;
		creditAssessments: FinanceMetrics['creditAssessments'];
		busy: boolean;
		/** Whether the game lets the player borrow at all. */
		available: boolean;
		/** Shown in place of the amount form while the borrowing is being reviewed. */
		review: Snippet | null;
		onReview: (action: LoanAction) => void;
	}

	let { game, i18n, creditAssessments, busy, available, review, onReview }: Props = $props();

	const formId = $props.id();
	let selectedTerm = $state<LoanTermDays | null>(null);
	let amountText = $state('');
	let failure = $state<string | null>(null);

	const amount = $derived(parseWholeDollars(amountText));
	/** The bank gives no loan below its minimum, however much credit is left. */
	function isOpen(termDays: LoanTermDays): boolean {
		return creditAssessments[termDays].availableCredit >= MINIMUM_WORKING_CAPITAL_LOAN;
	}

	// Explain the credit limits once a term is picked, or when nothing is on offer.
	const limitedTerms = $derived.by((): readonly LoanTermDays[] => {
		if (selectedTerm !== null) return [selectedTerm];
		return LOAN_TERMS.some(isOpen) ? [] : LOAN_TERMS;
	});
	const limits = $derived(
		[...new Set(limitedTerms.flatMap((term) => creditAssessments[term].reasons))].map((reason) =>
			i18n.t(`financePanel.credit.reasons.${reason}`)
		)
	);

	function select(termDays: LoanTermDays): void {
		selectedTerm = termDays;
		amountText = String(creditAssessments[termDays].availableCredit);
		failure = null;
	}

	function reviewBorrowing(termDays: LoanTermDays): void {
		if (amount === null) {
			failure = describeFinanceFailure('invalidAmount', i18n);
			return;
		}
		const action: LoanAction = { kind: 'borrow', amount, termDays };
		const quote = quoteLoanAction(game, action);
		failure = quote.ok ? null : describeFinanceFailure(quote.code, i18n);
		if (quote.ok) onReview(action);
	}
</script>

<MoneyCard title={i18n.t('moneyLedger.offers.title')} quietTitle>
	<div class="offers">
		{#each LOAN_TERMS as termDays (termDays)}
			{@const { availableCredit, annualInterestRateBps } = creditAssessments[termDays]}
			<button
				type="button"
				aria-pressed={selectedTerm === termDays}
				aria-label={i18n.t('moneyLedger.offers.offer', {
					amount: i18n.format.currency(availableCredit),
					term: i18n.labels.loanTerm(termDays),
					apr: i18n.format.apr(annualInterestRateBps)
				})}
				disabled={busy || !available || review !== null || !isOpen(termDays)}
				onclick={() => select(termDays)}
			>
				<HudIcon name="bank" />
				<strong>{i18n.format.currency(availableCredit)}</strong>
				<span>
					{i18n.t('financePanel.ui.daysShort', { days: i18n.format.integer(termDays) })}
					<b>{i18n.format.apr(annualInterestRateBps)}</b>
				</span>
			</button>
		{/each}
	</div>
	{#if review}
		{@render review()}
	{:else if selectedTerm !== null}
		{@const termDays = selectedTerm}
		<div class="form">
			<label for={`${formId}-amount`}>
				{i18n.t('financePanel.ui.borrowAmount')} · {i18n.labels.loanTerm(termDays)}
			</label>
			<div class="entry">
				<input
					id={`${formId}-amount`}
					inputmode="numeric"
					autocomplete="off"
					disabled={busy || !available}
					aria-invalid={failure !== null}
					aria-describedby={failure ? `${formId}-failure` : undefined}
					bind:value={amountText}
					oninput={() => (failure = null)}
				/>
				<button
					type="button"
					class="money-button go"
					disabled={busy || !available}
					aria-label={i18n.t('financePanel.ui.reviewBorrowing')}
					onclick={() => reviewBorrowing(termDays)}
				>
					{i18n.t('financePanel.ui.compactReview')}
				</button>
			</div>
			{#if failure}
				<p id={`${formId}-failure`} class="failure" role="alert">{failure}</p>
			{:else if amount !== null}
				{@const schedule = projectLoanSchedule({
					principal: amount,
					annualInterestRateBps: creditAssessments[termDays].annualInterestRateBps,
					termDays
				})}
				<p>
					{i18n.t('financePanel.ui.firstPayment')}
					{i18n.format.currency(schedule.firstPayment)} · {i18n.t('financePanel.ui.regularPayment')}
					{i18n.format.currency(schedule.regularPayment)} · {i18n.t('financePanel.ui.peakPayment')}
					{i18n.format.currency(schedule.peakPayment)}
				</p>
			{/if}
		</div>
	{/if}
	{#if !available && !busy}
		<p>{i18n.t('financePanel.decisionAvailability.unavailable')}</p>
	{:else if limits.length > 0}
		<p>{limits.join(' · ')}</p>
	{/if}
</MoneyCard>

<style>
	.offers {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.offers button {
		display: grid;
		justify-items: center;
		gap: 0.1rem;
		min-width: 0;
		padding: 0.4rem 0.25rem;
		border: 0;
		border-radius: 10px;
		background: var(--frame-cream-2);
		box-shadow:
			inset 0 0 0 1px var(--frame-cream-3),
			0 3px 0 var(--frame-cream-3);
		color: var(--frame-ink);
	}

	.offers button:hover:not(:disabled),
	.offers button[aria-pressed='true'] {
		background: #fff;
		box-shadow:
			inset 0 0 0 2px var(--action-green),
			0 3px 0 var(--frame-cream-3);
	}

	.offers button:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.offers strong {
		font-family: var(--font-display);
		font-size: 1.2rem;
		font-weight: 400;
		line-height: 1.1;
	}

	.offers span {
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
	}

	.form {
		display: grid;
		gap: 0.4rem;
	}

	label,
	p {
		margin: 0;
		color: var(--frame-ink-2);
		font-size: 0.85rem;
	}

	.entry {
		display: flex;
		gap: 0.5rem;
	}

	.failure {
		color: var(--action-red-dark);
		font-weight: 700;
	}
</style>
