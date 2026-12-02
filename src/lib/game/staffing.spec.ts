import { describe, expect, test } from 'vitest';
import { createRng } from './rng';
import { createEmptyFinanceState } from './finance';
import { createInitialEventRuntime } from './eventSelection';
import { initializeStoreProducts } from './stock';
import { STARTER_STORE_CAP, createInitialWorldProgress } from './world';
import { upgradeStore } from './state';
import {
	assignStaffToStore,
	calculateMonthlyPayroll,
	generateHiringCandidates,
	generateStarterStaffForStore,
	getAssignedStaff,
	getDuplicateHireOrdinals,
	getStaffingRequirement,
	getStaffingShortageWarnings,
	hireCandidate,
	isPayrollDay,
	promoteStaff,
	releaseStaff,
	summarizeStoreStaffing,
	unassignStaff
} from './staffing';
import type { GameState, HiringCandidate, StaffMember, Store } from './types';

describe('staffing rules', () => {
	test('returns staffing requirements by archetype', () => {
		expect.assertions(4);

		// Founding breadth 2 (HPA-502 Step 4 round 2) adds one milestone general
		// to every archetype's base requirement at level 1; the grocery base
		// goes 3 → 2 generals so breadth-2 does not add a founding general
		// (requirement net-zero vs HEAD — the replay windows were still short
		// after the demand lever).
		expect(getStaffingRequirement('convenience')).toEqual({ manager: 1, general: 2 });
		expect(getStaffingRequirement('boutique')).toEqual({ manager: 1, general: 3 });
		expect(getStaffingRequirement('electronics')).toEqual({ manager: 1, general: 3 });
		expect(getStaffingRequirement('grocery')).toEqual({ manager: 1, general: 3 });
	});

	test('generates assigned starter staff for a store archetype requirement', () => {
		expect.assertions(7);
		const staff = generateStarterStaffForStore({
			storeId: 'store-1',
			archetypeId: 'grocery',
			day: 7,
			rng: createRng(123)
		});

		expect(staff).toHaveLength(4);
		expect(staff.map((member) => member.id)).toEqual([
			'staff-store-1-manager-1',
			'staff-store-1-general-1',
			'staff-store-1-general-2',
			'staff-store-1-general-3'
		]);
		expect(staff.filter((member) => member.role === 'manager')).toHaveLength(1);
		expect(staff.filter((member) => member.role === 'general')).toHaveLength(3);
		expect(staff.every((member) => member.assignedStoreId === 'store-1')).toBe(true);
		expect(staff.every((member) => member.hiredOnDay === 7)).toBe(true);
		expect(staff.every((member) => member.monthlySalary > 0)).toBe(true);
	});

	test('generates deterministic varied hiring candidates', () => {
		expect.assertions(5);
		const first = generateHiringCandidates({ count: 5, day: 3, rng: createRng(2026) });
		const second = generateHiringCandidates({ count: 5, day: 3, rng: createRng(2026) });

		expect(first).toEqual(second);
		expect(first).toHaveLength(5);
		expect(first.map((candidate) => candidate.role)).toEqual([
			'manager',
			'general',
			'general',
			'manager',
			'general'
		]);
		expect(new Set(first.map((candidate) => candidate.name)).size).toBeGreaterThan(1);
		expect(first.map((candidate) => candidate.id)).toEqual([
			'candidate-3-1',
			'candidate-3-2',
			'candidate-3-3',
			'candidate-3-4',
			'candidate-3-5'
		]);
	});

	describe('hiring candidate name deduplication', () => {
		// HPA-1199 task 13: the legacy market consumed exactly five draws per
		// candidate (first name, last name, salary variance, skill, morale).
		// Both parity tests pin that contract: rngState after the call must
		// equal a bare 25-draw advance of the same seed, so duplicate-name
		// resolution can never spend extra RNG.
		function rngStateAfterDraws(seed: number, draws: number): number {
			const probe = createRng(seed);

			for (let index = 0; index < draws; index += 1) {
				probe.next();
			}

			return probe.getState();
		}

		test('keeps the original draw contract for a collision-free market', () => {
			expect.assertions(2);
			const rng = createRng(2026);

			const candidates = generateHiringCandidates({ count: 5, day: 3, rng });

			expect(candidates).toEqual([
				{
					id: 'candidate-3-1',
					name: 'Avery Patel',
					role: 'manager',
					monthlySalary: 4606,
					skill: 59,
					morale: 52
				},
				{
					id: 'candidate-3-2',
					name: 'Drew Rivera',
					role: 'general',
					monthlySalary: 2937,
					skill: 68,
					morale: 62
				},
				{
					id: 'candidate-3-3',
					name: 'Emery Rivera',
					role: 'general',
					monthlySalary: 3088,
					skill: 51,
					morale: 58
				},
				{
					id: 'candidate-3-4',
					name: 'Jordan Chen',
					role: 'manager',
					monthlySalary: 4337,
					skill: 55,
					morale: 62
				},
				{
					id: 'candidate-3-5',
					name: 'Quinn Diaz',
					role: 'general',
					monthlySalary: 2948,
					skill: 80,
					morale: 68
				}
			]);
			expect(rng.getState()).toBe(rngStateAfterDraws(2026, 25));
		});

		test('rejects requests beyond the unique name-grid capacity instead of looping forever', () => {
			expect.assertions(1);

			expect(() => generateHiringCandidates({ count: 101, day: 3, rng: createRng(2026) })).toThrow(
				RangeError
			);
		});

		test('resolves duplicate names deterministically with zero extra draws', () => {
			expect.assertions(4);
			const rng = createRng(9);

			const candidates = generateHiringCandidates({ count: 5, day: 8, rng });

			// Seed 9 draws "Harper Singh" twice (candidates 4 and 5); dedup
			// steps the name grid deterministically, renaming only candidate 5.
			expect(candidates.map((candidate) => candidate.name)).toEqual([
				'Avery Brooks',
				'Jordan Kim',
				'Morgan Chen',
				'Harper Singh',
				'Harper Walker'
			]);
			// Every attribute other than the duplicated name keeps its original draw.
			expect(
				candidates.map(({ id, role, monthlySalary, skill, morale }) => ({
					id,
					role,
					monthlySalary,
					skill,
					morale
				}))
			).toEqual([
				{ id: 'candidate-8-1', role: 'manager', monthlySalary: 4671, skill: 45, morale: 75 },
				{ id: 'candidate-8-2', role: 'general', monthlySalary: 3078, skill: 58, morale: 74 },
				{ id: 'candidate-8-3', role: 'general', monthlySalary: 2856, skill: 55, morale: 61 },
				{ id: 'candidate-8-4', role: 'manager', monthlySalary: 5161, skill: 64, morale: 75 },
				{ id: 'candidate-8-5', role: 'general', monthlySalary: 2762, skill: 76, morale: 54 }
			]);
			// Dedup spends no RNG: state equals a bare 25-draw advance of seed 9.
			expect(rng.getState()).toBe(rngStateAfterDraws(9, 25));
			// Identical seeds produce identical deduped markets.
			expect(generateHiringCandidates({ count: 5, day: 8, rng: createRng(9) })).toEqual(candidates);
		});
	});

	test('summarizes store staffing for an understaffed game', () => {
		expect.assertions(6);
		const store = createStore({ id: 'store-1', archetypeId: 'grocery', staffMorale: 62 });
		const staff = [
			createStaff({
				id: 'staff-1',
				role: 'manager',
				assignedStoreId: store.id,
				skill: 70,
				morale: 80
			}),
			createStaff({
				id: 'staff-2',
				role: 'general',
				assignedStoreId: store.id,
				skill: 50,
				morale: 60
			}),
			createStaff({ id: 'staff-3', role: 'general', assignedStoreId: null, skill: 90, morale: 20 })
		];

		const summary = summarizeStoreStaffing({ staff }, store);

		expect(summary.requirement).toEqual({ manager: 1, general: 3 });
		expect(summary.assigned).toEqual({ manager: 1, general: 1 });
		expect(summary.shortage).toEqual({ manager: 0, general: 2 });
		expect(summary.coverage).toBe(50);
		expect(summary.averageSkill).toBe(60);
		expect(summary.averageMorale).toBe(70);
	});

	test('summarizes fallback averages when no staff are assigned', () => {
		expect.assertions(4);
		const store = createStore({ id: 'store-1', archetypeId: 'convenience', staffMorale: 62 });
		const summary = summarizeStoreStaffing({ staff: [] }, store);

		expect(summary.assigned).toEqual({ manager: 0, general: 0 });
		expect(summary.coverage).toBe(0);
		expect(summary.averageSkill).toBe(50);
		expect(summary.averageMorale).toBe(62);
	});

	test('caps coverage by required role when one role is overstaffed', () => {
		expect.assertions(4);
		const store = createStore({ id: 'store-1', archetypeId: 'boutique' });
		const staff = [
			createStaff({ id: 'staff-1', role: 'manager', assignedStoreId: store.id }),
			createStaff({ id: 'staff-2', role: 'manager', assignedStoreId: store.id }),
			createStaff({ id: 'staff-3', role: 'manager', assignedStoreId: store.id })
		];

		const summary = summarizeStoreStaffing({ staff }, store);

		expect(summary.requirement).toEqual({ manager: 1, general: 3 });
		expect(summary.assigned).toEqual({ manager: 3, general: 0 });
		expect(summary.shortage).toEqual({ manager: 0, general: 3 });
		expect(summary.coverage).toBe(25);
	});

	test('auto-assigns the hire to the first store with a shortage in the hired role', () => {
		expect.assertions(8);
		const game = createGame({
			hiringCandidates: [
				{
					id: 'candidate-4-1',
					name: 'Avery Chen',
					role: 'general',
					monthlySalary: 2_900,
					skill: 64,
					morale: 71
				}
			]
		});

		const hired = hireCandidate(game, 'candidate-4-1');

		expect(hired).not.toBe(game);
		expect(hired.staff).toHaveLength(1);
		expect(hired.staff[0]?.id).toBe('staff-candidate-4-1');
		// HPA-1199 task 12: the fixture's only store needs 1 mgr + 2 gen and has
		// none assigned, so the general hire lands there without a second
		// assignment command and without depending on any UI selection.
		expect(hired.staff[0]?.assignedStoreId).toBe('store-1');
		expect(hired.staff[0]?.hiredOnDay).toBe(game.day);
		expect(hired.hiringCandidates).toHaveLength(0);
		expect(game.staff).toHaveLength(0);
		expect(game.hiringCandidates).toHaveLength(1);
	});

	test('keeps the hire unassigned when no store is short the hired role', () => {
		expect.assertions(2);
		const game = createGame({
			staff: [
				createStaff({ id: 'staff-1', role: 'manager' }),
				createStaff({ id: 'staff-2', role: 'general' }),
				createStaff({ id: 'staff-3', role: 'general' })
			],
			hiringCandidates: [
				{
					id: 'candidate-9-1',
					name: 'Quinn Brooks',
					role: 'general',
					monthlySalary: 2_700,
					skill: 55,
					morale: 60
				}
			]
		});

		const hired = hireCandidate(game, 'candidate-9-1');

		expect(hired).not.toBe(game);
		// The game already has three staffers, so index 0 is not the hire —
		// locate the new member by its stable candidate-derived id.
		expect(
			hired.staff.find((member) => member.id === 'staff-candidate-9-1')?.assignedStoreId
		).toBeNull();
	});

	test('does not auto-assign when only another role is short', () => {
		expect.assertions(1);
		const game = createGame({
			staff: [
				createStaff({ id: 'staff-2', role: 'general' }),
				createStaff({ id: 'staff-3', role: 'general' })
			],
			hiringCandidates: [
				{
					id: 'candidate-9-1',
					name: 'Quinn Brooks',
					role: 'general',
					monthlySalary: 2_700,
					skill: 55,
					morale: 60
				}
			]
		});

		// store-1 is short its manager, not generals — a general hire stays idle
		// (found by id: the fixture's pre-existing staffers occupy index 0).
		expect(
			hireCandidate(game, 'candidate-9-1').staff.find(
				(member) => member.id === 'staff-candidate-9-1'
			)?.assignedStoreId
		).toBeNull();
	});

	test('walks game.stores order instead of the largest shortage', () => {
		expect.assertions(1);
		const game = createGame({
			stores: [
				createStore({ id: 'store-2', archetypeId: 'convenience' }),
				createStore({ id: 'store-1', archetypeId: 'boutique' })
			],
			hiringCandidates: [
				{
					id: 'candidate-9-1',
					name: 'Quinn Brooks',
					role: 'general',
					monthlySalary: 2_700,
					skill: 55,
					morale: 60
				}
			]
		});

		// Both stores are empty; the boutique's shortage is larger (3 vs 2) but
		// game.stores order puts store-2 first.
		expect(hireCandidate(game, 'candidate-9-1').staff[0]?.assignedStoreId).toBe('store-2');
	});

	test('returns the same game when hiring an unknown candidate', () => {
		expect.assertions(1);
		const game = createGame();

		expect(hireCandidate(game, 'missing')).toBe(game);
	});

	test('assigns transfers and unassigns staff immutably', () => {
		expect.assertions(12);
		const game = createGame({
			stores: [
				createStore({ id: 'store-1', archetypeId: 'convenience' }),
				createStore({ id: 'store-2', archetypeId: 'boutique' })
			],
			staff: [createStaff({ id: 'staff-1', assignedStoreId: null })]
		});

		const assigned = assignStaffToStore(game, 'staff-1', 'store-1');
		const transferred = assignStaffToStore(assigned, 'staff-1', 'store-2');
		const unassigned = unassignStaff(transferred, 'staff-1');

		expect(assigned).not.toBe(game);
		expect(assigned.staff[0]?.assignedStoreId).toBe('store-1');
		expect(game.staff[0]?.assignedStoreId).toBeNull();
		expect(transferred).not.toBe(assigned);
		expect(transferred.staff[0]?.assignedStoreId).toBe('store-2');
		expect(unassigned).not.toBe(transferred);
		expect(unassigned.staff[0]?.assignedStoreId).toBeNull();
		expect(assignStaffToStore(game, 'missing', 'store-1')).toBe(game);
		expect(assignStaffToStore(game, 'staff-1', 'missing')).toBe(game);
		expect(unassignStaff(game, 'missing')).toBe(game);
		expect(assigned.staff).not.toBe(game.staff);
		expect(assigned.stores).toBe(game.stores);
	});

	test('releases idle staff so their salary leaves payroll and drops their delegation', () => {
		expect.assertions(7);
		const game = createGame({
			stores: [createStore({ id: 'store-1', archetypeId: 'convenience' })],
			staff: [
				createStaff({ id: 'staff-1', assignedStoreId: null, monthlySalary: 2_000 }),
				createStaff({ id: 'staff-2', assignedStoreId: 'store-1', monthlySalary: 3_000 })
			],
			managerDelegations: [
				{
					managerId: 'staff-1',
					scope: { kind: 'store', storeId: 'store-1' },
					playbook: 'protect-margin',
					authority: { pricing: true, inventory: false, staffing: false, supply: false },
					enabled: true
				}
			]
		});

		const released = releaseStaff(game, 'staff-1');

		expect(released.staff.map((member) => member.id)).toEqual(['staff-2']);
		expect(calculateMonthlyPayroll(released.staff)).toBe(3_000);
		expect(released.managerDelegations).toEqual([]);
		expect(game.staff).toHaveLength(2);
		expect(game.managerDelegations).toHaveLength(1);
		expect(releaseStaff(game, 'missing')).toBe(game);
		// Assigned staff must be unassigned before they can be released.
		expect(releaseStaff(game, 'staff-2')).toBe(game);
	});

	test('calculates payroll schedule and monthly salaries', () => {
		expect.assertions(4);
		const staff = [
			createStaff({ id: 'staff-1', monthlySalary: 3_200 }),
			createStaff({ id: 'staff-2', monthlySalary: 2_700 })
		];

		expect(calculateMonthlyPayroll(staff)).toBe(5_900);
		expect(isPayrollDay(29)).toBe(false);
		expect(isPayrollDay(30)).toBe(true);
		expect(isPayrollDay(60)).toBe(true);
	});

	test('returns only staff assigned to a store', () => {
		expect.assertions(1);
		const staff = [
			createStaff({ id: 'staff-1', assignedStoreId: 'store-1' }),
			createStaff({ id: 'staff-2', assignedStoreId: 'store-2' }),
			createStaff({ id: 'staff-3', assignedStoreId: null })
		];

		expect(getAssignedStaff(staff, 'store-1').map((member) => member.id)).toEqual(['staff-1']);
	});

	test('staffing requirement grows by one general per milestone level', () => {
		expect.assertions(4);
		// Founding breadth 2 (HPA-502 Step 4 round 2) shifts the curve up one
		// general; the +1-per-milestone growth is unchanged.
		expect(getStaffingRequirement('convenience', 1)).toEqual({ manager: 1, general: 2 });
		expect(getStaffingRequirement('convenience', 4)).toEqual({ manager: 1, general: 3 });
		expect(getStaffingRequirement('convenience', 7)).toEqual({ manager: 1, general: 4 });
		expect(getStaffingRequirement('convenience', 10)).toEqual({ manager: 1, general: 5 });
	});

	test('staffing requirement caps at the archetype catalog at level 10', () => {
		expect.assertions(3);
		// The L10 milestone budgets five categories, but these archetypes author
		// only four — a fully staffed store must not suddenly show a sixth
		// general shortage on the 9 → 10 upgrade.
		expect(getStaffingRequirement('boutique', 10)).toEqual({ manager: 1, general: 5 });
		expect(getStaffingRequirement('electronics', 10)).toEqual({ manager: 1, general: 5 });
		expect(getStaffingRequirement('grocery', 10)).toEqual({ manager: 1, general: 5 });
	});

	test('starter staff and hired candidates begin at level 1 with zero xp', () => {
		expect.assertions(3);
		const starter = generateStarterStaffForStore({
			storeId: 'store-1',
			archetypeId: 'convenience',
			day: 1,
			rng: createRng(7)
		});
		const game = createGame({
			hiringCandidates: [
				{
					id: 'candidate-4-1',
					name: 'Avery Chen',
					role: 'general',
					monthlySalary: 2_900,
					skill: 64,
					morale: 71
				}
			]
		});
		const hired = hireCandidate(game, 'candidate-4-1');

		expect(starter.every((member) => member.level === 1)).toBe(true);
		expect(starter.every((member) => member.xp === 0)).toBe(true);
		expect(hired.staff[0]).toMatchObject({ level: 1, xp: 0 });
	});

	test('promotes an eligible staff member: pays fee, raises level, skill, salary, resets xp', () => {
		expect.assertions(6);
		const game = createGame({
			cash: 10_000,
			staff: [createStaff({ id: 'staff-1', level: 1, xp: 100, skill: 60, monthlySalary: 2_800 })]
		});

		const promoted = promoteStaff(game, 'staff-1');
		const member = promoted.staff[0]!;

		expect(promoted.cash).toBe(8_000); // 10_000 - 2_000 training fee
		expect(member.level).toBe(2);
		expect(member.xp).toBe(0);
		expect(member.skill).toBe(68);
		expect(member.monthlySalary).toBe(3_136);
		expect(promoted).not.toBe(game);
	});

	test('does not promote when xp is short, level is maxed, cash is short, or id is unknown', () => {
		expect.assertions(4);
		const lowXp = createGame({
			cash: 10_000,
			staff: [createStaff({ id: 'staff-1', level: 1, xp: 99 })]
		});
		const maxed = createGame({
			cash: 10_000,
			staff: [createStaff({ id: 'staff-1', level: 5, xp: 10_000 })]
		});
		const broke = createGame({
			cash: 1_000,
			staff: [createStaff({ id: 'staff-1', level: 1, xp: 100 })]
		});
		const unknown = createGame({
			cash: 10_000,
			staff: [createStaff({ id: 'staff-1', level: 1, xp: 100 })]
		});

		expect(promoteStaff(lowXp, 'staff-1')).toBe(lowXp);
		expect(promoteStaff(maxed, 'staff-1')).toBe(maxed);
		expect(promoteStaff(broke, 'staff-1')).toBe(broke);
		expect(promoteStaff(unknown, 'missing')).toBe(unknown);
	});

	test('promotes staff with exact xp threshold and deducts training fee', () => {
		expect.assertions(1);
		const game = createGame({
			cash: 7_000,
			staff: [createStaff({ id: 'staff-1', level: 2, xp: 200, skill: 65, monthlySalary: 3_000 })]
		});

		const promoted = promoteStaff(game, 'staff-1');

		expect(promoted.cash).toBe(3_000); // 7_000 - 4_000 training fee for level 2
	});

	test('promoteStaff leaves sibling staff unchanged when promoting one of multiple members', () => {
		expect.assertions(3);
		const game = createGame({
			cash: 10_000,
			staff: [
				createStaff({ id: 'staff-1', level: 1, xp: 100, skill: 60, monthlySalary: 2_800 }),
				createStaff({ id: 'staff-2', level: 1, xp: 0, skill: 50, monthlySalary: 2_700 })
			]
		});

		const promoted = promoteStaff(game, 'staff-1');

		expect(promoted.staff.find((member) => member.id === 'staff-1')?.level).toBe(2);
		expect(promoted.staff.find((member) => member.id === 'staff-2')?.level).toBe(1);
		expect(promoted.staff.find((member) => member.id === 'staff-2')).toBe(game.staff[1]);
	});

	test('assignStaffToStore leaves sibling staff unchanged when assigning one of multiple members', () => {
		expect.assertions(3);
		const game = createGame({
			stores: [createStore({ id: 'store-1', archetypeId: 'convenience' })],
			staff: [
				createStaff({ id: 'staff-1', assignedStoreId: null }),
				createStaff({ id: 'staff-2', assignedStoreId: null })
			]
		});

		const assigned = assignStaffToStore(game, 'staff-1', 'store-1');

		expect(assigned.staff.find((member) => member.id === 'staff-1')?.assignedStoreId).toBe(
			'store-1'
		);
		expect(assigned.staff.find((member) => member.id === 'staff-2')?.assignedStoreId).toBeNull();
		expect(assigned.staff.find((member) => member.id === 'staff-2')).toBe(game.staff[1]);
	});

	test('unassignStaff leaves sibling staff unchanged when unassigning one of multiple members', () => {
		expect.assertions(3);
		const game = createGame({
			staff: [
				createStaff({ id: 'staff-1', assignedStoreId: 'store-1' }),
				createStaff({ id: 'staff-2', assignedStoreId: 'store-1' })
			]
		});

		const unassigned = unassignStaff(game, 'staff-1');

		expect(unassigned.staff.find((member) => member.id === 'staff-1')?.assignedStoreId).toBeNull();
		expect(unassigned.staff.find((member) => member.id === 'staff-2')?.assignedStoreId).toBe(
			'store-1'
		);
		expect(unassigned.staff.find((member) => member.id === 'staff-2')).toBe(game.staff[1]);
	});
});

function createGame(overrides: Partial<GameState> = {}): GameState {
	return {
		seed: 1,
		rngState: 1,
		day: 4,
		cash: 10_000,
		finance: createEmptyFinanceState(4),
		policy: {
			pricing: 'standard',
			inventory: 'balanced',
			staffing: 'efficient',
			marketing: 'awareness',
			service: 'balanced'
		},
		policyOverrides: [],
		managerDelegations: [],
		managerActionHistory: [],
		scorecard: {
			profit: 50,
			customerSatisfaction: 50,
			staffMorale: 50,
			marketPosition: 50
		},
		world: createInitialWorldProgress(),
		storeCap: STARTER_STORE_CAP,
		cities: [],
		activeCityId: 'city-1',
		industryCities: [
			{
				id: 'industry-city',
				name: 'Industry City',
				width: 1,
				height: 1,
				tiles: [],
				rails: []
			}
		],
		activeIndustryCityId: 'industry-city',
		industrialBuildings: [],
		cityInventories: [],
		retailSupplyAssignments: [],
		logistics: {
			transferOrders: [],
			recurringRoutes: [],
			nextTransferSequence: 1,
			nextRouteSequence: 1
		},
		stores: [createStore({ id: 'store-1', archetypeId: 'convenience' })],
		competitors: [],
		staff: [],
		hiringCandidates: [],
		events: createInitialEventRuntime(1),
		decisions: [],
		progression: { claims: [] },
		reports: [],
		...overrides
	};
}

function createStore(input: {
	id: string;
	archetypeId: Store['archetypeId'];
	staffMorale?: number;
}): Store {
	return {
		id: input.id,
		level: 1,
		name: input.id,
		archetypeId: input.archetypeId,
		location: { neighborhoodId: 'downtown', x: 0, y: 0 },
		cityId: 'city-1',
		tileId: `${input.id}-tile`,
		mapX: 0,
		mapY: 0,
		daysOpen: 1,
		reputation: 50,
		stockHealth: 50,
		products: initializeStoreProducts(input.archetypeId),
		staffMorale: input.staffMorale ?? 50,
		staffCapacity: 50,
		localDemand: 50,
		managerQuality: 50
	};
}

describe('getStaffingShortageWarnings (HPA-1199 task 11)', () => {
	test('a new 0% staffed store before its first day warns for every required role', () => {
		expect.assertions(2);
		const store = createStore({ id: 'store-1', archetypeId: 'boutique' });
		const summary = summarizeStoreStaffing({ staff: [] }, store);

		expect(summary.coverage).toBe(0);
		expect(getStaffingShortageWarnings(summary, store.id)).toEqual([
			{ code: 'shortManager', storeId: 'store-1', count: 1 },
			{ code: 'shortGeneral', storeId: 'store-1', count: 3 }
		]);
	});

	test('a fully staffed store produces no shortage warnings', () => {
		expect.assertions(2);
		const store = createStore({ id: 'store-1', archetypeId: 'boutique' });
		const staff = [
			createStaff({ id: 'staff-1', role: 'manager' }),
			createStaff({ id: 'staff-2', role: 'general' }),
			createStaff({ id: 'staff-3', role: 'general' }),
			createStaff({ id: 'staff-4', role: 'general' })
		];

		expect(summarizeStoreStaffing({ staff }, store).shortage).toEqual({ manager: 0, general: 0 });
		expect(getStaffingShortageWarnings(summarizeStoreStaffing({ staff }, store), store.id)).toEqual(
			[]
		);
	});

	test('only the short role produces a warning', () => {
		expect.assertions(1);
		const store = createStore({ id: 'store-1', archetypeId: 'grocery' });
		const staff = [
			createStaff({ id: 'staff-1', role: 'manager' }),
			createStaff({ id: 'staff-2', role: 'general' })
		];

		expect(getStaffingShortageWarnings(summarizeStoreStaffing({ staff }, store), store.id)).toEqual(
			[{ code: 'shortGeneral', storeId: 'store-1', count: 2 }]
		);
	});

	test('an upgrade raising the required headcount turns full coverage into a shortage warning', () => {
		expect.assertions(4);
		const level3Boutique = { ...createStore({ id: 'store-1', archetypeId: 'boutique' }), level: 3 };
		const game = createGame({
			cash: 100_000,
			stores: [level3Boutique],
			staff: [
				createStaff({ id: 'staff-1', role: 'manager' }),
				createStaff({ id: 'staff-2', role: 'general' }),
				createStaff({ id: 'staff-3', role: 'general' }),
				createStaff({ id: 'staff-4', role: 'general' })
			]
		});

		expect(
			getStaffingShortageWarnings(summarizeStoreStaffing(game, game.stores[0]!), 'store-1')
		).toEqual([]);

		const upgraded = upgradeStore(game, 'store-1');

		expect(upgraded).not.toBe(game);
		expect(upgraded.stores[0]?.level).toBe(4);
		expect(
			getStaffingShortageWarnings(summarizeStoreStaffing(upgraded, upgraded.stores[0]!), 'store-1')
		).toEqual([{ code: 'shortGeneral', storeId: 'store-1', count: 1 }]);
	});
});

describe('getDuplicateHireOrdinals (HPA-1199 task 13 fix r1/r2)', () => {
	// The legacy generator's seed-20 batch put two "Jordan Patel" generals in
	// slots 2-3 and old saves keep that market, so hire buttons must know
	// which candidates share a name and role.
	const avery: HiringCandidate = {
		id: 'candidate-8-1',
		name: 'Avery Brooks',
		role: 'manager',
		monthlySalary: 4_324,
		skill: 84,
		morale: 36
	};
	const jordan26: HiringCandidate = {
		id: 'candidate-8-2',
		name: 'Jordan Patel',
		role: 'general',
		monthlySalary: 3_325,
		skill: 26,
		morale: 87
	};
	const jordan19: HiringCandidate = {
		id: 'candidate-8-3',
		name: 'Jordan Patel',
		role: 'general',
		monthlySalary: 3_119,
		skill: 19,
		morale: 84
	};

	test('ordinals every candidate sharing a full name and role', () => {
		expect.assertions(1);

		expect(getDuplicateHireOrdinals([avery, jordan26, jordan19])).toEqual(
			new Map([
				['candidate-8-2', 1],
				['candidate-8-3', 2]
			])
		);
	});

	// Even the skill metric can tie between saved duplicates, so the
	// discriminator must be positional and stay unique for any group size.
	test('a name+role+skill tie still gets distinct ordinals', () => {
		expect.assertions(1);

		expect(
			getDuplicateHireOrdinals([
				avery,
				jordan26,
				{ ...jordan19, skill: 26 },
				{ ...jordan19, id: 'candidate-8-4', skill: 26 }
			])
		).toEqual(
			new Map([
				['candidate-8-2', 1],
				['candidate-8-3', 2],
				['candidate-8-4', 3]
			])
		);
	});

	test('the same name in another role is not a hire-label collision', () => {
		expect.assertions(1);

		expect(getDuplicateHireOrdinals([jordan26, { ...jordan19, role: 'manager' }])).toEqual(
			new Map()
		);
	});

	test('distinct candidates stay unordinaled', () => {
		expect.assertions(1);

		expect(getDuplicateHireOrdinals([avery, jordan26])).toEqual(new Map());
	});
});

function createStaff(overrides: Partial<StaffMember> = {}): StaffMember {
	return {
		id: 'staff-1',
		name: 'Avery Chen',
		role: 'general',
		monthlySalary: 2_800,
		skill: 60,
		morale: 65,
		assignedStoreId: 'store-1',
		hiredOnDay: 1,
		level: 1,
		xp: 0,
		...overrides
	};
}
