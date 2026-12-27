import { display } from '../../utils/preferences/viewDisplay';
import { boardPresentationOf } from '../../utils/persistence/mediaDisplay';
import { usePointClipboard } from '../hooks/usePointClipboard';
import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { Note, Frame } from '../../types';
import { useProjectLayers } from '../layer/useProjectLayers';
import { noteRendersAsBoardSticker } from '../../utils/persistence/mediaDisplay';
import { boardNoteDimensions } from '../../utils/board/boardPlacement';
import { reorderBoardNoteLayers, type BoardLayerOrderCommand } from '../../utils/board/boardLayerOrder';
import { useBoardUnplacedNotes } from './useBoardUnplacedNotes';
import { useBoardBatchActions, useBoardBatchDraft } from './useBoardBatchActions';
import { useBoardSelectionToolbarActions } from './useBoardSelectionToolbarActions';
import { useChromeMenuTop } from '../../utils/ui/chromeMenuPosition';
import { isNoteBoardPlaced } from '../../utils/note/notePlacement';
import { useBoardBrowseFilters } from './useBoardBrowseFilters';
import type { BoardViewOptions } from '../BoardView';
import type { BoardCanvas } from './useBoardCanvas';

/** 与选中便签的最长视觉过渡（rotate）一致，避免工具栏抢在对象落稳前出现。 */
const BOARD_SELECTION_TOOLBAR_DELAY_MS = 220;

export function useBoardEditing(
  options: BoardViewOptions,
  canvas: BoardCanvas
) {
  const { notes, onUpdateNote, workspaceEditMode, frames, onUpdateFrames, project, onUpdateProject,
    onSwitchToMapView, isUIVisible } = options;
  const { displayNotes, containerRef } = canvas;
  const { selectedNoteIds, setSelectedNoteId, setSelectedNoteIds, replaceSelection, filterSelection } =
    canvas.selection;
  const { editingNote, isIntroPending, markBoardNotesEntering, deleteBoardNotesWithExit } = canvas.motion;
  const { transform } = canvas.viewport;
  const { filterFrameIds } = canvas.tools;

  const [showBoardMedia] = display.boardMedia.useValue();
  const [boardToolbarKind, setToolbar] = useState<'settings' | 'layer' | null>(null);
  const showSettingsPanel = boardToolbarKind === 'settings';
  const showLayerPanel = boardToolbarKind === 'layer';
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const boardLayerBtnRef = useRef<HTMLDivElement>(null);
  const boardToolbarRef = useRef<HTMLDivElement>(null);
  const boardLayerMenuTop = useChromeMenuTop(boardToolbarKind != null, boardToolbarRef, 8);

  /** 设置窗与编辑器叠在一起会挡操作；筛选窗保留，以便记录行连到右侧编辑器。 */
  useEffect(() => {
    if (!editingNote || isIntroPending) return;
    setToolbar(current => current === 'settings' ? null : current);
  }, [editingNote, isIntroPending]);

  useEffect(() => {
    if (showBoardMedia) return;
    const visibleIds = new Set(
      notes.filter((note) => !noteRendersAsBoardSticker(note)).map((note) => note.id)
    );
    filterSelection(id => visibleIds.has(id));
  }, [notes, showBoardMedia, filterSelection]);

  usePointClipboard(project, onUpdateProject, !!editingNote, selectedNoteIds, { anchor: () => ({
    x: ((containerRef.current?.clientWidth ?? innerWidth) / 2 - transform.x) / transform.scale,
    y: ((containerRef.current?.clientHeight ?? innerHeight) / 2 - transform.y) / transform.scale
  }) });
  const {
    standard: graphLayerGroupStandard, layers: mergedProjectBoardLayers,
    changeLayers: handleBoardGraphLayersChange,
    changeStandard: handleBoardLayerStandardChange
  } = useProjectLayers(notes, project, onUpdateProject);

  const commitProjectNotes = useCallback(
    async (nextNotes: Note[]) => {
      if (!onUpdateProject || !project) return;
      await onUpdateProject({ ...project, notes: nextNotes });
    },
    [onUpdateProject, project]
  );

  const handleBoardUpdateFrame = useCallback(
    (frame: Frame) => {
      if (onUpdateFrames) {
        onUpdateFrames((frames ?? []).map((f) => (f.id === frame.id ? frame : f)));
        return;
      }
      if (!onUpdateProject || !project) return;
      onUpdateProject({
        ...project,
        frames: (project.frames ?? []).map((f) => (f.id === frame.id ? frame : f))
      });
    },
    [frames, onUpdateFrames, onUpdateProject, project]
  );

  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const [selectionOverlayElement, setSelectionOverlayElement] = useState<HTMLDivElement | null>(null);
  const [multiBatchPanel, setMultiBatchPanel] = useState<'none' | 'tag' | 'time'>('none');

  const unplaced = useBoardUnplacedNotes({
    notes,
    displayNotes,
    project,
    onUpdateProject,
    onUpdateNote,
    containerRef,
    transform,
    enabled: isUIVisible && workspaceEditMode,
    selectedNoteIds,
    setSelectedNoteId,
    setSelectedNoteIds,
    setMultiBatchPanel,
    deleteNotesWithExit: deleteBoardNotesWithExit,
    markBoardNotesEntering
  });

  const batchDraft = useBoardBatchDraft();
  const { batchTagLabel, setBatchTagLabel, batchTagColorIndex, batchTimeStartStr, setBatchTimeStartStr,
    batchTimeEndStr, setBatchTimeEndStr } = batchDraft;
  const batchActions = useBoardBatchActions({
    notes,
    project,
    onUpdateNote,
    onUpdateProject,
    workspaceEditMode,
    selectedNoteIds,
    batchTagLabel,
    setBatchTagLabel,
    batchTagColorIndex,
    batchTimeStartStr,
    batchTimeEndStr,
    setMultiBatchPanel
  });
  const [mediaRatios,setMediaRatios]=useState(()=>new Map<string,number>());
  const recordAspect=useCallback((id:string,ratio:number)=>{
    if(ratio>0 && Number.isFinite(ratio))setMediaRatios(old=>old.get(id)===ratio?old:new Map(old).set(id,ratio));
  },[]);
  const fitMedia=useCallback((note:Note)=>{
    const ratio=mediaRatios.get(note.id);
    if(!ratio || !noteRendersAsBoardSticker(note))return note;
    const {width,height}=boardNoteDimensions(note);
    const imageWidth=Math.min(width,height*ratio);
    const imageHeight=Math.min(height,width/ratio);
    return {...note,imageWidth,imageHeight,boardX:note.boardX+(width-imageWidth)/2,boardY:note.boardY+(height-imageHeight)/2};
  },[mediaRatios]);
  const selectedBoardNotes = useMemo(
    () => notes.filter((note) => selectedNoteIds.has(note.id) && isNoteBoardPlaced(note)),
    [notes, selectedNoteIds]
  );
  const selectedBoardNoteKey = useMemo(
    () => selectedBoardNotes.map((note) => note.id).sort().join('|'),
    [selectedBoardNotes]
  );
  const [isSelectionToolbarReady, setIsSelectionToolbarReady] = useState(false);

  useEffect(() => {
    if (!selectedBoardNoteKey) {
      setIsSelectionToolbarReady(false);
      return;
    }
    setIsSelectionToolbarReady(false);
    const timer = window.setTimeout(
      () => setIsSelectionToolbarReady(true),
      BOARD_SELECTION_TOOLBAR_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [selectedBoardNoteKey]);

  const presentations = new Set(selectedBoardNotes.map(boardPresentationOf));
  const applyPresentation = (boardPresentation: NonNullable<Note['boardPresentation']>) => {
    if (!selectedBoardNotes.length) return;
    const selectedIds = new Set(selectedBoardNotes.map(note => note.id));
    const boardSize: Note['boardSize'] = boardPresentation === 'detail' ? 'expanded' : 'standard';
    const nextNotes = notes.map((note) => {
      if (!selectedIds.has(note.id)) return note;
      const before = boardNoteDimensions(note);
      const resized = { ...note, boardSize, boardPresentation };
      const after = boardNoteDimensions(resized);
      return {
        ...resized,
        boardX: note.boardX + (before.width - after.width) / 2,
        boardY: note.boardY + (before.height - after.height) / 2
      };
    });
    if (onUpdateProject && project) {
      void onUpdateProject({ ...project, notes: nextNotes });
    } else {
      nextNotes.filter((note) => selectedIds.has(note.id)).forEach(onUpdateNote);
    }
  };
  const applyBoardLayerOrder = useCallback((command: BoardLayerOrderCommand) => {
    if (!selectedNoteIds.size) return;
    const nextNotes = reorderBoardNoteLayers(notes, selectedNoteIds, command);
    if (onUpdateProject && project) {
      void onUpdateProject({ ...project, notes: nextNotes });
    } else {
      nextNotes.forEach(onUpdateNote);
    }
  }, [notes, onUpdateNote, onUpdateProject, project, selectedNoteIds]);

  useEffect(() => {
    const handleLayerShortcut = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || !selectedNoteIds.size || editingNote) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], .ProseMirror')) return;
      const left = event.code === 'BracketLeft' || event.key === '[';
      const right = event.code === 'BracketRight' || event.key === ']';
      if (!left && !right) return;
      event.preventDefault();
      applyBoardLayerOrder(
        event.shiftKey
          ? (left ? 'back' : 'front')
          : (left ? 'backward' : 'forward')
      );
    };
    window.addEventListener('keydown', handleLayerShortcut);
    return () => window.removeEventListener('keydown', handleLayerShortcut);
  }, [applyBoardLayerOrder, editingNote, selectedNoteIds.size]);

  useEffect(() => {
    if (selectedNoteIds.size <= 1) {
      setMultiBatchPanel('none');
      setBatchTagLabel('');
      setBatchTimeStartStr('');
      setBatchTimeEndStr('');
      setBrowseTagFilterPanelOpen(false);
      setBrowseTimeFilterPanelOpen(false);
    }
  }, [selectedNoteIds.size]);

  const filters = useBoardBrowseFilters({
    notes, selectedNoteIds, replaceSelection, filterFrameIds
  });
  const { setBrowseTagFilterPanelOpen, setBrowseTimeFilterPanelOpen } = filters;
  const { runBatchDelete, exitMultiSelectToolbar, onLocateOnMap } =
    useBoardSelectionToolbarActions({
      selectedNoteIds,
      selectedNotes: selectedBoardNotes,
      deleteBoardNotesWithExit,
      setSelectedNoteId,
      setSelectedNoteIds,
      setMultiBatchPanel,
      setBatchTagLabel,
      setBatchTimeStartStr,
      setBatchTimeEndStr,
      setBrowseTagFilterPanelOpen,
      setBrowseTimeFilterPanelOpen,
      onSwitchToMapView
    });

  return {
    showBoardMedia, boardToolbarKind, setToolbar, showSettingsPanel, showLayerPanel, settingsButtonRef,
    boardLayerBtnRef, boardToolbarRef, boardLayerMenuTop, graphLayerGroupStandard, mergedProjectBoardLayers,
    handleBoardGraphLayersChange, handleBoardLayerStandardChange, commitProjectNotes,
    handleBoardUpdateFrame, previewImage, setPreviewImage, selectionOverlayElement,
    setSelectionOverlayElement, multiBatchPanel, setMultiBatchPanel, recordAspect, fitMedia,
    selectedBoardNotes, isSelectionToolbarReady, presentations, applyPresentation, applyBoardLayerOrder,
    runBatchDelete, exitMultiSelectToolbar, onLocateOnMap, filters, batchDraft, batchActions, unplaced
  };
}

export type BoardEditing = ReturnType<typeof useBoardEditing>;
