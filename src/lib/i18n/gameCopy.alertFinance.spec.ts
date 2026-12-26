import { describe, expect, it, vi } from 'vitest';
import * as financeMetrics from '$lib/game/financeMetrics';
import { createNewGame } from '$lib/game/state';
import { createI18n } from './index';
import { localizeAlert } from './gameCopy';

describe('alert text finance snapshot', () => {
	it('localizes covenant risk and cash runway from the light alert snapshot', () => {
		const game = { ...createNewGame('convenience', 20260708), cash: -1 };
		const metricsSpy = vi.spyOn(financeMetrics, 'getFinanceMetrics');
		const snapshotSpy = vi.spyOn(financeMetrics, 'getAlertFinanceSnapshot');
		const i18n = createI18n('en');

		expect(
			localizeAlert({ id: 'lowCashRunway', kind: 'lowCashRunway', message: 'stale' }, game, i18n)
		).toBe('Cash runway is 0 days.');
		expect(
			localizeAlert(
				{
					id: 'covenantRisk',
					kind: 'covenantRisk',
					message: 'stale',
					managementPanelId: 'finance'
				},
				game,
				i18n
			)
		).toMatch(/^Debt-service coverage is [\d.]+/);
		expect(metricsSpy).not.toHaveBeenCalled();
		expect(snapshotSpy).toHaveBeenCalled();
	});
});
