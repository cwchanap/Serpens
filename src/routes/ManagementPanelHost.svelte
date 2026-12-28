<script lang="ts">
	import ActiveModifiers from '$lib/components/game/ActiveModifiers.svelte';
	import DailyResultSummary from '$lib/components/game/DailyResultSummary.svelte';
	import DecisionQueue from '$lib/components/game/DecisionQueue.svelte';
	import FinancePanel from '$lib/components/game/FinancePanel.svelte';
	import GameDrawer from '$lib/components/game/GameDrawer.svelte';
	import GameModal from '$lib/components/game/GameModal.svelte';
	import GameTray from '$lib/components/game/GameTray.svelte';
	import LogisticsPanel from '$lib/components/game/LogisticsPanel.svelte';
	import ManagerDelegationPanel from '$lib/components/game/ManagerDelegationPanel.svelte';
	import PolicyPanel from '$lib/components/game/PolicyPanel.svelte';
	import ProductChainsPanel from '$lib/components/game/ProductChainsPanel.svelte';
	import ReportsPanel from '$lib/components/game/ReportsPanel.svelte';
	import RetailSupplySources from '$lib/components/game/RetailSupplySources.svelte';
	import SandboxProgression from '$lib/components/game/SandboxProgression.svelte';
	import Scorecard from '$lib/components/game/Scorecard.svelte';
	import StaffPanel from '$lib/components/game/StaffPanel.svelte';
	import StoreOverview from '$lib/components/game/StoreOverview.svelte';
	import SupplyAdvisor from '$lib/components/game/SupplyAdvisor.svelte';
	import { buildRetailCitySupplyViews } from '$lib/components/game/retailSupplySources';
	import { buildLogisticsPanelView } from '$lib/components/game/logisticsPanel';
	import type { GameShellTab, GameShellVariant } from '$lib/components/game/gameShell';
	import { getFinanceMetrics } from '$lib/game/financeMetrics';
	import { isGameRouteCommitted, type GameRouteCommitResult } from '$lib/game/commandResult';
	import { GAME_DESTINATION_TABLE, type GameTabId } from '$lib/game/navigation';
	import { summarizeReports, buildDailyResultView } from '$lib/game/reports';
	import type { ManualTransferInput } from '$lib/game/interCityLogistics';
	import type { FinanceMetrics } from '$lib/game/financeMetrics';
	import type { LogisticsPanelView } from '$lib/components/game/logisticsPanel';
	import type {
		CompanyPolicy,
		GameState,
		LoanTermDays,
		ManagerDelegation,
		PolicyOverrideScope
	} from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import type { MutationAvailability } from './gameRouteController';
	import type { ManagementUi, ManagementUiCommands } from './managementUi.svelte';
	import type { SupplyPlannerUi } from './supplyPlannerUi.svelte';

	interface Props {
		/** Navigation owner: open destination/tab and the panel-scoped focus atoms. */
		ui: ManagementUi;
		/** Supply advisor owner (lazy plan context and handoff actions). */
		planner: SupplyPlannerUi;
		/** Live game; null before the company is founded. */
		game: GameState | null;
		/** Starter preview rendered as the panel surface before a company exists. */
		fallback: GameState;
		mode: 'sandbox' | 'scenario';
		i18n: I18nBundle;
		availability: MutationAvailability;
		disabledReason: string | null;
		commands: ManagementUiCommands;
		/** Notified with the removed route id, but only after a committed removal. */
		onRouteRemoved: (routeId: string) => void;
	}

	let {
		ui,
		planner,
		game,
		fallback,
		mode,
		i18n,
		availability,
		disabledReason,
		commands,
		onRouteRemoved
	}: Props = $props();

	const destination = $derived(ui.activeDestination);
	const tab = $derived(ui.activeTab);
	const shell = $derived(destination ? GAME_DESTINATION_TABLE[destination].shell : null);
	const title = $derived(destination ? i18n.labels.destination(destination) : '');
	const closeLabel = $derived(i18n.t('route.controlTower.closePanel', { panel: title }));
	// Panels open even before a store is founded; the starter preview stands in
	// for the game and the command handlers below no-op until a game exists.
	const panelGame = $derived(game ?? fallback);
	const summary = $derived(summarizeReports(panelGame.reports));
	const dailyResultView = $derived(buildDailyResultView(panelGame.reports));
	const currentCash = $derived(game !== null ? game.cash : null);
	const sandboxProgressionGame = $derived(mode === 'sandbox' ? game : null);
	const retailSupplyDisabled = $derived(game === null || !availability.setRetailSupplySource);
	// Expensive panel projections are gated on their own tab being active.
	const storesTabActive = $derived(destination === 'stores' && tab === 'stores');
	const financeMetrics = $derived(
		destination === 'money' && tab === 'finance' ? getFinanceMetrics(panelGame) : null
	);
	const logisticsView = $derived(
		destination === 'supply' && tab === 'routes' ? buildLogisticsPanelView(panelGame, i18n) : null
	);
	const retailSupplyViews = $derived(
		storesTabActive ? buildRetailCitySupplyViews(panelGame, i18n) : null
	);

	let reportDays = $state(14);

	const shelfTabs = $derived.by<GameShellTab[]>(() => {
		const tabEntry = (id: GameTabId, icon: GameShellTab['icon']): GameShellTab => ({
			id,
			label: i18n.labels.tab(id),
			icon
		});
		switch (destination) {
			case 'stores':
				return [tabEntry('stores', 'stores'), tabEntry('rules', 'rule-pricing')];
			case 'staff':
				return [tabEntry('staff', 'people')];
			case 'supply':
				return [
					tabEntry('chains', 'box'),
					tabEntry('routes', 'truck'),
					tabEntry('advisor', 'globe')
				];
			case 'money':
				return [
					tabEntry('daily', 'sun'),
					tabEntry('reports', 'chart'),
					tabEntry('finance', 'bank')
				];
			default:
				return [];
		}
	});
	// Every moved panel body is old content until its redesign ticket lands.
	const variant: GameShellVariant = 'wide';

	// Removing the keyed tab body can drop focus on <body>; move it to the
	// active tab button (or the shell itself) when that happens.
	$effect(() => {
		void destination;
		void tab;
		const activeShell = document.querySelector<HTMLElement>(
			'[data-shell="drawer"], [data-shell="tray"], [data-shell="modal"]'
		);
		if (!activeShell) return;
		const active = document.activeElement;
		if (active instanceof HTMLElement && active !== document.body && activeShell.contains(active)) {
			return;
		}
		if (active instanceof HTMLElement && active !== document.body && active !== activeShell) {
			return;
		}
		const tabButton = tab
			? activeShell.querySelector<HTMLElement>(`.game-shell-tab[data-tab-id="${tab}"]`)
			: null;
		(tabButton ?? activeShell).focus({ preventScroll: true });
	});

	function selectTab(tabId: string): void {
		if (!destination || ui.activeTab === tabId) return;
		ui.openEntry({ destination, tab: tabId as GameTabId });
	}

	function requireFinanceMetrics(): FinanceMetrics {
		if (financeMetrics === null) {
			throw new Error('ManagementPanelHost invariant: financeMetrics required for finance tab');
		}
		return financeMetrics;
	}

	function requireLogisticsView(): LogisticsPanelView {
		if (logisticsView === null) {
			throw new Error('ManagementPanelHost invariant: logisticsView required for routes tab');
		}
		return logisticsView;
	}

	function changePolicy(patch: Partial<CompanyPolicy>): void {
		if (game === null || !availability.updatePolicy) return;
		void commands.updatePolicy(patch);
	}

	function setPolicyOverride(scope: PolicyOverrideScope, patch: Partial<CompanyPolicy>): void {
		if (game === null || !availability.scopedPolicy) return;
		void commands.setPolicyOverride(scope, patch);
	}

	function clearPolicyOverrideField(scope: PolicyOverrideScope, field: keyof CompanyPolicy): void {
		if (game === null || !availability.scopedPolicy) return;
		void commands.clearPolicyOverrideField(scope, field);
	}

	function resetPolicyOverrideScope(scope: PolicyOverrideScope): void {
		if (game === null || !availability.scopedPolicy) return;
		void commands.resetPolicyOverrideScope(scope);
	}

	function setManagerDelegation(delegation: ManagerDelegation): void {
		if (game === null || !availability.delegation) return;
		void commands.setManagerDelegation(delegation);
	}

	function removeManagerDelegation(managerId: string): void {
		if (game === null || !availability.delegation) return;
		void commands.removeManagerDelegation(managerId);
	}

	function hireStaff(candidateId: string): void {
		if (game === null || !availability.hireStaff) return;
		void commands.hireStaff(candidateId);
	}

	function assignStaff(staffId: string, storeId: string): void {
		if (game === null || !availability.assignStaff) return;
		void commands.assignStaff(staffId, storeId);
	}

	function unassignStaff(staffId: string): void {
		if (game === null || !availability.unassignStaff) return;
		void commands.unassignStaff(staffId);
	}

	function releaseStaff(staffId: string): void {
		if (game === null || !availability.releaseStaff) return;
		void commands.releaseStaff(staffId);
	}

	function promoteStaff(staffId: string): void {
		if (game === null || !availability.promoteStaff) return;
		void commands.promoteStaff(staffId);
	}

	function setRetailSupplySource(retailCityId: string, supplyCityId: string | null): void {
		if (game === null || !availability.setRetailSupplySource) return;
		void commands.setRetailSupplySource(retailCityId, supplyCityId);
	}

	function chooseDecision(decisionId: string, optionId: string): void {
		if (game === null || !availability.resolveDecision) return;
		void commands.resolveDecision(decisionId, optionId);
	}

	function borrow(amount: number, termDays: LoanTermDays): Promise<GameRouteCommitResult> {
		if (game === null || !availability.borrow) return Promise.resolve({ status: 'unavailable' });
		return commands.borrowWorkingCapital(amount, termDays);
	}

	function repay(loanId: string, amount: number): Promise<GameRouteCommitResult> {
		if (game === null || !availability.repayLoan) return Promise.resolve({ status: 'unavailable' });
		return commands.repayFinanceLoan(loanId, amount);
	}

	function payoff(loanId: string): Promise<GameRouteCommitResult> {
		if (game === null || !availability.payOffLoan)
			return Promise.resolve({ status: 'unavailable' });
		return commands.payOffFinanceLoan(loanId);
	}

	function refinance(loanId: string, termDays: LoanTermDays): Promise<GameRouteCommitResult> {
		if (game === null || !availability.refinanceLoan)
			return Promise.resolve({ status: 'unavailable' });
		return commands.refinanceFinanceLoan(loanId, termDays);
	}

	function dispatchManualTransfer(input: ManualTransferInput): Promise<GameRouteCommitResult> {
		if (game === null || !availability.manageLogistics)
			return Promise.resolve({ status: 'unavailable' });
		return commands.dispatchManualTransfer(input);
	}

	function createRecurringRoute(
		input: Parameters<ManagementUiCommands['createRecurringRoute']>[0]
	): Promise<GameRouteCommitResult> {
		if (game === null || !availability.createRecurringRoute)
			return Promise.resolve({ status: 'unavailable' });
		return commands.createRecurringRoute(input);
	}

	function updateRecurringRoute(
		routeId: string,
		input: Parameters<ManagementUiCommands['updateRecurringRoute']>[1]
	): Promise<GameRouteCommitResult> {
		if (game === null || !availability.updateRecurringRoute)
			return Promise.resolve({ status: 'unavailable' });
		return commands.updateRecurringRoute(routeId, input);
	}

	function pauseRecurringRoute(routeId: string): Promise<GameRouteCommitResult> {
		if (game === null || !availability.pauseRecurringRoute)
			return Promise.resolve({ status: 'unavailable' });
		return commands.pauseRecurringRoute(routeId);
	}

	function resumeRecurringRoute(routeId: string): Promise<GameRouteCommitResult> {
		if (game === null || !availability.resumeRecurringRoute)
			return Promise.resolve({ status: 'unavailable' });
		return commands.resumeRecurringRoute(routeId);
	}

	function reprioritizeRecurringRoute(
		routeId: string,
		priority: number
	): Promise<GameRouteCommitResult> {
		if (game === null || !availability.manageLogistics)
			return Promise.resolve({ status: 'unavailable' });
		return commands.reprioritizeRecurringRoute(routeId, priority);
	}

	async function removeRecurringRoute(routeId: string): Promise<GameRouteCommitResult> {
		if (game === null || !availability.manageLogistics) {
			return { status: 'unavailable' };
		}
		const result = await commands.removeRecurringRoute(routeId);
		// Only a committed removal dismisses the owner's focus and the route's
		// map selection — rejected/unavailable results change neither.
		if (isGameRouteCommitted(result)) {
			ui.acceptRouteRemoved(routeId);
			onRouteRemoved(routeId);
		}
		return result;
	}
</script>

{#snippet panelBody()}
	{#key `${destination}:${tab}`}
		{#if destination === 'stores'}
			{#if tab === 'rules'}
				<PolicyPanel
					{i18n}
					game={panelGame}
					onChange={changePolicy}
					onSetPolicyOverride={setPolicyOverride}
					onClearPolicyOverrideField={clearPolicyOverrideField}
					onResetPolicyOverrideScope={resetPolicyOverrideScope}
					canUpdate={availability.updatePolicy}
					canUpdateScoped={availability.scopedPolicy}
					{disabledReason}
				/>
			{:else}
				<div class="stores-surfaces">
					<RetailSupplySources
						retailCities={retailSupplyViews ?? []}
						disabled={retailSupplyDisabled}
						focusedRetailCityId={ui.focusedRetailSupplyCityId}
						onChange={setRetailSupplySource}
					/>
					<StoreOverview
						{i18n}
						stores={panelGame.stores}
						staff={panelGame.staff}
						latestReports={summary.latest?.storeReports ?? []}
					/>
				</div>
			{/if}
		{:else if destination === 'staff'}
			<div class="staff-surfaces sheet paper">
				<StaffPanel
					compact
					{i18n}
					stores={panelGame.stores}
					staff={panelGame.staff}
					hiringCandidates={panelGame.hiringCandidates}
					cash={panelGame.cash}
					onHire={hireStaff}
					onAssign={assignStaff}
					onUnassign={unassignStaff}
					onRelease={releaseStaff}
					onPromote={promoteStaff}
					canHire={availability.hireStaff}
					canAssign={availability.assignStaff}
					canUnassign={availability.unassignStaff}
					canRelease={availability.releaseStaff}
					canPromote={availability.promoteStaff}
					{disabledReason}
				/>
				<PolicyPanel
					compact
					{i18n}
					game={panelGame}
					onChange={changePolicy}
					onSetPolicyOverride={setPolicyOverride}
					onClearPolicyOverrideField={clearPolicyOverrideField}
					onResetPolicyOverrideScope={resetPolicyOverrideScope}
					canUpdate={availability.updatePolicy}
					canUpdateScoped={availability.scopedPolicy}
					{disabledReason}
				/>
				<details>
					<summary>{i18n.t('managerDelegationPanel.title')}</summary>
					<ManagerDelegationPanel
						{i18n}
						game={panelGame}
						onChange={setManagerDelegation}
						onRemove={removeManagerDelegation}
						canUpdate={availability.delegation}
						{disabledReason}
					/>
				</details>
			</div>
		{:else if destination === 'supply'}
			{#if tab === 'routes'}
				<div class="sheet paper">
					<LogisticsPanel
						game={panelGame}
						view={requireLogisticsView()}
						availability={{
							sandboxActions: availability.manageLogistics,
							createRoute: availability.createRecurringRoute,
							updateRoute: availability.updateRecurringRoute,
							pauseResumeRoute:
								availability.pauseRecurringRoute || availability.resumeRecurringRoute
						}}
						focusedRouteId={ui.focusedLogisticsRouteId}
						routePreset={ui.logisticsRoutePreset}
						{disabledReason}
						{i18n}
						onDispatchManualTransfer={dispatchManualTransfer}
						onCreateRecurringRoute={createRecurringRoute}
						onUpdateRecurringRoute={updateRecurringRoute}
						onPauseRecurringRoute={pauseRecurringRoute}
						onResumeRecurringRoute={resumeRecurringRoute}
						onReprioritizeRecurringRoute={reprioritizeRecurringRoute}
						onRemoveRecurringRoute={removeRecurringRoute}
					/>
				</div>
			{:else if tab === 'advisor'}
				<SupplyAdvisor
					result={planner.result}
					productIds={planner.productIds}
					selectedProductId={planner.effectiveProductId}
					horizonDays={planner.context.horizonDays}
					{i18n}
					onSelectProduct={planner.selectProduct}
					onSelectHorizon={planner.selectHorizon}
					onAction={planner.handleAction}
				/>
			{:else}
				<div class="sheet paper">
					<ProductChainsPanel
						{i18n}
						game={panelGame}
						onPlanProduct={planner.planProduct}
						plannerProductIds={planner.productIds}
					/>
				</div>
			{/if}
		{:else if destination === 'money'}
			{#if tab === 'reports'}
				<div class="reports-tab sheet paper">
					<div class="report-windows" role="group" aria-label={i18n.t('reportsPanel.chart.window')}>
						{#each [7, 14, 30] as days (days)}
							<button
								type="button"
								aria-pressed={reportDays === days}
								aria-label={i18n.t('reportsPanel.shortDays', { days })}
								onclick={() => (reportDays = days)}
								>{i18n.t('reportsPanel.shortDays', { days })}</button
							>
						{/each}
					</div>
					<ReportsPanel
						{i18n}
						{summary}
						game={panelGame}
						stores={panelGame.stores}
						chartDays={reportDays}
					/>
				</div>
			{:else if tab === 'finance'}
				<div class="sheet paper" data-focused-finance-loan={ui.focusedFinanceLoanId ?? undefined}>
					<FinancePanel
						game={panelGame}
						metrics={requireFinanceMetrics()}
						{i18n}
						focusedLoanId={ui.focusedFinanceLoanId}
						mutationPending={availability.pending}
						onBorrow={borrow}
						onRepay={repay}
						onPayoff={payoff}
						onRefinance={refinance}
					/>
				</div>
			{:else}
				<div class="dashboard-surfaces">
					<DailyResultSummary
						{i18n}
						view={dailyResultView}
						{currentCash}
						onOpenReports={() => ui.openEntry({ destination: 'money', tab: 'reports' })}
						onOpenFinance={() => ui.openEntry({ destination: 'money', tab: 'finance' })}
					/>
					<Scorecard
						{i18n}
						scorecard={panelGame.scorecard}
						lastReport={panelGame.reports.at(-1) ?? null}
					/>
				</div>
			{/if}
		{:else if destination === 'events'}
			<div class="decisions-surfaces">
				<DecisionQueue
					{i18n}
					game={panelGame}
					decisions={panelGame.decisions}
					onResolve={chooseDecision}
					canResolve={availability.resolveDecision}
					{disabledReason}
				/>
				<ActiveModifiers
					{i18n}
					day={panelGame.day}
					modifiers={panelGame.events.activeModifiers}
					routes={panelGame.logistics.recurringRoutes}
					competitors={panelGame.competitors}
				/>
			</div>
		{:else if destination === 'goals'}
			{#if sandboxProgressionGame}
				<SandboxProgression game={sandboxProgressionGame} {i18n} />
			{/if}
		{/if}
	{/key}
{/snippet}

{#if destination && shell}
	{#if shell === 'drawer'}
		<GameDrawer
			{title}
			{closeLabel}
			onClose={() => ui.close()}
			tabs={shelfTabs}
			activeTab={tab ?? undefined}
			tabsLabel={title}
			onSelectTab={selectTab}
			{variant}
		>
			{@render panelBody()}
		</GameDrawer>
	{:else if shell === 'tray'}
		<GameTray
			{title}
			{closeLabel}
			onClose={() => ui.close()}
			tabs={shelfTabs}
			activeTab={tab ?? undefined}
			tabsLabel={title}
			onSelectTab={selectTab}
			{variant}
		>
			{@render panelBody()}
		</GameTray>
	{:else}
		<GameModal {title} {closeLabel} onClose={() => ui.close()} {variant}>
			{@render panelBody()}
		</GameModal>
	{/if}
{/if}

<style>
	/* Panels without their own paper sit on this sheet: their ink is unreadable on wood. */
	.sheet {
		padding: 0.75rem;
	}
	.reports-tab {
		display: grid;
		gap: 0.75rem;
	}
	.report-windows {
		display: flex;
	}
	.report-windows button {
		padding: 9px 12px;
		border: 1px solid var(--brass-500);
		background: var(--paper-50);
		color: var(--ink-700);
		font: 700 12.5px var(--font-mono);
	}
	.report-windows button + button {
		border-left: 0;
	}
	.report-windows button[aria-pressed='true'] {
		background: var(--paper-300);
	}
	.decisions-surfaces,
	.stores-surfaces {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-items: start;
		gap: 1rem;
	}
	.staff-surfaces,
	.dashboard-surfaces {
		display: grid;
		gap: 1rem;
	}
	@container shell (max-width: 980px) {
		.decisions-surfaces,
		.stores-surfaces {
			grid-template-columns: 1fr;
		}
	}
</style>
