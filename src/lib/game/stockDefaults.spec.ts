/**
 * HPA-1199 UAT #1 — default stock sizing against the seven-day import cycle.
 *
 * Refills only run when day % 7 === 0 and only while stock is below the
 * reorder threshold (retailSupply.ts), so `createStoreProduct` defaults must
 * size the founding lot to cover the whole first cycle and keep the target
 * above a full capacity-bound week for every archetype. The Harbor City
 * electronics anchor (seed 20260503, tile 32-20, 28 days) is the pinned UAT
 * reproduction: under the pre-fix defaults it produced 20 zero-revenue days
 * and ~3,000 units of stockout-lost demand.
 */
import { describe, expect, test } from 'vitest';
import { ARCHETYPES } from './archetypes';
import { getTotalDebt } from './finance';
import { createFoundingGameAtTile } from './placement';
import { REPLENISHMENT_INTERVAL_DAYS } from './retailSupply';
import { summarizeStoreStaffing } from './staffing';
import { projectStoreSalesCapacity, simulateDay } from './simulateDay';
import { createStoreProduct } from './stock';
import { createNewGame, DEFAULT_POLICY } from './state';
import type { ArchetypeId, GameState, StoreProduct } from './types';

const SEED = 20260503;
const ANCHOR_TILE_ID = 'harbor-city-32-20';
const TRACE_DAYS = 28;

function foundAtAnchorTile(archetypeId: ArchetypeId): GameState {
	const base = createNewGame(archetypeId, SEED);
	const city = base.cities.find((candidate) => candidate.id === 'harbor-city');
	expect(city, 'harbor-city exists in a fresh game').toBeDefined();
	expect(
		city!.tiles.some((tile) => tile.id === ANCHOR_TILE_ID),
		'anchor tile harbor-city-32-20 exists'
	).toBe(true);
	return createFoundingGameAtTile({
		archetypeId,
		city: city!,
		tileId: ANCHOR_TILE_ID,
		seed: SEED
	});
}

function runDays(archetypeId: ArchetypeId, days: number): GameState {
	let game = foundAtAnchorTile(archetypeId);
	for (let index = 0; index < days; index += 1) {
		game = simulateDay(game);
	}
	return game;
}

function sumImportedUnits(report: GameState['reports'][number]): number {
	return report.storeReports.reduce(
		(storeSum, storeReport) =>
			storeSum +
			storeReport.productReports.reduce((units, product) => units + product.importedUnits, 0),
		0
	);
}

function sumStockoutLostDemand(report: GameState['reports'][number]): number {
	return report.storeReports.reduce(
		(storeSum, storeReport) =>
			storeSum +
			storeReport.productReports.reduce(
				(units, product) => units + (product.stockoutLostDemand ?? 0),
				0
			),
		0
	);
}

function sumTargetStock(products: StoreProduct[]): number {
	return products.reduce((sum, product) => sum + product.targetStock, 0);
}

describe('HPA-1199 default stock sizing (Harbor City anchor trace)', () => {
	test('electronics anchor covers the weekly import cycle: fewer than 20 zero-revenue days', () => {
		const game = runDays('electronics', TRACE_DAYS);
		const reports = game.reports.slice(-TRACE_DAYS);
		expect(reports).toHaveLength(TRACE_DAYS);
		expect(reports[0]!.day).toBe(1);

		const totalRevenue = reports.reduce((sum, report) => sum + report.revenue, 0);
		const zeroRevenueDays = reports.filter((report) => report.revenue === 0).length;
		const importedUnits = reports.reduce((sum, report) => sum + sumImportedUnits(report), 0);
		const importSpend = reports.reduce((sum, report) => sum + report.importSpend, 0);
		const stockoutLostUnits = reports.reduce(
			(sum, report) => sum + sumStockoutLostDemand(report),
			0
		);
		const debtAdjustedCash = game.cash - getTotalDebt(game);

		// Recorded for the task report (not asserted beyond the coverage gates).
		console.log(
			[
				`[anchor electronics seed ${SEED} tile ${ANCHOR_TILE_ID} ${TRACE_DAYS}d]`,
				`revenue=${totalRevenue.toFixed(2)}`,
				`zero-revenue-days=${zeroRevenueDays}`,
				`imported-units=${importedUnits}`,
				`import-spend=${importSpend.toFixed(2)}`,
				`stockout-lost-units=${stockoutLostUnits}`,
				`debt-adjusted-cash=${debtAdjustedCash.toFixed(2)}`
			].join(' ')
		);

		expect(zeroRevenueDays, 'UAT #1: zero-revenue days must drop below 20').toBeLessThan(20);
		expect(stockoutLostUnits, 'the default mix must not run dry between weekly checks').toBe(0);
	});

	test('refills land exactly on check days 7/14/21/28 and nowhere else', () => {
		const game = runDays('electronics', TRACE_DAYS);
		const reports = game.reports.slice(-TRACE_DAYS);
		const checkDays = [7, 14, 21, 28];

		for (const report of reports) {
			const imported = sumImportedUnits(report);
			if (checkDays.includes(report.day)) {
				expect(imported, `check day ${report.day} refills the store`).toBeGreaterThan(0);
			} else {
				expect(imported, `day ${report.day} must not import`).toBe(0);
			}
		}
	});

	test('debt-adjusted cash after the first oversized founding lot is recorded at day 7', () => {
		const game = runDays('electronics', 7);
		const reports = game.reports.slice(-7);
		const importSpend = reports.reduce((sum, report) => sum + report.importSpend, 0);
		const debtAdjustedCash = game.cash - getTotalDebt(game);
		console.log(
			`[anchor electronics day 7] import-spend=${importSpend.toFixed(2)} debt-adjusted-cash=${debtAdjustedCash.toFixed(2)}`
		);
		expect(reports).toHaveLength(7);
		// The first weekly check lands on day 7: the founding mix has sold down
		// past its thresholds by then, so the first import spend hits that day.
		expect(importSpend).toBeGreaterThan(0);
	});
});

describe('HPA-1199 default product mix per archetype', () => {
	test.each(ARCHETYPES.map((archetype) => [archetype.id] as const))(
		'%s founding mix: first lot covers the cycle, threshold sits under target',
		(archetypeId) => {
			const game = foundAtAnchorTile(archetypeId);
			const store = game.stores[0]!;
			expect(store.products.length, 'founding mix is stocked').toBeGreaterThan(0);

			for (const product of store.products) {
				const initialLot = product.lots[0]!;
				const factoryDefault = createStoreProduct(product.productId);
				// The founding store must stock exactly the createStoreProduct
				// defaults under retune: the mix is materialized through it.
				expect(product.reorderThreshold).toBe(factoryDefault.reorderThreshold);
				expect(product.targetStock).toBe(factoryDefault.targetStock);
				// The founding lot is the only stock until the day-7 check, so it
				// must carry the full first cycle: sized to the target.
				expect(
					initialLot.quantity,
					`${product.productId} first lot covers the cycle (= target)`
				).toBe(product.targetStock);
				expect(initialLot.quantity).toBeGreaterThanOrEqual(product.reorderThreshold);
				expect(
					product.reorderThreshold,
					`${product.productId} threshold stays under target`
				).toBeLessThan(product.targetStock);
				expect(product.reorderThreshold).toBeGreaterThanOrEqual(0);
				expect(product.targetStock).toBeGreaterThanOrEqual(1);
			}
		}
	);

	test.each(ARCHETYPES.map((archetype) => [archetype.id] as const))(
		'%s default targets cover a weekly import cycle at the default sales capacity',
		(archetypeId) => {
			const game = foundAtAnchorTile(archetypeId);
			const store = game.stores[0]!;
			const staffing = summarizeStoreStaffing(game, store);
			const weeklyCapacity =
				projectStoreSalesCapacity({
					staffCapacity: store.staffCapacity,
					staffMorale: store.staffMorale,
					coverage: staffing.coverage,
					averageSkill: staffing.averageSkill,
					averageMorale: staffing.averageMorale,
					policy: DEFAULT_POLICY
				}) * REPLENISHMENT_INTERVAL_DAYS;

			expect(
				sumTargetStock(store.products),
				`${archetypeId} founding mix targets must cover ${REPLENISHMENT_INTERVAL_DAYS} days of capacity-bound selling (${weeklyCapacity} units)`
			).toBeGreaterThanOrEqual(weeklyCapacity);

			// Cross-archetype coverage on the anchor tile: no archetype may repeat
			// the UAT stockout pattern under the shipped defaults.
			const simulated = runDays(archetypeId, TRACE_DAYS);
			const reports = simulated.reports.slice(-TRACE_DAYS);
			const zeroRevenueDays = reports.filter((report) => report.revenue === 0).length;
			const stockoutLostUnits = reports.reduce(
				(sum, report) => sum + sumStockoutLostDemand(report),
				0
			);
			console.log(
				`[${archetypeId} ${TRACE_DAYS}d] zero-revenue-days=${zeroRevenueDays} stockout-lost-units=${stockoutLostUnits}`
			);
			expect(zeroRevenueDays).toBeLessThan(20);
		}
	);
});
