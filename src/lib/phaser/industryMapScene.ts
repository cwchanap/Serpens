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
	IndustryMapSnapshot,
	IndustryMapTileRender
} from '../game/industryMapRender';
import type { MapActivityBatch } from '../game/mapActivityFeedback';
import type { MaterialId } from '../game/types';
import {
	INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT,
	INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH
} from '../game/industryFootprint';
import type { FrameMargin } from './mapCameraFrame';
import { tileToMap } from './mapProjection';
import type { MapFootprint } from './mapProjection';
import { MapView, MAP_VIEW_DEPTH, strokeFootprint } from './mapView';
import type { MapPicture, MapViewOptions } from './mapView';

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
const RAIL_PREVIEW_ALPHA = 0.7;
const LOCKED_TINT = 0x8a909c;
const TRACK_COLOR = 0x7fd0f5;
const TRACK_EDGE_COLOR = 0xbfe8fb;

const RAIL_DEPTH = MAP_VIEW_DEPTH.ground + 1;
const PREVIEW_DEPTH = RAIL_DEPTH + 1;
// A path behind a building would be invisible below the pictures.
const RAIL_PREVIEW_DEPTH = MAP_VIEW_DEPTH.pictures + 1;
const TRACK_DEPTH = MAP_VIEW_DEPTH.outlines - 2;
const FOOTPRINT_DEPTH = MAP_VIEW_DEPTH.outlines - 1;
const MARKER_DEPTH = MAP_VIEW_DEPTH.outlines + 1;

const PLACEMENT_PREVIEW_VALID_COLOR = 0x6b7e3a;
const PLACEMENT_PREVIEW_INVALID_COLOR = 0x8e2a1f;
const PLACEMENT_PREVIEW_ALPHA = 0.45;
// Resource-anchored buildings (Water Pump, farms, …) have only a handful of
// valid anchors, so they get a brighter fill/outline over a fainter invalid
// wash instead of the standard olive-on-red preview.
const PLACEMENT_PREVIEW_RESOURCE_COLOR = 0xf2c14e;
const PLACEMENT_PREVIEW_RESOURCE_ALPHA = 0.55;
const PLACEMENT_PREVIEW_RESOURCE_INVALID_ALPHA = 0.2;
const OCCUPIED_COLOR = 0x0f766e;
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

/** Everything create() makes. Missing until Phaser has started the scene. */
interface SceneObjects {
	view: MapView;
	ground: Phaser.GameObjects.Container;
	rails: Phaser.GameObjects.Container;
	/** Fills of the placement preview, in tiles. */
	preview: Phaser.GameObjects.Graphics;
	/** The proposed rail path, in tiles. */
	railPreview: Phaser.GameObjects.Graphics;
	/** The tint of Show tracks, in tiles. */
	tracks: Phaser.GameObjects.Graphics;
	/** Outlines of footprints while placing. */
	footprints: Phaser.GameObjects.Graphics;
	markers: Phaser.GameObjects.Graphics;
}

/** Draws an IndustryMapSnapshot. The map view decides where things are and handles all input. */
export class IndustryMapScene extends Phaser.Scene {
	private snapshot: IndustryMapSnapshot | null = null;
	private eventHandler: IndustryMapEventHandler | null = null;
	private objects: SceneObjects | null = null;
	private terrainKey: string | null = null;
	private tileGrid = new Map<string, IndustryMapTileRender>();
	private tileById = new Map<string, IndustryMapTileRender>();
	/** The valid anchor that a click on a tile uses, by tile id. */
	private placementAnchors = new Map<string, IndustryMapTileRender>();
	private keyboardEnabled = true;
	private showTracks = false;
	private frameMargin: FrameMargin | null = null;
	private activityPulses = new Map<string, ActivityPulse>();
	private lastFrameTime: number | null = null;
	private reducedMotion = false;

	constructor(
		private readonly viewOptions: Pick<MapViewOptions, 'measurePicture' | 'isCanvasExposed'> = {}
	) {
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
		const view = new MapView(this, {
			...this.viewOptions,
			pictureKeys: [...INDUSTRY_RESOURCE_ART_LIST, ...INDUSTRIAL_BUILDING_ART_LIST].map(
				industryTextureKey
			),
			onTap: (x, y) => {
				const tile = this.getTile(x, y);
				if (tile) this.eventHandler?.({ type: 'tileSelected', tileId: tile.id });
			},
			onCancel: () => this.eventHandler?.({ type: 'buildCancelled' }),
			getHoverFootprint: (x, y) => this.getHoverFootprint(x, y),
			getFirstFocus: () => {
				const building = this.snapshot?.buildings[0];
				return building ? getBuildingFootprint(building) : null;
			}
		});
		view.setKeyboardEnabled(this.keyboardEnabled);
		if (this.frameMargin) view.setFrameMargin(this.frameMargin);
		this.objects = {
			view,
			ground: view.addTileLayer(MAP_VIEW_DEPTH.ground),
			rails: view.addTileLayer(RAIL_DEPTH),
			preview: view.addTileGraphics(PREVIEW_DEPTH),
			railPreview: view.addTileGraphics(RAIL_PREVIEW_DEPTH),
			tracks: view.addTileGraphics(TRACK_DEPTH),
			footprints: this.add.graphics().setDepth(FOOTPRINT_DEPTH),
			markers: this.add.graphics().setDepth(MARKER_DEPTH)
		};
		this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.destroySceneObjects, this);
		this.renderSnapshot();
		// Last step of create(): the wrapper treats this as "scene ready" for activity delivery.
		this.eventHandler?.({ type: 'sceneReady' });
	}

	update(time: number, delta = 0): void {
		this.lastFrameTime = time;
		this.objects?.view.update(delta);
		this.drawMarkers(time);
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
		this.objects?.view.setKeyboardEnabled(enabled);
	}

	/** Sets how much of each canvas edge the frame covers. Keeps the player's own pan and zoom. */
	setFrameMargin(margin: FrameMargin): void {
		this.frameMargin = margin;
		this.objects?.view.setFrameMargin(margin);
	}

	/** On: tracks are tinted, everything is see-through and a click means the ground tile. */
	setShowTracks(show: boolean): void {
		this.showTracks = show;
		this.renderSnapshot();
	}

	updateSnapshot(snapshot: IndustryMapSnapshot): void {
		this.snapshot = snapshot;
		this.renderSnapshot();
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

		this.publish({
			mapActivitySequence: String(batch.seq),
			mapActivityTargetIds: batch.activities.map((activity) => activity.entityId).join(',')
		});
	}

	/**
	 * Draws the latest snapshot. updateSnapshot can be called right after `new Phaser.Game()`,
	 * before the scene boots, so nothing happens until create() calls this again.
	 */
	private renderSnapshot(): void {
		if (!this.objects || !this.snapshot) {
			return;
		}

		// Terrain is fixed for a city's lifetime, so another key always means another
		// city: a city swap, a new world city or a loaded save. CAUTION: a field that can
		// change during a session must not go into this key, or the camera would jump back.
		const terrainKey = computeTerrainKey(this.snapshot);
		const isNewMap = terrainKey !== this.terrainKey;
		if (isNewMap) {
			this.terrainKey = terrainKey;
			this.clearActivityPulses();
			this.drawGround(this.snapshot);
		}

		const { view } = this.objects;
		view.setPictures(this.getPictures(this.snapshot));
		this.drawRails(this.snapshot);
		this.drawPreviews(this.snapshot);
		if (isNewMap) view.setMap(this.snapshot.width, this.snapshot.height);
		view.setSelection(this.getSelectedFootprint(this.snapshot));
		this.publishCounts(this.snapshot);
		this.drawMarkers(this.lastFrameTime);
	}

	private getTile(x: number, y: number): IndustryMapTileRender | undefined {
		return this.tileGrid.get(`${x},${y}`);
	}

	// ---- Ground, rail and standing pictures ------------------------------------

	private drawGround(snapshot: IndustryMapSnapshot): void {
		const { view, ground } = this.objects!;
		ground.removeAll(true);
		this.tileGrid.clear();
		this.tileById.clear();

		for (const tile of snapshot.tiles) {
			this.tileGrid.set(`${tile.x},${tile.y}`, tile);
			this.tileById.set(tile.id, tile);

			const textureKey = industryTextureKey(INDUSTRY_TERRAIN_ART[tile.terrain]);
			if (!this.textures.exists(textureKey)) continue;
			const image = view.addTilePicture(ground, textureKey, tile.x, tile.y);
			if (tile.locked) image.setTint(LOCKED_TINT);
		}
	}

	private drawRails(snapshot: IndustryMapSnapshot): void {
		const { view, rails, tracks } = this.objects!;
		rails.removeAll(true);
		tracks.clear();
		tracks.fillStyle(TRACK_COLOR, 0.38);
		tracks.lineStyle(0.03, TRACK_EDGE_COLOR, 1);

		for (const rail of snapshot.rails) {
			if (this.showTracks) {
				tracks.fillRect(rail.x + 0.05, rail.y + 0.05, 0.9, 0.9);
				tracks.strokeRect(rail.x + 0.05, rail.y + 0.05, 0.9, 0.9);
			}

			const { kind, rotationDeg } = railArtForConnections(rail.connections);
			const textureKey = industryTextureKey(RAIL_ART[kind]);
			if (!this.textures.exists(textureKey)) continue;
			const image = view.addTilePicture(rails, textureKey, rail.x, rail.y, rotationDeg);
			if (rail.utilization >= RAIL_UTILIZATION_HIGH_THRESHOLD) {
				image.setTint(RAIL_UTILIZATION_HIGH_TINT);
			} else if (rail.utilization >= RAIL_UTILIZATION_MEDIUM_THRESHOLD) {
				image.setTint(RAIL_UTILIZATION_MEDIUM_TINT);
			}
		}
	}

	private getPictures(snapshot: IndustryMapSnapshot): MapPicture[] {
		const placement = snapshot.placementPreview;
		const isRouting = snapshot.railPreview !== null;
		return [
			...getVisibleResources(snapshot).map(({ x, y, resource }) => ({
				textureKey: industryTextureKey(INDUSTRY_RESOURCE_ART[resource]),
				footprint: { x, y, width: 1, height: 1 },
				castsShadow: false,
				// While placing, a player clicks the picture of the resource that the building needs.
				// While routing rail, a waypoint is the ground tile, also behind a resource.
				seeThrough:
					this.showTracks ||
					isRouting ||
					(placement !== null && placement.requiredResource !== resource)
			})),
			...snapshot.buildings.map((building) => ({
				textureKey: getBuildingTextureKey(building),
				footprint: getBuildingFootprint(building),
				castsShadow: true,
				seeThrough: this.showTracks || placement !== null
			}))
		];
	}

	// ---- Build previews --------------------------------------------------------

	private drawPreviews(snapshot: IndustryMapSnapshot): void {
		const { view, preview, railPreview, footprints } = this.objects!;
		const placement = snapshot.placementPreview;
		preview.clear();
		railPreview.clear();
		footprints.clear();
		this.placementAnchors.clear();

		for (const cell of snapshot.railPreview?.cells ?? []) {
			railPreview.fillStyle(
				cell.isNew ? PLACEMENT_PREVIEW_VALID_COLOR : RAIL_PREVIEW_REUSED_COLOR,
				RAIL_PREVIEW_ALPHA
			);
			railPreview.fillRect(cell.x + 0.19, cell.y + 0.19, 0.62, 0.62);
		}

		this.publish({
			placementPreviewMode:
				placement && placement.validTileIds.length + placement.invalidTileIds.length > 0
					? 'active'
					: 'inactive',
			placementPreviewEmphasis: placement?.requiredResource ? 'resource' : 'none',
			placementValidTileCount: String(placement?.validTileIds.length ?? 0),
			placementInvalidTileCount: String(placement?.invalidTileIds.length ?? 0)
		});

		if (!placement) {
			view.revealOnce(null, []);
			return;
		}

		const validAnchors = this.getTiles(placement.validTileIds);
		this.resolvePlacementAnchors(validAnchors);
		this.drawPlacementTiles(placement, validAnchors);

		if (placement.requiredResource) {
			footprints.lineStyle(3, PLACEMENT_PREVIEW_RESOURCE_COLOR, 0.95);
			for (const anchor of validAnchors) {
				strokeFootprint(footprints, getPlacementFootprint(anchor), 0.06);
			}
			view.revealOnce(
				`${snapshot.cityId}|${placement.requiredResource}`,
				validAnchors.map(getPlacementFootprint)
			);
		} else {
			view.revealOnce(null, []);
		}

		footprints.lineStyle(3, OCCUPIED_COLOR, 0.95);
		for (const building of snapshot.buildings) {
			strokeFootprint(footprints, getBuildingFootprint(building), 0.09);
		}
	}

	/** One square per tile, so that see-through colours never stack. Valid wins, as in a click. */
	private drawPlacementTiles(
		placement: NonNullable<IndustryMapSnapshot['placementPreview']>,
		validAnchors: readonly IndustryMapTileRender[]
	): void {
		const { preview } = this.objects!;
		const invalid = new Set<IndustryMapTileRender>();
		for (const anchor of this.getTiles(placement.invalidTileIds)) {
			for (const tile of this.getPlacementTiles(anchor)) invalid.add(tile);
		}
		const valid = new Set(validAnchors.flatMap((anchor) => this.getPlacementTiles(anchor)));

		const fill = (tiles: Iterable<IndustryMapTileRender>, color: number, alpha: number) => {
			preview.fillStyle(color, alpha);
			for (const { x, y } of tiles) preview.fillRect(x + 0.03, y + 0.03, 0.94, 0.94);
		};
		const isResource = Boolean(placement.requiredResource);
		fill(
			[...invalid].filter((tile) => !valid.has(tile)),
			PLACEMENT_PREVIEW_INVALID_COLOR,
			isResource ? PLACEMENT_PREVIEW_RESOURCE_INVALID_ALPHA : PLACEMENT_PREVIEW_ALPHA
		);
		fill(
			valid,
			isResource ? PLACEMENT_PREVIEW_RESOURCE_COLOR : PLACEMENT_PREVIEW_VALID_COLOR,
			isResource ? PLACEMENT_PREVIEW_RESOURCE_ALPHA : PLACEMENT_PREVIEW_ALPHA
		);
	}

	/**
	 * Works out for every tile what resolveIndustryPlacementAnchorTileId answers for a click on
	 * it: a valid anchor keeps itself, another tile gets the first valid anchor that covers it.
	 */
	private resolvePlacementAnchors(validAnchors: readonly IndustryMapTileRender[]): void {
		for (const anchor of validAnchors) this.placementAnchors.set(anchor.id, anchor);
		for (const anchor of validAnchors) {
			for (const { id } of this.getPlacementTiles(anchor)) {
				if (!this.placementAnchors.has(id)) this.placementAnchors.set(id, anchor);
			}
		}
	}

	private getTiles(tileIds: readonly string[]): IndustryMapTileRender[] {
		return tileIds.flatMap((tileId) => this.tileById.get(tileId) ?? []);
	}

	private getPlacementTiles(anchor: IndustryMapTileRender): IndustryMapTileRender[] {
		const tiles: IndustryMapTileRender[] = [];
		for (let dy = 0; dy < INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT; dy += 1) {
			for (let dx = 0; dx < INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH; dx += 1) {
				const tile = this.getTile(anchor.x + dx, anchor.y + dy);
				if (tile) tiles.push(tile);
			}
		}
		return tiles;
	}

	// ---- Hover and selection ---------------------------------------------------

	private getHoverFootprint(x: number, y: number): MapFootprint {
		return this.snapshot?.placementPreview
			? this.getClickFootprint(x, y)
			: (this.getBuildingFootprintAt(x, y) ?? this.getClickFootprint(x, y));
	}

	private getSelectedFootprint(snapshot: IndustryMapSnapshot): MapFootprint | null {
		const tile = snapshot.selectedTileId ? this.tileById.get(snapshot.selectedTileId) : undefined;
		if (!tile) return null;
		return this.getBuildingFootprintAt(tile.x, tile.y) ?? this.getClickFootprint(tile.x, tile.y);
	}

	/** What a click on free ground would use: the building site while placing, or the tile. */
	private getClickFootprint(x: number, y: number): MapFootprint {
		const tile = this.getTile(x, y);
		return tile && this.snapshot?.placementPreview
			? getPlacementFootprint(this.placementAnchors.get(tile.id) ?? tile)
			: { x, y, width: 1, height: 1 };
	}

	private getBuildingFootprintAt(x: number, y: number): MapFootprint | undefined {
		return this.snapshot?.buildings
			.map(getBuildingFootprint)
			.find(
				(footprint) =>
					x >= footprint.x &&
					x < footprint.x + footprint.width &&
					y >= footprint.y &&
					y < footprint.y + footprint.height
			);
	}

	// ---- Status markers and activity -------------------------------------------

	// null before the first frame, as in the city scene: no clock, so no pulse work yet.
	private drawMarkers(time: number | null): void {
		if (!this.objects || !this.snapshot) {
			return;
		}

		const { markers, view } = this.objects;
		markers.clear();

		if (time !== null) {
			this.drawActivityPulses(markers, this.snapshot.buildings, time);
		}

		const positions = this.snapshot.buildings.map((building) => {
			const top = view.getPictureTop(
				getBuildingTextureKey(building),
				getBuildingFootprint(building)
			);
			const y = top.y - 15 / view.zoom;
			this.drawStatusMarker(markers, building.status, top.x, y, 12 / view.zoom);
			return { id: building.id, x: Math.round(top.x), y: Math.round(y) };
		});
		this.publish({ industryStatusMarkers: JSON.stringify(positions) });
	}

	private drawStatusMarker(
		graphics: Phaser.GameObjects.Graphics,
		status: IndustryMapBuildingRender['status'],
		x: number,
		y: number,
		radius: number
	): void {
		graphics.fillStyle(STATUS_COLORS[status], 0.98);
		graphics.fillCircle(x, y, radius);
		graphics.lineStyle(radius / 12, 0x4a3b27, 0.9);
		graphics.strokeCircle(x, y, radius);

		if (status === 'blocked') {
			const armReach = radius * 0.4;
			graphics.lineStyle(radius * 0.2, STATUS_GLYPH_COLOR, 1);
			graphics.lineBetween(x - armReach, y - armReach, x + armReach, y + armReach);
			graphics.lineBetween(x + armReach, y - armReach, x - armReach, y + armReach);
		} else if (status === 'stalled') {
			const barWidth = radius * 0.24;
			const barHalfGap = radius * 0.12;
			const barHeight = radius * 0.9;
			graphics.fillStyle(STATUS_GLYPH_COLOR, 1);
			graphics.fillRect(x - barHalfGap - barWidth, y - barHeight / 2, barWidth, barHeight);
			graphics.fillRect(x + barHalfGap, y - barHeight / 2, barWidth, barHeight);
		}
	}

	/**
	 * Draws one ring per pulse whose building is in the current snapshot, with the produced
	 * material's icon on the footprint's right corner. Life runs from acceptance, so a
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

			// The ring starts just outside the footprint and spreads while it fades.
			// Reduced motion holds the first-frame ring and icon still for the whole lifetime.
			const progress = this.reducedMotion ? 0 : elapsed / ACTIVITY_PULSE_DURATION_MS;
			const footprint = getBuildingFootprint(building);
			graphics.lineStyle(3, ACTIVITY_RING_COLOR, 0.9 * (1 - progress));
			strokeFootprint(graphics, footprint, -(0.1 + 0.16 * progress));

			if (pulse.materialId) {
				const textureKey = industryTextureKey(getIndustryMaterialArt(pulse.materialId));

				if (!pulse.image && this.textures.exists(textureKey)) {
					const corner = tileToMap(footprint.x + footprint.width, footprint.y);
					pulse.image = this.add
						.image(corner.x, corner.y, textureKey)
						.setDisplaySize(ACTIVITY_MATERIAL_SIZE, ACTIVITY_MATERIAL_SIZE)
						.setDepth(MARKER_DEPTH);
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

	// ---- Canvas attributes, read by the E2E tests --------------------------------

	private publishCounts(snapshot: IndustryMapSnapshot): void {
		const { view, ground, rails } = this.objects!;
		this.publish({
			industryBuildingCount: String(snapshot.buildings.length),
			industryResourceCount: String(snapshot.tiles.filter((tile) => tile.resource !== null).length),
			industryTerrainAssetMode: ground.length === snapshot.tiles.length ? 'image' : 'missing',
			industryTerrainSpriteCount: String(ground.length),
			industryResourceSpriteCount: String(
				getVisibleResources(snapshot).filter(({ resource }) =>
					view.hasPicture(industryTextureKey(INDUSTRY_RESOURCE_ART[resource]))
				).length
			),
			industryBuildingSpriteCount: String(
				snapshot.buildings.filter((building) => view.hasPicture(getBuildingTextureKey(building)))
					.length
			),
			railCellCount: String(snapshot.rails.length),
			railSpriteCount: String(rails.length)
		});
	}

	private publish(attributes: Record<string, string>): void {
		const canvas = this.game?.canvas;
		if (!canvas) return;
		for (const [name, value] of Object.entries(attributes)) {
			if (canvas.dataset[name] !== value) canvas.dataset[name] = value;
		}
	}

	private destroySceneObjects(): void {
		this.clearActivityPulses();
		const canvas = this.game?.canvas;
		if (canvas) {
			delete canvas.dataset.mapActivitySequence;
			delete canvas.dataset.mapActivityTargetIds;
		}
		this.objects?.view.destroy();
		this.objects?.footprints.destroy();
		this.objects?.markers.destroy();
		this.objects = null;
		this.terrainKey = null;
	}
}

function computeTerrainKey(snapshot: IndustryMapSnapshot): string {
	let key = `${snapshot.cityId}|${snapshot.width}x${snapshot.height}`;
	for (const tile of snapshot.tiles) {
		key += `|${tile.terrain},${tile.locked},${tile.resource ?? ''}`;
	}
	return key;
}

/** Resources that no building stands on. */
function getVisibleResources(snapshot: IndustryMapSnapshot) {
	return snapshot.tiles.flatMap(({ x, y, resource, occupied }) =>
		resource && !occupied ? [{ x, y, resource }] : []
	);
}

function getBuildingTextureKey(building: IndustryMapBuildingRender): string {
	return industryTextureKey(INDUSTRIAL_BUILDING_ART[building.typeId]);
}

function getBuildingFootprint({ x, y, width, height }: IndustryMapBuildingRender): MapFootprint {
	return { x, y, width, height };
}

function getPlacementFootprint({ x, y }: IndustryMapTileRender): MapFootprint {
	return {
		x,
		y,
		width: INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH,
		height: INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT
	};
}
