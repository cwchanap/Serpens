export type MapViewId = 'world' | 'retail' | 'industry';

/**
 * The 520px floor keeps short desktop windows stable; the phone layout insets
 * the canvas between the strip and bar, so the floor must not push the canvas
 * back under the bar on short phones.
 */
export function getMinimumMapHeight(width: number): number {
	return width > 0 && width <= 600 ? 1 : 520;
}

export type VisitedMapViews = Record<MapViewId, boolean>;

export function createInitialVisitedMapViews(activeMapView: MapViewId): VisitedMapViews {
	return {
		world: activeMapView === 'world',
		retail: activeMapView === 'retail',
		industry: activeMapView === 'industry'
	};
}

export function markMapViewVisited(
	visitedMapViews: VisitedMapViews,
	mapView: MapViewId
): VisitedMapViews {
	if (visitedMapViews[mapView]) {
		return visitedMapViews;
	}

	return {
		...visitedMapViews,
		[mapView]: true
	};
}

export function shouldRenderMapView(visitedMapViews: VisitedMapViews, mapView: MapViewId): boolean {
	return visitedMapViews[mapView];
}
