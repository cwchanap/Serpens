import { page } from 'vitest/browser';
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
import WorldCityDetails from './WorldCityDetails.svelte';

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

describe('WorldCityDetails', () => {
	it('opens a revealed city and offers financing', async () => {
		expect.assertions(5);
		const onOpenCity = vi.fn();
		const onFinanceCity = vi.fn();
		render(WorldCityDetails, {
			status: status('campus-junction', 'revealed'),
			i18n: createI18n('en'),
			onOpenCity,
			onFinanceCity
		});

		await expect.element(page.getByText('1.35×', { exact: true })).toBeVisible();
		await expect.element(page.getByText('+1', { exact: true })).toBeVisible();
		await page.getByRole('button', { name: /open for/i }).click();
		expect(onOpenCity).toHaveBeenCalledWith('campus-junction');
		await expect.element(page.getByRole('button', { name: /open for/i })).toBeVisible();
		const lock = document.querySelector<HTMLElement>('.city-actions .hud-icon-image')!;
		expect(getComputedStyle(lock).width).toBe('18px');
	});

	it('disables opening when a revealed city is unaffordable', async () => {
		expect.assertions(1);
		render(WorldCityDetails, {
			status: { ...status('campus-junction', 'revealed'), canOpen: false },
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn()
		});
		await expect.element(page.getByRole('button', { name: /open for/i })).toBeDisabled();
	});

	it('keeps the cash action separate and offers financing when credit covers the opening', async () => {
		expect.assertions(3);
		const onOpenCity = vi.fn();
		const onFinanceCity = vi.fn();
		render(WorldCityDetails, {
			status: {
				...status('campus-junction', 'revealed'),
				canOpen: false,
				financeOffer: {
					principal: 2_400,
					termDays: 84,
					annualInterestRateBps: 1_200,
					estimatedPeakPayment: 240
				}
			},
			i18n: createI18n('en'),
			onOpenCity,
			onFinanceCity
		});
		await page.getByRole('button', { name: /finance opening/i }).click();
		expect(onFinanceCity).toHaveBeenCalledWith('campus-junction');
		expect(onOpenCity).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: /open for/i })).toBeDisabled();
	});

	it('keeps financing available when a scenario permits financing but not cash opening', async () => {
		expect.assertions(2);
		render(WorldCityDetails, {
			status: {
				...status('campus-junction', 'revealed'),
				financeOffer: {
					principal: 2_400,
					termDays: 84,
					annualInterestRateBps: 1_200,
					estimatedPeakPayment: 240
				}
			},
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			canOpenWorldCity: false,
			canFinanceWorldCity: true
		});
		await expect.element(page.getByRole('button', { name: /finance opening/i })).toBeVisible();
		await expect.element(page.getByRole('button', { name: /open for/i })).not.toBeInTheDocument();
	});

	it('shows an opened industry city context and counts', async () => {
		expect.assertions(3);
		render(WorldCityDetails, {
			status: status('industry-city', 'opened'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn()
		});
		await expect.element(page.getByText('Industrial city')).toBeVisible();
		await expect.element(page.getByText(/2 industrial buildings/i)).toBeVisible();
		await expect.element(page.getByRole('button', { name: /open for/i })).not.toBeInTheDocument();
	});

	it('shows a blocked reason for a revealed city that cannot be opened', async () => {
		expect.assertions(3);
		render(WorldCityDetails, {
			status: {
				...status('campus-junction', 'revealed'),
				canOpen: false,
				blockedReason: decisionContextWorldCityOpeningCost(18_000)
			},
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn()
		});
		const openButton = page.getByRole('button', { name: /open for/i });
		await expect.element(openButton).toBeDisabled();
		await expect
			.element(openButton)
			.toHaveAttribute('aria-describedby', 'world-city-campus-junction-reason');
		await expect.element(page.getByText('Opening this city requires $18,000 cash.')).toBeVisible();
	});

	it('shows a blocked reason for a locked city', async () => {
		expect.assertions(1);
		render(WorldCityDetails, {
			status: status('garden-borough', 'locked'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn()
		});
		await expect.element(page.getByText(/reach 4 stores/i)).toBeVisible();
	});

	it('shows the disabled reason when cash opening is unavailable', async () => {
		expect.assertions(1);
		render(WorldCityDetails, {
			status: status('campus-junction', 'revealed'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			canOpenWorldCity: false,
			disabledReason: 'No new cities in this challenge.'
		});
		await expect.element(page.getByText('No new cities in this challenge.')).toBeVisible();
	});

	it('guards onOpenCity when a click is dispatched on a disabled open button', async () => {
		expect.assertions(1);
		const onOpenCity = vi.fn();
		render(WorldCityDetails, {
			status: { ...status('campus-junction', 'revealed'), canOpen: false },
			i18n: createI18n('en'),
			onOpenCity,
			onFinanceCity: vi.fn()
		});
		const openButton = page
			.getByRole('button', { name: /open for/i })
			.element() as HTMLButtonElement;
		openButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(onOpenCity).not.toHaveBeenCalled();
	});

	it('counts routes touching the city and shows the latest delivered industry transfer', async () => {
		expect.assertions(4);
		render(WorldCityDetails, {
			status: status('industry-city', 'opened'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			logisticsRouteSummaries: [routeSummary()],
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
		expect.assertions(1);
		render(WorldCityDetails, {
			status: status('harbor-city', 'opened'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			latestDeliveredTransfer: deliveredTransfer({ destinationCityId: 'harbor-city' })
		});
		await expect
			.element(page.getByRole('region', { name: /latest industry-to-industry transfer/i }))
			.not.toBeInTheDocument();
	});

	it('hides the delivery section without a delivered order or for an in-transit order', async () => {
		expect.assertions(2);
		const view = render(WorldCityDetails, {
			status: status('industry-city', 'opened'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			latestDeliveredTransfer: null
		});
		await expect
			.element(page.getByRole('region', { name: /latest industry-to-industry transfer/i }))
			.not.toBeInTheDocument();
		await view.rerender({
			status: status('industry-city', 'opened'),
			i18n: createI18n('en'),
			onOpenCity: vi.fn(),
			onFinanceCity: vi.fn(),
			latestDeliveredTransfer: deliveredTransfer({ status: 'in-transit' })
		});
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
			render(WorldCityDetails, {
				status: status('industry-city', 'opened'),
				i18n,
				onOpenCity: vi.fn(),
				onFinanceCity: vi.fn(),
				latestDeliveredTransfer: deliveredTransfer()
			});
			const delivery = page.getByRole('region', {
				name: i18n.t('worldMap.latestDeliveryTitle')
			});
			await expect.element(delivery).toBeVisible();
			await expect.element(delivery).toHaveTextContent(day);
			await expect.element(delivery).toHaveTextContent(i18n.labels.material('water'));
		}
	);
});
