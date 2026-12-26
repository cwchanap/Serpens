import { hasLoanArrears, isOutstandingLoan } from './finance';
import { getAlertFinanceSnapshot } from './financeMetrics';
import { getIndustrialLinkIssues, type IndustrialLinkIssue } from './industryLinks';
import {
	attemptMatchesRoute,
	selectRecentRouteDispatchAttempts,
	selectRouteOperations,
	type RouteOperationalSummary
} from './logisticsReadModels';
import { summarizeStoreStaffing } from './staffing';
import {
	getAffectedStockProductIds,
	getStoreProductStatus,
	type StockStatusContextByStoreId
} from './stock';
import { buildStockRiskStatusContexts } from './stockRecovery';
import { isValidPolicyScope, resolveEffectivePolicy } from './policyInheritance';
import type { GameDestinationId, GameTabId } from './navigation';
import type { ManagementPanelId } from './keyboardShortcuts';
import type {
	CompanyPolicy,
	GameState,
	LoanInstrument,
	ManagerActionRecord,
	PolicyOverrideScope
} from './types';

/**
 * Owner-side resolution of one store's effective inventory policy for status
 * reads (HPA-1199 UAT #1): every operational reader calls this once per store
 * and passes the derived levels down through the stock helpers. Stores outside
 * any opened materialized retail city (synthetic fixtures) use the company
 * policy, matching supplyPlanner's fallback.
 */
export function resolveStoreInventoryPolicy(
	game: GameState,
	storeId: string
): CompanyPolicy['inventory'] {
	const scope: PolicyOverrideScope = { kind: 'store', storeId };
	const companyInventoryPolicy = game.policy?.inventory ?? 'balanced';
	// isValidPolicyScope dereferences world.openedCityIds, which synthetic
	// fixtures may omit entirely — probe before trusting it.
	if (!Array.isArray(game.world?.openedCityIds)) {
		return companyInventoryPolicy;
	}
	return isValidPolicyScope(game, scope)
		? resolveEffectivePolicy(game, scope).values.inventory
		: companyInventoryPolicy;
}

/**
 * Caller-owned read model for the alert pipeline (HPA-1199 UAT #1, fix round
 * 1): resolve every store's effective inventory policy exactly once and
 * precompute its cycle-risk flag, so alert selection (collectGameAlerts) and
 * localization (localizeAlert) consume the same derived contexts and cannot
 * drift — including risk-only products above their reorder threshold. The
 * lightweight risk contexts keep the all-store path off the full-history
 * receipt search.
 */
export function buildStockStatusContextsByStore(game: GameState): StockStatusContextByStoreId {
	return new Map(
		game.stores.map((store) => [
			store.id,
			buildStockRiskStatusContexts(game, store.id, resolveStoreInventoryPolicy(game, store.id))
		])
	);
}

/** Debt-service coverage ratio below which a covenant-risk alert fires. */
export const COVENANT_THRESHOLD = 1.25;
/** Cash runway (in days) at or below which a low-cash-runway alert fires. */
export const LOW_CASH_RUNWAY_DAYS = 7;
/** Number of newest route attempts required before capacity pressure alerts. */
export const LOGISTICS_CAPACITY_PRESSURE_ATTEMPTS = 2;

export type GameAlertKind =
	| 'store-stock'
	| 'store-stock-risk'
	| 'decision'
	| 'event-modifier'
	| 'factory-blocked'
	| 'industry-warehouse-missing'
	| 'industry-rail-disconnected'
	| 'upcomingLoanPayment'
	| 'missedLoanPayment'
	| 'covenantRisk'
	| 'lowCashRunway'
	| 'logistics-origin-stock'
	| 'logistics-route-capacity'
	| 'manager-exception'
	| 'store-understaffed';

/** Bar destination badge an alert counts toward (a subset of destinations). */
export type AlertBadgeId = Extract<GameDestinationId, 'stores' | 'staff' | 'supply' | 'money'>;

/** Where an alert leads: a destination/tab, a map selection, or a building fix. */
export type AlertLead =
	| { kind: 'destination'; destination: GameDestinationId; tab: GameTabId | null }
	| { kind: 'store' }
	| { kind: 'route' }
	| { kind: 'building'; preferredFix: 'warehouse' | 'rail' | null };

export interface AlertKindRow {
	urgency: number;
	/** Default place this kind leads to. */
	lead: AlertLead;
	/** Bar badge this kind counts toward, or null. */
	badge: AlertBadgeId | null;
	/** Route-targeted variant (event effects with a route target lead to the route and Supply). */
	routeOverride?: { lead: AlertLead; badge: AlertBadgeId };
}

/**
 * Exhaustive alert kind table (HPA-778): urgency, destination and bar badge.
 * Adding a `GameAlertKind` without a row fails the type check.
 */
export const ALERT_KIND_TABLE: Readonly<Record<GameAlertKind, AlertKindRow>> = Object.freeze({
	missedLoanPayment: {
		urgency: 1,
		lead: { kind: 'destination', destination: 'money', tab: 'finance' },
		badge: 'money'
	},
	lowCashRunway: {
		urgency: 2,
		lead: { kind: 'destination', destination: 'money', tab: 'finance' },
		badge: 'money'
	},
	decision: {
		urgency: 3,
		lead: { kind: 'destination', destination: 'events', tab: null },
		badge: null
	},
	'store-stock': {
		urgency: 4,
		lead: { kind: 'store' },
		badge: 'stores'
	},
	'factory-blocked': {
		urgency: 5,
		lead: { kind: 'building', preferredFix: null },
		badge: 'supply'
	},
	'industry-warehouse-missing': {
		urgency: 5,
		lead: { kind: 'building', preferredFix: 'warehouse' },
		badge: 'supply'
	},
	'industry-rail-disconnected': {
		urgency: 5,
		lead: { kind: 'building', preferredFix: 'rail' },
		badge: 'supply'
	},
	'store-understaffed': {
		urgency: 6,
		lead: { kind: 'destination', destination: 'staff', tab: 'staff' },
		badge: 'staff'
	},
	upcomingLoanPayment: {
		urgency: 7,
		lead: { kind: 'destination', destination: 'money', tab: 'finance' },
		badge: 'money'
	},
	covenantRisk: {
		urgency: 7,
		lead: { kind: 'destination', destination: 'money', tab: 'finance' },
		badge: 'money'
	},
	'logistics-origin-stock': {
		urgency: 8,
		lead: { kind: 'route' },
		badge: 'supply'
	},
	'logistics-route-capacity': {
		urgency: 8,
		lead: { kind: 'route' },
		badge: 'supply'
	},
	'store-stock-risk': {
		urgency: 9,
		lead: { kind: 'store' },
		badge: 'stores'
	},
	'manager-exception': {
		urgency: 10,
		lead: { kind: 'destination', destination: 'staff', tab: 'staff' },
		badge: 'staff'
	},
	'event-modifier': {
		urgency: 11,
		lead: { kind: 'destination', destination: 'events', tab: null },
		badge: null,
		routeOverride: { lead: { kind: 'route' }, badge: 'supply' }
	}
});

export function getAlertKindRow(kind: GameAlertKind): AlertKindRow {
	return ALERT_KIND_TABLE[kind];
}

export function getAlertUrgency(kind: GameAlertKind): number {
	return ALERT_KIND_TABLE[kind].urgency;
}

export function resolveAlertLead(alert: GameAlert): AlertLead {
	const row = ALERT_KIND_TABLE[alert.kind];
	return alert.routeId && row.routeOverride ? row.routeOverride.lead : row.lead;
}

export function resolveAlertBadge(alert: GameAlert): AlertBadgeId | null {
	const row = ALERT_KIND_TABLE[alert.kind];
	return alert.routeId && row.routeOverride ? row.routeOverride.badge : row.badge;
}

export interface GameAlert {
	id: string;
	kind: GameAlertKind;
	message?: string;
	cityId?: string;
	storeId?: string;
	buildingId?: string;
	tileId?: string;
	decisionId?: string;
	modifierId?: string;
	loanId?: string;
	routeId?: string;
	managerId?: string;
	managementPanelId?: ManagementPanelId;
}

function compareByNumberThenId(
	left: LoanInstrument,
	right: LoanInstrument,
	leftValue: number | null,
	rightValue: number | null
): number {
	return (
		(leftValue ?? Number.MAX_SAFE_INTEGER) - (rightValue ?? Number.MAX_SAFE_INTEGER) ||
		(left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
	);
}

const MANAGER_EXCEPTION_OUTCOMES = new Set<ManagerActionRecord['outcome']>([
	'overridden',
	'rejected',
	'out-of-authority'
]);

function collectManagerExceptionAlerts(game: GameState): GameAlert[] {
	const newestDay = game.managerActionHistory.reduce(
		(latest, record) => Math.max(latest, record.day),
		-Infinity
	);
	if (!Number.isFinite(newestDay)) return [];

	// Historical manager-action rows are allowed to reference managers that no
	// longer exist (see saveCodec.validateManagerActionHistory). An exception
	// alert deep-links to the Staff panel, so it is only actionable when the
	// manager is still employed. Orphaned historical rows are retained as
	// evidence but produce no alert — matching how event-modifier alerts skip
	// modifiers whose route has been removed.
	const managerIds = [
		...new Set(
			game.managerActionHistory
				.filter(
					(record) => record.day === newestDay && MANAGER_EXCEPTION_OUTCOMES.has(record.outcome)
				)
				.map((record) => record.managerId)
		)
	]
		.filter((managerId) => game.staff.some((member) => member.id === managerId))
		.sort();

	return managerIds.map((managerId) => ({
		id: `manager-exception:${managerId}`,
		kind: 'manager-exception' as const,
		managerId,
		managementPanelId: 'staff' as const
	}));
}

/**
 * Stores below their staffing requirement. Only the founding store starts
 * staffed, so every later store (and any store whose level raises its
 * requirement) needs hiring or assignment before it runs at full strength.
 */
function collectStaffingAlerts(game: GameState): GameAlert[] {
	return game.stores
		.filter((store) => {
			const { shortage } = summarizeStoreStaffing(game, store);
			return shortage.manager + shortage.general > 0;
		})
		.map((store) => ({
			id: `store-understaffed:${store.id}`,
			kind: 'store-understaffed' as const,
			cityId: store.cityId,
			storeId: store.id,
			managementPanelId: 'staff' as const
		}));
}

function collectFinanceAlerts(game: GameState): GameAlert[] {
	const alerts: GameAlert[] = [];
	const missedLoans = game.finance.loans
		.filter((loan) => isOutstandingLoan(loan) && hasLoanArrears(loan))
		.sort((left, right) =>
			compareByNumberThenId(left, right, left.arrearsSinceDay, right.arrearsSinceDay)
		);

	for (const loan of missedLoans) {
		alerts.push({
			id: `missedLoanPayment:${loan.id}`,
			kind: 'missedLoanPayment',
			loanId: loan.id,
			managementPanelId: 'finance'
		});
	}

	const upcomingLoans = game.finance.loans
		.filter(
			(loan) =>
				isOutstandingLoan(loan) &&
				loan.nextPaymentDay !== null &&
				loan.nextPaymentDay >= game.day &&
				loan.nextPaymentDay <= game.day + 3
		)
		.sort((left, right) =>
			compareByNumberThenId(left, right, left.nextPaymentDay, right.nextPaymentDay)
		);

	for (const loan of upcomingLoans) {
		alerts.push({
			id: `upcomingLoanPayment:${loan.id}`,
			kind: 'upcomingLoanPayment',
			loanId: loan.id,
			managementPanelId: 'finance'
		});
	}

	// Finance metrics are a single coherent snapshot for the entire group. They
	// are derived here rather than persisted, just like the existing alert groups.
	// Covenant risk is gated on debt service (debtServiceCoverage is null without
	// scheduled service), but cash runway is meaningful without debt: a debt-free
	// company with negative cash has a zero-day runway and must still be alerted.
	//
	// Use the lightweight alert snapshot rather than getFinanceMetrics. The full
	// snapshot also runs three term-specific credit assessments (each potentially
	// performing an exact whole-dollar downward scan via findMaxPrincipalByService)
	// that alerts never consume. Normal games always carry the Founding Loan, so
	// routing the reactive alert path through getFinanceMetrics would repeat those
	// scans on every game-state update. debtServiceCoverage is naturally null when
	// there is no scheduled service, so the debt-free case needs no special branch.
	const { debtServiceCoverage, cashRunway } = getAlertFinanceSnapshot(game);

	if (debtServiceCoverage !== null && debtServiceCoverage < COVENANT_THRESHOLD) {
		alerts.push({
			id: 'covenantRisk',
			kind: 'covenantRisk',
			managementPanelId: 'finance'
		});
	}

	if (cashRunway.kind === 'days' && cashRunway.days <= LOW_CASH_RUNWAY_DAYS) {
		alerts.push({
			id: 'lowCashRunway',
			kind: 'lowCashRunway',
			managementPanelId: 'finance'
		});
	}

	return alerts;
}

const INDUSTRY_LINK_ALERT_KINDS: Record<IndustrialLinkIssue, GameAlertKind> = {
	'no-warehouse': 'industry-warehouse-missing',
	'rail-disconnected': 'industry-rail-disconnected'
};

/**
 * One alert per industry city and issue, anchored on the lowest-id affected
 * building, so a city with several unlinked producers does not flood the list.
 * These are structural (placed buildings and rails), so they fire as soon as a
 * chain is placed instead of after days of empty shelves.
 */
function collectIndustryLinkAlerts(game: GameState): GameAlert[] {
	const issues = getIndustrialLinkIssues(game);
	const alerts: GameAlert[] = [];
	const seen = new Set<string>();
	const buildings = [...game.industrialBuildings].sort((left, right) =>
		left.id < right.id ? -1 : left.id > right.id ? 1 : 0
	);

	for (const issue of ['no-warehouse', 'rail-disconnected'] as const) {
		for (const building of buildings) {
			if (issues.get(building.id) !== issue) continue;
			const kind = INDUSTRY_LINK_ALERT_KINDS[issue];
			const id = `${kind}:${building.cityId}`;
			if (seen.has(id)) continue;
			seen.add(id);
			alerts.push({
				id,
				kind,
				cityId: building.cityId,
				buildingId: building.id,
				tileId: building.tileId
			});
		}
	}

	return alerts;
}

function collectLogisticsAlerts(game: GameState): GameAlert[] {
	const alerts: GameAlert[] = [];
	const routeOperations = selectRouteOperations(game);
	// Read the recent evidence once for the whole route group. A route's
	// capacity alert is historical, so the newest recorded attempts—not a
	// re-simulated current day—determine whether pressure persists.
	const recentAttemptsByRoute = selectRecentRouteDispatchAttempts(
		game,
		LOGISTICS_CAPACITY_PRESSURE_ATTEMPTS
	);

	for (const summary of routeOperations) {
		if (summary.route.state !== 'active' || !summary.latestAttempt) {
			continue;
		}

		if (summary.condition === 'origin-stock-constrained') {
			const threshold = Math.min(summary.latestAttempt.destinationNeed, summary.effective.capacity);
			const currentOriginStock =
				game.cityInventories.find((inventory) => inventory.cityId === summary.route.originCityId)
					?.materials[summary.route.materialId] ?? 0;

			if (currentOriginStock < threshold) {
				alerts.push({
					id: `logistics-origin-stock:${summary.route.id}`,
					kind: 'logistics-origin-stock',
					routeId: summary.route.id
				});
			}
		}

		const recentAttempts = (recentAttemptsByRoute.get(summary.route.id) ?? []).filter((attempt) =>
			attemptMatchesRoute(attempt, summary.route)
		);
		if (
			summary.condition === 'route-capacity-constrained' &&
			recentAttempts.length >= LOGISTICS_CAPACITY_PRESSURE_ATTEMPTS &&
			recentAttempts
				.slice(0, LOGISTICS_CAPACITY_PRESSURE_ATTEMPTS)
				.every(isRouteCapacityConstrainedAttempt)
		) {
			alerts.push({
				id: `logistics-route-capacity:${summary.route.id}`,
				kind: 'logistics-route-capacity',
				routeId: summary.route.id
			});
		}
	}

	return alerts;
}

function isRouteCapacityConstrainedAttempt(
	attempt: NonNullable<RouteOperationalSummary['latestAttempt']>
): boolean {
	// Structural capacity pressure describes persistent configured route
	// undersizing, not a temporary disruption: suspended attempts and attempts
	// limited by the effective (modifier-composed) capacity must not create or
	// extend the structural capacity-streak alert.
	return (
		!attempt.dispatchSuspended &&
		attempt.availableOriginStock >= Math.min(attempt.destinationNeed, attempt.baselineCapacity) &&
		attempt.unmetDestinationNeed > 0 &&
		attempt.dispatchedQuantity === attempt.baselineCapacity
	);
}

export function collectGameAlerts(
	game: GameState,
	stockContextsByStoreId?: StockStatusContextByStoreId
): GameAlert[] {
	const alerts: GameAlert[] = [];

	for (const store of game.stores) {
		// Caller-shared contexts when provided; otherwise resolve risk-aware
		// as before so legacy one-argument callers keep current behavior.
		const contexts =
			stockContextsByStoreId?.get(store.id) ??
			buildStockRiskStatusContexts(game, store.id, resolveStoreInventoryPolicy(game, store.id));
		const affectedProductIds = getAffectedStockProductIds(store.products, contexts);
		if (affectedProductIds.length === 0) {
			continue;
		}

		// A risk-only shelf is actionable, but it is not the same crisis as an
		// empty/below-threshold shelf. Keep the kinds distinct so opening and
		// cash guidance can reserve "restock" language for real shortages.
		const hasShortage = store.products.some((product) => {
			const status = getStoreProductStatus(product, contexts.get(product.productId));
			return status === 'Out of stock' || status === 'Needs import';
		});
		const kind = hasShortage ? 'store-stock' : 'store-stock-risk';
		alerts.push({
			id: `${kind}:${store.id}`,
			kind,
			cityId: store.cityId,
			storeId: store.id,
			tileId: store.tileId
		});
	}

	for (const decision of game.decisions) {
		alerts.push({
			id: `decision:${decision.id}`,
			kind: 'decision',
			decisionId: decision.id
		});
	}

	const importantModifiers = game.events.activeModifiers
		.filter((modifier) => modifier.importance === 'important')
		.sort(
			(left, right) =>
				left.expiresOnDay - right.expiresOnDay ||
				(left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
		);
	for (const modifier of importantModifiers) {
		if (modifier.target.kind === 'recurring-route') {
			// Route modifiers surface through the existing event-modifier alert,
			// but target the world route instead of the decisions panel. Once the
			// route is removed the modifier is inert, so no actionable alert fires.
			const routeId = modifier.target.routeId;
			if (!game.logistics.recurringRoutes.some((route) => route.id === routeId)) {
				continue;
			}
			alerts.push({
				id: `event-modifier:${modifier.id}`,
				kind: 'event-modifier',
				modifierId: modifier.id,
				routeId
			});
			continue;
		}
		alerts.push({
			id: `event-modifier:${modifier.id}`,
			kind: 'event-modifier',
			modifierId: modifier.id,
			managementPanelId: 'decisions'
		});
	}

	for (const building of game.industrialBuildings) {
		if (building.status !== 'blocked' && building.blockedDays <= 0) {
			continue;
		}

		alerts.push({
			id: `factory-blocked:${building.id}`,
			kind: 'factory-blocked',
			cityId: building.cityId,
			buildingId: building.id,
			tileId: building.tileId
		});
	}

	alerts.push(...collectIndustryLinkAlerts(game));
	alerts.push(...collectLogisticsAlerts(game));
	alerts.push(...collectFinanceAlerts(game));
	alerts.push(...collectManagerExceptionAlerts(game));
	alerts.push(...collectStaffingAlerts(game));

	return alerts;
}
