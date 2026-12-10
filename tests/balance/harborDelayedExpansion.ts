/**
 * HPA-1102 delayed Harbor expansion diagnostic. Six pinned slots (each Harbor
 * seed × a one-store arm, an immediate two-store arm and a day-31 delayed
 * expansion arm) run 93 native idle closes with the paid stock targets and NO
 * upgrade; the delayed arm opens the tile captured in its own day-1 setup
 * wrapper immediately after close 30 through the shared day-31 hook. The
 * module holds the frozen protocol choices, the pure GO/NO-GO/INVALID verdict
 * layer over per-slot summaries, the thin native runner + horizon summarizer
 * wired to the shared Harbor core, and the minimal CLI entrypoint (verdict
 * line + exit code; the evidence table/deltas renderer is HPA-1102 Task 3).
 * Importing this module runs nothing and prints nothing.
 *
 * Fixed decision (design §5, frozen before any live run): a valid completed
 * arm is SOLVENT iff paid imports and conservative paid-stock sales lower
 * bounds are positive for every active store/SKU, observable cash is
 * nonnegative, scheduled loan payments are timely with no terminal arrears,
 * and company income AND operating cash flow during closes 61–90 are strictly
 * positive (no payroll equality gate — payrolls are reported only). GO iff
 * all six slots are accounted for without integrity defects, both delayed
 * arms successfully open and staff, both delayed arms are SOLVENT, and each
 * delayed arm has strictly positive incremental income AND operating cash
 * flow during 61–90 versus its same-seed one-store control. Otherwise valid
 * NO-GO (including a proven blocked opening/shortage); INVALID takes
 * precedence even if another slot is a policy failure. One/immediate
 * solvency is diagnostic only. GO/NO-GO exit 0, INVALID nonzero.
 */

import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
	HARBOR_SEEDS,
	armValidityReasons,
	collectFixedMatrixSlots,
	createDelayedHarborStoreHook,
	exitCodeFor,
	foundingIdentityReasons,
	formatMoney,
	formatSignedDelta,
	harborFoundingIdentity,
	openSecondHarborStore,
	paidStockCoverageReasons,
	runHarborDiagnosticArm,
	setupSingleHarborStore,
	slotKey,
	solvencyFailures,
	summarizeHarborHorizonArm,
	type DelayedHarborStoreHook,
	type HarborDiagnosticArmResult,
	type HarborDiagnosticCompleteArm,
	type HarborDiagnosticInvalidArm,
	type HorizonArmEvidence,
	type SetupReceipt,
	type SolvencyCriterionEvidence
} from './harborSelfFunding';

/** Fixed arm order inside each seed: one store, immediate second store, then the delayed day-31 opening. */
export const DELAYED_EXPANSION_ARMS = ['one', 'immediate', 'delayed'] as const;
export type DelayedExpansionArm = (typeof DELAYED_EXPANSION_ARMS)[number];

/** Day-one post-setup store count per arm; the delayed arm ends the run with two. */
export const DELAYED_EXPANSION_SETUP_STORE_COUNTS: Record<DelayedExpansionArm, 1 | 2> = {
	one: 1,
	immediate: 2,
	delayed: 1
};

/** Both arms run the whole horizon with no upgrade or other discretionary action. */
export const DELAYED_EXPANSION_UPGRADE_DAY = null;

/** Fixed horizon: 93 native daily closes, terminal day 94. */
export const DELAYED_EXPANSION_DAYS = 93;

/** The delayed arm opens its captured tile before this close (immediately after close 30). */
export const DELAYED_EXPANSION_OPEN_DAY = 31;

/** Fixed GO gate window: the recurring-contribution criterion reads closes 61–90 only. */
export const DELAYED_EXPANSION_GATE_WINDOW = { firstDay: 61, lastDay: 90 } as const;

export interface DelayedExpansionSlot {
	seed: number;
	arm: DelayedExpansionArm;
}

/** The six pinned slots in protocol order, reusing the Harbor seed constants. */
export const DELAYED_EXPANSION_SLOTS: readonly DelayedExpansionSlot[] = HARBOR_SEEDS.flatMap(
	(seed) => DELAYED_EXPANSION_ARMS.map((arm) => ({ seed, arm }))
);

/** Reason prefix per arm. */
const ARM_ROLES: Record<DelayedExpansionArm, string> = {
	one: 'one-store',
	immediate: 'immediate',
	delayed: 'delayed'
};

const GATE_WINDOW_LABEL = `days ${DELAYED_EXPANSION_GATE_WINDOW.firstDay}-${DELAYED_EXPANSION_GATE_WINDOW.lastDay}`;

/** The two days 61–90 flow fields the GO rule gates, with their reason labels. */
const GATE_FLOWS: readonly {
	field: 'operatingIncomeDays61To90' | 'operatingCashFlowDays61To90';
	label: string;
}[] = [
	{ field: 'operatingIncomeDays61To90', label: 'operating income' },
	{ field: 'operatingCashFlowDays61To90', label: 'operating cash flow' }
];

/** Criteria inputs for the pure solvency gate: shared criteria 1–2 plus the days 61–90 flows. */
export type DelayedExpansionSolvencyEvidence = SolvencyCriterionEvidence &
	Pick<HorizonArmEvidence, 'operatingIncomeDays61To90' | 'operatingCashFlowDays61To90'>;

/**
 * Narrow structural pick of HorizonArmEvidence for the pure verdict: arm
 * validity plus solvency inputs only — no game state, receipts or
 * display-only fields.
 */
export type DelayedExpansionArmEvidence = DelayedExpansionSolvencyEvidence &
	Pick<
		HorizonArmEvidence,
		| 'reportsComplete'
		| 'newPrincipalBorrowed'
		| 'refinancedPrincipal'
		| 'unexpectedSkus'
		| 'productCatalogUnchanged'
		| 'unexpectedFreeReceipts'
		| 'invalidReasons'
		| 'upgrade'
	>;

/**
 * Pure per-arm solvency (design §5): shared criteria 1–2 without the payroll
 * equality gate plus strictly positive days 61–90 cumulative operating income
 * AND operating cash flow. Returns the failure reasons in order; empty =
 * SOLVENT. Evidence validity (including paid-stock coverage against the
 * expected receipt stores) is judged separately, before any economics. The
 * day-31 staffing prerequisite of the delayed arm is an additional GO gate in
 * `judgeDelayedExpansionFromSummaries`, not part of this shared face.
 */
export function evaluateDelayedArmSolvent(evidence: DelayedExpansionSolvencyEvidence): string[] {
	const failures = solvencyFailures(evidence, { checkPayroll: false });
	for (const { field, label } of GATE_FLOWS) {
		if (!(evidence[field] > 0)) {
			failures.push(
				`${GATE_WINDOW_LABEL} ${label} ${formatMoney(evidence[field])} is not positive`
			);
		}
	}
	return failures;
}

/** One slot as the runner/summarizer hands it to the pure verdict. */
export type DelayedExpansionSlotSummary =
	| DelayedExpansionTrajectorySlot
	| DelayedExpansionPolicyFailureSlot
	| DelayedExpansionInvalidSlot;

/** One completed trajectory slot: a full 93-close run summarized for the verdict. */
export interface DelayedExpansionTrajectorySlot {
	status: 'complete';
	outcome: 'trajectory';
	seed: number;
	arm: DelayedExpansionArm;
	/**
	 * Store ids the arm's evidence must cover: from the LAST receipt (the
	 * day-one setup for one/immediate, the day-31 opening receipt for delayed).
	 */
	expectedStoreIds: readonly string[];
	/** Ordered receipts: the day-one setup first, then the day-31 receipt when the arm opened it. */
	receipts: readonly SetupReceipt[];
	evidence: DelayedExpansionArmEvidence;
	/** Σ the receipts' cash debits (equals `evidence.totalDirectDebits` on the run slot). */
	directDebit: number;
	/** The expansion tile pinned by the delayed arm's day-1 setup wrapper. */
	tileId?: string;
}

/**
 * A recognized day-31 policy failure: an accounted complete slot with its
 * native reason only — no economic summary, no terminal deltas. It forces
 * NO-GO unless another slot is INVALID.
 */
export interface DelayedExpansionPolicyFailureSlot {
	status: 'complete';
	outcome: 'policy-failure';
	seed: number;
	arm: DelayedExpansionArm;
	reason: string;
}

/** Any other failure: INVALID evidence with its own reason. */
export interface DelayedExpansionInvalidSlot {
	status: 'invalid';
	seed: number;
	arm: DelayedExpansionArm;
	reason: string;
}

export type DelayedExpansionVerdict = 'GO' | 'NO-GO' | 'INVALID';

export interface DelayedExpansionArmJudgment {
	seed: number;
	arm: DelayedExpansionArm;
	/** Financial solvency only (spec §5): false for stopped/invalid slots. */
	solvent: boolean;
	/**
	 * Solvency failure reasons (empty = SOLVENT). One/immediate failures are
	 * diagnostic and never change the verdict; the additional GO gates live in
	 * `openedAndStaffed`/`incremental*`/`gateFailures`, never here.
	 */
	failures: string[];
	/** Day-31 staffing prerequisite; always true on one/immediate trajectories. */
	openedAndStaffed: boolean;
	/** Days 61–90 flows vs the same-seed one-store control (0 when not computable). */
	incrementalIncomeDays61To90: number;
	incrementalCashFlowDays61To90: number;
	/** NO-GO reasons from the staffing prerequisite + the incremental gates. */
	gateFailures: string[];
	invalidReasons: string[];
}

export interface DelayedExpansionJudgment {
	verdict: DelayedExpansionVerdict;
	/** One entry per complete slot in fixed matrix order; accounting-invalid slots have none. */
	arms: DelayedExpansionArmJudgment[];
	/** Recognized day-31 policy-failure slots; each forces NO-GO unless another slot is INVALID. */
	policyFailures: { seed: number; arm: DelayedExpansionArm; reason: string }[];
	invalid: { seed: number; arm: DelayedExpansionArm; reason: string }[];
}

/**
 * The delayed arm's GO prerequisite beyond solvency: the day-31 opening
 * receipt lists exactly two stores and both are fully staffed (zero native
 * shortage). The receipt day itself is the shared horizon summarizer's
 * INVALID check; this gate only reads counts and staffing.
 */
/** Arm judgment for a slot with no trajectory evidence (stopped or invalid). */
function stoppedArmJudgment(seed: number, arm: DelayedExpansionArm): DelayedExpansionArmJudgment {
	return {
		seed,
		arm,
		solvent: false,
		failures: [],
		openedAndStaffed: false,
		incrementalIncomeDays61To90: 0,
		incrementalCashFlowDays61To90: 0,
		gateFailures: [],
		invalidReasons: []
	};
}

function delayedOpeningPrerequisiteReasons(slot: DelayedExpansionTrajectorySlot): string[] {
	if (slot.arm !== 'delayed') return [];
	const opening = slot.receipts.at(-1);
	if (!opening) return ['delayed arm carries no day-31 opening receipt'];
	const reasons: string[] = [];
	if (opening.stores.length !== 2) {
		reasons.push(
			`delayed arm day-${opening.day} opening receipt lists ${opening.stores.length} store(s), expected 2`
		);
	}
	for (const store of opening.stores) {
		if (store.shortage.manager !== 0 || store.shortage.general !== 0) {
			reasons.push(
				`delayed arm day-${opening.day} receipt store ${store.id} is not fully staffed (manager ${store.shortage.manager}, general ${store.shortage.general})`
			);
		}
	}
	return reasons;
}

/**
 * Pure fixed-matrix verdict over per-slot summaries: INVALID when the six
 * pinned slots are not exactly one entry each, any completed trajectory's
 * reports/receipts evidence is invalid, or its paid-stock evidence does not
 * cover exactly the expected receipt stores × pinned SKUs. Validity precedes
 * economics. Otherwise GO iff there is no recognized day-31 policy failure,
 * both delayed arms' GO gates pass (solvency, day-31 staffing prerequisite,
 * strictly positive incremental days 61–90 income AND operating cash flow vs
 * the same-seed one-store control). Otherwise valid NO-GO. One/immediate
 * solvency is reported in `arms` but never changes the verdict. INVALID takes
 * precedence over everything.
 */
export function judgeDelayedExpansionFromSummaries(
	summaries: readonly DelayedExpansionSlotSummary[]
): DelayedExpansionJudgment {
	const { complete, invalid } = collectFixedMatrixSlots<
		DelayedExpansionArm,
		DelayedExpansionSlotSummary
	>(summaries, HARBOR_SEEDS, DELAYED_EXPANSION_ARMS);
	const arms: DelayedExpansionArmJudgment[] = [];
	const policyFailures: DelayedExpansionJudgment['policyFailures'] = [];
	for (const seed of HARBOR_SEEDS) {
		for (const arm of DELAYED_EXPANSION_ARMS) {
			const slot = complete.get(slotKey(seed, arm));
			if (!slot) continue;
			if (slot.outcome === 'policy-failure') {
				policyFailures.push({ seed, arm, reason: slot.reason });
				arms.push(stoppedArmJudgment(seed, arm));
				continue;
			}
			// Runtime presence guard: only a forged summary can lack evidence.
			const evidence = slot.evidence as DelayedExpansionArmEvidence | undefined;
			if (!evidence) {
				const reason = `${ARM_ROLES[arm]} arm carried no horizon evidence`;
				invalid.push({ seed, arm, reason });
				arms.push({ ...stoppedArmJudgment(seed, arm), invalidReasons: [reason] });
				continue;
			}
			const role = ARM_ROLES[arm];
			const invalidReasons = [
				...armValidityReasons(evidence, {
					role,
					upgradeDay: DELAYED_EXPANSION_UPGRADE_DAY,
					freeReceiptsInvalid: true,
					catalogComparable: true,
					days: DELAYED_EXPANSION_DAYS
				}),
				...paidStockCoverageReasons(
					evidence,
					slot.expectedStoreIds ?? [],
					slot.expectedStoreIds?.length ?? 0,
					role
				)
			];
			if (invalidReasons.length > 0) {
				for (const reason of invalidReasons) invalid.push({ seed, arm, reason });
				arms.push({ ...stoppedArmJudgment(seed, arm), invalidReasons });
				continue;
			}
			// Solvency stays strictly financial (spec §5); the day-31 staffing
			// prerequisite and the incremental gates are separate GO gates.
			const failures = evaluateDelayedArmSolvent(evidence);
			const gateFailures = delayedOpeningPrerequisiteReasons(slot);
			const openedAndStaffed = gateFailures.length === 0;
			let incrementalIncome = 0;
			let incrementalCash = 0;
			if (arm === 'delayed') {
				const control = complete.get(slotKey(seed, 'one'));
				const controlJudged = arms.find((entry) => entry.seed === seed && entry.arm === 'one');
				if (control?.outcome === 'policy-failure') {
					gateFailures.push(
						'incremental contribution cannot be evaluated: the one-store arm stopped at a day-31 policy failure'
					);
				} else if (
					control &&
					control.outcome === 'trajectory' &&
					controlJudged &&
					controlJudged.invalidReasons.length === 0
				) {
					const controlEvidence = control.evidence as DelayedExpansionArmEvidence;
					for (const { field, label } of GATE_FLOWS) {
						const delta = evidence[field] - controlEvidence[field];
						if (field === 'operatingIncomeDays61To90') incrementalIncome = delta;
						else incrementalCash = delta;
						if (delta <= 0) {
							gateFailures.push(
								`incremental ${GATE_WINDOW_LABEL} ${label} vs the one-store control ${formatSignedDelta(delta)} is not positive`
							);
						}
					}
				}
				// A missing or invalid one-store control is already INVALID via
				// the slot audit / validity reasons — no incremental reason there.
			}
			arms.push({
				seed,
				arm,
				solvent: failures.length === 0,
				failures,
				openedAndStaffed,
				incrementalIncomeDays61To90: incrementalIncome,
				incrementalCashFlowDays61To90: incrementalCash,
				gateFailures,
				invalidReasons: []
			});
		}
	}
	// GO iff both delayed arms opened+staffed, are SOLVENT, and carry strictly
	// positive incremental days 61–90 income AND cash flow vs their control.
	const delayedBlocked = arms.some(
		(entry) =>
			entry.arm === 'delayed' &&
			(!entry.solvent ||
				!entry.openedAndStaffed ||
				entry.incrementalIncomeDays61To90 <= 0 ||
				entry.incrementalCashFlowDays61To90 <= 0)
	);
	const verdict: DelayedExpansionVerdict =
		invalid.length > 0 ? 'INVALID' : policyFailures.length > 0 || delayedBlocked ? 'NO-GO' : 'GO';
	return { verdict, arms, policyFailures, invalid };
}

/** One pinned slot's native run plus the delayed arm's day-31 hook (the summarizer's mapping seam). */
export interface DelayedExpansionArmRun {
	seed: number;
	arm: DelayedExpansionArm;
	result: HarborDiagnosticArmResult<DelayedExpansionArm>;
	/** Defined only on the delayed arm: the hook created inside the day-1 setup wrapper. */
	hook?: DelayedHarborStoreHook;
}

/** A matrix run whose result completed: narrows the result for the cross-arm checks. */
interface CompletedDelayedExpansionArmRun extends DelayedExpansionArmRun {
	result: HarborDiagnosticCompleteArm<DelayedExpansionArm>;
}

/**
 * A cross-arm participant for the founding-identity and matched-prefix
 * checks: a completed one/immediate result, or a completed delayed run that
 * carries its day-31 hook. A completed delayed run without a hook is a local
 * evidence defect of that slot alone, and a runner-invalid delayed run — with
 * or without a hook — is never a completed trajectory: none of them
 * participates here or contaminates the seed's other slots.
 */
function isCrossArmParticipant(
	run: DelayedExpansionArmRun | undefined
): run is CompletedDelayedExpansionArmRun {
	return run?.result.status === 'complete' && (run.arm !== 'delayed' || run.hook !== undefined);
}

/**
 * The recognized day-30 policy stop: the runner reported invalid at exactly
 * 30 closed reports with the delayed hook's own `policyFailureReason`. This
 * is the only runner-invalid delayed shape that enters a cross-arm check —
 * the pinned-tile comparison against the immediate arm only, because a
 * stopped delayed arm records its pinned tile — and a tile mismatch demotes
 * it from the accounted policy-failure slot to a cross-arm INVALID shared
 * with the immediate slot, overriding any earlier cross-arm reason there.
 * Every other runner-invalid delayed run keeps its
 * own reason and participates in no cross-arm check.
 */
function isRecognizedPolicyStop(run: DelayedExpansionArmRun): run is DelayedExpansionArmRun & {
	result: HarborDiagnosticInvalidArm<DelayedExpansionArm>;
	hook: DelayedHarborStoreHook;
} {
	const { result, hook } = run;
	return (
		run.arm === 'delayed' &&
		result.status === 'invalid' &&
		result.reportsAtFailure === 30 &&
		hook !== undefined &&
		hook.policyFailureReason !== undefined &&
		result.reason === hook.policyFailureReason
	);
}

/**
 * Native runner for one pinned slot: all arms share the same seeded founding
 * recipe through `runBot`/`createFoundingGame`; `one` runs the founding-store
 * staffing playbook, `immediate` opens the cash-only best legal Harbor
 * candidate on day 1, and `delayed` captures that same tile in its day-1
 * setup wrapper (the controller-mandated single `createDelayedHarborStoreHook`
 * call site) and opens it through the day-31 `onDay` hook. All arms apply the
 * paid targets and run 93 native idle closes with no upgrade.
 */
export function runDelayedExpansionArm(
	seed: number,
	arm: DelayedExpansionArm
): DelayedExpansionArmRun {
	if (arm === 'delayed') {
		let hook: DelayedHarborStoreHook | undefined;
		const result = runHarborDiagnosticArm<DelayedExpansionArm>({
			seed,
			arm,
			setup: (state, runSeed) => {
				hook = createDelayedHarborStoreHook(state, runSeed);
				return setupSingleHarborStore(state, runSeed);
			},
			expectedStoreCount: DELAYED_EXPANSION_SETUP_STORE_COUNTS[arm],
			applyTargets: true,
			validateTargetReadback: true,
			upgradeDay: DELAYED_EXPANSION_UPGRADE_DAY,
			days: DELAYED_EXPANSION_DAYS,
			onDay: (state, day) => hook!.onDay(state, day)
		});
		// Never throw: a failed hook creation (e.g. no legal expansion
		// candidate) surfaces as the runner's own INVALID result and is
		// summarized as an invalid slot — the other five slots still run.
		return { seed, arm, result, hook };
	}
	return {
		seed,
		arm,
		result: runHarborDiagnosticArm<DelayedExpansionArm>({
			seed,
			arm,
			setup: arm === 'one' ? setupSingleHarborStore : openSecondHarborStore,
			expectedStoreCount: DELAYED_EXPANSION_SETUP_STORE_COUNTS[arm],
			applyTargets: true,
			validateTargetReadback: true,
			upgradeDay: DELAYED_EXPANSION_UPGRADE_DAY,
			days: DELAYED_EXPANSION_DAYS
		})
	};
}

/** The six pinned slots in protocol order. */
export function runDelayedExpansionMatrix(): DelayedExpansionArmRun[] {
	return DELAYED_EXPANSION_SLOTS.map((slot) => runDelayedExpansionArm(slot.seed, slot.arm));
}

/** One completed trajectory summarized for the pure verdict, with the full shared-core evidence. */
export interface DelayedExpansionArmRunComplete extends DelayedExpansionTrajectorySlot {
	/** Full shared-core horizon evidence; the pure verdict reads only its narrow pick. */
	evidence: HorizonArmEvidence;
}

export type DelayedExpansionArmRunResult =
	| DelayedExpansionArmRunComplete
	| DelayedExpansionPolicyFailureSlot
	| DelayedExpansionInvalidSlot;

/**
 * Summarize the fixed matrix in run order. Every delayed run is classified
 * by its own evidence BEFORE any cross-arm check: a runner-invalid run
 * without its hook keeps the runner's own reason; a completed run without
 * its hook — impossible from the real runner — is the local INVALID defect
 * `delayed arm produced no day-31 hook`; a runner invalid at exactly 30
 * closed reports on the delayed hook's own `policyFailureReason` is the
 * accounted policy-failure slot unless the pinned-tile check mismatches
 * (then it and the immediate slot invalidate with the cross-arm reason);
 * any OTHER runner-invalid run keeps its own reason and participates in no
 * cross-arm check. Cross-arm checks per seed, over the participants of
 * each: completed trajectories share one founding identity and match on the
 * day-1 state and reports 1–30 before the day-31 divergence, and the
 * immediate arm's second-store tile equals the delayed hook's pinned tile
 * whenever the delayed side is a completed trajectory or a recognized
 * policy stop. A cross-arm mismatch invalidates the affected slots; the
 * first recorded reason per slot wins — except that a recognized-policy-stop
 * tile mismatch OVERRIDES any earlier cross-arm reason on the immediate slot
 * so both members of the pair carry the tile reason (the one-store slot
 * keeps its founding reason; both defects stay visible); everything else
 * stays an invalid summary with its own reason.
 */
export function summarizeDelayedExpansionMatrix(
	runs: readonly DelayedExpansionArmRun[]
): DelayedExpansionArmRunResult[] {
	const crossArmReasons = new Map<string, string>();
	for (const seed of HARBOR_SEEDS) {
		const byArm = new Map(runs.filter((run) => run.seed === seed).map((run) => [run.arm, run]));
		const completed = DELAYED_EXPANSION_ARMS.map((arm) => byArm.get(arm)).filter(
			isCrossArmParticipant
		);
		const flagSlots = (arms: readonly DelayedExpansionArm[], reason: string) => {
			for (const arm of arms) {
				const key = slotKey(seed, arm);
				if (!crossArmReasons.has(key)) crossArmReasons.set(key, reason);
			}
		};
		// (a) The seed's completed trajectories must share one founding face
		// (cash, tile, founding loan). The comparison cannot prove which side
		// was corrupted, so every completed arm of the seed is invalidated.
		if (completed.length > 1) {
			const reference = harborFoundingIdentity(completed[0]!.result.setup);
			for (const run of completed.slice(1)) {
				const reasons = foundingIdentityReasons(
					reference,
					harborFoundingIdentity(run.result.setup)
				);
				if (reasons.length > 0) {
					flagSlots(
						completed.map((completedRun) => completedRun.arm),
						`founding identity does not match across the seed's completed arms: ${reasons.join('; ')}`
					);
					break;
				}
			}
		}
		const one = byArm.get('one');
		const immediate = byArm.get('immediate');
		const delayed = byArm.get('delayed');
		// (b) The immediate arm's second store must sit on the tile pinned by
		// the delayed hook — checked whenever the immediate arm completed and
		// the delayed run is a completed trajectory or a recognized day-30
		// policy stop; any other runner-invalid delayed run keeps its own
		// reason and never contaminates the immediate slot. A policy-stop
		// mismatch OVERRIDES any earlier cross-arm reason on the immediate
		// slot so the pair shares one reason (ruling: both defects stay
		// visible — the one-store slot keeps its founding reason).
		if (
			immediate?.result.status === 'complete' &&
			delayed?.hook !== undefined &&
			(delayed.result.status === 'complete' || isRecognizedPolicyStop(delayed))
		) {
			const secondStore = immediate.result.setup.stores[1];
			if (!secondStore || secondStore.tileId !== delayed.hook.tileId) {
				const tileReason = `immediate arm second-store tile ${secondStore?.tileId ?? 'none'} does not match the delayed arm's pinned tile ${delayed.hook.tileId}`;
				if (isRecognizedPolicyStop(delayed)) {
					crossArmReasons.set(slotKey(seed, 'immediate'), tileReason);
					flagSlots(['delayed'], tileReason);
				} else {
					flagSlots(['immediate', 'delayed'], tileReason);
				}
			}
		}
		// (c) The one and delayed arms are the same experiment until close 30:
		// their day-1 states and reports 1–30 must be deep-equal; the day-31
		// hook (before close 31) is the first legitimate divergence.
		if (isCrossArmParticipant(one) && isCrossArmParticipant(delayed)) {
			const oneResult = one.result;
			const delayedResult = delayed.result;
			if (!isDeepStrictEqual(oneResult.day1, delayedResult.day1)) {
				flagSlots(
					['one', 'delayed'],
					"one-store and delayed arms' day-1 states are not deep-equal"
				);
			}
			if (
				!isDeepStrictEqual(
					oneResult.game.reports.slice(0, DELAYED_EXPANSION_OPEN_DAY - 1),
					delayedResult.game.reports.slice(0, DELAYED_EXPANSION_OPEN_DAY - 1)
				)
			) {
				flagSlots(
					['one', 'delayed'],
					`one-store and delayed arms' reports 1-${DELAYED_EXPANSION_OPEN_DAY - 1} are not deep-equal`
				);
			}
		}
	}
	return runs.map((run) => {
		const { seed, arm, result } = run;
		// Missing-hook precedence: a completed delayed run without its hook is
		// that slot's own evidence defect, classified ahead of every cross-arm
		// reason.
		if (arm === 'delayed' && result.status === 'complete' && !run.hook) {
			return { status: 'invalid', seed, arm, reason: 'delayed arm produced no day-31 hook' };
		}
		const crossArmReason = crossArmReasons.get(slotKey(seed, arm));
		if (crossArmReason) return { status: 'invalid', seed, arm, reason: crossArmReason };
		if (result.status === 'invalid') {
			const { hook } = run;
			if (
				result.reportsAtFailure === 30 &&
				hook?.policyFailureReason !== undefined &&
				result.reason === hook.policyFailureReason
			) {
				return { status: 'complete', outcome: 'policy-failure', seed, arm, reason: result.reason };
			}
			return { status: 'invalid', seed, arm, reason: result.reason };
		}
		return summarizeDelayedExpansionArm(result, run.hook);
	});
}

/** One pinned completed trajectory summarized for the pure verdict (delayed requires its day-31 receipt). */
function summarizeDelayedExpansionArm(
	result: HarborDiagnosticCompleteArm<DelayedExpansionArm>,
	hook: DelayedHarborStoreHook | undefined
): DelayedExpansionArmRunResult {
	const { seed, arm } = result;
	if (arm === 'delayed') {
		if (!hook) {
			return { status: 'invalid', seed, arm, reason: 'delayed arm produced no day-31 hook' };
		}
		// The day-31 receipt is REQUIRED: a completed delayed arm without one
		// is INVALID evidence, never a silently one-store horizon.
		if (!hook.receipt) {
			return {
				status: 'invalid',
				seed,
				arm,
				reason: 'completed delayed arm carries no day-31 opening receipt'
			};
		}
		const receipts = [result.setup, hook.receipt];
		const evidence = summarizeHarborHorizonArm(result, {
			expectedInitialStoreCount: DELAYED_EXPANSION_SETUP_STORE_COUNTS[arm],
			expectedFinalStoreCount: 2,
			days: DELAYED_EXPANSION_DAYS,
			receipts,
			expectUpgrade: DELAYED_EXPANSION_UPGRADE_DAY !== null,
			expectTargets: true
		});
		return {
			status: 'complete',
			outcome: 'trajectory',
			seed,
			arm,
			expectedStoreIds: receipts.at(-1)!.stores.map((store) => store.id),
			receipts,
			evidence,
			directDebit: evidence.totalDirectDebits,
			tileId: hook.tileId
		};
	}
	const receipts = [result.setup];
	const evidence = summarizeHarborHorizonArm(result, {
		expectedInitialStoreCount: DELAYED_EXPANSION_SETUP_STORE_COUNTS[arm],
		days: DELAYED_EXPANSION_DAYS,
		receipts,
		expectUpgrade: DELAYED_EXPANSION_UPGRADE_DAY !== null,
		expectTargets: true
	});
	return {
		status: 'complete',
		outcome: 'trajectory',
		seed,
		arm,
		expectedStoreIds: receipts.at(-1)!.stores.map((store) => store.id),
		receipts,
		evidence,
		directDebit: evidence.totalDirectDebits
	};
}

/**
 * CLI entrypoint: run the fixed six-slot matrix, summarize it, judge it by
 * the fixed rule and print the verdict line only (the evidence table and
 * numeric deltas are HPA-1102 Task 3). Exit code via `exitCodeFor`; INVALID
 * reasons go to stderr. The summaries parameter is the spec seam; direct CLI
 * execution runs and summarizes the real fixed matrix.
 */
export function main(
	summaries: readonly DelayedExpansionSlotSummary[] = summarizeDelayedExpansionMatrix(
		runDelayedExpansionMatrix()
	)
): number {
	const judged = judgeDelayedExpansionFromSummaries(summaries);
	console.log(`verdict: ${judged.verdict}`);
	if (judged.verdict === 'INVALID') {
		for (const entry of judged.invalid) {
			console.error(
				`harbor-delayed-expansion INVALID: seed ${entry.seed} arm ${entry.arm}: ${entry.reason}`
			);
		}
	}
	return exitCodeFor(judged.verdict);
}

if (import.meta.url === (process.argv[1] ? pathToFileURL(process.argv[1]).href : '')) {
	process.exit(main());
}
