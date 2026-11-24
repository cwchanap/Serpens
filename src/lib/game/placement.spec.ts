import { describe, expect, test } from 'vitest';
import { generateCity, isTileBuildable } from './city';
import { deeplyEqual } from './equality';
import { buildCityDemandPools } from './stock';
import {
	createFoundingGameAtTile,
	deriveFoundingBase,
	estimateOpeningForEntrant,
	estimateOpeningRevenue,
	financeRetailStoreOpening,
	getRecommendedArchetypes,
	openStoreAtTile,
	placeStoreOnTile,
	projectExpansionEntrant
} from './placement';
import { simulateDay } from './simulateDay';
import { assignStaffToStore, getStaffingRequirement, hireCandidate } from './staffing';
import {
	createCityTileLookup,
	getOccupiedStoreTileIds,
	getStoreFootprintPlacementBlockReason
} from './storeFootprint';
import { getExpansionSetupCost } from './state';
import type {
	ArchetypeId,
	City,
	CityTile,
	GameState,
	MarketCompetitor,
	NeighborhoodId,
	Store,
	StoreProduct,
	TerrainId
} from './types';
import { systemDecision } from './testHelpers';

describe('tile placement', () => {
	test('finances a structurally valid store by borrowing its exact shortfall', () => {
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const base = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});
		const tile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== foundingTile.id &&
				isRetailFootprintAvailable(city, candidate, base.stores)
		)!;
		const cost = getExpansionSetupCost(tile, 'boutique');
		const game = { ...base, cash: cost - 250 };

		const result = financeRetailStoreOpening(game, {
			tileId: tile.id,
			archetypeId: 'boutique',
			expectedCost: cost
		});

		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.receipt.loanId).toBe('loan-2');
		expect(result.game.cash).toBe(0);
		expect(result.game.finance.loans.at(-1)).toMatchObject({
			purpose: 'expansion',
			originalPrincipal: 250
		});
		expect(result.game.stores).toHaveLength(base.stores.length + 1);
	});

	test('rejects a cash-sufficient retail financing commit instead of falling back to the cash command', () => {
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 203
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const base = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 203
		});
		const tile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== foundingTile.id &&
				isRetailFootprintAvailable(city, candidate, base.stores)
		)!;
		const cost = getExpansionSetupCost(tile, 'boutique');
		const game = { ...base, cash: cost };

		const result = financeRetailStoreOpening(game, {
			tileId: tile.id,
			archetypeId: 'boutique',
			expectedCost: cost
		});

		expect(result).toMatchObject({ ok: false, code: 'cashSufficient' });
		if (!result.ok) expect(result.game).toBe(game);
		expect(game.stores).toHaveLength(base.stores.length);
		expect(game.finance).toBe(base.finance);
	});

	test('rejects a retail financing commit when the quoted tile cost has changed', () => {
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const base = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});
		const tile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== foundingTile.id &&
				isRetailFootprintAvailable(city, candidate, base.stores)
		)!;
		const actualCost = getExpansionSetupCost(tile, 'boutique');
		const game = { ...base, cash: 0 };

		const result = financeRetailStoreOpening(game, {
			tileId: tile.id,
			archetypeId: 'boutique',
			expectedCost: actualCost + 1
		});

		expect(result).toMatchObject({ ok: false, code: 'purchaseCostChanged' });
		if (!result.ok) expect(result.game).toBe(game);
		expect(game.stores).toHaveLength(base.stores.length);
		expect(game.finance).toBe(base.finance);
	});
	test('recommends archetypes from selected tile traits', () => {
		expect.assertions(2);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 77
		});
		const tile = city.tiles.find((candidate) => candidate.neighborhood === 'campus')!;

		const recommendations = getRecommendedArchetypes(tile);

		expect(recommendations.length).toBeGreaterThanOrEqual(2);
		expect(recommendations).toContain('electronics');
	});

	test('keeps residential and commercial tiles buildable with setup cost premiums', () => {
		expect.assertions(6);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 303
		});
		const neutralTile = city.tiles.find(
			(tile) => isTileBuildable(tile) && tile.terrain === 'green'
		)!;
		const residentialTile = {
			...neutralTile,
			id: 'harbor-city-residential-premium',
			terrain: 'residential' as const,
			neighborhood: 'residential' as const
		};
		const commercialTile = {
			...neutralTile,
			id: 'harbor-city-commercial-premium',
			terrain: 'commercial' as const,
			neighborhood: 'mall' as const
		};

		expect(isTileBuildable(residentialTile)).toBe(true);
		expect(isTileBuildable(commercialTile)).toBe(true);
		expect(getExpansionSetupCost(residentialTile, 'grocery')).toBeGreaterThan(
			getExpansionSetupCost(neutralTile, 'grocery')
		);
		expect(getExpansionSetupCost(commercialTile, 'boutique')).toBeGreaterThan(
			getExpansionSetupCost(neutralTile, 'boutique')
		);
		// Pin the commercial > residential premium ordering so swapping the two
		// constants in TERRAIN_SETUP_COST_PREMIUM would fail the test.
		expect(getExpansionSetupCost(commercialTile, 'grocery')).toBeGreaterThan(
			getExpansionSetupCost(residentialTile, 'grocery')
		);
		expect(() =>
			createFoundingGameAtTile({
				archetypeId: 'grocery',
				city: createFootprintCity(city, residentialTile),
				tileId: residentialTile.id,
				seed: 303
			})
		).not.toThrow();
	});

	test('creates the founding game at the selected tile', () => {
		expect.assertions(8);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 101
		});
		const tile = city.tiles.find(isTileBuildable)!;

		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: tile.id,
			seed: 101
		});

		expect(game.activeCityId).toBe(city.id);
		expect(game.cities).toHaveLength(1);
		expect(game.stores).toHaveLength(1);
		expect(game.stores[0]?.cityId).toBe(city.id);
		expect(game.stores[0]?.tileId).toBe(tile.id);
		expect(game.stores[0]?.mapX).toBe(tile.x);
		expect(game.stores[0]?.mapY).toBe(tile.y);
		expect(game.stores[0]?.localDemand).toBeGreaterThan(0);
	});

	test('blocks founding a store on a road tile', () => {
		expect.assertions(1);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 101
		});
		const roadTile = city.tiles.find((tile) => tile.feature === 'road')!;

		expect(() =>
			createFoundingGameAtTile({
				archetypeId: 'boutique',
				city,
				tileId: roadTile.id,
				seed: 101
			})
		).toThrow(`road: ${roadTile.id}`);
	});

	test('blocks founding a store on a river tile', () => {
		expect.assertions(1);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 101
		});
		const riverTile = city.tiles.find((tile) => tile.feature === 'river')!;

		expect(() =>
			createFoundingGameAtTile({
				archetypeId: 'grocery',
				city,
				tileId: riverTile.id,
				seed: 101
			})
		).toThrow(`river: ${riverTile.id}`);
	});

	test('blocks expansion on road and river tiles', () => {
		expect.assertions(4);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const roadTile = city.tiles.find((tile) => tile.feature === 'road')!;
		const riverTile = city.tiles.find((tile) => tile.feature === 'river')!;
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});

		const roadResult = openStoreAtTile(game, {
			tileId: roadTile.id,
			archetypeId: 'boutique'
		});
		const riverResult = openStoreAtTile(game, {
			tileId: riverTile.id,
			archetypeId: 'grocery'
		});

		expect(roadResult.stores).toHaveLength(1);
		expect(systemDecision(roadResult.decisions.at(-1)).context).toEqual({
			code: 'locationBlocked',
			reason: 'road'
		});
		expect(riverResult.stores).toHaveLength(1);
		expect(systemDecision(riverResult.decisions.at(-1)).context).toEqual({
			code: 'locationBlocked',
			reason: 'river'
		});
	});

	test('keeps same-day road and river blocked placement feedback separately', () => {
		expect.assertions(5);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const roadTile = city.tiles.find((tile) => tile.feature === 'road')!;
		const riverTile = city.tiles.find((tile) => tile.feature === 'river')!;
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});

		const roadResult = openStoreAtTile(game, {
			tileId: roadTile.id,
			archetypeId: 'boutique'
		});
		const duplicateRoadResult = openStoreAtTile(roadResult, {
			tileId: roadTile.id,
			archetypeId: 'boutique'
		});
		const riverResult = openStoreAtTile(duplicateRoadResult, {
			tileId: riverTile.id,
			archetypeId: 'grocery'
		});

		expect(riverResult.stores).toHaveLength(1);
		expect(duplicateRoadResult.decisions.map((decision) => decision.id)).toEqual([
			'location-unavailable-road-1'
		]);
		expect(riverResult.decisions.map((decision) => decision.id)).toEqual([
			'location-unavailable-road-1',
			'location-unavailable-river-1'
		]);
		expect(
			riverResult.decisions.map((decision) => systemDecision(decision).context)
		).toContainEqual({
			code: 'locationBlocked',
			reason: 'road'
		});
		expect(
			riverResult.decisions.map((decision) => systemDecision(decision).context)
		).toContainEqual({
			code: 'locationBlocked',
			reason: 'river'
		});
	});

	test('blocks opening on an occupied tile', () => {
		expect.assertions(2);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 101
		});
		const tile = city.tiles.find(isTileBuildable)!;
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: tile.id,
			seed: 101
		});

		const result = openStoreAtTile(game, {
			tileId: tile.id,
			archetypeId: 'boutique'
		});

		expect(result.stores).toHaveLength(1);
		expect(systemDecision(result.decisions.at(-1)).title).toBe('Location unavailable');
	});

	test('blocks expansion when the requested 2x2 footprint overlaps an existing store', () => {
		expect.assertions(2);
		const city = createFlatCity(4, 4);
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: 'retail-city-0-0',
			seed: 101
		});

		const result = openStoreAtTile(game, {
			tileId: 'retail-city-1-1',
			archetypeId: 'grocery'
		});

		expect(result.stores).toHaveLength(1);
		expect(systemDecision(result.decisions.at(-1)).title).toBe('Location unavailable');
	});

	test('deducts the chosen archetype setup cost when opening at a tile', () => {
		expect.assertions(6);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});
		const expansionTile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== foundingTile.id &&
				isRetailFootprintAvailable(city, candidate, game.stores)
		)!;
		const expectedCost = getExpansionSetupCost(expansionTile, 'grocery');

		const result = openStoreAtTile(game, {
			tileId: expansionTile.id,
			archetypeId: 'grocery'
		});

		expect(result.stores).toHaveLength(2);
		expect(result.cash).toBe(game.cash - expectedCost);
		expect(result.stores.at(-1)?.tileId).toBe(expansionTile.id);
		expect(result.stores.at(-1)?.archetypeId).toBe('grocery');
		expect(result.stores.at(-1)?.products.map((product) => product.productId)).toEqual([
			'produce',
			'pantry'
		]);
		expect(result.decisions).toHaveLength(0);
	});

	test('createFoundingGameAtTile throws on an unknown tile id', () => {
		expect.assertions(1);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});

		expect(() =>
			createFoundingGameAtTile({
				archetypeId: 'boutique',
				city,
				tileId: 'no-such-tile',
				seed: 202
			})
		).toThrow('Unknown tile: no-such-tile');
	});

	test('createFoundingGameAtTile throws when the 2x2 footprint extends beyond the map edge', () => {
		expect.assertions(1);
		const city = createFlatCity(3, 3);
		const cornerTile = city.tiles.find((tile) => tile.x === 2 && tile.y === 2)!;

		expect(() =>
			createFoundingGameAtTile({
				archetypeId: 'boutique',
				city,
				tileId: cornerTile.id,
				seed: 202
			})
		).toThrow(`locked: ${cornerTile.id}`);
	});

	test('openStoreAtTile maps an occupied footprint to a null tile-placement reason', () => {
		expect.assertions(2);
		const city = createFlatCity(4, 4);
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: 'retail-city-0-0',
			seed: 101
		});
		const overlappingAnchor = city.tiles.find((tile) => tile.x === 1 && tile.y === 0)!;

		const result = openStoreAtTile(game, {
			tileId: overlappingAnchor.id,
			archetypeId: 'grocery'
		});

		expect(result.stores).toHaveLength(1);
		expect(systemDecision(result.decisions.at(-1)).context).toEqual({ code: 'locationGeneric' });
	});

	test('openStoreAtTile appends a location-unavailable decision when the tile id is unknown', () => {
		expect.assertions(2);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const game = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});

		const result = openStoreAtTile(game, {
			tileId: 'does-not-exist',
			archetypeId: 'boutique'
		});

		expect(result.stores).toHaveLength(1);
		expect(systemDecision(result.decisions.at(-1)).title).toBe('Location unavailable');
	});

	test('openStoreAtTile returns the cash-blocked decision without placing a store when cash is insufficient', () => {
		expect.assertions(3);
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: 202
		});
		const foundingTile = city.tiles.find(isTileBuildable)!;
		const base = createFoundingGameAtTile({
			archetypeId: 'boutique',
			city,
			tileId: foundingTile.id,
			seed: 202
		});
		const expansionTile = city.tiles.find(
			(candidate) =>
				isTileBuildable(candidate) &&
				candidate.id !== foundingTile.id &&
				isRetailFootprintAvailable(city, candidate, base.stores)
		)!;
		const game = { ...base, cash: 0 };

		const result = openStoreAtTile(game, {
			tileId: expansionTile.id,
			archetypeId: 'boutique'
		});

		expect(result.stores).toHaveLength(1);
		expect(result.decisions.at(-1)?.id).toBe('expansion-cash-blocked-1');
		expect(systemDecision(result.decisions.at(-1)).title).toBe('Expansion delayed');
	});
});

function createFlatCity(width: number, height: number): City {
	const tiles: CityTile[] = [];

	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			tiles.push({
				id: `retail-city-${x}-${y}`,
				cityId: 'retail-city',
				x,
				y,
				neighborhood: 'downtown',
				terrain: 'commercial',
				feature: null,
				demand: 60,
				rent: 100,
				footTraffic: 60,
				customerFit: 60,
				locked: false
			});
		}
	}

	return {
		id: 'retail-city',
		name: 'Retail City',
		width,
		height,
		tiles
	};
}

function createFootprintCity(city: City, anchorTile: CityTile): City {
	return {
		...city,
		tiles: [
			anchorTile,
			createAdjacentTile(anchorTile, 1, 0),
			createAdjacentTile(anchorTile, 0, 1),
			createAdjacentTile(anchorTile, 1, 1)
		]
	};
}

function createAdjacentTile(anchorTile: CityTile, dx: number, dy: number): CityTile {
	return {
		...anchorTile,
		id: `${anchorTile.id}-footprint-${dx}-${dy}`,
		x: anchorTile.x + dx,
		y: anchorTile.y + dy
	};
}

function isRetailFootprintAvailable(
	city: City,
	tile: CityTile,
	stores: readonly Store[] = []
): boolean {
	const lookup = createCityTileLookup(city);
	const occupiedTileIds = getOccupiedStoreTileIds(city, stores, lookup);

	return getStoreFootprintPlacementBlockReason(lookup, tile, occupiedTileIds) === null;
}

describe('estimateOpeningRevenue', () => {
	const SEED = 20260503;

	function makeCity(seed = SEED): City {
		return generateCity({ id: 'harbor-city', name: 'Harbor City', width: 20, height: 20, seed });
	}

	function foundingTileFor(city: City): CityTile {
		// Mirrors the harness founding rule: max demand + footTraffic over legal
		// tiles; on ties the incumbent (first-seen) tile is kept.
		return city.tiles
			.filter((tile) => isRetailFootprintAvailable(city, tile))
			.reduce((best, tile) => {
				const bestScore = best.demand + best.footTraffic;
				const score = tile.demand + tile.footTraffic;
				if (score > bestScore) return tile;
				if (score === bestScore && tile.id < best.id) return best;
				return best;
			});
	}

	function found(archetypeId: ArchetypeId, city: City = makeCity()): GameState {
		return createFoundingGameAtTile({
			archetypeId,
			city,
			tileId: foundingTileFor(city).id,
			seed: SEED
		});
	}

	function advanceDays(game: GameState, days: number): GameState {
		let next = game;
		for (let index = 0; index < days; index += 1) {
			next = simulateDay(next);
		}
		return next;
	}

	function observedMeanDailyRevenue(
		game: GameState,
		storeId: string,
		startDay: number
	): number | null {
		const reports = game.reports.filter(
			(report) => report.day >= startDay && report.day < startDay + 14
		);
		if (reports.length !== 14 || reports[0]!.day !== startDay) return null;
		return (
			reports.reduce(
				(total, report) =>
					total + report.storeReports.find((entry) => entry.storeId === storeId)!.revenue,
				0
			) / 14
		);
	}

	/**
	 * All-tile-uniform low-demand city: fresh-store 14-day revenue is stock
	 * capped whenever desired demand exceeds the ~14 units/day the opening
	 * stock can serve, so tile/competitor effects are asserted in this
	 * deliberately demand-bound regime where they can express at all.
	 */
	function makeDemandBoundCity(tileProfile: {
		demand: number;
		footTraffic: number;
		customerFit: number;
	}): City {
		const tiles = Array.from({ length: 16 }, (_, index) => {
			const x = index % 4;
			const y = Math.floor(index / 4);
			const tile: CityTile = {
				id: `synthetic-${x}-${y}`,
				cityId: 'harbor-city',
				x,
				y,
				neighborhood: 'downtown' as NeighborhoodId,
				terrain: 'commercial' as TerrainId,
				feature: null,
				demand: tileProfile.demand,
				rent: 800,
				footTraffic: tileProfile.footTraffic,
				customerFit: tileProfile.customerFit,
				locked: false
			};
			return tile;
		});
		return { id: 'harbor-city', name: 'Harbor City', width: 4, height: 4, tiles };
	}

	test('is pure over the pre-command game and deterministic per seed', () => {
		const city = makeCity();
		const game = found('convenience', city);
		const expansionTile = city.tiles.find(
			(tile) =>
				tile.id !== game.stores[0]!.tileId && isRetailFootprintAvailable(city, tile, game.stores)
		)!;
		const snapshot = JSON.parse(JSON.stringify(game));

		const first = estimateOpeningRevenue({
			game,
			city,
			tileId: expansionTile.id,
			archetypeId: 'convenience',
			seed: SEED
		});
		const second = estimateOpeningRevenue({
			game,
			city,
			tileId: expansionTile.id,
			archetypeId: 'convenience',
			seed: SEED
		});

		expect(deeplyEqual(game, snapshot)).toBe(true);
		expect(first).toEqual(second);

		// Founding path (game null): same seed -> identical estimate; a
		// different seed shifts the founder's rng-drawn staff capacity, which
		// the estimate carries in its capacity intermediate.
		const sameSeed = () =>
			estimateOpeningRevenue({
				game: null,
				city,
				tileId: foundingTileFor(city).id,
				archetypeId: 'convenience',
				seed: SEED
			});
		expect(sameSeed()).toEqual(sameSeed());
		expect(
			estimateOpeningRevenue({
				game: null,
				city,
				tileId: foundingTileFor(city).id,
				archetypeId: 'convenience',
				seed: 90210
			}).capacityUnitsPerDay
		).not.toEqual(sameSeed().capacityUnitsPerDay);
	});

	test('rejects an expansion tile that already carries a store', () => {
		const city = makeCity();
		const game = found('convenience', city);
		const occupiedTileId = game.stores[0]!.tileId;

		// openStoreAtTile would refuse this anchor; the estimator must match
		// instead of forecasting revenue for a command that cannot run.
		expect(() =>
			estimateOpeningRevenue({
				game,
				city,
				tileId: occupiedTileId,
				archetypeId: 'convenience',
				seed: SEED
			})
		).toThrow(/occupied/);
	});

	test('founding estimates track the simulated first-14-day mean (±15%)', () => {
		for (const archetypeId of ['convenience', 'boutique'] as const) {
			const game = found(archetypeId);
			const storeId = game.stores[0]!.id;
			const estimate = estimateOpeningRevenue({
				game: null,
				city: game.cities[0]!,
				tileId: game.stores[0]!.tileId,
				archetypeId,
				seed: SEED
			});

			const finalGame = advanceDays(game, 14);
			const actual = observedMeanDailyRevenue(finalGame, storeId, 1);

			expect(actual).not.toBeNull();
			expect(estimate.perProduct).toHaveLength(2); // founding breadth 2
			expect(estimate.projectedDailyRevenue).toBeGreaterThan(0);
			// Measured within ±0.3% across archetypes and seeds (the estimator
			// mirrors the demand chain and the 7-day import cadence); ±15% also
			// absorbs the excluded per-day demand/capacity jitter.
			expect(
				Math.abs((actual! - estimate.projectedDailyRevenue) / estimate.projectedDailyRevenue)
			).toBeLessThanOrEqual(0.15);
		}
	});

	test('expansion estimates track the simulated first-14-day mean (±15%)', () => {
		const game = found('convenience');
		const preCommand = advanceDays(game, 7);
		const city = preCommand.cities.find((candidate) => candidate.id === preCommand.activeCityId)!;
		const tile = city.tiles.find(
			(candidate) =>
				candidate.id !== preCommand.stores[0]!.tileId &&
				isRetailFootprintAvailable(city, candidate, preCommand.stores)
		)!;
		const estimate = estimateOpeningRevenue({
			game: preCommand,
			city,
			tileId: tile.id,
			archetypeId: 'convenience',
			seed: preCommand.seed
		});

		const opened = openStoreAtTile(preCommand, { tileId: tile.id, archetypeId: 'convenience' });
		expect(opened.stores).toHaveLength(preCommand.stores.length + 1);
		const storeId = opened.stores.at(-1)!.id;

		// Staff the entrant to requirement before its first tick so the
		// estimator's full-coverage staffing assumption holds exactly.
		let staffed = opened;
		for (const role of ['manager', 'general'] as const) {
			for (let hired = 0; hired < getStaffingRequirement('convenience')[role]; hired += 1) {
				const candidateId = staffed.hiringCandidates.find(
					(candidate) =>
						candidate.role === role &&
						!staffed.staff.some((member) => member.id === `staff-${candidate.id}`)
				)!.id;
				staffed = hireCandidate(staffed, candidateId);
				staffed = assignStaffToStore(staffed, `staff-${candidateId}`, storeId);
			}
		}

		const finalGame = advanceDays(staffed, 14);
		const actual = observedMeanDailyRevenue(finalGame, storeId, 8);

		expect(actual).not.toBeNull();
		expect(
			Math.abs((actual! - estimate.projectedDailyRevenue) / estimate.projectedDailyRevenue)
		).toBeLessThanOrEqual(0.15);
	});

	test('higher foot traffic tiles project higher capacity and revenue', () => {
		// Demand-bound boutique cities (fresh-store revenue is stock capped at
		// ~11 units/day, so only sub-ceiling demand can express tile effects).
		const busyCity = makeDemandBoundCity({ demand: 0, footTraffic: 10, customerFit: 5 });
		const quietCity = makeDemandBoundCity({ demand: 0, footTraffic: 1, customerFit: 0 });
		const busyTile = busyCity.tiles.find((tile) => tile.x === 1 && tile.y === 1)!;
		const quietTile = quietCity.tiles.find((tile) => tile.x === 1 && tile.y === 1)!;

		const busy = estimateOpeningRevenue({
			game: null,
			city: busyCity,
			tileId: busyTile.id,
			archetypeId: 'boutique',
			seed: SEED
		});
		const quiet = estimateOpeningRevenue({
			game: null,
			city: quietCity,
			tileId: quietTile.id,
			archetypeId: 'boutique',
			seed: SEED
		});

		// placeStoreOnTile: staffCapacity += round((footTraffic - 55) / 10).
		expect(busy.capacityUnitsPerDay).toBeGreaterThan(quiet.capacityUnitsPerDay);
		const busyDesired = busy.perProduct[0]!.desiredUnitsPerDay;
		const quietDesired = quiet.perProduct[0]!.desiredUnitsPerDay;
		expect(busyDesired).toBeGreaterThan(quietDesired);
		expect(busy.projectedDailyRevenue).toBeGreaterThan(quiet.projectedDailyRevenue);
	});

	test('stronger competitors lower the entrant share and the estimate', () => {
		const city = makeDemandBoundCity({ demand: 1, footTraffic: 60, customerFit: 60 });
		const game = found('convenience', city);
		const tile = city.tiles.find(
			(candidate) =>
				candidate.id !== game.stores[0]!.tileId &&
				isRetailFootprintAvailable(city, candidate, game.stores)
		)!;
		const strongRival = (id: string): MarketCompetitor => ({
			id,
			name: `Strong Rival ${id}`,
			cityId: 'harbor-city',
			location: { neighborhoodId: 'downtown', x: 0, y: 0 },
			archetypeId: 'convenience',
			reputation: 95,
			pricePosture: 'discount',
			productFocus: ['beverages'],
			brandIds: ['budget-bay'],
			status: 'active'
		});
		const baseline = estimateOpeningRevenue({
			game,
			city,
			tileId: tile.id,
			archetypeId: 'convenience',
			seed: SEED
		});
		const contested = estimateOpeningRevenue({
			game: {
				...game,
				competitors: [strongRival('rival-strong-1'), strongRival('rival-strong-2')]
			},
			city,
			tileId: tile.id,
			archetypeId: 'convenience',
			seed: SEED
		});

		expect(contested.perProduct[0]!.entrantShare).toBeLessThan(
			baseline.perProduct[0]!.entrantShare
		);
		expect(contested.perProduct[0]!.desiredUnitsPerDay).toBeLessThan(
			baseline.perProduct[0]!.desiredUnitsPerDay
		);
		expect(contested.projectedDailyRevenue).toBeLessThan(baseline.projectedDailyRevenue);
	});

	test('the forecast refills to the entrant effective inventory policy (HPA-1199 step 2)', () => {
		expect.assertions(9);
		// Comparable fixture shared with the refill/planner specs: snacks with
		// stored Par 10/25 and ZERO stock at the day-7 refill check, in a
		// demand-saturated city. The day-7 engine refill IS the effective
		// target 19/25/31 — snacks have no waste/shrink and the day-14 refill
		// stays unsold, so unitsSold = initialStock (0) + day7 refill, the
		// same quantity the live report adds and the planner pins.
		const city = makeDemandBoundCity({ demand: 30, footTraffic: 300, customerFit: 150 });
		const game = found('convenience', city);
		const tile = city.tiles.find(
			(candidate) =>
				candidate.id !== game.stores[0]!.tileId &&
				isRetailFootprintAvailable(city, candidate, game.stores)
		)!;
		const fixtureProduct: StoreProduct = {
			productId: 'snacks',
			brandId: 'common-ground',
			lots: [],
			reorderThreshold: 10,
			targetStock: 25,
			sellingPrice: 8
		};
		const estimateFor = (
			inventory: 'lean' | 'balanced' | 'generous',
			lots: StoreProduct['lots'] = []
		) => {
			const base = projectExpansionEntrant(game, tile, 'convenience');
			const entrant = { ...base.entrant, products: [{ ...fixtureProduct, lots }] };
			const entrantGame: GameState = {
				...base.entrantGame,
				policy: { ...base.entrantGame.policy, inventory },
				stores: [entrant]
			};
			return estimateOpeningForEntrant({
				entrantGame,
				entrant,
				city,
				tile,
				archetypeId: 'convenience'
			});
		};

		const lean = estimateFor('lean');
		const balanced = estimateFor('balanced');
		const generous = estimateFor('generous');

		// The shelves start empty in every sibling fixture (zero stock at the
		// refill check) — policy never seeds them.
		expect(lean.perProduct[0]!.initialStockUnits).toBe(0);
		expect(balanced.perProduct[0]!.initialStockUnits).toBe(0);
		expect(generous.perProduct[0]!.initialStockUnits).toBe(0);
		// The SAME refill quantity the refill and planner specs pin for this
		// stored base comes out of the forecast's own day-7 engine check.
		const day7Refill = (estimate: ReturnType<typeof estimateOpeningRevenue>) =>
			estimate.perProduct[0]!.unitsSold - estimate.perProduct[0]!.initialStockUnits;
		expect(day7Refill(lean)).toBe(19);
		expect(day7Refill(balanced)).toBe(25);
		expect(day7Refill(generous)).toBe(31);

		// Sibling check with a POSITIVE opening lot: policy never drops or
		// rescales existing stock — the founding lot carries into the
		// estimate intact under all three tiers (the forecast only ever adds
		// the day-7 refill on top of it).
		const openingLot = [{ receivedDay: 1, quantity: 4 }];
		expect(estimateFor('lean', openingLot).perProduct[0]!.initialStockUnits).toBe(4);
		expect(estimateFor('balanced', openingLot).perProduct[0]!.initialStockUnits).toBe(4);
		expect(estimateFor('generous', openingLot).perProduct[0]!.initialStockUnits).toBe(4);
	});
});

describe('estimateOpeningForEntrant', () => {
	const SEED = 20260503;

	test('accepts precomputed demand pools and returns bit-identical estimates', () => {
		const city = generateCity({
			id: 'harbor-city',
			name: 'Harbor City',
			width: 20,
			height: 20,
			seed: SEED
		});
		// Deterministic sample across the map: pools must not depend on the
		// entrant's tile, so the parametrized path equals the self-computing
		// path on every tile.
		const tiles = city.tiles.filter(isTileBuildable).filter((_, index) => index % 7 === 0);
		expect(tiles.length).toBeGreaterThan(8);

		// Founding base and an existing game are tile-independent; derive once.
		const base = deriveFoundingBase({ archetypeId: 'boutique', city, seed: SEED });
		const founded = createFoundingGameAtTile({
			archetypeId: 'convenience',
			city,
			tileId: tiles[0]!.id,
			seed: SEED
		});

		for (const tile of tiles) {
			// Founding path: entrant derived from the tile-independent base.
			const entrant = placeStoreOnTile(base.baseStore, tile);
			const entrantGame = { ...base.game, stores: [entrant] };
			expect(
				estimateOpeningForEntrant({
					entrantGame,
					entrant,
					city,
					tile,
					archetypeId: 'boutique',
					pools: buildCityDemandPools(entrantGame, city)
				})
			).toEqual(
				estimateOpeningForEntrant({ entrantGame, entrant, city, tile, archetypeId: 'boutique' })
			);

			// Expansion path: entrant projected from an existing game.
			const projected = projectExpansionEntrant(founded, tile, 'grocery');
			expect(
				estimateOpeningForEntrant({
					...projected,
					city,
					tile,
					archetypeId: 'grocery',
					pools: buildCityDemandPools(projected.entrantGame, city)
				})
			).toEqual(estimateOpeningForEntrant({ ...projected, city, tile, archetypeId: 'grocery' }));
		}
	});
});
