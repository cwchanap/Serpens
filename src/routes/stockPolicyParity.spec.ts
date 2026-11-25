import { describe, expect, it } from 'vitest';
import { collectGameAlerts } from '$lib/game/alerts';
import { resolveEffectivePolicy } from '$lib/game/policyInheritance';
import { applyWeeklyReplenishment } from '$lib/game/retailSupply';
import {
	buildStockStatusContexts,
	getStoreProductStatus,
	getStoreProductStock,
	type EffectivePolicyByStoreId
} from '$lib/game/stock';
import { createNewGame } from '$lib/game/state';
import type { GameState, Store, StoreProduct } from '$lib/game/types';
import { createI18n } from '$lib/i18n';
import { localizeAlert, localizeStockTrouble } from '$lib/i18n/gameCopy';
import { resolveStockAlertDestination } from './alertNavigation';

// HPA-1199 UAT #1/#6 parity: under Lean/Deep the top-bar alert set, the alert
// navigation destination, the localized labels, the stock-status helpers, and
// the actual seven-day refill trigger must all follow the SAME policy-effective
// threshold. Stored Par base: threshold 40 / target 100, so Lean reads 30/75
// and Deep 50/125. A stock level between the Lean and Par thresholds must
// alert only for Par/Deep stores; one between the Par and Deep thresholds only
// for the Deep store.
const STOCK_QUANTITY_CASES = [
	{
		label: 'between the Lean and Par thresholds',
		quantity: 35,
		alertingStoreIds: ['store-balanced', 'store-generous']
	},
	{
		label: 'between the Par and Deep thresholds',
		quantity: 45,
		alertingStoreIds: ['store-generous']
	}
] as const;

function stockGame(quantity: number): GameState {
	const base = createNewGame('convenience', 292_601);
	const product = (): StoreProduct => ({
		productId: 'snacks',
		brandId: 'common-ground',
		lots: [{ receivedDay: 1, quantity }],
		reorderThreshold: 40,
		targetStock: 100,
		sellingPrice: 5
	});
	const store = (id: string): Store => ({ ...base.stores[0]!, id, products: [product()] });

	return {
		...base,
		policyOverrides: [
			{ scope: { kind: 'store', storeId: 'store-lean' }, values: { inventory: 'lean' } },
			{ scope: { kind: 'store', storeId: 'store-generous' }, values: { inventory: 'generous' } }
		],
		stores: [store('store-balanced'), store('store-lean'), store('store-generous')]
	};
}

function effectivePolicyMap(game: GameState): EffectivePolicyByStoreId {
	return new Map(
		game.stores.map((store) => [
			store.id,
			resolveEffectivePolicy(game, { kind: 'store', storeId: store.id }).values
		])
	);
}

function refilledStoreIds(game: GameState, initialQuantity: number): Set<string> {
	const result = applyWeeklyReplenishment({
		game,
		storeReports: new Map(),
		effectivePolicyByStoreId: effectivePolicyMap(game)
	});
	const refilled = new Set<string>();
	for (const store of result.stores) {
		if (getStoreProductStock(store.products[0]!) > initialQuantity) {
			refilled.add(store.id);
		}
	}
	return refilled;
}

describe.each(STOCK_QUANTITY_CASES)(
	'stock policy parity ($label)',
	({ quantity, alertingStoreIds }) => {
		const alertingSet = new Set<string>(alertingStoreIds);

		it('collects top-bar alerts exactly for the stores whose effective threshold triggers a refill', () => {
			expect.assertions(2);
			const game = stockGame(quantity);
			const alertStoreIds = collectGameAlerts(game)
				.filter((alert) => alert.kind === 'store-stock')
				.map((alert) => alert.storeId)
				.sort();

			expect(alertStoreIds).toEqual([...alertingStoreIds].sort());
			expect(refilledStoreIds(game, quantity)).toEqual(alertingSet);
		});

		it('routes navigation, localized labels, and status through the same effective threshold', () => {
			const game = stockGame(quantity);
			const i18n = createI18n('en');

			expect.assertions(game.stores.length * 4);
			for (const store of game.stores) {
				const shouldAlert = alertingSet.has(store.id);
				const alert = {
					id: `store-stock:${store.id}`,
					kind: 'store-stock' as const,
					storeId: store.id
				};
				const contexts = buildStockStatusContexts(
					store.products,
					resolveEffectivePolicy(game, { kind: 'store', storeId: store.id }).values.inventory
				);
				const product = store.products[0]!;

				// Navigation destination product follows the effective selection.
				expect(resolveStockAlertDestination(alert, game)?.productId ?? null).toBe(
					shouldAlert ? 'snacks' : null
				);
				// Localized alert labels name the affected products only when the
				// effective threshold agrees.
				const message = localizeAlert(alert, game, i18n);
				expect(message.includes('Snacks')).toBe(shouldAlert);
				// The inspector attention line counts trouble with the same levels.
				expect(localizeStockTrouble(store.products, i18n, contexts) !== null).toBe(shouldAlert);
				// And the shared status helper matches the refill trigger.
				expect(getStoreProductStatus(product, contexts.get(product.productId))).toBe(
					shouldAlert ? 'Needs import' : 'Healthy'
				);
			}
		});
	}
);
