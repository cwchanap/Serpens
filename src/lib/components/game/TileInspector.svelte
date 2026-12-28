<script lang="ts">
	import type { I18nBundle } from '$lib/i18n';
	import type { CityTile } from '$lib/game/types';
	import type { Attachment } from 'svelte/attachments';
	import { on } from 'svelte/events';

	interface Props {
		tile: CityTile | null;
		i18n: I18nBundle;
	}

	let { tile, i18n }: Props = $props();

	const tileLabel = $derived(
		tile?.feature
			? i18n.labels.tileFeature(tile.feature)
			: tile
				? i18n.labels.terrain(tile.terrain)
				: ''
	);

	function stopMapInteraction(event: Event): void {
		event.stopPropagation();
	}

	const blockMapInteraction: Attachment<HTMLElement> = (node) => {
		const cleanups = [
			on(node, 'pointerdown', stopMapInteraction),
			on(node, 'pointerup', stopMapInteraction),
			on(node, 'click', stopMapInteraction)
		];

		return () => {
			for (const cleanup of cleanups) {
				cleanup();
			}
		};
	};
</script>

<aside
	class="inspector"
	aria-label={i18n.t('tileInspector.ariaLabel')}
	{@attach blockMapInteraction}
>
	<div class="dossier paper">
		{#if tile}
			<header>
				<p class="eyebrow">
					{i18n.labels.neighborhood(tile.neighborhood)} · <span>{tileLabel}</span>
				</p>
				<h2>{i18n.t('tileInspector.tileHeading', { x: tile.x, y: tile.y })}</h2>
			</header>
			<section aria-label={i18n.t('tileInspector.tileStats')}>
				<dl class="tile-stats">
					{#each [{ label: i18n.t('tileInspector.demand'), value: tile.demand }, { label: i18n.t('tileInspector.rent'), value: i18n.format.currency(tile.rent) }, { label: i18n.t('tileInspector.footTraffic'), value: tile.footTraffic }, { label: i18n.t('tileInspector.customerFit'), value: tile.customerFit }] as metric (metric.label)}<div
						>
							<dt>{metric.label}</dt>
							<dd>{metric.value}</dd>
						</div>{/each}
				</dl>
			</section>
		{:else}<h2>{i18n.t('tileInspector.selectTile')}</h2>{/if}
	</div>
</aside>

<style>
	.inspector {
		color: var(--ink-700);
	}
	.dossier {
		padding: 14px;
		display: grid;
		gap: 12px;
	}
	h2,
	p,
	dl,
	dd {
		margin: 0;
	}
	h2 {
		font-family: var(--font-display);
		font-weight: 400;
	}
	.eyebrow {
		font-size: 10px;
		letter-spacing: 0.12em;
		margin: 0 0 5px;
	}
	.tile-stats {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.tile-stats dd {
		font-family: var(--font-mono);
	}
</style>
