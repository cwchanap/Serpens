import type { CompanyPolicy, PolicyOverrideScope } from '$lib/game/types';

/**
 * Sets one rule. A null scope is the company; a null value returns the city or
 * store to the rule of the level above it.
 */
export type SetRule = <K extends keyof CompanyPolicy>(
	scope: PolicyOverrideScope | null,
	field: K,
	value: CompanyPolicy[K] | null
) => void;
