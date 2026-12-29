import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { createNewGame } from '$lib/game/state';
import type { GameState, PolicyOverrideScope } from '$lib/game/types';
import { createI18n } from '$lib/i18n';
import RuleButtons from './RuleButtons.svelte';

const CITY: PolicyOverrideScope = { kind: 'city', cityId: 'harbor-city' };
const STORE: PolicyOverrideScope = { kind: 'store', storeId: 'store-1' };

function renderRules(
	scope: PolicyOverrideScope | null,
	policyOverrides: GameState['policyOverrides'] = [],
	extra: Record<string, unknown> = {}
) {
	const onSetRule = vi.fn();
	const game: GameState = { ...createNewGame('convenience', 7), policyOverrides };
	render(RuleButtons, {
		i18n: createI18n('en'),
		game,
		scope,
		label: 'Rules',
		onSetRule,
		...extra
	});
	return onSetRule;
}

describe('RuleButtons', () => {
	it('names the five rules with their value and step', async () => {
		expect.assertions(2);
		renderRules(null);

		await expect
			.element(page.getByRole('button', { name: 'Pricing: Standard, 3 of 4' }))
			.toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(5);
	});

	it('moves to the next step and says what it is', async () => {
		expect.assertions(2);
		const onSetRule = renderRules(null);

		await page.getByRole('button', { name: /^Pricing:/ }).click();

		expect(onSetRule).toHaveBeenCalledWith(null, 'pricing', 'premium');
		await expect.element(page.getByRole('status')).toHaveTextContent('Pricing');
	});

	it('starts again after the last step', async () => {
		expect.assertions(1);
		const onSetRule = renderRules(STORE, [{ scope: STORE, values: { pricing: 'premium' } }]);

		await page.getByRole('button', { name: 'Pricing: Premium, 4 of 4' }).click();

		expect(onSetRule).toHaveBeenCalledWith(STORE, 'pricing', 'discount');
	});

	it('marks a rule that differs and returns it with one tap', async () => {
		expect.assertions(3);
		const onSetRule = renderRules(STORE, [{ scope: STORE, values: { pricing: 'premium' } }]);
		expect(document.querySelectorAll('[data-differs]')).toHaveLength(1);

		await page.getByRole('button', { name: 'Pricing: use the company rule' }).click();

		expect(onSetRule).toHaveBeenCalledTimes(1);
		expect(onSetRule).toHaveBeenCalledWith(STORE, 'pricing', null);
	});

	it('keeps the focus on the rule when its restore button goes away', async () => {
		expect.assertions(2);
		const game: GameState = {
			...createNewGame('convenience', 7),
			policyOverrides: [{ scope: STORE, values: { pricing: 'premium' } }]
		};
		const view = render(RuleButtons, {
			i18n: createI18n('en'),
			game,
			scope: STORE,
			label: 'Rules',
			onSetRule: () => void view.rerender({ game: { ...game, policyOverrides: [] } })
		});
		const restore = page.getByRole('button', { name: 'Pricing: use the company rule' });

		await restore.click();

		await expect.element(restore).not.toBeInTheDocument();
		// Without a focused button, the next Space would pause the game.
		await expect.element(page.getByRole('button', { name: /^Pricing:/ })).toHaveFocus();
	});

	it('keeps the tap area of the restore mark off the next rule', async () => {
		expect.assertions(1);
		renderRules(STORE, [{ scope: STORE, values: { pricing: 'premium' } }]);
		const next = document.querySelector<HTMLElement>('[data-rule="inventory"]')!;
		const { left, top } = next.getBoundingClientRect();

		// Just inside the card's left edge, below its rounded corner.
		expect(document.elementFromPoint(left + 1, top + 11)?.closest('button')).toBe(next);
	});

	it('returns a store to its city where the city has its own rule', async () => {
		expect.assertions(1);
		renderRules(STORE, [
			{ scope: CITY, values: { pricing: 'discount' } },
			{ scope: STORE, values: { pricing: 'premium' } }
		]);

		await expect
			.element(page.getByRole('button', { name: 'Pricing: use the city rule' }))
			.toBeVisible();
	});

	it('names the city rule also when it matches the company', async () => {
		expect.assertions(1);
		const { pricing } = createNewGame('convenience', 7).policy;
		renderRules(STORE, [
			{ scope: CITY, values: { pricing } },
			{ scope: STORE, values: { pricing: 'premium' } }
		]);

		await expect
			.element(page.getByRole('button', { name: 'Pricing: use the city rule' }))
			.toBeVisible();
	});

	it('drops the own rule when the next step is what the level above uses', async () => {
		expect.assertions(1);
		// Company service is the second step, so stepping up from the first lands on it.
		const onSetRule = renderRules(CITY, [{ scope: CITY, values: { service: 'speed' } }]);
		const service = document.querySelector<HTMLButtonElement>('[data-rule="service"]')!;

		service.click();

		expect(onSetRule).toHaveBeenCalledWith(CITY, 'service', null);
	});

	it('locks every rule and says why', async () => {
		expect.assertions(3);
		renderRules(STORE, [{ scope: STORE, values: { pricing: 'premium' } }], {
			disabled: true,
			disabledReason: 'Unavailable in this challenge.'
		});

		const buttons = page.getByRole('button').elements() as HTMLButtonElement[];
		expect(buttons).toHaveLength(6);
		expect(buttons.every((button) => button.disabled)).toBe(true);
		expect(buttons[0]!.title).toBe('Unavailable in this challenge.');
	});
});
