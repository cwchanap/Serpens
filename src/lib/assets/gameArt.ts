import type { CitySceneryKind } from '$lib/game/cityScenery';
import { INDUSTRIAL_BUILDING_TYPES } from '$lib/game/industry';
import type { ProductChainNode } from '$lib/game/productChainGraph';
import type {
	ArchetypeId,
	IndustrialBuildingTypeId,
	IndustryResourceId,
	IndustryTerrainId,
	MaterialId,
	NeighborhoodId,
	ProductId,
	ProductionRecipeId,
	TerrainId,
	WorldCityId
} from '$lib/game/types';

export interface StoreArt {
	archetypeId: ArchetypeId;
	path: string;
	textureKey: string;
	alt: string;
}

export type TerrainArtId = TerrainId | 'road' | 'river' | 'tree';

// Single source of truth for connector variant ids. The type and the runtime
// registries below are all derived from this array so they can never drift.
export const TERRAIN_CONNECTOR_VARIANTS = Object.freeze([
	'corner-ne',
	'corner-es',
	'corner-sw',
	'corner-wn',
	'tee-nes',
	'tee-esw',
	'tee-nsw',
	'tee-new',
	'intersection'
] as const);
export type TerrainConnectorVariant = (typeof TERRAIN_CONNECTOR_VARIANTS)[number];

export interface TerrainArt {
	id: TerrainArtId;
	path: string;
	textureKey: string;
	alt: string;
}

export const ARCHETYPE_STORE_ART: Readonly<Record<ArchetypeId, StoreArt>> = Object.freeze({
	convenience: Object.freeze({
		archetypeId: 'convenience',
		path: '/assets/game/shops/anime-storefront.png',
		textureKey: 'shop-storefront-convenience',
		alt: 'Anime-style convenience storefront for an owned shop'
	}),
	boutique: Object.freeze({
		archetypeId: 'boutique',
		path: '/assets/game/shops/boutique-storefront.png',
		textureKey: 'shop-storefront-boutique',
		alt: 'Anime-style boutique storefront for an owned shop'
	}),
	electronics: Object.freeze({
		archetypeId: 'electronics',
		path: '/assets/game/shops/electronics-storefront.png',
		textureKey: 'shop-storefront-electronics',
		alt: 'Anime-style electronics and games storefront for an owned shop'
	}),
	grocery: Object.freeze({
		archetypeId: 'grocery',
		path: '/assets/game/shops/grocery-storefront.png',
		textureKey: 'shop-storefront-grocery',
		alt: 'Anime-style grocery market storefront for an owned shop'
	})
});

export const STORE_ART_LIST: readonly StoreArt[] = Object.freeze(
	Object.values(ARCHETYPE_STORE_ART)
);

export const SHOP_STOREFRONT_PATH = ARCHETYPE_STORE_ART.convenience.path;
export const SHOP_STOREFRONT_TEXTURE_KEY = ARCHETYPE_STORE_ART.convenience.textureKey;
export const SHOP_STOREFRONT_ALT = 'Anime-style storefront for an owned shop';

export type ProductArtProductId = ProductId;

export interface ProductArt {
	productId: ProductArtProductId;
	path: string;
	alt: string;
}

export const PRODUCT_ART: Readonly<Record<ProductArtProductId, ProductArt>> = Object.freeze({
	snacks: Object.freeze({
		productId: 'snacks',
		path: '/assets/game/products/snacks.png',
		alt: 'Product icon for snacks'
	}),
	'soft-drinks': Object.freeze({
		productId: 'soft-drinks',
		path: '/assets/game/products/drinks.png',
		alt: 'Product icon for drinks'
	}),
	essentials: Object.freeze({
		productId: 'essentials',
		path: '/assets/game/products/essentials.png',
		alt: 'Product icon for essentials'
	}),
	apparel: Object.freeze({
		productId: 'apparel',
		path: '/assets/game/products/apparel.png',
		alt: 'Product icon for apparel'
	}),
	'home-goods': Object.freeze({
		productId: 'home-goods',
		path: '/assets/game/products/home-goods.png',
		alt: 'Product icon for home goods'
	}),
	gifts: Object.freeze({
		productId: 'gifts',
		path: '/assets/game/products/gifts.png',
		alt: 'Product icon for gifts'
	}),
	games: Object.freeze({
		productId: 'games',
		path: '/assets/game/products/games.png',
		alt: 'Product icon for games'
	}),
	accessories: Object.freeze({
		productId: 'accessories',
		path: '/assets/game/industry/materials/electronic-accessories.png',
		alt: 'Product icon for accessories'
	}),
	'fashion-accessories': Object.freeze({
		productId: 'fashion-accessories',
		path: '/assets/game/products/fashion-accessories.png',
		alt: 'Product icon for fashion accessories'
	}),
	devices: Object.freeze({
		productId: 'devices',
		path: '/assets/game/products/devices.png',
		alt: 'Product icon for devices'
	}),
	produce: Object.freeze({
		productId: 'produce',
		path: '/assets/game/products/produce.png',
		alt: 'Product icon for produce'
	}),
	pantry: Object.freeze({
		productId: 'pantry',
		path: '/assets/game/products/pantry.png',
		alt: 'Product icon for pantry'
	}),
	prepared: Object.freeze({
		productId: 'prepared',
		path: '/assets/game/products/prepared.png',
		alt: 'Product icon for prepared food'
	}),
	bakery: Object.freeze({
		productId: 'bakery',
		path: '/assets/game/products/bakery.png',
		alt: 'Product icon for bakery'
	}),
	household: Object.freeze({
		productId: 'household',
		path: '/assets/game/products/household.png',
		alt: 'Product icon for household'
	}),
	peripherals: Object.freeze({
		productId: 'peripherals',
		path: '/assets/game/products/peripherals.png',
		alt: 'Product icon for peripherals'
	}),
	'bottled-water': Object.freeze({
		productId: 'bottled-water',
		path: '/assets/game/products/bottled-water.png',
		alt: 'Product icon for bottled water'
	})
});

export const PRODUCT_ART_LIST: readonly ProductArt[] = Object.freeze(Object.values(PRODUCT_ART));

export const TERRAIN_ART: Readonly<Record<TerrainArtId, TerrainArt>> = Object.freeze({
	commercial: Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/commercial-tile.png',
		textureKey: 'terrain-commercial',
		alt: 'Stylized commercial city terrain tile'
	}),
	residential: Object.freeze({
		id: 'residential',
		path: '/assets/game/terrain/residential-tile.png',
		textureKey: 'terrain-residential',
		alt: 'Stylized residential city terrain tile'
	}),
	green: Object.freeze({
		id: 'green',
		path: '/assets/game/terrain/green-tile.png',
		textureKey: 'terrain-green',
		alt: 'Stylized grass terrain tile'
	}),
	transit: Object.freeze({
		id: 'transit',
		path: '/assets/game/terrain/transit-tile.png',
		textureKey: 'terrain-transit',
		alt: 'Stylized transit city terrain tile'
	}),
	industrial: Object.freeze({
		id: 'industrial',
		path: '/assets/game/terrain/industrial-tile.png',
		textureKey: 'terrain-industrial',
		alt: 'Stylized industrial city terrain tile'
	}),
	road: Object.freeze({
		id: 'road',
		path: '/assets/game/terrain/road-tile.png',
		textureKey: 'terrain-road',
		alt: 'Stylized city road terrain tile'
	}),
	river: Object.freeze({
		id: 'river',
		path: '/assets/game/terrain/river-tile.png',
		textureKey: 'terrain-river',
		alt: 'Stylized river terrain tile'
	}),
	tree: Object.freeze({
		id: 'tree',
		path: '/assets/game/terrain/tree-decoration.png',
		textureKey: 'terrain-tree',
		alt: 'Stylized tree decoration for green city tiles'
	})
});

function createTerrainConnectorArt(
	feature: 'road' | 'river',
	variant: TerrainConnectorVariant
): TerrainArt {
	return Object.freeze({
		id: feature,
		path: `/assets/game/terrain/${feature}-connector-${variant}.png`,
		textureKey: `terrain-${feature}-connector-${variant}`,
		alt: `Stylized city ${feature} ${variant} connector terrain tile`
	});
}

function buildConnectorArtRegistry(
	feature: 'road' | 'river'
): Readonly<Record<TerrainConnectorVariant, TerrainArt>> {
	return Object.freeze(
		TERRAIN_CONNECTOR_VARIANTS.reduce(
			(art, variant) => {
				art[variant] = createTerrainConnectorArt(feature, variant);
				return art;
			},
			{} as Record<TerrainConnectorVariant, TerrainArt>
		)
	);
}

export const ROAD_TERRAIN_CONNECTOR_ART = buildConnectorArtRegistry('road');
export const RIVER_TERRAIN_CONNECTOR_ART = buildConnectorArtRegistry('river');

export const RESIDENTIAL_TERRAIN_ART_VARIANTS: readonly TerrainArt[] = Object.freeze([
	TERRAIN_ART.residential,
	Object.freeze({
		id: 'residential',
		path: '/assets/game/terrain/residential-tile-2.png',
		textureKey: 'terrain-residential-2',
		alt: 'Stylized residential city terrain tile with a shared yard'
	}),
	Object.freeze({
		id: 'residential',
		path: '/assets/game/terrain/residential-tile-3.png',
		textureKey: 'terrain-residential-3',
		alt: 'Stylized residential city terrain tile with a slate-roofed home'
	}),
	Object.freeze({
		id: 'residential',
		path: '/assets/game/terrain/residential-tile-4.png',
		textureKey: 'terrain-residential-4',
		alt: 'Stylized residential city terrain tile with a neighborhood garden'
	}),
	Object.freeze({
		id: 'residential',
		path: '/assets/game/terrain/residential-tile-5.png',
		textureKey: 'terrain-residential-5',
		alt: 'Stylized residential city terrain tile with a blue-roofed home'
	}),
	Object.freeze({
		id: 'residential',
		path: '/assets/game/terrain/residential-tile-6.png',
		textureKey: 'terrain-residential-6',
		alt: 'Stylized residential city terrain tile with a pocket green'
	})
]);

export const DOWNTOWN_TERRAIN_ART: TerrainArt = Object.freeze({
	id: 'commercial',
	path: '/assets/game/terrain/downtown-tile.png',
	textureKey: 'terrain-downtown',
	alt: 'Stylized downtown city terrain tile'
});

export const DOWNTOWN_TERRAIN_ART_VARIANTS: readonly TerrainArt[] = Object.freeze([
	DOWNTOWN_TERRAIN_ART,
	Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/downtown-tile-2.png',
		textureKey: 'terrain-downtown-2',
		alt: 'Stylized downtown city terrain tile with rooftop storefronts'
	}),
	Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/downtown-tile-3.png',
		textureKey: 'terrain-downtown-3',
		alt: 'Stylized downtown city terrain tile with compact retail towers'
	})
]);

export const CAMPUS_TERRAIN_ART: TerrainArt = Object.freeze({
	id: 'commercial',
	path: '/assets/game/terrain/campus-tile.png',
	textureKey: 'terrain-campus',
	alt: 'Stylized campus city terrain tile'
});

export const CAMPUS_TERRAIN_ART_VARIANTS: readonly TerrainArt[] = Object.freeze([
	CAMPUS_TERRAIN_ART,
	Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/campus-tile-2.png',
		textureKey: 'terrain-campus-2',
		alt: 'Stylized campus city terrain tile with lecture halls'
	}),
	Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/campus-tile-3.png',
		textureKey: 'terrain-campus-3',
		alt: 'Stylized campus city terrain tile with student green space'
	})
]);

export const MALL_TERRAIN_ART: TerrainArt = Object.freeze({
	id: 'commercial',
	path: '/assets/game/terrain/mall-tile.png',
	textureKey: 'terrain-mall',
	alt: 'Stylized mall city terrain tile'
});

export const MALL_TERRAIN_ART_VARIANTS: readonly TerrainArt[] = Object.freeze([
	MALL_TERRAIN_ART,
	Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/mall-tile-2.png',
		textureKey: 'terrain-mall-2',
		alt: 'Stylized mall city terrain tile with plaza cafes'
	}),
	Object.freeze({
		id: 'commercial',
		path: '/assets/game/terrain/mall-tile-3.png',
		textureKey: 'terrain-mall-3',
		alt: 'Stylized mall city terrain tile with atrium shops'
	})
]);

export const GREEN_TERRAIN_ART_VARIANTS: readonly TerrainArt[] = Object.freeze([
	TERRAIN_ART.green,
	Object.freeze({
		id: 'green',
		path: '/assets/game/terrain/green-tile-2.png',
		textureKey: 'terrain-green-2',
		alt: 'Stylized green city terrain tile with shrubs and stones'
	}),
	Object.freeze({
		id: 'green',
		path: '/assets/game/terrain/green-tile-3.png',
		textureKey: 'terrain-green-3',
		alt: 'Stylized green city terrain tile with flowers and meadow grass'
	})
]);

export const NEIGHBORHOOD_TERRAIN_ART: Readonly<
	Partial<Record<NeighborhoodId, readonly TerrainArt[]>>
> = Object.freeze({
	downtown: DOWNTOWN_TERRAIN_ART_VARIANTS,
	campus: CAMPUS_TERRAIN_ART_VARIANTS,
	mall: MALL_TERRAIN_ART_VARIANTS
});

const GRASS_GROUND_ART: readonly string[] = Object.freeze(
	GREEN_TERRAIN_ART_VARIANTS.map((art) => art.path)
);

export const DISTRICT_GROUND_ART: Readonly<Record<NeighborhoodId, readonly string[]>> =
	Object.freeze({
		downtown: Object.freeze(['/assets/game/terrain/downtown-paving.png']),
		mall: Object.freeze(['/assets/game/terrain/mall-paving.png']),
		campus: GRASS_GROUND_ART,
		residential: GRASS_GROUND_ART,
		suburb: GRASS_GROUND_ART,
		parkEdge: GRASS_GROUND_ART,
		transit: Object.freeze([TERRAIN_ART.transit.path]),
		industrial: Object.freeze([TERRAIN_ART.industrial.path])
	});

export const DISTRICT_GROUND_ART_LIST: readonly string[] = Object.freeze([
	...new Set(Object.values(DISTRICT_GROUND_ART).flat())
]);

export const CITY_PAVING_ART_LIST: readonly string[] = Object.freeze([
	...DISTRICT_GROUND_ART.downtown,
	...DISTRICT_GROUND_ART.mall
]);

export const TERRAIN_ART_LIST: readonly TerrainArt[] = Object.freeze([
	...Object.values(TERRAIN_ART),
	...RESIDENTIAL_TERRAIN_ART_VARIANTS.slice(1),
	...GREEN_TERRAIN_ART_VARIANTS.slice(1),
	...Object.values(NEIGHBORHOOD_TERRAIN_ART).flatMap((variants) => variants ?? []),
	...Object.values(ROAD_TERRAIN_CONNECTOR_ART),
	...Object.values(RIVER_TERRAIN_CONNECTOR_ART)
]);

export const INDUSTRY_TERRAIN_ART: Readonly<Record<IndustryTerrainId, string>> = Object.freeze({
	farmland: '/assets/game/industry/terrain/farmland-tile.png',
	forest: '/assets/game/industry/terrain/forest-tile.png',
	water: '/assets/game/industry/terrain/water-tile.png',
	deposit: '/assets/game/industry/terrain/deposit-tile.png',
	industrial: '/assets/game/terrain/industrial-tile.png',
	blocked: '/assets/game/industry/terrain/blocked-tile.png'
});

export const INDUSTRY_RESOURCE_ART: Readonly<Record<IndustryResourceId, string>> = Object.freeze({
	'grain-field': '/assets/game/industry/resources/grain-field.png',
	'salt-deposit': '/assets/game/industry/resources/salt-deposit.png',
	'oilseed-field': '/assets/game/industry/resources/oilseed-field.png',
	'water-source': '/assets/game/industry/resources/water-source.png',
	'fruit-orchard': '/assets/game/industry/resources/fruit-orchard.png',
	'sugar-field': '/assets/game/industry/resources/sugar-field.png',
	'pulpwood-forest': '/assets/game/industry/resources/pulpwood-forest.png',
	'chemical-feedstock': '/assets/game/industry/resources/chemical-feedstock.png',
	'copper-deposit': '/assets/game/industry/resources/copper-deposit.png'
});

export const INDUSTRY_MATERIAL_ART: Readonly<Record<MaterialId, string>> = Object.freeze({
	grain: '/assets/game/industry/materials/grain.png',
	salt: '/assets/game/industry/materials/salt.png',
	oilseeds: '/assets/game/industry/materials/oilseeds.png',
	water: '/assets/game/industry/materials/water.png',
	fruit: '/assets/game/industry/materials/fruit.png',
	sugar: '/assets/game/industry/materials/sugar.png',
	pulpwood: '/assets/game/industry/materials/pulpwood.png',
	'chemical-feedstock': '/assets/game/industry/materials/chemical-feedstock.png',
	'copper-ore': '/assets/game/industry/materials/copper-ore.png',
	flour: '/assets/game/industry/materials/flour.png',
	'cooking-oil': '/assets/game/industry/materials/cooking-oil.png',
	'filtered-water': '/assets/game/industry/materials/filtered-water.png',
	syrup: '/assets/game/industry/materials/syrup.png',
	'paper-pulp': '/assets/game/industry/materials/paper-pulp.png',
	plastic: '/assets/game/industry/materials/plastic.png',
	packaging: '/assets/game/industry/materials/packaging.png',
	'cleaning-base': '/assets/game/industry/materials/cleaning-base.png',
	'circuit-boards': '/assets/game/industry/materials/circuit-boards.png',
	snacks: '/assets/game/industry/materials/snacks.png',
	drinks: '/assets/game/industry/materials/drinks.png',
	essentials: '/assets/game/industry/materials/essentials.png',
	gifts: '/assets/game/industry/materials/gifts.png',
	'bottled-water': '/assets/game/industry/materials/bottled-water.png',
	produce: '/assets/game/industry/materials/produce.png',
	pantry: '/assets/game/industry/materials/pantry.png',
	'electronic-accessories': '/assets/game/industry/materials/electronic-accessories.png'
});

export const INDUSTRIAL_BUILDING_ART: Readonly<Record<IndustrialBuildingTypeId, string>> =
	Object.freeze({
		'grain-farm': '/assets/game/industry/buildings/grain-farm.png',
		'salt-mine': '/assets/game/industry/buildings/salt-mine.png',
		'oilseed-farm': '/assets/game/industry/buildings/oilseed-farm.png',
		'water-pump': '/assets/game/industry/buildings/water-pump.png',
		'fruit-farm': '/assets/game/industry/buildings/fruit-farm.png',
		'sugar-farm': '/assets/game/industry/buildings/sugar-farm.png',
		'pulpwood-grove': '/assets/game/industry/buildings/pulpwood-grove.png',
		'chemical-feedstock-well': '/assets/game/industry/buildings/chemical-feedstock-well.png',
		'copper-mine': '/assets/game/industry/buildings/copper-mine.png',
		'flour-mill': '/assets/game/industry/buildings/flour-mill.png',
		'oil-press': '/assets/game/industry/buildings/oil-press.png',
		'water-filtration-plant': '/assets/game/industry/buildings/water-filtration-plant.png',
		'syrup-plant': '/assets/game/industry/buildings/syrup-plant.png',
		'pulp-mill': '/assets/game/industry/buildings/pulp-mill.png',
		'plastic-plant': '/assets/game/industry/buildings/plastic-plant.png',
		'packaging-plant': '/assets/game/industry/buildings/packaging-plant.png',
		'chemical-plant': '/assets/game/industry/buildings/chemical-plant.png',
		'circuit-board-plant': '/assets/game/industry/buildings/circuit-board-plant.png',
		'snack-factory': '/assets/game/industry/buildings/snack-factory.png',
		'drink-bottling-plant': '/assets/game/industry/buildings/drink-bottling-plant.png',
		'household-goods-factory': '/assets/game/industry/buildings/household-goods-factory.png',
		'gift-workshop': '/assets/game/industry/buildings/gift-workshop.png',
		'accessory-assembly-plant': '/assets/game/industry/buildings/accessory-assembly-plant.png',
		'water-bottler': '/assets/game/industry/buildings/water-bottler.png',
		'produce-packhouse': '/assets/game/industry/buildings/produce-packhouse.png',
		'pantry-works': '/assets/game/industry/buildings/pantry-works.png',
		warehouse: '/assets/game/industry/buildings/warehouse.png'
	});

export const RECIPE_BUILDING_ART: Readonly<Partial<Record<ProductionRecipeId, string>>> =
	Object.freeze(
		(() => {
			const map: Partial<Record<ProductionRecipeId, string>> = {};
			for (const building of Object.values(INDUSTRIAL_BUILDING_TYPES)) {
				if (!building.recipeId) continue;
				const art = INDUSTRIAL_BUILDING_ART[building.id];
				if (!art) continue;
				map[building.recipeId] = art;
			}
			return map;
		})()
	);

export const INDUSTRY_TERRAIN_ART_LIST: readonly string[] = Object.freeze(
	Object.values(INDUSTRY_TERRAIN_ART)
);
export const INDUSTRY_RESOURCE_ART_LIST: readonly string[] = Object.freeze(
	Object.values(INDUSTRY_RESOURCE_ART)
);
export const INDUSTRY_MATERIAL_ART_LIST: readonly string[] = Object.freeze(
	Object.values(INDUSTRY_MATERIAL_ART)
);
export const INDUSTRIAL_BUILDING_ART_LIST: readonly string[] = Object.freeze(
	Object.values(INDUSTRIAL_BUILDING_ART)
);
export const INDUSTRY_ART_LIST: readonly string[] = Object.freeze([
	...INDUSTRY_TERRAIN_ART_LIST,
	...INDUSTRY_RESOURCE_ART_LIST,
	...INDUSTRY_MATERIAL_ART_LIST,
	...INDUSTRIAL_BUILDING_ART_LIST
]);

// Rail track tiles (64x64 transparent cutouts) drawn on top of industry
// terrain. The connection-aware scene layer (industryMapScene) picks and
// rotates these four base variants to render every rail shape.
export const RAIL_ART = Object.freeze({
	straight: '/assets/game/rail/rail-straight.png', // native orientation: horizontal (connects E + W)
	corner: '/assets/game/rail/rail-corner.png', // native orientation: connects E + S
	tee: '/assets/game/rail/rail-tee.png', // native orientation: connects E + S + W (stem south)
	cross: '/assets/game/rail/rail-cross.png' // 4-way, rotation-invariant
} as const);
export type RailArtKind = keyof typeof RAIL_ART;
export const RAIL_ART_LIST: readonly string[] = Object.freeze(Object.values(RAIL_ART));

export const EVENT_SCENE_ART_LIST: readonly string[] = Object.freeze([
	'/assets/game/events/cash-pressure.png',
	'/assets/game/events/expansion-opportunity.png',
	'/assets/game/events/freight-disruption.png',
	'/assets/game/events/rival-promotion.png',
	'/assets/game/events/supplier-terms.png'
]);

export const GOAL_BADGE_ART_LIST: readonly string[] = Object.freeze([
	'/assets/game/ui/badges/local-shop.png',
	'/assets/game/ui/badges/neighborhood-chain.png',
	'/assets/game/ui/badges/regional-supplier.png',
	'/assets/game/ui/badges/multi-city-operator.png',
	'/assets/game/ui/badges/market-leader.png'
]);

export const CITY_SCENERY_ART: Readonly<Record<CitySceneryKind, readonly string[]>> = Object.freeze(
	{
		'downtown-large': Object.freeze([
			'/assets/game/city/downtown-large-1.png',
			'/assets/game/city/downtown-large-2.png'
		]),
		'downtown-small': Object.freeze([
			'/assets/game/city/downtown-small-1.png',
			'/assets/game/city/downtown-small-2.png',
			'/assets/game/city/downtown-small-3.png'
		]),
		'mall-large': Object.freeze(['/assets/game/city/mall-large-1.png']),
		'mall-small': Object.freeze([
			'/assets/game/city/mall-small-1.png',
			'/assets/game/city/mall-small-2.png'
		]),
		'campus-large': Object.freeze(['/assets/game/city/campus-large-1.png']),
		'campus-small': Object.freeze([
			'/assets/game/city/campus-small-1.png',
			'/assets/game/city/campus-small-2.png'
		]),
		home: Object.freeze([
			'/assets/game/city/home-1.png',
			'/assets/game/city/home-2.png',
			'/assets/game/city/home-3.png',
			'/assets/game/city/home-4.png',
			'/assets/game/city/home-5.png'
		]),
		tree: Object.freeze([
			'/assets/game/city/tree-1.png',
			'/assets/game/city/tree-2.png',
			'/assets/game/city/tree-3.png'
		])
	}
);

export const CITY_SCENERY_ART_LIST: readonly string[] = Object.freeze(
	Object.values(CITY_SCENERY_ART).flat()
);

export const CITY_EMBLEM_ART: Readonly<Record<WorldCityId, string>> = Object.freeze({
	'harbor-city': '/assets/game/world/emblems/harbor-city.png',
	'campus-junction': '/assets/game/world/emblems/campus-junction.png',
	'garden-borough': '/assets/game/world/emblems/garden-borough.png',
	'industry-city': '/assets/game/world/emblems/industry-city.png',
	'breadbasket-basin': '/assets/game/world/emblems/breadbasket-basin.png',
	'quarry-works': '/assets/game/world/emblems/quarry-works.png'
});

export const CITY_EMBLEM_ART_LIST: readonly string[] = Object.freeze(
	Object.values(CITY_EMBLEM_ART)
);

export interface WorldMapArt {
	background: {
		path: string;
		alt: string;
	};
	markers: {
		retail: {
			path: string;
			alt: string;
		};
		industry: {
			path: string;
			alt: string;
		};
		locked: {
			path: string;
			alt: string;
		};
	};
}

export const WORLD_MAP_ART: Readonly<WorldMapArt> = Object.freeze({
	background: Object.freeze({
		path: '/assets/game/world/regional-map.png',
		alt: 'Illustrated regional world map with retail districts, industrial zones, rivers, farms, and harbor routes'
	}),
	markers: Object.freeze({
		retail: Object.freeze({
			path: '/assets/game/world/city-retail.png',
			alt: 'Retail city marker'
		}),
		industry: Object.freeze({
			path: '/assets/game/world/city-industry.png',
			alt: 'Industrial city marker'
		}),
		locked: Object.freeze({
			path: '/assets/game/world/city-locked.png',
			alt: 'Locked city marker'
		})
	})
});

export const WORLD_MAP_ART_LIST: readonly string[] = Object.freeze([
	WORLD_MAP_ART.background.path,
	WORLD_MAP_ART.markers.retail.path,
	WORLD_MAP_ART.markers.industry.path,
	WORLD_MAP_ART.markers.locked.path
]);

export const UI_ICON_ART_NAMES = Object.freeze([
	'coin',
	'bank',
	'chart',
	'sun',
	'clock',
	'star',
	'heart',
	'smile',
	'footsteps',
	'people',
	'crown',
	'box',
	'truck',
	'ship',
	'rail',
	'hammer',
	'gear',
	'globe',
	'trophy',
	'lock',
	'key',
	'music',
	'sound',
	'up',
	'down',
	'check',
	'alert',
	'rule-pricing',
	'rule-stock',
	'rule-staffing',
	'rule-marketing',
	'rule-service'
] as const);
export type UiIconArtName = (typeof UI_ICON_ART_NAMES)[number];

const LEGACY_UI_ICON_NAMES = Object.freeze([
	'build',
	'inventory',
	'details',
	'demolish',
	'edit',
	'dashboard',
	'policies',
	'staff',
	'person',
	'stores',
	'decisions',
	'reports',
	'productChains',
	'finance',
	'logistics',
	'retail',
	'industry',
	'world',
	'pause',
	'shortcuts',
	'resume'
] as const);

/** Every name `HudIcon` accepts: legacy panel icons plus the HPA-778/HPA-785 art names. */
export const UI_ICON_NAMES = Object.freeze([
	...LEGACY_UI_ICON_NAMES,
	...UI_ICON_ART_NAMES
] as const);
export type UiIconName = (typeof UI_ICON_NAMES)[number];

export const UI_ICON_ART: Readonly<Record<UiIconArtName, string>> &
	Readonly<Partial<Record<UiIconName, string>>> = Object.freeze({
	coin: '/assets/game/ui/icons/coin.png',
	bank: '/assets/game/ui/icons/bank.png',
	chart: '/assets/game/ui/icons/chart.png',
	sun: '/assets/game/ui/icons/sun.png',
	clock: '/assets/game/ui/icons/clock.png',
	star: '/assets/game/ui/icons/star.png',
	heart: '/assets/game/ui/icons/heart.png',
	smile: '/assets/game/ui/icons/smile.png',
	footsteps: '/assets/game/ui/icons/footsteps.png',
	people: '/assets/game/ui/icons/people.png',
	crown: '/assets/game/ui/icons/crown.png',
	box: '/assets/game/ui/icons/box.png',
	truck: '/assets/game/ui/icons/truck.png',
	ship: '/assets/game/ui/icons/ship.png',
	rail: '/assets/game/ui/icons/rail.png',
	hammer: '/assets/game/ui/icons/hammer.png',
	gear: '/assets/game/ui/icons/gear.png',
	globe: '/assets/game/ui/icons/globe.png',
	trophy: '/assets/game/ui/icons/trophy.png',
	lock: '/assets/game/ui/icons/lock.png',
	key: '/assets/game/ui/icons/key.png',
	music: '/assets/game/ui/icons/music.png',
	sound: '/assets/game/ui/icons/sound.png',
	up: '/assets/game/ui/icons/up.png',
	down: '/assets/game/ui/icons/down.png',
	check: '/assets/game/ui/icons/check.png',
	alert: '/assets/game/ui/icons/alert.png',
	'rule-pricing': '/assets/game/ui/icons/rule-pricing.png',
	'rule-stock': '/assets/game/ui/icons/rule-stock.png',
	'rule-staffing': '/assets/game/ui/icons/rule-staffing.png',
	'rule-marketing': '/assets/game/ui/icons/rule-marketing.png',
	'rule-service': '/assets/game/ui/icons/rule-service.png'
});

export const UI_ICON_ART_LIST: readonly string[] = Object.freeze(Object.values(UI_ICON_ART));

export function getStoreArt(archetypeId: ArchetypeId): StoreArt {
	return ARCHETYPE_STORE_ART[archetypeId];
}

export function getProductArt(productId: ProductId): ProductArt {
	const productArt = PRODUCT_ART[productId];

	if (!productArt) {
		throw new Error(`Unknown product art: ${productId}`);
	}

	return productArt;
}

export function getTerrainArt(id: TerrainArtId): TerrainArt {
	return TERRAIN_ART[id];
}

export function getIndustryTerrainArt(terrain: IndustryTerrainId): string {
	return INDUSTRY_TERRAIN_ART[terrain];
}

export function getIndustryResourceArt(resource: IndustryResourceId): string {
	return INDUSTRY_RESOURCE_ART[resource];
}

export function getIndustryMaterialArt(material: MaterialId): string {
	return INDUSTRY_MATERIAL_ART[material];
}

export function getIndustrialBuildingArt(buildingType: IndustrialBuildingTypeId): string {
	return INDUSTRIAL_BUILDING_ART[buildingType];
}

export interface ChainNodeArt {
	src: string | null;
	alt: string;
	fallbackGlyph: 'material' | 'recipe' | 'warehouse';
}

const WAREHOUSE_ART_PATH = INDUSTRIAL_BUILDING_ART.warehouse;

export function chainNodeArt(
	node: Pick<ProductChainNode, 'kind' | 'materialId' | 'recipeId' | 'label'>
): ChainNodeArt {
	if (node.kind === 'material' && node.materialId) {
		return {
			src: INDUSTRY_MATERIAL_ART[node.materialId] ?? null,
			alt: node.label,
			fallbackGlyph: 'material'
		};
	}

	if (node.kind === 'recipe' && node.recipeId) {
		return {
			src: RECIPE_BUILDING_ART[node.recipeId] ?? null,
			alt: node.label,
			fallbackGlyph: 'recipe'
		};
	}

	if (node.kind === 'warehouse') {
		return {
			src: WAREHOUSE_ART_PATH,
			alt: node.label,
			fallbackGlyph: 'warehouse'
		};
	}

	return { src: null, alt: node.label, fallbackGlyph: node.kind };
}
