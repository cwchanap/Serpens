<script lang="ts">
	import { asset } from '$app/paths';
	import { UI_ICON_ART, type UiIconName } from '$lib/assets/gameArt';

	interface Props {
		name: UiIconName;
		/** Accessible name; when omitted the icon is decorative. */
		label?: string;
	}

	let { name, label }: Props = $props();

	const artPath = $derived(UI_ICON_ART[name] ?? null);
</script>

{#if artPath}
	<img
		class="hud-icon-image"
		src={asset(artPath)}
		alt={label ?? ''}
		aria-hidden={label ? undefined : 'true'}
	/>
{:else}
	<svg
		role={label ? 'img' : undefined}
		aria-label={label}
		aria-hidden={label ? undefined : 'true'}
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		{#if name === 'lock'}
			<rect x="6" y="10" width="12" height="11" rx="1" /><path d="M8 10V7a4 4 0 0 1 8 0v3" />
		{:else if name === 'build'}
			<path d="M3 20h18" />
			<path d="M6 20V9l6-4 6 4v11" />
			<path d="M10 20v-6h4v6" />
		{:else if name === 'inventory'}
			<path d="m3 7 9-4 9 4-9 4-9-4z M3 7v10l9 4 9-4V7 M12 11v10" />
		{:else if name === 'details'}
			<path d="M5 7h14 M5 12h14 M5 17h10" />
		{:else if name === 'edit'}
			<path d="m5 15 10-10 4 4-10 10-5 1z M13 7l4 4" />
		{:else if name === 'clock'}
			<circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" />
		{:else if name === 'rail'}
			<path d="M8 3v18 M16 3v18 M5 6h14 M5 12h14 M5 18h14" />
		{:else if name === 'demolish'}
			<path d="M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13" />
		{:else if name === 'dashboard'}
			<path d="M4 13a8 8 0 0 1 16 0" />
			<path d="M12 13l4-3" />
			<path d="M4 17h16" />
		{:else if name === 'policies'}
			<path d="M6 3h9l3 3v15H6z" />
			<path d="M9 9h6" />
			<path d="M9 13h6" />
			<path d="M9 17h4" />
		{:else if name === 'person'}
			<circle cx="12" cy="9" r="3.4" /><path d="M5 20c1.6-4 12.8-4 14 0" />
		{:else if name === 'staff'}
			<circle cx="9" cy="8" r="3.2" />
			<path d="M3 19c1.4-4 10.6-4 12 0" />
			<path d="M16 8.5a3 3 0 0 1 0 5.4" />
			<path d="M18 19c-.3-1.6-1-2.7-2-3.4" />
		{:else if name === 'stores'}
			<path d="M4 9h16v11H4z" />
			<path d="M4 9l2-4h12l2 4" />
			<path d="M9 20v-6h6v6" />
		{:else if name === 'decisions'}
			<path d="M12 4v6" />
			<path d="M12 10 6 20" />
			<path d="M12 10l6 10" />
			<circle cx="12" cy="4" r="1.6" />
		{:else if name === 'reports'}
			<path d="M4 20V6" />
			<path d="M4 20h16" />
			<path d="M8 20v-6" />
			<path d="M13 20V9" />
			<path d="M18 20v-9" />
		{:else if name === 'productChains'}
			<circle cx="6" cy="6" r="2.4" />
			<circle cx="18" cy="12" r="2.4" />
			<circle cx="7" cy="18" r="2.4" />
			<path d="M8 7.4 15.8 11" />
			<path d="M16.2 13.8 9 17" />
		{:else if name === 'finance'}
			<ellipse cx="12" cy="6.5" rx="7" ry="2.6" />
			<path d="M5 6.5v11c0 1.5 3.1 2.6 7 2.6s7-1.1 7-2.6v-11" />
			<path d="M5 12c0 1.5 3.1 2.6 7 2.6s7-1.1 7-2.6" />
		{:else if name === 'logistics'}
			<path d="M3 16V8h10v8z" />
			<path d="M13 11h4l3 3v2h-7z" />
			<circle cx="7" cy="18" r="1.8" />
			<circle cx="17" cy="18" r="1.8" />
		{:else if name === 'retail'}
			<path d="M4 9h16v11H4z" />
			<path d="M4 9l2-4h12l2 4" />
		{:else if name === 'industry'}
			<path d="M4 20V11l5 3V11l5 3V8l6 4v8z" />
		{:else if name === 'world' || name === 'globe'}
			<circle cx="12" cy="12" r="8.5" />
			<path d="M3.5 12h17" />
			<path d="M12 3.5c3 3.4 3 13.1 0 17" />
		{:else if name === 'pause'}
			<rect x="6" y="5" width="4" height="14" rx="1" />
			<rect x="14" y="5" width="4" height="14" rx="1" />
		{:else if name === 'shortcuts'}
			<text x="12" y="18" text-anchor="middle" fill="currentColor" stroke="none" font-size="20"
				>?</text
			>
		{:else if name === 'coin'}
			<circle cx="12" cy="12" r="8" />
			<path d="M12 7.5v9" />
			<path
				d="M14.8 9.4c-.5-.8-1.5-1.2-2.8-1.2-1.6 0-2.8.8-2.8 2 0 2.8 5.5 1.2 5.5 3.9 0 1.2-1.2 2-2.8 2-1.3 0-2.4-.5-3-1.4"
			/>
		{:else if name === 'bank'}
			<path d="M3 9 12 4l9 5" />
			<path d="M5 10v8 M9.5 10v8 M14.5 10v8 M19 10v8" />
			<path d="M3 19h18" />
		{:else if name === 'chart'}
			<path d="M4 20V4 M4 20h16" />
			<path d="M8 20v-6 M13 20V9 M18 20V5" />
		{:else if name === 'sun'}
			<circle cx="12" cy="12" r="4" />
			<path
				d="M12 2v2.5 M12 19.5V22 M2 12h2.5 M19.5 12H22 M4.9 4.9l1.8 1.8 M17.3 17.3l1.8 1.8 M4.9 19.1l1.8-1.8 M17.3 6.7l1.8-1.8"
			/>
		{:else if name === 'star'}
			<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
		{:else if name === 'heart'}
			<path d="M12 20s-7-4.3-7-9.5A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.5C19 15.7 12 20 12 20z" />
		{:else if name === 'smile'}
			<circle cx="12" cy="12" r="8.5" />
			<path d="M8 13.5c1 1.8 2.4 2.5 4 2.5s3-.7 4-2.5" />
			<path d="M9 9.5v1 M15 9.5v1" />
		{:else if name === 'footsteps'}
			<ellipse cx="8" cy="8" rx="2.5" ry="3.8" />
			<ellipse cx="8" cy="16" rx="1.8" ry="1.8" />
			<ellipse cx="16" cy="11" rx="2.5" ry="3.8" />
			<ellipse cx="16" cy="19" rx="1.8" ry="1.8" />
		{:else if name === 'people'}
			<circle cx="9" cy="8" r="3" />
			<path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
			<circle cx="17" cy="9" r="2.4" />
			<path d="M16.5 14.6c2.4.5 4.5 2.3 4.5 5.4" />
		{:else if name === 'crown'}
			<path d="M4 17 2.5 8l5 4L12 6l4.5 6 5-4L20 17z" />
			<path d="M5 20h14" />
		{:else if name === 'box'}
			<path d="m4 8 8-4 8 4v8l-8 4-8-4z" />
			<path d="M4 8l8 4 8-4 M12 12v8" />
		{:else if name === 'truck'}
			<path d="M3 6h11v10H3z" />
			<path d="M14 9h4l3 3v4h-7z" />
			<circle cx="7" cy="18" r="1.8" />
			<circle cx="17" cy="18" r="1.8" />
		{:else if name === 'ship'}
			<path d="M3 14h18l-2.5 6h-13z" />
			<path d="M6 14V8h5v6 M11 14V4h6l2 4v6" />
		{:else if name === 'hammer'}
			<path d="m4 20 9-9" />
			<path d="m11 8 4-4 5 5-4 4z" />
			<path d="m13 10 3-3" />
		{:else if name === 'gear'}
			<circle cx="12" cy="12" r="3" />
			<path
				d="M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9l2.1 2.1 M17 17l2.1 2.1 M4.9 19.1 7 17 M17 7l2.1-2.1"
			/>
		{:else if name === 'trophy'}
			<path d="M8 4h8v4a4 4 0 0 1-8 0z" />
			<path d="M8 6H5a3 3 0 0 0 3 3 M16 6h3a3 3 0 0 1-3 3" />
			<path d="M12 12v4 M8 20h8 M10 16h4" />
		{:else if name === 'key'}
			<circle cx="8" cy="8" r="4" />
			<path d="m11 11 8 8 M16 16l2-2 M19 19l2-2" />
		{:else if name === 'music'}
			<path d="M9 18V6l10-2v12" />
			<circle cx="6.5" cy="18" r="2.5" />
			<circle cx="16.5" cy="16" r="2.5" />
		{:else if name === 'sound'}
			<path d="M4 9h3l4-3v12l-4-3H4z" />
			<path d="M15 9a4 4 0 0 1 0 6 M17.5 6.5a7.5 7.5 0 0 1 0 11" />
		{:else if name === 'up'}
			<path d="M12 19V5 M6 11l6-6 6 6" />
		{:else if name === 'down'}
			<path d="M12 5v14 M6 13l6 6 6-6" />
		{:else if name === 'check'}
			<path d="m5 12.5 4.5 4.5L19 7" />
		{:else if name === 'alert'}
			<path d="M12 4v10" />
			<circle cx="12" cy="19" r="1" />
		{:else if name === 'rule-pricing'}
			<path d="M3 12 12 3h8v8l-9 9z" />
			<circle cx="16" cy="8" r="1.5" />
		{:else if name === 'rule-stock'}
			<path d="m4 8 8-4 8 4v8l-8 4-8-4z" />
			<path d="M4 8l8 4 8-4 M12 12v8" />
		{:else if name === 'rule-staffing'}
			<circle cx="9" cy="8" r="3" />
			<path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" />
			<path d="M16 7a3 3 0 0 1 0 5.6 M17 15c2 .7 3.5 2.4 3.5 5" />
		{:else if name === 'rule-marketing'}
			<path d="M4 10h4l10-5v14l-10-5H4z" />
			<path d="M7 14l1 5h3l-1-4.2" />
			<path d="M20 9.5v5" />
		{:else if name === 'rule-service'}
			<circle cx="12" cy="12" r="8.5" />
			<path d="M8 13.5c1 1.8 2.4 2.5 4 2.5s3-.7 4-2.5" />
			<path d="M9 9.5v1 M15 9.5v1" />
		{:else}
			<path d="m8 5 11 7-11 7Z" />
		{/if}
	</svg>
{/if}

<style>
	svg,
	img {
		width: 1.5rem;
		height: 1.5rem;
		flex: 0 0 auto;
	}

	img {
		object-fit: contain;
	}
</style>
