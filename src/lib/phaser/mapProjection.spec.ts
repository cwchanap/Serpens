import { describe, expect, test } from 'vitest';
import {
	clampToMap,
	footprintCenter,
	footprintDepth,
	footprintFrontCorner,
	footprintOutline,
	getMapBounds,
	mapToTile,
	tileCenter,
	tileToMap
} from './mapProjection';

const box = (x: number, y: number, size: number) => ({ x, y, width: size, height: size });

describe('mapProjection', () => {
	test('x runs to the lower right, y to the lower left, from the top corner of tile 0,0', () => {
		expect(tileToMap(0, 0)).toEqual({ x: 0, y: 0 });
		expect(tileToMap(1, 0)).toEqual({ x: 32, y: 16 });
		expect(tileToMap(0, 1)).toEqual({ x: -32, y: 16 });
	});

	test('a tile is a 64 by 32 diamond', () => {
		expect(footprintOutline(box(0, 0, 1))).toEqual([
			{ x: 0, y: 0 },
			{ x: 32, y: 16 },
			{ x: 0, y: 32 },
			{ x: -32, y: 16 }
		]);
	});

	test('converts map points back to the tile they came from', () => {
		for (const [x, y] of [
			[0, 0],
			[3.25, 19.75],
			[55.5, 0.5],
			[0.5, 47.5]
		] as const) {
			const point = tileToMap(x, y);
			const tile = mapToTile(point.x, point.y);
			expect(tile.x).toBeCloseTo(x, 10);
			expect(tile.y).toBeCloseTo(y, 10);
		}
	});

	test('the centre of a tile floors back to that tile', () => {
		const center = tileCenter(7, 11);
		const tile = mapToTile(center.x, center.y);
		expect([Math.floor(tile.x), Math.floor(tile.y)]).toEqual([7, 11]);
	});

	test('an inset moves every side of the outline inwards, a negative one outwards', () => {
		expect(footprintOutline(box(4, 4, 2), 0.25)[0]).toEqual(tileToMap(4.25, 4.25));
		expect(footprintOutline(box(4, 4, 2), 0.25)[2]).toEqual(tileToMap(5.75, 5.75));
		expect(footprintOutline(box(4, 4, 2), -0.25)[1]).toEqual(tileToMap(6.25, 3.75));
	});

	test('a building stands on the front corner of its footprint', () => {
		expect(footprintFrontCorner(box(4, 6, 2))).toEqual(tileToMap(6, 8));
		expect(footprintCenter(box(4, 6, 2))).toEqual(tileToMap(5, 7));
	});

	test.each([
		['1x1 on the front x side', box(12, 10, 1), 1],
		['1x1 on the front x side, second row', box(12, 11, 1), 1],
		['1x1 on the front y side', box(10, 12, 1), 1],
		['1x1 on the front y side, second column', box(11, 12, 1), 1],
		['1x1 on the back x side', box(9, 10, 1), -1],
		['1x1 on the back x side, second row', box(9, 11, 1), -1],
		['1x1 on the back y side', box(10, 9, 1), -1],
		['1x1 on the back y side, second column', box(11, 9, 1), -1],
		['2x2 on the front x side', box(12, 10, 2), 1],
		['2x2 on the front x side, one row back', box(12, 9, 2), 1],
		['2x2 on the front y side', box(10, 12, 2), 1],
		['2x2 on the front y side, one column back', box(9, 12, 2), 1],
		['2x2 on the back x side', box(8, 10, 2), -1],
		['2x2 on the back x side, one row forward', box(8, 11, 2), -1],
		['2x2 on the back y side', box(10, 8, 2), -1],
		['2x2 on the back y side, one column forward', box(11, 8, 2), -1]
	])('draw order against a 2x2 building: %s', (_name, neighbour, order) => {
		const depth = footprintDepth(neighbour) - footprintDepth(box(10, 10, 2));
		expect(Math.sign(depth)).toBe(order);
	});

	test('keeps a point over the map and leaves a point on the map alone', () => {
		const inside = tileToMap(20, 30);
		expect(clampToMap(inside, 56, 48)).toEqual(inside);
		expect(clampToMap(tileToMap(-5, 10), 56, 48)).toEqual(tileToMap(0, 10));
		expect(clampToMap(tileToMap(60, 10), 56, 48)).toEqual(tileToMap(56, 10));
		expect(clampToMap(tileToMap(10, -3), 56, 48)).toEqual(tileToMap(10, 0));
		expect(clampToMap(tileToMap(70, 70), 56, 48)).toEqual(tileToMap(56, 48));
	});

	test('the map reaches left of its origin by its height', () => {
		expect(getMapBounds(56, 48)).toEqual({ x: -1536, y: 0, width: 3328, height: 1664 });
	});
});
