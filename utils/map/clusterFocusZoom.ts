/**
 * 聚合点位展开时，成员应始终落在视口中心的安全区域内。
 * 这里使用四边各 25% 的留白，也就是让成员最多占视口中央的二分之一区域。
 */
export function clusterFocusViewportPadding(size: { x: number; y: number }) {
  return {
    x: Math.max(0, size.x * 0.25),
    y: Math.max(0, size.y * 0.25)
  };
}

/** 单次点按最多推进两级，避免两个几乎重合的点被直接推到最大缩放。 */
const MAX_CLUSTER_FOCUS_ZOOM_STEP = 2;

export function resolveClusterFocusZoom({
  currentZoom,
  maxZoom,
  boundsZoom
}: {
  currentZoom: number;
  maxZoom: number;
  boundsZoom: number;
}): number {
  const nextZoom = Math.min(maxZoom, currentZoom + MAX_CLUSTER_FOCUS_ZOOM_STEP);
  const safeBoundsZoom = Number.isFinite(boundsZoom) ? boundsZoom : nextZoom;

  return Math.min(
    nextZoom,
    Math.max(Math.min(maxZoom, currentZoom + 1), safeBoundsZoom)
  );
}
