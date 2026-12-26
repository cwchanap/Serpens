import '$lib/styles/tokens.css';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import { resolveEffectiveRecurringRoute } from '$lib/game/logisticsRouteModifiers';
import type { RouteOperationalSummary } from '$lib/game/logisticsReadModels';
import type { RecurringRoute } from '$lib/game/types';
import { WORLD_CITY_CATALOG, type WorldCityStatus } from '$lib/game/world';
import { decisionContextWorldCityNotAvailableYet } from '$lib/game/decisionContext';
import WorldMap from './WorldMap.svelte';

function status(cityId: string, state: WorldCityStatus['state']): WorldCityStatus {
	const city = WORLD_CITY_CATALOG.find((candidate) => candidate.id === cityId)!;
	return {
		city,
		state,
		canOpen: state === 'revealed',
		blockedReason: state === 'locked' ? decisionContextWorldCityNotAvailableYet(city.id) : null,
		storeCount: city.kind === 'retail' && state === 'opened' ? 1 : 0,
		buildingCount: city.kind === 'industry' && state === 'opened' ? 2 : 0,
		financeOffer: null
	};
}

function routeSummary(overrides: Partial<RecurringRoute> = {}): RouteOperationalSummary {
	const route: RecurringRoute = {
		id: 'route-1',
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'water',
		capacity: 30,
		frequencyDays: 3,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 1,
		state: 'active',
		nextDispatchOnDay: 7,
		...overrides
	};
	return {
		route,
		effective: resolveEffectiveRecurringRoute(route, [], 7),
		inTransitQuantity: 8,
		latestAttempt: null,
		utilization: null,
		unusedCapacity: 0,
		unmetDestinationNeed: 0,
		deliveredUnits: 12,
		transportCost: 24,
		condition: 'normal'
	};
}

describe('WorldMap', () => {
	it('renders opened, revealed, and locked city nodes', async () => {
		expect.assertions(4);
		render(WorldMap, {
			statuses: [
				status('harbor-city', 'opened'),
				status('campus-junction', 'revealed'),
				status('garden-borough', 'locked')
			],
			i18n: createI18n('en'),
			selectedCityId: null,
			onSelectCity: vi.fn()
		});

		await expect.element(page.getByRole('region', { name: /world map/i })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^Harbor City$/i })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^Campus Junction$/i })).toBeVisible();
		await expect.element(page.getByText(/reach 4 stores/i)).toBeVisible();
	});

	it('renders the regional background and image markers for city states', async () => {
		expect.assertions(9);
		render(WorldMap, {
			statuses: [
				status('harbor-city', 'opened'),
				status('industry-city', 'opened'),
				status('garden-borough', 'locked')
			],
			i18n: createI18n('en'),
			selectedCityId: null,
			onSelectCity: vi.fn()
		});

		const background = page.getByTestId('world-map-background');
		await expect.element(background).toBeVisible();
		await expect.element(background).toHaveAttribute('src', '/assets/game/world/regional-map.png');

		const retailMarker = page.getByTestId('world-city-marker-harbor-city');
		const industryMarker = page.getByTestId('world-city-marker-industry-city');
		const lockedMarker = page.getByTestId('world-city-marker-garden-borough');

		await expect.element(retailMarker).toHaveAttribute('src', '/assets/game/world/city-retail.png');
		await expect
			.element(industryMarker)
			.toHaveAttribute('src', '/assets/game/world/city-industry.png');
		await expect.element(lockedMarker).toHaveAttribute('src', '/assets/game/world/city-locked.png');
		await expect.element(retailMarker).toHaveAttribute('aria-hidden', 'true');
		await expect.element(industryMarker).toHaveAttribute('aria-hidden', 'true');
		await expect.element(lockedMarker).toHaveAttribute('aria-hidden', 'true');

		const map = page.getByRole('region', { name: /world map/i });
		expect(map.element().querySelector('.world-map-viewport')).toBeTruthy();
	});

	it('selects a city node through the callback and exposes the selected state', async () => {
		expect.assertions(4);
		const onSelectCity = vi.fn();
		render(WorldMap, {
			statuses: [status('campus-junction', 'revealed'), status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'harbor-city',
			onSelectCity
		});

		const harbor = page.getByRole('button', { name: /^Harbor City$/i });
		await expect.element(harbor).toHaveAttribute('aria-current', 'true');
		const summaryIcon = document.querySelector<HTMLElement>('.city-operating .hud-icon-image')!;
		expect(getComputedStyle(summaryIcon).width).toBe('14px');
		await page.getByRole('button', { name: /^Campus Junction$/i }).click();
		expect(onSelectCity).toHaveBeenCalledWith('campus-junction');
		await expect.element(page.getByRole('button', { name: /^Harbor City$/i })).toBeVisible();
	});

	it('suppresses challenge unlock prompts while preserving allowlisted opened-city selection', async () => {
		expect.assertions(4);
		const onSelectCity = vi.fn();
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened'), status('campus-junction', 'revealed')],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity,
			allowedCityIds: ['harbor-city'],
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByText('Unavailable in this challenge.').first()).toBeVisible();
		await page.getByRole('button', { name: /^Harbor City$/i }).click();
		expect(onSelectCity).toHaveBeenCalledWith('harbor-city');
		await expect.element(page.getByRole('button', { name: /^Campus Junction$/i })).toBeDisabled();
		expect(onSelectCity).toHaveBeenCalledTimes(1);
	});

	it('explains why allowlisted city selection is temporarily disabled', async () => {
		expect.assertions(3);
		const onSelectCity = vi.fn();
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: null,
			onSelectCity,
			allowedCityIds: ['harbor-city'],
			selectionDisabled: true,
			selectionDisabledReason: 'Finishing the current challenge action.'
		});

		const cityButton = page.getByRole('button', { name: /^Harbor City$/i });
		await expect.element(cityButton).toBeDisabled();
		(cityButton.element() as HTMLButtonElement).click();
		expect(onSelectCity).not.toHaveBeenCalled();
		await expect.element(page.getByText('Finishing the current challenge action.')).toBeVisible();
	});

	it('reconciles city nodes when rerendered with changed statuses', async () => {
		expect.assertions(3);
		const result = render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'harbor-city',
			onSelectCity: vi.fn()
		});
		await expect.element(page.getByRole('button', { name: /^Harbor City$/i })).toBeVisible();
		await result.rerender({
			statuses: [status('harbor-city', 'opened'), status('campus-junction', 'revealed')],
			i18n: createI18n('en'),
			selectedCityId: 'harbor-city',
			onSelectCity: vi.fn()
		});
		await expect.element(page.getByRole('button', { name: /^Harbor City$/i })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^Campus Junction$/i })).toBeVisible();
	});

	it('renders a localized fixed label outside English', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('ja'),
			selectedCityId: null,
			onSelectCity: vi.fn()
		});
		await expect.element(page.getByRole('region', { name: 'ワールドマップ' })).toBeVisible();
		await expect.element(page.getByRole('region', { name: /world map/i })).not.toBeInTheDocument();
	});

	it('mounts a labelled route group and selects a route from the keyboard', async () => {
		expect.assertions(7);
		const onSelectLogisticsRoute = vi.fn();
		render(WorldMap, {
			statuses: [status('industry-city', 'opened'), status('breadbasket-basin', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: null,
			onSelectCity: vi.fn(),
			logisticsRouteSummaries: [routeSummary()],
			selectedLogisticsRouteId: 'route-1',
			onSelectLogisticsRoute
		});

		await expect.element(page.getByRole('group', { name: 'Cities' })).toBeVisible();
		await expect.element(page.getByRole('group', { name: 'Logistics routes' })).toBeVisible();
		const routeButton = page.getByRole('button', {
			name: /Industry City to Breadbasket Basin.*Water.*Active.*Normal/i
		});
		await expect.element(routeButton).toBeVisible();
		await expect.element(routeButton).toHaveAttribute('aria-current', 'true');
		expect(routeButton.element().textContent).toContain('Industry City → Breadbasket Basin');
		expect(routeButton.element().textContent).toContain('Water');
		(await routeButton.element()).focus();
		await userEvent.keyboard('{Enter}');
		expect(onSelectLogisticsRoute).toHaveBeenCalledWith('route-1');
	});
});
