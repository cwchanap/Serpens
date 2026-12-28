<script lang="ts">
	import { buildCityMovements, type CityMovement } from '$lib/game/reportDetails';
	import type { DailyReport } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		report: DailyReport;
	}

	let { i18n, report }: Props = $props();

	const movements = $derived(buildCityMovements(report));

	function cityName(cityId: string): string {
		return i18n.labels.worldCity(cityId).name;
	}

	function describe(movement: CityMovement): string {
		const units = i18n.format.integer(movement.units);
		switch (movement.kind) {
			case 'production':
				return movement.cityId === null
					? i18n.t('reportsPanel.attribution.productionUnavailable', { units })
					: i18n.t('reportsPanel.attribution.production', {
							cityName: cityName(movement.cityId),
							units
						});
			case 'consumption':
				return movement.cityId === null
					? i18n.t('reportsPanel.attribution.consumptionUnavailable', { units })
					: i18n.t('reportsPanel.attribution.consumption', {
							cityName: cityName(movement.cityId),
							units
						});
			case 'local-supply': {
				const retailCityName = cityName(movement.retailCityId);
				return movement.sourceCityId === null
					? i18n.t('reportsPanel.attribution.localSupplyUnavailable', { retailCityName, units })
					: i18n.t('reportsPanel.attribution.localSupply', {
							sourceCityName: cityName(movement.sourceCityId),
							retailCityName,
							units
						});
			}
			case 'external-import':
				return i18n.t('reportsPanel.attribution.externalImports', {
					retailCityName: cityName(movement.retailCityId),
					units
				});
		}
	}
</script>

<MoneyCard title={i18n.t('reportsPanel.attribution.title')}>
	{#if movements.length > 0}
		<ul>
			{#each movements as movement (movement.id)}<li>{describe(movement)}</li>{/each}
		</ul>
	{:else}
		<p>{i18n.t('reportsPanel.attribution.empty')}</p>
	{/if}
</MoneyCard>
