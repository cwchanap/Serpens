<script lang="ts">
	import { getDispatchUtilization } from '$lib/game/reportDetails';
	import type { DailyLogisticsReport, DailyRouteDispatchAttempt } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import {
		localizeEventSourceTitle,
		localizeRouteModifierImpact,
		localizeRouteModifierRecovery
	} from '$lib/i18n/gameCopy';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		logistics: DailyLogisticsReport;
	}

	let { i18n, logistics }: Props = $props();

	function cityName(cityId: string): string {
		return i18n.labels.worldCity(cityId).name;
	}

	function impactSource(eventId: string): string {
		return i18n.t('copy.modifiers.impactSource', {
			source: localizeEventSourceTitle(eventId, i18n)
		});
	}

	function describe(attempt: DailyRouteDispatchAttempt): string[] {
		const { currency, integer, percent } = i18n.format;
		const units = (value: number) => ({ units: integer(value) });
		return [
			i18n.t('reportsPanel.logistics.destinationNeed', units(attempt.destinationNeed)),
			...(attempt.destinationNeed === 0 ? [i18n.t('reportsPanel.logistics.destinationFull')] : []),
			i18n.t('reportsPanel.logistics.attemptCapacity', units(attempt.capacity)),
			i18n.t('reportsPanel.logistics.dispatchedQuantity', units(attempt.dispatchedQuantity)),
			i18n.t('reportsPanel.logistics.unusedCapacity', units(attempt.unusedCapacity)),
			i18n.t('reportsPanel.logistics.unmetDestinationNeed', units(attempt.unmetDestinationNeed)),
			i18n.t('reportsPanel.logistics.utilization', {
				value: percent(getDispatchUtilization(attempt))
			}),
			i18n.t('reportsPanel.logistics.transportCost', { cost: currency(attempt.transportCost) })
		];
	}
</script>

<MoneyCard title={i18n.t('reportsPanel.logistics.title')}>
	<ul>
		<li>
			{i18n.t('reportsPanel.logistics.deliveredUnits', {
				units: i18n.format.integer(logistics.deliveredUnits)
			})}
		</li>
		<li>
			{i18n.t('reportsPanel.logistics.scheduledTransportCost', {
				cost: i18n.format.currency(logistics.scheduledTransportCost)
			})}
		</li>
	</ul>

	<h4>{i18n.t('reportsPanel.logistics.arrivalsTitle')}</h4>
	{#if logistics.arrivals.length > 0}
		<ul>
			{#each logistics.arrivals as arrival (arrival.transferOrderId)}
				<li>
					{i18n.t('reportsPanel.logistics.arrival', {
						transferId: arrival.transferOrderId,
						originCityName: cityName(arrival.originCityId),
						destinationCityName: cityName(arrival.destinationCityId),
						materialName: i18n.labels.material(arrival.materialId),
						units: i18n.format.integer(arrival.quantity)
					})}
				</li>
			{/each}
		</ul>
	{:else}
		<p>{i18n.t('reportsPanel.logistics.noArrivals')}</p>
	{/if}

	<h4>{i18n.t('reportsPanel.logistics.attemptsTitle')}</h4>
	{#each logistics.routeDispatchAttempts as attempt (`${attempt.routeId}-${attempt.transferOrderId ?? 'none'}`)}
		<article>
			<h5>
				{i18n.t('reportsPanel.logistics.attemptRoute', {
					routeId: attempt.routeId,
					originCityName: cityName(attempt.originCityId),
					destinationCityName: cityName(attempt.destinationCityId),
					materialName: i18n.labels.material(attempt.materialId)
				})}
			</h5>
			<ul>
				{#each describe(attempt) as line (line)}<li>{line}</li>{/each}
				<!-- Recorded with each attempt, so the reason stays readable after the modifier expires. -->
				{#each attempt.modifierImpacts as impact, index (`${impact.effectKind}-${index}`)}
					<li>
						<span>{localizeRouteModifierImpact(impact, i18n)}</span>
						{#each impact.contributors as { modifierId, source } (modifierId)}
							<span>{impactSource(source.eventId)}</span>
						{/each}
					</li>
				{/each}
			</ul>
		</article>
	{:else}
		<p>{i18n.t('reportsPanel.logistics.noAttempts')}</p>
	{/each}

	{#if logistics.modifierRecoveries.length > 0}
		<h4>{i18n.t('reportsPanel.logistics.recoveriesTitle')}</h4>
		<!-- One row per expired modifier, already carrying the combined values: never sum them. -->
		<ul>
			{#each logistics.modifierRecoveries as recovery, index (`${recovery.modifierId}-${index}`)}
				<li>
					<span>{localizeRouteModifierRecovery(recovery, i18n)}</span>
					<span>{impactSource(recovery.source.eventId)}</span>
				</li>
			{/each}
		</ul>
	{/if}
</MoneyCard>
