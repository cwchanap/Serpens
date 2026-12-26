<script lang="ts">
	import { asset } from '$app/paths';
	import type {
		AlertEffectsPicture,
		AlertPicture,
		AlertPictureArt,
		AlertReadModel
	} from '$lib/game/alertReadModel';
	import { ALERT_KIND_TABLE, type GameAlert } from '$lib/game/alerts';
	import type { I18nBundle } from '$lib/i18n';
	import { tick } from 'svelte';
	import { on } from 'svelte/events';
	import HudIcon from './HudIcon.svelte';
	import StaffPortrait from './StaffPortrait.svelte';

	interface Props {
		i18n: I18nBundle;
		model: AlertReadModel;
		onSelectAlert: (alert: GameAlert) => void;
		onOpenEvents: () => void;
	}

	let { i18n, model, onSelectAlert, onOpenEvents }: Props = $props();

	let column: HTMLElement;
	let primary = $state<HTMLButtonElement | null>(null);
	let nested = $state<HTMLButtonElement | null>(null);

	function closeLists() {
		nested = null;
		primary = null;
	}

	// Keyed buttons survive live updates. Forget a trigger when its picture
	// leaves this level, even if the same picture appears again later.
	function clearOnRemove(button: HTMLButtonElement) {
		return () => {
			if (button === primary) closeLists();
			if (button === nested) nested = null;
		};
	}

	function dismissOutside(event: Event) {
		if (primary && !column.contains(event.target as Node)) closeLists();
	}

	async function back() {
		const trigger = nested ?? primary;
		if (nested) nested = null;
		else primary = null;
		await tick();
		trigger?.focus({ preventScroll: true });
	}

	function handleEscape(node: HTMLElement) {
		return on(node, 'keydown', (event) => {
			if (event.key !== 'Escape' || event.defaultPrevented || !primary) return;
			event.preventDefault();
			event.stopPropagation();
			void back();
		});
	}

	function toggle(button: HTMLButtonElement) {
		nested = null;
		primary = primary === button ? null : button;
		button.focus({ preventScroll: true });
	}

	function formatAlertCount(count: number): string {
		return i18n.t(count === 1 ? 'topBar.alertCount.one' : 'topBar.alertCount.other', {
			count: i18n.format.integer(count)
		});
	}

	function alertText(alert: GameAlert): string {
		return alert.message && alert.message.length > 0 ? alert.message : i18n.t('topBar.alerts');
	}

	function pictureLabel(picture: AlertPicture): string {
		const first = picture.alerts[0];
		if (!first) return i18n.t('topBar.alerts');
		const message = alertText(first);
		return picture.count > 1
			? i18n.t('frame.alerts.groupLabel', {
					message,
					count: i18n.format.integer(picture.count)
				})
			: message;
	}

	function pictureBadge(picture: AlertPicture): string | null {
		if (picture.count > 1) return i18n.format.integer(picture.count);
		if (picture.daysLeft !== null) return i18n.format.integer(picture.daysLeft);
		return null;
	}

	function effectsLabel(picture: AlertEffectsPicture): string {
		return i18n.t('frame.alerts.effectsLabel', {
			count: i18n.format.integer(picture.activeCount)
		});
	}

	function effectsBadge(picture: AlertEffectsPicture): string | null {
		if (picture.activeCount > 1) return i18n.format.integer(picture.activeCount);
		if (picture.daysLeft !== null) return i18n.format.integer(picture.daysLeft);
		return null;
	}

	function chooseAlert(alert: GameAlert) {
		closeLists();
		onSelectAlert(alert);
	}
</script>

{#snippet pictureArt(art: AlertPictureArt)}
	{#if art.kind === 'image'}
		<img class="alert-image" src={asset(art.path)} alt="" />
	{:else if art.kind === 'portrait'}
		<StaffPortrait personId={art.personId} />
	{:else}
		<HudIcon name={art.name} />
	{/if}
{/snippet}

{#snippet groupList(picture: AlertPicture, showBack = false)}
	<div class="alert-list group-list" role="group" aria-label={i18n.t('topBar.alertsList')}>
		{#if showBack}
			<button
				type="button"
				class="alert-back"
				onclick={back}
				{@attach (node) => node.focus({ preventScroll: true })}
			>
				{i18n.t('frame.alerts.back')}
			</button>
		{/if}
		{#each picture.alerts as alert (alert.id)}
			<button
				type="button"
				class="alert-row"
				aria-label={alertText(alert)}
				title={alertText(alert)}
				onclick={() => chooseAlert(alert)}
			>
				{alertText(alert)}
			</button>
		{/each}
	</div>
{/snippet}

<svelte:window onpointerdown={dismissOutside} onfocusin={dismissOutside} />

<aside
	class="alert-column"
	aria-label={i18n.t('topBar.alerts')}
	data-frame-part="alert-column"
	bind:this={column}
	{@attach handleEscape}
>
	<p class="alerts-announce" aria-live="polite" role="status">
		{#if model.alertCount > 0}{formatAlertCount(model.alertCount)}{/if}
	</p>

	<div class="alert-column-items">
		{#each model.pictures as picture (picture.id)}
			{@const open = primary?.dataset.pictureId === picture.id}
			{@const badge = pictureBadge(picture)}
			{@const grouped = picture.alerts.length > 1}
			<div class="alert-disclosure">
				<button
					type="button"
					class={['alert-picture', { selected: open }]}
					data-tone={ALERT_KIND_TABLE[picture.kind].tone}
					data-picture-id={picture.id}
					aria-label={pictureLabel(picture)}
					title={pictureLabel(picture)}
					aria-expanded={grouped ? open : undefined}
					{@attach grouped ? clearOnRemove : undefined}
					onclick={(event) =>
						grouped ? toggle(event.currentTarget) : chooseAlert(picture.alerts[0])}
				>
					<span class="alert-art">{@render pictureArt(picture.art)}</span>
					{#if badge !== null}<span class="alert-badge" aria-hidden="true">{badge}</span>{/if}
				</button>
				{#if open}{@render groupList(picture)}{/if}
			</div>
		{/each}
		{#if model.hiddenPictures.length}
			{@const count = i18n.format.integer(model.hiddenPictures.length)}
			{@const moreLabel = i18n.t('frame.alerts.moreLabel', { count })}
			{@const open = primary !== null && !primary.dataset.pictureId}
			<div class="alert-disclosure">
				<button
					type="button"
					class="alert-more"
					aria-label={moreLabel}
					title={moreLabel}
					aria-expanded={open}
					{@attach clearOnRemove}
					onclick={(event) => toggle(event.currentTarget)}>+{count}</button
				>
				{#if open}
					<div
						class="alert-list hidden-list"
						role="group"
						aria-label={i18n.t('frame.alerts.hiddenList')}
					>
						<p class="alert-list-title">{i18n.t('frame.alerts.hiddenList')}</p>
						{#each model.hiddenPictures as picture (picture.id)}
							{@const badge = pictureBadge(picture)}
							{@const grouped = picture.alerts.length > 1}
							{@const expanded = nested?.dataset.pictureId === picture.id}
							<div class="alert-disclosure">
								<button
									type="button"
									class="alert-list-picture"
									data-picture-id={picture.id}
									aria-label={pictureLabel(picture)}
									title={pictureLabel(picture)}
									aria-expanded={grouped ? expanded : undefined}
									{@attach grouped ? clearOnRemove : undefined}
									onclick={(event) => {
										if (grouped) nested = event.currentTarget;
										else chooseAlert(picture.alerts[0]);
									}}
								>
									<span class="list-art">{@render pictureArt(picture.art)}</span>
									<span class="list-text">{pictureLabel(picture)}</span>
									{#if badge !== null}<span class="list-badge" aria-hidden="true">{badge}</span
										>{/if}
								</button>
								{#if expanded}{@render groupList(picture, true)}{/if}
							</div>
						{/each}
					</div>
				{/if}
			</div>
		{/if}
		{#if model.effects}
			{@const picture = model.effects}
			{@const badge = effectsBadge(picture)}
			<button
				type="button"
				class="alert-picture effects"
				data-tone="warning"
				data-picture-id="effects"
				aria-label={effectsLabel(picture)}
				title={effectsLabel(picture)}
				onclick={() => {
					closeLists();
					onOpenEvents();
				}}
			>
				<span class="alert-art">{@render pictureArt(picture.art)}</span>
				{#if badge !== null}
					<span class="alert-badge" aria-hidden="true">{badge}</span>
				{/if}
			</button>
		{/if}
	</div>
</aside>

<style>
	.alert-column,
	.alert-column * {
		box-sizing: border-box;
	}

	.alert-column {
		position: fixed;
		left: var(--frame-alert-column-left);
		top: var(--frame-edge-top);
		width: var(--frame-alert-column-width);
		min-height: var(--frame-alert-column-width);
		z-index: 30;
		display: grid;
		justify-items: center;
		gap: 14px;
		color: var(--frame-cream);
		font-family: var(--font-ui);
		pointer-events: none;
	}

	.alert-column > * {
		pointer-events: auto;
	}

	.alerts-announce {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		border: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.alert-column-items {
		display: grid;
		justify-items: center;
		gap: 14px;
		pointer-events: none;
	}

	.alert-column-items > * {
		pointer-events: auto;
	}

	.alert-picture {
		position: relative;
		width: 64px;
		height: 64px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: var(--frame-cream);
		box-shadow:
			0 0 0 3px var(--frame-outline),
			0 0 0 6px var(--action-red),
			0 8px 12px rgb(0 0 0 / 0.4);
		color: var(--frame-ink);
		display: grid;
		place-items: center;
		cursor: pointer;
	}

	.alert-picture[data-tone='warning'] {
		box-shadow:
			0 0 0 3px var(--frame-outline),
			0 0 0 6px var(--action-amber),
			0 8px 12px rgb(0 0 0 / 0.4);
	}

	.alert-picture[data-tone='info'] {
		box-shadow:
			0 0 0 3px var(--frame-outline),
			0 0 0 6px var(--action-blue),
			0 8px 12px rgb(0 0 0 / 0.4);
	}

	.alert-picture.selected {
		outline: 3px solid #7fd0f5;
		outline-offset: 4px;
	}

	.alert-art {
		width: 48px;
		height: 48px;
		border-radius: 50%;
		overflow: hidden;
		display: grid;
		place-items: center;
	}

	.alert-art :global(.alert-image) {
		width: 48px;
		height: 48px;
		object-fit: contain;
		display: block;
	}

	.alert-art :global(.hud-icon-image) {
		width: 30px;
		height: 30px;
		object-fit: contain;
	}

	.alert-art :global(svg) {
		width: 30px;
		height: 30px;
	}

	.alert-art :global(.portrait) {
		width: 100%;
		height: 100%;
	}

	.alert-badge {
		position: absolute;
		right: -8px;
		top: -6px;
		min-width: 25px;
		height: 25px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--action-red);
		color: #fff;
		box-shadow: 0 0 0 2px var(--frame-cream);
		display: grid;
		place-items: center;
		font-size: 14px;
		font-weight: 700;
	}

	.alert-picture[data-tone='warning'] .alert-badge {
		background: var(--action-amber);
		color: var(--frame-ink);
	}

	.alert-picture[data-tone='info'] .alert-badge {
		background: var(--action-blue);
	}

	.alert-more {
		width: 64px;
		height: 64px;
		padding: 0;
		border: 3px solid var(--frame-outline);
		border-radius: 50%;
		background: var(--frame-plate-bg);
		box-shadow:
			inset 0 0 0 3px var(--frame-brass),
			0 8px 12px rgb(0 0 0 / 0.4);
		color: var(--frame-cream);
		display: grid;
		place-items: center;
		font: 700 18px var(--font-ui);
		cursor: pointer;
	}

	.alert-list {
		position: fixed;
		left: var(--frame-edge-left);
		top: var(--frame-edge-top);
		z-index: 31;
		display: grid;
		gap: 6px;
		width: min(20rem, calc(100vw - var(--frame-edge-left) - 12px));
		max-height: min(60dvh, calc(100dvh - var(--frame-edge-top) - 12px));
		overflow: auto;
		padding: 10px;
		border: 2px solid var(--frame-outline);
		border-radius: 14px;
		background: var(--frame-plate-bg);
		box-shadow: var(--frame-plate-shadow-raised);
		color: var(--frame-cream);
		font-family: var(--font-ui);
	}

	.alert-list.hidden-list:has(.group-list) {
		width: auto;
		max-height: none;
		overflow: visible;
		padding: 0;
		border: 0;
		background: none;
		box-shadow: none;
		pointer-events: none;
	}

	.alert-list.hidden-list:has(.group-list) .alert-list-picture,
	.alert-list.hidden-list:has(.group-list) > .alert-list-title,
	.alert-list.hidden-list:has(.group-list) > .alert-disclosure:not(:has(.group-list)) {
		display: none;
	}

	.alert-list.group-list {
		pointer-events: auto;
	}

	.alert-disclosure {
		display: contents;
	}

	.alert-list-title {
		margin: 0;
		font-family: var(--font-display);
		font-size: 17px;
		font-weight: 400;
		color: var(--frame-brass-light);
	}

	.alert-row,
	.alert-list-picture {
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 8px 10px;
		border: 2px solid var(--frame-outline);
		border-radius: 10px;
		background: var(--frame-cream);
		color: var(--frame-ink);
		font: 600 13px var(--font-ui);
		text-align: left;
		cursor: pointer;
	}

	.alert-row:hover,
	.alert-row:focus-visible,
	.alert-list-picture:hover,
	.alert-list-picture:focus-visible {
		background: var(--frame-cream-2);
	}

	.list-art {
		width: 32px;
		height: 32px;
		flex: none;
		display: grid;
		place-items: center;
		overflow: hidden;
		border-radius: 50%;
		background: var(--frame-cream-2);
	}

	.list-art :global(.alert-image),
	.list-art :global(.hud-icon-image),
	.list-art :global(svg),
	.list-art :global(.portrait) {
		width: 28px;
		height: 28px;
		object-fit: contain;
	}

	.list-text {
		flex: 1;
		min-width: 0;
	}

	.list-badge {
		flex: none;
		min-width: 22px;
		height: 22px;
		padding: 0 5px;
		border-radius: 999px;
		background: var(--action-red);
		color: #fff;
		display: grid;
		place-items: center;
		font-size: 12px;
		font-weight: 700;
	}

	.alert-back {
		justify-self: start;
		padding: 4px 9px;
		border: 1px solid var(--frame-brass);
		border-radius: 8px;
		background: transparent;
		color: var(--frame-cream);
		font: 700 12px var(--font-ui);
		cursor: pointer;
	}

	button:focus-visible {
		outline: 3px solid #7fd0f5;
		outline-offset: 2px;
	}

	@media (max-width: 600px) {
		.alert-column {
			gap: 12px;
		}

		.alert-column-items {
			gap: 12px;
		}

		.alert-picture {
			width: 54px;
			height: 54px;
			box-shadow:
				0 0 0 3px var(--frame-outline),
				0 0 0 5px var(--action-red),
				0 6px 10px rgb(0 0 0 / 0.4);
		}

		.alert-picture[data-tone='warning'] {
			box-shadow:
				0 0 0 3px var(--frame-outline),
				0 0 0 5px var(--action-amber),
				0 6px 10px rgb(0 0 0 / 0.4);
		}

		.alert-picture[data-tone='info'] {
			box-shadow:
				0 0 0 3px var(--frame-outline),
				0 0 0 5px var(--action-blue),
				0 6px 10px rgb(0 0 0 / 0.4);
		}

		.alert-art {
			width: 40px;
			height: 40px;
		}

		.alert-art :global(.alert-image) {
			width: 40px;
			height: 40px;
		}

		.alert-art :global(.hud-icon-image),
		.alert-art :global(svg) {
			width: 26px;
			height: 26px;
		}

		.alert-badge {
			right: -6px;
			top: -5px;
			min-width: 21px;
			height: 21px;
			font-size: 12px;
		}

		.alert-more {
			width: 54px;
			height: 54px;
			font-size: 15px;
		}

		.alert-list {
			width: min(18rem, calc(100vw - var(--frame-edge-left) - 10px));
		}
	}
</style>
