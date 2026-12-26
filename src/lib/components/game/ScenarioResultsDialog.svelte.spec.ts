import { page } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

		await expect.element(page.getByRole('region', { name: 'Challenge results' })).toBeVisible();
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

	it('shows failed evidence and closes on Escape', async () => {
		expect.assertions(4);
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
		await expect.element(page.getByRole('region', { name: 'Challenge results' })).toBeVisible();
		await expect.element(page.getByText('Challenge completed', { exact: true })).toBeVisible();
		expect(document.activeElement).toBe(
			await page.getByRole('button', { name: 'Restart challenge' }).element()
		);
		expect(onRetry).toHaveBeenCalledOnce();
		expect(onDismissError).toHaveBeenCalledOnce();
	});

	it('clears the error block when a successful retry removes the results', async () => {
		expect.assertions(3);
		const onRetry = vi.fn();
		const rendered = render(ScenarioResultsDialog, {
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
		await rendered.rerender({
			view,
			i18n: createI18n('en'),
			pending: false,
			error: null,
			onRestart: vi.fn(),
			onCatalog: vi.fn(),
			onSandbox: vi.fn(),
			onRetry,
			onDismissError: vi.fn(),
			onClose: vi.fn()
		});
		await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
		await expect.element(page.getByRole('region', { name: 'Challenge results' })).toBeVisible();
	});

	it('keeps a distinct outcome, medal and score hierarchy', async () => {
		expect.assertions(8);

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

		await expect.element(page.getByRole('region', { name: 'Challenge results' })).toBeVisible();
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
});
