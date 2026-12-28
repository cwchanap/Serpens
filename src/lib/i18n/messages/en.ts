import type { GameDestinationId, GameTabId } from '$lib/game/navigation';
import type { RouteOperationalCondition } from '$lib/game/logisticsReadModels';
import type { IndustrialBuildingTypeId, IndustryResourceId, MaterialId } from '$lib/game/types';

export const en = {
	app: {
		title: 'Serpens'
	},
	topBar: {
		statusBar: 'Status bar',
		day: 'Day {day}',
		cash: 'Cash',
		alerts: 'Alerts',
		noAlerts: 'No alerts',
		alertCount: {
			one: '{count} alert',
			other: '{count} alerts'
		},
		alertsList: 'Alerts list'
	},
	frame: {
		bar: {
			label: 'Main bar',
			build: 'Build',
			stores: 'Stores',
			staff: 'Staff',
			supply: 'Supply',
			money: 'Money',
			badgeLabel: '{label} ({alerts})'
		},
		goals: {
			complete: 'Company goals complete'
		},
		cash: {
			change: 'Last report change: {change}'
		},
		alerts: {
			groupLabel: '{message} ({count})',
			moreLabel: 'Show {count} hidden alerts',
			hiddenList: 'Hidden alerts',
			effectsLabel: 'Active effects: {count}',
			back: 'Back',
			daysLeft: {
				one: '{label} ({count} day left)',
				other: '{label} ({count} days left)'
			}
		},
		time: {
			label: 'Time controls',
			nextDelivery: 'Next delivery: day {day}'
		}
	},
	gameMenu: {
		menu: 'Menu',
		mapView: 'Map view',
		language: 'Language',
		saves: 'Saves',
		views: {
			retail: 'Retail',
			industry: 'Industry',
			world: 'World'
		}
	},
	controlDesk: {
		group: 'Control desk',
		build: 'Build',
		management: 'Management',
		shortcuts: 'Shortcuts',
		pause: 'Pause',
		resume: 'Resume',
		simulationSpeed: 'Simulation speed',
		advanceDay: 'Advance day',
		timeLockedHint: 'Found a store to start time.',
		saveReadPendingHint: 'Checking saved data before founding…',
		saveReadFailedHint:
			'Saved data must be read before founding. Retry the read, or resume a found save from Saves.',
		retrySaveRead: 'Retry save read'
	},
	audioSettings: {
		group: 'Audio settings',
		title: 'Audio',
		bgm: 'BGM',
		music: 'Music',
		musicVolume: 'Music volume',
		sfx: 'SFX',
		effects: 'Effects',
		effectsVolume: 'Effects volume'
	},
	buildMenu: {
		dialog: 'Build menu',
		close: 'Close build menu',
		unavailable: 'Unavailable',
		cityEyebrow: {
			retail: 'Retail city',
			industry: 'Industry city'
		},
		title: {
			retail: 'Build Retail',
			industry: 'Build Industry'
		},
		retail: {
			buildArchetype: 'Build {name}',
			setupRevenue: 'Setup {setup} | Operating cost {rent}/day | Staffed revenue {revenue}/day',
			rangeFormat: '{min}–{max}',
			validTiles: {
				one: '{count} valid tile',
				other: '{count} valid tiles'
			},
			noOptions: 'No retail buildings available'
		},
		industry: {
			filter: {
				chain: 'Chain',
				allShort: 'All',
				allProducts: 'Filter: All products',
				selected: 'Filter: {name}',
				clear: 'Clear product filter',
				dialog: 'Product chain filter',
				title: 'Product filter',
				close: 'Close product chain filter',
				search: 'Search products',
				allProductsLabel: 'All products',
				allBuildings: 'All industrial buildings',
				chainBuildings: {
					one: '{count} chain building',
					other: '{count} chain buildings'
				},
				noChain: 'No industry chain yet',
				noMatches: 'No matching products'
			},
			supplyAdvisor: 'Supply Advisor — what should I build?',
			buildType: 'Build {name}',
			starter: 'Starter',
			costOperating: 'Cost {cost} | Operating {operating}/day',
			recipe: 'Recipe',
			moreProducers: '{producer} +{count}',
			needsProducer: 'Needs {producer}',
			needsResource: 'Needs a {resource} resource tile',
			railHint:
				'Materials move only over rail: link each producer to the next building or a Warehouse.',
			noOptions: 'No industrial buildings available'
		}
	},
	tileInspector: {
		onShift: 'On shift',
		details: 'Details',
		ariaLabel: 'Tile inspector',
		close: 'Close tile inspector',
		selectTile: 'Select a city tile',
		tileHeading: 'Tile {x}, {y}',
		storeVitals: 'Store vitals',
		revenuePerDay: 'Revenue/day',
		storeResult: {
			label: 'Store operating result',
			day: 'Day {day}',
			scopeSummary: 'What this result includes',
			scopeIncluded:
				"Uses this store report's gross margin, store operating costs, and inventory loss only.",
			scopeExcluded:
				'External imports and shared payroll, production, logistics, and financing are outside this store result.'
		},
		stockHealth: 'Stock health',
		staffMorale: 'Staff morale',
		level: 'Level {level} / {max}',
		upgradeCard: {
			heading: 'Store upgrade',
			levelTransition: 'Level {from} → {to}',
			cost: 'Cost {cost}',
			revenueMultiplier: 'Revenue ×{before} → ×{after}',
			unlocksProduct: 'Unlocks {product}',
			staffCapacity: 'Staff capacity {before} → {after}',
			staffing:
				'Staffing {beforeManagers} manager + {beforeGeneral} general → {afterManagers} manager + {afterGeneral} general',
			nextMilestone: 'Next milestone: {product} at Level {level}'
		},
		upgrade: 'Upgrade — {cost}',
		maxLevel: 'Max level',
		notEnoughCash: 'Not enough cash.',
		upgradeStatus: {
			success: 'Upgrade complete.',
			reviewStockSupply: 'Review {product} stock & supply',
			unchanged: 'Level is already up to date.',
			notApplied: 'Upgrade was not applied.'
		},
		openDetails: 'Open Details ▸',
		tileStats: 'Tile stats',
		demand: 'Demand',
		rent: 'Rent',
		footTraffic: 'Foot traffic',
		customerFit: 'Customer fit'
	},
	industryTileInspector: {
		demolish: 'Demolish building',
		confirmDemolish:
			'Demolish this building? Its buffer inventory will be discarded. There is no refund. Shared inventory and rails will remain.',
		utilization: 'Capacity use · last production',
		recentOutput: 'Output · last production',
		baseUpkeep: 'Base daily upkeep',
		cityShipping: 'City shipping',
		routeCount: '{count} routes',
		addRoute: 'Add route',
		routeNeedsCity: 'Open another industrial city to add a route',

		ariaLabel: 'Industry tile inspector',
		close: 'Close industry tile inspector',
		emptyTitle: 'Industry tile',
		noTileSelected: 'No tile selected',
		eyebrow: 'Industry tile',
		heading: 'Industry Tile {x}, {y}',
		statsAria: 'Industry tile stats',
		unknown: 'Unknown',
		none: 'None',
		terrain: 'Terrain',
		resource: 'Resource',
		coordinates: 'Coordinates',
		access: 'Access',
		locked: 'Locked',
		open: 'Open',
		detailsAria: 'Industrial building details',
		statusLabel: 'Status',
		producedTotal: 'Produced total',
		importedInputs: 'Imported inputs',
		blockedDays: 'Blocked days',
		level: 'Level {level} / {max}',
		output: '{multiplier}× output',
		upgrade: 'Upgrade — {cost}',
		maxLevel: 'Max level',
		notEnoughCash: 'Not enough cash.',
		lastProduction: 'Last production',
		noOutputYet: 'No output yet',
		buffer: 'Buffer',
		noBufferMaterials: 'No materials buffered',
		warehouseBuilding: 'Warehouse building',
		cityInventorySummary: '{cityName} city inventory',
		currentCityInventory: 'Current city inventory (after the latest replenishment)',
		cityInventoryMaterials: 'City inventory materials',
		cityInventoryZeroCapacity: 'City inventory has zero capacity.',
		cityInventoryEmpty: 'City inventory is empty.',
		cityInventoryOverflow: 'City inventory overflow: {units} units.',
		capacity: 'Capacity',
		used: 'Used',
		overflowUnits: 'Overflow units',
		overflowCost: 'Overflow cost',
		linkIssue: {
			noWarehouse: 'No warehouse in this city: output has nowhere to go until you build one.',
			railDisconnected: 'Not linked by rail: output cannot reach a warehouse or the next building.',
			buildWarehouse: 'Build warehouse',
			buildRail: 'Build rail from here'
		},
		unknownBuildingType: 'Unknown building type',
		status: {
			idle: 'Idle',
			produced: 'Produced',
			'imported-inputs': 'Imported inputs',
			stalled: 'Stalled (buffer full)',
			blocked: 'Blocked'
		}
	},
	railBuild: {
		toolbar: 'Build rail',
		pickOrigin: 'Select the first building',
		pickDestination: 'Select waypoints, then the destination building',
		confirm: '{cells} new cells · {cost}'
	},
	railSegmentInspector: {
		eyebrow: 'Rail',
		title: 'Rail segment',
		cells: 'Cells',
		level: 'Level',
		capacity: 'Capacity per day',
		utilization: 'Utilization yesterday',
		upgrade: 'Upgrade ({cost})',
		demolish: 'Demolish (+{refund})',
		pickSegment: 'Junction — pick a segment',
		atMaxLevel: 'At max level',
		notEnoughCash: 'Not enough cash.',
		cannotDemolish: 'All cells are shared junctions — nothing to remove.'
	},
	logisticsRouteInspector: {
		ariaLabel: 'Logistics route inspector',
		close: 'Close logistics route inspector',
		eyebrow: 'Logistics route',
		summary: 'Route summary',
		endpoints: 'Endpoints',
		material: 'Material',
		state: 'State',
		condition: 'Condition',
		schedule: 'Schedule',
		frequency: 'Frequency',
		leadTime: 'Lead time',
		nextDispatch: 'Next dispatch',
		capacity: 'Capacity per dispatch',
		transportCostPerUnit: 'Transport cost per unit',
		everyDays: 'Every {days} days',
		days: '{days} days',
		day: 'Day {day}',
		latestAttempt: 'Latest dispatch attempt',
		noLatestAttempt: 'No dispatch attempt recorded yet.',
		destinationNeed: 'Destination need',
		attemptCapacity: 'Attempt capacity',
		dispatchedQuantity: 'Dispatched quantity',
		unusedCapacity: 'Unused capacity',
		unmetDestinationNeed: 'Unmet destination need',
		attemptTransportCost: 'Attempt transport cost',
		operationalTotals: 'Operational totals',
		utilization: 'Historical utilization',
		utilizationNote: 'Relative to effective capacity.',
		delivered: 'Delivered',
		inTransit: 'In transit',
		transportCost: 'Transport cost',
		manageRoute: 'Manage route',
		effectiveCapacity: 'Effective capacity per dispatch',
		daysChanged: '{from} days → {to} days',
		currencyRange: '{from} → {to}',
		dispatchSuspension: 'Event suspension',
		dispatchSuspended: 'Suspended by event',
		modifierImpactsTitle: 'Event impacts on this dispatch'
	},
	worldMap: {
		revenuePerDay: '{revenue}/d',
		stockHeld: '{stock} held',
		resources: 'Resources',
		buildings: 'Buildings',
		peakDemand: 'Peak demand',
		storeCapacity: 'Store slots',
		specialties: 'Specialties',
		ariaLabel: 'World map',
		cities: 'Cities',
		routes: 'Logistics routes',
		routesShort: 'Routes',
		routeSummary: '{origin} to {destination} · {material} · {state} · {condition}',
		cityDetails: 'City details',
		closeCityDetails: 'Close city details',
		cityEyebrow: {
			retail: 'Retail city',
			industry: 'Industrial city'
		},
		selectionPending: 'Finishing the current challenge action before changing cities.',
		selectionUnavailable: 'Changing cities is unavailable in this challenge.',
		openForCash: 'Open for {cash} cash',
		latestDeliveryTitle: 'Latest industry-to-industry transfer',
		latestDeliveryRow:
			'Arrived day {day} · {quantity} units of {material} · {origin} → {destination}'
	},
	savePanel: {
		dismiss: 'Dismiss saves',
		dialog: 'Saves',
		eyebrow: 'Game data',
		title: 'Saves',
		close: 'Close',
		autoSection: 'Auto-save',
		autoSave: 'Auto-save',
		autoChip: 'AUTO',
		noAutoSave: 'No auto-save yet.',
		resume: 'Resume',
		createSection: 'Create save slot',
		newSlot: 'New slot',
		slotName: 'Slot name',
		saveSlot: 'Save slot',
		manualSection: 'Manual save slots',
		manualSlots: 'Manual slots',
		load: 'Load',
		overwrite: 'Overwrite',
		delete: 'Delete',
		noManualSlots: 'No manual slots yet.',
		droppedRecords: {
			one: '{count} stored save record could not be read and was skipped.',
			other: '{count} stored save records could not be read and were skipped.'
		},
		storeCount: {
			one: '{count} store',
			other: '{count} stores'
		},
		autoSlotDetails: 'Day {day} · {storeCount} · {updatedAt}',
		manualSlotDetails: 'Day {day} · {city} · {storeCount} · {updatedAt}',
		newGameSection: 'New game',
		newGameHint:
			'Clears the current game and returns to founding. Your auto-save stays until the next store is founded.',
		newGame: 'New game',
		confirmNewGame: 'Confirm new game',
		cancelNewGame: 'Cancel'
	},
	decisionQueue: {
		title: 'Decision Queue',
		empty: 'No urgent decisions today.',
		expiresDay: 'Expires day {day}',
		kind: {
			event: 'Catalog event',
			system: 'System notice'
		},
		eventProvenance: 'Source event: {eventTitle} · {eventId} · Instance {instanceId}'
	},
	activeModifiers: {
		title: 'Active modifiers',
		empty: 'No active modifiers.',
		remainingDays: {
			one: '{days} day remaining',
			other: '{days} days remaining'
		}
	},
	policyPanel: {
		compactValues: {
			pricing: { discount: 'Low', competitive: 'Match', standard: 'Par', premium: 'High' },
			inventory: { lean: 'Lean', balanced: 'Par', generous: 'Deep' },
			staffing: { minimal: 'Tight', efficient: 'Full', service: 'Care' },
			marketing: { none: 'None', awareness: 'Brand', promotions: 'Promo', loyalty: 'Loyal' },
			service: { speed: 'Speed', balanced: 'Par', highTouch: 'Care' }
		},
		title: 'Policies',
		scopeLabel: 'Policy scope',
		targetLabel: 'Policy target',
		scopes: {
			company: 'Company',
			city: 'City',
			store: 'Store'
		},
		selectedScope: '{scope}: {target}',
		parent: 'Parent: {value}',
		provenance: {
			company: 'Company policy',
			city: 'City override',
			store: 'Store override',
			explicit: 'Explicit override ({source})',
			inherited: 'Inherited from {source}'
		},
		inheritField: 'Inherit {field}',
		resetScope: 'Reset scope'
	},
	reportsPanel: {
		dayRange: 'Days {start}–{end}',
		perDay: '/d',
		shortDays: '{days}d',
		byStore: 'By store',
		byProduct: 'By product',
		chart: { title: 'Revenue vs cost', cost: 'Cost', window: 'Report window' },
		title: 'Reports',
		modifierImpacts: {
			title: 'Latest-day modifier impacts',
			source: 'Source: {source}',
			affectedIds: 'Affected IDs: {ids}',
			multiplier: 'Multiplier: ×{multiplier}',
			resolvedMultiplier: 'Effective aggregate multiplier: ×{multiplier}',
			baselineCost: 'Baseline cost: {cost}',
			actualCost: 'Actual rounded cost: {cost}',
			applications: 'Applications: {count}'
		},
		modifierLifecycle: {
			title: 'Latest-day modifier lifecycle',
			source: 'Source: {source}',
			status: {
				activated: 'Status: Activated',
				replaced: 'Status: Replaced',
				expired: 'Status: Expired'
			},
			replacedBy: 'Replaced by: {modifierId}'
		},
		metrics: {
			margin: 'Margin',
			customers: 'Customers',
			spoilage: 'Spoilage',
			latestDailyResult: 'Latest daily result',
			operatingIncome: 'Operating income',
			operatingCashFlow: 'Operating cash flow',
			financingCashFlow: 'Financing cash flow',
			netCashChange: 'Net cash change',
			revenue: 'Revenue',
			cashAfter: 'Cash after',
			principalBorrowed: 'Principal borrowed',
			principalRepaid: 'Principal repaid',
			interestPaid: 'Interest paid',
			interestAccrued: 'Interest accrued',
			interestCapitalized: 'Interest capitalized',
			refinancedPrincipal: 'Refinanced principal',
			endingPrincipal: 'Ending principal',
			payroll: 'Payroll',
			imports: 'External imports',
			inventoryLoss: 'Inventory loss expense',
			productionImports: 'Production external imports',
			warehouseOverflow: 'City inventory overflow',
			railShipments: 'Rail shipments',
			sevenDayNet: '7-day net',
			thirtyDayNet: '30-day net',
			sevenDayOperatingCashFlow: '7-day operating cash flow',
			thirtyDayOperatingCashFlow: '30-day operating cash flow'
		},
		productPressure: {
			title: 'Product pressure evidence',
			empty: 'No product pressure evidence recorded.',
			freshness: 'Freshness: {percent}%',
			waste: 'Waste: {units} units ({value})',
			shrink: 'Shrink: {units} units ({value})',
			shrinkSingular: 'Shrink: {units} unit ({value})',
			stockout: 'Stockout lost demand: {units} units',
			obsolescence: 'Obsolescence: {percent} demand',
			markdown: 'Markdown: {amount}',
			basePrice: 'Base price: {price}',
			effectivePrice: 'Effective price: {price}',
			inventoryLoss: 'Inventory loss expense: {amount}'
		},
		brandPerformance: {
			title: 'Brand performance',
			empty: 'No brand performance evidence recorded.',
			unitsSold: 'Units sold: {units}',
			revenue: 'Revenue: {amount}',
			grossMargin: 'Gross margin: {amount}',
			reputationAdjustment: '{storeName} brand reputation response: {adjustment}'
		},
		market: {
			title: 'Market snapshot',
			playerShare: 'Player share: {share}',
			shareDelta: 'Share change: {delta}',
			noPriorShare: 'No prior share',
			strongestRival: 'Strongest rival: {competitorId} · {competitorName}',
			currentProfile: 'Current rival profile: {profile}',
			rivalShare: 'Rival share: {share}',
			rivalAttraction: 'Rival attraction: {attraction} · event multiplier: ×{multiplier}',
			noRival: 'No rival evidence recorded.'
		},
		inventory: {
			productionCloseTitle: 'Production-close inventory (before retail replenishment)',
			reportDay: 'Report day {day}',
			productionCloseUnavailable: 'Production-close city inventory is unavailable.',
			productionCloseEmpty: 'No production-close city inventory records.',
			currentTitle: 'Current city inventory (after the latest replenishment)',
			currentUnavailable: 'Current city inventory is unavailable.',
			currentEmpty: 'No current city inventory records.',
			citySummary: '{cityName}: {used} / {capacity} city inventory used.',
			cityOverflow: 'City inventory overflow: {units} units ({cost}).'
		},
		attribution: {
			title: 'City-attributed movements',
			empty: 'No city-attributed movements are available.',
			unknownCity: 'Unknown city',
			production: 'Production — {cityName}: {units} units',
			productionUnavailable: 'Production attribution unavailable: {units} units',
			consumption: 'Consumption — {cityName}: {units} units',
			consumptionUnavailable: 'Consumption attribution unavailable: {units} units',
			localSupply: 'Local supply — {sourceCityName} → {retailCityName}: {units} units',
			localSupplyUnavailable:
				'Local supply attribution unavailable — {retailCityName}: {units} units',
			externalImports: 'External imports — {retailCityName}: {units} units',
			externalImportsUnavailable: 'External import attribution unavailable: {units} units'
		},
		logistics: {
			title: 'Latest-day logistics',
			arrivalsTitle: 'Arrivals',
			attemptsTitle: 'Route dispatch attempts',
			noArrivals: 'No arrivals recorded for this day.',
			noAttempts: 'No route dispatch attempts recorded for this day.',
			deliveredUnits: 'Delivered units: {units}',
			scheduledTransportCost: 'Scheduled transport cost: {cost}',
			arrival:
				'{transferId} · {originCityName} → {destinationCityName} · {materialName} · {units} units',
			attemptRoute: '{routeId} · {originCityName} → {destinationCityName} · {materialName}',
			destinationNeed: 'Destination need: {units}',
			attemptCapacity: 'Attempt capacity: {units}',
			dispatchedQuantity: 'Dispatched quantity: {units}',
			unusedCapacity: 'Unused capacity: {units}',
			unmetDestinationNeed: 'Unmet destination need: {units}',
			utilization: 'Utilization: {value}',
			transportCost: 'Transport cost: {cost}',
			destinationFull: 'Destination full',
			recoveriesTitle: 'Modifier recoveries'
		},
		dailyWarnings: 'Daily warnings',
		empty: 'No reports yet. Advance the first day to generate results.'
	},
	scorecard: {
		title: 'Scorecard',
		profitScoreHint: 'Rolling 0–100 score of daily operating cash flow, including import spend.',
		lastOperatingCashFlow: 'Day {day} operating cash flow: {amount}'
	},
	managerDelegationPanel: {
		title: 'Manager delegations',
		description: 'Configure bounded playbooks for manager-role staff.',
		empty: 'No manager-role staff available.',
		assignment: 'Physical assignment: {store}',
		unassigned: 'Unassigned',
		enabled: 'Enabled',
		disabled: 'Disabled',
		enabledFor: 'Enable delegation for {name}',
		scope: 'Scope',
		scopeFor: 'Delegation scope for {name}',
		target: 'Target',
		targetFor: 'Delegation target for {name}',
		playbook: 'Playbook',
		playbookFor: 'Playbook for {name}',
		scopes: {
			city: 'City',
			store: 'Store'
		},
		playbooks: {
			'protect-margin': 'Protect Margin',
			'protect-availability': 'Protect Availability',
			'grow-market-share': 'Grow Market Share',
			'stabilize-cash': 'Stabilize Cash',
			'prefer-local-supply': 'Prefer Local Supply'
		},
		authority: 'Authority',
		authorityFor: '{domain} authority for {name}',
		authorities: {
			pricing: 'Pricing',
			inventory: 'Inventory',
			staffing: 'Staffing',
			supply: 'Supply'
		},
		remove: 'Remove delegation',
		history: {
			title: 'Recent action history',
			empty: 'No manager actions recorded.',
			notApplied: 'not applied',
			none: 'None',
			outcomes: {
				applied: 'Applied',
				overridden: 'Overridden',
				rejected: 'Rejected',
				'out-of-authority': 'Out of authority'
			},
			reasons: {
				'margin-below-threshold': 'Margin below threshold',
				'availability-pressure': 'Availability pressure',
				'staff-capacity-pressure': 'Staff capacity pressure',
				'market-position-low': 'Market position low',
				'negative-operating-cash-flow': 'Negative operating cash flow',
				'better-local-supply': 'Better local supply',
				'conflict-lost': 'Conflict lost',
				'authority-disabled': 'Authority disabled',
				'transition-rejected': 'Transition rejected'
			},
			changes: {
				policy: '{field}: {before} → {proposed} (applied: {applied})',
				inventory: '{product}: {before} → {proposed} (applied: {applied})',
				supply: 'Supply: {before} → {proposed} (applied: {applied})'
			}
		}
	},
	staffPanel: {
		storeCoverage: 'Store coverage',
		hiredCountShort: '{count} hired',
		title: 'Staff',
		hiredCount: '{count} hired staff',
		candidates: 'Candidates',
		unassigned: 'Unassigned',
		storeStaffing: 'Store staffing',
		assigned: 'Assigned',
		coverage:
			'{storeName}: {managerAssigned}/{managerRequired} managers, {generalAssigned}/{generalRequired} general',
		coverageShort:
			'{managerAssigned}/{managerRequired} mgr, {generalAssigned}/{generalRequired} gen',
		role: {
			manager: 'Manager',
			general: 'General'
		},
		metrics: {
			level: 'Level',
			skill: 'Skill',
			morale: 'Morale'
		},
		salaryPerMonth: '{salary}/mo',
		hireButton: 'Hire {name}',
		assignButton: 'Assign',
		unassignButton: 'Unassign',
		promoteButton: 'Promote {name} ({cost})',
		releaseButton: 'Release {name}',
		confirmRelease: 'Release {name}? Their {salary}/mo salary stops. This cannot be undone.',
		emptyCandidates: 'No candidates available',
		emptyUnassigned: 'No unassigned staff',
		emptyAssigned: 'No assigned staff',
		assignment: {
			unassigned: 'Unassigned',
			currentlyUnassigned: 'currently unassigned',
			currentlyAssigned: 'currently assigned to {storeName}'
		},
		actionLabels: {
			hire: 'Hire {name}, {role} candidate',
			hireDuplicate: ' (#{ordinal})',
			assign: 'Assign {name}, {role} staff {id}, {context}',
			assignToStore: 'Assign {name}, {role} staff {id} to {storeName}',
			unassign: 'Unassign {name}, {role} staff {id} from {storeName}',
			promote: 'Promote {name}, {role} staff {id} to level {level} for {cost}',
			release: 'Release {name}, {role} staff {id}, saving {salary}/mo'
		},
		levelProgress: {
			max: 'Max level',
			xp: 'XP {current}/{required}',
			inline: '{role} · Lvl {level} · Skill {skill} · Morale {morale}',
			storeInline: '{role} · Skill {skill} · Morale {morale}'
		}
	},
	store: {
		defaultName: 'Store #{ordinal}',
		location: '{neighborhood} ({x}, {y})'
	},
	storeOverview: {
		title: 'Stores',
		dayOpen: 'Day {day}',
		metrics: {
			revenue: 'Revenue',
			grossMargin: 'Gross margin',
			stock: 'Stock',
			imports: 'External imports',
			staff: 'Staff',
			coverage: 'Coverage'
		},
		productSources: '{storeName} product source split',
		warnings: '{storeName} warnings',
		warehouseUnits: '{count} local supply',
		importedUnits: '{count} external imports',
		noWarnings: 'No current warnings.'
	},
	retailSupplySources: {
		title: 'Retail supply sources',
		citySection: '{cityName} supply source',
		controlLabel: 'Local supply source for {cityName}',
		controlDescription: 'Choose how {cityName} receives local supply.',
		importsOnly: 'Imports only',
		importsOnlySummary: 'Imports only. All replenishment is covered by external imports.',
		inventorySummary: '{used} / {capacity} city inventory used.',
		overflow: 'Overflow: {units} units ({cost}).',
		overflowSingular: 'Overflow: {units} unit ({cost}).',
		noOverflow: 'No overflow.'
	},
	storeStockTable: {
		title: '{storeName} stock',
		headings: {
			product: 'Product',
			brand: 'Brand',
			stock: 'Stock',
			importCost: 'Import cost',
			configuredPrice: 'Configured price',
			sellingPrice: 'Selling price',
			reorder: 'Reorder',
			target: 'Target',
			status: 'Status',
			latest: 'Latest'
		},
		inputLabels: {
			brand: 'Brand for {categoryName}',
			sellingPrice: 'Selling price for {categoryName}',
			reorderThreshold: 'Reorder threshold for {categoryName}',
			targetStock: 'Target stock for {categoryName}'
		},
		latestReport: '{sold} sold / {missed} missed',
		noReport: 'No report',
		effectiveLevels: '{base} → {effective} ({policy})',
		pressure: {
			neutral: 'No current pressure',
			freshness: 'Freshness: {percent}%',
			waste: 'Waste: {units} units',
			shrink: 'Shrink: {units} units',
			markdown: 'Markdown: {amount}',
			obsolescence: 'Obsolescence: {percent} demand',
			stockout: 'Last-day stockout loss: {units} units',
			liveStockout: 'Out of stock now',
			liveReorder: 'Needs import now',
			liveAtRisk: 'At risk before refill'
		},
		evidence: {
			shelfPrice: 'Shelf price: {price}',
			effectivePrice: 'Effective price: {price}',
			grossMargin: 'Gross margin: {amount}',
			freshness: 'Freshness: {percent}%',
			waste: 'Waste: {units} units',
			shrink: 'Shrink: {units} units',
			markdown: 'Markdown: {amount}',
			obsolescence: 'Obsolescence: {percent} demand',
			stockout: 'Last-day stockout lost demand: {units} units'
		},
		recovery: {
			supplyAssigned:
				'Supply city: {cityName}. Imports cover shortages when its warehouse runs low.',
			supplyUnassigned: 'No supply city is assigned for this store; imports cover shortages.',
			supplyUnavailable: 'Assigned supply city {cityName} is unavailable; imports cover shortages.',
			nextCheck:
				'Next check: closing day {day}, after sales — a scheduled check, not a guaranteed delivery.',
			cycleRisk:
				'Cycle warning: completed reports project about {cap} units of sales over a full seven-day cycle — about {need} units across the {days}-sales-day window up to the next check on day {day} — current shelf stock may run out before refill.',
			coverageUnverified:
				'Seven-day coverage unverified: no usable sales reports for this product yet, so the weekly cycle has not been checked against real demand.',
			eligibility: {
				'eligible-at-current-stock':
					'Stock is below the reorder threshold, so the next closing-day check can replenish it.',
				'not-below-threshold':
					"Stock is currently at or above the reorder threshold, so it is not eligible yet — the actual check runs after that closing day's sales, and stock that drops below the threshold later that day can still become eligible.",
				'blocked-by-zero-threshold':
					'Replenishment stays blocked while the reorder threshold is 0 — raise it with the reorder input in this row.'
			},
			receipt:
				'Last receipt — day {day}: {warehouse} units from the city warehouse, {imported} units imported ({outcome}). A past record; current shelf stock may differ.',
			receiptOutcomes: {
				'city-inventory': 'restocked from city inventory',
				mixed: 'restocked from city inventory and imports',
				'import-only': 'restocked by imports',
				'unassigned-import': 'restocked by import fallback',
				'source-unavailable-import': 'restocked by import fallback (supply city unavailable)'
			}
		},
		settingsStatus: {
			saved: 'Saved: reorder {reorder}, target {target}.',
			savedNextCheck: 'Next check: closing day {day} after sales.',
			unchanged: 'No settings changed: reorder {reorder}, target {target}.',
			notSaved: 'Inventory settings were not saved.'
		},
		actions: {
			manageSupplySource: 'Manage supply source',
			planSupply: 'Plan supply'
		}
	},
	storeDetail: {
		dismiss: 'Dismiss store details',
		eyebrow: 'Store details',
		staffTitle: '{storeName} staff',
		close: 'Close',
		closeLabel: 'Close store details',
		sections: '{storeName} sections',
		pressureSummary: {
			title: 'Product pressure',
			neutral: 'No product pressure detected.',
			waste: '{productName}: {units} units of waste.',
			shrink: '{productName}: {units} units of shrink.',
			stockout: '{productName}: {units} units of demand lost to stockout on the last closed day.',
			markdown: '{productName}: markdown reduced revenue by {amount}.',
			obsolescence: '{productName}: obsolescence reduced demand to {percent}.',
			freshness: '{productName}: freshness is {percent}%.',
			inventoryLoss: 'Inventory loss expense: {amount}.'
		},
		tabs: {
			stock: 'Stock',
			chain: 'Product Chain',
			staff: 'Staff'
		}
	},
	storeProductChainPanel: {
		ariaLabel: '{storeName} product chain',
		categoryLabel: 'Product category',
		empty: "No local production chain available for this store's categories yet."
	},
	productChainsPanel: {
		overview: 'Overview',
		fullChain: 'All inputs',
		ariaLabel: 'Product Chains',
		eyebrow: 'Atlas of Supply',
		advisor: 'Advisor',
		modeGroup: 'Product chain view',
		storeCategoryChains: 'Store category chains',
		cityInventoryFlow: 'City inventory flow',
		scopeAria: 'City inventory scope',
		activeIndustryInventory: 'City inventory — {cityName}',
		activeRetailSupply:
			'Local supply for {retailCityName} — {sourceCityName}: {used} / {capacity} city inventory used.',
		supplyState: {
			importsOnly: '{retailCityName} supply: Imports only — replenishment uses external imports.',
			zeroCapacity:
				'Local supply for {retailCityName} — source {sourceCityName} has zero city inventory capacity.',
			emptyInventory: '{cityName} city inventory is empty.',
			inventoryOverflow: '{cityName} city inventory overflow: {units} units ({cost}).'
		},
		emptyCategories: 'No store categories have local production chains yet.',
		emptyGraph: 'No chain graph is available.'
	},
	supplyAdvisor: {
		dismiss: 'Dismiss supply advisor',
		dialog: 'Supply advisor',
		eyebrow: 'Industry',
		title: 'Supply Advisor',
		close: 'Close',
		closeLabel: 'Close supply advisor',
		empty: 'Nothing to plan — build a retail store to create demand.',
		category: 'Category',
		horizon: 'Forecast horizon',
		horizonDays: '{days} days',
		forecastHorizon: '{days}-day evidence',
		evidenceLabel: 'Supply planner evidence',
		evidenceKicker: 'Planner evidence',
		capacityLabel: 'Production capacity evidence',
		capacityKicker: 'Capacity',
		capacityTitle: 'Installed versus usable capacity',
		limitationsLabel: 'Planner limitations',
		limitationsTitle: 'Known limitations',
		recommendationLabel: 'Supply planner recommendation',
		recommendationKicker: 'Actionable plan',
		recommendationTitle: 'Recommended next action',
		alternativesLabel: 'Supply planner alternatives',
		alternativesTitle: 'Other feasible candidates',
		noOp: 'No-op',
		metrics: {
			demand: 'Effective demand',
			retailImportPrice: 'Retail import price',
			perDay: '{value} / day',
			perUnit: '{value} / unit',
			warehouse: 'Warehouse used / capacity',
			logisticsWarehouse: 'Current logistics-visible warehouse inventory',
			buildings: 'Buildings',
			installedCapacity: 'Installed capacity',
			usableCapacity: 'Usable capacity',
			forecastImports: 'Forecast imports',
			startingInventory: 'Starting inventory',
			endingInventory: 'Ending inventory',
			daysOfCover: 'Days of cover',
			projectedStockout: 'Projected stockout',
			notAvailable: '—'
		},
		cities: {
			label: 'Planner city context',
			retail: 'Retail city: {cityName}',
			supply: 'Supply city: {cityName}'
		},
		demand: {
			sharedClaimants: 'Shared claimants:',
			contributor:
				'Potential {potential}/day · replenishment ceiling {ceiling}/day · effective {effective}/day',
			clamp: 'Replenishment ceiling limits target demand to {ceiling}/day.'
		},
		warehouse: {
			title: 'Warehouse evidence',
			capacity: '{used} used of {capacity}; {freeCapacity} free capacity.'
		},
		bottlenecks: {
			missingProducer: 'Missing producer for {materialName}.',
			warehouseCapacity:
				'Warehouse capacity bottleneck: {overflow} overflow units; {freeCapacity} free capacity.',
			railDisconnected:
				'Rail connection required for {buildingName} to reach {destinationName} and move {materialName}.',
			productionCapacity: 'Production capacity bottleneck for {materialName}: {deficit}/day short.',
			inventoryCover:
				'Inventory cover reaches stockout around day {stockoutDay} for {materialName}.',
			importReliance: 'Import reliance: {units} units of {materialName} over 30 days.',
			none: 'No binding bottleneck.'
		},
		limitations: {
			remoteOriginProduction: 'Remote-origin production is not modeled for routes {routes}.',
			railCapacity: 'Rail capacity contention is not modeled.',
			storeSalesCapacity: 'Store-sales capacity is not modeled.'
		},
		noOpReasons: {
			noDemand: 'No demand to plan.',
			surplus: 'Supply is already in surplus.',
			unaffordable: 'No affordable action is available.',
			ineffective: 'No action is projected to improve the plan.',
			noFeasibleAction: 'No feasible action is available.',
			actionUnavailable: 'No action is recommended because the required action is unavailable.'
		},
		economics: {
			structuralPrerequisite:
				'Structural prerequisite — ROI unavailable until remaining producer stages exist',
			netEstimate: 'Net 30-day estimate: {value}',
			beforeRail: 'Before rail cost: {value}',
			unavailable: 'ROI estimate unavailable for this action.',
			actionCost: 'Action cost: {cost}.',
			railCostPending: 'Rail cost will be calculated when track is placed.',
			railRequired: 'Rail connection required before this producer can be used.',
			importSavings: '30-day import spend avoided: {value}.',
			operatingCost: '30-day operating cost: {value}.',
			inputImportCost: '30-day input import cost: {value}.',
			forecastOutcome:
				'Forecast outcome ({horizon} days), baseline → action: imports {baselineImports} → {actionImports}; cover {baselineCover} → {actionCover}; stockout {baselineStockout} → {actionStockout}.',
			shortageReduction:
				'30-day shortage reduction: {units} units; stockout improvement: {stockoutDays} days.',
			logisticsOutcome:
				'Logistics forecast, baseline → action: delivered in 7 days {baselineDelivered7} → {actionDelivered7}; delivered in 30 days {baselineDelivered30} → {actionDelivered30}; 30-day transport cost {baselineTransportCost} → {actionTransportCost}.',
			afterRailProjection: 'Potential projection shown only after rail connection.'
		},
		candidate: {
			available: 'Feasible and affordable',
			unaffordable: 'Unaffordable at current cash',
			infeasible: 'No feasible placement'
		},
		actions: {
			buildProducer: 'Build {buildingName} for {materialName}',
			upgradeBuilding: 'Upgrade {buildingName} to level {level}',
			buildWarehouse: 'Build warehouse in {cityName}',
			connectRail: 'Connect rail from {originName} to {destinationName} for {materialName}',
			createRoute: 'Create {materialName} route: {originName} → {destinationName}',
			editRoute: 'Edit route {routeId}: {fieldName} {from} → {to}',
			resumeRoute: 'Resume route {routeId}',
			changeSupplySource: 'Use {supplyCityName} for {retailCityName}',
			fields: {
				capacity: 'capacity',
				frequencyDays: 'frequency',
				priority: 'priority'
			},
			noAction: 'No action is recommended'
		},
		logistics: {
			label: 'Logistics forecast evidence',
			kicker: 'Logistics',
			title: 'Routes and arrivals',
			currentWarehouse: 'Current logistics-visible warehouse inventory',
			warehouseValue: '{used} / {capacity}',
			inTransitTitle: 'Current in-transit inventory',
			inTransitRow: '{quantity} {materialName} to {cityName}; earliest arrival day {day}.',
			noInTransit: 'No current in-transit inventory is headed to this supply city.',
			routesTitle: 'Route forecasts',
			noRoutes: 'No route forecasts affect this supply city.',
			routeTitle: '{originName} → {destinationName} · {materialName}',
			nextDispatch: 'Next dispatch: day {day}.',
			forecast:
				'7-day delivery: {delivered7}; 30-day delivery: {delivered30}; 30-day transport cost: {transportCost}.',
			condition: 'Condition: {condition}.',
			conditions: {
				awaitingDispatch: 'Awaiting dispatch',
				normal: 'Normal',
				destinationFull: 'Destination full',
				originStockConstrained: 'Origin stock constrained',
				routeCapacityConstrained: 'Route capacity constrained',
				routeEventSuspended: 'Suspended by event',
				routePriorityConstrained: 'Route priority constrained',
				routeFrequency: 'Route frequency constrained',
				routeLeadTime: 'Route lead time constrained',
				routePaused: 'Route paused'
			},
			causes: {
				destinationFull:
					'{cityName} has no logistics-visible warehouse capacity for {units} units.',
				originStockConstrained: 'Route {routeId} is constrained by {units} units of origin stock.',
				routeCapacityConstrained: 'Route {routeId} has {units} units beyond its capacity.',
				routePriorityConstrained:
					'Route {routeId} is constrained by priority behind route {blockingRouteId}.',
				routeFrequency: 'Route {routeId} cannot arrive before day {nextArrivalDay}.',
				routeLeadTime: 'Route {routeId} first arrives on day {firstArrivalDay}.',
				routePaused: 'Route {routeId} is paused.',
				destinationConfiguration:
					'{retailCityName} is configured to use {supplyCityName}; select a better source or add an inbound route.'
			}
		},
		states: {
			noSupportedProducts: 'No supported products are available for planning.',
			retailCityUnavailable: 'Retail city is unavailable.',
			supplyCityUnavailable: 'Supply city is unavailable.',
			unsupportedCategory: 'Category is unsupported.',
			missingProducerRecipe: 'No producer recipe is available for this category.',
			invalidRequest: 'The planner request is invalid.'
		}
	},
	shortcutCheatSheet: {
		dismiss: 'Dismiss keyboard shortcuts',
		dialog: 'Keyboard shortcuts',
		title: 'Keyboard Shortcuts',
		close: 'Close shortcuts',
		actions: {
			build: 'Toggle build menu',
			cameraPan: 'Pan camera',
			mapViews: 'Retail / Industry / World view',
			goals: 'Toggle Goals (Money → Daily before founding or in scenarios)',
			stores: 'Toggle Stores',
			rules: 'Toggle Rules',
			staff: 'Toggle Staff',
			chains: 'Toggle Chains',
			routes: 'Toggle Routes',
			reports: 'Toggle Reports',
			finance: 'Toggle Finance',
			events: 'Toggle Events',
			pauseResume: 'Pause or resume time',
			escape: 'Open menu, or close / cancel',
			cheatSheet: 'Toggle this cheat sheet'
		}
	},
	productChainAtlas: {
		emptyNodes: 'No graph nodes are available for this chain.',
		warnings: '{title} warnings'
	},
	mapRenderer: {
		cityMapAriaLabel: 'City map',
		industryMapAriaLabel: 'Industry map',
		cityMapUnavailable: 'Map renderer unavailable.',
		industryMapUnavailable: 'Industry map renderer unavailable.'
	},
	atlas: {
		categoryIndex: {
			ariaLabel: 'Product category index',
			tier: 'Tier {tier}',
			metrics: 'stock {stock} · made {produced}/d · sold {consumed}/d'
		},
		nodeBroadside: {
			moreMetrics: 'More metrics',
			inspected: 'Node',
			emptyTitle: 'Chain node',
			empty: 'Select a graph node to inspect its latest flow metrics.',
			sharedProducer: 'Shared producer — drawn in {count} branches of this chain.',
			metrics: {
				buildings: 'Buildings',
				capacity: 'Capacity',
				capacityValue: '{output} out / {input} in',
				produced: 'Produced',
				consumed: 'Consumed',
				imported: 'Imported',
				sold: 'Sold',
				missed: 'Missed',
				stock: 'Stock'
			}
		},
		legend: {
			title: '· Routes ·',
			healthy: 'Healthy flow',
			shortage: 'Shortage'
		}
	},
	route: {
		cityPlanning: 'City planning',
		mapEyebrow: {
			retail: 'Retail City Map',
			industry: 'Industry City Map',
			world: 'World Map'
		},
		mapTitle: {
			world: 'Regional Network'
		},
		menu: {
			management: 'Management',
			managementPanels: 'Management panels'
		},
		inspectors: {
			retailDetails: 'Tile details',
			industryDetails: 'Industry tile details'
		},
		placement: {
			status: 'Placement status',
			cancel: 'Cancel'
		},
		controlTower: {
			eyebrow: 'Control tower',
			close: 'Close',
			dismiss: 'Dismiss {panel}',
			closePanel: 'Close {panel}',
			panelStatus: '{panel} status'
		},
		save: {
			errorGeneric: 'Save operation failed',
			errorCorrupt: 'Saved data is corrupt or from an incompatible version',
			errorStorageUnavailable: 'Save storage is unavailable in this browser',
			errorSlotNotFound: 'Save slot not found',
			autoSavedDay: 'Auto-saved day {day}',
			noAutoSaveFound: 'No auto-save found',
			loadedAutoSave: 'Loaded auto-save',
			savedManualSlot: 'Saved {name}',
			manualSlotNotFound: 'Manual save slot not found',
			loadedManualSlot: 'Loaded {name}',
			deletedManualSlot: 'Deleted save slot'
		}
	},
	logisticsPanel: {
		title: 'Logistics Operations',
		subtitle: 'Move materials between industry cities and keep recurring routes on schedule.',
		inventorySummary: '{used} / {capacity} inventory used.',
		sections: {
			manualTransfer: 'Manual transfer',
			recurringRoutes: 'Recurring routes',
			inTransit: 'In transit',
			recentTransfers: 'Recent transfers',
			totals: 'All-time logistics totals'
		},
		fields: {
			origin: 'Origin city',
			destination: 'Destination city',
			material: 'Material',
			quantity: 'Quantity',
			capacity: 'Capacity per dispatch',
			frequencyDays: 'Frequency (days)',
			leadTimeDays: 'Lead time (days)',
			transportCostPerUnit: 'Transport cost per unit',
			priority: 'Priority'
		},
		actions: {
			dispatchTransfer: 'Dispatch transfer',
			createRoute: 'Create route',
			updateRoute: 'Save route changes',
			cancelEdit: 'Cancel edit',
			editRoute: 'Edit route',
			pauseRoute: 'Pause route',
			resumeRoute: 'Resume route',
			reprioritizeRoute: 'Save priority',
			removeRoute: 'Remove route'
		},
		ui: {
			freight: 'Freight',
			dispatch: 'Dispatch',
			from: 'From',
			to: 'To',
			qty: 'Qty',
			send: 'Send',
			recent: 'Recent',
			routeSchedule: '{capacity} / trip · every {days}d · {cost} / unit',
			quote: 'Quoted lead time: {leadTime} days · transport cost: {cost}.',
			quoteLocked: 'Lead time and transport cost come from the official city-pair quote.',
			transferSubmitted: 'Transfer dispatched.',
			routeCreated: 'Recurring route created.',
			routeUpdated: 'Recurring route updated.',
			routePaused: 'Recurring route paused.',
			routeResumed: 'Recurring route resumed.',
			routeReprioritized: 'Recurring route priority updated.',
			routeRemoved: 'Recurring route removed.',
			busy: 'A logistics action is already in progress.',
			unavailable: 'Logistics actions are unavailable in this mode.',
			failed: 'The logistics action failed.',
			unchanged: 'No logistics changes were made.',
			noRoutes: 'No recurring routes yet.',
			noInTransit: 'No materials are currently in transit.',
			noTransfers: 'No transfers have been dispatched yet.',
			noLatestAttempt: 'No dispatch attempt recorded yet.',
			day: 'Day {day}',
			arrives: 'Arrives {day}',
			stock: 'Stock {stock}',
			inTransit: 'In transit {quantity}',
			utilization: 'Utilization {value}',
			latestAttempt: 'Latest dispatch attempt',
			transferCost: 'Transport cost',
			delivered: 'Delivered',
			transported: 'Transported'
		},
		conditions: {
			'awaiting-dispatch': 'Awaiting dispatch',
			'destination-full': 'Destination full',
			'origin-stock-constrained': 'Origin stock constrained',
			'route-capacity-constrained': 'Route capacity constrained',
			'route-event-suspended': 'Suspended by event',
			normal: 'Normal'
		} satisfies Record<RouteOperationalCondition, string>,
		states: {
			active: 'Active',
			paused: 'Paused'
		},
		statuses: {
			'in-transit': 'In transit',
			delivered: 'Delivered'
		},
		sources: {
			manual: 'Manual transfer',
			recurringRoute: 'Recurring route'
		},
		failures: {
			invalidOrigin: 'Choose a valid origin city.',
			invalidDestination: 'Choose a valid destination city.',
			sameCity: 'Origin and destination must be different cities.',
			invalidMaterial: 'Choose a valid material.',
			invalidQuantity: 'Enter a positive whole-number quantity.',
			insufficientOriginStock: 'Not enough origin stock for this transfer.',
			insufficientCash: 'Insufficient cash for this transport cost.',
			invalidCapacity: 'Enter a positive whole-number capacity.',
			invalidFrequencyDays: 'Enter a positive whole-number frequency.',
			invalidLeadTimeDays: 'Enter a positive whole-number lead time.',
			invalidTransportCostPerUnit: 'Enter a positive whole-number transport cost.',
			invalidPriority: 'Enter a non-negative whole-number priority.',
			routeNotFound: 'The recurring route no longer exists.'
		}
	},
	financePanel: {
		title: 'Finance',
		metrics: {
			outstandingPrincipal: 'Outstanding principal',
			amountDue: 'Amount due',
			nextPayment: 'Next payment',
			debtServiceCoverage: 'Debt-service coverage',
			cashRunway: 'Cash runway',
			availableCredit: '84-day available credit',
			noDebtServiceDue: 'No debt service due'
		},
		credit: {
			baseApr: 'Base APR',
			adjustments: 'APR adjustments',
			reasons: {
				delinquentObligation: 'Delinquent obligation',
				principalCapacityLimited: 'Principal capacity limited',
				debtServiceCapacityLimited: 'Debt-service capacity limited'
			}
		},
		failures: {
			loanNotFound: 'Loan not found',
			loanClosed: 'Loan is closed',
			loanDelinquent: 'Loan is delinquent',
			invalidAmount: 'Enter a whole-dollar amount',
			belowMinimumBorrowing: 'Amount is below the minimum borrowing',
			insufficientCash: 'Insufficient cash',
			overpayment: 'Amount exceeds the payoff quote',
			unsupportedTerm: 'Unsupported loan term',
			unsupportedPurpose: 'Unsupported loan purpose',
			insufficientCredit: 'Insufficient credit',
			purchaseUnavailable: 'Purchase is unavailable',
			purchaseCostChanged: 'Purchase cost changed',
			cashSufficient: 'Cash covers this purchase — use the cash command instead'
		},
		decisionAvailability: { available: 'Available', unavailable: 'Financing unavailable' },
		financedPurchase: {
			financeOpening: 'Finance opening',
			review: 'Review financing',
			purchaseCost: 'Purchase cost',
			shortfall: 'Cash shortfall',
			confirm: 'Confirm financing'
		},
		transactions: {
			disbursement: 'Loan disbursement',
			principalPayment: 'Principal payment',
			interestPayment: 'Interest payment',
			missedPayment: 'Missed payment',
			refinance: 'Refinance'
		},
		activity: {
			principalBorrowed: 'Principal borrowed',
			principalRepaid: 'Principal repaid',
			interestPaid: 'Interest paid',
			financingCashFlow: 'Financing cash flow'
		},
		ui: {
			outstanding: 'Outstanding',
			runwayCoverage: 'Runway · coverage',
			borrow: 'Borrow',
			loans: 'Loans',
			daysShort: '{days}d',
			compactReview: 'Review',
			ledger: 'Ledger',
			cash: 'Cash',
			creditOffer: 'Credit offer',
			creditExplanation:
				'Credit is based on operating cash flow, obligations, health, repayment history, principal headroom, and service headroom.',
			loanTerm: 'Loan term',
			finalApr: 'Final APR',
			availableCredit: 'Available credit',
			operatingCashFlow: 'Operating cash flow',
			principalHeadroom: 'Principal headroom',
			serviceHeadroom: 'Service headroom',
			perWeek: '/ week',
			borrowAmount: 'Borrow amount',
			firstPayment: 'First payment',
			regularPayment: 'Regular payment',
			peakPayment: 'Peak payment',
			reviewBorrowing: 'Review borrowing',
			loansAndHistory: 'Loans and history',
			originalPrincipal: 'Original principal',
			remainingPrincipal: 'Remaining principal',
			term: 'Term',
			arrears: 'Arrears',
			noPaymentScheduled: 'No payment scheduled',
			payoffQuote: 'Payoff quote',
			repayAmount: 'Repay amount',
			reviewRepayment: 'Review repayment',
			reviewPayoff: 'Review payoff',
			refinance: 'Refinance',
			transactionActivity: 'Transaction activity',
			noActivity: 'No finance activity yet.',
			day: 'Day {day}',
			confirm: 'Confirm {action}',
			cancelReview: 'Cancel review',
			dismissReview: 'Dismiss review',
			borrowingConfirmed: 'Borrowing confirmed.',
			repaymentConfirmed: 'Repayment confirmed.',
			payoffConfirmed: 'Payoff confirmed.',
			refinancingConfirmed: 'Refinancing confirmed.',
			busy: 'A finance action is already in progress.',
			confirmationRequired: 'Confirmation is required before this action can be committed.',
			unchanged: 'No finance changes were made.',
			failed: 'Finance action could not be completed.',
			days: '{days} days',
			ninetyPlusDays: '90+ days',
			apr: 'APR',
			healthAdjustment: 'Health +{amount}',
			historyAdjustment: 'History +{amount}',
			principal: 'Principal',
			interest: 'Interest',
			reviewAction: 'Review {action}',
			actionBorrowing: 'borrowing',
			actionRepayment: 'repayment',
			actionPayoff: 'payoff',
			actionRefinancing: 'refinancing',
			reviewSubmission: '{amount} will be submitted only after confirmation.',
			refinanceReview: 'Refinance {amount} with {term}. No cash-out is included.',
			replacementComparison:
				'Replacement APR {apr} · First payment {firstPayment} · Peak payment {peakPayment} · No cash-out is included.'
		}
	},
	game: {
		archetypes: {
			convenience: {
				name: 'Convenience Store',
				description: 'Fast turnover, steady foot traffic, low margins, and stockout sensitivity.',
				risks: {
					0: 'Stockouts',
					1: 'Low margins',
					2: 'High foot traffic pressure'
				}
			},
			boutique: {
				name: 'Boutique Goods',
				description:
					'Curated products, customer taste, reputation sensitivity, and premium upside.',
				risks: {
					0: 'Trend mismatch',
					1: 'Reputation swings',
					2: 'Premium service expectations'
				}
			},
			electronics: {
				name: 'Electronics & Games',
				description: 'Higher-ticket sales, trend spikes, launches, and shrink risk.',
				risks: {
					0: 'Launch volatility',
					1: 'Shrink',
					2: 'Expensive inventory'
				}
			},
			grocery: {
				name: 'Grocery Market',
				description:
					'Recurring demand, freshness pressure, broad categories, and supply complexity.',
				risks: {
					0: 'Freshness',
					1: 'Waste',
					2: 'Staffing pressure'
				}
			}
		},
		products: {
			'bottled-water': 'Bottled Water',
			snacks: 'Snacks',
			'soft-drinks': 'Soft Drinks',
			essentials: 'Essentials',
			household: 'Household',
			apparel: 'Apparel',
			'home-goods': 'Home Goods',
			gifts: 'Gifts',
			'fashion-accessories': 'Fashion Accessories',
			games: 'Games',
			accessories: 'Accessories',
			devices: 'Devices',
			peripherals: 'Peripherals',
			produce: 'Produce',
			pantry: 'Pantry',
			prepared: 'Prepared Food',
			bakery: 'Bakery'
		},
		materials: {
			grain: 'Grain',
			salt: 'Salt',
			oilseeds: 'Oilseeds',
			water: 'Water',
			fruit: 'Fruit',
			sugar: 'Sugar',
			pulpwood: 'Pulpwood',
			'chemical-feedstock': 'Chemical Feedstock',
			'copper-ore': 'Copper Ore',
			flour: 'Flour',
			'cooking-oil': 'Cooking Oil',
			'filtered-water': 'Filtered Water',
			syrup: 'Syrup',
			'paper-pulp': 'Paper Pulp',
			plastic: 'Plastic',
			packaging: 'Packaging',
			'cleaning-base': 'Cleaning Base',
			'circuit-boards': 'Circuit Boards',
			snacks: 'Snacks',
			drinks: 'Drinks',
			essentials: 'Essentials',
			gifts: 'Gifts',
			'bottled-water': 'Bottled Water',
			produce: 'Produce',
			pantry: 'Pantry Goods',
			'electronic-accessories': 'Electronic Accessories'
		} satisfies Record<MaterialId, string>,
		industrialBuildings: {
			'grain-farm': 'Grain Farm',
			'salt-mine': 'Salt Mine',
			'oilseed-farm': 'Oilseed Farm',
			'water-pump': 'Water Pump',
			'fruit-farm': 'Fruit Farm',
			'sugar-farm': 'Sugar Farm',
			'pulpwood-grove': 'Pulpwood Grove',
			'chemical-feedstock-well': 'Chemical Feedstock Well',
			'copper-mine': 'Copper Mine',
			'flour-mill': 'Flour Mill',
			'oil-press': 'Oil Press',
			'water-filtration-plant': 'Water Filtration Plant',
			'syrup-plant': 'Syrup Plant',
			'pulp-mill': 'Pulp Mill',
			'plastic-plant': 'Plastic Plant',
			'packaging-plant': 'Packaging Plant',
			'chemical-plant': 'Chemical Plant',
			'circuit-board-plant': 'Circuit Board Plant',
			'snack-factory': 'Snack Factory',
			'drink-bottling-plant': 'Drink Bottling Plant',
			'household-goods-factory': 'Household Goods Factory',
			'gift-workshop': 'Gift Workshop',
			'accessory-assembly-plant': 'Accessory Assembly Plant',
			'water-bottler': 'Water Bottler',
			'produce-packhouse': 'Produce Packhouse',
			'pantry-works': 'Pantry Works',
			warehouse: 'Warehouse'
		} satisfies Record<IndustrialBuildingTypeId, string>,
		industryResources: {
			'grain-field': 'Grain Field',
			'salt-deposit': 'Salt Deposit',
			'oilseed-field': 'Oilseed Field',
			'water-source': 'Water Source',
			'fruit-orchard': 'Fruit Orchard',
			'sugar-field': 'Sugar Field',
			'pulpwood-forest': 'Pulpwood Forest',
			'chemical-feedstock': 'Chemical Feedstock',
			'copper-deposit': 'Copper Deposit'
		} satisfies Record<IndustryResourceId, string>,
		neighborhoods: {
			downtown: 'Downtown',
			campus: 'Campus',
			residential: 'Residential',
			mall: 'Mall',
			transit: 'Transit',
			industrial: 'Industrial',
			suburb: 'Suburb',
			parkEdge: 'Park Edge'
		},
		terrain: {
			commercial: 'Commercial',
			residential: 'Residential',
			green: 'Green',
			transit: 'Transit',
			industrial: 'Industrial'
		},
		tileFeatures: {
			road: 'Road',
			river: 'River'
		},
		industryTerrain: {
			farmland: 'Farmland',
			forest: 'Forest',
			water: 'Water',
			deposit: 'Deposit',
			industrial: 'Industrial',
			blocked: 'Blocked'
		},
		policyFields: {
			pricing: 'Pricing',
			inventory: 'Inventory',
			staffing: 'Staffing',
			marketing: 'Marketing',
			service: 'Service'
		},
		policyValues: {
			pricing: {
				discount: 'Discount',
				competitive: 'Competitive',
				standard: 'Standard',
				premium: 'Premium'
			},
			inventory: {
				lean: 'Lean',
				balanced: 'Balanced',
				generous: 'Generous'
			},
			staffing: {
				minimal: 'Minimal',
				efficient: 'Efficient',
				service: 'Service'
			},
			marketing: {
				none: 'None',
				awareness: 'Awareness',
				promotions: 'Promotions',
				loyalty: 'Loyalty'
			},
			service: {
				speed: 'Speed',
				balanced: 'Balanced',
				highTouch: 'High Touch'
			}
		},
		scoreKeys: {
			profit: 'Profit score',
			customerSatisfaction: 'Customer Satisfaction',
			staffMorale: 'Staff Morale',
			marketPosition: 'Market Position'
		},
		worldCities: {
			'harbor-city': {
				name: 'Harbor City',
				unlockRequirement: 'Starter retail city',
				specialtySummary: 'Balanced starter market with steady everyday demand.'
			},
			'campus-junction': {
				name: 'Campus Junction',
				unlockRequirement: 'Reach 2 stores or day 7.',
				specialtySummary:
					'Student-heavy districts favor electronics, games, accessories, and gifts.'
			},
			'garden-borough': {
				name: 'Garden Borough',
				unlockRequirement: 'Reach 4 stores or hold positive cash after daily reports.',
				specialtySummary:
					'Residential neighborhoods favor groceries, essentials, and convenience goods.'
			},
			'industry-city': {
				name: 'Industry City',
				unlockRequirement: 'Starter industrial city',
				specialtySummary: 'Balanced starter resources with broad processing room.'
			},
			'breadbasket-basin': {
				name: 'Breadbasket Basin',
				unlockRequirement: 'Build a warehouse and one raw producer.',
				specialtySummary: 'Food-chain resource basin for grain, oilseeds, fruit, and sugar.'
			},
			'quarry-works': {
				name: 'Quarry Works',
				unlockRequirement: 'Produce an advanced finished material locally.',
				specialtySummary:
					'Extraction and factory district for salt, copper, chemicals, pulpwood, and packaging chains.'
			}
		},
		mapViews: {
			world: 'World',
			retail: 'Retail',
			industry: 'Industry'
		},
		destinations: {
			build: 'Build',
			stores: 'Stores',
			staff: 'Staff',
			supply: 'Supply',
			money: 'Money',
			goals: 'Goals',
			events: 'Events',
			menu: 'Menu'
		} satisfies Record<GameDestinationId, string>,
		tabs: {
			stores: 'Stores',
			rules: 'Rules',
			staff: 'Staff',
			chains: 'Chains',
			routes: 'Routes',
			advisor: 'Advisor',
			daily: 'Daily',
			reports: 'Reports',
			finance: 'Finance'
		} satisfies Record<GameTabId, string>,
		loanPurposes: {
			founding: 'Founding loan',
			workingCapital: 'Working capital',
			emergency: 'Emergency funding',
			supplierCredit: 'Supplier credit',
			expansion: 'Expansion',
			refinance: 'Refinance'
		},
		loanStatuses: {
			active: 'Active',
			delinquent: 'Delinquent',
			paid: 'Paid',
			refinanced: 'Refinanced'
		},
		loanTerms: { 28: '28 days', 56: '56 days', 84: '84 days' }
	},
	copy: {
		events: {
			cashPressure: {
				title: 'Cash pressure',
				context:
					'Cash is below zero. Choose how to keep operations moving while protecting the brand.',
				options: {
					'short-loan': {
						label: 'Short loan',
						description: 'Add emergency working capital and accept pressure on profitability.'
					},
					'cut-costs': {
						label: 'Cut costs',
						description: 'Trim discretionary spend and inventory depth to stabilize cash.'
					},
					'hold-course': {
						label: 'Hold course',
						description: "Avoid reactive changes and let tomorrow's sales carry the business."
					}
				}
			},
			expansionOpportunity: {
				title: 'Expansion opportunity',
				context: 'Strong profit and cash reserves make a second storefront plausible.',
				options: {
					prepare: {
						label: 'Prepare',
						description: 'Start scouting locations and lining up the opening plan.'
					},
					pass: {
						label: 'Pass',
						description: 'Keep capital focused on the current store.'
					}
				}
			},
			freightDisruption: {
				title: 'Freight disruption',
				context:
					'Shipments of {material} between {origin} and {destination} are disrupted. Choose how to handle deliveries on route {routeId}.',
				options: {
					'accept-delay': {
						label: 'Accept delay',
						description:
							'Keep the route running with +1 lead-time day and 25% less capacity for three days.'
					},
					'charter-carriers': {
						label: 'Charter carriers',
						description:
							'Pay $2,000 now for 25% more capacity, with 50% higher transport cost for two days.'
					},
					'suspend-shipments': {
						label: 'Suspend shipments',
						description: 'Pause all dispatches on the route for two days.'
					}
				},
				acceptDelay: {
					leadTime: 'Lead time +1 day on this route for three days.',
					capacity: 'Capacity ×0.75 on this route for three days.'
				},
				charterCarriers: {
					capacity: 'Capacity ×1.25 on this route for two days.',
					transportCost: 'Transport cost ×1.5 on this route for two days.'
				},
				suspendShipments: {
					suspension: 'Dispatch suspended on this route for two days.'
				}
			},
			rivalPromotion: {
				title: 'Rival promotion',
				context: '{competitorName} is promoting heavily in {city}. Choose how to respond.',
				options: {
					'counter-promote': {
						label: 'Counter-promote',
						description: 'Spend $1,200 to counter the promotion and gain market position.'
					},
					differentiate: {
						label: 'Differentiate',
						description: 'Lean into customer satisfaction instead of matching the promotion.'
					}
				},
				modifier: '{competitorName} gains 18% attraction for three days.'
			},
			supplierTerms: {
				title: 'Supplier terms',
				context:
					'A supplier is open to revising ordering terms before the next replenishment cycle.',
				options: {
					'negotiate-credit': {
						label: 'Negotiate credit',
						description: 'Stretch payment timing for a small margin penalty.'
					},
					'bulk-discount': {
						label: 'Bulk discount',
						description: 'Commit to larger orders for a three-day 10% retail import discount.'
					}
				},
				bulkDiscount: {
					modifier: '10% discount on company-wide retail imports for three days.'
				}
			}
		},
		modifiers: {
			companyTarget: 'Company-wide retail imports',
			competitorTarget: 'Rival: {name}',
			removedCompetitorTarget: 'Rival: {competitorId} (removed)',
			competitorAttraction: 'Attraction ×{multiplier}',
			importCostDiscount: '{percent}% retail import discount',
			durationDays: 'Active for {days} days',
			startsOnDay: 'Starts day {day}',
			expiresAfterDay: 'Expires after day {day}',
			replaced: 'Replaces the previous active modifier.',
			expired: 'Modifier expired.',
			reportApplied: '{summary} applied to {count} imports.',
			reportExpired: '{summary} expired after day {day}.',
			important: 'Important',
			routeTarget: 'Route: {origin} → {destination} · {material}',
			removedRouteTarget: 'Route: {routeId} (removed)',
			routeLeadTime: 'Lead time: {from} → {to} days',
			routeCapacity: 'Capacity: {from} → {to} units',
			routeSuspension: 'Dispatch suspended',
			routeTransportCost: 'Transport cost per unit: {from} → {to}',
			impactLeadTime: 'Lead time: {from} days → {to} days',
			impactCapacity: 'Capacity: {from} → {to}; dispatched: {fromDispatched} → {toDispatched}',
			impactSuspension: 'Dispatch suspended: {from} → {to} units',
			impactTransportCost: 'Transport cost: {from} → {to}',
			impactSource: 'Source: {source}',
			recoveryLeadTime: 'Route {routeId} lead time recovered: {from} days → {to} days',
			recoveryCapacity: 'Route {routeId} capacity recovered: {from} → {to}',
			recoverySuspension: 'Route {routeId} dispatch resumed.',
			recoveryTransportCost: 'Route {routeId} transport cost per unit recovered: {from} → {to}'
		},
		decisionFailures: {
			decisionNotFound: 'This decision is no longer available.',
			optionNotFound: 'This choice is no longer available.',
			decisionExpired: 'This decision has expired.',
			financeDelinquent: 'Borrowing is unavailable while an obligation is delinquent.',
			financeDebtService: 'Current debt-service capacity cannot cover this loan.',
			financeCapacity: 'Current credit capacity cannot cover this loan.',
			effectRejected: 'This decision can no longer be applied.'
		},
		stockStatus: {
			healthy: 'Healthy',
			needsImport: 'Needs import',
			atRisk: 'At risk',
			outOfStock: 'Out of stock'
		},
		stockTrouble: {
			outOfStock: {
				one: '{count} product out of stock',
				other: '{count} products out of stock'
			},
			needsImport: {
				one: '{count} product needs import',
				other: '{count} products need import'
			},
			atRisk: {
				one: '{count} product at risk',
				other: '{count} products at risk'
			}
		},
		alerts: {
			storeStock: '{storeName}: {summary}',
			decision: 'Decision: {title}',
			eventModifier: 'Active modifier: {title}',
			factoryBlocked: '{buildingName} starved of inputs',
			industryWarehouseMissing:
				'{cityName} has no warehouse, so {buildingName} output has nowhere to go.',
			industryRailDisconnected: {
				one: '{buildingName} has no rail link to a warehouse or the building that uses its output.',
				other: '{count} buildings have no rail link; start with {buildingName}.'
			},
			logisticsOriginStock: '{origin} has less {material} stock than this route needs.',
			logisticsRouteCapacity:
				'{origin} to {destination} is at route capacity while {material} demand remains.',
			upcomingLoanPayment: '{purpose} payment of {amount} is due on day {day}.',
			missedLoanPayment: '{purpose} has a missed payment of {amount}.',
			covenantRisk: 'Debt-service coverage is {coverage}, below {threshold}.',
			lowCashRunway: 'Cash runway is {days} days.',
			managerException: '{managerName} has a delegated action that needs review.',
			storeUnderstaffed: {
				one: '{storeName} is short {count} staff member. Hire or assign in Staff.',
				other: '{storeName} is short {count} staff members. Hire or assign in Staff.'
			}
		},
		reportWarnings: {
			stockPressure: '{storeName} has stock pressure',
			nearStaffCapacity: '{storeName} is near staff capacity',
			shortManager: '{storeName} is short {count} manager',
			shortGeneral: '{storeName} is short {count} general staff',
			missedProductDemand: '{storeName} missed product demand',
			reputationSlipping: '{storeName} reputation is slipping',
			cashReservesLow: 'cash reserves are low'
		},
		worldCity: {
			kind: {
				retail: 'Retail',
				industry: 'Industry'
			},
			state: {
				opened: 'Opened',
				revealed: 'Ready to open',
				locked: 'Locked'
			},
			blockedOpeningCost: 'Opening this city requires {cash} cash.',
			openedSummary: '{storeCount} stores - {buildingCount} industrial buildings'
		},
		decisions: {
			progressionTierClaimed: {
				title: 'Milestone reached',
				context:
					'{tier} claimed: +1 store slot and +$25,000 credit underwriting base and hard bound.'
			},
			cashPressure: {
				title: 'Cash pressure',
				context:
					'Cash is below zero. Choose how to keep operations moving while protecting the brand.',
				options: {
					'short-loan': {
						label: 'Short loan',
						description: 'Add emergency working capital and accept pressure on profitability.'
					},
					'cut-costs': {
						label: 'Cut costs',
						description: 'Trim discretionary spend and inventory depth to stabilize cash.'
					},
					'hold-course': {
						label: 'Hold course',
						description: "Avoid reactive changes and let tomorrow's sales carry the business."
					}
				}
			},
			expansionOpportunity: {
				title: 'Expansion opportunity',
				context: 'Strong profit and cash reserves make a second storefront plausible.',
				options: {
					prepare: {
						label: 'Prepare',
						description: 'Start scouting locations and lining up the opening plan.'
					},
					pass: {
						label: 'Pass',
						description: 'Keep capital focused on the current store.'
					}
				}
			},
			supplierTerms: {
				title: 'Supplier terms',
				context:
					'A supplier is open to revising ordering terms before the next replenishment cycle.',
				options: {
					'negotiate-credit': {
						label: 'Negotiate credit',
						description: 'Stretch payment timing for a small margin penalty.'
					},
					'bulk-discount': {
						label: 'Bulk discount',
						description: 'Commit to larger orders for better unit economics.'
					}
				}
			},
			expansionUnavailable: {
				title: 'Expansion unavailable',
				context: 'This chain can operate up to {storeCap} stores for now.',
				options: {}
			},
			expansionCashBlocked: {
				title: 'Expansion delayed',
				context: 'Opening another store requires {cash} cash.',
				options: {}
			},
			locationUnavailable: {
				title: 'Location unavailable',
				blockedContext: '{reason} blocks store placement. Choose another city tile.',
				genericContext: 'Choose an unlocked, unoccupied city tile before opening this store.',
				reasons: {
					locked: 'Locked location',
					road: 'Road location',
					river: 'River location'
				},
				acknowledge: {
					description: 'Return to location planning.'
				},
				options: {}
			},
			industrialConstructionDelayed: {
				title: 'Industrial construction delayed',
				contexts: {
					unknownTile: 'Unknown industrial tile',
					unknownBuildingType: 'Unknown industrial building type',
					lockedTile: 'Locked industrial tile',
					occupiedTile: 'Occupied industrial tile',
					requiresIndustrialTile: 'Requires industrial tile',
					requiresResource: 'Requires {resource}',
					requiresCash: '{buildingName} requires {cash} cash.'
				},
				acknowledge: {
					description: 'Return to industry planning.'
				},
				options: {}
			},
			railConstruction: {
				contexts: {
					unknownBuilding: 'Unknown rail building.',
					crossCity: 'Rails cannot span different cities.',
					selfConnected: 'A rail route needs two different buildings.',
					noValidPath: 'No valid rail path to the destination.',
					alreadyConnected: 'These buildings are already connected by rail.',
					requiresCash: 'Building this rail costs {cost} but you only have {cash}.',
					segmentAtMaxLevel: 'This rail segment is already at the maximum level.',
					unknownSegment: 'Unknown rail segment.',
					tileHasRail: 'This tile already has rail on it.'
				}
			},
			worldCity: {
				cityUnavailable: {
					title: 'City unavailable',
					context: 'Unknown city.'
				},
				notAvailableYet: {
					title: 'City is not available yet',
					context: '{requirement}'
				},
				openingDelayed: {
					title: 'City opening delayed',
					context: 'Opening this city requires {cash} cash.'
				},
				acknowledge: {
					description: 'Return to the world map.'
				},
				options: {}
			},
			acknowledge: {
				label: 'Acknowledge',
				description: 'Return to operations planning.'
			}
		},
		productChainGraph: {
			title: {
				warehouseFlow: 'City inventory flow',
				productChain: '{label} chain'
			},
			warehouseNode: 'City inventory',
			nodeStats: {
				recipe: '{buildings} bldg · {output}/d',
				stock: 'stock {stock}'
			},
			health: {
				healthy: 'Healthy',
				watch: 'Watch',
				shortage: 'Shortage',
				'no-local-capacity': 'No local capacity',
				'no-report': 'No report yet'
			},
			emptyReason: {
				noWarehouseData: 'No city inventory stock or daily report yet.',
				noLocalChain: 'No local production chain available for this category yet.'
			},
			warnings: {
				noDailyReport: 'No daily report yet; latest-day flow is unavailable.',
				noProductionRecipe: 'No production recipe found for {materialName}.'
			},
			edges: {
				in: '{quantity}/day in',
				out: '{quantity}/day out',
				produced: '{actual}/day produced · {required}/cycle',
				used: '{actual}/day used · {required}/cycle',
				producedImported: '{actual}/day produced · {required}/cycle · External imports',
				usedImported: '{actual}/day used · {required}/cycle · External imports'
			},
			bottlenecks: {
				healthy: '{label} is flowing locally.',
				watch: '{label} stock is below latest downstream use.',
				shortage: '{label} relied on external imports or had a local shortage today.',
				noLocalCapacity: '{label} has no placed local producer.',
				noReport: '{label} has no latest daily flow yet.',
				warehouseNoCapacity: 'No city inventory capacity is available.',
				warehouseOverflow: '{quantity} units are in city inventory overflow.',
				warehouseAvailable: 'City inventory capacity is available.'
			}
		}
	},
	progression: {
		panel: {
			title: 'Company progression',
			bookValue: 'Company book value',
			nextMilestone: 'Next milestone: {tier}',
			reward:
				'Claim reward: +{storeSlots} store slot, +{credit} credit underwriting base, +{creditBound} credit hard bound — higher possible credit, not guaranteed funds.',
			completeHeading: 'Ladder complete',
			claimedOnDay: 'Final tier claimed on day {day}',
			lastClaimed: 'Last claimed: {tier} — day {day}',
			peakBookValue: 'Peak company book value: {value}',
			storeCap: 'Current store limit: {cap}'
		},
		tiers: {
			'local-shop': {
				title: 'Local Shop',
				description: 'Prove a second storefront and grow the company beyond its founding value.'
			},
			'neighborhood-chain': {
				title: 'Neighborhood Chain',
				description: 'Run an upgraded chain across several opened cities.'
			},
			'regional-supplier': {
				title: 'Regional Supplier',
				description: 'Deliver locally produced basics at regional volume.'
			},
			'multi-city-operator': {
				title: 'Multi-City Operator',
				description: 'Operate upgraded stores across most of the region.'
			},
			'market-leader': {
				title: 'Market Leader',
				description: 'Lead the whole region with the strongest company value.'
			}
		},
		goals: {
			localShopStoreCount: 'Operate {target} stores',
			localShopPeakBookValue: 'Grow reported peak company book value to {target}',
			neighborhoodChainStoreCount: 'Operate {target} stores',
			neighborhoodChainMaxStoreLevel: 'Upgrade a store to level {target}',
			neighborhoodChainOpenedCities: 'Open {target} cities (starter cities included)',
			regionalSupplierOpenedCities: 'Open {target} cities',
			regionalSupplierLocalUnits:
				'Deliver {target} locally produced units of goods your stores stock',
			multiCityOperatorStoreCount: 'Operate {target} stores',
			multiCityOperatorOpenedCities: 'Open {target} cities',
			multiCityOperatorMaxStoreLevel: 'Upgrade a store to level {target}',
			marketLeaderStoreCount: 'Operate {target} stores',
			marketLeaderPeakBookValue: 'Grow reported peak company book value to {target}',
			marketLeaderProfitableOperatingMonth:
				'Complete a 30-day operating month after Multi-City Operator with positive operating cash flow and operating income'
		}
	},
	scenarioDefinitions: {
		firstProfit: {
			title: 'First Profit',
			summary:
				'Turn a small shop profitable: cumulative net income above zero, with three consecutive positive-income reports.',
			briefing:
				'Finish with cumulative net income above zero, backed by three consecutive positive-income reports. Cash below zero fails the run.',
			strategyHint:
				'Inspect completed results and current warnings for evidence — on the official seed, tuning price and service above the do-nothing baseline is what earns gold.',
			objectives: {
				cumulativeNetIncome: 'Earn cumulative net income',
				positiveIncomeStreak: 'Maintain a positive income streak'
			},
			failures: { negativeCash: 'Avoid negative cash' }
		},
		importSqueeze: {
			title: 'Import Squeeze',
			summary: 'Stay profitable while imported stock costs more.',
			briefing: 'Complete import cycles and protect your margin.',
			strategyHint: 'Plan orders carefully and avoid excess inventory.',
			objectives: {
				completedImportCycles: 'Complete import cycles',
				cumulativeNetIncome: 'Earn cumulative net income'
			},
			failures: { negativeCash: 'Avoid negative cash' }
		},
		localLifeline: {
			title: 'Local Lifeline',
			summary: 'Build a resilient local supply chain.',
			briefing: 'Supply stores with locally produced goods.',
			strategyHint: 'Balance production capacity with retail demand.',
			objectives: { localUnits: 'Supply local units', localShare: 'Reach the local supply share' },
			failures: { negativeCash: 'Avoid negative cash' }
		},
		debtTurnaround: {
			title: 'Debt Turnaround',
			summary: 'Pay down a distressed founding loan before the deadline.',
			briefing:
				'Reduce total debt below the target while keeping every weekly installment on time. A missed installment or negative cash fails the run.',
			strategyHint:
				'Margin first, then repay: premium pricing funds scheduled repayments, but restock weeks still bite.',
			objectives: { debtBelowThreshold: 'Bring total debt below the target' },
			failures: {
				negativeCash: 'Avoid negative cash',
				missedInstallment: 'Never miss a loan installment'
			}
		},
		freshMarket: {
			title: 'Fresh Market',
			summary: 'Sell produce in volume while keeping spoilage waste a small share of outflow.',
			briefing:
				'Move plenty of produce and keep discarded produce to a low share of everything that leaves the store (sold plus discarded). Negative cash fails the run.',
			strategyHint:
				'Produce spoils ten days after it arrives, so size orders to the week: oversupply turns into waste, undersupply turns into missed sales.',
			objectives: {
				produceSold: 'Sell produce in volume',
				produceWasteShare: 'Keep the produce waste share low'
			},
			failures: { negativeCash: 'Avoid negative cash' }
		},
		rivalNextDoor: {
			title: 'Rival Next Door',
			summary:
				'Defend your produce market share against a local rival while keeping the store profitable.',
			briefing:
				'Rivals now trade in your city. Keep your weighted produce market share above the target over a complete trailing window while cumulative net income stays positive. Negative cash fails the run.',
			strategyHint:
				'Watch the daily market report: pricing, staffing, and stock coverage all move your attraction against the rival next door. Share recovered late still counts once the trailing window is full.',
			objectives: {
				marketShareFloor: 'Hold the produce market share above the target',
				positiveOperatingPerformance: 'Keep cumulative net income positive'
			},
			failures: { negativeCash: 'Avoid negative cash' }
		},
		twoCitySupplyRun: {
			title: 'Two-City Supply Run',
			summary:
				'Run a recurring water supply line from Industry City to Breadbasket Basin before the deadline.',
			briefing:
				'Breadbasket Basin has opened a warehouse but no water source. Ship at least 150 units of water there with a recurring route before day 21. Manual dispatches are forbidden: only recurring routes count, and their lead times and freight rates come from the official city-pair quote. Negative cash fails the run.',
			strategyHint:
				'Open the logistics panel, create a recurring route from Industry City to Breadbasket Basin, and size its capacity so the seeded warehouse stock arrives early. The Industry City warehouse starts full, so the water pump only refills it over the rail corridor once your route draws the stock down.',
			objectives: {
				deliverWaterUnits: 'Deliver water to Breadbasket Basin with a recurring route'
			},
			failures: { negativeCash: 'Avoid negative cash' }
		}
	},
	scenarioCatalog: {
		title: 'Challenge catalog',
		close: 'Close challenge catalog',
		start: 'Start',
		resume: 'Resume',
		resumeVersion: 'Resume version {version}',
		restart: 'Restart',
		startCurrent: 'Start current',
		confirmReplacement: 'Confirm replacement',
		cancel: 'Cancel',
		shareCode: 'Share code',
		importCode: 'Import code',
		copyCode: 'Copy code for {title}',
		copySuccess: 'Share code copied.',
		copyFailure: 'Unable to copy the share code.',
		retry: 'Retry',
		olderVersionConfirmation: 'Starting the current version replaces the active older run.',
		importReplacementConfirmation: 'Replace the active run?',
		startReplacementConfirmation: 'Starting this challenge replaces the active run.',
		best: 'Best',
		noBest: 'No ranked result yet',
		priorVersion: 'Prior version result',
		dayLimit: '{days} day limit',
		allowedContent: '{cities} city, {stores} store type, {products} product',
		challengeDetails: 'Challenge details',
		restartChallenge: 'Restart challenge',
		catalog: 'Challenge catalog',
		returnSandbox: 'Return to sandbox',
		abandon: 'Abandon challenge',
		confirmAbandon: 'Confirm abandon'
	},
	scenarioStatus: {
		officialSeed: 'Official seed {seed}',
		customSeed: 'Custom seed {seed}',
		ranked: 'Ranked',
		unranked: 'Unranked',
		activeVersion: 'Active version {active} (current version {current})',
		versionEligibility: 'Version {version} · {eligibility}',
		day: 'Day {day} of {limit}',
		remaining: { one: '{count} day remaining', other: '{count} days remaining' },
		requiredProgress: 'Required {complete} of {total}',
		optionalProgress: 'Optional {complete} of {total}',
		projectedScore: 'Projected score {score} points',
		projectedMedal: 'Projected medal {medal}',
		deadlineRisk: {
			one: 'Deadline: {count} day remaining',
			other: 'Deadline: {count} days remaining'
		},
		conditionRisk: 'Failure risk: {distance} from boundary · {status}',
		progressAnnouncement: 'Challenge progress updated on day {day}.',
		showDetails: 'Show objective details',
		hideDetails: 'Hide objective details',
		dismiss: 'Dismiss'
	},
	scenarioObjectives: {
		heading: 'Objectives',
		required: 'Required',
		optional: 'Optional',
		requiredHeading: 'Required objectives',
		optionalHeading: 'Optional objectives',
		failuresHeading: 'Failure conditions',
		actualTarget: 'Actual {actual} · Target {target}',
		contributors: 'Contributors',
		noContributors: 'No contributing records',
		reportContributor: 'Day {day} report',
		status: {
			pending: 'Pending',
			satisfied: 'Satisfied',
			missed: 'Missed',
			inactive: 'Inactive',
			triggered: 'Triggered'
		},
		windows: {
			current: 'Current value',
			runToDate: 'Run to date',
			trailingReports: 'Trailing {count} reports',
			fixedReportDays: 'Report days {start}–{end}'
		}
	},
	scenarioResults: {
		title: 'Challenge results',
		points: '{score} points',
		bronze: 'Bronze',
		silver: 'Silver',
		gold: 'Gold',
		noMedal: 'No medal',
		outcome: {
			completed: 'Challenge completed',
			failed: 'Challenge failed',
			abandoned: 'Challenge abandoned'
		},
		newBest: 'New best recorded',
		bestUnchanged: 'Best unchanged',
		nextMedal: '{points} points to {medal}',
		deadlineNotTriggered: 'Deadline not triggered: day {day} of {limit}',
		deadlineTriggered: 'Deadline triggered on day {day}',
		announcement: '{outcome} with {score} points.',
		close: 'Close results'
	},
	scenarioDiagnostics: {
		invalidBuiltIn: 'Invalid built-in challenge: {detail}',
		malformedShareCode: 'Malformed share-code format.',
		unknownScenario: 'Unknown challenge.',
		unsupportedVersion: 'Unsupported challenge version.',
		invalidSeed: 'Invalid challenge seed.',
		checksumMismatch: 'Share-code checksum does not match.',
		invalidDefinition: 'The challenge definition is invalid.',
		setupInvariantFailed: 'The challenge setup could not be created.',
		staleDefinition: 'This challenge version is unavailable.',
		persistenceReadFailed: 'The challenge could not be loaded.',
		persistenceWriteFailed: 'The challenge could not be saved.',
		missingRun: 'The active challenge run is unavailable.',
		forbiddenCommand: 'That action is unavailable in this challenge.',
		forbiddenContent: 'That content is unavailable in this challenge.',
		invalidCommand: 'That action is not valid for the current state.',
		terminalRun: 'This challenge run has already ended.'
	},
	scenarioModifiers: {
		importCostMultiplier: 'Import costs ×{multiplier}'
	},
	placement: {
		chooseHighlightedTile: 'Choose a highlighted tile to build.',
		chooseResourceTile: 'Choose a highlighted {resource} tile to build.',
		retail: {
			unknownCityTile: 'Unknown city tile',
			storeLimitReached: 'Store limit reached',
			requiresCash: 'Requires {amount} cash',
			occupiedLocation: 'Occupied location',
			lockedLocation: 'Locked location',
			roadLocation: 'Road location',
			riverLocation: 'River location',
			noValidTiles: 'No valid tiles'
		},
		industry: {
			lockedUntilRetail: 'Open a retail store to unlock construction.',
			unknownBuildingType: 'Unknown industrial building type',
			requiresCash: '{buildingName} requires {amount} cash.',
			noValidTiles: 'No free tile in this city fits this building.',
			noValidResourceTiles: 'No free {resource} tile left in this city.'
		}
	},
	dailyResult: {
		title: 'Daily result',
		empty: 'No completed-day results yet',
		dayCompletedResult: 'Day {day} completed result',
		vsDay: 'vs Day {day}',
		currentCash: 'Current cash',
		explanation: {
			operatingProfitCashFall:
				'Operating income was positive, but cash still fell. External imports are reflected in operating cash flow; loan activity is reflected in financing cash flow — see the recorded bridge above.',
			neutral:
				"Operating income measures the day's performance; net cash change is how much cash actually moved."
		},
		contributors: {
			title: 'Recorded cash contributors',
			// Cash-direction wording: each label names a cash movement, so the
			// signed amount on the row is expected and cannot collide with the
			// unsigned activity totals shown under the same names on Reports.
			importSpend: 'Import spend',
			principalRepayment: 'Principal repayment',
			interestPayment: 'Interest payment',
			loanProceeds: 'Loan proceeds'
		}
	},
	openingGuidance: {
		heading: 'Opening guidance',
		reason: {
			cashRisk: 'A payment was missed or cash runway is short.',
			stockRecovery: 'A shelf is short on stock — restock it to keep selling.',
			firstResult: 'Complete a day to create your first evidence.',
			resultEvidence: 'Inspect the latest completed result in Money → Daily.'
		},
		financeAction: 'Open Finance',
		stockAction: 'Open store',
		dailyResultAction: 'Open Money → Daily',
		dismiss: 'Dismiss'
	},
	cashRecovery: {
		heading: 'Cash recovery',
		reason: 'Cash is running out. These steps can stop the slide:',
		steps: {
			restock: 'Restock empty shelves',
			assignIdleStaff: {
				one: 'Assign {count} idle staff member to a short-staffed store',
				other: 'Assign {count} idle staff members to short-staffed stores'
			},
			finance: 'Borrow or refinance in Finance',
			releaseIdleStaff: {
				one: 'Release {count} idle staff member',
				other: 'Release {count} idle staff members'
			},
			reviewPayroll: 'Cut payroll in Staff',
			pauseRoutes: {
				one: 'Pause {count} active route',
				other: 'Pause {count} active routes'
			}
		},
		dismiss: 'Dismiss'
	}
} as const;

type StringifyMessages<T> = T extends string
	? string
	: T extends Record<string, unknown>
		? { [K in keyof T]: StringifyMessages<T[K]> }
		: T;

// Shape of `en` with every leaf widened to `string`. Used by `satisfies Messages`
// on the other locale files so structural key drift (missing/extra/misnamed keys)
// fails at check time, while still allowing each locale to use its own text.
export type Messages = StringifyMessages<typeof en>;
