<script lang="ts">
	import { buildStockPressureRows, type StockPressureRow } from '$lib/game/reportDetails';
	import type { DailyReport, Store } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { storeNameById } from '../moneyLedger';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		report: DailyReport;
		stores: Store[];
	}

	let { i18n, report, stores }: Props = $props();

	const rows = $derived(buildStockPressureRows(report.storeReports));

	function describe({ report: product, freshnessPercent }: StockPressureRow): string[] {
		const { currency, integer, percent } = i18n.format;
		const lines: string[] = [];
		if (freshnessPercent !== null) {
			lines.push(
				i18n.t('reportsPanel.productPressure.freshness', { percent: integer(freshnessPercent) })
			);
		}
		if (product.wasteUnits > 0) {
			lines.push(
				i18n.t('reportsPanel.productPressure.waste', {
					units: integer(product.wasteUnits),
					value: currency(product.wasteValue)
				})
			);
		}
		if (product.shrinkUnits > 0) {
			lines.push(
				i18n.t(
					product.shrinkUnits === 1
						? 'reportsPanel.productPressure.shrinkSingular'
						: 'reportsPanel.productPressure.shrink',
					{ units: integer(product.shrinkUnits), value: currency(product.shrinkValue) }
				)
			);
		}
		if (product.stockoutLostDemand > 0) {
			lines.push(
				i18n.t('reportsPanel.productPressure.stockout', {
					units: integer(product.stockoutLostDemand)
				})
			);
		}
		if (product.obsolescenceMultiplier < 1) {
			lines.push(
				i18n.t('reportsPanel.productPressure.obsolescence', {
					percent: percent(product.obsolescenceMultiplier)
				})
			);
		}
		if (product.markdownAmount > 0) {
			lines.push(
				i18n.t('reportsPanel.productPressure.markdown', {
					amount: currency(product.markdownAmount)
				}),
				i18n.t('reportsPanel.productPressure.basePrice', {
					price: currency(product.baseSellingPrice)
				}),
				i18n.t('reportsPanel.productPressure.effectivePrice', {
					price: currency(product.effectiveSellingPrice)
				})
			);
		}
		return lines;
	}
</script>

{#if rows.length > 0 || report.inventoryLossExpense > 0}
	<MoneyCard title={i18n.t('reportsPanel.productPressure.title')}>
		{#each rows as row (row.id)}
			<article data-testid={`product-pressure-${row.id}`}>
				<h4>
					{storeNameById(stores, row.storeId, i18n)} · {i18n.labels.productCategory(
						row.report.productId
					)}
				</h4>
				<ul>
					{#each describe(row) as line (line)}<li>{line}</li>{/each}
				</ul>
			</article>
		{:else}
			<p>{i18n.t('reportsPanel.productPressure.empty')}</p>
		{/each}
		{#if report.inventoryLossExpense > 0}
			<p data-testid="inventory-loss-expense">
				{i18n.t('reportsPanel.productPressure.inventoryLoss', {
					amount: i18n.format.currency(report.inventoryLossExpense)
				})}
			</p>
		{/if}
	</MoneyCard>
{/if}
