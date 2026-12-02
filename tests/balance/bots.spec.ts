/**
 * Balance-harness bot specs (HPA-502 Stage 2). Included in the Vitest server
 * project via the tests-directory spec glob in vite.config.ts.
 *
 * Every bot run uses an explicit seed; nothing relies on `Date.now()`.
 */
import { describe, expect, it } from 'vitest';
import { isTileBuildable } from '$lib/game/city';
import { deeplyEqual } from '$lib/game/equality';
import { getIndustrialPlacementBlockReason } from '$lib/game/industryPlacement';
import {
	deriveFoundingBase,
	estimateOpeningForEntrant,
	estimateOpeningRevenue,
	placeStoreOnTile
} from '$lib/game/placement';
import { getExpansionSetupCost } from '$lib/game/state';
import type { CityTile } from '$lib/game/types';
import {
	createCityTileLookup,
	getOccupiedStoreTileIds,
	getStoreFootprintPlacementBlockReason
} from '$lib/game/storeFootprint';
import type { ArchetypeId, GameState, HiringCandidate, StaffMember } from '$lib/game/types';
import type { SupplyPlannerAction } from '$lib/game/supplyPlannerActions';
import {
	createFoundingGame,
	executeAdvisorAction,
	runBot,
	runProgressionStaffing,
	runStaffingPlaybook,
	selectFoundingTile,
	type BotLedger,
	type ProgressionLedger
} from './bots';
import { openStoreAtTile } from '$lib/game/placement';

const SEED = 424_242;

function legalTiles(city: ReturnType<typeof createFoundingGame>['game']['cities'][number]) {
	const lookup = createCityTileLookup(city);
	return city.tiles.filter(
		(tile) => isTileBuildable(tile) && getStoreFootprintPlacementBlockReason(lookup, tile) === null
	);
}

/** Asserts the founding game sits on the deterministic rule tile. */
function expectRuleFounding(archetypeId: ArchetypeId, seed: number) {
	const { game, tile } = createFoundingGame(archetypeId, seed);
	const city = game.cities[0]!;
	// Independent recomputation of the brief's rule: max demand + footTraffic,
	// lowest tile id breaks ties, over buildable tiles only.
	const expected = selectFoundingTile(city);
	const scored = legalTiles(city).map((candidate) => ({
		id: candidate.id,
		score: candidate.demand + candidate.footTraffic
	}));
	const maxScore = Math.max(...scored.map((entry) => entry.score));

	expect(tile.id).toBe(expected.id);
	expect(expected.demand + expected.footTraffic).toBe(maxScore);
	expect(game.stores[0]!.tileId).toBe(expected.id);
	expect(game.seed).toBe(seed);
	return { game, city, ruleTile: expected };
}

describe('balance harness founding (HPA-502 Stage 2)', () => {
	it('founds on the max demand+footTraffic tile independent of the opening forecast', () => {
		let forecastDiverged = 0;
		for (const seed of [424_242, 280_001, 90_210, 7, 313_131]) {
			const { city, ruleTile } = expectRuleFounding('convenience', seed);
			// Meta-check: ranking by the opening estimator really would pick a
			// different tile for at least one seed — proving the founding rule
			// does not ride on forecast weights (a forecast tuning change must
			// never move it). The tile-independent founding base is derived once
			// per seed; only the per-tile placement + estimate repeat.
			const base = deriveFoundingBase({ archetypeId: 'convenience', city, seed });
			const score = (tile: CityTile) => {
				const entrant = placeStoreOnTile(base.baseStore, tile);

				return estimateOpeningForEntrant({
					entrantGame: { ...base.game, stores: [entrant] },
					entrant,
					city,
					tile,
					archetypeId: 'convenience'
				}).projectedDailyRevenue;
			};
			const forecastTop = legalTiles(city).reduce((best, candidate) => {
				const bestRevenue = score(best);
				const revenue = score(candidate);
				if (revenue > bestRevenue) return candidate;
				if (revenue === bestRevenue && candidate.id < best.id) return candidate;
				return best;
			});
			if (forecastTop.id !== ruleTile.id) forecastDiverged += 1;
		}
		expect(forecastDiverged).toBeGreaterThan(0);
	});
});

describe('balance harness bots (HPA-502 Stage 2)', () => {
	it('reproduces one seed/bot run identically', () => {
		const first = runBot('retail-steady', 'convenience', SEED, 30);
		const second = runBot('retail-steady', 'convenience', SEED, 30);

		expect(first.ledger).toEqual(second.ledger);
		expect(deeplyEqual(first.game, second.game)).toBe(true);
	});

	it("records the founding forecast from the estimator's founding derivation", () => {
		const { game, ledger } = runBot('idle', 'convenience', SEED, 1);
		const founding = ledger.openings[0]!;
		const expected = estimateOpeningRevenue({
			game: null,
			city: game.cities[0]!,
			tileId: founding.tileId,
			archetypeId: 'convenience',
			seed: SEED
		});

		// The recorded forecast is exactly the shared estimator's founding
		// projection for the same city/tile/seed the real founding used.
		expect(founding.forecast).toEqual({
			tileId: expected.tileId,
			setupCost: expected.setupCost,
			projectedDailyRevenue: expected.projectedDailyRevenue,
			demandScore: expected.demandScore,
			customerFit: expected.customerFit,
			risks: expected.risks
		});
	});

	it('records an expansion forecast for every opened store from its pre-command game', () => {
		const { game: finalGame, ledger } = runBot('retail-steady', 'convenience', SEED, 30);
		const expansions = ledger.openings.slice(1);

		expect(expansions.length).toBeGreaterThan(0);

		for (const opening of expansions) {
			const city = finalGame.cities.find((candidate) => candidate.id === finalGame.activeCityId)!;
			// Post-hoc estimation on the final game throws: the tile is
			// occupied and the estimator rejects it exactly as openStoreAtTile
			// would — proving the ledger forecast was recorded on the
			// pre-command state before openStore ran.
			expect(() =>
				estimateOpeningRevenue({
					game: finalGame,
					city,
					tileId: opening.tileId,
					archetypeId: opening.archetypeId,
					seed: SEED
				})
			).toThrow(/occupied/);

			expect(opening.forecast.projectedDailyRevenue).toBeGreaterThan(0);
			expect(opening.forecast.setupCost).toBe(
				getExpansionSetupCost(
					city.tiles.find((tile) => tile.id === opening.tileId)!,
					opening.archetypeId
				)
			);
		}
	});

	it('runs the idle bot without taking any action beyond advancing days', () => {
		const { game, ledger } = runBot('idle', 'convenience', SEED, 5);

		expect(ledger.actions).toEqual([]);
		expect(ledger.openings).toHaveLength(1); // the founding forecast only
		expect(game.day).toBe(6); // day 1 acted on, then five advanceDay ticks
	});

	it('delegates protect-availability to a real eligible staff manager at city scope', () => {
		const { game, ledger } = runBot('retail-steady', 'convenience', SEED, 3);

		const delegation = game.managerDelegations.find(
			(entry) => entry.playbook === 'protect-availability'
		);
		expect(delegation).toBeDefined();
		if (!delegation) throw new Error('Expected a protect-availability delegation.');
		expect(delegation.enabled).toBe(true);
		expect(delegation.authority.inventory).toBe(true);
		expect(delegation.authority.pricing).toBe(false);
		if (delegation.scope.kind !== 'city') throw new Error('Expected city-scope delegation.');
		const scope = delegation.scope;
		expect(game.stores.every((store) => store.cityId === scope.cityId)).toBe(true);
		const manager = game.staff.find((member) => member.id === delegation.managerId);
		expect(manager?.role).toBe('manager');
		expect(
			ledger.actions.some(
				(action) => action.action === 'setManagerDelegation' && action.outcome === 'applied'
			)
		).toBe(true);
	});

	it('keeps expansion stores inside the protect-availability target set', () => {
		// HPA-1199 stock retune: founding defaults now cover a full cycle, so the
		// availability pressure this guard used to inherit from undersized
		// defaults is gone by design. Stage the undersized shelf explicitly on
		// each store the day it appears (small player-edited base, same shape as
		// the pre-retune 70/25/90 sizing in simulateDay.spec.ts) so the
		// protect-availability playbook still proposes within 10 days.
		const stagedStoreIds = new Set<string>();
		const { game, ledger } = runBot('retail-steady', 'convenience', SEED, 10, (current) => {
			let next = current;
			for (const store of next.stores) {
				if (stagedStoreIds.has(store.id)) continue;
				stagedStoreIds.add(store.id);
				next = {
					...next,
					stores: next.stores.map((candidate) =>
						candidate.id === store.id
							? {
									...candidate,
									products: candidate.products.map((product) => ({
										...product,
										lots: [{ receivedDay: next.day, quantity: 24 }],
										reorderThreshold: 2,
										targetStock: 12
									}))
								}
							: candidate
					)
				};
			}
			return next;
		});

		// The expansion playbook must actually have opened a second store.
		const expansion = ledger.openings[1];
		expect(expansion).toBeDefined();
		if (!expansion) throw new Error('Expected the bot to open a second store.');

		// Regression guard for the old store-scoped delegation: an applied
		// inventory-targets change on the expansion store proves the manager's
		// playbook target set covers it, not just the founding store.
		expect(
			game.managerActionHistory.some(
				(entry) =>
					entry.outcome === 'applied' &&
					entry.change.kind === 'inventory-targets' &&
					entry.change.storeId === expansion.storeId
			)
		).toBe(true);
	});

	it('applies onDay before progression bot actions', () => {
		let sawDelegation = true;
		const { game, ledger } = runBot('progression', 'convenience', SEED, 1, (current) => {
			sawDelegation = current.managerDelegations.some(
				(entry) => entry.playbook === 'protect-availability'
			);
			return { ...current, storeCap: 1 };
		});

		expect(sawDelegation).toBe(false);
		expect(
			ledger.actions.some((action) => action.action === 'openStore' && action.outcome === 'applied')
		).toBe(false);
		expect(game.stores).toHaveLength(1);
	});

	it('records unexpected advisor suggestions as failures without applying them', () => {
		const { game } = runBot('retail-steady', 'convenience', SEED, 1);
		const suggestions: SupplyPlannerAction[] = [
			{
				kind: 'change-supply-source',
				retailCityId: 'harbor-city',
				fromSupplyCityId: 'industry-city',
				toSupplyCityId: 'harbor-city'
			},
			{ kind: 'resume-route', routeId: 'route-1' }
		];

		let current = game;
		for (const suggestion of suggestions) {
			const result = executeAdvisorAction(current, suggestion, current.day);
			expect(result.record.outcome).toBe('unsupported');
			expect(result.record.detail).toContain(suggestion.kind);
			// Evidence, never a silent success: the game state must not move.
			expect(result.game).toBe(current);
			current = result.game;
		}
	});

	it('builds the producer on the planner-evaluated tile, not the first legal tile', () => {
		const { game } = runBot('idle', 'convenience', SEED, 1);
		const city = game.industryCities.find(
			(candidate) => candidate.id === game.activeIndustryCityId
		);
		expect(city).toBeDefined();
		const legalTileIds = city!.tiles
			.filter((tile) => getIndustrialPlacementBlockReason(game, tile.id, 'water-bottler') === null)
			.map((tile) => tile.id)
			.sort();
		expect(legalTileIds.length).toBeGreaterThan(1);
		// A legal tile that is not the id-first fallback: if the executor
		// silently re-derived placement it would land on legalTileIds[0] and
		// the harness would measure a different placement than the planner
		// evaluated.
		const evaluatedTileId = legalTileIds[1]!;
		const action: SupplyPlannerAction = {
			kind: 'build-producer',
			materialId: 'bottled-water',
			buildingTypeId: 'water-bottler',
			tileId: evaluatedTileId,
			cost: 0
		};
		const result = executeAdvisorAction(game, action, game.day);

		expect(result.record.outcome).toBe('applied');
		expect(result.record.detail).toBe(`water-bottler on ${evaluatedTileId}`);
		expect(
			result.game.industrialBuildings.some(
				(building) => building.typeId === 'water-bottler' && building.tileId === evaluatedTileId
			)
		).toBe(true);
		expect(
			result.game.industrialBuildings.some((building) => building.tileId === legalTileIds[0])
		).toBe(false);
	});

	it('consults the advisor exactly once per weekly cadence day', () => {
		const { ledger } = runBot('advisor', 'convenience', SEED, 23);

		const advisorDays = [
			...new Set(
				ledger.actions
					.filter((action) => action.action.startsWith('advisor:'))
					.map((action) => action.day)
			)
		];
		// Weeks at day 1, 8, 15, 22 within a 23-day run — and nothing in between.
		expect(advisorDays).toEqual([1, 8, 15, 22]);
	});

	it('does not evaluate the advisor for the non-convenience archetypes', () => {
		for (const archetypeId of ['boutique', 'electronics', 'grocery'] as const) {
			const { ledger } = runBot('advisor', archetypeId, SEED, 10);
			expect(ledger.actions.some((action) => action.action.startsWith('advisor:'))).toBe(false);
		}
	});
});

describe('balance harness staffing playbook (HPA-1199 hire identity)', () => {
	it('skips assignment when the hire auto-assigns to the intended store, and never touches an older idle staffer', () => {
		const { game: founded, tile } = createFoundingGame('convenience', SEED);
		const store = founded.stores[0]!;
		// Swap the founding general for an older unassigned employee: same
		// payroll, but the store now has a general shortage while the pool
		// holds an idle staffer whose id sorts before the new hire's.
		const older: StaffMember = {
			id: 'staff-aaa-older-idle',
			name: 'Older Idle',
			role: 'general',
			monthlySalary: 2_900,
			skill: 50,
			morale: 50,
			assignedStoreId: null,
			hiredOnDay: founded.day,
			level: 1,
			xp: 0
		};
		const foundingGeneral = founded.staff.find(
			(member) => member.role === 'general' && member.assignedStoreId === store.id
		);
		expect(foundingGeneral).toBeDefined();
		const candidate: HiringCandidate = {
			id: 'candidate-001',
			name: 'Fresh Hire',
			role: 'general',
			monthlySalary: 2_800,
			skill: 60,
			morale: 55
		};
		const game: GameState = {
			...founded,
			staff: [...founded.staff.filter((member) => member !== foundingGeneral), older],
			// Replace the market so the only general candidate is the injected
			// one: its derived hire id (staff-candidate-001) must sort after the
			// older idle's id (staff-aaa-older-idle) to expose the misassignment.
			hiringCandidates: [candidate]
		};
		const ledger: BotLedger = {
			seed: SEED,
			archetypeId: 'convenience',
			bot: 'retail-steady',
			foundingTileId: tile.id,
			foundingCash: founded.cash,
			openings: [],
			actions: []
		};

		const next = runStaffingPlaybook(game, ledger, game.day);

		// The hire derived from the candidate id fills the store slot — now via
		// hireCandidate's auto-assignment (HPA-1199 task 12), so the playbook
		// must skip the redundant assignment and record no assignStaff at all...
		expect(
			next.staff.find((member) => member.id === `staff-${candidate.id}`)?.assignedStoreId
		).toBe(store.id);
		expect(ledger.actions.some((action) => action.action === 'assignStaff')).toBe(false);
		// ...and the pre-existing idle employee stays unassigned.
		expect(next.staff.find((member) => member.id === older.id)?.assignedStoreId).toBeNull();
	});

	it('reassigns a hire that auto-assigned to a different store than the bot intends', () => {
		const { game: founded, tile } = createFoundingGame('convenience', SEED);
		const city = founded.cities[0]!;
		const store = founded.stores[0]!;
		// Open a real second store (expansions start with no staff, so it is
		// short both roles), then put it first in game.stores order so
		// hireCandidate's auto-assignment targets it while the bot — which
		// processes stores sorted by id — is still covering store-1.
		const lookup = createCityTileLookup(city);
		const occupiedTileIds = getOccupiedStoreTileIds(city, founded.stores, lookup);
		const expansionTile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== store.tileId &&
				getStoreFootprintPlacementBlockReason(lookup, candidate, occupiedTileIds) === null
		);
		expect(expansionTile).toBeDefined();
		const expanded = openStoreAtTile(
			{ ...founded, cash: 500_000 },
			{ tileId: expansionTile!.id, archetypeId: 'convenience' }
		);
		expect(expanded.stores).toHaveLength(2);
		const store2 = expanded.stores[1]!;
		// Drop one founding general so store-1 is also short a general: with the
		// reordered array both stores are short, and auto-assignment picks
		// store-2 while the bot wants store-1.
		const foundingGeneral = expanded.staff.find(
			(member) => member.role === 'general' && member.assignedStoreId === store.id
		);
		expect(foundingGeneral).toBeDefined();
		const candidate: HiringCandidate = {
			id: 'candidate-001',
			name: 'First Hire',
			role: 'general',
			monthlySalary: 2_800,
			skill: 60,
			morale: 55
		};
		const secondCandidate: HiringCandidate = {
			id: 'candidate-002',
			name: 'Second Hire',
			role: 'general',
			monthlySalary: 2_800,
			skill: 60,
			morale: 55
		};
		const game: GameState = {
			...expanded,
			stores: [store2, store],
			staff: expanded.staff.filter((member) => member !== foundingGeneral),
			hiringCandidates: [candidate, secondCandidate]
		};
		const ledger: BotLedger = {
			seed: SEED,
			archetypeId: 'convenience',
			bot: 'retail-steady',
			foundingTileId: tile.id,
			foundingCash: founded.cash,
			openings: [],
			actions: []
		};

		const next = runStaffingPlaybook(game, ledger, game.day);

		// The bot's first hire (for store-1) auto-assigned into store-2, so the
		// playbook reassigns it to its intended store...
		expect(
			next.staff.find((member) => member.id === `staff-${candidate.id}`)?.assignedStoreId
		).toBe(store.id);
		// ...which covers store-1, so the second hire auto-assigns straight into
		// store-2 with no further assignment recorded. Exactly one assignStaff
		// remains: the reassignment.
		expect(
			next.staff.find((member) => member.id === `staff-${secondCandidate.id}`)?.assignedStoreId
		).toBe(store2.id);
		expect(
			ledger.actions
				.filter((action) => action.action === 'assignStaff' && action.outcome === 'applied')
				.map((action) => action.detail)
		).toEqual([`staff-${candidate.id} -> ${store.id}`]);
	});
});

describe('progression staffing harness (HPA-1199 hire identity)', () => {
	function progressionLedgers(
		founded: GameState,
		tileId: string
	): { ledger: BotLedger; progression: ProgressionLedger } {
		return {
			ledger: {
				seed: SEED,
				archetypeId: 'convenience',
				bot: 'progression',
				foundingTileId: tileId,
				foundingCash: founded.cash,
				openings: [],
				actions: []
			},
			progression: {
				claims: [],
				creditEvents: [],
				repayments: [],
				supplyChainsComplete: new Set()
			}
		};
	}

	it('skips assignment when the hire auto-assigns to the intended store, and never touches an older idle staffer', () => {
		const { game: founded, tile } = createFoundingGame('convenience', SEED);
		const store = founded.stores[0]!;
		// Same fixture shape as the playbook skip case: an older unassigned
		// employee whose id sorts before the new hire's, next to a general
		// shortage the hire will auto-fill.
		const older: StaffMember = {
			id: 'staff-aaa-older-idle',
			name: 'Older Idle',
			role: 'general',
			monthlySalary: 2_900,
			skill: 50,
			morale: 50,
			assignedStoreId: null,
			hiredOnDay: founded.day,
			level: 1,
			xp: 0
		};
		const foundingGeneral = founded.staff.find(
			(member) => member.role === 'general' && member.assignedStoreId === store.id
		);
		expect(foundingGeneral).toBeDefined();
		const candidate: HiringCandidate = {
			id: 'candidate-001',
			name: 'Fresh Hire',
			role: 'general',
			monthlySalary: 2_800,
			skill: 60,
			morale: 55
		};
		const game: GameState = {
			...founded,
			staff: [...founded.staff.filter((member) => member !== foundingGeneral), older],
			hiringCandidates: [candidate]
		};
		const { ledger, progression } = progressionLedgers(founded, tile.id);

		const next = runProgressionStaffing(game, ledger, progression, game.day);

		// The hire auto-assigned straight into the intended store, so the sweep
		// must skip the assignment and never send the older idle employee there
		// on top of the hire.
		expect(
			next.staff.find((member) => member.id === `staff-${candidate.id}`)?.assignedStoreId
		).toBe(store.id);
		expect(ledger.actions.some((action) => action.action === 'assignStaff')).toBe(false);
		expect(next.staff.find((member) => member.id === older.id)?.assignedStoreId).toBeNull();
	});

	it('reassigns a hire that auto-assigned to a different store than the sweep intends', () => {
		const { game: founded, tile } = createFoundingGame('convenience', SEED);
		const city = founded.cities[0]!;
		const store = founded.stores[0]!;
		// Same fixture shape as the playbook reassign case: a real second store,
		// placed first in game.stores order so the hire auto-assigns there while
		// the sweep — which processes stores sorted by id — is covering store-1.
		const lookup = createCityTileLookup(city);
		const occupiedTileIds = getOccupiedStoreTileIds(city, founded.stores, lookup);
		const expansionTile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== store.tileId &&
				getStoreFootprintPlacementBlockReason(lookup, candidate, occupiedTileIds) === null
		);
		expect(expansionTile).toBeDefined();
		const expanded = openStoreAtTile(
			{ ...founded, cash: 500_000 },
			{ tileId: expansionTile!.id, archetypeId: 'convenience' }
		);
		expect(expanded.stores).toHaveLength(2);
		const store2 = expanded.stores[1]!;
		// Drop one founding general so store-1 is also short a general: with the
		// reordered array both stores are short, and auto-assignment picks
		// store-2 while the sweep wants store-1.
		const foundingGeneral = expanded.staff.find(
			(member) => member.role === 'general' && member.assignedStoreId === store.id
		);
		expect(foundingGeneral).toBeDefined();
		const candidate: HiringCandidate = {
			id: 'candidate-001',
			name: 'First Hire',
			role: 'general',
			monthlySalary: 2_800,
			skill: 60,
			morale: 55
		};
		const secondCandidate: HiringCandidate = {
			id: 'candidate-002',
			name: 'Second Hire',
			role: 'general',
			monthlySalary: 2_800,
			skill: 60,
			morale: 55
		};
		const game: GameState = {
			...expanded,
			stores: [store2, store],
			staff: expanded.staff.filter((member) => member !== foundingGeneral),
			hiringCandidates: [candidate, secondCandidate]
		};
		const { ledger, progression } = progressionLedgers(founded, tile.id);

		const next = runProgressionStaffing(game, ledger, progression, game.day);

		// The sweep's first hire (for store-1) auto-assigned into store-2, so it
		// must reassign that exact hire — not whichever staffer happens to be
		// idle — to its intended store...
		expect(
			next.staff.find((member) => member.id === `staff-${candidate.id}`)?.assignedStoreId
		).toBe(store.id);
		// ...which covers store-1, so the second hire auto-assigns straight into
		// store-2 with no further assignment recorded. Exactly one assignStaff
		// remains: the reassignment.
		expect(
			next.staff.find((member) => member.id === `staff-${secondCandidate.id}`)?.assignedStoreId
		).toBe(store2.id);
		expect(
			ledger.actions
				.filter((action) => action.action === 'assignStaff' && action.outcome === 'applied')
				.map((action) => action.detail)
		).toEqual([`staff-${candidate.id} -> ${store.id}`]);
	});
});
