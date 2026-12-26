import { prefersReducedMotion } from '../../utils/preferences/motion';
import { useCallback, useEffect, useRef, useState } from 'react';

export const BOARD_NOTE_INTRO_MS = 280;
export const BOARD_NOTE_EXIT_MS = 220;

/** 批量卡片动画与编辑器的临时卡片独立，开始下一张便签不取消前一批动画。 */
export function useBoardCardMotion() {
  const [enteringNoteIds, setEntering] = useState<Set<string>>(() => new Set());
  const [deletingNoteIds, setDeleting] = useState<Set<string>>(() => new Set());
  const exiting = useRef(new Set<string>());
  const timers = useRef(new Set<number>());

  const schedule = useCallback((ms: number, run: () => void) => {
    const timer = window.setTimeout(() => {
      timers.current.delete(timer);
      run();
    }, prefersReducedMotion() ? 0 : ms);
    timers.current.add(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(timer => window.clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const markBoardNotesEntering = useCallback((noteIds: string[]) => {
    const ids = [...new Set(noteIds)].filter(Boolean);
    if (!ids.length || prefersReducedMotion()) return;
    setEntering(current => new Set([...current, ...ids]));
    schedule(BOARD_NOTE_INTRO_MS, () => {
      setEntering(current => {
        const next = new Set(current);
        ids.forEach(id => next.delete(id));
        return next;
      });
    });
  }, [schedule]);

  const exitCards = useCallback((
    noteIds: string[],
    afterExit: (ids: string[]) => Promise<void>
  ) => {
    const ids = [...new Set(noteIds)].filter(id => !exiting.current.has(id));
    if (!ids.length) return ids;
    ids.forEach(id => exiting.current.add(id));
    setDeleting(new Set(exiting.current));
    schedule(BOARD_NOTE_EXIT_MS, async () => {
      try {
        await afterExit(ids);
      } catch (error) {
        console.error('Failed to delete board notes:', error);
      } finally {
        ids.forEach(id => exiting.current.delete(id));
        setDeleting(new Set(exiting.current));
      }
    });
    return ids;
  }, [schedule]);

  return { enteringNoteIds, deletingNoteIds, markBoardNotesEntering, exitCards };
}
