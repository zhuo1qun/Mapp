import { useEffect, useState } from 'react';
import { PROJECT_SIDEBAR_DOCKED_WIDTH_PX, PROJECT_SIDEBAR_FIXED_WIDTH_MIN_VIEWPORT_PX } from '../../constants';

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

/** The same list occupies 62% of the main axis on both home layouts. */
export function workspaceLayout(width: number, height: number, plaza: boolean, full: boolean) {
  const vertical = width < PROJECT_SIDEBAR_FIXED_WIDTH_MIN_VIEWPORT_PX;
  const extent = vertical ? height : width;
  const dock = vertical ? Math.min(380, Math.round(height * 0.46)) : PROJECT_SIDEBAR_DOCKED_WIDTH_PX;
  const size = plaza ? Math.round(extent * 0.62) : full ? extent : dock;
  return {
    vertical,
    expanded: vertical ? { width: '100%', height: size } : { width: size, height: '100%' },
    collapsed: vertical ? { width: '100%', height: 0 } : { width: 0, height: '100%' },
    leftInset: vertical || full || plaza ? 0 : dock
  };
}

export function useWorkspaceLayout(plaza: boolean, full: boolean, visible: boolean) {
  const [{ width, height }, resize] = useState(viewport);
  useEffect(() => {
    const update = () => resize(viewport());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  const layout = workspaceLayout(width, height, plaza, full);
  const inset = visible ? layout.leftInset : 0;
  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty('--workspace-ui-left-inset', `${inset}px`);
    return () => { style.removeProperty('--workspace-ui-left-inset'); };
  }, [inset]);
  return layout;
}
