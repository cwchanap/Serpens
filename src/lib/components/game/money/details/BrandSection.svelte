<script lang="ts">
	import { buildBrandPerformanceRows } from '$lib/game/reportDetails';
	import type { DailyStoreReport, Store } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { localizeBrandName } from '$lib/i18n/gameCopy';
	import { storeNameById } from '../moneyLedger';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		storeReports: DailyStoreReport[];
		stores: Store[];
	}

	let { i18n, storeReports, stores }: Props = $props();

	const brands = $derived(buildBrandPerformanceRows(storeReports));

	function signedInteger(value: number): string {
		return value > 0 ? `+${i18n.format.integer(value)}` : i18n.format.integer(value);
	}
</script>

{#if storeReports.length > 0}
	<MoneyCard title={i18n.t('reportsPanel.brandPerformance.title')}>
		{#each brands as { brandId, unitsSold, revenue, grossMargin } (brandId)}
			<article data-testid={`brand-performance-${brandId}`}>
				<h4>{localizeBrandName(brandId)}</h4>
				<ul>
					<li>
						{i18n.t('reportsPanel.brandPerformance.unitsSold', {
							units: i18n.format.integer(unitsSold)
						})}
					</li>
					<li>
						{i18n.t('reportsPanel.brandPerformance.revenue', {
							amount: i18n.format.currency(revenue)
						})}
					</li>
					<li>
						{i18n.t('reportsPanel.brandPerformance.grossMargin', {
							amount: i18n.format.currency(grossMargin)
						})}
					</li>
				</ul>
			</article>
		{:else}
			<p>{i18n.t('reportsPanel.brandPerformance.empty')}</p>
		{/each}
		{#each storeReports as { storeId, brandReputationAdjustment }, index (`${storeId}-${index}`)}
			<p data-testid={`brand-reputation-${storeId}-${index}`}>
				{i18n.t('reportsPanel.brandPerformance.reputationAdjustment', {
					storeName: storeNameById(stores, storeId, i18n),
					adjustment: signedInteger(brandReputationAdjustment)
				})}
			</p>
		{/each}
	</MoneyCard>
{/if}
