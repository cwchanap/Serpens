import './layout.css';
import '$lib/styles/tokens.css';
import '$lib/styles/frames.css';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	createTwoIndustryCityGame,
	withRecurringRoutes
} from '$lib/game/interCityLogistics.testUtils';
import { decisionContextCashPressure } from '$lib/game/decisionContext';
import { INDUSTRIAL_BUILDING_TYPES } from '$lib/game/industry';
import { getStaffXpForLevel } from '$lib/game/staffLeveling';
import { buildDailyResultView } from '$lib/game/reports';
import { simulateDay } from '$lib/game/simulateDay';
import { createNewGame } from '$lib/game/state';
import type {
	DecisionItem,
	GameState,
	IndustrialBuildingTypeId,
	ProductId,
	RecurringRoute
} from '$lib/game/types';
import type { GameRouteCommitResult } from '$lib/game/commandResult';
import type { RecurringRouteInput } from '$lib/game/interCityLogistics';
import { createI18n, type I18nBundle } from '$lib/i18n';
import { createRoutePreviewGame } from './routePreviewGame';
import {
	createManagementUi,
	type ManagementUi,
	type ManagementUiCommands
} from './managementUi.svelte';
import { createSupplyPlannerUi, type SupplyPlannerUi } from './supplyPlannerUi.svelte';
import type { SupplyPlannerHandoffHost } from './supplyPlannerRoute';
import { createMutationAvailability, type MutationAvailability } from './gameRouteController';
import { createRouteKeyboard } from './routeKeyboard';
import ManagementPanelHost from './ManagementPanelHost.svelte';
import ManagementPanelHostHarness from './ManagementPanelHostHarness.svelte';

vi.mock('$lib/game/financeMetrics', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/game/financeMetrics')>();
	return { ...original, getFinanceMetrics: vi.fn(original.getFinanceMetrics) };
});
vi.mock('$lib/components/game/logisticsPanel', async (importOriginal) => {
	const original = await importOriginal<typeof import('$lib/components/game/logisticsPanel')>();
	return { ...original, buildLogisticsPanelView: vi.fn(original.buildLogisticsPanelView) };
});

type OpenAt =
	| 'goals'
	| 'events'
	| 'stores'
	| 'staff'
	| 'ledger'
	| 'details'
	| 'chains'
	| 'routes'
	| 'advisor';

interface HostProps {
	ui: ManagementUi;
	planner: SupplyPlannerUi;
	game: GameState | null;
	fallback: GameState;
	mode: 'sandbox' | 'scenario';
	i18n: I18nBundle;
	availability: MutationAvailability;
	disabledReason: string | null;
	commands: ManagementUiCommands;
	onRouteRemoved: (routeId: string) => void;
	onOpenStore: (storeId: string, productId: ProductId | null) => void;
	onBuildStore: () => void;
	canBuildStore: boolean;
}

function managementCommands(): ManagementUiCommands {
	const unavailable = async () => ({ status: 'unavailable' }) as GameRouteCommitResult;
	return {
		updatePolicy: vi.fn(unavailable),
		setPolicyOverride: vi.fn(unavailable),
		clearPolicyOverrideField: vi.fn(unavailable),
		setManagerDelegation: vi.fn(unavailable),
		removeManagerDelegation: vi.fn(unavailable),
		resolveDecision: vi.fn(unavailable),
		hireStaff: vi.fn(unavailable),
		assignStaff: vi.fn(unavailable),
		unassignStaff: vi.fn(unavailable),
		releaseStaff: vi.fn(unavailable),
		promoteStaff: vi.fn(unavailable),
		setRetailSupplySource: vi.fn(unavailable),
		borrowWorkingCapital: vi.fn(unavailable),
		repayFinanceLoan: vi.fn(unavailable),
		payOffFinanceLoan: vi.fn(unavailable),
		refinanceFinanceLoan: vi.fn(unavailable),
		dispatchManualTransfer: vi.fn(unavailable),
		createRecurringRoute: vi.fn(unavailable),
		updateRecurringRoute: vi.fn(unavailable),
		pauseRecurringRoute: vi.fn(unavailable),
		resumeRecurringRoute: vi.fn(unavailable),
		reprioritizeRecurringRoute: vi.fn(unavailable),
		removeRecurringRoute: vi.fn(unavailable)
	};
}

function compositionGame(): GameState {
	const baseGame = createNewGame('convenience', 20_260_808);
	const store = baseGame.stores[0]!;
	const sourceStaff = baseGame.staff[0]!;
	const promotionXp = getStaffXpForLevel(1);
	const decision: DecisionItem = {
		kind: 'system',
		id: 'host-cash-pressure',
		title: 'Cash pressure',
		context: decisionContextCashPressure(),
		expiresOnDay: 14,
		options: [
			{
				id: 'continue',
				label: 'Continue',
				description: 'Keep the current operating plan.'
			}
		]
	};

	return {
		...baseGame,
		day: 12,
		cash: 123_456,
		staff: [
			{
				...sourceStaff,
				id: 'host-assigned-staff',
				name: 'Assigned Host Staff',
				role: 'manager',
				assignedStoreId: store.id,
				level: 1,
				xp: promotionXp
			},
			{
				...sourceStaff,
				id: 'host-unassigned-staff',
				name: 'Unassigned Host Staff',
				role: 'manager',
				assignedStoreId: null,
				level: 1,
				xp: promotionXp
			}
		],
		decisions: [decision]
	};
}

function routeFixture(overrides: Partial<RecurringRoute> & { id: string }): RecurringRoute {
	return {
		originCityId: 'industry-city',
		destinationCityId: 'breadbasket-basin',
		materialId: 'water',
		capacity: 30,
		frequencyDays: 3,
		leadTimeDays: 2,
		transportCostPerUnit: 2,
		priority: 1,
		state: 'active',
		nextDispatchOnDay: 0,
		...overrides
	};
}

function routesGame(): GameState {
	return withRecurringRoutes(createTwoIndustryCityGame(), [
		routeFixture({ id: 'route-1' }),
		routeFixture({
			id: 'route-2',
			originCityId: 'breadbasket-basin',
			destinationCityId: 'industry-city',
			materialId: 'grain'
		})
	]);
}

function mutationAvailability(overrides: Partial<MutationAvailability> = {}): MutationAvailability {
	return {
		...createMutationAvailability({ playMode: 'sandbox', pending: false, definition: null }),
		...overrides
	};
}

function openAtEntry(ui: ManagementUi, openAt: OpenAt): void {
	switch (openAt) {
		case 'goals':
			ui.openDestination('goals');
			break;
		case 'events':
			ui.openDestination('events');
			break;
		case 'stores':
			ui.openDestination('stores', 'stores');
			break;
		case 'staff':
			ui.openDestination('staff', 'staff');
			break;
		case 'ledger':
			ui.openDestination('money', 'ledger');
			break;
		case 'details':
			ui.openDestination('money', 'details');
			break;
		case 'chains':
			ui.openDestination('supply', 'chains');
			break;
		case 'routes':
			ui.openDestination('supply', 'routes');
			break;
		case 'advisor':
			ui.openDestination('supply', 'advisor');
			break;
	}
}

type HostPropsOverrides = Partial<HostProps> & {
	openAt?: OpenAt | null;
	plannerHost?: Partial<SupplyPlannerHandoffHost>;
	plannerBuildingTypeIds?: IndustrialBuildingTypeId[];
};

function hostProps(overrides: HostPropsOverrides = {}): HostProps {
	const game = overrides.game !== undefined ? overrides.game : compositionGame();
	const i18n = createI18n('en');
	const availability = overrides.availability ?? mutationAvailability();
	const mode = overrides.mode ?? 'sandbox';
	const ui = createManagementUi({
		getOpenContext: () => ({ hasGame: game !== null, mode }),
		onOpen: vi.fn()
	});
	const planner = createSupplyPlannerUi({
		getGame: () => game,
		getRetailCityId: () => 'harbor-city',
		getAllowedProductIds: () => ['bottled-water', 'snacks'],
		getAllowedIndustryBuildingTypeIds: () =>
			overrides.plannerBuildingTypeIds ?? ['water-pump', 'warehouse'],
		getAllowedIndustrialPlacements: () => null,
		getAvailability: () => availability,
		createHost: (): SupplyPlannerHandoffHost => ({
			getGame: () => game,
			closeOverlays: vi.fn(),
			switchToSupplyCity: async () => false,
			armIndustryPlacement: vi.fn(),
			selectIndustryTile: vi.fn(),
			openLogistics: vi.fn(),
			openStores: vi.fn(),
			enterRailBuildMode: vi.fn(),
			canBuildRail: true,
			canManageLogistics: true,
			canSetRetailSupplySource: true,
			...overrides.plannerHost
		}),
		isAdvisorTabActive: () => ui.isAdvisorTabActive(),
		onOpenAdvisor: () => ui.openDestination('supply', 'advisor')
	});
	const { openAt = 'ledger', fallback, disabledReason, commands, onRouteRemoved } = overrides;
	const props: HostProps = {
		ui,
		planner,
		game,
		fallback: fallback ?? createRoutePreviewGame(),
		mode,
		i18n,
		availability,
		disabledReason: disabledReason ?? 'Unavailable in this challenge.',
		commands: commands ?? managementCommands(),
		onRouteRemoved: onRouteRemoved ?? vi.fn(),
		onOpenStore: vi.fn(),
		onBuildStore: vi.fn(),
		canBuildStore: true
	};
	if (openAt) openAtEntry(ui, openAt);
	return props;
}

async function clickRouteRemoveButton(routeId: string): Promise<void> {
	await vi.waitFor(() => {
		const row = document.getElementById(`logistics-route-${routeId}`);
		const button = row?.querySelector<HTMLElement>('button[aria-label="Remove route"]');
		expect(button).toBeTruthy();
		button!.click();
	});
}

/** Renders the host through the page-mirroring conditional-mount harness. */
function renderHarness(
	props: Omit<HostProps, 'onRouteRemoved'> & { initialSelectedRouteId?: string | null }
) {
	return render(ManagementPanelHostHarness, props);
}

function rootOutput(testId: string): string {
	return page.getByTestId(testId).element()?.textContent ?? '';
}

function deferredRemoval(): {
	remove: ManagementUiCommands['removeRecurringRoute'];
	settle: (result: GameRouteCommitResult) => void;
} {
	let settle!: (result: GameRouteCommitResult) => void;
	const promise = new Promise<GameRouteCommitResult>((resolve) => {
		settle = resolve;
	});
	return { remove: vi.fn(() => promise), settle };
}

describe('ManagementPanelHost', () => {
	it('changes the bars and the store trends with one window choice', async () => {
		let game = compositionGame();
		for (let day = 0; day < 20; day++) game = simulateDay(game);
		const props = hostProps({ openAt: 'ledger', game });
		render(ManagementPanelHost, props);
		const bars = page.getByTestId('cash-flow-bars');
		expect(bars.element().children).toHaveLength(14);
		await page.getByRole('button', { name: '7 days', exact: true }).click();
		expect(bars.element().children).toHaveLength(7);
		props.ui.openDestination('money', 'details');
		const trend = page.getByRole('img', { name: 'Revenue · 7 days' }).first();
		await expect.element(trend).toBeInTheDocument();
		const points = trend.element().querySelector('polyline')!.getAttribute('points')!;
		expect(points.split(' ')).toHaveLength(7);
	});

	it.each(['chains', 'routes', 'advisor', 'ledger', 'details', 'events', 'goals'] as const)(
		'puts the %s headings on paper, not on the wood shell',
		async (openAt) => {
			render(ManagementPanelHost, hostProps({ openAt }));
			const body = await vi.waitFor(() => {
				const node = document.querySelector(
					'[data-shell] > [class$="-body"], [data-shell] > [class*="-body "]'
				);
				expect(node).not.toBeNull();
				return node!;
			});
			const onWood = Array.from(body.querySelectorAll('h2, h3, h4, label, p'))
				.filter((node) => !node.closest('.paper, .money-card'))
				.map((node) => node.textContent)
				.filter((text) => text !== '');
			expect(onWood).toEqual([]);
		}
	);

	it('keeps the chosen window within the host lifetime', async () => {
		let game = compositionGame();
		for (let day = 0; day < 20; day++) game = simulateDay(game);
		const props = hostProps({ openAt: 'ledger', game });

		renderHarness(props);
		const sevenDay = page.getByRole('button', { name: '7 days', exact: true });
		await sevenDay.click();
		await expect.element(sevenDay).toHaveAttribute('aria-pressed', 'true');

		// A tab swap within the same Money drawer keeps the mounted host, and its window.
		props.ui.openDestination('money', 'details');
		await expect.element(page.getByTestId('money-details')).toBeVisible();
		props.ui.openDestination('money', 'ledger');
		await expect.element(sevenDay).toHaveAttribute('aria-pressed', 'true');

		// The user close unmounts the host through the conditional mount;
		// reopening mounts a fresh host with the default 14-day window.
		await page
			.getByRole('button', {
				name: props.i18n.t('route.controlTower.closePanel', { panel: 'Money' })
			})
			.click();
		await vi.waitFor(() => expect(rootOutput('host-mounted')).toBe('none'));
		props.ui.openDestination('money', 'ledger');
		await expect.element(sevenDay).toHaveAttribute('aria-pressed', 'false');
		await expect
			.element(page.getByRole('button', { name: '14 days', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
	});

	it('switches drawer tabs without closing on the active tab', async () => {
		expect.assertions(4);
		const props = hostProps({ openAt: 'ledger' });
		render(ManagementPanelHost, props);

		const tabs = page.getByRole('navigation');
		await tabs.getByRole('button', { name: 'Ledger', exact: true }).click();
		expect(props.ui.activeDestination).toBe('money');
		expect(props.ui.activeTab).toBe('ledger');
		await tabs.getByRole('button', { name: 'Details', exact: true }).click();
		expect(props.ui.activeTab).toBe('details');
		await expect.element(page.getByRole('dialog', { name: 'Money' })).toBeVisible();
	});

	it('moves lost focus to the active tab when the keyed panel is swapped', async () => {
		const props = hostProps({ openAt: 'ledger' });
		render(ManagementPanelHost, props);

		(page.getByRole('button', { name: '7 days' }).element() as HTMLElement).focus();
		props.ui.openDestination('money', 'details');

		const dialog = page.getByRole('dialog', { name: 'Money' });
		await vi.waitFor(() => {
			expect(document.activeElement?.getAttribute('data-tab-id')).toBe('details');
		});
		expect(dialog.element().contains(document.activeElement)).toBe(true);
	});

	it('renders no fabricated cash in the daily result before a company exists', async () => {
		expect.assertions(1);
		render(ManagementPanelHost, hostProps({ openAt: 'details', game: null }));

		expect(page.getByTestId('daily-result-current-cash').elements()).toHaveLength(0);
	});

	it('heads the money drawer with its name before a company exists', async () => {
		expect.assertions(2);
		const props = hostProps({ openAt: 'ledger', game: null });
		render(ManagementPanelHost, props);
		const drawer = page.getByRole('dialog', { name: 'Money' });
		await expect.element(drawer.getByRole('heading', { name: 'Money' })).toBeVisible();
		await expect.element(drawer.getByText('Current cash')).not.toBeInTheDocument();
	});

	it('heads the money drawer with the cash held and its two tabs', async () => {
		expect.assertions(5);
		const game = { ...compositionGame(), cash: 123_456 };
		render(ManagementPanelHost, hostProps({ openAt: 'ledger', game }));

		const moneyDialog = page.getByRole('dialog', { name: 'Money' });
		await expect.element(moneyDialog).toBeVisible();
		expect(moneyDialog.element().getAttribute('data-variant')).toBe('normal');
		await expect.element(moneyDialog.getByText('$123,456')).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Ledger', exact: true }))
			.toHaveAttribute('aria-pressed', 'true');
		await expect.element(page.getByTestId('money-ledger')).toBeVisible();
	});

	it('opens the details with the daily result from the host-derived view', async () => {
		expect.assertions(4);
		const game = simulateDay(compositionGame());
		const props = hostProps({ openAt: 'details', game });
		render(ManagementPanelHost, props);

		const view = buildDailyResultView(game.reports)!;
		const card = page.getByTestId('daily-result');
		await expect.element(card).toBeVisible();
		await expect.element(page.getByTestId('daily-result-day')).toHaveTextContent(
			props.i18n.t('dailyResult.dayCompletedResult', {
				day: props.i18n.format.integer(view.latest.day)
			})
		);
		await expect
			.element(page.getByTestId('daily-result-revenue'))
			.toHaveTextContent(props.i18n.format.currency(view.latest.revenue));
		const first = page.getByTestId('money-details').element().firstElementChild!;
		expect(first.contains(card.element())).toBe(true);
	});

	it('shows the labeled current cash from game state, not the report cashAfter', async () => {
		expect.assertions(3);
		const game = { ...simulateDay(compositionGame()), cash: 999_987 };
		const props = hostProps({ openAt: 'details', game });
		render(ManagementPanelHost, props);

		const cashAfter = buildDailyResultView(game.reports)!.latest.cashAfter;
		expect(props.i18n.format.currency(cashAfter)).not.toBe(props.i18n.format.currency(999_987));
		await expect
			.element(page.getByTestId('daily-result-current-cash'))
			.toHaveTextContent(props.i18n.format.currency(999_987));
		expect(page.getByTestId('daily-result-current-cash').element().textContent).not.toContain(
			props.i18n.format.currency(cashAfter)
		);
	});

	it.each([
		['borrow', 'borrowWorkingCapital'],
		['payOffLoan', 'payOffFinanceLoan']
	] as const)(
		'offers %s, and sends it once confirmed, only when allowed',
		async (action, command) => {
			expect.assertions(2);
			const game = { ...compositionGame(), cash: 500_000 };
			const open = async (allowed: boolean) => {
				const props = hostProps({
					openAt: 'ledger',
					game,
					availability: mutationAvailability({ [action]: allowed })
				});
				const view = render(ManagementPanelHost, props);
				if (action === 'payOffLoan') {
					await page.getByRole('button', { name: 'Repay', exact: true }).first().click();
				}
				const start = page.getByRole('button', {
					name: action === 'borrow' ? /^Borrow .* for/ : /^Pay off/
				});
				return { props, view, start: start.first() };
			};

			const refused = await open(false);
			await expect.element(refused.start).toBeDisabled();
			await refused.view.unmount();

			const { props, start } = await open(true);
			await start.click();
			if (action === 'borrow') await page.getByRole('button', { name: 'Review borrowing' }).click();
			await page.getByRole('button', { name: /^Confirm/ }).click();
			expect(props.commands[command]).toHaveBeenCalledTimes(1);
		}
	);

	it('treats the shell close as the user close and clears the logistics handoff', async () => {
		expect.assertions(4);
		const preset: RecurringRouteInput = {
			originCityId: 'industry-city',
			destinationCityId: 'breadbasket-basin',
			materialId: 'water',
			capacity: 12,
			frequencyDays: 1,
			leadTimeDays: 2,
			transportCostPerUnit: 2,
			priority: 0
		};
		const props = hostProps({ openAt: 'routes' });
		props.ui.openLogistics('route-1', preset);
		render(ManagementPanelHost, props);

		await page
			.getByRole('button', {
				name: props.i18n.t('route.controlTower.closePanel', { panel: 'Supply' })
			})
			.click();

		expect(props.ui.activeDestination).toBeNull();
		expect(props.ui.focusedLogisticsRouteId).toBeNull();
		expect(props.ui.logisticsRoutePreset).toBeNull();
		expect(props.ui.focusedRetailSupplyCityId).toBeNull();
	});
	it('opens a store, a missing product and the build tray from the stores list', async () => {
		expect.assertions(4);
		const base = compositionGame();
		const store = {
			...base.stores[0]!,
			products: base.stores[0]!.products.map((product) => ({ ...product, lots: [] }))
		};
		const props = hostProps({ openAt: 'stores', game: { ...base, stores: [store] } });
		render(ManagementPanelHost, props);

		const row = page.getByTestId(`store-row-${store.id}`);
		await row.getByRole('button').first().click();
		expect(props.onOpenStore).toHaveBeenLastCalledWith(store.id, null);
		await row.getByRole('button', { name: /Bottled Water/ }).click();
		expect(props.onOpenStore).toHaveBeenLastCalledWith(store.id, 'bottled-water');
		await page.getByRole('button', { name: 'Open a new store' }).click();
		expect(props.onBuildStore).toHaveBeenCalledTimes(1);
		expect(document.querySelector('[data-shell]')?.getAttribute('data-variant')).toBe('normal');
	});

	it('disables the starter supply selector before a company exists', async () => {
		expect.assertions(1);
		render(ManagementPanelHost, hostProps({ openAt: 'stores', game: null }));

		await expect
			.element(page.getByRole('combobox', { name: 'Local supply source for Harbor City' }))
			.toBeDisabled();
	});

	it('forwards a planner source focus without changing the source', async () => {
		const props = hostProps({ openAt: 'stores' });
		props.ui.openStores('harbor-city');
		render(ManagementPanelHost, props);

		const select = page.getByRole('combobox', { name: 'Local supply source for Harbor City' });
		await vi.waitFor(() => {
			expect(select.element()).toBe(document.activeElement);
		});
		expect(props.commands.setRetailSupplySource).not.toHaveBeenCalled();
	});

	it('renders the decision queue and active modifiers in the decisions panel', async () => {
		expect.assertions(2);
		const props = hostProps({ openAt: 'events' });
		render(ManagementPanelHost, props);

		await expect
			.element(page.getByRole('heading', { name: props.i18n.t('decisionQueue.title') }))
			.toBeVisible();
		await expect
			.element(page.getByRole('heading', { name: props.i18n.t('activeModifiers.title') }))
			.toBeVisible();
	});

	it('marks the loan an alert asked for in the ledger', async () => {
		expect.assertions(2);
		const game = compositionGame();
		const focusedFinanceLoanId = game.finance.loans[0]!.id;
		const props = hostProps({ openAt: 'ledger', game });
		props.ui.focusFinance(focusedFinanceLoanId);
		render(ManagementPanelHost, props);

		await expect.element(page.getByRole('dialog', { name: 'Money' })).toBeVisible();
		expect(
			document
				.querySelector('[data-focused-finance-loan]')
				?.getAttribute('data-focused-finance-loan')
		).toBe(focusedFinanceLoanId);
	});

	it('stays on the finished action instead of returning to the loan an alert asked for', async () => {
		expect.assertions(4);
		const game = compositionGame();
		const loanId = game.finance.loans[0]!.id;
		const props = hostProps({ openAt: 'ledger', game });
		props.commands.payOffFinanceLoan = vi
			.fn()
			.mockResolvedValueOnce({ status: 'unavailable' })
			.mockResolvedValue({ status: 'sandbox-committed', changed: true });
		props.ui.focusFinance(loanId);
		render(ManagementPanelHost, props);

		await page.getByRole('button', { name: /^Pay off/ }).click();
		await page.getByRole('button', { name: 'Confirm payoff' }).click();
		await expect.element(page.getByRole('alert')).toBeVisible();
		expect(props.ui.focusedFinanceLoanId).toBe(loanId);

		await page.getByRole('button', { name: 'Confirm payoff' }).click();
		await expect.element(page.getByRole('button', { name: 'Ledger', exact: true })).toHaveFocus();
		expect(props.ui.focusedFinanceLoanId).toBeNull();
	});

	it('keeps a loan that an alert asked for while another action was saving', async () => {
		const game = compositionGame();
		const props = hostProps({ openAt: 'ledger', game });
		let finishSaving!: (result: { status: 'sandbox-committed'; changed: true }) => void;
		const saving = new Promise<{ status: 'sandbox-committed'; changed: true }>((resolve) => {
			finishSaving = resolve;
		});
		props.commands.payOffFinanceLoan = vi.fn().mockReturnValue(saving);
		props.ui.focusFinance(game.finance.loans[0]!.id);
		render(ManagementPanelHost, props);

		await page.getByRole('button', { name: /^Pay off/ }).click();
		await page.getByRole('button', { name: 'Confirm payoff' }).click();
		props.ui.focusFinance('another-loan');
		finishSaving({ status: 'sandbox-committed', changed: true });
		await expect
			.element(page.getByRole('button', { name: 'Confirm payoff' }))
			.not.toBeInTheDocument();

		expect(props.ui.focusedFinanceLoanId).toBe('another-loan');
	});

	it.each([
		{ case: 'before founding', overrides: { game: null } },
		{
			case: 'in a challenge without loans',
			overrides: {
				availability: mutationAvailability({
					borrow: false,
					repayLoan: false,
					payOffLoan: false,
					refinanceLoan: false
				})
			}
		}
	])('offers no loans $case', async ({ overrides }) => {
		expect.assertions(2);
		render(ManagementPanelHost, hostProps({ openAt: 'ledger', ...overrides }));
		await expect.element(page.getByText('Financing unavailable')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'for 28 days at' })).toBeDisabled();
	});

	it('returns to the loan when the same alert is opened again', async () => {
		const game = compositionGame();
		const props = hostProps({ openAt: 'ledger', game });
		props.ui.focusFinance(game.finance.loans[0]!.id);
		render(ManagementPanelHost, props);
		const repay = page.getByRole('button', { name: 'Repay', exact: true });
		await expect.element(repay).toHaveFocus();
		await page.getByRole('button', { name: '7 days', exact: true }).click();
		props.ui.openEntry({ destination: 'money', tab: 'ledger' });
		await expect.element(repay).toHaveFocus();
	});

	it('sends company rules from the stores list', async () => {
		expect.assertions(1);
		const props = hostProps({ openAt: 'stores' });
		render(ManagementPanelHost, props);

		await page.getByRole('button', { name: /^Pricing:/ }).click();

		expect(props.commands.updatePolicy).toHaveBeenCalledWith({ pricing: 'premium' });
	});

	it('locks the company rules when the run does not allow them', async () => {
		expect.assertions(1);
		render(
			ManagementPanelHost,
			hostProps({
				openAt: 'stores',
				availability: mutationAvailability({ updatePolicy: false })
			})
		);

		await expect.element(page.getByRole('button', { name: /^Pricing:/ })).toBeDisabled();
	});

	it('switches between Team and Managers and forwards delegation changes', async () => {
		expect.assertions(3);
		const game = compositionGame();
		const props = hostProps({ openAt: 'staff', game });
		render(ManagementPanelHost, props);
		await expect.element(page.getByRole('region', { name: 'Candidates' })).toBeVisible();
		await page.getByRole('button', { name: 'Managers', exact: true }).click();
		expect(props.ui.activeTab).toBe('managers');

		const manager = game.staff.find((member) => member.role === 'manager')!;
		await page
			.getByRole('switch', { name: `${manager.name} makes changes on their own` })
			.first()
			.click();
		expect(props.commands.setManagerDelegation).toHaveBeenCalledWith(
			expect.objectContaining({ managerId: manager.id, enabled: true })
		);
	});

	it.each(['staff', 'managers'] as const)(
		'shows the whole %s list when an alert reopens the tab on a detail view',
		async (tab) => {
			expect.assertions(3);
			const props = hostProps({ openAt: 'staff' });
			props.ui.openDestination('staff', tab);
			render(ManagementPanelHost, props);
			await page
				.getByRole('button', { name: tab === 'staff' ? /^Assigned Host Staff,/ : /Show details/ })
				.first()
				.click();
			const back = page.getByRole('button', { name: 'Back' });
			await expect.element(back).toBeVisible();

			props.ui.openEntry({ destination: 'staff', tab });
			await expect.element(back).not.toBeInTheDocument();
			await expect
				.element(
					page.getByRole('button', { name: tab === 'staff' ? 'Team' : 'Managers', exact: true })
				)
				.toHaveFocus();
		}
	);

	/** Attaches the page's shortcut handler and returns its pause spy. */
	function listenForPause() {
		const togglePause = vi.fn();
		const keyboard = createRouteKeyboard({
			getOverlaySnapshot: () => ({
				openOverlays: new Set(['management-panel']),
				allowMenuFallback: false,
				isPlacementActive: false,
				isRailBuildActive: false,
				isFinanceReviewPending: false,
				selected: {
					worldCity: false,
					retailTile: false,
					industryTile: false,
					logisticsRoute: false
				}
			}),
			getOpenModalDestination: () => null,
			getActiveMapView: () => 'retail',
			getHasGame: () => true,
			getMode: () => 'sandbox',
			unlockAudio: vi.fn(),
			toggleCheatSheet: vi.fn(),
			closeOverlay: vi.fn(),
			cancelConstruction: vi.fn(),
			clearSelection: vi.fn(),
			openGameMenu: vi.fn(),
			toggleBuild: vi.fn(),
			toggleDestination: vi.fn(),
			togglePause,
			showView: vi.fn()
		});
		window.addEventListener('keydown', keyboard.handleKeydown);
		onTestFinished(() => window.removeEventListener('keydown', keyboard.handleKeydown));
		return togglePause;
	}

	it.each<{ name: string; press: RegExp[]; result?: GameRouteCommitResult }>([
		{ name: 'a review opens', press: [/^Pay off/] },
		{ name: 'a review is cancelled', press: [/^Pay off/, /^Cancel review$/] },
		{ name: 'an action fails', press: [/^Pay off/, /^Confirm payoff$/] },
		{
			name: 'an action is done',
			press: [/^Pay off/, /^Confirm payoff$/],
			result: { status: 'sandbox-committed', changed: true }
		}
	])('leaves Space harmless in the Money drawer after $name', async ({ press, result }) => {
		const togglePause = listenForPause();
		const props = hostProps({ openAt: 'ledger', game: compositionGame() });
		props.commands.payOffFinanceLoan = vi
			.fn()
			.mockResolvedValue(result ?? { status: 'unavailable' });
		render(ManagementPanelHost, props);
		await page.getByRole('button', { name: 'Repay', exact: true }).click();
		for (const name of press) await page.getByRole('button', { name }).click();
		// The focused control settles a moment after the pressed one goes away.
		await vi.waitFor(() => expect(document.activeElement?.matches('button:enabled')).toBe(true));
		await userEvent.keyboard(' ');
		expect(togglePause).not.toHaveBeenCalled();
	});

	it('leaves Space harmless when the loan being repaid closes by itself', async () => {
		expect.assertions(2);
		const togglePause = listenForPause();
		const game = compositionGame();
		const props = hostProps({ openAt: 'ledger', game });
		const view = render(ManagementPanelHost, props);
		await page.getByRole('button', { name: 'Repay', exact: true }).click();
		await view.rerender({ game: { ...game, finance: { ...game.finance, loans: [] } } });
		await expect.element(page.getByRole('button', { name: 'Ledger', exact: true })).toHaveFocus();
		await userEvent.keyboard(' ');
		expect(togglePause).not.toHaveBeenCalled();
	});

	const candidate = {
		id: 'candidate-casey',
		name: 'Casey Rivera',
		role: 'general',
		monthlySalary: 2_900,
		skill: 64,
		morale: 70
	} as const;

	it.each<{
		name: string;
		tab: 'staff' | 'managers';
		start?: (game: GameState) => GameState;
		press: RegExp[];
		end?: (game: GameState) => GameState;
	}>([
		{
			name: 'a hire removes the candidate',
			tab: 'staff',
			start: (game) => ({ ...game, hiringCandidates: [candidate] }),
			press: [/^Hire Casey/],
			end: (game) => ({ ...game, hiringCandidates: [] })
		},
		{
			name: 'a release removes the person',
			tab: 'staff',
			press: [/^Unassigned Host Staff/, /^Release Unassigned/, /^Release$/],
			end: (game) => ({ ...game, staff: game.staff.slice(0, 1) })
		},
		{
			name: 'an open spot is filled',
			tab: 'staff',
			start: (game) => ({ ...game, staff: game.staff.slice(1) }),
			press: [/^Fill the open Manager spot/, /^Assign Unassigned Host Staff/]
		},
		{
			name: 'the shown store goes away',
			tab: 'staff',
			press: [/^Fill the open General spot/],
			end: (game) => ({ ...game, stores: [] })
		},
		{
			name: 'the shown manager leaves',
			tab: 'managers',
			press: [/^Assigned Host Staff, runs/],
			end: (game) => ({ ...game, staff: game.staff.slice(1) })
		}
	])(
		'leaves Space harmless in the Staff drawer after $name',
		async ({ tab, start, press, end }) => {
			expect.assertions(2);
			const togglePause = listenForPause();
			const game = start ? start(compositionGame()) : compositionGame();
			const props = hostProps({ openAt: 'staff', game });
			props.ui.openDestination('staff', tab);
			// As in the page, only the game changes. `rerender` would resend every
			// prop, which reruns the host's own focus recovery and hides a loss here.
			let liveGame = $state.raw(game);
			Object.defineProperty(props, 'game', { get: () => liveGame });
			render(ManagementPanelHost, props);
			for (const name of press) await page.getByRole('button', { name }).first().click();
			if (end) liveGame = end(game);
			await expect
				.element(
					page.getByRole('button', { name: tab === 'staff' ? 'Team' : 'Managers', exact: true })
				)
				.toHaveFocus();
			await userEvent.keyboard(' ');
			expect(togglePause).not.toHaveBeenCalled();
		}
	);

	it('maps staff mutation availability to representative staff controls', async () => {
		expect.assertions(4);
		const game = compositionGame();
		const props = hostProps({
			openAt: 'staff',
			game,
			availability: mutationAvailability({
				hireStaff: false,
				assignStaff: false,
				unassignStaff: false,
				promoteStaff: false
			})
		});
		render(ManagementPanelHost, props);

		await expect
			.element(page.getByRole('region', { name: 'Candidates' }).getByRole('button').first())
			.toBeDisabled();
		await page.getByRole('button', { name: /^Unassigned Host Staff,/ }).click();
		await expect
			.element(page.getByRole('button', { name: /^Promote Unassigned Host Staff/ }))
			.toBeDisabled();
		await expect
			.element(
				page
					.getByRole('group', { name: 'Store for Unassigned Host Staff' })
					.getByRole('button')
					.first()
			)
			.toBeDisabled();
		await page.getByRole('button', { name: 'Back' }).click();
		await page.getByRole('button', { name: /^Assigned Host Staff,/ }).click();
		await expect
			.element(page.getByRole('button', { name: 'Take Assigned Host Staff out of their store' }))
			.toBeDisabled();
	});

	it('maps decision mutation availability to decision actions', async () => {
		expect.assertions(1);
		const props = hostProps({
			openAt: 'events',
			availability: mutationAvailability({ resolveDecision: false })
		});
		render(ManagementPanelHost, props);

		await expect.element(page.getByRole('button', { name: /Continue/ })).toBeDisabled();
	});

	it('renders the logistics operations branch with explicit callbacks', async () => {
		expect.assertions(4);
		const props = hostProps({ openAt: 'routes' });
		render(ManagementPanelHost, props);

		await expect
			.element(page.getByRole('heading', { name: props.i18n.t('logisticsPanel.title') }))
			.toBeVisible();
		await expect
			.element(
				page.getByRole('heading', { name: props.i18n.t('logisticsPanel.sections.manualTransfer') })
			)
			.toBeVisible();
		await expect
			.element(
				page.getByRole('button', { name: props.i18n.t('logisticsPanel.actions.dispatchTransfer') })
			)
			.toBeEnabled();
		await expect
			.element(
				page.getByRole('heading', { name: props.i18n.t('logisticsPanel.sections.recentTransfers') })
			)
			.toBeVisible();
	});

	it('forwards a planner route preset to the existing form without creating a route', async () => {
		const game = createTwoIndustryCityGame();
		const props = hostProps({ openAt: 'routes', game });
		props.ui.openLogistics(null, {
			originCityId: 'breadbasket-basin',
			destinationCityId: 'industry-city',
			materialId: 'grain',
			capacity: 12,
			frequencyDays: 1,
			leadTimeDays: 2,
			transportCostPerUnit: 2,
			priority: 0
		});
		render(ManagementPanelHost, props);

		await expect.element(page.getByLabelText('Capacity per dispatch')).toHaveValue(12);
		expect(props.commands.createRecurringRoute).not.toHaveBeenCalled();
	});

	it('waits for a committed deferred removal before clearing the matching selection and focus', async () => {
		const game = routesGame();
		const props = hostProps({ openAt: 'routes', game });
		const { remove, settle } = deferredRemoval();
		props.commands.removeRecurringRoute = remove;
		props.ui.openLogistics('route-1');
		renderHarness({ ...props, initialSelectedRouteId: 'route-1' });

		await clickRouteRemoveButton('route-1');
		expect(props.commands.removeRecurringRoute).toHaveBeenCalledWith('route-1');
		// While the command is pending, no cleanup has happened yet.
		expect(props.ui.focusedLogisticsRouteId).toBe('route-1');
		await vi.waitFor(() => expect(rootOutput('root-selected-route')).toBe('route-1'));
		expect(rootOutput('root-removal-notifications')).toBe('0');

		// The original committed result reaches the panel on settlement.
		settle({ status: 'committed' });
		await vi.waitFor(() =>
			expect(page.getByRole('status').element()?.textContent).toContain(
				props.i18n.t('logisticsPanel.ui.routeRemoved')
			)
		);
		expect(props.ui.focusedLogisticsRouteId).toBeNull();
		await vi.waitFor(() => expect(rootOutput('root-selected-route')).toBe('none'));
		expect(rootOutput('root-removal-notifications')).toBe('1');
	});

	it('keeps an unrelated selection and a focus moved while the removal is pending', async () => {
		const game = routesGame();
		const props = hostProps({ openAt: 'routes', game });
		const { remove, settle } = deferredRemoval();
		props.commands.removeRecurringRoute = remove;
		props.ui.openLogistics('route-1');
		// The map keeps a different route selected than the one being removed.
		renderHarness({ ...props, initialSelectedRouteId: 'route-2' });

		await clickRouteRemoveButton('route-1');
		// Before settlement the player focuses another route.
		props.ui.openLogistics('route-2');
		expect(props.ui.focusedLogisticsRouteId).toBe('route-2');

		settle({ status: 'committed' });
		await vi.waitFor(() =>
			expect(page.getByRole('status').element()?.textContent).toContain(
				props.i18n.t('logisticsPanel.ui.routeRemoved')
			)
		);
		// Matching-only cleanup: the moved focus and the unrelated map
		// selection survive, while the root is still notified of the removal.
		expect(props.ui.focusedLogisticsRouteId).toBe('route-2');
		await vi.waitFor(() => expect(rootOutput('root-selected-route')).toBe('route-2'));
		expect(rootOutput('root-removal-notifications')).toBe('1');
	});

	it('clears nothing when a deferred removal settles unavailable or rejected', async () => {
		const game = routesGame();

		const unavailable = hostProps({ openAt: 'routes', game });
		const unavailableRemoval = deferredRemoval();
		unavailable.commands.removeRecurringRoute = unavailableRemoval.remove;
		unavailable.ui.openLogistics('route-1');
		const unavailableView = renderHarness({ ...unavailable, initialSelectedRouteId: 'route-1' });

		await clickRouteRemoveButton('route-1');
		unavailableRemoval.settle({ status: 'unavailable' });
		await vi.waitFor(() =>
			expect(page.getByRole('status').element()?.textContent).toContain(
				unavailable.i18n.t('logisticsPanel.ui.unavailable')
			)
		);
		expect(unavailable.ui.focusedLogisticsRouteId).toBe('route-1');
		await vi.waitFor(() => expect(rootOutput('root-selected-route')).toBe('route-1'));
		expect(rootOutput('root-removal-notifications')).toBe('0');
		await unavailableView.unmount();

		const rejected = hostProps({ openAt: 'routes', game });
		const rejectedRemoval = deferredRemoval();
		rejected.commands.removeRecurringRoute = rejectedRemoval.remove;
		rejected.ui.openLogistics('route-1');
		renderHarness({ ...rejected, initialSelectedRouteId: 'route-1' });

		await clickRouteRemoveButton('route-1');
		rejectedRemoval.settle({ status: 'logistics-rejected', reason: 'invalid-quantity' });
		await vi.waitFor(() =>
			expect(page.getByRole('status').element()?.textContent).toContain(
				rejected.i18n.t('logisticsPanel.failures.invalidQuantity')
			)
		);
		expect(rejected.ui.focusedLogisticsRouteId).toBe('route-1');
		await vi.waitFor(() => expect(rootOutput('root-selected-route')).toBe('route-1'));
		expect(rootOutput('root-removal-notifications')).toBe('0');
	});

	it('preflights a removal away when no live game exists', async () => {
		const game = routesGame();
		const props = hostProps({ openAt: 'routes', game: null, fallback: game });
		props.ui.openLogistics('route-1');
		renderHarness({ ...props, initialSelectedRouteId: 'route-1' });

		// The panel renders the fallback routes, but the host must not command
		// a removal without a live game.
		await clickRouteRemoveButton('route-1');
		expect(props.commands.removeRecurringRoute).not.toHaveBeenCalled();
		expect(props.ui.focusedLogisticsRouteId).toBe('route-1');
		expect(rootOutput('root-selected-route')).toBe('route-1');
		expect(rootOutput('root-removal-notifications')).toBe('0');
	});

	it('renders the reports panel branch', async () => {
		expect.assertions(1);
		const props = hostProps({ openAt: 'details' });
		render(ManagementPanelHost, props);

		await expect.element(page.getByTestId('money-details')).toBeVisible();
	});

	it('renders the product chains panel branch', async () => {
		expect.assertions(1);
		const props = hostProps({ openAt: 'chains' });
		render(ManagementPanelHost, props);

		await expect
			.element(page.getByRole('region', { name: props.i18n.t('productChainsPanel.ariaLabel') }))
			.toBeVisible();
	});

	it('avoids the finance and logistics projections while their panels are inactive', async () => {
		expect.assertions(7);
		const { getFinanceMetrics } = await import('$lib/game/financeMetrics');
		const { buildLogisticsPanelView } = await import('$lib/components/game/logisticsPanel');
		vi.mocked(getFinanceMetrics).mockClear();
		vi.mocked(buildLogisticsPanelView).mockClear();

		const props = hostProps({ openAt: 'staff' });
		render(ManagementPanelHost, props);
		await expect.element(page.getByRole('dialog', { name: 'Staff' })).toBeVisible();
		expect(getFinanceMetrics).not.toHaveBeenCalled();
		expect(buildLogisticsPanelView).not.toHaveBeenCalled();

		props.ui.openDestination('money', 'ledger');
		await expect.element(page.getByTestId('money-ledger')).toBeVisible();
		expect(getFinanceMetrics).toHaveBeenCalled();

		props.ui.openDestination('supply', 'routes');
		await expect.element(page.getByRole('dialog', { name: 'Supply' })).toBeVisible();
		expect(buildLogisticsPanelView).toHaveBeenCalled();
	});

	it('resets tray scroll when the supply tab changes', async () => {
		await page.viewport(1280, 720);
		render(ManagementPanelHost, hostProps({ openAt: 'advisor' }));
		const body = await vi.waitFor(() => {
			const element = document.querySelector<HTMLElement>('.game-tray-body');
			expect(element).not.toBeNull();
			expect(element!.scrollHeight).toBeGreaterThan(element!.clientHeight);
			return element!;
		});
		body.scrollTop = body.scrollHeight;
		expect(body.scrollTop).toBeGreaterThan(0);

		await page.getByRole('button', { name: 'Chains', exact: true }).click();
		expect(body.scrollTop).toBe(0);
	});

	it('resets drawer scroll when the destination changes', async () => {
		await page.viewport(1280, 720);
		const base = compositionGame();
		const staff = Array.from({ length: 12 }, (_, index) => ({
			...base.staff[0]!,
			id: `host-staff-${index}`,
			name: `Host Staff ${index}`
		}));
		const props = hostProps({ openAt: 'staff', game: { ...base, staff } });
		render(ManagementPanelHost, props);
		const body = await vi.waitFor(() => {
			const element = document.querySelector<HTMLElement>('.game-drawer-body');
			expect(element).not.toBeNull();
			expect(element!.scrollHeight).toBeGreaterThan(element!.clientHeight);
			return element!;
		});
		body.scrollTop = body.scrollHeight;
		expect(body.scrollTop).toBeGreaterThan(0);

		props.ui.openDestination('money', 'ledger');
		await expect.element(page.getByRole('dialog', { name: 'Money' })).toBeVisible();
		expect(body.scrollTop).toBe(0);
	});

	it('keeps old panels wide and the redesigned drawers at their normal width', async () => {
		for (const openAt of ['goals', 'events', 'chains', 'routes', 'advisor'] as const) {
			const view = render(ManagementPanelHost, hostProps({ openAt }));
			expect(document.querySelector('[data-shell]')?.getAttribute('data-variant')).toBe('wide');
			await view.unmount();
		}
		for (const openAt of ['stores', 'staff', 'ledger', 'details'] as const) {
			const view = render(ManagementPanelHost, hostProps({ openAt }));
			expect(document.querySelector('[data-shell]')?.getAttribute('data-variant')).toBe('normal');
			await view.unmount();
		}
	});

	it('opens the Advisor tab and forwards category, horizon and action through the real owner', async () => {
		const handoffs: string[] = [];
		const props = hostProps({
			openAt: 'advisor',
			plannerBuildingTypeIds: Object.keys(INDUSTRIAL_BUILDING_TYPES) as IndustrialBuildingTypeId[],
			plannerHost: {
				closeOverlays: () => handoffs.push('closeOverlays'),
				switchToSupplyCity: async (cityId) => {
					handoffs.push(`switch:${cityId}`);
					return true;
				},
				armIndustryPlacement: (buildingTypeId) => handoffs.push(`arm:${buildingTypeId}`),
				selectIndustryTile: (tileId) => handoffs.push(`inspect:${tileId}`),
				openLogistics: (routeId, preset) =>
					handoffs.push(routeId === null && preset ? 'logistics:preset' : `logistics:${routeId}`),
				openStores: (cityId) => handoffs.push(`stores:${cityId}`),
				enterRailBuildMode: (mode) => handoffs.push(`rail:${mode.originBuildingId}`)
			}
		});
		render(ManagementPanelHost, props);
		const advisor = page.getByRole('region', { name: props.i18n.t('supplyAdvisor.dialog') });
		await expect.element(advisor).toBeVisible();

		const category = advisor.getByRole('combobox', {
			name: props.i18n.t('supplyAdvisor.category')
		});
		await expect.element(category).toHaveValue('bottled-water');
		await category.selectOptions(['snacks']);
		expect(props.planner.context.productId).toBe('snacks');
		await advisor
			.getByRole('button', {
				name: props.i18n.t('supplyAdvisor.horizonDays', { days: 7 }),
				exact: true
			})
			.click();
		expect(props.planner.context.horizonDays).toBe(7);

		const result = props.planner.result;
		if (result?.status !== 'ready') throw new Error('expected a ready advisor plan');
		const action = result.plan.recommendation.action;
		const actionButton = document.querySelector<HTMLButtonElement>('.build-next');
		expect(actionButton?.disabled).toBe(false);
		actionButton!.click();
		await vi.waitFor(() => expect(handoffs[0]).toBe('closeOverlays'));
		if (action.kind === 'build-producer') {
			expect(handoffs).toEqual([
				'closeOverlays',
				`switch:${result.plan.snapshot.supplyCityId}`,
				`arm:${action.buildingTypeId}`
			]);
		} else if (action.kind === 'create-route') {
			expect(handoffs).toEqual(['closeOverlays', 'logistics:preset']);
		} else if (action.kind === 'change-supply-source') {
			expect(handoffs).toEqual(['closeOverlays', `stores:${action.retailCityId}`]);
		} else {
			throw new Error(`unexpected advisor action in fixture: ${action.kind}`);
		}
	});

	it('renders the sandbox progression ladder in Goals for a live sandbox game only', async () => {
		expect.assertions(3);
		const sandboxView = render(ManagementPanelHost, hostProps({ openAt: 'goals' }));
		await expect.element(page.getByRole('heading', { name: 'Company progression' })).toBeVisible();
		await sandboxView.unmount();

		// Scenario mode resolves Goals to daily, which has no company steps.
		const scenarioView = render(
			ManagementPanelHost,
			hostProps({ openAt: 'goals', mode: 'scenario' })
		);
		await expect.element(page.getByText('Company progression')).not.toBeInTheDocument();
		await scenarioView.unmount();

		render(ManagementPanelHost, hostProps({ openAt: 'goals', game: null }));
		await expect.element(page.getByText('Company progression')).not.toBeInTheDocument();
	});
});
