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
	MAP_BUBBLE_ART_LIST,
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
import {
	INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT,
	INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH
} from '../game/industryFootprint';
import { MAP_BUBBLE_BORDER_COLORS } from './mapBubbles';
import type { FrameMargin } from './mapCameraFrame';
import type { MapFootprint } from './mapProjection';
import {
	MapActivityRings,
	MapPlacement,
	PLACEMENT_PREVIEW_VALID_COLOR,
	findFootprintAt
} from './mapOverlay';
import { MapView, MAP_VIEW_DEPTH } from './mapView';
import type { MapBubble, MapPicture, MapViewOptions } from './mapView';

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

const STATUS_COLORS: Record<IndustryMapBuildingRender['status'], number> = {
	idle: 0xb8a271,
	produced: 0x4b5a2b,
	'imported-inputs': 0xb8862f,
	stalled: 0xa855f7,
	blocked: 0x8e2a1f
};
const STATUS_GLYPH_COLOR = 0xfff4dc;

/** Bubble art already loaded for buildings or materials is left out once. */
const INDUSTRY_PRELOAD_PATHS = [
	...new Set([
		...INDUSTRY_TERRAIN_ART_LIST,
		...INDUSTRY_RESOURCE_ART_LIST,
		...INDUSTRY_MATERIAL_ART_LIST,
		...INDUSTRIAL_BUILDING_ART_LIST,
		...RAIL_ART_LIST,
		...MAP_BUBBLE_ART_LIST
	])
];

function industryTextureKey(path: string): string {
	return `industry:${path}`;
}

function preloadIndustryAsset(scene: Phaser.Scene, path: string): void {
	const key = industryTextureKey(path);

	if (!scene.textures.exists(key)) {
		scene.load.image(key, asset(path));
	}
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
	private readonly placement: MapPlacement<IndustryMapTileRender>;
	private readonly activity: MapActivityRings;
	private tileGrid = new Map<string, IndustryMapTileRender>();
	private tileById = new Map<string, IndustryMapTileRender>();
	private keyboardEnabled = true;
	private showTracks = false;
	private railActive = false;
	private frameMargin: FrameMargin | null = null;
	private lastFrameTime: number | null = null;

	constructor(
		private readonly viewOptions: Pick<MapViewOptions, 'measurePicture' | 'isCanvasExposed'> = {}
	) {
		super({ key: 'IndustryMapScene' });
		this.placement = new MapPlacement({
			size: {
				width: INDUSTRIAL_BUILDING_FOOTPRINT_WIDTH,
				height: INDUSTRIAL_BUILDING_FOOTPRINT_HEIGHT
			},
			tileById: (id) => this.tileById.get(id),
			tileAt: (x, y) => this.getTile(x, y)
		});
		this.activity = new MapActivityRings({ scene: this, pictureDepth: MARKER_DEPTH });
	}

	preload(): void {
		for (const path of INDUSTRY_PRELOAD_PATHS) preloadIndustryAsset(this, path);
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

	/** On: rail build mode is active, from Build rail until done or cancelled. */
	setRailActive(active: boolean): void {
		if (this.railActive === active) return;
		this.railActive = active;
		this.renderSnapshot();
	}

	updateSnapshot(snapshot: IndustryMapSnapshot): void {
		this.snapshot = snapshot;
		this.renderSnapshot();
	}

	setReducedMotion(reduced: boolean): void {
		this.activity.setReducedMotion(reduced);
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
			this.activity.start(activity.entityId, {
				startTime: this.lastFrameTime ?? undefined,
				pictureKey:
					activity.kind === 'production'
						? industryTextureKey(getIndustryMaterialArt(activity.materialId))
						: undefined
			});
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
			this.activity.clear();
			this.drawGround(this.snapshot);
		}

		const { view } = this.objects;
		view.setPictures(this.getPictures(this.snapshot));
		this.drawRails(this.snapshot);
		this.drawPreviews(this.snapshot);
		if (isNewMap) view.setMap(this.snapshot.width, this.snapshot.height);
		view.setSelection(this.getSelectedFootprint(this.snapshot));
		view.setBubbles(this.getBubbles(this.snapshot));
		this.publishCounts(this.snapshot);
		this.drawMarkers(this.lastFrameTime);
	}

	/** Bubbles show in the normal view only, never while placing, routing rail or Show tracks is on. */
	private areBubblesShown(snapshot: IndustryMapSnapshot): boolean {
		return !this.showTracks && !this.railActive && snapshot.placementPreview === null;
	}

	private getBubbles(snapshot: IndustryMapSnapshot): MapBubble[] {
		if (!this.objects || !this.areBubblesShown(snapshot)) return [];
		const { view } = this.objects;
		return snapshot.buildings.flatMap((building) => {
			const need = building.need;
			if (!need) return [];
			const footprint = getBuildingFootprint(building);
			return [
				{
					id: building.id,
					picture: need.picture,
					textureKey: industryTextureKey(need.picture),
					footprint,
					roofTop: view.getPictureTop(getBuildingTextureKey(building), footprint),
					borderColor: MAP_BUBBLE_BORDER_COLORS[need.tone]
				}
			];
		});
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
		railPreview.clear();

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

		const validAnchors = this.placement.draw(
			placement ? { ...placement, emphasized: Boolean(placement.requiredResource) } : null,
			{ tiles: preview, outlines: footprints },
			snapshot.buildings.map(getBuildingFootprint)
		);

		if (!placement) {
			view.revealOnce(null, []);
			return;
		}

		if (placement.requiredResource) {
			view.revealOnce(
				`${snapshot.cityId}|${placement.requiredResource}`,
				validAnchors.map((anchor) => this.placement.getSiteFootprint(anchor))
			);
		} else {
			view.revealOnce(null, []);
		}
	}

	// ---- Hover and selection ---------------------------------------------------

	private getHoverFootprint(x: number, y: number): MapFootprint {
		return this.snapshot?.placementPreview
			? this.placement.getClickFootprint(x, y)
			: (this.getBuildingFootprintAt(x, y) ?? this.placement.getClickFootprint(x, y));
	}

	private getSelectedFootprint(snapshot: IndustryMapSnapshot): MapFootprint | null {
		const tile = snapshot.selectedTileId ? this.tileById.get(snapshot.selectedTileId) : undefined;
		if (!tile) return null;
		return (
			this.getBuildingFootprintAt(tile.x, tile.y) ??
			this.placement.getClickFootprint(tile.x, tile.y)
		);
	}

	private getBuildingFootprintAt(x: number, y: number): MapFootprint | undefined {
		return this.snapshot
			? findFootprintAt(this.snapshot.buildings.map(getBuildingFootprint), x, y)
			: undefined;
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
			this.activity.draw(
				markers,
				this.snapshot.buildings.map((building) => ({
					id: building.id,
					footprint: getBuildingFootprint(building)
				})),
				time
			);
		}

		const showBubbles = this.areBubblesShown(this.snapshot);
		const positions = this.snapshot.buildings.flatMap((building) => {
			if (showBubbles && building.need) return [];
			const top = view.getPictureTop(
				getBuildingTextureKey(building),
				getBuildingFootprint(building)
			);
			const y = top.y - 15 / view.zoom;
			this.drawStatusMarker(markers, building.status, top.x, y, 12 / view.zoom);
			return [{ id: building.id, x: Math.round(top.x), y: Math.round(y) }];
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
		this.activity.clear();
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
