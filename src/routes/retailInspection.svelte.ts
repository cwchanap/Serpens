import { selectRetailInspector } from './mapInspectorRoute';
import { summarizeReports } from '$lib/game/reports';
import { resolveWorldCityId } from '$lib/game/cityInventory';
import type {
	BrandId,
	City,
	CityTile,
	DailyStoreReport,
	GameState,
	ProductId,
	Store,
	StoreProduct,
	StoreProductPatch,
	WorldCityId
} from '$lib/game/types';
import type {
	GameRouteCommitResult,
	GameRouteController,
	MutationAvailability
} from './gameRouteController';

/** Store-detail command port: the retail mutations the inspection drives. */
export type RetailInspectionCommands = Pick<
	GameRouteController,
	| 'upgradeStore'
	| 'updateStoreSellingPrice'
	| 'updateStoreInventoryTargets'
	| 'updateStoreProductBrand'
>;

interface RetailInspectionOptions {
	getGame(): GameState | null;
	getCity(): City;
	getSelectedTileId(): string | null;
	getAvailability(): MutationAvailability;
	commands: RetailInspectionCommands;
	/** Clears the map session's retail-tile selection (inspector dismissal). */
	onClearRetailSelection(): void;
	/** Opens the management Stores panel focused on a retail city. */
	onManageSupply(retailCityId: WorldCityId): void;
	/** Opens the supply planner for one product. */
	onPlanProduct(productId: ProductId): void;
}

/**
 * Retail inspection owner: the selected retail tile/store with its latest
 * report, the product whose shelf is open beside the store, the individual
 * edit permission flags and the guarded store-product mutations. Dismissing
 * the inspector also clears the map selection through the root callback.
 */
export function createRetailInspection(options: RetailInspectionOptions) {
	const selected = $derived(
		selectRetailInspector(options.getGame(), options.getCity(), options.getSelectedTileId())
	);
	// Transient and never persisted.
	let openProductId = $state<ProductId | null>(null);
	let shelfRevision = $state(0);
	let shelfTakesFocus = $state(true);
	const openProduct = $derived(
		selected.selectedStore?.products.find((product) => product.productId === openProductId) ?? null
	);
	const summary = $derived.by(() => {
		const game = options.getGame();
		return game ? summarizeReports(game.reports) : summarizeReports([]);
	});
	const latestReport = $derived.by<DailyStoreReport | null>(() => {
		const store = selected.selectedStore;
		return store
			? (summary.latest?.storeReports.find((report) => report.storeId === store.id) ?? null)
			: null;
	});
	const canUpgradeStore = $derived(options.getAvailability().upgradeStore);
	const canUpdateSellingPrice = $derived(options.getAvailability().updateStoreSellingPrice);
	const canUpdateInventoryTargets = $derived(options.getAvailability().updateStoreInventoryTargets);
	const canUpdateBrand = $derived(options.getAvailability().updateStoreProductBrand);

	function manageSupplySource(retailCityId: string): void {
		const cityId = resolveWorldCityId(retailCityId);
		if (!cityId) return;
		options.onManageSupply(cityId);
	}

	function planSupplyProduct(productId: ProductId): void {
		options.onPlanProduct(productId);
	}

	async function changeStoreProduct(
		storeId: string,
		productId: ProductId,
		patch: StoreProductPatch
	): Promise<GameRouteCommitResult | null> {
		// null = pre-command: no game, unknown product, or the mutation command
		// is unavailable in this run. Otherwise the controller result is passed
		// through unchanged so callers can acknowledge truthfully.
		const game = options.getGame();
		if (!game) {
			return null;
		}
		const product = game.stores
			.find((store) => store.id === storeId)
			?.products.find((candidate) => candidate.productId === productId);
		if (!product) {
			return null;
		}

		if (patch.sellingPrice !== undefined) {
			if (!options.getAvailability().updateStoreSellingPrice) return null;
			return options.commands.updateStoreSellingPrice(storeId, productId, patch.sellingPrice);
		}
		if (!options.getAvailability().updateStoreInventoryTargets) return null;
		return options.commands.updateStoreInventoryTargets(
			storeId,
			productId,
			patch.reorderThreshold ?? product.reorderThreshold,
			patch.targetStock ?? product.targetStock
		);
	}

	async function upgradeStore(storeId: string): Promise<GameRouteCommitResult | null> {
		if (!options.getGame() || !options.getAvailability().upgradeStore) return null;
		return options.commands.upgradeStore(storeId);
	}

	function changeStoreProductBrand(storeId: string, productId: ProductId, brandId: BrandId): void {
		if (!options.getGame() || !options.getAvailability().updateStoreProductBrand) return;
		void options.commands.updateStoreProductBrand(storeId, productId, brandId);
	}

	function closeInspector(): void {
		options.onClearRetailSelection();
		openProductId = null;
	}

	return {
		get selectedTile(): CityTile | null {
			return selected.selectedTile;
		},
		get selectedStore(): Store | null {
			return selected.selectedStore;
		},
		get latestReport(): DailyStoreReport | null {
			return latestReport;
		},
		/** Product whose shelf is open; null when closed or not sold by this store. */
		get openProduct(): StoreProduct | null {
			return openProduct;
		},
		get canUpgradeStore(): boolean {
			return canUpgradeStore;
		},
		get canUpdateSellingPrice(): boolean {
			return canUpdateSellingPrice;
		},
		get canUpdateInventoryTargets(): boolean {
			return canUpdateInventoryTargets;
		},
		get canUpdateBrand(): boolean {
			return canUpdateBrand;
		},
		/** Changes on every open, so opening the same product again starts a fresh shelf. */
		get shelfRevision(): number {
			return shelfRevision;
		},
		/** False while the store arrows walk through the stores, so they keep the focus. */
		get shelfTakesFocus(): boolean {
			return shelfTakesFocus;
		},
		/** Opens nothing for a product the selected store does not sell (yet). */
		openShelf(productId: ProductId, takeFocus = true): void {
			const sold = selected.selectedStore?.products.some((item) => item.productId === productId);
			openProductId = sold ? productId : null;
			shelfTakesFocus = takeFocus;
			shelfRevision += 1;
		},
		closeShelf(): void {
			openProductId = null;
		},
		closeInspector,
		manageSupplySource,
		planSupplyProduct,
		changeStoreProduct,
		upgradeStore,
		changeStoreProductBrand
	};
}

export type RetailInspection = ReturnType<typeof createRetailInspection>;
