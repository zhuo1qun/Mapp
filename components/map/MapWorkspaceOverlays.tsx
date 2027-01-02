import React from 'react';
import { NotePreviewCard } from './overlays/NotePreviewCard';
import { MapImportMenuModal } from './overlays/MapImportMenuModal';
import { MapPreviewTopRightToolbar } from './overlays/MapPreviewTopRightToolbar';
import { UnplacedNotesSidebar } from './overlays/MapUnplacedNotesPanel';
import { MapNoteSlot } from './overlays/MapNoteSlot';
import { SelectionActions } from '../ui/SelectionActions';
import { SaveBeforeCloseDialog } from '../ui/SaveBeforeCloseDialog';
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

export function MapWorkspaceOverlays({ options, session, imports, layers, actions }: Props) {
  const { project, externalFileInputRef, onSwitchToBoardView, themeColor, showImportMenu, setShowImportMenu,
    showBorderPanel, setShowBorderPanel, borderGeoJSON, setBorderGeoJSON, isUIVisible,
    isWorkspaceSidebarOpen, mapUiChromeOpacity, mapUiChromeBlurPx, directMapPlacement } = options;
  const { mapChromeTone, notes, canModifyNote, mapChromeControlSurface, mapChromeContentSurface,
    mapChromeHoverBg, compactViewport, editorMediaPreviewRequest, setEditorMediaPreviewRequest,
    unplacedMapNotesWithMedia, mapInstance, mapMarkerPaneDismissIgnoreRef, noteEditorAnimationAnchor,
    isMapToolbarEditMode, borderSearchState } = session;
  const { currentPreviewImageIndex, setCurrentPreviewImageIndex } =
    session.selection;
  const { unplacedSidebarRef, isUnplacedSidebarDropTarget, unplacedSidebarDropCount, deleteUnplacedMapNotes
    } = session.transfer;
  const { editingNote, isEditorOpen, handleDeleteNoteWithExit, editorHost, closeMapNoteSlot } =
    session.noteSession;
  const { fileInputRef, dataImportInputRef, handleImageImport, handleDataImport, handleCsvImport, isDragging,
    dismissDrag, photoImportNotice } = imports;
  const { mapNoteKind, selectedNote, stickySelectedNote, hoveredNote } = layers;
  const { mapToolbarRef, previewTop, toolbarPanelRef, showFrameLayerPanel, handleToggleBorderPanel } = layers.toolbar;
  const { editorAutoOpenCamera, handleImportFromCamera, handleSaveNote, handleEditNoteFromLabel,
    handleOpenMediaFromPreview, exportStandaloneMapTab } = actions;

  return (
    <>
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
          kind={compactViewport && showFrameLayerPanel && mapNoteKind === 'preview' ? null : mapNoteKind}
          onClose={closeMapNoteSlot}
          appearance={mapChromeTone}
          motionAnchor={noteEditorAnimationAnchor}
          toolbarRef={mapToolbarRef}
          markerPaneRef={mapMarkerPaneDismissIgnoreRef}
          compactViewport={compactViewport}
          contentSurfaceStyle={mapChromeContentSurface}
          menuTop={previewTop}
          toolbarPanelRef={toolbarPanelRef}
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
          onToggleSelection={session.selection.toggleSelection}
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

      <SelectionActions
        key={`delete-${project?.id}`}
        notes={notes}
        selection={session.selection}
        onClear={session.selection.clearMapSelection}
        themeColor={themeColor}
        enabled={isUIVisible && !isEditorOpen}
        canDelete={canModifyNote}
        panelChromeStyle={mapChromeContentSurface}
        onDelete={async ids => {
          if (ids.length > 1 && options.onDeleteNotesBatch) await options.onDeleteNotesBatch(ids);
          else for (const id of ids) await handleDeleteNoteWithExit(id);
        }}
      />

      {/* Tab 预览没有左上按钮组，继续使用独立 fixed 详情卡。 */}
      {!isUIVisible && (hoveredNote ?? selectedNote) && (
        <NotePreviewCard
          note={(hoveredNote ?? selectedNote)!}
          onToggleSelection={session.selection.toggleSelection}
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
    </>
  );
}
