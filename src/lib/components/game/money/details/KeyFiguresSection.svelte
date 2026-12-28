<script lang="ts">
	import { getDailyKeyFigures } from '$lib/game/reportDetails';
	import { getImportSpend, type ReportSummary } from '$lib/game/reports';
	import type { DailyReport, Store } from '$lib/game/types';
	import type { I18nBundle, TranslationKey } from '$lib/i18n';
	import { localizeReportWarning } from '$lib/i18n/gameCopy';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		report: DailyReport;
		summary: ReportSummary;
		stores: Store[];
	}

	let { i18n, report, summary, stores }: Props = $props();

	type MetricKey = TranslationKey & `reportsPanel.metrics.${string}`;

	const figures = $derived.by((): [MetricKey, string][] => {
		const { currency, integer, decimal, percent } = i18n.format;
		const { marginRate, customersServed, spoilageValue, railShipmentUnits } =
			getDailyKeyFigures(report);
		return [
			['reportsPanel.metrics.revenue', currency(report.revenue)],
			['reportsPanel.metrics.operatingIncome', currency(report.operatingIncome)],
			['reportsPanel.metrics.margin', percent(marginRate)],
			['reportsPanel.metrics.customers', integer(customersServed)],
			['reportsPanel.metrics.spoilage', currency(spoilageValue)],
			['reportsPanel.metrics.payroll', currency(report.payrollCost)],
			['reportsPanel.metrics.imports', currency(getImportSpend(report))],
			['reportsPanel.metrics.productionImports', currency(report.productionReport.importSpend)],
			['reportsPanel.metrics.inventoryLoss', currency(report.inventoryLossExpense)],
			['reportsPanel.metrics.warehouseOverflow', currency(report.productionReport.overflowCost)],
			['reportsPanel.metrics.railShipments', integer(railShipmentUnits)],
			['reportsPanel.metrics.operatingCashFlow', currency(report.operatingCashFlow)],
			['reportsPanel.metrics.financingCashFlow', currency(report.financingCashFlow)],
			['reportsPanel.metrics.netCashChange', currency(report.netCashChange)],
			['reportsPanel.metrics.cashAfter', currency(report.cashAfter)],
			['reportsPanel.metrics.principalBorrowed', currency(report.principalBorrowed)],
			['reportsPanel.metrics.principalRepaid', currency(report.principalRepaid)],
			['reportsPanel.metrics.interestPaid', currency(report.interestPaid)],
			['reportsPanel.metrics.interestAccrued', decimal(report.interestAccrued)],
			['reportsPanel.metrics.interestCapitalized', currency(report.interestCapitalized)],
			['reportsPanel.metrics.refinancedPrincipal', currency(report.refinancedPrincipal)],
			['reportsPanel.metrics.endingPrincipal', currency(report.outstandingPrincipalAfter)],
			[
				'reportsPanel.metrics.sevenDayOperatingCashFlow',
				currency(summary.sevenDay.operatingCashFlow)
			],
			[
				'reportsPanel.metrics.thirtyDayOperatingCashFlow',
				currency(summary.thirtyDay.operatingCashFlow)
			]
		];
	});
</script>

<MoneyCard title={i18n.t('moneyLedger.details.keyFigures')}>
	{#if report.warnings.length > 0}
		<ul class="warnings" aria-label={i18n.t('reportsPanel.dailyWarnings')}>
			{#each report.warnings as warning, index (`${warning.code}-${index}`)}
				<li>{localizeReportWarning(warning, stores, i18n)}</li>
			{/each}
		</ul>
	{/if}
	<dl class="figures">
		{#each figures as [key, value] (key)}
			<div data-testid={`key-figure-${key.slice('reportsPanel.metrics.'.length)}`}>
				<dt>{i18n.t(key)}</dt>
				<dd>{value}</dd>
			</div>
		{/each}
	</dl>
</MoneyCard>

<style>
	.warnings {
		color: var(--action-red-dark);
		font-weight: 700;
	}
</style>
