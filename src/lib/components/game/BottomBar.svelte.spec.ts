import '$lib/styles/tokens.css';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { GAME_DESTINATION_TABLE } from '$lib/game/navigation';
import { createI18n } from '$lib/i18n';
import BottomBar from './BottomBar.svelte';

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
		i18n: createI18n('en'),
		activeMapView: 'retail' as const,
		onToggleBuild: vi.fn(),
		onOpenDestination: vi.fn(),
		...overrides
	};
}

describe('BottomBar', () => {
	beforeEach(async () => {
		await page.viewport(1440, 900);
	});

	it('renders Build, Stores, Staff, Supply and Money in order and reports clicks', async () => {
		const onToggleBuild = vi.fn();
		const onOpenDestination = vi.fn();
		render(BottomBar, baseProps({ onToggleBuild, onOpenDestination }));

		const bar = page.getByRole('navigation', { name: 'Main bar' });
		await expect.element(bar).toBeVisible();
		const buttons = Array.from(document.querySelectorAll('.bottom-bar .bar-button'));
		expect(buttons.map((node) => node.getAttribute('aria-label'))).toEqual([
			'Build',
			'Stores',
			'Staff',
			'Supply',
			'Money'
		]);
		await page.getByRole('button', { name: 'Build' }).click();
		expect(onToggleBuild).toHaveBeenCalledTimes(1);
		for (const label of ['Stores', 'Staff', 'Supply', 'Money']) {
			await page.getByRole('button', { name: label }).click();
		}
		expect(onOpenDestination.mock.calls.map(([id]) => id)).toEqual([
			'stores',
			'staff',
			'supply',
			'money'
		]);

		// Shortcut attributes derive from the one navigation table.
		const build = document.querySelector('.bar-build')!;
		const buildKey = GAME_DESTINATION_TABLE.build.shortcuts[0]!.key.toUpperCase();
		expect(build.getAttribute('aria-keyshortcuts')).toBe(buildKey);
		expect(build.getAttribute('title')).toBe(`Build (${buildKey})`);
		const labels = {
			stores: 'Stores',
			staff: 'Staff',
			supply: 'Supply',
			money: 'Money'
		} as const;
		for (const [id, label] of Object.entries(labels)) {
			const table = GAME_DESTINATION_TABLE[id as keyof typeof labels];
			const keys = table.shortcuts.map(({ key }) => key.toUpperCase());
			const button = Array.from(document.querySelectorAll('.bottom-bar .bar-button')).find(
				(node) => node.getAttribute('aria-label') === label
			)!;
			expect(button.getAttribute('aria-keyshortcuts')).toBe(keys.join(' '));
			expect(button.getAttribute('title')).toBe(`${label} (${keys.join(' / ')})`);
		}
	});

	it('shows alert badges from the read model badges and names them accessibly', async () => {
		render(BottomBar, baseProps({ badges: { stores: 3, staff: 1, supply: 0, money: 2 } }));

		const buttonFor = (label: string) =>
			Array.from(document.querySelectorAll('.bottom-bar .bar-button')).find(
				(node) =>
					node.getAttribute('aria-label') === label ||
					(node.getAttribute('aria-label') ?? '').startsWith(`${label},`)
			);
		const badgeFor = (label: string) =>
			buttonFor(label)?.querySelector('.bar-badge')?.textContent ?? null;
		expect(badgeFor('Stores')).toBe('3');
		expect(badgeFor('Staff')).toBe('1');
		expect(badgeFor('Money')).toBe('2');
		expect(badgeFor('Supply')).toBeNull();
		expect(document.querySelectorAll('.bar-badge')).toHaveLength(3);
		expect(buttonFor('Stores')?.getAttribute('aria-label')).toBe('Stores, 3 alerts');
		expect(buttonFor('Staff')?.getAttribute('aria-label')).toBe('Staff, 1 alert');
		expect(buttonFor('Money')?.getAttribute('aria-label')).toBe('Money, 2 alerts');
		expect(buttonFor('Supply')?.getAttribute('aria-label')).toBe('Supply');
		expect(buttonFor('Stores')?.querySelector('.bar-badge')?.getAttribute('aria-hidden')).toBe(
			'true'
		);
	});

	it('highlights Stores while store detail is open', async () => {
		const view = render(BottomBar, baseProps({ storesDetailOpen: true }));
		await expect
			.element(page.getByRole('button', { name: 'Stores' }))
			.toHaveAttribute('aria-pressed', 'true');
		expect(
			page.getByRole('button', { name: 'Stores' }).element().classList.contains('active')
		).toBe(true);
		await view.unmount();
	});

	it('adds the rail button beside Build only on the industry map', async () => {
		const onToggleRailBuild = vi.fn();
		const retail = render(BottomBar, baseProps({ activeMapView: 'retail', onToggleRailBuild }));
		await expect.element(page.getByRole('button', { name: 'Build rail' })).not.toBeInTheDocument();
		await retail.unmount();

		const industry = render(
			BottomBar,
			baseProps({
				activeMapView: 'industry',
				railActive: true,
				onToggleRailBuild
			})
		);
		const buttons = Array.from(document.querySelectorAll('.bottom-bar .bar-button'));
		expect(buttons.map((node) => node.getAttribute('aria-label'))).toEqual([
			'Build',
			'Build rail',
			'Stores',
			'Staff',
			'Supply',
			'Money'
		]);
		const rail = page.getByRole('button', { name: 'Build rail' });
		await expect.element(rail).toHaveAttribute('aria-pressed', 'true');
		await rail.click();
		expect(onToggleRailBuild).toHaveBeenCalledTimes(1);
		await industry.unmount();
	});

	it('disables and dims Build on the world map', async () => {
		const onToggleBuild = vi.fn();
		render(BottomBar, baseProps({ activeMapView: 'world', onToggleBuild }));

		const build = page.getByRole('button', { name: 'Build' });
		await expect.element(build).toBeDisabled();
		const style = getComputedStyle(build.element());
		expect(style.filter).toContain('grayscale');
		(build.element() as HTMLButtonElement).click();
		expect(onToggleBuild).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: 'Build rail' })).not.toBeInTheDocument();
	});

	it('reflects the active destination and build state', async () => {
		const props = baseProps({ activeDestination: 'supply' });
		const view = render(BottomBar, props);

		await expect
			.element(page.getByRole('button', { name: 'Supply' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('button', { name: 'Stores' }))
			.toHaveAttribute('aria-pressed', 'false');
		expect(page.getByRole('button', { name: 'Build' }).element().getAttribute('aria-pressed')).toBe(
			'false'
		);
		await view.unmount();

		render(BottomBar, baseProps({ activeDestination: 'stores', buildActive: true }));
		await expect
			.element(page.getByRole('button', { name: 'Build' }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByRole('button', { name: 'Stores' }))
			.toHaveAttribute('aria-pressed', 'true');
	});

	it('shows the disabled reason and save-check retry just above the bar', async () => {
		const onRetrySaveRead = vi.fn();
		const props = baseProps({
			disabledReason: 'Saved data must be read before founding.',
			onRetrySaveRead
		});
		const view = render(BottomBar, props);

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('Saved data must be read before founding.');
		const retry = page.getByRole('button', { name: 'Retry save read' });
		await expect.element(retry).toBeVisible();
		await retry.click();
		expect(onRetrySaveRead).toHaveBeenCalledTimes(1);

		await view.rerender({ ...props, saveReadRetryPending: true });
		await expect.element(retry).toBeDisabled();
		await view.unmount();

		const quiet = render(BottomBar, baseProps());
		expect(document.querySelector('.bar-notice')).toBeNull();
		await quiet.unmount();
	});

	it('fills the width in the phone form', async () => {
		await page.viewport(390, 844);
		render(BottomBar, baseProps({ activeMapView: 'industry' }));

		const bar = document.querySelector('.bottom-bar')!;
		const barRect = bar.getBoundingClientRect();
		expect(barRect.left).toBeCloseTo(8, 0);
		expect(barRect.right).toBeCloseTo(382, 0);
		expect(barRect.bottom).toBeCloseTo(844 - 10, 0);
		expect(barRect.height).toBeCloseTo(80, 0);
		expect(document.querySelectorAll('.bottom-bar .bar-button')).toHaveLength(6);
		for (const button of Array.from(document.querySelectorAll('.bottom-bar .bar-button'))) {
			const rect = button.getBoundingClientRect();
			expect(rect.left).toBeGreaterThanOrEqual(barRect.left);
			expect(rect.right).toBeLessThanOrEqual(barRect.right);
		}
	});

	it('gives all five phone buttons equal width', async () => {
		await page.viewport(390, 844);
		render(BottomBar, baseProps());
		const widths = Array.from(document.querySelectorAll('.bottom-bar .bar-button')).map(
			(node) => node.getBoundingClientRect().width
		);
		expect(widths).toHaveLength(5);
		for (const width of widths) {
			expect(width).toBeCloseTo(widths[0]!, 0);
		}
	});
});
