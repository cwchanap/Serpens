import '$lib/styles/tokens.css';
import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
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

	it('does not inert or trap the page behind it', async () => {
		render(GameTray, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Supply' }).element();

		expect(outside.hasAttribute('inert')).toBe(false);
		expect(dialog.getAttribute('aria-modal')).toBeNull();

		// Shift+Tab from the first in-tray control reaches the page control.
		await nextFrame();
		const close = page.getByRole('button', { name: 'Close Supply' });
		close.element().focus();
		await userEvent.tab({ shift: true });
		expect(document.activeElement).toBe(outside);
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

	it('clears the compact time row and map at intermediate widths', async () => {
		await page.viewport(1024, 640);
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		const { unmount } = render(GameTray, {
			...baseProps({ children: tallContent }),
			variant: 'wide'
		});
		const rect = page.getByRole('dialog', { name: 'Supply' }).element().getBoundingClientRect();

		// bottom = bar-bottom 16 + time-height 140 + gap 20 = 176; the compact
		// time row starts 174px above the viewport bottom (y=466).
		expect(rect.bottom).toBeCloseTo(640 - 176, 0);
		expect(rect.bottom).toBeLessThanOrEqual(640 - 174);
		expect(rect.top).toBeGreaterThanOrEqual(104 + 20);
		await unmount();
	});

	it('clears the compact time row in short landscape windows', async () => {
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		for (const [width, height] of [
			[844, 390],
			[1024, 400]
		] as const) {
			await page.viewport(width, height);
			const { unmount } = render(GameTray, {
				...baseProps({ children: tallContent }),
				variant: 'wide'
			});
			const rect = page.getByRole('dialog', { name: 'Supply' }).element().getBoundingClientRect();

			// Compact time row top: edge-bottom 90 + 6 + time-height 48 = 144;
			// the tray stops at the float clearance 152px above the bottom.
			expect(rect.bottom).toBeCloseTo(height - 152, 0);
			expect(rect.bottom).toBeLessThanOrEqual(height - 144);
			expect(rect.top).toBeGreaterThanOrEqual(70);
			await unmount();
		}
	});

	it('keeps the Supply body usable in short landscape windows', async () => {
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		for (const [width, height] of [
			[740, 360],
			[740, 320]
		] as const) {
			await page.viewport(width, height);
			const { unmount } = render(GameTray, {
				...baseProps({
					tabs: [
						{ id: 'chains', label: 'Chains' },
						{ id: 'routes', label: 'Routes' },
						{ id: 'advisor', label: 'Advisor' }
					],
					activeTab: 'chains',
					tabsLabel: 'Supply sections',
					children: tallContent
				}),
				variant: 'wide'
			});
			const dialog = page.getByRole('dialog', { name: 'Supply' }).element();
			const header = dialog.querySelector('.game-tray-header')!.getBoundingClientRect();
			const tabs = dialog.querySelector('nav')!.getBoundingClientRect();
			const body = dialog.querySelector('.game-tray-body')!.getBoundingClientRect();

			// The title and tabs share one row so the body keeps room for a 40px action.
			expect(tabs.top).toBeLessThanOrEqual(header.top);
			expect(tabs.bottom).toBeGreaterThanOrEqual(header.bottom);
			expect(header.right).toBeLessThanOrEqual(tabs.left);
			expect(body.height).toBeGreaterThanOrEqual(40);
			expect(body.bottom).toBeLessThanOrEqual(dialog.getBoundingClientRect().bottom);
			await unmount();
		}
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

	it('stays above the bar and time cluster on phones without covering the map', async () => {
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		for (const [width, height] of [
			[390, 844],
			[320, 568]
		] as const) {
			await page.viewport(width, height);
			const { unmount } = render(GameTray, {
				...baseProps({ children: tallContent }),
				variant: 'wide'
			});
			const rect = page.getByRole('dialog', { name: 'Supply' }).element().getBoundingClientRect();

			expect(rect.left).toBeCloseTo(0, 0);
			expect(rect.right).toBeCloseTo(width, 0);
			// Phone bottom: edge 90 + time-height 48 + 14 = 152.
			expect(rect.bottom).toBeCloseTo(height - 152, 0);
			// The tray leaves a 48px map peek below the 70px top strip.
			expect(rect.top).toBeGreaterThanOrEqual(118);
			await unmount();
		}
	});
});
