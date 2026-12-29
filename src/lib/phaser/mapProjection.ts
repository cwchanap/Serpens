/**
 * Tile maths of the angled (2:1 isometric) maps. Pure numbers, so the map view, unit tests and
 * E2E tests share one conversion.
 *
 * Map pixels start at the top corner of tile 0,0. Tile x runs to the lower right and tile y to
 * the lower left, so the left half of a map has negative x.
 */

export interface MapPoint {
	x: number;
	y: number;
}

/** A block of tiles, in tile units. */
export interface MapFootprint {
	x: number;
	y: number;
	width: number;
	height: number;
}

export const MAP_TILE_WIDTH = 64;
export const MAP_TILE_HEIGHT = 32;

const HALF_WIDTH = MAP_TILE_WIDTH / 2;
const HALF_HEIGHT = MAP_TILE_HEIGHT / 2;

export function tileToMap(tileX: number, tileY: number): MapPoint {
	return { x: (tileX - tileY) * HALF_WIDTH, y: (tileX + tileY) * HALF_HEIGHT };
}

/** Fractional tile position. Floor both numbers to get the tile. */
export function mapToTile(mapX: number, mapY: number): MapPoint {
	const across = mapX / HALF_WIDTH;
	const down = mapY / HALF_HEIGHT;
	return { x: (down + across) / 2, y: (down - across) / 2 };
}

export function tileCenter(tileX: number, tileY: number): MapPoint {
	return tileToMap(tileX + 0.5, tileY + 0.5);
}

export function footprintCenter({ x, y, width, height }: MapFootprint): MapPoint {
	return tileToMap(x + width / 2, y + height / 2);
}

/** The corner nearest the viewer, where a standing picture has its lowest edge. */
export function footprintFrontCorner({ x, y, width, height }: MapFootprint): MapPoint {
	return tileToMap(x + width, y + height);
}

/** Back, right, front and left corner. The inset is in tiles, and a negative one grows the shape. */
export function footprintOutline(
	{ x, y, width, height }: MapFootprint,
	inset = 0
): [MapPoint, MapPoint, MapPoint, MapPoint] {
	const left = x + inset;
	const top = y + inset;
	const right = x + width - inset;
	const bottom = y + height - inset;
	return [
		tileToMap(left, top),
		tileToMap(right, top),
		tileToMap(right, bottom),
		tileToMap(left, bottom)
	];
}

/** Sort key for standing things: a larger one is nearer the viewer. */
export function footprintDepth({ x, y, width, height }: MapFootprint): number {
	return x + width / 2 + y + height / 2;
}

/** The nearest point over a map of this many tiles. */
export function clampToMap(point: MapPoint, mapWidth: number, mapHeight: number): MapPoint {
	const tile = mapToTile(point.x, point.y);
	return tileToMap(
		Math.min(Math.max(tile.x, 0), mapWidth),
		Math.min(Math.max(tile.y, 0), mapHeight)
	);
}

/** The rectangle around the whole diamond of a map. */
export function getMapBounds(mapWidth: number, mapHeight: number): MapFootprint {
	return {
		x: -mapHeight * HALF_WIDTH,
		y: 0,
		width: (mapWidth + mapHeight) * HALF_WIDTH,
		height: (mapWidth + mapHeight) * HALF_HEIGHT
	};
}
