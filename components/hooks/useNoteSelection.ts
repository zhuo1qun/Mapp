import { createContext, useContext, useCallback, useState, type SetStateAction } from 'react';

type Selection = { selectedNoteId: string | null; selectedNoteIds: Set<string> };

/** 主选和选中集合通常一起改变。地图预览、画框和拖动也允许只改变其中之一。 */
export function useNoteSelection() {
  const [selection, setSelection] = useState<Selection>(() => ({
    selectedNoteId: null, selectedNoteIds: new Set()
  }));

  const replaceSelection = useCallback((ids: Set<string>, primary: string | null = ids.values().next().value ?? null) => {
    setSelection({ selectedNoteId: primary, selectedNoteIds: ids });
  }, []);
  const selectOnly = useCallback((id: string) => replaceSelection(new Set([id]), id), [replaceSelection]);
  const clearSelection = useCallback(() => replaceSelection(new Set()), [replaceSelection]);

  const toggleSelection = useCallback((id: string) => {
    setSelection(current => {
      const ids = new Set(current.selectedNoteIds);
      const removed = ids.delete(id);
      if (!removed) ids.add(id);
      return { selectedNoteId: removed ? ids.values().next().value ?? null : id, selectedNoteIds: ids };
    });
  }, []);

  // 删除或隐藏主选项时不自动打开其余便签的预览。
  const filterSelection = useCallback((keep: (id: string) => boolean) => {
    setSelection(current => {
      const primary = current.selectedNoteId;
      const selectedNoteId = primary && keep(primary) ? primary : null;
      const selectedNoteIds = new Set([...current.selectedNoteIds].filter(keep));
      if (selectedNoteIds.size === current.selectedNoteIds.size) {
        return primary === selectedNoteId ? current : { ...current, selectedNoteId };
      }
      return { selectedNoteId, selectedNoteIds };
    });
  }, []);

  const setSelectedNoteId = useCallback((update: SetStateAction<string | null>) => {
    setSelection(current => {
      const id = typeof update === 'function' ? update(current.selectedNoteId) : update;
      return id === current.selectedNoteId ? current : { ...current, selectedNoteId: id };
    });
  }, []);
  const setSelectedNoteIds = useCallback((update: SetStateAction<Set<string>>) => {
    setSelection(current => {
      const ids = typeof update === 'function' ? update(current.selectedNoteIds) : update;
      return ids === current.selectedNoteIds ? current : { ...current, selectedNoteIds: ids };
    });
  }, []);

  return {
    ...selection, selectOnly, clearSelection, toggleSelection, replaceSelection, filterSelection,
    setSelectedNoteId, setSelectedNoteIds
  };
}

export type NoteSelection = ReturnType<typeof useNoteSelection>;

export const SelectionContext = createContext<NoteSelection | null>(null);

export function useWorkspaceSelection() {
  const shared = useContext(SelectionContext);
  const standalone = useNoteSelection();
  return shared ?? standalone;
}
