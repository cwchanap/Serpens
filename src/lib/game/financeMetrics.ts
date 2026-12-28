import {
	assessCredit,
	borrow,
	calculateDailyInterestMicros,
	estimateNextLoanPayment,
	getInstallmentCount,
	getScheduledPrincipalForInstallment,
	getTotalAmountDue,
	hasLoanArrears,
	isOutstandingLoan,
	LOAN_PAYMENT_FREQUENCY_DAYS,
	moveWholeMaturedInterestToArrears,
	payOffLoan,
	projectLoanSchedule,
	refinanceLoan,
	repayLoan
} from './finance';
import type { CreditAssessment, CreditScheduleEstimate, FinanceFailureCode } from './finance';
import type { GameState, LoanInstrument, LoanPaymentSnapshot, LoanTermDays } from './types';

export type CashRunway = { kind: 'days'; days: number } | { kind: 'ninetyPlus' };

export interface ScheduledDebtService {
	day: number;
	principal: number;
	interest: number;
	total: number;
	loanIds: string[];
}

export interface FinanceMetrics {
	outstandingPrincipal: number;
	amountDue: number;
	nextLoanPayment: LoanPaymentSnapshot | null;
	trailingSevenDayOperatingCashFlow: number;
	averageDailyOperatingCashFlow: number;
	scheduledDebtServiceNextSevenDays: number;
	scheduledDebtServiceByDay: ScheduledDebtService[];
	debtServiceCoverage: number | null;
	creditAssessments: Record<LoanTermDays, CreditAssessment>;
	cashRunway: CashRunway;
}

function compareLoans(left: LoanInstrument, right: LoanInstrument): number {
	return (
		left.nextPaymentDay! - right.nextPaymentDay! ||
		left.openedOnDay - right.openedOnDay ||
		(left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
	);
}

function compareArrears(left: LoanInstrument, right: LoanInstrument): number {
	return (
		(left.arrearsSinceDay ?? Number.MAX_SAFE_INTEGER) -
			(right.arrearsSinceDay ?? Number.MAX_SAFE_INTEGER) ||
		left.openedOnDay - right.openedOnDay ||
		(left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
	);
}

function finalizeProjectedLoanStatus(loan: LoanInstrument): void {
	if (
		loan.remainingPrincipal === 0 &&
		loan.overdueInterest === 0 &&
		loan.overduePrincipal === 0 &&
		loan.accruedInterestMicros === 0
	) {
		loan.status = 'paid';
		loan.arrearsSinceDay = null;
		loan.nextPaymentDay = null;
		return;
	}
	if (hasLoanArrears(loan)) {
		loan.status = 'delinquent';
		return;
	}
	if (loan.status === 'delinquent' && loan.nextPaymentDay !== null) {
		loan.status = 'active';
		loan.arrearsSinceDay = null;
	}
}

function accrueProjectedLoanThroughDay(loan: LoanInstrument, day: number): void {
	if (day <= loan.lastInterestAccrualDay) return;
	loan.accruedInterestMicros +=
		calculateDailyInterestMicros(loan.remainingPrincipal, loan.annualInterestRateBps) *
		(day - loan.lastInterestAccrualDay);
	loan.lastInterestAccrualDay = day;
}

function payProjectedArrears(loan: LoanInstrument): { principal: number; interest: number } {
	const interest = loan.overdueInterest;
	const principal = loan.overduePrincipal;
	loan.overdueInterest = 0;
	loan.overduePrincipal = 0;
	loan.remainingPrincipal = Math.max(0, loan.remainingPrincipal - principal);
	return { principal, interest };
}

function projectDueLoanPayment(
	loan: LoanInstrument,
	day: number
): { principal: number; interest: number } {
	const installmentCount = getInstallmentCount(loan.termDays);
	const isFinalInstallment = loan.installmentsProcessed === installmentCount - 1;
	const scheduledPrincipal = getScheduledPrincipalForInstallment(loan, loan.installmentsProcessed);
	const wholeAccruedInterest = Math.floor(loan.accruedInterestMicros / 1_000_000);
	loan.accruedInterestMicros -= wholeAccruedInterest * 1_000_000;
	loan.overdueInterest += wholeAccruedInterest;
	loan.overduePrincipal += scheduledPrincipal;
	loan.installmentsProcessed += 1;
	loan.nextPaymentDay =
		loan.installmentsProcessed === installmentCount ? null : day + LOAN_PAYMENT_FREQUENCY_DAYS;
	const payment = payProjectedArrears(loan);
	if (isFinalInstallment && loan.accruedInterestMicros > 0) {
		loan.arrearsSinceDay ??= day;
	}
	finalizeProjectedLoanStatus(loan);
	return payment;
}

function moveMaturedProjectedInterestToArrears(loan: LoanInstrument): void {
	if (loan.nextPaymentDay !== null || loan.accruedInterestMicros === 0) return;
	const moved = moveWholeMaturedInterestToArrears(loan);
	loan.overdueInterest = moved.overdueInterest;
	loan.accruedInterestMicros = moved.accruedInterestMicros;
	// The projection has no cash context, so fractional matured interest is
	// always rounded up to arrears (conservative). The real ledger applies a
	// cash-availability rule before rounding up fractional interest.
	if (loan.accruedInterestMicros > 0) {
		loan.overdueInterest += Math.ceil(loan.accruedInterestMicros / 1_000_000);
		loan.accruedInterestMicros = 0;
	}
}

export function projectScheduledDebtService(
	game: GameState,
	fromDay: number,
	throughDay: number
): ScheduledDebtService[] {
	if (throughDay < game.day + 1 || throughDay < fromDay) return [];

	const projectedLoans = game.finance.loans.filter(isOutstandingLoan).map((loan) => ({ ...loan }));
	const services = new Map<number, ScheduledDebtService>();
	const recordPayment = (
		day: number,
		loanId: string,
		payment: { principal: number; interest: number }
	): void => {
		if (day < fromDay || payment.principal + payment.interest === 0) return;
		const scheduled = services.get(day) ?? {
			day,
			principal: 0,
			interest: 0,
			total: 0,
			loanIds: []
		};
		scheduled.principal += payment.principal;
		scheduled.interest += payment.interest;
		scheduled.total += payment.principal + payment.interest;
		if (!scheduled.loanIds.includes(loanId)) scheduled.loanIds.push(loanId);
		services.set(day, scheduled);
	};

	for (let day = game.day + 1; day <= throughDay; day += 1) {
		for (const loan of projectedLoans) {
			if (isOutstandingLoan(loan)) accrueProjectedLoanThroughDay(loan, day);
		}
		const dueLoans = projectedLoans
			.filter((loan) => isOutstandingLoan(loan) && loan.nextPaymentDay === day)
			.sort(compareLoans);
		for (const loan of dueLoans) {
			recordPayment(day, loan.id, projectDueLoanPayment(loan, day));
		}
		const delinquentLoans = projectedLoans
			.filter((loan) => loan.status === 'delinquent')
			.sort(compareArrears);
		for (const loan of delinquentLoans) {
			moveMaturedProjectedInterestToArrears(loan);
			recordPayment(day, loan.id, payProjectedArrears(loan));
			finalizeProjectedLoanStatus(loan);
		}
	}

	return [...services.values()];
}

function getNextLoanPayment(game: GameState): LoanPaymentSnapshot | null {
	const loan = game.finance.loans
		.filter((candidate) => isOutstandingLoan(candidate) && candidate.nextPaymentDay !== null)
		.sort(compareLoans)[0];
	return loan === undefined
		? null
		: { loanId: loan.id, day: loan.nextPaymentDay!, amount: estimateNextLoanPayment(loan) };
}

function getTrailingOperatingCashFlow(game: GameState): {
	total: number;
	average: number;
} {
	const reports = game.reports.slice(-7);
	const total = reports.reduce((sum, report) => sum + report.operatingCashFlow, 0);
	return { total, average: reports.length === 0 ? 0 : total / reports.length };
}

export function projectCashRunway(game: GameState, horizonDays = 90): CashRunway {
	if (game.cash < 0) return { kind: 'days', days: 0 };

	const horizon = Math.max(0, Math.floor(horizonDays));
	const { average } = getTrailingOperatingCashFlow(game);
	const scheduledServiceByDay = new Map(
		projectScheduledDebtService(game, game.day + 1, game.day + horizon).map((service) => [
			service.day,
			service.total
		])
	);
	let projectedCash = game.cash;
	for (let projectedDay = 1; projectedDay <= horizon; projectedDay += 1) {
		const day = game.day + projectedDay;
		projectedCash += average - (scheduledServiceByDay.get(day) ?? 0);
		if (projectedCash < 0) return { kind: 'days', days: projectedDay };
	}

	return { kind: 'ninetyPlus' };
}

export interface AlertFinanceSnapshot {
	debtServiceCoverage: number | null;
	cashRunway: CashRunway;
}

/**
 * Lightweight finance slice for alert derivation. Computes only debt-service
 * coverage and cash runway — the two metrics `collectGameAlerts` consumes —
 * without the three term-specific `assessCredit` scans that `getFinanceMetrics`
 * runs for the Finance panel. Each `assessCredit` can perform an exact
 * whole-dollar downward scan via `findMaxPrincipalByService`, so routing the
 * reactive alert path through `getFinanceMetrics` would repeat that work on
 * every game-state update even though alerts never read `creditAssessments`.
 */
interface SevenDayDebtServiceCoverage {
	trailingOperatingCashFlow: { total: number; average: number };
	scheduledDebtServiceByDay: ScheduledDebtService[];
	scheduledDebtServiceNextSevenDays: number;
	debtServiceCoverage: number | null;
}

/**
 * Shared seven-day debt-service coverage calculation for the alert snapshot
 * and the Finance panel metrics. Performs the scheduled debt-service
 * reduction, the zero-service null handling, and the
 * `Math.max(0, trailingOperatingCashFlow.total)` clamp once so both callers
 * stay in sync.
 */
function computeSevenDayDebtServiceCoverage(game: GameState): SevenDayDebtServiceCoverage {
	const trailingOperatingCashFlow = getTrailingOperatingCashFlow(game);
	const scheduledDebtServiceByDay = projectScheduledDebtService(game, game.day + 1, game.day + 7);
	const scheduledDebtServiceNextSevenDays = scheduledDebtServiceByDay.reduce(
		(total, scheduled) => total + scheduled.total,
		0
	);

	return {
		trailingOperatingCashFlow,
		scheduledDebtServiceByDay,
		scheduledDebtServiceNextSevenDays,
		debtServiceCoverage:
			scheduledDebtServiceNextSevenDays === 0
				? null
				: Math.max(0, trailingOperatingCashFlow.total) / scheduledDebtServiceNextSevenDays
	};
}

export function getAlertFinanceSnapshot(game: GameState): AlertFinanceSnapshot {
	const { debtServiceCoverage } = computeSevenDayDebtServiceCoverage(game);

	return {
		debtServiceCoverage,
		cashRunway: projectCashRunway(game)
	};
}

export function getFinanceMetrics(game: GameState): FinanceMetrics {
	const {
		trailingOperatingCashFlow,
		scheduledDebtServiceByDay,
		scheduledDebtServiceNextSevenDays,
		debtServiceCoverage
	} = computeSevenDayDebtServiceCoverage(game);

	return {
		outstandingPrincipal: game.finance.loans.reduce(
			(total, loan) => (isOutstandingLoan(loan) ? total + loan.remainingPrincipal : total),
			0
		),
		amountDue: getTotalAmountDue(game),
		nextLoanPayment: getNextLoanPayment(game),
		trailingSevenDayOperatingCashFlow: trailingOperatingCashFlow.total,
		averageDailyOperatingCashFlow: trailingOperatingCashFlow.average,
		scheduledDebtServiceNextSevenDays,
		scheduledDebtServiceByDay,
		debtServiceCoverage,
		creditAssessments: {
			28: assessCredit(game, 28),
			56: assessCredit(game, 56),
			84: assessCredit(game, 84)
		},
		cashRunway: projectCashRunway(game)
	};
}

export interface LoanCoins {
	/** One coin per scheduled installment. */
	total: number;
	/** Installments' worth of principal already repaid; the last coin waits for the final dollar. */
	repaid: number;
}

export function getLoanCoins(loan: LoanInstrument): LoanCoins {
	const total = getInstallmentCount(loan.termDays);
	if (loan.remainingPrincipal === 0) return { total, repaid: total };
	// Installments are whole dollars, with what rounding leaves over in the last one.
	const installment = Math.max(1, Math.floor(loan.originalPrincipal / total));
	const repaidPrincipal = loan.originalPrincipal - loan.remainingPrincipal;
	return { total, repaid: Math.min(total - 1, Math.floor(repaidPrincipal / installment)) };
}

/** A change to the company's loans that the player reviews before confirming. */
export type LoanAction =
	| { kind: 'borrow'; amount: number; termDays: LoanTermDays }
	| { kind: 'repay'; loanId: string; amount: number }
	| { kind: 'payoff'; loanId: string }
	| { kind: 'refinance'; loanId: string; termDays: LoanTermDays };

export type LoanActionQuote =
	| {
			ok: true;
			amount: number;
			termDays: LoanTermDays;
			annualInterestRateBps: number;
			/** Payments of the loan this action opens; null when it only repays one. */
			schedule: CreditScheduleEstimate | null;
			/** Principal left on the loan once the action is done. */
			principalAfter: number;
	  }
	| { ok: false; code: FinanceFailureCode };

function applyLoanAction(game: GameState, action: LoanAction) {
	switch (action.kind) {
		case 'borrow':
			return borrow(game, {
				purpose: 'workingCapital',
				amount: action.amount,
				termDays: action.termDays
			});
		case 'repay':
			return repayLoan(game, action);
		case 'payoff':
			return payOffLoan(game, action.loanId);
		case 'refinance':
			return refinanceLoan(game, action);
	}
}

/**
 * Terms of a loan action as the game would apply it right now. Runs the real
 * transition and reads the resulting loan, so a review can never disagree with
 * what confirming it does.
 */
export function quoteLoanAction(game: GameState, action: LoanAction): LoanActionQuote {
	const result = applyLoanAction(game, action);
	if (!result.ok) return { ok: false, code: result.code };

	const opensLoan = action.kind === 'borrow' || action.kind === 'refinance';
	const { loans } = result.game.finance;
	const loan = opensLoan ? loans.at(-1)! : loans.find(({ id }) => id === action.loanId)!;
	return {
		ok: true,
		amount: opensLoan ? loan.originalPrincipal : game.cash - result.game.cash,
		termDays: loan.termDays,
		annualInterestRateBps: loan.annualInterestRateBps,
		schedule: opensLoan
			? projectLoanSchedule({
					principal: loan.originalPrincipal,
					annualInterestRateBps: loan.annualInterestRateBps,
					termDays: loan.termDays
				})
			: null,
		principalAfter: loan.remainingPrincipal
	};
}
