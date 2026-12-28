<script lang="ts">
	import type { DailyReport, EventModifierLifecycle } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { localizeEventSourceTitle, localizeStructuredCopy } from '$lib/i18n/gameCopy';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		impacts: DailyReport['modifierImpacts'];
		lifecycle: EventModifierLifecycle[];
	}

	let { i18n, impacts, lifecycle }: Props = $props();

	function describeImpact(impact: DailyReport['modifierImpacts'][number]): string[] {
		const { currency, decimal, integer, list } = i18n.format;
		return [
			i18n.t('reportsPanel.modifierImpacts.source', {
				source: localizeEventSourceTitle(impact.source.eventId, i18n)
			}),
			i18n.t('reportsPanel.modifierImpacts.affectedIds', { ids: list(impact.affectedIds) }),
			i18n.t('reportsPanel.modifierImpacts.multiplier', {
				multiplier: decimal(impact.multiplier)
			}),
			i18n.t('reportsPanel.modifierImpacts.resolvedMultiplier', {
				multiplier: decimal(impact.resolvedMultiplier)
			}),
			i18n.t('reportsPanel.modifierImpacts.baselineCost', { cost: currency(impact.baselineCost) }),
			i18n.t('reportsPanel.modifierImpacts.actualCost', { cost: currency(impact.actualCost) }),
			i18n.t('reportsPanel.modifierImpacts.applications', {
				count: integer(impact.applicationCount)
			})
		];
	}

	function describeLifecycle({
		status,
		modifier,
		replacedByModifierId
	}: EventModifierLifecycle): string[] {
		return [
			i18n.t('reportsPanel.modifierLifecycle.source', {
				source: localizeEventSourceTitle(modifier.source.eventId, i18n)
			}),
			i18n.t(`reportsPanel.modifierLifecycle.status.${status}`),
			...(replacedByModifierId
				? [
						i18n.t('reportsPanel.modifierLifecycle.replacedBy', {
							modifierId: replacedByModifierId
						})
					]
				: []),
			i18n.t('copy.modifiers.expiresAfterDay', {
				day: i18n.format.integer(modifier.expiresOnDay - 1)
			})
		];
	}
</script>

{#if impacts.length > 0}
	<MoneyCard title={i18n.t('reportsPanel.modifierImpacts.title')}>
		{#each impacts as impact (impact.modifierId)}
			<article>
				<p>{localizeStructuredCopy(impact.explanation, i18n)}</p>
				<ul>
					{#each describeImpact(impact) as line (line)}<li>{line}</li>{/each}
				</ul>
			</article>
		{/each}
	</MoneyCard>
{/if}
{#if lifecycle.length > 0}
	<MoneyCard title={i18n.t('reportsPanel.modifierLifecycle.title')}>
		{#each lifecycle as entry, index (`${entry.status}-${entry.modifier.id}-${index}`)}
			<article>
				<p>{localizeStructuredCopy(entry.modifier.explanation, i18n)}</p>
				<ul>
					{#each describeLifecycle(entry) as line (line)}<li>{line}</li>{/each}
				</ul>
			</article>
		{/each}
	</MoneyCard>
{/if}
