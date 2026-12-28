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

interface BoundedCamera {
	zoom: number;
	setBounds(x: number, y: number, width: number, height: number): unknown;
}

/** Call again after every zoom change: the margin is in screen pixels, the bounds in world units. */
export function setFramedCameraBounds(
	camera: BoundedCamera,
	worldWidth: number,
	worldHeight: number,
	margin: FrameMargin = FRAME_MARGIN
): void {
	const zoom = camera.zoom || 1;
	camera.setBounds(
		-margin.left / zoom,
		-margin.top / zoom,
		worldWidth + (margin.left + margin.right) / zoom,
		worldHeight + (margin.top + margin.bottom) / zoom
	);
}

/**
 * Start of the visible world range along one axis: centred on the target and kept on the
 * map, then moved past the edge only as far as the target needs to clear the frame.
 */
export function frameTarget(input: {
	target: { start: number; size: number } | null;
	viewSize: number;
	worldSize: number;
	marginStart: number;
	marginEnd: number;
}): number {
	const { target, viewSize, worldSize, marginStart, marginEnd } = input;
	if (!target) return 0;
	const centred = target.start + target.size / 2 - viewSize / 2;
	const onMap = Math.max(0, Math.min(centred, worldSize - viewSize));
	const clearOfEnd = Math.max(onMap, target.start + target.size + marginEnd - viewSize);
	return Math.min(clearOfEnd, target.start - marginStart);
}
