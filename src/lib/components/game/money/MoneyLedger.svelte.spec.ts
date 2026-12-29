import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { GameRouteCommitResult } from '$lib/game/commandResult';
import { assessCredit, borrow } from '$lib/game/finance';
import { getFinanceMetrics, type FinanceMetrics, type LoanAction } from '$lib/game/financeMetrics';
import { simulateDay } from '$lib/game/simulateDay';
import { createNewGame } from '$lib/game/state';
import type { GameState, LoanInstrument } from '$lib/game/types';
import { createI18n, type I18nBundle } from '$lib/i18n';
import type { LoanActionAvailability } from './moneyLedger';
import MoneyLedger from './MoneyLedger.svelte';

const ALL_ACTIONS: LoanActionAvailability = {
	borrow: true,
	repay: true,
	payoff: true,
	refinance: true
};
const NO_ACTIONS: LoanActionAvailability = {
	borrow: false,
	repay: false,
	payoff: false,
	refinance: false
};

const COMMITTED: GameRouteCommitResult = { status: 'sandbox-committed', changed: true };

function creditworthyGame(): GameState {
	return { ...createNewGame('grocery', 44), cash: 50_000 };
}

/** One open working-capital loan of $2,000 over 56 days. */
function gameWithLoan(changes: Partial<LoanInstrument> = {}): GameState {
	const result = borrow(creditworthyGame(), {
		purpose: 'workingCapital',
		amount: 2_000,
		termDays: 56
	});
	if (!result.ok) throw new Error('expected fixture loan');
	const loan = { ...result.game.finance.loans.at(-1)!, ...changes };
	return { ...result.game, finance: { ...result.game.finance, loans: [loan] } };
}

function renderLedger(
	overrides: Partial<{
		game: GameState;
		i18n: I18nBundle;
		metrics: FinanceMetrics;
		mutationPending: boolean;
		available: LoanActionAvailability;
		focusedLoanId: string | null;
		onSelectWindow: (days: number) => void;
		onLoanAction: (action: LoanAction) => Promise<GameRouteCommitResult>;
	}> = {}
) {
	const game = overrides.game ?? gameWithLoan();
	const props = {
		game,
		metrics: getFinanceMetrics(game),
		i18n: createI18n('en'),
		windowDays: 14 as const,
		available: ALL_ACTIONS,
		onSelectWindow: vi.fn(),
		onLoanAction: vi.fn().mockResolvedValue(COMMITTED),
		...overrides
	};
	const view = render(MoneyLedger, props);
	return {
		...props,
		loanId: game.finance.loans[0]?.id,
		update: (next: GameState) =>
			view.rerender({ ...props, game: next, metrics: getFinanceMetrics(next) })
	};
}

const offer = (days: number) => page.getByRole('button', { name: `for ${days} days at` });
const amountInput = () => page.getByRole('textbox', { name: 'Borrow amount' });
const button = (name: string | RegExp) => page.getByRole('button', { name });
const review = (action: string) => page.getByRole('group', { name: `Review ${action}` });

async function reviewBorrowing(amount: string): Promise<void> {
	await offer(56).click();
	await amountInput().fill(amount);
	await button('Review borrowing').click();
}

describe('MoneyLedger cash card', () => {
	it('draws one pair of bars per completed day and shows the latest day in figures', async () => {
		expect.assertions(6);
		const game = simulateDay(simulateDay(creditworthyGame()));
		const latest = game.reports.at(-1)!;
		const { i18n } = renderLedger({ game });

		const bars = page.getByTestId('cash-flow-bars');
		expect(bars.getByRole('listitem').elements()).toHaveLength(2);
		await expect
			.element(bars.getByRole('listitem').nth(1))
			.toHaveTextContent(`Day ${latest.day}: ${i18n.format.currency(latest.revenue)} in`);
		await expect
			.element(page.getByTestId('cash-flow-income'))
			.toHaveTextContent(i18n.format.currency(latest.revenue));
		await expect
			.element(page.getByTestId('cash-flow-spending'))
			.toHaveTextContent(i18n.format.currency(latest.revenue - latest.operatingIncome));
		await expect
			.element(page.getByTestId('cash-flow-result'))
			.toHaveTextContent(i18n.format.signedCurrency(latest.operatingIncome));
		await expect.element(page.getByText('No completed-day results yet')).not.toBeInTheDocument();
	});

	it('offers 7, 14 and 30 day windows', async () => {
		expect.assertions(3);
		const props = renderLedger();
		await expect.element(button('14 days')).toHaveAttribute('aria-pressed', 'true');
		await expect.element(button('7 days')).toHaveAttribute('aria-pressed', 'false');
		await button('30 days').click();
		expect(props.onSelectWindow).toHaveBeenCalledWith(30);
	});

	it('says so when no day has been completed', async () => {
		expect.assertions(1);
		renderLedger();
		await expect.element(page.getByText('No completed-day results yet')).toBeVisible();
	});
});

describe('MoneyLedger company health', () => {
	it('shows the four scores as meters beside runway and coverage', async () => {
		expect.assertions(6);
		const scorecard = {
			profit: 75,
			customerSatisfaction: 60,
			staffMorale: 90,
			marketPosition: 35
		};
		renderLedger({ game: { ...gameWithLoan(), scorecard } });
		for (const [name, value] of [
			['Profit score', 75],
			['Customer Satisfaction', 60],
			['Staff Morale', 90],
			['Market Position', 35]
		] as const) {
			await expect
				.element(page.getByRole('meter', { name }))
				.toHaveAttribute('aria-valuenow', String(value));
		}
		const health = page.getByRole('region', { name: 'Company health' });
		await expect.element(health.getByText('Cash runway')).toBeVisible();
		await expect.element(health.getByText('Debt-service coverage')).toBeVisible();
	});
});

describe('MoneyLedger borrowing', () => {
	it('fills in the offered amount, which the player can change before the review', async () => {
		expect.assertions(7);
		const game = gameWithLoan();
		const credit = assessCredit(game, 56);
		const props = renderLedger({ game });
		const { format } = props.i18n;
		await expect.element(offer(56)).toHaveTextContent(format.currency(credit.availableCredit));
		await expect.element(offer(56)).toHaveTextContent(format.apr(credit.annualInterestRateBps));

		await offer(56).click();
		await expect.element(amountInput()).toHaveValue(String(credit.availableCredit));
		await amountInput().fill('1200');
		await button('Review borrowing').click();

		await expect
			.element(review('borrowing'))
			.toHaveTextContent(
				new RegExp(
					`Amount\\s*\\$1,200\\s*Term\\s*56 days\\s*APR\\s*${format.apr(credit.annualInterestRateBps)}`
				)
			);
		expect(props.onLoanAction).not.toHaveBeenCalled();
		await button('Confirm borrowing').click();
		expect(props.onLoanAction).toHaveBeenCalledWith({ kind: 'borrow', amount: 1200, termDays: 56 });
		await expect.element(page.getByRole('status')).toHaveTextContent('Borrowing confirmed.');
	});

	it.each([
		{ amount: '12.50', expected: 'Enter a whole-dollar amount' },
		{ amount: '500', expected: 'Amount is below the minimum borrowing' },
		{ amount: '999999', expected: 'Insufficient credit' }
	])('explains why $amount cannot be borrowed', async ({ amount, expected }) => {
		expect.assertions(3);
		renderLedger();
		await reviewBorrowing(amount);
		await expect.element(page.getByRole('alert')).toHaveTextContent(expected);
		await expect.element(amountInput()).toHaveAttribute('aria-invalid', 'true');
		await expect.element(review('borrowing')).not.toBeInTheDocument();
	});

	it('returns to the typed amount when the review is cancelled', async () => {
		expect.assertions(2);
		const props = renderLedger();
		await reviewBorrowing('1200');
		await button('Cancel review').click();
		await expect.element(amountInput()).toHaveValue('1200');
		expect(props.onLoanAction).not.toHaveBeenCalled();
	});

	it.each([
		[{ status: 'confirmation-required' }, 'Confirmation is required'],
		[{ status: 'unchanged' }, 'No finance changes were made.'],
		[{ status: 'failed' }, 'Finance action could not be completed.'],
		[{ status: 'busy' }, 'A finance action is already in progress.'],
		[{ status: 'unavailable' }, 'Financing unavailable'],
		[{ status: 'domain-rejected', code: 'insufficientCredit', context: {} }, 'Insufficient credit']
	] as [GameRouteCommitResult, string][])(
		'keeps the review open after %o',
		async (result, expected) => {
			expect.assertions(3);
			const onLoanAction = vi.fn().mockResolvedValue(result);
			renderLedger({ onLoanAction });
			await reviewBorrowing('1200');
			await button('Confirm borrowing').click();
			expect(onLoanAction).toHaveBeenCalledOnce();
			await expect.element(page.getByRole('alert')).toHaveTextContent(expected);
			await expect.element(review('borrowing')).toBeVisible();
		}
	);

	it('offers no loan below the smallest one the bank gives', async () => {
		expect.assertions(4);
		const game = gameWithLoan();
		const metrics = getFinanceMetrics(game);
		const { 28: short, 56: middle, 84: long } = metrics.creditAssessments;
		renderLedger({
			game,
			metrics: {
				...metrics,
				creditAssessments: {
					28: { ...short, availableCredit: 999 },
					56: { ...middle, availableCredit: 999 },
					84: { ...long, availableCredit: 999, reasons: ['principalCapacityLimited'] }
				}
			}
		});
		for (const days of [28, 56, 84]) await expect.element(offer(days)).toBeDisabled();
		await expect
			.element(
				page.getByText(createI18n('en').t('financePanel.credit.reasons.principalCapacityLimited'))
			)
			.toBeVisible();
	});

	it('blocks the confirmation once the reviewed terms stop being possible', async () => {
		expect.assertions(3);
		const game = gameWithLoan();
		const { update } = renderLedger({ game });
		await reviewBorrowing('1200');
		await expect.element(button('Confirm borrowing')).toBeEnabled();
		await update(gameWithLoan({ status: 'delinquent', overdueInterest: 5, arrearsSinceDay: 1 }));
		await expect.element(button('Confirm borrowing')).toBeDisabled();
		await expect.element(page.getByRole('alert')).toHaveTextContent('Insufficient credit');
	});
});

describe('MoneyLedger loans', () => {
	it('draws a loan as coins with its next payment', async () => {
		expect.assertions(4);
		renderLedger({ game: gameWithLoan({ remainingPrincipal: 1_250 }) });
		const loan = page.getByRole('group', { name: 'Working capital · Active' });
		await expect.element(loan.getByRole('img', { name: '3 of 8 coins repaid' })).toBeVisible();
		await expect.element(loan).toHaveTextContent('Remaining principal $1,250');
		await expect.element(loan.getByText('in 7 days')).toBeVisible();
		await expect.element(loan.getByText('$253', { exact: true })).toBeVisible();
	});

	it('says today for a payment due on the current day', async () => {
		expect.assertions(1);
		const game = gameWithLoan();
		renderLedger({ game: { ...game, day: game.finance.loans[0]!.nextPaymentDay! } });
		await expect
			.element(page.getByRole('group', { name: 'Working capital · Active' }).getByText('today'))
			.toBeVisible();
	});

	it('repays part of a loan after a review and clears the input', async () => {
		expect.assertions(4);
		const { loanId, onLoanAction } = renderLedger();
		await button('Repay').click();
		await page.getByLabelText('Repay amount').fill('100');
		await button('Review repayment').click();
		await expect
			.element(review('repayment'))
			.toHaveTextContent(/Amount\s*\$100\s*Term\s*56 days\s*APR.*Remaining principal\s*\$1,900/);
		await button('Confirm repayment').click();
		expect(onLoanAction).toHaveBeenCalledWith({ kind: 'repay', loanId, amount: 100 });
		await expect.element(page.getByRole('status')).toHaveTextContent('Repayment confirmed.');
		await button('Repay').click();
		await expect.element(page.getByLabelText('Repay amount')).toHaveValue('');
	});

	it('leaves the repay form shut while its action is under review', async () => {
		expect.assertions(2);
		renderLedger();
		await button('Repay').click();
		await button('Pay off $2,000').click();
		await expect.element(button('Repay')).toBeDisabled();
		await button('Cancel review').click();
		await expect.element(button(/^Repay$/)).toBeEnabled();
	});

	it('rejects a repayment above what is owed', async () => {
		expect.assertions(2);
		const { onLoanAction } = renderLedger();
		await button('Repay').click();
		await page.getByLabelText('Repay amount').fill('999999');
		await button('Review repayment').click();
		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('Amount exceeds the payoff quote');
		expect(onLoanAction).not.toHaveBeenCalled();
	});

	it('pays a loan off after a review', async () => {
		expect.assertions(2);
		const { loanId, onLoanAction } = renderLedger();
		await button('Repay').click();
		await button('Pay off $2,000').click();
		await expect
			.element(review('payoff'))
			.toHaveTextContent(/Amount\s*\$2,000.*Remaining principal\s*\$0/);
		await button('Confirm payoff').click();
		expect(onLoanAction).toHaveBeenCalledWith({ kind: 'payoff', loanId });
	});

	it('refinances a loan at the terms shown in the review', async () => {
		expect.assertions(2);
		const game = gameWithLoan();
		const { loanId, i18n, onLoanAction } = renderLedger({ game });
		const { annualInterestRateBps } = assessCredit(game, 84, { excludeLoanId: loanId });
		await button('Repay').click();
		await button('Refinance 84 days').click();
		await expect
			.element(review('refinancing'))
			.toHaveTextContent(
				new RegExp(
					`\\$2,000\\s*Term\\s*84 days\\s*APR\\s*${i18n.format.apr(annualInterestRateBps)}`
				)
			);
		await button('Confirm refinancing').click();
		expect(onLoanAction).toHaveBeenCalledWith({ kind: 'refinance', loanId, termDays: 84 });
	});

	it('shows overdue money, and no refinancing, on a delinquent loan', async () => {
		expect.assertions(3);
		renderLedger({
			game: gameWithLoan({
				status: 'delinquent',
				remainingPrincipal: 0,
				nextPaymentDay: null,
				accruedInterestMicros: 1,
				arrearsSinceDay: 1
			})
		});
		const loan = page.getByRole('group', { name: 'Working capital · Delinquent' });
		await expect.element(loan.getByText('Arrears')).toBeVisible();
		await expect.element(loan.getByText('$1', { exact: true })).toBeVisible();
		await button('Repay').click();
		await expect.element(button('Refinance 28 days')).toBeDisabled();
	});

	it('shows the next payment beside the arrears of a loan that is still running', async () => {
		expect.assertions(3);
		const game = gameWithLoan({
			status: 'delinquent',
			overduePrincipal: 250,
			overdueInterest: 5,
			installmentsProcessed: 1,
			lastInterestAccrualDay: 12,
			nextPaymentDay: 15,
			arrearsSinceDay: 8
		});
		renderLedger({ game: { ...game, day: 12 } });
		const loan = page.getByRole('group', { name: 'Working capital · Delinquent' });
		await expect.element(loan.getByText('Arrears')).toHaveTextContent('Arrears $255');
		await expect.element(loan.getByText('in 3 days')).toBeVisible();
		await expect.element(loan.getByText('in 3 days')).toHaveTextContent('$252');
	});

	it('promises the same first payment in the review and on the new loan', async () => {
		expect.assertions(2);
		const game = { ...creditworthyGame(), finance: { ...creditworthyGame().finance, loans: [] } };
		const { update } = renderLedger({ game });
		await offer(56).click();
		await reviewBorrowing('2000');
		await expect.element(review('borrowing')).toHaveTextContent(/First payment\s*\$255/);
		await update(gameWithLoan());
		await expect.element(page.getByText('in 7 days')).toHaveTextContent('$255');
	});

	it('leaves closed loans to the details page', async () => {
		expect.assertions(1);
		renderLedger({ game: gameWithLoan({ status: 'paid', remainingPrincipal: 0 }) });
		await expect.element(button('Repay')).not.toBeInTheDocument();
	});

	it('opens and focuses the loan an alert points at', async () => {
		expect.assertions(3);
		const game = gameWithLoan();
		renderLedger({ game, focusedLoanId: game.finance.loans[0]!.id });
		const repay = page.getByRole('button', { name: 'Repay', exact: true });
		// A real button, because Space on anything else pauses the game.
		await expect.element(repay).toHaveFocus();
		await expect.element(repay).toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByLabelText('Repay amount')).toBeVisible();
	});

	it('only says that Repay controls the loan actions while they are there', async () => {
		expect.assertions(3);
		renderLedger({ game: gameWithLoan() });
		const repay = page.getByRole('button', { name: 'Repay', exact: true });
		await repay.click();
		const controls = repay.element().getAttribute('aria-controls');
		expect(document.getElementById(controls!)).not.toBeNull();
		await page.getByRole('button', { name: /^Pay off/ }).click();
		await expect.element(button('Confirm payoff')).toBeVisible();
		await expect.element(repay).not.toHaveAttribute('aria-controls');
	});

	it('offers no loan action that the game does not allow', async () => {
		expect.assertions(4);
		renderLedger({ available: NO_ACTIONS });
		await expect.element(offer(28)).toBeDisabled();
		await expect.element(offer(84)).toBeDisabled();
		await expect.element(page.getByText('Financing unavailable')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Repay', exact: true })).toBeDisabled();
	});

	it('keeps focus on a real button when the loan of an alert has no action to offer', async () => {
		expect.assertions(1);
		const game = gameWithLoan();
		const shell = document.createElement('div');
		shell.dataset.shell = 'drawer';
		shell.innerHTML = '<button class="game-shell-tab" aria-pressed="true">Ledger</button>';
		document.body.append(shell);
		render(
			MoneyLedger,
			{
				game,
				metrics: getFinanceMetrics(game),
				i18n: createI18n('en'),
				windowDays: 14,
				available: NO_ACTIONS,
				focusedLoanId: game.finance.loans[0]!.id,
				onSelectWindow: vi.fn(),
				onLoanAction: vi.fn()
			},
			{ baseElement: shell }
		);
		await expect.element(button('Ledger')).toHaveFocus();
		shell.remove();
	});

	it('disables only the loan actions that are not allowed', async () => {
		expect.assertions(4);
		renderLedger({ available: { ...ALL_ACTIONS, payoff: false, refinance: false } });
		await expect.element(offer(28)).toBeEnabled();
		await button('Repay').click();
		await expect.element(button('Review repayment')).toBeEnabled();
		await expect.element(button('Pay off $2,000')).toBeDisabled();
		await expect.element(button('Refinance 28 days')).toBeDisabled();
	});

	it('disables every loan command while another one runs', async () => {
		expect.assertions(4);
		renderLedger({ mutationPending: true });
		await expect.element(offer(28)).toBeDisabled();
		await button('Repay').click();
		await expect.element(button('Review repayment')).toBeDisabled();
		await expect.element(button('Pay off $2,000')).toBeDisabled();
		await expect.element(button('Refinance 28 days')).toBeDisabled();
	});

	it.each(['zh-Hant', 'ja'] as const)('fits a 320px phone in %s', async (locale) => {
		expect.assertions(2);
		const original = { width: window.innerWidth, height: window.innerHeight };
		try {
			await page.viewport(320, 800);
			renderLedger({ i18n: createI18n(locale) });
			const ledger = page.getByTestId('money-ledger').element();
			expect(ledger.clientWidth).toBeGreaterThan(0);
			expect(ledger.scrollWidth).toBeLessThanOrEqual(ledger.clientWidth);
		} finally {
			await page.viewport(original.width, original.height);
		}
	});
});
