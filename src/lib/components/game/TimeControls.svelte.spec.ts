import '$lib/styles/tokens.css';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import BottomBar from './BottomBar.svelte';
import TimeControls from './TimeControls.svelte';

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
		i18n: createI18n('en'),
		day: 45,
		paused: false,
		simulationSpeed: 1 as const,
		onTogglePause: vi.fn(),
		onSelectSpeed: vi.fn(),
		...overrides
	};
}

describe('TimeControls', () => {
	beforeEach(async () => {
		await page.viewport(1440, 900);
	});

	it('toggles play and pause with the expected accessible names', async () => {
		const onTogglePause = vi.fn();
		const props = baseProps({ onTogglePause });
		const view = render(TimeControls, props);

		await expect.element(page.getByRole('group', { name: 'Time controls' })).toBeVisible();
		const pause = page.getByRole('button', { name: 'Pause' });
		await expect.element(pause).toBeVisible();
		await pause.click();
		expect(onTogglePause).toHaveBeenCalledTimes(1);

		await view.rerender({ ...props, paused: true });
		await expect.element(page.getByRole('button', { name: 'Resume' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

		await view.rerender({ ...props, paused: false, pauseDisabled: true });
		await expect.element(page.getByRole('button', { name: 'Pause' })).toBeDisabled();
	});

	it('selects simulation speeds and disables speed buttons when advancement is blocked', async () => {
		const onSelectSpeed = vi.fn();
		const props = baseProps({ onSelectSpeed });
		const view = render(TimeControls, props);

		await expect.element(page.getByRole('group', { name: 'Simulation speed' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: '1×' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('button', { name: '2×' }))
			.toHaveAttribute('aria-pressed', 'false');
		await page.getByRole('button', { name: '2×' }).click();
		expect(onSelectSpeed).toHaveBeenCalledWith(2);
		await page.getByRole('button', { name: '5×' }).click();
		expect(onSelectSpeed).toHaveBeenLastCalledWith(5);

		await view.rerender({ ...props, simulationSpeed: 2 as const });
		await expect
			.element(page.getByRole('button', { name: '2×' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('button', { name: '1×' }))
			.toHaveAttribute('aria-pressed', 'false');

		await view.rerender({ ...props, advanceDisabled: true });
		for (const speed of ['1×', '2×', '5×']) {
			await expect.element(page.getByRole('button', { name: speed })).toBeDisabled();
		}
		await expect.element(page.getByRole('button', { name: 'Pause' })).toBeDisabled();
	});

	it('shows the day readout and delivery dots from the replenishment cadence', async () => {
		const props = baseProps({ day: 45 });
		const view = render(TimeControls, props);

		const day = document.querySelector('.day')!;
		expect(day.textContent?.trim()).toBe('Day 45');
		expect(day.getAttribute('aria-label')).toBe('Day 45');
		expect(document.querySelectorAll('.dot')).toHaveLength(6);
		expect(document.querySelectorAll('.dot.filled')).toHaveLength(3);
		await expect.element(page.getByRole('img', { name: 'Next delivery: day 49' })).toBeVisible();

		await view.rerender({ ...props, day: 7 });
		expect(document.querySelectorAll('.dot.filled')).toHaveLength(6);
		await expect.element(page.getByRole('img', { name: 'Next delivery: day 7' })).toBeVisible();

		await view.rerender({ ...props, day: 8 });
		expect(document.querySelectorAll('.dot.filled')).toHaveLength(1);
		await expect.element(page.getByRole('img', { name: 'Next delivery: day 14' })).toBeVisible();
	});

	it('falls back to defaults when optional time props are omitted', async () => {
		render(TimeControls, { i18n: createI18n('en') });

		await expect.element(page.getByRole('button', { name: 'Pause' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: '1×' }))
			.toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: 'Pause' }).click();
		await page.getByRole('button', { name: '2×' }).click();
		expect(document.querySelector('.day')?.textContent?.trim()).toBe('Day 1');
	});

	it('floats as a compact row above the bar on phones', async () => {
		await page.viewport(390, 844);
		render(TimeControls, baseProps());

		const root = document.querySelector('.time-controls')!;
		const rect = root.getBoundingClientRect();
		expect(getComputedStyle(root).flexDirection).toBe('row');
		expect(rect.left).toBeGreaterThanOrEqual(0);
		expect(rect.right).toBeLessThanOrEqual(390);
		expect(rect.top).toBeGreaterThanOrEqual(0);
		expect(rect.bottom).toBeLessThanOrEqual(844 - 90);
		await expect.element(page.getByRole('button', { name: 'Pause' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: '5×' })).toBeVisible();
		expect(document.querySelectorAll('.dot')).toHaveLength(6);
	});

	it('never overlaps the bottom bar at narrow desktop widths or the acceptance sizes', async () => {
		const i18n = createI18n('en');
		const timeView = render(TimeControls, baseProps());
		const barView = render(BottomBar, {
			i18n,
			onToggleBuild: vi.fn(),
			onOpenDestination: vi.fn()
		});
		try {
			for (const [width, height] of [
				[601, 800],
				[720, 720],
				[900, 900],
				[1140, 900],
				[1280, 720],
				[1440, 900],
				[390, 844],
				[600, 800]
			] as const) {
				await page.viewport(width, height);
				const time = document.querySelector('.time-controls')!.getBoundingClientRect();
				const bar = document.querySelector('.bottom-bar')!.getBoundingClientRect();
				expect(time.left).toBeGreaterThanOrEqual(0);
				expect(time.right).toBeLessThanOrEqual(width);
				expect(time.top).toBeGreaterThanOrEqual(0);
				expect(time.bottom).toBeLessThanOrEqual(height);
				expect(bar.left).toBeGreaterThanOrEqual(0);
				expect(bar.right).toBeLessThanOrEqual(width);
				expect(
					time.left < bar.right &&
						bar.left < time.right &&
						time.top < bar.bottom &&
						bar.top < time.bottom
				).toBe(false);
				if (width <= 1140) {
					// Intermediate and phone widths stack the compact time row
					// above the bar instead of letting the desktop column cover
					// its right-hand buttons.
					expect(time.bottom).toBeLessThanOrEqual(bar.top + 1);
				}
			}
		} finally {
			await timeView.unmount();
			await barView.unmount();
		}
	});
});
