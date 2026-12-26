import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Shared layout helpers for the game E2E specs. They name player meanings
 * (panel destinations, maps, readouts) and keep the current-layout selectors
 * inside this module, so the frame cutover only swaps the mapping.
 */

export type PanelMeaning =
	| 'goals'
	| 'daily'
	| 'rules'
	| 'stores'
	| 'staff'
	| 'reports'
	| 'finance'
	| 'chains'
	| 'routes'
	| 'advisor'
	| 'events';

export type GameMapView = 'retail' | 'industry' | 'world';

type LabeledPanelMeaning = Exclude<PanelMeaning, 'advisor'>;

// Current layout mapping. Goals and daily both open today's Dashboard;
// Task 4 points them at the goals modal and the daily tab (and goals opens
// daily before founding or in a challenge).
const PANEL_LABELS: Record<LabeledPanelMeaning, string> = {
	goals: 'Dashboard',
	daily: 'Dashboard',
	rules: 'Policies',
	stores: 'Stores',
	staff: 'Staff',
	reports: 'Reports',
	finance: 'Finance',
	chains: 'Product Chains',
	routes: 'Logistics',
	events: 'Decisions'
};

const MAP_VIEW_LABELS: Record<GameMapView, RegExp> = {
	retail: /retail city map/i,
	industry: /industry city map/i,
	world: /world map/i
};

// ---- Current frame parts -------------------------------------------------

export function statusBar(page: Page): Locator {
	return page.locator('.top-bar');
}

export function controlDesk(page: Page): Locator {
	return page.locator('.control-desk');
}

export function controlDock(page: Page): Locator {
	return page.locator('.control-desk .dock');
}

export function timeControls(page: Page): Locator {
	return page.locator('.control-desk .time');
}

export function menuTrigger(page: Page): Locator {
	return page.getByTestId('game-menu-trigger');
}

export function menuDialog(page: Page): Locator {
	// Structural lookup: the menu's accessible name is localized.
	return page.locator('.game-menu').getByRole('dialog');
}

export function activeMapCanvas(page: Page): Locator {
	return page.locator('.active-map-surface .map-canvas canvas');
}

export function mapViewButton(page: Page, view: GameMapView): Locator {
	return statusBar(page).locator('.map-tabs').getByRole('button', { name: MAP_VIEW_LABELS[view] });
}

// ---- Panels --------------------------------------------------------------

export function panel(page: Page, meaning: PanelMeaning): Locator {
	if (meaning === 'advisor') return page.getByRole('dialog', { name: 'Supply advisor' });
	return page.getByRole('dialog', { name: PANEL_LABELS[meaning], exact: true });
}

export async function openPanel(page: Page, meaning: PanelMeaning): Promise<Locator> {
	if (meaning === 'advisor') {
		const buildMenu = await openBuildMenu(page);
		await buildMenu.getByRole('button', { name: /supply advisor|what should i build/i }).click();
	} else {
		// Scoped to the control desk: while the opening-guidance card is visible
		// its action button carries a colliding accessible name ("Open Dashboard").
		await controlDesk(page).getByRole('button', { name: PANEL_LABELS[meaning] }).click();
	}
	const open = panel(page, meaning);
	await expect(open).toBeVisible();
	return open;
}

export function panelCloseButton(page: Page, meaning: PanelMeaning): Locator {
	const open = panel(page, meaning);
	if (meaning === 'advisor') {
		return open.getByRole('button', { name: /close supply advisor/i });
	}
	return open.getByRole('button', { name: `Close ${PANEL_LABELS[meaning]}`, exact: true });
}

export async function closePanel(page: Page, meaning: PanelMeaning): Promise<void> {
	await panelCloseButton(page, meaning).click();
	await expect(panel(page, meaning)).toHaveCount(0);
}

// ---- Build menu ----------------------------------------------------------

export function buildMenu(page: Page): Locator {
	return page.getByRole('dialog', { name: /build menu/i });
}

export async function openBuildMenu(page: Page): Promise<Locator> {
	await controlDesk(page)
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

function alertsBell(page: Page): Locator {
	return page.locator('button.alerts-bell');
}

export function alertList(page: Page): Locator {
	return page.locator('.alerts-popover');
}

export async function openAlertList(page: Page): Promise<Locator> {
	await alertsBell(page).click();
	const list = alertList(page);
	await expect(list).toBeVisible();
	return list;
}

export async function followAlert(page: Page, alertName: string | RegExp): Promise<void> {
	const list = await openAlertList(page);
	const alert =
		typeof alertName === 'string'
			? list.getByRole('button', { name: alertName, exact: true })
			: list.getByRole('button', { name: alertName });
	await alert.click();
}

// ---- Store detail --------------------------------------------------------

// Locate the store detail surface by its content, not aria-modal: the old
// layout renders it as a modal dialog and the new one as a drawer.
export function storeDetail(page: Page): Locator {
	return page.getByRole('dialog').filter({
		has: page.getByRole('tab', { name: /^stock$/i })
	});
}

export async function openStoreDetail(page: Page): Promise<Locator> {
	await page.getByRole('button', { name: /open details/i }).click();
	const detail = storeDetail(page);
	await expect(detail).toBeVisible();
	return detail;
}

export async function closeStoreDetail(page: Page, detail?: Locator): Promise<void> {
	const dialog = detail ?? storeDetail(page);
	await dialog.getByRole('button', { name: /close store details/i }).click();
	await expect(storeDetail(page)).toHaveCount(0);
}

// ---- Disabled reason -----------------------------------------------------

export function disabledReason(page: Page): Locator {
	return controlDesk(page).locator('.disabled-copy');
}

export async function readDisabledReason(page: Page): Promise<string> {
	const reason = disabledReason(page);
	await expect(reason).toBeVisible();
	return (await reason.innerText()).trim();
}

// ---- Map switch ----------------------------------------------------------

export async function switchMap(page: Page, view: GameMapView): Promise<void> {
	const menu = await openMenu(page);
	await menu.getByRole('button', { name: MAP_VIEW_LABELS[view] }).click();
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
	const trigger = menuTrigger(page);
	if ((await trigger.getAttribute('aria-expanded')) === 'true') {
		await trigger.click();
	}
	await expect(menuDialog(page)).toHaveCount(0);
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
	const controls = controlDesk(page).locator('.dock:visible, .time:visible');
	if ((await controls.count()) === 0) {
		await expect(controlDesk(page)).toBeHidden();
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
