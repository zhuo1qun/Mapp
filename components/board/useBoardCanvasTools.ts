import { useCallback, useEffect, useRef, useState } from 'react';
import type { useBoardInteractionMachine } from '../hooks/useBoardInteractionMachine';

type Options = {
  workspaceEditMode: boolean;
  onWorkspaceEditModeChange: (edit: boolean) => void;
  clearSelection: () => void;
  clearLocalPreviews: () => void;
  resetInteraction: ReturnType<typeof useBoardInteractionMachine>['resetInteraction'];
  isZooming: boolean;
};

/** 工具栏模式可跨多次手势保留。指针取消只清除当前绘制的矩形。 */
export function useBoardCanvasTools({
  workspaceEditMode, onWorkspaceEditModeChange, clearSelection, clearLocalPreviews, resetInteraction, isZooming
}: Options) {
  // Note position selection state
  const [isSelectingNotePosition, setIsSelectingNotePosition] = useState(false);
  const [notePositionPreview, setNotePositionPreview] = useState<{ x: number; y: number } | null>(null);
  // Multi-select state
  const [isShiftPressed, setIsShiftPressed] = useState(false);

  // Box selection state
  const [isBoxSelecting, setIsBoxSelecting] = useState(false);
  // a: the persistent toolbar mode. Keeping a synchronous ref prevents a
  // quick tool-click then canvas-press from reading a stale render value.
  const boxSelectToolActiveRef = useRef(false);
  const setBoxSelectToolActive = useCallback((active: boolean) => {
    boxSelectToolActiveRef.current = active;
    setIsBoxSelecting(active);
  }, []);
  const [boxSelectStart, setBoxSelectStart] = useState<{ x: number; y: number } | null>(null);
  const [boxSelectEnd, setBoxSelectEnd] = useState<{ x: number; y: number } | null>(null);
  // Frame state
  const [isDrawingFrame, setIsDrawingFrame] = useState(false);
  const [drawingFrameStart, setDrawingFrameStart] = useState<{ x: number; y: number } | null>(null);
  const [drawingFrameEnd, setDrawingFrameEnd] = useState<{ x: number; y: number } | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);

  // 在非编辑模式下选中的frames用于过滤显示（支持多frame）
  const [filterFrameIds, setFilterFrameIds] = useState<Set<string>>(new Set());
  const [editingFrameId, setEditingFrameId] = useState<string | null>(null);
  const [editingFrameTitle, setEditingFrameTitle] = useState('');

  const clearBox = useCallback(() => {
    setBoxSelectStart(null);
    setBoxSelectEnd(null);
  }, []);
  const clearDrawing = useCallback(() => {
    setDrawingFrameStart(null);
    setDrawingFrameEnd(null);
  }, []);
  const clearGestureBounds = useCallback(() => {
    clearBox();
    clearDrawing();
  }, [clearBox, clearDrawing]);
  const stopDrawing = useCallback(() => {
    setIsDrawingFrame(false);
    clearDrawing();
  }, [clearDrawing]);
  const stopBoxSelection = useCallback(() => {
    setBoxSelectToolActive(false);
    clearBox();
  }, [setBoxSelectToolActive, clearBox]);

  useEffect(() => {
    if (workspaceEditMode) {
      setFilterFrameIds(new Set());
    } else {
      setIsSelectingNotePosition(false);
      setNotePositionPreview(null);
      stopDrawing();
    }
  }, [workspaceEditMode, stopDrawing]);

  // 当退出位置选择模式时，清除预览
  useEffect(() => {
    if (!isSelectingNotePosition) {
      setNotePositionPreview(null);
    }
  }, [isSelectingNotePosition]);

  // Keyboard shift key support
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setIsShiftPressed(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setIsShiftPressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const toggleSelectNotePosition = () => {
    if (!isSelectingNotePosition) {
      stopBoxSelection();
      stopDrawing();
    }
    setIsSelectingNotePosition(!isSelectingNotePosition);
  };

  const enableDrawFrame = () => {
    setIsSelectingNotePosition(false);
    setIsDrawingFrame(true);
    stopBoxSelection();
    setSelectedFrameId(null);
  };

  const toggleBoxSelect = () => {
    const active = !boxSelectToolActiveRef.current;
    setBoxSelectToolActive(active);
    resetInteraction();
    clearBox();
    if (active) {
      clearSelection();
      stopDrawing();
      setIsSelectingNotePosition(false);
    }
  };

  const enterBoardEditMode = useCallback(() => {
    setIsSelectingNotePosition(false);
    onWorkspaceEditModeChange(true);
  }, [onWorkspaceEditModeChange]);

  const exitBoardEditMode = useCallback(() => {
    setIsSelectingNotePosition(false);
    onWorkspaceEditModeChange(false);
    stopBoxSelection();
    stopDrawing();
    setSelectedFrameId(null);
    resetInteraction();
    clearLocalPreviews();
    setEditingFrameTitle('');
    setEditingFrameId(null);
  }, [onWorkspaceEditModeChange, stopBoxSelection, stopDrawing, resetInteraction, clearLocalPreviews]);

  // 空白双击保留原有的取消选择行为，不触发工具栏退出时的指针重置。
  const handleBoardDoubleClick = (event: React.MouseEvent) => {
    if (event.target !== event.currentTarget || isZooming) return;
    setSelectedFrameId(null);
    clearSelection();
    if (workspaceEditMode) {
      onWorkspaceEditModeChange(false);
      stopBoxSelection();
      stopDrawing();
      setEditingFrameId(null);
    }
  };

  return {
    isSelectingNotePosition, setIsSelectingNotePosition, notePositionPreview, setNotePositionPreview,
    isShiftPressed, setIsShiftPressed, isBoxSelecting, isBoxSelectToolActive: () => boxSelectToolActiveRef.current,
    boxSelectStart, setBoxSelectStart, boxSelectEnd, setBoxSelectEnd,
    isDrawingFrame, setIsDrawingFrame, drawingFrameStart, setDrawingFrameStart, drawingFrameEnd, setDrawingFrameEnd,
    selectedFrameId, setSelectedFrameId, editingFrameId, setEditingFrameId, editingFrameTitle, setEditingFrameTitle,
    filterFrameIds, setFilterFrameIds, clearGestureBounds,
    enterBoardEditMode, exitBoardEditMode, toggleSelectNotePosition, enableDrawFrame, toggleBoxSelect, handleBoardDoubleClick
  };
}
