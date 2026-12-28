import '../../../routes/layout.css';
import { createRawSnippet } from 'svelte';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { AlertPicture, AlertReadModel } from '$lib/game/alertReadModel';
import type { GameAlert } from '$lib/game/alerts';
import type { MapViewId } from '$lib/game/mapViewKeepAlive';
import { createNewGame } from '$lib/game/state';
import type { DailyReport, GameState, ProgressionTierId } from '$lib/game/types';
import { WORLD_CITY_CATALOG } from '$lib/game/world';
import { createI18n } from '$lib/i18n';
import AlertColumn from './AlertColumn.svelte';
import BottomBar from './BottomBar.svelte';
import GameDrawer from './GameDrawer.svelte';
import GameTray from './GameTray.svelte';
import TimeControls from './TimeControls.svelte';
import TopStrip from './TopStrip.svelte';
import WorldMap from './WorldMap.svelte';

// The frame parts are positioned independently, so these specs render them
// together, with the app's fonts, and check that none covers another.
const i18n = createI18n('en');
const FOUR_CLAIMS: ProgressionTierId[] = [
	'local-shop',
	'neighborhood-chain',
	'regional-supplier',
	'multi-city-operator'
];
const tallBody = createRawSnippet(() => ({
	render: () => '<div style="height: 2000px">Body</div>'
}));

function lateGame(cash: number, claims = FOUR_CLAIMS): GameState {
	return {
		...createNewGame('convenience', 20260503),
		cash,
		progression: { claims: claims.map((tierId) => ({ tierId, claimedOnDay: 10 })) },
		reports: [
			{ day: 1, netCashChange: 12_345, companyBookValueAfter: 140_000, storeReports: [] }
		] as unknown as DailyReport[]
	};
}

function alertModel(count: number): AlertReadModel {
	const pictures: AlertPicture[] = Array.from({ length: count }, (_, index) => ({
		id: `alert-${index}`,
		kind: 'store-stock',
		urgency: 4,
		subject: { kind: 'unknown' },
		art: { kind: 'icon', name: 'alert' },
		count: 1,
		daysLeft: null,
		badge: 'stores',
		alerts: [{ id: `a${index}`, kind: 'store-stock', message: `Alert ${index}`, storeId: 's' }]
	}));
	return {
		pictures,
		hiddenPictures: [],
		hiddenCount: 0,
		effects: null,
		entries: pictures.map((picture) => ({ type: 'picture', picture })),
		badges: { money: 0, stores: 0, staff: 0, supply: 0 },
		alertCount: count
	};
}

function groupedAlertModel(): AlertReadModel {
	const alerts: GameAlert[] = [
		{ id: 'a0', kind: 'store-stock', message: 'First store alert', storeId: 's' },
		{ id: 'a1', kind: 'store-stock', message: 'Second store alert', storeId: 's' }
	];
	const picture: AlertPicture = {
		id: 'store-stock:s',
		kind: 'store-stock',
		urgency: 4,
		subject: { kind: 'unknown' },
		art: { kind: 'icon', name: 'alert' },
		count: 2,
		daysLeft: null,
		badge: 'stores',
		alerts
	};
	return {
		pictures: [picture],
		hiddenPictures: [],
		hiddenCount: 0,
		effects: null,
		entries: [{ type: 'picture', picture }],
		badges: { money: 0, stores: 2, staff: 0, supply: 0 },
		alertCount: 2
	};
}

function renderStrip(game: GameState, title = 'Harbor City') {
	return render(TopStrip, {
		i18n,
		activeMapView: 'retail',
		title,
		game,
		onSelectView: vi.fn(),
		onOpenGoals: vi.fn(),
		onOpenMenu: vi.fn()
	});
}

function renderBar(activeMapView: MapViewId, disabledReason: string | null = null) {
	return render(BottomBar, {
		i18n,
		activeMapView,
		disabledReason,
		badges: { money: 12 },
		onToggleBuild: vi.fn(),
		onOpenDestination: vi.fn()
	});
}

function rect(selector: string): DOMRect {
	return document.querySelector(selector)!.getBoundingClientRect();
}

function overlap(a: DOMRect, b: DOMRect): boolean {
	return (
		a.left < b.right - 0.5 &&
		b.left < a.right - 0.5 &&
		a.top < b.bottom - 0.5 &&
		b.top < a.bottom - 0.5
	);
}

/** Whether a press on the middle of the element reaches it. */
function reachable(element: Element): boolean {
	const box = element.getBoundingClientRect();
	const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
	return hit !== null && element.contains(hit);
}

async function settle(): Promise<void> {
	await document.fonts.ready;
	await new Promise((resolve) => requestAnimationFrame(resolve));
}

describe('frame layout', () => {
	it.each([
		[1440, 900],
		[1280, 820],
		[960, 640],
		[768, 1024],
		[390, 844]
	])('keeps the time controls clear of open shells at %ix%i', async (width, height) => {
		await page.viewport(width, height);
		render(TimeControls, { i18n, day: 1234 });
		const covered: string[] = [];
		for (const [name, Shell] of [
			['drawer', GameDrawer],
			['tray', GameTray]
		] as const) {
			for (const variant of ['normal', 'wide'] as const) {
				const shell = render(Shell, {
					title: 'Shell',
					closeLabel: 'Close',
					onClose: vi.fn(),
					variant,
					children: tallBody
				});
				await settle();
				const box = rect(`.game-${name}`);
				expect(box.height).toBeGreaterThan(200);
				for (const part of ['.delivery-plaque', '.time-plaque']) {
					if (overlap(box, rect(part))) covered.push(`${name} ${variant} ${part}`);
				}
				await shell.unmount();
			}
		}
		expect(covered).toEqual([]);
	});

	it.each([1440, 1241, 1240, 1100, 960, 801, 800, 768, 601])(
		'keeps the bottom bar clear of the time controls at %ipx',
		async (width) => {
			await page.viewport(width, 640);
			render(TimeControls, { i18n, day: 1234 });
			const problems: string[] = [];
			for (const view of ['retail', 'industry'] as const) {
				const bar = renderBar(view, 'Saved data must be read before founding a new company.');
				await settle();
				const barBox = rect('.bottom-bar');
				for (const part of ['.delivery-plaque', '.time-plaque']) {
					if (overlap(barBox, rect(part))) problems.push(`${view} bar under ${part}`);
					if (overlap(rect('.bar-notice'), rect(part)))
						problems.push(`${view} notice under ${part}`);
				}
				if (barBox.left < 0 || rect('.bar-notice').left < 0) problems.push(`${view} off screen`);
				for (const button of document.querySelectorAll('.bar-button')) {
					const box = button.getBoundingClientRect();
					const label = button.querySelector('.bar-label')?.getBoundingClientRect();
					const name = `${view} ${button.getAttribute('aria-label')}`;
					if (!reachable(button)) problems.push(`${name} covered`);
					if (box.right > barBox.right + 0.5) problems.push(`${name} outside the bar`);
					if (label && label.width > box.width + 0.5) problems.push(`${name} label overflows`);
				}
				await bar.unmount();
			}
			expect(problems).toEqual([]);
		}
	);

	it.each([
		[1280, 720],
		[960, 640]
	])('keeps expanded alert rows clickable above an open tray at %ix%i', async (width, height) => {
		await page.viewport(width, height);
		render(AlertColumn, {
			i18n,
			model: groupedAlertModel(),
			onSelectAlert: vi.fn(),
			onOpenEvents: vi.fn()
		});
		render(GameTray, {
			title: 'Supply',
			closeLabel: 'Close Supply',
			variant: 'wide',
			onClose: vi.fn(),
			children: tallBody
		});
		await page.getByRole('button', { name: 'First store alert (2)' }).click();
		await settle();
		const rows = Array.from(document.querySelectorAll('.alert-row'));
		expect(rows).toHaveLength(2);
		expect(rows.map((row) => reachable(row))).toEqual([true, true]);
	});

	it.each([
		[390, 'ja'],
		[320, 'en']
	] as const)(
		'keeps the localized save retry clear of the phone clock at %ipx (%s)',
		async (width, locale) => {
			await page.viewport(width, 844);
			const localized = createI18n(locale);
			render(TimeControls, { i18n: localized, day: 1234 });
			render(BottomBar, {
				i18n: localized,
				activeMapView: 'retail',
				disabledReason: localized.t('controlDesk.saveReadFailedHint'),
				onRetrySaveRead: vi.fn(),
				onToggleBuild: vi.fn(),
				onOpenDestination: vi.fn()
			});
			await settle();
			const notice = rect('.bar-notice');
			const covered = ['.delivery-plaque', '.time-plaque'].filter((part) =>
				overlap(notice, rect(part))
			);
			expect(covered).toEqual([]);
			const retry = document.querySelector('.save-read-retry')!;
			expect(reachable(retry)).toBe(true);
			expect(retry.getBoundingClientRect().bottom).toBeLessThanOrEqual(
				rect('.time-controls').top + 0.5
			);
			const blocked = Array.from(document.querySelectorAll('.time-controls button'))
				.filter((button) => !reachable(button))
				.map((button) => button.getAttribute('aria-label'));
			expect(blocked).toEqual([]);
		}
	);

	it('keeps a full alert column clear of the bottom bar in the smallest desktop window', async () => {
		await page.viewport(960, 640);
		render(AlertColumn, {
			i18n,
			model: alertModel(7),
			onSelectAlert: vi.fn(),
			onOpenEvents: vi.fn()
		});
		renderBar('industry');
		await settle();
		expect(overlap(rect('.alert-column-items'), rect('.bottom-bar'))).toBe(false);
	});

	it.each([
		[1440, 900],
		[1240, 800],
		[1100, 800],
		[800, 900],
		[640, 800],
		[390, 844]
	])(
		'keeps the world city list clear of the alerts, the bar and the clock at %ix%i',
		async (width, height) => {
			await page.viewport(width, height);
			const { container } = render(WorldMap, {
				statuses: WORLD_CITY_CATALOG.map((city) => ({
					city,
					state: 'opened' as const,
					canOpen: false,
					blockedReason: null,
					storeCount: 1,
					buildingCount: 0,
					financeOffer: null
				})),
				i18n,
				selectedCityId: null,
				onSelectCity: vi.fn()
			});
			container.style.cssText = 'position: fixed; inset: 0';
			render(AlertColumn, {
				i18n,
				model: alertModel(4),
				onSelectAlert: vi.fn(),
				onOpenEvents: vi.fn()
			});
			renderBar('world');
			render(TimeControls, { i18n, day: 1234 });
			await settle();
			const list = rect('.world-node-list');
			expect(list.height).toBeGreaterThan(100);
			expect(list.right).toBeLessThanOrEqual(width);
			const covering = [
				'.alert-column-items',
				'.bottom-bar',
				'.delivery-plaque',
				'.time-plaque'
			].filter((part) => overlap(list, rect(part)));
			expect(covering).toEqual([]);
		}
	);

	it.each([1440, 1280, 1279, 1100, 960, 901, 900, 768, 601])(
		'keeps the top strip parts apart at %ipx',
		async (width) => {
			await page.viewport(width, 820);
			renderStrip(lateGame(1_234_567), 'Industry City Harbor');
			await settle();
			const problems: string[] = [];
			const parts = ['.city-title', '.map-switch', '.goals', '.cash-group', '.gear-button'];
			parts.forEach((part, index) => {
				for (const other of parts.slice(index + 1)) {
					if (overlap(rect(part), rect(other))) problems.push(`${part} over ${other}`);
				}
			});
			for (const button of document.querySelectorAll('.top-strip button')) {
				if (button.getBoundingClientRect().width > 0 && !reachable(button)) {
					problems.push(`${button.getAttribute('aria-label')} covered`);
				}
			}
			if (rect('.goals').left < rect('.top-strip').left) problems.push('goals off the strip');
			if (rect('.gear-button').right > width) problems.push('gear off screen');
			expect(problems).toEqual([]);
		}
	);

	it('opens the phone map switch above an expanded alert group', async () => {
		await page.viewport(390, 844);
		renderStrip(lateGame(54_913));
		render(AlertColumn, {
			i18n,
			model: groupedAlertModel(),
			onSelectAlert: vi.fn(),
			onOpenEvents: vi.fn()
		});
		const group = page.getByRole('button', { name: 'First store alert (2)' });
		(await group.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByRole('button', { name: 'Second store alert' })).toBeVisible();

		const mapView = page.getByRole('button', { name: 'Map view' });
		(await mapView.element()).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(mapView).toHaveAttribute('aria-expanded', 'true');
		await settle();
		expect(document.querySelector('.alert-list')).toBeNull();
		const covered = Array.from(document.querySelectorAll('.map-view-button'))
			.filter((button) => !reachable(button))
			.map((button) => button.getAttribute('aria-label'));
		expect(covered).toEqual([]);
	});

	it.each([
		[390, 1_234_567, FOUR_CLAIMS],
		[390, -1_234_567, FOUR_CLAIMS],
		[360, 123_456, FOUR_CLAIMS.slice(0, 1)],
		[360, 1_234_567, FOUR_CLAIMS],
		[360, 99_999, FOUR_CLAIMS]
	])('keeps phone cash clear of the goals at %ipx with %i cash', async (width, cash, claims) => {
		await page.viewport(width, 844);
		renderStrip(lateGame(cash, claims));
		await settle();
		const value = document.querySelector('.cash-value')!;
		const text = document.createRange();
		text.selectNodeContents(value);
		expect(document.querySelectorAll('.goal-counter')).toHaveLength(3);
		expect(text.getBoundingClientRect().right).toBeLessThanOrEqual(rect('.goals').left);
		expect(rect('.gear-button').right).toBeLessThanOrEqual(rect('.top-strip').right);
	});
});
