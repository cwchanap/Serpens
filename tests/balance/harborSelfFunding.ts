/**
 * HPA-1147 Harbor self-funding diagnostic harness (Task 1). Reusable day-1
 * setup — open a second Harbor City store through the native open command and
 * the existing staffing playbook — plus one fixed 63-day `idle` run per
 * (seed, arm) that records native receipts. The engine stays the sole
 * authority: every state change goes through `applyGameCommand`; this harness
 * only records what the natives did.
 *
 * Arms share an identical matched start: `control` keeps the founding
 * inventory targets, `treatment` raises bottled-water and snacks to 450/400
 * in both stores. A later task layers the pure verdict and the Node CLI on
 * top of these exports; nothing here prints or decides pass/fail.
 */

import { getLifetimeRepaymentHistory, getTotalAmountDue, hasLoanArrears } from '$lib/game/finance';
import { calculateStockHealth, getStoreProductStock } from '$lib/game/stock';
import { calculateMonthlyPayroll, summarizeStoreStaffing } from '$lib/game/staffing';
import type { GameState, ProductId, Store } from '$lib/game/types';
import { applyGameCommand } from '$lib/scenarios/runtime';
import {
	bestExpansionCandidate,
	createFoundingGame,
	runBot,
	runStaffingPlaybook,
	type BotLedger
} from './bots';

export type HarborArm = 'control' | 'treatment';

export const HARBOR_SEEDS = [20260503, 20260515] as const;

/** Fixed diagnostic window: native ticks close reports 1..63. */
const HARBOR_RUN_DAYS = 63;
/** Both arms unconditionally attempt the founding-store upgrade on this day. */
const HARBOR_UPGRADE_DAY = 62;

const HARBOR_CITY_ID = 'harbor-city';
const HARBOR_ARCHETYPE_ID = 'convenience' as const;
/** Convenience level-1 catalog prefix order: bottled-water, then snacks. */
const HARBOR_WATER_PRODUCT_ID = 'bottled-water';
const HARBOR_SNACKS_PRODUCT_ID = 'snacks';
const HARBOR_TARGET_PRODUCT_IDS = [HARBOR_WATER_PRODUCT_ID, HARBOR_SNACKS_PRODUCT_ID] as const;
const HARBOR_WATER_TARGET = 450;
const HARBOR_SNACKS_TARGET = 400;

/** One day-1 opened store's post-setup state, read back through native helpers. */
export interface HarborStoreSetupReceipt {
	id: string;
	tileId: string;
	level: number;
	coverage: number;
	shortage: { manager: number; general: number };
	openingLots: { productId: ProductId; quantity: number }[];
}

export interface SetupReceipt {
	day: number;
	/** Cash the whole setup moved out (open-command debit plus any other native cash change). */
	debit: number;
	cashAfter: number;
	stores: HarborStoreSetupReceipt[];
	monthlyPayroll: number;
	loans: { id: string; purpose: string; remainingPrincipal: number }[];
	/** Native finance observations the verdict deltas against the end-of-run state. */
	totalAmountDue: number;
	hasArrears: boolean;
	repaymentHistory: ReturnType<typeof getLifetimeRepaymentHistory>;
	reportsLength: number;
	industrialBuildings: number;
	recurringRoutes: number;
	managerDelegations: number;
	progressionClaims: number;
}

export interface UpgradeReceipt {
	day: number;
	ok: boolean;
	changed: boolean;
	levelBefore: number;
	levelAfter: number;
	cashBefore: number;
	cashAfter: number;
}

export interface InventoryTargetCommandReceipt {
	storeId: string;
	productId: ProductId;
	reorderThreshold: number;
	targetStock: number;
}

export interface TargetsReceipt {
	commands: InventoryTargetCommandReceipt[];
}

export type ArmResult =
	| {
			status: 'complete';
			seed: number;
			arm: HarborArm;
			game: GameState;
			setup: SetupReceipt;
			/** Day-1 state captured by the arm's own hook (post-setup, post-targets for treatment). */
			day1: GameState;
			targets?: TargetsReceipt;
			upgrade: UpgradeReceipt;
	  }
	| {
			status: 'invalid';
			seed: number;
			arm: HarborArm;
			reason: string;
			/**
			 * Reports closed when the failure was recorded; 0 proves a pre-tick
			 * failure. `null` when the count was not captured — the failure
			 * happened outside a run hook.
			 */
			reportsAtFailure: number | null;
	  };

/**
 * Harness failure raised inside a run hook, carrying how many reports had
 * closed when it fired — the invalid arm result copies the count so a
 * zero-tick failure is provable by measurement, not just claimed.
 */
class HarborIntegrityError extends Error {
	readonly reportsAtFailure: number;
	constructor(message: string, reportsAtFailure: number) {
		super(message);
		this.name = 'HarborIntegrityError';
		this.reportsAtFailure = reportsAtFailure;
	}
}

export interface GameStateLeafDiff {
	path: string;
	control: unknown;
	treatment: unknown;
}

function sortStoresById(stores: Store[]): Store[] {
	return [...stores].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}

function harborTargetFor(productId: ProductId): number {
	return productId === HARBOR_WATER_PRODUCT_ID ? HARBOR_WATER_TARGET : HARBOR_SNACKS_TARGET;
}

/**
 * Consume a native founded game at day 1: open the best legal Harbor City
 * expansion tile cash-only, then run the existing staffing playbook over both
 * stores with a local typed action ledger. Throws a precise reason on any
 * invalid setup (wrong city, illegal candidate, not fully staffed, unexpected
 * state) — no fallback tile, no waiting, no day advanced.
 */
export function openSecondHarborStore(
	game: GameState,
	seed: number
): { game: GameState; receipt: SetupReceipt } {
	if (game.day !== 1) {
		throw new Error(`setup expects a day-1 founded game, got day ${game.day}`);
	}
	if (game.stores.length !== 1) {
		throw new Error(`setup expects the single founding store, got ${game.stores.length} stores`);
	}
	const candidate = bestExpansionCandidate(game);
	if (!candidate) {
		throw new Error('no legal expansion candidate in any opened retail city');
	}
	if (candidate.city.id !== HARBOR_CITY_ID) {
		throw new Error(
			`best expansion candidate resolved to city ${candidate.city.id}, not ${HARBOR_CITY_ID}`
		);
	}
	const cashBefore = game.cash;
	const opened = applyGameCommand(game, {
		kind: 'openStore',
		tileId: candidate.tile.id,
		archetypeId: HARBOR_ARCHETYPE_ID
	});
	if (!opened.ok) {
		throw new Error(
			`openStore on tile ${candidate.tile.id} was rejected: ${JSON.stringify(opened)}`
		);
	}
	if (!opened.changed) {
		throw new Error(`openStore on tile ${candidate.tile.id} did not change the game`);
	}
	// Local typed action ledger: the staffing playbook only records into it;
	// full coverage is verified against the resulting state below.
	const ledger: BotLedger = {
		seed,
		archetypeId: HARBOR_ARCHETYPE_ID,
		bot: 'idle',
		foundingTileId: game.stores[0]!.tileId,
		foundingCash: game.cash,
		openings: [],
		actions: []
	};
	const staffed = runStaffingPlaybook(opened.game, ledger, game.day);
	for (const store of sortStoresById(staffed.stores)) {
		const summary = summarizeStoreStaffing(staffed, store);
		if (summary.shortage.manager > 0 || summary.shortage.general > 0) {
			throw new Error(
				`store ${store.id} not fully staffed after playbook (manager shortage ${summary.shortage.manager}, general shortage ${summary.shortage.general})`
			);
		}
	}
	assertPostSetupInvariants(staffed);
	return { game: staffed, receipt: buildSetupReceipt(cashBefore, staffed) };
}

function assertPostSetupInvariants(game: GameState): void {
	if (game.day !== 1) {
		throw new Error(`setup advanced the day to ${game.day}`);
	}
	if (game.reports.length !== 0) {
		throw new Error(`setup produced ${game.reports.length} reports`);
	}
	if (game.stores.length !== 2) {
		throw new Error(`setup expected exactly 2 stores, got ${game.stores.length}`);
	}
	const tileIds = new Set<string>();
	for (const store of game.stores) {
		if (store.cityId !== HARBOR_CITY_ID) {
			throw new Error(`store ${store.id} is in city ${store.cityId}, not ${HARBOR_CITY_ID}`);
		}
		if (store.level !== 1) {
			throw new Error(`store ${store.id} is level ${store.level}, expected 1`);
		}
		if (tileIds.has(store.tileId)) {
			throw new Error(`two stores share tile ${store.tileId}`);
		}
		tileIds.add(store.tileId);
	}
	if (game.finance.loans.length !== 1) {
		throw new Error(
			`expected exactly the one founding loan, got ${game.finance.loans.length} loans`
		);
	}
	if (game.finance.loans[0]!.purpose !== 'founding') {
		throw new Error(
			`loan ${game.finance.loans[0]!.id} has purpose ${game.finance.loans[0]!.purpose}, expected founding`
		);
	}
	if (game.industrialBuildings.length !== 0) {
		throw new Error(`setup built ${game.industrialBuildings.length} industrial buildings`);
	}
	if (game.logistics.recurringRoutes.length !== 0) {
		throw new Error(`setup created ${game.logistics.recurringRoutes.length} recurring routes`);
	}
	if (game.managerDelegations.length !== 0) {
		throw new Error(`setup enabled ${game.managerDelegations.length} manager delegations`);
	}
	if (game.progression.claims.length !== 0) {
		throw new Error(`setup claimed ${game.progression.claims.length} progression tiers`);
	}
}

function buildSetupReceipt(cashBefore: number, game: GameState): SetupReceipt {
	return {
		day: game.day,
		debit: cashBefore - game.cash,
		cashAfter: game.cash,
		stores: sortStoresById(game.stores).map((store) => {
			const summary = summarizeStoreStaffing(game, store);
			return {
				id: store.id,
				tileId: store.tileId,
				level: store.level,
				coverage: summary.coverage,
				shortage: { ...summary.shortage },
				openingLots: store.products.map((product) => ({
					productId: product.productId,
					quantity: getStoreProductStock(product)
				}))
			};
		}),
		monthlyPayroll: calculateMonthlyPayroll(game.staff),
		loans: game.finance.loans.map((loan) => ({
			id: loan.id,
			purpose: loan.purpose,
			remainingPrincipal: loan.remainingPrincipal
		})),
		totalAmountDue: getTotalAmountDue(game),
		hasArrears: game.finance.loans.some(hasLoanArrears),
		repaymentHistory: getLifetimeRepaymentHistory(game.finance),
		reportsLength: game.reports.length,
		industrialBuildings: game.industrialBuildings.length,
		recurringRoutes: game.logistics.recurringRoutes.length,
		managerDelegations: game.managerDelegations.length,
		progressionClaims: game.progression.claims.length
	};
}

/**
 * Treatment-only inventory protocol: raise bottled-water and snacks to
 * 450/400 (reorder threshold = target) in both Harbor stores, preserving all
 * other state. Throws if any native command is not applied and effective.
 */
export function applyHarborStockTargets(game: GameState): GameState {
	if (game.stores.length !== 2) {
		throw new Error(`stock targets expect the two Harbor stores, got ${game.stores.length}`);
	}
	let next = game;
	for (const store of sortStoresById(next.stores)) {
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const target = harborTargetFor(productId);
			const result = applyGameCommand(next, {
				kind: 'updateStoreInventoryTargets',
				storeId: store.id,
				productId,
				reorderThreshold: target,
				targetStock: target
			});
			if (!result.ok) {
				throw new Error(
					`inventory-target command for ${store.id}/${productId} was rejected: ${JSON.stringify(result)}`
				);
			}
			if (!result.changed) {
				throw new Error(
					`inventory-target command for ${store.id}/${productId} did not change the game`
				);
			}
			next = result.game;
		}
	}
	return next;
}

function buildTargetsReceipt(game: GameState): TargetsReceipt {
	return {
		commands: sortStoresById(game.stores).flatMap((store) =>
			HARBOR_TARGET_PRODUCT_IDS.map((productId) => {
				const target = harborTargetFor(productId);
				return {
					storeId: store.id,
					productId,
					reorderThreshold: target,
					targetStock: target
				};
			})
		)
	};
}

/** Unconditional day-62 founding-store upgrade attempt, recorded as a receipt. */
function upgradeFoundingStore(state: GameState): { game: GameState; receipt: UpgradeReceipt } {
	const foundingStore = sortStoresById(state.stores)[0]!;
	const result = applyGameCommand(state, { kind: 'upgradeStore', storeId: foundingStore.id });
	if (!result.ok) {
		throw new Error(`upgradeStore on ${foundingStore.id} was rejected: ${JSON.stringify(result)}`);
	}
	const storeAfter = result.game.stores.find((store) => store.id === foundingStore.id)!;
	return {
		game: result.game,
		receipt: {
			day: HARBOR_UPGRADE_DAY,
			ok: result.ok,
			changed: result.changed,
			levelBefore: foundingStore.level,
			levelAfter: storeAfter.level,
			cashBefore: state.cash,
			cashAfter: result.game.cash
		}
	};
}

/** Narrow seam for failure injection: the day-1 setup a run/matrix consumes. */
type HarborSetup = typeof openSecondHarborStore;

/**
 * One fixed native run: `runBot('idle', 'convenience', seed, 63, onDay)` —
 * day 1 runs the setup helper (plus the treatment targets), validates the
 * resulting states against the optional `expected` matched-start snapshots
 * (hook runs before `advanceDay`, so a mismatch fails the arm with zero
 * ticks), and captures the post-setup day-1 snapshot; day 62 issues the
 * founding-store upgrade unconditionally. A thrown setup/integrity failure is
 * caught and returned as `{ status: 'invalid', reason, reportsAtFailure }
 * without ticking; hook-raised failures carry the measured reports-closed
 * count (0 proves the arm died before the first tick), while a failure
 * outside the hooks records `null` — the count was never captured. The
 * `setup` parameter is a narrow test seam (defaults to the real helper); the
 * `expected` parameter is the preflight seam the matrix hands in; no other
 * injection exists.
 */
export function runHarborSelfFundingArm(
	seed: number,
	arm: HarborArm,
	setup: HarborSetup = openSecondHarborStore,
	expected?: MatchedStartPreflight
): ArmResult {
	try {
		let setupReceipt: SetupReceipt | undefined;
		let day1: GameState | undefined;
		let targets: TargetsReceipt | undefined;
		let upgrade: UpgradeReceipt | undefined;
		const { game } = runBot('idle', HARBOR_ARCHETYPE_ID, seed, HARBOR_RUN_DAYS, (state, day) => {
			try {
				if (day === 1) {
					const opened = setup(state, seed);
					setupReceipt = opened.receipt;
					let staged = opened.game;
					// Pre-tick integrity: both arms' post-setup state must equal the
					// expected control snapshot; the throw lands before advanceDay.
					if (expected) {
						assertHookStateMatches(seed, arm, 'post-setup', staged, expected.control);
					}
					if (arm === 'treatment') {
						staged = applyHarborStockTargets(staged);
						targets = buildTargetsReceipt(staged);
						if (expected) {
							assertHookStateMatches(seed, arm, 'post-targets', staged, expected.treatment);
						}
					}
					day1 = staged;
					return staged;
				}
				if (day === HARBOR_UPGRADE_DAY) {
					const attempt = upgradeFoundingStore(state);
					upgrade = attempt.receipt;
					return attempt.game;
				}
				return state;
			} catch (error) {
				// Tag every hook failure with the reports closed so far, so the
				// invalid result proves its tick count by measurement.
				if (error instanceof HarborIntegrityError) throw error;
				throw new HarborIntegrityError(
					error instanceof Error ? error.message : String(error),
					state.reports.length
				);
			}
		});
		if (!setupReceipt || !day1 || !upgrade) {
			throw new HarborIntegrityError(
				'day-1 setup or day-62 upgrade hook did not run',
				game.reports.length
			);
		}
		return {
			status: 'complete',
			seed,
			arm,
			game,
			setup: setupReceipt,
			day1,
			...(targets ? { targets } : {}),
			upgrade
		};
	} catch (error) {
		return {
			status: 'invalid',
			seed,
			arm,
			reason: error instanceof Error ? error.message : String(error),
			reportsAtFailure: error instanceof HarborIntegrityError ? error.reportsAtFailure : null
		};
	}
}

/**
 * Both arms of every declared seed, in fixed order, gated by the matched-start
 * preflight; each arm also re-validates its day-1 hook state against the
 * preflight snapshots BEFORE the first tick. Never throws: the gate's
 * setup/target/integrity work and each arm's run are wrapped so any failure is
 * recorded as `{ status: 'invalid', seed, arm, reason }` for the affected
 * arm(s) while the other arms still run. The `setup` parameter is a narrow
 * test seam (defaults to the real helper).
 */
export function runHarborSelfFundingMatrix(
	setup: HarborSetup = openSecondHarborStore
): ArmResult[] {
	const results: ArmResult[] = [];
	for (const seed of HARBOR_SEEDS) {
		results.push(...runSeedArms(seed, setup));
	}
	return results;
}

function runSeedArms(seed: number, setup: HarborSetup): ArmResult[] {
	try {
		const gate = evaluateMatchedStartGate(seed, setup);
		if (!gate.ok) {
			// The gate runs entirely before any tick, so both arms died at zero.
			return [
				invalidArm(seed, 'control', gate.reason, 0),
				invalidArm(seed, 'treatment', gate.reason, 0)
			];
		}
		const control = runHarborSelfFundingArm(seed, 'control', setup, gate.preflight);
		const treatment = runHarborSelfFundingArm(seed, 'treatment', setup, gate.preflight);
		const hookMismatch = findDay1SnapshotMismatch(gate.preflight, control, treatment);
		if (hookMismatch) {
			// Belt-and-braces replacement: these arms ran to completion, so the
			// recorded count is the full report history they actually ticked.
			return [
				invalidArm(seed, 'control', hookMismatch, completedReports(control)),
				invalidArm(seed, 'treatment', hookMismatch, completedReports(treatment))
			];
		}
		return [control, treatment];
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		return [invalidArm(seed, 'control', reason, 0), invalidArm(seed, 'treatment', reason, 0)];
	}
}

function invalidArm(
	seed: number,
	arm: HarborArm,
	reason: string,
	reportsAtFailure: number
): ArmResult {
	return { status: 'invalid', seed, arm, reason, reportsAtFailure };
}

/** Reports a result reached: the full history for completed arms, 0 otherwise. */
function completedReports(result: ArmResult): number {
	return result.status === 'complete' ? result.game.reports.length : 0;
}

/**
 * Deep leaf diff of two game states: walks plain objects/arrays by path and
 * reports every leaf pair that is not `Object.is`-equal. Paths are
 * dot-separated keys/indices (`stores.0.products.1.targetStock`).
 */
export function diffGameStateLeaves(control: GameState, treatment: GameState): GameStateLeafDiff[] {
	const diffs: GameStateLeafDiff[] = [];
	walkLeaves(control, treatment, '', diffs);
	return diffs;
}

function walkLeaves(
	control: unknown,
	treatment: unknown,
	path: string,
	diffs: GameStateLeafDiff[]
): void {
	if (Array.isArray(control) || Array.isArray(treatment)) {
		// Strict arrays: both sides must be arrays AND equally long before any
		// key comparison, so `[]` never equals `{}` and different lengths
		// always differ.
		if (
			!Array.isArray(control) ||
			!Array.isArray(treatment) ||
			control.length !== treatment.length
		) {
			diffs.push({ path, control, treatment });
			return;
		}
	}
	if (isBranch(control) && isBranch(treatment)) {
		const controlKeys = Object.keys(control).sort();
		const treatmentKeys = Object.keys(treatment).sort();
		// Strict own-key sets, shared by objects AND arrays: a hole never
		// equals an own key set to `undefined`, and non-index keys on arrays
		// never vanish.
		if (
			controlKeys.length !== treatmentKeys.length ||
			controlKeys.some((key, index) => key !== treatmentKeys[index])
		) {
			diffs.push({ path, control, treatment });
			return;
		}
		for (const key of controlKeys) {
			walkLeaves(
				(control as Record<string, unknown>)[key],
				(treatment as Record<string, unknown>)[key],
				path ? `${path}.${key}` : key,
				diffs
			);
		}
		return;
	}
	if (!Object.is(control, treatment)) {
		diffs.push({ path, control, treatment });
	}
}

function isBranch(value: unknown): value is Record<string, unknown> {
	return (
		typeof value === 'object' &&
		value !== null &&
		(value.constructor === Object || Array.isArray(value))
	);
}

function resolvePath(root: unknown, path: string): unknown {
	return path.split('.').reduce<unknown>((node, key) => {
		if (node === null || typeof node !== 'object') return undefined;
		return (node as Record<string, unknown>)[key];
	}, root);
}

/**
 * Expected day-1 matched-start snapshots produced by the seed-level preflight
 * (`control`: post-setup; `treatment`: post-setup plus targets). Each arm
 * validates its own hook state against them BEFORE the first tick.
 */
export interface MatchedStartPreflight {
	control: GameState;
	treatment: GameState;
}

type MatchedStartGate =
	| { ok: true; preflight: MatchedStartPreflight }
	| { ok: false; reason: string };

/**
 * Seed-level matched-start integrity, checked on the ACTUAL day-1 states
 * before any tick: both post-setup snapshots (built from the same founded
 * game) must deep-equal pre-edit; after applying the treatment targets the
 * control-vs-treatment diff must be EXACTLY the pinned eight threshold/target
 * leaves with the exact 450/400 values plus the two stores' derived
 * `stockHealth` leaves; and `stockHealth` must equal `calculateStockHealth`
 * for every store in both arms.
 */
function evaluateMatchedStartGate(seed: number, setup: HarborSetup): MatchedStartGate {
	const founded = createFoundingGame(HARBOR_ARCHETYPE_ID, seed).game;
	const control = setup(founded, seed).game;
	const treatmentBeforeTargets = setup(founded, seed).game;
	const preEditDiffs = diffGameStateLeaves(control, treatmentBeforeTargets);
	if (preEditDiffs.length > 0) {
		const first = preEditDiffs[0]!;
		return {
			ok: false,
			reason: `pre-edit snapshots differ at ${first.path} (${stringifyLeaf(first.control)} vs ${stringifyLeaf(first.treatment)})`
		};
	}
	const treatment = applyHarborStockTargets(treatmentBeforeTargets);
	const diffs = diffGameStateLeaves(control, treatment);
	const expectedPaths = expectedMatchedStartDiffPaths(control);
	const actualPaths = diffs.map((diff) => diff.path).sort();
	if (
		actualPaths.length !== expectedPaths.length ||
		actualPaths.some((path, index) => path !== expectedPaths[index])
	) {
		return {
			ok: false,
			reason: `matched-start diff paths [${actualPaths.join(', ')}] do not equal the pinned target leaves [${expectedPaths.join(', ')}]`
		};
	}
	for (const diff of diffs) {
		if (diff.path.endsWith('.stockHealth')) continue;
		const productId = (resolvePath(control, parentPath(diff.path)) as { productId?: ProductId })
			.productId;
		if (diff.treatment !== harborTargetFor(productId!)) {
			return {
				ok: false,
				reason: `matched-start target at ${diff.path} is ${stringifyLeaf(diff.treatment)}, expected ${harborTargetFor(productId!)}`
			};
		}
	}
	for (const [armName, arm] of [
		['control', control],
		['treatment', treatment]
	] as const) {
		for (const store of arm.stores) {
			const expectedHealth = calculateStockHealth(store.products);
			if (store.stockHealth !== expectedHealth) {
				return {
					ok: false,
					reason: `arm ${armName} store ${store.id} stockHealth ${store.stockHealth} does not equal calculateStockHealth (${expectedHealth})`
				};
			}
		}
	}
	return { ok: true, preflight: { control, treatment } };
}

/** Exactly the eight pinned threshold/target leaves plus both stores' `stockHealth`. */
function expectedMatchedStartDiffPaths(control: GameState): string[] {
	const paths: string[] = [];
	control.stores.forEach((store, storeIndex) => {
		store.products.forEach((product, productIndex) => {
			if ((HARBOR_TARGET_PRODUCT_IDS as readonly string[]).includes(product.productId)) {
				paths.push(`stores.${storeIndex}.products.${productIndex}.reorderThreshold`);
				paths.push(`stores.${storeIndex}.products.${productIndex}.targetStock`);
			}
		});
		paths.push(`stores.${storeIndex}.stockHealth`);
	});
	return paths.sort();
}

/**
 * Belt-and-braces behind the arms' pre-tick check: each completed arm's
 * hook-captured day-1 snapshot must deep-equal the preflight's validated
 * snapshot (control: post-setup; treatment: post-setup plus targets).
 */
function findDay1SnapshotMismatch(
	preflight: MatchedStartPreflight,
	control: ArmResult,
	treatment: ArmResult
): string | null {
	for (const [result, expected] of [
		[control, preflight.control],
		[treatment, preflight.treatment]
	] as const) {
		if (result.status !== 'complete') continue;
		const hookDiffs = diffGameStateLeaves(expected, result.day1);
		if (hookDiffs.length > 0) {
			return `arm ${result.arm} day-1 snapshot diverges from the matched-start preflight at ${hookDiffs[0]!.path}`;
		}
	}
	return null;
}

/**
 * Pre-tick arm integrity: the hook's actual day-1 state must deep-equal (via
 * the strict comparator) the preflight's validated snapshot for its stage —
 * control: post-setup; treatment: post-setup (pre-targets, equal to the
 * control baseline) and post-targets. Raises `HarborIntegrityError` carrying
 * the reports closed at raise time (0 before the first tick) so the arm is
 * recorded invalid with a provable tick count before day 1 advances.
 */
function assertHookStateMatches(
	seed: number,
	arm: HarborArm,
	stage: 'post-setup' | 'post-targets',
	actual: GameState,
	expected: GameState
): void {
	const diffs = diffGameStateLeaves(expected, actual);
	if (diffs.length > 0) {
		throw new HarborIntegrityError(
			`seed ${seed} arm ${arm} ${stage} state diverges from the matched-start expectation at ${diffs[0]!.path}`,
			actual.reports.length
		);
	}
}

function parentPath(path: string): string {
	return path.slice(0, path.lastIndexOf('.'));
}

function stringifyLeaf(value: unknown): string {
	return JSON.stringify(value) ?? String(value);
}
