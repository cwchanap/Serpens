<script lang="ts">
	import { tick } from 'svelte';
	import { isGameRouteCommitted, type GameRouteCommitResult } from '$lib/game/commandResult';
	import { quoteLoanAction, type LoanAction } from '$lib/game/financeMetrics';
	import type { GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import {
		describeFinanceFailure,
		describeLoanCommandFailure,
		loanActionLabel
	} from './moneyLedger';

	interface Props {
		game: GameState;
		i18n: I18nBundle;
		action: LoanAction;
		/** Another command is already running. */
		busy: boolean;
		onConfirm: (action: LoanAction) => Promise<GameRouteCommitResult>;
		onDone: (action: LoanAction) => void;
		onCancel: () => void;
	}

	let { game, i18n, action, busy, onConfirm, onDone, onCancel }: Props = $props();

	const titleId = $props.id();
	let cancelButton = $state<HTMLButtonElement>();
	let submitting = $state(false);
	let commandFailure = $state<string | null>(null);

	// Time keeps running behind the review, so its terms follow the live game.
	const quote = $derived(quoteLoanAction(game, action));
	const label = $derived(loanActionLabel(action.kind, i18n));
	const failure = $derived(
		commandFailure ?? (quote.ok ? null : describeFinanceFailure(quote.code, i18n))
	);

	// The review replaces the pressed button. Focus goes to a real button, because
	// Space anywhere else pauses the game, and to the one that is safe to press.
	function reveal(review: HTMLElement): void {
		review.scrollIntoView({ block: 'nearest' });
		cancelButton?.focus({ preventScroll: true });
	}

	async function confirm(): Promise<void> {
		if (busy || submitting) return;
		submitting = true;
		commandFailure = null;
		try {
			const result = await onConfirm(action);
			if (isGameRouteCommitted(result)) onDone(action);
			else commandFailure = describeLoanCommandFailure(result, i18n);
		} finally {
			submitting = false;
		}
		if (commandFailure === null) return;
		await tick();
		cancelButton?.focus();
	}
</script>

<div
	class="review"
	role="group"
	aria-labelledby={titleId}
	aria-describedby={`${titleId}-terms`}
	{@attach reveal}
>
	<h4 id={titleId}>
		{i18n.t('financePanel.ui.reviewAction', { action: label })}
	</h4>
	{#if quote.ok}
		<dl id={`${titleId}-terms`}>
			<div class="amount">
				<dt>{i18n.t('moneyLedger.loan.amount')}</dt>
				<dd>{i18n.format.currency(quote.amount)}</dd>
			</div>
			<div>
				<dt>{i18n.t('financePanel.ui.term')}</dt>
				<dd>{i18n.labels.loanTerm(quote.termDays)}</dd>
			</div>
			<div>
				<dt>{i18n.t('financePanel.ui.apr')}</dt>
				<dd>{i18n.format.apr(quote.annualInterestRateBps)}</dd>
			</div>
			{#if quote.schedule}
				<div>
					<dt>{i18n.t('financePanel.ui.firstPayment')}</dt>
					<dd>{i18n.format.currency(quote.schedule.firstPayment)}</dd>
				</div>
				<div>
					<dt>{i18n.t('financePanel.ui.peakPayment')}</dt>
					<dd>{i18n.format.currency(quote.schedule.peakPayment)}</dd>
				</div>
			{:else}
				<div>
					<dt>{i18n.t('financePanel.ui.remainingPrincipal')}</dt>
					<dd>{i18n.format.currency(quote.principalAfter)}</dd>
				</div>
			{/if}
		</dl>
		{#if action.kind === 'refinance'}
			<p>
				{i18n.t('financePanel.ui.refinanceReview', {
					amount: i18n.format.currency(quote.amount),
					term: i18n.labels.loanTerm(quote.termDays)
				})}
			</p>
		{/if}
	{/if}
	{#if failure}<p class="failure" role="alert">{failure}</p>{/if}
	<div class="buttons">
		<button
			type="button"
			class="money-button"
			disabled={submitting}
			onclick={onCancel}
			bind:this={cancelButton}
		>
			{i18n.t('financePanel.ui.cancelReview')}
		</button>
		<button
			type="button"
			class="money-button go"
			disabled={busy || submitting || !quote.ok}
			onclick={confirm}
		>
			{i18n.t('financePanel.ui.confirm', { action: label })}
		</button>
	</div>
</div>

<style>
	.review {
		display: grid;
		gap: 0.5rem;
		padding: 0.6rem;
		border-radius: 10px;
		background: var(--frame-cream-2);
	}

	h4 {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.05rem;
		font-weight: 400;
	}

	dl {
		display: grid;
		gap: 0.2rem;
		margin: 0;
	}

	dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
	}

	dt {
		color: var(--frame-ink-2);
		font-size: 0.85rem;
	}

	dd {
		margin: 0;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.amount dd {
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 400;
	}

	p {
		margin: 0;
		font-size: 0.85rem;
	}

	.failure {
		color: var(--action-red-dark);
		font-weight: 700;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.buttons button {
		flex: 1 1 auto;
	}
</style>
