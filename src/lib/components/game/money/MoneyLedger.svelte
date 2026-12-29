<script lang="ts">
	import { isOutstandingLoan } from '$lib/game/finance';
	import type { GameRouteCommitResult } from '$lib/game/commandResult';
	import type { FinanceMetrics, LoanAction } from '$lib/game/financeMetrics';
	import { buildCashFlowDays } from '$lib/game/reportDetails';
	import type { GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { focusDrawer, keepDrawerFocus } from '../drawerFocus.svelte';
	import CashFlowCard from './CashFlowCard.svelte';
	import CompanyHealthCard from './CompanyHealthCard.svelte';
	import LoanCard from './LoanCard.svelte';
	import LoanOffers from './LoanOffers.svelte';
	import LoanReview from './LoanReview.svelte';
	import {
		loanActionConfirmed,
		type CashFlowWindow,
		type LoanActionAvailability
	} from './moneyLedger';

	interface Props {
		game: GameState;
		i18n: I18nBundle;
		metrics: FinanceMetrics;
		windowDays: CashFlowWindow;
		focusedLoanId?: string | null;
		mutationPending?: boolean;
		available: LoanActionAvailability;
		onSelectWindow: (days: CashFlowWindow) => void;
		onLoanAction: (action: LoanAction) => Promise<GameRouteCommitResult>;
	}

	let {
		game,
		i18n,
		metrics,
		windowDays,
		focusedLoanId = null,
		mutationPending = false,
		available,
		onSelectWindow,
		onLoanAction
	}: Props = $props();

	let ledger = $state<HTMLElement>();
	/** The one loan action under review; its card shows the review in place of its form. */
	let reviewed = $state.raw<LoanAction | null>(null);
	let status = $state('');
	/** Bumped by a confirmed action so the forms start empty again. */
	let completedActions = $state(0);

	const cashFlowDays = $derived(buildCashFlowDays(game.reports, windowDays));
	const loans = $derived(game.finance.loans.filter(isOutstandingLoan));

	// The clock can close a loan, and a running command disables buttons, while one has focus.
	keepDrawerFocus(
		() => ledger,
		() => [loans, mutationPending, available]
	);

	function startReview(action: LoanAction): void {
		status = '';
		reviewed = action;
	}

	function endReview(): void {
		reviewed = null;
		focusDrawer(ledger);
	}

	function finishReview(action: LoanAction): void {
		endReview();
		completedActions += 1;
		status = loanActionConfirmed(action.kind, i18n);
	}
</script>

{#snippet review()}
	{#if reviewed}
		<LoanReview
			{game}
			{i18n}
			action={reviewed}
			busy={mutationPending || !available[reviewed.kind]}
			onConfirm={onLoanAction}
			onDone={finishReview}
			onCancel={endReview}
		/>
	{/if}
{/snippet}

<div
	class="ledger"
	data-testid="money-ledger"
	data-focused-finance-loan={focusedLoanId ?? undefined}
	bind:this={ledger}
>
	<p class="status" role="status">{status}</p>
	<CashFlowCard {i18n} days={cashFlowDays} {windowDays} {onSelectWindow} />
	{#key completedActions}
		{#each loans as loan (loan.id)}
			<LoanCard
				{game}
				{i18n}
				{loan}
				focused={loan.id === focusedLoanId}
				busy={mutationPending}
				{available}
				review={reviewed && reviewed.kind !== 'borrow' && reviewed.loanId === loan.id
					? review
					: null}
				onReview={startReview}
			/>
		{/each}
		<LoanOffers
			{game}
			{i18n}
			creditAssessments={metrics.creditAssessments}
			busy={mutationPending}
			available={available.borrow}
			review={reviewed?.kind === 'borrow' ? review : null}
			onReview={startReview}
		/>
	{/key}
	<CompanyHealthCard {i18n} scorecard={game.scorecard} {metrics} />
</div>

<style>
	.ledger {
		display: grid;
		gap: 0.6rem;
	}

	.status {
		margin: 0;
		color: var(--frame-cream);
		font-weight: 700;
	}

	.status:empty {
		position: absolute;
	}

	.ledger :global(.money-button) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		min-height: 2.1rem;
		padding: 0 0.75rem;
		border: 0;
		border-radius: 10px;
		background: linear-gradient(var(--frame-cream), #ecd5a2);
		box-shadow:
			inset 0 0 0 1px var(--frame-cream-3),
			0 3px 0 #b08a4c;
		color: var(--frame-ink);
		font-size: 0.9rem;
		font-weight: 700;
	}

	.ledger :global(.money-button.go) {
		background: linear-gradient(#64b36c, #3f8a4a);
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.35),
			0 3px 0 var(--action-green-dark);
		color: #fff;
	}

	.ledger :global(.money-button:hover:not(:disabled)) {
		filter: brightness(1.06);
	}

	.ledger :global(.money-button:disabled) {
		cursor: not-allowed;
		opacity: 0.55;
	}

	.ledger :global(.money-button :is(img, svg)) {
		width: 1.1rem;
		height: 1.1rem;
	}

	.ledger :global(input) {
		flex: 1;
		min-width: 0;
		min-height: 2.1rem;
		padding: 0 0.6rem;
		border: 2px solid var(--frame-cream-3);
		border-radius: 8px;
		background: #fff;
		color: var(--frame-ink);
		font-size: 1rem;
		font-variant-numeric: tabular-nums;
	}

	.ledger :global(input[aria-invalid='true']) {
		border-color: var(--action-red);
	}
</style>
