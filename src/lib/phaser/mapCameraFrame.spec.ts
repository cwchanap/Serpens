import { describe, expect, it } from 'vitest';
import { getFrameMargin } from './mapCameraFrame';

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
