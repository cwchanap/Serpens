import type Phaser from 'phaser';
import { describe, expect, test } from 'vitest';
import {
	MAP_BUBBLE_BORDER_COLORS,
	MAP_BUBBLE_PICTURE_SIZE,
	MAP_BUBBLE_RISE,
	MAP_BUBBLE_SIZE,
	MapBubbles,
	getBubbleCenter,
	isPointOnBubble
} from './mapBubbles';
import type { MapPoint } from './mapProjection';
import { createMapSceneMock } from './mapSceneMock';

const ROOF: MapPoint = { x: 120, y: 64 };

describe('map bubble geometry', () => {
	test('a bubble is 44 screen pixels wide at every zoom and keeps its roof point', () => {
		expect(MAP_BUBBLE_SIZE).toBe(44);
		for (const zoom of [0.6, 1.2, 2.2]) {
			const center = getBubbleCenter(ROOF, zoom);
			expect(center.x).toBe(ROOF.x);
			expect((ROOF.y - center.y) * zoom).toBeCloseTo(MAP_BUBBLE_RISE);
			expect(MAP_BUBBLE_RISE * zoom).not.toBe(0);
		}
	});

	test('draws the bubble picture from the full __BASE frame at 32 by 32', () => {
		const mock = createMapSceneMock();
		const bubbles = new MapBubbles(mock.services as unknown as Phaser.Scene, 30);
		bubbles.set([
			{
				footprint: { x: 4, y: 4, width: 2, height: 2 },
				roofTop: ROOF,
				textureKey: 'warehouse',
				borderColor: 0xcf4a37
			}
		]);

		const image = mock.live('container')[0]!.children.find((child) => child.kind === 'image')!;
		expect(image).toMatchObject({
			textureKey: 'warehouse',
			frame: '__BASE',
			displayWidth: MAP_BUBBLE_PICTURE_SIZE,
			displayHeight: MAP_BUBBLE_PICTURE_SIZE
		});
		expect(MAP_BUBBLE_PICTURE_SIZE).toBe(32);
	});

	test.each([0.6, 1.2, 2.2])('hit area follows the card and tail at zoom %f', (zoom) => {
		const center = getBubbleCenter(ROOF, zoom);
		const at = (screenX: number, screenY: number): MapPoint => ({
			x: center.x + screenX / zoom,
			y: center.y + screenY / zoom
		});

		expect(isPointOnBubble(at(0, 0), ROOF, zoom)).toBe(true);
		expect(isPointOnBubble(at(15, -15), ROOF, zoom)).toBe(true);
		expect(isPointOnBubble(at(21, -21), ROOF, zoom)).toBe(false);
		expect(isPointOnBubble(at(22.5, 0), ROOF, zoom)).toBe(false);
		expect(isPointOnBubble(at(-22.5, 0), ROOF, zoom)).toBe(false);
		expect(isPointOnBubble(at(0, -22.5), ROOF, zoom)).toBe(false);

		// The tail narrows from 12 px wide at the card to a point 6 px below.
		expect(isPointOnBubble(at(0, 24), ROOF, zoom)).toBe(true);
		expect(isPointOnBubble(at(3.5, 24), ROOF, zoom)).toBe(true);
		expect(isPointOnBubble(at(4.5, 24), ROOF, zoom)).toBe(false);
		expect(isPointOnBubble(at(0, 28.2), ROOF, zoom)).toBe(false);
	});

	test('uses the alert tone colours shared by both maps', () => {
		expect(MAP_BUBBLE_BORDER_COLORS).toEqual({
			danger: 0xcf4a37,
			warning: 0xeba433,
			info: 0x3a86ad
		});
	});
});
