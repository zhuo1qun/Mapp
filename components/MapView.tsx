import { CopySelection } from './note-editor/PointShare';
import React from 'react';
import { MapContainer } from 'react-leaflet';
import L from 'leaflet';
import { Note, Project } from '../types';
import { MAP_MAX_ZOOM, THEME_COLOR } from '../constants';
import { MapWorldMinZoom } from './map/MapWorldMinZoom';
import { MapSmoothZoom } from './map/MapSmoothZoom';
import { MapLongPressHandler } from './map/MapLongPressHandler';
import { MapNavigationHandler } from './map/MapNavigationHandler';
import { TextLabelsLayer } from './map/TextLabelsLayer';
import { MapPositionTracker } from './map/MapPositionTracker';
import { MapScale } from './map/MapScale';
import {
  MapAttributionPrefix,
  MapCanvasBackground,
  MapCrossfadeTileLayer,
  MapTileDirectionalPrefetch
} from './map/MapTileInfrastructure';
import { ClusterMarkerLayer } from './map/layers/ClusterMarkerLayer';
import { MapClickHandler } from './map/MapClickHandler';
import { MapShiftBoxSelect } from './map/MapShiftBoxSelect';
import { MapUnplacedNoteDropHandler } from './map/MapUnplacedNoteDropHandler';
import {
  DEFAULT_MAP_UI_CHROME_OPACITY,
  DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM,
  DEFAULT_MAP_UI_CHROME_BLUR_PX,
  type MapChromeAppearance
} from '../utils/map/mapChromeStyle';
import { useMapWorkspace } from './map/useMapWorkspace';
import { useMapImport } from './map/useMapImport';
import { useMapScene } from './map/useMapScene';
import { useMapActions } from './map/useMapActions';
import { MapPositionLayers } from './map/MapPositionLayers';
import { MapLocationLayers } from './map/MapLocationLayers';
import { MapWorkspaceControls } from './map/MapWorkspaceControls';
import { MapWorkspaceOverlays } from './map/MapWorkspaceOverlays';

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

function resolveOptions({
  fileInputRef: externalFileInputRef,
  themeColor = THEME_COLOR,
  mapStyleId = 'carto-light-nolabels',
  isUIVisible = true,
  isWorkspaceSidebarOpen = false,
  mapUiChromeOpacity = DEFAULT_MAP_UI_CHROME_OPACITY,
  mapUiChromeOpacityBottom = DEFAULT_MAP_UI_CHROME_OPACITY_BOTTOM,
  mapUiChromeBlurPx = DEFAULT_MAP_UI_CHROME_BLUR_PX,
  chromeAppearance: chromeAppearanceProp,
  showLayerControl = true,
  directMapPlacement = false,
  allowPhotoImport = true,
  ...rest
}: MapViewProps) {
  return {
    ...rest, externalFileInputRef, themeColor, mapStyleId, isUIVisible, isWorkspaceSidebarOpen, mapUiChromeOpacity,
    mapUiChromeOpacityBottom, mapUiChromeBlurPx,
    chromeAppearanceProp, showLayerControl, directMapPlacement, allowPhotoImport
  };
}

export type MapViewOptions = ReturnType<typeof resolveOptions>;

export const MapView: React.FC<MapViewProps> = (props) => {
  if (!props.project) return null;
  const options = resolveOptions(props);
  const session = useMapWorkspace(options);
  const imports = useMapImport(options, session);
  const layers = useMapScene(options, session);
  const actions = useMapActions(options, session, imports, layers);
  const { project, navigateToCoords, onNavigateComplete, themeColor, isUIVisible,
    isWorkspaceSidebarOpen, mapUiChromeOpacity, mapUiChromeBlurPx, isOwnPin, canEditNote } = options;
  const { msg, isTouchFirstInput, mapChromeTone, notes, mapChromeControlSurface, mapInstance,
    mapRefCallback, mapShellRef, isMapToolbarEditMode, defaultCenter, initialMapPosition,
    handleMapPositionChange } = session;
  const { showTextLabels, showMapMedia, showMapScale, pinSize, imageSize, labelSize } = session.display;
  const { selectedNoteId, selectedNoteIds, preSelectedNotes, hoveredNoteId, setHoveredNoteId,
    clearMapSelection, selectOnly, handleMapBoxSelectCommit } = session.selection;
  const { unplacedMapNotes, noteCoordOverrides, placeUnlocatedNotes } = session.transfer;
  const { isEditorOpen, noteMotionById, deletingNoteIds, handleLongPress, handleLongPressRelease,
    handleLongPressCancel } = session.noteSession;

  const { closePanelsForPreview } = layers.toolbar;
  const { mapMarkerNotes, mapNoteStackRank, clusteredMarkers, handleClusterClick, effectiveMapStyle,
    tileLayerConfig, mapTileKeepBuffer } = layers;
  const { handleMarkerDrag, handleMarkerDragEnd, handleMarkerLongPressDragStart, handleMarkerLongPressDrag,
    handleMarkerLongPressDragEnd } = layers.markerDrag;
  const { handleEditNoteFromLabel, handleMapMarkerClick, handleMapShiftBoxSelectClaimed, handleMapClickInternal } = actions;

  return (
    <div
      id="map-view-container"
      ref={mapShellRef}
      className="relative w-full h-full z-0 bg-gray-100"
      {...imports.rootProps}
    >
      {isUIVisible && !isEditorOpen && selectedNoteIds.size > 1 && (
        <div className="absolute left-1/2 top-16 z-[1100] flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-3 py-1 text-sm text-gray-700 shadow-lg">
          {msg("已选")} {selectedNoteIds.size} {msg("个点位")}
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

        <MapPositionLayers options={options} session={session} />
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

        <MapLocationLayers options={options} session={session} />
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

        <MapWorkspaceControls options={options} session={session} imports={imports} layers={layers} actions={actions} />

        <div
          className="ui-map-long-press-safe-top pointer-events-none absolute left-0 right-0 z-[400] flex justify-center"
          data-mapp-export-ui=""
        >
          <div className="relative">
            <div
              className={`animate-bounce whitespace-nowrap rounded-full border border-gray-100/80 px-4 py-2 text-sm shadow-lg map-chrome-content-${mapChromeTone}`}
              style={mapChromeControlSurface}
            >
              {msg("长按地图添加点位")}
            </div>
          </div>
        </div>

      </MapContainer>

      <MapWorkspaceOverlays options={options} session={session} imports={imports} layers={layers} actions={actions} />
    </div>
  );
};
