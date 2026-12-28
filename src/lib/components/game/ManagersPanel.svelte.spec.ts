import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createNewGame } from '$lib/game/state';
import { openWorldCity } from '$lib/game/world';
import { createI18n, type I18nBundle } from '$lib/i18n';
import type {
	GameState,
	ManagerActionRecord,
	ManagerDelegation,
	StaffMember,
	Store
} from '$lib/game/types';
import ManagersPanel from './ManagersPanel.svelte';

const baseGame = createNewGame('convenience', 20260818);
const baseStore = baseGame.stores[0]!;
const secondStore: Store = { ...baseStore, id: 'store-2', name: 'Second Store' };
const manager: StaffMember = {
	...baseGame.staff.find((member) => member.role === 'manager')!,
	id: 'manager-1',
	name: 'Alex Chen',
	assignedStoreId: baseStore.id
};
const general: StaffMember = {
	...baseGame.staff.find((member) => member.role === 'general')!,
	id: 'general-1',
	name: 'Blair Kim',
	assignedStoreId: null
};

const defaultDelegation: ManagerDelegation = {
	managerId: manager.id,
	scope: { kind: 'store', storeId: baseStore.id },
	playbook: 'protect-margin',
	authority: { pricing: true, inventory: false, staffing: false, supply: false },
	enabled: true
};

function actionRecord(
	overrides: Partial<ManagerActionRecord> &
		Pick<ManagerActionRecord, 'outcome' | 'reason' | 'change'>
): ManagerActionRecord {
	return {
		id: `action-${overrides.outcome}-${overrides.reason}`,
		day: 4,
		managerId: manager.id,
		scope: defaultDelegation.scope,
		playbook: defaultDelegation.playbook,
		conflictKey: 'pricing:store-1',
		...overrides
	};
}

function managerGame(
	overrides: Partial<GameState> = {},
	delegation: ManagerDelegation | null = defaultDelegation
): GameState {
	return {
		...baseGame,
		staff: [manager, general],
		managerDelegations: delegation ? [delegation] : [],
		managerActionHistory: [],
		...overrides
	};
}

function renderManagers(
	overrides: Partial<{
		game: GameState;
		i18n: I18nBundle;
		onChange: (delegation: ManagerDelegation) => void;
		onRemove: (managerId: string) => void;
		canUpdate: boolean;
		disabledReason: string;
	}> = {}
) {
	const props = {
		game: managerGame(),
		i18n: createI18n('en'),
		onChange: vi.fn(),
		onRemove: vi.fn(),
		canUpdate: true,
		...overrides
	};

	const result = render(ManagersPanel, props);

	return { ...props, result };
}

describe('ManagersPanel', () => {
	it('lists only managers with the place they run', async () => {
		expect.assertions(4);
		renderManagers();
		const card = page.getByRole('article', { name: 'Alex Chen' });
		await expect.element(card.getByText('Store #1', { exact: true })).toBeVisible();
		await expect
			.element(card.getByRole('switch', { name: 'Alex Chen makes changes on their own' }))
			.toBeChecked();
		await expect
			.element(card.getByRole('button', { name: 'Protect margin' }))
			.toHaveAttribute('aria-pressed', 'true');
		expect(page.getByRole('article').elements()).toHaveLength(1);
	});

	it('starts an unconfigured manager off, on their own store or the first city', async () => {
		expect.assertions(3);
		const roaming: StaffMember = { ...manager, id: 'manager-2', name: 'Robin Lee' };
		renderManagers({
			game: managerGame({ staff: [manager, { ...roaming, assignedStoreId: null }] }, null)
		});
		const atStore = page.getByRole('article', { name: 'Alex Chen' });
		await expect.element(atStore.getByText('Store #1', { exact: true })).toBeVisible();
		await expect.element(atStore.getByRole('switch')).not.toBeChecked();
		await expect
			.element(page.getByRole('article', { name: 'Robin Lee' }).getByText('Harbor City'))
			.toBeVisible();
	});

	it('switches a manager off and changes the focus', async () => {
		expect.assertions(2);
		const { onChange } = renderManagers();
		await page.getByRole('switch').click();
		expect(onChange).toHaveBeenLastCalledWith({ ...defaultDelegation, enabled: false });
		await page.getByRole('button', { name: 'Keep shelves full' }).click();
		expect(onChange).toHaveBeenLastCalledWith({
			...defaultDelegation,
			playbook: 'protect-availability'
		});
	});

	it('ignores a press on the focus a manager already has', async () => {
		expect.assertions(1);
		const { onChange } = renderManagers({ game: managerGame({}, null) });
		await page.getByRole('button', { name: 'Protect margin' }).click();
		expect(onChange).not.toHaveBeenCalled();
	});

	it('widens a store manager to the city for local supply', async () => {
		expect.assertions(1);
		const { onChange } = renderManagers();
		await page.getByRole('button', { name: 'Use local supply' }).click();
		expect(onChange).toHaveBeenLastCalledWith({
			...defaultDelegation,
			playbook: 'prefer-local-supply',
			scope: { kind: 'city', cityId: 'harbor-city' }
		});
	});

	it('changes the place a manager runs', async () => {
		expect.assertions(3);
		const opened = openWorldCity(
			{
				...baseGame,
				cash: 100_000,
				world: {
					...baseGame.world,
					revealedCityIds: [...baseGame.world.revealedCityIds, 'campus-junction']
				}
			},
			'campus-junction'
		);
		const { onChange } = renderManagers({
			game: {
				...opened,
				stores: [baseStore, secondStore],
				staff: [manager],
				managerDelegations: [defaultDelegation]
			}
		});
		await page.getByRole('button', { name: /^Alex Chen, runs/ }).click();
		const places = page.getByRole('group', { name: 'Store or city Alex Chen runs' });
		await expect
			.element(places.getByRole('button', { name: 'Store #1' }))
			.toHaveAttribute('aria-pressed', 'true');
		await places.getByRole('button', { name: 'Campus Junction' }).click();
		expect(onChange).toHaveBeenLastCalledWith({
			...defaultDelegation,
			scope: { kind: 'city', cityId: 'campus-junction' }
		});
		await places.getByRole('button', { name: 'Second Store' }).click();
		expect(onChange).toHaveBeenLastCalledWith({
			...defaultDelegation,
			scope: { kind: 'store', storeId: 'store-2' }
		});
	});

	it('only offers cities for local supply', async () => {
		expect.assertions(2);
		renderManagers({
			game: managerGame(
				{},
				{
					...defaultDelegation,
					playbook: 'prefer-local-supply',
					scope: { kind: 'city', cityId: 'harbor-city' }
				}
			)
		});
		await page.getByRole('button', { name: /^Alex Chen, runs/ }).click();
		await expect.element(page.getByRole('button', { name: 'Store #1' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Harbor City' })).toBeEnabled();
	});

	it('shows only the authorities the focus uses', async () => {
		expect.assertions(4);
		const delegation: ManagerDelegation = {
			...defaultDelegation,
			playbook: 'protect-availability',
			authority: { pricing: true, inventory: true, staffing: true, supply: true }
		};
		const { onChange } = renderManagers({ game: managerGame({}, delegation) });
		await page.getByRole('button', { name: /^Alex Chen, runs/ }).click();
		await expect
			.element(page.getByRole('switch', { name: 'Staffing authority for Alex Chen' }))
			.toBeChecked();
		await expect
			.element(page.getByRole('switch', { name: 'Pricing authority for Alex Chen' }))
			.not.toBeInTheDocument();
		expect(page.getByRole('switch').elements()).toHaveLength(2);
		await page.getByRole('switch', { name: 'Inventory authority for Alex Chen' }).click();
		expect(onChange).toHaveBeenLastCalledWith({
			...delegation,
			authority: { ...delegation.authority, inventory: false }
		});
	});

	it('resets a configured manager and returns to the list with focus', async () => {
		expect.assertions(3);
		const { onRemove } = renderManagers();
		const card = page.getByRole('button', { name: /^Alex Chen, runs/ });
		await card.click();
		await expect.element(page.getByText('Nothing yet.')).toBeVisible();
		await page.getByRole('button', { name: 'Reset Alex Chen to the default setup' }).click();
		expect(onRemove).toHaveBeenCalledExactlyOnceWith('manager-1');
		await page.getByRole('button', { name: 'Back' }).click();
		await expect.element(card).toHaveFocus();
	});

	// Lost focus falls to the page, where Space pauses the game.
	it('keeps focus in the drawer when a reset turns its own button off', async () => {
		expect.assertions(1);
		const { result } = renderManagers();
		await page.getByRole('button', { name: /^Alex Chen, runs/ }).click();
		await page.getByRole('button', { name: 'Reset Alex Chen to the default setup' }).click();
		await result.rerender({ game: managerGame({}, null) });
		await expect.element(page.getByRole('button', { name: 'Back' })).toHaveFocus();
	});

	it('keeps focus in the drawer when the shown manager leaves', async () => {
		expect.assertions(1);
		const { result } = renderManagers();
		await page.getByRole('button', { name: /^Alex Chen, runs/ }).click();
		await result.rerender({ game: managerGame({ staff: [general] }) });
		await expect.element(page.getByTestId('managers-panel')).toHaveFocus();
	});

	it('flags a manager to look at and explains each action, newest first', async () => {
		expect.assertions(4);
		const game = managerGame({
			managerActionHistory: [
				actionRecord({
					outcome: 'applied',
					reason: 'margin-below-threshold',
					change: {
						kind: 'pricing-policy',
						storeId: baseStore.id,
						before: 'competitive',
						proposed: 'premium',
						applied: 'premium'
					}
				}),
				actionRecord({
					outcome: 'overridden',
					reason: 'conflict-lost',
					change: {
						kind: 'staffing-policy',
						storeId: baseStore.id,
						before: 'efficient',
						proposed: 'service',
						applied: null
					}
				}),
				actionRecord({
					outcome: 'rejected',
					reason: 'transition-rejected',
					change: {
						kind: 'inventory-targets',
						storeId: baseStore.id,
						productId: 'bottled-water',
						before: { reorderThreshold: 2, targetStock: 4 },
						proposed: { reorderThreshold: 3, targetStock: 5 },
						applied: null
					}
				}),
				actionRecord({
					outcome: 'out-of-authority',
					reason: 'authority-disabled',
					change: {
						kind: 'supply-source',
						retailCityId: 'harbor-city',
						before: null,
						proposed: 'industry-city',
						applied: null
					}
				})
			]
		});
		renderManagers({ game });
		const card = page.getByRole('button', { name: /Something needs a look$/ });
		await expect.element(card).toBeVisible();
		expect(document.querySelector('[data-face-badge="alert"]')).not.toBeNull();
		await card.click();
		const rows = page.getByRole('listitem');
		await expect.element(rows.first()).toHaveTextContent('Out of authority');
		expect(
			rows
				.elements()
				.map((row) => [
					row.getAttribute('data-outcome'),
					...Array.from(row.children, (child) => child.textContent)
				])
		).toEqual([
			[
				'out-of-authority',
				'Out of authority',
				'Authority disabled',
				'Supply: None → Industry City (applied: not applied)'
			],
			[
				'rejected',
				'Rejected',
				'Transition rejected',
				'Bottled Water: 2/4 → 3/5 (applied: not applied)'
			],
			[
				'overridden',
				'Overridden',
				'Conflict lost',
				'Staffing: Efficient → Service (applied: not applied)'
			],
			[
				'applied',
				'Applied',
				'Margin below threshold',
				'Pricing: Competitive → Premium (applied: Premium)'
			]
		]);
	});

	it('locks every control in a challenge that forbids delegation', async () => {
		expect.assertions(6);
		const { result } = renderManagers({
			canUpdate: false,
			disabledReason: 'Unavailable in this challenge.'
		});
		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent('Unavailable in this challenge.');
		await expect.element(page.getByRole('switch')).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Save cash' })).toBeDisabled();
		await page.getByRole('button', { name: /^Alex Chen, runs/ }).click();
		await expect.element(page.getByRole('switch')).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Harbor City' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: /^Reset/ })).toBeDisabled();
		result.unmount();
	});

	it('asks for a manager when there is nobody or nothing to run', async () => {
		expect.assertions(2);
		const { result } = renderManagers({ game: managerGame({ staff: [general] }, null) });
		await expect.element(page.getByText('Hire a manager first.')).toBeVisible();
		await result.rerender({
			game: managerGame({ cities: [], staff: [{ ...manager, assignedStoreId: null }] }, null)
		});
		await expect.element(page.getByText('Hire a manager first.')).toBeVisible();
	});
});
