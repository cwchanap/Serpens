import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { initializeStoreProducts } from '$lib/game/stock';
import { getStaffXpForLevel, MAX_STAFF_LEVEL } from '$lib/game/staffLeveling';
import { createI18n } from '$lib/i18n';
import type { HiringCandidate, StaffMember, Store } from '$lib/game/types';
import StaffTeamPanel from './StaffTeamPanel.svelte';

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

const secondStore: Store = {
	...store,
	id: 'store-2',
	name: 'Mall Store',
	tileId: 'harbor-city-2-2',
	mapX: 2,
	mapY: 2
};

const staff: StaffMember[] = [
	{
		id: 'staff-alex',
		name: 'Alex Chen',
		role: 'manager',
		monthlySalary: 4_800,
		skill: 72,
		morale: 68,
		assignedStoreId: 'store-1',
		hiredOnDay: 0,
		level: 1,
		xp: 0
	},
	{
		id: 'staff-blair',
		name: 'Blair Kim',
		role: 'general',
		monthlySalary: 3_000,
		skill: 61,
		morale: 74,
		assignedStoreId: null,
		hiredOnDay: 2,
		level: 1,
		xp: 0
	}
];

const hiringCandidates: HiringCandidate[] = [
	{
		id: 'candidate-casey',
		name: 'Casey Rivera',
		role: 'general',
		monthlySalary: 2_900,
		skill: 64,
		morale: 70
	}
];

function renderTeam(
	overrides: Partial<{
		i18n: ReturnType<typeof createI18n>;
		stores: Store[];
		staff: StaffMember[];
		hiringCandidates: HiringCandidate[];
		cash: number;
		onHire: (candidateId: string) => void;
		onAssign: (staffId: string, storeId: string) => void;
		onUnassign: (staffId: string) => void;
		onRelease: (staffId: string) => void;
		onPromote: (staffId: string) => void;
		canHire: boolean;
		canAssign: boolean;
		canUnassign: boolean;
		canRelease: boolean;
		canPromote: boolean;
		disabledReason: string;
	}> = {}
) {
	const props = {
		stores: [store],
		staff,
		hiringCandidates,
		cash: 100_000,
		i18n: createI18n('en'),
		onHire: vi.fn(),
		onAssign: vi.fn(),
		onUnassign: vi.fn(),
		onRelease: vi.fn(),
		onPromote: vi.fn(),
		...overrides
	};

	const result = render(StaffTeamPanel, props);

	return { ...props, result };
}

describe('StaffTeamPanel', () => {
	it('shows candidates, idle staff and store teams as faces with figures', async () => {
		expect.assertions(7);
		renderTeam();

		const candidates = page.getByRole('region', { name: 'Candidates' });
		await expect.element(candidates.getByRole('heading', { name: 'Casey' })).toBeVisible();
		await expect
			.element(candidates.getByRole('meter', { name: 'Skill' }))
			.toHaveAttribute('aria-valuenow', '64');
		await expect
			.element(candidates.getByRole('meter', { name: 'Morale' }))
			.toHaveAttribute('aria-valuenow', '70');
		await expect.element(candidates.getByRole('button')).toHaveTextContent('+ $2,900/mo');

		const idle = page.getByRole('region', { name: 'Unassigned' });
		await expect.element(idle).toHaveTextContent('$3,000/mo');
		await expect.element(idle.getByRole('button', { name: /^Blair Kim, General/ })).toBeVisible();
		await expect
			.element(page.getByRole('region', { name: /1\/1 managers, 0\/\d general/ }))
			.toBeVisible();
	});

	it('hires the candidate on the pressed card', async () => {
		expect.assertions(1);
		const { onHire } = renderTeam();
		await page.getByRole('button', { name: 'Hire Casey Rivera, General candidate' }).click();
		expect(onHire).toHaveBeenCalledExactlyOnceWith('candidate-casey');
	});

	it('omits candidate ids from hire accessible names in every locale', async () => {
		expect.assertions(6);

		const expected = [
			['en', 'Hire Casey Rivera, General candidate'],
			['ja', 'Casey Rivera、一般候補者を雇用'],
			['zh-Hant', '雇用 Casey Rivera，一般候選人']
		] as const;

		for (const [locale, label] of expected) {
			const { result } = renderTeam({ i18n: createI18n(locale) });

			await expect.element(page.getByRole('button', { name: label, exact: true })).toBeVisible();
			expect(page.getByRole('button', { name: /candidate-casey/ }).elements()).toHaveLength(0);

			result.unmount();
		}
	});

	// HPA-1199: saved markets can hold two candidates with one name and role,
	// and even their skill can tie, so an ordinal tells their hire buttons apart.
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
			const { result } = renderTeam({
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

	it('hides the idle row when everyone works in a store', async () => {
		expect.assertions(2);
		renderTeam({ staff: [staff[0]!], hiringCandidates: [] });
		await expect.element(page.getByText('No candidates available')).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Unassigned' })).not.toBeInTheDocument();
	});

	it('flags low morale and people ready for promotion on the face', async () => {
		expect.assertions(1);
		renderTeam({
			staff: [
				{ ...staff[0]!, morale: 20 },
				{ ...staff[1]!, xp: getStaffXpForLevel(1) },
				{ ...staff[1]!, id: 'staff-both', morale: 20, xp: getStaffXpForLevel(1) },
				{ ...staff[1]!, id: 'staff-happy' }
			]
		});
		await vi.waitFor(() =>
			expect(
				['staff-alex', 'staff-blair', 'staff-both', 'staff-happy'].map((id) =>
					document
						.querySelector(`[data-team-member="${id}"] [data-face-badge]`)
						?.getAttribute('data-face-badge')
				)
			).toEqual(['alert', 'up', 'alert', 'smile'])
		);
	});

	it('fills an open spot with someone free for that role', async () => {
		expect.assertions(2);
		const { onAssign } = renderTeam();
		await page
			.getByRole('button', { name: 'Fill the open General spot at Founding Store' })
			.first()
			.click();
		await page.getByRole('button', { name: 'Assign Blair Kim to Founding Store' }).click();
		expect(onAssign).toHaveBeenCalledExactlyOnceWith('staff-blair', 'store-1');
		await expect.element(page.getByRole('region', { name: 'Candidates' })).toBeVisible();
	});

	it('says to hire first when nobody is free for an open spot', async () => {
		expect.assertions(1);
		renderTeam({ staff: [staff[1]!] });
		await page
			.getByRole('button', { name: 'Fill the open Manager spot at Founding Store' })
			.click();
		await expect.element(page.getByText('No one is free. Hire someone first.')).toBeVisible();
	});

	it('opens a person and returns focus to their face', async () => {
		expect.assertions(4);
		renderTeam();
		const face = page.getByRole('button', { name: /^Alex Chen, Manager/ });
		await face.click();
		await expect.element(page.getByRole('heading', { name: 'Alex Chen' })).toBeVisible();
		await expect.element(page.getByText('Manager · level 1')).toBeVisible();
		await expect
			.element(page.getByRole('meter', { name: 'Experience' }))
			.toHaveAttribute('aria-valuetext', `0/${getStaffXpForLevel(1)}`);
		await page.getByRole('button', { name: 'Back' }).click();
		await expect.element(face).toHaveFocus();
	});

	it('moves and unassigns a person', async () => {
		expect.assertions(4);
		const { onAssign, onUnassign } = renderTeam({ stores: [store, secondStore] });
		await page.getByRole('button', { name: /^Alex Chen, Manager/ }).click();
		const current = page.getByRole('button', { name: 'Founding Store', exact: true });
		await expect.element(current).toHaveAttribute('aria-pressed', 'true');
		await current.click();
		expect(onAssign).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Mall Store', exact: true }).click();
		expect(onAssign).toHaveBeenCalledExactlyOnceWith('staff-alex', 'store-2');
		await page.getByRole('button', { name: 'Take Alex Chen out of their store' }).click();
		expect(onUnassign).toHaveBeenCalledExactlyOnceWith('staff-alex');
	});

	it('promotes only with enough experience and cash', async () => {
		expect.assertions(4);
		const ready = [{ ...staff[1]!, xp: getStaffXpForLevel(1) }];
		const { onPromote, result } = renderTeam({ staff: ready });
		await page.getByRole('button', { name: /^Blair Kim/ }).click();
		const promote = page.getByRole('button', { name: /^Promote Blair Kim to level 2/ });
		await promote.click();
		expect(onPromote).toHaveBeenCalledExactlyOnceWith('staff-blair');
		await result.rerender({ cash: 0 });
		await expect.element(promote).toBeDisabled();
		await result.rerender({ cash: 100_000, staff });
		await expect.element(promote).toBeDisabled();
		await result.rerender({ staff: [{ ...staff[1]!, level: MAX_STAFF_LEVEL }] });
		await expect.element(promote).not.toBeInTheDocument();
	});

	it('releases an idle person only after a confirmation', async () => {
		expect.assertions(5);
		const { onRelease } = renderTeam();
		await page.getByRole('button', { name: /^Blair Kim/ }).click();
		const release = page.getByRole('button', { name: 'Release Blair Kim' });
		await release.click();
		await expect.element(page.getByText('Release Blair Kim? This cannot be undone.')).toBeVisible();
		await page.getByRole('button', { name: 'Keep' }).click();
		expect(onRelease).not.toHaveBeenCalled();
		await release.click();
		await page.getByRole('button', { name: 'Release', exact: true }).click();
		expect(onRelease).toHaveBeenCalledExactlyOnceWith('staff-blair');
		await expect.element(page.getByRole('region', { name: 'Candidates' })).toBeVisible();

		await page.getByRole('button', { name: /^Alex Chen, Manager/ }).click();
		await expect.element(page.getByRole('button', { name: 'Release Alex Chen' })).toBeDisabled();
	});

	it('forgets a release question once the person gets a store', async () => {
		expect.assertions(2);
		const { result } = renderTeam();
		await page.getByRole('button', { name: /^Blair Kim/ }).click();
		await page.getByRole('button', { name: 'Release Blair Kim' }).click();
		const question = page.getByText(/^Release Blair Kim\?/);
		await expect.element(question).toBeVisible();
		await page.getByRole('button', { name: 'Founding Store', exact: true }).click();
		await result.rerender({ staff: [staff[0]!, { ...staff[1]!, assignedStoreId: 'store-1' }] });
		await result.rerender({ staff });
		await expect.element(question).not.toBeInTheDocument();
	});

	it('keeps focus in the list after a release removes the face', async () => {
		expect.assertions(2);
		const { result } = renderTeam();
		await page.getByRole('button', { name: /^Blair Kim/ }).click();
		await page.getByRole('button', { name: 'Release Blair Kim' }).click();
		await page.getByRole('button', { name: 'Release', exact: true }).click();
		await expect.element(page.getByRole('region', { name: 'Candidates' })).toBeVisible();
		await result.rerender({ staff: [staff[0]!] });
		await expect.element(page.getByTestId('team-list')).toHaveFocus();
	});

	it('returns to the list when the shown person leaves', async () => {
		expect.assertions(1);
		const { result } = renderTeam();
		await page.getByRole('button', { name: /^Blair Kim/ }).click();
		await result.rerender({ staff: [staff[0]!] });
		await expect.element(page.getByRole('region', { name: 'Candidates' })).toBeVisible();
	});

	// Lost focus falls to the page, where Space pauses the game.
	it('keeps focus in the drawer when the pressed button goes away', async () => {
		expect.assertions(4);
		const { result } = renderTeam({ staff: [{ ...staff[0]!, xp: getStaffXpForLevel(1) }] });
		await page.getByRole('button', { name: /^Alex Chen/ }).click();
		const back = page.getByRole('button', { name: 'Back' });

		await page.getByRole('button', { name: /^Promote Alex Chen/ }).click();
		await result.rerender({ staff: [staff[0]!] });
		await expect.element(back).toHaveFocus();

		await page.getByRole('button', { name: /^Take Alex Chen/ }).click();
		await result.rerender({ staff: [{ ...staff[0]!, assignedStoreId: null }] });
		await expect.element(back).toHaveFocus();

		await page.getByRole('button', { name: 'Release Alex Chen' }).click();
		await page.getByRole('button', { name: 'Keep' }).click();
		await expect.element(page.getByRole('button', { name: 'Release Alex Chen' })).toHaveFocus();

		await back.click();
		await page.getByRole('button', { name: /^Hire Casey/ }).click();
		await result.rerender({ hiringCandidates: [] });
		await expect.element(page.getByTestId('team-list')).toHaveFocus();
	});

	it('keeps focus in the drawer when the shown store goes away', async () => {
		expect.assertions(1);
		const { result } = renderTeam({ stores: [store, secondStore] });
		await page.getByRole('button', { name: /^Fill the open Manager spot at Mall/ }).click();
		await result.rerender({ stores: [store] });
		await expect.element(page.getByTestId('team-list')).toHaveFocus();
	});

	it('leaves focus outside the drawer alone when staff change', async () => {
		expect.assertions(2);
		const { result } = renderTeam();
		await page.getByRole('button', { name: /^Alex Chen/ }).click();
		(document.activeElement as HTMLElement).blur();
		await result.rerender({ staff: [{ ...staff[0]!, assignedStoreId: null }] });
		await expect.element(page.getByRole('button', { name: /^Take Alex Chen/ })).toBeDisabled();
		expect(document.activeElement).toBe(document.body);
	});

	// Challenges never allow releasing staff, so this is their normal state.
	it('drops only the release button when just releasing is forbidden', async () => {
		expect.assertions(3);
		renderTeam({ canRelease: false, disabledReason: 'Unavailable in this challenge.' });
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
		await page.getByRole('button', { name: /^Alex Chen/ }).click();
		await expect.element(page.getByRole('button', { name: /^Take Alex Chen/ })).toBeEnabled();
		await expect
			.element(page.getByRole('button', { name: 'Release Alex Chen' }))
			.not.toBeInTheDocument();
	});

	it('maps each permission to its own control and shows why', async () => {
		expect.assertions(8);
		renderTeam({
			staff: [staff[0]!, { ...staff[1]!, xp: getStaffXpForLevel(1) }],
			stores: [store, secondStore],
			canHire: false,
			canAssign: false,
			canUnassign: false,
			canRelease: false,
			canPromote: false,
			disabledReason: 'Unavailable in this challenge.'
		});
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('Unavailable in this challenge.');
		await expect.element(page.getByRole('button', { name: /^Hire Casey/ })).toBeDisabled();
		await page
			.getByRole('button', { name: /^Fill the open General spot at Mall/ })
			.first()
			.click();
		await expect.element(page.getByRole('button', { name: /^Assign Blair/ })).toBeDisabled();
		await page.getByRole('button', { name: 'Back' }).click();
		await page.getByRole('button', { name: /^Blair Kim/ }).click();
		await expect.element(page.getByRole('button', { name: /^Promote Blair/ })).toBeDisabled();
		await expect
			.element(page.getByRole('button', { name: 'Release Blair Kim' }))
			.not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Mall Store' })).toBeDisabled();
		await page.getByRole('button', { name: 'Back' }).click();
		await page.getByRole('button', { name: /^Alex Chen/ }).click();
		await expect.element(page.getByRole('button', { name: /^Take Alex Chen/ })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Mall Store' })).toBeDisabled();
	});

	it('keeps quiet about restrictions when everything is allowed', async () => {
		expect.assertions(1);
		renderTeam({ disabledReason: 'Unavailable in this challenge.' });
		await expect.element(page.getByRole('status')).not.toBeInTheDocument();
	});
});
