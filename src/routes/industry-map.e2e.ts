import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { INDUSTRIAL_BUILDING_ART, UI_ICON_ART } from '../lib/assets/gameArt';
import { buildIndustrialBuilding } from '../lib/game/industryPlacement';
import { simulateIndustryProduction } from '../lib/game/industryProduction';
import { buildRail } from '../lib/game/railPlacement';
import { createNewGame } from '../lib/game/state';
import type { GameState, IndustrialBuildingTypeId } from '../lib/game/types';
import { refreshWorldProgress } from '../lib/game/world';
import { MAP_BUBBLE_RISE } from '../lib/phaser/mapBubbles';
import { getFrameMargin } from '../lib/phaser/mapCameraFrame';
import { MAP_TILE_WIDTH, mapToTile, tileCenter, tileToMap } from '../lib/phaser/mapProjection';
import type { MapPoint } from '../lib/phaser/mapProjection';
import {
	alertList,
	clickCanvasTile,
	clickMapPoint,
	closePanel,
	dragMap,
	exposeMapPoint,
	locateMapPoint,
	openBuildMenu,
	openGame,
	openPanel,
	readAutoSave,
	readMapBubbles,
	resumeAutoSave,
	switchMap,
	tileMapPoint,
	waitForCamera,
	waitIndustryReady
} from './gameE2eHelpers';

/** The angled industry map: what a click, a drag and the camera do. */

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const MAP = { width: 56, height: 48 };

type Site = [typeId: IndustrialBuildingTypeId, x: number, y: number];

function industryGame(...sites: Site[]): GameState {
	const rich = { cash: 1_000_000, decisions: [] };
	let game: GameState = { ...createNewGame('convenience', 42), ...rich };
	for (const [buildingTypeId, x, y] of sites) {
		const tileId = `${game.activeIndustryCityId}-${x}-${y}`;
		game = { ...buildIndustrialBuilding(game, { tileId, buildingTypeId }), ...rich };
	}
	expect(game.industrialBuildings).toHaveLength(sites.length);
	return game;
}

/** Two plants with a one-tile gap. The front plant's picture hides the whole track between them. */
function hiddenTrackGame(): GameState {
	const game = industryGame(['packaging-plant', 26, 6], ['packaging-plant', 29, 6]);
	const [origin, destination] = game.industrialBuildings;
	const connected = buildRail(game, {
		originBuildingId: origin!.id,
		destinationBuildingId: destination!.id,
		waypoints: []
	});
	const city = connected.industryCities.find(({ id }) => id === connected.activeIndustryCityId)!;
	expect(city.rails.map(({ x, y }) => [x, y])).toEqual([[28, 6]]);
	return connected;
}

/** The industry map of a saved game, with mouse or touch. */
async function openIndustryMap(
	browser: Browser,
	game: GameState,
	{ viewport = DESKTOP, touch = false } = {}
) {
	const { context, page } = await openGame(browser, { game, viewport, hasTouch: touch });
	await switchMap(page, 'industry');
	const canvas = await waitIndustryReady(page);
	const dismissGuidance = page.getByTestId('opening-guidance-dismiss');
	if (await dismissGuidance.isVisible()) await dismissGuidance.click();
	const drag = touch ? touchDrag : dragMap;
	const tapPoint = async (point: MapPoint) => {
		const { x, y } = await exposeMapPoint(page, canvas, point, drag);
		await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
	};
	return {
		context,
		page,
		canvas,
		drag: (from: MapPoint, to: MapPoint) => drag(page, from, to),
		tapPoint,
		tapTile: (x: number, y: number) => tapPoint(tileCenter(x, y)),
		inspector: page.getByRole('dialog', { name: /industry tile details/i }),
		status: page.getByRole('status', { name: /placement status/i }),
		showTracks: page.getByRole('button', { name: 'Show tracks', exact: true })
	};
}

async function touchDrag(page: Page, from: MapPoint, to: MapPoint): Promise<void> {
	const client = await page.context().newCDPSession(page);
	const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: MapPoint[]) =>
		client.send('Input.dispatchTouchEvent', { type, touchPoints });
	await send('touchStart', [from]);
	for (let step = 1; step <= 6; step += 1) {
		await send('touchMove', [
			{ x: from.x + ((to.x - from.x) * step) / 6, y: from.y + ((to.y - from.y) * step) / 6 }
		]);
	}
	await send('touchEnd', []);
	await client.detach();
}

async function zoomTo(page: Page, canvas: Locator, zoom: number): Promise<void> {
	const { x, y } = await exposeMapPoint(page, canvas, await screenCenter(canvas));
	await page.mouse.move(x, y);
	const current = Number(await canvas.getAttribute('data-map-zoom'));
	await page.mouse.wheel(0, (current - zoom) * 1000);
	await expect(canvas).toHaveAttribute('data-map-zoom', zoom.toFixed(4));
	await waitForCamera(page, canvas);
}

/** The map point in the middle of the part that the frame leaves free, without a guidance card. */
async function screenCenter(canvas: Locator): Promise<MapPoint> {
	const read = async (name: string) => Number(await canvas.getAttribute(`data-map-${name}`));
	const zoom = await read('zoom');
	const width = (await read('view-width')) * zoom;
	const height = (await read('view-height')) * zoom;
	const { top, right, bottom, left } = getFrameMargin(width, 0);
	return {
		x: (await read('view-x')) + (left + width - right) / 2 / zoom,
		y: (await read('view-y')) + (top + height - bottom) / 2 / zoom
	};
}

async function tileInCenter(canvas: Locator): Promise<MapPoint> {
	const { x, y } = await screenCenter(canvas);
	return mapToTile(x, y);
}

/**
 * A building's status marker point, or, when a need bubble replaces the marker,
 * the bubble's point, with the top of the building picture read from it. A
 * marker sits 15 screen pixels above the picture top; a bubble card centre sits
 * `MAP_BUBBLE_RISE` above it.
 */
async function readMarker(canvas: Locator, buildingId: string) {
	const zoom = Number(await canvas.getAttribute('data-map-zoom'));
	const markers: { id: string; x: number; y: number }[] = JSON.parse(
		(await canvas.getAttribute('data-industry-status-markers')) ?? '[]'
	);
	const marker = markers.find(({ id }) => id === buildingId);
	if (marker) return { x: marker.x, y: marker.y, pictureTop: marker.y + 15 / zoom };

	const bubble = (await readMapBubbles(canvas)).find(({ id }) => id === buildingId);
	if (!bubble) throw new Error(`No status marker or bubble for building ${buildingId}`);
	const pictureTop = bubble.y + MAP_BUBBLE_RISE / zoom;
	return { x: bubble.x, y: pictureTop - 15 / zoom, pictureTop };
}

const tileHeading = (inspector: Locator, x: number, y: number) =>
	inspector.getByRole('heading', { name: `Industry Tile ${x}, ${y}`, exact: true });

const buildingHeading = (inspector: Locator, name: string) =>
	inspector
		.getByRole('region', { name: /industrial building details/i })
		.getByRole('heading', { name, exact: true });

async function armBuilding(page: Page, canvas: Locator, name: RegExp): Promise<void> {
	const menu = await openBuildMenu(page);
	await menu.getByRole('button', { name }).click();
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
}

async function savedBuildingSites(page: Page) {
	const { industrialBuildings } = await readAutoSave(page);
	return industrialBuildings.map(({ typeId, mapX, mapY }) => [typeId, mapX, mapY]);
}

/** A packaging plant at 28,10 that fills its storage and stalls after 11 production days (seed 42). */
function stalledPlantGame(includeWarehouse = false): GameState {
	const rich = { cash: 1_000_000, decisions: [] };
	let game: GameState = { ...createNewGame('convenience', 42), ...rich };
	game = {
		...buildIndustrialBuilding(game, {
			tileId: `${game.activeIndustryCityId}-28-10`,
			buildingTypeId: 'packaging-plant'
		}),
		...rich
	};
	if (includeWarehouse) {
		game = {
			...buildIndustrialBuilding(game, {
				tileId: `${game.activeIndustryCityId}-30-12`,
				buildingTypeId: 'warehouse'
			}),
			...rich
		};
	}
	for (let day = 0; day < 11; day += 1) {
		game = { ...simulateIndustryProduction(game).game, ...rich };
	}
	return refreshWorldProgress(game);
}

/**
 * Warehouse at 27,9, a packaging plant at 30,12 whose rail bubble covers the
 * warehouse picture, and a blocked snack factory at 34,6 with its bubble over
 * free land.
 */
function bubbleClickGame(): GameState {
	const rich = { cash: 1_000_000, decisions: [] };
	let game: GameState = { ...createNewGame('convenience', 42), ...rich };
	for (const [buildingTypeId, x, y] of [
		['warehouse', 27, 9],
		['packaging-plant', 30, 12],
		['snack-factory', 34, 6]
	] as const) {
		game = {
			...buildIndustrialBuilding(game, {
				tileId: `${game.activeIndustryCityId}-${x}-${y}`,
				buildingTypeId
			}),
			...rich
		};
	}
	return refreshWorldProgress({
		...game,
		industrialBuildings: game.industrialBuildings.map((building) =>
			building.typeId === 'snack-factory'
				? { ...building, status: 'blocked' as const, blockedDays: 1 }
				: building
		)
	});
}

function warehouseOnlyGame(): GameState {
	const rich = { cash: 1_000_000, decisions: [] };
	let game: GameState = { ...createNewGame('convenience', 42), ...rich };
	game = {
		...buildIndustrialBuilding(game, {
			tileId: `${game.activeIndustryCityId}-27-9`,
			buildingTypeId: 'warehouse'
		}),
		...rich
	};
	return refreshWorldProgress(game);
}

async function statusMarkerIds(canvas: Locator): Promise<string[]> {
	const markers: { id: string }[] = JSON.parse(
		(await canvas.getAttribute('data-industry-status-markers')) ?? '[]'
	);
	return markers.map(({ id }) => id);
}

async function roofPoint(canvas: Locator, buildingId: string): Promise<MapPoint> {
	const { x, pictureTop } = await readMarker(canvas, buildingId);
	return { x, y: pictureTop + 40 };
}

for (const zoom of [0.6, 1.2, 2.2]) {
	test(`a click opens the tile under it, in every part of the map, at zoom ${zoom}`, async ({
		browser
	}) => {
		test.slow();
		const { context, page, canvas, inspector } = await openIndustryMap(browser, industryGame());
		await zoomTo(page, canvas, zoom);
		const { width, height } = MAP;
		for (const x of [0, width / 2, width - 1]) {
			for (const y of [0, height / 2, height - 1]) {
				await clickCanvasTile(page, canvas, x, y);
				await expect(tileHeading(inspector, x, y)).toBeVisible();
				// The card covers half the map, so the far edges are out of reach until it closes.
				await page.keyboard.press('Escape');
				await expect(inspector).toHaveCount(0);
			}
		}
		await context.close();
	});
}

test('a click on overlapping buildings, beside a roof and on a status marker', async ({
	browser
}) => {
	test.slow();
	const game = industryGame(['packaging-plant', 28, 10], ['warehouse', 30, 12]);
	const [back, front] = game.industrialBuildings;
	const { context, page, canvas, inspector } = await openIndustryMap(browser, {
		...game,
		// Stalled with no blocked days keeps a status dot; a blocked warehouse
		// would now draw a factory-blocked bubble instead.
		industrialBuildings: [back!, { ...front!, status: 'stalled', blockedDays: 0 }]
	});
	const backMarker = await readMarker(canvas, back!.id);
	const frontMarker = await readMarker(canvas, front!.id);
	const backCorner = tileToMap(30, 12);

	// Just above the back building's front corner, both pictures are visible.
	expect(frontMarker.pictureTop).toBeLessThan(backCorner.y - 14);
	await clickMapPoint(page, canvas, { x: backCorner.x, y: backCorner.y - 12 });
	await expect(buildingHeading(inspector, 'Warehouse')).toBeVisible();

	// Between the two tops, only the back building is visible.
	await clickMapPoint(page, canvas, {
		x: backCorner.x,
		y: (backMarker.pictureTop + frontMarker.pictureTop) / 2
	});
	await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();

	// The top right corner of the back building's picture is empty: the ground shows there.
	const besideRoof = { x: backCorner.x + 58, y: backMarker.pictureTop + 6 };
	const ground = mapToTile(besideRoof.x, besideRoof.y);
	await clickMapPoint(page, canvas, besideRoof);
	await expect(tileHeading(inspector, Math.floor(ground.x), Math.floor(ground.y))).toBeVisible();

	// The front building is stalled with no alert, so it keeps its marker, and
	// the marker lets the click through to the building behind.
	await clickMapPoint(page, canvas, frontMarker);
	await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(inspector).toHaveCount(0);

	// The marker keeps its distance to the roof on screen, so it does not scale with the map.
	for (const zoom of [0.6, 2.2]) {
		await zoomTo(page, canvas, zoom);
		await expect
			.poll(async () =>
				Math.abs((await readMarker(canvas, front!.id)).pictureTop - frontMarker.pictureTop)
			)
			.toBeLessThan(2);
	}
	await context.close();
});

test('a building can be placed on land behind another building', async ({ browser }) => {
	const game = industryGame(['packaging-plant', 30, 12]);
	const { context, page, canvas, inspector } = await openIndustryMap(browser, game);
	const behind = tileCenter(29, 11);
	await clickMapPoint(page, canvas, behind);
	await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();

	await armBuilding(page, canvas, /build warehouse/i);
	await clickMapPoint(page, canvas, behind);
	await expect(canvas).toHaveAttribute('data-industry-building-count', '2');
	await expect.poll(() => savedBuildingSites(page)).toContainEqual(['warehouse', 28, 10]);

	// The building in front is solid again.
	await clickMapPoint(page, canvas, behind);
	await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();
	await context.close();
});

test('a click behind the edge of a pump site builds on the site', async ({ browser }) => {
	const { context, page, canvas } = await openIndustryMap(browser, industryGame());
	await armBuilding(page, canvas, /build water pump/i);
	await clickCanvasTile(page, canvas, 4, 20);
	await expect.poll(() => savedBuildingSites(page)).toEqual([['water-pump', 3, 19]]);
	await context.close();
});

test('a click on the top of the spring picture builds the pump', async ({ browser }) => {
	const { context, page, canvas, tapPoint } = await openIndustryMap(browser, industryGame());
	await armBuilding(page, canvas, /build water pump/i);
	// 40 of the picture's 50 map pixels above its front corner. The ground there is another tile.
	const front = tileToMap(4, 20);
	await tapPoint({ x: front.x, y: front.y - 40 });
	await expect.poll(() => savedBuildingSites(page)).toEqual([['water-pump', 3, 19]]);
	await context.close();
});

test('a waypoint lands on the ground under the pointer, also on a resource picture', async ({
	browser
}) => {
	const game = industryGame(['salt-mine', 3, 11], ['pulpwood-grove', 12, 19]);
	const [origin, destination] = game.industrialBuildings;
	const { context, page, canvas, tapPoint, status } = await openIndustryMap(browser, game);
	const roof = async (id: string) => {
		const { x, pictureTop } = await readMarker(canvas, id);
		return { x, y: pictureTop + 40 };
	};
	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await tapPoint(await roof(origin!.id));
	await expect(status).toContainText(/then the destination building/i);
	// On the spring picture, over the ground of (2,18). The picture belongs to the only pump site.
	const front = tileToMap(4, 20);
	await tapPoint({ x: front.x, y: front.y - 40 });
	await tapPoint(await roof(destination!.id));
	await expect(status).toContainText(/new cells/i);
	await tapPoint(await roof(destination!.id));
	await expect(canvas).toHaveAttribute('data-rail-cell-count', /^[1-9]\d*$/);

	const readRails = async () => {
		const saved = await readAutoSave(page);
		const city = saved.industryCities.find(({ id }) => id === saved.activeIndustryCityId)!;
		return city.rails.map(({ x, y }) => `${x},${y}`);
	};
	await expect.poll(readRails).toContain('2,18');
	const site = ['3,19', '4,19', '3,20', '4,20'];
	expect((await readRails()).filter((cell) => site.includes(cell))).toEqual([]);
	await context.close();
});

test('a proposed track behind a building is visible before it is confirmed', async ({
	browser
}) => {
	const game = industryGame(['packaging-plant', 26, 6], ['packaging-plant', 29, 6]);
	const [origin, destination] = game.industrialBuildings;
	const { context, page, canvas, status } = await openIndustryMap(browser, game);
	const hidden = await exposeMapPoint(page, canvas, tileCenter(28, 6));
	const locateRoof = async (id: string) => {
		const { x, pictureTop } = await readMarker(canvas, id);
		const point = await locateMapPoint(canvas, { x, y: pictureTop + 40 });
		expect(point.exposed).toBe(true);
		return point;
	};
	const start = await locateRoof(origin!.id);
	const target = await locateRoof(destination!.id);
	const readPixels = () =>
		page.screenshot({ clip: { x: hidden.x - 4, y: hidden.y - 4, width: 8, height: 8 } });

	// The pointer is on the destination both times, so the hover outline is the same.
	await page.mouse.move(target.x, target.y);
	const before = await readPixels();
	expect((await readPixels()).equals(before)).toBe(true);
	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await page.mouse.click(start.x, start.y);
	await expect(status).toContainText(/then the destination building/i);
	await page.mouse.click(target.x, target.y);
	await expect(status).toContainText('1 new cells');
	await expect.poll(async () => (await readPixels()).equals(before)).toBe(false);

	await page.mouse.click(target.x, target.y);
	await expect(canvas).toHaveAttribute('data-rail-cell-count', '1');
	await context.close();
});

test('Show tracks turns off when a build starts and when a game loads', async ({ browser }) => {
	const { context, page, showTracks, status } = await openIndustryMap(browser, hiddenTrackGame());
	await showTracks.click();
	await expect(showTracks).toHaveAttribute('aria-pressed', 'true');
	const menu = await openBuildMenu(page);
	await expect(showTracks).toHaveCount(0);
	await menu.getByRole('button', { name: /build warehouse/i }).click();
	await expect(status).toBeVisible();
	await expect(showTracks).toHaveCount(0);
	await status.getByRole('button', { name: /^cancel$/i }).click();
	await expect(showTracks).toHaveAttribute('aria-pressed', 'false');

	await showTracks.click();
	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await expect(showTracks).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(showTracks).toHaveAttribute('aria-pressed', 'false');

	await showTracks.click();
	await resumeAutoSave(page);
	await expect(showTracks).toHaveAttribute('aria-pressed', 'false');
	await switchMap(page, 'retail');
	await expect(showTracks).toHaveCount(0);
	await context.close();
});

test('Show tracks never lies under an open drawer', async ({ browser }) => {
	const { context, page, showTracks } = await openIndustryMap(browser, industryGame());
	for (const meaning of ['stores', 'staff'] as const) {
		const drawer = await openPanel(page, meaning);
		await expect(drawer).toBeVisible();
		for (const viewport of [601, 650, 700, 701, 760]) {
			await page.setViewportSize({ width: viewport, height: 900 });
			await expect(showTracks).toHaveCount(viewport > 700 ? 1 : 0);
			if (viewport <= 700) continue;
			const button = (await showTracks.boundingBox())!;
			expect(button.x + button.width).toBeLessThan((await drawer.boundingBox())!.x);
		}
		await page.setViewportSize(DESKTOP);
		await closePanel(page, meaning);
	}
	await context.close();
});

test('the camera starts on the first building and never loses the map', async ({ browser }) => {
	test.slow();
	const empty = await openIndustryMap(browser, industryGame());
	const middle = await tileInCenter(empty.canvas);
	expect(middle.x).toBeCloseTo(MAP.width / 2, 0);
	expect(middle.y).toBeCloseTo(MAP.height / 2, 0);
	await empty.context.close();

	const { context, page, canvas } = await openIndustryMap(
		browser,
		industryGame(['packaging-plant', 26, 6])
	);
	const first = await tileInCenter(canvas);
	expect(first.x).toBeCloseTo(27, 0);
	expect(first.y).toBeCloseTo(7, 0);

	const left = { x: 200, y: 400 };
	const right = { x: 1200, y: 400 };
	const top = { x: 700, y: 150 };
	const bottom = { x: 700, y: 650 };
	for (const [from, to] of [
		[left, right],
		[right, left],
		[top, bottom],
		[bottom, top]
	] as const) {
		for (let repeat = 0; repeat < 5; repeat += 1) await dragMap(page, from, to);
		await waitForCamera(page, canvas);
		const { x, y } = await tileInCenter(canvas);
		// The camera is published with four decimals.
		expect(Math.min(x, y)).toBeGreaterThan(-0.001);
		expect(x).toBeLessThan(MAP.width + 0.001);
		expect(y).toBeLessThan(MAP.height + 0.001);
	}
	await context.close();
});

for (const [name, options] of [
	['mouse on a desktop', { viewport: DESKTOP, touch: false }],
	['touch on a phone', { viewport: PHONE, touch: true }]
] as const) {
	test(`a hidden track is reached with Show tracks: ${name}`, async ({ browser }) => {
		test.slow();
		const { context, page, canvas, tapTile, inspector, showTracks } = await openIndustryMap(
			browser,
			hiddenTrackGame(),
			options
		);
		await tapTile(28, 6);
		await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(inspector).toHaveCount(0);

		await showTracks.click();
		await tapTile(28, 6);
		const segment = page.getByRole('dialog', { name: 'Rail segment', exact: true });
		await expect(segment).toBeVisible();
		await segment.getByRole('button', { name: /^Upgrade/ }).click();
		await expect(segment).toContainText('2 / 5');
		await segment.getByRole('button', { name: /^Demolish/ }).click();
		await expect(canvas).toHaveAttribute('data-rail-cell-count', '0');
		await expect(canvas).toHaveAttribute('data-industry-building-count', '2');

		await page.keyboard.press('Escape');
		await showTracks.click();
		await tapTile(28, 6);
		await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();
		await context.close();
	});

	test(`drag, select, place, route rail and cancel: ${name}`, async ({ browser }) => {
		test.slow();
		const game = industryGame(['packaging-plant', 26, 6], ['flour-mill', 32, 12]);
		const [origin, destination] = game.industrialBuildings;
		const map = await openIndustryMap(browser, game, options);
		const { context, page, canvas, inspector, status } = map;

		const before = await screenCenter(canvas);
		const { width, height } = options.viewport;
		await map.drag({ x: width * 0.6, y: height * 0.5 }, { x: width * 0.4, y: height * 0.4 });
		await expect.poll(async () => (await screenCenter(canvas)).x - before.x).toBeGreaterThan(20);
		await expect(inspector).toHaveCount(0);

		await map.tapTile(36, 6);
		await expect(tileHeading(inspector, 36, 6)).toBeVisible();
		await page.keyboard.press('Escape');
		const roof = async (id: string) => {
			const { x, pictureTop } = await readMarker(canvas, id);
			return { x, y: pictureTop + 40 };
		};
		await map.tapPoint(await roof(origin!.id));
		await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();
		await page.keyboard.press('Escape');

		await armBuilding(page, canvas, /build warehouse/i);
		await map.tapTile(38, 8);
		await expect.poll(() => savedBuildingSites(page)).toContainEqual(['warehouse', 38, 8]);

		// A route starts and ends with a tap on a roof. The second tap on the end confirms it.
		await page.getByRole('button', { name: 'Build rail', exact: true }).click();
		await map.tapPoint(await roof(origin!.id));
		await expect(status).toContainText(/then the destination building/i);
		await map.tapPoint(await roof(destination!.id));
		await expect(status).toContainText(/new cells/i);
		await map.tapPoint(await roof(destination!.id));
		await expect(status).toHaveCount(0);
		await expect(canvas).toHaveAttribute('data-rail-cell-count', /^[1-9]\d*$/);

		await armBuilding(page, canvas, /build warehouse/i);
		await status.getByRole('button', { name: /^cancel$/i }).click();
		await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
		await expect(canvas).toHaveAttribute('data-industry-building-count', '3');
		await context.close();
	});

	test(`a covered pump site comes into view once: ${name}`, async ({ browser }) => {
		test.slow();
		const map = await openIndustryMap(browser, industryGame(), options);
		const { context, page, canvas } = map;
		const site = [tileCenter(3, 19), tileCenter(4, 19), tileCenter(3, 20), tileCenter(4, 20)];
		const exposedCells = async () =>
			(await Promise.all(site.map((point) => locateMapPoint(canvas, point)))).filter(
				({ exposed }) => exposed
			).length;

		// Drag the site behind the top strip, or behind the phone's bottom bar. The desktop's bottom
		// bar is out of reach: the middle of the free part would have to leave the map.
		const { width, height } = options.viewport;
		const goal = options.touch ? { x: width / 2, y: height - 60 } : { x: 300, y: 48 };
		await exposeMapPoint(page, canvas, site[0]!);
		for (let attempt = 0; attempt < 12 && (await exposedCells()) > 0; attempt += 1) {
			const spot = await locateMapPoint(canvas, tileToMap(4, 20));
			const step = {
				x: Math.max(-100, Math.min(100, goal.x - spot.x)),
				y: Math.max(-150, Math.min(150, goal.y - spot.y))
			};
			const from = { x: width / 2, y: height * 0.42 };
			await map.drag(from, { x: from.x + step.x, y: from.y + step.y });
			await waitForCamera(page, canvas);
		}
		const covered = await locateMapPoint(canvas, tileToMap(4, 20));
		expect(covered.exposed).toBe(false);
		expect(covered.y).toBeGreaterThan(0);
		expect(covered.y).toBeLessThan(height);

		await armBuilding(page, canvas, /build water pump/i);
		await expect.poll(exposedCells).toBeGreaterThan(0);

		// The player leaves the site. Another snapshot does not bring the camera back.
		await waitForCamera(page, canvas);
		const from = { x: width * 0.75, y: height * 0.4 };
		for (let repeat = 0; repeat < 4; repeat += 1) {
			await map.drag(from, { x: width * 0.3, y: from.y });
		}
		await waitForCamera(page, canvas);
		const left = await screenCenter(canvas);
		const spot = await locateMapPoint(canvas, left);
		await (options.touch ? page.touchscreen.tap(spot.x, spot.y) : page.mouse.click(spot.x, spot.y));
		await expect(map.inspector).toBeVisible();
		await expect(map.status).toBeVisible();
		await waitForCamera(page, canvas);
		expect(await screenCenter(canvas)).toEqual(left);
		await context.close();
	});
}

test('wheel, pan keys, Escape and right-click', async ({ browser }) => {
	const { context, page, canvas, status, inspector } = await openIndustryMap(
		browser,
		industryGame()
	);
	await zoomTo(page, canvas, 0.8);
	const before = await screenCenter(canvas);
	await page.keyboard.down('d');
	await expect.poll(async () => (await screenCenter(canvas)).x).toBeGreaterThan(before.x + 20);
	await page.keyboard.up('d');

	await armBuilding(page, canvas, /build warehouse/i);
	await page.keyboard.press('Escape');
	await expect(status).toHaveCount(0);

	// Right-click cancels a rail route, as before the angled view.
	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await expect(status).toBeVisible();
	const { x, y } = await exposeMapPoint(page, canvas, tileMapPoint(28, 24));
	await page.mouse.click(x, y, { button: 'right' });
	await expect(status).toHaveCount(0);
	await expect(inspector).toHaveCount(0);
	await context.close();
});

test('a stalled packaging plant shows warehouse then rail bubbles, and linking restores its dot', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(300_000);
	const game = stalledPlantGame();
	const plant = game.industrialBuildings.find(({ typeId }) => typeId === 'packaging-plant')!;
	const map = await openIndustryMap(browser, game);
	const { context, page, canvas, status } = map;
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual([
		{
			id: plant.id,
			picture: INDUSTRIAL_BUILDING_ART.warehouse,
			x: expect.any(Number),
			y: expect.any(Number)
		}
	]);
	expect(await statusMarkerIds(canvas)).not.toContain(plant.id);
	expect(
		(await readAutoSave(page)).industrialBuildings.find(({ id }) => id === plant.id)
	).toMatchObject({ status: 'stalled', blockedDays: 0 });

	const column = alertList(page);
	const warehouseAlert = column.locator(
		'.alert-picture[data-picture-id="industry-warehouse-missing:building:packaging-plant"]'
	);
	await expect(warehouseAlert).toBeVisible();
	await expect(warehouseAlert).toHaveAttribute(
		'aria-label',
		/has no warehouse, so Packaging Plant output has nowhere to go/
	);

	// Build a warehouse at 30,12; bubbles hide while placing.
	await armBuilding(page, canvas, /build warehouse/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await clickCanvasTile(page, canvas, 30, 12);
	await expect.poll(() => savedBuildingSites(page)).toContainEqual(['warehouse', 30, 12]);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual([
		{
			id: plant.id,
			picture: UI_ICON_ART.rail,
			x: expect.any(Number),
			y: expect.any(Number)
		}
	]);
	expect(await statusMarkerIds(canvas)).not.toContain(plant.id);
	await expect(
		column.locator(
			'.alert-picture[data-picture-id="industry-warehouse-missing:building:packaging-plant"]'
		)
	).toHaveCount(0);
	const railAlert = column.locator(
		'.alert-picture[data-picture-id="industry-rail-disconnected:building:packaging-plant"]'
	);
	await expect(railAlert).toBeVisible();
	await expect(railAlert).toHaveAttribute('aria-label', /Packaging Plant has no rail link/);
	const warehouse = (await readAutoSave(page)).industrialBuildings.find(
		({ typeId }) => typeId === 'warehouse'
	)!;

	// Link plant -> warehouse; bubbles hide in rail mode, then none remains.
	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await expect(status).toContainText(/select the first building/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await map.tapPoint(await roofPoint(canvas, plant.id));
	await expect(status).toContainText(/select waypoints, then the destination building/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await map.tapPoint(await roofPoint(canvas, warehouse.id));
	await expect(status).toContainText(/new cells/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await map.tapPoint(await roofPoint(canvas, warehouse.id));
	await expect(status).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-rail-cell-count', /^[1-9]\d*$/);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	expect(await statusMarkerIds(canvas)).toContain(plant.id);
	expect(
		(await readAutoSave(page)).industrialBuildings.find(({ id }) => id === plant.id)
	).toMatchObject({ status: 'stalled', blockedDays: 0 });
	await expect(
		column.locator('.alert-picture[data-picture-id^="industry-rail-disconnected:"]')
	).toHaveCount(0);
	await context.close();
});

for (const [name, options] of [
	['mouse on a desktop', { viewport: DESKTOP, touch: false }],
	['touch on a phone', { viewport: PHONE, touch: true }]
] as const) {
	test(`a bubble click opens its building over another building or free land: ${name}`, async ({
		browser
	}) => {
		test.slow();
		test.setTimeout(240_000);
		const game = bubbleClickGame();
		const warehouse = game.industrialBuildings.find(({ typeId }) => typeId === 'warehouse')!;
		const plant = game.industrialBuildings.find(({ typeId }) => typeId === 'packaging-plant')!;
		const snack = game.industrialBuildings.find(({ typeId }) => typeId === 'snack-factory')!;
		const map = await openIndustryMap(browser, game, options);
		const { context, page, canvas, inspector } = map;
		await expect(canvas).toHaveAttribute('data-map-bubble-count', '2');
		const bubbles = await readMapBubbles(canvas);
		const plantBubble = bubbles.find(({ id }) => id === plant.id);
		const snackBubble = bubbles.find(({ id }) => id === snack.id);
		if (!plantBubble || !snackBubble) throw new Error('Missing bubble click fixture bubbles');
		expect(plantBubble.picture).toBe(UI_ICON_ART.rail);
		expect(snackBubble.picture).toBe(UI_ICON_ART.alert);
		const factoryBlockedAlert = alertList(page).locator(
			'.alert-picture[data-picture-id="factory-blocked:building:snack-factory"]'
		);
		await expect(factoryBlockedAlert).toBeVisible();
		await expect(factoryBlockedAlert).toHaveAttribute(
			'aria-label',
			'Snack Factory starved of inputs'
		);

		const halfPictureWidth = ((((2 + 2) * MAP_TILE_WIDTH) / 2) * 0.98) / 2;
		const warehouseMarker = await readMarker(canvas, warehouse.id);
		const warehouseFront = tileToMap(warehouse.mapX + 2, warehouse.mapY + 2);
		expect(Math.abs(plantBubble.x - warehouseMarker.x)).toBeLessThan(halfPictureWidth);
		expect(plantBubble.y).toBeGreaterThanOrEqual(warehouseMarker.pictureTop);
		expect(plantBubble.y).toBeLessThanOrEqual(warehouseFront.y);

		for (const building of game.industrialBuildings) {
			const tile = mapToTile(snackBubble.x, snackBubble.y);
			expect(
				tile.x >= building.mapX &&
					tile.x < building.mapX + 2 &&
					tile.y >= building.mapY &&
					tile.y < building.mapY + 2
			).toBe(false);
			if (building.id === snack.id) continue;
			const front = tileToMap(building.mapX + 2, building.mapY + 2);
			expect(Math.abs(snackBubble.x - front.x)).toBeGreaterThan(halfPictureWidth);
		}

		await map.tapPoint({ x: plantBubble.x, y: plantBubble.y });
		await expect(buildingHeading(inspector, 'Packaging Plant')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(inspector).toHaveCount(0);

		await map.tapPoint({ x: snackBubble.x, y: snackBubble.y });
		await expect(buildingHeading(inspector, 'Snack Factory')).toBeVisible();
		await context.close();
	});
}

test('a game without building alerts has no bubbles and keeps its status dot', async ({
	browser
}) => {
	const game = warehouseOnlyGame();
	const warehouse = game.industrialBuildings[0]!;
	const { context, canvas } = await openIndustryMap(browser, game);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	expect(await statusMarkerIds(canvas)).toContain(warehouse.id);
	await context.close();
});

test('bubbles hide while placing, with Show tracks and while rail is built, and return', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(300_000);
	const game = stalledPlantGame(true);
	const plant = game.industrialBuildings.find(({ typeId }) => typeId === 'packaging-plant')!;
	const warehouse = game.industrialBuildings.find(({ typeId }) => typeId === 'warehouse')!;
	const map = await openIndustryMap(browser, game);
	const { context, page, canvas, status, showTracks } = map;
	const hasRailBubble = async () => {
		await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
		expect(await readMapBubbles(canvas)).toEqual([
			{
				id: plant.id,
				picture: UI_ICON_ART.rail,
				x: expect.any(Number),
				y: expect.any(Number)
			}
		]);
		expect(await statusMarkerIds(canvas)).not.toContain(plant.id);
	};
	await hasRailBubble();
	const oldBubbles = await readMapBubbles(canvas);

	await armBuilding(page, canvas, /build warehouse/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	expect(await statusMarkerIds(canvas)).toContain(plant.id);
	await status.getByRole('button', { name: /^cancel$/i }).click();
	await expect(status).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual(oldBubbles);
	expect(await statusMarkerIds(canvas)).not.toContain(plant.id);

	await showTracks.click();
	await expect(showTracks).toHaveAttribute('aria-pressed', 'true');
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	expect(await statusMarkerIds(canvas)).toContain(plant.id);
	await showTracks.click();
	await expect(showTracks).toHaveAttribute('aria-pressed', 'false');
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual(oldBubbles);

	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await expect(status).toContainText(/select the first building/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	expect(await statusMarkerIds(canvas)).toContain(plant.id);
	await page.keyboard.press('Escape');
	await expect(status).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual(oldBubbles);

	// Completing the only missing rail link leaves 0 bubbles.
	await page.getByRole('button', { name: 'Build rail', exact: true }).click();
	await expect(status).toContainText(/select the first building/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await map.tapPoint(await roofPoint(canvas, plant.id));
	await expect(status).toContainText(/select waypoints, then the destination building/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await map.tapPoint(await roofPoint(canvas, warehouse.id));
	await expect(status).toContainText(/new cells/i);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await map.tapPoint(await roofPoint(canvas, warehouse.id));
	await expect(status).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-rail-cell-count', /^[1-9]\d*$/);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	expect(await statusMarkerIds(canvas)).toContain(plant.id);
	await context.close();
});
