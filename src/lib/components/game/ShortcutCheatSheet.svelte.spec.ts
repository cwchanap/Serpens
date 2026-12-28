import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import ShortcutCheatSheet from './ShortcutCheatSheet.svelte';

describe('ShortcutCheatSheet', () => {
	it('lists every destination shortcut and the time/menu keys', async () => {
		expect.assertions(6);
		render(ShortcutCheatSheet, { i18n: createI18n('en') });
		await expect.element(page.getByText(/toggle build menu/i)).toBeVisible();
		await expect.element(page.getByText(/toggle goals/i)).toBeVisible();
		await expect
			.element(page.getByText(/money → details before founding or in scenarios/i))
			.toBeVisible();
		await expect.element(page.getByText(/toggle routes/i)).toBeVisible();
		await expect.element(page.getByText(/toggle money$/i)).toBeVisible();
		await expect.element(page.getByText(/toggle events/i)).toBeVisible();
	});
});
