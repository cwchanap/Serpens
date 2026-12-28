import { describe, expect, it, vi } from 'vitest';
import { FRAME_MARGIN, frameTarget, getFrameMargin, setFramedCameraBounds } from './mapCameraFrame';

describe('setFramedCameraBounds', () => {
	it.each([0.6, 1.5, 2.2])('lets each map edge clear the frame at zoom %s', (zoom) => {
		const setBounds = vi.fn();
		setFramedCameraBounds({ zoom, setBounds }, 1792, 1536);
		const [x, y, width, height] = setBounds.mock.calls[0]!;
		expect(-x * zoom).toBeCloseTo(FRAME_MARGIN.left);
		expect(-y * zoom).toBeCloseTo(FRAME_MARGIN.top);
		expect((x + width - 1792) * zoom).toBeCloseTo(FRAME_MARGIN.right);
		expect((y + height - 1536) * zoom).toBeCloseTo(FRAME_MARGIN.bottom);
	});
});

describe('getFrameMargin', () => {
	it.each([
		['desktop', 1440, 0, 104, 176],
		['desktop with guidance', 1440, 130, 104, 306],
		['narrow desktop', 1140, 0, 104, 194],
		['narrow desktop with guidance', 601, 130, 104, 324],
		['phone', 600, 0, 0, 62],
		['phone with guidance', 320, 130, 0, 0]
	])('covers the right top and bottom on %s', (_, width, guidance, top, bottom) => {
		expect(getFrameMargin(width, guidance)).toMatchObject({ top, bottom });
	});
});

describe('frameTarget', () => {
	const axis = { viewSize: 600, worldSize: 1800, marginStart: 60, marginEnd: 100 };
	const view = (start: number) => frameTarget({ ...axis, target: { start, size: 64 } });

	it('starts at the map origin without a target', () => {
		expect(frameTarget({ ...axis, target: null })).toBe(0);
	});

	it('centres a target in the middle of the map', () => {
		expect(view(900)).toBe(632);
	});

	it('stays on the map when the target already clears the frame', () => {
		expect(view(200)).toBe(0);
		expect(view(1500)).toBe(1200);
	});

	it('passes the edge only as far as the target needs', () => {
		expect(view(32)).toBe(-28);
		expect(view(1736)).toBe(1300);
	});

	it('keeps the start of the target clear when both margins cannot fit', () => {
		expect(frameTarget({ ...axis, viewSize: 150, target: { start: 0, size: 64 } })).toBe(-60);
	});
});
