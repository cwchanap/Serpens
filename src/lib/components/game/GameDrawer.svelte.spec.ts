import '../../../routes/layout.css';
import '$lib/styles/tokens.css';
import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import GameDrawer from './GameDrawer.svelte';

const children = createRawSnippet(() => ({ render: () => '<p>Drawer body</p>' }));

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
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

describe('GameDrawer', () => {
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
		const { container } = render(GameDrawer, props);

		const dialog = page.getByRole('dialog', { name: 'Stores' });
		await expect.element(dialog).toBeVisible();
		await expect.element(page.getByText('Drawer body')).toBeVisible();
		expect(dialog.element().getAttribute('aria-modal')).toBeNull();
		expect(container.textContent).toContain('Drawer body');
		await page.getByRole('button', { name: 'Close Stores' }).click();
		expect(props.onClose).toHaveBeenCalledTimes(1);
	});

	it('does not inert or trap the page behind it', async () => {
		render(GameDrawer, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();

		expect(outside.hasAttribute('inert')).toBe(false);
		expect(dialog.getAttribute('aria-modal')).toBeNull();

		// Shift+Tab from the first in-drawer control reaches the page control.
		await nextFrame();
		const close = page.getByRole('button', { name: 'Close Stores' });
		close.element().focus();
		await userEvent.tab({ shift: true });
		expect(document.activeElement).toBe(outside);
	});

	it('shows tabs when there is more than one and reports selection', async () => {
		const onSelectTab = vi.fn();
		render(
			GameDrawer,
			baseProps({
				tabs: [
					{ id: 'stores', label: 'Stores' },
					{ id: 'rules', label: 'Rules', icon: 'rule-pricing' }
				],
				activeTab: 'stores',
				tabsLabel: 'Store sections',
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

	it('shows a lead in place of the title, with named icon tabs beside it', async () => {
		const onSelectTab = vi.fn();
		render(
			GameDrawer,
			baseProps({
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

	it('hides the tab strip when a destination has zero or one tab', async () => {
		const { unmount } = render(
			GameDrawer,
			baseProps({ tabs: [{ id: 'staff', label: 'Staff' }], activeTab: 'staff' })
		);

		expect(document.querySelector('[role="navigation"]')).toBeNull();
		await unmount();
	});

	it('keeps a hidden title for assistive tech and shows a second pane beside the body', async () => {
		await page.viewport(1440, 900);
		const pane = createRawSnippet(() => ({ render: () => '<p>Second pane</p>' }));
		const { unmount } = render(GameDrawer, baseProps({ titleHidden: true, pane }));

		const dialog = page.getByRole('dialog', { name: 'Stores' });
		await expect.element(dialog).toBeVisible();
		expect(dialog.element().querySelector('h2')!.classList.contains('sr-only')).toBe(true);
		const body = page.getByText('Drawer body').element().getBoundingClientRect();
		const second = page.getByText('Second pane').element().getBoundingClientRect();
		expect(body.right <= second.left || second.right <= body.left).toBe(true);
		await unmount();
	});

	it('shows only the second pane on phones', async () => {
		await page.viewport(390, 844);
		const pane = createRawSnippet(() => ({ render: () => '<p>Second pane</p>' }));
		const { unmount } = render(GameDrawer, baseProps({ pane }));

		await expect.element(page.getByText('Second pane')).toBeVisible();
		await expect.element(page.getByText('Drawer body')).not.toBeVisible();
		await unmount();
	});

	it('moves focus in on open and returns it on close', async () => {
		outside.focus();
		const { unmount } = render(GameDrawer, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Stores' }).element();

		await nextFrame();
		expect(document.activeElement).toBe(dialog);
		await unmount();
		expect(document.activeElement).toBe(outside);
	});

	it('establishes a width-only shell container query and the mockup width', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameDrawer, baseProps());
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
		const { unmount } = render(GameDrawer, baseProps({ variant: 'wide' }));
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
		const { unmount } = render(GameDrawer, {
			...baseProps({ children: tallContent }),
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
