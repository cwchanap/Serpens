import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createI18n, type I18nBundle } from '$lib/i18n';
import SavePanel from './SavePanel.svelte';
import type { GameState } from '$lib/game/types';
import type { SaveSlotMetadata, SaveStoreDiagnostic } from '$lib/persistence/saveTypes';

const game = { day: 5 } as GameState;

const autoSave: SaveSlotMetadata = {
	id: 'autosave',
	name: 'Auto-save',
	kind: 'auto',
	updatedAt: '2026-05-05T12:00:00.000Z',
	day: 5,
	cash: 12500,
	storeCount: 1,
	activeCityId: 'harbor-city'
};

const manualSlot: SaveSlotMetadata = {
	id: 'manual-harbor-run-1777982400000',
	name: 'Harbor Run',
	kind: 'manual',
	updatedAt: '2026-05-05T12:00:00.000Z',
	day: 5,
	cash: 12500,
	storeCount: 1,
	activeCityId: 'harbor-city'
};

function renderPanel(
	overrides: Partial<{
		activeGame: GameState | null;
		autoSave: SaveSlotMetadata | null;
		slots: SaveSlotMetadata[];
		diagnostics: SaveStoreDiagnostic[];
		status: string;
		error: string | null;
		canStartNewSandboxGame: boolean;
		i18n: I18nBundle;
		onResumeAutoSave: () => void;
		onSaveSlot: (name: string, slotId?: string) => void;
		onLoadSlot: (slotId: string) => void;
		onDeleteSlot: (slotId: string) => void;
		onNewGame: () => void;
		onClose: () => void;
	}> = {}
) {
	const props = {
		activeGame: game,
		autoSave,
		slots: [manualSlot],
		diagnostics: [] as SaveStoreDiagnostic[],
		status: '',
		error: null,
		canStartNewSandboxGame: true,
		i18n: createI18n('en'),
		onResumeAutoSave: vi.fn(),
		onSaveSlot: vi.fn(),
		onLoadSlot: vi.fn(),
		onDeleteSlot: vi.fn(),
		onNewGame: vi.fn(),
		onClose: vi.fn(),
		...overrides
	};

	render(SavePanel, props);

	return props;
}

describe('SavePanel', () => {
	it('titles the saves dialog neutrally without the desktop qualifier', async () => {
		renderPanel();

		await expect.element(page.getByRole('heading', { name: 'Saves', exact: true })).toBeVisible();
	});

	it.each([
		{ locale: 'en' as const, eyebrow: 'Game data', title: 'Saves' },
		{ locale: 'ja' as const, eyebrow: 'ゲームデータ', title: 'セーブ' },
		{ locale: 'zh-Hant' as const, eyebrow: '遊戲資料', title: '存檔' }
	])(
		'uses a distinct $locale eyebrow above the saves title',
		async ({ locale, eyebrow, title }) => {
			expect.assertions(2);

			renderPanel({ i18n: createI18n(locale) });

			await expect.element(page.getByText(eyebrow, { exact: true })).toBeVisible();
			await expect.element(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
		}
	);

	it('shows auto-save and manual slots', async () => {
		expect.assertions(4);

		renderPanel();

		await expect.element(page.getByRole('dialog', { name: 'Saves' })).toBeVisible();
		await expect.element(page.getByText('Day 5 · 1 store')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Harbor Run' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Resume' })).toBeEnabled();
	});

	it('dispatches save actions', async () => {
		expect.assertions(3);
		const props = renderPanel();

		await page.getByRole('textbox', { name: 'Slot name' }).fill('Evening Run');
		await page.getByRole('button', { name: 'Save slot' }).click();
		await page.getByRole('button', { name: 'Overwrite' }).click();

		expect(props.onSaveSlot).toHaveBeenNthCalledWith(1, 'Evening Run');
		expect(props.onSaveSlot).toHaveBeenNthCalledWith(2, 'Harbor Run', manualSlot.id);
		expect(page.getByRole('textbox', { name: 'Slot name' })).toHaveValue('');
	});

	it('dispatches load, delete, resume, and close actions', async () => {
		expect.assertions(4);
		const props = renderPanel();

		await page.getByRole('button', { name: 'Resume' }).click();
		await page.getByRole('button', { name: 'Load' }).click();
		await page.getByRole('button', { name: 'Delete' }).click();
		await page.getByRole('button', { name: 'Close' }).click();

		expect(props.onResumeAutoSave).toHaveBeenCalledOnce();
		expect(props.onLoadSlot).toHaveBeenCalledWith(manualSlot.id);
		expect(props.onDeleteSlot).toHaveBeenCalledWith(manualSlot.id);
		expect(props.onClose).toHaveBeenCalledOnce();
	});

	it('disables save controls without an active game', async () => {
		expect.assertions(2);

		renderPanel({ activeGame: null, autoSave: null, slots: [] });

		await expect.element(page.getByRole('button', { name: 'Resume' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Save slot' })).toBeDisabled();
	});

	it('renders status and error messages when provided', async () => {
		expect.assertions(2);

		renderPanel({ status: 'Saved successfully.', error: 'Save failed.' });

		await expect.element(page.getByRole('status')).toHaveTextContent('Saved successfully.');
		await expect.element(page.getByRole('alert')).toHaveTextContent('Save failed.');
	});

	it('surfaces dropped-record diagnostics when provided', async () => {
		expect.assertions(2);

		renderPanel({
			diagnostics: [
				{ code: 'invalid-record', path: 'manualSlots[0]', detail: 'bad record' },
				{ code: 'invalid-record', path: 'autoSave', detail: 'bad record' }
			]
		});

		await expect
			.element(page.getByRole('alert'))
			.toHaveTextContent('2 stored save records could not be read and were skipped.');
		await expect
			.element(page.getByText('{count} stored save records could not be read and were skipped.'))
			.not.toBeInTheDocument();
	});

	it('renders the raw updatedAt string when the date is invalid', async () => {
		expect.assertions(1);

		renderPanel({
			autoSave: { ...autoSave, updatedAt: 'not-a-valid-date' },
			slots: []
		});

		await expect.element(page.getByText('Day 5 · 1 store · not-a-valid-date')).toBeVisible();
	});

	it('renders a localized fixed label outside English', async () => {
		expect.assertions(2);

		renderPanel({ i18n: createI18n('ja') });

		await expect.element(page.getByRole('dialog', { name: 'セーブ' })).toBeVisible();
		await expect.element(page.getByRole('dialog', { name: 'Saves' })).not.toBeInTheDocument();
	});
});
