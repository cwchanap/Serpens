import { describe, expect, test, vi } from 'vitest';
import {
	CITY_SCENERY_ART,
	CITY_SCENERY_ART_LIST,
	DISTRICT_GROUND_ART,
	DISTRICT_GROUND_ART_LIST,
	MAP_BUBBLE_ART_LIST,
	PRODUCT_ART,
	RIVER_TERRAIN_CONNECTOR_ART,
	ROAD_TERRAIN_CONNECTOR_ART,
	STORE_ART_LIST,
	TERRAIN_ART
} from '../assets/gameArt';
import { RIVAL_MARKER_RADIUS, clearCityScenery, layoutCityScenery } from '../game/cityScenery';
import type { MapActivityBatch } from '../game/mapActivityFeedback';
import { createCityMapSnapshot } from '../game/mapRender';
import type { CityMapSnapshot, CityMapStoreRender, CityMapTileRender } from '../game/mapRender';
import { createFoundingGameAtTile } from '../game/placement';
import { createNewGame } from '../game/state';
import {
	footprintFrontCorner,
	footprintOutline,
	mapToTile,
	tileCenter,
	tileToMap
} from './mapProjection';
import type { MapFootprint } from './mapProjection';
import { MAP_BUBBLE_RISE } from './mapBubbles';
import {
	ACTIVITY_PULSE_DURATION_MS,
	ACTIVITY_RING_COLOR,
	OCCUPIED_COLOR,
	PLACEMENT_PREVIEW_ALPHA,
	PLACEMENT_PREVIEW_INVALID_COLOR,
	PLACEMENT_PREVIEW_VALID_COLOR
} from './mapOverlay';
import { createMapSceneMock, createMeasuredPicture } from './mapSceneMock';
import type { MockObject } from './mapSceneMock';
import { MAP_VIEW_DEPTH, SCENERY_FADED_ALPHA, SEE_THROUGH_ALPHA } from './mapView';

vi.mock('$app/paths', () => ({ asset: (path: string) => path }));
vi.mock('phaser', () => ({
	default: { Scene: class {}, Scenes: { Events: { SHUTDOWN: 'shutdown' } } }
}));

import { CityMapScene } from './cityMapScene';

const STORE_PICTURE = createMeasuredPicture(96, { left: 16, top: 6, right: 80, bottom: 86 });
const STORE_TEXTURE_KEYS = new Set(STORE_ART_LIST.map((art) => art.textureKey));
const SCENERY_TEXTURE_KEYS = new Set(CITY_SCENERY_ART_LIST.map((path) => `city:${path}`));
const LOCKED_TINT = 0x8a909c;
const RIVAL_COLOR = 0xd97706;
const TERRAIN_VARIANT_HASH_PRIME = 31;

const box = (x: number, y: number, width = 2, height = width): MapFootprint => ({
	x,
	y,
	width,
	height
});

function makeTile(overrides: Partial<CityMapTileRender> = {}): CityMapTileRender {
	return {
		id: 'tile',
		x: 0,
		y: 0,
		neighborhood: 'downtown',
		terrain: 'commercial',
		feature: null,
		roadVariant: null,
		riverVariant: null,
		locked: false,
		owned: false,
		selected: false,
		demand: 50,
		rent: 100,
		footTraffic: 60,
		customerFit: 70,
		...overrides
	};
}

function makeSnapshot(
	overrides: Partial<CityMapSnapshot> & { width?: number; height?: number } = {}
): CityMapSnapshot {
	const width = overrides.width ?? 6;
	const height = overrides.height ?? 6;
	const tiles =
		overrides.tiles ??
		Array.from({ length: width * height }, (_, index) => {
			const x = index % width;
			const y = Math.floor(index / width);
			return makeTile({ id: `t-${x}-${y}`, x, y });
		});
	return {
		cityId: 'test-city',
		width,
		height,
		selectedTileId: null,
		placementPreview: null,
		stores: [],
		competitors: [],
		...overrides,
		tiles
	};
}

function makeStore(
	id: string,
	x: number,
	y: number,
	archetypeId: CityMapStoreRender['archetypeId'] = 'convenience',
	need: CityMapStoreRender['need'] = null
): CityMapStoreRender {
	return {
		id,
		name: id,
		archetypeId,
		tileId: `t-${x}-${y}`,
		x,
		y,
		width: 2,
		height: 2,
		need
	};
}

const STORE_NEED: NonNullable<CityMapStoreRender['need']> = {
	kind: 'store-stock',
	picture: PRODUCT_ART.produce.path,
	tone: 'danger'
};

function bubbleContainers(mock: ReturnType<typeof createMapSceneMock>): MockObject[] {
	return mock
		.live('container')
		.filter((object) => (object.last('setDepth')?.[0] as number) >= MAP_VIEW_DEPTH.bubbles);
}

function makeRival(id: string, x: number, y: number) {
	return {
		id,
		name: id,
		archetypeId: 'convenience' as const,
		x,
		y
	};
}

function setup(
	snapshot: CityMapSnapshot | null = makeSnapshot(),
	options: {
		hasTexture?: (key: string) => boolean;
		isCanvasExposed?: () => boolean;
		measurePicture?: () => typeof STORE_PICTURE | null;
	} = {}
) {
	const {
		hasTexture,
		isCanvasExposed = () => true,
		measurePicture = () => STORE_PICTURE
	} = options;
	const mock = createMapSceneMock({ hasTexture });
	const scene = new CityMapScene({ measurePicture, isCanvasExposed });
	Object.assign(scene, mock.services);
	const events: unknown[] = [];
	scene.setEventHandler((event) => events.push(event));
	if (snapshot) scene.updateSnapshot(snapshot);
	scene.create();
	events.length = 0;

	const atDepth = (depth: number, kind: MockObject['kind']) =>
		mock.live(kind).filter((object) => object.last('setDepth')?.[0] === depth);
	const layer = (depth: number) => atDepth(depth, 'container')[0]!;
	const shadowLayers = atDepth(MAP_VIEW_DEPTH.shadows, 'container');
	return {
		mock,
		scene,
		events,
		canvas: mock.canvas.dataset,
		ground: layer(MAP_VIEW_DEPTH.ground),
		features: layer(MAP_VIEW_DEPTH.ground + 1),
		preview: layer(MAP_VIEW_DEPTH.ground + 2).children[0]!,
		rivalMarkers: layer(MAP_VIEW_DEPTH.ground + 3).children[0]!,
		footprints: atDepth(MAP_VIEW_DEPTH.outlines - 1, 'graphics')[0]!,
		outlines: atDepth(MAP_VIEW_DEPTH.outlines, 'graphics')[0]!,
		markers: atDepth(MAP_VIEW_DEPTH.outlines + 1, 'graphics')[0]!,
		storeShadows: shadowLayers[0]!.children[0]!,
		sceneryShadows: shadowLayers[1]!.children[0]!,
		tapTile: (x: number, y: number) => mock.tap(mock.toScreen(tileCenter(x, y))),
		tapPoint: (point: { x: number; y: number }) => mock.tap(mock.toScreen(point)),
		hoverTile: (x: number, y: number) => mock.move(mock.toScreen(tileCenter(x, y))),
		hoverPoint: (point: { x: number; y: number }) => mock.move(mock.toScreen(point))
	};
}

function storeImage(mock: ReturnType<typeof createMapSceneMock>) {
	return mock
		.live('image')
		.filter((image) => image.textureKey && STORE_TEXTURE_KEYS.has(image.textureKey));
}

function sceneryImages(mock: ReturnType<typeof createMapSceneMock>) {
	return mock
		.live('image')
		.filter((image) => image.textureKey && SCENERY_TEXTURE_KEYS.has(image.textureKey));
}

function scenerySignature(mock: ReturnType<typeof createMapSceneMock>) {
	return sceneryImages(mock).map((image) => ({
		textureKey: image.textureKey,
		x: image.x,
		y: image.y,
		depth: image.last('setDepth')?.[0],
		displaySize: image.last('setDisplaySize'),
		alpha: image.last('setAlpha')
	}));
}

/** The tiles that a preview fills, with fill colour and alpha. Fails on a tile filled twice. */
function filledTiles(graphics: MockObject) {
	const filled = new Map<string, { color: number; alpha: number }>();
	const cleared = graphics.calls.map(([name]) => name).lastIndexOf('clear');
	let style = { color: 0, alpha: 0 };
	for (const [name, ...args] of graphics.calls.slice(cleared + 1)) {
		if (name === 'fillStyle') style = { color: args[0] as number, alpha: args[1] as number };
		if (name !== 'fillRect') continue;
		const key = `${Math.floor(args[0] as number)},${Math.floor(args[1] as number)}`;
		if (filled.has(key)) throw new Error(`Tile ${key} is filled twice`);
		filled.set(key, style);
	}
	return filled;
}

function outlinedPoints(graphics: MockObject) {
	const cleared = graphics.calls.map(([name]) => name).lastIndexOf('clear');
	let color = 0;
	const outlined: { points: unknown; color: number }[] = [];
	for (const [name, ...args] of graphics.calls.slice(cleared + 1)) {
		if (name === 'lineStyle') color = args[1] as number;
		if (name === 'strokePoints') outlined.push({ points: args[0], color });
	}
	return outlined;
}

function pointOnStore(footprint: MapFootprint, pixel: { x: number; y: number }) {
	const front = footprintFrontCorner(footprint);
	const footprintWidth = ((footprint.width + footprint.height) * 64) / 2;
	const scale = (footprintWidth * 0.98) / (STORE_PICTURE.right - STORE_PICTURE.left);
	return {
		x: front.x + (pixel.x + 0.5 - (STORE_PICTURE.left + STORE_PICTURE.right) / 2) * scale,
		y: front.y + (pixel.y + 0.5 - STORE_PICTURE.bottom) * scale
	};
}

function expectedGroundTextureKey(tile: CityMapTileRender): string {
	const paths = DISTRICT_GROUND_ART[tile.neighborhood];
	const index = Math.abs(tile.x + tile.y * TERRAIN_VARIANT_HASH_PRIME) % paths.length;
	return `city:${paths[index]!}`;
}

function harborSnapshot(seed: number, tileId: string): CityMapSnapshot {
	const base = createNewGame('convenience', seed);
	const game = createFoundingGameAtTile({
		archetypeId: 'convenience',
		city: base.cities[0]!,
		tileId,
		seed
	});
	return createCityMapSnapshot(game, null);
}

function activityBatch(seq: number, ...entityIds: string[]): MapActivityBatch {
	return {
		seq,
		activities: entityIds.map((entityId) => ({
			kind: 'store-opened',
			cityId: 'test-city',
			entityId
		}))
	};
}

describe('scene life', () => {
	test('preloads store, ground, scenery and feature art that is not loaded yet', () => {
		expect.assertions(3);
		const mock = createMapSceneMock({ hasTexture: (key) => key === 'shop-storefront-grocery' });
		const scene = new CityMapScene();
		Object.assign(scene, mock.services);
		scene.preload();

		const featureKeys = [
			TERRAIN_ART.road.path,
			TERRAIN_ART.river.path,
			...Object.values(ROAD_TERRAIN_CONNECTOR_ART).map((art) => art.path),
			...Object.values(RIVER_TERRAIN_CONNECTOR_ART).map((art) => art.path)
		].map((path) => `city:${path}`);
		const expected = new Set([
			...STORE_ART_LIST.map((art) => art.textureKey),
			...DISTRICT_GROUND_ART_LIST.map((path) => `city:${path}`),
			...CITY_SCENERY_ART_LIST.map((path) => `city:${path}`),
			...MAP_BUBBLE_ART_LIST.map((path) => `city:${path}`),
			...featureKeys
		]);
		expected.delete('shop-storefront-grocery');

		expect(mock.loaded).not.toContain('shop-storefront-grocery');
		expect(new Set(mock.loaded)).toEqual(expected);
		expect(new Set(mock.loaded).size).toBe(mock.loaded.length);
	});

	test('takes a snapshot before create() and reports sceneReady once, at the end', () => {
		expect.assertions(3);
		const mock = createMapSceneMock();
		const scene = new CityMapScene({ measurePicture: () => STORE_PICTURE });
		Object.assign(scene, mock.services);
		const handler = vi.fn(() => mock.canvas.dataset.competitorMarkerCount);
		scene.setEventHandler(handler);
		scene.updateSnapshot(makeSnapshot({ competitors: [makeRival('r1', 1, 1)] }));
		expect(handler).not.toHaveBeenCalled();

		scene.create();
		expect(handler.mock.calls).toEqual([[{ type: 'sceneReady' }]]);
		expect(handler).toHaveReturnedWith('1');
	});

	test('does nothing without a snapshot', () => {
		expect.assertions(4);
		const { scene, mock, events, canvas } = setup(null);
		scene.update(1000, 16);
		mock.tap(mock.toScreen(tileCenter(2, 2)));
		expect(events).toEqual([]);
		expect(canvas.citySceneryCount).toBe('0');
		expect(canvas.citySceneryFaded).toBe('false');
		expect(canvas.placementPreviewMode).toBe('inactive');
	});

	test('shutdown removes every object and listener, and a new start draws again', () => {
		expect.assertions(8);
		const { mock, scene, canvas, ground } = setup(
			makeSnapshot({ stores: [makeStore('s1', 2, 2)] })
		);
		scene.showMapActivity(activityBatch(4, 's1'));
		scene.update(1000);
		mock.sceneEvents.emit('shutdown');

		expect(mock.live('graphics').filter((object) => object.last('setDepth'))).toEqual([]);
		expect(mock.live('container')).toEqual([]);
		expect(sceneryImages(mock)).toEqual([]);
		expect([mock.input.count(), mock.keyboard.count(), mock.scaleEvents.count()]).toEqual([
			0, 0, 0
		]);
		expect(canvas.mapActivitySequence).toBeUndefined();
		expect(canvas.mapActivityTargetIds).toBeUndefined();

		scene.create();
		const restarted = mock
			.live('container')
			.find((object) => object.last('setDepth')?.[0] === MAP_VIEW_DEPTH.ground);
		expect(restarted?.length).toBe(36);
		expect(ground.children).not.toBe(restarted?.children);
	});
});

describe('input', () => {
	test('a tap selects the ground tile, or a store by its picture', () => {
		expect.assertions(1);
		const { tapTile, tapPoint, events } = setup(makeSnapshot({ stores: [makeStore('s1', 4, 4)] }));
		tapTile(5, 0);
		tapPoint(pointOnStore(box(4, 4), { x: 48, y: 50 }));

		expect(events).toEqual([
			{ type: 'tileSelected', tileId: 't-5-0' },
			{ type: 'tileSelected', tileId: 't-4-4' }
		]);
	});

	test('right-click and Escape do nothing without a cancel callback', () => {
		expect.assertions(3);
		const { mock, events } = setup();
		mock.keyboard.emit('keydown-ESC', new Event('keydown'));
		mock.tap({ x: 500, y: 300 }, { button: 2, leftButtonDown: () => false });
		mock.tap({ x: 500, y: 300 }, { button: 2 });
		expect(events).toEqual([]);
		expect(mock.keyboard.count()).toBe(0);
		expect(() => mock.keyboard.emit('keydown-ESC', new Event('keydown'))).not.toThrow();
	});
});

describe('ground and features', () => {
	test('draws one ground picture per tile, tinted where locked, without tile lines', () => {
		expect.assertions(6);
		const tiles = [
			makeTile({ id: 't-0-0', x: 0, y: 0 }),
			makeTile({ id: 't-1-0', x: 1, y: 0, locked: true }),
			makeTile({ id: 't-0-1', x: 0, y: 1 }),
			makeTile({ id: 't-1-1', x: 1, y: 1 })
		];
		const { ground, canvas, mock } = setup(makeSnapshot({ width: 2, height: 2, tiles }));

		expect(ground.length).toBe(4);
		expect(canvas).toMatchObject({
			terrainAssetMode: 'image',
			terrainBaseSpriteCount: '4',
			terrainFeatureSpriteCount: '0'
		});
		expect(canvas.terrainDecorationSpriteCount).toBeUndefined();
		expect(
			ground.children.filter((image) => image.last('setTint')?.[0] === LOCKED_TINT)
		).toHaveLength(1);
		expect(ground.children.find((image) => image.last('setTint')?.[0] === LOCKED_TINT)?.x).toBe(
			tileCenter(1, 0).x
		);
		expect(
			mock.live('graphics').every((graphics) => graphics.drawn('strokeRect').length === 0)
		).toBe(true);
	});

	test('uses each district ground and groups equal pictures together', () => {
		expect.assertions(3);
		const tiles = [
			makeTile({ id: 'd0', x: 0, y: 0, neighborhood: 'downtown' }),
			makeTile({
				id: 'm0',
				x: 1,
				y: 0,
				neighborhood: 'mall',
				terrain: 'commercial'
			}),
			makeTile({
				id: 'd1',
				x: 2,
				y: 0,
				neighborhood: 'downtown'
			}),
			makeTile({
				id: 'm1',
				x: 3,
				y: 0,
				neighborhood: 'mall',
				terrain: 'commercial'
			})
		];
		const { ground } = setup(makeSnapshot({ width: 4, height: 1, tiles }));
		const children = ground.children;
		const keys = children.map((image) => image.textureKey);
		const runs = keys.filter((key, index) => index === 0 || key !== keys[index - 1]);

		expect(runs).toHaveLength(2);
		expect(keys.slice(0, 2)).toEqual([
			`city:${DISTRICT_GROUND_ART.downtown[0]}`,
			`city:${DISTRICT_GROUND_ART.downtown[0]}`
		]);
		expect(keys.slice(2)).toEqual([
			`city:${DISTRICT_GROUND_ART.mall[0]}`,
			`city:${DISTRICT_GROUND_ART.mall[0]}`
		]);
	});

	test('covers all eight districts with their ground sets', () => {
		expect.assertions(8);
		const neighborhoods: CityMapTileRender['neighborhood'][] = [
			'downtown',
			'mall',
			'campus',
			'residential',
			'suburb',
			'parkEdge',
			'transit',
			'industrial'
		];
		const tiles = neighborhoods.map((neighborhood, index) =>
			makeTile({
				id: `n-${index}`,
				x: index,
				y: 0,
				neighborhood,
				terrain: neighborhood === 'transit' ? 'transit' : 'commercial'
			})
		);
		const { ground } = setup(makeSnapshot({ width: neighborhoods.length, height: 1, tiles }));

		for (const tile of tiles) {
			const image = ground.children.find(
				(child) =>
					child.x === tileCenter(tile.x, tile.y).x && child.y === tileCenter(tile.x, tile.y).y * 2
			);
			expect(image?.textureKey).toBe(expectedGroundTextureKey(tile));
		}
	});

	test('uses connector art and rotation rules for roads and the river, grouped by picture', () => {
		expect.assertions(3);
		const tiles = [
			makeTile({
				id: 'road-h',
				x: 0,
				y: 0,
				terrain: 'transit',
				feature: 'road',
				roadVariant: 'horizontal'
			}),
			makeTile({
				id: 'river-v',
				x: 3,
				y: 0,
				terrain: 'green',
				feature: 'river',
				riverVariant: 'vertical'
			}),
			makeTile({
				id: 'road-v',
				x: 1,
				y: 0,
				terrain: 'transit',
				feature: 'road',
				roadVariant: 'vertical'
			}),
			makeTile({
				id: 'river-h',
				x: 4,
				y: 0,
				terrain: 'green',
				feature: 'river',
				riverVariant: 'horizontal'
			}),
			makeTile({
				id: 'road-x',
				x: 2,
				y: 0,
				terrain: 'transit',
				feature: 'road',
				roadVariant: 'intersection'
			}),
			makeTile({
				id: 'river-corner',
				x: 5,
				y: 0,
				terrain: 'green',
				feature: 'river',
				riverVariant: 'corner-ne'
			})
		];
		const { features, canvas } = setup(makeSnapshot({ width: 6, height: 1, tiles }));
		const images = features.children;

		expect(images.map((image) => image.textureKey)).toEqual([
			`city:${TERRAIN_ART.road.path}`,
			`city:${TERRAIN_ART.road.path}`,
			`city:${TERRAIN_ART.river.path}`,
			`city:${TERRAIN_ART.river.path}`,
			`city:${ROAD_TERRAIN_CONNECTOR_ART.intersection.path}`,
			`city:${RIVER_TERRAIN_CONNECTOR_ART['corner-ne'].path}`
		]);
		expect(images.map((image) => image.last('setAngle')?.[0])).toEqual([45, 135, 45, 135, 45, 45]);
		expect(canvas).toMatchObject({
			terrainAssetMode: 'image',
			terrainFeatureSpriteCount: '6'
		});
	});

	test('reports missing art instead of drawing stand-ins', () => {
		expect.assertions(4);
		const { ground, features, canvas } = setup(makeSnapshot(), { hasTexture: () => false });
		expect([ground.length, features.length]).toEqual([0, 0]);
		expect(canvas).toMatchObject({
			terrainAssetMode: 'missing',
			terrainBaseSpriteCount: '0',
			terrainFeatureSpriteCount: '0'
		});

		const connectorKey = `city:${ROAD_TERRAIN_CONNECTOR_ART.intersection.path}`;
		const partial = setup(
			makeSnapshot({
				width: 1,
				height: 1,
				tiles: [
					makeTile({
						id: 'road-x',
						x: 0,
						y: 0,
						terrain: 'transit',
						feature: 'road',
						roadVariant: 'intersection'
					})
				]
			}),
			{ hasTexture: (key) => key !== connectorKey }
		);
		expect(partial.canvas.terrainAssetMode).toBe('missing');
		expect(partial.canvas.terrainFeatureSpriteCount).toBe('0');
	});
});

describe('city scenery', () => {
	test('draws cleared scenery with picture variants and casts shadows only for buildings', () => {
		expect.assertions(6);
		const snapshot = makeSnapshot({
			width: 4,
			height: 4,
			stores: [makeStore('s1', 1, 1)],
			competitors: [makeRival('r1', 2, 2)]
		});
		const { mock, canvas, sceneryShadows } = setup(snapshot);
		const expectedPieces = clearCityScenery(layoutCityScenery(snapshot), {
			stores: [{ x: 1, y: 1 }],
			rivals: [{ x: 2, y: 2 }]
		});
		expect(canvas.citySceneryCount).toBe(String(expectedPieces.length));
		expect(sceneryImages(mock)).toHaveLength(expectedPieces.length);

		const first = expectedPieces[0]!;
		const firstPaths = CITY_SCENERY_ART[first.kind];
		const firstImage = sceneryImages(mock).find(
			(image) =>
				image.x === tileToMap(first.x + first.size, first.y + first.size).x &&
				image.y === tileToMap(first.x + first.size, first.y + first.size).y
		);
		expect(firstImage?.textureKey).toBe(`city:${firstPaths[first.variant % firstPaths.length]!}`);
		const tree = sceneryImages(mock).find((image) =>
			CITY_SCENERY_ART.tree.some((path) => `city:${path}` === image.textureKey)
		);
		const building = sceneryImages(mock).find(
			(image) => !CITY_SCENERY_ART.tree.some((path) => `city:${path}` === image.textureKey)
		);
		expect(tree).toBeDefined();
		expect(building).toBeDefined();
		expect(sceneryShadows.drawn('fillRect')).toHaveLength(
			expectedPieces.filter((piece) => piece.kind !== 'tree').length * 4
		);
	});

	test('draws nothing for scenery with missing textures', () => {
		expect.assertions(2);
		const { mock, canvas } = setup(makeSnapshot(), {
			hasTexture: (key) => !key.startsWith('city:/assets/game/city/')
		});
		expect(sceneryImages(mock)).toEqual([]);
		expect(canvas.citySceneryCount).toBe('0');
	});
});

describe('stores, rivals and selection', () => {
	test('stands a 2x2 store picture with a shadow and does not bob it', () => {
		expect.assertions(6);
		const { mock, scene, storeShadows, canvas } = setup(
			makeSnapshot({ stores: [makeStore('s1', 4, 4)] })
		);
		const [image] = storeImage(mock);
		const front = footprintFrontCorner(box(4, 4));
		expect(image).toMatchObject({
			textureKey: 'shop-storefront-convenience',
			...front
		});
		expect(image!.last('setScale')![0]).toBeCloseTo((128 * 0.98) / 64);
		expect(storeShadows.drawn('fillRect').length).toBeGreaterThan(0);
		expect(canvas).toMatchObject({
			storeMarkerMode: 'image',
			storeSpriteCount: '1'
		});

		scene.update(1000);
		scene.update(1200);
		expect(image!.x).toBe(front.x);
		expect(image!.last('setPosition')).toBeUndefined();
	});

	test('reports empty and missing store markers', () => {
		expect.assertions(4);
		const empty = setup(makeSnapshot());
		expect(empty.canvas).toMatchObject({
			storeMarkerMode: 'empty',
			storeSpriteCount: '0'
		});
		expect(storeImage(empty.mock)).toEqual([]);

		const missing = setup(makeSnapshot({ stores: [makeStore('s1', 4, 4)] }), {
			hasTexture: (key) => !STORE_TEXTURE_KEYS.has(key)
		});
		expect(missing.canvas).toMatchObject({
			storeMarkerMode: 'missing',
			storeSpriteCount: '0'
		});
		expect(storeImage(missing.mock)).toEqual([]);
	});

	test('outlines the whole selected or hovered store', () => {
		expect.assertions(4);
		const { outlines, hoverPoint, mock } = setup(
			makeSnapshot({
				selectedTileId: 't-5-4',
				stores: [makeStore('s1', 4, 4)],
				tiles: makeSnapshot().tiles.map((tile) =>
					tile.id === 't-5-4' ? { ...tile, selected: true } : tile
				)
			})
		);
		expect(outlinedPoints(outlines)[0]?.points).toEqual(footprintOutline(box(4, 4), 0.03));

		hoverPoint(pointOnStore(box(4, 4), { x: 48, y: 50 }));
		const hovered = outlinedPoints(outlines)[0]!;
		expect(hovered.points).toEqual(footprintOutline(box(4, 4), 0.06));
		expect(hovered.color).not.toBe(0xd4a852);
		expect(mock.live('graphics').find((g) => g === outlines)).toBeDefined();
	});

	test('draws a flat rival disc on each rival tile and exposes their count', () => {
		expect.assertions(7);
		const { rivalMarkers, canvas, mock } = setup(
			makeSnapshot({ competitors: [makeRival('r1', 1, 1), makeRival('r2', 2, 2)] })
		);
		expect(canvas.competitorMarkerCount).toBe('2');
		expect(rivalMarkers.drawn('fillCircle')).toEqual([
			[1.5, 1.5, RIVAL_MARKER_RADIUS],
			[2.5, 2.5, RIVAL_MARKER_RADIUS]
		]);
		expect(rivalMarkers.drawn('fillStyle')).toEqual([[RIVAL_COLOR, 0.9]]);
		expect(rivalMarkers.last('setAngle')).toEqual([45]);
		expect(rivalMarkers.last('setScale')?.[0]).toBeCloseTo(64 / Math.SQRT2);
		const layerDepth = (depth: number) =>
			mock
				.live('container')
				.find((object) => object.last('setDepth')?.[0] === depth)
				?.last('setDepth')?.[0] as number;
		const depths = [
			MAP_VIEW_DEPTH.ground,
			MAP_VIEW_DEPTH.ground + 1,
			MAP_VIEW_DEPTH.ground + 2,
			MAP_VIEW_DEPTH.ground + 3
		].map(layerDepth);
		expect(depths).toEqual([...depths].sort((a, b) => a - b));
		expect(depths[3]).toBeLessThan(MAP_VIEW_DEPTH.shadows);
	});

	test('transitions rival counts down to zero and clears the discs', () => {
		expect.assertions(4);
		const { scene, rivalMarkers, canvas } = setup(
			makeSnapshot({ competitors: [makeRival('r1', 1, 1), makeRival('r2', 2, 2)] })
		);
		expect(canvas.competitorMarkerCount).toBe('2');
		scene.updateSnapshot(makeSnapshot({ competitors: [makeRival('r1', 1, 1)] }));
		expect(canvas.competitorMarkerCount).toBe('1');
		expect(rivalMarkers.drawn('fillCircle')).toEqual([[1.5, 1.5, RIVAL_MARKER_RADIUS]]);
		scene.updateSnapshot(makeSnapshot());
		expect(rivalMarkers.drawn('fillCircle')).toEqual([]);
	});
});

describe('placing a store', () => {
	test('fills valid and invalid land with one diamond per tile, valid winning shared cells', () => {
		expect.assertions(5);
		const { preview, canvas } = setup(
			makeSnapshot({
				placementPreview: {
					validTileIds: ['t-1-1'],
					invalidTileIds: ['t-2-2', 't-4-4']
				}
			})
		);
		const filled = filledTiles(preview);
		expect([...filled.keys()].sort()).toEqual(
			['1,1', '1,2', '2,1', '2,2', '2,3', '3,2', '3,3', '4,4', '4,5', '5,4', '5,5'].sort()
		);
		expect(filled.get('1,1')).toEqual({
			color: PLACEMENT_PREVIEW_VALID_COLOR,
			alpha: PLACEMENT_PREVIEW_ALPHA
		});
		expect(filled.get('3,2')).toEqual({
			color: PLACEMENT_PREVIEW_INVALID_COLOR,
			alpha: PLACEMENT_PREVIEW_ALPHA
		});
		expect(filled.get('2,2')).toEqual({
			color: PLACEMENT_PREVIEW_VALID_COLOR,
			alpha: PLACEMENT_PREVIEW_ALPHA
		});
		expect(canvas).toMatchObject({
			placementPreviewMode: 'active',
			placementValidTileCount: '1',
			placementInvalidTileCount: '2'
		});
	});

	test('clears the land preview again', () => {
		expect.assertions(4);
		const { scene, preview, footprints, canvas } = setup(
			makeSnapshot({ placementPreview: { validTileIds: ['t-1-1'], invalidTileIds: [] } })
		);
		scene.updateSnapshot(makeSnapshot());
		expect(filledTiles(preview).size).toBe(0);
		expect(outlinedPoints(footprints)).toEqual([]);
		expect(canvas).toMatchObject({
			placementPreviewMode: 'inactive',
			placementValidTileCount: '0',
			placementInvalidTileCount: '0'
		});
		expect(canvas.citySceneryFaded).toBe('false');
	});

	test('fades the city, sees stores through and outlines them in teal while placing, then restores', () => {
		expect.assertions(13);
		const base = makeSnapshot({ stores: [makeStore('s1', 4, 4)] });
		const { scene, mock, storeShadows, sceneryShadows, footprints, canvas } = setup(base);
		const scenery = sceneryImages(mock);
		expect(canvas.citySceneryFaded).toBe('false');
		expect(storeImage(mock)).toHaveLength(1);

		scene.updateSnapshot({
			...base,
			placementPreview: { validTileIds: ['t-1-1'], invalidTileIds: [] }
		});
		expect(canvas.citySceneryFaded).toBe('true');
		expect(scenery.every((image) => image.last('setAlpha')?.[0] === SCENERY_FADED_ALPHA)).toBe(
			true
		);
		expect(sceneryShadows.last('setVisible')).toEqual([false]);
		expect(storeImage(mock)[0]?.last('setAlpha')).toEqual([SEE_THROUGH_ALPHA]);
		expect(storeShadows.drawn('fillRect')).toEqual([]);
		expect(outlinedPoints(footprints)).toEqual([
			{ points: footprintOutline(box(4, 4), 0.09), color: OCCUPIED_COLOR }
		]);
		const after = sceneryImages(mock);
		expect(after.length).toBe(scenery.length);
		expect(after.every((image, index) => image === scenery[index])).toBe(true);

		scene.updateSnapshot(base);
		expect(canvas.citySceneryFaded).toBe('false');
		expect(outlinedPoints(footprints)).toEqual([]);
		expect(storeShadows.drawn('fillRect').length).toBeGreaterThan(0);
	});

	test('hover outlines the placement site that a click will use', () => {
		expect.assertions(1);
		const { outlines, hoverTile } = setup(
			makeSnapshot({
				placementPreview: { validTileIds: ['t-1-1'], invalidTileIds: [] }
			})
		);
		hoverTile(2, 2);
		expect(outlinedPoints(outlines)[0]?.points).toEqual(footprintOutline(box(1, 1), 0.06));
	});

	test('every click means the ground tile while placing', () => {
		expect.assertions(2);
		const roof = pointOnStore(box(4, 4), { x: 48, y: 50 });
		const groundTile = mapToTile(roof.x, roof.y);
		const expectedId = `t-${Math.floor(groundTile.x)}-${Math.floor(groundTile.y)}`;
		const { tapPoint, events } = setup(
			makeSnapshot({
				stores: [makeStore('s1', 4, 4)],
				placementPreview: { validTileIds: ['t-1-1'], invalidTileIds: [] }
			})
		);
		tapPoint(roof);
		expect(events).toEqual([{ type: 'tileSelected', tileId: expectedId }]);
		expect(expectedId).not.toBe('t-4-4');
	});
});

describe('inspect land', () => {
	test('shows the faded city and see-through stores without land colours, then restores', () => {
		expect.assertions(13);
		const base = makeSnapshot({ stores: [makeStore('s1', 4, 4)] });
		const {
			scene,
			mock,
			storeShadows,
			sceneryShadows,
			footprints,
			preview,
			canvas,
			tapPoint,
			events
		} = setup(base);
		const roof = pointOnStore(box(4, 4), { x: 48, y: 50 });
		const groundTile = mapToTile(roof.x, roof.y);
		const expectedGroundId = `t-${Math.floor(groundTile.x)}-${Math.floor(groundTile.y)}`;

		scene.setInspectLand(true);
		expect(canvas.citySceneryFaded).toBe('true');
		expect(canvas.placementPreviewMode).toBe('inactive');
		expect(filledTiles(preview).size).toBe(0);
		expect(
			sceneryImages(mock).every((image) => image.last('setAlpha')?.[0] === SCENERY_FADED_ALPHA)
		).toBe(true);
		expect(sceneryShadows.last('setVisible')).toEqual([false]);
		expect(storeImage(mock)[0]?.last('setAlpha')).toEqual([SEE_THROUGH_ALPHA]);
		expect(storeShadows.drawn('fillRect')).toEqual([]);
		expect(outlinedPoints(footprints)).toEqual([
			{ points: footprintOutline(box(4, 4), 0.09), color: OCCUPIED_COLOR }
		]);
		tapPoint(roof);
		expect(events).toEqual([{ type: 'tileSelected', tileId: expectedGroundId }]);

		scene.setInspectLand(false);
		expect(canvas.citySceneryFaded).toBe('false');
		expect(outlinedPoints(footprints)).toEqual([]);
		expect(storeImage(mock)[0]?.last('setAlpha')).toEqual([1]);
		events.length = 0;
		tapPoint(roof);
		expect(events).toEqual([{ type: 'tileSelected', tileId: 't-4-4' }]);
	});

	test('does not redraw for the state Inspect land already has', () => {
		expect.assertions(2);
		const { scene, mock } = setup(makeSnapshot({ stores: [makeStore('s1', 4, 4)] }));
		const solid = storeImage(mock)[0];
		scene.setInspectLand(false);
		expect(storeImage(mock)[0]).toBe(solid);

		scene.setInspectLand(true);
		const faded = storeImage(mock)[0];
		scene.setInspectLand(true);
		expect(storeImage(mock)[0]).toBe(faded);
	});
});

describe('activity rings', () => {
	function storeAt(id: string, x: number, y: number): CityMapStoreRender {
		return makeStore(id, x, y);
	}

	test('draws a ring around a store footprint for 600 ms and no material picture', () => {
		expect.assertions(7);
		const { scene, markers, mock, canvas } = setup(makeSnapshot({ stores: [storeAt('s1', 0, 0)] }));
		const imagesBefore = mock.live('image').length;
		scene.showMapActivity(activityBatch(7, 's1'));
		scene.update(1000);
		expect(markers.drawn('strokePoints')[0]?.[0]).toEqual(footprintOutline(box(0, 0), -0.1));
		expect(markers.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.9]);
		expect(mock.live('image').length).toBe(imagesBefore);
		scene.update(1300);
		expect(markers.drawn('strokePoints')[0]?.[0]).toEqual(
			footprintOutline(box(0, 0), -(0.1 + 0.16 * 0.5))
		);
		expect(markers.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.45]);
		scene.update(1000 + ACTIVITY_PULSE_DURATION_MS);
		expect(markers.drawn('strokePoints')).toEqual([]);
		expect(canvas).toMatchObject({ mapActivitySequence: '7', mapActivityTargetIds: 's1' });
	});

	test('coalesces a repeat and keeps the original start time', () => {
		expect.assertions(2);
		const { scene, markers } = setup(makeSnapshot({ stores: [storeAt('s1', 0, 0)] }));
		scene.showMapActivity(activityBatch(1, 's1'));
		scene.update(1000);
		scene.showMapActivity(activityBatch(2, 's1'));
		scene.update(1300);
		const half = markers.drawn('lineStyle').at(-1);
		expect(half?.[2]).toBeCloseTo(0.45);
		scene.update(1600);
		expect(markers.drawn('strokePoints')).toEqual([]);
	});

	test('waits for a target missing at show time and expires ghosts', () => {
		expect.assertions(3);
		const { scene, markers } = setup(makeSnapshot());
		scene.showMapActivity(activityBatch(1, 's-new'));
		scene.update(1000);
		expect(markers.drawn('strokePoints')).toEqual([]);
		scene.updateSnapshot(makeSnapshot({ stores: [storeAt('s-new', 0, 0)] }));
		scene.update(1100);
		expect(markers.drawn('strokePoints')).toHaveLength(1);
		scene.showMapActivity(activityBatch(2, 'ghost'));
		scene.update(1200);
		scene.update(1900);
		expect(markers.drawn('strokePoints')).toEqual([]);
	});

	test('expires a pulse accepted before a pause instead of replaying it', () => {
		expect.assertions(2);
		const { scene, markers } = setup(makeSnapshot({ stores: [storeAt('s1', 0, 0)] }));
		scene.update(1000);
		scene.showMapActivity(activityBatch(1, 's1'));
		scene.update(62_000);
		expect(markers.drawn('strokePoints')).toEqual([]);

		scene.resetFrameClock();
		scene.showMapActivity(activityBatch(2, 's1'));
		scene.update(99_000);
		expect(markers.drawn('strokePoints')).toHaveLength(1);
	});

	test('drops pulses on city change and clears activity attributes on shutdown', () => {
		expect.assertions(3);
		const { scene, markers, mock, canvas } = setup(makeSnapshot({ stores: [storeAt('s1', 0, 0)] }));
		scene.showMapActivity(activityBatch(1, 's1'));
		scene.update(1000);
		scene.updateSnapshot(makeSnapshot({ cityId: 'other-city', stores: [storeAt('s1', 0, 0)] }));
		expect(markers.drawn('strokePoints')).toEqual([]);
		scene.showMapActivity(activityBatch(2, 's1'));
		mock.sceneEvents.emit('shutdown');
		expect(canvas.mapActivitySequence).toBeUndefined();
		expect(canvas.mapActivityTargetIds).toBeUndefined();
	});

	test('keeps the ring still under reduced motion and animates it otherwise', () => {
		expect.assertions(2);
		const { scene, markers } = setup(makeSnapshot({ stores: [storeAt('s1', 0, 0)] }));
		scene.setReducedMotion(true);
		scene.showMapActivity(activityBatch(1, 's1'));
		const draw = (time: number) => {
			scene.update(time);
			return JSON.stringify({
				points: markers.drawn('strokePoints'),
				styles: markers.drawn('lineStyle')
			});
		};
		const still = [1000, 1300, 1599].map(draw);
		expect(new Set(still).size).toBe(1);

		scene.update(1600);
		scene.setReducedMotion(false);
		scene.showMapActivity(activityBatch(2, 's1'));
		const first = draw(2000);
		const later = draw(2300);
		expect(later).not.toBe(first);
	});
});

describe('what rebuilds the scenery', () => {
	test('two Harbor City games with the same ids but other store and rival positions rebuild to match a fresh scene', () => {
		expect.assertions(3);
		const first = harborSnapshot(12, 'harbor-city-26-19');
		const second = harborSnapshot(13, 'harbor-city-24-17');
		expect(first.stores[0]?.id).toBe(second.stores[0]?.id);
		expect(first.competitors.map((rival) => rival.id)).toEqual(
			second.competitors.map((rival) => rival.id)
		);

		const reused = setup(first);
		reused.scene.updateSnapshot(second);
		const fresh = setup(second);

		expect({
			images: scenerySignature(reused.mock),
			shadows: reused.sceneryShadows.drawn('fillRect')
		}).toEqual({
			images: scenerySignature(fresh.mock),
			shadows: fresh.sceneryShadows.drawn('fillRect')
		});
	});

	test('when only the rivals move, scenery is rebuilt while terrain and camera stay', () => {
		expect.assertions(6);
		const base = makeSnapshot({ competitors: [makeRival('r1', 1, 1)] });
		const { scene, mock, ground } = setup(base);
		const oldScenery = sceneryImages(mock);
		const groundImage = ground.children[0]!;
		const setZoom = vi.spyOn(mock.camera, 'setZoom');

		scene.updateSnapshot(makeSnapshot({ competitors: [makeRival('r1', 2, 2)] }));

		expect(setZoom).not.toHaveBeenCalled();
		expect(ground.children[0]).toBe(groundImage);
		expect(groundImage.destroyed).toBe(false);
		expect(oldScenery.length).toBeGreaterThan(0);
		expect(oldScenery.every((image) => image.destroyed)).toBe(true);
		expect(sceneryImages(mock).length).toBeGreaterThan(0);
	});

	test('when only selection or tile day data changes, scenery is not rebuilt', () => {
		expect.assertions(6);
		const base = makeSnapshot({
			stores: [makeStore('s1', 4, 4)],
			competitors: [makeRival('r1', 1, 1)]
		});
		const { scene, mock, sceneryShadows } = setup(base);
		const scenery = sceneryImages(mock);
		const shadowFills = sceneryShadows.drawn('fillRect');
		expect(scenery.length).toBeGreaterThan(0);
		const isSameScenery = () => {
			const current = sceneryImages(mock);
			return (
				current.length === scenery.length &&
				current.every((image, index) => image === scenery[index])
			);
		};

		const selected = makeSnapshot({
			...base,
			selectedTileId: 't-2-2',
			tiles: base.tiles.map((tile) => ({
				...tile,
				selected: tile.id === 't-2-2'
			}))
		});
		scene.updateSnapshot(selected);
		expect(isSameScenery()).toBe(true);
		expect(scenery.every((image) => !image.destroyed)).toBe(true);
		expect(sceneryShadows.drawn('fillRect')).toEqual(shadowFills);

		const laterDay = makeSnapshot({
			...selected,
			tiles: selected.tiles.map((tile) => ({
				...tile,
				demand: tile.demand + 1,
				footTraffic: tile.footTraffic + 1
			}))
		});
		scene.updateSnapshot(laterDay);
		expect(isSameScenery()).toBe(true);
		expect(sceneryShadows.drawn('fillRect')).toEqual(shadowFills);
	});
});

describe('need bubbles', () => {
	const baseSnapshot = () =>
		makeSnapshot({
			width: 12,
			height: 12,
			stores: [makeStore('s1', 6, 6, 'convenience', STORE_NEED)]
		});

	test('shows a bubble for a store need, publishes its center, and rebuilds with the snapshot', () => {
		expect.assertions(15);
		const { mock, scene, canvas } = setup(baseSnapshot());
		expect(canvas.mapBubbleCount).toBe('1');
		const list = JSON.parse(canvas.mapBubbles!) as {
			id: string;
			picture: string;
			x: number;
			y: number;
		}[];
		const containers = bubbleContainers(mock);
		expect(containers).toHaveLength(1);
		const container = containers[0]!;
		expect(container.last('setDepth')![0]).toBeGreaterThan(MAP_VIEW_DEPTH.outlines + 1);
		expect(list).toEqual([
			{
				id: 's1',
				picture: STORE_NEED.picture,
				x: Math.round(container.x),
				y: Math.round(container.y - MAP_BUBBLE_RISE / mock.camera.zoom)
			}
		]);

		const [graphics, image] = container.children;
		expect(graphics!.kind).toBe('graphics');
		expect(image!.kind).toBe('image');
		expect(image!.textureKey).toBe(`city:${STORE_NEED.picture}`);
		expect(graphics!.drawn('fillStyle')[0]?.[0]).toBe(0xcf4a37);

		const withoutNeed = makeSnapshot({
			width: 12,
			height: 12,
			stores: [makeStore('s1', 6, 6, 'convenience', null)]
		});
		scene.updateSnapshot(withoutNeed);
		expect(container.destroyed).toBe(true);
		expect(canvas.mapBubbleCount).toBe('0');
		expect(canvas.mapBubbles).toBe('[]');
		expect(bubbleContainers(mock)).toEqual([]);

		scene.updateSnapshot(baseSnapshot());
		expect(canvas.mapBubbleCount).toBe('1');
		const rebuilt = bubbleContainers(mock);
		expect(rebuilt).toHaveLength(1);
		expect(rebuilt[0]).not.toBe(container);
	});

	test('hides bubbles while placing or Inspect land is on, and shows them again', () => {
		expect.assertions(9);
		const base = baseSnapshot();
		const { mock, scene, canvas } = setup(base);
		expect(canvas.mapBubbleCount).toBe('1');

		scene.update(1000);
		expect(canvas.mapBubbleCount).toBe('1');

		scene.updateSnapshot({
			...base,
			placementPreview: { validTileIds: ['t-1-1'], invalidTileIds: [] }
		});
		expect(canvas.mapBubbleCount).toBe('0');
		expect(canvas.mapBubbles).toBe('[]');
		expect(bubbleContainers(mock)).toEqual([]);

		scene.updateSnapshot(base);
		expect(canvas.mapBubbleCount).toBe('1');
		scene.setInspectLand(true);
		expect(canvas.mapBubbleCount).toBe('0');
		scene.setInspectLand(false);
		expect(canvas.mapBubbleCount).toBe('1');
		expect(bubbleContainers(mock)).toHaveLength(1);
	});

	test('a card over land belongs to its store, hover outlines the store, and beside the card is land', () => {
		expect.assertions(6);
		const { canvas, events, outlines, hoverPoint, tapPoint, mock } = setup(baseSnapshot());
		const [bubble] = JSON.parse(canvas.mapBubbles!) as { x: number; y: number }[];
		const center = { x: bubble!.x, y: bubble!.y };
		const under = mapToTile(center.x, center.y);
		expect(`t-${Math.floor(under.x)}-${Math.floor(under.y)}`).not.toBe('t-6-6');

		tapPoint(center);
		expect(events.at(-1)).toEqual({ type: 'tileSelected', tileId: 't-6-6' });

		const beside = { x: center.x + 23 / mock.camera.zoom, y: center.y };
		const besideTile = mapToTile(beside.x, beside.y);
		const besideId = `t-${Math.floor(besideTile.x)}-${Math.floor(besideTile.y)}`;
		tapPoint(beside);
		expect(events.at(-1)).toEqual({ type: 'tileSelected', tileId: besideId });
		expect(besideId).not.toBe('t-6-6');

		hoverPoint(center);
		expect(outlinedPoints(outlines)[0]?.points).toEqual(footprintOutline(box(6, 6), 0.06));
		expect(outlinedPoints(outlines)[0]?.color).toBe(0xb8862f);
	});

	test('shutdown leaves no bubble or bubble attribute behind', () => {
		expect.assertions(4);
		const { mock, canvas } = setup(baseSnapshot());
		const container = bubbleContainers(mock)[0]!;
		const image = container.children.find((child) => child.kind === 'image')!;

		mock.sceneEvents.emit('shutdown');
		expect(container.destroyed).toBe(true);
		expect(image.destroyed).toBe(true);
		expect(canvas.mapBubbleCount).toBeUndefined();
		expect(canvas.mapBubbles).toBeUndefined();
	});
});
