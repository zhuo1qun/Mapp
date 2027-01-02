import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../../types';
import { useWorkspaceSelection } from './useNoteSelection';

export function useMapNoteSelection(notes: Note[], isUIVisible: boolean, showTextLabels: boolean) {
  const selection = useWorkspaceSelection();
  const previouslyVisible = useRef(isUIVisible);
  const {
    selectedNoteId, selectedNoteIds, filterSelection, replaceSelection, clearSelection,
    setSelectedNoteId, setSelectedNoteIds
  } = selection;
  // 仅收起当前选区的预览。再次点选会产生新的集合，可以重新打开。
  const [dismissedSelection, setDismissedSelection] = useState<Set<string> | null>(null);
  const previewDismissed = dismissedSelection === selectedNoteIds;
  const dismissPreview = useCallback(() => setDismissedSelection(selectedNoteIds), [selectedNoteIds]);
  const [preSelectedNotes, setPreSelectedNotes] = useState<Note[] | null>(null);
  const previewedId = !previewDismissed && !preSelectedNotes && selectedNoteIds.size === 1 &&
    selectedNoteId && selectedNoteIds.has(selectedNoteId) ? selectedNoteId : null;
  const [hoveredNoteId, setHoveredNoteId] = useState<string | null>(null);
  const [currentPreviewImageIndex, setCurrentPreviewImageIndex] = useState(0);
  const selectionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevShowTextLabelsRef = useRef(showTextLabels);

  const selectedNoteRaw = useMemo(
    () => (selectedNoteId ? notes.find((n) => n.id === selectedNoteId) : null),
    [selectedNoteId, notes]
  );
  const hoveredNoteRaw = useMemo(
    () => (hoveredNoteId ? notes.find((n) => n.id === hoveredNoteId) ?? null : null),
    [hoveredNoteId, notes]
  );

  // Reset preview image index when selected or hovered note changes
  useEffect(() => {
    setCurrentPreviewImageIndex(0);
  }, [selectedNoteId, hoveredNoteId]);

  const selectMapNotes = useCallback((ids: string[]) => {
    setPreSelectedNotes(null);
    replaceSelection(new Set(ids));
  }, [replaceSelection]);

  const clearMapSelection = useCallback(() => {
    setPreSelectedNotes(null);
    clearSelection();
  }, [clearSelection]);

  const selectForDrag = useCallback((id: string) => {
    setPreSelectedNotes(null);
    setSelectedNoteIds(current => current.has(id) ? current : new Set([id]));
    setSelectedNoteId(id);
  }, [setSelectedNoteId, setSelectedNoteIds]);

  const releaseMapNote = useCallback((id: string) => {
    filterSelection(current => current !== id);
    setHoveredNoteId(current => current === id ? null : current);
    setPreSelectedNotes(null);
  }, [filterSelection]);

  const handleMapBoxSelectCommit = useCallback(
    ({ ids, additive }: { ids: string[]; additive: boolean }) => {
      const next = new Set(additive ? selectedNoteIds : []);
      ids.forEach(id => next.add(id));
      // 框选以本次最后一个命中项为主选。空的追加框选回到集合首项。
      replaceSelection(next, ids[ids.length - 1] ?? next.values().next().value ?? null);
    },
    [replaceSelection, selectedNoteIds]
  );

  const clearSelectionTimer = useCallback(() => {
    if (selectionTimerRef.current !== null) clearTimeout(selectionTimerRef.current);
    selectionTimerRef.current = null;
  }, []);
  useEffect(() => clearSelectionTimer, [clearSelectionTimer]);

  useEffect(() => {
    const becameVisible = !previouslyVisible.current && isUIVisible;
    previouslyVisible.current = isUIVisible;
    if (!becameVisible) return;
    setPreSelectedNotes(null);
    setCurrentPreviewImageIndex(0);
    setHoveredNoteId(null);
  }, [isUIVisible]);

  useEffect(() => {
    if (!isUIVisible) return;
    clearSelectionTimer();
    // 只有全局标签从开到关时收起簇列表，选中状态变化不能使它闪退。
    if (!showTextLabels) {
      if (prevShowTextLabelsRef.current) setPreSelectedNotes(null);
      setHoveredNoteId(null);
    }
    prevShowTextLabelsRef.current = showTextLabels;
  }, [showTextLabels, isUIVisible, clearSelectionTimer]);

  return {
    ...selection, dismissPreview, previewedId, preSelectedNotes, setPreSelectedNotes, selectedNoteRaw, hoveredNoteRaw,
    hoveredNoteId, setHoveredNoteId, currentPreviewImageIndex, setCurrentPreviewImageIndex,
    selectionTimerRef, clearSelectionTimer, clearMapSelection, selectMapNotes, selectForDrag, releaseMapNote, handleMapBoxSelectCommit
  };
}
