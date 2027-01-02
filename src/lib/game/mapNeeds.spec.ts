import { describe, expect, it } from 'vitest';
import {
	INDUSTRIAL_BUILDING_ART,
	MAP_BUBBLE_ART_LIST,
	PRODUCT_ART_LIST,
	UI_ICON_ART,
	getProductArt
} from '$lib/assets/gameArt';
import type { AlertPicture, AlertPictureArt, AlertReadModel } from './alertReadModel';
import { ALERT_KIND_TABLE, type GameAlert, type GameAlertKind } from './alerts';
import { buildMapNeeds } from './mapNeeds';
import type { ProductId } from './types';

function alert(kind: GameAlertKind, fields: Partial<GameAlert> = {}): GameAlert {
	return {
		id: `${kind}:${fields.storeId ?? fields.buildingId ?? 'test'}`,
		kind,
		...fields
	};
}

function picture(
	kind: GameAlertKind,
	alerts: readonly GameAlert[],
	art: AlertPictureArt = { kind: 'icon', name: 'alert' }
): AlertPicture {
	return {
		id: `${kind}:test`,
		kind,
		subject: { kind: 'unknown' },
		art,
		count: alerts.length,
		daysLeft: null,
		alerts
	};
}

function stockPicture(
	kind: 'store-stock' | 'store-stock-risk',
	productId: ProductId,
	storeIds: string[]
): AlertPicture {
	return picture(
		kind,
		storeIds.map((storeId) => alert(kind, { storeId })),
		{ kind: 'image', path: getProductArt(productId).path }
	);
}

function readModel(
	pictures: readonly AlertPicture[],
	hiddenPictures: readonly AlertPicture[] = []
): AlertReadModel {
	const all = [...pictures, ...hiddenPictures];
	return {
		pictures,
		hiddenPictures,
		effects: null,
		badges: { money: 0, stores: 0, staff: 0, supply: 0 },
		alertCount: all.reduce((count, entry) => count + entry.alerts.length, 0)
	};
}

describe('map needs', () => {
	it('maps each bubble kind to its kind, picture and tone', () => {
		const model = readModel([
			stockPicture('store-stock', 'snacks', ['store-stock']),
			picture('factory-blocked', [alert('factory-blocked', { buildingId: 'building-blocked' })]),
			picture('industry-warehouse-missing', [
				alert('industry-warehouse-missing', { buildingId: 'building-warehouse' })
			]),
			picture('industry-rail-disconnected', [
				alert('industry-rail-disconnected', { buildingId: 'building-rail' })
			]),
			picture('store-understaffed', [
				alert('store-understaffed', { storeId: 'store-understaffed' })
			]),
			stockPicture('store-stock-risk', 'bottled-water', ['store-stock-risk'])
		]);

		const needs = buildMapNeeds(model);

		expect(needs.stores.size).toBe(3);
		expect(needs.buildings.size).toBe(3);
		expect(needs.stores.get('store-stock')).toEqual({
			kind: 'store-stock',
			picture: getProductArt('snacks').path,
			tone: ALERT_KIND_TABLE['store-stock'].tone
		});
		expect(needs.buildings.get('building-blocked')).toEqual({
			kind: 'factory-blocked',
			picture: UI_ICON_ART.alert,
			tone: ALERT_KIND_TABLE['factory-blocked'].tone
		});
		expect(needs.buildings.get('building-warehouse')).toEqual({
			kind: 'industry-warehouse-missing',
			picture: INDUSTRIAL_BUILDING_ART.warehouse,
			tone: ALERT_KIND_TABLE['industry-warehouse-missing'].tone
		});
		expect(needs.buildings.get('building-rail')).toEqual({
			kind: 'industry-rail-disconnected',
			picture: UI_ICON_ART.rail,
			tone: ALERT_KIND_TABLE['industry-rail-disconnected'].tone
		});
		expect(needs.stores.get('store-understaffed')).toEqual({
			kind: 'store-understaffed',
			picture: UI_ICON_ART.people,
			tone: ALERT_KIND_TABLE['store-understaffed'].tone
		});
		expect(needs.stores.get('store-stock-risk')).toEqual({
			kind: 'store-stock-risk',
			picture: getProductArt('bottled-water').path,
			tone: ALERT_KIND_TABLE['store-stock-risk'].tone
		});
	});

	it('keeps the first, most urgent alert when a store has several', () => {
		const model = readModel([
			stockPicture('store-stock', 'snacks', ['store-1']),
			picture('store-understaffed', [alert('store-understaffed', { storeId: 'store-1' })]),
			stockPicture('store-stock-risk', 'bottled-water', ['store-1'])
		]);

		const needs = buildMapNeeds(model);

		expect(needs.stores.get('store-1')).toEqual({
			kind: 'store-stock',
			picture: getProductArt('snacks').path,
			tone: ALERT_KIND_TABLE['store-stock'].tone
		});
	});

	it('gives no need for money, event, manager and route alerts', () => {
		const model = readModel([
			picture('missedLoanPayment', [alert('missedLoanPayment', { loanId: 'loan-1' })]),
			picture('lowCashRunway', [alert('lowCashRunway')]),
			picture('decision', [alert('decision', { decisionId: 'decision-1' })]),
			picture('upcomingLoanPayment', [alert('upcomingLoanPayment', { loanId: 'loan-1' })]),
			picture('covenantRisk', [alert('covenantRisk')]),
			picture('logistics-origin-stock', [alert('logistics-origin-stock', { routeId: 'route-1' })]),
			picture('logistics-route-capacity', [
				alert('logistics-route-capacity', { routeId: 'route-1' })
			]),
			picture('manager-exception', [alert('manager-exception', { managerId: 'manager-1' })]),
			picture('event-modifier', [alert('event-modifier', { modifierId: 'modifier-1' })])
		]);

		const needs = buildMapNeeds(model);

		expect(needs.stores.size).toBe(0);
		expect(needs.buildings.size).toBe(0);
	});

	it('gives each of two stores that share one picture its own need', () => {
		const model = readModel([stockPicture('store-stock', 'snacks', ['store-1', 'store-2'])]);

		const needs = buildMapNeeds(model);

		expect(needs.stores.size).toBe(2);
		expect(needs.stores.get('store-1')).toEqual({
			kind: 'store-stock',
			picture: getProductArt('snacks').path,
			tone: ALERT_KIND_TABLE['store-stock'].tone
		});
		expect(needs.stores.get('store-2')).toEqual(needs.stores.get('store-1'));
	});

	it('finds a need among the hidden pictures', () => {
		const model = readModel(
			[stockPicture('store-stock', 'snacks', ['store-visible'])],
			[picture('store-understaffed', [alert('store-understaffed', { storeId: 'store-hidden' })])]
		);

		const needs = buildMapNeeds(model);

		expect(needs.stores.get('store-visible')?.kind).toBe('store-stock');
		expect(needs.stores.get('store-hidden')).toEqual({
			kind: 'store-understaffed',
			picture: UI_ICON_ART.people,
			tone: ALERT_KIND_TABLE['store-understaffed'].tone
		});
	});

	it('keeps every picture a bubble can show in the map bubble art list', () => {
		const model = readModel([
			stockPicture('store-stock', 'snacks', ['store-stock']),
			picture('factory-blocked', [alert('factory-blocked', { buildingId: 'building-blocked' })]),
			picture('industry-warehouse-missing', [
				alert('industry-warehouse-missing', { buildingId: 'building-warehouse' })
			]),
			picture('industry-rail-disconnected', [
				alert('industry-rail-disconnected', { buildingId: 'building-rail' })
			]),
			picture('store-understaffed', [
				alert('store-understaffed', { storeId: 'store-understaffed' })
			]),
			stockPicture('store-stock-risk', 'bottled-water', ['store-stock-risk'])
		]);
		const needs = buildMapNeeds(model);
		const needPictures = [
			...[...needs.stores.values()].map((need) => need.picture),
			...[...needs.buildings.values()].map((need) => need.picture)
		];

		for (const picturePath of [
			...needPictures,
			...PRODUCT_ART_LIST.map((art) => art.path),
			UI_ICON_ART.alert,
			UI_ICON_ART.people,
			UI_ICON_ART.rail,
			INDUSTRIAL_BUILDING_ART.warehouse
		]) {
			expect(MAP_BUBBLE_ART_LIST).toContain(picturePath);
		}
		expect(new Set(MAP_BUBBLE_ART_LIST).size).toBe(MAP_BUBBLE_ART_LIST.length);
	});
});
