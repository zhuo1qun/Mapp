import { useCallback, useEffect, useRef } from 'react';
import type { Note } from '../../types';
import type { NoteSelection } from './useNoteSelection';

const CLICK_DEFER_MS = 300;

export interface UseBoardNoteInteractionArgs {
  workspaceEditMode: boolean;
  isZoomingRef: React.MutableRefObject<boolean>;
  isShiftPressed: boolean;
  notes: Note[];
  selection: Pick<NoteSelection, 'selectOnly' | 'toggleSelection' | 'replaceSelection'>;
  setSelectedFrameId: (id: string | null) => void;
  onOpenNoteEditor: (note: Note) => void;
}

/**
 * Board 便签 click / double-click：与 pointer 拖动分离。
 * 浏览态单击开编辑器；编辑态单击选中（延迟以让出双击），双击开编辑器。
 */
export function useBoardNoteInteraction({
  workspaceEditMode,
  isZoomingRef,
  isShiftPressed,
  notes,
  selection: { selectOnly, toggleSelection, replaceSelection },
  setSelectedFrameId,
  onOpenNoteEditor
}: UseBoardNoteInteractionArgs) {
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDeferredClick = useCallback(() => {
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearDeferredClick, [clearDeferredClick]);

  const applyEditModeSelection = useCallback(
    (noteId: string, shift: boolean) => {
      if (shift) return toggleSelection(noteId);
      selectOnly(noteId);
      setSelectedFrameId(null);
    },
    [selectOnly, toggleSelection, setSelectedFrameId]
  );

  const handleNoteClick = useCallback(
    (e: React.MouseEvent, note: Note) => {
      e.stopPropagation();
      if (isZoomingRef.current) return;

      const latestNote = notes.find((n) => n.id === note.id) || note;
      const commandSelect = e.metaKey || e.ctrlKey;

      // Figma-style Command/Ctrl-click: always keep exactly this object selected.
      // Clicking it again is idempotent; clicking another object replaces the
      // current selection. Shift remains the only additive/toggle gesture.
      if (commandSelect) {
        clearDeferredClick();
        applyEditModeSelection(note.id, false);
        return;
      }

      if (latestNote.noteGroupId && !isShiftPressed && !e.shiftKey) {
        const groupMemberIds = new Set(
          notes.filter((n) => n.noteGroupId === latestNote.noteGroupId).map((n) => n.id)
        );
        replaceSelection(groupMemberIds, note.id);
        return;
      }

      if (!workspaceEditMode) {
        if (isShiftPressed || e.shiftKey) {
          toggleSelection(note.id);
          return;
        }
        onOpenNoteEditor(latestNote);
        return;
      }

      const shift = isShiftPressed || e.shiftKey;
      clearDeferredClick();
      clickTimerRef.current = setTimeout(() => {
        applyEditModeSelection(note.id, shift);
      }, CLICK_DEFER_MS);
    },
    [
      isZoomingRef,
      notes,
      isShiftPressed,
      workspaceEditMode,
      replaceSelection,
      toggleSelection,
      onOpenNoteEditor,
      clearDeferredClick,
      applyEditModeSelection
    ]
  );

  const handleNoteDoubleClick = useCallback(
    (e: React.MouseEvent, note: Note) => {
      e.stopPropagation();
      if (isZoomingRef.current) return;
      clearDeferredClick();
      if (e.metaKey || e.ctrlKey) return;
      if (!workspaceEditMode) return;
      const latestNote = notes.find((n) => n.id === note.id) || note;
      onOpenNoteEditor(latestNote);
    },
    [isZoomingRef, clearDeferredClick, workspaceEditMode, notes, onOpenNoteEditor]
  );

  return {
    handleNoteClick,
    handleNoteDoubleClick,
    clearDeferredClick
  };
}
