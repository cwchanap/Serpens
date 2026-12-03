import { expect, test, type Locator, type Page } from '@playwright/test';
import { PRODUCTION_EVENT_CATALOG } from '../lib/game/eventCatalog';
import { createInitialEventRuntime, selectEventForDay } from '../lib/game/eventSelection';
import { LANGUAGE_PREFERENCE_STORAGE_KEY } from '../lib/i18n/locales';
import { createI18n } from '../lib/i18n';
import {
	DEFAULT_INDUSTRY_CITY_HEIGHT,
	DEFAULT_INDUSTRY_CITY_WIDTH,
	generateIndustryCity,
	getIndustryTilesByResource
} from '../lib/game/industry';
import {
	estimateNextLoanPayment,
	getExpansionFinanceOffer,
	getScheduledPrincipalForInstallment
} from '../lib/game/finance';
import { createRetailPlacementPreview } from '../lib/game/placementPreview';
import {
	buildIndustrialBuilding,
	getIndustrialPlacementBlockReason
} from '../lib/game/industryPlacement';
import { createRecurringRoute } from '../lib/game/interCityLogistics';
import { openStoreAtTile } from '../lib/game/placement';
import { buildDailyResultView } from '../lib/game/reports';
import { buildRail, buildRailPreview } from '../lib/game/railPlacement';
import { simulateDay } from '../lib/game/simulateDay';
import { createNewGame, getExpansionSetupCost, upgradeStore } from '../lib/game/state';
import {
	calculateStockHealth,
	getEffectiveStockLevels,
	initializeStoreProducts
} from '../lib/game/stock';
import { resolveStoreInventoryPolicy } from '../lib/game/alerts';
import { getStaffingRequirement } from '../lib/game/staffing';
import { getStoreUpgradeCost } from '../lib/game/leveling';
import { getWorldCityDefinition, openWorldCity } from '../lib/game/world';
import { claimEarnedTiers } from '../lib/game/progression';
import type {
	DailyLogisticsReport,
	DecisionItem,
	EventTimedEffect,
	GameState,
	LoanInstrument,
	TransferOrder
} from '../lib/game/types';
import { createRoutePreviewGame } from './routePreviewGame';
import { BROWSER_SAVE_STORAGE_KEY } from '../lib/persistence/browserSaveRepository';
import { BROWSER_SCENARIO_STORAGE_KEY } from '../lib/persistence/browserScenarioRepository';
import {
	createAutoSaveRecord,
	createEmptySaveStore,
	validateSaveStoreSnapshot
} from '../lib/persistence/saveCodec';
import type { SaveStoreSnapshot } from '../lib/persistence/saveTypes';
import {
	createEmptyScenarioStore,
	encodeScenarioBestResultRecord,
	encodeScenarioRunRecord,
	parseScenarioStoreSnapshot,
	scenarioDefinitionKey
} from '../lib/persistence/scenarioCodec';
import { currentScenarioDefinition, SCENARIO_CATALOG } from '../lib/scenarios/catalog';
import { evaluateScenario, executeScenarioCommand, startScenario } from '../lib/scenarios/runtime';
import { encodeScenarioShareCode } from '../lib/scenarios/shareCode';
import type {
	ScenarioCommand,
	ScenarioDefinition,
	ScenarioId,
	ScenarioResult,
	ScenarioRun,
	ScenarioStoreSnapshot
} from '../lib/scenarios/types';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(
		({ languageKey, scenarioKey }) => {
			window.localStorage.setItem(languageKey, 'en');
			const isolationKey = 'serpens.e2e.challenge-storage-isolated';
			if (window.sessionStorage.getItem(isolationKey) !== 'true') {
				window.localStorage.removeItem(scenarioKey);
				window.sessionStorage.setItem(isolationKey, 'true');
			}
		},
		{
			languageKey: LANGUAGE_PREFERENCE_STORAGE_KEY,
			scenarioKey: BROWSER_SCENARIO_STORAGE_KEY
		}
	);
});

test('staff visual comparison keeps hiring and scoped policies reachable', async ({
	page
}, testInfo) => {
	const game = createNewGame('convenience', 42);
	await page.setViewportSize({ width: 1280, height: 606 });
	await installSandboxAutoSave(page, game);
	await page.goto('/?ui-comparison=1');
	await expectRetailMapReady(page);
	const panel = await openManagementPanel(page, /^staff/i);
	await expect(panel.locator('.candidates .person-card').first()).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	await expect(panel.locator('.policy-grid')).toBeInViewport({ ratio: 1 });
	await page.screenshot({
		path: testInfo.outputPath('staff-gameplay.png'),
		animations: 'disabled'
	});
	await panel.locator('.scope-controls').getByRole('button', { name: 'City', exact: true }).click();
	await expect(panel.locator('.scope-controls select')).toBeVisible();
	await panel
		.locator('.scope-controls')
		.getByRole('button', { name: 'Company', exact: true })
		.click();
	await panel.locator('.candidates .person-card').nth(2).scrollIntoViewIfNeeded();
	await panel.locator('.candidates .person-card').nth(2).getByRole('button').click();
	await expect
		.poll(async () => (await readAutoSaveGame(page)).staff.length)
		.toBe(game.staff.length + 1);
});

test('populated logistics visual comparison keeps route actions reachable', async ({
	page
}, testInfo) => {
	await page.setViewportSize({ width: 1280, height: 606 });
	await installSandboxAutoSave(page, logisticsRouteNavigationGame());
	await page.goto('/?ui-comparison=1');
	await expectRetailMapReady(page);
	const panel = await openManagementPanel(page, /logistics/i);
	if ((await panel.locator('.route-editor').getAttribute('open')) !== null) {
		await panel.locator('.route-editor summary').click();
	}
	await expect(panel.locator('.route-editor')).not.toHaveAttribute('open', '');
	await expect(panel.getByRole('button', { name: 'Pause route', exact: true })).toBeVisible();
	await expect(panel.getByRole('heading', { name: 'In transit', exact: true })).toBeVisible();
	await expect(panel).toHaveCSS('opacity', '1');
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: testInfo.outputPath('logistics-populated.png'),
		animations: 'disabled'
	});
	await page.setViewportSize({ width: 390, height: 844 });
	const routeToggle = panel.getByTestId('route-editor-toggle');
	await expect(routeToggle).toBeVisible();
	await routeToggle.click();
	await expect(panel.locator('#logistics-route-form')).toBeVisible();
	await expect(
		await panel.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)
	).toBe(true);
	await routeToggle.click();
	await expect(panel.getByRole('button', { name: 'Dispatch transfer', exact: true })).toBeVisible();
	const routeHeading = await panel.locator('.route h4').first().boundingBox();
	const routeActions = await panel.locator('.route-actions').first().boundingBox();
	expect(routeHeading).not.toBeNull();
	expect(routeActions).not.toBeNull();
	expect(routeHeading!.y).toBeGreaterThanOrEqual(routeActions!.y + routeActions!.height);
	await page.screenshot({
		path: testInfo.outputPath('logistics-mobile.png'),
		animations: 'disabled'
	});
});

test('snack factory visual comparison opens a prefilled logistics route', async ({
	page
}, testInfo) => {
	test.setTimeout(90_000);
	let game = cityLocalInventoryLifecycleGame();
	const city = game.industryCities.find((city) => city.id === 'industry-city')!;
	const tile = city.tiles.find(
		(tile) => getIndustrialPlacementBlockReason(game, tile.id, 'snack-factory') === null
	)!;
	game = buildIndustrialBuilding(game, { tileId: tile.id, buildingTypeId: 'snack-factory' });
	const factory = game.industrialBuildings.find((building) => building.typeId === 'snack-factory')!;
	if (!factory) throw new Error('Snack factory fixture failed to build');
	game = {
		...game,
		industrialBuildings: game.industrialBuildings.map((building) =>
			building.id === factory.id
				? {
						...building,
						level: 2,
						inventory: { flour: 20, 'cooking-oil': 10, salt: 10, packaging: 10 }
					}
				: building
		)
	};
	game = simulateDay(game);
	// Same save fixed point as `logisticsRouteNavigationGame`: the settled
	// report makes tier 1 earned, so the fixture must carry its receipt.
	game = claimEarnedTiers(game);
	await page.setViewportSize({ width: 1920, height: 1080 });
	await installSandboxAutoSave(page, game);
	await page.goto('/?ui-comparison=1');
	await expectRetailMapReady(page);
	await openMapMenuItem(page, /industry city map/i);
	const canvas = await expectIndustryMapReady(page);
	await clickCanvasTile(page, canvas, tile.x, tile.y);
	const inspector = page.getByRole('dialog', { name: /industry tile details/i });
	await expect(
		inspector.getByRole('heading', { name: 'Snack Factory', exact: true })
	).toBeVisible();
	await expect(
		inspector.getByLabel('Capacity use · last production: 100%', { exact: true })
	).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	const shippingTextFits = await inspector
		.locator('.shipping-summary small')
		.evaluate((element) => {
			const range = document.createRange();
			range.selectNodeContents(element);
			const text = range.getBoundingClientRect();
			const box = element.getBoundingClientRect();
			if (text.left < box.left - 1 || text.right > box.right + 1) return false;
			for (let parent = element.parentElement; parent; parent = parent.parentElement) {
				if (getComputedStyle(parent).overflowX !== 'visible') {
					const clip = parent.getBoundingClientRect();
					if (text.left < clip.left - 1 || text.right > clip.right + 1) return false;
				}
			}
			return true;
		});
	await expect(shippingTextFits).toBe(true);
	await inspector
		.locator('.shipping-summary')
		.screenshot({ path: testInfo.outputPath('shipping-row.png') });
	await expect(page.locator('.top-bar')).toHaveCSS('height', '62px');
	await page.screenshot({ path: testInfo.outputPath('snack-factory.png'), animations: 'disabled' });
	const beforeDemolition = (await readBrowserSaveSnapshot(page)).autoSave!.game;
	page.once('dialog', (dialog) => void dialog.dismiss());
	await inspector.getByRole('button', { name: /demolish/i }).click();
	expect(await readAutoSaveGame(page)).toEqual(beforeDemolition);
	await inspector.getByRole('button', { name: 'Add route', exact: true }).click();
	const editor = page.locator('#logistics-route-form');
	await expect(editor).toBeVisible();
	await expect(editor.locator('select').nth(0)).toHaveValue('industry-city');
	await expect(editor.locator('select').nth(1)).toHaveValue('breadbasket-basin');
	await expect(editor.locator('select').nth(2)).toHaveValue('snacks');
	await page.locator('.control-tower-overlay .close-tower').click();
	page.once('dialog', (dialog) => void dialog.accept());
	await inspector.getByRole('button', { name: /demolish/i }).click();
	await expect
		.poll(async () =>
			(await readBrowserSaveSnapshot(page)).autoSave!.game.industrialBuildings.some(
				(building) => building.id === factory.id
			)
		)
		.toBe(false);
	const afterDemolition = (await readBrowserSaveSnapshot(page)).autoSave!.game;
	expect(afterDemolition.cash).toBe(beforeDemolition.cash);
	expect(afterDemolition.cityInventories).toEqual(beforeDemolition.cityInventories);
	expect(afterDemolition.industryCities).toEqual(beforeDemolition.industryCities);
	expect(
		validateSaveStoreSnapshot(await readBrowserSaveSnapshot(page)).autoSave?.game
			.industrialBuildings
	).toHaveLength(beforeDemolition.industrialBuildings.length - 1);
});

test('UI comparison restores the existing autosave paused', async ({ page }) => {
	await installSandboxAutoSave(page, createNewGame('convenience', 42));
	const saved = await readAutoSaveGame(page);
	await page.goto('/?ui-comparison=1');
	await expectRetailMapReady(page);
	await expect(page.getByRole('button', { name: /^resume$/i })).toBeEnabled();
	await expect(
		page.locator('.top-bar').getByLabel(`Day ${saved.day}`, { exact: true })
	).toBeVisible();
	await expect(page.getByRole('button', { name: /^upgrade —/i })).toBeVisible();
	for (const map of [/retail city map/i, /industry city map/i]) {
		await openMapMenuItem(page, map);
		const canvas = page.locator('.map-canvas canvas:visible');
		// Heights stay above the map components' 520px minimum canvas height:
		// below it the canvas settles nondeterministically between the reserved
		// band height and the clamp.
		for (const size of [
			{ width: 1280, height: 720 },
			{ width: 1920, height: 1080 }
		]) {
			await page.setViewportSize(size);
			// The canvas fills the viewport minus the bottom band reserved for
			// the opening-guidance card: the card's bottom margin + its measured
			// height, capped so the canvas never drops below the renderer's
			// 520px minimum (short windows keep a 520px canvas and stack the
			// card over it instead). The band's top edge is the card's top
			// edge, so the expected height is that edge's y — floor 520. (Read
			// geometry, not computed margins: Chromium reports an auto-margin
			// flex item's margins as 0px.)
			const cardBox = await page.getByTestId('opening-guidance').boundingBox();
			if (!cardBox) throw new Error('Guidance card has no bounding box');
			const expectedHeight = Math.max(520, Math.round(cardBox.y));
			await expect
				.poll(() =>
					canvas.evaluate((element: HTMLCanvasElement) => ({
						width: element.width,
						height: element.height
					}))
				)
				.toEqual({ width: size.width - 96, height: expectedHeight });
		}
	}
	await expect.poll(() => readAutoSaveGame(page)).toEqual(saved);
});

test('startup autosave resumes without ui-comparison and New Game keeps the stored save until founding', async ({
	page
}) => {
	// The installer, startup navigation, and repeated reloads can boot the map
	// five to six times at a measured 13-40s each on this VM; 360s covers
	// those boots plus the panel interactions.
	test.setTimeout(360_000);
	// A progressed save (day 3, distinctive cash) so the reload proves exact
	// snapshot restoration — not a fresh game.
	let game = createNewGame('convenience', 42);
	game = simulateDay(game);
	game = simulateDay(game);
	game = { ...game, cash: 87_654 };
	await installSandboxAutoSave(page, game);
	// An independent scenario best record: sandbox New Game and refounding
	// must never touch the scenario store.
	const rankedBest = terminalFirstProfitReferenceRun().result!;
	await installChallengeSnapshot(page, challengeSnapshot({ bestResult: rankedBest }));

	const fixtureStock = getSavedProductStock(getSavedProduct(game, 'bottled-water'));
	const fixtureTile = { x: game.stores[0]!.location.x, y: game.stores[0]!.location.y };
	const scenarioBefore = await readChallengeSnapshot(page);

	// Ordinary startup (no URL parameter) restores the progressed save, paused:
	// day, cash, stores, and shelf stock are asserted through the running app.
	await page.goto('/');
	await expectRestoredGameUi(page, {
		day: 3,
		cash: 87_654,
		storeCount: 1,
		storeTile: fixtureTile,
		stock: { productId: 'bottled-water', amount: fixtureStock }
	});
	const saved = await readAutoSaveGame(page);
	expect(saved.day).toBe(3);
	expect(saved.cash).toBe(87_654);
	expect(getSavedProductStock(getSavedProduct(saved, 'bottled-water'))).toBe(fixtureStock);

	// New Game cancel leaves everything unchanged, including storage; the
	// reload then proves the app still restores the old save.
	await openSaves(page);
	const panel = page.getByRole('dialog', { name: /saves/i });
	await panel.getByRole('button', { name: /^new game$/i }).click();
	await panel.getByRole('button', { name: /^cancel$/i }).click();
	await panel.getByRole('button', { name: /^close$/i }).click();
	await expect(page.getByRole('button', { name: /^resume$/i })).toBeEnabled();
	expect(await readAutoSaveGame(page)).toEqual(saved);
	await page.reload();
	await expectRestoredGameUi(page, {
		day: 3,
		cash: 87_654,
		storeCount: 1,
		storeTile: fixtureTile,
		stock: { productId: 'bottled-water', amount: fixtureStock }
	});
	expect(await readChallengeSnapshot(page)).toEqual(scenarioBefore);

	// Confirm New Game: memory-only clear back to the founding screen.
	await openSaves(page);
	const confirmingPanel = page.getByRole('dialog', { name: /saves/i });
	await confirmingPanel.getByRole('button', { name: /^new game$/i }).click();
	await confirmingPanel.getByRole('button', { name: /confirm new game/i }).click();
	await expect(page.locator('.control-desk')).toContainText('Found a store to start time.');
	// The stored autosave and the scenario store are untouched until founding.
	expect(await readAutoSaveGame(page)).toEqual(saved);
	// Reloading BEFORE founding still restores the old save through the app.
	await page.reload();
	await expectRestoredGameUi(page, {
		day: 3,
		cash: 87_654,
		storeCount: 1,
		storeTile: fixtureTile,
		stock: { productId: 'bottled-water', amount: fixtureStock }
	});
	expect(await readChallengeSnapshot(page)).toEqual(scenarioBefore);

	// Confirm again and refound a DIFFERENT shop: the first new founding is
	// what replaces the old autosave with a fresh day-1 game. Compute a valid
	// grocery anchor on the same deterministic founding city the route previews.
	await openSaves(page);
	const refoundingPanel = page.getByRole('dialog', { name: /saves/i });
	await refoundingPanel.getByRole('button', { name: /^new game$/i }).click();
	await refoundingPanel.getByRole('button', { name: /confirm new game/i }).click();
	await expect(page.locator('.control-desk')).toContainText('Found a store to start time.');
	const fallback = createRoutePreviewGame();
	const groceryPreview = createRetailPlacementPreview({
		game: null,
		city: fallback.cities.find((city) => city.id === 'harbor-city')!,
		archetypeId: 'grocery',
		cashCommandAvailable: true,
		financeCommandAvailable: true
	});
	const anchorParts = groceryPreview.validTileIds[0]!.split('-');
	await buildRetailStoreAt(page, {
		x: Number(anchorParts[2]),
		y: Number(anchorParts[3]),
		storeTypeName: /build grocery market/i,
		expectedStoreCount: 1
	});
	const refoundedTileId = `harbor-city-${anchorParts[2]}-${anchorParts[3]}`;
	await expect
		.poll(async () => {
			const autoSave = await readAutoSaveGame(page);
			const store = autoSave.stores[0];
			return {
				day: autoSave.day,
				storeCount: autoSave.stores.length,
				archetypeId: store?.archetypeId,
				tileId: store?.tileId
			};
		})
		.toEqual({ day: 1, storeCount: 1, archetypeId: 'grocery', tileId: refoundedTileId });
	const refounded = await readAutoSaveGame(page);
	expect(refounded).not.toEqual(saved);
	expect(await readChallengeSnapshot(page)).toEqual(scenarioBefore);

	// Reload restores the newly founded shop through the app UI — the grocery
	// store, its day, cash, and shelf stock — not merely a record on disk.
	await page.reload();
	const groceryProduct = refounded.stores[0]!.products[0]!;
	await expectRestoredGameUi(page, {
		day: refounded.day,
		cash: refounded.cash,
		storeCount: 1,
		storeTile: { x: Number(anchorParts[2]), y: Number(anchorParts[3]) },
		stock: { productId: groceryProduct.productId, amount: getSavedProductStock(groceryProduct) }
	});
	expect(await readChallengeSnapshot(page)).toEqual(scenarioBefore);
});

/**
 * Asserts the restored app game through the real UI after a reload: the day
 * and cash readouts, the store sprite count on the live map, and — when a
 * tile and product are given — the shelf stock inside the store detail
 * modal. Storage reads are never the assertion target here.
 */
async function expectRestoredGameUi(
	page: Page,
	input: {
		day: number;
		cash: number;
		storeCount: number;
		storeTile?: { x: number; y: number };
		stock?: { productId: string; amount: number };
	}
): Promise<void> {
	const canvas = await expectRetailMapSceneReady(page);
	// The restored startup game must already be paused; checking before any
	// state-changing helper runs keeps a running clock from being hidden.
	await expect(page.getByRole('button', { name: /^resume$/i })).toBeEnabled();
	await expect(
		page.locator('.top-bar').getByLabel(`Day ${input.day}`, { exact: true })
	).toBeVisible();
	await expect(page.locator('[aria-label="Cash"]')).toHaveText(
		`$${input.cash.toLocaleString('en-US')}`
	);
	await expect(canvas).toHaveAttribute('data-store-sprite-count', String(input.storeCount));
	if (input.stock && input.storeTile) {
		await expectStoreShelfStock(page, input.storeTile, input.stock);
	}
}

/** Reads one product's shelf stock through the store detail modal (real UI). */
async function expectStoreShelfStock(
	page: Page,
	tile: { x: number; y: number },
	stock: { productId: string; amount: number }
): Promise<void> {
	await clickMapTile(page, tile.x, tile.y);
	const inspector = page.locator('.map-layout .inspector-overlay');
	await inspector.getByRole('button', { name: /open details/i }).click();
	const modal = page.locator('[role="dialog"][aria-modal="true"]');
	await expect(modal).toBeVisible();
	// The modal opens on the Stock tab by default.
	await expect(modal.getByTestId(`derived-stock-${stock.productId}`)).toHaveText(
		String(stock.amount)
	);
	await modal.getByRole('button', { name: /close store details/i }).click();
	await expect(modal).toHaveCount(0);
}

async function pauseSimulation(page: Page): Promise<void> {
	const pause = page.getByRole('button', { name: /^pause$/i });
	if ((await pause.isVisible().catch(() => false)) && (await pause.isEnabled())) {
		await pause.focus();
		await pause.press('Space');
		const resume = page.getByRole('button', { name: /^resume$/i });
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
}

async function pauseActiveSimulation(page: Page): Promise<void> {
	await expect(page.getByRole('button', { name: /^(pause|resume)$/i })).toBeEnabled({
		timeout: 2_500
	});
	await pauseSimulation(page);
}

// While the fake clock fast-forwards, Playwright fires a faked
// requestAnimationFrame callback every 16 virtual ms (≈62 per
// clock.runFor(1_000)), and every Phaser frame costs ~0.5-1s of real
// software-raster time on this VM (measured in the task-15 artifacts), so
// even a single day advance re-renders the map for ~30-60s and a multi-day
// walk spends its whole budget. advanceSimulationDay therefore holds the
// rAF chain across EVERY fast-forward: the day advance is driven by the
// sim timers alone, and the held callbacks re-arm the render loop on
// release. The shim is installed after the clock arm so it captures the
// clock's fake rAF. It then mediates ids for the rest of the page lifetime:
// cancellation of pre-shim frames forwards to the clock/native cancel, while
// cancellation of a shim id still reaches the real frame rescheduled on
// release.
interface MapFrameHold {
	depth: number;
	nextRequestId: number;
	ownedRequestIds: Set<number>;
	heldRequests: Map<number, FrameRequestCallback>;
	rescheduledRequestIds: Map<number, number>;
	originalRequest: typeof window.requestAnimationFrame;
	originalCancel: typeof window.cancelAnimationFrame;
}

async function holdMapRenderFrames(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as typeof window & { __mapFrameHold?: MapFrameHold };
		if (!w.__mapFrameHold) {
			const originalRequest = w.requestAnimationFrame;
			const originalCancel = w.cancelAnimationFrame;
			const rescheduledRequestIds = new Map<number, number>();
			const scheduleRequest = (id: number, frameCallback: FrameRequestCallback) => {
				const rescheduledId = originalRequest.call(w, (time) => {
					rescheduledRequestIds.delete(id);
					frameCallback(time);
				});
				rescheduledRequestIds.set(id, rescheduledId);
			};
			const hold: MapFrameHold = {
				depth: 0,
				// Opaque shim ids start far above clock/native ids so ownership never collides.
				nextRequestId: Number.MAX_SAFE_INTEGER,
				ownedRequestIds: new Set(),
				heldRequests: new Map(),
				rescheduledRequestIds,
				originalRequest,
				originalCancel
			};
			w.__mapFrameHold = hold;
			w.requestAnimationFrame = (frameCallback) => {
				const id = hold.nextRequestId;
				hold.nextRequestId -= 1;
				hold.ownedRequestIds.add(id);
				if (hold.depth > 0) {
					hold.heldRequests.set(id, frameCallback);
				} else {
					scheduleRequest(id, frameCallback);
				}
				return id;
			};
			w.cancelAnimationFrame = (id) => {
				if (!hold.ownedRequestIds.has(id)) {
					hold.originalCancel.call(w, id);
					return;
				}
				if (hold.heldRequests.delete(id)) return;
				const rescheduledId = hold.rescheduledRequestIds.get(id);
				if (rescheduledId === undefined) return;
				hold.rescheduledRequestIds.delete(id);
				hold.originalCancel.call(w, rescheduledId);
			};
		}
		w.__mapFrameHold.depth += 1;
	});
}

async function releaseMapRenderFrames(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as typeof window & { __mapFrameHold?: MapFrameHold };
		const hold = w.__mapFrameHold;
		if (!hold || hold.depth === 0) return;
		hold.depth -= 1;
		if (hold.depth !== 0) return;
		// Phaser re-reads window.requestAnimationFrame on every frame, so
		// re-requesting the held step callback restores the render loop under
		// the still-installed clock's fake rAF — clock.resume() only restarts
		// the fake timers in real time, it does NOT restore the native APIs.
		for (const [id, frameCallback] of hold.heldRequests) {
			const rescheduledId = hold.originalRequest.call(w, (time) => {
				hold.rescheduledRequestIds.delete(id);
				frameCallback(time);
			});
			hold.rescheduledRequestIds.set(id, rescheduledId);
		}
		hold.heldRequests.clear();
	});
}

const clockInstalledPages = new WeakSet<Page>();
const clockPausedPages = new WeakSet<Page>();

async function pausePageClock(page: Page): Promise<void> {
	if (!clockInstalledPages.has(page)) {
		// First arm: pauseAt installs the clock. Only native time exists here,
		// so the node-side sample cannot race the pause.
		await page.clock.pauseAt(await page.evaluate(() => Date.now()));
		clockInstalledPages.add(page);
	} else {
		// Re-arm after a resume: the fake clock keeps ticking in real time
		// (resume restarts the fake timers, it does not restore the native
		// APIs), so a node-side pauseAt(sampled now) spends a protocol round
		// trip between sample and pause and the target lands in the past
		// ("Cannot fast-forward to the past"). Reading the fake now and
		// pausing in ONE page evaluation is atomic; the +32ms guard is one
		// frame of tick headroom because a larger fast-forward would drain the
		// pending rAF chain — a resumed clock queues a Phaser step per ~16ms of
		// tick, each step costs ~0.5-1s of real software-raster time on this VM
		// (measured in the task-15 artifacts), so a big margin turns one arm
		// into thousands of render frames and wedges the page.
		// shortcut: the atomic read-and-pause only guards this one race and the
		// +32ms margin is one frame of headroom, upgrade when Playwright's clock
		// ships an atomic pause-at-current-time API.
		await page.evaluate(() =>
			(
				globalThis as {
					__pwClock?: {
						controller: { pauseAt: (time: number) => Promise<number> };
					};
				}
			).__pwClock!.controller.pauseAt(Date.now() + 32)
		);
	}
	clockPausedPages.add(page);
}

async function resumePageClock(page: Page): Promise<void> {
	await page.clock.resume();
	clockPausedPages.delete(page);
}

/** Owns the page clock for a whole advance sequence: the clock arms once
 * (never sampling a running fake clock) and always resumes on exit,
 * including failures. Repeated advances go inside ONE withPausedClock series
 * so the clock stays paused across them; a bare advanceSimulationDay is its
 * own one-advance series. Nested calls share the outermost owner. */
async function withPausedClock<T>(page: Page, advance: () => Promise<T>): Promise<T> {
	const ownsClock = !clockPausedPages.has(page);
	try {
		// The arm sits inside the try: a rejecting pauseAt can leave the clock
		// installed-but-running, so the finally below must still attempt the
		// resume instead of skipping it.
		if (ownsClock) await pausePageClock(page);
		return await advance();
	} finally {
		// Cleanup is attempted on every path. When the arm failed before any
		// clock was installed (or the page died), resume itself fails — swallow
		// that so the arm's original error survives the finally.
		if (ownsClock) await resumePageClock(page).catch(() => {});
	}
}

async function advanceSimulationDay(page: Page): Promise<void> {
	await withPausedClock(page, async () => {
		// The clock arms BEFORE the frame hold: pauseAt replaces window rAF,
		// so a hold installed first would be clobbered by the clock install.
		// The hold is unconditional: every runFor fires the rAF chain's queued
		// step callbacks (~62 frames per simulated second, ~0.5-1s of real
		// software-raster time EACH on this VM — measured in the task-15
		// artifacts), which no multi-advance test budget survives; held, the
		// day advance is driven by the sim timers alone and the held step
		// callbacks re-arm the render loop on release. The paused state also
		// keeps the sim's real-time tick timer from re-arming between advances
		// of a series.
		// shortcut: the hold applies to every advance, even single ones that
		// would survive live rendering, upgrade when the scene can advance the
		// sim headlessly without scheduling rAF steps.
		try {
			// The hold acquisition sits inside the try so the release below is
			// attempted on every path — release is a no-op unless a hold is
			// actually installed.
			await holdMapRenderFrames(page);
			await pauseActiveSimulation(page);
			const day = page.locator('.control-desk .day');
			const label = (await day.textContent()) ?? '';
			const currentDay = Number(label.match(/\d+/)?.[0] ?? 0);
			const nextDay = String(currentDay + 1);
			const terminalResults = page.getByRole('dialog', { name: 'Challenge results' });
			await page.getByRole('button', { name: /^5×$/i }).click();
			await page.getByRole('button', { name: /^resume$/i }).click();
			await page.clock.runFor(1_000);
			if (
				!(await terminalResults.isVisible().catch(() => false)) &&
				!(await day.allTextContents()).includes(nextDay)
			) {
				await page.clock.runFor(1_000);
			}
			await expect
				.poll(
					async () =>
						(await terminalResults.isVisible().catch(() => false)) ||
						(await day.allTextContents()).includes(nextDay),
					{ timeout: 2_500 }
				)
				.toBe(true);
			await pauseSimulation(page);
		} finally {
			await releaseMapRenderFrames(page);
		}
	});
}

const FIRST_PROFIT_REFERENCE_OPENING: ScenarioCommand[] = [
	{
		kind: 'updatePolicy',
		patch: {
			pricing: 'competitive',
			inventory: 'lean',
			staffing: 'service',
			marketing: 'none',
			service: 'highTouch'
		}
	},
	{
		kind: 'updateStoreSellingPrice',
		storeId: 'store-1',
		productId: 'bottled-water',
		sellingPrice: 6
	},
	{
		kind: 'updateStoreInventoryTargets',
		storeId: 'store-1',
		productId: 'bottled-water',
		reorderThreshold: 200,
		targetStock: 280
	}
];

function challengeDefinition(scenarioId: ScenarioId): ScenarioDefinition {
	const definition = currentScenarioDefinition(scenarioId);
	if (!definition) throw new Error(`Missing challenge definition ${scenarioId}.`);
	return definition;
}

function startChallengeRun(scenarioId: ScenarioId, seed?: number): ScenarioRun {
	const definition = challengeDefinition(scenarioId);
	const started = startScenario(definition, seed ?? definition.officialSeed);
	if (!started.ok) throw new Error(`Could not start challenge ${scenarioId}.`);
	return started.value;
}

function applyChallengeCommands(
	run: ScenarioRun,
	commands: readonly ScenarioCommand[]
): ScenarioRun {
	const definition = challengeDefinition(run.definition.scenarioId);
	let current = run;

	for (const command of commands) {
		const execution = executeScenarioCommand(current, definition, command);
		if (!execution.ok || !execution.changed) {
			throw new Error(`Challenge command ${command.kind} did not change the run.`);
		}
		current = execution.run;
	}

	return current;
}

function advanceActiveChallengeToDay(run: ScenarioRun, day: number): ScenarioRun {
	let current = run;
	while (current.status === 'active' && current.game.day < day) {
		current = applyChallengeCommands(current, [{ kind: 'advanceDay' }]);
	}
	if (current.status !== 'active' || current.game.day !== day) {
		throw new Error(`Challenge did not remain active through day ${day}.`);
	}
	return current;
}

function firstProfitReferenceRun(
	seed = challengeDefinition('first-profit').officialSeed
): ScenarioRun {
	return applyChallengeCommands(
		startChallengeRun('first-profit', seed),
		FIRST_PROFIT_REFERENCE_OPENING
	);
}

function terminalFirstProfitReferenceRun(): ScenarioRun {
	let run = firstProfitReferenceRun();
	while (run.status === 'active') {
		run = applyChallengeCommands(run, [{ kind: 'advanceDay' }]);
	}
	if (!run.result) throw new Error('First Profit reference run did not produce a result.');
	return run;
}

function challengeSnapshot(input: {
	activeRun?: ScenarioRun;
	bestResult?: ScenarioResult;
}): ScenarioStoreSnapshot {
	const snapshot = createEmptyScenarioStore();
	if (input.activeRun) {
		snapshot.activeRunsByScenarioId[input.activeRun.definition.scenarioId] =
			encodeScenarioRunRecord(input.activeRun);
	}
	if (input.bestResult) {
		snapshot.bestResultsByDefinitionKey[scenarioDefinitionKey(input.bestResult.definition)] =
			encodeScenarioBestResultRecord(input.bestResult);
	}
	return snapshot;
}

function selectProductionSupplierEvent(game: GameState, quietSelectionDays = 0): GameState {
	for (let eventSeed = 1; eventSeed <= 100_000; eventSeed += 1) {
		const selected = selectEventForDay(
			{
				...game,
				events: createInitialEventRuntime(eventSeed),
				decisions: []
			},
			PRODUCTION_EVENT_CATALOG
		);
		const supplier = selected.decisions.find(
			(decision) => decision.kind === 'event' && decision.eventId === 'supplier-terms'
		);
		if (!supplier) continue;

		let probe: GameState = { ...selected, decisions: [] };
		let streamIsQuiet = true;
		for (let offset = 1; offset <= quietSelectionDays; offset += 1) {
			probe = selectEventForDay(
				{ ...probe, day: game.day + offset, decisions: [] },
				PRODUCTION_EVENT_CATALOG
			);
			if (probe.decisions.some((decision) => decision.kind === 'event')) {
				streamIsQuiet = false;
				break;
			}
		}
		if (streamIsQuiet) return selected;
	}

	throw new Error('Could not find a deterministic production supplier event seed.');
}

function selectRivalPromotionEvent(game: GameState, quietSelectionDays = 4): GameState {
	const targetCompetitorId = `competitor-${game.activeCityId}-2`;

	for (let eventSeed = 1; eventSeed <= 100_000; eventSeed += 1) {
		const selected = selectEventForDay(
			{
				...game,
				events: createInitialEventRuntime(eventSeed),
				decisions: []
			},
			PRODUCTION_EVENT_CATALOG
		);
		const promotion = selected.decisions.find(
			(decision): decision is Extract<DecisionItem, { kind: 'event' }> =>
				decision.kind === 'event' &&
				decision.eventId === 'rival-promotion' &&
				decision.target.kind === 'competitor' &&
				decision.target.competitorId === targetCompetitorId
		);
		if (!promotion) continue;

		let probe: GameState = { ...selected, decisions: [] };
		let streamIsQuiet = true;
		for (let offset = 1; offset <= quietSelectionDays; offset += 1) {
			probe = selectEventForDay(
				{ ...probe, day: game.day + offset, decisions: [] },
				PRODUCTION_EVENT_CATALOG
			);
			if (probe.decisions.some((decision) => decision.kind === 'event')) {
				streamIsQuiet = false;
				break;
			}
		}
		if (streamIsQuiet) return selected;
	}

	throw new Error('Could not find a deterministic rival promotion event seed.');
}

function livingMarketSandboxGame(): GameState {
	const base = createNewGame('convenience', 280_278);
	return {
		...base,
		policy: { ...base.policy, marketing: 'none' },
		staff: [],
		hiringCandidates: [],
		stores: base.stores.map((store) => {
			const products = store.products.map((product) => ({
				...product,
				brandId: 'common-ground' as const,
				lots: [],
				reorderThreshold: 0,
				targetStock: 0,
				sellingPrice: product.productId === 'bottled-water' ? 6 : product.sellingPrice
			}));
			return {
				...store,
				reputation: 0,
				staffCapacity: 0,
				products,
				stockHealth: calculateStockHealth(products)
			};
		}),
		decisions: [],
		reports: []
	};
}

function rivalPromotionLifecycleGame(): GameState {
	return selectRivalPromotionEvent(livingMarketSandboxGame());
}

function productionSupplierLifecycleGame(): GameState {
	const closingDay = 5;
	const base = createNewGame('convenience', 280_278);
	const prepared: GameState = {
		...base,
		day: closingDay,
		cash: 20_000,
		finance: {
			...base.finance,
			currentDayActivity: { ...base.finance.currentDayActivity, day: closingDay }
		},
		stores: base.stores.map((store) => {
			const products = store.products.map((product) => ({
				...product,
				lots: [],
				reorderThreshold: 1,
				targetStock: 10
			}));

			return { ...store, products, stockHealth: calculateStockHealth(products) };
		}),
		decisions: []
	};

	return selectProductionSupplierEvent(prepared, 3);
}

function managerLifecycleGame(): GameState {
	const base = createNewGame('convenience', 41);
	const manager = base.staff.find((member) => member.role === 'manager');
	if (!manager) throw new Error('Manager lifecycle fixture requires a manager.');

	return {
		...base,
		stores: base.stores.map((store) => {
			const products = store.products.map((product) => ({
				...product,
				sellingPrice: 2,
				// HPA-502 5a doubled founding sales capacity, so the starter stock
				// sold out on day 1 and starved the day-3 protect-margin evaluation
				// of a proposal. 84 units/product keeps days 1–2 selling with the
				// sub-0.3 margin ratio both manager proposals need.
				lots: [{ receivedDay: 1, quantity: 84 }]
			}));
			return { ...store, products, stockHealth: calculateStockHealth(products) };
		}),
		managerDelegations: [
			{
				managerId: manager.id,
				scope: { kind: 'store', storeId: 'store-1' },
				playbook: 'protect-margin',
				authority: { pricing: true, inventory: true, staffing: true, supply: true },
				enabled: true
			}
		],
		managerActionHistory: [],
		reports: []
	};
}

function managerExceptionGame(): GameState {
	const game = managerLifecycleGame();
	const manager = game.staff.find((member) => member.role === 'manager');
	if (!manager) throw new Error('Manager exception fixture requires a manager.');

	return {
		...game,
		managerActionHistory: [
			{
				id: `manager-action:${game.day}:${manager.id}:pricing:store-1`,
				day: game.day,
				managerId: manager.id,
				scope: { kind: 'store', storeId: 'store-1' },
				playbook: 'protect-margin',
				conflictKey: 'pricing:store-1',
				outcome: 'overridden',
				reason: 'conflict-lost',
				change: {
					kind: 'pricing-policy',
					storeId: 'store-1',
					before: 'standard',
					proposed: 'premium',
					applied: null
				}
			}
		]
	};
}

function groceryProductPressureGame(): GameState {
	const closingDay = 11;
	let base = createNewGame('grocery', 280_381);
	while (base.day < closingDay) {
		base = simulateDay(base);
	}
	const stores = base.stores.map((store) => {
		const products = store.products.map((product) =>
			product.productId === 'produce'
				? {
						...product,
						lots: [
							{ receivedDay: 1, quantity: 4 },
							{ receivedDay: 2, quantity: 1_000 }
						],
						reorderThreshold: 0,
						targetStock: 1_000,
						sellingPrice: 4
					}
				: product
		);

		return { ...store, products, stockHealth: calculateStockHealth(products) };
	});

	return {
		...base,
		decisions: [],
		stores
	};
}

function dailyResultsJourneyGame(): GameState {
	// Two closed days give the dashboard a latest (day 2) + previous (day 1)
	// report from the deterministic convenience seed. The post-close store
	// upgrade is a real spend that separates live cash (23,880) from the last
	// report's cashAfter (31,880) so live-vs-recorded cash is observable
	// (day 2 itself is operating income −171 / net cash change −141, so the
	// "profit up, cash down" sentence does not render on this seed).
	let game = createNewGame('convenience', 42);
	game = simulateDay(game);
	game = simulateDay(game);
	return upgradeStore(game, 'store-1');
}

function buildWarehouseInCity(game: GameState, cityId: string): GameState {
	const city = game.industryCities.find((candidate) => candidate.id === cityId);

	if (!city) {
		throw new Error(`Missing generated industry city ${cityId}.`);
	}

	const activeCityGame = { ...game, activeIndustryCityId: city.id };
	for (const tile of city.tiles) {
		const built = buildIndustrialBuilding(activeCityGame, {
			tileId: tile.id,
			buildingTypeId: 'warehouse'
		});

		if (built.industrialBuildings.length === activeCityGame.industrialBuildings.length + 1) {
			return built;
		}
	}

	throw new Error(`Could not place a warehouse in ${cityId}.`);
}

function warehousePressurePlannerGame(): GameState {
	let game: GameState = {
		...createNewGame('convenience', 20260503),
		cash: 1_000_000,
		decisions: []
	};

	game = buildIndustrialBuilding(game, {
		tileId: `${game.activeIndustryCityId}-${WATER_SOURCE_TILE.x}-${WATER_SOURCE_TILE.y}`,
		buildingTypeId: 'water-pump'
	});
	game = buildIndustrialBuilding(game, {
		tileId: `${game.activeIndustryCityId}-${INDUSTRIAL_BUILD_TILES[1]!.x}-${INDUSTRIAL_BUILD_TILES[1]!.y}`,
		buildingTypeId: 'water-bottler'
	});
	game = buildIndustrialBuilding(game, {
		tileId: `${game.activeIndustryCityId}-${INDUSTRIAL_BUILD_TILES[0]!.x}-${INDUSTRIAL_BUILD_TILES[0]!.y}`,
		buildingTypeId: 'warehouse'
	});

	const pump = game.industrialBuildings.find((building) => building.typeId === 'water-pump');
	const bottler = game.industrialBuildings.find((building) => building.typeId === 'water-bottler');
	const warehouse = game.industrialBuildings.find((building) => building.typeId === 'warehouse');
	if (!pump || !bottler || !warehouse) {
		throw new Error('Could not build the planner warehouse-pressure chain.');
	}

	const pumpLink = {
		originBuildingId: pump.id,
		waypoints: [],
		destinationBuildingId: bottler.id
	};
	const pumpLinkPreview = buildRailPreview(game, pumpLink);
	if (pumpLinkPreview.pathKeys.length === 0 || pumpLinkPreview.blockReason) {
		throw new Error('Could not connect the pump to the bottler for the planner fixture.');
	}
	game = buildRail(game, {
		...pumpLink
	});

	const warehouseLink = {
		originBuildingId: bottler.id,
		waypoints: [],
		destinationBuildingId: warehouse.id
	};
	const warehouseLinkPreview = buildRailPreview(game, warehouseLink);
	if (
		warehouseLinkPreview.pathKeys.length === 0 ||
		(warehouseLinkPreview.blockReason &&
			warehouseLinkPreview.blockReason.code !== 'railAlreadyConnected')
	) {
		throw new Error('Could not connect the bottler to the warehouse for the planner fixture.');
	}
	game = buildRail(game, {
		...warehouseLink
	});

	const stores = game.stores.map((store) => {
		const products = initializeStoreProducts(store.archetypeId, 4)
			.map((product) =>
				product.productId === 'bottled-water'
					? { ...product, lots: [], reorderThreshold: 1, targetStock: 70 }
					: product
			)
			.sort((left, right) =>
				left.productId === 'snacks' ? -1 : right.productId === 'snacks' ? 1 : 0
			);
		return { ...store, level: 4, products, stockHealth: calculateStockHealth(products) };
	});
	const cityInventories = game.cityInventories.map((inventory) =>
		inventory.cityId === 'industry-city'
			? { ...inventory, materials: { 'bottled-water': 201 } }
			: inventory
	);

	return {
		...game,
		cash: 1_000_000,
		stores,
		cityInventories,
		retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' }],
		decisions: []
	};
}

function supplyPlannerLogisticsLifecycleGame(): GameState {
	let game: GameState = {
		...createNewGame('grocery', 20260503),
		cash: 1_000_000,
		decisions: []
	};

	const build = (
		tileId: string,
		buildingTypeId: Parameters<typeof buildIndustrialBuilding>[1]['buildingTypeId']
	) => {
		const before = game.industrialBuildings.length;
		game = buildIndustrialBuilding(game, { tileId, buildingTypeId });
		if (game.industrialBuildings.length !== before + 1) {
			throw new Error(`Could not build ${buildingTypeId} for the planner logistics fixture.`);
		}
	};

	build(`${game.activeIndustryCityId}-${GRAIN_FIELD_TILE.x}-${GRAIN_FIELD_TILE.y}`, 'grain-farm');
	build(
		`${game.activeIndustryCityId}-${INDUSTRIAL_BUILD_TILES[0]!.x}-${INDUSTRIAL_BUILD_TILES[0]!.y}`,
		'flour-mill'
	);
	build(
		`${game.activeIndustryCityId}-${INDUSTRIAL_BUILD_TILES[1]!.x}-${INDUSTRIAL_BUILD_TILES[1]!.y}`,
		'pantry-works'
	);
	build(
		`${game.activeIndustryCityId}-${INDUSTRIAL_BUILD_TILES[2]!.x}-${INDUSTRIAL_BUILD_TILES[2]!.y}`,
		'warehouse'
	);

	const connect = (
		originTypeId: Parameters<typeof buildIndustrialBuilding>[1]['buildingTypeId'],
		destinationTypeId: Parameters<typeof buildIndustrialBuilding>[1]['buildingTypeId']
	) => {
		const origin = game.industrialBuildings.find((building) => building.typeId === originTypeId);
		const destination = game.industrialBuildings.find(
			(building) => building.typeId === destinationTypeId
		);
		if (!origin || !destination) {
			throw new Error(
				`Missing ${originTypeId} or ${destinationTypeId} in planner logistics fixture.`
			);
		}

		const input = {
			originBuildingId: origin.id,
			waypoints: [],
			destinationBuildingId: destination.id
		};
		const preview = buildRailPreview(game, input);
		if (
			preview.pathKeys.length === 0 ||
			(preview.blockReason && preview.blockReason.code !== 'railAlreadyConnected')
		) {
			throw new Error(
				`Could not connect ${originTypeId} to ${destinationTypeId} in planner fixture.`
			);
		}
		if (preview.blockReason?.code !== 'railAlreadyConnected') {
			game = buildRail(game, input);
		}
	};

	// Keep the installed grain farm and flour mill disconnected. The planner
	// then has a real local chain prerequisite without crediting it as usable
	// flour capacity; a remote flour route can feed the warehouse-connected
	// pantry branch and is therefore a positive, bounded recommendation.
	connect('pantry-works', 'warehouse');

	game = {
		...game,
		day: 7,
		finance: {
			...game.finance,
			currentDayActivity: { ...game.finance.currentDayActivity, day: 7 }
		},
		world: {
			...game.world,
			revealedCityIds: [...game.world.revealedCityIds, 'breadbasket-basin']
		},
		decisions: []
	};
	game = openWorldCity(game, 'breadbasket-basin');
	game = buildWarehouseInCity(game, 'breadbasket-basin');

	const stores = game.stores.map((store) => {
		const products = initializeStoreProducts(store.archetypeId, 4).map((product) =>
			product.productId === 'pantry'
				? { ...product, lots: [], reorderThreshold: 1, targetStock: 10_000 }
				: product
		);
		return { ...store, level: 4, products, stockHealth: calculateStockHealth(products) };
	});
	const cityInventories = game.cityInventories.map((inventory) => {
		if (inventory.cityId === 'industry-city') {
			return { ...inventory, materials: {} };
		}
		if (inventory.cityId === 'breadbasket-basin') {
			return { ...inventory, materials: { flour: 200 } };
		}
		return inventory;
	});

	return {
		...game,
		cash: 1_000_000,
		activeCityId: 'harbor-city',
		activeIndustryCityId: 'industry-city',
		stores,
		cityInventories,
		retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' }],
		decisions: []
	};
}

function openConvenienceStoreInCity(game: GameState, cityId: string): GameState {
	const city = game.cities.find((candidate) => candidate.id === cityId);

	if (!city) {
		throw new Error(`Missing generated retail city ${cityId}.`);
	}

	const activeCityGame = { ...game, activeCityId: city.id };
	for (const tile of city.tiles) {
		const opened = openStoreAtTile(activeCityGame, {
			tileId: tile.id,
			archetypeId: 'convenience'
		});

		if (opened.stores.length === activeCityGame.stores.length + 1) {
			return opened;
		}
	}

	throw new Error(`Could not place a convenience store in ${cityId}.`);
}

function cityLocalInventoryLifecycleGame(): GameState {
	const base = createNewGame('convenience', 20260803);
	let game: GameState = {
		...base,
		day: 7,
		cash: 1_000_000,
		finance: {
			...base.finance,
			currentDayActivity: { ...base.finance.currentDayActivity, day: 7 }
		},
		world: {
			...base.world,
			revealedCityIds: [...base.world.revealedCityIds, 'campus-junction', 'breadbasket-basin']
		},
		decisions: []
	};

	game = openWorldCity(game, 'campus-junction');
	game = openWorldCity(game, 'breadbasket-basin');
	game = openConvenienceStoreInCity(game, 'campus-junction');
	game = buildWarehouseInCity(game, 'industry-city');
	game = buildWarehouseInCity(game, 'industry-city');
	game = buildWarehouseInCity(game, 'breadbasket-basin');

	const stores = game.stores.map((store) => {
		const products = store.products.map((product) => {
			if (store.cityId === 'harbor-city') {
				return {
					...product,
					lots: [],
					reorderThreshold: 1,
					targetStock: 10
				};
			}

			return {
				...product,
				lots: [{ receivedDay: 1, quantity: 50 }],
				reorderThreshold: 1,
				targetStock: 50
			};
		});

		return {
			...store,
			// The second city has a visible, materially different stock position but
			// no sales capacity, making its planned no-replenishment outcome exact.
			...(store.cityId === 'campus-junction' ? { staffCapacity: 0 } : {}),
			products,
			stockHealth: calculateStockHealth(products)
		};
	});
	const cityInventories = game.cityInventories.map((inventory) => {
		if (inventory.cityId === 'industry-city') {
			return { cityId: inventory.cityId, materials: { 'bottled-water': 6 } };
		}
		if (inventory.cityId === 'breadbasket-basin') {
			return { cityId: inventory.cityId, materials: { 'bottled-water': 37 } };
		}
		return inventory;
	});

	if (cityInventories.length !== 2) {
		throw new Error('Expected exactly two initialized city inventories.');
	}

	return {
		...game,
		activeCityId: 'harbor-city',
		activeIndustryCityId: 'industry-city',
		stores,
		cityInventories,
		retailSupplyAssignments: [
			{ retailCityId: 'harbor-city', supplyCityId: null },
			{ retailCityId: 'campus-junction', supplyCityId: 'breadbasket-basin' }
		]
	};
}

function logisticsRouteNavigationGame(): GameState {
	const base = cityLocalInventoryLifecycleGame();
	const created = createRecurringRoute(base, {
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'bottled-water',
		capacity: 2,
		frequencyDays: 2,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 0
	});
	if (!created.ok) throw new Error(`Could not create route fixture: ${created.reason}`);
	let game = created.game;
	// The route is due on the fixture's current day. Advance through two due
	// dispatches so the alert is evidence-derived from the newest constrained
	// attempts instead of being injected into the saved state.
	game = simulateDay(game); // day 7: capacity-constrained attempt
	game = simulateDay(game); // day 8: no attempt
	game = simulateDay(game); // day 9: second capacity-constrained attempt
	// The simulated reports push peak book value past the tier-1 goal with two
	// stores open, so the save-validation fixed point (design §3) demands the
	// receipt. Settle it with the real claim transition instead of a synthetic
	// receipt so the fixture loads like any sandbox game at this state.
	return claimEarnedTiers(game);
}

/**
 * Schema-16 freight-disruption sandbox: two opened industry cities, one
 * active recurring route with enough origin stock and destination capacity,
 * and an event RNG state whose day-5 selection materializes a
 * `freight-disruption` decision targeting route-1. The event runtime is
 * steered by brute-forcing the initial RNG seed over the real production
 * selection logic — no E2E-only game command exists.
 */
function freightDisruptionLifecycleGame(): GameState {
	const base = createNewGame('convenience', 20260815);
	let game: GameState = {
		...base,
		day: 5,
		cash: 1_000_000,
		finance: {
			...base.finance,
			currentDayActivity: { ...base.finance.currentDayActivity, day: 5 }
		},
		world: {
			...base.world,
			revealedCityIds: [...base.world.revealedCityIds, 'breadbasket-basin']
		},
		decisions: []
	};
	game = openWorldCity(game, 'breadbasket-basin');
	game = buildWarehouseInCity(game, 'industry-city');
	game = buildWarehouseInCity(game, 'breadbasket-basin');

	const cityInventories = game.cityInventories.map((inventory) =>
		inventory.cityId === 'industry-city'
			? { cityId: inventory.cityId, materials: { 'bottled-water': 30 } }
			: inventory
	);
	game = {
		...game,
		activeCityId: 'harbor-city',
		activeIndustryCityId: 'industry-city',
		cityInventories,
		// The starter harbor store would otherwise drain the route's origin
		// stock on the day-7 retail replenishment cycle; route the store to
		// external imports so the origin inventory is dispatch-only.
		retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }]
	};

	const created = createRecurringRoute(game, {
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'bottled-water',
		capacity: 2,
		frequencyDays: 2,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 0
	});
	if (!created.ok) throw new Error(`Could not create route fixture: ${created.reason}`);
	game = created.game;
	// The disruption resolves on day 5; the first affected dispatch closes on
	// day 6 while the accept-delay modifiers are still active.
	game = {
		...game,
		logistics: {
			...game.logistics,
			recurringRoutes: game.logistics.recurringRoutes.map((route) => ({
				...route,
				nextDispatchOnDay: 6
			}))
		}
	};

	for (let eventSeed = 1; eventSeed <= 200_000; eventSeed += 1) {
		const selected = selectEventForDay(
			{ ...game, events: createInitialEventRuntime(eventSeed), decisions: [] },
			PRODUCTION_EVENT_CATALOG
		);
		const freight = selected.decisions.find(
			(decision): decision is Extract<DecisionItem, { kind: 'event' }> =>
				decision.kind === 'event' && decision.eventId === 'freight-disruption'
		);
		if (freight?.target.kind === 'recurring-route' && freight.target.routeId === 'route-1') {
			return selected;
		}
	}

	throw new Error('Could not find a deterministic freight disruption event seed.');
}

interface SavedMaterialMovement {
	materialId: string;
	quantity: number;
	value: number;
	source: string;
}

interface SavedProductReport {
	productId: string;
	brandId: string;
	name: string;
	unitsSold: number;
	endingStock: number;
	warehouseUnits: number;
	warehouseValue: number;
	importedUnits: number;
	importCost: number;
	importSpend: number;
}

interface SavedRailShipment {
	materialId: string;
	quantity: number;
	value: number;
	kind: 'pull-producer' | 'pull-warehouse' | 'push-warehouse';
	fromId: string;
	toId: string;
}

interface SavedDailyReport {
	day: number;
	cashBefore: number;
	/** Post-finance close-of-day company book value snapshot (HPA-318). */
	companyBookValueAfter: number;
	operatingCashFlow: number;
	financingCashFlow: number;
	netCashChange: number;
	cashAfter: number;
	principalBorrowed: number;
	principalRepaid: number;
	interestPaid: number;
	importSpend: number;
	productionReport: {
		produced: SavedMaterialMovement[];
		importedInputs: SavedMaterialMovement[];
		warehousePulls: SavedMaterialMovement[];
		shopImports: SavedMaterialMovement[];
		importSpend: number;
		railShipments: SavedRailShipment[];
		railUsage: Record<string, number>;
	};
	logistics: DailyLogisticsReport;
	storeReports: Array<{
		storeId: string;
		revenue: number;
		grossMargin: number;
		importSpend: number;
		productReports: SavedProductReport[];
	}>;
	marketReports: Array<{
		cityId: string;
		productId: string;
		playerShare: number;
		playerShareDelta: number | null;
		playerAttractionScore: number;
		competitors: Array<{
			competitorId: string;
			share: number;
			attractionScore: number;
			eventMultiplier: number;
		}>;
	}>;
	modifierImpacts: Array<{
		modifierId: string;
		effectKind: 'import-cost-multiplier';
		affectedIds: string[];
		multiplier: number;
		baselineCost: number;
		applicationCount: number;
	}>;
	modifierLifecycle: Array<{
		status: 'activated' | 'replaced' | 'expired';
		modifier: { id: string; expiresOnDay: number };
	}>;
}

interface SavedFinanceTransaction {
	id: string;
	loanId: string;
	kind: 'disbursement' | 'principalPayment' | 'interestPayment' | 'missedPayment' | 'refinance';
	cashDelta: number;
	principalAmount: number;
	interestAmount: number;
}

interface SavedFinance {
	loans: LoanInstrument[];
	transactions: SavedFinanceTransaction[];
	nextLoanSequence: number;
	nextTransactionSequence: number;
}

interface SavedGame {
	staff: GameState['staff'];
	day: number;
	cash: number;
	scorecard: {
		profit: number;
	};
	finance: SavedFinance;
	world: {
		revealedCityIds: string[];
		openedCityIds: string[];
		claimedMilestoneIds: string[];
	};
	storeCap: number;
	progression: {
		claims: Array<{ tierId: string; claimedOnDay: number }>;
	};
	industrialBuildings: GameState['industrialBuildings'];
	policy: GameState['policy'];
	policyOverrides: GameState['policyOverrides'];
	managerDelegations: GameState['managerDelegations'];
	managerActionHistory: GameState['managerActionHistory'];
	stores: Array<{
		id: string;
		cityId: string;
		archetypeId: GameState['stores'][number]['archetypeId'];
		tileId: string;
		mapX: number;
		mapY: number;
		level: number;
		products: Array<{
			productId: string;
			brandId: string;
			lots: Array<{ receivedDay: number; quantity: number }>;
			reorderThreshold: number;
			targetStock: number;
			sellingPrice: number;
		}>;
	}>;
	cityInventories: Array<{
		cityId: string;
		materials: Record<string, number | undefined>;
	}>;
	retailSupplyAssignments: Array<{
		retailCityId: string;
		supplyCityId: string | null;
	}>;
	logistics: {
		transferOrders: TransferOrder[];
		recurringRoutes: Array<{
			id: string;
			originCityId: string;
			destinationCityId: string;
			materialId: string;
			capacity: number;
			frequencyDays: number;
			leadTimeDays: number;
			transportCostPerUnit: number;
			priority: number;
			state: 'active' | 'paused';
			nextDispatchOnDay: number;
		}>;
	};
	events: {
		activeModifiers: Array<{
			id: string;
			expiresOnDay: number;
			target: {
				kind: string;
				competitorId?: string;
			};
			effect: EventTimedEffect;
		}>;
	};
	reports: SavedDailyReport[];
}

// The industry city the app generates for the starter "industry-city" world
// entry. Resource anchors and district bounds scale with city size (see
// RESOURCE_ANCHOR_SPECS in industry.ts), so e2e clicks must derive tile
// coordinates from the generated city rather than hardcoding the old
// fixed-anchor positions (e.g. water-source used to sit at (1,7), grain-field
// at (1,1), and the industrial district used to cover (9,6)/(11,6)).
const STARTER_INDUSTRY_CITY_DEFINITION = getWorldCityDefinition('industry-city')!;
const STARTER_INDUSTRY_CITY = generateIndustryCity({
	id: STARTER_INDUSTRY_CITY_DEFINITION.id,
	name: STARTER_INDUSTRY_CITY_DEFINITION.name,
	width: DEFAULT_INDUSTRY_CITY_WIDTH,
	height: DEFAULT_INDUSTRY_CITY_HEIGHT,
	seed: STARTER_INDUSTRY_CITY_DEFINITION.seed,
	resourceProfile: STARTER_INDUSTRY_CITY_DEFINITION.industryResourceProfile!
});

type IndustryResourceTile = Parameters<typeof getIndustryTilesByResource>[1];

function industryResourceTileCoords(resource: IndustryResourceTile): { x: number; y: number } {
	const tile = getIndustryTilesByResource(STARTER_INDUSTRY_CITY, resource)[0]!;
	return { x: tile.x, y: tile.y };
}

// Find `count` industrial-terrain anchors with mutually non-overlapping 2x2
// footprints (all four tiles industrial and unlocked). Used for buildings
// that require industrial terrain rather than a resource anchor (warehouse,
// water bottler).
function industrialBuildTileCoords(count: number): Array<{ x: number; y: number }> {
	const taken = new Set<string>();
	const result: Array<{ x: number; y: number }> = [];
	for (const tile of STARTER_INDUSTRY_CITY.tiles) {
		if (tile.terrain !== 'industrial' || tile.locked) continue;
		const footprint = [
			[0, 0],
			[1, 0],
			[0, 1],
			[1, 1]
		]
			.map(([dx, dy]) =>
				STARTER_INDUSTRY_CITY.tiles.find((t) => t.x === tile.x + dx && t.y === tile.y + dy)
			)
			.filter((t): t is NonNullable<typeof t> => Boolean(t));
		if (footprint.length !== 4) continue;
		if (footprint.some((t) => t.locked || t.terrain !== 'industrial')) continue;
		const ids = footprint.map((t) => t.id);
		if (ids.some((id) => taken.has(id))) continue;
		ids.forEach((id) => taken.add(id));
		result.push({ x: tile.x, y: tile.y });
		if (result.length >= count) break;
	}
	return result;
}

const INDUSTRIAL_BUILD_TILES = industrialBuildTileCoords(3);
const INDUSTRY_INSPECT_TILE = INDUSTRIAL_BUILD_TILES[0]!;
const WATER_SOURCE_TILE = industryResourceTileCoords('water-source');
const GRAIN_FIELD_TILE = industryResourceTileCoords('grain-field');

function industryTileHeadingRegex(x: number, y: number): RegExp {
	return new RegExp(`^industry tile ${x}, ${y}$`, 'i');
}

async function clickMapTile(page: Page, x: number, y: number) {
	const canvas = await expectRetailMapReady(page);
	await clickCanvasTile(page, canvas, x, y);
}

// The scene re-frames the store on every load and after dialog round trips;
// tile clicks computed from the camera attributes only land once those
// attributes stop moving, so settle before clicking. Exhaustion fails the
// test instead of falling through to a blind click.
async function settleMapCamera(page: Page): Promise<void> {
	let prev = '';
	for (let read = 0; read < 20; read += 1) {
		const attrs = await page.evaluate(() => {
			const canvas = document.querySelector('.active-map-surface .map-canvas canvas');
			if (!canvas) return null;
			return [
				'data-map-view-x',
				'data-map-view-y',
				'data-map-view-width',
				'data-map-view-height',
				'data-map-scroll-x',
				'data-map-scroll-y',
				'data-map-zoom'
			].map((name) => canvas.getAttribute(name));
		});
		// Every camera attribute must EXIST, be finite numeric and carry a
		// positive view width/height/zoom before the stability comparison: a
		// canvas that has not booted its scene yet reports missing attributes,
		// and a booting scene can report stable "NaN" or a zero-dimension
		// view — none of that is a settled camera. Exhaustion fails the test
		// instead of falling through to a blind click.
		if (
			attrs !== null &&
			attrs.every((value) => {
				const numeric = Number(value);
				return value !== null && value.length > 0 && Number.isFinite(numeric);
			}) &&
			Number(attrs[2]) > 0 &&
			Number(attrs[3]) > 0 &&
			Number(attrs[6]) > 0 &&
			attrs.join(',') === prev
		) {
			return;
		}
		prev = attrs?.join(',') ?? '';
		await page.waitForTimeout(250);
	}
	throw new Error(`Map camera attributes never settled: ${prev || 'canvas missing'}`);
}

function activeMapCanvas(page: Page): Locator {
	return page.locator('.active-map-surface .map-canvas canvas');
}

// Scene boot — dynamic Phaser import, atlas decode and the first sprite batch
// — is the one genuinely slow step on this VM's software rasterizer: measured
// 13-40s from page load/reload to the first sprite count (task-15 boot
// probe). Everything after the first batch renders at frame speed, so only
// this first wait carries the boot budget; the default 5s stays for the rest.
const MAP_BOOT_BUDGET = 60_000;

async function expectRetailMapSceneReady(page: Page): Promise<Locator> {
	const canvas = activeMapCanvas(page);
	// The map surface mounts with the scene boot (measured 13-40s from page
	// load on this VM, task-15 boot probe), so visibility carries the same
	// budget as the first sprite batch instead of the 5s default.
	await expect(canvas).toBeVisible({ timeout: MAP_BOOT_BUDGET });
	await expect(canvas).toHaveAttribute('data-store-sprite-count', /\d+/, {
		timeout: MAP_BOOT_BUDGET
	});
	await expect(canvas).toHaveAttribute('data-terrain-asset-mode', 'image');
	await expectMapCameraReady(canvas);

	return canvas;
}

async function expectRetailMapReady(page: Page): Promise<Locator> {
	const canvas = await expectRetailMapSceneReady(page);
	await pauseSimulation(page);

	return canvas;
}

async function expectIndustryMapReady(page: Page): Promise<Locator> {
	const canvas = activeMapCanvas(page);
	await expect(canvas).toBeVisible();
	await expect(canvas).toHaveAttribute('data-industry-resource-count', /\d+/);
	await expect(canvas).toHaveAttribute('data-industry-building-count', /\d+/);
	await expect(canvas).toHaveAttribute('data-industry-terrain-asset-mode', 'image');
	await expect(canvas).toHaveAttribute('data-industry-terrain-sprite-count', /^[1-9]\d*$/);
	await expectMapCameraReady(canvas);
	await pauseSimulation(page);

	return canvas;
}

async function expectMapCameraReady(canvas: Locator) {
	await expect(canvas).toHaveAttribute('data-map-tile-size', /\d+/);
	await expect(canvas).toHaveAttribute('data-map-zoom', /\d+/);
	await expect(canvas).toHaveAttribute('data-map-scroll-x', /-?\d+/);
	await expect(canvas).toHaveAttribute('data-map-scroll-y', /-?\d+/);
	await expect(canvas).toHaveAttribute('data-map-view-x', /-?\d+/);
	await expect(canvas).toHaveAttribute('data-map-view-y', /-?\d+/);
	await expect(canvas).toHaveAttribute('data-map-view-width', /\d+/);
	await expect(canvas).toHaveAttribute('data-map-view-height', /\d+/);
}

async function clickCanvasTile(page: Page, canvas: Locator, x: number, y: number) {
	const worldTileSize = 32;
	await clickCanvasWorldPoint(
		page,
		canvas,
		x * worldTileSize + worldTileSize / 2,
		y * worldTileSize + worldTileSize / 2
	);
}

// Clicks a world-space point (a tile centre, or a status marker), wheel-panning the view first
// when the point is off screen.
async function clickCanvasWorldPoint(page: Page, canvas: Locator, worldX: number, worldY: number) {
	const initialViewX = Number((await canvas.getAttribute('data-map-view-x')) ?? 0);
	const initialViewY = Number((await canvas.getAttribute('data-map-view-y')) ?? 0);
	const initialViewWidth = Number((await canvas.getAttribute('data-map-view-width')) ?? 0);
	const initialViewHeight = Number((await canvas.getAttribute('data-map-view-height')) ?? 0);

	const tileVisible =
		worldX >= initialViewX &&
		worldX <= initialViewX + initialViewWidth &&
		worldY >= initialViewY &&
		worldY <= initialViewY + initialViewHeight;

	if (!tileVisible) {
		const zoomBox = await canvas.boundingBox();
		if (!zoomBox) throw new Error('Map canvas has no bounding box');
		await expect
			.poll(async () => {
				const viewX = Number((await canvas.getAttribute('data-map-view-x')) ?? 0);
				const viewY = Number((await canvas.getAttribute('data-map-view-y')) ?? 0);
				const viewWidth = Number((await canvas.getAttribute('data-map-view-width')) ?? 0);
				const viewHeight = Number((await canvas.getAttribute('data-map-view-height')) ?? 0);
				const visible =
					worldX >= viewX &&
					worldX <= viewX + viewWidth &&
					worldY >= viewY &&
					worldY <= viewY + viewHeight;
				if (!visible) {
					await page.mouse.move(zoomBox.x + zoomBox.width / 2, zoomBox.y + zoomBox.height / 2);
					await page.mouse.wheel(0, 5000);
				}
				return visible;
			})
			.toBe(true);
	}

	const box = await canvas.boundingBox();

	if (!box) {
		throw new Error('Map canvas has no bounding box');
	}

	const viewX = Number((await canvas.getAttribute('data-map-view-x')) ?? 0);
	const viewY = Number((await canvas.getAttribute('data-map-view-y')) ?? 0);
	const viewWidth = Number((await canvas.getAttribute('data-map-view-width')) ?? box.width);
	const viewHeight = Number((await canvas.getAttribute('data-map-view-height')) ?? box.height);
	const clientX = box.x + ((worldX - viewX) / viewWidth) * box.width;
	const clientY = box.y + ((worldY - viewY) / viewHeight) * box.height;

	await page.mouse.click(clientX, clientY);
}

// Store activity is only written for accepted changes, so an absent attribute reads as 0 and the
// first batch is sequence 1.
async function readMapActivitySequence(canvas: Locator): Promise<number> {
	return Number((await canvas.getAttribute('data-map-activity-sequence')) ?? 0);
}

async function expectTerrainAssets(page: Page) {
	const canvas = activeMapCanvas(page);
	await expect(canvas).toHaveAttribute('data-terrain-asset-mode', 'image');

	const baseCount = Number(await canvas.getAttribute('data-terrain-base-sprite-count'));
	const featureCount = Number(await canvas.getAttribute('data-terrain-feature-sprite-count'));
	const decorationCount = Number(await canvas.getAttribute('data-terrain-decoration-sprite-count'));

	expect(baseCount).toBe(2688);
	// Feature count (road + river sprites) is incidental to the generation
	// algorithm; use a tolerance so minor road/river tweaks don't break the
	// slow e2e run. baseCount (56 * 48) is structural and stays exact.
	expect(featureCount).toBeCloseTo(517, -2);
	expect(decorationCount).toBeGreaterThan(0);
}

async function expectMapToFillViewport(page: Page) {
	const viewport = page.viewportSize();
	const map = page.locator('.map-layout');
	const box = await map.boundingBox();

	if (!viewport || !box) {
		throw new Error('Map layout or viewport has no bounding box');
	}

	expect(box.width).toBeGreaterThanOrEqual(viewport.width - 2);
	expect(box.height).toBeGreaterThanOrEqual(viewport.height - 2);
}

async function openManagementPanel(page: Page, panelName: string | RegExp): Promise<Locator> {
	// Scoped to the control desk: while the opening-guidance card is visible its
	// action button carries a colliding accessible name (e.g. "Open Dashboard"),
	// so an unscoped role query would be ambiguous.
	await page.locator('.control-desk').getByRole('button', { name: panelName }).click();
	const panel = page.getByRole('dialog', { name: panelName });
	await expect(panel).toBeVisible();
	return panel;
}

async function openSaves(page: Page) {
	await page.getByRole('button', { name: /^menu$/i }).click();
	await page.getByRole('button', { name: /saves/i }).click();
	await expect(page.getByRole('dialog', { name: /saves/i })).toBeVisible();
}

async function readCompanyCash(page: Page): Promise<number> {
	const cashText = await page.locator('[aria-label="Cash"]').innerText();

	return Number(cashText.replace(/[^0-9.-]/g, ''));
}

async function chooseRetailBuildTool(page: Page, storeTypeName: RegExp) {
	await page.getByRole('button', { name: /^build$/i }).click();
	const buildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(buildMenu).toBeVisible();
	await expect(activeMapCanvas(page)).toHaveAttribute('data-map-paused', 'true');
	await buildMenu.getByRole('button', { name: storeTypeName }).click();
	await expect(buildMenu).toHaveCount(0);
	const canvas = activeMapCanvas(page);
	await expect(canvas).toHaveAttribute('data-map-paused', 'false');
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
	await expect(canvas).toHaveAttribute('data-placement-valid-tile-count', /^[1-9]\d*$/);
}

async function buildRetailStoreAt(
	page: Page,
	input: { x: number; y: number; storeTypeName: RegExp; expectedStoreCount: number }
) {
	const canvas = await expectRetailMapReady(page);
	await chooseRetailBuildTool(page, input.storeTypeName);
	await clickCanvasTile(page, canvas, input.x, input.y);
	await pauseActiveSimulation(page);
	await expect(page.getByRole('dialog', { name: /confirm store opening/i })).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-store-sprite-count', String(input.expectedStoreCount));
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
	await pauseSimulation(page);
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function openStoreDetail(page: Page): Promise<Locator> {
	await page.getByRole('button', { name: /open details/i }).click();
	const modal = page.locator('[role="dialog"][aria-modal="true"]');
	await expect(modal).toBeVisible();
	return modal;
}

async function expectActionClearOfControlDesk(page: Page, action: Locator): Promise<void> {
	await action.scrollIntoViewIfNeeded();
	const actionBox = await action.boundingBox();
	if (!actionBox) throw new Error('Inspector action has no bounding box');
	const controls = page.locator('.control-desk .dock:visible, .control-desk .time:visible');
	if ((await controls.count()) === 0) {
		await expect(page.getByLabel('Control desk')).toBeHidden();
		return;
	}
	for (const control of await controls.all()) {
		const box = await control.boundingBox();
		if (!box) throw new Error('Visible control desk surface has no bounding box');
		expect(
			actionBox.x + actionBox.width <= box.x ||
				box.x + box.width <= actionBox.x ||
				actionBox.y + actionBox.height <= box.y ||
				box.y + box.height <= actionBox.y
		).toBe(true);
	}
}

async function getStoreDetailPanelLayout(page: Page) {
	return page.locator('.detail-panels').evaluate((container) => {
		const readPanel = (selector: string) => {
			const panel = container.querySelector(selector);

			if (!panel) {
				throw new Error(`Missing store detail panel ${selector}`);
			}

			const style = window.getComputedStyle(panel);
			return {
				display: style.display
			};
		};

		return {
			stock: readPanel('[id$="-stock-panel"]'),
			chain: readPanel('[id$="-chain-panel"]'),
			staff: readPanel('[id$="-staff-panel"]')
		};
	});
}

async function openMapMenuItem(page: Page, itemName: RegExp) {
	// Exercise the map-view shortcuts retained in the hamburger menu.
	// Selecting a view auto-closes the popover.
	await page.getByRole('button', { name: /^menu$/i }).click();
	await page.getByRole('button', { name: itemName }).click();
}

async function buildIndustryBuildingAt(
	page: Page,
	canvas: Locator,
	input: { x: number; y: number; buildingName: RegExp; expectedBuildingCount: number }
) {
	await closeIndustryInspectorIfOpen(page);
	await chooseIndustryBuildTool(page, canvas, input.buildingName);
	await clickCanvasTile(page, canvas, input.x, input.y);
	await expect(page.getByRole('dialog', { name: /confirm industrial build/i })).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: /industry tile details/i })).toHaveCount(0);
	await expect(canvas).toHaveAttribute(
		'data-industry-building-count',
		String(input.expectedBuildingCount)
	);
	await expect(canvas).toHaveAttribute('data-industry-building-sprite-count', /^[1-9]\d*$/);
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
}

async function chooseIndustryBuildTool(page: Page, canvas: Locator, buildingName: RegExp) {
	await page.getByRole('button', { name: /^build$/i }).click();
	const buildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(buildMenu).toBeVisible();
	await expect(canvas).toHaveAttribute('data-map-paused', 'true');
	await buildMenu.getByRole('button', { name: buildingName }).click();
	await expect(buildMenu).toHaveCount(0);
	await expect(canvas).toHaveAttribute('data-map-paused', 'false');
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
	await expect(canvas).toHaveAttribute('data-placement-valid-tile-count', /^[1-9]\d*$/);
}

async function closeIndustryInspectorIfOpen(page: Page): Promise<void> {
	const industryInspector = page.getByRole('dialog', { name: /industry tile details/i });

	if ((await industryInspector.count()) === 0) {
		return;
	}

	await industryInspector.getByRole('button', { name: /close industry tile inspector/i }).click();
	await expect(industryInspector).toHaveCount(0);
}

async function readCityInventoryMaterialQuantity(
	page: Page,
	materialName: string
): Promise<number> {
	const cityInventory = page.getByRole('region', { name: /city inventory$/i });
	await expect(cityInventory).toBeVisible();
	const material = cityInventory
		.getByRole('list', { name: /city inventory materials/i })
		.getByText(new RegExp(`^${escapeRegExp(materialName)}:\\s+\\d+$`, 'i'));
	await expect(material).toBeVisible();

	const text = await material.innerText();
	const quantity = Number(text.match(/\d+/)?.[0] ?? Number.NaN);

	if (!Number.isFinite(quantity)) {
		throw new Error(`Could not read ${materialName} city inventory quantity from "${text}"`);
	}

	return quantity;
}

async function setStoreProductNumber(
	inspector: Locator,
	label: RegExp,
	value: number
): Promise<void> {
	const input = inspector.getByRole('spinbutton', { name: label });
	await input.fill(String(value));
	await input.blur();
	await expect(input).toHaveValue(String(value));
}

async function readBrowserSaveSnapshot(page: Page): Promise<SaveStoreSnapshot> {
	const serialized = await page.evaluate((key) => {
		const value = window.localStorage.getItem(key);

		if (!value) {
			throw new Error('Save storage is empty');
		}

		return value;
	}, BROWSER_SAVE_STORAGE_KEY);
	// Every persisted read-back goes through the codec, not a raw JSON cast.
	return validateSaveStoreSnapshot(JSON.parse(serialized) as unknown);
}

async function readAutoSaveGame(page: Page): Promise<SavedGame> {
	const snapshot = await readBrowserSaveSnapshot(page);

	if (!snapshot.autoSave) {
		throw new Error('Auto-save record is missing');
	}

	return snapshot.autoSave.game;
}

async function replaceBrowserAutoSave(page: Page, game: GameState): Promise<void> {
	const existing = await readBrowserSaveSnapshot(page);
	const replacement = validateSaveStoreSnapshot({
		...existing,
		autoSave: createAutoSaveRecord(game, new Date('2026-08-03T12:00:00.000Z'))
	});

	await page.evaluate(({ key, serialized }) => window.localStorage.setItem(key, serialized), {
		key: BROWSER_SAVE_STORAGE_KEY,
		serialized: JSON.stringify(replacement)
	});
}

async function installSandboxAutoSave(page: Page, game: GameState): Promise<void> {
	const snapshot = validateSaveStoreSnapshot({
		...createEmptySaveStore(),
		autoSave: createAutoSaveRecord(game, new Date('2026-08-01T12:00:00.000Z'))
	});
	await page.goto('/');
	await page.evaluate(({ key, serialized }) => window.localStorage.setItem(key, serialized), {
		key: BROWSER_SAVE_STORAGE_KEY,
		serialized: JSON.stringify(snapshot)
	});
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();
	await pauseActiveSimulation(page);
	await expectRetailMapReady(page);
}

/**
 * Force-reveal a world city in the auto-save and grant enough cash/storeCap to
 * open it. Mutates localStorage in place and reloads the page so the resume
 * flow picks up the new state. Used by cross-city tests that need a second
 * city unlocked without playing through the unlock milestone.
 */
async function revealCityAndGrantFunds(
	page: Page,
	cityId: string,
	cash = 100_000,
	storeCap = 4
): Promise<void> {
	await page.evaluate(
		({ cityId, cash, storeCap }) => {
			const serialized = window.localStorage.getItem('serpens.saves.v2');
			if (!serialized) {
				throw new Error('Missing save data');
			}
			const saveStore = JSON.parse(serialized);
			const game = saveStore.autoSave.game;
			game.cash = cash;
			game.storeCap = storeCap;
			game.world.revealedCityIds = [...new Set([...game.world.revealedCityIds, cityId])];
			window.localStorage.setItem('serpens.saves.v2', JSON.stringify(saveStore));
		},
		{ cityId, cash, storeCap }
	);
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();
	await pauseActiveSimulation(page);
}

/**
 * Grant cash to the auto-saved sandbox game (same save-mutation pattern as
 * `revealCityAndGrantFunds`, cash only) and resume. Progression claims need a
 * $70,000 reported peak book value; growing there by pure multi-day play
 * exceeds the e2e budget, so tests seed cash and then reach the claim through
 * real UI commands only — the claim itself always runs inside the route's
 * `commitMutation`, never by writing progression state directly.
 */
async function grantSandboxFunds(page: Page, cash: number): Promise<void> {
	await page.evaluate(
		({ key, amount }) => {
			const serialized = window.localStorage.getItem(key);
			if (!serialized) {
				throw new Error('Missing save data');
			}
			const saveStore = JSON.parse(serialized);
			saveStore.autoSave.game.cash = amount;
			window.localStorage.setItem(key, JSON.stringify(saveStore));
		},
		{ key: BROWSER_SAVE_STORAGE_KEY, amount: cash }
	);
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();
	await pauseActiveSimulation(page);
}

async function waitForAutoSaveDay(page: Page, day: number): Promise<SavedGame> {
	await expect.poll(async () => (await readAutoSaveGame(page)).day).toBe(day);

	return readAutoSaveGame(page);
}

async function waitForSavedReportDay(page: Page, day: number): Promise<SavedGame> {
	await expect.poll(async () => (await readAutoSaveGame(page)).reports.at(-1)?.day).toBe(day);

	return readAutoSaveGame(page);
}

async function waitForSavedProductSettings(
	page: Page,
	productId: string,
	expected: { day: number; reorderThreshold: number; targetStock: number }
): Promise<SavedGame> {
	await expect
		.poll(async () => {
			const game = await readAutoSaveGame(page);
			const product = getSavedProduct(game, productId);

			return [game.day, product.reorderThreshold, product.targetStock].join(':');
		})
		.toBe([expected.day, expected.reorderThreshold, expected.targetStock].join(':'));

	return readAutoSaveGame(page);
}

function getSavedProduct(game: SavedGame, productId: string) {
	const product = game.stores[0]?.products.find((item) => item.productId === productId);

	if (!product) {
		throw new Error(`Missing saved product ${productId}`);
	}

	return product;
}

function getSavedProductStock(product: SavedGame['stores'][number]['products'][number]): number {
	return product.lots.reduce((total, lot) => total + lot.quantity, 0);
}

function getSavedStoreInCity(game: SavedGame, cityId: string) {
	const store = game.stores.find((candidate) => candidate.cityId === cityId);

	if (!store) {
		throw new Error(`Missing saved store in ${cityId}.`);
	}

	return store;
}

function getSavedCityInventory(game: SavedGame, cityId: string) {
	const inventory = game.cityInventories.find((candidate) => candidate.cityId === cityId);

	if (!inventory) {
		throw new Error(`Missing saved city inventory for ${cityId}.`);
	}

	return inventory;
}

function getLatestReport(game: SavedGame): SavedDailyReport {
	const report = game.reports.at(-1);

	if (!report) {
		throw new Error('Missing latest saved daily report');
	}

	return report;
}

function sumMaterialMovementQuantity(
	movements: SavedMaterialMovement[],
	materialId: string,
	source: string
): number {
	return movements
		.filter((movement) => movement.materialId === materialId && movement.source === source)
		.reduce((total, movement) => total + movement.quantity, 0);
}

function challengeRoot(page: Page): Locator {
	return page.locator('main.app');
}

function challengeStatus(page: Page): Locator {
	return page.getByRole('region', { name: 'Objectives' });
}

function challengeCard(page: Page, title: string): Locator {
	return page
		.getByRole('dialog', { name: 'Challenge catalog' })
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

async function openChallengeCatalog(page: Page): Promise<Locator> {
	const menuTrigger = page.getByTestId('game-menu-trigger');
	if ((await menuTrigger.getAttribute('aria-expanded')) !== 'true') {
		await menuTrigger.click();
	}
	await page.getByRole('button', { name: 'Challenge catalog', exact: true }).click();
	const catalog = page.getByRole('dialog', { name: 'Challenge catalog' });
	await expect(catalog).toBeVisible();
	return catalog;
}

async function startFirstProfitChallenge(page: Page): Promise<void> {
	await openChallengeCatalog(page);
	await challengeCard(page, 'First Profit')
		.getByRole('button', { name: 'Start First Profit', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expectChallengeReady(page, { day: 1, eligibility: 'Ranked' });
}

async function expectChallengeReady(
	page: Page,
	input: { day: number; eligibility: 'Ranked' | 'Unranked' }
): Promise<void> {
	await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'scenario');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-command-pending', 'false');
	await expect(challengeStatus(page)).toContainText(`First Profit · ${input.eligibility}`);
	await expect(challengeStatus(page)).toContainText(`Day ${input.day} of 14`);
	const canvas = await expectRetailMapReady(page);
	await expect(canvas).toHaveAttribute('data-store-sprite-count', '1');
}

async function installChallengeSnapshot(
	page: Page,
	snapshot: ScenarioStoreSnapshot
): Promise<void> {
	await page.goto('/');
	await page.evaluate(({ key, serialized }) => window.localStorage.setItem(key, serialized), {
		key: BROWSER_SCENARIO_STORAGE_KEY,
		serialized: JSON.stringify(snapshot)
	});
	await page.reload();
}

async function resumeFirstProfitChallenge(
	page: Page,
	input: { day: number; eligibility: 'Ranked' | 'Unranked' }
): Promise<void> {
	await openChallengeCatalog(page);
	await challengeCard(page, 'First Profit')
		.getByRole('button', { name: 'Resume First Profit', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expectChallengeReady(page, input);
}

async function readChallengeSnapshot(page: Page): Promise<ScenarioStoreSnapshot> {
	return page.evaluate((key) => {
		const serialized = window.localStorage.getItem(key);
		if (!serialized) throw new Error('Challenge storage is empty.');
		return JSON.parse(serialized) as ScenarioStoreSnapshot;
	}, BROWSER_SCENARIO_STORAGE_KEY);
}

/**
 * Active scenario run read-back through the strict codec: the stored record is
 * decoded by parseScenarioStoreSnapshot → decodeActiveRunRecord, which already
 * performs the app's full strict validation of the run envelope AND the
 * embedded game (same decode the app performs when resuming a run). The
 * decoded record recombines envelope + game into the ScenarioRun shape.
 */
async function readActiveScenarioRun(page: Page, scenarioId: ScenarioId): Promise<ScenarioRun> {
	const serialized = await page.evaluate((key) => {
		const value = window.localStorage.getItem(key);
		if (!value) throw new Error('Scenario storage is empty.');
		return value;
	}, BROWSER_SCENARIO_STORAGE_KEY);
	const record = parseScenarioStoreSnapshot(serialized).snapshot.activeRunsByScenarioId[scenarioId];
	if (!record) throw new Error(`No active run stored for ${scenarioId}.`);
	// decodeActiveRunRecord already ran validateCurrentGameState over this
	// game; the record type keeps it `unknown`, the runtime value is validated.
	return { ...record.run, game: record.game as GameState };
}

async function advanceChallengeDay(page: Page): Promise<void> {
	await advanceSimulationDay(page);
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-command-pending', 'false');
}

async function openChallengeMenu(page: Page): Promise<Locator> {
	await page.getByTestId('game-menu-trigger').click();
	const menu = page.getByRole('dialog', { name: 'Menu' });
	await expect(menu).toBeVisible();
	return menu;
}

function negativeCashDecisionRun(): ScenarioRun {
	const definition = challengeDefinition('first-profit');
	const started = startChallengeRun('first-profit');
	const game = selectProductionSupplierEvent({ ...started.game, cash: 1_000 });
	return {
		...started,
		game,
		evaluation: evaluateScenario(definition, game, false)
	};
}

test('living market sandbox persists a brand edit and reports market evidence', async ({
	page
}) => {
	const seededGame = livingMarketSandboxGame();
	const store = seededGame.stores[0];
	if (!store) throw new Error('Living market fixture has no starter store.');

	await installSandboxAutoSave(page, seededGame);
	const canvas = await expectRetailMapReady(page);
	await expect(canvas).toHaveAttribute('data-competitor-marker-count', '2');

	await clickMapTile(page, store.mapX, store.mapY);
	const storeDetails = await openStoreDetail(page);
	const bottledWaterBrand = storeDetails.getByRole('combobox', {
		name: 'Brand for Bottled Water'
	});
	await bottledWaterBrand.selectOption('budget-bay');
	await expect(bottledWaterBrand).toHaveValue('budget-bay');
	await expect
		.poll(async () => {
			const savedProduct = getSavedProduct(await readAutoSaveGame(page), 'bottled-water');
			return { brandId: savedProduct.brandId, sellingPrice: savedProduct.sellingPrice };
		})
		// HPA-502 5a doubled the bottled-water table price (3→6); Budget Bay's
		// ×0.9 price multiplier re-seats the brand default at round(6 × 0.9) = 5.
		.toEqual({ brandId: 'budget-bay', sellingPrice: 5 });

	await storeDetails.getByRole('button', { name: /close store details/i }).click();
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();
	await expectRetailMapReady(page);

	await clickMapTile(page, store.mapX, store.mapY);
	const reloadedDetails = await openStoreDetail(page);
	await expect(
		reloadedDetails.getByRole('combobox', { name: 'Brand for Bottled Water' })
	).toHaveValue('budget-bay');
	await expect(
		reloadedDetails.getByRole('spinbutton', { name: 'Selling price for Bottled Water' })
	).toHaveValue('5');
	await reloadedDetails.getByRole('button', { name: /close store details/i }).click();

	await advanceSimulationDay(page);
	const saved = await waitForAutoSaveDay(page, seededGame.day + 1);
	const latest = getLatestReport(saved);
	expect(latest.storeReports[0]?.productReports[0]).toMatchObject({
		productId: 'bottled-water',
		brandId: 'budget-bay'
	});

	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();
	await expect(reports.getByRole('region', { name: 'Brand performance' })).toContainText(
		'Budget Bay'
	);
	await expect(reports.getByRole('region', { name: 'Market snapshot' })).toContainText(
		'Player share:'
	);
	await expect(reports.getByRole('region', { name: 'Market snapshot' })).toContainText(
		'Strongest rival:'
	);
});

test('rival promotion applies 1.18 attraction, lowers share, and expires cleanly', async ({
	page
}) => {
	const seededGame = rivalPromotionLifecycleGame();
	const event = seededGame.decisions.find(
		(decision): decision is Extract<DecisionItem, { kind: 'event' }> =>
			decision.kind === 'event' && decision.eventId === 'rival-promotion'
	);
	if (!event || event.kind !== 'event' || event.target.kind !== 'competitor') {
		throw new Error('Rival promotion fixture did not materialize a competitor event.');
	}
	const targetCompetitor = event.target;
	const targetCompetitorId = targetCompetitor.competitorId;
	const baseline = simulateDay({ ...seededGame, decisions: [] });
	const baselineMarket = baseline.reports
		.at(-1)
		?.marketReports.find((report) => report.productId === 'bottled-water');
	if (!baselineMarket) throw new Error('Rival promotion fixture has no baseline market report.');

	await installSandboxAutoSave(page, seededGame);
	await expect(activeMapCanvas(page)).toHaveAttribute('data-competitor-marker-count', '2');

	const decisions = await openManagementPanel(page, 'Decisions');
	const promotion = decisions
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: 'Rival promotion', exact: true }) });
	await expect(promotion).toBeVisible();
	await promotion.getByRole('button', { name: /differentiate/i }).click();

	await expect
		.poll(async () => {
			const saved = await readAutoSaveGame(page);
			return saved.events.activeModifiers.find(
				(modifier) => modifier.target.competitorId === targetCompetitorId
			);
		})
		.toMatchObject({
			target: { kind: 'competitor', competitorId: targetCompetitorId },
			effect: { kind: 'competitor-attraction-multiplier', multiplier: 1.18 }
		});
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, seededGame.day + 1);
	let saved = await waitForSavedReportDay(page, seededGame.day);
	const activeReport = getLatestReport(saved);
	const activeMarket = activeReport.marketReports.find(
		(report) => report.productId === 'bottled-water'
	);
	if (!activeMarket) throw new Error('Rival promotion active report has no market evidence.');
	const activeRival = activeMarket.competitors.find(
		(competitor) => competitor.competitorId === targetCompetitorId
	);
	expect(activeRival).toMatchObject({ eventMultiplier: 1.18 });
	expect(activeMarket.playerShare).toBeLessThan(baselineMarket.playerShare);

	let expiryReport: SavedDailyReport | undefined;
	// One paused-clock series: the advances re-arm a resumed fake clock between
	// iterations otherwise (same safe series as the other repeated callers).
	await withPausedClock(page, async () => {
		for (const day of [3, 4, 5]) {
			await advanceSimulationDay(page);
			await waitForAutoSaveDay(page, day);
			saved = await waitForSavedReportDay(page, day - 1);
			if (day === 4) {
				expiryReport = getLatestReport(saved);
				const reports = await openManagementPanel(page, /reports/i);
				await reports.getByTestId('report-details-toggle').click();
				await expect(
					reports.getByRole('region', { name: 'Latest-day modifier lifecycle' })
				).toContainText('Status: Expired');
				await reports.getByRole('button', { name: 'Close Reports', exact: true }).click();
			}
		}
	});
	if (!expiryReport) throw new Error('Rival promotion expiry report was not captured.');
	expect(expiryReport.modifierLifecycle).toEqual([expect.objectContaining({ status: 'expired' })]);
	const stableReport = getLatestReport(saved);
	const stableMarket = stableReport.marketReports.find(
		(report) => report.productId === 'bottled-water'
	);
	if (!stableMarket) throw new Error('Rival promotion stable report has no market evidence.');
	const stableRival = stableMarket.competitors.find(
		(competitor) => competitor.competitorId === targetCompetitorId
	);
	expect(stableRival).toMatchObject({ eventMultiplier: 1 });
	expect(stableMarket.playerShare).toBeCloseTo(baselineMarket.playerShare, 12);

	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();
	await expect(reports.getByRole('region', { name: 'Market snapshot' })).toContainText(
		'event multiplier: ×1'
	);
	await reports.getByRole('button', { name: 'Close Reports', exact: true }).click();
});

test('scenario remains rival-free and brand read-only', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 1000 });
	await page.goto('/');
	await startFirstProfitChallenge(page);

	const canvas = await expectRetailMapReady(page);
	await expect(canvas).toHaveAttribute('data-competitor-marker-count', '0');
	await clickMapTile(page, 29, 35);
	const storeDetails = await openStoreDetail(page);
	await expect(
		storeDetails.getByRole('combobox', { name: 'Brand for Bottled Water' })
	).toBeDisabled();
});

test('production supplier bulk discount stays active through its final import and then expires', async ({
	page
}) => {
	const seededGame = productionSupplierLifecycleGame();
	const supplierDecision = seededGame.decisions.find(
		(decision) => decision.kind === 'event' && decision.eventId === 'supplier-terms'
	);
	if (!supplierDecision || supplierDecision.kind !== 'event') {
		throw new Error('Production selector did not materialize supplier terms.');
	}
	expect(supplierDecision.id).toMatch(/^event-instance-\d+$/);
	const startingProduct = seededGame.stores[0]?.products[0];
	if (!startingProduct) throw new Error('Supplier lifecycle game has no retail product.');
	expect(startingProduct).toMatchObject({
		productId: 'bottled-water',
		lots: [],
		targetStock: 10
	});

	await installSandboxAutoSave(page, seededGame);

	let decisions = await openManagementPanel(page, 'Decisions');
	const bulkDiscount = decisions
		.getByRole('region', { name: 'Decision Queue' })
		.getByRole('button', { name: /Bulk discount/ });
	await expect(bulkDiscount).toContainText(
		'Commit to larger orders for a three-day 10% retail import discount.'
	);
	await bulkDiscount.click();

	const modifierCard = decisions.getByRole('article', { name: 'Supplier terms', exact: true });
	await expect(modifierCard).toContainText('10% retail import discount');
	await expect(modifierCard).toContainText('Starts day 5');
	await expect(modifierCard).toContainText('Expires after day 7');
	await expect(modifierCard).toContainText('3 days remaining');

	await expect
		.poll(async () => {
			const saved = await readAutoSaveGame(page);
			return {
				cash: saved.cash,
				profit: saved.scorecard.profit,
				inventory: getSavedProductStock(getSavedProduct(saved, startingProduct.productId)),
				modifierCount: saved.events.activeModifiers.length
			};
		})
		.toEqual({
			cash: 17_500,
			profit: 65,
			inventory: 1,
			modifierCount: 1
		});
	const resolvedGame = await readAutoSaveGame(page);
	const modifierId = resolvedGame.events.activeModifiers[0]?.id;
	if (!modifierId) throw new Error('Bulk discount modifier was not persisted.');

	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();
	await page.locator('button.alerts-bell').click();
	await page
		.getByRole('group', { name: 'Alerts list' })
		.getByRole('button', { name: 'Active modifier: Supplier terms', exact: true })
		.click();
	decisions = page.getByRole('dialog', { name: 'Decisions' });
	await expect(decisions).toBeVisible();
	await expect(
		decisions.getByRole('article', { name: 'Supplier terms', exact: true })
	).toContainText('3 days remaining');
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	await advanceSimulationDay(page);
	let saved = await waitForAutoSaveDay(page, 6);
	expect(saved.events.activeModifiers.map((modifier) => modifier.id)).toEqual([modifierId]);
	expect(getLatestReport(saved)).toMatchObject({
		day: 5,
		modifierImpacts: [],
		modifierLifecycle: [{ status: 'activated', modifier: { id: modifierId } }]
	});
	decisions = await openManagementPanel(page, 'Decisions');
	await expect(
		decisions.getByRole('article', { name: 'Supplier terms', exact: true })
	).toContainText('2 days remaining');
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 7);
	expect(saved.events.activeModifiers.map((modifier) => modifier.id)).toEqual([modifierId]);
	expect(getLatestReport(saved)).toMatchObject({
		day: 6,
		modifierImpacts: [],
		modifierLifecycle: []
	});
	decisions = await openManagementPanel(page, 'Decisions');
	await expect(
		decisions.getByRole('article', { name: 'Supplier terms', exact: true })
	).toContainText('1 day remaining');
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 8);
	const finalReport = getLatestReport(saved);
	expect(saved.events.activeModifiers).toEqual([]);
	expect(finalReport.day).toBe(7);
	expect(finalReport.modifierImpacts).toEqual([
		// HPA-502 5a founding breadth-2 widens the retail-product discount scope
		// to the store's first two sorted products (bottled-water + snacks), so
		// the expiry-day impact reports both ids and two applications.
		expect.objectContaining({
			modifierId,
			effectKind: 'import-cost-multiplier',
			affectedIds: ['bottled-water', 'snacks'],
			multiplier: 0.9,
			applicationCount: 2
		})
	]);
	expect(finalReport.modifierImpacts[0]?.baselineCost).toBeGreaterThan(0);
	expect(finalReport.modifierLifecycle).toEqual([
		expect.objectContaining({
			status: 'expired',
			modifier: expect.objectContaining({ id: modifierId, expiresOnDay: 8 })
		})
	]);

	const reports = await openManagementPanel(page, 'Reports');
	await reports.getByTestId('report-details-toggle').click();
	await expect(reports.getByRole('region', { name: 'Latest-day modifier impacts' })).toContainText(
		'Multiplier: ×0.9'
	);
	await expect(
		reports.getByRole('region', { name: 'Latest-day modifier lifecycle' })
	).toContainText('Status: Expired');
	await reports.getByRole('button', { name: 'Close Reports', exact: true }).click();

	decisions = await openManagementPanel(page, 'Decisions');
	await expect(decisions.getByRole('region', { name: 'Active modifiers' })).toContainText(
		'No active modifiers.'
	);
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();
	await page.locator('button.alerts-bell').click();
	await expect(
		page
			.getByRole('group', { name: 'Alerts list' })
			.getByRole('button', { name: 'Active modifier: Supplier terms', exact: true })
	).toHaveCount(0);
});

test('manager lifecycle preserves manual policy control and records authority exceptions', async ({
	page
}) => {
	const seededGame = managerLifecycleGame();
	const manager = seededGame.staff.find((member) => member.role === 'manager');
	if (!manager) throw new Error('Manager lifecycle fixture has no manager.');

	await installSandboxAutoSave(page, seededGame);

	await advanceSimulationDay(page);
	const afterFirstAdvance = await waitForAutoSaveDay(page, 2);
	expect(afterFirstAdvance.managerActionHistory).toEqual([]);
	const firstStoreReport = getLatestReport(afterFirstAdvance).storeReports.find(
		(report) => report.storeId === 'store-1'
	);
	if (!firstStoreReport) throw new Error('Manager lifecycle fixture has no first store report.');
	expect(firstStoreReport.revenue).toBeGreaterThan(0);
	expect(firstStoreReport.grossMargin / firstStoreReport.revenue).toBeLessThan(0.3);

	await advanceSimulationDay(page);
	const afterSecondAdvance = await waitForAutoSaveDay(page, 3);
	expect(afterSecondAdvance.managerActionHistory).toHaveLength(1);
	expect(afterSecondAdvance.managerActionHistory[0]).toMatchObject({
		managerId: manager.id,
		day: 2,
		outcome: 'applied',
		change: { kind: 'pricing-policy', applied: 'premium' }
	});
	expect(afterSecondAdvance.policyOverrides).toContainEqual({
		scope: { kind: 'store', storeId: 'store-1' },
		values: { pricing: 'premium' }
	});

	const policies = await openManagementPanel(page, 'Policies');
	await policies.getByLabel('Scope').selectOption('store');
	await expect(policies.locator('[data-provenance="store"]')).toHaveCount(1);
	await expect(policies.getByLabel('Pricing')).toHaveValue('premium');
	await policies.getByRole('button', { name: 'Close Policies', exact: true }).click();

	const staff = await openManagementPanel(page, 'Staff');
	await staff.locator('summary').filter({ hasText: 'Manager delegations' }).click();
	const managerCard = staff.locator('.manager-card').filter({ hasText: manager.name });
	await expect(managerCard.locator('li[data-outcome="applied"]')).toHaveCount(1);
	const pricingAuthority = managerCard.getByRole('checkbox', {
		name: `Pricing authority for ${manager.name}`
	});
	await expect(pricingAuthority).toBeChecked();
	await pricingAuthority.uncheck();
	await expect(pricingAuthority).not.toBeChecked();
	await staff.getByRole('button', { name: 'Close Staff', exact: true }).click();

	const manualPolicies = await openManagementPanel(page, 'Policies');
	await manualPolicies.getByLabel('Scope').selectOption('store');
	const pricing = manualPolicies.getByLabel('Pricing');
	await expect(pricing).toBeEnabled();
	await pricing.selectOption('competitive');
	await expect(pricing).toHaveValue('competitive');
	await expect
		.poll(async () => {
			const saved = await readAutoSaveGame(page);
			return saved.policyOverrides.find(
				(override) => override.scope.kind === 'store' && override.scope.storeId === 'store-1'
			)?.values.pricing;
		})
		.toBe('competitive');
	await manualPolicies.getByRole('button', { name: 'Close Policies', exact: true }).click();

	await advanceSimulationDay(page);
	const afterThirdAdvance = await waitForAutoSaveDay(page, 4);
	expect(afterThirdAdvance.managerActionHistory.map((record) => record.outcome)).toEqual([
		'applied',
		'out-of-authority'
	]);
	expect(afterThirdAdvance.managerActionHistory.at(-1)).toMatchObject({
		managerId: manager.id,
		day: 3,
		outcome: 'out-of-authority',
		reason: 'authority-disabled'
	});
	expect(afterThirdAdvance.policyOverrides).toContainEqual({
		scope: { kind: 'store', storeId: 'store-1' },
		values: { pricing: 'competitive' }
	});

	const finalStaff = await openManagementPanel(page, 'Staff');
	await finalStaff.locator('summary').filter({ hasText: 'Manager delegations' }).click();
	const finalManagerCard = finalStaff.locator('.manager-card').filter({ hasText: manager.name });
	await expect(finalManagerCard.locator('li[data-outcome="out-of-authority"]')).toHaveCount(1);
});

test('manager exception alert opens the Staff history surface', async ({ page }) => {
	const seededGame = managerExceptionGame();
	const manager = seededGame.staff.find((member) => member.role === 'manager');
	if (!manager) throw new Error('Manager exception fixture has no manager.');

	await installSandboxAutoSave(page, seededGame);
	await page.getByRole('button', { name: /^\d+ alerts?$/i }).click();
	const alerts = page.getByRole('group', { name: 'Alerts list' });
	const managerAlert = alerts.getByRole('button', {
		name: new RegExp(`${escapeRegExp(manager.name)}.*needs review`, 'i')
	});
	await expect(managerAlert).toBeVisible();
	await managerAlert.click();

	const staff = page.getByRole('dialog', { name: 'Staff' });
	await expect(staff).toBeVisible();
	await staff.locator('summary').filter({ hasText: 'Manager delegations' }).click();
	const managerCard = staff.locator('.manager-card').filter({ hasText: manager.name });
	await expect(managerCard.locator('li[data-outcome="overridden"]')).toHaveCount(1);
});

test('challenge starts First Profit on the official ranked seed', async ({ page }) => {
	await page.goto('/');

	await startFirstProfitChallenge(page);

	await expect(challengeStatus(page)).toContainText('Required 0 of 2');
	await expect(challengeStatus(page)).toContainText('13 days remaining');
	const snapshot = await readChallengeSnapshot(page);
	const active = snapshot.activeRunsByScenarioId['first-profit'];
	expect(active?.run.seed).toBe(280_001);
	expect(active?.run.eligibility).toBe('ranked');
	expect(active?.run.status).toBe('active');
});

test('challenge advance updates objective progress and deadline state', async ({ page }) => {
	await page.goto('/');
	await startFirstProfitChallenge(page);

	await advanceChallengeDay(page);

	await expect(challengeStatus(page)).toContainText('Day 2 of 14');
	await expect(challengeStatus(page)).toContainText('12 days remaining');
	await expect(challengeStatus(page)).toContainText('Required 1 of 2');
	await challengeStatus(page).getByRole('button', { name: 'Show objective details' }).click();
	const objectiveDetails = page.locator('#scenario-objective-panel');
	const cumulativeIncome = objectiveDetails
		.getByRole('article')
		.filter({ hasText: 'Earn cumulative net income' });
	await expect(cumulativeIncome).toContainText('Satisfied');
	// HPA-502 task 6: round-2 founding economics re-seated day-1 net income
	// 173 → 459 (runtime no-action trace d1 operatingCashFlow = 459).
	await expect(cumulativeIncome).toContainText('Actual $459');
	await expect(cumulativeIncome).toContainText('Day 1 report');
	const positiveIncomeStreak = objectiveDetails
		.getByRole('article')
		.filter({ hasText: 'Maintain a positive income streak' });
	await expect(positiveIncomeStreak).toContainText('Pending');
	await expect(positiveIncomeStreak).toContainText('Actual 1');
	await expect(positiveIncomeStreak).toContainText('Day 1 report');
	const snapshot = await readChallengeSnapshot(page);
	const active = snapshot.activeRunsByScenarioId['first-profit'];
	expect(active?.game).toMatchObject({ day: 2 });
	expect(
		active?.run.evaluation.required.find(
			(objective) => objective.conditionId === 'cumulative-net-income'
		)
	).toMatchObject({
		status: 'satisfied',
		evidence: { actual: 459, contributingIds: ['report:1'] }
	});
	expect(
		active?.run.evaluation.required.find(
			(objective) => objective.conditionId === 'positive-income-streak'
		)
	).toMatchObject({
		status: 'pending',
		evidence: { actual: 1, contributingIds: ['report:1'] }
	});
});

test('First Profit opening guidance walks first-result into dated result evidence', async ({
	page
}) => {
	// HPA-284 browser proof for the ranked opening loop: truthful briefing
	// wording, the day-1 first-result card, and dated result evidence after the
	// first advance. HPA-1199 review follow-up: the first selling day leaves a
	// cycle-risk alert but no empty/below-threshold shelf, so the card must not
	// issue empty-shelf restock instructions.
	//
	// The walk plays a full challenge day plus two keyboard-reachability
	// walks and modal round trips on the official seed. Measured on the CI VM
	// (ARM, headless): setup through the day-1 guidance card alone is
	// ~40-70s and each Tab/evaluate roundtrip ~1-4s, so the scenario cannot
	// fit the default 60s budget; test.slow() (3x) is per-test only.
	test.slow();
	await page.goto('/');
	await openChallengeCatalog(page);
	const firstProfitCard = challengeCard(page, 'First Profit');
	await expect(firstProfitCard).toContainText(
		'Finish with cumulative net income above zero, backed by three consecutive positive-income reports. Cash below zero fails the run.'
	);
	await expect(firstProfitCard).toContainText(
		'Inspect completed results and current warnings for evidence — on the official seed, tuning price and service above the do-nothing baseline is what earns gold.'
	);
	await expect(firstProfitCard).toContainText('Earn cumulative net income');
	await expect(firstProfitCard).toContainText('Maintain a positive income streak');

	await firstProfitCard.getByRole('button', { name: 'Start First Profit', exact: true }).click();
	await pauseActiveSimulation(page);
	await expectChallengeReady(page, { day: 1, eligibility: 'Ranked' });

	await challengeStatus(page).getByRole('button', { name: 'Show objective details' }).click();
	const objectiveDetails = page.locator('#scenario-objective-panel');
	await expect(objectiveDetails).toContainText('Avoid negative cash');

	const guidance = page.getByTestId('opening-guidance');
	await expect(guidance).toContainText('Complete a day to create your first evidence.');
	// Ranked First Profit offers no dismiss.
	await expect(guidance.getByTestId('opening-guidance-dismiss')).toHaveCount(0);
	// The card never steals focus when it appears.
	expect(await guidance.evaluate((card) => card.contains(document.activeElement))).toBe(false);

	// The action is keyboard reachable (Tab walk) and, with the card rendered
	// in flow clear of every fixed chrome band, activatable by a plain center
	// mouse click.
	const dayOneAction = guidance.getByTestId('opening-guidance-action');
	// Forward walks reach the card in a couple of presses from ambient focus;
	// backward walks must cycle the whole document (~21 presses, ~90s here).
	await tabWalkToFocused(page, dayOneAction, 'forward');
	await dayOneAction.click();

	// The day-1 action opens the existing Dashboard, which has no completed
	// result yet, so it shows its empty state instead of a dated summary.
	const dayOneDashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(dayOneDashboard.getByTestId('daily-result-empty')).toBeVisible();
	await dayOneDashboard.getByRole('button', { name: /close dashboard/i }).click();

	await advanceChallengeDay(page);

	// The first advance creates a real report and a risk-only stock alert: a
	// shelf may run dry before the next check, but it is not yet empty or below
	// threshold. The opening card therefore stays on result evidence rather
	// than telling the player to restock a shelf that is not short.
	await expect(guidance).not.toContainText(
		'A shelf is short on stock — restock it to keep selling.'
	);
	await expect(guidance.getByTestId('opening-guidance-dismiss')).toHaveCount(0);

	await expect(guidance).toContainText('Inspect the latest completed result on the Dashboard.');
	// Keyboard reachable again on the evidence card; the action opens via a
	// plain mouse click with the objective panel still expanded (the panel can
	// only cover the card's copy area — the action row stays below it).
	const evidenceAction = guidance.getByTestId('opening-guidance-action');
	await tabWalkToFocused(page, evidenceAction, 'forward');
	await evidenceAction.click();
	const evidenceDashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(evidenceDashboard.getByTestId('daily-result-day')).toHaveText(
		'Day 1 completed result'
	);
});

async function expectOwnsHitTarget(control: Locator): Promise<void> {
	expect(
		await control.evaluate((el) => {
			const box = el.getBoundingClientRect();
			const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
			return el === hit || (hit !== null && el.contains(hit));
		})
	).toBe(true);
}

// The strip's scroll container clips content that overflows horizontally; a
// scrollWidth past the client width means the rows no longer fit the band.
async function expectNoHorizontalOverflow(region: Locator): Promise<void> {
	const widths = await region.evaluate((el) => ({
		scrollWidth: el.scrollWidth,
		clientWidth: el.clientWidth
	}));
	expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth);
}

async function expectGuidanceControlOwned(
	guidance: Locator,
	testId: 'opening-guidance-action' | 'opening-guidance-dismiss'
): Promise<void> {
	await expectOwnsHitTarget(guidance.getByTestId(testId));
}

// Keyboard-walk focus onto `control` via Tab (or Shift+Tab backward) — proves
// the control sits in the tab order without pinning how many focusable
// elements precede it. Backward walks reach late-DOM controls (the guidance
// card, which only the control desk follows) in a handful of presses and stay
// robust as earlier buttons are added.
async function tabWalkToFocused(
	page: Page,
	control: Locator,
	direction: 'forward' | 'backward' = 'forward'
): Promise<void> {
	await control.scrollIntoViewIfNeeded();
	for (let attempt = 0; attempt < 80; attempt++) {
		if (await control.evaluate((el) => el === document.activeElement)) return;
		await page.keyboard.press(direction === 'backward' ? 'Shift+Tab' : 'Tab');
	}
	await expect(control).toBeFocused();
}

test('opening guidance stays mouse-usable on phone-sized viewports', async ({ page }) => {
	// HPA-284 mobile proof: the card anchors in flow above the bottom-bar
	// control desk, so with the scenario strip collapsed the action button
	// receives the hit at its own center and a plain click opens the
	// Dashboard, and the reserved canvas band keeps map tiles selectable
	// beside the card. At 390×844 the reserved band fully clears the card;
	// below ~800px of height the renderer's 520px canvas clamp spans the
	// card band instead, so the short legs (375×667, 320×568) pin that the
	// card's stacking — not the band — keeps it visible and mouse-reachable.
	await page.setViewportSize({ width: 390, height: 844 });

	// Sandbox leg first: the reserved canvas band ends above the card, so a
	// tile click beside the card still selects the tile instead of landing on
	// guidance chrome.
	await installSandboxAutoSave(page, createNewGame('convenience', 1));
	const sandboxGuidance = page.getByTestId('opening-guidance');
	await expect(sandboxGuidance).toContainText('Complete a day to create your first evidence.');
	const canvas = activeMapCanvas(page);
	const canvasBox = await canvas.boundingBox();
	const cardBox = await sandboxGuidance.boundingBox();
	if (!canvasBox || !cardBox) throw new Error('Map canvas or guidance card has no bounding box');
	// The band is measured from the card itself, so the canvas bottom and the
	// card top are the same edge; allow a pixel of sub-pixel rounding.
	expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(cardBox.y + 1);
	await clickMapTile(page, 1, 6);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();

	// Short phones, sandbox legs: the canvas clamp pins the canvas at 520px
	// across the card's band, so the card stays visible and its controls own
	// their hit points by stacking, and a tile above the card still selects
	// through the map. (These run before the challenge legs below because a
	// persisted scenario run would otherwise resume instead of the sandbox.)
	await page.setViewportSize({ width: 375, height: 667 });
	await installSandboxAutoSave(page, createNewGame('convenience', 1));
	const shortGuidance = page.getByTestId('opening-guidance');
	await expect(shortGuidance).toBeVisible();
	const shortCanvasBox = await activeMapCanvas(page).boundingBox();
	if (!shortCanvasBox) throw new Error('Map canvas has no bounding box');
	expect(shortCanvasBox.y + shortCanvasBox.height).toBe(520);
	await expectGuidanceControlOwned(shortGuidance, 'opening-guidance-action');
	await expectGuidanceControlOwned(shortGuidance, 'opening-guidance-dismiss');

	// World view on the same short phone: the node list spans the card band,
	// so only the card's own stacking keeps its controls hit-testable.
	await openMapMenuItem(page, /world map/i);
	await expect(page.getByRole('region', { name: 'World map' })).toBeVisible();
	await expect(shortGuidance).toBeVisible();
	await expectGuidanceControlOwned(shortGuidance, 'opening-guidance-action');
	await expectGuidanceControlOwned(shortGuidance, 'opening-guidance-dismiss');
	await openMapMenuItem(page, /retail city map/i);

	await clickMapTile(page, 1, 6);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();

	// Smallest common phone: same stacking guarantee at 320×568.
	await page.setViewportSize({ width: 320, height: 568 });
	await installSandboxAutoSave(page, createNewGame('convenience', 1));
	const smallestGuidance = page.getByTestId('opening-guidance');
	await expect(smallestGuidance).toBeVisible();
	await expectGuidanceControlOwned(smallestGuidance, 'opening-guidance-action');
	await expectGuidanceControlOwned(smallestGuidance, 'opening-guidance-dismiss');

	// Ranked First Profit: with the scenario strip collapsed it ends below the
	// action row's top edge, so the button — not the strip — owns the click.
	await page.goto('/');
	await openChallengeCatalog(page);
	await challengeCard(page, 'First Profit')
		.getByRole('button', { name: 'Start First Profit', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expectChallengeReady(page, { day: 1, eligibility: 'Ranked' });

	const guidance = page.getByTestId('opening-guidance');
	await expect(guidance).toContainText('Complete a day to create your first evidence.');
	// Regression: the fixed mobile plaque sat under the collapsed scenario
	// strip, so elementFromPoint at the action button's center returned the
	// strip's DIV.
	const action = guidance.getByTestId('opening-guidance-action');
	const stripBox = await page.locator('.scenario-progress').boundingBox();
	const actionBox = await action.boundingBox();
	if (!stripBox || !actionBox) throw new Error('Scenario strip or action button has no box');
	expect(stripBox.y + stripBox.height).toBeLessThan(actionBox.y);
	await expectGuidanceControlOwned(guidance, 'opening-guidance-action');
	await action.click();
	const dashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(dashboard.getByTestId('daily-result-empty')).toBeVisible();

	// Short phone, challenge leg: the collapsed strip stays clear of the
	// action row, the action owns its hit point, and a plain click opens the
	// Dashboard at 375×667. Drop the run persisted by the 844 leg so the
	// catalog offers a fresh First Profit start.
	await page.setViewportSize({ width: 375, height: 667 });
	await page.evaluate((key) => window.localStorage.removeItem(key), BROWSER_SCENARIO_STORAGE_KEY);
	await page.goto('/');
	await openChallengeCatalog(page);
	await challengeCard(page, 'First Profit')
		.getByRole('button', { name: 'Start First Profit', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expectChallengeReady(page, { day: 1, eligibility: 'Ranked' });

	const shortChallengeGuidance = page.getByTestId('opening-guidance');
	await expect(shortChallengeGuidance).toContainText(
		'Complete a day to create your first evidence.'
	);
	const shortStripBox = await page.locator('.scenario-progress').boundingBox();
	const shortActionBox = await shortChallengeGuidance
		.getByTestId('opening-guidance-action')
		.boundingBox();
	if (!shortStripBox || !shortActionBox)
		throw new Error('Scenario strip or action button has no box');
	expect(shortStripBox.y + shortStripBox.height).toBeLessThan(shortActionBox.y);

	// Expanded objectives at 375×667: the capped panel must end above the
	// card — the action keeps owning its hit point while the objective list
	// stays scrollable inside the reduced max-height.
	await challengeStatus(page).getByRole('button', { name: 'Show objective details' }).click();
	await expect(page.locator('#scenario-objective-panel')).toContainText('Avoid negative cash');
	const expandedStripBox = await page.locator('.scenario-progress').boundingBox();
	const expandedActionBox = await shortChallengeGuidance
		.getByTestId('opening-guidance-action')
		.boundingBox();
	if (!expandedStripBox || !expandedActionBox)
		throw new Error('Expanded panel or action button has no box');
	expect(expandedStripBox.y + expandedStripBox.height).toBeLessThan(expandedActionBox.y);
	await expectGuidanceControlOwned(shortChallengeGuidance, 'opening-guidance-action');
	await shortChallengeGuidance.getByTestId('opening-guidance-action').click();
	const shortDashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(shortDashboard.getByTestId('daily-result-empty')).toBeVisible();
	await shortDashboard.getByRole('button', { name: /close dashboard/i }).click();

	// Same expanded-objective guarantee at 320×568. Drop the persisted run so
	// the catalog offers a fresh First Profit start on the smaller phone.
	await page.setViewportSize({ width: 320, height: 568 });
	await page.evaluate((key) => window.localStorage.removeItem(key), BROWSER_SCENARIO_STORAGE_KEY);
	await page.goto('/');
	await openChallengeCatalog(page);
	await challengeCard(page, 'First Profit')
		.getByRole('button', { name: 'Start First Profit', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expectChallengeReady(page, { day: 1, eligibility: 'Ranked' });

	const smallestChallengeGuidance = page.getByTestId('opening-guidance');
	await expect(smallestChallengeGuidance).toContainText(
		'Complete a day to create your first evidence.'
	);
	await challengeStatus(page).getByRole('button', { name: 'Show objective details' }).click();
	await expect(page.locator('#scenario-objective-panel')).toContainText('Avoid negative cash');
	const smallestStripBox = await page.locator('.scenario-progress').boundingBox();
	const smallestActionBox = await smallestChallengeGuidance
		.getByTestId('opening-guidance-action')
		.boundingBox();
	if (!smallestStripBox || !smallestActionBox)
		throw new Error('Expanded panel or action button has no box');
	expect(smallestStripBox.y + smallestStripBox.height).toBeLessThan(smallestActionBox.y);
	await expectGuidanceControlOwned(smallestChallengeGuidance, 'opening-guidance-action');
});

test('opening guidance stays clear of the time cluster on narrow desktop windows', async ({
	page
}) => {
	// HPA-284 review: at half-laptop width (683px) the centered play/speed
	// cluster overlapped the in-flow card — clicking the action resumed the
	// simulation instead — and at ≤1024px it hid the bottom line of the card's
	// copy. Short desktop windows (the Tauri shell's 640px minimum) also
	// clipped the canvas under the renderer's 520px floor because the old
	// hardcoded band had no minimum. The card now sits above the cluster, and
	// the measured band keeps a 520px canvas floor with the card stacking
	// over it when the floor binds.
	await installSandboxAutoSave(page, createNewGame('convenience', 1));
	const guidance = page.getByTestId('opening-guidance');
	await expect(guidance).toContainText('Complete a day to create your first evidence.');

	await page.setViewportSize({ width: 683, height: 720 });
	await expectGuidanceControlOwned(guidance, 'opening-guidance-action');
	await expectGuidanceControlOwned(guidance, 'opening-guidance-dismiss');
	// The card ends above the time cluster's top edge, so no cluster pixels
	// paint over the card's copy or action row.
	const clusterBox = await page.locator('.control-desk .time').boundingBox();
	const cardBox = await guidance.boundingBox();
	if (!clusterBox || !cardBox) throw new Error('Time cluster or guidance card has no box');
	expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(clusterBox.y);
	// The reproduced bug: the click opened the Dashboard, not pause/resume.
	await guidance.getByTestId('opening-guidance-action').click();
	const dashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(dashboard.getByTestId('daily-result-empty')).toBeVisible();
	await dashboard.getByRole('button', { name: /close dashboard/i }).click();

	// Tauri's 640px minimum window: the canvas keeps its 520px floor (nothing
	// clipped) and the card stacks above the canvas while staying clickable.
	await page.setViewportSize({ width: 683, height: 640 });
	const shortCanvasBox = await activeMapCanvas(page).boundingBox();
	if (!shortCanvasBox) throw new Error('Map canvas has no bounding box');
	expect(Math.round(shortCanvasBox.height)).toBe(520);
	expect(
		await guidance.evaluate(
			(card) =>
				card.scrollHeight <= card.clientHeight + 1 && card.scrollWidth <= card.clientWidth + 1
		)
	).toBe(true);
	await expectGuidanceControlOwned(guidance, 'opening-guidance-action');
	await expectGuidanceControlOwned(guidance, 'opening-guidance-dismiss');
});

test('sandbox opening guidance reaches stock recovery and re-arms on load', async ({ page }) => {
	test.setTimeout(90_000);
	// Convenience seed 1 mirrors the openingGuidance.spec.ts walk: day 2 is
	// risk-only, then day 3 opens the real stock-recovery period.
	await installSandboxAutoSave(page, createNewGame('convenience', 1));
	const guidance = page.getByTestId('opening-guidance');
	await expect(guidance).toContainText('Complete a day to create your first evidence.');

	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, 2);
	await expect(guidance).toContainText('Inspect the latest completed result on the Dashboard.');

	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, 3);

	// The card selects stock-recovery once a shelf is genuinely short.
	await expect(guidance).toContainText('A shelf is short on stock — restock it to keep selling.');
	expect(await guidance.evaluate((card) => card.contains(document.activeElement))).toBe(false);

	// Both buttons are keyboard reachable (Tab walk); the action is activated
	// by a real mouse click — the card is an in-flow strip the map canvas does
	// not overlay, so the click lands on the button itself.
	const action = guidance.getByTestId('opening-guidance-action');
	const dismiss = guidance.getByTestId('opening-guidance-dismiss');
	await tabWalkToFocused(page, dismiss, 'backward');
	await tabWalkToFocused(page, action, 'backward');
	await action.click();

	// The action reuses the HPA-293 live destination: store detail straight to
	// the stock tab with the affected product row focused.
	const storeModal = page.locator('[role="dialog"][aria-modal="true"]');
	await expect(storeModal).toBeVisible();
	await expect(storeModal.getByRole('tab', { name: /stock/i })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	const primaryRow = storeModal.getByTestId('store-product-row-bottled-water');
	await expect(primaryRow).toBeFocused();
	await expect(storeModal.getByRole('table', { name: /store #1 stock/i })).toBeVisible();
	await storeModal.getByRole('button', { name: /close store details/i }).click();
	// The deep link also selects the store's tile, so close the tile inspector
	// it leaves open before interacting with the card again.
	await page.getByRole('button', { name: /close tile inspector/i }).click();

	// The card does not overlay or intercept normal controls: every control-desk
	// button still owns its hit target, and a dock launch works while the card
	// is visible.
	const dockButtons = page.locator('.control-desk .dock button:visible');
	const dockButtonCount = await dockButtons.count();
	expect(dockButtonCount).toBeGreaterThan(0);
	for (let index = 0; index < dockButtonCount; index++) {
		await expectOwnsHitTarget(dockButtons.nth(index));
	}
	await openManagementPanel(page, /dashboard/i);
	await page
		.getByRole('dialog', { name: /dashboard/i })
		.getByRole('button', { name: /close dashboard/i })
		.click();
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);

	// Placement regression: arming a build while the card is visible moves the
	// status plaque into the slot above the measured card instead of painting
	// its opaque plaque over the card's reason text.
	await chooseRetailBuildTool(page, /build boutique goods/i);
	const placementStatus = page.getByRole('status', { name: /placement status/i });
	await expect(placementStatus).toBeVisible();
	const cardBox = await guidance.boundingBox();
	const plaqueBox = await placementStatus.boundingBox();
	if (!cardBox || !plaqueBox)
		throw new Error('Guidance card or placement plaque has no bounding box');
	expect(plaqueBox.y + plaqueBox.height).toBeLessThanOrEqual(cardBox.y);
	await expectGuidanceControlOwned(guidance, 'opening-guidance-action');
	await placementStatus.getByRole('button', { name: /^cancel$/i }).click();
	await expect(placementStatus).toHaveCount(0);
	await expect(activeMapCanvas(page)).toHaveAttribute('data-placement-preview-mode', 'inactive');

	// Dismissal is session-only: the card hides and stays hidden through the
	// next advance, even though day 4 is still inside the stock window.
	await dismiss.click();
	await expect(page.getByTestId('opening-guidance')).toHaveCount(0);

	// With the card gone the reserved band is released: the map canvas
	// reclaims the full viewport height instead of staying clipped above the
	// empty strip.
	await expect
		.poll(() =>
			activeMapCanvas(page).evaluate((element: HTMLCanvasElement) => ({
				width: element.width,
				height: element.height
			}))
		)
		.toEqual({ width: 1280 - 96, height: 720 });

	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, 4);
	await expect(page.getByTestId('opening-guidance')).toHaveCount(0);

	// A successful autosave load re-arms the guidance for the still-open window.
	await openSaves(page);
	const savesDialog = page.getByRole('dialog', { name: /saves/i });
	await savesDialog.getByRole('button', { name: /^resume$/i }).click();
	await savesDialog.getByRole('button', { name: /^close$/i }).click();
	const rearmed = page.getByTestId('opening-guidance');
	await expect(rearmed).toBeVisible();
	await expect(rearmed).toContainText('A shelf is short on stock — restock it to keep selling.');

	// The card copy wraps at the existing narrow viewport instead of clipping.
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(rearmed).toBeVisible();
	expect(await rearmed.evaluate((card) => card.scrollWidth <= card.clientWidth + 1)).toBe(true);
});

test('challenge returns to sandbox and resumes its isolated run from the catalog', async ({
	page
}) => {
	await page.goto('/');
	await startFirstProfitChallenge(page);
	await advanceChallengeDay(page);
	await expect(challengeStatus(page)).toContainText('Day 2 of 14');

	const menu = await openChallengeMenu(page);
	await menu.getByRole('button', { name: 'Return to sandbox', exact: true }).click();
	await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'sandbox');
	await expect(activeMapCanvas(page)).toHaveAttribute('data-store-sprite-count', '0');

	await resumeFirstProfitChallenge(page, { day: 2, eligibility: 'Ranked' });
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.activeRunsByScenarioId['first-profit']?.game).toMatchObject({ day: 2 });
});

test('scenario hire dispatches through the permission gate and persists the assignment', async ({
	page
}) => {
	// Measured: one full map boot (13-40s, task-15 boot probe) plus ~10
	// panel/command round trips with codec read-backs exceeds the global 60s
	// budget even on a quiet run of this VM; test.slow() triples it (180s)
	// without touching the global timeout (same precedent as the First
	// Profit guidance walk).
	test.slow();
	// Browser-level scenario-mode hire (First Profit, official seed): the
	// command gate admits unassignStaff + hireStaff, the hire lands on the
	// store short the role (assignment rule), and the saved scenario run —
	// read back through the scenario codec the app decodes with — carries the
	// assignment. Also pins the scenario-strip stacking fix at 1440, 800 and
	// the 601px narrow-desktop floor: with an inspector overlay open (z 10
	// above the strip's z 9), the expanded strip never overflows horizontally,
	// and its controls keep their hit targets wherever the guarded inset
	// keeps the strip beside the overlay (1440/800), with the overlay's Close
	// always reachable.
	await page.setViewportSize({ width: 1440, height: 1080 });
	await page.goto('/');
	await startFirstProfitChallenge(page);

	// The scenario strip only renders in an active run; its title starts
	// right of the dock column, its toggle sits at the far right end.
	const strip = challengeStatus(page);
	await expect(strip.locator('strong')).toContainText('First Profit');
	await expect(strip.getByRole('button', { name: 'Show objective details' })).toBeVisible();

	// Founding store tile (harbor-city-29-35): open the tile inspector, with
	// the same click-retry discipline as the walk. The retry loop and the
	// post-loop assert both require the EXPECTED tile heading: a stray
	// selection that still opened an inspector must fail, not pass.
	const foundingTile = { x: 29, y: 35 };
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	// Store tiles head with the store name; the eyebrow paragraph carries the
	// tile coordinates — both together prove the EXPECTED tile (a plain tile
	// would head 'Tile 29, 35', another store 'Store #N').
	const assertFoundingStoreInspector = async () => {
		await expect(inspector.getByRole('heading', { name: 'Store #1' })).toBeVisible();
		await expect(inspector.locator('header').getByText(/\(29, 35\)/)).toBeVisible();
	};
	const openFoundingTileInspector = async () => {
		for (let attempt = 0; attempt < 3; attempt += 1) {
			await settleMapCamera(page);
			await clickMapTile(page, foundingTile.x, foundingTile.y);
			try {
				await expect(inspector).toBeVisible({ timeout: 500 });
				await assertFoundingStoreInspector();
				return;
			} catch {
				// Retry the canvas click.
			}
		}
		// After the loop the EXPECTED tile inspector must be open — a stray
		// selection that still opened an inspector fails here, not at the
		// upgrade/hire steps.
		await assertFoundingStoreInspector();
	};
	await openFoundingTileInspector();
	const inspectorClose = page.getByRole('button', { name: /close tile inspector/i });
	const objectiveToggle = strip.getByRole('button', { name: /objective details/i });
	const objectivePanel = page.locator('#scenario-objective-panel');
	// The dock column covers the strip's left edge, i.e. the title's START —
	// its center can sit past the dock edge, so measure the first characters.
	const assertTitleStartOwned = async () => {
		expect(
			await strip.locator('strong').evaluate((el) => {
				const box = el.getBoundingClientRect();
				const hit = document.elementFromPoint(box.x + 2, box.y + box.height / 2);
				return el === hit || (hit !== null && el.contains(hit));
			})
		).toBe(true);
	};
	// Where the guarded inset keeps the strip beside the overlay, the strip's
	// title start and details toggle AND the inspector's Close all own their
	// hit targets.
	const assertSideBySideHitTargets = async () => {
		await assertTitleStartOwned();
		await expectOwnsHitTarget(objectiveToggle);
		await expectOwnsHitTarget(inspectorClose);
	};
	// The expanded objective rows are the widest strip content: with the
	// details open the strip must not overflow horizontally while the
	// inspector overlay covers the band. The tile selection survives viewport
	// resizes, so the inspector opened here stays open through the
	// narrow-desktop pins — at 601px the fallback puts both the toggle and the
	// founding tile's click point under the overlay, so neither can be
	// re-clicked there.
	await expectOwnsHitTarget(inspectorClose);
	await objectiveToggle.click();
	await expect(objectivePanel).toBeVisible();
	await expectNoHorizontalOverflow(page.locator('.scenario-progress'));
	await assertSideBySideHitTargets();

	// Narrow-desktop pins with the inspector open and the details expanded.
	// 800px keeps the guarded inset's side-by-side geometry (276px band, all
	// three controls clear); 601px — the narrow-desktop floor — falls back to
	// the base geometry (the band between dock and overlay would be ~95px, an
	// overflowing sliver): the strip keeps ≥15rem, wraps without horizontal
	// overflow, and the title start and the inspector's Close keep their hit
	// targets; the details toggle passes under the overlay until the
	// inspector closes.
	for (const [width, height] of [
		[800, 900],
		[601, 900]
	] as const) {
		await page.setViewportSize({ width, height });
		await expectNoHorizontalOverflow(page.locator('.scenario-progress'));
		if (width === 800) {
			await assertSideBySideHitTargets();
		} else {
			await assertTitleStartOwned();
			await expectOwnsHitTarget(inspectorClose);
		}
	}
	await page.setViewportSize({ width: 1440, height: 1080 });
	await objectiveToggle.click();
	await expect(objectivePanel).toHaveCount(0);
	await inspectorClose.click();
	await expect(inspector).toHaveCount(0);

	// Free one general slot on the founding store, then hire a general: the
	// dispatch must follow the assignment rule and persist in the run.
	const storeId = (await readActiveScenarioRun(page, 'first-profit')).game.stores[0]!.id;
	const staffDialog = await openManagementPanel(page, /staff/i);
	const storeStaffing = staffDialog.getByRole('region', { name: 'Store staffing' });
	// Compact staff panel: the per-member roster sits behind the store card's
	// collapsed details — expand Store #1 like a player would.
	const storeCard = storeStaffing
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: 'Store #1' }) });
	await expect(storeCard).toBeVisible();
	await storeCard.locator('summary').click();
	const unassignButton = storeStaffing
		.getByRole('button', { name: /^Unassign .+, General staff .+ from Store #1$/ })
		.first();
	const unassignLabel = (await unassignButton.getAttribute('aria-label')) ?? '';
	const memberName = unassignLabel.replace(/^Unassign /, '').replace(/, General staff .*$/, '');
	expect(memberName).not.toBe('');
	await unassignButton.click();
	// NOTE: `found?.assignedStoreId ?? fallback` would swallow the unassigned
	// null (?? replaces null with the fallback), so find/not-found is decided
	// on the member, not the assignment.
	const assignedStoreOf = async (name: string) => {
		const run = await readActiveScenarioRun(page, 'first-profit');
		const member = run.game.staff.find((entry) => entry.name === name);
		return member ? member.assignedStoreId : `not-in-roster:${name}`;
	};
	await expect.poll(() => assignedStoreOf(memberName)).toBe(null);

	const candidatesSection = staffDialog.getByRole('region', { name: 'Candidates' });
	const generalCandidate = candidatesSection
		.locator('article')
		.filter({ has: page.getByText('General', { exact: true }) })
		.first();
	await expect(generalCandidate).toBeVisible();
	const candidateName = (
		await generalCandidate.getByRole('heading', { level: 4 }).innerText()
	).trim();
	await generalCandidate
		.getByRole('button', { name: new RegExp(`^Hire ${escapeRegExp(candidateName)},`) })
		.click();
	// The saved scenario run (codec-validated read-back) carries the
	// assignment: permission-gated hireStaff dispatch works in scenario mode.
	await expect.poll(() => assignedStoreOf(candidateName)).toBe(storeId);
	const hired = (await readActiveScenarioRun(page, 'first-profit')).game.staff.find(
		(member) => member.name === candidateName
	);
	expect(hired?.role).toBe('general');
	expect(hired?.assignedStoreId).toBe(storeId);
	await staffDialog.getByRole('button', { name: 'Close Staff', exact: true }).click();
});

test('challenge completes the deterministic reference run and persists its ranked best', async ({
	page
}) => {
	const activeRun = advanceActiveChallengeToDay(firstProfitReferenceRun(), 3);
	await installChallengeSnapshot(page, challengeSnapshot({ activeRun }));
	await resumeFirstProfitChallenge(page, { day: 3, eligibility: 'Ranked' });

	await advanceChallengeDay(page);

	const results = page.getByRole('dialog', { name: 'Challenge results' });
	await expect(results).toBeVisible();
	await expect(results.getByRole('heading', { name: 'Challenge completed' })).toBeVisible();
	await expect(results).toContainText('Gold · 862 points');
	await expect(results).toContainText('New best recorded');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-result', 'completed');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-best-updated', 'true');
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.activeRunsByScenarioId['first-profit']).toBeUndefined();
	expect(snapshot.bestResultsByDefinitionKey['first-profit@1']?.result).toMatchObject({
		outcome: 'completed',
		eligibility: 'ranked',
		score: 862,
		medal: 'gold'
	});
});

test('challenge completes Two-City Supply Run through the scenario logistics panel', async ({
	page
}) => {
	await page.goto('/');
	await openChallengeCatalog(page);
	await challengeCard(page, 'Two-City Supply Run')
		.getByRole('button', { name: 'Start Two-City Supply Run', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'scenario');
	await expect(challengeStatus(page)).toContainText('Two-City Supply Run · Ranked');
	await expect(challengeStatus(page)).toContainText('Day 1 of 21');

	const panel = await openManagementPanel(page, /logistics/i);
	await panel.getByTestId('route-editor-toggle').click();
	const form = panel.locator('#logistics-route-form');
	await expect(form).toBeVisible();
	// Scenario mode derives route rates from the canonical city-pair quote:
	// the lead-time and cost inputs are read-only displays.
	await expect(form.getByLabel('Lead time (days)')).toHaveAttribute('aria-readonly', 'true');
	await expect(form.getByLabel('Transport cost per unit')).toHaveAttribute('aria-readonly', 'true');
	await panel.getByLabel('Origin city').nth(1).selectOption('industry-city');
	await panel.getByLabel('Destination city').nth(1).selectOption('breadbasket-basin');
	await panel.getByLabel('Material').nth(1).selectOption('water');
	await panel.getByLabel('Capacity per dispatch').fill('120');
	await panel.getByRole('button', { name: /create route/i }).click();
	await expect(panel.getByRole('status')).toContainText(/route created/i);
	await panel.getByRole('button', { name: /close logistics/i }).click();

	// World-view strip pin (fix round 3): the world map hides the dock, so the
	// strip's inspector-open guard must use the REAL available width and end
	// the strip at the route inspector's left edge — the dock-based fallback
	// put 44px of strip under the overlay at 720px although 292px were clear.
	// Selecting the route on the world map opens the world logistics route
	// inspector, and the selection survives the viewport resize, so the
	// inspector stays open through the pin.
	await openMapMenuItem(page, /world map/i);
	const worldRouteButton = page.getByRole('button', {
		name: /industry city to breadbasket basin/i
	});
	await worldRouteButton.focus();
	await worldRouteButton.press('Enter');
	const worldRouteInspector = page.getByRole('dialog', { name: /logistics route inspector/i });
	await expect(worldRouteInspector).toBeVisible();
	await page.setViewportSize({ width: 720, height: 900 });
	const worldRects = await page.evaluate(() => {
		const strip = document.querySelector('.scenario-progress')?.getBoundingClientRect();
		const overlay = document.querySelector('.inspector-overlay')?.getBoundingClientRect();
		return { stripRight: strip?.right ?? null, overlayLeft: overlay?.left ?? null };
	});
	expect(worldRects.stripRight).not.toBeNull();
	expect(worldRects.overlayLeft).not.toBeNull();
	expect(worldRects.stripRight!).toBeLessThanOrEqual(worldRects.overlayLeft! + 0.5);
	expect(
		await challengeStatus(page)
			.locator('strong')
			.evaluate((el) => {
				const box = el.getBoundingClientRect();
				const hit = document.elementFromPoint(box.x + 2, box.y + box.height / 2);
				return el === hit || (hit !== null && el.contains(hit));
			})
	).toBe(true);
	await expectOwnsHitTarget(worldRouteInspector.getByRole('button', { name: /close/i }));
	await page.setViewportSize({ width: 1280, height: 720 });
	await worldRouteInspector.getByRole('button', { name: /close/i }).click();
	await expect(worldRouteInspector).toHaveCount(0);
	// The time cluster only renders on a city map, so the advance legs below
	// need the retail view back (house pattern from the event-modifier walk).
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();

	await advanceChallengeDay(page);
	await advanceChallengeDay(page);
	await advanceChallengeDay(page);
	await advanceChallengeDay(page);

	const results = page.getByRole('dialog', { name: 'Challenge results' });
	await expect(results).toBeVisible();
	await expect(results.getByRole('heading', { name: 'Challenge completed' })).toBeVisible();
	await expect(results).toContainText('Gold · 960 points');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-result', 'completed');
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.activeRunsByScenarioId['two-city-supply-run']).toBeUndefined();
	expect(snapshot.bestResultsByDefinitionKey['two-city-supply-run@1']?.result).toMatchObject({
		outcome: 'completed',
		eligibility: 'ranked',
		score: 960,
		medal: 'gold'
	});
});

test('challenge fails at the deadline and shows objective evidence', async ({ page }) => {
	const activeRun = advanceActiveChallengeToDay(startChallengeRun('local-lifeline'), 20);
	await installChallengeSnapshot(page, challengeSnapshot({ activeRun }));
	await openChallengeCatalog(page);
	await challengeCard(page, 'Local Lifeline')
		.getByRole('button', { name: 'Resume Local Lifeline', exact: true })
		.click();
	await expect(challengeStatus(page)).toContainText('Day 20 of 21');

	await advanceChallengeDay(page);

	const results = page.getByRole('dialog', { name: 'Challenge results' });
	await expect(results.getByRole('heading', { name: 'Challenge failed' })).toBeVisible();
	await expect(results).toContainText('Deadline triggered on day 21');
	await expect(results).toContainText('Supply local units');
	await expect(results).toContainText('Reach the local supply share');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-result', 'failed');
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.activeRunsByScenarioId['local-lifeline']).toBeUndefined();
	expect(snapshot.bestResultsByDefinitionKey['local-lifeline@1']).toBeUndefined();
});

test('challenge commits a non-day negative-cash decision before showing failure', async ({
	page
}) => {
	await installChallengeSnapshot(page, challengeSnapshot({ activeRun: negativeCashDecisionRun() }));
	await resumeFirstProfitChallenge(page, { day: 1, eligibility: 'Ranked' });
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toHaveCount(0);
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-result', '');

	const decisions = await openManagementPanel(page, 'Decisions');
	await decisions.getByRole('button', { name: /Bulk discount/ }).click();

	const results = page.getByRole('dialog', { name: 'Challenge results' });
	await expect(results.getByRole('heading', { name: 'Challenge failed' })).toBeVisible();
	await expect(results).toContainText('Avoid negative cash');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-command-pending', 'false');
	await expect(challengeRoot(page)).toHaveAttribute('data-scenario-result', 'failed');
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.activeRunsByScenarioId['first-profit']).toBeUndefined();
});

test('challenge restart restores the official seed and opening state', async ({ page }) => {
	const activeRun = advanceActiveChallengeToDay(startChallengeRun('first-profit'), 2);
	await installChallengeSnapshot(page, challengeSnapshot({ activeRun }));
	await resumeFirstProfitChallenge(page, { day: 2, eligibility: 'Ranked' });

	const menu = await openChallengeMenu(page);
	await menu.getByRole('button', { name: 'Restart challenge', exact: true }).click();

	await expectChallengeReady(page, { day: 1, eligibility: 'Ranked' });
	const snapshot = await readChallengeSnapshot(page);
	const restarted = snapshot.activeRunsByScenarioId['first-profit'];
	expect(restarted?.run.seed).toBe(280_001);
	expect(restarted?.game).toMatchObject({ day: 1, cash: 9_000, reports: [] });
});

test('challenge imports and completes an unranked seed without replacing the ranked best', async ({
	page
}) => {
	const rankedBest = terminalFirstProfitReferenceRun().result!;
	await installChallengeSnapshot(page, challengeSnapshot({ bestResult: rankedBest }));
	await openChallengeCatalog(page);
	const customSeed = 280_004;
	await page
		.getByLabel('Share code')
		.fill(encodeScenarioShareCode({ scenarioId: 'first-profit', version: 1 }, customSeed));
	await page.getByRole('button', { name: 'Import code', exact: true }).click();
	await expectChallengeReady(page, { day: 1, eligibility: 'Unranked' });

	const activeRun = advanceActiveChallengeToDay(firstProfitReferenceRun(customSeed), 3);
	await page.evaluate(({ key, serialized }) => window.localStorage.setItem(key, serialized), {
		key: BROWSER_SCENARIO_STORAGE_KEY,
		serialized: JSON.stringify(challengeSnapshot({ activeRun, bestResult: rankedBest }))
	});
	await page.reload();
	await resumeFirstProfitChallenge(page, { day: 3, eligibility: 'Unranked' });
	await advanceChallengeDay(page);

	const results = page.getByRole('dialog', { name: 'Challenge results' });
	await expect(results.getByRole('heading', { name: 'Challenge completed' })).toBeVisible();
	await expect(results).toContainText('Best unchanged');
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.bestResultsByDefinitionKey['first-profit@1']?.result).toEqual(rankedBest);
});

test('challenge reload clears transient failed, unranked, and non-best results without history', async ({
	page
}) => {
	const rankedBest = terminalFirstProfitReferenceRun().result!;

	await installChallengeSnapshot(page, challengeSnapshot({ activeRun: negativeCashDecisionRun() }));
	await resumeFirstProfitChallenge(page, { day: 1, eligibility: 'Ranked' });
	const decisions = await openManagementPanel(page, 'Decisions');
	await decisions.getByRole('button', { name: /Bulk discount/ }).click();
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toContainText(
		'Challenge failed'
	);
	await page.reload();
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toHaveCount(0);
	await openChallengeCatalog(page);
	await expect(challengeCard(page, 'First Profit')).not.toContainText('Challenge failed');
	await page.getByRole('button', { name: 'Close challenge catalog' }).click();

	const customRun = advanceActiveChallengeToDay(firstProfitReferenceRun(280_004), 3);
	await page.evaluate(({ key, serialized }) => window.localStorage.setItem(key, serialized), {
		key: BROWSER_SCENARIO_STORAGE_KEY,
		serialized: JSON.stringify(challengeSnapshot({ activeRun: customRun, bestResult: rankedBest }))
	});
	await page.reload();
	await resumeFirstProfitChallenge(page, { day: 3, eligibility: 'Unranked' });
	await advanceChallengeDay(page);
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toContainText(
		'Challenge completed'
	);
	await page.reload();
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toHaveCount(0);

	const nonBestRun = advanceActiveChallengeToDay(startChallengeRun('first-profit'), 3);
	await page.evaluate(({ key, serialized }) => window.localStorage.setItem(key, serialized), {
		key: BROWSER_SCENARIO_STORAGE_KEY,
		serialized: JSON.stringify(challengeSnapshot({ activeRun: nonBestRun, bestResult: rankedBest }))
	});
	await page.reload();
	await resumeFirstProfitChallenge(page, { day: 3, eligibility: 'Ranked' });
	await advanceChallengeDay(page);
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toContainText(
		'Best unchanged'
	);
	await page.reload();
	await expect(page.getByRole('dialog', { name: 'Challenge results' })).toHaveCount(0);
	await openChallengeCatalog(page);
	const card = challengeCard(page, 'First Profit');
	await expect(card).toContainText('Gold · 862 points');
	await expect(card).not.toContainText('682 points');
	await expect(card).not.toContainText('Unranked result');
	const snapshot = await readChallengeSnapshot(page);
	expect(snapshot.activeRunsByScenarioId['first-profit']).toBeUndefined();
	expect(Object.keys(snapshot.bestResultsByDefinitionKey)).toEqual(['first-profit@1']);
});

test('player can found a store from the city map and advance a day', async ({ page }) => {
	await page.goto('/');

	await expectMapToFillViewport(page);
	await expect(page.getByText(/harbor city/i)).toBeVisible();
	await expect(page.getByRole('button', { name: /select tile/i })).toHaveCount(0);
	const mapCanvas = await expectRetailMapReady(page);
	await expect(mapCanvas).toHaveAttribute('data-store-sprite-count', '0');
	await chooseRetailBuildTool(page, /build boutique goods/i);
	await clickCanvasTile(page, mapCanvas, 1, 6);
	await expect(page.getByRole('dialog', { name: /confirm store opening/i })).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);
	await expect(mapCanvas).toHaveAttribute('data-store-marker-mode', 'image');
	await expect(mapCanvas).toHaveAttribute('data-store-sprite-count', '1');

	await expect(page.getByRole('heading', { name: /scorecard/i })).toHaveCount(0);
	const dashboard = await openManagementPanel(page, /dashboard/i);
	const dashboardStatus = dashboard.getByRole('group', { name: /dashboard status/i });

	await expect(dashboard.getByRole('heading', { name: /scorecard/i })).toBeVisible();
	await expect(dashboardStatus.getByText(/^Day 1$/i)).toBeVisible();

	await dashboard.getByRole('button', { name: /close dashboard/i }).click();
	const policies = await openManagementPanel(page, /policies/i);
	await policies.getByLabel(/pricing/i).selectOption('premium');
	await policies.getByRole('button', { name: /close policies/i }).click();
	await advanceSimulationDay(page);
	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();

	await expect(reports.getByText('Operating cash flow', { exact: true })).toBeVisible();
});

test('city map renders terrain assets and blocks road and river placement', async ({ page }) => {
	await page.goto('/');

	await expectTerrainAssets(page);

	await clickMapTile(page, 28, 8);
	const roadDialog = page.getByRole('dialog', { name: /tile details/i });
	await expect(roadDialog).toBeVisible();
	await expect(roadDialog.getByText(/^Road$/i)).toBeVisible();
	await expect(roadDialog.getByRole('button', { name: /open .* here/i })).toHaveCount(0);
	await page.getByRole('button', { name: /close tile inspector/i }).click();

	await clickMapTile(page, 14, 7);
	const riverDialog = page.getByRole('dialog', { name: /tile details/i });
	await expect(riverDialog).toBeVisible();
	await expect(riverDialog.getByText(/^River$/i)).toBeVisible();
	await expect(riverDialog.getByRole('button', { name: /open .* here/i })).toHaveCount(0);
	await page.getByRole('button', { name: /close tile inspector/i }).click();

	const canvas = await expectRetailMapReady(page);
	await chooseRetailBuildTool(page, /build boutique goods/i);
	await clickCanvasTile(page, canvas, 28, 8);
	await expect(page.getByRole('status', { name: /placement status/i })).toContainText(
		/road location/i
	);
	await expect(canvas).toHaveAttribute('data-placement-preview-mode', 'active');
	await expect(canvas).toHaveAttribute('data-placement-invalid-tile-count', /^[1-9]\d*$/);
	await expect(page.getByRole('dialog', { name: /confirm store opening/i })).toHaveCount(0);
	const invalidRoadDialog = page.getByRole('dialog', { name: /tile details/i });
	await expect(invalidRoadDialog.getByRole('heading', { name: /tile 28, 8/i })).toBeVisible();
	await expect(invalidRoadDialog.getByText(/^Road$/i)).toBeVisible();
	await expect(invalidRoadDialog.getByRole('button', { name: /open .* here/i })).toHaveCount(0);
});

test('player can found a store from a narrow viewport', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 700 });
	await page.goto('/');

	await clickMapTile(page, 6, 6);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();
	await expectOverlayToCoverMap(page);
	await expect(page.getByRole('button', { name: /open .* here/i })).toHaveCount(0);
	await page.getByRole('button', { name: /close tile inspector/i }).click();
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);

	const mapCanvas = await expectRetailMapReady(page);
	await expect(mapCanvas).toHaveAttribute('data-store-sprite-count', '0');
	await chooseRetailBuildTool(page, /build boutique goods/i);
	await clickCanvasTile(page, mapCanvas, 6, 6);
	await expect(page.getByRole('dialog', { name: /confirm store opening/i })).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);

	await expect(mapCanvas).toHaveAttribute('data-store-marker-mode', 'image');
	await expect(mapCanvas).toHaveAttribute('data-store-sprite-count', '1');
	await expect(page.locator('[aria-label="Cash"]')).toContainText(/\$[0-9,]+/);
});

test('opening a store writes a map activity batch that names the new store', async ({ page }) => {
	await page.goto('/');
	const canvas = await expectRetailMapReady(page);
	const sequenceBeforeOpen = await readMapActivitySequence(canvas);

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	// The autosave holds the new store's id, so the batch is checked against saved state.
	await expect.poll(async () => (await readAutoSaveGame(page)).stores.length).toBe(1);
	const storeId = (await readAutoSaveGame(page)).stores[0]!.id;
	await expect.poll(() => readMapActivitySequence(canvas)).toBeGreaterThan(sequenceBeforeOpen);
	await expect(canvas).toHaveAttribute(
		'data-map-activity-target-ids',
		new RegExp(`(^|,)${escapeRegExp(storeId)}(,|$)`)
	);
});

test('reloading the autosave does not replay or re-issue a map activity batch', async ({
	page
}) => {
	await page.goto('/');
	const canvas = await expectRetailMapReady(page);
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});
	await expect.poll(() => readMapActivitySequence(canvas)).toBeGreaterThan(0);
	await expect.poll(async () => (await readAutoSaveGame(page)).stores.length).toBe(1);

	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();

	const reloadedCanvas = await expectRetailMapReady(page);
	// The restored store is drawn first, so any replayed batch would already be on the canvas.
	await expect(reloadedCanvas).toHaveAttribute('data-store-sprite-count', '1');
	await expect(reloadedCanvas).not.toHaveAttribute('data-map-activity-sequence');
	await expect(reloadedCanvas).not.toHaveAttribute('data-map-activity-target-ids');
});

test('financed store opening writes a map activity batch that names the new store', async ({
	page
}) => {
	const seeded = createNewGame('convenience', 20260917);
	const city = seeded.cities.find((candidate) => candidate.id === seeded.activeCityId)!;
	const tile = city.tiles.find((candidate) => {
		try {
			const opened = openStoreAtTile(
				{ ...seeded, cash: 1e9 },
				{ tileId: candidate.id, archetypeId: 'convenience' }
			);
			return opened.stores.length === seeded.stores.length + 1;
		} catch {
			return false;
		}
	});
	if (!tile) throw new Error('Seeded city has no tile that opens a convenience store');
	const cost = getExpansionSetupCost(tile, 'convenience');
	const shortCash = cost - 1_000;
	expect(getExpansionFinanceOffer({ ...seeded, cash: shortCash }, cost)).not.toBeNull();
	await installSandboxAutoSave(page, { ...seeded, cash: shortCash });

	const canvas = activeMapCanvas(page);
	const sequenceBeforeOpen = await readMapActivitySequence(canvas);
	const storeIdsBefore = (await readAutoSaveGame(page)).stores.map((store) => store.id);

	await chooseRetailBuildTool(page, /build convenience store/i);
	await clickCanvasTile(page, canvas, tile.x, tile.y);
	const review = page.getByRole('dialog', { name: 'Review financing' });
	await expect(review).toBeVisible();
	await expect(canvas).toHaveAttribute('data-map-paused', 'true');
	// The commit started by Confirm writes the batch while the review is still open.
	await review.getByRole('button', { name: 'Confirm financing', exact: true }).click();

	await expect
		.poll(async () => (await readAutoSaveGame(page)).stores.length)
		.toBe(storeIdsBefore.length + 1);
	const storeId = (await readAutoSaveGame(page)).stores.find(
		(store) => !storeIdsBefore.includes(store.id)
	)!.id;
	await expect.poll(() => readMapActivitySequence(canvas)).toBeGreaterThan(sequenceBeforeOpen);
	await expect(canvas).toHaveAttribute(
		'data-map-activity-target-ids',
		new RegExp(`(^|,)${escapeRegExp(storeId)}(,|$)`)
	);
});

async function expectOverlayToCoverMap(page: Page) {
	const canvas = activeMapCanvas(page);
	const overlay = page.getByRole('dialog', { name: /tile details/i });
	const [canvasBox, overlayBox] = await Promise.all([canvas.boundingBox(), overlay.boundingBox()]);

	if (!canvasBox || !overlayBox) {
		throw new Error('Map canvas or tile details overlay has no bounding box');
	}

	expect(overlayBox.y).toBeLessThan(canvasBox.y + canvasBox.height);
}

test('tile popup can be closed from the map', async ({ page }) => {
	await page.goto('/');

	await clickMapTile(page, 1, 6);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();

	await page.getByRole('button', { name: /close tile inspector/i }).click();
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);

	await clickMapTile(page, 1, 6);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();

	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);
});

test('management panels open from the map menu and close as overlays', async ({ page }) => {
	await page.goto('/');

	// The hamburger retains map-view shortcuts alongside the direct HUD buttons.
	await page.getByRole('button', { name: /^menu$/i }).click();
	await expect(page.getByRole('button', { name: /world map/i })).toBeEnabled();
	await expect(page.getByRole('button', { name: /retail city map/i })).toBeEnabled();
	await expect(page.getByRole('button', { name: /industry city map/i })).toBeEnabled();
	await page.getByRole('button', { name: /^menu$/i }).click();

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build boutique goods/i,
		expectedStoreCount: 1
	});

	const dashboard = await openManagementPanel(page, /dashboard/i);
	await dashboard.getByRole('button', { name: /close dashboard/i }).click();
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);

	await openManagementPanel(page, /reports/i);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: /reports/i })).toHaveCount(0);
});

test('daily result journey separates profit from cash across dashboard, reports, finance, and inspector', async ({
	page
}) => {
	const game = dailyResultsJourneyGame();
	const store = game.stores[0];
	if (!store) throw new Error('Daily results journey fixture has no starter store.');
	const resultView = buildDailyResultView(game.reports);
	if (!resultView?.comparison) {
		throw new Error('Daily results journey fixture needs a latest and previous report.');
	}
	const { latest, comparison } = resultView;
	const storeReport = latest.storeReports.find((report) => report.storeId === store.id);
	if (!storeReport) {
		throw new Error('Daily results journey fixture has no latest report for the starter store.');
	}
	const fmt = createI18n('en').format;
	const vsPreviousDay = `vs Day ${fmt.integer(comparison.previousDay)}`;

	await installSandboxAutoSave(page, game);

	// Dashboard: the completed result card is dated and carries the three
	// headline metrics with absolute deltas against the preceding day.
	const dashboard = await openManagementPanel(page, /dashboard/i);
	const card = dashboard.getByTestId('daily-result');
	await expect(card.getByTestId('daily-result-day')).toHaveText(
		`Day ${fmt.integer(latest.day)} completed result`
	);
	await expect(card.getByTestId('daily-result-revenue')).toHaveText(fmt.currency(latest.revenue));
	await expect(card.getByTestId('daily-result-revenue-delta')).toHaveText(
		`${fmt.signedCurrency(comparison.revenueDelta)} ${vsPreviousDay}`
	);
	await expect(card.getByTestId('daily-result-operating-income')).toHaveText(
		fmt.currency(latest.operatingIncome)
	);
	await expect(card.getByTestId('daily-result-operating-income-delta')).toHaveText(
		`${fmt.signedCurrency(comparison.operatingIncomeDelta)} ${vsPreviousDay}`
	);
	await expect(card.getByTestId('daily-result-net-cash-change')).toHaveText(
		fmt.currency(latest.netCashChange)
	);
	await expect(card.getByTestId('daily-result-net-cash-change-delta')).toHaveText(
		`${fmt.signedCurrency(comparison.netCashChangeDelta)} ${vsPreviousDay}`
	);

	// Current cash is live: the fixture's post-close upgrade spend separates it
	// from the latest report's cashAfter.
	await expect(card.getByTestId('daily-result-current-cash')).toHaveText(
		`Current cash ${fmt.currency(game.cash)}`
	);
	await expect(card.getByTestId('daily-result-current-cash')).not.toContainText(
		fmt.currency(latest.cashAfter)
	);

	// The card's Reports action lands on the existing reports detail grid, where
	// net cash change sits with the recorded cash-flow evidence.
	await card.getByRole('button', { name: /reports/i }).click();
	const reports = page.getByRole('dialog', { name: /reports/i });
	await expect(reports).toBeVisible();
	await reports.getByTestId('report-details-toggle').click();
	await expect(reports.getByTestId('reports-net-cash-change')).toHaveText(
		`Net cash change ${fmt.currency(latest.netCashChange)}`
	);

	// Back to the dashboard and into the existing finance panel via its action.
	await reports.getByRole('button', { name: /dashboard/i }).click();
	const reopenedDashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(reopenedDashboard.getByTestId('daily-result-day')).toHaveText(
		`Day ${fmt.integer(latest.day)} completed result`
	);
	await reopenedDashboard
		.getByTestId('daily-result')
		.getByRole('button', { name: /finance/i })
		.click();
	const finance = page.getByRole('dialog', { name: 'Finance' });
	await expect(finance).toBeVisible();
	await expect(
		finance.getByRole('button', { name: 'Founding loan · Active', exact: true })
	).toBeVisible();
	await finance.getByRole('button', { name: /close finance/i }).click();

	// Back on the retail map, the selected store shows its operating result
	// with the scope disclosure still collapsed.
	await clickMapTile(page, store.mapX, store.mapY);
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(inspector).toBeVisible();
	await expect(inspector.getByTestId('store-operating-result')).toHaveText(
		fmt.currency(storeReport.netIncome)
	);
	const storeResultScope = inspector.locator('details.store-result-scope');
	await expect(storeResultScope).toBeVisible();
	await expect(storeResultScope).not.toHaveAttribute('open');
});

test('daily result dashboard stacks and stays keyboard reachable at 600px', async ({ page }) => {
	// Narrow-layout smoke for the HPA-282 dashboard card: the metric blocks
	// stack in order without horizontal clipping, negative values stay
	// text-visible, and the card's supporting-detail action is reachable and
	// activatable with the keyboard alone.
	await page.setViewportSize({ width: 600, height: 800 });
	const game = dailyResultsJourneyGame();
	const netCashChange = game.reports.at(-1)?.netCashChange;
	if (netCashChange === undefined) {
		throw new Error('Daily results journey fixture has no latest report.');
	}
	const fmt = createI18n('en').format;
	await installSandboxAutoSave(page, game);

	// 'o' is the dashboard mnemonic; the control desk hides its manage cluster
	// at this width, so open the panel by keyboard.
	await page.keyboard.press('o');
	const dashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(dashboard).toBeVisible();
	const card = dashboard.getByTestId('daily-result');

	const cardBox = await card.boundingBox();
	if (!cardBox) throw new Error('Daily result card has no bounding box');
	let previousBottom = Number.NEGATIVE_INFINITY;
	for (const testId of [
		'daily-result-revenue',
		'daily-result-operating-income',
		'daily-result-net-cash-change'
	]) {
		const metric = card.getByTestId(testId);
		await expect(metric).toBeVisible();
		const box = await metric.boundingBox();
		if (!box) throw new Error(`${testId} has no bounding box`);
		expect(box.x).toBeGreaterThanOrEqual(cardBox.x - 1);
		expect(box.x + box.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 1);
		expect(box.y).toBeGreaterThanOrEqual(previousBottom - 1);
		previousBottom = box.y + box.height;
	}

	// Negative values remain readable text, not clipped glyphs.
	await expect(card.getByTestId('daily-result-net-cash-change')).toContainText(
		fmt.currency(netCashChange)
	);

	// Walk the tab order into the card's supporting-detail action and activate
	// it with Enter alone.
	const reportsAction = card.getByRole('button', { name: /reports/i });
	await tabWalkToFocused(page, reportsAction);
	await page.keyboard.press('Enter');

	const reports = page.getByRole('dialog', { name: /reports/i });
	await expect(reports).toBeVisible();
	await reports.getByTestId('report-details-toggle').click();
	await expect(reports.getByTestId('reports-net-cash-change')).toHaveText(
		`Net cash change ${fmt.currency(netCashChange)}`
	);
});

test('keyboard shortcuts toggle build, switch views, and Esc closes the hamburger', async ({
	page
}) => {
	await page.goto('/');
	// Wait for the scene to boot so the window keydown handler is mounted before
	// dispatching shortcuts, otherwise the first keypress races hydration.
	await expectRetailMapReady(page);

	// "B" toggles the build menu open, then closed.
	await page.keyboard.press('b');
	await expect(page.getByRole('dialog', { name: /build menu/i })).toBeVisible();
	await page.keyboard.press('b');
	await expect(page.getByRole('dialog', { name: /build menu/i })).toHaveCount(0);

	// Number keys still switch views.
	await page.keyboard.press('2');
	// Check that the hamburger shortcut reflects the active map view.
	await page.getByRole('button', { name: /^menu$/i }).click();
	await expect(page.getByRole('button', { name: /industry city map/i })).toHaveAttribute(
		'aria-pressed',
		'true'
	);

	// Escape closes the hamburger menu.
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: /^menu$/i })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /industry city map/i })).toBeVisible();
});

test('Escape toggles the hamburger menu when nothing else is open', async ({ page }) => {
	await page.goto('/');
	await expectRetailMapReady(page);

	// With no overlay or selection active, Escape opens the hamburger menu.
	await expect(page.getByRole('button', { name: /^menu$/i })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: /retail city map/i })).toBeVisible();

	// A second Escape closes it again — the key toggles the menu.
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: /^menu$/i })).toHaveCount(0);
	await expect(page.getByRole('button', { name: /retail city map/i })).toBeVisible();
});

test('Escape closes the alerts popover', async ({ page }) => {
	await page.goto('/');
	await expectRetailMapReady(page);

	// Open the top-bar alerts popover, then dismiss it with Escape.
	await page.getByRole('button', { name: /^alerts/i }).click();
	await expect(page.getByRole('group', { name: /alerts list/i })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('group', { name: /alerts list/i })).toHaveCount(0);
});

test('? toggles the shortcut cheat sheet open and closed', async ({ page }) => {
	await page.goto('/');
	await expectRetailMapReady(page);

	// "?" opens the cheat sheet.
	await page.keyboard.press('?');
	await expect(page.getByRole('dialog', { name: /keyboard shortcuts/i })).toBeVisible();

	// "?" again closes it — the key is a true toggle, not open-only.
	await page.keyboard.press('?');
	await expect(page.getByRole('dialog', { name: /keyboard shortcuts/i })).toHaveCount(0);
});

test('management panels open before founding a store', async ({ page }) => {
	await page.goto('/');
	await expectRetailMapReady(page);

	// No store founded yet — the Dashboard still opens on its empty starter state.
	await page.keyboard.press('o');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);
});

test('modifier + shortcut key is left to the browser', async ({ page }) => {
	await page.goto('/');
	await expectRetailMapReady(page);

	// Ctrl/Cmd + O must NOT open the Dashboard — the browser keeps its own shortcut.
	await page.keyboard.press('Control+o');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);
	await page.keyboard.press('Meta+o');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);

	// A plain "o" still opens it — proving the modifier is the only thing guarding it.
	await page.keyboard.press('o');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toBeVisible();
});

test('management panel shortcuts toggle their panels', async ({ page }) => {
	await page.goto('/');
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	// "O" toggles the Dashboard panel open, then closed.
	await page.keyboard.press('o');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toBeVisible();
	await page.keyboard.press('o');
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);

	// A different mnemonic switches straight to another panel; Esc closes it.
	await page.keyboard.press('r');
	await expect(page.getByRole('dialog', { name: /reports/i })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog', { name: /reports/i })).toHaveCount(0);
});

test('audio controls persist as local app preferences', async ({ page }) => {
	await page.goto('/');

	await page.getByRole('button', { name: /^menu$/i }).click();
	const audioSettings = page.getByRole('group', { name: /audio settings/i });
	await expect(audioSettings).toBeVisible();

	const bgmToggle = audioSettings.getByRole('checkbox', { name: 'BGM' });
	const sfxToggle = audioSettings.getByRole('checkbox', { name: 'SFX' });
	await bgmToggle.uncheck();
	await sfxToggle.uncheck();

	await page.reload();
	await page.getByRole('button', { name: /^menu$/i }).click();
	const audioSettingsAfterReload = page.getByRole('group', { name: /audio settings/i });

	await expect(audioSettingsAfterReload.getByRole('checkbox', { name: 'BGM' })).not.toBeChecked();
	await expect(audioSettingsAfterReload.getByRole('checkbox', { name: 'SFX' })).not.toBeChecked();

	const stored = await page.evaluate(() => localStorage.getItem('serpens.audioPreferences.v1'));
	expect(stored).toContain('"bgmEnabled":false');
	expect(stored).toContain('"sfxEnabled":false');
});

test('switches language without resetting game state', async ({ page }) => {
	await page.goto('/');
	await expectRetailMapReady(page);
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await page.getByTestId('game-menu-trigger').click();
	await page.getByTestId('language-selector').selectOption('ja');

	await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
	await expect(page.getByTestId('game-menu-trigger')).toBeVisible();
	await expect(page.getByTestId('language-selector')).not.toBeVisible();
	await expect(activeMapCanvas(page)).toHaveAttribute('data-store-sprite-count', '1');

	await page.getByTestId('game-menu-trigger').click();
	await expect(page.getByTestId('language-selector')).toHaveValue('ja');
	await expect(page.getByTestId('cash-readout')).toBeVisible();
	await expect(activeMapCanvas(page)).toHaveAttribute('data-terrain-asset-mode', 'image');
});

test('player can switch to the industry city map and back to retail', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('.map-canvas canvas')).toHaveCount(1);

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const industryCanvas = await expectIndustryMapReady(page);
	await expect(page.locator('.map-canvas canvas')).toHaveCount(2);
	const resourceCount = Number(await industryCanvas.getAttribute('data-industry-resource-count'));
	expect(resourceCount).toBeGreaterThan(0);

	const industryInspector = page.getByRole('dialog', { name: /industry tile details/i });

	await clickCanvasTile(page, industryCanvas, INDUSTRY_INSPECT_TILE.x, INDUSTRY_INSPECT_TILE.y);
	await expect(
		industryInspector.getByRole('heading', {
			name: industryTileHeadingRegex(INDUSTRY_INSPECT_TILE.x, INDUSTRY_INSPECT_TILE.y)
		})
	).toBeVisible();
	await expect(industryInspector.getByText(/^Industrial$/i).first()).toBeVisible();
	await expect(
		industryInspector.getByRole('region', { name: /industry tile stats/i })
	).toBeVisible();
	await expect(industryInspector.getByRole('button', { name: /filter:/i })).toHaveCount(0);
	await expect(industryInspector.getByLabel(/search products/i)).toHaveCount(0);
	await expect(industryInspector.getByRole('button', { name: /build /i })).toHaveCount(0);
	await closeIndustryInspectorIfOpen(page);

	await chooseIndustryBuildTool(page, industryCanvas, /build water pump/i);
	await expect(industryCanvas).toHaveAttribute('data-industry-building-count', '0');
	await clickCanvasTile(page, industryCanvas, INDUSTRY_INSPECT_TILE.x, INDUSTRY_INSPECT_TILE.y);
	await expect(page.getByRole('status', { name: /placement status/i })).toContainText(
		/requires water source/i
	);
	await expect(industryCanvas).toHaveAttribute('data-placement-preview-mode', 'active');
	await expect(industryCanvas).toHaveAttribute('data-placement-invalid-tile-count', /^[1-9]\d*$/);
	await expect(page.getByRole('dialog', { name: /confirm industrial build/i })).toHaveCount(0);
	await expect(industryCanvas).toHaveAttribute('data-industry-building-count', '0');
	await expect(
		industryInspector.getByRole('heading', {
			name: industryTileHeadingRegex(INDUSTRY_INSPECT_TILE.x, INDUSTRY_INSPECT_TILE.y)
		})
	).toBeVisible();
	await expect(industryInspector.getByText(/^Industrial$/i).first()).toBeVisible();
	await page
		.getByRole('status', { name: /placement status/i })
		.getByRole('button', { name: /^cancel$/i })
		.click();
	await expect(industryCanvas).toHaveAttribute('data-placement-preview-mode', 'inactive');
	await closeIndustryInspectorIfOpen(page);

	const cashBeforeBuild = await readCompanyCash(page);
	await buildIndustryBuildingAt(page, industryCanvas, {
		x: WATER_SOURCE_TILE.x,
		y: WATER_SOURCE_TILE.y,
		buildingName: /build water pump/i,
		expectedBuildingCount: 1
	});
	expect(await readCompanyCash(page)).toBeLessThan(cashBeforeBuild);

	await clickCanvasTile(page, industryCanvas, WATER_SOURCE_TILE.x, WATER_SOURCE_TILE.y);
	await expect(industryInspector).toBeVisible();
	const buildingDetails = industryInspector.getByRole('region', {
		name: /industrial building details/i
	});
	await expect(buildingDetails.getByRole('heading', { name: /water pump/i })).toBeVisible();
	await expect(buildingDetails.locator('.building-status')).toHaveText(/^Idle$/i);

	await openSaves(page);
	const savePanel = page.getByRole('dialog', { name: /saves/i });
	const autoSave = savePanel.getByLabel('Auto-save');
	await expect(autoSave.getByText(/Day 1 · 1 store/i)).toBeVisible();
	await expect(savePanel.getByRole('button', { name: /^Resume$/i })).toBeEnabled();
	await savePanel.getByRole('button', { name: /^Resume$/i }).click();
	await expect(savePanel.getByRole('status')).toContainText(/Loaded auto-save/i);
	await savePanel.getByRole('button', { name: /^close$/i }).click();
	await expectIndustryMapReady(page);
	await expect(industryCanvas).toHaveAttribute('data-industry-building-count', '1');

	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	await expectRetailMapReady(page);
	await expect(page.locator('.map-canvas canvas')).toHaveCount(2);
	await expect(activeMapCanvas(page)).toHaveAttribute('data-store-sprite-count', '1');
	await expect(page.getByRole('dialog', { name: /industry tile details/i })).toHaveCount(0);
});

test('a blocked industrial status dot leaves the tile beneath it selectable', async ({ page }) => {
	test.setTimeout(90_000);
	let game: GameState = { ...createNewGame('convenience', 20260917), cash: 100_000 };
	const city = game.industryCities.find((candidate) => candidate.id === game.activeIndustryCityId)!;
	const tileAt = (x: number, y: number) => city.tiles.find((tile) => tile.x === x && tile.y === y);
	// The status dot sits just above the 2x2 footprint, so the anchor needs a plain, unlocked
	// industrial tile above it for the click to land on an unambiguous tile.
	const anchor = city.tiles.find((tile) => {
		const above = tileAt(tile.x, tile.y - 1);
		return (
			above?.terrain === 'industrial' &&
			!above.locked &&
			getIndustrialPlacementBlockReason(game, tile.id, 'warehouse') === null
		);
	});
	if (!anchor) throw new Error('No warehouse anchor with a plain industrial tile above it');
	game = buildIndustrialBuilding(game, { tileId: anchor.id, buildingTypeId: 'warehouse' });
	// Blocked is only reached through edge-case production paths, so the fixture seeds the saved
	// status, the same way the snack factory fixture seeds its building fields.
	game = {
		...game,
		industrialBuildings: game.industrialBuildings.map((building) => ({
			...building,
			status: 'blocked' as const,
			blockedDays: 1
		}))
	};
	await installSandboxAutoSave(page, game);

	await openMapMenuItem(page, /industry city map/i);
	const canvas = await expectIndustryMapReady(page);
	await expect(canvas).toHaveAttribute('data-industry-building-count', '1');

	const industryInspector = page.getByRole('dialog', { name: /industry tile details/i });
	await clickCanvasTile(page, canvas, anchor.x, anchor.y);
	// A building tile names the building rather than the tile, so check its details region.
	const buildingDetails = industryInspector.getByRole('region', {
		name: /industrial building details/i
	});
	await expect(buildingDetails.getByRole('heading', { name: /warehouse/i })).toBeVisible();
	await expect(buildingDetails.locator('.building-status')).toHaveText(/^Blocked$/i);
	await closeIndustryInspectorIfOpen(page);

	// The dot is centred on the footprint's top edge, 15 screen px above it, with a 12 px radius.
	// A point 6 px left of its centre is inside the dot and over the tile above the anchor.
	const worldTileSize = 32;
	const zoom = Number(await canvas.getAttribute('data-map-zoom'));
	await clickCanvasWorldPoint(
		page,
		canvas,
		(anchor.x + 1) * worldTileSize - 6 / zoom,
		anchor.y * worldTileSize - 15 / zoom
	);
	await expect(
		industryInspector.getByRole('heading', {
			name: industryTileHeadingRegex(anchor.x, anchor.y - 1)
		})
	).toBeVisible();
});

test('industry build menu shows construction status before founding a store', async ({ page }) => {
	await page.goto('/');

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	await expectIndustryMapReady(page);

	await page.getByRole('button', { name: /^build$/i }).click();
	const buildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(buildMenu).toBeVisible();
	await expect(buildMenu.getByText(/open a retail store to unlock construction/i)).toBeVisible();
	await buildMenu.getByRole('button', { name: /filter: all products/i }).click();
	const filterPopup = buildMenu.getByRole('dialog', { name: /product chain filter/i });
	await expect(filterPopup).toBeVisible();
	await filterPopup.getByLabel(/search products/i).fill('gift');
	await expect(filterPopup.getByRole('button', { name: /gifts/i })).toBeVisible();
	await expect(filterPopup.getByRole('button', { name: /snacks/i })).toHaveCount(0);
	await filterPopup.getByRole('button', { name: /gifts/i }).click();
	await expect(buildMenu.getByRole('button', { name: /filter: gifts/i })).toBeVisible();
	await expect(buildMenu.getByRole('button', { name: /build gift workshop/i })).toBeDisabled();
	await expect(buildMenu.getByRole('button', { name: /build packaging plant/i })).toBeDisabled();
	await expect(buildMenu.getByRole('button', { name: /build drink bottling plant/i })).toHaveCount(
		0
	);
});

test('player builds convenience production and refills from city inventory', async ({ page }) => {
	// This is the longest e2e test: it founds a retail store, switches to the
	// industry city, advances 5 days, builds 3 industrial buildings, advances
	// to the weekly import cycle, returns to retail, tunes stock settings, and
	// verifies the full city-inventory-to-store flow across 3 management panels. On CI
	// runners the cumulative wait exceeds the default 60s timeout, so allow
	// extra time.
	test.setTimeout(120_000);
	// Width must exceed the control desk's 980px breakpoint so the management
	// launchers (Reports, Stores, Product Chains) stay on the desk. Height keeps
	// the industry map tall enough for the build tiles used below.
	await page.setViewportSize({ width: 1200, height: 1000 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});
	await waitForAutoSaveDay(page, 1);
	// The warehouse building, water pump, water bottler, and rail link exceed starter
	// cash; grant funds up front like the other industrial-build tests.
	await injectCashAndReload(page, 1_000_000);

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const industryCanvas = await expectIndustryMapReady(page);

	await withPausedClock(page, async () => {
		for (let day = 1; day < 6; day += 1) {
			await advanceSimulationDay(page);
			await waitForAutoSaveDay(page, day + 1);
		}
	});

	await buildIndustryBuildingAt(page, industryCanvas, {
		x: INDUSTRIAL_BUILD_TILES[0]!.x,
		y: INDUSTRIAL_BUILD_TILES[0]!.y,
		buildingName: /build warehouse/i,
		expectedBuildingCount: 1
	});
	await buildIndustryBuildingAt(page, industryCanvas, {
		x: WATER_SOURCE_TILE.x,
		y: WATER_SOURCE_TILE.y,
		buildingName: /build water pump/i,
		expectedBuildingCount: 2
	});
	await buildIndustryBuildingAt(page, industryCanvas, {
		x: INDUSTRIAL_BUILD_TILES[1]!.x,
		y: INDUSTRIAL_BUILD_TILES[1]!.y,
		buildingName: /build water bottler/i,
		expectedBuildingCount: 3
	});
	await expect(industryCanvas).toHaveAttribute('data-industry-building-count', '3');

	// Rail-gated city inventory flow: a producer's output only reaches the shared
	// city inventory across a rail link. Connect the water-bottler (origin) to the
	// warehouse building (destination) — both industrial-district tiles on the same
	// side of the internal separator — so bottled water accumulates in city inventory
	// for the retail store to draw on. Destination selection is two-step
	// (select target → re-click same building to confirm; see handleRailBuildTileClick).
	await page.getByRole('button', { name: /build rail/i }).click();
	const railStatus = page.getByRole('status', { name: /placement status/i });
	await expect(railStatus).toContainText(/select the first building/i);
	await clickCanvasTile(
		page,
		industryCanvas,
		INDUSTRIAL_BUILD_TILES[1]!.x,
		INDUSTRIAL_BUILD_TILES[1]!.y
	);
	await expect(railStatus).toContainText(/select waypoints, then the destination building/i);
	await clickCanvasTile(
		page,
		industryCanvas,
		INDUSTRIAL_BUILD_TILES[0]!.x,
		INDUSTRIAL_BUILD_TILES[0]!.y
	);
	// First destination click only previews; confirm cost summary stays visible.
	await expect(railStatus).toContainText(/new cells/i);
	await clickCanvasTile(
		page,
		industryCanvas,
		INDUSTRIAL_BUILD_TILES[0]!.x,
		INDUSTRIAL_BUILD_TILES[0]!.y
	);
	await expect(railStatus).toHaveCount(0);
	await expect(industryCanvas).toHaveAttribute('data-rail-cell-count', /^[1-9]\d*$/);

	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, 7);
	await expect(industryCanvas).toHaveAttribute('data-industry-building-count', '3');
	await clickCanvasTile(
		page,
		industryCanvas,
		INDUSTRIAL_BUILD_TILES[0]!.x,
		INDUSTRIAL_BUILD_TILES[0]!.y
	);
	const visibleCityInventoryBottledWater = await readCityInventoryMaterialQuantity(
		page,
		'Bottled Water'
	);
	expect(visibleCityInventoryBottledWater).toBeGreaterThan(0);

	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	await expectRetailMapReady(page);
	await clickMapTile(page, 1, 6);
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(inspector).toBeVisible();
	const storeModal = await openStoreDetail(page);
	await expect(storeModal.getByRole('table', { name: /Store #1 stock/i })).toBeVisible();
	await setStoreProductNumber(storeModal, /reorder threshold for bottled water/i, 10);
	await setStoreProductNumber(storeModal, /target stock for bottled water/i, 25);
	await storeModal.getByRole('button', { name: /close store details/i }).click();
	await expect(storeModal).toHaveCount(0);

	const preWeeklyGame = await waitForSavedProductSettings(page, 'bottled-water', {
		day: 7,
		reorderThreshold: 10,
		targetStock: 25
	});
	const preWeeklyBottledWater = getSavedProduct(preWeeklyGame, 'bottled-water');
	await advanceSimulationDay(page);
	const postWeeklyGame = await waitForAutoSaveDay(page, 8);
	const latestReport = getLatestReport(postWeeklyGame);
	const storeReport = latestReport.storeReports[0];
	const bottledWaterReport = storeReport?.productReports.find(
		(report) => report.productId === 'bottled-water'
	);

	if (!storeReport || !bottledWaterReport) {
		throw new Error('Missing latest Bottled Water report');
	}

	const stockBeforeRefill = Math.max(
		0,
		getSavedProductStock(preWeeklyBottledWater) - bottledWaterReport.unitsSold
	);
	const neededUnits =
		stockBeforeRefill < preWeeklyBottledWater.reorderThreshold
			? Math.max(0, preWeeklyBottledWater.targetStock - stockBeforeRefill)
			: 0;

	expect(neededUnits).toBeGreaterThan(0);
	expect(bottledWaterReport.endingStock).toBe(preWeeklyBottledWater.targetStock);
	// The rail-fed city inventory supplies most of the weekly refill and
	// external imports cover the rest. A level-1 rail moves up to 10 units/day,
	// so the bottled water banked since the buildings went up covers most but
	// not all of the refill — both sources are exercised and together they
	// exactly meet the refill quantity (the store always refills to target).
	expect(bottledWaterReport.warehouseUnits).toBeGreaterThan(0);
	expect(bottledWaterReport.importedUnits).toBeGreaterThan(0);
	expect(bottledWaterReport.warehouseUnits + bottledWaterReport.importedUnits).toBe(neededUnits);
	expect(bottledWaterReport.importSpend).toBe(
		bottledWaterReport.importedUnits * bottledWaterReport.importCost
	);
	expect(
		sumMaterialMovementQuantity(
			latestReport.productionReport.warehousePulls,
			'bottled-water',
			'warehouse'
		)
	).toBe(bottledWaterReport.warehouseUnits);
	expect(
		sumMaterialMovementQuantity(
			latestReport.productionReport.shopImports,
			'bottled-water',
			'import'
		)
	).toBe(bottledWaterReport.importedUnits);

	const reports = await openManagementPanel(page, /reports/i);
	const railShipmentUnits = latestReport.productionReport.railShipments.reduce(
		(total, shipment) => total + shipment.quantity,
		0
	);
	const railShipmentsMetric = reports.getByText('Rail shipments', { exact: true }).locator('..');
	await expect(railShipmentsMetric.locator('strong')).toHaveText(String(railShipmentUnits));
	await reports.getByRole('button', { name: /close reports/i }).click();
	await expect(reports).toHaveCount(0);
	const storesPanel = await openManagementPanel(page, /stores/i);
	const productSources = storesPanel.getByRole('list', {
		name: /Store #1 product source split/i
	});
	await expect(productSources.getByText('Bottled Water')).toBeVisible();
	await expect(
		productSources.getByText(`${bottledWaterReport.warehouseUnits} local supply`)
	).toBeVisible();
	await expect(
		productSources.getByText(`${bottledWaterReport.importedUnits} external imports`)
	).toBeVisible();
	// HPA-502 5a founding breadth-2 stocks Snacks alongside Bottled Water, so
	// the store card's External imports figure is the store-wide weekly spend
	// across both products, not the Bottled Water line alone.
	const storeExternalImportSpend = storeReport.productReports.reduce(
		(total, report) => total + report.importSpend,
		0
	);
	await expect(
		storesPanel.locator('article').filter({
			hasText: new RegExp(
				`^Store #1[\\s\\S]*External imports\\s+\\$${escapeRegExp(
					storeExternalImportSpend.toLocaleString('en-US')
				)}`
			)
		})
	).toBeVisible();
	await storesPanel.getByRole('button', { name: /close stores/i }).click();
	// Wait for the Stores overlay to fully unmount before opening the next
	// panel; on slower CI runners the Svelte DOM update can lag just enough
	// for the control-desk button to be briefly non-interactable.
	await expect(storesPanel).toHaveCount(0);
	const productChains = await openManagementPanel(page, /product chains/i);
	await expect(productChains).toBeVisible();
	await expect(productChains.getByTestId('category-stamp-bottled-water')).toBeVisible();
	await expect(productChains.getByTestId('product-chain-graph-chain:bottled-water')).toBeVisible();
	await productChains.getByTestId('category-stamp-snacks').click();
	await expect(productChains.getByTestId('product-chain-graph-chain:snacks')).toBeVisible();
	await productChains.getByRole('button', { name: 'City inventory flow' }).click();
	await expect(productChains.getByTestId('product-chain-graph-warehouse-flow')).toBeVisible();
	await expect(productChains.getByRole('heading', { name: 'City inventory flow' })).toBeVisible();
});

test('hire and assign named staff from the staff menu', async ({ page }) => {
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build boutique goods/i,
		expectedStoreCount: 1
	});
	const staffDialog = await openManagementPanel(page, /staff/i);

	const staffPanel = staffDialog.getByRole('region', { name: 'Staff' });
	// HPA-502 5a founding breadth-2 raises the L1 product-unlock curve by one
	// category, so the boutique roster requirement is 1 mgr + 3 generals.
	await expect(staffDialog.getByText('1/1 mgr, 3/3 gen')).toBeVisible();
	const candidatesSection = staffPanel.getByRole('region', { name: 'Candidates' });
	const generalCandidate = candidatesSection
		.locator('article')
		.filter({ has: page.getByText('General', { exact: true }) })
		.first();
	await expect(generalCandidate).toBeVisible();
	const candidateName = (
		await generalCandidate.getByRole('heading', { level: 4 }).innerText()
	).trim();
	const candidateNamePattern = escapeRegExp(candidateName);

	await generalCandidate
		.getByRole('button', { name: new RegExp(`^Hire ${candidateNamePattern},`) })
		.click();
	await staffPanel
		.getByRole('region', { name: 'Unassigned' })
		.getByLabel(new RegExp(`^Assign ${candidateNamePattern},`))
		.selectOption({ label: 'Store #1' });

	await expect(staffDialog.getByText('1/1 mgr, 4/3 gen')).toBeVisible();
});

test('locked map tiles still show inspector feedback', async ({ page }) => {
	await page.goto('/');

	await expect(page.getByText(/harbor city/i)).toBeVisible();
	await clickMapTile(page, 0, 6);

	const inspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(inspector.getByRole('heading', { name: /tile 0, 6/i })).toBeVisible();
	await expect(inspector.getByRole('region', { name: /tile stats/i })).toBeVisible();
	await expect(inspector.getByRole('button', { name: /open .* here/i })).toHaveCount(0);
});

test('player expands from a selected city tile', async ({ page }) => {
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build boutique goods/i,
		expectedStoreCount: 1
	});

	const mapCanvas = await expectRetailMapReady(page);
	await chooseRetailBuildTool(page, /build electronics & games/i);
	// Store #1 occupies the 2x2 footprint anchored at (1,6) — tiles (1,6),
	// (2,6), (1,7), (2,7) — so the second store's anchor must avoid that
	// footprint. (3,6) is the nearest valid 2x2 electronics anchor.
	await clickCanvasTile(page, mapCanvas, 3, 6);
	await expect(page.getByRole('dialog', { name: /confirm store opening/i })).toHaveCount(0);
	await expect(page.getByRole('dialog', { name: /tile details/i })).toHaveCount(0);
	await expect(mapCanvas).toHaveAttribute('data-store-sprite-count', '2');
	await expect(mapCanvas).toHaveAttribute('data-placement-preview-mode', 'inactive');

	const storesPanel = await openManagementPanel(page, /stores/i);
	await expect(
		storesPanel.getByLabel('Stores').getByRole('heading', { name: 'Store #2', exact: true })
	).toBeVisible();
});

test('player opens a revealed retail city from the world map and builds there', async ({
	page
}) => {
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await openMapMenuItem(page, /world map/i);
	await expect(page.getByRole('region', { name: /world map/i })).toBeVisible();
	await expect(page.getByRole('button', { name: /harbor city/i })).toBeVisible();

	await revealCityAndGrantFunds(page, 'campus-junction');

	await openMapMenuItem(page, /world map/i);
	await page.getByRole('button', { name: /campus junction/i }).click();
	await page.getByRole('button', { name: /open for/i }).click();
	await page.getByRole('button', { name: /campus junction/i }).click();
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /campus junction/i })).toBeVisible();

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build electronics & games/i,
		expectedStoreCount: 1
	});
	await expect.poll(async () => (await readAutoSaveGame(page)).stores.length).toBe(2);
});

test('finance flow borrows, reconciles a scheduled payment, focuses its alert, and repays', async ({
	page
}, testInfo) => {
	test.slow();
	await page.goto('/');
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build boutique goods/i,
		expectedStoreCount: 1
	});
	await waitForAutoSaveDay(page, 1);

	const beforeBorrow = await readAutoSaveGame(page);
	await page.keyboard.press('f');
	const finance = page.getByRole('dialog', { name: 'Finance' });
	await expect(finance).toBeVisible();
	await finance.getByRole('button', { name: '28 days', exact: true }).click();
	await finance.getByLabel('Borrow amount').fill('1000');
	await finance.getByRole('button', { name: 'Review borrowing', exact: true }).click();
	await expect(finance.getByRole('heading', { name: 'Review borrowing' })).toBeVisible();
	await finance.getByRole('button', { name: 'Confirm borrowing', exact: true }).click();

	await expect
		.poll(async () => (await readAutoSaveGame(page)).finance.loans.length)
		.toBe(beforeBorrow.finance.loans.length + 1);
	const afterBorrow = await readAutoSaveGame(page);
	const workingCapitalLoan = afterBorrow.finance.loans.find(
		(loan) => loan.purpose === 'workingCapital'
	);
	if (!workingCapitalLoan) throw new Error('Working-capital loan was not saved.');
	expect(afterBorrow.cash).toBe(beforeBorrow.cash + 1_000);
	expect(workingCapitalLoan).toMatchObject({
		originalPrincipal: 1_000,
		remainingPrincipal: 1_000,
		status: 'active'
	});
	const scheduledWorkingCapitalPrincipal = getScheduledPrincipalForInstallment(
		workingCapitalLoan,
		workingCapitalLoan.installmentsProcessed
	);
	await finance.getByRole('button', { name: /close finance/i }).click();
	await page.keyboard.press('f');
	await page.setViewportSize({ width: 1280, height: 606 });
	await page.evaluate(() => document.fonts.ready);
	await finance.getByRole('button', { name: 'Working capital · Active', exact: true }).click();
	await expect(finance.locator(`#loan-controls-${workingCapitalLoan.id}`)).toBeVisible();
	await finance.getByRole('button', { name: 'Founding loan · Active', exact: true }).click();
	await expect(finance.locator('.ledger-strip')).toBeInViewport({ ratio: 1 });
	await page.screenshot({
		path: testInfo.outputPath('finance-populated.png'),
		animations: 'disabled'
	});
	await finance.locator('.ledger-history summary').click();
	await expect(finance.getByText('Loan disbursement', { exact: true })).toBeVisible();
	await finance.getByRole('button', { name: /close finance/i }).click();
	await expect(finance).toHaveCount(0);

	// Close days 1 through 8 so the day-8 scheduled payment is recorded.
	await withPausedClock(page, async () => {
		for (let day = 0; day < 8; day += 1) {
			await advanceSimulationDay(page);
		}
	});
	const afterScheduledPayment = await waitForAutoSaveDay(page, 9);
	const scheduledReport = afterScheduledPayment.reports.find((report) => report.day === 8);
	if (!scheduledReport) throw new Error('Expected the day-8 scheduled-payment report.');
	const scheduledWorkingCapitalLoan = afterScheduledPayment.finance.loans.find(
		(loan) => loan.id === workingCapitalLoan.id
	);
	if (!scheduledWorkingCapitalLoan)
		throw new Error('Working-capital loan disappeared after service.');
	expect(scheduledWorkingCapitalLoan.remainingPrincipal).toBe(
		workingCapitalLoan.remainingPrincipal - scheduledWorkingCapitalPrincipal
	);
	expect(scheduledWorkingCapitalLoan.nextPaymentDay).toBe(workingCapitalLoan.nextPaymentDay! + 7);
	expect(
		afterScheduledPayment.finance.transactions.some(
			(transaction) =>
				transaction.loanId === workingCapitalLoan.id &&
				transaction.kind === 'principalPayment' &&
				transaction.principalAmount === scheduledWorkingCapitalPrincipal
		)
	).toBe(true);
	expect(scheduledReport.principalRepaid).toBeGreaterThan(0);
	expect(scheduledReport.financingCashFlow).toBeLessThan(0);
	expect(scheduledReport.cashAfter - scheduledReport.cashBefore).toBe(
		scheduledReport.operatingCashFlow + scheduledReport.financingCashFlow
	);
	expect(scheduledReport.netCashChange).toBe(
		scheduledReport.operatingCashFlow + scheduledReport.financingCashFlow
	);

	const reports = await openManagementPanel(page, /reports/i);
	await expect(
		reports.getByText('Operating cash flow', { exact: true }).locator('..')
	).toContainText(`$${scheduledReport.operatingCashFlow.toLocaleString('en-US')}`);
	await expect(
		reports.getByText('Financing cash flow', { exact: true }).locator('..')
	).toContainText(
		scheduledReport.financingCashFlow < 0
			? `-$${Math.abs(scheduledReport.financingCashFlow).toLocaleString('en-US')}`
			: `$${scheduledReport.financingCashFlow.toLocaleString('en-US')}`
	);
	await reports.getByRole('button', { name: /close reports/i }).click();

	// Closing days 9–11 leaves the next day-15 payment inside the three-day
	// alert window while retaining the already-verified payment report above.
	await withPausedClock(page, async () => {
		for (let day = 0; day < 3; day += 1) {
			await advanceSimulationDay(page);
		}
	});
	const alertWindowGame = await waitForAutoSaveDay(page, 12);
	const alertWindowLoan = alertWindowGame.finance.loans.find(
		(loan) => loan.id === workingCapitalLoan.id
	);
	if (!alertWindowLoan) throw new Error('Working-capital loan disappeared before its alert.');

	await page.getByRole('button', { name: /^\d+ alerts?$/i }).click();
	const alerts = page.getByRole('group', { name: 'Alerts list' });
	const scheduledWorkingCapitalPayment =
		estimateNextLoanPayment(alertWindowLoan).toLocaleString('en-US');
	const expectedWorkingCapitalAlertName = new RegExp(
		`^Working capital payment of ${escapeRegExp(`$${scheduledWorkingCapitalPayment}`)} is due on day ${alertWindowLoan.nextPaymentDay}\\.$`
	);
	const upcomingLoanAlert = alerts.getByRole('button', {
		name: expectedWorkingCapitalAlertName,
		exact: true
	});
	await expect(upcomingLoanAlert).toHaveCount(1);
	await upcomingLoanAlert.click();
	await expect(finance).toBeVisible();
	const focusedLoan = page.locator(`#finance-loan-${workingCapitalLoan.id}`);
	await expect(focusedLoan).toBeFocused();

	const beforeRepayment = await readAutoSaveGame(page);
	const principalBeforeRepayment = beforeRepayment.finance.loans.find(
		(loan) => loan.id === workingCapitalLoan.id
	)?.remainingPrincipal;
	if (principalBeforeRepayment === undefined) throw new Error('Working-capital loan disappeared.');
	const transactionIdsBeforeRepayment = new Set(
		beforeRepayment.finance.transactions.map((transaction) => transaction.id)
	);
	await focusedLoan.locator('.loan-controls summary').first().click();
	await focusedLoan.getByLabel('Repay amount').fill('100');
	await focusedLoan.getByRole('button', { name: 'Review repayment', exact: true }).click();
	await expect(finance.getByRole('heading', { name: 'Review repayment' })).toBeVisible();
	await finance.getByRole('button', { name: 'Confirm repayment', exact: true }).click();

	await expect
		.poll(async () => {
			const saved = await readAutoSaveGame(page);
			return saved.finance.transactions
				.filter(
					(transaction) =>
						!transactionIdsBeforeRepayment.has(transaction.id) &&
						transaction.loanId === workingCapitalLoan.id &&
						(transaction.kind === 'interestPayment' || transaction.kind === 'principalPayment')
				)
				.reduce(
					(total, transaction) => total + transaction.interestAmount + transaction.principalAmount,
					0
				);
		})
		.toBe(100);
	const afterRepayment = await readAutoSaveGame(page);
	const repaidLoan = afterRepayment.finance.loans.find((loan) => loan.id === workingCapitalLoan.id);
	const repaymentTransactions = afterRepayment.finance.transactions.filter(
		(transaction) =>
			!transactionIdsBeforeRepayment.has(transaction.id) &&
			transaction.loanId === workingCapitalLoan.id
	);
	expect(
		repaymentTransactions.every(
			(transaction) =>
				transaction.kind === 'interestPayment' || transaction.kind === 'principalPayment'
		)
	).toBe(true);
	const principalPaid = repaymentTransactions.reduce(
		(total, transaction) => total + transaction.principalAmount,
		0
	);
	const interestPaid = repaymentTransactions.reduce(
		(total, transaction) => total + transaction.interestAmount,
		0
	);
	expect(principalPaid + interestPaid).toBe(100);
	expect(repaidLoan?.remainingPrincipal).toBe(principalBeforeRepayment - principalPaid);
	await expect(finance.getByText('Repayment confirmed.', { exact: true })).toBeVisible();
});

test('financed expansion opens one city with its exact shortfall and no cash-out', async ({
	page
}, testInfo) => {
	await page.goto('/');
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build boutique goods/i,
		expectedStoreCount: 1
	});
	await waitForAutoSaveDay(page, 1);
	await revealCityAndGrantFunds(page, 'campus-junction', 17_000);

	const beforeFinancing = await readAutoSaveGame(page);
	await openMapMenuItem(page, /world map/i);
	await page.getByRole('button', { name: /campus junction/i }).click();
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.evaluate(() => document.fonts.ready);
	await page.screenshot({
		path: testInfo.outputPath('world-finance-available.png'),
		animations: 'disabled'
	});
	await page.getByRole('button', { name: 'Finance opening', exact: true }).click();
	const review = page.getByRole('dialog', { name: 'Review financing' });
	await expect(review).toBeVisible();
	await expect(review.getByText('Purchase cost', { exact: true }).locator('..')).toContainText(
		'$18,000'
	);
	await expect(review.getByText('Cash', { exact: true }).locator('..')).toContainText('$17,000');
	await expect(review.getByText('Cash shortfall', { exact: true }).locator('..')).toContainText(
		'$1,000'
	);
	await expect(review).toContainText('84 days');
	await review.getByRole('button', { name: 'Confirm financing', exact: true }).click();

	await expect
		.poll(async () => (await readAutoSaveGame(page)).world.openedCityIds)
		.toContain('campus-junction');
	const afterFinancing = await readAutoSaveGame(page);
	const priorLoanIds = new Set(beforeFinancing.finance.loans.map((loan) => loan.id));
	const priorTransactionIds = new Set(
		beforeFinancing.finance.transactions.map((transaction) => transaction.id)
	);
	const newExpansionLoans = afterFinancing.finance.loans.filter(
		(loan) => !priorLoanIds.has(loan.id)
	);
	const newTransactions = afterFinancing.finance.transactions.filter(
		(transaction) => !priorTransactionIds.has(transaction.id)
	);
	expect(afterFinancing.world.openedCityIds).toEqual(
		expect.arrayContaining([...beforeFinancing.world.openedCityIds, 'campus-junction'])
	);
	expect(afterFinancing.world.openedCityIds).toHaveLength(
		beforeFinancing.world.openedCityIds.length + 1
	);
	expect(afterFinancing.finance.loans).toHaveLength(beforeFinancing.finance.loans.length + 1);
	expect(afterFinancing.finance.transactions).toHaveLength(
		beforeFinancing.finance.transactions.length + 1
	);
	expect(afterFinancing.finance.nextLoanSequence).toBe(
		beforeFinancing.finance.nextLoanSequence + 1
	);
	expect(afterFinancing.finance.nextTransactionSequence).toBe(
		beforeFinancing.finance.nextTransactionSequence + 1
	);
	expect(newExpansionLoans).toHaveLength(1);
	expect(newExpansionLoans[0]).toMatchObject({
		purpose: 'expansion',
		originalPrincipal: 1_000,
		remainingPrincipal: 1_000,
		status: 'active'
	});
	expect(afterFinancing.cash).toBe(0);
	expect(newTransactions).toEqual([
		expect.objectContaining({
			loanId: newExpansionLoans[0]?.id,
			kind: 'disbursement',
			cashDelta: 1_000,
			principalAmount: 1_000,
			interestAmount: 0
		})
	]);
});

test('cross-city stock alert deep-links to the origin city and tile', async ({ page }) => {
	await page.goto('/');

	// Start in harbor-city with one store so campus-junction's reveal condition
	// (stores.length >= 2) is within reach after we force-reveal it.
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	// Force-reveal campus-junction and grant enough cash/storeCap to open it.
	await revealCityAndGrantFunds(page, 'campus-junction');

	// Open campus-junction and build a store there.
	await openMapMenuItem(page, /world map/i);
	await page.getByRole('button', { name: /campus junction/i }).click();
	await page.getByRole('button', { name: /open for/i }).click();
	await page.getByRole('button', { name: /campus junction/i }).click();
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /campus junction/i })).toBeVisible();

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build electronics & games/i,
		expectedStoreCount: 1
	});

	// Switch the active city back to harbor-city and starve the campus-junction
	// store's stock so a store-stock alert fires from the non-active city.
	await page.evaluate(() => {
		const serialized = window.localStorage.getItem('serpens.saves.v2');
		if (!serialized) {
			throw new Error('Missing save data');
		}
		const saveStore = JSON.parse(serialized);
		const game = saveStore.autoSave.game;
		game.activeCityId = 'harbor-city';
		const campusStore = game.stores.find(
			(store: { cityId: string }) => store.cityId === 'campus-junction'
		);
		if (!campusStore) {
			throw new Error('Missing campus-junction store');
		}
		for (const product of campusStore.products) {
			product.lots = [];
		}
		campusStore.stockHealth = 0;
		window.localStorage.setItem('serpens.saves.v2', JSON.stringify(saveStore));
	});
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();

	// Active city is harbor-city; the alerts popover should list the
	// campus-junction stock alert. Its copy keeps every affected product
	// discoverable, and clicking it deep-links back to campus-junction.
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	await page.getByRole('button', { name: /alerts?$/i }).click();
	const alertsList = page.getByRole('group', { name: /alerts list/i });
	await expect(alertsList).toBeVisible();
	const stockAlert = alertsList.getByRole('button', {
		name: /store #2: games/i
	});
	await expect(stockAlert).toHaveCount(1);
	await stockAlert.click();

	// The deep link switches the active retail city to campus-junction and
	// opens the correct store detail directly on the Stock tab.
	await expect(page.getByRole('heading', { name: /campus junction/i })).toBeVisible();
	const storeModal = page.locator('[role="dialog"][aria-modal="true"]');
	await expect(storeModal).toBeVisible();
	await expect(storeModal.getByRole('table', { name: /store #2 stock/i })).toBeVisible();
	await expect(storeModal.getByRole('tab', { name: /stock/i })).toHaveAttribute(
		'aria-selected',
		'true'
	);

	// The alert's primary affected product owns focus once the modal's
	// focus trap settles, and every affected product stays discoverable in
	// the stock table.
	const primaryRow = storeModal.getByTestId('store-product-row-games');
	await expect(primaryRow).toBeFocused();
	await expect(primaryRow).toBeVisible();

	// A valid reorder edit commits and acknowledges truthfully — quoting the
	// stored values and the next check day, without claiming shelf movement.
	const gamesShelfStock = storeModal.getByTestId('derived-stock-games');
	await expect(gamesShelfStock).toHaveText('0');
	const reorderInput = storeModal.getByRole('spinbutton', {
		name: /reorder threshold for games/i
	});
	await reorderInput.fill('12');
	await reorderInput.blur();
	await expect(storeModal.getByTestId('inventory-status-games')).toHaveText(
		/^Saved: reorder 12, target \d+\. Next check: closing day 7 after sales\.$/
	);

	// The save alone changes settings only: the shelf quantity is untouched
	// and no receipt evidence appears before any replenishment has run.
	await expect(gamesShelfStock).toHaveText('0');
	await expect(storeModal.getByTestId('receipt-evidence-games')).toHaveCount(0);
});

test('manage selected store stock and see weekly imports', async ({ page }) => {
	test.slow();
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	const mapCanvas = activeMapCanvas(page);
	await expect(mapCanvas).toHaveAttribute('data-store-sprite-count', '1');

	await clickMapTile(page, 1, 6);
	const inspector = page.locator('.map-layout .inspector-overlay');
	await expect(inspector).toHaveCount(1);
	await expect(inspector).toBeVisible();
	await expect(page.getByRole('dialog', { name: /tile details/i })).toBeVisible();
	// The basic card carries no in-line tabs or stock table — those moved to the detail modal.
	await expect(inspector.getByRole('tab', { name: /stock/i })).toHaveCount(0);
	await expect(inspector.getByRole('table', { name: /Store #1 stock/i })).toHaveCount(0);
	const openDetails = inspector.getByRole('button', { name: /open details/i });
	await expectActionClearOfControlDesk(page, openDetails);

	const storeModal = await openStoreDetail(page);
	// The modal opens on the Stock tab by default.
	await expect(storeModal.getByRole('tab', { name: /stock/i })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	await expect(storeModal.getByRole('tab', { name: /staff/i })).toHaveAttribute(
		'aria-selected',
		'false'
	);

	const stockPanelLayout = await getStoreDetailPanelLayout(page);
	expect(stockPanelLayout.stock.display).toBe('block');
	expect(stockPanelLayout.chain.display).toBe('none');
	expect(stockPanelLayout.staff.display).toBe('none');

	await expect(storeModal.getByRole('table', { name: /Store #1 stock/i })).toBeVisible();
	await expect(storeModal.getByRole('cell', { name: 'Bottled Water' })).toBeVisible();

	await storeModal.getByRole('tab', { name: /product chain/i }).click();
	const chainPanelLayout = await getStoreDetailPanelLayout(page);
	expect(chainPanelLayout.stock.display).toBe('none');
	expect(chainPanelLayout.chain.display).toBe('block');
	expect(chainPanelLayout.staff.display).toBe('none');
	const productCategorySelect = storeModal.getByLabel('Product category');
	await expect(productCategorySelect).toBeVisible();
	await expect(storeModal.getByTestId('product-chain-graph-chain:bottled-water')).toBeVisible();
	await productCategorySelect.selectOption('snacks');
	await expect(storeModal.getByTestId('product-chain-graph-chain:snacks')).toBeVisible();

	await storeModal.getByRole('tab', { name: /staff/i }).click();
	const staffPanelLayout = await getStoreDetailPanelLayout(page);
	expect(staffPanelLayout.stock.display).toBe('none');
	expect(staffPanelLayout.chain.display).toBe('none');
	expect(staffPanelLayout.staff.display).toBe('block');

	await storeModal.getByRole('tab', { name: /stock/i }).click();

	const bottledWaterPrice = storeModal.getByRole('spinbutton', {
		name: /selling price for bottled water/i
	});
	await bottledWaterPrice.fill('7');
	await bottledWaterPrice.blur();
	await expect(bottledWaterPrice).toHaveValue('7');

	const bottledWaterTarget = storeModal.getByRole('spinbutton', {
		name: /target stock for bottled water/i
	});
	await bottledWaterTarget.fill('140');
	await bottledWaterTarget.blur();
	await expect(bottledWaterTarget).toHaveValue('140');

	const bottledWaterReorder = storeModal.getByRole('spinbutton', {
		name: /reorder threshold for bottled water/i
	});
	await bottledWaterReorder.fill('100');
	await bottledWaterReorder.blur();
	await expect(bottledWaterReorder).toHaveValue('100');

	await storeModal.getByRole('button', { name: /close store details/i }).click();
	await expect(storeModal).toHaveCount(0);

	await withPausedClock(page, async () => {
		for (let day = 0; day < 7; day += 1) {
			await advanceSimulationDay(page);
		}
	});

	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();
	const importsMetric = reports
		.getByLabel('Reports')
		.locator('.metrics > div')
		.filter({ hasText: /^External imports\s+\$[1-9][\d,]*$/ });
	await expect(importsMetric).toBeVisible();

	// Reopen the store after the week: the historical receipt evidence must
	// name the completed report day and quote exactly the warehouse/import
	// quantities that report recorded, while the current shelf status stays
	// visibly separate from that historical receipt.
	const completed = await waitForSavedReportDay(page, 7);
	const completedReport = completed.reports.at(-1);
	if (!completedReport) throw new Error('Missing completed weekly report');
	const completedStoreReport = completedReport.storeReports.find(
		(report) => report.storeId === 'store-1'
	);
	if (!completedStoreReport) {
		throw new Error('Missing store report in the completed weekly report');
	}
	const completedProductReport = completedStoreReport.productReports.find(
		(report) => report.productId === 'bottled-water'
	);
	if (!completedProductReport) {
		throw new Error('Missing bottled-water report in the completed weekly report');
	}

	await page.keyboard.press('Escape');
	await clickMapTile(page, 1, 6);
	const reopenedModal = await openStoreDetail(page);
	await expect(reopenedModal.getByRole('tab', { name: /stock/i })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	// The day-7 check refilled the shelf to the 140 target, so the row reads
	// Healthy and hides its recovery context. Raising the reorder threshold
	// above current stock makes the row 'Needs import' again, which surfaces
	// the historical receipt next to the now-separate live shelf status.
	await expect(reopenedModal.getByTestId('derived-stock-bottled-water')).toHaveText('140');
	const reopenedReorder = reopenedModal.getByRole('spinbutton', {
		name: /reorder threshold for bottled water/i
	});
	await reopenedReorder.fill('150');
	await reopenedReorder.blur();
	const receipt = reopenedModal.getByTestId('receipt-evidence-bottled-water');
	await expect(receipt).toBeVisible();
	await expect(receipt).toContainText(`day ${completedReport.day}`);
	await expect(receipt).toContainText(
		`${completedProductReport.warehouseUnits} units from the city warehouse`
	);
	await expect(receipt).toContainText(`${completedProductReport.importedUnits} units imported`);
	await expect(receipt).toContainText('A past record; current shelf stock may differ.');
	await expect(reopenedModal.getByTestId('derived-stock-bottled-water')).toBeVisible();
});

test('sandbox live walk: policy parity, day-7 refill, sales report, staff, upgrade, warning, reload, New Game', async ({
	page
}) => {
	// Integrated HPA-1199 acceptance walk: every step asserts the real UI and
	// reads the persisted game back through saveCodec (readAutoSaveGame), with
	// accounting assertions. Deterministic: official seed 1, page clock. The
	// multi-day advance, panel round trips and actionability-checked clicks
	// exceed even test.slow()'s 180s on the CI VM's ~1-2fps software-raster
	// map (measured, task-15 artifacts), so this walk carries its own budget;
	// the global timeout is unchanged. 900s covers the measured budget:
	// ~20 frame-bound UI round trips plus four full map boots at the measured
	// 13-40s each (task-15 boot probe), plus headroom for VM variance.
	test.setTimeout(900_000);
	// Tall viewport: the fixed control-desk footer must not overlap the tile
	// inspector's Open details/Upgrade buttons (same constraint as the
	// store-upgrade walk).
	await page.setViewportSize({ width: 1920, height: 1080 });
	const fmt = createI18n('en').format;

	// Seed-1 founding game with the bottled-water shelf trimmed to 100 units:
	// between the Lean (68) and Deep (113) effective reorder thresholds, so
	// the inventory policy alone flips the row's live status.
	const fixture = createNewGame('convenience', 1);
	const store = fixture.stores[0]!;
	const tile = { x: store.mapX, y: store.mapY };
	// Trim the founding roster to one general (requirement is 2): the staff
	// leg runs BEFORE the upgrade leg (brief order staff → upgrade → warning)
	// and needs a live shortage the hire fills by the assignment rule.
	const trimmedGeneral = fixture.staff.find(
		(member) => member.role === 'general' && member.assignedStoreId === store.id
	);
	expect(trimmedGeneral).toBeDefined();
	fixture.staff = fixture.staff.filter((member) => member !== trimmedGeneral);
	// The upgrade leg later re-creates a shortage of exactly this size when
	// the L4 milestone raises the requirement above the refilled roster.
	const foundingRequirement = getStaffingRequirement(store.archetypeId, 1);
	const preHireShortage = foundingRequirement.general - 1;
	expect(preHireShortage).toBeGreaterThan(0);
	fixture.stores[0] = {
		...store,
		// Trim + recompute the derived health invariant the codec validates.
		stockHealth: calculateStockHealth(
			store.products.map((product) =>
				product.productId === 'bottled-water'
					? {
							...product,
							lots: [{ receivedDay: product.lots[0]!.receivedDay, quantity: 100 }]
						}
					: product
			)
		),
		products: store.products.map((product) =>
			product.productId === 'bottled-water'
				? {
						...product,
						lots: [{ receivedDay: product.lots[0]!.receivedDay, quantity: 100 }]
					}
				: product
		)
	};
	await installSandboxAutoSave(page, fixture);
	const canvas = await expectRetailMapReady(page);
	await expect(canvas).toHaveAttribute('data-store-sprite-count', '1');

	// Tile clicks computed from the camera attributes only land once those
	// attributes stop moving (the scene re-frames the store on every load and
	// after dialog round trips); settleMapCamera enforces that.

	const openStockTab = async () => {
		// Same flow as expectStoreShelfStock: the map renders at ~1-2fps on the
		// CI VM's software rasterizer, so the default 30s actionability budget
		// applies (a tight timeout here just starves on the frame-rate polling).
		await settleMapCamera(page);
		await clickMapTile(page, tile.x, tile.y);
		const inspector = page.getByRole('dialog', { name: /tile details/i });
		await expect(inspector).toBeVisible();
		await inspector.getByRole('button', { name: /open details/i }).click();
		const modal = page.locator('[role="dialog"][aria-modal="true"]');
		await expect(modal).toBeVisible();
		// The modal opens on the Stock tab by default.
		await expect(modal.getByRole('tab', { name: /stock/i })).toHaveAttribute(
			'aria-selected',
			'true'
		);
		return modal;
	};

	// ---- Stock: the shelf reads through the UI exactly as persisted.
	await settleMapCamera(page);
	await expectStoreShelfStock(page, tile, { productId: 'bottled-water', amount: 100 });

	// ---- Policy parity: the effective Lean/Par/Deep levels and the resulting
	// stock status agree across the stock table, the tile inspector attention
	// line, and the top-bar alerts, while every value is recomputed from the
	// saveCodec read-back (never hardcoded).
	const setStoreInventoryPolicy = async (value: 'lean' | 'balanced' | 'generous') => {
		const policies = await openManagementPanel(page, 'Policies');
		await policies.getByLabel('Scope').selectOption('store');
		await policies.getByLabel('Inventory').selectOption(value);
		await expect
			.poll(async () => {
				const saved = await readAutoSaveGame(page);
				return saved.policyOverrides.find(
					(override) => override.scope.kind === 'store' && override.scope.storeId === store.id
				)?.values.inventory;
			})
			.toBe(value);
		await policies.getByRole('button', { name: 'Close Policies', exact: true }).click();
		return readAutoSaveGame(page);
	};

	const assertStockParity = async (input: {
		policyLabel: RegExp;
		effectiveThreshold: number;
		status: 'Healthy' | 'Needs import' | 'At risk' | 'Out of stock';
		alertVisible: boolean;
	}) => {
		// Stock table row: policy-scaled effective level and live status.
		const modal = await openStockTab();
		await expect(modal.getByTestId('effective-reorder-bottled-water')).toContainText(
			input.policyLabel
		);
		await expect(modal.getByTestId('effective-reorder-bottled-water')).toContainText(
			`→ ${input.effectiveThreshold}`
		);
		await expect(modal.getByTestId('stock-status-bottled-water')).toHaveText(input.status);
		await modal.getByRole('button', { name: /close store details/i }).click();
		await expect(modal).toHaveCount(0);

		// Tile inspector attention line agrees with the table row.
		await settleMapCamera(page);
		await clickMapTile(page, tile.x, tile.y);
		const inspector = page.getByRole('dialog', { name: /tile details/i });
		if (input.status === 'Healthy') {
			await expect(inspector.locator('.attention')).toHaveCount(0);
		} else {
			await expect(inspector.locator('.attention')).toContainText(input.status.toLowerCase());
		}
		await page.getByRole('button', { name: /close tile inspector/i }).click();
		await expect(inspector).toHaveCount(0);

		// Top-bar alerts agree with both surfaces: the stock alert names the
		// store and the troubled product ('{storeName}: {summary}'), so only its
		// presence/absence flips with the policy — the structural finance alert
		// stays in both states.
		await page.getByRole('button', { name: /alerts?$/i }).click();
		const alertList = page.getByRole('group', { name: /alerts list/i });
		const stockAlerts = alertList.getByRole('button', {
			name: /store #1: bottled water/i
		});
		if (input.alertVisible) {
			await expect(stockAlerts.first()).toBeVisible();
		} else {
			await expect(stockAlerts).toHaveCount(0);
		}
		await page.keyboard.press('Escape');
		await expect(alertList).toHaveCount(0);
	};

	// Original stored base, captured before any policy switch: returning to
	// Par must restore it verbatim (switching scope/values never mutates it).
	const originalProduct = getSavedProduct(await readAutoSaveGame(page), 'bottled-water');
	const originalThreshold = originalProduct.reorderThreshold;
	const originalTarget = originalProduct.targetStock;

	const savedDeep = await setStoreInventoryPolicy('generous');
	const deepEffective = getEffectiveStockLevels(
		getSavedProduct(savedDeep, 'bottled-water'),
		'generous'
	);
	expect(deepEffective.reorderThreshold).toBeGreaterThan(100);
	await assertStockParity({
		policyLabel: /Deep/,
		effectiveThreshold: deepEffective.reorderThreshold,
		status: 'Needs import',
		alertVisible: true
	});

	const savedLean = await setStoreInventoryPolicy('lean');
	const leanEffective = getEffectiveStockLevels(
		getSavedProduct(savedLean, 'bottled-water'),
		'lean'
	);
	expect(leanEffective.reorderThreshold).toBeLessThan(100);
	await assertStockParity({
		policyLabel: /Lean/,
		effectiveThreshold: leanEffective.reorderThreshold,
		status: 'Healthy',
		alertVisible: false
	});

	// Par restores the stored base verbatim before the refill week. The
	// effective policy is read back through the same resolver the UI uses
	// (the persisted snapshot is the serialized GameState itself).
	await setStoreInventoryPolicy('balanced');
	await expect
		.poll(async () =>
			resolveStoreInventoryPolicy((await readAutoSaveGame(page)) as unknown as GameState, store.id)
		)
		.toBe('balanced');
	const savedPar = await readAutoSaveGame(page);
	const parProduct = getSavedProduct(savedPar, 'bottled-water');
	const parEffective = getEffectiveStockLevels(parProduct, 'balanced');
	// The stored base survives the Deep → Lean → Par round trip unchanged.
	expect(parProduct.reorderThreshold).toBe(originalThreshold);
	expect(parProduct.targetStock).toBe(originalTarget);

	// ---- Day-7 refill: seven advances close days 1-7 as one paused-clock
	// series (the last advance's series exit resumes the clock so the
	// post-loop reload boots with live timers again). Deterministic (seeded):
	// the trimmed shelf sells down under the fixture's reduced coverage
	// (asserted only as sold > 0), then the day-7 close runs the weekly
	// import cycle topping the shelf back to the effective target. The
	// accounting chain closes: persisted cash equals founding cash plus the
	// week's ledger, and the last report's cashAfter.
	await withPausedClock(page, async () => {
		for (let day = 0; day < 7; day += 1) {
			await advanceSimulationDay(page);
		}
	});
	const afterWeek = await waitForSavedReportDay(page, 7);
	const weekReport = afterWeek.reports.at(-1);
	if (!weekReport) throw new Error('Missing day-7 report');
	expect(afterWeek.cash).toBe(weekReport.cashAfter);
	expect(afterWeek.cash).toBe(
		fixture.cash + afterWeek.reports.reduce((sum, report) => sum + report.netCashChange, 0)
	);
	const weekWaterUnitsSold = afterWeek.reports.reduce(
		(sum, report) =>
			sum +
			(report.storeReports
				.find((report) => report.storeId === store.id)
				?.productReports.find((report) => report.productId === 'bottled-water')?.unitsSold ?? 0),
		0
	);
	expect(weekWaterUnitsSold).toBeGreaterThan(0);
	const weekWaterStock = getSavedProductStock(getSavedProduct(afterWeek, 'bottled-water'));
	expect(weekWaterStock).toBeGreaterThanOrEqual(parEffective.targetStock);
	await settleMapCamera(page);
	await expectStoreShelfStock(page, tile, {
		productId: 'bottled-water',
		amount: weekWaterStock
	});

	// ---- Sales/report: the dashboard card quotes the persisted day-7 report.
	const dashboard = await openManagementPanel(page, /dashboard/i);
	const resultCard = dashboard.getByTestId('daily-result');
	await expect(resultCard.getByTestId('daily-result-day')).toHaveText('Day 7 completed result');
	await expect(resultCard.getByTestId('daily-result-net-cash-change')).toHaveText(
		fmt.currency(weekReport.netCashChange)
	);
	await expect(resultCard.getByTestId('daily-result-current-cash')).toContainText(
		fmt.currency(afterWeek.cash)
	);
	await dashboard.getByRole('button', { name: /close dashboard/i }).click();
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);

	// ---- Staff (brief order: staff → upgrade → warning): the fixture-trimmed
	// roster is short preHireShortage general staff at the founding
	// requirement, the Stores overview carries the live warning, and hiring a
	// general lands the hire at the store short the role (assignment rule)
	// with the roster persisted.
	const beforeHire = await readAutoSaveGame(page);
	const storesPanel = await openManagementPanel(page, /stores/i);
	const storesWarnings = storesPanel.getByRole('list', { name: /warnings/ });
	await expect(storesWarnings.getByText(`is short ${preHireShortage} general staff`)).toBeVisible();
	await storesPanel.getByRole('button', { name: 'Close Stores', exact: true }).click();

	const staffDialog = await openManagementPanel(page, /staff/i);
	const candidatesSection = staffDialog.getByRole('region', { name: 'Candidates' });
	const generalCandidate = candidatesSection
		.locator('article')
		.filter({ has: page.getByText('General', { exact: true }) })
		.first();
	await expect(generalCandidate).toBeVisible();
	const candidateName = (
		await generalCandidate.getByRole('heading', { level: 4 }).innerText()
	).trim();
	await generalCandidate
		.getByRole('button', { name: new RegExp(`^Hire ${escapeRegExp(candidateName)},`) })
		.click();
	await expect
		.poll(async () => {
			const saved = await readAutoSaveGame(page);
			return saved.staff.some((person) => person.name === candidateName) ? 1 : 0;
		})
		.toBe(1);
	const hiredMember = (await readAutoSaveGame(page)).staff.find(
		(person) => person.name === candidateName
	);
	if (!hiredMember) throw new Error('Hire did not persist');
	expect(hiredMember.role).toBe('general');
	expect(hiredMember.assignedStoreId).toBe(store.id);
	await staffDialog.getByRole('button', { name: 'Close Staff', exact: true }).click();
	const afterHire = await readAutoSaveGame(page);
	expect(afterHire.staff.length).toBe(beforeHire.staff.length + 1);

	// Top up through the autosave (reload + resume proof) and verify on the
	// fresh boot that the persisted assignment cleared the shortage entirely:
	// the refilled roster (trimmed starter + hire) meets the founding
	// requirement, so no store carries a staff-short warning.
	await injectCashAndReload(page, 200_000);
	await pauseActiveSimulation(page);
	const storesPanelAfterHire = await openManagementPanel(page, /stores/i);
	await expect(
		storesPanelAfterHire
			.getByRole('list', { name: /warnings/ })
			.getByText(/is short \d+ general staff/)
	).toHaveCount(0);
	await storesPanelAfterHire.getByRole('button', { name: 'Close Stores', exact: true }).click();

	// ---- Upgrade → warning: raise the store to level 4 where the staffing
	// requirement rises above the refilled roster. The upgrade ack and the
	// Stores overview both surface the new shortage warning, and the cash
	// ledger closes on the authored cost curve.
	const requirementAtLastMilestone = getStaffingRequirement(store.archetypeId, 3);
	const requirementAfter = getStaffingRequirement(store.archetypeId, 4);
	expect(requirementAfter.general).toBeGreaterThan(requirementAtLastMilestone.general);
	const upgradeShortage = requirementAfter.general - foundingRequirement.general;
	const costL2 = getStoreUpgradeCost(1);
	const costL3 = getStoreUpgradeCost(2);
	const costL4 = getStoreUpgradeCost(3);
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	// The first click after a reload can race the map scene's camera/input
	// settle; retry like a player would (same pattern as the upgrade test).
	// The retry loop AND the post-loop assert require the expected STORE tile —
	// heading 'Store #1' plus the coordinate eyebrow: a stray selection that
	// still opened an inspector (plain tile or another store) would upgrade
	// the wrong store, so it must fail instead of passing.
	const assertStoreInspector = async () => {
		await expect(inspector.getByRole('heading', { name: 'Store #1' })).toBeVisible();
		await expect(
			inspector.locator('header').getByText(new RegExp(`\\(${tile.x}, ${tile.y}\\)`))
		).toBeVisible();
	};
	for (let attempt = 0; attempt < 3; attempt += 1) {
		await settleMapCamera(page);
		await clickMapTile(page, tile.x, tile.y);
		try {
			await expect(inspector).toBeVisible({ timeout: 500 });
			await assertStoreInspector();
			break;
		} catch {
			// Retry the canvas click.
		}
	}
	await assertStoreInspector();
	await expect(inspector).toBeVisible();
	const upgradeButton = inspector.getByRole('button', { name: /Upgrade/i });
	for (const [fromLevel, cost] of [
		[1, costL2],
		[2, costL3],
		[3, costL4]
	] as const) {
		await expect(inspector.getByTestId('upgrade-card')).toContainText(`Cost ${fmt.currency(cost)}`);
		await upgradeButton.click();
		await expect(inspector.locator('.level')).toHaveAttribute(
			'title',
			`Level ${fromLevel + 1} / 10`
		);
	}
	// The final ack acknowledges the raised staffing requirement and the live
	// shortage it creates.
	await expect(inspector.getByTestId('upgrade-status')).toContainText('Upgrade complete.');
	await expect(inspector.getByTestId('upgrade-status')).toContainText(
		`Staffing ${requirementAtLastMilestone.manager} manager + ${requirementAtLastMilestone.general} general → ${requirementAfter.manager} manager + ${requirementAfter.general} general`
	);
	await expect(inspector.getByTestId('upgrade-status')).toContainText(
		`is short ${upgradeShortage} general staff`
	);
	const afterUpgrades = await readAutoSaveGame(page);
	expect(afterUpgrades.stores[0]!.level).toBe(4);
	expect(afterUpgrades.cash).toBe(200_000 - costL2 - costL3 - costL4);
	await page.getByRole('button', { name: /close tile inspector/i }).click();

	// Stores overview carries the same live shortage warning as the ack.
	const storesPanelAfterUpgrades = await openManagementPanel(page, /stores/i);
	const storesWarningsAfterUpgrades = storesPanelAfterUpgrades.getByRole('list', {
		name: /warnings/
	});
	await expect(
		storesWarningsAfterUpgrades.getByText(`is short ${upgradeShortage} general staff`)
	).toBeVisible();
	await storesPanelAfterUpgrades.getByRole('button', { name: 'Close Stores', exact: true }).click();

	// ---- Autosave/reload: the whole walk restores through the real UI.
	const finalSaved = await readAutoSaveGame(page);
	await page.reload();
	await expectRestoredGameUi(page, {
		day: finalSaved.day,
		cash: finalSaved.cash,
		storeCount: 1,
		storeTile: tile,
		stock: {
			productId: 'bottled-water',
			amount: getSavedProductStock(getSavedProduct(finalSaved, 'bottled-water'))
		}
	});

	// ---- New Game: cancel keeps the stored save byte-identical — compared as
	// the RAW serialized localStorage record (pre-codec) AND through the app's
	// decoded game; confirm returns to the founding screen with the stored
	// autosave untouched at both levels.
	const readRawAutoSave = async () =>
		page.evaluate((key) => window.localStorage.getItem(key), BROWSER_SAVE_STORAGE_KEY);
	const finalRawSerialized = await readRawAutoSave();
	if (!finalRawSerialized) throw new Error('Auto-save record is missing');
	const finalRawRecord = (await readBrowserSaveSnapshot(page)).autoSave;
	if (!finalRawRecord) throw new Error('Auto-save record is missing');
	await openSaves(page);
	const panel = page.getByRole('dialog', { name: /saves/i });
	await panel.getByRole('button', { name: /^new game$/i }).click();
	await panel.getByRole('button', { name: /^cancel$/i }).click();
	await panel.getByRole('button', { name: /^close$/i }).click();
	await expect(page.getByRole('button', { name: /^resume$/i })).toBeEnabled();
	expect(await readAutoSaveGame(page)).toEqual(finalSaved);
	expect(await readRawAutoSave()).toBe(finalRawSerialized);
	await openSaves(page);
	const confirmingPanel = page.getByRole('dialog', { name: /saves/i });
	await confirmingPanel.getByRole('button', { name: /^new game$/i }).click();
	await confirmingPanel.getByRole('button', { name: /confirm new game/i }).click();
	await expect(page.locator('.control-desk')).toContainText('Found a store to start time.');
	expect(await readAutoSaveGame(page)).toEqual(finalSaved);
	expect(await readRawAutoSave()).toBe(finalRawSerialized);
});

test('grocery product pressure surfaces produce waste and surviving stock', async ({ page }) => {
	const seededGame = groceryProductPressureGame();
	const store = seededGame.stores[0]!;

	await installSandboxAutoSave(page, seededGame);
	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, seededGame.day + 1);
	await clickMapTile(page, store.mapX, store.mapY);

	const storeDetails = await openStoreDetail(page);
	const pressureSummary = storeDetails.getByTestId('product-pressure-summary');
	await expect(pressureSummary).toBeVisible();
	await expect(pressureSummary).toContainText('Produce: 4 units of waste.');
	await expect(storeDetails.getByTestId('product-pressure-produce')).toHaveAttribute(
		'data-pressure-kind',
		'waste'
	);
	await expect(storeDetails.getByRole('cell', { name: 'Produce' })).toBeVisible();
});

test('player can save to a manual slot and load it after reload', async ({ page }) => {
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build boutique goods/i,
		expectedStoreCount: 1
	});
	await openSaves(page);
	await expect(page.getByText(/Day 1 · 1 store/i)).toBeVisible();

	await page.getByRole('textbox', { name: /slot name/i }).fill('Harbor test');
	await page.getByRole('button', { name: /save slot/i }).click();
	await expect(page.getByText(/Saved Harbor test/i)).toBeVisible();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();

	await page.reload();
	await openSaves(page);
	await expect(page.getByRole('heading', { name: /Harbor test/i })).toBeVisible();
	await page.getByRole('button', { name: /^Load$/i }).click();
	await expect(activeMapCanvas(page)).toHaveAttribute('data-store-sprite-count', '1');
	await expect(page.getByText(/Loaded Harbor test/i)).toBeVisible();
});

test('clicking a category stamp updates the atlas heading', async ({ page }) => {
	await page.goto('/');
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	const panel = await openManagementPanel(page, /product chains/i);
	const softDrinksStamp = panel.getByTestId('category-stamp-soft-drinks');
	await expect(softDrinksStamp).toBeVisible();
	await softDrinksStamp.click();

	await expect(panel.getByRole('heading', { level: 2, name: 'Soft Drinks' })).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(panel.getByRole('heading', { level: 2, name: 'Soft Drinks' })).toBeVisible();
	await expect(
		panel.getByRole('button', { name: 'Close Product Chains', exact: true })
	).toBeInViewport();
	await expect
		.poll(() => panel.evaluate((element) => element.scrollWidth <= element.clientWidth))
		.toBe(true);
	await panel.getByRole('button', { name: 'Close Product Chains', exact: true }).click();
	await expect(panel).not.toBeVisible();
});

async function injectCashAndReload(page: Page, cash: number): Promise<void> {
	await page.evaluate((amount) => {
		const serialized = window.localStorage.getItem('serpens.saves.v2');

		if (!serialized) {
			throw new Error('Missing save data');
		}

		const saveStore = JSON.parse(serialized);
		saveStore.autoSave.game.cash = amount;
		window.localStorage.setItem('serpens.saves.v2', JSON.stringify(saveStore));
	}, cash);
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();
}

test('player upgrades a store from the tile inspector', async ({ page }) => {
	test.setTimeout(45_000);
	// Height must be tall enough that the fixed control-desk footer does not
	// overlap the tile inspector's Upgrade button.
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await injectCashAndReload(page, 1_000_000);

	// The first click after a reload can race the map scene's camera/input
	// settle and land without opening the inspector; retry like a player would.
	// The visibility check retries within the 500ms window instead of firing
	// an immediate (non-retrying) probe, so a slow open cannot trigger a
	// redundant second canvas click.
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	for (let attempt = 0; attempt < 3; attempt += 1) {
		await clickMapTile(page, 1, 6);
		try {
			await expect(inspector).toBeVisible({ timeout: 500 });
			break;
		} catch {
			// Retry the canvas click.
		}
	}
	await expect(inspector).toBeVisible();
	await expect(inspector.locator('.level')).toHaveAttribute('title', 'Level 1 / 10');

	// Real Upgrade clicks take the store 1 → 2 → 3; no save hand-editing.
	const upgradeButton = inspector.getByRole('button', { name: /Upgrade/i });
	await upgradeButton.click();
	await expect(inspector.locator('.level')).toHaveAttribute('title', 'Level 2 / 10');
	await upgradeButton.click();
	await expect(inspector.locator('.level')).toHaveAttribute('title', 'Level 3 / 10');

	// The 3 → 4 milestone preview is visible and advertises the next unlock.
	// HPA-502 5a founding breadth-2 already includes Snacks at founding, so the
	// L4 milestone unlock moves one category later to Soft Drinks.
	const upgradeCard = inspector.getByTestId('upgrade-card');
	await expect(upgradeCard).toBeVisible();
	const unlockRow = upgradeCard.getByTestId('upgrade-unlock');
	await expect(unlockRow).toContainText('Unlocks Soft Drinks');
	await expect(unlockRow.getByRole('img', { name: 'Soft Drinks' })).toBeVisible();

	await upgradeButton.click();

	// The purchase commits: level 4 plus the truthful confirmation ack.
	await expect(inspector.locator('.level')).toHaveAttribute('title', 'Level 4 / 10');
	await expect(inspector.getByTestId('upgrade-status')).toContainText('Upgrade complete.');

	// The milestone CTA hands off to Store Detail focused on the Soft Drinks row.
	await expect(inspector.getByTestId('upgrade-review-stock-supply')).toContainText('Soft Drinks');
	await inspector.getByTestId('upgrade-review-stock-supply').click();
	const storeModal = page.locator('[role="dialog"][aria-modal="true"]');
	await expect(storeModal.getByRole('tab', { name: /stock/i })).toHaveAttribute(
		'aria-selected',
		'true'
	);
	const softDrinksRow = storeModal.getByTestId('store-product-row-soft-drinks');
	await expect(softDrinksRow).toBeFocused();

	// The existing threshold/target controls stay usable for the new category.
	const softDrinksReorder = storeModal.getByRole('spinbutton', {
		name: /reorder threshold for soft drinks/i
	});
	await expect(softDrinksReorder).toBeVisible();
	await expect(softDrinksReorder).toBeEnabled();
	await expect(
		storeModal.getByRole('spinbutton', { name: /target stock for soft drinks/i })
	).toBeVisible();

	// The existing Plan Supply handoff for Soft Drinks is enabled and usable.
	const planSupply = storeModal
		.getByTestId('store-recovery-actions-soft-drinks')
		.getByRole('button', { name: 'Plan supply' });
	await expect(planSupply).toBeEnabled();
	await planSupply.click();
	const advisor = page.getByRole('dialog', { name: /supply advisor/i });
	await expect(advisor).toBeVisible();
	await expect(advisor.getByRole('combobox', { name: 'Category' })).toHaveValue('soft-drinks');
});

test('store card Open Details stays reachable above the control desk on a narrow viewport', async ({
	page
}) => {
	// At 960px the inspector is still the right-side overlay (the fixed bottom
	// sheet only applies at <=600px); the control desk's left dock and centered
	// time controls must not cover its Open Details button (regression: the
	// button was obscured and the click was intercepted).
	await page.setViewportSize({ width: 960, height: 800 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await clickMapTile(page, 1, 6);
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(inspector).toBeVisible();

	// HPA-283: the taller upgrade preview card and its Upgrade action stay
	// reachable on the narrow right-side overlay — the click must land and
	// commit the level change.
	await expect(inspector.getByTestId('upgrade-card')).toBeVisible();
	await inspector.getByRole('button', { name: /Upgrade/i }).click();
	await expect(inspector.locator('.level')).toHaveAttribute('title', 'Level 2 / 10');

	const modal = await openStoreDetail(page);
	await expect(modal.getByRole('tab', { name: /stock/i })).toBeVisible();
});

test('store card actions stay reachable on the bottom sheet at 600px', async ({ page }) => {
	// At <=600px the inspector becomes a fixed bottom sheet inset above the
	// control desk's horizontal dock and time controls. The taller upgrade
	// card must not push Upgrade or Open Details under the desk — each click
	// must land, not be intercepted.
	await page.setViewportSize({ width: 600, height: 800 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	// HPA-282: close one day so the store carries a completed result, then
	// prove the added store-result block does not crowd out the sheet's actions.
	await advanceSimulationDay(page);
	await waitForSavedReportDay(page, 1);

	await clickMapTile(page, 1, 6);
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(inspector).toBeVisible();

	// Prove this exercises the bottom sheet, not the right-side overlay: the
	// sheet spans nearly the full viewport width, while the overlay caps at
	// 400px.
	const inspectorBox = await inspector.boundingBox();
	if (!inspectorBox) throw new Error('Tile inspector has no bounding box');
	expect(inspectorBox.width).toBeGreaterThan(400);

	// The store result block renders with its scope disclosure still collapsed.
	await expect(inspector.getByTestId('store-operating-result')).toBeVisible();
	const storeResultScope = inspector.locator('details.store-result-scope');
	await expect(storeResultScope).toBeVisible();
	await expect(storeResultScope).not.toHaveAttribute('open');

	await expect(inspector.getByTestId('upgrade-card')).toBeVisible();
	await inspector.getByRole('button', { name: /Upgrade/i }).click();
	await expect(inspector.locator('.level')).toHaveAttribute('title', 'Level 2 / 10');

	const openDetails = inspector.getByRole('button', { name: /open details/i });
	await expectActionClearOfControlDesk(page, openDetails);
	const modal = await openStoreDetail(page);
	await expect(modal.getByRole('tab', { name: /stock/i })).toBeVisible();
});

test('store card Open Details clears the side dock and time controls at 1000px', async ({
	page
}) => {
	// The side dock and bottom time controls must not cover inspector actions.
	await page.setViewportSize({ width: 1000, height: 800 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await clickMapTile(page, 1, 6);
	const inspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(inspector).toBeVisible();

	const openDetails = inspector.getByRole('button', { name: /open details/i });
	await expectActionClearOfControlDesk(page, openDetails);

	await openDetails.click();
	const modal = page.locator('[role="dialog"][aria-modal="true"]');
	await expect(modal.getByRole('tab', { name: /stock/i })).toBeVisible();
});

test('management panels stay reachable from the hamburger menu on a narrow viewport', async ({
	page
}) => {
	// At <=980px the control desk hides the .manage cluster, so the only clickable
	// path to management panels is the hamburger menu. Regression: the menu used to
	// only surface Saves + Audio, leaving Dashboard/Reports/etc. unreachable without
	// keyboard shortcuts on touch/narrow layouts.
	await page.setViewportSize({ width: 960, height: 800 });
	await page.goto('/');
	await expectRetailMapReady(page);

	// The hamburger menu surfaces a Management section that opens the Dashboard.
	await page.getByRole('button', { name: /^menu$/i }).click();
	const menuManagement = page.getByRole('group', { name: /management panels/i });
	await expect(menuManagement).toBeVisible();
	await menuManagement.getByRole('button', { name: /dashboard/i }).click();
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toBeVisible();
});

test('player upgrades an industrial building from the tile inspector', async ({
	page
}, testInfo) => {
	test.setTimeout(90_000);
	// Height must be tall enough that the fixed control-desk footer does not
	// overlap the tile inspector's Upgrade button; at a short viewport the
	// desk's volume sliders intercept the click. (The top-bar location plaque
	// no longer blocks the top-left grain-field placement — it is now
	// pointer-events: none.)
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const industryCanvas = await expectIndustryMapReady(page);

	await buildIndustryBuildingAt(page, industryCanvas, {
		x: GRAIN_FIELD_TILE.x,
		y: GRAIN_FIELD_TILE.y,
		buildingName: /build grain farm/i,
		expectedBuildingCount: 1
	});

	await injectCashAndReload(page, 1_000_000);

	await openMapMenuItem(page, /industry city map/i);
	const reloadedCanvas = await expectIndustryMapReady(page);

	await clickCanvasTile(page, reloadedCanvas, GRAIN_FIELD_TILE.x, GRAIN_FIELD_TILE.y);
	const industryInspector = page.getByRole('dialog', { name: /industry tile details/i });
	await expect(industryInspector).toBeVisible();
	await expect(industryInspector.getByRole('img', { name: /Level 1 \/ 10/i })).toBeVisible();

	const upgradeButton = industryInspector.getByRole('button', { name: /Upgrade/i });
	await upgradeButton.click();

	await expect(industryInspector.getByRole('img', { name: /Level 2 \/ 10/i })).toBeVisible();
	await page.screenshot({
		path: testInfo.outputPath('industry-inspector.png'),
		animations: 'disabled'
	});
});

test('camera zoom and scroll persist across map view switches', async ({ page }) => {
	await page.goto('/');

	const canvas = await expectRetailMapReady(page);
	const box = await canvas.boundingBox();
	expect(box).toBeDefined();

	// Read the initial camera state (auto-fit values).
	const initialZoom = await canvas.getAttribute('data-map-zoom');
	const initialScrollX = await canvas.getAttribute('data-map-scroll-x');
	const initialScrollY = await canvas.getAttribute('data-map-scroll-y');
	expect(initialZoom).toBeTruthy();

	// Zoom in by scrolling the wheel with negative deltaY over the canvas
	// center. The scene's handleWheel clamps to [MIN_ZOOM, MAX_ZOOM] and
	// sets hasUserAdjustedCamera so the auto-fit no longer overrides it.
	const centerX = box!.x + box!.width / 2;
	const centerY = box!.y + box!.height / 2;
	await page.mouse.move(centerX, centerY);
	await page.mouse.wheel(0, -1000);

	// Wait for the scene to write the new camera attributes.
	await expect(canvas).not.toHaveAttribute('data-map-zoom', initialZoom!);
	const zoomedZoom = await canvas.getAttribute('data-map-zoom');

	// Drag the map to scroll the camera. pointerdown → pointermove → pointerup
	// with movement beyond the click slop triggers handlePointerMove's drag
	// branch, which adjusts cameras.main.scrollX/Y.
	await page.mouse.move(centerX, centerY);
	await page.mouse.down();
	await page.mouse.move(centerX - 80, centerY - 60, { steps: 5 });
	await page.mouse.up();

	// Wait for the scene to write the new scroll attributes. Poll instead
	// of reading once: Phaser writes camera attributes on its next render
	// frame, so an immediate read after mouse.up() can race and observe the
	// pre-drag value.
	await expect(canvas).not.toHaveAttribute('data-map-scroll-x', initialScrollX!);
	await expect(canvas).not.toHaveAttribute('data-map-scroll-y', initialScrollY!);
	const scrolledScrollX = await canvas.getAttribute('data-map-scroll-x');
	const scrolledScrollY = await canvas.getAttribute('data-map-scroll-y');

	// Switch to the industry city map. The retail scene stays alive (keep-alive)
	// so its camera state should be preserved on the hidden canvas.
	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	await expectIndustryMapReady(page);

	// Switch back to the retail city map.
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	const restoredCanvas = await expectRetailMapReady(page);

	// The camera zoom and scroll must match the values we set before the
	// view switch, proving the scene instance (and its camera) survived.
	await expect(restoredCanvas).toHaveAttribute('data-map-zoom', zoomedZoom!);
	await expect(restoredCanvas).toHaveAttribute('data-map-scroll-x', scrolledScrollX!);
	await expect(restoredCanvas).toHaveAttribute('data-map-scroll-y', scrolledScrollY!);
});

test('supply advisor recommends and arms a starter build', async ({ page }) => {
	await page.goto('/');

	// Industry construction (and the Supply Advisor button) stays locked until
	// the player founds at least one retail store, so unlock it first.
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});
	await waitForAutoSaveDay(page, 1);

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	await expectIndustryMapReady(page);

	await page.getByRole('button', { name: /^build$/i }).click();
	const buildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(buildMenu).toBeVisible();

	await buildMenu.getByRole('button', { name: /supply advisor|what should i build/i }).click();
	const advisor = page.getByRole('dialog', { name: /supply advisor/i });
	await expect(advisor).toBeVisible();

	await advisor
		.getByRole('button', { name: /^build /i })
		.first()
		.click();
	await expect(advisor).toHaveCount(0);
	// Starter recommendations are raw producers, so the plaque names the
	// resource tile they need ("Choose a highlighted Water Source tile…").
	await expect(page.getByText(/choose a highlighted .*tile to build/i)).toBeVisible();
	// The handoff only arms the placement: nothing is built — and therefore
	// nothing is persisted — until the player clicks a highlighted tile.
	await expect.poll(async () => (await readAutoSaveGame(page)).industrialBuildings.length).toBe(0);
});

test('supply planner warehouse', async ({ page }) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1200, height: 1000 });
	await installSandboxAutoSave(page, warehousePressurePlannerGame());

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const industryCanvas = await expectIndustryMapReady(page);

	await page.getByRole('button', { name: /^build$/i }).click();
	const buildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(buildMenu).toBeVisible();
	await buildMenu.getByRole('button', { name: /supply advisor|what should i build/i }).click();

	const advisor = page.getByRole('dialog', { name: /supply advisor/i });
	await expect(advisor).toBeVisible();
	await expect(advisor.getByText(/Retail city: Harbor City/i)).toBeVisible();
	await expect(advisor.getByText(/Supply city: Industry City/i)).toBeVisible();
	const categorySelect = advisor.getByRole('combobox', { name: 'Category' });
	await expect(categorySelect).toHaveValue('bottled-water');
	await categorySelect.selectOption('bottled-water');
	await expect(categorySelect).toHaveValue('bottled-water');
	await expect(advisor.getByRole('button', { name: '7 days', exact: true })).toHaveAttribute(
		'aria-pressed',
		'false'
	);
	await expect(advisor.getByRole('button', { name: '30 days', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await advisor.getByRole('button', { name: '7 days', exact: true }).click();
	await expect(advisor.getByRole('button', { name: '7 days', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(advisor.getByText(/7-day evidence/i)).toBeVisible();

	await expect(
		advisor.getByText(/Warehouse capacity bottleneck: 1 overflow units; 0 free capacity\./i)
	).toBeVisible();
	const recommendation = advisor.getByRole('region', {
		name: /supply planner recommendation/i
	});
	await expect(recommendation.getByRole('heading', { name: /Build warehouse/i })).toBeVisible();
	await recommendation.getByRole('button', { name: /Build warehouse/i }).click();

	await expect(advisor).toHaveCount(0);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const placementStatus = page.getByRole('status', { name: /placement status/i });
	await expect(placementStatus).toContainText(/choose a highlighted tile to build/i);
	await expect(industryCanvas).toHaveAttribute('data-placement-preview-mode', 'active');
	// Arming the warehouse did not build it: the fixture's single warehouse is
	// still the only one until the player submits a tile click.
	await expect
		.poll(
			async () =>
				(await readAutoSaveGame(page)).industrialBuildings.filter(
					(building) => building.typeId === 'warehouse'
				).length
		)
		.toBe(1);
	await placementStatus.getByRole('button', { name: /^cancel$/i }).click();
	await expect(industryCanvas).toHaveAttribute('data-placement-preview-mode', 'inactive');

	await page.getByRole('button', { name: /^build$/i }).click();
	const reopenedBuildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(reopenedBuildMenu).toBeVisible();
	await reopenedBuildMenu
		.getByRole('button', { name: /supply advisor|what should i build/i })
		.click();
	const reopenedAdvisor = page.getByRole('dialog', { name: /supply advisor/i });
	await expect(reopenedAdvisor).toBeVisible();
	await expect(reopenedAdvisor.getByRole('combobox', { name: 'Category' })).toHaveValue(
		'bottled-water'
	);
	await expect(
		reopenedAdvisor.getByRole('button', { name: '7 days', exact: true })
	).toHaveAttribute('aria-pressed', 'true');
});

test('supply planner logistics lifecycle hands off a route recommendation without mutating until submit', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1200, height: 1000 });
	await installSandboxAutoSave(page, supplyPlannerLogisticsLifecycleGame());

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	await expectIndustryMapReady(page);

	await page.getByRole('button', { name: /^build$/i }).click();
	const buildMenu = page.getByRole('dialog', { name: /build menu/i });
	await expect(buildMenu).toBeVisible();
	await buildMenu.getByRole('button', { name: /supply advisor|what should i build/i }).click();

	const advisor = page.getByRole('dialog', { name: /supply advisor/i });
	await expect(advisor).toBeVisible();
	const categorySelect = advisor.getByRole('combobox', { name: 'Category' });
	await categorySelect.selectOption('pantry');
	await expect(categorySelect).toHaveValue('pantry');
	await advisor.getByRole('button', { name: '7 days', exact: true }).click();
	await expect(advisor.getByRole('button', { name: '7 days', exact: true })).toHaveAttribute(
		'aria-pressed',
		'true'
	);

	const recommendation = advisor.getByRole('region', {
		name: /supply planner recommendation/i
	});
	await expect(
		recommendation.getByText(
			/Harbor City is configured to use Industry City; select a better source or add an inbound route\./i
		)
	).toBeVisible();
	const createRoute = recommendation.getByRole('button', { name: /^create flour route:/i });
	await expect(createRoute).toBeVisible();
	await expect((await readAutoSaveGame(page)).logistics.recurringRoutes).toHaveLength(0);
	await createRoute.click();

	await expect(advisor).toHaveCount(0);
	const logistics = page.getByRole('dialog', { name: /^logistics$/i });
	await expect(logistics).toBeVisible();
	await expect(logistics.getByText(/no recurring routes yet/i)).toBeVisible();
	await expect(logistics.locator('#logistics-route-origin')).toHaveValue('breadbasket-basin');
	await expect(logistics.locator('#logistics-route-destination')).toHaveValue('industry-city');
	await expect(logistics.locator('#logistics-route-material')).toHaveValue('flour');

	const suggestedCapacity = Number(
		await logistics.locator('#logistics-route-capacity').inputValue()
	);
	expect(suggestedCapacity).toBeGreaterThan(0);
	const submittedCapacity = suggestedCapacity + 1;
	await logistics.locator('#logistics-route-capacity').fill(String(submittedCapacity));
	await expect((await readAutoSaveGame(page)).logistics.recurringRoutes).toHaveLength(0);

	await logistics
		.locator('#logistics-route-form')
		.getByRole('button', { name: /^create route$/i })
		.click();
	await expect(logistics.getByRole('status')).toContainText(/Recurring route created\./i);
	await expect(logistics.locator('#logistics-route-route-1')).toContainText(
		/Breadbasket Basin → Industry City/i
	);
	await expect
		.poll(async () => (await readAutoSaveGame(page)).logistics.recurringRoutes.length)
		.toBe(1);
	const savedRoute = (await readAutoSaveGame(page)).logistics.recurringRoutes[0];
	expect(savedRoute).toEqual(
		expect.objectContaining({
			originCityId: 'breadbasket-basin',
			destinationCityId: 'industry-city',
			materialId: 'flour',
			capacity: submittedCapacity,
			state: 'active'
		})
	);

	await logistics.getByRole('button', { name: 'Close Logistics' }).click();
	await page.getByRole('button', { name: /^build$/i }).click();
	const reopenedBuildMenu = page.getByRole('dialog', { name: /build menu/i });
	await reopenedBuildMenu
		.getByRole('button', { name: /supply advisor|what should i build/i })
		.click();
	const reopenedAdvisor = page.getByRole('dialog', { name: /supply advisor/i });
	await expect(reopenedAdvisor.getByRole('combobox', { name: 'Category' })).toHaveValue('pantry');
	await expect(
		reopenedAdvisor.getByRole('button', { name: '7 days', exact: true })
	).toHaveAttribute('aria-pressed', 'true');

	const logisticsEvidence = reopenedAdvisor.getByRole('region', {
		name: /logistics forecast evidence/i
	});
	await expect(
		logisticsEvidence.getByText(/Breadbasket Basin → Industry City · Flour/i)
	).toBeVisible();
	await expect(logisticsEvidence.getByText(/Next dispatch: day 7\./i)).toBeVisible();
	await expect(
		logisticsEvidence.getByText(/No route forecasts affect this supply city\./i)
	).toHaveCount(0);
});

for (const cancellation of ['Escape', 'right-click'] as const) {
	test(`mounted rail ${cancellation} cancels exactly one waypoint at a time`, async ({ page }) => {
		await page.setViewportSize({ width: 1200, height: 1000 });
		let game = { ...createNewGame('convenience', 42), cash: 1_000_000 };
		const origin = INDUSTRIAL_BUILD_TILES[0]!;
		game = buildIndustrialBuilding(game, {
			tileId: `${game.activeIndustryCityId}-${origin.x}-${origin.y}`,
			buildingTypeId: 'flour-mill'
		});
		expect(game.industrialBuildings).toHaveLength(1);
		await installSandboxAutoSave(page, game);
		await page.goto('/?ui-comparison=1');
		await expectRetailMapReady(page);
		await openMapMenuItem(page, /industry city map/i);
		const canvas = await expectIndustryMapReady(page);
		await page.getByRole('button', { name: /build rail/i }).click();
		const status = page.getByRole('status', { name: /placement status/i });
		await expect(status).toContainText(/select the first building/i);
		await clickCanvasTile(page, canvas, origin.x, origin.y);
		for (const waypoint of INDUSTRIAL_BUILD_TILES.slice(1, 3)) {
			await clickCanvasTile(page, canvas, waypoint.x, waypoint.y);
			await expect(status).toContainText(/select waypoints, then the destination building/i);
		}

		// Two waypoints make a page + canvas double-pop observable: after two
		// cancellations routing must still be active; only the third exits.
		for (let step = 0; step < 3; step++) {
			if (cancellation === 'Escape') await page.keyboard.press('Escape');
			else await canvas.click({ button: 'right' });
			if (step < 2) {
				await expect(status).toContainText(/select waypoints, then the destination building/i);
			} else {
				await expect(status).toHaveCount(0);
			}
			await expect(page.getByTestId('game-menu-trigger')).toHaveAttribute('aria-expanded', 'false');
		}

		// Origin selection is active rail build too, not just the routing step.
		await page.getByRole('button', { name: /build rail/i }).click();
		await expect(status).toContainText(/select the first building/i);
		if (cancellation === 'Escape') await page.keyboard.press('Escape');
		else await canvas.click({ button: 'right' });
		await expect(status).toHaveCount(0);
		await expect(page.getByTestId('game-menu-trigger')).toHaveAttribute('aria-expanded', 'false');
	});
}

test('rail-fed production connects two industrial buildings and records a rail shipment', async ({
	page
}) => {
	// This exercises rail-fed production between two industrial-district
	// buildings on the same side of the internal separator wall, so a short
	// direct rail path exists with no waypoints — the compact, robust case for
	// a UI-level smoke test. The cross-wall raw -> process case (a grain-farm
	// on a west-side resource tile reaching an east-side flour-mill through a
	// separator crossing) is now possible thanks to the crossings in
	// `isInternalServiceSeparator` and is covered deterministically by the
	// railPlacement.spec `buildRailPreview` acceptance test. Here, flour-mill
	// produces flour into its own local buffer (its grain input is imported,
	// irrelevant to the assertions below, which only look at pantry-works'
	// flour sourcing), and pantry-works consumes that flour from a *different*
	// building over the rail — the same producer/consumer relationship,
	// exercising local buffer -> rail pull -> import fallback,
	// `data-rail-cell-count`, and a recorded `railShipments` entry.
	test.setTimeout(90_000);
	// Width keeps the management launchers on the control desk; height keeps
	// the industry map tall enough for the build tiles used below.
	await page.setViewportSize({ width: 1200, height: 1000 });
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});
	await waitForAutoSaveDay(page, 1);
	// flour-mill (1200) + pantry-works (900) + the rail itself comfortably
	// exceed the starter cash, so grant funds up front like the other
	// industrial-upgrade tests do.
	await injectCashAndReload(page, 1_000_000);

	await openMapMenuItem(page, /industry city map/i);
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const industryCanvas = await expectIndustryMapReady(page);

	// The empty city opens near the resource district; zoom out to reveal both rail endpoints.
	const mapBox = (await industryCanvas.boundingBox())!;
	await page.mouse.move(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
	await page.mouse.wheel(0, 1000);
	await expect(industryCanvas).toHaveAttribute('data-map-zoom', '0.6000');

	const millTile = INDUSTRIAL_BUILD_TILES[0]!;
	const pantryTile = INDUSTRIAL_BUILD_TILES[1]!;

	await buildIndustryBuildingAt(page, industryCanvas, {
		x: millTile.x,
		y: millTile.y,
		buildingName: /build flour mill/i,
		expectedBuildingCount: 1
	});
	await buildIndustryBuildingAt(page, industryCanvas, {
		x: pantryTile.x,
		y: pantryTile.y,
		buildingName: /build pantry works/i,
		expectedBuildingCount: 2
	});

	// Day 1 production: pantry-works has no local flour, no rail connection,
	// and nothing in the shared city inventory, so its whole flour need (6
	// units/day) is imported.
	await advanceSimulationDay(page);
	let game = await waitForAutoSaveDay(page, 2);

	const industryInspector = page.getByRole('dialog', { name: /industry tile details/i });
	await clickCanvasTile(page, industryCanvas, pantryTile.x, pantryTile.y);
	await expect(industryInspector).toBeVisible();
	await industryInspector.locator('.production-log summary').click();
	const pantryDetails = industryInspector.getByRole('region', {
		name: /industrial building details/i
	});
	await expect(
		pantryDetails.getByRole('definition').filter({ hasText: /^Imported inputs$/i })
	).toBeVisible();
	await closeIndustryInspectorIfOpen(page);

	const preRailReport = getLatestReport(game);
	const preRailImportedFlour = sumMaterialMovementQuantity(
		preRailReport.productionReport.importedInputs,
		'flour',
		'import'
	);
	expect(preRailImportedFlour).toBeGreaterThan(0);

	// Build a rail connecting flour-mill (origin) to pantry-works
	// (destination). Both anchors are industrial-district tiles on the same
	// side of the wall described above, so a direct path exists with no
	// waypoints needed. Destination selection is two-step (select target →
	// re-click same building to confirm; see handleRailBuildTileClick).
	await page.getByRole('button', { name: /build rail/i }).click();
	const placementStatus = page.getByRole('status', { name: /placement status/i });
	await expect(placementStatus).toContainText(/select the first building/i);

	await clickCanvasTile(page, industryCanvas, millTile.x, millTile.y);
	await expect(placementStatus).toContainText(/select waypoints, then the destination building/i);

	await clickCanvasTile(page, industryCanvas, pantryTile.x, pantryTile.y);
	// First destination click only previews; confirm cost summary stays visible.
	await expect(placementStatus).toContainText(/new cells/i);
	await clickCanvasTile(page, industryCanvas, pantryTile.x, pantryTile.y);
	await expect(placementStatus).toHaveCount(0);
	await expect(industryCanvas).toHaveAttribute('data-rail-cell-count', /^[1-9]\d*$/);

	// Day 2 production: a freshly-built rail segment is level 1, whose
	// 10 units/day capacity covers pantry-works' whole 6 flour/day need
	// regardless of path length — every unit arrives via rail, no flour is
	// imported, and the status flips from 'imported-inputs' to 'produced'.
	await advanceSimulationDay(page);
	game = await waitForAutoSaveDay(page, 3);

	const postRailReport = getLatestReport(game);
	const postRailImportedFlour = sumMaterialMovementQuantity(
		postRailReport.productionReport.importedInputs,
		'flour',
		'import'
	);
	const railFlourShipments = postRailReport.productionReport.railShipments.filter(
		(shipment) => shipment.materialId === 'flour'
	);
	const railFlourQuantity = railFlourShipments.reduce(
		(total, shipment) => total + shipment.quantity,
		0
	);

	expect(railFlourShipments.length).toBeGreaterThan(0);
	expect(railFlourQuantity).toBeGreaterThan(0);
	expect(postRailImportedFlour).toBe(0);
	expect(Object.keys(postRailReport.productionReport.railUsage).length).toBeGreaterThan(0);

	// With the rail covering its whole flour need the consuming building's
	// status is 'produced', never a synthetic "rail-supplied" status — the
	// spec is explicit that no such status exists.
	await clickCanvasTile(page, industryCanvas, pantryTile.x, pantryTile.y);
	await expect(industryInspector).toBeVisible();
	await industryInspector.locator('.production-log summary').click();
	await expect(
		industryInspector
			.getByRole('region', { name: /industrial building details/i })
			.getByRole('definition')
			.filter({ hasText: /^Produced$/i })
	).toBeVisible();
});

test('city-local inventory keeps multi-city supply, replenishment, reporting, and saves isolated', async ({
	page
}) => {
	test.setTimeout(90_000);
	await installSandboxAutoSave(page, cityLocalInventoryLifecycleGame());

	const stores = await openManagementPanel(page, /stores/i);
	const harborSource = stores.getByRole('combobox', {
		name: 'Local supply source for Harbor City'
	});
	const campusSource = stores.getByRole('combobox', {
		name: 'Local supply source for Campus Junction'
	});
	await expect(harborSource).toHaveValue('__retail_supply_imports_only__');
	await expect(
		stores
			.getByRole('status')
			.filter({ hasText: 'Breadbasket Basin 37 / 200 city inventory used.' })
	).toBeVisible();
	await expect(campusSource).toHaveValue('breadbasket-basin');

	await harborSource.selectOption('industry-city');
	await expect(harborSource).toHaveValue('industry-city');
	await expect
		.poll(async () => (await readAutoSaveGame(page)).retailSupplyAssignments)
		.toEqual([
			{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' },
			{ retailCityId: 'campus-junction', supplyCityId: 'breadbasket-basin' }
		]);
	await expect(campusSource).toHaveValue('breadbasket-basin');
	await stores.getByRole('button', { name: 'Close Stores' }).click();

	// Day 7 is the weekly cadence. Harbor's 0/10 bottled-water position pulls
	// the 6 local units from Industry City, then imports the 4-unit shortfall.
	await advanceSimulationDay(page);
	const postCycle = await waitForAutoSaveDay(page, 8);
	const harborStore = getSavedStoreInCity(postCycle, 'harbor-city');
	const campusStore = getSavedStoreInCity(postCycle, 'campus-junction');
	const harborProductReport = getLatestReport(postCycle)
		.storeReports.find((report) => report.storeId === harborStore.id)
		?.productReports.find((report) => report.productId === 'bottled-water');

	if (!harborProductReport) {
		throw new Error('Missing Harbor City bottled-water replenishment report.');
	}

	expect(harborProductReport).toMatchObject({
		warehouseUnits: 6,
		warehouseValue: 12,
		importedUnits: 4,
		// HPA-502 5a halved the bottled-water import cost (2→1), so the 4-unit
		// shortfall costs 4 instead of 8.
		importCost: 1,
		importSpend: 4
	});
	// HPA-502 5a founding breadth-2 gives every convenience store a second
	// founding category (Snacks), so both cities' stores carry and refill it.
	expect(harborStore.products).toMatchObject([
		{
			productId: 'bottled-water',
			lots: [{ receivedDay: 7, quantity: 10 }],
			reorderThreshold: 1,
			targetStock: 10
		},
		{
			productId: 'snacks',
			lots: [{ receivedDay: 7, quantity: 10 }],
			reorderThreshold: 1,
			targetStock: 10
		}
	]);
	expect(campusStore.products).toMatchObject([
		{
			productId: 'bottled-water',
			lots: [{ receivedDay: 1, quantity: 50 }],
			reorderThreshold: 1,
			targetStock: 50
		},
		{
			productId: 'snacks',
			lots: [{ receivedDay: 1, quantity: 50 }],
			reorderThreshold: 1,
			targetStock: 50
		}
	]);
	// HPA-502 breadth-2: the day-7 pull pass now also queries Snacks against
	// Industry City (0 available), recording the empty key alongside the
	// drawn-down bottled-water position.
	expect(getSavedCityInventory(postCycle, 'industry-city')).toEqual({
		cityId: 'industry-city',
		materials: { 'bottled-water': 0, snacks: 0 }
	});
	expect(getSavedCityInventory(postCycle, 'breadbasket-basin')).toEqual({
		cityId: 'breadbasket-basin',
		materials: { 'bottled-water': 37 }
	});
	expect(postCycle.retailSupplyAssignments).toEqual([
		{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' },
		{ retailCityId: 'campus-junction', supplyCityId: 'breadbasket-basin' }
	]);

	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();
	const productionCloseInventory = reports.getByRole('region', {
		name: 'Production-close inventory (before retail replenishment)'
	});
	const currentInventory = reports.getByRole('region', {
		name: 'Current city inventory (after the latest replenishment)'
	});
	const cityAttributedMovements = reports.getByRole('region', {
		name: 'City-attributed movements'
	});
	await expect(productionCloseInventory).toBeVisible();
	await expect(
		productionCloseInventory.getByText('Industry City: 6 / 400 city inventory used.', {
			exact: true
		})
	).toBeVisible();
	await expect(
		productionCloseInventory.getByText('Breadbasket Basin: 37 / 200 city inventory used.', {
			exact: true
		})
	).toBeVisible();
	await expect(currentInventory).toBeVisible();
	await expect(
		currentInventory.getByText('Industry City: 0 / 400 city inventory used.', { exact: true })
	).toBeVisible();
	await expect(
		currentInventory.getByText('Breadbasket Basin: 37 / 200 city inventory used.', {
			exact: true
		})
	).toBeVisible();
	await expect(
		cityAttributedMovements.getByText('Local supply — Industry City → Harbor City: 6 units', {
			exact: true
		})
	).toBeVisible();
	// Snacks has no Industry City stock, so the store-wide external imports
	// total is Bottled Water's 4 units plus Snacks' 10 imported units.
	await expect(
		cityAttributedMovements.getByText('External imports — Harbor City: 14 units', { exact: true })
	).toBeVisible();
	await reports.getByRole('button', { name: 'Close Reports' }).click();

	await openSaves(page);
	const savePanel = page.getByRole('dialog', { name: /saves/i });
	await savePanel.getByRole('textbox', { name: /slot name/i }).fill('City local lifecycle');
	await savePanel.getByRole('button', { name: /save slot/i }).click();
	await expect(page.getByText('Saved City local lifecycle', { exact: true })).toBeVisible();

	const savedSnapshot = await readBrowserSaveSnapshot(page);
	const savedManualSlot = savedSnapshot.manualSlots.find(
		(slot) => slot.metadata.name === 'City local lifecycle'
	);
	if (!savedManualSlot) {
		throw new Error('Missing saved City local lifecycle manual slot.');
	}
	expect(savedManualSlot.game.retailSupplyAssignments).toEqual([
		{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' },
		{ retailCityId: 'campus-junction', supplyCityId: 'breadbasket-basin' }
	]);
	expect(getSavedCityInventory(savedManualSlot.game, 'industry-city')).toEqual({
		cityId: 'industry-city',
		// Same post-cycle shape as the live auto-save: the breadth-2 pull pass
		// records the queried-but-empty Snacks key.
		materials: { 'bottled-water': 0, snacks: 0 }
	});
	expect(getSavedCityInventory(savedManualSlot.game, 'breadbasket-basin')).toEqual({
		cityId: 'breadbasket-basin',
		materials: { 'bottled-water': 37 }
	});

	await replaceBrowserAutoSave(page, cityLocalInventoryLifecycleGame());
	const divergentAutoSave = await readAutoSaveGame(page);
	expect(divergentAutoSave.retailSupplyAssignments).toEqual([
		{ retailCityId: 'harbor-city', supplyCityId: null },
		{ retailCityId: 'campus-junction', supplyCityId: 'breadbasket-basin' }
	]);
	expect(getSavedCityInventory(divergentAutoSave, 'industry-city')).toEqual({
		cityId: 'industry-city',
		materials: { 'bottled-water': 6 }
	});
	await savePanel.getByRole('button', { name: /^close$/i }).click();

	await page.reload();
	await openSaves(page);
	await expect(savePanel.getByRole('heading', { name: 'City local lifecycle' })).toBeVisible();
	await savePanel.getByRole('button', { name: /^load$/i }).click();
	await expect(page.getByText('Loaded City local lifecycle', { exact: true })).toBeVisible();
	await savePanel.getByRole('button', { name: /^close$/i }).click();
	await expectRetailMapReady(page);

	// Manual Load replaces the live game but intentionally does not rewrite the
	// divergent auto-save. Verify the rendered game, not the stale auto-save record.
	const reloadedStores = await openManagementPanel(page, /stores/i);
	await expect(
		reloadedStores.getByRole('combobox', { name: 'Local supply source for Harbor City' })
	).toHaveValue('industry-city');
	await expect(
		reloadedStores.getByRole('combobox', { name: 'Local supply source for Campus Junction' })
	).toHaveValue('breadbasket-basin');
	await expect(
		reloadedStores
			.getByRole('status')
			.filter({ hasText: 'Industry City 0 / 400 city inventory used.' })
	).toBeVisible();
	await expect(
		reloadedStores
			.getByRole('status')
			.filter({ hasText: 'Breadbasket Basin 37 / 200 city inventory used.' })
	).toBeVisible();
	await reloadedStores.getByRole('button', { name: 'Close Stores' }).click();

	const reloadedReports = await openManagementPanel(page, /reports/i);
	await reloadedReports.getByTestId('report-details-toggle').click();
	const reloadedCurrentInventory = reloadedReports.getByRole('region', {
		name: 'Current city inventory (after the latest replenishment)'
	});
	const reloadedCityAttributedMovements = reloadedReports.getByRole('region', {
		name: 'City-attributed movements'
	});
	await expect(
		reloadedCurrentInventory.getByText('Current city inventory (after the latest replenishment)', {
			exact: true
		})
	).toBeVisible();
	await expect(
		reloadedCurrentInventory.getByText('Industry City: 0 / 400 city inventory used.', {
			exact: true
		})
	).toBeVisible();
	await expect(
		reloadedCurrentInventory.getByText('Breadbasket Basin: 37 / 200 city inventory used.', {
			exact: true
		})
	).toBeVisible();
	await expect(
		reloadedCityAttributedMovements.getByText(
			'Local supply — Industry City → Harbor City: 6 units',
			{
				exact: true
			}
		)
	).toBeVisible();
});

test('logistics manual inter-city transfer completes with inline validation and report evidence', async ({
	page
}) => {
	test.setTimeout(90_000);
	await installSandboxAutoSave(page, cityLocalInventoryLifecycleGame());

	const logistics = await openManagementPanel(page, /logistics/i);
	await logistics.locator('#logistics-manual-origin').selectOption('industry-city');
	await logistics.locator('#logistics-manual-destination').selectOption('breadbasket-basin');
	await logistics.locator('#logistics-manual-material').selectOption('bottled-water');
	await logistics.locator('#logistics-manual-quantity').fill('2');
	await logistics.getByRole('button', { name: /dispatch transfer/i }).click();

	await expect(logistics.getByRole('status')).toContainText(
		/Quoted lead time: 2 days · transport cost: \$4\. Transfer dispatched\./i
	);
	const inTransitItem = logistics.locator('li[title="Bottled Water → Breadbasket Basin"]');
	await expect(inTransitItem).toBeVisible();
	await expect(inTransitItem).toContainText('2');
	await expect(inTransitItem).toContainText('Arrives 9');
	const transferItem = logistics.locator('li[title="transfer-1 · In transit"]');
	await expect(transferItem).toBeVisible();
	await expect(transferItem).toContainText('Industry City → Breadbasket Basin · Bottled Water · 2');
	const logisticsStatus = logistics.getByRole('region', { name: 'All-time logistics totals' });
	await expect(logisticsStatus).toContainText('0');
	await expect(logisticsStatus).toContainText('$4');

	// The dispatched two units leave four at the origin. A second request for
	// five must be rejected inline and must not create another transfer row.
	await logistics.locator('#logistics-manual-quantity').fill('5');
	await logistics.getByRole('button', { name: /dispatch transfer/i }).click();
	await expect(logistics.getByRole('status')).toContainText(
		/Not enough origin stock for this transfer\./i
	);
	await expect(
		logistics.getByRole('list', { name: /recent transfers/i }).getByRole('listitem')
	).toHaveCount(1);
	await expect(logistics.getByText(/transfer-2/i)).toHaveCount(0);

	await logistics.getByRole('button', { name: 'Close Logistics' }).click();
	await withPausedClock(page, async () => {
		for (let day = 0; day < 3; day += 1) {
			await advanceSimulationDay(page);
		}
	});
	const deliveredGame = await waitForAutoSaveDay(page, 10);
	expect(getSavedCityInventory(deliveredGame, 'industry-city')).toEqual({
		cityId: 'industry-city',
		materials: { 'bottled-water': 4 }
	});
	expect(getSavedCityInventory(deliveredGame, 'breadbasket-basin')).toEqual({
		cityId: 'breadbasket-basin',
		materials: { 'bottled-water': 39 }
	});

	const deliveredLogistics = await openManagementPanel(page, /logistics/i);
	await expect(
		deliveredLogistics.getByText(/No materials are currently in transit/i)
	).toBeVisible();
	const deliveredTransferItem = deliveredLogistics.locator('li[title="transfer-1 · Delivered"]');
	await expect(deliveredTransferItem).toBeVisible();
	await expect(deliveredTransferItem).toContainText(
		'Industry City → Breadbasket Basin · Bottled Water · 2'
	);
	const deliveredLogisticsStatus = deliveredLogistics.getByRole('region', {
		name: 'All-time logistics totals'
	});
	await expect(deliveredLogisticsStatus).toContainText('2');
	await expect(deliveredLogisticsStatus).toContainText('$4');
	await expect(
		deliveredLogistics.locator('#logistics-manual-origin option[value="breadbasket-basin"]')
	).toHaveText('Breadbasket Basin');
	await expect(
		deliveredLogistics.locator('#logistics-manual-origin option[value="breadbasket-basin"]')
	).toHaveAttribute('title', '39 / 200 inventory used.');
	await deliveredLogistics.getByRole('button', { name: 'Close Logistics' }).click();

	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();
	const latestLogistics = reports.getByRole('region', { name: 'Latest-day logistics' });
	await expect(latestLogistics).toBeVisible();
	await expect(latestLogistics.getByText('Delivered units: 2', { exact: true })).toBeVisible();
	await expect(
		latestLogistics.getByText(
			'transfer-1 · Industry City → Breadbasket Basin · Bottled Water · 2 units',
			{
				exact: true
			}
		)
	).toBeVisible();
	await expect(
		latestLogistics.getByText('Scheduled transport cost: $0', { exact: true })
	).toBeVisible();
});

test('logistics recurring route dispatches, delivers, and exposes active/paused operations', async ({
	page
}) => {
	test.setTimeout(90_000);
	await installSandboxAutoSave(page, cityLocalInventoryLifecycleGame());

	const logistics = await openManagementPanel(page, /logistics/i);
	await logistics.getByTestId('route-editor-toggle').click();
	await logistics.locator('#logistics-route-origin').selectOption('industry-city');
	await logistics.locator('#logistics-route-destination').selectOption('breadbasket-basin');
	await logistics.locator('#logistics-route-material').selectOption('bottled-water');
	await expect(logistics.locator('#logistics-route-lead-time')).toHaveValue('2');
	await expect(logistics.locator('#logistics-route-cost')).toHaveValue('2');
	await logistics.locator('#logistics-route-capacity').fill('2');
	await logistics.locator('#logistics-route-frequency').fill('7');
	await logistics.getByRole('button', { name: /create route/i }).click();
	await expect(logistics.getByRole('status')).toContainText(/Recurring route created\./i);

	const routeRow = logistics.locator('#logistics-route-route-1');
	await expect(routeRow).toContainText(/Industry City → Breadbasket Basin/i);
	await expect(routeRow).toContainText(/Active/i);
	await expect(routeRow).toContainText(/Awaiting dispatch/i);
	await logistics.getByRole('button', { name: 'Close Logistics' }).click();

	// The route is due on day 7. Its first dispatch is visible in transit on day 8;
	// day 9 closes without a second dispatch because the route frequency is 7 days.
	await advanceSimulationDay(page);
	await waitForAutoSaveDay(page, 8);
	const afterDispatch = await openManagementPanel(page, /logistics/i);
	const dispatchedRow = afterDispatch.locator('#logistics-route-route-1');
	await expect(dispatchedRow).toContainText(/Active/i);
	await expect(dispatchedRow).toContainText(/In transit 2/i);
	await expect(dispatchedRow).toContainText(/Transport cost\s+\$4/i);
	await afterDispatch.getByRole('button', { name: 'Close Logistics' }).click();

	await withPausedClock(page, async () => {
		for (let day = 0; day < 2; day += 1) {
			await advanceSimulationDay(page);
		}
	});
	const afterDelivery = await waitForAutoSaveDay(page, 10);
	expect(getSavedCityInventory(afterDelivery, 'industry-city')).toEqual({
		cityId: 'industry-city',
		materials: { 'bottled-water': 4 }
	});
	expect(getSavedCityInventory(afterDelivery, 'breadbasket-basin')).toEqual({
		cityId: 'breadbasket-basin',
		materials: { 'bottled-water': 39 }
	});

	const deliveredLogistics = await openManagementPanel(page, /logistics/i);
	const deliveredRow = deliveredLogistics.locator('#logistics-route-route-1');
	await expect(deliveredRow).toContainText(/Active/i);
	await expect(deliveredRow).toContainText(/In transit 0/i);
	await expect(deliveredRow).toContainText(/Delivered\s+2/i);
	await expect(deliveredRow).toContainText(/Transport cost\s+\$4/i);
	await deliveredLogistics.getByRole('button', { name: 'Close Logistics' }).click();

	await openMapMenuItem(page, /world map/i);
	const worldMap = page.getByRole('region', { name: /world map/i });
	await expect(worldMap).toBeVisible();
	const routeButton = worldMap.getByRole('button', {
		name: /industry city to breadbasket basin/i
	});
	await routeButton.focus();
	await routeButton.press('Enter');
	const routeInspector = page.getByRole('dialog', { name: /logistics route inspector/i });
	await expect(routeInspector).toBeVisible();
	await expect(routeInspector).toContainText(/Industry City → Breadbasket Basin/i);
	await expect(routeInspector).toContainText(/Bottled Water/i);
	await expect(routeInspector.getByText('Active', { exact: true })).toBeVisible();
	await expect(
		routeInspector.getByText('Route capacity constrained', { exact: true })
	).toBeVisible();
	await expect(routeInspector.getByText('Every 7 days', { exact: true })).toBeVisible();
	await expect(routeInspector.getByText('2 days', { exact: true }).first()).toBeVisible();
	await expect(routeInspector.getByText('Day 14', { exact: true })).toBeVisible();
	await expect(routeInspector.getByTestId('route-delivered-total')).toHaveText('2');
	await expect(routeInspector.getByTestId('route-in-transit-total')).toHaveText('0');

	await routeInspector.getByRole('button', { name: /manage route/i }).click();
	const managedLogistics = page.getByRole('dialog', { name: /^logistics$/i });
	await expect(managedLogistics).toBeVisible();
	const managedRouteRow = managedLogistics.locator('#logistics-route-route-1');
	await expect(managedRouteRow).toBeFocused();

	await managedRouteRow.getByRole('button', { name: /pause route/i }).click();
	await expect(managedLogistics.getByRole('status')).toContainText(/Recurring route paused\./i);
	await expect(managedRouteRow).toContainText(/Paused/i);
	await expect(managedRouteRow.getByRole('button', { name: /resume route/i })).toBeVisible();
	await managedRouteRow.getByRole('button', { name: /resume route/i }).click();
	await expect(managedLogistics.getByRole('status')).toContainText(/Recurring route resumed\./i);
	await expect(managedRouteRow).toContainText(/Active/i);
	await expect(managedRouteRow.getByRole('button', { name: /pause route/i })).toBeVisible();

	await managedLogistics.getByRole('button', { name: 'Close Logistics' }).click();
	const worldRoute = worldMap.getByTestId('world-logistics-route-route-1');
	await expect(worldRoute).toHaveAttribute('data-state', 'active');
	await expect(worldRoute.locator('line')).not.toHaveAttribute('stroke-dasharray', '6 4');
});

test('inspector clearance keeps route, retail, and industry actions clear of the control desk', async ({
	page
}) => {
	test.setTimeout(90_000);
	await page.setViewportSize({ width: 1000, height: 800 });
	await installSandboxAutoSave(page, logisticsRouteNavigationGame());

	const desk = page.getByLabel('Control desk');
	const managementLaunchers = desk.getByRole('group', { name: /management/i });
	await expect(managementLaunchers.getByRole('button')).toHaveCount(9);

	await openMapMenuItem(page, /world map/i);
	const worldMap = page.getByRole('region', { name: /world map/i });
	await expect(worldMap).toBeVisible();
	const routeButton = worldMap.getByRole('button', {
		name: /industry city to breadbasket basin/i
	});
	await routeButton.focus();
	await routeButton.press('Enter');
	const routeInspector = page.getByRole('dialog', { name: /logistics route inspector/i });
	await expect(routeInspector).toBeVisible();
	const manageRoute = routeInspector.getByRole('button', { name: /manage route/i });
	await expectActionClearOfControlDesk(page, manageRoute);
	await manageRoute.click();
	await expect(page.getByRole('dialog', { name: /^logistics$/i })).toBeVisible();
	await page
		.getByRole('dialog', { name: /^logistics$/i })
		.getByRole('button', { name: 'Close Logistics' })
		.click();

	await page.keyboard.press('1');
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	const retailCanvas = await expectRetailMapReady(page);
	const starterStore = (await readAutoSaveGame(page)).stores[0];
	if (!starterStore) {
		throw new Error('Missing starter store for inspector clearance');
	}
	// Select the exposed lower tile of the 2x2 store; its top row sits under the status bar.
	await clickCanvasTile(page, retailCanvas, starterStore.mapX + 1, starterStore.mapY + 1);
	const retailInspector = page.getByRole('dialog', { name: /tile details/i });
	await expect(retailInspector).toBeVisible();
	const openDetails = retailInspector.getByRole('button', { name: /open details/i });
	await expectActionClearOfControlDesk(page, openDetails);
	await openDetails.click();
	await expect(page.locator('[role="dialog"][aria-modal="true"]')).toBeVisible();
	await page.keyboard.press('Escape');

	await page.keyboard.press('2');
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();
	const industryCanvas = await expectIndustryMapReady(page);
	const inspectorBuildingTile = INDUSTRIAL_BUILD_TILES[0]!;
	await clickCanvasTile(page, industryCanvas, inspectorBuildingTile.x, inspectorBuildingTile.y);
	const industryInspector = page.getByRole('dialog', { name: /industry tile details/i });
	await expect(industryInspector).toBeVisible();
	await expect(
		industryInspector.getByRole('region', { name: /industrial building details/i })
	).toBeVisible();
	const closeIndustry = industryInspector.getByRole('button', {
		name: /close industry tile inspector/i
	});
	await expectActionClearOfControlDesk(page, closeIndustry);
	await closeIndustry.click();
	await expect(industryInspector).toHaveCount(0);
});

test('logistics route navigation', async ({ page }) => {
	test.setTimeout(90_000);
	await installSandboxAutoSave(page, logisticsRouteNavigationGame());
	// The exact route fixture opens both industry endpoints. Reveal a separate
	// retail city so the first click stays on the world map and shows its city
	// inspector before the route selection replaces it.
	await revealCityAndGrantFunds(page, 'garden-borough');

	await page.getByRole('button', { name: /^menu$/i }).click();
	await page
		.getByRole('dialog', { name: /^menu$/i })
		.getByRole('button', { name: /world map/i })
		.click();
	const worldMap = page.getByRole('region', { name: /world map/i });
	await expect(worldMap).toBeVisible();

	await page.getByRole('button', { name: /^\d+ alerts?$/i }).click();
	const alertsList = page.getByRole('group', { name: /alerts list/i });
	await expect(alertsList).toBeVisible();
	const routeCapacityAlert = alertsList.getByRole('button', { name: /route capacity/i });
	await expect(routeCapacityAlert).toBeVisible();
	await routeCapacityAlert.click();
	const alertRouteInspector = page.getByRole('dialog', { name: /logistics route inspector/i });
	await expect(alertRouteInspector).toBeVisible();
	await expect(alertRouteInspector).toContainText(/industry city/i);
	await expect(alertRouteInspector).toContainText(/breadbasket basin/i);
	await alertRouteInspector.getByRole('button', { name: /close/i }).click();
	await expect(alertRouteInspector).toHaveCount(0);

	const cityGroup = worldMap.locator('.world-city-group');
	await cityGroup.getByRole('button', { name: /garden borough/i }).click();
	const cityInspector = worldMap.getByRole('dialog', { name: /city details/i });
	await expect(cityInspector).toBeVisible();

	const routeButton = worldMap.getByRole('button', {
		name: /industry city to breadbasket basin/i
	});
	await routeButton.focus();
	await routeButton.press('Enter');
	const routeInspector = page.getByRole('dialog', { name: /logistics route inspector/i });
	await expect(routeInspector).toBeVisible();
	await expect(cityInspector).toHaveCount(0);

	await page.keyboard.press('1');
	await expect(routeInspector).toHaveCount(0);

	await page.keyboard.press('3');
	await expect(worldMap).toBeVisible();
	const returningRouteButton = worldMap.getByRole('button', {
		name: /industry city to breadbasket basin/i
	});
	await returningRouteButton.focus();
	await returningRouteButton.press('Enter');
	await expect(routeInspector).toBeVisible();
	await routeInspector.getByRole('button', { name: /manage route/i }).click();

	const logisticsPanel = page.getByRole('dialog', { name: /^logistics$/i });
	await expect(logisticsPanel).toBeVisible();
	await expect(page.locator('#logistics-route-route-1')).toBeFocused();

	await logisticsPanel.getByRole('button', { name: /remove route/i }).click();
	await expect(logisticsPanel.getByText(/recurring route removed/i)).toBeVisible();
	await expect(page.getByRole('dialog', { name: /logistics route inspector/i })).toHaveCount(0);
	await expect(page.locator('#logistics-route-route-1')).toHaveCount(0);
});

function freightDecisionArticle(panel: Locator, page: Page): Locator {
	return panel
		.getByRole('region', { name: 'Decision Queue' })
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: 'Freight disruption' }) });
}

function activeFreightModifierCard(panel: Locator, explanation: string): Locator {
	return panel
		.getByRole('region', { name: 'Active modifiers' })
		.getByRole('article', { name: 'Freight disruption' })
		.filter({ hasText: explanation });
}

test('freight disruption lifecycle closes through dispatch, pause/edit/resume, and recovery', async ({
	page
}) => {
	test.setTimeout(120_000);
	await page.setViewportSize({ width: 1200, height: 1000 });
	await installSandboxAutoSave(page, freightDisruptionLifecycleGame());

	// Step 2: the unresolved decision names the concrete route — origin,
	// destination, material, and route id are all visible pre-resolution.
	let decisions = await openManagementPanel(page, 'Decisions');
	const freightDecision = freightDecisionArticle(decisions, page);
	await expect(freightDecision).toContainText(
		'Shipments of Bottled Water between Industry City and Breadbasket Basin are disrupted.'
	);
	await expect(freightDecision).toContainText('route route-1');
	await expect(freightDecision.getByRole('button', { name: /^Accept delay/ })).toBeEnabled();
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	// Step 5 (first half): pause the route first. The materialized decision
	// targeting the now-paused route remains resolvable, and resolution
	// activates the modifiers while the route is paused.
	const logistics = await openManagementPanel(page, /logistics/i);
	const routeRow = logistics.locator('#logistics-route-route-1');
	await expect(routeRow).toContainText(/Industry City → Breadbasket Basin/i);
	await routeRow.getByRole('button', { name: /^Pause route$/i }).click();
	await expect(logistics.getByRole('status')).toContainText(/Recurring route paused\./i);
	await expect(routeRow).toContainText(/Paused/i);
	await logistics.getByRole('button', { name: 'Close Logistics', exact: true }).click();

	decisions = await openManagementPanel(page, 'Decisions');
	const pausedTargetDecision = freightDecisionArticle(decisions, page);
	await expect(pausedTargetDecision).toBeVisible();
	await expect(pausedTargetDecision.getByRole('button', { name: /^Accept delay/ })).toBeEnabled();
	await pausedTargetDecision.getByRole('button', { name: /^Accept delay/ }).click();

	// Pausing does not delete the modifier: both accept-delay modifiers are
	// active and persisted while the route stays paused.
	await expect
		.poll(async () => (await readAutoSaveGame(page)).events.activeModifiers.length)
		.toBe(2);
	let saved = await readAutoSaveGame(page);
	expect(saved.events.activeModifiers.map((modifier) => modifier.effect.kind).sort()).toEqual([
		'route-capacity-multiplier',
		'route-lead-time-adjustment'
	]);
	expect(saved.logistics.recurringRoutes[0]).toMatchObject({ state: 'paused' });

	// Step 3: active presentation — Active Modifiers cards name the concrete
	// route and the base → effective values; the world route is disrupted.
	const leadCard = activeFreightModifierCard(
		decisions,
		'Lead time +1 day on this route for three days.'
	);
	await expect(leadCard).toContainText('Route: Industry City → Breadbasket Basin · Bottled Water');
	await expect(leadCard).toContainText('Lead time: 2 → 3 days');
	await expect(leadCard).toContainText('Starts day 5');
	await expect(leadCard).toContainText('Expires after day 7');
	await expect(leadCard).toContainText('3 days remaining');
	const capacityCard = activeFreightModifierCard(
		decisions,
		'Capacity ×0.75 on this route for three days.'
	);
	await expect(capacityCard).toContainText('Capacity: 2 → 1 units');
	await decisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	await openMapMenuItem(page, /world map/i);
	const worldMap = page.getByRole('region', { name: /world map/i });
	await expect(worldMap).toBeVisible();
	const worldRoute = worldMap.getByTestId('world-logistics-route-route-1');
	await expect(worldRoute).toHaveAttribute('data-disrupted', 'true');

	// The existing event-modifier alert navigates to the world route inspector.
	await page.getByRole('button', { name: /^\d+ alerts?$/i }).click();
	const alertsList = page.getByRole('group', { name: 'Alerts list' });
	const modifierAlert = alertsList.getByRole('button', {
		name: 'Active modifier: Freight disruption',
		exact: true
	});
	await expect(modifierAlert).toBeVisible();
	await modifierAlert.click();
	const routeInspector = page.getByRole('dialog', { name: /logistics route inspector/i });
	await expect(routeInspector).toBeVisible();
	await expect(routeInspector).toContainText(/Industry City → Breadbasket Basin/i);
	await routeInspector.getByRole('button', { name: /close/i }).click();
	await expect(routeInspector).toHaveCount(0);

	// Step 5 (second half): edit the base route while the modifier is active,
	// then resume. The Active Modifiers card re-derives against the edited
	// base, and the next dispatch combines edited base × still-active modifier.
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	const editedLogistics = await openManagementPanel(page, /logistics/i);
	const editedRow = editedLogistics.locator('#logistics-route-route-1');
	await expect(editedRow).toContainText(/Paused/i);
	await editedRow.getByRole('button', { name: /^Edit route$/i }).click();
	await expect(editedLogistics.locator('#logistics-route-capacity')).toHaveValue('2');
	await editedLogistics.locator('#logistics-route-capacity').fill('4');
	await editedLogistics
		.locator('#logistics-route-form')
		.getByRole('button', { name: /^Save route changes$/i })
		.click();
	await expect(editedLogistics.getByRole('status')).toContainText(/Recurring route updated\./i);
	await editedRow.getByRole('button', { name: /^Resume route$/i }).click();
	await expect(editedLogistics.getByRole('status')).toContainText(/Recurring route resumed\./i);
	await expect
		.poll(async () => (await readAutoSaveGame(page)).events.activeModifiers.length)
		.toBe(2);
	saved = await readAutoSaveGame(page);
	expect(saved.logistics.recurringRoutes[0]).toMatchObject({
		capacity: 4,
		leadTimeDays: 2,
		state: 'active',
		nextDispatchOnDay: 6
	});

	// The plan-mandated pause direction: pausing while the modifiers are
	// already active must not purge the route-scoped modifiers, and a later
	// resume keeps them active.
	await editedRow.getByRole('button', { name: /^Pause route$/i }).click();
	await expect(editedLogistics.getByRole('status')).toContainText(/Recurring route paused\./i);
	saved = await readAutoSaveGame(page);
	expect(saved.events.activeModifiers.map((modifier) => modifier.id)).toEqual([
		'event-modifier-1',
		'event-modifier-2'
	]);
	expect(saved.logistics.recurringRoutes[0]).toMatchObject({ state: 'paused' });
	await editedRow.getByRole('button', { name: /^Resume route$/i }).click();
	await expect(editedLogistics.getByRole('status')).toContainText(/Recurring route resumed\./i);
	await expect
		.poll(async () => (await readAutoSaveGame(page)).events.activeModifiers.length)
		.toBe(2);

	await editedLogistics.getByRole('button', { name: 'Close Logistics', exact: true }).click();

	const resumedDecisions = await openManagementPanel(page, 'Decisions');
	await expect(
		activeFreightModifierCard(resumedDecisions, 'Capacity ×0.75 on this route for three days.')
	).toContainText('Capacity: 4 → 3 units');
	await resumedDecisions.getByRole('button', { name: 'Close Decisions', exact: true }).click();

	// Step 4: close through the affected dispatch. The order's arrival day and
	// cost are fixed at dispatch and the attempt persists modifierImpacts with
	// the edited baseline.
	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 6);
	expect(getLatestReport(saved).modifierLifecycle).toEqual([
		{ status: 'activated', modifier: expect.objectContaining({ id: 'event-modifier-1' }) },
		{ status: 'activated', modifier: expect.objectContaining({ id: 'event-modifier-2' }) }
	]);
	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 7);
	const affectedReport = getLatestReport(saved);
	expect(saved.logistics.transferOrders).toEqual([
		expect.objectContaining({
			id: 'transfer-1',
			quantity: 3,
			arrivalOnDay: 9,
			transportCost: 6,
			status: 'in-transit'
		})
	]);
	const affectedAttempt = affectedReport.logistics.routeDispatchAttempts[0];
	expect(affectedAttempt).toMatchObject({
		routeId: 'route-1',
		capacity: 3,
		baselineCapacity: 4,
		dispatchedQuantity: 3,
		transportCost: 6,
		transferOrderId: 'transfer-1',
		dispatchSuspended: false
	});
	expect(affectedAttempt.modifierImpacts).toEqual([
		expect.objectContaining({
			effectKind: 'route-lead-time-adjustment',
			baselineLeadTimeDays: 2,
			effectiveLeadTimeDays: 3
		}),
		expect.objectContaining({
			effectKind: 'route-capacity-multiplier',
			baselineCapacity: 4,
			effectiveCapacity: 3,
			baselineDispatchedQuantity: 4,
			effectiveDispatchedQuantity: 3
		})
	]);
	expect(saved.events.activeModifiers.map((modifier) => modifier.id)).toEqual([
		'event-modifier-1',
		'event-modifier-2'
	]);

	// Step 6: close through expiry. The in-transit order stays unchanged, the
	// report records the recovery rows, and the modifier list empties.
	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 8);
	const expiryReport = getLatestReport(saved);
	expect(expiryReport.modifierLifecycle).toEqual([
		{ status: 'expired', modifier: expect.objectContaining({ id: 'event-modifier-1' }) },
		{ status: 'expired', modifier: expect.objectContaining({ id: 'event-modifier-2' }) }
	]);
	expect(expiryReport.logistics.modifierRecoveries).toEqual([
		expect.objectContaining({
			effectKind: 'route-lead-time-adjustment',
			disruptedLeadTimeDays: 3,
			recoveredLeadTimeDays: 2
		}),
		expect.objectContaining({
			effectKind: 'route-capacity-multiplier',
			disruptedCapacity: 3,
			recoveredCapacity: 4
		})
	]);
	expect(saved.events.activeModifiers).toEqual([]);
	expect(saved.logistics.transferOrders[0]).toMatchObject({
		id: 'transfer-1',
		quantity: 3,
		arrivalOnDay: 9,
		transportCost: 6
	});

	const reports = await openManagementPanel(page, /reports/i);
	await reports.getByTestId('report-details-toggle').click();
	await expect(reports.getByText('Modifier recoveries', { exact: true })).toBeVisible();
	await expect(
		reports.getByText('Route route-1 lead time recovered: 3 days → 2 days', { exact: true })
	).toBeVisible();
	await expect(
		reports.getByText('Route route-1 capacity recovered: 3 → 4', { exact: true })
	).toBeVisible();
	await reports.getByRole('button', { name: 'Close Reports', exact: true }).click();

	// The disrupted marker clears once no route modifier contributes.
	await openMapMenuItem(page, /world map/i);
	await expect(worldMap).toBeVisible();
	await expect(worldMap.getByTestId('world-logistics-route-route-1')).toHaveAttribute(
		'data-disrupted',
		'false'
	);

	// The current route returns to the edited base behavior with no stale
	// restoration: the next dispatch uses capacity 4 / lead 2 / cost 2 and
	// carries no modifier impacts.
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 9);
	const recoveredAttempt = getLatestReport(saved).logistics.routeDispatchAttempts[0];
	expect(saved.logistics.transferOrders[1]).toMatchObject({
		id: 'transfer-2',
		quantity: 4,
		arrivalOnDay: 10,
		transportCost: 8,
		status: 'in-transit'
	});
	expect(recoveredAttempt).toMatchObject({
		capacity: 4,
		baselineCapacity: 4,
		dispatchedQuantity: 4,
		transportCost: 8,
		dispatchSuspended: false
	});
	expect(recoveredAttempt.modifierImpacts).toEqual([]);
	expect(getLatestReport(saved).logistics.modifierRecoveries).toEqual([]);
	expect(saved.logistics.recurringRoutes[0]).toMatchObject({
		capacity: 4,
		leadTimeDays: 2,
		transportCostPerUnit: 2
	});

	// The in-transit order from the disruption window still arrives with its
	// immutable quantity and cost.
	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 10);
	expect(saved.logistics.transferOrders[0]).toMatchObject({
		id: 'transfer-1',
		status: 'delivered',
		quantity: 3,
		transportCost: 6
	});
	expect(getLatestReport(saved).logistics.arrivals).toContainEqual(
		expect.objectContaining({ transferOrderId: 'transfer-1', quantity: 3 })
	);
});

test('sandbox progression claims tier 1 once, grants +1 store cap, and survives reload', async ({
	page
}) => {
	test.slow();
	await page.goto('/');

	// Found the company through the real UI (free founding store, fixed
	// starter seed), then seed cash for the claimable book value (see
	// `grantSandboxFunds` for why) and open the second store through the map.
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});
	await grantSandboxFunds(page, 150_000);
	await buildRetailStoreAt(page, {
		x: 3,
		y: 6,
		storeTypeName: /build electronics & games/i,
		expectedStoreCount: 2
	});

	// Pre-claim: starter cap intact, ladder shows tier 1 as the next milestone.
	let saved = await readAutoSaveGame(page);
	expect(saved.storeCap).toBe(3);
	expect(saved.progression.claims).toEqual([]);
	const dashboard = await openManagementPanel(page, /dashboard/i);
	const ladder = dashboard.locator('#sandbox-progression');
	await expect(ladder.getByRole('heading', { name: 'Company progression' })).toBeVisible();
	await expect(ladder).toContainText('Next milestone: Local Shop');
	await dashboard.getByRole('button', { name: /close dashboard/i }).click();

	// Day settlement snapshots the book value and the same commit claims tier 1
	// inside the route's commitMutation: exactly one notice and +1 store cap.
	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 2);
	expect(saved.storeCap).toBe(4);
	expect(saved.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: 2 }]);
	expect(saved.reports.at(-1)!.companyBookValueAfter).toBeGreaterThanOrEqual(70_000);

	const decisions = await openManagementPanel(page, 'Decisions');
	const claimNotices = decisions
		.locator('article[data-decision-kind="system"]')
		.filter({ has: page.getByRole('heading', { name: 'Milestone reached' }) });
	await expect(claimNotices).toHaveCount(1);
	await expect(claimNotices.first()).toContainText('Local Shop claimed');
	await expect(claimNotices.first()).toContainText('+$25,000');
	await decisions.getByRole('button', { name: /close decisions/i }).click();

	await openManagementPanel(page, /dashboard/i);
	await expect(ladder).toContainText('Next milestone: Neighborhood Chain');
	await page.getByRole('button', { name: /close dashboard/i }).click();

	// Reload keeps the receipt, the raised cap, and the single notice — the
	// reward is exact-once, never re-issued by resume.
	await page.reload();
	await openSaves(page);
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^resume$/i })
		.click();
	await page
		.getByRole('dialog', { name: /saves/i })
		.getByRole('button', { name: /^close$/i })
		.click();
	await pauseActiveSimulation(page);

	saved = await readAutoSaveGame(page);
	expect(saved.day).toBe(2);
	expect(saved.storeCap).toBe(4);
	expect(saved.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: 2 }]);

	await advanceSimulationDay(page);
	saved = await waitForAutoSaveDay(page, 3);
	// Fixed point through a real command: no second claim, no duplicate notice,
	// and the cap keeps its single +1 step.
	expect(saved.storeCap).toBe(4);
	expect(saved.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: 2 }]);
	const decisionsAfterReload = await openManagementPanel(page, 'Decisions');
	await expect(
		decisionsAfterReload
			.locator('article[data-decision-kind="system"]')
			.filter({ has: page.getByRole('heading', { name: 'Milestone reached' }) })
	).toHaveCount(1);
});

for (const definition of SCENARIO_CATALOG) {
	test(`scenario ${definition.id} start and reload round trip preserve the authored store cap and hide the ladder`, async ({
		page
	}) => {
		const i18n = createI18n('en');
		const title = i18n.t(definition.titleKey);
		const authoredCap = definition.start.overrides.storeCap;
		expect(authoredCap).toBeDefined();

		// Open the Dashboard from the hamburger menu: on day 1 the scenario
		// status strip's risk list overlays the side dock's hit targets, while
		// the menu popover owns its own hit target (narrow-viewport path).
		const openDashboard = async () => {
			await page.getByTestId('game-menu-trigger').click();
			const menuManagement = page.getByRole('group', { name: /management panels/i });
			await expect(menuManagement).toBeVisible();
			await menuManagement.getByRole('button', { name: /dashboard/i }).click();
			const dashboard = page.getByRole('dialog', { name: /dashboard/i });
			await expect(dashboard).toBeVisible();
			return dashboard;
		};

		await page.goto('/');
		await openChallengeCatalog(page);
		await challengeCard(page, title)
			.getByRole('button', { name: `Start ${title}`, exact: true })
			.click();
		await pauseActiveSimulation(page);
		await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'scenario');

		const assertScenarioRoundTripState = async () => {
			const snapshot = await readChallengeSnapshot(page);
			const run = snapshot.activeRunsByScenarioId[definition.id];
			expect(run?.game).toMatchObject({
				storeCap: authoredCap,
				// Scenario mode never claims progression tiers.
				progression: { claims: [] }
			});
			const dashboard = await openDashboard();
			await expect(dashboard.locator('#sandbox-progression')).toHaveCount(0);
			await dashboard.getByRole('button', { name: /close dashboard/i }).click();
			await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);
		};
		await assertScenarioRoundTripState();

		// Reload auto-resumes the active run and the authored cap survives.
		await page.reload();
		await expectRetailMapReady(page);
		await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'scenario');
		await assertScenarioRoundTripState();
	});
}

test('sandbox city opening stacks world bonus, milestone, and claim steps onto a custom cap', async ({
	page
}) => {
	test.slow();
	await page.goto('/');

	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build convenience store/i,
		expectedStoreCount: 1
	});
	// Custom-cap helper still works with progression on the branch.
	await revealCityAndGrantFunds(page, 'campus-junction', 150_000, 4);

	// Open the revealed city from the world map and build its first store
	// (same flow as the existing revealed-city journey above).
	await openMapMenuItem(page, /world map/i);
	await page.getByRole('button', { name: /campus junction/i }).click();
	await page.getByRole('button', { name: /open for/i }).click();
	await page.getByRole('button', { name: /campus junction/i }).click();
	await openMapMenuItem(page, /retail city map/i);
	await expect(page.getByRole('heading', { name: /campus junction/i })).toBeVisible();
	await buildRetailStoreAt(page, {
		x: 1,
		y: 6,
		storeTypeName: /build electronics & games/i,
		expectedStoreCount: 1
	});

	// The city-opening commit may already claim tier 1 (two stores + cash-rich
	// report on the first settlement); advance until the positive-income
	// milestone lands so every cap contributor is observable. The seeded
	// journey fires it on day 2.
	let saved = await readAutoSaveGame(page);
	await withPausedClock(page, async () => {
		for (let expectedDay = saved.day + 1; expectedDay <= 5; expectedDay += 1) {
			await advanceSimulationDay(page);
			saved = await waitForAutoSaveDay(page, expectedDay);
			if (saved.world.claimedMilestoneIds.includes('positive-income-store-cap')) break;
		}
	});

	// Cap ledger on the custom base of 4: +1 campus-junction opening bonus,
	// +1 positive-income milestone, +1 tier-1 progression claim.
	expect(saved.storeCap).toBe(7);
	expect(saved.progression.claims).toEqual([{ tierId: 'local-shop', claimedOnDay: 2 }]);
	expect(saved.world.claimedMilestoneIds).toContain('positive-income-store-cap');
	expect(saved.stores.length).toBeLessThanOrEqual(saved.storeCap);
	expect(saved.reports.some((report) => report.companyBookValueAfter >= 70_000)).toBe(true);
});

test('scenario world map selects opened cities but never opens revealed ones, preserving the authored store cap', async ({
	page
}) => {
	// Local Lifeline is the scenario counterpart of the sandbox city-opening
	// journey: it starts at the authored storeCap 1 with industry-city already
	// opened (it hosts the authored pump/warehouse), while the shared
	// world-progress refresh reveals breadbasket-basin without opening it. No
	// scenario lists openWorldCity in allowedCommands, so the world map must
	// refuse every opening while still selecting already-opened cities.
	await page.goto('/');
	await openChallengeCatalog(page);
	await challengeCard(page, 'Local Lifeline')
		.getByRole('button', { name: 'Start Local Lifeline', exact: true })
		.click();
	await pauseActiveSimulation(page);
	await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'scenario');
	await expect(challengeStatus(page)).toContainText('Local Lifeline · Ranked');

	// Scenario content excludes breadbasket-basin, so its world-map card shows
	// the unavailable marker instead of an open affordance, and the sandbox
	// journey's "Open for …" button must not exist anywhere in scenario mode.
	await openMapMenuItem(page, /world map/i);
	await expect(page.getByRole('button', { name: /breadbasket basin/i })).toContainText(
		'Unavailable'
	);
	await expect(page.getByRole('button', { name: /open for/i })).toHaveCount(0);

	// The already-opened industry city still navigates through the real UI...
	await page.getByRole('button', { name: 'Industry City', exact: true }).click();
	await expect(page.getByRole('heading', { name: /industry city/i })).toBeVisible();

	// ...and a legal day settlement neither claims a tier nor moves the cap:
	// scenario mode never claims, and the cap-granting world milestone needs a
	// non-harbor retail city that no scenario can open.
	await advanceChallengeDay(page);
	const snapshot = await readChallengeSnapshot(page);
	const run = snapshot.activeRunsByScenarioId['local-lifeline'];
	expect(run?.game).toMatchObject({
		storeCap: 1,
		progression: { claims: [] }
	});
	// `ScenarioRunRecord.game` is the persisted unknown shape; read the
	// world-milestone evidence through a narrowed view like the round-trip
	// group's saved-shape reads.
	const savedWorld = (run?.game as { world?: { claimedMilestoneIds?: string[] } } | undefined)
		?.world;
	expect(savedWorld?.claimedMilestoneIds).toContain('reveal-breadbasket-basin');
	expect(savedWorld?.claimedMilestoneIds).not.toContain('positive-income-store-cap');

	// The sandbox progression ladder stays hidden from the scenario Dashboard.
	await page.getByTestId('game-menu-trigger').click();
	const menuManagement = page.getByRole('group', { name: /management panels/i });
	await expect(menuManagement).toBeVisible();
	await menuManagement.getByRole('button', { name: /dashboard/i }).click();
	const dashboard = page.getByRole('dialog', { name: /dashboard/i });
	await expect(dashboard).toBeVisible();
	await expect(dashboard.locator('#sandbox-progression')).toHaveCount(0);
	await dashboard.getByRole('button', { name: /close dashboard/i }).click();
	await expect(page.getByRole('dialog', { name: /dashboard/i })).toHaveCount(0);

	// Resume round trip: return the active city to harbor-city so the reload
	// lands on the retail map, then assert the authored cap survives with no
	// claims materialized.
	await openMapMenuItem(page, /world map/i);
	await page.getByRole('button', { name: 'Harbor City', exact: true }).click();
	await expect(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
	await page.reload();
	await expectRetailMapReady(page);
	await expect(challengeRoot(page)).toHaveAttribute('data-play-mode', 'scenario');
	const resumed = await readChallengeSnapshot(page);
	expect(resumed.activeRunsByScenarioId['local-lifeline']?.game).toMatchObject({
		storeCap: 1,
		progression: { claims: [] }
	});
});
