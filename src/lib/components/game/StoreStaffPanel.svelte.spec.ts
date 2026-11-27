import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import StoreStaffPanel from './StoreStaffPanel.svelte';
import { initializeStoreProducts } from '$lib/game/stock';
import { createI18n } from '$lib/i18n';
import type { HiringCandidate, StaffMember, Store } from '$lib/game/types';

const store: Store = {
	id: 'store-1',
	level: 1,
	name: 'Founding Store',
	archetypeId: 'boutique',
	location: { neighborhoodId: 'downtown', x: 1, y: 1 },
	cityId: 'harbor-city',
	tileId: 'harbor-city-1-1',
	mapX: 1,
	mapY: 1,
	daysOpen: 0,
	reputation: 50,
	stockHealth: 80,
	products: initializeStoreProducts('boutique'),
	staffMorale: 75,
	staffCapacity: 70,
	localDemand: 72,
	managerQuality: 60
};

const managerAssigned: StaffMember = {
	id: 'staff-alex',
	name: 'Alex Chen',
	role: 'manager',
	monthlySalary: 4_800,
	skill: 72,
	morale: 68,
	assignedStoreId: store.id,
	hiredOnDay: 0,
	level: 1,
	xp: 0
};

const generalAssigned: StaffMember = {
	id: 'staff-blair',
	name: 'Blair Kim',
	role: 'general',
	monthlySalary: 3_000,
	skill: 61,
	morale: 74,
	assignedStoreId: store.id,
	hiredOnDay: 2,
	level: 1,
	xp: 0
};

const managerUnassigned: StaffMember = {
	id: 'staff-drew',
	name: 'Drew Stone',
	role: 'manager',
	monthlySalary: 4_200,
	skill: 66,
	morale: 70,
	assignedStoreId: null,
	hiredOnDay: 3,
	level: 1,
	xp: 0
};

const generalCandidate: HiringCandidate = {
	id: 'candidate-casey',
	name: 'Casey Rivera',
	role: 'general',
	monthlySalary: 2_900,
	skill: 64,
	morale: 70
};

const managerCandidate: HiringCandidate = {
	id: 'candidate-morgan',
	name: 'Morgan Singh',
	role: 'manager',
	monthlySalary: 4_500,
	skill: 78,
	morale: 72
};

// HPA-1199 task 13 fix round 1: the legacy generator's seed-20 batch put two
// "Jordan Patel" generals in slots 2-3, and old saves keep that market.
const legacySavedCandidates: HiringCandidate[] = [
	{
		id: 'candidate-8-1',
		name: 'Avery Brooks',
		role: 'manager',
		monthlySalary: 4_324,
		skill: 84,
		morale: 36
	},
	{
		id: 'candidate-8-2',
		name: 'Jordan Patel',
		role: 'general',
		monthlySalary: 3_325,
		skill: 26,
		morale: 87
	},
	{
		id: 'candidate-8-3',
		name: 'Jordan Patel',
		role: 'general',
		monthlySalary: 3_119,
		skill: 19,
		morale: 84
	}
];

function renderStaffPanel(
	overrides: Partial<{
		i18n: ReturnType<typeof createI18n>;
		staff: StaffMember[];
		hiringCandidates: HiringCandidate[];
		onHire: (candidateId: string) => void;
		onAssign: (staffId: string, storeId: string) => void;
		onUnassign: (staffId: string) => void;
		canHire: boolean;
		canAssign: boolean;
		canUnassign: boolean;
		disabledReason: string;
	}> = {}
) {
	const props = {
		i18n: createI18n('en'),
		store,
		ordinal: 1,
		staff: [managerAssigned, generalAssigned, managerUnassigned],
		hiringCandidates: [generalCandidate, managerCandidate],
		onHire: vi.fn(),
		onAssign: vi.fn(),
		onUnassign: vi.fn(),
		...overrides
	};

	const result = render(StoreStaffPanel, props);

	return { ...props, result };
}

describe('StoreStaffPanel', () => {
	it('renders the store heading, staffing counts, and skill/morale metrics', async () => {
		expect.assertions(4);

		renderStaffPanel();

		await expect.element(page.getByRole('heading', { name: 'Founding Store staff' })).toBeVisible();
		await expect.element(page.getByText('1/1 managers, 1/3 general')).toBeVisible();
		await expect.element(page.getByText('Skill', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Morale', { exact: true })).toBeVisible();
	});

	it('renders a general staff member in the assigned section', async () => {
		expect.assertions(1);

		renderStaffPanel();

		await expect
			.element(
				page.getByRole('button', {
					name: 'Unassign Blair Kim, General staff staff-blair from Founding Store'
				})
			)
			.toBeVisible();
	});

	it('renders a manager staff member in the unassigned section', async () => {
		expect.assertions(1);

		renderStaffPanel();

		await expect
			.element(
				page.getByRole('button', {
					name: 'Assign Drew Stone, Manager staff staff-drew to Founding Store'
				})
			)
			.toBeVisible();
	});

	it('renders a manager candidate in the candidates section', async () => {
		expect.assertions(1);

		renderStaffPanel();

		await expect
			.element(page.getByRole('button', { name: 'Hire Morgan Singh, Manager candidate' }))
			.toBeVisible();
	});

	it('shows empty-state messages when there are no assigned, unassigned, or candidate staff', async () => {
		expect.assertions(3);

		renderStaffPanel({ staff: [], hiringCandidates: [] });

		await expect.element(page.getByText('No assigned staff')).toBeVisible();
		await expect.element(page.getByText('No unassigned staff')).toBeVisible();
		await expect.element(page.getByText('No candidates available')).toBeVisible();
	});

	it('dispatches onHire, onAssign, and onUnassign with the correct ids', async () => {
		expect.assertions(3);
		const onHire = vi.fn();
		const onAssign = vi.fn();
		const onUnassign = vi.fn();

		renderStaffPanel({ onHire, onAssign, onUnassign });

		await page.getByRole('button', { name: 'Hire Morgan Singh, Manager candidate' }).click();
		await page
			.getByRole('button', {
				name: 'Assign Drew Stone, Manager staff staff-drew to Founding Store'
			})
			.click();
		await page
			.getByRole('button', {
				name: 'Unassign Blair Kim, General staff staff-blair from Founding Store'
			})
			.click();

		expect(onHire).toHaveBeenCalledWith('candidate-morgan');
		expect(onAssign).toHaveBeenCalledWith('staff-drew', store.id);
		expect(onUnassign).toHaveBeenCalledWith('staff-blair');
	});

	// HPA-1199 task 13 fix round 1: saved markets skip generation-time dedup,
	// so two candidates can share a name and role; those hire buttons must
	// stay distinguishable in every locale via a localized discriminator —
	// never an internal id — while collision-free labels stay unchanged.
	// Fix round 2: the discriminator is the guaranteed-unique ordinal within
	// the name+role group (skills can tie too).
	it('discriminates saved candidates sharing a name and role in every locale', async () => {
		expect.assertions(24);

		const expectations = [
			{
				locale: 'en',
				plainLabel: 'Hire Jordan Patel, General candidate',
				discriminatedLabels: [
					'Hire Jordan Patel, General candidate (#1)',
					'Hire Jordan Patel, General candidate (#2)'
				],
				otherLabel: 'Hire Avery Brooks, Manager candidate'
			},
			{
				locale: 'ja',
				plainLabel: 'Jordan Patel、一般候補者を雇用',
				discriminatedLabels: [
					'Jordan Patel、一般候補者を雇用（1人目）',
					'Jordan Patel、一般候補者を雇用（2人目）'
				],
				otherLabel: 'Avery Brooks、マネージャー候補者を雇用'
			},
			{
				locale: 'zh-Hant',
				plainLabel: '雇用 Jordan Patel，一般候選人',
				discriminatedLabels: [
					'雇用 Jordan Patel，一般候選人（第 1 位）',
					'雇用 Jordan Patel，一般候選人（第 2 位）'
				],
				otherLabel: '雇用 Avery Brooks，經理候選人'
			}
		] as const;

		for (const { locale, plainLabel, discriminatedLabels, otherLabel } of expectations) {
			const onHire = vi.fn();
			const { result } = renderStaffPanel({
				i18n: createI18n(locale),
				hiringCandidates: legacySavedCandidates,
				onHire
			});

			// The shared name+role label must disappear once per candidate and
			// each hire button must stay uniquely addressable.
			expect(page.getByRole('button', { name: plainLabel, exact: true }).elements()).toHaveLength(
				0
			);
			await expect
				.element(page.getByRole('button', { name: discriminatedLabels[0], exact: true }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: discriminatedLabels[1], exact: true }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: otherLabel, exact: true }))
				.toBeVisible();
			expect(page.getByRole('button', { name: /candidate-/ }).elements()).toHaveLength(0);

			await page.getByRole('button', { name: discriminatedLabels[0], exact: true }).click();
			await page.getByRole('button', { name: discriminatedLabels[1], exact: true }).click();
			expect(onHire).toHaveBeenCalledTimes(2);
			expect(onHire).toHaveBeenNthCalledWith(1, 'candidate-8-2');
			expect(onHire).toHaveBeenNthCalledWith(2, 'candidate-8-3');

			result.unmount();
		}
	});

	// HPA-1199 task 13 fix round 2: even the skill can tie between saved
	// duplicates, so the discriminator must be the guaranteed-unique ordinal
	// within the name+role group — never a metric that can collide.
	it('keeps same-name/role/skill duplicate hires distinct via ordinals in every locale', async () => {
		expect.assertions(24);

		const tieCandidates: HiringCandidate[] = [
			{
				id: 'candidate-tie-a',
				name: 'Avery Brooks',
				role: 'manager',
				monthlySalary: 4_324,
				skill: 84,
				morale: 36
			},
			{
				id: 'candidate-tie-b',
				name: 'Jordan Patel',
				role: 'general',
				monthlySalary: 3_325,
				skill: 55,
				morale: 87
			},
			{
				id: 'candidate-tie-c',
				name: 'Jordan Patel',
				role: 'general',
				monthlySalary: 3_119,
				skill: 55,
				morale: 84
			}
		];

		const expectations = [
			{
				locale: 'en',
				plainLabel: 'Hire Jordan Patel, General candidate',
				tieLabels: [
					'Hire Jordan Patel, General candidate (#1)',
					'Hire Jordan Patel, General candidate (#2)'
				],
				otherLabel: 'Hire Avery Brooks, Manager candidate'
			},
			{
				locale: 'ja',
				plainLabel: 'Jordan Patel、一般候補者を雇用',
				tieLabels: [
					'Jordan Patel、一般候補者を雇用（1人目）',
					'Jordan Patel、一般候補者を雇用（2人目）'
				],
				otherLabel: 'Avery Brooks、マネージャー候補者を雇用'
			},
			{
				locale: 'zh-Hant',
				plainLabel: '雇用 Jordan Patel，一般候選人',
				tieLabels: [
					'雇用 Jordan Patel，一般候選人（第 1 位）',
					'雇用 Jordan Patel，一般候選人（第 2 位）'
				],
				otherLabel: '雇用 Avery Brooks，經理候選人'
			}
		] as const;

		for (const { locale, plainLabel, tieLabels, otherLabel } of expectations) {
			const onHire = vi.fn();
			const { result } = renderStaffPanel({
				i18n: createI18n(locale),
				hiringCandidates: tieCandidates,
				onHire
			});

			// The shared name+role label must disappear once per candidate and
			// each hire button must stay uniquely addressable despite the skill tie.
			expect(page.getByRole('button', { name: plainLabel, exact: true }).elements()).toHaveLength(
				0
			);
			await expect
				.element(page.getByRole('button', { name: tieLabels[0], exact: true }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: tieLabels[1], exact: true }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: otherLabel, exact: true }))
				.toBeVisible();
			expect(page.getByRole('button', { name: /candidate-/ }).elements()).toHaveLength(0);

			await page.getByRole('button', { name: tieLabels[0], exact: true }).click();
			await page.getByRole('button', { name: tieLabels[1], exact: true }).click();
			expect(onHire).toHaveBeenCalledTimes(2);
			expect(onHire).toHaveBeenNthCalledWith(1, 'candidate-tie-b');
			expect(onHire).toHaveBeenNthCalledWith(2, 'candidate-tie-c');

			result.unmount();
		}
	});

	it('disables all store staffing mutations with a textual explanation', async () => {
		expect.assertions(5);
		const props = renderStaffPanel({
			canHire: false,
			canAssign: false,
			canUnassign: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByRole('button', { name: /hire morgan/i })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /assign drew/i })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /unassign blair/i })).toBeDisabled();
		await expect.element(page.getByText('Unavailable in this challenge.')).toBeVisible();
		expect(
			[props.onHire, props.onAssign, props.onUnassign].every(
				(callback) => vi.mocked(callback).mock.calls.length === 0
			)
		).toBe(true);
	});

	it('does not show the disabled reason when all mutations are still permitted', async () => {
		expect.assertions(2);

		renderStaffPanel({
			canHire: true,
			canAssign: true,
			canUnassign: true,
			disabledReason: 'Unavailable in this challenge.'
		});

		expect(document.querySelector('.disabled-copy')).toBeNull();
		await expect.element(page.getByRole('button', { name: /hire morgan/i })).toBeEnabled();
	});

	it('disables only hiring while leaving assign and unassign enabled', async () => {
		expect.assertions(4);

		renderStaffPanel({
			canHire: false,
			canAssign: true,
			canUnassign: true,
			disabledReason: 'Hiring is unavailable.'
		});

		await expect.element(page.getByRole('button', { name: /hire morgan/i })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /assign drew/i })).toBeEnabled();
		await expect.element(page.getByRole('button', { name: /unassign blair/i })).toBeEnabled();
		await expect.element(page.getByText('Hiring is unavailable.')).toBeVisible();
	});

	it('guards callbacks when clicks are dispatched on disabled buttons', async () => {
		expect.assertions(1);
		const onHire = vi.fn();
		const onAssign = vi.fn();
		const onUnassign = vi.fn();
		renderStaffPanel({
			onHire,
			onAssign,
			onUnassign,
			canHire: false,
			canAssign: false,
			canUnassign: false
		});

		// Programmatic clicks still reach the onclick handlers, which must each
		// bail out via their `if (canX)` guards.
		const hire = await page.getByRole('button', { name: /hire morgan/i }).element();
		const assign = await page.getByRole('button', { name: /assign drew/i }).element();
		const unassign = await page.getByRole('button', { name: /unassign blair/i }).element();
		hire.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		assign.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		unassign.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect([onHire, onAssign, onUnassign].every((fn) => fn.mock.calls.length === 0)).toBe(true);
	});

	it('shows the disabled reason when only assignment is unavailable', async () => {
		expect.assertions(3);
		renderStaffPanel({
			canAssign: false,
			canUnassign: true,
			canHire: true,
			disabledReason: 'Assignment is unavailable.'
		});

		await expect.element(page.getByRole('button', { name: /assign drew/i })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /unassign blair/i })).toBeEnabled();
		await expect.element(page.getByText('Assignment is unavailable.')).toBeVisible();
	});

	it('shows the disabled reason when only unassignment is unavailable', async () => {
		expect.assertions(3);
		renderStaffPanel({
			canUnassign: false,
			canAssign: true,
			canHire: true,
			disabledReason: 'Unassignment is unavailable.'
		});

		await expect.element(page.getByRole('button', { name: /unassign blair/i })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /assign drew/i })).toBeEnabled();
		await expect.element(page.getByText('Unassignment is unavailable.')).toBeVisible();
	});
});
