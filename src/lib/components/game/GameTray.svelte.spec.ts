import '$lib/styles/tokens.css';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import GameTray from './GameTray.svelte';

const children = createRawSnippet(() => ({ render: () => '<p>Tray body</p>' }));

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
		title: 'Supply',
		closeLabel: 'Close Supply',
		onClose: vi.fn(),
		children,
		...overrides
	};
}

async function nextFrame(): Promise<void> {
	await new Promise((resolve) => window.requestAnimationFrame(resolve));
}

describe('GameTray', () => {
	let outside: HTMLButtonElement;

	beforeEach(() => {
		outside = document.createElement('button');
		outside.textContent = 'Map control';
		document.body.appendChild(outside);
	});

	afterEach(() => {
		outside.remove();
	});

	it('renders a non-modal dialog with title, body and close button', async () => {
		const props = baseProps();
		render(GameTray, props);

		const dialog = page.getByRole('dialog', { name: 'Supply' });
		await expect.element(dialog).toBeVisible();
		await expect.element(page.getByText('Tray body')).toBeVisible();
		expect(dialog.element().getAttribute('aria-modal')).toBeNull();
		await page.getByRole('button', { name: 'Close Supply' }).click();
		expect(props.onClose).toHaveBeenCalledTimes(1);
	});

	it('does not inert or trap the page behind it', () => {
		render(GameTray, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Supply' }).element();

		expect(outside.hasAttribute('inert')).toBe(false);
		expect(dialog.getAttribute('aria-modal')).toBeNull();
	});

	it('shows tabs when there is more than one and reports selection', async () => {
		const onSelectTab = vi.fn();
		render(
			GameTray,
			baseProps({
				tabs: [
					{ id: 'chains', label: 'Chains' },
					{ id: 'routes', label: 'Routes' },
					{ id: 'advisor', label: 'Advisor' }
				],
				activeTab: 'chains',
				tabsLabel: 'Supply sections',
				onSelectTab
			})
		);

		await expect
			.element(page.getByRole('button', { name: 'Chains', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
		const advisor = page.getByRole('button', { name: 'Advisor', exact: true });
		await expect.element(advisor).toHaveAttribute('aria-pressed', 'false');
		await advisor.click();
		expect(onSelectTab).toHaveBeenCalledWith('advisor');
	});

	it('moves focus in on open and returns it on close', async () => {
		outside.focus();
		const { unmount } = render(GameTray, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Supply' }).element();

		await nextFrame();
		expect(document.activeElement).toBe(dialog);
		await unmount();
		expect(document.activeElement).toBe(outside);
	});

	it('sits above the time controls and stays capped so the map remains visible', async () => {
		await page.viewport(1440, 900);
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		const { unmount } = render(GameTray, baseProps({ children: tallContent }));
		const dialog = page.getByRole('dialog', { name: 'Supply' }).element();
		const style = getComputedStyle(dialog);
		const rect = dialog.getBoundingClientRect();

		expect(style.containerName).toBe('shell');
		expect(style.containerType).toBe('inline-size');
		expect(rect.bottom).toBeCloseTo(900 - 176, 0);
		expect(rect.top).toBeGreaterThan(0);
		expect(rect.height).toBeLessThanOrEqual(900 * 0.56 + 1);
		expect(rect.width).toBeLessThan(1440);
		await unmount();
	});

	it('spans wider in the wide variant', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameTray, baseProps({ variant: 'wide' }));
		const dialog = page.getByRole('dialog', { name: 'Supply' }).element();
		const rect = dialog.getBoundingClientRect();

		expect(dialog.getAttribute('data-variant')).toBe('wide');
		expect(rect.left).toBeCloseTo(94, 0);
		expect(rect.right).toBeCloseTo(1440 - 20, 0);
		await unmount();
	});

	it('stays above the bar on phones without covering the whole map', async () => {
		await page.viewport(390, 844);
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		const { unmount } = render(GameTray, {
			...baseProps({ children: tallContent }),
			variant: 'wide'
		});
		const dialog = page.getByRole('dialog', { name: 'Supply' }).element();
		const rect = dialog.getBoundingClientRect();

		expect(rect.left).toBeCloseTo(0, 0);
		expect(rect.right).toBeCloseTo(390, 0);
		expect(rect.bottom).toBeCloseTo(844 - 152, 0);
		expect(rect.top).toBeGreaterThan(0);
		await unmount();
	});
});
