import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { DISTRICT_GROUND_ART, PRODUCT_ART, UI_ICON_ART } from '../lib/assets/gameArt';
import { createFoundingGameAtTile, openStoreAtTile } from '../lib/game/placement';
import { createNewGame } from '../lib/game/state';
import { calculateStockHealth } from '../lib/game/stock';
import type { GameState } from '../lib/game/types';
import { refreshWorldProgress } from '../lib/game/world';
import { createI18n } from '../lib/i18n';
import { MAP_BUBBLE_RISE } from '../lib/phaser/mapBubbles';
import { getFrameMargin } from '../lib/phaser/mapCameraFrame';
import {
	MAP_TILE_WIDTH,
	footprintCenter,
	footprintFrontCorner,
	mapToTile,
	tileCenter
} from '../lib/phaser/mapProjection';
import type { MapPoint } from '../lib/phaser/mapProjection';
import {
	activeMapCanvas,
	alertList,
	clickCanvasTile,
	closePanel,
	closeSaves,
	closeStoreDrawer,
	dragMap,
	exposeMapPoint,
	openBuildMenu,
	openGame,
	openPanel,
	openSaves,
	pauseSimulationIfPossible,
	readAutoSave,
	readCash,
	readMapBubbles,
	resumeSimulation,
	storeDrawer,
	switchMap,
	waitForCamera,
	waitIndustryReady
} from './gameE2eHelpers';

/** The angled shops map: picking, Inspect land, placement, camera and drawer checks. */

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const MAP_BOOT = 60_000;
const MAP = { width: 56, height: 48 };
const DOWNTOWN_STORE_TILE = 'harbor-city-26-19';
const STORE_SIZE = { width: 2, height: 2 };
/** Visible bounds of the 512×512 grocery storefront picture that mapView measures. */
const GROCERY_PICTURE = { left: 0, top: 30, right: 512, bottom: 512 };

/** A downtown grocery store at (26,19) on seed 12, on day 1 with starting cash. */
function downtownGroceryGame(): GameState {
	const base = createNewGame('grocery', 12);
	const city = base.cities.find(({ id }) => id === base.activeCityId)!;
	return createFoundingGameAtTile({
		archetypeId: 'grocery',
		city,
		tileId: DOWNTOWN_STORE_TILE,
		seed: 12
	});
}

function fixtureTileAt(game: GameState, x: number, y: number) {
	const city = game.cities.find(({ id }) => id === game.activeCityId);
	const tile = city?.tiles.find((candidate) => candidate.x === x && candidate.y === y);
	if (!tile) throw new Error(`Fixture tile ${x}, ${y} missing`);
	return tile;
}

/** A point in a grocery store's picture, addressed by its source image pixel. */
function groceryPicturePoint(
	store: { mapX: number; mapY: number },
	imageX: number,
	imageY: number
): MapPoint {
	const footprint = { x: store.mapX, y: store.mapY, ...STORE_SIZE };
	const front = footprintFrontCorner(footprint);
	const visibleWidth = ((footprint.width + footprint.height) * MAP_TILE_WIDTH) / 2;
	const scale = (visibleWidth * 0.98) / (GROCERY_PICTURE.right - GROCERY_PICTURE.left);
	const center = (GROCERY_PICTURE.left + GROCERY_PICTURE.right) / 2;
	return {
		x: front.x + (imageX - center) * scale,
		y: front.y + (imageY - GROCERY_PICTURE.bottom) * scale
	};
}

/** The visible box of a store's standing picture, in map coordinates. */
function storePictureBox(
	store: { mapX: number; mapY: number },
	picture: { left: number; top: number; right: number; bottom: number }
) {
	const front = footprintFrontCorner({ x: store.mapX, y: store.mapY, ...STORE_SIZE });
	const width = (((STORE_SIZE.width + STORE_SIZE.height) * MAP_TILE_WIDTH) / 2) * 0.98;
	const scale = width / (picture.right - picture.left);
	return {
		left: front.x - width / 2,
		right: front.x + width / 2,
		top: front.y - (picture.bottom - picture.top) * scale,
		bottom: front.y,
		width
	};
}

/** A downtown grocery at day 7 with Produce low; Pantry is healthy and both refill on day 7. */
function lowProduceGame(): GameState {
	const base = createNewGame('grocery', 12);
	const city = base.cities.find(({ id }) => id === base.activeCityId)!;
	const founding = createFoundingGameAtTile({
		archetypeId: 'grocery',
		city,
		tileId: DOWNTOWN_STORE_TILE,
		seed: 12
	});
	const store = founding.stores[0]!;
	const products = store.products.map((product) => ({
		...product,
		reorderThreshold: 100,
		targetStock: 2000,
		lots: [
			{
				receivedDay: product.lots[0]!.receivedDay,
				quantity: product.productId === 'produce' ? 45 : 2000
			}
		]
	}));
	return refreshWorldProgress({
		...founding,
		day: 7,
		cash: 500_000,
		finance: {
			...founding.finance,
			currentDayActivity: { ...founding.finance.currentDayActivity, day: 7 }
		},
		decisions: [],
		stores: [{ ...store, products, stockHealth: calculateStockHealth(products) }]
	});
}

/** The founding store plus a second convenience store with no workers yet. */
function understaffedSecondStoreGame(): GameState {
	const base = { ...createNewGame('convenience', 12), cash: 500_000, decisions: [] };
	const city = base.cities.find(({ id }) => id === base.activeCityId)!;
	const game = openStoreAtTile(base, {
		tileId: `${city.id}-26-19`,
		archetypeId: 'convenience'
	});
	if (game.stores.length !== 2) throw new Error('Second store fixture did not open');
	return refreshWorldProgress(game);
}

/** The understaffed second store also has Bottled Water out of stock. */
function lowProductSecondStoreGame(): GameState {
	const game = understaffedSecondStoreGame();
	return refreshWorldProgress({
		...game,
		stores: game.stores.map((store) => {
			if (store.id !== 'store-2') return store;
			const products = store.products.map((product) =>
				product.productId === 'bottled-water' ? { ...product, lots: [] } : product
			);
			return { ...store, products, stockHealth: calculateStockHealth(products) };
		})
	});
}

/** Three stores: two in front/back alignment with a need, and one with its bubble over free land. */
function bubbleClickGame(): GameState {
	const base = createNewGame('grocery', 12);
	const city = base.cities.find(({ id }) => id === base.activeCityId)!;
	let game: GameState = {
		...createFoundingGameAtTile({
			archetypeId: 'grocery',
			city,
			tileId: DOWNTOWN_STORE_TILE,
			seed: 12
		}),
		cash: 500_000,
		decisions: []
	};
	game = openStoreAtTile(game, { tileId: `${city.id}-24-17`, archetypeId: 'grocery' });
	game = openStoreAtTile(game, { tileId: `${city.id}-30-12`, archetypeId: 'convenience' });
	if (game.stores.length !== 3) throw new Error('Bubble click fixture needs three stores');
	game = {
		...game,
		stores: game.stores.map((store, index) => {
			const lowProductId = index === 0 ? 'produce' : index === 2 ? 'bottled-water' : null;
			if (lowProductId === null) return store;
			const products = store.products.map((product) =>
				product.productId === lowProductId ? { ...product, lots: [] } : product
			);
			return { ...store, products, stockHealth: calculateStockHealth(products) };
		})
	};
	return refreshWorldProgress(game);
}

async function waitCityReady(page: Page): Promise<Locator> {
	const canvas = activeMapCanvas(page);
	await expect(canvas).toBeVisible({ timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-store-sprite-count', /\d+/, { timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-city-scenery-count', /\d+/, { timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-terrain-asset-mode', 'image');
	await expect(canvas).toHaveAttribute('data-map-projection', 'isometric');
	await expect(page.locator('#app-boot')).toHaveCount(0);
	await waitForCamera(page, canvas);
	return canvas;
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

/** The map point in the middle of the part that the frame leaves free. */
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

async function tileAtCenter(canvas: Locator): Promise<MapPoint> {
	const { x, y } = await screenCenter(canvas);
	return mapToTile(x, y);
}

async function zoomTo(page: Page, canvas: Locator, zoom: number): Promise<void> {
	const { x, y } = await exposeMapPoint(page, canvas, await screenCenter(canvas));
	await page.mouse.move(x, y);
	const current = Number(await canvas.getAttribute('data-map-zoom'));
	await page.mouse.wheel(0, (current - zoom) * 1000);
	await expect(canvas).toHaveAttribute('data-map-zoom', zoom.toFixed(4));
	await waitForCamera(page, canvas);
}

async function openCityMap(
	browser: Browser,
	options: { game: GameState; viewport?: { width: number; height: number }; touch?: boolean }
) {
	const { game, viewport = DESKTOP, touch = false } = options;
	const { context, page } = await openGame(browser, { game, viewport, hasTouch: touch });
	const canvas = await waitCityReady(page);
	const dismiss = page.getByTestId('opening-guidance-dismiss');
	if (await dismiss.isVisible().catch(() => false)) {
		await dismiss.click();
		await expect(dismiss).toHaveCount(0);
	}
	await waitForCamera(page, canvas);
	await pauseSimulationIfPossible(page);
	const drag = touch ? touchDrag : dragMap;
	return {
		context,
		page,
		canvas,
		touch,
		drag: (from: MapPoint, to: MapPoint) => drag(page, from, to),
		clickPoint: async (point: MapPoint) => {
			const { x, y } = await exposeMapPoint(page, canvas, point, drag);
			if (touch) await page.touchscreen.tap(x, y);
			else await page.mouse.click(x, y);
		},
		tapTile: async (x: number, y: number) => {
			const { x: pageX, y: pageY } = await exposeMapPoint(page, canvas, tileCenter(x, y), drag);
			if (touch) await page.touchscreen.tap(pageX, pageY);
			else await page.mouse.click(pageX, pageY);
		},
		tileInspector: page.getByRole('dialog', { name: /tile details/i }),
		status: page.getByRole('status', { name: /placement status/i }),
		inspectLand: page.getByRole('button', { name: 'Inspect land', exact: true })
	};
}

for (const zoom of [0.6, 1.2, 2.2]) {
	test(`a click opens the tile under it, in every part of the map, at zoom ${zoom}`, async ({
		browser
	}) => {
		test.slow();
		test.setTimeout(420_000);
		const map = await openCityMap(browser, { game: downtownGroceryGame() });
		const { context, page, canvas, tileInspector } = map;
		await zoomTo(page, canvas, zoom);
		// Four corners, the middle of each edge, and tiles behind downtown buildings.
		const samples: [number, number][] = [
			[28, 0],
			[MAP.width - 1, 0],
			[MAP.width - 1, 24],
			[MAP.width - 1, MAP.height - 1],
			[28, MAP.height - 1],
			[0, MAP.height - 1],
			[0, 24],
			[0, 0],
			[31, 17],
			[30, 15],
			[29, 17]
		];
		for (const [x, y] of samples) {
			await clickCanvasTile(page, canvas, x, y);
			await expect(
				tileInspector.getByRole('heading', { name: `Tile ${x}, ${y}`, exact: true })
			).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(tileInspector).toHaveCount(0);
		}
		await context.close();
	});
}

test('a store downtown opens from its roof and front, and its drawer ground loads', async ({
	browser
}) => {
	test.slow();
	const game = downtownGroceryGame();
	const store = game.stores[0]!;
	const map = await openCityMap(browser, { game });
	const { context, page, tileInspector } = map;
	const drawer = storeDrawer(page);
	const storePanel = drawer.getByTestId('store-drawer');

	await map.clickPoint(groceryPicturePoint(store, 256, 120));
	await expect(drawer).toBeVisible();
	await expect(storePanel).toHaveAttribute('data-store-id', store.id);
	const hero = storePanel.locator('header.hero');
	await expect(hero).toHaveCSS('background-image', /downtown-paving\.png/);
	const loadedWidth = await hero.evaluate(async (element) => {
		const match = /url\("?([^")]+)"?\)/.exec(getComputedStyle(element).backgroundImage);
		if (!match) return 0;
		const image = new Image();
		image.src = match[1]!;
		await image.decode().catch(() => {});
		return image.naturalWidth;
	});
	expect(loadedWidth).toBeGreaterThan(0);
	expect(DISTRICT_GROUND_ART.downtown[0]).toContain('downtown-paving.png');
	await closeStoreDrawer(page);
	await expect(drawer).toHaveCount(0);

	await map.clickPoint(groceryPicturePoint(store, 256, 460));
	await expect(drawer).toBeVisible();
	await expect(storePanel).toHaveAttribute('data-store-id', store.id);
	await expect(tileInspector).toHaveCount(0);
	await closeStoreDrawer(page);
	await expect(drawer).toHaveCount(0);
	await context.close();
});

test('a click beside a store roof inside its picture box opens the ground, not the store', async ({
	browser
}) => {
	test.slow();
	const game = downtownGroceryGame();
	const store = game.stores[0]!;
	const map = await openCityMap(browser, { game });
	const { context, page, tileInspector } = map;
	// The picture's top-left corner is transparent; the ground under it is tile (23,18).
	const besideRoof = groceryPicturePoint(store, 60, 60);
	const ground = mapToTile(besideRoof.x, besideRoof.y);
	expect(Math.floor(ground.x)).toBe(23);
	expect(Math.floor(ground.y)).toBe(18);
	await map.clickPoint(besideRoof);
	await expect(storeDrawer(page)).toHaveCount(0);
	await expect(
		tileInspector.getByRole('heading', { name: 'Tile 23, 18', exact: true })
	).toBeVisible();
	await context.close();
});

test('a store can be placed on land that another store covers', async ({ browser }) => {
	test.slow();
	const game = downtownGroceryGame();
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;

	await map.tapTile(25, 18);
	await expect(storeDrawer(page)).toBeVisible();
	await closeStoreDrawer(page);
	await expect(storeDrawer(page)).toHaveCount(0);

	const menu = await openBuildMenu(page);
	await menu.getByRole('button', { name: /build convenience store/i }).click();
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
	await map.tapTile(25, 18);
	await expect.poll(async () => (await readAutoSave(page)).stores.length).toBe(2);
	const opened = (await readAutoSave(page)).stores.find(
		(store) => store.mapX === 24 && store.mapY === 17
	);
	expect(opened).toBeDefined();
	await expect(canvas).toHaveAttribute('data-store-sprite-count', '2');
	await context.close();
});

for (const [name, options] of [
	['mouse on a desktop', { viewport: DESKTOP, touch: false }],
	['touch on a phone', { viewport: PHONE, touch: true }]
] as const) {
	test(`land behind a store is read with Inspect land: ${name}`, async ({ browser }) => {
		test.slow();
		test.setTimeout(240_000);
		const game = downtownGroceryGame();
		const map = await openCityMap(browser, { game, ...options });
		const { context, page, canvas, tileInspector, inspectLand } = map;
		const storesBefore = (await readAutoSave(page)).stores.length;
		const cashBefore = await readCash(page);

		await map.tapTile(25, 18);
		const drawer = storeDrawer(page);
		await expect(drawer).toBeVisible();
		await expect(drawer.getByTestId('store-drawer')).toHaveAttribute('data-store-id', 'store-1');
		await closeStoreDrawer(page);
		await expect(drawer).toHaveCount(0);

		await expect(inspectLand).toBeVisible();
		await inspectLand.click();
		await expect(inspectLand).toHaveAttribute('aria-pressed', 'true');
		await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'true');

		await map.tapTile(25, 18);
		await expect(
			tileInspector.getByRole('heading', { name: 'Tile 25, 18', exact: true })
		).toBeVisible();
		const inspectedTile = fixtureTileAt(game, 25, 18);
		const i18n = createI18n('en');
		const expectedStats: [string, string][] = [
			[i18n.t('tileInspector.demand'), String(inspectedTile.demand)],
			[i18n.t('tileInspector.rent'), i18n.format.currency(inspectedTile.rent)],
			[i18n.t('tileInspector.footTraffic'), String(inspectedTile.footTraffic)],
			[i18n.t('tileInspector.customerFit'), String(inspectedTile.customerFit)]
		];
		const statRows = tileInspector.locator('.tile-stats > div');
		await expect(statRows).toHaveCount(expectedStats.length);
		for (const [label, value] of expectedStats) {
			const row = statRows.filter({ has: page.locator('dt', { hasText: label }) });
			await expect(row).toHaveCount(1);
			await expect(row.locator('dt')).toHaveText(label);
			await expect(row.locator('dd')).toHaveText(value);
		}
		await expect(storeDrawer(page)).toHaveCount(0);
		expect((await readAutoSave(page)).stores.length).toBe(storesBefore);
		expect(await readCash(page)).toBe(cashBefore);
		await page.getByRole('button', { name: /close tile inspector/i }).click();
		await expect(tileInspector).toHaveCount(0);

		// The store's own tiles still open its drawer while Inspect land is on.
		await map.tapTile(26, 19);
		await expect(drawer).toBeVisible();
		await expect(drawer.getByTestId('store-drawer')).toHaveAttribute('data-store-id', 'store-1');
		await closeStoreDrawer(page);
		await expect(drawer).toHaveCount(0);

		await expect(inspectLand).toBeVisible();
		await inspectLand.click();
		await expect(inspectLand).toHaveAttribute('aria-pressed', 'false');
		await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');
		await map.tapTile(25, 18);
		await expect(drawer).toBeVisible();
		await expect(drawer.getByTestId('store-drawer')).toHaveAttribute('data-store-id', 'store-1');
		await context.close();
	});
}

for (const [name, options] of [
	['mouse on a desktop', { viewport: DESKTOP, touch: false }],
	['touch on a phone', { viewport: PHONE, touch: true }]
] as const) {
	test(`drag, select, place and cancel on the city map: ${name}`, async ({ browser }) => {
		test.slow();
		test.setTimeout(300_000);
		const game = downtownGroceryGame();
		const map = await openCityMap(browser, { game, ...options });
		const { context, page, canvas, tileInspector } = map;

		const start = await exposeMapPoint(
			page,
			canvas,
			await screenCenter(canvas),
			map.touch ? touchDrag : dragMap
		);
		const movedFrom = await screenCenter(canvas);
		await map.drag(start, { x: start.x - 90, y: start.y - 30 });
		await expect.poll(async () => (await screenCenter(canvas)).x - movedFrom.x).toBeGreaterThan(20);
		await expect(tileInspector).toHaveCount(0);
		await expect(storeDrawer(page)).toHaveCount(0);

		await map.tapTile(36, 12);
		await expect(
			tileInspector.getByRole('heading', { name: 'Tile 36, 12', exact: true })
		).toBeVisible();
		if (map.touch) await page.getByRole('button', { name: /close tile inspector/i }).click();
		else await page.keyboard.press('Escape');
		await expect(tileInspector).toHaveCount(0);

		await map.tapTile(26, 19);
		const drawer = storeDrawer(page);
		await expect(drawer).toBeVisible();
		await expect(drawer.getByTestId('store-drawer')).toHaveAttribute('data-store-id', 'store-1');
		if (map.touch) await closeStoreDrawer(page);
		else await page.keyboard.press('Escape');
		await expect(drawer).toHaveCount(0);

		const menu = await openBuildMenu(page);
		await menu.getByRole('button', { name: /build convenience store/i }).click();
		await expect(map.status).toBeVisible();
		await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
		await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'true');
		await map.tapTile(30, 25);
		await expect.poll(async () => (await readAutoSave(page)).stores.length).toBe(2);
		await expect(canvas).toHaveAttribute('data-store-sprite-count', '2');
		await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
		await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');

		const secondMenu = await openBuildMenu(page);
		await secondMenu.getByRole('button', { name: /build convenience store/i }).click();
		await expect(map.status).toBeVisible();
		await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'true');
		await map.status.getByRole('button', { name: /^cancel$/i }).click();
		await expect(map.status).toHaveCount(0);
		await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
		await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');

		if (!map.touch) {
			const zoomBefore = Number(await canvas.getAttribute('data-map-zoom'));
			const pointer = await exposeMapPoint(page, canvas, await screenCenter(canvas));
			await page.mouse.move(pointer.x, pointer.y);
			await page.mouse.wheel(0, -400);
			await expect
				.poll(async () => Number(await canvas.getAttribute('data-map-zoom')))
				.toBeGreaterThan(zoomBefore);
			await waitForCamera(page, canvas);

			const cameraBefore = await screenCenter(canvas);
			await page.keyboard.down('d');
			await expect
				.poll(async () => (await screenCenter(canvas)).x)
				.toBeGreaterThan(cameraBefore.x + 20);
			await page.keyboard.up('d');

			const thirdMenu = await openBuildMenu(page);
			await thirdMenu.getByRole('button', { name: /build convenience store/i }).click();
			await expect(map.status).toBeVisible();
			await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'true');
			await page.keyboard.press('Escape');
			await expect(map.status).toHaveCount(0);
			await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
			await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');
		}
		await context.close();
	});
}

for (const [name, options] of [
	['mouse on a desktop', { viewport: DESKTOP, touch: false }],
	['touch on a phone', { viewport: PHONE, touch: true }]
] as const) {
	test(`a new game's first store can be placed: ${name}`, async ({ browser }) => {
		test.slow();
		const { context, page } = await openGame(browser, {
			viewport: options.viewport,
			hasTouch: options.touch
		});
		try {
			const canvas = await waitCityReady(page);
			const dismiss = page.getByTestId('opening-guidance-dismiss');
			if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
			const menu = await openBuildMenu(page);
			await menu.getByRole('button', { name: /build boutique goods/i }).click();
			await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
			const drag = options.touch ? touchDrag : dragMap;
			const { x, y } = await exposeMapPoint(page, canvas, tileCenter(1, 6), drag);
			if (options.touch) await page.touchscreen.tap(x, y);
			else await page.mouse.click(x, y);
			await expect(canvas).toHaveAttribute('data-store-marker-mode', 'image');
			await expect(canvas).toHaveAttribute('data-store-sprite-count', '1');
			await expect.poll(async () => (await readAutoSave(page)).stores.length).toBe(1);
		} finally {
			await context.close();
		}
	});
}

test('the city is faded while a store is placed and clear after building or cancelling', async ({
	browser
}) => {
	test.slow();
	const map = await openCityMap(browser, { game: downtownGroceryGame() });
	const { context, page, canvas, status } = map;

	await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');
	const menu = await openBuildMenu(page);
	await menu.getByRole('button', { name: /build convenience store/i }).click();
	await expect(status).toBeVisible();
	await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'true');
	await status.getByRole('button', { name: /^cancel$/i }).click();
	await expect(status).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');

	const secondMenu = await openBuildMenu(page);
	await secondMenu.getByRole('button', { name: /build convenience store/i }).click();
	await expect(status).toBeVisible();
	await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'true');
	await map.tapTile(30, 25);
	await expect.poll(async () => (await readAutoSave(page)).stores.length).toBe(2);
	await expect(canvas).toHaveAttribute('data-city-scenery-faded', 'false');
	await context.close();
});

test('opening a store downtown lowers the scenery count and loading the save restores it', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(240_000);
	const game = { ...createNewGame('convenience', 12), cash: 250_000 };
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;
	const before = Number(await canvas.getAttribute('data-city-scenery-count'));
	expect(before).toBeGreaterThan(0);

	const menu = await openBuildMenu(page);
	await menu.getByRole('button', { name: /build convenience store/i }).click();
	await map.tapTile(26, 19);
	await expect.poll(async () => (await readAutoSave(page)).stores.length).toBe(2);
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-city-scenery-count')))
		.toBeLessThan(before);
	const afterOpen = Number(await canvas.getAttribute('data-city-scenery-count'));

	const saves = await openSaves(page);
	await page.getByRole('textbox', { name: /slot name/i }).fill('City pieces');
	await page.getByRole('button', { name: /save slot/i }).click();
	await expect(page.getByText(/Saved City pieces/i)).toBeVisible();
	await closeSaves(page, saves);

	// Another store changes the scenery; loading the slot must restore the saved count.
	const secondMenu = await openBuildMenu(page);
	await secondMenu.getByRole('button', { name: /build convenience store/i }).click();
	await map.tapTile(30, 25);
	await expect.poll(async () => (await readAutoSave(page)).stores.length).toBe(3);
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-city-scenery-count')))
		.toBeLessThan(afterOpen);

	const reloadSaves = await openSaves(page);
	await expect(page.getByRole('heading', { name: 'City pieces', exact: true })).toBeVisible();
	await reloadSaves.getByRole('button', { name: /^Load$/i }).click();
	await expect(page.getByText(/Loaded City pieces/i)).toBeVisible();
	await expect(canvas).toHaveAttribute('data-store-sprite-count', '2');
	await expect
		.poll(async () => Number(await canvas.getAttribute('data-city-scenery-count')))
		.toBe(afterOpen);
	await context.close();
});

test('the camera centres the first store and never loses the map after dragging each side', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(300_000);
	const game = downtownGroceryGame();
	const store = game.stores[0]!;
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;

	const expected = footprintCenter({
		x: store.mapX,
		y: store.mapY,
		width: STORE_SIZE.width,
		height: STORE_SIZE.height
	});
	await expect
		.poll(async () => {
			const center = await screenCenter(canvas);
			return Math.hypot(center.x - expected.x, center.y - expected.y);
		})
		.toBeLessThan(1);

	const left = { x: 200, y: 400 };
	const right = { x: 1200, y: 400 };
	const top = { x: 700, y: 150 };
	const bottom = { x: 700, y: 650 };
	for (const [from, to, corner] of [
		[right, left, { x: MAP.width, y: 0 }],
		[left, right, { x: 0, y: MAP.height }],
		[top, bottom, { x: 0, y: 0 }],
		[bottom, top, { x: MAP.width, y: MAP.height }]
	] as const) {
		for (let repeat = 0; repeat < 5; repeat += 1) await dragMap(page, from, to);
		await waitForCamera(page, canvas);
		const middle = await tileAtCenter(canvas);
		expect(Math.min(middle.x, middle.y)).toBeGreaterThanOrEqual(-0.01);
		expect(middle.x).toBeLessThanOrEqual(MAP.width + 0.01);
		expect(middle.y).toBeLessThanOrEqual(MAP.height + 0.01);
		expect(middle.x).toBeCloseTo(corner.x, 0);
		expect(middle.y).toBeCloseTo(corner.y, 0);
	}
	await context.close();
});

test('a low product shows one bubble with that product, which clears after restocking', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(240_000);
	const game = lowProduceGame();
	const store = game.stores[0]!;
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	const bubbles = await readMapBubbles(canvas);
	expect(bubbles).toHaveLength(1);
	expect(bubbles[0]).toMatchObject({ id: store.id, picture: PRODUCT_ART.produce.path });
	const box = storePictureBox(store, GROCERY_PICTURE);
	const zoom = Number(await canvas.getAttribute('data-map-zoom'));
	expect(Math.abs(bubbles[0]!.x - (box.left + box.width / 2))).toBeLessThanOrEqual(1);
	expect(Math.abs(bubbles[0]!.y - (box.top - MAP_BUBBLE_RISE / zoom))).toBeLessThanOrEqual(1);

	const column = alertList(page);
	const stockAlert = column.locator(
		'.alert-picture[data-picture-id="store-stock:product:produce"]'
	);
	await expect(stockAlert).toBeVisible();
	await expect(stockAlert).toHaveAttribute('aria-label', /^Store #1: /);

	// The opening day closes on day 7, when the weekly replenishment restocks the shelf.
	// Stay at 1x so the pause lands before the next weekly cycle can run dry again.
	await resumeSimulation(page);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0', { timeout: 120_000 });
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await pauseSimulationIfPossible(page);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(
		column.locator('.alert-picture[data-picture-id="store-stock:product:produce"]')
	).toHaveCount(0);
	await expect
		.poll(async () => {
			const saved = await readAutoSave(page);
			return saved.stores[0]!.products.find(
				(product) => product.productId === 'produce'
			)!.lots.reduce((total, lot) => total + lot.quantity, 0);
		})
		.toBeGreaterThan(1000);
	await context.close();
});

test('a store without workers shows the people bubble, which clears after hiring and assignment', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(240_000);
	const game = understaffedSecondStoreGame();
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	const bubbles = await readMapBubbles(canvas);
	expect(bubbles).toHaveLength(1);
	expect(bubbles[0]).toMatchObject({ id: 'store-2', picture: UI_ICON_ART.people });

	const column = alertList(page);
	const understaffedAlert = column.locator(
		'.alert-picture[data-picture-id="store-understaffed:store-type:convenience"]'
	);
	await expect(understaffedAlert).toBeVisible();
	await expect(understaffedAlert).toHaveAttribute(
		'aria-label',
		/Store #2 is short 3 staff members/
	);

	const staff = await openPanel(page, 'staff');
	const candidates = staff.getByRole('region', { name: 'Candidates' });
	await candidates.locator('[data-candidate-role="manager"]').first().getByRole('button').click();
	await expect(candidates.locator('[data-candidate-role="manager"]')).toHaveCount(1);
	for (const remaining of [2, 1]) {
		await candidates.locator('[data-candidate-role="general"]').first().getByRole('button').click();
		await expect(candidates.locator('[data-candidate-role="general"]')).toHaveCount(remaining);
	}
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await expect(
		column.locator('.alert-picture[data-picture-id^="store-understaffed:"]')
	).toHaveCount(0);
	await expect
		.poll(async () => {
			const saved = await readAutoSave(page);
			return saved.staff.filter((member) => member.assignedStoreId === 'store-2').length;
		})
		.toBe(3);
	await closePanel(page, 'staff');
	await context.close();
});

test('a store with a low product and too few workers shows the product bubble', async ({
	browser
}) => {
	test.slow();
	const game = lowProductSecondStoreGame();
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	const bubbles = await readMapBubbles(canvas);
	expect(bubbles).toHaveLength(1);
	expect(bubbles[0]).toMatchObject({
		id: 'store-2',
		picture: PRODUCT_ART['bottled-water'].path
	});
	const column = alertList(page);
	const stockAlert = column.locator(
		'.alert-picture[data-picture-id="store-stock:product:bottled-water"]'
	);
	const staffAlert = column.locator(
		'.alert-picture[data-picture-id="store-understaffed:store-type:convenience"]'
	);
	await expect(stockAlert).toBeVisible();
	await expect(staffAlert).toBeVisible();
	await expect(stockAlert).toHaveAttribute('aria-label', /Store #2:/);
	await expect(staffAlert).toHaveAttribute('aria-label', /Store #2 is short/);
	await context.close();
});

for (const [name, options] of [
	['mouse on a desktop', { viewport: DESKTOP, touch: false }],
	['touch on a phone', { viewport: PHONE, touch: true }]
] as const) {
	test(`a bubble click opens its store over another store or free land: ${name}`, async ({
		browser
	}) => {
		test.slow();
		test.setTimeout(240_000);
		const game = bubbleClickGame();
		const map = await openCityMap(browser, { game, ...options });
		const { context, page, canvas } = map;
		await expect(canvas).toHaveAttribute('data-map-bubble-count', '3');
		const bubbles = await readMapBubbles(canvas);
		const store1Bubble = bubbles.find(({ id }) => id === 'store-1');
		const store3Bubble = bubbles.find(({ id }) => id === 'store-3');
		if (!store1Bubble || !store3Bubble) throw new Error('Missing bubble click fixture bubbles');
		expect(store1Bubble.picture).toBe(PRODUCT_ART.produce.path);
		expect(store3Bubble.picture).toBe(PRODUCT_ART['bottled-water'].path);

		const column = alertList(page);
		await expect(
			column.locator('.alert-picture[data-picture-id="store-stock:product:produce"]')
		).toBeVisible();
		await expect(
			column.locator('.alert-picture[data-picture-id="store-stock:product:bottled-water"]')
		).toBeVisible();
		await expect(
			column.locator('.alert-picture[data-picture-id="store-understaffed:store-type:convenience"]')
		).toBeVisible();

		// The first bubble card sits over the store behind it.
		const store2 = game.stores.find(({ id }) => id === 'store-2')!;
		const store2Box = storePictureBox(store2, GROCERY_PICTURE);
		expect(store1Bubble.x).toBeGreaterThanOrEqual(store2Box.left);
		expect(store1Bubble.x).toBeLessThanOrEqual(store2Box.right);
		expect(store1Bubble.y).toBeGreaterThanOrEqual(store2Box.top);
		expect(store1Bubble.y).toBeLessThanOrEqual(store2Box.bottom);

		// The third bubble card sits over free land, away from every other store picture.
		for (const store of game.stores) {
			const tile = mapToTile(store3Bubble.x, store3Bubble.y);
			expect(
				tile.x >= store.mapX &&
					tile.x < store.mapX + STORE_SIZE.width &&
					tile.y >= store.mapY &&
					tile.y < store.mapY + STORE_SIZE.height
			).toBe(false);
			if (store.id === 'store-3') continue;
			const front = footprintFrontCorner({ x: store.mapX, y: store.mapY, ...STORE_SIZE });
			expect(Math.abs(store3Bubble.x - front.x)).toBeGreaterThan(store2Box.width / 2);
		}

		const drawer = storeDrawer(page);
		await map.clickPoint({ x: store1Bubble.x, y: store1Bubble.y });
		await expect(drawer).toBeVisible();
		await expect(drawer.getByTestId('store-drawer')).toHaveAttribute('data-store-id', 'store-1');
		await closeStoreDrawer(page);
		await expect(drawer).toHaveCount(0);

		await map.clickPoint({ x: store3Bubble.x, y: store3Bubble.y });
		await expect(drawer).toBeVisible();
		await expect(drawer.getByTestId('store-drawer')).toHaveAttribute('data-store-id', 'store-3');
		await context.close();
	});
}

test('bubbles hide while placing and while Inspect land is on, and return', async ({ browser }) => {
	test.slow();
	const game = lowProduceGame();
	const map = await openCityMap(browser, { game });
	const { context, page, canvas, inspectLand, status } = map;
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	const oldBubbles = await readMapBubbles(canvas);
	expect(oldBubbles).toHaveLength(1);

	const menu = await openBuildMenu(page);
	await menu.getByRole('button', { name: /build convenience store/i }).click();
	await expect(status).toBeVisible();
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await status.getByRole('button', { name: /^cancel$/i }).click();
	await expect(status).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual(oldBubbles);

	await expect(inspectLand).toBeVisible();
	await inspectLand.click();
	await expect(inspectLand).toHaveAttribute('aria-pressed', 'true');
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await inspectLand.click();
	await expect(inspectLand).toHaveAttribute('aria-pressed', 'false');
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '1');
	expect(await readMapBubbles(canvas)).toEqual(oldBubbles);
	await context.close();
});

test('a game without store or building alerts has no bubbles on either map', async ({
	browser
}) => {
	test.slow();
	const game = createNewGame('convenience', 42);
	const map = await openCityMap(browser, { game });
	const { context, page, canvas } = map;
	await expect(canvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(canvas).toHaveAttribute('data-map-bubbles', '[]');
	await switchMap(page, 'industry');
	const industryCanvas = await waitIndustryReady(page);
	await expect(industryCanvas).toHaveAttribute('data-map-bubble-count', '0');
	await expect(industryCanvas).toHaveAttribute('data-map-bubbles', '[]');
	await context.close();
});
