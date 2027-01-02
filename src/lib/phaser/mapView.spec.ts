import type Phaser from 'phaser';
import { describe, expect, test, vi } from 'vitest';
import {
	clampToMap,
	footprintCenter,
	footprintDepth,
	footprintOutline,
	mapToTile,
	tileCenter,
	tileToMap
} from './mapProjection';
import type { MapFootprint, MapPoint } from './mapProjection';
import { MAP_BUBBLE_RISE, MAP_BUBBLE_SIZE, getBubbleCenter } from './mapBubbles';
import { createMapSceneMock, createMeasuredPicture } from './mapSceneMock';
import type { MockObject } from './mapSceneMock';
import {
	MapView,
	MAP_VIEW_DEPTH,
	measurePicture,
	SCENERY_FADED_ALPHA,
	SCENERY_PAINTED_SCALE,
	SEE_THROUGH_ALPHA
} from './mapView';
import type {
	MapBubble,
	MapPicture,
	MapSceneryPicture,
	MapViewOptions,
	MeasuredPicture
} from './mapView';

type Mock = ReturnType<typeof createMapSceneMock>;

const MAP = { width: 56, height: 48 };
const box = (x: number, y: number, size = 2): MapFootprint => ({ x, y, width: size, height: size });
const building = (
	x: number,
	y: number,
	{ textureKey = 'plant', seeThrough = false } = {}
): MapPicture => ({ textureKey, footprint: box(x, y), castsShadow: true, seeThrough });
const resource = (x: number, y: number): MapPicture => ({
	textureKey: 'plant',
	footprint: box(x, y, 1),
	castsShadow: false,
	seeThrough: false
});
const scenery = (
	x: number,
	y: number,
	{ textureKey = 'tree', size = 1, castsShadow = false } = {}
): MapSceneryPicture => ({ textureKey, footprint: box(x, y, size), castsShadow });

// A 96 px picture with a 60 px wide and 80 px tall visible part. Its scale on 2x2 tiles is
// 128 * 0.98 / 60 = 2.09, so the picture is 125 map pixels wide and 167 tall. The pixel in the
// top left corner of the visible part is empty, as it is beside a roof.
const PLANT = createMeasuredPicture(96, { left: 20, top: 6, right: 80, bottom: 86 }, [
	{ x: 20, y: 6 }
]);
const SCALE = (128 * 0.98) / 60;

function setup(
	overrides: Partial<MapViewOptions> & {
		width?: number;
		height?: number;
		pictures?: Record<string, MeasuredPicture>;
		textures?: Record<string, { width: number; height: number }>;
		map?: { width: number; height: number };
	} = {}
) {
	const {
		width,
		height,
		pictures = { plant: PLANT },
		textures = {},
		map = MAP,
		...options
	} = overrides;
	const mock = createMapSceneMock({
		width,
		height,
		hasTexture: (key) => key in pictures || key in textures,
		textureSizes: textures
	});
	const onTap = vi.fn();
	const onCancel = vi.fn();
	const measurePicture = vi.fn(
		(source: HTMLImageElement) => pictures[(source as unknown as { key: string }).key] ?? null
	);
	const isCanvasExposed = vi.fn(() => true);
	const view = new MapView(mock.services as unknown as Phaser.Scene, {
		pictureKeys: [...Object.keys(pictures), 'missing'],
		onTap,
		onCancel,
		getHoverFootprint: (x, y) => box(x, y, 1),
		getFirstFocus: () => null,
		measurePicture,
		isCanvasExposed,
		...options
	});
	view.setMap(map.width, map.height);
	const outlines = mock.objects.find(
		(object) => object.last('setDepth')?.[0] === MAP_VIEW_DEPTH.outlines
	)!;
	const shadowLayers = mock.objects.filter(
		(object) => object.last('setDepth')?.[0] === MAP_VIEW_DEPTH.shadows
	);
	const shadows = shadowLayers[0]!.children[0]!;
	const sceneryShadows = shadowLayers[1]!.children[0]!;
	const tapMap = (point: MapPoint) => mock.tap(mock.toScreen(point));
	return {
		mock,
		view,
		onTap,
		onCancel,
		measurePicture,
		isCanvasExposed,
		outlines,
		shadows,
		sceneryShadows,
		tapMap
	};
}

/** A map point given in picture pixels of a plant. */
function onPlant(x: number, y: number, pixel: MapPoint): MapPoint {
	const front = tileToMap(x + 2, y + 2);
	return {
		x: front.x + (pixel.x + 0.5 - 50) * SCALE,
		y: front.y + (pixel.y + 0.5 - 86) * SCALE
	};
}

describe('ground', () => {
	test('squashes a layer of turned pictures, without their outer two pixels', () => {
		const { mock, view } = setup({ pictures: { grass: PLANT } });
		const layer = view.addTileLayer(1) as unknown as ReturnType<typeof mock.live>[number];
		view.addTilePicture(layer as never, 'grass', 3, 1, 90);

		expect(layer.last('setScale')).toEqual([1, 0.5]);
		const [image] = layer.children;
		expect(image).toMatchObject({ x: 64, y: 160, textureKey: 'grass', frame: 'ground' });
		expect(mock.frames.get('grass')?.ground).toEqual([2, 2, 60, 60]);
		expect(image!.last('setAngle')).toEqual([135]);
		expect(image!.last('setDisplaySize')![0]).toBeCloseTo(45.85, 1);
	});

	test('ground graphics are drawn in tiles', () => {
		const { view } = setup();
		const graphics = view.addTileGraphics(3) as unknown as { last(name: string): unknown[] };

		expect(graphics.last('setAngle')).toEqual([45]);
		expect(graphics.last('setScale')[0]).toBeCloseTo(32 * Math.SQRT2);
	});
});

describe('standing pictures', () => {
	test('measures every picture once, when the view is created', () => {
		const { mock, view, measurePicture } = setup();
		expect(measurePicture).toHaveBeenCalledTimes(1);

		view.setPictures([building(4, 4), building(8, 8)]);
		mock.move({ x: 500, y: 300 });
		mock.tap({ x: 500, y: 300 });
		expect(measurePicture).toHaveBeenCalledTimes(1);
	});

	test('stands on the front corner, 0.98 of the footprint wide', () => {
		const { mock, view } = setup();
		view.setPictures([building(4, 6), resource(9, 9)]);

		const large = mock.live('image').find((image) => image.x === tileToMap(6, 8).x)!;
		expect(large).toMatchObject({ ...tileToMap(6, 8), frame: 'visible' });
		expect(mock.frames.get('plant')?.visible).toEqual([20, 6, 60, 80]);
		expect(large.last('setOrigin')).toEqual([0.5, 1]);
		expect((large.last('setScale')![0] as number) * 60).toBeCloseTo(125.44);
		const small = mock.live('image').find((image) => image.x === 0)!;
		expect((small.last('setScale')![0] as number) * 60).toBeCloseTo(62.72);
	});

	test('draws the building nearer the viewer on top', () => {
		const { mock, view } = setup();
		view.setPictures([building(6, 4), building(4, 4), building(4, 5)]);

		const depth = ({ x, y }: MapPoint) =>
			mock
				.live('image')
				.find((image) => image.x === x && image.y === y)!
				.last('setDepth')![0] as number;
		expect(depth(tileToMap(6, 7))).toBeGreaterThan(depth(tileToMap(6, 6)));
		expect(depth(tileToMap(8, 6))).toBeGreaterThan(depth(tileToMap(6, 7)));
		expect(depth(tileToMap(8, 6))).toBeLessThan(MAP_VIEW_DEPTH.outlines);
	});

	test('replaces the pictures and draws nothing for a missing one', () => {
		const { mock, view } = setup();
		view.setPictures([building(4, 4), building(8, 8)]);
		view.setPictures([building(4, 4), building(8, 8, { textureKey: 'missing' })]);

		expect(mock.live('image')).toHaveLength(1);
		expect(view.hasPicture('plant')).toBe(true);
		expect(view.hasPicture('missing')).toBe(false);
	});

	test('knows the top of a picture, or the back corner without one', () => {
		const { view } = setup();
		const top = view.getPictureTop('plant', box(4, 4));
		expect(top.x).toBe(0);
		expect(top.y).toBeCloseTo(192 - 80 * SCALE);
		expect(view.getPictureTop('missing', box(4, 4))).toEqual(tileToMap(4, 4));
	});

	test('a see-through picture is faint and has no shadow', () => {
		const { mock, view, shadows } = setup();
		view.setPictures([building(4, 4, { seeThrough: true }), resource(9, 9)]);
		const [faint, solid] = [...mock.live('image')].sort((a, b) => a.y - b.y);
		expect(faint!.last('setAlpha')).toEqual([SEE_THROUGH_ALPHA]);
		expect(solid!.last('setAlpha')?.[0] ?? 1).toBe(1);
		expect(shadows.drawn('fillRect')).toEqual([]);

		view.setPictures([building(4, 4), resource(9, 9)]);
		const oneShadow = shadows.drawn('fillRect').length;
		expect(oneShadow).toBeGreaterThan(0);
		view.setPictures([building(4, 4)]);
		expect(shadows.drawn('fillRect')).toHaveLength(oneShadow);
	});

	test('a missing picture has no shadow', () => {
		const { view, shadows } = setup();
		view.setPictures([building(4, 4, { textureKey: 'missing' })]);
		expect(shadows.drawn('fillRect')).toEqual([]);
	});

	test('an image without a size has nothing to measure', () => {
		expect(measurePicture({ width: 0, height: 0 } as HTMLImageElement)).toBeNull();
	});
});

describe('scenery', () => {
	const TEXTURES = {
		tree: { width: 128, height: 147 },
		tower: { width: 256, height: 258 }
	};

	test('keeps its painted size, stands in the same depth order and is never measured', () => {
		const { mock, view, measurePicture, sceneryShadows } = setup({ textures: TEXTURES });
		expect(measurePicture).toHaveBeenCalledTimes(1);
		expect(
			view.setScenery([
				scenery(4, 4, { textureKey: 'tower', size: 2, castsShadow: true }),
				scenery(10, 10, { textureKey: 'tree' })
			])
		).toBe(2);
		expect(measurePicture).toHaveBeenCalledTimes(1);
		expect(view.hasPicture('tree')).toBe(false);
		expect(mock.frames.get('tree')?.visible).toBeUndefined();

		const tower = mock.live('image').find((image) => image.textureKey === 'tower')!;
		const tree = mock.live('image').find((image) => image.textureKey === 'tree')!;
		expect(tower).toMatchObject(tileToMap(6, 6));
		expect(tower.last('setOrigin')).toEqual([0.5, 1]);
		expect(tower.last('setDisplaySize')).toEqual([
			256 * SCENERY_PAINTED_SCALE,
			258 * SCENERY_PAINTED_SCALE
		]);
		expect(tree).toMatchObject(tileToMap(11, 11));
		expect(tree.last('setOrigin')).toEqual([0.5, 1]);
		// The narrow tree stays 147 * 0.5 map pixels tall instead of stretching to its footprint.
		expect(tree.last('setDisplaySize')).toEqual([
			128 * SCENERY_PAINTED_SCALE,
			147 * SCENERY_PAINTED_SCALE
		]);
		expect(tree.frame).toBeUndefined();
		expect(sceneryShadows.drawn('fillRect').length).toBeGreaterThan(0);

		const treeDepth = tree.last('setDepth')![0] as number;
		expect(treeDepth).toBeCloseTo(MAP_VIEW_DEPTH.pictures + footprintDepth(box(10, 10, 1)) / 1000);
		view.setPictures([building(10, 12)]);
		const store = mock.live('image').find((image) => image.textureKey === 'plant')!;
		const storeDepth = store.last('setDepth')![0] as number;
		expect(treeDepth).toBeLessThan(storeDepth);
		expect(storeDepth).toBeLessThan(MAP_VIEW_DEPTH.outlines);
	});

	test('clicks go through scenery to the store behind it or to the ground', () => {
		const { mock, view, onTap } = setup({ textures: { tree: { width: 128, height: 123 } } });
		view.setPictures([building(20, 20)]);
		view.setScenery([scenery(21, 21), scenery(5, 5)]);
		// The store and the tree in front of it share a front corner.
		mock.tap(mock.toScreen(onPlant(20, 20, { x: 50, y: 70 })));
		expect(onTap).toHaveBeenLastCalledWith(20, 20);

		// The tree's canopy covers the tile behind its own footprint.
		mock.tap(mock.toScreen(tileCenter(4, 4)));
		expect(onTap).toHaveBeenLastCalledWith(4, 4);
	});

	test('new store pictures leave the scenery and its shadows alone', () => {
		const { mock, view, shadows, sceneryShadows } = setup({ textures: TEXTURES });
		view.setScenery([
			scenery(4, 4, { textureKey: 'tower', size: 2, castsShadow: true }),
			scenery(10, 10)
		]);
		const sceneryImages = mock
			.live('image')
			.filter((image) => image.textureKey === 'tree' || image.textureKey === 'tower');
		const shadowFills = sceneryShadows.drawn('fillRect');
		expect(shadowFills.length).toBeGreaterThan(0);
		expect(shadows.drawn('fillRect')).toEqual([]);

		view.setPictures([building(20, 20)]);
		const after = mock
			.live('image')
			.filter((image) => image.textureKey === 'tree' || image.textureKey === 'tower');
		expect(after).toHaveLength(sceneryImages.length);
		for (const [index, image] of after.entries()) expect(image).toBe(sceneryImages[index]);
		expect(sceneryShadows.drawn('fillRect')).toEqual(shadowFills);
		expect(shadows.drawn('fillRect').length).toBeGreaterThan(0);

		view.setPictures([]);
		const afterClear = mock
			.live('image')
			.filter((image) => image.textureKey === 'tree' || image.textureKey === 'tower');
		expect(afterClear).toHaveLength(sceneryImages.length);
		expect(sceneryShadows.drawn('fillRect')).toEqual(shadowFills);
	});

	test('fading changes only alpha and hides the scenery shadows without rebuilding', () => {
		const { mock, view, shadows, sceneryShadows } = setup({ textures: TEXTURES });
		view.setPictures([building(30, 30)]);
		view.setScenery([
			scenery(4, 4, { textureKey: 'tower', size: 2, castsShadow: true }),
			scenery(10, 10)
		]);
		const images = mock
			.live('image')
			.filter((image) => image.textureKey === 'tree' || image.textureKey === 'tower');
		const objectCount = mock.objects.length;
		const shadowFills = sceneryShadows.drawn('fillRect');
		const storeShadowFills = shadows.drawn('fillRect');

		view.setSceneryFaded(true);
		expect(mock.objects.length).toBe(objectCount);
		for (const image of images) {
			expect(image.destroyed).toBe(false);
			expect(image.last('setAlpha')).toEqual([SCENERY_FADED_ALPHA]);
		}
		expect(sceneryShadows.last('setVisible')).toEqual([false]);
		expect(sceneryShadows.drawn('fillRect')).toEqual(shadowFills);
		expect(shadows.drawn('fillRect')).toEqual(storeShadowFills);

		view.setSceneryFaded(false);
		expect(mock.objects.length).toBe(objectCount);
		for (const image of images) expect(image.last('setAlpha')).toEqual([1]);
		expect(sceneryShadows.last('setVisible')).toEqual([true]);
		expect(sceneryShadows.drawn('fillRect')).toEqual(shadowFills);
	});

	test('scenery set while faded is drawn faded, and unfading reveals it', () => {
		const { mock, view, sceneryShadows } = setup({ textures: TEXTURES });
		view.setSceneryFaded(true);
		view.setScenery([scenery(10, 10)]);
		const tree = mock.live('image').find((image) => image.textureKey === 'tree')!;
		expect(tree.last('setAlpha')).toEqual([SCENERY_FADED_ALPHA]);
		expect(sceneryShadows.last('setVisible')).toEqual([false]);
		view.setSceneryFaded(false);
		expect(tree.last('setAlpha')).toEqual([1]);
		expect(sceneryShadows.last('setVisible')).toEqual([true]);
	});

	test('hides scenery outside the camera view and shows it again as the view moves', () => {
		const { mock, view } = setup({ textures: TEXTURES });
		view.setScenery([scenery(0, 0), scenery(28, 24)]);
		view.update(0);

		const far = mock.live('image').find((image) => image.x === 0 && image.y === 32)!;
		const near = mock.live('image').find((image) => image.x === 128 && image.y === 864)!;
		expect(far.visible).toBe(false);
		expect(near.visible).toBe(true);

		view.revealOnce('far', [box(0, 0, 1)]);
		view.update(16);
		expect(far.visible).toBe(true);
		expect(near.visible).toBe(false);
	});

	test('keeps a tall piece whose picture reaches into the bottom of the view', () => {
		const { mock, view } = setup({ textures: TEXTURES });
		view.setScenery([scenery(30, 41, { textureKey: 'tower', size: 2, castsShadow: true })]);
		view.update(0);

		const tower = mock.live('image').find((image) => image.textureKey === 'tower')!;
		expect(tower.y).toBe(1200);
		expect(tower.visible).toBe(true);
	});
});

describe('picking', () => {
	test('a tap means the tile under it, in every part of the map', () => {
		const { onTap, tapMap } = setup();
		for (const [x, y] of [
			[0, 0],
			[55, 0],
			[0, 47],
			[55, 47],
			[28, 24]
		] as const) {
			tapMap(tileCenter(x, y));
			expect(onTap).toHaveBeenLastCalledWith(x, y);
		}
	});

	test('a tap beside the map does nothing', () => {
		const { onTap, tapMap } = setup();
		tapMap(tileCenter(-1, 4));
		tapMap(tileCenter(4, 48));
		expect(onTap).not.toHaveBeenCalled();
	});

	test('a visible pixel of a building means the building, also above the edge of the map', () => {
		const { view, onTap, tapMap } = setup();
		view.setPictures([building(0, 0)]);
		tapMap(onPlant(0, 0, { x: 50, y: 7 }));
		expect(onTap).toHaveBeenLastCalledWith(0, 0);
	});

	test('an empty pixel inside the picture means the ground', () => {
		const { view, onTap, tapMap } = setup();
		view.setPictures([building(20, 20)]);
		tapMap(onPlant(20, 20, { x: 21, y: 6 }));
		expect(onTap).toHaveBeenLastCalledWith(20, 20);

		tapMap(onPlant(20, 20, { x: 20, y: 6 }));
		expect(onTap).not.toHaveBeenLastCalledWith(20, 20);
	});

	test('the front building wins where two overlap, and the back one stays selectable', () => {
		const { view, onTap, tapMap } = setup();
		view.setPictures([building(20, 20), building(22, 22)]);
		tapMap(onPlant(22, 22, { x: 50, y: 8 }));
		expect(onTap).toHaveBeenLastCalledWith(22, 22);
		tapMap(onPlant(20, 20, { x: 50, y: 8 }));
		expect(onTap).toHaveBeenLastCalledWith(20, 20);
	});

	test('a tap goes through a see-through building to the tile behind it', () => {
		const { view, onTap, tapMap } = setup();
		view.setPictures([building(20, 20, { seeThrough: true })]);
		tapMap(tileCenter(19, 19));
		expect(onTap).toHaveBeenLastCalledWith(19, 19);
		tapMap(tileCenter(21, 21));
		expect(onTap).toHaveBeenLastCalledWith(21, 21);
	});

	test('without a picture, the footprint stands in for it', () => {
		const { view, onTap, tapMap } = setup();
		view.setPictures([building(20, 20, { textureKey: 'missing' })]);
		tapMap(tileCenter(21, 21));
		expect(onTap).toHaveBeenLastCalledWith(20, 20);
		tapMap(tileCenter(22, 21));
		expect(onTap).toHaveBeenLastCalledWith(22, 21);
	});

	test('the top of a resource picture means the resource, not the tile behind it', () => {
		const { view, onTap, tapMap } = setup();
		view.setPictures([resource(20, 20), building(22, 20, { seeThrough: true })]);
		tapMap(tileCenter(19, 19));
		expect(onTap).toHaveBeenLastCalledWith(20, 20);
	});
});

describe('hover and selection', () => {
	test('outlines what the owner asks for, and stops when the pointer leaves the canvas', () => {
		const { mock, outlines } = setup({ getHoverFootprint: (x, y) => box(x - 1, y - 1) });
		mock.move(mock.toScreen(tileCenter(10, 10)));
		expect(outlines.drawn('strokePoints')[0]![0]).toEqual(footprintOutline(box(9, 9), 0.06));

		mock.input.emit('gameout');
		expect(outlines.drawn('strokePoints')).toEqual([]);
	});

	test('stops when the pointer moves over something that covers the canvas', () => {
		const { mock, outlines } = setup();
		mock.move(mock.toScreen(tileCenter(10, 10)));
		mock.move(mock.toScreen(tileCenter(10, 10)), { event: { target: {} } });
		expect(outlines.drawn('strokePoints')).toEqual([]);
	});

	test('outlines the building under a roof', () => {
		const { mock, view, outlines } = setup();
		view.setPictures([building(20, 20)]);
		mock.move(mock.toScreen(onPlant(20, 20, { x: 50, y: 8 })));
		expect(outlines.drawn('strokePoints')[0]![0]).toEqual(footprintOutline(box(20, 20, 1), 0.06));
	});

	test('keeps the selection outline as wide at every zoom', () => {
		const { mock, view, outlines } = setup();
		view.setSelection(box(4, 4));
		expect(outlines.drawn('strokePoints')).toHaveLength(1);

		mock.input.emit('wheel', null, [], 0, -5000);
		expect(outlines.drawn('lineStyle')[0]![0]).toBeCloseTo(2 / 2.2);
		view.setSelection(null);
		expect(outlines.drawn('strokePoints')).toEqual([]);
	});

	test.each([
		['the wheel', (mock: Mock) => mock.input.emit('wheel', null, [], 0, -1000)],
		[
			'a pan key',
			(mock: Mock, view: MapView) => {
				mock.keys.D.isDown = true;
				view.update(500);
			}
		],
		[
			'the jump to a site',
			(mock: Mock, view: MapView) => {
				view.revealOnce('pump', [box(5, 40)]);
				view.update(16);
			}
		]
	])('outlines what a click would use after %s, with a still pointer', (_, moveCamera) => {
		const { mock, view, outlines, onTap } = setup({ isCanvasExposed: () => false });
		const pointer = { x: 800, y: 420 };
		mock.move(pointer);
		const before = outlines.drawn('strokePoints')[0]![0];
		moveCamera(mock, view);
		view.update(0);
		mock.tap(pointer);
		const [x, y] = onTap.mock.lastCall!;
		expect(outlines.drawn('strokePoints')[0]![0]).toEqual(footprintOutline(box(x, y, 1), 0.06));
		expect(outlines.drawn('strokePoints')[0]![0]).not.toEqual(before);
	});

	test('a finger leaves no outline behind', () => {
		const { mock, outlines } = setup();
		mock.dragBy(80, 40);
		expect(outlines.drawn('strokePoints')).toEqual([]);
	});

	test('a new map clears the hover', () => {
		const { mock, view, outlines } = setup();
		mock.move(mock.toScreen(tileCenter(50, 10)));
		view.setMap(10, 10);
		expect(outlines.drawn('strokePoints')).toEqual([]);
	});
});

describe('pointer and keys', () => {
	test('a drag moves the map with the pointer and is not a tap', () => {
		const { mock, onTap } = setup();
		const before = mock.center();
		mock.dragBy(60, -24);
		expect(mock.center().x).toBeCloseTo(before.x - 60 / mock.camera.zoom);
		expect(mock.center().y).toBeCloseTo(before.y + 24 / mock.camera.zoom);
		expect(onTap).not.toHaveBeenCalled();
	});

	test('a shaky tap is still a tap', () => {
		const { mock, onTap } = setup();
		mock.dragBy(3, -3);
		expect(onTap).toHaveBeenCalledTimes(1);
	});

	test('a drag that comes back to its start is not a tap', () => {
		const { mock, onTap } = setup();
		mock.input.emit('pointerdown', mock.pointer(500, 300));
		mock.input.emit('pointermove', mock.pointer(560, 300));
		mock.input.emit('pointermove', mock.pointer(500, 300));
		mock.input.emit('pointerup', mock.pointer(500, 300));
		expect(onTap).not.toHaveBeenCalled();
	});

	test('a drag that ends over the frame is over', () => {
		const { mock } = setup();
		mock.input.emit('pointerdown', mock.pointer(500, 300));
		mock.input.emit('pointerupoutside', mock.pointer(700, 300));
		const before = mock.center();
		mock.input.emit('pointermove', mock.pointer(800, 300));
		expect(mock.center()).toEqual(before);
	});

	test('ignores presses that start on something over the canvas', () => {
		const { mock, onTap, onCancel } = setup();
		const elsewhere = { event: { target: {} }, downElement: {} };
		mock.tap({ x: 500, y: 300 }, elsewhere);
		mock.tap({ x: 500, y: 300 }, { ...elsewhere, button: 2 });
		expect(onTap).not.toHaveBeenCalled();
		expect(onCancel).not.toHaveBeenCalled();
	});

	test('right-click cancels and never taps', () => {
		const { mock, onTap, onCancel } = setup();
		mock.tap({ x: 500, y: 300 }, { button: 2 });
		expect(onCancel).toHaveBeenCalledTimes(1);
		expect(onTap).not.toHaveBeenCalled();
	});

	test('Escape and the pan keys work only while the map has the keyboard', () => {
		const { mock, view, onCancel } = setup();
		mock.keys.D.isDown = true;
		view.setKeyboardEnabled(false);
		const before = mock.center();
		view.update(100);
		mock.keyboard.emit('keydown-ESC', new Event('keydown'));
		expect(mock.center()).toEqual(before);
		expect(onCancel).not.toHaveBeenCalled();

		view.setKeyboardEnabled(true);
		view.update(100);
		mock.keyboard.emit('keydown-ESC', new Event('keydown'));
		expect(mock.center().x).toBeCloseTo(before.x + 42 / mock.camera.zoom);
		expect(onCancel).toHaveBeenCalledTimes(1);
	});

	test('counts each Escape press once when Phaser replays its key queue', () => {
		const { mock, onCancel } = setup();
		const presses = [1, 2, 3].map(() => new Event('keydown'));
		// Three presses in one slow frame: Phaser sends the earlier ones again each time.
		for (const end of [1, 2, 3]) {
			for (const press of presses.slice(0, end)) mock.keyboard.emit('keydown-ESC', press);
		}
		expect(onCancel).toHaveBeenCalledTimes(3);
	});

	test('two pan keys are not faster than one', () => {
		const { mock, view } = setup();
		mock.keys.A.isDown = true;
		mock.keys.S.isDown = true;
		const before = mock.center();
		view.update(100);
		const { x, y } = mock.center();
		expect(Math.hypot(x - before.x, y - before.y)).toBeCloseTo(42 / mock.camera.zoom);
		expect([x < before.x, y > before.y]).toEqual([true, true]);
	});

	test('the wheel zooms between 0.6 and 2.2 around the middle of the screen', () => {
		const { mock } = setup();
		const before = mock.center();
		mock.input.emit('wheel', null, [], 0, 5000);
		expect(mock.camera.zoom).toBe(0.6);
		mock.input.emit('wheel', null, [], 0, -5000);
		expect(mock.camera.zoom).toBe(2.2);
		expect(mock.center()).toEqual(before);
	});

	test('without an onCancel callback, Escape is not heard and right-click does nothing', () => {
		const withCancel = setup();
		expect(withCancel.mock.keyboard.count()).toBe(1);

		const { mock, view, onTap } = setup({ onCancel: undefined });
		expect(mock.keyboard.count()).toBe(0);
		expect(() => mock.keyboard.emit('keydown-ESC', new Event('keydown'))).not.toThrow();
		expect(() =>
			mock.tap({ x: 500, y: 300 }, { button: 2, leftButtonDown: () => false })
		).not.toThrow();
		expect(onTap).not.toHaveBeenCalled();
		view.destroy();
		expect(mock.keyboard.count()).toBe(0);
	});

	test('destroy lets go of every listener', () => {
		const { mock, view } = setup();
		view.destroy();
		expect([mock.input.count(), mock.keyboard.count(), mock.scaleEvents.count()]).toEqual([
			0, 0, 0
		]);
	});
});

describe('camera', () => {
	const isOverMap = ({ x, y }: MapPoint) => {
		const clamped = clampToMap({ x, y }, MAP.width, MAP.height);
		return Math.hypot(clamped.x - x, clamped.y - y) < 0.001;
	};

	test.each([
		[1440, 1.2],
		[390, 0.75],
		[100, 0.6257],
		[6000, 2.2]
	])('the first view at %i px has zoom %f', (width, zoom) => {
		expect(setup({ width }).mock.camera.zoom).toBeCloseTo(zoom, 3);
	});

	test('the first view centres on the first focus, or on the middle of the map', () => {
		const focused = setup({ getFirstFocus: () => box(4, 10) });
		expect(focused.mock.center()).toEqual(footprintCenter(box(4, 10)));
		expect(setup().mock.center()).toEqual(tileToMap(28, 24));
	});

	test('the middle of the screen stays over the map after a drag, a key, the wheel and a resize', () => {
		const { mock, view } = setup();
		for (const [dx, dy] of [
			[9000, 0],
			[-9000, 0],
			[0, 9000],
			[0, -9000]
		] as const) {
			mock.dragBy(dx, dy);
			expect(isOverMap(mock.center())).toBe(true);
			mock.input.emit('wheel', null, [], 0, 200);
			expect(isOverMap(mock.center())).toBe(true);
			mock.resize(mock.scale.width === 1000 ? 390 : 1000, 844);
			expect(isOverMap(mock.center())).toBe(true);
		}
		mock.keys.W.isDown = true;
		view.update(60_000);
		expect(isOverMap(mock.center())).toBe(true);
	});

	test('a resize frames the map again until the player moves the camera', () => {
		const { mock } = setup();
		mock.resize(390, 844);
		expect(mock.camera.zoom).toBeCloseTo(0.75);

		mock.dragBy(50, 0);
		mock.resize(1440, 900);
		expect(mock.camera.zoom).toBeCloseTo(0.75);
	});

	test('a zoom by the player survives a resize', () => {
		const { mock } = setup();
		mock.input.emit('wheel', null, [], 0, -5000);
		mock.resize(400, 700);
		expect(mock.camera.zoom).toBe(2.2);
	});

	test('a resize keeps the place that the player moved to', () => {
		const { mock } = setup({ width: 390, height: 844 });
		mock.dragBy(50, 30);
		const before = mock.center();
		mock.resize(844, 390);
		expect(mock.center()).toEqual({
			x: expect.closeTo(before.x),
			y: expect.closeTo(before.y)
		});
	});

	test('another map frames the camera again', () => {
		const { mock, view } = setup();
		mock.dragBy(300, 100);
		view.setMap(20, 20);
		expect(mock.center()).toEqual(tileToMap(10, 10));
	});

	test('publishes the real camera rectangle, also left of the map origin', () => {
		const { mock } = setup();
		mock.dragBy(3000, 0);
		const { dataset } = mock.canvas;
		const zoom = mock.camera.zoom;
		const center = mock.center();
		expect(dataset.mapProjection).toBe('isometric');
		expect(Number(dataset.mapViewWidth)).toBeCloseTo(1000 / zoom, 3);
		expect(Number(dataset.mapViewX)).toBeCloseTo(center.x - 500 / zoom, 3);
		expect(Number(dataset.mapViewY)).toBeCloseTo(center.y - 300 / zoom, 3);
		expect(Number(dataset.mapViewX)).toBeLessThan(0);
		expect(dataset.mapWorldWidth).toBe('3328.0000');
	});
});

describe('the frame over the map', () => {
	// On a screen of 1000 x 600 px.
	const MARGIN = { top: 100, right: 20, bottom: 300, left: 100 };
	const UNCOVERED_MIDDLE = { x: 540, y: 200 };
	const onScreen = (mock: Mock, point: MapPoint) => {
		const { x, y } = mock.toScreen(point);
		return { x: Math.round(x), y: Math.round(y) };
	};

	test('the first view centres in the uncovered part', () => {
		const { mock, view } = setup({ getFirstFocus: () => box(4, 10) });
		view.setFrameMargin(MARGIN);
		expect(onScreen(mock, footprintCenter(box(4, 10)))).toEqual(UNCOVERED_MIDDLE);
	});

	test.each([
		['top', 0, 9000, tileToMap(0, 0)],
		['bottom', 0, -9000, tileToMap(MAP.width, MAP.height)]
	])('the %s corner of the map can be dragged clear of the frame', (_name, dx, dy, corner) => {
		const { mock, view } = setup();
		view.setFrameMargin(MARGIN);
		mock.dragBy(dx, dy);
		expect(onScreen(mock, corner)).toEqual(UNCOVERED_MIDDLE);
	});

	test('a card that opens or closes does not move the map of a player who moved it', () => {
		const { mock, view } = setup();
		mock.dragBy(60, 40);
		const before = mock.center();
		view.setFrameMargin(MARGIN);
		expect(mock.center()).toEqual({ x: expect.closeTo(before.x), y: expect.closeTo(before.y) });
	});

	test('taps and the published view stay right', () => {
		const { mock, view, onTap, tapMap } = setup();
		view.setFrameMargin(MARGIN);
		tapMap(tileCenter(30, 20));
		expect(onTap).toHaveBeenCalledWith(30, 20);
		expect(Number(mock.canvas.dataset.mapViewX)).toBeCloseTo(
			mock.center().x - 500 / mock.camera.zoom,
			3
		);
	});
});

describe('bringing a site into view', () => {
	const near = box(28, 24);
	const far = box(3, 19);

	test('leaves the camera alone when the player can see part of a site', () => {
		const { mock, view, isCanvasExposed } = setup();
		const before = mock.center();
		// Only one of the four tiles is free of the frame.
		isCanvasExposed.mockReturnValue(false).mockReturnValueOnce(false).mockReturnValueOnce(true);
		view.revealOnce('pump', [near]);
		view.update(16);
		expect(mock.center()).toEqual(before);
		expect(isCanvasExposed).toHaveBeenCalledTimes(2);
	});

	test('centres a site that is on the canvas but covered', () => {
		const { mock, view } = setup({ isCanvasExposed: () => false });
		mock.dragBy(0, 200);
		view.revealOnce('pump', [near]);
		view.update(16);
		expect(mock.center()).toEqual(footprintCenter(near));
	});

	test('centres the nearest site when all are off the screen', () => {
		const { mock, view } = setup();
		view.revealOnce('pump', [box(0, 0), far, box(54, 46)]);
		view.update(16);
		expect(mock.center()).toEqual(footprintCenter(far));
	});

	test('waits for the next frame, so the page around the map can settle', () => {
		const { mock, view, isCanvasExposed } = setup();
		const before = mock.center();
		view.revealOnce('pump', [far]);
		expect(isCanvasExposed).not.toHaveBeenCalled();
		expect(mock.center()).toEqual(before);
	});

	test('looks once per key, and again after a null key', () => {
		const { mock, view } = setup();
		view.revealOnce('pump', [far]);
		view.update(16);
		mock.dragBy(-2000, 0);
		const away = mock.center();
		view.revealOnce('pump', [far]);
		view.update(16);
		expect(mock.center()).toEqual(away);

		view.revealOnce(null, []);
		view.revealOnce('pump', [far]);
		view.update(16);
		expect(mock.center()).toEqual(footprintCenter(far));
	});

	test('forgets a site that is no longer wanted before the next frame', () => {
		const { mock, view } = setup();
		const before = mock.center();
		view.revealOnce('pump', [far]);
		view.revealOnce(null, []);
		view.update(16);
		expect(mock.center()).toEqual(before);
	});

	test('forgets a site when another building without any site takes over', () => {
		const { mock, view } = setup();
		const before = mock.center();
		view.revealOnce('pump', [far]);
		view.revealOnce('salt mine', []);
		view.update(16);
		expect(mock.center()).toEqual(before);
		view.revealOnce('pump', [far]);
		view.update(16);
		expect(mock.center()).toEqual(footprintCenter(far));
	});
});

describe('need bubbles', () => {
	const BUBBLE_TEXTURE = { bubble: { width: 32, height: 32 } };
	const BUBBLE_PICTURE = '/assets/game/products/produce.png';

	function needBubble(overrides: Partial<MapBubble> = {}): MapBubble {
		return {
			id: 's1',
			picture: BUBBLE_PICTURE,
			textureKey: 'bubble',
			footprint: box(4, 4),
			roofTop: { x: 0, y: 40 },
			borderColor: 0xcf4a37,
			...overrides
		};
	}

	const roofAt = (center: MapPoint, zoom: number): MapPoint => ({
		x: center.x,
		y: center.y + MAP_BUBBLE_RISE / zoom
	});

	const bubbleContainers = (mock: Mock): MockObject[] =>
		mock
			.live('container')
			.filter((object) => (object.last('setDepth')?.[0] as number) >= MAP_VIEW_DEPTH.bubbles);

	test('draws one container per bubble, above every layer, 44 screen px wide at every zoom', () => {
		const { mock, view } = setup({ width: 1440, height: 600, textures: BUBBLE_TEXTURE });
		expect(view.zoom).toBeCloseTo(1.2, 3);
		view.setBubbles([needBubble()]);

		const containers = bubbleContainers(mock);
		expect(containers).toHaveLength(1);
		const [container] = containers;
		const depth = container!.last('setDepth')![0] as number;
		expect(depth).toBeGreaterThan(MAP_VIEW_DEPTH.outlines + 1);
		expect(depth).toBeGreaterThanOrEqual(MAP_VIEW_DEPTH.bubbles);

		const [graphics, image] = container!.children;
		expect(graphics!.kind).toBe('graphics');
		expect(image!.kind).toBe('image');
		const outer = graphics!.drawn('fillRoundedRect')[0]!;
		expect(outer[2]).toBe(MAP_BUBBLE_SIZE);
		expect(graphics!.drawn('fillStyle').slice(0, 2)).toEqual([
			[0xcf4a37, 1],
			[0xfff6df, 1]
		]);
		expect(graphics!.drawn('fillTriangle')).toHaveLength(1);
		expect(image!.textureKey).toBe('bubble');
		expect(image!.displayWidth).toBe(32);

		for (const [zoom, wheel] of [
			[1.2, null],
			[0.6, 5000],
			[2.2, -5000]
		] as [number, number | null][]) {
			if (wheel !== null) mock.input.emit('wheel', null, [], 0, wheel);
			expect(view.zoom).toBeCloseTo(zoom, 3);
			const scale = container!.last('setScale')![0] as number;
			expect(MAP_BUBBLE_SIZE * scale * zoom).toBeCloseTo(44);
			expect(image!.displayWidth * scale * zoom).toBeCloseTo(32);
			expect(scale).toBeCloseTo(1 / zoom);
		}
	});

	test('a click on a card over another building or land belongs to its own building; beside it does not', () => {
		const { mock, view, onTap, tapMap } = setup({
			width: 1440,
			height: 600,
			textures: BUBBLE_TEXTURE
		});
		view.setPictures([building(4, 4), building(20, 20)]);
		const overBuilding = onPlant(20, 20, { x: 50, y: 50 });
		view.setBubbles([
			needBubble({ footprint: box(4, 4), roofTop: roofAt(overBuilding, view.zoom) })
		]);

		tapMap(overBuilding);
		expect(onTap).toHaveBeenLastCalledWith(4, 4);
		tapMap({ x: overBuilding.x + 23 / view.zoom, y: overBuilding.y });
		expect(onTap).not.toHaveBeenLastCalledWith(4, 4);
		expect(onTap).toHaveBeenLastCalledWith(20, 20);

		const land = setup({ width: 1440, height: 600, textures: BUBBLE_TEXTURE });
		land.view.setPictures([building(4, 4)]);
		const overLand = tileCenter(30, 30);
		land.view.setBubbles([
			needBubble({ footprint: box(4, 4), roofTop: roofAt(overLand, land.view.zoom) })
		]);
		land.tapMap(overLand);
		expect(land.onTap).toHaveBeenLastCalledWith(4, 4);

		const beside = { x: overLand.x + 23 / land.view.zoom, y: overLand.y };
		const besideTile = mapToTile(beside.x, beside.y);
		land.tapMap(beside);
		expect(land.onTap).toHaveBeenLastCalledWith(Math.floor(besideTile.x), Math.floor(besideTile.y));
		expect(land.onTap).not.toHaveBeenLastCalledWith(4, 4);
		expect(mock.canvas.dataset.mapBubbleCount).toBe('1');
	});

	test('the nearer of two overlapping cards wins and covers the other whole', () => {
		const { mock, view, onTap, tapMap } = setup({
			width: 1440,
			height: 600,
			textures: BUBBLE_TEXTURE
		});
		const roofTop = { x: 100, y: 200 };
		view.setBubbles([
			needBubble({ id: 'near', footprint: box(4, 6), roofTop }),
			needBubble({ id: 'far', footprint: box(4, 4), roofTop })
		]);

		const containers = bubbleContainers(mock);
		expect(containers).toHaveLength(2);
		const [far, near] = containers;
		const farDepth = far!.last('setDepth')![0] as number;
		const nearDepth = near!.last('setDepth')![0] as number;
		expect(nearDepth).toBeGreaterThan(farDepth);
		expect(nearDepth).toBeGreaterThan(MAP_VIEW_DEPTH.outlines + 1);
		for (const container of [far!, near!]) {
			expect(container.children.map((child) => child.kind)).toEqual(['graphics', 'image']);
		}

		tapMap(getBubbleCenter(roofTop, view.zoom));
		expect(onTap).toHaveBeenLastCalledWith(4, 6);
	});

	test('a wheel zoom without a new snapshot updates size, published center and click area', () => {
		const { mock, view, onTap, tapMap } = setup({
			width: 1440,
			height: 600,
			textures: BUBBLE_TEXTURE
		});
		const roofTop = tileCenter(10, 10);
		view.setBubbles([needBubble({ footprint: box(4, 4), roofTop, borderColor: 0xcf4a37 })]);

		const check = (zoom: number) => {
			expect(view.zoom).toBeCloseTo(zoom, 3);
			const list = JSON.parse(mock.canvas.dataset.mapBubbles!) as {
				id: string;
				picture: string;
				x: number;
				y: number;
			}[];
			expect(list).toEqual([
				{
					id: 's1',
					picture: BUBBLE_PICTURE,
					x: Math.round(roofTop.x),
					y: Math.round(roofTop.y - MAP_BUBBLE_RISE / zoom)
				}
			]);
			expect(mock.canvas.dataset.mapBubbleCount).toBe('1');

			const center = getBubbleCenter(roofTop, zoom);
			tapMap({ x: center.x + 20 / zoom, y: center.y });
			expect(onTap).toHaveBeenLastCalledWith(4, 4);
			tapMap({ x: center.x + 23 / zoom, y: center.y });
			expect(onTap).not.toHaveBeenLastCalledWith(4, 4);
		};

		check(1.2);
		mock.input.emit('wheel', null, [], 0, 5000);
		check(0.6);
		mock.input.emit('wheel', null, [], 0, -5000);
		check(2.2);
	});

	test('rebuilds with the snapshot, clears on hiding, and leaves no bubble on destroy', () => {
		const { mock, view } = setup({ width: 1440, height: 600, textures: BUBBLE_TEXTURE });
		view.setBubbles([needBubble({ id: 'a', roofTop: { x: 0, y: 100 } })]);
		const first = bubbleContainers(mock)[0]!;
		const firstImage = first.children.find((child) => child.kind === 'image')!;

		view.setBubbles([needBubble({ id: 'b', roofTop: { x: 0, y: 120 } })]);
		expect(first.destroyed).toBe(true);
		expect(firstImage.destroyed).toBe(true);
		const second = bubbleContainers(mock)[0]!;
		expect(second).not.toBe(first);
		expect(JSON.parse(mock.canvas.dataset.mapBubbles!)).toEqual([
			{
				id: 'b',
				picture: BUBBLE_PICTURE,
				x: 0,
				y: Math.round(120 - MAP_BUBBLE_RISE / view.zoom)
			}
		]);

		view.setBubbles([]);
		expect(bubbleContainers(mock)).toEqual([]);
		expect(mock.canvas.dataset.mapBubbleCount).toBe('0');
		expect(mock.canvas.dataset.mapBubbles).toBe('[]');

		view.setBubbles([needBubble({ id: 'c', roofTop: { x: 0, y: 140 } })]);
		const last = bubbleContainers(mock)[0]!;
		const lastImage = last.children.find((child) => child.kind === 'image')!;
		view.destroy();
		expect(last.destroyed).toBe(true);
		expect(lastImage.destroyed).toBe(true);
		expect(bubbleContainers(mock)).toEqual([]);
		expect(mock.canvas.dataset.mapBubbleCount).toBeUndefined();
		expect(mock.canvas.dataset.mapBubbles).toBeUndefined();
	});
});
