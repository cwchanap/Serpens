/**
 * The angled map: turned ground, standing pictures, picking, hover and camera. A scene owns one
 * map view and tells it what to draw. Nothing in here knows what the pictures mean.
 */
import type Phaser from 'phaser';
import type { FrameMargin } from './mapCameraFrame';
import { MapBubbles, getBubbleCenter } from './mapBubbles';
import type { MapBubbleSpec } from './mapBubbles';
import {
	clampToMap,
	footprintCenter,
	footprintDepth,
	footprintFrontCorner,
	footprintOutline,
	getMapBounds,
	MAP_TILE_HEIGHT,
	MAP_TILE_WIDTH,
	mapToTile,
	tileCenter,
	tileToMap
} from './mapProjection';
import type { MapFootprint, MapPoint } from './mapProjection';

/** Fixed draw order. Scenes put their own layers in between. */
export const MAP_VIEW_DEPTH = {
	slab: 0,
	ground: 1,
	shadows: 9,
	pictures: 10,
	outlines: 20,
	bubbles: 30
} as const;

export const SEE_THROUGH_ALPHA = 0.5;
/**
 * City scenery art is double-resolution: the whole file width is the width of its footprint,
 * so one texture pixel is half a map pixel. Scenery keeps this painted scale.
 */
export const SCENERY_PAINTED_SCALE = 0.5;
/** City scenery fades to this alpha while a store is placed or Inspect land is on. */
export const SCENERY_FADED_ALPHA = 0.13;

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.2;
const KEYBOARD_PAN_SPEED = 420;
const CLICK_SLOP = 4;

/** Side of a ground tile before the ground layer is squashed to half height. */
const TILE_SIDE = MAP_TILE_WIDTH / Math.SQRT2;
/** Hides the hairline between neighbouring ground pictures. */
const TILE_OVERLAP = 0.6;
/** Ground pictures have a pale line on some outer edges, so their outer pixels are left out. */
const GROUND_EDGE = 2;
const GROUND_FRAME = 'ground';

const VISIBLE_FRAME = 'visible';
const VISIBLE_ALPHA = 40;
/** Width of the visible part of a standing picture, as a share of its footprint's width. */
const PICTURE_WIDTH = 0.98;

const SLAB_COLOR = 0x4a3220;
const SLAB_HEIGHT = 16;
const SHADOW_COLOR = 0x140c18;
const SHADOW_LAYERS = 4;
/** Small rounding slack; the current camera rectangle below does not lag a frame behind. */
const SCENERY_CULL_MARGIN = MAP_TILE_WIDTH / 8;
const HOVER_COLOR = 0xb8862f;
const SELECTION_COLOR = 0xd4a852;

/** What one look at a picture found out about it. All bounds are in picture pixels. */
export interface MeasuredPicture {
	width: number;
	left: number;
	top: number;
	right: number;
	bottom: number;
	/** One entry per pixel, row by row. Not zero means visible. */
	visible: Uint8Array;
}

export type MeasurePicture = (source: HTMLImageElement) => MeasuredPicture | null;

export interface MapPicture {
	textureKey: string;
	footprint: MapFootprint;
	castsShadow: boolean;
	/** Faint, without a shadow, and clicks go through it. A solid picture takes the click. */
	seeThrough: boolean;
}

/** A city scenery picture. It is never measured or picked, and only its fade is set from outside. */
export interface MapSceneryPicture {
	textureKey: string;
	footprint: MapFootprint;
	castsShadow: boolean;
}

/** A need bubble over a store or building, plus the values tests read from the canvas. */
export interface MapBubble extends MapBubbleSpec {
	id: string;
	/** Snapshot picture path, published for tests. */
	picture: string;
}

export interface MapViewOptions {
	/** Textures of all standing pictures, measured once when the view is created. */
	pictureKeys: readonly string[];
	/** A tap on a tile, or on a solid picture, which reports the first tile of its footprint. */
	onTap: (tileX: number, tileY: number) => void;
	/** Optional right-click or Escape action. Without it, Escape is not heard and right-click does nothing. */
	onCancel?: () => void;
	/** What to outline when the pointer is over a tile. */
	getHoverFootprint: (tileX: number, tileY: number) => MapFootprint;
	/** What the first view of a map centres on. Null means the middle of the map. */
	getFirstFocus: () => MapFootprint | null;
	measurePicture?: MeasurePicture;
	/** Whether nothing lies over the canvas at a point of the canvas. */
	isCanvasExposed?: (canvas: HTMLCanvasElement, x: number, y: number) => boolean;
}

type PanKeys = Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;

export function measurePicture(source: HTMLImageElement): MeasuredPicture | null {
	const { width, height } = source;
	if (width === 0 || height === 0) return null;
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) return null;

	context.drawImage(source, 0, 0);
	const pixels = context.getImageData(0, 0, width, height).data;
	const visible = new Uint8Array(width * height);
	let left = width;
	let top = height;
	let right = 0;
	let bottom = 0;

	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const index = y * width + x;
			if (pixels[index * 4 + 3]! <= VISIBLE_ALPHA) continue;
			visible[index] = 1;
			left = Math.min(left, x);
			top = Math.min(top, y);
			right = Math.max(right, x + 1);
			bottom = Math.max(bottom, y + 1);
		}
	}

	return right > left ? { width, left, top, right, bottom, visible } : null;
}

function isCanvasExposed(canvas: HTMLCanvasElement, x: number, y: number): boolean {
	const box = canvas.getBoundingClientRect();
	return document.elementFromPoint(box.left + x, box.top + y) === canvas;
}

export function strokeFootprint(
	graphics: Phaser.GameObjects.Graphics,
	footprint: MapFootprint,
	inset = 0
): void {
	graphics.strokePoints(asVectors(footprintOutline(footprint, inset)), false, true);
}

/** Phaser asks for its own vector class but only reads x and y. */
function asVectors(points: MapPoint[]): Phaser.Math.Vector2[] {
	return points as Phaser.Math.Vector2[];
}

export class MapView {
	private readonly pictures = new Map<string, MeasuredPicture>();
	private readonly layers: Phaser.GameObjects.Container[] = [];
	private readonly slab: Phaser.GameObjects.Graphics;
	private readonly shadows: Phaser.GameObjects.Graphics;
	private readonly sceneryShadows: Phaser.GameObjects.Graphics;
	private readonly outlines: Phaser.GameObjects.Graphics;
	private readonly bubbles: MapBubbles;
	private readonly panKeys: PanKeys | null;
	private readonly isCanvasExposed: NonNullable<MapViewOptions['isCanvasExposed']>;

	private mapSize = { width: 0, height: 0 };
	private bubbleRecords: readonly MapBubble[] = [];
	private standing: { picture: MapPicture; image: Phaser.GameObjects.Image | null }[] = [];
	private scenery: Phaser.GameObjects.Image[] = [];
	private sceneryFaded = false;
	private hoverPointer: MapPoint | null = null;
	private hoverTile: MapPoint | null = null;
	private selection: MapFootprint | null = null;
	private keyboardEnabled = true;
	private handledEscapes = new WeakSet<KeyboardEvent>();
	private frameMargin: FrameMargin = { top: 0, right: 0, bottom: 0, left: 0 };
	/** The map point in the middle of the part of the canvas that the game frame leaves free. */
	private center: MapPoint = { x: 0, y: 0 };
	private userMovedCamera = false;
	private drag: { start: MapPoint; last: MapPoint; moved: boolean } | null = null;
	private revealKey: string | null = null;
	private pendingReveal: readonly MapFootprint[] | null = null;
	private lastCameraKey = '';

	constructor(
		private readonly scene: Phaser.Scene,
		private readonly options: MapViewOptions
	) {
		this.isCanvasExposed = options.isCanvasExposed ?? isCanvasExposed;
		this.measurePictures(options.pictureKeys, options.measurePicture ?? measurePicture);
		this.slab = scene.add.graphics().setDepth(MAP_VIEW_DEPTH.slab);
		this.shadows = this.addTileGraphics(MAP_VIEW_DEPTH.shadows);
		this.sceneryShadows = this.addTileGraphics(MAP_VIEW_DEPTH.shadows);
		this.outlines = scene.add.graphics().setDepth(MAP_VIEW_DEPTH.outlines);
		this.bubbles = new MapBubbles(scene, MAP_VIEW_DEPTH.bubbles);
		this.panKeys =
			(scene.input.keyboard?.addKeys?.('W,A,S,D', false) as PanKeys | undefined) ?? null;

		scene.input.setDefaultCursor('pointer');
		scene.input.on('pointerdown', this.handlePointerDown, this);
		scene.input.on('pointermove', this.handlePointerMove, this);
		scene.input.on('pointerup', this.handlePointerUp, this);
		scene.input.on('pointerupoutside', this.endDrag, this);
		scene.input.on('gameout', this.clearHover, this);
		scene.input.on('wheel', this.handleWheel, this);
		if (options.onCancel) scene.input.keyboard?.on('keydown-ESC', this.handleEscape, this);
		scene.scale.on('resize', this.handleResize, this);

		const canvas = this.canvas;
		if (canvas) canvas.dataset.mapProjection = 'isometric';
	}

	destroy(): void {
		const { input, scale } = this.scene;
		input.off('pointerdown', this.handlePointerDown, this);
		input.off('pointermove', this.handlePointerMove, this);
		input.off('pointerup', this.handlePointerUp, this);
		input.off('pointerupoutside', this.endDrag, this);
		input.off('gameout', this.clearHover, this);
		input.off('wheel', this.handleWheel, this);
		if (this.options.onCancel) input.keyboard?.off('keydown-ESC', this.handleEscape, this);
		scale.off('resize', this.handleResize, this);
		this.clearPictures();
		this.clearScenery();
		this.bubbles.destroy();
		this.bubbleRecords = [];
		for (const layer of this.layers) layer.destroy();
		this.slab.destroy();
		this.outlines.destroy();
		const canvas = this.canvas;
		if (canvas) {
			delete canvas.dataset.mapBubbleCount;
			delete canvas.dataset.mapBubbles;
		}
	}

	/** Called on every frame, before it is drawn. */
	update(deltaMs: number): void {
		this.panWithKeys(deltaMs);
		this.revealPending();
		this.updateHover();
		this.updateSceneryVisibility();
		this.publishCamera();
	}

	/** Starts another map: new limits, and the camera goes back to the first view. */
	setMap(width: number, height: number): void {
		this.mapSize = { width, height };
		this.userMovedCamera = false;
		this.hoverTile = null;
		this.drawSlab();
		this.showFirstView();
	}

	/** While off, Escape and the pan keys belong to whatever lies over the map. */
	setKeyboardEnabled(enabled: boolean): void {
		this.keyboardEnabled = enabled;
	}

	/** Sets how much of each canvas edge the game frame covers. The player's own view stays put. */
	setFrameMargin(margin: FrameMargin): void {
		const { width, height } = this.scene.scale;
		const inMiddle = this.userMovedCamera && this.toMap(getUncoveredMiddle(width, height, margin));
		this.frameMargin = margin;
		if (inMiddle) {
			this.setCenter(inMiddle);
		} else {
			this.showFirstView();
		}
	}

	get zoom(): number {
		return this.scene.cameras.main.zoom || 1;
	}

	// ---- Ground ---------------------------------------------------------------

	/** A layer for ground pictures, which lie flat on the angled ground. */
	addTileLayer(depth: number): Phaser.GameObjects.Container {
		const layer = this.scene.add
			.container(0, 0)
			.setScale(1, MAP_TILE_HEIGHT / MAP_TILE_WIDTH)
			.setDepth(depth);
		this.layers.push(layer);
		return layer;
	}

	/** Graphics that lie flat on the ground. One unit is one tile, so a tile is `fillRect(x, y, 1, 1)`. */
	addTileGraphics(depth: number): Phaser.GameObjects.Graphics {
		const graphics = this.scene.add.graphics().setAngle(45).setScale(TILE_SIDE);
		this.addTileLayer(depth).add(graphics);
		return graphics;
	}

	addTilePicture(
		layer: Phaser.GameObjects.Container,
		textureKey: string,
		tileX: number,
		tileY: number,
		rotationDeg = 0
	): Phaser.GameObjects.Image {
		const texture = this.scene.textures.get(textureKey);
		if (!texture.has(GROUND_FRAME)) {
			const { width, height } = texture.getSourceImage();
			texture.add(
				GROUND_FRAME,
				0,
				GROUND_EDGE,
				GROUND_EDGE,
				width - GROUND_EDGE * 2,
				height - GROUND_EDGE * 2
			);
		}

		const { x, y } = tileCenter(tileX, tileY);
		const image = this.scene.add
			.image(x, y * (MAP_TILE_WIDTH / MAP_TILE_HEIGHT), textureKey, GROUND_FRAME)
			.setDisplaySize(TILE_SIDE + TILE_OVERLAP, TILE_SIDE + TILE_OVERLAP)
			.setAngle(45 + rotationDeg);
		layer.add(image);
		return image;
	}

	private drawSlab(): void {
		const { width, height } = this.mapSize;
		const edge = [tileToMap(0, height), tileToMap(width, height), tileToMap(width, 0)];
		this.slab.clear();
		this.slab.fillStyle(SLAB_COLOR, 1);
		this.slab.fillPoints(
			asVectors([...edge, ...edge.map(({ x, y }) => ({ x, y: y + SLAB_HEIGHT })).reverse()]),
			false,
			true
		);
	}

	// ---- Standing pictures ----------------------------------------------------

	/** Replaces everything that stands on the map. */
	setPictures(pictures: readonly MapPicture[]): void {
		this.clearPictures();
		this.standing = pictures
			.map((picture) => ({ picture, image: this.addStandingImage(picture) }))
			.sort((a, b) => footprintDepth(b.picture.footprint) - footprintDepth(a.picture.footprint));
		// A shadow would dim the ground behind a see-through picture.
		this.shadows.clear();
		for (const { picture, image } of this.standing) {
			if (image && picture.castsShadow && !picture.seeThrough) {
				this.drawShadow(this.shadows, picture.footprint);
			}
		}
	}

	/** Replaces the scenery. Scenery stays put across setPictures and has its own shadows. */
	setScenery(pictures: readonly MapSceneryPicture[]): number {
		this.clearScenery();
		this.sceneryShadows.clear();
		for (const picture of pictures) {
			const image = this.addSceneryImage(picture);
			if (!image) continue;
			this.scenery.push(image);
			if (picture.castsShadow) this.drawShadow(this.sceneryShadows, picture.footprint);
		}
		this.sceneryShadows.setVisible(!this.sceneryFaded);
		return this.scenery.length;
	}

	/** Fades the scenery without rebuilding it, and hides its shadows while faded. */
	setSceneryFaded(faded: boolean): void {
		if (this.sceneryFaded === faded) return;
		this.sceneryFaded = faded;
		const alpha = faded ? SCENERY_FADED_ALPHA : 1;
		for (const image of this.scenery) image.setAlpha(alpha);
		this.sceneryShadows.setVisible(!faded);
	}

	hasPicture(textureKey: string): boolean {
		return this.pictures.has(textureKey);
	}

	/** The highest visible point of a picture on its footprint, or the back corner without a picture. */
	getPictureTop(textureKey: string, footprint: MapFootprint): MapPoint {
		const front = footprintFrontCorner(footprint);
		const picture = this.pictures.get(textureKey);
		return picture
			? {
					x: front.x,
					y: front.y - (picture.bottom - picture.top) * getPictureScale(picture, footprint)
				}
			: tileToMap(footprint.x, footprint.y);
	}

	private measurePictures(textureKeys: readonly string[], measure: MeasurePicture): void {
		for (const key of textureKeys) {
			if (!this.scene.textures.exists(key)) continue;
			const texture = this.scene.textures.get(key);
			const picture = measure(texture.getSourceImage() as HTMLImageElement);
			if (!picture) continue;
			const { left, top, right, bottom } = picture;
			texture.add(VISIBLE_FRAME, 0, left, top, right - left, bottom - top);
			this.pictures.set(key, picture);
		}
	}

	private addStandingImage({
		textureKey,
		footprint,
		seeThrough
	}: MapPicture): Phaser.GameObjects.Image | null {
		const picture = this.pictures.get(textureKey);
		if (!picture) return null;
		const { x, y } = footprintFrontCorner(footprint);
		return this.scene.add
			.image(x, y, textureKey, VISIBLE_FRAME)
			.setOrigin(0.5, 1)
			.setScale(getPictureScale(picture, footprint))
			.setAlpha(seeThrough ? SEE_THROUGH_ALPHA : 1)
			.setDepth(MAP_VIEW_DEPTH.pictures + footprintDepth(footprint) / 1000);
	}

	private clearPictures(): void {
		for (const { image } of this.standing) image?.destroy();
		this.standing = [];
	}

	private addSceneryImage({
		textureKey,
		footprint
	}: MapSceneryPicture): Phaser.GameObjects.Image | null {
		if (!this.scene.textures.exists(textureKey)) return null;
		const texture = this.scene.textures.get(textureKey);
		const { width, height } = texture.getSourceImage();
		const { x, y } = footprintFrontCorner(footprint);
		return this.scene.add
			.image(x, y, textureKey)
			.setOrigin(0.5, 1)
			.setDisplaySize(width * SCENERY_PAINTED_SCALE, height * SCENERY_PAINTED_SCALE)
			.setAlpha(this.sceneryFaded ? SCENERY_FADED_ALPHA : 1)
			.setDepth(MAP_VIEW_DEPTH.pictures + footprintDepth(footprint) / 1000);
	}

	private clearScenery(): void {
		for (const image of this.scenery) image.destroy();
		this.scenery = [];
	}

	private updateSceneryVisibility(): void {
		if (this.scenery.length === 0) return;
		const camera = this.scene.cameras.main;
		const { width, height } = this.scene.scale;
		const zoom = this.zoom;
		const viewWidth = width / zoom;
		const viewHeight = height / zoom;
		// worldView lags a frame behind scroll; derive the same rectangle from the current camera.
		const left = camera.scrollX + width / 2 - viewWidth / 2 - SCENERY_CULL_MARGIN;
		const top = camera.scrollY + height / 2 - viewHeight / 2 - SCENERY_CULL_MARGIN;
		const right = left + viewWidth + SCENERY_CULL_MARGIN * 2;
		const bottom = top + viewHeight + SCENERY_CULL_MARGIN * 2;

		for (const image of this.scenery) {
			const halfWidth = image.displayWidth / 2;
			const visible =
				image.x + halfWidth >= left &&
				image.x - halfWidth <= right &&
				image.y >= top &&
				image.y - image.displayHeight <= bottom;
			if (image.visible !== visible) image.setVisible(visible);
		}
	}

	/** Soft edge from a few stacked squares, moved to the right of the building. */
	private drawShadow(
		graphics: Phaser.GameObjects.Graphics,
		{ x, y, width, height }: MapFootprint
	): void {
		graphics.fillStyle(SHADOW_COLOR, 0.14);
		for (let layer = 0; layer < SHADOW_LAYERS; layer += 1) {
			const inset = 0.05 + layer * 0.07;
			graphics.fillRect(x + inset + 0.34, y + inset - 0.14, width - inset * 2, height - inset * 2);
		}
	}

	// ---- Need bubbles ---------------------------------------------------------

	/** Replaces every bubble drawn over the map. An empty list hides them. */
	setBubbles(bubbles: readonly MapBubble[]): void {
		this.bubbleRecords = bubbles;
		this.bubbles.setZoom(this.zoom);
		this.bubbles.set(bubbles);
		this.publishBubbles();
	}

	private publishBubbles(): void {
		const canvas = this.canvas;
		if (!canvas) return;
		const zoom = this.zoom;
		const list = this.bubbleRecords.map(({ id, picture, roofTop }) => {
			const { x, y } = getBubbleCenter(roofTop, zoom);
			return { id, picture, x: Math.round(x), y: Math.round(y) };
		});
		const count = String(list.length);
		if (canvas.dataset.mapBubbleCount !== count) canvas.dataset.mapBubbleCount = count;
		const json = JSON.stringify(list);
		if (canvas.dataset.mapBubbles !== json) canvas.dataset.mapBubbles = json;
	}

	// ---- Picking and hover ----------------------------------------------------

	/** The tile under a map point: the first tile of the front-most solid picture, or the ground. */
	pick(point: MapPoint): MapPoint | null {
		const bubble = this.bubbles.pick(point, this.zoom);
		if (bubble) return { x: bubble.x, y: bubble.y };

		const hit = this.standing.find(
			({ picture }) => !picture.seeThrough && this.isPictureAt(picture, point)
		);
		if (hit) return { x: hit.picture.footprint.x, y: hit.picture.footprint.y };

		const tile = mapToTile(point.x, point.y);
		const x = Math.floor(tile.x);
		const y = Math.floor(tile.y);
		const { width, height } = this.mapSize;
		return x >= 0 && y >= 0 && x < width && y < height ? { x, y } : null;
	}

	/** Outlines a footprint until told otherwise. */
	setSelection(footprint: MapFootprint | null): void {
		this.selection = footprint;
		this.drawOutlines();
	}

	private isPictureAt({ textureKey, footprint }: MapPicture, point: MapPoint): boolean {
		const picture = this.pictures.get(textureKey);
		if (!picture) {
			const tile = mapToTile(point.x, point.y);
			return (
				tile.x >= footprint.x &&
				tile.x < footprint.x + footprint.width &&
				tile.y >= footprint.y &&
				tile.y < footprint.y + footprint.height
			);
		}

		const front = footprintFrontCorner(footprint);
		const scale = getPictureScale(picture, footprint);
		const x = Math.floor((picture.left + picture.right) / 2 + (point.x - front.x) / scale);
		const y = Math.floor(picture.bottom + (point.y - front.y) / scale);
		return (
			x >= picture.left &&
			x < picture.right &&
			y >= picture.top &&
			y < picture.bottom &&
			picture.visible[y * picture.width + x] !== 0
		);
	}

	/** Picks again for a still pointer too, because the map can move under it. */
	private updateHover(): void {
		const tile = this.hoverPointer && this.pick(this.toMap(this.hoverPointer));
		if (tile?.x === this.hoverTile?.x && tile?.y === this.hoverTile?.y) return;
		this.hoverTile = tile;
		this.drawOutlines();
	}

	private clearHover(): void {
		this.hoverPointer = null;
		this.updateHover();
	}

	private drawOutlines(): void {
		this.outlines.clear();
		if (this.hoverTile) {
			this.outlines.lineStyle(1.5 / this.zoom, HOVER_COLOR, 0.85);
			strokeFootprint(
				this.outlines,
				this.options.getHoverFootprint(this.hoverTile.x, this.hoverTile.y),
				0.06
			);
		}
		if (this.selection) {
			this.outlines.lineStyle(2 / this.zoom, SELECTION_COLOR, 1);
			strokeFootprint(this.outlines, this.selection, 0.03);
		}
	}

	// ---- Pointer and keys -----------------------------------------------------

	private handlePointerDown(pointer: Phaser.Input.Pointer): void {
		if (pointer.event.target !== this.canvas) return;
		if (pointer.button === 2) {
			this.options.onCancel?.();
		} else if (pointer.leftButtonDown()) {
			const start = { x: pointer.x, y: pointer.y };
			this.drag = { start, last: start, moved: false };
		}
	}

	private handlePointerMove(pointer: Phaser.Input.Pointer): void {
		if (this.drag && pointer.isDown) {
			const { center } = this;
			this.moveCenter({
				x: center.x - (pointer.x - this.drag.last.x) / this.zoom,
				y: center.y - (pointer.y - this.drag.last.y) / this.zoom
			});
			this.drag.moved ||= this.isBeyondClickSlop(pointer);
			this.drag.last = { x: pointer.x, y: pointer.y };
			if (this.hoverPointer) this.hoverPointer = this.drag.last;
			return;
		}

		this.hoverPointer =
			pointer.event.target === this.canvas ? { x: pointer.x, y: pointer.y } : null;
		this.updateHover();
	}

	private handlePointerUp(pointer: Phaser.Input.Pointer): void {
		const tapped =
			this.drag !== null &&
			!this.drag.moved &&
			!this.isBeyondClickSlop(pointer) &&
			pointer.button === 0 &&
			pointer.downElement === this.canvas;
		this.endDrag();
		const tile = tapped ? this.pick(this.toMap(pointer)) : null;
		if (tile) this.options.onTap(tile.x, tile.y);
	}

	private endDrag(): void {
		this.drag = null;
	}

	private isBeyondClickSlop(pointer: Phaser.Input.Pointer): boolean {
		if (!this.drag) return false;
		const { start } = this.drag;
		return Math.abs(pointer.x - start.x) > CLICK_SLOP || Math.abs(pointer.y - start.y) > CLICK_SLOP;
	}

	private handleWheel(
		_pointer: Phaser.Input.Pointer,
		_objects: Phaser.GameObjects.GameObject[],
		_deltaX: number,
		deltaY: number
	): void {
		const { center } = this;
		this.scene.cameras.main.setZoom(clampZoom(this.zoom - deltaY * 0.001));
		this.moveCenter(center);
		this.drawOutlines();
	}

	private handleEscape(event: KeyboardEvent): void {
		// Phaser empties its key queue once per frame but replays it on every key
		// event, so a second press within a slow frame delivers the first one again.
		if (this.handledEscapes.has(event)) return;
		this.handledEscapes.add(event);
		if (this.keyboardEnabled) this.options.onCancel?.();
	}

	private panWithKeys(deltaMs: number): void {
		if (!this.keyboardEnabled || !this.panKeys || deltaMs <= 0) return;
		const { W, A, S, D } = this.panKeys;
		const x = Number(D.isDown) - Number(A.isDown);
		const y = Number(S.isDown) - Number(W.isDown);
		if (x === 0 && y === 0) return;

		const distance = (KEYBOARD_PAN_SPEED * deltaMs) / 1000 / this.zoom / Math.hypot(x, y);
		const { center } = this;
		this.moveCenter({ x: center.x + x * distance, y: center.y + y * distance });
	}

	// ---- Camera ---------------------------------------------------------------

	/**
	 * Brings one of these sites into view if the player can see none of them. Looks once per key,
	 * on the next frame, when the page around the map has settled. A null key, or another key
	 * without any site, makes it ready for the next time.
	 */
	revealOnce(key: string | null, sites: readonly MapFootprint[]): void {
		if (key === this.revealKey) return;
		const hasSites = key !== null && sites.length > 0;
		this.revealKey = hasSites ? key : null;
		this.pendingReveal = hasSites ? sites : null;
	}

	private revealPending(): void {
		const sites = this.pendingReveal;
		if (!sites) return;
		this.pendingReveal = null;
		if (sites.some((site) => this.canSeeSite(site))) return;

		const { center } = this;
		const distance = (site: MapFootprint) => {
			const { x, y } = footprintCenter(site);
			return Math.hypot(x - center.x, y - center.y);
		};
		this.moveCenter(
			footprintCenter(sites.reduce((best, site) => (distance(site) < distance(best) ? site : best)))
		);
	}

	private canSeeSite({ x, y, width, height }: MapFootprint): boolean {
		for (let tileY = y; tileY < y + height; tileY += 1) {
			for (let tileX = x; tileX < x + width; tileX += 1) {
				if (this.canSeePoint(tileCenter(tileX, tileY))) return true;
			}
		}
		return false;
	}

	private canSeePoint(point: MapPoint): boolean {
		const canvas = this.canvas;
		const { width, height } = this.scene.scale;
		const { center, middle } = this;
		const x = (point.x - center.x) * this.zoom + middle.x;
		const y = (point.y - center.y) * this.zoom + middle.y;
		return (
			canvas !== undefined &&
			x >= 0 &&
			y >= 0 &&
			x < width &&
			y < height &&
			this.isCanvasExposed(canvas, x, y)
		);
	}

	private get canvas(): HTMLCanvasElement | undefined {
		return this.scene.game?.canvas;
	}

	private toMap(pointer: MapPoint): MapPoint {
		const { center, middle } = this;
		return {
			x: center.x + (pointer.x - middle.x) / this.zoom,
			y: center.y + (pointer.y - middle.y) / this.zoom
		};
	}

	/** Where `center` is on the canvas. */
	private get middle(): MapPoint {
		const { width, height } = this.scene.scale;
		return getUncoveredMiddle(width, height, this.frameMargin);
	}

	/** The only limit of the camera: the middle of the uncovered part stays over the map. */
	private setCenter(point: MapPoint): void {
		const { width, height } = this.scene.scale;
		this.center = clampToMap(point, this.mapSize.width, this.mapSize.height);
		// Phaser zooms around the middle of the whole canvas.
		const { center, middle, zoom } = this;
		this.scene.cameras.main.setScroll(
			center.x - (middle.x - width / 2) / zoom - width / 2,
			center.y - (middle.y - height / 2) / zoom - height / 2
		);
		this.publishCamera();
	}

	private moveCenter(point: MapPoint): void {
		this.userMovedCamera = true;
		this.setCenter(point);
	}

	private handleResize(): void {
		if (this.userMovedCamera) {
			this.setCenter(this.center);
		} else {
			this.showFirstView();
		}
	}

	private showFirstView(): void {
		const { width, height } = this.mapSize;
		// 0.75 on a 390 px phone and 1.2 on a 1440 px screen.
		this.scene.cameras.main.setZoom(
			clampZoom(0.75 + (this.scene.scale.width - 390) * (0.45 / 1050))
		);
		this.setCenter(footprintCenter(this.options.getFirstFocus() ?? { x: 0, y: 0, width, height }));
		this.drawOutlines();
	}

	/** Tells tests and tools where the camera is. Writes only what changed. */
	private publishCamera(): void {
		const canvas = this.canvas;
		if (!canvas) return;

		const zoom = this.zoom;
		const { scrollX, scrollY } = this.scene.cameras.main;
		const { width, height } = this.scene.scale;
		const bounds = getMapBounds(this.mapSize.width, this.mapSize.height);
		const cameraKey = [zoom, scrollX, scrollY, width, height, bounds.width, bounds.height].join();
		if (cameraKey === this.lastCameraKey) return;
		this.lastCameraKey = cameraKey;

		this.bubbles.setZoom(zoom);
		this.publishBubbles();

		const { center, middle } = this;
		const viewWidth = width / zoom;
		const viewHeight = height / zoom;
		Object.assign(canvas.dataset, {
			mapZoom: zoom.toFixed(4),
			mapTileSize: (MAP_TILE_WIDTH * zoom).toFixed(4),
			mapScrollX: scrollX.toFixed(4),
			mapScrollY: scrollY.toFixed(4),
			mapWorldWidth: bounds.width.toFixed(4),
			mapWorldHeight: bounds.height.toFixed(4),
			mapViewX: (center.x - middle.x / zoom).toFixed(4),
			mapViewY: (center.y - middle.y / zoom).toFixed(4),
			mapViewWidth: viewWidth.toFixed(4),
			mapViewHeight: viewHeight.toFixed(4)
		});
	}
}

function getUncoveredMiddle(width: number, height: number, margin: FrameMargin): MapPoint {
	return {
		x: (margin.left + width - margin.right) / 2,
		y: (margin.top + height - margin.bottom) / 2
	};
}

function clampZoom(zoom: number): number {
	return Math.min(Math.max(zoom, MIN_ZOOM), MAX_ZOOM);
}

function getPictureScale(picture: MeasuredPicture, footprint: MapFootprint): number {
	const footprintWidth = ((footprint.width + footprint.height) * MAP_TILE_WIDTH) / 2;
	return (footprintWidth * PICTURE_WIDTH) / (picture.right - picture.left);
}
