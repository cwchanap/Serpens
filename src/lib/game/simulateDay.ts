import { getArchetype } from './archetypes';
import { getBrandDefinition, resolveBrandEconomics } from './brands';
import { assertValidEntityCityOwnership } from './cityInventory';
import { getCompanyBookValue } from './companyBookValue';
import { generateDecisions, pruneExpiredDecisions } from './events';
import {
	cloneTimedEffect,
	expireModifiersAfterDay,
	hasModifierExpiredAfterDay,
	isModifierActiveOnDay
} from './eventModifiers';
import {
	compareLoanById,
	estimateNextLoanPayment,
	getTotalDebt,
	isOutstandingLoan,
	resetFinanceDayActivity,
	serviceFinanceForDay
} from './finance';
import { processRecurringRouteDispatches, processTransferArrivals } from './interCityLogistics';
import { buildRouteModifierRecoveries } from './logisticsRouteModifiers';
import { simulateIndustryProduction } from './industryProduction';
import { applyManagerDelegations } from './managerDelegation';
import { resolveEffectivePolicy } from './policyInheritance';
import { resolveProductMarketDynamics } from './productDynamics';
import { clampScore } from './reports';
import { getProductDefinition } from './products';
import { createRngFromState, randomBetween } from './rng';
import {
	DEFAULT_SIMULATION_RULES,
	mergeSimulationRules,
	type ImportCostApplicationEvidence,
	type SimulationRules
} from './simulationRules';
import { applyWeeklyReplenishment, isReplenishmentDay } from './retailSupply';
import {
	calculateMonthlyPayroll,
	generateHiringCandidates,
	HIRING_CANDIDATE_COUNT,
	isPayrollDay,
	shouldRefreshHiringMarket,
	summarizeStoreStaffing
} from './staffing';
import { getStaffDailyXp, getStaffXpForLevel, MAX_STAFF_LEVEL } from './staffLeveling';
import {
	calculateStockHealth,
	getStoreProductStock,
	simulateProductSalesForCity,
	type EffectivePolicyByStoreId
} from './stock';
import { refreshWorldProgress } from './world';
import type {
	ActiveEventModifier,
	DailyMaterialMovement,
	DailyMarketReport,
	ArchetypeId,
	DailyProductReport,
	DailyProductionReport,
	DailyReport,
	DailyReportWarning,
	DailyStoreReport,
	EventHistoryEntry,
	EventModifierImpact,
	EventModifierLifecycle,
	EventTimedEffect,
	CompanyPolicy,
	GameState,
	ProductId,
	ProductInventoryAgingResult,
	RetailReplenishmentContext,
	Scorecard,
	StaffingRequirement,
	Store,
	StoreReportWarning,
	WorldCityId
} from './types';

const PRICING = {
	discount: { price: 0.88, demand: 1.18, margin: -0.04, satisfaction: 2 },
	competitive: { price: 0.96, demand: 1.08, margin: -0.01, satisfaction: 1 },
	standard: { price: 1, demand: 1, margin: 0, satisfaction: 0 },
	premium: { price: 1.24, demand: 0.82, margin: 0.09, satisfaction: -3 }
} as const;

/**
 * Policy pricing table (price multipliers apply to the day's sold units).
 * Exported for the opening estimator, which prices a prospective store's
 * revenue through the same policy table as the daily simulation.
 */
export const POLICY_PRICING_TABLE = PRICING;

const INVENTORY = {
	// HPA-502 Step 4 round 2: founding sales capacity (≈72 u/d) left low-price
	// archetypes structurally below costs even at the capacity-bound ceiling.
	// Doubling the capacity column (ordering and relative policy gaps kept)
	// lets shared capacity absorb the breadth-2 founding mix.
	lean: { capacity: 1.56, cost: 0.86, recovery: 3, stockStress: 1.24, satisfaction: -3 },
	balanced: { capacity: 2, cost: 1, recovery: 7, stockStress: 1, satisfaction: 0 },
	generous: { capacity: 2.36, cost: 1.12, recovery: 11, stockStress: 0.82, satisfaction: 2 }
} as const;

const STAFFING = {
	minimal: { capacity: 0.78, morale: -4, satisfaction: -4 },
	efficient: { capacity: 1, morale: 0, satisfaction: 0 },
	service: { capacity: 1.18, morale: 3, satisfaction: 4 }
} as const;

const MARKETING = {
	none: { demand: 0.92, cost: 0, reputation: -1, market: -1 },
	awareness: { demand: 1.06, cost: 80, reputation: 1, market: 2 },
	promotions: { demand: 1.16, cost: 130, reputation: 0, market: 3 },
	loyalty: { demand: 1.08, cost: 105, reputation: 2, market: 2 }
} as const;

const SERVICE = {
	speed: { throughput: 1.12, satisfaction: -1, morale: -1 },
	balanced: { throughput: 1, satisfaction: 0, morale: 0 },
	highTouch: { throughput: 0.9, satisfaction: 4, morale: 1 }
} as const;

/**
 * The daily operating charge a store actually pays: discounted rent plus the
 * marketing tier's daily cost, rounded exactly as the daily report does. The
 * build menu displays this so the advertised figure matches the charge a new
 * store will see — callers pass the marketing tier the prospective entrant's
 * effective policy resolves to (`DEFAULT_POLICY`'s tier on founding).
 */
export function getStoreDailyOperatingCost(
	archetypeId: ArchetypeId,
	marketing: CompanyPolicy['marketing']
): number {
	return Math.round(getArchetype(archetypeId).baseRent * 0.92 + MARKETING[marketing].cost);
}

type SummedStoreReportKey =
	| 'revenue'
	| 'costOfGoods'
	| 'operatingCosts'
	| 'importSpend'
	| 'inventoryLossExpense';

interface StoreOperationProfile {
	store: Store;
	staffLimit: number;
	salesCapacity: number;
	staffingCoverage: number;
	staffingShortage: StaffingRequirement;
	staffMorale: number;
	reputation: number;
	marketPosition: number;
	operatingCosts: number;
	startingStockHealth: number;
	stockPressureThreshold: number;
}

export function simulateDay(
	game: GameState,
	rules: SimulationRules = DEFAULT_SIMULATION_RULES
): GameState {
	assertValidEntityCityOwnership(game);
	const closingDay = game.day;
	const arrivalResult = processTransferArrivals(game);
	const managerResult = applyManagerDelegations(arrivalResult.game);
	const managedGame = managerResult.game;
	const activeEventModifiers = managedGame.events.activeModifiers.filter((modifier) =>
		isModifierActiveOnDay(modifier, closingDay)
	);
	const mergedRules = mergeSimulationRules(rules, compileEventModifierRules(activeEventModifiers));
	const cashBefore = managedGame.cash - managedGame.finance.currentDayActivity.financingCashFlow;
	const industryResult = simulateIndustryProduction(managedGame, mergedRules);
	const productionGame = industryResult.game;
	const rng = createRngFromState(productionGame.rngState);
	const effectivePolicyByStoreId: EffectivePolicyByStoreId = new Map(
		productionGame.stores.map((store) => [
			store.id,
			resolveEffectivePolicy(productionGame, { kind: 'store', storeId: store.id }).values
		])
	);
	const profiles = productionGame.stores.map((store) =>
		buildStoreOperationProfile(store, productionGame, rng, effectivePolicyByStoreId.get(store.id)!)
	);
	const profileByStoreId = new Map(profiles.map((profile) => [profile.store.id, profile]));
	const storeCapacity = new Map(
		profiles.map((profile) => [profile.store.id, profile.salesCapacity])
	);
	const pricedSalesGame = {
		...productionGame,
		stores: applyPolicyPricingToStores(productionGame.stores, effectivePolicyByStoreId)
	};
	const storeCityIds = new Set(productionGame.stores.map((store) => store.cityId));
	const citySales = productionGame.cities
		.filter((city) => storeCityIds.has(city.id))
		.reduce(
			(result, city) => {
				const sales = simulateProductSalesForCity({
					game: { ...pricedSalesGame, stores: result.stores },
					city,
					rng,
					storeCapacity,
					effectivePolicyByStoreId,
					activeModifiers: activeEventModifiers
				});

				return {
					stores: sales.stores,
					productReports: mergeProductReportMaps(result.productReports, sales.productReports),
					productAging: mergeProductAgingMaps(result.productAging, sales.productAging),
					marketReports: [...result.marketReports, ...sales.marketReports]
				};
			},
			{
				stores: pricedSalesGame.stores,
				productReports: new Map<string, DailyProductReport[]>(),
				productAging: new Map<string, Map<ProductId, ProductInventoryAgingResult>>(),
				marketReports: [] as DailyMarketReport[]
			}
		);
	const stockGame = {
		...productionGame,
		stores: restoreProductSettings(citySales.stores, productionGame.stores)
	};
	const replenishmentResult = isReplenishmentDay(productionGame.day)
		? applyWeeklyReplenishment({
				game: stockGame,
				storeReports: citySales.productReports,
				effectivePolicyByStoreId,
				rules: mergedRules
			})
		: {
				stores: stockGame.stores,
				productReports: citySales.productReports,
				cityInventories: stockGame.cityInventories,
				importSpend: 0,
				importCostApplications: [],
				storeReplenishmentContexts: new Map(
					stockGame.stores.map((store) => [store.id, null] as const)
				)
			};
	const storeResults = replenishmentResult.stores.map((store) =>
		buildDailyStoreReport(
			{ ...profileByStoreId.get(store.id)!, store },
			getStoreProductReports(
				store,
				replenishmentResult.productReports,
				citySales.productAging,
				productionGame.day
			),
			replenishmentResult.storeReplenishmentContexts.get(store.id) ?? null,
			citySales.marketReports
		)
	);
	const storeReports = storeResults.map((result) => result.report);
	const staffWithXp = accrueStaffXp(productionGame.staff, storeReports, profileByStoreId);
	const nextDay = closingDay + 1;
	const revenue = sum(storeReports, 'revenue');
	const costOfGoods = sum(storeReports, 'costOfGoods');
	const grossMargin = revenue - costOfGoods;
	const inventoryLossExpense = sum(storeReports, 'inventoryLossExpense');
	const payrollCost = isPayrollDay(productionGame.day)
		? calculateMonthlyPayroll(productionGame.staff)
		: 0;
	const productionReport = mergeProductionReplenishmentReport(
		industryResult.report,
		replenishmentResult.productReports,
		replenishmentResult.storeReplenishmentContexts
	);
	const baseOperatingCosts =
		sum(storeReports, 'operatingCosts') +
		payrollCost +
		productionReport.operatingCost +
		productionReport.overflowCost;
	const retailImportSpend = sum(storeReports, 'importSpend');
	if (retailImportSpend !== replenishmentResult.importSpend) {
		throw new Error('Retail replenishment import reconciliation failed');
	}
	const importSpend = retailImportSpend + productionReport.importSpend;
	const baseOperatingCashFlow = Math.round(revenue - baseOperatingCosts - importSpend);
	const hiringCandidates = shouldRefreshHiringMarket(nextDay)
		? generateHiringCandidates({ count: HIRING_CANDIDATE_COUNT, day: nextDay, rng })
		: productionGame.hiringCandidates;
	const afterLocalOperations = {
		...productionGame,
		rngState: rng.getState(),
		stores: storeResults.map((result) => result.store),
		cityInventories: replenishmentResult.cityInventories,
		hiringCandidates,
		staff: staffWithXp
	};
	const routeResult = processRecurringRouteDispatches(afterLocalOperations);
	if (routeResult.game.cash !== afterLocalOperations.cash) {
		throw new Error('Recurring route dispatch cash reconciliation failed');
	}
	const operatingCosts = baseOperatingCosts + routeResult.scheduledTransportCost;
	const operatingCashFlow = baseOperatingCashFlow - routeResult.scheduledTransportCost;
	const operatingIncome = Math.round(grossMargin - operatingCosts - inventoryLossExpense);
	const scorecard = buildScorecard(managedGame.scorecard, storeReports, operatingCashFlow);
	const preFinanceGame = {
		...routeResult.game,
		cash: managedGame.cash + operatingCashFlow,
		scorecard
	};
	const serviced = serviceFinanceForDay({
		finance: preFinanceGame.finance,
		cash: preFinanceGame.cash,
		day: closingDay
	});
	const financingCashFlow = serviced.finance.currentDayActivity.financingCashFlow;
	const netCashChange = operatingCashFlow + financingCashFlow;
	const cashAfter = serviced.cash;

	if (cashAfter !== cashBefore + netCashChange) {
		throw new Error('Daily cash reconciliation failed');
	}

	const postServiceGame = {
		...preFinanceGame,
		cash: cashAfter,
		finance: serviced.finance
	};
	const expiry = postServiceGame.events.activeModifiers.some((modifier) =>
		hasModifierExpiredAfterDay(modifier, closingDay)
	)
		? expireModifiersAfterDay(postServiceGame.events, closingDay)
		: { state: postServiceGame.events, expired: [] };
	const reconciledGame = { ...postServiceGame, events: expiry.state };
	const modifierRecoveries = buildRouteModifierRecoveries({
		routes: reconciledGame.logistics.recurringRoutes,
		beforeExpiry: activeEventModifiers,
		afterExpiry: reconciledGame.events.activeModifiers,
		closingDay
	});
	const warnings = collectWarnings(storeReports, cashAfter);
	const nextLoanPayment = getNextLoanPaymentSnapshot(reconciledGame);
	const activity = serviced.finance.currentDayActivity;
	const modifierImpacts = buildEventModifierImpacts(activeEventModifiers, [
		...industryResult.importCostApplications,
		...replenishmentResult.importCostApplications
	]);
	const modifierLifecycle = collectModifierLifecycle(expiry.state.history, closingDay);
	const report: DailyReport = {
		day: closingDay,
		revenue: Math.round(revenue),
		costOfGoods: Math.round(costOfGoods),
		grossMargin: Math.round(grossMargin),
		operatingCosts: Math.round(operatingCosts),
		payrollCost,
		importSpend: Math.round(importSpend),
		cashBefore,
		operatingIncome,
		operatingCashFlow,
		inventoryLossExpense,
		interestAccrued: serviced.interestAccruedThisDayMicros / 1_000_000,
		interestPaid: activity.interestPaid,
		interestCapitalized: activity.interestCapitalized,
		principalBorrowed: activity.principalBorrowed,
		principalRepaid: activity.principalRepaid,
		refinancedPrincipal: activity.refinancedPrincipal,
		financingCashFlow,
		netCashChange,
		netIncome: operatingCashFlow,
		cashAfter,
		outstandingPrincipalAfter: getTotalDebt(postServiceGame),
		companyBookValueAfter: getCompanyBookValue(postServiceGame).total,
		nextLoanPayment,
		scorecard,
		productionReport,
		logistics: {
			arrivals: arrivalResult.arrivals,
			routeDispatchAttempts: routeResult.attempts,
			deliveredUnits: arrivalResult.deliveredUnits,
			scheduledTransportCost: routeResult.scheduledTransportCost,
			modifierRecoveries
		},
		storeReports,
		marketReports: [...citySales.marketReports].sort(
			(left, right) =>
				compareIds(left.cityId, right.cityId) || compareIds(left.productId, right.productId)
		),
		modifierImpacts,
		modifierLifecycle,
		warnings
	};
	const postDayGame = {
		...reconciledGame,
		day: nextDay,
		finance: resetFinanceDayActivity(serviced.finance, nextDay),
		reports: [...managedGame.reports, report]
	};
	const cleaned = pruneExpiredDecisions(postDayGame, closingDay);
	return refreshWorldProgress(generateDecisions(cleaned));
}

function compileEventModifierRules(modifiers: readonly ActiveEventModifier[]): SimulationRules {
	return {
		importCostMultipliers: modifiers.filter(isImportCostModifier).map((modifier) => ({
			source: {
				kind: 'event-modifier',
				sourceId: modifier.id,
				modifierId: modifier.id,
				eventId: modifier.source.eventId,
				instanceId: modifier.source.instanceId,
				explanation: {
					...modifier.explanation,
					params: { ...modifier.explanation.params }
				}
			},
			scope: modifier.effect.scope,
			target: { ...modifier.effect.target },
			multiplier: modifier.effect.multiplier
		}))
	};
}

function isImportCostModifier(modifier: ActiveEventModifier): modifier is ActiveEventModifier & {
	effect: Extract<EventTimedEffect, { kind: 'import-cost-multiplier' }>;
} {
	return modifier.effect.kind === 'import-cost-multiplier';
}

function buildEventModifierImpacts(
	activeModifiers: readonly ActiveEventModifier[],
	applications: readonly ImportCostApplicationEvidence[]
): EventModifierImpact[] {
	const modifierById = new Map(activeModifiers.map((modifier) => [modifier.id, modifier]));
	const impacts = new Map<
		string,
		{
			modifier: ActiveEventModifier;
			multiplier: number;
			affectedIds: Set<string>;
			baselineCost: number;
			weightedResolvedCost: number;
			actualCost: number;
			applicationCount: number;
		}
	>();

	for (const application of applications) {
		const eventContributions = new Map<string, number>();
		for (const contribution of application.contributions) {
			if (contribution.source.kind !== 'event-modifier') continue;
			if (!modifierById.has(contribution.source.modifierId)) continue;
			eventContributions.set(contribution.source.modifierId, contribution.multiplier);
		}

		for (const [modifierId, multiplier] of eventContributions) {
			const modifier = modifierById.get(modifierId)!;
			if (modifier.effect.kind !== 'import-cost-multiplier') continue;
			if (application.scope !== modifier.effect.scope) continue;
			const impact = impacts.get(modifierId) ?? {
				modifier,
				multiplier,
				affectedIds: new Set<string>(),
				baselineCost: 0,
				weightedResolvedCost: 0,
				actualCost: 0,
				applicationCount: 0
			};
			impact.affectedIds.add(application.targetId);
			impact.baselineCost += application.baselineCost;
			impact.weightedResolvedCost += application.baselineCost * application.resolvedMultiplier;
			impact.actualCost += application.actualCost;
			impact.applicationCount += 1;
			impacts.set(modifierId, impact);
		}
	}

	return [...impacts.entries()]
		.sort(([leftId], [rightId]) => compareIds(leftId, rightId))
		.map(([modifierId, impact]) => ({
			modifierId,
			source: { ...impact.modifier.source },
			target: { ...impact.modifier.target },
			effectKind: 'import-cost-multiplier',
			explanation: {
				...impact.modifier.explanation,
				params: { ...impact.modifier.explanation.params }
			},
			scope: 'retail-product',
			affectedIds: [...impact.affectedIds].sort(compareIds),
			multiplier: impact.multiplier,
			// A company-wide event can span targets that only partially overlap a
			// scenario rule. Preserve one truthful report value by weighting each
			// application's effective product by its own baseline cost.
			resolvedMultiplier: canonicalizeReportMultiplier(
				impact.weightedResolvedCost / impact.baselineCost
			),
			baselineCost: impact.baselineCost,
			actualCost: impact.actualCost,
			applicationCount: impact.applicationCount
		}));
}

function canonicalizeReportMultiplier(multiplier: number): number {
	return Number(multiplier.toPrecision(15));
}

function collectModifierLifecycle(
	history: readonly EventHistoryEntry[],
	closingDay: number
): EventModifierLifecycle[] {
	return history
		.filter(
			(entry): entry is Extract<EventHistoryEntry, { kind: 'modifier-lifecycle' }> =>
				entry.kind === 'modifier-lifecycle' && entry.day === closingDay
		)
		.map((entry) => ({
			status: entry.status,
			modifier: {
				...entry.modifier,
				source: { ...entry.modifier.source },
				target: { ...entry.modifier.target },
				effect: cloneTimedEffect(entry.modifier.effect),
				explanation: {
					...entry.modifier.explanation,
					params: { ...entry.modifier.explanation.params }
				}
			},
			...(entry.replacedByModifierId ? { replacedByModifierId: entry.replacedByModifierId } : {})
		}));
}

function compareIds(left: string, right: string): number {
	return left < right ? -1 : left > right ? 1 : 0;
}

function getNextLoanPaymentSnapshot(
	game: Pick<GameState, 'finance'>
): DailyReport['nextLoanPayment'] {
	return (
		game.finance.loans
			.filter((loan) => isOutstandingLoan(loan) && loan.nextPaymentDay !== null)
			.sort(
				(left, right) =>
					left.nextPaymentDay! - right.nextPaymentDay! ||
					left.openedOnDay - right.openedOnDay ||
					compareLoanById(left, right)
			)
			.map((loan) => ({
				loanId: loan.id,
				day: loan.nextPaymentDay!,
				amount: estimateNextLoanPayment(loan)
			}))[0] ?? null
	);
}

/**
 * Deterministic (jitter-free) staff-limit arithmetic shared by the daily
 * operation profile and the opening estimator's sales-capacity projection.
 */
function resolveStaffLimit(input: {
	staffCapacity: number;
	staffMorale: number;
	coverage: number;
	averageSkill: number;
	averageMorale: number;
	policy: Pick<CompanyPolicy, 'staffing' | 'service'>;
}): number {
	const staffing = STAFFING[input.policy.staffing];
	const service = SERVICE[input.policy.service];
	const staffingCoverageRatio = Math.max(0.22, input.coverage / 100);
	const skillMultiplier = 0.82 + input.averageSkill / 250;
	const moraleMultiplier = 0.82 + input.averageMorale / 260;

	return (
		input.staffCapacity *
		staffing.capacity *
		service.throughput *
		(0.72 + input.staffMorale / 220) *
		staffingCoverageRatio *
		skillMultiplier *
		moraleMultiplier
	);
}

/**
 * Planning-time sales capacity (units/day) for a store staffed per `summary`
 * under `policy`, at the jitter's expectation (no per-day rng draw). The
 * daily profile applies the same formula with a ±4% live jitter. The unfloored
 * limit multiplies the inventory capacity before the single floor, matching
 * the daily profile's arithmetic exactly.
 */
export function projectStoreSalesCapacity(input: {
	staffCapacity: number;
	staffMorale: number;
	coverage: number;
	averageSkill: number;
	averageMorale: number;
	policy: Pick<CompanyPolicy, 'staffing' | 'inventory' | 'service'>;
}): number {
	return Math.max(
		0,
		Math.floor(resolveStaffLimit(input) * INVENTORY[input.policy.inventory].capacity)
	);
}

function buildStoreOperationProfile(
	store: Store,
	game: GameState,
	rng: ReturnType<typeof createRngFromState>,
	policy: CompanyPolicy
): StoreOperationProfile {
	const marketing = MARKETING[policy.marketing];
	const staffingSummary = summarizeStoreStaffing(game, store);
	const staffLimit =
		resolveStaffLimit({
			staffCapacity: store.staffCapacity,
			staffMorale: store.staffMorale,
			coverage: staffingSummary.coverage,
			averageSkill: staffingSummary.averageSkill,
			averageMorale: staffingSummary.averageMorale,
			policy
		}) * randomBetween(rng, 0.96, 1.04);
	const managerPenalty = staffingSummary.shortage.manager > 0 ? 5 : 0;
	const generalPenalty = staffingSummary.shortage.general * 2;
	const assignedMoraleDelta = (staffingSummary.averageMorale - 60) / 18;
	// Bounded pull toward the assigned team's average morale replaces the old
	// unconditional -3 drift so a healthy roster stabilizes instead of sinking
	// to zero; with no assigned staff the summary falls back to the store's own
	// morale, making the pull zero and leaving only the policy/manager terms.
	// The ±4 bound must exceed the retained default-policy bonuses
	// (managerQuality/40 + (team−60)/18 ≈ +2.5 at team 80, mq 57) plus rounding
	// headroom, or a store above the team average nets +1/day and pins at 100.
	const assignedMoralePull = Math.max(
		-4,
		Math.min(4, (staffingSummary.averageMorale - store.staffMorale) / 4)
	);
	const staffMorale = clampScore(
		store.staffMorale +
			STAFFING[policy.staffing].morale +
			SERVICE[policy.service].morale +
			store.managerQuality / 40 -
			managerPenalty -
			generalPenalty +
			assignedMoraleDelta +
			assignedMoralePull -
			(staffLimit <= store.staffCapacity * 0.45 ? 2 : 0)
	);
	const reputation = clampScore(
		store.reputation +
			INVENTORY[policy.inventory].satisfaction +
			STAFFING[policy.staffing].satisfaction +
			SERVICE[policy.service].satisfaction +
			marketing.reputation -
			managerPenalty +
			(staffingSummary.coverage < 80 ? -2 : 1)
	);
	const marketPosition = clampScore(35 + store.localDemand / 5 + reputation / 3 + marketing.market);
	const operatingCosts = getStoreDailyOperatingCost(store.archetypeId, policy.marketing);

	return {
		store,
		staffLimit: Math.max(0, Math.floor(staffLimit)),
		salesCapacity: Math.max(0, Math.floor(staffLimit * INVENTORY[policy.inventory].capacity)),
		staffingCoverage: staffingSummary.coverage,
		staffingShortage: staffingSummary.shortage,
		staffMorale,
		reputation,
		marketPosition,
		operatingCosts,
		startingStockHealth: store.stockHealth,
		stockPressureThreshold: 25 * INVENTORY[policy.inventory].stockStress
	};
}

function accrueStaffXp(
	staff: GameState['staff'],
	storeReports: DailyStoreReport[],
	profileByStoreId: Map<string, StoreOperationProfile>
): GameState['staff'] {
	const utilizationByStoreId = new Map<string, number>();
	for (const report of storeReports) {
		// Utilization is measured against sales capacity, not the raw staff
		// limit: the inventory-policy multiplier (~2× under balanced) doubles
		// the ceiling a busy store can reach, so a store at half sales capacity
		// must not already earn maximum XP.
		const salesCapacity = profileByStoreId.get(report.storeId)?.salesCapacity ?? 0;
		const utilization = salesCapacity > 0 ? report.customersServed / salesCapacity : 0;
		utilizationByStoreId.set(report.storeId, utilization);
	}

	let changed = false;
	const next = staff.map((member) => {
		if (member.assignedStoreId === null || member.level >= MAX_STAFF_LEVEL) {
			return member;
		}
		const utilization = utilizationByStoreId.get(member.assignedStoreId);
		if (utilization === undefined) {
			return member;
		}
		const cap = getStaffXpForLevel(member.level);
		if (member.xp >= cap) {
			return member;
		}
		changed = true;
		return { ...member, xp: Math.min(cap, member.xp + getStaffDailyXp(utilization)) };
	});

	return changed ? next : staff;
}

function buildDailyStoreReport(
	profile: StoreOperationProfile,
	productReports: DailyProductReport[],
	replenishment: RetailReplenishmentContext | null,
	marketReports: readonly DailyMarketReport[]
): { store: Store; report: DailyStoreReport } {
	const revenue = productReports.reduce((total, report) => total + report.revenue, 0);
	const costOfGoods = productReports.reduce((total, report) => total + report.costOfGoods, 0);
	const importSpend = productReports.reduce((total, report) => total + report.importSpend, 0);
	const inventoryLossExpense = productReports.reduce(
		(total, report) => total + report.wasteValue + report.shrinkValue,
		0
	);
	const customersServed = productReports.reduce((total, report) => total + report.unitsSold, 0);
	const demandMissed = productReports.reduce((total, report) => total + report.demandMissed, 0);
	const weightedBrandQuality =
		customersServed > 0
			? productReports.reduce(
					(total, report) => total + report.unitsSold * getBrandDefinition(report.brandId).quality,
					0
				) / customersServed
			: null;
	const brandReputationAdjustment =
		weightedBrandQuality === null
			? 0
			: Math.max(-3, Math.min(3, Math.round((weightedBrandQuality - profile.reputation) / 10)));
	const endingReputation = clampScore(profile.reputation + brandReputationAdjustment);
	const stockHealth = calculateStockHealth(profile.store.products);
	const grossMargin = revenue - costOfGoods;
	const operatingCosts = profile.operatingCosts;
	const eligibleMarketShares = marketReports
		.filter(
			(market) =>
				market.cityId === profile.store.cityId &&
				profile.store.products.some((product) => product.productId === market.productId)
		)
		.map((market) => market.playerShare);
	const meanPlayerShare = eligibleMarketShares.length > 0 ? average(eligibleMarketShares) : null;
	const shareAdjustment =
		meanPlayerShare === null
			? 0
			: Math.max(-10, Math.min(10, Math.round((meanPlayerShare - 0.5) * 20)));
	const marketPosition = clampScore(profile.marketPosition + shareAdjustment);
	const updatedStore = {
		...profile.store,
		daysOpen: profile.store.daysOpen + 1,
		stockHealth,
		staffMorale: profile.staffMorale,
		reputation: endingReputation
	};
	const warnings = buildStoreWarnings(
		updatedStore,
		productReports,
		profile.startingStockHealth,
		profile.stockPressureThreshold,
		profile.salesCapacity,
		profile.staffingShortage,
		endingReputation
	);

	return {
		store: updatedStore,
		report: {
			storeId: profile.store.id,
			revenue,
			costOfGoods,
			grossMargin,
			operatingCosts,
			importSpend,
			inventoryLossExpense,
			netIncome: grossMargin - operatingCosts - inventoryLossExpense,
			customersServed,
			demandMissed,
			staffingCoverage: Math.round(profile.staffingCoverage),
			staffingShortage: profile.staffingShortage,
			stockHealth,
			staffMorale: profile.staffMorale,
			reputation: endingReputation,
			brandReputationAdjustment,
			marketPosition,
			productReports,
			warnings,
			replenishment
		}
	};
}

function buildStoreWarnings(
	store: Store,
	productReports: DailyProductReport[],
	startingStockHealth: number,
	stockPressureThreshold: number,
	salesCapacity: number,
	staffingShortage: StaffingRequirement,
	reputation: number
): StoreReportWarning[] {
	const warnings: StoreReportWarning[] = [];
	const customersServed = productReports.reduce((total, report) => total + report.unitsSold, 0);
	const demandMissed = productReports.reduce((total, report) => total + report.demandMissed, 0);

	if (
		store.stockHealth < stockPressureThreshold ||
		startingStockHealth < stockPressureThreshold ||
		productReports.some((report) => report.endingStock === 0)
	) {
		warnings.push({ code: 'stockPressure', storeId: store.id });
	}

	if (store.staffMorale < 30 || salesCapacity <= customersServed + 1) {
		warnings.push({ code: 'nearStaffCapacity', storeId: store.id });
	}

	if (staffingShortage.manager > 0) {
		warnings.push({ code: 'shortManager', storeId: store.id, count: staffingShortage.manager });
	}

	if (staffingShortage.general > 0) {
		warnings.push({ code: 'shortGeneral', storeId: store.id, count: staffingShortage.general });
	}

	if (demandMissed > customersServed * 0.2) {
		warnings.push({ code: 'missedProductDemand', storeId: store.id });
	}

	if (reputation < 35) {
		warnings.push({ code: 'reputationSlipping', storeId: store.id });
	}

	return warnings;
}

function buildScorecard(
	current: Scorecard,
	storeReports: DailyStoreReport[],
	netIncome: number
): Scorecard {
	const averageStore = averageStoreHealth(storeReports);

	return {
		profit: clampScore(current.profit * 0.7 + (netIncome > 0 ? 68 : 42) * 0.3 + netIncome / 450),
		customerSatisfaction: clampScore(
			current.customerSatisfaction * 0.55 +
				averageStore.reputation * 0.35 +
				(100 - averageStore.demandMissedRate) * 0.1
		),
		staffMorale: clampScore(current.staffMorale * 0.55 + averageStore.staffMorale * 0.45),
		marketPosition: clampScore(current.marketPosition * 0.5 + averageStore.marketPosition * 0.5)
	};
}

function averageStoreHealth(storeReports: DailyStoreReport[]): {
	reputation: number;
	staffMorale: number;
	marketPosition: number;
	demandMissedRate: number;
} {
	if (storeReports.length === 0) {
		return { reputation: 50, staffMorale: 50, marketPosition: 50, demandMissedRate: 0 };
	}

	const demand = storeReports.reduce(
		(total, report) => total + report.customersServed + report.demandMissed,
		0
	);

	return {
		reputation: average(storeReports.map((report) => report.reputation)),
		staffMorale: average(storeReports.map((report) => report.staffMorale)),
		marketPosition: average(storeReports.map((report) => report.marketPosition)),
		demandMissedRate:
			demand === 0
				? 0
				: (storeReports.reduce((total, report) => total + report.demandMissed, 0) / demand) * 100
	};
}

function collectWarnings(
	storeReports: DailyStoreReport[],
	cashAfter: number
): DailyReportWarning[] {
	const warnings: DailyReportWarning[] = storeReports.flatMap((report) => report.warnings);

	if (cashAfter < 5_000) {
		warnings.push({ code: 'cashReservesLow' });
	}

	return warnings;
}

function sum(reports: DailyStoreReport[], key: SummedStoreReportKey): number {
	return reports.reduce((total, report) => {
		return total + report[key];
	}, 0);
}

function average(values: number[]): number {
	return values.reduce((total, value) => total + value, 0) / values.length;
}

function applyPolicyPricingToStores(
	stores: Store[],
	effectivePolicyByStoreId: EffectivePolicyByStoreId
): Store[] {
	return stores.map((store) => {
		const priceMultiplier = PRICING[effectivePolicyByStoreId.get(store.id)!.pricing].price;
		return {
			...store,
			products: store.products.map((product) => ({
				...product,
				lots: product.lots.map((lot) => ({ ...lot })),
				sellingPrice: product.sellingPrice * priceMultiplier
			}))
		};
	});
}

function restoreProductSettings(soldStores: Store[], originalStores: Store[]): Store[] {
	const originalProductsByStoreId = new Map(
		originalStores.map((store) => [
			store.id,
			new Map(store.products.map((product) => [product.productId, product]))
		])
	);

	return soldStores.map((store) => {
		const products = store.products.map((product) => {
			const originalProduct = originalProductsByStoreId.get(store.id)?.get(product.productId);

			return originalProduct
				? {
						...originalProduct,
						lots: product.lots.map((lot) => ({ ...lot }))
					}
				: {
						...product,
						lots: product.lots.map((lot) => ({ ...lot }))
					};
		});

		return {
			...store,
			products,
			stockHealth: calculateStockHealth(products)
		};
	});
}

function mergeProductReportMaps(
	left: Map<string, DailyProductReport[]>,
	right: Map<string, DailyProductReport[]>
): Map<string, DailyProductReport[]> {
	const merged = new Map(left);

	for (const [storeId, reports] of right.entries()) {
		merged.set(storeId, [...(merged.get(storeId) ?? []), ...reports]);
	}

	return merged;
}

function mergeProductAgingMaps(
	left: Map<string, Map<ProductId, ProductInventoryAgingResult>>,
	right: Map<string, Map<ProductId, ProductInventoryAgingResult>>
): Map<string, Map<ProductId, ProductInventoryAgingResult>> {
	const merged = new Map(left);

	for (const [storeId, evidence] of right.entries()) {
		merged.set(storeId, new Map([...(merged.get(storeId) ?? new Map()), ...evidence]));
	}

	return merged;
}

function getStoreProductReports(
	store: Store,
	productReports: Map<string, DailyProductReport[]>,
	productAging: Map<string, Map<ProductId, ProductInventoryAgingResult>>,
	day: number
): DailyProductReport[] {
	const reports = productReports.get(store.id) ?? [];

	return store.products.map((product) => {
		const existing = reports.find((report) => report.productId === product.productId);

		if (existing) {
			return existing;
		}

		const productDefinition = getProductDefinition(product.productId);
		if (!productDefinition) {
			return {
				productId: product.productId,
				brandId: product.brandId,
				name: product.productId,
				unitsSold: 0,
				demandMissed: 0,
				revenue: 0,
				costOfGoods: 0,
				grossMargin: 0,
				endingStock: getStoreProductStock(product),
				warehouseUnits: 0,
				warehouseValue: 0,
				importedUnits: 0,
				importCost: 0,
				importSpend: 0,
				wasteUnits: 0,
				wasteValue: 0,
				shrinkUnits: 0,
				shrinkValue: 0,
				stockoutLostDemand: 0,
				averageAgeDays: null,
				oldestSellableAgeDays: null,
				trendMultiplier: 1,
				obsolescenceMultiplier: 1,
				baseSellingPrice: product.sellingPrice,
				effectiveSellingPrice: product.sellingPrice,
				markdownAmount: 0
			};
		}

		const aging = productAging.get(store.id)?.get(product.productId);
		const marketDynamics = resolveProductMarketDynamics({
			product,
			definition: productDefinition,
			day
		});
		const effectiveSellingPrice = product.sellingPrice * marketDynamics.markdownMultiplier;
		const brandEconomics = resolveBrandEconomics(productDefinition, product.brandId);

		return {
			productId: product.productId,
			brandId: product.brandId,
			name: productDefinition.name,
			unitsSold: 0,
			demandMissed: 0,
			revenue: 0,
			costOfGoods: 0,
			grossMargin: 0,
			endingStock: getStoreProductStock(product),
			warehouseUnits: 0,
			warehouseValue: 0,
			importedUnits: 0,
			importCost: brandEconomics.unitCost,
			importSpend: 0,
			wasteUnits: aging?.wasteUnits ?? 0,
			wasteValue: aging?.wasteValue ?? 0,
			shrinkUnits: aging?.shrinkUnits ?? 0,
			shrinkValue: aging?.shrinkValue ?? 0,
			stockoutLostDemand: 0,
			averageAgeDays: aging?.averageAgeDays ?? null,
			oldestSellableAgeDays: aging?.oldestSellableAgeDays ?? null,
			trendMultiplier: marketDynamics.trendMultiplier,
			obsolescenceMultiplier: marketDynamics.obsolescenceMultiplier,
			baseSellingPrice: product.sellingPrice,
			effectiveSellingPrice,
			markdownAmount: 0
		};
	});
}

function mergeProductionReplenishmentReport(
	productionReport: DailyProductionReport,
	productReports: Map<string, DailyProductReport[]>,
	storeReplenishmentContexts: ReadonlyMap<string, RetailReplenishmentContext | null>
): DailyProductionReport {
	const reports = [...productReports.entries()].flatMap(([storeId, storeReports]) =>
		storeReports.map((report) => ({
			report,
			replenishment: storeReplenishmentContexts.get(storeId) ?? null
		}))
	);
	const warehousePulls = reports
		.filter(({ report }) => report.warehouseUnits > 0)
		.flatMap(({ report, replenishment }): DailyMaterialMovement[] => {
			const materialId = getProductDefinition(report.productId)?.productionMaterialId;

			return materialId
				? [
						{
							cityId: getRetailReplenishmentMovementCityId(replenishment, 'warehouse pull'),
							materialId,
							quantity: report.warehouseUnits,
							value: report.warehouseValue,
							source: 'warehouse'
						}
					]
				: [];
		});
	const shopImports = reports
		.filter(({ report }) => report.importedUnits > 0)
		.flatMap(({ report, replenishment }): DailyMaterialMovement[] => {
			const materialId = getProductDefinition(report.productId)?.productionMaterialId;

			return materialId
				? [
						{
							cityId: getRetailReplenishmentMovementCityId(replenishment, 'shop import'),
							materialId,
							quantity: report.importedUnits,
							value: report.importSpend,
							source: 'import'
						}
					]
				: [];
		});

	return {
		...productionReport,
		warehousePulls: [...productionReport.warehousePulls, ...warehousePulls],
		shopImports
	};
}

function getRetailReplenishmentMovementCityId(
	context: RetailReplenishmentContext | null,
	movement: 'warehouse pull' | 'shop import'
): WorldCityId {
	if (!context) {
		throw new Error(`Retail ${movement} is missing replenishment context`);
	}

	const cityId =
		movement === 'warehouse pull' ? context.resolvedSupplyCityId : context.retailCityId;
	if (!cityId) {
		throw new Error(`Retail ${movement} is missing its required city attribution`);
	}

	return cityId;
}
