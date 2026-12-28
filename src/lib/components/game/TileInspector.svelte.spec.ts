import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { CityTile } from '$lib/game/types';
import { createI18n, type I18nBundle } from '$lib/i18n';
import TileInspector from './TileInspector.svelte';

const tile: CityTile = {
	id: 'harbor-city-1-1',
	cityId: 'harbor-city',
	x: 1,
	y: 1,
	neighborhood: 'downtown',
	terrain: 'commercial',
	feature: null,
	demand: 72,
	rent: 190,
	footTraffic: 76,
	customerFit: 70,
	locked: false
};

function renderInspector(overrides: { tile?: CityTile | null; i18n?: I18nBundle } = {}): void {
	render(TileInspector, { tile, i18n: createI18n('en'), ...overrides });
}

describe('TileInspector empty tile details', () => {
	it('shows tile stats without construction controls for an empty selected tile', async () => {
		renderInspector();

		await expect.element(page.getByRole('heading', { name: 'Tile 1, 1' })).toBeVisible();
		await expect.element(page.getByText('Demand')).toBeVisible();
		await expect.element(page.getByText('$190')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Store type' })).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: /open .* here/i }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('dialog', { name: 'Confirm store opening' }))
			.not.toBeInTheDocument();
	});

	it('shows road tile details without placement feedback or construction buttons', async () => {
		const roadTile: CityTile = { ...tile, feature: 'road' };

		renderInspector({ tile: roadTile });

		await expect.element(page.getByText('Road', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: /Open Boutique Goods here/ }))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('Road location')).not.toBeInTheDocument();
	});

	it('shows river tile details without placement feedback or construction buttons', async () => {
		const riverTile: CityTile = { ...tile, feature: 'river' };

		renderInspector({ tile: riverTile });

		await expect.element(page.getByText('River', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: /Open Grocery Market here/ }))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('River location')).not.toBeInTheDocument();
	});

	it('localizes road and river feature labels in Japanese', async () => {
		expect.assertions(2);
		const japanese = createI18n('ja');
		const roadTile: CityTile = { ...tile, feature: 'road' };

		renderInspector({ tile: roadTile, i18n: japanese });

		await expect.element(page.getByText('道路', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Road', { exact: true })).not.toBeInTheDocument();
	});
});

describe('TileInspector null tile', () => {
	it('shows the select-tile prompt when no tile is selected', async () => {
		expect.assertions(2);
		renderInspector({ tile: null });

		await expect.element(page.getByRole('heading', { name: 'Select a city tile' })).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Tile 1, 1' })).not.toBeInTheDocument();
	});
});

describe('TileInspector localization', () => {
	it('renders a localized fixed label outside English', async () => {
		expect.assertions(2);

		renderInspector({ tile: null, i18n: createI18n('ja') });

		await expect.element(page.getByRole('heading', { name: '都市タイルを選択' })).toBeVisible();
		await expect
			.element(page.getByRole('heading', { name: 'Select a city tile' }))
			.not.toBeInTheDocument();
	});
});
