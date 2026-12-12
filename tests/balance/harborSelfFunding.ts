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
 * The same scaffolding is the shared HPA-1091 core: a one-store setup,
 * count-parameterized targets/invariants, the generic
 * `runHarborDiagnosticArm`/`summarizeHarborDiagnosticArm` pair (optional
 * upgrade) and the target/day-1/cash-continuity readbacks. HPA-1102 extends
 * the same core in place: a parameterizable horizon (`days`, post-day-one
 * `onDay`), the horizon evidence superset `summarizeHarborHorizonArm`, and
 * the delayed day-31 opening hook built from the same native helpers.
 * Importing the module runs nothing and prints nothing; only direct execution
 * (`bun tests/balance/harborSelfFunding.ts`) runs the fixed matrix.
 */

import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { getLifetimeRepaymentHistory, getTotalAmountDue, hasLoanArrears } from '$lib/game/finance';
import { getStoreUpgradeCost } from '$lib/game/leveling';
import { calculateStockHealth, createStoreProduct, getStoreProductStock } from '$lib/game/stock';
import { getExpansionSetupCost } from '$lib/game/state';
import { calculateMonthlyPayroll, summarizeStoreStaffing } from '$lib/game/staffing';
import type { DailyReport, GameState, ProductId, Store } from '$lib/game/types';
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
export const HARBOR_RUN_DAYS = 63;
/** Both arms unconditionally attempt the founding-store upgrade on this day. */
const HARBOR_UPGRADE_DAY = 62;
/** The delayed HPA-1102 arm opens its captured expansion tile before this close. */
const HARBOR_DELAYED_OPEN_DAY = 31;

const HARBOR_CITY_ID = 'harbor-city';
const HARBOR_ARCHETYPE_ID = 'convenience' as const;
/** Convenience level-1 catalog prefix order: bottled-water, then snacks. */
const HARBOR_WATER_PRODUCT_ID = 'bottled-water';
const HARBOR_SNACKS_PRODUCT_ID = 'snacks';
/** The pinned expected SKUs of every diagnostic arm, in protocol order. */
export const HARBOR_TARGET_PRODUCT_IDS = [
	HARBOR_WATER_PRODUCT_ID,
	HARBOR_SNACKS_PRODUCT_ID
] as const;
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
	loans: { id: string; purpose: string; originalPrincipal: number; remainingPrincipal: number }[];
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
	/** The ACTUAL day the hook issued the upgrade command (62 in the fixed run). */
	day: number;
	/** The id of the store the upgrade command targeted (the founding store). */
	storeId: string;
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
	/** Per-product view of `grantedUnits` (only products with a positive delta). */
	grantedUnitsByProduct: { productId: ProductId; quantity: number }[];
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
			 * failure. `null` when no count was captured (the post-run missing-hook
			 * guard does capture one).
			 */
			reportsAtFailure: number | null;
	  };

/**
 * Harness failure raised inside a run hook, carrying how many reports had
 * closed when it fired (0 before the first tick).
 */
class HarborIntegrityError extends Error {
	readonly reportsAtFailure: number;
	constructor(message: string, reportsAtFailure: number) {
		super(message);
		this.name = 'HarborIntegrityError';
		this.reportsAtFailure = reportsAtFailure;
	}
}

function sortStoresById(stores: Store[]): Store[] {
	return [...stores].sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
}

/** Pinned paid-target value for one protocol SKU (water 450 / snacks 400). */
export function harborTargetFor(productId: ProductId): number {
	return productId === HARBOR_WATER_PRODUCT_ID ? HARBOR_WATER_TARGET : HARBOR_SNACKS_TARGET;
}

/** Local typed action ledger for the setup staffing playbook (state is re-verified). */
function harborSetupLedger(seed: number, game: GameState, foundingCash = game.cash): BotLedger {
	return {
		seed,
		archetypeId: HARBOR_ARCHETYPE_ID,
		bot: 'idle',
		foundingTileId: game.stores[0]!.tileId,
		foundingCash,
		openings: [],
		actions: []
	};
}

/**
 * The explicit staffing-shortage failure of `staffHarborStores`: the playbook
 * left a store without full role coverage. Recognized by TYPE (never by
 * message text), so an unrelated error carrying similar text cannot turn
 * invalid evidence into a policy stop; the message itself is unchanged.
 */
export class HarborStaffingShortageError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'HarborStaffingShortageError';
	}
}

/**
 * Run the existing staffing playbook over every store and require full role
 * coverage. The playbook only records into a local typed ledger; coverage is
 * verified against the resulting native state, so an idempotent no-op is fine.
 * Throws `HarborStaffingShortageError` (message unchanged) when any store is
 * left short. Exported for the delayed HPA-1102 hook, which staffs the freshly
 * opened day-31 store through this same playbook.
 */
export function staffHarborStores(
	game: GameState,
	seed: number,
	foundingCash = game.cash
): GameState {
	const staffed = runStaffingPlaybook(game, harborSetupLedger(seed, game, foundingCash), game.day);
	for (const store of sortStoresById(staffed.stores)) {
		const summary = summarizeStoreStaffing(staffed, store);
		if (summary.shortage.manager > 0 || summary.shortage.general > 0) {
			throw new HarborStaffingShortageError(
				`store ${store.id} not fully staffed after playbook (manager shortage ${summary.shortage.manager}, general shortage ${summary.shortage.general})`
			);
		}
	}
	return staffed;
}

/**
 * Native cash-only `openStore` command on an explicit tile with the Harbor
 * convenience archetype. Returns the native command result unchanged: `ok:
 * false` carries the runtime rejection (with `decisionContext` when the
 * engine appended a system decision), `changed: false` an accepted no-op.
 * No guards of its own — callers own candidate validation, rejection
 * handling and the debit check.
 */
export function openHarborStoreOnTile(game: GameState, tileId: string) {
	return applyGameCommand(game, {
		kind: 'openStore',
		tileId,
		archetypeId: HARBOR_ARCHETYPE_ID
	});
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
	const opened = openHarborStoreOnTile(game, candidate.tile.id);
	if (!opened.ok) {
		throw new Error(
			`openStore on tile ${candidate.tile.id} was rejected: ${JSON.stringify(opened)}`
		);
	}
	if (!opened.changed) {
		throw new Error(`openStore on tile ${candidate.tile.id} did not change the game`);
	}
	const staffed = staffHarborStores(opened.game, seed, cashBefore);
	assertPostSetupInvariants(staffed, 2);
	return { game: staffed, receipt: buildSetupReceipt(cashBefore, staffed) };
}

/**
 * Single-store day-1 setup: the native founding store only, staffed through the
 * existing staffing playbook (idempotent when founding staff already covers
 * it). Mirrors `openSecondHarborStore`'s receipt contract; nothing is opened.
 */
export function setupSingleHarborStore(
	game: GameState,
	seed: number
): { game: GameState; receipt: SetupReceipt } {
	if (game.day !== 1) {
		throw new Error(`setup expects a day-1 founded game, got day ${game.day}`);
	}
	if (game.stores.length !== 1) {
		throw new Error(`setup expects the single founding store, got ${game.stores.length} stores`);
	}
	const cashBefore = game.cash;
	const staffed = staffHarborStores(game, seed);
	assertPostSetupInvariants(staffed, 1);
	return { game: staffed, receipt: buildSetupReceipt(cashBefore, staffed) };
}

/**
 * Post-setup state pins, parameterized for the delayed HPA-1102 hook
 * (2 stores on day 31 with 30 closed reports); historical callers keep the
 * defaults (1 or 2 stores, day 1, zero reports). Exported so the delayed hook
 * asserts the same invariants without a second implementation.
 */
export function assertPostSetupInvariants(
	game: GameState,
	expectedStoreCount: 1 | 2 = 2,
	expectedDay = 1,
	expectedReports = 0
): void {
	if (game.day !== expectedDay) {
		throw new Error(`setup advanced the day to ${game.day}`);
	}
	if (game.reports.length !== expectedReports) {
		throw new Error(`setup produced ${game.reports.length} reports`);
	}
	if (game.stores.length !== expectedStoreCount) {
		throw new Error(
			`setup expected exactly ${expectedStoreCount} stores, got ${game.stores.length}`
		);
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

export function buildSetupReceipt(cashBefore: number, game: GameState): SetupReceipt {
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
			originalPrincipal: loan.originalPrincipal,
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
 * Founding identity a setup receipt preserves: founding cash (`debit +
 * cashAfter`), the founding store's tile, and the founding loan's identity and
 * original principal. Expansion legitimately changes staffing, lots, cash and
 * RNG, so only this face is compared across arms — never a repeated
 * determinism preflight or matching staff.
 */
export interface HarborFoundingIdentity {
	foundingCash: number;
	foundingTileId: string;
	foundingLoan: { id: string; originalPrincipal: number } | null;
}

export function harborFoundingIdentity(receipt: SetupReceipt): HarborFoundingIdentity {
	const loan = receipt.loans[0];
	return {
		foundingCash: receipt.cashAfter + receipt.debit,
		foundingTileId: receipt.stores[0]?.tileId ?? '',
		foundingLoan: loan ? { id: loan.id, originalPrincipal: loan.originalPrincipal } : null
	};
}

/** Actual founding receipt fields against the expected founding identity, in order. */
export function foundingIdentityReasons(
	expected: HarborFoundingIdentity,
	actual: HarborFoundingIdentity
): string[] {
	const reasons: string[] = [];
	if (actual.foundingCash !== expected.foundingCash) {
		reasons.push(
			`founding cash ${formatMoney(actual.foundingCash)} does not match ${formatMoney(expected.foundingCash)}`
		);
	}
	if (actual.foundingTileId !== expected.foundingTileId) {
		reasons.push(
			`founding tile ${actual.foundingTileId} does not match ${expected.foundingTileId}`
		);
	}
	if (actual.foundingLoan?.id !== expected.foundingLoan?.id) {
		reasons.push(
			`founding loan ${actual.foundingLoan?.id ?? 'none'} does not match ${expected.foundingLoan?.id ?? 'none'}`
		);
	} else if (
		actual.foundingLoan &&
		expected.foundingLoan &&
		actual.foundingLoan.originalPrincipal !== expected.foundingLoan.originalPrincipal
	) {
		reasons.push(
			`founding loan ${actual.foundingLoan.id} original principal ${formatMoney(actual.foundingLoan.originalPrincipal)} does not match ${formatMoney(expected.foundingLoan.originalPrincipal)}`
		);
	}
	return reasons;
}

/**
 * Apply the pinned water 450 / snacks 400 targets (reorder threshold = target)
 * to exactly the given stores, preserving all other state. Throws if any
 * native command is not applied and effective — in particular a no-change
 * command (store already at target) fails, so callers must target only stores
 * still at their native Par defaults.
 */
export function applyHarborStoreStockTargets(game: GameState, stores: readonly Store[]): GameState {
	let next = game;
	for (const store of sortStoresById([...stores])) {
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

/**
 * Paid-target protocol: raise bottled-water and snacks to 450/400 (reorder
 * threshold = target) in the declared number of Harbor stores, preserving all
 * other state. Throws if any native command is not applied and effective.
 */
export function applyHarborStockTargets(game: GameState, expectedStoreCount: 1 | 2 = 2): GameState {
	if (game.stores.length !== expectedStoreCount) {
		throw new Error(
			expectedStoreCount === 2
				? `stock targets expect the two Harbor stores, got ${game.stores.length}`
				: `stock targets expect ${expectedStoreCount} Harbor store, got ${game.stores.length}`
		);
	}
	return applyHarborStoreStockTargets(game, game.stores);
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

/** The pinned expansion tile and the day-31 hook closure built from it. */
export interface DelayedHarborStoreHook {
	/** Expansion tile captured on the untouched day-1 founded state. */
	tileId: string;
	/** `runHarborDiagnosticArm` post-day-one hook: acts only on day 31. */
	onDay: (state: GameState, day: number) => GameState;
	/** Day-31 setup receipt once the hook opened, staffed and targeted successfully. */
	receipt?: SetupReceipt;
	/**
	 * Recognized policy-failure reason when the day-31 open was rejected with a
	 * native `decisionContext` or the staffing playbook reported a shortage
	 * (`store <id> not fully staffed after playbook …`). Every other failure
	 * stays an ordinary error (INVALID evidence) and leaves this undefined.
	 */
	policyFailureReason?: string;
}

/**
 * Delayed HPA-1102 expansion hook: capture the fixed expansion candidate on
 * the untouched day-1 founded state (same rule as the immediate arm), then
 * return an `onDay` closure that opens that tile once on day 31 — native
 * cash-only command verified against `getExpansionSetupCost`, existing
 * staffing playbook, pinned targets on the NEW store only (the founding
 * store's day-1 targets are never re-issued: a no-change command fails),
 * unchanged `targetStateReasons` validation, boundary invariants
 * (2 stores, day 31, 30 closed reports) and one `buildSetupReceipt`. The
 * closure exposes the later receipt or the recognized policy-failure reason;
 * no scheduler, no retries, no prefix capture. `deps.staff` optionally
 * overrides the staffing playbook (test seam for error-type recognition);
 * the default is the playbook itself.
 */
export function createDelayedHarborStoreHook(
	foundedGame: GameState,
	seed: number,
	deps: { staff?: typeof staffHarborStores } = {}
): DelayedHarborStoreHook {
	if (foundedGame.day !== 1) {
		throw new Error(
			`delayed hook expects the untouched day-1 founded game, got day ${foundedGame.day}`
		);
	}
	const candidate = bestExpansionCandidate(foundedGame);
	if (!candidate) {
		throw new Error('no legal expansion candidate in any opened retail city');
	}
	if (candidate.city.id !== HARBOR_CITY_ID) {
		throw new Error(
			`best expansion candidate resolved to city ${candidate.city.id}, not ${HARBOR_CITY_ID}`
		);
	}
	const tile = candidate.tile;
	const expectedSetupCost = getExpansionSetupCost(tile, HARBOR_ARCHETYPE_ID);
	const hook: DelayedHarborStoreHook = {
		tileId: tile.id,
		onDay: (state, day) => {
			if (day !== HARBOR_DELAYED_OPEN_DAY) return state;
			const cashBefore = state.cash;
			const opened = openHarborStoreOnTile(state, tile.id);
			if (!opened.ok) {
				if (opened.decisionContext !== undefined) {
					hook.policyFailureReason = `day-31 openStore on tile ${tile.id} was rejected by policy: ${JSON.stringify(opened.decisionContext)}`;
					throw new Error(hook.policyFailureReason);
				}
				throw new Error(`openStore on tile ${tile.id} was rejected: ${JSON.stringify(opened)}`);
			}
			if (!opened.changed) {
				throw new Error(`openStore on tile ${tile.id} did not change the game`);
			}
			const debit = cashBefore - opened.game.cash;
			if (debit !== expectedSetupCost) {
				throw new Error(
					`day-31 openStore on tile ${tile.id} debited ${formatMoney(debit)}, expected the native setup cost ${formatMoney(expectedSetupCost)}`
				);
			}
			// No accepted-no-store branch: the runtime's openStore postcondition
			// already rejects an accepted command that added no store.
			const newStore = opened.game.stores.find((store) => store.tileId === tile.id)!;
			let staffed: GameState;
			try {
				staffed = (deps.staff ?? staffHarborStores)(opened.game, seed, cashBefore);
			} catch (error) {
				// Typed recognition only: an ordinary error — however similar its
				// text — stays an ordinary failure (INVALID evidence).
				if (error instanceof HarborStaffingShortageError) {
					hook.policyFailureReason = error.message;
				}
				throw error;
			}
			const targeted = applyHarborStoreStockTargets(staffed, [newStore]);
			const targetReasons = targetStateReasons(staffed, targeted);
			if (targetReasons.length > 0) {
				throw new Error(`day-31 target readback failed: ${targetReasons[0]!}`);
			}
			assertPostSetupInvariants(targeted, 2, HARBOR_DELAYED_OPEN_DAY, HARBOR_DELAYED_OPEN_DAY - 1);
			hook.receipt = buildSetupReceipt(cashBefore, targeted);
			return targeted;
		}
	};
	return hook;
}

/** Unconditional founding-store upgrade attempt, recorded as a receipt. */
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
				day: state.day,
				storeId: foundingStore.id,
				ok: false,
				changed: false,
				levelBefore: foundingStore.level,
				levelAfter: foundingStore.level,
				cashBefore: state.cash,
				cashAfter: state.cash,
				grantedUnits: 0,
				grantedUnitsByProduct: []
			}
		};
	}
	const storeAfter = result.game.stores.find((store) => store.id === foundingStore.id)!;
	const stockBefore = new Map(
		foundingStore.products.map((product) => [product.productId, getStoreProductStock(product)])
	);
	const grantedUnitsByProduct = storeAfter.products
		.map((product) => ({
			productId: product.productId,
			quantity: Math.max(
				0,
				getStoreProductStock(product) - (stockBefore.get(product.productId) ?? 0)
			)
		}))
		.filter((entry) => entry.quantity > 0);
	const grantedUnits = grantedUnitsByProduct.reduce((total, entry) => total + entry.quantity, 0);
	return {
		game: result.game,
		receipt: {
			day: state.day,
			storeId: foundingStore.id,
			ok: result.ok,
			changed: result.changed,
			levelBefore: foundingStore.level,
			levelAfter: storeAfter.level,
			cashBefore: state.cash,
			cashAfter: result.game.cash,
			grantedUnits,
			grantedUnitsByProduct
		}
	};
}

/** Narrow seam for failure injection: the day-1 setup a run/matrix consumes. */
export type HarborSetup = typeof openSecondHarborStore;

/** Complete arm of any fixed diagnostic matrix. `upgrade` stays optional: the no-upgrade protocol never issues one. */
export interface HarborDiagnosticCompleteArm<TArm extends string> {
	status: 'complete';
	seed: number;
	arm: TArm;
	game: GameState;
	setup: SetupReceipt;
	/** Day-1 state captured by the arm's own hook (post-setup, post-targets when applied). */
	day1: GameState;
	targets?: TargetsReceipt;
	upgrade?: UpgradeReceipt;
}

/** Invalid arm of any fixed diagnostic matrix, carrying the reports closed at failure. */
export interface HarborDiagnosticInvalidArm<TArm extends string> {
	status: 'invalid';
	seed: number;
	arm: TArm;
	reason: string;
	reportsAtFailure: number | null;
}

export type HarborDiagnosticArmResult<TArm extends string> =
	| HarborDiagnosticCompleteArm<TArm>
	| HarborDiagnosticInvalidArm<TArm>;

export interface HarborDiagnosticArmOptions<TArm extends string> {
	seed: number;
	arm: TArm;
	/** Day-1 setup over the founded game (one or two stores). */
	setup: HarborSetup;
	/** Declared post-setup store count: 1 (founding only) or 2 (founding plus the opened second store). */
	expectedStoreCount: 1 | 2;
	/** Apply the paid water 450 / snacks 400 targets to every declared store after setup. */
	applyTargets: boolean;
	/** Validate the actual post-command target readback; independent of the upgrade schedule. */
	validateTargetReadback?: boolean;
	/** Day the founding-store upgrade runs, or null for a never-upgraded arm. */
	upgradeDay: 62 | null;
	/**
	 * Diagnostic horizon in native closes (default 63). Must be a positive safe
	 * integer; invalid values return an invalid arm before any simulation. The
	 * historical callers keep the default; HPA-1102 declares 93.
	 */
	days?: number;
	/**
	 * Optional post-day-one hook, invoked before each advanceDay for days
	 * 2..days (the delayed HPA-1102 arm opens on day 31 through it), the
	 * upgrade day included — run after that day's upgrade, on its result. A
	 * thrown failure lands in the same integrity wrapper as the day-1 hooks,
	 * so the invalid result carries the reports closed so far (e.g. 30 at
	 * day 31).
	 */
	onDay?: (state: GameState, day: number) => GameState;
	/**
	 * Optional pre-tick seam for the historical matched-start pair harness:
	 * receives each staged day-1 state before the first tick and may throw a
	 * `HarborIntegrityError` to invalidate the arm with zero ticks.
	 */
	checkStartState?: (stage: 'post-setup' | 'post-targets', state: GameState) => void;
}

/**
 * One fixed native run shared by every diagnostic arm:
 * `runBot('idle', 'convenience', seed, days, onDay)` — day 1 runs the declared
 * setup (guarding the declared store count), applies the paid targets when
 * the arm's policy says so, validates their actual readback when explicitly
 * requested, then captures the day-1 snapshot; `upgradeDay` issues the
 * founding-store upgrade (never when null); the optional post-day-one `onDay`
 * runs before every later close (delayed HPA-1102 day-31 opening), the
 * upgrade day included — after that day's upgrade, on its result. A thrown
 * setup/integrity failure is caught and returned as
 * `{ status: 'invalid', reason, reportsAtFailure }`; `reportsAtFailure` is
 * `null` only when no count was captured (the post-run missing-hook guard does
 * capture one). Hook failures land before `advanceDay`, so a day-1 defect
 * fails with zero ticks.
 */
export function runHarborDiagnosticArm<TArm extends string>(
	options: HarborDiagnosticArmOptions<TArm>
): HarborDiagnosticArmResult<TArm> {
	const {
		seed,
		arm,
		setup,
		expectedStoreCount,
		applyTargets,
		validateTargetReadback = false,
		upgradeDay,
		days = HARBOR_RUN_DAYS,
		onDay,
		checkStartState
	} = options;
	if (!Number.isSafeInteger(days) || days <= 0) {
		return {
			status: 'invalid',
			seed,
			arm,
			reason: `days must be a positive safe integer, got ${days}`,
			reportsAtFailure: 0
		};
	}
	try {
		let setupReceipt: SetupReceipt | undefined;
		let day1: GameState | undefined;
		let targets: TargetsReceipt | undefined;
		let upgrade: UpgradeReceipt | undefined;
		const { game } = runBot('idle', HARBOR_ARCHETYPE_ID, seed, days, (state, day) => {
			try {
				if (day === 1) {
					const opened = setup(state, seed);
					setupReceipt = opened.receipt;
					let staged = opened.game;
					// Pre-tick integrity (historical pair harness): the staged state
					// must equal its expected snapshot; the throw lands before advanceDay.
					checkStartState?.('post-setup', staged);
					if (
						opened.game.stores.length !== expectedStoreCount ||
						opened.receipt.stores.length !== expectedStoreCount
					) {
						throw new HarborIntegrityError(
							`setup produced ${opened.game.stores.length} store(s) and a ${opened.receipt.stores.length}-store receipt, expected ${expectedStoreCount}`,
							state.reports.length
						);
					}
					if (applyTargets) {
						const preTargets = staged;
						staged = applyHarborStockTargets(staged, expectedStoreCount);
						if (validateTargetReadback) {
							// The TargetsReceipt echoes constants; only the post-command
							// state proves the targets (and nothing else) changed.
							const targetReasons = targetStateReasons(preTargets, staged);
							if (targetReasons.length > 0) {
								throw new HarborIntegrityError(targetReasons[0]!, state.reports.length);
							}
						}
						targets = buildTargetsReceipt(staged);
						checkStartState?.('post-targets', staged);
					}
					day1 = staged;
					return staged;
				}
				if (upgradeDay !== null && day === upgradeDay) {
					const attempt = upgradeFoundingStore(state);
					upgrade = attempt.receipt;
					// The post-day-one hook runs before EVERY advanceDay — the
					// upgrade day included (after the upgrade, on its result) —
					// so a caller action is never silently skipped that day.
					if (onDay) return onDay(attempt.game, day);
					return attempt.game;
				}
				if (onDay && day > 1) return onDay(state, day);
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
		if (!setupReceipt || !day1 || (upgradeDay !== null && !upgrade)) {
			throw new HarborIntegrityError(
				upgradeDay === null
					? 'day-1 setup hook did not run'
					: 'day-1 setup or day-62 upgrade hook did not run',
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
			...(upgrade ? { upgrade } : {})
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
 * Historical HPA-1147 wrapper: two stores, treatment-only targets, the
 * unconditional day-62 upgrade, and the optional positional matched-start
 * preflight seam. The historical contracts stay non-optional: a complete arm
 * always carries its upgrade receipt (a missing hook is invalid evidence).
 */
export function runHarborSelfFundingArm(
	seed: number,
	arm: HarborArm,
	setup: HarborSetup = openSecondHarborStore,
	expected?: MatchedStartPreflight
): ArmResult {
	const result = runHarborDiagnosticArm<HarborArm>({
		seed,
		arm,
		setup,
		expectedStoreCount: 2,
		applyTargets: arm === 'treatment',
		upgradeDay: HARBOR_UPGRADE_DAY,
		checkStartState: expected
			? (stage, state) =>
					assertHookStateMatches(
						seed,
						arm,
						stage,
						state,
						stage === 'post-targets' ? expected.treatment : expected.control
					)
			: undefined
	});
	if (result.status === 'invalid') return result;
	if (!result.upgrade) {
		// Unreachable with a non-null upgrade schedule (the core already returns
		// invalid); narrows the core's optional receipt for the historical type.
		return invalidArm(
			seed,
			arm,
			'day-1 setup or day-62 upgrade hook did not run',
			result.game.reports.length
		);
	}
	return { ...result, upgrade: result.upgrade };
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

function isPinnedTargetProduct(productId: ProductId): boolean {
	return (HARBOR_TARGET_PRODUCT_IDS as readonly string[]).includes(productId);
}

/**
 * Stored native Par default for a pinned SKU, read through the engine's own
 * default-product helper — never a re-derived multiplier or a policy-scaled value.
 */
function nativeParDefault(productId: ProductId) {
	return createStoreProduct(productId);
}

function stockHealthReasons(state: GameState): string[] {
	const reasons: string[] = [];
	for (const store of state.stores) {
		const expectedHealth = calculateStockHealth(store.products);
		if (store.stockHealth !== expectedHealth) {
			reasons.push(
				`store ${store.id} stockHealth ${store.stockHealth} does not equal calculateStockHealth (${expectedHealth})`
			);
		}
	}
	return reasons;
}

function nativeStockHealthReason(armName: string, arm: GameState): string | null {
	const [reason] = stockHealthReasons(arm);
	return reason ? `arm ${armName} ${reason}` : null;
}

/**
 * A copy of the state with only the fields the pinned target protocol may
 * change flattened to constants: the eight pinned target fields and derived
 * `stockHealth`.
 */
function stripPinnedTargetState(state: GameState): GameState {
	const stripped = structuredClone(state);
	for (const store of stripped.stores) {
		store.stockHealth = 0;
		for (const product of store.products) {
			if (!isPinnedTargetProduct(product.productId)) continue;
			product.reorderThreshold = 0;
			product.targetStock = 0;
		}
	}
	return stripped;
}

/**
 * Day-1 target-command readback for every arm that applies the paid targets:
 * the ACTUAL post-command state must carry the pinned water 450 / snacks 400
 * targets in every store, `stockHealth` must equal the native derivation, and
 * nothing outside the eight target fields and derived health may change (so a
 * grant or any other side effect is caught).
 */
export function targetStateReasons(before: GameState, after: GameState): string[] {
	const reasons: string[] = [];
	for (const store of sortStoresById(after.stores)) {
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const product = store.products.find((candidate) => candidate.productId === productId);
			const target = harborTargetFor(productId);
			if (!product) {
				reasons.push(
					`target readback for ${store.id}/${productId} is missing, expected ${target}/${target}`
				);
				continue;
			}
			if (product.reorderThreshold !== target || product.targetStock !== target) {
				reasons.push(
					`target readback for ${store.id}/${productId} is ${product.reorderThreshold}/${product.targetStock}, expected ${target}/${target}`
				);
			}
		}
	}
	reasons.push(...stockHealthReasons(after));
	if (!isDeepStrictEqual(stripPinnedTargetState(before), stripPinnedTargetState(after))) {
		reasons.push('target commands changed state outside the pinned target/stockHealth fields');
	}
	return reasons;
}

/**
 * Seed-level matched-start integrity, checked on the ACTUAL day-1 states
 * before any tick: the post-setup snapshot runs once and is cloned for
 * treatment; the eight pinned threshold/target fields must hold exactly
 * water 450/450 and snacks 400/400 on treatment (and exactly the native Par
 * defaults on control, checked before the targets are applied), `stockHealth` must equal `calculateStockHealth` for every
 * store in both arms, and after overwriting those ten fields with a constant
 * on clones of both arms everything else must deep-equal.
 */
function matchedStartStateReasons(control: GameState, treatment: GameState): string[] {
	const reasons: string[] = [];
	for (const [armName, arm] of [
		['control', control],
		['treatment', treatment]
	] as const) {
		for (const store of sortStoresById(arm.stores)) {
			for (const product of store.products) {
				if (!isPinnedTargetProduct(product.productId)) continue;
				const target = harborTargetFor(product.productId);
				const holdsTarget = product.reorderThreshold === target && product.targetStock === target;
				if (armName === 'control') {
					const par = nativeParDefault(product.productId);
					if (
						product.reorderThreshold !== par.reorderThreshold ||
						product.targetStock !== par.targetStock
					) {
						reasons.push(
							`control arm is not at native Par defaults: ${store.id}/${product.productId}`
						);
					}
				}
				if (armName === 'treatment' && !holdsTarget) {
					reasons.push(
						`matched-start target for ${store.id}/${product.productId} is ${product.reorderThreshold}/${product.targetStock}, expected ${target}/${target}`
					);
				}
				if (armName === 'control' && holdsTarget) {
					reasons.push(
						`control Par default for ${store.id}/${product.productId} equals the treatment target ${target}; the lever would be a no-op`
					);
				}
			}
		}
		const healthReason = nativeStockHealthReason(armName, arm);
		if (healthReason) reasons.push(healthReason);
	}
	// Outside the ten pinned fields the arms must be identical: overwrite
	// those fields with a constant on clones of both and deep-compare.
	const strippedControl = stripPinnedTargetState(control);
	const strippedTreatment = stripPinnedTargetState(treatment);
	if (!isDeepStrictEqual(strippedControl, strippedTreatment)) {
		reasons.push('matched-start arms differ outside the pinned target/stockHealth fields');
	}
	return reasons;
}

function evaluateMatchedStartGate(seed: number, setup: HarborSetup): MatchedStartGate {
	const founded = createFoundingGame(HARBOR_ARCHETYPE_ID, seed).game;
	const control = setup(founded, seed).game;
	// Control Par-defaults are checked BEFORE the treatment targets are
	// applied: a control field already at the treatment value would make the
	// target command a no-op and mask this reason with the wrong one.
	for (const store of sortStoresById(control.stores)) {
		for (const product of store.products) {
			if (!isPinnedTargetProduct(product.productId)) continue;
			const par = nativeParDefault(product.productId);
			if (
				product.reorderThreshold !== par.reorderThreshold ||
				product.targetStock !== par.targetStock
			) {
				return {
					ok: false,
					reason: `control arm is not at native Par defaults: ${store.id}/${product.productId}`
				};
			}
		}
	}
	const treatment = applyHarborStockTargets(structuredClone(control));
	const reasons = matchedStartStateReasons(control, treatment);
	if (reasons.length > 0) return { ok: false, reason: reasons[0]! };
	return { ok: true, preflight: { control, treatment } };
}

/**
 * Pre-tick arm integrity: the hook's actual day-1 state must deep-equal the
 * preflight's validated snapshot for its stage — control: post-setup;
 * treatment: post-setup (pre-targets, equal to the control baseline) and
 * post-targets. Raises `HarborIntegrityError` carrying the reports closed at
 * raise time (0 before the first tick) so the arm is recorded invalid with a
 * provable tick count before day 1 advances.
 */
function assertHookStateMatches(
	seed: number,
	arm: HarborArm,
	stage: 'post-setup' | 'post-targets',
	actual: GameState,
	expected: GameState
): void {
	if (!isDeepStrictEqual(expected, actual)) {
		throw new HarborIntegrityError(
			`seed ${seed} arm ${arm} ${stage} state diverges from the matched-start expectation`,
			actual.reports.length
		);
	}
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

/**
 * Shared evidence face for the HPA-1091 diagnostic arms: the historical
 * fields with the upgrade receipt optional (the expansion protocol never
 * upgrades) plus the month-two and full-run cash-flow accumulators collected
 * by the same single report traversal. Kept separate from the unchanged
 * historical `ArmEvidence`, whose upgrade receipt is required.
 */
export interface BaseArmEvidence extends Omit<ArmEvidence, 'upgrade'> {
	upgrade?: UpgradeReceipt;
	/** Operating cash flow accumulated over days 31..60. */
	operatingCashFlowDays31To60: number;
	/** Full-run operating cash flow (days 1..63). */
	totalOperatingCashFlow: number;
	/** Full-run financing cash flow (days 1..63). */
	totalFinancingCashFlow: number;
}

/** Cash checkpoints collected in the horizon traversal: legacy closes plus 90/93. */
export interface HorizonCashCheckpoints {
	7: number | null;
	30: number | null;
	60: number | null;
	62: number | null;
	63: number | null;
	90: number | null;
	93: number | null;
}

/** Payroll checkpoints collected in the horizon traversal: 30/60 plus 90. */
export interface HorizonPayrollCheckpoints {
	30: number | null;
	60: number | null;
	90: number | null;
}

/**
 * Horizon superset of `BaseArmEvidence`: every legacy field plus the 90/93
 * cash checkpoints, payroll at close 90, the days 61–90 income/OCF windows,
 * the summed direct receipt debits and the terminal debt-adjusted cash. The
 * historical `summarizeHarborDiagnosticArm`/`summarizeHarborArm` project it
 * back to their unchanged 63-day shapes.
 */
export interface HorizonArmEvidence extends Omit<BaseArmEvidence, 'cashAt' | 'payrollAt'> {
	cashAt: HorizonCashCheckpoints;
	payrollAt: HorizonPayrollCheckpoints;
	/** Operating income accumulated over days 61..90 (0 below a 90-day horizon). */
	operatingIncomeDays61To90: number;
	/** Operating cash flow accumulated over days 61..90. */
	operatingCashFlowDays61To90: number;
	/** Σ debit over the ordered receipts (day-one setup plus any later opening). */
	totalDirectDebits: number;
	/** Cash at the terminal close (`days`) minus native total amount due. */
	debtAdjustedCashAtHorizon: number | null;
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

/**
 * Pure verdict aggregation over the judged pairs: INVALID when any invalid
 * reason exists or the matrix is not exactly one pair per pinned seed, PASS
 * only when every pinned pair passes, else NO-GO — independent of any live
 * economic result, so a future replay that legitimately lands NO-GO cannot
 * fail the suite.
 */
export function aggregateHarborVerdict(
	pairs: PairVerdict[],
	invalidReasons: string[]
): HarborJudgmentVerdict {
	if (invalidReasons.length > 0) return 'INVALID';
	const completePinnedMatrix =
		pairs.length === HARBOR_SEEDS.length &&
		HARBOR_SEEDS.every((seed) => pairs.filter((pair) => pair.seed === seed).length === 1);
	if (!completePinnedMatrix) return 'INVALID';
	return pairs.every((pair) => pair.pass) ? 'PASS' : 'NO-GO';
}

/** Pre-registered day-62 upgrade cost (level 1→2, pinned by the spec). */
const HARBOR_UPGRADE_COST = 8_000;

/** Ordered-days completeness reason for an arm's native reports. */
function incompleteReportsReason(days: number): string {
	return `reports are not the complete ordered days 1..${days}`;
}

/** Criteria 1–2 face of an arm: the same fields on `ArmEvidence` and `BaseArmEvidence`. */
export type SolvencyCriterionEvidence = Pick<
	BaseArmEvidence,
	| 'paidStockSalesBounds'
	| 'payrollAt'
	| 'expectedPayroll'
	| 'minObservableCash'
	| 'missedPayments'
	| 'terminalArrears'
>;

/** Options for the shared solvency criteria: HPA-1102 turns the payroll gate off. */
export interface SolvencyFailureOptions {
	/**
	 * Check full actual payroll at closes 30/60 (default true). HPA-1102 passes
	 * false — it reports native payrolls without an equality gate — while the
	 * HPA-1147/HPA-1091 predicates keep the historical default.
	 */
	checkPayroll?: boolean;
}

/**
 * Shared solvency criteria 1–2 (design §5): positive paid import units and
 * conservative paid-stock sales bound on every expected (store, SKU); no
 * negative observable cash, full actual payroll at closes 30/60 (with
 * `checkPayroll`, on by default), no missed
 * scheduled installment and no terminal arrears. Returns the failure reasons
 * in the historical order; empty means the shared criteria hold. The matching
 * arm supplies its own store/SKU set through `paidStockSalesBounds`.
 */
export function solvencyFailures(
	evidence: SolvencyCriterionEvidence,
	options?: SolvencyFailureOptions
): string[] {
	const { checkPayroll = true } = options ?? {};
	const failures: string[] = [];
	for (const bound of evidence.paidStockSalesBounds) {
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
	if (checkPayroll) {
		for (const day of [30, 60] as const) {
			const actual = evidence.payrollAt[day];
			if (actual !== evidence.expectedPayroll) {
				failures.push(
					`payroll at close ${day} was ${formatMoneyOrNull(actual)}, expected full ${formatMoney(evidence.expectedPayroll)}`
				);
			}
		}
	}
	if (evidence.minObservableCash < 0) {
		failures.push(`negative observable cash: minimum ${formatMoney(evidence.minObservableCash)}`);
	}
	if (evidence.missedPayments !== 0) {
		failures.push(`${evidence.missedPayments} missed scheduled installment(s) since setup`);
	}
	if (evidence.terminalArrears) failures.push('terminal loan arrears');
	return failures;
}

/**
 * Paid-stock evidence coverage (criterion 1 evidence): exactly one row per
 * ACTUAL expected setup store id × pinned SKU for the declared store count.
 * The expected ids come from the (last) setup receipt, never from the report
 * rows themselves. Missing, duplicate, extra or wrong-store rows are INVALID
 * evidence — never a silent skip or an economic NO-GO. Shared by HPA-1091 and
 * the HPA-1102 horizon arms.
 */
export function paidStockCoverageReasons(
	evidence: Pick<BaseArmEvidence, 'paidStockSalesBounds'>,
	expectedStoreIds: readonly string[],
	expectedStoreCount: number,
	role: string
): string[] {
	const reasons: string[] = [];
	const storeIds = [...new Set(expectedStoreIds)];
	if (storeIds.length !== expectedStoreCount) {
		reasons.push(
			`${role} arm declares ${storeIds.length} distinct store id(s), expected ${expectedStoreCount}`
		);
	}
	const bounds = evidence.paidStockSalesBounds;
	for (const storeId of storeIds) {
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const rows = bounds.filter(
				(bound) => bound.storeId === storeId && bound.productId === productId
			);
			if (rows.length === 0) {
				reasons.push(
					`${role} arm is missing paid-stock evidence for store ${storeId} ${productId}`
				);
			} else if (rows.length > 1) {
				reasons.push(
					`${role} arm has ${rows.length} paid-stock evidence rows for store ${storeId} ${productId}, expected exactly 1`
				);
			}
		}
	}
	for (const bound of bounds) {
		const expectedPair =
			storeIds.includes(bound.storeId) &&
			(HARBOR_TARGET_PRODUCT_IDS as readonly string[]).includes(bound.productId);
		if (!expectedPair) {
			reasons.push(
				`${role} arm has paid-stock evidence outside the expected stores/SKUs: ${bound.storeId} ${bound.productId}`
			);
		}
	}
	return reasons;
}

/** Structural face of an arm summary needed to decide evidence validity. */
export interface ArmValidityEvidence {
	reportsComplete: boolean;
	newPrincipalBorrowed: number;
	refinancedPrincipal: number;
	unexpectedSkus: string[];
	productCatalogUnchanged: boolean;
	unexpectedFreeReceipts: number;
	/** Evidence-level defects recorded while summarizing the arm. */
	invalidReasons: string[];
	upgrade?: UpgradeReceipt;
}

export interface ArmValidityOptions {
	/** Reason prefix, e.g. `control` produces `control arm ...`. */
	role: string;
	/** Required upgrade day; null when the arm must carry no upgrade receipt. */
	upgradeDay: number | null;
	/** Founding store the required upgrade must target (ignored without a schedule). */
	foundingStoreId?: string;
	/** True when unexpected free receipts invalidate the arm. */
	freeReceiptsInvalid: boolean;
	/** True when a day-1 snapshot exists to compare the catalog against. */
	catalogComparable: boolean;
	/**
	 * Diagnostic horizon for the incomplete-reports reason (default 63). The
	 * HPA-1102 horizon passes 93 so its reason names the real window.
	 */
	days?: number;
}

/**
 * Shared arm evidence validity in the historical order: the five common
 * checks, then the mode-specific upgrade/free-receipt reasons (a required
 * upgrade keeps the historical per-check reasons; a null schedule rejects any
 * receipt), then the summary's own invalid reasons. A required missing upgrade
 * stays a summary reason (`missing upgrade receipt`), never a duplicate here.
 */
export function armValidityReasons(
	evidence: ArmValidityEvidence,
	options: ArmValidityOptions
): string[] {
	const { role } = options;
	const reasons: string[] = [];
	if (!evidence.reportsComplete) {
		reasons.push(`${role} arm ${incompleteReportsReason(options.days ?? HARBOR_RUN_DAYS)}`);
	}
	if (evidence.newPrincipalBorrowed > 0) {
		reasons.push(
			`${role} arm borrowed new principal: ${formatMoney(evidence.newPrincipalBorrowed)}`
		);
	}
	if (evidence.refinancedPrincipal > 0) {
		reasons.push(`${role} arm refinanced principal: ${formatMoney(evidence.refinancedPrincipal)}`);
	}
	if (evidence.unexpectedSkus.length > 0) {
		reasons.push(
			`${role} arm has unexpected report SKUs outside the pinned pairs: ${evidence.unexpectedSkus.join(', ')}`
		);
	}
	if (options.catalogComparable && !evidence.productCatalogUnchanged) {
		reasons.push(`${role} arm store product catalog changed across the run`);
	}
	const upgrade = evidence.upgrade;
	if (options.upgradeDay === null) {
		if (upgrade) {
			reasons.push(`${role} arm carries an unexpected upgrade receipt on day ${upgrade.day}`);
		}
	} else if (upgrade) {
		if (upgrade.grantedUnits !== 0) {
			reasons.push(
				`${role} arm day-${options.upgradeDay} upgrade granted ${upgrade.grantedUnits} free unit(s) across the store's products`
			);
		}
		if (upgrade.day !== options.upgradeDay) {
			reasons.push(
				`${role} arm day-${options.upgradeDay} upgrade receipt records day ${upgrade.day}, expected ${options.upgradeDay}`
			);
		}
		if (options.foundingStoreId && upgrade.storeId !== options.foundingStoreId) {
			reasons.push(
				`${role} arm day-${options.upgradeDay} upgrade receipt targets ${upgrade.storeId}, expected founding store ${options.foundingStoreId}`
			);
		}
	}
	if (options.freeReceiptsInvalid && evidence.unexpectedFreeReceipts !== 0) {
		reasons.push(
			`${role} arm received ${evidence.unexpectedFreeReceipts} unexpected free receipt unit(s) (warehouse or non-paid)`
		);
	}
	for (const reason of evidence.invalidReasons) reasons.push(`${role} arm: ${reason}`);
	return reasons;
}

function boundKey(storeId: string, productId: ProductId): string {
	return `${storeId}|${productId}`;
}

/** Same stores and productIds per store, in order, from the day-1 snapshot to the final state. */
function catalogUnchangedAcrossRun(before: GameState, after: GameState): boolean {
	const beforeById = new Map(before.stores.map((store) => [store.id, store]));
	return (
		after.stores.length === before.stores.length &&
		after.stores.every((store) => {
			const previous = beforeById.get(store.id);
			return (
				previous !== undefined &&
				previous.products.length === store.products.length &&
				previous.products.every(
					(product, index) => product.productId === store.products[index]?.productId
				)
			);
		})
	);
}

/** Day-1 pinned target readback for one store; the receipt echoes constants, so only state proves they landed. */
function targetReadbackReasons(store: GameState['stores'][number]): string[] {
	const reasons: string[] = [];
	for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
		const product = store.products.find((candidate) => candidate.productId === productId);
		if (!product) continue;
		const target = harborTargetFor(productId);
		if (product.reorderThreshold !== target || product.targetStock !== target) {
			reasons.push(
				`day-1 target for ${store.id}/${productId} is ${product.reorderThreshold}/${product.targetStock}, expected ${target}/${target}`
			);
		}
	}
	return reasons;
}

/** Day-1 pinned target readback across the actual state, independent of the upgrade schedule. */
function day1TargetReadbackReasons(day1: GameState | undefined): string[] {
	if (!day1) return [];
	return sortStoresById(day1.stores).flatMap((store) => targetReadbackReasons(store));
}

/**
 * Completed day-1 snapshot against the setup receipt it claims: cash, store
 * identities (id, tile), the complete opening product/quantity set and native
 * `stockHealth`. Target-protocol readback is checked separately because it is
 * independent of the upgrade schedule.
 */
function day1SnapshotReasons(
	setup: SetupReceipt | undefined,
	day1: GameState | undefined,
	expectedStoreCount: 1 | 2
): string[] {
	if (!setup || !day1) return [];
	const reasons: string[] = [];
	if (day1.stores.length !== expectedStoreCount) {
		reasons.push(
			`day-1 state holds ${day1.stores.length} store(s), expected ${expectedStoreCount}`
		);
	}
	if (day1.cash !== setup.cashAfter) {
		reasons.push(
			`day-1 cash ${formatMoney(day1.cash)} does not match setup cashAfter ${formatMoney(setup.cashAfter)}`
		);
	}
	const day1Ids = sortStoresById(day1.stores).map((store) => store.id);
	const setupIds = setup.stores.map((store) => store.id);
	if (!isDeepStrictEqual(day1Ids, setupIds)) {
		reasons.push(
			`day-1 store ids [${day1Ids.join(', ')}] do not match setup receipt [${setupIds.join(', ')}]`
		);
	}
	for (const storeReceipt of setup.stores) {
		const store = day1.stores.find((candidate) => candidate.id === storeReceipt.id);
		if (!store) {
			reasons.push(`day-1 state is missing setup store ${storeReceipt.id}`);
			continue;
		}
		if (store.tileId !== storeReceipt.tileId) {
			reasons.push(
				`day-1 store ${store.id} is on tile ${store.tileId}, setup receipt records ${storeReceipt.tileId}`
			);
		}
		// Compare the COMPLETE product/quantity set in both directions: a
		// missing lot, a changed quantity, a duplicated SKU and an unrecorded
		// extra SKU are all receipt discrepancies.
		for (const lot of storeReceipt.openingLots) {
			const matches = store.products.filter((product) => product.productId === lot.productId);
			if (matches.length === 0) {
				reasons.push(`day-1 store ${store.id} is missing setup SKU ${lot.productId}`);
			} else if (matches.length > 1) {
				reasons.push(
					`day-1 store ${store.id} lists ${matches.length} ${lot.productId} products, setup receipt records 1`
				);
			} else if (getStoreProductStock(matches[0]!) !== lot.quantity) {
				reasons.push(
					`day-1 store ${store.id} ${lot.productId} stock ${getStoreProductStock(matches[0]!)} does not match the setup receipt lot ${lot.quantity}`
				);
			}
		}
		for (const product of store.products) {
			if (storeReceipt.openingLots.some((lot) => lot.productId === product.productId)) continue;
			reasons.push(
				`day-1 store ${store.id} has SKU ${product.productId} (stock ${getStoreProductStock(product)}) that the setup receipt does not record`
			);
		}
	}
	reasons.push(...stockHealthReasons(day1));
	return reasons;
}

/** Mode options: declared store count, and whether the protocol issues a day-62 upgrade. */
export interface HarborDiagnosticSummaryOptions {
	/** Declared post-setup store count: 1 (founding only) or 2 (founding plus the opened second store). */
	expectedStoreCount: 1 | 2;
	/**
	 * True for the historical HPA-1147 protocol: a required upgrade receipt
	 * with its day-61/62 cash boundary checks. False for HPA-1091: no upgrade
	 * (an unexpected receipt is INVALID through the shared validity helper) and
	 * strict setup-to-final cash continuity instead.
	 */
	expectUpgrade: boolean;
	/** True only when the protocol applied the pinned paid targets on day 1. */
	expectTargets?: boolean;
}

/** Horizon options: declared initial/final store counts, horizon length, ordered receipts. */
export interface HarborHorizonSummaryOptions {
	/** Declared day-one post-setup store count (1 for one/delayed, 2 for immediate). */
	expectedInitialStoreCount: 1 | 2;
	/** Declared terminal store count; defaults to `expectedInitialStoreCount`. */
	expectedFinalStoreCount?: 1 | 2;
	/** Diagnostic horizon in native closes (default 63). */
	days?: number;
	/**
	 * Ordered setup receipts: the day-one receipt first, then any later opening
	 * receipt in day order (the delayed HPA-1102 arm appends its day-31
	 * receipt). Each store's bounds and birth day are seeded at its FIRST
	 * receipt appearance; later receipts must extend the earlier store
	 * identities and catalog. Defaults to the arm's day-one setup receipt only.
	 */
	receipts?: SetupReceipt[];
	expectUpgrade: boolean;
	expectTargets?: boolean;
	/**
	 * When true, the terminal-vs-last-receipt identity block runs even without
	 * later receipts, against the LAST declared receipt (for single-receipt
	 * arms that is the day-one receipt, labeled `day-1`): the terminal store
	 * count equals `expectedFinalStoreCount` and every last-receipt store is
	 * present at terminal with the same tile, level and ordered product ids.
	 * Default false keeps the legacy single-receipt behavior exactly.
	 */
	compareTerminalToLastReceipt?: boolean;
}

/**
 * Read one completed arm in ONE pass over its native reports (plus the
 * ordered receipts and upgrade receipt): completeness, checkpoints, cash
 * boundaries, payroll, repayment deltas, borrow/refinance sums, import
 * receipts, the declared initial/final counts' pinned per-pair paid-stock
 * bounds (each store seeded at its first receipt appearance and gated by its
 * birth day), the 31–60 and 61–90 income/OCF windows, full-run operating and
 * financing cash flow, summed direct receipt debits, terminal debt-adjusted
 * cash, and the upgrade receipt. No `measureRun`, no second ledger, no
 * redundant summation — report fields and native finance helpers only.
 */
export function summarizeHarborHorizonArm<TArm extends string>(
	result: HarborDiagnosticCompleteArm<TArm>,
	options: HarborHorizonSummaryOptions
): HorizonArmEvidence {
	const {
		expectedInitialStoreCount,
		expectedFinalStoreCount = expectedInitialStoreCount,
		days = HARBOR_RUN_DAYS,
		expectUpgrade,
		expectTargets = false,
		compareTerminalToLastReceipt = false
	} = options;
	const reports = result.game.reports;
	const invalidReasons: string[] = [];
	// Runtime presence guards: only a forged/mutated object can lack these.
	// Record invalid evidence instead of dereferencing into a throw.
	const declaredReceipts: (SetupReceipt | undefined)[] = options.receipts ?? [
		result.setup as SetupReceipt | undefined
	];
	const setup = declaredReceipts[0];
	const laterReceipts = declaredReceipts
		.slice(1)
		.filter((receipt): receipt is SetupReceipt => Boolean(receipt));
	const upgrade = result.upgrade as UpgradeReceipt | undefined;
	const day1: GameState | undefined = result.day1;
	if (!setup) invalidReasons.push('missing setup receipt');
	if (expectUpgrade && !upgrade) invalidReasons.push('missing upgrade receipt');
	if (!day1) invalidReasons.push('missing day-1 snapshot');
	// A declared initial→final expansion (the delayed HPA-1102 arm) must
	// carry its day-31 opening receipt: without this check a declared 1→2
	// arm could pass on a single one-store receipt and a one-store terminal.
	const delayedDeclared = expectedFinalStoreCount !== expectedInitialStoreCount;
	if (delayedDeclared && laterReceipts.length === 0) {
		invalidReasons.push(
			`declared ${expectedInitialStoreCount}→${expectedFinalStoreCount} expansion carries no day-${HARBOR_DELAYED_OPEN_DAY} opening receipt`
		);
	} else if (
		delayedDeclared &&
		laterReceipts[laterReceipts.length - 1]!.day !== HARBOR_DELAYED_OPEN_DAY
	) {
		invalidReasons.push(
			`day-${laterReceipts[laterReceipts.length - 1]!.day} receipt is not the required day-${HARBOR_DELAYED_OPEN_DAY} delayed opening`
		);
	}
	// The pinned pairs: each receipt store × {water, snacks}, seeded at the
	// store's FIRST receipt appearance. A missing opening lot is invalid
	// evidence — never a substituted zero that would inflate the paid-sales
	// bound. Each later receipt must extend the earlier store identities (id,
	// tile, level, ordered opening-lot product ids); lot QUANTITIES are live
	// inventory and never compared across receipts.
	type AccumulatedBound = Omit<HarborPaidStockSalesBound, 'lowerBound'> & {
		wasteUnits: number;
		shrinkUnits: number;
	};
	const bounds = new Map<string, AccumulatedBound>();
	const birthDayByStore = new Map<string, number>();
	const preBirthStoreRows = new Set<string>();
	const receiptBoundaryByDay = new Map(laterReceipts.map((receipt) => [receipt.day, receipt]));
	let previousReceipt: SetupReceipt | undefined;
	for (const receipt of declaredReceipts) {
		if (!receipt) continue;
		const isFirst = receipt === declaredReceipts[0];
		const label = isFirst ? 'setup receipt' : `day-${receipt.day} receipt`;
		if (previousReceipt && receipt.day <= previousReceipt.day) {
			invalidReasons.push(
				`${label} day ${receipt.day} does not follow the previous receipt day ${previousReceipt.day}`
			);
		}
		// A later receipt must sit inside the report horizon: outside it no
		// report carries the receipt's boundary, so its debit leaves the
		// founding cash without any continuity check (the reconciliation still
		// counts the debit below).
		if (!isFirst && (receipt.day <= 1 || receipt.day > days)) {
			invalidReasons.push(`day-${receipt.day} receipt lies outside the 1..${days} report horizon`);
		}
		// Store-count/distinct-id pins apply to the day-one receipt (initial
		// count) and the LAST receipt (final count); middle receipts only
		// validate that they extend their predecessor. A receipt that is both
		// first and last (a declared expansion's setup-only evidence) is
		// checked against BOTH counts when they differ, and once when they are
		// equal (no duplicated legacy message).
		const isLast = receipt === declaredReceipts[declaredReceipts.length - 1];
		const expectedCounts = isFirst
			? isLast && expectedFinalStoreCount !== expectedInitialStoreCount
				? [expectedInitialStoreCount, expectedFinalStoreCount]
				: [expectedInitialStoreCount]
			: isLast
				? [expectedFinalStoreCount]
				: [];
		const stores = receipt.stores;
		const storeIds = stores.map((store) => store.id);
		for (const expectedCount of expectedCounts) {
			if (stores.length !== expectedCount) {
				invalidReasons.push(`${label} lists ${stores.length} store(s), expected ${expectedCount}`);
			}
			if (new Set(storeIds).size !== expectedCount) {
				invalidReasons.push(
					`${label} does not carry ${expectedCount === 2 ? 'two' : expectedCount} distinct store ids: [${storeIds.join(', ')}]`
				);
			}
		}
		if (previousReceipt) {
			for (const earlier of previousReceipt.stores) {
				const store = stores.find((candidate) => candidate.id === earlier.id);
				if (!store) {
					invalidReasons.push(`${label} is missing earlier store ${earlier.id}`);
					continue;
				}
				if (store.tileId !== earlier.tileId) {
					invalidReasons.push(
						`${label} store ${store.id} moved from tile ${earlier.tileId} to ${store.tileId}`
					);
				}
				if (store.level !== earlier.level) {
					invalidReasons.push(
						`${label} store ${store.id} changed level ${earlier.level} to ${store.level}`
					);
				}
				const earlierProductIds = earlier.openingLots.map((lot) => lot.productId);
				const productIds = store.openingLots.map((lot) => lot.productId);
				if (!isDeepStrictEqual(productIds, earlierProductIds)) {
					invalidReasons.push(
						`${label} store ${store.id} opening-lot product ids [${productIds.join(', ')}] do not match the earlier ordered ids [${earlierProductIds.join(', ')}]`
					);
				}
			}
		}
		for (const storeReceipt of stores) {
			// First appearance alone initializes the store's birth day and its
			// opening lots; later appearances never reseed the bounds.
			const firstAppearance = !birthDayByStore.has(storeReceipt.id);
			if (firstAppearance) birthDayByStore.set(storeReceipt.id, receipt.day);
			// A declared expansion's new store may FIRST appear only on the
			// day-31 delayed opening: a day-30 opening receipt plus a no-op
			// day-31 receipt must stay invalid, so the first appearance per
			// store id is pinned, not the last receipt's day.
			if (
				firstAppearance &&
				!isFirst &&
				delayedDeclared &&
				receipt.day !== HARBOR_DELAYED_OPEN_DAY
			) {
				// State the actual first-appearance day against the required day —
				// no directional word (a day-35 first appearance is not "before"
				// day 31).
				invalidReasons.push(
					`store ${storeReceipt.id} first appears in the day-${receipt.day} receipt, required day ${HARBOR_DELAYED_OPEN_DAY}`
				);
			}
			for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
				// Exactly ONE opening lot per pinned (store, SKU): `find` would
				// silently take the first of duplicate lots.
				const lots = storeReceipt.openingLots.filter((entry) => entry.productId === productId);
				if (lots.length !== 1) {
					invalidReasons.push(
						lots.length === 0
							? `${label} for store ${storeReceipt.id} is missing the opening lot for ${productId}`
							: `${label} for store ${storeReceipt.id} lists ${lots.length} opening lots for ${productId}, expected exactly 1`
					);
				}
				if (!firstAppearance) continue;
				bounds.set(boundKey(storeReceipt.id, productId), {
					storeId: storeReceipt.id,
					productId,
					paidImportUnits: 0,
					paidImportSpend: 0,
					// Neutral placeholder when the lot count is wrong — the evidence
					// is invalid then and the predicate never runs on it.
					openingFreeUnits: lots.length === 1 ? lots[0]!.quantity : 0,
					otherFreeUnits: 0,
					cumulativeSold: 0,
					wasteUnits: 0,
					shrinkUnits: 0
				});
			}
		}
		previousReceipt = receipt;
	}

	// Upgrade-granted units are free provenance on the targeted (store, SKU):
	// fold them into that pair's otherFreeUnits so lowerBound stays a true
	// lower bound (the predicate separately fails any nonzero grant).
	for (const grant of upgrade?.grantedUnitsByProduct ?? []) {
		const bound = bounds.get(boundKey(upgrade!.storeId, grant.productId));
		if (bound) bound.otherFreeUnits += grant.quantity;
	}
	let reportsOrdered = true;
	let minObservableCash = Math.min(
		setup?.cashAfter ?? Number.POSITIVE_INFINITY,
		upgrade?.cashBefore ?? Number.POSITIVE_INFINITY,
		upgrade?.cashAfter ?? Number.POSITIVE_INFINITY
	);
	const cashAt: HorizonCashCheckpoints = {
		7: null,
		30: null,
		60: null,
		62: null,
		63: null,
		90: null,
		93: null
	};
	const payrollAt: HorizonPayrollCheckpoints = { 30: null, 60: null, 90: null };
	// The terminal close's cash, tracked independently of the named checkpoint
	// days: a horizon whose length is not a checkpoint (e.g. 3 days) still has
	// a terminal close for the debt-adjusted cash and the reconciliation.
	let terminalReportCash: number | null = null;
	const unexpectedSkus = new Set<string>();
	let newPrincipalBorrowed = 0;
	let refinancedPrincipal = 0;
	let operatingIncomeDays31To60 = 0;
	let operatingCashFlowDays31To60 = 0;
	let operatingIncomeDays61To90 = 0;
	let operatingCashFlowDays61To90 = 0;
	let totalOperatingCashFlow = 0;
	let totalFinancingCashFlow = 0;
	let totalImportSpend = 0;
	let firstPaidOrder: HarborFirstPaidOrder | null = null;
	let unexpectedFreeReceipts = 0;
	// Strict no-upgrade cash continuity, accumulated in this same traversal:
	// setup close feeds report 1, each close feeds the next report's
	// pre-finance boundary. Historical arms rely on their upgrade boundary
	// checks instead, because an upgrade legitimately moves cash between
	// reports.
	let previousReport: DailyReport | undefined;
	// Every report day seen in this traversal: a later receipt is only
	// boundary-checked through a report that carries its day, so numeric
	// range alone is not coverage (a day-31.5 receipt sits inside 1..days
	// yet no report ever matches it).
	const reportDays = new Set<number>();
	// Terminal cash reconciliation (design §4): founding cash − Σ direct
	// receipt debits + Σ (operating + financing) over the reports, seeded at
	// the post-setup close minus EVERY declared later receipt debit — an
	// out-of-horizon receipt has no report boundary to subtract its debit
	// at, yet the debit still left the founding cash. Whole-unit money makes
	// the ordering irrelevant. Upgrade arms are exempt — their day-62 debit
	// moves cash between reports, outside any report's stated flows — and
	// keep the historical upgrade boundary checks instead.
	let reconciliationCash = setup
		? setup.cashAfter - laterReceipts.reduce((total, receipt) => total + receipt.debit, 0)
		: null;
	const cashContinuityReasons: string[] = [];
	// Per-close report-row coverage: after a store's birth day, EVERY close
	// must carry that store's row and, on it, one row per pinned SKU. Native
	// reports are built from the game state, so a gap can only be mutated
	// evidence; counted in this same traversal and reported after the loop.
	const missingStoreRows = new Map<string, { count: number; firstClose: number }>();
	const missingSkuRows = new Map<string, { count: number; firstClose: number }>();
	const multipleStoreRows = new Map<string, { count: number; firstClose: number }>();
	const multipleSkuRows = new Map<string, { count: number; firstClose: number }>();
	const countRowDefect = (
		coverage: Map<string, { count: number; firstClose: number }>,
		key: string,
		day: number
	) => {
		const entry = coverage.get(key);
		if (entry) entry.count += 1;
		else coverage.set(key, { count: 1, firstClose: day });
	};
	for (const [index, report] of reports.entries()) {
		reportDays.add(report.day);
		if (report.day !== index + 1) reportsOrdered = false;
		const expectedCloseCash =
			report.cashBefore + report.operatingCashFlow + report.financingCashFlow;
		if (report.cashAfter !== expectedCloseCash) {
			invalidReasons.push(
				`cash reconciliation: report ${report.day} cashAfter ${formatMoney(report.cashAfter)} does not equal cashBefore ${formatMoney(report.cashBefore)} + operating cash flow ${formatMoney(report.operatingCashFlow)} + financing cash flow ${formatMoney(report.financingCashFlow)} (expected ${formatMoney(expectedCloseCash)})`
			);
		}
		for (const [storeId, birthDay] of birthDayByStore) {
			// A store is active on every close from its birth day onward; a
			// missing store row suppresses the per-SKU scan for that close.
			if (birthDay > report.day) continue;
			const storeRows = report.storeReports.filter((row) => row.storeId === storeId);
			if (storeRows.length === 0) {
				countRowDefect(missingStoreRows, storeId, report.day);
				continue;
			}
			if (storeRows.length > 1) {
				countRowDefect(multipleStoreRows, storeId, report.day);
			}
			const storeReport = storeRows[0]!;
			for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
				const productRows = storeReport.productReports.filter((row) => row.productId === productId);
				if (productRows.length === 0) {
					countRowDefect(missingSkuRows, boundKey(storeId, productId), report.day);
				} else if (productRows.length > 1) {
					countRowDefect(multipleSkuRows, boundKey(storeId, productId), report.day);
				}
			}
		}
		if (!expectUpgrade) {
			if (index === 0 && setup && report.cashBefore !== setup.cashAfter) {
				cashContinuityReasons.push(
					`cash continuity: setup cashAfter ${formatMoney(setup.cashAfter)} does not match report ${report.day} cashBefore ${formatMoney(report.cashBefore)}`
				);
			}
			// A later opening receipt legitimately moves cash between closes: its
			// day replaces the report-to-report link with the receipt boundary
			// (previous close cashAfter = receipt cashAfter + debit, receipt
			// cashAfter = this close cashBefore). Upgrade arms keep their own
			// day-61/62 boundary checks and never declare later receipts.
			const boundaryReceipt = receiptBoundaryByDay.get(report.day);
			// Terminal cash reconciliation accumulator (design §4): the declared
			// receipt debits are already seeded out of the founding cash; each
			// close adds its operating + financing flows.
			if (reconciliationCash !== null) {
				reconciliationCash += report.operatingCashFlow + report.financingCashFlow;
			}
			if (boundaryReceipt) {
				if (
					previousReport &&
					previousReport.cashAfter !== boundaryReceipt.cashAfter + boundaryReceipt.debit
				) {
					cashContinuityReasons.push(
						`cash continuity: report ${previousReport.day} cashAfter ${formatMoney(previousReport.cashAfter)} does not match the day-${boundaryReceipt.day} receipt cashAfter + debit ${formatMoney(boundaryReceipt.cashAfter + boundaryReceipt.debit)}`
					);
				}
				if (report.cashBefore !== boundaryReceipt.cashAfter) {
					cashContinuityReasons.push(
						`cash continuity: day-${boundaryReceipt.day} receipt cashAfter ${formatMoney(boundaryReceipt.cashAfter)} does not match report ${report.day} cashBefore ${formatMoney(report.cashBefore)}`
					);
				}
			} else if (previousReport && report.cashBefore !== previousReport.cashAfter) {
				cashContinuityReasons.push(
					`cash continuity: report ${report.day} cashBefore ${formatMoney(report.cashBefore)} does not match report ${previousReport.day} cashAfter ${formatMoney(previousReport.cashAfter)}`
				);
			}
		}
		previousReport = report;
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
			case 90:
				cashAt[90] = report.cashAfter;
				payrollAt[90] = report.payrollCost;
				break;
			case 93:
				cashAt[93] = report.cashAfter;
				break;
		}
		if (report.day === days) terminalReportCash = report.cashAfter;
		minObservableCash = Math.min(
			minObservableCash,
			report.cashBefore,
			report.cashBefore + report.operatingCashFlow,
			report.cashAfter
		);
		newPrincipalBorrowed += report.principalBorrowed;
		refinancedPrincipal += report.refinancedPrincipal;
		totalOperatingCashFlow += report.operatingCashFlow;
		totalFinancingCashFlow += report.financingCashFlow;
		if (report.day >= 31 && report.day <= 60) {
			operatingIncomeDays31To60 += report.operatingIncome;
			operatingCashFlowDays31To60 += report.operatingCashFlow;
		}
		if (report.day >= 61 && report.day <= 90) {
			operatingIncomeDays61To90 += report.operatingIncome;
			operatingCashFlowDays61To90 += report.operatingCashFlow;
		}
		totalImportSpend += report.importSpend;
		for (const storeReport of report.storeReports) {
			const birthDay = birthDayByStore.get(storeReport.storeId);
			const isExpectedStore = birthDay !== undefined;
			// A whole store row that is not a receipt store is unexpected — even
			// when its productReports are empty and the loop below never fires.
			if (!isExpectedStore) unexpectedSkus.add(`${storeReport.storeId}/*`);
			else if (report.day < birthDay) preBirthStoreRows.add(storeReport.storeId);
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
				// Rows for a store before its birth day are invalid evidence and
				// never fold into a bound (the store was not open yet).
				if (isExpectedStore && report.day < birthDay) continue;
				const bound = bounds.get(boundKey(storeReport.storeId, productReport.productId));
				if (!bound) {
					// Unexpected rows are never folded into a bound: an unexpected SKU
					// on an expected store, or a whole store row that is not an
					// expected store.
					unexpectedSkus.add(
						isExpectedStore
							? `${storeReport.storeId}/${productReport.productId}`
							: `${storeReport.storeId}/*`
					);
					continue;
				}
				bound.cumulativeSold += productReport.unitsSold;
				bound.wasteUnits += productReport.wasteUnits;
				bound.shrinkUnits += productReport.shrinkUnits;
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
	// A later receipt whose day carries no report has no boundary to check
	// and would silently escape receipt-day coverage; its debit still counts
	// in the reconciliation and in totalDirectDebits, so the missing report
	// itself is the invalid evidence.
	for (const receipt of laterReceipts) {
		if (!reportDays.has(receipt.day)) {
			invalidReasons.push(`day-${receipt.day} receipt has no matching report in the horizon`);
		}
	}
	// Report rows before a store's birth day (delayed opening): one deduped,
	// store-sorted reason per offending store.
	for (const storeId of [...preBirthStoreRows].sort()) {
		invalidReasons.push(
			`store ${storeId} has report rows before its day-${birthDayByStore.get(storeId)} opening receipt`
		);
	}
	// Per-close row cardinality after a store's birth day: exactly one store
	// row, then exactly one row per pinned SKU on it. One reason per store,
	// then one per (store, pinned SKU), sorted by store id then pinned SKU
	// order. Unconditional: native reports always carry these rows exactly
	// once, so this can only fire on mutated evidence. A missing day-one
	// receipt (no birth days) adds nothing — that evidence is already invalid
	// above.
	for (const storeId of [...birthDayByStore.keys()].sort()) {
		const birthDay = birthDayByStore.get(storeId);
		const missingStore = missingStoreRows.get(storeId);
		if (missingStore) {
			invalidReasons.push(
				`store ${storeId} has no report row on ${missingStore.count} close(s) after its day-${birthDay} opening receipt (first close ${missingStore.firstClose})`
			);
		}
		const multipleStore = multipleStoreRows.get(storeId);
		if (multipleStore) {
			invalidReasons.push(
				`store ${storeId} has multiple report rows on ${multipleStore.count} close(s) after its day-${birthDay} opening receipt (first close ${multipleStore.firstClose})`
			);
		}
		for (const productId of HARBOR_TARGET_PRODUCT_IDS) {
			const missingSku = missingSkuRows.get(boundKey(storeId, productId));
			if (missingSku) {
				invalidReasons.push(
					`store ${storeId} ${productId} has no report row on ${missingSku.count} close(s) (first close ${missingSku.firstClose})`
				);
			}
			const multipleSku = multipleSkuRows.get(boundKey(storeId, productId));
			if (multipleSku) {
				invalidReasons.push(
					`store ${storeId} ${productId} has multiple report rows on ${multipleSku.count} close(s) (first close ${multipleSku.firstClose})`
				);
			}
		}
	}
	if (expectUpgrade && upgrade) {
		const report61 = reports.find((report) => report.day === HARBOR_UPGRADE_DAY - 1);
		const report62 = reports.find((report) => report.day === HARBOR_UPGRADE_DAY);
		if (report61 && upgrade.cashBefore !== report61.cashAfter) {
			invalidReasons.push(
				`day-62 upgrade cashBefore ${formatMoney(upgrade.cashBefore)} does not match report 61 cashAfter ${formatMoney(report61.cashAfter)}`
			);
		}
		if (report62 && upgrade.cashAfter !== report62.cashBefore) {
			invalidReasons.push(
				`day-62 upgrade cashAfter ${formatMoney(upgrade.cashAfter)} does not match report 62 cashBefore ${formatMoney(report62.cashBefore)}`
			);
		}
	}
	const reportsComplete = reportsOrdered && reports.length === days;
	const paidStockSalesBounds = [...bounds.values()].map((bound) => {
		const { wasteUnits, shrinkUnits, ...receiptBound } = bound;
		const lowerBound = Math.max(
			0,
			bound.cumulativeSold - bound.openingFreeUnits - bound.otherFreeUnits
		);
		const finalProduct = result.game.stores
			.find((store) => store.id === bound.storeId)
			?.products.find((product) => product.productId === bound.productId);
		if (finalProduct && reportsComplete) {
			const expectedFinalStock =
				bound.openingFreeUnits +
				bound.paidImportUnits +
				bound.otherFreeUnits -
				bound.cumulativeSold -
				wasteUnits -
				shrinkUnits;
			const finalStock = getStoreProductStock(finalProduct);
			if (finalStock !== expectedFinalStock) {
				invalidReasons.push(
					`store ${bound.storeId} ${bound.productId} stock does not balance: final stock ${finalStock}, expected ${expectedFinalStock} from opening/receipts minus sales/waste/shrink`
				);
			}
		}
		return { ...receiptBound, lowerBound };
	});
	for (const bound of paidStockSalesBounds) {
		if (bound.lowerBound > bound.paidImportUnits) {
			invalidReasons.push(
				`store ${bound.storeId} ${bound.productId} paid-stock sales lower bound ${bound.lowerBound} exceeds paid import units ${bound.paidImportUnits}`
			);
		}
	}
	// Zero new credit: the final loan set must equal the setup receipt's by
	// (id, original principal) — same count, same ids, same principals.
	if (setup) {
		if (result.game.finance.loans.length !== setup.loans.length) {
			invalidReasons.push(
				`new borrow/refinance: final game holds ${result.game.finance.loans.length} loan(s), setup receipt holds ${setup.loans.length} loan(s)`
			);
		}
		const finalLoanIds = new Set(result.game.finance.loans.map((loan) => loan.id));
		for (const loan of result.game.finance.loans) {
			const receiptLoan = setup.loans.find((entry) => entry.id === loan.id);
			if (!receiptLoan) {
				invalidReasons.push(
					`new borrow/refinance: final loan ${loan.id} (original principal ${formatMoney(loan.originalPrincipal)}) is not in the setup receipt`
				);
			} else if (receiptLoan.originalPrincipal !== loan.originalPrincipal) {
				invalidReasons.push(
					`new borrow/refinance: final loan ${loan.id} original principal ${formatMoney(loan.originalPrincipal)} differs from the setup receipt's ${formatMoney(receiptLoan.originalPrincipal)}`
				);
			}
		}
		for (const receiptLoan of setup.loans) {
			if (!finalLoanIds.has(receiptLoan.id)) {
				invalidReasons.push(
					`new borrow/refinance: setup loan ${receiptLoan.id} is missing from the final game`
				);
			}
		}
	}
	const endHistory = getLifetimeRepaymentHistory(result.game.finance);
	const cash63 = cashAt[63];
	const totalDirectDebits = declaredReceipts.reduce(
		(total, receipt) => total + (receipt?.debit ?? 0),
		0
	);
	if (expectTargets) invalidReasons.push(...day1TargetReadbackReasons(day1));
	if (!expectUpgrade) {
		// HPA-1091: no discretionary action may move cash between setup and the
		// first close, between closes, or between the last close and the state.
		// Target readback is explicit protocol configuration, independent of
		// the upgrade schedule.
		if (previousReport && result.game.cash !== previousReport.cashAfter) {
			cashContinuityReasons.push(
				`cash continuity: final state cash ${formatMoney(result.game.cash)} does not match report ${previousReport.day} cashAfter ${formatMoney(previousReport.cashAfter)}`
			);
		}
		// Terminal cash reconciliation (design §4): the terminal close must
		// equal founding cash − Σ direct receipt debits + cumulative operating
		// + financing cash flow. Compared rounded: money is whole units at
		// reporting precision, and the accumulator mirrors the engine's exact
		// per-report order, so valid evidence always reconciles while evidence
		// whose cash movement disagrees with its stated flows cannot.
		if (
			setup &&
			reconciliationCash !== null &&
			terminalReportCash !== null &&
			Math.round(reconciliationCash) !== Math.round(terminalReportCash)
		) {
			cashContinuityReasons.push(
				`cash continuity: terminal cash ${formatMoney(terminalReportCash)} does not equal founding cash ${formatMoney(setup.debit + setup.cashAfter)} - total direct debits ${formatMoney(totalDirectDebits)} + operating cash flow ${formatMoney(totalOperatingCashFlow)} + financing cash flow ${formatMoney(totalFinancingCashFlow)} (expected ${formatMoney(reconciliationCash)})`
			);
		}
		for (const store of day1?.stores ?? []) {
			if (store.level !== 1) {
				invalidReasons.push(
					`day-1 store ${store.id} is level ${store.level}, expected 1 in no-upgrade mode`
				);
			}
		}
		for (const store of result.game.stores) {
			if (store.level !== 1) {
				invalidReasons.push(
					`final store ${store.id} is level ${store.level}, expected 1 in no-upgrade mode`
				);
			}
		}
		invalidReasons.push(...day1SnapshotReasons(setup, day1, expectedInitialStoreCount));
		invalidReasons.push(...cashContinuityReasons);
	}
	// The terminal store count and the terminal-vs-last-receipt identity
	// checks run for a declared expansion, an arm carrying later receipts, or
	// an explicit `compareTerminalToLastReceipt` request (the HPA-1102
	// no-upgrade arms compare even single-receipt evidence): legacy
	// single-receipt arms (initial === final, no request) must return exactly
	// their pre-change reasons, and their historical day-one-to-final checks
	// already pin the store set there.
	if (delayedDeclared || laterReceipts.length > 0 || compareTerminalToLastReceipt) {
		if (result.game.stores.length !== expectedFinalStoreCount) {
			invalidReasons.push(
				`terminal state holds ${result.game.stores.length} store(s), expected ${expectedFinalStoreCount}`
			);
		}
	}
	// Identity is compared against the LAST receipt: the latest later receipt
	// when one exists, else — only for the explicit-comparison arms — the
	// day-one receipt (labeled `day-1` in the same style).
	const lastReceipt =
		laterReceipts.at(-1) ?? (compareTerminalToLastReceipt ? declaredReceipts.at(-1) : undefined);
	if (lastReceipt) {
		for (const receiptStore of lastReceipt.stores) {
			const store = result.game.stores.find((candidate) => candidate.id === receiptStore.id);
			if (!store) {
				invalidReasons.push(
					`terminal state is missing day-${lastReceipt.day} receipt store ${receiptStore.id}`
				);
				continue;
			}
			if (store.tileId !== receiptStore.tileId) {
				invalidReasons.push(
					`terminal store ${store.id} is on tile ${store.tileId}, day-${lastReceipt.day} receipt records ${receiptStore.tileId}`
				);
			}
			if (store.level !== receiptStore.level) {
				invalidReasons.push(
					`terminal store ${store.id} is level ${store.level}, day-${lastReceipt.day} receipt records ${receiptStore.level}`
				);
			}
			const receiptProductIds = receiptStore.openingLots.map((lot) => lot.productId);
			const productIds = store.products.map((product) => product.productId);
			if (!isDeepStrictEqual(productIds, receiptProductIds)) {
				invalidReasons.push(
					`terminal store ${store.id} product ids [${productIds.join(', ')}] do not match the day-${lastReceipt.day} receipt ordered ids [${receiptProductIds.join(', ')}]`
				);
			}
		}
	}
	return {
		reportsComplete,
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
		operatingCashFlowDays31To60,
		totalOperatingCashFlow,
		totalFinancingCashFlow,
		totalImportSpend,
		firstPaidOrder,
		paidStockSalesBounds,
		// The legacy day1→final catalog comparison only fits arms whose store set
		// never changes AND whose terminal catalog is not already validated
		// against the last receipt (compareTerminalToLastReceipt): multi-receipt
		// arms and explicit-comparison arms carry their catalog validity in the
		// receipt-extension and terminal-vs-last-receipt reasons above.
		productCatalogUnchanged:
			day1 && laterReceipts.length === 0 && !compareTerminalToLastReceipt
				? catalogUnchangedAcrossRun(day1, result.game)
				: true,
		unexpectedFreeReceipts,
		unexpectedSkus: [...unexpectedSkus].sort(),
		invalidReasons,
		upgrade: result.upgrade,
		// The terminal amount-due snapshot is exact for close 63 only when close
		// 63 is the horizon terminal. Longer horizons have no day-63 finance
		// snapshot in this summary, so they must not subtract terminal debt here.
		debtAdjustedCashAt63:
			cash63 === null || days !== HARBOR_RUN_DAYS ? null : cash63 - getTotalAmountDue(result.game),
		operatingIncomeDays61To90,
		operatingCashFlowDays61To90,
		totalDirectDebits,
		debtAdjustedCashAtHorizon:
			terminalReportCash === null ? null : terminalReportCash - getTotalAmountDue(result.game)
	};
}

/**
 * Historical 63-day projection over the horizon traversal: the shared
 * single-pass summary with the day-one setup receipt only and the declared
 * store count on both the initial and final boundaries, projected back to the
 * legacy `BaseArmEvidence` keys (no 90/93 checkpoints, payroll 90, 61–90
 * windows, direct-debit sum or terminal debt-adjusted cash). The exported
 * shape and valid native CLI output are unchanged, but the reason arrays are
 * stricter than the pre-horizon implementation for malformed evidence: the
 * shared traversal now rejects non-reconciling per-close cash flows and
 * duplicate active store/SKU report rows, and those reasons flow through this
 * projection to the legacy judges.
 */
export function summarizeHarborDiagnosticArm<TArm extends string>(
	result: HarborDiagnosticCompleteArm<TArm>,
	options: HarborDiagnosticSummaryOptions
): BaseArmEvidence {
	const { expectedStoreCount, expectUpgrade, expectTargets = false } = options;
	const horizon = summarizeHarborHorizonArm(result, {
		expectedInitialStoreCount: expectedStoreCount,
		expectUpgrade,
		expectTargets
	});
	const base = { ...horizon } as BaseArmEvidence & Partial<HorizonArmEvidence>;
	delete base.operatingIncomeDays61To90;
	delete base.operatingCashFlowDays61To90;
	delete base.totalDirectDebits;
	delete base.debtAdjustedCashAtHorizon;
	const projected: BaseArmEvidence = base;
	projected.cashAt = {
		7: horizon.cashAt[7],
		30: horizon.cashAt[30],
		60: horizon.cashAt[60],
		62: horizon.cashAt[62],
		63: horizon.cashAt[63]
	};
	projected.payrollAt = { 30: horizon.payrollAt[30], 60: horizon.payrollAt[60] };
	return projected;
}

/**
 * Historical HPA-1147 wrapper: the fixed two-store count, the required day-62
 * upgrade receipt and its unchanged upgrade boundary checks. The required
 * upgrade stays non-optional in the exported evidence contract; a missing one
 * is `missing upgrade receipt` invalid evidence, never a substituted receipt.
 */
export function summarizeHarborArm(result: HarborCompleteArm): ArmEvidence {
	const evidence = summarizeHarborDiagnosticArm(result, {
		expectedStoreCount: 2,
		expectUpgrade: true
	});
	const historical = { ...evidence, upgrade: evidence.upgrade as UpgradeReceipt } as ArmEvidence &
		Partial<BaseArmEvidence>;
	// Base evidence carries expansion-only cash-flow fields; ArmEvidence does not.
	delete historical.operatingCashFlowDays31To60;
	delete historical.totalOperatingCashFlow;
	delete historical.totalFinancingCashFlow;
	return historical;
}

/**
 * Matched-setup integrity: the two arms' setup receipts must be identical
 * (same debit, cash, stores incl. staffing and opening lots, payroll, loans,
 * finance observations) — any difference means the arms are not matched and
 * the comparison is invalid evidence.
 */
function matchedSetupReceiptReasons(control: SetupReceipt, treatment: SetupReceipt): string[] {
	return isDeepStrictEqual(control, treatment) ? [] : ['unmatched setup receipts'];
}

/**
 * Pre-registered design §5 verdict for one seed's matched pair, judged on the
 * treatment arm against the control. Control-side economic failure is valid
 * evidence, never an invalid result; never tuned from observed outcomes.
 * Callers hand in the completed arms — never detached summaries — so a mutating test's edit is seen.
 *
 * BOTH arms are validated BEFORE any economics are compared: matching roles,
 * same seed, the current native upgrade quote, complete reports, no
 * unauthorized borrow/refinance/new-loan on either side, both receipts
 * present, and matched setup receipts. Any violation returns an INVALID pair
 * (explicit `invalidReasons`, no predicate run) — never a NO-GO.
 */
export function harborSelfFundingVerdict(
	controlArm: HarborCompleteArm,
	treatmentArm: HarborCompleteArm
): PairVerdict {
	const control = summarizeHarborArm(controlArm);
	const treatment = summarizeHarborArm(treatmentArm);
	const invalidReasons: string[] = [];

	// Evidence validity — both arms, before any comparison.
	// The predicate's 8,000 upgrade literal must match the current native
	// quote, or every receipt interpretation below would be wrong.
	const nativeQuote = getStoreUpgradeCost(1);
	if (nativeQuote !== HARBOR_UPGRADE_COST) {
		invalidReasons.push(`native upgrade quote is ${formatMoney(nativeQuote)}, expected 8000`);
	}
	if (controlArm.arm !== 'control') {
		invalidReasons.push(`left arm has role ${controlArm.arm}, expected control`);
	}
	if (treatmentArm.arm !== 'treatment') {
		invalidReasons.push(`right arm has role ${treatmentArm.arm}, expected treatment`);
	}
	if (controlArm.seed !== treatmentArm.seed) {
		invalidReasons.push(`pair seeds differ: ${controlArm.seed} vs ${treatmentArm.seed}`);
	}
	for (const [role, evidence, arm] of [
		['control', control, controlArm],
		['treatment', treatment, treatmentArm]
	] as const) {
		invalidReasons.push(
			...armValidityReasons(evidence, {
				role,
				upgradeDay: HARBOR_UPGRADE_DAY,
				foundingStoreId: (arm.setup as SetupReceipt | undefined)?.stores[0]?.id,
				freeReceiptsInvalid: role === 'control',
				catalogComparable: Boolean(arm.day1)
			})
		);
	}
	// Receipt-level comparisons need both setup receipts; a missing receipt is
	// already recorded per arm by the summarize presence guard above.
	if (controlArm.setup && treatmentArm.setup) {
		invalidReasons.push(...matchedSetupReceiptReasons(controlArm.setup, treatmentArm.setup));
	}
	if (controlArm.day1 && treatmentArm.day1) {
		invalidReasons.push(...matchedStartStateReasons(controlArm.day1, treatmentArm.day1));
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

	const failures: string[] = solvencyFailures(treatment);

	// §5 criterion 1–2 shared predicate done; HPA-1147 keeps its treatment
	// free-receipt economic failure after it, in historical order.
	if (treatment.unexpectedFreeReceipts !== 0) {
		failures.push(
			`${formatMoney(treatment.unexpectedFreeReceipts)} unexpected free receipt unit(s) (warehouse or non-paid)`
		);
	}

	// §5 criterion 2: the real day-62 founding-store upgrade, and non-negative cash at close 63.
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

/** Fixed slot identity for a pre-registered matrix (`${seed}|${arm}`). */
export function slotKey(seed: number, arm: string): string {
	return `${seed}|${arm}`;
}

/** Minimal fixed-matrix entry face: slot identity plus complete/invalid status. */
export interface FixedMatrixArmResult<TArm extends string> {
	seed: number;
	arm: TArm;
	status: 'complete' | 'invalid';
	/** Present on invalid-status entries. */
	reason?: string;
}

export interface FixedMatrixSlotAudit<TArm extends string, TComplete> {
	/** Exactly one complete-status entry per fully-accounted fixed slot, keyed by `slotKey`. */
	complete: Map<string, TComplete>;
	/** Unknown/missing/duplicate slots and each invalid-status entry's own reason. */
	invalid: { seed: number; arm: TArm; reason: string }[];
}

/**
 * Shared slot accounting for a fixed (seed × arm) matrix: every declared slot
 * must carry EXACTLY one complete-status entry. Unknown slots, missing slots,
 * duplicate slots and each invalid-status entry's own reason are recorded as
 * INVALID entries — a complete entry never silently fills a slot that also
 * carries an invalid or duplicate one. Reasons keep the historical order:
 * unknown entries in arrival order, then the declared slots in order.
 */
export function collectFixedMatrixSlots<
	TArm extends string,
	TEntry extends FixedMatrixArmResult<TArm>
>(
	entries: readonly TEntry[],
	seeds: readonly number[],
	arms: readonly TArm[]
): FixedMatrixSlotAudit<TArm, Extract<TEntry, { status: 'complete' }>> {
	const invalid: { seed: number; arm: TArm; reason: string }[] = [];
	const known = new Set<string>(seeds.flatMap((seed) => arms.map((arm) => slotKey(seed, arm))));
	// Count EVERY entry per fixed slot first — complete and invalid-status
	// alike: a valid entry must not silently fill a slot that also carries an
	// invalid or duplicate one.
	const slotEntries = new Map<string, TEntry[]>();
	for (const entry of entries) {
		const key = slotKey(entry.seed, entry.arm);
		if (!known.has(key)) {
			// Record every unknown entry so its own reason survives.
			invalid.push({
				seed: entry.seed,
				arm: entry.arm,
				reason:
					entry.status === 'invalid'
						? `unknown matrix slot: seed ${entry.seed} arm ${entry.arm} — ${entry.reason}`
						: `unknown matrix slot: seed ${entry.seed} arm ${entry.arm}`
			});
			continue;
		}
		const bucket = slotEntries.get(key);
		if (bucket) bucket.push(entry);
		else slotEntries.set(key, [entry]);
	}
	const complete = new Map<string, Extract<TEntry, { status: 'complete' }>>();
	for (const seed of seeds) {
		for (const arm of arms) {
			const key = slotKey(seed, arm);
			const bucket = slotEntries.get(key) ?? [];
			if (bucket.length === 0) {
				invalid.push({
					seed,
					arm,
					reason: `missing matrix slot: no arm for seed ${seed} arm ${arm}`
				});
				continue;
			}
			if (bucket.length > 1) {
				invalid.push({ seed, arm, reason: `duplicate matrix slot: seed ${seed} arm ${arm}` });
			}
			// An invalid-status entry always reports its own reason, duplicate or not.
			let hasInvalidStatus = false;
			for (const entry of bucket) {
				if (entry.status !== 'invalid') continue;
				hasInvalidStatus = true;
				invalid.push({
					seed,
					arm,
					reason: entry.reason ?? `invalid matrix slot: seed ${seed} arm ${arm}`
				});
			}
			if (bucket.length !== 1 || hasInvalidStatus) continue;
			const entry = bucket[0]!;
			if (entry.status !== 'complete') {
				invalid.push({ seed, arm, reason: `invalid matrix slot: seed ${seed} arm ${arm}` });
				continue;
			}
			complete.set(key, entry as Extract<TEntry, { status: 'complete' }>);
		}
	}
	return { complete, invalid };
}

/**
 * Judge the fixed matrix, which must contain EXACTLY one arm for each of the
 * four fixed slots (HARBOR_SEEDS × control/treatment). Slot accounting is the
 * shared `collectFixedMatrixSlots`; per-arm evidence validity lives in
 * `harborSelfFundingVerdict`, and the judge routes its INVALID reasons into
 * `judged.invalid`. PASS only if BOTH seeds' pairs pass; NO-GO when the
 * evidence is complete and valid but a treatment predicate fails.
 */
export function judgeHarborSelfFunding(arms: ArmResult[]): HarborJudgment {
	const { complete, invalid } = collectFixedMatrixSlots<HarborArm, ArmResult>(arms, HARBOR_SEEDS, [
		'control',
		'treatment'
	]);
	const flagged = new Set(invalid.map((entry) => slotKey(entry.seed, entry.arm)));
	const pairs: PairVerdict[] = [];
	for (const seed of HARBOR_SEEDS) {
		const controlKey = slotKey(seed, 'control');
		const treatmentKey = slotKey(seed, 'treatment');
		if (flagged.has(controlKey) || flagged.has(treatmentKey)) continue;
		const control = complete.get(controlKey);
		const treatment = complete.get(treatmentKey);
		if (!control || !treatment) continue;
		const pair = harborSelfFundingVerdict(control, treatment);
		pairs.push(pair);
		if (pair.invalidReasons.length > 0) {
			for (const arm of ['control', 'treatment'] as const) {
				invalid.push({ seed, arm, reason: pair.invalidReasons.join('; ') });
			}
		}
	}
	const verdict = aggregateHarborVerdict(
		pairs,
		invalid.map((entry) => entry.reason)
	);
	return { verdict, pairs, invalid };
}

/** Deterministic money rendering (integers; the engine reports whole units). */
export function formatMoney(value: number): string {
	return Math.round(value).toLocaleString('en-US');
}

export function formatMoneyOrNull(value: number | null): string {
	return value === null ? '—' : formatMoney(value);
}

export function formatSignedDelta(value: number): string {
	const rounded = Math.round(value);
	const normalized = rounded === 0 ? 0 : rounded;
	return `${normalized > 0 ? '+' : ''}${normalized.toLocaleString('en-US')}`;
}

/** Serialize one Markdown table cell without letting its text split columns or rows. */
export function markdownTableCell(value: string): string {
	return value
		.replaceAll('\\', '\\\\')
		.replaceAll('|', '\\|')
		.replace(/\r\n?|\n/g, '<br>');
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
		isControl ? '—' : pair.pass ? 'pass' : 'FAIL',
		formatMoneyOrNull(evidence.cashAt[7]),
		formatMoneyOrNull(evidence.cashAt[30]),
		formatMoneyOrNull(evidence.cashAt[60]),
		formatMoneyOrNull(evidence.cashAt[62]),
		formatMoneyOrNull(evidence.cashAt[63]),
		formatMoney(evidence.minObservableCash),
		firstPaid,
		formatMoney(evidence.totalImportSpend),
		...evidence.paidStockSalesBounds.map(
			(bound) => `${bound.storeId}×${bound.productId}: ${formatMoney(bound.lowerBound)}`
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
		isControl ? '' : pair.failures.join('; ')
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
		'pair verdict (per seed)',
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
		'missed (Δ since setup)',
		'scheduled (lifetime)',
		'on-time (lifetime)',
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
 * CLI exit code for a judgment verdict: INVALID (incomplete/invalid evidence
 * — slot, evidence or pair validity violations) exits nonzero; PASS, GO and
 * NO-GO are complete, valid results (an economic NO-GO is a valid result)
 * and exit 0. The verdict is the supported literal union, so a typo cannot
 * map to exit 0 silently.
 */
export function exitCodeFor(verdict: 'PASS' | 'GO' | 'NO-GO' | 'INVALID'): number {
	return verdict === 'INVALID' ? 1 : 0;
}

/**
 * CLI entrypoint: run the fixed four-arm matrix, judge it, print the
 * verdict line and the deterministic verdict table, then the secondary
 * attribution lines when the controls did not upgrade. Exit code via
 * `exitCodeFor`; INVALID reasons go to stderr. The matrix parameter is the
 * spec seam; direct CLI execution uses the real fixed matrix.
 */
export function main(arms: ArmResult[] = runHarborSelfFundingMatrix()): number {
	const judged = judgeHarborSelfFunding(arms);
	console.log(`verdict: ${judged.verdict}`);
	console.log(formatHarborSelfFundingTable(judged));
	const attribution = formatHarborSelfFundingAttribution(judged);
	if (attribution) console.log(attribution);
	if (judged.verdict === 'INVALID') {
		for (const entry of judged.invalid) {
			console.error(
				`harbor-self-funding INVALID: seed ${entry.seed} arm ${entry.arm}: ${entry.reason}`
			);
		}
	}
	return exitCodeFor(judged.verdict);
}

if (import.meta.url === (process.argv[1] ? pathToFileURL(process.argv[1]).href : '')) {
	process.exit(main());
}
