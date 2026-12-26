import { expect, test } from '@playwright/test';
import { createNewGame } from '../lib/game/state';
import { LANGUAGE_PREFERENCE_STORAGE_KEY } from '../lib/i18n/locales';
import { BROWSER_SAVE_STORAGE_KEY } from '../lib/persistence/browserSaveRepository';
import { BROWSER_SCENARIO_STORAGE_KEY } from '../lib/persistence/browserScenarioRepository';
import {
	createAutoSaveRecord,
	createEmptySaveStore,
	validateSaveStoreSnapshot
} from '../lib/persistence/saveCodec';
import {
	closePanel,
	controlDock,
	dayReadout,
	disabledReason,
	openChallengeCatalog,
	openPanel,
	pauseButton,
	readDay,
	resumeAutoSave,
	resumeButton,
	resumeSimulation,
	selectSimulationSpeed,
	timeControls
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

function sandboxSave(): string {
	const game = createNewGame('convenience', 20260827);
	const snapshot = validateSaveStoreSnapshot({
		...createEmptySaveStore(),
		autoSave: createAutoSaveRecord(game, new Date('2026-08-27T12:00:00.000Z'))
	});
	return JSON.stringify(snapshot);
}

test('first paint boot mark clears and the time controls explain why they wait', async ({
	page
}) => {
	await page.goto('/');

	await expect(page.locator('#app-boot')).toHaveCount(0);
	await expect(pauseButton(page)).toBeDisabled();
	await expect(disabledReason(page)).toContainText('Found a store to start time.');
});

test('simulation advances automatically at the selected speed and stops while paused', async ({
	page
}) => {
	await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), {
		key: BROWSER_SAVE_STORAGE_KEY,
		value: sandboxSave()
	});
	await page.goto('/');
	await resumeAutoSave(page, 'escape');

	const day = dayReadout(page);
	await expect(day).toHaveText('Day 1');

	// Resume the auto-tick (loading a save starts paused so the player can
	// review the state before time flows).
	await resumeSimulation(page);

	await selectSimulationSpeed(page, 5);
	await expect.poll(() => readDay(page)).toBeGreaterThan(1);

	await pauseButton(page).click();
	await expect(resumeButton(page)).toBeVisible();
	const pausedDay = await day.textContent();
	await page.waitForTimeout(1_200);
	await expect(day).toHaveText(pausedDay ?? '');
});

test('automatic day clock keeps advancing across a non-day mutation', async ({ page }) => {
	await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), {
		key: BROWSER_SAVE_STORAGE_KEY,
		value: sandboxSave()
	});
	await page.goto('/');
	await resumeAutoSave(page, 'escape');

	const day = dayReadout(page);
	await expect(day).toHaveText('Day 1');

	// Freeze virtual time BEFORE resuming the auto-tick, so the day timer is
	// armed under the fake setTimeout (a real timer armed before installation
	// would survive the later fake clearTimeout and fire in real time).
	await page.clock.pauseAt(Date.now());
	await resumeSimulation(page);

	// Switch to 5x (1000ms/day). Changing speed re-arms
	// the timer for a fresh, deterministic 1000ms delay at the frozen instant T0.
	await selectSimulationSpeed(page, 5);
	await page.clock.runFor(0);

	// Advance most of the 1000ms interval without crossing the day boundary.
	await page.clock.runFor(850);

	// Perform a NON-day mutation that publishes a new game snapshot: change a
	// company policy. Management panels intentionally do not block the clock, so
	// this is exactly the case where subscribing the timer to the whole snapshot
	// would clear the pending timeout and restart the day delay.
	const policies = await openPanel(page, 'rules');
	await policies.getByLabel(/pricing/i).selectOption('premium');
	await closePanel(page, 'rules');
	await page.clock.runFor(0);

	// Deadline assertion: at 999ms since arming the day must not have
	// advanced (no shortened or double-fired timer), and exactly at the
	// original 1,000ms deadline it advances — the mid-interval mutation must
	// not have restarted the day delay.
	await page.clock.runFor(149); // 850 + 149 = 999ms since arming
	await expect(day).toHaveText('Day 1');
	await page.clock.runFor(1); // exactly 1,000ms since arming
	await expect(day).toHaveText('Day 2');

	await page.clock.resume();
});

async function startFirstProfitChallenge(page: import('@playwright/test').Page): Promise<void> {
	const catalog = await openChallengeCatalog(page);
	await catalog
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: 'First Profit', exact: true }) })
		.getByRole('button', { name: 'Start First Profit', exact: true })
		.click();
	// Wait for the scenario run to finish persisting so the clock starts from a
	// settled Day 1 with no command in flight.
	await expect(page.locator('main.app')).toHaveAttribute('data-play-mode', 'scenario');
	await expect(page.locator('main.app')).toHaveAttribute('data-scenario-command-pending', 'false');
}

test('automatic day clock keeps advancing across a non-day mutation in scenario mode', async ({
	page
}) => {
	await page.goto('/');
	await startFirstProfitChallenge(page);

	const day = dayReadout(page);
	await expect(day).toHaveText('Day 1');

	// Freeze virtual time BEFORE resuming the auto-tick, so the day timer is
	// armed under the fake setTimeout (a real timer armed before installation
	// would survive the later fake clearTimeout and fire in real time).
	await page.clock.pauseAt(Date.now());
	await resumeSimulation(page);

	// Switch to 5x (1000ms/day). Changing speed re-arms
	// the timer for a fresh, deterministic 1000ms delay at the frozen instant T0.
	await selectSimulationSpeed(page, 5);
	await page.clock.runFor(0);

	// Advance most of the 1000ms interval without crossing the day boundary.
	await page.clock.runFor(850);

	// Perform a NON-day scenario mutation: change a company policy. In scenario
	// mode every persisted command flips scenarioCommandPending true for its
	// duration (via commitMutation's onPendingChange), which toggles
	// mutationAvailability.advanceDay false. If the auto-tick effect subscribed
	// to advanceDay, this would clear the pending timeout and restart the 1000ms
	// day delay — the exact regression the sandbox test pins for snapshot
	// re-subscription, here scoped to the scenario command-busy flag.
	//
	// The First Profit challenge starts with pricing 'premium', so select
	// 'standard' to ensure the command actually changes the game (a no-op
	// 'premium'->'premium' publish would not exercise the command-busy path).
	// This also pins that an ordinary scenario command does NOT pause the
	// auto-tick: resetTransientViewState() must be keyed on run identity
	// (runId/status), not the run object reference, which changes on every
	// command publish.
	const policies = await openPanel(page, 'rules');
	await policies.getByLabel(/pricing/i).selectOption('standard');
	await closePanel(page, 'rules');
	// Wait for the scenario command to finish persisting so advanceDay is true
	// again before the day timer fires.
	await expect(page.locator('main.app')).toHaveAttribute('data-scenario-command-pending', 'false');
	// An ordinary scenario command must not pause the auto-tick.
	await expect(page.locator('main.app')).toHaveAttribute('data-simulation-paused', 'false');
	await page.clock.runFor(0);

	// Deadline assertion: at 999ms since arming the day must not have
	// advanced, and exactly at the original 1,000ms deadline it advances —
	// the scenario command's pending window must not have restarted the day
	// delay (neither via the game snapshot nor via the permission flag).
	await page.clock.runFor(149); // 850 + 149 = 999ms since arming
	await expect(day).toHaveText('Day 1');
	await page.clock.runFor(1); // exactly 1,000ms since arming
	await expect(day).toHaveText('Day 2');

	await page.clock.resume();
});

test('world view keeps time running and disables Build', async ({ page }) => {
	await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), {
		key: BROWSER_SAVE_STORAGE_KEY,
		value: sandboxSave()
	});
	await page.goto('/');
	await resumeAutoSave(page, 'escape');

	const day = dayReadout(page);
	await expect(day).toHaveText('Day 1');

	// Freeze virtual time BEFORE resuming the auto-tick so the day timer is
	// armed under the fake setTimeout.
	await page.clock.pauseAt(Date.now());
	await resumeSimulation(page);
	await selectSimulationSpeed(page, 5);
	await page.clock.runFor(0);

	// The world map no longer stops time: the time controls stay visible and
	// the day advances there; only Build is disabled.
	await page.keyboard.press('3');
	await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'world');
	await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'false');
	await expect(timeControls(page)).toBeVisible();
	await expect(controlDock(page).getByRole('button', { name: /^build$/i })).toBeDisabled();
	await page.clock.runFor(1_000);
	await expect.poll(() => readDay(page)).toBe(2);

	// Returning to a playable map keeps time running.
	await page.keyboard.press('1');
	await expect(page.locator('main.app')).toHaveAttribute('data-active-map-view', 'retail');
	await expect(page.locator('main.app')).toHaveAttribute('data-simulation-blocked', 'false');
	await page.clock.runFor(1_000);
	await expect.poll(() => readDay(page)).toBe(3);

	await page.clock.resume();
});
