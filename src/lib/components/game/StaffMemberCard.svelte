<script lang="ts">
	import { tick } from 'svelte';
	import { getStoreArt } from '$lib/assets/gameArt';
	import { getStoreOrdinal } from '$lib/game/state';
	import {
		canPromoteStaff,
		getStaffTrainingFee,
		getStaffXpForLevel,
		MAX_STAFF_LEVEL
	} from '$lib/game/staffLeveling';
	import type { StaffMember, Store } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { storeDisplayName } from '$lib/i18n/gameCopy';
	import HudIcon from './HudIcon.svelte';
	import PlacePicker, { type PlaceOption } from './PlacePicker.svelte';
	import RatingBar from './RatingBar.svelte';
	import StaffFace from './StaffFace.svelte';

	interface Props {
		member: StaffMember;
		stores: Store[];
		cash: number;
		i18n: I18nBundle;
		onAssign: (staffId: string, storeId: string) => void;
		onUnassign: (staffId: string) => void;
		onRelease: (staffId: string) => void;
		onPromote: (staffId: string) => void;
		canAssign: boolean;
		canUnassign: boolean;
		canRelease: boolean;
		canPromote: boolean;
	}

	let {
		member,
		stores,
		cash,
		i18n,
		onAssign,
		onUnassign,
		onRelease,
		onPromote,
		canAssign,
		canUnassign,
		canRelease,
		canPromote
	}: Props = $props();

	let confirmingRelease = $state(false);
	let releaseButton = $state<HTMLButtonElement>();

	const assigned = $derived(member.assignedStoreId !== null);
	const atMaxLevel = $derived(member.level >= MAX_STAFF_LEVEL);
	const promotionFee = $derived(getStaffTrainingFee(member.level));
	const releasable = $derived(canRelease && !assigned);
	const places = $derived(
		stores.map((store): PlaceOption => {
			const ordinal = getStoreOrdinal(stores, store.id);
			const selected = store.id === member.assignedStoreId;
			return {
				id: store.id,
				art: getStoreArt(store.archetypeId).path,
				tag: `#${i18n.format.integer(ordinal)}`,
				name: storeDisplayName(store, ordinal, i18n),
				selected,
				disabled: !canAssign && !selected
			};
		})
	);

	async function keepMember(): Promise<void> {
		confirmingRelease = false;
		await tick();
		releaseButton?.focus();
	}
</script>

<article class="member" aria-label={member.name} data-staff-member={member.id}>
	<div class="who">
		<StaffFace personId={member.id} crown={member.role === 'manager'} size="104px" shape="square" />
		<div>
			<h3>{member.name}</h3>
			<p>
				{i18n.t('staffDrawer.roleAndLevel', {
					role: i18n.t(`staffPanel.role.${member.role}`),
					level: i18n.format.integer(member.level)
				})}
			</p>
			<p class="salary">
				<HudIcon name="coin" />
				{i18n.t('staffPanel.salaryPerMonth', {
					salary: i18n.format.currency(member.monthlySalary)
				})}
			</p>
		</div>
	</div>

	<div class="bars">
		<RatingBar
			icon="star"
			label={i18n.t('staffPanel.metrics.skill')}
			value={member.skill}
			text={i18n.format.integer(member.skill)}
		/>
		<RatingBar
			icon="heart"
			tone="red"
			label={i18n.t('staffPanel.metrics.morale')}
			value={member.morale}
			text={i18n.format.integer(member.morale)}
		/>
		<RatingBar
			icon="up"
			tone="blue"
			label={i18n.t('staffDrawer.experience')}
			value={atMaxLevel ? 1 : member.xp}
			max={atMaxLevel ? 1 : getStaffXpForLevel(member.level)}
			text={atMaxLevel
				? i18n.t('staffDrawer.maxLevel')
				: i18n.t('staffDrawer.experienceProgress', {
						current: i18n.format.integer(member.xp),
						required: i18n.format.integer(getStaffXpForLevel(member.level))
					})}
		/>
	</div>

	{#if !atMaxLevel}
		<button
			type="button"
			class="promote"
			disabled={!canPromote || !canPromoteStaff(member) || cash < promotionFee}
			aria-label={i18n.t('staffDrawer.promoteLabel', {
				name: member.name,
				level: i18n.format.integer(member.level + 1),
				cost: i18n.format.currency(promotionFee)
			})}
			onclick={() => onPromote(member.id)}
		>
			<HudIcon name="up" />
			{i18n.t('staffDrawer.promote', { cost: i18n.format.currency(promotionFee) })}
		</button>
	{/if}

	{#if places.length > 0}
		<section>
			<h4>{i18n.t('staffDrawer.worksAt')}</h4>
			<PlacePicker
				label={i18n.t('staffDrawer.storeFor', { name: member.name })}
				{places}
				onSelect={(storeId) => {
					confirmingRelease = false;
					onAssign(member.id, storeId);
				}}
			/>
		</section>
	{/if}

	{#if confirmingRelease && releasable}
		<div class="confirm" role="group" aria-label={i18n.t('staffDrawer.release')}>
			<p>{i18n.t('staffDrawer.confirmRelease', { name: member.name })}</p>
			<button type="button" class="release" onclick={() => onRelease(member.id)}>
				{i18n.t('staffDrawer.release')}
			</button>
			<button type="button" {@attach (node) => node.focus()} onclick={keepMember}>
				{i18n.t('staffDrawer.keep')}
			</button>
		</div>
	{:else}
		<div class="leave">
			<button
				type="button"
				disabled={!assigned || !canUnassign}
				aria-label={i18n.t('staffDrawer.unassignLabel', { name: member.name })}
				onclick={() => onUnassign(member.id)}
			>
				{i18n.t('staffDrawer.unassign')}
			</button>
			{#if canRelease}
				<button
					bind:this={releaseButton}
					type="button"
					class="release"
					disabled={!releasable}
					title={assigned ? i18n.t('staffDrawer.unassignFirst') : undefined}
					aria-label={i18n.t('staffDrawer.releaseLabel', { name: member.name })}
					onclick={() => (confirmingRelease = true)}
				>
					{i18n.t('staffDrawer.release')}
				</button>
			{/if}
		</div>
	{/if}
</article>

<style>
	.member {
		display: grid;
		gap: 0.85rem;
		padding: 0.9rem;
		border-radius: 14px;
		background: var(--frame-cream);
		color: var(--frame-ink);
	}

	.who {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		min-width: 0;
	}

	h3,
	h4,
	p {
		margin: 0;
	}

	h4 {
		font-size: 0.95rem;
		font-weight: 700;
	}

	section {
		display: grid;
		gap: 0.45rem;
	}

	h3 {
		font-family: var(--font-display);
		font-size: 1.45rem;
		font-weight: 400;
		line-height: 1.1;
	}

	.who p {
		margin-top: 0.25rem;
		color: var(--frame-ink-2);
		font-size: 0.9rem;
		font-weight: 600;
	}

	.who .salary {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--frame-ink);
		font-weight: 700;
	}

	.salary :global(img),
	.promote :global(img) {
		width: 1.2rem;
		height: 1.2rem;
	}

	.bars {
		display: grid;
		gap: 0.4rem;
	}

	button {
		min-height: 2.75rem;
		padding: 0 0.8rem;
		border: 0;
		border-radius: 11px;
		background: var(--frame-cream-3);
		color: var(--frame-ink);
		font-weight: 700;
	}

	button:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.promote {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		background: linear-gradient(var(--action-green), var(--action-green-dark));
		color: #fff;
	}

	.release {
		background: linear-gradient(var(--action-red), var(--action-red-dark));
		color: #fff;
	}

	.leave,
	.confirm {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.5rem;
	}

	.leave button:only-child {
		grid-column: 1 / -1;
	}

	.confirm p {
		grid-column: 1 / -1;
		font-weight: 600;
	}
</style>
