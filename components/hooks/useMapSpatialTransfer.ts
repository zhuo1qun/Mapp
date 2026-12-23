import { useCallback, useMemo, useRef, useState } from 'react';
import type { Coordinates, Note, Project } from '../../types';
import type { useMapNoteSelection } from './useMapNoteSelection';
import { noteHasRenderableMapPosition } from '../../utils/layer/unifiedNoteLayer';
import { transferNotesSpatially } from '../../utils/note/spatialTransfer';

const UNPLACED_DROP_EDGE_TOLERANCE_PX = 20;

type Options = {
  project: Project;
  selection: Pick<ReturnType<typeof useMapNoteSelection>, 'selectedNoteIds' | 'selectMapNotes' | 'clearMapSelection'>;
  onUpdateProject?: (project: Project) => void;
  onUpdateNote: (note: Note) => void;
  onDeleteNote?: (id: string) => void;
};

export function useMapSpatialTransfer({
  project, selection: { selectedNoteIds, selectMapNotes, clearMapSelection },
  onUpdateProject, onUpdateNote, onDeleteNote
}: Options) {
  const { notes } = project;
  const unplacedMapNotes = useMemo(
    () => notes.filter((note) => !noteHasRenderableMapPosition(note)),
    [notes]
  );
  // 拖拽时的乐观坐标覆盖：避免聚类重算延迟导致 marker 被 React 用旧 position 回弹
  const [noteCoordOverrides, setNoteCoordOverrides] = useState<Record<string, Coordinates>>({});
  const unplacedSidebarRef = useRef<HTMLElement | null>(null);
  const lastMarkerDragPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const [isUnplacedSidebarDropTarget, setIsUnplacedSidebarDropTarget] = useState(false);
  const [unplacedSidebarDropCount, setUnplacedSidebarDropCount] = useState(0);

  const isOverUnplacedSidebar = useCallback((event?: { clientX?: number; clientY?: number }) => {
    const x = event?.clientX;
    const y = event?.clientY;
    const rect = unplacedSidebarRef.current?.getBoundingClientRect();
    return (
      typeof x === 'number' &&
      typeof y === 'number' &&
      !!rect &&
      x >= rect.left - UNPLACED_DROP_EDGE_TOLERANCE_PX &&
      x <= rect.right + UNPLACED_DROP_EDGE_TOLERANCE_PX &&
      y >= rect.top - UNPLACED_DROP_EDGE_TOLERANCE_PX &&
      y <= rect.bottom + UNPLACED_DROP_EDGE_TOLERANCE_PX
    );
  }, []);

  const draggedNoteIdsFor = useCallback(
    (note: Note) => (selectedNoteIds.has(note.id) ? [...selectedNoteIds] : [note.id]),
    [selectedNoteIds]
  );

  const updateUnplacedSidebarDropTarget = useCallback(
    (note: Note, pointer?: { clientX?: number; clientY?: number }) => {
      const isTarget = isOverUnplacedSidebar(pointer);
      setIsUnplacedSidebarDropTarget(isTarget);
      setUnplacedSidebarDropCount(isTarget ? draggedNoteIdsFor(note).length : 0);
      return isTarget;
    },
    [draggedNoteIdsFor, isOverUnplacedSidebar]
  );

  // 两种写入接口共用同一次坐标转换，批量转移沿用项目顺序和同一时间戳。
  const transfer = useCallback((noteIds: string[], coords?: Coordinates) => {
    const ids = new Set(noteIds);
    if (!notes.some(note => ids.has(note.id))) return;
    const nextNotes = transferNotesSpatially(notes, ids, coords
      ? { kind: 'map', coords }
      : { kind: 'unplaced', order: Date.now() });
    const targets = nextNotes.filter(note => ids.has(note.id));
    if (onUpdateProject) onUpdateProject({ ...project, notes: nextNotes });
    else targets.forEach(note => onUpdateNote(note));

    if (coords) {
      selectMapNotes(targets.map(note => note.id));
      return;
    }
    setNoteCoordOverrides(current => {
      const next = { ...current };
      ids.forEach(id => delete next[id]);
      return next;
    });
    clearMapSelection();
  }, [project, notes, onUpdateProject, onUpdateNote, selectMapNotes, clearMapSelection]);

  const placeUnlocatedNotes = useCallback(
    (ids: string[], coords: Coordinates) => transfer(ids, coords), [transfer]
  );
  const moveMapNotesToUnplaced = useCallback((ids: string[]) => transfer(ids), [transfer]);

  const deleteUnplacedMapNotes = useCallback(
    (noteIds: string[]) => {
      const ids = new Set(noteIds);
      const targets = notes.filter((note) => ids.has(note.id));
      if (!targets.length) return;
      const wording = targets.length === 1 ? '永久删除这个待定位记录吗？' : `永久删除这 ${targets.length} 个待定位记录吗？`;
      if (!window.confirm(wording)) return;
      if (onUpdateProject) {
        void onUpdateProject({ ...project, notes: notes.filter((note) => !ids.has(note.id)) });
      } else {
        targets.forEach((note) => onDeleteNote?.(note.id));
      }
    },
    [notes, onDeleteNote, onUpdateProject, project]
  );

  return {
    unplacedMapNotes, unplacedSidebarRef, isUnplacedSidebarDropTarget, unplacedSidebarDropCount,
    noteCoordOverrides, placeUnlocatedNotes, deleteUnplacedMapNotes,
    drag: {
      lastMarkerDragPointerRef, setNoteCoordOverrides, setIsUnplacedSidebarDropTarget,
      setUnplacedSidebarDropCount, moveMapNotesToUnplaced, draggedNoteIdsFor, updateUnplacedSidebarDropTarget
    }
  };
}
