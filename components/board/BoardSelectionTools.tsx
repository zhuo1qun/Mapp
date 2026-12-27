import { noteHasBoardMedia, boardPresentationOf } from '../../utils/persistence/mediaDisplay';
import { CopySelection } from '../note-editor/PointShare';
import React from 'react';
import { TAG_COLORS } from '../../constants';
import { noteRendersAsBoardSticker } from '../../utils/persistence/mediaDisplay';
import { TagAddPanel } from '../ui/TagAddPanel';
import { BoardSelectionOverlay } from './BoardSelectionOverlay';
import { BoardBatchTimePanel } from './BoardBatchTimePanel';
import { BoardMultiSelectToolbar } from './BoardMultiSelectToolbar';
import { resolveBoardSelectionBounds } from '../../utils/board/boardSelectionBounds';
import type { BoardViewOptions } from '../BoardView';
import type { BoardCanvas } from './useBoardCanvas';
import type { BoardEditing } from './useBoardEditing';
import type { BoardGestures } from './useBoardGestures';

type Props = {
  options: BoardViewOptions;
  canvas: BoardCanvas;
  editing: BoardEditing;
  gestures: BoardGestures;
};

export function BoardSelectionTools({ options, canvas, editing, gestures }: Props) {
  const { notes, workspaceEditMode, onWorkspaceEditModeChange, themeColor, panelChromeStyle } = options;
  const { msg, t, chromeAppearance } = canvas;
  const { selectedNoteIds } = canvas.selection;
  const { transform } = canvas.viewport;
  const { localResizingImageSize, selectionScalePreview } = canvas.previews;
  const { showBoardMedia, selectionOverlayElement, setSelectionOverlayElement, multiBatchPanel,
    setMultiBatchPanel, fitMedia, selectedBoardNotes, isSelectionToolbarReady, presentations,
    applyPresentation, applyBoardLayerOrder, runBatchDelete, exitMultiSelectToolbar, onLocateOnMap } =
    editing;
  const { batchTagLabel, setBatchTagLabel, batchTagColorIndex, setBatchTagColorIndex, batchTimeStartStr,
    setBatchTimeStartStr, batchTimeEndStr, setBatchTimeEndStr } = editing.batchDraft;
  const { canGroup, canUngroup, applyBatchTags, dismissBatchTagPanel, applyBatchTime, runGroupSelected,
    runUngroupSelected } = editing.batchActions;
  const { browseTagFilterPanelOpen, setBrowseTagFilterPanelOpen, boardBrowseTagFilterButtonRef,
    browseTimeFilterPanelOpen, setBrowseTimeFilterPanelOpen, boardBrowseTimeFilterButtonRef,
    toggleTagFilter, toggleTimeFilter } = editing.filters;
  const { draggingNoteId, dragOffset, isMultiSelectDragging, multiSelectDragOffset,
    handleSelectionChromeHandleStart } = gestures;

  return (
    <>
      {/* 选中包围盒：单选与多选同一套虚线描边 + 工具栏（编辑 / 浏览 Shift 共用） */}
      {selectedNoteIds.size >= 1 && (() => {
        // 被移进待定箱的记录即使父级项目更新尚未回写，也不能继续留在 Board 的选中框里。
        const selectedNotes = selectedBoardNotes.map(fitMedia);
        if (selectedNotes.length === 0) return null;

        const padding = 10;
        const selectionBounds = resolveBoardSelectionBounds(selectedNotes, {
          padding,
          imageResizePreview: localResizingImageSize,
          selectionScalePreview,
          draggingNoteId,
          dragOffset,
          isMultiSelectDragging,
          multiSelectDragOffset
        });
        if (!selectionBounds) return null;

        const stopToolbarEvent = (e: React.SyntheticEvent) => {
          e.stopPropagation();
          e.preventDefault();
        };

        return (
          <BoardSelectionOverlay
            bounds={selectionBounds}
            themeColor={themeColor}
            canvasScale={transform.scale}
            showBoundary={workspaceEditMode && selectedNoteIds.size > 1}
            showScaleHandles={
              workspaceEditMode &&
              (selectedNoteIds.size > 1 ||
                (selectedNotes.length === 1 && noteRendersAsBoardSticker(selectedNotes[0])))
            }
            scaleHandleTitle={
              selectedNoteIds.size > 1
                ? msg("拖动以聚散选中卡片")
                : msg("拖动缩放，按住 Shift 可自由变形")
            }
            onScaleStart={handleSelectionChromeHandleStart}
            onElementChange={setSelectionOverlayElement}
          >
            {isSelectionToolbarReady ? <BoardMultiSelectToolbar
              copyAction={<CopySelection className="rounded-lg p-2 hover:bg-black/5" notes={notes.filter(n => selectedNoteIds.has(n.id))} />}
              themeColor={themeColor}
              panelChromeStyle={panelChromeStyle}
              isDark={chromeAppearance === 'dark'}
              inverseCanvasScale={1}
              isEditMode={workspaceEditMode}
              placeBelow={selectionBounds.y < 80 / Math.max(0.05, transform.scale)}
              portal
              portalAnchorElement={selectionOverlayElement}
              portalScope="board-selection"
              portalZIndex={9000}
              multiBatchPanel={multiBatchPanel}
              onExitMultiSelectToolbar={exitMultiSelectToolbar}
              onToggleBatchTagPanel={() =>
                setMultiBatchPanel((p) => (p === 'tag' ? 'none' : 'tag'))
              }
              onToggleBatchTimePanel={() =>
                setMultiBatchPanel((p) => (p === 'time' ? 'none' : 'time'))
              }
              onRunBatchDelete={runBatchDelete}
              selectionCount={selectedNoteIds.size}
              onLocateOnMap={onLocateOnMap}
              presentation={presentations.size === 1 ? boardPresentationOf(selectedBoardNotes[0]) : 'mixed'}
              canShowMedia={showBoardMedia && selectedBoardNotes.every(noteHasBoardMedia)}
              onPresentationChange={applyPresentation}
              onBringToFront={() => applyBoardLayerOrder('front')}
              onSendToBack={() => applyBoardLayerOrder('back')}
              canGroup={canGroup}
              canUngroup={canUngroup}
              onRunGroup={runGroupSelected}
              onRunUngroup={runUngroupSelected}
              browseTagFilterPanelOpen={browseTagFilterPanelOpen}
              browseTimeFilterPanelOpen={browseTimeFilterPanelOpen}
              boardBrowseTagFilterButtonRef={boardBrowseTagFilterButtonRef}
              boardBrowseTimeFilterButtonRef={boardBrowseTimeFilterButtonRef}
              onEnterEditModeFromBrowse={() => {
                setBrowseTagFilterPanelOpen(false);
                setBrowseTimeFilterPanelOpen(false);
                onWorkspaceEditModeChange(true);
              }}
              onOpenBrowseTagFilterPanel={toggleTagFilter}
              onOpenBrowseTimeFilterPanel={toggleTimeFilter}
              onStopToolbarEvent={stopToolbarEvent}
              editPanelNode={
                <>
                  {workspaceEditMode && multiBatchPanel === 'tag' && (
                    <TagAddPanel
                      themeColor={themeColor}
                      panelChromeStyle={panelChromeStyle}
                      title={
                        selectedNoteIds.size === 1
                          ? msg("为便签添加标签")
                          : t(`为 ${selectedNoteIds.size} 个便签添加标签`, `Tag ${selectedNoteIds.size} notes`)
                      }
                      label={batchTagLabel}
                      onLabelChange={setBatchTagLabel}
                      selectedColor={TAG_COLORS[batchTagColorIndex % TAG_COLORS.length]}
                      onColorChange={(c) => {
                        const i = TAG_COLORS.indexOf(c);
                        if (i >= 0) setBatchTagColorIndex(i);
                      }}
                      onApply={applyBatchTags}
                      onDismissOutside={dismissBatchTagPanel}
                      dismissIgnoreClosestSelector="[data-board-batch-toolbar-root]"
                    />
                  )}

                  {workspaceEditMode && multiBatchPanel === 'time' && (
                    <BoardBatchTimePanel
                      themeColor={themeColor}
                      panelChromeStyle={panelChromeStyle}
                      selectedCount={selectedNoteIds.size}
                      batchTimeStartStr={batchTimeStartStr}
                      onBatchTimeStartStrChange={setBatchTimeStartStr}
                      batchTimeEndStr={batchTimeEndStr}
                      onBatchTimeEndStrChange={setBatchTimeEndStr}
                      onApply={applyBatchTime}
                    />
                  )}
                </>
              }
            /> : null}
          </BoardSelectionOverlay>
        );
      })()}
    </>
  );
}
