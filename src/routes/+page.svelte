<script lang="ts">
	import { onMount } from 'svelte';
	import { innerHeight, innerWidth } from 'svelte/reactivity/window';
	import AlertColumn from '$lib/components/game/AlertColumn.svelte';
	import AudioSettings from '$lib/components/game/AudioSettings.svelte';
	import BottomBar from '$lib/components/game/BottomBar.svelte';
	import CashRecoveryGuidance from '$lib/components/game/CashRecoveryGuidance.svelte';
	import GameMenu from '$lib/components/game/GameMenu.svelte';
	import GameModal from '$lib/components/game/GameModal.svelte';
	import OpeningGuidance from '$lib/components/game/OpeningGuidance.svelte';
	import ShortcutCheatSheet from '$lib/components/game/ShortcutCheatSheet.svelte';
	import TimeControls from '$lib/components/game/TimeControls.svelte';
	import TopStrip from '$lib/components/game/TopStrip.svelte';
	import { isGameRouteCommitted } from '$lib/game/commandResult';
	import { buildAlertReadModel, EMPTY_ALERT_READ_MODEL } from '$lib/game/alertReadModel';
	import {
		buildStockStatusContextsByStore,
		collectGameAlerts,
		type GameAlert
	} from '$lib/game/alerts';
	import { isTypingElement } from '$lib/game/keyboardShortcuts';
	import type { DestinationEntry, DestinationOpenContext } from '$lib/game/navigation';
	import { localizeGameAlert } from '$lib/i18n/gameCopy';
	import type { LocalizedGameAlert } from '$lib/i18n/localizedTypes';
	import { buildMapNeeds } from '$lib/game/mapNeeds';
	import type { MapViewId } from '$lib/game/mapViewKeepAlive';
	import { encodeIndustrialPlacementKey } from '$lib/game/supplyPlannerActions';
	import { WORLD_CITY_CATALOG } from '$lib/game/world';
	import type { GameState, ProductId, WorldCityId } from '$lib/game/types';
	import type { SfxCueId } from '$lib/audio/audioCatalog';
	import { createSaveRepository } from '$lib/persistence/saveRepositoryFactory';
	import { createScenarioRepository } from '$lib/persistence/scenarioRepositoryFactory';
	import { resolveScenarioDefinition } from '$lib/scenarios/catalog';
	import {
		isLiveScenarioContentAllowed,
		shouldResetScenarioView,
		type ScenarioRouteIdentity
	} from './scenarioRoute';
	import type { ScenarioOperationError, ScenarioResult, ScenarioRun } from '$lib/scenarios/types';
	import {
		GameRouteController,
		createMutationAvailability,
		type GameRouteControllerState
	} from './gameRouteController';
	import { selectOverlayGates, type OverlayId, type OverlaySnapshot } from './routeOverlays';
	import { createRouteKeyboard, type RouteSelectionKind } from './routeKeyboard';
	import { createConstructionUi } from './constructionUi.svelte';
	import { createManagementUi } from './managementUi.svelte';
	import ConstructionControls from './ConstructionControls.svelte';
	import { createSupplyPlannerUi } from './supplyPlannerUi.svelte';
	import ManagementPanelHost from './ManagementPanelHost.svelte';
	import MapInspectorHost from './MapInspectorHost.svelte';
	import { selectIndustryInspector, selectSideDrawerOpen } from './mapInspectorRoute';
	import MapSurfaceHost from './MapSurfaceHost.svelte';
	import { createMapSession } from './mapSession.svelte';
	import { createRetailInspection } from './retailInspection.svelte';
	import { resolveMapAlertDestination } from './mapNavigationRoute';
	import type { SupplyPlannerHandoffHost } from './supplyPlannerRoute';
	import { nextMapActivityBatch, type MapActivityBatch } from '$lib/game/mapActivityFeedback';
	import {
		selectRouteGuidance,
		resolveGuidanceHandoff,
		type RouteGuidanceAction
	} from './routeGuidance';
	import { createRoutePreviewGame } from './routePreviewGame';
	import { createRouteAudio } from './routeAudio.svelte';
	import { createRouteLocale } from './routeLocale.svelte';
	import { createSimulationClock } from './simulationClock.svelte';
	import FinancePurchaseReviewHost from './FinancePurchaseReviewHost.svelte';
	import { isFinanceReviewEscapeOwned } from './financePurchaseReview';
	import { createSaveUi } from './saveUi.svelte';
	import { createScenarioUi } from './scenarioUi.svelte';
	import SavePanelHost from './SavePanelHost.svelte';
	import ScenarioCatalogHost from './ScenarioCatalogHost.svelte';
	import ScenarioMenuActions from './ScenarioMenuActions.svelte';
	import ScenarioProgressHost from './ScenarioProgressHost.svelte';
	import ScenarioResultsHost from './ScenarioResultsHost.svelte';

	const starterMapState = createRoutePreviewGame();

	let sandboxGame = $state.raw<GameState | null>(null);
	let activeScenarioRun = $state.raw<ScenarioRun | null>(null);
	let lastScenarioResult = $state.raw<ScenarioResult | null>(null);
	let lastScenarioBestUpdated = $state(false);
	let scenarioOperationError = $state<ScenarioOperationError | null>(null);
	let retryScenarioOperation = $state<(() => Promise<void>) | null>(null);
	let playMode = $state<'sandbox' | 'scenario'>('sandbox');
	let sandboxOpeningGuidanceDismissed = $state(false);
	// Measured height of the rendered guidance card — feeds --og-card-h on
	// .map-layout so the expanded scenario-progress panel caps above the card
	// and the placement plaque slots over it regardless of copy length (see
	// the *.opening-guidance-visible rules).
	let openingGuidanceCardHeight = $state(0);
	// Measured height of the challenge strip, so the world city list starts below it.
	let scenarioStripHeight = $state(0);
	// shortcut: mirrors compact frame chrome (70px top + 152px bottom);
	// measure the boxes if those tokens become content-dependent.
	const SHORT_LANDSCAPE_FRAME_VERTICAL_PX = 222;
	// 48px toggle plus an 8px gap to both the strip and the guidance card.
	const MAP_TOGGLE_UPPER_SLOT_SPACE_PX = 64;
	let scenarioCommandPending = $state(false);
	let scenariosReady = $state(false);
	let sandboxSaveRead = $state<'unresolved' | 'resolved' | 'failed'>('unresolved');
	// The latest accepted-change batch for map feedback. Only the route's accepted-change
	// observer replaces it; loads and adoptions never do.
	let mapActivity = $state<MapActivityBatch>({ seq: 0, activities: [] });
	const gameRouteController = new GameRouteController({
		createSaveRepository,
		createScenarioRepository,
		resolveScenarioDefinition,
		playSfx,
		onStateChange: synchronizeControllerState,
		onAcceptedGameChange: (previous, next) => {
			mapActivity = nextMapActivityBatch(mapActivity, previous, next);
		},
		onSaveSummary: (summary) => saves.acceptSummary(summary),
		onScenarioSummary: (summary) => scenarios.acceptSummary(summary),
		onScenarioTerminalRun: (run) => scenarios.acceptTerminalRun(run),
		onAutoSave: (metadata) => saves.acceptAutoSave(metadata),
		onAutoSaveError: (error) => saves.acceptAutoSaveError(error),
		// Read-only receiver: updates only the named selection atom.
		onReadOnlySelection: (kind, tileId) => session.acceptReadOnlySelection(kind, tileId)
	});
	let game = $derived(playMode === 'scenario' ? (activeScenarioRun?.game ?? null) : sandboxGame);
	// Boolean projection of `game` existence. The auto-tick `$effect` reads this
	// instead of `game` so a new game snapshot (policy edit, build, hire, stock
	// change, etc.) does not re-trigger the timer lifecycle and reset the
	// pending day delay.
	let hasGame = $derived(game !== null);
	let isCheatSheetOpen = $state(false);
	let isGameMenuOpen = $state(false);
	let typingFieldFocused = $state(false);
	// Locale owner: active locale, live i18n bundle and document language.
	const locale = createRouteLocale();
	let i18n = $derived(locale.i18n);
	let activeScenarioDefinition = $derived.by(() => scenarios.definition);
	let mutationAvailability = $derived(
		createMutationAvailability({
			playMode,
			pending: scenarioCommandPending,
			definition: activeScenarioDefinition,
			sandboxSaveRead
		})
	);
	let foundingSaveReadBlocked = $derived(
		playMode === 'sandbox' && game === null && sandboxSaveRead !== 'resolved'
	);
	let mutationDisabledReason = $derived(
		playMode === 'scenario'
			? i18n.t('buildMenu.unavailable')
			: foundingSaveReadBlocked
				? i18n.t(
						sandboxSaveRead === 'failed'
							? 'controlDesk.saveReadFailedHint'
							: 'controlDesk.saveReadPendingHint'
					)
				: null
	);
	let saveReadRetryPending = $state(false);
	let noticeHeight = $state(0);
	let showRetry = $derived(foundingSaveReadBlocked && sandboxSaveRead === 'failed');
	let worldCitySelectionAvailable = $derived(
		playMode === 'sandbox' ||
			(!scenarioCommandPending &&
				activeScenarioDefinition !== null &&
				activeScenarioDefinition.allowedCommands.includes('selectWorldCity'))
	);
	let allowedWorldCityIds = $derived.by(() =>
		WORLD_CITY_CATALOG.map((city) => city.id).filter((cityId) =>
			isLiveScenarioContentAllowed(playMode, activeScenarioDefinition, { kind: 'city', cityId })
		)
	);
	let allowedIndustrialPlacements = $derived.by<ReadonlySet<string> | null>(() => {
		if (playMode === 'sandbox' || !activeScenarioDefinition) return null;
		return new Set(
			activeScenarioDefinition.content.industrialPlacements.map((placement) =>
				encodeIndustrialPlacementKey(placement.cityId, placement.tileId, placement.buildingTypeId)
			)
		);
	});
	const destinationContext = $derived<DestinationOpenContext>({
		hasGame: game !== null,
		mode: playMode
	});
	// Management navigation owner: the open destination/tab and the
	// panel-scoped focus atoms. Panels own no game state; the host drives the
	// controller command port.
	const management = createManagementUi({
		getOpenContext: () => destinationContext,
		onOpen: () => closeOtherPanels()
	});
	// Map session owner: the active/visited views, the four selection ids,
	// the active cities with their headings and the world map read models.
	// Root keeps alert/guidance orchestration and calls the named operations.
	const session = createMapSession({
		getGame: () => game,
		getFallback: () => starterMapState,
		getI18n: () => i18n,
		getAvailability: () => mutationAvailability,
		getAllowedWorldCityIds: () => allowedWorldCityIds,
		getWorldSelectionAvailable: () => worldCitySelectionAvailable,
		getFocusedLogisticsRouteId: () => management.focusedLogisticsRouteId,
		tryConstructionClick: (kind, tileId) => construction.tryConstructionClick(kind, tileId),
		onCancelConstruction: () => construction.cancel(),
		onClearLogisticsFocus: () => management.clearLogisticsFocus(),
		onReviewPurchase: (purchase) => construction.review(purchase),
		onSelection: () => closeOtherPanels({ keepSelection: true, clearManagementFocus: true }),
		onViewChanged: () => retail.closeShelf(),
		commands: gameRouteController
	});
	const activeCityHasStore = $derived(
		(game?.stores ?? []).some((store) => store.cityId === session.activeRetailCity.id)
	);
	// Construction owner: build menu, armed placements, rail build session and
	// the financed-purchase review. Placement selections route through the map
	// session's placement operations.
	const construction = createConstructionUi({
		getGame: () => game,
		getRetailCity: () => session.activeRetailCity,
		getIndustryCity: () => session.activeIndustryCity,
		getFallback: () => starterMapState,
		getView: () => session.activeMapView,
		getMode: () => playMode,
		getDefinition: () => activeScenarioDefinition,
		getAvailability: () => mutationAvailability,
		getDisabledReason: () => mutationDisabledReason,
		getI18n: () => i18n,
		commands: gameRouteController,
		playSfx,
		onSelectPlacementTile: session.selectPlacementTile,
		onClearSelections: session.clearPlacementSelections,
		onFoundingPause: () => {
			clock.pause();
		},
		onMenuOpen: () => closeOtherPanels(),
		onStartPlacement: () => {
			session.setShowTracks(false);
			session.setInspectLand(false);
			closeOtherPanels({ clearManagementFocus: true });
		}
	});
	let allowedProductIds = $derived.by(() => {
		const productIds = [
			...new Set(
				(game?.stores ?? []).flatMap((store) => store.products.map((product) => product.productId))
			)
		];
		return productIds.filter((productId) =>
			isLiveScenarioContentAllowed(playMode, activeScenarioDefinition, {
				kind: 'product',
				productId
			})
		);
	});
	// Supply advisor owner: durable category/horizon context plus the lazy
	// plan calculation and live handoff revalidation. The advisor is an
	// ordinary Supply tab; this owner reads whether its tab is active.
	const planner = createSupplyPlannerUi({
		getGame: () => game,
		getRetailCityId: () => session.activeRetailCity.id as WorldCityId,
		getAllowedProductIds: () => allowedProductIds,
		getAllowedIndustryBuildingTypeIds: () => construction.allowedIndustryBuildingTypeIds,
		getAllowedIndustrialPlacements: () => allowedIndustrialPlacements,
		getAvailability: () => mutationAvailability,
		createHost: plannerHandoffHost,
		isAdvisorTabActive: () => management.isAdvisorTabActive(),
		onOpenAdvisor: () => management.openDestination('supply', 'advisor')
	});
	// Retail inspection owner: selected tile/store/report, the open product
	// shelf and the guarded store-product mutations.
	const retail = createRetailInspection({
		getGame: () => game,
		getCity: () => session.activeRetailCity,
		getSelectedTileId: () => session.selectedTileId,
		getAvailability: () => mutationAvailability,
		commands: gameRouteController,
		onClearRetailSelection: () => session.clearSelection('retailTile'),
		onManageSupply: (cityId) => management.openStores(cityId),
		onPlanProduct: (productId) => planner.planProduct(productId)
	});
	// Any side drawer (selection card or management), so the scenario strip
	// clears exactly when one covers its band.
	const sideDrawerOpen = $derived(
		selectSideDrawerOpen({
			retailSelectedTile: retail.selectedTile,
			industrySelectedTile: selectIndustryInspector(
				game,
				session.activeIndustryCity,
				session.selectedIndustryTileId
			).selectedIndustryTile,
			selectedLogisticsRoute: session.selectedLogisticsRoute,
			selectedWorldCityId: session.selectedWorldCityId,
			managementDestination: management.activeDestination,
			activeMapView: session.activeMapView,
			isPlacementActive: construction.isPlacementModeActive,
			placementFeedback: construction.placementFeedback
		})
	);
	const saves = createSaveUi({
		getGame: () => game,
		getI18n: () => i18n,
		getPlayMode: () => playMode,
		commands: gameRouteController,
		playSfx,
		onOpen: () => closeOtherPanels({ keepPlacement: true }),
		onLoaded: resetViewStateAfterLoad,
		// New Game's reset also leaves the world map: the founding view is the
		// retail map, and the dialog must not close onto a view where the Build
		// control is disabled.
		onNewGame: () => {
			resetViewStateAfterLoad();
			session.setView('retail');
		}
	});
	const scenarios = createScenarioUi({
		commands: gameRouteController,
		getActiveRun: () => activeScenarioRun,
		getResult: () => lastScenarioResult,
		getBestUpdated: () => lastScenarioBestUpdated,
		getError: () => scenarioOperationError,
		getRetry: () => retryScenarioOperation,
		getPending: () => scenarioCommandPending,
		getReady: () => scenariosReady,
		getMode: () => playMode,
		getGame: () => game,
		getI18n: () => i18n,
		resolveDefinition: resolveScenarioDefinition,
		onOpenCatalog: () => closeOtherPanels({ keepPlacement: true }),
		onResultsClosed: () => management.hide()
	});
	// Audio owner: controller lifecycle, preference mirror and view-pinned BGM.
	const audio = createRouteAudio({ getView: () => session.activeMapView });
	let stockContextsByStore = $derived.by(() =>
		game ? buildStockStatusContextsByStore(game) : null
	);
	let alerts = $derived.by((): LocalizedGameAlert[] => {
		const currentGame: GameState | null = game;
		// Caller-owned contexts: alert selection and localization share one
		// per-store resolution so the two paths cannot drift (HPA-1199 UAT #1).
		const stockContexts = stockContextsByStore;
		if (!currentGame || !stockContexts) {
			return [];
		}
		return collectGameAlerts(currentGame, stockContexts).map((alert) =>
			localizeGameAlert(currentGame, alert, i18n, stockContexts)
		);
	});
	let alertReadModel = $derived(
		game && stockContextsByStore
			? buildAlertReadModel(game, alerts, stockContextsByStore)
			: EMPTY_ALERT_READ_MODEL
	);
	let mapNeeds = $derived(buildMapNeeds(alertReadModel));
	let { openingGuidanceHint, showOpeningGuidance, cashRecoveryPlan } = $derived(
		selectRouteGuidance({
			game,
			alerts,
			playMode,
			scenarioId: activeScenarioRun?.definition.scenarioId ?? null,
			openingDismissed: sandboxOpeningGuidanceDismissed
		})
	);
	let cashRecoveryCrisisKind = $derived(cashRecoveryPlan?.alert.kind ?? null);
	// Writable derived: dismissing hides the card for the current crisis only.
	// It re-arms whenever the crisis clears or escalates to another alert kind.
	let cashRecoveryDismissed = $derived.by(() => {
		void cashRecoveryCrisisKind;
		return false;
	});
	let showCashRecovery = $derived(cashRecoveryPlan !== null && !cashRecoveryDismissed);
	const shortLandscapeMapControls = $derived(
		(innerWidth.current ?? 1440) >= 601 &&
			(innerWidth.current ?? 1440) <= 1140 &&
			(innerHeight.current ?? 900) <= 480
	);
	const guidanceStripGap = $derived(
		(innerHeight.current ?? 0) -
			SHORT_LANDSCAPE_FRAME_VERTICAL_PX -
			(scenarios.showProgress ? scenarioStripHeight : 0) -
			openingGuidanceCardHeight
	);
	const mapToggleBelowGuidance = $derived(
		shortLandscapeMapControls &&
			(showOpeningGuidance || showCashRecovery) &&
			openingGuidanceCardHeight > 0 &&
			guidanceStripGap < MAP_TOGGLE_UPPER_SLOT_SPACE_PX
	);
	// Read-only projection of existing owners, not a second overlay state authority.
	let overlaySnapshot = $derived.by<OverlaySnapshot>(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Rebuilt from owners, never mutated after publication.
		const openOverlays = new Set<OverlayId>();
		if (isFinanceReviewEscapeOwned(construction.purchaseReview)) openOverlays.add('finance-review');
		if (saves.isOpen) openOverlays.add('save-panel');
		if (scenarios.isCatalogOpen) openOverlays.add('scenario-catalog');
		if (scenarios.isResultsOpen) openOverlays.add('scenario-results');
		if (isCheatSheetOpen) openOverlays.add('cheat-sheet');
		if (isGameMenuOpen) openOverlays.add('game-menu');
		if (management.activeDestination === 'goals') openOverlays.add('goals');
		else if (management.activeDestination === 'events') openOverlays.add('events');
		else if (management.activeDestination !== null) openOverlays.add('management-panel');
		if (construction.isMenuOpen) openOverlays.add('build-menu');
		if (retail.openProduct !== null) openOverlays.add('product-shelf');
		return {
			openOverlays,
			isPlacementActive: construction.isPlacementModeActive,
			isRailBuildActive: construction.isRailActive,
			isFinanceReviewPending: construction.purchaseReview.confirmationPending,
			selected: {
				worldCity: session.selectedWorldCityId !== null,
				retailTile: session.selectedTileId !== null,
				industryTile: session.selectedIndustryTileId !== null,
				logisticsRoute: session.selectedLogisticsRouteId !== null
			},
			allowMenuFallback: false // Set from the current keyboard event, never stored.
		};
	});
	// Drawers, trays and selections keep time running; only modals and
	// placements stop it. The world map also lets time run.
	let {
		isMapPaused,
		stopsTime: simulationBlocked,
		railKeyboardEnabled
	} = $derived(selectOverlayGates(overlaySnapshot));
	let mapKeyboardEnabled = $derived(railKeyboardEnabled && !typingFieldFocused);
	// Simulation clock owner: pause/speed/tick atoms and the auto-tick timer.
	// Inputs stay primitive (existence/blocked); permission is fire-time only.
	const clock = createSimulationClock({
		getHasGame: () => hasGame,
		getBlocked: () => simulationBlocked,
		getCanAdvance: () => mutationAvailability.advanceDay,
		advanceDay: () => gameRouteController.advanceDay()
	});

	onMount(() => {
		// Automatic sandbox resume lives in the controller's initializeSaves: a
		// normal mount restores the persisted autosave (paused, like a manual
		// load) without a URL parameter. `ui-comparison` additionally marks the
		// restored sandbox as the comparison target so a concurrently persisted
		// challenge does not take over UI fixture pages.
		void saves.initialize().then(async () => {
			// The startup view reset belongs to adoption time, not here: it runs
			// synchronously in synchronizeControllerState when the adopted game
			// first appears, so any explicit user action after adoption (Resume,
			// a selection, an open panel) survives a stalled metadata read.
			const uiComparison = new URLSearchParams(window.location.search).get('ui-comparison') === '1';
			if (uiComparison) {
				// UI comparison fixtures inspect the sandbox autosave even when a
				// persisted challenge also resumes; make the sandbox explicit before
				// the scenario initializer can claim the view.
				gameRouteController.returnToSandbox();
			}
			if (uiComparison && saves.autoSave) {
				const tileId = game?.stores[0]?.tileId ?? null;
				if (tileId !== null) session.acceptReadOnlySelection('retail', tileId);
			}
		});
		void gameRouteController.initializeScenarios();

		// Audio mounts last and its synchronous cleanup is the route teardown.
		return audio.mount();
	});

	/**
	 * Re-reads real focus on every focus change and before every keydown: a
	 * focused field removed with its panel fires no focus event, and held map
	 * keys only matter once a key goes down.
	 */
	function syncTypingFocus(): void {
		typingFieldFocused = isTypingElement(document.activeElement);
	}

	function clearMapSelections(): void {
		session.clearSelection('retailTile');
		session.clearSelection('industryTile');
		session.clearSelection('worldCity');
		session.clearSelection('logisticsRoute');
	}

	interface CloseOtherPanelsOptions {
		/** Keep an in-progress placement/rail route (modals can open over it and return). */
		keepPlacement?: boolean;
		/** Keep the current map selection (selection handoffs). */
		keepSelection?: boolean;
		/** Dismiss the open destination with its user-close focus clearing. */
		clearManagementFocus?: boolean;
	}

	/**
	 * The page's one close-the-others helper: every panel open, map selection
	 * and construction start routes through it so at most one competing
	 * surface stays open. Options preserve only what the next surface owns.
	 */
	function closeOtherPanels(options: CloseOtherPanelsOptions = {}): void {
		isGameMenuOpen = false;
		isCheatSheetOpen = false;
		saves.close();
		scenarios.closeCatalog();
		construction.hideMenu();
		if (options.clearManagementFocus) management.close();
		else management.hide();
		retail.closeShelf();
		if (!(options.keepPlacement && construction.isPlacementModeActive)) {
			construction.cancel();
			if (!options.keepSelection) clearMapSelections();
		}
	}

	/** Shell view switch: the navigation itself belongs to the map session owner. */
	function showMap(view: MapViewId): void {
		if (view === 'world') construction.hideMenu();
		session.setView(view);
	}

	function toggleDestination(entry: DestinationEntry): void {
		if (management.isEntryActive(entry)) {
			management.close();
			return;
		}
		// Shortcut entry into Supply/routes keeps the legacy fresh-open contract.
		if (entry.destination === 'supply' && entry.tab === 'routes') {
			management.openLogistics();
			return;
		}
		management.openEntry(entry);
	}

	function toggleBuild(): void {
		if (construction.isMenuOpen) construction.closeMenu();
		else construction.openMenu();
	}

	function openGameMenu(): void {
		if (isGameMenuOpen) return;
		closeOtherPanels({ keepPlacement: true });
		isGameMenuOpen = true;
	}

	function closeGameMenu(): void {
		isGameMenuOpen = false;
	}

	function setCheatSheet(open: boolean): void {
		if (open) {
			if (isCheatSheetOpen) return;
			closeOtherPanels({ keepPlacement: true });
			isCheatSheetOpen = true;
		} else {
			isCheatSheetOpen = false;
		}
	}

	function toggleCheatSheet(): void {
		setCheatSheet(!isCheatSheetOpen);
	}

	/** Shows a store's drawer on its own city map, with a product's shelf when one is given. */
	async function openStore(
		storeId: string,
		productId: ProductId | null,
		shelfTakesFocus = true
	): Promise<void> {
		const store = game?.stores.find((candidate) => candidate.id === storeId);
		if (!store) return;
		const cityId = store.cityId as WorldCityId;
		if (cityId !== session.activeRetailCity.id) {
			if (!worldCitySelectionAvailable || !allowedWorldCityIds.includes(cityId)) return;
			const result = await gameRouteController.selectAlertCity(cityId);
			if (!isGameRouteCommitted(result)) return;
		}
		showRetailTile(store.tileId, productId, shelfTakesFocus);
	}

	function showRetailTile(
		tileId: string,
		productId: ProductId | null,
		shelfTakesFocus = true
	): void {
		showMap('retail');
		closeOtherPanels({ keepSelection: true, clearManagementFocus: true });
		session.acceptReadOnlySelection('retail', tileId);
		if (productId) retail.openShelf(productId, shelfTakesFocus);
	}

	function openStoreBuildTray(): void {
		showMap('retail');
		construction.openMenu();
	}

	function handleGuidanceAction(action: RouteGuidanceAction): void {
		const handoff = resolveGuidanceHandoff(action);
		if (handoff.kind === 'alert') {
			void handleSelectAlert(handoff.alert);
		} else if (handoff.destination === 'supply' && handoff.tab === 'routes') {
			management.openLogistics();
		} else {
			management.openEntry({ destination: handoff.destination, tab: handoff.tab });
		}
	}

	function playSfx(cueId: SfxCueId): void {
		audio.playSfx(cueId);
	}

	async function retrySaveRead(): Promise<void> {
		if (saveReadRetryPending) return;
		saveReadRetryPending = true;
		try {
			const outcome = await gameRouteController.retrySandboxSaveRead();
			if (outcome === 'found') saves.open();
		} finally {
			saveReadRetryPending = false;
		}
	}

	let previousScenarioIdentity: ScenarioRouteIdentity | undefined = undefined;

	function resetTransientViewState(): void {
		clearMapSelections();
		session.setShowTracks(false);
		session.setInspectLand(false);
		retail.closeShelf();
		construction.hideMenu();
		// Pause the auto-tick whenever the active play mode or scenario run
		// changes (start/restart/import a challenge, return to sandbox, etc.)
		// so the player can review the new state before time resumes.
		clock.pause();
		isGameMenuOpen = false;
		isCheatSheetOpen = false;
		management.close();
		management.clearFinanceFocus();
		construction.cancel();
	}

	function synchronizeControllerState(state: Readonly<GameRouteControllerState>): void {
		const hadActiveGame =
			playMode === 'sandbox' ? sandboxGame !== null : activeScenarioRun !== null;
		const incomingHasActiveGame =
			state.playMode === 'sandbox' ? state.sandboxGame !== null : state.activeScenarioRun !== null;
		const retailCityId = session.activeRetailCity.id;
		sandboxGame = state.sandboxGame;
		activeScenarioRun = state.activeScenarioRun;
		lastScenarioResult = state.lastScenarioResult;
		lastScenarioBestUpdated = state.lastScenarioBestUpdated;
		scenarioOperationError = state.scenarioOperationError;
		retryScenarioOperation = state.retryScenarioOperation;
		playMode = state.playMode;
		scenarioCommandPending = state.scenarioCommandPending;
		// A city without a store hides Inspect land's only toggle, so changing
		// the active retail city takes the flag off.
		if (session.activeRetailCity.id !== retailCityId) {
			session.setInspectLand(false);
		}
		scenariosReady = state.scenariosReady;
		sandboxSaveRead = state.sandboxSaveRead;
		scenarios.clearFallbackError();
		if (state.playMode === 'sandbox') {
			scenarios.clearEvidence();
		}
		const identity: ScenarioRouteIdentity = {
			playMode: state.playMode,
			runId: state.playMode === 'scenario' ? (state.activeScenarioRun?.runId ?? null) : null,
			status: state.playMode === 'scenario' ? (state.activeScenarioRun?.status ?? null) : null,
			scenarioRunSyncEpoch: state.scenarioRunSyncEpoch
		};
		if (shouldResetScenarioView(previousScenarioIdentity, identity)) {
			resetTransientViewState();
		}
		if (!hadActiveGame && state.startupAdoptedGame && incomingHasActiveGame) {
			resetViewStateAfterLoad();
		}
		previousScenarioIdentity = identity;
	}

	// Shared post-load reset for a successful auto/manual load: selections,
	// armed placement, guidance re-arm and a paused auto-tick. Failed or
	// missing loads never reset — the caller returns before reaching this.
	function resetViewStateAfterLoad(): void {
		clearMapSelections();
		session.setShowTracks(false);
		session.setInspectLand(false);
		construction.cancel();
		retail.closeShelf();
		// Only a successful load re-arms the sandbox opening and cash guidance.
		sandboxOpeningGuidanceDismissed = false;
		cashRecoveryDismissed = false;
		// Pause the auto-tick so the player can review the loaded state
		// before time resumes.
		clock.pause();
	}

	function closePlannerOverlays(): void {
		closeOtherPanels({ clearManagementFocus: true });
	}

	function plannerHandoffHost(): SupplyPlannerHandoffHost {
		return {
			getGame: () => game,
			closeOverlays: closePlannerOverlays,
			switchToSupplyCity: (cityId) => session.switchToSupplyCity(cityId),
			armIndustryPlacement: construction.armIndustry,
			selectIndustryTile: session.selectIndustryTile,
			openLogistics: management.openLogistics,
			openStores: management.openStores,
			enterRailBuildMode: (mode) => construction.enterRailRouting(mode),
			get canBuildRail() {
				return mutationAvailability.buildRail;
			},
			get canManageLogistics() {
				return mutationAvailability.manageLogistics;
			},
			get canSetRetailSupplySource() {
				return mutationAvailability.setRetailSupplySource;
			}
		};
	}

	async function handleSelectAlert(alert: GameAlert): Promise<void> {
		const destination = resolveMapAlertDestination(
			alert,
			game,
			session.allowedWorldCityIds,
			worldCitySelectionAvailable
		);
		if (!destination) return;
		if (destination.kind === 'world-route') {
			session.selectLogisticsRoute(destination.routeId);
			return;
		}
		if (destination.kind === 'destination') {
			if (destination.focusedFinanceLoanId === null) management.clearFinanceFocus();
			else management.focusFinance(destination.focusedFinanceLoanId);
			management.openEntry({ destination: destination.destination, tab: destination.tab });
			return;
		}
		if (destination.cityIdToSelect) {
			const result = await gameRouteController.selectAlertCity(destination.cityIdToSelect);
			if (result.status !== 'committed' && result.status !== 'sandbox-committed') return;
		}
		if (destination.kind === 'retail') {
			showRetailTile(destination.tileId, destination.productId);
			return;
		}
		showMap('industry');
		// Prefer a legal fix; otherwise inspect the building that raised the alert.
		if (destination.fix === 'warehouse' && construction.canStartWarehousePlacement) {
			construction.armIndustry('warehouse');
			return;
		}
		if (
			destination.fix === 'rail' &&
			destination.buildingId &&
			startRailFromBuilding(destination.buildingId)
		)
			return;
		closeOtherPanels({ keepSelection: true, clearManagementFocus: true });
		session.acceptReadOnlySelection('industry', destination.tileId);
	}

	function startRailFromBuilding(buildingId: string): boolean {
		if (!game || !mutationAvailability.buildRail) return false;
		if (!game.industrialBuildings.some((building) => building.id === buildingId)) return false;
		session.clearSelection('industryTile');
		construction.enterRailRouting({
			step: 'routing',
			originBuildingId: buildingId,
			waypoints: []
		});
		return true;
	}

	/** Escape-driven overlay close keeps silent semantics: the build menu
	 * hides without the close SFX its user-facing toggle plays.
	 */
	function closeOverlay(id: OverlayId): void {
		switch (id) {
			case 'save-panel':
				saves.close();
				break;
			case 'cheat-sheet':
				isCheatSheetOpen = false;
				break;
			case 'game-menu':
				isGameMenuOpen = false;
				break;
			case 'goals':
			case 'events':
			case 'management-panel':
				management.close();
				break;
			case 'product-shelf':
				// Blur first: an edited field commits on change, which needs the shelf
				// still open. Removing the field would fire it too late.
				if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
				retail.closeShelf();
				break;
			case 'build-menu':
				construction.hideMenu();
				break;
			case 'scenario-results':
				scenarios.closeResults();
				break;
			case 'finance-review':
			case 'scenario-catalog':
				// Externally owned dialogs keep Escape for themselves.
				break;
		}
	}

	/** Escape-driven selection clear: any cleared selection also drops the
	 * logistics selection, which in turn clears the management route focus.
	 */
	function clearSelection(kind: RouteSelectionKind): void {
		session.clearSelection(kind);
		if (kind !== 'logisticsRoute') {
			session.clearSelection('logisticsRoute');
		}
		if (kind === 'retailTile') retail.closeShelf();
	}

	// Keyboard owner: the page's single window keydown points at this
	// event-time adapter — no state copy, only live getters and the named
	// root operations above.
	const keyboard = createRouteKeyboard({
		getOverlaySnapshot: () => overlaySnapshot,
		getActiveMapView: () => session.activeMapView,
		getHasGame: () => game !== null,
		getMode: () => playMode,
		unlockAudio: audio.unlock,
		toggleCheatSheet,
		closeOverlay,
		cancelConstruction: construction.cancel,
		clearSelection,
		openGameMenu,
		toggleBuild,
		toggleDestination,
		togglePause: clock.togglePause,
		showView: showMap
	});
</script>

<svelte:head>
	<title>{i18n.t('app.title')} · {session.mapEyebrow}</title>
</svelte:head>

<svelte:window
	onkeydowncapture={syncTypingFocus}
	onkeydown={keyboard.handleKeydown}
	onfocusin={syncTypingFocus}
	onfocusout={syncTypingFocus}
/>

<main
	class="app"
	style:--retry-height={showRetry ? `calc(${noticeHeight}px + var(--frame-gap))` : undefined}
	data-play-mode={playMode}
	data-scenario-command-pending={scenarioCommandPending}
	data-simulation-paused={clock.paused}
	data-simulation-blocked={simulationBlocked}
	data-active-map-view={session.activeMapView}
	data-scenario-result={lastScenarioResult?.outcome ?? ''}
	data-scenario-best-updated={lastScenarioBestUpdated}
	data-scenario-error={scenarios.operationError?.code ?? ''}
	data-scenario-retry-available={retryScenarioOperation !== null}
	data-scenarios-ready={scenariosReady}
	onpointerdown={audio.unlock}
>
	<TopStrip
		{i18n}
		activeMapView={session.activeMapView}
		title={session.mapTitle}
		{game}
		mode={playMode}
		menuOpen={isGameMenuOpen}
		onSelectView={showMap}
		onOpenGoals={() => management.openDestination('goals')}
		onOpenMenu={openGameMenu}
	/>
	<BottomBar
		{i18n}
		activeMapView={session.activeMapView}
		activeDestination={management.activeDestination ?? (retail.selectedStore ? 'stores' : null)}
		buildActive={construction.isMenuOpen}
		badges={alertReadModel.badges}
		buildDisabled={session.activeMapView === 'retail'
			? !construction.canStartRetailExpansion
			: !construction.canStartIndustryExpansion}
		railDisabled={!mutationAvailability.buildRail}
		railActive={construction.isRailActive}
		disabledReason={game === null && !foundingSaveReadBlocked
			? i18n.t('controlDesk.timeLockedHint')
			: mutationDisabledReason}
		onRetrySaveRead={showRetry ? retrySaveRead : null}
		bind:noticeHeight
		{saveReadRetryPending}
		onToggleBuild={toggleBuild}
		onOpenDestination={management.openDestination}
		onToggleRailBuild={construction.toggleRail}
	/>
	<AlertColumn
		{i18n}
		model={alertReadModel}
		onSelectAlert={handleSelectAlert}
		onOpenEvents={() => management.openDestination('events')}
	/>
	<TimeControls
		{i18n}
		day={game?.day ?? 1}
		paused={clock.paused}
		simulationSpeed={clock.speed}
		pauseDisabled={game === null}
		advanceDisabled={game === null || !mutationAvailability.advanceDay}
		onTogglePause={clock.togglePause}
		onSelectSpeed={clock.setSpeed}
	/>
	<section
		class="map-layout"
		class:opening-guidance-visible={showOpeningGuidance || showCashRecovery}
		aria-label={i18n.t('route.cityPlanning')}
		style:--og-card-h="{openingGuidanceCardHeight}px"
		style:--scenario-strip-space={scenarios.showProgress
			? `calc(${scenarioStripHeight}px + 0.5rem)`
			: null}
	>
		<div class="map-surface-area">
			<MapSurfaceHost
				{session}
				{game}
				fallback={starterMapState}
				{i18n}
				retailPlacementPreview={construction.retailPlacementPreview}
				industryPlacementPreview={construction.industryPlacementPreview}
				railPreviewRender={construction.railPreviewRender}
				activity={mapActivity}
				{isMapPaused}
				railKeyboardEnabled={mapKeyboardEnabled}
				needs={mapNeeds}
				railActive={construction.isRailActive}
				guidanceHeight={showOpeningGuidance || showCashRecovery ? openingGuidanceCardHeight : 0}
				disabledReason={mutationDisabledReason}
				onCancelRailBuild={construction.cancelRailStep}
			/>
		</div>

		{#if scenarios.showProgress}
			<div
				class="scenario-progress"
				class:drawer-open={sideDrawerOpen}
				bind:clientHeight={scenarioStripHeight}
			>
				<ScenarioProgressHost ui={scenarios} {i18n} />
			</div>
		{/if}

		{#if showOpeningGuidance && openingGuidanceHint}
			<div class="opening-guidance" bind:clientHeight={openingGuidanceCardHeight}>
				<OpeningGuidance
					hint={openingGuidanceHint}
					{i18n}
					onAction={handleGuidanceAction}
					onDismiss={playMode === 'sandbox'
						? () => (sandboxOpeningGuidanceDismissed = true)
						: undefined}
				/>
			</div>
		{:else if showCashRecovery && cashRecoveryPlan}
			<div class="opening-guidance" bind:clientHeight={openingGuidanceCardHeight}>
				<CashRecoveryGuidance
					plan={cashRecoveryPlan}
					{i18n}
					onStep={handleGuidanceAction}
					onDismiss={() => (cashRecoveryDismissed = true)}
				/>
			</div>
		{/if}

		<ConstructionControls
			ui={construction}
			{i18n}
			view={session.activeMapView}
			guidanceVisible={showOpeningGuidance || showCashRecovery}
			{mapToggleBelowGuidance}
			drawerOpen={sideDrawerOpen}
			objectivesExpanded={scenarios.showProgress && scenarios.objectivesExpanded}
			goalsOpen={management.activeDestination === 'goals'}
			showTracks={session.showTracks}
			inspectLand={session.inspectLand}
			{activeCityHasStore}
			onToggleTracks={() => session.setShowTracks(!session.showTracks)}
			onToggleInspectLand={() => session.setInspectLand(!session.inspectLand)}
			onOpenAdvisor={(productId) => planner.open(productId)}
		/>
		<MapInspectorHost
			{session}
			{retail}
			{game}
			fallback={starterMapState}
			{i18n}
			availability={mutationAvailability}
			disabledReason={mutationDisabledReason}
			mode={playMode}
			isPlacementActive={construction.isPlacementModeActive}
			placementFeedback={construction.placementFeedback}
			isRailActive={construction.isRailActive}
			commands={gameRouteController}
			plannerProductIds={planner.productIds}
			{allowedProductIds}
			onAddIndustryRoute={(preset) => management.openLogistics(null, preset)}
			onManageLogisticsRoute={management.openLogistics}
			onBuildWarehouse={construction.canStartWarehousePlacement
				? () => construction.armIndustry('warehouse')
				: undefined}
			onBuildRailFromBuilding={mutationAvailability.buildRail
				? (id) => void startRailFromBuilding(id)
				: undefined}
			onSelectStore={(storeId) =>
				void openStore(storeId, retail.openProduct?.productId ?? null, false)}
			onManageStaff={() => management.openDestination('staff')}
		/>
	</section>

	{#if management.activeDestination}
		<ManagementPanelHost
			ui={management}
			{planner}
			{game}
			fallback={starterMapState}
			mode={playMode}
			{i18n}
			availability={mutationAvailability}
			disabledReason={mutationDisabledReason}
			commands={gameRouteController}
			onRouteRemoved={session.acceptRouteRemoved}
			onOpenStore={(storeId, productId) => void openStore(storeId, productId)}
			onBuildStore={openStoreBuildTray}
			canBuildStore={construction.canStartRetailExpansion}
		/>
	{/if}

	<SavePanelHost ui={saves} {game} {i18n} />

	<ScenarioCatalogHost ui={scenarios} {i18n} />
	<ScenarioResultsHost ui={scenarios} {i18n} />

	<FinancePurchaseReviewHost
		review={construction.purchaseReview}
		cash={game?.cash ?? 0}
		{i18n}
		formatApr={i18n.format.apr}
		onConfirm={construction.confirmReview}
		onDismiss={construction.closeReview}
	/>

	{#if isGameMenuOpen}
		<GameModal
			title={i18n.t('gameMenu.menu')}
			closeLabel={i18n.t('route.controlTower.closePanel', { panel: i18n.t('gameMenu.menu') })}
			onClose={closeGameMenu}
			variant="wide"
		>
			<GameMenu
				activeMapView={session.activeMapView}
				{i18n}
				activeLocale={locale.locale}
				onSelectView={(view) => {
					showMap(view);
					closeGameMenu();
				}}
				onSelectLocale={(next) => {
					locale.change(next);
					closeGameMenu();
				}}
				onOpenEvents={() => {
					closeGameMenu();
					management.openDestination('events');
				}}
				onOpenShortcutHelp={() => {
					closeGameMenu();
					setCheatSheet(true);
				}}
			>
				{#snippet menuContent()}
					<div class="menu-sheet paper">
						<ScenarioMenuActions ui={scenarios} {playMode} {i18n} onOpenSaves={saves.open} />
						<AudioSettings
							{i18n}
							preferences={audio.preferences}
							onChange={audio.updatePreferences}
						/>
					</div>
				{/snippet}
			</GameMenu>
		</GameModal>
	{/if}

	{#if isCheatSheetOpen}
		<GameModal
			title={i18n.t('shortcutCheatSheet.title')}
			closeLabel={i18n.t('shortcutCheatSheet.close')}
			onClose={() => setCheatSheet(false)}
			variant="wide"
		>
			<ShortcutCheatSheet {i18n} />
		</GameModal>
	{/if}
</main>

<style>
	.app {
		width: 100vw;
		height: 100dvh;
		/* dvh, not vh: on real phones the layout must anchor to the visible
		   viewport, or bottom-of-flow content (the guidance card) sits behind
		   fixed chrome while the browser's address bar is showing. */
		min-height: 100dvh;
		overflow: hidden;
		display: block;
	}

	.map-layout {
		--world-list-reserve: 6.5rem;
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 100dvh;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	/* On desktop the frame parts float over an edge-to-edge map; on phones the
	   map area is inset by the strip and bar heights so the camera stops at
	   the visible edge instead of hiding the last rows behind the bar. The
	   time cluster still floats over the map corner and is not part of the
	   inset. */
	.map-surface-area {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		left: 0;
	}

	.menu-sheet {
		display: grid;
		gap: 0.7rem;
		padding: 0.75rem;
	}

	/* The strip fills the frame between the alert column and the right edge.
	   z-index 9 keeps it under the drawers, whose Close button it would
	   otherwise cover on narrow windows. */
	.scenario-progress {
		position: fixed;
		top: var(--frame-edge-top);
		right: var(--frame-edge-right);
		left: var(--frame-edge-left);
		z-index: 9;
		max-height: calc(
			100dvh - var(--frame-edge-top) - var(--frame-float-bottom) - var(--strip-list-reserve, 0px)
		);
		overflow: auto;
	}

	/* An open side drawer takes the right part of the band, so the strip ends
	   before it. The second arm keeps a usable 10rem: below ~700px the strip's
	   right side passes under the drawer until it closes. On phones the drawer
	   is a bottom sheet and the strip keeps its full width. */
	@media (min-width: 601px) {
		.scenario-progress.drawer-open {
			right: min(
				calc(var(--frame-edge-right) + var(--frame-drawer-wide-width) + 0.5rem),
				calc(100% - var(--frame-edge-left) - 10rem)
			);
		}
	}

	/* While the guidance card is rendered, the expanded panel caps above it.
	   The card band is its bottom clearance plus the measured card height
	   (--og-card-h, bound to the card's clientHeight). The 4rem floor keeps
	   the objectives reachable in windows too short to fit everything. */
	.map-layout.opening-guidance-visible .scenario-progress {
		max-height: max(
			4rem,
			calc(
				100dvh - var(--frame-edge-top) - var(--frame-float-bottom) - var(--og-card-h, 0px) -
					0.5rem - var(--strip-list-reserve, 0px)
			)
		);
		overflow: auto;
	}

	/* Only the world map has a city list below the strip: leave room for its
	   minimum height and the frame gutter. */
	.app[data-active-map-view='world'] .scenario-progress {
		--strip-list-reserve: calc(var(--world-list-reserve) + var(--frame-gap));
	}

	@media (min-width: 601px) and (max-width: 1140px) and (max-height: 480px) {
		.app[data-active-map-view='world'] .map-layout {
			--world-list-width: min(14rem, 36vw);
		}

		.app[data-active-map-view='world'] .scenario-progress {
			left: calc(var(--frame-edge-left) + var(--world-list-width) + var(--frame-gap));
			max-height: calc(100dvh - var(--frame-edge-top) - var(--frame-float-bottom));
		}

		.app[data-active-map-view='world'] .map-layout.opening-guidance-visible .scenario-progress {
			max-height: calc(
				(100dvh - var(--frame-edge-top) - var(--frame-float-bottom) - var(--frame-gap)) / 2
			);
		}

		.app[data-active-map-view='world'] .map-layout.opening-guidance-visible .opening-guidance {
			position: fixed;
			top: calc(var(--frame-edge-top) + var(--scenario-strip-space, 0px));
			right: var(--frame-edge-right);
			bottom: var(--frame-float-bottom);
			left: calc(var(--frame-edge-left) + var(--world-list-width) + var(--frame-gap));
			margin: 0;
			overflow: auto;
		}
	}

	/* The guidance card is in flow at the bottom of the layout (the only
	   in-flow child; margin-top auto bottom-anchors it in the flex column).
	   --frame-float-bottom lifts the whole card clear of both bottom-edge frame
	   clusters — the centered bottom bar and the right-hand time controls —
	   with the token's built-in gutter, so no fixed chrome covers the card's
	   copy or action row at any window width. The position/z-index 5 keeps the
	   card clickable above the edge-to-edge map, under the inspector, dock and
	   top chrome. */
	.opening-guidance {
		position: relative;
		z-index: 5;
		margin: auto 0.75rem var(--frame-float-bottom) var(--frame-edge-left);
	}

	@media (max-width: 600px) {
		/* Phones inset the map between the strip and the bar. While guidance is
		   visible, the bottom inset grows to the card's top edge; the phone
		   renderers drop the desktop 520px floor so the canvas fits that band. */
		.map-surface-area {
			top: var(--frame-edge-top);
			bottom: var(--frame-edge-bottom);
		}

		.map-layout.opening-guidance-visible .map-surface-area {
			bottom: calc(var(--frame-float-bottom) + var(--og-card-h, 0px));
		}

		.opening-guidance {
			margin: auto 0.5rem var(--frame-float-bottom) 0.5rem;
		}
	}
</style>
