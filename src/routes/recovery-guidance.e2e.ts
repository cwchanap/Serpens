import { expect, test, type Page } from '@playwright/test';
import { getOccupiedIndustryTileIds } from '../lib/game/industryFootprint';
import {
	buildIndustrialBuilding,
	getIndustrialPlacementBlockReason
} from '../lib/game/industryPlacement';
import { simulateDay } from '../lib/game/simulateDay';
import { createNewGame } from '../lib/game/state';
import type { GameState, IndustrialBuildingTypeId } from '../lib/game/types';
import { LANGUAGE_PREFERENCE_STORAGE_KEY } from '../lib/i18n/locales';
import { BROWSER_SAVE_STORAGE_KEY } from '../lib/persistence/browserSaveRepository';
import { BROWSER_SCENARIO_STORAGE_KEY } from '../lib/persistence/browserScenarioRepository';
import {
	createAutoSaveRecord,
	createEmptySaveStore,
	validateSaveStoreSnapshot
} from '../lib/persistence/saveCodec';
import {
	activeMapCanvas,
	followAlert,
	openBuildMenu,
	openMenu,
	panel,
	resumeAutoSave,
	savesDialog,
	switchMap
} from './gameE2eHelpers';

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

async function resumeSandboxSave(page: Page, game: GameState): Promise<void> {
	const snapshot = validateSaveStoreSnapshot({
		...createEmptySaveStore(),
		autoSave: createAutoSaveRecord(game, new Date('2026-10-17T12:00:00.000Z'))
	});
	await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), {
		key: BROWSER_SAVE_STORAGE_KEY,
		value: JSON.stringify(snapshot)
	});
	await page.goto('/');
	// Loading a save starts paused, so the state stays put while we look.
	await resumeAutoSave(page, 'escape');
	await expect(savesDialog(page)).toHaveCount(0);
}

function buildOnFirstValidTile(game: GameState, buildingTypeId: IndustrialBuildingTypeId) {
	const city = game.industryCities.find((candidate) => candidate.id === game.activeIndustryCityId)!;
	const tile = city.tiles.find(
		(candidate) => getIndustrialPlacementBlockReason(game, candidate.id, buildingTypeId) === null
	);
	if (!tile) throw new Error(`No valid tile for ${buildingTypeId}`);
	return buildIndustrialBuilding(game, { tileId: tile.id, buildingTypeId });
}

test('a rail-less water chain raises a rail alert that starts routing from the stranded building', async ({
	page
}) => {
	let game: GameState = { ...createNewGame('convenience', 20260917), cash: 100_000 };
	for (const typeId of ['water-pump', 'water-bottler', 'warehouse'] as const) {
		game = buildOnFirstValidTile(game, typeId);
	}
	expect(game.industrialBuildings).toHaveLength(3);
	await resumeSandboxSave(page, { ...game, decisions: [] });

	await followAlert(page, /buildings have no rail link; start with Water Pump\.$/);

	await expect(page.getByRole('status', { name: /placement status/i })).toContainText(
		'Select waypoints, then the destination building'
	);
});

test('a warehouse alert with no legal warehouse tile inspects the building instead of arming placement', async ({
	page
}) => {
	let game: GameState = { ...createNewGame('convenience', 20260917), cash: 100_000 };
	for (const typeId of ['water-pump', 'water-bottler'] as const) {
		game = buildOnFirstValidTile(game, typeId);
	}
	// Lock every free tile so no Warehouse can be placed; the Build menu
	// disables it. Saves require building footprints to stay unlocked.
	const { industrialBuildings } = game;
	game = {
		...game,
		decisions: [],
		industryCities: game.industryCities.map((city) => {
			if (city.id !== game.activeIndustryCityId) return city;
			const occupied = getOccupiedIndustryTileIds(city, industrialBuildings);
			return {
				...city,
				tiles: city.tiles.map((tile) => (occupied.has(tile.id) ? tile : { ...tile, locked: true }))
			};
		})
	};
	await resumeSandboxSave(page, game);

	await followAlert(page, /has no warehouse, so .+ output has nowhere to go\.$/);

	const notice = page.getByTestId('industry-link-issue');
	await expect(notice).toBeVisible();
	await expect(notice.getByRole('button', { name: 'Build warehouse' })).toHaveCount(0);
	await expect(page.getByRole('status', { name: /placement status/i })).toHaveCount(0);
});

test('water pump placement names the resource and emphasises its tiles', async ({ page }) => {
	await resumeSandboxSave(page, { ...createNewGame('convenience', 20260917), cash: 100_000 });
	await switchMap(page, 'industry');
	const canvas = activeMapCanvas(page);
	await expect(canvas).toHaveAttribute('data-industry-terrain-asset-mode', 'image');

	const buildMenu = await openBuildMenu(page);
	await expect(buildMenu.getByTestId('build-menu-rail-hint')).toBeVisible();
	await buildMenu.getByRole('button', { name: /build water pump/i }).click();

	await expect(page.getByRole('status', { name: /placement status/i })).toContainText(
		'Choose a highlighted Water Source tile to build.'
	);
	await expect(canvas).toHaveAttribute('data-placement-preview-emphasis', 'resource');
});

test('cash recovery appears after the opening window and releases idle staff', async ({ page }) => {
	let game = createNewGame('convenience', 20260917);
	for (let day = 0; day < 8; day += 1) game = simulateDay(game);
	const candidate = game.hiringCandidates[0]!;
	game = {
		...game,
		cash: -100,
		decisions: [],
		staff: [
			...game.staff,
			{ ...candidate, assignedStoreId: null, hiredOnDay: game.day, level: 1, xp: 0 }
		]
	};
	await resumeSandboxSave(page, game);

	const card = page.getByTestId('cash-recovery-guidance');
	await expect(card).toBeVisible();
	await expect(page.getByTestId('opening-guidance')).toHaveCount(0);
	await page.getByTestId('cash-recovery-dismiss').click();
	await expect(card).toHaveCount(0);
	// Re-localizing rebuilds alerts/plans, but the same crisis kind stays dismissed.
	await openMenu(page);
	await page.getByTestId('language-selector').selectOption('ja');
	await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
	await expect(card).toHaveCount(0);
	await openMenu(page);
	await page.getByTestId('language-selector').selectOption('en');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(card).toHaveCount(0);
	// A successful load explicitly re-arms even this same-kind crisis.
	await resumeAutoSave(page, 'escape');
	await expect(card).toBeVisible();
	await card.getByRole('button', { name: 'Release 1 idle staff member' }).click();

	const staffPanel = panel(page, 'staff');
	await expect(staffPanel).toBeVisible();
	const idleRow = staffPanel.getByRole('region', { name: 'Unassigned' });
	await idleRow.locator(`[data-team-member="${candidate.id}"]`).click();
	await staffPanel.getByRole('button', { name: `Release ${candidate.name}` }).click();
	await staffPanel.getByRole('button', { name: 'Release', exact: true }).click();
	await expect(idleRow).toHaveCount(0);
});
