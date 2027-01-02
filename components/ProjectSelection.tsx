import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Project, ViewMode } from '../types';
import { display } from '../utils/preferences/viewDisplay';
import { isNoteVisibleInUnifiedLayer, noteHasRenderableMapPosition } from '../utils/layer/unifiedNoteLayer';
import { isNoteBoardPlaced } from '../utils/note/notePlacement';
import { noteRendersAsBoardSticker } from '../utils/persistence/mediaDisplay';
import { SelectionContext, useNoteSelection } from './hooks/useNoteSelection';
import { useProjectLayers } from './layer/useProjectLayers';

/** Keyed by local project. A room, preview or unplaced tray never shares this selection. */
export function ProjectSelection({ project, view, children }: {
  project: Project;
  view: ViewMode;
  children: ReactNode;
}) {
  const selection = useNoteSelection();
  const { filterSelection, clearSelection, selectedNoteIds, selectedNoteId } = selection;
  const [retain] = display.retainSelection.useValue();
  const [showMedia] = display.boardMedia.useValue();
  const previous = useRef(view);
  const { layers, standard } = useProjectLayers(project.notes, project);

  useLayoutEffect(() => {
    const switching = previous.current !== view;
    previous.current = view;
    if (switching && !retain) {
      clearSelection();
      return;
    }
    if (!selectedNoteIds.size && !selectedNoteId) return;
    const eligible = new Set<string>();
    for (const note of project.notes) {
      if (!selectedNoteIds.has(note.id) && selectedNoteId !== note.id) continue;
      if (view === 'map' && !noteHasRenderableMapPosition(note)) continue;
      if (view === 'board' && (!isNoteBoardPlaced(note) || (switching && !showMedia && noteRendersAsBoardSticker(note)))) continue;
      if (view === 'table' && note.variant === 'image') continue;
      if (!switching || view === 'table' || isNoteVisibleInUnifiedLayer(note, layers, standard)) eligible.add(note.id);
    }
    filterSelection(id => eligible.has(id));
  }, [view, retain, selectedNoteIds, selectedNoteId, project.notes, showMedia, layers, standard, clearSelection, filterSelection]);

  return <SelectionContext.Provider value={selection}>{children}</SelectionContext.Provider>;
}
