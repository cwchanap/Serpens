<script lang="ts">
	import { tick } from 'svelte';
	import { asset } from '$app/paths';
	import { getStoreArt } from '$lib/assets/gameArt';
	import { getStoreOrdinal } from '$lib/game/state';
	import {
		calculateMonthlyPayroll,
		getDuplicateHireOrdinals,
		summarizeStoreStaffing
	} from '$lib/game/staffing';
	import { canPromoteStaff } from '$lib/game/staffLeveling';
	import type { HiringCandidate, StaffMember, StaffRole, Store } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import { storeDisplayName } from '$lib/i18n/gameCopy';
	import DrawerBackButton from './DrawerBackButton.svelte';
	import { keepDrawerFocus } from './drawerFocus.svelte';
	import HudIcon from './HudIcon.svelte';
	import RatingBar from './RatingBar.svelte';
	import StaffFace from './StaffFace.svelte';
	import StaffMemberCard from './StaffMemberCard.svelte';

	interface Props {
		stores: Store[];
		staff: StaffMember[];
		hiringCandidates: HiringCandidate[];
		cash: number;
		i18n: I18nBundle;
		onHire: (candidateId: string) => void;
		onAssign: (staffId: string, storeId: string) => void;
		onUnassign: (staffId: string) => void;
		onRelease: (staffId: string) => void;
		onPromote: (staffId: string) => void;
		canHire?: boolean;
		canAssign?: boolean;
		canUnassign?: boolean;
		canRelease?: boolean;
		canPromote?: boolean;
		disabledReason?: string | null;
	}

	let {
		stores,
		staff,
		hiringCandidates,
		cash,
		i18n,
		onHire,
		onAssign,
		onUnassign,
		onRelease,
		onPromote,
		canHire = true,
		canAssign = true,
		canUnassign = true,
		canRelease = true,
		canPromote = true,
		disabledReason = null
	}: Props = $props();

	/** Morale under this shows a warning on the face instead of a smile. */
	const LOW_MORALE = 50;

	type TeamView =
		| { kind: 'member'; staffId: string }
		| { kind: 'spot'; storeId: string; role: StaffRole };

	let view = $state<TeamView | null>(null);
	let list = $state<HTMLElement>();
	let panel = $state<HTMLElement>();

	// The game keeps running beside the drawer, so the shown person or store can
	// disappear; the lookups then fall back to the list.
	const shownMember = $derived.by(() => {
		if (view?.kind !== 'member') return null;
		const { staffId } = view;
		return staff.find((member) => member.id === staffId) ?? null;
	});
	const shownSpot = $derived.by(() => {
		if (view?.kind !== 'spot') return null;
		const { storeId, role } = view;
		const store = stores.find((candidate) => candidate.id === storeId);
		return store ? { store, role } : null;
	});
	const idleStaff = $derived(staff.filter((member) => member.assignedStoreId === null));
	const freeForSpot = $derived(
		shownSpot ? idleStaff.filter((member) => member.role === shownSpot.role) : []
	);
	const teams = $derived(
		stores.map((store) => {
			const summary = summarizeStoreStaffing({ staff }, store);
			const members = staff.filter((member) => member.assignedStoreId === store.id);
			const openSpots = (['manager', 'general'] as const).flatMap((role) =>
				Array.from({ length: summary.shortage[role] }, (_, index) => ({
					key: `${role}-${index}`,
					role
				}))
			);
			return {
				store,
				summary,
				openSpots,
				members: [
					...members.filter((member) => member.role === 'manager'),
					...members.filter((member) => member.role === 'general')
				]
			};
		})
	);
	const hireOrdinals = $derived(getDuplicateHireOrdinals(hiringCandidates));
	// Challenges never allow releasing staff, so that alone needs no notice.
	const restricted = $derived(!canHire || !canAssign || !canUnassign || !canPromote);

	keepDrawerFocus(
		() => panel,
		() => [stores, staff, hiringCandidates, cash],
		() => panel?.querySelector<HTMLElement>('.drawer-back') ?? list
	);

	function firstName(name: string): string {
		return name.split(' ')[0] || name;
	}

	function roleLabel(role: StaffRole): string {
		return i18n.t(`staffPanel.role.${role}`);
	}

	function storeName(store: Store): string {
		return storeDisplayName(store, getStoreOrdinal(stores, store.id), i18n);
	}

	function storeTag(store: Store): string {
		return `#${i18n.format.integer(getStoreOrdinal(stores, store.id))}`;
	}

	function coverageLabel(store: Store, summary: ReturnType<typeof summarizeStoreStaffing>): string {
		return i18n.t('staffPanel.coverage', {
			storeName: storeName(store),
			managerAssigned: i18n.format.integer(summary.assigned.manager),
			managerRequired: i18n.format.integer(summary.requirement.manager),
			generalAssigned: i18n.format.integer(summary.assigned.general),
			generalRequired: i18n.format.integer(summary.requirement.general)
		});
	}

	// Saved markets can hold two candidates with the same name and role, so
	// those hire buttons get an ordinal instead of an internal id.
	function hireLabel(candidate: HiringCandidate): string {
		const label = i18n.t('staffPanel.actionLabels.hire', {
			name: candidate.name,
			role: roleLabel(candidate.role)
		});
		const ordinal = hireOrdinals.get(candidate.id);
		return ordinal === undefined
			? label
			: `${label}${i18n.t('staffPanel.actionLabels.hireDuplicate', { ordinal })}`;
	}

	function memberSummary(member: StaffMember): string {
		return i18n.t('staffDrawer.memberSummary', {
			name: member.name,
			role: roleLabel(member.role),
			level: i18n.format.integer(member.level),
			skill: i18n.format.integer(member.skill),
			morale: i18n.format.integer(member.morale)
		});
	}

	function memberBadge(member: StaffMember): 'up' | 'smile' | 'alert' {
		if (member.morale < LOW_MORALE) return 'alert';
		return canPromoteStaff(member) ? 'up' : 'smile';
	}

	/** Focuses the given person's face, or the list when they have none left. */
	async function backToList(staffId: string | null = null): Promise<void> {
		view = null;
		await tick();
		const face = staffId
			? list?.querySelector<HTMLElement>(`[data-team-member="${CSS.escape(staffId)}"]`)
			: null;
		(face ?? list)?.focus();
	}

	function release(staffId: string): void {
		onRelease(staffId);
		void backToList();
	}

	function fillSpot(staffId: string, storeId: string): void {
		onAssign(staffId, storeId);
		void backToList();
	}
</script>

{#snippet memberFace(member: StaffMember)}
	<button
		type="button"
		class="face-button"
		data-team-member={member.id}
		aria-label={memberSummary(member)}
		title={memberSummary(member)}
		onclick={() => (view = { kind: 'member', staffId: member.id })}
	>
		<StaffFace
			personId={member.id}
			crown={member.role === 'manager'}
			badge={memberBadge(member)}
			size="50px"
		/>
	</button>
{/snippet}

<div class="team-panel" bind:this={panel}>
	{#if disabledReason && restricted}
		<p class="disabled-copy" role="status">{disabledReason}</p>
	{/if}

	{#if shownMember}
		<DrawerBackButton
			label={i18n.t('staffDrawer.back')}
			onclick={() => backToList(shownMember.id)}
		/>
		{#key shownMember.id}
			<StaffMemberCard
				member={shownMember}
				{stores}
				{cash}
				{i18n}
				{onAssign}
				{onUnassign}
				onRelease={release}
				{onPromote}
				{canAssign}
				{canUnassign}
				{canRelease}
				{canPromote}
			/>
		{/key}
	{:else if shownSpot}
		{@const { store, role } = shownSpot}
		<DrawerBackButton label={i18n.t('staffDrawer.back')} onclick={() => backToList()} />
		<section class="card spot" aria-labelledby="open-spot-heading">
			<h3 id="open-spot-heading">
				<img src={asset(getStoreArt(store.archetypeId).path)} alt="" />
				{i18n.t('staffDrawer.spotTitle', { role: roleLabel(role), storeName: storeName(store) })}
			</h3>
			{#each freeForSpot as member (member.id)}
				<button
					type="button"
					class="free-person"
					disabled={!canAssign}
					aria-label={i18n.t('staffDrawer.assignLabel', {
						name: member.name,
						storeName: storeName(store)
					})}
					onclick={() => fillSpot(member.id, store.id)}
				>
					<StaffFace personId={member.id} crown={member.role === 'manager'} />
					<span class="free-name">{firstName(member.name)}</span>
					<HudIcon name="star" />
					<b>{i18n.format.integer(member.skill)}</b>
				</button>
			{:else}
				<p>{i18n.t('staffDrawer.nobodyFree')}</p>
			{/each}
		</section>
	{:else}
		<div class="list" data-testid="team-list" bind:this={list} tabindex="-1">
			<section
				class={['candidates', { many: hiringCandidates.length > 2 }]}
				aria-label={i18n.t('staffPanel.candidates')}
			>
				{#each hiringCandidates as candidate (candidate.id)}
					<article class="card candidate" data-candidate-role={candidate.role}>
						<StaffFace
							personId={candidate.id}
							crown={candidate.role === 'manager'}
							size={hiringCandidates.length > 2 ? '56px' : '92px'}
							shape="square"
						/>
						<h3 title={`${candidate.name} · ${roleLabel(candidate.role)}`}>
							{firstName(candidate.name)}
						</h3>
						<RatingBar
							icon="star"
							label={i18n.t('staffPanel.metrics.skill')}
							value={candidate.skill}
							text={i18n.format.integer(candidate.skill)}
						/>
						<RatingBar
							icon="heart"
							tone="red"
							label={i18n.t('staffPanel.metrics.morale')}
							value={candidate.morale}
							text={i18n.format.integer(candidate.morale)}
						/>
						<button
							type="button"
							class="hire"
							disabled={!canHire}
							aria-label={hireLabel(candidate)}
							title={hireLabel(candidate)}
							onclick={() => onHire(candidate.id)}
						>
							<span aria-hidden="true">+</span>
							{i18n.t('staffPanel.salaryPerMonth', {
								salary: i18n.format.currency(candidate.monthlySalary)
							})}
						</button>
					</article>
				{:else}
					<p class="empty">{i18n.t('staffPanel.emptyCandidates')}</p>
				{/each}
			</section>

			{#if idleStaff.length > 0}
				<section
					class="card row idle"
					aria-label={i18n.t('staffPanel.unassigned')}
					title={i18n.t('staffDrawer.idleHint')}
				>
					<span class="tag">
						{i18n.t('staffDrawer.idle')}
						<small>
							{i18n.t('staffPanel.salaryPerMonth', {
								salary: i18n.format.currency(calculateMonthlyPayroll(idleStaff))
							})}
						</small>
					</span>
					<div class="faces">
						{#each idleStaff as member (member.id)}{@render memberFace(member)}{/each}
					</div>
				</section>
			{/if}

			{#each teams as { store, summary, members, openSpots } (store.id)}
				<section
					class="card row"
					aria-label={coverageLabel(store, summary)}
					data-team-store={store.id}
				>
					<span class="tag" title={coverageLabel(store, summary)}>
						<img src={asset(getStoreArt(store.archetypeId).path)} alt="" />
						{storeTag(store)}
					</span>
					<div class="faces">
						{#each members as member (member.id)}{@render memberFace(member)}{/each}
						{#each openSpots as spot (spot.key)}
							{@const label = i18n.t('staffDrawer.openSpot', {
								role: roleLabel(spot.role),
								storeName: storeName(store)
							})}
							<button
								type="button"
								class="open-spot"
								data-open-spot={spot.role}
								aria-label={label}
								title={label}
								onclick={() => (view = { kind: 'spot', storeId: store.id, role: spot.role })}
							>
								{#if spot.role === 'manager'}<HudIcon name="crown" />{:else}+{/if}
							</button>
						{/each}
					</div>
				</section>
			{/each}
		</div>
	{/if}
</div>

<style>
	.team-panel,
	.list {
		display: grid;
		gap: 0.6rem;
	}

	.list {
		outline: none;
	}

	h3,
	p {
		margin: 0;
	}

	.disabled-copy,
	.empty {
		color: var(--frame-cream-2);
		font-size: 0.9rem;
	}

	.card {
		border-radius: 14px;
		background: var(--frame-cream);
		color: var(--frame-ink);
	}

	h3 {
		font-family: var(--font-display);
		font-weight: 400;
		line-height: 1.1;
	}

	.candidates {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.6rem;
	}

	.candidates .empty {
		grid-column: 1 / -1;
	}

	.candidate {
		display: grid;
		justify-items: center;
		gap: 0.4rem;
		padding: 0.65rem;
	}

	.candidate h3 {
		font-size: 1.2rem;
	}

	.hire {
		width: 100%;
		min-height: 2.75rem;
		padding: 0 0.25rem;
		border: 0;
		border-radius: 11px;
		background: linear-gradient(var(--action-green), var(--action-green-dark));
		box-shadow: 0 3px 0 var(--frame-outline);
		color: #fff;
		font-size: 1rem;
		font-weight: 700;
		white-space: nowrap;
	}

	.hire:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.many {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.many .candidate {
		gap: 0.2rem;
		padding: 0.45rem;
	}

	.many h3 {
		font-size: 1rem;
	}

	.many .hire {
		min-height: 2.1rem;
		margin-top: 0.15rem;
		font-size: 0.82rem;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.6rem 0.75rem;
	}

	.tag {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.5rem;
		font-size: 1.05rem;
		font-weight: 700;
	}

	.tag img {
		width: 48px;
		height: 48px;
		object-fit: contain;
	}

	.idle .tag {
		display: grid;
		gap: 0;
	}

	.idle small {
		color: var(--action-red-dark);
		font-size: 0.85rem;
	}

	.faces {
		display: flex;
		flex-wrap: wrap;
		gap: 0.65rem 0.6rem;
		padding-top: 0.3rem;
	}

	.face-button,
	.open-spot {
		width: 50px;
		height: 50px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
	}

	.face-button:hover {
		filter: brightness(1.08);
	}

	.open-spot {
		display: grid;
		place-items: center;
		border: 3px dashed #b08a4c;
		color: #8d6a35;
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1;
	}

	.open-spot :global(img) {
		opacity: 0.55;
	}

	.open-spot:hover {
		background: var(--frame-cream-2);
	}

	.spot {
		display: grid;
		gap: 0.5rem;
		padding: 0.9rem;
	}

	.spot h3 {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		font-size: 1.25rem;
	}

	.spot h3 img {
		width: 48px;
		height: 48px;
		object-fit: contain;
	}

	.free-person {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.6rem;
		border: 0;
		border-radius: 11px;
		background: var(--frame-cream-2);
		color: var(--frame-ink);
	}

	.free-person:hover:not(:disabled) {
		background: var(--frame-cream-3);
	}

	.free-person:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	.free-name {
		flex: 1;
		font-weight: 700;
		text-align: left;
	}

	.free-person :global(.hud-icon-image) {
		width: 1.1rem;
		height: 1.1rem;
	}
</style>
