import type { Messages } from './en';

export const zhHant = {
	app: {
		title: 'Serpens'
	},
	topBar: {
		statusBar: '狀態列',
		day: '第 {day} 天',
		cash: '現金',
		alerts: '警示',
		noAlerts: '沒有警示',
		alertCount: {
			one: '{count} 則警示',
			other: '{count} 則警示'
		},
		alertsList: '警示列表'
	},
	frame: {
		bar: {
			label: '主列',
			build: '建設',
			stores: '商店',
			staff: '員工',
			supply: '供應',
			money: '金錢',
			badgeLabel: '{label}（{alerts}）'
		},
		goals: {
			complete: '公司目標全部完成'
		},
		cash: {
			change: '最近日報變動：{change}'
		},
		alerts: {
			groupLabel: '{message}（{count}）',
			moreLabel: '顯示 {count} 則隱藏警示',
			hiddenList: '隱藏的警示',
			effectsLabel: '生效中的效果：{count}',
			back: '返回',
			daysLeft: {
				one: '{label}（剩餘 {count} 天）',
				other: '{label}（剩餘 {count} 天）'
			}
		},
		time: {
			label: '時間控制',
			nextDelivery: '下次補貨：第 {day} 天'
		}
	},
	gameMenu: {
		menu: '選單',
		mapView: '地圖檢視',
		language: '語言',
		saves: '存檔',
		views: {
			retail: '零售',
			industry: '工業',
			world: '世界'
		}
	},
	controlDesk: {
		group: '控制台',
		build: '建設',
		management: '管理',
		shortcuts: '快捷鍵',
		pause: '暫停',
		resume: '繼續',
		simulationSpeed: '模擬速度',
		advanceDay: '推進一天',
		timeLockedHint: '開設一家店鋪後時間才會開始流動。',
		saveReadPendingHint: '創業前正在檢查存檔…',
		saveReadFailedHint: '創業前必須讀取存檔。請重試，或從「存檔」恢復找到的存檔。',
		retrySaveRead: '重試讀取存檔'
	},
	audioSettings: {
		group: '音效設定',
		title: '音效',
		bgm: 'BGM',
		music: '音樂',
		musicVolume: '音樂音量',
		sfx: 'SFX',
		effects: '音效',
		effectsVolume: '音效音量'
	},
	buildMenu: {
		dialog: '建設選單',
		close: '關閉建設選單',
		unavailable: '不可用',
		cityEyebrow: {
			retail: '零售城市',
			industry: '工業城市'
		},
		title: {
			retail: '建設零售',
			industry: '建設工業'
		},
		retail: {
			buildArchetype: '建設{name}',
			setupRevenue: '設置成本 {setup} | 營運成本 {rent}/天 | 員工到位營收 {revenue}/天',
			rangeFormat: '{min}–{max}',
			validTiles: {
				one: '{count} 個可用地塊',
				other: '{count} 個可用地塊'
			},
			noOptions: '沒有可建設的零售建築'
		},
		industry: {
			filter: {
				chain: '產業鏈',
				allShort: '全部',
				allProducts: '篩選：全部商品',
				selected: '篩選：{name}',
				clear: '清除商品篩選',
				dialog: '商品鏈篩選',
				title: '商品篩選',
				close: '關閉商品鏈篩選',
				search: '搜尋商品',
				allProductsLabel: '全部商品',
				allBuildings: '全部工業建築',
				chainBuildings: {
					one: '{count} 個鏈條建築',
					other: '{count} 個鏈條建築'
				},
				noChain: '尚無對應的工業鏈',
				noMatches: '找不到符合的商品'
			},
			supplyAdvisor: '供應顧問 - 我該蓋什麼？',
			buildType: '建設{name}',
			starter: '起步',
			costOperating: '成本 {cost} | 營運費 {operating}/天',
			recipe: '配方',
			moreProducers: '{producer} +{count}',
			needsProducer: '需要 {producer}',
			needsResource: '需要 {resource} 資源地塊',
			railHint: '物料只能經由鐵路運送：請把每座生產建築連到下一座建築或倉庫。',
			noOptions: '沒有可建設的工業建築'
		}
	},
	tileInspector: {
		onShift: '當值',
		details: '詳情',
		ariaLabel: '地塊檢視器',
		close: '關閉地塊檢視器',
		selectTile: '選擇一個城市地塊',
		tileHeading: '地塊 {x}, {y}',
		storeVitals: '店鋪指標',
		revenuePerDay: '每日營收',
		storeResult: {
			label: '店鋪營業損益',
			day: '第 {day} 天',
			scopeSummary: '此結果包含的項目',
			scopeIncluded: '僅採計此店鋪報告的毛利、店鋪營運成本與庫存損失。',
			scopeExcluded: '外部進口以及共用的薪資、生產、物流與融資成本不包含在此店鋪結果內。'
		},
		stockHealth: '庫存健康度',
		staffMorale: '員工士氣',
		level: '等級 {level} / {max}',
		upgradeCard: {
			heading: '店鋪升級',
			levelTransition: '等級 {from} → {to}',
			cost: '費用 {cost}',
			revenueMultiplier: '營收 ×{before} → ×{after}',
			unlocksProduct: '解鎖{product}',
			staffCapacity: '員工上限 {before} → {after}',
			staffing:
				'人力需求 經理 {beforeManagers} + 一般 {beforeGeneral} → 經理 {afterManagers} + 一般 {afterGeneral}',
			nextMilestone: '下一個里程碑：等級 {level} 解鎖{product}'
		},
		upgrade: '升級 - {cost}',
		maxLevel: '最高等級',
		notEnoughCash: '現金不足。',
		upgradeStatus: {
			success: '升級完成。',
			reviewStockSupply: '檢查{product}庫存與補給',
			unchanged: '等級已是最新。',
			notApplied: '升級未生效。'
		},
		openDetails: '開啟詳細 ▸',
		tileStats: '地塊資訊',
		demand: '需求',
		rent: '租金',
		footTraffic: '人流',
		customerFit: '客群匹配'
	},
	industryTileInspector: {
		demolish: '拆除建築',
		confirmDemolish: '確定拆除此建築？建築內的緩衝庫存將被丟棄，且不予退款。共享庫存與鐵路將保留。',
		utilization: '最近產能利用率',
		recentOutput: '最近產量',
		baseUpkeep: '每日基本維護費',
		cityShipping: '城市運輸',
		routeCount: '{count} 條路線',
		addRoute: '新增路線',
		routeNeedsCity: '開放另一座工業城市以新增路線',

		ariaLabel: '工業地塊檢視器',
		close: '關閉工業地塊檢視器',
		emptyTitle: '工業地塊',
		noTileSelected: '未選擇地塊',
		eyebrow: '工業地塊',
		heading: '工業地塊 {x}, {y}',
		statsAria: '工業地塊資訊',
		unknown: '未知',
		none: '無',
		terrain: '地形',
		resource: '資源',
		coordinates: '座標',
		access: '可用狀態',
		locked: '未解鎖',
		open: '可使用',
		detailsAria: '工業建築詳情',
		statusLabel: '狀態',
		producedTotal: '累計產量',
		importedInputs: '進口投入量',
		blockedDays: '停擺天數',
		level: '等級 {level} / {max}',
		output: '{multiplier}× 產出',
		upgrade: '升級 - {cost}',
		maxLevel: '最高等級',
		notEnoughCash: '現金不足。',
		lastProduction: '最近一次生產',
		noOutputYet: '尚未有產出',
		buffer: '緩衝庫存',
		noBufferMaterials: '緩衝庫存中沒有物料',
		warehouseBuilding: '倉庫建築',
		cityInventorySummary: '{cityName}城市庫存',
		currentCityInventory: '目前城市庫存（最近一次補貨後）',
		cityInventoryMaterials: '城市庫存物料',
		cityInventoryZeroCapacity: '城市庫存容量為 0。',
		cityInventoryEmpty: '城市庫存為空。',
		cityInventoryOverflow: '城市庫存溢出：{units} 單位。',
		capacity: '容量',
		used: '已使用',
		overflowUnits: '溢出單位',
		overflowCost: '溢出成本',
		linkIssue: {
			noWarehouse: '此城市沒有倉庫：建造倉庫前，產出無處可去。',
			railDisconnected: '未以鐵路連接：產出無法送達倉庫或下一座建築。',
			buildWarehouse: '建造倉庫',
			buildRail: '從這裡鋪設鐵路'
		},
		unknownBuildingType: '未知的工業建築類型',
		status: {
			idle: '閒置',
			produced: '已生產',
			'imported-inputs': '已進口投入',
			stalled: '停滯（緩衝已滿）',
			blocked: '受阻'
		}
	},
	railBuild: {
		toolbar: '建設鐵路',
		pickOrigin: '請選擇起點建築。',
		pickDestination: '可選擇經由點，或直接選擇目的地建築。',
		confirm: '新增 {cells} 格 · {cost}'
	},
	railSegmentInspector: {
		eyebrow: '鐵路',
		title: '鐵路區段',
		cells: '格數',
		level: '等級',
		capacity: '每日容量',
		utilization: '昨日使用率',
		upgrade: '升級（{cost}）',
		demolish: '拆除（+{refund}）',
		pickSegment: '交會點 — 選擇區段',
		atMaxLevel: '最高等級',
		notEnoughCash: '現金不足。',
		cannotDemolish: '所有格均為共享交會點 — 無法拆除。'
	},
	logisticsRouteInspector: {
		ariaLabel: '物流航線檢視器',
		close: '關閉物流航線檢視器',
		eyebrow: '物流航線',
		summary: '航線摘要',
		endpoints: '起點與目的地',
		material: '材料',
		state: '狀態',
		condition: '運作狀況',
		schedule: '排程',
		frequency: '頻率',
		leadTime: '運輸天數',
		nextDispatch: '下次派出',
		capacity: '每次運輸容量',
		transportCostPerUnit: '每單位運輸費',
		everyDays: '每 {days} 天',
		days: '{days} 天',
		day: '第 {day} 天',
		latestAttempt: '最近運輸嘗試',
		noLatestAttempt: '尚無運輸嘗試記錄。',
		destinationNeed: '目的地需求',
		attemptCapacity: '嘗試容量',
		dispatchedQuantity: '派出數量',
		unusedCapacity: '未使用容量',
		unmetDestinationNeed: '未滿足的目的地需求',
		attemptTransportCost: '嘗試運輸費',
		operationalTotals: '營運累計',
		utilization: '歷史使用率',
		utilizationNote: '相對於實際運輸容量。',
		delivered: '已交付',
		inTransit: '運輸中',
		transportCost: '運輸費',
		manageRoute: '管理航線',
		effectiveCapacity: '每次運輸實際容量',
		daysChanged: '{from} 天 → {to} 天',
		currencyRange: '{from} → {to}',
		dispatchSuspension: '事件暫停',
		dispatchSuspended: '因事件暫停',
		modifierImpactsTitle: '事件對此運輸的影響'
	},
	worldMap: {
		revenuePerDay: '{revenue}/日',
		stockHeld: '庫存 {stock}',
		resources: '資源',
		buildings: '建築',
		peakDemand: '最高需求',
		storeCapacity: '店鋪名額',
		specialties: '特色商品',
		ariaLabel: '世界地圖',
		cities: '城市列表',
		routes: '物流航線',
		routesShort: '航線',
		routeSummary: '{origin} → {destination} · {material} · {state} · {condition}',
		cityDetails: '城市詳情',
		closeCityDetails: '關閉城市詳情',
		cityEyebrow: {
			retail: '零售城市',
			industry: '工業城市'
		},
		selectionPending: '目前的挑戰操作完成前無法切換城市。',
		selectionUnavailable: '此挑戰無法切換城市。',
		openForCash: '花費 {cash} 開啟',
		latestDeliveryTitle: '最近的工業城市間運輸',
		latestDeliveryRow: '第 {day} 天抵達 · {material} {quantity} 單位 · {origin} → {destination}'
	},
	savePanel: {
		dismiss: '關閉存檔',
		dialog: '存檔',
		eyebrow: '遊戲資料',
		title: '存檔',
		close: '關閉',
		autoSection: '自動存檔',
		autoSave: '自動存檔',
		autoChip: 'AUTO',
		noAutoSave: '尚未有自動存檔。',
		resume: '繼續',
		createSection: '建立存檔槽',
		newSlot: '新存檔槽',
		slotName: '存檔槽名稱',
		saveSlot: '儲存',
		manualSection: '手動存檔槽',
		manualSlots: '手動存檔',
		load: '載入',
		overwrite: '覆寫',
		delete: '刪除',
		noManualSlots: '尚未有手動存檔槽。',
		droppedRecords: {
			one: '有 {count} 筆存檔記錄無法讀取，已略過。',
			other: '有 {count} 筆存檔記錄無法讀取，已略過。'
		},
		storeCount: {
			one: '{count} 間店',
			other: '{count} 間店'
		},
		autoSlotDetails: '第 {day} 天 · {storeCount} · {updatedAt}',
		manualSlotDetails: '第 {day} 天 · {city} · {storeCount} · {updatedAt}',
		newGameSection: '新遊戲',
		newGameHint: '清除目前的遊戲並返回開店畫面。自動存檔會保留到下一間店開幕為止。',
		newGame: '新遊戲',
		confirmNewGame: '確認新遊戲',
		cancelNewGame: '取消'
	},
	decisionQueue: {
		title: '決策佇列',
		empty: '今天沒有緊急決策。',
		expiresDay: '第 {day} 天到期',
		kind: {
			event: '目錄事件',
			system: '系統通知'
		},
		eventProvenance: '來源事件: {eventTitle} · {eventId} · 實例 {instanceId}'
	},
	activeModifiers: {
		title: '生效中的修正效果',
		empty: '目前沒有生效中的修正效果。',
		remainingDays: {
			one: '剩餘 {days} 天',
			other: '剩餘 {days} 天'
		}
	},
	policyPanel: {
		compactValues: {
			pricing: { discount: '折扣', competitive: '競爭', standard: '標準', premium: '高價' },
			inventory: { lean: '精簡', balanced: '均衡', generous: '充足' },
			staffing: { minimal: '最低', efficient: '高效', service: '服務' },
			marketing: { none: '無', awareness: '品牌', promotions: '促銷', loyalty: '忠誠' },
			service: { speed: '速度', balanced: '均衡', highTouch: '關懷' }
		},
		title: '政策',
		scopeLabel: '政策範圍',
		targetLabel: '政策目標',
		scopes: {
			company: '公司',
			city: '城市',
			store: '店鋪'
		},
		selectedScope: '{scope}：{target}',
		parent: '上層：{value}',
		provenance: {
			company: '公司政策',
			city: '城市覆寫',
			store: '店鋪覆寫',
			explicit: '明確覆寫（{source}）',
			inherited: '繼承自 {source}'
		},
		inheritField: '繼承{field}',
		resetScope: '重設範圍'
	},
	reportsPanel: {
		dayRange: '第 {start}–{end} 日',
		perDay: '/日',
		shortDays: '{days}日',
		byStore: '按店鋪',
		byProduct: '按商品',
		chart: { title: '營收與成本', cost: '成本', window: '報表期間' },
		title: '報表',
		modifierImpacts: {
			title: '最近一天的修正效果影響',
			source: '來源: {source}',
			affectedIds: '受影響 ID: {ids}',
			multiplier: '乘數: ×{multiplier}',
			resolvedMultiplier: '有效彙總乘數: ×{multiplier}',
			baselineCost: '基準成本: {cost}',
			actualCost: '實際四捨五入成本: {cost}',
			applications: '套用次數: {count}'
		},
		modifierLifecycle: {
			title: '最近一天的修正效果生命週期',
			source: '來源: {source}',
			status: {
				activated: '狀態: 已啟用',
				replaced: '狀態: 已取代',
				expired: '狀態: 已到期'
			},
			replacedBy: '取代者: {modifierId}'
		},
		metrics: {
			margin: '毛利率',
			customers: '顧客數',
			spoilage: '耗損',
			latestDailyResult: '最新每日結果',
			operatingIncome: '營業利益',
			operatingCashFlow: '營業現金流',
			financingCashFlow: '融資現金流',
			netCashChange: '現金淨變動',
			revenue: '營收',
			cashAfter: '結束現金',
			principalBorrowed: '借入本金',
			principalRepaid: '償還本金',
			interestPaid: '已付利息',
			interestAccrued: '應計利息',
			interestCapitalized: '資本化利息',
			refinancedPrincipal: '再融資本金',
			endingPrincipal: '期末本金',
			payroll: '薪資',
			imports: '外部進口',
			inventoryLoss: '庫存損失費用',
			productionImports: '生產外部進口',
			warehouseOverflow: '城市庫存溢出',
			railShipments: '鐵路出貨',
			sevenDayNet: '7 日淨利',
			thirtyDayNet: '30 日淨利',
			sevenDayOperatingCashFlow: '7 日營業現金流',
			thirtyDayOperatingCashFlow: '30 日營業現金流'
		},
		productPressure: {
			title: '商品壓力證據',
			empty: '沒有商品壓力記錄。',
			freshness: '新鮮度：{percent}%',
			waste: '浪費：{units} 單位（{value}）',
			shrink: '耗損：{units} 單位（{value}）',
			shrinkSingular: '耗損：{units} 單位（{value}）',
			stockout: '缺貨損失需求：{units} 單位',
			obsolescence: '過時：需求 {percent}',
			markdown: '降價：{amount}',
			basePrice: '基準價格：{price}',
			effectivePrice: '有效價格：{price}',
			inventoryLoss: '庫存損失費用：{amount}'
		},
		brandPerformance: {
			title: '品牌表現',
			empty: '沒有品牌表現證據。',
			unitsSold: '售出數量：{units}',
			revenue: '營收：{amount}',
			grossMargin: '毛利：{amount}',
			reputationAdjustment: '{storeName} 品牌聲譽反應：{adjustment}'
		},
		market: {
			title: '市場快照',
			playerShare: '自家市佔：{share}',
			shareDelta: '市佔變化：{delta}',
			noPriorShare: '沒有先前市佔',
			strongestRival: '最強競爭者：{competitorId} · {competitorName}',
			currentProfile: '目前競爭者資料：{profile}',
			rivalShare: '競爭者市佔：{share}',
			rivalAttraction: '競爭者吸引力：{attraction} · 事件倍率：×{multiplier}',
			noRival: '沒有競爭者證據。'
		},
		inventory: {
			productionCloseTitle: '生產結束時庫存（零售補貨前）',
			reportDay: '報表日 {day}',
			productionCloseUnavailable: '生產結束時的城市庫存無法使用。',
			productionCloseEmpty: '沒有生產結束時的城市庫存記錄。',
			currentTitle: '目前城市庫存（最近一次補貨後）',
			currentUnavailable: '目前城市庫存無法使用。',
			currentEmpty: '沒有目前城市庫存記錄。',
			citySummary: '{cityName}：已使用 {used} / {capacity} 城市庫存。',
			cityOverflow: '城市庫存溢出：{units} 單位（{cost}）。'
		},
		attribution: {
			title: '按城市歸屬的流動',
			empty: '沒有可用的按城市歸屬流動。',
			unknownCity: '未知城市',
			production: '生產 — {cityName}：{units} 單位',
			productionUnavailable: '生產歸屬無法使用：{units} 單位',
			consumption: '消耗 — {cityName}：{units} 單位',
			consumptionUnavailable: '消耗歸屬無法使用：{units} 單位',
			localSupply: '本地供應 — {sourceCityName} → {retailCityName}：{units} 單位',
			localSupplyUnavailable: '本地供應歸屬無法使用 — {retailCityName}：{units} 單位',
			externalImports: '外部進口 — {retailCityName}：{units} 單位',
			externalImportsUnavailable: '外部進口歸屬無法使用：{units} 單位'
		},
		logistics: {
			title: '最近一天的物流',
			arrivalsTitle: '到達',
			attemptsTitle: '定期航線運輸嘗試',
			noArrivals: '今天沒有到達記錄。',
			noAttempts: '今天沒有定期航線運輸嘗試記錄。',
			deliveredUnits: '已交付單位：{units}',
			scheduledTransportCost: '排定運輸費：{cost}',
			arrival:
				'{transferId} · {originCityName} → {destinationCityName} · {materialName} · {units} 單位',
			attemptRoute: '{routeId} · {originCityName} → {destinationCityName} · {materialName}',
			destinationNeed: '目的地需求：{units}',
			attemptCapacity: '嘗試容量：{units}',
			dispatchedQuantity: '派出數量：{units}',
			unusedCapacity: '未使用容量：{units}',
			unmetDestinationNeed: '未滿足目的地需求：{units}',
			utilization: '使用率：{value}',
			transportCost: '運輸費：{cost}',
			destinationFull: '目的地已滿',
			recoveriesTitle: '修正效果回復'
		},
		dailyWarnings: '每日警告',
		empty: '尚未有報表。推進第一天後會產生結果。'
	},
	scorecard: {
		title: '評分卡',
		profitScoreHint: '按每日營運現金流（含進貨支出）計算的 0–100 滾動分數。',
		lastOperatingCashFlow: '第 {day} 天營業現金流：{amount}'
	},
	managerDelegationPanel: {
		title: '經理委任',
		description: '為經理角色員工設定有限的工作手冊。',
		empty: '沒有經理角色員工。',
		assignment: '實體分派：{store}',
		unassigned: '未分派',
		enabled: '已啟用',
		disabled: '已停用',
		enabledFor: '啟用 {name} 的委任',
		scope: '範圍',
		scopeFor: '{name} 的委任範圍',
		target: '目標',
		targetFor: '{name} 的委任目標',
		playbook: '工作手冊',
		playbookFor: '{name} 的工作手冊',
		scopes: {
			city: '城市',
			store: '店鋪'
		},
		playbooks: {
			'protect-margin': '守住利潤率',
			'protect-availability': '守住供應率',
			'grow-market-share': '擴大市場份額',
			'stabilize-cash': '穩定現金流',
			'prefer-local-supply': '優先本地供應'
		},
		authority: '權限',
		authorityFor: '{name} 的{domain}權限',
		authorities: {
			pricing: '定價',
			inventory: '庫存',
			staffing: '人力配置',
			supply: '供應'
		},
		remove: '移除委任',
		history: {
			title: '最近的行動歷史',
			empty: '沒有經理行動記錄。',
			notApplied: '未套用',
			none: '無',
			outcomes: {
				applied: '已套用',
				overridden: '已覆寫',
				rejected: '已拒絕',
				'out-of-authority': '超出權限'
			},
			reasons: {
				'margin-below-threshold': '利潤率低於門檻',
				'availability-pressure': '供應壓力',
				'staff-capacity-pressure': '人力容量壓力',
				'market-position-low': '市場地位偏低',
				'negative-operating-cash-flow': '營業現金流為負',
				'better-local-supply': '更好的本地供應',
				'conflict-lost': '衝突中落敗',
				'authority-disabled': '權限已停用',
				'transition-rejected': '轉換已拒絕'
			},
			changes: {
				policy: '{field}：{before} → {proposed}（套用：{applied}）',
				inventory: '{product}：{before} → {proposed}（套用：{applied}）',
				supply: '供應：{before} → {proposed}（套用：{applied}）'
			}
		}
	},
	staffPanel: {
		storeCoverage: '門市人力配置',
		hiredCountShort: '已僱用 {count} 人',
		title: '員工',
		hiredCount: '已雇用 {count} 名員工',
		candidates: '候選人',
		unassigned: '未分派',
		storeStaffing: '店鋪人力配置',
		assigned: '已分派',
		coverage:
			'{storeName}：經理 {managerAssigned}/{managerRequired}，一般 {generalAssigned}/{generalRequired}',
		coverageShort:
			'經理 {managerAssigned}/{managerRequired}，一般 {generalAssigned}/{generalRequired}',
		role: {
			manager: '經理',
			general: '一般'
		},
		metrics: {
			level: '等級',
			skill: '技能',
			morale: '士氣'
		},
		salaryPerMonth: '{salary}/月',
		hireButton: '雇用 {name}',
		assignButton: '分派',
		unassignButton: '解除分派',
		promoteButton: '升級 {name}（{cost}）',
		releaseButton: '解僱 {name}',
		confirmRelease: '要解僱 {name} 嗎？每月 {salary} 的薪資將停止支付，且無法復原。',
		emptyCandidates: '沒有可用候選人',
		emptyUnassigned: '沒有未分派員工',
		emptyAssigned: '沒有已分派員工',
		assignment: {
			unassigned: '未分派',
			currentlyUnassigned: '目前未分派',
			currentlyAssigned: '目前分派至 {storeName}'
		},
		actionLabels: {
			hire: '雇用 {name}，{role}候選人',
			hireDuplicate: '（第 {ordinal} 位）',
			assign: '分派 {name}，{role}員工 {id}，{context}',
			assignToStore: '分派 {name}，{role}員工 {id} 至 {storeName}',
			unassign: '將 {name}，{role}員工 {id} 從 {storeName} 解除分派',
			promote: '花費 {cost} 將 {name}，{role}員工 {id} 升至等級 {level}',
			release: '解僱 {name}，{role}員工 {id}，每月節省 {salary}'
		},
		levelProgress: {
			max: '最高等級',
			xp: 'XP {current}/{required}',
			inline: '{role} · 等級 {level} · 技能 {skill} · 士氣 {morale}',
			storeInline: '{role} · 技能 {skill} · 士氣 {morale}'
		}
	},
	store: {
		defaultName: '店鋪 #{ordinal}',
		location: '{neighborhood} ({x}, {y})'
	},
	storeOverview: {
		title: '店鋪',
		dayOpen: '第 {day} 天',
		metrics: {
			revenue: '營收',
			grossMargin: '毛利',
			stock: '庫存',
			imports: '外部進口',
			staff: '員工',
			coverage: '覆蓋'
		},
		productSources: '{storeName}商品來源分布',
		warnings: '{storeName}警告',
		warehouseUnits: '本地供應 {count}',
		importedUnits: '外部進口 {count}',
		noWarnings: '目前沒有警告。'
	},
	retailSupplySources: {
		title: '零售供應來源',
		citySection: '{cityName}供應來源',
		controlLabel: '{cityName}的本地供應來源',
		controlDescription: '選擇{cityName}接收本地供應的方式。',
		importsOnly: '僅進口',
		importsOnlySummary: '僅進口。所有補貨皆由外部進口支應。',
		inventorySummary: '已使用 {used} / {capacity} 城市庫存。',
		overflow: '溢出：{units} 單位（{cost}）。',
		overflowSingular: '溢出：{units} 單位（{cost}）。',
		noOverflow: '沒有溢出。'
	},
	storeStockTable: {
		title: '{storeName}庫存',
		headings: {
			product: '商品',
			brand: '品牌',
			stock: '庫存',
			importCost: '進口成本',
			configuredPrice: '設定價格',
			sellingPrice: '售價',
			reorder: '補貨點',
			target: '目標',
			status: '狀態',
			latest: '最新'
		},
		inputLabels: {
			brand: '{categoryName}品牌',
			sellingPrice: '{categoryName}售價',
			reorderThreshold: '{categoryName}補貨門檻',
			targetStock: '{categoryName}目標庫存'
		},
		latestReport: '售出 {sold} / 錯失 {missed}',
		noReport: '沒有報表',
		effectiveLevels: '{base} → {effective}（{policy}）',
		pressure: {
			neutral: '目前沒有壓力',
			freshness: '新鮮度：{percent}%',
			waste: '浪費：{units} 單位',
			shrink: '耗損：{units} 單位',
			markdown: '降價：{amount}',
			obsolescence: '過時：需求 {percent}',
			stockout: '最近已完成日的缺貨損失：{units} 單位',
			liveStockout: '目前缺貨',
			liveReorder: '目前需要補貨',
			liveAtRisk: '補充前有缺貨風險'
		},
		evidence: {
			shelfPrice: '貨架價格：{price}',
			effectivePrice: '有效價格：{price}',
			grossMargin: '毛利：{amount}',
			freshness: '新鮮度：{percent}%',
			waste: '浪費：{units} 單位',
			shrink: '耗損：{units} 單位',
			markdown: '降價：{amount}',
			obsolescence: '過時：需求 {percent}',
			stockout: '最近已完成日的缺貨損失需求：{units} 單位'
		},
		recovery: {
			supplyAssigned: '供貨城市：{cityName}。其城市倉庫不足時，會以進口補足短缺。',
			supplyUnassigned: '此門市尚未指派供貨城市，短缺將以進口補足。',
			supplyUnavailable: '已指派的供貨城市 {cityName} 目前無法使用，短缺將以進口補足。',
			nextCheck: '下次檢查：第 {day} 天結束後、銷售結算後執行——這是排定檢查，不保證到貨。',
			cycleRisk:
				'週期警告：依已完成的報告推估，完整七天週期約可售出 {cap} 單位，下次檢查（第 {day} 天）前 {days} 個銷售日約需 {need} 單位——目前貨架庫存可能在補充前耗盡。',
			coverageUnverified:
				'七天涵蓋未經確認：此商品尚無可用的銷售報告，每週循環尚未對照實際需求檢驗。',
			eligibility: {
				'eligible-at-current-stock': '庫存低於補貨門檻，下次營業日結算檢查可進行補充。',
				'not-below-threshold':
					'庫存目前高於或等於補貨門檻，尚未符合補充資格——實際檢查在該營業日銷售結算後執行，當天銷售後若降至門檻以下，仍可能獲得補充。',
				'blocked-by-zero-threshold': '補貨門檻為 0，因此不會補充——請在此列提高補貨門檻輸入值。'
			},
			receipt:
				'最近一次收貨——第 {day} 天：由城市倉庫入庫 {warehouse} 單位、進口 {imported} 單位（{outcome}）。這是過往紀錄，目前貨架庫存可能不同。',
			receiptOutcomes: {
				'city-inventory': '由城市庫存補充',
				mixed: '由城市庫存與進口共同補充',
				'import-only': '由進口補充',
				'unassigned-import': '由進口後備機制補充',
				'source-unavailable-import': '由進口後備機制補充（供貨城市無法使用）'
			}
		},
		settingsStatus: {
			saved: '已儲存：補貨門檻 {reorder}、目標庫存 {target}。',
			savedNextCheck: '下次檢查：第 {day} 天結束後、銷售後執行。',
			unchanged: '設定未變更：補貨門檻 {reorder}、目標庫存 {target}。',
			notSaved: '庫存設定尚未儲存。'
		},
		actions: {
			manageSupplySource: '管理供貨來源',
			planSupply: '規劃供貨'
		}
	},
	storeDetail: {
		dismiss: '關閉店鋪詳情',
		eyebrow: '店鋪詳情',
		staffTitle: '{storeName}員工',
		close: '關閉',
		closeLabel: '關閉店鋪詳情',
		sections: '{storeName}區段',
		pressureSummary: {
			title: '商品壓力',
			neutral: '沒有偵測到商品壓力。',
			waste: '{productName}：浪費 {units} 單位。',
			shrink: '{productName}：耗損 {units} 單位。',
			stockout: '{productName}：最近已完成日因缺貨損失 {units} 單位需求。',
			markdown: '{productName}：降價使營收減少 {amount}。',
			obsolescence: '{productName}：過時使需求降至 {percent}。',
			freshness: '{productName}：新鮮度為 {percent}%。',
			inventoryLoss: '庫存損失費用：{amount}。'
		},
		tabs: {
			stock: '庫存',
			chain: '商品鏈',
			staff: '員工'
		}
	},
	storeProductChainPanel: {
		ariaLabel: '{storeName}商品鏈',
		categoryLabel: '商品類別',
		empty: '此店鋪類別尚無可用的本地生產鏈。'
	},
	productChainsPanel: {
		overview: '概覽',
		fullChain: '所有原料',
		ariaLabel: '商品鏈',
		eyebrow: '供應圖譜',
		advisor: '顧問',
		modeGroup: '商品鏈檢視',
		storeCategoryChains: '店鋪類別鏈',
		cityInventoryFlow: '城市庫存流向',
		scopeAria: '城市庫存範圍',
		activeIndustryInventory: '城市庫存 — {cityName}',
		activeRetailSupply:
			'{retailCityName}的本地供應 — {sourceCityName}：已使用 {used} / {capacity} 城市庫存。',
		supplyState: {
			importsOnly: '{retailCityName}供應：僅進口 — 補貨使用外部進口。',
			zeroCapacity: '{retailCityName}的本地供應 — 供應來源 {sourceCityName} 的城市庫存容量為 0。',
			emptyInventory: '{cityName}的城市庫存為空。',
			inventoryOverflow: '{cityName}的城市庫存溢出：{units} 單位（{cost}）。'
		},
		emptyCategories: '尚無具備本地生產鏈的店鋪類別。',
		emptyGraph: '沒有可用的鏈條圖。'
	},
	supplyAdvisor: {
		dismiss: '關閉供應顧問',
		dialog: '供應顧問',
		eyebrow: '工業',
		title: '供應顧問',
		close: '關閉',
		closeLabel: '關閉供應顧問',
		empty: '沒有可規劃項目。建設零售店以創造需求。',
		category: '類別',
		horizon: '預測期間',
		horizonDays: '{days} 天',
		forecastHorizon: '{days} 天證據',
		evidenceLabel: '供應規劃證據',
		evidenceKicker: '規劃證據',
		capacityLabel: '生產能力證據',
		capacityKicker: '能力',
		capacityTitle: '已安裝與可用產能',
		limitationsLabel: '規劃限制',
		limitationsTitle: '已知限制',
		recommendationLabel: '供應規劃建議',
		recommendationKicker: '可執行計畫',
		recommendationTitle: '建議的下一個行動',
		alternativesLabel: '供應規劃候選項目',
		alternativesTitle: '其他可行候選項目',
		noOp: '不操作',
		metrics: {
			demand: '有效需求',
			retailImportPrice: '零售進口價格',
			perDay: '{value} / 日',
			perUnit: '{value} / 單位',
			warehouse: '倉庫使用量 / 容量',
			logisticsWarehouse: '目前物流可見的倉庫庫存',
			buildings: '建築',
			installedCapacity: '已安裝產能',
			usableCapacity: '可用產能',
			forecastImports: '預測進口量',
			startingInventory: '起始庫存',
			endingInventory: '結束庫存',
			daysOfCover: '庫存覆蓋天數',
			projectedStockout: '預測庫存耗盡',
			notAvailable: '—'
		},
		cities: {
			label: '規劃城市脈絡',
			retail: '零售城市：{cityName}',
			supply: '供應城市：{cityName}'
		},
		demand: {
			sharedClaimants: '共享需求城市：',
			contributor: '潛在 {potential}/日 · 補貨上限 {ceiling}/日 · 有效 {effective}/日',
			clamp: '補貨上限將目標需求限制為 {ceiling}/日。'
		},
		warehouse: {
			title: '倉庫證據',
			capacity: '已使用 {used} / {capacity}；剩餘容量 {freeCapacity}。'
		},
		bottlenecks: {
			missingProducer: '缺少 {materialName} 的生產者。',
			warehouseCapacity: '倉庫容量瓶頸：溢出 {overflow} 單位；剩餘容量 {freeCapacity}。',
			railDisconnected: '{buildingName} 需要鐵路連接至 {destinationName} 才能運送 {materialName}。',
			productionCapacity: '{materialName} 的生產能力瓶頸：每天短缺 {deficit}。',
			inventoryCover: '{materialName} 的庫存約在第 {stockoutDay} 天耗盡。',
			importReliance: '進口依賴：30 天內需要 {materialName} {units} 單位。',
			none: '沒有綁定中的瓶頸。'
		},
		limitations: {
			remoteOriginProduction: '路線 {routes} 的遠端起點生產尚未建模。',
			railCapacity: '鐵路容量競爭尚未建模。',
			storeSalesCapacity: '店鋪銷售能力尚未建模。'
		},
		noOpReasons: {
			noDemand: '沒有可規劃的需求。',
			surplus: '供應已經過剩。',
			unaffordable: '沒有負擔得起的行動。',
			ineffective: '預測沒有行動能改善計畫。',
			noFeasibleAction: '沒有可行的行動。',
			actionUnavailable: '必要行動無法使用，因此沒有建議。'
		},
		economics: {
			structuralPrerequisite: '結構性前置條件 — 剩餘生產階段完成前無法提供 ROI',
			netEstimate: '30 天淨額估計：{value}',
			beforeRail: '扣除鐵路成本前：{value}',
			unavailable: '此行動無法提供 ROI 估計。',
			actionCost: '行動成本：{cost}。',
			railCostPending: '鐵路成本將在鋪設軌道時計算。',
			railRequired: '此生產者必須先連接鐵路才能使用。',
			importSavings: '30 天避免的進口支出：{value}。',
			operatingCost: '30 天營運成本：{value}。',
			inputImportCost: '30 天投入進口成本：{value}。',
			forecastOutcome:
				'預測結果（{horizon} 天），基線 → 行動：進口 {baselineImports} → {actionImports}；覆蓋 {baselineCover} → {actionCover}；庫存耗盡 {baselineStockout} → {actionStockout}。',
			shortageReduction: '30 天短缺減少：{units} 單位；庫存耗盡改善：{stockoutDays} 天。',
			logisticsOutcome:
				'物流預測，基線 → 行動：7 天配送 {baselineDelivered7} → {actionDelivered7}；30 天配送 {baselineDelivered30} → {actionDelivered30}；30 天運輸成本 {baselineTransportCost} → {actionTransportCost}。',
			afterRailProjection: '此預測僅在新生產者連接鐵路後才有效。'
		},
		candidate: {
			available: '可行且負擔得起',
			unaffordable: '目前資金無法負擔',
			infeasible: '沒有可行的放置位置'
		},
		actions: {
			buildProducer: '建設 {buildingName} 以供應 {materialName}',
			upgradeBuilding: '將 {buildingName} 升級至第 {level} 級',
			buildWarehouse: '在 {cityName} 建設倉庫',
			connectRail: '為 {materialName} 從 {originName} 連接鐵路至 {destinationName}',
			createRoute: '建立 {materialName} 路線：{originName} → {destinationName}',
			editRoute: '編輯路線 {routeId}：{fieldName} {from} → {to}',
			resumeRoute: '恢復路線 {routeId}',
			changeSupplySource: '讓 {retailCityName} 使用 {supplyCityName}',
			fields: {
				capacity: '容量',
				frequencyDays: '頻率',
				priority: '優先度'
			},
			noAction: '沒有建議的行動'
		},
		logistics: {
			label: '物流預測證據',
			kicker: '物流',
			title: '路線與抵達',
			currentWarehouse: '目前物流可見的倉庫庫存',
			warehouseValue: '{used} / {capacity}',
			inTransitTitle: '目前運輸中的庫存',
			inTransitRow: '{quantity} {materialName} 運往 {cityName}；最早於第 {day} 天抵達。',
			noInTransit: '沒有運往此供應城市的運輸中庫存。',
			routesTitle: '路線預測',
			noRoutes: '沒有影響此供應城市的路線預測。',
			routeTitle: '{originName} → {destinationName} · {materialName}',
			nextDispatch: '下次發運：第 {day} 天。',
			forecast:
				'7 天配送：{delivered7}；30 天配送：{delivered30}；30 天運輸成本：{transportCost}。',
			condition: '狀態：{condition}。',
			conditions: {
				awaitingDispatch: '等待發運',
				normal: '正常',
				destinationFull: '目的地已滿',
				originStockConstrained: '起點庫存受限',
				routeCapacityConstrained: '路線容量受限',
				routeEventSuspended: '因事件暫停',
				routePriorityConstrained: '路線優先度受限',
				routeFrequency: '路線頻率受限',
				routeLeadTime: '路線運輸時間受限',
				routePaused: '路線已暫停'
			},
			causes: {
				destinationFull: '{cityName} 沒有可供 {units} 單位使用的物流可見倉庫容量。',
				originStockConstrained: '路線 {routeId} 的起點庫存少了 {units} 單位。',
				routeCapacityConstrained: '路線 {routeId} 超出容量 {units} 單位。',
				routePriorityConstrained: '路線 {routeId} 因排在路線 {blockingRouteId} 之後而受限。',
				routeFrequency: '路線 {routeId} 無法在第 {nextArrivalDay} 天之前抵達。',
				routeLeadTime: '路線 {routeId} 首次於第 {firstArrivalDay} 天抵達。',
				routePaused: '路線 {routeId} 已暫停。',
				destinationConfiguration:
					'{retailCityName} 設定使用 {supplyCityName}；請選擇更好的來源或新增一條入站路線。'
			}
		},
		states: {
			noSupportedProducts: '沒有可供規劃的支援商品。',
			retailCityUnavailable: '零售城市無法使用。',
			supplyCityUnavailable: '供應城市無法使用。',
			unsupportedCategory: '此類別不受支援。',
			missingProducerRecipe: '此類別沒有生產配方。',
			invalidRequest: '規劃請求無效。'
		}
	},
	shortcutCheatSheet: {
		dismiss: '關閉鍵盤快捷鍵',
		dialog: '鍵盤快捷鍵',
		title: '鍵盤快捷鍵',
		close: '關閉快捷鍵',
		actions: {
			build: '切換建設選單',
			cameraPan: '平移鏡頭',
			mapViews: '零售 / 工業 / 世界檢視',
			goals: '切換目標（創業前或情境中為資金 → 每日）',
			stores: '切換店鋪',
			rules: '切換規則',
			staff: '切換員工',
			chains: '切換商品鏈',
			routes: '切換物流',
			reports: '切換報表',
			finance: '切換財務',
			events: '切換決策',
			pauseResume: '暫停或繼續時間',
			escape: '開啟選單，或關閉 / 取消',
			cheatSheet: '切換此快捷鍵表'
		}
	},
	productChainAtlas: {
		emptyNodes: '此鏈條沒有可用的圖節點。',
		warnings: '{title}警告'
	},
	mapRenderer: {
		cityMapAriaLabel: '城市地圖',
		industryMapAriaLabel: '工業地圖',
		cityMapUnavailable: '地圖渲染器無法使用。',
		industryMapUnavailable: '工業地圖渲染器無法使用。'
	},
	atlas: {
		categoryIndex: {
			ariaLabel: '商品類別索引',
			tier: 'Tier {tier}',
			metrics: '庫存 {stock} · 生產 {produced}/日 · 售出 {consumed}/日'
		},
		nodeBroadside: {
			moreMetrics: '更多指標',
			inspected: '節點',
			emptyTitle: '鏈條節點',
			empty: '選擇圖節點以檢視最新流量指標。',
			sharedProducer: '共享生產者 - 繪製在此鏈條的 {count} 個分支中。',
			metrics: {
				buildings: '建築',
				capacity: '產能',
				capacityValue: '輸出 {output} / 輸入 {input}',
				produced: '生產',
				consumed: '消耗',
				imported: '進口',
				sold: '售出',
				missed: '錯失',
				stock: '庫存'
			}
		},
		legend: {
			title: '· 路線 ·',
			healthy: '健康流向',
			shortage: '短缺'
		}
	},
	route: {
		cityPlanning: '城市規劃',
		mapEyebrow: {
			retail: '零售城市地圖',
			industry: '工業城市地圖',
			world: '世界地圖'
		},
		mapTitle: {
			world: '區域網絡'
		},
		menu: {
			management: '管理',
			managementPanels: '管理面板'
		},
		inspectors: {
			retailDetails: '地塊詳情',
			industryDetails: '工業地塊詳情'
		},
		placement: {
			status: '建造狀態',
			cancel: '取消'
		},
		controlTower: {
			eyebrow: '控制中心',
			close: '關閉',
			dismiss: '關閉{panel}',
			closePanel: '關閉{panel}',
			panelStatus: '{panel}狀態'
		},
		save: {
			errorGeneric: '存檔操作失敗',
			errorCorrupt: '存檔資料已損毀或來自不相容的版本',
			errorStorageUnavailable: '此瀏覽器無法使用存檔儲存空間',
			errorSlotNotFound: '找不到存檔槽',
			autoSavedDay: '已自動儲存第 {day} 天',
			noAutoSaveFound: '找不到自動存檔',
			loadedAutoSave: '已載入自動存檔',
			savedManualSlot: '已儲存 {name}',
			manualSlotNotFound: '找不到手動存檔槽',
			loadedManualSlot: '已載入 {name}',
			deletedManualSlot: '已刪除存檔槽'
		}
	},
	logisticsPanel: {
		title: '物流營運',
		subtitle: '在工業城市間運送材料，讓定期航線準時運作。',
		inventorySummary: '庫存使用 {used} / {capacity}。',
		sections: {
			manualTransfer: '手動運輸',
			recurringRoutes: '定期航線',
			inTransit: '運輸中',
			recentTransfers: '最近運輸',
			totals: '物流累計'
		},
		fields: {
			origin: '起點城市',
			destination: '目的地城市',
			material: '材料',
			quantity: '數量',
			capacity: '每次運輸容量',
			frequencyDays: '頻率（天）',
			leadTimeDays: '運輸天數',
			transportCostPerUnit: '每單位運輸費',
			priority: '優先順序'
		},
		actions: {
			dispatchTransfer: '派出運輸',
			createRoute: '建立航線',
			updateRoute: '儲存航線變更',
			cancelEdit: '取消編輯',
			editRoute: '編輯航線',
			pauseRoute: '暫停航線',
			resumeRoute: '恢復航線',
			reprioritizeRoute: '儲存優先順序',
			removeRoute: '移除航線'
		},
		ui: {
			freight: '運費',
			dispatch: '派送',
			from: '起點',
			to: '終點',
			qty: '數量',
			send: '送出',
			recent: '最近',
			routeSchedule: '每次 {capacity} · 每 {days} 天 · 每件 {cost}',
			quote: '運輸天數：{leadTime} 天 · 運輸費：{cost}。',
			quoteLocked: '運輸天數與運輸費由官方城市間報價決定。',
			transferSubmitted: '已派出運輸。',
			routeCreated: '已建立定期航線。',
			routeUpdated: '已更新定期航線。',
			routePaused: '已暫停定期航線。',
			routeResumed: '已恢復定期航線。',
			routeReprioritized: '已更新定期航線優先順序。',
			routeRemoved: '已移除定期航線。',
			busy: '物流操作正在進行中。',
			unavailable: '此模式無法使用物流操作。',
			failed: '物流操作失敗。',
			unchanged: '物流沒有變更。',
			noRoutes: '尚未建立定期航線。',
			noInTransit: '目前沒有運輸中的材料。',
			noTransfers: '尚未派出任何運輸。',
			noLatestAttempt: '尚無運輸嘗試記錄。',
			day: '第 {day} 天',
			arrives: '第 {day} 天抵達',
			stock: '庫存 {stock}',
			inTransit: '運輸中 {quantity}',
			utilization: '使用率 {value}',
			latestAttempt: '最近運輸嘗試',
			transferCost: '運輸費',
			delivered: '已交付',
			transported: '運輸量'
		},
		conditions: {
			'awaiting-dispatch': '等待派出',
			'destination-full': '目的地已滿',
			'origin-stock-constrained': '起點庫存受限',
			'route-capacity-constrained': '航線容量受限',
			'route-event-suspended': '因事件暫停',
			normal: '正常'
		},
		states: {
			active: '運作中',
			paused: '已暫停'
		},
		statuses: {
			'in-transit': '運輸中',
			delivered: '已交付'
		},
		sources: {
			manual: '手動運輸',
			recurringRoute: '定期航線'
		},
		failures: {
			invalidOrigin: '請選擇有效的起點城市。',
			invalidDestination: '請選擇有效的目的地城市。',
			sameCity: '起點與目的地必須是不同城市。',
			invalidMaterial: '請選擇有效的材料。',
			invalidQuantity: '請輸入正整數數量。',
			insufficientOriginStock: '起點庫存不足。',
			insufficientCash: '現金不足以支付運輸費。',
			invalidCapacity: '請輸入正整數容量。',
			invalidFrequencyDays: '請輸入正整數頻率。',
			invalidLeadTimeDays: '請輸入正整數運輸天數。',
			invalidTransportCostPerUnit: '請輸入正整數每單位運輸費。',
			invalidPriority: '請輸入不小於零的整數優先順序。',
			routeNotFound: '找不到定期航線。'
		}
	},
	financePanel: {
		title: '財務',
		metrics: {
			outstandingPrincipal: '未償還本金',
			amountDue: '應付總額',
			nextPayment: '下次付款',
			debtServiceCoverage: '債務償付覆蓋率',
			cashRunway: '現金續航',
			availableCredit: '84 天可用信用額度',
			noDebtServiceDue: '沒有到期債務服務'
		},
		credit: {
			baseApr: '基本年利率',
			adjustments: '年利率調整',
			reasons: {
				delinquentObligation: '有逾期債務',
				principalCapacityLimited: '本金額度受限',
				debtServiceCapacityLimited: '償債能力受限'
			}
		},
		failures: {
			loanNotFound: '找不到貸款',
			loanClosed: '貸款已結清',
			loanDelinquent: '貸款已逾期',
			invalidAmount: '請輸入整數金額',
			belowMinimumBorrowing: '金額低於最低借款額',
			insufficientCash: '現金不足',
			overpayment: '金額超過清償報價',
			unsupportedTerm: '不支援的貸款期限',
			unsupportedPurpose: '不支援的貸款用途',
			insufficientCredit: '信用額度不足',
			purchaseUnavailable: '無法購買',
			purchaseCostChanged: '購買成本已變更',
			cashSufficient: '現金足以支付 — 請使用現金指令'
		},
		decisionAvailability: { available: '可用', unavailable: '無法取得融資' },
		financedPurchase: {
			financeOpening: '融資開設',
			review: '檢視融資',
			purchaseCost: '購買成本',
			shortfall: '現金缺口',
			confirm: '確認融資'
		},
		transactions: {
			disbursement: '貸款撥款',
			principalPayment: '本金付款',
			interestPayment: '利息付款',
			missedPayment: '逾期付款',
			refinance: '再融資'
		},
		activity: {
			principalBorrowed: '借入本金',
			principalRepaid: '償還本金',
			interestPaid: '已付利息',
			financingCashFlow: '融資現金流'
		},
		ui: {
			outstanding: '未償本金',
			runwayCoverage: '現金續航・償債保障',
			borrow: '借款',
			loans: '貸款',
			daysShort: '{days}天',
			compactReview: '審核',
			ledger: '帳簿',
			cash: '現金',
			creditOffer: '信用方案',
			creditExplanation: '信用額度依營業現金流、債務、健康度、還款紀錄、本金餘裕與償債餘裕決定。',
			loanTerm: '貸款期限',
			finalApr: '最終年利率',
			availableCredit: '可用信用額度',
			operatingCashFlow: '營業現金流',
			principalHeadroom: '本金餘裕',
			serviceHeadroom: '償債餘裕',
			perWeek: '/週',
			borrowAmount: '借款金額',
			firstPayment: '首次付款',
			regularPayment: '一般付款',
			peakPayment: '最高付款',
			reviewBorrowing: '檢視借款',
			loansAndHistory: '貸款與歷史',
			originalPrincipal: '原始本金',
			remainingPrincipal: '剩餘本金',
			term: '期限',
			arrears: '欠款',
			noPaymentScheduled: '沒有付款排程',
			payoffQuote: '清償報價',
			repayAmount: '還款金額',
			reviewRepayment: '檢視還款',
			reviewPayoff: '檢視清償',
			refinance: '再融資',
			transactionActivity: '交易活動',
			noActivity: '尚無財務活動。',
			day: '第 {day} 天',
			confirm: '確認{action}',
			cancelReview: '取消檢視',
			dismissReview: '關閉檢視',
			borrowingConfirmed: '借款已確認。',
			repaymentConfirmed: '還款已確認。',
			payoffConfirmed: '清償已確認。',
			refinancingConfirmed: '再融資已確認。',
			busy: '已有財務操作進行中。',
			confirmationRequired: '此操作在提交前需要確認。',
			unchanged: '沒有財務變更。',
			failed: '無法完成財務操作。',
			days: '{days} 天',
			ninetyPlusDays: '90 天以上',
			apr: '年利率',
			healthAdjustment: '健康度 +{amount}',
			historyAdjustment: '歷史 +{amount}',
			principal: '本金',
			interest: '利息',
			reviewAction: '檢視{action}',
			actionBorrowing: '借款',
			actionRepayment: '還款',
			actionPayoff: '清償',
			actionRefinancing: '再融資',
			reviewSubmission: '{amount} 僅會在確認後送出。',
			refinanceReview: '以 {term} 再融資 {amount}。不包含現金套現。',
			replacementComparison:
				'替換年利率 {apr} · 首次付款 {firstPayment} · 最高付款 {peakPayment} · 不包含現金套現。'
		}
	},
	game: {
		archetypes: {
			convenience: {
				name: '便利商店',
				description: '週轉快、人流穩定，但利潤較薄且容易受到缺貨影響。',
				risks: {
					0: '缺貨',
					1: '低利潤',
					2: '高人流壓力'
				}
			},
			boutique: {
				name: '精品雜貨店',
				description: '以精選商品為主，對顧客品味與口碑波動敏感，但有較高溢價空間。',
				risks: {
					0: '流行錯配',
					1: '口碑波動',
					2: '高品質服務期待'
				}
			},
			electronics: {
				name: '電子與遊戲店',
				description: '客單價高，容易受到新品上市與流行帶動，同時也承受較高庫存風險。',
				risks: {
					0: '新品波動',
					1: '損耗失竊',
					2: '高價庫存'
				}
			},
			grocery: {
				name: '雜貨市場',
				description: '日常需求穩定，但需要處理新鮮度、品項廣度與供應複雜度。',
				risks: {
					0: '新鮮度壓力',
					1: '耗損浪費',
					2: '人力壓力'
				}
			}
		},
		products: {
			'bottled-water': '瓶裝水',
			snacks: '零食',
			'soft-drinks': '軟性飲料',
			essentials: '生活必需品',
			household: '家用用品',
			apparel: '服飾',
			'home-goods': '居家用品',
			gifts: '禮品',
			'fashion-accessories': '時尚配件',
			games: '遊戲',
			accessories: '配件',
			devices: '裝置',
			peripherals: '周邊設備',
			produce: '生鮮蔬果',
			pantry: '乾貨雜糧',
			prepared: '熟食',
			bakery: '烘焙'
		},
		materials: {
			grain: '穀物',
			salt: '鹽',
			oilseeds: '油料作物',
			water: '水',
			fruit: '水果',
			sugar: '糖',
			pulpwood: '紙漿木材',
			'chemical-feedstock': '化工原料',
			'copper-ore': '銅礦石',
			flour: '麵粉',
			'cooking-oil': '食用油',
			'filtered-water': '過濾水',
			syrup: '糖漿',
			'paper-pulp': '紙漿',
			plastic: '塑膠',
			packaging: '包裝材料',
			'cleaning-base': '清潔基底',
			'circuit-boards': '電路板',
			snacks: '零食',
			drinks: '飲料',
			essentials: '生活必需品',
			gifts: '禮品',
			'bottled-water': '瓶裝水',
			produce: '生鮮蔬果',
			pantry: '乾貨雜糧',
			'electronic-accessories': '電子配件'
		},
		industrialBuildings: {
			'grain-farm': '穀物農場',
			'salt-mine': '鹽礦',
			'oilseed-farm': '油料作物農場',
			'water-pump': '抽水站',
			'fruit-farm': '果園農場',
			'sugar-farm': '糖料作物農場',
			'pulpwood-grove': '紙漿林場',
			'chemical-feedstock-well': '化工原料井',
			'copper-mine': '銅礦',
			'flour-mill': '麵粉廠',
			'oil-press': '榨油廠',
			'water-filtration-plant': '淨水廠',
			'syrup-plant': '糖漿廠',
			'pulp-mill': '紙漿廠',
			'plastic-plant': '塑膠廠',
			'packaging-plant': '包裝廠',
			'chemical-plant': '化工廠',
			'circuit-board-plant': '電路板廠',
			'snack-factory': '零食工廠',
			'drink-bottling-plant': '飲料裝瓶廠',
			'household-goods-factory': '家用品工廠',
			'gift-workshop': '禮品工坊',
			'accessory-assembly-plant': '配件組裝廠',
			'water-bottler': '瓶裝水工廠',
			'produce-packhouse': '蔬果包裝場',
			'pantry-works': '乾貨加工廠',
			warehouse: '倉庫'
		},
		industryResources: {
			'grain-field': '穀物田',
			'salt-deposit': '鹽礦層',
			'oilseed-field': '油料作物田',
			'water-source': '水源地',
			'fruit-orchard': '果園',
			'sugar-field': '糖料作物田',
			'pulpwood-forest': '紙漿林',
			'chemical-feedstock': '化工原料地',
			'copper-deposit': '銅礦層'
		},
		neighborhoods: {
			downtown: '市中心',
			campus: '校園區',
			residential: '住宅區',
			mall: '商場區',
			transit: '交通樞紐',
			industrial: '工業區',
			suburb: '郊區',
			parkEdge: '公園邊緣'
		},
		terrain: {
			commercial: '商業地',
			residential: '住宅地',
			green: '綠地',
			transit: '交通地',
			industrial: '工業地'
		},
		tileFeatures: {
			road: '道路',
			river: '河流'
		},
		industryTerrain: {
			farmland: '農地',
			forest: '森林',
			water: '水域',
			deposit: '礦藏地',
			industrial: '工業用地',
			blocked: '不可建設'
		},
		policyFields: {
			pricing: '定價策略',
			inventory: '庫存方針',
			staffing: '人力配置',
			marketing: '行銷方向',
			service: '服務方針'
		},
		policyValues: {
			pricing: {
				discount: '折扣導向',
				competitive: '競爭定價',
				standard: '標準定價',
				premium: '高端定價'
			},
			inventory: {
				lean: '精簡庫存',
				balanced: '均衡庫存',
				generous: '寬鬆庫存'
			},
			staffing: {
				minimal: '最低人力',
				efficient: '效率優先',
				service: '服務優先'
			},
			marketing: {
				none: '不投放',
				awareness: '提升認知',
				promotions: '促銷導向',
				loyalty: '培養忠誠'
			},
			service: {
				speed: '快速服務',
				balanced: '均衡服務',
				highTouch: '高接觸服務'
			}
		},
		scoreKeys: {
			profit: '利潤分數',
			customerSatisfaction: '顧客滿意度',
			staffMorale: '員工士氣',
			marketPosition: '市場地位'
		},
		worldCities: {
			'harbor-city': {
				name: '港灣城',
				unlockRequirement: '起始零售城市',
				specialtySummary: '均衡的起始市場，日常需求穩定。'
			},
			'campus-junction': {
				name: '校園匯點',
				unlockRequirement: '擁有 2 間店或到達第 7 天。',
				specialtySummary: '學生族群密集，偏好電子產品、遊戲、配件與禮品。'
			},
			'garden-borough': {
				name: '花園自治區',
				unlockRequirement: '達到 4 間店，或在每日報表後維持正現金。',
				specialtySummary: '住宅需求強，特別適合雜貨、生活用品與便利型商品。'
			},
			'industry-city': {
				name: '工業城',
				unlockRequirement: '起始工業城市',
				specialtySummary: '起始資源分布均衡，適合展開多種加工鏈。'
			},
			'breadbasket-basin': {
				name: '糧籃盆地',
				unlockRequirement: '建造一座倉庫與一座原料生產設施。',
				specialtySummary: '以穀物、油料、水果與糖類為核心的食品供應資源盆地。'
			},
			'quarry-works': {
				name: '採石工坊區',
				unlockRequirement: '在本地生產一種高級成品材料。',
				specialtySummary: '擅長鹽、銅、化工、紙漿與包裝鏈的採掘加工工業區。'
			}
		},
		mapViews: {
			world: '世界',
			retail: '零售',
			industry: '工業'
		},
		destinations: {
			build: '建造',
			stores: '商店',
			staff: '員工',
			supply: '供應',
			money: '資金',
			goals: '目標',
			events: '事件',
			menu: '選單'
		},
		tabs: {
			stores: '商店',
			rules: '規則',
			staff: '員工',
			chains: '鏈條',
			routes: '路線',
			advisor: '顧問',
			daily: '每日',
			reports: '報表',
			finance: '財務'
		},
		loanPurposes: {
			founding: '創業貸款',
			workingCapital: '營運資金',
			emergency: '緊急資金',
			supplierCredit: '供應商信用',
			expansion: '擴張',
			refinance: '再融資'
		},
		loanStatuses: { active: '有效', delinquent: '逾期', paid: '已結清', refinanced: '已再融資' },
		loanTerms: { 28: '28 天', 56: '56 天', 84: '84 天' }
	},
	copy: {
		events: {
			cashPressure: {
				title: '現金壓力',
				context: '現金低於零。請選擇如何維持營運，同時保護品牌。',
				options: {
					'short-loan': { label: '短期貸款', description: '取得緊急營運資金，並承受獲利壓力。' },
					'cut-costs': { label: '削減成本', description: '縮減裁量支出與庫存深度，先穩定現金。' },
					'hold-course': { label: '維持原計畫', description: '避免過度反應，等待明天的銷售回升。' }
				}
			},
			expansionOpportunity: {
				title: '擴店機會',
				context: '目前利潤與現金水位穩健，開設第二間店已經具備可能性。',
				options: {
					prepare: { label: '開始準備', description: '著手勘查地點並安排展店計畫。' },
					pass: { label: '先跳過', description: '把資金集中在目前店面的營運上。' }
				}
			},
			freightDisruption: {
				title: '運輸中斷',
				context:
					'航線 {routeId}（{origin} → {destination}）的{material}運輸受到影響。請選擇如何處理此航線的配送。',
				options: {
					'accept-delay': {
						label: '接受延誤',
						description: '維持航線運作，但連續 3 天承受運送時間 +1 天與運量減少 25%。'
					},
					'charter-carriers': {
						label: '包租承運商',
						description: '立即支付 $2,000，連續 2 天運量增加 25%，但運輸成本提高 50%。'
					},
					'suspend-shipments': {
						label: '暫停出貨',
						description: '暫停此航線的所有配送，為期 2 天。'
					}
				},
				acceptDelay: {
					leadTime: '此航線的運送時間連續 3 天 +1 天。',
					capacity: '此航線的運量連續 3 天 ×0.75。'
				},
				charterCarriers: {
					capacity: '此航線的運量連續 2 天 ×1.25。',
					transportCost: '此航線的運輸成本連續 2 天 ×1.5。'
				},
				suspendShipments: {
					suspension: '此航線的配送暫停 2 天。'
				}
			},
			rivalPromotion: {
				title: '競爭對手促銷',
				context: '{competitorName} 正在 {city} 大力促銷。請選擇應對方式。',
				options: {
					'counter-promote': {
						label: '反制促銷',
						description: '花費 $1,200 反制促銷，提升市場地位。'
					},
					differentiate: {
						label: '差異化',
						description: '不跟進促銷，改為強化顧客滿意度。'
					}
				},
				modifier: '{competitorName} 的吸引力在三天內提高 18%。'
			},
			supplierTerms: {
				title: '供應條件',
				context: '供應商願意在下一次補貨前重新協商訂購條件。',
				options: {
					'negotiate-credit': {
						label: '談授信',
						description: '延後付款時點，但要接受些微毛利壓力。'
					},
					'bulk-discount': {
						label: '大量折扣',
						description: '承諾更大的訂單量，換取三天的零售進口成本九折優惠。'
					}
				},
				bulkDiscount: { modifier: '全公司的零售進口成本享三天九折優惠。' }
			}
		},
		modifiers: {
			companyTarget: '全公司的零售進口',
			competitorTarget: '競爭對手：{name}',
			removedCompetitorTarget: '競爭對手：{competitorId}（已撤出）',
			competitorAttraction: '吸引力 ×{multiplier}',
			importCostDiscount: '零售進口成本 {percent}% 折扣',
			durationDays: '持續 {days} 天',
			startsOnDay: '第 {day} 天開始',
			expiresAfterDay: '第 {day} 天結束後到期',
			replaced: '取代先前生效的修正效果。',
			expired: '修正效果已到期。',
			reportApplied: '{summary}已套用至 {count} 筆進口。',
			reportExpired: '{summary}於第 {day} 天結束後到期。',
			important: '重要',
			routeTarget: '航線：{origin} → {destination} · {material}',
			removedRouteTarget: '航線：{routeId}（已移除）',
			routeLeadTime: '運輸天數：{from} → {to} 天',
			routeCapacity: '運輸容量：{from} → {to} 單位',
			routeSuspension: '運輸暫停中',
			routeTransportCost: '每單位運輸費：{from} → {to}',
			impactLeadTime: '運輸天數：{from} 天 → {to} 天',
			impactCapacity: '運輸容量：{from} → {to}；派出數量：{fromDispatched} → {toDispatched}',
			impactSuspension: '運輸暫停：{from} → {to} 單位',
			impactTransportCost: '運輸費：{from} → {to}',
			impactSource: '來源：{source}',
			recoveryLeadTime: '航線 {routeId} 運輸天數已回復：{from} 天 → {to} 天',
			recoveryCapacity: '航線 {routeId} 運輸容量已回復：{from} → {to}',
			recoverySuspension: '航線 {routeId} 運輸已恢復。',
			recoveryTransportCost: '航線 {routeId} 每單位運輸費已回復：{from} → {to}'
		},
		decisionFailures: {
			decisionNotFound: '這項決策已無法使用。',
			optionNotFound: '這個選項已無法使用。',
			decisionExpired: '這項決策已過期。',
			financeDelinquent: '有逾期債務時無法借款。',
			financeDebtService: '目前的償債能力不足以支付這筆貸款。',
			financeCapacity: '目前的信用額度不足以支付這筆貸款。',
			effectRejected: '這項決策已無法套用。'
		},
		stockStatus: {
			healthy: '健康',
			needsImport: '需要進口',
			atRisk: '缺貨風險',
			outOfStock: '缺貨'
		},
		stockTrouble: {
			outOfStock: {
				one: '{count} 項商品缺貨',
				other: '{count} 項商品缺貨'
			},
			needsImport: {
				one: '{count} 項商品需要進口',
				other: '{count} 項商品需要進口'
			},
			atRisk: {
				one: '{count} 項商品有缺貨風險',
				other: '{count} 項商品有缺貨風險'
			}
		},
		alerts: {
			storeStock: '{storeName}: {summary}',
			decision: '決策: {title}',
			eventModifier: '生效中的修正效果: {title}',
			factoryBlocked: '{buildingName} 缺少投入原料',
			industryWarehouseMissing: '{cityName} 沒有倉庫，{buildingName} 的產出無處可去。',
			industryRailDisconnected: {
				one: '{buildingName} 沒有鐵路連到倉庫或使用其產出的建築。',
				other: '{count} 座建築沒有鐵路連接，請先從 {buildingName} 開始。'
			},
			logisticsOriginStock: '{origin} 的 {material} 庫存低於此航線所需數量。',
			logisticsRouteCapacity:
				'{origin} 至 {destination} 的 {material} 航線已達容量，仍有需求未滿足。',
			upcomingLoanPayment: '{purpose}的 {amount} 付款將於第 {day} 天到期。',
			missedLoanPayment: '{purpose}有 {amount} 的逾期付款。',
			covenantRisk: '債務償付覆蓋率為 {coverage}，低於 {threshold}。',
			lowCashRunway: '現金續航只剩 {days} 天。',
			managerException: '{managerName} 有一項委任動作需要檢查。',
			storeUnderstaffed: {
				one: '{storeName} 缺少 {count} 名員工，請到員工面板招聘或指派。',
				other: '{storeName} 缺少 {count} 名員工，請到員工面板招聘或指派。'
			}
		},
		reportWarnings: {
			stockPressure: '{storeName} 有庫存壓力',
			nearStaffCapacity: '{storeName} 接近員工容量上限',
			shortManager: '{storeName} 缺少 {count} 名經理',
			shortGeneral: '{storeName} 缺少 {count} 名一般員工',
			missedProductDemand: '{storeName} 錯失商品需求',
			reputationSlipping: '{storeName} 聲譽正在下滑',
			cashReservesLow: '現金儲備偏低'
		},
		worldCity: {
			kind: {
				retail: '零售',
				industry: '工業'
			},
			state: {
				opened: '已開放',
				revealed: '可開啟',
				locked: '未解鎖'
			},
			blockedOpeningCost: '開啟這座城市需要 {cash} 現金。',
			openedSummary: '{storeCount} 間商店 - {buildingCount} 座工業建築'
		},
		decisions: {
			progressionTierClaimed: {
				title: '里程碑達成',
				context: '達成「{tier}」：店鋪上限 +1，信用核給基準與硬上限各 +$25,000。'
			},
			cashPressure: {
				title: '現金壓力',
				context: '現金低於零。請選擇如何維持營運，同時保護品牌。',
				options: {
					'short-loan': {
						label: '短期貸款',
						description: '取得緊急營運資金，並承受獲利壓力。'
					},
					'cut-costs': {
						label: '削減成本',
						description: '縮減裁量支出與庫存深度，先穩定現金。'
					},
					'hold-course': {
						label: '維持原計畫',
						description: '避免過度反應，等待明天的銷售回升。'
					}
				}
			},
			expansionOpportunity: {
				title: '擴店機會',
				context: '目前利潤與現金水位穩健，開設第二間店已經具備可能性。',
				options: {
					prepare: {
						label: '開始準備',
						description: '著手勘查地點並安排展店計畫。'
					},
					pass: {
						label: '先跳過',
						description: '把資金集中在目前店面的營運上。'
					}
				}
			},
			supplierTerms: {
				title: '供應條件',
				context: '供應商願意在下一次補貨前重新協商訂購條件。',
				options: {
					'negotiate-credit': {
						label: '談授信',
						description: '延後付款時點，但要接受些微毛利壓力。'
					},
					'bulk-discount': {
						label: '大量折扣',
						description: '承諾更大的訂單量，以換取更好的單位成本。'
					}
				}
			},
			expansionUnavailable: {
				title: '無法擴店',
				context: '這個連鎖目前最多只能營運 {storeCap} 間店。',
				options: {}
			},
			expansionCashBlocked: {
				title: '擴店延後',
				context: '要再開一間店需要 {cash} 現金。',
				options: {}
			},
			locationUnavailable: {
				title: '地點不可用',
				blockedContext: '{reason} 無法用來展店。請改選其他城市格位。',
				genericContext: '開設新店前，請選擇一個已解鎖且未被占用的城市格位。',
				reasons: {
					locked: '未解鎖地點',
					road: '道路地點',
					river: '河川地點'
				},
				acknowledge: {
					description: '返回選址規劃。'
				},
				options: {}
			},
			industrialConstructionDelayed: {
				title: '工業建設延後',
				contexts: {
					unknownTile: '未知的工業格位。',
					unknownBuildingType: '未知的工業建築類型。',
					lockedTile: '該工業格位尚未解鎖。',
					occupiedTile: '該工業格位已被占用。',
					requiresIndustrialTile: '需要工業用格位。',
					requiresResource: '需要 {resource}。',
					requiresCash: '{buildingName} 需要 {cash} 現金。'
				},
				acknowledge: {
					description: '返回工業規劃。'
				},
				options: {}
			},
			railConstruction: {
				contexts: {
					unknownBuilding: '未知的鐵路建築。',
					crossCity: '鐵路無法跨越不同城市。',
					selfConnected: '鐵路線路需要連接兩座不同的建築。',
					noValidPath: '沒有通往目的地的有效軌道路徑。',
					alreadyConnected: '這些建築物已經由鐵路連接。',
					requiresCash: '鋪設這段鐵路需要 {cost}，但你只有 {cash}。',
					segmentAtMaxLevel: '此鐵路區段已達最高等級。',
					unknownSegment: '未知的鐵路區段。',
					tileHasRail: '此格位已鋪設鐵路。'
				}
			},
			worldCity: {
				cityUnavailable: {
					title: '城市不可用',
					context: '未知的城市。'
				},
				notAvailableYet: {
					title: '這座城市尚未開放',
					context: '開放條件：{requirement}'
				},
				openingDelayed: {
					title: '城市開放延後',
					context: '開啟這座城市需要 {cash} 現金。'
				},
				acknowledge: {
					description: '返回世界地圖。'
				},
				options: {}
			},
			acknowledge: {
				label: '知道了',
				description: '返回營運規劃。'
			}
		},
		productChainGraph: {
			title: {
				warehouseFlow: '城市庫存流向',
				productChain: '{label}鏈'
			},
			warehouseNode: '城市庫存',
			nodeStats: {
				recipe: '{buildings} 棟 · 每日 {output}',
				stock: '庫存 {stock}'
			},
			health: {
				healthy: '健康',
				watch: '注意',
				shortage: '短缺',
				'no-local-capacity': '無本地產能',
				'no-report': '尚無報表'
			},
			emptyReason: {
				noWarehouseData: '目前還沒有城市庫存或每日報表。',
				noLocalChain: '此商品類別目前還沒有本地生產鏈。'
			},
			warnings: {
				noDailyReport: '目前還沒有每日報表，因此無法顯示最新流向。',
				noProductionRecipe: '找不到 {materialName} 的生產配方。'
			},
			edges: {
				in: '每日流入 {quantity}',
				out: '每日流出 {quantity}',
				produced: '每日生產 {actual} · 每循環 {required}',
				used: '每日使用 {actual} · 每循環 {required}',
				producedImported: '每日生產 {actual} · 每循環 {required} · 外部進口',
				usedImported: '每日使用 {actual} · 每循環 {required} · 外部進口'
			},
			bottlenecks: {
				healthy: '{label} 正在本地順暢流動。',
				watch: '{label} 庫存低於最新下游用量。',
				shortage: '{label} 今天依賴外部進口或出現本地短缺。',
				noLocalCapacity: '{label} 沒有已建置的本地生產設施。',
				noReport: '{label} 尚無最新日流量資料。',
				warehouseNoCapacity: '沒有可用的城市庫存容量。',
				warehouseOverflow: '{quantity} 單位正在城市庫存溢出。',
				warehouseAvailable: '城市庫存容量仍有空間。'
			}
		}
	},
	progression: {
		panel: {
			title: '公司發展',
			bookValue: '公司帳簿價值',
			nextMilestone: '下一個里程碑：{tier}',
			reward:
				'達成獎勵：店面額度 +{storeSlots}，信用核給基準 +{credit}，信用硬上限 +{creditBound}。提高可能的信用額度，不保證核貸金額。',
			completeHeading: '階梯全部達成',
			claimedOnDay: '最終階層已於第 {day} 天領取',
			lastClaimed: '最近領取：{tier} — 第 {day} 天',
			peakBookValue: '公司帳簿價值峰值：{value}',
			storeCap: '目前店面上限：{cap}'
		},
		tiers: {
			'local-shop': {
				title: '在地小店',
				description: '開出第二間店，讓公司價值超越創業規模。'
			},
			'neighborhood-chain': {
				title: '社區連鎖',
				description: '跨多個開放城市經營升級後的連鎖店。'
			},
			'regional-supplier': {
				title: '區域供應商',
				description: '以區域規模配送在地生產的基本商品。'
			},
			'multi-city-operator': {
				title: '多城市營運者',
				description: '在區域內大多數城市經營升級後的店鋪。'
			},
			'market-leader': {
				title: '市場領導者',
				description: '以全區域最強的公司價值領導市場。'
			}
		},
		goals: {
			localShopStoreCount: '經營 {target} 間店鋪',
			localShopPeakBookValue: '將已回報的公司帳面價值峰值提升到 {target}',
			neighborhoodChainStoreCount: '經營 {target} 間店鋪',
			neighborhoodChainMaxStoreLevel: '將一間店鋪升級到等級 {target}',
			neighborhoodChainOpenedCities: '開放 {target} 個城市（含兩個起始城市）',
			regionalSupplierOpenedCities: '開放 {target} 個城市',
			regionalSupplierLocalUnits: '配送 {target} 個門市有販售的在地生產單位',
			multiCityOperatorStoreCount: '經營 {target} 間店鋪',
			multiCityOperatorOpenedCities: '開放 {target} 個城市',
			multiCityOperatorMaxStoreLevel: '將一間店鋪升級到等級 {target}',
			marketLeaderStoreCount: '經營 {target} 間店鋪',
			marketLeaderPeakBookValue: '將已回報的公司帳面價值峰值提升到 {target}',
			marketLeaderProfitableOperatingMonth:
				'達成「多城市營運者」後，連續 30 天的營業現金流與營業利益合計皆為正值'
		}
	},
	scenarioDefinitions: {
		firstProfit: {
			title: '首次獲利',
			summary: '將小商店轉為獲利：累計淨收入高於零，並連續三份正收益報告。',
			briefing: '累計淨收入必須以正數作結，且最近三份報告連續為正收益。現金低於零即失敗。',
			strategyHint:
				'以已完成結果與目前警告作為證據檢視，官方種子下須將價格與服務調整至高於不作為基準，方能獲得金牌。',
			objectives: { cumulativeNetIncome: '賺取累計淨收入', positiveIncomeStreak: '維持連續正收益' },
			failures: { negativeCash: '避免現金為負' }
		},
		importSqueeze: {
			title: '進口壓力',
			summary: '在進口成本上升時維持獲利。',
			briefing: '完成進口週期並守住利潤。',
			strategyHint: '謹慎規劃訂單並避免過量庫存。',
			objectives: { completedImportCycles: '完成進口週期', cumulativeNetIncome: '賺取累計淨收入' },
			failures: { negativeCash: '避免現金為負' }
		},
		localLifeline: {
			title: '在地生命線',
			summary: '建立韌性的在地供應鏈。',
			briefing: '以在地生產商品供應商店。',
			strategyHint: '平衡生產能力與零售需求。',
			objectives: { localUnits: '供應在地商品', localShare: '達成在地供應占比' },
			failures: { negativeCash: '避免現金為負' }
		},
		debtTurnaround: {
			title: '債務翻身',
			summary: '在期限前償還沉重的創業貸款。',
			briefing: '在準時繳付每週分期之下，將總債務降至目標以下。分期違約或現金為負即失敗。',
			strategyHint: '先顧利潤再還款：高級定價能支應還款，但補貨週仍會吃掉現金。',
			objectives: { debtBelowThreshold: '將總債務降至目標以下' },
			failures: {
				negativeCash: '避免現金為負',
				missedInstallment: '絕不延誤貸款分期'
			}
		},
		freshMarket: {
			title: '鮮蔬市集',
			summary: '大量販售生鮮蔬果，同時將報廢佔流出量的比例壓低。',
			briefing:
				'賣出大量生鮮，並讓報廢的生鮮佔「已售加報廢」總流出量的比例維持在低位。現金為負即失敗。',
			strategyHint: '生鮮到貨十天後就會報廢，訂貨請以一週為度：訂太多變成廢棄，訂太少錯失商機。',
			objectives: {
				produceSold: '大量販售生鮮',
				produceWasteShare: '維持低生鮮報廢比例'
			},
			failures: { negativeCash: '避免現金為負' }
		},
		rivalNextDoor: {
			title: '隔壁的勁敵',
			summary: '在當地對手競爭下守住生鮮市占率，同時維持商店獲利。',
			briefing:
				'對手已進駐你的城市。在完整的近期報告視窗內，讓加權生鮮市占率維持在目標之上，並保持累積淨利為正。現金為負即失敗。',
			strategyHint:
				'留意每日市場報告：定價、人力與備貨都會影響你相鄰對手的吸引力。只要追趕視窗補滿，後來居上仍算數。',
			objectives: {
				marketShareFloor: '讓生鮮市占率維持在目標之上',
				positiveOperatingPerformance: '保持累積淨利為正'
			},
			failures: { negativeCash: '避免現金為負' }
		},
		twoCitySupplyRun: {
			title: '雙城物資運補',
			summary: '在期限前建立從工業城到豐饒盆地的定期供水路線。',
			briefing:
				'豐饒盆地已開設倉庫但沒有水源。請在第 21 天前以定期路線運送至少 150 單位的水。手動派車被禁止，只有定期路線才算數，且運輸天數與運費由官方城市間報價決定。現金轉負即失敗。',
			strategyHint:
				'打開物流面板，建立從工業城到豐饒盆地的定期路線，並調整運量讓倉庫存量儘早送達。工業城的倉庫開局即滿，供水泵會在路線運走庫存、騰出容量後，才透過鐵路走廊補充該倉庫庫存。',
			objectives: {
				deliverWaterUnits: '以定期路線將水送達豐饒盆地'
			},
			failures: { negativeCash: '避免現金轉負' }
		}
	},
	scenarioCatalog: {
		title: '挑戰目錄',
		close: '關閉挑戰目錄',
		start: '開始',
		resume: '繼續',
		resumeVersion: '繼續版本 {version}',
		restart: '重新開始',
		startCurrent: '開始目前版本',
		confirmReplacement: '確認取代',
		cancel: '取消',
		shareCode: '分享代碼',
		importCode: '匯入代碼',
		copyCode: '複製 {title} 的代碼',
		copySuccess: '已複製分享代碼。',
		copyFailure: '無法複製分享代碼。',
		retry: '重試',
		olderVersionConfirmation: '開始目前版本會取代進行中的舊版挑戰。',
		importReplacementConfirmation: '要取代進行中的挑戰嗎？',
		startReplacementConfirmation: '開始此挑戰會取代進行中的挑戰。',
		best: '最佳',
		noBest: '尚無排名結果',
		priorVersion: '舊版結果',
		dayLimit: '{days} 天期限',
		allowedContent: '{cities} 個城市、{stores} 種商店、{products} 種商品',
		challengeDetails: '挑戰詳情',
		restartChallenge: '重新開始挑戰',
		catalog: '挑戰目錄',
		returnSandbox: '返回沙盒',
		abandon: '放棄挑戰',
		confirmAbandon: '確認放棄'
	},
	scenarioStatus: {
		officialSeed: '官方種子 {seed}',
		customSeed: '自訂種子 {seed}',
		ranked: '計入排名',
		unranked: '不計排名',
		activeVersion: '進行中版本 {active}（目前版本 {current}）',
		versionEligibility: '版本 {version} · {eligibility}',
		day: '第 {day} 天，共 {limit} 天',
		remaining: { one: '剩餘 {count} 天', other: '剩餘 {count} 天' },
		requiredProgress: '必要 {complete}/{total}',
		optionalProgress: '選擇 {complete}/{total}',
		projectedScore: '預計分數 {score} 分',
		projectedMedal: '預計獎牌 {medal}',
		deadlineRisk: { one: '期限：剩餘 {count} 天', other: '期限：剩餘 {count} 天' },
		conditionRisk: '失敗風險：距界線 {distance} · {status}',
		progressAnnouncement: '已更新第 {day} 天的挑戰進度。',
		showDetails: '顯示目標詳情',
		hideDetails: '隱藏目標詳情',
		dismiss: '關閉'
	},
	scenarioObjectives: {
		heading: '目標',
		required: '必要',
		optional: '選擇',
		requiredHeading: '必要目標',
		optionalHeading: '選擇目標',
		failuresHeading: '失敗條件',
		actualTarget: '目前 {actual} · 目標 {target}',
		contributors: '貢獻項目',
		noContributors: '沒有貢獻記錄',
		reportContributor: '第 {day} 天報告',
		status: {
			pending: '進行中',
			satisfied: '已達成',
			missed: '未達成',
			inactive: '未觸發',
			triggered: '已觸發'
		},
		windows: {
			current: '目前數值',
			runToDate: '挑戰至今',
			trailingReports: '最近 {count} 份報告',
			fixedReportDays: '報告日 {start}–{end}'
		}
	},
	scenarioResults: {
		title: '挑戰結果',
		points: '{score} 分',
		bronze: '銅牌',
		silver: '銀牌',
		gold: '金牌',
		noMedal: '無獎牌',
		outcome: {
			completed: '挑戰完成',
			failed: '挑戰失敗',
			abandoned: '挑戰已放棄'
		},
		newBest: '刷新最佳成績',
		bestUnchanged: '最佳成績未變',
		nextMedal: '距離{medal}還差 {points} 分',
		deadlineNotTriggered: '未觸及期限：第 {day} 天，共 {limit} 天',
		deadlineTriggered: '第 {day} 天觸及期限',
		announcement: '{outcome}，獲得 {score} 分。',
		close: '關閉結果'
	},
	scenarioDiagnostics: {
		invalidBuiltIn: '內建挑戰無效：{detail}',
		malformedShareCode: '分享代碼格式錯誤。',
		unknownScenario: '未知的挑戰。',
		unsupportedVersion: '不支援的挑戰版本。',
		invalidSeed: '挑戰種子無效。',
		checksumMismatch: '分享代碼校驗碼不符。',
		invalidDefinition: '挑戰定義無效。',
		setupInvariantFailed: '無法建立挑戰。',
		staleDefinition: '此挑戰版本無法使用。',
		persistenceReadFailed: '無法載入挑戰。',
		persistenceWriteFailed: '無法儲存挑戰。',
		missingRun: '進行中的挑戰無法使用。',
		forbiddenCommand: '此挑戰不允許這項操作。',
		forbiddenContent: '此挑戰不允許這項內容。',
		invalidCommand: '此操作對目前狀態無效。',
		terminalRun: '此挑戰已結束。'
	},
	scenarioModifiers: { importCostMultiplier: '進口成本 ×{multiplier}' },
	placement: {
		chooseHighlightedTile: '請選擇已高亮的地塊來建設。',
		chooseResourceTile: '請選擇已高亮的 {resource} 地塊來建設。',
		retail: {
			unknownCityTile: '未知的城市地塊',
			storeLimitReached: '已達商店上限',
			requiresCash: '需要 {amount} 現金',
			occupiedLocation: '位置已被占用',
			lockedLocation: '位置尚未解鎖',
			roadLocation: '道路位置',
			riverLocation: '河川位置',
			noValidTiles: '沒有可用地塊'
		},
		industry: {
			lockedUntilRetail: '先開設零售店才能解鎖建設。',
			unknownBuildingType: '未知的工業建築類型',
			requiresCash: '{buildingName} 需要 {amount} 現金。',
			noValidTiles: '此城市已沒有適合這座建築的空地塊。',
			noValidResourceTiles: '此城市已沒有空的 {resource} 地塊。'
		}
	},
	dailyResult: {
		title: '每日結果',
		empty: '尚未有已完成日的結果',
		dayCompletedResult: '第 {day} 天完成結果',
		vsDay: '與第 {day} 天比較',
		currentCash: '目前現金',
		explanation: {
			operatingProfitCashFall:
				'營業利益為正，但現金仍減少。外部進口反映於營業現金流；借款活動反映於融資現金流——請參閱上方已記錄的橋接明細。',
			neutral: '營業利益衡量當日表現；現金淨變動則是實際進出的現金。'
		},
		contributors: {
			title: '已記錄的現金影響項目',
			importSpend: '進口支出',
			principalRepayment: '本金償還',
			interestPayment: '利息支付',
			loanProceeds: '借款所得'
		}
	},
	openingGuidance: {
		heading: '開店指引',
		reason: {
			cashRisk: '有款項逾期或現金餘裕不足。',
			stockRecovery: '有貨架缺貨，請補貨以維持銷售。',
			firstResult: '完成一天，建立第一份證據。',
			resultEvidence: '在資金 → 每日檢視最新完成結果。'
		},
		financeAction: '開啟財務',
		stockAction: '開啟商店',
		dailyResultAction: '開啟資金 → 每日',
		// Session-hide semantics (the card re-arms on reload), not a dialog close.
		dismiss: '隱藏'
	},
	cashRecovery: {
		heading: '現金周轉',
		reason: '現金即將用盡。以下步驟可以止住下滑：',
		steps: {
			restock: '補滿空貨架',
			assignIdleStaff: {
				one: '將 {count} 名閒置員工指派到人手不足的店鋪',
				other: '將 {count} 名閒置員工指派到人手不足的店鋪'
			},
			finance: '在財務借款或再融資',
			releaseIdleStaff: {
				one: '解僱 {count} 名閒置員工',
				other: '解僱 {count} 名閒置員工'
			},
			reviewPayroll: '在員工頁削減薪資支出',
			pauseRoutes: {
				one: '暫停 {count} 條運作中的路線',
				other: '暫停 {count} 條運作中的路線'
			}
		},
		dismiss: '隱藏'
	}
} as const satisfies Messages;
