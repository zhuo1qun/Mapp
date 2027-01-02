import { prefersReducedMotion } from '../../utils/preferences/motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../../types';
import type { NoteDraftOutcome } from '../../utils/note/draftLifecycle';
import type { useMapNoteSelection } from './useMapNoteSelection';
import { useMapNoteIntro } from './useMapNoteIntro';
import { useNoteEditorHost } from './useNoteEditorHost';

const MAP_NOTE_EXIT_MS = 220;

type Options = {
  notes: Note[];
  selection: ReturnType<typeof useMapNoteSelection>;
  onToggleEditor: (open: boolean) => void;
  onDeleteNote?: (id: string) => void | Promise<void>;
  canModifyNote: (note: Note) => boolean;
  denyEdit: (note: Note) => void;
};

/** 协调临时图钉、已写入的记录和编辑器。视图负责地图定位及项目写入。 */
export function useMapNoteSession({
  notes, selection, onToggleEditor, onDeleteNote, canModifyNote, denyEdit
}: Options) {
  const {
    selectedNoteId, selectedNoteIds, dismissPreview, releaseMapNote, setHoveredNoteId
  } = selection;
  const [pendingPersistedEditorNoteId, setPendingPersistedEditorNoteId] = useState<string | null>(null);
  // 所有退出路径（取消草稿、删除已有点）共用这一份状态，避免重复播放离场动画。
  const [deletingNoteIds, setDeletingNoteIds] = useState<Set<string>>(() => new Set());
  const deletingNoteIdsRef = useRef(new Set<string>());
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  const onStageNote = useCallback((note: Note) => {
    setEditingNote(note);
  }, []);

  const openEditor = useCallback(() => {
    setIsEditorOpen(true);
    onToggleEditor(true);
  }, [onToggleEditor]);

  const {
    introNote, setIntroNote, noteMotionById, createMapNote,
    stageLongPressNote, finishLongPressNote, cancelLongPressNote
  } = useMapNoteIntro({ onIntroComplete: openEditor, onStageNote });

  const openStoredNote = useCallback((note: Note) => {
    onStageNote(note);
    openEditor();
  }, [onStageNote, openEditor]);

  /**
   * 相册导入的点位先完成项目写入，再用实际已存在的 Note 打开编辑器。
   * 这样用户一落地就能补标题和正文，也不会因异步写入让编辑器误判成草稿。
   */
  const queuePersistedNoteEditor = useCallback((note: Note) => {
    setPendingPersistedEditorNoteId(note.id);
  }, []);

  useEffect(() => {
    if (!pendingPersistedEditorNoteId) return;
    const note = notes.find((item) => item.id === pendingPersistedEditorNoteId);
    if (!note) return;

    openStoredNote(note);
    setPendingPersistedEditorNoteId(null);
  }, [notes, openStoredNote, pendingPersistedEditorNoteId]);

  // 当前选中点与临时点保持为单个 pin，不能被聚合后“消失”。
  const forceSingleNoteIds = useMemo(() => {
    const seeds = new Set<string>(selectedNoteIds);
    if (selectedNoteId) seeds.add(selectedNoteId);
    // 临时点在确认前始终保持为单个图钉，不能被周围点合并成簇后“消失”。
    if (introNote?.id) seeds.add(introNote.id);
    if (isEditorOpen && editingNote) seeds.add(editingNote.id);
    return Array.from(seeds);
  }, [selectedNoteIds, selectedNoteId, introNote?.id, isEditorOpen, editingNote]);

  /**
   * 地图点位唯一的离场路径：先让图钉完成一次 exit，再移除临时点或提交持久化删除。
   * `deletingNoteIdsRef` 同时充当去重锁，避免取消、关闭面板、删除按钮重复启动动画。
   */
  const exitMapNote = useCallback(
    async (noteId: string, persistDelete: boolean) => {
      if (!noteId || deletingNoteIdsRef.current.has(noteId)) return;
      deletingNoteIdsRef.current.add(noteId);
      setDeletingNoteIds(new Set(deletingNoteIdsRef.current));
      releaseMapNote(noteId);

      try {
        if (!prefersReducedMotion()) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, MAP_NOTE_EXIT_MS));
        }
        setIntroNote((current) => (current?.id === noteId ? null : current));
        if (persistDelete) await Promise.resolve(onDeleteNote?.(noteId));
      } finally {
        deletingNoteIdsRef.current.delete(noteId);
        setDeletingNoteIds(new Set(deletingNoteIdsRef.current));
      }
    },
    [onDeleteNote, releaseMapNote, setIntroNote]
  );

  const handleLongPress = stageLongPressNote;
  const handleLongPressRelease = finishLongPressNote;

  const handleLongPressCancel = useCallback(() => {
    const cancelledNoteId = cancelLongPressNote();
    setEditingNote(null);
    if (cancelledNoteId) {
      void exitMapNote(cancelledNoteId, false);
    }
  }, [cancelLongPressNote, exitMapNote]);

  const acceptSavedNote = useCallback((note: Note, created: boolean) => {
    if (created) setEditingNote(note);
    setIntroNote(current => current?.id === note.id ? note : current);
  }, [setIntroNote]);

  const finishEditor = useCallback((reason: NoteDraftOutcome) => {
    setIsEditorOpen(false);
    onToggleEditor(false);
    if (introNote && reason === 'discarded') void exitMapNote(introNote.id, false);
    dismissPreview();
    setHoveredNoteId(null);
  }, [onToggleEditor, introNote, exitMapNote, dismissPreview, setHoveredNoteId]);

  /** 保存关闭后：正式图钉已进项目时卸下 intro，完成无缝交接 */
  useEffect(() => {
    if (!introNote?.id || isEditorOpen) return;
    if (!notes.some((n) => n.id === introNote.id)) return;
    setIntroNote(null);
  }, [notes, introNote?.id, isEditorOpen, setIntroNote]);

  const editorHost = useNoteEditorHost(isEditorOpen, editingNote?.id, finishEditor);
  const { onRequestOutsideClose } = editorHost.editorProps;
  const closeMapNoteSlot = isEditorOpen ? onRequestOutsideClose : dismissPreview;

  const handleDeleteNoteWithExit = useCallback(
    async (noteId: string) => {
      if (!onDeleteNote || deletingNoteIdsRef.current.has(noteId)) return;
      const note = notes.find((item) => item.id === noteId);
      if (note && !canModifyNote(note)) {
        denyEdit(note);
        return;
      }
      setEditingNote(null);
      setIsEditorOpen(false);
      onToggleEditor(false);
      await exitMapNote(noteId, true);
    },
    [canModifyNote, denyEdit, exitMapNote, notes, onDeleteNote, onToggleEditor]
  );

  return {
    editingNote, isEditorOpen, introNote, noteMotionById, deletingNoteIds, forceSingleNoteIds,
    queuePersistedNoteEditor, openStoredNote, acceptSavedNote, handleDeleteNoteWithExit,
    handleLongPress, handleLongPressRelease, handleLongPressCancel, createMapNote, editorHost, closeMapNoteSlot
  };
}
