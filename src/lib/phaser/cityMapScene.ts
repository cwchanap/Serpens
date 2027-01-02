import { asset } from '$app/paths';
import Phaser from 'phaser';
import {
	CITY_SCENERY_ART,
	CITY_SCENERY_ART_LIST,
	DISTRICT_GROUND_ART,
	DISTRICT_GROUND_ART_LIST,
	MAP_BUBBLE_ART_LIST,
	RIVER_TERRAIN_CONNECTOR_ART,
	ROAD_TERRAIN_CONNECTOR_ART,
	STORE_ART_LIST,
	TERRAIN_ART,
	TERRAIN_CONNECTOR_VARIANTS,
	getStoreArt
} from '../assets/gameArt';
import type { TerrainArt, TerrainConnectorVariant } from '../assets/gameArt';
import { RIVAL_MARKER_RADIUS, clearCityScenery, layoutCityScenery } from '../game/cityScenery';
import type { CitySceneryPiece } from '../game/cityScenery';
import type { MapActivityBatch } from '../game/mapActivityFeedback';
import type {
	CityMapFeatureVariant,
	CityMapSnapshot,
	CityMapStoreRender,
	CityMapTileRender
} from '../game/mapRender';
import {
	RETAIL_STORE_FOOTPRINT_HEIGHT,
	RETAIL_STORE_FOOTPRINT_WIDTH
} from '../game/storeFootprint';
import { MAP_BUBBLE_BORDER_COLORS } from './mapBubbles';
import type { FrameMargin } from './mapCameraFrame';
import {
	MapActivityRings,
	MapPlacement,
	drawOccupiedOutlines,
	findFootprintAt
} from './mapOverlay';
import type { MapFootprint } from './mapProjection';
import { MAP_VIEW_DEPTH, MapView } from './mapView';
import type { MapBubble, MapPicture, MapSceneryPicture, MapViewOptions } from './mapView';

export type CityMapEvent = { type: 'tileSelected'; tileId: string } | { type: 'sceneReady' };
export type CityMapEventHandler = (event: CityMapEvent) => void;

const LOCKED_TINT = 0x8a909c;
const COMPETITOR_MARKER_COLOR = 0xd97706;
/** Classic prime multiplier (cf. Java's String.hashCode) used to derive a stable, well-distributed variant index per tile coordinate. */
const TERRAIN_VARIANT_HASH_PRIME = 31;

const FEATURE_DEPTH = MAP_VIEW_DEPTH.ground + 1;
const PREVIEW_DEPTH = FEATURE_DEPTH + 1;
// Rival discs lie over ground, roads and preview colours, below every shadow and picture.
const RIVAL_MARKER_DEPTH = PREVIEW_DEPTH + 1;
const FOOTPRINT_DEPTH = MAP_VIEW_DEPTH.outlines - 1;
const MARKER_DEPTH = MAP_VIEW_DEPTH.outlines + 1;

const FEATURE_ART_PATHS = [
	TERRAIN_ART.road.path,
	TERRAIN_ART.river.path,
	...Object.values(ROAD_TERRAIN_CONNECTOR_ART).map((art) => art.path),
	...Object.values(RIVER_TERRAIN_CONNECTOR_ART).map((art) => art.path)
];

const CITY_ART_PATHS = [
	...new Set([
		...DISTRICT_GROUND_ART_LIST,
		...CITY_SCENERY_ART_LIST,
		...FEATURE_ART_PATHS,
		...MAP_BUBBLE_ART_LIST
	])
];

/** Everything create() makes. Missing until Phaser has started the scene. */
interface SceneObjects {
	view: MapView;
	ground: Phaser.GameObjects.Container;
	features: Phaser.GameObjects.Container;
	preview: Phaser.GameObjects.Graphics;
	rivalMarkers: Phaser.GameObjects.Graphics;
	footprints: Phaser.GameObjects.Graphics;
	markers: Phaser.GameObjects.Graphics;
}

function cityTextureKey(path: string): string {
	return `city:${path}`;
}

function preloadCityAsset(scene: Phaser.Scene, path: string): void {
	const key = cityTextureKey(path);
	if (!scene.textures.exists(key)) scene.load.image(key, asset(path));
}

/** Draws a CityMapSnapshot. The map view decides where things are and handles all input. */
export class CityMapScene extends Phaser.Scene {
	private snapshot: CityMapSnapshot | null = null;
	private eventHandler: CityMapEventHandler | null = null;
	private objects: SceneObjects | null = null;
	private terrainKey: string | null = null;
	private sceneryKey: string | null = null;
	private baseScenery: CitySceneryPiece[] = [];
	private sceneryCount = 0;
	private readonly placement: MapPlacement<CityMapTileRender>;
	private readonly activity: MapActivityRings;
	private tileGrid = new Map<string, CityMapTileRender>();
	private tileById = new Map<string, CityMapTileRender>();
	private keyboardEnabled = true;
	private inspectLand = false;
	private frameMargin: FrameMargin | null = null;
	private lastFrameTime: number | null = null;

	constructor(
		private readonly viewOptions: Pick<MapViewOptions, 'measurePicture' | 'isCanvasExposed'> = {}
	) {
		super({ key: 'CityMapScene' });
		this.placement = new MapPlacement({
			size: {
				width: RETAIL_STORE_FOOTPRINT_WIDTH,
				height: RETAIL_STORE_FOOTPRINT_HEIGHT
			},
			tileById: (id) => this.tileById.get(id),
			tileAt: (x, y) => this.getTile(x, y)
		});
		this.activity = new MapActivityRings({ scene: this, pictureDepth: MARKER_DEPTH });
	}

	preload(): void {
		for (const art of STORE_ART_LIST) {
			if (!this.textures.exists(art.textureKey)) this.load.image(art.textureKey, asset(art.path));
		}
		for (const path of CITY_ART_PATHS) preloadCityAsset(this, path);
	}

	create(): void {
		const view = new MapView(this, {
			...this.viewOptions,
			pictureKeys: STORE_ART_LIST.map((art) => art.textureKey),
			onTap: (x, y) => {
				const tile = this.getTile(x, y);
				if (tile) this.eventHandler?.({ type: 'tileSelected', tileId: tile.id });
			},
			getHoverFootprint: (x, y) => this.getHoverFootprint(x, y),
			getFirstFocus: () => {
				const store = this.snapshot?.stores[0];
				return store ? getStoreFootprint(store) : null;
			}
		});
		view.setKeyboardEnabled(this.keyboardEnabled);
		if (this.frameMargin) view.setFrameMargin(this.frameMargin);
		this.objects = {
			view,
			ground: view.addTileLayer(MAP_VIEW_DEPTH.ground),
			features: view.addTileLayer(FEATURE_DEPTH),
			preview: view.addTileGraphics(PREVIEW_DEPTH),
			rivalMarkers: view.addTileGraphics(RIVAL_MARKER_DEPTH),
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
		this.drawActivity(time);
	}

	setEventHandler(handler: CityMapEventHandler | null): void {
		this.eventHandler = handler;
	}

	setKeyboardEnabled(enabled: boolean): void {
		this.keyboardEnabled = enabled;
		this.objects?.view.setKeyboardEnabled(enabled);
	}

	/** Sets how much of each canvas edge the frame covers. Keeps the player's own pan and zoom. */
	setFrameMargin(margin: FrameMargin): void {
		this.frameMargin = margin;
		this.objects?.view.setFrameMargin(margin);
	}

	/** On: the city fades, stores are see-through and a click means the ground tile. */
	setInspectLand(show: boolean): void {
		if (this.inspectLand === show) return;
		this.inspectLand = show;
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
	 * Starts a one-shot ring for each entity in the batch. A repeat for an entity that
	 * is still pulsing keeps its original start. The start is stamped from the last
	 * frame clock — falling back to the first draw when no frame has run — so a pulse
	 * accepted before a pause expires on wall time instead of replaying on resume.
	 */
	showMapActivity(batch: MapActivityBatch): void {
		for (const activity of batch.activities) {
			this.activity.start(activity.entityId, { startTime: this.lastFrameTime ?? undefined });
		}

		this.publish({
			mapActivitySequence: String(batch.seq),
			mapActivityTargetIds: batch.activities.map((activity) => activity.entityId).join(',')
		});
	}

	updateSnapshot(snapshot: CityMapSnapshot): void {
		this.snapshot = snapshot;
		this.renderSnapshot();
	}

	private renderSnapshot(): void {
		if (!this.objects || !this.snapshot) {
			this.objects?.view.setBubbles([]);
			this.objects?.preview.clear();
			this.objects?.rivalMarkers.clear();
			this.objects?.footprints.clear();
			this.objects?.markers.clear();
			this.publish({
				storeMarkerMode: 'missing',
				storeSpriteCount: '0',
				terrainAssetMode: 'missing',
				terrainBaseSpriteCount: '0',
				terrainFeatureSpriteCount: '0',
				competitorMarkerCount: '0',
				placementPreviewMode: 'inactive',
				placementValidTileCount: '0',
				placementInvalidTileCount: '0',
				citySceneryCount: '0',
				citySceneryFaded: this.inspectLand ? 'true' : 'false',
				mapBubbleCount: '0',
				mapBubbles: '[]'
			});
			return;
		}

		const snapshot = this.snapshot;
		const terrainKey = computeTerrainKey(snapshot);
		const isNewMap = terrainKey !== this.terrainKey;
		const { view } = this.objects;

		if (isNewMap) {
			this.terrainKey = terrainKey;
			// A new map identity means another city or map, so in-flight rings are dropped.
			this.activity.clear();
			this.drawGround(snapshot);
			this.baseScenery = layoutCityScenery(snapshot);
			this.sceneryKey = null;
		}

		const faded = this.isFaded(snapshot);
		const sceneryKey = computeSceneryKey(snapshot);
		if (isNewMap || sceneryKey !== this.sceneryKey) {
			this.sceneryKey = sceneryKey;
			this.drawScenery(snapshot);
		}

		view.setSceneryFaded(faded);
		view.setPictures(this.getPictures(snapshot, faded));
		this.drawRivalMarkers(snapshot);
		this.drawPreviews(snapshot);
		if (isNewMap) view.setMap(snapshot.width, snapshot.height);
		view.setSelection(this.getSelectedFootprint(snapshot));
		view.setBubbles(this.getBubbles(snapshot));
		this.publishCounts(snapshot);
		this.drawActivity(this.lastFrameTime);
	}

	/** Bubbles show in the normal view only; placing a store and Inspect land aim clicks at the ground. */
	private areBubblesShown(snapshot: CityMapSnapshot): boolean {
		return !this.inspectLand && snapshot.placementPreview === null;
	}

	private getBubbles(snapshot: CityMapSnapshot): MapBubble[] {
		if (!this.objects || !this.areBubblesShown(snapshot)) return [];
		const { view } = this.objects;
		return snapshot.stores.flatMap((store) => {
			const need = store.need;
			if (!need) return [];
			const footprint = getStoreFootprint(store);
			return [
				{
					id: store.id,
					picture: need.picture,
					textureKey: cityTextureKey(need.picture),
					footprint,
					roofTop: view.getPictureTop(getStoreArt(store.archetypeId).textureKey, footprint),
					borderColor: MAP_BUBBLE_BORDER_COLORS[need.tone]
				}
			];
		});
	}

	private getTile(x: number, y: number): CityMapTileRender | undefined {
		return this.tileGrid.get(`${x},${y}`);
	}

	private isFaded(snapshot: CityMapSnapshot): boolean {
		return this.inspectLand || snapshot.placementPreview !== null;
	}

	// ---- Ground and scenery ----------------------------------------------------

	private drawGround(snapshot: CityMapSnapshot): void {
		const { view, ground, features } = this.objects!;
		ground.removeAll(true);
		features.removeAll(true);
		this.tileGrid.clear();
		this.tileById.clear();

		const groundGroups = new Map<string, CityMapTileRender[]>();
		for (const tile of snapshot.tiles) {
			this.tileGrid.set(`${tile.x},${tile.y}`, tile);
			this.tileById.set(tile.id, tile);
			const textureKey = getGroundTextureKey(tile);
			const group = groundGroups.get(textureKey);
			if (group) group.push(tile);
			else groundGroups.set(textureKey, [tile]);
		}

		// Draw one kind of ground after the other so Phaser can batch them into fewer draw calls.
		let baseSpriteCount = 0;
		for (const [textureKey, tiles] of groundGroups) {
			if (!this.textures.exists(textureKey)) continue;
			for (const tile of tiles) {
				const image = view.addTilePicture(ground, textureKey, tile.x, tile.y);
				if (tile.locked) image.setTint(LOCKED_TINT);
				baseSpriteCount += 1;
			}
		}

		let expectedFeatureTileCount = 0;
		let featureSpriteCount = 0;
		const featureGroups = new Map<string, CityMapTileRender[]>();
		for (const tile of snapshot.tiles) {
			if (tile.feature === null) continue;
			expectedFeatureTileCount += 1;
			const art = getFeatureTerrainArt(tile);
			if (!art) continue;
			const textureKey = cityTextureKey(art.path);
			const group = featureGroups.get(textureKey);
			if (group) group.push(tile);
			else featureGroups.set(textureKey, [tile]);
		}

		for (const [textureKey, tiles] of featureGroups) {
			if (!this.textures.exists(textureKey)) continue;
			for (const tile of tiles) {
				view.addTilePicture(features, textureKey, tile.x, tile.y, getTerrainTextureAngle(tile));
				featureSpriteCount += 1;
			}
		}

		this.publish({
			terrainAssetMode: getTerrainAssetMode(
				snapshot.tiles.length,
				baseSpriteCount,
				expectedFeatureTileCount,
				featureSpriteCount
			),
			terrainBaseSpriteCount: String(baseSpriteCount),
			terrainFeatureSpriteCount: String(featureSpriteCount)
		});
	}

	private drawScenery(snapshot: CityMapSnapshot): void {
		const pieces = clearCityScenery(this.baseScenery, {
			stores: snapshot.stores.map((store) => ({ x: store.x, y: store.y })),
			rivals: snapshot.competitors.map((competitor) => ({
				x: competitor.x,
				y: competitor.y
			}))
		});
		const pictures: MapSceneryPicture[] = [];
		for (const piece of pieces) {
			const paths = CITY_SCENERY_ART[piece.kind];
			const path = paths[piece.variant % paths.length]!;
			pictures.push({
				textureKey: cityTextureKey(path),
				footprint: { x: piece.x, y: piece.y, width: piece.size, height: piece.size },
				castsShadow: piece.kind !== 'tree'
			});
		}

		this.sceneryCount = this.objects!.view.setScenery(pictures);
	}

	// ---- Stores, rivals and previews -------------------------------------------

	private getPictures(snapshot: CityMapSnapshot, seeThrough: boolean): MapPicture[] {
		return snapshot.stores.map((store) => ({
			textureKey: getStoreArt(store.archetypeId).textureKey,
			footprint: getStoreFootprint(store),
			castsShadow: true,
			seeThrough
		}));
	}

	private drawRivalMarkers(snapshot: CityMapSnapshot): void {
		const { rivalMarkers } = this.objects!;
		rivalMarkers.clear();
		rivalMarkers.fillStyle(COMPETITOR_MARKER_COLOR, 0.9);
		for (const competitor of snapshot.competitors) {
			rivalMarkers.fillCircle(competitor.x + 0.5, competitor.y + 0.5, RIVAL_MARKER_RADIUS);
		}
	}

	private drawPreviews(snapshot: CityMapSnapshot): void {
		const { preview, footprints } = this.objects!;
		const placement = snapshot.placementPreview;
		const occupied = snapshot.stores.map(getStoreFootprint);
		this.placement.draw(
			placement
				? {
						validTileIds: placement.validTileIds,
						invalidTileIds: placement.invalidTileIds
					}
				: null,
			{ tiles: preview, outlines: footprints },
			occupied
		);
		if (!placement && this.inspectLand) drawOccupiedOutlines(footprints, occupied);

		this.publish({
			placementPreviewMode:
				placement && placement.validTileIds.length + placement.invalidTileIds.length > 0
					? 'active'
					: 'inactive',
			placementValidTileCount: String(placement?.validTileIds.length ?? 0),
			placementInvalidTileCount: String(placement?.invalidTileIds.length ?? 0)
		});
	}

	private getHoverFootprint(x: number, y: number): MapFootprint {
		if (this.snapshot?.placementPreview) return this.placement.getClickFootprint(x, y);
		const storeFootprints = this.snapshot ? this.snapshot.stores.map(getStoreFootprint) : [];
		return findFootprintAt(storeFootprints, x, y) ?? this.placement.getClickFootprint(x, y);
	}

	private getSelectedFootprint(snapshot: CityMapSnapshot): MapFootprint | null {
		const tile = snapshot.selectedTileId ? this.tileById.get(snapshot.selectedTileId) : undefined;
		if (!tile) return null;
		return (
			findFootprintAt(snapshot.stores.map(getStoreFootprint), tile.x, tile.y) ??
			this.placement.getClickFootprint(tile.x, tile.y)
		);
	}

	// ---- Activity rings --------------------------------------------------------

	// null before the first frame: there is no clock yet, so pulses neither start nor expire.
	private drawActivity(time: number | null): void {
		if (!this.objects || !this.snapshot) return;
		const { markers } = this.objects;
		markers.clear();
		if (time === null) return;
		this.activity.draw(
			markers,
			this.snapshot.stores.map((store) => ({
				id: store.id,
				footprint: getStoreFootprint(store)
			})),
			time
		);
	}

	// ---- Canvas attributes, read by the E2E tests --------------------------------

	private publishCounts(snapshot: CityMapSnapshot): void {
		const { view } = this.objects!;
		const renderedStores = snapshot.stores.filter((store) =>
			view.hasPicture(getStoreArt(store.archetypeId).textureKey)
		).length;
		const storeMarkerMode =
			snapshot.stores.length === 0
				? 'empty'
				: renderedStores === snapshot.stores.length
					? 'image'
					: 'missing';
		this.publish({
			storeMarkerMode,
			storeSpriteCount: String(renderedStores),
			competitorMarkerCount: String(snapshot.competitors.length),
			citySceneryCount: String(this.sceneryCount),
			citySceneryFaded: this.isFaded(snapshot) ? 'true' : 'false'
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
		this.sceneryKey = null;
		this.baseScenery = [];
		this.sceneryCount = 0;
		this.tileGrid.clear();
		this.tileById.clear();
		this.lastFrameTime = null;
	}
}

function computeTerrainKey(snapshot: CityMapSnapshot): string {
	let key = `city/scene|${snapshot.cityId}|${snapshot.width}x${snapshot.height}`;
	for (const tile of snapshot.tiles) {
		key += `|${tile.terrain},${tile.feature},${tile.roadVariant},${tile.riverVariant},${tile.neighborhood},${tile.locked}`;
	}
	return key;
}

function computeSceneryKey(snapshot: CityMapSnapshot): string {
	const stores = snapshot.stores
		.map((store) => {
			const footprint = getStoreFootprint(store);
			return `${footprint.x},${footprint.y},${footprint.width},${footprint.height}`;
		})
		.sort()
		.join(';');
	const rivals = snapshot.competitors
		.map((competitor) => `${competitor.x},${competitor.y}`)
		.sort()
		.join(';');
	return `${stores}|${rivals}`;
}

function getGroundTextureKey(tile: CityMapTileRender): string {
	const paths = DISTRICT_GROUND_ART[tile.neighborhood];
	const index = Math.abs(tile.x + tile.y * TERRAIN_VARIANT_HASH_PRIME) % paths.length;

	return cityTextureKey(paths[index]!);
}

function getFeatureTerrainArt(tile: CityMapTileRender): TerrainArt | null {
	if (tile.feature === 'road') {
		const connectorVariant = getTerrainConnectorVariant(tile.roadVariant);

		return connectorVariant ? ROAD_TERRAIN_CONNECTOR_ART[connectorVariant] : TERRAIN_ART.road;
	}

	if (tile.feature === 'river') {
		const connectorVariant = getTerrainConnectorVariant(tile.riverVariant);

		return connectorVariant ? RIVER_TERRAIN_CONNECTOR_ART[connectorVariant] : TERRAIN_ART.river;
	}

	return null;
}

function getTerrainConnectorVariant(
	variant: CityMapFeatureVariant | null
): TerrainConnectorVariant | null {
	// Check membership against the shared TERRAIN_CONNECTOR_VARIANTS
	// catalog instead of a feature-specific registry (e.g.
	// ROAD_TERRAIN_CONNECTOR_ART). Both road and river registries are
	// built from the same array so they share identical keys, but
	// coupling the check to one registry is a latent fragility.
	if (variant !== null && TERRAIN_CONNECTOR_VARIANTS.includes(variant as TerrainConnectorVariant)) {
		return variant as TerrainConnectorVariant;
	}

	return null;
}

function getTerrainTextureAngle(tile: CityMapTileRender): number {
	const variant = tile.feature === 'river' ? tile.riverVariant : tile.roadVariant;

	if (getTerrainConnectorVariant(variant)) {
		return 0;
	}

	if (tile.feature === 'road') {
		return variant === 'vertical' || variant === 'end-n' || variant === 'end-s' ? 90 : 0;
	}

	// Only road and river tiles reach the textured-picture path (callers gate on
	// tile.feature), so the remaining case is a river.
	return variant === 'horizontal' || variant === 'end-e' || variant === 'end-w' ? 90 : 0;
}

function getTerrainAssetMode(
	expectedBaseTileCount: number,
	baseSpriteCount: number,
	expectedFeatureTileCount: number,
	featureSpriteCount: number
): 'image' | 'missing' {
	if (
		baseSpriteCount === expectedBaseTileCount &&
		featureSpriteCount === expectedFeatureTileCount
	) {
		return 'image';
	}

	return 'missing';
}

function getStoreFootprint(store: CityMapStoreRender): MapFootprint {
	return {
		x: store.x,
		y: store.y,
		width: getStoreFootprintWidth(store),
		height: getStoreFootprintHeight(store)
	};
}

function getStoreFootprintWidth(store: CityMapStoreRender): number {
	return Math.max(1, store.width ?? RETAIL_STORE_FOOTPRINT_WIDTH);
}

function getStoreFootprintHeight(store: CityMapStoreRender): number {
	return Math.max(1, store.height ?? RETAIL_STORE_FOOTPRINT_HEIGHT);
}
