export type ModalOverlayId =
	| 'finance-review'
	| 'save-panel'
	| 'scenario-catalog'
	| 'scenario-results'
	| 'cheat-sheet'
	| 'game-menu'
	| 'goals'
	| 'events';

export type DockOverlayId = 'management-panel' | 'build-menu' | 'store-detail';

export type OverlayId = ModalOverlayId | DockOverlayId;

/** Surface kinds from the design's overlay policy table (plus the world map). */
export type OverlaySurface = 'modal' | 'placement' | 'dock' | 'world';

export interface SurfacePolicy {
	stopsTime: boolean;
	pausesMap: boolean;
	blocksShortcuts: boolean;
}

/**
 * HPA-778 surface rules:
 * - Modal: stops time, pauses the map, blocks shortcuts.
 * - Placing a store, building or rail: stops time, map keeps rendering, blocks shortcuts.
 * - Drawer, tray, selection: nothing.
 * - World map: nothing; Build is disabled there by the shortcut/bar rules.
 */
export const SURFACE_POLICY: Readonly<Record<OverlaySurface, SurfacePolicy>> = Object.freeze({
	modal: { stopsTime: true, pausesMap: true, blocksShortcuts: true },
	placement: { stopsTime: true, pausesMap: false, blocksShortcuts: true },
	dock: { stopsTime: false, pausesMap: false, blocksShortcuts: false },
	world: { stopsTime: false, pausesMap: false, blocksShortcuts: false }
});

export const OVERLAY_SURFACE: Readonly<Record<OverlayId, OverlaySurface>> = Object.freeze({
	'finance-review': 'modal',
	'save-panel': 'modal',
	'scenario-catalog': 'modal',
	'scenario-results': 'modal',
	'cheat-sheet': 'modal',
	'game-menu': 'modal',
	goals: 'modal',
	events: 'modal',
	'management-panel': 'dock',
	'build-menu': 'dock',
	'store-detail': 'dock'
});

export type OverlaySnapshot = {
	openOverlays: ReadonlySet<OverlayId>;
	isPlacementActive: boolean;
	isRailBuildActive: boolean; // origin OR routing
	isFinanceReviewPending: boolean;
	selected: {
		worldCity: boolean;
		retailTile: boolean;
		industryTile: boolean;
		logisticsRoute: boolean;
	};
	allowMenuFallback: boolean;
};

export type EscapeResolution =
	| { type: 'external-owned'; owner: 'canvas' | 'dialog' }
	| { type: 'close-overlay'; overlay: OverlayId }
	| { type: 'cancel-placement' }
	| {
			type: 'clear-selection';
			kind: 'worldCity' | 'retailTile' | 'industryTile' | 'logisticsRoute';
	  }
	| { type: 'open-game-menu' }
	| { type: 'none' };

// Modal surfaces resolve first (dialogs that keep Escape for themselves are
// handled before this list); then the rail canvas / placement; then drawer and
// tray; then store detail and map selections; then the menu fallback.
export const ESCAPE_MODAL_ORDER = [
	'save-panel',
	'cheat-sheet',
	'game-menu',
	'goals',
	'events'
] as const satisfies readonly ModalOverlayId[];

export const ESCAPE_DOCK_ORDER = [
	'build-menu',
	'management-panel'
] as const satisfies readonly DockOverlayId[];

export function selectOverlayGates(snapshot: OverlaySnapshot) {
	let isMapPaused = false;
	let stopsTime = false;
	let blocksShortcuts = false;
	let railKeyboardEnabled = true;
	for (const overlay of snapshot.openOverlays) {
		const surface = OVERLAY_SURFACE[overlay];
		const policy = SURFACE_POLICY[surface];
		// A confirming finance commit needs the renderer to consume its activity batch.
		if (!(overlay === 'finance-review' && snapshot.isFinanceReviewPending)) {
			isMapPaused ||= policy.pausesMap;
		}
		stopsTime ||= policy.stopsTime;
		blocksShortcuts ||= policy.blocksShortcuts;
		if (surface === 'modal') railKeyboardEnabled = false;
	}
	if (snapshot.isPlacementActive) {
		const placement = SURFACE_POLICY.placement;
		stopsTime ||= placement.stopsTime;
		isMapPaused ||= placement.pausesMap;
		blocksShortcuts ||= placement.blocksShortcuts;
	}
	return { isMapPaused, stopsTime, blocksShortcuts, railKeyboardEnabled };
}

export function resolveEscapeTarget(snapshot: OverlaySnapshot): EscapeResolution {
	const open = snapshot.openOverlays;
	// Finance captures Escape; catalog/results stop it inside their own dialogs.
	if (open.has('finance-review') || open.has('scenario-catalog') || open.has('scenario-results')) {
		return { type: 'external-owned', owner: 'dialog' };
	}
	for (const overlay of ESCAPE_MODAL_ORDER) {
		if (open.has(overlay)) return { type: 'close-overlay', overlay };
	}
	// IndustryMap already pops one waypoint (or exits origin mode) for this event.
	if (snapshot.isRailBuildActive) return { type: 'external-owned', owner: 'canvas' };
	if (snapshot.isPlacementActive) return { type: 'cancel-placement' };
	for (const overlay of ESCAPE_DOCK_ORDER) {
		if (open.has(overlay)) return { type: 'close-overlay', overlay };
	}
	if (open.has('store-detail')) return { type: 'close-overlay', overlay: 'store-detail' };
	if (snapshot.selected.worldCity) return { type: 'clear-selection', kind: 'worldCity' };
	if (snapshot.selected.retailTile) return { type: 'clear-selection', kind: 'retailTile' };
	if (snapshot.selected.industryTile) return { type: 'clear-selection', kind: 'industryTile' };
	if (snapshot.selected.logisticsRoute) return { type: 'clear-selection', kind: 'logisticsRoute' };
	return snapshot.allowMenuFallback ? { type: 'open-game-menu' } : { type: 'none' };
}
