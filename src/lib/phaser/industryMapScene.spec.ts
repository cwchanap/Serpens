import { beforeEach, describe, expect, test, vi } from 'vitest';
import {
	getIndustryMaterialArt,
	INDUSTRIAL_BUILDING_ART,
	INDUSTRY_MATERIAL_ART_LIST,
	MAP_BUBBLE_ART_LIST,
	UI_ICON_ART
} from '../assets/gameArt';
import type { IndustryMapBuildingRender, IndustryMapSnapshot } from '../game/industryMapRender';
import { createIndustryMapSnapshot } from '../game/industryMapRender';
import type { MapActivityBatch } from '../game/mapActivityFeedback';
import {
	createIndustryPlacementPreview,
	resolveIndustryPlacementAnchorTileId
} from '../game/placementPreview';
import { createNewGame } from '../game/state';
import type { IndustrialBuildingTypeId } from '../game/types';
import { MAP_BUBBLE_RISE } from './mapBubbles';
import { footprintOutline, tileCenter, tileToMap } from './mapProjection';
import type { MapFootprint } from './mapProjection';
import { createMapSceneMock, createMeasuredPicture } from './mapSceneMock';
import type { MockObject } from './mapSceneMock';
import { MAP_VIEW_DEPTH, SEE_THROUGH_ALPHA } from './mapView';

vi.mock('$app/paths', () => ({ asset: (path: string) => path }));
vi.mock('phaser', () => ({
	default: { Scene: class {}, Scenes: { Events: { SHUTDOWN: 'shutdown' } } }
}));

import { IndustryMapScene, railArtForConnections } from './industryMapScene';

const BUILDING_PICTURE = createMeasuredPicture(96, { left: 16, top: 6, right: 80, bottom: 86 });
const PREVIEW_VALID = 0x6b7e3a;
const PREVIEW_INVALID = 0x8e2a1f;
const PREVIEW_RESOURCE = 0xf2c14e;
const OCCUPIED = 0x0f766e;

const box = (x: number, y: number, size = 2): MapFootprint => ({ x, y, width: size, height: size });

function makeBuilding(
	id: string,
	x: number,
	y: number,
	status: IndustryMapBuildingRender['status'] = 'produced',
	need: IndustryMapBuildingRender['need'] = null
): IndustryMapBuildingRender {
	return {
		id,
		name: id,
		typeId: 'grain-farm',
		tileId: `t-${x}-${y}`,
		x,
		y,
		...size2,
		status,
		need
	};
}
const size2 = { width: 2, height: 2 };

const RAIL_NEED: NonNullable<IndustryMapBuildingRender['need']> = {
	kind: 'industry-rail-disconnected',
	picture: UI_ICON_ART.rail,
	tone: 'danger'
};

function bubbleContainers(mock: ReturnType<typeof createMapSceneMock>): MockObject[] {
	return mock
		.live('container')
		.filter((object) => (object.last('setDepth')?.[0] as number) >= MAP_VIEW_DEPTH.bubbles);
}

function makeSnapshot(overrides: Partial<IndustryMapSnapshot> = {}): IndustryMapSnapshot {
	const width = 12;
	const height = 12;
	return {
		cityId: 'city-1',
		width,
		height,
		selectedTileId: null,
		placementPreview: null,
		tiles: Array.from({ length: width * height }, (_, index) => {
			const x = index % width;
			const y = Math.floor(index / width);
			return {
				id: `t-${x}-${y}`,
				x,
				y,
				terrain: 'industrial',
				resource: null,
				locked: false,
				selected: false,
				occupied: false
			};
		}),
		buildings: [],
		rails: [],
		railPreview: null,
		...overrides
	};
}

/** A snapshot with some tiles changed, by tile id. */
function withTiles(
	changes: Record<string, Partial<IndustryMapSnapshot['tiles'][number]>>,
	overrides: Partial<IndustryMapSnapshot> = {}
): IndustryMapSnapshot {
	const snapshot = makeSnapshot(overrides);
	return {
		...snapshot,
		tiles: snapshot.tiles.map((tile) => ({ ...tile, ...changes[tile.id] }))
	};
}

function setup(
	snapshot: IndustryMapSnapshot | null = makeSnapshot(),
	options: { hasTexture?: (key: string) => boolean; isCanvasExposed?: () => boolean } = {}
) {
	const { hasTexture, isCanvasExposed = () => true } = options;
	const mock = createMapSceneMock({ hasTexture });
	const scene = new IndustryMapScene({ measurePicture: () => BUILDING_PICTURE, isCanvasExposed });
	Object.assign(scene, mock.services);
	const events: unknown[] = [];
	scene.setEventHandler((event) => events.push(event));
	if (snapshot) scene.updateSnapshot(snapshot);
	scene.create();
	events.length = 0;

	const atDepth = (depth: number, kind: MockObject['kind']) =>
		mock.live(kind).filter((object) => object.last('setDepth')?.[0] === depth);
	const layer = (depth: number) => atDepth(depth, 'container')[0]!;
	return {
		mock,
		scene,
		events,
		canvas: mock.canvas.dataset,
		ground: layer(MAP_VIEW_DEPTH.ground),
		rails: layer(MAP_VIEW_DEPTH.ground + 1),
		preview: layer(MAP_VIEW_DEPTH.ground + 2).children[0]!,
		railPreview: layer(MAP_VIEW_DEPTH.pictures + 1).children[0]!,
		tracks: layer(MAP_VIEW_DEPTH.outlines - 2).children[0]!,
		footprints: atDepth(MAP_VIEW_DEPTH.outlines - 1, 'graphics')[0]!,
		outlines: atDepth(MAP_VIEW_DEPTH.outlines, 'graphics')[0]!,
		markers: atDepth(MAP_VIEW_DEPTH.outlines + 1, 'graphics')[0]!,
		pictures: (path: string) =>
			mock.live('image').filter((image) => image.textureKey?.includes(path)),
		tapTile: (x: number, y: number) => mock.tap(mock.toScreen(tileCenter(x, y))),
		hoverTile: (x: number, y: number) => mock.move(mock.toScreen(tileCenter(x, y)))
	};
}

/** The tiles that a preview fills, as 'x,y' with the fill colour. Fails on a tile filled twice. */
function filledTiles(graphics: MockObject): Map<string, number> {
	const filled = new Map<string, number>();
	const cleared = graphics.calls.map(([name]) => name).lastIndexOf('clear');
	let color = 0;
	for (const [name, ...args] of graphics.calls.slice(cleared + 1)) {
		if (name === 'fillStyle') color = args[0] as number;
		if (name !== 'fillRect') continue;
		const key = `${Math.floor(args[0] as number)},${Math.floor(args[1] as number)}`;
		if (filled.has(key)) throw new Error(`Tile ${key} is filled twice`);
		filled.set(key, color);
	}
	return filled;
}

/** Outlined footprints with the line colour. The outline is inset, so only the middle is compared. */
function outlinedCenters(graphics: MockObject): { x: number; y: number; color: number }[] {
	const cleared = graphics.calls.map(([name]) => name).lastIndexOf('clear');
	let color = 0;
	const outlined: { x: number; y: number; color: number }[] = [];
	for (const [name, ...args] of graphics.calls.slice(cleared + 1)) {
		if (name === 'lineStyle') color = args[1] as number;
		if (name !== 'strokePoints') continue;
		outlined.push({ ...middle(args[0] as { x: number; y: number }[]), color });
	}
	return outlined;
}

function middle(points: { x: number; y: number }[]) {
	const sum = (axis: 'x' | 'y') => points.reduce((total, point) => total + point[axis], 0);
	return { x: Math.round(sum('x') / points.length), y: Math.round(sum('y') / points.length) };
}

const middleOf = (footprint: MapFootprint) => middle(footprintOutline(footprint, 0));

describe('scene life', () => {
	test('preloads what is not loaded yet, materials included', () => {
		const loaded = `industry:${INDUSTRY_MATERIAL_ART_LIST[0]}`;
		const { mock, scene } = setup(null, { hasTexture: (key) => key === loaded });
		scene.preload();
		expect(mock.loaded).not.toContain(loaded);
		expect(mock.loaded).toEqual(
			expect.arrayContaining(INDUSTRY_MATERIAL_ART_LIST.slice(1).map((path) => `industry:${path}`))
		);
	});

	test('preloads bubble art once, without repeating the warehouse or electronic accessories', () => {
		const { mock, scene } = setup(null, { hasTexture: () => false });
		scene.preload();

		expect(new Set(mock.loaded).size).toBe(mock.loaded.length);
		for (const path of MAP_BUBBLE_ART_LIST) {
			expect(mock.loaded).toContain(`industry:${path}`);
		}
		const warehouse = `industry:${INDUSTRIAL_BUILDING_ART.warehouse}`;
		const accessories = `industry:${MAP_BUBBLE_ART_LIST.find((path) =>
			path.endsWith('electronic-accessories.png')
		)}`;
		expect(mock.loaded.filter((key) => key === warehouse)).toHaveLength(1);
		expect(mock.loaded.filter((key) => key === accessories)).toHaveLength(1);
	});

	test('takes a snapshot before create() and reports sceneReady once, at the end', () => {
		const mock = createMapSceneMock();
		const scene = new IndustryMapScene({ measurePicture: () => null });
		Object.assign(scene, mock.services);
		const handler = vi.fn(() => mock.canvas.dataset.industryBuildingCount);
		scene.setEventHandler(handler);
		scene.updateSnapshot(makeSnapshot({ buildings: [makeBuilding('b-1', 2, 2)] }));
		scene.setKeyboardEnabled(false);
		scene.setShowTracks(false);
		expect(handler).not.toHaveBeenCalled();

		scene.create();
		expect(handler.mock.calls).toEqual([[{ type: 'sceneReady' }]]);
		expect(handler).toHaveReturnedWith('1');
	});

	test('does nothing without a snapshot', () => {
		const { scene, tapTile, events, canvas } = setup(null);
		scene.update(1000, 16);
		tapTile(2, 2);
		expect(events).toEqual([]);
		expect(canvas.industryBuildingCount).toBeUndefined();
	});

	test('shutdown removes every object and listener, and a new start draws again', () => {
		const { mock, scene, canvas } = setup(makeSnapshot({ buildings: [makeBuilding('b-1', 2, 2)] }));
		scene.showMapActivity(batch(4, 'b-1'));
		scene.update(1000);
		mock.sceneEvents.emit('shutdown');

		expect(mock.live('graphics').filter((object) => object.last('setDepth'))).toEqual([]);
		expect(mock.live('container')).toEqual([]);
		expect(mock.live('image').filter((image) => image.textureKey?.includes('materials'))).toEqual(
			[]
		);
		expect([mock.input.count(), mock.keyboard.count(), mock.scaleEvents.count()]).toEqual([
			0, 0, 0
		]);
		expect(canvas.mapActivitySequence).toBeUndefined();
		expect(canvas.mapActivityTargetIds).toBeUndefined();

		scene.create();
		const restarted = mock
			.live('container')
			.find((object) => object.last('setDepth')?.[0] === MAP_VIEW_DEPTH.ground);
		expect(restarted?.length).toBe(144);
	});
});

describe('input', () => {
	test('a tap selects the tile, and a building by its picture', () => {
		const { tapTile, mock, events } = setup(
			makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4)] })
		);
		tapTile(1, 7);
		const roof = tileToMap(6, 6);
		mock.tap(mock.toScreen({ x: roof.x, y: roof.y - 100 }));
		expect(events).toEqual([
			{ type: 'tileSelected', tileId: 't-1-7' },
			{ type: 'tileSelected', tileId: 't-4-4' }
		]);
	});

	test('Escape and right-click cancel a build, and Escape waits while the keyboard is off', () => {
		const { mock, scene, events } = setup();
		mock.keyboard.emit('keydown-ESC', new Event('keydown'));
		mock.tap({ x: 500, y: 300 }, { button: 2, leftButtonDown: () => false });
		expect(events).toEqual([{ type: 'buildCancelled' }, { type: 'buildCancelled' }]);

		scene.setKeyboardEnabled(false);
		mock.keyboard.emit('keydown-ESC', new Event('keydown'));
		expect(events).toHaveLength(2);
	});

	test('frames the map beside the game frame, also when the frame is known before the scene', () => {
		const margin = { top: 100, right: 20, bottom: 300, left: 100 };
		const { mock, scene } = setup(null);
		const middle = () => mock.toScreen(tileToMap(6, 6));
		scene.setFrameMargin(margin);
		scene.updateSnapshot(makeSnapshot());
		expect(middle()).toEqual({ x: expect.closeTo(540), y: expect.closeTo(200) });
		scene.setFrameMargin({ ...margin, bottom: 100 });
		expect(middle()).toEqual({ x: expect.closeTo(540), y: expect.closeTo(300) });

		const early = createMapSceneMock();
		const second = new IndustryMapScene({ measurePicture: () => BUILDING_PICTURE });
		Object.assign(second, early.services);
		second.setFrameMargin(margin);
		second.updateSnapshot(makeSnapshot());
		second.create();
		const { x, y } = early.toScreen(tileToMap(6, 6));
		expect({ x, y }).toEqual({ x: expect.closeTo(540), y: expect.closeTo(200) });
	});

	test('the pan keys move the camera', () => {
		const { mock, scene } = setup();
		const before = mock.center().x;
		mock.keys.D.isDown = true;
		scene.update(0, 100);
		expect(mock.center().x).toBeGreaterThan(before);
	});
});

describe('ground, rail and pictures', () => {
	test('draws one picture per tile, darker where the land is locked', () => {
		const { ground, canvas } = setup(withTiles({ 't-3-0': { locked: true } }));
		expect(ground.length).toBe(144);
		expect(ground.children.filter((image) => image.last('setTint')).length).toBe(1);
		expect(ground.children[3]!.last('setTint')).toEqual([0x8a909c]);
		expect(canvas).toMatchObject({
			industryTerrainAssetMode: 'image',
			industryTerrainSpriteCount: '144'
		});
	});

	test('reports missing art instead of drawing stand-ins', () => {
		const { ground, rails, canvas } = setup(
			withTiles(
				{ 't-0-2': { resource: 'grain-field' } },
				{ buildings: [makeBuilding('b-1', 2, 2)], rails: [rail(1, 1)] }
			),
			{ hasTexture: () => false }
		);
		expect([ground.length, rails.length]).toEqual([0, 0]);
		expect(canvas).toMatchObject({
			industryTerrainAssetMode: 'missing',
			industryTerrainSpriteCount: '0',
			industryResourceCount: '1',
			industryResourceSpriteCount: '0',
			industryBuildingCount: '1',
			industryBuildingSpriteCount: '0',
			railCellCount: '1',
			railSpriteCount: '0'
		});
	});

	test('redraws the ground only for another map', () => {
		const { scene, ground } = setup();
		const [first] = ground.children;
		scene.updateSnapshot(
			withTiles({ 't-2-2': { occupied: true } }, { buildings: [makeBuilding('b-1', 2, 2)] })
		);
		expect(ground.children[0]).toBe(first);
		scene.updateSnapshot(makeSnapshot({ cityId: 'city-2' }));
		expect(ground.children[0]).not.toBe(first);
		expect(ground.length).toBe(144);
	});

	test('stands buildings and free resources on the map, not a resource under a building', () => {
		const { pictures, canvas } = setup(
			withTiles(
				{
					't-0-2': { resource: 'grain-field' },
					't-4-4': { resource: 'grain-field', occupied: true }
				},
				{ buildings: [makeBuilding('b-1', 4, 4)] }
			)
		);
		expect(pictures('/buildings/')).toHaveLength(1);
		expect(pictures('/resources/')).toHaveLength(1);
		expect(canvas).toMatchObject({
			industryResourceCount: '2',
			industryResourceSpriteCount: '1',
			industryBuildingSpriteCount: '1'
		});
	});

	test('turns rail pieces with the ground and tints busy ones', () => {
		const { rails, canvas } = setup(
			makeSnapshot({
				rails: [rail(1, 1, 5), rail(2, 1, 10, 0.75), rail(3, 1, 12, 1), rail(4, 1, 10, 0.74)]
			})
		);
		expect(rails.children.map((image) => image.last('setAngle'))).toEqual([
			[135],
			[45],
			[135],
			[45]
		]);
		expect(rails.children.map((image) => image.last('setTint')?.[0])).toEqual([
			undefined,
			0xf59e0b,
			0xef4444,
			undefined
		]);
		expect(canvas).toMatchObject({ railCellCount: '4', railSpriteCount: '4' });
	});

	test('drops rail that is gone', () => {
		const { scene, rails } = setup(makeSnapshot({ rails: [rail(1, 1), rail(2, 1)] }));
		scene.updateSnapshot(makeSnapshot({ rails: [rail(2, 1)] }));
		expect(rails.length).toBe(1);
	});
});

describe('Show tracks', () => {
	test('tints every track cell and lets a click through a building', () => {
		const { scene, tracks, pictures, tapTile, events } = setup(
			makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4)], rails: [rail(3, 3), rail(4, 3)] })
		);
		expect(tracks.drawn('fillRect')).toEqual([]);
		tapTile(3, 3);

		scene.setShowTracks(true);
		expect([...filledTiles(tracks).keys()]).toEqual(['3,3', '4,3']);
		expect(pictures('/buildings/')[0]!.last('setAlpha')).toEqual([SEE_THROUGH_ALPHA]);
		tapTile(3, 3);

		scene.setShowTracks(false);
		expect(tracks.drawn('fillRect')).toEqual([]);
		expect(pictures('/buildings/')[0]!.last('setAlpha')?.[0] ?? 1).toBe(1);
		expect(events).toEqual([
			{ type: 'tileSelected', tileId: 't-4-4' },
			{ type: 'tileSelected', tileId: 't-3-3' }
		]);
	});
});

describe('placing', () => {
	test('fills each tile once: valid, or invalid where no valid site covers it', () => {
		const { preview, canvas } = setup(
			makeSnapshot({
				placementPreview: {
					validTileIds: ['t-2-2', 't-3-2', 'gone'],
					invalidTileIds: ['t-4-2', 't-11-11']
				}
			})
		);
		const filled = filledTiles(preview);
		const withColor = (color: number) =>
			[...filled].filter(([, own]) => own === color).map(([key]) => key);
		expect(withColor(PREVIEW_VALID).sort()).toEqual(['2,2', '2,3', '3,2', '3,3', '4,2', '4,3']);
		expect(withColor(PREVIEW_INVALID).sort()).toEqual(['11,11', '5,2', '5,3']);
		expect(canvas).toMatchObject({
			placementPreviewMode: 'active',
			placementPreviewEmphasis: 'none',
			placementValidTileCount: '3',
			placementInvalidTileCount: '2'
		});
	});

	test('clears the preview again', () => {
		const { scene, preview, footprints, canvas } = setup(
			makeSnapshot({ placementPreview: { validTileIds: ['t-2-2'], invalidTileIds: [] } })
		);
		scene.updateSnapshot(makeSnapshot());
		expect(filledTiles(preview).size).toBe(0);
		expect(footprints.drawn('strokePoints')).toEqual([]);
		expect(canvas).toMatchObject({
			placementPreviewMode: 'inactive',
			placementValidTileCount: '0',
			placementInvalidTileCount: '0'
		});
	});

	test('outlines buildings only while placing, and lets a click through them', () => {
		const buildings = [makeBuilding('b-1', 4, 4)];
		const { scene, footprints, pictures, tapTile, events } = setup(makeSnapshot({ buildings }));
		expect(footprints.drawn('strokePoints')).toEqual([]);

		scene.updateSnapshot(
			makeSnapshot({
				buildings,
				placementPreview: { validTileIds: ['t-2-2'], invalidTileIds: [] }
			})
		);
		expect(outlinedCenters(footprints)).toEqual([{ ...middleOf(box(4, 4)), color: OCCUPIED }]);
		expect(pictures('/buildings/')[0]!.last('setAlpha')).toEqual([SEE_THROUGH_ALPHA]);
		tapTile(3, 3);
		expect(events).toEqual([{ type: 'tileSelected', tileId: 't-3-3' }]);
	});

	test('a click on the top of a resource picture means its tile, except with Show tracks', () => {
		const { scene, tapTile, events } = setup(
			withTiles(
				{ 't-4-4': { resource: 'water-source' } },
				{
					placementPreview: {
						validTileIds: ['t-4-4'],
						invalidTileIds: [],
						requiredResource: 'water-source'
					}
				}
			)
		);
		tapTile(3, 3);
		scene.updateSnapshot(withTiles({ 't-4-4': { resource: 'water-source' } }));
		tapTile(3, 3);
		scene.setShowTracks(true);
		tapTile(3, 3);
		expect(events).toEqual([
			{ type: 'tileSelected', tileId: 't-4-4' },
			{ type: 'tileSelected', tileId: 't-4-4' },
			{ type: 'tileSelected', tileId: 't-3-3' }
		]);
	});

	test('a click goes through a resource picture that the building does not need', () => {
		const { pictures, tapTile, events } = setup(
			withTiles(
				{ 't-4-4': { resource: 'grain-field' } },
				{ placementPreview: { validTileIds: ['t-3-3'], invalidTileIds: [] } }
			)
		);
		expect(pictures('/resources/')[0]!.last('setAlpha')).toEqual([SEE_THROUGH_ALPHA]);
		tapTile(3, 3);
		expect(events).toEqual([{ type: 'tileSelected', tileId: 't-3-3' }]);
	});

	test('marks the sites of a building that needs a resource', () => {
		const { preview, footprints, canvas } = setup(
			makeSnapshot({
				placementPreview: {
					validTileIds: ['t-2-2'],
					invalidTileIds: ['t-6-6'],
					requiredResource: 'water-source'
				}
			})
		);
		expect(filledTiles(preview).get('2,2')).toBe(PREVIEW_RESOURCE);
		expect(filledTiles(preview).get('6,6')).toBe(PREVIEW_INVALID);
		expect(outlinedCenters(footprints)).toEqual([
			{ ...middleOf(box(2, 2)), color: PREVIEW_RESOURCE }
		]);
		expect(canvas.placementPreviewEmphasis).toBe('resource');
	});

	test('brings a covered site into view once per placement', () => {
		const pump = makeSnapshot({
			placementPreview: {
				validTileIds: ['t-10-0'],
				invalidTileIds: [],
				requiredResource: 'water-source'
			}
		});
		const { mock, scene } = setup(makeSnapshot(), { isCanvasExposed: () => false });
		const site = middleOf(box(10, 0));
		const isCentred = () =>
			Math.abs(mock.center().x - site.x) < 1 && Math.abs(mock.center().y - site.y) < 1;
		scene.updateSnapshot(pump);
		scene.update(0, 16);
		expect(isCentred()).toBe(true);

		mock.dragBy(200, 0);
		scene.updateSnapshot({ ...pump, selectedTileId: 't-1-1' });
		scene.update(16, 16);
		expect(isCentred()).toBe(false);

		scene.updateSnapshot(makeSnapshot());
		scene.updateSnapshot(pump);
		scene.update(32, 16);
		expect(isCentred()).toBe(true);
	});

	test.each([
		['water-pump', 'the only pump site'],
		['warehouse', 'overlapping sites']
	] as [IndustrialBuildingTypeId, string][])(
		'hover outlines the site that a click uses: %s, %s',
		(buildingTypeId) => {
			const game = { ...createNewGame('convenience', 42), cash: 5_000_000 };
			const city = game.industryCities[0]!;
			const placement = createIndustryPlacementPreview({
				game,
				buildingTypeId,
				financeCommandAvailable: true
			});
			const valid = new Set(placement.validTileIds);
			const tileAt = (x: number, y: number) =>
				city.tiles.find((tile) => tile.x === x && tile.y === y);
			const covered = placement.validTileIds.flatMap((id) => {
				const { x, y } = city.tiles.find((tile) => tile.id === id)!;
				return [tileAt(x, y)!, tileAt(x + 1, y)!, tileAt(x, y + 1)!, tileAt(x + 1, y + 1)!];
			});
			// All four cells of the pump's site, or cells of several sites: anchors and other cells.
			const shared = covered.filter((tile) => covered.filter((other) => other === tile).length > 1);
			const clicks =
				buildingTypeId === 'water-pump'
					? covered
					: [
							...shared.filter((tile) => valid.has(tile.id)).slice(0, 6),
							...shared.filter((tile) => !valid.has(tile.id)).slice(0, 6)
						];
			expect(clicks.length).toBeGreaterThanOrEqual(4);

			const { mock, outlines, hoverTile } = setup(createIndustryMapSnapshot(game, null, placement));
			for (const { id, x, y } of clicks) {
				const target = tileCenter(x, y);
				mock.dragBy(mock.center().x - target.x, mock.center().y - target.y);
				hoverTile(x, y);
				const anchor = city.tiles.find(
					(tile) => tile.id === resolveIndustryPlacementAnchorTileId(placement, city, id)
				)!;
				expect(outlinedCenters(outlines)).toEqual([
					expect.objectContaining(middleOf(box(anchor.x, anchor.y)))
				]);
			}
		}
	);
});

describe('rail routing', () => {
	test('fills new and reused cells in different colours, above the buildings', () => {
		const { railPreview, preview } = setup(
			makeSnapshot({
				railPreview: {
					cells: [
						{ x: 1, y: 1, isNew: true },
						{ x: 2, y: 1, isNew: false }
					]
				}
			})
		);
		expect([...filledTiles(railPreview)]).toEqual([
			['1,1', PREVIEW_VALID],
			['2,1', 0x94a3b8]
		]);
		expect(filledTiles(preview).size).toBe(0);
	});

	test('lets a waypoint pass through a resource picture', () => {
		const { tapTile, events } = setup(
			withTiles({ 't-4-4': { resource: 'water-source' } }, { railPreview: { cells: [] } })
		);
		tapTile(3, 3);
		expect(events).toEqual([{ type: 'tileSelected', tileId: 't-3-3' }]);
	});

	test('keeps buildings solid, so that a route can end on a roof', () => {
		const { tapTile, events } = setup(
			makeSnapshot({
				buildings: [makeBuilding('b-1', 4, 4)],
				railPreview: { cells: [{ x: 3, y: 3, isNew: true }] }
			})
		);
		tapTile(3, 3);
		expect(events).toEqual([{ type: 'tileSelected', tileId: 't-4-4' }]);
	});
});

describe('hover and selection', () => {
	test('outlines the whole building or the single tile', () => {
		const { outlines, hoverTile, scene } = setup(
			makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4)] })
		);
		const centers = () => outlinedCenters(outlines).map(({ x, y }) => ({ x, y }));
		hoverTile(5, 5);
		expect(centers()).toEqual([middleOf(box(4, 4))]);
		hoverTile(1, 7);
		expect(centers()).toEqual([middleOf(box(1, 7, 1))]);

		scene.updateSnapshot(
			makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4)], selectedTileId: 't-5-4' })
		);
		expect(centers()).toContainEqual(middleOf(box(4, 4)));
		scene.updateSnapshot(makeSnapshot({ selectedTileId: 'gone' }));
		expect(centers()).toEqual([middleOf(box(1, 7, 1))]);
	});
});

function rail(x: number, y: number, connections = 10, utilization = 0) {
	return { x, y, level: 1, connections, utilization };
}

function batch(seq: number, ...entityIds: string[]): MapActivityBatch {
	return {
		seq,
		activities: entityIds.map((entityId) => ({
			kind: 'production',
			cityId: 'city-1',
			entityId,
			materialId: 'grain'
		}))
	};
}

describe('activity pulses', () => {
	const RING = 0xf5c542;
	const material = getIndustryMaterialArt('grain');
	const withBuildings = (...buildings: IndustryMapBuildingRender[]) => makeSnapshot({ buildings });
	const farm = makeBuilding('b-1', 0, 0);

	function start(
		snapshot = withBuildings(farm),
		hasTexture: (key: string) => boolean = () => true
	) {
		const harness = setup(snapshot, { hasTexture });
		return {
			...harness,
			images: () => harness.pictures(material),
			/** The rings of a frame: their outline points and style. */
			frame(time: number) {
				harness.scene.update(time);
				return harness.markers.drawn('strokePoints').map((args, index) => ({
					points: JSON.stringify(args[0]),
					style: harness.markers.drawn('lineStyle').filter(([, color]) => color === RING)[index]
				}));
			}
		};
	}

	test('rings the footprint and puts the material on its right corner, for 600 ms', () => {
		const { scene, frame, images, canvas } = start();
		scene.showMapActivity(batch(7, 'b-1'));
		expect(frame(1000)).toHaveLength(1);
		const first = frame(1000);
		const later = frame(1300);
		expect(later).not.toEqual(first);
		expect(images()).toHaveLength(1);
		expect(images()[0]).toMatchObject(tileToMap(2, 0));
		expect(frame(1600)).toEqual([]);
		expect(images()).toEqual([]);
		// The batch stays on the canvas after the pulse.
		expect(canvas).toMatchObject({ mapActivitySequence: '7', mapActivityTargetIds: 'b-1' });
	});

	test('does not start again on a later draw', () => {
		const { scene, frame } = start();
		scene.showMapActivity(batch(1, 'b-1'));
		frame(1000);
		frame(1600);
		scene.updateSnapshot(withBuildings(farm));
		expect(frame(1700)).toEqual([]);
	});

	test('draws the ring without a picture when the material art is missing', () => {
		const { scene, frame, images } = start(undefined, (key) => !key.includes(material));
		scene.showMapActivity(batch(1, 'b-1'));
		expect(frame(1000)).toHaveLength(1);
		expect(images()).toEqual([]);
	});

	test('draws every producer of a large batch', () => {
		const buildings = Array.from({ length: 10 }, (_, index) =>
			makeBuilding(`b-${index}`, (index % 5) * 2, index < 5 ? 0 : 4)
		);
		const { scene, frame, images } = start(withBuildings(...buildings));
		scene.showMapActivity(batch(1, ...buildings.map(({ id }) => id)));
		expect(frame(1000)).toHaveLength(10);
		expect(images()).toHaveLength(10);
	});

	test('waits for a building that a later snapshot brings, or runs out', () => {
		const { scene, frame } = start(withBuildings());
		scene.showMapActivity(batch(1, 'b-1'));
		expect(frame(1000)).toEqual([]);
		scene.updateSnapshot(withBuildings(farm));
		expect(frame(1100)).toHaveLength(1);
		scene.showMapActivity(batch(2, 'ghost'));
		frame(1200);
		frame(1900);
		scene.updateSnapshot(withBuildings(farm, makeBuilding('ghost', 4, 4)));
		expect(frame(1900)).toEqual([]);
	});

	test('a snapshot before the first frame does not start the clock', () => {
		const { scene, frame, markers } = start(withBuildings());
		scene.showMapActivity(batch(1, 'b-1'));
		scene.updateSnapshot(withBuildings(farm));
		expect(markers.drawn('strokePoints')).toEqual([]);
		expect(frame(5000)).toHaveLength(1);
		expect(frame(5300)).toHaveLength(1);
		expect(frame(5600)).toEqual([]);
	});

	test('a pause: older pulses run out, and a new one before the next frame is shown', () => {
		const { scene, frame } = start();
		frame(1000);
		scene.showMapActivity(batch(1, 'b-1'));
		expect(frame(62_000)).toEqual([]);

		scene.resetFrameClock();
		scene.showMapActivity(batch(2, 'b-1'));
		expect(frame(99_000)).toHaveLength(1);
		expect(frame(99_600)).toEqual([]);
	});

	test('a repeat for a pulsing building keeps the first start', () => {
		const { scene, frame } = start();
		scene.showMapActivity(batch(1, 'b-1'));
		frame(1000);
		scene.showMapActivity(batch(2, 'b-1'));
		expect(frame(1300)).toHaveLength(1);
		expect(frame(1600)).toEqual([]);
	});

	test.each([
		['its building is demolished', withBuildings()],
		['the city changes', makeSnapshot({ cityId: 'city-2', buildings: [farm] })]
	])('ends when %s', (_, next) => {
		const { scene, frame, images } = start();
		scene.showMapActivity(batch(1, 'b-1'));
		frame(1000);
		scene.updateSnapshot(next);
		expect(images()).toEqual([]);
		expect(frame(1100)).toEqual([]);
	});

	test('reduced motion keeps ring and picture still', () => {
		const { scene, frame, images } = start();
		scene.setReducedMotion(true);
		scene.showMapActivity(batch(1, 'b-1'));
		const frames = [1000, 1200, 1599].map((time) => {
			const rings = frame(time);
			return JSON.stringify([rings, images()[0]!.last('setAlpha')]);
		});
		expect(new Set(frames).size).toBe(1);
	});
});

describe('status markers', () => {
	type Status = IndustryMapBuildingRender['status'];
	const RADIUS = 12;

	function drawMarker(status: Status) {
		const harness = setup(makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4, status)] }));
		harness.scene.update(500);
		const [x, y, radius] = harness.markers.drawn('strokeCircle')[0] as [number, number, number];
		return { ...harness, x, y, radius };
	}

	let zoomed: ReturnType<typeof drawMarker>;
	beforeEach(() => {
		zoomed = drawMarker('blocked');
	});

	test('sits above the picture, as large on screen at every zoom, and publishes its place', () => {
		const { mock, scene, markers, canvas, pictures } = zoomed;
		const front = tileToMap(6, 6);
		expect(pictures('/buildings/')).toHaveLength(1);
		for (const wheel of [-5000, 5000]) {
			mock.input.emit('wheel', null, [], 0, wheel);
			scene.update(600);
			const [x, y, radius] = markers.drawn('fillCircle')[0] as [number, number, number];
			expect(x).toBe(front.x);
			expect(y).toBeLessThan(front.y - 128);
			expect(radius * mock.camera.zoom).toBeCloseTo(RADIUS);
			expect(JSON.parse(canvas.industryStatusMarkers!)).toEqual([
				{ id: 'b-1', x: Math.round(x), y: Math.round(y) }
			]);
		}
	});

	test.each([
		['idle', 0xb8a271],
		['produced', 0x4b5a2b],
		['imported-inputs', 0xb8862f]
	] as [Status, number][])('%s is a plain dot in its colour', (status, color) => {
		const { markers } = drawMarker(status);
		expect(markers.drawn('fillStyle')).toEqual([[color, 0.98]]);
		expect([markers.drawn('lineBetween'), markers.drawn('fillRect')]).toEqual([[], []]);
	});

	test('blocked has a cross and stalled two bars, inside the dot', () => {
		const inside = (marker: ReturnType<typeof drawMarker>, corners: [number, number][]) =>
			corners.every(([x, y]) => Math.hypot(x - marker.x, y - marker.y) < marker.radius);

		const lines = zoomed.markers.drawn('lineBetween') as [number, number, number, number][];
		expect(lines).toHaveLength(2);
		expect(zoomed.markers.drawn('fillRect')).toEqual([]);
		for (const [x1, y1, x2, y2] of lines) {
			expect([(x1 + x2) / 2, (y1 + y2) / 2]).toEqual([
				expect.closeTo(zoomed.x),
				expect.closeTo(zoomed.y)
			]);
			expect(
				inside(zoomed, [
					[x1, y1],
					[x2, y2]
				])
			).toBe(true);
		}

		const stalled = drawMarker('stalled');
		const bars = stalled.markers.drawn('fillRect') as [number, number, number, number][];
		expect(bars).toHaveLength(2);
		expect(stalled.markers.drawn('lineBetween')).toEqual([]);
		for (const [x, y, width, height] of bars) {
			expect(height).toBeGreaterThan(width);
			expect(
				inside(stalled, [
					[x, y],
					[x + width, y + height]
				])
			).toBe(true);
		}
	});

	test('a marker never takes a tap', () => {
		const { mock, x, y, events } = zoomed;
		mock.tap(mock.toScreen({ x, y: y - 8 }));
		expect(events).toHaveLength(1);
		expect(events).not.toContainEqual({ type: 'tileSelected', tileId: 't-4-4' });
	});
});

describe('need bubbles and status dots', () => {
	const statusIds = (canvas: Record<string, string>) =>
		(JSON.parse(canvas.industryStatusMarkers!) as { id: string }[]).map(({ id }) => id);

	test('shows a bubble for a need, publishes its center, replaces only that dot and opens its building', () => {
		const keep = makeBuilding('b-keep', 1, 1, 'stalled');
		const needed = makeBuilding('b-need', 4, 4, 'blocked', RAIL_NEED);
		const { mock, canvas, events, markers, outlines } = setup(
			makeSnapshot({ buildings: [keep, needed] })
		);

		expect(canvas.mapBubbleCount).toBe('1');
		const containers = bubbleContainers(mock);
		expect(containers).toHaveLength(1);
		const container = containers[0]!;
		expect(container.last('setDepth')![0]).toBeGreaterThan(MAP_VIEW_DEPTH.outlines + 1);
		const list = JSON.parse(canvas.mapBubbles!) as {
			id: string;
			picture: string;
			x: number;
			y: number;
		}[];
		expect(list).toEqual([
			{
				id: 'b-need',
				picture: RAIL_NEED.picture,
				x: Math.round(container.x),
				y: Math.round(container.y - MAP_BUBBLE_RISE / mock.camera.zoom)
			}
		]);

		const image = container.children.find((child) => child.kind === 'image')!;
		expect(image.textureKey).toBe(`industry:${RAIL_NEED.picture}`);
		expect(statusIds(canvas)).toEqual(['b-keep']);
		expect(markers.drawn('fillCircle')).toHaveLength(1);

		mock.move(mock.toScreen({ x: list[0]!.x, y: list[0]!.y }));
		expect(outlinedCenters(outlines)).toEqual([expect.objectContaining(middleOf(box(4, 4)))]);
		mock.tap(mock.toScreen({ x: list[0]!.x, y: list[0]!.y }));
		expect(events.at(-1)).toEqual({ type: 'tileSelected', tileId: 't-4-4' });
	});

	test('hides bubbles while placing, Show tracks or rail mode is on, and restores the dot', () => {
		const building = makeBuilding('b-1', 4, 4, 'stalled', RAIL_NEED);
		const base = makeSnapshot({ buildings: [building] });
		const { mock, scene, canvas, markers } = setup(base);

		expect(canvas.mapBubbleCount).toBe('1');
		expect(statusIds(canvas)).toEqual([]);
		expect(markers.drawn('fillCircle')).toEqual([]);

		scene.update(1000);
		expect(canvas.mapBubbleCount).toBe('1');

		scene.updateSnapshot({
			...base,
			placementPreview: { validTileIds: ['t-1-1'], invalidTileIds: [] }
		});
		expect(canvas.mapBubbleCount).toBe('0');
		expect(statusIds(canvas)).toEqual(['b-1']);
		expect(markers.drawn('fillCircle')).toHaveLength(1);
		expect(bubbleContainers(mock)).toEqual([]);

		scene.updateSnapshot(base);
		expect(canvas.mapBubbleCount).toBe('1');
		expect(statusIds(canvas)).toEqual([]);

		scene.setShowTracks(true);
		expect(canvas.mapBubbleCount).toBe('0');
		expect(statusIds(canvas)).toEqual(['b-1']);
		expect(markers.drawn('fillCircle')).toHaveLength(1);
		expect(bubbleContainers(mock)).toEqual([]);
		scene.setShowTracks(false);
		expect(canvas.mapBubbleCount).toBe('1');
		expect(statusIds(canvas)).toEqual([]);
		expect(markers.drawn('fillCircle')).toEqual([]);

		// Build rail pressed, before a start is picked: railPreview is still null.
		scene.setRailActive(true);
		expect(canvas.mapBubbleCount).toBe('0');
		expect(statusIds(canvas)).toEqual(['b-1']);
		expect(markers.drawn('fillCircle')).toHaveLength(1);
		expect(bubbleContainers(mock)).toEqual([]);

		// No path exists: railPreview stays null or empty while rail mode is still on.
		scene.updateSnapshot(base);
		expect(canvas.mapBubbleCount).toBe('0');
		expect(statusIds(canvas)).toEqual(['b-1']);
		scene.updateSnapshot({ ...base, railPreview: { cells: [] } });
		expect(canvas.mapBubbleCount).toBe('0');
		expect(statusIds(canvas)).toEqual(['b-1']);

		scene.setRailActive(false);
		expect(canvas.mapBubbleCount).toBe('1');
		expect(statusIds(canvas)).toEqual([]);
		expect(markers.drawn('fillCircle')).toEqual([]);
		expect(bubbleContainers(mock)).toHaveLength(1);
	});

	test('a stalled building has a dot without a need and a bubble with one', () => {
		const noNeed = setup(makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4, 'stalled')] }));
		expect(noNeed.canvas.mapBubbleCount).toBe('0');
		expect(statusIds(noNeed.canvas)).toEqual(['b-1']);
		expect(noNeed.markers.drawn('fillCircle')).toHaveLength(1);
		expect(bubbleContainers(noNeed.mock)).toEqual([]);

		const withNeed = setup(
			makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4, 'stalled', RAIL_NEED)] })
		);
		expect(withNeed.canvas.mapBubbleCount).toBe('1');
		expect(statusIds(withNeed.canvas)).toEqual([]);
		expect(withNeed.markers.drawn('fillCircle')).toEqual([]);
		expect(bubbleContainers(withNeed.mock)).toHaveLength(1);
	});

	test('shutdown leaves no bubble or bubble attribute behind', () => {
		const { mock, canvas } = setup(
			makeSnapshot({ buildings: [makeBuilding('b-1', 4, 4, 'blocked', RAIL_NEED)] })
		);
		const container = bubbleContainers(mock)[0]!;
		const image = container.children.find((child) => child.kind === 'image')!;

		mock.sceneEvents.emit('shutdown');
		expect(container.destroyed).toBe(true);
		expect(image.destroyed).toBe(true);
		expect(canvas.mapBubbleCount).toBeUndefined();
		expect(canvas.mapBubbles).toBeUndefined();
	});
});

describe('railArtForConnections', () => {
	test('four bits set (mask 15) -> cross rotated 0 degrees', () => {
		expect(railArtForConnections(15)).toEqual({ kind: 'cross', rotationDeg: 0 });
	});

	test('three bits missing N (mask 14) -> tee rotated 0 degrees', () => {
		expect(railArtForConnections(14)).toEqual({ kind: 'tee', rotationDeg: 0 });
	});

	test('three bits missing E (mask 13) -> tee rotated 90 degrees', () => {
		expect(railArtForConnections(13)).toEqual({ kind: 'tee', rotationDeg: 90 });
	});

	test('three bits missing S (mask 11) -> tee rotated 180 degrees', () => {
		expect(railArtForConnections(11)).toEqual({ kind: 'tee', rotationDeg: 180 });
	});

	test('three bits missing W (mask 7) -> tee rotated 270 degrees', () => {
		expect(railArtForConnections(7)).toEqual({ kind: 'tee', rotationDeg: 270 });
	});

	test('opposite bits E+W (mask 10) -> straight rotated 0 degrees', () => {
		expect(railArtForConnections(10)).toEqual({ kind: 'straight', rotationDeg: 0 });
	});

	test('opposite bits N+S (mask 5) -> straight rotated 90 degrees', () => {
		expect(railArtForConnections(5)).toEqual({ kind: 'straight', rotationDeg: 90 });
	});

	test('adjacent bits E+S (mask 6) -> corner rotated 0 degrees', () => {
		expect(railArtForConnections(6)).toEqual({ kind: 'corner', rotationDeg: 0 });
	});

	test('adjacent bits S+W (mask 12) -> corner rotated 90 degrees', () => {
		expect(railArtForConnections(12)).toEqual({ kind: 'corner', rotationDeg: 90 });
	});

	test('adjacent bits W+N (mask 9) -> corner rotated 180 degrees', () => {
		expect(railArtForConnections(9)).toEqual({ kind: 'corner', rotationDeg: 180 });
	});

	test('adjacent bits N+E (mask 3) -> corner rotated 270 degrees', () => {
		expect(railArtForConnections(3)).toEqual({ kind: 'corner', rotationDeg: 270 });
	});

	test('isolated/end masks 0, 2, 8 -> straight rotated 0 degrees (horizontal)', () => {
		expect(railArtForConnections(0)).toEqual({ kind: 'straight', rotationDeg: 0 });
		expect(railArtForConnections(2)).toEqual({ kind: 'straight', rotationDeg: 0 });
		expect(railArtForConnections(8)).toEqual({ kind: 'straight', rotationDeg: 0 });
	});

	test('isolated/end masks 1, 4 -> straight rotated 90 degrees (vertical)', () => {
		expect(railArtForConnections(1)).toEqual({ kind: 'straight', rotationDeg: 90 });
		expect(railArtForConnections(4)).toEqual({ kind: 'straight', rotationDeg: 90 });
	});
});
