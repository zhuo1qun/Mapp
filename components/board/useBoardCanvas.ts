import { useI18n } from '../../utils/i18n';
import { useRef, useMemo } from 'react';
import { type Project } from '../../types';
import { mapChromeContentStyle, mapChromeSurfaceStyle } from '../../utils/map/mapChromeStyle';
import { useChromeAppearance } from '../ui/chromeAppearanceContext';
import { useNoteEditorHost } from '../hooks/useNoteEditorHost';
import { useCompactViewport } from '../../utils/ui/useCompactViewport';
import { useNotesWithResolvedMedia } from '../../utils/persistence/useNotesWithResolvedMedia';
import { useBoardInteractionMachine } from '../hooks/useBoardInteractionMachine';
import { useBoardPointerCapture } from '../hooks/useBoardPointerCapture';
import { boardNoteDimensions } from '../../utils/board/boardPlacement';
import { useCsvImport } from '@/components/hooks/useCsvImport';
import { useBoardNoteMotion } from './useBoardNoteMotion';
import { useBoardViewport } from './useBoardViewport';
import { useBoardCanvasTools } from './useBoardCanvasTools';
import { useBoardGesturePreviews } from './useBoardGesturePreviews';
import { useBoardNoteCreation } from './useBoardNoteCreation';
import { useWorkspaceSelection } from '../hooks/useNoteSelection';
import type { BoardViewOptions } from '../BoardView';

export function useBoardCanvas(
  options: BoardViewOptions
) {
  const { notes, onToggleEditor, onAddNote, onDeleteNote, onDeleteNotesBatch, workspaceEditMode,
    onWorkspaceEditModeChange, frames, project, onUpdateProject, navigateToCoords, projectId,
    onNavigateComplete, panelChromeStyle, chromeHoverBackground, mapUiChromeOpacity, mapUiChromeBlurPx } = options;

  const { msg, t } = useI18n();
  /** 渲染用：资产 ID → data URL；写回仍用 props.notes */
  const displayNotes = useNotesWithResolvedMedia(notes);
  const ch = panelChromeStyle;
  const chHover = chromeHoverBackground;
  const chromeAppearance = useChromeAppearance();
  const compactViewport = useCompactViewport();
  const boardNoteEditorSurface = useMemo(
    () => mapChromeContentStyle(mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearance),
    [chromeAppearance, mapUiChromeBlurPx, mapUiChromeOpacity]
  );
  const frameChromeStyle = useMemo(
    () => ch ?? mapChromeSurfaceStyle(mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearance),
    [ch, chromeAppearance, mapUiChromeOpacity, mapUiChromeBlurPx]
  );
  const { handleCsvImport: handleCsvDataImport } = useCsvImport({
    project: project ?? ({} as Project),
    onUpdateProject: onUpdateProject
      ? async (p) => {
          await onUpdateProject(p);
        }
      : undefined
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const machine = useBoardInteractionMachine();
  const { interactionState, interactionKind, resetInteraction } = machine;
  const capture = useBoardPointerCapture(containerRef);
  const isPanning = interactionKind === 'panning';
  const isBoxSelectGestureActive = interactionKind === 'box-selecting';
  const draggingFrameId = interactionState.kind === 'dragging-frame' ? interactionState.id : null;
  const resizingFrame = interactionState.kind === 'resizing-frame' ? interactionState : null;
  const resizingImage = interactionState.kind === 'resizing-image' ? interactionState : null;

  const selection = useWorkspaceSelection();
  const { selectedNoteIds, clearSelection, filterSelection } = selection;
  const motion = useBoardNoteMotion({
    notes,
    displayNotes,
    onAddNote,
    onDeleteNote,
    onDeleteNotesBatch,
    onToggleEditor,
    filterSelection
  });
  const { editingNote, introNote, isIntroPending, finishInlineIntro, beginNewBoardNoteIntro,
    openNewBoardNoteEditorAfterIntro, closeEditor, cancelPendingNoteIntro } = motion;
  const editorOpen = !!editingNote && !isIntroPending;
  const editorHost = useNoteEditorHost(editorOpen, editingNote?.id, closeEditor);

  const viewport = useBoardViewport({
    containerRef, notes, workspaceEditMode, projectId, navigateToCoords, onNavigateComplete
  });
  const { transform, isZooming } = viewport;

  const noteEditorAnimationAnchor = useMemo(() => {
    if (!editingNote || editingNote.boardX == null || editingNote.boardY == null || !containerRef.current) return undefined;
    const rect = containerRef.current.getBoundingClientRect();
    const { width, height } = boardNoteDimensions(editingNote);
    return {
      x: rect.left + transform.x + (editingNote.boardX + width / 2) * transform.scale,
      y: rect.top + transform.y + (editingNote.boardY + height / 2) * transform.scale,
    };
  }, [editingNote?.id, editingNote?.boardX, editingNote?.boardY, transform.x, transform.y, transform.scale]);
  const previews = useBoardGesturePreviews(notes, frames, selectedNoteIds.size, interactionKind);
  const tools = useBoardCanvasTools({
    workspaceEditMode, onWorkspaceEditModeChange, clearSelection, resetInteraction, isZooming,
    clearLocalPreviews: previews.clearLocalPreviews
  });
  const { setIsSelectingNotePosition } = tools;
  const creation = useBoardNoteCreation({
    introNote, beginNewBoardNoteIntro, openNewBoardNoteEditorAfterIntro, cancelPendingNoteIntro,
    finishInlineIntro, setIsSelectingNotePosition, onAddNote
  });

  return {
    msg, t, displayNotes, ch, chHover, chromeAppearance, compactViewport, boardNoteEditorSurface,
    frameChromeStyle, handleCsvDataImport, containerRef, machine, capture, isPanning,
    isBoxSelectGestureActive, draggingFrameId, resizingFrame, resizingImage, selection, editorOpen,
    editorHost, viewport, noteEditorAnimationAnchor, previews, tools, creation, motion
  };
}

export type BoardCanvas = ReturnType<typeof useBoardCanvas>;
