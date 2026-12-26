import { prefersReducedMotion } from '../../utils/preferences/motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMountedRef } from '../hooks/useMountedRef';
import type { NoteSelection } from '../hooks/useNoteSelection';
import type { Note } from '../../types';
import { loadNoteImages } from '../../utils/persistence/storage';
import { BOARD_NOTE_INTRO_MS, BOARD_NOTE_EXIT_MS, useBoardCardMotion } from './useBoardCardMotion';

const BOARD_NOTE_INTRO_DISMISS_DELAY_MS = 560;

interface UseBoardNoteMotionProps {
  notes: Note[];
  displayNotes: Note[];
  onAddNote?: (note: Note) => void | Promise<void>;
  onDeleteNote?: (noteId: string) => void | Promise<void>;
  onDeleteNotesBatch?: (noteIds: string[]) => void | Promise<void>;
  onToggleEditor: (isOpen: boolean) => void;
  onBeforeEditorOpen?: () => void;
  filterSelection: NoteSelection['filterSelection'];
}

/**
 * Owns the short-lived card states around creation, deletion and editor entry.
 * Persisted note data remains in BoardView; this hook only coordinates the UI
 * overlap that prevents cards from flashing while the editor opens or closes.
 */
export function useBoardNoteMotion({
  notes,
  displayNotes,
  onAddNote,
  onDeleteNote,
  onDeleteNotesBatch,
  onToggleEditor,
  onBeforeEditorOpen,
  filterSelection
}: UseBoardNoteMotionProps) {
  const mounted = useMountedRef();
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [introNote, setIntroNote] = useState<Note | null>(null);
  const [isIntroPending, setIsIntroPending] = useState(false);
  const [introNoteMotion, setIntroNoteMotion] = useState<'enter' | 'exit'>('enter');
  const { enteringNoteIds, deletingNoteIds, markBoardNotesEntering, exitCards } = useBoardCardMotion();
  const introTimerRef = useRef<number | null>(null);
  const introDismissTimerRef = useRef<number | null>(null);
  const introExitTimerRef = useRef<number | null>(null);
  const committedInlineIntroIdRef = useRef<string | null>(null);

  const boardDisplayNotes = useMemo(() => {
    if (!introNote) return displayNotes;
    return [...displayNotes.filter((note) => note.id !== introNote.id), introNote];
  }, [displayNotes, introNote]);

  const addBoardNoteWithEnter = useCallback((note: Note) => {
    markBoardNotesEntering([note.id]);
    onAddNote?.(note);
  }, [markBoardNotesEntering, onAddNote]);

  const clearIntroTimers = useCallback(() => {
    if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    if (introDismissTimerRef.current !== null) window.clearTimeout(introDismissTimerRef.current);
    if (introExitTimerRef.current !== null) window.clearTimeout(introExitTimerRef.current);
    introTimerRef.current = null;
    introDismissTimerRef.current = null;
    introExitTimerRef.current = null;
  }, []);

  const beginNewBoardNoteIntro = useCallback((note: Note) => {
    clearIntroTimers();
    setIntroNote(note);
    setIsIntroPending(true);
    setIntroNoteMotion('enter');
    markBoardNotesEntering([note.id]);
    setEditingNote(note);
  }, [markBoardNotesEntering, clearIntroTimers]);

  const openNewBoardNoteEditorAfterIntro = useCallback((elapsedMs = 0) => {
    if (introTimerRef.current !== null) window.clearTimeout(introTimerRef.current);
    const remainingIntroMs = prefersReducedMotion() ? 0 : Math.max(120, BOARD_NOTE_INTRO_MS - elapsedMs);
    introTimerRef.current = window.setTimeout(() => {
      introTimerRef.current = null;
      setIsIntroPending(false);
      onToggleEditor(true);
    }, remainingIntroMs);
  }, [onToggleEditor]);

  const openBoardNoteEditor = useCallback(
    (note: Note) => {
      void (async () => {
        onBeforeEditorOpen?.();
        let loaded = note;
        const hasLoadedImages = !!note.images?.length && note.images.some((image) => image.startsWith('data:'));
        if (!hasLoadedImages) {
          try {
            loaded = await loadNoteImages(note);
          } catch (error) {
            console.error('Failed to load note images:', error);
          }
        }
        if (!mounted.current) return;
        setEditingNote(loaded);
        onToggleEditor(true);
      })();
    },
    [mounted, onBeforeEditorOpen, onToggleEditor]
  );

  const closeEditor = useCallback((reason: 'saved' | 'discarded' = 'discarded') => {
    clearIntroTimers();
    setIsIntroPending(false);
    if (introNote) {
      if (reason === 'saved' || prefersReducedMotion()) {
        setIntroNote(null);
      } else {
        const introNoteId = introNote.id;
        introDismissTimerRef.current = window.setTimeout(() => {
          introDismissTimerRef.current = null;
          setIntroNoteMotion('exit');
          introExitTimerRef.current = window.setTimeout(() => {
            introExitTimerRef.current = null;
            setIntroNote((current) => (current?.id === introNoteId ? null : current));
          }, BOARD_NOTE_EXIT_MS);
        }, BOARD_NOTE_INTRO_DISMISS_DELAY_MS);
      }
    }
    setEditingNote(null);
    onToggleEditor(false);
  }, [clearIntroTimers, introNote, onToggleEditor]);

  const cancelPendingNoteIntro = useCallback(() => {
    clearIntroTimers();
    setIsIntroPending(false);
    setIntroNote(null);
    setEditingNote(null);
  }, [clearIntroTimers]);

  // 长按松开时只移交给标题输入框。提交后等项目内同 id 的卡片接手。
  const finishInlineIntro = useCallback((committed?: Note) => {
    if (committed) {
      committedInlineIntroIdRef.current = committed.id;
      setIntroNote(committed);
    }
    setIsIntroPending(false);
    setEditingNote(null);
    onToggleEditor(false);
  }, [onToggleEditor]);

  useEffect(() => {
    const committedId = committedInlineIntroIdRef.current;
    if (!committedId || !notes.some((note) => note.id === committedId)) return;
    committedInlineIntroIdRef.current = null;
    setIntroNote((current) => (current?.id === committedId ? null : current));
  }, [notes, setIntroNote]);

  const deleteBoardNotesWithExit = useCallback((noteIds: string[]) => {
    if (!onDeleteNote && !onDeleteNotesBatch) return;
    // 未写入的临时卡片只走取消流程，不向项目发送删除。
    const ids = noteIds.filter(id => id !== introNote?.id || notes.some(note => note.id === id));
    const started = exitCards(ids, async exiting => {
      try {
        if (exiting.length > 1 && onDeleteNotesBatch) {
          await onDeleteNotesBatch(exiting);
        } else {
          await Promise.all(exiting.map(id => onDeleteNote?.(id)));
        }
      } finally {
        setIntroNote(current => current && exiting.includes(current.id) ? null : current);
      }
    });
    if (started.length) {
      const removed = new Set(started);
      filterSelection(id => !removed.has(id));
    }
  }, [introNote?.id, notes, onDeleteNote, onDeleteNotesBatch, filterSelection, exitCards]);

  useEffect(() => clearIntroTimers, [clearIntroTimers]);

  return {
    editingNote,
    setEditingNote,
    introNote,
    isIntroPending,
    finishInlineIntro,
    introNoteMotion,
    enteringNoteIds,
    markBoardNotesEntering,
    deletingNoteIds,
    boardDisplayNotes,
    addBoardNoteWithEnter,
    beginNewBoardNoteIntro,
    openNewBoardNoteEditorAfterIntro,
    openBoardNoteEditor,
    closeEditor,
    cancelPendingNoteIntro,
    deleteBoardNotesWithExit
  };
}
