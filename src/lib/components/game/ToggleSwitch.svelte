<script lang="ts">
	interface Props {
		label: string;
		checked: boolean;
		disabled?: boolean;
		onChange: (checked: boolean) => void;
	}

	let { label, checked, disabled = false, onChange }: Props = $props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={checked}
	aria-label={label}
	title={label}
	{disabled}
	onclick={() => onChange(!checked)}
></button>

<style>
	button {
		position: relative;
		flex: none;
		width: 66px;
		height: 36px;
		padding: 0;
		border: 0;
		border-radius: 18px;
		background: #c9b48a;
		box-shadow: inset 0 2px 4px rgb(58 36 19 / 0.35);
		transition: background 120ms ease;
	}

	button::after {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 30px;
		height: 30px;
		border-radius: 50%;
		background: #fff;
		box-shadow: 0 1px 3px rgb(58 36 19 / 0.5);
		content: '';
		transition: transform 120ms ease;
	}

	button[aria-checked='true'] {
		background: var(--action-green);
	}

	button[aria-checked='true']::after {
		transform: translateX(30px);
	}

	button:disabled {
		cursor: not-allowed;
		opacity: 0.55;
	}

	@media (prefers-reduced-motion: reduce) {
		button,
		button::after {
			transition: none;
		}
	}
</style>
