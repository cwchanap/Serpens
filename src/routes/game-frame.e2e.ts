import {
	expect,
	test,
	type Browser,
	type BrowserContext,
	type Locator,
	type Page
} from '@playwright/test';
import { createI18n } from '../lib/i18n';
import { LANGUAGE_PREFERENCE_STORAGE_KEY } from '../lib/i18n/locales';
import { createNewGame, upgradeStore } from '../lib/game/state';
import { simulateDay } from '../lib/game/simulateDay';
import { openStoreAtTile } from '../lib/game/placement';
import {
	buildIndustrialBuilding,
	getIndustrialPlacementBlockReason
} from '../lib/game/industryPlacement';
import type { IndustrialBuildingTypeId } from '../lib/game/types';
import { openWorldCity, refreshWorldProgress } from '../lib/game/world';
import { createEmptyFinanceState } from '../lib/game/finance';
import { createInitialEventRuntime } from '../lib/game/eventSelection';
import { calculateStockHealth } from '../lib/game/stock';
import { collectGameAlerts } from '../lib/game/alerts';
import { buildAlertReadModel } from '../lib/game/alertReadModel';
import type { GameState } from '../lib/game/types';
import { BROWSER_SAVE_STORAGE_KEY } from '../lib/persistence/browserSaveRepository';
import { BROWSER_SCENARIO_STORAGE_KEY } from '../lib/persistence/browserScenarioRepository';
import {
	createAutoSaveRecord,
	createEmptySaveStore,
	validateSaveStoreSnapshot
} from '../lib/persistence/saveCodec';
import {
	activeMapCanvas,
	controlDock,
	dayReadout,
	escapeRegExp,
	followAlert,
	menuDialog,
	menuTrigger,
	openAlertList,
	openMenu,
	openShelf,
	pauseActiveSimulation,
	productShelf,
	statusBar,
	storeDrawer,
	switchMap,
	timeControls
} from './gameE2eHelpers';

const MAP_BOOT = 60_000;
const DEFAULT_VIEWPORT = { width: 1440, height: 900 };

function serializedSave(game: GameState): string {
	return JSON.stringify(
		validateSaveStoreSnapshot({
			...createEmptySaveStore(),
			autoSave: createAutoSaveRecord(game, new Date('2026-08-01T12:00:00.000Z'))
		})
	);
}

async function openGame(
	browser: Browser,
	options: {
		game?: GameState | null;
		locale?: 'en' | 'ja' | 'zh-Hant';
		query?: string;
		viewport?: { width: number; height: number };
	} = {}
): Promise<{ context: Awaited<ReturnType<Browser['newContext']>>; page: Page }> {
	const { game = null, locale = 'en', query = '', viewport = DEFAULT_VIEWPORT } = options;
	const context = await browser.newContext({ viewport });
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

async function waitForCamera(page: Page, canvas: Locator): Promise<void> {
	let previous = '';
	for (let attempt = 0; attempt < 40; attempt += 1) {
		const attrs = await canvas.evaluate((node) =>
			[
				'data-map-view-x',
				'data-map-view-y',
				'data-map-view-width',
				'data-map-view-height',
				'data-map-scroll-x',
				'data-map-scroll-y',
				'data-map-zoom'
			].map((name) => node.getAttribute(name))
		);
		if (
			attrs.every(
				(value) => value !== null && value.length > 0 && Number.isFinite(Number(value))
			) &&
			Number(attrs[2]) > 0 &&
			Number(attrs[3]) > 0 &&
			Number(attrs[6]) > 0 &&
			attrs.join(',') === previous
		) {
			return;
		}
		previous = attrs.join(',');
		await page.waitForTimeout(150);
	}
	throw new Error(`Camera attributes never settled: ${previous}`);
}

async function waitRetailReady(page: Page): Promise<Locator> {
	const canvas = activeMapCanvas(page);
	await expect(canvas).toBeVisible({ timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-store-sprite-count', /\d+/, { timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-terrain-asset-mode', 'image');
	await expect(page.locator('#app-boot')).toHaveCount(0);
	await waitForCamera(page, canvas);
	return canvas;
}

async function waitIndustryReady(page: Page): Promise<Locator> {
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

function barButton(page: Page, label: string): Locator {
	// Alert badges append " (N alert(s))" to the bar button's accessible name.
	const name = new RegExp(`^${escapeRegExp(label)}( \\([^)]*\\))?$`);
	return controlDock(page).getByRole('button', { name });
}

interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

function boxesOverlap(left: Box, right: Box): boolean {
	return !(
		left.x + left.width <= right.x ||
		right.x + right.width <= left.x ||
		left.y + left.height <= right.y ||
		right.y + right.height <= left.y
	);
}

async function ownsHitPoint(control: Locator): Promise<boolean> {
	return control.evaluate((node) => {
		const box = node.getBoundingClientRect();
		const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
		return hit === node || (hit !== null && node.contains(hit));
	});
}

async function scrollWorldCardCenterIntoList(card: Locator): Promise<void> {
	await card.evaluate((node) => {
		const list = node.closest('.world-node-list');
		if (!(list instanceof HTMLElement)) throw new Error('World city list missing');
		const listBox = list.getBoundingClientRect();
		const cardBox = node.getBoundingClientRect();
		list.scrollTop += cardBox.y + cardBox.height / 2 - (listBox.y + listBox.height / 2);
	});
}

async function expectWorldListBelowStrip(
	strip: Locator,
	worldList: Locator,
	minimumHeight = 1
): Promise<void> {
	await expect
		.poll(async () => {
			const stripBox = await strip.boundingBox();
			const listBox = await worldList.boundingBox();
			return (
				stripBox !== null &&
				listBox !== null &&
				listBox.height >= minimumHeight &&
				stripBox.y + stripBox.height <= listBox.y + 1
			);
		})
		.toBe(true);
}

async function dismissGuidance(page: Page): Promise<void> {
	const dismiss = page.getByTestId('opening-guidance-dismiss');
	if (await dismiss.isVisible().catch(() => false)) {
		await dismiss.click();
		await expect(dismiss).toHaveCount(0);
	}
}

async function startRunningClock(page: Page): Promise<void> {
	await page.clock.pauseAt(Date.now());
	await startRealClock(page);
	await page.clock.runFor(0);
}

async function startRealClock(page: Page): Promise<void> {
	const time = timeControls(page);
	const resume = time.getByRole('button', { name: /^resume$/i });
	if (await resume.isVisible().catch(() => false)) await resume.click();
	await time.getByRole('button', { name: '5×', exact: true }).click();
}

async function readDay(page: Page): Promise<number> {
	const text = await dayReadout(page).innerText();
	return Number(text.match(/\d+/)?.[0] ?? 0);
}

async function visibleDialogs(page: Page): Promise<Locator> {
	return page.locator('[role="dialog"]:visible');
}

async function closeVisibleDialog(page: Page): Promise<void> {
	const dialogs = await visibleDialogs(page);
	await expect(dialogs).toHaveCount(1);
	await dialogs.first().locator('.game-shell-close').click();
	await expect(await visibleDialogs(page)).toHaveCount(0);
}

async function dragMap(page: Page, fromX: number, fromY: number, toX: number, toY: number) {
	await page.mouse.move(fromX, fromY);
	await page.mouse.down();
	await page.mouse.move(toX, toY, { steps: 6 });
	await page.mouse.up();
}

async function clickCanvasTile(page: Page, canvas: Locator, tileX: number, tileY: number) {
	const box = await canvas.boundingBox();
	if (!box) throw new Error('Map canvas has no bounding box');
	const attrs = await canvas.evaluate((node) => ({
		viewX: Number(node.getAttribute('data-map-view-x')),
		viewY: Number(node.getAttribute('data-map-view-y')),
		viewWidth: Number(node.getAttribute('data-map-view-width')),
		viewHeight: Number(node.getAttribute('data-map-view-height'))
	}));
	const worldX = tileX * 32 + 16;
	const worldY = tileY * 32 + 16;
	const clientX = box.x + ((worldX - attrs.viewX) / attrs.viewWidth) * box.width;
	const clientY = box.y + ((worldY - attrs.viewY) / attrs.viewHeight) * box.height;
	await page.mouse.click(clientX, clientY);
}

async function canvasCamera(canvas: Locator): Promise<string> {
	return canvas.evaluate((node) =>
		[
			'data-map-view-x',
			'data-map-view-y',
			'data-map-scroll-x',
			'data-map-scroll-y',
			'data-map-zoom'
		]
			.map((name) => node.getAttribute(name))
			.join(',')
	);
}

// ---- Fixtures -------------------------------------------------------------

function twoStoreGame(): GameState {
	const base = createNewGame('convenience', 20260917);
	const city = base.cities.find((candidate) => candidate.id === base.activeCityId);
	if (!city) throw new Error('Starter retail city missing');
	for (const tile of city.tiles) {
		if (tile.x < 6 || tile.x > 20 || tile.y < 3 || tile.y > 8) continue;
		try {
			const next = openStoreAtTile(
				{ ...base, cash: 1_000_000 },
				{ tileId: tile.id, archetypeId: 'convenience' }
			);
			if (next.stores.length === base.stores.length + 1) return next;
		} catch {
			// try the next candidate tile
		}
	}
	throw new Error('No second store tile found');
}

function buildOnFirstValidTile(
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

function twoIndustryGame(): GameState {
	let game: GameState = {
		...createNewGame('convenience', 20260917),
		cash: 1_000_000,
		decisions: []
	};
	for (const typeId of ['grain-farm', 'salt-mine'] as const) {
		game = buildOnFirstValidTile(game, typeId);
	}
	return game;
}

function groupedStockGame(): GameState {
	const base = twoStoreGame();
	return {
		...base,
		decisions: [],
		stores: base.stores.map((store, index) => {
			const products = store.products.map((product, productIndex) => {
				if (productIndex === 0 || (index === 1 && productIndex === 1)) {
					return { ...product, lots: [] };
				}
				return product;
			});
			return { ...store, products, stockHealth: calculateStockHealth(products) };
		})
	};
}

function alertKindsGame(): GameState {
	const base = twoStoreGame();
	let game: GameState = {
		...base,
		day: 6,
		cash: 100,
		decisions: [],
		finance: {
			...base.finance,
			currentDayActivity: { ...base.finance.currentDayActivity, day: 6 }
		},
		stores: base.stores.map((store, index) => {
			const products = store.products.map((product, productIndex) => {
				if (productIndex === 0 || (index === 1 && productIndex === 1)) {
					return { ...product, lots: [] };
				}
				return product;
			});
			return { ...store, products, stockHealth: calculateStockHealth(products) };
		})
	};
	game = buildOnFirstValidTile({ ...game, cash: 1_000_000 }, 'water-pump');
	return {
		...game,
		cash: 100,
		industrialBuildings: game.industrialBuildings.map((building) => ({
			...building,
			status: 'blocked',
			blockedDays: 2
		}))
	};
}

function missingWarehouseGame(): GameState {
	let game: GameState = {
		...createNewGame('convenience', 20260917),
		cash: 1_000_000,
		decisions: []
	};
	for (const typeId of ['water-pump', 'water-bottler'] as const) {
		game = buildOnFirstValidTile(game, typeId);
	}
	return game;
}

function blockedFactoryGame(): GameState {
	const base = twoStoreGame();
	let game = buildOnFirstValidTile({ ...base, cash: 1_000_000, decisions: [] }, 'water-pump');
	game = {
		...game,
		industrialBuildings: game.industrialBuildings.map((building) => ({
			...building,
			status: 'blocked',
			blockedDays: 2
		}))
	};
	return game;
}

function minorEffectGame(): GameState {
	const base = createNewGame('convenience', 20260917);
	const modifier = {
		id: 'event-modifier-1',
		source: {
			eventId: 'supplier-terms',
			instanceId: 'event-instance-1',
			optionId: 'bulk-discount'
		},
		target: { kind: 'company' as const },
		startsOnDay: 1,
		expiresOnDay: 20,
		stackingKey: 'supplier-bulk-discount:retail-product',
		stackingRule: 'replace' as const,
		effect: {
			kind: 'import-cost-multiplier' as const,
			scope: 'retail-product' as const,
			target: { kind: 'all' as const },
			multiplier: 0.9
		},
		explanation: { key: 'events.supplierTerms.bulkDiscount.modifier' as const, params: {} },
		importance: 'normal' as const
	};
	return {
		...base,
		finance: createEmptyFinanceState(1),
		decisions: [],
		events: {
			...createInitialEventRuntime(1),
			activeModifiers: [modifier],
			nextInstanceSequence: 2,
			nextModifierSequence: 2
		}
	};
}

function allTiersClaimedGame(): GameState {
	const base = createNewGame('convenience', 20260917);
	const template = simulateDay(base).reports.at(-1);
	if (!template) throw new Error('Simulated report template missing');
	let game: GameState = { ...base, cash: 10_000_000, storeCap: 10 };
	for (const cityId of ['campus-junction', 'breadbasket-basin', 'garden-borough'] as const) {
		game = {
			...game,
			world: {
				...game.world,
				revealedCityIds: [...new Set([...game.world.revealedCityIds, cityId])]
			}
		};
		game = { ...openWorldCity(game, cityId), cash: 10_000_000 };
	}
	const city = game.cities.find((candidate) => candidate.id === game.activeCityId);
	if (!city) throw new Error('Active retail city missing');
	for (const tile of city.tiles) {
		if (game.stores.length >= 7) break;
		try {
			const next = openStoreAtTile(game, { tileId: tile.id, archetypeId: 'convenience' });
			if (next.stores.length === game.stores.length + 1) game = next;
		} catch {
			// try the next tile
		}
	}
	if (!game.stores[0]) throw new Error('Founder store missing');
	for (let attempt = 0; attempt < 6; attempt += 1) {
		const currentFounder = game.stores[0]!;
		if (currentFounder.level >= 4) break;
		game = upgradeStore(game, currentFounder.id);
	}
	const founderAfterUpgrades = game.stores[0]!;
	const report100 = {
		...template,
		day: 100,
		companyBookValueAfter: 200_000,
		operatingIncome: 1,
		operatingCashFlow: 1,
		cashAfter: 10_000_000,
		storeReports: [
			{
				...template.storeReports[0]!,
				storeId: founderAfterUpgrades.id,
				replenishment: {
					retailCityId: 'harbor-city' as const,
					configuredSupplyCityId: 'industry-city' as const,
					resolvedSupplyCityId: 'industry-city' as const,
					arrivals: []
				},
				productReports: [
					{
						...template.storeReports[0]!.productReports[0]!,
						productId: 'bottled-water' as const,
						warehouseUnits: 25
					}
				]
			}
		]
	};
	const reports = [report100];
	for (let day = 101; day <= 129; day += 1) {
		reports.push({ ...template, day, operatingIncome: 1, operatingCashFlow: 1, storeReports: [] });
	}
	return refreshWorldProgress({
		...game,
		day: 130,
		finance: createEmptyFinanceState(130),
		reports,
		progression: {
			claims: [
				{ tierId: 'local-shop', claimedOnDay: 100 },
				{ tierId: 'neighborhood-chain', claimedOnDay: 100 },
				{ tierId: 'regional-supplier', claimedOnDay: 100 },
				{ tierId: 'multi-city-operator', claimedOnDay: 100 },
				{ tierId: 'market-leader', claimedOnDay: 130 }
			]
		}
	});
}

function multiStateGame(): GameState {
	let game = twoStoreGame();
	game = buildOnFirstValidTile({ ...game, cash: 1_000_000 }, 'grain-farm');
	return game;
}

function financeReviewGame(): GameState {
	const base = createNewGame('convenience', 42);
	return {
		...base,
		cash: 17_000,
		world: {
			...base.world,
			revealedCityIds: [...base.world.revealedCityIds, 'campus-junction']
		}
	};
}

async function startChallenge(page: Page, name: string): Promise<void> {
	await page.locator('#app-boot').waitFor({ state: 'detached', timeout: MAP_BOOT });
	await openMenu(page);
	await menuDialog(page).getByRole('button', { name: 'Challenge catalog', exact: true }).click();
	const catalog = page.getByRole('dialog', { name: 'Challenge catalog' });
	await expect(catalog).toBeVisible();
	await catalog
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name, exact: true }) })
		.getByRole('button', { name: `Start ${name}`, exact: true })
		.click();
	await expect(page.locator('main.app')).toHaveAttribute('data-play-mode', 'scenario');
	await expect(page.locator('main.app')).toHaveAttribute('data-scenario-command-pending', 'false');
	await waitRetailReady(page);
}

async function startFirstProfit(page: Page): Promise<void> {
	await startChallenge(page, 'First Profit');
}

// ---- Reachability table ---------------------------------------------------

interface ReachRow {
	id: string;
	destination: string;
	tab?: string;
	shortcut?: string;
	mouseOpen: (page: Page) => Promise<Locator>;
	verify: (dialog: Locator) => Promise<void>;
}

function movedDestinationRow(
	id: string,
	destination: string,
	tab: string | null,
	shortcut: string | undefined,
	verify: (dialog: Locator) => Promise<void>
): ReachRow {
	return {
		id,
		destination,
		tab: tab ?? undefined,
		shortcut,
		mouseOpen: async (page) => {
			await barButton(page, destination).click();
			const dialog = page.getByRole('dialog', { name: destination, exact: true });
			await expect(dialog).toBeVisible();
			if (tab !== null) {
				await dialog.locator(`.game-shell-tab[data-tab-id="${tab}"]`).click();
				await expect(
					dialog.locator(`.game-shell-tab[data-tab-id="${tab}"][aria-pressed="true"]`)
				).toBeVisible();
			}
			return dialog;
		},
		verify
	};
}

const REACH_ROWS: ReachRow[] = [
	{
		id: 'build',
		destination: 'Build',
		shortcut: 'b',
		mouseOpen: async (page) => {
			await controlDock(page)
				.getByRole('button', { name: /^build$/i })
				.click();
			const dialog = page.getByRole('dialog', { name: /^build menu$/i });
			await expect(dialog).toBeVisible();
			return dialog;
		},
		verify: async (dialog) => {
			await expect(dialog.locator('.build-menu h2')).toHaveText(/Build Retail/i);
		}
	},
	movedDestinationRow('stores.stores', 'Stores', null, 't', async (dialog) => {
		await expect(dialog.getByTestId('stores-list')).toBeVisible();
	}),
	movedDestinationRow('stores.rules', 'Stores', null, 'p', async (dialog) => {
		await expect(dialog.getByRole('group', { name: 'Company rules' })).toBeVisible();
	}),
	movedDestinationRow('staff', 'Staff', 'staff', 'h', async (dialog) => {
		await expect(
			dialog.locator('.game-shell-tab[data-tab-id="staff"][aria-pressed="true"]')
		).toBeVisible();
		await expect(dialog.getByRole('region', { name: 'Candidates' })).toBeVisible();
	}),
	movedDestinationRow('staff.managers', 'Staff', 'managers', undefined, async (dialog) => {
		await expect(dialog.locator('.managers-panel')).toBeVisible();
	}),
	movedDestinationRow('supply.chains', 'Supply', 'chains', 'g', async (dialog) => {
		await expect(dialog.locator('section.product-chains-panel')).toBeVisible();
		await expect(dialog.locator('section.product-chains-panel')).toHaveAttribute(
			'aria-label',
			'Product Chains'
		);
	}),
	movedDestinationRow('supply.routes', 'Supply', 'routes', 'l', async (dialog) => {
		await expect(dialog.locator('#logistics-heading')).toHaveText('Logistics Operations');
	}),
	movedDestinationRow('supply.advisor', 'Supply', 'advisor', undefined, async (dialog) => {
		await expect(dialog.locator('.advisor h2')).toHaveText('Supply Advisor');
	}),
	movedDestinationRow('money.daily', 'Money', 'daily', undefined, async (dialog) => {
		await expect(dialog.locator('#daily-result-heading')).toHaveText('Daily result');
	}),
	movedDestinationRow('money.reports', 'Money', 'reports', 'r', async (dialog) => {
		await expect(dialog.locator('#reports-heading')).toHaveText('Reports');
	}),
	movedDestinationRow('money.finance', 'Money', 'finance', 'f', async (dialog) => {
		await expect(dialog.locator('#finance-heading')).toHaveText('Finance');
	}),
	{
		id: 'events',
		destination: 'Events',
		shortcut: 'c',
		mouseOpen: async (page) => {
			const menu = await openMenu(page);
			await menu.locator('.game-menu .menu-entry').first().click();
			const dialog = page.getByRole('dialog', { name: 'Events', exact: true });
			await expect(dialog).toBeVisible();
			return dialog;
		},
		verify: async (dialog) => {
			await expect(dialog.locator('#decision-heading')).toHaveText('Decision Queue');
		}
	}
];

async function activateTabByKeyboard(page: Page, tabId: string): Promise<void> {
	const dialog = (await visibleDialogs(page)).first();
	const activeInside = await page.evaluate(() => {
		const shell = document.querySelector('[data-shell]:not([style*="display: none"])');
		return shell ? shell.contains(document.activeElement) : false;
	});
	if (!activeInside) await dialog.evaluate((node) => (node as HTMLElement).focus());
	let reached = false;
	for (let attempt = 0; attempt < 16; attempt += 1) {
		await page.keyboard.press('Tab');
		const activeTab = await page.evaluate(
			() => (document.activeElement as HTMLElement | null)?.getAttribute('data-tab-id') ?? null
		);
		if (activeTab === tabId) {
			reached = true;
			break;
		}
	}
	if (!reached) throw new Error(`Tab ${tabId} not reachable with Tab`);
	await page.keyboard.press('Enter');
	await expect(
		(await visibleDialogs(page))
			.first()
			.locator(`.game-shell-tab[data-tab-id="${tabId}"][aria-pressed="true"]`)
	).toBeVisible();
}

for (const mode of ['before-founding', 'normal', 'challenge'] as const) {
	test(`frame destinations and tabs are reachable (${mode}) with one panel open`, async ({
		browser
	}) => {
		test.slow();
		test.setTimeout(900_000);
		const i18n = createI18n('en');
		const game = mode === 'normal' ? createNewGame('convenience', 42) : null;
		const { context, page } = await openGame(browser, {
			game,
			viewport: { width: 1024, height: 640 }
		});
		try {
			if (mode === 'challenge') await startFirstProfit(page);
			else await waitRetailReady(page);
			await expect(await visibleDialogs(page)).toHaveCount(0);

			for (const row of REACH_ROWS) {
				if (mode === 'challenge' && row.id === 'build') {
					await expect(controlDock(page).getByRole('button', { name: /^build$/i })).toBeDisabled();
					await page.keyboard.press('b');
					await expect(await visibleDialogs(page)).toHaveCount(0);
					continue;
				}
				const dialog = await row.mouseOpen(page);
				await expect(await visibleDialogs(page)).toHaveCount(1);
				await expect(dialog).toBeVisible();
				await row.verify(dialog);
				if (row.id === 'events') {
					await expect(dialog.getByText(i18n.t('decisionQueue.empty'))).toBeVisible();
					await expect(dialog.getByText(i18n.t('activeModifiers.empty'))).toBeVisible();
				}
				await closeVisibleDialog(page);
				await expect(await visibleDialogs(page)).toHaveCount(0);

				if (row.shortcut) {
					await page.keyboard.press(row.shortcut);
					const shortcutDialog = (await visibleDialogs(page)).first();
					await expect(await visibleDialogs(page)).toHaveCount(1);
					await expect(shortcutDialog).toBeVisible();
					await row.verify(shortcutDialog);
					await closeVisibleDialog(page);
				}
			}

			// Goals has no strip in a challenge or before founding: O opens Daily.
			if (mode === 'normal') {
				await statusBar(page).locator('.goals, .goals-trophy').first().click();
				const goals = page.getByRole('dialog', { name: 'Goals', exact: true });
				await expect(goals).toBeVisible();
				await expect(await visibleDialogs(page)).toHaveCount(1);
				await expect(goals.locator('#sandbox-progression-title')).toHaveText('Company progression');
				await closeVisibleDialog(page);
			} else {
				await expect(statusBar(page).locator('.goals, .goals-trophy')).toHaveCount(0);
				await page.keyboard.press('o');
				const daily = page.getByRole('dialog', { name: 'Money', exact: true });
				await expect(daily).toBeVisible();
				await expect(await visibleDialogs(page)).toHaveCount(1);
				await expect(daily.locator('#daily-result-heading')).toHaveText('Daily result');
				await closeVisibleDialog(page);
			}

			// Keyboard tab navigation reaches Advisor from Supply and Daily from Reports.
			await barButton(page, 'Supply').click();
			await expect(page.getByRole('dialog', { name: 'Supply', exact: true })).toBeVisible();
			await activateTabByKeyboard(page, 'advisor');
			const supplyDialog = page.getByRole('dialog', { name: 'Supply', exact: true });
			await expect(supplyDialog.locator('.advisor h2')).toHaveText('Supply Advisor');
			await closeVisibleDialog(page);

			await page.keyboard.press('r');
			await expect(page.getByRole('dialog', { name: 'Money', exact: true })).toBeVisible();
			await activateTabByKeyboard(page, 'daily');
			const moneyDialog = page.getByRole('dialog', { name: 'Money', exact: true });
			await expect(moneyDialog.locator('#daily-result-heading')).toHaveText('Daily result');
			await closeVisibleDialog(page);

			if (mode === 'normal') {
				// Menu actions: language, audio, shortcut help, Saves and challenge catalog.
				let menu = await openMenu(page);
				const language = menu.locator('#language-selector');
				await language.selectOption('ja');
				await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
				menu = await openMenu(page);
				await menu.locator('#language-selector').selectOption('en');
				await expect(page.locator('html')).toHaveAttribute('lang', 'en');

				menu = await openMenu(page);
				const audio = page.getByRole('group', { name: /audio settings/i });
				await expect(audio).toBeVisible();
				const bgm = audio.getByRole('checkbox', { name: 'BGM', exact: true });
				await expect(bgm).toBeVisible();
				await bgm.click();
				const sfx = audio.getByRole('checkbox', { name: 'SFX', exact: true });
				await expect(sfx).toBeVisible();

				await menu
					.locator('.game-menu .menu-entry')
					.filter({ hasText: i18n.t('shortcutCheatSheet.dialog') })
					.click();
				const help = page.getByRole('dialog', { name: /keyboard shortcuts/i });
				await expect(help).toBeVisible();
				await expect(await visibleDialogs(page)).toHaveCount(1);
				await closeVisibleDialog(page);

				menu = await openMenu(page);
				await menu.getByRole('button', { name: i18n.t('gameMenu.saves'), exact: true }).click();
				const saves = page.getByRole('dialog', { name: 'Saves', exact: true });
				await expect(saves).toBeVisible();
				await expect(await visibleDialogs(page)).toHaveCount(1);
				await closeVisibleDialog(page);

				menu = await openMenu(page);
				await menu.getByRole('button', { name: 'Challenge catalog', exact: true }).click();
				const catalog = page.getByRole('dialog', { name: 'Challenge catalog', exact: true });
				await expect(catalog).toBeVisible();
				await closeVisibleDialog(page);

				// Rail building is reached from the industry map bar.
				await page.keyboard.press('2');
				await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'industry');
				await waitIndustryReady(page);
				const rail = controlDock(page).getByRole('button', {
					name: i18n.t('railBuild.toolbar'),
					exact: true
				});
				await expect(rail).toBeVisible();
				await rail.click();
				const placement = page.getByRole('status', { name: /placement status/i });
				await expect(placement).toBeVisible();
				await placement.getByRole('button', { name: /^cancel$/i }).click();
				await expect(placement).toHaveCount(0);
				await page.keyboard.press('1');
				await waitRetailReady(page);
			}

			if (mode === 'challenge') {
				const menu = await openMenu(page);
				for (const key of [
					'scenarioCatalog.challengeDetails',
					'scenarioCatalog.restartChallenge',
					'scenarioCatalog.catalog',
					'scenarioCatalog.returnSandbox',
					'scenarioCatalog.abandon'
				] as const) {
					await expect(menu.getByRole('button', { name: i18n.t(key), exact: true })).toBeVisible();
				}
				await menu
					.getByRole('button', { name: i18n.t('scenarioCatalog.challengeDetails'), exact: true })
					.click();
				const catalog = page.getByRole('dialog', { name: 'Challenge catalog', exact: true });
				await expect(catalog).toBeVisible();
				await closeVisibleDialog(page);

				// Save-check retry buttons are reached on a store whose read failed.
				const retryPage = await context.newPage();
				await retryPage.addInitScript(
					({ storageKey, scenarioKey }) => {
						window.localStorage.removeItem(scenarioKey);
						const original = Storage.prototype.getItem;
						Storage.prototype.getItem = function (key: string) {
							if (key === storageKey) throw new Error('storage read failed');
							return original.call(this, key);
						};
					},
					{ storageKey: BROWSER_SAVE_STORAGE_KEY, scenarioKey: BROWSER_SCENARIO_STORAGE_KEY }
				);
				await retryPage.goto('/');
				const retry = retryPage.getByRole('button', { name: /^retry save read$/i });
				await expect(retry).toBeVisible({ timeout: 15_000 });
				await retry.click();
				await expect(retry).toBeEnabled();
				await retryPage.close();
			}
		} finally {
			await context.close();
		}
	});
}

test('Goals opens by mouse from the completed-goals trophy after all steps', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, {
		game: allTiersClaimedGame(),
		viewport: { width: 1024, height: 640 }
	});
	try {
		await waitRetailReady(page);
		const trophy = statusBar(page).getByRole('button', { name: 'Company goals complete' });
		await expect(trophy).toBeVisible();
		await expect(statusBar(page).locator('.goals')).toHaveCount(0);
		await trophy.click();
		const goals = page.getByRole('dialog', { name: 'Goals', exact: true });
		await expect(goals).toBeVisible();
		await expect(await visibleDialogs(page)).toHaveCount(1);
		await expect(goals.locator('#sandbox-progression-title')).toHaveText('Company progression');
		await expect(goals).toContainText('Ladder complete');
	} finally {
		await context.close();
	}
});

test('modal own letters toggle Goals and Events and block other shortcuts', async ({ browser }) => {
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42),
		viewport: { width: 1024, height: 640 }
	});
	try {
		await waitRetailReady(page);

		await page.keyboard.press('o');
		const goals = page.getByRole('dialog', { name: 'Goals', exact: true });
		await expect(goals).toBeVisible();
		await page.keyboard.press('t');
		await expect(page.getByRole('dialog', { name: 'Stores', exact: true })).toHaveCount(0);
		await expect(goals).toBeVisible();
		await page.keyboard.press('c');
		await expect(page.getByRole('dialog', { name: 'Events', exact: true })).toHaveCount(0);
		await expect(goals).toBeVisible();
		await page.keyboard.press('o');
		await expect(goals).toHaveCount(0);

		await page.keyboard.press('c');
		const events = page.getByRole('dialog', { name: 'Events', exact: true });
		await expect(events).toBeVisible();
		await page.keyboard.press('h');
		await expect(page.getByRole('dialog', { name: 'Staff', exact: true })).toHaveCount(0);
		await expect(events).toBeVisible();
		await page.keyboard.press('o');
		await expect(goals).toHaveCount(0);
		await expect(events).toBeVisible();
		await page.keyboard.press('c');
		await expect(events).toHaveCount(0);
	} finally {
		await context.close();
	}
});

test('typing a stock field keeps text and blocks map keys until the drawer closes', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42),
		query: '?ui-comparison=1',
		viewport: { width: 1024, height: 640 }
	});
	try {
		const canvas = await waitRetailReady(page);
		await startRunningClock(page);
		const detail = storeDrawer(page, 'Store #1');
		await expect(detail).toBeVisible();
		const shelf = await openShelf(page, 'bottled-water');
		await expect(shelf).toBeVisible();

		const stockField = shelf.getByRole('spinbutton', {
			name: /reorder threshold for bottled water/i
		});
		await stockField.focus();
		await stockField.fill('37');
		const dayBefore = await readDay(page);
		const cameraBefore = await canvasCamera(canvas);

		await page.keyboard.press('b');
		await page.keyboard.press('o');
		await page.keyboard.press('w');
		await page.keyboard.press('a');
		await page.keyboard.down('d');
		await page.waitForTimeout(200);
		await page.keyboard.up('d');
		await page.clock.fastForward(1_100);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBe(dayBefore + 1);

		expect(await stockField.inputValue()).toBe('37');
		expect(await visibleDialogs(page)).toHaveCount(1);
		await expect(detail).toBeVisible();
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'retail');
		expect(await canvasCamera(canvas)).toBe(cameraBefore);

		await detail.locator('.game-shell-close').click();
		await expect(detail).toHaveCount(0);
		await page.clock.resume();
		await page.waitForTimeout(300);
		await page.keyboard.down('d');
		await page.waitForTimeout(1500);
		await page.keyboard.up('d');
		await expect.poll(() => canvasCamera(canvas), { timeout: 60_000 }).not.toBe(cameraBefore);
	} finally {
		await context.close();
	}
});

test('live drawer and tray keep the map usable and time running', async ({ browser }) => {
	test.slow();
	test.setTimeout(900_000);
	// Retail: Stores drawer open, drag, swap drawer to another store, day advances.
	const retail = await openGame(browser, { game: twoStoreGame() });
	try {
		const canvas = await waitRetailReady(retail.page);
		await dismissGuidance(retail.page);
		await startRunningClock(retail.page);
		await barButton(retail.page, 'Stores').click();
		const storesDialog = retail.page.getByRole('dialog', { name: 'Stores', exact: true });
		await expect(storesDialog).toBeVisible();
		const dayWithDrawer = await readDay(retail.page);
		await retail.page.clock.fastForward(1_000);
		await expect.poll(() => readDay(retail.page)).toBe(dayWithDrawer + 1);

		const cameraBeforeDrag = await canvasCamera(canvas);
		await dragMap(retail.page, 300, 250, 200, 180);
		await expect.poll(() => canvasCamera(canvas), { timeout: 60_000 }).not.toBe(cameraBeforeDrag);

		await clickCanvasTile(retail.page, canvas, 9, 4);
		await expect(storesDialog).toHaveCount(0);
		const storeDetail = storeDrawer(retail.page, 'Store #2');
		await expect(storeDetail).toBeVisible();
		await expect(await visibleDialogs(retail.page)).toHaveCount(1);
		await expect(storeDetail).toContainText('Store #2');
		const dayAfterSwap = await readDay(retail.page);
		await retail.page.clock.fastForward(1_000);
		await expect.poll(() => readDay(retail.page)).toBe(dayAfterSwap + 1);
	} finally {
		await retail.context.close();
	}

	// Industry: building inspector drawer, another building swap, Supply tray open.
	const industry = await openGame(browser, { game: twoIndustryGame() });
	try {
		const page = industry.page;
		await waitRetailReady(page);
		await dismissGuidance(page);
		await page.keyboard.press('2');
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'industry');
		const canvas = await waitIndustryReady(page);
		await startRealClock(page);

		await clickCanvasTile(page, canvas, 3, 3);
		const inspector = page.getByRole('dialog', { name: /industry tile details/i });
		await expect(inspector).toBeVisible();
		await expect(inspector).toContainText('Grain Farm');
		const dayWithInspector = await readDay(page);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBeGreaterThan(dayWithInspector);

		const cameraBeforeDrag = await canvasCamera(canvas);
		await dragMap(page, 300, 250, 200, 180);
		await expect.poll(() => canvasCamera(canvas), { timeout: 60_000 }).not.toBe(cameraBeforeDrag);

		await clickCanvasTile(page, canvas, 3, 11);
		await expect(inspector).toContainText('Salt Mine');
		await expect(inspector).not.toContainText('Grain Farm');
		await expect(await visibleDialogs(page)).toHaveCount(1);
		const dayAfterSwap = await readDay(page);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBeGreaterThan(dayAfterSwap);

		await closeVisibleDialog(page);
		await barButton(page, 'Supply').click();
		const tray = page.getByRole('dialog', { name: 'Supply', exact: true });
		await expect(tray).toBeVisible();
		const cameraBeforeTrayDrag = await canvasCamera(canvas);
		const trayBox = await tray.boundingBox();
		const canvasBox = await canvas.boundingBox();
		if (!trayBox || !canvasBox) throw new Error('Missing Supply tray or map canvas bounds');
		// The wide Supply tray rises above the lower map; drag inside the band above it.
		// Pan the map down-right so the tile used after the drag stays in view.
		const dragY = trayBox.y - 90;
		const dragX = canvasBox.x + canvasBox.width / 2;
		await dragMap(page, dragX, dragY, dragX + 120, dragY + 40);
		await expect
			.poll(() => canvasCamera(canvas), { timeout: 60_000 })
			.not.toBe(cameraBeforeTrayDrag);
		const dayWithTray = await readDay(page);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBeGreaterThan(dayWithTray);

		await clickCanvasTile(page, canvas, 3, 3);
		await expect(tray).toHaveCount(0);
		await expect(page.getByRole('dialog', { name: /industry tile details/i })).toContainText(
			'Grain Farm'
		);
		await expect(await visibleDialogs(page)).toHaveCount(1);
	} finally {
		await industry.context.close();
	}
});

test('modals and placements stop time and time resumes afterwards', async ({ browser }) => {
	test.slow();
	test.setTimeout(900_000);
	const retail = await openGame(browser, {
		game: createNewGame('convenience', 42),
		viewport: { width: 800, height: 600 }
	});
	try {
		const page = retail.page;
		await waitRetailReady(page);
		await startRunningClock(page);
		const dayAtRest = await readDay(page);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page)).toBe(dayAtRest + 1);

		const expectBlockedModal = async (open: () => Promise<void>, label: string): Promise<void> => {
			const before = await readDay(page);
			await open();
			await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'true');
			await expect(await visibleDialogs(page)).toHaveCount(1);
			await page.clock.fastForward(1_400);
			expect(await readDay(page), `${label} kept time stopped`).toBe(before);
			await closeVisibleDialog(page);
			await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'false');
			await page.clock.runFor(0);
			await page.clock.fastForward(1_000);
			await expect.poll(() => readDay(page), { timeout: 60_000 }).toBe(before + 1);
		};

		await expectBlockedModal(async () => {
			await page.keyboard.press('o');
			await expect(page.getByRole('dialog', { name: 'Goals', exact: true })).toBeVisible();
		}, 'goals modal');
		await expectBlockedModal(async () => {
			await page.keyboard.press('c');
			await expect(page.getByRole('dialog', { name: 'Events', exact: true })).toBeVisible();
		}, 'events modal');
		await expectBlockedModal(async () => {
			await menuTrigger(page).click();
			await expect(menuDialog(page)).toBeVisible();
		}, 'menu modal');
		await expectBlockedModal(async () => {
			const menu = await openMenu(page);
			await menu.getByRole('button', { name: 'Saves', exact: true }).click();
			await expect(page.getByRole('dialog', { name: 'Saves', exact: true })).toBeVisible();
		}, 'saves modal');
		await expectBlockedModal(async () => {
			await page.keyboard.press('?');
			await expect(page.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeVisible();
		}, 'shortcut help modal');
		await expectBlockedModal(async () => {
			const menu = await openMenu(page);
			await menu.getByRole('button', { name: 'Challenge catalog', exact: true }).click();
			await expect(page.getByRole('dialog', { name: 'Challenge catalog' })).toBeVisible();
		}, 'challenge catalog modal');

		// Store placement.
		await controlDock(page)
			.getByRole('button', { name: /^build$/i })
			.click();
		await page
			.getByRole('dialog', { name: /build menu/i })
			.getByRole('button', { name: /build convenience store/i })
			.first()
			.click();
		const storePlacement = page.getByRole('status', { name: /placement status/i });
		await expect(storePlacement).toBeVisible();
		await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'true');
		const beforeStorePlacement = await readDay(page);
		await page.clock.fastForward(1_400);
		expect(await readDay(page)).toBe(beforeStorePlacement);
		await storePlacement.getByRole('button', { name: /^cancel$/i }).click();
		await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'false');
		await page.clock.runFor(0);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBe(beforeStorePlacement + 1);
	} finally {
		await retail.context.close();
	}

	// Building and rail placement on the industry map, after its scene is ready.
	const industry = await openGame(browser, {
		game: createNewGame('convenience', 42),
		viewport: { width: 800, height: 600 }
	});
	try {
		const page = industry.page;
		await waitRetailReady(page);
		await page.keyboard.press('2');
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'industry');
		await waitIndustryReady(page);
		await startRunningClock(page);

		await controlDock(page)
			.getByRole('button', { name: /^build$/i })
			.click();
		await page
			.getByRole('dialog', { name: /build menu/i })
			.getByRole('button', { name: /build grain farm/i })
			.first()
			.click();
		const placement = page.getByRole('status', { name: /placement status/i });
		await expect(placement).toBeVisible();
		await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'true');
		const beforeBuilding = await readDay(page);
		await page.clock.fastForward(1_400);
		expect(await readDay(page)).toBe(beforeBuilding);
		await placement.getByRole('button', { name: /^cancel$/i }).click();
		await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'false');
		await page.clock.runFor(0);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBe(beforeBuilding + 1);

		await controlDock(page)
			.getByRole('button', { name: createI18n('en').t('railBuild.toolbar'), exact: true })
			.click();
		await expect(placement).toBeVisible();
		await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'true');
		const beforeRail = await readDay(page);
		await page.clock.fastForward(1_400);
		expect(await readDay(page)).toBe(beforeRail);
		await placement.getByRole('button', { name: /^cancel$/i }).click();
		await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'false');
		await page.clock.runFor(0);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page)).toBe(beforeRail + 1);
	} finally {
		await industry.context.close();
	}

	// Finance review and challenge results are the remaining modal surfaces;
	// each must stop the real clock and let it resume after dismissal.
	const otherModals = await openGame(browser, {
		game: financeReviewGame(),
		viewport: { width: 800, height: 600 }
	});
	try {
		const page = otherModals.page;
		const main = page.locator('main.app');
		await waitRetailReady(page);
		await startRunningClock(page);
		const clockStart = await readDay(page);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page)).toBe(clockStart + 1);

		const beforeFinance = await readDay(page);
		await page.keyboard.press('3');
		await expect(page.locator('.world-map')).toBeVisible();
		await page
			.getByRole('group', { name: 'Cities', exact: true })
			.getByRole('button', { name: /campus junction/i })
			.click();
		await expect(page.getByRole('dialog', { name: 'City details' })).toBeVisible();
		await page.getByRole('button', { name: 'Finance opening', exact: true }).click();
		const review = page.getByRole('dialog', { name: 'Review financing' });
		await expect(review).toBeVisible();
		await expect(main).toHaveAttribute('data-simulation-blocked', 'true');
		await page.clock.fastForward(1_400);
		expect(await readDay(page), 'finance review kept time stopped').toBe(beforeFinance);
		await review.locator('.game-shell-close').click();
		await expect(review).toHaveCount(0);
		await expect(main).toHaveAttribute('data-simulation-blocked', 'false');
		await page.clock.runFor(0);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBe(beforeFinance + 1);
		await closeVisibleDialog(page); // city details drawer behind the review
		await page.keyboard.press('1');
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'retail');
		await waitRetailReady(page);

		// Abandoning First Profit opens the challenge results modal. Starting a
		// challenge pauses the clock by design, so resume it and prove the
		// challenge clock is running before abandoning. Abandoning pauses the
		// clock again and the results modal inerts the frame controls, so invoke
		// the real Resume button handler to leave the clock unpaused while the
		// results modal is open — only the modal's stop-time gate can then hold
		// the day, and time must move on fast-forward once the modal closes.
		await startFirstProfit(page);
		await startRealClock(page);
		await expect(main).toHaveAttribute('data-simulation-paused', 'false');
		const challengeDay = await readDay(page);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page)).toBe(challengeDay + 1);

		const menu = await openMenu(page);
		await menu.getByRole('button', { name: 'Abandon challenge', exact: true }).click();
		await menu.getByRole('button', { name: 'Confirm abandon', exact: true }).click();
		const results = page.getByRole('dialog', { name: 'Challenge results' });
		await expect(results).toBeVisible();
		await expect(main).toHaveAttribute('data-play-mode', 'sandbox');
		await expect(main).toHaveAttribute('data-simulation-paused', 'true');
		await expect(main).toHaveAttribute('data-simulation-blocked', 'true');
		expect(
			await timeControls(page).evaluate((node) => node.hasAttribute('inert')),
			'results modal backdrop inerts the frame time controls'
		).toBe(true);
		const resume = timeControls(page).locator('.play-toggle');
		await expect(resume).toHaveAttribute('aria-label', /^resume$/i);
		await resume.dispatchEvent('click');
		await expect(main).toHaveAttribute('data-simulation-paused', 'false');
		await expect(
			timeControls(page).getByRole('button', { name: '5×', exact: true })
		).toHaveAttribute('aria-pressed', 'true');
		const dayWhileResultsOpen = await readDay(page);
		await page.clock.fastForward(1_400);
		expect(await readDay(page), 'challenge results kept time stopped').toBe(dayWhileResultsOpen);
		await results.locator('.game-shell-close').click();
		await expect(results).toHaveCount(0);
		await expect(main).toHaveAttribute('data-simulation-blocked', 'false');
		await page.clock.runFor(0);
		await page.clock.fastForward(1_000);
		await expect.poll(() => readDay(page), { timeout: 60_000 }).toBe(dayWhileResultsOpen + 1);
	} finally {
		await otherModals.context.close();
	}
});

test('one-panel transitions keep destinations, placements, rail and store detail exclusive', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const game = multiStateGame();
	const store = game.stores[0]!;
	const building = game.industrialBuildings.find((candidate) => candidate.typeId === 'grain-farm');
	if (!building) throw new Error('Grain farm fixture missing');
	const { context, page } = await openGame(browser, {
		game,
		query: '?ui-comparison=1',
		viewport: { width: 1024, height: 640 }
	});
	try {
		const retailCanvas = await waitRetailReady(page);
		const detail = storeDrawer(page, 'Store #1');
		await expect(detail).toBeVisible();
		await expect(await visibleDialogs(page)).toHaveCount(1);

		// Store detail closes on a map switch; returning and clicking the store
		// reopens it instead of restoring a stale selection.
		await statusBar(page).getByRole('button', { name: 'Industry City Map', exact: true }).click();
		await waitIndustryReady(page);
		await expect(detail).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await statusBar(page).getByRole('button', { name: 'Retail City Map', exact: true }).click();
		await waitRetailReady(page);
		await clickCanvasTile(page, retailCanvas, store.mapX + 1, store.mapY + 1);
		await expect(detail).toBeVisible();
		await expect(await visibleDialogs(page)).toHaveCount(1);
		await page.keyboard.press('Escape');
		await expect(await visibleDialogs(page)).toHaveCount(0);

		// Destination -> tray -> placement: each open replaces the previous
		// surface, and a destination cancels the armed placement.
		await barButton(page, 'Money').click();
		const money = page.getByRole('dialog', { name: 'Money', exact: true });
		await expect(money).toBeVisible();
		await expect(await visibleDialogs(page)).toHaveCount(1);
		await controlDock(page)
			.getByRole('button', { name: /^build$/i })
			.click();
		const tray = page.getByRole('dialog', { name: /^build menu$/i });
		await expect(tray).toBeVisible();
		await expect(money).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(1);
		await tray
			.getByRole('button', { name: /build convenience store/i })
			.first()
			.click();
		const placement = page.getByRole('status', { name: /placement status/i });
		await expect(placement).toBeVisible();
		await expect(tray).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await barButton(page, 'Stores').click();
		const stores = page.getByRole('dialog', { name: 'Stores', exact: true });
		await expect(stores).toBeVisible();
		await expect(placement).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(1);
		await closeVisibleDialog(page);

		// Rail on the industry map: starting it closes the open destination;
		// a destination cancels a rail route already in progress.
		await statusBar(page).getByRole('button', { name: 'Industry City Map', exact: true }).click();
		const industryCanvas = await waitIndustryReady(page);
		await barButton(page, 'Supply').click();
		const supply = page.getByRole('dialog', { name: 'Supply', exact: true });
		await expect(supply).toBeVisible();
		await controlDock(page).getByRole('button', { name: 'Build rail', exact: true }).click();
		await expect(placement).toBeVisible();
		await expect(supply).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await clickCanvasTile(page, industryCanvas, building.mapX + 1, building.mapY + 1);
		await expect(placement).toContainText(/select waypoints, then the destination building/i);
		await barButton(page, 'Money').click();
		await expect(money).toBeVisible();
		await expect(placement).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(1);
	} finally {
		await context.close();
	}
});

test('Escape closes surfaces in the spec order (modal, placement/rail, drawer/tray, selection, menu)', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const game = multiStateGame();
	const store = game.stores[0]!;
	const { context, page } = await openGame(browser, {
		game,
		viewport: { width: 1024, height: 640 }
	});
	try {
		const canvas = await waitRetailReady(page);
		const main = page.locator('main.app');
		await expect(await visibleDialogs(page)).toHaveCount(0);

		// Selection: Escape clears the store drawer and does not open the menu.
		await clickCanvasTile(page, canvas, store.mapX + 1, store.mapY + 1);
		const storeDetail = storeDrawer(page, 'Store #1');
		await expect(storeDetail).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(storeDetail).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);

		// Drawer and tray: Escape closes each and does not open the menu.
		await barButton(page, 'Money').click();
		const money = page.getByRole('dialog', { name: 'Money', exact: true });
		await expect(money).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(money).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await controlDock(page)
			.getByRole('button', { name: /^build$/i })
			.click();
		const tray = page.getByRole('dialog', { name: /^build menu$/i });
		await expect(tray).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(tray).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);

		// Placement: the modal over it closes first, then the placement itself,
		// and only then does Escape open the menu.
		await controlDock(page)
			.getByRole('button', { name: /^build$/i })
			.click();
		await tray
			.getByRole('button', { name: /build convenience store/i })
			.first()
			.click();
		const placement = page.getByRole('status', { name: /placement status/i });
		await expect(placement).toBeVisible();
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await menuTrigger(page).click();
		await expect(menuDialog(page)).toBeVisible();
		await expect(placement).toBeVisible();
		await expect(main).toHaveAttribute('data-simulation-blocked', 'true');
		await page.keyboard.press('Escape');
		await expect(menuDialog(page)).toHaveCount(0);
		await expect(placement).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(placement).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(menuDialog(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(menuDialog(page)).toHaveCount(0);

		// Rail: the modal over the rail build closes first, then the rail step,
		// then the menu fallback still applies.
		await statusBar(page).getByRole('button', { name: 'Industry City Map', exact: true }).click();
		await waitIndustryReady(page);
		await controlDock(page).getByRole('button', { name: 'Build rail', exact: true }).click();
		await expect(placement).toContainText(/select the first building/i);
		await menuTrigger(page).click();
		await expect(menuDialog(page)).toBeVisible();
		await expect(placement).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(menuDialog(page)).toHaveCount(0);
		await expect(placement).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(placement).toHaveCount(0);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(menuDialog(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(menuDialog(page)).toHaveCount(0);
	} finally {
		await context.close();
	}
});

test('desktop map runs edge to edge behind the opening guidance card', async ({ browser }) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42)
	});
	try {
		await waitRetailReady(page);
		const guidance = page.getByTestId('opening-guidance');
		await expect(guidance).toBeVisible();
		await expect(guidance.getByTestId('opening-guidance-action')).toBeVisible();
		for (const viewport of [
			{ width: 1440, height: 900 },
			{ width: 1280, height: 720 }
		]) {
			await page.setViewportSize(viewport);
			await expect
				.poll(async () => {
					const box = await activeMapCanvas(page).boundingBox();
					return box
						? {
								x: Math.round(box.x),
								y: Math.round(box.y),
								width: Math.round(box.width),
								height: Math.round(box.height)
							}
						: null;
				})
				.toEqual({ x: 0, y: 0, width: viewport.width, height: viewport.height });
			await expect
				.poll(() => ownsHitPoint(guidance.getByTestId('opening-guidance-action')))
				.toBe(true);
			await expect
				.poll(() => ownsHitPoint(guidance.getByTestId('opening-guidance-dismiss')))
				.toBe(true);
		}
	} finally {
		await context.close();
	}
});

/** Holds a pan key until the camera stops, then returns the world's top and bottom edges on screen. */
async function panToWorldEdge(
	page: Page,
	key: 'w' | 's'
): Promise<{ top: number; bottom: number }> {
	const canvas = activeMapCanvas(page);
	const viewY = () => canvas.getAttribute('data-map-view-y');
	const start = await viewY();
	await page.keyboard.down(key);
	try {
		let previous = start;
		await expect
			.poll(
				async () => {
					const current = await viewY();
					const stopped = current !== start && current === previous;
					previous = current;
					return stopped;
				},
				{ timeout: 60_000, intervals: [400] }
			)
			.toBe(true);
	} finally {
		await page.keyboard.up(key);
	}
	return canvas.evaluate((node) => {
		const read = (name: string) => Number(node.getAttribute(name));
		const originY =
			node.getBoundingClientRect().y - read('data-map-view-y') * read('data-map-zoom');
		return {
			top: originY,
			bottom: originY + read('data-map-world-height') * read('data-map-zoom')
		};
	});
}

for (const view of ['retail', 'industry'] as const) {
	test(`${view} map edges stop at the visible area with and without the guidance card`, async ({
		browser
	}) => {
		test.slow();
		const { context, page } = await openGame(browser, { game: createNewGame('convenience', 42) });
		try {
			await waitRetailReady(page);
			await pauseActiveSimulation(page);
			const guidance = page.getByTestId('opening-guidance');
			await expect(guidance).toBeVisible();
			if (view === 'industry') {
				await switchMap(page, view);
				await waitIndustryReady(page);
			}

			// Desktop: the last row can always be panned out from under the card.
			for (const viewport of [DEFAULT_VIEWPORT, { width: 683, height: 720 }]) {
				await page.setViewportSize(viewport);
				await waitForCamera(page, activeMapCanvas(page));
				await panToWorldEdge(page, 'w');
				const { bottom } = await panToWorldEdge(page, 's');
				const card = (await guidance.boundingBox())!;
				expect.soft(bottom, `${viewport.width}px`).toBeLessThanOrEqual(card.y + 1);
				expect.soft(bottom, `${viewport.width}px`).toBeGreaterThan(card.y - 32);
			}

			// Phone: the canvas is already inset, so no empty band opens past the edges.
			await page.setViewportSize({ width: 390, height: 844 });
			await dismissGuidance(page);
			await waitForCamera(page, activeMapCanvas(page));
			// Up first: the camera may already rest on the bottom edge, where `s` cannot move it.
			const { top } = await panToWorldEdge(page, 'w');
			const canvas = (await activeMapCanvas(page).boundingBox())!;
			expect.soft(Math.abs(top - canvas.y), 'phone top').toBeLessThanOrEqual(2);
			const { bottom } = await panToWorldEdge(page, 's');
			const time = (await timeControls(page).boundingBox())!;
			expect.soft(bottom, 'phone bottom').toBeLessThanOrEqual(time.y + 1);
			expect.soft(bottom, 'phone bottom').toBeGreaterThan(time.y - 32);
		} finally {
			await context.close();
		}
	});
}

test('challenge objectives stay readable in short windows with guidance showing', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, { viewport: { width: 1280, height: 640 } });
	try {
		await startFirstProfit(page);
		await pauseActiveSimulation(page);
		const guidance = page.getByTestId('opening-guidance');
		await expect(guidance).toBeVisible();
		await page.getByRole('button', { name: 'Show objective details' }).click();
		const strip = page.locator('.scenario-progress');

		// City maps show no world list, so the strip may grow down to the card.
		const stripBox = (await strip.boundingBox())!;
		const cardBox = (await guidance.boundingBox())!;
		const { scrollHeight, clientHeight } = await strip.evaluate((node) => ({
			scrollHeight: node.scrollHeight,
			clientHeight: node.clientHeight
		}));
		expect.soft(stripBox.y + stripBox.height).toBeLessThanOrEqual(cardBox.y);
		if (scrollHeight > clientHeight) {
			expect.soft(cardBox.y - stripBox.y - stripBox.height).toBeLessThanOrEqual(24);
		}

		for (const view of ['retail', 'world'] as const) {
			await switchMap(page, view);
			await page.setViewportSize({ width: 1280, height: 540 });
			const box = (await strip.boundingBox())!;
			expect.soft(box.height, `${view} strip at 540px`).toBeGreaterThanOrEqual(64);
		}

		const worldList = page.locator('.world-node-list');
		const harborCity = page.getByRole('button', { name: 'Harbor City', exact: true });
		for (const viewport of [
			{ width: 1280, height: 540 },
			{ width: 683, height: 568 }
		]) {
			await page.setViewportSize(viewport);
			await expectWorldListBelowStrip(strip, worldList);
			await scrollWorldCardCenterIntoList(harborCity);
			expect(await ownsHitPoint(harborCity), `${viewport.width}x${viewport.height}`).toBe(true);
		}
		await harborCity.click();
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'retail');
	} finally {
		await context.close();
	}
});

test('challenge world list reserves clickable city cards without opening guidance', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, { viewport: { width: 1024, height: 640 } });
	try {
		await startChallenge(page, 'Two-City Supply Run');
		await pauseActiveSimulation(page);
		await expect(page.getByTestId('opening-guidance')).toHaveCount(0);
		await page.getByRole('button', { name: 'Show objective details', exact: true }).click();
		await switchMap(page, 'world');

		const strip = page.locator('.scenario-progress');
		const worldList = page.locator('.world-node-list');
		const harborCity = page.getByRole('button', { name: 'Harbor City', exact: true });
		for (const viewport of [
			{ width: 1024, height: 640 },
			{ width: 390, height: 844 },
			{ width: 320, height: 568 }
		]) {
			await page.setViewportSize(viewport);
			await expectWorldListBelowStrip(strip, worldList, 104);
			await scrollWorldCardCenterIntoList(harborCity);
			expect(await ownsHitPoint(harborCity), `${viewport.width}x${viewport.height}`).toBe(true);
		}

		await harborCity.click();
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'retail');
	} finally {
		await context.close();
	}
});

for (const scenario of [
	{ name: 'Two-City Supply Run', guidance: false },
	{ name: 'First Profit', guidance: true }
] as const) {
	test(`challenge controls and world cities stay tappable after phone rotation: ${scenario.name}`, async ({
		browser
	}) => {
		test.slow();
		test.setTimeout(900_000);
		const { context, page } = await openGame(browser, {
			viewport: { width: 390, height: 844 }
		});
		try {
			await startChallenge(page, scenario.name);
			await pauseActiveSimulation(page);
			await switchMap(page, 'world');

			const strip = page.locator('.scenario-progress');
			const worldList = page.locator('.world-node-list');
			const toggle = strip.locator('button[aria-controls="scenario-objective-panel"]');
			const harborCity = page.getByRole('button', { name: 'Harbor City', exact: true });
			const quarryWorks = page.getByRole('button', { name: 'Quarry Works', exact: true });
			const guidance = page.getByTestId('opening-guidance');
			for (const viewport of [
				{ width: 844, height: 390 },
				{ width: 812, height: 375 }
			]) {
				await page.setViewportSize(viewport);
				const size = `${viewport.width}x${viewport.height}`;
				const stripBox = (await strip.boundingBox())!;
				const worldListBox = (await worldList.boundingBox())!;
				expect(stripBox.height, `${size} challenge strip height`).toBeGreaterThan(0);
				expect(worldListBox.height, `${size} world city list height`).toBeGreaterThan(0);
				expect(boxesOverlap(stripBox, worldListBox), `${size} strip/list overlap`).toBe(false);

				if (scenario.guidance) {
					await expect(guidance).toBeVisible();
					const guidanceBox = (await guidance.boundingBox())!;
					expect(boxesOverlap(stripBox, guidanceBox), `${size} strip/guidance overlap`).toBe(false);
					expect(boxesOverlap(worldListBox, guidanceBox), `${size} list/guidance overlap`).toBe(
						false
					);
				} else {
					await expect(guidance).toHaveCount(0);
				}

				expect(await ownsHitPoint(toggle), `${size} objective toggle hit point`).toBe(true);
				await scrollWorldCardCenterIntoList(harborCity);
				expect(await ownsHitPoint(harborCity), `${size} first city hit point`).toBe(true);
				await scrollWorldCardCenterIntoList(quarryWorks);
				expect(await ownsHitPoint(quarryWorks), `${size} last city hit point`).toBe(true);
			}

			await toggle.click();
			await expect(toggle).toHaveAttribute('aria-expanded', 'true');
			await harborCity.click();
			await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'retail');
		} finally {
			await context.close();
		}
	});
}

test('normal world list keeps the last city tappable after rotating to a landscape phone', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42),
		viewport: { width: 390, height: 844 }
	});
	try {
		await waitRetailReady(page);
		await dismissGuidance(page);
		await switchMap(page, 'world');
		await page.setViewportSize({ width: 812, height: 375 });

		const worldList = page.locator('.world-node-list');
		const quarryWorks = page.getByRole('button', { name: 'Quarry Works', exact: true });
		await expect(worldList).toBeVisible();
		await scrollWorldCardCenterIntoList(quarryWorks);
		expect(await ownsHitPoint(quarryWorks), 'last city hit point').toBe(true);
		await quarryWorks.click();
		await expect(page.locator('#world-city-quarry-works-inspector')).toBeVisible();
	} finally {
		await context.close();
	}
});

test('trays keep the map visible and time controls clickable from phone to desktop', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42)
	});
	try {
		await waitRetailReady(page);
		await dismissGuidance(page);
		for (const viewport of [
			{ width: 1440, height: 900 },
			{ width: 1024, height: 640 },
			{ width: 1024, height: 400 },
			{ width: 844, height: 390 },
			{ width: 740, height: 360 },
			{ width: 740, height: 320 },
			{ width: 390, height: 844 },
			{ width: 320, height: 568 }
		]) {
			await page.setViewportSize(viewport);
			for (const label of ['Build', 'Supply'] as const) {
				await barButton(page, label).click();
				const tray = page.locator('[data-shell="tray"]');
				await expect(tray).toBeVisible();
				await expect
					.poll(
						async () => {
							const trayBox = await tray.boundingBox();
							const timeBox = await timeControls(page).boundingBox();
							const canvasBox = await activeMapCanvas(page).boundingBox();
							if (!trayBox || !timeBox || !canvasBox) return false;
							const mapAboveTray = trayBox.y - canvasBox.y;
							return (
								!boxesOverlap(trayBox, timeBox) &&
								mapAboveTray >= 48 &&
								trayBox.y <= canvasBox.y + canvasBox.height + 1
							);
						},
						{ timeout: 60_000 }
					)
					.toBe(true);

				if (label === 'Supply') {
					const body = tray.locator('.game-tray-body');
					const control = body.getByRole('button', {
						name: 'City inventory flow',
						exact: true
					});
					await control.scrollIntoViewIfNeeded();
					const [bodyBox, controlBox] = await Promise.all([
						body.boundingBox(),
						control.boundingBox()
					]);
					if (!bodyBox || !controlBox) throw new Error('Missing Supply body or control bounds');
					expect(controlBox.y).toBeGreaterThanOrEqual(bodyBox.y - 1);
					expect(controlBox.y + controlBox.height).toBeLessThanOrEqual(
						bodyBox.y + bodyBox.height + 1
					);
					expect(await ownsHitPoint(control)).toBe(true);
					await control.click();
					await expect(control).toHaveAttribute('aria-pressed', 'true');
				}

				const pausedBefore = await page.locator('main.app').getAttribute('data-simulation-paused');
				const toggle = timeControls(page).getByRole('button', {
					name: /^(pause|resume)$/i
				});
				await toggle.click();
				await expect(page.locator('main.app')).toHaveAttribute(
					'data-simulation-paused',
					pausedBefore === 'true' ? 'false' : 'true'
				);
				const speed = timeControls(page).getByRole('button', { name: '2×', exact: true });
				await speed.click();
				await expect(speed).toHaveAttribute('aria-pressed', 'true');
				await toggle.click();

				await tray.locator('.game-shell-close').click();
				await expect(tray).toHaveCount(0);
			}
		}
	} finally {
		await context.close();
	}
});

test('compact map switch stays clickable above an open drawer or tray', async ({ browser }) => {
	test.slow();
	test.setTimeout(900_000);
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42),
		viewport: { width: 390, height: 844 }
	});
	try {
		await waitRetailReady(page);
		await dismissGuidance(page);
		const medallion = statusBar(page).getByRole('button', { name: 'Map view' });
		const option = (label: string) => statusBar(page).getByRole('button', { name: label });

		// From an open Stores drawer.
		await barButton(page, 'Stores').click();
		const drawer = page.getByRole('dialog', { name: 'Stores', exact: true });
		await expect(drawer).toBeVisible();
		await medallion.click();
		await expect(option('Industry City Map')).toBeVisible();
		expect(await ownsHitPoint(option('Industry City Map'))).toBe(true);
		await option('Industry City Map').click();
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'industry');
		await expect(drawer).toBeVisible();
		await drawer.locator('.game-shell-close').click();
		await expect(drawer).toHaveCount(0);

		// From an open Supply tray.
		await barButton(page, 'Supply').click();
		const tray = page.locator('[data-shell="tray"]');
		await expect(tray).toBeVisible();
		await expect(medallion).toHaveAttribute('aria-expanded', 'false');
		await medallion.click();
		for (const label of ['Industry City Map', 'World Map']) {
			await expect(option(label)).toBeVisible();
			expect(await ownsHitPoint(option(label))).toBe(true);
		}
		await option('World Map').click();
		await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'world');
		await expect(tray).toBeVisible();
	} finally {
		await context.close();
	}
});

test('save-read recovery row stays clear of time controls and retry works on narrow phones', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	for (const viewport of [
		{ width: 320, height: 568 },
		{ width: 390, height: 844 }
	]) {
		const context = await browser.newContext({ viewport });
		const page = await context.newPage();
		try {
			await page.addInitScript(
				({ storageKey, scenarioKey }) => {
					window.localStorage.removeItem(scenarioKey);
					const tracked = window as typeof window & { saveReadAttempts?: number };
					tracked.saveReadAttempts = 0;
					const original = Storage.prototype.getItem;
					Storage.prototype.getItem = function (key: string) {
						if (key === storageKey) {
							tracked.saveReadAttempts = (tracked.saveReadAttempts ?? 0) + 1;
							if (tracked.saveReadAttempts === 1) throw new Error('storage read failed');
						}
						return original.call(this, key);
					};
				},
				{ storageKey: BROWSER_SAVE_STORAGE_KEY, scenarioKey: BROWSER_SCENARIO_STORAGE_KEY }
			);
			await page.goto('/');
			const retry = page.getByRole('button', { name: /^retry save read$/i });
			await expect(retry).toBeVisible({ timeout: MAP_BOOT });
			const notice = controlDock(page).locator('.bar-notice');
			await expect(notice).toBeVisible();
			const recoveryLayoutOk = () =>
				page.evaluate(() => {
					const noticeEl = document.querySelector('.bar-notice');
					const timeEl = document.querySelector('[data-frame-part="time-controls"]');
					const retryEl = document.querySelector<HTMLElement>('.save-read-retry');
					if (!noticeEl || !timeEl || !retryEl) return false;
					const noticeBox = noticeEl.getBoundingClientRect();
					const timeBox = timeEl.getBoundingClientRect();
					const retryBox = retryEl.getBoundingClientRect();
					const overlap = !(
						noticeBox.bottom <= timeBox.top ||
						timeBox.bottom <= noticeBox.top ||
						noticeBox.right <= timeBox.left ||
						timeBox.right <= noticeBox.left
					);
					const hit = document.elementFromPoint(
						retryBox.left + retryBox.width / 2,
						retryBox.top + retryBox.height / 2
					);
					const retryOwnsHit = hit === retryEl || (hit !== null && retryEl.contains(hit));
					return !overlap && retryOwnsHit;
				});
			await expect.poll(recoveryLayoutOk).toBe(true);
			const attemptsBefore = await page.evaluate(
				() => (window as typeof window & { saveReadAttempts?: number }).saveReadAttempts ?? 0
			);
			await retry.click();
			await expect
				.poll(() =>
					page.evaluate(
						() => (window as typeof window & { saveReadAttempts?: number }).saveReadAttempts ?? 0
					)
				)
				.toBeGreaterThan(attemptsBefore);
			await expect(retry).toHaveCount(0);
		} finally {
			await context.close();
		}
	}
});

test('grouped stock alert shares one picture, lists both stores, and counts two on Stores', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	const game = groupedStockGame();
	const model = buildAlertReadModel(game, collectGameAlerts(game));
	const { context, page } = await openGame(browser, { game });
	try {
		await waitRetailReady(page);
		const column = await openAlertList(page);
		const stockPicture = column.locator(
			'.alert-picture[data-picture-id="store-stock:product:bottled-water"]'
		);
		await expect(stockPicture).toHaveCount(1);
		await expect(stockPicture).toHaveAttribute('aria-label', /\(2\)$/);
		await expect(column.locator('.alert-picture[data-picture-id^="store-stock:"]')).toHaveCount(1);
		await expect(controlDock(page).locator('.bar-badge[data-badge="stores"]')).toHaveText('2');
		await expect(page.locator('[data-frame-part="bottom-bar"] [data-badge="staff"]')).toHaveText(
			String(model.badges.staff)
		);

		await stockPicture.click();
		const rows = column.locator('.group-list .alert-row');
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0)).toHaveAttribute('aria-label', 'Store #1: Bottled Water');
		await expect(rows.nth(1)).toHaveAttribute('aria-label', 'Store #2: Bottled Water and Snacks');

		await rows.nth(0).click();
		const firstDetail = storeDrawer(page, 'Store #1');
		await expect(firstDetail).toBeVisible();
		await expect(productShelf(page)).toHaveAttribute('data-product-id', 'bottled-water');
		await expect(await visibleDialogs(page)).toHaveCount(1);
		await closeVisibleDialog(page);

		await stockPicture.click();
		await rows.nth(1).click();
		const secondDetail = storeDrawer(page, 'Store #2');
		await expect(secondDetail).toBeVisible();
		await expect(productShelf(page)).toHaveAttribute('data-product-id', 'bottled-water');
		await expect(await visibleDialogs(page)).toHaveCount(1);
	} finally {
		await context.close();
	}
});

test('alerts show urgency order, +N hidden pictures, matching badges, single targets and effects', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(900_000);
	// Several alert kinds with hidden pictures.
	const kindsGame = alertKindsGame();
	const model = buildAlertReadModel(kindsGame, collectGameAlerts(kindsGame));
	const kinds = await openGame(browser, {
		game: kindsGame,
		viewport: { width: 1024, height: 640 }
	});
	try {
		const page = kinds.page;
		await waitRetailReady(page);
		const column = await openAlertList(page);
		const visiblePictures = column.locator(
			'.alert-column-items > .alert-disclosure > .alert-picture'
		);
		await expect(visiblePictures).toHaveCount(model.pictures.length);
		const domIds = await visiblePictures.evaluateAll((nodes) =>
			nodes.map((node) => node.getAttribute('data-picture-id'))
		);
		expect(domIds).toEqual(model.pictures.map((picture) => picture.id));
		await expect(column.locator('.alert-more')).toHaveText(`+${model.hiddenCount}`);
		const badgeTexts = Object.fromEntries(
			await controlDock(page)
				.locator('.bar-badge')
				.evaluateAll((nodes) =>
					nodes.map((node) => [node.getAttribute('data-badge'), node.textContent?.trim()])
				)
		);
		expect(badgeTexts).toEqual({
			stores: String(model.badges.stores),
			staff: String(model.badges.staff),
			supply: String(model.badges.supply),
			money: String(model.badges.money)
		});
		await expect(column.getByRole('status')).toHaveText(`${model.alertCount} alerts`);

		await column.locator('.alert-more').click();
		const hidden = column.locator('.hidden-list .alert-list-picture');
		await expect(hidden).toHaveCount(model.hiddenPictures.length);
		await expect(hidden.nth(0)).toHaveAttribute('aria-label', /payment of .* is due on day 8/);
		await expect(hidden.nth(1)).toHaveAttribute('aria-label', /Debt-service coverage/);
	} finally {
		await kinds.context.close();
	}

	// A single alert opens its place.
	const single = await openGame(browser, {
		game: { ...createNewGame('convenience', 42), decisions: [] },
		viewport: { width: 1024, height: 640 }
	});
	try {
		const page = single.page;
		await waitRetailReady(page);
		const column = await openAlertList(page);
		const picture = column.locator('.alert-picture');
		await expect(picture).toHaveCount(1);
		await expect(picture).toHaveAttribute('aria-label', /Debt-service coverage/);
		await picture.click();
		const finance = page.getByRole('dialog', { name: 'Money', exact: true });
		await expect(finance).toBeVisible();
		await expect(
			finance.locator('.game-shell-tab[data-tab-id="finance"][aria-pressed="true"]')
		).toBeVisible();
		await expect(await visibleDialogs(page)).toHaveCount(1);
	} finally {
		await single.context.close();
	}

	// Minor effect raising no alert still shows the effects picture and opens Events.
	const minor = await openGame(browser, {
		game: minorEffectGame(),
		viewport: { width: 1024, height: 640 }
	});
	try {
		const page = minor.page;
		await waitRetailReady(page);
		const column = await openAlertList(page);
		await expect(column.locator('.alert-picture')).toHaveCount(1);
		const effects = column.locator('.alert-picture[data-picture-id="effects"]');
		await expect(effects).toHaveAttribute('aria-label', 'Active effects: 1 (19 days left)');
		await effects.click();
		const events = page.getByRole('dialog', { name: 'Events', exact: true });
		await expect(events).toBeVisible();
		await expect(events).toContainText('Supplier terms');
		await expect(await visibleDialogs(page)).toHaveCount(1);
	} finally {
		await minor.context.close();
	}
});

test('alert fixes inspect a blocked factory and start warehouse placement', async ({ browser }) => {
	test.slow();
	test.setTimeout(900_000);
	const factory = await openGame(browser, {
		game: blockedFactoryGame(),
		viewport: { width: 1024, height: 640 }
	});
	try {
		const page = factory.page;
		await waitRetailReady(page);
		await followAlert(page, /starved of inputs/i);
		const inspector = page.getByRole('dialog', { name: /industry tile details/i });
		await expect(inspector).toBeVisible();
		await expect(inspector).toContainText('Water Pump');
		await expect(inspector).toContainText(/Blocked/i);
	} finally {
		await factory.context.close();
	}

	const warehouse = await openGame(browser, {
		game: missingWarehouseGame(),
		viewport: { width: 1024, height: 640 }
	});
	try {
		const page = warehouse.page;
		await waitRetailReady(page);
		await followAlert(page, /has no warehouse/i);
		const placement = page.getByRole('status', { name: /placement status/i });
		await expect(placement).toBeVisible();
		await expect(placement).toContainText(/highlighted tile/i);
		await expect(await visibleDialogs(page)).toHaveCount(0);
		const industryCanvas = await waitIndustryReady(page);
		await expect(industryCanvas).toHaveAttribute('data-placement-preview-mode', 'active');
	} finally {
		await warehouse.context.close();
	}
});

// ---- Accessibility audit --------------------------------------------------

interface IconControlAudit {
	total: number;
	iconOnly: string[];
	failures: string[];
}

type AuditCdpSession = Awaited<ReturnType<BrowserContext['newCDPSession']>>;

async function auditIconOnlyControls(
	page: Page,
	state: string,
	cdp: AuditCdpSession
): Promise<IconControlAudit> {
	// Identify controls with no CSS-visible text (including CSS-drawn icons and
	// aria-label-only controls), then read the browser's computed accessible
	// name from the Chromium accessibility tree for each one.
	const marked = await page.evaluate((stateLabel) => {
		function hasZeroAlpha(color: string): boolean {
			if (color === 'transparent') return true;
			const match = color.match(/^rgba?\((.*)\)$/i);
			if (!match) return false;
			const body = match[1]!.trim();
			const slash = body.split('/');
			if (slash.length === 2) return parseFloat(slash[1]!) === 0;
			const comma = body.split(',');
			if (comma.length === 4) return parseFloat(comma[3]!) === 0;
			return false;
		}
		function isScrollableIntoView(node: Element, rect: DOMRect): boolean {
			// A control scrolled out of a visible scroll container is still reachable,
			// so its label counts as visible rather than as an offscreen label.
			for (let current = node.parentElement; current; current = current.parentElement) {
				const style = getComputedStyle(current);
				const scrollsX = style.overflowX === 'auto' || style.overflowX === 'scroll';
				const scrollsY = style.overflowY === 'auto' || style.overflowY === 'scroll';
				if (!scrollsX && !scrollsY) continue;
				const ancestorRect = current.getBoundingClientRect();
				if (
					ancestorRect.width === 0 ||
					ancestorRect.height === 0 ||
					ancestorRect.right <= 0 ||
					ancestorRect.bottom <= 0 ||
					ancestorRect.left >= window.innerWidth ||
					ancestorRect.top >= window.innerHeight
				) {
					continue;
				}
				const contentLeft = rect.left - ancestorRect.left + current.scrollLeft;
				const contentTop = rect.top - ancestorRect.top + current.scrollTop;
				const reachableX = scrollsX
					? contentLeft + rect.width > 0 && contentLeft < current.scrollWidth
					: rect.right > ancestorRect.left && rect.left < ancestorRect.right;
				const reachableY = scrollsY
					? contentTop + rect.height > 0 && contentTop < current.scrollHeight
					: rect.bottom > ancestorRect.top && rect.top < ancestorRect.bottom;
				if (reachableX && reachableY) return true;
			}
			return false;
		}
		type Bounds = { left: number; top: number; right: number; bottom: number };
		function toBounds(rect: DOMRect): Bounds {
			return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
		}
		function intersects(a: Bounds, b: Bounds): boolean {
			return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
		}
		function intersect(a: Bounds, b: Bounds): Bounds {
			return {
				left: Math.max(a.left, b.left),
				top: Math.max(a.top, b.top),
				right: Math.min(a.right, b.right),
				bottom: Math.min(a.bottom, b.bottom)
			};
		}
		function isEmpty(bounds: Bounds): boolean {
			return bounds.right <= bounds.left || bounds.bottom <= bounds.top;
		}
		function clipBounds(clipper: Element): Bounds | null {
			const style = getComputedStyle(clipper);
			const clipsX = style.overflowX !== 'visible';
			const clipsY = style.overflowY !== 'visible';
			if (!clipsX && !clipsY) return null;
			const box = clipper.getBoundingClientRect();
			return {
				left: clipsX ? box.left + (parseFloat(style.borderLeftWidth) || 0) : -Infinity,
				top: clipsY ? box.top + (parseFloat(style.borderTopWidth) || 0) : -Infinity,
				right: clipsX ? box.right - (parseFloat(style.borderRightWidth) || 0) : Infinity,
				bottom: clipsY ? box.bottom - (parseFloat(style.borderBottomWidth) || 0) : Infinity
			};
		}
		function visibleBounds(
			node: Element,
			control: Element,
			controlRect: DOMRect,
			scrollableIntoView: boolean
		): Bounds | null {
			let bounds = toBounds(node.getBoundingClientRect());
			if (!scrollableIntoView) {
				bounds = intersect(bounds, {
					left: 0,
					top: 0,
					right: window.innerWidth,
					bottom: window.innerHeight
				});
			}
			// Clip against every ancestor that hides overflow. When a control is
			// scrolled out of a scroll container but can be scrolled into view, that
			// container's clip does not apply while the control itself is outside it.
			for (
				let current: Element | null = node === control ? control : node.parentElement;
				current;
				current = current.parentElement
			) {
				const clipping = clipBounds(current);
				if (!clipping) continue;
				if (
					!control.contains(current) &&
					scrollableIntoView &&
					!intersects(toBounds(controlRect), clipping)
				) {
					continue;
				}
				bounds = intersect(bounds, clipping);
				if (isEmpty(bounds)) return null;
			}
			return isEmpty(bounds) ? null : bounds;
		}
		function isVisuallyHidden(node: Element, control: Element, controlRect: DOMRect): boolean {
			if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return true;
			const style = getComputedStyle(node);
			if (style.display === 'none' || style.visibility === 'hidden') return true;
			if (node.classList.contains('sr-only')) return true;
			if (style.clipPath === 'inset(50%)') return true;
			// Chromium's accessible name still includes these, so they must not
			// count as visible labels when deciding whether a control is icon-only.
			// A zero opacity on any ancestor also makes the cumulative opacity zero.
			if (Number(style.opacity) === 0) return true;
			if (parseFloat(style.fontSize) === 0) return true;
			if (hasZeroAlpha(style.color)) return true;
			if (parseFloat(style.textIndent) <= -999) return true;
			// Offscreen or clipped text is visually hidden regardless of CSS
			// positioning; getBoundingClientRect already accounts for transforms.
			// A label only counts when its visible area (clipped by viewport and
			// clipping ancestors) overlaps the control's visible area, so text
			// translated away or hidden behind overflow:hidden cannot be a label.
			const rect = node.getBoundingClientRect();
			const hasSize = rect.width > 0 && rect.height > 0;
			if (hasSize) {
				const scrollableIntoView = isScrollableIntoView(control, controlRect);
				const labelVisible = visibleBounds(node, control, controlRect, scrollableIntoView);
				const controlVisible = visibleBounds(control, control, controlRect, scrollableIntoView);
				if (!labelVisible || !controlVisible || !intersects(labelVisible, controlVisible)) {
					return true;
				}
			}
			return (
				style.position === 'absolute' &&
				style.width === '1px' &&
				style.height === '1px' &&
				style.overflow === 'hidden'
			);
		}
		function isHiddenWithin(node: Element, stop: Element, controlRect: DOMRect): boolean {
			for (let current: Element | null = node; current; current = current.parentElement) {
				if (isVisuallyHidden(current, stop, controlRect)) return true;
				if (current === stop) break;
			}
			return false;
		}
		function visibleText(el: Element): string {
			const parts: string[] = [];
			const controlRect = el.getBoundingClientRect();
			const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
			for (let node = walker.nextNode(); node; node = walker.nextNode()) {
				const text = node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
				const parent = node.parentElement;
				if (text && parent && !isHiddenWithin(parent, el, controlRect)) parts.push(text);
			}
			return parts.join(' ').trim();
		}

		const selector =
			'button, a[href], summary, [role="button"], [role="tab"], [role="checkbox"], [role="switch"], input[type="submit"], input[type="button"], input[type="reset"]';
		const candidates: Array<{ id: number; descriptor: string }> = [];
		let total = 0;
		for (const el of document.querySelectorAll(selector)) {
			const style = getComputedStyle(el);
			const rect = el.getBoundingClientRect();
			if (style.visibility === 'hidden' || style.display === 'none') continue;
			if (rect.width === 0 || rect.height === 0) continue;
			if (el.closest('[aria-hidden="true"], [inert]')) continue;
			let inClosedDetails = false;
			for (let current = el.parentElement; current; current = current.parentElement) {
				if (current.tagName === 'SUMMARY') break;
				if (current.tagName === 'DETAILS' && !current.hasAttribute('open')) {
					inClosedDetails = true;
					break;
				}
			}
			if (inClosedDetails) continue;
			total += 1;
			if (visibleText(el).length !== 0) continue;
			const id = candidates.length;
			el.setAttribute('data-a11y-audit-id', String(id));
			const tag = el.tagName.toLowerCase();
			const className =
				typeof el.className === 'string' && el.className.trim()
					? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}`
					: '';
			const hasArt = el.querySelector('img, svg') !== null;
			const hasCssIcon = [el, ...el.querySelectorAll('*')].some(
				(node) => getComputedStyle(node).backgroundImage !== 'none'
			);
			const kind = hasArt ? 'art' : hasCssIcon ? 'css-icon' : 'no-art';
			candidates.push({ id, descriptor: `${stateLabel}: <${tag}${className}> (${kind}):` });
		}
		return { total, candidates };
	}, state);

	const iconOnlyNames: string[] = [];
	const failures: string[] = [];
	if (marked.candidates.length > 0) {
		const arrayResult = await cdp.send('Runtime.evaluate', {
			expression:
				"Array.from(document.querySelectorAll('[data-a11y-audit-id]')).sort((a, b) => Number(a.getAttribute('data-a11y-audit-id')) - Number(b.getAttribute('data-a11y-audit-id')))",
			returnByValue: false
		});
		const arrayObjectId = arrayResult.result.objectId;
		let elementObjectIds: string[] = [];
		if (arrayObjectId) {
			const properties = await cdp.send('Runtime.getProperties', {
				objectId: arrayObjectId,
				ownProperties: true
			});
			elementObjectIds = properties.result
				.filter((property) => /^\d+$/.test(property.name) && property.value?.objectId)
				.sort((left, right) => Number(left.name) - Number(right.name))
				.map((property) => property.value!.objectId!);
		}
		const axTree = await cdp.send('Accessibility.getFullAXTree');
		const namesByBackend = new Map<number, string>();
		for (const allowIgnored of [false, true]) {
			for (const node of axTree.nodes) {
				const backendId = node.backendDOMNodeId;
				if (backendId === undefined || Boolean(node.ignored) !== allowIgnored) continue;
				if (namesByBackend.has(backendId)) continue;
				namesByBackend.set(backendId, node.name?.value?.trim() ?? '');
			}
		}
		for (let index = 0; index < marked.candidates.length; index += 1) {
			const candidate = marked.candidates[index]!;
			let name = '';
			const objectId = elementObjectIds[index];
			if (objectId) {
				const described = await cdp.send('DOM.describeNode', { objectId });
				name = namesByBackend.get(described.node.backendNodeId) ?? '';
			}
			iconOnlyNames.push(name);
			const keyLike = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9_-]+)+$/.test(name);
			if (!name) failures.push(`${candidate.descriptor} icon-only control without accessible name`);
			else if (keyLike)
				failures.push(`${candidate.descriptor} accessible name fell back to key ${name}`);
		}
		await page.evaluate(() => {
			document
				.querySelectorAll('[data-a11y-audit-id]')
				.forEach((node) => node.removeAttribute('data-a11y-audit-id'));
		});
	}
	return { total: marked.total, iconOnly: iconOnlyNames, failures };
}

for (const locale of ['en', 'ja', 'zh-Hant'] as const) {
	test(`icon-only controls have translated accessible names without key fallbacks (${locale})`, async ({
		browser
	}) => {
		test.slow();
		test.setTimeout(900_000);
		const { context, page } = await openGame(browser, {
			game: multiStateGame(),
			locale,
			query: '?ui-comparison=1',
			viewport: { width: 1024, height: 640 }
		});
		const cdp = await context.newCDPSession(page);
		const i18n = createI18n(locale);
		const failures: string[] = [];
		const auditedNames = new Set<string>();
		const audit = async (state: string) => {
			const result = await auditIconOnlyControls(page, `${locale} ${state}`, cdp);
			failures.push(...result.failures);
			for (const name of result.iconOnly) auditedNames.add(name);
		};
		try {
			const canvas = await waitRetailReady(page);
			// Selection cards: bootstrap store drawer and product shelf.
			const dialog = storeDrawer(page);
			await expect(dialog).toBeVisible();
			await audit('store drawer');
			await openShelf(page, 'bottled-water');
			await expect(productShelf(page)).toBeVisible();
			await audit('product shelf');
			await closeVisibleDialog(page);

			// Frame controls.
			await audit('base frame');
			const gear = statusBar(page).locator('.gear-button');
			await expect(gear).toHaveAttribute('aria-label', i18n.t('gameMenu.menu'));
			await expect(gear).toHaveAttribute('title', i18n.t('gameMenu.menu'));
			for (const key of [
				'route.mapEyebrow.retail',
				'route.mapEyebrow.industry',
				'route.mapEyebrow.world'
			] as const) {
				const button = statusBar(page).getByRole('button', { name: i18n.t(key), exact: true });
				await expect(button).toHaveAttribute('aria-label', i18n.t(key));
			}
			await expect(page.locator('[data-frame-part="alert-column"]')).toHaveAttribute(
				'aria-label',
				i18n.t('topBar.alerts')
			);
			const timeButtons = timeControls(page).locator('button');
			const timeLabels = await timeButtons.evaluateAll((nodes) =>
				nodes.map((node) => node.getAttribute('aria-label') ?? '')
			);
			expect(
				timeLabels.includes(i18n.t('controlDesk.resume')) ||
					timeLabels.includes(i18n.t('controlDesk.pause'))
			).toBe(true);

			// Destinations and tabs opened structurally (locale-independent).
			const barButtons = controlDock(page).locator('.bar-button');
			const expectedStoresClose = i18n.t('route.controlTower.closePanel', {
				panel: i18n.t('game.destinations.stores')
			});
			await barButtons.nth(1).click();
			const stores = page.getByRole('dialog', { name: i18n.labels.destination('stores') });
			await expect(stores).toBeVisible();
			await expect(stores.locator('.game-shell-close')).toHaveAttribute(
				'aria-label',
				expectedStoresClose
			);
			await audit('stores');
			await closeVisibleDialog(page);

			await barButtons.nth(2).click();
			await audit('staff');
			await closeVisibleDialog(page);

			await barButtons.nth(3).click();
			const supply = page.getByRole('dialog', { name: i18n.labels.destination('supply') });
			await expect(supply).toBeVisible();
			await audit('supply chains');
			await supply.locator('.game-shell-tab').nth(1).click();
			await audit('supply routes');
			await supply.locator('.game-shell-tab').nth(2).click();
			await audit('supply advisor');
			await closeVisibleDialog(page);

			await barButtons.nth(4).click();
			const money = page.getByRole('dialog', { name: i18n.labels.destination('money') });
			await expect(money).toBeVisible();
			await audit('money daily');
			await money.locator('.game-shell-tab').nth(1).click();
			await audit('money reports');
			await money.locator('.game-shell-tab').nth(2).click();
			await audit('money finance');
			await closeVisibleDialog(page);

			await barButtons.nth(0).click();
			await audit('build tray');
			await closeVisibleDialog(page);

			await page.keyboard.press('o');
			await audit('goals');
			await closeVisibleDialog(page);

			await menuTrigger(page).click();
			await expect(menuDialog(page)).toBeVisible();
			await audit('menu');
			await menuDialog(page)
				.locator('.game-menu .menu-entry')
				.filter({ hasText: i18n.t('shortcutCheatSheet.dialog') })
				.click();
			await audit('shortcut help');
			await closeVisibleDialog(page);

			await menuTrigger(page).click();
			await menuDialog(page)
				.getByRole('button', { name: i18n.t('gameMenu.saves'), exact: true })
				.click();
			await audit('saves');
			await closeVisibleDialog(page);

			await menuTrigger(page).click();
			await menuDialog(page).locator('.game-menu .menu-entry').first().click();
			await audit('events');
			await closeVisibleDialog(page);

			// Industry selection card with building action icons.
			await statusBar(page)
				.getByRole('button', { name: i18n.t('route.mapEyebrow.industry'), exact: true })
				.click();
			await waitIndustryReady(page);
			await clickCanvasTile(page, canvas, 3, 3);
			await audit('industry tile inspector');
			await closeVisibleDialog(page);

			// World city selection card.
			await statusBar(page)
				.getByRole('button', { name: i18n.t('route.mapEyebrow.world'), exact: true })
				.click();
			await expect(page.locator('.world-map')).toBeVisible();
			const cityNode = page.locator('.world-node-card.locked').first();
			await cityNode.click();
			const cityDialog = page.getByRole('dialog', { name: i18n.t('worldMap.cityDetails') });
			await expect(cityDialog).toBeVisible();
			await audit('world city details');
			await closeVisibleDialog(page);

			// Phone frame: medallion map switch stays labelled, and popover buttons are named.
			await page.setViewportSize({ width: 390, height: 844 });
			await statusBar(page)
				.getByRole('button', { name: i18n.t('gameMenu.mapView') })
				.click();
			await audit('phone map switch');
			for (const key of [
				'route.mapEyebrow.retail',
				'route.mapEyebrow.industry',
				'route.mapEyebrow.world'
			] as const) {
				await expect(
					statusBar(page).getByRole('button', { name: i18n.t(key), exact: true })
				).toBeVisible();
			}

			expect(failures, failures.join('\n')).toEqual([]);
			expect(auditedNames.size).toBeGreaterThan(0);

			if (locale === 'en') {
				// Negative fixture: an unnamed CSS-drawn icon control is reported
				// even with no img/svg, and CSS-hidden text does not count as its
				// label.
				await page.evaluate(() => {
					const button = document.createElement('button');
					button.type = 'button';
					button.id = 'a11y-negative-fixture';
					button.style.cssText =
						'position:fixed;left:12px;top:12px;width:28px;height:28px;z-index:9999;border:0;background-image:linear-gradient(45deg,#000,#fff);background-size:16px 16px;background-repeat:no-repeat;';
					document.body.appendChild(button);
				});
				const unnamed = await auditIconOnlyControls(page, 'en negative fixture', cdp);
				expect(
					unnamed.failures.some((failure) =>
						failure.includes('icon-only control without accessible name')
					),
					unnamed.failures.join('\n')
				).toBe(true);
				await page.evaluate(() => {
					const hidden = document.createElement('span');
					hidden.style.display = 'none';
					hidden.textContent = 'Hidden label';
					document.querySelector('#a11y-negative-fixture')?.appendChild(hidden);
				});
				const hiddenLabel = await auditIconOnlyControls(
					page,
					'en negative fixture hidden text',
					cdp
				);
				expect(
					hiddenLabel.failures.some((failure) =>
						failure.includes('icon-only control without accessible name')
					),
					hiddenLabel.failures.join('\n')
				).toBe(true);
				// Negative fixture: opacity:0 dotted-key text is not a visible label,
				// so the control is icon-only and Chromium's computed name falls back
				// to the message key.
				await page.evaluate(() => {
					const button = document.createElement('button');
					button.type = 'button';
					button.id = 'a11y-opacity-fixture';
					button.style.cssText =
						'position:fixed;left:52px;top:12px;width:28px;height:28px;z-index:9999;border:0;background-image:linear-gradient(45deg,#000,#fff);background-size:16px 16px;background-repeat:no-repeat;';
					const hidden = document.createElement('span');
					hidden.style.opacity = '0';
					hidden.textContent = 'route.menu';
					button.appendChild(hidden);
					document.body.appendChild(button);
				});
				const opacityKey = await auditIconOnlyControls(
					page,
					'en negative fixture opacity text',
					cdp
				);
				expect(
					opacityKey.failures.some((failure) =>
						failure.includes('accessible name fell back to key route.menu')
					),
					opacityKey.failures.join('\n')
				).toBe(true);
				// Negative fixture: static inline-block text translated offscreen is
				// not a visible label either.
				await page.evaluate(() => document.querySelector('#a11y-opacity-fixture')?.remove());
				await page.evaluate(() => {
					const button = document.createElement('button');
					button.type = 'button';
					button.id = 'a11y-offscreen-fixture';
					button.style.cssText =
						'position:fixed;left:92px;top:12px;width:28px;height:28px;z-index:9999;border:0;background-image:linear-gradient(45deg,#000,#fff);background-size:16px 16px;background-repeat:no-repeat;';
					const hidden = document.createElement('span');
					hidden.style.cssText = 'display:inline-block;transform:translateX(-10000px);';
					hidden.textContent = 'route.menu';
					button.appendChild(hidden);
					document.body.appendChild(button);
				});
				const offscreenKey = await auditIconOnlyControls(
					page,
					'en negative fixture offscreen text',
					cdp
				);
				expect(
					offscreenKey.failures.some((failure) =>
						failure.includes('accessible name fell back to key route.menu')
					),
					offscreenKey.failures.join('\n')
				).toBe(true);
				// Negative fixture: a label translated right inside an overflow:auto
				// container grows the container's scrollWidth, but it cannot be seen
				// together with its control, so it is not a visible label either.
				await page.evaluate(() => document.querySelector('#a11y-offscreen-fixture')?.remove());
				await page.evaluate(() => {
					const container = document.createElement('div');
					container.id = 'a11y-scroll-fixture';
					container.style.cssText =
						'position:fixed;left:130px;top:12px;width:40px;height:40px;z-index:9999;overflow:auto;';
					const button = document.createElement('button');
					button.type = 'button';
					button.style.cssText =
						'width:28px;height:28px;border:0;background-image:linear-gradient(45deg,#000,#fff);background-size:16px 16px;background-repeat:no-repeat;';
					const hidden = document.createElement('span');
					hidden.style.cssText = 'display:inline-block;transform:translateX(10000px);';
					hidden.textContent = 'route.menu';
					button.appendChild(hidden);
					container.appendChild(button);
					document.body.appendChild(container);
				});
				const scrollKey = await auditIconOnlyControls(
					page,
					'en negative fixture scrollable offscreen text',
					cdp
				);
				expect(
					scrollKey.failures.some((failure) =>
						failure.includes('accessible name fell back to key route.menu')
					),
					scrollKey.failures.join('\n')
				).toBe(true);
				// Negative fixture: a label overlapping the control's border box but
				// fully outside its overflow:hidden padding box is clipped away.
				await page.evaluate(() => document.querySelector('#a11y-scroll-fixture')?.remove());
				await page.evaluate(() => {
					const button = document.createElement('button');
					button.type = 'button';
					button.id = 'a11y-clip-fixture';
					button.style.cssText =
						'position:fixed;left:176px;top:12px;width:28px;height:28px;z-index:9999;box-sizing:border-box;border:8px solid #123;padding:0;overflow:hidden;background-image:linear-gradient(45deg,#000,#fff);background-size:16px 16px;background-repeat:no-repeat;';
					const hidden = document.createElement('span');
					hidden.style.cssText =
						'position:absolute;left:-16px;top:0;width:12px;height:12px;overflow:hidden;';
					hidden.textContent = 'route.menu';
					button.appendChild(hidden);
					document.body.appendChild(button);
				});
				const clipKey = await auditIconOnlyControls(page, 'en negative fixture clipped text', cdp);
				expect(
					clipKey.failures.some((failure) =>
						failure.includes('accessible name fell back to key route.menu')
					),
					clipKey.failures.join('\n')
				).toBe(true);
				await page.evaluate(() =>
					document
						.querySelectorAll(
							'#a11y-negative-fixture, #a11y-opacity-fixture, #a11y-offscreen-fixture, #a11y-scroll-fixture, #a11y-clip-fixture'
						)
						.forEach((node) => node.remove())
				);
			}
		} finally {
			await context.close();
		}
	});
}
