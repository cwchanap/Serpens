<script lang="ts">
	import type { UiIconName } from '$lib/assets/gameArt';
	import HudIcon from './HudIcon.svelte';

	interface Props {
		icon: UiIconName;
		/** Names the bar for hover text and screen readers. */
		label: string;
		value: number;
		max?: number;
		/** Figure shown after the bar. */
		text: string;
		tone?: 'amber' | 'red' | 'blue';
	}

	let { icon, label, value, max = 100, text, tone = 'amber' }: Props = $props();

	const percent = $derived(max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 100);
</script>

<div class={['rating', tone]} title={label}>
	<HudIcon name={icon} />
	<span
		class="track"
		role="meter"
		aria-label={label}
		aria-valuemin="0"
		aria-valuemax={max}
		aria-valuenow={Math.min(value, max)}
		aria-valuetext={text}
	>
		<span class="fill" style:width={`${percent}%`}></span>
	</span>
	<b aria-hidden="true">{text}</b>
</div>

<style>
	.rating {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		width: 100%;
		min-width: 0;
		font-size: 0.85rem;
		font-variant-numeric: tabular-nums;
	}

	.rating :global(:is(img, svg)) {
		width: 1.05rem;
		height: 1.05rem;
	}

	.track {
		flex: 1;
		min-width: 0;
		height: 9px;
		overflow: hidden;
		border-radius: 5px;
		background: var(--frame-cream-3);
		box-shadow: inset 0 1px 2px rgb(58 36 19 / 0.3);
	}

	.fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--action-amber);
	}

	.red .fill {
		background: var(--action-red);
	}

	.blue .fill {
		background: var(--action-blue);
	}

	b {
		min-width: 1.2rem;
		text-align: right;
	}
</style>
