import { describe, expect, it } from 'vitest';
import {
	ALERT_KIND_TABLE,
	resolveAlertLead,
	type GameAlert,
	type GameAlertKind
} from '$lib/game/alerts';
import { createNewGame } from '$lib/game/state';
import type { GameState, Store } from '$lib/game/types';
import { resolveAlertNavigation, resolveStockAlertDestination } from './alertNavigation';

const stockAlert: GameAlert = {
	id: 'store-stock:store-1',
	kind: 'store-stock',
	storeId: 'store-1'
};

function storeFixture(products: Store['products']): Store {
	return {
		id: 'store-1',
		level: 1,
		name: 'Corner Market',
		archetypeId: 'convenience',
		location: { neighborhoodId: 'downtown', x: 1, y: 1 },
		cityId: 'harbor-city',
		tileId: 'harbor-city-1-1',
		mapX: 1,
		mapY: 1,
		daysOpen: 3,
		reputation: 50,
		stockHealth: 80,
		products,
		staffMorale: 70,
		staffCapacity: 2,
		localDemand: 50,
		managerQuality: 40
	};
}

function gameFixture(store: Store): GameState {
	return { ...createNewGame('convenience', 1), stores: [store] };
}

describe('alert navigation', () => {
	it('resolves every alert kind to the target its table row declares', () => {
		const kinds = Object.keys(ALERT_KIND_TABLE) as GameAlertKind[];
		expect.assertions(kinds.length);
		for (const kind of kinds) {
			const alert: GameAlert = { id: `a:${kind}`, kind };
			const lead = resolveAlertLead(alert);
			expect(resolveAlertNavigation(alert)).toEqual(
				lead.kind === 'destination'
					? {
							kind: 'destination',
							destination: lead.destination,
							tab: lead.tab,
							focusedFinanceLoanId: null
						}
					: lead.kind === 'store'
						? { kind: 'store' }
						: lead.kind === 'building'
							? { kind: 'building', preferredFix: lead.preferredFix }
							: null
			);
		}
	});

	it('navigates manager exceptions to Managers and understaffed stores to Team', () => {
		expect.assertions(2);
		expect(
			resolveAlertNavigation({
				id: 'manager-exception:manager-1',
				kind: 'manager-exception',
				managerId: 'manager-1'
			})
		).toEqual({
			kind: 'destination',
			destination: 'staff',
			tab: 'managers',
			focusedFinanceLoanId: null
		});
		expect(
			resolveAlertNavigation({
				id: 'store-understaffed:store-1',
				kind: 'store-understaffed',
				storeId: 'store-1'
			})
		).toEqual({
			kind: 'destination',
			destination: 'staff',
			tab: 'staff',
			focusedFinanceLoanId: null
		});
	});

	it('reads destination tabs from the alert table for events and finance', () => {
		expect.assertions(4);
		expect(
			resolveAlertNavigation({
				id: 'event-modifier:event-modifier-4',
				kind: 'event-modifier',
				modifierId: 'event-modifier-4'
			})
		).toEqual({
			kind: 'destination',
			destination: 'events',
			tab: null,
			focusedFinanceLoanId: null
		});
		expect(
			resolveAlertNavigation({
				id: 'upcomingLoanPayment:loan-7',
				kind: 'upcomingLoanPayment',
				loanId: 'loan-7'
			})
		).toEqual({
			kind: 'destination',
			destination: 'money',
			tab: 'finance',
			focusedFinanceLoanId: 'loan-7'
		});
		expect(
			resolveAlertNavigation({
				id: 'decision:system-notice-1',
				kind: 'decision',
				decisionId: 'system-notice-1'
			})
		).toEqual({
			kind: 'destination',
			destination: 'events',
			tab: null,
			focusedFinanceLoanId: null
		});
		expect(resolveAlertNavigation({ id: 'covenantRisk', kind: 'covenantRisk' })).toEqual({
			kind: 'destination',
			destination: 'money',
			tab: 'finance',
			focusedFinanceLoanId: null
		});
	});

	it('resolves route-targeted logistics alerts to their world route', () => {
		expect.assertions(2);
		expect(
			resolveAlertNavigation({
				id: 'logistics-route-capacity:route-1',
				kind: 'logistics-route-capacity',
				routeId: 'route-1'
			})
		).toEqual({ kind: 'world-route', routeId: 'route-1' });
		expect(
			resolveAlertNavigation({
				id: 'logistics-origin-stock:route-1',
				kind: 'logistics-origin-stock',
				routeId: 'route-1'
			})
		).toEqual({ kind: 'world-route', routeId: 'route-1' });
	});

	it('resolves an event-modifier alert with a routeId to its world route before destination navigation', () => {
		expect.assertions(1);
		expect(
			resolveAlertNavigation({
				id: 'event-modifier:event-modifier-4',
				kind: 'event-modifier',
				modifierId: 'event-modifier-4',
				routeId: 'route-7'
			})
		).toEqual({ kind: 'world-route', routeId: 'route-7' });
	});

	it('marks store and building leads for the live map lookup, and returns null for a route lead without a route', () => {
		expect.assertions(4);
		expect(
			resolveAlertNavigation({
				id: 'store-stock:store-1',
				kind: 'store-stock',
				storeId: 'store-1'
			})
		).toEqual({ kind: 'store' });
		expect(
			resolveAlertNavigation({
				id: 'factory-blocked:factory-1',
				kind: 'factory-blocked',
				buildingId: 'factory-1'
			})
		).toEqual({ kind: 'building', preferredFix: null });
		expect(
			resolveAlertNavigation({
				id: 'industry-warehouse-missing:industry-city',
				kind: 'industry-warehouse-missing',
				buildingId: 'building-1'
			})
		).toEqual({ kind: 'building', preferredFix: 'warehouse' });
		expect(
			resolveAlertNavigation({
				id: 'logistics-origin-stock:route-1',
				kind: 'logistics-origin-stock'
			})
		).toBeNull();
	});

	describe('stock alert destination', () => {
		const affectedStore = storeFixture([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 40 }],
				reorderThreshold: 10,
				targetStock: 50,
				sellingPrice: 5
			},
			{
				productId: 'bottled-water',
				brandId: 'common-ground',
				lots: [],
				reorderThreshold: 10,
				targetStock: 50,
				sellingPrice: 5
			}
		]);

		it('returns null for non-stock alerts', () => {
			expect(
				resolveStockAlertDestination(
					{ id: 'decision:system-notice-1', kind: 'decision', decisionId: 'system-notice-1' },
					gameFixture(affectedStore)
				)
			).toBeNull();
		});

		it('returns null when the stock alert has no storeId', () => {
			expect(
				resolveStockAlertDestination(
					{ id: 'store-stock:x', kind: 'store-stock' },
					gameFixture(affectedStore)
				)
			).toBeNull();
		});

		it('returns null when the alert store no longer exists in the game', () => {
			const renamedStore = { ...affectedStore, id: 'store-2' };
			expect(resolveStockAlertDestination(stockAlert, gameFixture(renamedStore))).toBeNull();
			expect(
				resolveStockAlertDestination(stockAlert, {
					...gameFixture(affectedStore),
					stores: []
				})
			).toBeNull();
		});

		it('returns the full live destination with the OOS-first primary product', () => {
			expect(resolveStockAlertDestination(stockAlert, gameFixture(affectedStore))).toEqual({
				cityId: 'harbor-city',
				tileId: 'harbor-city-1-1',
				storeId: 'store-1',
				productId: 'bottled-water'
			});
		});

		it('derives the product from current game.stores, not alert snapshot data', () => {
			expect.assertions(2);
			const game = gameFixture(affectedStore);
			// Live state moves on after the alert fired: bottled-water recovers
			// and snacks drops out of stock instead.
			game.stores[0]!.products = [
				{ ...game.stores[0]!.products[0]!, lots: [] },
				{ ...game.stores[0]!.products[1]!, lots: [{ receivedDay: 2, quantity: 30 }] }
			];

			const destination = resolveStockAlertDestination(stockAlert, game);
			expect(destination).not.toBeNull();
			expect(destination!.productId).toBe('snacks');
		});

		it('keeps the destination with a null product when nothing is currently affected', () => {
			const recoveredGame = gameFixture(
				storeFixture(
					affectedStore.products.map((product) => ({
						...product,
						lots: [{ receivedDay: 2, quantity: 30 }]
					}))
				)
			);

			expect(resolveStockAlertDestination(stockAlert, recoveredGame)).toEqual({
				cityId: 'harbor-city',
				tileId: 'harbor-city-1-1',
				storeId: 'store-1',
				productId: null
			});
		});

		// HPA-1199 UAT #1: the navigation destination must follow the
		// policy-effective threshold (Par base 40 → Lean 30), not the stored one.
		it('resolves the destination product with the effective inventory policy', () => {
			expect.assertions(2);
			const game = gameFixture(
				storeFixture([
					{
						productId: 'snacks',
						brandId: 'common-ground',
						lots: [{ receivedDay: 1, quantity: 35 }],
						reorderThreshold: 40,
						targetStock: 100,
						sellingPrice: 5
					}
				])
			);

			expect(resolveStockAlertDestination(stockAlert, game)?.productId).toBe('snacks');
			const leanGame = { ...game, policy: { ...game.policy, inventory: 'lean' as const } };
			expect(resolveStockAlertDestination(stockAlert, leanGame)?.productId).toBeNull();
		});

		// Fix round 1: cycle-risk products are actionable destinations, ranked
		// after the Out of stock / Needs import tiers.
		function riskHistoryGame(storeFixtureValue: Store): GameState {
			const game = gameFixture(storeFixtureValue);
			// Seven flat 10-unit sales days cap the cycle at 70.
			return {
				...game,
				reports: Array.from({ length: 7 }, (_, index) => ({
					day: index + 1,
					storeReports: [
						{
							storeId: 'store-1',
							productReports: [{ productId: 'snacks', unitsSold: 10, stockoutLostDemand: 0 }],
							replenishment: null
						}
					]
				})) as GameState['reports']
			};
		}

		it('resolves a risk-only product as the destination without losing healthy-store nulls', () => {
			expect.assertions(2);
			// snacks: 12 on hand above its threshold 10, target 50 under the 70 cap
			// with 12 under the projected need → cycle risk only.
			const riskStore = storeFixture([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 12 }],
					reorderThreshold: 10,
					targetStock: 50,
					sellingPrice: 5
				}
			]);

			expect(resolveStockAlertDestination(stockAlert, riskHistoryGame(riskStore))?.productId).toBe(
				'snacks'
			);
			// The same store without report history stays unaffected: coverage is
			// unverified, never asserted.
			expect(
				resolveStockAlertDestination(stockAlert, gameFixture(riskStore))?.productId
			).toBeNull();
		});

		it('keeps the trouble tiers ahead of cycle risk in the destination ranking', () => {
			expect.assertions(1);
			// bottled-water: out of stock (highest tier); snacks: cycle risk only.
			const mixedStore = storeFixture([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 12 }],
					reorderThreshold: 10,
					targetStock: 50,
					sellingPrice: 5
				},
				{
					productId: 'bottled-water',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 10,
					targetStock: 50,
					sellingPrice: 5
				}
			]);

			expect(resolveStockAlertDestination(stockAlert, riskHistoryGame(mixedStore))?.productId).toBe(
				'bottled-water'
			);
		});
	});
});
