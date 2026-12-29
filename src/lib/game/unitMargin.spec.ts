import { describe, expect, it } from 'vitest';
import { simulateDay } from './simulateDay';
import { createNewGame } from './state';
import type { CompanyPolicy, GameState, ProductId } from './types';
import { getUnitMargin } from './unitMargin';

/** One store selling a single product under the given pricing rule. */
function sellOnly(
	productId: ProductId,
	pricing: CompanyPolicy['pricing'],
	change: { sellingPrice: number; receivedDay?: number; level?: number; day?: number }
): GameState {
	const game = createNewGame('electronics', 292_507);
	const store = game.stores[0]!;
	const base = store.products[0]!;
	return {
		...game,
		day: change.day ?? game.day,
		policy: { ...game.policy, pricing },
		stores: [
			{
				...store,
				level: change.level ?? 1,
				products: [
					{
						...(store.products.find((product) => product.productId === productId) ?? base),
						productId,
						sellingPrice: change.sellingPrice,
						lots: [{ receivedDay: change.receivedDay ?? 1, quantity: 500 }]
					}
				]
			}
		]
	};
}

describe('getUnitMargin', () => {
	it.each([
		['a discount that sells below cost', 'games', 'discount', { sellingPrice: 34 }],
		['a premium', 'games', 'premium', { sellingPrice: 34 }],
		['the bonus of a higher level', 'games', 'standard', { sellingPrice: 34, level: 3 }],
		['a markdown on old stock', 'devices', 'standard', { sellingPrice: 260, day: 20 }]
	] as const)('matches the simulated sales with %s', (_label, productId, pricing, change) => {
		const game = sellOnly(productId, pricing, change);
		const store = game.stores[0]!;
		const report = simulateDay(game).reports.at(-1)!.storeReports[0]!.productReports[0]!;

		expect(report.unitsSold).toBeGreaterThan(0);
		// The report rounds revenue and cost to whole dollars.
		const margin = getUnitMargin(store, store.products[0]!, pricing, game.day);
		expect(Math.abs(margin * report.unitsSold - report.grossMargin)).toBeLessThanOrEqual(1);
	});

	it('is a loss where the pricing rule goes under the cost', () => {
		const game = sellOnly('games', 'discount', { sellingPrice: 34 });
		const store = game.stores[0]!;

		expect(getUnitMargin(store, store.products[0]!, 'discount', 1)).toBeCloseTo(-2.08);
	});
});
