import { describe, expect, it, vi } from 'vitest';
import type { PolicyOverrideScope } from '$lib/game/types';
import type { MutationAvailability } from './gameRouteController';
import { createRuleSetter } from './policyRules';

const STORE: PolicyOverrideScope = { kind: 'store', storeId: 'store-1' };

function setup(availability: Partial<MutationAvailability> = {}, hasGame = true) {
	const commands = {
		updatePolicy: vi.fn(),
		setPolicyOverride: vi.fn(),
		clearPolicyOverrideField: vi.fn()
	};
	const setRule = createRuleSetter({
		getHasGame: () => hasGame,
		getAvailability: () =>
			({ updatePolicy: true, scopedPolicy: true, ...availability }) as MutationAvailability,
		getCommands: () => commands as never
	});
	return { commands, setRule };
}

describe('createRuleSetter', () => {
	it('routes company, own and returned rules to their commands', () => {
		const { commands, setRule } = setup();

		setRule(null, 'pricing', 'premium');
		setRule(STORE, 'service', 'highTouch');
		setRule(STORE, 'service', null);

		expect(commands.updatePolicy.mock.calls).toEqual([[{ pricing: 'premium' }]]);
		expect(commands.setPolicyOverride.mock.calls).toEqual([[STORE, { service: 'highTouch' }]]);
		expect(commands.clearPolicyOverrideField.mock.calls).toEqual([[STORE, 'service']]);
	});

	it.each([
		['the level is locked', { updatePolicy: false, scopedPolicy: false }, true],
		['there is no game', {}, false]
	])('sends nothing when %s', (_label, availability, hasGame) => {
		const { commands, setRule } = setup(availability, hasGame);

		setRule(null, 'pricing', 'premium');
		setRule(STORE, 'pricing', 'premium');
		setRule(STORE, 'pricing', null);

		for (const command of Object.values(commands)) expect(command).not.toHaveBeenCalled();
	});
});
