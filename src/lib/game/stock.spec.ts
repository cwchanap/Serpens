import { describe, expect, test, vi } from 'vitest';
import { brandedSellerScore, getBrandDefaultSellingPrice } from './brands';
import { resolveEffectivePolicy, setPolicyOverride } from './policyInheritance';
import { resolveProductMarketDynamics } from './productDynamics';
import { getProductDefinition, PRODUCTS } from './products';
import { createRng, createRngFromState, randomBetween } from './rng';
import { createNewGame } from './state';
import {
	addStoreProductStockLot,
	buildCityDemandPools,
	buildStockStatusContexts,
	calculateStockHealth,
	consumeStoreProductStock,
	createStoreProduct,
	getAffectedStockProductIds,
	getEffectiveStockLevels,
	getMaxStoredBaseForEffectiveTargetCap,
	getPolicyAdjustedCityProductDemand,
	getPolicyDemandMultiplier,
	getStoreProductStock,
	getStoreProductStatus,
	initializeStoreProducts,
	sellerPolicyDemand,
	simulateProductSalesForCity as simulateProductSalesForCityWithPolicies,
	summarizeStockTrouble,
	updateStoreProduct,
	type EffectivePolicyByStoreId
} from './stock';
import type { CompanyPolicy, GameState, ProductId, StoreProduct, StoreProductPatch } from './types';

function withOneStoreProducts(products: StoreProduct[]): GameState {
	const game = createNewGame('convenience', 20260508);

	return {
		...game,
		stores: [
			{
				...game.stores[0]!,
				products: products.map((product) => ({ ...product }))
			}
		]
	};
}

function createEqualSellerGame(storeIds: string[]): GameState {
	const game = createNewGame('convenience', 20260508);
	const baseStore: GameState['stores'][number] = {
		...game.stores[0]!,
		products: [
			{
				productId: 'bottled-water',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 100 }],
				reorderThreshold: 10,
				targetStock: 100,
				sellingPrice: 3
			}
		]
	};

	return {
		...game,
		// Rivals are irrelevant to these seller-split mechanics; dropping them
		// keeps the expected values independent of rival-generation calibration.
		competitors: [],
		stores: storeIds.map((id) => ({
			...baseStore,
			id,
			name: id,
			tileId: `${id}-tile`
		}))
	};
}

function equalSellerCapacity(game: GameState): Map<string, number> {
	return new Map(game.stores.map((store) => [store.id, 100]));
}

function effectivePolicyMap(game: GameState): EffectivePolicyByStoreId {
	return new Map(
		game.stores.map((store) => [
			store.id,
			resolveEffectivePolicy(game, { kind: 'store', storeId: store.id }).values
		])
	);
}

type SalesInput = Parameters<typeof simulateProductSalesForCityWithPolicies>[0];

function simulateProductSalesForCity(
	input: Omit<SalesInput, 'effectivePolicyByStoreId'> &
		Partial<Pick<SalesInput, 'effectivePolicyByStoreId'>>
): ReturnType<typeof simulateProductSalesForCityWithPolicies> {
	return simulateProductSalesForCityWithPolicies({
		...input,
		effectivePolicyByStoreId: input.effectivePolicyByStoreId ?? effectivePolicyMap(input.game)
	});
}

describe('stock rules', () => {
	test('derives FIFO stock totals, consumes oldest lots, and removes empty lots', () => {
		expect.assertions(4);
		const product: StoreProduct = {
			productId: 'snacks',
			brandId: 'common-ground',
			lots: [
				{ receivedDay: 1, quantity: 5 },
				{ receivedDay: 3, quantity: 7 }
			],
			reorderThreshold: 2,
			targetStock: 20,
			sellingPrice: 5
		};

		const consumed = consumeStoreProductStock(product, 6);

		expect(getStoreProductStock(product)).toBe(12);
		expect(consumed.lots).toEqual([{ receivedDay: 3, quantity: 6 }]);
		expect(getStoreProductStock(consumed)).toBe(6);
		expect(product.lots).toEqual([
			{ receivedDay: 1, quantity: 5 },
			{ receivedDay: 3, quantity: 7 }
		]);
	});

	test('adds a lot without sharing the lot array or lot object', () => {
		expect.assertions(3);
		const product: StoreProduct = {
			productId: 'snacks',
			brandId: 'common-ground',
			lots: [{ receivedDay: 1, quantity: 4 }],
			reorderThreshold: 2,
			targetStock: 20,
			sellingPrice: 5
		};
		const added = addStoreProductStockLot(product, { receivedDay: 7, quantity: 8 });

		expect(added.lots).toEqual([
			{ receivedDay: 1, quantity: 4 },
			{ receivedDay: 7, quantity: 8 }
		]);
		expect(added.lots).not.toBe(product.lots);
		added.lots[0]!.quantity = 99;
		expect(product.lots[0]!.quantity).toBe(4);
	});

	test('merges lots received on the same day into one lot', () => {
		expect.assertions(3);
		const product: StoreProduct = {
			productId: 'snacks',
			brandId: 'common-ground',
			lots: [
				{ receivedDay: 1, quantity: 4 },
				{ receivedDay: 7, quantity: 6 }
			],
			reorderThreshold: 2,
			targetStock: 40,
			sellingPrice: 5
		};
		const merged = addStoreProductStockLot(product, { receivedDay: 7, quantity: 8 });

		expect(merged.lots).toEqual([
			{ receivedDay: 1, quantity: 4 },
			{ receivedDay: 7, quantity: 14 }
		]);
		expect(getStoreProductStock(merged)).toBe(18);
		expect(product.lots[1]!.quantity).toBe(6);
	});

	test('caps a lot addition to keep total stock within the safe-integer range', () => {
		expect.assertions(2);
		const product: StoreProduct = {
			productId: 'snacks',
			brandId: 'common-ground',
			lots: [{ receivedDay: 1, quantity: Number.MAX_SAFE_INTEGER - 10 }],
			reorderThreshold: 2,
			targetStock: Number.MAX_SAFE_INTEGER - 1,
			sellingPrice: 5
		};
		// Adding 20 units would push the total to MAX_SAFE_INTEGER + 10.
		// The lot must be capped so the total stays at MAX_SAFE_INTEGER.
		const capped = addStoreProductStockLot(product, { receivedDay: 7, quantity: 20 });

		expect(getStoreProductStock(capped)).toBe(Number.MAX_SAFE_INTEGER);
		expect(capped.lots).toEqual([
			{ receivedDay: 1, quantity: Number.MAX_SAFE_INTEGER - 10 },
			{ receivedDay: 7, quantity: 10 }
		]);
	});

	test('does not add a lot when total stock is already at the safe-integer limit', () => {
		expect.assertions(2);
		const product: StoreProduct = {
			productId: 'snacks',
			brandId: 'common-ground',
			lots: [{ receivedDay: 1, quantity: Number.MAX_SAFE_INTEGER }],
			reorderThreshold: 2,
			targetStock: Number.MAX_SAFE_INTEGER - 1,
			sellingPrice: 5
		};
		const capped = addStoreProductStockLot(product, { receivedDay: 7, quantity: 5 });

		expect(getStoreProductStock(capped)).toBe(Number.MAX_SAFE_INTEGER);
		expect(capped.lots).toEqual([{ receivedDay: 1, quantity: Number.MAX_SAFE_INTEGER }]);
	});

	test('initializes a single product at level 1', () => {
		expect.assertions(3);
		// Founding breadth 2 since HPA-502 Step 4 round 2.
		const products = initializeStoreProducts('convenience');

		expect(products.map((product) => product.productId)).toEqual(['bottled-water', 'snacks']);
		expect(products[0]!.brandId).toBe('common-ground');
		expect(products[0]!.sellingPrice).toBe(6);
	});

	test('createStoreProduct defaults receivedDay to 1 when omitted', () => {
		expect.assertions(3);
		const product = createStoreProduct('bottled-water');

		expect(product.lots).toEqual([{ receivedDay: 1, quantity: expect.any(Number) }]);
		expect(product.productId).toBe('bottled-water');
		expect(product.brandId).toBe('common-ground');
	});

	test('writes the new brand default price once on a brand switch and leaves later manual prices untouched', () => {
		expect.assertions(7);
		const game = withOneStoreProducts([createStoreProduct('apparel')]);

		const branded = updateStoreProduct(game, 'store-1', 'apparel', {
			brandId: 'northstar-select'
		});
		const brandedProduct = branded.stores[0]!.products[0]!;
		expect(brandedProduct.brandId).toBe('northstar-select');
		// A brand switch without an explicit price writes the new brand default
		// once (northstar-select default = 45) instead of preserving the prior
		// shelf price.
		expect(brandedProduct.sellingPrice).toBe(
			getBrandDefaultSellingPrice(getProductDefinition('apparel'), 'northstar-select')
		);

		const priceEdited = updateStoreProduct(branded, 'store-1', 'apparel', {
			sellingPrice: 39
		});
		const priceEditedProduct = priceEdited.stores[0]!.products[0]!;
		expect(priceEditedProduct.brandId).toBe('northstar-select');
		expect(priceEditedProduct.sellingPrice).toBe(39);
		// Editing the price alone neither reapplies the brand multiplier nor
		// resets to the brand's default price.
		expect(priceEditedProduct.sellingPrice).not.toBe(
			getBrandDefaultSellingPrice(getProductDefinition('apparel'), 'northstar-select')
		);

		const explicitlyPriced = updateStoreProduct(priceEdited, 'store-1', 'apparel', {
			brandId: 'common-ground',
			sellingPrice: 51
		});
		const explicitlyPricedProduct = explicitlyPriced.stores[0]!.products[0]!;
		expect(explicitlyPricedProduct.brandId).toBe('common-ground');
		expect(explicitlyPricedProduct.sellingPrice).toBe(51);
	});

	test('rejects a brand that does not support the product family without changing the game', () => {
		expect.assertions(3);
		const game = withOneStoreProducts([createStoreProduct('bottled-water')]);

		const updated = updateStoreProduct(game, 'store-1', 'bottled-water', {
			brandId: 'northstar-select'
		});

		expect(updated).toBe(game);
		expect(updated.stores[0]!.products[0]!.brandId).toBe('common-ground');
		expect(updated.stores[0]!.products[0]!.sellingPrice).toBe(6);
	});

	test('applies non-brand edits and heals a missing brand identity through the product default', () => {
		expect.assertions(3);
		const game = withOneStoreProducts([createStoreProduct('snacks')]);
		const malformedGame = {
			...game,
			stores: game.stores.map((store) => ({
				...store,
				products: store.products.map((product) => {
					const malformedProduct = { ...product };
					Reflect.deleteProperty(malformedProduct, 'brandId');
					return malformedProduct;
				})
			}))
		} as unknown as GameState;

		const updated = updateStoreProduct(malformedGame, 'store-1', 'snacks', {
			sellingPrice: 7
		});

		expect(updated).not.toBe(malformedGame);
		expect(updated.stores[0]!.products[0]!.brandId).toBe('common-ground');
		expect(updated.stores[0]!.products[0]!.sellingPrice).toBe(7);
	});

	test('heals a missing brand identity without resetting an existing shelf price when no price is supplied', () => {
		expect.assertions(3);
		const game = withOneStoreProducts([createStoreProduct('snacks')]);
		// Pin a custom shelf price and strip the brand so the patch must repair
		// the brand via the product default without touching the price.
		const customPrice = 42;
		const malformedGame = {
			...game,
			stores: game.stores.map((store) => ({
				...store,
				products: store.products.map((product) => ({
					...product,
					sellingPrice: customPrice,
					brandId: undefined
				}))
			}))
		} as unknown as GameState;

		const updated = updateStoreProduct(malformedGame, 'store-1', 'snacks', {
			reorderThreshold: 9
		});

		expect(updated.stores[0]!.products[0]!.brandId).toBe('common-ground');
		expect(updated.stores[0]!.products[0]!.sellingPrice).toBe(customPrice);
		expect(updated.stores[0]!.products[0]!.reorderThreshold).toBe(9);
	});

	test('initializes unlocked categories for a given level', () => {
		expect.assertions(3);
		// Founding breadth 2 since HPA-502 Step 4 round 2: the whole unlock curve
		// shifts one category up (L4:3, L7:4, L10:5).
		expect(initializeStoreProducts('convenience', 4).map((p) => p.productId)).toEqual([
			'bottled-water',
			'snacks',
			'soft-drinks'
		]);
		expect(initializeStoreProducts('convenience', 7).map((p) => p.productId)).toEqual([
			'bottled-water',
			'snacks',
			'soft-drinks',
			'essentials'
		]);
		expect(initializeStoreProducts('convenience', 10).map((p) => p.productId)).toEqual([
			'bottled-water',
			'snacks',
			'soft-drinks',
			'essentials',
			'household'
		]);
	});

	test('updates a store product immutably and clamps numeric input', () => {
		expect.assertions(10);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		const updated = updateStoreProduct(game, 'store-1', 'snacks', {
			sellingPrice: -4,
			reorderThreshold: 40,
			targetStock: 35
		});
		const product = updated.stores[0]!.products[0]!;

		expect(updated).not.toBe(game);
		expect(updated.stores[0]).not.toBe(game.stores[0]);
		expect(product.sellingPrice).toBe(1);
		expect(product.reorderThreshold).toBe(40);
		expect(product.targetStock).toBe(40);
		expect(updated.stores[0]!.stockHealth).toBe(calculateStockHealth(updated.stores[0]!.products));
		expect(game.stores[0]!.products[0]!.sellingPrice).toBe(5);
		expect(game.stores[0]!.stockHealth).not.toBe(updated.stores[0]!.stockHealth);
		expect(product.lots).not.toBe(game.stores[0]!.products[0]!.lots);
		product.lots[0]!.quantity = 99;
		expect(game.stores[0]!.products[0]!.lots[0]!.quantity).toBe(8);
	});

	test.each([
		['negative', -1],
		['fractional', 12.5],
		['exact max', Number.MAX_SAFE_INTEGER],
		['unsafe', Number.MAX_SAFE_INTEGER + 1]
	] as const)('keeps the existing targetStock for %s input', (_label, targetStock) => {
		expect.assertions(1);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		const updated = updateStoreProduct(game, 'store-1', 'snacks', { targetStock });

		expect(updated.stores[0]!.products[0]!.targetStock).toBe(30);
	});

	test('accepts zero and the largest targetStock that can advance safely', () => {
		expect.assertions(2);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 0,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		const zero = updateStoreProduct(game, 'store-1', 'snacks', {
			targetStock: 0
		});
		const largest = updateStoreProduct(game, 'store-1', 'snacks', {
			targetStock: Number.MAX_SAFE_INTEGER - 1
		});

		expect(zero.stores[0]!.products[0]!.targetStock).toBe(0);
		expect(largest.stores[0]!.products[0]!.targetStock).toBe(Number.MAX_SAFE_INTEGER - 1);
	});

	test('preserves decimal reorderThreshold with an integer targetStock', () => {
		expect.assertions(2);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		const updated = updateStoreProduct(game, 'store-1', 'snacks', {
			reorderThreshold: 12.5,
			targetStock: 30
		});
		const product = updated.stores[0]!.products[0]!;

		expect(product.reorderThreshold).toBe(12.5);
		expect(product.targetStock).toBe(30);
	});

	test('requires a catalog ProductId for product edits', () => {
		expect.assertions(2);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);
		const productId: ProductId = 'snacks';
		const updated = updateStoreProduct(game, 'store-1', productId, { sellingPrice: 7 });
		expect(updated.stores[0]!.products[0]!.sellingPrice).toBe(7);

		const arbitraryProductId: string = 'snacks';
		const invalidProductUpdate = (): GameState => {
			// @ts-expect-error Product edits must not accept arbitrary strings.
			return updateStoreProduct(game, 'store-1', arbitraryProductId, {});
		};
		expect(invalidProductUpdate).toBeTypeOf('function');
	});

	test('keeps existing values when product updates receive non-finite numbers', () => {
		expect.assertions(4);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		const updated = updateStoreProduct(game, 'store-1', 'snacks', {
			sellingPrice: Number.NaN,
			reorderThreshold: Number.POSITIVE_INFINITY,
			targetStock: Number.NEGATIVE_INFINITY
		});
		const product = updated.stores[0]!.products[0]!;

		expect(product.sellingPrice).toBe(5);
		expect(product.reorderThreshold).toBe(12);
		expect(product.targetStock).toBe(30);
		expect(updated).not.toBe(game);
	});

	test('returns the original game for missing store or product updates', () => {
		expect.assertions(2);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		expect(updateStoreProduct(game, 'missing-store', 'snacks', { sellingPrice: 6 })).toBe(game);
		expect(updateStoreProduct(game, 'store-1', 'soft-drinks', { sellingPrice: 6 })).toBe(game);
	});

	test('describes stock status from current threshold and stock', () => {
		expect.assertions(3);

		expect(getStoreProductStatus({ lots: [], reorderThreshold: 10 })).toBe('Out of stock');
		expect(
			getStoreProductStatus({ lots: [{ receivedDay: 1, quantity: 9 }], reorderThreshold: 10 })
		).toBe('Needs import');
		expect(
			getStoreProductStatus({ lots: [{ receivedDay: 1, quantity: 10 }], reorderThreshold: 10 })
		).toBe('Healthy');
	});

	// HPA-1199 UAT #1: status helpers accept an optional effective-levels
	// context; omitted stays exactly the stored Par base.
	test('store status follows effective levels when a context is provided', () => {
		expect.assertions(4);
		const product = { lots: [{ receivedDay: 1, quantity: 35 }], reorderThreshold: 40 };

		expect(getStoreProductStatus(product)).toBe('Needs import');
		expect(
			getStoreProductStatus(product, { effectiveLevels: { reorderThreshold: 30, targetStock: 75 } })
		).toBe('Healthy');
		// Strictly below: exactly at the effective threshold stays Healthy.
		expect(
			getStoreProductStatus(
				{ lots: [{ receivedDay: 1, quantity: 30 }], reorderThreshold: 40 },
				{ effectiveLevels: { reorderThreshold: 30, targetStock: 75 } }
			)
		).toBe('Healthy');
		// An empty context is the stored Par base.
		expect(getStoreProductStatus(product, {})).toBe('Needs import');
	});

	// HPA-1199 UAT #2 (task 7): the closed status union grows a contextual
	// 'At risk' tier, precomputed by the stock recovery read model and passed
	// through the optional context. Priority: Out of stock > Needs import >
	// At risk > Healthy.
	test('flags At risk only from a precomputed risk context, below the other trouble tiers', () => {
		expect.assertions(6);
		const aboveThreshold = { lots: [{ receivedDay: 1, quantity: 12 }], reorderThreshold: 10 };

		// No risk flag in the context stays Healthy even above the threshold.
		expect(getStoreProductStatus(aboveThreshold)).toBe('Healthy');
		expect(getStoreProductStatus(aboveThreshold, { atRisk: false })).toBe('Healthy');
		expect(getStoreProductStatus(aboveThreshold, { atRisk: true })).toBe('At risk');

		// Priority: out-of-stock and needs-import outrank the cycle risk.
		expect(getStoreProductStatus({ lots: [], reorderThreshold: 10 }, { atRisk: true })).toBe(
			'Out of stock'
		);
		expect(
			getStoreProductStatus(
				{ lots: [{ receivedDay: 1, quantity: 9 }], reorderThreshold: 10 },
				{ atRisk: true }
			)
		).toBe('Needs import');
		// Exactly at the threshold is not Needs import, so the risk surfaces.
		expect(
			getStoreProductStatus(
				{ lots: [{ receivedDay: 1, quantity: 10 }], reorderThreshold: 10 },
				{ atRisk: true }
			)
		).toBe('At risk');
	});

	// Fix round 1: a risk-only product IS actionable stock trouble — the
	// alert, navigation, and summary must see it — but it always ranks AFTER
	// Out of stock and Needs import and is described as at risk, never
	// out-of-stock.
	test('At risk products are affected: ids and summaries rank them below the trouble tiers', () => {
		expect.assertions(5);
		const atRiskOnly = [
			{
				productId: 'snacks' as const,
				lots: [{ receivedDay: 1, quantity: 12 }],
				reorderThreshold: 10
			}
		];
		const contexts = new Map([['snacks' as const, { atRisk: true }]]);

		expect(getAffectedStockProductIds(atRiskOnly, contexts)).toEqual(['snacks']);
		expect(summarizeStockTrouble(atRiskOnly, contexts)).toBe('1 product at risk');
		// A product below its threshold stays Needs import (the higher tier)
		// even when the recovery model also flags cycle risk.
		const belowThresholdAtRisk = [
			{
				productId: 'snacks' as const,
				lots: [{ receivedDay: 1, quantity: 5 }],
				reorderThreshold: 10
			}
		];
		expect(getAffectedStockProductIds(belowThresholdAtRisk, contexts)).toEqual(['snacks']);
		// Ordering: Out of stock > Needs import > At risk, store order within
		// each tier; the summary never describes at-risk as out-of-stock.
		const mixed = [
			{ productId: 'soft-drinks' as const, lots: [], reorderThreshold: 10 },
			{
				productId: 'snacks' as const,
				lots: [{ receivedDay: 1, quantity: 12 }],
				reorderThreshold: 10
			},
			{
				productId: 'essentials' as const,
				lots: [{ receivedDay: 1, quantity: 4 }],
				reorderThreshold: 10
			}
		];
		const mixedContexts = new Map([
			['soft-drinks' as const, { atRisk: true }],
			['snacks' as const, { atRisk: true }]
		]);
		expect(getAffectedStockProductIds(mixed, mixedContexts)).toEqual([
			'soft-drinks',
			'essentials',
			'snacks'
		]);
		expect(summarizeStockTrouble(mixed, mixedContexts)).toBe(
			'1 product out of stock, 1 product needs import, 1 product at risk'
		);
	});

	test('calculates stock health from product stock ratios', () => {
		expect.assertions(4);

		expect(calculateStockHealth([])).toBe(100);
		expect(
			calculateStockHealth([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 50 }],
					reorderThreshold: 20,
					targetStock: 100,
					sellingPrice: 5
				},
				{
					productId: 'soft-drinks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 20,
					targetStock: 100,
					sellingPrice: 4
				}
			])
		).toBe(75);
		expect(
			calculateStockHealth([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 125 }],
					reorderThreshold: 20,
					targetStock: 100,
					sellingPrice: 5
				}
			])
		).toBe(100);
		expect(
			calculateStockHealth([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 20,
					targetStock: 100,
					sellingPrice: 5
				}
			])
		).toBe(0);
	});

	test('builds policy-free city-wide demand pools from city demand and product weights', () => {
		expect.assertions(3);
		const game = createNewGame('convenience', 20260508);
		const pools = buildCityDemandPools(game, game.cities[0]!);
		const changedPolicyGame = {
			...game,
			policy: { ...game.policy, marketing: 'promotions', pricing: 'premium' as const }
		};
		const changedPolicyPools = buildCityDemandPools(changedPolicyGame, game.cities[0]!);

		expect(pools['bottled-water']!).toBeGreaterThan(0);
		expect(pools['soft-drinks']).toBeUndefined();
		expect(changedPolicyPools).toEqual(pools);
	});

	test('grocery produce pressure wastes old lots while newer stock remains sellable', () => {
		expect.assertions(4);
		const base = createNewGame('grocery', 20260817);
		const store: GameState['stores'][number] = {
			...base.stores[0]!,
			products: [
				{
					productId: 'produce' as const,
					brandId: 'common-ground',
					lots: [
						{ receivedDay: 1, quantity: 4 },
						{ receivedDay: 2, quantity: 1_000 }
					],
					reorderThreshold: 1,
					targetStock: 100,
					sellingPrice: 4
				}
			]
		};
		const result = simulateProductSalesForCity({
			game: { ...base, day: 11, stores: [store] },
			city: base.cities[0]!,
			rng: createRng(7),
			storeCapacity: new Map([[store.id, 100]])
		});
		const product = result.stores[0]!.products[0]!;
		const report = result.productReports.get(store.id)?.[0];
		if (!report) throw new Error('expected produce sales report');

		expect(product.lots[0]?.receivedDay).toBe(2);
		expect(getStoreProductStock(product)).toBeGreaterThan(0);
		expect(report).toMatchObject({
			wasteUnits: 4,
			// Produce importCost is 1 since HPA-502 Step 4 round 2 (was 2).
			wasteValue: 4,
			oldestSellableAgeDays: 9
		});
		expect(report.endingStock).toBeGreaterThan(0);
	});

	test('applies trend to the sales pool once while leaving the baseline demand pool stable', () => {
		expect.assertions(2);
		const base = createNewGame('boutique', 20260818);
		const store: GameState['stores'][number] = {
			...base.stores[0]!,
			products: [
				{
					productId: 'apparel' as const,
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 500 }],
					reorderThreshold: 1,
					targetStock: 500,
					sellingPrice: 38
				}
			]
		};
		const daySeven = { ...base, day: 7, stores: [store] };
		const dayFourteen = { ...base, day: 14, stores: [store] };
		const baselineSeven = buildCityDemandPools(daySeven, base.cities[0]!);
		const baselineFourteen = buildCityDemandPools(dayFourteen, base.cities[0]!);
		const salesSeven = simulateProductSalesForCity({
			game: daySeven,
			city: base.cities[0]!,
			rng: createRng(11),
			storeCapacity: new Map([[store.id, 500]])
		});
		const salesFourteen = simulateProductSalesForCity({
			game: dayFourteen,
			city: base.cities[0]!,
			rng: createRng(11),
			storeCapacity: new Map([[store.id, 500]])
		});

		expect(baselineSeven).toEqual(baselineFourteen);
		expect(salesFourteen.initialDemand.apparel).toBeGreaterThan(
			salesSeven.initialDemand.apparel ?? 0
		);
	});

	test('electronics devices show obsolescence and markdown without changing configured price or demand', () => {
		expect.assertions(8);
		const base = createNewGame('electronics', 20260819);
		const createStore = (receivedDay: number): GameState['stores'][number] => ({
			...base.stores[0]!,
			products: [
				{
					productId: 'devices' as const,
					brandId: 'common-ground',
					lots: [{ receivedDay, quantity: 500 }],
					reorderThreshold: 1,
					targetStock: 500,
					sellingPrice: 240
				}
			]
		});
		const freshStore = createStore(15);
		const agedStore = createStore(1);
		const fresh = simulateProductSalesForCity({
			game: { ...base, day: 15, stores: [freshStore] },
			city: base.cities[0]!,
			rng: createRng(13),
			storeCapacity: new Map([[freshStore.id, 500]])
		});
		const aged = simulateProductSalesForCity({
			game: { ...base, day: 15, stores: [agedStore] },
			city: base.cities[0]!,
			rng: createRng(13),
			storeCapacity: new Map([[agedStore.id, 500]])
		});
		const obsoleteStore = createStore(1);
		const obsolete = simulateProductSalesForCity({
			game: { ...base, day: 28, stores: [obsoleteStore] },
			city: base.cities[0]!,
			rng: createRng(13),
			storeCapacity: new Map([[obsoleteStore.id, 500]])
		});
		const freshReport = fresh.productReports.get(freshStore.id)?.[0];
		const agedReport = aged.productReports.get(agedStore.id)?.[0];
		const obsoleteReport = obsolete.productReports.get(obsoleteStore.id)?.[0];
		if (!freshReport || !agedReport || !obsoleteReport) {
			throw new Error('expected device sales reports');
		}

		expect(agedReport.baseSellingPrice).toBe(240);
		expect(agedReport.effectiveSellingPrice).toBe(204);
		expect(agedReport.unitsSold).toBe(freshReport.unitsSold);
		expect(agedReport.revenue).toBeLessThan(freshReport.revenue);
		expect(agedReport.markdownAmount).toBeGreaterThan(0);
		expect(aged.stores[0]!.products[0]!.sellingPrice).toBe(240);
		expect(obsoleteReport.obsolescenceMultiplier).toBeLessThan(1);
		expect(obsoleteReport.markdownAmount).toBeGreaterThan(0);
	});

	test('convenience beverage pressure attributes only stock-serviceable demand to stockout', () => {
		expect.assertions(2);
		const base = createNewGame('convenience', 20260820);
		const store: GameState['stores'][number] = {
			...base.stores[0]!,
			products: [
				{
					productId: 'bottled-water' as const,
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 1,
					targetStock: 100,
					sellingPrice: 3
				}
			]
		};
		const noCapacity = simulateProductSalesForCity({
			game: { ...base, stores: [store] },
			city: base.cities[0]!,
			rng: createRng(17),
			storeCapacity: new Map([[store.id, 0]])
		});
		const capacity = simulateProductSalesForCity({
			game: { ...base, stores: [store] },
			city: base.cities[0]!,
			rng: createRng(17),
			storeCapacity: new Map([[store.id, 100]])
		});

		expect(noCapacity.productReports.get(store.id)?.[0]?.stockoutLostDemand).toBe(0);
		expect(capacity.productReports.get(store.id)?.[0]?.stockoutLostDemand).toBeGreaterThan(0);
	});

	test('boutique reputation sensitivity changes apparel seller share', () => {
		expect.assertions(2);
		const base = createNewGame('boutique', 20260823);
		const createSeller = (id: string, reputation: number): GameState['stores'][number] => ({
			...base.stores[0]!,
			id,
			name: id,
			reputation,
			products: [
				{
					productId: 'apparel' as const,
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 500 }],
					reorderThreshold: 1,
					targetStock: 500,
					sellingPrice: 38
				}
			]
		});
		const lowReputation = createSeller('boutique-low', 20);
		const highReputation = createSeller('boutique-high', 90);
		const result = simulateProductSalesForCity({
			game: { ...base, day: 7, stores: [lowReputation, highReputation] },
			city: base.cities[0]!,
			rng: createRng(23),
			storeCapacity: new Map([
				[lowReputation.id, 500],
				[highReputation.id, 500]
			])
		});
		const lowReport = result.productReports.get(lowReputation.id)?.[0];
		const highReport = result.productReports.get(highReputation.id)?.[0];
		if (!lowReport || !highReport) throw new Error('expected boutique seller reports');

		expect(highReport.unitsSold).toBeGreaterThan(lowReport.unitsSold);
		expect(highReport.unitsSold / (highReport.unitsSold + lowReport.unitsSold)).toBeGreaterThan(
			0.7
		);
	});

	test('applies retail city demand multipliers to city demand pools', () => {
		expect.assertions(5);
		const game = createNewGame('electronics', 20260508);
		const campusCity = {
			...game.cities[0]!,
			id: 'campus-junction',
			name: 'Campus Junction',
			tiles: game.cities[0]!.tiles.map((tile) => ({
				...tile,
				id: tile.id.replace('harbor-city', 'campus-junction'),
				cityId: 'campus-junction'
			}))
		};
		expect(campusCity.id).toContain('campus-junction');
		expect(campusCity.tiles.every((t) => t.cityId === 'campus-junction')).toBe(true);

		const campusGame: GameState = {
			...game,
			cities: [campusCity],
			activeCityId: 'campus-junction',
			stores: game.stores.map((store) => ({
				...store,
				cityId: 'campus-junction',
				tileId: store.tileId.replace('harbor-city', 'campus-junction')
			}))
		};
		expect(campusGame.stores.every((s) => s.tileId.includes('campus-junction'))).toBe(true);

		const harborPools = buildCityDemandPools(game, game.cities[0]!);
		const campusPools = buildCityDemandPools(campusGame, campusCity);

		expect(campusPools.games).toBeGreaterThan(harborPools.games ?? 0);
		expect(campusPools.devices).toBeUndefined();
	});

	test('shared city demand is consumed across stores selling the same category', () => {
		expect.assertions(4);
		const game = createNewGame('convenience', 20260508);
		const firstStore: GameState['stores'][number] = {
			...game.stores[0]!,
			stockHealth: 100,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		};
		const secondStore: GameState['stores'][number] = {
			...firstStore,
			id: 'store-2',
			name: 'Second Store',
			tileId: 'store-2-tile'
		};
		const result = simulateProductSalesForCity({
			game: { ...game, stores: [firstStore, secondStore] },
			city: game.cities[0]!,
			rng: createRng(5),
			storeCapacity: new Map([
				[firstStore.id, 100],
				[secondStore.id, 100]
			])
		});
		const sold = [...result.productReports.values()]
			.flat()
			.reduce((sum, report) => sum + report.unitsSold, 0);

		expect(result.productReports.get(firstStore.id)?.[0]?.unitsSold).toBeGreaterThan(0);
		expect(result.productReports.get(secondStore.id)?.[0]?.unitsSold).toBeGreaterThan(0);
		expect(sold).toBeGreaterThan(0);
		expect(result.remainingDemand.snacks).toBe(
			Math.max(0, (result.initialDemand.snacks ?? 0) - sold)
		);
	});

	test('applies current rival market share before allocating live product demand', () => {
		expect.assertions(2);
		const generated = createNewGame('convenience', 20260820);
		const base = {
			...generated,
			competitors: generated.competitors.map((competitor) => ({
				...competitor,
				archetypeId: 'convenience' as const,
				productFocus: ['beverages' as const],
				brandIds: ['common-ground' as const]
			}))
		};
		const policies = effectivePolicyMap(base);
		const withRivals = simulateProductSalesForCity({
			game: base,
			city: base.cities[0]!,
			rng: createRng(31),
			storeCapacity: new Map([[base.stores[0]!.id, 10_000]]),
			effectivePolicyByStoreId: policies
		});
		const rivalMarket = withRivals.marketReports[0]!;

		expect(rivalMarket.playerShare).toBeLessThan(1);
		expect(rivalMarket.playerDemandPool).toBeLessThan(rivalMarket.cityDemandPool);
	});

	test('reports a non-null player share delta when a prior market report exists', () => {
		expect.assertions(2);
		const generated = createNewGame('convenience', 20260820);
		const base = {
			...generated,
			competitors: generated.competitors.map((competitor) => ({
				...competitor,
				archetypeId: 'convenience' as const,
				productFocus: ['beverages' as const],
				brandIds: ['common-ground' as const]
			}))
		};
		const priorMarketReports = base.stores[0]!.products.map((product) => ({
			cityId: 'harbor-city' as const,
			productId: product.productId,
			cityDemandPool: 100,
			playerDemandPool: 50,
			playerShare: 0.5,
			playerShareDelta: null,
			playerAttractionScore: 80,
			competitors: []
		}));
		const withPrior = {
			...base,
			reports: [{ marketReports: priorMarketReports } as unknown as GameState['reports'][number]]
		};
		const policies = effectivePolicyMap(withPrior);
		const result = simulateProductSalesForCity({
			game: withPrior,
			city: withPrior.cities[0]!,
			rng: createRng(31),
			storeCapacity: new Map([[withPrior.stores[0]!.id, 10_000]]),
			effectivePolicyByStoreId: policies
		});

		expect(result.marketReports.length).toBeGreaterThan(0);
		expect(result.marketReports.every((report) => report.playerShareDelta !== null)).toBe(true);
	});

	test('applies selected brand demand and unit cost while keeping the configured selling price', () => {
		expect.assertions(8);
		const base = createNewGame('convenience', 20260820);
		const makeStore = (brandId: StoreProduct['brandId']) => ({
			...base.stores[0]!,
			products: [
				{
					productId: 'snacks' as const,
					brandId,
					lots: [{ receivedDay: 1, quantity: 10_000 }],
					reorderThreshold: 10,
					targetStock: 10_000,
					sellingPrice: 5
				}
			]
		});
		const commonStore = makeStore('common-ground');
		const budgetStore = makeStore('budget-bay');
		const common = simulateProductSalesForCity({
			game: { ...base, stores: [commonStore] },
			city: base.cities[0]!,
			rng: createRng(31),
			storeCapacity: new Map([[commonStore.id, 10_000]])
		});
		const budget = simulateProductSalesForCity({
			game: { ...base, stores: [budgetStore] },
			city: base.cities[0]!,
			rng: createRng(31),
			storeCapacity: new Map([[budgetStore.id, 10_000]])
		});
		const commonReport = common.productReports.get(commonStore.id)?.[0];
		const budgetReport = budget.productReports.get(budgetStore.id)?.[0];
		if (!commonReport || !budgetReport) throw new Error('expected branded sales reports');

		expect(budgetReport.brandId).toBe('budget-bay');
		expect(budgetReport.unitsSold).toBeGreaterThan(commonReport.unitsSold);
		// Snacks importCost is 2 since HPA-502 Step 4 round 2 (was 3).
		expect(commonReport.importCost).toBe(2);
		expect(budgetReport.importCost).toBe(1.68);
		expect(commonReport.costOfGoods).toBe(Math.round(commonReport.unitsSold * 2));
		expect(budgetReport.costOfGoods).toBe(Math.round(budgetReport.unitsSold * 1.68));
		expect(budgetReport.baseSellingPrice).toBe(5);
		expect(budgetReport.effectiveSellingPrice).toBe(5);
	});

	test('allows independent seller demand above the raw trend pool without changing canonical order', () => {
		expect.assertions(7);
		const makeHighStock = (game: GameState): GameState => ({
			...game,
			stores: game.stores.map((store) => ({
				...store,
				products: store.products.map((product) => ({
					...product,
					lots: [{ receivedDay: 1, quantity: 10_000 }],
					targetStock: 10_000
				}))
			}))
		});
		const run = (storeIds: string[]) => {
			const game = makeHighStock(createEqualSellerGame(storeIds));
			const rng = createRng(5);
			const result = simulateProductSalesForCity({
				game,
				city: game.cities[0]!,
				rng,
				storeCapacity: new Map(game.stores.map((store) => [store.id, 10_000])),
				effectivePolicyByStoreId: effectivePolicyMap(game)
			});
			return { game, result, rngState: rng.getState() };
		};

		const ascending = run(['store-a', 'store-z']);
		const descending = run(['store-z', 'store-a']);
		const rawTrendPool = buildCityDemandPools(ascending.game, ascending.game.cities[0]!)[
			'bottled-water'
		]!;
		const sellerProduct = ascending.game.stores[0]!.products[0]!;
		const productDefinition = getProductDefinition(sellerProduct.productId);
		const marketDynamics = resolveProductMarketDynamics({
			product: sellerProduct,
			definition: productDefinition,
			day: ascending.game.day
		});
		const priceRatio =
			sellerProduct.sellingPrice / Math.max(1, productDefinition.defaultSellingPrice);
		const priceMultiplier = Math.max(
			0.18,
			Math.min(1.35, 1 - (priceRatio - 1) * productDefinition.priceSensitivity)
		);
		const desiredRng = createRng(5);
		const desiredUnits = [0, 1].map(() =>
			Math.round(
				sellerPolicyDemand(rawTrendPool, 0.5, ascending.game.policy) *
					marketDynamics.obsolescenceMultiplier *
					priceMultiplier *
					randomBetween(desiredRng, 0.94, 1.06)
			)
		);
		const sold = [...ascending.result.productReports.values()]
			.flat()
			.reduce((sum, report) => sum + report.unitsSold, 0);
		const reportsByStore = (result: typeof ascending.result) =>
			Object.fromEntries(
				[...result.productReports.entries()].map(([storeId, reports]) => [storeId, reports])
			);

		// Pre-HPA-41 could not sell above initialDemand because availableDemand
		// was included in Math.min(...) for every later seller.
		expect(rawTrendPool).toBe(147);
		expect(ascending.result.initialDemand['bottled-water']).toBe(rawTrendPool);
		expect(sold).toBeGreaterThan(rawTrendPool);
		expect(sold).toBeLessThanOrEqual(desiredUnits.reduce((sum, units) => sum + units, 0));
		expect(ascending.result.remainingDemand['bottled-water']).toBe(
			Math.max(0, rawTrendPool - sold)
		);
		expect(reportsByStore(ascending.result)).toEqual(reportsByStore(descending.result));
		expect(ascending.rngState).toBe(descending.rngState);
	});

	test('keeps canonical seller order when brand attraction changes seller shares', () => {
		expect.assertions(2);
		const base = createEqualSellerGame(['store-a', 'store-b']);
		const game: GameState = {
			...base,
			stores: base.stores.map((store, index) => ({
				...store,
				reputation: index === 0 ? 62 : 60,
				products: store.products.map((product) => ({
					...product,
					brandId: index === 0 ? 'common-ground' : 'budget-bay',
					lots: [{ receivedDay: 1, quantity: 10_000 }],
					targetStock: 10_000
				}))
			}))
		};
		const firstStore = game.stores[0]!;
		const secondStore = game.stores[1]!;
		expect(brandedSellerScore(secondStore, 'bottled-water')).toBeGreaterThan(
			brandedSellerScore(firstStore, 'bottled-water')
		);

		const rng = createRng(5);
		const result = simulateProductSalesForCity({
			game,
			city: game.cities[0]!,
			rng,
			storeCapacity: equalSellerCapacity(game),
			effectivePolicyByStoreId: effectivePolicyMap(game)
		});
		const firstReport = result.productReports.get(firstStore.id)?.[0];
		const secondReport = result.productReports.get(secondStore.id)?.[0];
		if (!firstReport || !secondReport) throw new Error('expected branded seller reports');

		// The legacy score orders store-a first, even though branded attraction gives store-b
		// the larger share. The seed's first jitter draw must therefore stay with store-a.
		expect({ first: firstReport.unitsSold, second: secondReport.unitsSold }).toEqual({
			// Units rose with the round-2 founding data (water price 6, cost 1).
			first: 99,
			second: 100
		});
	});

	test('applies a store policy without spilling demand into another seller', () => {
		expect.assertions(7);
		const base = createEqualSellerGame(['store-a', 'store-b']);
		const overridden = setPolicyOverride(
			base,
			{ kind: 'store', storeId: 'store-a' },
			{ marketing: 'promotions' }
		);
		const basePolicies = effectivePolicyMap(base);
		const overriddenPolicies = effectivePolicyMap(overridden);
		const rawPool = buildCityDemandPools(base, base.cities[0]!)['bottled-water']!;
		const baseA = sellerPolicyDemand(rawPool, 0.5, basePolicies.get('store-a')!);
		const overriddenA = sellerPolicyDemand(rawPool, 0.5, overriddenPolicies.get('store-a')!);
		const baseB = sellerPolicyDemand(rawPool, 0.5, basePolicies.get('store-b')!);
		const overriddenB = sellerPolicyDemand(rawPool, 0.5, overriddenPolicies.get('store-b')!);
		const run = (game: GameState, policies: EffectivePolicyByStoreId) =>
			simulateProductSalesForCity({
				game,
				city: game.cities[0]!,
				rng: createRng(5),
				storeCapacity: new Map(game.stores.map((store) => [store.id, 10_000])),
				effectivePolicyByStoreId: policies
			});
		const baseSales = run(base, basePolicies);
		const overriddenSales = run(overridden, overriddenPolicies);
		const baseBReport = baseSales.productReports.get('store-b')?.[0];
		const overriddenBReport = overriddenSales.productReports.get('store-b')?.[0];
		if (!baseBReport || !overriddenBReport) {
			throw new Error('expected store-b product reports');
		}
		const basePlannerDemand = getPolicyAdjustedCityProductDemand(
			base,
			base.cities[0]!,
			'bottled-water',
			basePolicies
		);
		const overriddenPlannerDemand = getPolicyAdjustedCityProductDemand(
			overridden,
			overridden.cities[0]!,
			'bottled-water',
			overriddenPolicies
		);

		expect(overriddenA).toBeGreaterThan(baseA);
		expect(overriddenB).toBe(baseB);
		expect(overriddenBReport.unitsSold + overriddenBReport.demandMissed).toBe(
			baseBReport.unitsSold + baseBReport.demandMissed
		);
		expect(overriddenSales.productReports.get('store-a')?.[0]?.unitsSold).toBeGreaterThan(
			baseSales.productReports.get('store-a')?.[0]?.unitsSold ?? 0
		);
		// The planner rounds the seller sum once, so compare rounded sums rather
		// than the exact fractional change in store A's contribution.
		expect(overriddenPlannerDemand - basePlannerDemand).toBe(
			Math.round(overriddenA + overriddenB) - Math.round(baseA + baseB)
		);
		expect(basePlannerDemand).toBe(Math.round(baseA + baseB));
		expect(overriddenPlannerDemand).toBe(Math.round(overriddenA + overriddenB));
	});

	test('excludes products unsupported by a seller archetype from live and planner demand', () => {
		expect.assertions(3);
		const base = createNewGame('convenience', 20260508);
		const validStore: GameState['stores'][number] = {
			...base.stores[0]!,
			id: 'store-valid',
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 10_000 }],
					reorderThreshold: 10,
					targetStock: 10_000,
					sellingPrice: 5
				}
			]
		};
		const unsupportedStore: GameState['stores'][number] = {
			...validStore,
			id: 'store-unsupported',
			archetypeId: 'electronics',
			tileId: 'store-unsupported-tile'
		};
		const validGame = { ...base, stores: [validStore] };
		const mixedGame = { ...base, stores: [validStore, unsupportedStore] };
		const validPolicies = effectivePolicyMap(validGame);
		const mixedPolicies = effectivePolicyMap(mixedGame);
		const validDemand = getPolicyAdjustedCityProductDemand(
			validGame,
			validGame.cities[0]!,
			'snacks',
			validPolicies
		);
		const mixedDemand = getPolicyAdjustedCityProductDemand(
			mixedGame,
			mixedGame.cities[0]!,
			'snacks',
			mixedPolicies
		);
		const sales = simulateProductSalesForCity({
			game: mixedGame,
			city: mixedGame.cities[0]!,
			rng: createRng(7),
			storeCapacity: new Map([
				[validStore.id, 10_000],
				[unsupportedStore.id, 10_000]
			]),
			effectivePolicyByStoreId: mixedPolicies
		});

		expect(mixedDemand).toBe(validDemand);
		expect(sales.productReports.has(validStore.id)).toBe(true);
		expect(sales.productReports.has(unsupportedStore.id)).toBe(false);
	});

	test('uses a code-unit seller tie-break independent of input order', () => {
		const ascending = createEqualSellerGame(['store-a', 'store-z']);
		const descending = createEqualSellerGame(['store-z', 'store-a']);
		const firstRng = createRngFromState(ascending.rngState);
		const secondRng = createRngFromState(descending.rngState);
		const localeCompare = vi.spyOn(String.prototype, 'localeCompare').mockImplementation(() => {
			throw new Error('seller ordering must not use localeCompare');
		});

		try {
			const first = simulateProductSalesForCity({
				game: ascending,
				city: ascending.cities[0]!,
				rng: firstRng,
				storeCapacity: equalSellerCapacity(ascending)
			});
			const second = simulateProductSalesForCity({
				game: descending,
				city: descending.cities[0]!,
				rng: secondRng,
				storeCapacity: equalSellerCapacity(descending)
			});

			expect(Object.fromEntries(first.stores.map((store) => [store.id, store]))).toEqual(
				Object.fromEntries(second.stores.map((store) => [store.id, store]))
			);
			expect(firstRng.getState()).toBe(secondRng.getState());
			expect([...first.productReports.keys()]).toEqual(['store-a', 'store-z']);
		} finally {
			localeCompare.mockRestore();
		}
	});

	test('higher selling price reduces category units sold under stable conditions', () => {
		expect.assertions(1);
		const game = createNewGame('convenience', 20260508);
		const baseStore: GameState['stores'][number] = {
			...game.stores[0]!,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		};
		const premiumStore: GameState['stores'][number] = {
			...baseStore,
			products: [{ ...baseStore.products[0]!, sellingPrice: 10 }]
		};
		const standard = simulateProductSalesForCity({
			game: { ...game, stores: [baseStore] },
			city: game.cities[0]!,
			rng: createRng(12),
			storeCapacity: new Map([[baseStore.id, 100]])
		});
		const premium = simulateProductSalesForCity({
			game: { ...game, stores: [premiumStore] },
			city: game.cities[0]!,
			rng: createRng(12),
			storeCapacity: new Map([[premiumStore.id, 100]])
		});

		expect(premium.productReports.get(premiumStore.id)?.[0]?.unitsSold).toBeLessThan(
			standard.productReports.get(baseStore.id)?.[0]?.unitsSold ?? 0
		);
	});

	test('store level multiplies product revenue without changing cost of goods', () => {
		expect.assertions(2);
		const base = createNewGame('convenience', 20260603);
		const city = base.cities[0]!;
		const storeCapacity = new Map(base.stores.map((store) => [store.id, 10_000]));

		const level1 = simulateProductSalesForCity({
			game: base,
			city,
			rng: createRng(base.rngState),
			storeCapacity
		});
		const leveledGame = { ...base, stores: [{ ...base.stores[0]!, level: 9 }] };
		const level9 = simulateProductSalesForCity({
			game: leveledGame,
			city,
			rng: createRng(base.rngState),
			storeCapacity: new Map(leveledGame.stores.map((store) => [store.id, 10_000]))
		});

		const storeId = base.stores[0]!.id;
		const rev1 = (level1.productReports.get(storeId) ?? []).reduce((t, r) => t + r.revenue, 0);
		const cog1 = (level1.productReports.get(storeId) ?? []).reduce((t, r) => t + r.costOfGoods, 0);
		const rev9 = (level9.productReports.get(storeId) ?? []).reduce((t, r) => t + r.revenue, 0);
		const cog9 = (level9.productReports.get(storeId) ?? []).reduce((t, r) => t + r.costOfGoods, 0);

		expect(rev9).toBeGreaterThan(rev1);
		expect(cog9).toBe(cog1);
	});

	test('boutique and electronics accessories keep separate category ids in the same city', () => {
		expect.assertions(4);
		const boutiqueGame = createNewGame('boutique', 20260604);
		const electronicsGame = createNewGame('electronics', 20260604);
		const boutiqueStore = {
			...boutiqueGame.stores[0]!,
			level: 10,
			products: initializeStoreProducts('boutique', 10)
		};
		const electronicsStore = {
			...electronicsGame.stores[0]!,
			id: 'store-electronics',
			name: 'Electronics Store',
			tileId: boutiqueStore.tileId + '-alt',
			level: 10,
			products: initializeStoreProducts('electronics', 10)
		};
		const boutiqueIds = boutiqueStore.products.map((product) => product.productId);
		const electronicsIds = electronicsStore.products.map((product) => product.productId);

		expect(boutiqueIds).toContain('fashion-accessories');
		expect(electronicsIds).toContain('accessories');
		expect(boutiqueIds).not.toContain('accessories');
		expect(electronicsIds).not.toContain('fashion-accessories');
	});

	test('boutique and electronics accessories resolve independent demand pools when co-located', () => {
		expect.assertions(3);
		const boutiqueGame = createNewGame('boutique', 20260604);
		const electronicsGame = createNewGame('electronics', 20260604);
		const city = boutiqueGame.cities[0]!;
		const boutiqueStore = {
			...boutiqueGame.stores[0]!,
			level: 10,
			products: initializeStoreProducts('boutique', 10)
		};
		const electronicsStore = {
			...electronicsGame.stores[0]!,
			id: 'store-electronics',
			name: 'Electronics Store',
			tileId: boutiqueStore.tileId + '-alt',
			level: 10,
			products: initializeStoreProducts('electronics', 10)
		};
		const combinedGame: GameState = {
			...boutiqueGame,
			stores: [boutiqueStore, electronicsStore]
		};
		const pools = buildCityDemandPools(combinedGame, city);

		expect(pools.accessories).toBeGreaterThan(0);
		expect(pools['fashion-accessories']).toBeGreaterThan(0);
		expect(pools.accessories).not.toBe(pools['fashion-accessories']);
	});
});

describe('tier 1 store products', () => {
	test('gives a new level-1 convenience store bottled water and snacks', () => {
		expect.assertions(1);
		// Founding breadth 2 since HPA-502 Step 4 round 2.
		const products = initializeStoreProducts('convenience');
		expect(products.map((product) => product.productId)).toEqual(['bottled-water', 'snacks']);
	});
});

describe('sales loop guards', () => {
	test('ignores an ineligible top-scoring seller and sells through eligible sellers', () => {
		expect.assertions(5);
		const game = createNewGame('convenience', 20260508);
		const city = game.cities[0]!;
		const lowScoreStore: GameState['stores'][number] = {
			...game.stores[0]!,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			],
			reputation: 10,
			staffCapacity: 10
		};
		const highScoreStore: GameState['stores'][number] = {
			...game.stores[0]!,
			id: 'store-electronics',
			name: 'Electronics Store',
			tileId: `${game.stores[0]!.tileId}-alt`,
			archetypeId: 'electronics' as const,
			reputation: 100,
			staffCapacity: 100,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		};
		const result = simulateProductSalesForCity({
			game: { ...game, stores: [lowScoreStore, highScoreStore] },
			city,
			rng: createRng(7),
			storeCapacity: new Map([
				[lowScoreStore.id, 100],
				[highScoreStore.id, 100]
			])
		});

		expect(Object.keys(result.initialDemand)).toEqual(['snacks']);
		expect(result.initialDemand.snacks).toBeGreaterThan(0);
		expect(result.productReports.has(lowScoreStore.id)).toBe(true);
		expect(result.productReports.has(highScoreStore.id)).toBe(false);
		expect(result.productReports.get(lowScoreStore.id)?.[0]?.unitsSold).toBeGreaterThan(0);
	});
});

describe('demand multipliers and stock ratios', () => {
	test('treats a product with no target stock as fully stocked', () => {
		expect.assertions(2);
		expect(
			calculateStockHealth([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 0,
					targetStock: 0,
					sellingPrice: 5
				}
			])
		).toBe(100);
		expect(
			calculateStockHealth([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [],
					reorderThreshold: 0,
					targetStock: -5,
					sellingPrice: 5
				}
			])
		).toBe(100);
	});

	test('composes each marketing and pricing multiplier for seller demand', () => {
		expect.assertions(5);
		const pool = (marketing: CompanyPolicy['marketing'], pricing: CompanyPolicy['pricing']) =>
			getPolicyDemandMultiplier({ marketing, pricing });
		const standard = pool('awareness', 'standard');
		const none = pool('none', 'standard');
		const loyalty = pool('loyalty', 'standard');
		const promotions = pool('promotions', 'standard');
		const discount = pool('awareness', 'discount');
		const premium = pool('awareness', 'premium');

		expect(none).toBeGreaterThan(0);
		expect(none).toBeLessThan(loyalty);
		expect(loyalty).toBeLessThan(promotions);
		expect(premium).toBeLessThan(standard);
		expect(standard).toBeLessThan(discount);
	});
});

describe('branch coverage edge cases', () => {
	test('updateStoreProduct leaves sibling products untouched when updating one of many', () => {
		expect.assertions(3);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			},
			{
				productId: 'soft-drinks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 10 }],
				reorderThreshold: 5,
				targetStock: 40,
				sellingPrice: 4
			}
		]);

		const updated = updateStoreProduct(game, 'store-1', 'snacks', { sellingPrice: 7 });
		const snacks = updated.stores[0]!.products.find((p) => p.productId === 'snacks')!;
		const drinks = updated.stores[0]!.products.find((p) => p.productId === 'soft-drinks')!;

		expect(snacks.sellingPrice).toBe(7);
		expect(drinks.sellingPrice).toBe(4);
		expect(drinks).toBe(game.stores[0]!.products.find((p) => p.productId === 'soft-drinks'));
	});

	test('updateStoreProduct leaves sibling stores untouched when updating one of many', () => {
		expect.assertions(3);
		const baseGame = createNewGame('convenience', 20260508);
		const expansionTile = baseGame.cities[0]!.tiles.find(
			(tile) => !tile.locked && tile.feature === null && tile.id !== baseGame.stores[0]!.tileId
		)!;
		const game = { ...baseGame, cash: 100_000 };
		const gameWithTwoStores: GameState = {
			...game,
			stores: [
				{
					...game.stores[0]!,
					products: [
						{
							productId: 'snacks',
							brandId: 'common-ground',
							lots: [{ receivedDay: 1, quantity: 8 }],
							reorderThreshold: 12,
							targetStock: 30,
							sellingPrice: 5
						}
					]
				},
				{
					...game.stores[0]!,
					id: 'store-2',
					name: 'Store #2',
					tileId: expansionTile.id,
					products: [
						{
							productId: 'snacks',
							brandId: 'common-ground',
							lots: [{ receivedDay: 1, quantity: 8 }],
							reorderThreshold: 12,
							targetStock: 30,
							sellingPrice: 5
						}
					]
				}
			]
		};

		const updated = updateStoreProduct(gameWithTwoStores, 'store-1', 'snacks', {
			sellingPrice: 9
		});

		expect(updated.stores[0]!.products[0]!.sellingPrice).toBe(9);
		expect(updated.stores[1]!.products[0]!.sellingPrice).toBe(5);
		expect(updated.stores[1]).toBe(gameWithTwoStores.stores[1]);
	});

	test('simulateProductSalesForCity treats a missing store capacity as zero', () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260508);
		const store: GameState['stores'][number] = {
			...game.stores[0]!,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		};
		const result = simulateProductSalesForCity({
			game: { ...game, stores: [store] },
			city: game.cities[0]!,
			rng: createRng(3),
			storeCapacity: new Map()
		});
		const report = result.productReports.get(store.id)?.[0];

		expect(report).toBeDefined();
		expect(report?.unitsSold).toBe(0);
	});

	test('updateStoreProduct rejects a reorderThreshold that overflows the lot-safe range', () => {
		expect.assertions(1);
		const game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 8 }],
				reorderThreshold: 12,
				targetStock: 30,
				sellingPrice: 5
			}
		]);

		const updated = updateStoreProduct(game, 'store-1', 'snacks', {
			reorderThreshold: Number.MAX_SAFE_INTEGER
		});

		expect(updated).toBe(game);
	});

	test('simulateProductSalesForCity falls back to neutral reputation for a non-finite store reputation', () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260508);
		const store: GameState['stores'][number] = {
			...game.stores[0]!,
			reputation: Number.POSITIVE_INFINITY,
			products: [
				{
					productId: 'bottled-water',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 3
				}
			]
		};
		const result = simulateProductSalesForCity({
			game: { ...game, stores: [store] },
			city: game.cities[0]!,
			rng: createRng(3),
			storeCapacity: new Map([[store.id, 100]])
		});
		const report = result.productReports.get(store.id)?.[0];

		expect(report).toBeDefined();
		expect(report?.unitsSold).toBeGreaterThan(0);
	});

	test('getPolicyAdjustedCityProductDemand returns 0 when no eligible sellers carry the product', () => {
		expect.assertions(1);
		const game = createNewGame('convenience', 20260508);
		const store: GameState['stores'][number] = {
			...game.stores[0]!,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		};
		const demand = getPolicyAdjustedCityProductDemand(
			{ ...game, stores: [store] },
			game.cities[0]!,
			'bottled-water',
			effectivePolicyMap({ ...game, stores: [store] })
		);

		expect(demand).toBe(0);
	});

	test('simulateProductSalesForCity skips a product when no sellers carry it', () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260508);
		const store: GameState['stores'][number] = {
			...game.stores[0]!,
			products: [
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 100 }],
					reorderThreshold: 10,
					targetStock: 100,
					sellingPrice: 5
				}
			]
		};
		const result = simulateProductSalesForCity({
			game: { ...game, stores: [store] },
			city: game.cities[0]!,
			rng: createRng(3),
			storeCapacity: new Map([[store.id, 100]])
		});

		expect(result.productReports.get(store.id)?.length).toBe(1);
		expect(result.productReports.get(store.id)?.[0]?.productId).toBe('snacks');
	});
});

describe('inventory target normalization', () => {
	test('UI-reachable target edits keep targetStock at or above ceil(reorderThreshold)', () => {
		expect.assertions(4);
		let game = withOneStoreProducts([
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 2 }],
				reorderThreshold: 5,
				targetStock: 20,
				sellingPrice: 5
			}
		]);
		const uiReachableEdits: StoreProductPatch[] = [
			{ reorderThreshold: 40, targetStock: 35 },
			{ reorderThreshold: 12.5, targetStock: 5 },
			{ targetStock: 0 },
			{ reorderThreshold: 0, targetStock: 0 }
		];

		// targetStock >= ceil(reorderThreshold) keeps positive target headroom
		// for every below-threshold product, so neededUnits === 0 never needs
		// its own recovery eligibility state.
		for (const patch of uiReachableEdits) {
			game = updateStoreProduct(game, 'store-1', 'snacks', patch);
			const stored = game.stores[0]!.products[0]!;
			expect(stored.targetStock).toBeGreaterThanOrEqual(Math.ceil(stored.reorderThreshold));
		}
	});
});

describe('getEffectiveStockLevels', () => {
	const baseProduct = {
		productId: 'snacks' as ProductId,
		reorderThreshold: 275,
		targetStock: 550
	};

	test('balanced reads the stored Par base verbatim', () => {
		expect.assertions(4);
		expect(getEffectiveStockLevels(baseProduct, 'balanced').reorderThreshold).toBe(275);
		expect(getEffectiveStockLevels(baseProduct, 'balanced').targetStock).toBe(550);
		// Codec-admitted fractional thresholds survive verbatim (no rounding):
		// round(0.4) = 0 would stop a zero-stock product from ever refilling.
		const fractional = { productId: 'snacks' as ProductId, reorderThreshold: 0.4, targetStock: 25 };
		expect(getEffectiveStockLevels(fractional, 'balanced').reorderThreshold).toBe(0.4);
		expect(getEffectiveStockLevels(fractional, 'balanced').targetStock).toBe(25);
	});

	test('lean/generous scaling stays inside the FIFO safe-integer domain', () => {
		expect.assertions(4);
		// targetStock 8e15 passes save-codec validation; ×1.25 would order
		// 1e16 — more than FIFO can hold. The bound caps both levels at
		// MAX_SAFE_INTEGER - 1 (threshold clamps to the target): a single lot
		// of MAX_SAFE_INTEGER itself is rejected by save validation
		// (requirePositiveSafeInteger), so this is the largest savable refill.
		const huge = { productId: 'snacks' as ProductId, reorderThreshold: 8e15, targetStock: 8e15 };
		const generous = getEffectiveStockLevels(huge, 'generous');
		expect(generous.targetStock).toBe(Number.MAX_SAFE_INTEGER - 1);
		expect(generous.reorderThreshold).toBe(Number.MAX_SAFE_INTEGER - 1);
		const lean = getEffectiveStockLevels(huge, 'lean');
		expect(lean.targetStock).toBe(6e15);
		expect(lean.reorderThreshold).toBe(6e15);
	});

	test('lean scales threshold and target down with the same factor', () => {
		expect.assertions(2);
		// roundStockDefault(275 × 0.75) = 206, roundStockDefault(550 × 0.75) = 413.
		const effective = getEffectiveStockLevels(baseProduct, 'lean');
		expect(effective.reorderThreshold).toBe(206);
		expect(effective.targetStock).toBe(413);
	});

	test('keeps a positive fractional stored threshold positive under lean', () => {
		expect.assertions(3);
		const fractional = getEffectiveStockLevels({ reorderThreshold: 0.4, targetStock: 25 }, 'lean');
		expect(fractional.reorderThreshold).toBe(1);
		expect(fractional.targetStock).toBe(19);
		expect(
			getEffectiveStockLevels({ reorderThreshold: 0, targetStock: 25 }, 'lean').reorderThreshold
		).toBe(0);
	});

	test('generous scales threshold and target up with the same factor', () => {
		expect.assertions(2);
		// roundStockDefault(275 × 1.25) = 344, roundStockDefault(550 × 1.25) = 688.
		const effective = getEffectiveStockLevels(baseProduct, 'generous');
		expect(effective.reorderThreshold).toBe(344);
		expect(effective.targetStock).toBe(688);
	});

	test('levels are monotone lean <= balanced <= generous on both fields', () => {
		expect.assertions(4);
		const lean = getEffectiveStockLevels(baseProduct, 'lean');
		const balanced = getEffectiveStockLevels(baseProduct, 'balanced');
		const generous = getEffectiveStockLevels(baseProduct, 'generous');
		expect(lean.reorderThreshold).toBeLessThanOrEqual(balanced.reorderThreshold);
		expect(generous.reorderThreshold).toBeGreaterThanOrEqual(balanced.reorderThreshold);
		// targetStock ordering asserted through the same helper below to keep
		// the assertion count explicit.
		expect(lean.targetStock).toBeLessThan(balanced.targetStock);
		expect(generous.targetStock).toBeGreaterThan(balanced.targetStock);
	});

	test('normalizes threshold >= 0 and target >= threshold', () => {
		expect.assertions(3);
		// A zero stored threshold stays zero under any factor.
		const zero = getEffectiveStockLevels({ reorderThreshold: 0, targetStock: 40 }, 'generous');
		expect(zero.reorderThreshold).toBe(0);
		// Defensive clamp for out-of-domain inputs: threshold never exceeds target.
		const clamped = getEffectiveStockLevels({ reorderThreshold: 50, targetStock: 10 }, 'generous');
		expect(clamped.reorderThreshold).toBe(clamped.targetStock);
		expect(clamped.targetStock).toBe(13);
	});

	test('direct custom base edits are reflected in effective levels', () => {
		expect.assertions(8);
		// The fixture starts from the stored Par defaults (275/550) and the
		// edit moves BOTH levels, so the assertions below fail if
		// updateStoreProduct dropped the edit.
		const edited = updateStoreProduct(
			withOneStoreProducts([
				{
					productId: 'snacks',
					brandId: 'common-ground',
					lots: [{ receivedDay: 1, quantity: 2 }],
					reorderThreshold: 275,
					targetStock: 550,
					sellingPrice: 5
				}
			]),
			'store-1',
			'snacks',
			{ targetStock: 400, reorderThreshold: 100 }
		);
		const stored = edited.stores[0]!.products[0]!;
		expect(stored.reorderThreshold).toBe(100);
		expect(stored.targetStock).toBe(400);
		// Both edited levels flow into every policy's effective result.
		const lean = getEffectiveStockLevels(stored, 'lean');
		expect(lean.reorderThreshold).toBe(75);
		expect(lean.targetStock).toBe(300);
		const balanced = getEffectiveStockLevels(stored, 'balanced');
		expect(balanced.reorderThreshold).toBe(100);
		expect(balanced.targetStock).toBe(400);
		const generous = getEffectiveStockLevels(stored, 'generous');
		expect(generous.reorderThreshold).toBe(125);
		expect(generous.targetStock).toBe(500);
	});
});

describe('getMaxStoredBaseForEffectiveTargetCap', () => {
	const scaledProduct = (targetStock: number) => ({
		productId: 'snacks' as ProductId,
		reorderThreshold: 0,
		targetStock
	});

	test('balanced compares the stored base verbatim, so the cap is the bound', () => {
		expect.assertions(2);
		expect(getMaxStoredBaseForEffectiveTargetCap(42, 'balanced')).toBe(42);
		expect(getMaxStoredBaseForEffectiveTargetCap(0, 'balanced')).toBe(0);
	});

	test('negative caps clamp to the zero writable base for every policy', () => {
		expect.assertions(3);
		expect(getMaxStoredBaseForEffectiveTargetCap(-1, 'balanced')).toBe(0);
		expect(getMaxStoredBaseForEffectiveTargetCap(-1, 'lean')).toBe(0);
		expect(getMaxStoredBaseForEffectiveTargetCap(-1, 'generous')).toBe(0);
	});

	test('lean cap boundary: the greatest base whose rounded effective target fits', () => {
		expect.assertions(4);
		// round(20 × 0.75) = 15 fits cap 15 exactly; round(21 × 0.75) = 16 does not.
		expect(getMaxStoredBaseForEffectiveTargetCap(15, 'lean')).toBe(20);
		// Fractional midpoints round half-up (+1e-9 nudge): round(19.5) = 20 keeps
		// base 26 under cap 20, while round(18.75) = 19 caps base 25 at cap 19.
		expect(getMaxStoredBaseForEffectiveTargetCap(20, 'lean')).toBe(27);
		expect(getMaxStoredBaseForEffectiveTargetCap(19, 'lean')).toBe(25);
		// A zero cap admits only the zero base (effective levels never go below 0).
		expect(getMaxStoredBaseForEffectiveTargetCap(0, 'lean')).toBe(0);
	});

	test('generous cap boundary: the greatest base whose rounded effective target fits', () => {
		expect.assertions(3);
		// round(21 × 1.25) = 21 (rounded 21.25) fits cap 21; round(22 × 1.25) = 23
		// (rounded half-up 22.5) does not.
		expect(getMaxStoredBaseForEffectiveTargetCap(21, 'generous')).toBe(17);
		expect(getMaxStoredBaseForEffectiveTargetCap(22, 'generous')).toBe(17);
		expect(getMaxStoredBaseForEffectiveTargetCap(23, 'generous')).toBe(18);
	});

	test('derived bases verify against the real read-time scaling below the FIFO clamp', () => {
		expect.assertions(4);
		// 6e15 stays below the read-time MAX_SAFE_INTEGER - 1 clamp on both
		// factors, so the greatest-base property can be verified through the
		// actual getEffectiveStockLevels output.
		const cap = 6e15;
		const leanBase = getMaxStoredBaseForEffectiveTargetCap(cap, 'lean');
		const generousBase = getMaxStoredBaseForEffectiveTargetCap(cap, 'generous');
		expect(
			getEffectiveStockLevels(scaledProduct(leanBase), 'lean').targetStock
		).toBeLessThanOrEqual(cap);
		expect(
			getEffectiveStockLevels(scaledProduct(leanBase + 1), 'lean').targetStock
		).toBeGreaterThan(cap);
		expect(
			getEffectiveStockLevels(scaledProduct(generousBase), 'generous').targetStock
		).toBeLessThanOrEqual(cap);
		expect(
			getEffectiveStockLevels(scaledProduct(generousBase + 1), 'generous').targetStock
		).toBeGreaterThan(cap);
	});

	// HPA-1199 fix round 1: the search runs over the WRITABLE domain and uses
	// the real effective read as its predicate, so caps at or above the
	// read-time FIFO ceiling are non-binding and return the exact greatest
	// writable base. updateStoreProduct (and the saveCodec history validation)
	// refuse a target at MAX_SAFE_INTEGER, so the inverse must never return it.
	test('caps at or above the FIFO ceiling return the exact greatest writable base', () => {
		expect.assertions(8);
		const writableMax = Number.MAX_SAFE_INTEGER - 1;
		const ceilingCap = Number.MAX_SAFE_INTEGER - 1;
		expect(getMaxStoredBaseForEffectiveTargetCap(ceilingCap, 'lean')).toBe(writableMax);
		expect(getMaxStoredBaseForEffectiveTargetCap(ceilingCap, 'generous')).toBe(writableMax);
		// A cap above the ceiling (9.1e15) is equally non-binding: the inverse
		// must not reintroduce a rounded-product bound that excludes writable
		// bases (the review's Deep-shrink case).
		expect(getMaxStoredBaseForEffectiveTargetCap(9_100_000_000_000_000, 'lean')).toBe(writableMax);
		expect(getMaxStoredBaseForEffectiveTargetCap(9_100_000_000_000_000, 'generous')).toBe(
			writableMax
		);
		// balanced compares stored verbatim, but a cap above the writable maximum
		// cannot license a target the inventory transition would refuse to write.
		expect(getMaxStoredBaseForEffectiveTargetCap(Number.MAX_SAFE_INTEGER, 'balanced')).toBe(
			writableMax
		);
		expect(getMaxStoredBaseForEffectiveTargetCap(9_100_000_000_000_000, 'balanced')).toBe(
			writableMax
		);
		expect(getMaxStoredBaseForEffectiveTargetCap(Number.MAX_SAFE_INTEGER + 1, 'lean')).toBe(
			writableMax
		);
		expect(getMaxStoredBaseForEffectiveTargetCap(Number.POSITIVE_INFINITY, 'balanced')).toBe(
			writableMax
		);
	});

	test('greatest-base property holds through the real effective read for every permitted cap', () => {
		const writableMax = Number.MAX_SAFE_INTEGER - 1;
		const fits = (base: number, cap: number, policy: CompanyPolicy['inventory']) =>
			getEffectiveStockLevels(scaledProduct(base), policy).targetStock <= cap;
		const caps = [
			0,
			1,
			15,
			20,
			21,
			23,
			6e15,
			6_000_000_000_000_010,
			9_100_000_000_000_000,
			Number.MAX_SAFE_INTEGER - 2,
			Number.MAX_SAFE_INTEGER - 1,
			Number.MAX_SAFE_INTEGER,
			Number.MAX_SAFE_INTEGER + 1,
			Number.POSITIVE_INFINITY
		];
		// The derived base is a writable stored base that fits the cap through
		// the REAL effective read, and it is the greatest such base in the
		// writable domain (no duplicate scaling formula in the oracle).
		for (const policy of ['lean', 'generous'] as const) {
			for (const cap of caps) {
				const base = getMaxStoredBaseForEffectiveTargetCap(cap, policy);
				expect(Number.isSafeInteger(base)).toBe(true);
				expect(base).toBeGreaterThanOrEqual(0);
				expect(base).toBeLessThanOrEqual(writableMax);
				expect(fits(base, cap, policy)).toBe(true);
				if (base < writableMax) {
					expect(fits(base + 1, cap, policy)).toBe(false);
				}
			}
		}
		// balanced compares the stored base verbatim: min(cap, writable maximum).
		for (const cap of [0, 42, 6e15, Number.MAX_SAFE_INTEGER - 1, Number.POSITIVE_INFINITY]) {
			expect(getMaxStoredBaseForEffectiveTargetCap(cap, 'balanced')).toBe(
				Math.min(cap, writableMax)
			);
		}
		// The search terminates across the dense boundary band around the
		// ceiling (and one step past the safe-integer domain) for every policy.
		// Explicit values: cap += 1 stalls at MAX_SAFE_INTEGER + 1, where the
		// double ulp becomes 2 and the increment stops moving the value.
		for (const cap of [
			writableMax - 3,
			writableMax - 2,
			writableMax - 1,
			writableMax,
			writableMax + 1,
			writableMax + 2
		]) {
			expect(getMaxStoredBaseForEffectiveTargetCap(cap, 'lean')).toBeLessThanOrEqual(writableMax);
			expect(getMaxStoredBaseForEffectiveTargetCap(cap, 'generous')).toBeLessThanOrEqual(
				writableMax
			);
			expect(getMaxStoredBaseForEffectiveTargetCap(cap, 'balanced')).toBe(
				Math.min(cap, writableMax)
			);
		}
	});

	test('a floating-point upper estimate cannot exclude the greatest legal base', () => {
		expect.assertions(4);
		// Lean cap 6_000_000_000_000_010: base 8_000_000_000_000_014 reads at the
		// cap (the IEEE product rounds back to it), but (cap + 0.5) collapses to
		// cap in doubles, so an estimated upper bound starts the search one step
		// low and returns 8_000_000_000_000_013. The bounded search over the
		// writable domain must still find the exact boundary.
		const cap = 6_000_000_000_000_010;
		const base = getMaxStoredBaseForEffectiveTargetCap(cap, 'lean');
		expect(base).toBe(8_000_000_000_000_014);
		expect(getEffectiveStockLevels(scaledProduct(base), 'lean').targetStock).toBe(cap);
		expect(getEffectiveStockLevels(scaledProduct(base + 1), 'lean').targetStock).toBe(cap + 1);
		expect(Number.isSafeInteger(base)).toBe(true);
	});
});

describe('getAffectedStockProductIds', () => {
	const affectedProduct = (
		productId: ProductId,
		quantity: number,
		reorderThreshold = 10
	): StoreProduct => ({
		productId,
		brandId: 'common-ground',
		lots: quantity > 0 ? [{ receivedDay: 1, quantity }] : [],
		reorderThreshold,
		targetStock: 60,
		sellingPrice: 5
	});

	test('excludes healthy products from the affected list', () => {
		expect.assertions(1);
		const products = [
			affectedProduct('bottled-water', 50),
			// Exactly at the threshold is still Healthy, not affected.
			affectedProduct('snacks', 10)
		];

		expect(getAffectedStockProductIds(products)).toEqual([]);
	});

	test('orders out-of-stock products before needs-import products', () => {
		expect.assertions(1);
		const products = [
			affectedProduct('snacks', 5),
			affectedProduct('bottled-water', 0),
			affectedProduct('soft-drinks', 2)
		];

		expect(getAffectedStockProductIds(products)).toEqual([
			'bottled-water',
			'snacks',
			'soft-drinks'
		]);
	});

	test('keeps the existing store product order inside each severity group', () => {
		expect.assertions(1);
		const products = [
			affectedProduct('soft-drinks', 0),
			affectedProduct('snacks', 0),
			affectedProduct('bottled-water', 3),
			affectedProduct('essentials', 1)
		];

		expect(getAffectedStockProductIds(products)).toEqual([
			'soft-drinks',
			'snacks',
			'bottled-water',
			'essentials'
		]);
	});

	test('returns concrete catalog product ids', () => {
		expect.assertions(2);
		const ids = getAffectedStockProductIds([
			affectedProduct('snacks', 0),
			affectedProduct('bottled-water', 2)
		]);

		expect(ids).toEqual(['snacks', 'bottled-water']);
		expect(ids.every((productId) => Object.hasOwn(PRODUCTS, productId))).toBe(true);
	});

	test('selects affected products with per-product effective contexts; omitted stays Par', () => {
		expect.assertions(3);
		// Stock 35: below the Par threshold 40 but at/above the Lean 30.
		const products = [affectedProduct('snacks', 35, 40)];

		expect(getAffectedStockProductIds(products)).toEqual(['snacks']);
		expect(
			getAffectedStockProductIds(products, buildStockStatusContexts(products, 'lean'))
		).toEqual([]);
		expect(
			getAffectedStockProductIds(products, buildStockStatusContexts(products, 'generous'))
		).toEqual(['snacks']);
	});
});

describe('summarizeStockTrouble', () => {
	test('returns null when every product is healthy', () => {
		expect.assertions(1);
		expect(
			summarizeStockTrouble([
				{ productId: 'snacks', lots: [{ receivedDay: 1, quantity: 50 }], reorderThreshold: 10 }
			])
		).toBeNull();
	});

	test('reports a single out-of-stock product', () => {
		expect.assertions(1);
		expect(summarizeStockTrouble([{ productId: 'snacks', lots: [], reorderThreshold: 10 }])).toBe(
			'1 product out of stock'
		);
	});

	test('uses singular subject-verb agreement for one needs-import product', () => {
		expect.assertions(1);
		expect(
			summarizeStockTrouble([
				{ productId: 'snacks', lots: [{ receivedDay: 1, quantity: 5 }], reorderThreshold: 10 }
			])
		).toBe('1 product needs import');
	});

	test('counts out-of-stock and needs-import separately in mixed cases', () => {
		expect.assertions(1);
		const summary = summarizeStockTrouble([
			{ productId: 'produce', lots: [], reorderThreshold: 10 },
			{ productId: 'snacks', lots: [{ receivedDay: 1, quantity: 5 }], reorderThreshold: 10 },
			{ productId: 'bottled-water', lots: [{ receivedDay: 1, quantity: 3 }], reorderThreshold: 10 }
		]);
		expect(summary).toBe('1 product out of stock, 2 products need import');
	});

	test('uses plural "products out of stock" when more than one is at zero stock', () => {
		expect.assertions(1);
		const summary = summarizeStockTrouble([
			{ productId: 'produce', lots: [], reorderThreshold: 10 },
			{ productId: 'pantry', lots: [], reorderThreshold: 10 }
		]);
		expect(summary).toBe('2 products out of stock');
	});

	test('summarizes trouble with per-product effective contexts; omitted stays Par', () => {
		expect.assertions(3);
		// Stock 35: below the Par threshold 40 but at/above the Lean 30.
		const products: StoreProduct[] = [
			{
				productId: 'snacks',
				brandId: 'common-ground',
				lots: [{ receivedDay: 1, quantity: 35 }],
				reorderThreshold: 40,
				targetStock: 100,
				sellingPrice: 5
			}
		];

		expect(summarizeStockTrouble(products)).toBe('1 product needs import');
		expect(summarizeStockTrouble(products, buildStockStatusContexts(products, 'lean'))).toBeNull();
		expect(summarizeStockTrouble(products, buildStockStatusContexts(products, 'generous'))).toBe(
			'1 product needs import'
		);
	});
});
