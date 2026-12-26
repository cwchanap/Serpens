import '$lib/styles/tokens.css';
import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import type {
	AlertColumnEntry,
	AlertEffectsPicture,
	AlertPicture,
	AlertReadModel
} from '$lib/game/alertReadModel';
import type { GameAlert } from '$lib/game/alerts';
import AlertColumn from './AlertColumn.svelte';
import GameModal from './GameModal.svelte';

const eventsBody = createRawSnippet(() => ({ render: () => '<p>Events</p>' }));

function alert(id: string, overrides: Partial<GameAlert> = {}): GameAlert {
	return {
		id,
		kind: 'store-stock',
		message: `Alert ${id}`,
		storeId: 'store-1',
		...overrides
	};
}

function picture(
	overrides: Partial<AlertPicture> & { id: string; alerts: GameAlert[] }
): AlertPicture {
	const { id, alerts, ...rest } = overrides;
	return {
		id,
		kind: 'store-stock',
		urgency: 4,
		subject: { kind: 'unknown' },
		art: { kind: 'icon', name: 'alert' },
		count: alerts.length,
		daysLeft: null,
		badge: 'stores',
		alerts,
		...rest
	};
}

function effectsPicture(
	overrides: Partial<AlertEffectsPicture> & { alerts?: GameAlert[] } = {}
): AlertEffectsPicture {
	return {
		id: 'effects',
		subject: { kind: 'event', eventKey: 'expansion-opportunity' },
		art: { kind: 'portrait', personId: 'expansion-opportunity' },
		daysLeft: 2,
		activeCount: 1,
		alerts: [],
		...overrides
	};
}

function makeModel(
	entries: AlertColumnEntry[],
	overrides: Partial<AlertReadModel> = {}
): AlertReadModel {
	const pictures = entries.flatMap((entry) => (entry.type === 'picture' ? [entry.picture] : []));
	const hiddenPictures = entries.flatMap((entry) =>
		entry.type === 'more' ? [...entry.pictures] : []
	);
	const effects = entries.find((entry) => entry.type === 'effects')?.picture ?? null;
	const allAlerts = [
		...pictures.flatMap((item) => item.alerts),
		...hiddenPictures.flatMap((item) => item.alerts)
	];
	return {
		pictures,
		hiddenPictures,
		hiddenCount: hiddenPictures.length,
		effects,
		entries,
		badges: { money: 0, stores: 0, staff: 0, supply: 0 },
		alertCount: allAlerts.length,
		...overrides
	};
}

function baseProps(overrides: Record<string, unknown> = {}) {
	return {
		i18n: createI18n('en'),
		model: makeModel([]),
		onSelectAlert: vi.fn(),
		onOpenEvents: vi.fn(),
		...overrides
	};
}

describe('AlertColumn', () => {
	beforeEach(async () => {
		await page.viewport(1440, 900);
	});

	it('renders pictures in read-model order with count, days left, art kinds and announcement', async () => {
		const first = alert('a1', {
			message: 'Store 1 low on water',
			storeId: 'store-1'
		});
		const second = alert('a2', {
			message: 'Store 2 low on water',
			storeId: 'store-2'
		});
		const loan = alert('a3', {
			kind: 'upcomingLoanPayment',
			message: 'Loan payment due in 5 days',
			loanId: 'loan-1'
		});
		const model = makeModel(
			[
				{
					type: 'picture',
					picture: picture({
						id: 'store-stock:snacks',
						alerts: [first, second],
						art: { kind: 'image', path: '/assets/game/products/snacks.png' }
					})
				},
				{
					type: 'picture',
					picture: picture({
						id: 'upcomingLoanPayment:loan-1',
						kind: 'upcomingLoanPayment',
						urgency: 7,
						alerts: [loan],
						daysLeft: 5,
						art: { kind: 'icon', name: 'bank' },
						badge: 'money'
					})
				},
				{ type: 'effects', picture: effectsPicture() }
			],
			{ alertCount: 4 }
		);
		render(AlertColumn, baseProps({ model }));

		const column = page.getByRole('complementary', { name: 'Alerts' });
		await expect.element(column).toBeVisible();
		const buttons = Array.from(document.querySelectorAll('.alert-picture'));
		expect(buttons.map((node) => node.getAttribute('data-picture-id'))).toEqual([
			'store-stock:snacks',
			'upcomingLoanPayment:loan-1',
			'effects'
		]);
		expect(buttons.map((node) => node.querySelector('.alert-badge')?.textContent ?? null)).toEqual([
			'2',
			'5',
			'2'
		]);
		expect(buttons.map((node) => node.getAttribute('aria-label'))).toEqual([
			'Store 1 low on water (2)',
			'Loan payment due in 5 days (5 days left)',
			'Active effects: 1 (2 days left)'
		]);
		expect(buttons.map((node) => node.getAttribute('data-tone'))).toEqual([
			'danger',
			'info',
			'warning'
		]);
		expect(buttons[0]!.querySelector('img')?.getAttribute('src')).toContain(
			'/assets/game/products/snacks.png'
		);
		expect(buttons[1]!.querySelector('img')?.getAttribute('src')).toContain(
			'/assets/game/ui/icons/bank.png'
		);
		expect(buttons[2]!.querySelector('.portrait')?.getAttribute('data-staff-id')).toBe(
			'expansion-opportunity'
		);
		await expect.element(page.getByRole('status')).toHaveTextContent('4 alerts');
	});

	it('uses danger for acute cash-risk finance alerts', async () => {
		const missed = alert('missed', {
			kind: 'missedLoanPayment',
			message: 'Loan payment missed',
			loanId: 'loan-1'
		});
		const runway = alert('runway', { kind: 'lowCashRunway', message: 'Cash runway is 2 days' });
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({
					id: 'missedLoanPayment:loan-1',
					kind: 'missedLoanPayment',
					urgency: 1,
					alerts: [missed],
					art: { kind: 'icon', name: 'bank' },
					badge: 'money'
				})
			},
			{
				type: 'picture',
				picture: picture({
					id: 'lowCashRunway',
					kind: 'lowCashRunway',
					urgency: 2,
					alerts: [runway],
					art: { kind: 'icon', name: 'bank' },
					badge: 'money'
				})
			}
		]);
		render(AlertColumn, baseProps({ model }));

		const tones = Array.from(document.querySelectorAll('.alert-picture')).map((node) =>
			node.getAttribute('data-tone')
		);
		expect(tones).toEqual(['danger', 'danger']);
	});

	it('shows the nearest bank deadline on a grouped picture while keeping its loan count', async () => {
		const dueToday = alert('loan-1', {
			kind: 'upcomingLoanPayment',
			message: 'Loan payment due',
			loanId: 'loan-1'
		});
		const later = alert('loan-2', {
			kind: 'upcomingLoanPayment',
			message: 'Loan payment due',
			loanId: 'loan-2'
		});
		const model = makeModel(
			[
				{
					type: 'picture',
					picture: picture({
						id: 'upcomingLoanPayment:bank',
						kind: 'upcomingLoanPayment',
						urgency: 7,
						subject: { kind: 'bank' },
						alerts: [dueToday, later],
						count: 2,
						daysLeft: 0,
						art: { kind: 'icon', name: 'bank' },
						badge: 'money'
					})
				}
			],
			{ badges: { money: 2, stores: 0, staff: 0, supply: 0 } }
		);
		render(AlertColumn, baseProps({ model }));

		const trigger = page.getByRole('button', { name: 'Loan payment due (2) (0 days left)' });
		await expect.element(trigger).toBeVisible();
		expect(trigger.element().querySelector('.alert-badge')?.textContent).toBe('0');
		await trigger.click();
		expect(document.querySelectorAll('.alert-row')).toHaveLength(2);
	});

	it('opens a single alert directly and keeps route-targeted event-effect leads', async () => {
		const routeAlert = alert('route-effect', {
			kind: 'event-modifier',
			message: 'Freight disruption on route 1',
			modifierId: 'modifier-1',
			routeId: 'route-1'
		});
		const onSelectAlert = vi.fn();
		const onOpenEvents = vi.fn();
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({
					id: 'event-modifier:route',
					kind: 'event-modifier',
					urgency: 11,
					alerts: [routeAlert],
					art: { kind: 'portrait', personId: 'freight-disruption' },
					badge: 'supply'
				})
			}
		]);
		render(AlertColumn, baseProps({ model, onSelectAlert, onOpenEvents }));

		await page.getByRole('button', { name: 'Freight disruption on route 1' }).click();
		expect(onSelectAlert).toHaveBeenCalledTimes(1);
		const selected = onSelectAlert.mock.calls[0]![0] as GameAlert;
		expect(selected.id).toBe('route-effect');
		expect(selected.routeId).toBe('route-1');
		expect(onOpenEvents).not.toHaveBeenCalled();
		expect(document.querySelector('.alert-list')).toBeNull();
		await expect.element(page.getByRole('status')).toHaveTextContent('1 alert');
	});

	it('keeps only one alert list open across keyboard and pointer activation', async () => {
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const third = alert('b1', { message: 'Staff shortage' });
		const fourth = alert('b2', { message: 'Manager shortage' });
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:snacks', alerts: [first, second] })
			},
			{
				type: 'picture',
				picture: picture({ id: 'staff:shortage', alerts: [third, fourth] })
			}
		]);
		render(AlertColumn, baseProps({ model }));

		const firstButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		const secondButton = page.getByRole('button', { name: 'Staff shortage (2)' });
		const groupLists = () => document.querySelectorAll('.alert-list.group-list');

		(await firstButton.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(firstButton).toHaveAttribute('aria-expanded', 'true');
		await expect.element(page.getByRole('button', { name: 'Store 2 low on water' })).toBeVisible();
		expect(groupLists()).toHaveLength(1);

		// Tab past the two alert rows to the second trigger, then activate it.
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();
		expect(document.activeElement).toBe(secondButton.element());
		await userEvent.keyboard(' ');
		await expect.element(secondButton).toHaveAttribute('aria-expanded', 'true');
		await expect.element(firstButton).toHaveAttribute('aria-expanded', 'false');
		await expect.element(page.getByRole('button', { name: 'Manager shortage' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Store 2 low on water' }))
			.not.toBeInTheDocument();
		expect(groupLists()).toHaveLength(1);

		// Pointer activation closes the keyboard-opened list.
		await firstButton.click();
		await expect.element(firstButton).toHaveAttribute('aria-expanded', 'true');
		await expect.element(secondButton).toHaveAttribute('aria-expanded', 'false');
		expect(groupLists()).toHaveLength(1);

		// Keyboard activation closes the pointer-opened list.
		(await secondButton.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(secondButton).toHaveAttribute('aria-expanded', 'true');
		await expect.element(firstButton).toHaveAttribute('aria-expanded', 'false');
		expect(groupLists()).toHaveLength(1);
	});

	it('closes the open group when a keyboard user selects a single alert', async () => {
		const groupFirst = alert('a1', { message: 'Store 1 low on water' });
		const groupSecond = alert('a2', { message: 'Store 2 low on water' });
		const single = alert('b1', { message: 'Single alert' });
		const onSelectAlert = vi.fn();
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:group', alerts: [groupFirst, groupSecond] })
			},
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:single', alerts: [single] })
			}
		]);
		render(AlertColumn, baseProps({ model, onSelectAlert }));

		const groupButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		const singleButton = page.getByRole('button', { name: 'Single alert' });
		(await groupButton.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'true');
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();
		expect(document.activeElement).toBe(singleButton.element());
		await userEvent.keyboard('{Enter}');

		expect(onSelectAlert).toHaveBeenCalledWith(single);
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'false');
		expect(document.querySelector('.alert-list')).toBeNull();
		expect(document.activeElement).toBe(singleButton.element());
	});

	it('closes the open group when a keyboard user opens and closes Events', async () => {
		const groupFirst = alert('a1', { message: 'Store 1 low on water' });
		const groupSecond = alert('a2', { message: 'Store 2 low on water' });
		let modal: ReturnType<typeof render> | null = null;
		const onOpenEvents = vi.fn(() => {
			modal = render(GameModal, {
				title: 'Events',
				closeLabel: 'Close Events',
				onClose: async () => {
					await modal?.unmount();
					modal = null;
				},
				children: eventsBody
			});
		});
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:group', alerts: [groupFirst, groupSecond] })
			},
			{ type: 'effects', picture: effectsPicture({ activeCount: 1, daysLeft: null }) }
		]);
		render(AlertColumn, baseProps({ model, onOpenEvents }));

		const groupButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		(await groupButton.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'true');
		await userEvent.tab();
		await userEvent.tab();
		await userEvent.tab();
		const effects = page.getByRole('button', { name: 'Active effects: 1' });
		expect(document.activeElement).toBe(effects.element());
		await userEvent.keyboard('{Enter}');

		expect(onOpenEvents).toHaveBeenCalledTimes(1);
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'false');
		expect(document.querySelector('.alert-list')).toBeNull();
		const dialog = page.getByRole('dialog', { name: 'Events' });
		await expect.element(dialog).toBeVisible();
		await page.getByRole('button', { name: 'Close Events' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
		expect(document.activeElement).toBe(effects.element());
	});

	it('closes a hidden group list when another top-level trigger opens', async () => {
		const first = alert('v1', { message: 'Store 1 low on water' });
		const second = alert('v2', { message: 'Store 2 low on water' });
		const hiddenFirst = alert('h1', { message: 'Hidden group first' });
		const hiddenSecond = alert('h2', { message: 'Hidden group second' });
		const visiblePicture = picture({
			id: 'store-stock:snacks',
			alerts: [first, second]
		});
		const hiddenPicture = picture({
			id: 'store-stock:bread',
			alerts: [hiddenFirst, hiddenSecond]
		});
		const model = makeModel([
			{ type: 'picture', picture: visiblePicture },
			{ type: 'more', hiddenCount: 1, pictures: [hiddenPicture] }
		]);
		render(AlertColumn, baseProps({ model }));

		await page.getByRole('button', { name: 'Show 1 hidden alert pictures' }).click();
		const hiddenList = page.getByRole('group', { name: 'Hidden alert pictures' });
		await hiddenList.getByRole('button', { name: 'Hidden group first (2)' }).click();
		await expect.element(page.getByRole('button', { name: 'Hidden group second' })).toBeVisible();

		const visibleTrigger = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		(await visibleTrigger.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(hiddenList).not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: 'Store 2 low on water' })).toBeVisible();
		expect(document.querySelectorAll('.alert-list')).toHaveLength(1);
	});

	it('opens a grouped picture list and selects one alert from it', async () => {
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const onSelectAlert = vi.fn();
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({
					id: 'store-stock:snacks',
					alerts: [first, second]
				})
			}
		]);
		render(AlertColumn, baseProps({ model, onSelectAlert }));

		const groupButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'false');
		await groupButton.click();
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'true');
		const list = page.getByRole('group', { name: 'Alerts list' });
		await expect.element(list).toBeVisible();
		await list.getByRole('button', { name: 'Store 2 low on water' }).click();
		expect(onSelectAlert).toHaveBeenCalledWith(second);
		await expect.element(list).not.toBeInTheDocument();

		await groupButton.click();
		await expect.element(list).toBeVisible();
		await groupButton.click();
		await expect.element(list).not.toBeInTheDocument();

		await groupButton.click();
		await expect.element(list).toBeVisible();
		document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
		await expect.element(list).not.toBeInTheDocument();
	});

	it('opens the hidden-picture list from +N and handles hidden singles and groups', async () => {
		const visible = alert('visible', { message: 'Visible alert' });
		const hiddenSingle = alert('hidden-1', { message: 'Hidden single alert' });
		const hiddenGroupFirst = alert('hidden-2', { message: 'Hidden group first' });
		const hiddenGroupSecond = alert('hidden-3', { message: 'Hidden group second' });
		const hiddenPictures = [
			picture({ id: 'hidden:single', alerts: [hiddenSingle] }),
			picture({
				id: 'hidden:group',
				alerts: [hiddenGroupFirst, hiddenGroupSecond]
			})
		];
		const onSelectAlert = vi.fn();
		const model = makeModel(
			[
				{ type: 'picture', picture: picture({ id: 'visible', alerts: [visible] }) },
				{ type: 'more', hiddenCount: hiddenPictures.length, pictures: hiddenPictures }
			],
			{ hiddenPictures }
		);
		render(AlertColumn, baseProps({ model, onSelectAlert }));

		const more = page.getByRole('button', { name: 'Show 2 hidden alert pictures' });
		await expect.element(more).toHaveTextContent('+2');
		await more.click();
		const hiddenList = page.getByRole('group', { name: 'Hidden alert pictures' });
		await expect.element(hiddenList).toBeVisible();
		await expect
			.element(hiddenList.getByRole('button', { name: 'Hidden single alert' }))
			.not.toHaveAttribute('aria-expanded');
		await expect
			.element(hiddenList.getByRole('button', { name: 'Hidden group first (2)' }))
			.toHaveAttribute('aria-expanded', 'false');
		await hiddenList.getByRole('button', { name: 'Hidden single alert' }).click();
		expect(onSelectAlert).toHaveBeenLastCalledWith(hiddenSingle);
		await expect.element(hiddenList).not.toBeInTheDocument();

		await more.click();
		const hiddenGroup = hiddenList.getByRole('button', { name: 'Hidden group first (2)' });
		await expect.element(hiddenGroup).toHaveAttribute('aria-expanded', 'false');
		await hiddenGroup.click();
		const groupList = page.getByRole('group', { name: 'Alerts list' });
		await expect.element(groupList).toBeVisible();
		const back = groupList.getByRole('button', { name: 'Back' });
		await expect.element(back).toBeVisible();
		await back.click();
		await expect.element(hiddenList).toBeVisible();
		await hiddenList.getByRole('button', { name: 'Hidden group first (2)' }).click();
		await groupList.getByRole('button', { name: 'Hidden group second' }).click();
		expect(onSelectAlert).toHaveBeenCalledWith(hiddenGroupSecond);
	});

	it('moves focus into and back out of a hidden grouped row', async () => {
		const hiddenGroupFirst = alert('hidden-1', { message: 'Hidden group first' });
		const hiddenGroupSecond = alert('hidden-2', { message: 'Hidden group second' });
		const hiddenPictures = [
			picture({ id: 'hidden:group', alerts: [hiddenGroupFirst, hiddenGroupSecond] })
		];
		const model = makeModel([
			{ type: 'more', hiddenCount: hiddenPictures.length, pictures: hiddenPictures }
		]);
		render(AlertColumn, baseProps({ model }));

		await page.getByRole('button', { name: 'Show 1 hidden alert pictures' }).click();
		const hiddenList = page.getByRole('group', { name: 'Hidden alert pictures' });
		const row = hiddenList.getByRole('button', { name: 'Hidden group first (2)' });
		(await row.element()).focus();
		await userEvent.keyboard('{Enter}');

		const back = page.getByRole('button', { name: 'Back' });
		await expect.element(back).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(row).toHaveFocus();
	});

	it('keeps focus that moved outside before a hidden group finishes rendering', async () => {
		const hiddenPictures = [
			picture({
				id: 'hidden:group',
				alerts: [alert('h1', { message: 'Hidden group first' }), alert('h2')]
			})
		];
		render(
			AlertColumn,
			baseProps({ model: makeModel([{ type: 'more', hiddenCount: 1, pictures: hiddenPictures }]) })
		);
		await page.getByRole('button', { name: 'Show 1 hidden alert pictures' }).click();
		const row = page.getByRole('button', { name: 'Hidden group first (2)' });
		const rowElement = row.element() as HTMLButtonElement;
		const outside = document.createElement('button');
		outside.textContent = 'Outside';
		document.body.appendChild(outside);
		try {
			rowElement.focus();
			rowElement.click();
			outside.focus();
			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(document.activeElement).toBe(outside);
		} finally {
			outside.remove();
		}
	});

	it('closes an open list on Escape, returns focus and keeps the key from the page', async () => {
		const pageKeydown = vi.fn();
		window.addEventListener('keydown', pageKeydown);
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({
					id: 'stock',
					alerts: [alert('a1', { message: 'Store 1 low on water' }), alert('a2')]
				})
			}
		]);
		render(AlertColumn, baseProps({ model }));
		const trigger = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await expect.element(trigger).toBeVisible();

		// A bare click() leaves focus alone, like a pointer press in WebKit.
		(trigger.element() as HTMLButtonElement).click();
		await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');
		await expect.element(trigger).toHaveFocus();
		expect(pageKeydown).not.toHaveBeenCalled();

		await userEvent.keyboard('{Escape}');
		expect(pageKeydown).toHaveBeenCalledTimes(1);
		window.removeEventListener('keydown', pageKeydown);
	});

	it('steps out of a hidden group one level per Escape', async () => {
		const hiddenPictures = [
			picture({
				id: 'hidden:group',
				alerts: [alert('h1', { message: 'Hidden group first' }), alert('h2')]
			})
		];
		render(
			AlertColumn,
			baseProps({ model: makeModel([{ type: 'more', hiddenCount: 1, pictures: hiddenPictures }]) })
		);
		const more = page.getByRole('button', { name: 'Show 1 hidden alert pictures' });
		await more.click();
		const row = page.getByRole('button', { name: 'Hidden group first (2)' });
		await row.click();
		await expect.element(page.getByRole('button', { name: 'Back' })).toHaveFocus();

		await userEvent.keyboard('{Escape}');
		await expect.element(row).toHaveFocus();
		await expect.element(more).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{Escape}');
		await expect.element(more).toHaveAttribute('aria-expanded', 'false');
		await expect.element(more).toHaveFocus();
	});

	it('focuses the list trigger before reporting a chosen alert', async () => {
		const focused: (string | null)[] = [];
		const onSelectAlert = vi.fn(() => {
			focused.push(document.activeElement?.getAttribute('aria-label') ?? null);
		});
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({
					id: 'stock',
					alerts: [
						alert('a1', { message: 'Store 1 low on water' }),
						alert('a2', { message: 'Store 2 low on water' })
					]
				})
			},
			{
				type: 'more',
				hiddenCount: 2,
				pictures: [
					picture({ id: 'single', alerts: [alert('h1', { message: 'Hidden single' })] }),
					picture({
						id: 'group',
						alerts: [
							alert('h2', { message: 'Hidden group first' }),
							alert('h3', { message: 'Hidden group second' })
						]
					})
				]
			}
		]);
		render(AlertColumn, baseProps({ model, onSelectAlert }));

		await page.getByRole('button', { name: 'Store 1 low on water (2)' }).click();
		await page.getByRole('button', { name: 'Store 2 low on water' }).click();
		const more = page.getByRole('button', { name: 'Show 2 hidden alert pictures' });
		await more.click();
		await page.getByRole('button', { name: 'Hidden single' }).click();
		await more.click();
		await page.getByRole('button', { name: 'Hidden group first (2)' }).click();
		await page.getByRole('button', { name: 'Hidden group second' }).click();

		expect(focused).toEqual([
			'Store 1 low on water (2)',
			'Show 2 hidden alert pictures',
			'Show 2 hidden alert pictures'
		]);
	});

	it('closes an open group list when its picture leaves the model and stays closed if it returns', async () => {
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const pictureModel = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:snacks', alerts: [first, second] })
			}
		]);
		const view = render(AlertColumn, baseProps({ model: pictureModel }));

		const groupButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await groupButton.click();
		const list = page.getByRole('group', { name: 'Alerts list' });
		await expect.element(list).toBeVisible();

		await view.rerender(
			baseProps({
				model: makeModel([
					{
						type: 'picture',
						picture: picture({
							id: 'store-stock:snacks',
							alerts: [
								alert('a1', { message: 'Store 1 low on water' }),
								alert('a2', { message: 'Store 2 low on water' })
							]
						})
					}
				])
			})
		);
		await expect.element(list).toBeVisible();

		await view.rerender(baseProps({ model: makeModel([]) }));
		await expect.element(list).not.toBeInTheDocument();

		await view.rerender(baseProps({ model: pictureModel }));
		await expect.element(groupButton).toHaveAttribute('aria-expanded', 'false');
		await expect.element(list).not.toBeInTheDocument();
	});

	it('collapses an open group and restores focus when a live update leaves one alert', async () => {
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const groupedModel = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:snacks', alerts: [first, second] })
			}
		]);
		const singleModel = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:snacks', alerts: [first] })
			}
		]);
		const view = render(AlertColumn, baseProps({ model: groupedModel }));

		const groupButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await groupButton.click();
		const secondRow = page.getByRole('button', { name: 'Store 2 low on water' });
		(await secondRow.element()).focus();
		await expect.element(page.getByRole('group', { name: 'Alerts list' })).toBeVisible();

		await view.rerender(baseProps({ model: singleModel }));
		await expect.element(page.getByRole('group', { name: 'Alerts list' })).not.toBeInTheDocument();
		const singleButton = page.getByRole('button', { name: 'Store 1 low on water' });
		await expect.element(singleButton).not.toHaveAttribute('aria-expanded');
		await expect.element(singleButton).toHaveFocus();

		await view.rerender(baseProps({ model: groupedModel }));
		await expect
			.element(page.getByRole('button', { name: 'Store 1 low on water (2)' }))
			.toHaveAttribute('aria-expanded', 'false');
		expect(document.querySelector('.alert-list')).toBeNull();
	});

	it('closes an open hidden group list and a +N list when their sources disappear without reopening', async () => {
		const visible = alert('visible', { message: 'Visible alert' });
		const hiddenSingle = alert('hidden-1', { message: 'Hidden single alert' });
		const hiddenGroupFirst = alert('hidden-2', { message: 'Hidden group first' });
		const hiddenGroupSecond = alert('hidden-3', { message: 'Hidden group second' });
		const hiddenPictures = [
			picture({ id: 'hidden:single', alerts: [hiddenSingle] }),
			picture({ id: 'hidden:group', alerts: [hiddenGroupFirst, hiddenGroupSecond] })
		];
		const withMore = makeModel(
			[
				{ type: 'picture', picture: picture({ id: 'visible', alerts: [visible] }) },
				{ type: 'more', hiddenCount: hiddenPictures.length, pictures: hiddenPictures }
			],
			{ hiddenPictures }
		);
		const view = render(AlertColumn, baseProps({ model: withMore }));

		const more = page.getByRole('button', { name: 'Show 2 hidden alert pictures' });
		await more.click();
		const hiddenList = page.getByRole('group', { name: 'Hidden alert pictures' });
		await expect.element(hiddenList).toBeVisible();
		await hiddenList.getByRole('button', { name: 'Hidden group first (2)' }).click();
		const groupList = page.getByRole('group', { name: 'Alerts list' });
		await expect.element(groupList).toBeVisible();

		const remainingHidden = [picture({ id: 'hidden:single', alerts: [hiddenSingle] })];
		await view.rerender(
			baseProps({
				model: makeModel(
					[
						{ type: 'picture', picture: picture({ id: 'visible', alerts: [visible] }) },
						{ type: 'more', hiddenCount: remainingHidden.length, pictures: remainingHidden }
					],
					{ hiddenPictures: remainingHidden }
				)
			})
		);
		await expect.element(groupList).not.toBeInTheDocument();
		await expect.element(hiddenList).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Show 1 hidden alert pictures' }))
			.toHaveAttribute('aria-expanded', 'true');

		await view.rerender(baseProps({ model: withMore }));
		await expect.element(groupList).not.toBeInTheDocument();
		await expect.element(hiddenList).toBeVisible();
		await expect
			.element(hiddenList.getByRole('button', { name: 'Hidden group first (2)' }))
			.toBeVisible();

		const noHidden = makeModel([
			{ type: 'picture', picture: picture({ id: 'visible', alerts: [visible] }) }
		]);
		await view.rerender(baseProps({ model: noHidden }));
		await expect.element(hiddenList).not.toBeInTheDocument();
		expect(document.querySelector('.alert-more')).toBeNull();

		await view.rerender(baseProps({ model: withMore }));
		await expect.element(more).toHaveAttribute('aria-expanded', 'false');
		await expect.element(hiddenList).not.toBeInTheDocument();
	});

	it('invalidates open groups when their picture moves between visible and hidden lists', async () => {
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const filler = alert('filler', { message: 'Filler alert' });
		const extra = alert('extra', { message: 'Extra hidden alert' });
		const targetPicture = picture({ id: 'store-stock:snacks', alerts: [first, second] });
		const fillerPicture = picture({ id: 'store-stock:filler', alerts: [filler] });
		const extraPicture = picture({ id: 'store-stock:extra', alerts: [extra] });
		const visibleModel = makeModel([
			{ type: 'picture', picture: targetPicture },
			{ type: 'picture', picture: fillerPicture }
		]);
		const movedHiddenModel = makeModel([
			{ type: 'picture', picture: fillerPicture },
			{ type: 'more', hiddenCount: 1, pictures: [targetPicture] }
		]);
		const hiddenWithOtherModel = makeModel([
			{ type: 'picture', picture: fillerPicture },
			{ type: 'more', hiddenCount: 2, pictures: [targetPicture, extraPicture] }
		]);
		const movedVisibleWithOtherModel = makeModel([
			{ type: 'picture', picture: targetPicture },
			{ type: 'picture', picture: fillerPicture },
			{ type: 'more', hiddenCount: 1, pictures: [extraPicture] }
		]);
		const view = render(AlertColumn, baseProps({ model: visibleModel }));

		const visibleGroupButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await visibleGroupButton.click();
		const groupList = page.getByRole('group', { name: 'Alerts list' });
		await expect.element(groupList).toBeVisible();

		// Visible -> hidden while open closes the list instead of showing a no-op Back.
		await view.rerender(baseProps({ model: movedHiddenModel }));
		await expect.element(groupList).not.toBeInTheDocument();
		expect(document.querySelector('.alert-back')).toBeNull();
		await expect
			.element(page.getByRole('button', { name: 'Show 1 hidden alert pictures' }))
			.toHaveAttribute('aria-expanded', 'false');

		// Returning to the visible list does not reopen the stale group list.
		await view.rerender(baseProps({ model: visibleModel }));
		await expect.element(visibleGroupButton).toHaveAttribute('aria-expanded', 'false');
		await expect.element(groupList).not.toBeInTheDocument();

		// Hidden -> visible while open also invalidates the hidden group list.
		await view.rerender(baseProps({ model: hiddenWithOtherModel }));
		const more = page.getByRole('button', { name: 'Show 2 hidden alert pictures' });
		await more.click();
		const hiddenList = page.getByRole('group', { name: 'Hidden alert pictures' });
		await expect.element(hiddenList).toBeVisible();
		await hiddenList.getByRole('button', { name: 'Store 1 low on water (2)' }).click();
		await expect.element(groupList).toBeVisible();
		await expect.element(groupList.getByRole('button', { name: 'Back' })).toBeVisible();
		expect(
			getComputedStyle(document.querySelector('.hidden-list .alert-list-title')!).display
		).toBe('none');
		expect(
			getComputedStyle(
				document.querySelector('.hidden-list > .alert-disclosure:not(:has(.group-list))')!
			).display
		).toBe('none');

		await view.rerender(baseProps({ model: movedVisibleWithOtherModel }));
		await expect.element(groupList).not.toBeInTheDocument();
		await expect.element(hiddenList).toBeVisible();
		const movedVisibleButton = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await expect.element(movedVisibleButton).toHaveAttribute('aria-expanded', 'false');
		await expect
			.element(page.getByRole('button', { name: 'Show 1 hidden alert pictures' }))
			.toBeVisible();

		await movedVisibleButton.click();
		await expect.element(groupList).toBeVisible();
		expect(document.querySelector('.alert-back')).toBeNull();
		await movedVisibleButton.click();
		await expect.element(groupList).not.toBeInTheDocument();
	});

	it('opens Events from the effects picture even without an alert', async () => {
		const onOpenEvents = vi.fn();
		const onSelectAlert = vi.fn();
		const model = makeModel(
			[{ type: 'effects', picture: effectsPicture({ activeCount: 1, daysLeft: null }) }],
			{ alertCount: 0 }
		);
		render(AlertColumn, baseProps({ model, onOpenEvents, onSelectAlert }));

		const effects = page.getByRole('button', { name: 'Active effects: 1' });
		await expect.element(effects).toBeVisible();
		await effects.click();
		expect(onOpenEvents).toHaveBeenCalledTimes(1);
		expect(onSelectAlert).not.toHaveBeenCalled();
	});

	it('renders an empty column with no announcement copy', async () => {
		render(AlertColumn, baseProps());

		await expect.element(page.getByRole('complementary', { name: 'Alerts' })).toBeVisible();
		expect(document.querySelectorAll('.alert-picture')).toHaveLength(0);
		expect(document.querySelector('.alerts-announce')?.textContent?.trim()).toBe('');
	});

	it('marks a missed loan payment as danger urgency', async () => {
		const missed = alert('missed', {
			kind: 'missedLoanPayment',
			message: 'Missed payment',
			loanId: 'loan-1'
		});
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({
					id: 'missedLoanPayment:loan-1',
					kind: 'missedLoanPayment',
					urgency: 1,
					alerts: [missed],
					badge: 'money'
				})
			}
		]);
		render(AlertColumn, baseProps({ model }));

		await expect
			.element(page.getByRole('button', { name: 'Missed payment' }))
			.toHaveAttribute('data-tone', 'danger');
	});

	it('closes the open list on Escape without leaking the key and restores trigger focus', async () => {
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'store-stock:snacks', alerts: [first, second] })
			}
		]);
		render(AlertColumn, baseProps({ model }));

		const trigger = page.getByRole('button', { name: 'Store 1 low on water (2)' });
		await trigger.click();
		const list = page.getByRole('group', { name: 'Alerts list' });
		await expect.element(list).toBeVisible();
		(await list.getByRole('button', { name: 'Store 2 low on water' }).element()).focus();

		let leaked = 0;
		const listener = (event: KeyboardEvent) => {
			if (event.key === 'Escape') leaked += 1;
		};
		window.addEventListener('keydown', listener);
		try {
			await userEvent.keyboard('{Escape}');
		} finally {
			window.removeEventListener('keydown', listener);
		}

		await expect.element(list).not.toBeInTheDocument();
		expect(leaked).toBe(0);
		expect(document.activeElement).toBe(trigger.element());
	});

	it('reduces the column and list to the phone form', async () => {
		await page.viewport(390, 844);
		const first = alert('a1', { message: 'Store 1 low on water' });
		const second = alert('a2', { message: 'Store 2 low on water' });
		const model = makeModel([
			{
				type: 'picture',
				picture: picture({ id: 'stock', alerts: [first, second] })
			}
		]);
		render(AlertColumn, baseProps({ model }));

		const column = document.querySelector('.alert-column')!.getBoundingClientRect();
		const pictureRect = document.querySelector('.alert-picture')!.getBoundingClientRect();
		expect(column.left).toBeCloseTo(14, 0);
		expect(column.top).toBeCloseTo(70, 0);
		expect(column.width).toBeCloseTo(54, 0);
		expect(pictureRect.width).toBeCloseTo(54, 0);
		expect(pictureRect.right).toBeLessThanOrEqual(390);

		await page.getByRole('button', { name: 'Store 1 low on water (2)' }).click();
		const list = document.querySelector('.alert-list')!.getBoundingClientRect();
		expect(list.left).toBeGreaterThanOrEqual(0);
		expect(list.right).toBeLessThanOrEqual(390);
		expect(list.bottom).toBeLessThanOrEqual(844);
	});
});
