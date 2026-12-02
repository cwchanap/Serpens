import { getArchetype } from './archetypes';
import { clampScore } from './reports';
import { getUnlockedProductIds } from './leveling';
import {
	canPromoteStaff,
	getStaffSalaryAfterPromotion,
	getStaffSkillAfterPromotion,
	getStaffTrainingFee,
	getStaffXpForLevel
} from './staffLeveling';
import { randomInt, type Rng } from './rng';
import type {
	ArchetypeId,
	GameState,
	HiringCandidate,
	StaffingRequirement,
	StaffingSummary,
	StaffMember,
	StaffRole,
	Store,
	StoreReportWarning
} from './types';

const STAFFING_REQUIREMENTS: Record<ArchetypeId, StaffingRequirement> = {
	convenience: { manager: 1, general: 1 },
	boutique: { manager: 1, general: 2 },
	electronics: { manager: 1, general: 2 },
	// HPA-502 Step 4 round 2: grocery runs the heaviest founding roster (the
	// breadth-2 curve put it at 4 generals) while its real-run windows were
	// still short after the demand lever; base 3→2 (one general less at every
	// level) prevents breadth-2 from adding a founding general (requirement
	// net-zero vs HEAD). With the joint data set the founding ratio stays
	// inside the 1.2–2.0× band (live-measured 1.47–1.86× over the 10 replay
	// seeds — docs/balance/tuning-changelog.md lever 6).
	grocery: { manager: 1, general: 2 }
};

export const HIRING_CANDIDATE_COUNT = 5;
export const HIRING_MARKET_REFRESH_INTERVAL_DAYS = 7;

const FIRST_NAMES = [
	'Avery',
	'Blake',
	'Casey',
	'Drew',
	'Emery',
	'Finley',
	'Harper',
	'Jordan',
	'Morgan',
	'Quinn'
];

const LAST_NAMES = [
	'Chen',
	'Diaz',
	'Patel',
	'Rivera',
	'Stone',
	'Nguyen',
	'Kim',
	'Brooks',
	'Singh',
	'Walker'
];

export function getStaffingRequirement(archetypeId: ArchetypeId, level = 1): StaffingRequirement {
	const base = STAFFING_REQUIREMENTS[archetypeId];
	// Milestone staff track products actually unlocked: the L10 milestone
	// budgets five categories, but only convenience's catalog reaches five — a
	// four-product archetype gains no sixth general at level 10.
	const milestoneStaff =
		getUnlockedProductIds(level, getArchetype(archetypeId).startingProductIds).length - 1;

	return { manager: base.manager, general: base.general + milestoneStaff };
}

export function generateStarterStaffForStore(input: {
	storeId: string;
	archetypeId: ArchetypeId;
	day: number;
	rng: Rng;
}): StaffMember[] {
	const requirement = getStaffingRequirement(input.archetypeId);

	return [
		...createStarterStaffForRole(input, 'manager', requirement.manager),
		...createStarterStaffForRole(input, 'general', requirement.general)
	];
}

export function generateHiringCandidates(input: {
	count: number;
	day: number;
	rng: Rng;
}): HiringCandidate[] {
	// HPA-1199 task 13: the draw contract is fixed at five RNG calls per
	// candidate (first name, last name, salary variance, skill, morale).
	// Duplicate full names are resolved after the original draws by stepping
	// the name grid deterministically, so dedup never consumes extra RNG and
	// rngState stays byte-identical to the legacy market.
	const uniqueNameCapacity = FIRST_NAMES.length * LAST_NAMES.length;
	if (input.count > uniqueNameCapacity) {
		throw new RangeError(
			`Cannot generate ${input.count} unique hiring-candidate names from a ${uniqueNameCapacity}-name grid`
		);
	}
	const usedNames = new Set<string>();

	return Array.from({ length: input.count }, (_, index) => {
		const role: StaffRole = index % 3 === 0 ? 'manager' : 'general';
		const id = `candidate-${input.day}-${index + 1}`;
		const firstName = FIRST_NAMES[randomInt(input.rng, 0, FIRST_NAMES.length - 1)]!;
		const lastName = LAST_NAMES[randomInt(input.rng, 0, LAST_NAMES.length - 1)]!;
		const baseSalary = role === 'manager' ? 4_300 : 2_700;
		const salaryVariance =
			role === 'manager' ? randomInt(input.rng, 0, 900) : randomInt(input.rng, 0, 650);

		const [uniqueFirst, uniqueLast] = nextUnusedNameIndices(
			FIRST_NAMES.indexOf(firstName),
			LAST_NAMES.indexOf(lastName),
			usedNames
		);

		return {
			id,
			name: `${FIRST_NAMES[uniqueFirst]} ${LAST_NAMES[uniqueLast]}`,
			role,
			monthlySalary: baseSalary + salaryVariance,
			skill: clampScore(45 + randomInt(input.rng, 0, 35)),
			morale: clampScore(50 + randomInt(input.rng, 0, 35))
		};
	});
}

/**
 * Walks the first×last name grid in row-major order (last names advance
 * first) from the drawn pair until an unused combination is found, then
 * claims it. Bounded by the 100-combination pool; callers generate at most
 * five candidates per market, so the scan always terminates without RNG.
 */
function nextUnusedNameIndices(
	firstIndex: number,
	lastIndex: number,
	usedNames: Set<string>
): [number, number] {
	let first = firstIndex;
	let last = lastIndex;

	while (usedNames.has(`${FIRST_NAMES[first]} ${LAST_NAMES[last]}`)) {
		last += 1;

		if (last >= LAST_NAMES.length) {
			last = 0;
			first = (first + 1) % FIRST_NAMES.length;
		}
	}

	usedNames.add(`${FIRST_NAMES[first]} ${LAST_NAMES[last]}`);

	return [first, last];
}

/**
 * HPA-1199 task 13 fix r1: duplicate names are only resolved when a market
 * is generated, but saved legacy markets (accepted unchanged by the save
 * codec) can still carry two candidates sharing a full name and role — the
 * seed-20 legacy batch has "Jordan Patel, General" in slots 2-3. Fix r2:
 * their skill can tie too, so each colliding candidate gets its 1-based
 * ordinal within the name+role group (list order) as a guaranteed-unique
 * localized discriminator, without exposing internal ids.
 */
export function getDuplicateHireOrdinals(candidates: HiringCandidate[]): Map<string, number> {
	const countsByRole = new Map<StaffRole, Map<string, number>>();

	for (const candidate of candidates) {
		const countsByName = countsByRole.get(candidate.role) ?? new Map<string, number>();
		countsByName.set(candidate.name, (countsByName.get(candidate.name) ?? 0) + 1);
		countsByRole.set(candidate.role, countsByName);
	}

	const nextByRole = new Map<StaffRole, Map<string, number>>();
	const ordinals = new Map<string, number>();

	for (const candidate of candidates) {
		if ((countsByRole.get(candidate.role)?.get(candidate.name) ?? 0) < 2) {
			continue;
		}

		const nextByName = nextByRole.get(candidate.role) ?? new Map<string, number>();
		const ordinal = (nextByName.get(candidate.name) ?? 0) + 1;
		nextByName.set(candidate.name, ordinal);
		nextByRole.set(candidate.role, nextByName);
		ordinals.set(candidate.id, ordinal);
	}

	return ordinals;
}

export function shouldRefreshHiringMarket(day: number): boolean {
	return day > 1 && (day - 1) % HIRING_MARKET_REFRESH_INTERVAL_DAYS === 0;
}

export function hireCandidate(game: GameState, candidateId: string): GameState {
	const candidate = game.hiringCandidates.find((item) => item.id === candidateId);

	if (!candidate) {
		return game;
	}

	// HPA-1199 task 12: land the hire in the first game.stores entry short the
	// hired role (pre-hire shortage, never the UI's selected store); else idle.
	const shortageStoreId =
		game.stores.find((store) => summarizeStoreStaffing(game, store).shortage[candidate.role] > 0)
			?.id ?? null;

	const hiredMember: StaffMember = {
		...candidate,
		id: `staff-${candidate.id}`,
		assignedStoreId: shortageStoreId,
		hiredOnDay: game.day,
		level: 1,
		xp: 0
	};

	return {
		...game,
		staff: [...game.staff, hiredMember],
		hiringCandidates: game.hiringCandidates.filter((item) => item.id !== candidateId)
	};
}

export function promoteStaff(game: GameState, staffId: string): GameState {
	const member = game.staff.find((item) => item.id === staffId);

	if (!member || !canPromoteStaff(member)) {
		return game;
	}

	const fee = getStaffTrainingFee(member.level);

	if (game.cash < fee) {
		return game;
	}

	return {
		...game,
		cash: game.cash - fee,
		staff: game.staff.map((item) =>
			item.id === staffId
				? {
						...item,
						level: item.level + 1,
						xp: item.xp - getStaffXpForLevel(item.level),
						skill: getStaffSkillAfterPromotion(item.skill),
						monthlySalary: getStaffSalaryAfterPromotion(item.monthlySalary)
					}
				: item
		)
	};
}

export function assignStaffToStore(game: GameState, staffId: string, storeId: string): GameState {
	if (
		!game.staff.some((member) => member.id === staffId) ||
		!game.stores.some((store) => store.id === storeId)
	) {
		return game;
	}

	return {
		...game,
		staff: game.staff.map((member) =>
			member.id === staffId ? { ...member, assignedStoreId: storeId } : member
		)
	};
}

export function unassignStaff(game: GameState, staffId: string): GameState {
	if (!game.staff.some((member) => member.id === staffId)) {
		return game;
	}

	return {
		...game,
		staff: game.staff.map((member) =>
			member.id === staffId ? { ...member, assignedStoreId: null } : member
		)
	};
}

/**
 * Lets an idle (unassigned) staff member go. Payroll charges every hired
 * member, assigned or not, so this is the only way to stop an idle salary.
 * Assigned staff must be unassigned first, so releasing never silently opens
 * a staffing gap. Any manager delegation they held is dropped with them;
 * historical manager-action rows are kept as evidence (orphaned rows are
 * already tolerated).
 */
export function releaseStaff(game: GameState, staffId: string): GameState {
	const member = game.staff.find((candidate) => candidate.id === staffId);
	if (!member || member.assignedStoreId !== null) {
		return game;
	}

	return {
		...game,
		staff: game.staff.filter((member) => member.id !== staffId),
		managerDelegations: game.managerDelegations.filter(
			(delegation) => delegation.managerId !== staffId
		)
	};
}

export function getAssignedStaff(staff: StaffMember[], storeId: string): StaffMember[] {
	return staff.filter((member) => member.assignedStoreId === storeId);
}

export function summarizeStoreStaffing(
	game: { staff: StaffMember[] },
	store: Store
): StaffingSummary {
	const requirement = getStaffingRequirement(store.archetypeId, store.level);
	const assignedStaff = getAssignedStaff(game.staff, store.id);
	const assigned = countRoles(assignedStaff);
	const requiredTotal = requirement.manager + requirement.general;
	const coveredTotal =
		Math.min(assigned.manager, requirement.manager) +
		Math.min(assigned.general, requirement.general);

	return {
		requirement,
		assigned,
		shortage: {
			manager: Math.max(0, requirement.manager - assigned.manager),
			general: Math.max(0, requirement.general - assigned.general)
		},
		coverage: requiredTotal === 0 ? 100 : clampScore((coveredTotal / requiredTotal) * 100),
		averageSkill: averageScore(assignedStaff, 'skill', 50),
		averageMorale: averageScore(assignedStaff, 'morale', store.staffMorale)
	};
}

export function calculateMonthlyPayroll(staff: StaffMember[]): number {
	return staff.reduce((sum, member) => sum + member.monthlySalary, 0);
}

/**
 * Single source of staffing-shortage warnings: the daily report and the live
 * store overview both render exactly these codes, so a fresh store (no report
 * yet) or a fresh level-up surfaces shortages without parallel UI rules.
 * Accepts any summary-shaped input with a `shortage` — a full
 * `StaffingSummary` from the overview, or the report builder's shortage only.
 */
export function getStaffingShortageWarnings(
	summary: Pick<StaffingSummary, 'shortage'>,
	storeId: string
): StoreReportWarning[] {
	const warnings: StoreReportWarning[] = [];

	if (summary.shortage.manager > 0) {
		warnings.push({ code: 'shortManager', storeId, count: summary.shortage.manager });
	}

	if (summary.shortage.general > 0) {
		warnings.push({ code: 'shortGeneral', storeId, count: summary.shortage.general });
	}

	return warnings;
}

export function isPayrollDay(day: number): boolean {
	return day > 0 && day % 30 === 0;
}

function createStarterStaffForRole(
	input: {
		storeId: string;
		day: number;
		rng: Rng;
	},
	role: StaffRole,
	count: number
): StaffMember[] {
	return Array.from({ length: count }, (_, index) => {
		const id = `staff-${input.storeId}-${role}-${index + 1}`;
		const candidate = generateStaffProfile(input.rng, role, id);

		return {
			...candidate,
			assignedStoreId: input.storeId,
			hiredOnDay: input.day,
			level: 1,
			xp: 0
		};
	});
}

/**
 * Uniform-roll parameters for generated staff quality. Exported so the
 * opening estimator's prospective-hire midpoint (base + spread / 2) tracks
 * these ranges instead of duplicating literals.
 */
export const STAFF_GENERATION_SKILL_BASE = 55;
export const STAFF_GENERATION_SKILL_SPREAD = 25;
export const STAFF_GENERATION_MORALE_BASE = 58;
export const STAFF_GENERATION_MORALE_SPREAD = 24;

function generateStaffProfile(rng: Rng, role: StaffRole, id: string): HiringCandidate {
	const firstName = FIRST_NAMES[randomInt(rng, 0, FIRST_NAMES.length - 1)]!;
	const lastName = LAST_NAMES[randomInt(rng, 0, LAST_NAMES.length - 1)]!;
	const baseSalary = role === 'manager' ? 4_600 : 2_800;
	const salaryVariance = role === 'manager' ? randomInt(rng, 0, 700) : randomInt(rng, 0, 500);

	return {
		id,
		name: `${firstName} ${lastName}`,
		role,
		monthlySalary: baseSalary + salaryVariance,
		skill: clampScore(
			STAFF_GENERATION_SKILL_BASE + randomInt(rng, 0, STAFF_GENERATION_SKILL_SPREAD)
		),
		morale: clampScore(
			STAFF_GENERATION_MORALE_BASE + randomInt(rng, 0, STAFF_GENERATION_MORALE_SPREAD)
		)
	};
}

function countRoles(staff: StaffMember[]): StaffingRequirement {
	return staff.reduce<StaffingRequirement>(
		(counts, member) => ({
			...counts,
			[member.role]: counts[member.role] + 1
		}),
		{ manager: 0, general: 0 }
	);
}

function averageScore(staff: StaffMember[], field: 'skill' | 'morale', fallback: number): number {
	if (staff.length === 0) {
		return clampScore(fallback);
	}

	return clampScore(staff.reduce((sum, member) => sum + member[field], 0) / staff.length);
}
