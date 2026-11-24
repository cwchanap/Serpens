import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render as renderComponent } from 'vitest-browser-svelte';
import IndustryTileInspector from './IndustryTileInspector.svelte';
import { getIndustryTilesByResource } from '$lib/game/industry';
import { createI18n } from '$lib/i18n';
import { createNewGame } from '$lib/game/state';
import { openWorldCity } from '$lib/game/world';
import type {
	CityInventory,
	GameState,
	IndustrialBuilding,
	IndustryTile,
	WorldCityId
} from '$lib/game/types';

function openCity(game: GameState, cityId: WorldCityId): GameState {
	return openWorldCity(
		{
			...game,
			cash: 1_000_000,
			world: {
				...game.world,
				revealedCityIds: game.world.revealedCityIds.includes(cityId)
					? game.world.revealedCityIds
					: [...game.world.revealedCityIds, cityId]
			}
		},
		cityId
	);
}

function warehouseBuilding(
	tile: IndustryTile,
	id = 'industry-building-city-inventory'
): IndustrialBuilding {
	return {
		id,
		level: 1,
		typeId: 'warehouse',
		cityId: tile.cityId,
		tileId: tile.id,
		mapX: tile.x,
		mapY: tile.y,
		status: 'idle',
		lastProduction: [],
		producedTotal: 0,
		importedInputTotal: 0,
		blockedDays: 0,
		inventory: {}
	};
}

function withCityInventory(
	game: GameState,
	cityId: string,
	inventory: Omit<CityInventory, 'cityId'>
): GameState {
	return {
		...game,
		cityInventories: [
			...(game.cityInventories ?? []).filter((candidate) => candidate.cityId !== cityId),
			{ cityId: cityId as WorldCityId, ...inventory }
		]
	};
}

describe('IndustryTileInspector', () => {
	// These use renderComponent directly: the file's render() helper opens the
	// production-log popover, which sits over the notice's button.
	describe('rail and warehouse link notice', () => {
		function pumpSetup(withWarehouse: boolean) {
			const baseGame = createNewGame('convenience', 20260512);
			const city = baseGame.industryCities[0]!;
			const waterTile = getIndustryTilesByResource(city, 'water-source')[0]!;
			const pump: IndustrialBuilding = {
				...warehouseBuilding(waterTile, 'industry-building-pump'),
				typeId: 'water-pump'
			};
			const warehouseTile = city.tiles.find(
				(candidate) =>
					candidate.terrain === 'industrial' &&
					!candidate.locked &&
					Math.abs(candidate.x - waterTile.x) > 4
			)!;
			const game: GameState = {
				...baseGame,
				industrialBuildings: withWarehouse ? [pump, warehouseBuilding(warehouseTile)] : [pump]
			};
			return { game, pump, waterTile };
		}

		it('offers a warehouse when the city has nowhere to send output', async () => {
			expect.assertions(2);
			const { game, pump, waterTile } = pumpSetup(false);
			const onBuildWarehouse = vi.fn();

			renderComponent(IndustryTileInspector, {
				game,
				tile: waterTile,
				building: pump,
				i18n: createI18n('en'),
				onClose: vi.fn(),
				onBuildWarehouse,
				onBuildRailFrom: vi.fn()
			});

			await expect
				.element(page.getByTestId('industry-link-issue'))
				.toHaveTextContent(
					'No warehouse in this city: output has nowhere to go until you build one.'
				);
			await page.getByRole('button', { name: 'Build warehouse' }).click();
			expect(onBuildWarehouse).toHaveBeenCalledTimes(1);
		});

		it('starts rail from the building when a warehouse exists but is not linked', async () => {
			expect.assertions(2);
			const { game, pump, waterTile } = pumpSetup(true);
			const onBuildRailFrom = vi.fn();

			renderComponent(IndustryTileInspector, {
				game,
				tile: waterTile,
				building: pump,
				i18n: createI18n('en'),
				onClose: vi.fn(),
				onBuildWarehouse: vi.fn(),
				onBuildRailFrom
			});

			await expect
				.element(page.getByTestId('industry-link-issue'))
				.toHaveTextContent(
					'Not linked by rail: output cannot reach a warehouse or the next building.'
				);
			await page.getByRole('button', { name: 'Build rail from here' }).click();
			expect(onBuildRailFrom).toHaveBeenCalledWith('industry-building-pump');
		});

		it('shows the notice without a button when the fix is unavailable', async () => {
			expect.assertions(2);
			const { game, pump, waterTile } = pumpSetup(true);

			renderComponent(IndustryTileInspector, {
				game,
				tile: waterTile,
				building: pump,
				i18n: createI18n('en'),
				onClose: vi.fn()
			});

			await expect.element(page.getByTestId('industry-link-issue')).toBeVisible();
			expect(
				page.getByTestId('industry-link-issue').element().querySelectorAll('button')
			).toHaveLength(0);
		});
	});

	it('shows actual capacity use and opens a quoted output route', async () => {
		const game = openCity(createNewGame('convenience', 20260512), 'breadbasket-basin');
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			...warehouseBuilding(tile),
			typeId: 'grain-farm',
			lastProduction: [
				{ cityId: 'industry-city', materialId: 'grain', quantity: 15, value: 15, source: 'local' }
			]
		};
		const onAddRoute = vi.fn();
		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn(),
			onAddRoute
		});
		await expect
			.element(page.getByLabelText('Capacity use · last production: 50%', { exact: true }))
			.toBeVisible();
		await expect
			.element(page.getByLabelText('Output · last production: 15', { exact: true }))
			.toBeVisible();
		await page.getByRole('button', { name: 'Add route', exact: true }).click();
		expect(onAddRoute).toHaveBeenCalledWith({
			originCityId: 'industry-city',
			destinationCityId: 'breadbasket-basin',
			materialId: 'grain',
			capacity: 30,
			frequencyDays: 1,
			priority: 0,
			leadTimeDays: 2,
			transportCostPerUnit: 2
		});
	});
	it('does not offer an invalid route when there is only one industrial city', async () => {
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		render(IndustryTileInspector, {
			game,
			tile,
			building: { ...warehouseBuilding(tile), typeId: 'grain-farm' },
			i18n: createI18n('en'),
			onClose: vi.fn(),
			onAddRoute: vi.fn()
		});
		await expect
			.element(page.getByRole('button', { name: 'Add route', exact: true }))
			.toBeDisabled();
	});

	it('shows empty industry tile stats without construction controls or product filters', async () => {
		expect.assertions(9);
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;

		render(IndustryTileInspector, {
			game,
			tile,
			building: null,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect
			.element(page.getByRole('heading', { name: `Industry Tile ${tile.x}, ${tile.y}` }))
			.toBeVisible();
		await expect.element(page.getByText('Terrain')).toBeVisible();
		await expect.element(page.getByText('Grain Field')).toBeVisible();
		await expect.element(page.getByRole('heading', { name: 'Build' })).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: /build grain farm/i }))
			.not.toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /filter:/i })).not.toBeInTheDocument();
		await expect.element(page.getByLabelText(/search products/i)).not.toBeInTheDocument();
		await expect.element(page.getByText('Search products')).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('dialog', { name: /confirm industrial build/i }))
			.not.toBeInTheDocument();
	});

	it('renders building details and material thumbnails with asset sources', async () => {
		expect.assertions(8);
		const baseGame = createNewGame('convenience', 20260512);
		const warehouseTile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, warehouseTile.cityId, {
			materials: { snacks: 42 }
		});
		const warehouseBuilding: IndustrialBuilding = {
			id: 'industry-building-warehouse',
			level: 1,
			typeId: 'warehouse',
			cityId: warehouseTile.cityId,
			tileId: warehouseTile.id,
			mapX: warehouseTile.x,
			mapY: warehouseTile.y,
			status: 'idle',
			lastProduction: [
				{
					cityId: 'industry-city',
					materialId: 'snacks',
					quantity: 8,
					value: 120,
					source: 'local'
				}
			],
			producedTotal: 8,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile: warehouseTile,
			building: warehouseBuilding,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect
			.element(page.getByTestId('industry-building-thumbnail-warehouse'))
			.toHaveAttribute('src', '/assets/game/industry/buildings/warehouse.png');
		const buildingDetails = page.getByLabelText('Industrial building details');
		const buildingDetailsElement = document.querySelector(
			'section[aria-label="Industrial building details"]'
		);
		const detailValues = Array.from(buildingDetailsElement?.querySelectorAll('dd') ?? []).map(
			(element) => element.textContent?.trim()
		);
		expect(buildingDetailsElement?.textContent).toContain('Status');
		expect(buildingDetailsElement?.textContent).toContain('Produced total');
		expect(buildingDetailsElement?.textContent).toContain('Imported inputs');
		expect(buildingDetailsElement?.textContent).toContain('Blocked days');
		expect(detailValues).toEqual(['Idle', '8', '0', '0']);
		await expect
			.element(page.getByTestId('industry-production-material-snacks'))
			.toHaveAttribute('src', '/assets/game/industry/materials/snacks.png');
		await expect.element(buildingDetails.getByText(/snacks: 8/i)).toBeVisible();
	});

	it('shows building level and fires upgrade callback', async () => {
		expect.assertions(2);
		const onUpgradeBuilding = vi.fn();
		const game = {
			...createNewGame('convenience', 20260512),
			cash: 999_999
		};
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const buildingId = 'industry-building-upgrade-test';
		const building: IndustrialBuilding = {
			id: buildingId,
			level: 1,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn(),
			onUpgradeBuilding
		});

		const level = page.getByText(/Level 1 \/ 10/i);
		await expect.element(level).toBeInTheDocument();
		const button = page.getByRole('button', { name: /Upgrade/i });
		await button.click();
		expect(onUpgradeBuilding).toHaveBeenCalledWith(buildingId);
	});

	it('combines upgrade permission with level and affordability constraints', async () => {
		expect.assertions(3);
		const onUpgradeBuilding = vi.fn();
		const game = { ...createNewGame('convenience', 20260512), cash: 999_999 };
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-capability-test',
			level: 1,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn(),
			onUpgradeBuilding,
			canUpgradeBuilding: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		await expect.element(page.getByRole('button', { name: /upgrade/i })).toBeDisabled();
		await expect.element(page.getByText('Unavailable in this challenge.')).toBeVisible();
		expect(onUpgradeBuilding).not.toHaveBeenCalled();
	});

	it('guards onUpgradeBuilding when a click is dispatched on a disabled upgrade button', async () => {
		expect.assertions(1);
		const onUpgradeBuilding = vi.fn();
		const game = { ...createNewGame('convenience', 20260512), cash: 999_999 };
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-guard-test',
			level: 1,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn(),
			onUpgradeBuilding,
			canUpgradeBuilding: false,
			disabledReason: 'Unavailable in this challenge.'
		});

		// A programmatic click still reaches the onclick handler, which must
		// bail out via the `if (upgradeAllowed) return` guard.
		const button = await page.getByRole('button', { name: /upgrade/i }).element();
		button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(onUpgradeBuilding).not.toHaveBeenCalled();
	});

	it('shows Max level button text and hides the cash hint at MAX_BUILDING_LEVEL', async () => {
		expect.assertions(3);
		const game = { ...createNewGame('convenience', 20260512), cash: 1_000_000 };
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-max',
			level: 10,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Level 10 \/ 10/i)).toBeInTheDocument();
		const button = page.getByRole('button', { name: /Max level/i });
		await expect.element(button).toBeDisabled();
		await expect.element(page.getByText('Not enough cash.')).not.toBeInTheDocument();
	});

	it('shows the cash hint when the building can upgrade but cash is insufficient', async () => {
		expect.assertions(3);
		const game = { ...createNewGame('convenience', 20260512), cash: 0 };
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-broke',
			level: 2,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Level 2 \/ 10/i)).toBeInTheDocument();
		const button = page.getByRole('button', { name: /Upgrade/i });
		await expect.element(button).toBeDisabled();
		await expect.element(page.getByText('Not enough cash.')).toBeVisible();
	});

	it('displays the throughput multiplier scaled by building level', async () => {
		expect.assertions(2);
		const game = { ...createNewGame('convenience', 20260512), cash: 1_000_000 };
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-throughput',
			level: 3,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Level 3 \/ 10/i)).toBeInTheDocument();
		// throughput = 1 + 0.2 * (level - 1) = 1.4 at level 3
		await expect.element(page.getByText('1.4× output')).toBeVisible();
	});

	it('hides the upgrade section for warehouse buildings (no recipe)', async () => {
		expect.assertions(3);
		const game = { ...createNewGame('convenience', 20260512), cash: 1_000_000 };
		const warehouseTile = game.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse-norecipe',
			level: 1,
			typeId: 'warehouse',
			cityId: warehouseTile.cityId,
			tileId: warehouseTile.id,
			mapX: warehouseTile.x,
			mapY: warehouseTile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile: warehouseTile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Level 1 \/ 10/i)).toBeInTheDocument();
		await expect.element(page.getByRole('button', { name: /Upgrade/i })).not.toBeInTheDocument();
		await expect.element(page.getByText(/× output/)).not.toBeInTheDocument();
	});

	it('shows warehouse capacity and material totals for a warehouse building', async () => {
		expect.assertions(4);
		const baseGame = createNewGame('convenience', 20260512);
		const tile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, tile.cityId, {
			materials: { snacks: 42, drinks: 18 }
		});
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse',
			level: 1,
			typeId: 'warehouse',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game: { ...game, industrialBuildings: [building] },
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		const warehouseSummary = page.getByLabelText('Industry City city inventory');

		await expect
			.element(warehouseSummary.getByRole('heading', { name: 'Warehouse building' }))
			.toBeVisible();
		await expect.element(warehouseSummary.getByText('200')).toBeVisible();
		await expect.element(warehouseSummary.getByText('60')).toBeVisible();
		await expect.element(warehouseSummary.getByText(/snacks: 42/i)).toBeVisible();
	});

	it('shows Locked access for a locked industry tile', async () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260512);
		const lockedTile = game.industryCities[0]!.tiles.find((candidate) => candidate.locked)!;

		render(IndustryTileInspector, {
			game,
			tile: lockedTile,
			building: null,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect
			.element(
				page.getByRole('heading', { name: `Industry Tile ${lockedTile.x}, ${lockedTile.y}` })
			)
			.toBeVisible();
		const stats = page.getByLabelText('Industry tile stats');
		await expect.element(stats.getByText('Locked', { exact: true })).toBeVisible();
	});

	it('renders an unknown building type fallback when the typeId is unrecognized', async () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260512);
		const tile = game.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const building: IndustrialBuilding = {
			id: 'industry-building-unknown',
			level: 1,
			typeId: 'nonexistent-type' as IndustrialBuilding['typeId'],
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText('Unknown building type')).toBeVisible();
		await expect.element(page.getByRole('button', { name: /Upgrade/i })).not.toBeInTheDocument();
	});

	it('shows an empty city inventory state when the selected warehouse city has no materials', async () => {
		expect.assertions(1);
		const baseGame = createNewGame('convenience', 20260512);
		const tile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, tile.cityId, {
			materials: {}
		});
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse-empty',
			level: 1,
			typeId: 'warehouse',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText('City inventory is empty.')).toBeVisible();
	});

	it('falls back to a labelled name for an unrecognized city inventory material id', async () => {
		expect.assertions(1);
		const baseGame = createNewGame('convenience', 20260512);
		const tile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, tile.cityId, {
			materials: { 'mystery-goods': 7 } as unknown as CityInventory['materials']
		});
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse-mystery',
			level: 1,
			typeId: 'warehouse',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Mystery Goods: 7/i)).toBeVisible();
	});

	it('falls back to a labelled name for an unrecognized production material id', async () => {
		expect.assertions(1);
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-mystery-production',
			level: 1,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [
				{
					cityId: 'industry-city',
					materialId: 'mystery-goods' as never,
					quantity: 5,
					value: 30,
					source: 'local'
				}
			],
			producedTotal: 5,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Mystery Goods: 5/i)).toBeVisible();
	});

	it('shows No tile selected when no tile is provided', async () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260512);

		render(IndustryTileInspector, {
			game,
			tile: null,
			building: null,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByRole('heading', { name: 'Industry tile' })).toBeVisible();
		await expect.element(page.getByText('No tile selected')).toBeVisible();
	});

	it('reconciles building details when rerendered with the same building id but changed data', async () => {
		expect.assertions(3);
		const game = { ...createNewGame('convenience', 20260512), cash: 999_999 };
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-rerender',
			level: 1,
			typeId: 'grain-farm',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		const result = render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/Level 1 \/ 10/i)).toBeInTheDocument();

		await result.rerender({
			game,
			tile,
			building: { ...building, level: 3, producedTotal: 42, status: 'produced' },
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		const buildingDetails = page.getByLabelText('Industrial building details');
		await expect.element(page.getByText(/Level 3 \/ 10/i)).toBeInTheDocument();
		// Scope to the building details section so the produced-total reconciliation
		// is verified against the updated row rather than an unrelated "42" text.
		await expect
			.element(buildingDetails.getByRole('definition').filter({ hasText: /^42$/ }))
			.toBeVisible();
	});

	it('reconciles selected city inventory materials when rerendered with changed quantities', async () => {
		expect.assertions(2);
		const baseGame = createNewGame('convenience', 20260512);
		const tile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, tile.cityId, {
			materials: { snacks: 10 }
		});
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse-rerender',
			level: 1,
			typeId: 'warehouse',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		const result = render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/snacks: 10/i)).toBeVisible();

		await result.rerender({
			game: {
				...game,
				cityInventories: game.cityInventories!.map((inventory) =>
					inventory.cityId === tile.cityId ? { ...inventory, materials: { snacks: 99 } } : inventory
				)
			},
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText(/snacks: 99/i)).toBeVisible();
	});

	it('treats an undefined selected city inventory material quantity as zero', async () => {
		expect.assertions(1);
		const baseGame = createNewGame('convenience', 20260512);
		const tile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, tile.cityId, {
			materials: { snacks: undefined } as unknown as CityInventory['materials']
		});
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse-undefined',
			level: 1,
			typeId: 'warehouse',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText('City inventory is empty.')).toBeVisible();
	});

	it('renders a localized fixed label outside English', async () => {
		expect.assertions(2);
		const game = createNewGame('convenience', 20260512);

		render(IndustryTileInspector, {
			game,
			tile: null,
			building: null,
			i18n: createI18n('ja'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText('タイル未選択')).toBeVisible();
		await expect.element(page.getByText('No tile selected')).not.toBeInTheDocument();
	});

	it('shows empty buffer state when inventory has no positive quantities', async () => {
		expect.assertions(1);
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-empty-buffer',
			level: 1,
			typeId: 'flour-mill',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: { grain: 0, flour: 0 }
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText('No materials buffered')).toBeVisible();
	});

	it('renders non-empty buffer rows with icons, excluding zeros, in id order', async () => {
		expect.assertions(6);
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-buffer',
			level: 1,
			typeId: 'flour-mill',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'produced',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			// grain inserted before flour to verify alphabetical sorting (not Object.entries order); zero snacks must be excluded.
			inventory: { grain: 12, flour: 8, snacks: 0 }
		};

		const { rerender } = render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		const bufferList = page.getByRole('list', { name: 'Buffer' });
		const rows = bufferList.getByRole('listitem');
		await expect.element(rows.nth(0)).toHaveTextContent(/Flour: 8/);
		await expect.element(rows.nth(1)).toHaveTextContent(/Grain: 12/);
		await expect
			.element(page.getByTestId('industry-buffer-material-flour'))
			.toHaveAttribute('src', '/assets/game/industry/materials/flour.png');
		await expect
			.element(page.getByTestId('industry-buffer-material-grain'))
			.toHaveAttribute('src', '/assets/game/industry/materials/grain.png');
		await expect
			.element(page.getByTestId('industry-buffer-material-snacks'))
			.not.toBeInTheDocument();

		await rerender({
			game,
			tile,
			building: { ...building, inventory: { flour: 3, grain: 12 } },
			i18n: createI18n('en'),
			onClose: vi.fn()
		});
		await expect.element(page.getByText(/Flour: 3/)).toBeVisible();
	});

	it('uses only the selected warehouse building city inventory', async () => {
		expect.assertions(5);
		let game = openCity(createNewGame('convenience', 20260512), 'breadbasket-basin');
		game = {
			...game,
			cityInventories: game.cityInventories.map((inventory) =>
				inventory.cityId === 'industry-city'
					? {
							...inventory,
							materials: { snacks: 999 }
						}
					: inventory.cityId === 'breadbasket-basin'
						? {
								...inventory,
								materials: { snacks: 33, drinks: 2 }
							}
						: inventory
			)
		};
		const tile = game.industryCities
			.find((city) => city.id === 'breadbasket-basin')!
			.tiles.find((candidate) => candidate.terrain === 'industrial' && !candidate.locked)!;

		const building = warehouseBuilding(tile);
		render(IndustryTileInspector, {
			game: { ...game, industrialBuildings: [building] },
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		const inventory = page.getByRole('region', { name: 'Breadbasket Basin city inventory' });
		await expect
			.element(inventory.getByRole('heading', { name: 'Warehouse building' }))
			.toBeVisible();
		await expect.element(inventory.getByText('200')).toBeVisible();
		await expect.element(inventory.getByText('35')).toBeVisible();
		await expect.element(inventory.getByText('Snacks: 33')).toBeVisible();
		await expect.element(inventory.getByText('999')).not.toBeInTheDocument();
	});

	it('keeps zero-capacity and overflow city inventory states distinct', async () => {
		expect.assertions(4);
		let game = openCity(createNewGame('convenience', 20260512), 'breadbasket-basin');
		const warehouseTile = game.industryCities
			.find((city) => city.id === 'breadbasket-basin')!
			.tiles.find((candidate) => candidate.terrain === 'industrial' && !candidate.locked)!;

		game = {
			...game,
			cityInventories: game.cityInventories!.map((inventory) =>
				inventory.cityId === 'breadbasket-basin'
					? {
							...inventory,
							materials: { snacks: 3 }
						}
					: inventory
			)
		};

		render(IndustryTileInspector, {
			game,
			tile: warehouseTile,
			building: warehouseBuilding(warehouseTile, 'warehouse-zero-capacity'),
			i18n: createI18n('en'),
			onClose: vi.fn()
		});
		await expect.element(page.getByText('City inventory has zero capacity.')).toBeVisible();
		await expect.element(page.getByText('Snacks: 3')).toBeVisible();
		await expect.element(page.getByText('City inventory overflow: 3 units.')).toBeVisible();
		await expect.element(page.getByText('$6')).toBeVisible();
	});

	it('treats an undefined buffer material quantity as zero', async () => {
		expect.assertions(1);
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-buffer-undefined',
			level: 1,
			typeId: 'flour-mill',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: { grain: undefined } as unknown as IndustrialBuilding['inventory']
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect.element(page.getByText('No materials buffered')).toBeVisible();
	});

	it('sorts buffer materials by material id with three or more entries', async () => {
		expect.assertions(3);
		const game = createNewGame('convenience', 20260512);
		const tile = getIndustryTilesByResource(game.industryCities[0]!, 'grain-field')[0]!;
		const building: IndustrialBuilding = {
			id: 'industry-building-buffer-sort',
			level: 1,
			typeId: 'flour-mill',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: { grain: 12, flour: 8, drinks: 5 }
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		const bufferList = page.getByRole('list', { name: 'Buffer' });
		const rows = bufferList.getByRole('listitem');
		await expect.element(rows.nth(0)).toHaveTextContent(/Drinks: 5/);
		await expect.element(rows.nth(1)).toHaveTextContent(/Flour: 8/);
		await expect.element(rows.nth(2)).toHaveTextContent(/Grain: 12/);
	});

	it('renders city inventory material icons with asset sources', async () => {
		expect.assertions(2);
		const baseGame = createNewGame('convenience', 20260512);
		const tile = baseGame.industryCities[0]!.tiles.find(
			(candidate) => candidate.terrain === 'industrial' && !candidate.locked
		)!;
		const game = withCityInventory(baseGame, tile.cityId, {
			materials: { snacks: 42, drinks: 18 }
		});
		const building: IndustrialBuilding = {
			id: 'industry-building-warehouse-icons',
			level: 1,
			typeId: 'warehouse',
			cityId: tile.cityId,
			tileId: tile.id,
			mapX: tile.x,
			mapY: tile.y,
			status: 'idle',
			lastProduction: [],
			producedTotal: 0,
			importedInputTotal: 0,
			blockedDays: 0,
			inventory: {}
		};

		render(IndustryTileInspector, {
			game,
			tile,
			building,
			i18n: createI18n('en'),
			onClose: vi.fn()
		});

		await expect
			.element(page.getByTestId('industry-city-inventory-material-snacks'))
			.toHaveAttribute('src', '/assets/game/industry/materials/snacks.png');
		await expect
			.element(page.getByTestId('industry-city-inventory-material-drinks'))
			.toHaveAttribute('src', '/assets/game/industry/materials/drinks.png');
	});

	// UAT #7: the occupied building heading (e.g. "Accessory Assembly Plant") and
	// its tile-facts eyebrow must wrap without clipping or overlapping, at both
	// the wide overlay width (min(400px, 100% - 7rem)) and the narrow fixed
	// overlay (viewport - 2 × 0.5rem).
	describe('occupied heading layout', () => {
		function accessoryPlantSetup() {
			const baseGame = createNewGame('convenience', 20260512);
			const tile = baseGame.industryCities[0]!.tiles.find(
				(candidate) => candidate.terrain === 'industrial' && !candidate.locked
			)!;
			const building: IndustrialBuilding = {
				id: 'industry-building-accessory-wrap',
				level: 1,
				typeId: 'accessory-assembly-plant',
				cityId: tile.cityId,
				tileId: tile.id,
				mapX: tile.x,
				mapY: tile.y,
				status: 'idle',
				lastProduction: [],
				producedTotal: 0,
				importedInputTotal: 0,
				blockedDays: 0,
				inventory: {}
			};
			return { baseGame, tile, building };
		}

		async function expectTwoLineHeadingFits(
			viewportWidth: number,
			viewportHeight: number,
			hostWidth: number
		) {
			const originalViewport = { width: window.innerWidth, height: window.innerHeight };
			const host = document.createElement('div');
			host.style.position = 'absolute';
			host.style.top = '0';
			host.style.left = '0';
			host.style.width = `${hostWidth}px`;
			document.body.appendChild(host);
			try {
				await page.viewport(viewportWidth, viewportHeight);
				const { baseGame, tile, building } = accessoryPlantSetup();
				renderComponent(IndustryTileInspector, {
					target: host,
					props: {
						game: baseGame,
						tile,
						building,
						i18n: createI18n('en'),
						onClose: vi.fn()
					}
				});

				const summary = document.querySelector<HTMLElement>('.occupied > .tile-facts summary');
				const title = document.querySelector<HTMLElement>('.building-heading h3');
				const heading = document.querySelector<HTMLElement>('.building-heading');
				expect(summary).not.toBeNull();
				expect(title).not.toBeNull();
				const summaryElement = summary!;
				const titleElement = title!;
				const headingElement = heading!;

				// Neither the eyebrow nor the title may overflow (clip) its own box.
				expect(summaryElement.scrollWidth).toBeLessThanOrEqual(summaryElement.clientWidth);
				expect(titleElement.scrollWidth).toBeLessThanOrEqual(titleElement.clientWidth);

				// The two-line title stays inside the heading container.
				const titleRect = titleElement.getBoundingClientRect();
				const headingRect = headingElement.getBoundingClientRect();
				const contained =
					titleRect.top >= headingRect.top - 0.5 &&
					titleRect.left >= headingRect.left - 0.5 &&
					titleRect.right <= headingRect.right + 0.5 &&
					titleRect.bottom <= headingRect.bottom + 0.5;
				expect(contained).toBe(true);

				const titleStyle = getComputedStyle(titleElement);
				const lineHeight =
					parseFloat(titleStyle.lineHeight) || parseFloat(titleStyle.fontSize) * 1.1;
				const textBlockHeight = titleElement.clientHeight - parseFloat(titleStyle.paddingTop);
				expect(textBlockHeight).toBeGreaterThanOrEqual(lineHeight * 2 - 1);

				// The eyebrow line sits fully above the title's first text line.
				const summaryRect = summaryElement.getBoundingClientRect();
				const titleTextTop = titleRect.top + parseFloat(titleStyle.paddingTop);
				expect(summaryRect.bottom).toBeLessThanOrEqual(titleTextTop + 0.5);
			} finally {
				host.remove();
				await page.viewport(originalViewport.width, originalViewport.height);
			}
			expect(window.innerWidth).toBe(originalViewport.width);
			expect(window.innerHeight).toBe(originalViewport.height);
		}

		it('wraps the Accessory Assembly Plant heading below its eyebrow at 1440px', async () => {
			expect.assertions(9);
			await expectTwoLineHeadingFits(1440, 900, 400);
		});

		it('wraps the Accessory Assembly Plant heading below its eyebrow at 360px', async () => {
			expect.assertions(9);
			await expectTwoLineHeadingFits(360, 800, 344);
		});
	});
});

function render(...args: Parameters<typeof renderComponent<typeof IndustryTileInspector>>) {
	const result = renderComponent(...args);
	for (const summary of document.querySelectorAll<HTMLElement>(
		'.production-log summary, .buffer-details summary'
	))
		summary.click();
	return result;
}
