import type Phaser from 'phaser';
import { describe, expect, test } from 'vitest';
import { footprintOutline, tileToMap } from './mapProjection';
import type { MapFootprint } from './mapProjection';
import { createMapSceneMock } from './mapSceneMock';
import type { MockObject } from './mapSceneMock';
import {
	ACTIVITY_PULSE_DURATION_MS,
	ACTIVITY_RING_COLOR,
	MapActivityRings,
	MapPlacement,
	OCCUPIED_COLOR,
	PLACEMENT_PREVIEW_ALPHA,
	PLACEMENT_PREVIEW_EMPHASIS_ALPHA,
	PLACEMENT_PREVIEW_EMPHASIS_COLOR,
	PLACEMENT_PREVIEW_EMPHASIS_INVALID_ALPHA,
	PLACEMENT_PREVIEW_INVALID_COLOR,
	PLACEMENT_PREVIEW_VALID_COLOR,
	drawOccupiedOutlines,
	findFootprintAt
} from './mapOverlay';
import type { MapPlacementTile } from './mapOverlay';

const box = (x: number, y: number, size = 2): MapFootprint => ({ x, y, width: size, height: size });
const graphics = (object: MockObject) => object as unknown as Phaser.GameObjects.Graphics;
const clear = (object: MockObject) => (object as unknown as { clear(): void }).clear();

function makeTiles(width = 8, height = 8) {
	const byId = new Map<string, MapPlacementTile>();
	const byCoordinate = new Map<string, MapPlacementTile>();
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const tile = { id: `t-${x}-${y}`, x, y };
			byId.set(tile.id, tile);
			byCoordinate.set(`${x},${y}`, tile);
		}
	}
	return {
		tileById: (id: string) => byId.get(id),
		tileAt: (x: number, y: number) => byCoordinate.get(`${x},${y}`)
	};
}

function filledTiles(graphicsObject: MockObject) {
	const filled = new Map<string, { color: number; alpha: number }>();
	const cleared = graphicsObject.calls.map(([name]) => name).lastIndexOf('clear');
	let style: { color: number; alpha: number } = { color: 0, alpha: 0 };
	for (const [name, ...args] of graphicsObject.calls.slice(cleared + 1)) {
		if (name === 'fillStyle') {
			style = { color: args[0] as number, alpha: args[1] as number };
		}
		if (name !== 'fillRect') continue;
		const key = `${Math.floor(args[0] as number)},${Math.floor(args[1] as number)}`;
		if (filled.has(key)) throw new Error(`Tile ${key} is filled twice`);
		filled.set(key, style);
	}
	return filled;
}

function setupPlacement(alpha?: number) {
	const mock = createMapSceneMock();
	const tiles = mock.services.add.graphics();
	const outlines = mock.services.add.graphics();
	const placement = new MapPlacement({
		size: { width: 2, height: 2 },
		...makeTiles(),
		...(alpha === undefined ? {} : { alpha })
	});
	const draw = (
		preview: Parameters<MapPlacement['draw']>[0],
		occupiedFootprints: MapFootprint[] = []
	) =>
		placement.draw(
			preview,
			{ tiles: graphics(tiles), outlines: graphics(outlines) },
			occupiedFootprints
		);
	return { placement, draw, tiles, outlines };
}

describe('map placement', () => {
	test('fills each site tile once with valid winning, and clears the previous preview', () => {
		const { draw, tiles, outlines } = setupPlacement();
		const occupied = box(6, 6);
		const anchors = draw({ validTileIds: ['t-2-2'], invalidTileIds: ['t-3-3', 't-5-5'] }, [
			occupied
		]);
		expect(anchors.map((tile) => tile.id)).toEqual(['t-2-2']);

		const filled = filledTiles(tiles);
		expect([...filled.keys()].sort()).toEqual(
			['2,2', '2,3', '3,2', '3,3', '3,4', '4,3', '4,4', '5,5', '5,6', '6,5', '6,6'].sort()
		);
		expect(filled.get('2,2')).toEqual({
			color: PLACEMENT_PREVIEW_VALID_COLOR,
			alpha: PLACEMENT_PREVIEW_ALPHA
		});
		expect(filled.get('4,3')).toEqual({
			color: PLACEMENT_PREVIEW_INVALID_COLOR,
			alpha: PLACEMENT_PREVIEW_ALPHA
		});
		expect(filled.get('3,3')).toEqual(filled.get('2,2'));
		expect(outlines.drawn('lineStyle')).toEqual([[3, OCCUPIED_COLOR, 0.95]]);
		expect(outlines.drawn('strokePoints')[0]![0]).toEqual(footprintOutline(occupied, 0.09));

		draw(null);
		expect(filledTiles(tiles).size).toBe(0);
		expect(outlines.drawn('strokePoints')).toEqual([]);
	});

	test('emphasized sites use resource colours and outline each valid site', () => {
		const { draw, tiles, outlines } = setupPlacement();
		const occupied = box(6, 6);
		draw({ validTileIds: ['t-2-2'], invalidTileIds: ['t-6-6'], emphasized: true }, [occupied]);

		const filled = filledTiles(tiles);
		expect(filled.get('2,2')).toEqual({
			color: PLACEMENT_PREVIEW_EMPHASIS_COLOR,
			alpha: PLACEMENT_PREVIEW_EMPHASIS_ALPHA
		});
		expect(filled.get('6,6')).toEqual({
			color: PLACEMENT_PREVIEW_INVALID_COLOR,
			alpha: PLACEMENT_PREVIEW_EMPHASIS_INVALID_ALPHA
		});
		const strokes = outlines.drawn('strokePoints');
		expect(outlines.drawn('lineStyle')).toEqual([
			[3, PLACEMENT_PREVIEW_EMPHASIS_COLOR, 0.95],
			[3, OCCUPIED_COLOR, 0.95]
		]);
		expect(strokes[0]![0]).toEqual(footprintOutline(box(2, 2), 0.06));
		expect(strokes[1]![0]).toEqual(footprintOutline(occupied, 0.09));
	});

	test('uses a custom fill alpha', () => {
		const { draw, tiles } = setupPlacement(0.28);
		draw({ validTileIds: ['t-2-2'], invalidTileIds: ['t-5-5'] });
		expect(filledTiles(tiles).get('2,2')?.alpha).toBe(0.28);
		expect(filledTiles(tiles).get('5,5')?.alpha).toBe(0.28);
	});

	test('resolves the footprint a click uses to the valid anchor covering the tile', () => {
		const { draw, placement } = setupPlacement();
		draw({ validTileIds: ['t-2-2'], invalidTileIds: ['t-6-6'] });
		expect(placement.getClickFootprint(2, 2)).toEqual(box(2, 2));
		expect(placement.getClickFootprint(3, 3)).toEqual(box(2, 2));
		expect(placement.getClickFootprint(7, 7)).toEqual(box(7, 7));
		expect(placement.getClickFootprint(20, 20)).toEqual(box(20, 20, 1));

		draw(null);
		expect(placement.getClickFootprint(3, 3)).toEqual(box(3, 3, 1));
		expect(placement.getClickFootprint(20, 20)).toEqual(box(20, 20, 1));
	});

	test('finds the footprint that covers a tile', () => {
		const footprints = [box(2, 2), box(6, 6, 1)];
		expect(findFootprintAt(footprints, 3, 3)).toEqual(box(2, 2));
		expect(findFootprintAt(footprints, 6, 6)).toEqual(box(6, 6, 1));
		expect(findFootprintAt(footprints, 4, 3)).toBeUndefined();
	});

	test('outlines occupied buildings in teal on their own', () => {
		const mock = createMapSceneMock();
		const outlines = mock.services.add.graphics();
		drawOccupiedOutlines(graphics(outlines), [box(2, 2), box(6, 6, 1)]);
		expect(outlines.drawn('lineStyle')).toEqual([[3, OCCUPIED_COLOR, 0.95]]);
		expect(outlines.drawn('strokePoints').map(([points]) => points)).toEqual([
			footprintOutline(box(2, 2), 0.09),
			footprintOutline(box(6, 6, 1), 0.09)
		]);
	});
});

function setupRings(hasTexture: (key: string) => boolean = () => true) {
	const mock = createMapSceneMock({ hasTexture });
	const rings = new MapActivityRings({
		scene: { add: mock.services.add, textures: mock.services.textures } as unknown as Phaser.Scene,
		pictureDepth: 33
	});
	const graphicsObject = mock.services.add.graphics();
	const target = (id: string, x: number, y: number) => ({
		id,
		footprint: box(x, y)
	});
	return { mock, rings, graphicsObject, target };
}

describe('map activity rings', () => {
	test('draws a growing ring and a picture on the right corner for 600 ms', () => {
		const { mock, rings, graphicsObject, target } = setupRings();
		const buildings = [target('b-1', 2, 2)];
		rings.start('b-1', { startTime: 1000, pictureKey: 'material' });
		rings.draw(graphics(graphicsObject), buildings, 1000);
		expect(graphicsObject.drawn('strokePoints')[0]![0]).toEqual(footprintOutline(box(2, 2), -0.1));
		expect(graphicsObject.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.9]);
		const image = mock.live('image')[0]!;
		expect(image).toMatchObject({ ...tileToMap(4, 2), textureKey: 'material' });
		expect(image.last('setDisplaySize')).toEqual([20, 20]);
		expect(image.last('setDepth')).toEqual([33]);
		expect(image.last('setAlpha')).toEqual([1]);

		clear(graphicsObject);
		rings.draw(graphics(graphicsObject), buildings, 1300);
		expect(graphicsObject.drawn('strokePoints')[0]![0]).toEqual(
			footprintOutline(box(2, 2), -(0.1 + 0.16 * 0.5))
		);
		expect(graphicsObject.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.45]);
		expect(image.last('setAlpha')).toEqual([0.5]);

		clear(graphicsObject);
		rings.draw(graphics(graphicsObject), buildings, 1000 + ACTIVITY_PULSE_DURATION_MS);
		expect(graphicsObject.drawn('strokePoints')).toEqual([]);
		expect(image.destroyed).toBe(true);
		expect(mock.live('image')).toEqual([]);
	});

	test('does not restart a pulsing target, and draws no picture without a texture', () => {
		const { mock, rings, graphicsObject, target } = setupRings((key) => key !== 'material');
		const buildings = [target('b-1', 2, 2)];
		rings.start('b-1', { startTime: 1000, pictureKey: 'material' });
		rings.draw(graphics(graphicsObject), buildings, 1000);
		expect(mock.live('image')).toEqual([]);

		// A repeat keeps the first start, so at 1300 the pulse is already half done.
		rings.start('b-1', { startTime: 0, pictureKey: 'material' });
		clear(graphicsObject);
		rings.draw(graphics(graphicsObject), buildings, 1300);
		expect(graphicsObject.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.45]);
	});

	test('waits for an absent target, drops a drawn pulse when its target goes, and clears pictures', () => {
		const { mock, rings, graphicsObject, target } = setupRings();
		rings.start('b-1', { startTime: 1000 });
		rings.draw(graphics(graphicsObject), [], 1000);
		expect(graphicsObject.drawn('strokePoints')).toEqual([]);
		rings.draw(graphics(graphicsObject), [target('b-1', 2, 2)], 1100);
		expect(graphicsObject.drawn('strokePoints').length).toBe(1);

		rings.start('b-2', { startTime: 1000, pictureKey: 'material' });
		rings.draw(graphics(graphicsObject), [target('b-2', 4, 2)], 1000);
		const image = mock.live('image')[0]!;
		clear(graphicsObject);
		rings.draw(graphics(graphicsObject), [], 1100);
		expect(image.destroyed).toBe(true);
		clear(graphicsObject);
		rings.draw(graphics(graphicsObject), [target('b-2', 4, 2)], 1200);
		expect(graphicsObject.drawn('strokePoints')).toEqual([]);

		rings.start('b-3', { startTime: 1000, pictureKey: 'material' });
		rings.draw(graphics(graphicsObject), [target('b-3', 6, 2)], 1000);
		const cleared = mock.live('image')[0]!;
		rings.clear();
		expect(cleared.destroyed).toBe(true);
		expect(mock.live('image')).toEqual([]);
	});

	test('reduced motion holds the ring and picture still', () => {
		const { mock, rings, graphicsObject, target } = setupRings();
		const buildings = [target('b-1', 2, 2)];
		rings.setReducedMotion(true);
		rings.start('b-1', { startTime: 1000, pictureKey: 'material' });
		rings.draw(graphics(graphicsObject), buildings, 1000);
		const firstPoints = graphicsObject.drawn('strokePoints')[0]![0];
		expect(graphicsObject.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.9]);
		const image = mock.live('image')[0]!;

		clear(graphicsObject);
		rings.draw(graphics(graphicsObject), buildings, 1599);
		expect(graphicsObject.drawn('strokePoints')[0]![0]).toEqual(firstPoints);
		expect(graphicsObject.drawn('lineStyle').at(-1)).toEqual([3, ACTIVITY_RING_COLOR, 0.9]);
		expect(image.last('setAlpha')).toEqual([1]);
		expect(mock.live('image')[0]).toBe(image);
	});
});
