import { CITY_EMBLEM_ART, getStoreArt, type UiIconName } from '$lib/assets/gameArt';
import { getStoreOrdinal } from '$lib/game/state';
import type {
	GameState,
	ManagerActionChange,
	ManagerActionRecord,
	ManagerAuthority,
	ManagerDelegation,
	ManagerDelegationScope,
	ManagerPlaybookId,
	StaffMember,
	WorldCityId
} from '$lib/game/types';
import { getWorldCityDefinition, isWorldCityId } from '$lib/game/worldCatalog';
import type { I18nBundle } from '$lib/i18n';
import { storeDisplayName } from '$lib/i18n/gameCopy';
import type { PlaceOption } from './PlacePicker.svelte';

interface ManagerPlaybookView {
	id: ManagerPlaybookId;
	icon: UiIconName;
	/** The only authorities this playbook can use. */
	authorities: readonly (keyof ManagerAuthority)[];
}

export const MANAGER_PLAYBOOKS: readonly ManagerPlaybookView[] = [
	{ id: 'protect-margin', icon: 'rule-pricing', authorities: ['pricing'] },
	{ id: 'protect-availability', icon: 'box', authorities: ['inventory', 'staffing'] },
	{ id: 'grow-market-share', icon: 'rule-marketing', authorities: ['pricing'] },
	{ id: 'stabilize-cash', icon: 'coin', authorities: ['inventory'] },
	{ id: 'prefer-local-supply', icon: 'truck', authorities: ['supply'] }
];

const RECENT_ACTIONS = 8;

function openRetailCityIds(game: GameState): WorldCityId[] {
	return game.cities.flatMap(({ id }) =>
		isWorldCityId(id) &&
		getWorldCityDefinition(id)?.kind === 'retail' &&
		game.world.openedCityIds.includes(id)
			? [id]
			: []
	);
}

/**
 * The manager's delegation, or the one they would start with: their own store
 * (else the first open city), protecting margin, with every authority, off.
 * Null when there is nothing to run yet.
 */
export function getManagerDelegation(
	game: GameState,
	manager: StaffMember
): ManagerDelegation | null {
	const committed = game.managerDelegations.find(({ managerId }) => managerId === manager.id);
	if (committed) return committed;

	const store = game.stores.find(({ id }) => id === manager.assignedStoreId);
	const cityId = openRetailCityIds(game)[0];
	const scope: ManagerDelegationScope | null = store
		? { kind: 'store', storeId: store.id }
		: cityId
			? { kind: 'city', cityId }
			: null;
	return scope
		? {
				managerId: manager.id,
				scope,
				playbook: 'protect-margin',
				authority: { pricing: true, inventory: true, staffing: true, supply: true },
				enabled: false
			}
		: null;
}

/** Local supply is chosen per city, so that playbook widens a store to its city. */
export function withPlaybook(
	game: GameState,
	delegation: ManagerDelegation,
	playbook: ManagerPlaybookId
): ManagerDelegation | null {
	const { scope } = delegation;
	if (playbook !== 'prefer-local-supply' || scope.kind === 'city') {
		return { ...delegation, playbook };
	}
	const cityId = game.stores.find(({ id }) => id === scope.storeId)?.cityId;
	return cityId && isWorldCityId(cityId)
		? { ...delegation, playbook, scope: { kind: 'city', cityId } }
		: null;
}

function placeId(scope: ManagerDelegationScope): string {
	return scope.kind === 'city' ? `city:${scope.cityId}` : `store:${scope.storeId}`;
}

/** Every city and store a manager can run, cities first. */
export function getManagerPlaces(
	game: GameState,
	delegation: ManagerDelegation,
	i18n: I18nBundle,
	canUpdate: boolean
): (PlaceOption & { scope: ManagerDelegationScope })[] {
	const selectedId = placeId(delegation.scope);
	const place = (
		scope: ManagerDelegationScope,
		copy: Pick<PlaceOption, 'art' | 'tag' | 'name'>,
		allowed = true
	) => ({
		id: placeId(scope),
		scope,
		...copy,
		selected: placeId(scope) === selectedId,
		disabled: !canUpdate || !allowed
	});
	return [
		...openRetailCityIds(game).map((cityId) => {
			const { name } = i18n.labels.worldCity(cityId);
			return place({ kind: 'city', cityId }, { art: CITY_EMBLEM_ART[cityId], tag: name, name });
		}),
		...game.stores.map((store) => {
			const ordinal = getStoreOrdinal(game.stores, store.id);
			return place(
				{ kind: 'store', storeId: store.id },
				{
					art: getStoreArt(store.archetypeId).path,
					tag: `#${i18n.format.integer(ordinal)}`,
					name: storeDisplayName(store, ordinal, i18n)
				},
				delegation.playbook !== 'prefer-local-supply'
			);
		})
	];
}

export function getRecentManagerActions(game: GameState, managerId: string): ManagerActionRecord[] {
	return game.managerActionHistory
		.filter((record) => record.managerId === managerId)
		.slice(-RECENT_ACTIONS)
		.reverse();
}

export function describeManagerChange(change: ManagerActionChange, i18n: I18nBundle): string {
	const notApplied = i18n.t('managersPanel.history.notApplied');
	const cityName = (cityId: string) => i18n.labels.worldCity(cityId).name;
	const targets = (rule: { reorderThreshold: number; targetStock: number }) =>
		`${i18n.format.integer(rule.reorderThreshold)}/${i18n.format.integer(rule.targetStock)}`;
	switch (change.kind) {
		case 'pricing-policy':
			return i18n.t('managersPanel.history.changes.policy', {
				field: i18n.labels.policyField('pricing'),
				before: i18n.labels.policyValue('pricing', change.before),
				proposed: i18n.labels.policyValue('pricing', change.proposed),
				applied: change.applied ? i18n.labels.policyValue('pricing', change.applied) : notApplied
			});
		case 'staffing-policy':
			return i18n.t('managersPanel.history.changes.policy', {
				field: i18n.labels.policyField('staffing'),
				before: i18n.labels.policyValue('staffing', change.before),
				proposed: i18n.labels.policyValue('staffing', change.proposed),
				applied: change.applied ? i18n.labels.policyValue('staffing', change.applied) : notApplied
			});
		case 'inventory-targets':
			return i18n.t('managersPanel.history.changes.inventory', {
				product: i18n.labels.productCategory(change.productId),
				before: targets(change.before),
				proposed: targets(change.proposed),
				applied: change.applied ? targets(change.applied) : notApplied
			});
		case 'supply-source':
			return i18n.t('managersPanel.history.changes.supply', {
				before: change.before ? cityName(change.before) : i18n.t('managersPanel.history.none'),
				proposed: cityName(change.proposed),
				applied: change.applied ? cityName(change.applied) : notApplied
			});
	}
}
