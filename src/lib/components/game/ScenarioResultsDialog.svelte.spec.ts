import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n } from '$lib/i18n';
import type { ScenarioResultsViewModel } from '$lib/i18n/scenarioCopy';
import ScenarioResultsDialog from './ScenarioResultsDialog.svelte';

const view: ScenarioResultsViewModel = {
	title: 'First Profit',
	outcomeLabel: 'Challenge completed',
	scoreLabel: '880 points',
	medalLabel: 'Silver',
	bestLabel: 'New best recorded',
	nextMedalLabel: '20 points to Gold',
	required: [
		{
			id: 'income',
			label: 'Earn cumulative net income',
			statusLabel: 'Satisfied',
			evidenceLabel: 'Actual $1,200 · Target $1,000',
			windowLabel: 'Run to date',
			contributorLabels: ['Harbor Shop']
		}
	],
	optional: [],
	failures: [],
	deadlineLabel: 'Deadline not triggered: day 8 of 14',
	announcement: 'Challenge completed with 880 points.'
};

describe('ScenarioResultsDialog', () => {
	// Tests below set palette tokens inline on <html> so computed styles resolve
	// outside the app shell; this keeps the overrides scoped to each test.
	afterEach(() => {
		for (const property of ['--brass-700', '--ink-700', '--walnut-900']) {
			document.documentElement.style.removeProperty(property);
		}
	});

	it('shows committed completion, best, next medal, all evidence, and actions', async () => {
		expect.assertions(11);
		const onRestart = vi.fn();
		const onCatalog = vi.fn();
		const onSandbox = vi.fn();
		render(ScenarioResultsDialog, {
			view,
			i18n: createI18n('en'),
			pending: false,
			error: null,
			onRestart,
			onCatalog,
			onSandbox,
			onRetry: vi.fn(),
			onDismissError: vi.fn(),
			onClose: vi.fn()
		});

		await expect.element(page.getByRole('dialog', { name: 'Challenge results' })).toBeVisible();
		await expect.element(page.getByText('Challenge completed', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Silver', { exact: true })).toBeVisible();
		await expect.element(page.getByText('880 points', { exact: true })).toBeVisible();
		await expect.element(page.getByText('New best recorded')).toBeVisible();
		await expect.element(page.getByText('20 points to Gold')).toBeVisible();
		await expect.element(page.getByText('Actual $1,200 · Target $1,000')).toBeVisible();
		await expect.element(page.getByText('Deadline not triggered: day 8 of 14')).toBeVisible();
		await page.getByRole('button', { name: 'Restart challenge' }).click();
		await page.getByRole('button', { name: 'Challenge catalog' }).click();
		await page.getByRole('button', { name: 'Return to sandbox' }).click();
		expect(onRestart).toHaveBeenCalledOnce();
		expect(onCatalog).toHaveBeenCalledOnce();
		expect(onSandbox).toHaveBeenCalledOnce();
	});

	it('shows failed evidence and restores focus after Escape closes the dialog', async () => {
		expect.assertions(5);
		const opener = document.createElement('button');
		opener.textContent = 'Advance day';
		document.body.append(opener);
		onTestFinished(() => opener.remove());
		opener.focus();
		const onClose = vi.fn();
		const { unmount } = render(ScenarioResultsDialog, {
			view: {
				...view,
				outcomeLabel: 'Challenge failed',
				medalLabel: 'No medal',
				bestLabel: 'Best unchanged',
				nextMedalLabel: null,
				failures: [
					{
						...view.required[0]!,
						id: 'negative-cash',
						label: 'Avoid negative cash',
						statusLabel: 'Triggered',
						evidenceLabel: 'Actual -$20 · Target $0'
					}
				],
				deadlineLabel: 'Deadline triggered on day 14'
			},
			i18n: createI18n('en'),
			pending: false,
			error: null,
			onRestart: vi.fn(),
			onCatalog: vi.fn(),
			onSandbox: vi.fn(),
			onRetry: vi.fn(),
			onDismissError: vi.fn(),
			onClose
		});

		await expect.element(page.getByText('Challenge failed', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Triggered', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Deadline triggered on day 14')).toBeVisible();
		(document.activeElement as HTMLElement).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
		);
		expect(onClose).toHaveBeenCalledOnce();
		await unmount();
		expect(document.activeElement).toBe(opener);
	});

	it('keeps committed results visible while exposing localized restart retry and dismiss actions', async () => {
		expect.assertions(11);
		const onRetry = vi.fn();
		const rendered: { current: ReturnType<typeof render> | null } = { current: null };
		const onDismissError = vi.fn(async () => {
			await rendered.current?.rerender({
				view,
				i18n: createI18n('en'),
				pending: false,
				error: null,
				onRestart: vi.fn(),
				onCatalog: vi.fn(),
				onSandbox: vi.fn(),
				onRetry,
				onDismissError,
				onClose: vi.fn()
			});
		});
		rendered.current = render(ScenarioResultsDialog, {
			view,
			i18n: createI18n('en'),
			pending: false,
			error: 'The challenge could not be saved.',
			onRestart: vi.fn(),
			onCatalog: vi.fn(),
			onSandbox: vi.fn(),
			onRetry,
			onDismissError,
			onClose: vi.fn()
		});

		await expect.element(page.getByText('Challenge completed', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('The challenge could not be saved.');
		await expect.element(page.getByRole('button', { name: 'Retry' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Dismiss' })).toBeVisible();
		await page.getByRole('button', { name: 'Retry' }).click();
		const dismiss = page.getByRole('button', { name: 'Dismiss' });
		(await dismiss.element()).focus();
		expect(document.activeElement).toBe(await dismiss.element());
		await dismiss.click();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
		await expect.element(page.getByRole('dialog', { name: 'Challenge results' })).toBeVisible();
		await expect.element(page.getByText('Challenge completed', { exact: true })).toBeVisible();
		expect(document.activeElement).toBe(
			await page.getByRole('button', { name: 'Restart challenge' }).element()
		);
		expect(onRetry).toHaveBeenCalledOnce();
		expect(onDismissError).toHaveBeenCalledOnce();
	});

	it('restores the opener focus when a successful retry removes the dialog', async () => {
		expect.assertions(5);
		const opener = document.createElement('button');
		opener.textContent = 'Open results';
		document.body.append(opener);
		opener.focus();
		expect(document.activeElement).toBe(opener);
		const rendered: { current: ReturnType<typeof render> | null } = { current: null };
		const onRetry = vi.fn(async () => {
			await rendered.current?.unmount();
		});
		rendered.current = render(ScenarioResultsDialog, {
			view,
			i18n: createI18n('en'),
			pending: false,
			error: 'The challenge could not be saved.',
			onRestart: vi.fn(),
			onCatalog: vi.fn(),
			onSandbox: vi.fn(),
			onRetry,
			onDismissError: vi.fn(),
			onClose: vi.fn()
		});

		await page.getByRole('button', { name: 'Retry' }).click();
		expect(onRetry).toHaveBeenCalledOnce();
		await expect
			.element(page.getByRole('dialog', { name: 'Challenge results' }))
			.not.toBeInTheDocument();
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
		expect(document.activeElement).toBe(opener);
		opener.remove();
	});

	it('keeps one labelled dialog with a distinct name, outcome, medal and score hierarchy', async () => {
		expect.assertions(10);

		render(ScenarioResultsDialog, {
			view,
			i18n: createI18n('en'),
			pending: false,
			error: null,
			onRestart: vi.fn(),
			onCatalog: vi.fn(),
			onSandbox: vi.fn(),
			onRetry: vi.fn(),
			onDismissError: vi.fn(),
			onClose: vi.fn()
		});

		// Exactly one labelled target carries the dialog name.
		await expect.element(page.getByRole('dialog', { name: 'Challenge results' })).toBeVisible();
		expect(document.querySelectorAll('#scenario-results-title')).toHaveLength(1);
		// Heading order: dialog title (h2) then outcome (h3).
		await expect
			.element(page.getByRole('heading', { level: 2, name: 'Challenge results' }))
			.toBeVisible();
		await expect
			.element(page.getByRole('heading', { level: 3, name: 'Challenge completed' }))
			.toBeVisible();
		// Challenge name stays its own line; medal and score are separate elements.
		await expect.element(page.getByText('First Profit', { exact: true })).toBeVisible();
		const medal = page.getByText('Silver', { exact: true });
		const score = page.getByText('880 points', { exact: true });
		await expect.element(medal).toBeVisible();
		await expect.element(score).toBeVisible();
		// Medal: bold brass. Score: regular ink numerals. Palette tokens are set
		// inline (like the app shell does globally) so the colors resolve here.
		document.documentElement.style.setProperty('--brass-700', '#8e6420');
		document.documentElement.style.setProperty('--ink-700', '#2a1f12');
		const medalStyle = getComputedStyle((await medal.element()) as HTMLElement);
		const scoreStyle = getComputedStyle((await score.element()) as HTMLElement);
		expect(medalStyle.fontWeight).toBe('700');
		expect(scoreStyle.fontWeight).toBe('400');
		expect(medalStyle.color).not.toBe(scoreStyle.color);
	});

	it('covers the founding screen with an opaque backdrop while results are shown', async () => {
		expect.assertions(9);

		const founding = document.createElement('div');
		founding.textContent = 'Found a store to start time';
		founding.style.position = 'fixed';
		founding.style.inset = '0';
		founding.style.zIndex = '1';
		document.body.append(founding);
		onTestFinished(() => founding.remove());
		// The app shell (layout.css) defines the palette tokens globally; mirror
		// the backdrop token here so computed styles resolve in isolation.
		document.documentElement.style.setProperty('--walnut-900', '#14100a');

		const mounted = render(ScenarioResultsDialog, {
			view,
			i18n: createI18n('en'),
			pending: false,
			error: null,
			onRestart: vi.fn(),
			onCatalog: vi.fn(),
			onSandbox: vi.fn(),
			onRetry: vi.fn(),
			onDismissError: vi.fn(),
			onClose: vi.fn()
		});

		const backdrop = document.querySelector('.results-backdrop') as HTMLElement;
		expect(backdrop).not.toBeNull();
		const cover = backdrop.getBoundingClientRect();
		expect(cover.width).toBeGreaterThanOrEqual(window.innerWidth);
		expect(cover.height).toBeGreaterThanOrEqual(window.innerHeight);
		// Fully opaque: nothing behind the dialog can show through. Fail loudly
		// if the computed color cannot be interpreted — no silent opacity.
		const background = getComputedStyle(backdrop).backgroundColor;
		const match = /rgba?\(([^)]+)\)/.exec(background);
		expect(match, `unparseable computed color: ${background}`).not.toBeNull();
		const channels = match![1]!.trim().split(/[\s,/]+/);
		// rgb() is fully opaque by definition; rgba() carries its alpha channel.
		const alpha = channels.length === 3 ? 1 : Number(channels[3]);
		expect(
			channels.length === 3 || channels.length === 4,
			`unparseable computed color: ${background}`
		).toBe(true);
		expect(alpha).toBe(1);
		// The founding behind the dialog is not the topmost element at its center.
		const foundingRect = founding.getBoundingClientRect();
		const covered = document.elementFromPoint(
			foundingRect.left + foundingRect.width / 2,
			foundingRect.top + foundingRect.height / 2
		);
		expect(covered).not.toBe(founding);
		expect(backdrop.contains(covered)).toBe(true);

		await mounted.unmount();
		// Control: with the results dismissed the founding is reachable again.
		expect(
			document.elementFromPoint(
				foundingRect.left + foundingRect.width / 2,
				foundingRect.top + foundingRect.height / 2
			)
		).toBe(founding);
	});
});
