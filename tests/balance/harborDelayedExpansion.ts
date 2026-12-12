/**
 * HPA-1102 delayed Harbor expansion diagnostic. Six pinned slots (each Harbor
 * seed × a one-store arm, an immediate two-store arm and a day-31 delayed
 * expansion arm) run 93 native idle closes with the paid stock targets and NO
 * upgrade; the delayed arm opens the tile captured in its own day-1 setup
 * wrapper immediately after close 30 through the shared day-31 hook. The
 * module holds the frozen protocol choices, the pure GO/NO-GO/INVALID verdict
 * layer over per-slot summaries, the thin native runner + horizon summarizer
 * wired to the shared Harbor core, and the CLI entrypoint (verdict line,
 * deterministic per-slot evidence table, per-seed delayed-minus-control
 * deltas; INVALID reasons to stderr). Importing this module runs nothing and
 * prints nothing.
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
	formatMoneyOrNull,
	formatSignedDelta,
	harborFoundingIdentity,
	markdownTableCell,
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

/** Terminal store count the fixed protocol requires each arm's last receipt to carry. */
const DELAYED_EXPANSION_FINAL_STORE_COUNTS: Record<DelayedExpansionArm, 1 | 2> = {
	one: 1,
	immediate: 2,
	delayed: 2
};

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
	/** Only the delayed arm runs a day-31 opening hook that can stop by policy. */
	arm: 'delayed';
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
	policyFailures: { seed: number; arm: 'delayed'; reason: string }[];
	invalid: { seed: number; arm: DelayedExpansionArm; reason: string }[];
}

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

/**
 * The delayed arm's GO prerequisite beyond solvency: the day-31 opening
 * receipt lists exactly two stores and both are fully staffed (zero native
 * shortage). The receipt day itself is the shared horizon summarizer's
 * INVALID check; this gate only reads counts and staffing.
 */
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
				// The type admits this stop only on the delayed arm; the broadened
				// runtime read keeps a forged non-delayed stop INVALID instead of
				// an accounted NO-GO.
				const stopArm = (slot as { arm: DelayedExpansionArm }).arm;
				if (stopArm !== 'delayed') {
					const reason = `${ARM_ROLES[arm]} arm carries a policy-failure stop, valid only on the delayed arm`;
					invalid.push({ seed, arm, reason });
					arms.push({ ...stoppedArmJudgment(seed, arm), invalidReasons: [reason] });
					continue;
				}
				policyFailures.push({ seed, arm: slot.arm, reason: slot.reason });
				arms.push(stoppedArmJudgment(seed, slot.arm));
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
			const finalReceipt = slot.receipts.at(-1);
			const finalReceiptStoreIds = finalReceipt?.stores.map((store) => store.id) ?? [];
			const receiptAgreementReasons: string[] = [];
			if (!finalReceipt) {
				receiptAgreementReasons.push(
					`${role} arm carries no final receipt for paid-stock coverage`
				);
			} else if (!isDeepStrictEqual([...(slot.expectedStoreIds ?? [])], finalReceiptStoreIds)) {
				receiptAgreementReasons.push(
					`${role} arm expected store ids [${(slot.expectedStoreIds ?? []).join(', ')}] do not match the day-${finalReceipt.day} final receipt store ids [${finalReceiptStoreIds.join(', ')}]`
				);
			}
			const invalidReasons = [
				...armValidityReasons(evidence, {
					role,
					upgradeDay: DELAYED_EXPANSION_UPGRADE_DAY,
					freeReceiptsInvalid: true,
					catalogComparable: true,
					days: DELAYED_EXPANSION_DAYS
				}),
				...receiptAgreementReasons,
				...paidStockCoverageReasons(
					evidence,
					finalReceiptStoreIds,
					DELAYED_EXPANSION_FINAL_STORE_COUNTS[arm],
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
				if (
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
						// Strictly positive, NaN-aware: a non-numeric delta must fail
						// the gate, not slip through a `<= 0` comparison.
						if (!(delta > 0)) {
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
	// positive incremental days 61–90 income AND cash flow vs their control
	// (NaN-aware: only `x > 0` passes).
	const delayedBlocked = arms.some(
		(entry) =>
			entry.arm === 'delayed' &&
			(!entry.solvent ||
				!entry.openedAndStaffed ||
				!(entry.incrementalIncomeDays61To90 > 0) ||
				!(entry.incrementalCashFlowDays61To90 > 0))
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
 * checks: a completed one/immediate result carrying its day-one setup
 * receipt, or a completed delayed run that also carries its day-31 hook. A
 * completed run missing its setup receipt — or, on the delayed arm, its hook
 * — is a local evidence defect of that slot alone, and a runner-invalid
 * delayed run is never a completed trajectory either way: none of them
 * participates here or contaminates the seed's other slots.
 */
function isCrossArmParticipant(
	run: DelayedExpansionArmRun | undefined
): run is CompletedDelayedExpansionArmRun {
	return (
		run?.result.status === 'complete' &&
		run.result.setup !== undefined &&
		(run.arm !== 'delayed' || run.hook !== undefined)
	);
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
	arm: 'delayed';
	result: HarborDiagnosticInvalidArm<'delayed'>;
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
			isCrossArmParticipant(immediate) &&
			delayed?.hook !== undefined &&
			(isCrossArmParticipant(delayed) || isRecognizedPolicyStop(delayed))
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
			// The shared recognized-stop predicate (arm check included); the
			// non-delayed arms carry no hook, so behavior is identical.
			if (isRecognizedPolicyStop(run)) {
				return {
					status: 'complete',
					outcome: 'policy-failure',
					seed,
					arm: run.arm,
					reason: run.result.reason
				};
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
	// Runtime presence guard: forged evidence must become that slot's INVALID
	// result before any receipt-derived read, never a TypeError.
	if (!result.setup) {
		return { status: 'invalid', seed, arm, reason: 'missing setup receipt' };
	}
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
			expectTargets: true,
			// All HPA-1102 arms compare the terminal state to their LAST declared
			// receipt (for the delayed arm that is the day-31 opening receipt).
			compareTerminalToLastReceipt: true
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
		expectTargets: true,
		// The one/immediate arms compare the terminal state to their day-one
		// receipt (their LAST declared receipt), not the day-one snapshot.
		compareTerminalToLastReceipt: true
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

/** Deterministic evidence-table columns (spec §4 output list); the Task-4 transcript freezes them. */
const DELAYED_EXPANSION_TABLE_HEADER = [
	'seed',
	'arm',
	'arm verdict',
	'direct debits',
	'cash 7',
	'cash 30',
	'cash 60',
	'cash 63',
	'cash 90',
	'cash 93',
	'min cash',
	'paid-stock bounds (store×sku: lower bound)',
	'paid-stock coverage',
	'payroll 30',
	'payroll 60',
	'payroll 90',
	'missed (Δ since setup)',
	'on-time/scheduled (lifetime)',
	'terminal arrears',
	'new borrow/refi',
	'op income 31-60',
	'op cash flow 31-60',
	'op income 61-90',
	'op cash flow 61-90',
	'total OCF',
	'total financing',
	'debt-adj cash 93',
	'reason'
] as const;

function findSummary(
	summaries: readonly DelayedExpansionArmRunResult[],
	seed: number,
	arm: DelayedExpansionArm
): DelayedExpansionArmRunResult | undefined {
	return summaries.find((summary) => summary.seed === seed && summary.arm === arm);
}

function nonEmptyReason(value: unknown): value is string {
	return typeof value === 'string' && value.trim().length > 0;
}

function fallbackSlotReason(seed: number, arm: DelayedExpansionArm): string {
	return `invalid matrix slot: seed ${seed} arm ${arm}`;
}

/** A slot's INVALID reason: the judged audit reasons first, else its own summary reason, else a deterministic fallback. */
function slotInvalidReason(
	judged: DelayedExpansionJudgment,
	summaries: readonly DelayedExpansionArmRunResult[],
	seed: number,
	arm: DelayedExpansionArm
): string {
	// The judged audit leads (mirroring delayedExpansionPairDeltas): on a
	// duplicate slot the first entry's own reason must not mask the duplicate.
	const judgedReasons = judged.invalid
		.filter((entry) => entry.seed === seed && entry.arm === arm)
		.map((entry) => entry.reason)
		.filter(nonEmptyReason);
	if (judgedReasons.length > 0) return judgedReasons.join('; ');
	const summary = findSummary(summaries, seed, arm);
	const summaryReason = summary?.status === 'invalid' ? (summary.reason as unknown) : undefined;
	if (nonEmptyReason(summaryReason)) return summaryReason;
	return summary?.status === 'invalid' ? fallbackSlotReason(seed, arm) : 'unjudged slot';
}

/** A policy-failure or INVALID slot row: no numeric evidence, only seed/arm/status/reason. */
function stoppedRowCells(
	seed: number,
	arm: DelayedExpansionArm,
	verdictCell: string,
	reason: string
): string[] {
	return [
		String(seed),
		arm,
		verdictCell,
		...Array<string>(DELAYED_EXPANSION_TABLE_HEADER.length - 4).fill('—'),
		reason
	];
}

/** Paid-stock coverage display: distinct bound stores vs the slot's expected stores, plus the SKU count. */
function paidStockCoverageCell(
	evidence: Pick<HorizonArmEvidence, 'paidStockSalesBounds'>,
	expectedStoreIds: readonly string[]
): string {
	const stores = new Set(evidence.paidStockSalesBounds.map((bound) => bound.storeId));
	const skus = new Set(evidence.paidStockSalesBounds.map((bound) => bound.productId));
	return `${stores.size}/${expectedStoreIds.length} stores × ${skus.size} skus`;
}

/**
 * Deterministic Markdown evidence table: one row per pinned slot in protocol
 * order, every displayed value read from the slot summary and judgment (no
 * report re-summing). A valid non-solvent trajectory shows its solvency
 * failures (plus the delayed arm's gate failures); a completed trajectory
 * whose arm judgment carries invalid reasons renders like an invalid slot
 * row — INVALID with `—` cells and the joined invalid reasons, never its
 * figures; a policy-failure slot row
 * shows `policy-failure` with only `—` cells and its native reason; an
 * invalid slot row shows INVALID with its own reason. Payrolls are reported
 * actual-only; no annual payback is claimed anywhere.
 */
export function formatDelayedExpansionTable(
	judged: DelayedExpansionJudgment,
	summaries: readonly DelayedExpansionArmRunResult[]
): string {
	const header = [...DELAYED_EXPANSION_TABLE_HEADER];
	const rows: string[][] = [header, header.map(() => '---')];
	for (const { seed, arm } of DELAYED_EXPANSION_SLOTS) {
		const summary = findSummary(summaries, seed, arm);
		const judgedArm = judged.arms.find((entry) => entry.seed === seed && entry.arm === arm);
		if (!summary || !judgedArm) {
			rows.push(
				stoppedRowCells(seed, arm, 'INVALID', slotInvalidReason(judged, summaries, seed, arm))
			);
			continue;
		}
		// A completed trajectory whose arm judgment carries invalid reasons is
		// INVALID: its numeric evidence must never print as usable figures.
		if (judgedArm.invalidReasons.length > 0) {
			rows.push(stoppedRowCells(seed, arm, 'INVALID', judgedArm.invalidReasons.join('; ')));
			continue;
		}
		if (summary.status === 'complete' && summary.outcome === 'policy-failure') {
			rows.push(stoppedRowCells(seed, arm, 'policy-failure', summary.reason));
			continue;
		}
		if (summary.status === 'invalid') {
			rows.push(
				stoppedRowCells(seed, arm, 'INVALID', slotInvalidReason(judged, summaries, seed, arm))
			);
			continue;
		}
		// Runtime presence guard: only a forged summary can lack evidence.
		const evidence = summary.evidence as HorizonArmEvidence | undefined;
		if (!evidence) {
			rows.push(
				stoppedRowCells(seed, arm, 'INVALID', slotInvalidReason(judged, summaries, seed, arm))
			);
			continue;
		}
		const reason = [...judgedArm.failures, ...judgedArm.gateFailures].join('; ');
		rows.push([
			String(seed),
			arm,
			judgedArm.solvent ? 'SOLVENT' : 'non-solvent',
			formatMoney(summary.directDebit),
			formatMoneyOrNull(evidence.cashAt[7]),
			formatMoneyOrNull(evidence.cashAt[30]),
			formatMoneyOrNull(evidence.cashAt[60]),
			formatMoneyOrNull(evidence.cashAt[63]),
			formatMoneyOrNull(evidence.cashAt[90]),
			formatMoneyOrNull(evidence.cashAt[93]),
			formatMoney(evidence.minObservableCash),
			evidence.paidStockSalesBounds
				.map((bound) => `${bound.storeId}×${bound.productId}: ${formatMoney(bound.lowerBound)}`)
				.join('; '),
			paidStockCoverageCell(evidence, summary.expectedStoreIds),
			formatMoneyOrNull(evidence.payrollAt[30]),
			formatMoneyOrNull(evidence.payrollAt[60]),
			formatMoneyOrNull(evidence.payrollAt[90]),
			String(evidence.missedPayments),
			`${evidence.onTimePaymentsAtEnd}/${evidence.scheduledPaymentsAtEnd}`,
			evidence.terminalArrears ? 'YES' : 'no',
			`${formatMoney(evidence.newPrincipalBorrowed)}/${formatMoney(evidence.refinancedPrincipal)}`,
			formatMoney(evidence.operatingIncomeDays31To60),
			formatMoney(evidence.operatingCashFlowDays31To60),
			formatMoney(evidence.operatingIncomeDays61To90),
			formatMoney(evidence.operatingCashFlowDays61To90),
			formatMoney(evidence.totalOperatingCashFlow),
			formatMoney(evidence.totalFinancingCashFlow),
			formatMoneyOrNull(evidence.debtAdjustedCashAtHorizon),
			reason
		]);
	}
	return rows.map((row) => `| ${row.map(markdownTableCell).join(' | ')} |`).join('\n');
}

interface DelayedExpansionNumericDeltas {
	operatingIncomeDays61To90: number;
	operatingCashFlowDays61To90: number;
	totalDirectDebits: number;
	totalOperatingCashFlow: number;
	totalFinancingCashFlow: number;
	cashAt93: number | null;
	debtAdjustedCashAtHorizon: number | null;
}

/**
 * Per-seed delayed-minus-baseline differences from the slot summaries only
 * (no report slicing). Available only when BOTH members are valid completed
 * trajectories; a stopped or invalid member yields its blocking reason.
 */
function delayedExpansionPairDeltas(
	judged: DelayedExpansionJudgment,
	summaries: readonly DelayedExpansionArmRunResult[],
	seed: number,
	baselineArm: Exclude<DelayedExpansionArm, 'delayed'>
): { deltas: DelayedExpansionNumericDeltas } | { unavailable: string } {
	const complete: Partial<Record<DelayedExpansionArm, DelayedExpansionArmRunComplete>> = {};
	for (const arm of ['delayed', baselineArm] as const) {
		const role = ARM_ROLES[arm];
		const summary = findSummary(summaries, seed, arm);
		// The slot audit leads: a missing or duplicate slot is named by its
		// judged INVALID reason before any pair classification.
		const slotInvalidReasons = judged.invalid
			.filter((entry) => entry.seed === seed && entry.arm === arm)
			.map((entry) => entry.reason);
		if (slotInvalidReasons.length > 0) {
			return { unavailable: `${role} arm ${slotInvalidReasons.join('; ')}` };
		}
		if (!summary) return { unavailable: `${role} arm missing` };
		if (summary.status === 'complete' && summary.outcome === 'policy-failure') {
			return { unavailable: `${role} arm stopped by policy failure: ${summary.reason}` };
		}
		if (summary.status !== 'complete') {
			return { unavailable: `${role} arm ${slotInvalidReason(judged, summaries, seed, arm)}` };
		}
		complete[arm] = summary;
	}
	const delayedRun = complete.delayed!;
	const baselineRun = complete[baselineArm]!;
	const delayedEvidence = delayedRun.evidence;
	const baselineEvidence = baselineRun.evidence;
	const delayedCash = delayedEvidence.cashAt[93];
	const baselineCash = baselineEvidence.cashAt[93];
	const delayedDebt = delayedEvidence.debtAdjustedCashAtHorizon;
	const baselineDebt = baselineEvidence.debtAdjustedCashAtHorizon;
	return {
		deltas: {
			operatingIncomeDays61To90:
				delayedEvidence.operatingIncomeDays61To90 - baselineEvidence.operatingIncomeDays61To90,
			operatingCashFlowDays61To90:
				delayedEvidence.operatingCashFlowDays61To90 - baselineEvidence.operatingCashFlowDays61To90,
			totalDirectDebits: delayedRun.directDebit - baselineRun.directDebit,
			totalOperatingCashFlow:
				delayedEvidence.totalOperatingCashFlow - baselineEvidence.totalOperatingCashFlow,
			totalFinancingCashFlow:
				delayedEvidence.totalFinancingCashFlow - baselineEvidence.totalFinancingCashFlow,
			cashAt93: delayedCash === null || baselineCash === null ? null : delayedCash - baselineCash,
			debtAdjustedCashAtHorizon:
				delayedDebt === null || baselineDebt === null ? null : delayedDebt - baselineDebt
		}
	};
}

/**
 * Per-seed numeric delayed deltas against both same-seed controls, from the
 * shared summary fields only. The final line of an available pair shows the
 * cash composition `cash 93 Δ = −direct debits Δ + total OCF Δ + financing Δ`
 * for interpretation; it is not a verdict or gate, and no payback label is
 * claimed. Pairs with a stopped or invalid member print one
 * `unavailable: <reason>` line naming the blocking arm.
 */
export function formatDelayedExpansionDeltas(
	judged: DelayedExpansionJudgment,
	summaries: readonly DelayedExpansionArmRunResult[]
): string {
	const lines: string[] = [];
	for (const seed of HARBOR_SEEDS) {
		for (const baselineArm of ['one', 'immediate'] as const) {
			lines.push(`delayed deltas seed ${seed} (delayed − ${baselineArm})`);
			const result = delayedExpansionPairDeltas(judged, summaries, seed, baselineArm);
			if ('unavailable' in result) {
				lines.push(`  unavailable: ${result.unavailable}`);
				continue;
			}
			const deltas = result.deltas;
			lines.push(
				`  operating income days 61-90: ${formatSignedDelta(deltas.operatingIncomeDays61To90)}`
			);
			lines.push(
				`  operating cash flow days 61-90: ${formatSignedDelta(deltas.operatingCashFlowDays61To90)}`
			);
			lines.push(`  actual direct debits: ${formatSignedDelta(deltas.totalDirectDebits)}`);
			lines.push(
				`  total operating cash flow: ${formatSignedDelta(deltas.totalOperatingCashFlow)}`
			);
			lines.push(
				`  total financing cash flow: ${formatSignedDelta(deltas.totalFinancingCashFlow)}`
			);
			lines.push(
				`  cash 93: ${deltas.cashAt93 === null ? '—' : formatSignedDelta(deltas.cashAt93)}`
			);
			lines.push(
				`  debt-adjusted cash 93: ${deltas.debtAdjustedCashAtHorizon === null ? '—' : formatSignedDelta(deltas.debtAdjustedCashAtHorizon)}`
			);
			if (deltas.cashAt93 !== null) {
				lines.push(
					`  cash 93 = −direct debits Δ + total OCF Δ + financing Δ: (${formatSignedDelta(-deltas.totalDirectDebits)}) + (${formatSignedDelta(deltas.totalOperatingCashFlow)}) + (${formatSignedDelta(deltas.totalFinancingCashFlow)}) = (${formatSignedDelta(deltas.cashAt93)})`
				);
			}
		}
	}
	return lines.join('\n');
}

/**
 * CLI entrypoint: judge the pinned runs, print the verdict line, the
 * deterministic per-slot evidence table and the per-seed delayed deltas.
 * Exit code via `exitCodeFor`; INVALID reasons go to stderr. The summaries
 * parameter is the spec seam; direct CLI execution runs and summarizes the
 * real fixed matrix.
 */
export function main(
	summaries: readonly DelayedExpansionArmRunResult[] = summarizeDelayedExpansionMatrix(
		runDelayedExpansionMatrix()
	)
): number {
	const judged = judgeDelayedExpansionFromSummaries(summaries);
	console.log(`verdict: ${judged.verdict}`);
	console.log(formatDelayedExpansionTable(judged, summaries));
	console.log(formatDelayedExpansionDeltas(judged, summaries));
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
