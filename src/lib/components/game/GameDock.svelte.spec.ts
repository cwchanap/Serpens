import '$lib/styles/tokens.css';
import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import GameDock from './GameDock.svelte';

const children = createRawSnippet(() => ({ render: () => '<p>Panel body</p>' }));

function baseProps(kind: 'drawer' | 'tray', overrides: Record<string, unknown> = {}) {
	return {
		kind,
		title: 'Stores',
		closeLabel: 'Close Stores',
		onClose: vi.fn(),
		children,
		...overrides
	};
}

async function nextFrame(): Promise<void> {
	await new Promise((resolve) => window.requestAnimationFrame(resolve));
}

describe.each(['drawer', 'tray'] as const)('GameDock %s', (kind) => {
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
		const props = baseProps(kind);
		const { container } = render(GameDock, props);

		const dialog = page.getByRole('dialog', { name: 'Stores' });
		await expect.element(dialog).toBeVisible();
		await expect.element(page.getByText('Panel body')).toBeVisible();
		await expect.element(dialog).toHaveAttribute('data-shell', kind);
		expect(container.textContent).toContain('Panel body');
		await page.getByRole('button', { name: 'Close Stores' }).click();
		expect(props.onClose).toHaveBeenCalledTimes(1);
	});

	it('does not inert or trap the page behind it', async () => {
		render(GameDock, baseProps(kind));
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();

		expect(outside.hasAttribute('inert')).toBe(false);
		expect(dialog.getAttribute('aria-modal')).toBeNull();

		// Shift+Tab from the first in-panel control reaches the page control.
		await nextFrame();
		const close = page.getByRole('button', { name: 'Close Stores' });
		close.element().focus();
		await userEvent.tab({ shift: true });
		expect(document.activeElement).toBe(outside);
	});

	it('shows tabs when there is more than one and reports selection', async () => {
		const onSelectTab = vi.fn();
		render(
			GameDock,
			baseProps(kind, {
				tabs: [
					{ id: 'stores', label: 'Stores' },
					{ id: 'rules', label: 'Rules', icon: 'rule-pricing' }
				],
				activeTab: 'stores',
				onSelectTab
			})
		);

		await expect
			.element(page.getByRole('button', { name: 'Stores', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
		const rules = page.getByRole('button', { name: 'Rules', exact: true });
		await expect.element(rules).toHaveAttribute('aria-pressed', 'false');
		await rules.click();
		expect(onSelectTab).toHaveBeenCalledWith('rules');
	});

	it('hides the tab strip when a destination has zero or one tab', async () => {
		const { unmount } = render(
			GameDock,
			baseProps(kind, { tabs: [{ id: 'staff', label: 'Staff' }], activeTab: 'staff' })
		);

		expect(document.querySelector('[role="navigation"]')).toBeNull();
		await unmount();
	});

	it('moves focus in on open and returns it on close', async () => {
		outside.focus();
		const { unmount } = render(GameDock, baseProps(kind));
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();

		await nextFrame();
		expect(document.activeElement).toBe(dialog);
		await unmount();
		expect(document.activeElement).toBe(outside);
	});
});
describe('Drawer layout', () => {
	it('establishes a width-only shell container query and the mockup width', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameDock, baseProps('drawer'));
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
		const style = getComputedStyle(dialog);
		const rect = dialog.getBoundingClientRect();

		expect(style.containerName).toBe('shell');
		expect(style.containerType).toBe('inline-size');
		expect(rect.width).toBeCloseTo(392, 0);
		expect(rect.right).toBeCloseTo(1440 - 20, 0);
		await unmount();
	});

	it('caps the wide variant at 60% of the desktop screen', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameDock, baseProps('drawer', { variant: 'wide' }));
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
		const rect = dialog.getBoundingClientRect();

		expect(dialog.getAttribute('data-variant')).toBe('wide');
		expect(rect.width).toBeGreaterThan(392);
		expect(rect.width).toBeLessThanOrEqual(1440 * 0.6 + 1);
		await unmount();
	});

	it('rises from the bottom on phones and leaves the top of the map visible', async () => {
		await page.viewport(390, 844);
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall drawer body</div>'
		}));
		const { unmount } = render(GameDock, {
			...baseProps('drawer', { children: tallContent }),
			variant: 'wide'
		});
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
		const rect = dialog.getBoundingClientRect();

		expect(rect.left).toBeCloseTo(0, 0);
		expect(rect.right).toBeCloseTo(390, 0);
		// Ends above the phone time cluster (8px gap), leaving the top of the
		// map (64px below the strip) visible above a tall drawer.
		expect(rect.bottom).toBeCloseTo(844 - 152, 0);
		expect(rect.top).toBeCloseTo(70 + 64, 0);
		expect(rect.width).toBeCloseTo(390, 0);
		// The grabber is visibly lighter than the sheet top (mockup #8d6a43).
		expect(getComputedStyle(dialog, '::before').backgroundColor).toBe('rgb(141, 106, 67)');
		await unmount();
	});
});

describe('Tray layout', () => {
	it('sits above the bottom bar and time cluster and stays capped so the map remains visible', async () => {
		await page.viewport(1440, 900);
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		const { unmount } = render(GameDock, baseProps('tray', { children: tallContent }));
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
		const style = getComputedStyle(dialog);
		const rect = dialog.getBoundingClientRect();

		expect(style.containerName).toBe('shell');
		expect(style.containerType).toBe('inline-size');
		// --frame-float-bottom on desktop: time clearance 156 + gap 20.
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
		const { unmount } = render(GameDock, {
			...baseProps('tray', { children: tallContent }),
			variant: 'wide'
		});
		const rect = page.getByRole('dialog', { name: 'Stores' }).element().getBoundingClientRect();

		// Intermediate --frame-float-bottom: 120 + 6 + 48 + 20 = 194; the
		// compact time row starts 174px above the viewport bottom (y=466).
		expect(rect.bottom).toBeCloseTo(640 - 194, 0);
		expect(rect.bottom).toBeLessThanOrEqual(640 - 174);
		expect(rect.top).toBeGreaterThanOrEqual(104 + 20);
		await unmount();
	});

	it('spans wider in the wide variant', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameDock, baseProps('tray', { variant: 'wide' }));
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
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
			const { unmount } = render(GameDock, {
				...baseProps('tray', { children: tallContent }),
				variant: 'wide'
			});
			const rect = page.getByRole('dialog', { name: 'Stores' }).element().getBoundingClientRect();

			expect(rect.left).toBeCloseTo(0, 0);
			expect(rect.right).toBeCloseTo(width, 0);
			// Phone --frame-float-bottom: bar 80+10 + 6 + 48 + gap 8 = 152.
			expect(rect.bottom).toBeCloseTo(height - 152, 0);
			// Leave a visible map band below the 70px strip.
			expect(rect.top - 70).toBeGreaterThanOrEqual(48);
			await unmount();
		}
	});
});
