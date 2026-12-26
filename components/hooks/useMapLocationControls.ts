import { mapMotionOptions } from '../../utils/map/mapMotion';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { useGeolocation } from './useGeolocation';
import { setViewPositionCache } from '../../utils/persistence/storage';
import {
  PENDING_MAP_LOCATE_EVENT, applyReadyMapLocate, beginPendingMapLocate,
  cancelPendingMapLocate, completePendingMapLocate, getPendingMapLocate
} from '../../utils/map/pendingMapLocate';

type Options = {
  projectId: string;
  mapInstance: LeafletMap | null;
  mapInstanceRef: RefObject<LeafletMap | null>;
  mapViewMountedRef: RefObject<boolean>;
  navigateToCoords?: { lat: number; lng: number; zoom?: number } | null;
  location: Pick<ReturnType<typeof useGeolocation>,
    'currentLocation' | 'requestLocation' | 'requestOrientationPermission' | 'setLocationError'>;
};

/** 定位按钮允许跨视图保留飞入意图。权限重试只作用于当前地图。 */
export function useMapLocationControls({
  projectId, mapInstance, mapInstanceRef, mapViewMountedRef, navigateToCoords,
  location: { currentLocation, requestLocation, requestOrientationPermission, setLocationError }
}: Options) {
  const navigateToCoordsRef = useRef(navigateToCoords);
  navigateToCoordsRef.current = navigateToCoords;
  const [isLocating, setIsLocating] = useState(false);
  const [locateEpoch, setLocateEpoch] = useState(0);
  const locatingActive = useMemo(
    () => isLocating || getPendingMapLocate(projectId)?.phase === 'requesting',
    [isLocating, projectId, locateEpoch]
  );
  const [locationEnableDismissed, setLocationEnableDismissed] = useState(false);

  useEffect(() => {
    setLocationEnableDismissed(false);
  }, [projectId]);

  // Enhanced location request with auto-retry and navigation
  const handleLocateCurrentPosition = useCallback(async () => {
    // 已有实时定位时先立即飞入；watchPosition 会持续更新它，避免重复点击仍等待一轮 GPS 请求。
    const liveMap = mapInstanceRef.current;
    if (currentLocation && liveMap?.getContainer().isConnected) {
      // Even when GPS is already warm, this click must still open/refresh the iOS direction prompt.
      void requestOrientationPermission();
      // 取消仍在跑的自动/旧请求，避免其延迟结果随后覆盖这次即时定位。
      cancelPendingMapLocate(projectId);
      setViewPositionCache(projectId, 'map', { center: [currentLocation.lat, currentLocation.lng], zoom: 16 });
      liveMap.flyTo([currentLocation.lat, currentLocation.lng], 16, mapMotionOptions(0.9));
      return;
    }

    const gen = beginPendingMapLocate(projectId);
    try {
      // 必须在 click 栈里同步发起 getCurrentPosition（启用权限 / 冷启动定位）。
      const locPromise = requestLocation({ requestOrientation: true });
      if (mapViewMountedRef.current) {
        setIsLocating(true);
        setLocationError(null);
      }

      const loc = await locPromise;

      if (!loc) {
        cancelPendingMapLocate(projectId, gen);
        return;
      }

      setLocationEnableDismissed(false);

      // 当前地图仍在场时直接飞入，避免再经由全局事件转发一轮；切出视图后才保留 intent 给下次挂载。
      const map = mapInstanceRef.current;
      if (map?.getContainer().isConnected) {
        cancelPendingMapLocate(projectId, gen);
        setViewPositionCache(projectId, 'map', { center: [loc.lat, loc.lng], zoom: 16 });
        map.flyTo([loc.lat, loc.lng], 16, mapMotionOptions(0.9));
        return;
      }

      if (!completePendingMapLocate(projectId, gen, loc.lat, loc.lng, 16)) return;
      setViewPositionCache(projectId, 'map', { center: [loc.lat, loc.lng], zoom: 16 });
    } catch (error) {
      console.error('Location request failed:', error);
      cancelPendingMapLocate(projectId, gen);
    } finally {
      if (mapViewMountedRef.current) setIsLocating(false);
    }
  }, [currentLocation, requestLocation, requestOrientationPermission, setLocationError, projectId, mapInstanceRef, mapViewMountedRef]);

  /** 冷启动门闸：click 第一行就发起 getCurrentPosition，专用于唤起系统权限。 */
  const handleEnableLocation = useCallback(() => {
    const locPromise = requestLocation({ requestOrientation: true });
    if (mapViewMountedRef.current) {
      setIsLocating(true);
      setLocationError(null);
    }
    void locPromise
      .then((loc) => {
        if (!loc || !mapViewMountedRef.current) return;
        setLocationEnableDismissed(false);
        const map = mapInstanceRef.current;
        if (map?.getContainer().isConnected) {
          setViewPositionCache(projectId, 'map', {
            center: [loc.lat, loc.lng],
            zoom: 16
          });
          map.flyTo([loc.lat, loc.lng], 16, mapMotionOptions(0.9));
        }
      })
      .finally(() => {
        if (mapViewMountedRef.current) setIsLocating(false);
      });
  }, [requestLocation, setLocationError, projectId, mapInstanceRef, mapViewMountedRef]);

  useEffect(() => {
    const onPending = () => {
      setLocateEpoch((n) => n + 1);
      if (navigateToCoordsRef.current) return;
      const map = mapInstanceRef.current;
      if (map) applyReadyMapLocate(map, projectId, true);
    };
    window.addEventListener(PENDING_MAP_LOCATE_EVENT, onPending);
    return () => window.removeEventListener(PENDING_MAP_LOCATE_EVENT, onPending);
  }, [projectId, mapInstanceRef]);

  useEffect(() => {
    if (!mapInstance || navigateToCoords) return;
    applyReadyMapLocate(mapInstance, projectId, true);
  }, [mapInstance, projectId, navigateToCoords]);

  const dismissLocationError = useCallback(() => {
    setLocationError(null);
    setIsLocating(false);
  }, [setLocationError]);

  return {
    locatingActive, locationEnableDismissed, setLocationEnableDismissed,
    handleLocateCurrentPosition, handleEnableLocation, dismissLocationError
  };
}
