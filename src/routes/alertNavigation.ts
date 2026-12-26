import type { GameAlert } from '$lib/game/alerts';
import { resolveAlertLead, resolveStoreInventoryPolicy } from '$lib/game/alerts';
import type { GameDestinationId, GameTabId } from '$lib/game/navigation';
import { getAffectedStockProductIds } from '$lib/game/stock';
import { buildStockRiskStatusContexts } from '$lib/game/stockRecovery';
import type { GameState, ProductId } from '$lib/game/types';

export interface AlertDestinationNavigation {
	kind: 'destination';
	destination: GameDestinationId;
	tab: GameTabId | null;
	focusedFinanceLoanId: string | null;
}

export interface AlertWorldRouteNavigation {
	kind: 'world-route';
	routeId: string;
}

export interface AlertStoreNavigation {
	kind: 'store';
}

export interface AlertBuildingNavigation {
	kind: 'building';
	preferredFix: 'warehouse' | 'rail' | null;
}

export type AlertNavigation =
	| AlertDestinationNavigation
	| AlertWorldRouteNavigation
	| AlertStoreNavigation
	| AlertBuildingNavigation;

/**
 * Resolves an alert's lead from the exhaustive alert kind table. Destination
 * and route leads become navigation; store and building leads mark which live
 * lookup the map navigation route must perform.
 */
export function resolveAlertNavigation(alert: GameAlert): AlertNavigation | null {
	const lead = resolveAlertLead(alert);
	switch (lead.kind) {
		case 'destination':
			return {
				kind: 'destination',
				destination: lead.destination,
				tab: lead.tab,
				focusedFinanceLoanId:
					lead.destination === 'money' && lead.tab === 'finance' ? (alert.loanId ?? null) : null
			};
		case 'route':
			return alert.routeId ? { kind: 'world-route', routeId: alert.routeId } : null;
		case 'store':
			return { kind: 'store' };
		case 'building':
			return { kind: 'building', preferredFix: lead.preferredFix };
	}
}

export interface StockAlertDestination {
	cityId: string;
	tileId: string;
	storeId: string;
	productId: ProductId | null;
}

/**
 * Resolves a store-stock alert against the live game state: the alert must
 * name an existing store, and the destination (city/tile/store plus the
 * currently affected primary product) is derived from that live store —
 * never from snapshot data on the alert or reactive UI selection.
 */
export function resolveStockAlertDestination(
	alert: GameAlert,
	game: GameState
): StockAlertDestination | null {
	if (resolveAlertLead(alert).kind !== 'store' || !alert.storeId) return null;
	const store = game.stores.find((candidate) => candidate.id === alert.storeId);
	if (!store) return null;
	return {
		cityId: store.cityId,
		tileId: store.tileId,
		storeId: store.id,
		productId:
			getAffectedStockProductIds(
				store.products,
				// Resolve the store's effective inventory policy and cycle risk
				// once for this destination (HPA-1199 UAT #1, fix round 1) so a
				// risk-only product is actionable and the destination agrees with
				// selection and labels.
				buildStockRiskStatusContexts(game, store.id, resolveStoreInventoryPolicy(game, store.id))
			)[0] ?? null
	};
}
