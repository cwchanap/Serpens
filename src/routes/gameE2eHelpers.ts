import { expect, type Browser, type Locator, type Page } from '@playwright/test';
import {
	buildIndustrialBuilding,
	getIndustrialPlacementBlockReason
} from '../lib/game/industryPlacement';
import type { GameState, IndustrialBuildingTypeId } from '../lib/game/types';
import { LANGUAGE_PREFERENCE_STORAGE_KEY } from '../lib/i18n/locales';
import { BROWSER_SAVE_STORAGE_KEY } from '../lib/persistence/browserSaveRepository';
import { BROWSER_SCENARIO_STORAGE_KEY } from '../lib/persistence/browserScenarioRepository';
import {
	createAutoSaveRecord,
	createEmptySaveStore,
	validateSaveStoreSnapshot
} from '../lib/persistence/saveCodec';
import { tileCenter } from '../lib/phaser/mapProjection';
import type { MapPoint } from '../lib/phaser/mapProjection';

/**
 * Shared layout helpers for the game E2E specs. They name player meanings
 * (panel destinations, maps, readouts) and keep the current-layout selectors
 * inside this module, so a frame cutover only swaps the mapping.
 */

export type PanelMeaning =
	| 'goals'
	| 'stores'
	| 'staff'
	| 'managers'
	| 'money'
	| 'moneyDetails'
	| 'chains'
	| 'routes'
	| 'advisor'
	| 'events';

export type GameMapView = 'retail' | 'industry' | 'world';

type TabbedPanelMeaning = Exclude<PanelMeaning, 'goals' | 'events'>;

type PanelDestination = 'stores' | 'staff' | 'supply' | 'money';

interface PanelMapping {
	destination: PanelDestination;
	barLabel: string;
	/** null where the destination has a single panel and shows no tabs. */
	tab: string | null;
}

// HPA-778 frame mapping: destinations open from the bottom bar, tabs live in
// the drawer/tray, and Goals/Events are modals.
const PANEL_MAPPINGS: Record<TabbedPanelMeaning, PanelMapping> = {
	money: { destination: 'money', barLabel: 'Money', tab: 'ledger' },
	moneyDetails: { destination: 'money', barLabel: 'Money', tab: 'details' },
	stores: { destination: 'stores', barLabel: 'Stores', tab: null },
	staff: { destination: 'staff', barLabel: 'Staff', tab: 'staff' },
	managers: { destination: 'staff', barLabel: 'Staff', tab: 'managers' },
	chains: { destination: 'supply', barLabel: 'Supply', tab: 'chains' },
	routes: { destination: 'supply', barLabel: 'Supply', tab: 'routes' },
	advisor: { destination: 'supply', barLabel: 'Supply', tab: 'advisor' }
};

const DESTINATION_LABELS: Record<PanelDestination | 'goals' | 'events', string> = {
	stores: 'Stores',
	staff: 'Staff',
	supply: 'Supply',
	money: 'Money',
	goals: 'Goals',
	events: 'Events'
};

const MAP_VIEW_LABELS: Record<GameMapView, RegExp> = {
	retail: /retail city map/i,
	industry: /industry city map/i,
	world: /world map/i
};

// ---- Fixtures -------------------------------------------------------------

export function buildOnFirstValidTile(
	game: GameState,
	buildingTypeId: IndustrialBuildingTypeId
): GameState {
	const city = game.industryCities.find((candidate) => candidate.id === game.activeIndustryCityId);
	if (!city) throw new Error('Starter industry city missing');
	const tile = city.tiles.find(
		(candidate) => getIndustrialPlacementBlockReason(game, candidate.id, buildingTypeId) === null
	);
	if (!tile) throw new Error(`No valid tile for ${buildingTypeId}`);
	return buildIndustrialBuilding(game, { tileId: tile.id, buildingTypeId });
}

// ---- Opening a game -------------------------------------------------------

export const MAP_BOOT = 60_000;
export const DEFAULT_VIEWPORT = { width: 1440, height: 900 };

function serializedSave(game: GameState): string {
	return JSON.stringify(
		validateSaveStoreSnapshot({
			...createEmptySaveStore(),
			autoSave: createAutoSaveRecord(game, new Date('2026-08-01T12:00:00.000Z'))
		})
	);
}

export async function openGame(
	browser: Browser,
	options: {
		game?: GameState | null;
		locale?: 'en' | 'ja' | 'zh-Hant';
		query?: string;
		viewport?: { width: number; height: number };
		hasTouch?: boolean;
	} = {}
): Promise<{ context: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
	const {
		game = null,
		locale = 'en',
		query = '',
		viewport = DEFAULT_VIEWPORT,
		hasTouch = false
	} = options;
	const context = await browser.newContext({ viewport, hasTouch });
	const page = await context.newPage();
	const save = game ? serializedSave(game) : null;
	await page.addInitScript(
		({ langKey, scenarioKey, saveKey, saveValue, lang }) => {
			window.localStorage.setItem(langKey, lang);
			window.localStorage.removeItem(scenarioKey);
			if (saveValue !== null) window.localStorage.setItem(saveKey, saveValue);
		},
		{
			langKey: LANGUAGE_PREFERENCE_STORAGE_KEY,
			scenarioKey: BROWSER_SCENARIO_STORAGE_KEY,
			saveKey: BROWSER_SAVE_STORAGE_KEY,
			saveValue: save,
			lang: locale
		}
	);
	await page.goto('/' + query);
	return { context, page };
}

export async function waitIndustryReady(page: Page): Promise<Locator> {
	const canvas = activeMapCanvas(page);
	await expect(canvas).toBeVisible({ timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-industry-terrain-asset-mode', 'image', {
		timeout: MAP_BOOT
	});
	await expect(canvas).toHaveAttribute('data-industry-building-count', /\d+/, {
		timeout: MAP_BOOT
	});
	await expect(page.locator('#app-boot')).toHaveCount(0);
	await waitForCamera(page, canvas);
	return canvas;
}

/** The game in the browser's autosave. */
export async function readAutoSave(page: Page): Promise<GameState> {
	const saved = await page.evaluate(
		(key) => window.localStorage.getItem(key),
		BROWSER_SAVE_STORAGE_KEY
	);
	return JSON.parse(saved!).autoSave.game;
}

// ---- Frame parts ---------------------------------------------------------

export function statusBar(page: Page): Locator {
	return page.locator('[data-frame-part="top-strip"]');
}

export function controlDock(page: Page): Locator {
	return page.locator('[data-frame-part="bottom-bar"]');
}

export function timeControls(page: Page): Locator {
	return page.locator('[data-frame-part="time-controls"]');
}

export function menuTrigger(page: Page): Locator {
	return page.getByTestId('game-menu-trigger');
}

export function menuDialog(page: Page): Locator {
	// Structural lookup: the menu's accessible name is localized.
	return page.getByRole('dialog').filter({ has: page.locator('.game-menu') });
}

export function activeMapCanvas(page: Page): Locator {
	return page.locator('.active-map-surface .map-canvas canvas');
}

export function mapViewButton(page: Page, view: GameMapView): Locator {
	return statusBar(page)
		.locator('.map-switch')
		.getByRole('button', { name: MAP_VIEW_LABELS[view] });
}

// ---- Map clicks ----------------------------------------------------------

const CAMERA_ATTRIBUTES = ['view-x', 'view-y', 'view-width', 'view-height', 'zoom'].map(
	(name) => `data-map-${name}`
);

async function readCamera(canvas: Locator): Promise<(string | null)[]> {
	return canvas.evaluate(
		(node, names) => names.map((name) => node.getAttribute(name)),
		CAMERA_ATTRIBUTES
	);
}

/**
 * Waits until two reads of the camera agree. A scene that is still starting reports missing
 * attributes, "NaN" or an empty view, and none of that counts as settled.
 */
export async function waitForCamera(page: Page, canvas: Locator): Promise<void> {
	let previous = '';
	for (let attempt = 0; attempt < 40; attempt += 1) {
		const camera = await readCamera(canvas);
		const isReady =
			camera.every((value) => value && Number.isFinite(Number(value))) &&
			camera.slice(2).every((value) => Number(value) > 0);
		if (isReady && camera.join(',') === previous) return;
		previous = camera.join(',');
		await page.waitForTimeout(150);
	}
	throw new Error(`Camera attributes never settled: ${previous}`);
}

/** The middle of a tile on the angled map. */
export function tileMapPoint(x: number, y: number): MapPoint {
	return tileCenter(x, y);
}

/** Where a map point is on the page now, and whether a click there reaches the canvas. */
export async function locateMapPoint(
	canvas: Locator,
	point: MapPoint
): Promise<MapPoint & { exposed: boolean }> {
	return canvas.evaluate((node, { x, y }) => {
		const read = (name: string) => Number(node.getAttribute(`data-map-view-${name}`));
		const box = node.getBoundingClientRect();
		const pageX = box.x + ((x - read('x')) / read('width')) * box.width;
		const pageY = box.y + ((y - read('y')) / read('height')) * box.height;
		return { x: pageX, y: pageY, exposed: document.elementFromPoint(pageX, pageY) === node };
	}, point);
}

/**
 * The drag between two uncovered parts of the map that brings a page point nearest its middle.
 * It is always longer than the few pixels that still count as a tap on the map.
 */
async function findDrag(canvas: Locator, target: MapPoint): Promise<[MapPoint, MapPoint]> {
	return canvas.evaluate((node, { x, y }) => {
		const box = node.getBoundingClientRect();
		const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		const free: { x: number; y: number }[] = [];
		for (let row = 1; row < 12; row += 1) {
			for (let column = 1; column < 12; column += 1) {
				const spot = {
					x: box.x + (box.width * column) / 12,
					y: box.y + (box.height * row) / 12
				};
				if (document.elementFromPoint(spot.x, spot.y) === node) free.push(spot);
			}
		}
		const distance = (left: typeof middle, right: typeof middle) =>
			Math.hypot(left.x - right.x, left.y - right.y);
		free.sort((left, right) => distance(left, middle) - distance(right, middle));
		const goal = free[0];
		let best: [typeof middle, typeof middle] | null = null;
		let bestMiss = Infinity;
		for (const from of free) {
			for (const to of free) {
				if (distance(from, to) <= 8) continue;
				const miss = distance({ x: x + to.x - from.x, y: y + to.y - from.y }, goal);
				if (miss < bestMiss) [best, bestMiss] = [[from, to], miss];
			}
		}
		if (!best) throw new Error('Too much of the map is covered to drag it');
		return best;
	}, target);
}

export async function dragMap(page: Page, from: MapPoint, to: MapPoint): Promise<void> {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 6 });
	await page.mouse.up();
}

/** Drags the map, as a player would, until a click on the map point reaches the canvas. */
export async function exposeMapPoint(
	page: Page,
	canvas: Locator,
	point: MapPoint,
	drag = dragMap
): Promise<MapPoint> {
	await waitForCamera(page, canvas);
	for (let attempt = 0; attempt < 10; attempt += 1) {
		const { exposed, ...spot } = await locateMapPoint(canvas, point);
		if (exposed) return spot;
		const [from, to] = await findDrag(canvas, spot);
		const before = (await readCamera(canvas)).join(',');
		await drag(page, from, to);
		await expect.poll(async () => (await readCamera(canvas)).join(',')).not.toBe(before);
		await waitForCamera(page, canvas);
	}
	throw new Error(`Map point ${point.x}, ${point.y} stays covered`);
}

export async function clickMapPoint(page: Page, canvas: Locator, point: MapPoint): Promise<void> {
	const { x, y } = await exposeMapPoint(page, canvas, point);
	await page.mouse.click(x, y);
}

export async function clickCanvasTile(
	page: Page,
	canvas: Locator,
	x: number,
	y: number
): Promise<void> {
	await clickMapPoint(page, canvas, tileMapPoint(x, y));
}

// ---- Map bubbles ----------------------------------------------------------

export interface MapBubbleReadout {
	id: string;
	picture: string;
	/** Rounded middle of the bubble card, in map coordinates. */
	x: number;
	y: number;
}

export async function readMapBubbles(canvas: Locator): Promise<MapBubbleReadout[]> {
	const raw = await canvas.getAttribute('data-map-bubbles');
	return raw ? (JSON.parse(raw) as MapBubbleReadout[]) : [];
}

// ---- Panels --------------------------------------------------------------

function barButtonName(label: string): RegExp {
	return new RegExp(`^${label}(?: \\(|$)`, 'i');
}

function destinationDialog(
	page: Page,
	destination: PanelDestination | 'goals' | 'events'
): Locator {
	return page.getByRole('dialog', { name: DESTINATION_LABELS[destination], exact: true });
}

export function panel(page: Page, meaning: PanelMeaning): Locator {
	if (meaning === 'goals') return destinationDialog(page, 'goals');
	if (meaning === 'events') return destinationDialog(page, 'events');
	const mapping = PANEL_MAPPINGS[meaning];
	const dialog = destinationDialog(page, mapping.destination);
	if (mapping.tab === null) return dialog;
	return dialog.filter({
		has: page.locator(`.game-shell-tab[data-tab-id="${mapping.tab}"][aria-pressed="true"]`)
	});
}

/** Goals falls back to the daily result in Money details before founding and in a challenge. */
async function resolveGoalsMeaning(page: Page): Promise<'goals' | 'moneyDetails'> {
	const goalsButton = statusBar(page).locator('.goals, .goals-trophy').first();
	return (await goalsButton.count()) > 0 ? 'goals' : 'moneyDetails';
}

export async function openPanel(page: Page, meaning: PanelMeaning): Promise<Locator> {
	let resolvedMeaning = meaning;
	if (meaning === 'goals') {
		resolvedMeaning = await resolveGoalsMeaning(page);
		if (resolvedMeaning === 'goals') {
			await statusBar(page).locator('.goals, .goals-trophy').first().click();
		} else {
			// Before founding and in a challenge, O resolves to the daily result.
			await page.keyboard.press('o');
		}
	} else if (meaning === 'events') {
		const menu = await openMenu(page);
		await menu.getByRole('button', { name: 'Events', exact: true }).click();
	} else {
		const mapping = PANEL_MAPPINGS[meaning];
		await controlDock(page)
			.getByRole('button', { name: barButtonName(mapping.barLabel) })
			.click();
		if (mapping.tab !== null) {
			await destinationDialog(page, mapping.destination)
				.locator(`.game-shell-tab[data-tab-id="${mapping.tab}"]`)
				.click();
		}
	}
	const open = panel(page, resolvedMeaning);
	await expect(open).toBeVisible();
	return open;
}

export function panelCloseButton(page: Page, meaning: PanelMeaning): Locator {
	return panel(page, meaning).locator('.game-shell-close');
}

export async function closePanel(page: Page, meaning: PanelMeaning): Promise<void> {
	const resolvedMeaning = meaning === 'goals' ? await resolveGoalsMeaning(page) : meaning;
	await panelCloseButton(page, resolvedMeaning).click();
	await expect(panel(page, resolvedMeaning)).toHaveCount(0);
}

// ---- Build menu ----------------------------------------------------------

export function buildMenu(page: Page): Locator {
	return page.getByRole('dialog', { name: /build menu/i });
}

export async function openBuildMenu(page: Page): Promise<Locator> {
	await controlDock(page)
		.getByRole('button', { name: /^build$/i })
		.click();
	const menu = buildMenu(page);
	await expect(menu).toBeVisible();
	return menu;
}

export async function closeBuildMenu(page: Page): Promise<void> {
	const menu = buildMenu(page);
	if ((await menu.count()) === 0) return;
	await menu.getByRole('button', { name: /close build menu/i }).click();
	await expect(menu).toHaveCount(0);
}

// ---- Alerts --------------------------------------------------------------

/** The alert column is persistent frame chrome; pictures open their targets. */
export function alertList(page: Page): Locator {
	return page.locator('[data-frame-part="alert-column"]');
}

export async function openAlertList(page: Page): Promise<Locator> {
	const column = alertList(page);
	await expect(column).toBeVisible();
	return column;
}

function alertButton(scope: Locator, matcher: string | RegExp): Locator {
	return typeof matcher === 'string'
		? scope.getByRole('button', { name: matcher, exact: true })
		: scope.getByRole('button', { name: matcher });
}

export function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAlertLabel(label: string | null, matcher: string | RegExp): boolean {
	if (label === null) return false;
	if (typeof matcher !== 'string') return matcher.test(label);
	return (
		label === matcher ||
		new RegExp(`^${escapeRegExp(matcher)} \\([^()]* days? left\\)$`).test(label)
	);
}

async function clickMatchingRow(groupList: Locator, alertName: string | RegExp): Promise<boolean> {
	const row = alertButton(groupList, alertName).first();
	if ((await row.count()) === 0) return false;
	if (!(await row.isVisible().catch(() => false))) return false;
	await row.click();
	return true;
}

async function clickMatchingOpenGroup(
	scope: Locator,
	alertName: string | RegExp
): Promise<boolean> {
	const openGroups = scope.locator('.group-list');
	const count = await openGroups.count();
	for (let index = 0; index < count; index += 1) {
		if (await clickMatchingRow(openGroups.nth(index), alertName)) return true;
	}
	return false;
}

/**
 * Counts matching alerts at the actual alert-row level, expanding group
 * pictures and the +N hidden-picture list (including nested hidden groups),
 * then restoring the column to its closed state. Single-alert pictures match
 * by their own accessible name; group pictures only match through their rows.
 */
export async function countMatchingAlerts(page: Page, alertName: string | RegExp): Promise<number> {
	const column = await openAlertList(page);
	let matches = 0;
	const matchesLabel = async (target: Locator) =>
		matchesAlertLabel(await target.getAttribute('aria-label'), alertName);
	const countRows = async (scope: Locator) => {
		for (const row of await scope.locator('button.alert-row').all()) {
			if (await matchesLabel(row)) matches += 1;
		}
	};

	for (const picture of await column
		.locator('.alert-column-items button.alert-picture:not([aria-expanded])')
		.all()) {
		if (await matchesLabel(picture)) matches += 1;
	}

	const groups = column.locator('.alert-column-items button.alert-picture[aria-expanded]');
	for (const group of await groups.all()) {
		const groupList = group.locator('..').locator('.group-list');
		const wasOpen = await groupList.count();
		if (wasOpen === 0) await group.click();
		await expect(group.locator('..').locator('.group-list')).toBeVisible();
		await countRows(group.locator('..').locator('.group-list'));
		if (wasOpen === 0) await group.click();
	}

	const more = column.locator('.alert-more');
	if (await more.isVisible().catch(() => false)) {
		if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
		const hidden = column.locator('.hidden-list');
		await expect(hidden).toBeVisible();

		for (const picture of await hidden
			.locator('button.alert-list-picture:not([aria-expanded])')
			.all()) {
			if (await matchesLabel(picture)) matches += 1;
		}

		const hiddenDisclosures = hidden.locator('.alert-disclosure');
		for (const disclosure of await hiddenDisclosures.all()) {
			let groupList = disclosure.locator('.group-list');
			if ((await groupList.count()) === 0) {
				const groupButton = disclosure.locator('button.alert-list-picture[aria-expanded="false"]');
				if ((await groupButton.count()) === 0) continue;
				await groupButton.click();
				groupList = disclosure.locator('.group-list');
			}
			await expect(groupList).toBeVisible();
			await countRows(groupList);
			const back = groupList.locator('.alert-back');
			if ((await back.count()) > 0) await back.click();
		}

		await more.click();
	}

	return matches;
}

export async function followAlert(page: Page, alertName: string | RegExp): Promise<void> {
	const column = await openAlertList(page);

	// An already-open group list (visible or nested under +N) has no trigger
	// button rendered, so search its rows before expanding anything.
	if (await clickMatchingOpenGroup(column, alertName)) return;

	// Single-alert pictures name the alert directly and navigate on click.
	const directPictures = column.locator(
		'.alert-column-items button.alert-picture:not([aria-expanded])'
	);
	for (const picture of await directPictures.all()) {
		if (matchesAlertLabel(await picture.getAttribute('aria-label'), alertName)) {
			await picture.click();
			return;
		}
	}

	// A group picture's name includes only its first alert plus the count, so
	// expand every group candidate and match its individual alert rows.
	const groups = column.locator('button.alert-picture[aria-expanded]');
	const groupCount = await groups.count();
	for (let index = 0; index < groupCount; index += 1) {
		const groupButton = groups.nth(index);
		if ((await groupButton.getAttribute('aria-expanded')) !== 'true') {
			await groupButton.click();
		}
		if (await clickMatchingRow(groupButton.locator('..').locator('.group-list'), alertName)) {
			return;
		}
	}

	// Pictures beyond the visible five live under the +N disclosure.
	const more = column.locator('.alert-more');
	if (await more.isVisible().catch(() => false)) {
		if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
		const hidden = column.locator('.hidden-list');
		await expect(hidden).toBeVisible();
		if (await clickMatchingOpenGroup(hidden, alertName)) return;

		const hiddenSingles = hidden.locator('button.alert-list-picture:not([aria-expanded])');
		for (const picture of await hiddenSingles.all()) {
			if (matchesAlertLabel(await picture.getAttribute('aria-label'), alertName)) {
				await picture.click();
				return;
			}
		}

		const hiddenPictures = hidden.locator('.alert-disclosure');
		const hiddenPictureCount = await hiddenPictures.count();
		for (let index = 0; index < hiddenPictureCount; index += 1) {
			const disclosure = hiddenPictures.nth(index);
			if (await clickMatchingOpenGroup(disclosure, alertName)) return;
			const groupButton = disclosure.locator('button.alert-list-picture[aria-expanded="false"]');
			if ((await groupButton.count()) === 0) continue;
			await groupButton.click();
			const groupList = disclosure.locator('.group-list');
			if (await clickMatchingRow(groupList, alertName)) return;
			const back = groupList.locator('.alert-back');
			if ((await back.count()) > 0) await back.click();
		}
	}

	throw new Error(`Alert not found: ${String(alertName)}`);
}

// ---- Store drawer and product shelf ---------------------------------------

/** The drawer of the selected store; name a store to pin which one. */
export function storeDrawer(page: Page, storeName?: string | RegExp): Locator {
	// Without a name, match structurally: the default name is localized.
	const dialog =
		storeName === undefined
			? page.getByRole('dialog')
			: page.getByRole('dialog', { name: storeName });
	return dialog.filter({ has: page.getByTestId('store-drawer') });
}

/** Opens a store through its row in the stores list, on any map. */
export async function openStoreFromList(page: Page, storeName: string): Promise<Locator> {
	const list = await openPanel(page, 'stores');
	await list.getByRole('button', { name: new RegExp(`^${storeName}, level`) }).click();
	const drawer = storeDrawer(page, storeName);
	await expect(drawer).toBeVisible();
	return drawer;
}

export async function closeStoreDrawer(page: Page): Promise<void> {
	if (await productShelf(page).isVisible()) await closeShelf(page);
	await storeDrawer(page)
		.getByRole('button', { name: /^close store$/i })
		.click();
	await expect(storeDrawer(page)).toHaveCount(0);
}

export function storeLevel(drawer: Locator, level: number): Locator {
	return drawer.getByRole('img', { name: `Level ${level} / 10`, exact: true });
}

export function productShelf(page: Page): Locator {
	return page.getByTestId('product-shelf');
}

/** Opens a product's shelf from its card in the open store drawer. */
export async function openShelf(page: Page, productId: string): Promise<Locator> {
	await storeDrawer(page).getByTestId(`product-card-${productId}`).click();
	const shelf = productShelf(page);
	await expect(shelf).toHaveAttribute('data-product-id', productId);
	await expect(shelf).toBeVisible();
	return shelf;
}

export async function closeShelf(page: Page): Promise<void> {
	// Wide windows show a close cross, narrow ones a Back button.
	await productShelf(page)
		.getByRole('button', { name: /^(close product|back)$/i })
		.click();
	await expect(productShelf(page)).toHaveCount(0);
}

// ---- Rules ----------------------------------------------------------------

/** Taps one rule button until it shows the wanted option. */
export async function setRule(
	scope: Locator,
	groupName: string | RegExp,
	field: 'pricing' | 'inventory' | 'staffing' | 'marketing' | 'service',
	valueName: string
): Promise<void> {
	const button = scope
		.getByRole('group', { name: groupName })
		.locator(`button[data-rule="${field}"]`);
	for (let tap = 0; tap < 5; tap += 1) {
		await expect(button).toBeEnabled();
		const label = (await button.getAttribute('aria-label')) ?? '';
		if (label.includes(`: ${valueName},`)) return;
		await button.click();
		await expect(button).not.toHaveAttribute('aria-label', label);
	}
	throw new Error(`Rule ${field} has no option ${valueName}`);
}

// ---- Disabled reason -----------------------------------------------------

export function disabledReason(page: Page): Locator {
	return controlDock(page).locator('.disabled-copy');
}

export async function readDisabledReason(page: Page): Promise<string> {
	const reason = disabledReason(page);
	await expect(reason).toBeVisible();
	return (await reason.innerText()).trim();
}

// ---- Map switch ----------------------------------------------------------

export async function switchMap(page: Page, view: GameMapView): Promise<void> {
	const button = mapViewButton(page, view);
	const medallion = statusBar(page).getByRole('button', { name: /map view/i });
	// A freshly loaded page can still be hydrating; wait for either the desktop
	// map button or the phone medallion before choosing the interaction.
	await expect
		.poll(
			async () =>
				(await button.isVisible().catch(() => false)) ||
				(await medallion.isVisible().catch(() => false)),
			{ timeout: 15_000 }
		)
		.toBe(true);
	if (await button.isVisible().catch(() => false)) {
		await button.click();
		return;
	}
	// Phone: the medallion opens the compact map switch.
	await medallion.click();
	await button.click();
}

// ---- Menu and saves ------------------------------------------------------

export async function openMenu(page: Page): Promise<Locator> {
	const trigger = menuTrigger(page);
	const menu = menuDialog(page);
	if (!(await menu.isVisible().catch(() => false))) {
		// A just-closed menu can still report aria-expanded="true" for one
		// microtask (e.g. right after changing language). Let the toggle settle
		// before clicking it open again.
		if ((await trigger.getAttribute('aria-expanded')) === 'true') {
			await expect(trigger).toHaveAttribute('aria-expanded', 'false');
		}
		await trigger.click();
	}
	await expect(menu).toBeVisible();
	return menu;
}

export async function closeMenu(page: Page): Promise<void> {
	const menu = menuDialog(page);
	if ((await menu.count()) === 0) return;
	await menu.locator('.game-shell-close').click();
	await expect(menu).toHaveCount(0);
}

export function savesDialog(page: Page): Locator {
	return page.getByRole('dialog', { name: /^saves$/i });
}

export async function openSaves(page: Page): Promise<Locator> {
	const menu = await openMenu(page);
	await menu.getByRole('button', { name: /^saves$/i }).click();
	const dialog = savesDialog(page);
	await expect(dialog).toBeVisible();
	return dialog;
}

export async function closeSaves(page: Page, dialog?: Locator): Promise<void> {
	const saves = dialog ?? savesDialog(page);
	await saves.getByRole('button', { name: /^close$/i }).click();
	await expect(savesDialog(page)).toHaveCount(0);
}

export async function resumeAutoSave(
	page: Page,
	close: 'button' | 'escape' = 'button'
): Promise<void> {
	const saves = await openSaves(page);
	await saves.getByRole('button', { name: /^resume$/i }).click();
	if (close === 'escape') {
		await page.keyboard.press('Escape');
	} else {
		await saves.getByRole('button', { name: /^close$/i }).click();
	}
	await expect(savesDialog(page)).toHaveCount(0);
}

export async function openChallengeCatalog(page: Page): Promise<Locator> {
	const menu = await openMenu(page);
	await menu.getByRole('button', { name: 'Challenge catalog', exact: true }).click();
	const catalog = page.getByRole('dialog', { name: 'Challenge catalog' });
	await expect(catalog).toBeVisible();
	return catalog;
}

export async function closeChallengeCatalog(page: Page): Promise<void> {
	const catalog = page.getByRole('dialog', { name: 'Challenge catalog' });
	await catalog.getByRole('button', { name: 'Close challenge catalog', exact: true }).click();
	await expect(catalog).toHaveCount(0);
}

// ---- Cash and day --------------------------------------------------------

export function cashReadout(page: Page): Locator {
	return page.getByTestId('cash-readout');
}

export async function readCash(page: Page): Promise<number> {
	const cashText = await cashReadout(page).innerText();
	return Number(cashText.replace(/[^0-9.-]/g, ''));
}

export function dayReadout(page: Page): Locator {
	return timeControls(page).locator('.day');
}

export async function readDay(page: Page): Promise<number> {
	const text = await dayReadout(page).innerText();
	return Number(text.match(/\d+/)?.[0] ?? 0);
}

// ---- Time controls -------------------------------------------------------

export function pauseButton(page: Page): Locator {
	return timeControls(page).getByRole('button', { name: /^pause$/i });
}

export function resumeButton(page: Page): Locator {
	return timeControls(page).getByRole('button', { name: /^resume$/i });
}

export async function selectSimulationSpeed(page: Page, speed: 1 | 2 | 5): Promise<void> {
	await timeControls(page)
		.getByRole('button', { name: `${speed}×`, exact: true })
		.click();
}

export async function resumeSimulation(page: Page): Promise<void> {
	await resumeButton(page).click();
}

export async function pauseSimulation(page: Page): Promise<void> {
	const pause = pauseButton(page);
	await expect(pause).toBeVisible();
	await expect(pause).toBeEnabled();
	await pause.focus();
	await pause.press('Space');
	const resume = resumeButton(page);
	const terminalResults = page.getByRole('dialog', { name: 'Challenge results' });
	await expect
		.poll(
			async () =>
				(await resume.isVisible().catch(() => false)) ||
				(await terminalResults.isVisible().catch(() => false)),
			{ timeout: 2_500 }
		)
		.toBe(true);
}

/** Tolerates a clock that is already paused or has no enabled Pause control. */
export async function pauseSimulationIfPossible(page: Page): Promise<void> {
	const pause = pauseButton(page);
	if (
		(await pause.isVisible().catch(() => false)) &&
		(await pause.isEnabled().catch(() => false))
	) {
		await pauseSimulation(page);
	}
}

export async function pauseActiveSimulation(page: Page): Promise<void> {
	await expect(timeControls(page).getByRole('button', { name: /^(pause|resume)$/i })).toBeEnabled({
		timeout: 2_500
	});
	await pauseSimulationIfPossible(page);
}

// ---- Layout checks -------------------------------------------------------

export async function expectActionClearOfControlDesk(page: Page, action: Locator): Promise<void> {
	await action.scrollIntoViewIfNeeded();
	const actionBox = await action.boundingBox();
	if (!actionBox) throw new Error('Inspector action has no bounding box');
	const controls = page.locator(
		[
			'[data-frame-part="top-strip"]:visible',
			'[data-frame-part="alert-column"]:visible',
			'[data-frame-part="time-controls"]:visible',
			'[data-frame-part="bottom-bar"]:visible'
		].join(', ')
	);
	for (const control of await controls.all()) {
		const box = await control.boundingBox();
		if (!box) throw new Error('Visible frame control has no bounding box');
		expect(
			actionBox.x + actionBox.width <= box.x ||
				box.x + box.width <= actionBox.x ||
				actionBox.y + actionBox.height <= box.y ||
				box.y + box.height <= actionBox.y
		).toBe(true);
	}
}
