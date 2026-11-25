/**
 * HPA-1199 UAT #1 — default stock sizing against the seven-day import cycle.
 *
 * Refills only run when day % 7 === 0 and only while stock is below the
 * reorder threshold (retailSupply.ts). The Harbor City electronics anchor
 * (seed 20260503, tile 32-20, 28 days) is the pinned UAT reproduction: under
 * the pre-fix defaults it produced 20 zero-revenue days and ~3,000 units of
 * stockout-lost demand; the interim 550 defaults fixed that (0/0) but broke
 * Gate A viability/managed-vs-idle/forecast and the tier-1 idle bound, so
 * Task 9 retuned the defaults to 150/75/150 (stock.ts) — measured 16
 * zero-revenue days and 2,369 stockout-lost units on this anchor. The
 * founding lot is still sized to the target, but it can run dry before a
 * check-day on high-demand tiles: that residual empty-shelf window is the
 * accepted, disclosed retune tradeoff, not a regression.
 */
import { describe, expect, test } from 'vitest';
import { ARCHETYPES } from './archetypes';
import { getTotalDebt } from './finance';
import { createFoundingGameAtTile } from './placement';
import { simulateDay } from './simulateDay';
import { createStoreProduct, getStoreProductStock } from './stock';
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

describe('HPA-1199 policy-scaled effective stock levels (anchor trace)', () => {
	// Step 2 trace on the same anchor: identical games differing ONLY in the
	// inventory policy. Effective factors lean 0.75 / generous 1.25 (stock.ts).
	function runDaysWithPolicy(inventory: 'lean' | 'balanced' | 'generous', days: number): GameState {
		let game = { ...foundAtAnchorTile('electronics'), policy: { ...DEFAULT_POLICY, inventory } };
		for (let index = 0; index < days; index += 1) {
			game = simulateDay(game);
		}
		return game;
	}

	function endingStock(game: GameState): number {
		return game.stores[0]!.products.reduce(
			(sum, product) => sum + getStoreProductStock(product),
			0
		);
	}

	test.each(['lean', 'balanced', 'generous'] as const)(
		'%s anchor trace stays healthy',
		(inventory) => {
			// foundAtAnchorTile contributes 2 internal assertions; 4 total.
			expect.assertions(4);
			const game = runDaysWithPolicy(inventory, TRACE_DAYS);
			const reports = game.reports.slice(-TRACE_DAYS);
			const zeroRevenueDays = reports.filter((report) => report.revenue === 0).length;
			const wasteUnits = reports.reduce(
				(sum, report) =>
					sum +
					report.storeReports.reduce(
						(storeSum, storeReport) =>
							storeSum +
							storeReport.productReports.reduce((units, product) => units + product.wasteUnits, 0),
						0
					),
				0
			);
			// Recorded for the task report: factor-choice evidence.
			console.log(
				`[anchor ${inventory}] ending-stock=${endingStock(game)} stored-targets=${sumTargetStock(game.stores[0]!.products)} zero-revenue-days=${zeroRevenueDays} waste-units=${wasteUnits} import-spend=${reports.reduce((sum, report) => sum + report.importSpend, 0)} revenue=${reports.reduce((sum, report) => sum + report.revenue, 0)} cash=${game.cash.toFixed(2)}`
			);

			expect(zeroRevenueDays).toBeLessThan(20);
			// No dead stock piles up under any policy tier (Deep included).
			expect(wasteUnits).toBe(0);
		}
	);

	test('ending stock orders lean < balanced < generous; stored Par base untouched', () => {
		// foundAtAnchorTile runs 4× below (2 internal assertions each) + 5 here.
		expect.assertions(13);
		const lean = runDaysWithPolicy('lean', TRACE_DAYS);
		const balanced = runDaysWithPolicy('balanced', TRACE_DAYS);
		const generous = runDaysWithPolicy('generous', TRACE_DAYS);

		expect(endingStock(lean)).toBeLessThan(endingStock(balanced));
		expect(endingStock(balanced)).toBeLessThan(endingStock(generous));
		// Policy switching never writes products: all three games keep the same
		// stored Par targets as the founding mix.
		const foundingTargets = sumTargetStock(foundAtAnchorTile('electronics').stores[0]!.products);
		expect(sumTargetStock(lean.stores[0]!.products)).toBe(foundingTargets);
		expect(sumTargetStock(balanced.stores[0]!.products)).toBe(foundingTargets);
		expect(sumTargetStock(generous.stores[0]!.products)).toBe(foundingTargets);
	});
});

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
		// Task 9 retune (150): the founding lot can run dry before a check-day on
		// this high-demand anchor — measured 2,369 stockout-lost units (vs ~3,000
		// under the pre-fix base; the interim 550 default pinned this at 0 and
		// was reverted for Gate A compliance). The pin stays an upper bound, not
		// a zero-stockout guarantee.
		expect(
			stockoutLostUnits,
			'must not lose more stockout demand than the pre-fix base (~3,000 units)'
		).toBeLessThan(3000);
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

	test('first import spend lands on day 7', () => {
		const game = runDays('electronics', 7);
		const reports = game.reports.slice(-7);
		const importSpend = reports.reduce((sum, report) => sum + report.importSpend, 0);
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
		'%s anchor trace keeps zero-revenue days under the UAT pin under the retuned defaults',
		(archetypeId) => {
			// Task 9 retune: the 550-era "targets cover a capacity-bound week"
			// invariant is intentionally gone — Gate A and the tier-1 idle bound
			// require the smaller 150/75/150 defaults (see stock.ts). The binding
			// UAT #1 acceptance is the < 20 zero-revenue-day pin, held per
			// archetype (measured at 150: convenience 16, boutique 17,
			// electronics 16, grocery 8).
			const simulated = runDays(archetypeId, TRACE_DAYS);
			const reports = simulated.reports.slice(-TRACE_DAYS);
			const zeroRevenueDays = reports.filter((report) => report.revenue === 0).length;
			expect(zeroRevenueDays).toBeLessThan(20);
		}
	);
});
