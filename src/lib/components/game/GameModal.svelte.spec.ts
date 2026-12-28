import '$lib/styles/tokens.css';
import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import GameModal from './GameModal.svelte';

const children = createRawSnippet(() => ({
	render: () => '<button id="inside-action" type="button">Inside action</button>'
}));

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
		title: 'Goals',
		closeLabel: 'Close Goals',
		onClose: vi.fn(),
		children,
		...overrides
	};
}

async function nextFrame(): Promise<void> {
	await new Promise((resolve) => window.requestAnimationFrame(resolve));
}

function pressTab(shiftKey = false): void {
	document.dispatchEvent(
		new KeyboardEvent('keydown', {
			key: 'Tab',
			shiftKey,
			bubbles: true,
			cancelable: true
		})
	);
}

describe('GameModal', () => {
	it('renders a modal dialog with title, body and close button', async () => {
		const props = baseProps();
		render(GameModal, props);
		const dialog = page.getByRole('dialog', { name: 'Goals' });

		await expect.element(dialog).toBeVisible();
		expect(dialog.element().getAttribute('aria-modal')).toBe('true');
		await expect.element(page.getByRole('button', { name: 'Inside action' })).toBeVisible();
		await dialog.getByRole('button', { name: 'Close Goals' }).click();
		expect(props.onClose).toHaveBeenCalledTimes(1);
	});

	it('disables the close button when close is temporarily unavailable', async () => {
		const props = baseProps({ closeDisabled: true });
		render(GameModal, props);
		const close = page.getByRole('button', { name: 'Close Goals' });

		await expect.element(close).toBeDisabled();
		((await close.element()) as HTMLButtonElement).click();
		expect(props.onClose).not.toHaveBeenCalled();
	});

	it('dims without blurring the map', () => {
		render(GameModal, baseProps());
		const backdrop = document.querySelector<HTMLElement>('.game-modal-backdrop')!;
		const style = getComputedStyle(backdrop);

		expect(style.backdropFilter).toBe('none');
		expect(style.backgroundColor).toBe('rgba(26, 15, 5, 0.62)');
	});

	it('hides the page behind an opaque backdrop when asked', () => {
		render(GameModal, baseProps({ opaqueBackdrop: true }));
		const backdrop = document.querySelector<HTMLElement>('.game-modal-backdrop')!;
		const cover = backdrop.getBoundingClientRect();

		// --walnut-900 as rgb(): no alpha channel, so nothing shows through.
		expect(getComputedStyle(backdrop).backgroundColor).toBe('rgb(20, 16, 10)');
		expect(cover.width).toBeGreaterThanOrEqual(window.innerWidth);
		expect(cover.height).toBeGreaterThanOrEqual(window.innerHeight);
	});

	it('dismisses from the backdrop unless disabled', async () => {
		const props = baseProps();
		const { unmount } = render(GameModal, props);
		const dismiss = document.querySelector<HTMLButtonElement>('.game-modal-dismiss')!;
		expect(dismiss).not.toBeNull();
		const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
		dismiss.dispatchEvent(press);
		expect(press.defaultPrevented).toBe(true);
		dismiss.click();
		expect(props.onClose).toHaveBeenCalledTimes(1);
		await unmount();

		const onClose = vi.fn();
		const second = render(GameModal, baseProps({ onClose, dismissOnBackdrop: false }));
		expect(document.querySelector('.game-modal-dismiss')).toBeNull();
		await second.unmount();
		expect(onClose).not.toHaveBeenCalled();
	});

	it('holds focus inside, wraps Tab, and returns focus on close', async () => {
		const outside = document.createElement('button');
		outside.textContent = 'Opener';
		document.body.appendChild(outside);
		outside.focus();
		const { unmount } = render(GameModal, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Goals' }).element();
		const close = dialog.querySelector<HTMLButtonElement>('.game-shell-close')!;
		const inside = dialog.querySelector<HTMLButtonElement>('#inside-action')!;

		await nextFrame();
		expect(document.activeElement).toBe(close);

		inside.focus();
		pressTab();
		expect(document.activeElement).toBe(close);
		pressTab(true);
		expect(document.activeElement).toBe(inside);

		await unmount();
		expect(document.activeElement).toBe(outside);
		outside.remove();
	});

	it('resets body scroll when the destination key changes', async () => {
		const tallContent = createRawSnippet(() => ({
			render: () => '<div style="height: 2000px">Tall modal body</div>'
		}));
		const props = baseProps({ children: tallContent, scrollResetKey: 'goals' });
		const view = render(GameModal, props);
		const body = document.querySelector<HTMLElement>('.game-modal-body')!;
		expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
		body.scrollTop = body.scrollHeight;
		expect(body.scrollTop).toBeGreaterThan(0);

		await view.rerender({ ...props, scrollResetKey: 'events' });
		expect(body.scrollTop).toBe(0);
	});

	it('establishes a width-only shell container and centers the dialog', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameModal, baseProps());
		const dialog = page.getByRole('dialog', { name: 'Goals' }).element();
		const style = getComputedStyle(dialog);
		const rect = dialog.getBoundingClientRect();

		expect(style.containerName).toBe('shell');
		expect(style.containerType).toBe('inline-size');
		expect(rect.width).toBeCloseTo(768, 0);
		expect(rect.left + rect.width / 2).toBeCloseTo(720, 0);
		expect(rect.top + rect.height / 2).toBeCloseTo(450, 0);
		await unmount();
	});

	it('supports a wider variant', async () => {
		await page.viewport(1440, 900);
		const { unmount } = render(GameModal, baseProps({ variant: 'wide' }));
		const dialog = page.getByRole('dialog', { name: 'Goals' }).element();

		expect(dialog.getAttribute('data-variant')).toBe('wide');
		expect(dialog.getBoundingClientRect().width).toBeCloseTo(1120, 0);
		await unmount();
	});

	it('fits inside a phone screen', async () => {
		await page.viewport(390, 844);
		const { unmount } = render(GameModal, baseProps({ variant: 'wide' }));
		const dialog = page.getByRole('dialog', { name: 'Goals' }).element();
		const rect = dialog.getBoundingClientRect();

		expect(rect.left).toBeGreaterThanOrEqual(0);
		expect(rect.right).toBeLessThanOrEqual(390);
		expect(rect.top).toBeGreaterThanOrEqual(0);
		expect(rect.bottom).toBeLessThanOrEqual(844);
		expect(rect.width).toBeCloseTo(374, 0);
		await unmount();
	});
});
