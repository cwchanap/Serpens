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
 * in both stores. On top of these exports sits the pre-registered design §5
 * verdict layer (Task 2): `summarizeHarborArm` reads one completed arm's
 * native reports and receipts, `harborSelfFundingVerdict`/`judgeHarborSelfFunding`
 * decide PASS/NO-GO/INVALID against the matched control, and
 * `formatHarborSelfFundingTable` renders the deterministic Markdown table.
 * Importing the module runs nothing and prints nothing; only direct
 * execution (`bun tests/balance/harborSelfFunding.ts`) runs the fixed matrix.
 */

import { pathToFileURL } from 'node:url';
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
	/**
	 * Units the upgrade command added across the store's products
	 * (Σ max(0, lotQtyAfter − lotQtyBefore)), captured in the day-62 hook where
	 * both the pre- and post-command games are in hand. 0 expected: a grant
	 * here would inflate the paid-stock sales bounds.
	 */
	grantedUnits: number;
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
	// A rejected command is recorded, never thrown: a present-but-rejected or
	// accepted-no-op receipt keeps the arm complete (treatment predicate
	// failure; valid matched evidence for the control).
	if (!result.ok) {
		return {
			game: state,
			receipt: {
				day: HARBOR_UPGRADE_DAY,
				ok: false,
				changed: false,
				levelBefore: foundingStore.level,
				levelAfter: foundingStore.level,
				cashBefore: state.cash,
				cashAfter: state.cash,
				grantedUnits: 0
			}
		};
	}
	const storeAfter = result.game.stores.find((store) => store.id === foundingStore.id)!;
	const stockBefore = new Map(
		foundingStore.products.map((product) => [product.productId, getStoreProductStock(product)])
	);
	const grantedUnits = storeAfter.products.reduce(
		(total, product) =>
			total +
			Math.max(0, getStoreProductStock(product) - (stockBefore.get(product.productId) ?? 0)),
		0
	);
	return {
		game: result.game,
		receipt: {
			day: HARBOR_UPGRADE_DAY,
			ok: result.ok,
			changed: result.changed,
			levelBefore: foundingStore.level,
			levelAfter: storeAfter.level,
			cashBefore: state.cash,
			cashAfter: result.game.cash,
			grantedUnits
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

/**
 * A matrix arm that completed its run and carries its native receipts.
 */
export type HarborCompleteArm = Extract<ArmResult, { status: 'complete' }>;

/** Earliest observed import receipt in a run's reports. */
export interface HarborFirstPaidOrder {
	day: number;
	storeId: string;
	productId: ProductId;
	units: number;
	spend: number;
}

/**
 * Per-(store, SKU) paid-provenance accounting for one of the four treatment
 * pairs: paid native import receipts vs free units (opening lots and any
 * other non-paid receipt), and the conservative paid-stock sales lower bound
 * `max(0, cumulativeSold − openingFreeUnits − otherFreeUnits)`.
 */
export interface HarborPaidStockSalesBound {
	storeId: string;
	productId: ProductId;
	paidImportUnits: number;
	paidImportSpend: number;
	openingFreeUnits: number;
	otherFreeUnits: number;
	cumulativeSold: number;
	lowerBound: number;
}

/**
 * One completed arm read in a single pass over `game.reports` plus the
 * setup/upgrade receipts. Cash checkpoints are report `cashAfter` (null when
 * that day's report is missing); the minimum observable cash also folds in
 * every report's `cashBefore` and pre-finance close (`cashBefore +
 * operatingCashFlow`) plus the setup and upgrade command boundaries.
 */
export interface ArmEvidence {
	reportsComplete: boolean;
	cashAt: {
		7: number | null;
		30: number | null;
		60: number | null;
		62: number | null;
		63: number | null;
	};
	minObservableCash: number;
	payrollAt: { 30: number | null; 60: number | null };
	expectedPayroll: number;
	missedPayments: number;
	scheduledPayments: number;
	onTimePayments: number;
	/** End-of-run lifetime repayment counts (display; the deltas above drive the predicate). */
	scheduledPaymentsAtEnd: number;
	onTimePaymentsAtEnd: number;
	terminalArrears: boolean;
	newPrincipalBorrowed: number;
	refinancedPrincipal: number;
	operatingIncomeDays31To60: number;
	totalImportSpend: number;
	firstPaidOrder: HarborFirstPaidOrder | null;
	paidStockSalesBounds: HarborPaidStockSalesBound[];
	productCatalogUnchanged: boolean;
	unexpectedFreeReceipts: number;
	/**
	 * Report rows outside the pinned four pairs: `store/product` for an
	 * unexpected SKU on a setup store, `store/*` for a whole store row that is
	 * not a setup store.
	 */
	unexpectedSkus: string[];
	/**
	 * Evidence-level defects (missing setup/upgrade receipts, wrong store
	 * count, duplicate store ids, missing opening lots) that make the arm
	 * uninterpretable — invalid evidence, never a throw or a substituted zero.
	 */
	invalidReasons: string[];
	upgrade: UpgradeReceipt;
	debtAdjustedCashAt63: number | null;
}

/** Secondary attribution used only when the matched control did not upgrade. */
export interface HarborAttributionExcludingUpgradeDebit {
	treatmentDebtAdjustedCashPlusDebit: number;
	controlDebtAdjustedCash: number;
	delta: number;
}

/** Paired design §5 verdict for one seed's control/treatment arms. */
export interface PairVerdict {
	seed: number;
	pass: boolean;
	failures: string[];
	/**
	 * Evidence-validity violations found on either arm (wrong role, mismatched
	 * seed, incomplete reports, borrow/refinance, unmatched setup receipts,
	 * missing receipts/lots). Non-empty ⇒ the pair is INVALID — an explicit
	 * invalid-evidence reason, never an economic NO-GO.
	 */
	invalidReasons: string[];
	control: ArmEvidence;
	treatment: ArmEvidence;
	/**
	 * Present only when the control did not actually upgrade: treatment's
	 * debt-adjusted close-63 cash with its ACTUAL upgrade debit added back,
	 * against the control. Secondary attribution, printed separately from the
	 * verdict; not part of the predicate.
	 */
	attributionExcludingUpgradeDebit?: HarborAttributionExcludingUpgradeDebit;
}

/** An arm that cannot participate in a paired verdict. */
export interface HarborInvalidArm {
	seed: number;
	arm: HarborArm;
	reason: string;
}

export type HarborJudgmentVerdict = 'PASS' | 'NO-GO' | 'INVALID';

export interface HarborJudgment {
	verdict: HarborJudgmentVerdict;
	pairs: PairVerdict[];
	invalid: HarborInvalidArm[];
}

/** Pre-registered day-62 upgrade cost (level 1→2, pinned by the spec). */
const HARBOR_UPGRADE_COST = 8_000;
const INCOMPLETE_REPORTS_REASON = 'reports are not the complete ordered days 1..63';

function boundKey(storeId: string, productId: ProductId): string {
	return `${storeId}|${productId}`;
}

/** Same productIds per store, in order, from the day-1 snapshot to the final state. */
function catalogUnchangedAcrossRun(before: GameState, after: GameState): boolean {
	const beforeById = new Map(before.stores.map((store) => [store.id, store]));
	return after.stores.every((store) => {
		const previous = beforeById.get(store.id);
		return (
			previous !== undefined &&
			previous.products.length === store.products.length &&
			previous.products.every(
				(product, index) => product.productId === store.products[index]?.productId
			)
		);
	});
}

/**
 * Read one completed arm in ONE pass over its native reports (plus the
 * setup/upgrade receipts): completeness, checkpoints, cash boundaries,
 * payroll, repayment deltas, borrow/refinance sums, import receipts, the four
 * pinned per-pair paid-stock bounds and the upgrade receipt. No `measureRun`,
 * no second ledger, no per-debit ordering — report fields and native finance
 * helpers only.
 */
export function summarizeHarborArm(result: HarborCompleteArm): ArmEvidence {
	const reports = result.game.reports;
	const invalidReasons: string[] = [];
	// Runtime presence guard: the complete variant types both receipts as
	// required, so only a forged/mutated object can lack one. Record invalid
	// evidence instead of dereferencing into a throw.
	const setup = result.setup as SetupReceipt | undefined;
	const upgrade = result.upgrade as UpgradeReceipt | undefined;
	if (!setup) invalidReasons.push('missing setup receipt');
	if (!upgrade) invalidReasons.push('missing upgrade receipt');
	const setupStores = setup?.stores ?? [];
	// The pinned bounds need exactly two DISTINCT store receipts: duplicate
	// rows would collapse the four (store, SKU) keys into fewer.
	if (setup) {
		if (setupStores.length !== 2) {
			invalidReasons.push(`setup receipt lists ${setupStores.length} store(s), expected 2`);
		}
		const storeIds = setupStores.map((store) => store.id);
		if (new Set(storeIds).size !== 2) {
			invalidReasons.push(
				`setup receipt does not carry two distinct store ids: [${storeIds.join(', ')}]`
			);
		}
	}
	// The pinned four: each setup store × {water, snacks}, keyed by the store
	// ids and opening lots recorded in the setup receipt. A missing opening
	// lot is invalid evidence — never a substituted zero that would inflate
	// the paid-sales bound.
	const bounds = new Map<string, Omit<HarborPaidStockSalesBound, 'lowerBound'>>();
	for (const storeReceipt of setupStores) {
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			// Exactly ONE opening lot per pinned (store, SKU): `find` would
			// silently take the first of duplicate lots.
			const lots = storeReceipt.openingLots.filter((entry) => entry.productId === productId);
			if (lots.length !== 1) {
				invalidReasons.push(
					lots.length === 0
						? `setup receipt for store ${storeReceipt.id} is missing the opening lot for ${productId}`
						: `setup receipt for store ${storeReceipt.id} lists ${lots.length} opening lots for ${productId}, expected exactly 1`
				);
			}
			bounds.set(boundKey(storeReceipt.id, productId), {
				storeId: storeReceipt.id,
				productId,
				paidImportUnits: 0,
				paidImportSpend: 0,
				// Neutral placeholder when the lot count is wrong — the evidence
				// is invalid then and the predicate never runs on it.
				openingFreeUnits: lots.length === 1 ? lots[0]!.quantity : 0,
				otherFreeUnits: 0,
				cumulativeSold: 0
			});
		}
	}
	let reportsOrdered = true;
	let minObservableCash = Math.min(
		setup?.cashAfter ?? Number.POSITIVE_INFINITY,
		upgrade?.cashBefore ?? Number.POSITIVE_INFINITY,
		upgrade?.cashAfter ?? Number.POSITIVE_INFINITY
	);
	const cashAt: ArmEvidence['cashAt'] = { 7: null, 30: null, 60: null, 62: null, 63: null };
	const payrollAt: ArmEvidence['payrollAt'] = { 30: null, 60: null };
	const unexpectedSkus = new Set<string>();
	let newPrincipalBorrowed = 0;
	let refinancedPrincipal = 0;
	let operatingIncomeDays31To60 = 0;
	let totalImportSpend = 0;
	let firstPaidOrder: HarborFirstPaidOrder | null = null;
	let unexpectedFreeReceipts = 0;
	for (const [index, report] of reports.entries()) {
		if (report.day !== index + 1) reportsOrdered = false;
		switch (report.day) {
			case 7:
				cashAt[7] = report.cashAfter;
				break;
			case 30:
				cashAt[30] = report.cashAfter;
				payrollAt[30] = report.payrollCost;
				break;
			case 60:
				cashAt[60] = report.cashAfter;
				payrollAt[60] = report.payrollCost;
				break;
			case 62:
				cashAt[62] = report.cashAfter;
				break;
			case 63:
				cashAt[63] = report.cashAfter;
				break;
		}
		minObservableCash = Math.min(
			minObservableCash,
			report.cashBefore,
			report.cashBefore + report.operatingCashFlow,
			report.cashAfter
		);
		if (report.day > 1) newPrincipalBorrowed += report.principalBorrowed;
		refinancedPrincipal += report.refinancedPrincipal;
		if (report.day >= 31 && report.day <= 60) {
			operatingIncomeDays31To60 += report.operatingIncome;
		}
		totalImportSpend += report.importSpend;
		for (const storeReport of report.storeReports) {
			const isSetupStore = setupStores.some((store) => store.id === storeReport.storeId);
			// A whole store row that is not a setup store is unexpected — even
			// when its productReports are empty and the loop below never fires.
			if (!isSetupStore) unexpectedSkus.add(`${storeReport.storeId}/*`);
			for (const productReport of storeReport.productReports) {
				// Paid provenance: imported units AND a real import spend. Native
				// `warehouseUnits` arrive free from the city warehouse.
				const paid = productReport.importedUnits > 0 && productReport.importSpend > 0;
				unexpectedFreeReceipts +=
					productReport.warehouseUnits + (paid ? 0 : productReport.importedUnits);
				if (!firstPaidOrder && paid) {
					firstPaidOrder = {
						day: report.day,
						storeId: storeReport.storeId,
						productId: productReport.productId,
						units: productReport.importedUnits,
						spend: productReport.importSpend
					};
				}
				const bound = bounds.get(boundKey(storeReport.storeId, productReport.productId));
				if (!bound) {
					// Unexpected rows are never folded into a bound: an unexpected SKU
					// on a setup store, or a whole store row that is not a setup store.
					unexpectedSkus.add(
						isSetupStore
							? `${storeReport.storeId}/${productReport.productId}`
							: `${storeReport.storeId}/*`
					);
					continue;
				}
				bound.cumulativeSold += productReport.unitsSold;
				// Warehouse units are always free: subtract them from the
				// paid-sales bound regardless of whether the same report also had
				// paid imports.
				bound.otherFreeUnits +=
					productReport.warehouseUnits + (paid ? 0 : productReport.importedUnits);
				if (paid) {
					bound.paidImportUnits += productReport.importedUnits;
					bound.paidImportSpend += productReport.importSpend;
				}
			}
		}
	}
	const paidStockSalesBounds = [...bounds.values()].map((bound) => ({
		...bound,
		lowerBound: Math.max(0, bound.cumulativeSold - bound.openingFreeUnits - bound.otherFreeUnits)
	}));
	const endHistory = getLifetimeRepaymentHistory(result.game.finance);
	const cash63 = cashAt[63];
	return {
		reportsComplete: reportsOrdered && reports.length === HARBOR_RUN_DAYS,
		cashAt,
		minObservableCash,
		payrollAt,
		// Receipt-derived fields substitute only neutral placeholders when the
		// receipt itself is missing — the evidence is invalid then and the
		// predicate never runs on it.
		expectedPayroll: setup?.monthlyPayroll ?? 0,
		missedPayments:
			endHistory.missedPaymentCount - (setup?.repaymentHistory.missedPaymentCount ?? 0),
		scheduledPayments:
			endHistory.scheduledPaymentCount - (setup?.repaymentHistory.scheduledPaymentCount ?? 0),
		onTimePayments:
			endHistory.onTimePaymentCount - (setup?.repaymentHistory.onTimePaymentCount ?? 0),
		scheduledPaymentsAtEnd: endHistory.scheduledPaymentCount,
		onTimePaymentsAtEnd: endHistory.onTimePaymentCount,
		terminalArrears: result.game.finance.loans.some(hasLoanArrears),
		newPrincipalBorrowed,
		refinancedPrincipal,
		operatingIncomeDays31To60,
		totalImportSpend,
		firstPaidOrder,
		paidStockSalesBounds,
		productCatalogUnchanged: catalogUnchangedAcrossRun(result.day1, result.game),
		unexpectedFreeReceipts,
		unexpectedSkus: [...unexpectedSkus].sort(),
		invalidReasons,
		upgrade: result.upgrade,
		debtAdjustedCashAt63: cash63 === null ? null : cash63 - getTotalAmountDue(result.game)
	};
}

/**
 * Matched-setup integrity: the two arms' setup receipts are identical by
 * construction (same debit, cash, stores incl. staffing and opening lots,
 * payroll, loans, finance observations) — a difference in ANY leaf means the
 * arms are not matched and the comparison is invalid evidence. Reuses the
 * strict Task 1 comparator.
 */
function matchedSetupReceiptReasons(control: SetupReceipt, treatment: SetupReceipt): string[] {
	return diffGameStateLeaves(
		control as unknown as GameState,
		treatment as unknown as GameState
	).map((diff) => `unmatched setup: ${diff.path}`);
}

/** The treatment bounds must be exactly the pinned four (store, SKU) pairs from the setup receipt. */
function pinnedBoundsReasons(setup: SetupReceipt, bounds: HarborPaidStockSalesBound[]): string[] {
	const expected = new Set(
		setup.stores.flatMap((store) =>
			HARBOR_TARGET_PRODUCT_IDS.map((productId) => boundKey(store.id, productId))
		)
	);
	const actual = new Set(bounds.map((bound) => boundKey(bound.storeId, bound.productId)));
	if (expected.size === actual.size && [...expected].every((key) => actual.has(key))) return [];
	return [
		`paid-stock bounds [${bounds
			.map((bound) => `${bound.storeId}×${bound.productId}`)
			.join(', ')}] are not exactly the pinned four [${[...expected]
			.map((key) => key.replace('|', '×'))
			.join(', ')}]`
	];
}

/**
 * Pre-registered design §5 verdict for one seed's matched pair, judged on the
 * treatment arm against the control. Control-side economic failure is valid
 * evidence, never an invalid result; never tuned from observed outcomes.
 *
 * Each arm is summarized internally, exactly once per pair call (every arm
 * belongs to exactly one pair, so the judge calling this per pair keeps the
 * one-small-pass rule): callers hand in the completed arms, never detached
 * summaries — a test that needs a missing report or a mutated field mutates
 * the arm itself. `summarize` defaults to the real one-pass fold; the judge
 * forwards it unchanged, so a test can count folds for the real matrix
 * (exactly one per arm).
 *
 * BOTH arms are validated BEFORE any economics are compared: matching roles,
 * same seed, complete reports, no unauthorized borrow/refinance on either
 * side, both receipts present (a forged/mutated arm without one is INVALID
 * via `missing setup receipt` / `missing upgrade receipt`, never a throw),
 * matched setup receipts, and the four bounds pinned to the setup receipts.
 * Any violation returns an INVALID pair (explicit `invalidReasons`, no
 * predicate run) — never a NO-GO.
 */
export function harborSelfFundingVerdict(
	controlArm: HarborCompleteArm,
	treatmentArm: HarborCompleteArm,
	summarize: (result: HarborCompleteArm) => ArmEvidence = summarizeHarborArm
): PairVerdict {
	const control = summarize(controlArm);
	const treatment = summarize(treatmentArm);
	const invalidReasons: string[] = [];

	// Evidence validity — both arms, before any comparison.
	if (controlArm.arm !== 'control') {
		invalidReasons.push(`left arm has role ${controlArm.arm}, expected control`);
	}
	if (treatmentArm.arm !== 'treatment') {
		invalidReasons.push(`right arm has role ${treatmentArm.arm}, expected treatment`);
	}
	if (controlArm.seed !== treatmentArm.seed) {
		invalidReasons.push(`pair seeds differ: ${controlArm.seed} vs ${treatmentArm.seed}`);
	}
	for (const [role, evidence] of [
		['control', control],
		['treatment', treatment]
	] as const) {
		if (!evidence.reportsComplete) {
			invalidReasons.push(`${role} arm ${INCOMPLETE_REPORTS_REASON}`);
		}
		if (evidence.newPrincipalBorrowed > 0) {
			invalidReasons.push(
				`${role} arm borrowed new principal: ${formatMoney(evidence.newPrincipalBorrowed)}`
			);
		}
		if (evidence.refinancedPrincipal > 0) {
			invalidReasons.push(
				`${role} arm refinanced principal: ${formatMoney(evidence.refinancedPrincipal)}`
			);
		}
		for (const reason of evidence.invalidReasons) {
			invalidReasons.push(`${role} arm: ${reason}`);
		}
	}
	// Receipt-level comparisons need both setup receipts; a missing receipt is
	// already recorded per arm by the summarize presence guard above.
	if (controlArm.setup && treatmentArm.setup) {
		invalidReasons.push(...matchedSetupReceiptReasons(controlArm.setup, treatmentArm.setup));
		invalidReasons.push(...pinnedBoundsReasons(controlArm.setup, treatment.paidStockSalesBounds));
	}
	if (invalidReasons.length > 0) {
		return {
			seed: controlArm.seed,
			pass: false,
			failures: [],
			invalidReasons,
			control,
			treatment
		};
	}

	const failures: string[] = [];

	// §5 criterion 1: inventory lever, payroll, cash, debt service.
	for (const bound of treatment.paidStockSalesBounds) {
		if (bound.paidImportUnits <= 0) {
			failures.push(
				`store ${bound.storeId} ${bound.productId} has no paid import receipts (paidImportUnits ${bound.paidImportUnits})`
			);
		}
		if (bound.lowerBound <= 0) {
			failures.push(
				`store ${bound.storeId} ${bound.productId} paid-stock sales lower bound is ${bound.lowerBound}`
			);
		}
	}
	for (const day of [30, 60] as const) {
		const actual = treatment.payrollAt[day];
		if (actual !== treatment.expectedPayroll) {
			failures.push(
				`payroll at close ${day} was ${formatMoneyOrNull(actual)}, expected full ${formatMoney(treatment.expectedPayroll)}`
			);
		}
	}
	if (treatment.minObservableCash < 0) {
		failures.push(`negative observable cash: minimum ${formatMoney(treatment.minObservableCash)}`);
	}
	if (treatment.missedPayments !== 0) {
		failures.push(`${treatment.missedPayments} missed scheduled installment(s) since setup`);
	}
	if (treatment.terminalArrears) failures.push('terminal loan arrears');
	if (treatment.unexpectedFreeReceipts !== 0) {
		failures.push(
			`${formatMoney(treatment.unexpectedFreeReceipts)} unexpected free receipt unit(s) (warehouse or non-paid)`
		);
	}
	if (!treatment.productCatalogUnchanged) {
		failures.push('store product catalog changed across the upgrade');
	}
	if (treatment.upgrade.grantedUnits !== 0) {
		failures.push(
			`day-62 upgrade granted ${treatment.upgrade.grantedUnits} free unit(s) across the store's products`
		);
	}
	if (treatment.unexpectedSkus.length > 0) {
		failures.push(
			`unexpected report SKUs outside the pinned pairs: ${treatment.unexpectedSkus.join(', ')}`
		);
	}

	// §5 criterion 2: the real day-62 upgrade, and non-negative cash at close 63.
	const upgrade = treatment.upgrade;
	if (!upgrade.ok) {
		failures.push('day-62 upgrade was rejected');
	} else if (!upgrade.changed) {
		failures.push('day-62 upgrade was an accepted no-op');
	} else {
		if (upgrade.levelBefore !== 1 || upgrade.levelAfter !== 2) {
			failures.push(
				`day-62 upgrade moved level ${upgrade.levelBefore}→${upgrade.levelAfter}, expected 1→2`
			);
		}
		const debit = upgrade.cashBefore - upgrade.cashAfter;
		if (debit !== HARBOR_UPGRADE_COST) {
			failures.push(
				`day-62 upgrade debit was ${formatMoney(debit)}, expected exactly ${formatMoney(HARBOR_UPGRADE_COST)}`
			);
		}
	}
	if (treatment.cashAt[63] === null || treatment.cashAt[63] < 0) {
		failures.push(`cash at close 63 must be ≥ 0, got ${formatMoneyOrNull(treatment.cashAt[63])}`);
	}

	// §5 criterion 3: positive contribution, strictly above the matched control.
	if (!(treatment.operatingIncomeDays31To60 > 0)) {
		failures.push(
			`criterion 3: days 31-60 operating income ${formatMoney(treatment.operatingIncomeDays31To60)} is not positive`
		);
	}
	if (!(treatment.operatingIncomeDays31To60 > control.operatingIncomeDays31To60)) {
		failures.push(
			`criterion 3: days 31-60 operating income ${formatMoney(treatment.operatingIncomeDays31To60)} is not above control ${formatMoney(control.operatingIncomeDays31To60)}`
		);
	}
	if (
		treatment.debtAdjustedCashAt63 === null ||
		control.debtAdjustedCashAt63 === null ||
		!(treatment.debtAdjustedCashAt63 > control.debtAdjustedCashAt63)
	) {
		failures.push(
			`criterion 3: debt-adjusted cash at 63 (${formatMoneyOrNull(treatment.debtAdjustedCashAt63)}) is not above control (${formatMoneyOrNull(control.debtAdjustedCashAt63)})`
		);
	}

	const pair: PairVerdict = {
		seed: controlArm.seed,
		pass: failures.length === 0,
		failures,
		invalidReasons: [],
		control,
		treatment
	};
	if (
		!control.upgrade.changed &&
		treatment.debtAdjustedCashAt63 !== null &&
		control.debtAdjustedCashAt63 !== null
	) {
		// Add back the treatment's ACTUAL upgrade debit — a no-op that debited
		// $0 adds back nothing.
		const actualDebit = treatment.upgrade.cashBefore - treatment.upgrade.cashAfter;
		const treatmentAdjusted = treatment.debtAdjustedCashAt63 + actualDebit;
		pair.attributionExcludingUpgradeDebit = {
			treatmentDebtAdjustedCashPlusDebit: treatmentAdjusted,
			controlDebtAdjustedCash: control.debtAdjustedCashAt63,
			delta: treatmentAdjusted - control.debtAdjustedCashAt63
		};
	}
	return pair;
}

/** Fixed slot identity for the pre-registered matrix (seeds × control/treatment). */
function slotKey(seed: number, arm: HarborArm): string {
	return `${seed}|${arm}`;
}

/**
 * Judge the fixed matrix, which must contain EXACTLY one arm for each of the
 * four fixed slots (HARBOR_SEEDS × control/treatment). Slot accounting is
 * FOLD-FREE: it reads only `status`/`seed`/`arm`, guards slot presence, and
 * reports each invalid-status arm's own reason — an unknown seed/arm, a slot
 * with no arm, or a slot with more than one arm (even when one of them is
 * invalid-status) is INVALID, listing the slot. ALL per-arm evidence validity
 * (complete ordered reports, borrow/refinance, receipts, unmatched setup,
 * pinned four bounds) lives inside `harborSelfFundingVerdict`, which folds
 * each arm EXACTLY once; the judge collects the pair's INVALID reasons into
 * `judged.invalid`. A valid four-arm matrix therefore performs exactly four
 * folds. Unauthorized borrow/refi in either arm of a pair is INVALID (not an
 * economic failure). PASS only if BOTH seeds' pairs pass; NO-GO when the
 * evidence is complete and valid but a treatment predicate fails. A complete
 * but economically failing control is valid evidence. `summarize` defaults
 * to the real one-pass fold and is only forwarded, so a test can count the
 * folds for the real matrix.
 */
export function judgeHarborSelfFunding(
	arms: ArmResult[],
	summarize: (result: HarborCompleteArm) => ArmEvidence = summarizeHarborArm
): HarborJudgment {
	const invalid: HarborInvalidArm[] = [];
	const flagged = new Set<string>();
	const armBySlot = new Map<string, HarborCompleteArm>();
	const known = new Set<string>(
		HARBOR_SEEDS.flatMap((seed) => [slotKey(seed, 'control'), slotKey(seed, 'treatment')])
	);
	const flagSlot = (seed: number, arm: HarborArm, reason: string): void => {
		invalid.push({ seed, arm, reason });
		flagged.add(slotKey(seed, arm));
	};
	// Count EVERY arm per fixed slot first — complete and invalid-status
	// alike: a valid arm must not silently fill a slot that also carries an
	// invalid or duplicate one.
	const slotArms = new Map<string, ArmResult[]>();
	for (const result of arms) {
		const key = slotKey(result.seed, result.arm);
		if (!known.has(key)) {
			// Record the unknown slot for EVERY unknown arm, complete or
			// invalid-status — an invalid arm's own reason must survive the
			// continue.
			flagSlot(
				result.seed,
				result.arm,
				`unknown matrix slot: seed ${result.seed} arm ${result.arm} is not one of the fixed seed×arm slots` +
					(result.status === 'invalid' ? ` — ${result.reason}` : '')
			);
			continue;
		}
		const bucket = slotArms.get(key);
		if (bucket) bucket.push(result);
		else slotArms.set(key, [result]);
	}
	for (const seed of HARBOR_SEEDS) {
		for (const arm of ['control', 'treatment'] as const) {
			const key = slotKey(seed, arm);
			const bucket = slotArms.get(key) ?? [];
			if (bucket.length === 0) {
				flagSlot(seed, arm, `missing matrix slot: no arm for seed ${seed} arm ${arm}`);
				continue;
			}
			if (bucket.length > 1) {
				flagSlot(seed, arm, `duplicate matrix slot: seed ${seed} arm ${arm}`);
			}
			// An invalid-status arm always reports its own reason, duplicate or not.
			const hasInvalidStatus = bucket.some((result) => result.status === 'invalid');
			for (const result of bucket) {
				if (result.status === 'invalid') flagSlot(seed, arm, result.reason);
			}
			if (bucket.length !== 1 || hasInvalidStatus) continue;
			// The single bucket entry is complete here (invalid-status arms were
			// handled above). No report fold: the pair verdict owns all per-arm
			// evidence validity.
			armBySlot.set(
				key,
				bucket.find((candidate): candidate is HarborCompleteArm => candidate.status === 'complete')!
			);
		}
	}
	const pairs: PairVerdict[] = [];
	for (const seed of HARBOR_SEEDS) {
		const controlKey = slotKey(seed, 'control');
		const treatmentKey = slotKey(seed, 'treatment');
		if (flagged.has(controlKey) || flagged.has(treatmentKey)) continue;
		const control = armBySlot.get(controlKey);
		const treatment = armBySlot.get(treatmentKey);
		if (!control || !treatment) continue;
		const pair = harborSelfFundingVerdict(control, treatment, summarize);
		pairs.push(pair);
		if (pair.invalidReasons.length > 0) {
			for (const arm of ['control', 'treatment'] as const) {
				flagSlot(seed, arm, pair.invalidReasons.join('; '));
			}
		}
	}
	const verdict: HarborJudgmentVerdict =
		invalid.length > 0
			? 'INVALID'
			: pairs.length === HARBOR_SEEDS.length && pairs.every((pair) => pair.pass)
				? 'PASS'
				: 'NO-GO';
	return { verdict, pairs, invalid };
}

/** Deterministic money rendering (integers; the engine reports whole units). */
function formatMoney(value: number): string {
	return Math.round(value).toLocaleString('en-US');
}

function formatMoneyOrNull(value: number | null): string {
	return value === null ? '—' : formatMoney(value);
}

function formatSignedDelta(value: number): string {
	const rounded = Math.round(value);
	return `${rounded > 0 ? '+' : ''}${rounded.toLocaleString('en-US')}`;
}

function formatDeltaOrMissing(value: number | null, baseline: number | null): string {
	return value === null || baseline === null ? '—' : formatSignedDelta(value - baseline);
}

function invalidRow(cells: string[], columns: number, reason: string): string[] {
	return [...cells, ...Array<string>(columns - cells.length - 1).fill('—'), reason];
}

function evidenceRow(
	seed: number,
	arm: HarborArm,
	pair: PairVerdict,
	evidence: ArmEvidence
): string[] {
	const isControl = arm === 'control';
	const firstPaid = evidence.firstPaidOrder
		? `d${evidence.firstPaidOrder.day} ${evidence.firstPaidOrder.storeId}×${evidence.firstPaidOrder.productId} ${evidence.firstPaidOrder.units}u ${formatMoney(evidence.firstPaidOrder.spend)}`
		: 'none';
	const upgrade = evidence.upgrade;
	const upgradeCell = `${upgrade.ok ? 'ok' : 'REJECTED'} · ${upgrade.changed ? 'changed' : 'no-op'} · L${upgrade.levelBefore}→L${upgrade.levelAfter} · cash ${formatMoney(upgrade.cashBefore)}→${formatMoney(upgrade.cashAfter)} · debit ${formatMoney(upgrade.cashBefore - upgrade.cashAfter)}`;
	return [
		String(seed),
		arm,
		pair.pass ? 'pass' : 'FAIL',
		formatMoneyOrNull(evidence.cashAt[7]),
		formatMoneyOrNull(evidence.cashAt[30]),
		formatMoneyOrNull(evidence.cashAt[60]),
		formatMoneyOrNull(evidence.cashAt[62]),
		formatMoneyOrNull(evidence.cashAt[63]),
		formatMoney(evidence.minObservableCash),
		firstPaid,
		formatMoney(evidence.totalImportSpend),
		...evidence.paidStockSalesBounds.map(
			(bound) => `${bound.storeId}×${bound.productId}: ${bound.lowerBound}`
		),
		formatMoneyOrNull(evidence.payrollAt[30]),
		formatMoneyOrNull(evidence.payrollAt[60]),
		formatMoney(evidence.expectedPayroll),
		String(evidence.missedPayments),
		String(evidence.scheduledPaymentsAtEnd),
		String(evidence.onTimePaymentsAtEnd),
		evidence.terminalArrears ? 'YES' : 'no',
		`${formatMoney(evidence.newPrincipalBorrowed)}/${formatMoney(evidence.refinancedPrincipal)}`,
		`${formatMoney(evidence.operatingIncomeDays31To60)} (${isControl ? 'control' : formatSignedDelta(evidence.operatingIncomeDays31To60 - pair.control.operatingIncomeDays31To60)})`,
		upgradeCell,
		`${formatMoneyOrNull(evidence.debtAdjustedCashAt63)} (${isControl ? 'control' : formatDeltaOrMissing(evidence.debtAdjustedCashAt63, pair.control.debtAdjustedCashAt63)})`,
		''
	];
}

/**
 * Deterministic Markdown verdict table: one row per arm in the fixed matrix
 * order, invalid arms as a row carrying their reason. No timings, no host
 * paths.
 */
export function formatHarborSelfFundingTable(judged: HarborJudgment): string {
	const header = [
		'seed',
		'arm',
		'pair verdict',
		'cash 7',
		'cash 30',
		'cash 60',
		'cash 62',
		'cash 63',
		'min cash',
		'first paid order',
		'total import spend',
		'paid bound s1×water',
		'paid bound s1×snacks',
		'paid bound s2×water',
		'paid bound s2×snacks',
		'payroll 30',
		'payroll 60',
		'payroll expected',
		'missed payments',
		'scheduled payments',
		'on-time payments',
		'terminal arrears',
		'new borrow/refi',
		'op income 31-60 (Δ control)',
		'upgrade ok·changed·level·cash·debit',
		'debt-adj cash 63 (Δ control)',
		'reason'
	];
	const rows: string[][] = [header, header.map(() => '---')];
	for (const seed of HARBOR_SEEDS) {
		for (const arm of ['control', 'treatment'] as const) {
			const invalidEntry = judged.invalid.find((entry) => entry.seed === seed && entry.arm === arm);
			const pair = judged.pairs.find((candidate) => candidate.seed === seed);
			const evidence = pair && (arm === 'control' ? pair.control : pair.treatment);
			rows.push(
				invalidEntry
					? invalidRow([String(seed), arm, 'INVALID'], header.length, invalidEntry.reason)
					: pair && evidence
						? evidenceRow(seed, arm, pair, evidence)
						: invalidRow([String(seed), arm, '(unjudged)'], header.length, '—')
			);
		}
	}
	return rows.map((row) => `| ${row.join(' | ')} |`).join('\n');
}

/**
 * Secondary attribution lines (design §4), shown only when the matched
 * control did not upgrade: treatment's debt-adjusted close-63 cash with its
 * ACTUAL upgrade debit added back, against the control. Printed separately
 * from the verdict table; never part of the verdict.
 */
export function formatHarborSelfFundingAttribution(judged: HarborJudgment): string {
	const lines: string[] = [];
	for (const pair of judged.pairs) {
		const attribution = pair.attributionExcludingUpgradeDebit;
		if (!attribution) continue;
		const actualDebit = pair.treatment.upgrade.cashBefore - pair.treatment.upgrade.cashAfter;
		lines.push(
			`attribution seed ${pair.seed} (control did not upgrade; verdict unaffected): treatment debt-adjusted cash 63 ${formatMoney(
				pair.treatment.debtAdjustedCashAt63 ?? 0
			)} + actual upgrade debit ${formatMoney(actualDebit)} = ${formatMoney(
				attribution.treatmentDebtAdjustedCashPlusDebit
			)} vs control ${formatMoney(attribution.controlDebtAdjustedCash)} (Δ ${formatSignedDelta(
				attribution.delta
			)})`
		);
	}
	return lines.join('\n');
}

/**
 * CLI entrypoint: run the fixed four-arm matrix, judge it, print the
 * deterministic verdict table, then the secondary attribution lines when the
 * controls did not upgrade. Exit 0 for PASS or NO-GO (complete, valid
 * evidence — an economic NO-GO is a valid result); exit 1 with explicit
 * reasons for incomplete/invalid evidence (slot, evidence or pair validity
 * violations).
 */
export function main(argv: readonly string[]): number {
	// No flags: the matrix, predicate and table are fully pre-registered.
	void argv;
	const judged = judgeHarborSelfFunding(runHarborSelfFundingMatrix());
	console.log(formatHarborSelfFundingTable(judged));
	const attribution = formatHarborSelfFundingAttribution(judged);
	if (attribution) console.log(attribution);
	if (judged.verdict === 'INVALID') {
		for (const entry of judged.invalid) {
			console.error(
				`harbor-self-funding INVALID: seed ${entry.seed} arm ${entry.arm}: ${entry.reason}`
			);
		}
		return 1;
	}
	return 0;
}

if (import.meta.url === (process.argv[1] ? pathToFileURL(process.argv[1]).href : '')) {
	process.exit(main(process.argv.slice(2)));
}
