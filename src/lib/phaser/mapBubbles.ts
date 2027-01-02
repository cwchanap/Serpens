/**
 * Need bubble card drawing and hit testing for the angled maps.
 * Nothing in here loads pictures or knows what a store, factory or alert means.
 */
import type Phaser from 'phaser';
import { footprintDepth } from './mapProjection';
import type { MapFootprint, MapPoint } from './mapProjection';

/** Card width in screen pixels, at every zoom. */
export const MAP_BUBBLE_SIZE = 44;
/** Width of the card border in screen pixels. */
export const MAP_BUBBLE_BORDER = 3;
export const MAP_BUBBLE_RADIUS = 10;
/** Side of the picture inside the card in screen pixels. */
export const MAP_BUBBLE_PICTURE_SIZE = 32;
export const MAP_BUBBLE_TAIL_WIDTH = 12;
export const MAP_BUBBLE_TAIL_HEIGHT = 6;
/** Screen pixels between the top of the building picture and the tip of the tail. */
export const MAP_BUBBLE_ROOF_GAP = 10;
/** Screen pixels between the top of the building picture and the middle of the card. */
export const MAP_BUBBLE_RISE = MAP_BUBBLE_ROOF_GAP + MAP_BUBBLE_TAIL_HEIGHT + MAP_BUBBLE_SIZE / 2;
export const MAP_BUBBLE_FILL_COLOR = 0xfff6df;

/** Card border colours for the alert tones, shared by both scenes. */
export const MAP_BUBBLE_BORDER_COLORS: Readonly<Record<'danger' | 'warning' | 'info', number>> =
	Object.freeze({
		danger: 0xcf4a37,
		warning: 0xeba433,
		info: 0x3a86ad
	});

export interface MapBubbleSpec {
	/** Footprint of the store or building; a hit on the card returns its first tile. */
	footprint: MapFootprint;
	/** Highest visible point of the store or building picture, which the tail points to. */
	roofTop: MapPoint;
	/** Texture name of the picture inside the card. */
	textureKey: string;
	/** Border colour of the card. */
	borderColor: number;
}

/** Where the middle of the card is in map units: a constant screen distance above the roof. */
export function getBubbleCenter(roofTop: MapPoint, zoom: number): MapPoint {
	return { x: roofTop.x, y: roofTop.y - MAP_BUBBLE_RISE / zoom };
}

/** Whether a map point lies on the card or its tail. */
export function isPointOnBubble(point: MapPoint, roofTop: MapPoint, zoom: number): boolean {
	const center = getBubbleCenter(roofTop, zoom);
	const x = (point.x - center.x) * zoom;
	const y = (point.y - center.y) * zoom;
	const half = MAP_BUBBLE_SIZE / 2;
	if (Math.abs(x) <= half && Math.abs(y) <= half) {
		const corner = half - MAP_BUBBLE_RADIUS;
		const dx = Math.max(Math.abs(x) - corner, 0);
		const dy = Math.max(Math.abs(y) - corner, 0);
		if (dx * dx + dy * dy > MAP_BUBBLE_RADIUS * MAP_BUBBLE_RADIUS) return false;
		return true;
	}

	const tailBottom = half + MAP_BUBBLE_TAIL_HEIGHT;
	if (y > half && y <= tailBottom) {
		const halfWidth = (MAP_BUBBLE_TAIL_WIDTH / 2) * ((tailBottom - y) / MAP_BUBBLE_TAIL_HEIGHT);
		return Math.abs(x) <= halfWidth;
	}
	return false;
}

interface DrawnBubble {
	spec: MapBubbleSpec;
	container: Phaser.GameObjects.Container;
}

export class MapBubbles {
	private drawn: DrawnBubble[] = [];
	private zoom = 1;

	constructor(
		private readonly scene: Phaser.Scene,
		private readonly depth: number
	) {}

	/** Replaces every bubble, far ones first so the nearest stands last. */
	set(bubbles: readonly MapBubbleSpec[]): void {
		this.clear();
		const sorted = [...bubbles].sort(
			(a, b) => footprintDepth(a.footprint) - footprintDepth(b.footprint)
		);
		for (const spec of sorted) {
			this.drawn.push({ spec, container: this.createBubble(spec) });
		}
	}

	/** A zoom change only changes the scale of every bubble; the roof stays put. */
	setZoom(zoom: number): void {
		this.zoom = zoom;
		for (const { container } of this.drawn) container.setScale(1 / zoom);
	}

	/** The footprint of the nearest bubble under a map point, if any. */
	pick(point: MapPoint, zoom: number): MapFootprint | null {
		for (let index = this.drawn.length - 1; index >= 0; index -= 1) {
			const { spec } = this.drawn[index]!;
			if (isPointOnBubble(point, spec.roofTop, zoom)) return spec.footprint;
		}
		return null;
	}

	destroy(): void {
		this.clear();
	}

	private createBubble(spec: MapBubbleSpec): Phaser.GameObjects.Container {
		const container = this.scene.add.container(spec.roofTop.x, spec.roofTop.y);
		container.setDepth(this.depth + footprintDepth(spec.footprint) / 1000);
		container.setScale(1 / this.zoom);

		const graphics = this.scene.add.graphics();
		this.drawCard(graphics, spec.borderColor);
		container.add(graphics);

		if (this.scene.textures.exists(spec.textureKey)) {
			// Standing pictures add a cropped 'visible' frame, which becomes the default frame.
			// The bubble picture must use the whole texture, not the roof crop.
			const image = this.scene.add.image(0, -MAP_BUBBLE_RISE, spec.textureKey, '__BASE');
			image.setDisplaySize(MAP_BUBBLE_PICTURE_SIZE, MAP_BUBBLE_PICTURE_SIZE);
			container.add(image);
		}
		return container;
	}

	private drawCard(graphics: Phaser.GameObjects.Graphics, borderColor: number): void {
		const left = -MAP_BUBBLE_SIZE / 2;
		const top = -MAP_BUBBLE_RISE - MAP_BUBBLE_SIZE / 2;
		graphics.fillStyle(borderColor, 1);
		graphics.fillRoundedRect(left, top, MAP_BUBBLE_SIZE, MAP_BUBBLE_SIZE, MAP_BUBBLE_RADIUS);
		graphics.fillStyle(MAP_BUBBLE_FILL_COLOR, 1);
		graphics.fillRoundedRect(
			left + MAP_BUBBLE_BORDER,
			top + MAP_BUBBLE_BORDER,
			MAP_BUBBLE_SIZE - MAP_BUBBLE_BORDER * 2,
			MAP_BUBBLE_SIZE - MAP_BUBBLE_BORDER * 2,
			MAP_BUBBLE_RADIUS - MAP_BUBBLE_BORDER
		);
		graphics.fillStyle(borderColor, 1);
		const tailTop = top + MAP_BUBBLE_SIZE - 0.5;
		graphics.fillTriangle(
			-MAP_BUBBLE_TAIL_WIDTH / 2,
			tailTop,
			MAP_BUBBLE_TAIL_WIDTH / 2,
			tailTop,
			0,
			-MAP_BUBBLE_ROOF_GAP
		);
	}

	private clear(): void {
		for (const { container } of this.drawn) {
			container.removeAll(true);
			container.destroy();
		}
		this.drawn = [];
	}
}
