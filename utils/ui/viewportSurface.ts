import type { ViewMode } from '../../types';

export type AppViewportSurface = 'home' | 'map' | 'map-blank' | 'board' | 'table';

interface ResolveAppViewportSurfaceOptions {
  hasActiveProject: boolean;
  viewMode: ViewMode;
  mapStyleId: string;
}

export function resolveAppViewportSurface({
  hasActiveProject,
  viewMode,
  mapStyleId
}: ResolveAppViewportSurfaceOptions): AppViewportSurface {
  if (!hasActiveProject) return 'home';
  if (viewMode === 'map') return mapStyleId === 'blank' ? 'map-blank' : 'map';
  return viewMode;
}

export function viewportSurfaceMetaColor(surface: AppViewportSurface, themeColor: string): string {
  if (surface === 'home') return themeColor;
  if (surface === 'map-blank') return '#ffffff';
  if (surface === 'map') return '#dddddd';
  return '#f9fafb';
}
