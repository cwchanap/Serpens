<script lang="ts">
	import { asset } from '$app/paths';
	import { getProductArt } from '$lib/assets/gameArt';
	import { buildProductRevenueRows } from '$lib/game/reportDetails';
	import type { DailyStoreReport } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import MoneyCard from '../MoneyCard.svelte';

	interface Props {
		i18n: I18nBundle;
		storeReports: DailyStoreReport[];
	}

	let { i18n, storeReports }: Props = $props();

	const rows = $derived(buildProductRevenueRows(storeReports));
	const peak = $derived(Math.max(1, ...rows.map((row) => row.revenue)));
</script>

{#if rows.length > 0}
	<MoneyCard title={i18n.t('reportsPanel.byProduct')}>
		<ul class="products">
			{#each rows as { productId, revenue } (productId)}
				{@const name = i18n.labels.productCategory(productId)}
				<li title={name}>
					<img src={asset(getProductArt(productId).path)} alt={name} width="32" height="32" />
					<div class="track" aria-hidden="true">
						<div style:width={`${(revenue / peak) * 100}%`}></div>
					</div>
					<strong>{i18n.format.currency(revenue)}</strong>
				</li>
			{/each}
		</ul>
	</MoneyCard>
{/if}

<style>
	li {
		display: grid;
		grid-template-columns: 32px minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.6rem;
	}

	img {
		object-fit: contain;
	}

	.track {
		height: 8px;
		overflow: hidden;
		border-radius: 4px;
		background: var(--frame-cream-3);
	}

	.track div {
		height: 100%;
		background: var(--action-green);
	}
</style>
