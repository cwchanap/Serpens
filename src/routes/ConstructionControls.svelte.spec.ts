import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import type { MapViewId } from '$lib/game/mapViewKeepAlive';
import type { createConstructionUi } from './constructionUi.svelte';
import ConstructionControls from './ConstructionControls.svelte';

type ConstructionUi = ReturnType<typeof createConstructionUi>;

function renderControls(
	overrides: {
		view?: MapViewId;
		placing?: boolean;
		showTracks?: boolean;
		objectivesExpanded?: boolean;
	} = {}
) {
	const {
		view = 'industry',
		placing = false,
		showTracks = false,
		objectivesExpanded = false
	} = overrides;
	const onToggleTracks = vi.fn();
	render(ConstructionControls, {
		ui: {
			isPlacementModeActive: placing,
			placementStatusText: 'Choose a tile',
			isMenuOpen: false,
			cancel: vi.fn()
		} as unknown as ConstructionUi,
		i18n: createI18n('en'),
		view,
		guidanceVisible: false,
		drawerOpen: false,
		objectivesExpanded,
		showTracks,
		onToggleTracks,
		onOpenAdvisor: vi.fn()
	});
	return { onToggleTracks, button: page.getByRole('button', { name: 'Show tracks' }) };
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
});
