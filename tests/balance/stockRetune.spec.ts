/**
 * HPA-1199 Task 9 stock-default retune regression specs (real runtime).
 *
 * These pin the two Gate-A/progression failures observed empirically at the
 * 550 target multiplier (diagnosis §3b/§3d) against the shipped default
 * constants, through the same real harness bots the official measurements
 * use — no fixtures, no mocks:
 *
 * 1. Tier-1 non-decorative bound (progressionCalibration.ts measurement):
 *    an idle founding store must never reach the tier-1
 *    `local-shop-peak-book-value` goal target. At 550 the automatic weekly
 *    refills kept ~550×w of inventory on the shelves forever, so idle
 *    book value compounded past the goal (measured peak 580875 on the pinned
 *    pair below); at the shipped 150/75/150 defaults it measures 51970.
 * 2. Managed-vs-idle representative pair (measure.ts GATE_A_THRESHOLDS
 *    incomePairDays window): retail-steady management must strictly beat the
 *    idle negative control on days 61–90 operating income. At 550 a lone
 *    unmanaged store was ~breakeven-to-profitable on its own (idle 22278 vs
 *    managed 16374 — the negative control got strong, not management weak);
 *    at 150 the pair measures managed 16336 vs idle −3640.
 *
 * Both runs are deterministic (seeded, no wall-clock inputs); the pinned
 * seed/archetype pairs are the measured worst/representative cases from the
 * Task 9 diagnosis artifacts.
 */
import { describe, expect, it } from 'vitest';
import { PROGRESSION_TIERS } from '$lib/game/progression';
import { runBot } from './bots';

describe('HPA-1199 stock-default retune (real-runtime regressions)', () => {
	it('idle founding store stays under the tier-1 peak-book-value goal', () => {
		const tier1Goal = PROGRESSION_TIERS[0]!.goals.find(
			(goal) => goal.id === 'local-shop-peak-book-value'
		);
		expect(tier1Goal, 'tier-1 peak-book-value goal exists').toBeDefined();
		const target = tier1Goal!.target;

		const idle = runBot('idle', 'boutique', 20260504, 365);
		const peak = idle.game.reports.reduce(
			(peak, report) => Math.max(peak, report.companyBookValueAfter),
			0
		);
		expect(
			peak,
			'idle must not reach the tier-1 goal (progression stays non-decorative)'
		).toBeLessThan(target);
	});

	it('retail-steady beats idle on days 61–90 operating income (representative pair)', () => {
		const from = 61;
		const to = 90;
		const windowIncome = (game: { reports: { day: number; operatingIncome: number }[] }) =>
			game.reports
				.filter((report) => report.day >= from && report.day <= to)
				.reduce((sum, report) => sum + report.operatingIncome, 0);

		const idle = runBot('idle', 'electronics', 20260503, to);
		const managed = runBot('retail-steady', 'electronics', 20260503, to);
		expect(
			windowIncome(managed.game),
			'management must add value over the idle negative control'
		).toBeGreaterThan(windowIncome(idle.game));
	});
});
