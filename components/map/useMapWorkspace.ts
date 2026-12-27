import { useI18n } from '../../utils/i18n';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Note } from '../../types';
import { noteHasRenderableMapPosition } from '../../utils/layer/unifiedNoteLayer';
import { useMapPosition } from '@/components/hooks/useMapPosition';
import { useGeolocation } from '@/components/hooks/useGeolocation';
import { useBorderSearch } from '@/components/hooks/useBorderSearch';
import { useMapInitialization } from '@/components/hooks/useMapInitialization';
import { useMountedRef } from '../hooks/useMountedRef';
import { useMapNoteSession } from '../hooks/useMapNoteSession';
import { useMapNoteSelection } from '../hooks/useMapNoteSelection';
import { useMapLocationControls } from '../hooks/useMapLocationControls';
import { useMapDisplayControls, useMapLabelShortcut } from '../hooks/useMapDisplayControls';
import { useMapViewportSize } from '../hooks/useMapViewportSize';
import { useMapSpatialTransfer } from '../hooks/useMapSpatialTransfer';
import { useNotesWithResolvedMedia } from '../../utils/persistence/useNotesWithResolvedMedia';
import { useCompactViewport } from '../../utils/ui/useCompactViewport';
import {
  mapChromeControlStyle,
  mapChromeControlHoverBackground,
  mapChromeContentStyle
} from '../../utils/map/mapChromeStyle';
import { useChromeAppearance } from '../ui/chromeAppearanceContext';
import type { MapViewOptions } from '../MapView';

export function useMapWorkspace(
  options: MapViewOptions
) {
  const { project, workspaceEditMode, onWorkspaceEditModeChange, onAddNote, onUpdateNote, onDeleteNote,
    onToggleEditor, onUpdateProject, navigateToCoords, setShowBorderPanel, setBorderGeoJSON, isUIVisible,
    isWorkspaceSidebarOpen, mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearanceProp, canEditNote,
    onEditDenied } = options;

  const { msg, t } = useI18n();
  // 触摸设备在拖动时只在停下后补瓦片，避免请求队列反过来拖慢手势；
  // 鼠标设备则沿用 Leaflet 的实时补图路径，横向平移不会等到松手才开始加载。
  const [isTouchFirstInput] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  );
  const mapChromeTone = useChromeAppearance(chromeAppearanceProp);
  const notes = project.notes;
  const canModifyNote = useCallback(
    (note: Note) => canEditNote?.(note) ?? true,
    [canEditNote]
  );
  const denyEdit = useCallback(
    (note: Note) => onEditDenied?.(note),
    [onEditDenied]
  );

  const mapChromeControlSurface = mapChromeControlStyle(
    mapUiChromeOpacity,
    mapUiChromeBlurPx,
    mapChromeTone
  );
  const mapChromeContentSurface = mapChromeContentStyle(
    mapUiChromeOpacity,
    mapUiChromeBlurPx,
    mapChromeTone
  );
  const mapChromeHoverBg = mapChromeControlHoverBackground(mapUiChromeOpacity, mapChromeTone);
  const compactViewport = useCompactViewport();
  const display = useMapDisplayControls();
  const { showTextLabels, setShowTextLabels } = display;
  const selection = useMapNoteSelection(notes, isUIVisible, showTextLabels);
  const { selectedNoteRaw } = selection;
  const [editorMediaPreviewRequest, setEditorMediaPreviewRequest] = useState<{ key: number; index: number } | null>(null);
  const editorMediaPreviewRequestKeyRef = useRef(0);
  const transfer = useMapSpatialTransfer({ project, selection, onUpdateNote, onUpdateProject, onDeleteNote });
  const { unplacedMapNotes } = transfer;
  const unplacedMapNotesWithMedia = useNotesWithResolvedMedia(unplacedMapNotes);

  const isMarkerDraggingRef = useRef(false);
  const ignoreNextMarkerClickRef = useRef(false);
  const noteSession = useMapNoteSession({ notes, selection, onToggleEditor, onDeleteNote, canModifyNote, denyEdit });
  const { editingNote, isEditorOpen } = noteSession;
  const ignoreNextMapClickRef = useRef(false);

  const { mapInstance, mapRefCallback } = useMapInitialization();
  const mapInstanceRef = useRef(mapInstance);
  mapInstanceRef.current = mapInstance;
  /** 预览卡的 document-capture 外点监听需放行图钉；实际选中/关闭由地图事件统一决定。 */
  const mapMarkerPaneDismissIgnoreRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    mapMarkerPaneDismissIgnoreRef.current = mapInstance?.getPanes().markerPane ?? null;
    return () => {
      mapMarkerPaneDismissIgnoreRef.current = null;
    };
  }, [mapInstance]);
  const noteEditorAnimationAnchor = useMemo(() => {
    const coords = editingNote?.coords ?? selectedNoteRaw?.coords;
    if (!coords || !mapInstance) return null;
    const mapRect = mapInstance.getContainer().getBoundingClientRect();
    const point = mapInstance.latLngToContainerPoint([coords.lat, coords.lng]);
    return { x: mapRect.left + point.x, y: mapRect.top + point.y };
  }, [editingNote?.coords?.lat, editingNote?.coords?.lng, selectedNoteRaw?.coords?.lat, selectedNoteRaw?.coords?.lng, mapInstance]);

  const mapViewMountedRef = useMountedRef();
  const mapShellRef = useMapViewportSize(mapInstance, project.id);

  /** 地图顶栏「编辑」与 Board/Graph 共用 App 级状态 */
  const isMapToolbarEditMode = workspaceEditMode;

  useEffect(() => {
    if (!isUIVisible) onWorkspaceEditModeChange(false);
  }, [isUIVisible, onWorkspaceEditModeChange]);

  useMapLabelShortcut(isEditorOpen || !isUIVisible || isWorkspaceSidebarOpen, setShowTextLabels);

  const defaultCenter: [number, number] = [28.1847, 112.9467];
  /** 有有效地理坐标的便签（不含 0,0 占位），用于地图定位与空状态 */
  const mapGeoNotes = useMemo(() => notes.filter((n) => noteHasRenderableMapPosition(n)), [notes]);

  const location = useGeolocation(true);
  const { currentLocation } = location;
  const locationControls = useMapLocationControls({
    projectId: project.id, mapInstance, mapInstanceRef, mapViewMountedRef, navigateToCoords, location
  });

  const borderSearchState = useBorderSearch({
    mapInstance,
    notes,
    onAddNote,
    setBorderGeoJSON,
    setShowBorderPanel
  });

  // Map position management hook
  const { initialMapPosition, handleMapPositionChange } = useMapPosition({
    isMapMode: true,
    projectId: project.id,
    navigateToCoords,
    mapNotes: mapGeoNotes,
    currentLocation,
    defaultCenter
  });

  return {
    msg, t, isTouchFirstInput, mapChromeTone, notes, canModifyNote, denyEdit, mapChromeControlSurface,
    mapChromeContentSurface, mapChromeHoverBg, compactViewport, selection, editorMediaPreviewRequest,
    setEditorMediaPreviewRequest, editorMediaPreviewRequestKeyRef, unplacedMapNotesWithMedia,
    isMarkerDraggingRef, ignoreNextMarkerClickRef, ignoreNextMapClickRef, mapInstance, mapRefCallback,
    mapInstanceRef, mapMarkerPaneDismissIgnoreRef, noteEditorAnimationAnchor, mapViewMountedRef,
    mapShellRef, isMapToolbarEditMode, defaultCenter, borderSearchState, initialMapPosition,
    handleMapPositionChange, location, display, noteSession, transfer, locationControls
  };
}

export type MapWorkspace = ReturnType<typeof useMapWorkspace>;
