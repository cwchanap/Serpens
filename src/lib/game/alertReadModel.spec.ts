import { describe, expect, it, vi } from 'vitest';
import { buildAlertReadModel, MAX_ALERT_PICTURES } from './alertReadModel';
import { collectGameAlerts, type GameAlert } from './alerts';
import * as financeMetrics from './financeMetrics';
import { createEmptyFinanceState } from './finance';
import { decisionContextLocationGeneric } from './decisionContext';
import { createInitialEventRuntime } from './eventSelection';
import { createNewGame } from './state';
import type {
	ActiveEventModifier,
	DecisionItem,
	EventDecisionItem,
	GameState,
	IndustrialBuilding,
	LoanInstrument,
	RecurringRoute,
	StaffMember,
	Store,
	StoreProduct
} from './types';

function product(overrides: Partial<StoreProduct> = {}): StoreProduct {
	const { ...productOverrides } = overrides;
	return {
		productId: 'snacks',
		brandId: 'common-ground',
		lots: [{ receivedDay: 1, quantity: 50 }],
		reorderThreshold: 10,
		targetStock: 60,
		sellingPrice: 5,
		...productOverrides
	};
}

function outOfStock(productId: StoreProduct['productId']): StoreProduct {
	return product({ productId, lots: [] });
}

function store(overrides: Partial<Store> = {}): Store {
	return {
		id: 'store-1',
		level: 1,
		name: 'Corner Market',
		archetypeId: 'convenience',
		location: { neighborhoodId: 'downtown', x: 0, y: 0 },
		cityId: 'harbor-city',
		tileId: 'tile-1',
		mapX: 1,
		mapY: 1,
		daysOpen: 3,
		reputation: 50,
		stockHealth: 90,
		products: [product()],
		staffMorale: 80,
		staffCapacity: 2,
		localDemand: 50,
		managerQuality: 40,
		...overrides
	};
}

function building(overrides: Partial<IndustrialBuilding> = {}): IndustrialBuilding {
	return {
		id: 'bld-1',
		level: 1,
		typeId: 'flour-mill',
		cityId: 'industry-city',
		tileId: 'itile-1',
		mapX: 2,
		mapY: 2,
		status: 'produced',
		lastProduction: [],
		producedTotal: 10,
		importedInputTotal: 0,
		blockedDays: 0,
		inventory: {},
		...overrides
	};
}

function loan(overrides: Partial<LoanInstrument> = {}): LoanInstrument {
	return {
		id: 'loan-1',
		purpose: 'workingCapital',
		status: 'active',
		openedOnDay: 1,
		originalPrincipal: 1_000,
		remainingPrincipal: 1_000,
		annualInterestRateBps: 0,
		termDays: 28,
		installmentsProcessed: 0,
		nextPaymentDay: 8,
		lastInterestAccrualDay: 1,
		accruedInterestMicros: 0,
		overdueInterest: 0,
		overduePrincipal: 0,
		arrearsSinceDay: null,
		scheduledPaymentCount: 0,
		onTimePaymentCount: 0,
		missedPaymentCount: 0,
		...overrides
	};
}

function manager(id: string): StaffMember {
	return {
		id,
		name: id,
		role: 'manager',
		monthlySalary: 100,
		skill: 50,
		morale: 50,
		assignedStoreId: null,
		hiredOnDay: 1,
		level: 1,
		xp: 0
	};
}

function route(overrides: Partial<RecurringRoute> = {}): RecurringRoute {
	return {
		id: 'route-1',
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'water',
		capacity: 5,
		frequencyDays: 3,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 1,
		state: 'active',
		nextDispatchOnDay: 10,
		...overrides
	};
}

function eventDecision(overrides: Partial<EventDecisionItem> = {}): EventDecisionItem {
	return {
		kind: 'event',
		id: 'event-instance-1',
		eventId: 'expansion-opportunity',
		definitionVersion: 1,
		generatedOnDay: 5,
		expiresOnDay: 8,
		target: { kind: 'company' },
		copy: { key: 'events.expansionOpportunity', params: {} },
		options: [],
		...overrides
	};
}

function modifier(overrides: Partial<ActiveEventModifier> = {}): ActiveEventModifier {
	return {
		id: 'event-modifier-1',
		source: {
			eventId: 'supplier-terms',
			instanceId: 'event-instance-1',
			optionId: 'bulk-discount'
		},
		target: { kind: 'company' },
		startsOnDay: 5,
		expiresOnDay: 9,
		stackingKey: 'supplier-bulk-discount:retail-product',
		stackingRule: 'replace',
		effect: {
			kind: 'import-cost-multiplier',
			scope: 'retail-product',
			target: { kind: 'all' },
			multiplier: 0.9
		},
		explanation: { key: 'events.supplierTerms.bulkDiscount.modifier', params: {} },
		importance: 'important',
		...overrides
	};
}

function baseGame(overrides: Partial<GameState> = {}): GameState {
	return { ...createNewGame('convenience', 1), day: 5, ...overrides };
}

function richGame(overrides: Partial<GameState> = {}): GameState {
	return baseGame({
		stores: [store({ products: [outOfStock('snacks')] })],
		decisions: [eventDecision()],
		industrialBuildings: [building()],
		staff: [manager('manager-1')],
		logistics: {
			transferOrders: [],
			recurringRoutes: [route()],
			nextTransferSequence: 1,
			nextRouteSequence: 2
		},
		events: { ...createInitialEventRuntime(1), activeModifiers: [modifier()] },
		finance: {
			...createEmptyFinanceState(5),
			loans: [
				loan({
					id: 'loan-1',
					status: 'delinquent',
					overduePrincipal: 50,
					arrearsSinceDay: 2,
					nextPaymentDay: 7
				})
			]
		},
		...overrides
	});
}

function urgencyOrderedAlerts(): GameAlert[] {
	return [
		{
			id: 'event-modifier:event-modifier-1',
			kind: 'event-modifier',
			modifierId: 'event-modifier-1'
		},
		{ id: 'manager-exception:manager-1', kind: 'manager-exception', managerId: 'manager-1' },
		{
			id: 'store-stock-risk:store-1',
			kind: 'store-stock-risk',
			storeId: 'store-1',
			tileId: 'tile-1'
		},
		{
			id: 'logistics-route-capacity:route-1',
			kind: 'logistics-route-capacity',
			routeId: 'route-1'
		},
		{ id: 'logistics-origin-stock:route-1', kind: 'logistics-origin-stock', routeId: 'route-1' },
		{ id: 'covenantRisk', kind: 'covenantRisk' },
		{ id: 'upcomingLoanPayment:loan-1', kind: 'upcomingLoanPayment', loanId: 'loan-1' },
		{ id: 'store-understaffed:store-1', kind: 'store-understaffed', storeId: 'store-1' },
		{
			id: 'factory-blocked:bld-1',
			kind: 'factory-blocked',
			buildingId: 'bld-1',
			tileId: 'itile-1'
		},
		{ id: 'store-stock:store-1', kind: 'store-stock', storeId: 'store-1', tileId: 'tile-1' },
		{ id: 'decision:event-instance-1', kind: 'decision', decisionId: 'event-instance-1' },
		{ id: 'lowCashRunway', kind: 'lowCashRunway' },
		{ id: 'missedLoanPayment:loan-1', kind: 'missedLoanPayment', loanId: 'loan-1' }
	];
}

describe('alert read model', () => {
	it('groups stock alerts by kind and first affected product, ignoring extra short products', () => {
		const game = baseGame({
			stores: [
				store({
					id: 'store-1',
					tileId: 'tile-1',
					products: [outOfStock('snacks')]
				}),
				store({
					id: 'store-2',
					tileId: 'tile-2',
					products: [outOfStock('snacks'), outOfStock('bottled-water')]
				})
			]
		});
		const alerts = collectGameAlerts(game).filter((alert) => alert.kind === 'store-stock');
		const model = buildAlertReadModel(game, alerts);

		expect(alerts).toHaveLength(2);
		expect(model.pictures).toHaveLength(1);
		const picture = model.pictures[0]!;
		expect(picture.kind).toBe('store-stock');
		expect(picture.count).toBe(2);
		expect(picture.subject).toEqual({ kind: 'product', productId: 'snacks' });
		expect(picture.art).toEqual({ kind: 'image', path: '/assets/game/products/snacks.png' });
		expect(picture.alerts.map((alert) => alert.storeId)).toEqual(['store-1', 'store-2']);
		expect(picture.badge).toBe('stores');
		expect(model.badges).toEqual({ money: 0, stores: 2, staff: 0, supply: 0 });
		expect(model.alertCount).toBe(2);
	});

	it('keeps stores short of different first products as separate pictures', () => {
		const game = baseGame({
			stores: [
				store({ id: 'store-1', tileId: 'tile-1', products: [outOfStock('snacks')] }),
				store({ id: 'store-2', tileId: 'tile-2', products: [outOfStock('bottled-water')] })
			]
		});
		const alerts = collectGameAlerts(game).filter((alert) => alert.kind === 'store-stock');
		const model = buildAlertReadModel(game, alerts);

		expect(model.pictures).toHaveLength(2);
		expect(model.pictures.map((picture) => picture.subject)).toEqual([
			{ kind: 'product', productId: 'snacks' },
			{ kind: 'product', productId: 'bottled-water' }
		]);
		expect(model.badges.stores).toBe(2);
	});

	it('orders pictures by urgency, reserves a slot for effects, and keeps five visible pictures total', () => {
		const game = richGame();
		const model = buildAlertReadModel(game, urgencyOrderedAlerts());
		const orderedKinds = [...model.pictures, ...model.hiddenPictures].map(
			(picture) => picture.kind
		);

		expect(orderedKinds).toEqual([
			'missedLoanPayment',
			'lowCashRunway',
			'decision',
			'store-stock',
			'factory-blocked',
			'store-understaffed',
			'upcomingLoanPayment',
			'covenantRisk',
			'logistics-origin-stock',
			'logistics-route-capacity',
			'store-stock-risk',
			'manager-exception',
			'event-modifier'
		]);
		expect(model.pictures).toHaveLength(MAX_ALERT_PICTURES - 1);
		expect(model.hiddenCount).toBe(9);
		expect(model.hiddenPictures.map((picture) => picture.kind)).toEqual([
			'factory-blocked',
			'store-understaffed',
			'upcomingLoanPayment',
			'covenantRisk',
			'logistics-origin-stock',
			'logistics-route-capacity',
			'store-stock-risk',
			'manager-exception',
			'event-modifier'
		]);
		expect(model.entries.at(-1)).toMatchObject({ type: 'effects' });
		expect(model.badges).toEqual({ money: 4, stores: 2, staff: 2, supply: 3 });
		expect(model.alertCount).toBe(13);
	});

	it('counts hidden pictures, not alerts, for the "+N" entry', () => {
		const game = richGame({
			events: createInitialEventRuntime(1),
			stores: [
				store({ id: 'store-1', tileId: 'tile-1', products: [outOfStock('snacks')] }),
				store({ id: 'store-2', tileId: 'tile-2', products: [outOfStock('snacks')] })
			]
		});
		const alerts: GameAlert[] = [
			{ id: 'store-stock:store-1', kind: 'store-stock', storeId: 'store-1', tileId: 'tile-1' },
			{ id: 'store-stock:store-2', kind: 'store-stock', storeId: 'store-2', tileId: 'tile-2' },
			{ id: 'missedLoanPayment:loan-1', kind: 'missedLoanPayment', loanId: 'loan-1' },
			{ id: 'lowCashRunway', kind: 'lowCashRunway' },
			{ id: 'decision:event-instance-1', kind: 'decision', decisionId: 'event-instance-1' },
			{
				id: 'factory-blocked:bld-1',
				kind: 'factory-blocked',
				buildingId: 'bld-1',
				tileId: 'itile-1'
			},
			{ id: 'store-understaffed:store-1', kind: 'store-understaffed', storeId: 'store-1' },
			{ id: 'upcomingLoanPayment:loan-1', kind: 'upcomingLoanPayment', loanId: 'loan-1' }
		];
		const model = buildAlertReadModel(game, alerts);

		expect(model.alertCount).toBe(8);
		expect(model.pictures).toHaveLength(5);
		expect(model.hiddenPictures).toHaveLength(2);
		expect(model.hiddenCount).toBe(2);
		const more = model.entries.find((entry) => entry.type === 'more');
		expect(more).toMatchObject({ type: 'more', hiddenCount: 2 });
		expect(model.entries.map((entry) => entry.type)).toEqual([
			'picture',
			'picture',
			'picture',
			'picture',
			'picture',
			'more'
		]);
	});

	it('shows a separate effects picture last while any effect runs, even with no alert', () => {
		const minorEffectGame = richGame({
			events: {
				...createInitialEventRuntime(1),
				activeModifiers: [modifier({ importance: 'normal', expiresOnDay: 9 })]
			}
		});
		const model = buildAlertReadModel(minorEffectGame, []);

		expect(model.pictures).toEqual([]);
		expect(model.effects).toMatchObject({
			id: 'effects',
			activeCount: 1,
			daysLeft: 4,
			alerts: []
		});
		expect(model.entries).toEqual([{ type: 'effects', picture: model.effects }]);

		const noEffectGame = richGame({ events: createInitialEventRuntime(1) });
		expect(buildAlertReadModel(noEffectGame, []).effects).toBeNull();
	});

	it('keeps the effects picture last after the "+N" entry and counts displaced ordinary pictures', () => {
		const game = richGame();
		const model = buildAlertReadModel(game, urgencyOrderedAlerts());

		expect(model.entries.map((entry) => entry.type)).toEqual([
			'picture',
			'picture',
			'picture',
			'picture',
			'more',
			'effects'
		]);
		expect(model.hiddenCount).toBe(9);
		expect(model.hiddenCount).toBe(model.hiddenPictures.length);
		const more = model.entries.find((entry) => entry.type === 'more');
		expect(more).toMatchObject({ type: 'more', hiddenCount: 9 });
		expect(model.effects?.alerts.map((alert) => alert.id)).toEqual([
			'event-modifier:event-modifier-1'
		]);
	});

	it('shows four ordinary pictures plus effects when exactly five pictures compete for the column', () => {
		const game = richGame();
		const alerts: GameAlert[] = [
			{ id: 'missedLoanPayment:loan-1', kind: 'missedLoanPayment', loanId: 'loan-1' },
			{ id: 'lowCashRunway', kind: 'lowCashRunway' },
			{ id: 'decision:event-instance-1', kind: 'decision', decisionId: 'event-instance-1' },
			{ id: 'store-stock:store-1', kind: 'store-stock', storeId: 'store-1', tileId: 'tile-1' },
			{
				id: 'factory-blocked:bld-1',
				kind: 'factory-blocked',
				buildingId: 'bld-1',
				tileId: 'itile-1'
			}
		];
		const model = buildAlertReadModel(game, alerts);

		expect(model.pictures.map((picture) => picture.kind)).toEqual([
			'missedLoanPayment',
			'lowCashRunway',
			'decision',
			'store-stock'
		]);
		expect(model.hiddenPictures.map((picture) => picture.kind)).toEqual(['factory-blocked']);
		expect(model.hiddenCount).toBe(1);
		expect(model.effects).not.toBeNull();
		expect(model.effects?.alerts).toEqual([]);
		expect(model.entries.map((entry) => entry.type)).toEqual([
			'picture',
			'picture',
			'picture',
			'picture',
			'more',
			'effects'
		]);
		const more = model.entries.find((entry) => entry.type === 'more');
		expect(more).toMatchObject({ type: 'more', hiddenCount: 1, pictures: model.hiddenPictures });
		// Four ordinary pictures plus the effects picture stays within the five-picture column.
		expect(model.pictures.length + (model.effects ? 1 : 0)).toBe(MAX_ALERT_PICTURES);
	});

	it('uses the light finance snapshot for cash alerts and days left', () => {
		const metricsSpy = vi.spyOn(financeMetrics, 'getFinanceMetrics');
		const snapshotSpy = vi.spyOn(financeMetrics, 'getAlertFinanceSnapshot');
		const game = baseGame({
			cash: -1,
			stores: [],
			decisions: [],
			industrialBuildings: [],
			staff: [],
			finance: {
				...createEmptyFinanceState(5),
				loans: [loan({ id: 'loan-1', nextPaymentDay: 8 })]
			}
		});
		const alerts = collectGameAlerts(game);
		const model = buildAlertReadModel(game, alerts);
		const allPictures = [...model.pictures, ...model.hiddenPictures];
		const lowCash = allPictures.find((picture) => picture.kind === 'lowCashRunway');
		const upcoming = allPictures.find((picture) => picture.kind === 'upcomingLoanPayment');

		expect(metricsSpy).not.toHaveBeenCalled();
		expect(snapshotSpy).toHaveBeenCalled();
		expect(lowCash?.daysLeft).toBe(0);
		expect(lowCash?.subject).toEqual({ kind: 'bank' });
		expect(lowCash?.art).toEqual({ kind: 'icon', name: 'bank' });
		expect(upcoming?.daysLeft).toBe(3);
	});

	it('groups upcoming loan payments under one bank picture with the soonest deadline', () => {
		const game = baseGame({
			cash: 100_000,
			stores: [],
			decisions: [],
			industrialBuildings: [],
			staff: [],
			finance: {
				...createEmptyFinanceState(5),
				loans: [
					loan({ id: 'loan-later', nextPaymentDay: 8 }),
					loan({ id: 'loan-today', nextPaymentDay: 5 })
				]
			}
		});
		const model = buildAlertReadModel(game, collectGameAlerts(game));
		const upcoming = [...model.pictures, ...model.hiddenPictures].find(
			(picture) => picture.kind === 'upcomingLoanPayment'
		);

		expect(upcoming?.count).toBe(2);
		expect(upcoming?.daysLeft).toBe(0);
		expect(upcoming?.subject).toEqual({ kind: 'bank' });
		expect(model.badges.money).toBe(3);
	});

	it('resolves subject art for building, store type, manager, route material, and event', () => {
		const game = richGame();
		const alerts: GameAlert[] = [
			{
				id: 'factory-blocked:bld-1',
				kind: 'factory-blocked',
				buildingId: 'bld-1',
				tileId: 'itile-1'
			},
			{ id: 'store-understaffed:store-1', kind: 'store-understaffed', storeId: 'store-1' },
			{ id: 'manager-exception:manager-1', kind: 'manager-exception', managerId: 'manager-1' },
			{ id: 'logistics-origin-stock:route-1', kind: 'logistics-origin-stock', routeId: 'route-1' },
			{ id: 'decision:event-instance-1', kind: 'decision', decisionId: 'event-instance-1' },
			{
				id: 'event-modifier:event-modifier-1',
				kind: 'event-modifier',
				modifierId: 'event-modifier-1'
			}
		];
		const model = buildAlertReadModel(game, alerts);
		const byKind = new Map(
			[...model.pictures, ...model.hiddenPictures].map((picture) => [picture.kind, picture])
		);

		expect(byKind.get('factory-blocked')?.subject).toEqual({
			kind: 'building',
			buildingTypeId: 'flour-mill'
		});
		expect(byKind.get('factory-blocked')?.art).toEqual({
			kind: 'image',
			path: '/assets/game/industry/buildings/flour-mill.png'
		});
		expect(byKind.get('store-understaffed')?.subject).toEqual({
			kind: 'store-type',
			archetypeId: 'convenience'
		});
		expect(byKind.get('store-understaffed')?.art).toEqual({
			kind: 'image',
			path: '/assets/game/shops/anime-storefront.png'
		});
		expect(byKind.get('manager-exception')?.subject).toEqual({
			kind: 'manager',
			managerId: 'manager-1'
		});
		expect(byKind.get('manager-exception')?.art).toEqual({
			kind: 'portrait',
			personId: 'manager-1'
		});
		expect(byKind.get('logistics-origin-stock')?.subject).toEqual({
			kind: 'material',
			materialId: 'water'
		});
		expect(byKind.get('logistics-origin-stock')?.art).toEqual({
			kind: 'image',
			path: '/assets/game/industry/materials/water.png'
		});
		expect(byKind.get('decision')?.subject).toEqual({
			kind: 'event',
			eventKey: 'expansion-opportunity'
		});
		expect(byKind.get('decision')?.art).toEqual({
			kind: 'portrait',
			personId: 'expansion-opportunity'
		});
		expect(byKind.get('decision')?.daysLeft).toBe(3);
		expect(byKind.get('event-modifier')?.subject).toEqual({
			kind: 'event',
			eventKey: 'supplier-terms'
		});
		expect(byKind.get('event-modifier')?.daysLeft).toBe(4);
	});

	it('falls back to the alert icon when the alert target is missing', () => {
		const game = richGame();
		const alerts: GameAlert[] = [
			{
				id: 'factory-blocked:missing',
				kind: 'factory-blocked',
				buildingId: 'missing',
				tileId: 'itile-x'
			}
		];
		const model = buildAlertReadModel(game, alerts);

		expect(model.pictures[0]?.subject).toEqual({ kind: 'unknown' });
		expect(model.pictures[0]?.art).toEqual({ kind: 'icon', name: 'alert' });
		expect(model.pictures[0]?.count).toBe(1);
	});

	it('keeps decision subject identity for system decisions', () => {
		const systemDecision: DecisionItem = {
			kind: 'system',
			id: 'decision-1',
			title: 'Lease renewal',
			context: decisionContextLocationGeneric(),
			expiresOnDay: 9,
			options: []
		};
		const game = richGame({ decisions: [systemDecision] });
		const model = buildAlertReadModel(game, [
			{ id: 'decision:decision-1', kind: 'decision', decisionId: 'decision-1' }
		]);

		expect(model.pictures[0]?.subject).toEqual({ kind: 'event', eventKey: 'decision-1' });
		expect(model.pictures[0]?.daysLeft).toBe(4);
	});
});
