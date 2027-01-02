import { INDUSTRIAL_BUILDING_ART, UI_ICON_ART } from '$lib/assets/gameArt';
import type { AlertPicture, AlertReadModel } from './alertReadModel';
import { ALERT_KIND_TABLE, type AlertKindRow, type GameAlert, type GameAlertKind } from './alerts';

export type MapNeedKind =
	| 'store-stock'
	| 'factory-blocked'
	| 'industry-warehouse-missing'
	| 'industry-rail-disconnected'
	| 'store-understaffed'
	| 'store-stock-risk';

export interface MapNeed {
	kind: MapNeedKind;
	/** Picture path from `MAP_BUBBLE_ART_LIST`. */
	picture: string;
	tone: AlertKindRow['tone'];
}

/** One need per store and building id on the two maps. */
export interface MapNeeds {
	stores: ReadonlyMap<string, MapNeed>;
	buildings: ReadonlyMap<string, MapNeed>;
}

const PICTURE_FROM_ALERT = 'alert-picture';

/** Bubble picture per alert kind; `null` means the alert gets no bubble. */
const NEED_PICTURE_BY_KIND: Readonly<Record<GameAlertKind, string | null>> = Object.freeze({
	missedLoanPayment: null,
	lowCashRunway: null,
	decision: null,
	'store-stock': PICTURE_FROM_ALERT,
	'factory-blocked': UI_ICON_ART.alert,
	'industry-warehouse-missing': INDUSTRIAL_BUILDING_ART.warehouse,
	'industry-rail-disconnected': UI_ICON_ART.rail,
	'store-understaffed': UI_ICON_ART.people,
	upcomingLoanPayment: null,
	covenantRisk: null,
	'logistics-origin-stock': null,
	'logistics-route-capacity': null,
	'store-stock-risk': PICTURE_FROM_ALERT,
	'manager-exception': null,
	'event-modifier': null
});

function needForAlert(alert: GameAlert, picture: AlertPicture): MapNeed | null {
	const rule = NEED_PICTURE_BY_KIND[alert.kind];
	if (rule === null) return null;

	// Stock alerts keep the product art the alert column already chose.
	const picturePath =
		rule === PICTURE_FROM_ALERT ? (picture.art.kind === 'image' ? picture.art.path : null) : rule;
	if (!picturePath) return null;

	return {
		kind: alert.kind as MapNeedKind,
		picture: picturePath,
		tone: ALERT_KIND_TABLE[alert.kind].tone
	};
}

/**
 * Turns the alert read model into one need per store and building: its first
 * fitting alert, visible pictures before hidden ones.
 */
export function buildMapNeeds(model: AlertReadModel): MapNeeds {
	const stores = new Map<string, MapNeed>();
	const buildings = new Map<string, MapNeed>();

	for (const picture of [...model.pictures, ...model.hiddenPictures]) {
		for (const alert of picture.alerts) {
			const need = needForAlert(alert, picture);
			if (!need) continue;

			if (alert.storeId) {
				if (!stores.has(alert.storeId)) stores.set(alert.storeId, need);
			} else if (alert.buildingId && !buildings.has(alert.buildingId)) {
				buildings.set(alert.buildingId, need);
			}
		}
	}

	return { stores, buildings };
}
