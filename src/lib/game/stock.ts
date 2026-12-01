import { getArchetype } from './archetypes';
import {
	baseSellerScore,
	brandedSellerScore,
	getBrandDefaultSellingPrice,
	isBrandSupported,
	resolveBrandEconomics
} from './brands';
import { getTilePlacementBlockReason } from './city';
import { getStoreRevenueMultiplier, getUnlockedProductIds } from './leveling';
import {
	applyProductInventoryAging,
	resolveProductMarketDynamics,
	resolveTrendMultiplier
} from './productDynamics';
import { getProductDefinition, PRODUCTS } from './products';
import { resolveProductMarketShare } from './marketCompetition';
import { isModifierActiveOnDay } from './eventModifiers';
import { clampScore } from './reports';
import { randomBetween, type Rng } from './rng';
import { getRetailCityDemandMultiplier, isWorldCityId } from './world';
import type {
	ArchetypeId,
	City,
	CompanyPolicy,
	DailyProductReport,
	DailyMarketReport,
	ActiveEventModifier,
	GameState,
	ProductDefinition,
	ProductId,
	ProductInventoryAgingResult,
	ProductStockLot,
	RetailDemandProfile,
	Store,
	StoreProduct,
	StoreProductPatch
} from './types';

// Priority order is Out of stock > Needs import > At risk > Healthy; the
// helpers below must keep that ranking when new tiers surface.
export type StoreProductStatus = 'Out of stock' | 'Needs import' | 'At risk' | 'Healthy';
export type EffectivePolicyByStoreId = ReadonlyMap<string, CompanyPolicy>;

export interface ProductSalesResult {
	stores: Store[];
	productReports: Map<string, DailyProductReport[]>;
	/** Sales-effective city demand after applying each product's trend once. */
	initialDemand: RetailDemandProfile;
	remainingDemand: RetailDemandProfile;
	/** Derived aging evidence carried into the daily report composition. */
	productAging: Map<string, Map<ProductId, ProductInventoryAgingResult>>;
	marketReports: DailyMarketReport[];
}

// HPA-1199 UAT #1: retail imports refill only on the seven-day check
// (retailSupply.ts), so the founding lot is sized to the target itself (it is
// the only stock until the first check) and the threshold sits at half the
// target. NOTE the refill skip is stock-level only: retailSupply.ts skips any
// product at or above the effective threshold even when that stock cannot
// cover the rest of the cycle, so a low threshold is no coverage guarantee.
// Task 9 retuned the target from the interim 550 to 150 (× demand weight, all
// three defaults scale together: initial = target, threshold = target / 2):
// 550 stocked shelves fully but failed the Task 9 balance pins in
// tests/balance/stockRetune.spec.ts (idle book-value, managed-vs-idle); 150
// passes those pins while leaving empty-shelf windows — the founding lot can
// still run dry before a check-day on high-demand tiles (anchor pin stays
// < 20 zero-revenue days, stockDefaults.spec.ts). The corrected-harness
// final 50-seed rerun at runtime head `77716948` passed Gate A 5/5
// (docs/balance/hpa-1199-uat-evidence.md §2); wider progression/economy
// review remains under the PR #76 hold.
export const DEFAULT_TARGET_STOCK_DEMAND_MULTIPLIER = 150;
export const DEFAULT_INITIAL_LOT_DEMAND_MULTIPLIER = DEFAULT_TARGET_STOCK_DEMAND_MULTIPLIER;
export const DEFAULT_REORDER_THRESHOLD_DEMAND_MULTIPLIER =
	DEFAULT_TARGET_STOCK_DEMAND_MULTIPLIER / 2;

// HPA-1199 UAT #1 step 2: the Lean/Deep inventory policies scale thresholds
// and targets at READ time only — the stored Par base above is never mutated
// by policy switching. Factors are modest and measured on the Harbor City
// anchor (see stockDefaults.spec.ts): Deep's ~25% larger refills must not
// pile up dead stock, Lean's ~25% smaller shelves must stay under Par stock
// at comparable conditions.
export const LEAN_STOCK_LEVEL_FACTOR = 0.75;
export const GENEROUS_STOCK_LEVEL_FACTOR = 1.25;

export interface EffectiveStockLevels {
	reorderThreshold: number;
	targetStock: number;
}

/**
 * Optional read context for the stock status helpers, resolved ONCE per store
 * by the owning reader (alerts, navigation, gameCopy, UI) from the store's
 * effective policy. `effectiveLevels` comes from `getEffectiveStockLevels`;
 * omitted means the stored Par base, which is exactly balanced.
 * `atRisk` is the contextual cycle-risk flag PRECOMPUTED by the stock
 * recovery read model (stockRecovery.ts) — stock.ts never computes risk
 * itself, so there is no stock→recovery dependency.
 */
export interface StockStatusContext {
	effectiveLevels?: EffectiveStockLevels;
	atRisk?: boolean;
}

/** Per-product status contexts for a whole store's product list. */
export type StockStatusContextByProduct = ReadonlyMap<ProductId, StockStatusContext>;

/** Per-store status contexts for a whole game, keyed by store id: the
 * caller-owned read model shared by alert selection and localization. */
export type StockStatusContextByStoreId = ReadonlyMap<string, StockStatusContextByProduct>;

/**
 * Owner-side resolution: derive per-product status contexts from one store
 * inventory policy. Pure — policy resolution itself stays with the caller.
 */
export function buildStockStatusContexts(
	products: readonly Pick<StoreProduct, 'productId' | 'reorderThreshold' | 'targetStock'>[],
	inventoryPolicy: CompanyPolicy['inventory']
): StockStatusContextByProduct {
	return new Map(
		products.map((product) => [
			product.productId,
			{
				effectiveLevels: getEffectiveStockLevels(product, inventoryPolicy)
			} satisfies StockStatusContext
		])
	);
}

/**
 * Policy-effective reorder threshold and target for one product, derived from
 * the stored Par base without mutating it. Both levels scale with the SAME
 * factor, use the shared deterministic rounding, and are normalized to
 * threshold >= 0 and target >= threshold. A positive stored threshold never
 * rounds down to the explicit zero-threshold replenishment opt-out. `balanced`
 * returns the stored base
 * VERBATIM (no rounding): codec-admitted fractional thresholds (e.g. 0.4)
 * must keep triggering exactly as before policy scaling existed. Stored
 * levels are finite by construction (updateStoreProduct + saveCodec
 * validation), so scaled outputs are finite for the whole real domain; they
 * are additionally bounded to Number.MAX_SAFE_INTEGER - 1: a refill creating
 * a single lot of MAX_SAFE_INTEGER itself is rejected by save validation
 * (requirePositiveSafeInteger), so this is the largest lot any policy can
 * order within addStoreProductStockLot's FIFO headroom.
 */
export function getEffectiveStockLevels(
	product: Pick<StoreProduct, 'reorderThreshold' | 'targetStock'>,
	inventoryPolicy: CompanyPolicy['inventory']
): EffectiveStockLevels {
	if (inventoryPolicy === 'balanced') {
		return { reorderThreshold: product.reorderThreshold, targetStock: product.targetStock };
	}

	const factor = inventoryPolicy === 'lean' ? LEAN_STOCK_LEVEL_FACTOR : GENEROUS_STOCK_LEVEL_FACTOR;
	const targetStock = Math.min(
		Number.MAX_SAFE_INTEGER - 1,
		Math.max(0, roundStockDefault(product.targetStock * factor))
	);
	const roundedReorderThreshold = Math.max(0, roundStockDefault(product.reorderThreshold * factor));
	const reorderThreshold = Math.min(
		targetStock,
		product.reorderThreshold > 0 && roundedReorderThreshold === 0 ? 1 : roundedReorderThreshold
	);

	return { reorderThreshold, targetStock };
}

/**
 * Greatest stored Par base the manager availability playbook may propose under
 * `cap`: a bounded binary search over the WRITABLE domain for the greatest
 * base whose real `getEffectiveStockLevels` read stays within `cap`. Using the
 * read itself as the predicate — never a re-derived scaling formula — keeps
 * the inverse exactly aligned with what a stored base reads back as, including
 * the read-time FIFO ceiling: at a cap at or above
 * `Number.MAX_SAFE_INTEGER - 1` every writable base already fits, so the
 * answer is the writable maximum itself. The writable bound is
 * `Number.MAX_SAFE_INTEGER - 1` because `updateStoreProduct` (and the
 * saveCodec history validation) refuse a `MAX_SAFE_INTEGER` target — returning
 * it would make the manager record a threshold-only "applied" change with the
 * target left unchanged (HPA-1199 fix round 1). The predicate is monotone in
 * the base (IEEE multiplication by a constant factor, the shared rounding and
 * the ceiling clamp are all monotone), so binary search is exact; a
 * floating-point upper estimate is not usable here — `(cap + 0.5) / factor`
 * can round one step low near 2^53 and exclude the true boundary from the
 * search before it starts. `balanced` compares the stored base verbatim, so
 * its bound is the verbatim cap clamped to the writable maximum; a non-finite
 * cap is non-binding and also yields the writable maximum. Caps are demand
 * caps from `getSellableDemandCap` (non-negative; null is filtered by the
 * caller).
 */
export function getMaxStoredBaseForEffectiveTargetCap(
	cap: number,
	inventoryPolicy: CompanyPolicy['inventory']
): number {
	const maxWritableBase = Number.MAX_SAFE_INTEGER - 1;
	if (inventoryPolicy === 'balanced') return Math.max(0, Math.min(cap, maxWritableBase));
	// Predicate: the REAL effective read (scaling + shared rounding + FIFO
	// ceiling + threshold ≤ target coupling), so the inverse can never drift
	// from what a stored base actually reads back as.
	const fits = (base: number) =>
		getEffectiveStockLevels({ reorderThreshold: base, targetStock: base }, inventoryPolicy)
			.targetStock <= cap;
	let low = 0;
	let high = maxWritableBase;
	while (low < high) {
		const mid = low + Math.ceil((high - low) / 2);
		if (fits(mid)) low = mid;
		else high = mid - 1;
	}
	return low;
}

export function createStoreProduct(productId: ProductId, receivedDay = 1): StoreProduct {
	const product = getProductDefinition(productId);
	return {
		productId,
		brandId: product.defaultBrandId,
		lots: [
			{
				receivedDay,
				quantity: Math.max(
					1,
					roundStockDefault(product.demandWeight * DEFAULT_INITIAL_LOT_DEMAND_MULTIPLIER)
				)
			}
		],
		reorderThreshold: Math.max(
			0,
			roundStockDefault(product.demandWeight * DEFAULT_REORDER_THRESHOLD_DEMAND_MULTIPLIER)
		),
		targetStock: Math.max(
			1,
			roundStockDefault(product.demandWeight * DEFAULT_TARGET_STOCK_DEMAND_MULTIPLIER)
		),
		sellingPrice: getBrandDefaultSellingPrice(product, product.defaultBrandId)
	};
}

export function initializeStoreProducts(
	archetypeId: ArchetypeId,
	level = 1,
	receivedDay = 1
): StoreProduct[] {
	const archetype = getArchetype(archetypeId);

	return getUnlockedProductIds(level, archetype.startingProductIds).map((productId) =>
		createStoreProduct(productId, receivedDay)
	);
}

export function updateStoreProduct(
	game: GameState,
	storeId: string,
	productId: ProductId,
	patch: StoreProductPatch
): GameState {
	const storeIndex = game.stores.findIndex((store) => store.id === storeId);

	if (storeIndex === -1) {
		return game;
	}

	const store = game.stores[storeIndex]!;
	const productIndex = store.products.findIndex((product) => product.productId === productId);

	if (productIndex === -1) {
		return game;
	}

	const product = store.products[productIndex]!;
	const productDefinition = getProductDefinition(productId);
	const currentBrandId = product.brandId;
	const nextBrandId = patch.brandId ?? currentBrandId ?? productDefinition.defaultBrandId;
	// Reject only explicit brand changes onto an unsupported family; unrelated
	// price, reorder-threshold, and target-stock edits still apply, and a
	// missing brand repaired via the product default is never treated as a
	// change (the default is always supported).
	const brandChanged = patch.brandId !== undefined && patch.brandId !== currentBrandId;
	if (brandChanged && !isBrandSupported(productId, nextBrandId)) {
		return game;
	}
	// A brand switch writes the new brand's default shelf price once: when the
	// patch omits an explicit sellingPrice alongside an explicit brand change,
	// fall back to the new brand default instead of preserving the prior price.
	// A brand repair (no explicit brandId) preserves the existing shelf price,
	// and later price edits mutate sellingPrice directly and are never
	// multiplied again.
	const fallbackSellingPrice = brandChanged
		? getBrandDefaultSellingPrice(productDefinition, nextBrandId)
		: product.sellingPrice;
	const sellingPrice = Math.max(
		1,
		roundedFiniteOrFallback(patch.sellingPrice, fallbackSellingPrice)
	);
	const reorderThreshold = Math.max(
		0,
		finiteOrFallback(patch.reorderThreshold, product.reorderThreshold)
	);
	const requestedTargetStock = lotCompatibleOrFallback(patch.targetStock, product.targetStock);
	const targetStock = Math.max(Math.ceil(reorderThreshold), requestedTargetStock);
	if (!isLotCompatibleQuantity(targetStock)) {
		return game;
	}
	if (
		nextBrandId === currentBrandId &&
		sellingPrice === product.sellingPrice &&
		reorderThreshold === product.reorderThreshold &&
		targetStock === product.targetStock &&
		calculateStockHealth(store.products) === store.stockHealth
	) {
		// A patch that normalizes onto the stored values writes nothing, so
		// preserve identity — the sandbox commit boundary reads reference
		// equality to report the edit as unchanged rather than a save.
		return game;
	}
	const products = store.products.map((candidate, index) =>
		index === productIndex
			? {
					...candidate,
					brandId: nextBrandId,
					lots: candidate.lots.map((lot) => ({ ...lot })),
					sellingPrice,
					reorderThreshold,
					targetStock
				}
			: candidate
	);
	const updatedStore = {
		...store,
		products,
		stockHealth: calculateStockHealth(products)
	};

	return {
		...game,
		stores: game.stores.map((candidate, index) => (index === storeIndex ? updatedStore : candidate))
	};
}

export function getStoreProductStatus(
	product: Pick<StoreProduct, 'lots' | 'reorderThreshold'>,
	context?: StockStatusContext
): StoreProductStatus {
	const stock = getStoreProductStock(product);
	if (stock <= 0) {
		return 'Out of stock';
	}

	const threshold = context?.effectiveLevels
		? context.effectiveLevels.reorderThreshold
		: product.reorderThreshold;
	if (stock < threshold) {
		return 'Needs import';
	}

	// Cycle risk comes in precomputed via the context (read-model owned);
	// priority keeps it below the two actionable trouble tiers.
	if (context?.atRisk) {
		return 'At risk';
	}

	return 'Healthy';
}

/**
 * Deterministic affected-product ordering for stock trouble: out-of-stock
 * products first, then needs-import products, then at-risk products, each
 * group preserving the store's product order. Healthy products are omitted.
 * At-risk products ARE affected (they must stay actionable through the stock
 * alert, its navigation destination, and the localized labels) but always
 * rank below the two zero/low-stock tiers, and summaries describe them as at
 * risk — never out-of-stock.
 */
export function getAffectedStockProductIds(
	products: readonly Pick<StoreProduct, 'productId' | 'lots' | 'reorderThreshold'>[],
	contexts?: StockStatusContextByProduct
): readonly ProductId[] {
	const outOfStock: ProductId[] = [];
	const needsImport: ProductId[] = [];
	const atRisk: ProductId[] = [];

	for (const product of products) {
		const status = getStoreProductStatus(product, contexts?.get(product.productId));
		if (status === 'Out of stock') {
			outOfStock.push(product.productId);
		} else if (status === 'Needs import') {
			needsImport.push(product.productId);
		} else if (status === 'At risk') {
			atRisk.push(product.productId);
		}
	}

	return [...outOfStock, ...needsImport, ...atRisk];
}

/**
 * Human-readable summary of a store's stock trouble, e.g.
 * "1 product out of stock, 2 products need import, 1 product at risk", or
 * null when everything is healthy. Out-of-stock, needs-import, and at-risk
 * products are counted separately so the message never overstates how many
 * are actually at zero stock — at-risk products are never counted as
 * out-of-stock.
 */
export function summarizeStockTrouble(
	products: Pick<StoreProduct, 'productId' | 'lots' | 'reorderThreshold'>[],
	contexts?: StockStatusContextByProduct
): string | null {
	let outOfStock = 0;
	let needImport = 0;
	let atRisk = 0;

	for (const product of products) {
		const status = getStoreProductStatus(product, contexts?.get(product.productId));
		if (status === 'Out of stock') {
			outOfStock += 1;
		} else if (status === 'Needs import') {
			needImport += 1;
		} else if (status === 'At risk') {
			atRisk += 1;
		}
	}

	const parts: string[] = [];
	if (outOfStock > 0) {
		parts.push(`${outOfStock} ${outOfStock === 1 ? 'product' : 'products'} out of stock`);
	}
	if (needImport > 0) {
		parts.push(`${needImport} ${needImport === 1 ? 'product needs' : 'products need'} import`);
	}
	if (atRisk > 0) {
		parts.push(`${atRisk} ${atRisk === 1 ? 'product' : 'products'} at risk`);
	}

	return parts.length > 0 ? parts.join(', ') : null;
}

export function calculateStockHealth(products: StoreProduct[]): number {
	if (products.length === 0) {
		return 100;
	}

	const averageRatio =
		products.reduce((total, product) => total + getStockTargetRatio(product), 0) / products.length;

	return clampScore(averageRatio * 100);
}

export function getStoreProductStock(product: Pick<StoreProduct, 'lots'>): number {
	return product.lots.reduce((total, lot) => total + lot.quantity, 0);
}

export function consumeStoreProductStock(product: StoreProduct, quantity: number): StoreProduct {
	let remaining = Math.max(0, quantity);
	const lots: ProductStockLot[] = [];

	for (const lot of product.lots) {
		if (remaining <= 0) {
			lots.push({ ...lot });
			continue;
		}

		const consumed = Math.min(lot.quantity, remaining);
		const nextQuantity = lot.quantity - consumed;
		remaining -= consumed;
		if (nextQuantity > 0) {
			lots.push({ ...lot, quantity: nextQuantity });
		}
	}

	return { ...product, lots };
}

export function addStoreProductStockLot(product: StoreProduct, lot: ProductStockLot): StoreProduct {
	const lots = product.lots.map((existingLot) => ({ ...existingLot }));
	const currentStock = getStoreProductStock(product);
	const headroom = Math.max(0, Number.MAX_SAFE_INTEGER - currentStock);
	const safeQuantity = Math.min(lot.quantity, headroom);
	if (safeQuantity <= 0) {
		return { ...product, lots };
	}
	const lastLot = lots.at(-1);
	if (lastLot && lastLot.receivedDay === lot.receivedDay) {
		lastLot.quantity += safeQuantity;
	} else {
		lots.push({ ...lot, quantity: safeQuantity });
	}
	return { ...product, lots };
}

export function buildCityDemandPools(
	game: Pick<GameState, 'stores' | 'world'>,
	city: City
): RetailDemandProfile {
	const buildableTiles = city.tiles.filter((tile) => getTilePlacementBlockReason(tile) === null);
	const cityDemand =
		buildableTiles.reduce(
			(sum, tile) => sum + tile.demand + tile.footTraffic * 0.6 + tile.customerFit * 0.35,
			0
		) / Math.max(1, buildableTiles.length);
	const products = getCityStoreProducts(game.stores.filter((store) => store.cityId === city.id));

	return Object.fromEntries(
		products.map((product) => {
			const cityMultiplier = getRetailCityDemandMultiplier(game, city.id, product.id);
			return [
				product.id,
				Math.max(0, Math.round(cityDemand * product.demandWeight * cityMultiplier))
			];
		})
	);
}

export function getPolicyAdjustedCityProductDemand(
	game: GameState,
	city: City,
	productId: ProductId,
	effectivePolicyByStoreId: EffectivePolicyByStoreId
): number {
	const rawPool = buildCityDemandPools(game, city)[productId] ?? 0;
	const sellers = getEligibleProductSellers(game, city.id, productId);
	const totalScore = sellers.reduce((sum, store) => sum + brandedSellerScore(store, productId), 0);
	if (totalScore <= 0) return 0;
	const productDefinition = getProductDefinition(productId);
	const market = resolveProductMarketShare(
		game.competitors.filter((competitor) => competitor.cityId === city.id),
		getActiveMarketModifiers(game),
		productDefinition,
		totalScore,
		game.day
	);
	const companyPool = rawPool * market.playerShare;

	return Math.round(
		sellers.reduce((sum, store) => {
			const share = brandedSellerScore(store, productId) / totalScore;
			const policy = effectivePolicyByStoreId.get(store.id)!;
			const product = store.products.find((candidate) => candidate.productId === productId)!;
			const brandEconomics = resolveBrandEconomics(productDefinition, product.brandId);
			return sum + sellerPolicyDemand(companyPool, share, policy) * brandEconomics.demandMultiplier;
		}, 0)
	);
}

export function simulateProductSalesForCity(input: {
	game: GameState;
	city: City;
	rng: Rng;
	storeCapacity: Map<string, number>;
	effectivePolicyByStoreId: EffectivePolicyByStoreId;
	activeModifiers?: readonly ActiveEventModifier[];
}): ProductSalesResult {
	const effectivePolicyByStoreId = input.effectivePolicyByStoreId;
	const baselineDemand = buildCityDemandPools(input.game, input.city);
	const initialDemand: RetailDemandProfile = {};
	for (const [productId, demand] of Object.entries(baselineDemand)) {
		if (!isProductId(productId)) {
			continue;
		}

		const definition = getProductDefinition(productId);
		const trendMultiplier = resolveTrendMultiplier(definition.dynamics.trend, input.game.day);
		initialDemand[productId] = Math.max(0, Math.round((demand ?? 0) * trendMultiplier));
	}
	const totalUnitsSoldByProduct = new Map<ProductId, number>();
	const productReports = new Map<string, DailyProductReport[]>();
	const marketReports: DailyMarketReport[] = [];
	const marketCityId = isWorldCityId(input.city.id) ? input.city.id : null;
	const capacityRemaining = new Map(input.storeCapacity);
	const cityStoreIds = new Set(
		input.game.stores.filter((store) => store.cityId === input.city.id).map((store) => store.id)
	);
	const storesById = new Map(
		input.game.stores.map((store) => [store.id, cloneStoreForStock(store)])
	);
	const productAging = new Map<string, Map<ProductId, ProductInventoryAgingResult>>();

	for (const storeId of cityStoreIds) {
		const store = storesById.get(storeId)!;
		const agingByProduct = new Map<ProductId, ProductInventoryAgingResult>();
		const products = store.products.map((product) => {
			const definition = getProductDefinition(product.productId);
			if (!definition) {
				return product;
			}

			const aging = applyProductInventoryAging({
				product,
				definition,
				closingDay: input.game.day
			});
			agingByProduct.set(product.productId, aging);
			return aging.product;
		});
		store.products = products;
		productAging.set(storeId, agingByProduct);
	}

	for (const productId of Object.keys(initialDemand).filter(isProductId).sort()) {
		const productDefinition = getProductDefinition(productId);

		if (!productDefinition) {
			continue;
		}

		const sellers = getEligibleProductSellers(input.game, input.city.id, productId);
		const totalScore = sellers.reduce(
			(sum, store) => sum + brandedSellerScore(store, productId),
			0
		);

		if (totalScore <= 0) {
			continue;
		}
		const market = resolveProductMarketShare(
			input.game.competitors.filter((competitor) => competitor.cityId === input.city.id),
			input.activeModifiers ?? getActiveMarketModifiers(input.game),
			productDefinition,
			totalScore,
			input.game.day
		);
		const cityDemandPool = initialDemand[productId] ?? 0;
		const playerDemandPool = Math.round(cityDemandPool * market.playerShare);
		if (marketCityId !== null) {
			marketReports.push({
				cityId: marketCityId,
				productId,
				cityDemandPool,
				playerDemandPool,
				playerShare: market.playerShare,
				playerShareDelta: latestPlayerShareDelta(
					input.game,
					input.city.id,
					productId,
					market.playerShare
				),
				playerAttractionScore: market.playerAttractionScore,
				competitors: market.competitors
			});
		}

		for (const store of sellers) {
			const currentStore = storesById.get(store.id)!;
			const product = currentStore.products.find((candidate) => candidate.productId === productId)!;
			const demandShare = brandedSellerScore(store, productId) / totalScore;
			const policyDemand = sellerPolicyDemand(
				playerDemandPool,
				demandShare,
				effectivePolicyByStoreId.get(store.id)!
			);
			const brandEconomics = resolveBrandEconomics(productDefinition, product.brandId);
			const marketDynamics = resolveProductMarketDynamics({
				product,
				definition: productDefinition,
				day: input.game.day
			});
			const priceMultiplier = priceDemandMultiplier(productDefinition, product.sellingPrice);
			const desiredUnits = Math.max(
				0,
				Math.round(
					policyDemand *
						brandEconomics.demandMultiplier *
						marketDynamics.obsolescenceMultiplier *
						priceMultiplier *
						randomBetween(input.rng, 0.94, 1.06)
				)
			);
			const capacity = Math.max(0, Math.floor(capacityRemaining.get(store.id) ?? 0));
			const sellableDemand = Math.min(desiredUnits, capacity);
			const stock = getStoreProductStock(product);
			const stockoutLostDemand = Math.max(0, sellableDemand - stock);
			const unitsSold = Math.min(sellableDemand, stock);
			const demandMissed = Math.max(0, desiredUnits - unitsSold);
			const soldProduct = consumeStoreProductStock(product, unitsSold);
			const endingStock = getStoreProductStock(soldProduct);
			const revenueMultiplier = getStoreRevenueMultiplier(store.level);
			const baseRevenue = Math.round(unitsSold * product.sellingPrice * revenueMultiplier);
			const effectiveSellingPrice = product.sellingPrice * marketDynamics.markdownMultiplier;
			const revenue = Math.round(unitsSold * effectiveSellingPrice * revenueMultiplier);
			const costOfGoods = Math.round(unitsSold * brandEconomics.unitCost);
			const aging = productAging.get(store.id)?.get(productId);

			currentStore.products = currentStore.products.map((candidate) =>
				candidate.productId === productId ? soldProduct : candidate
			);
			capacityRemaining.set(store.id, capacity - unitsSold);
			totalUnitsSoldByProduct.set(
				productId,
				(totalUnitsSoldByProduct.get(productId) ?? 0) + unitsSold
			);
			appendProductReport(productReports, store.id, {
				productId,
				brandId: product.brandId,
				name: productDefinition.name,
				unitsSold,
				demandMissed,
				stockoutLostDemand,
				revenue,
				costOfGoods,
				grossMargin: revenue - costOfGoods,
				endingStock,
				warehouseUnits: 0,
				warehouseValue: 0,
				importedUnits: 0,
				importCost: brandEconomics.unitCost,
				importSpend: 0,
				wasteUnits: aging?.wasteUnits ?? 0,
				wasteValue: aging?.wasteValue ?? 0,
				shrinkUnits: aging?.shrinkUnits ?? 0,
				shrinkValue: aging?.shrinkValue ?? 0,
				averageAgeDays: aging?.averageAgeDays ?? null,
				oldestSellableAgeDays: aging?.oldestSellableAgeDays ?? null,
				trendMultiplier: marketDynamics.trendMultiplier,
				obsolescenceMultiplier: marketDynamics.obsolescenceMultiplier,
				baseSellingPrice: product.sellingPrice,
				effectiveSellingPrice,
				markdownAmount: Math.max(0, baseRevenue - revenue)
			});
		}
	}

	const stores = [...storesById.values()].map((store) => ({
		...store,
		stockHealth: calculateStockHealth(store.products)
	}));
	const remainingDemand: RetailDemandProfile = Object.fromEntries(
		Object.entries(initialDemand).map(([productId, demand]) => [
			productId,
			Math.max(0, demand - (totalUnitsSoldByProduct.get(productId as ProductId) ?? 0))
		])
	);

	return { stores, productReports, initialDemand, remainingDemand, productAging, marketReports };
}

function getActiveMarketModifiers(game: Pick<GameState, 'events' | 'day'>): ActiveEventModifier[] {
	return game.events.activeModifiers.filter((modifier) =>
		isModifierActiveOnDay(modifier, game.day)
	);
}

function latestPlayerShareDelta(
	game: Pick<GameState, 'reports'>,
	cityId: string,
	productId: ProductId,
	playerShare: number
): number | null {
	for (let index = game.reports.length - 1; index >= 0; index -= 1) {
		const marketReports = game.reports[index]!.marketReports ?? [];
		const previous = marketReports.find(
			(marketReport) => marketReport.cityId === cityId && marketReport.productId === productId
		);
		if (previous) return playerShare - previous.playerShare;
	}
	return null;
}

function roundedFiniteOrFallback(value: number | undefined, fallback: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return fallback;
	}

	return Math.round(value);
}

function finiteOrFallback(value: number | undefined, fallback: number): number {
	if (typeof value !== 'number' || !Number.isFinite(value)) {
		return fallback;
	}

	return value;
}

function lotCompatibleOrFallback(value: number | undefined, fallback: number): number {
	if (!isLotCompatibleQuantity(value)) {
		return fallback;
	}

	return value;
}

function isLotCompatibleQuantity(value: number | undefined): value is number {
	return (
		typeof value === 'number' &&
		Number.isSafeInteger(value) &&
		value >= 0 &&
		value < Number.MAX_SAFE_INTEGER
	);
}

function roundStockDefault(value: number): number {
	return Math.round(value + 1e-9);
}

function getStockTargetRatio(product: StoreProduct): number {
	if (product.targetStock <= 0) {
		return 1;
	}

	return getStoreProductStock(product) / product.targetStock;
}

function getMarketingDemandMultiplier(marketing: CompanyPolicy['marketing']): number {
	if (marketing === 'none') {
		return 0.92;
	}

	if (marketing === 'promotions') {
		return 1.16;
	}

	if (marketing === 'loyalty') {
		return 1.08;
	}

	return 1.06;
}

function getPricingDemandMultiplier(pricing: CompanyPolicy['pricing']): number {
	if (pricing === 'discount') {
		return 1.08;
	}

	if (pricing === 'premium') {
		return 0.93;
	}

	return 1;
}

export function getPolicyDemandMultiplier(
	policy: Pick<CompanyPolicy, 'marketing' | 'pricing'>
): number {
	return (
		getMarketingDemandMultiplier(policy.marketing) * getPricingDemandMultiplier(policy.pricing)
	);
}

export function sellerPolicyDemand(
	rawPool: number,
	share: number,
	policy: Pick<CompanyPolicy, 'marketing' | 'pricing'>
): number {
	return rawPool * share * getPolicyDemandMultiplier(policy);
}

function getCityStoreProducts(stores: Store[]): ProductDefinition[] {
	const products = new Map<ProductId, ProductDefinition>();

	for (const store of stores) {
		const startingProductIds = getArchetype(store.archetypeId).startingProductIds;
		for (const product of store.products) {
			if (!startingProductIds.includes(product.productId)) continue;
			const definition = getProductDefinition(product.productId);
			if (definition) {
				products.set(product.productId, definition);
			}
		}
	}

	return [...products.values()];
}

function cloneStoreForStock(store: Store): Store {
	return {
		...store,
		products: store.products.map((product) => ({
			...product,
			lots: product.lots.map((lot) => ({ ...lot }))
		}))
	};
}

/**
 * Player stores in `cityId` that can sell `productId`, strongest category
 * score first. Exported for the opening estimator, which projects a
 * prospective entrant through the same seller set as the daily simulation.
 */
export function getEligibleProductSellers(
	game: GameState,
	cityId: string,
	productId: ProductId
): Store[] {
	return game.stores
		.filter(
			(store) =>
				store.cityId === cityId &&
				getArchetype(store.archetypeId).startingProductIds.includes(productId) &&
				store.products.some((product) => product.productId === productId)
		)
		.sort(
			(left, right) =>
				scoreStoreForCategory(right, productId) - scoreStoreForCategory(left, productId) ||
				compareCodeUnitStrings(left.id, right.id)
		);
}

function scoreStoreForCategory(store: Store, productId: ProductId): number {
	if (!store.products.some((product) => product.productId === productId)) {
		return 0;
	}

	return baseSellerScore(
		store.reputation,
		store.staffCapacity,
		getProductDefinition(productId).dynamics.reputationSensitivity
	);
}

function compareCodeUnitStrings(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

/** Exported for the opening estimator's demand-chain projection. */
export function priceDemandMultiplier(product: ProductDefinition, sellingPrice: number): number {
	const ratio = sellingPrice / Math.max(1, product.defaultSellingPrice);
	const penalty = (ratio - 1) * product.priceSensitivity;

	return Math.max(0.18, Math.min(1.35, 1 - penalty));
}

function appendProductReport(
	reports: Map<string, DailyProductReport[]>,
	storeId: string,
	report: DailyProductReport
): void {
	reports.set(storeId, [...(reports.get(storeId) ?? []), report]);
}

function isProductId(value: string): value is ProductId {
	return Object.hasOwn(PRODUCTS, value);
}
