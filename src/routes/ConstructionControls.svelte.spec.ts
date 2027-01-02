import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n, type I18nBundle } from '$lib/i18n';
import type { MapViewId } from '$lib/game/mapViewKeepAlive';
import type { createConstructionUi } from './constructionUi.svelte';
import ConstructionControls from './ConstructionControls.svelte';

type ConstructionUi = ReturnType<typeof createConstructionUi>;

function renderControls(
	overrides: {
		view?: MapViewId;
		placing?: boolean;
		menuOpen?: boolean;
		drawerOpen?: boolean;
		showTracks?: boolean;
		inspectLand?: boolean;
		activeCityHasStore?: boolean;
		objectivesExpanded?: boolean;
		goalsOpen?: boolean;
		i18n?: I18nBundle;
	} = {}
) {
	const {
		view = 'industry',
		placing = false,
		menuOpen = false,
		drawerOpen = false,
		showTracks = false,
		inspectLand = false,
		activeCityHasStore = true,
		objectivesExpanded = false,
		goalsOpen = false,
		i18n = createI18n('en')
	} = overrides;
	const onToggleTracks = vi.fn();
	const onToggleInspectLand = vi.fn();
	const result = render(ConstructionControls, {
		ui: {
			isPlacementModeActive: placing,
			placementStatusText: 'Choose a tile',
			isMenuOpen: menuOpen,
			retailBuildOptions: [],
			industrialBuildOptions: [],
			industryLockedReason: null,
			availableMaterialIds: [],
			storeProductIds: [],
			canOpenStore: false,
			canFinanceRetailStore: false,
			canBuildIndustrialBuilding: false,
			canFinanceIndustrialBuilding: false,
			allowedRetailArchetypeIds: [],
			allowedIndustryBuildingTypeIds: [],
			menuDisabledReason: null,
			cancel: vi.fn(),
			closeMenu: vi.fn(),
			armRetail: vi.fn(),
			armIndustry: vi.fn()
		} as unknown as ConstructionUi,
		i18n,
		view,
		guidanceVisible: false,
		mapToggleBelowGuidance: false,
		drawerOpen,
		objectivesExpanded,
		goalsOpen,
		showTracks,
		inspectLand,
		activeCityHasStore,
		onToggleTracks,
		onToggleInspectLand,
		onOpenAdvisor: vi.fn()
	});
	return {
		...result,
		onToggleTracks,
		onToggleInspectLand,
		button: page.getByRole('button', { name: i18n.t('mapRenderer.showTracks') }),
		inspectButton: page.getByRole('button', { name: i18n.t('mapRenderer.inspectLand') })
	};
}

describe('Show tracks button', () => {
	it('sits on the industry map and reports a press', async () => {
		const { button, onToggleTracks } = renderControls();
		await expect.element(button).toHaveAttribute('aria-pressed', 'false');
		await button.click();
		expect(onToggleTracks).toHaveBeenCalledTimes(1);
	});

	it('shows that it is on', async () => {
		const { button } = renderControls({ showTracks: true });
		await expect.element(button).toHaveAttribute('aria-pressed', 'true');
	});

	it.each(['retail', 'world'] as const)('is not on the %s map', async (view) => {
		const { button } = renderControls({ view });
		await expect.element(button).not.toBeInTheDocument();
	});

	it('makes room for expanded challenge objectives', async () => {
		const { button } = renderControls({ objectivesExpanded: true });
		await expect.element(button).not.toBeInTheDocument();
	});

	it('makes room for the plaque while something is placed or routed', async () => {
		const { button } = renderControls({ placing: true });
		await expect.element(page.getByRole('status')).toBeVisible();
		await expect.element(button).not.toBeInTheDocument();
	});

	it('hides under the open build tray', async () => {
		const { button } = renderControls({ menuOpen: true });
		await expect.element(button).not.toBeInTheDocument();
	});
});

describe('Inspect land button', () => {
	it('sits on the retail map when the city has a store and reports a press', async () => {
		const { inspectButton, onToggleInspectLand, onToggleTracks } = renderControls({
			view: 'retail'
		});
		await expect.element(inspectButton).toHaveAttribute('aria-pressed', 'false');
		await inspectButton.click();
		expect(onToggleInspectLand).toHaveBeenCalledTimes(1);
		expect(onToggleTracks).not.toHaveBeenCalled();
	});

	it('shows that it is on', async () => {
		const { inspectButton } = renderControls({ view: 'retail', inspectLand: true });
		await expect.element(inspectButton).toHaveAttribute('aria-pressed', 'true');
	});

	it('is not on a retail map whose city has no store', async () => {
		const { inspectButton } = renderControls({
			view: 'retail',
			activeCityHasStore: false
		});
		await expect.element(inspectButton).not.toBeInTheDocument();
	});

	it.each(['industry', 'world'] as const)('is not on the %s map', async (view) => {
		const { inspectButton } = renderControls({ view });
		await expect.element(inspectButton).not.toBeInTheDocument();
	});

	it('makes room for expanded challenge objectives', async () => {
		const { inspectButton } = renderControls({ view: 'retail', objectivesExpanded: true });
		await expect.element(inspectButton).not.toBeInTheDocument();
	});

	it('makes room for the open Goals modal', async () => {
		const { inspectButton } = renderControls({ view: 'retail', goalsOpen: true });
		await expect.element(inspectButton).not.toBeInTheDocument();
	});

	it('makes room for the plaque while something is placed', async () => {
		const { inspectButton } = renderControls({ view: 'retail', placing: true });
		await expect.element(page.getByRole('status')).toBeVisible();
		await expect.element(inspectButton).not.toBeInTheDocument();
	});

	it('hides under the open build tray', async () => {
		const { inspectButton } = renderControls({ view: 'retail', menuOpen: true });
		await expect.element(inspectButton).not.toBeInTheDocument();
	});

	it('uses the shared drawer-open rule', async () => {
		renderControls({ view: 'retail', drawerOpen: true });
		await expect
			.poll(() => document.querySelector('.map-toggle')?.classList.contains('drawer-open'))
			.toBe(true);
	});

	it.each([
		['en', 'Inspect land'],
		['ja', '土地を調べる'],
		['zh-Hant', '查看土地']
	] as const)('has the %s label', async (locale, label) => {
		renderControls({ view: 'retail', i18n: createI18n(locale) });
		await expect.element(page.getByRole('button', { name: label, exact: true })).toBeVisible();
	});
});
