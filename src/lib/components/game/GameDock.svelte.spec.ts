import '../../../routes/layout.css';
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
describe('Drawer-only chrome', () => {
	it('shows a lead in place of the title, with named icon tabs beside it', async () => {
		const onSelectTab = vi.fn();
		render(
			GameDock,
			baseProps('drawer', {
				lead: createRawSnippet(() => ({ render: () => '<strong>$5,000</strong>' })),
				titleHidden: true,
				tabs: [
					{ id: 'ledger', label: 'Ledger', icon: 'bank' },
					{ id: 'details', label: 'Details', icon: 'chart' }
				],
				activeTab: 'ledger',
				onSelectTab
			})
		);

		// The title stays the dialog's accessible name but takes no room on screen.
		await expect.element(page.getByRole('dialog', { name: 'Stores' })).toBeVisible();
		const title = page.getByRole('heading', { name: 'Stores' }).element();
		expect(title.getBoundingClientRect().width).toBeLessThanOrEqual(1);
		await expect.element(page.getByText('$5,000')).toBeVisible();
		expect(document.querySelectorAll('nav')).toHaveLength(1);
		const lead = page.getByText('$5,000').element().getBoundingClientRect();
		const tabs = document.querySelector('nav')!.getBoundingClientRect();
		expect(tabs.left).toBeGreaterThanOrEqual(lead.right);

		const details = page.getByRole('button', { name: 'Details', exact: true });
		await expect.element(details).toHaveAttribute('title', 'Details');
		expect(details.element().querySelector('span')!.getBoundingClientRect().width).toBeLessThan(2);
		await details.click();
		expect(onSelectTab).toHaveBeenCalledWith('details');
	});

	it('keeps a hidden title for assistive tech and shows a second pane beside the body', async () => {
		await page.viewport(1440, 900);
		const pane = createRawSnippet(() => ({ render: () => '<p>Second pane</p>' }));
		const { unmount } = render(GameDock, baseProps('drawer', { titleHidden: true, pane }));

		const dialog = page.getByRole('dialog', { name: 'Stores' });
		await expect.element(dialog).toBeVisible();
		expect(dialog.element().querySelector('h2')!.classList.contains('sr-only')).toBe(true);
		const body = page.getByText('Panel body').element().getBoundingClientRect();
		const second = page.getByText('Second pane').element().getBoundingClientRect();
		expect(body.right <= second.left || second.right <= body.left).toBe(true);
		await unmount();
	});

	it('shows only the second pane on phones', async () => {
		await page.viewport(390, 844);
		const pane = createRawSnippet(() => ({ render: () => '<p>Second pane</p>' }));
		const { unmount } = render(GameDock, baseProps('drawer', { pane }));

		await expect.element(page.getByText('Second pane')).toBeVisible();
		await expect.element(page.getByText('Panel body')).not.toBeVisible();
		await unmount();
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
		expect(rect.bottom).toBeCloseTo(844 - 152, 0);
		expect(rect.top).toBeGreaterThan(0);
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
		// One gap below the strip; the float clearance already holds the gap below the tray.
		expect(rect.top).toBeCloseTo(104 + 20, 0);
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
			const { unmount } = render(GameDock, {
				...baseProps('tray', { children: tallContent }),
				variant: 'wide'
			});
			const rect = page.getByRole('dialog', { name: 'Stores' }).element().getBoundingClientRect();

			// Compact time row top: edge-bottom 90 + 6 + time-height 48 = 144;
			// the tray stops at the float clearance 152px above the bottom.
			expect(rect.bottom).toBeCloseTo(height - 152, 0);
			expect(rect.bottom).toBeLessThanOrEqual(height - 144);
			expect(rect.top).toBeGreaterThanOrEqual(70);
			await unmount();
		}
	});

	it('rises above the save-read Retry row in compact landscape windows', async () => {
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		await page.viewport(844, 390);
		document.body.style.setProperty('--retry-height', '40px');
		try {
			for (const kind of ['drawer', 'tray'] as const) {
				const { unmount } = render(GameDock, baseProps(kind, { children: tallContent }));
				const rect = page.getByRole('dialog', { name: 'Stores' }).element().getBoundingClientRect();

				// Float clearance 152 + the Retry row; the top stays below the 70px strip.
				expect(rect.bottom).toBeCloseTo(390 - 152 - 40, 0);
				expect(rect.top).toBeGreaterThanOrEqual(70);
				await unmount();
			}
		} finally {
			document.body.style.removeProperty('--retry-height');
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
			const { unmount } = render(GameDock, {
				...baseProps('tray', {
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
			const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
			const header = dialog.querySelector('.game-dock-header')!.getBoundingClientRect();
			const tabs = dialog.querySelector('nav')!.getBoundingClientRect();
			const close = dialog.querySelector('.game-shell-close')!.getBoundingClientRect();
			const body = dialog.querySelector('.game-dock-body')!.getBoundingClientRect();

			// The title and tabs share one row so the body keeps room for a 40px action.
			expect(tabs.top).toBeLessThanOrEqual(header.top);
			expect(tabs.bottom).toBeGreaterThanOrEqual(header.bottom);
			expect(header.right).toBeLessThanOrEqual(tabs.left);
			expect(tabs.right).toBeLessThanOrEqual(close.left);
			expect(body.height).toBeGreaterThanOrEqual(40);
			expect(body.bottom).toBeLessThanOrEqual(dialog.getBoundingClientRect().bottom);
			await unmount();
		}
	});

	it.each([
		[740, 481],
		[1024, 481],
		[1024, 500],
		[1024, 560],
		[1024, 561],
		[1280, 400],
		[1280, 481]
	] as const)('leaves the Supply body room for an action at %ix%i', async (width, height) => {
		await page.viewport(width, height);
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall tray body</div>'
		}));
		const { unmount } = render(GameDock, {
			...baseProps('tray', {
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
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();
		const body = dialog.querySelector('.game-dock-body')!.getBoundingClientRect();

		expect(body.height).toBeGreaterThanOrEqual(40);
		// Stays below the top strip (14 + 68 + 22).
		expect(dialog.getBoundingClientRect().top).toBeGreaterThanOrEqual(104);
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
