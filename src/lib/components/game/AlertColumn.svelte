<script lang="ts">
	import { asset } from '$app/paths';
	import { tick } from 'svelte';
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

	// One registry per list level keeps only one disclosure open at that level
	// across pointer and keyboard activation. Top-level: visible groups and +N.
	// Hidden rows: nested groups inside the +N list.
	class DisclosureGroup {
		active: ListDisclosure | null = null;

		activate(disclosure: ListDisclosure): void {
			const previous = this.active;
			if (previous !== null && previous !== disclosure) previous.close();
			this.active = disclosure;
		}

		deactivate(disclosure: ListDisclosure): void {
			if (this.active === disclosure) this.active = null;
		}

		closeActive(): void {
			this.active?.close();
		}
	}

	// One instance is created per keyed model entry (visible picture, +N entry,
	// hidden picture row). When that entry leaves its list, the instance and its
	// open state go with it, so stale lists cannot reopen on a later return.
	class ListDisclosure {
		open = $state(false);
		trigger: HTMLElement | null = null;
		readonly group: DisclosureGroup;
		readonly alertCount: (() => number) | null;
		node: HTMLElement | null = null;
		focusInside = false;

		constructor(group: DisclosureGroup, alertCount: (() => number) | null = null) {
			this.group = group;
			this.alertCount = alertCount;
		}

		readonly dismissible: Attachment<HTMLElement> = (node) => {
			this.node = node;
			const detachFocus = on(window, 'focusin', (event) => {
				this.focusInside = node.contains(event.target as Node);
			});
			const detachPointer = on(window, 'pointerdown', (event) => {
				if (this.open && !node.contains(event.target as Node)) {
					this.close();
				}
			});
			// Handled here, innermost list first, so the page does not open its menu.
			const detachEscape = on(node, 'keydown', (event) => {
				if (event.key !== 'Escape' || !this.open) return;
				event.preventDefault();
				event.stopPropagation();
				this.close();
				this.focusAfterRender(':scope > button');
			});
			return () => {
				detachFocus();
				detachPointer();
				detachEscape();
				this.focusInside = false;
				if (this.node === node) this.node = null;
			};
		};

		toggle(): void {
			if (this.open) this.close();
			else this.show();
		}

		show(): void {
			this.group.activate(this);
			this.open = true;
			// WebKit does not focus a clicked button, and Escape needs focus in here.
			this.focusTrigger();
		}

		close(): void {
			this.open = false;
			this.group.deactivate(this);
		}

		focusTrigger(): void {
			this.node?.querySelector<HTMLElement>(':scope > button')?.focus({ preventScroll: true });
		}

		/** Close, keeping focus on the trigger so a panel opened next can return it. */
		closeToTrigger(): void {
			this.close();
			this.focusTrigger();
		}

		focusAfterRender(selector: string): void {
			const activeBeforeRender = document.activeElement;
			void tick().then(() => {
				const node = this.node;
				if (!node?.isConnected) return;
				const active = document.activeElement;
				// Replaced controls reset focus to body; a different connected element
				// means another handler claimed focus while the render was pending.
				const resetByRender =
					activeBeforeRender instanceof HTMLElement &&
					!activeBeforeRender.isConnected &&
					active === document.body;
				if (active !== activeBeforeRender && !resetByRender) return;
				node.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
			});
		}
	}

	const primaryDisclosures = new DisclosureGroup();
	const hiddenDisclosures = new DisclosureGroup();

	// Focus moving out of the column (e.g. to the map switch) must not leave an open list above it.
	const dismissOnFocusLeave: Attachment<HTMLElement> = (node) => {
		return on(node, 'focusout', (event) => {
			const next = event.relatedTarget;
			if (!(next instanceof Node) || node.contains(next)) return;
			primaryDisclosures.closeActive();
			hiddenDisclosures.closeActive();
		});
	};

	// A live update can turn an open group into a single alert; close it and keep focus reachable.
	$effect.pre(() => {
		const entries = model.entries;
		if (entries.length === 0 && !primaryDisclosures.active && !hiddenDisclosures.active) return;
		for (const group of [primaryDisclosures, hiddenDisclosures]) {
			const active = group.active;
			if (!active?.node?.isConnected) continue;
			const count = active.alertCount?.();
			if (count === undefined || count > 1) continue;
			const hadFocus =
				active.focusInside ||
				(document.activeElement instanceof HTMLElement &&
					active.node.contains(document.activeElement));
			active.close();
			if (hadFocus) active.focusAfterRender(':scope > button');
		}
	});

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
			case 'lowCashRunway':
				return 'danger';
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

	function withDaysLeft(label: string, daysLeft: number | null): string {
		if (daysLeft === null) return label;
		return i18n.t(daysLeft === 1 ? 'frame.alerts.daysLeft.one' : 'frame.alerts.daysLeft.other', {
			label,
			count: i18n.format.integer(daysLeft)
		});
	}

	function pictureLabel(picture: AlertPicture): string {
		const first = picture.alerts[0];
		if (!first) return i18n.t('topBar.alerts');
		const message = alertText(first);
		const label =
			picture.count > 1
				? i18n.t('frame.alerts.groupLabel', {
						message,
						count: i18n.format.integer(picture.count)
					})
				: message;
		if (picture.count === 1 || picture.subject.kind === 'bank') {
			return withDaysLeft(label, picture.daysLeft);
		}
		return label;
	}

	function pictureBadge(picture: AlertPicture): string | null {
		if (picture.subject.kind === 'bank' && picture.daysLeft !== null) {
			return i18n.format.integer(picture.daysLeft);
		}
		if (picture.count > 1) return i18n.format.integer(picture.count);
		if (picture.daysLeft !== null) return i18n.format.integer(picture.daysLeft);
		return null;
	}

	function effectsLabel(picture: AlertEffectsPicture): string {
		const label = i18n.t('frame.alerts.effectsLabel', {
			count: i18n.format.integer(picture.activeCount)
		});
		return picture.activeCount > 1 ? label : withDaysLeft(label, picture.daysLeft);
	}

	function effectsBadge(picture: AlertEffectsPicture): string | null {
		if (picture.activeCount > 1) return i18n.format.integer(picture.activeCount);
		if (picture.daysLeft !== null) return i18n.format.integer(picture.daysLeft);
		return null;
	}

	function selectPicture(picture: AlertPicture, disclosure: ListDisclosure): void {
		const first = picture.alerts[0];
		if (!first) return;
		if (picture.alerts.length === 1) {
			disclosure.close();
			disclosure.group.closeActive();
			onSelectAlert(first);
			return;
		}
		disclosure.toggle();
	}

	function chooseAlert(alert: GameAlert, closeList: () => void): void {
		closeList();
		onSelectAlert(alert);
	}

	function selectHiddenPicture(
		picture: AlertPicture,
		disclosure: ListDisclosure,
		closeMore: () => void
	): void {
		const first = picture.alerts[0];
		if (!first) return;
		if (picture.alerts.length === 1) {
			disclosure.close();
			closeMore();
			onSelectAlert(first);
			return;
		}
		disclosure.toggle();
		if (disclosure.open) disclosure.focusAfterRender('.alert-back');
	}

	function openEffects(): void {
		primaryDisclosures.closeActive();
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

{#snippet groupList(picture: AlertPicture, closeList: () => void, back: (() => void) | null)}
	<div class="alert-list group-list" role="group" aria-label={i18n.t('topBar.alertsList')}>
		{#if back}
			<button type="button" class="alert-back" onclick={back}>
				{i18n.t('frame.alerts.back')}
			</button>
		{/if}
		{#each picture.alerts as alert (alert.id)}
			<button
				type="button"
				class="alert-row"
				aria-label={alertText(alert)}
				title={alertText(alert)}
				onclick={() => chooseAlert(alert, closeList)}
			>
				{alertText(alert)}
			</button>
		{/each}
	</div>
{/snippet}

<aside
	class="alert-column"
	aria-label={i18n.t('topBar.alerts')}
	data-frame-part="alert-column"
	{@attach dismissOnFocusLeave}
>
	<p class="alerts-announce" aria-live="polite" role="status">
		{#if model.alertCount > 0}{formatAlertCount(model.alertCount)}{/if}
	</p>

	<div class="alert-column-items">
		{#each model.entries as entry (entryKey(entry))}
			{#if entry.type === 'picture'}
				{@const picture = entry.picture}
				{@const badge = pictureBadge(picture)}
				{@const disclosure = new ListDisclosure(primaryDisclosures, () => picture.alerts.length)}
				<div class="alert-disclosure" {@attach disclosure.dismissible}>
					<button
						type="button"
						class={['alert-picture', { selected: disclosure.open }]}
						data-tone={alertTone(picture.kind)}
						data-picture-id={picture.id}
						aria-label={pictureLabel(picture)}
						title={pictureLabel(picture)}
						aria-expanded={picture.alerts.length > 1 ? disclosure.open : undefined}
						onclick={(event) => {
							disclosure.trigger = event.currentTarget;
							selectPicture(picture, disclosure);
						}}
					>
						<span class="alert-art">{@render pictureArt(picture.art)}</span>
						{#if badge !== null}
							<span class="alert-badge" aria-hidden="true">{badge}</span>
						{/if}
					</button>
					{#if disclosure.open}
						{@render groupList(picture, () => disclosure.closeToTrigger(), null)}
					{/if}
				</div>
			{:else if entry.type === 'more'}
				{@const moreLabel = i18n.t('frame.alerts.moreLabel', {
					count: i18n.format.integer(entry.hiddenCount)
				})}
				{@const disclosure = new ListDisclosure(primaryDisclosures)}
				<div class="alert-disclosure" {@attach disclosure.dismissible}>
					<button
						type="button"
						class="alert-more"
						aria-label={moreLabel}
						title={moreLabel}
						aria-expanded={disclosure.open}
						onclick={(event) => {
							disclosure.trigger = event.currentTarget;
							disclosure.toggle();
						}}
					>
						+{i18n.format.integer(entry.hiddenCount)}
					</button>
					{#if disclosure.open}
						<div
							class="alert-list hidden-list"
							role="group"
							aria-label={i18n.t('frame.alerts.hiddenList')}
						>
							<p class="alert-list-title">{i18n.t('frame.alerts.hiddenList')}</p>
							{#each entry.pictures as picture (picture.id)}
								{@const badge = pictureBadge(picture)}
								{@const rowDisclosure = new ListDisclosure(
									hiddenDisclosures,
									() => picture.alerts.length
								)}
								<div class="alert-disclosure" {@attach rowDisclosure.dismissible}>
									{#if rowDisclosure.open}
										{@render groupList(
											picture,
											() => {
												rowDisclosure.close();
												disclosure.closeToTrigger();
											},
											() => {
												rowDisclosure.close();
												rowDisclosure.focusAfterRender('.alert-list-picture');
											}
										)}
									{:else}
										<button
											type="button"
											class="alert-list-picture"
											aria-label={pictureLabel(picture)}
											title={pictureLabel(picture)}
											aria-expanded={picture.alerts.length > 1 ? rowDisclosure.open : undefined}
											onclick={() =>
												selectHiddenPicture(picture, rowDisclosure, () =>
													disclosure.closeToTrigger()
												)}
										>
											<span class="list-art">{@render pictureArt(picture.art)}</span>
											<span class="list-text">{pictureLabel(picture)}</span>
											{#if badge !== null}
												<span class="list-badge" aria-hidden="true">{badge}</span>
											{/if}
										</button>
									{/if}
								</div>
							{/each}
						</div>
					{/if}
				</div>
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

	/* Shells sit at z-index 40; an open list must clear them while staying below modals. */
	.alert-column:has(.alert-list) {
		z-index: 41;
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

	@media (max-width: 600px), (max-width: 1140px) and (max-height: 480px) {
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
