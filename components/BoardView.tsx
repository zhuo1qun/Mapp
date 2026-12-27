import React from 'react';
import { Note, Frame, type Project } from '../types';
import { isNoteVisibleInUnifiedLayer } from '../utils/layer/unifiedNoteLayer';
import { noteEditorSlot } from './note-editor/noteEditorSlot';
import { boardEditorInitialNote, saveBoardDraft } from './board/boardEditorNote';
import { DEFAULT_THEME_COLOR } from '../constants';
import { ChromeNoteSlot } from './ui/ChromeNoteSlot';
import { WorkspaceWindowLinkOverlay } from './ui/WorkspaceWindowLinkOverlay';
import { BoardImageLightbox } from './board/BoardImageLightbox';
import { BoardCanvasFeedback } from './board/BoardCanvasFeedback';
import { BoardCanvasShell } from './board/BoardCanvasShell';
import { BoardNoteLayer } from './board/BoardNoteLayer';
import { BoardScene } from './board/BoardScene';
import { useBoardCanvas } from './board/useBoardCanvas';
import { useBoardEditing } from './board/useBoardEditing';
import { useBoardGestures } from './board/useBoardGestures';
import { BoardFrameLayer } from './board/BoardFrameLayer';
import { BoardSelectionTools } from './board/BoardSelectionTools';
import { BoardWorkspaceControls } from './board/BoardWorkspaceControls';
import { BoardWorkspaceOverlays } from './board/BoardWorkspaceOverlays';

interface BoardViewProps {
  notes: Note[];
  onUpdateNote: (note: Note) => void | Promise<void>;
  onToggleEditor: (isOpen: boolean) => void;
  onAddNote?: (note: Note) => void | Promise<void>;
  onDeleteNote?: (noteId: string) => void;
  onDeleteNotesBatch?: (noteIds: string[]) => void;
  workspaceEditMode: boolean;
  onWorkspaceEditModeChange: (isEdit: boolean) => void;
  frames?: Frame[];
  onUpdateFrames?: (frames: Frame[]) => void;
  project?: Project;
  onUpdateProject?: (project: Project) => void | Promise<void>;
  onSwitchToMapView?: (coords?: { lat: number; lng: number }) => void;
  navigateToCoords?: { x: number; y: number } | null;
  projectId?: string;
  onNavigateComplete?: () => void;
  onTransformChange?: (x: number, y: number, scale: number) => void;
  themeColor?: string;
  panelChromeStyle?: React.CSSProperties;
  /** 与 MapView 浮层按钮悬停一致，由 `mapChromeHoverBackground(opacity)` 传入 */
  chromeHoverBackground?: string;
  isUIVisible?: boolean;
  /** 与 MapView 相同的设置面板（界面外观、地图样式等） */
  onThemeColorChange?: (color: string) => void;
  uiDarkMode?: boolean;
  onUiDarkModeChange?: (dark: boolean) => void;
  mapUiChromeOpacity?: number;
  onMapUiChromeOpacityChange?: (opacity: number) => void;
  mapUiChromeOpacityBottom?: number;
  onMapUiChromeOpacityBottomChange?: (opacity: number) => void;
  mapUiChromeBlurPx?: number;
  onMapUiChromeBlurPxChange?: (blurPx: number) => void;
  mapStyleId?: string;
}

function resolveOptions({
  frames = [],
  themeColor = DEFAULT_THEME_COLOR,
  isUIVisible = true,
  mapUiChromeOpacity = 0.6,
  mapUiChromeOpacityBottom = 0.4,
  mapUiChromeBlurPx = 4,
  mapStyleId = 'carto-light-nolabels',
  ...rest
}: BoardViewProps) {
  return {
    ...rest, frames, themeColor, isUIVisible, mapUiChromeOpacity, mapUiChromeOpacityBottom, mapUiChromeBlurPx,
    mapStyleId
  };
}

export type BoardViewOptions = ReturnType<typeof resolveOptions>;

export const BoardView: React.FC<BoardViewProps> = (props) => {
  const options = resolveOptions(props);
  const canvas = useBoardCanvas(options);
  const editing = useBoardEditing(options, canvas);
  const gestures = useBoardGestures(options, canvas, editing);
  const { notes, onUpdateNote, onAddNote, workspaceEditMode, frames, project, onSwitchToMapView, themeColor,
    mapUiChromeOpacity, mapUiChromeBlurPx, mapStyleId } = options;
  const { msg, chromeAppearance, compactViewport, boardNoteEditorSurface, frameChromeStyle,
    handleCsvDataImport, containerRef, isPanning, isBoxSelectGestureActive, editorOpen, editorHost,
    noteEditorAnimationAnchor } = canvas;
  const { selectedNoteId, selectedNoteIds } = canvas.selection;
  const { editingNote, introNote, isIntroPending, introNoteMotion, enteringNoteIds, deletingNoteIds,
    boardDisplayNotes, deleteBoardNotesWithExit } = canvas.motion;
  const { transform } = canvas.viewport;
  const { localResizingImageSize, selectionScalePreview } = canvas.previews;
  const { isSelectingNotePosition, notePositionPreview, setNotePositionPreview, boxSelectStart,
    boxSelectEnd, isDrawingFrame, drawingFrameStart, drawingFrameEnd, handleBoardDoubleClick } =
    canvas.tools;
  const { inlineTitleEdit, updateInlineTitle, commitInlineTitle, cancelInlineTitle, clearBoardLongPress } =
    canvas.creation;
  const { showBoardMedia, showLayerPanel, boardToolbarRef, graphLayerGroupStandard,
    mergedProjectBoardLayers, previewImage, setPreviewImage, recordAspect, fitMedia } = editing;
  const { leavingNoteIds: leavingBoardNoteIds } = editing.unplaced;
  const { notePassesBoardVisibilityFilters } = editing.filters;
  const { dataImportInputRef, boardImport, draggingNoteId, dragOffset, isMultiSelectDragging,
    multiSelectDragOffset, handleNotePointerDown, handleNotePointerMove, handleNotePointerUp,
    handleNotePointerCancel, consumeSuppressedNoteClick, handleNoteClick, handleNoteDoubleClick,
    handleBoardPointerMoveController, handleBoardPointerDownController, handleBoardPointerUpController,
    cancelTransientBoardInteraction, handleBoxSelectPointerUpCapture,
    handleBoxSelectPointerCancelCapture, handleBoxSelectLostPointerCapture } = gestures;

  return (
    <div
        id="board-view-container"
        className={`w-full h-full relative overflow-hidden`}
        style={{
            boxShadow: workspaceEditMode
                ? `inset 0 0 0 8px ${themeColor}, inset 0 0 0 12px ${themeColor}4D, inset 0 0 80px ${themeColor}26`
                : 'none'
        }}
    >
      <BoardCanvasShell
        containerRef={containerRef}
        isDark={chromeAppearance === 'dark'}
        isPanning={isPanning}
        imageFileInputRef={boardImport.imageFileInputRef}
        onImageInputChange={boardImport.handleImageInputChange}
        onPointerDown={handleBoardPointerDownController}
        onPointerMove={handleBoardPointerMoveController}
        onPointerLeave={() => {
          clearBoardLongPress();
          if (isSelectingNotePosition) setNotePositionPreview(null);
        }}
        onDragEnter={boardImport.handleDragEnter}
        onDragOver={boardImport.handleDragOver}
        onDrop={boardImport.handleDrop}
        onPointerUpCapture={handleBoxSelectPointerUpCapture}
        onPointerUp={handleBoardPointerUpController}
        onPointerCancelCapture={handleBoxSelectPointerCancelCapture}
        onPointerCancel={(event) => cancelTransientBoardInteraction(event.pointerId)}
        onLostPointerCapture={handleBoxSelectLostPointerCapture}
        onDoubleClick={handleBoardDoubleClick}
      >
        <BoardScene transform={transform}>
          <BoardCanvasFeedback
            themeColor={themeColor}
            frameChromeStyle={frameChromeStyle}
            isSelectingNotePosition={isSelectingNotePosition}
            notePositionPreview={notePositionPreview}
            isBoxSelectGestureActive={isBoxSelectGestureActive}
            boxSelectStart={boxSelectStart}
            boxSelectEnd={boxSelectEnd}
            isDrawingFrame={isDrawingFrame}
            drawingFrameStart={drawingFrameStart}
            drawingFrameEnd={drawingFrameEnd}
          />

          <BoardFrameLayer options={options} canvas={canvas} gestures={gestures} />

          <BoardNoteLayer onMediaAspect={recordAspect} fitMedia={fitMedia}
            notes={boardDisplayNotes}
            frames={frames}
            leavingNoteIds={leavingBoardNoteIds}
            isNoteVisible={(note) =>
              notePassesBoardVisibilityFilters(note) &&
              isNoteVisibleInUnifiedLayer(note, mergedProjectBoardLayers, graphLayerGroupStandard)
            }
            showMedia={showBoardMedia}
            workspaceEditMode={workspaceEditMode}
            standardSizeScale={project?.standardSizeScale || 1}
            selectedNoteId={selectedNoteId}
            selectedNoteIds={selectedNoteIds}
            draggingNoteId={draggingNoteId}
            dragOffset={dragOffset}
            isMultiSelectDragging={isMultiSelectDragging}
            multiSelectDragOffset={multiSelectDragOffset}
            imageResizePreview={localResizingImageSize}
            selectionScalePreview={selectionScalePreview}
            introNoteId={introNote?.id ?? null}
            introNoteMotion={introNoteMotion}
            enteringNoteIds={enteringNoteIds}
            deletingNoteIds={deletingNoteIds}
            inlineEditingNoteId={inlineTitleEdit?.noteId}
            inlineTitleDraft={inlineTitleEdit?.value}
            onInlineTitleChange={updateInlineTitle}
            onInlineTitleCommit={commitInlineTitle}
            onInlineTitleCancel={cancelInlineTitle}
            onPointerDown={handleNotePointerDown}
            onPointerMove={handleNotePointerMove}
            onPointerUp={handleNotePointerUp}
            onPointerCancel={handleNotePointerCancel}
            consumeSuppressedClick={consumeSuppressedNoteClick}
            onClick={handleNoteClick}
            onDoubleClick={handleNoteDoubleClick}
          />
          <BoardSelectionTools options={options} canvas={canvas} editing={editing} gestures={gestures} />
        </BoardScene>

        <BoardWorkspaceControls options={options} canvas={canvas} editing={editing} gestures={gestures} />
        {/* Hidden file inputs */}
        <input
            ref={dataImportInputRef}
            type="file"
            accept=".json,application/json,.csv,text/csv"
            style={{ display: 'none' }}
            onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const name = f.name.toLowerCase();
                if (name.endsWith('.csv') || f.type === 'text/csv') {
                  void handleCsvDataImport(f);
                } else {
                  void boardImport.handleDataImport(f);
                }
            }}
        />

        <WorkspaceWindowLinkOverlay
          sourceNoteId={
            showLayerPanel && editingNote && !isIntroPending ? editingNote.id : null
          }
          portal
          className="fixed inset-0 z-[var(--z-workspace-window-link)]"
        />

        <ChromeNoteSlot
          kind={editorOpen ? 'editor' : null}
          onClose={editorHost.editorProps.onRequestOutsideClose}
          appearance={chromeAppearance}
          motionAnchor={noteEditorAnimationAnchor}
          dismissIgnoreRefs={[boardToolbarRef]}
          resolve={() => {
            const stored = editingNote && notes.find(note => note.id === editingNote.id);
            return noteEditorSlot(compactViewport, boardNoteEditorSurface, {
              ...editorHost.editorProps,
              isOpen: editorOpen,
              animationAnchor: noteEditorAnimationAnchor,
              initialNote: boardEditorInitialNote(editingNote, stored),
              isNewNote: !!editingNote?.id && !stored,
              onDelete: id => deleteBoardNotesWithExit([id]),
              onSave: patch => saveBoardDraft(patch, editingNote, notes, onUpdateNote, onAddNote),
              onSwitchToMapView,
              mapStyleId,
              themeColor,
              mapUiChromeOpacity,
              mapUiChromeBlurPx,
              chromeAppearance
            }, msg);
          }}
        />

        <BoardImageLightbox src={previewImage} onClose={() => setPreviewImage(null)} />
      </BoardCanvasShell>

      <BoardWorkspaceOverlays options={options} canvas={canvas} editing={editing} gestures={gestures} />
    </div>
  );
};
