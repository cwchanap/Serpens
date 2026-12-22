import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { UI_ICON_NAMES } from '$lib/assets/gameArt';
import HudIcon from './HudIcon.svelte';

vi.mock('$lib/assets/gameArt', async (importOriginal) => {
	const actual = await importOriginal<typeof import('$lib/assets/gameArt')>();
	return {
		...actual,
		UI_ICON_ART: { coin: '/assets/game/icons/coin.png' }
	};
});

describe('HudIcon', () => {
	it('renders registered UI_ICON_ART as an image', () => {
		expect.assertions(3);
		const { container } = render(HudIcon, { name: 'coin', label: 'Coins' });
		const image = container.querySelector('img');

		expect(image).not.toBeNull();
		expect(image?.getAttribute('alt')).toBe('Coins');
		expect(image?.getAttribute('src')).toContain('/assets/game/icons/coin.png');
	});

	it('falls back to the line icon when a name has no art', () => {
		expect.assertions(3);
		const { container } = render(HudIcon, { name: 'truck', label: 'Truck' });
		const svg = container.querySelector('svg');

		expect(container.querySelector('img')).toBeNull();
		expect(svg?.getAttribute('role')).toBe('img');
		expect(svg?.getAttribute('aria-label')).toBe('Truck');
	});

	it('keeps the icon decorative when no label is given', () => {
		expect.assertions(3);
		const { container } = render(HudIcon, { name: 'alert' });
		const svg = container.querySelector('svg');

		expect(svg?.getAttribute('aria-hidden')).toBe('true');
		expect(svg?.getAttribute('aria-label')).toBeNull();
		expect(svg?.getAttribute('role')).toBeNull();
	});

	it('renders an element for every accepted icon name', () => {
		for (const name of UI_ICON_NAMES) {
			const { container } = render(HudIcon, { name });
			expect(container.querySelector('svg, img')).not.toBeNull();
		}
	});
});
