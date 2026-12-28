<script module lang="ts">
	import type { GameRouteController } from './gameRouteController';

	/** Inspector command port: local industry/rail edits and the store's rules. */
	export type MapInspectorCommands = Pick<
		GameRouteController,
		| 'upgradeIndustrialBuilding'
		| 'demolishIndustrialBuilding'
		| 'upgradeRail'
		| 'demolishRail'
		| 'updatePolicy'
		| 'setPolicyOverride'
		| 'clearPolicyOverrideField'
	>;
</script>

<script lang="ts">
	import GameDrawer from '$lib/components/game/GameDrawer.svelte';
	import IndustryTileInspector from '$lib/components/game/IndustryTileInspector.svelte';
	import LogisticsRouteInspector from '$lib/components/game/LogisticsRouteInspector.svelte';
	import RailSegmentInspector from '$lib/components/game/RailSegmentInspector.svelte';
	import ProductShelf from '$lib/components/game/ProductShelf.svelte';
	import StoreDrawer from '$lib/components/game/StoreDrawer.svelte';
	import TileInspector from '$lib/components/game/TileInspector.svelte';
	import WorldCityDetails from '$lib/components/game/WorldCityDetails.svelte';
	import type { RecurringRouteInput } from '$lib/game/interCityLogistics';
	import { buildRailNetwork, deriveRailSegments, type RailSegment } from '$lib/game/rail';
	import { getStoreOrdinal } from '$lib/game/state';
	import { storeDisplayName } from '$lib/i18n/gameCopy';
	import { selectIndustryInspector, selectInspectorRailSegments } from './mapInspectorRoute';
	import { createRuleSetter } from './policyRules';
	import type { PlacementBlockReason } from '$lib/game/placementPreview';
	import type { GameState, ProductId } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import type { MutationAvailability } from './gameRouteController';
	import type { MapSession } from './mapSession.svelte';
	import type { RetailInspection } from './retailInspection.svelte';

	interface Props {
		/** Map session: selected ids, active cities and logistics views. */
		session: MapSession;
		retail: RetailInspection;
		game: GameState | null;
		fallback: GameState;
		i18n: I18nBundle;
		availability: MutationAvailability;
		disabledReason: string | null;
		mode: 'sandbox' | 'scenario';
		isPlacementActive: boolean;
		placementFeedback: PlacementBlockReason | null;
		isRailActive: boolean;
		commands: MapInspectorCommands;
		plannerProductIds: readonly ProductId[];
		allowedProductIds: readonly ProductId[];
		onAddIndustryRoute?: (preset: RecurringRouteInput) => void;
		onManageLogisticsRoute: (routeId: string) => void;
		onBuildWarehouse?: () => void;
		onBuildRailFromBuilding?: (buildingId: string) => void;
		/** Shows another store, also in another city. */
		onSelectStore: (storeId: string) => void;
		/** Opens the Staff drawer for the store's team. */
		onManageStaff: () => void;
	}

	let {
		session,
		retail,
		game,
		fallback,
		i18n,
		availability,
		disabledReason,
		mode,
		isPlacementActive,
		placementFeedback,
		isRailActive,
		commands,
		plannerProductIds,
		allowedProductIds,
		onAddIndustryRoute,
		onManageLogisticsRoute,
		onBuildWarehouse,
		onBuildRailFromBuilding,
		onSelectStore,
		onManageStaff
	}: Props = $props();

	const panelGame = $derived(game ?? fallback);
	const industry = $derived(
		selectIndustryInspector(game, session.activeIndustryCity, session.selectedIndustryTileId)
	);
	// Cached rail model: the network depends only on the industry city's rails
	// and buildings, never on the selected tile, so tile changes reuse it. It
	// is read lazily — hidden, build-active and invalid selections never build
	// the network.
	const industryRailSegments = $derived.by<RailSegment[]>(() => {
		const currentGame: GameState | null = game;
		if (!currentGame) return [];
		const network = buildRailNetwork(session.activeIndustryCity);
		return deriveRailSegments(network, currentGame.industrialBuildings);
	});
	const showRetailInspector = $derived(
		retail.selectedTile !== null && (!isPlacementActive || placementFeedback !== null)
	);
	const showIndustryInspector = $derived(
		industry.selectedIndustryTile !== null && (!isPlacementActive || placementFeedback !== null)
	);
	const selectedRailSegments = $derived(
		showIndustryInspector
			? selectInspectorRailSegments(
					session.activeIndustryCity,
					session.selectedIndustryTileId,
					isRailActive,
					() => industryRailSegments
				)
			: null
	);
	const showLogisticsRouteInspector = $derived(
		session.activeMapView === 'world' && session.selectedLogisticsRoute !== null
	);
	const selectedWorldCityStatus = $derived(
		session.activeMapView === 'world' && session.selectedWorldCityId
			? (session.worldCityStatuses.find(
					(status) => status.city.id === session.selectedWorldCityId
				) ?? null)
			: null
	);
	// Industrial demolition stays sandbox-only; rail edits stay capability-gated.
	const canDemolishIndustryBuilding = $derived(mode === 'sandbox' && game !== null);

	type DrawerSelection =
		| { kind: 'retail-store'; key: string; title: string; closeLabel: string }
		| { kind: 'retail-tile'; key: string; title: string; closeLabel: string }
		| { kind: 'rail-segment'; key: string; title: string; closeLabel: string }
		| { kind: 'industry-tile'; key: string; title: string; closeLabel: string }
		| { kind: 'logistics-route'; key: string; title: string; closeLabel: string }
		| { kind: 'world-city'; key: string; title: string; closeLabel: string };

	const storeTitle = $derived.by(() => {
		const store = retail.selectedStore;
		if (!store) return '';
		return storeDisplayName(store, getStoreOrdinal(panelGame.stores, store.id), i18n);
	});

	const selection = $derived.by<DrawerSelection | null>(() => {
		if (showRetailInspector && retail.selectedTile) {
			if (retail.selectedStore) {
				return {
					kind: 'retail-store',
					// One key for every store: the arrows keep focus and an open details view.
					key: 'retail-store',
					title: storeTitle,
					closeLabel: i18n.t('storeDrawer.close')
				};
			}
			return {
				kind: 'retail-tile',
				key: `retail-tile:${retail.selectedTile.id}`,
				title: i18n.t('route.inspectors.retailDetails'),
				closeLabel: i18n.t('tileInspector.close')
			};
		}
		if (showLogisticsRouteInspector && session.selectedLogisticsRoute) {
			return {
				kind: 'logistics-route',
				key: `logistics-route:${session.selectedLogisticsRoute.route.id}`,
				title: i18n.t('logisticsRouteInspector.ariaLabel'),
				closeLabel: i18n.t('logisticsRouteInspector.close')
			};
		}
		if (selectedRailSegments && showIndustryInspector) {
			return {
				kind: 'rail-segment',
				key: 'rail-segment',
				title: i18n.t('railSegmentInspector.title'),
				closeLabel: i18n.t('industryTileInspector.close')
			};
		}
		if (showIndustryInspector && industry.selectedIndustryTile) {
			return {
				kind: 'industry-tile',
				key: `industry-tile:${industry.selectedIndustryTile.id}`,
				title: i18n.t('route.inspectors.industryDetails'),
				closeLabel: i18n.t('industryTileInspector.close')
			};
		}
		if (selectedWorldCityStatus) {
			return {
				kind: 'world-city',
				key: `world-city:${selectedWorldCityStatus.city.id}`,
				title: i18n.t('worldMap.cityDetails'),
				closeLabel: i18n.t('worldMap.closeCityDetails')
			};
		}
		return null;
	});

	// The other selection cards are old content until their redesign ticket lands.
	const drawerVariant = $derived(selection?.kind === 'retail-store' ? 'normal' : 'wide');
	const disallowedProduct = $derived(
		retail.openProduct !== null && !allowedProductIds.includes(retail.openProduct.productId)
	);

	function closeSelection(): void {
		switch (selection?.kind) {
			case 'retail-store':
			case 'retail-tile':
				retail.closeInspector();
				break;
			case 'rail-segment':
			case 'industry-tile':
				session.clearSelection('industryTile');
				break;
			case 'logistics-route':
				session.clearSelection('logisticsRoute');
				break;
			case 'world-city':
				session.clearSelection('worldCity');
				break;
		}
	}

	const setRule = createRuleSetter({
		getHasGame: () => game !== null,
		getAvailability: () => availability,
		getCommands: () => commands
	});

	function upgradeRailSegment(segmentId: string): void {
		if (game && availability.upgradeRail) {
			void commands.upgradeRail(session.activeIndustryCity.id, segmentId);
		}
	}

	function demolishRailSegment(segmentId: string): void {
		if (game && availability.demolishRail) {
			void commands.demolishRail(session.activeIndustryCity.id, segmentId);
		}
	}
</script>

{#snippet shelf()}
	{#if retail.selectedStore && retail.openProduct}
		{#key `${retail.selectedStore.id}:${retail.openProduct.productId}:${retail.shelfRevision}`}
			<ProductShelf
				{i18n}
				game={panelGame}
				store={retail.selectedStore}
				product={retail.openProduct}
				latestReport={retail.latestReport}
				takeFocus={retail.shelfTakesFocus}
				onClose={retail.closeShelf}
				onUpdate={retail.changeStoreProduct}
				onUpdateBrand={retail.changeStoreProductBrand}
				onManageSupplySource={retail.manageSupplySource}
				onPlanSupply={retail.planSupplyProduct}
				canUpdateSellingPrice={retail.canUpdateSellingPrice && !disallowedProduct}
				canUpdateInventoryTargets={retail.canUpdateInventoryTargets && !disallowedProduct}
				canUpdateBrand={retail.canUpdateBrand && !disallowedProduct}
				canPlanSupply={plannerProductIds.includes(retail.openProduct.productId)}
				{disabledReason}
			/>
		{/key}
	{/if}
{/snippet}

{#if selection}
	{#key selection.key}
		<GameDrawer
			title={selection.title}
			closeLabel={selection.closeLabel}
			onClose={closeSelection}
			variant={drawerVariant}
			titleHidden={selection.kind === 'retail-store'}
			pane={selection.kind === 'retail-store' && retail.openProduct ? shelf : undefined}
		>
			{#if selection.kind === 'retail-store' && retail.selectedStore}
				<StoreDrawer
					{i18n}
					game={panelGame}
					store={retail.selectedStore}
					latestReport={retail.latestReport}
					openProductId={retail.openProduct?.productId ?? null}
					onOpenProduct={(productId) => retail.openShelf(productId)}
					{onSelectStore}
					{onManageStaff}
					onUpgradeStore={retail.upgradeStore}
					onSetRule={setRule}
					canUpgradeStore={retail.canUpgradeStore}
					canUpdateRules={availability.scopedPolicy}
					{disabledReason}
				/>
			{:else if selection.kind === 'retail-tile' && retail.selectedTile}
				<TileInspector tile={retail.selectedTile} {i18n} />
			{:else if selection.kind === 'logistics-route' && session.selectedLogisticsRoute}
				<LogisticsRouteInspector
					route={session.selectedLogisticsRoute}
					{i18n}
					onManageRoute={onManageLogisticsRoute}
				/>
			{:else if selection.kind === 'rail-segment' && selectedRailSegments}
				<RailSegmentInspector
					game={panelGame}
					cityId={session.activeIndustryCity.id}
					segments={selectedRailSegments}
					allSegments={industryRailSegments}
					{i18n}
					onUpgradeSegment={upgradeRailSegment}
					onDemolishSegment={demolishRailSegment}
					canUpgradeRail={availability.upgradeRail}
					canDemolishRail={availability.demolishRail}
					{disabledReason}
				/>
			{:else if selection.kind === 'industry-tile' && industry.selectedIndustryTile}
				<IndustryTileInspector
					game={panelGame}
					tile={industry.selectedIndustryTile}
					building={industry.selectedIndustryBuilding}
					{i18n}
					onUpgradeBuilding={(buildingId) => {
						if (!game || !availability.upgradeIndustrialBuilding) return;
						void commands.upgradeIndustrialBuilding(buildingId);
					}}
					onAddRoute={onAddIndustryRoute}
					onDemolishBuilding={(buildingId) => {
						if (!game || !canDemolishIndustryBuilding) return;
						void commands.demolishIndustrialBuilding(buildingId);
					}}
					{onBuildWarehouse}
					onBuildRailFrom={onBuildRailFromBuilding}
					canDemolishBuilding={canDemolishIndustryBuilding}
					canUpgradeBuilding={availability.upgradeIndustrialBuilding}
					{disabledReason}
				/>
			{:else if selection.kind === 'world-city' && selectedWorldCityStatus}
				<WorldCityDetails
					status={selectedWorldCityStatus}
					{i18n}
					onOpenCity={(cityId) => {
						if (session.allowedWorldCityIds.includes(cityId as never)) {
							void session.openWorldCity(cityId as never);
						}
					}}
					onFinanceCity={(cityId) => {
						session.reviewWorldCityFinancing(cityId as never);
					}}
					canOpenWorldCity={availability.openWorldCity}
					canFinanceWorldCity={availability.financeWorldCity}
					allowedCityIds={session.allowedWorldCityIds}
					{disabledReason}
					logisticsRouteSummaries={session.logisticsRouteSummaries}
					latestDeliveredTransfer={session.latestDeliveredTransfer}
				/>
			{/if}
		</GameDrawer>
	{/key}
{/if}
