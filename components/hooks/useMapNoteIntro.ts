import { prefersReducedMotion } from '../../utils/preferences/motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Coordinates, Note } from '../../types';
import { createMapNoteDraft } from '../../utils/note/createNoteDraft';

const MAP_NOTE_GROW_MS = 320;
const MAP_NOTE_SETTLE_MS = 240;

type UseMapNoteIntroOptions = {
  onIntroComplete: () => void;
  onStageNote: (note: Note) => void;
};

/**
 * 地图中新建便签的短暂入场阶段：临时图钉、长按预览与编辑器开启时机。
 * 只负责入场和编辑器开启时机。保存接手、退出及删除由 useMapNoteSession 协调。
 */
export function useMapNoteIntro({ onIntroComplete, onStageNote }: UseMapNoteIntroOptions) {
  const [introNote, setIntroNote] = useState<Note | null>(null);
  const [introNoteMotion, setIntroNoteMotion] = useState<'enter' | 'settle' | 'exit'>();
  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const introStartedAtRef = useRef(0);
  const longPressPreviewNoteRef = useRef<Note | null>(null);

  const clearIntroTimer = useCallback(() => {
    if (introTimerRef.current) clearTimeout(introTimerRef.current);
    introTimerRef.current = null;
  }, []);

  useEffect(
    () => () => {
      clearIntroTimer();
      longPressPreviewNoteRef.current = null;
    },
    [clearIntroTimer]
  );

  const noteMotionById = useMemo<Readonly<Record<string, 'enter' | 'settle' | 'exit'>> | undefined>(
    () =>
      introNote?.id && introNoteMotion
        ? {
            [introNote.id]: introNoteMotion
          }
        : undefined,
    [introNote?.id, introNoteMotion]
  );

  const stageNewMapNote = useCallback(
    (coords: Coordinates, overrides?: Partial<Note>) => {
      const note = createMapNoteDraft(coords, overrides);
      onStageNote(note);
      clearIntroTimer();
      setIntroNote(note);
      setIntroNoteMotion(prefersReducedMotion() ? undefined : 'enter');
      introStartedAtRef.current = Date.now();
      return note;
    },
    [clearIntroTimer, onStageNote]
  );

  const openNewNoteEditorAfterIntro = useCallback(
    (elapsedMs = 0) => {
      const remainingGrowMs = Math.max(0, MAP_NOTE_GROW_MS - elapsedMs);
      clearIntroTimer();
      if (prefersReducedMotion()) {
        onIntroComplete();
        return;
      }
      introTimerRef.current = setTimeout(() => {
        setIntroNoteMotion('settle');
        introTimerRef.current = setTimeout(() => {
          introTimerRef.current = null;
          onIntroComplete();
        }, MAP_NOTE_SETTLE_MS);
      }, remainingGrowMs);
    },
    [clearIntroTimer, onIntroComplete]
  );

  const createMapNote = useCallback((coords: Coordinates, overrides?: Partial<Note>) => {
    stageNewMapNote(coords, overrides);
    openNewNoteEditorAfterIntro();
  }, [stageNewMapNote, openNewNoteEditorAfterIntro]);

  const stageLongPressNote = useCallback(
    (coords: Coordinates) => {
      const note = stageNewMapNote(coords);
      longPressPreviewNoteRef.current = note;
    },
    [stageNewMapNote]
  );

  const finishLongPressNote = useCallback(() => {
    const note = longPressPreviewNoteRef.current;
    if (!note) return;
    longPressPreviewNoteRef.current = null;
    openNewNoteEditorAfterIntro(Date.now() - introStartedAtRef.current);
  }, [openNewNoteEditorAfterIntro]);

  /** 返回要执行离场的临时点 id；视觉离场留给地图图层统一处理。 */
  const cancelLongPressNote = useCallback((): string | null => {
    const noteId = longPressPreviewNoteRef.current?.id ?? null;
    longPressPreviewNoteRef.current = null;
    clearIntroTimer();
    return noteId;
  }, [clearIntroTimer]);

  return {
    introNote, setIntroNote, noteMotionById, createMapNote,
    stageLongPressNote, finishLongPressNote, cancelLongPressNote
  };
}
