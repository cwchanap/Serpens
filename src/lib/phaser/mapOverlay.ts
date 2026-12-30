/**
 * Shared placement preview, site outlines and activity rings for both angled maps.
 * Nothing in here knows what the tiles or the buildings mean.
 */
import type Phaser from 'phaser';
import { tileToMap } from './mapProjection';
import type { MapFootprint } from './mapProjection';
import { strokeFootprint } from './mapView';

export const PLACEMENT_PREVIEW_VALID_COLOR = 0x6b7e3a;
export const PLACEMENT_PREVIEW_INVALID_COLOR = 0x8e2a1f;
export const PLACEMENT_PREVIEW_ALPHA = 0.45;
// Sites that must sit on a specific resource get a brighter fill and outline.
export const PLACEMENT_PREVIEW_EMPHASIS_COLOR = 0xf2c14e;
export const PLACEMENT_PREVIEW_EMPHASIS_ALPHA = 0.55;
export const PLACEMENT_PREVIEW_EMPHASIS_INVALID_ALPHA = 0.2;
export const OCCUPIED_COLOR = 0x0f766e;
/** Wall-clock lifetime of a one-shot activity pulse, measured on the frame loop clock. */
export const ACTIVITY_PULSE_DURATION_MS = 600;
export const ACTIVITY_RING_COLOR = 0xf5c542;
const ACTIVITY_PICTURE_SIZE = 20;

export interface MapPlacementTile {
	id: string;
	x: number;
	y: number;
}

export interface MapSiteSize {
	width: number;
	height: number;
}

export interface MapPlacementPreview {
	validTileIds: readonly string[];
	invalidTileIds: readonly string[];
	/** Draw valid sites in the highlighted colour, with an outline around each. */
	emphasized?: boolean;
}

export interface MapPlacementGraphics {
	/** Tile fills on a tile layer, in tile units. */
	tiles: Phaser.GameObjects.Graphics;
	/** Site and occupied-building outlines, in map units. */
	outlines: Phaser.GameObjects.Graphics;
}

export interface MapPlacementOptions<T extends MapPlacementTile> {
	/** Footprint size of one site, in tiles. */
	size: MapSiteSize;
	tileById: (tileId: string) => T | undefined;
	tileAt: (x: number, y: number) => T | undefined;
	/** Valid and invalid tile fill alpha. Defaults to `PLACEMENT_PREVIEW_ALPHA`. */
	alpha?: number;
}

/** The footprint that contains a tile, if any. */
export function findFootprintAt(
	footprints: readonly MapFootprint[],
	x: number,
	y: number
): MapFootprint | undefined {
	return footprints.find(
		(footprint) =>
			x >= footprint.x &&
			x < footprint.x + footprint.width &&
			y >= footprint.y &&
			y < footprint.y + footprint.height
	);
}

/** Outlines existing buildings in the teal that marks their footprints. */
export function drawOccupiedOutlines(
	graphics: Phaser.GameObjects.Graphics,
	footprints: readonly MapFootprint[]
): void {
	graphics.lineStyle(3, OCCUPIED_COLOR, 0.95);
	for (const footprint of footprints) strokeFootprint(graphics, footprint, 0.09);
}

export class MapPlacement<T extends MapPlacementTile = MapPlacementTile> {
	private readonly anchors = new Map<string, T>();
	private active = false;

	constructor(private readonly options: MapPlacementOptions<T>) {}

	/**
	 * Clears the previous preview, draws this one and returns its valid anchors.
	 * A null preview clears the preview and its anchors.
	 */
	draw(
		preview: MapPlacementPreview | null,
		graphics: MapPlacementGraphics,
		occupiedFootprints: readonly MapFootprint[] = []
	): readonly T[] {
		graphics.tiles.clear();
		graphics.outlines.clear();
		this.anchors.clear();
		this.active = preview !== null;
		if (!preview) return [];

		const validAnchors = preview.validTileIds.flatMap((id) => this.options.tileById(id) ?? []);
		for (const anchor of validAnchors) this.anchors.set(anchor.id, anchor);
		for (const anchor of validAnchors) {
			for (const { id } of this.getSiteTiles(anchor)) {
				if (!this.anchors.has(id)) this.anchors.set(id, anchor);
			}
		}

		const invalid = new Set<T>();
		for (const anchor of preview.invalidTileIds.flatMap((id) => this.options.tileById(id) ?? [])) {
			for (const tile of this.getSiteTiles(anchor)) invalid.add(tile);
		}
		const valid = new Set(validAnchors.flatMap((anchor) => this.getSiteTiles(anchor)));
		const fill = (tiles: Iterable<T>, color: number, alpha: number) => {
			graphics.tiles.fillStyle(color, alpha);
			for (const { x, y } of tiles) graphics.tiles.fillRect(x + 0.03, y + 0.03, 0.94, 0.94);
		};
		const isEmphasized = Boolean(preview.emphasized);
		const alpha = this.options.alpha ?? PLACEMENT_PREVIEW_ALPHA;
		fill(
			[...invalid].filter((tile) => !valid.has(tile)),
			PLACEMENT_PREVIEW_INVALID_COLOR,
			isEmphasized ? PLACEMENT_PREVIEW_EMPHASIS_INVALID_ALPHA : alpha
		);
		fill(
			[...valid],
			isEmphasized ? PLACEMENT_PREVIEW_EMPHASIS_COLOR : PLACEMENT_PREVIEW_VALID_COLOR,
			isEmphasized ? PLACEMENT_PREVIEW_EMPHASIS_ALPHA : alpha
		);

		if (isEmphasized) {
			graphics.outlines.lineStyle(3, PLACEMENT_PREVIEW_EMPHASIS_COLOR, 0.95);
			for (const anchor of validAnchors) {
				strokeFootprint(graphics.outlines, this.getSiteFootprint(anchor), 0.06);
			}
		}

		drawOccupiedOutlines(graphics.outlines, occupiedFootprints);
		return validAnchors;
	}

	/** The footprint of one site anchored at a tile. */
	getSiteFootprint(anchor: { x: number; y: number }): MapFootprint {
		return { x: anchor.x, y: anchor.y, ...this.options.size };
	}

	/** What a click on free ground would use: the building site while placing, or the tile. */
	getClickFootprint(x: number, y: number): MapFootprint {
		const tile = this.options.tileAt(x, y);
		return this.active && tile
			? this.getSiteFootprint(this.anchors.get(tile.id) ?? tile)
			: { x, y, width: 1, height: 1 };
	}

	private getSiteTiles(anchor: T): T[] {
		const tiles: T[] = [];
		for (let dy = 0; dy < this.options.size.height; dy += 1) {
			for (let dx = 0; dx < this.options.size.width; dx += 1) {
				const tile = this.options.tileAt(anchor.x + dx, anchor.y + dy);
				if (tile) tiles.push(tile);
			}
		}
		return tiles;
	}
}

export interface MapActivityTarget {
	id: string;
	footprint: MapFootprint;
}

export interface MapActivityPulse {
	/** Frame time of the last frame before the pulse started, if any. */
	startTime?: number;
	/** Optional picture texture drawn on the footprint's right corner. */
	pictureKey?: string;
}

export interface MapActivityRingsOptions {
	scene: Phaser.Scene;
	/** Depth of the optional pulse picture. */
	pictureDepth: number;
}

interface ActivityPulse extends MapActivityPulse {
	image?: Phaser.GameObjects.Image;
}

export class MapActivityRings {
	private readonly pulses = new Map<string, ActivityPulse>();
	private reducedMotion = false;

	constructor(private readonly options: MapActivityRingsOptions) {}

	setReducedMotion(reduced: boolean): void {
		this.reducedMotion = reduced;
	}

	/** Starts a pulse unless that target is still pulsing. */
	start(entityId: string, pulse: MapActivityPulse = {}): void {
		if (this.pulses.has(entityId)) return;
		this.pulses.set(entityId, { ...pulse });
	}

	/**
	 * Draws one ring per pulse whose target is present, with its optional picture.
	 * A pulse that has drawn its picture ends with its target; one still waiting keeps waiting.
	 */
	draw(
		graphics: Phaser.GameObjects.Graphics,
		targets: readonly MapActivityTarget[],
		time: number
	): void {
		for (const [entityId, pulse] of this.pulses) {
			pulse.startTime ??= time;
			const elapsed = time - pulse.startTime;

			if (elapsed >= ACTIVITY_PULSE_DURATION_MS) {
				pulse.image?.destroy();
				this.pulses.delete(entityId);
				continue;
			}

			const target = targets.find((candidate) => candidate.id === entityId);
			if (!target) {
				if (pulse.image) {
					pulse.image.destroy();
					this.pulses.delete(entityId);
				}
				continue;
			}

			// The ring starts just outside the footprint and spreads while it fades.
			// Reduced motion holds the first-frame ring and picture still for the whole lifetime.
			const progress = this.reducedMotion ? 0 : elapsed / ACTIVITY_PULSE_DURATION_MS;
			graphics.lineStyle(3, ACTIVITY_RING_COLOR, 0.9 * (1 - progress));
			strokeFootprint(graphics, target.footprint, -(0.1 + 0.16 * progress));

			if (pulse.pictureKey) {
				if (!pulse.image && this.options.scene.textures.exists(pulse.pictureKey)) {
					const corner = tileToMap(target.footprint.x + target.footprint.width, target.footprint.y);
					pulse.image = this.options.scene.add
						.image(corner.x, corner.y, pulse.pictureKey)
						.setDisplaySize(ACTIVITY_PICTURE_SIZE, ACTIVITY_PICTURE_SIZE)
						.setDepth(this.options.pictureDepth);
				}
				pulse.image?.setAlpha(1 - progress);
			}
		}
	}

	clear(): void {
		for (const pulse of this.pulses.values()) pulse.image?.destroy();
		this.pulses.clear();
	}
}
