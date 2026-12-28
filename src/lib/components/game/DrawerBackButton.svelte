<script lang="ts">
	interface Props {
		label: string;
		onclick: () => void;
	}

	let { label, onclick }: Props = $props();
</script>

<!-- Takes focus when a drawer view replaces the list the player came from. -->
<button
	type="button"
	class="drawer-back"
	aria-label={label}
	title={label}
	{onclick}
	{@attach (node) => node.focus()}
>
	<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>
</button>

<style>
	button {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.5rem;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: rgb(0 0 0 / 0.22);
		color: var(--frame-cream);
	}

	button:hover {
		background: rgb(0 0 0 / 0.35);
	}

	svg {
		width: 1.3rem;
		height: 1.3rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
