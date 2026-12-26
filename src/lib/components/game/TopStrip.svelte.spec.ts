import '$lib/styles/tokens.css';
import { page } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import { createNewGame } from '$lib/game/state';
import type { DailyReport, GameState, ProgressionTierId } from '$lib/game/types';
import TopStrip from './TopStrip.svelte';

function baseGame(overrides: Partial<GameState> = {}): GameState {
	return { ...createNewGame('convenience', 20260503), ...overrides };
}

function report(overrides: Partial<DailyReport> = {}): DailyReport {
	return {
		day: 1,
		netCashChange: 0,
		companyBookValueAfter: 10_000,
		storeReports: [],
		...overrides
	} as unknown as DailyReport;
}

function allClaims(): { tierId: ProgressionTierId; claimedOnDay: number }[] {
	return [
		{ tierId: 'local-shop', claimedOnDay: 10 },
		{ tierId: 'neighborhood-chain', claimedOnDay: 40 },
		{ tierId: 'regional-supplier', claimedOnDay: 90 },
		{ tierId: 'multi-city-operator', claimedOnDay: 150 },
		{ tierId: 'market-leader', claimedOnDay: 250 }
	];
}

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
		i18n: createI18n('en'),
		activeMapView: 'retail' as const,
		title: 'Harbor City',
		game: baseGame(),
		mode: 'sandbox' as const,
		onSelectView: vi.fn(),
		onOpenGoals: vi.fn(),
		onOpenMenu: vi.fn(),
		...overrides
	};
}

describe('TopStrip', () => {
	beforeEach(async () => {
		await page.viewport(1440, 900);
	});

	it('renders the city medallion, title, three-map switch and gear', async () => {
		const onSelectView = vi.fn();
		const onOpenMenu = vi.fn();
		render(TopStrip, baseProps({ onSelectView, onOpenMenu }));
		const header = page.getByRole('banner', { name: 'Status bar' });

		await expect.element(header).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Harbor City' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Retail City Map' }))
			.toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: 'Industry City Map' }).click();
		expect(onSelectView).toHaveBeenCalledWith('industry');
		await page.getByRole('button', { name: 'World Map' }).click();
		expect(onSelectView).toHaveBeenLastCalledWith('world');

		const gear = page.getByRole('button', { name: 'Menu' });
		await expect.element(gear).toHaveAttribute('data-testid', 'game-menu-trigger');
		await gear.click();
		expect(onOpenMenu).toHaveBeenCalledTimes(1);
		expect(document.querySelector('.medallion img')?.getAttribute('src')).toContain(
			'/assets/game/'
		);
	});

	it('shows cash with the last report net change', async () => {
		render(
			TopStrip,
			baseProps({
				game: baseGame({
					cash: 54_913,
					reports: [report({ day: 1, netCashChange: -200 }), report({ day: 2, netCashChange: 866 })]
				})
			})
		);

		await expect.element(page.getByTestId('cash-readout')).toHaveTextContent('$54,913');
		const readout = page.getByTestId('cash-readout').element();
		expect(readout.getAttribute('aria-hidden')).toBe('true');
		expect(readout.getAttribute('aria-label')).toBeNull();
		expect(document.querySelector('.cash-group .sr-only')?.textContent).toBe('Cash: $54,913');
		const change = document.querySelector('.cash-change')!;
		expect(change.textContent).toContain('+$866');
		expect(change.className).toContain('positive');
		expect(change.getAttribute('aria-label')).toBeNull();
		expect(change.querySelector('.sr-only')?.textContent).toBe('Last report change: +$866');

		const negative = render(
			TopStrip,
			baseProps({
				game: baseGame({
					cash: 10_000,
					reports: [report({ netCashChange: -250 })]
				})
			})
		);
		await expect.element(page.getByText('-$250', { exact: true })).toBeVisible();
		expect(document.querySelectorAll('.cash-change.negative')).toHaveLength(1);
		await negative.unmount();
	});

	it('renders the current tier goals as counters and opens Goals', async () => {
		const onOpenGoals = vi.fn();
		const game = baseGame({
			progression: { claims: [{ tierId: 'local-shop', claimedOnDay: 10 }] },
			stores: [
				{ ...baseGame().stores[0]!, id: 'store-1' },
				{ ...baseGame().stores[0]!, id: 'store-2', level: 2 }
			]
		});
		render(TopStrip, baseProps({ game, onOpenGoals }));

		const goals = page.getByRole('button', {
			name: 'Next milestone: Neighborhood Chain'
		});
		await expect.element(goals).toBeVisible();
		const counters = Array.from(document.querySelectorAll('.goal-counter')).map((node) =>
			node.textContent?.replace(/\s+/g, '')
		);
		expect(counters).toEqual(['2/3', '2/2', '2/3']);
		expect(
			Array.from(document.querySelectorAll('.goal-counter')).map((node) =>
				node.getAttribute('data-goal-id')
			)
		).toEqual([
			'neighborhood-chain-store-count',
			'neighborhood-chain-max-store-level',
			'neighborhood-chain-opened-cities'
		]);
		expect(document.querySelectorAll('.goal-counter.done')).toHaveLength(1);
		await expect.element(goals).toHaveAccessibleName('Next milestone: Neighborhood Chain');
		await expect
			.element(goals)
			.toHaveAccessibleDescription(
				/Operate 3 stores — Actual 2 · Target 3.*Upgrade a store to level 2 — Actual 2 · Target 2.*Open 3 cities \(starter cities included\) — Actual 2 · Target 3/
			);
		const summaryId = goals.element().getAttribute('aria-describedby');
		expect(summaryId).toBeTruthy();
		expect(document.getElementById(summaryId!)?.textContent).toContain(
			'Open 3 cities (starter cities included) — Actual 2 · Target 3'
		);
		expect(document.querySelectorAll('.goal-counter[aria-hidden="true"]')).toHaveLength(3);
		await goals.click();
		expect(onOpenGoals).toHaveBeenCalledTimes(1);
	});

	it('keeps compact goal counters non-overlapping at desktop and phone widths', async () => {
		const game = baseGame({
			reports: [report({ day: 1, companyBookValueAfter: 50_000 })]
		});
		const assertGeometry = async () => {
			const goals = page.getByRole('button', { name: 'Next milestone: Local Shop' });
			await expect.element(goals).toBeVisible();
			await expect.element(goals).toHaveAccessibleDescription(/\$50,000.*\$70,000/);
			const strip = document.querySelector('.top-strip')!.getBoundingClientRect();
			const counters = Array.from(document.querySelectorAll<HTMLElement>('.goal-counter'));
			expect(counters).toHaveLength(2);
			expect(counters[0]!.textContent).toContain('1/2');
			expect(counters[1]!.textContent).toContain('$50K/$70K');
			expect(counters[1]!.getAttribute('title')).toContain('$50,000');
			expect(counters[1]!.getAttribute('title')).toContain('$70,000');
			const rects = counters.map((node) => node.getBoundingClientRect());
			const valueRects = Array.from(document.querySelectorAll<HTMLElement>('.goal-value')).map(
				(node) => node.getBoundingClientRect()
			);
			rects.forEach((rect, index) => {
				expect(rect.left).toBeGreaterThanOrEqual(strip.left - 0.5);
				expect(rect.right).toBeLessThanOrEqual(strip.right + 0.5);
				expect(valueRects[index]!.left).toBeGreaterThanOrEqual(rect.left - 0.5);
				expect(valueRects[index]!.right).toBeLessThanOrEqual(rect.right + 0.5);
				if (index > 0) {
					expect(rect.left).toBeGreaterThanOrEqual(rects[index - 1]!.right - 0.5);
					expect(valueRects[index]!.left).toBeGreaterThanOrEqual(
						valueRects[index - 1]!.right - 0.5
					);
				}
			});
			const goalsRect = document.querySelector('.goals')!.getBoundingClientRect();
			expect(goalsRect.left).toBeGreaterThanOrEqual(0);
			expect(goalsRect.right).toBeLessThanOrEqual(window.innerWidth);
			return goalsRect;
		};

		const desktop = render(TopStrip, baseProps({ game }));
		await assertGeometry();
		await desktop.unmount();

		await page.viewport(390, 844);
		const phone = render(TopStrip, baseProps({ game }));
		const goalsRect = await assertGeometry();
		const cashRect = document.querySelector('.cash-group')!.getBoundingClientRect();
		const gearRect = document.querySelector('.gear-button')!.getBoundingClientRect();
		expect(cashRect.right).toBeLessThanOrEqual(goalsRect.left + 0.5);
		expect(goalsRect.right).toBeLessThanOrEqual(gearRect.left + 0.5);
		await phone.unmount();
	});

	it('keeps the city block and map switch clear of a three-goal strip at 1000px', async () => {
		await page.viewport(1000, 800);
		const game = baseGame({
			progression: { claims: [{ tierId: 'local-shop', claimedOnDay: 10 }] },
			stores: [
				{ ...baseGame().stores[0]!, id: 'store-1' },
				{ ...baseGame().stores[0]!, id: 'store-2', level: 2 }
			]
		});
		render(TopStrip, baseProps({ game }));
		const goals = page.getByRole('button', { name: 'Next milestone: Neighborhood Chain' });
		await expect.element(goals).toBeVisible();

		const cityBlock = document.querySelector('.city-block')!.getBoundingClientRect();
		const goalsRect = document.querySelector('.goals')!.getBoundingClientRect();
		const worldButton = document
			.querySelector<HTMLElement>('.map-view-button:last-child')!
			.getBoundingClientRect();
		const resources = document.querySelector('.resources')!.getBoundingClientRect();
		expect(cityBlock.right).toBeLessThanOrEqual(goalsRect.left + 0.5);
		expect(worldButton.right).toBeLessThanOrEqual(goalsRect.left + 0.5);
		expect(goalsRect.right).toBeLessThanOrEqual(resources.left + 0.5);
	});

	it('hides the goal strip in a challenge and before founding', async () => {
		const scenario = render(TopStrip, baseProps({ mode: 'scenario' }));
		expect(document.querySelector('.goals, .goals-trophy')).toBeNull();
		await expect.element(page.getByTestId('cash-readout')).toBeVisible();
		await scenario.unmount();

		const unfounded = render(TopStrip, baseProps({ game: null }));
		expect(document.querySelector('.goals, .goals-trophy')).toBeNull();
		expect(document.querySelector('[data-testid="cash-readout"]')).toBeNull();
		await expect.element(page.getByRole('button', { name: 'Menu' })).toBeVisible();
		await unfounded.unmount();
	});

	it('shows a small trophy after all steps are done with the completion summary', async () => {
		const onOpenGoals = vi.fn();
		const game = baseGame({
			day: 300,
			storeCap: 8,
			reports: [report({ day: 250, companyBookValueAfter: 180_000 })],
			progression: { claims: allClaims() }
		});
		render(TopStrip, baseProps({ game, onOpenGoals }));

		const trophy = page.getByRole('button', { name: 'Company goals complete' });
		await expect.element(trophy).toBeVisible();
		const title = trophy.element().getAttribute('title') ?? '';
		expect(title).toContain('day 250');
		expect(title).toContain('$180,000');
		expect(title).toContain('Current store limit: 8');
		expect(document.querySelectorAll('.goal-counter')).toHaveLength(0);
		await trophy.click();
		expect(onOpenGoals).toHaveBeenCalledTimes(1);
	});

	it('keeps the map switch reachable from the medallion at intermediate desktop widths', async () => {
		const game = baseGame({ reports: [report({ day: 1, netCashChange: 866 })] });
		for (const width of [601, 720, 900]) {
			await page.viewport(width, 800);
			const onSelectView = vi.fn();
			const view = render(TopStrip, baseProps({ game, onSelectView }));
			await expect.element(page.getByRole('heading', { name: 'Harbor City' })).toBeVisible();
			const titleRect = document.querySelector('.city-title')!.getBoundingClientRect();
			expect(titleRect.width).toBeGreaterThanOrEqual(60);
			expect(titleRect.height).toBeGreaterThan(0);
			const medallionRect = document
				.querySelector('.top-strip .medallion')!
				.getBoundingClientRect();
			expect(titleRect.left).toBeGreaterThanOrEqual(medallionRect.right - 0.5);
			const change = document.querySelector<HTMLElement>('.cash-change')!;
			expect(change).not.toBeNull();
			expect(change.textContent).toContain('+$866');
			expect(change.getBoundingClientRect().width).toBeGreaterThan(0);
			expect(getComputedStyle(change).display).not.toBe('none');

			const medallion = page.getByRole('button', { name: 'Map view' });
			await expect.element(medallion).toBeVisible();
			const header = document.querySelector('.top-strip')!.getBoundingClientRect();
			expect(header.left).toBeGreaterThanOrEqual(0);
			expect(header.right).toBeLessThanOrEqual(width + 0.5);

			await medallion.click();
			const industry = page.getByRole('button', { name: 'Industry City Map' });
			await expect.element(industry).toBeVisible();
			const goalsRect = document.querySelector('.goals')!.getBoundingClientRect();
			const cashRect = document.querySelector('.cash-group')!.getBoundingClientRect();
			const gearRect = document.querySelector('.gear-button')!.getBoundingClientRect();
			expect(titleRect.right).toBeLessThanOrEqual(cashRect.left + 0.5);
			expect(cashRect.right).toBeLessThanOrEqual(goalsRect.left + 0.5);
			expect(goalsRect.right).toBeLessThanOrEqual(gearRect.left + 0.5);
			expect(gearRect.right).toBeLessThanOrEqual(width + 0.5);
			await industry.click();
			expect(onSelectView).toHaveBeenCalledWith('industry');
			await view.unmount();
		}
	});

	it('keeps the title readable with three goals and large cash values at intermediate desktop widths', async () => {
		const game = baseGame({
			cash: 1_000_000_000,
			progression: { claims: [{ tierId: 'local-shop', claimedOnDay: 10 }] },
			reports: [report({ day: 1, netCashChange: 1_000_000_000 })]
		});
		for (const width of [601, 720, 900]) {
			await page.viewport(width, 800);
			const onSelectView = vi.fn();
			const view = render(TopStrip, baseProps({ game, onSelectView }));

			await expect.element(page.getByRole('heading', { name: 'Harbor City' })).toBeVisible();
			const titleRect = document.querySelector('.city-title')!.getBoundingClientRect();
			const header = document.querySelector('.top-strip')!.getBoundingClientRect();
			const medallionRect = document
				.querySelector('.top-strip .medallion')!
				.getBoundingClientRect();
			expect(document.querySelectorAll('.goal-counter')).toHaveLength(3);
			expect(titleRect.width).toBeGreaterThanOrEqual(60);
			expect(titleRect.left).toBeGreaterThanOrEqual(medallionRect.right - 0.5);
			expect(titleRect.left).toBeGreaterThanOrEqual(header.left);
			expect(titleRect.right).toBeLessThanOrEqual(header.right);

			const cash = document.querySelector('.cash-value')!;
			expect(cash.textContent).toBe('$1B');
			expect(cash.getAttribute('title')).toBe('$1,000,000,000');
			expect(cash.getBoundingClientRect().width).toBeGreaterThan(0);
			expect(document.querySelector('.cash-group .sr-only')?.textContent).toBe(
				'Cash: $1,000,000,000'
			);
			const change = document.querySelector<HTMLElement>('.cash-change')!;
			expect(change.textContent).toContain('+$1B');
			expect(change.querySelector('.sr-only')?.textContent).toBe(
				'Last report change: +$1,000,000,000'
			);
			expect(getComputedStyle(change).display).not.toBe('none');
			expect(change.getBoundingClientRect().width).toBeGreaterThan(0);

			const cashRect = document.querySelector('.cash-group')!.getBoundingClientRect();
			const goalsRect = document.querySelector('.goals')!.getBoundingClientRect();
			const gearRect = document.querySelector('.gear-button')!.getBoundingClientRect();
			expect(titleRect.right).toBeLessThanOrEqual(cashRect.left + 0.5);
			expect(cashRect.right).toBeLessThanOrEqual(goalsRect.left + 0.5);
			expect(goalsRect.right).toBeLessThanOrEqual(gearRect.left + 0.5);
			expect(gearRect.right).toBeLessThanOrEqual(width + 0.5);
			expect(header.left).toBeGreaterThanOrEqual(0);
			expect(header.right).toBeLessThanOrEqual(width + 0.5);

			const medallion = page.getByRole('button', { name: 'Map view' });
			await expect.element(medallion).toBeVisible();
			await medallion.click();
			const industry = page.getByRole('button', { name: 'Industry City Map' });
			await expect.element(industry).toBeVisible();
			await industry.click();
			expect(onSelectView).toHaveBeenCalledWith('industry');
			await view.unmount();
		}
	});

	it('keeps compact cash and three goal counters clear at narrow phone widths', async () => {
		const game = baseGame({
			cash: 12_345_678,
			progression: { claims: [{ tierId: 'local-shop', claimedOnDay: 10 }] },
			stores: [
				{ ...baseGame().stores[0]!, id: 'store-1' },
				{ ...baseGame().stores[0]!, id: 'store-2', level: 2 }
			]
		});
		for (const width of [390, 320]) {
			await page.viewport(width, 800);
			const view = render(TopStrip, baseProps({ game }));
			await expect
				.element(page.getByRole('button', { name: 'Next milestone: Neighborhood Chain' }))
				.toBeVisible();
			const cash = document.querySelector('.cash-value')!;
			expect(cash.textContent).toBe('$12.3M');
			expect(cash.getAttribute('aria-hidden')).toBe('true');
			expect(document.querySelector('.cash-group .sr-only')?.textContent).toBe('Cash: $12,345,678');
			expect(document.querySelectorAll('.goal-counter')).toHaveLength(3);

			const header = document.querySelector('.top-strip')!.getBoundingClientRect();
			const cashRect = document.querySelector('.cash-group')!.getBoundingClientRect();
			const goalsRect = document.querySelector('.goals')!.getBoundingClientRect();
			const gearRect = document.querySelector('.gear-button')!.getBoundingClientRect();
			const counters = Array.from(document.querySelectorAll<HTMLElement>('.goal-counter')).map(
				(node) => node.getBoundingClientRect()
			);
			expect(cashRect.left).toBeGreaterThanOrEqual(header.left - 0.5);
			expect(cashRect.right).toBeLessThanOrEqual(goalsRect.left + 0.5);
			expect(goalsRect.right).toBeLessThanOrEqual(gearRect.left + 0.5);
			expect(gearRect.right).toBeLessThanOrEqual(header.right + 0.5);
			expect(goalsRect.left).toBeGreaterThanOrEqual(header.left - 0.5);
			for (let index = 0; index < counters.length; index += 1) {
				expect(counters[index]!.left).toBeGreaterThanOrEqual(header.left - 0.5);
				expect(counters[index]!.right).toBeLessThanOrEqual(header.right + 0.5);
				if (index > 0) {
					expect(counters[index]!.left).toBeGreaterThanOrEqual(counters[index - 1]!.right - 0.5);
				}
			}
			await view.unmount();
		}
	});

	it('opens the map switch from the medallion on phones', async () => {
		await page.viewport(390, 844);
		const onSelectView = vi.fn();
		render(TopStrip, baseProps({ onSelectView }));

		const medallion = page.getByRole('button', { name: 'Map view' });
		await expect.element(medallion).toBeVisible();
		const nav = document.querySelector('.map-switch')!;
		expect(getComputedStyle(nav).display).toBe('none');
		await expect.element(medallion).toHaveAttribute('aria-expanded', 'false');
		const rect = document.querySelector('.top-strip')!.getBoundingClientRect();
		expect(rect.left).toBeGreaterThanOrEqual(0);
		expect(rect.right).toBeLessThanOrEqual(390);
		expect(Math.round(rect.height)).toBe(58);

		await medallion.click();
		await expect.element(medallion).toHaveAttribute('aria-expanded', 'true');
		expect(getComputedStyle(nav).display).toBe('flex');
		const industry = page.getByRole('button', { name: 'Industry City Map' });
		await expect.element(industry).toBeVisible();
		await industry.click();
		expect(onSelectView).toHaveBeenCalledWith('industry');
		expect(getComputedStyle(nav).display).toBe('none');
	});
});
