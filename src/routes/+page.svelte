<script lang="ts">
	import { onMount } from 'svelte';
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
	import { buildAlertReadModel, EMPTY_ALERT_READ_MODEL } from '$lib/game/alertReadModel';
	import {
		buildStockStatusContextsByStore,
		collectGameAlerts,
		type GameAlert
	} from '$lib/game/alerts';
	import { isTypingElement } from '$lib/game/keyboardShortcuts';
	import {
		type DestinationEntry,
		type DestinationOpenContext,
		type GameDestinationId
	} from '$lib/game/navigation';
	import { localizeGameAlert } from '$lib/i18n/gameCopy';
	import type { LocalizedGameAlert } from '$lib/i18n/localizedTypes';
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
	import { selectIndustryInspector, selectInspectorOverlayOpen } from './mapInspectorRoute';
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
		onViewChanged: () => {
			retail.close();
			clearTypingFocus();
		},
		commands: gameRouteController
	});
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
		onStartPlacement: () => closeOtherPanels({ clearManagementFocus: true })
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
	// Retail inspection owner: selected tile/store/report, the focused
	// store-detail selection card and the guarded store-product mutations.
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
	// Every inspector overlay MapInspectorHost can render — the same four
	// predicates over the same inputs — so the scenario strip clears exactly
	// when an overlay covers its band (retail tile, industry/rail tile behind
	// the placement gate, world logistics route).
	const inspectorOverlayOpen = $derived(
		selectInspectorOverlayOpen({
			retailSelectedTile: retail.selectedTile,
			industrySelectedTile: selectIndustryInspector(
				game,
				session.activeIndustryCity,
				session.selectedIndustryTileId
			).selectedIndustryTile,
			selectedLogisticsRoute: session.selectedLogisticsRoute,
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
		onResultsClosed: () => {
			management.hide();
			clearTypingFocus();
		}
	});
	// Audio owner: controller lifecycle, preference mirror and view-pinned BGM.
	const audio = createRouteAudio({ getView: () => session.activeMapView });
	let stockContextsByStore = $derived.by(() =>
		game ? buildStockStatusContextsByStore(game) : null
	);
	let alerts = $derived.by((): LocalizedGameAlert[] => {
		const currentGame: GameState | null = game;
		if (!currentGame) {
			return [];
		}
		// Caller-owned contexts: alert selection and localization share one
		// per-store resolution so the two paths cannot drift (HPA-1199 UAT #1).
		const stockContexts = stockContextsByStore ?? buildStockStatusContextsByStore(currentGame);
		return collectGameAlerts(currentGame, stockContexts).map((alert) =>
			localizeGameAlert(currentGame, alert, i18n, stockContexts)
		);
	});
	let alertReadModel = $derived.by(() =>
		game
			? buildAlertReadModel<LocalizedGameAlert>(game, alerts, stockContextsByStore ?? undefined)
			: EMPTY_ALERT_READ_MODEL
	);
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
		if (retail.focus.isOpen) openOverlays.add('store-detail');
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
	let { isMapPaused, stopsTime, blocksShortcuts, railKeyboardEnabled } = $derived(
		selectOverlayGates(overlaySnapshot)
	);
	// Drawers, trays and selections keep time running; only modals and
	// placements stop it. The world map also lets time run.
	let simulationBlocked = $derived(stopsTime);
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

	function clearTypingFocus(): void {
		typingFieldFocused = false;
	}

	function handleFocusIn(event: FocusEvent): void {
		typingFieldFocused = isTypingElement(event.target);
	}

	function handleFocusOut(event: FocusEvent): void {
		typingFieldFocused = isTypingElement(event.relatedTarget);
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
		/** Keep the current map selection (selection handoffs and store-detail replacement). */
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
		retail.close();
		if (!(options.keepPlacement && construction.isPlacementModeActive)) {
			construction.cancel();
			if (!options.keepSelection) clearMapSelections();
		}
		clearTypingFocus();
	}

	/** Shell view switch: the navigation itself belongs to the map session owner. */
	function showMap(view: MapViewId): void {
		if (view === 'world') construction.hideMenu();
		session.setView(view);
	}

	function openDestination(destination: GameDestinationId): void {
		if (destination === 'build') {
			construction.openMenu();
			return;
		}
		if (destination === 'menu') {
			openGameMenu();
			return;
		}
		management.openDestination(destination);
	}

	function openDestinationEntry(entry: DestinationEntry): void {
		if (entry.destination === 'build') {
			construction.openMenu();
			return;
		}
		if (entry.destination === 'menu') {
			openGameMenu();
			return;
		}
		management.openEntry(entry);
	}

	function toggleDestination(entry: DestinationEntry): void {
		if (entry.destination === 'build') {
			toggleBuild();
			return;
		}
		if (entry.destination === 'menu') return;
		if (management.isEntryActive(entry)) {
			management.close();
			clearTypingFocus();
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
		clearTypingFocus();
	}

	function setCheatSheet(open: boolean): void {
		if (open) {
			if (isCheatSheetOpen) return;
			closeOtherPanels({ keepPlacement: true });
			isCheatSheetOpen = true;
		} else {
			isCheatSheetOpen = false;
			clearTypingFocus();
		}
	}

	function toggleCheatSheet(): void {
		setCheatSheet(!isCheatSheetOpen);
	}

	function openStoreDetail(productId: ProductId | null): void {
		closeOtherPanels({ keepSelection: true, keepPlacement: true });
		retail.open(productId);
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
		session.clearSelection('retailTile');
		session.clearSelection('industryTile');
		session.clearSelection('worldCity');
		session.clearSelection('logisticsRoute');
		retail.close();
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
		clearTypingFocus();
	}

	function synchronizeControllerState(state: Readonly<GameRouteControllerState>): void {
		const hadActiveGame =
			playMode === 'sandbox' ? sandboxGame !== null : activeScenarioRun !== null;
		const incomingHasActiveGame =
			state.playMode === 'sandbox' ? state.sandboxGame !== null : state.activeScenarioRun !== null;
		sandboxGame = state.sandboxGame;
		activeScenarioRun = state.activeScenarioRun;
		lastScenarioResult = state.lastScenarioResult;
		lastScenarioBestUpdated = state.lastScenarioBestUpdated;
		scenarioOperationError = state.scenarioOperationError;
		retryScenarioOperation = state.retryScenarioOperation;
		playMode = state.playMode;
		scenarioCommandPending = state.scenarioCommandPending;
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
		session.clearSelection('retailTile');
		session.clearSelection('industryTile');
		session.clearSelection('worldCity');
		session.clearSelection('logisticsRoute');
		construction.cancel();
		retail.close();
		// Only a successful load re-arms the sandbox opening and cash guidance.
		sandboxOpeningGuidanceDismissed = false;
		cashRecoveryDismissed = false;
		// Pause the auto-tick so the player can review the loaded state
		// before time resumes.
		clock.pause();
		clearTypingFocus();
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
			showMap('retail');
			closeOtherPanels({ keepSelection: true, clearManagementFocus: true });
			session.acceptReadOnlySelection('retail', destination.tileId);
			retail.openDirect(destination.productId);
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
		clearTypingFocus();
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
				if (management.activeDestination === 'goals' || management.activeDestination === 'events') {
					management.close();
				}
				break;
			case 'management-panel':
				management.close();
				break;
			case 'store-detail':
				retail.closeInspector();
				break;
			case 'build-menu':
				construction.hideMenu();
				break;
			case 'finance-review':
			case 'scenario-catalog':
			case 'scenario-results':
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
		if (kind === 'retailTile') retail.close();
		clearTypingFocus();
	}

	// Keyboard owner: the page's single window keydown points at this
	// event-time adapter — no state copy, only live getters and the named
	// root operations above.
	const keyboard = createRouteKeyboard({
		getOverlaySnapshot: () => overlaySnapshot,
		getBlocksShortcuts: () => blocksShortcuts,
		getOpenModalDestination: () =>
			management.activeDestination === 'goals' || management.activeDestination === 'events'
				? management.activeDestination
				: null,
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
	onkeydown={keyboard.handleKeydown}
	onfocusin={handleFocusIn}
	onfocusout={handleFocusOut}
/>

<main
	class="app"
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
		onOpenGoals={() => openDestination('goals')}
		onOpenMenu={openGameMenu}
	/>
	<BottomBar
		{i18n}
		activeMapView={session.activeMapView}
		activeDestination={management.activeDestination}
		buildActive={construction.isMenuOpen}
		badges={alertReadModel.badges}
		buildDisabled={session.activeMapView === 'world' ||
			(session.activeMapView === 'retail'
				? !construction.canStartRetailExpansion
				: !construction.canStartIndustryExpansion)}
		railDisabled={!mutationAvailability.buildRail}
		railActive={construction.isRailActive}
		disabledReason={game === null && !foundingSaveReadBlocked
			? i18n.t('controlDesk.timeLockedHint')
			: mutationDisabledReason}
		onRetrySaveRead={foundingSaveReadBlocked && sandboxSaveRead === 'failed' ? retrySaveRead : null}
		{saveReadRetryPending}
		onToggleBuild={toggleBuild}
		onOpenDestination={openDestination}
		onToggleRailBuild={construction.toggleRail}
	/>
	<AlertColumn
		{i18n}
		model={alertReadModel}
		onSelectAlert={handleSelectAlert}
		onOpenEvents={() => openDestinationEntry({ destination: 'events', tab: null })}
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
				disabledReason={mutationDisabledReason}
				onCancelRailBuild={construction.cancelRailStep}
			/>
		</div>

		{#if scenarios.showProgress}
			<div class="scenario-progress" class:inspector-open={inspectorOverlayOpen}>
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
			onPlayClickSfx={() => playSfx('sfx.ui.click')}
			onOpenStoreDetails={openStoreDetail}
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
					openDestinationEntry({ destination: 'events', tab: null });
				}}
				onOpenShortcutHelp={() => {
					closeGameMenu();
					setCheatSheet(true);
				}}
			>
				{#snippet menuContent()}
					<ScenarioMenuActions ui={scenarios} {playMode} {i18n} onOpenSaves={saves.open} />
					<AudioSettings
						{i18n}
						preferences={audio.preferences}
						onChange={audio.updatePreferences}
					/>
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
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 100dvh;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}

	/* While the guidance card is shown, the map surfaces end above the card's
	   strip (see .opening-guidance) so the canvas physically stops short of it
	   and tile clicks can never land underneath it. The band is measured from
	   the card itself — its bottom margin plus the bound --og-card-h — instead
	   of a hardcoded guess, so longer copy can never outgrow the reserved
	   space. The cap keeps the renderer's 520px minimum canvas height: on
	   windows too short for band + 520px the cap binds and the card instead
	   stacks over the canvas (position/z-index on .opening-guidance). When the
	   card is absent the band is released so the canvas reclaims the full
	   layout height. */
	.map-surface-area {
		position: absolute;
		top: 0;
		right: 0;
		bottom: 0;
		left: 0;
	}

	.map-layout.opening-guidance-visible .map-surface-area {
		bottom: min(calc(var(--frame-float-bottom) + var(--og-card-h, 0px)), calc(100% - 32.5rem));
	}

	.scenario-progress {
		position: fixed;
		top: 5rem;
		right: 0.75rem;
		left: 0.75rem;
		/* Below the inspector overlays (10): the collapsed strip's band covers
		   the tile inspector's top rows, and at 29 it intercepted the
		   inspector's close button hit target (measured: close center y≈99 vs
		   strip band 80–151). Dialogs sit above chrome bands, matching the
		   guidance card (5) which already stacks under the tile inspector. */
		z-index: 9;
		max-height: calc(100dvh - 10rem);
		overflow: auto;
	}

	/* Desktop: the band no longer runs under opaque fixed chrome. It starts
	   right of the dock column (0.75rem offset + 4.875rem width; 6.75rem is
	   the guidance card's dock gap) and, while an inspector overlay is open
	   (class:inspector-open — the same four predicates MapInspectorHost
	   renders the retail/industry/rail/world-logistics overlays from, z 10
	   above this strip's z 9), it keeps a guarded inset that ends before the
	   overlay's left edge: min(desired inset, 100% − dock gap − 15rem) — the
	   second arm only wins where the side-by-side band would fall below a
	   usable 15rem (below ~764px), where the base geometry returns and the
	   strip's right side passes under the overlay until the inspector closes
	   instead of squeezing into an overflowing sliver. Measured with the
	   inspector open: 1440 → 916px, 1100 → 576px, 800 → 276px (side-by-side,
	   hit targets pinned in the scenario e2e), 601 → 240px (fallback, wraps
	   without horizontal overflow). World view hides the dock column, so it
	   drops the dock gap like the guidance card — including in the guard,
	   whose world arm ends the strip at the overlay's left edge with the REAL
	   available width (720px → 292px band, no overlap; the dock-based guard
	   left 44px of strip under the overlay there). Mobile keeps the base
	   geometry: the dock is a bottom bar and the inspector overlay is
	   bottom-anchored there — no horizontal overlap. */
	@media (min-width: 601px) {
		.scenario-progress {
			left: 6.75rem;
		}

		.app[data-active-map-view='world'] .scenario-progress {
			left: 0.75rem;
		}

		.scenario-progress.inspector-open {
			right: min(calc(1rem + min(400px, 100% - 7rem)), calc(100% - 6.75rem - 15rem));
		}

		/* World view has no dock column, so its guard uses the REAL available
		   width (the 0.75rem page gutter): the dock-based fallback above
		   reserved a dock gap that does not exist there and put strip width
		   under the overlay although the band to its left was clear (measured:
		   720px left 44px under the overlay with 292px clear). With the real
		   width the strip ends at the overlay's left edge whenever a ≥15rem
		   band fits there (720px → the strip ends exactly at the overlay edge;
		   800px → adjacent); below ~668px the 15rem floor wins and the
		   unavoidable overlap keeps the strip's right side under the overlay
		   (title start stays clear, inspector Close reachable — pinned in the
		   Two-City e2e at 720). */
		.app[data-active-map-view='world'] .scenario-progress.inspector-open {
			right: min(calc(1rem + min(400px, 100% - 7rem)), calc(100% - 0.75rem - 15rem));
		}
	}

	/* While the guidance card is rendered, the expanded panel caps above it:
	   the band is the card's bottom clearance plus the measured card height
	   (--og-card-h, bound to the card's clientHeight), so the strip's bottom
	   edge holds a gutter above the card top instead of covering its action row. */
	.map-layout.opening-guidance-visible .scenario-progress {
		max-height: calc(100dvh - 5rem - var(--frame-float-bottom) - var(--og-card-h, 0px) - 0.5rem);
	}

	/* The guidance card is in flow at the bottom of the layout (the only
	   in-flow child; margin-top auto bottom-anchors it in the flex column).
	   --frame-float-bottom lifts the whole card clear of both bottom-edge frame
	   clusters — the centered bottom bar and the right-hand time controls —
	   with the token's built-in gutter, so no fixed chrome covers the card's
	   copy or action row at any window width. The position/z-index 5 matters
	   only when the 520px canvas cap binds on short windows, where the card
	   stacks over the canvas like it already does on short phones — above map
	   content and the world node list (3) / inspector (4), under the tile
	   inspector (10), dock (25), and top chrome (29/30). */
	.opening-guidance {
		position: relative;
		z-index: 5;
		margin: auto 0.75rem var(--frame-float-bottom) 6.75rem;
	}

	/* On the world map the dock column is hidden, so the card drops its left
	   gap. Horizontal only: the bottom margin must stay stable across map
	   views or switching views mid-opening would resize the reserved canvas
	   band. */
	.app[data-active-map-view='world'] .opening-guidance {
		margin-left: 0.75rem;
	}

	@media (max-width: 600px) {
		/* Mobile mirror of the desktop band: the card uses the compact
		   --frame-float-bottom clearance (above the bottom-bar dock and the time
		   cluster), the space is measured from the card, and the cap keeps the
		   renderer's 520px minimum canvas height (below ~800px the cap binds and
		   the card out-stacks the canvas per .opening-guidance's z-index). */
		.map-layout.opening-guidance-visible .map-surface-area {
			bottom: min(calc(var(--frame-float-bottom) + var(--og-card-h, 0px)), calc(100dvh - 32.5rem));
		}

		.opening-guidance {
			margin: auto 0.5rem var(--frame-float-bottom) 0.5rem;
		}

		/* Without a guidance card the panel still ends above the mobile dock:
		   the dock's outer top edge is 8.75rem from the bottom (4.5rem offset +
		   3.65rem content height + padding/border), so top 5rem + this cap leaves
		   0.5rem gutter instead of sliding the panel under the z-25 dock. World
		   view hides the dock and keeps the ordinary cap. */
		.app:not([data-active-map-view='world']) .scenario-progress {
			max-height: calc(100dvh - 14.25rem);
		}

		/* Same cap as the desktop rule against the compact mobile clearance. */
		.map-layout.opening-guidance-visible .scenario-progress {
			max-height: calc(100dvh - 5rem - var(--frame-float-bottom) - var(--og-card-h, 0px) - 0.5rem);
		}
	}
</style>
