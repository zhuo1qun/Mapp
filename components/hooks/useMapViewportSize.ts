import { useEffect, useRef } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import { PROJECT_OPEN_SLIDE_DURATION_S } from '../../constants';
import { WORKSPACE_PAGE_RESUME_EVENT } from '../../utils/ui/workspacePageLifecycle';

export function useMapViewportSize(mapInstance: LeafletMap | null, projectId: string) {
  const mapShellRef = useRef<HTMLDivElement | null>(null);
  /** 侧栏宽度动画 / 容器尺寸变化后 Leaflet 需 invalidateSize，否则会偏左、与侧栏相对关系错位 */
  useEffect(() => {
    if (!mapInstance) return;
    const map = mapInstance;
    const shell = mapShellRef.current;
    const inv = () => {
      try {
        map.invalidateSize({ animate: false });
      } catch {
        /* noop */
      }
    };
    inv();
    const tShort = window.setTimeout(inv, 60);
    const tSidebarDone = window.setTimeout(
      inv,
      Math.round(PROJECT_OPEN_SLIDE_DURATION_S * 1000) + 80
    );
    const tLate = window.setTimeout(inv, 450);
    let ro: ResizeObserver | undefined;
    if (shell && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => inv());
      ro.observe(shell);
    }
    return () => {
      window.clearTimeout(tShort);
      window.clearTimeout(tSidebarDone);
      window.clearTimeout(tLate);
      ro?.disconnect();
    };
  }, [mapInstance, projectId]);

  /** bfcache / 外部地图返回后 Leaflet 不一定收到容器 resize，保留相机状态只重测尺寸。 */
  useEffect(() => {
    if (!mapInstance) return;
    let frame: number | null = null;
    let settleTimer: number | null = null;
    const invalidate = () => {
      try {
        mapInstance.invalidateSize({ animate: false, pan: false });
      } catch {
        /* 地图在卸载边缘不需要恢复。 */
      }
    };
    const refreshAfterResume = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        invalidate();
        // iOS 从原生地图回浏览器时，底部工具栏常在下一拍才稳定。
        settleTimer = window.setTimeout(() => {
          settleTimer = null;
          invalidate();
        }, 140);
      });
    };
    window.addEventListener(WORKSPACE_PAGE_RESUME_EVENT, refreshAfterResume);
    return () => {
      window.removeEventListener(WORKSPACE_PAGE_RESUME_EVENT, refreshAfterResume);
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
    };
  }, [mapInstance]);

  return mapShellRef;
}
