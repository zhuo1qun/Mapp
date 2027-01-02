import { SelectionActions } from '../ui/SelectionActions';
import { SaveBeforeCloseDialog } from '../ui/SaveBeforeCloseDialog';
import { UnplacedNotesSidebar } from '../map/overlays/MapUnplacedNotesPanel';
import { BoardBrowseTagFilterPanel } from './BoardBrowseTagFilterPanel';
import { BoardBrowseTimeFilterPanel } from './BoardBrowseTimeFilterPanel';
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

export function BoardWorkspaceOverlays({ options, canvas, editing, gestures }: Props) {
  const { notes, workspaceEditMode, project, themeColor, panelChromeStyle, isUIVisible } = options;
  const { chromeAppearance, frameChromeStyle, editorHost } = canvas;
  const { selectedNoteIds } = canvas.selection;
  const { editingNote, deleteBoardNotesWithExit } = canvas.motion;
  const { transform } = canvas.viewport;
  const { isEditingInlineTitle } = canvas.creation;
  const { panelRef: unplacedBoardSidebarRef, isDropTarget: isUnplacedBoardSidebarDropTarget, unplacedNotes:
    unplacedBoardNotes, deleteUnplacedNotes: deleteUnplacedBoardNotes } = editing.unplaced;
  const { browseTagFilterPanelOpen, setBrowseTagFilterPanelOpen, browseTagFilterPendingDefault,
    setBrowseTagFilterPendingDefault, browseTagFilterPendingLabels, setBrowseTagFilterPendingLabels,
    browseTagFilterPendingUntagged, setBrowseTagFilterPendingUntagged, boardBrowseTagFilterButtonRef,
    browseTimeFilterPanelOpen, setBrowseTimeFilterPanelOpen, browseTimeFilterPendingMin,
    setBrowseTimeFilterPendingMin, browseTimeFilterPendingMax, setBrowseTimeFilterPendingMax,
    browseTimeFilterSliderMinBound, browseTimeFilterSliderMaxBound, boardBrowseTimeFilterButtonRef,
    browseTagLabelsInSelection, browseSelectionHasUntagged, browseTimeSelectionHasTimedNotes,
    browseTagFilterCanApply, applyBrowseTagFilterFromPanel, applyBrowseTimeFilterFromPanel } =
    editing.filters;
  const { boardImport, browseFilterLayoutRevision } = gestures;

  return (
    <>
      <SaveBeforeCloseDialog
        {...editorHost.dialogProps}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
      />

      {/* 必须位于画布容器之外：Board 的原生双指/滚轮监听只属于画布，不能截获待定箱滚动。 */}
      <UnplacedNotesSidebar
        // 与 Mapping 一致：编辑态的待定位箱不受浏览 UI 显隐影响。
        open={workspaceEditMode}
        notes={unplacedBoardNotes}
        themeColor={themeColor}
        chromeSurfaceStyle={frameChromeStyle}
        isDark={chromeAppearance === 'dark'}
        panelRef={unplacedBoardSidebarRef}
        isDropTarget={isUnplacedBoardSidebarDropTarget}
        placementDragMime="application/x-mapp-unplaced-board-note"
        boardDragPreviewScale={transform.scale * (project?.standardSizeScale || 1)}
        onDeleteSelected={deleteUnplacedBoardNotes}
        onDropFiles={boardImport.handleUnplacedBoardFiles}
      />

      <BoardBrowseTagFilterPanel
        open={browseTagFilterPanelOpen}
        isEditMode={workspaceEditMode}
        selectedCount={selectedNoteIds.size}
        anchorRef={boardBrowseTagFilterButtonRef}
        layoutRevision={`${browseFilterLayoutRevision}:tag:${browseTagFilterPanelOpen}`}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        labelsInSelection={browseTagLabelsInSelection}
        selectionHasUntagged={browseSelectionHasUntagged}
        pendingDefault={browseTagFilterPendingDefault}
        onPendingDefaultChange={setBrowseTagFilterPendingDefault}
        pendingUntagged={browseTagFilterPendingUntagged}
        onPendingUntaggedChange={setBrowseTagFilterPendingUntagged}
        pendingLabels={browseTagFilterPendingLabels}
        onPendingLabelsChange={setBrowseTagFilterPendingLabels}
        canApply={browseTagFilterCanApply}
        onCancel={() => setBrowseTagFilterPanelOpen(false)}
        onApply={applyBrowseTagFilterFromPanel}
      />

      <BoardBrowseTimeFilterPanel
        open={browseTimeFilterPanelOpen}
        isEditMode={workspaceEditMode}
        selectedCount={selectedNoteIds.size}
        anchorRef={boardBrowseTimeFilterButtonRef}
        layoutRevision={`${browseFilterLayoutRevision}:time:${browseTimeFilterPanelOpen}`}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        hasTimedNotesInSelection={browseTimeSelectionHasTimedNotes}
        sliderMinBound={browseTimeFilterSliderMinBound}
        sliderMaxBound={browseTimeFilterSliderMaxBound}
        pendingMin={browseTimeFilterPendingMin}
        pendingMax={browseTimeFilterPendingMax}
        onPendingMinChange={setBrowseTimeFilterPendingMin}
        onPendingMaxChange={setBrowseTimeFilterPendingMax}
        onCancel={() => setBrowseTimeFilterPanelOpen(false)}
        onApply={applyBrowseTimeFilterFromPanel}
      />

      <SelectionActions
        key={`delete-${project?.id}`}
        notes={notes}
        selection={canvas.selection}
        themeColor={themeColor}
        enabled={isUIVisible && !editingNote && !canvas.creation.inlineTitleEdit}
        editingTitle={isEditingInlineTitle}
        panelChromeStyle={panelChromeStyle}
        onDelete={deleteBoardNotesWithExit}
      />

      {/* Settings hosted by ChromeToolbarSlot */}
    </>
  );
}
