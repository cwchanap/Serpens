import { asset } from '$app/paths';
import {
	getIndustryMaterialArt,
	INDUSTRIAL_BUILDING_ART,
	INDUSTRIAL_BUILDING_ART_LIST,
	INDUSTRY_MATERIAL_ART_LIST,
	INDUSTRY_RESOURCE_ART,
	INDUSTRY_RESOURCE_ART_LIST,
	INDUSTRY_TERRAIN_ART,
	INDUSTRY_TERRAIN_ART_LIST,
	RAIL_ART,
	RAIL_ART_LIST
} from '$lib/assets/gameArt';
import type { RailArtKind } from '$lib/assets/gameArt';
import Phaser from 'phaser';
import type {
	IndustryMapBuildingRender,
	IndustryMapRailRender,
	IndustryMapSnapshot,
	IndustryMapTileRender
} from '../game/industryMapRender';
import type { MapActivityBatch } from '../game/mapActivityFeedback';
import type { MaterialId } from '../game/types';
import {
	INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT,
	INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH
} from '../game/industryFootprint';
import {
	FRAME_MARGIN,
	frameTarget,
	setFramedCameraBounds,
	type FrameMargin
} from './mapCameraFrame';

export type IndustryMapEvent =
	| { type: 'tileSelected'; tileId: string }
	| { type: 'buildCancelled' }
	| { type: 'sceneReady' };
export type IndustryMapEventHandler = (event: IndustryMapEvent) => void;

/**
 * Maps a rail cell's N/E/S/W connection bitmask (N=1, E=2, S=4, W=8) to the
 * RAIL_ART variant and rotation that render it. The four base sprites have
 * fixed native orientations (straight=horizontal E+W, corner=E+S,
 * tee=E+S+W stem south, cross=4-way), so 3-bit tees are rotated so the
 * missing direction faces away from the stem, and 2-bit corners/straights
 * are rotated onto the pair of connected directions they represent.
 * 0/1-bit masks (dead ends / isolated cells) fall back to a straight piece:
 * horizontal for masks 0/2/8, vertical for masks 1/4.
 */
export function railArtForConnections(connections: number): {
	kind: RailArtKind;
	rotationDeg: 0 | 90 | 180 | 270;
} {
	switch (connections) {
		case 15:
			return { kind: 'cross', rotationDeg: 0 };
		case 14:
			return { kind: 'tee', rotationDeg: 0 };
		case 13:
			return { kind: 'tee', rotationDeg: 90 };
		case 11:
			return { kind: 'tee', rotationDeg: 180 };
		case 7:
			return { kind: 'tee', rotationDeg: 270 };
		case 10:
			return { kind: 'straight', rotationDeg: 0 };
		case 5:
			return { kind: 'straight', rotationDeg: 90 };
		case 6:
			return { kind: 'corner', rotationDeg: 0 };
		case 12:
			return { kind: 'corner', rotationDeg: 90 };
		case 9:
			return { kind: 'corner', rotationDeg: 180 };
		case 3:
			return { kind: 'corner', rotationDeg: 270 };
		case 1:
		case 4:
			return { kind: 'straight', rotationDeg: 90 };
		default:
			// Masks 0/2/8 (no connections, or a single E/W stub) plus any
			// unexpected combination fall back to a horizontal straight piece.
			return { kind: 'straight', rotationDeg: 0 };
	}
}

const RAIL_UTILIZATION_HIGH_TINT = 0xef4444;
const RAIL_UTILIZATION_MEDIUM_TINT = 0xf59e0b;
const RAIL_UTILIZATION_HIGH_THRESHOLD = 1.0;
const RAIL_UTILIZATION_MEDIUM_THRESHOLD = 0.75;
const RAIL_PREVIEW_REUSED_COLOR = 0x94a3b8;

const TILE_SIZE = 32;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.2;
const KEYBOARD_PAN_SPEED = 420;
const TERRAIN_DEPTH = 0;
const OCCUPANCY_OUTLINE_DEPTH = TERRAIN_DEPTH + 2;
const MARKER_DEPTH = 10;
const PLACEMENT_PREVIEW_DEPTH = MARKER_DEPTH - 1;
const OUTLINE_DEPTH = 20;
const PLACEMENT_PREVIEW_VALID_COLOR = 0x6b7e3a;
const PLACEMENT_PREVIEW_INVALID_COLOR = 0x8e2a1f;
const PLACEMENT_PREVIEW_ALPHA = 0.28;
// Resource-anchored buildings (Water Pump, farms, …) have only a handful of
// valid anchors, so they get a brighter fill/outline over a fainter invalid
// wash instead of the standard olive-on-red preview.
const PLACEMENT_PREVIEW_RESOURCE_COLOR = 0xf2c14e;
const PLACEMENT_PREVIEW_RESOURCE_ALPHA = 0.55;
const PLACEMENT_PREVIEW_RESOURCE_INVALID_ALPHA = 0.1;
/** Wall-clock lifetime of a one-shot production pulse, measured on the frame loop clock. */
const ACTIVITY_PULSE_DURATION_MS = 600;
const ACTIVITY_RING_COLOR = 0xf5c542;
const ACTIVITY_MATERIAL_SIZE = 20;

const STATUS_COLORS: Record<IndustryMapBuildingRender['status'], number> = {
	idle: 0xb8a271,
	produced: 0x4b5a2b,
	'imported-inputs': 0xb8862f,
	stalled: 0xa855f7,
	blocked: 0x8e2a1f
};
const STATUS_GLYPH_COLOR = 0xfff4dc;

type CameraPanKeys = Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
interface BuildingSpriteEntry {
	id: string;
	sprite: Phaser.GameObjects.Image;
}

interface TileFootprint {
	x: number;
	y: number;
	width: number;
	height: number;
}

function industryTextureKey(path: string): string {
	return `industry:${path}`;
}

function preloadIndustryAsset(scene: Phaser.Scene, path: string): void {
	const key = industryTextureKey(path);

	if (!scene.textures.exists(key)) {
		scene.load.image(key, asset(path));
	}
}

interface ActivityPulse {
	/**
	 * Frame clock bounding the pulse's wall-time life: the last tick before
	 * acceptance, or the first draw pass when no frame has run yet.
	 */
	startTime?: number;
	materialId?: MaterialId;
	image?: Phaser.GameObjects.Image;
}

export class IndustryMapScene extends Phaser.Scene {
	private snapshot: IndustryMapSnapshot | null = null;
	private eventHandler: IndustryMapEventHandler | null = null;
	private mapGraphics?: Phaser.GameObjects.Graphics;
	private placementPreviewGraphics?: Phaser.GameObjects.Graphics;
	private occupancyGraphics?: Phaser.GameObjects.Graphics;
	private markerGraphics?: Phaser.GameObjects.Graphics;
	private outlineGraphics?: Phaser.GameObjects.Graphics;
	private tileZones: Phaser.GameObjects.Zone[] = [];
	private tileGrid = new Map<string, IndustryMapTileRender>();
	private tileById = new Map<string, IndustryMapTileRender>();
	private selectedTile: IndustryMapTileRender | null = null;
	private terrainKey: string | null = null;
	private lastCameraKey: string | null = null;
	private terrainSprites: Phaser.GameObjects.Image[] = [];
	private resourceSprites: Phaser.GameObjects.Image[] = [];
	private railSprites: Phaser.GameObjects.Image[] = [];
	private buildingSprites: Phaser.GameObjects.Image[] = [];
	private buildingSpriteEntries: BuildingSpriteEntry[] = [];
	private buildingSpriteById = new Map<string, Phaser.GameObjects.Image>();
	private hoverTileId: string | null = null;
	private isDragging = false;
	private hasDragged = false;
	private dragStartPoint: { x: number; y: number } | null = null;
	private lastDragPoint: { x: number; y: number } | null = null;
	private hasUserAdjustedCamera = false;
	private frameMargin: FrameMargin = FRAME_MARGIN;
	// Valid-anchor set the camera last auto-panned for, so a resource preview
	// pans at most once per armed placement instead of on every snapshot.
	private lastPlacementPanKey: string | null = null;
	private panKeys: CameraPanKeys | null = null;
	// When false, the always-on keydown-ESC listener is suppressed so Escape
	// presses that close a page-level overlay (save panel, build menu, etc.)
	// do not also fire buildCancelled behind the overlay and silently pop a
	// rail waypoint or exit rail mode.
	private keyboardEnabled = true;
	private handledEscapes = new WeakSet<KeyboardEvent>();
	private activityPulses = new Map<string, ActivityPulse>();
	private lastFrameTime: number | null = null;
	private reducedMotion = false;

	constructor() {
		super({ key: 'IndustryMapScene' });
	}

	preload(): void {
		for (const path of [
			...INDUSTRY_TERRAIN_ART_LIST,
			...INDUSTRY_RESOURCE_ART_LIST,
			...INDUSTRY_MATERIAL_ART_LIST,
			...INDUSTRIAL_BUILDING_ART_LIST,
			...RAIL_ART_LIST
		]) {
			preloadIndustryAsset(this, path);
		}
	}

	create(): void {
		this.mapGraphics = this.add.graphics().setDepth(TERRAIN_DEPTH + 1);
		this.occupancyGraphics = this.add.graphics().setDepth(OCCUPANCY_OUTLINE_DEPTH);
		this.placementPreviewGraphics = this.add.graphics().setDepth(PLACEMENT_PREVIEW_DEPTH);
		this.markerGraphics = this.add.graphics().setDepth(MARKER_DEPTH + 1);
		this.outlineGraphics = this.add.graphics().setDepth(OUTLINE_DEPTH);
		this.cameras.main.setZoom(1);
		this.panKeys =
			(this.input.keyboard?.addKeys?.('W,A,S,D', false) as CameraPanKeys | undefined) ?? null;
		this.scale.on(Phaser.Scale.Events.RESIZE, this.handleResize, this);
		this.input.on('pointermove', this.handlePointerMove, this);
		this.input.on('pointerup', this.handlePointerUp, this);
		this.input.on('wheel', this.handleWheel, this);
		this.input.keyboard?.on('keydown-ESC', this.handleBuildCancelKey, this);
		this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroySceneObjects, this);
		this.renderSnapshot();
		// Last step of create(): the wrapper treats this as "scene ready" for activity delivery.
		this.eventHandler?.({ type: 'sceneReady' });
	}

	update(time: number, delta = 0): void {
		this.lastFrameTime = time;
		this.updateKeyboardPan(delta);
		this.updateBuildingSprites(time);
		this.drawMarkerGraphics(time);
		this.updateCanvasCameraAttributes();
	}

	setEventHandler(handler: IndustryMapEventHandler | null): void {
		this.eventHandler = handler;
	}

	/**
	 * Enables or disables the scene's keyboard controls (WASD camera pan and
	 * Escape-to-cancel-build). Called by IndustryMap.svelte based on
	 * whether a page-level overlay is open, so Escape that closes an overlay
	 * does not also fire buildCancelled behind it.
	 */
	setKeyboardEnabled(enabled: boolean): void {
		this.keyboardEnabled = enabled;
	}

	updateSnapshot(snapshot: IndustryMapSnapshot): void {
		this.snapshot = snapshot;
		this.renderSnapshot();
	}

	/** Sets how much of each canvas edge the frame covers. Keeps the player's own pan and zoom. */
	setFrameMargin(margin: FrameMargin): void {
		this.frameMargin = margin;
		// Before create() there is no camera yet; the first render applies the margin.
		if (this.mapGraphics) {
			this.setCameraBounds();
		}
	}

	setReducedMotion(reduced: boolean): void {
		this.reducedMotion = reduced;
	}

	/**
	 * Clears the accept-time frame clock. The wrapper calls this on the pause→resume
	 * transition so a batch accepted after resume — but before the first resumed
	 * frame — falls back to first-draw stamping instead of taking the stale
	 * pre-pause clock and expiring immediately. Pulses already stamped keep their
	 * start, so activity accepted before the pause still expires on wall time.
	 */
	resetFrameClock(): void {
		this.lastFrameTime = null;
	}

	/**
	 * Starts a one-shot pulse for each entity in the batch. A repeat for an entity that
	 * is still pulsing keeps its original start. The start is stamped from the last
	 * frame clock — falling back to the first draw when no frame has run — so a pulse
	 * accepted before a pause expires on wall time instead of replaying on resume.
	 */
	showMapActivity(batch: MapActivityBatch): void {
		for (const activity of batch.activities) {
			if (!this.activityPulses.has(activity.entityId)) {
				this.activityPulses.set(
					activity.entityId,
					activity.kind === 'production'
						? { materialId: activity.materialId, startTime: this.lastFrameTime ?? undefined }
						: { startTime: this.lastFrameTime ?? undefined }
				);
			}
		}

		this.updateCanvasMapActivityAttributes(batch);
	}

	private renderSnapshot(): void {
		// Scene services (textures, add, cameras, game.canvas) are not
		// injected until create() runs. updateSnapshot can be called right
		// after `new Phaser.Game()` and before the scene boots (see
		// IndustryMap.svelte's startPhaser), so defer ALL rendering here —
		// drawRails/createRailSprite dereference this.textures, which would
		// throw and mark the map unavailable. create() calls renderSnapshot
		// once booted, and updateSnapshot stores the latest snapshot in the
		// meantime.
		if (!this.mapGraphics) {
			return;
		}

		if (!this.snapshot) {
			this.occupancyGraphics?.clear();
			this.placementPreviewGraphics?.clear();
			this.updateCanvasPlacementPreviewAttributes(0, 0);
			this.updateCanvasIndustryAttributes();
			this.drawRails();
			return;
		}

		// Compute a key that captures all terrain-affecting fields. If this
		// key hasn't changed since the last render, we skip the expensive
		// O(tiles) terrain sprite recreation and mapGraphics redraw.
		const newTerrainKey = this.computeTerrainKey();
		const terrainChanged = newTerrainKey !== this.terrainKey;

		if (terrainChanged) {
			this.mapGraphics.clear();
			// A new terrain identity means another city or map, so in-flight pulses are dropped.
			this.clearActivityPulses();
			this.destroyTileZones();
			this.destroyTerrainSprites();
			// The terrain key combines cityId|widthxheight with every tile's
			// terrain/variant/locked fields. All of those are generated once at
			// city creation and are immutable for a city's lifetime, so a key
			// change unambiguously means we switched cities (city swap,
			// world-city open, or save load) — re-frame the camera to the new
			// city instead of honoring the user's pan/zoom from the previous
			// city. CAUTION: if a field that can mutate mid-session is ever
			// folded into this key, this reframe would fire spuriously and
			// reset the user's pan/zoom, so keep the key immutable-per-city.
			this.hasUserAdjustedCamera = false;
			this.setCameraBounds();

			this.tileGrid.clear();
			this.tileById.clear();
			this.selectedTile = null;

			for (const tile of this.snapshot.tiles) {
				this.drawTile(tile);
				this.tileGrid.set(`${tile.x},${tile.y}`, tile);
				this.tileById.set(tile.id, tile);

				if (tile.selected) {
					this.selectedTile = tile;
				}
			}

			if (this.hoverTileId && !this.tileById.has(this.hoverTileId)) {
				this.hoverTileId = null;
			}

			this.createMapInteractionZone();
			this.terrainKey = newTerrainKey;
		} else {
			// Terrain unchanged — update selection from the new snapshot.
			this.selectedTile = this.snapshot.selectedTileId
				? (this.snapshot.tiles.find((tile) => tile.id === this.snapshot?.selectedTileId) ?? null)
				: null;
		}

		// Always update these — they change frequently between snapshots.
		this.drawOccupancyOutlines();
		this.placementPreviewGraphics?.clear();
		this.drawPlacementPreview();
		this.drawRailPreview();
		this.rebuildMarkerSprites();
		this.drawRails();
		this.drawMarkerGraphics(this.lastFrameTime);
		this.drawInteractionOutlines();
	}

	private computeTerrainKey(): string {
		if (!this.snapshot) {
			return '';
		}

		let key = `${this.snapshot.cityId}|${this.snapshot.width}x${this.snapshot.height}`;

		for (const tile of this.snapshot.tiles) {
			key += `|${tile.terrain},${tile.locked},${tile.resource ?? ''}`;
		}

		return key;
	}

	private drawTile(tile: IndustryMapTileRender): void {
		const graphics = this.mapGraphics;

		if (!graphics) {
			return;
		}

		const x = tile.x * TILE_SIZE;
		const y = tile.y * TILE_SIZE;
		const terrainPath = INDUSTRY_TERRAIN_ART[tile.terrain];
		const terrainTextureKey = industryTextureKey(terrainPath);
		const hasTerrainTexture = this.textures.exists(terrainTextureKey);

		if (hasTerrainTexture) {
			const terrainSprite = this.add
				.image(x + TILE_SIZE / 2, y + TILE_SIZE / 2, terrainTextureKey)
				.setDisplaySize(TILE_SIZE, TILE_SIZE)
				.setDepth(TERRAIN_DEPTH);

			if (tile.locked) {
				terrainSprite.setAlpha(0.62).setTint(0x64748b);
			}

			this.terrainSprites.push(terrainSprite);
		}

		graphics.lineStyle(1, 0x1b130a, 0.18);
		graphics.strokeRect(x, y, TILE_SIZE, TILE_SIZE);

		if (tile.locked) {
			graphics.fillStyle(0x111827, 0.34);
			graphics.fillRect(x, y, TILE_SIZE, TILE_SIZE);
		}
	}

	private drawOccupancyOutlines(): void {
		if (!this.occupancyGraphics || !this.snapshot) {
			return;
		}

		this.occupancyGraphics.clear();
		if (!this.snapshot.placementPreview) return;
		this.occupancyGraphics.lineStyle(3, 0x0f766e, 0.95);

		for (const building of this.snapshot.buildings) {
			this.strokeFootprintRect(this.occupancyGraphics, this.getBuildingFootprint(building), 3);
		}
	}

	private createMapInteractionZone(): void {
		if (!this.snapshot) {
			return;
		}

		const width = Math.max(TILE_SIZE, this.snapshot.width * TILE_SIZE);
		const height = Math.max(TILE_SIZE, this.snapshot.height * TILE_SIZE);
		const zone = this.add
			.zone(0, 0, width, height)
			.setOrigin(0)
			.setInteractive({ useHandCursor: true });

		zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
			if (!this.isCanvasPointer(pointer)) {
				return;
			}

			if (pointer.button === 2) {
				this.eventHandler?.({ type: 'buildCancelled' });
				return;
			}

			if (pointer.leftButtonDown()) {
				this.isDragging = true;
				this.hasDragged = false;
				this.dragStartPoint = { x: pointer.x, y: pointer.y };
				this.lastDragPoint = { x: pointer.x, y: pointer.y };
			}
		});

		zone.on('pointerup', (pointer: Phaser.Input.Pointer) => {
			if (!this.didPointerStartOnCanvas(pointer)) {
				return;
			}

			// Only left-click completes tile selection; right-click cancel is
			// handled on pointerdown and must never emit tileSelected on up.
			if (pointer.button !== 0) {
				return;
			}

			if (this.didDrag(pointer)) {
				return;
			}

			const tile = this.getTileAtPointer(pointer);

			if (tile) {
				this.eventHandler?.({ type: 'tileSelected', tileId: tile.id });
			}
		});

		zone.on('pointerout', () => {
			if (this.hoverTileId !== null) {
				this.hoverTileId = null;
				this.drawInteractionOutlines();
			}
		});

		this.tileZones = [zone];
	}

	private getTileAtPointer(pointer: Phaser.Input.Pointer): IndustryMapTileRender | null {
		const worldX = pointer.worldX ?? pointer.x;
		const worldY = pointer.worldY ?? pointer.y;
		const tileX = Math.floor(worldX / TILE_SIZE);
		const tileY = Math.floor(worldY / TILE_SIZE);

		return this.tileGrid.get(`${tileX},${tileY}`) ?? null;
	}

	private rebuildMarkerSprites(): void {
		this.destroyResourceSprites();
		this.destroyBuildingSprites();

		if (!this.snapshot) {
			this.updateCanvasIndustryAttributes();
			return;
		}

		for (const tile of this.snapshot.tiles) {
			if (tile.resource) {
				this.createResourceSprite(tile);
			}
		}

		for (const building of this.snapshot.buildings) {
			this.createBuildingSprite(building);
		}

		this.updateBuildingSprites(this.lastFrameTime ?? 0);
		this.updateCanvasIndustryAttributes();
	}

	private drawRails(): void {
		this.destroyRailSprites();

		if (!this.snapshot) {
			this.updateCanvasRailAttributes();
			return;
		}

		for (const rail of this.snapshot.rails) {
			this.createRailSprite(rail);
		}

		this.updateCanvasRailAttributes();
	}

	private createRailSprite(rail: IndustryMapRailRender): void {
		const { kind, rotationDeg } = railArtForConnections(rail.connections);
		const railPath = RAIL_ART[kind];
		const railTextureKey = industryTextureKey(railPath);

		if (!this.textures.exists(railTextureKey)) {
			return;
		}

		const x = rail.x * TILE_SIZE + TILE_SIZE / 2;
		const y = rail.y * TILE_SIZE + TILE_SIZE / 2;
		const railSprite = this.add
			.image(x, y, railTextureKey)
			.setDisplaySize(TILE_SIZE, TILE_SIZE)
			.setDepth(OCCUPANCY_OUTLINE_DEPTH + 1)
			.setAngle(rotationDeg);

		if (rail.utilization >= RAIL_UTILIZATION_HIGH_THRESHOLD) {
			railSprite.setTint(RAIL_UTILIZATION_HIGH_TINT);
		} else if (rail.utilization >= RAIL_UTILIZATION_MEDIUM_THRESHOLD) {
			railSprite.setTint(RAIL_UTILIZATION_MEDIUM_TINT);
		} else {
			railSprite.clearTint();
		}

		this.railSprites.push(railSprite);
	}

	private drawRailPreview(): void {
		if (!this.placementPreviewGraphics || !this.snapshot?.railPreview) {
			return;
		}

		const graphics = this.placementPreviewGraphics;

		for (const cell of this.snapshot.railPreview.cells) {
			const color = cell.isNew ? PLACEMENT_PREVIEW_VALID_COLOR : RAIL_PREVIEW_REUSED_COLOR;
			const x = cell.x * TILE_SIZE;
			const y = cell.y * TILE_SIZE;

			graphics.fillStyle(color, PLACEMENT_PREVIEW_ALPHA);
			graphics.fillRect(x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12);
		}
	}

	private drawPlacementPreview(): void {
		if (!this.placementPreviewGraphics || !this.snapshot?.placementPreview) {
			this.placementPreviewGraphics?.clear();
			this.updateCanvasPlacementPreviewAttributes(0, 0);
			this.lastPlacementPanKey = null;
			return;
		}

		const graphics = this.placementPreviewGraphics;
		graphics.clear();
		const validTileIds = new Set(this.snapshot.placementPreview.validTileIds);
		const invalidTileIds = new Set(this.snapshot.placementPreview.invalidTileIds);
		const emphasizeResource = Boolean(this.snapshot.placementPreview.requiredResource);

		// Draw invalid spans first so a valid 2x2 industrial footprint that
		// abuts an invalid anchor paints over the shared cells. The click
		// resolver maps any cell inside a valid footprint back to that valid
		// anchor, so the topmost color must match the click outcome.
		this.drawPlacementPreviewSpans(
			invalidTileIds,
			PLACEMENT_PREVIEW_INVALID_COLOR,
			emphasizeResource ? PLACEMENT_PREVIEW_RESOURCE_INVALID_ALPHA : PLACEMENT_PREVIEW_ALPHA
		);
		if (emphasizeResource) {
			this.drawPlacementPreviewSpans(
				validTileIds,
				PLACEMENT_PREVIEW_RESOURCE_COLOR,
				PLACEMENT_PREVIEW_RESOURCE_ALPHA,
				3
			);
			this.panToPlacementTargets(validTileIds);
		} else {
			this.drawPlacementPreviewSpans(validTileIds, PLACEMENT_PREVIEW_VALID_COLOR);
			this.lastPlacementPanKey = null;
		}

		this.updateCanvasPlacementPreviewAttributes(
			validTileIds.size,
			invalidTileIds.size,
			emphasizeResource
		);
	}

	/**
	 * When a resource-anchored building is armed and none of its valid anchors
	 * is on screen, center the camera on the anchor nearest the current view.
	 * Runs once per distinct anchor set so later snapshots never fight the
	 * player's own panning.
	 */
	private panToPlacementTargets(validTileIds: ReadonlySet<string>): void {
		const key = [...validTileIds].join('|');
		if (key === this.lastPlacementPanKey) {
			return;
		}
		this.lastPlacementPanKey = key;

		const targets = [...validTileIds]
			.map((tileId) => this.tileById.get(tileId))
			.filter((tile): tile is IndustryMapTileRender => tile !== undefined);
		if (targets.length === 0) {
			return;
		}

		const camera = this.cameras.main;
		const view = camera.worldView;
		const footprintWidth = INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH * TILE_SIZE;
		const footprintHeight = INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT * TILE_SIZE;
		const visible = targets.some(
			(tile) =>
				tile.x * TILE_SIZE + footprintWidth > view.x &&
				tile.x * TILE_SIZE < view.x + view.width &&
				tile.y * TILE_SIZE + footprintHeight > view.y &&
				tile.y * TILE_SIZE < view.y + view.height
		);
		if (visible) {
			return;
		}

		const viewCenterX = view.x + view.width / 2;
		const viewCenterY = view.y + view.height / 2;
		const nearest = targets.reduce((best, tile) => {
			const distance = (tile: IndustryMapTileRender) =>
				Math.hypot(
					tile.x * TILE_SIZE + footprintWidth / 2 - viewCenterX,
					tile.y * TILE_SIZE + footprintHeight / 2 - viewCenterY
				);
			return distance(tile) < distance(best) ? tile : best;
		});
		camera.centerOn(
			nearest.x * TILE_SIZE + footprintWidth / 2,
			nearest.y * TILE_SIZE + footprintHeight / 2
		);
		this.hasUserAdjustedCamera = true;
		this.updateCanvasCameraAttributes();
	}

	private drawPlacementPreviewSpans(
		tileIds: ReadonlySet<string>,
		color: number,
		alpha = PLACEMENT_PREVIEW_ALPHA,
		lineWidth = 2
	): void {
		if (!this.placementPreviewGraphics || tileIds.size === 0) {
			return;
		}

		const tiles = [...tileIds]
			.map((tileId) => this.tileById.get(tileId))
			.filter((tile): tile is IndustryMapTileRender => tile !== undefined)
			.sort((first, second) => first.y - second.y || first.x - second.x);

		if (tiles.length === 0) {
			return;
		}

		this.placementPreviewGraphics.fillStyle(color, alpha);
		this.placementPreviewGraphics.lineStyle(lineWidth, color, lineWidth > 2 ? 0.95 : 0.55);

		let runStart = tiles[0]!;
		let previous = runStart;

		for (const tile of tiles.slice(1)) {
			if (tile.y === previous.y && tile.x === previous.x + 1) {
				previous = tile;
				continue;
			}

			this.drawPlacementPreviewSpan(runStart, previous);
			runStart = tile;
			previous = tile;
		}

		this.drawPlacementPreviewSpan(runStart, previous);
	}

	private drawPlacementPreviewSpan(
		startTile: IndustryMapTileRender,
		endTile: IndustryMapTileRender
	): void {
		if (!this.placementPreviewGraphics) {
			return;
		}

		const x = startTile.x * TILE_SIZE;
		const y = startTile.y * TILE_SIZE;
		const width = (endTile.x - startTile.x + INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH) * TILE_SIZE;
		const height = INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT * TILE_SIZE;

		this.placementPreviewGraphics.fillRect(x + 2, y + 2, width - 4, height - 4);
		this.placementPreviewGraphics.strokeRect(x + 2, y + 2, width - 4, height - 4);
	}

	// null before the first frame, as in the city scene: no clock, so no pulse work yet.
	private drawMarkerGraphics(time: number | null): void {
		if (!this.markerGraphics) {
			return;
		}

		this.markerGraphics.clear();

		if (!this.snapshot) {
			this.updateCanvasIndustryAttributes();
			return;
		}

		this.snapshot.buildings.forEach((building) => {
			if (this.buildingSpriteById.has(building.id)) {
				this.drawBuildingStatusDot(building);
			}
		});

		if (time !== null) {
			this.drawActivityPulses(this.markerGraphics, this.snapshot.buildings, time);
		}

		this.updateCanvasIndustryAttributes();
	}

	/**
	 * Draws one ring per pulse whose building is in the current snapshot, with the produced
	 * material's icon on the footprint's top-right corner. Life runs from acceptance, so a
	 * pulse that waited (absent building, pause) still expires on wall time. Once a pulse
	 * has rendered its icon, losing its building from the snapshot — a same-city
	 * demolition — drops the icon and the pulse instead of letting it linger on the
	 * vacant footprint until expiry; a pulse still waiting for its target keeps waiting.
	 */
	private drawActivityPulses(
		graphics: Phaser.GameObjects.Graphics,
		buildings: readonly IndustryMapBuildingRender[],
		time: number
	): void {
		for (const [buildingId, pulse] of this.activityPulses) {
			pulse.startTime ??= time;
			const elapsed = time - pulse.startTime;

			if (elapsed >= ACTIVITY_PULSE_DURATION_MS) {
				pulse.image?.destroy();
				this.activityPulses.delete(buildingId);
				continue;
			}

			const building = buildings.find((candidate) => candidate.id === buildingId);

			if (!building) {
				if (pulse.image) {
					pulse.image.destroy();
					this.activityPulses.delete(buildingId);
				}
				continue;
			}

			// The ring starts 3px outside the footprint and spreads 5px while it fades.
			// Reduced motion holds the first-frame ring and icon still for the whole lifetime.
			const progress = this.reducedMotion ? 0 : elapsed / ACTIVITY_PULSE_DURATION_MS;
			const footprint = this.getBuildingFootprint(building);
			graphics.lineStyle(3, ACTIVITY_RING_COLOR, 0.9 * (1 - progress));
			this.strokeFootprintRect(graphics, footprint, -(3 + 5 * progress));

			if (pulse.materialId) {
				const textureKey = industryTextureKey(getIndustryMaterialArt(pulse.materialId));

				if (!pulse.image && this.textures.exists(textureKey)) {
					pulse.image = this.add
						.image((footprint.x + footprint.width) * TILE_SIZE, footprint.y * TILE_SIZE, textureKey)
						.setDisplaySize(ACTIVITY_MATERIAL_SIZE, ACTIVITY_MATERIAL_SIZE)
						.setDepth(MARKER_DEPTH + 1);
				}

				pulse.image?.setAlpha(1 - progress);
			}
		}
	}

	private clearActivityPulses(): void {
		for (const pulse of this.activityPulses.values()) {
			pulse.image?.destroy();
		}

		this.activityPulses.clear();
	}

	private createResourceSprite(tile: IndustryMapTileRender): void {
		if (!tile.resource) {
			return;
		}

		const x = tile.x * TILE_SIZE + TILE_SIZE * 0.72;
		const y = tile.y * TILE_SIZE + TILE_SIZE * 0.28;
		const resourcePath = INDUSTRY_RESOURCE_ART[tile.resource];
		const resourceTextureKey = industryTextureKey(resourcePath);

		if (!this.textures.exists(resourceTextureKey)) {
			return;
		}

		const resourceSprite = this.add
			.image(x, y, resourceTextureKey)
			.setDisplaySize(22, 22)
			.setDepth(MARKER_DEPTH);

		this.resourceSprites.push(resourceSprite);
	}

	private createBuildingSprite(building: IndustryMapBuildingRender): void {
		const buildingPath = INDUSTRIAL_BUILDING_ART[building.typeId];
		const buildingTextureKey = industryTextureKey(buildingPath);

		if (!this.textures.exists(buildingTextureKey)) {
			return;
		}

		const position = this.getBuildingMarkerPosition(building, 0, 0);
		const footprintWidth = getBuildingFootprintWidth(building);
		const footprintHeight = getBuildingFootprintHeight(building);
		const buildingSprite = this.add
			.image(position.x, position.y, buildingTextureKey)
			.setDisplaySize(footprintWidth * TILE_SIZE, footprintHeight * TILE_SIZE)
			.setDepth(MARKER_DEPTH);

		this.buildingSprites.push(buildingSprite);
		this.buildingSpriteEntries.push({ id: building.id, sprite: buildingSprite });
		this.buildingSpriteById.set(building.id, buildingSprite);
	}

	private updateBuildingSprites(time: number): void {
		if (!this.snapshot) {
			return;
		}

		this.snapshot.buildings.forEach((building, index) => {
			const sprite = this.buildingSpriteById.get(building.id);

			if (!sprite) {
				return;
			}

			const position = this.getBuildingMarkerPosition(building, index, time);
			sprite.setPosition(position.x, position.y);
		});
	}

	private drawBuildingStatusDot(building: IndustryMapBuildingRender): void {
		if (!this.markerGraphics) {
			return;
		}

		const center = getBuildingFootprintCenter(building);
		const fillColor = STATUS_COLORS[building.status];
		const zoom = this.cameras.main.zoom || 1;
		const radius = 12 / zoom;
		const statusY = center.y - (getBuildingFootprintHeight(building) * TILE_SIZE) / 2 - 15 / zoom;
		this.markerGraphics.fillStyle(fillColor, 0.98);
		this.markerGraphics.fillCircle(center.x, statusY, radius);
		this.markerGraphics.lineStyle(1 / zoom, 0x4a3b27, 0.9);
		this.markerGraphics.strokeCircle(center.x, statusY, radius);

		if (building.status === 'blocked') {
			const armReach = radius * 0.4;
			this.markerGraphics.lineStyle(radius * 0.2, STATUS_GLYPH_COLOR, 1);
			this.markerGraphics.lineBetween(
				center.x - armReach,
				statusY - armReach,
				center.x + armReach,
				statusY + armReach
			);
			this.markerGraphics.lineBetween(
				center.x + armReach,
				statusY - armReach,
				center.x - armReach,
				statusY + armReach
			);
		} else if (building.status === 'stalled') {
			const barWidth = radius * 0.24;
			const barHalfGap = radius * 0.12;
			const barHeight = radius * 0.9;
			this.markerGraphics.fillStyle(STATUS_GLYPH_COLOR, 1);
			this.markerGraphics.fillRect(
				center.x - barHalfGap - barWidth,
				statusY - barHeight / 2,
				barWidth,
				barHeight
			);
			this.markerGraphics.fillRect(
				center.x + barHalfGap,
				statusY - barHeight / 2,
				barWidth,
				barHeight
			);
		}
	}

	private getBuildingMarkerPosition(
		building: IndustryMapBuildingRender,
		index: number,
		time: number
	): { x: number; y: number } {
		// Reduced motion scales the bob amplitude to zero; the formula itself is unchanged.
		const bobScale = this.reducedMotion ? 0 : 1;
		const center = getBuildingFootprintCenter(building);

		return {
			x: center.x,
			y: center.y + Math.sin(time / 360 + index) * 1.8 * bobScale
		};
	}

	private drawInteractionOutlines(): void {
		if (!this.outlineGraphics || !this.snapshot) {
			return;
		}

		this.outlineGraphics.clear();

		const hoveredTile = this.hoverTileId ? this.tileById.get(this.hoverTileId) : null;

		if (hoveredTile) {
			this.outlineGraphics.lineStyle(1.5 / (this.cameras.main.zoom || 1), 0xb8862f, 0.85);
			this.strokeFootprintRect(this.outlineGraphics, this.getInteractionFootprint(hoveredTile), 2);
		}

		if (this.selectedTile) {
			this.outlineGraphics.lineStyle(2 / (this.cameras.main.zoom || 1), 0xd4a852, 1);
			this.strokeFootprintRect(
				this.outlineGraphics,
				this.getInteractionFootprint(this.selectedTile),
				1
			);
		}
	}

	private getInteractionFootprint(tile: IndustryMapTileRender): TileFootprint {
		const building = this.getBuildingForTile(tile);

		if (building) {
			return this.getBuildingFootprint(building);
		}

		if (this.snapshot?.placementPreview) {
			return this.getPlacementFootprint(tile);
		}

		return {
			x: tile.x,
			y: tile.y,
			width: 1,
			height: 1
		};
	}

	private getBuildingForTile(tile: IndustryMapTileRender): IndustryMapBuildingRender | null {
		return (
			this.snapshot?.buildings.find((building) => {
				const width = getBuildingFootprintWidth(building);
				const height = getBuildingFootprintHeight(building);

				return (
					tile.x >= building.x &&
					tile.x < building.x + width &&
					tile.y >= building.y &&
					tile.y < building.y + height
				);
			}) ?? null
		);
	}

	private getBuildingFootprint(building: IndustryMapBuildingRender): TileFootprint {
		return {
			x: building.x,
			y: building.y,
			width: getBuildingFootprintWidth(building),
			height: getBuildingFootprintHeight(building)
		};
	}

	private getPlacementFootprint(tile: IndustryMapTileRender): TileFootprint {
		return {
			x: tile.x,
			y: tile.y,
			width: INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH,
			height: INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT
		};
	}

	private strokeFootprintRect(
		graphics: Phaser.GameObjects.Graphics,
		footprint: TileFootprint,
		inset: number
	): void {
		const rect = getFootprintPixelRect(footprint, inset);
		graphics.strokeRect(rect.x, rect.y, rect.width, rect.height);
	}

	private isCanvasPointer(pointer: Phaser.Input.Pointer): boolean {
		return pointer.event.target === this.game.canvas;
	}

	private didPointerStartOnCanvas(pointer: Phaser.Input.Pointer): boolean {
		return pointer.downElement === this.game.canvas;
	}

	private handlePointerMove(pointer: Phaser.Input.Pointer): void {
		if (this.isDragging && this.lastDragPoint && pointer.isDown) {
			const camera = this.cameras.main;
			const zoom = camera.zoom || 1;
			this.hasUserAdjustedCamera = true;
			camera.scrollX -= (pointer.x - this.lastDragPoint.x) / zoom;
			camera.scrollY -= (pointer.y - this.lastDragPoint.y) / zoom;
			this.updateCanvasCameraAttributes();

			if (this.dragStartPoint && this.didMoveBeyondClickSlop(pointer, this.dragStartPoint)) {
				this.hasDragged = true;
			}

			this.lastDragPoint = { x: pointer.x, y: pointer.y };
			return;
		}

		if (this.isCanvasPointer(pointer)) {
			const tile = this.getTileAtPointer(pointer);
			const newHoverId = tile?.id ?? null;

			if (newHoverId !== this.hoverTileId) {
				this.hoverTileId = newHoverId;
				this.drawInteractionOutlines();
			}
		}
	}

	private updateKeyboardPan(deltaMs: number): void {
		if (!this.keyboardEnabled || !this.panKeys || deltaMs <= 0) {
			return;
		}

		const horizontal = Number(this.panKeys.D.isDown) - Number(this.panKeys.A.isDown);
		const vertical = Number(this.panKeys.S.isDown) - Number(this.panKeys.W.isDown);
		if (horizontal === 0 && vertical === 0) {
			return;
		}

		const magnitude = Math.hypot(horizontal, vertical);
		const camera = this.cameras.main;
		const distance = (KEYBOARD_PAN_SPEED * (deltaMs / 1000)) / (camera.zoom || 1);
		this.hasUserAdjustedCamera = true;
		camera.scrollX += (horizontal / magnitude) * distance;
		camera.scrollY += (vertical / magnitude) * distance;
		this.updateCanvasCameraAttributes();
	}

	private handlePointerUp(): void {
		this.isDragging = false;
		this.dragStartPoint = null;
		this.lastDragPoint = null;
	}

	private handleWheel(
		pointer: Phaser.Input.Pointer,
		gameObjects: Phaser.GameObjects.GameObject[],
		deltaX: number,
		deltaY: number
	): void {
		void pointer;
		void gameObjects;
		void deltaX;

		const camera = this.cameras.main;
		const nextZoom = Phaser.Math.Clamp(camera.zoom - deltaY * 0.001, MIN_ZOOM, MAX_ZOOM);
		this.hasUserAdjustedCamera = true;
		camera.setZoom(nextZoom);
		this.updateCameraBounds();
		this.updateCanvasCameraAttributes();
	}

	private handleResize(): void {
		this.fitCameraToViewport();
	}

	private handleBuildCancelKey(event: KeyboardEvent): void {
		// Phaser empties its key queue once per frame but replays it on every key
		// event, so a second press within a slow frame delivers the first one again.
		if (this.handledEscapes.has(event)) return;
		this.handledEscapes.add(event);
		if (!this.keyboardEnabled) return;
		this.eventHandler?.({ type: 'buildCancelled' });
	}

	private didDrag(pointer: Phaser.Input.Pointer): boolean {
		return (
			this.hasDragged ||
			(this.dragStartPoint ? this.didMoveBeyondClickSlop(pointer, this.dragStartPoint) : false)
		);
	}

	private didMoveBeyondClickSlop(
		pointer: Phaser.Input.Pointer,
		startPoint: { x: number; y: number }
	): boolean {
		return Math.abs(pointer.x - startPoint.x) > 4 || Math.abs(pointer.y - startPoint.y) > 4;
	}

	private setCameraBounds(): void {
		this.updateCameraBounds();
		this.fitCameraToViewport();
	}

	private updateCameraBounds(): void {
		const width = Math.max(TILE_SIZE, (this.snapshot?.width ?? 0) * TILE_SIZE);
		const height = Math.max(TILE_SIZE, (this.snapshot?.height ?? 0) * TILE_SIZE);
		setFramedCameraBounds(this.cameras.main, width, height, this.frameMargin);
	}

	private fitCameraToViewport(): void {
		if (!this.snapshot || this.hasUserAdjustedCamera) {
			this.updateCanvasCameraAttributes();
			return;
		}

		const worldWidth = Math.max(TILE_SIZE, this.snapshot.width * TILE_SIZE);
		const worldHeight = Math.max(TILE_SIZE, this.snapshot.height * TILE_SIZE);
		const viewportWidth = Math.max(1, this.scale.width);
		const viewportHeight = Math.max(1, this.scale.height);
		const zoom = Phaser.Math.Clamp(
			Math.max(
				1.5,
				Math.min(2.2, viewportWidth / 800),
				viewportWidth / worldWidth,
				viewportHeight / worldHeight
			),
			MIN_ZOOM,
			MAX_ZOOM
		);

		this.cameras.main.setZoom(zoom);
		this.updateCameraBounds();
		// Phaser zooms around the viewport center. Frame owned buildings in world
		// coordinates so the initial zoom does not crop them behind the HUD.
		const firstOwned = this.snapshot.buildings[0];
		const viewWidth = viewportWidth / zoom;
		const viewHeight = viewportHeight / zoom;
		const viewX = frameTarget({
			target: firstOwned
				? {
						start: firstOwned.x * TILE_SIZE,
						size: getBuildingFootprintWidth(firstOwned) * TILE_SIZE
					}
				: null,
			viewSize: viewWidth,
			worldSize: worldWidth,
			marginStart: this.frameMargin.left / zoom,
			marginEnd: this.frameMargin.right / zoom
		});
		const viewY = frameTarget({
			target: firstOwned
				? {
						start: firstOwned.y * TILE_SIZE,
						size: getBuildingFootprintHeight(firstOwned) * TILE_SIZE
					}
				: null,
			viewSize: viewHeight,
			worldSize: worldHeight,
			marginStart: this.frameMargin.top / zoom,
			marginEnd: this.frameMargin.bottom / zoom
		});
		this.cameras.main.setScroll(
			viewX + (viewWidth - viewportWidth) / 2,
			viewY + (viewHeight - viewportHeight) / 2
		);
		this.updateCanvasCameraAttributes();
	}

	private updateCanvasMapActivityAttributes(batch: MapActivityBatch): void {
		const canvas = this.game?.canvas;

		if (!canvas) {
			return;
		}

		canvas.dataset.mapActivitySequence = String(batch.seq);
		canvas.dataset.mapActivityTargetIds = batch.activities
			.map((activity) => activity.entityId)
			.join(',');
	}

	private clearCanvasMapActivityAttributes(): void {
		const canvas = this.game?.canvas;

		if (!canvas) {
			return;
		}

		delete canvas.dataset.mapActivitySequence;
		delete canvas.dataset.mapActivityTargetIds;
	}

	private updateCanvasIndustryAttributes(): void {
		const canvas = this.game?.canvas;

		if (!canvas) {
			return;
		}

		canvas.dataset.industryBuildingCount = String(this.snapshot?.buildings.length ?? 0);
		canvas.dataset.industryResourceCount = String(
			this.snapshot?.tiles.filter((tile) => tile.resource !== null).length ?? 0
		);
		canvas.dataset.industryTerrainAssetMode =
			this.snapshot && this.terrainSprites.length === this.snapshot.tiles.length
				? 'image'
				: 'missing';
		canvas.dataset.industryTerrainSpriteCount = String(this.terrainSprites.length);
		canvas.dataset.industryResourceSpriteCount = String(this.resourceSprites.length);
		canvas.dataset.industryBuildingSpriteCount = String(this.buildingSprites.length);
	}

	private updateCanvasPlacementPreviewAttributes(
		validCount: number,
		invalidCount: number,
		emphasizeResource = false
	): void {
		const canvas = this.game?.canvas;

		if (!canvas) {
			return;
		}

		canvas.dataset.placementPreviewMode = validCount + invalidCount > 0 ? 'active' : 'inactive';
		canvas.dataset.placementPreviewEmphasis = emphasizeResource ? 'resource' : 'none';
		canvas.dataset.placementValidTileCount = String(validCount);
		canvas.dataset.placementInvalidTileCount = String(invalidCount);
	}

	private updateCanvasRailAttributes(): void {
		const canvas = this.game?.canvas;

		if (!canvas) {
			return;
		}

		canvas.dataset.railCellCount = String(this.snapshot?.rails.length ?? 0);
		canvas.dataset.railSpriteCount = String(this.railSprites.length);
	}

	private updateCanvasCameraAttributes(): void {
		const canvas = this.game?.canvas;

		if (!canvas) {
			return;
		}

		const zoom = this.cameras.main.zoom || 1;
		const worldWidth = Math.max(TILE_SIZE, (this.snapshot?.width ?? 1) * TILE_SIZE);
		const worldHeight = Math.max(TILE_SIZE, (this.snapshot?.height ?? 1) * TILE_SIZE);
		const worldView = this.cameras.main.worldView;
		const viewWidth = Math.max(1, worldView.width || this.scale.width / zoom);
		const viewHeight = Math.max(1, worldView.height || this.scale.height / zoom);
		// Negative when the view is scrolled past the map's left or top edge.
		const viewX = worldView.x || 0;
		const viewY = worldView.y || 0;

		// Throttle: skip DOM writes when nothing changed since last frame.
		const cameraKey = `${zoom.toFixed(4)}|${this.cameras.main.scrollX.toFixed(4)}|${this.cameras.main.scrollY.toFixed(4)}|${worldWidth.toFixed(4)}|${worldHeight.toFixed(4)}|${viewX.toFixed(4)}|${viewY.toFixed(4)}|${viewWidth.toFixed(4)}|${viewHeight.toFixed(4)}`;

		if (cameraKey === this.lastCameraKey) {
			return;
		}

		this.lastCameraKey = cameraKey;

		canvas.dataset.mapZoom = zoom.toFixed(4);
		canvas.dataset.mapTileSize = (TILE_SIZE * zoom).toFixed(4);
		canvas.dataset.mapScrollX = this.cameras.main.scrollX.toFixed(4);
		canvas.dataset.mapScrollY = this.cameras.main.scrollY.toFixed(4);
		canvas.dataset.mapWorldWidth = worldWidth.toFixed(4);
		canvas.dataset.mapWorldHeight = worldHeight.toFixed(4);
		canvas.dataset.mapViewX = viewX.toFixed(4);
		canvas.dataset.mapViewY = viewY.toFixed(4);
		canvas.dataset.mapViewWidth = viewWidth.toFixed(4);
		canvas.dataset.mapViewHeight = viewHeight.toFixed(4);
	}

	private destroyTileZones(): void {
		for (const zone of this.tileZones) {
			zone.destroy();
		}

		this.tileZones = [];
		this.tileGrid.clear();
		this.tileById.clear();
		this.selectedTile = null;
	}

	private destroyTerrainSprites(): void {
		for (const sprite of this.terrainSprites) {
			sprite.destroy();
		}

		this.terrainSprites = [];
	}

	private destroyResourceSprites(): void {
		for (const sprite of this.resourceSprites) {
			sprite.destroy();
		}

		this.resourceSprites = [];
	}

	private destroyBuildingSprites(): void {
		for (const { sprite } of this.buildingSpriteEntries) {
			sprite.destroy();
		}

		this.buildingSprites = [];
		this.buildingSpriteEntries = [];
		this.buildingSpriteById.clear();
	}

	private destroyRailSprites(): void {
		for (const sprite of this.railSprites) {
			sprite.destroy();
		}

		this.railSprites = [];
	}

	private destroySceneObjects(): void {
		this.clearActivityPulses();
		this.clearCanvasMapActivityAttributes();
		this.destroyTileZones();
		this.destroyTerrainSprites();
		this.destroyResourceSprites();
		this.destroyBuildingSprites();
		this.destroyRailSprites();
		this.terrainKey = null;
		this.lastCameraKey = null;
		this.input.off('pointermove', this.handlePointerMove, this);
		this.input.off('pointerup', this.handlePointerUp, this);
		this.input.off('wheel', this.handleWheel, this);
		this.input.keyboard?.off('keydown-ESC', this.handleBuildCancelKey, this);
		this.scale.off(Phaser.Scale.Events.RESIZE, this.handleResize, this);
		this.mapGraphics?.destroy();
		this.occupancyGraphics?.destroy();
		this.placementPreviewGraphics?.destroy();
		this.markerGraphics?.destroy();
		this.outlineGraphics?.destroy();
		this.mapGraphics = undefined;
		this.occupancyGraphics = undefined;
		this.placementPreviewGraphics = undefined;
		this.markerGraphics = undefined;
		this.outlineGraphics = undefined;
	}
}

function getBuildingFootprintWidth(building: IndustryMapBuildingRender): number {
	return Math.max(1, building.width ?? INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH);
}

function getBuildingFootprintHeight(building: IndustryMapBuildingRender): number {
	return Math.max(1, building.height ?? INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT);
}

function getBuildingFootprintCenter(building: IndustryMapBuildingRender): { x: number; y: number } {
	return {
		x: building.x * TILE_SIZE + (getBuildingFootprintWidth(building) * TILE_SIZE) / 2,
		y: building.y * TILE_SIZE + (getBuildingFootprintHeight(building) * TILE_SIZE) / 2
	};
}

function getFootprintPixelRect(
	footprint: TileFootprint,
	inset: number
): { x: number; y: number; width: number; height: number } {
	return {
		x: footprint.x * TILE_SIZE + inset,
		y: footprint.y * TILE_SIZE + inset,
		width: Math.max(1, footprint.width * TILE_SIZE - inset * 2),
		height: Math.max(1, footprint.height * TILE_SIZE - inset * 2)
	};
}
