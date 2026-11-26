/**
 * Progression bot specs (HPA-318 Step 4). The opt-in `progression` bot must
 * play only legal `applyGameCommand` operations (plus the real
 * `setManagerDelegation` transition, like every harness bot), call the
 * production `claimEarnedTiers` after every successfully applied command —
 * proven here through the production fixed-point property: when nothing
 * earned is left unclaimed, `claimEarnedTiers(game)` returns the same
 * reference — and stay deterministic for an explicit seed. The three
 * HPA-502 bots are untouched; `idle` doubles as the negative control.
 */

import { describe, expect, it } from 'vitest';
import { claimEarnedTiers, evaluateProgression } from '$lib/game/progression';
import { createNewGame } from '$lib/game/state';
import type { ArchetypeId, City, CityTile } from '$lib/game/types';
import type { ScenarioCommand } from '$lib/scenarios/types';
import {
	bestExpansionCandidate,
	runBot,
	runProgressionBot,
	type ProgressionRunDigest
} from './bots';
import { median, quantile } from './progressionCalibration';

const REFERENCE_SEED = 20260503;
const REFERENCE_DAYS = 365;

/**
 * Every ledger action name the progression bot may ever emit. Command-shaped
 * actions mirror the legal `ScenarioCommand` vocabulary; `setManagerDelegation`
 * is the same real transition the HPA-502 bots use; `claimEarnedTiers` records
 * production claim receipts; everything else is planner bookkeeping.
 */
const LEGAL_PROGRESSION_ACTIONS = new Set([
	'await-manager',
	'setManagerDelegation',
	'hireStaff',
	'assignStaff',
	'selectWorldCity',
	'openWorldCity',
	'openStore',
	'upgradeStore',
	'borrow',
	'payOffLoan',
	'claimEarnedTiers',
	'progression:plan',
	'progression:build-producer',
	'progression:build-warehouse',
	'progression:upgrade-building',
	'progression:connect-rail',
	'progression:create-route',
	'progression:edit-route',
	'progression:resume-route',
	'progression:change-supply-source',
	'progression:none',
	'defer-credit'
]);

/**
 * Pinned label → `ScenarioCommand.kind` mapping for every command-shaped
 * action. The legal-vocabulary check below enforces it in both directions, so
 * a label can never drift away from the command value the bot actually issues.
 */
const PROGRESSION_ACTION_COMMAND_KINDS: Record<string, ScenarioCommand['kind']> = {
	hireStaff: 'hireStaff',
	assignStaff: 'assignStaff',
	selectWorldCity: 'selectWorldCity',
	openWorldCity: 'openWorldCity',
	openStore: 'openStore',
	upgradeStore: 'upgradeStore',
	borrow: 'borrow',
	payOffLoan: 'payOffLoan',
	'progression:build-producer': 'buildIndustrialBuilding',
	'progression:build-warehouse': 'buildIndustrialBuilding',
	'progression:upgrade-building': 'upgradeIndustrialBuilding',
	'progression:connect-rail': 'buildRail'
};

function progressionRunDigest(
	seed: number,
	archetypeId: ArchetypeId,
	days: number
): ProgressionRunDigest {
	return runProgressionBot(archetypeId, seed, days).digest;
}

// Full multi-day bot simulations (each test re-runs the 365-day bot), so this
// file needs the heavy-spec headroom the config comment reserves for
// encode/validate-heavy suites.
describe('progression bot (HPA-318 Step 4)', { timeout: 30_000 }, () => {
	it('ends at the production claim fixed point: claimEarnedTiers finds nothing left to claim', () => {
		const { game, digest } = runProgressionBot('convenience', REFERENCE_SEED, REFERENCE_DAYS);
		// After claiming after every applied command, no earned tier may remain
		// unclaimed — the pure production transition must be a fixed point.
		expect(claimEarnedTiers(game)).toBe(game);
		expect(digest.claims).toHaveLength(game.progression.claims.length);
		for (const [index, claim] of game.progression.claims.entries()) {
			expect(digest.claims[index]).toEqual({
				tierId: claim.tierId,
				claimedOnDay: claim.claimedOnDay
			});
		}
	});

	it('claims tier 1 on the reference seed within 365 days (frozen acceptance floor)', () => {
		const { game } = runProgressionBot('convenience', REFERENCE_SEED, REFERENCE_DAYS);
		const tier1 = game.progression.claims.find((claim) => claim.tierId === 'local-shop');
		expect(tier1).toBeDefined();
		expect(tier1!.claimedOnDay).toBeLessThanOrEqual(365);
	});

	it('is deterministic for an explicit seed: two runs produce identical digests', () => {
		const first = progressionRunDigest(REFERENCE_SEED, 'convenience', 120);
		const second = progressionRunDigest(REFERENCE_SEED, 'convenience', 120);
		expect(JSON.stringify(first)).toBe(JSON.stringify(second));
	});

	it('emits only legal command vocabulary in its action trace', () => {
		const { digest } = runProgressionBot('convenience', REFERENCE_SEED, 120);
		const illegal = digest.actions.filter(
			(action) => !LEGAL_PROGRESSION_ACTIONS.has(action.action)
		);
		expect(illegal).toEqual([]);
	});

	it('pins each command-shaped action label to the exact ScenarioCommand kind it issues', () => {
		const { digest } = runProgressionBot('convenience', REFERENCE_SEED, 120);
		for (const action of digest.actions) {
			if (action.commandKind !== undefined) {
				// Every recorded command kind is the pinned mapping for its label…
				expect(PROGRESSION_ACTION_COMMAND_KINDS[action.action]).toBe(action.commandKind);
			} else if (action.outcome === 'applied') {
				// …and every applied command-shaped action records its command kind,
				// so a label cannot silently drift away from the issued command.
				// (Plain `record` bookkeeping — deferred openWorldCity, no-candidate
				// hireStaff — only emits 'no-op' without a command; the applied
				// non-command labels are the setManagerDelegation transition and the
				// claimEarnedTiers receipt.)
				expect(PROGRESSION_ACTION_COMMAND_KINDS[action.action]).toBeUndefined();
				expect(['setManagerDelegation', 'claimEarnedTiers']).toContain(action.action);
			}
		}
		// The reference run actually exercises the mapping rather than passing vacuously.
		const exercisedKinds = new Set(
			digest.actions.map((action) => action.commandKind).filter(Boolean)
		);
		expect(exercisedKinds.size).toBeGreaterThan(0);
	});

	it('opens stores only inside its store cap and only in opened cities', () => {
		const { game } = runProgressionBot('convenience', REFERENCE_SEED, REFERENCE_DAYS);
		expect(game.stores.length).toBeLessThanOrEqual(game.storeCap);
		const openedRetailCityIds = new Set(game.cities.map((city) => city.id));
		for (const store of game.stores) {
			expect(openedRetailCityIds.has(store.cityId)).toBe(true);
		}
	});

	it('keeps the idle negative control at zero claims (foundational book value cannot claim tier 1)', () => {
		const { game } = runBot('idle', 'convenience', REFERENCE_SEED, REFERENCE_DAYS);
		expect(game.progression.claims).toHaveLength(0);
		expect(claimEarnedTiers(game)).toBe(game);
		const evaluation = evaluateProgression(game);
		const tier1 = evaluation.tiers[0]!;
		expect(tier1.claimed).toBe(false);
		// The founding/idle peak stays strictly below the tier-1 peak target,
		// so the goal is not a decorative founding-cash milestone.
		expect(tier1.goals.find((goal) => goal.goal.id === 'local-shop-peak-book-value')!.passes).toBe(
			false
		);
	});
});

describe('electronics local-delivery regression (HPA-720)', { timeout: 60_000 }, () => {
	it('serves >=25 accessories from local inventory and earns the tier-3 local-units goal', () => {
		const { game, progression } = runProgressionBot('electronics', REFERENCE_SEED, REFERENCE_DAYS);

		const accessoryWarehouseUnits = game.reports.reduce(
			(total, report) =>
				total +
				report.storeReports.reduce(
					(storeTotal, store) =>
						storeTotal +
						store.productReports
							.filter((product) => product.productId === 'accessories')
							.reduce((productTotal, product) => productTotal + product.warehouseUnits, 0),
					0
				),
			0
		);
		expect(accessoryWarehouseUnits).toBeGreaterThanOrEqual(25);

		expect(game.industrialBuildings.some((building) => building.typeId === 'copper-mine')).toBe(
			true
		);
		expect(
			game.industrialBuildings.some((building) => building.typeId === 'accessory-assembly-plant')
		).toBe(true);

		// The assembly plant is fed by circuit boards from a real non-import
		// source; imports may still cover part of the demand.
		const circuitBoardsConsumedNonImported = game.reports.reduce(
			(total, report) =>
				total +
				report.productionReport.consumed
					.filter(
						(movement) =>
							movement.materialId === 'circuit-boards' &&
							['local', 'rail', 'warehouse'].includes(movement.source)
					)
					.reduce((consumed, movement) => consumed + movement.quantity, 0),
			0
		);
		expect(circuitBoardsConsumedNonImported).toBeGreaterThan(0);

		const tier3 = evaluateProgression(game).tiers.find(
			(tier) => tier.tier.id === 'regional-supplier'
		)!;
		const localUnitsGoal = tier3.goals.find(
			(goal) => goal.goal.id === 'regional-supplier-local-units'
		)!;
		expect(localUnitsGoal.passes).toBe(true);
		expect(localUnitsGoal.evidence.actual).toBe(accessoryWarehouseUnits);

		const claim = progression.claims.find((claim) => claim.tierId === 'regional-supplier');
		// HPA-721 Step 2 industry fixed-cost cut pulls the electronics
		// accessories chain through its rail stalls earlier (260 → 162);
		// HPA-1199 stock retune: the interim 550 defaults moved retail product
		// fastest (162 → 113); the shipped 150/75/150 retune re-widens the claim
		// window to 155. Task 10 store-morale convergence re-widens it to 190:
		// faster retail sell-through shifts accessory demand toward retail-city
		// stock before the industry-warehouse draws, so the 25-unit local goal
		// lands later. All HPA-720 invariants above (real chain, non-imported
		// boards, ≥25 local units, goal passes) still hold.
		expect(claim).toEqual({ tierId: 'regional-supplier', claimedOnDay: 190 });
	});
});

/**
 * Synthetic-city fixtures for `bestExpansionCandidate`: every candidate
 * anchor's 2×2 store footprint is fully present and unblocked. `score` is
 * `demand + footTraffic` (set on `demand` alone here).
 */
function makeTieBreakTile(
	cityId: string,
	id: string,
	x: number,
	y: number,
	score: number
): CityTile {
	return {
		id,
		cityId,
		x,
		y,
		neighborhood: 'downtown',
		terrain: 'green',
		feature: null,
		demand: score,
		rent: 0,
		footTraffic: 0,
		customerFit: 0,
		locked: false
	};
}

function makeTieBreakCity(cityId: string, width: number, height: number, tiles: CityTile[]): City {
	return { id: cityId, name: cityId, width, height, tiles };
}

function bbbCity(topScore = 50): City {
	return makeTieBreakCity('bbb-city', 4, 2, [
		// 'tile-10' sits earlier in the array than the lower 'tile-02' id:
		// array-order traversal would keep 'tile-10', the documented
		// tie-break must pick 'tile-02'.
		makeTieBreakTile('bbb-city', 'tile-10', 0, 0, 50),
		makeTieBreakTile('bbb-city', 'tile-11', 1, 0, 10),
		makeTieBreakTile('bbb-city', 'tile-02', 2, 0, topScore),
		makeTieBreakTile('bbb-city', 'tile-03', 3, 0, 10),
		makeTieBreakTile('bbb-city', 'tile-04', 0, 1, 10),
		makeTieBreakTile('bbb-city', 'tile-05', 1, 1, 10),
		makeTieBreakTile('bbb-city', 'tile-06', 2, 1, 10),
		makeTieBreakTile('bbb-city', 'tile-07', 3, 1, 10)
	]);
}

function aaaCity(score: number): City {
	return makeTieBreakCity('aaa-city', 2, 2, [
		makeTieBreakTile('aaa-city', 'tile-00', 0, 0, score),
		makeTieBreakTile('aaa-city', 'tile-01', 1, 0, 10),
		makeTieBreakTile('aaa-city', 'tile-02', 0, 1, 10),
		makeTieBreakTile('aaa-city', 'tile-03', 1, 1, 10)
	]);
}

function expansionFixture(cities: City[]) {
	return { ...createNewGame('convenience', REFERENCE_SEED), stores: [], cities };
}

describe('progression expansion tie-breaks (documented order: score, city id, tile id)', () => {
	it('picks the lowest tile id among same-city equal scores, not array order', () => {
		const candidate = bestExpansionCandidate(expansionFixture([bbbCity()]));
		expect(candidate?.city.id).toBe('bbb-city');
		expect(candidate?.tile.id).toBe('tile-02');
	});

	it('picks the lowest city id among cross-city equal scores', () => {
		// 'bbb-city' is listed first in game.cities; sorted traversal makes the
		// lexicographically lower 'aaa-city' the tie-break winner anyway.
		const candidate = bestExpansionCandidate(expansionFixture([bbbCity(), aaaCity(50)]));
		expect(candidate?.city.id).toBe('aaa-city');
		expect(candidate?.tile.id).toBe('tile-00');
	});

	it('score dominates city id order', () => {
		// Higher score in the lexicographically later city still wins.
		const candidate = bestExpansionCandidate(expansionFixture([aaaCity(50), bbbCity(60)]));
		expect(candidate?.city.id).toBe('bbb-city');
		expect(candidate?.tile.id).toBe('tile-02');
	});
});

describe('progression calibration aggregation helpers', () => {
	it('quantiles interpolate linearly inside the sorted sample', () => {
		const sample = [10, 20, 30, 40];
		expect(quantile(sample, 0.1)).toBe(13);
		expect(quantile(sample, 0.5)).toBe(25);
		expect(quantile(sample, 0.9)).toBe(37);
		expect(median(sample)).toBe(25);
		expect(quantile([], 0.5)).toBeNull();
	});
});
