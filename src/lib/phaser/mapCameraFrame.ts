/**
 * Screen pixels the game frame covers at each map edge. The camera may scroll this far
 * past the map, so an edge tile can always move out from under the frame.
 * Keep each side at least as large as its `--frame-edge-*` token in tokens.css; the
 * bottom is `--frame-float-bottom`, which also clears the time controls.
 */
export const FRAME_MARGIN = { top: 104, right: 20, bottom: 176, left: 94 } as const;

interface BoundedCamera {
	zoom: number;
	setBounds(x: number, y: number, width: number, height: number): unknown;
}

/** Call again after every zoom change: the margin is in screen pixels, the bounds in world units. */
export function setFramedCameraBounds(
	camera: BoundedCamera,
	worldWidth: number,
	worldHeight: number
): void {
	const zoom = camera.zoom || 1;
	camera.setBounds(
		-FRAME_MARGIN.left / zoom,
		-FRAME_MARGIN.top / zoom,
		worldWidth + (FRAME_MARGIN.left + FRAME_MARGIN.right) / zoom,
		worldHeight + (FRAME_MARGIN.top + FRAME_MARGIN.bottom) / zoom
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
