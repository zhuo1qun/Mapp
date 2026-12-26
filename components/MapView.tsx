import { usePointClipboard } from './hooks/usePointClipboard';
import { CopySelection } from './note-editor/PointShare';
import { desktopMarkdown } from '../utils/map/desktopMarkdown';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { MapContainer, Marker, GeoJSON } from 'react-leaflet';
import L from 'leaflet';
import { set } from 'idb-keyval';

import { Note, Project, Frame } from '../types';
import { useProjectLayers } from './layer/useProjectLayers';
import {
  isNoteVisibleInUnifiedLayer,
  noteHasRenderableMapPosition,
  sortNotesByLayerStack
} from '../utils/layer/unifiedNoteLayer';
import { ProjectNotesLayerPanel } from './layer/ProjectNotesLayerPanel';
import { MAP_TILE_URL, MAP_TILE_URL_FALLBACK, MAP_SATELLITE_URL, MAP_ATTRIBUTION, MAP_MAX_ZOOM, THEME_COLOR, THEME_COLOR_DARK, MAP_STYLE_OPTIONS } from '../constants';
import { useMapPosition } from '@/components/hooks/useMapPosition';
import { useGeolocation } from '@/components/hooks/useGeolocation';
import { useImageImport } from '@/components/hooks/useImageImport';
import { useMapLayers } from '@/components/hooks/useMapLayers';
import { useMapStyling } from '@/components/hooks/useMapStyling';
import { useBorderSearch } from '@/components/hooks/useBorderSearch';
import { useMapClustering } from '@/components/hooks/useMapClustering';
import { useMapInitialization } from '@/components/hooks/useMapInitialization';
import { useMountedRef } from './hooks/useMountedRef';
import { useMapNoteSession } from './hooks/useMapNoteSession';
import { useMapNoteCreation } from './hooks/useMapNoteCreation';
import { useMapMarkerDrag } from '@/components/hooks/useMapMarkerDrag';
import { useMapNoteSelection } from './hooks/useMapNoteSelection';
import { useMapMarkerSelection } from '@/components/hooks/useMapMarkerSelection';
import { useDataImport } from '@/components/hooks/useDataImport';
import { useFileDrop } from '@/components/hooks/useFileDrop';
import { extractDroppedImageFiles } from '@/utils/media/dataTransferImages';
import { useCsvImport } from '@/components/hooks/useCsvImport';
import { MapWorldMinZoom } from './map/MapWorldMinZoom';
import { MapSmoothZoom } from './map/MapSmoothZoom';
import { MapLongPressHandler } from './map/MapLongPressHandler';
import { MapNavigationHandler } from './map/MapNavigationHandler';
import { TextLabelsLayer } from './map/TextLabelsLayer';
import { MapPositionTracker } from './map/MapPositionTracker';
import { MapScale } from './map/MapScale';
import { MapCenterHandler } from './map/MapCenterHandler';
import {
  MapAttributionPrefix,
  MapCanvasBackground,
  MapCrossfadeTileLayer,
  MapTileDirectionalPrefetch,
  getAdaptiveMapTileKeepBuffer
} from './map/MapTileInfrastructure';
import { MapControls, MapLocateCreateMenu } from './map/MapControls';
import { useMapLocationControls } from './hooks/useMapLocationControls';
import { useMapDisplayControls, useMapLabelShortcut } from './hooks/useMapDisplayControls';
import { useMapToolbar } from './hooks/useMapToolbar';
import { useMapViewportSize } from './hooks/useMapViewportSize';
import { useMapSpatialTransfer } from './hooks/useMapSpatialTransfer';
import { MapSearchPanel, MapSearchPanelBody } from './map/controls/MapSearchPanel';
import { MapLayerControl } from './map/controls/MapLayerControl';
import { NotePreviewCard } from './map/overlays/NotePreviewCard';
import { MapLocationErrorBanner } from './map/overlays/MapLocationErrorBanner';
import { MapLocationEnableBanner } from './map/overlays/MapLocationEnableBanner';
import { MapImportMenuModal } from './map/overlays/MapImportMenuModal';
import { MapTopRightEditToggle } from './map/overlays/MapTopRightEditToggle';
import { MapPreviewTopRightToolbar } from './map/overlays/MapPreviewTopRightToolbar';
import { ClusterMarkerLayer } from './map/layers/ClusterMarkerLayer';
import { MapClickHandler } from './map/MapClickHandler';
import { MapShiftBoxSelect } from './map/MapShiftBoxSelect';
import { MapUnplacedNoteDropHandler } from './map/MapUnplacedNoteDropHandler';
import { UnplacedNotesSidebar } from './map/overlays/MapUnplacedNotesPanel';
import { SettingsPanel } from './SettingsPanel';
import { ChromeToolbarSlot, CHROME_TOOLBAR_WINDOW_CLASS } from './ui/ChromeToolbarSlot';
import { ChromeIconButton } from './ui/ChromeIconButton';
import { parseNoteContent } from '../utils';
import { isPhotoTakenRecently } from '../utils/map/mapUtils';
import { calculateImageFingerprint, calculateFingerprintFromBase64 } from '../utils/media/imageProcessing';
import { loadImage } from '../utils/persistence/storage';
import { useNotesWithResolvedMedia } from '../utils/persistence/useNotesWithResolvedMedia';
import { noteIsMapMediaOnly } from '../utils/persistence/mediaDisplay';
import { buildMapTabExportPayload } from '../utils/map/mapTabExportPayload';
import { buildStandaloneMapTabHtml } from '../utils/map/mapTabExportHtml';
import { downloadTextFile } from '../utils/builtinExamples/projectFromExport';

import { useCompactViewport } from '../utils/ui/useCompactViewport';
import { useStickyValue } from '../utils/ui/useStickyValue';
import {
  mapChromeSurfaceStyle,
  mapChromeControlStyle,
  mapChromeControlHoverBackground,
  mapChromeContentStyle,
  DEFAULT_MAP_UI_CHROME_OPACITY,
  DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM,
  DEFAULT_MAP_UI_CHROME_BLUR_PX,
  type MapChromeAppearance
} from '../utils/map/mapChromeStyle';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { MapNoteSlot } from './map/overlays/MapNoteSlot';
import { DeleteConfirmDialog } from './ui/DeleteConfirmDialog';
import { SaveBeforeCloseDialog } from './ui/SaveBeforeCloseDialog';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface MapViewProps {
  project: Project;
  onAddNote: (note: Note) => void | Promise<void>;
  onUpdateNote: (note: Note) => void | Promise<void>;
  onDeleteNote?: (noteId: string) => void | Promise<void>;
  onToggleEditor: (isOpen: boolean) => void;
  onUpdateProject?: (project: Project) => void;
  navigateToCoords?: { lat: number; lng: number; zoom?: number } | null;
  projectId?: string;
  onNavigateComplete?: () => void;
  onSwitchToBoardView?: (coords?: { x: number; y: number }, mapInstance?: L.Map) => void;
  themeColor?: string;
  mapStyleId?: string;
  onMapStyleChange?: (styleId: string) => void;
  showImportMenu?: boolean;
  setShowImportMenu?: (show: boolean) => void;
  showBorderPanel?: boolean;
  setShowBorderPanel?: (show: boolean) => void;
  borderGeoJSON?: any | null;
  setBorderGeoJSON?: (data: any | null) => void;
  onMapClick?: () => void;
  isUIVisible?: boolean;
  /** 项目侧边栏展开时，Tab 预览态也不能把工作区右上角按钮重新显示出来。 */
  isWorkspaceSidebarOpen?: boolean;
  /** 与 Board / Graph 共用的视图编辑模式（由 App 持有，切换视图时保持） */
  workspaceEditMode: boolean;
  onWorkspaceEditModeChange: (edit: boolean) => void;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  onThemeColorChange?: (color: string) => void;
  uiDarkMode?: boolean;
  onUiDarkModeChange?: (dark: boolean) => void;
  mapUiChromeOpacity?: number;
  mapUiChromeOpacityBottom?: number;
  mapUiChromeBlurPx?: number;
  onMapUiChromeOpacityChange?: (opacity: number) => void;
  onMapUiChromeOpacityBottomChange?: (opacity: number) => void;
  onMapUiChromeBlurPxChange?: (blurPx: number) => void;
  isRouteMode?: boolean;
  setIsRouteMode?: (v: boolean) => void;
  waypoints?: Note[];
  setWaypoints?: (w: Note[]) => void;
  /** 与 App 中「界面外观」一致的面板玻璃样式（设置、编辑器等） */
  panelChromeStyle?: React.CSSProperties;
  chromeAppearance?: MapChromeAppearance;
  /** Playground 复用 Mapping 地图时关闭项目专属的筛选入口。 */
  previewPoint?: Note;
  roomPointList?: boolean;
  onRoomVisibility?: (hidden:Set<string>)=>void;
  showLayerControl?: boolean;
  /** 单条记录的服务端所有权；未传入时保持普通项目的全量可编辑行为。 */
  isOwnPin?: (note: Note) => boolean;
  canEditNote?: (note: Note) => boolean;
  /** 无权编辑时给宿主展示说明；真正的写入仍由宿主服务端二次校验。 */
  onEditDenied?: (note: Note) => void;
  /** Playground 不提供“待定位箱”，新记录按当前地图坐标直接发布。 */
  directMapPlacement?: boolean;
  /** 是否允许将本地照片批量导入当前数据源。 */
  allowPhotoImport?: boolean;
}


export const MapView: React.FC<MapViewProps> = ({
  project,
  workspaceEditMode,
  onWorkspaceEditModeChange,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onToggleEditor,
  onUpdateProject,
  fileInputRef: externalFileInputRef,
  navigateToCoords,
  projectId,
  onNavigateComplete,
  onSwitchToBoardView,
  themeColor = THEME_COLOR,
  mapStyleId = 'carto-light-nolabels',
  onMapStyleChange,
  showImportMenu,
  setShowImportMenu,
  showBorderPanel,
  setShowBorderPanel,
  borderGeoJSON,
  setBorderGeoJSON,
  onMapClick,
  isUIVisible = true,
  isWorkspaceSidebarOpen = false,
  onThemeColorChange,
  uiDarkMode,
  onUiDarkModeChange,
  mapUiChromeOpacity = DEFAULT_MAP_UI_CHROME_OPACITY,
  mapUiChromeOpacityBottom = DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM,
  mapUiChromeBlurPx = DEFAULT_MAP_UI_CHROME_BLUR_PX,
  onMapUiChromeOpacityChange,
  onMapUiChromeOpacityBottomChange,
  onMapUiChromeBlurPxChange,
  isRouteMode: _isRouteMode,
  setIsRouteMode: _setIsRouteMode,
  waypoints: _waypoints,
  setWaypoints: _setWaypoints,
  panelChromeStyle: panelChromeStyleProp,
  chromeAppearance: chromeAppearanceProp,
  previewPoint,
  roomPointList, onRoomVisibility,
  showLayerControl = true,
  isOwnPin,
  canEditNote,
  onEditDenied,
  directMapPlacement = false,
  allowPhotoImport = true
}) => {
  // 触摸设备在拖动时只在停下后补瓦片，避免请求队列反过来拖慢手势；
  // 鼠标设备则沿用 Leaflet 的实时补图路径，横向平移不会等到松手才开始加载。
  const [isTouchFirstInput] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
  );
  const mapChromeTone = useChromeAppearance(chromeAppearanceProp);
  if (!project) return null;
  const notes = project.notes;
  const canModifyNote = useCallback(
    (note: Note) => canEditNote?.(note) ?? true,
    [canEditNote]
  );
  const denyEdit = useCallback(
    (note: Note) => onEditDenied?.(note),
    [onEditDenied]
  );

  const mapChromeSurface =
    panelChromeStyleProp ??
    mapChromeSurfaceStyle(mapUiChromeOpacity, mapUiChromeBlurPx, mapChromeTone);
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
  const {
    showTextLabels, setShowTextLabels, showMapMedia, setShowMapMedia, showMapScale, setShowMapScale,
    pinSize, setPinSize, imageSize, setImageSize, labelSize, setLabelSize, clusterThreshold, setClusterThreshold
  } = useMapDisplayControls();
  const selection = useMapNoteSelection(notes, isUIVisible, showTextLabels);
  const {
    selectedNoteId, selectedNoteIds, preSelectedNotes, selectForDrag,
    selectedNoteRaw, hoveredNoteRaw, hoveredNoteId, setHoveredNoteId, currentPreviewImageIndex, setCurrentPreviewImageIndex,
    clearSelectionTimer, clearMapSelection, selectOnly, handleMapBoxSelectCommit
  } = selection;
  const [pendingKeyboardDeleteIds, setPendingKeyboardDeleteIds] = useState<string[] | null>(null);
  const [editorMediaPreviewRequest, setEditorMediaPreviewRequest] = useState<{ key: number; index: number } | null>(null);
  const editorMediaPreviewRequestKeyRef = useRef(0);
  const {
    unplacedMapNotes, unplacedSidebarRef, isUnplacedSidebarDropTarget, unplacedSidebarDropCount,
    noteCoordOverrides, placeUnlocatedNotes, deleteUnplacedMapNotes, drag: transferDrag
  } = useMapSpatialTransfer({ project, selection, onUpdateNote, onUpdateProject, onDeleteNote });
  const unplacedMapNotesWithMedia = useNotesWithResolvedMedia(unplacedMapNotes);

  const isMarkerDraggingRef = useRef(false);
  const ignoreNextMarkerClickRef = useRef(false);
  const {
    editingNote, isEditorOpen, introNote, noteMotionById, deletingNoteIds, forceSingleNoteIds,
    queuePersistedNoteEditor, openStoredNote, acceptSavedNote, handleDeleteNoteWithExit,
    handleLongPress, handleLongPressRelease, handleLongPressCancel, createMapNote, editorHost, closeMapNoteSlot
  } = useMapNoteSession({ notes, selection, onToggleEditor, onDeleteNote, canModifyNote, denyEdit });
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
  
  // 读取已有图片（可能是存储的图片 ID），用于指纹对比
  const getImageDataForFingerprint = async (imageRef: string): Promise<string | null> => {
    if (!imageRef) return null;
    // 如果是存储的图片 ID，先从 IndexedDB 取出 Base64
    if (imageRef.startsWith('img-')) {
      try {
        const loaded = await loadImage(imageRef);
        if (loaded) return loaded;
      } catch (err) {
        console.warn('Failed to load stored image for fingerprint:', err);
        return null;
      }
    }
    // 已经是 Base64 数据
    return imageRef;
  };
  
  /** 地图顶栏「编辑」与 Board/Graph 共用 App 级状态 */
  const isMapToolbarEditMode = workspaceEditMode;

  useEffect(() => {
    if (!isUIVisible) onWorkspaceEditModeChange(false);
  }, [isUIVisible, onWorkspaceEditModeChange]);

  useMapLabelShortcut(isEditorOpen, setShowTextLabels);

  const [photoImportNotice, setPhotoImportNotice] = useState<string | null>(null);
  const photoImportNoticeTimerRef = useRef<number | null>(null);

  const defaultCenter: [number, number] = [28.1847, 112.9467];
  /** 有有效地理坐标的便签（不含 0,0 占位），用于地图定位与空状态 */
  const mapGeoNotes = useMemo(() => notes.filter((n) => noteHasRenderableMapPosition(n)), [notes]);

  const location = useGeolocation(true);
  const {
    currentLocation, deviceHeading, hasLocationPermission, permissionStatus, isRequestingLocation,
    isSecureContext, locationError, setLocationError, requestLocation
  } = location;
  const {
    locatingActive, locationEnableDismissed, setLocationEnableDismissed,
    handleLocateCurrentPosition, handleEnableLocation, dismissLocationError
  } = useMapLocationControls({
    projectId: project.id, mapInstance, mapInstanceRef, mapViewMountedRef, navigateToCoords, location
  });

  const borderSearchState = useBorderSearch({
    mapInstance,
    notes,
    onAddNote,
    setBorderGeoJSON,
    setShowBorderPanel
  });
  const { pendingPlaceNote, setPendingPlaceNote, handleConvertPendingToNote } = borderSearchState;

  // Map position management hook
  const { initialMapPosition, handleMapPositionChange } = useMapPosition({
    isMapMode: true,
    projectId: project.id,
    navigateToCoords,
    mapNotes: mapGeoNotes,
    currentLocation,
    defaultCenter
  });

  // Image import management hook
  const {
    fileInputRef,
    dataImportInputRef,
    handleImageImport,
  } = useImageImport({
    project,
    notes,
    onUpdateProject,
    onNotesCreated: (newNotes, target, { duplicateCount, unplacedCount }) => {
      // 无 EXIF 坐标的照片需要立即有可见的归宿和下一步操作；切入编辑态后待定位箱会展开，
      // 也会启用「从待定位箱拖到地图」的专用落点。
      if (unplacedCount > 0) {
        onWorkspaceEditModeChange(true);
      }
      if (newNotes.length === 1 && unplacedCount === 0 && duplicateCount === 0) {
        queuePersistedNoteEditor(newNotes[0]);
        return;
      }
      if (newNotes.length > 0 || duplicateCount > 0) {
        if (photoImportNoticeTimerRef.current != null) {
          window.clearTimeout(photoImportNoticeTimerRef.current);
        }
        const positionedCount = newNotes.length - unplacedCount;
        const importNotice =
          newNotes.length === 0
            ? '已有重复图片，未重复导入。'
            : unplacedCount === newNotes.length
              ? `已放入待定位箱 ${unplacedCount} 项，可在地图编辑模式中定位。`
              : unplacedCount > 0
                ? `已创建 ${positionedCount} 个照片点位；${unplacedCount} 项已放入待定位箱。`
                : `已创建 ${newNotes.length} 个照片点位，可点击地图上的点位补充文字。`;
        setPhotoImportNotice(
          duplicateCount > 0 && newNotes.length > 0
            ? `${importNotice} 另有 ${duplicateCount} 项已有重复图片。`
            : importNotice
        );
        photoImportNoticeTimerRef.current = window.setTimeout(() => {
          setPhotoImportNotice(null);
          photoImportNoticeTimerRef.current = null;
        }, 4200);
      }
    },
    mapInstance
  });

  useEffect(() => () => {
    if (photoImportNoticeTimerRef.current != null) {
      window.clearTimeout(photoImportNoticeTimerRef.current);
    }
  }, []);

  const pasteCode = usePointClipboard(project, onUpdateProject, isEditorOpen, selectedNoteIds, added => {
    const points = added.filter(n => n.coords.lat || n.coords.lng).map(n => [n.coords.lat, n.coords.lng] as [number, number]);
    if (points.length) mapInstanceRef.current?.fitBounds(points, { maxZoom: 16, padding: [48, 48] });
    else alert('已添加至项目，可在待定位箱或表格中查看。');
  });
  const { handleDataImport } = useDataImport({ project, onUpdateProject });
  const { handleCsvImport } = useCsvImport({ project, onUpdateProject });
  const { isDragging, dismissDrag, rootProps } = useFileDrop({
    isEditorOpen,
    handleImageImport,
    handleDataImport,
    handleCsvImport
  });

  /** 外部图片投到地图时使用照片自身 GPS；没有 GPS 的图片自动进入待定位箱。 */
  const handleMapShellDrop = useCallback(
    async (event: React.DragEvent<HTMLDivElement>) => {
      if (!allowPhotoImport) {
        event.preventDefault();
        return;
      }
      event.preventDefault();
      const imageFiles = await extractDroppedImageFiles(event.dataTransfer);
      const map = mapInstanceRef.current;
      if (!isEditorOpen && imageFiles.length && map) {
        event.stopPropagation();
        dismissDrag();
        handleImageImport(imageFiles, { target: { kind: 'map-exif' } });
        return;
      }
      rootProps.onDrop(event);
    },
    [allowPhotoImport, dismissDrag, handleImageImport, isEditorOpen, rootProps]
  );

  // Map layers management hook
  const {
    frameLayerVisibility,
    setFrameLayerVisibility,
    showAllFrames,
    setShowAllFrames,
    getFilteredNotes
  } = useMapLayers({
    notes,
    projectFrames: project.frames
  });

  const mapNoteKind: 'preview' | 'editor' | null = isEditorOpen
    ? 'editor'
    : isUIVisible && selectedNoteId && selectedNoteRaw
      ? 'preview'
      : null;
  const {
    mapToolbarRef, settingsButtonRef, frameLayerRef, toolbarSlotKind, mapToolbarMenuTop,
    showSettingsPanel, showFrameLayerPanel, showLocateMenu, showCreateMenu,
    handleToggleSettings, handleToggleLayerPanel, handleToggleLocateMenu, handleToggleCreateMenu,
    handleToggleBorderPanel, handleCloseLocateAndCreateMenus, handleCloseLayerPanel, handleCloseSettings,
    closeMapChrome, closePanelsForPreview
  } = useMapToolbar({
    compactViewport, noteSlotOpen: mapNoteKind != null, showBorderPanel, setShowBorderPanel, setShowImportMenu
  });

  const updateLayerSettings = useCallback((patch: Partial<Project>) => {
    if (project) void onUpdateProject?.({ ...project, ...patch });
  }, [onUpdateProject, project]);
  const {
    standard: graphLayerStandard, layers: mergedMapProjectLayers,
    changeLayers: handleMapGraphLayersChange,
    changeStandard: handleMapLayerStandardChange
  } = useProjectLayers(notes, project, updateLayerSettings);

  const mapCanvasNotes = useMemo(
    () =>
      getFilteredNotes.filter((n) =>
        isNoteVisibleInUnifiedLayer(n, mergedMapProjectLayers, graphLayerStandard)
      ),
    [getFilteredNotes, mergedMapProjectLayers, graphLayerStandard]
  );

  /** 图层过滤后仍仅渲染有坐标的点 */
  const mapRenderedNotesRaw = useMemo(
    () => mapCanvasNotes.filter((n) => noteHasRenderableMapPosition(n)),
    [mapCanvasNotes]
  );
  const mapRenderedNotes = useNotesWithResolvedMedia(mapRenderedNotesRaw);

  /**
   * 临时点与保存后的正式点都交给同一个 marker 图层，以稳定的 note id 交接。
   * 未保存时只是局部状态；保存后真实 note 替换同 id 的临时数据，不会卸载图钉。
   */
  const previewStarted = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!previewPoint) { previewStarted.current = undefined; return; }
    if (!mapInstance || previewStarted.current === previewPoint.id) return;
    const timer = window.setTimeout(() => {
      previewStarted.current = previewPoint.id;
      const {lat,lng} = previewPoint.coords;
      mapInstance.invalidateSize();
      mapInstance.setView([lat,lng],16,{animate:false});
      createMapNote(previewPoint.coords, previewPoint);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [mapInstance,previewPoint,createMapNote]);
  const mapMarkerNotes = useMemo(() => {
    const withIntro =
      !introNote?.id || !introNote.coords || mapRenderedNotes.some((note) => note.id === introNote.id)
        ? mapRenderedNotes
        : [...mapRenderedNotes, introNote as Note];
    return showMapMedia ? withIntro : withIntro.filter((note) => !noteIsMapMediaOnly(note));
  }, [introNote, mapRenderedNotes, showMapMedia]);

  /** 详情卡优先用已解析像素的 note，避免再次卡在「加载中」 */
  const selectedNote = useMemo(() => {
    if (!selectedNoteId) return null;
    return (
      mapRenderedNotes.find((n) => n.id === selectedNoteId) ??
      selectedNoteRaw ??
      null
    );
  }, [selectedNoteId, mapRenderedNotes, selectedNoteRaw]);
  const stickySelectedNote = useStickyValue(selectedNote);

  const hoveredNote = useMemo(() => {
    if (!hoveredNoteId) return null;
    return (
      mapRenderedNotes.find((n) => n.id === hoveredNoteId) ??
      hoveredNoteRaw ??
      null
    );
  }, [hoveredNoteId, mapRenderedNotes, hoveredNoteRaw]);

  const mapNoteStackRank = useMemo(() => {
    const sorted = sortNotesByLayerStack(mapMarkerNotes);
    const m = new Map<string, number>();
    sorted.forEach((n, i) => m.set(n.id, i));
    return m;
  }, [mapMarkerNotes]);

  const handleMapBatchNotes = useCallback(
    async (nextNotes: Note[]) => {
      if (!onUpdateProject) return;
      await onUpdateProject({ ...project, notes: nextNotes });
    },
    [onUpdateProject, project]
  );

  const handleMapUpdateFrame = useCallback(
    (frame: Frame) => {
      if (!onUpdateProject) return;
      void onUpdateProject({
        ...project,
        frames: (project.frames ?? []).map((f) => (f.id === frame.id ? frame : f))
      });
    },
    [onUpdateProject, project]
  );

  const { clusteredMarkers, sortNotes } = useMapClustering({
    mapInstance,
    getFilteredNotes: () => mapMarkerNotes,
    clusterThreshold,
    forceSingleNoteIds
  });
  const { handleMarkerClick, handleClusterClick } = useMapMarkerSelection({
    mapInstance,
    isUIVisible,
    selection,
    ignoreNextMarkerClickRef,
    isMarkerDraggingRef,
    closePanelsForPreview,
    sortNotes
  });
  const {
    handleMarkerDrag,
    handleMarkerDragEnd,
    handleMarkerLongPressDragStart,
    handleMarkerLongPressDrag,
    handleMarkerLongPressDragEnd
  } = useMapMarkerDrag({
    canModifyNote,
    denyEdit,
    onUpdateNote,
    ...transferDrag,
    closeMapChrome,
    onWorkspaceEditModeChange,
    isMarkerDraggingRef,
    ignoreNextMarkerClickRef,
    selectForDrag
  });

  // Map styling management hook
  const { effectiveMapStyle, handleMapStyleChange, tileLayerConfig } = useMapStyling({
    mapStyleId,
    onMapStyleChange
  });

  const mapTileKeepBuffer = useMemo(() => getAdaptiveMapTileKeepBuffer(), []);

  const {
    editorAutoOpenCamera, isCreatingAtLocation, handleCreateAtCurrentLocation, handleCreateFromClipboard, handleImportFromCamera
  } = useMapNoteCreation({
    pasteCode, currentLocation, requestLocation, setLocationError, mapInstanceRef,
    createMapNote, mapViewMountedRef, isEditorOpen, handleCloseLocateAndCreateMenus
  });

  const handleImportFromPhotos = useCallback(() => {
    fileInputRef.current?.click();
  }, [fileInputRef]);

  const handleSaveNote = async (noteData: Partial<Note>) => {
    if (noteData.id && notes.some(n => n.id === noteData.id)) {
      // 确保保留原始note的variant
      const existingNote = notes.find(n => n.id === noteData.id);
      const fullNote: Note = {
        ...existingNote!,
        ...noteData,
        variant: noteData.variant || existingNote!.variant,
        isFavorite: noteData.isFavorite ?? existingNote?.isFavorite ?? false
      } as Note;
      if (!canModifyNote(fullNote)) {
        denyEdit(fullNote);
        throw new Error('没有修改这条便签的权限');
      }
      await onUpdateNote(fullNote);
      acceptSavedNote(fullNote, false);
    } else {
      // Mapping 新建记录永远先进入 Board 待定箱。NoteEditor 会重新组装保存值，
      // 因此在最终落库边界再次固定这个跨视图状态，避免草稿字段被遗漏。
      const fullNote: Note = {
        ...noteData,
        variant: noteData.variant || 'standard',
        isFavorite: noteData.isFavorite ?? false,
        boardX: 0,
        boardY: 0,
        isInitialPosition: directMapPlacement ? false : true
      } as Note;
      await onAddNote(fullNote);
      acceptSavedNote(fullNote, true);
    }
  };

  useEffect(() => {
    const handleSelectedNoteDeleteKey = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (!isUIVisible || isEditorOpen || pendingKeyboardDeleteIds?.length) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && (target.isContentEditable || !!target.closest('[role="dialog"]')))
      ) return;

      const ids = [...selectedNoteIds].filter((id) => {
        const note = notes.find((item) => item.id === id);
        return !!note && canModifyNote(note);
      });
      if (!ids.length && selectedNoteId) {
        const note = notes.find((item) => item.id === selectedNoteId);
        if (note && canModifyNote(note)) ids.push(note.id);
      }
      if (!ids.length) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingKeyboardDeleteIds(ids);
    };
    window.addEventListener('keydown', handleSelectedNoteDeleteKey);
    return () => window.removeEventListener('keydown', handleSelectedNoteDeleteKey);
  }, [canModifyNote, isEditorOpen, isUIVisible, notes, pendingKeyboardDeleteIds, selectedNoteId, selectedNoteIds]);

  // 侧栏「编辑」按钮或地图 label 双击：打开完整便签编辑器
  const handleEditNoteFromLabel = useCallback((noteId: string) => {
    if (!isUIVisible) return;
    const note = notes.find(n => n.id === noteId);
    if (!note) return;
    if (!canModifyNote(note)) {
      denyEdit(note);
      return;
    }

    openStoredNote(note);
    closeMapChrome();
  }, [canModifyNote, closeMapChrome, denyEdit, isUIVisible, notes, openStoredNote]);

  const handleOpenMediaFromPreview = useCallback((noteId: string, mediaIndex: number) => {
    editorMediaPreviewRequestKeyRef.current += 1;
    setEditorMediaPreviewRequest({
      key: editorMediaPreviewRequestKeyRef.current,
      index: mediaIndex
    });
    handleEditNoteFromLabel(noteId);
  }, [handleEditNoteFromLabel]);

  const handleMapMarkerClick = useCallback(
    (note: Note, event?: L.LeafletMouseEvent) => {
      const repeatedSingleSelection =
        !event?.originalEvent?.shiftKey &&
        !isMapToolbarEditMode &&
        isUIVisible &&
        selectedNoteId === note.id &&
        selectedNoteIds.size === 1 &&
        selectedNoteIds.has(note.id) &&
        preSelectedNotes == null;

      if (repeatedSingleSelection) {
        event?.originalEvent?.stopPropagation();
        event?.originalEvent?.stopImmediatePropagation();
        handleEditNoteFromLabel(note.id);
        return;
      }
      handleMarkerClick(note, event);
    },
    [
      handleEditNoteFromLabel,
      handleMarkerClick,
      isMapToolbarEditMode,
      isUIVisible,
      preSelectedNotes,
      selectedNoteId,
      selectedNoteIds
    ]
  );

  const handleMapShiftBoxSelectClaimed = useCallback(() => {
    ignoreNextMapClickRef.current = true;
  }, []);

  const handleMapClickInternal = useCallback((e: L.LeafletMouseEvent) => {
    // 若点击的是展开的 label（或 label 组），不要清空选择，让 TextLabelsLayer 的 onSelectNote 处理
    const target = e.originalEvent?.target as HTMLElement;
    if (
      // 详情卡现在与地图按钮共用 MapContainer 内的布局壳；卡片及其按钮点击不是地图空白点击。
      target?.closest?.('.mapping-preview-selectable') ||
      target?.closest?.('.pre-selected-labels-container') ||
      target?.closest?.('.pre-selected-label-item') ||
      // Clicking a pin should not clear selection (otherwise label may show but edit button won't).
      target?.closest?.('.custom-icon') ||
      (target?.closest?.('.leaflet-marker-icon') && !target?.closest?.('.user-location-marker')) ||
      target?.closest?.('.custom-pending-marker')
    ) {
      return;
    }
    if (ignoreNextMapClickRef.current) {
      ignoreNextMapClickRef.current = false;
      return;
    }
    // 与 Board 一致：按住 Shift 点空白地图不取消多选（仍处理 pending / onMapClick）
    if (isUIVisible && e.originalEvent?.shiftKey) {
      if (pendingPlaceNote) {
        setPendingPlaceNote(null);
      }
      if (onMapClick) {
        onMapClick();
      }
      return;
    }
    if (!isUIVisible) clearSelectionTimer();
    clearMapSelection();
    setHoveredNoteId(null);
    if (pendingPlaceNote) {
      setPendingPlaceNote(null);
    }
    if (onMapClick) {
      onMapClick();
    }
  }, [pendingPlaceNote, onMapClick, isUIVisible, clearSelectionTimer, clearMapSelection]);

  const exportStandaloneMapTab = useCallback(async () => {
    if (!mapInstance) return;
    try {
      const payload = await buildMapTabExportPayload(project, themeColor, mapStyleId, mapInstance, {
        pinSize,
        imageSize,
        labelSize,
        clusterThreshold,
        showTextLabels,
        borderGeoJSON: borderGeoJSON ?? null
      });
      const html = buildStandaloneMapTabHtml(payload);
      const safe = (project.name || 'map').replace(/[/\\?%*:|"<>]/g, '_');
      downloadTextFile(`${safe}-map-tab-demo.html`, html, 'text/html;charset=utf-8');
    } catch (e) {
      console.error(e);
      window.alert('导出失败，请稍后再试');
    }
  }, [
    mapInstance,
    project,
    themeColor,
    mapStyleId,
    pinSize,
    imageSize,
    labelSize,
    clusterThreshold,
    showTextLabels,
    borderGeoJSON
  ]);

  return (
    <div
      id="map-view-container"
      ref={mapShellRef}
      className={`relative w-full h-full z-0 bg-gray-100 ${rootProps.className}`}
      style={rootProps.style}
      onDragEnter={rootProps.onDragEnter}
      onDragOver={rootProps.onDragOver}
      onDragLeave={rootProps.onDragLeave}
      onDragOverCapture={event => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={async event => {
        const files = Array.from(event.dataTransfer.files);
        if (!files.length || !files.every(file => /\.md$/i.test(file.name))) return handleMapShellDrop(event);
        event.preventDefault();
        event.stopPropagation();
        const leaflet = mapInstance;
        if (!leaflet) return;
        const position = leaflet.mouseEventToLatLng(event.nativeEvent);
        try {
          for (const file of files) {
            const note = desktopMarkdown(await file.text(), file.name, position);
            await onAddNote(note);
            leaflet.panTo(note.coords);
          }
        } catch (error) { console.error(error); window.alert('Markdown 便签导入失败，请检查项目是否可写'); }
      }}
      onDragEnd={rootProps.onDragEnd}
    >
      {isUIVisible && !isEditorOpen && selectedNoteIds.size > 1 && (
        <div className="absolute left-1/2 top-16 z-[1100] flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-3 py-1 text-sm text-gray-700 shadow-lg">
          已选 {selectedNoteIds.size} 个点位
          <CopySelection className="rounded-full p-2 hover:bg-black/5" notes={notes.filter(n => selectedNoteIds.has(n.id))} />
        </div>
      )}
      <MapContainer 
        key={project.id}
        center={initialMapPosition?.center || defaultCenter}
        zoom={initialMapPosition?.zoom ?? 16}
        maxZoom={MAP_MAX_ZOOM}
        zoomSnap={0}
        zoomDelta={0.5}
        // Keep the previous zoom level visible as a deliberately low-detail fallback.
        // Leaflet retains its parent/child tiles during this fade, then replaces them
        // one-by-one as the target zoom arrives — the same progressive pattern used by
        // mature map apps to avoid an empty canvas while zooming out.
        fadeAnimation
        scrollWheelZoom={false}
        touchZoom={false}
        crs={L.CRS.EPSG3857}
        style={{
          height: '100%',
          width: '100%',
          backgroundColor: effectiveMapStyle === 'blank' ? '#ffffff' : '#dddddd'
        }}
        zoomControl={false}
        ref={mapRefCallback}
        doubleClickZoom={false}
        boxZoom={false}
      >
        <MapAttributionPrefix />
        <MapCanvasBackground color={effectiveMapStyle === 'blank' ? '#ffffff' : '#dddddd'} />
        <MapSmoothZoom
          sensitivity={1.5}
          trackpadPinchSensitivity={0.004}
          // Touch-first devices use Leaflet's native pinch handler; wheel zoom
          // keeps its existing quicker, inertial desktop behaviour.
          touchSensitivity={1}
          inertia
          touchInertia={false}
        />
        <MapWorldMinZoom />
        <MapNavigationHandler coords={navigateToCoords} onComplete={onNavigateComplete} />
        <MapPositionTracker onPositionChange={handleMapPositionChange} />
        {showMapScale && !isWorkspaceSidebarOpen ? <MapScale color={mapChromeTone === 'dark' ? '#ffffff' : '#111827'} /> : null}
        <MapClickHandler onClick={handleMapClickInternal} />
        <MapUnplacedNoteDropHandler
          enabled={isUIVisible && isMapToolbarEditMode && unplacedMapNotes.length > 0}
          onDropNotes={placeUnlocatedNotes}
        />
        {isUIVisible && (
          <MapShiftBoxSelect
            enabled={isUIVisible}
            notes={mapMarkerNotes}
            noteCoordOverrides={noteCoordOverrides}
            onBoxCommit={handleMapBoxSelectCommit}
            onInteractionClaimed={handleMapShiftBoxSelectClaimed}
            themeColor={themeColor}
          />
        )}
        {effectiveMapStyle !== 'blank' && (
          <MapTileDirectionalPrefetch
            url={tileLayerConfig.url}
            maxZoom={tileLayerConfig.maxZoom}
            maxNativeZoom={tileLayerConfig.maxNativeZoom}
          />
        )}
        {effectiveMapStyle !== 'blank' ? (
          <MapCrossfadeTileLayer
            styleId={effectiveMapStyle}
            {...tileLayerConfig}
            updateWhenIdle={isTouchFirstInput}
            keepBuffer={mapTileKeepBuffer}
          />
        ) : null}
        
        <MapLongPressHandler
          onLongPress={handleLongPress}
          onLongPressRelease={handleLongPressRelease}
          onLongPressCancel={handleLongPressCancel}
          isPreviewMode={!isUIVisible}
        />

        {pendingPlaceNote && (
          <Marker
            position={[pendingPlaceNote.lat, pendingPlaceNote.lng]}
            icon={L.divIcon({
              className: 'custom-pending-marker',
              html: `
                <div class="flex flex-col items-center">
                  <div style="
                    background-color: white;
                    padding: 6px 12px;
                    border-radius: 12px;
                    box-shadow: 0 4px 15px rgba(0,0,0,0.15);
                    border: 2px solid ${themeColor};
                    white-space: nowrap;
                    font-size: 14px;
                    font-weight: 600;
                    color: #1f2937;
                    cursor: pointer;
                    animation: bounce-in 0.3s ease-out;
                  ">
                    ${pendingPlaceNote.name}
                  </div>
                  <div style="
                    width: 0;
                    height: 0;
                    border-left: 6px solid transparent;
                    border-right: 6px solid transparent;
                    border-top: 6px solid ${themeColor};
                  "></div>
                </div>
                <style>
                  @keyframes bounce-in {
                    0% { transform: scale(0.3); opacity: 0; }
                    70% { transform: scale(1.05); opacity: 1; }
                    100% { transform: scale(1); }
                  }
                </style>
              `,
              iconSize: [120, 40],
              iconAnchor: [60, 40]
            })}
            eventHandlers={{
              click: (e) => {
                L.DomEvent.stopPropagation(e);
                handleConvertPendingToNote();
              }
            }}
          />
        )}

        {borderGeoJSON && (
          <GeoJSON 
            data={borderGeoJSON} 
            style={{ 
              color: themeColor, 
              weight: 3, 
              opacity: 0.8,
              fill: false,
              fillOpacity: 0,
              dashArray: '5, 10'
            }} 
          />
        )}
        
        <MapCenterHandler 
          center={initialMapPosition?.center || defaultCenter}
          zoom={initialMapPosition?.zoom ?? 16}
          allowLateCenterUpdate={false}
          lateCenter={null}
          lateZoom={16}
        />
        
        <TextLabelsLayer
          notes={mapMarkerNotes}
          showTextLabels={showTextLabels}
          pinSize={pinSize}
          imageSize={imageSize}
          showMedia={showMapMedia}
          labelSize={labelSize}
          themeColor={themeColor}
          clusteredMarkers={clusteredMarkers}
          selectedNoteId={selectedNoteId}
          selectedNoteIds={selectedNoteIds}
          preSelectedNotes={preSelectedNotes}
          isPreviewMode={!isUIVisible}
          hoveredNoteId={hoveredNoteId}
          noteCoordOverrides={noteCoordOverrides}
          mapUiChromeOpacity={mapUiChromeOpacity}
          mapUiChromeBlurPx={mapUiChromeBlurPx}
          chromeAppearance={mapChromeTone}
          onLabelDoubleClickEdit={
            isUIVisible && isMapToolbarEditMode ? handleEditNoteFromLabel : undefined
          }
          onSelectedLabelClick={
            isUIVisible && !isMapToolbarEditMode ? handleEditNoteFromLabel : undefined
          }
          onSelectNote={(noteId) => {
            if (
              !isMapToolbarEditMode &&
              selectedNoteId === noteId &&
              selectedNoteIds.size === 1 &&
              selectedNoteIds.has(noteId) &&
              preSelectedNotes == null
            ) {
              handleEditNoteFromLabel(noteId);
              return;
            }
            closePanelsForPreview();
            selectOnly(noteId);
          }}
          onClearSelection={clearMapSelection}
        />

        {/* User Location Indicator - visual only; must not block long-press / map gestures */}
        {hasLocationPermission && currentLocation && mapInstance && (
          <Marker
            position={[currentLocation.lat, currentLocation.lng]}
            interactive={false}
            keyboard={false}
            icon={L.divIcon({
              className: 'user-location-marker',
              html: `<div style="
                position: relative;
                width: 48px;
                height: 48px;
              ">
                <!-- Rounded direction triangle; rotates around the location dot. -->
                <div style="
                  position: absolute;
                  top: 0;
                  left: 0;
                  width: 48px;
                  height: 48px;
                  transform: rotate(${deviceHeading || 0}deg);
                  transform-origin: 24px 24px;
                  transition: transform 0.15s ease-out;
                ">
                  <svg
                    width="16"
                    height="17"
                    viewBox="0 0 16 17"
                    aria-hidden="true"
                    style="position:absolute;left:16px;top:1px;overflow:visible;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,0.2));"
                  >
                    <path
                      fill="${themeColor}"
                      d="M7.02 2.08C7.45 1.16 8.55 1.16 8.98 2.08L15.06 14.08C15.58 15.12 14.65 16.25 13.54 15.9L8.42 14.3C8.15 14.22 7.85 14.22 7.58 14.3L2.46 15.9C1.35 16.25.42 15.12.94 14.08L7.02 2.08Z"
                    />
                  </svg>
                </div>

                <!-- Center dot (12px radius) -->
                <div style="
                  position: absolute;
                  top: 18px;
                  left: 18px;
                  width: 12px;
                  height: 12px;
                  background-color: ${themeColor};
                  border: 2px solid white;
                  border-radius: 50%;
                  box-shadow: 0 2px 4px rgba(0,0,0,0.3);
                "></div>
              </div>`,
              iconSize: [48, 48],
              iconAnchor: [24, 24]
            })}
            zIndexOffset={1000}
          />
        )}

        <MapLocationEnableBanner
          // `unknown` / `prompt` 时不抢在浏览器原生权限框前弹应用内窗口；
          // 用户点定位、新建或拍照时会直接触发浏览器授权。仅明确拒绝或不安全环境才提示原因。
          visible={(permissionStatus === 'denied' || !isSecureContext) && !locationEnableDismissed && !locationError}
          isRequesting={isRequestingLocation || locatingActive}
          insecureContext={!isSecureContext}
          themeColor={themeColor}
          chromeSurfaceStyle={mapChromeContentSurface}
          chromeAppearance={mapChromeTone}
          onEnable={handleEnableLocation}
          onDismiss={() => setLocationEnableDismissed(true)}
        />

        <MapLocationErrorBanner
          locationError={locationError}
          isLocating={locatingActive || isRequestingLocation}
          themeColor={themeColor}
          chromeSurfaceStyle={mapChromeContentSurface}
          chromeAppearance={mapChromeTone}
          onRetry={handleEnableLocation}
          onClose={dismissLocationError}
        />
        
        <ClusterMarkerLayer isOwnPin={isOwnPin}
          clusteredMarkers={clusteredMarkers}
          fallbackNotes={mapMarkerNotes}
          noteStackRank={mapNoteStackRank}
          showTextLabels={showTextLabels}
          pinSize={pinSize}
          imageSize={imageSize}
          showMedia={showMapMedia}
          themeColor={themeColor}
          mapInstance={mapInstance}
          onMarkerClick={handleMapMarkerClick}
          onClusterClick={handleClusterClick}
          onMarkerHover={(note) => setHoveredNoteId(note?.id ?? null)}
          noteCoordOverrides={noteCoordOverrides}
          selectedNoteId={selectedNoteId}
          selectedNoteIds={selectedNoteIds}
          isPreviewMode={!isUIVisible}
          isEditMode={isMapToolbarEditMode}
          canEditNote={canEditNote}
          onMarkerDragEnd={handleMarkerDragEnd}
          onMarkerDrag={handleMarkerDrag}
          onMarkerLongPressDragStart={handleMarkerLongPressDragStart}
          onMarkerLongPressDrag={handleMarkerLongPressDrag}
          onMarkerLongPressDragEnd={handleMarkerLongPressDragEnd}
          deletingNoteIds={deletingNoteIds}
          noteMotionById={noteMotionById}
        />

        {isUIVisible && (
          <div
            data-allow-context-menu
            data-mapp-chrome-ui=""
            className={`fixed ui-workspace-safe-top z-[var(--z-map-toolbar)] flex flex-col items-start gap-2 pointer-events-none sm:gap-3 ui-workspace-left ${
              toolbarSlotKind ? 'map-toolbar--sheet-open' : ''
            }`}
          >
              <div
                  ref={mapToolbarRef}
                  className="flex justify-between items-center w-full pointer-events-none gap-2"
              >
                <div
                  className="flex flex-row flex-nowrap gap-1.5 sm:gap-2 pointer-events-auto items-center min-h-10 sm:min-h-12"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <MapControls
                    onLocateCurrentPosition={handleLocateCurrentPosition}
                    isLocating={locatingActive}
                    mapNotes={mapRenderedNotes}
                    themeColor={themeColor}
                    chromeSurfaceStyle={mapChromeControlSurface}
                    menuChromeSurfaceStyle={mapChromeContentSurface}
                    menuChromeAppearance={mapChromeTone}
                    chromeHoverBackground={mapChromeHoverBg}
                    settingsOpen={showSettingsPanel}
                    settingsButtonRef={settingsButtonRef}
                    onOpenSettings={handleToggleSettings}
                    onCreateAtCurrentLocation={handleCreateAtCurrentLocation}
                    onCreateFromClipboard={handleCreateFromClipboard}
                    onImportFromPhotos={handleImportFromPhotos}
                    onImportFromCamera={handleImportFromCamera}
                    isCreatingAtLocation={isCreatingAtLocation}
                    showLocateMenu={showLocateMenu}
                    showCreateMenu={showCreateMenu}
                    onToggleLocateMenu={handleToggleLocateMenu}
                    onToggleCreateMenu={handleToggleCreateMenu}
                    onCloseMenus={handleCloseLocateAndCreateMenus}
                    hostedWindow
                    compactViewport={compactViewport}
                    compactUnplacedTrayOpen={isMapToolbarEditMode || isDragging}
                    hideCompactCreate={isMapToolbarEditMode}
                    allowPhotoImport={allowPhotoImport}
                  />
                  {showLayerControl ? <MapLayerControl roomPointList={roomPointList}
                    showPanel={showFrameLayerPanel}
                    onTogglePanel={handleToggleLayerPanel}
                    onClosePanel={handleCloseLayerPanel}
                    themeColor={themeColor}
                    chromeSurfaceStyle={mapChromeControlSurface}
                    menuChromeSurfaceStyle={mapChromeContentSurface}
                    menuChromeAppearance={mapChromeTone}
                    chromeHoverBackground={mapChromeHoverBg}
                    frames={project.frames}
                    frameLayerVisibility={frameLayerVisibility}
                    setFrameLayerVisibility={setFrameLayerVisibility}
                    showAllFrames={showAllFrames}
                    setShowAllFrames={setShowAllFrames}
                    frameLayerRef={frameLayerRef}
                    layerGroupStandard={graphLayerStandard}
                    hostedWindow
                    unifiedNotesLayerSlot={null}
                  /> : null}
                </div>
                <div
                  className="fixed right-2 ui-workspace-safe-top ui-workspace-safe-right z-[var(--z-map-toolbar)] flex h-10 shrink-0 items-center gap-1.5 pointer-events-auto sm:right-4 sm:h-12 sm:gap-2"
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <MapSearchPanel
                    isOpen={!!showBorderPanel}
                    onToggle={handleToggleBorderPanel}
                    themeColor={themeColor}
                    chromeSurfaceStyle={mapChromeControlSurface}
                    menuChromeSurfaceStyle={mapChromeContentSurface}
                    menuChromeAppearance={mapChromeTone}
                    chromeHoverBackground={mapChromeHoverBg}
                    borderSearch={borderSearchState}
                    borderGeoJSON={borderGeoJSON}
                    onClearBorder={() => setBorderGeoJSON?.(null)}
                    onClose={() => setShowBorderPanel?.(false)}
                    hostedWindow
                  />
                  <MapTopRightEditToggle
                    isEditMode={isMapToolbarEditMode}
                    themeColor={themeColor}
                    chromeSurfaceStyle={mapChromeControlSurface}
                    chromeHoverBackground={mapChromeHoverBg}
                    onEnterEdit={() => onWorkspaceEditModeChange(true)}
                    onExitEdit={() => {
                      onWorkspaceEditModeChange(false);
                    }}
                  />
                </div>
              </div>

              <ChromeToolbarSlot
                kind={toolbarSlotKind}
                onClose={() => closeMapChrome()}
                appearance={mapChromeTone}
                top={mapToolbarMenuTop}
                dismissIgnoreRefs={[mapToolbarRef]}
                resolve={(kind) => {
                  const menuStyle = mapChromeContentSurface;
                  if (kind === 'settings') {
                    return {
                      align: 'start' as const,
                      surface: 'window' as const,
                      backdropLabel: '关闭设置',
                      className: CHROME_TOOLBAR_WINDOW_CLASS,
                      style: menuStyle,
                      role: 'dialog',
                      'aria-label': '设置',
                      children: (
                        <SettingsPanel
                          shell={false}
                          isOpen={showSettingsPanel}
                          onClose={handleCloseSettings}
                          anchorRef={settingsButtonRef}
                          settingsContextView="map"
                          themeColor={themeColor}
                          onThemeColorChange={(color) => {
                            onThemeColorChange?.(color);
                          }}
                          uiDarkMode={uiDarkMode}
                          onUiDarkModeChange={onUiDarkModeChange}
                          mapUiChromeOpacity={mapUiChromeOpacity}
                          onMapUiChromeOpacityChange={onMapUiChromeOpacityChange ?? (() => {})}
                          mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
                          onMapUiChromeOpacityBottomChange={onMapUiChromeOpacityBottomChange ?? (() => {})}
                          mapUiChromeBlurPx={mapUiChromeBlurPx}
                          onMapUiChromeBlurPxChange={onMapUiChromeBlurPxChange ?? (() => {})}
                          currentMapStyle={mapStyleId || 'carto-light-nolabels'}
                          onMapStyleChange={handleMapStyleChange}
                          pinSize={pinSize}
                          onPinSizeChange={setPinSize}
                          imageSize={imageSize}
                          onImageSizeChange={setImageSize}
                          clusterThreshold={clusterThreshold}
                          onClusterThresholdChange={setClusterThreshold}
                          labelSize={labelSize}
                          onLabelSizeChange={setLabelSize}
                          showTextLabels={showTextLabels}
                          onShowTextLabelsChange={setShowTextLabels}
                          showMapMedia={showMapMedia}
                          onShowMapMediaChange={setShowMapMedia}
                          showMapScale={showMapScale}
                          onShowMapScaleChange={setShowMapScale}
                          onExportHtml={() => void exportStandaloneMapTab()}
                        />
                      )
                    };
                  }
                  if (kind === 'layer') {
                    return {
                      align: 'start' as const,
                      surface: 'window' as const,
                      backdropLabel: roomPointList?'关闭全部点位':'关闭筛选',
                      className: CHROME_TOOLBAR_WINDOW_CLASS,
                      style: menuStyle,
                      role: 'dialog',
                      'aria-label': roomPointList?'全部点位':'筛选',
                      children: roomPointList || onUpdateProject ? (
                        <ProjectNotesLayerPanel pointsOnly={roomPointList} onRoomVisibility={onRoomVisibility}
                          themeColor={themeColor}
                          panelChromeStyle={mapChromeContentSurface}
                          chromeAppearance={mapChromeTone}
                          variant="dock"
                          flow
                          hosted
                          dockAlign="start"
                          projectId={project.id}
                          merged={mergedMapProjectLayers}
                          layerGroupStandard={graphLayerStandard}
                          onLayerGroupStandardChange={handleMapLayerStandardChange}
                          onStateChange={handleMapGraphLayersChange}
                          notes={notes}
                          onUpdateNote={onUpdateNote}
                          onBatchUpdateNotes={handleMapBatchNotes}
                          frames={project.frames ?? []}
                          onUpdateFrame={onUpdateProject ? handleMapUpdateFrame : undefined}
                          onActivateNote={(note) => {
                            if (!mapInstance || !noteHasRenderableMapPosition(note)) return;
                            if(roomPointList){
                              handleCloseLayerPanel();
                              selectOnly(note.id);
                            }
                            mapInstance.flyTo(
                              [note.coords.lat, note.coords.lng],
                              Math.max(mapInstance.getZoom(), 15),
                              { duration: 0.85 }
                            );
                          }}
                        />
                      ) : null
                    };
                  }
                  if (kind === 'search') {
                    return {
                      align: 'end' as const,
                      surface: 'window' as const,
                      backdropLabel: '关闭检索',
                      className: `${CHROME_TOOLBAR_WINDOW_CLASS} map-keyboard-search overflow-y-auto p-3`,
                      style: menuStyle,
                      role: 'dialog',
                      'aria-label': '检索',
                      children: (
                        <MapSearchPanelBody
                          themeColor={themeColor}
                          borderSearch={borderSearchState}
                          borderGeoJSON={borderGeoJSON}
                          onClearBorder={() => setBorderGeoJSON?.(null)}
                        />
                      )
                    };
                  }
                  return {
                    align: 'start' as const,
                    surface: 'menu' as const,
                    backdropLabel: '关闭操作菜单',
                    className: `w-52 ${menuStyle ? '' : 'bg-white'}`,
                    style: menuStyle,
                    children: (
                      <MapLocateCreateMenu
                        kind={kind === 'create' ? 'create' : 'locate'}
                        isLocating={locatingActive}
                        isCreatingAtLocation={isCreatingAtLocation}
                        chromeHoverBackground={mapChromeHoverBg}
                        onLocateCurrentPosition={handleLocateCurrentPosition}
                        onCreateAtCurrentLocation={handleCreateAtCurrentLocation}
                        onCreateFromClipboard={handleCreateFromClipboard}
                        onImportFromPhotos={handleImportFromPhotos}
                        onCloseMenus={handleCloseLocateAndCreateMenus}
                        mapNotes={mapRenderedNotes}
                      />
                    )
                  };
                }}
              />

              {/* 预览卡已迁入 ChromeNoteSlot */}
            </div>
        )}

        <div
          className="ui-map-long-press-safe-top pointer-events-none absolute left-0 right-0 z-[400] flex justify-center"
          data-mapp-export-ui=""
        >
          <div className="relative">
            <div
              className={`animate-bounce whitespace-nowrap rounded-full border border-gray-100/80 px-4 py-2 text-sm shadow-lg map-chrome-content-${mapChromeTone}`}
              style={mapChromeControlSurface}
            >
              Long press anywhere to pin
            </div>
          </div>
        </div>

      </MapContainer>

      {!directMapPlacement ? <UnplacedNotesSidebar
        open={
          // 待定位箱是编辑工作流的一部分，不能与浏览模式工具栏共用 isUIVisible。
          // 窄屏侧栏/临时界面切换时后者可能短暂为 false，导致仍在编辑却把箱子卸载。
          isMapToolbarEditMode || isDragging
        }
        notes={unplacedMapNotesWithMedia}
        themeColor={themeColor}
        chromeSurfaceStyle={mapChromeContentSurface}
        panelRef={unplacedSidebarRef}
        isDropTarget={isUnplacedSidebarDropTarget}
        dropCount={unplacedSidebarDropCount}
        isDark={mapChromeTone === 'dark'}
        placementDragMime="application/x-mapp-unplaced-note"
        onDeleteSelected={deleteUnplacedMapNotes}
        onDropFiles={(files) => {
          dismissDrag();
          const items = Array.from(files);
          const imageFiles = items.filter((file) =>
            file.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif|avif|tiff?)$/i.test(file.name)
          );
          if (imageFiles.length) {
            handleImageImport(imageFiles, { target: { kind: 'unplaced' } });
            return;
          }
          const dataFile = items.find((file) => file.type === 'application/json' || file.name.endsWith('.json'));
          const csvFile = items.find((file) => file.type === 'text/csv' || file.name.toLowerCase().endsWith('.csv'));
          if (dataFile) handleDataImport(dataFile);
          else if (csvFile) handleCsvImport(csvFile);
        }}
      /> : null}

      {/* 预览模式：顶栏仅保留搜索、图层与导出（与正常模式顶栏分离） */}
      {!isUIVisible && !isWorkspaceSidebarOpen && (
        <MapPreviewTopRightToolbar
          showBorderPanel={!!showBorderPanel}
          onToggleBorderPanel={handleToggleBorderPanel}
          themeColor={themeColor}
          chromeSurfaceStyle={mapChromeControlSurface}
          menuChromeSurfaceStyle={mapChromeContentSurface}
          menuChromeAppearance={mapChromeTone}
          chromeHoverBackground={mapChromeHoverBg}
          borderSearch={borderSearchState}
          borderGeoJSON={borderGeoJSON}
          onClearBorder={() => setBorderGeoJSON?.(null)}
          onCloseBorderPanel={() => setShowBorderPanel?.(false)}
          onExportStandaloneTab={() => void exportStandaloneMapTab()}
        />
      )}
      
      {isUIVisible ? (
        <MapNoteSlot
          kind={mapNoteKind}
          onClose={closeMapNoteSlot}
          appearance={mapChromeTone}
          motionAnchor={noteEditorAnimationAnchor}
          toolbarRef={mapToolbarRef}
          markerPaneRef={mapMarkerPaneDismissIgnoreRef}
          compactViewport={compactViewport}
          contentSurfaceStyle={mapChromeContentSurface}
          menuTop={mapToolbarMenuTop}
          editorControls={editorHost.editorProps}
          onSave={handleSaveNote}
          onDelete={handleDeleteNoteWithExit}
          editingNote={editingNote}
          notes={notes}
          autoOpenCamera={editorAutoOpenCamera}
          onSwitchToBoardView={onSwitchToBoardView}
          mapInstance={mapInstance}
          themeColor={themeColor}
          mapUiChromeOpacity={mapUiChromeOpacity}
          mapUiChromeBlurPx={mapUiChromeBlurPx}
          selectedNote={stickySelectedNote}
          currentImageIndex={currentPreviewImageIndex}
          onImageIndexChange={setCurrentPreviewImageIndex}
          canModifyNote={canModifyNote}
          onOpenSelectedNote={handleEditNoteFromLabel}
          onOpenSelectedMedia={handleOpenMediaFromPreview}
          editorMediaPreviewRequest={editorMediaPreviewRequest}
          onEditorMediaPreviewConsumed={() => setEditorMediaPreviewRequest(null)}
          isEditMode={isMapToolbarEditMode}
        />
      ) : null}

      <SaveBeforeCloseDialog
        {...editorHost.dialogProps}
        themeColor={themeColor}
        panelChromeStyle={mapChromeContentSurface}
      />

      <DeleteConfirmDialog
        open={!!pendingKeyboardDeleteIds?.length}
        variant={(pendingKeyboardDeleteIds?.length ?? 0) > 1 ? 'notes-batch' : 'note'}
        titleHint={
          pendingKeyboardDeleteIds?.length === 1
            ? parseNoteContent(notes.find((note) => note.id === pendingKeyboardDeleteIds[0])?.text || '').title || '无标题'
            : undefined
        }
        batchCount={pendingKeyboardDeleteIds?.length}
        themeColor={themeColor}
        panelChromeStyle={mapChromeContentSurface}
        onCancel={() => setPendingKeyboardDeleteIds(null)}
        onConfirm={() => {
          const ids = pendingKeyboardDeleteIds ?? [];
          setPendingKeyboardDeleteIds(null);
          void Promise.all(ids.map((id) => handleDeleteNoteWithExit(id)));
        }}
      />

      {/* Tab 预览没有左上按钮组，继续使用独立 fixed 详情卡。 */}
      {!isUIVisible && (hoveredNote ?? selectedNote) && (
        <NotePreviewCard
          note={(hoveredNote ?? selectedNote)!}
          currentImageIndex={currentPreviewImageIndex}
          onImageIndexChange={setCurrentPreviewImageIndex}
          chromeSurfaceStyle={mapChromeContentSurface}
          chromeAppearance={mapChromeTone}
        />
      )}

      {/* 隐藏的文件输入 */}
      <input
        ref={(el) => {
          (fileInputRef as React.MutableRefObject<HTMLInputElement | null>).current = el;
          if (externalFileInputRef) (externalFileInputRef as React.MutableRefObject<HTMLInputElement | null>).current = el;
        }}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => handleImageImport(e.target.files)}
      />
      <input
        ref={dataImportInputRef}
        type="file"
        accept=".json,application/json,.csv,text/csv"
        style={{ display: 'none' }}
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const isCsv =
              file.type === 'text/csv' ||
              file.name.toLowerCase().endsWith('.csv');
            if (isCsv) {
              handleCsvImport(file);
            } else {
              handleDataImport(file);
            }
            e.target.value = '';
          }
        }}
      />

      {photoImportNotice ? (
        <div
          role="status"
          className="fixed bottom-20 ui-workspace-safe-bottom-20 left-1/2 z-[2500] w-[min(calc(100vw-2rem),25rem)] -translate-x-1/2 rounded-xl border border-white/60 px-4 py-3 text-center text-sm font-medium text-gray-800 shadow-lg"
          style={mapChromeContentSurface}
        >
          {photoImportNotice}
        </div>
      ) : null}

      {/* Settings hosted by ChromeToolbarSlot */}

      <MapImportMenuModal
        open={!!showImportMenu}
        chromeSurfaceStyle={mapChromeContentSurface}
        chromeAppearance={mapChromeTone}
        chromeHoverBackground={mapChromeHoverBg}
        onClose={() => setShowImportMenu?.(false)}
        onImportPhotos={() => fileInputRef.current?.click()}
        onImportData={() => dataImportInputRef.current?.click()}
        onImportCamera={handleImportFromCamera}
      />
    </div>
  );
};
