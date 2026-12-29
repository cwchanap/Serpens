import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { GAME_DESTINATIONS } from '$lib/game/navigation';
import { createI18n, type TranslationKey } from '$lib/i18n';
import ShortcutCheatSheet from './ShortcutCheatSheet.svelte';

const ACTION_KEYS: Record<string, TranslationKey> = {
	b: 'shortcutCheatSheet.actions.build',
	t: 'shortcutCheatSheet.actions.stores',
	p: 'shortcutCheatSheet.actions.rules',
	h: 'shortcutCheatSheet.actions.staff',
	g: 'shortcutCheatSheet.actions.chains',
	l: 'shortcutCheatSheet.actions.routes',
	r: 'shortcutCheatSheet.actions.moneyDetails',
	f: 'shortcutCheatSheet.actions.money',
	o: 'shortcutCheatSheet.actions.goals',
	c: 'shortcutCheatSheet.actions.events',
	escape: 'shortcutCheatSheet.actions.escape'
};

describe('ShortcutCheatSheet', () => {
	it('lists every destination shortcut and the time/menu keys', async () => {
		const i18n = createI18n('en');
		render(ShortcutCheatSheet, { i18n });
		await expect.element(page.getByText(/toggle build menu/i)).toBeVisible();
		await expect.element(page.getByText(/toggle goals/i)).toBeVisible();
		await expect
			.element(page.getByText(/money → details before founding or in scenarios/i))
			.toBeVisible();
		await expect.element(page.getByText(/toggle routes/i)).toBeVisible();
		await expect.element(page.getByText(/toggle money$/i)).toBeVisible();
		await expect.element(page.getByText(/toggle events/i)).toBeVisible();

		// Every table shortcut appears with its key label and translated action.
		const rows = Array.from(document.querySelectorAll('.cheat-sheet .row'));
		const rowFor = (keyLabel: string) =>
			rows.find((row) => row.querySelector('kbd')?.textContent?.trim() === keyLabel);
		for (const destination of GAME_DESTINATIONS) {
			for (const { key } of destination.shortcuts) {
				const label = key === 'escape' ? 'Esc' : key.toUpperCase();
				const row = rowFor(label);
				expect(row, `missing shortcut row for ${key}`).toBeTruthy();
				expect(row!.querySelector('dd')?.textContent?.trim()).toBe(i18n.t(ACTION_KEYS[key]!));
			}
		}
		expect(rowFor('W / A / S / D')).toBeTruthy();
		expect(rowFor('1 / 2 / 3')).toBeTruthy();
		expect(rowFor('Space')).toBeTruthy();
		expect(rowFor('?')).toBeTruthy();
	});
});
