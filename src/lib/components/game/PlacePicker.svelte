<script lang="ts" module>
	/** A store or a city, shown as its picture with a short tag. */
	export interface PlaceOption {
		id: string;
		/** Asset path of the picture. */
		art: string;
		/** Short visible tag such as `#2` or the city name. */
		tag: string;
		/** Full name for hover text and screen readers. */
		name: string;
		selected: boolean;
		disabled: boolean;
	}
</script>

<script lang="ts">
	import { asset } from '$app/paths';

	interface Props {
		label: string;
		places: readonly PlaceOption[];
		onSelect: (id: string) => void;
	}

	let { label, places, onSelect }: Props = $props();
</script>

<div class="places" role="group" aria-label={label}>
	{#each places as place (place.id)}
		<button
			type="button"
			aria-pressed={place.selected}
			aria-label={place.name}
			title={place.name}
			disabled={place.disabled}
			onclick={() => {
				if (!place.selected) onSelect(place.id);
			}}
		>
			<img src={asset(place.art)} alt="" />
			<span>{place.tag}</span>
		</button>
	{/each}
</div>

<style>
	.places {
		display: flex;
		flex-wrap: wrap;
		gap: 0.45rem;
	}

	button {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		min-height: 2.75rem;
		padding: 0.2rem 0.65rem 0.2rem 0.35rem;
		border: 0;
		border-radius: 11px;
		background: var(--frame-cream-2);
		color: var(--frame-ink);
		font-size: 0.9rem;
		font-weight: 700;
	}

	button:hover:not(:disabled, [aria-pressed='true']) {
		background: var(--frame-cream-3);
	}

	button[aria-pressed='true'] {
		background: #cfe8d0;
		box-shadow: inset 0 0 0 3px var(--action-green);
	}

	button:disabled:not([aria-pressed='true']) {
		cursor: not-allowed;
		opacity: 0.5;
	}

	img {
		width: 2.1rem;
		height: 2.1rem;
		object-fit: contain;
	}
</style>
