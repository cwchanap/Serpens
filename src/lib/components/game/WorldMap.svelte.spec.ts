import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import { resolveEffectiveRecurringRoute } from '$lib/game/logisticsRouteModifiers';
import type { RouteOperationalSummary } from '$lib/game/logisticsReadModels';
import type { RecurringRoute, TransferOrder } from '$lib/game/types';
import { WORLD_CITY_CATALOG, type WorldCityStatus } from '$lib/game/world';
import {
	decisionContextWorldCityNotAvailableYet,
	decisionContextWorldCityOpeningCost
} from '$lib/game/decisionContext';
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

function deliveredTransfer(overrides: Partial<TransferOrder> = {}): TransferOrder {
	return {
		id: 'transfer-7',
		source: { kind: 'recurring-route', routeId: 'route-1' },
		originCityId: 'breadbasket-basin',
		destinationCityId: 'industry-city',
		materialId: 'water',
		quantity: 12,
		createdOnDay: 5,
		dispatchedOnDay: 6,
		arrivalOnDay: 9,
		transportCost: 24,
		status: 'delivered',
		...overrides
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
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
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
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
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
		const viewport = map.element().querySelector('.world-map-viewport');
		expect(viewport).toBeTruthy();
	});

	it('selects cities and opens a revealed city from the inspector', async () => {
		expect.assertions(9);
		const onSelectCity = vi.fn();
		const onOpenCity = vi.fn();
		const onCloseInspector = vi.fn();
		render(WorldMap, {
			statuses: [status('campus-junction', 'revealed')],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity,
			onOpenCity,
			onCloseInspector
		});

		await expect.element(page.getByText('1.35×', { exact: true })).toBeVisible();
		await expect.element(page.getByText('+1', { exact: true })).toBeVisible();
		await expect.element(page.getByRole('img', { name: 'Games', exact: true })).toBeVisible();
		const summaryLock = document.querySelector<HTMLElement>('.city-operating .hud-icon-image')!;
		expect(getComputedStyle(summaryLock).width).toBe('14px');
		const actionLock = document.querySelector<HTMLElement>('.city-actions .hud-icon-image')!;
		expect(getComputedStyle(actionLock).width).toBe('18px');
		await page.getByRole('button', { name: /^Campus Junction$/i }).click();
		expect(onSelectCity).toHaveBeenCalledWith('campus-junction');
		await expect.element(page.getByRole('dialog', { name: /city details/i })).toBeVisible();
		await page.getByRole('button', { name: /open for/i }).click();
		expect(onOpenCity).toHaveBeenCalledWith('campus-junction');
		await page.getByRole('button', { name: /close city details/i }).click();
		expect(onCloseInspector).toHaveBeenCalledTimes(1);
	});

	it('disables opening when a revealed city is unaffordable', async () => {
		expect.assertions(1);
		render(WorldMap, {
			statuses: [{ ...status('campus-junction', 'revealed'), canOpen: false }],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		await expect.element(page.getByRole('button', { name: /open for/i })).toBeDisabled();
	});

	it('keeps the cash action separate and offers financing when credit covers the opening', async () => {
		expect.assertions(3);
		const onOpenCity = vi.fn();
		const onFinanceCity = vi.fn();
		render(WorldMap, {
			statuses: [
				{
					...status('campus-junction', 'revealed'),
					canOpen: false,
					financeOffer: {
						principal: 2_400,
						termDays: 84,
						annualInterestRateBps: 1_200,
						estimatedPeakPayment: 240
					}
				}
			],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity,
			onFinanceCity,
			onCloseInspector: vi.fn()
		});

		await page.getByRole('button', { name: /finance opening/i }).click();
		expect(onFinanceCity).toHaveBeenCalledWith('campus-junction');
		expect(onOpenCity).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: /open for/i })).toBeDisabled();
	});

	it('keeps financing available when a scenario permits financing but not cash opening', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [
				{
					...status('campus-junction', 'revealed'),
					financeOffer: {
						principal: 2_400,
						termDays: 84,
						annualInterestRateBps: 1_200,
						estimatedPeakPayment: 240
					}
				}
			],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			onCloseInspector: vi.fn(),
			canOpenWorldCity: false,
			canFinanceWorldCity: true
		});

		await expect.element(page.getByRole('button', { name: /finance opening/i })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /open for/i })).not.toBeInTheDocument();
	});

	it('shows industrial city eyebrow and store/building counts for an opened industry city', async () => {
		expect.assertions(3);
		render(WorldMap, {
			statuses: [status('industry-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'industry-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		await expect.element(page.getByText('Industrial city')).toBeVisible();
		await expect.element(page.getByText(/2 industrial buildings/i)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /open for/i })).not.toBeInTheDocument();
	});

	it('shows a blocked reason for a revealed city that cannot be opened', async () => {
		expect.assertions(3);
		render(WorldMap, {
			statuses: [
				{
					...status('campus-junction', 'revealed'),
					canOpen: false,
					blockedReason: decisionContextWorldCityOpeningCost(18_000)
				}
			],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		const openButton = page.getByRole('button', { name: /open for/i });
		await expect.element(openButton).toBeDisabled();
		await expect
			.element(openButton)
			.toHaveAttribute('aria-describedby', 'world-city-campus-junction-reason');
		await expect.element(page.getByText('Opening this city requires $18,000 cash.')).toBeVisible();
	});

	it('shows a blocked reason in the inspector for a locked city', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [status('garden-borough', 'locked')],
			i18n: createI18n('en'),
			selectedCityId: 'garden-borough',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		const inspector = page.getByRole('dialog', { name: /city details/i });
		await expect.element(inspector).toBeVisible();
		await expect.element(inspector.getByText(/reach 4 stores/i)).toBeVisible();
	});

	it('renders no inspector when the selected city id does not match any status', async () => {
		expect.assertions(1);
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'nonexistent-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		await expect
			.element(page.getByRole('dialog', { name: /city details/i }))
			.not.toBeInTheDocument();
	});

	it('reconciles city nodes and inspector when rerendered with changed statuses', async () => {
		expect.assertions(3);

		const result = render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'harbor-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		await expect.element(page.getByText(/1 stores/i)).toBeVisible();

		await result.rerender({
			statuses: [status('harbor-city', 'opened'), status('campus-junction', 'revealed')],
			i18n: createI18n('en'),
			selectedCityId: 'harbor-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		await expect.element(page.getByText(/1 stores/i)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /^Campus Junction$/i })).toBeVisible();
	});

	it('renders a localized fixed label outside English', async () => {
		expect.assertions(2);

		render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('ja'),
			selectedCityId: null,
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn()
		});

		await expect.element(page.getByRole('region', { name: 'ワールドマップ' })).toBeVisible();
		await expect.element(page.getByRole('region', { name: /world map/i })).not.toBeInTheDocument();
	});

	it('suppresses challenge unlock prompts while preserving allowlisted opened-city selection', async () => {
		expect.assertions(5);
		const onSelectCity = vi.fn();
		const onOpenCity = vi.fn();
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened'), status('campus-junction', 'revealed')],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity,
			onOpenCity,
			onCloseInspector: vi.fn(),
			canOpenWorldCity: false,
			allowedCityIds: ['harbor-city'],
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByRole('button', { name: /open for/i })).not.toBeInTheDocument();
		await expect.element(page.getByText('Unavailable in this challenge.').first()).toBeVisible();
		await page.getByRole('button', { name: /^Harbor City$/i }).click();
		expect(onSelectCity).toHaveBeenCalledWith('harbor-city');
		await expect.element(page.getByRole('button', { name: /^Campus Junction$/i })).toBeDisabled();
		expect(onOpenCity).not.toHaveBeenCalled();
	});

	it('explains why allowlisted city selection is temporarily disabled', async () => {
		expect.assertions(3);
		const onSelectCity = vi.fn();
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: null,
			onSelectCity,
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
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

	it('guards onOpenCity when a click is dispatched on a disabled open button', async () => {
		expect.assertions(1);
		const onOpenCity = vi.fn();
		render(WorldMap, {
			statuses: [{ ...status('campus-junction', 'revealed'), canOpen: false }],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity,
			onCloseInspector: vi.fn()
		});

		const openButton = page
			.getByRole('button', { name: /open for/i })
			.element() as HTMLButtonElement;
		openButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(onOpenCity).not.toHaveBeenCalled();
	});

	it('shows the disabled reason in the inspector for a revealed city when canOpenWorldCity is false', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [status('campus-junction', 'revealed')],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
			canOpenWorldCity: false,
			allowedCityIds: ['campus-junction'],
			disabledReason: 'No new cities in this challenge.'
		});

		const inspector = page.getByRole('dialog', { name: /city details/i });
		await expect.element(inspector).toBeVisible();
		await expect.element(inspector.getByText('No new cities in this challenge.')).toBeVisible();
	});

	it('mounts a labelled route group and selects a route from the keyboard', async () => {
		expect.assertions(7);
		const onSelectLogisticsRoute = vi.fn();
		render(WorldMap, {
			statuses: [status('industry-city', 'opened'), status('breadbasket-basin', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: null,
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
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

	it('uses the default onFinanceCity and onSelectLogisticsRoute callbacks without throwing', async () => {
		expect.assertions(1);
		render(WorldMap, {
			statuses: [
				{
					...status('campus-junction', 'revealed'),
					canOpen: false,
					financeOffer: {
						principal: 2_400,
						termDays: 84,
						annualInterestRateBps: 1_200,
						estimatedPeakPayment: 240
					}
				},
				status('industry-city', 'opened'),
				status('breadbasket-basin', 'opened')
			],
			i18n: createI18n('en'),
			selectedCityId: 'campus-junction',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
			logisticsRouteSummaries: [routeSummary()]
		});

		const financeButton = page.getByRole('button', { name: /finance opening/i });
		await expect.element(financeButton).toBeVisible();
		await financeButton.click();
	});

	it('shows the latest delivered transfer with its arrival day and industry-to-industry scope', async () => {
		expect.assertions(4);
		render(WorldMap, {
			statuses: [status('industry-city', 'opened'), status('breadbasket-basin', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'industry-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
			latestDeliveredTransfer: deliveredTransfer()
		});

		const delivery = page.getByRole('region', { name: 'Latest industry-to-industry transfer' });
		await expect.element(delivery).toBeVisible();
		await expect
			.element(
				delivery.getByText('Arrived day 9 · 12 units of Water · Breadbasket Basin → Industry City')
			)
			.toBeVisible();
		expect(delivery.element().textContent).not.toMatch(/retail|shelf|store/i);
		expect(delivery.element().getAnimations()).toHaveLength(0);
	});

	it('hides the delivery section for a retail city even when a transfer targets it', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [status('harbor-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'harbor-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
			latestDeliveredTransfer: deliveredTransfer({ destinationCityId: 'harbor-city' })
		});

		await expect.element(page.getByRole('dialog', { name: /city details/i })).toBeVisible();
		await expect
			.element(page.getByRole('region', { name: /latest industry-to-industry transfer/i }))
			.not.toBeInTheDocument();
	});

	it('hides the delivery section without a delivered order', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [status('industry-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'industry-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
			latestDeliveredTransfer: null
		});

		await expect.element(page.getByRole('dialog', { name: /city details/i })).toBeVisible();
		await expect
			.element(page.getByRole('region', { name: /latest industry-to-industry transfer/i }))
			.not.toBeInTheDocument();
	});

	it('never presents an in-transit order as an actual arrival', async () => {
		expect.assertions(2);
		render(WorldMap, {
			statuses: [status('industry-city', 'opened')],
			i18n: createI18n('en'),
			selectedCityId: 'industry-city',
			onSelectCity: vi.fn(),
			onOpenCity: vi.fn(),
			onCloseInspector: vi.fn(),
			latestDeliveredTransfer: deliveredTransfer({ status: 'in-transit' })
		});

		await expect.element(page.getByRole('dialog', { name: /city details/i })).toBeVisible();
		await expect
			.element(page.getByRole('region', { name: /latest industry-to-industry transfer/i }))
			.not.toBeInTheDocument();
	});

	it.each([
		{ locale: 'ja', day: '9日目' },
		{ locale: 'zh-Hant', day: '第 9 天' }
	] as const)(
		'localizes the latest delivery title, arrival day, and material for $locale',
		async ({ locale, day }) => {
			expect.assertions(3);
			const i18n = createI18n(locale);
			render(WorldMap, {
				statuses: [status('industry-city', 'opened'), status('breadbasket-basin', 'opened')],
				i18n,
				selectedCityId: 'industry-city',
				onSelectCity: vi.fn(),
				onOpenCity: vi.fn(),
				onCloseInspector: vi.fn(),
				latestDeliveredTransfer: deliveredTransfer()
			});

			const delivery = page.getByRole('region', { name: i18n.t('worldMap.latestDeliveryTitle') });
			await expect.element(delivery).toBeVisible();
			const text = delivery.element().textContent ?? '';
			expect(text).toContain(day);
			expect(text).toContain(i18n.labels.material('water'));
		}
	);
});
