import React, { useRef, useEffect, useMemo, useCallback } from 'react';
import { Note } from '../../types';
import { useBoardNoteDrag } from '../hooks/useBoardNoteDrag';
import { useBoardNoteInteraction } from '../hooks/useBoardNoteInteraction';
import { boardNoteDimensions } from '../../utils/board/boardPlacement';
import { useBoardImportController } from './useBoardImportController';
import { useBoardGestureLifecycle } from './useBoardGestureLifecycle';
import { useBoardResizeHandles } from './useBoardResizeHandles';
import { syncNotesToContainingFrames } from '../../utils/frame/boardFrameMembership';
import { useBoardFrameGroupShortcut } from './useBoardFrameGroupShortcut';
import { useBoardCanvasNavigation } from './useBoardCanvasNavigation';
import { createBoardPointerDownHandler } from './createBoardPointerDownHandler';
import { createBoardPointerMoveHandler } from './createBoardPointerMoveHandler';
import { createBoardPointerUpHandler } from './createBoardPointerUpHandler';
import { WORKSPACE_TRANSIENT_DISMISS_EVENT } from '../../utils/ui/workspaceTransientDismiss';
import { clientPoint, clientToBoardPoint } from '../../utils/board/boardCoordinates';
import type { BoardViewOptions } from '../BoardView';
import type { BoardCanvas } from './useBoardCanvas';
import type { BoardEditing } from './useBoardEditing';

export function useBoardGestures(
  options: BoardViewOptions,
  canvas: BoardCanvas,
  editing: BoardEditing
) {
  const { notes, onUpdateNote, workspaceEditMode, onWorkspaceEditModeChange, frames, onUpdateFrames, project,
    onUpdateProject, onTransformChange } = options;
  const { handleCsvDataImport, containerRef, machine, capture, draggingFrameId, resizingFrame,
    resizingImage, selection, viewport, previews, tools, creation } = canvas;
  const { interactionRef, resetInteraction } = canvas.machine;
  const { selectedNoteId, selectedNoteIds, setSelectedNoteId, setSelectedNoteIds, selectOnly } =
    canvas.selection;
  const { editingNote, setEditingNote, addBoardNoteWithEnter, openBoardNoteEditor: openEditor } =
    canvas.motion;
  const { transform, setTransform, transformRef, isZooming, setIsZooming, isZoomingRef, dragRectRef,
    skipNextEditModeZoomRef, stopAnimations } = canvas.viewport;
  const { isSelectingNotePosition, setIsSelectingNotePosition, isShiftPressed, setIsShiftPressed,
    isBoxSelecting, isDrawingFrame, setSelectedFrameId } = canvas.tools;
  const { createNoteAtPosition, commitInlineTitle, boardLongPressStartRef, boardLongPressTriggeredRef,
    scheduleBoardLongPress, clearBoardLongPress, commitBoardLongPressPreview } = canvas.creation;
  const { setMultiBatchPanel, setToolbar, commitProjectNotes, fitMedia } = editing;
  const { onDragPointerMove: handleBoardNoteDragPointerMove, onDropToPanel: handleBoardNoteDropToSidebar } =
    editing.unplaced;
  const { boardFilterTagLabels, setBoardFilterTagLabels, boardFilterIncludeUntagged,
    setBoardFilterIncludeUntagged, setBrowseTagFilterPanelOpen, setBrowseTimeFilterPanelOpen,
    boardFilterTimeRange, setBoardFilterTimeRange } = editing.filters;

  const openBoardNoteEditor = useCallback((note: Note) => {
    setMultiBatchPanel('none');
    setBrowseTagFilterPanelOpen(false);
    setBrowseTimeFilterPanelOpen(false);
    openEditor(note);
  }, [openEditor, setMultiBatchPanel, setBrowseTagFilterPanelOpen, setBrowseTimeFilterPanelOpen]);

  const frameTitleInputRef = useRef<HTMLInputElement | null>(null);
  const frameTitleSaveButtonRef = useRef<HTMLButtonElement | null>(null);

  const dataImportInputRef = useRef<HTMLInputElement>(null);
  const boardImport = useBoardImportController({
    notes,
    transform,
    containerRef,
    editingNote,
    setEditingNote,
    onUpdateNote,
    onAddNote: addBoardNoteWithEnter,
    onCsvImport: handleCsvDataImport
  });

  useEffect(() => {
    const dismiss = () => {
      setToolbar(null);
      setBrowseTagFilterPanelOpen(false);
      setBrowseTimeFilterPanelOpen(false);
    };
    window.addEventListener(WORKSPACE_TRANSIENT_DISMISS_EVENT, dismiss);
    return () => window.removeEventListener(WORKSPACE_TRANSIENT_DISMISS_EVENT, dismiss);
  }, []);

  const cacheDragRect = useCallback(() => {
    dragRectRef.current = containerRef.current?.getBoundingClientRect() || null;
  }, []);

  const enterEditFromTouchLongPress = useCallback(
    (note: Note) => {
      skipNextEditModeZoomRef.current = true;
      selectOnly(note.id);
      setSelectedFrameId(null);
      onWorkspaceEditModeChange(true);
    },
    [onWorkspaceEditModeChange, selectOnly]
  );

  const {
    draggingNoteId,
    dragOffset,
    isMultiSelectDragging,
    multiSelectDragOffset,
    handleNotePointerDown,
    handleNotePointerMove,
    handleNotePointerUp,
    handleNotePointerCancel,
    cancelBrowseLongPress,
    consumeSuppressedNoteClick,
    clearNotePressTracking
  } = useBoardNoteDrag({
    workspaceEditMode,
    isZoomingRef,
    transformScale: transform.scale,
    notes,
    frames,
    selectedNoteIds,
    isSelectingNotePosition,
    isShiftPressed,
    setIsSelectingNotePosition,
    onUpdateNote,
    commitProjectNotes,
    stopAnimations,
    cacheDragRect,
    onBrowseOpenEditor: openBoardNoteEditor,
    onBrowseLongPressStartEdit: enterEditFromTouchLongPress,
    onBeginSingleNoteDrag: (noteId) => {
      selectOnly(noteId);
      setSelectedFrameId(null);
    },
    onNoteDragPointerMove: handleBoardNoteDragPointerMove,
    onDropNoteToExternalTarget: handleBoardNoteDropToSidebar
  });

  const { handleNoteClick, handleNoteDoubleClick, clearDeferredClick } = useBoardNoteInteraction({
    workspaceEditMode,
    isZoomingRef,
    isShiftPressed,
    notes,
    selection,
    setSelectedFrameId,
    onOpenNoteEditor: openBoardNoteEditor
  });

  const browseFilterLayoutRevision = useMemo(
    () =>
      JSON.stringify({
        edit: workspaceEditMode,
        ids: [...selectedNoteIds].sort(),
        tx: transform.x,
        ty: transform.y,
        ts: transform.scale,
        mdrag: isMultiSelectDragging,
        mdx: multiSelectDragOffset.x,
        mdy: multiSelectDragOffset.y
      }),
    [
      workspaceEditMode,
      selectedNoteIds,
      transform.x,
      transform.y,
      transform.scale,
      isMultiSelectDragging,
      multiSelectDragOffset.x,
      multiSelectDragOffset.y
    ]
  );

  useBoardFrameGroupShortcut({
    notes,
    project,
    onUpdateProject,
    selectedNoteIds,
    setSelectedNoteIds
  });

  const previousEditMode = useRef(workspaceEditMode);
  useEffect(() => {
    const exited = previousEditMode.current && !workspaceEditMode;
    previousEditMode.current = workspaceEditMode;
    if (exited) {
      setSelectedFrameId(null); // 清除frame选中状态
      selection.clearSelection();
      setIsShiftPressed(false);
      cancelBrowseLongPress();
      clearNotePressTracking();
      clearDeferredClick();
    }
  }, [workspaceEditMode, selection.clearSelection, cancelBrowseLongPress, clearNotePressTracking, clearDeferredClick]);

  // 更新所有 Note 的分组信息（一便签只属于一个 frame：重叠时取第一个）
  const updateNoteGroups = () => {
    const { notes: updatedNotes, changed } = syncNotesToContainingFrames(notes, frames);
    if (changed && project) {
      console.log('Batch updating note groups');
      onUpdateProject({
        ...project,
        notes: updatedNotes
      });
    }
  };

  // 当Frame变化时更新分组
  useEffect(() => {
    // 只有在非拖拽/调整大小时才自动更新分组，避免冲突
    if (!draggingFrameId && !resizingFrame && !draggingNoteId && !isMultiSelectDragging) {
      updateNoteGroups();
    }
  }, [frames, draggingFrameId, resizingFrame, draggingNoteId, isMultiSelectDragging]);

  const boardObjectContainsPosition = useCallback(
    (boardX: number, boardY: number) => {
      const fallsInside = (x: number, y: number, width: number, height: number) =>
        boardX >= x && boardX <= x + width && boardY >= y && boardY <= y + height;

      return (
        notes.some((note) => {
          const { width, height } = boardNoteDimensions(note);
          return fallsInside(note.boardX, note.boardY, width, height);
        }) || frames.some((frame) => fallsInside(frame.x, frame.y, frame.width, frame.height))
      );
    },
    [frames, notes]
  );

  const startBoardLongPress = useCallback(
    (e: React.PointerEvent) => {
      if (
        e.button !== 0 ||
        isSelectingNotePosition ||
        isDrawingFrame ||
        isBoxSelecting ||
        isZooming ||
        resizingFrame ||
        resizingImage ||
        draggingFrameId
      ) {
        return;
      }
      const target = e.target as HTMLElement;
      if (target.closest('[data-is-note], button, input, select, textarea, a')) return;
      if (target !== e.currentTarget && target.closest('.pointer-events-auto')) return;
      const rect = dragRectRef.current || containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const { x: boardX, y: boardY } = clientToBoardPoint(
        clientPoint(e.clientX, e.clientY),
        rect,
        transform
      );
      if (boardObjectContainsPosition(boardX, boardY)) return;

      scheduleBoardLongPress(
        { clientX: e.clientX, clientY: e.clientY, boardX, boardY },
        boardObjectContainsPosition, resetInteraction
      );
    },
    [
      boardObjectContainsPosition,
      scheduleBoardLongPress,
      draggingFrameId,
      isBoxSelecting,
      isDrawingFrame,
      isSelectingNotePosition,
      isZooming,
      resizingFrame,
      resizingImage,
      resetInteraction,
      transform.scale,
      transform.x,
      transform.y
    ]
  );

  useBoardCanvasNavigation({
    containerRef,
    transformRef,
    setTransform,
    isZoomingRef,
    setIsZooming,
    interactionRef,
    resetInteraction,
    releaseAllPointers: capture.releaseAllPointers,
    cancelBrowseLongPress,
    onTransformChange
  });

  // 三个处理器读取同一帧的画布状态。每个处理器通过自己的参数类型限定依赖。
  const pointerContext = {
    ...machine, ...capture, ...tools, ...previews,
    containerRef, dragRectRef, transform, transformRef, setTransform, stopAnimations, workspaceEditMode,
    notes, frames, selectedNoteId, selectedNoteIds, setSelectedNoteId, setSelectedNoteIds,
    isZoomingRef, isZooming, isMultiSelectDragging, draggingNoteId, isResizingImage: Boolean(resizingImage),
    longPressStartRef: boardLongPressStartRef, clearLongPress: clearBoardLongPress,
    startBoardLongPress, cancelBrowseLongPress, onBlankPointerDown: commitInlineTitle,
    boardLongPressTriggeredRef, clearBoardLongPress, commitBoardLongPressPreview, createNoteAtPosition,
    applyProjectNotes: commitProjectNotes, onUpdateFrames, onUpdateNote, onTransformChange,
    boardFilterTagLabels, boardFilterIncludeUntagged, boardFilterTimeRange,
    setBoardFilterTagLabels, setBoardFilterIncludeUntagged, setBoardFilterTimeRange
  };
  const handleBoardPointerMoveController = createBoardPointerMoveHandler(pointerContext);
  const handleBoardPointerDownController = createBoardPointerDownHandler(pointerContext);
  const handleBoardPointerUpController = createBoardPointerUpHandler(pointerContext);

  const {
    cancelTransientBoardInteraction, handleBoxSelectPointerUpCapture,
    handleBoxSelectPointerCancelCapture, handleBoxSelectLostPointerCapture
  } = useBoardGestureLifecycle({
    machine, capture, creation, dragRectRef, handleBoardPointerUpController,
    clearGestureBounds: tools.clearGestureBounds, cancelPreviews: previews.cancelPreviews
  });
  const { handleFrameSelect, handleFrameDragStart, handleFrameResizeStart, handleSelectionChromeHandleStart } =
    useBoardResizeHandles({
      machine, viewport, previews, containerRef, notes: notes.map(fitMedia), workspaceEditMode, selectedNoteIds,
      setSelectedNoteId, setSelectedFrameId, capturePointer: capture.capturePointer
    });

  return {
    frameTitleInputRef, frameTitleSaveButtonRef, dataImportInputRef, boardImport, draggingNoteId, dragOffset,
    isMultiSelectDragging, multiSelectDragOffset, handleNotePointerDown, handleNotePointerMove,
    handleNotePointerUp, handleNotePointerCancel, consumeSuppressedNoteClick, handleNoteClick,
    handleNoteDoubleClick, browseFilterLayoutRevision, handleBoardPointerMoveController,
    handleBoardPointerDownController, handleBoardPointerUpController, cancelTransientBoardInteraction,
    handleBoxSelectPointerUpCapture, handleBoxSelectPointerCancelCapture,
    handleBoxSelectLostPointerCapture, handleFrameSelect, handleFrameDragStart, handleFrameResizeStart,
    handleSelectionChromeHandleStart
  };
}

export type BoardGestures = ReturnType<typeof useBoardGestures>;
