<script lang="ts">
	import { asset } from '$app/paths';
	import { getStoreArt } from '$lib/assets/gameArt';
	import { buildStoreRevenueRows } from '$lib/game/reportDetails';
	import type { DailyReport, Store } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { storeNameById, type CashFlowWindow } from '../moneyLedger';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		reports: DailyReport[];
		stores: Store[];
		windowDays: CashFlowWindow;
	}

	let { i18n, reports, stores, windowDays }: Props = $props();

	const rows = $derived(
		buildStoreRevenueRows(reports, windowDays).flatMap((row) => {
			const store = stores.find(({ id }) => id === row.storeId);
			return store ? [{ ...row, store }] : [];
		})
	);

	function trendPoints(history: number[]): string {
		const peak = Math.max(1, ...history);
		return history
			.map(
				(value, index) => `${2 + (index * 136) / (history.length - 1)},${24 - (value / peak) * 22}`
			)
			.join(' ');
	}
</script>

{#if rows.length > 0}
	<MoneyCard title={i18n.t('reportsPanel.byStore')}>
		<ul class="stores">
			{#each rows as { storeId, store, revenue, history } (storeId)}
				<li>
					<img src={asset(getStoreArt(store.archetypeId).path)} alt="" width="44" height="44" />
					<span>{storeNameById(stores, storeId, i18n)}</span>
					<svg
						viewBox="0 0 140 26"
						role="img"
						aria-label={`${i18n.t('reportsPanel.metrics.revenue')} · ${i18n.format.days(windowDays)}`}
					>
						{#if history.length === 1}
							<!-- A line needs two points, so the first day is a dot. -->
							<circle cx="6" cy="13" r="6" fill="var(--action-green)" />
						{:else}
							<polyline
								points={trendPoints(history)}
								fill="none"
								stroke="var(--action-green)"
								stroke-width="2"
							/>
						{/if}
					</svg>
					<strong>{i18n.format.currency(revenue)}</strong>
				</li>
			{/each}
		</ul>
	</MoneyCard>
{/if}

<style>
	li {
		display: grid;
		grid-template-columns: 44px minmax(0, 1fr) 70px auto;
		align-items: center;
		gap: 0.5rem;
	}

	img {
		object-fit: contain;
	}
</style>
