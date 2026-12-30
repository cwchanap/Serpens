import type { GameState, IndustrialBuildingTypeId, ProductId, WorldCityId } from '$lib/game/types';
import type { SupplyPlannerHorizonDays } from '$lib/game/supplyPlanner';
import {
	buildSupplyPlan,
	type SupplyPlannerAction,
	type SupplyPlannerActionAvailability,
	type SupplyPlannerResult
} from '$lib/game/supplyPlannerActions';
import {
	deriveSupplyPlannerResult,
	getSupplyPlannerProductIds,
	handoffSupplyPlannerAction,
	resolveSupplyPlannerProductId,
	type SupplyPlannerHandoffHost,
	type SupplyPlannerUiContext
} from './supplyPlannerRoute';
import type { MutationAvailability } from './gameRouteController';

/** Initial forecast horizon retained from the original route context. */
const INITIAL_HORIZON_DAYS: SupplyPlannerHorizonDays = 30;

interface SupplyPlannerUiOptions {
	getGame(): GameState | null;
	getRetailCityId(): WorldCityId;
	getAllowedProductIds(): readonly ProductId[];
	getAllowedIndustryBuildingTypeIds(): readonly IndustrialBuildingTypeId[];
	getAllowedIndustrialPlacements(): ReadonlySet<string> | null;
	getAvailability(): MutationAvailability;
	/** Root-owned bridge, built per action so permissions read live. */
	createHost(): SupplyPlannerHandoffHost;
	/** Whether the Supply tray's advisor tab is the open panel. */
	isAdvisorTabActive(): boolean;
	/** Opens the Supply/advisor tab through the page's one-panel helper. */
	onOpenAdvisor(): void;
	/** Calculation seam mirroring deriveSupplyPlannerResult's buildPlan parameter. */
	buildPlan?: typeof buildSupplyPlan;
}

/**
 * Page-lived supply advisor owner. The instance outlives the advisor tab (the
 * host component unmounts it when the tab is closed), so the chosen category
 * and horizon stay durable across reopen. Open state belongs to the management
 * owner; this owner only reads whether its tab is active. The plan calculation
 * stays behind that gate and only reads the immutable live game, which must be
 * a plain object (held in `$state.raw` by the route), not a deep `$state`
 * proxy: the planner structured-clones inventory, transfer orders and routes.
 * Actions re-derive the recommendation from live getters before dispatching.
 */
export function createSupplyPlannerUi(options: SupplyPlannerUiOptions) {
	const buildPlan = options.buildPlan ?? buildSupplyPlan;
	let context = $state<SupplyPlannerUiContext>({
		productId: null,
		horizonDays: INITIAL_HORIZON_DAYS
	});
	const isOpen = $derived(options.isAdvisorTabActive());

	const productIds = $derived.by(() =>
		getSupplyPlannerProductIds(
			options.getGame(),
			options.getRetailCityId(),
			options.getAllowedProductIds()
		)
	);
	// The fallback never writes back: an invalid chosen category must not be
	// destroyed while its product list is temporarily unavailable.
	const effectiveProductId = $derived(resolveSupplyPlannerProductId(context, productIds));
	// Planner candidate affordability is cash-only (game.cash >= buildCost),
	// so the planner must not advertise build actions when only the finance
	// command is available. The build-menu UI still supports both paths.
	const availability = $derived.by<SupplyPlannerActionAvailability>(() => {
		const mutationAvailability = options.getAvailability();
		return {
			canBuildIndustry: mutationAvailability.buildIndustrialBuilding,
			canUpgradeIndustry: mutationAvailability.upgradeIndustrialBuilding,
			canBuildRail: mutationAvailability.buildRail,
			canManageLogistics: mutationAvailability.manageLogistics,
			canSetRetailSupplySource: mutationAvailability.setRetailSupplySource,
			allowedIndustryBuildingTypeIds: options.getAllowedIndustryBuildingTypeIds(),
			allowedIndustrialPlacements: options.getAllowedIndustrialPlacements()
		};
	});
	// Keep the calculation behind the advisor tab's open gate: no plan is
	// built for an unmounted tab, a pre-game route or a productless catalog.
	const result = $derived.by<SupplyPlannerResult | null>(() => {
		const game = options.getGame();
		if (!isOpen || !game || !effectiveProductId) return null;
		return deriveSupplyPlannerResult(
			{
				isOpen: true,
				game,
				retailCityId: options.getRetailCityId(),
				productId: effectiveProductId,
				availability
			},
			buildPlan
		);
	});

	function open(productId?: ProductId): void {
		if (productId !== undefined && productIds.includes(productId)) {
			context = { ...context, productId };
		}
		options.onOpenAdvisor();
	}

	function planProduct(productId: ProductId): void {
		if (!productIds.includes(productId)) return;
		context = { ...context, productId };
		options.onOpenAdvisor();
	}

	function selectProduct(productId: ProductId): void {
		if (!productIds.includes(productId)) return;
		context = { ...context, productId };
	}

	function selectHorizon(horizonDays: SupplyPlannerHorizonDays): void {
		context = { ...context, horizonDays };
	}

	function handleAction(action: SupplyPlannerAction): Promise<void> {
		// A closed advisor tab cannot dispatch, and the recommendation is always
		// re-derived from live getters so a stale displayed plan never hands
		// off (cash/routes/buildings/permissions may have changed).
		if (!isOpen) return Promise.resolve();
		const currentResult = deriveSupplyPlannerResult(
			{
				isOpen: true,
				game: options.getGame(),
				retailCityId: options.getRetailCityId(),
				productId: effectiveProductId,
				availability
			},
			buildPlan
		);
		if (!currentResult) return Promise.resolve();
		return handoffSupplyPlannerAction(action, currentResult, options.createHost());
	}

	return {
		get isOpen() {
			return isOpen;
		},
		get context(): SupplyPlannerUiContext {
			return context;
		},
		get productIds() {
			return productIds;
		},
		get effectiveProductId() {
			return effectiveProductId;
		},
		get availability() {
			return availability;
		},
		get result() {
			return result;
		},
		open,
		planProduct,
		selectProduct,
		selectHorizon,
		handleAction
	};
}

export type SupplyPlannerUi = ReturnType<typeof createSupplyPlannerUi>;
