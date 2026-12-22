import type { Attachment } from 'svelte/attachments';
import type { UiIconName } from '$lib/assets/gameArt';

export type GameShellVariant = 'normal' | 'wide';

export interface GameShellTab {
	id: string;
	label: string;
	icon?: UiIconName;
}

/**
 * Focus behaviour for non-modal shells (drawer, tray): take focus on open and
 * return it on close, without trapping focus or making the map inert.
 */
export const focusNonModalShell: Attachment<HTMLElement> = (node) => {
	const previouslyFocused =
		document.activeElement instanceof HTMLElement ? document.activeElement : null;
	node.focus({ preventScroll: true });
	return () => {
		const active = document.activeElement;
		const shouldRestore = !active || active === document.body || node.contains(active);
		if (previouslyFocused?.isConnected && shouldRestore) {
			previouslyFocused.focus({ preventScroll: true });
		}
	};
};
