import {
	getIndustryMaterialArt,
	getIndustrialBuildingArt,
	getProductArt,
	getStoreArt,
	type UiIconName
} from '$lib/assets/gameArt';
import {
	ALERT_KIND_TABLE,
	resolveAlertBadge,
	type AlertBadgeId,
	type GameAlert,
	type GameAlertKind
} from './alerts';
import { compareModifiersByExpiry } from './eventModifiers';
import { getAlertFinanceSnapshot, type AlertFinanceSnapshot } from './financeMetrics';
import { getAffectedStockProductIds, type StockStatusContextByStoreId } from './stock';
import type {
	ArchetypeId,
	GameState,
	IndustrialBuildingTypeId,
	MaterialId,
	ProductId
} from './types';

export const MAX_ALERT_PICTURES = 5;

/** Empty read model used before a game exists (no pictures, no badges). */
export const EMPTY_ALERT_READ_MODEL: AlertReadModel = Object.freeze({
	pictures: [],
	hiddenPictures: [],
	effects: null,
	badges: { money: 0, stores: 0, staff: 0, supply: 0 },
	alertCount: 0
});

export type AlertSubject =
	| { kind: 'product'; productId: ProductId }
	| { kind: 'building'; buildingTypeId: IndustrialBuildingTypeId | string }
	| { kind: 'bank' }
	| { kind: 'store-type'; archetypeId: ArchetypeId }
	| { kind: 'manager'; managerId: string }
	| { kind: 'material'; materialId: MaterialId }
	| { kind: 'event'; eventKey: string }
	| { kind: 'unknown' };

export type AlertPictureArt =
	| { kind: 'image'; path: string }
	| { kind: 'portrait'; personId: string }
	| { kind: 'icon'; name: UiIconName };

export interface AlertPicture {
	/** Grouping key: alert kind + subject. */
	id: string;
	kind: GameAlertKind;
	subject: AlertSubject;
	art: AlertPictureArt;
	/** Number of alerts grouped into this picture. */
	count: number;
	/** Days left for time-bound alerts (soonest when grouped), otherwise null. */
	daysLeft: number | null;
	/** Individual alerts in the group; one entry means the picture opens directly. */
	alerts: readonly GameAlert[];
}

export interface AlertEffectsPicture {
	art: AlertPictureArt;
	daysLeft: number | null;
	/** Number of active effects (modifiers) currently running. */
	activeCount: number;
}

export interface AlertReadModel {
	/**
	 * Visible ordinary pictures, ordered by urgency. At most `MAX_ALERT_PICTURES`,
	 * or at most `MAX_ALERT_PICTURES - 1` when an effects picture is present so
	 * the visible column never shows more than `MAX_ALERT_PICTURES` pictures.
	 */
	pictures: readonly AlertPicture[];
	/** Ordinary pictures displaced beyond the visible limit (the "+N" list). Never includes effects. */
	hiddenPictures: readonly AlertPicture[];
	/**
	 * Separate active-effects picture, shown last whenever any effect runs. Counts
	 * as one of the `MAX_ALERT_PICTURES` visible column pictures, not as a hidden one.
	 */
	effects: AlertEffectsPicture | null;
	/** Bar badge totals across every alert (including hidden pictures). */
	badges: Readonly<Record<AlertBadgeId, number>>;
	/** Total number of alerts, for the screen-reader announcement. */
	alertCount: number;
}

const ALERT_KIND_ORDER = new Map<GameAlertKind, number>(
	(Object.keys(ALERT_KIND_TABLE) as GameAlertKind[]).map((kind, index) => [kind, index])
);

const FALLBACK_ART: AlertPictureArt = { kind: 'icon', name: 'alert' };
const UNKNOWN_SUBJECT: AlertSubject = { kind: 'unknown' };

interface ResolvedSubject {
	subject: AlertSubject;
	art: AlertPictureArt;
	/** Identity of what the alert is about; alerts sharing it group into one picture. */
	subjectKey: string;
}

function resolveAlertSubject(
	alert: GameAlert,
	game: GameState,
	stockContextsByStoreId: StockStatusContextByStoreId
): ResolvedSubject {
	switch (alert.kind) {
		case 'store-stock':
		case 'store-stock-risk': {
			const store = alert.storeId
				? game.stores.find((candidate) => candidate.id === alert.storeId)
				: undefined;
			if (!store) break;
			const productId = getAffectedStockProductIds(
				store.products,
				stockContextsByStoreId.get(store.id)
			)[0];
			if (!productId) break;
			return {
				subject: { kind: 'product', productId },
				art: { kind: 'image', path: getProductArt(productId).path },
				subjectKey: `product:${productId}`
			};
		}
		case 'factory-blocked':
		case 'industry-warehouse-missing':
		case 'industry-rail-disconnected': {
			const building = alert.buildingId
				? game.industrialBuildings.find((candidate) => candidate.id === alert.buildingId)
				: undefined;
			if (!building) break;
			const art = getIndustrialBuildingArt(building.typeId);
			if (!art) break;
			return {
				subject: { kind: 'building', buildingTypeId: building.typeId },
				art: { kind: 'image', path: art },
				subjectKey: `building:${building.typeId}`
			};
		}
		case 'missedLoanPayment':
		case 'lowCashRunway':
		case 'upcomingLoanPayment':
		case 'covenantRisk':
			return {
				subject: { kind: 'bank' },
				art: { kind: 'icon', name: 'bank' },
				subjectKey: 'bank'
			};
		case 'store-understaffed': {
			const store = alert.storeId
				? game.stores.find((candidate) => candidate.id === alert.storeId)
				: undefined;
			if (!store) break;
			return {
				subject: { kind: 'store-type', archetypeId: store.archetypeId },
				art: { kind: 'image', path: getStoreArt(store.archetypeId).path },
				subjectKey: `store-type:${store.archetypeId}`
			};
		}
		case 'manager-exception': {
			const manager = alert.managerId
				? game.staff.find((candidate) => candidate.id === alert.managerId)
				: undefined;
			if (!manager) break;
			return {
				subject: { kind: 'manager', managerId: manager.id },
				art: { kind: 'portrait', personId: manager.id },
				subjectKey: `manager:${manager.id}`
			};
		}
		case 'logistics-origin-stock':
		case 'logistics-route-capacity': {
			const route = alert.routeId
				? game.logistics.recurringRoutes.find((candidate) => candidate.id === alert.routeId)
				: undefined;
			if (!route) break;
			return {
				subject: { kind: 'material', materialId: route.materialId },
				art: { kind: 'image', path: getIndustryMaterialArt(route.materialId) },
				subjectKey: `material:${route.materialId}`
			};
		}
		case 'decision': {
			const decision = alert.decisionId
				? game.decisions.find((candidate) => candidate.id === alert.decisionId)
				: undefined;
			if (!decision) break;
			const eventKey = decision.kind === 'event' ? decision.eventId : decision.id;
			return {
				subject: { kind: 'event', eventKey },
				art: { kind: 'portrait', personId: eventKey },
				subjectKey: `event:${eventKey}`
			};
		}
		case 'event-modifier': {
			const modifier = alert.modifierId
				? game.events?.activeModifiers.find((candidate) => candidate.id === alert.modifierId)
				: undefined;
			if (!modifier) break;
			const eventKey = modifier.source.eventId;
			return {
				subject: { kind: 'event', eventKey },
				art: { kind: 'portrait', personId: eventKey },
				subjectKey: `event:${eventKey}`
			};
		}
	}
	return { subject: UNKNOWN_SUBJECT, art: FALLBACK_ART, subjectKey: `unknown:${alert.id}` };
}

function getAlertDaysLeft(
	alert: GameAlert,
	game: GameState,
	getFinanceSnapshot: () => AlertFinanceSnapshot
): number | null {
	switch (alert.kind) {
		case 'upcomingLoanPayment': {
			const loan = alert.loanId
				? game.finance.loans.find((candidate) => candidate.id === alert.loanId)
				: undefined;
			return loan && loan.nextPaymentDay !== null
				? Math.max(0, loan.nextPaymentDay - game.day)
				: null;
		}
		case 'lowCashRunway': {
			const { cashRunway } = getFinanceSnapshot();
			return cashRunway.kind === 'days' ? cashRunway.days : null;
		}
		case 'decision': {
			const decision = alert.decisionId
				? game.decisions.find((candidate) => candidate.id === alert.decisionId)
				: undefined;
			return decision ? Math.max(0, decision.expiresOnDay - game.day) : null;
		}
		case 'event-modifier': {
			const modifier = alert.modifierId
				? game.events?.activeModifiers.find((candidate) => candidate.id === alert.modifierId)
				: undefined;
			return modifier ? Math.max(0, modifier.expiresOnDay - game.day) : null;
		}
		default:
			return null;
	}
}

function buildEffectsPicture(game: GameState): AlertEffectsPicture | null {
	const modifiers = game.events?.activeModifiers ?? [];
	if (modifiers.length === 0) return null;

	const soonest = [...modifiers].sort(compareModifiersByExpiry)[0]!;
	return {
		art: { kind: 'portrait', personId: soonest.source.eventId },
		daysLeft: Math.max(0, soonest.expiresOnDay - game.day),
		activeCount: modifiers.length
	};
}

/**
 * Pure alert read model (HPA-778): turns alerts into pictures grouped by
 * kind + subject, ordered by urgency, limited to `MAX_ALERT_PICTURES` visible
 * pictures with a "+N" hidden-picture count, plus a separate active-effects
 * picture shown last. When the effects picture is present it reserves one of
 * the visible picture slots, so at most 4 ordinary pictures show beside it.
 * The column, the "+N" list and the bar badges all read this model.
 */
export function buildAlertReadModel(
	game: GameState,
	alerts: readonly GameAlert[],
	stockContextsByStoreId: StockStatusContextByStoreId
): AlertReadModel {
	let financeSnapshot: AlertFinanceSnapshot | null = null;
	const getFinanceSnapshot = (): AlertFinanceSnapshot =>
		(financeSnapshot ??= getAlertFinanceSnapshot(game));
	const groups = new Map<
		string,
		{ kind: GameAlertKind; subject: AlertSubject; art: AlertPictureArt; alerts: GameAlert[] }
	>();
	const badges: Record<AlertBadgeId, number> = { money: 0, stores: 0, staff: 0, supply: 0 };

	for (const alert of alerts) {
		const badge = resolveAlertBadge(alert);
		if (badge) badges[badge] += 1;
		const { subject, art, subjectKey } = resolveAlertSubject(alert, game, stockContextsByStoreId);
		const groupKey = `${alert.kind}:${subjectKey}`;
		let group = groups.get(groupKey);
		if (!group) {
			group = { kind: alert.kind, subject, art, alerts: [] };
			groups.set(groupKey, group);
		}
		group.alerts.push(alert);
	}

	const allPictures: AlertPicture[] = [...groups.entries()].map(([id, group]) => {
		const daysLeftValues = group.alerts
			.map((alert) => getAlertDaysLeft(alert, game, getFinanceSnapshot))
			.filter((days): days is number => days !== null);
		return {
			id,
			kind: group.kind,
			subject: group.subject,
			art: group.art,
			count: group.alerts.length,
			daysLeft: daysLeftValues.length > 0 ? Math.min(...daysLeftValues) : null,
			alerts: group.alerts
		};
	});
	allPictures.sort(
		(left, right) =>
			ALERT_KIND_TABLE[left.kind].urgency - ALERT_KIND_TABLE[right.kind].urgency ||
			(ALERT_KIND_ORDER.get(left.kind) ?? 0) - (ALERT_KIND_ORDER.get(right.kind) ?? 0)
	);

	const effects = buildEffectsPicture(game);
	const visibleLimit = effects ? MAX_ALERT_PICTURES - 1 : MAX_ALERT_PICTURES;
	const pictures = allPictures.slice(0, visibleLimit);
	const hiddenPictures = allPictures.slice(visibleLimit);
	return {
		pictures,
		hiddenPictures,
		effects,
		badges,
		alertCount: alerts.length
	};
}
