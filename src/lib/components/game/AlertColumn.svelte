<script lang="ts">
	import { asset } from '$app/paths';
	import type {
		AlertColumnEntry,
		AlertEffectsPicture,
		AlertPicture,
		AlertPictureArt,
		AlertReadModel
	} from '$lib/game/alertReadModel';
	import type { GameAlert, GameAlertKind } from '$lib/game/alerts';
	import type { I18nBundle } from '$lib/i18n';
	import type { Attachment } from 'svelte/attachments';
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

	type ActiveList =
		| {
				kind: 'group';
				pictureId: string;
				/** Trigger node identifies the live source entry; a remounted entry gets a new node. */
				anchor: HTMLElement;
				moreAnchor: HTMLElement | null;
		  }
		| { kind: 'more'; anchor: HTMLElement }
		| null;

	let activeList = $state<ActiveList>(null);

	const activeGroup = $derived.by(() => {
		if (activeList?.kind !== 'group') return null;
		const pictureId = activeList.pictureId;
		return (
			model.pictures.find((picture) => picture.id === pictureId) ??
			model.hiddenPictures.find((picture) => picture.id === pictureId) ??
			null
		);
	});

	const activeMorePresent = $derived(model.entries.some((entry) => entry.type === 'more'));
	const activeGroupHidden = $derived(
		activeGroup !== null && model.hiddenPictures.some((picture) => picture.id === activeGroup.id)
	);
	const groupListOpen = $derived(
		activeList?.kind === 'group' && activeGroup !== null && activeList.anchor.isConnected
	);
	const moreListOpen = $derived(
		activeList?.kind === 'more' && activeMorePresent && activeList.anchor.isConnected
	);

	const dismissListOnOutsidePointer: Attachment<HTMLElement> = (node) => {
		return on(window, 'pointerdown', (event) => {
			if (!node.contains(event.target as Node)) {
				activeList = null;
			}
		});
	};

	function entryKey(entry: AlertColumnEntry): string {
		switch (entry.type) {
			case 'picture':
				return `picture:${entry.picture.id}`;
			case 'more':
				return 'more';
			case 'effects':
				return 'effects';
		}
	}

	function alertTone(kind: GameAlertKind): 'danger' | 'warning' | 'info' {
		switch (kind) {
			case 'missedLoanPayment':
			case 'lowCashRunway':
			case 'upcomingLoanPayment':
			case 'covenantRisk':
				return 'info';
			case 'decision':
			case 'event-modifier':
				return 'warning';
			default:
				return 'danger';
		}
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

	function selectPicture(picture: AlertPicture, anchor: HTMLElement): void {
		const first = picture.alerts[0];
		if (!first) return;
		if (picture.alerts.length === 1) {
			activeList = null;
			onSelectAlert(first);
			return;
		}
		const sameOpen =
			activeList?.kind === 'group' && activeList.pictureId === picture.id && groupListOpen;
		activeList = sameOpen
			? null
			: { kind: 'group', pictureId: picture.id, anchor, moreAnchor: null };
	}

	function chooseAlert(alert: GameAlert): void {
		activeList = null;
		onSelectAlert(alert);
	}

	function toggleMore(anchor: HTMLElement): void {
		activeList = moreListOpen ? null : { kind: 'more', anchor };
	}

	function selectHiddenPicture(picture: AlertPicture, anchor: HTMLElement): void {
		const first = picture.alerts[0];
		if (!first) return;
		if (picture.alerts.length === 1) {
			activeList = null;
			onSelectAlert(first);
			return;
		}
		const moreAnchor =
			activeList?.kind === 'more'
				? activeList.anchor
				: activeList?.kind === 'group'
					? activeList.moreAnchor
					: null;
		activeList = { kind: 'group', pictureId: picture.id, anchor, moreAnchor };
	}

	function backToMore(): void {
		if (activeList?.kind === 'group' && activeList.moreAnchor) {
			activeList = { kind: 'more', anchor: activeList.moreAnchor };
		}
	}

	function openEffects(): void {
		activeList = null;
		onOpenEvents();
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

<aside
	class="alert-column"
	aria-label={i18n.t('topBar.alerts')}
	data-frame-part="alert-column"
	{@attach (groupListOpen || moreListOpen) && dismissListOnOutsidePointer}
>
	<p class="alerts-announce" aria-live="polite" role="status">
		{#if model.alertCount > 0}{formatAlertCount(model.alertCount)}{/if}
	</p>

	<div class="alert-column-items">
		{#each model.entries as entry (entryKey(entry))}
			{#if entry.type === 'picture'}
				{@const picture = entry.picture}
				{@const badge = pictureBadge(picture)}
				{@const selected =
					groupListOpen && activeList?.kind === 'group' && activeList.pictureId === picture.id}
				<button
					type="button"
					class={['alert-picture', { selected }]}
					data-tone={alertTone(picture.kind)}
					data-picture-id={picture.id}
					aria-label={pictureLabel(picture)}
					title={pictureLabel(picture)}
					aria-expanded={picture.alerts.length > 1 ? selected : undefined}
					onclick={(event) => selectPicture(picture, event.currentTarget)}
				>
					<span class="alert-art">{@render pictureArt(picture.art)}</span>
					{#if badge !== null}
						<span class="alert-badge" aria-hidden="true">{badge}</span>
					{/if}
				</button>
			{:else if entry.type === 'more'}
				{@const moreLabel = i18n.t('frame.alerts.moreLabel', {
					count: i18n.format.integer(entry.hiddenCount)
				})}
				<button
					type="button"
					class="alert-more"
					aria-label={moreLabel}
					title={moreLabel}
					aria-expanded={moreListOpen}
					onclick={(event) => toggleMore(event.currentTarget)}
				>
					+{i18n.format.integer(entry.hiddenCount)}
				</button>
			{:else}
				{@const picture = entry.picture}
				{@const badge = effectsBadge(picture)}
				<button
					type="button"
					class="alert-picture effects"
					data-tone="warning"
					data-picture-id="effects"
					aria-label={effectsLabel(picture)}
					title={effectsLabel(picture)}
					onclick={openEffects}
				>
					<span class="alert-art">{@render pictureArt(picture.art)}</span>
					{#if badge !== null}
						<span class="alert-badge" aria-hidden="true">{badge}</span>
					{/if}
				</button>
			{/if}
		{/each}
	</div>

	{#if moreListOpen || (groupListOpen && activeGroupHidden)}
		<div
			class="alert-list"
			role="group"
			aria-label={i18n.t('frame.alerts.hiddenList')}
			hidden={!moreListOpen}
		>
			<p class="alert-list-title">{i18n.t('frame.alerts.hiddenList')}</p>
			{#each model.hiddenPictures as picture (picture.id)}
				{@const badge = pictureBadge(picture)}
				<button
					type="button"
					class="alert-list-picture"
					aria-label={pictureLabel(picture)}
					title={pictureLabel(picture)}
					onclick={(event) => selectHiddenPicture(picture, event.currentTarget)}
				>
					<span class="list-art">{@render pictureArt(picture.art)}</span>
					<span class="list-text">{pictureLabel(picture)}</span>
					{#if badge !== null}
						<span class="list-badge" aria-hidden="true">{badge}</span>
					{/if}
				</button>
			{/each}
		</div>
	{/if}

	{#if groupListOpen && activeGroup}
		<div class="alert-list" role="group" aria-label={i18n.t('topBar.alertsList')}>
			{#if activeGroupHidden}
				<button type="button" class="alert-back" onclick={backToMore}>
					{i18n.t('frame.alerts.back')}
				</button>
			{/if}
			{#each activeGroup.alerts as alert (alert.id)}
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
	{/if}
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
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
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
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 5px 0 var(--frame-outline),
			0 12px 22px rgb(0 0 0 / 0.45);
		color: var(--frame-cream);
		font-family: var(--font-ui);
	}

	.alert-list[hidden] {
		display: none;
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
			left: 14px;
			gap: 12px;
			width: 54px;
			min-height: 54px;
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
