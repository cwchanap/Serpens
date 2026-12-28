import { tick } from 'svelte';

/**
 * Focuses a control that is always safe to land on: the panel's back button, or
 * else the open drawer tab. Both are real buttons, because Space on anything
 * else, or on the page, pauses the game.
 */
export function focusDrawer(panel: HTMLElement | undefined): void {
	const target =
		panel?.querySelector<HTMLElement>('.drawer-back') ??
		panel
			?.closest('[data-shell]')
			?.querySelector<HTMLElement>('.game-shell-tab[aria-pressed="true"]');
	target?.focus();
}

/**
 * Pressing a button can disable or remove that same button, which drops focus.
 * This moves it to a safe control instead. `changes` reads the state that can
 * take a button away. Focus that was outside the panel stays where it is.
 */
export function keepDrawerFocus(
	panel: () => HTMLElement | undefined,
	changes: () => unknown
): void {
	$effect.pre(() => {
		changes();
		const focused = document.activeElement;
		if (!focused || !panel()?.contains(focused)) return;
		void tick().then(() => {
			const lost = !focused.isConnected || focused.matches(':disabled');
			const current = document.activeElement;
			if (lost && (current === focused || current === document.body)) focusDrawer(panel());
		});
	});
}
