import {
	getDefaultGameTab,
	resolveDestinationEntry,
	type DestinationEntry,
	type DestinationOpenContext,
	type GameDestinationId,
	type GameTabId
} from '$lib/game/navigation';
import type { RecurringRouteInput } from '$lib/game/interCityLogistics';
import type { WorldCityId } from '$lib/game/types';
import type { GameRouteController } from './gameRouteController';

/** Panel-workflow command port: the controller mutations the panels drive. */
export type ManagementUiCommands = Pick<
	GameRouteController,
	| 'updatePolicy'
	| 'setPolicyOverride'
	| 'clearPolicyOverrideField'
	| 'resetPolicyOverrideScope'
	| 'setManagerDelegation'
	| 'removeManagerDelegation'
	| 'resolveDecision'
	| 'hireStaff'
	| 'assignStaff'
	| 'unassignStaff'
	| 'releaseStaff'
	| 'promoteStaff'
	| 'setRetailSupplySource'
	| 'borrowWorkingCapital'
	| 'repayFinanceLoan'
	| 'payOffFinanceLoan'
	| 'refinanceFinanceLoan'
	| 'dispatchManualTransfer'
	| 'createRecurringRoute'
	| 'updateRecurringRoute'
	| 'pauseRecurringRoute'
	| 'resumeRecurringRoute'
	| 'reprioritizeRecurringRoute'
	| 'removeRecurringRoute'
>;

/** Destinations the management owner holds (build/menu have their own owners). */
export type ManagedDestinationId = Extract<
	GameDestinationId,
	'stores' | 'staff' | 'supply' | 'money' | 'goals' | 'events'
>;

const MANAGED_DESTINATIONS: ReadonlySet<GameDestinationId> = new Set<ManagedDestinationId>([
	'stores',
	'staff',
	'supply',
	'money',
	'goals',
	'events'
]);

interface ManagementUiOptions {
	getOpenContext(): DestinationOpenContext;
	/** Page close-the-others helper: clears selection/placement/competing surfaces before a panel opens. */
	onOpen(): void;
}

/**
 * Per-page management navigation owner: the open destination and tab for
 * Stores, Staff, Supply, Money, Goals and Events, plus the panel-scoped focus
 * atoms (logistics route/preset, retail supply city, finance loan). `hide()`
 * parks the panel while another shell owns the screen and keeps every focus
 * atom; `close()` is the user's explicit dismissal and clears the logistics and
 * supply focus while the finance loan focus survives until an explicit
 * `clearFinanceFocus()`. Holds no game state and issues no commands.
 */
export function createManagementUi(options: ManagementUiOptions) {
	let activeDestination = $state<ManagedDestinationId | null>(null);
	let activeTab = $state<GameTabId | null>(null);
	// Counts opens, so a panel can tell a repeated open of its tab from no change.
	let openCount = $state(0);
	let focusedFinanceLoanId = $state<string | null>(null);
	let focusedLogisticsRouteId = $state<string | null>(null);
	// Replaced wholesale by handoffs, never mutated in place — raw keeps the
	// caller's reference intact for the panel form.
	let logisticsRoutePreset = $state.raw<RecurringRouteInput | null>(null);
	let focusedRetailSupplyCityId = $state<WorldCityId | null>(null);

	function openEntry(entry: DestinationEntry): void {
		if (!MANAGED_DESTINATIONS.has(entry.destination)) return;
		options.onOpen();
		const destination = entry.destination as ManagedDestinationId;
		const tab = entry.tab ?? getDefaultGameTab(destination);
		const logisticsRoutesOpen = destination === 'supply' && tab === 'routes';
		if (!logisticsRoutesOpen) {
			focusedLogisticsRouteId = null;
			logisticsRoutePreset = null;
		}
		if (destination !== 'stores') {
			focusedRetailSupplyCityId = null;
		}
		activeDestination = destination;
		activeTab = tab;
		openCount += 1;
	}

	function openDestination(destination: GameDestinationId, tab?: GameTabId | null): void {
		if (!MANAGED_DESTINATIONS.has(destination)) return;
		let entry: DestinationEntry;
		if (destination === 'goals' && tab === undefined) {
			entry = resolveDestinationEntry('goals', options.getOpenContext());
		} else if (destination === 'goals') {
			entry = { destination, tab: tab ?? null };
		} else {
			entry = { destination, tab: tab ?? getDefaultGameTab(destination) };
		}
		openEntry(entry);
	}

	function openLogistics(
		routeId: string | null = null,
		preset: RecurringRouteInput | null = null
	): void {
		openEntry({ destination: 'supply', tab: 'routes' });
		// Handoff opens intentionally reset the focus/preset, even to null.
		focusedLogisticsRouteId = routeId;
		logisticsRoutePreset = preset;
	}

	function openStores(retailCityId: WorldCityId): void {
		openEntry({ destination: 'stores', tab: 'stores' });
		focusedRetailSupplyCityId = retailCityId;
	}

	function hide(): void {
		activeDestination = null;
		activeTab = null;
	}

	function close(): void {
		activeDestination = null;
		activeTab = null;
		focusedLogisticsRouteId = null;
		logisticsRoutePreset = null;
		focusedRetailSupplyCityId = null;
	}

	return {
		get activeDestination() {
			return activeDestination;
		},
		get activeTab() {
			return activeTab;
		},
		get openCount() {
			return openCount;
		},
		get focusedFinanceLoanId() {
			return focusedFinanceLoanId;
		},
		get focusedLogisticsRouteId() {
			return focusedLogisticsRouteId;
		},
		get logisticsRoutePreset() {
			return logisticsRoutePreset;
		},
		get focusedRetailSupplyCityId() {
			return focusedRetailSupplyCityId;
		},
		isEntryActive(entry: DestinationEntry): boolean {
			return activeDestination === entry.destination && activeTab === entry.tab;
		},
		isAdvisorTabActive(): boolean {
			return activeDestination === 'supply' && activeTab === 'advisor';
		},
		openEntry,
		openDestination,
		openLogistics,
		openStores,
		hide,
		close,
		clearLogisticsFocus(): void {
			focusedLogisticsRouteId = null;
		},
		clearLogisticsPreset(): void {
			logisticsRoutePreset = null;
		},
		clearRetailSupplyFocus(): void {
			focusedRetailSupplyCityId = null;
		},
		focusFinance(loanId: string): void {
			focusedFinanceLoanId = loanId;
		},
		clearFinanceFocus(): void {
			focusedFinanceLoanId = null;
		},
		acceptRouteRemoved(routeId: string): void {
			if (focusedLogisticsRouteId === routeId) {
				focusedLogisticsRouteId = null;
			}
		}
	};
}

export type ManagementUi = ReturnType<typeof createManagementUi>;
