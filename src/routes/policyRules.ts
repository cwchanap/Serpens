import type { SetRule } from '$lib/components/game/ruleButtons';
import type { GameRouteController, MutationAvailability } from './gameRouteController';

export type PolicyRuleCommands = Pick<
	GameRouteController,
	'updatePolicy' | 'setPolicyOverride' | 'clearPolicyOverrideField'
>;

/** Routes a rule button tap to the company, override or clear-override command. */
export function createRuleSetter(options: {
	getHasGame(): boolean;
	getAvailability(): MutationAvailability;
	getCommands(): PolicyRuleCommands;
}): SetRule {
	return (scope, field, value) => {
		const availability = options.getAvailability();
		const commands = options.getCommands();
		if (!options.getHasGame()) return;
		if (scope === null) {
			if (value !== null && availability.updatePolicy)
				void commands.updatePolicy({ [field]: value });
			return;
		}
		if (!availability.scopedPolicy) return;
		if (value === null) void commands.clearPolicyOverrideField(scope, field);
		else void commands.setPolicyOverride(scope, { [field]: value });
	};
}
