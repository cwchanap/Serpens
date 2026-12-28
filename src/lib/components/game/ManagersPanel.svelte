<script lang="ts">
	import { tick } from 'svelte';
	import { asset } from '$app/paths';
	import { getManagerIdsNeedingReview } from '$lib/game/alerts';
	import type { GameState, ManagerDelegation, ManagerPlaybookId } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import DrawerBackButton from './DrawerBackButton.svelte';
	import { keepDrawerFocus } from './drawerFocus.svelte';
	import HudIcon from './HudIcon.svelte';
	import {
		getManagerDelegation,
		getManagerPlaces,
		MANAGER_PLAYBOOKS,
		withPlaybook
	} from './managerDelegationView';
	import ManagerDetails from './ManagerDetails.svelte';
	import StaffFace from './StaffFace.svelte';
	import ToggleSwitch from './ToggleSwitch.svelte';

	interface Props {
		game: GameState;
		i18n: I18nBundle;
		onChange: (delegation: ManagerDelegation) => void;
		onRemove: (managerId: string) => void;
		canUpdate?: boolean;
		disabledReason?: string | null;
	}

	let { game, i18n, onChange, onRemove, canUpdate = true, disabledReason = null }: Props = $props();

	let selectedManagerId = $state<string | null>(null);
	let list = $state<HTMLElement>();

	const needsReview = $derived(new Set(getManagerIdsNeedingReview(game)));
	const managers = $derived(
		game.staff.flatMap((member) => {
			if (member.role !== 'manager') return [];
			const delegation = getManagerDelegation(game, member);
			if (!delegation) return [];
			const place = getManagerPlaces(game, delegation, i18n, canUpdate).find(
				({ selected }) => selected
			);
			return [{ member, delegation, place }];
		})
	);
	const selected = $derived(managers.find(({ member }) => member.id === selectedManagerId));

	keepDrawerFocus(
		() => list,
		() => game,
		() => list?.querySelector<HTMLElement>('.drawer-back') ?? list
	);

	function choosePlaybook(delegation: ManagerDelegation, playbook: ManagerPlaybookId): void {
		if (delegation.playbook === playbook) return;
		const next = withPlaybook(game, delegation, playbook);
		if (next) onChange(next);
	}

	async function backToList(): Promise<void> {
		const managerId = selectedManagerId;
		selectedManagerId = null;
		await tick();
		const card = managerId
			? list?.querySelector<HTMLElement>(`[data-manager="${CSS.escape(managerId)}"] .who`)
			: null;
		card?.focus();
	}
</script>

<div class="managers-panel" data-testid="managers-panel" bind:this={list} tabindex="-1">
	{#if disabledReason && !canUpdate}
		<p role="status">{disabledReason}</p>
	{/if}

	{#if selected}
		<DrawerBackButton label={i18n.t('staffDrawer.back')} onclick={backToList} />
		<ManagerDetails
			{game}
			manager={selected.member}
			delegation={selected.delegation}
			{i18n}
			{onChange}
			{onRemove}
			{canUpdate}
		/>
	{:else}
		{#each managers as { member, delegation, place } (member.id)}
			{@const review = needsReview.has(member.id)}
			{@const detailsLabel = [
				i18n.t('managersPanel.details', { name: member.name, place: place?.name ?? '' }),
				review ? i18n.t('managersPanel.needsReview') : ''
			]
				.filter(Boolean)
				.join('. ')}
			<article aria-label={member.name} data-manager={member.id}>
				<div class="top">
					<button
						type="button"
						class="who"
						aria-label={detailsLabel}
						title={detailsLabel}
						onclick={() => (selectedManagerId = member.id)}
					>
						<StaffFace personId={member.id} crown badge={review ? 'alert' : null} size="62px" />
						<span class="copy">
							<span class="name">{member.name.split(' ')[0]}</span>
							{#if place}
								<span class="place"><img src={asset(place.art)} alt="" />{place.name}</span>
							{/if}
						</span>
						<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg>
					</button>
					<ToggleSwitch
						label={i18n.t('managersPanel.switchFor', { name: member.name })}
						checked={delegation.enabled}
						disabled={!canUpdate}
						onChange={(enabled) => onChange({ ...delegation, enabled })}
					/>
				</div>
				<div
					class={['focus', { off: !delegation.enabled }]}
					role="group"
					aria-label={i18n.t('managersPanel.focusFor', { name: member.name })}
				>
					{#each MANAGER_PLAYBOOKS as playbook (playbook.id)}
						{@const label = i18n.t(`managersPanel.playbooks.${playbook.id}`)}
						<button
							type="button"
							aria-pressed={delegation.playbook === playbook.id}
							aria-label={label}
							title={label}
							disabled={!canUpdate}
							onclick={() => choosePlaybook(delegation, playbook.id)}
						>
							<HudIcon name={playbook.icon} />
						</button>
					{/each}
				</div>
			</article>
		{:else}
			<p>{i18n.t('managersPanel.empty')}</p>
		{/each}
	{/if}
</div>

<style>
	.managers-panel {
		display: grid;
		gap: 0.6rem;
		outline: none;
	}

	p {
		margin: 0;
		color: var(--frame-cream-2);
		font-size: 0.9rem;
	}

	article {
		display: grid;
		gap: 0.75rem;
		padding: 0.9rem;
		border-radius: 14px;
		background: var(--frame-cream);
		color: var(--frame-ink);
	}

	.top {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.who {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 0.6rem;
		min-width: 0;
		padding: 0.5rem 0.25rem 0.25rem;
		border: 0;
		border-radius: 11px;
		background: none;
		color: inherit;
		text-align: left;
	}

	.who:hover {
		background: var(--frame-cream-2);
	}

	.copy {
		display: grid;
		flex: 1;
		gap: 0.15rem;
		min-width: 0;
	}

	.name {
		font-family: var(--font-display);
		font-size: 1.25rem;
		line-height: 1.1;
	}

	.place {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		color: var(--frame-ink-2);
		font-size: 0.85rem;
		font-weight: 600;
	}

	.place img {
		width: 1.4rem;
		height: 1.4rem;
		object-fit: contain;
	}

	svg {
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: var(--frame-ink-2);
		stroke-width: 2.6;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.focus {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 0.45rem;
	}

	.focus.off {
		opacity: 0.55;
	}

	.focus button {
		display: grid;
		place-items: center;
		height: 50px;
		padding: 0;
		border: 0;
		border-radius: 11px;
		background: var(--frame-cream-2);
	}

	.focus button:hover:not(:disabled, [aria-pressed='true']) {
		background: var(--frame-cream-3);
	}

	.focus button[aria-pressed='true'] {
		background: #cfe8d0;
		box-shadow: inset 0 0 0 3px var(--action-green);
	}

	.focus button:disabled {
		cursor: not-allowed;
	}

	.focus :global(img) {
		width: 32px;
		height: 32px;
	}
</style>
