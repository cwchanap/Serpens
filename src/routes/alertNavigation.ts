import type { GameAlert } from '$lib/game/alerts';
import { resolveAlertLead, resolveStoreInventoryPolicy } from '$lib/game/alerts';
import { getAffectedStockProductIds } from '$lib/game/stock';
import { buildStockRiskStatusContexts } from '$lib/game/stockRecovery';
import type { GameState, ProductId } from '$lib/game/types';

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
