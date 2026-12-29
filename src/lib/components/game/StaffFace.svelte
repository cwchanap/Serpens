<script lang="ts" module>
	/** Morale under this shows a warning on the face instead of a smile. */
	export const LOW_MORALE = 50;
</script>

<script lang="ts">
	import type { UiIconName } from '$lib/assets/gameArt';
	import HudIcon from './HudIcon.svelte';
	import StaffPortrait from './StaffPortrait.svelte';

	interface Props {
		personId: string;
		/** Managers wear a crown. */
		crown?: boolean;
		/** Small state picture in the bottom right corner. */
		badge?: UiIconName | null;
		/** CSS length for both sides of the portrait. */
		size?: string;
		shape?: 'circle' | 'square';
	}

	let { personId, crown = false, badge = null, size = '44px', shape = 'circle' }: Props = $props();
</script>

<!-- Decorative: the control or card around the face names the person. -->
<span class={['face', shape]} style:--face-size={size} aria-hidden="true">
	<span class="picture"><StaffPortrait {personId} /></span>
	{#if crown}<span class="crown"><HudIcon name="crown" /></span>{/if}
	{#if badge}<span class="badge" data-face-badge={badge}><HudIcon name={badge} /></span>{/if}
</span>

<style>
	.face {
		position: relative;
		display: block;
		flex: none;
		width: var(--face-size);
		height: var(--face-size);
	}

	.picture {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 50%;
		box-shadow: 0 0 0 2px var(--frame-brass);
	}

	.square .picture {
		border-radius: 14px;
	}

	.crown,
	.badge {
		position: absolute;
		display: grid;
	}

	.crown {
		top: -11px;
		left: 50%;
		transform: translateX(-50%);
	}

	.square .crown {
		top: -8px;
		left: -8px;
		transform: rotate(-14deg);
	}

	.badge {
		right: -5px;
		bottom: -4px;
	}

	.face :is(.crown, .badge) :global(:is(img, svg)) {
		width: 18px;
		height: 18px;
	}
</style>
