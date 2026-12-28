import { describe, expect, it, vi } from 'vitest';
import type { RecurringRouteInput } from '$lib/game/interCityLogistics';
import { createManagementUi } from './managementUi.svelte';

const routePreset: RecurringRouteInput = {
	originCityId: 'industry-city',
	destinationCityId: 'breadbasket-basin',
	materialId: 'water',
	capacity: 20,
	frequencyDays: 2,
	leadTimeDays: 1,
	transportCostPerUnit: 2,
	priority: 0
};

function createUi(
	context: { hasGame: boolean; mode: 'sandbox' | 'scenario' } = { hasGame: true, mode: 'sandbox' }
) {
	const onOpen = vi.fn();
	const ui = createManagementUi({ getOpenContext: () => context, onOpen });
	return { ui, onOpen };
}

describe('createManagementUi navigation', () => {
	it('opens every destination with its default or requested tab through onOpen', () => {
		expect.assertions(8);
		const { ui, onOpen } = createUi();
		ui.openDestination('stores');
		expect(ui.activeDestination).toBe('stores');
		expect(ui.activeTab).toBe('stores');
		ui.openDestination('stores', 'stores');
		expect(ui.activeTab).toBe('stores');
		ui.openDestination('money');
		expect(ui.activeDestination).toBe('money');
		expect(ui.activeTab).toBe('ledger');
		ui.openDestination('supply', 'advisor');
		expect(ui.isAdvisorTabActive()).toBe(true);
		expect(onOpen).toHaveBeenCalledTimes(4);
		expect(ui.isEntryActive({ destination: 'supply', tab: 'advisor' })).toBe(true);
	});

	it('resolves Goals to the daily result before founding and in a challenge', () => {
		expect.assertions(4);
		const beforeFounding = createUi({ hasGame: false, mode: 'sandbox' });
		beforeFounding.ui.openDestination('goals');
		expect(beforeFounding.ui.activeDestination).toBe('money');
		expect(beforeFounding.ui.activeTab).toBe('details');

		const challenge = createUi({ hasGame: true, mode: 'scenario' });
		challenge.ui.openDestination('goals');
		expect(challenge.ui.activeDestination).toBe('money');
		expect(challenge.ui.activeTab).toBe('details');
	});

	it('opens goals in a founded sandbox game', () => {
		expect.assertions(2);
		const { ui } = createUi();
		ui.openDestination('goals');
		expect(ui.activeDestination).toBe('goals');
		expect(ui.activeTab).toBeNull();
	});

	it('drops the other destinations scoped focus when opening a destination', () => {
		expect.assertions(5);
		const { ui } = createUi();

		ui.openLogistics('route-7', routePreset);
		ui.openDestination('stores');
		expect(ui.activeDestination).toBe('stores');
		expect(ui.focusedLogisticsRouteId).toBeNull();
		expect(ui.logisticsRoutePreset).toBeNull();

		ui.openStores('harbor-city');
		ui.openDestination('staff');
		expect(ui.activeDestination).toBe('staff');
		expect(ui.focusedRetailSupplyCityId).toBeNull();
	});

	it('keeps focus and preset when opening supply routes again through the generic open', () => {
		expect.assertions(3);
		const { ui } = createUi();

		ui.openLogistics('route-7', routePreset);
		ui.openEntry({ destination: 'supply', tab: 'routes' });
		expect(ui.activeDestination).toBe('supply');
		expect(ui.focusedLogisticsRouteId).toBe('route-7');
		expect(ui.logisticsRoutePreset).toBe(routePreset);
	});

	it('applies its null defaults intentionally in openLogistics', () => {
		expect.assertions(3);
		const { ui } = createUi();

		ui.openLogistics('route-7', routePreset);
		ui.openLogistics();
		expect(ui.activeTab).toBe('routes');
		expect(ui.focusedLogisticsRouteId).toBeNull();
		expect(ui.logisticsRoutePreset).toBeNull();
	});

	it('preserves focus atoms while hidden and clears them on user close', () => {
		expect.assertions(7);
		const { ui } = createUi();

		ui.openLogistics('route-7', routePreset);
		ui.hide();
		expect(ui.activeDestination).toBeNull();
		expect(ui.focusedLogisticsRouteId).toBe('route-7');
		expect(ui.logisticsRoutePreset).toBe(routePreset);

		ui.openEntry({ destination: 'supply', tab: 'routes' });
		expect(ui.activeDestination).toBe('supply');
		ui.close();
		expect(ui.activeDestination).toBeNull();
		expect(ui.focusedLogisticsRouteId).toBeNull();
		expect(ui.logisticsRoutePreset).toBeNull();
	});

	it('forgets the loan an alert asked for once the player closes or leaves Money', () => {
		expect.assertions(4);
		const { ui } = createUi();

		ui.openDestination('money', 'ledger');
		ui.focusFinance('loan-1');
		ui.openDestination('money', 'details');
		expect(ui.focusedFinanceLoanId).toBe('loan-1');
		ui.close();
		expect(ui.activeDestination).toBeNull();
		expect(ui.focusedFinanceLoanId).toBeNull();

		ui.openDestination('money', 'ledger');
		ui.focusFinance('loan-1');
		ui.openDestination('staff');
		expect(ui.focusedFinanceLoanId).toBeNull();
	});

	it('clears each individual focus atom without touching the others', () => {
		expect.assertions(5);
		const { ui } = createUi();

		ui.openLogistics('route-7', routePreset);
		ui.clearLogisticsFocus();
		expect(ui.focusedLogisticsRouteId).toBeNull();
		expect(ui.logisticsRoutePreset).toBe(routePreset);
		ui.clearLogisticsPreset();
		expect(ui.logisticsRoutePreset).toBeNull();

		ui.openStores('harbor-city');
		ui.clearRetailSupplyFocus();
		expect(ui.focusedRetailSupplyCityId).toBeNull();
		expect(ui.focusedLogisticsRouteId).toBeNull();
	});

	it('closes the current shell only when a destination opens, never on hide or close', () => {
		expect.assertions(3);
		const { ui, onOpen } = createUi();

		ui.openDestination('stores');
		expect(onOpen).toHaveBeenCalledTimes(1);
		ui.hide();
		ui.openDestination('staff');
		expect(onOpen).toHaveBeenCalledTimes(2);
		ui.close();
		expect(onOpen).toHaveBeenCalledTimes(2);
	});

	it('accepts a committed route removal by clearing only the matching focus', () => {
		expect.assertions(2);
		const { ui } = createUi();

		ui.openLogistics('route-7');
		ui.acceptRouteRemoved('route-2');
		expect(ui.focusedLogisticsRouteId).toBe('route-7');
		ui.acceptRouteRemoved('route-7');
		expect(ui.focusedLogisticsRouteId).toBeNull();
	});
});
