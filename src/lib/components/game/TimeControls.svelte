<script lang="ts">
	import {
		getNextReplenishmentCheckDay,
		REPLENISHMENT_INTERVAL_DAYS
	} from '$lib/game/retailSupply';
	import type { I18nBundle } from '$lib/i18n';
	import HudIcon from './HudIcon.svelte';

	type SimulationSpeed = 1 | 2 | 5;

	interface Props {
		i18n: I18nBundle;
		day?: number;
		paused?: boolean;
		simulationSpeed?: SimulationSpeed;
		pauseDisabled?: boolean;
		advanceDisabled?: boolean;
		onTogglePause?: () => void;
		onSelectSpeed?: (speed: SimulationSpeed) => void;
	}

	let {
		i18n,
		day = 1,
		paused = false,
		simulationSpeed = 1,
		advanceDisabled = false,
		pauseDisabled,
		onTogglePause = () => {},
		onSelectSpeed = () => {}
	}: Props = $props();

	const pauseIsDisabled = $derived(pauseDisabled ?? advanceDisabled);

	const SPEEDS: readonly SimulationSpeed[] = [1, 2, 5];
	// Six dots stand for the days before the seventh-day delivery check, shown
	// as a truck icon. The filled count comes from the shared replenishment cadence.
	const DELIVERY_DOTS = REPLENISHMENT_INTERVAL_DAYS - 1;

	const nextCheckDay = $derived(getNextReplenishmentCheckDay(day));
	const daysUntilCheck = $derived(nextCheckDay - day);
	const filledDots = $derived(
		Math.max(0, Math.min(DELIVERY_DOTS, REPLENISHMENT_INTERVAL_DAYS - daysUntilCheck))
	);
	const dots = $derived(Array.from({ length: DELIVERY_DOTS }, (_, index) => index < filledDots));
	const dayLabel = $derived(i18n.t('topBar.day', { day: i18n.format.integer(day) }));
	const nextDeliveryLabel = $derived(
		i18n.t('frame.time.nextDelivery', { day: i18n.format.integer(nextCheckDay) })
	);
</script>

<div
	class="time-controls"
	role="group"
	aria-label={i18n.t('frame.time.label')}
	data-frame-part="time-controls"
>
	<div class="delivery-plaque">
		<span class="day" aria-label={dayLabel}>
			<HudIcon name="sun" />
			<span class="day-text">{dayLabel}</span>
		</span>
		<span class="delivery" role="img" aria-label={nextDeliveryLabel} title={nextDeliveryLabel}>
			<span class="delivery-dots" aria-hidden="true">
				{#each dots as filled, index (index)}
					<i
						class={['dot', { filled }]}
						data-dot-index={index}
						data-filled={filled ? 'true' : 'false'}
					></i>
				{/each}
			</span>
			<HudIcon name="truck" />
		</span>
	</div>

	<div class="time-plaque">
		<button
			type="button"
			class={['play-toggle', { running: !paused }]}
			aria-label={paused ? i18n.t('controlDesk.resume') : i18n.t('controlDesk.pause')}
			disabled={pauseIsDisabled}
			onclick={onTogglePause}
		>
			<HudIcon name={paused ? 'resume' : 'pause'} />
		</button>
		<div class="speed-controls" role="group" aria-label={i18n.t('controlDesk.simulationSpeed')}>
			{#each SPEEDS as speed (speed)}
				<button
					type="button"
					class={['speed-button', { active: simulationSpeed === speed }]}
					aria-label={`${speed}×`}
					aria-pressed={simulationSpeed === speed}
					disabled={advanceDisabled}
					onclick={() => onSelectSpeed(speed)}
				>
					{speed}×
				</button>
			{/each}
		</div>
	</div>
</div>

<style>
	.time-controls,
	.time-controls * {
		box-sizing: border-box;
	}

	.time-controls {
		position: fixed;
		right: var(--frame-edge-right);
		bottom: var(--frame-time-bottom);
		z-index: 30;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 12px;
		pointer-events: none;
		color: var(--frame-cream);
		font-family: var(--font-ui);
	}

	.delivery-plaque,
	.time-plaque {
		pointer-events: auto;
		border: 2px solid var(--frame-outline);
		background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
		box-shadow:
			inset 0 0 0 2px var(--frame-brass),
			0 5px 0 var(--frame-outline),
			0 12px 22px rgb(0 0 0 / 0.35);
		color: var(--frame-cream);
		display: flex;
		align-items: center;
	}

	.delivery-plaque {
		height: 44px;
		padding: 0 12px;
		gap: 8px;
		border-radius: 12px;
	}

	.time-plaque {
		height: 84px;
		padding: 0 14px;
		gap: 10px;
		border-radius: 16px;
	}

	.day {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 18px;
		font-weight: 700;
		white-space: nowrap;
	}

	.day :global(svg),
	.day :global(img) {
		width: 20px;
		height: 20px;
		color: var(--frame-brass-light);
	}

	.delivery {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.delivery :global(svg),
	.delivery :global(img) {
		width: 20px;
		height: 20px;
		color: var(--frame-cream-2);
	}

	.delivery-dots {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	.dot {
		display: block;
		width: 14px;
		height: 14px;
		border-radius: 50%;
		background: #2c1a0d;
		box-shadow: inset 0 0 0 2px #7d5a34;
	}

	.dot.filled {
		background: var(--frame-brass);
	}

	.play-toggle {
		width: 62px;
		height: 62px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: linear-gradient(var(--action-green), var(--action-green-dark));
		box-shadow:
			inset 0 2px 0 #a4dba5,
			0 4px 0 #245a30;
		color: var(--frame-cream);
		display: grid;
		place-items: center;
		cursor: pointer;
		flex: none;
	}

	.play-toggle:hover,
	.play-toggle:focus-visible {
		background: linear-gradient(#64b36c, #3f8a4a);
	}

	.play-toggle :global(svg),
	.play-toggle :global(img) {
		width: 28px;
		height: 28px;
	}

	.play-toggle:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.speed-controls {
		display: flex;
		gap: 4px;
	}

	.speed-button {
		width: 38px;
		height: 46px;
		padding: 0;
		border: 0;
		border-radius: 10px;
		background: transparent;
		color: var(--frame-cream-2);
		font: 700 16px var(--font-ui);
		cursor: pointer;
	}

	.speed-button.active {
		background: var(--frame-brass);
		color: #2a1808;
	}

	.speed-button:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	button:focus-visible {
		outline: 3px solid #7fd0f5;
		outline-offset: 2px;
	}

	@media (max-width: 1140px) {
		.time-controls {
			right: var(--frame-edge-right);
			bottom: var(--frame-time-bottom);
			flex-direction: row;
			align-items: center;
			gap: 0;
			height: 48px;
			padding: 0 8px;
			pointer-events: auto;
			border: 2px solid var(--frame-outline);
			border-radius: 12px;
			background: linear-gradient(var(--frame-wood-light), var(--frame-wood-deep));
			box-shadow:
				inset 0 0 0 2px var(--frame-brass),
				0 4px 0 var(--frame-outline),
				0 8px 14px rgb(0 0 0 / 0.35);
		}

		.delivery-plaque,
		.time-plaque {
			height: 100%;
			padding: 0;
			border: 0;
			border-radius: 0;
			background: none;
			box-shadow: none;
			gap: 4px;
			pointer-events: auto;
		}

		.delivery-plaque {
			padding-right: 6px;
		}

		.time-plaque {
			padding-left: 6px;
			border-left: 1px solid rgb(255 255 255 / 0.15);
		}

		.play-toggle {
			width: 34px;
			height: 34px;
			box-shadow: inset 0 2px 0 #a4dba5;
		}

		.play-toggle :global(svg),
		.play-toggle :global(img) {
			width: 17px;
			height: 17px;
		}

		.speed-controls {
			gap: 0;
		}

		.speed-button {
			width: 23px;
			height: 32px;
			font-size: 11px;
			border-radius: 7px;
		}

		.day {
			gap: 3px;
			font-size: 13px;
		}

		.day :global(svg),
		.day :global(img) {
			width: 14px;
			height: 14px;
		}

		.delivery {
			gap: 3px;
		}

		.delivery :global(svg),
		.delivery :global(img) {
			width: 13px;
			height: 13px;
		}

		.delivery-dots {
			gap: 2px;
		}

		.dot {
			width: 5px;
			height: 5px;
			box-shadow: inset 0 0 0 1px #7d5a34;
		}
	}
</style>
