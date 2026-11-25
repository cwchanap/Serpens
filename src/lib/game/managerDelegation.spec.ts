import { describe, expect, test } from 'vitest';
import { createTwoIndustryCityGame } from './interCityLogistics.testUtils';
import {
	applyManagerDelegations,
	removeManagerDelegation,
	setManagerDelegation
} from './managerDelegation';
import { setPolicyOverride } from './policyInheritance';
import { getEffectiveStockLevels, updateStoreProduct } from './stock';
import { createNewGame } from './state';
import type {
	DailyProductReport,
	DailyReport,
	DailyStoreReport,
	GameState,
	ManagerDelegation,
	ProductId,
	StaffMember,
	StoreProduct,
	WorldCityId
} from './types';

const MANAGER_ID = 'staff-store-1-manager-1';

function authority(
	overrides: Partial<ManagerDelegation['authority']> = {}
): ManagerDelegation['authority'] {
	return {
		pricing: true,
		inventory: true,
		staffing: true,
		supply: true,
		...overrides
	};
}

function delegation(overrides: Partial<ManagerDelegation> = {}): ManagerDelegation {
	return {
		managerId: MANAGER_ID,
		scope: { kind: 'store', storeId: 'store-1' },
		playbook: 'protect-margin',
		authority: authority(),
		enabled: true,
		...overrides
	};
}

function productReport(
	productId: ProductId,
	overrides: Partial<
		Pick<DailyProductReport, 'unitsSold' | 'demandMissed' | 'stockoutLostDemand'>
	> = {}
): DailyProductReport {
	return {
		productId,
		unitsSold: 0,
		demandMissed: 0,
		stockoutLostDemand: 0,
		...overrides
	} as DailyProductReport;
}

function storeReport(
	storeId: string,
	overrides: Partial<DailyStoreReport> = {},
	products: DailyProductReport[] = []
): DailyStoreReport {
	return {
		storeId,
		revenue: 100,
		grossMargin: 50,
		marketPosition: 70,
		stockHealth: 80,
		warnings: [],
		productReports: products,
		...overrides
	} as DailyStoreReport;
}

function withLatestReport(
	game: GameState,
	storeReports: DailyStoreReport[],
	operatingCashFlow = 100
): GameState {
	return {
		...game,
		reports: [{ day: game.day - 1, operatingCashFlow, storeReports } as DailyReport]
	};
}

function withProducts(game: GameState, products: StoreProduct[], storeId = 'store-1'): GameState {
	return {
		...game,
		stores: game.stores.map((store) =>
			store.id === storeId ? { ...store, products, stockHealth: 80 } : store
		)
	};
}

function product(
	productId: ProductId = 'bottled-water',
	overrides: Partial<StoreProduct> = {}
): StoreProduct {
	return {
		productId,
		brandId: 'common-ground',
		lots: [{ receivedDay: 1, quantity: 0 }],
		reorderThreshold: 10,
		targetStock: 20,
		sellingPrice: 3,
		...overrides
	};
}

function addManager(game: GameState, id: string): GameState {
	const source = game.staff.find((member) => member.role === 'manager')!;
	const manager: StaffMember = { ...source, id, assignedStoreId: null };
	return { ...game, staff: [...game.staff, manager] };
}

function addStore(game: GameState, id: string): GameState {
	const source = game.stores[0]!;
	return {
		...game,
		stores: [
			...game.stores,
			{
				...source,
				id,
				name: id,
				tileId: `${source.tileId}-${id}`,
				products: source.products.map((item) => ({
					...item,
					lots: item.lots.map((lot) => ({ ...lot }))
				}))
			}
		]
	};
}

function lastRecord(game: GameState) {
	return game.managerActionHistory.at(-1)!;
}

describe('manager delegation configuration', () => {
	test('copies reactive delegation values into a cloneable persisted record', () => {
		const game = createNewGame('convenience', 41);
		const scope = new Proxy({ kind: 'store', storeId: 'store-1' } as const, {});
		const delegationAuthority = new Proxy(authority(), {});
		const updated = setManagerDelegation(game, {
			...delegation(),
			managerId: game.staff.find((member) => member.role === 'manager')!.id,
			scope,
			authority: delegationAuthority
		});

		expect(updated.managerDelegations[0]?.scope).not.toBe(scope);
		expect(updated.managerDelegations[0]?.authority).not.toBe(delegationAuthority);
		expect(() => structuredClone(updated)).not.toThrow();
	});

	test('upserts one delegation per manager and removes it', () => {
		const game = createNewGame('convenience', 41);
		const first = setManagerDelegation(game, delegation());
		const updated = setManagerDelegation(
			first,
			delegation({ playbook: 'grow-market-share', authority: authority({ inventory: false }) })
		);
		const removed = removeManagerDelegation(updated, MANAGER_ID);

		expect(updated.managerDelegations).toEqual([
			{
				...delegation(),
				playbook: 'grow-market-share',
				authority: authority({ inventory: false })
			}
		]);
		expect(removed.managerDelegations).toEqual([]);
	});

	test('rejects an unknown manager, invalid scope, and store-scoped local supply', () => {
		const game = createNewGame('convenience', 42);
		const unknownManager = setManagerDelegation(game, delegation({ managerId: 'missing' }));
		const invalidStore = setManagerDelegation(
			game,
			delegation({ scope: { kind: 'store', storeId: 'missing-store' } })
		);
		const invalidSupplyScope = setManagerDelegation(
			game,
			delegation({ playbook: 'prefer-local-supply' })
		);

		expect(unknownManager).toBe(game);
		expect(invalidStore).toBe(game);
		expect(invalidSupplyScope).toBe(game);
	});
});

describe('manager proposals', () => {
	test('no enabled delegation is a strict no-op', () => {
		const game = createNewGame('convenience', 51);
		const disabled = { ...game, managerDelegations: [delegation({ enabled: false })] };
		const result = applyManagerDelegations(disabled);

		expect(result.game).toBe(disabled);
		expect(result.records).toEqual([]);
	});

	test('reports empty means no proposal or history row', () => {
		const game = { ...createNewGame('convenience', 52), managerDelegations: [delegation()] };
		const result = applyManagerDelegations(game);

		expect(result.game).toBe(game);
		expect(result.records).toEqual([]);
	});

	test('bounds manager history after appending all records for one day', () => {
		const base = withLatestReport(
			{
				...createNewGame('convenience', 521),
				managerDelegations: [delegation()],
				managerActionHistory: Array.from(
					{ length: 100 },
					(_, index) => ({ id: `old-${index}` }) as GameState['managerActionHistory'][number]
				)
			},
			[storeReport('store-1', { revenue: 100, grossMargin: 10 })]
		);
		const result = applyManagerDelegations(base);

		expect(result.game.managerActionHistory).toHaveLength(100);
		expect(result.game.managerActionHistory[0]?.id).toBe('old-1');
		expect(result.game.managerActionHistory.at(-1)?.id).toBe(result.records[0]?.id);
	});

	test('Grow Market Share uses the latest store report marketPosition', () => {
		const base = createNewGame('convenience', 53);
		const game: GameState = {
			...base,
			managerDelegations: [delegation({ playbook: 'grow-market-share' })],
			reports: [
				{
					day: 0,
					operatingCashFlow: 100,
					storeReports: [storeReport('store-1', { marketPosition: 20, stockHealth: 80 })]
				} as DailyReport,
				{
					day: 1,
					operatingCashFlow: 100,
					storeReports: [storeReport('store-1', { marketPosition: 70, stockHealth: 80 })]
				} as DailyReport
			]
		};

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('Stabilize Cash uses the latest DailyReport operatingCashFlow', () => {
		const base = withProducts(createNewGame('convenience', 54), [product()]);
		const game = withLatestReport(
			{ ...base, managerDelegations: [delegation({ playbook: 'stabilize-cash' })] },
			[storeReport('store-1', {}, [productReport('bottled-water', { unitsSold: 1 })])],
			100
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('pricing and staffing already at target posture produce no proposal', () => {
		const premium = withLatestReport(
			{
				...createNewGame('convenience', 55),
				policy: { ...createNewGame('convenience', 55).policy, pricing: 'premium' },
				managerDelegations: [delegation()]
			},
			[storeReport('store-1', { revenue: 100, grossMargin: 10 })]
		);
		const service = withLatestReport(
			{
				...createNewGame('convenience', 56),
				policy: { ...createNewGame('convenience', 56).policy, staffing: 'service' },
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[storeReport('store-1', { warnings: [{ code: 'nearStaffCapacity', storeId: 'store-1' }] })]
		);

		const premiumResult = applyManagerDelegations(premium);
		const serviceResult = applyManagerDelegations(service);

		expect(premiumResult.records).toEqual([]);
		expect(serviceResult.records).toEqual([]);
	});

	// HPA-1199 UAT #1 step 2 regression: the manager playbook keeps editing the
	// stored Par base even under a policy-scaled effective target — the
	// proposal records and applies base values (20 → 22), never the lean-scaled
	// effective target (15).
	test('Protect Availability still edits the stored base under a lean inventory policy', () => {
		expect.assertions(2);
		const base = withProducts(createNewGame('convenience', 61), [product()]);
		const game = withLatestReport(
			{
				...base,
				policy: { ...base.policy, inventory: 'lean' },
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 3, stockoutLostDemand: 3 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.game.stores[0]?.products[0]).toMatchObject({
			// Stored Par base moved one step: 20 → 22, 10 → 11 (not the lean-scaled
			// effective 15 the engine will read at refill time).
			reorderThreshold: 11,
			targetStock: 22
		});
		expect(result.records[0]).toMatchObject({
			playbook: 'protect-availability',
			outcome: 'applied'
		});
	});

	test('Stabilize Cash suppresses an identical target floor proposal', () => {
		const base = withProducts(createNewGame('convenience', 57), [
			product('bottled-water', { reorderThreshold: 0, targetStock: 1 })
		]);
		const game = withLatestReport(
			{ ...base, managerDelegations: [delegation({ playbook: 'stabilize-cash' })] },
			[storeReport('store-1', {}, [productReport('bottled-water', { unitsSold: 0 })])],
			-1
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('applies all five playbooks through their configured domains', () => {
		const cases: Array<{
			name: string;
			game: GameState;
			change: string;
			assertion: (result: ReturnType<typeof applyManagerDelegations>) => void;
		}> = [
			{
				name: 'Protect Margin pricing',
				game: withLatestReport(
					{ ...createNewGame('convenience', 58), managerDelegations: [delegation()] },
					[storeReport('store-1', { revenue: 100, grossMargin: 10 })]
				),
				change: 'pricing-policy',
				assertion: (result) =>
					expect(result.game.policyOverrides).toContainEqual({
						scope: { kind: 'store', storeId: 'store-1' },
						values: { pricing: 'premium' }
					})
			},
			{
				name: 'Protect Availability inventory',
				game: withLatestReport(
					{
						...withProducts(createNewGame('convenience', 59), [product()]),
						managerDelegations: [delegation({ playbook: 'protect-availability' })]
					},
					// HPA-502: sellable demand 6/day → cap 42, so the default target
					// of 20 still grows one step to 22 within the bound.
					[
						storeReport('store-1', {}, [
							productReport('bottled-water', { unitsSold: 3, stockoutLostDemand: 3 })
						])
					]
				),
				change: 'inventory-targets',
				assertion: (result) =>
					expect(result.game.stores[0]?.products[0]).toMatchObject({
						reorderThreshold: 11,
						targetStock: 22
					})
			},
			{
				name: 'Protect Availability staffing fallback',
				game: withLatestReport(
					{
						...createNewGame('convenience', 60),
						managerDelegations: [delegation({ playbook: 'protect-availability' })]
					},
					[
						storeReport(
							'store-1',
							{ warnings: [{ code: 'nearStaffCapacity', storeId: 'store-1' }] },
							[productReport('bottled-water')]
						)
					]
				),
				change: 'staffing-policy',
				assertion: (result) =>
					expect(result.game.policyOverrides).toContainEqual({
						scope: { kind: 'store', storeId: 'store-1' },
						values: { staffing: 'service' }
					})
			},
			{
				name: 'Grow Market Share pricing',
				game: withLatestReport(
					{
						...createNewGame('convenience', 61),
						managerDelegations: [delegation({ playbook: 'grow-market-share' })]
					},
					[storeReport('store-1', { marketPosition: 50, stockHealth: 80 })]
				),
				change: 'pricing-policy',
				assertion: (result) =>
					expect(result.game.policyOverrides).toContainEqual({
						scope: { kind: 'store', storeId: 'store-1' },
						values: { pricing: 'competitive' }
					})
			},
			{
				name: 'Stabilize Cash inventory',
				game: withLatestReport(
					{
						...withProducts(createNewGame('convenience', 62), [product()]),
						managerDelegations: [delegation({ playbook: 'stabilize-cash' })]
					},
					[storeReport('store-1', {}, [productReport('bottled-water', { unitsSold: 1 })])],
					-1
				),
				change: 'inventory-targets',
				assertion: (result) =>
					expect(result.game.stores[0]?.products[0]).toMatchObject({
						reorderThreshold: 9,
						targetStock: 18
					})
			}
		];

		for (const testCase of cases) {
			const result = applyManagerDelegations(testCase.game);
			expect(testCase.change).toBe(result.records[0]?.change.kind);
			testCase.assertion(result);
			expect(result.records[0]?.outcome).toBe('applied');
		}

		expect(cases).toHaveLength(5);
	});

	test('Prefer Local Supply applies only a city supply assignment', () => {
		const game = withLatestReport(
			{
				...createTwoIndustryCityGame({ seed: 63, materials: false }),
				cityInventories: [
					{ cityId: 'industry-city', materials: { 'bottled-water': 20 } },
					{ cityId: 'breadbasket-basin', materials: {} }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.game.policyOverrides).toEqual([]);
		expect(result.game.retailSupplyAssignments).toContainEqual({
			retailCityId: 'harbor-city',
			supplyCityId: 'industry-city'
		});
		expect(result.records[0]?.change.kind).toBe('supply-source');
	});
});

describe('manager authority', () => {
	const cases: Array<{
		playbook: ManagerDelegation['playbook'];
		authority: ManagerDelegation['authority'];
		game: GameState;
	}> = [
		{
			playbook: 'protect-margin',
			authority: authority({ pricing: false }),
			game: withLatestReport(createNewGame('convenience', 70), [
				storeReport('store-1', { revenue: 100, grossMargin: 10 })
			])
		},
		{
			playbook: 'protect-availability',
			authority: authority({ inventory: false }),
			game: withLatestReport(withProducts(createNewGame('convenience', 71), [product()]), [
				// HPA-502: sellable demand 4/day → cap 28 keeps the default target
				// of 20 eligible for a (here authority-blocked) proposal.
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 2, stockoutLostDemand: 2 })
				])
			])
		},
		{
			playbook: 'protect-availability',
			authority: authority({ staffing: false }),
			game: withLatestReport(createNewGame('convenience', 72), [
				storeReport('store-1', { warnings: [{ code: 'nearStaffCapacity', storeId: 'store-1' }] })
			])
		},
		{
			playbook: 'grow-market-share',
			authority: authority({ pricing: false }),
			game: withLatestReport(createNewGame('convenience', 73), [
				storeReport('store-1', { marketPosition: 20, stockHealth: 80 })
			])
		},
		{
			playbook: 'stabilize-cash',
			authority: authority({ inventory: false }),
			game: withLatestReport(
				withProducts(createNewGame('convenience', 74), [product()]),
				[storeReport('store-1', {}, [productReport('bottled-water', { unitsSold: 1 })])],
				-1
			)
		},
		{
			playbook: 'prefer-local-supply',
			authority: authority({ supply: false }),
			game: withLatestReport(
				{
					...createTwoIndustryCityGame({ seed: 75, materials: false }),
					cityInventories: [
						{ cityId: 'industry-city', materials: { 'bottled-water': 20 } },
						{ cityId: 'breadbasket-basin', materials: {} }
					],
					retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }]
				},
				[],
				0
			)
		}
	];

	test.each(cases)(
		'$playbook requires its configured authority domain',
		({ playbook, authority: configured, game }) => {
			const delegationScope =
				playbook === 'prefer-local-supply'
					? { kind: 'city' as const, cityId: 'harbor-city' as WorldCityId }
					: { kind: 'store' as const, storeId: 'store-1' };
			const result = applyManagerDelegations({
				...game,
				managerDelegations: [
					delegation({ playbook, authority: configured, scope: delegationScope })
				]
			});

			expect(result.records[0]?.outcome).toBe('out-of-authority');
			expect(result.records[0]?.reason).toBe('authority-disabled');
			expect(result.game.policyOverrides).toEqual(game.policyOverrides);
		}
	);
});

describe('manager scope and conflict resolution', () => {
	test('city-scope store playbooks expand to store writes, not city overrides', () => {
		let game = addStore(createNewGame('convenience', 80), 'store-2');
		game = withLatestReport(
			{
				...game,
				managerDelegations: [delegation({ scope: { kind: 'city', cityId: 'harbor-city' } })]
			},
			[
				storeReport('store-2', { revenue: 100, grossMargin: 10 }),
				storeReport('store-1', { revenue: 100, grossMargin: 10 })
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.game.policyOverrides.map((override) => override.scope)).toEqual([
			{ kind: 'store', storeId: 'store-1' },
			{ kind: 'store', storeId: 'store-2' }
		]);
		expect(result.game.policyOverrides.some((override) => override.scope.kind === 'city')).toBe(
			false
		);
		expect(result.records.map((record) => record.conflictKey)).toEqual([
			'pricing:store-1',
			'pricing:store-2'
		]);
	});

	test('store scope beats city scope on the same conflict key', () => {
		let game = addManager(createNewGame('convenience', 81), 'manager-store');
		game = withLatestReport(
			{
				...game,
				managerDelegations: [
					delegation({ managerId: 'manager-city', scope: { kind: 'city', cityId: 'harbor-city' } }),
					delegation({ managerId: 'manager-store', scope: { kind: 'store', storeId: 'store-1' } })
				]
			},
			[storeReport('store-1', { revenue: 100, grossMargin: 10 })]
		);

		const result = applyManagerDelegations(game);
		const cityRecord = result.records.find((record) => record.managerId === 'manager-city')!;
		const storeRecord = result.records.find((record) => record.managerId === 'manager-store')!;

		expect(storeRecord.outcome).toBe('applied');
		expect(cityRecord.outcome).toBe('overridden');
		expect(cityRecord.reason).toBe('conflict-lost');
	});

	test('equal specificity uses managerId ascending and records the loser', () => {
		let game = addManager(createNewGame('convenience', 82), 'manager-a');
		game = addManager(game, 'manager-z');
		game = withLatestReport(
			{
				...game,
				managerDelegations: [
					delegation({ managerId: 'manager-z' }),
					delegation({ managerId: 'manager-a' })
				]
			},
			[storeReport('store-1', { revenue: 100, grossMargin: 10 })]
		);

		const result = applyManagerDelegations(game);
		const winner = result.records.find((record) => record.managerId === 'manager-a')!;
		const loser = result.records.find((record) => record.managerId === 'manager-z')!;

		expect(winner.outcome).toBe('applied');
		expect(loser.outcome).toBe('overridden');
		expect(result.game.policyOverrides).toHaveLength(1);
	});
});

describe('truthful manager application', () => {
	test('records actual inventory values when they equal the proposal', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 90), [product()]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			// HPA-502: sellable demand 6/day → cap 42 above the default target 20.
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 3, stockoutLostDemand: 3 })
				])
			]
		);

		const result = applyManagerDelegations(game);
		const record = lastRecord(result.game);

		expect(record.outcome).toBe('applied');
		expect(record.change.applied).toEqual({ reorderThreshold: 11, targetStock: 22 });
		expect(record.change.applied).toEqual(record.change.proposed);
	});

	test('records normalized inventory values rather than proposed values', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 91), [
					product('bottled-water', { reorderThreshold: 10.1, targetStock: 10 })
				]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			// HPA-502: sellable demand 6/day → cap 42 above target 10.
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 3, stockoutLostDemand: 3 })
				])
			]
		);

		const result = applyManagerDelegations(game);
		const record = lastRecord(result.game);

		expect(record.outcome).toBe('applied');
		expect(record.change.proposed).toEqual({ reorderThreshold: 12, targetStock: 11 });
		expect(record.change.applied).toEqual({ reorderThreshold: 12, targetStock: 12 });
	});

	// HPA-1199 fix round 1: sellable 1_714_285_714_285_715/day puts the cap
	// (12_000_000_000_000_004) above the greatest writable base. The old
	// verbatim-cap passthrough proposed 9_900_000_000_000_000 — an unsafe
	// integer updateStoreProduct refuses to write — so the manager recorded a
	// threshold-only "applied" change while the target stayed unchanged. The
	// clamp must bound the proposal to the greatest writable base so the whole
	// pair applies and the history stays codec-valid.
	test('a balanced cap above the writable maximum proposes only a writable target pair', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 92), [
					product('bottled-water', { reorderThreshold: 10, targetStock: 9_000_000_000_000_000 })
				]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { stockoutLostDemand: 1_714_285_714_285_715 })
				])
			]
		);

		const result = applyManagerDelegations(game);
		const record = lastRecord(result.game);
		const change = record.change;
		if (change.kind !== 'inventory-targets') {
			throw new Error('expected an inventory-targets change');
		}

		expect(record.outcome).toBe('applied');
		expect(Number.isSafeInteger(change.proposed.targetStock)).toBe(true);
		expect(change.proposed.targetStock).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER - 1);
		expect(change.applied).toEqual({
			reorderThreshold: 11,
			targetStock: Number.MAX_SAFE_INTEGER - 1
		});
		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(Number.MAX_SAFE_INTEGER - 1);
		expect(stored.targetStock).toBeGreaterThan(9_000_000_000_000_000);
	});

	test('rejects a supply transition when setRetailSupplySource reports invalid', () => {
		const game = withLatestReport(
			{
				...createTwoIndustryCityGame({ seed: 94, materials: false }),
				cities: [],
				cityInventories: [
					{ cityId: 'industry-city', materials: { 'bottled-water': 20 } },
					{ cityId: 'breadbasket-basin', materials: {} }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.records[0]?.outcome).toBe('rejected');
		expect(result.records[0]?.reason).toBe('transition-rejected');
		expect(result.records[0]?.change.applied).toBeNull();
	});

	test('does not create an applied supply record when the transition reports unchanged', () => {
		const game = withLatestReport(
			{
				...createTwoIndustryCityGame({ seed: 93, materials: false }),
				cityInventories: [
					{ cityId: 'industry-city', materials: { 'bottled-water': 20 } },
					{ cityId: 'breadbasket-basin', materials: {} }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});
});

describe('manager delegation edge cases', () => {
	test('removeManagerDelegation is a no-op when the manager has no delegation', () => {
		const game = createNewGame('convenience', 100);
		const result = removeManagerDelegation(game, 'missing-manager');

		expect(result).toBe(game);
	});

	test('skips stores that have no matching report in the latest DailyReport', () => {
		let game = addStore(createNewGame('convenience', 101), 'store-2');
		game = withLatestReport(
			{
				...game,
				managerDelegations: [delegation({ scope: { kind: 'city', cityId: 'harbor-city' } })]
			},
			[storeReport('store-1', { revenue: 100, grossMargin: 10 })]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.conflictKey)).toEqual(['pricing:store-1']);
	});

	test('Protect Margin produces no proposal when revenue is zero', () => {
		const game = withLatestReport(
			{ ...createNewGame('convenience', 102), managerDelegations: [delegation()] },
			[storeReport('store-1', { revenue: 0, grossMargin: 0 })]
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('Protect Availability produces no proposal when the product is missing from the store', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 103), [product('bottled-water')]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[storeReport('store-1', {}, [productReport('snacks', { stockoutLostDemand: 2 })])]
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('Protect Availability falls back to no proposal when there is no staff-capacity pressure', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 104), [product()]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[storeReport('store-1', {}, [productReport('bottled-water')])]
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('Grow Market Share produces no proposal when pricing is already at the floor', () => {
		const base = createNewGame('convenience', 105);
		const game = withLatestReport(
			{
				...base,
				policy: { ...base.policy, pricing: 'discount' },
				managerDelegations: [delegation({ playbook: 'grow-market-share' })]
			},
			[storeReport('store-1', { marketPosition: 20, stockHealth: 80 })]
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('Stabilize Cash produces no proposal when productReports is empty or the product is missing', () => {
		const emptyReports = withLatestReport(
			{
				...createNewGame('convenience', 106),
				managerDelegations: [delegation({ playbook: 'stabilize-cash' })]
			},
			[storeReport('store-1', {}, [])],
			-1
		);
		const missingProduct = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 107), [product('bottled-water')]),
				managerDelegations: [delegation({ playbook: 'stabilize-cash' })]
			},
			[storeReport('store-1', {}, [productReport('snacks', { unitsSold: 0 })])],
			-1
		);

		expect(applyManagerDelegations(emptyReports).records).toEqual([]);
		expect(applyManagerDelegations(missingProduct).records).toEqual([]);
	});

	test('Prefer Local Supply with a store scope produces no proposal', () => {
		const game = withLatestReport(
			{
				...createTwoIndustryCityGame({ seed: 108, materials: false }),
				cityInventories: [{ cityId: 'industry-city', materials: { 'bottled-water': 20 } }],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					{
						...delegation({ playbook: 'prefer-local-supply' }),
						scope: { kind: 'store', storeId: 'store-1' }
					}
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('Prefer Local Supply produces no proposal when no supply city has compatible materials', () => {
		const game = withLatestReport(
			{
				...createTwoIndustryCityGame({ seed: 109, materials: false }),
				cityInventories: [
					{ cityId: 'industry-city', materials: {} },
					{ cityId: 'breadbasket-basin', materials: {} }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('findBestSupplyCity skips inaccessible city inventories and tiebreaks by world city id', () => {
		const game = withLatestReport(
			{
				...createTwoIndustryCityGame({ seed: 110, materials: false }),
				cityInventories: [
					{ cityId: 'harbor-city', materials: { 'bottled-water': 99 } },
					{ cityId: 'industry-city', materials: { 'bottled-water': 20 } },
					{ cityId: 'breadbasket-basin', materials: { 'bottled-water': 20 } }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.records[0]?.outcome).toBe('applied');
		expect(result.records[0]?.change.kind).toBe('supply-source');
		expect(result.game.retailSupplyAssignments).toContainEqual({
			retailCityId: 'harbor-city',
			supplyCityId: 'industry-city'
		});
	});

	test('findBestSupplyCity ignores non-starting products when collecting material demand', () => {
		const base = createTwoIndustryCityGame({ seed: 112, materials: false });
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) =>
					store.id === 'store-1'
						? {
								...store,
								products: [
									...store.products,
									product('produce' as ProductId, {
										reorderThreshold: 5,
										targetStock: 10
									})
								]
							}
						: store
				),
				cityInventories: [
					{ cityId: 'industry-city', materials: { produce: 20 } },
					{ cityId: 'breadbasket-basin', materials: { produce: 20 } }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('selectAvailabilityProduct sorts by lost demand then product id', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 111), [
					product('bottled-water', { reorderThreshold: 5, targetStock: 10 }),
					product('snacks', { reorderThreshold: 5, targetStock: 10 })
				]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { stockoutLostDemand: 1 }),
					productReport('snacks', { stockoutLostDemand: 5 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records[0]?.change.kind).toBe('inventory-targets');
		const change = result.records[0]?.change;
		expect(change?.kind === 'inventory-targets' && change.productId).toBe('snacks');
	});

	test('selectLowestUnitsSoldProduct sorts by units sold then product id', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 112), [
					product('bottled-water', { reorderThreshold: 10, targetStock: 20 }),
					product('snacks', { reorderThreshold: 10, targetStock: 20 })
				]),
				managerDelegations: [delegation({ playbook: 'stabilize-cash' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 10 }),
					productReport('snacks', { unitsSold: 1 })
				])
			],
			-1
		);

		const result = applyManagerDelegations(game);

		expect(result.records[0]?.change.kind).toBe('inventory-targets');
		const change = result.records[0]?.change;
		expect(change?.kind === 'inventory-targets' && change.productId).toBe('snacks');
	});

	test('setManagerDelegation sorts multiple delegations by managerId', () => {
		let game = addManager(createNewGame('convenience', 113), 'manager-z');
		game = addManager(game, 'manager-a');
		const first = setManagerDelegation(game, delegation({ managerId: 'manager-z' }));
		const updated = setManagerDelegation(first, delegation({ managerId: 'manager-a' }));

		expect(updated.managerDelegations.map((d) => d.managerId)).toEqual(['manager-a', 'manager-z']);
	});

	test('setManagerDelegation accepts a city-scoped delegation', () => {
		const game = createNewGame('convenience', 120);
		const result = setManagerDelegation(
			game,
			delegation({ scope: { kind: 'city', cityId: 'harbor-city' } })
		);
		expect(result.managerDelegations).toHaveLength(1);
		expect(result.managerDelegations[0]?.scope).toEqual({ kind: 'city', cityId: 'harbor-city' });
	});

	test('Protect Availability handles a store report with undefined productReports', () => {
		const game = withLatestReport(
			{
				...createNewGame('convenience', 121),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {
					productReports: undefined as never,
					warnings: [{ code: 'nearStaffCapacity', storeId: 'store-1' }]
				})
			]
		);
		const result = applyManagerDelegations(game);
		// With undefined productReports, selectAvailabilityProduct gets [], returns null
		// Falls through to staffing check with nearStaffCapacity warning
		expect(result.records[0]?.change.kind).toBe('staffing-policy');
	});

	test('Stabilize Cash handles a store report with undefined productReports', () => {
		const game = withLatestReport(
			{
				...createNewGame('convenience', 122),
				managerDelegations: [delegation({ playbook: 'stabilize-cash' })]
			},
			[storeReport('store-1', { productReports: undefined as never })],
			-1
		);
		const result = applyManagerDelegations(game);
		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('selectAvailabilityProduct handles products with undefined demand fields', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 123), [
					product('bottled-water', { reorderThreshold: 5, targetStock: 10 }),
					product('snacks', { reorderThreshold: 5, targetStock: 10 })
				]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					{ productId: 'bottled-water' } as DailyProductReport,
					// HPA-502: sellable demand 3/day → cap 21 above target 10.
					{ productId: 'snacks', unitsSold: 2, stockoutLostDemand: 1 } as DailyProductReport
				])
			]
		);
		const result = applyManagerDelegations(game);
		// bottled-water has undefined stockoutLostDemand (treated as 0 via ?? 0)
		// snacks has stockoutLostDemand=1, so it's selected
		expect(result.records[0]?.change.kind).toBe('inventory-targets');
		const change = result.records[0]?.change;
		expect(change?.kind === 'inventory-targets' && change.productId).toBe('snacks');
	});

	test('Protect Availability handles a store report with undefined warnings', () => {
		const game = withLatestReport(
			{
				...withProducts(createNewGame('convenience', 124), [product()]),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[storeReport('store-1', { warnings: undefined as never }, [productReport('bottled-water')])]
		);
		const result = applyManagerDelegations(game);
		// With undefined warnings, hasNearStaffCapacity returns false (via ?. and ?? false)
		// And no availability pressure (stockoutLostDemand=0, demandMissed=0)
		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	test('findBestSupplyCity returns null when all starting products lack production materials', () => {
		const base = createNewGame('boutique', 130);
		// Boutique starting products: apparel, home-goods, gifts, fashion-accessories
		// Only 'gifts' has a productionMaterialId. Remove it so all remaining have null.
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: store.products.filter((p) => p.productId !== 'gifts')
				})),
				cityInventories: [
					{ cityId: 'industry-city', materials: { gifts: 20 } },
					{ cityId: 'breadbasket-basin', materials: {} }
				],
				retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: null }],
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'prefer-local-supply'
					})
				]
			},
			[],
			0
		);
		const result = applyManagerDelegations(game);
		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});
});

describe('protect-availability inventory growth (HPA-502)', () => {
	// HPA-502 step 1: a staff-limited store with full shelves loses demand to
	// sales capacity, not to empty shelves (`stockoutLostDemand = 0`), so more
	// inventory can never solve it and must not receive an inventory proposal.
	// RED by design against current code: `hasAvailabilityPressure` treats any
	// `demandMissed > 0` as availability pressure (managerDelegation.ts:368).
	test('capacity-lost demand with full shelves receives no inventory proposal', () => {
		const base = createNewGame('convenience', 140);
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water', { lots: [{ receivedDay: 1, quantity: 20 }] })]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 10, demandMissed: 25, stockoutLostDemand: 0 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.filter((record) => record.change.kind === 'inventory-targets')).toEqual(
			[]
		);
		const after = result.game.stores[0]!.products[0]!;
		expect(after.targetStock).toBe(20);
		expect(after.reorderThreshold).toBe(10);
	});

	// HPA-502 step 1: sustained availability pressure must not compound
	// targetStock/reorderThreshold beyond a 7-day bound of sellable demand
	// (`unitsSold + stockoutLostDemand`). RED by design: the protect-availability
	// playbook grows both by max(value + 1, ceil(value * 1.1)) on every pressured
	// day (managerDelegation.ts:376), so 30 pressured days compound 20 -> 419.
	test('sustained availability pressure bounds inventory targets to 7-day sellable demand', () => {
		const base = createNewGame('convenience', 141);
		let game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water')]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 10, demandMissed: 2, stockoutLostDemand: 2 })
				])
			]
		);

		for (let iteration = 0; iteration < 30; iteration += 1) {
			game = applyManagerDelegations(game).game;
		}

		const bound = 7 * (10 + 2);
		const after = game.stores[0]!.products[0]!;
		expect(after.targetStock).toBeLessThanOrEqual(bound);
		expect(after.reorderThreshold).toBeLessThanOrEqual(bound);
	});

	// HPA-502 step 1 regression (passing): city-scoped delegation must keep
	// covering stores opened after the delegation was created, matching the
	// balance-harness bot's city scope (tests/balance/bots.ts).
	test('city-scoped protect-availability covers stores opened later', () => {
		let game = addStore(createNewGame('convenience', 142), 'store-2');
		game = {
			...game,
			stores: game.stores.map((store) => ({
				...store,
				products: [product('bottled-water')]
			}))
		};
		game = withLatestReport(
			{
				...game,
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'protect-availability',
						authority: authority({ pricing: false, staffing: false, supply: false })
					})
				]
			},
			[
				storeReport('store-1', {}, [productReport('bottled-water', { stockoutLostDemand: 3 })]),
				// HPA-502: sellable demand 3/day → cap 21, so both stores grow one
				// step to 21 — later stores covered and bounded per store.
				storeReport('store-2', {}, [
					productReport('bottled-water', { unitsSold: 2, stockoutLostDemand: 1 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.conflictKey)).toEqual([
			'inventory:store-1:bottled-water',
			'inventory:store-2:bottled-water'
		]);
		expect(result.records.every((record) => record.outcome === 'applied')).toBe(true);
		for (const store of result.game.stores) {
			expect(store.products[0]!.targetStock).toBeGreaterThan(20);
			expect(store.products[0]!.targetStock).toBeLessThanOrEqual(21);
		}
	});

	// HPA-502 rule: a true stockout (empty shelves, `stockoutLostDemand > 0`)
	// still earns a proposal — bounded by 7 × sellable demand, threshold ≤ target.
	test('a true stockout on empty shelves receives a bounded proposal', () => {
		const base = createNewGame('convenience', 143);
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water', { lots: [{ receivedDay: 1, quantity: 0 }] })]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 4, stockoutLostDemand: 5 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.change.kind)).toEqual(['inventory-targets']);
		expect(result.records[0]?.outcome).toBe('applied');
		const after = result.game.stores[0]!.products[0]!;
		expect(after.targetStock).toBeLessThanOrEqual(7 * (4 + 5));
		expect(after.targetStock).toBeGreaterThan(20);
		expect(after.reorderThreshold).toBeLessThanOrEqual(after.targetStock);
	});

	// HPA-502 rule: 90 pressured days must converge on the demand bound and stay
	// there — no compounding, no oscillation, and once converged the pressured
	// day produces no proposal at all (idempotent).
	test('90 days of sustained pressure converge on the bound and stay put', () => {
		const base = createNewGame('convenience', 144);
		let game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water')]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 10, demandMissed: 2, stockoutLostDemand: 2 })
				])
			]
		);

		for (let iteration = 0; iteration < 90; iteration += 1) {
			game = applyManagerDelegations(game).game;
		}

		const bound = 7 * (10 + 2);
		const after = game.stores[0]!.products[0]!;
		expect(after.targetStock).toBeLessThanOrEqual(bound);
		expect(after.reorderThreshold).toBeLessThanOrEqual(bound);
		expect(after.targetStock).toBeGreaterThan(20);

		const converged = applyManagerDelegations(game);
		expect(converged.records).toEqual([]);
		expect(converged.game.stores[0]!.products[0]!.targetStock).toBe(after.targetStock);
		expect(converged.game.stores[0]!.products[0]!.reorderThreshold).toBe(after.reorderThreshold);
	});

	// HPA-502 rule: a legacy-inflated target above the bound holds — growth is
	// bounded, never shrunk, and no proposal/record is produced.
	test('a legacy-inflated target above the bound holds instead of growing or shrinking', () => {
		const base = createNewGame('convenience', 145);
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water', { reorderThreshold: 100, targetStock: 500 })]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 10, demandMissed: 40, stockoutLostDemand: 2 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game.stores[0]!.products[0]!.targetStock).toBe(500);
		expect(result.game.stores[0]!.products[0]!.reorderThreshold).toBe(100);
	});

	// HPA-502 rule: short report history averages the available days (2 here).
	test('short report history bounds using the available days', () => {
		const base = createNewGame('convenience', 146);
		const latest = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water')]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 6, stockoutLostDemand: 2 })
				])
			]
		);
		const game = {
			...latest,
			reports: [
				{
					day: base.day - 2,
					operatingCashFlow: 100,
					storeReports: [
						storeReport('store-1', {}, [
							productReport('bottled-water', { unitsSold: 4, stockoutLostDemand: 2 })
						])
					]
				} as DailyReport,
				...latest.reports
			]
		};

		const result = applyManagerDelegations(game);

		// avg sellable (6 + 8) / 2 = 7 → cap 49 above the default target 20.
		expect(result.records[0]?.outcome).toBe('applied');
		const after = result.game.stores[0]!.products[0]!;
		expect(after.targetStock).toBeLessThanOrEqual(49);
		expect(after.targetStock).toBeGreaterThan(20);
	});

	// HPA-502 rule: with no reports at all there is no proposal and no change.
	test('a game with no reports receives no proposal', () => {
		const game = {
			...createNewGame('convenience', 147),
			managerDelegations: [delegation({ playbook: 'protect-availability' })]
		};

		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		expect(result.game).toBe(game);
	});

	// HPA-502 review: a pressured product that has already converged on its
	// demand bound must not stall the playbook — the next pressured product
	// still earns its bounded proposal.
	test('a converged top-pressure product yields to the next pressured product', () => {
		const base = createNewGame('convenience', 148);
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [
						// Sellable 9/day → cap 63; targets already converged there.
						product('bottled-water', { reorderThreshold: 63, targetStock: 63 }),
						product('snacks')
					]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', {}, [
					productReport('bottled-water', { unitsSold: 4, stockoutLostDemand: 5 }),
					// Sellable 3/day → cap 21 above the default target 20.
					productReport('snacks', { stockoutLostDemand: 3 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.change.kind)).toEqual(['inventory-targets']);
		const change = result.records[0]?.change;
		expect(change?.kind === 'inventory-targets' && change.productId).toBe('snacks');
	});

	// HPA-502 review: when every pressured product is capped, the playbook
	// still reaches the nearStaffCapacity staffing fallback.
	test('capped products do not block the nearStaffCapacity staffing fallback', () => {
		const base = createNewGame('convenience', 149);
		const game = withLatestReport(
			{
				...base,
				stores: base.stores.map((store) => ({
					...store,
					products: [product('bottled-water', { reorderThreshold: 63, targetStock: 63 })]
				})),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[
				storeReport('store-1', { warnings: [{ code: 'nearStaffCapacity', storeId: 'store-1' }] }, [
					productReport('bottled-water', { unitsSold: 4, stockoutLostDemand: 5 })
				])
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.change.kind)).toEqual(['staffing-policy']);
	});
});

// HPA-1199 UAT #3: protect-availability compares the EFFECTIVE (policy-scaled,
// rounded) target from getEffectiveStockLevels against the seven-day
// sellable-demand cap, and clamps the proposed stored Par base so its ROUNDED
// effective target cannot exceed the cap — never shrinking a stored value and
// never touching another manager playbook.
describe('protect-availability effective-cap alignment (HPA-1199 UAT #3)', () => {
	// Sellable 3/day → cap 21 in every scenario below unless noted.
	const cap21Report = (storeOverrides: Partial<DailyStoreReport> = {}) =>
		storeReport('store-1', storeOverrides, [
			productReport('bottled-water', { unitsSold: 2, stockoutLostDemand: 1 })
		]);
	const leanGame = (seed: number, stored: Partial<StoreProduct> = {}) =>
		withLatestReport(
			{
				...withProducts(createNewGame('convenience', seed), [product('bottled-water', stored)]),
				policy: { ...createNewGame('convenience', seed).policy, inventory: 'lean' },
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[cap21Report()]
		);
	const generousGame = (seed: number, stored: Partial<StoreProduct> = {}) =>
		withLatestReport(
			{
				...withProducts(createNewGame('convenience', seed), [product('bottled-water', stored)]),
				policy: { ...createNewGame('convenience', seed).policy, inventory: 'generous' },
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[cap21Report()]
		);

	// The bug: the stored base (20) sits below the cap (21), so the old code
	// grew it to 22 — but the deep effective target of 20 is already 25, above
	// the cap, and 22 would read back as 28. The effective comparison must
	// block the proposal entirely.
	test('deep policy blocks the proposal when the effective target already exceeds the cap', () => {
		const result = applyManagerDelegations(generousGame(150));

		expect(result.records).toEqual([]);
		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(20);
		expect(stored.reorderThreshold).toBe(10);
	});

	// Deep growth clamp: stored 16 reads back as effective 20 (< cap 21), so a
	// proposal is built — but only up to the greatest base whose ROUNDED
	// effective target fits: round(17 × 1.25) = 21 = cap, round(18 × 1.25) = 23
	// > cap. The one-step growth (16 → 18) clamps to 17.
	test('deep policy clamps the proposed base to the greatest cap-safe integer', () => {
		const result = applyManagerDelegations(
			generousGame(151, { reorderThreshold: 8, targetStock: 16 })
		);

		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(17);
		expect(stored.reorderThreshold).toBe(9);
		const record = lastRecord(result.game);
		expect(record.outcome).toBe('applied');
		expect(record.change).toMatchObject({
			applied: { reorderThreshold: 9, targetStock: 17 }
		});
	});

	// Lean growth: the stored base 20 reads back as effective 15, well under
	// cap 21, so the one-step growth keeps the STORED bound (22, whose lean
	// effective 17 fits) rather than the old raw-cap clamp (21).
	test('lean policy grows the stored base past the raw cap within the effective bound', () => {
		const result = applyManagerDelegations(leanGame(152));

		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(22);
		expect(stored.reorderThreshold).toBe(11);
		const record = lastRecord(result.game);
		expect(record.outcome).toBe('applied');
		expect(record.change).toMatchObject({
			applied: { reorderThreshold: 11, targetStock: 22 }
		});
	});

	// Lean convergence: sustained pressure stops at the greatest cap-safe base
	// (28: round(28 × 0.75) = 21 = cap; round(29 × 0.75) = 22 > cap) instead of
	// the raw cap.
	test('lean policy converges growth at the greatest cap-safe base', () => {
		const result = applyManagerDelegations(
			leanGame(153, { reorderThreshold: 12, targetStock: 25 })
		);

		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(28);
		expect(stored.reorderThreshold).toBe(14);
		const record = lastRecord(result.game);
		expect(record.outcome).toBe('applied');
		expect(record.change).toMatchObject({
			applied: { reorderThreshold: 14, targetStock: 28 }
		});
	});

	// Exact-cap no-op: stored 28 reads back as lean effective 21 = cap 21 —
	// already at the cap, so no proposal and no record.
	test('an effective target exactly at the cap makes no proposal', () => {
		const game = leanGame(154, { reorderThreshold: 14, targetStock: 28 });
		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(28);
		expect(stored.reorderThreshold).toBe(14);
	});

	// An effective target above the cap (lean reads 375 from stored 500 against
	// cap 84) also holds: growth is bounded, never shrunk, no record.
	test('a lean-inflated effective target above the cap holds without shrinking', () => {
		const game = leanGame(155, { reorderThreshold: 100, targetStock: 500 });
		const result = applyManagerDelegations(game);

		expect(result.records).toEqual([]);
		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(500);
		expect(stored.reorderThreshold).toBe(100);
	});

	// Per-store scoping: the city sets generous, store-1 overrides lean; the
	// city-scoped delegation resolves each store's effective policy at the
	// store — store-1 grows one step, store-2 (generous effective 25 ≥ cap 21)
	// is blocked.
	test('a store-scoped lean override scopes the effective comparison per store', () => {
		let game = addStore(createNewGame('convenience', 156), 'store-2');
		game = {
			...game,
			stores: game.stores.map((store) => ({
				...store,
				products: [product('bottled-water')]
			}))
		};
		game = setPolicyOverride(
			game,
			{ kind: 'city', cityId: 'harbor-city' },
			{
				inventory: 'generous'
			}
		);
		game = setPolicyOverride(
			game,
			{ kind: 'store', storeId: 'store-1' },
			{
				inventory: 'lean'
			}
		);
		game = withLatestReport(
			{
				...game,
				managerDelegations: [
					delegation({
						scope: { kind: 'city', cityId: 'harbor-city' },
						playbook: 'protect-availability',
						authority: authority({ pricing: false, staffing: false, supply: false })
					})
				]
			},
			[
				cap21Report(),
				{
					...cap21Report(),
					storeId: 'store-2'
				}
			]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.conflictKey)).toEqual([
			'inventory:store-1:bottled-water'
		]);
		const store1 = result.game.stores.find((store) => store.id === 'store-1')!.products[0]!;
		const store2 = result.game.stores.find((store) => store.id === 'store-2')!.products[0]!;
		expect(store1.targetStock).toBe(22);
		expect(store1.reorderThreshold).toBe(11);
		expect(store2.targetStock).toBe(20);
		expect(store2.reorderThreshold).toBe(10);
	});

	// Player-edited stored base: the comparison and the growth step both run
	// from the edited Par base, never the founding defaults.
	test('player-edited stored base drives the comparison and the growth step', () => {
		const raised = updateStoreProduct(leanGame(157), 'store-1', 'bottled-water', {
			reorderThreshold: 15,
			targetStock: 30
		});
		// Edited base 30 reads back as lean effective round(22.5) = 23 ≥ cap 21:
		// the player's headroom is respected, no proposal.
		const raisedResult = applyManagerDelegations(raised);
		expect(raisedResult.records).toEqual([]);
		expect(raisedResult.game.stores[0]!.products[0]!.targetStock).toBe(30);

		const lowered = updateStoreProduct(leanGame(157), 'store-1', 'bottled-water', {
			reorderThreshold: 6,
			targetStock: 12
		});
		// Edited base 12 reads back as lean effective 9 < cap 21: growth starts
		// from the edited base (12 → 14, 6 → 7), not the founding defaults.
		const loweredResult = applyManagerDelegations(lowered);
		const stored = loweredResult.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(14);
		expect(stored.reorderThreshold).toBe(7);
		expect(lastRecord(loweredResult.game).outcome).toBe('applied');
	});

	// Manager authority and evidence are unchanged: a lean proposal that the
	// cap comparison would build still records out-of-authority with no write.
	test('disabled inventory authority still records out-of-authority evidence', () => {
		const game = withLatestReport(
			{
				...leanGame(158),
				managerDelegations: [
					delegation({
						playbook: 'protect-availability',
						authority: authority({ inventory: false })
					})
				]
			},
			[cap21Report()]
		);

		const result = applyManagerDelegations(game);

		const record = lastRecord(result.game);
		expect(record.outcome).toBe('out-of-authority');
		expect(record.reason).toBe('authority-disabled');
		expect(record.change.applied).toBeNull();
		expect(result.game.stores[0]!.products[0]!.targetStock).toBe(20);
	});

	// The staffing fallback stays reachable when the effective target meets the
	// cap — the product loop skips without stalling the playbook.
	test('an effective target at the cap still falls through to the staffing fallback', () => {
		const game = withLatestReport(
			{
				...leanGame(159, { reorderThreshold: 14, targetStock: 28 }),
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[cap21Report({ warnings: [{ code: 'nearStaffCapacity', storeId: 'store-1' }] })]
		);

		const result = applyManagerDelegations(game);

		expect(result.records.map((record) => record.change.kind)).toEqual(['staffing-policy']);
	});
});

describe('protect-availability writable bounds at extreme caps (HPA-1199 fix round 1)', () => {
	// One report with sellable s/day → cap = ceil(7 × s).
	const sellableReport = (sellable: number) =>
		storeReport('store-1', {}, [productReport('bottled-water', { stockoutLostDemand: sellable })]);
	const capGame = (
		inventory: GameState['policy']['inventory'],
		seed: number,
		stored: Partial<StoreProduct>,
		sellable: number
	) =>
		withLatestReport(
			{
				...withProducts(createNewGame('convenience', seed), [product('bottled-water', stored)]),
				policy: { ...createNewGame('convenience', seed).policy, inventory },
				managerDelegations: [delegation({ playbook: 'protect-availability' })]
			},
			[sellableReport(sellable)]
		);

	// Review finding: with cap 9_100_000_000_000_000 above the FIFO ceiling,
	// the generous (deep) effective target of stored 7.5e15/8e15 reads at the
	// ceiling (≤ cap), so a proposal is built — but the old rounded-product
	// inverse limited the proposal to 7_280_000_000_000_000, SHRINKING both
	// stored values. The clamp must hold the proposal at the increase step.
	test('deep policy never shrinks stored bases when the cap sits above the FIFO ceiling', () => {
		const result = applyManagerDelegations(
			capGame(
				'generous',
				160,
				{ reorderThreshold: 7_500_000_000_000_000, targetStock: 8_000_000_000_000_000 },
				1_300_000_000_000_000
			)
		);

		const record = lastRecord(result.game);
		expect(record.outcome).toBe('applied');
		expect(record.change).toMatchObject({
			proposed: {
				reorderThreshold: 8_250_000_000_000_001,
				targetStock: 8_800_000_000_000_001
			},
			applied: {
				reorderThreshold: 8_250_000_000_000_001,
				targetStock: 8_800_000_000_000_001
			}
		});
		const stored = result.game.stores[0]!.products[0]!;
		// No shrink of either stored value.
		expect(stored.reorderThreshold).toBeGreaterThanOrEqual(7_500_000_000_000_000);
		expect(stored.targetStock).toBeGreaterThanOrEqual(8_000_000_000_000_000);
		// The written base still reads at or below the cap.
		expect(getEffectiveStockLevels(stored, 'generous').targetStock).toBeLessThanOrEqual(
			9_100_000_000_000_000
		);
	});

	// Review finding: at a FIFO-ceiling-range cap the old inverse returned
	// MAX_SAFE_INTEGER for lean — a target updateStoreProduct refuses — so the
	// manager recorded an applied threshold increase while the target stayed
	// unchanged. The proposal must be the exact greatest WRITABLE base.
	test('a lean proposal at a ceiling-range cap writes the greatest writable target', () => {
		const result = applyManagerDelegations(
			capGame(
				'lean',
				161,
				{ reorderThreshold: 10, targetStock: 9_000_000_000_000_000 },
				1_300_000_000_000_000
			)
		);

		const record = lastRecord(result.game);
		expect(record.outcome).toBe('applied');
		expect(record.change).toMatchObject({
			proposed: {
				reorderThreshold: 11,
				targetStock: Number.MAX_SAFE_INTEGER - 1
			},
			applied: {
				reorderThreshold: 11,
				targetStock: Number.MAX_SAFE_INTEGER - 1
			}
		});
		const stored = result.game.stores[0]!.products[0]!;
		expect(stored.targetStock).toBe(Number.MAX_SAFE_INTEGER - 1);
		expect(stored.targetStock).toBeGreaterThan(9_000_000_000_000_000);
	});

	// The codec accepts fractional thresholds (never fractional targets, never
	// a threshold above its target): a fractional threshold near its target
	// must yield a codec-valid proposed and applied pair. increaseStockValue
	// keeps the fraction here (value + 1 dominates), so the applied pair really
	// carries a fractional threshold under an integer target.
	test('a fractional stored threshold near its target yields a codec-valid pair', () => {
		const result = applyManagerDelegations(
			capGame('lean', 162, { reorderThreshold: 4.4, targetStock: 5 }, 3)
		);

		const record = lastRecord(result.game);
		expect(record.outcome).toBe('applied');
		expect(record.change).toMatchObject({
			proposed: { reorderThreshold: 5.4, targetStock: 6 },
			applied: { reorderThreshold: 5.4, targetStock: 6 }
		});
		const stored = result.game.stores[0]!.products[0]!;
		expect(Number.isInteger(stored.targetStock)).toBe(true);
		expect(stored.targetStock).toBeGreaterThanOrEqual(Math.ceil(stored.reorderThreshold));
		expect(stored.reorderThreshold).toBeGreaterThanOrEqual(4.4);
	});
});
