import { expect, test, type Locator, type Page } from '@playwright/test';
import { createI18n } from '../lib/i18n';
import { tileCenter } from '../lib/phaser/mapProjection';
import { createNewGame, upgradeStore } from '../lib/game/state';
import { simulateDay } from '../lib/game/simulateDay';
import { openStoreAtTile } from '../lib/game/placement';
import { openWorldCity, refreshWorldProgress } from '../lib/game/world';
import { createEmptyFinanceState } from '../lib/game/finance';
import { createInitialEventRuntime } from '../lib/game/eventSelection';
import { calculateStockHealth } from '../lib/game/stock';
import type { GameState } from '../lib/game/types';
import { BROWSER_SAVE_STORAGE_KEY } from '../lib/persistence/browserSaveRepository';
import { BROWSER_SCENARIO_STORAGE_KEY } from '../lib/persistence/browserScenarioRepository';
import {
	activeMapCanvas,
	buildOnFirstValidTile,
	controlDock,
	escapeRegExp,
	followAlert,
	menuDialog,
	menuTrigger,
	openAlertList,
	openChallengeCatalog,
	openMenu,
	openSaves,
	openShelf,
	pauseActiveSimulation,
	productShelf,
	readDay,
	resumeButton,
	selectSimulationSpeed,
	statusBar,
	storeDrawer,
	switchMap,
	timeControls,
	clickCanvasTile,
	DEFAULT_VIEWPORT,
	dragMap,
	locateMapPoint,
	MAP_BOOT,
	openGame,
	waitIndustryReady,
	waitForCamera
} from './gameE2eHelpers';

async function waitRetailReady(page: Page): Promise<Locator> {
	const canvas = activeMapCanvas(page);
	await expect(canvas).toBeVisible({ timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-store-sprite-count', /\d+/, { timeout: MAP_BOOT });
	await expect(canvas).toHaveAttribute('data-terrain-asset-mode', 'image');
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
	const resume = resumeButton(page);
	if (await resume.isVisible().catch(() => false)) await resume.click();
	await selectSimulationSpeed(page, 5);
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
	const catalog = await openChallengeCatalog(page);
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
	movedDestinationRow('money.ledger', 'Money', 'ledger', 'f', async (dialog) => {
		await expect(dialog.getByTestId('money-ledger')).toBeVisible();
	}),
	movedDestinationRow('money.details', 'Money', 'details', 'r', async (dialog) => {
		await expect(dialog.getByTestId('daily-result')).toBeVisible();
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

			// Goals has no strip in a challenge or before founding: O opens Money details.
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
				const money = page.getByRole('dialog', { name: 'Money', exact: true });
				await expect(money).toBeVisible();
				await expect(await visibleDialogs(page)).toHaveCount(1);
				await expect(
					money.locator('.game-shell-tab[data-tab-id="details"][aria-pressed="true"]')
				).toBeVisible();
				await expect(money.getByTestId('daily-result')).toBeVisible();
				await closeVisibleDialog(page);
			}

			// Keyboard tab navigation reaches Advisor from Supply and Details from Ledger.
			await barButton(page, 'Supply').click();
			await expect(page.getByRole('dialog', { name: 'Supply', exact: true })).toBeVisible();
			await activateTabByKeyboard(page, 'advisor');
			const supplyDialog = page.getByRole('dialog', { name: 'Supply', exact: true });
			await expect(supplyDialog.locator('.advisor h2')).toHaveText('Supply Advisor');
			await closeVisibleDialog(page);

			await page.keyboard.press('f');
			await expect(page.getByRole('dialog', { name: 'Money', exact: true })).toBeVisible();
			await activateTabByKeyboard(page, 'details');
			const moneyDialog = page.getByRole('dialog', { name: 'Money', exact: true });
			await expect(moneyDialog.getByTestId('daily-result')).toBeVisible();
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
		await dragMap(retail.page, { x: 300, y: 250 }, { x: 200, y: 180 });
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
		await dragMap(page, { x: 300, y: 250 }, { x: 200, y: 180 });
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
		await dragMap(page, { x: dragX, y: dragY }, { x: dragX + 120, y: dragY + 40 });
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
			await openSaves(page);
		}, 'saves modal');
		await expectBlockedModal(async () => {
			await page.keyboard.press('?');
			await expect(page.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeVisible();
		}, 'shortcut help modal');
		await expectBlockedModal(async () => {
			await openChallengeCatalog(page);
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

/** Holds a pan key until the camera stops. */
async function panToWorldEdge(page: Page, key: 'w' | 's' | 'a' | 'd'): Promise<void> {
	const canvas = activeMapCanvas(page);
	const attribute = key === 'w' || key === 's' ? 'data-map-view-y' : 'data-map-view-x';
	const view = () => canvas.getAttribute(attribute);
	const start = await view();
	await page.keyboard.down(key);
	try {
		let previous = start;
		let stableReads = 0;
		await expect
			.poll(
				async () => {
					const current = await view();
					stableReads = current !== start && current === previous ? stableReads + 1 : 0;
					previous = current;
					return stableReads >= 2;
				},
				{ timeout: 60_000, intervals: [250] }
			)
			.toBe(true);
	} finally {
		await page.keyboard.up(key);
	}
}

test('retail map corners come out from under the frame with and without the guidance card', async ({
	browser
}) => {
	test.slow();
	test.setTimeout(300_000);
	const game = createNewGame('convenience', 42);
	const { width, height } = game.cities[0]!;
	const { context, page } = await openGame(browser, { game });
	try {
		await waitRetailReady(page);
		await pauseActiveSimulation(page);
		const guidance = page.getByTestId('opening-guidance');
		await expect(guidance).toBeVisible();
		const canvas = activeMapCanvas(page);
		const isExposed = async (x: number, y: number) =>
			(await locateMapPoint(canvas, tileCenter(x, y))).exposed;

		for (const viewport of [
			DEFAULT_VIEWPORT,
			{ width: 683, height: 720 },
			{ width: 390, height: 844 }
		]) {
			await page.setViewportSize(viewport);
			if (viewport.width === 390) await dismissGuidance(page);
			await waitForCamera(page, canvas);
			await panToWorldEdge(page, 'w');
			expect.soft(await isExposed(0, 0), `back corner, ${viewport.width}px`).toBe(true);
			await panToWorldEdge(page, 'd');
			expect.soft(await isExposed(width - 1, 0), `right corner, ${viewport.width}px`).toBe(true);
			await panToWorldEdge(page, 's');
			expect
				.soft(await isExposed(width - 1, height - 1), `front corner, ${viewport.width}px`)
				.toBe(true);
			await panToWorldEdge(page, 'a');
			expect.soft(await isExposed(0, height - 1), `left corner, ${viewport.width}px`).toBe(true);
		}
	} finally {
		await context.close();
	}
});

test('industry map corners come out from under the frame with and without the guidance card', async ({
	browser
}) => {
	test.slow();
	const game = createNewGame('convenience', 42);
	const { width, height } = game.industryCities[0]!;
	const { context, page } = await openGame(browser, { game });
	try {
		await waitRetailReady(page);
		await pauseActiveSimulation(page);
		const guidance = page.getByTestId('opening-guidance');
		await expect(guidance).toBeVisible();
		await switchMap(page, 'industry');
		const canvas = await waitIndustryReady(page);
		const isExposed = async (x: number, y: number) =>
			(await locateMapPoint(canvas, tileCenter(x, y))).exposed;

		for (const viewport of [
			DEFAULT_VIEWPORT,
			{ width: 683, height: 720 },
			{ width: 390, height: 844 }
		]) {
			await page.setViewportSize(viewport);
			if (viewport.width === 390) await dismissGuidance(page);
			await waitForCamera(page, canvas);
			await panToWorldEdge(page, 'w');
			expect.soft(await isExposed(0, 0), `back corner, ${viewport.width}px`).toBe(true);
			await panToWorldEdge(page, 's');
			expect
				.soft(await isExposed(width - 1, height - 1), `front corner, ${viewport.width}px`)
				.toBe(true);
		}
	} finally {
		await context.close();
	}
});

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

test('Show tracks never covers the challenge objectives', async ({ browser }) => {
	test.slow();
	const { context, page } = await openGame(browser, { viewport: { width: 1440, height: 900 } });
	await startFirstProfit(page);
	await pauseActiveSimulation(page);
	await switchMap(page, 'industry');
	await expect(page.getByTestId('opening-guidance')).toBeVisible();
	const showTracks = page.getByRole('button', { name: 'Show tracks', exact: true });
	const strip = page.locator('.scenario-progress');
	const lastLine = page.locator('#scenario-objective-panel .contributors').last();
	for (const viewport of [
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 }
	]) {
		await page.setViewportSize(viewport);
		await expect(showTracks).toBeVisible();
		await page.getByRole('button', { name: 'Show objective details', exact: true }).click();
		await strip.evaluate((node) => node.scrollTo(0, node.scrollHeight));
		const coveredPoints = await lastLine.evaluate((node) => {
			const { x, y, width, height } = node.getBoundingClientRect();
			return Array.from({ length: 21 }, (_, step) => x + 1 + ((width - 2) * step) / 20).filter(
				(pointX) => !node.contains(document.elementFromPoint(pointX, y + height / 2))
			);
		});
		expect(coveredPoints, `${viewport.width}x${viewport.height}`).toEqual([]);
		await page.getByRole('button', { name: 'Hide objective details', exact: true }).click();
	}
	await context.close();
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

			const strip = page.locator('.scenario-progress');
			const worldList = page.locator('.world-node-list');
			const toggle = strip.locator('button[aria-controls="scenario-objective-panel"]');
			const harborCity = page.getByRole('button', { name: 'Harbor City', exact: true });
			const quarryWorks = page.getByRole('button', { name: 'Quarry Works', exact: true });
			const guidance = page.getByTestId('opening-guidance');
			if (scenario.guidance) {
				await page.setViewportSize({ width: 844, height: 390 });
				const inspectLand = page.getByRole('button', { name: 'Inspect land', exact: true });
				await expect(inspectLand).toHaveAttribute('aria-pressed', 'false');
				expect(await ownsHitPoint(inspectLand), 'retail Inspect land hit point').toBe(true);
				await toggle.click();
				await expect(toggle).toHaveAttribute('aria-expanded', 'true');
				await toggle.click();
				await expect(toggle).toHaveAttribute('aria-expanded', 'false');
				await expect(inspectLand).toHaveAttribute('aria-pressed', 'false');
			}
			await switchMap(page, 'world');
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

test('sandbox Inspect land stays tappable after rotating with opening guidance visible', async ({
	browser
}) => {
	test.slow();
	const { context, page } = await openGame(browser, {
		game: createNewGame('convenience', 42),
		viewport: { width: 390, height: 844 },
		hasTouch: true
	});
	try {
		await waitRetailReady(page);
		await pauseActiveSimulation(page);
		await expect(page.getByTestId('opening-guidance')).toBeVisible();
		const inspectLand = page.getByRole('button', { name: 'Inspect land', exact: true });
		await expect(inspectLand).toHaveAttribute('aria-pressed', 'false');

		await page.setViewportSize({ width: 812, height: 375 });
		await expect.poll(() => ownsHitPoint(inspectLand)).toBe(true);
		const box = (await inspectLand.boundingBox())!;
		await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
		await expect(inspectLand).toHaveAttribute('aria-pressed', 'true');
	} finally {
		await context.close();
	}
});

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

for (const label of ['Build', 'Supply'] as const) {
	test(`${label} tray keeps the map visible and time controls clickable from phone to desktop`, async ({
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
				{ width: 1280, height: 400 },
				{ width: 1024, height: 500 },
				{ width: 1024, height: 481 },
				{ width: 1024, height: 400 },
				{ width: 844, height: 390 },
				{ width: 740, height: 360 },
				{ width: 740, height: 320 },
				{ width: 390, height: 844 },
				{ width: 320, height: 568 }
			]) {
				await page.setViewportSize(viewport);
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
					const body = tray.locator('.game-dock-body');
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
		} finally {
			await context.close();
		}
	});
}

test('compact map switch stays clickable above an open drawer or tray', async ({ browser }) => {
	test.slow();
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

test('save-read recovery row stays clear of time controls and retry works on phones', async ({
	browser
}) => {
	test.slow();
	for (const viewport of [
		{ width: 320, height: 568 },
		{ width: 390, height: 844 },
		{ width: 844, height: 390 }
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
			const checkRecoveryRow = async () => {
				const noticeBox = await notice.boundingBox();
				const timeBox = await timeControls(page).boundingBox();
				expect(noticeBox && timeBox && !boxesOverlap(noticeBox, timeBox)).toBe(true);
				await retry.click({ trial: true, timeout: 5000 });
			};
			await checkRecoveryRow();
			for (const destination of ['Stores', 'Supply']) {
				await barButton(page, destination).click();
				const panel = page.getByRole('dialog', { name: destination, exact: true });
				await expect(panel).toBeFocused();
				await checkRecoveryRow();
			}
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
	const game = groupedStockGame();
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
			'1'
		);

		await stockPicture.click();
		const rows = column.locator('.group-list .alert-row');
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0)).toHaveAttribute('aria-label', 'Store #1: Bottled Water');
		await expect(rows.nth(1)).toHaveAttribute('aria-label', 'Store #2: Bottled Water and Snacks');

		await page.keyboard.press('c');
		const events = page.getByRole('dialog', { name: 'Events', exact: true });
		await expect(events).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(events).toHaveCount(0);

		await expect(rows).toHaveCount(0);
		await stockPicture.click();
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
	// Several alert kinds with hidden pictures.
	const kindsGame = alertKindsGame();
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
		await expect(visiblePictures).toHaveCount(5);
		const domIds = await visiblePictures.evaluateAll((nodes) =>
			nodes.map((node) => node.getAttribute('data-picture-id'))
		);
		expect(domIds).toEqual([
			'lowCashRunway:bank',
			'store-stock:product:bottled-water',
			'factory-blocked:building:water-pump',
			'industry-warehouse-missing:building:water-pump',
			'store-understaffed:store-type:convenience'
		]);
		await expect(column.locator('.alert-more')).toHaveText('+2');
		const badgeTexts = Object.fromEntries(
			await controlDock(page)
				.locator('.bar-badge')
				.evaluateAll((nodes) =>
					nodes.map((node) => [node.getAttribute('data-badge'), node.textContent?.trim()])
				)
		);
		expect(badgeTexts).toEqual({ stores: '2', staff: '1', supply: '2', money: '3' });
		await expect(column.getByRole('status')).toHaveText('8 alerts');

		await column.locator('.alert-more').click();
		const hidden = column.locator('.hidden-list .alert-list-picture');
		await expect(hidden).toHaveCount(2);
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
			finance.locator('.game-shell-tab[data-tab-id="ledger"][aria-pressed="true"]')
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

for (const locale of ['en', 'ja', 'zh-Hant'] as const) {
	test(`icon-only controls have translated accessible names without key fallbacks (${locale})`, async ({
		browser
	}) => {
		test.slow();
		const { context, page } = await openGame(browser, {
			game: multiStateGame(),
			locale,
			query: '?ui-comparison=1',
			viewport: { width: 1024, height: 640 }
		});
		const i18n = createI18n(locale);
		const audit = async (state: string) => {
			// Check the computed name of every exposed control, including icons.
			const invalidName = /^(?:[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_-]+)+)?$/;
			for (const role of ['button', 'link', 'tab', 'checkbox', 'switch'] as const) {
				await expect(
					page.getByRole(role, { name: invalidName }),
					`${state} – unnamed or untranslated ${role}`
				).toHaveCount(0);
			}
			for (const summary of await page.locator('summary:visible').all()) {
				await expect(summary, state).not.toHaveAccessibleName(invalidName);
			}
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
			await expect(gear).toHaveAccessibleName(i18n.t('gameMenu.menu'));
			await expect(gear).toHaveAttribute('title', i18n.t('gameMenu.menu'));
			for (const key of [
				'route.mapEyebrow.retail',
				'route.mapEyebrow.industry',
				'route.mapEyebrow.world'
			] as const) {
				const button = statusBar(page).getByRole('button', { name: i18n.t(key), exact: true });
				await expect(button).toHaveAccessibleName(i18n.t(key));
			}
			await expect(page.locator('[data-frame-part="alert-column"]')).toHaveAttribute(
				'aria-label',
				i18n.t('topBar.alerts')
			);
			await expect(
				timeControls(page)
					.getByRole('button', { name: i18n.t('controlDesk.resume'), exact: true })
					.or(
						timeControls(page).getByRole('button', {
							name: i18n.t('controlDesk.pause'),
							exact: true
						})
					)
			).toBeVisible();

			// Destinations and tabs opened structurally (locale-independent).
			const barButtons = controlDock(page).locator('.bar-button');
			const expectedStoresClose = i18n.t('route.controlTower.closePanel', {
				panel: i18n.t('game.destinations.stores')
			});
			await barButtons.nth(1).click();
			const stores = page.getByRole('dialog', { name: i18n.labels.destination('stores') });
			await expect(stores).toBeVisible();
			await expect(stores.locator('.game-shell-close')).toHaveAccessibleName(expectedStoresClose);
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
			await audit('money ledger');
			await money.locator('.game-shell-tab').nth(1).click();
			await audit('money details');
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
		} finally {
			await context.close();
		}
	});
}
