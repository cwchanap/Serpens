<script lang="ts">
	import type { GameState, ManagerDelegation, StaffMember } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import {
		describeManagerChange,
		getManagerPlaces,
		getRecentManagerActions,
		MANAGER_PLAYBOOKS
	} from './managerDelegationView';
	import PlacePicker from './PlacePicker.svelte';
	import StaffFace from './StaffFace.svelte';
	import ToggleSwitch from './ToggleSwitch.svelte';

	interface Props {
		game: GameState;
		manager: StaffMember;
		delegation: ManagerDelegation;
		i18n: I18nBundle;
		onChange: (delegation: ManagerDelegation) => void;
		onRemove: (managerId: string) => void;
		canUpdate: boolean;
	}

	let { game, manager, delegation, i18n, onChange, onRemove, canUpdate }: Props = $props();

	const places = $derived(getManagerPlaces(game, delegation, i18n, canUpdate));
	const playbook = $derived(MANAGER_PLAYBOOKS.find(({ id }) => id === delegation.playbook));
	const actions = $derived(getRecentManagerActions(game, manager.id));
	const committed = $derived(
		game.managerDelegations.some(({ managerId }) => managerId === manager.id)
	);

	function choosePlace(id: string): void {
		const place = places.find((candidate) => candidate.id === id);
		if (place) onChange({ ...delegation, scope: place.scope });
	}
</script>

<article aria-label={manager.name} data-manager-details={manager.id}>
	<div class="who">
		<StaffFace personId={manager.id} crown size="62px" />
		<div>
			<h3>{manager.name}</h3>
			<p>{i18n.t(`managersPanel.playbooks.${delegation.playbook}`)}</p>
		</div>
	</div>

	<section>
		<h4>{i18n.t('managersPanel.runs')}</h4>
		<PlacePicker
			label={i18n.t('managersPanel.placeFor', { name: manager.name })}
			{places}
			onSelect={choosePlace}
		/>
	</section>

	<section>
		<h4>{i18n.t('managersPanel.mayChange')}</h4>
		{#each playbook?.authorities ?? [] as domain (domain)}
			{@const domainLabel = i18n.t(`managersPanel.authorities.${domain}`)}
			<div class="authority">
				<span>{domainLabel}</span>
				<ToggleSwitch
					label={i18n.t('managersPanel.authorityFor', { domain: domainLabel, name: manager.name })}
					checked={delegation.authority[domain]}
					disabled={!canUpdate}
					onChange={(allowed) =>
						onChange({
							...delegation,
							authority: { ...delegation.authority, [domain]: allowed }
						})}
				/>
			</div>
		{/each}
	</section>

	<section>
		<h4>{i18n.t('managersPanel.history.title')}</h4>
		{#if actions.length > 0}
			<ul>
				{#each actions as record (record.id)}
					<li data-outcome={record.outcome}>
						<b>{i18n.t(`managersPanel.history.outcomes.${record.outcome}`)}</b>
						<span>{i18n.t(`managersPanel.history.reasons.${record.reason}`)}</span>
						<small>{describeManagerChange(record.change, i18n)}</small>
					</li>
				{/each}
			</ul>
		{:else}
			<p>{i18n.t('managersPanel.history.empty')}</p>
		{/if}
	</section>

	<button
		type="button"
		disabled={!canUpdate || !committed}
		aria-label={i18n.t('managersPanel.resetFor', { name: manager.name })}
		onclick={() => onRemove(manager.id)}
	>
		{i18n.t('managersPanel.reset')}
	</button>
</article>

<style>
	article {
		display: grid;
		gap: 1rem;
		padding: 0.9rem;
		border-radius: 14px;
		background: var(--frame-cream);
		color: var(--frame-ink);
	}

	.who {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		padding-top: 0.4rem;
	}

	h3,
	h4,
	p {
		margin: 0;
	}

	h3 {
		font-family: var(--font-display);
		font-size: 1.35rem;
		font-weight: 400;
		line-height: 1.1;
	}

	h4 {
		font-size: 0.95rem;
		font-weight: 700;
	}

	p,
	small {
		color: var(--frame-ink-2);
		font-size: 0.88rem;
	}

	section {
		display: grid;
		gap: 0.45rem;
	}

	.authority {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0.25rem 0.35rem 0.25rem 0.7rem;
		border-radius: 11px;
		background: var(--frame-cream-2);
		font-weight: 600;
	}

	ul {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		padding: 0.45rem 0.7rem;
		border-left: 4px solid var(--action-red);
		border-radius: 8px;
		background: var(--frame-cream-2);
		font-size: 0.9rem;
	}

	li[data-outcome='applied'] {
		border-color: var(--action-green);
	}

	small {
		flex-basis: 100%;
	}

	article > button {
		min-height: 2.75rem;
		border: 0;
		border-radius: 11px;
		background: var(--frame-cream-3);
		color: var(--frame-ink);
		font-weight: 700;
	}

	article > button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}
</style>
