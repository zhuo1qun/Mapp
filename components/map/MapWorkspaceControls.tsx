import { mapMotionOptions } from '../../utils/map/mapMotion';
import { noteHasRenderableMapPosition } from '../../utils/layer/unifiedNoteLayer';
import { ProjectNotesLayerPanel } from '../layer/ProjectNotesLayerPanel';
import { MapControls, MapLocateCreateMenu } from './MapControls';
import { MapSearchPanel, MapSearchPanelBody } from './controls/MapSearchPanel';
import { MapLayerControl } from './controls/MapLayerControl';
import { MapTopRightEditToggle } from './overlays/MapTopRightEditToggle';
import { SettingsPanel } from '../SettingsPanel';
import { ChromeToolbarSlot, CHROME_TOOLBAR_WINDOW_CLASS } from '../ui/ChromeToolbarSlot';
import type { MapViewOptions } from '../MapView';
import type { MapWorkspace } from './useMapWorkspace';
import type { MapImport } from './useMapImport';
import type { MapScene } from './useMapScene';
import type { MapActions } from './useMapActions';

type Props = {
  options: MapViewOptions;
  session: MapWorkspace;
  imports: MapImport;
  layers: MapScene;
  actions: MapActions;
};

export function MapWorkspaceControls({ options, session, imports, layers, actions }: Props) {
  const { project, onWorkspaceEditModeChange, onUpdateNote, onUpdateProject, themeColor, mapStyleId,
    showBorderPanel, setShowBorderPanel, borderGeoJSON, setBorderGeoJSON, isUIVisible,
    onThemeColorChange, uiDarkMode, onUiDarkModeChange, mapUiChromeOpacity, mapUiChromeOpacityBottom,
    mapUiChromeBlurPx, onMapUiChromeOpacityChange, onMapUiChromeOpacityBottomChange,
    onMapUiChromeBlurPxChange, roomPointList, onRoomVisibility, showLayerControl, allowPhotoImport } = options;
  const { msg, mapChromeTone, notes, mapChromeControlSurface, mapChromeContentSurface, mapChromeHoverBg,
    compactViewport, mapInstance, isMapToolbarEditMode, borderSearchState } = session;
  const { selectOnly } = session.selection;
  const { locatingActive, handleLocateCurrentPosition } = session.locationControls;
  const { isDragging } = imports;
  const { frameLayerVisibility, setFrameLayerVisibility, showAllFrames, setShowAllFrames,
    graphLayerStandard, mergedMapProjectLayers, handleMapGraphLayersChange, handleMapLayerStandardChange,
    mapRenderedNotes, handleMapBatchNotes, handleMapUpdateFrame, handleMapStyleChange } = layers;
  const { mapToolbarRef, settingsButtonRef, frameLayerRef, toolbarSlotKind, mapToolbarMenuTop,
    showSettingsPanel, showFrameLayerPanel, showLocateMenu, showCreateMenu, handleToggleSettings,
    handleToggleLayerPanel, handleToggleLocateMenu, handleToggleCreateMenu, handleToggleBorderPanel,
    handleCloseLocateAndCreateMenus, handleCloseLayerPanel, handleCloseSettings, closeMapChrome } =
    layers.toolbar;
  const { isCreatingAtLocation, handleCreateAtCurrentLocation, handleCreateFromClipboard, handleImportFromCamera,
    handleImportFromPhotos, exportStandaloneMapTab } = actions;

  return (
    <>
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
              panelRef={layers.toolbar.toolbarPanelRef}
              dismissIgnoreRefs={[mapToolbarRef]}
              resolve={(kind) => {
                const menuStyle = mapChromeContentSurface;
                if (kind === 'settings') {
                  return {
                    align: 'start' as const,
                    surface: 'window' as const,
                    backdropLabel: msg("关闭设置"),
                    className: CHROME_TOOLBAR_WINDOW_CLASS,
                    style: menuStyle,
                    role: 'dialog',
                    'aria-label': msg("地图设置"),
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
                        onExportHtml={() => void exportStandaloneMapTab()}
                      />
                    )
                  };
                }
                if (kind === 'layer') {
                  return {
                    align: 'start' as const,
                    surface: 'window' as const,
                    backdropLabel: roomPointList?msg("关闭全部点位"):msg("关闭筛选"),
                    className: CHROME_TOOLBAR_WINDOW_CLASS,
                    style: layers.toolbar.stackPreview
                      ? { ...menuStyle, maxHeight: '50dvh' }
                      : menuStyle,
                    role: 'dialog',
                    'aria-label': roomPointList?msg("全部点位"):msg("筛选"),
                    children: roomPointList || onUpdateProject ? (
                      <ProjectNotesLayerPanel selection={session.selection} canSelect={noteHasRenderableMapPosition}
                        pointsOnly={roomPointList} onRoomVisibility={onRoomVisibility}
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
                            mapMotionOptions(0.85)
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
                    backdropLabel: msg("关闭检索"),
                    className: `${CHROME_TOOLBAR_WINDOW_CLASS} map-keyboard-search overflow-y-auto p-3`,
                    style: menuStyle,
                    role: 'dialog',
                    'aria-label': msg("检索"),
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
                  backdropLabel: msg("关闭操作菜单"),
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
    </>
  );
}
