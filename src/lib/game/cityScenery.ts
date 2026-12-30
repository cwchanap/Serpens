import { RETAIL_STORE_FOOTPRINT_HEIGHT, RETAIL_STORE_FOOTPRINT_WIDTH } from './storeFootprint';
import type { CityTileFeature, NeighborhoodId, TerrainId } from './types';

export const CITY_SCENERY_KINDS = Object.freeze([
	'downtown-large',
	'downtown-small',
	'mall-large',
	'mall-small',
	'campus-large',
	'campus-small',
	'home',
	'tree'
] as const);

export type CitySceneryKind = (typeof CITY_SCENERY_KINDS)[number];

/** Side of a piece's square footprint, in tiles. */
export type CityScenerySize = 1 | 2;

export interface CitySceneryPiece {
	kind: CitySceneryKind;
	x: number;
	y: number;
	size: CityScenerySize;
	/** Stable hash-derived number; the scene takes it modulo the kind's picture count. */
	variant: number;
}

export interface CitySceneryTile {
	x: number;
	y: number;
	neighborhood: NeighborhoodId;
	terrain: TerrainId;
	feature: CityTileFeature;
	locked: boolean;
}

/** Structural city input: a `CityMapSnapshot` satisfies this directly. */
export interface CitySceneryMap {
	cityId: string;
	width: number;
	height: number;
	tiles: readonly CitySceneryTile[];
}

export interface CitySceneryPoint {
	x: number;
	y: number;
}

export interface CitySceneryBlockers {
	stores?: readonly CitySceneryPoint[];
	rivals?: readonly CitySceneryPoint[];
}

/** Radius of a rival's flat ground marker, in tile units on the ground layer (half a tile across). */
export const RIVAL_MARKER_RADIUS = 0.25;

const SCENERY_HASH_SALT = 'scenery';
const STORE_FRONT_ROWS = 2;
const RIVAL_FRONT_ROWS = 3;

interface SceneryKindShare {
	kind: CitySceneryKind;
	share: number;
}

interface DistrictSceneryRule {
	large?: SceneryKindShare;
	small?: SceneryKindShare;
	tree: number;
}

const DISTRICT_SCENERY_RULES: Readonly<Partial<Record<NeighborhoodId, DistrictSceneryRule>>> =
	Object.freeze({
		downtown: Object.freeze({
			large: Object.freeze({ kind: 'downtown-large' as const, share: 0.2 }),
			small: Object.freeze({ kind: 'downtown-small' as const, share: 0.74 }),
			tree: 0.35
		}),
		mall: Object.freeze({
			large: Object.freeze({ kind: 'mall-large' as const, share: 0.3 }),
			small: Object.freeze({ kind: 'mall-small' as const, share: 0.45 }),
			tree: 0.16
		}),
		campus: Object.freeze({
			large: Object.freeze({ kind: 'campus-large' as const, share: 0.3 }),
			small: Object.freeze({ kind: 'campus-small' as const, share: 0.1 }),
			tree: 0.34
		}),
		residential: Object.freeze({
			small: Object.freeze({ kind: 'home' as const, share: 0.4 }),
			tree: 0.3
		}),
		suburb: Object.freeze({
			small: Object.freeze({ kind: 'home' as const, share: 0.3 }),
			tree: 0.42
		}),
		parkEdge: Object.freeze({ tree: 0.5 })
	});

/** Lays out the whole city without looking at stores or rivals. Deterministic for a city id and grid. */
export function layoutCityScenery(city: CitySceneryMap): CitySceneryPiece[] {
	const tilesByCoordinate = new Map<string, CitySceneryTile>();
	for (const tile of city.tiles) {
		tilesByCoordinate.set(coordinateKey(tile.x, tile.y), tile);
	}

	const occupied = new Set<string>();
	const pieces: CitySceneryPiece[] = [];
	const place = (kind: CitySceneryKind, x: number, y: number, size: CityScenerySize) => {
		pieces.push({
			kind,
			x,
			y,
			size,
			variant: hashCoordinate(city.cityId, x, y, 'variant')
		});
	};

	for (let y = 0; y < city.height; y += 1) {
		for (let x = 0; x < city.width; x += 1) {
			const tile = tilesByCoordinate.get(coordinateKey(x, y));
			if (!tile || !canHoldScenery(tile)) continue;
			const rule = DISTRICT_SCENERY_RULES[tile.neighborhood]?.large;
			if (!rule || hashShare(city.cityId, x, y, 'large') >= rule.share) continue;

			const footprint: CitySceneryTile[] = [];
			let fits = true;
			for (let dy = 0; dy < 2 && fits; dy += 1) {
				for (let dx = 0; dx < 2; dx += 1) {
					const candidate = tilesByCoordinate.get(coordinateKey(x + dx, y + dy));
					if (
						!candidate ||
						!canHoldScenery(candidate) ||
						candidate.neighborhood !== tile.neighborhood ||
						occupied.has(coordinateKey(candidate.x, candidate.y))
					) {
						fits = false;
						break;
					}
					footprint.push(candidate);
				}
			}
			if (!fits) continue;

			for (const candidate of footprint) {
				occupied.add(coordinateKey(candidate.x, candidate.y));
			}
			place(rule.kind, x, y, 2);
		}
	}

	for (let y = 0; y < city.height; y += 1) {
		for (let x = 0; x < city.width; x += 1) {
			const key = coordinateKey(x, y);
			const tile = tilesByCoordinate.get(key);
			if (!tile || !canHoldScenery(tile) || occupied.has(key)) continue;
			const rule = DISTRICT_SCENERY_RULES[tile.neighborhood]?.small;
			if (!rule || hashShare(city.cityId, x, y, 'small') >= rule.share) continue;
			occupied.add(key);
			place(rule.kind, x, y, 1);
		}
	}

	for (let y = 0; y < city.height; y += 1) {
		for (let x = 0; x < city.width; x += 1) {
			const key = coordinateKey(x, y);
			const tile = tilesByCoordinate.get(key);
			if (!tile || !canHoldScenery(tile) || occupied.has(key)) continue;
			const rule = DISTRICT_SCENERY_RULES[tile.neighborhood];
			if (!rule || hashShare(city.cityId, x, y, 'tree') >= rule.tree) continue;
			occupied.add(key);
			place('tree', x, y, 1);
		}
	}

	return pieces;
}

/** Removes pieces on stores/rivals and in front of them; never adds or moves a piece. */
export function clearCityScenery(
	pieces: readonly CitySceneryPiece[],
	blockers: CitySceneryBlockers = {}
): CitySceneryPiece[] {
	const storeTiles = new Set<string>();
	const storeBuildingFrontTiles = new Set<string>();
	const rivalTiles = new Set<string>();
	const rivalFrontTiles = new Set<string>();

	for (const store of blockers.stores ?? []) {
		addTiles(
			storeTiles,
			store.x,
			store.y,
			RETAIL_STORE_FOOTPRINT_WIDTH,
			RETAIL_STORE_FOOTPRINT_HEIGHT
		);
		addFrontRows(
			storeBuildingFrontTiles,
			store.x,
			store.y,
			RETAIL_STORE_FOOTPRINT_WIDTH,
			RETAIL_STORE_FOOTPRINT_HEIGHT,
			STORE_FRONT_ROWS
		);
	}

	for (const rival of blockers.rivals ?? []) {
		rivalTiles.add(coordinateKey(rival.x, rival.y));
		addFrontRows(rivalFrontTiles, rival.x, rival.y, 1, 1, RIVAL_FRONT_ROWS);
	}

	return pieces.filter((piece) => {
		const tiles = pieceTileKeys(piece);
		if (tiles.some((tile) => storeTiles.has(tile) || rivalTiles.has(tile))) return false;
		// Rivals are flat markers, so even a tree in front could hide one.
		if (tiles.some((tile) => rivalFrontTiles.has(tile))) return false;
		// Stores clear buildings in front; trees and bushes may stay.
		if (piece.kind !== 'tree' && tiles.some((tile) => storeBuildingFrontTiles.has(tile))) {
			return false;
		}
		return true;
	});
}

function canHoldScenery(tile: CitySceneryTile): boolean {
	return (
		!tile.locked &&
		tile.feature === null &&
		tile.neighborhood !== 'transit' &&
		tile.terrain !== 'transit'
	);
}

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

function addTiles(target: Set<string>, x: number, y: number, width: number, height: number): void {
	for (let dy = 0; dy < height; dy += 1) {
		for (let dx = 0; dx < width; dx += 1) {
			target.add(coordinateKey(x + dx, y + dy));
		}
	}
}

/** The rows along the two lower sides of a footprint and the corner between them. */
function addFrontRows(
	target: Set<string>,
	x: number,
	y: number,
	width: number,
	height: number,
	rows: number
): void {
	const lastX = x + width - 1;
	const lastY = y + height - 1;
	for (let row = 1; row <= rows; row += 1) {
		for (let dy = -(height - 1); dy <= row; dy += 1) {
			target.add(coordinateKey(lastX + row, lastY + dy));
		}
		for (let dx = -(width - 1); dx <= row; dx += 1) {
			target.add(coordinateKey(lastX + dx, lastY + row));
		}
	}
}

function hashCoordinate(cityId: string, x: number, y: number, purpose: string): number {
	const input = `${SCENERY_HASH_SALT}|${cityId}|${purpose}|${x},${y}`;
	let hash = 0x811c9dc5;
	for (let index = 0; index < input.length; index += 1) {
		hash ^= input.charCodeAt(index);
		hash = Math.imul(hash, 0x01000193);
	}
	hash = hash >>> 0;
	hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d) >>> 0;
	hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b) >>> 0;
	return (hash ^ (hash >>> 16)) >>> 0;
}

function hashShare(cityId: string, x: number, y: number, purpose: string): number {
	return hashCoordinate(cityId, x, y, purpose) / 4294967296;
}
