<script lang="ts">
	import type { FinanceMetrics } from '$lib/game/financeMetrics';
	import { buildDailyResultView, type ReportSummary } from '$lib/game/reports';
	import type { GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import BrandSection from './details/BrandSection.svelte';
	import CityInventorySection from './details/CityInventorySection.svelte';
	import CityMovementsSection from './details/CityMovementsSection.svelte';
	import CreditTermsSection from './details/CreditTermsSection.svelte';
	import DailyResultSection from './details/DailyResultSection.svelte';
	import EventImpactSection from './details/EventImpactSection.svelte';
	import KeyFiguresSection from './details/KeyFiguresSection.svelte';
	import LoanTermsSection from './details/LoanTermsSection.svelte';
	import MarketSection from './details/MarketSection.svelte';
	import ProductRevenueSection from './details/ProductRevenueSection.svelte';
	import ScorecardSection from './details/ScorecardSection.svelte';
	import ShippingSection from './details/ShippingSection.svelte';
	import StockPressureSection from './details/StockPressureSection.svelte';
	import StoreRevenueSection from './details/StoreRevenueSection.svelte';
	import TransactionsSection from './details/TransactionsSection.svelte';
	import type { CashFlowWindow } from './moneyLedger';

	interface Props {
		game: GameState;
		i18n: I18nBundle;
		summary: ReportSummary;
		metrics: FinanceMetrics;
		windowDays: CashFlowWindow;
		/** Null before the company exists. */
		currentCash: number | null;
	}

	let { game, i18n, summary, metrics, windowDays, currentCash }: Props = $props();

	const latest = $derived(summary.latest);
	const dailyResult = $derived(buildDailyResultView(game.reports));
</script>

<div class="details" data-testid="money-details">
	<DailyResultSection {i18n} view={dailyResult} {currentCash} />
	{#if latest}
		<KeyFiguresSection {i18n} report={latest} {summary} stores={game.stores} />
		<StoreRevenueSection {i18n} reports={game.reports} stores={game.stores} {windowDays} />
		<ProductRevenueSection {i18n} storeReports={latest.storeReports} />
		<StockPressureSection {i18n} report={latest} stores={game.stores} />
		<BrandSection {i18n} storeReports={latest.storeReports} stores={game.stores} />
		<MarketSection {i18n} reports={latest.marketReports} competitors={game.competitors} />
		<CityInventorySection {i18n} {game} report={latest} />
		<CityMovementsSection {i18n} report={latest} />
		<ShippingSection {i18n} logistics={latest.logistics} />
		<EventImpactSection
			{i18n}
			impacts={latest.modifierImpacts}
			lifecycle={latest.modifierLifecycle}
		/>
	{/if}
	<ScorecardSection {i18n} scorecard={game.scorecard} latest={latest ?? null} />
	<LoanTermsSection {i18n} loans={game.finance.loans} {metrics} />
	<CreditTermsSection {i18n} creditAssessments={metrics.creditAssessments} />
	<TransactionsSection {i18n} transactions={game.finance.transactions} />
</div>

<style>
	.details {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.6rem;
		font-size: 0.88rem;
		line-height: 1.35;
	}

	/* The sections share one look for their label/value rows and evidence lists. */
	.details :global(:is(h4, h5, p, ul, ol, dl, dd)) {
		margin: 0;
	}

	.details :global(h4) {
		font-size: 0.92rem;
		font-weight: 700;
	}

	.details :global(h5) {
		font-size: 0.88rem;
		font-weight: 700;
	}

	.details :global(:is(p, li)) {
		overflow-wrap: anywhere;
	}

	.details :global(:is(ul, ol)) {
		display: grid;
		gap: 0.25rem;
		padding: 0;
		list-style: none;
	}

	.details :global(article) {
		display: grid;
		gap: 0.25rem;
		padding-top: 0.45rem;
		border-top: 1px solid var(--frame-cream-3);
	}

	.details :global(.figures) {
		display: grid;
		gap: 0.25rem;
	}

	.details :global(.figures > div) {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.details :global(.figures dt) {
		color: var(--frame-ink-2);
	}

	.details :global(.figures dd) {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		text-align: right;
	}
</style>
