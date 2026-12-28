<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/** Hide the heading where pictures carry the card; screen readers still get it. */
		quietTitle?: boolean;
		children: Snippet;
	}

	let { title, quietTitle = false, children }: Props = $props();

	const titleId = $props.id();
</script>

<section class="money-card" aria-labelledby={titleId}>
	<h3 id={titleId} class={{ 'sr-only': quietTitle }}>{title}</h3>
	{@render children()}
</section>

<style>
	.money-card {
		position: relative;
		display: grid;
		gap: 0.5rem;
		min-width: 0;
		padding: 0.7rem 0.75rem;
		border-radius: 12px;
		background: var(--frame-cream);
		box-shadow:
			inset 0 0 0 2px var(--frame-cream-3),
			0 3px 0 rgb(0 0 0 / 0.2);
		color: var(--frame-ink);
	}

	h3:not(:global(.sr-only)) {
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.15rem;
		font-weight: 400;
		line-height: 1.15;
	}
</style>
