import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { LocalizedGameAlert } from '$lib/i18n/localizedTypes';
import { createI18n } from '$lib/i18n';
import type { MaterialId } from '$lib/game/types';
import TopBar from './TopBar.svelte';

const alerts: LocalizedGameAlert[] = [
	{
		id: 'event-modifier:event-modifier-1',
		kind: 'event-modifier',
		message: 'Corner Market modifier is active',
		modifierId: 'event-modifier-1',
		managementPanelId: 'decisions'
	}
];

function industryProps(
	industryInventory: Partial<Record<MaterialId, number>>,
	prioritizedMaterialIds: MaterialId[] | null = null
) {
	const props = $state({
		eyebrow: 'Industry',
		title: 'Industry City',
		day: 42,
		cash: 12000,
		alerts: [] as LocalizedGameAlert[],
		i18n: createI18n('en'),
		activeLocale: 'en' as const,
		onSelectAlert: vi.fn(),
		activeMapView: 'industry' as const,
		onSelectView: vi.fn(),
		onSelectLocale: vi.fn(),
		industryInventory,
		prioritizedMaterialIds
	});
	return props;
}

function readoutLabels(): Array<string | null> {
	return Array.from(document.querySelectorAll('.inventory-count')).map((node) =>
		node.getAttribute('aria-label')
	);
}

describe('TopBar', () => {
	it('ranks stocked chain materials first, then other stock, then zero chain materials', async () => {
		expect.assertions(4);
		const props = industryProps({ sugar: 40, water: 2 }, ['electronic-accessories']);
		render(TopBar, props);

		// Stocked materials fill slots before zero-count chain outputs; the
		// grain/flour/oilseeds defaults never appear while chain materials exist.
		await expect.element(page.getByLabelText('Sugar: 40')).toBeVisible();
		expect(readoutLabels()).toEqual(['Sugar: 40', 'Water: 2', 'Electronic Accessories: 0']);

		// A stocked chain material leads; quantity ties resolve by id and
		// zero-stock chain materials trail the real inventory.
		props.industryInventory = { snacks: 4, 'bottled-water': 4 };
		props.prioritizedMaterialIds = ['drinks', 'essentials', 'snacks', 'bottled-water'];
		await expect.element(page.getByLabelText('Bottled Water: 4')).toBeVisible();
		expect(readoutLabels()).toEqual(['Bottled Water: 4', 'Snacks: 4', 'Drinks: 0']);
	});

	it('keeps the stable quantity-ordered fallback with at most three readouts when no stores exist', async () => {
		expect.assertions(4);
		const props = industryProps({ grain: 1200, flour: 80, sugar: 40, water: 2, fruit: 9 });
		render(TopBar, props);

		expect(readoutLabels()).toEqual(['Grain: 1,200', 'Flour: 80', 'Sugar: 40']);
		expect(document.querySelectorAll('.inventory-count')).toHaveLength(3);

		props.industryInventory = {};
		await expect.element(page.getByLabelText('Grain: 0')).toBeVisible();
		expect(readoutLabels()).toEqual(['Grain: 0', 'Flour: 0', 'Oilseeds: 0']);
	});

	it('shows active-city stock counters in industry view and updates with the inventory prop', async () => {
		const props = $state({
			eyebrow: 'Industry',
			title: 'Industry City',
			day: 42,
			cash: 12000,
			alerts: [],
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'industry' as const,
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn(),
			industryInventory: { grain: 1200, flour: 80, sugar: 40, water: 2 }
		});
		render(TopBar, props);
		await expect.element(page.getByText('1,200', { exact: true })).toBeVisible();
		await expect.element(page.getByText('80', { exact: true })).toBeVisible();
		await expect.element(page.getByText('40', { exact: true })).toBeVisible();
		expect(document.querySelectorAll('.inventory-count')).toHaveLength(3);
		props.industryInventory = { grain: 0, flour: 5, sugar: 0, water: 300 };
		await expect.element(page.getByText('300', { exact: true })).toBeVisible();
	});

	it('renders the location, day and cash', async () => {
		expect.assertions(5);
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: 42,
			cash: 128400,
			alerts: [],
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'retail',
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn()
		});
		await expect.element(page.getByRole('banner', { name: /status bar/i })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: /harbor city/i })).toBeVisible();
		await expect.element(page.getByLabelText('Day 42')).toBeVisible();
		await expect.element(page.getByText(/\$128,400/)).toBeVisible();
		const clock = document.querySelector<HTMLElement>('.day-ticker .hud-icon-image')!;
		expect(getComputedStyle(clock).width).toBe('18px');
	});

	it('shows the alert count and deep-links a clicked alert', async () => {
		expect.assertions(2);
		const onSelectAlert = vi.fn();
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: 1,
			cash: 0,
			alerts,
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert,
			activeMapView: 'retail',
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn()
		});
		await expect
			.element(
				page.getByRole('button', { name: '1 alert', exact: true }).getByText('1', { exact: true })
			)
			.toBeVisible();
		await page.getByRole('button', { name: /alert/i }).click();
		await page.getByRole('button', { name: /corner market/i }).click();
		expect(onSelectAlert).toHaveBeenCalledWith(alerts[0]);
	});

	it('dismisses the alerts popover on an outside pointer press', async () => {
		expect.assertions(2);
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: 1,
			cash: 0,
			alerts,
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'retail',
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn()
		});
		await page.getByRole('button', { name: /alert/i }).click();
		await expect.element(page.getByRole('group', { name: /alerts list/i })).toBeVisible();
		document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await expect.element(page.getByRole('group', { name: /alerts list/i })).not.toBeInTheDocument();
	});

	it('switches views directly from the status bar', async () => {
		expect.assertions(2);
		const onSelectView = vi.fn();
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: 1,
			cash: 0,
			alerts: [],
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'retail',
			onSelectView,
			onSelectLocale: vi.fn()
		});
		await expect.element(page.getByRole('button', { name: /industry city map/i })).toBeVisible();
		await page.getByRole('button', { name: /industry city map/i }).click();
		expect(onSelectView).toHaveBeenCalledWith('industry');
	});

	it('omits the day and cash readouts when they are null', async () => {
		expect.assertions(2);
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: null,
			cash: null,
			alerts: [],
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'retail',
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn()
		});
		await expect.element(page.getByText(/day \d/i)).not.toBeInTheDocument();
		await expect.element(page.getByText(/\$/)).not.toBeInTheDocument();
	});

	it('shows a "No alerts" message when the popover is opened with zero alerts', async () => {
		expect.assertions(1);
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: 1,
			cash: 0,
			alerts: [],
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'retail',
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn()
		});
		await page.getByRole('button', { name: /^alerts$/i }).click();
		await expect.element(page.getByText(/no alerts/i)).toBeVisible();
	});

	it('announces a plural alert count when there is more than one alert', async () => {
		expect.assertions(1);
		render(TopBar, {
			eyebrow: 'Retail City Map',
			title: 'Harbor City',
			day: 1,
			cash: 0,
			alerts: [
				{ id: 'a1', kind: 'store-stock', message: 'First alert' },
				{ id: 'a2', kind: 'decision', message: 'Second alert' }
			],
			i18n: createI18n('en'),
			activeLocale: 'en' as const,
			onSelectAlert: vi.fn(),
			activeMapView: 'retail',
			onSelectView: vi.fn(),
			onSelectLocale: vi.fn()
		});
		await expect.element(page.getByText(/2 alerts/i)).toBeVisible();
	});
});
