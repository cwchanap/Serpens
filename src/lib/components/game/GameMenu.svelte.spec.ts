import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n, SUPPORTED_LOCALE_METADATA } from '$lib/i18n';
import GameMenu from './GameMenu.svelte';

function baseProps() {
	return {
		activeMapView: 'retail' as const,
		onSelectView: vi.fn(),
		onSelectLocale: vi.fn(),
		onOpenEvents: vi.fn(),
		onOpenShortcutHelp: vi.fn(),
		i18n: createI18n('en'),
		activeLocale: 'en' as const
	};
}

describe('GameMenu', () => {
	it('renders the map view switch and marks the active view', async () => {
		expect.assertions(3);
		const props = baseProps();
		render(GameMenu, props);
		await expect
			.element(page.getByRole('button', { name: /retail city map/i }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('button', { name: /industry city map/i }))
			.toHaveAttribute('aria-pressed', 'false');
		await page.getByRole('button', { name: /world map/i }).click();
		expect(props.onSelectView).toHaveBeenCalledWith('world');
	});

	it('shows language choices and emits the selected locale', async () => {
		expect.assertions(3);
		const props = baseProps();
		render(GameMenu, props);
		await expect.element(page.getByLabelText('Language')).toBeVisible();
		expect(page.getByTestId('language-selector').element().textContent).toContain(
			SUPPORTED_LOCALE_METADATA.map((locale) => locale.label).join('')
		);
		await page.getByLabelText('Language').selectOptions('ja');
		expect(props.onSelectLocale).toHaveBeenCalledWith('ja');
	});

	it('keeps one Events entry and opens shortcut help', async () => {
		expect.assertions(2);
		const props = baseProps();
		render(GameMenu, props);
		await page.getByRole('button', { name: 'Events', exact: true }).click();
		await page.getByRole('button', { name: /keyboard shortcuts/i }).click();
		expect(props.onOpenEvents).toHaveBeenCalledOnce();
		expect(props.onOpenShortcutHelp).toHaveBeenCalledOnce();
	});

	it('renders the composed scenario and audio menu content', async () => {
		expect.assertions(1);
		const menuContent = createRawSnippet(() => ({ render: () => '<p>Composed menu probe</p>' }));
		render(GameMenu, { ...baseProps(), menuContent });
		await expect.element(page.getByText('Composed menu probe', { exact: true })).toBeVisible();
	});
});
