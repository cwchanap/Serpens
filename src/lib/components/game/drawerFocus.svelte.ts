import { tick } from 'svelte';

/**
 * Pressing a button can disable or remove that same button. Focus then falls to
 * the page, where Space pauses the game, so this moves it to `fallback` instead.
 * `changes` reads the state that can take a button away. Focus that was outside
 * the drawer stays where it is.
 */
export function keepDrawerFocus(
	drawer: () => HTMLElement | undefined,
	changes: () => unknown,
	fallback: () => HTMLElement | null | undefined
): void {
	$effect.pre(() => {
		changes();
		const focused = document.activeElement;
		if (!focused || !drawer()?.contains(focused)) return;
		void tick().then(() => {
			const lost = !focused.isConnected || focused.matches(':disabled');
			const current = document.activeElement;
			if (lost && (current === focused || current === document.body)) fallback()?.focus();
		});
	});
}
