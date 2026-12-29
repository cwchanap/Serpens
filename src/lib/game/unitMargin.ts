import { resolveBrandEconomics } from './brands';
import { getStoreRevenueMultiplier } from './leveling';
import { resolveProductMarketDynamics } from './productDynamics';
import { getProductDefinition } from './products';
import { POLICY_PRICING_TABLE } from './simulateDay';
import type { CompanyPolicy, Store, StoreProduct } from './types';

/**
 * What one unit sold today earns after its cost: the shelf price with the
 * pricing rule, the markdown on old stock and the store level applied, the
 * same factors the daily sales use.
 */
export function getUnitMargin(
	store: Pick<Store, 'level'>,
	product: StoreProduct,
	pricing: CompanyPolicy['pricing'],
	day: number
): number {
	const definition = getProductDefinition(product.productId);
	const { markdownMultiplier } = resolveProductMarketDynamics({ product, definition, day });
	return (
		product.sellingPrice *
			POLICY_PRICING_TABLE[pricing].price *
			markdownMultiplier *
			getStoreRevenueMultiplier(store.level) -
		resolveBrandEconomics(definition, product.brandId).unitCost
	);
}
