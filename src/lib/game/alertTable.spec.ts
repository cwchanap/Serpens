import { describe, expect, it } from 'vitest';
import {
	ALERT_KIND_TABLE,
	getAlertKindRow,
	getAlertUrgency,
	resolveAlertBadge,
	resolveAlertLead,
	type AlertBadgeId,
	type AlertLead,
	type GameAlert,
	type GameAlertKind
} from './alerts';

interface ExpectedRow {
	urgency: number;
	lead: AlertLead;
	badge: AlertBadgeId | null;
	routeOverride?: { lead: AlertLead; badge: AlertBadgeId };
}

const moneyFinance: AlertLead = {
	kind: 'destination',
	destination: 'money',
	tab: 'finance'
};
const staffTab: AlertLead = { kind: 'destination', destination: 'staff', tab: 'staff' };
const managersTab: AlertLead = { kind: 'destination', destination: 'staff', tab: 'managers' };
const events: AlertLead = { kind: 'destination', destination: 'events', tab: null };

const expectedTable: Record<GameAlertKind, ExpectedRow> = {
	missedLoanPayment: { urgency: 1, lead: moneyFinance, badge: 'money' },
	lowCashRunway: { urgency: 2, lead: moneyFinance, badge: 'money' },
	decision: { urgency: 3, lead: events, badge: null },
	'store-stock': { urgency: 4, lead: { kind: 'store' }, badge: 'stores' },
	'factory-blocked': {
		urgency: 5,
		lead: { kind: 'building', preferredFix: null },
		badge: 'supply'
	},
	'industry-warehouse-missing': {
		urgency: 5,
		lead: { kind: 'building', preferredFix: 'warehouse' },
		badge: 'supply'
	},
	'industry-rail-disconnected': {
		urgency: 5,
		lead: { kind: 'building', preferredFix: 'rail' },
		badge: 'supply'
	},
	'store-understaffed': { urgency: 6, lead: staffTab, badge: 'staff' },
	upcomingLoanPayment: { urgency: 7, lead: moneyFinance, badge: 'money' },
	covenantRisk: { urgency: 7, lead: moneyFinance, badge: 'money' },
	'logistics-origin-stock': { urgency: 8, lead: { kind: 'route' }, badge: 'supply' },
	'logistics-route-capacity': { urgency: 8, lead: { kind: 'route' }, badge: 'supply' },
	'store-stock-risk': { urgency: 9, lead: { kind: 'store' }, badge: 'stores' },
	'manager-exception': { urgency: 10, lead: managersTab, badge: 'staff' },
	'event-modifier': {
		urgency: 11,
		lead: events,
		badge: null,
		routeOverride: { lead: { kind: 'route' }, badge: 'supply' }
	}
};

function alert(overrides: Partial<GameAlert> & Pick<GameAlert, 'kind'>): GameAlert {
	return { id: `${overrides.kind}:test`, ...overrides };
}

describe('alert kind table', () => {
	it('has a row for every kind matching the design spec table', () => {
		expect.assertions(2);
		expect(Object.keys(ALERT_KIND_TABLE).sort()).toEqual(Object.keys(expectedTable).sort());
		expect(ALERT_KIND_TABLE).toEqual(expectedTable);
	});

	it('exposes urgency and row through the lookup helpers', () => {
		expect.assertions(3);
		expect(getAlertKindRow('missedLoanPayment')).toEqual(expectedTable.missedLoanPayment);
		expect(getAlertUrgency('missedLoanPayment')).toBe(1);
		expect(getAlertUrgency('event-modifier')).toBe(11);
	});

	it('reads destination and preferred fix from the rows', () => {
		expect.assertions(6);
		expect(resolveAlertLead(alert({ kind: 'missedLoanPayment' }))).toEqual(moneyFinance);
		expect(resolveAlertLead(alert({ kind: 'decision' }))).toEqual(events);
		expect(resolveAlertLead(alert({ kind: 'store-stock' }))).toEqual({ kind: 'store' });
		expect(resolveAlertLead(alert({ kind: 'factory-blocked' }))).toEqual({
			kind: 'building',
			preferredFix: null
		});
		expect(resolveAlertLead(alert({ kind: 'industry-warehouse-missing' }))).toEqual({
			kind: 'building',
			preferredFix: 'warehouse'
		});
		expect(resolveAlertLead(alert({ kind: 'industry-rail-disconnected' }))).toEqual({
			kind: 'building',
			preferredFix: 'rail'
		});
	});

	it('uses the route override for event effects that target a route', () => {
		expect.assertions(4);
		const companyEffect = alert({ kind: 'event-modifier', modifierId: 'modifier-1' });
		const routeEffect = alert({
			kind: 'event-modifier',
			modifierId: 'modifier-2',
			routeId: 'route-1'
		});

		expect(resolveAlertLead(companyEffect)).toEqual(events);
		expect(resolveAlertBadge(companyEffect)).toBeNull();
		expect(resolveAlertLead(routeEffect)).toEqual({ kind: 'route' });
		expect(resolveAlertBadge(routeEffect)).toBe('supply');
	});

	it('resolves bar badges for every kind', () => {
		expect.assertions(15);
		for (const [kind, row] of Object.entries(expectedTable) as Array<
			[GameAlertKind, ExpectedRow]
		>) {
			expect(resolveAlertBadge(alert({ kind }))).toBe(row.badge);
		}
	});
});
