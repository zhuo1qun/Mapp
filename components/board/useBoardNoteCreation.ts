import { useCallback, useEffect, useRef, useState } from 'react';
import type { Note } from '../../types';
import { createBoardNoteDraft } from '../../utils/note/createNoteDraft';
import { VIBRATION_MEDIUM } from '../board-constants';
import type { useBoardNoteMotion } from './useBoardNoteMotion';

type Press = { clientX: number; clientY: number; boardX: number; boardY: number };
type Options = Pick<ReturnType<typeof useBoardNoteMotion>,
  'introNote' | 'beginNewBoardNoteIntro' | 'openNewBoardNoteEditorAfterIntro' |
  'cancelPendingNoteIntro' | 'finishInlineIntro'
> & {
  setIsSelectingNotePosition: (active: boolean) => void;
  onAddNote?: (note: Note) => void | Promise<void>;
};

/** 定点新建进入完整编辑器，空白长按在松开后就地编辑标题。 */
export function useBoardNoteCreation({
  introNote, beginNewBoardNoteIntro, openNewBoardNoteEditorAfterIntro, cancelPendingNoteIntro,
  finishInlineIntro, setIsSelectingNotePosition, onAddNote
}: Options) {
  const boardLongPressPreviewNoteRef = useRef<Note | null>(null);
  const boardLongPressTimerRef = useRef<number | null>(null);
  const boardLongPressStartRef = useRef<Press | null>(null);
  const boardLongPressTriggeredRef = useRef(false);
  const [inlineTitleEdit, setInlineTitleEdit] = useState<{ noteId: string; value: string } | null>(null);
  const inlineTitleEditRef = useRef<{ noteId: string; value: string } | null>(null);

  const updateInlineTitle = useCallback((value: string) => {
    const current = inlineTitleEditRef.current;
    if (!current) return;
    const next = { ...current, value };
    inlineTitleEditRef.current = next;
    setInlineTitleEdit(next);
  }, []);

  const cancelInlineTitle = useCallback(() => {
    if (!inlineTitleEditRef.current) return;
    inlineTitleEditRef.current = null;
    setInlineTitleEdit(null);
    cancelPendingNoteIntro();
  }, [cancelPendingNoteIntro]);

  const commitInlineTitle = useCallback(() => {
    const current = inlineTitleEditRef.current;
    if (!current) return;
    inlineTitleEditRef.current = null;
    setInlineTitleEdit(null);
    const title = current.value.trim();
    if (!title || !introNote || introNote.id !== current.noteId) {
      cancelPendingNoteIntro();
      return;
    }
    const committed = { ...introNote, text: title };
    finishInlineIntro(committed);
    onAddNote?.(committed);
  }, [cancelPendingNoteIntro, finishInlineIntro, introNote, onAddNote]);

  const isEditingInlineTitle = useCallback(() => !!inlineTitleEditRef.current, []);

  // 在指定位置创建便签（board 坐标；光标为中心，与预览框一致，不做网格吸附）
  const createNoteAtPosition = useCallback((
    boardX: number,
    boardY: number,
    waitForLongPressRelease = false
  ) => {
    const newNote = createBoardNoteDraft(boardX, boardY);
    beginNewBoardNoteIntro(newNote);
    if (waitForLongPressRelease) {
      boardLongPressPreviewNoteRef.current = newNote;
    } else {
      openNewBoardNoteEditorAfterIntro();
    }
    setIsSelectingNotePosition(false);
  }, [beginNewBoardNoteIntro, openNewBoardNoteEditorAfterIntro, setIsSelectingNotePosition]);

  const clearBoardLongPress = useCallback(() => {
    if (boardLongPressTimerRef.current !== null) {
      window.clearTimeout(boardLongPressTimerRef.current);
      boardLongPressTimerRef.current = null;
    }
    boardLongPressStartRef.current = null;
  }, []);

  useEffect(() => clearBoardLongPress, [clearBoardLongPress]);

  const commitBoardLongPressPreview = useCallback(() => {
    const note = boardLongPressPreviewNoteRef.current;
    if (!note) return;
    boardLongPressPreviewNoteRef.current = null;
    const edit = { noteId: note.id, value: '' };
    inlineTitleEditRef.current = edit;
    setInlineTitleEdit(edit);
    finishInlineIntro();
  }, [finishInlineIntro]);

  const cancelBoardLongPressPreview = useCallback(() => {
    boardLongPressPreviewNoteRef.current = null;
    cancelPendingNoteIntro();
  }, [cancelPendingNoteIntro]);

  const scheduleBoardLongPress = useCallback(
    (start: Press, boardObjectContainsPosition: (x: number, y: number) => boolean, resetInteraction: () => void) => {
      clearBoardLongPress();
      boardLongPressTriggeredRef.current = false;
      boardLongPressStartRef.current = start;
      boardLongPressTimerRef.current = window.setTimeout(() => {
        boardLongPressTimerRef.current = null;
        const press = boardLongPressStartRef.current;
        if (!press || boardObjectContainsPosition(press.boardX, press.boardY)) return;
        boardLongPressTriggeredRef.current = true;
        resetInteraction();
        if (navigator.vibrate) navigator.vibrate(VIBRATION_MEDIUM);
        createNoteAtPosition(press.boardX, press.boardY, true);
      }, 500);
    },
    [clearBoardLongPress, createNoteAtPosition]
  );

  return {
    createNoteAtPosition, inlineTitleEdit, isEditingInlineTitle, updateInlineTitle, commitInlineTitle, cancelInlineTitle,
    boardLongPressStartRef, boardLongPressTriggeredRef, scheduleBoardLongPress, clearBoardLongPress,
    commitBoardLongPressPreview, cancelBoardLongPressPreview
  };
}
