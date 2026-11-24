import { validateScenarioDefinition } from './validation';
import type {
	ScenarioDefinition,
	ScenarioDefinitionKey,
	ScenarioDefinitionRef,
	ScenarioDiagnostic,
	ScenarioId
} from './types';

const STANDARD_RETAIL_COMMANDS = [
	'advanceDay',
	'resolveDecision',
	'updatePolicy',
	'selectWorldCity',
	'hireStaff',
	'assignStaff',
	'unassignStaff',
	'promoteStaff',
	'updateStoreSellingPrice',
	'updateStoreInventoryTargets'
] as const;

const FIRST_LOCAL_CORRIDOR = [
	[4, 18],
	[4, 17],
	[4, 16],
	[4, 15],
	[4, 14],
	[4, 13],
	[4, 12],
	[5, 12],
	[6, 12],
	[7, 12],
	[8, 12],
	[9, 12],
	[10, 12],
	[11, 12],
	[12, 12],
	[13, 12],
	[14, 12],
	[15, 12],
	[16, 12],
	[17, 12],
	[18, 12],
	[19, 12],
	[20, 12],
	[21, 12],
	[22, 12],
	[23, 12],
	[24, 12],
	[25, 12],
	[26, 12],
	[26, 11],
	[26, 10]
] as const;

const SECOND_LOCAL_CORRIDOR = [
	[28, 9],
	[29, 9],
	[29, 10],
	[29, 11],
	[29, 12],
	[29, 13],
	[29, 14],
	[29, 15],
	[29, 16],
	[29, 17],
	[29, 18],
	[29, 19],
	[29, 20],
	[28, 20]
] as const;

const firstProfit = {
	id: 'first-profit',
	version: 1,
	titleKey: 'scenarioDefinitions.firstProfit.title',
	summaryKey: 'scenarioDefinitions.firstProfit.summary',
	briefingKey: 'scenarioDefinitions.firstProfit.briefing',
	strategyHintKey: 'scenarioDefinitions.firstProfit.strategyHint',
	officialSeed: 280_001,
	dayLimit: 14,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'convenience',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [],
		rails: [],
		overrides: {
			cash: 9_000,
			debt: 8_000,
			policy: {
				pricing: 'premium',
				inventory: 'generous',
				staffing: 'minimal',
				marketing: 'none',
				service: 'speed'
			},
			storeCap: 1,
			stores: [
				{
					storeRef: 'founding-store',
					products: [
						{
							productId: 'bottled-water',
							stock: 250,
							reorderThreshold: 30,
							targetStock: 108,
							// Authored underprice vs the table default (6): the
							// passive baseline's thin margin is load-bearing —
							// the day-4 completion band/medal shape only exists
							// because fixing it (reference reprices to 6) is
							// the rewarded play. Do not track the default here.
							sellingPrice: 3
						},
						{
							// Pin snacks at its pre-retune createStoreProduct sizing so
							// sandbox defaults cannot leak in; the passive baseline
							// stays on the load-bearing water margin documented above.
							productId: 'snacks',
							stock: 70,
							reorderThreshold: 25,
							targetStock: 90,
							sellingPrice: 8
						}
					]
				}
			]
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city'],
		archetypeIds: ['convenience'],
		// Founding breadth 2 materializes snacks alongside bottled water.
		productIds: ['bottled-water', 'snacks'],
		materialIds: [],
		buildingTypeIds: [],
		retailPlacements: [],
		industrialPlacements: []
	},
	allowedCommands: [...STANDARD_RETAIL_COMMANDS],
	modifiers: [],
	requiredObjectives: [
		{
			id: 'cumulative-net-income',
			labelKey: 'scenarioDefinitions.firstProfit.objectives.cumulativeNetIncome',
			query: { metric: 'cumulative-net-income' },
			comparator: 'gt',
			target: 0,
			window: { kind: 'run-to-date' }
		},
		{
			id: 'positive-income-streak',
			labelKey: 'scenarioDefinitions.firstProfit.objectives.positiveIncomeStreak',
			query: { metric: 'consecutive-positive-net-income-reports' },
			comparator: 'gte',
			target: 3,
			window: { kind: 'trailing-reports', count: 3 },
			requiresCompleteWindow: true
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.firstProfit.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	scoreComponents: [
		{ kind: 'remaining-days', zeroBonusAt: 0, fullBonusAt: 11, points: 200 },
		{
			kind: 'metric',
			query: { metric: 'cumulative-net-income' },
			window: { kind: 'run-to-date' },
			// HPA-502 task 6 (settled-economy recalibration): this band was authored
			// when the no-action baseline earned <$450 cumulative income (paying 0).
			// The tuned economy lifts the passive run to 1306 by its day-4 completion,
			// switching the component on and awarding no-action Gold (862). Re-banding
			// to 1400→1600 restores the authored shape on the official seed: the
			// passive baseline pays 0 (682 bronze, below Silver) while the documented
			// reference play (1660) pays full (862 gold). Completion days, objectives
			// and medal thresholds are untouched.
			zeroBonusAt: 1_400,
			fullBonusAt: 1_600,
			points: 180
		},
		{
			kind: 'metric',
			query: { metric: 'scorecard', score: 'customerSatisfaction' },
			window: { kind: 'current' },
			zeroBonusAt: 60,
			fullBonusAt: 75,
			points: 120
		}
	],
	medalThresholds: { silver: 700, gold: 850 }
} as const satisfies ScenarioDefinition;

const importSqueeze = {
	id: 'import-squeeze',
	version: 1,
	titleKey: 'scenarioDefinitions.importSqueeze.title',
	summaryKey: 'scenarioDefinitions.importSqueeze.summary',
	briefingKey: 'scenarioDefinitions.importSqueeze.briefing',
	strategyHintKey: 'scenarioDefinitions.importSqueeze.strategyHint',
	officialSeed: 280_002,
	dayLimit: 21,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'electronics',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [],
		rails: [],
		overrides: {
			cash: 30_000,
			debt: 12_000,
			storeCap: 1,
			stores: [
				{
					storeRef: 'founding-store',
					targetLevel: 4,
					products: [
						{
							productId: 'games',
							stock: 50,
							reorderThreshold: 20,
							targetStock: 70,
							sellingPrice: 48
						},
						{
							productId: 'accessories',
							stock: 60,
							reorderThreshold: 24,
							targetStock: 80,
							sellingPrice: 22
						}
					]
				}
			]
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city'],
		archetypeIds: ['electronics'],
		// Target level 4 unlocks a third category under the breadth-2 curve.
		productIds: ['games', 'accessories', 'devices'],
		materialIds: [],
		buildingTypeIds: [],
		retailPlacements: [],
		industrialPlacements: []
	},
	allowedCommands: [...STANDARD_RETAIL_COMMANDS],
	modifiers: [
		{
			kind: 'import-cost-multiplier',
			scope: 'retail-product',
			target: { kind: 'ids', ids: ['games', 'accessories'] },
			multiplier: 2
		}
	],
	requiredObjectives: [
		{
			id: 'completed-import-cycles',
			labelKey: 'scenarioDefinitions.importSqueeze.objectives.completedImportCycles',
			query: { metric: 'completed-retail-import-cycles' },
			comparator: 'gte',
			target: 2,
			window: { kind: 'run-to-date' }
		},
		{
			id: 'cumulative-net-income',
			labelKey: 'scenarioDefinitions.importSqueeze.objectives.cumulativeNetIncome',
			query: { metric: 'cumulative-net-income' },
			comparator: 'gt',
			target: 0,
			window: { kind: 'run-to-date' }
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.importSqueeze.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	scoreComponents: [
		{
			kind: 'metric',
			query: { metric: 'retail-import-spend', productIds: ['games', 'accessories'] },
			window: { kind: 'run-to-date' },
			zeroBonusAt: 12_000,
			fullBonusAt: 7_100,
			points: 180
		},
		{
			kind: 'metric',
			query: { metric: 'cash' },
			window: { kind: 'current' },
			zeroBonusAt: 0,
			fullBonusAt: 35_000,
			points: 180
		},
		{
			kind: 'metric',
			query: { metric: 'demand-missed', productIds: ['games', 'accessories'] },
			window: { kind: 'run-to-date' },
			zeroBonusAt: 1_000,
			fullBonusAt: 0,
			points: 140
		}
	],
	// HPA-502 task 5d (changelog lever 7): the electronics demandWeight ×1.08 family
	// step raises import-squeeze reference demand-missed to 910 by d15 (fixed
	// founding targets under the ×2 import squeeze), moving the documented
	// reference score 853 → 841. Gold 850 → 840 restores the authored
	// reference-completes-gold shape; no-action (663) stays bronze, the silver
	// bar is untouched.
	medalThresholds: { silver: 700, gold: 840 }
} as const satisfies ScenarioDefinition;

const localLifeline = {
	id: 'local-lifeline',
	version: 1,
	titleKey: 'scenarioDefinitions.localLifeline.title',
	summaryKey: 'scenarioDefinitions.localLifeline.summary',
	briefingKey: 'scenarioDefinitions.localLifeline.briefing',
	strategyHintKey: 'scenarioDefinitions.localLifeline.strategyHint',
	officialSeed: 280_003,
	dayLimit: 21,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'convenience',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [
			{
				ref: 'pump',
				typeId: 'water-pump',
				cityId: 'industry-city',
				tileId: 'industry-city-3-19'
			},
			{
				ref: 'warehouse',
				typeId: 'warehouse',
				cityId: 'industry-city',
				tileId: 'industry-city-26-20'
			}
		],
		rails: [...FIRST_LOCAL_CORRIDOR, ...SECOND_LOCAL_CORRIDOR].map(([x, y]) => ({
			cityId: 'industry-city' as const,
			x,
			y,
			level: 5
		})),
		overrides: {
			cash: 12_000,
			// The local-production reference trace must be able to accept its
			// supplier-credit decision. With the debt-service model in place,
			// an $8k founding balance exhausts that decision's assessed credit;
			// preserve the approved trace without changing loan terms or grace.
			debt: 0,
			storeCap: 1,
			stores: [
				{
					storeRef: 'founding-store',
					targetLevel: 1,
					products: [
						{
							productId: 'bottled-water',
							stock: 10,
							reorderThreshold: 25,
							targetStock: 50,
							sellingPrice: 6
						}
					]
				}
			]
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city'],
		archetypeIds: ['convenience'],
		// Founding breadth 2 materializes snacks alongside bottled water.
		productIds: ['bottled-water', 'snacks'],
		materialIds: ['water', 'bottled-water'],
		buildingTypeIds: ['water-pump', 'water-bottler', 'warehouse'],
		retailPlacements: [],
		industrialPlacements: [
			{
				cityId: 'industry-city',
				tileId: 'industry-city-26-8',
				buildingTypeId: 'water-bottler'
			}
		]
	},
	allowedCommands: [
		'advanceDay',
		'resolveDecision',
		'updatePolicy',
		'selectWorldCity',
		'hireStaff',
		'assignStaff',
		'unassignStaff',
		'promoteStaff',
		'updateStoreSellingPrice',
		'buildIndustrialBuilding'
	],
	modifiers: [],
	requiredObjectives: [
		{
			id: 'local-units',
			labelKey: 'scenarioDefinitions.localLifeline.objectives.localUnits',
			query: { metric: 'retail-local-units', productIds: ['bottled-water'] },
			comparator: 'gte',
			target: 40,
			window: { kind: 'run-to-date' }
		},
		{
			id: 'local-share',
			labelKey: 'scenarioDefinitions.localLifeline.objectives.localShare',
			query: { metric: 'retail-local-share', productIds: ['bottled-water'] },
			comparator: 'gte',
			target: 0.5,
			window: { kind: 'run-to-date' }
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.localLifeline.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	// HPA-679 retune: at 10 units per rail level the reference completes on
	// day 8 (the earliest achievable finish — restock cadence makes day 15 the
	// only other attainable completion) and maxed every band, so scoring no
	// longer separated good runs from great ones. The share band now runs to
	// a fully-local 1.0 (the reference's actual) and the days band to the
	// day-8 pace's 13 remaining days: a day-15 finish earns ~69 of 150 speed
	// points and lands silver even when clean (≈802 measured), while leaky or
	// marginal passes fall to bronze (≈684 / ≈625) and no-action still fails
	// at the 500 base.
	scoreComponents: [
		{
			kind: 'metric',
			query: { metric: 'retail-local-share', productIds: ['bottled-water'] },
			window: { kind: 'run-to-date' },
			zeroBonusAt: 0.5,
			fullBonusAt: 1,
			points: 200
		},
		{
			kind: 'metric',
			query: { metric: 'retail-imported-units', productIds: ['bottled-water'] },
			window: { kind: 'run-to-date' },
			zeroBonusAt: 80,
			fullBonusAt: 0,
			points: 150
		},
		{ kind: 'remaining-days', zeroBonusAt: 0, fullBonusAt: 13, points: 150 }
	],
	medalThresholds: { silver: 750, gold: 900 }
} as const satisfies ScenarioDefinition;

const debtTurnaround = {
	id: 'debt-turnaround',
	version: 1,
	titleKey: 'scenarioDefinitions.debtTurnaround.title',
	summaryKey: 'scenarioDefinitions.debtTurnaround.summary',
	briefingKey: 'scenarioDefinitions.debtTurnaround.briefing',
	strategyHintKey: 'scenarioDefinitions.debtTurnaround.strategyHint',
	officialSeed: 280_004,
	dayLimit: 28,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'electronics',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [],
		rails: [],
		overrides: {
			cash: 9_000,
			// Substantial founding principal on the standard 84-day term: weekly
			// installments land on days 9/16/23 inside the 28-day limit, so treading
			// water never reaches the required paydown.
			debt: 24_000,
			storeCap: 1,
			stores: [
				{
					storeRef: 'founding-store',
					targetLevel: 4,
					products: [
						{
							productId: 'games',
							stock: 50,
							reorderThreshold: 20,
							targetStock: 70,
							sellingPrice: 48
						},
						{
							productId: 'accessories',
							stock: 60,
							reorderThreshold: 20,
							targetStock: 80,
							sellingPrice: 24
						}
					]
				}
			]
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city'],
		archetypeIds: ['electronics'],
		// Target level 4 unlocks a third category under the breadth-2 curve.
		productIds: ['games', 'accessories', 'devices'],
		materialIds: [],
		buildingTypeIds: [],
		retailPlacements: [],
		industrialPlacements: []
	},
	allowedCommands: [
		...STANDARD_RETAIL_COMMANDS,
		'borrow',
		'repayLoan',
		'payOffLoan',
		'refinanceLoan'
	],
	modifiers: [],
	requiredObjectives: [
		{
			id: 'debt-below-threshold',
			labelKey: 'scenarioDefinitions.debtTurnaround.objectives.debtBelowThreshold',
			query: { metric: 'total-debt' },
			comparator: 'lt',
			target: 8_000,
			window: { kind: 'current' }
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.debtTurnaround.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		},
		{
			id: 'missed-installment',
			labelKey: 'scenarioDefinitions.debtTurnaround.failures.missedInstallment',
			query: { metric: 'missed-loan-payments' },
			comparator: 'gt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	scoreComponents: [
		{
			kind: 'metric',
			query: { metric: 'total-debt' },
			window: { kind: 'current' },
			zeroBonusAt: 16_000,
			fullBonusAt: 4_000,
			points: 300
		},
		{ kind: 'remaining-days', zeroBonusAt: 0, fullBonusAt: 15, points: 200 }
	],
	medalThresholds: { silver: 700, gold: 850 }
} as const satisfies ScenarioDefinition;

const freshMarket = {
	id: 'fresh-market',
	version: 1,
	titleKey: 'scenarioDefinitions.freshMarket.title',
	summaryKey: 'scenarioDefinitions.freshMarket.summary',
	briefingKey: 'scenarioDefinitions.freshMarket.briefing',
	strategyHintKey: 'scenarioDefinitions.freshMarket.strategyHint',
	officialSeed: 280_005,
	dayLimit: 15,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'grocery',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [],
		rails: [],
		overrides: {
			cash: 12_000,
			debt: 0,
			storeCap: 1,
			stores: [
				{
					storeRef: 'founding-store',
					targetLevel: 1,
					products: [
						{
							// Nonzero opening produce lot; scenario setup dates it at
							// game.day so the 10-day shelf life expires on day 11 —
							// inside the 14-report trailing window — whenever any of
							// it goes unsold. Oversized on purpose: the no-action
							// trace lets a real slice of it spoil while weekly
							// replenishment (topping up to targetStock on days 7 and
							// 14) never triggers under it.
							productId: 'produce',
							stock: 1_000,
							reorderThreshold: 25,
							targetStock: 90,
							sellingPrice: 6
						},
						{
							// The scenario authors its full opening shelf so sandbox
							// default sizing cannot change the produce-focused contract.
							productId: 'pantry',
							stock: 154,
							reorderThreshold: 55,
							targetStock: 198,
							sellingPrice: 9
						}
					]
				}
			]
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city'],
		archetypeIds: ['grocery'],
		// Founding breadth 2 materializes pantry alongside produce.
		productIds: ['produce', 'pantry'],
		materialIds: [],
		buildingTypeIds: [],
		retailPlacements: [],
		industrialPlacements: []
	},
	allowedCommands: [...STANDARD_RETAIL_COMMANDS],
	modifiers: [],
	requiredObjectives: [
		{
			id: 'produce-sold',
			labelKey: 'scenarioDefinitions.freshMarket.objectives.produceSold',
			query: { metric: 'units-sold', productIds: ['produce'] },
			comparator: 'gte',
			target: 1300,
			window: { kind: 'trailing-reports', count: 14 },
			requiresCompleteWindow: true
		},
		{
			id: 'produce-waste-share',
			labelKey: 'scenarioDefinitions.freshMarket.objectives.produceWasteShare',
			query: { metric: 'product-waste-share', productIds: ['produce'] },
			comparator: 'lte',
			target: 0.03,
			window: { kind: 'trailing-reports', count: 14 },
			requiresCompleteWindow: true
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.freshMarket.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	scoreComponents: [
		{
			kind: 'metric',
			query: { metric: 'product-waste-share', productIds: ['produce'] },
			window: { kind: 'run-to-date' },
			zeroBonusAt: 0.25,
			fullBonusAt: 0.02,
			points: 300
		},
		{
			kind: 'metric',
			query: { metric: 'units-sold', productIds: ['produce'] },
			window: { kind: 'run-to-date' },
			zeroBonusAt: 600,
			fullBonusAt: 1_000,
			points: 200
		}
	],
	medalThresholds: { silver: 700, gold: 850 }
} as const satisfies ScenarioDefinition;

const rivalNextDoor = {
	id: 'rival-next-door',
	version: 1,
	titleKey: 'scenarioDefinitions.rivalNextDoor.title',
	summaryKey: 'scenarioDefinitions.rivalNextDoor.summary',
	briefingKey: 'scenarioDefinitions.rivalNextDoor.briefing',
	strategyHintKey: 'scenarioDefinitions.rivalNextDoor.strategyHint',
	officialSeed: 280_006,
	dayLimit: 21,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'grocery',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [],
		rails: [],
		overrides: {
			cash: 12_000,
			debt: 0,
			storeCap: 1,
			competitorCityIds: ['harbor-city'],
			stores: [
				{
					storeRef: 'founding-store',
					targetLevel: 1,
					products: [
						{
							// Opening stock bridges the first week, including the early
							// reputation ramp, until the day-7 replenishment tops up
							// toward the authored targets.
							productId: 'produce',
							stock: 320,
							reorderThreshold: 25,
							targetStock: 90,
							sellingPrice: 6
						}
					]
				}
			]
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city'],
		archetypeIds: ['grocery'],
		// Founding breadth 2 materializes pantry alongside produce.
		productIds: ['produce', 'pantry'],
		materialIds: [],
		buildingTypeIds: [],
		retailPlacements: [],
		industrialPlacements: []
	},
	allowedCommands: [...STANDARD_RETAIL_COMMANDS],
	modifiers: [],
	requiredObjectives: [
		{
			id: 'market-share-floor',
			labelKey: 'scenarioDefinitions.rivalNextDoor.objectives.marketShareFloor',
			query: { metric: 'player-market-share', productIds: ['produce'] },
			comparator: 'gte',
			target: 0.51,
			window: { kind: 'trailing-reports', count: 14 },
			requiresCompleteWindow: true
		},
		{
			id: 'positive-operating-performance',
			labelKey: 'scenarioDefinitions.rivalNextDoor.objectives.positiveOperatingPerformance',
			query: { metric: 'cumulative-net-income' },
			comparator: 'gt',
			target: 0,
			window: { kind: 'run-to-date' }
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.rivalNextDoor.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	scoreComponents: [
		{
			kind: 'metric',
			query: { metric: 'player-market-share', productIds: ['produce'] },
			window: { kind: 'trailing-reports', count: 14 },
			zeroBonusAt: 0.45,
			fullBonusAt: 0.545,
			points: 300
		},
		{ kind: 'remaining-days', zeroBonusAt: 0, fullBonusAt: 4, points: 200 }
	],
	medalThresholds: { silver: 700, gold: 850 }
} as const satisfies ScenarioDefinition;

/** Level-5 rail corridor linking the origin water pump to its warehouse. */
const TWO_CITY_SUPPLY_CORRIDOR = [
	[4, 18],
	[4, 17],
	[4, 16],
	[4, 15],
	[4, 14],
	[4, 13],
	[4, 12],
	[5, 12],
	[6, 12],
	[7, 12],
	[8, 12],
	[9, 12],
	[10, 12],
	[11, 12],
	[12, 12],
	[13, 12],
	[14, 12],
	[15, 12],
	[16, 12],
	[17, 12],
	[18, 12],
	[19, 12],
	[20, 12],
	[21, 12],
	[22, 12],
	[23, 12],
	[24, 12],
	[25, 12],
	[26, 12],
	[26, 11],
	[26, 10],
	[26, 9],
	[26, 8]
] as const;

const twoCitySupplyRun = {
	id: 'two-city-supply-run',
	version: 1,
	titleKey: 'scenarioDefinitions.twoCitySupplyRun.title',
	summaryKey: 'scenarioDefinitions.twoCitySupplyRun.summary',
	briefingKey: 'scenarioDefinitions.twoCitySupplyRun.briefing',
	strategyHintKey: 'scenarioDefinitions.twoCitySupplyRun.strategyHint',
	officialSeed: 280_007,
	dayLimit: 21,
	start: {
		foundingStore: {
			ref: 'founding-store',
			archetypeId: 'convenience',
			cityId: 'harbor-city',
			tileId: 'harbor-city-29-35'
		},
		industrialBuildings: [
			{
				ref: 'origin-producer',
				typeId: 'water-pump',
				cityId: 'industry-city',
				tileId: 'industry-city-3-19'
			},
			{
				ref: 'origin-warehouse',
				typeId: 'warehouse',
				cityId: 'industry-city',
				tileId: 'industry-city-26-6'
			},
			{
				ref: 'destination-warehouse',
				typeId: 'warehouse',
				cityId: 'breadbasket-basin',
				tileId: 'breadbasket-basin-29-6'
			}
		],
		rails: TWO_CITY_SUPPLY_CORRIDOR.map(([x, y]) => ({
			cityId: 'industry-city' as const,
			x,
			y,
			level: 5
		})),
		overrides: {
			cash: 12_000,
			debt: 0,
			storeCap: 1,
			cityInventoryMaterials: [
				// Seeded warehouse stock is the bulk of the deliverable water; it
				// fills the warehouse to capacity, so the pump's rail corridor
				// only refills it once a route draws the stock down.
				{ cityId: 'industry-city', materials: { water: 200 } },
				{ cityId: 'breadbasket-basin', materials: {} }
			],
			retailSupplyAssignments: [{ retailCityId: 'harbor-city', supplyCityId: 'industry-city' }],
			world: {
				revealedCityIds: ['harbor-city', 'industry-city', 'breadbasket-basin'],
				openedCityIds: ['harbor-city', 'industry-city', 'breadbasket-basin'],
				activeRetailCityId: 'harbor-city',
				activeIndustryCityId: 'industry-city'
			}
		}
	},
	content: {
		cityIds: ['harbor-city', 'industry-city', 'breadbasket-basin'],
		archetypeIds: ['convenience'],
		// Founding breadth 2 materializes snacks alongside bottled water.
		productIds: ['bottled-water', 'snacks'],
		materialIds: ['water'],
		buildingTypeIds: ['water-pump', 'warehouse'],
		retailPlacements: [],
		industrialPlacements: []
	},
	allowedCommands: [
		...STANDARD_RETAIL_COMMANDS,
		'createRecurringRoute',
		'updateRecurringRoute',
		'pauseRecurringRoute',
		'resumeRecurringRoute'
	],
	modifiers: [],
	requiredObjectives: [
		{
			id: 'deliver-water-units',
			labelKey: 'scenarioDefinitions.twoCitySupplyRun.objectives.deliverWaterUnits',
			query: {
				metric: 'delivered-transfer-units',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water'
			},
			comparator: 'gte',
			target: 150,
			window: { kind: 'run-to-date' }
		}
	],
	optionalObjectives: [],
	failures: [
		{
			id: 'negative-cash',
			labelKey: 'scenarioDefinitions.twoCitySupplyRun.failures.negativeCash',
			query: { metric: 'cash' },
			comparator: 'lt',
			target: 0,
			window: { kind: 'current' }
		}
	],
	scoreComponents: [
		{
			kind: 'metric',
			query: {
				metric: 'delivered-transfer-units',
				destinationCityId: 'breadbasket-basin',
				materialId: 'water'
			},
			window: { kind: 'run-to-date' },
			zeroBonusAt: 150,
			fullBonusAt: 200,
			points: 300
		},
		{ kind: 'remaining-days', zeroBonusAt: 0, fullBonusAt: 20, points: 200 }
	],
	medalThresholds: { silver: 700, gold: 850 }
} as const satisfies ScenarioDefinition;

function deepFreeze<T>(value: T): T {
	if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
	Object.freeze(value);
	for (const nested of Object.values(value)) deepFreeze(nested);
	return value;
}

/**
 * Complete immutable definition registry keyed by `${scenarioId}@${version}`.
 * Old definitions remain resolvable here so active runs, best results, and
 * share codes that reference a prior version stay supported after a new
 * version is published. The catalog UI never lists from this map directly —
 * it derives the current-version list from {@link CURRENT_VERSION_BY_SCENARIO}.
 */
const ALL_DEFINITIONS: readonly ScenarioDefinition[] = deepFreeze([
	firstProfit,
	importSqueeze,
	localLifeline,
	debtTurnaround,
	freshMarket,
	rivalNextDoor,
	twoCitySupplyRun
]);

function buildDefinitionByKey(
	definitions: readonly ScenarioDefinition[]
): ReadonlyMap<ScenarioDefinitionKey, ScenarioDefinition> {
	const map = new Map<ScenarioDefinitionKey, ScenarioDefinition>();
	for (const definition of definitions) {
		const key: ScenarioDefinitionKey = `${definition.id}@${definition.version}`;
		if (map.has(key)) {
			throw new Error(`Duplicate scenario definition key: ${key}`);
		}
		map.set(key, definition);
	}
	return map;
}

function buildCurrentVersionByScenario(
	definitions: readonly ScenarioDefinition[]
): Readonly<Record<ScenarioId, number>> {
	const latest = new Map<ScenarioId, number>();
	for (const definition of definitions) {
		const existing = latest.get(definition.id);
		if (existing === undefined || definition.version > existing) {
			latest.set(definition.id, definition.version);
		}
	}
	const record = {} as Record<ScenarioId, number>;
	for (const [id, version] of latest) record[id] = version;
	return deepFreeze(record);
}

/**
 * The complete definition registry. Use this to resolve active runs, best
 * results, and share codes that may reference any published version.
 */
const DEFINITIONS_BY_KEY: ReadonlyMap<ScenarioDefinitionKey, ScenarioDefinition> =
	buildDefinitionByKey(ALL_DEFINITIONS);

/**
 * The current version per scenario ID. The catalog presents only these
 * versions; {@link listCurrentScenarioDefinitions} and
 * {@link currentScenarioDefinition} derive from this map so publishing a new
 * version updates the catalog without affecting historical-version
 * resolution from {@link DEFINITIONS_BY_KEY}.
 */
const CURRENT_VERSION_BY_SCENARIO: Readonly<Record<ScenarioId, number>> =
	buildCurrentVersionByScenario(ALL_DEFINITIONS);

/**
 * The current-version catalog: one definition per scenario ID, in the
 * canonical registry order. Retained as a public export for tests and
 * callers that need the current-version list as a single array.
 */
export const SCENARIO_CATALOG: readonly ScenarioDefinition[] = deepFreeze(
	ALL_DEFINITIONS.filter(
		(definition) => CURRENT_VERSION_BY_SCENARIO[definition.id] === definition.version
	)
);

export interface ScenarioCatalogEntry {
	definition: ScenarioDefinition;
	available: boolean;
	diagnostics: ScenarioDiagnostic[];
}

export function compileScenarioCatalogEntries(
	definitions: readonly ScenarioDefinition[]
): readonly ScenarioCatalogEntry[] {
	return definitions.map((definition) => {
		const diagnostics = validateScenarioDefinition(definition);
		return {
			definition,
			available: diagnostics.length === 0,
			diagnostics
		};
	});
}

const CATALOG_ENTRIES = deepFreeze(compileScenarioCatalogEntries(SCENARIO_CATALOG));

export function listScenarioCatalogEntries(): readonly ScenarioCatalogEntry[] {
	return CATALOG_ENTRIES;
}

export function listCurrentScenarioDefinitions(): readonly ScenarioDefinition[] {
	return SCENARIO_CATALOG;
}

export function resolveScenarioDefinition(
	ref: ScenarioDefinitionRef
): ScenarioDefinition | undefined {
	const key: ScenarioDefinitionKey = `${ref.scenarioId}@${ref.version}`;
	return DEFINITIONS_BY_KEY.get(key);
}

export function currentScenarioDefinition(scenarioId: ScenarioId): ScenarioDefinition | undefined {
	const version = CURRENT_VERSION_BY_SCENARIO[scenarioId];
	if (version === undefined) return undefined;
	const key: ScenarioDefinitionKey = `${scenarioId}@${version}`;
	return DEFINITIONS_BY_KEY.get(key);
}
