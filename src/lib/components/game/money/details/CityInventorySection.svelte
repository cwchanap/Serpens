<script lang="ts">
	import { getCityInventoryStats } from '$lib/game/cityInventory';
	import type { DailyReport, GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		game: GameState;
		report: DailyReport;
	}

	let { i18n, game, report }: Props = $props();

	interface CityStock {
		cityId: string;
		used: number;
		capacity: number;
		overflowUnits: number;
		overflowCost: number;
	}

	const currentStock = $derived(
		game.cityInventories.map(({ cityId }) => ({ cityId, ...getCityInventoryStats(game, cityId) }))
	);
</script>

{#snippet stockList(cities: CityStock[], emptyText: string)}
	{#if cities.length > 0}
		<ul>
			{#each cities as { cityId, used, capacity, overflowUnits, overflowCost } (cityId)}
				<li>
					{i18n.t('reportsPanel.inventory.citySummary', {
						cityName: i18n.labels.worldCity(cityId).name,
						used: i18n.format.integer(used),
						capacity: i18n.format.integer(capacity)
					})}
					{#if overflowUnits > 0}
						{i18n.t('reportsPanel.inventory.cityOverflow', {
							units: i18n.format.integer(overflowUnits),
							cost: i18n.format.currency(overflowCost)
						})}
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p>{emptyText}</p>
	{/if}
{/snippet}

<MoneyCard title={i18n.t('reportsPanel.inventory.productionCloseTitle')}>
	<p>{i18n.t('reportsPanel.inventory.reportDay', { day: i18n.format.integer(report.day) })}</p>
	{@render stockList(
		report.productionReport.cityInventories,
		i18n.t('reportsPanel.inventory.productionCloseEmpty')
	)}
</MoneyCard>
<MoneyCard title={i18n.t('reportsPanel.inventory.currentTitle')}>
	{@render stockList(currentStock, i18n.t('reportsPanel.inventory.currentEmpty'))}
</MoneyCard>
