export interface FrameMargin {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

/**
 * Screen pixels the game frame covers at each edge of the map canvas. The camera may
 * scroll this far past the map, so an edge tile can always move out from under the frame.
 * Mirrors the `--frame-edge-*` and `--frame-float-bottom` tokens in tokens.css.
 */
export const FRAME_MARGIN: Readonly<FrameMargin> = { top: 104, right: 20, bottom: 176, left: 94 };

/**
 * Margins for the current layout. `guidanceHeight` is the measured guidance card, or 0
 * when none shows. On phones the page already insets the canvas below the strip and above
 * the bar (or the card), so only the parts still floating over it count.
 */
export function getFrameMargin(canvasWidth: number, guidanceHeight: number): FrameMargin {
	if (canvasWidth > 0 && canvasWidth <= 600) {
		return { top: 0, right: 10, bottom: guidanceHeight > 0 ? 0 : 62, left: 80 };
	}
	// Up to 1140px the time controls move to a row above the bar.
	const floatBottom = canvasWidth > 0 && canvasWidth <= 1140 ? 194 : FRAME_MARGIN.bottom;
	return { ...FRAME_MARGIN, bottom: floatBottom + guidanceHeight };
}
