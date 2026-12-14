import type { Coordinates } from '../../types';

/** 以首张照片为中心，东西、南北各 10m，构成约 20m × 20m 的合并范围。 */
export const IMAGE_LOCATION_GROUP_HALF_SIDE_METERS = 10;

export type ImageLocationGroup<T> = {
  anchor: Coordinates;
  items: T[];
};

function axisDistanceMeters(from: Coordinates, to: Coordinates) {
  const latitudeMeters = (to.lat - from.lat) * 111_320;
  const averageLatitude = ((from.lat + to.lat) / 2) * (Math.PI / 180);
  const longitudeMeters = (to.lng - from.lng) * 111_320 * Math.cos(averageLatitude);
  return { latitudeMeters, longitudeMeters };
}

/**
 * 保持导入顺序，按第一个落入该组的照片作为锚点。
 * 方形阈值比链式距离聚类更可控：不会因连续照片逐步漂移而合并过大的范围。
 */
export function groupImagesByLocation<T>(
  items: readonly T[],
  getCoordinates: (item: T) => Coordinates,
  halfSideMeters = IMAGE_LOCATION_GROUP_HALF_SIDE_METERS
): ImageLocationGroup<T>[] {
  const groups: ImageLocationGroup<T>[] = [];
  for (const item of items) {
    const coords = getCoordinates(item);
    const group = groups.find((candidate) => {
      const { latitudeMeters, longitudeMeters } = axisDistanceMeters(candidate.anchor, coords);
      return (
        Math.abs(latitudeMeters) <= halfSideMeters &&
        Math.abs(longitudeMeters) <= halfSideMeters
      );
    });
    if (group) group.items.push(item);
    else groups.push({ anchor: { lat: coords.lat, lng: coords.lng }, items: [item] });
  }
  return groups;
}
