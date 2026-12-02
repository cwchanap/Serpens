import { describe, expect, it } from 'vitest';
import { buildStockStatusContextsByStore, collectGameAlerts } from '$lib/game/alerts';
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
import { localizeAlert, localizeGameAlert, localizeStockTrouble } from '$lib/i18n/gameCopy';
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

describe('caller-owned shared stock contexts (fix round 1)', () => {
	it('selection and localized labels agree under one shared context map in the scoped Lean/Deep game', () => {
		expect.assertions(7);
		const game = stockGame(35);
		const i18n = createI18n('en');
		const shared = buildStockStatusContextsByStore(game);

		const selected = new Set(
			collectGameAlerts(game, shared)
				.filter((alert) => alert.kind === 'store-stock')
				.map((alert) => alert.storeId)
		);
		expect([...selected].sort()).toEqual(['store-balanced', 'store-generous']);

		for (const store of game.stores) {
			const alert = {
				id: `store-stock:${store.id}`,
				kind: 'store-stock' as const,
				storeId: store.id
			};
			const message = localizeAlert(alert, game, i18n, shared);
			// Localization names products under the SAME map the selection used.
			expect(message.includes('Snacks')).toBe(selected.has(store.id));
			// The page-facing wrapper forwards the shared map unchanged.
			expect(localizeGameAlert(game, alert, i18n, shared).message).toBe(message);
		}
	});

	it('both paths follow caller-supplied contexts that differ from internal resolution', () => {
		expect.assertions(6);
		const game = stockGame(35);
		const i18n = createI18n('en');
		// Caller resolved every store as Deep — different from the game's scoped
		// Lean/Deep overrides, so internal resolution would disagree.
		const callerOwned = new Map(
			game.stores.map((store) => [store.id, buildStockStatusContexts(store.products, 'generous')])
		);

		const selected = collectGameAlerts(game, callerOwned)
			.filter((alert) => alert.kind === 'store-stock')
			.map((alert) => alert.storeId)
			.sort();
		// 35 < Deep threshold 50: the caller map selects every store.
		expect(selected).toEqual(['store-balanced', 'store-generous', 'store-lean']);
		for (const storeId of selected) {
			// Localization agrees with selection under the same caller map.
			expect(
				localizeAlert(
					{ id: `store-stock:${storeId}`, kind: 'store-stock', storeId },
					game,
					i18n,
					callerOwned
				).includes('Snacks')
			).toBe(true);
		}

		// Legacy no-context callers keep the scoped effective behavior.
		expect(
			collectGameAlerts(game)
				.filter((alert) => alert.kind === 'store-stock')
				.map((alert) => alert.storeId)
				.sort()
		).toEqual(['store-balanced', 'store-generous']);
		expect(
			localizeAlert(
				{ id: 'store-stock:store-lean', kind: 'store-stock', storeId: 'store-lean' },
				game,
				i18n
			).includes('Snacks')
		).toBe(false);
	});

	// Fix round 1: caller-owned risk contexts flow consistently through
	// selection, navigation, and labels even with MULTIPLE affected products.
	it('risk-only contexts reach selection, navigation, and labels for every affected product', () => {
		expect.assertions(4);
		const base = createNewGame('convenience', 292_601);
		const productAt = (productId: StoreProduct['productId'], quantity: number): StoreProduct => ({
			productId,
			brandId: 'common-ground',
			lots: [{ receivedDay: 1, quantity }],
			reorderThreshold: 10,
			targetStock: 50,
			sellingPrice: 5
		});
		// Both products sit above their thresholds (cycle risk only) — snacks
		// first in store order. Seven flat 10-unit days cap the cycle at 70.
		const riskGame: GameState = {
			...base,
			stores: [
				{
					...base.stores[0]!,
					id: 'store-1',
					products: [productAt('snacks', 12), productAt('essentials', 12)]
				}
			],
			reports: Array.from({ length: 7 }, (_, index) => ({
				day: index + 1,
				logistics: { routeDispatchAttempts: [] },
				storeReports: [
					{
						storeId: 'store-1',
						productReports: [
							{ productId: 'snacks', unitsSold: 10, stockoutLostDemand: 0 },
							{ productId: 'essentials', unitsSold: 10, stockoutLostDemand: 0 }
						],
						replenishment: null
					}
				]
			})) as unknown as GameState['reports']
		};
		const shared = buildStockStatusContextsByStore(riskGame);
		const alert = {
			id: 'store-stock-risk:store-1',
			kind: 'store-stock-risk' as const,
			storeId: 'store-1'
		};

		// Selection fires for the risk-only store under the shared map.
		expect(collectGameAlerts(riskGame, shared).map((candidate) => candidate.id)).toContain(
			'store-stock-risk:store-1'
		);
		// Navigation lands on the FIRST at-risk product in store order.
		expect(resolveStockAlertDestination(alert, riskGame)?.productId).toBe('snacks');
		// Labels name BOTH affected products.
		const message = localizeAlert(alert, riskGame, createI18n('en'), shared);
		expect(message).toContain('Snacks');
		expect(message).toContain('Essentials');
	});
});
