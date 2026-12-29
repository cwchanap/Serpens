import type { FinanceFailureCode } from '$lib/game/finance';
import type { GameRouteCommitResult } from '$lib/game/commandResult';
import type { LoanAction } from '$lib/game/financeMetrics';
import type { LoanTermDays, Store } from '$lib/game/types';
import type { I18nBundle } from '$lib/i18n';
import { storeDisplayName } from '$lib/i18n/gameCopy';

export const CASH_FLOW_WINDOWS = [7, 14, 30] as const;
export type CashFlowWindow = (typeof CASH_FLOW_WINDOWS)[number];

/** Which loan actions the game accepts right now, leaving aside a command that is running. */
export type LoanActionAvailability = Record<LoanAction['kind'], boolean>;

export const LOAN_TERMS: readonly LoanTermDays[] = [28, 56, 84];

/** Whole positive dollars typed by the player, or null when the text is anything else. */
export function parseWholeDollars(value: string): number | null {
	if (!/^\d+$/.test(value.trim())) return null;
	const amount = Number(value);
	return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function describeFinanceFailure(code: FinanceFailureCode, i18n: I18nBundle): string {
	return i18n.t(`financePanel.failures.${code}`);
}

/** Why a loan command did not go through, for every outcome other than a commit. */
export function describeLoanCommandFailure(
	result: GameRouteCommitResult,
	i18n: I18nBundle
): string {
	switch (result.status) {
		case 'domain-rejected':
			return describeFinanceFailure(result.code, i18n);
		case 'busy':
			return i18n.t('financePanel.ui.busy');
		case 'unavailable':
			return i18n.t('financePanel.decisionAvailability.unavailable');
		case 'confirmation-required':
			return i18n.t('financePanel.ui.confirmationRequired');
		case 'unchanged':
		case 'sandbox-committed':
			return i18n.t('financePanel.ui.unchanged');
		default:
			return i18n.t('financePanel.ui.failed');
	}
}

export function loanActionLabel(kind: LoanAction['kind'], i18n: I18nBundle): string {
	switch (kind) {
		case 'borrow':
			return i18n.t('financePanel.ui.actionBorrowing');
		case 'repay':
			return i18n.t('financePanel.ui.actionRepayment');
		case 'payoff':
			return i18n.t('financePanel.ui.actionPayoff');
		case 'refinance':
			return i18n.t('financePanel.ui.actionRefinancing');
	}
}

export function loanActionConfirmed(kind: LoanAction['kind'], i18n: I18nBundle): string {
	switch (kind) {
		case 'borrow':
			return i18n.t('financePanel.ui.borrowingConfirmed');
		case 'repay':
			return i18n.t('financePanel.ui.repaymentConfirmed');
		case 'payoff':
			return i18n.t('financePanel.ui.payoffConfirmed');
		case 'refinance':
			return i18n.t('financePanel.ui.refinancingConfirmed');
	}
}

/** A store's display name; the raw id stands in for a store that has since closed. */
export function storeNameById(stores: Store[], storeId: string, i18n: I18nBundle): string {
	const index = stores.findIndex((store) => store.id === storeId);
	return index === -1 ? storeId : storeDisplayName(stores[index], index + 1, i18n);
}
