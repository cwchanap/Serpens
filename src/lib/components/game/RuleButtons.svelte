<script lang="ts">
	import {
		POLICY_FIELD_OPTIONS,
		resolveEffectivePolicy,
		type PolicyValueSource
	} from '$lib/game/policyInheritance';
	import type { UiIconName } from '$lib/assets/gameArt';
	import type { CompanyPolicy, GameState, PolicyOverrideScope, WorldCityId } from '$lib/game/types';
	import type { I18nBundle } from '$lib/i18n';
	import HudIcon from './HudIcon.svelte';
	import type { SetRule } from './ruleButtons';

	interface Props {
		i18n: I18nBundle;
		game: GameState;
		/** null edits the company rules. */
		scope: PolicyOverrideScope | null;
		/** Accessible name of the group, such as the city or store the rules belong to. */
		label: string;
		disabled?: boolean;
		disabledReason?: string | null;
		onSetRule: SetRule;
	}

	let {
		i18n,
		game,
		scope,
		label,
		disabled = false,
		disabledReason = null,
		onSetRule
	}: Props = $props();

	const RULES: readonly { field: keyof CompanyPolicy; icon: UiIconName }[] = [
		{ field: 'pricing', icon: 'rule-pricing' },
		{ field: 'inventory', icon: 'rule-stock' },
		{ field: 'staffing', icon: 'rule-staffing' },
		{ field: 'marketing', icon: 'rule-marketing' },
		{ field: 'service', icon: 'rule-service' }
	];

	const effective = $derived(scope ? resolveEffectivePolicy(game, scope) : null);
	const values = $derived(effective?.values ?? game.policy);
	/** What this level falls back to: the city for a store, the company for a city. */
	const parentValues = $derived.by<CompanyPolicy | null>(() => {
		if (!scope) return null;
		if (scope.kind === 'city') return game.policy;
		const store = game.stores.find((candidate) => candidate.id === scope.storeId);
		if (!store) return game.policy;
		return resolveEffectivePolicy(game, { kind: 'city', cityId: store.cityId as WorldCityId })
			.values;
	});
	// A store falls back to its city's rule only where that city has its own.
	function parentKind(field: keyof CompanyPolicy): 'City' | 'Company' {
		if (scope?.kind !== 'store') return 'Company';
		return parentValues && parentValues[field] !== game.policy[field] ? 'City' : 'Company';
	}

	const rules = $derived(
		RULES.map(({ field, icon }) => {
			const options: readonly string[] = POLICY_FIELD_OPTIONS[field];
			const source: PolicyValueSource | undefined = effective?.provenance[field];
			return {
				field,
				icon,
				options,
				step: options.indexOf(values[field]) + 1,
				name: i18n.labels.policyField(field),
				valueName: i18n.labels.policyValue(field, values[field]),
				differs: scope !== null && source?.kind === scope.kind
			};
		})
	);

	// Names the rule the player just changed: pips alone do not say what a step means.
	let touched = $state<keyof CompanyPolicy | null>(null);
	const touchedRule = $derived(rules.find((rule) => rule.field === touched) ?? null);

	/** One tap moves to the next option and wraps; landing on the parent's value drops the override. */
	function advance(field: keyof CompanyPolicy, options: readonly string[], step: number): void {
		const next = options[step % options.length] as CompanyPolicy[typeof field];
		touched = field;
		onSetRule(scope, field, scope && parentValues?.[field] === next ? null : next);
	}

	function restore(field: keyof CompanyPolicy, button: HTMLElement): void {
		touched = field;
		// This button goes away with the difference. Without a focused button, the
		// next Space would pause the game.
		button.parentElement?.querySelector<HTMLElement>('.rule-card')?.focus();
		onSetRule(scope, field, null);
	}
</script>

<div class="rule-buttons" role="group" aria-label={label}>
	{#each rules as rule (rule.field)}
		<div class="rule">
			<button
				type="button"
				class="rule-card"
				{disabled}
				data-rule={rule.field}
				data-differs={rule.differs || undefined}
				aria-label={i18n.t('rules.button', {
					rule: rule.name,
					value: rule.valueName,
					step: rule.step,
					total: rule.options.length
				})}
				title={disabled && disabledReason
					? disabledReason
					: i18n.t('rules.current', { rule: rule.name, value: rule.valueName })}
				onclick={() => advance(rule.field, rule.options, rule.step)}
			>
				<HudIcon name={rule.icon} />
				<span class="pips" aria-hidden="true">
					{#each rule.options as option, index (option)}
						<i class:on={index < rule.step}></i>
					{/each}
				</span>
			</button>
			{#if rule.differs}
				<button
					type="button"
					class="restore"
					{disabled}
					aria-label={i18n.t(`rules.restore${parentKind(rule.field)}`, { rule: rule.name })}
					title={i18n.t(`rules.differs${parentKind(rule.field)}`)}
					onclick={(event) => restore(rule.field, event.currentTarget)}
				>
					<svg aria-hidden="true" viewBox="0 0 24 24"
						><path d="M9 5 4 10l5 5 M4 10h10a5 5 0 0 1 0 10h-3" /></svg
					>
				</button>
			{/if}
		</div>
	{/each}
	{#if touchedRule}
		<p class="current" role="status">
			{i18n.t('rules.current', { rule: touchedRule.name, value: touchedRule.valueName })}
		</p>
	{/if}
</div>

<style>
	.rule-buttons {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 8px;
	}

	.rule {
		position: relative;
	}

	.rule-card {
		display: grid;
		justify-items: center;
		gap: 7px;
		width: 100%;
		min-height: 58px;
		padding: 8px 2px;
		border: 2px solid var(--frame-cream-3);
		border-radius: 12px;
		background: var(--frame-cream);
		box-shadow: 0 3px 0 rgb(0 0 0 / 0.25);
	}

	.rule-card:disabled {
		opacity: 0.6;
	}

	.rule-card :global(img) {
		width: 26px;
		height: 26px;
	}

	.pips {
		display: flex;
		gap: 3px;
	}

	.pips i {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: #dcc494;
	}

	.pips i.on {
		background: var(--action-green);
	}

	.restore {
		position: absolute;
		top: -8px;
		right: -6px;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		padding: 0;
		border: 2px solid var(--frame-outline);
		border-radius: 50%;
		background: var(--action-blue);
		color: var(--frame-cream);
	}

	/* The mark stays small; its tap area does not. */
	.restore::after {
		content: '';
		position: absolute;
		inset: -9px -7px -3px -9px;
	}

	.restore svg {
		width: 14px;
		height: 14px;
		fill: none;
		stroke: currentColor;
		stroke-width: 3;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.current {
		grid-column: 1 / -1;
		margin: 0;
		color: var(--frame-cream-2);
		font: 600 13px/1.2 var(--font-ui);
		text-align: center;
	}
</style>
