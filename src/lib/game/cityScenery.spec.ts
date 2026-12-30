import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CITY_SCENERY_ART, CITY_SCENERY_ART_LIST, STORE_ART_LIST } from '$lib/assets/gameArt';
import {
	footprintDepth,
	footprintFrontCorner,
	MAP_TILE_HEIGHT,
	MAP_TILE_WIDTH,
	tileCenter
} from '$lib/phaser/mapProjection';
import {
	DEFAULT_RETAIL_CITY_HEIGHT,
	DEFAULT_RETAIL_CITY_WIDTH,
	generateCity,
	getTileById,
	isTileBuildable
} from './city';
import {
	CITY_SCENERY_KINDS,
	RIVAL_MARKER_RADIUS,
	clearCityScenery,
	layoutCityScenery
} from './cityScenery';
import type { CitySceneryKind, CitySceneryMap, CitySceneryPiece } from './cityScenery';
import { createCityMapSnapshot } from './mapRender';
import { openStoreAtTile } from './placement';
import { createRetailPlacementPreview } from './placementPreview';
import { createNewGame } from './state';
import type { City, CityTile, GameState, NeighborhoodId } from './types';

const require = createRequire(import.meta.url);
const { PNG } = require('pngjs') as {
	PNG: {
		sync: {
			read(buffer: Buffer): { width: number; height: number; data: Uint8Array };
		};
	};
};

const STARTER_CITY = generateCity({
	id: 'harbor-city',
	name: 'Harbor City',
	width: DEFAULT_RETAIL_CITY_WIDTH,
	height: DEFAULT_RETAIL_CITY_HEIGHT,
	seed: 12
});

function sceneryMapFromCity(city: City): CitySceneryMap {
	return { cityId: city.id, width: city.width, height: city.height, tiles: city.tiles };
}

const STARTER_SCENERY = sceneryMapFromCity(STARTER_CITY);

const SCENERY_PAINTED_SCALE = 0.5;
const STORE_PICTURE_WIDTH_SHARE = 0.98;
const VISIBLE_ALPHA = 40;

const MARKER_RADIUS_X = RIVAL_MARKER_RADIUS * (MAP_TILE_WIDTH / Math.SQRT2);
const MARKER_RADIUS_Y = MARKER_RADIUS_X * (MAP_TILE_HEIGHT / MAP_TILE_WIDTH);

function coordinateKey(x: number, y: number): string {
	return `${x},${y}`;
}

function pieceTileKeys(piece: CitySceneryPiece): string[] {
	const keys: string[] = [];
	for (let dy = 0; dy < piece.size; dy += 1) {
		for (let dx = 0; dx < piece.size; dx += 1) {
			keys.push(coordinateKey(piece.x + dx, piece.y + dy));
		}
	}
	return keys;
}

function footprintKeys(x: number, y: number, width: number, height: number): Set<string> {
	const keys = new Set<string>();
	for (let dy = 0; dy < height; dy += 1) {
		for (let dx = 0; dx < width; dx += 1) {
			keys.add(coordinateKey(x + dx, y + dy));
		}
	}
	return keys;
}

function frontRowKeys(
	x: number,
	y: number,
	width: number,
	height: number,
	rows: number
): Set<string> {
	const keys = new Set<string>();
	const lastX = x + width - 1;
	const lastY = y + height - 1;
	for (let row = 1; row <= rows; row += 1) {
		for (let dy = -(height - 1); dy <= row; dy += 1) {
			keys.add(coordinateKey(lastX + row, lastY + dy));
		}
		for (let dx = -(width - 1); dx <= row; dx += 1) {
			keys.add(coordinateKey(lastX + dx, lastY + row));
		}
	}
	return keys;
}

function canHoldScenery(tile: CityTile): boolean {
	return (
		!tile.locked &&
		tile.feature === null &&
		tile.neighborhood !== 'transit' &&
		tile.terrain !== 'transit'
	);
}

function storeSites(city: City): CityTile[] {
	const preview = createRetailPlacementPreview({
		game: null,
		city,
		archetypeId: 'convenience'
	});
	return preview.validTileIds.map((tileId) => getTileById(city, tileId)!);
}

function rivalSites(city: City): CityTile[] {
	return city.tiles.filter(isTileBuildable);
}

function blockersFromGame(
	game: GameState,
	city: City
): {
	stores: { x: number; y: number }[];
	rivals: { x: number; y: number }[];
} {
	return {
		stores: game.stores
			.filter((store) => store.cityId === city.id)
			.map((store) => ({ x: store.mapX, y: store.mapY })),
		rivals: game.competitors
			.filter((competitor) => competitor.cityId === city.id && competitor.status === 'active')
			.map((competitor) => ({ x: competitor.location.x, y: competitor.location.y }))
	};
}

interface Picture {
	width: number;
	height: number;
	visible: Uint8Array;
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const pictureCache = new Map<string, Picture>();

function staticPath(assetPath: string): string {
	return join(process.cwd(), 'static', assetPath.replace(/^\//, ''));
}

function loadPicture(assetPath: string): Picture {
	const cached = pictureCache.get(assetPath);
	if (cached) return cached;
	const png = PNG.sync.read(readFileSync(staticPath(assetPath)));
	const visible = new Uint8Array(png.width * png.height);
	let left = png.width;
	let top = png.height;
	let right = 0;
	let bottom = 0;
	for (let y = 0; y < png.height; y += 1) {
		for (let x = 0; x < png.width; x += 1) {
			if (png.data[(y * png.width + x) * 4 + 3]! <= VISIBLE_ALPHA) continue;
			visible[y * png.width + x] = 1;
			left = Math.min(left, x);
			top = Math.min(top, y);
			right = Math.max(right, x + 1);
			bottom = Math.max(bottom, y + 1);
		}
	}
	const picture = { width: png.width, height: png.height, visible, left, top, right, bottom };
	pictureCache.set(assetPath, picture);
	return picture;
}

function makePicture(
	width: number,
	height: number,
	opaquePixels: readonly [number, number][]
): Picture {
	const visible = new Uint8Array(width * height);
	let left = width;
	let top = height;
	let right = 0;
	let bottom = 0;
	for (const [x, y] of opaquePixels) {
		visible[y * width + x] = 1;
		left = Math.min(left, x);
		top = Math.min(top, y);
		right = Math.max(right, x + 1);
		bottom = Math.max(bottom, y + 1);
	}
	return { width, height, visible, left, top, right, bottom };
}

interface PictureRect {
	left: number;
	top: number;
	right: number;
	bottom: number;
	scale: number;
}

function sceneryRect(piece: CitySceneryPiece, picture: Picture): PictureRect {
	const front = footprintFrontCorner({
		x: piece.x,
		y: piece.y,
		width: piece.size,
		height: piece.size
	});
	const width = picture.width * SCENERY_PAINTED_SCALE;
	const height = picture.height * SCENERY_PAINTED_SCALE;
	return {
		left: front.x - width / 2,
		top: front.y - height,
		right: front.x + width / 2,
		bottom: front.y,
		scale: SCENERY_PAINTED_SCALE
	};
}

interface RenderedPiece {
	piece: CitySceneryPiece;
	picture: Picture;
	rect: PictureRect;
	tileKeys: string[];
	depth: number;
}

function renderPieces(pieces: readonly CitySceneryPiece[]): {
	rendered: RenderedPiece[];
	byPiece: Map<CitySceneryPiece, RenderedPiece>;
} {
	const rendered = pieces.map((piece) => {
		const paths = CITY_SCENERY_ART[piece.kind];
		const path = paths[piece.variant % paths.length]!;
		return {
			piece,
			picture: loadPicture(path),
			rect: sceneryRect(piece, loadPicture(path)),
			tileKeys: pieceTileKeys(piece),
			depth: footprintDepth({ x: piece.x, y: piece.y, width: piece.size, height: piece.size })
		};
	});
	return { rendered, byPiece: new Map(rendered.map((item) => [item.piece, item])) };
}

function renderedPieceCoversMarker(tile: CityTile, item: RenderedPiece): boolean {
	const center = tileCenter(tile.x, tile.y);
	const minX = center.x - MARKER_RADIUS_X;
	const maxX = center.x + MARKER_RADIUS_X;
	const minY = center.y - MARKER_RADIUS_Y;
	const maxY = center.y + MARKER_RADIUS_Y;
	const { rect, picture } = item;
	if (rect.right <= minX || rect.left >= maxX || rect.bottom <= minY || rect.top >= maxY) {
		return false;
	}

	// Every opaque source pixel is a `rect.scale` square on the map; test its exact
	// overlap with the marker ellipse so no source row or column is skipped.
	const intersectMinX = Math.max(minX, rect.left);
	const intersectMaxX = Math.min(maxX, rect.right);
	const intersectMinY = Math.max(minY, rect.top);
	const intersectMaxY = Math.min(maxY, rect.bottom);
	const startSx = Math.max(0, Math.floor((intersectMinX - rect.left) / rect.scale));
	const endSx = Math.min(picture.width - 1, Math.ceil((intersectMaxX - rect.left) / rect.scale));
	const startSy = Math.max(0, Math.floor((intersectMinY - rect.top) / rect.scale));
	const endSy = Math.min(picture.height - 1, Math.ceil((intersectMaxY - rect.top) / rect.scale));

	for (let sy = startSy; sy <= endSy; sy += 1) {
		for (let sx = startSx; sx <= endSx; sx += 1) {
			if (picture.visible[sy * picture.width + sx] !== 1) continue;
			const pixelLeft = rect.left + sx * rect.scale;
			const pixelTop = rect.top + sy * rect.scale;
			const nearestX = Math.min(Math.max(center.x, pixelLeft), pixelLeft + rect.scale);
			const nearestY = Math.min(Math.max(center.y, pixelTop), pixelTop + rect.scale);
			const dx = (center.x - nearestX) / MARKER_RADIUS_X;
			const dy = (center.y - nearestY) / MARKER_RADIUS_Y;
			if (dx * dx + dy * dy <= 1) return true;
		}
	}
	return false;
}

function pieceCoversMarker(
	tile: CityTile,
	pieces: readonly CitySceneryPiece[],
	byPiece: ReadonlyMap<CitySceneryPiece, RenderedPiece>
): boolean {
	for (const piece of pieces) {
		const item = byPiece.get(piece);
		if (item && renderedPieceCoversMarker(tile, item)) return true;
	}
	return false;
}

function keepForRivalRows(
	basePieces: readonly CitySceneryPiece[],
	tile: CityTile,
	rows: number
): CitySceneryPiece[] {
	const own = coordinateKey(tile.x, tile.y);
	const front = frontRowKeys(tile.x, tile.y, 1, 1, rows);
	return basePieces.filter(
		(piece) => !pieceTileKeys(piece).some((key) => key === own || front.has(key))
	);
}

interface StorefrontProbe {
	picture: Picture;
	scale: number;
	localLeft: number;
	localTop: number;
	gridX0: number;
	gridY0: number;
	gridWidth: number;
	gridHeight: number;
	visibleGridIndices: number[];
}

function createStorefrontProbe(picture: Picture): StorefrontProbe {
	const footprintWidth = 2 * MAP_TILE_WIDTH;
	const scale = (footprintWidth * STORE_PICTURE_WIDTH_SHARE) / (picture.right - picture.left);
	const visibleWidth = (picture.right - picture.left) * scale;
	const visibleHeight = (picture.bottom - picture.top) * scale;
	const localLeft = -visibleWidth / 2;
	const localTop = -visibleHeight;
	const gridX0 = Math.floor(localLeft);
	const gridY0 = Math.floor(localTop);
	const gridWidth = Math.ceil(visibleWidth);
	const gridHeight = Math.ceil(visibleHeight);
	const visibleGridIndices: number[] = [];
	const midX = (picture.left + picture.right) / 2;
	for (let gy = 0; gy < gridHeight; gy += 1) {
		for (let gx = 0; gx < gridWidth; gx += 1) {
			const mapX = gridX0 + gx + 0.5;
			const mapY = gridY0 + gy + 0.5;
			const pictureX = Math.floor(midX + mapX / scale);
			const pictureY = Math.floor(picture.bottom + mapY / scale);
			if (
				pictureX >= picture.left &&
				pictureX < picture.right &&
				pictureY >= picture.top &&
				pictureY < picture.bottom &&
				picture.visible[pictureY * picture.width + pictureX] === 1
			) {
				visibleGridIndices.push(gy * gridWidth + gx);
			}
		}
	}
	return {
		picture,
		scale,
		localLeft,
		localTop,
		gridX0,
		gridY0,
		gridWidth,
		gridHeight,
		visibleGridIndices
	};
}

function worstStoreVisibility(
	probe: StorefrontProbe,
	basePieces: readonly CitySceneryPiece[],
	byPiece: ReadonlyMap<CitySceneryPiece, RenderedPiece>,
	sites: readonly CityTile[]
): number {
	const marked = new Int32Array(probe.gridWidth * probe.gridHeight);
	let stamp = 0;
	let worst = 1;
	for (const tile of sites) {
		stamp += 1;
		const cleared = clearCityScenery(basePieces, {
			stores: [{ x: tile.x, y: tile.y }]
		});
		const front = footprintFrontCorner({ x: tile.x, y: tile.y, width: 2, height: 2 });
		const storeDepth = footprintDepth({ x: tile.x, y: tile.y, width: 2, height: 2 });
		const gridStartX = front.x + probe.gridX0;
		const gridStartY = front.y + probe.gridY0;
		const gridEndX = gridStartX + probe.gridWidth;
		const gridEndY = gridStartY + probe.gridHeight;

		for (const piece of cleared) {
			const item = byPiece.get(piece);
			if (!item || item.depth <= storeDepth) continue;
			const { rect, picture } = item;
			const startX = Math.max(gridStartX, Math.floor(rect.left));
			const startY = Math.max(gridStartY, Math.floor(rect.top));
			const endX = Math.min(gridEndX, Math.ceil(rect.right));
			const endY = Math.min(gridEndY, Math.ceil(rect.bottom));
			if (startX >= endX || startY >= endY) continue;

			for (let py = startY; py < endY; py += 1) {
				const my = py + 0.5;
				const pictureY = Math.floor((my - rect.top) / rect.scale);
				if (pictureY < 0 || pictureY >= picture.height) continue;
				for (let px = startX; px < endX; px += 1) {
					const mx = px + 0.5;
					const pictureX = Math.floor((mx - rect.left) / rect.scale);
					if (pictureX < 0 || pictureX >= picture.width) continue;
					if (picture.visible[pictureY * picture.width + pictureX] !== 1) continue;
					const gx = px - gridStartX;
					const gy = py - gridStartY;
					marked[gy * probe.gridWidth + gx] = stamp;
				}
			}
		}

		let covered = 0;
		for (const index of probe.visibleGridIndices) {
			if (marked[index] === stamp) covered += 1;
		}
		const visibleFraction = 1 - covered / probe.visibleGridIndices.length;
		if (visibleFraction < worst) worst = visibleFraction;
	}
	return worst;
}

const DISTRICT_ALLOWED_KINDS: Readonly<
	Partial<Record<NeighborhoodId, readonly CitySceneryKind[]>>
> = {
	downtown: ['downtown-large', 'downtown-small', 'tree'],
	mall: ['mall-large', 'mall-small', 'tree'],
	campus: ['campus-large', 'campus-small', 'tree'],
	residential: ['home', 'tree'],
	suburb: ['home', 'tree'],
	parkEdge: ['tree']
};

describe('city scenery layout', () => {
	test('lays out the same city deterministically with a fixed count between 800 and 1,100', () => {
		const pieces = layoutCityScenery(STARTER_SCENERY);
		expect(layoutCityScenery(STARTER_SCENERY)).toEqual(pieces);
		expect(pieces).toHaveLength(1015);
		expect(pieces.length).toBeGreaterThanOrEqual(800);
		expect(pieces.length).toBeLessThanOrEqual(1100);
	});

	test('accepts a CityMapSnapshot directly', () => {
		const game = createNewGame('convenience', 12);
		const snapshot = createCityMapSnapshot(game, null);
		expect(snapshot.tiles.every((tile) => !('cityId' in tile))).toBe(true);
		expect(layoutCityScenery(snapshot)).toEqual(layoutCityScenery(STARTER_SCENERY));
	});

	test('keeps pieces off roads, rivers, transit and locked tiles without overlaps, with large pieces in one district', () => {
		const pieces = layoutCityScenery(STARTER_SCENERY);
		const tilesByCoordinate = new Map(
			STARTER_CITY.tiles.map((tile) => [coordinateKey(tile.x, tile.y), tile])
		);
		const occupied = new Set<string>();
		const violations: string[] = [];

		for (const piece of pieces) {
			if (!Number.isInteger(piece.variant) || piece.variant < 0) {
				violations.push(`bad variant for ${piece.kind} at ${piece.x},${piece.y}`);
			}
			const tiles = pieceTileKeys(piece).map((key) => tilesByCoordinate.get(key));
			if (tiles.some((tile) => !tile || !canHoldScenery(tile))) {
				violations.push(`${piece.kind} at ${piece.x},${piece.y} stands on a blocked tile`);
				continue;
			}
			for (const tile of tiles) {
				const key = coordinateKey(tile!.x, tile!.y);
				if (occupied.has(key)) violations.push(`tile ${key} is shared`);
				occupied.add(key);
			}
			if (piece.size === 2) {
				if (!piece.kind.endsWith('-large')) violations.push(`${piece.kind} should not be large`);
				if (new Set(tiles.map((tile) => tile!.neighborhood)).size !== 1) {
					violations.push(`large piece at ${piece.x},${piece.y} spans districts`);
				}
			} else if (piece.kind.endsWith('-large')) {
				violations.push(`${piece.kind} should be size 2`);
			}
		}

		expect(violations).toEqual([]);
	});

	test('gives two retail cities different skylines', () => {
		const otherCity = generateCity({
			id: 'campus-junction',
			name: 'Campus Junction',
			width: DEFAULT_RETAIL_CITY_WIDTH,
			height: DEFAULT_RETAIL_CITY_HEIGHT,
			seed: 12
		});
		const harborPieces = layoutCityScenery(STARTER_SCENERY);
		const campusPieces = layoutCityScenery(sceneryMapFromCity(otherCity));
		expect(campusPieces.length).toBeGreaterThan(0);
		expect(campusPieces).not.toEqual(harborPieces);
	});

	test('gives each district only its own kinds and suburbs fewer houses per scenery tile than residential areas', () => {
		const pieces = layoutCityScenery(STARTER_SCENERY);
		const tilesByCoordinate = new Map(
			STARTER_CITY.tiles.map((tile) => [coordinateKey(tile.x, tile.y), tile])
		);
		const districtOfPiece = (piece: CitySceneryPiece): NeighborhoodId =>
			tilesByCoordinate.get(coordinateKey(piece.x, piece.y))!.neighborhood;

		for (const piece of pieces) {
			const allowed = DISTRICT_ALLOWED_KINDS[districtOfPiece(piece)] ?? [];
			expect(allowed, `${piece.kind} in ${districtOfPiece(piece)}`).toContain(piece.kind);
		}
		for (const kind of CITY_SCENERY_KINDS) {
			expect(
				pieces.some((piece) => piece.kind === kind),
				kind
			).toBe(true);
		}

		const eligibleSceneryTiles = (district: NeighborhoodId) =>
			STARTER_CITY.tiles.filter((tile) => tile.neighborhood === district && canHoldScenery(tile))
				.length;
		const homesIn = (district: NeighborhoodId) =>
			pieces.filter((piece) => piece.kind === 'home' && districtOfPiece(piece) === district).length;
		const residentialDensity = homesIn('residential') / eligibleSceneryTiles('residential');
		const suburbDensity = homesIn('suburb') / eligibleSceneryTiles('suburb');

		expect(residentialDensity).toBeGreaterThan(0);
		expect(suburbDensity).toBeGreaterThan(0);
		expect(suburbDensity).toBeLessThan(residentialDensity);
	});
});

describe('city scenery clearance', () => {
	test('clears every valid store site and its building fronts, including sites touching transit', () => {
		const basePieces = layoutCityScenery(STARTER_SCENERY);
		const sites = storeSites(STARTER_CITY);
		expect(sites).toHaveLength(1440);
		const sitesTouchingTransit = sites.filter((tile) =>
			[...footprintKeys(tile.x, tile.y, 2, 2)].some((key) => {
				const [x, y] = key.split(',').map(Number);
				return (
					STARTER_CITY.tiles.find((candidate) => candidate.x === x && candidate.y === y)
						?.terrain === 'transit'
				);
			})
		);
		expect(sitesTouchingTransit).toHaveLength(47);

		const violations: string[] = [];
		let transitRemoved = 0;
		for (const site of sites) {
			const own = footprintKeys(site.x, site.y, 2, 2);
			const front = frontRowKeys(site.x, site.y, 2, 2, 2);
			const cleared = clearCityScenery(basePieces, { stores: [{ x: site.x, y: site.y }] });
			if (sitesTouchingTransit.includes(site)) {
				transitRemoved += basePieces.length - cleared.length;
			}
			for (const piece of cleared) {
				const keys = pieceTileKeys(piece);
				if (keys.some((key) => own.has(key))) {
					violations.push(`${piece.kind} at ${piece.x},${piece.y} on store ${site.id}`);
				}
				if (piece.kind !== 'tree' && keys.some((key) => front.has(key))) {
					violations.push(`${piece.kind} at ${piece.x},${piece.y} in front of ${site.id}`);
				}
			}
		}
		expect(violations).toEqual([]);
		expect(transitRemoved).toBeGreaterThan(0);

		const transitAnchor = STARTER_CITY.tiles.find(
			(tile) => tile.terrain === 'transit' && isTileBuildable(tile)
		);
		expect(transitAnchor).toBeDefined();
		const transitCleared = clearCityScenery(basePieces, {
			stores: [{ x: transitAnchor!.x, y: transitAnchor!.y }]
		});
		const transitOwn = footprintKeys(transitAnchor!.x, transitAnchor!.y, 2, 2);
		const transitFront = frontRowKeys(transitAnchor!.x, transitAnchor!.y, 2, 2, 2);
		expect(
			transitCleared.some((piece) => {
				const keys = pieceTileKeys(piece);
				return (
					keys.some((key) => transitOwn.has(key)) ||
					(piece.kind !== 'tree' && keys.some((key) => transitFront.has(key)))
				);
			})
		).toBe(false);
	});

	test('clears every buildable rival tile and its three front rows, including transit tiles', () => {
		const basePieces = layoutCityScenery(STARTER_SCENERY);
		const sites = rivalSites(STARTER_CITY);
		expect(sites).toHaveLength(1967);
		expect(sites.filter((tile) => tile.terrain === 'transit')).toHaveLength(52);

		const violations: string[] = [];
		let transitRemoved = 0;
		for (const site of sites) {
			const own = new Set([coordinateKey(site.x, site.y)]);
			const front = frontRowKeys(site.x, site.y, 1, 1, 3);
			const cleared = clearCityScenery(basePieces, {
				rivals: [{ x: site.x, y: site.y }]
			});
			if (site.terrain === 'transit') {
				transitRemoved += basePieces.length - cleared.length;
			}
			for (const piece of cleared) {
				if (pieceTileKeys(piece).some((key) => own.has(key) || front.has(key))) {
					violations.push(`${piece.kind} at ${piece.x},${piece.y} around rival ${site.id}`);
				}
			}
		}
		expect(violations).toEqual([]);
		expect(transitRemoved).toBeGreaterThan(0);
	});

	test('opening a store only removes pieces and leaves every other piece unchanged', () => {
		const game = createNewGame('convenience', 12);
		const city = game.cities[0]!;
		const basePieces = layoutCityScenery(sceneryMapFromCity(city));
		const before = clearCityScenery(basePieces, blockersFromGame(game, city));
		const preview = createRetailPlacementPreview({
			game,
			city,
			archetypeId: 'convenience'
		});
		const site = preview.validTileIds
			.map((tileId) => getTileById(city, tileId)!)
			.find((tile) => {
				const own = footprintKeys(tile.x, tile.y, 2, 2);
				const front = frontRowKeys(tile.x, tile.y, 2, 2, 2);
				return basePieces.some((piece) =>
					pieceTileKeys(piece).some(
						(key) => own.has(key) || (piece.kind !== 'tree' && front.has(key))
					)
				);
			});
		expect(site).toBeDefined();

		const opened = openStoreAtTile(game, { tileId: site!.id, archetypeId: 'convenience' });
		expect(opened.stores).toHaveLength(game.stores.length + 1);
		expect(opened.stores.at(-1)?.tileId).toBe(site!.id);
		expect(layoutCityScenery(sceneryMapFromCity(city))).toEqual(basePieces);

		const after = clearCityScenery(basePieces, blockersFromGame(opened, city));
		const expectedAfter = clearCityScenery(before, {
			stores: [{ x: site!.x, y: site!.y }]
		});
		expect(after).toEqual(expectedAfter);
		expect(after.length).toBeLessThan(before.length);
		const beforeSet = new Set(before);
		expect(after.every((piece) => beforeSet.has(piece))).toBe(true);
		const afterSet = new Set(after);
		expect(after).toEqual(before.filter((piece) => afterSet.has(piece)));
	});
});

describe('city scenery with real pictures', () => {
	test('marker occlusion check catches a single opaque source pixel in a previously skipped column', () => {
		const tile = rivalSites(STARTER_CITY)[0]!;
		const sourceX = 64;
		const sourceY = 96;
		const picture = makePicture(128, 128, [[sourceX, sourceY]]);
		const piece: CitySceneryPiece = {
			kind: 'tree',
			x: tile.x,
			y: tile.y,
			size: 1,
			variant: 0
		};
		const item: RenderedPiece = {
			piece,
			picture,
			rect: sceneryRect(piece, picture),
			tileKeys: pieceTileKeys(piece),
			depth: footprintDepth({ x: piece.x, y: piece.y, width: 1, height: 1 })
		};

		// Map-pixel-centre sampling skipped every other source column/row for this
		// alignment; a single opaque source pixel in this column must still be found.
		const pixelLeft = item.rect.left + sourceX * item.rect.scale;
		const pixelTop = item.rect.top + sourceY * item.rect.scale;
		const sampledSourceColumns = new Set<number>();
		for (let px = Math.floor(pixelLeft - 2); px <= Math.ceil(pixelLeft + 2); px += 1) {
			const mapX = px + 0.5;
			if (mapX > item.rect.left && mapX < item.rect.right) {
				sampledSourceColumns.add(Math.floor((mapX - item.rect.left) / item.rect.scale));
			}
		}
		expect(sampledSourceColumns.has(sourceX)).toBe(false);
		const sampledSourceRows = new Set<number>();
		for (let py = Math.floor(pixelTop - 2); py <= Math.ceil(pixelTop + 2); py += 1) {
			const mapY = py + 0.5;
			if (mapY > item.rect.top && mapY < item.rect.bottom) {
				sampledSourceRows.add(Math.floor((mapY - item.rect.top) / item.rect.scale));
			}
		}
		expect(sampledSourceRows.has(sourceY)).toBe(false);
		expect(pieceCoversMarker(tile, [piece], new Map([[piece, item]]))).toBe(true);
	});

	test('keeps every part of a rival marker visible with three clear rows and fails with two rows', () => {
		const basePieces = layoutCityScenery(STARTER_SCENERY);
		const { byPiece } = renderPieces(basePieces);
		const usedPicturePaths = new Set(
			basePieces.map((piece) => {
				const paths = CITY_SCENERY_ART[piece.kind];
				return paths[piece.variant % paths.length]!;
			})
		);
		expect([...usedPicturePaths].sort()).toEqual([...CITY_SCENERY_ART_LIST].sort());
		const sites = rivalSites(STARTER_CITY);
		expect(sites).toHaveLength(1967);

		const hiddenWithThreeRows = sites.filter((tile) => {
			const cleared = clearCityScenery(basePieces, {
				rivals: [{ x: tile.x, y: tile.y }]
			});
			return pieceCoversMarker(tile, cleared, byPiece);
		});
		expect(hiddenWithThreeRows.map((tile) => tile.id)).toEqual([]);

		const hiddenWithTwoRows = sites.some((tile) =>
			pieceCoversMarker(tile, keepForRivalRows(basePieces, tile, 2), byPiece)
		);
		expect(hiddenWithTwoRows).toBe(true);
	}, 30_000);

	test('keeps at least 70% of each of the four storefronts visible on every valid store site', () => {
		expect(STORE_ART_LIST).toHaveLength(4);
		const basePieces = layoutCityScenery(STARTER_SCENERY);
		const { byPiece } = renderPieces(basePieces);
		const sites = storeSites(STARTER_CITY);
		expect(sites).toHaveLength(1440);

		for (const storefront of STORE_ART_LIST) {
			const probe = createStorefrontProbe(loadPicture(storefront.path));
			const worstVisibility = worstStoreVisibility(probe, basePieces, byPiece, sites);
			expect(worstVisibility, storefront.path).toBeGreaterThanOrEqual(0.7);
		}
	}, 30_000);
});
