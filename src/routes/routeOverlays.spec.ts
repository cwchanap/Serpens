import { describe, expect, it } from 'vitest';
import {
	OVERLAY_SURFACE,
	SURFACE_POLICY,
	selectOverlayGates,
	resolveEscapeTarget,
	type EscapeResolution,
	type ModalOverlayId,
	type OverlayId,
	type OverlaySnapshot
} from './routeOverlays';

function snapshot(overrides: Partial<OverlaySnapshot> = {}): OverlaySnapshot {
	return {
		openOverlays: new Set(),
		isPlacementActive: false,
		isRailBuildActive: false,
		isFinanceReviewPending: false,
		selected: { worldCity: false, retailTile: false, industryTile: false, logisticsRoute: false },
		allowMenuFallback: true,
		...overrides
	};
}

const MODAL_OVERLAYS: ModalOverlayId[] = [
	'finance-review',
	'save-panel',
	'scenario-catalog',
	'scenario-results',
	'cheat-sheet',
	'game-menu',
	'goals',
	'events'
];

const DOCK_OVERLAYS: OverlayId[] = ['management-panel', 'build-menu', 'product-shelf'];

describe('surface policy', () => {
	it('matches the design table for modal, placement, dock and world surfaces', () => {
		expect(SURFACE_POLICY).toEqual({
			modal: { stopsTime: true, pausesMap: true, blocksShortcuts: true },
			placement: { stopsTime: true, pausesMap: false, blocksShortcuts: true },
			dock: { stopsTime: false, pausesMap: false, blocksShortcuts: false },
			world: { stopsTime: false, pausesMap: false, blocksShortcuts: false }
		});
	});

	it('classifies every overlay as modal or dock', () => {
		expect(OVERLAY_SURFACE).toEqual({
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
			'product-shelf': 'dock'
		});
	});
});

describe('selectOverlayGates', () => {
	it('leaves an unobstructed map, time and shortcuts running', () => {
		expect(selectOverlayGates(snapshot())).toEqual({
			isMapPaused: false,
			stopsTime: false,
			blocksShortcuts: false,
			railKeyboardEnabled: true
		});
	});

	it.each(MODAL_OVERLAYS)(
		'%s stops time, pauses the map, blocks shortcuts and gates rail keys',
		(overlay) => {
			expect(selectOverlayGates(snapshot({ openOverlays: new Set([overlay]) }))).toEqual({
				isMapPaused: true,
				stopsTime: true,
				blocksShortcuts: true,
				railKeyboardEnabled: false
			});
		}
	);

	it.each(DOCK_OVERLAYS)('%s keeps time, the map and shortcuts running', (overlay) => {
		expect(selectOverlayGates(snapshot({ openOverlays: new Set([overlay]) }))).toEqual({
			isMapPaused: false,
			stopsTime: false,
			blocksShortcuts: false,
			railKeyboardEnabled: true
		});
	});

	it('placement stops time and blocks shortcuts without pausing the map or rail keys', () => {
		expect(
			selectOverlayGates(snapshot({ isPlacementActive: true, isRailBuildActive: true }))
		).toEqual({
			isMapPaused: false,
			stopsTime: true,
			blocksShortcuts: true,
			railKeyboardEnabled: true
		});
	});

	it('a modal over placement still pauses the map and disables rail keys', () => {
		expect(
			selectOverlayGates(
				snapshot({ openOverlays: new Set(['save-panel']), isPlacementActive: true })
			)
		).toEqual({
			isMapPaused: true,
			stopsTime: true,
			blocksShortcuts: true,
			railKeyboardEnabled: false
		});
	});

	it('pending finance confirmation only removes the finance map-pause reason', () => {
		const pending = snapshot({
			openOverlays: new Set(['finance-review']),
			isFinanceReviewPending: true
		});
		expect(selectOverlayGates(pending)).toEqual({
			isMapPaused: false,
			stopsTime: true,
			blocksShortcuts: true,
			railKeyboardEnabled: false
		});
		expect(
			selectOverlayGates({ ...pending, openOverlays: new Set(['finance-review', 'save-panel']) })
				.isMapPaused
		).toBe(true);
		expect(resolveEscapeTarget(pending)).toEqual({ type: 'external-owned', owner: 'dialog' });
	});

	it('a drawer or tray keeps shortcuts and time moving', () => {
		const gates = selectOverlayGates(
			snapshot({ openOverlays: new Set(['management-panel', 'build-menu', 'product-shelf']) })
		);
		expect(gates).toEqual({
			isMapPaused: false,
			stopsTime: false,
			blocksShortcuts: false,
			railKeyboardEnabled: true
		});
	});
});

describe('resolveEscapeTarget', () => {
	it.each<OverlayId>(['finance-review', 'scenario-catalog'])(
		'%s leaves Escape to its dialog',
		(overlay) => {
			expect(resolveEscapeTarget(snapshot({ openOverlays: new Set([overlay]) }))).toEqual({
				type: 'external-owned',
				owner: 'dialog'
			});
		}
	);

	const modalOrder = [
		'scenario-results',
		'save-panel',
		'cheat-sheet',
		'game-menu',
		'goals',
		'events'
	] as const;
	it.each(modalOrder)('%s closes before rail, placement, docks and selections', (overlay) => {
		const remaining = modalOrder.slice(modalOrder.indexOf(overlay));
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>([
						...remaining,
						'management-panel',
						'build-menu',
						'product-shelf'
					]),
					isRailBuildActive: true,
					isPlacementActive: true,
					selected: { worldCity: true, retailTile: true, industryTile: true, logisticsRoute: true }
				})
			)
		).toEqual({ type: 'close-overlay', overlay });
	});

	it('active rail leaves cancellation to the canvas before placement, docks or selection', () => {
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>(['management-panel']),
					isPlacementActive: true,
					isRailBuildActive: true
				})
			)
		).toEqual({ type: 'external-owned', owner: 'canvas' });
	});

	it('finance owns Escape ahead of page dismissals and rail cancellation', () => {
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>(['finance-review', 'save-panel', 'game-menu']),
					isRailBuildActive: true,
					isPlacementActive: true
				})
			)
		).toEqual({ type: 'external-owned', owner: 'dialog' });
	});

	it('cancels placement before closing a drawer/tray or clearing selections', () => {
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>(['management-panel', 'build-menu']),
					isPlacementActive: true,
					selected: { worldCity: true, retailTile: true, industryTile: true, logisticsRoute: true }
				})
			)
		).toEqual({ type: 'cancel-placement' });
	});

	it('closes build-menu before management-panel, then the product shelf, then selections', () => {
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>(['management-panel', 'build-menu', 'product-shelf']),
					selected: { worldCity: true, retailTile: true, industryTile: true, logisticsRoute: true }
				})
			)
		).toEqual({ type: 'close-overlay', overlay: 'build-menu' });
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>(['management-panel', 'product-shelf']),
					selected: { worldCity: true, retailTile: true, industryTile: true, logisticsRoute: true }
				})
			)
		).toEqual({ type: 'close-overlay', overlay: 'management-panel' });
		expect(
			resolveEscapeTarget(
				snapshot({
					openOverlays: new Set<OverlayId>(['product-shelf']),
					selected: {
						worldCity: false,
						retailTile: true,
						industryTile: false,
						logisticsRoute: false
					}
				})
			)
		).toEqual({ type: 'close-overlay', overlay: 'product-shelf' });
	});

	it.each<[OverlaySnapshot['selected'], EscapeResolution]>([
		[
			{ worldCity: true, retailTile: true, industryTile: true, logisticsRoute: true },
			{ type: 'clear-selection', kind: 'worldCity' }
		],
		[
			{ worldCity: false, retailTile: true, industryTile: true, logisticsRoute: true },
			{ type: 'clear-selection', kind: 'retailTile' }
		],
		[
			{ worldCity: false, retailTile: false, industryTile: true, logisticsRoute: true },
			{ type: 'clear-selection', kind: 'industryTile' }
		],
		[
			{ worldCity: false, retailTile: false, industryTile: false, logisticsRoute: true },
			{ type: 'clear-selection', kind: 'logisticsRoute' }
		]
	])('clears only the first selected target in current priority: %j', (selected, expected) => {
		expect(resolveEscapeTarget(snapshot({ selected, allowMenuFallback: false }))).toEqual(expected);
	});

	it('opens the menu only when fallback is allowed and nothing else owns Escape', () => {
		expect(resolveEscapeTarget(snapshot())).toEqual({ type: 'open-game-menu' });
		expect(resolveEscapeTarget(snapshot({ allowMenuFallback: false }))).toEqual({ type: 'none' });
		expect(
			resolveEscapeTarget(
				snapshot({ openOverlays: new Set<OverlayId>(['game-menu']), allowMenuFallback: false })
			)
		).toEqual({ type: 'close-overlay', overlay: 'game-menu' });
	});
});
