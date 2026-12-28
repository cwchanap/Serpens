<script lang="ts">
	import { buildMarketSnapshotRows } from '$lib/game/reportDetails';
	import type { DailyMarketReport, GameState } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { localizeCompetitorProfile } from '$lib/i18n/gameCopy';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		reports: DailyMarketReport[];
		competitors: GameState['competitors'];
	}

	let { i18n, reports, competitors }: Props = $props();

	const rows = $derived(buildMarketSnapshotRows(reports, competitors));

	function signedShareDelta(delta: number | null): string {
		if (delta === null) return i18n.t('reportsPanel.market.noPriorShare');
		const formatted = i18n.format.percent(Math.abs(delta));
		return delta > 0 ? `+${formatted}` : delta < 0 ? `-${formatted}` : formatted;
	}
</script>

{#if rows.length > 0}
	<MoneyCard title={i18n.t('reportsPanel.market.title')}>
		{#each rows as { id, report, strongestRival, currentRival } (id)}
			<article data-testid={`market-snapshot-${id}`}>
				<h4>
					{i18n.labels.productCategory(report.productId)} · {i18n.labels.worldCity(report.cityId)
						.name}
				</h4>
				<ul>
					<li>
						{i18n.t('reportsPanel.market.playerShare', {
							share: i18n.format.percent(report.playerShare)
						})}
					</li>
					<li>
						{i18n.t('reportsPanel.market.shareDelta', {
							delta: signedShareDelta(report.playerShareDelta)
						})}
					</li>
					{#if strongestRival}
						<li>
							{i18n.t('reportsPanel.market.strongestRival', {
								competitorId: strongestRival.competitorId,
								competitorName: currentRival?.name ?? strongestRival.competitorId
							})}
						</li>
						{#if currentRival}
							<li>
								{i18n.t('reportsPanel.market.currentProfile', {
									profile: localizeCompetitorProfile(currentRival, i18n)
								})}
							</li>
						{/if}
						<li>
							{i18n.t('reportsPanel.market.rivalShare', {
								share: i18n.format.percent(strongestRival.share)
							})}
						</li>
						<li>
							{i18n.t('reportsPanel.market.rivalAttraction', {
								attraction: i18n.format.integer(strongestRival.attractionScore),
								multiplier: i18n.format.decimal(strongestRival.eventMultiplier)
							})}
						</li>
					{:else}
						<li>{i18n.t('reportsPanel.market.noRival')}</li>
					{/if}
				</ul>
			</article>
		{/each}
	</MoneyCard>
{/if}
