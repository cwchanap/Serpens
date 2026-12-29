<script lang="ts">
	import ActiveModifiers from '$lib/components/game/ActiveModifiers.svelte';
	import DecisionQueue from '$lib/components/game/DecisionQueue.svelte';
	import GameDrawer from '$lib/components/game/GameDrawer.svelte';
	import GameModal from '$lib/components/game/GameModal.svelte';
	import GameTray from '$lib/components/game/GameTray.svelte';
	import HudIcon from '$lib/components/game/HudIcon.svelte';
	import LogisticsPanel from '$lib/components/game/LogisticsPanel.svelte';
	import ManagersPanel from '$lib/components/game/ManagersPanel.svelte';
	import MoneyDetails from '$lib/components/game/money/MoneyDetails.svelte';
	import MoneyLedger from '$lib/components/game/money/MoneyLedger.svelte';
	import type { CashFlowWindow } from '$lib/components/game/money/moneyLedger';
	import ProductChainsPanel from '$lib/components/game/ProductChainsPanel.svelte';
	import SandboxProgression from '$lib/components/game/SandboxProgression.svelte';
	import StaffTeamPanel from '$lib/components/game/StaffTeamPanel.svelte';
	import StoresList from '$lib/components/game/StoresList.svelte';
	import SupplyAdvisor from '$lib/components/game/SupplyAdvisor.svelte';
	import { buildLogisticsPanelView } from '$lib/components/game/logisticsPanel';
	import type { GameShellTab, GameShellVariant } from '$lib/components/game/gameShell';
	import {
		getFinanceMetrics,
		type FinanceMetrics,
		type LoanAction
	} from '$lib/game/financeMetrics';
	import { isGameRouteCommitted, type GameRouteCommitResult } from '$lib/game/commandResult';
	import { GAME_DESTINATION_TABLE, type GameTabId } from '$lib/game/navigation';
	import { summarizeReports } from '$lib/game/reports';
	import type { ManualTransferInput } from '$lib/game/interCityLogistics';
	import type { LogisticsPanelView } from '$lib/components/game/logisticsPanel';
	import type { GameState, ManagerDelegation, ProductId } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import type { MutationAvailability } from './gameRouteController';
	import type { ManagementUi, ManagementUiCommands } from './managementUi.svelte';
	import { createRuleSetter } from './policyRules';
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
		/** Shows a store on its map, with a product's shelf when one is given. */
		onOpenStore: (storeId: string, productId: ProductId | null) => void;
		/** Opens the build tray for a new store. */
		onBuildStore: () => void;
		canBuildStore: boolean;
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
		onRouteRemoved,
		onOpenStore,
		onBuildStore,
		canBuildStore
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
	const currentCash = $derived(game !== null ? game.cash : null);
	const sandboxProgressionGame = $derived(mode === 'sandbox' ? game : null);
	// Expensive panel projections are gated on their own tab being active.
	const financeMetrics = $derived(destination === 'money' ? getFinanceMetrics(panelGame) : null);
	const logisticsView = $derived(
		destination === 'supply' && tab === 'routes' ? buildLogisticsPanelView(panelGame, i18n) : null
	);

	/** Days shown by the Money bars and store trends; kept while moving between its tabs. */
	let moneyWindowDays = $state<CashFlowWindow>(14);

	const shelfTabs = $derived.by<GameShellTab[]>(() => {
		const tabEntry = (id: GameTabId, icon: GameShellTab['icon']): GameShellTab => ({
			id,
			label: i18n.labels.tab(id),
			icon
		});
		switch (destination) {
			case 'stores':
				return [tabEntry('stores', 'stores')];
			case 'staff':
				return [tabEntry('staff', 'people'), tabEntry('managers', 'crown')];
			case 'supply':
				return [
					tabEntry('chains', 'box'),
					tabEntry('routes', 'truck'),
					tabEntry('advisor', 'globe')
				];
			case 'money':
				return [tabEntry('ledger', 'bank'), tabEntry('details', 'chart')];
			default:
				return [];
		}
	});
	// Supply, Goals and Events hold old, wide content until their redesign tickets land.
	const variant = $derived<GameShellVariant>(shell === 'drawer' ? 'normal' : 'wide');

	// Removing the keyed tab body can drop focus on <body>; move it to the
	// active tab button (or the shell itself) when that happens.
	$effect(() => {
		void destination;
		void tab;
		void ui.openCount;
		const activeShell = document.querySelector<HTMLElement>(
			'[data-shell="drawer"], [data-shell="tray"], [data-shell="modal"]'
		);
		if (!activeShell) return;
		const active = document.activeElement;
		if (active instanceof HTMLElement && active !== document.body) return;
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
			throw new Error('ManagementPanelHost invariant: financeMetrics required for Money');
		}
		return financeMetrics;
	}

	function requireLogisticsView(): LogisticsPanelView {
		if (logisticsView === null) {
			throw new Error('ManagementPanelHost invariant: logisticsView required for routes tab');
		}
		return logisticsView;
	}

	const setRule = createRuleSetter({
		getHasGame: () => game !== null,
		getAvailability: () => availability,
		getCommands: () => commands
	});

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

	const loanActions = $derived({
		borrow: game !== null && availability.borrow,
		repay: game !== null && availability.repayLoan,
		payoff: game !== null && availability.payOffLoan,
		refinance: game !== null && availability.refinanceLoan
	});

	function runLoanAction(action: LoanAction): Promise<GameRouteCommitResult> {
		const unavailable = Promise.resolve<GameRouteCommitResult>({ status: 'unavailable' });
		if (game === null) return unavailable;
		switch (action.kind) {
			case 'borrow':
				return availability.borrow
					? commands.borrowWorkingCapital(action.amount, action.termDays)
					: unavailable;
			case 'repay':
				return availability.repayLoan
					? commands.repayFinanceLoan(action.loanId, action.amount)
					: unavailable;
			case 'payoff':
				return availability.payOffLoan ? commands.payOffFinanceLoan(action.loanId) : unavailable;
			case 'refinance':
				return availability.refinanceLoan
					? commands.refinanceFinanceLoan(action.loanId, action.termDays)
					: unavailable;
		}
	}

	async function applyLoanAction(action: LoanAction): Promise<GameRouteCommitResult> {
		const askedFor = ui.focusedFinanceLoanId;
		const result = await runLoanAction(action);
		// The alert's loan has had its turn; stay with the action the player just finished.
		// A loan that another alert asked for during the save keeps its turn.
		if (isGameRouteCommitted(result) && ui.focusedFinanceLoanId === askedFor) {
			ui.clearFinanceFocus();
		}
		return result;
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
			<StoresList
				{i18n}
				game={panelGame}
				latestReports={summary.latest?.storeReports ?? []}
				focusedSupplyCityId={ui.focusedRetailSupplyCityId}
				onSupplyFocused={ui.clearRetailSupplyFocus}
				{onOpenStore}
				{onBuildStore}
				onSetSupplySource={setRetailSupplySource}
				onSetRule={setRule}
				{canBuildStore}
				canSetSupplySource={game !== null && availability.setRetailSupplySource}
				canUpdateCompanyRules={game !== null && availability.updatePolicy}
				canUpdateScopedRules={game !== null && availability.scopedPolicy}
				{disabledReason}
			/>
		{:else if destination === 'staff'}
			<!-- An alert that reopens this tab leaves any person or manager view. -->
			{#key ui.openCount}
				{#if tab === 'managers'}
					<ManagersPanel
						{i18n}
						game={panelGame}
						onChange={setManagerDelegation}
						onRemove={removeManagerDelegation}
						canUpdate={availability.delegation}
						{disabledReason}
					/>
				{:else}
					<StaffTeamPanel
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
				{/if}
			{/key}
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
			{#if tab === 'details'}
				<MoneyDetails
					game={panelGame}
					{i18n}
					{summary}
					metrics={requireFinanceMetrics()}
					windowDays={moneyWindowDays}
					{currentCash}
				/>
			{:else}
				<!-- An alert that reopens the ledger brings its loan back into view. -->
				{#key ui.openCount}
					<MoneyLedger
						game={panelGame}
						{i18n}
						metrics={requireFinanceMetrics()}
						windowDays={moneyWindowDays}
						focusedLoanId={ui.focusedFinanceLoanId}
						mutationPending={availability.pending}
						available={loanActions}
						onSelectWindow={(days) => (moneyWindowDays = days)}
						onLoanAction={applyLoanAction}
					/>
				{/key}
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

{#snippet cashLead()}
	<span class="cash-lead" title={i18n.t('dailyResult.currentCash')}>
		<HudIcon name="coin" />
		<span class="sr-only">{i18n.t('dailyResult.currentCash')}</span>
		{i18n.format.currency(panelGame.cash)}
	</span>
{/snippet}

{#if destination && shell}
	{#if shell === 'drawer'}
		<GameDrawer
			{title}
			lead={destination === 'money' && game !== null ? cashLead : undefined}
			{closeLabel}
			onClose={() => ui.close()}
			tabs={shelfTabs}
			activeTab={tab ?? undefined}
			tabsLabel={title}
			onSelectTab={selectTab}
			{variant}
			scrollResetKey={`${destination}:${tab}`}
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
			scrollResetKey={`${destination}:${tab}`}
		>
			{@render panelBody()}
		</GameTray>
	{:else}
		<GameModal
			{title}
			{closeLabel}
			onClose={() => ui.close()}
			{variant}
			scrollResetKey={`${destination}:${tab}`}
		>
			{@render panelBody()}
		</GameModal>
	{/if}
{/if}

<style>
	/* Panels without their own paper sit on this sheet: their ink is unreadable on wood. */
	.sheet {
		padding: 0.75rem;
	}
	.cash-lead {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-right: auto;
		font-family: var(--font-display);
		font-size: 1.9rem;
		line-height: 1;
	}
	.cash-lead :global(:is(img, svg)) {
		width: 30px;
		height: 30px;
	}
	.decisions-surfaces {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-items: start;
		gap: 1rem;
	}
	@container shell (max-width: 980px) {
		.decisions-surfaces {
			grid-template-columns: 1fr;
		}
	}
</style>
