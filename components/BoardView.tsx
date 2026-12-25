import {noteHasBoardMedia, boardPresentationOf} from '../utils/persistence/mediaDisplay';
import { usePointClipboard } from './hooks/usePointClipboard';
import { CopySelection } from './note-editor/PointShare';
import React, { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { Note, Frame, type Project } from '../types';
import { useProjectLayers } from './layer/useProjectLayers';
import {
  isNoteVisibleInUnifiedLayer
} from '../utils/layer/unifiedNoteLayer';
import { ProjectNotesLayerPanel } from './layer/ProjectNotesLayerPanel';
import { noteEditorSlot } from './note-editor/noteEditorSlot';
import { boardEditorInitialNote, saveBoardDraft } from './board/boardEditorNote';
import { Check, Minus, Settings } from 'lucide-react';
import { parseNoteContent } from '../utils';
import { DEFAULT_THEME_COLOR, TAG_COLORS } from '../constants';
import { mapChromeContentStyle, mapChromeSurfaceStyle } from '../utils/map/mapChromeStyle';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { ChromeNoteSlot } from './ui/ChromeNoteSlot';
import { DeleteConfirmDialog } from './ui/DeleteConfirmDialog';
import { SaveBeforeCloseDialog } from './ui/SaveBeforeCloseDialog';
import { useNoteEditorHost } from './hooks/useNoteEditorHost';
import { WorkspaceWindowLinkOverlay } from './ui/WorkspaceWindowLinkOverlay';
import { useCompactViewport } from '../utils/ui/useCompactViewport';
import { parseHexToRgb } from '../utils/theme/themeChrome';

import { useNotesWithResolvedMedia } from '../utils/persistence/useNotesWithResolvedMedia';
import { noteRendersAsBoardSticker } from '../utils/persistence/mediaDisplay';
import { useBoardNoteDrag } from './hooks/useBoardNoteDrag';
import { useBoardNoteInteraction } from './hooks/useBoardNoteInteraction';
import { useBoardInteractionMachine } from './hooks/useBoardInteractionMachine';
import { useBoardPointerCapture } from './hooks/useBoardPointerCapture';
import {
  boardNoteDimensions,
} from '../utils/board/boardPlacement';

import { reorderBoardNoteLayers, type BoardLayerOrderCommand } from '../utils/board/boardLayerOrder';
import { TagAddPanel } from './ui/TagAddPanel';
import { SettingsPanel } from './SettingsPanel';
import { useCsvImport } from '@/components/hooks/useCsvImport';
import { BoardImageLightbox } from './board/BoardImageLightbox';
import { BoardCanvasFeedback } from './board/BoardCanvasFeedback';
import { BoardCanvasShell } from './board/BoardCanvasShell';
import { BoardNoteLayer } from './board/BoardNoteLayer';
import { BoardScene } from './board/BoardScene';
import { BoardTopChrome } from './board/BoardTopChrome';
import { BoardFrameBodies } from './board/BoardFrameBodies';
import { BoardSelectionOverlay } from './board/BoardSelectionOverlay';
import { useBoardNoteMotion } from './board/useBoardNoteMotion';
import { useBoardImportController } from './board/useBoardImportController';
import { useBoardUnplacedNotes } from './board/useBoardUnplacedNotes';
import { UnplacedNotesSidebar } from './map/overlays/MapUnplacedNotesPanel';
import { BoardBrowseTagFilterPanel } from './board/BoardBrowseTagFilterPanel';
import { BoardBrowseTimeFilterPanel } from './board/BoardBrowseTimeFilterPanel';
import { BoardBatchTimePanel } from './board/BoardBatchTimePanel';
import { BoardMultiSelectToolbar } from './board/BoardMultiSelectToolbar';
import { BoardTopRightEditToggle } from './board/BoardTopRightEditToggle';
import { BoardTopCenterEditToolbar } from './board/BoardTopCenterEditToolbar';
import { useBoardViewport } from './board/useBoardViewport';
import { useBoardCanvasTools } from './board/useBoardCanvasTools';
import { useBoardGesturePreviews } from './board/useBoardGesturePreviews';
import { useBoardGestureLifecycle } from './board/useBoardGestureLifecycle';
import { useBoardResizeHandles } from './board/useBoardResizeHandles';

import { resolveBoardSelectionBounds } from '../utils/board/boardSelectionBounds';
import { syncNotesToContainingFrames } from '../utils/frame/boardFrameMembership';
import { useBoardBatchActions, useBoardBatchDraft } from './board/useBoardBatchActions';
import { useBoardFrameGroupShortcut } from './board/useBoardFrameGroupShortcut';
import { useBoardSelectionToolbarActions } from './board/useBoardSelectionToolbarActions';
import { useBoardCanvasNavigation } from './board/useBoardCanvasNavigation';
import { createBoardPointerDownHandler } from './board/createBoardPointerDownHandler';
import { createBoardPointerMoveHandler } from './board/createBoardPointerMoveHandler';
import { createBoardPointerUpHandler } from './board/createBoardPointerUpHandler';
import { resolveBoardFrameLayout } from '../utils/board/boardFrameLayout';
import { resolveBoardFrameTitleTint } from '../utils/board/boardFrameTitleStyle';
import type { BoardMediaMode } from '../utils/board/boardMediaPresentation';
import { ChromeIconButton } from './ui/ChromeIconButton';
import { LayerToolbarIcon } from './ui/LayerToolbarIcon';
import { WORKSPACE_TRANSIENT_DISMISS_EVENT } from '../utils/ui/workspaceTransientDismiss';

import { ChromeToolbarSlot, CHROME_TOOLBAR_WINDOW_CLASS } from './ui/ChromeToolbarSlot';
import { useChromeMenuTop } from '../utils/ui/chromeMenuPosition';
import { useBoardNoteCreation } from './board/useBoardNoteCreation';
import { useNoteSelection } from './hooks/useNoteSelection';
import {
  clientPoint,
  clientToBoardPoint
} from '../utils/board/boardCoordinates';
import {
  isNoteBoardPlaced,
} from '../utils/note/notePlacement';
import { useBoardBrowseFilters } from './board/useBoardBrowseFilters';

/** 与选中便签的最长视觉过渡（rotate）一致，避免工具栏抢在对象落稳前出现。 */
const BOARD_SELECTION_TOOLBAR_DELAY_MS = 220;

/** Frame 叠在玻璃底上的主题色/分组色（hex → rgba） */
function frameTintFromHex(hex: string, alpha: number): string {
  const rgb = parseHexToRgb(hex);
  if (rgb) return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
  return `rgba(156, 163, 175, ${alpha})`;
}

interface BoardViewProps {
  notes: Note[];
  onUpdateNote: (note: Note) => void | Promise<void>;
  onToggleEditor: (isOpen: boolean) => void;
  onAddNote?: (note: Note) => void | Promise<void>;
  onDeleteNote?: (noteId: string) => void;
  onDeleteNotesBatch?: (noteIds: string[]) => void;
  workspaceEditMode: boolean;
  onWorkspaceEditModeChange: (isEdit: boolean) => void;
  frames?: Frame[];
  onUpdateFrames?: (frames: Frame[]) => void;
  project?: Project;
  onUpdateProject?: (
    projectOrId: Project | string,
    updates?: Partial<Project>
  ) => void | Promise<void>;
  onSwitchToMapView?: (coords?: { lat: number; lng: number }) => void;
  navigateToCoords?: { x: number; y: number } | null;
  projectId?: string;
  onNavigateComplete?: () => void;
  onTransformChange?: (x: number, y: number, scale: number) => void;
  themeColor?: string;
  panelChromeStyle?: React.CSSProperties;
  /** 与 MapView 浮层按钮悬停一致，由 `mapChromeHoverBackground(opacity)` 传入 */
  chromeHoverBackground?: string;
  isUIVisible?: boolean;
  /** 与 MapView 相同的设置面板（界面外观、地图样式等） */
  onThemeColorChange?: (color: string) => void;
  uiDarkMode?: boolean;
  onUiDarkModeChange?: (dark: boolean) => void;
  mapUiChromeOpacity?: number;
  onMapUiChromeOpacityChange?: (opacity: number) => void;
  mapUiChromeOpacityBottom?: number;
  onMapUiChromeOpacityBottomChange?: (opacity: number) => void;
  mapUiChromeBlurPx?: number;
  onMapUiChromeBlurPxChange?: (blurPx: number) => void;
  mapStyleId?: string;
  onMapStyleChange?: (styleId: string) => void;
}

const BoardViewComponent: React.FC<BoardViewProps> = ({
  notes,
  onUpdateNote,
  onToggleEditor,
  onAddNote,
  onDeleteNote,
  onDeleteNotesBatch,
  workspaceEditMode,
  onWorkspaceEditModeChange,
  frames = [],
  onUpdateFrames,
  project,
  onUpdateProject,
  onSwitchToMapView,
  navigateToCoords,
  projectId,
  onNavigateComplete,
  onTransformChange,
  themeColor = DEFAULT_THEME_COLOR,
  panelChromeStyle,
  chromeHoverBackground,
  isUIVisible = true,
  onThemeColorChange,
  uiDarkMode,
  onUiDarkModeChange,
  mapUiChromeOpacity = 0.6,
  onMapUiChromeOpacityChange,
  mapUiChromeOpacityBottom = 0.4,
  onMapUiChromeOpacityBottomChange,
  mapUiChromeBlurPx = 4,
  onMapUiChromeBlurPxChange,
  mapStyleId = 'carto-light-nolabels',
  onMapStyleChange,
}) => {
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
  const { interactionRef, interactionState, interactionKind, beginDraggingFrame, resetInteraction } = machine;
  const capture = useBoardPointerCapture(containerRef);
  const isPanning = interactionKind === 'panning';
  const isBoxSelectGestureActive = interactionKind === 'box-selecting';
  const draggingFrameId = interactionState.kind === 'dragging-frame' ? interactionState.id : null;
  const resizingFrame = interactionState.kind === 'resizing-frame' ? interactionState : null;
  const resizingImage = interactionState.kind === 'resizing-image' ? interactionState : null;

  const selection = useNoteSelection();
  const {
    selectedNoteId, selectedNoteIds, setSelectedNoteId, setSelectedNoteIds,
    selectOnly, clearSelection, replaceSelection, filterSelection
  } = selection;
  const [pendingKeyboardDeleteIds, setPendingKeyboardDeleteIds] = useState<string[] | null>(null);
  const {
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
  } = useBoardNoteMotion({
    notes,
    displayNotes,
    onAddNote,
    onDeleteNote,
    onDeleteNotesBatch,
    onToggleEditor,
    filterSelection,
    onBeforeEditorOpen: () => {
      setMultiBatchPanel('none');
      setBrowseTagFilterPanelOpen(false);
      setBrowseTimeFilterPanelOpen(false);
    }
  });
  const editorOpen = !!editingNote && !isIntroPending;
  const editorHost = useNoteEditorHost(editorOpen, editingNote?.id, closeEditor);

  const viewport = useBoardViewport({
    containerRef, notes, workspaceEditMode, projectId, navigateToCoords, onNavigateComplete
  });
  const {
    transform, setTransform, transformRef, panBoardToNoteCenter, isZooming, setIsZooming,
    isZoomingRef, dragRectRef, skipNextEditModeZoomRef, stopAnimations
  } = viewport;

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
  const { localDraggingFramePos, localResizingFrameSize, localResizingImageSize, selectionScalePreview } = previews;
  const tools = useBoardCanvasTools({
    workspaceEditMode, onWorkspaceEditModeChange, clearSelection, resetInteraction, isZooming,
    clearLocalPreviews: previews.clearLocalPreviews
  });
  const {
    isSelectingNotePosition, setIsSelectingNotePosition, notePositionPreview, setNotePositionPreview,
    isShiftPressed, setIsShiftPressed, isBoxSelecting, boxSelectStart, boxSelectEnd,
    isDrawingFrame, drawingFrameStart, drawingFrameEnd, selectedFrameId, setSelectedFrameId, filterFrameIds, setFilterFrameIds,
    editingFrameId, setEditingFrameId, editingFrameTitle, setEditingFrameTitle,
    enterBoardEditMode, exitBoardEditMode, toggleSelectNotePosition, enableDrawFrame, toggleBoxSelect, handleBoardDoubleClick
  } = tools;
  const creation = useBoardNoteCreation({
    introNote, beginNewBoardNoteIntro, openNewBoardNoteEditorAfterIntro, cancelPendingNoteIntro,
    finishInlineIntro, setIsSelectingNotePosition, onAddNote
  });
  const {
    createNoteAtPosition, inlineTitleEdit, isEditingInlineTitle, updateInlineTitle, commitInlineTitle, cancelInlineTitle,
    boardLongPressStartRef, boardLongPressTriggeredRef, scheduleBoardLongPress, clearBoardLongPress, commitBoardLongPressPreview
  } = creation;
  
  const [showBoardMedia, setShowBoardMedia] = useState(true);
  const [boardMediaMode, setBoardMediaMode] = useState<BoardMediaMode>('background');
  const [showLayerPanel, setShowLayerPanel] = useState(false);
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const boardLayerBtnRef = useRef<HTMLDivElement>(null);
  const boardToolbarRef = useRef<HTMLDivElement>(null);
  const boardToolbarKind = showSettingsPanel ? 'settings' : showLayerPanel ? 'layer' : null;
  const boardLayerMenuTop = useChromeMenuTop(boardToolbarKind != null, boardToolbarRef, 8);

  /** 设置窗与编辑器叠在一起会挡操作；筛选窗保留，以便记录行连到右侧编辑器。 */
  useEffect(() => {
    if (!editingNote || isIntroPending) return;
    setShowSettingsPanel(false);
  }, [editingNote, isIntroPending]);

  useEffect(() => {
    if (showBoardMedia) return;
    const visibleIds = new Set(
      notes.filter((note) => !noteRendersAsBoardSticker(note)).map((note) => note.id)
    );
    filterSelection(id => visibleIds.has(id));
  }, [notes, showBoardMedia, filterSelection]);

  const projectFull = project as Project | undefined;
  usePointClipboard(projectFull, onUpdateProject, !!editingNote, selectedNoteIds, undefined, () => ({
    x: ((containerRef.current?.clientWidth ?? innerWidth) / 2 - transform.x) / transform.scale,
    y: ((containerRef.current?.clientHeight ?? innerHeight) / 2 - transform.y) / transform.scale
  }));
  const updateLayerSettings = useCallback((patch: Partial<Project>) => {
    if (projectFull) void onUpdateProject?.({ ...projectFull, ...patch });
  }, [onUpdateProject, projectFull]);
  const {
    standard: graphLayerGroupStandard, layers: mergedProjectBoardLayers,
    changeLayers: handleBoardGraphLayersChange,
    changeStandard: handleBoardLayerStandardChange
  } = useProjectLayers(notes, projectFull, updateLayerSettings);

  const handleBoardBatchNotes = useCallback(
      async (nextNotes: Note[]) => {
      if (!onUpdateProject || !projectFull) return;
      await onUpdateProject({ ...projectFull, notes: nextNotes });
    },
    [onUpdateProject, projectFull]
  );

  const handleBoardUpdateFrame = useCallback(
    (frame: Frame) => {
      if (onUpdateFrames) {
        onUpdateFrames((frames ?? []).map((f) => (f.id === frame.id ? frame : f)));
        return;
      }
      if (!onUpdateProject || !projectFull) return;
      onUpdateProject({
        ...projectFull,
        frames: (projectFull.frames ?? []).map((f) => (f.id === frame.id ? frame : f))
      });
    },
    [frames, onUpdateFrames, onUpdateProject, projectFull]
  );

  const [previewImage, setPreviewImage] = useState<string | null>(null);
  
  const [selectionOverlayElement, setSelectionOverlayElement] = useState<HTMLDivElement | null>(null);
  const [multiBatchPanel, setMultiBatchPanel] = useState<'none' | 'tag' | 'time'>('none');

  const {
    panelRef: unplacedBoardSidebarRef,
    isDropTarget: isUnplacedBoardSidebarDropTarget,
    leavingNoteIds: leavingBoardNoteIds,
    unplacedNotes: unplacedBoardNotes,
    deleteUnplacedNotes: deleteUnplacedBoardNotes,
    onDragPointerMove: handleBoardNoteDragPointerMove,
    onDropToPanel: handleBoardNoteDropToSidebar
  } = useBoardUnplacedNotes({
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

  const {
    batchTagLabel, setBatchTagLabel, batchTagColorIndex, setBatchTagColorIndex,
    batchTimeStartStr, setBatchTimeStartStr, batchTimeEndStr, setBatchTimeEndStr
  } = useBoardBatchDraft();
  const {
    canGroup,
    canUngroup,
    applyBatchTags,
    dismissBatchTagPanel,
    applyBatchTime,
    runGroupSelected,
    runUngroupSelected
  } = useBoardBatchActions({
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
    const handleDeleteShortcut = (event: KeyboardEvent) => {
      if (
        (event.key !== 'Delete' && event.key !== 'Backspace') ||
        !selectedNoteIds.size ||
        editingNote ||
        isEditingInlineTitle()
      ) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], .ProseMirror, [data-chrome-window-nested]')) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingKeyboardDeleteIds(Array.from(selectedNoteIds));
    };
    window.addEventListener('keydown', handleDeleteShortcut);
    return () => window.removeEventListener('keydown', handleDeleteShortcut);
  }, [editingNote, selectedNoteIds, isEditingInlineTitle]);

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

  const {
    boardFilterTagLabels, setBoardFilterTagLabels, boardFilterIncludeUntagged,
    setBoardFilterIncludeUntagged, browseTagFilterPanelOpen, setBrowseTagFilterPanelOpen,
    browseTagFilterPendingDefault, setBrowseTagFilterPendingDefault,
    browseTagFilterPendingLabels, setBrowseTagFilterPendingLabels,
    browseTagFilterPendingUntagged, setBrowseTagFilterPendingUntagged,
    boardBrowseTagFilterButtonRef, browseTimeFilterPanelOpen, setBrowseTimeFilterPanelOpen,
    browseTimeFilterPendingMin, setBrowseTimeFilterPendingMin, browseTimeFilterPendingMax,
    setBrowseTimeFilterPendingMax, browseTimeFilterSliderMinBound,
    browseTimeFilterSliderMaxBound, boardBrowseTimeFilterButtonRef, boardFilterTimeRange,
    setBoardFilterTimeRange, browseTagLabelsInSelection, browseSelectionHasUntagged,
    browseTimeSelectionHasTimedNotes, browseTagFilterCanApply, applyBrowseTagFilterFromPanel,
    applyBrowseTimeFilterFromPanel,
    notePassesBoardVisibilityFilters, toggleTagFilter, toggleTimeFilter
  } = useBoardBrowseFilters({
    notes, selectedNoteIds, replaceSelection, filterFrameIds
  });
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

  const frameTitleInputRef = useRef<HTMLInputElement | null>(null);
  const frameTitleSaveButtonRef = useRef<HTMLButtonElement | null>(null);
  
  const dataImportInputRef = useRef<HTMLInputElement>(null);
  const boardImport = useBoardImportController({
    notes,
    transform,
    containerRef,
    editingNote,
    setEditingNote,
    onUpdateNote,
    onAddNote: addBoardNoteWithEnter,
    onCsvImport: handleCsvDataImport
  });

  useEffect(() => {
    const dismiss = () => {
      setShowLayerPanel(false);
      setShowSettingsPanel(false);
      setBrowseTagFilterPanelOpen(false);
      setBrowseTimeFilterPanelOpen(false);
    };
    window.addEventListener(WORKSPACE_TRANSIENT_DISMISS_EVENT, dismiss);
    return () => window.removeEventListener(WORKSPACE_TRANSIENT_DISMISS_EVENT, dismiss);
  }, []);
  
  const commitProjectNotes = useCallback(
    (nextNotes: Note[]) => {
      if (!project || !onUpdateProject) return;
      void onUpdateProject({ ...project, notes: nextNotes });
    },
    [project, onUpdateProject]
  );

  const cacheDragRect = useCallback(() => {
    dragRectRef.current = containerRef.current?.getBoundingClientRect() || null;
  }, []);

  const enterEditFromTouchLongPress = useCallback(
    (note: Note) => {
      skipNextEditModeZoomRef.current = true;
      selectOnly(note.id);
      setSelectedFrameId(null);
      onWorkspaceEditModeChange(true);
    },
    [onWorkspaceEditModeChange, selectOnly]
  );

  const {
    draggingNoteId,
    dragOffset,
    isMultiSelectDragging,
    multiSelectDragOffset,
    handleNotePointerDown,
    handleNotePointerMove,
    handleNotePointerUp,
    handleNotePointerCancel,
    cancelBrowseLongPress,
    consumeSuppressedNoteClick,
    clearNotePressTracking
  } = useBoardNoteDrag({
    workspaceEditMode,
    isZoomingRef,
    transformScale: transform.scale,
    notes,
    frames,
    selectedNoteIds,
    isSelectingNotePosition,
    isShiftPressed,
    setIsSelectingNotePosition,
    onUpdateNote,
    commitProjectNotes,
    stopAnimations,
    cacheDragRect,
    onBrowseOpenEditor: openBoardNoteEditor,
    onBrowseLongPressStartEdit: enterEditFromTouchLongPress,
    onBeginSingleNoteDrag: (noteId) => {
      selectOnly(noteId);
      setSelectedFrameId(null);
    },
    onNoteDragPointerMove: handleBoardNoteDragPointerMove,
    onDropNoteToExternalTarget: handleBoardNoteDropToSidebar
  });

  const { handleNoteClick, handleNoteDoubleClick, clearDeferredClick } = useBoardNoteInteraction({
    workspaceEditMode,
    isZoomingRef,
    isShiftPressed,
    notes,
    selection,
    setSelectedFrameId,
    onOpenNoteEditor: openBoardNoteEditor
  });


  const browseFilterLayoutRevision = useMemo(
    () =>
      JSON.stringify({
        edit: workspaceEditMode,
        ids: [...selectedNoteIds].sort(),
        tx: transform.x,
        ty: transform.y,
        ts: transform.scale,
        mdrag: isMultiSelectDragging,
        mdx: multiSelectDragOffset.x,
        mdy: multiSelectDragOffset.y
      }),
    [
      workspaceEditMode,
      selectedNoteIds,
      transform.x,
      transform.y,
      transform.scale,
      isMultiSelectDragging,
      multiSelectDragOffset.x,
      multiSelectDragOffset.y
    ]
  );

  useBoardFrameGroupShortcut({
    notes,
    project,
    onUpdateProject,
    selectedNoteIds,
    setSelectedNoteIds
  });

  useEffect(() => {
    // 退出编辑模式时清除选中和长按状态
    if (!workspaceEditMode) {
      setSelectedFrameId(null); // 清除frame选中状态
      setSelectedNoteIds(new Set()); // Clear multi-select
      setIsShiftPressed(false);
      cancelBrowseLongPress();
      clearNotePressTracking();
      clearDeferredClick();
    }
  }, [workspaceEditMode, cancelBrowseLongPress, clearNotePressTracking, clearDeferredClick]);

  // 更新所有 Note 的分组信息（一便签只属于一个 frame：重叠时取第一个）
  const updateNoteGroups = () => {
    const { notes: updatedNotes, changed } = syncNotesToContainingFrames(notes, frames);
    if (changed && project) {
      console.log('Batch updating note groups');
      onUpdateProject({
        ...project,
        notes: updatedNotes
      });
    }
  };

  // 当Frame变化时更新分组
  useEffect(() => {
    // 只有在非拖拽/调整大小时才自动更新分组，避免冲突
    if (!draggingFrameId && !resizingFrame && !draggingNoteId && !isMultiSelectDragging) {
      updateNoteGroups();
    }
  }, [frames, draggingFrameId, resizingFrame, draggingNoteId, isMultiSelectDragging]);

  const boardObjectContainsPosition = useCallback(
    (boardX: number, boardY: number) => {
      const fallsInside = (x: number, y: number, width: number, height: number) =>
        boardX >= x && boardX <= x + width && boardY >= y && boardY <= y + height;

      return (
        notes.some((note) => {
          const { width, height } = boardNoteDimensions(note);
          return fallsInside(note.boardX, note.boardY, width, height);
        }) || frames.some((frame) => fallsInside(frame.x, frame.y, frame.width, frame.height))
      );
    },
    [frames, notes]
  );

  const startBoardLongPress = useCallback(
    (e: React.PointerEvent) => {
      if (
        e.button !== 0 ||
        isSelectingNotePosition ||
        isDrawingFrame ||
        isBoxSelecting ||
        isZooming ||
        resizingFrame ||
        resizingImage ||
        draggingFrameId
      ) {
        return;
      }
      const target = e.target as HTMLElement;
      if (target.closest('[data-is-note], button, input, select, textarea, a')) return;
      if (target !== e.currentTarget && target.closest('.pointer-events-auto')) return;
      const rect = dragRectRef.current || containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const { x: boardX, y: boardY } = clientToBoardPoint(
        clientPoint(e.clientX, e.clientY),
        rect,
        transform
      );
      if (boardObjectContainsPosition(boardX, boardY)) return;

      scheduleBoardLongPress(
        { clientX: e.clientX, clientY: e.clientY, boardX, boardY },
        boardObjectContainsPosition, resetInteraction
      );
    },
    [
      boardObjectContainsPosition,
      scheduleBoardLongPress,
      draggingFrameId,
      isBoxSelecting,
      isDrawingFrame,
      isSelectingNotePosition,
      isZooming,
      resizingFrame,
      resizingImage,
      resetInteraction,
      transform.scale,
      transform.x,
      transform.y
    ]
  );

  useBoardCanvasNavigation({
    containerRef,
    transformRef,
    setTransform,
    isZoomingRef,
    setIsZooming,
    interactionRef,
    resetInteraction,
    releaseAllPointers: capture.releaseAllPointers,
    cancelBrowseLongPress,
    onTransformChange
  });

  // 三个处理器读取同一帧的画布状态。每个处理器通过自己的参数类型限定依赖。
  const pointerContext = {
    ...machine, ...capture, ...tools, ...previews,
    containerRef, dragRectRef, transform, transformRef, setTransform, stopAnimations, workspaceEditMode,
    notes, frames, selectedNoteId, selectedNoteIds, setSelectedNoteId, setSelectedNoteIds,
    isZoomingRef, isZooming, isMultiSelectDragging, draggingNoteId, isResizingImage: Boolean(resizingImage),
    longPressStartRef: boardLongPressStartRef, clearLongPress: clearBoardLongPress,
    startBoardLongPress, cancelBrowseLongPress, onBlankPointerDown: commitInlineTitle,
    boardLongPressTriggeredRef, clearBoardLongPress, commitBoardLongPressPreview, createNoteAtPosition,
    applyProjectNotes: commitProjectNotes, onUpdateFrames, onUpdateNote, onTransformChange,
    boardFilterTagLabels, boardFilterIncludeUntagged, boardFilterTimeRange,
    setBoardFilterTagLabels, setBoardFilterIncludeUntagged, setBoardFilterTimeRange
  };
  const handleBoardPointerMoveController = createBoardPointerMoveHandler(pointerContext);
  const handleBoardPointerDownController = createBoardPointerDownHandler(pointerContext);
  const handleBoardPointerUpController = createBoardPointerUpHandler(pointerContext);

  const {
    cancelTransientBoardInteraction, handleBoxSelectPointerUpCapture,
    handleBoxSelectPointerCancelCapture, handleBoxSelectLostPointerCapture
  } = useBoardGestureLifecycle({
    machine, capture, creation, dragRectRef, handleBoardPointerUpController,
    clearGestureBounds: tools.clearGestureBounds, cancelPreviews: previews.cancelPreviews
  });
  const { handleFrameSelect, handleFrameDragStart, handleFrameResizeStart, handleSelectionChromeHandleStart } =
    useBoardResizeHandles({
      machine, viewport, previews, containerRef, notes: notes.map(fitMedia), workspaceEditMode, selectedNoteIds,
      setSelectedNoteId, setSelectedFrameId, capturePointer: capture.capturePointer
    });

  return (
    <div
        id="board-view-container"
        className={`w-full h-full relative overflow-hidden`}
        style={{
            boxShadow: workspaceEditMode 
                ? `inset 0 0 0 8px ${themeColor}, inset 0 0 0 12px ${themeColor}4D, inset 0 0 80px ${themeColor}26` 
                : 'none'
        }}
    >
      <BoardCanvasShell
        containerRef={containerRef}
        isDark={chromeAppearance === 'dark'}
        isPanning={isPanning}
        imageFileInputRef={boardImport.imageFileInputRef}
        onImageInputChange={boardImport.handleImageInputChange}
        onPointerDown={handleBoardPointerDownController}
        onPointerMove={handleBoardPointerMoveController}
        onPointerLeave={() => {
          clearBoardLongPress();
          if (isSelectingNotePosition) setNotePositionPreview(null);
        }}
        onDragEnter={boardImport.handleDragEnter}
        onDragOver={boardImport.handleDragOver}
        onDrop={boardImport.handleDrop}
        onPointerUpCapture={handleBoxSelectPointerUpCapture}
        onPointerUp={handleBoardPointerUpController}
        onPointerCancelCapture={handleBoxSelectPointerCancelCapture}
        onPointerCancel={(event) => cancelTransientBoardInteraction(event.pointerId)}
        onLostPointerCapture={handleBoxSelectLostPointerCapture}
        onDoubleClick={handleBoardDoubleClick}
      >
        <BoardScene transform={transform}>
          <BoardCanvasFeedback
            themeColor={themeColor}
            frameChromeStyle={frameChromeStyle}
            isSelectingNotePosition={isSelectingNotePosition}
            notePositionPreview={notePositionPreview}
            isBoxSelectGestureActive={isBoxSelectGestureActive}
            boxSelectStart={boxSelectStart}
            boxSelectEnd={boxSelectEnd}
            isDrawingFrame={isDrawingFrame}
            drawingFrameStart={drawingFrameStart}
            drawingFrameEnd={drawingFrameEnd}
          />
          
          <BoardFrameBodies
            frames={frames}
            visible
            filterFrameIds={filterFrameIds}
            selectedFrameId={selectedFrameId}
            draggingFrameId={draggingFrameId}
            draggingPreview={localDraggingFramePos}
            resizingFrameId={resizingFrame?.id}
            resizingPreview={localResizingFrameSize}
            workspaceEditMode={workspaceEditMode}
            canvasScale={transform.scale}
            themeColor={themeColor}
            chromeStyle={frameChromeStyle}
            frameTint={frameTintFromHex}
            onSelect={handleFrameSelect}
            onDragStart={handleFrameDragStart}
            onResizeStart={handleFrameResizeStart}
          />
          
          {/* Frame Titles Layer - Above Notes - 标题始终显示以便多选 */}
          {frames.map((frame) => {
            const display = resolveBoardFrameLayout(frame, {
              draggingFrameId,
              draggingPreview: localDraggingFramePos,
              resizingFrameId: resizingFrame?.id,
              resizingPreview: localResizingFrameSize
            });

            const frameTitleTint = resolveBoardFrameTitleTint({
              frameId: frame.id,
              filterFrameIds,
              selectedFrameId,
              themeColor,
              frameTint: frameTintFromHex
            });

            return (
            <React.Fragment key={frame.id}>
              <div
                key={`title-${frame.id}`}
                data-board-export-frame=""
                className={`absolute -top-8 left-0 rounded-lg shadow-md flex flex-col pointer-events-auto overflow-hidden border ${
                  ch ? 'border-gray-200/70' : 'border-white/45'
                }`}
                style={{
                  left: `${display.x}px`,
                  top: `${display.y - 32}px`,
                  zIndex: selectedFrameId === frame.id ? 1500 : 201,
                  cursor: draggingFrameId === frame.id ? 'grabbing' : 'grab',
                  transform: `scale(${1 / transform.scale})`,
                  transformOrigin: 'top left',
                  wordBreak: 'keep-all',
                  opacity: filterFrameIds.size > 0 && !filterFrameIds.has(frame.id) ? 0.3 : 1,
                }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setEditingFrameId(frame.id);
                setEditingFrameTitle(frame.title);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (isZooming) return;
                if (workspaceEditMode) {
                  setSelectedFrameId(frame.id);
                  setSelectedNoteId(null);
                } else {
                  // 非编辑模式下，点击frame标题进行过滤（支持shift多选）
                  const newFilterFrameIds = new Set(filterFrameIds);
                  if (isShiftPressed) {
                    // Shift+点击：切换该frame的选中状态
                    if (newFilterFrameIds.has(frame.id)) {
                      newFilterFrameIds.delete(frame.id);
                    } else {
                      newFilterFrameIds.add(frame.id);
                    }
                  } else {
                    // 普通点击：如果已选中则取消，否则只选中这一个
                    if (newFilterFrameIds.has(frame.id)) {
                      // 如果已选中，则取消选中
                      newFilterFrameIds.delete(frame.id);
                    } else {
                      // 如果未选中，则只选中这一个
                      newFilterFrameIds.clear();
                      newFilterFrameIds.add(frame.id);
                    }
                  }
                  setFilterFrameIds(newFilterFrameIds);
                }
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                stopAnimations();
                if (!workspaceEditMode || editingFrameId === frame.id || isZooming) return;
                const rect = dragRectRef.current || containerRef.current?.getBoundingClientRect();
                if (!rect) return;
                dragRectRef.current = rect;
                const boardPoint = clientToBoardPoint(
                  clientPoint(e.clientX, e.clientY),
                  rect,
                  transform
                );
                beginDraggingFrame(e.pointerId, frame.id, {
                  x: boardPoint.x - frame.x,
                  y: boardPoint.y - frame.y
                });
                setSelectedFrameId(frame.id);
                setSelectedNoteId(null);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
            >
                <div className="absolute inset-0 pointer-events-none" style={frameChromeStyle} />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ backgroundColor: frameTitleTint }}
                />
                <div className="relative z-10 flex items-center gap-2 px-3 py-1 text-theme-chrome-fg text-sm font-bold whitespace-nowrap">
              {editingFrameId === frame.id ? (
                <>
                  <input
                    ref={(input) => {
                      frameTitleInputRef.current = input;
                      // Auto focus when editing starts
                      if (input && editingFrameId === frame.id) {
                        setTimeout(() => input.focus(), 0);
                      }
                    }}
                    value={editingFrameTitle}
                    onChange={(e) => setEditingFrameTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        // Save title
                        const saveTitle = () => {
                          onUpdateFrames?.(frames.map(f => 
                            f.id === frame.id ? { ...f, title: editingFrameTitle || 'Frame' } : f
                          ));
                          setEditingFrameId(null);
                        };
                        saveTitle();
                      } else if (e.key === 'Escape') {
                        // Cancel editing, restore original title
                        setEditingFrameTitle(frame.title);
                        setEditingFrameId(null);
                      }
                    }}
                    onBlur={(e) => {
                      // Save title when clicking outside, but not when clicking the save button
                      const relatedTarget = e.relatedTarget as HTMLElement;
                      if (!relatedTarget || !frameTitleSaveButtonRef.current?.contains(relatedTarget)) {
                        // Use setTimeout to allow button click to process first
                        setTimeout(() => {
                          if (editingFrameId === frame.id) {
                            onUpdateFrames?.(frames.map(f => 
                              f.id === frame.id ? { ...f, title: editingFrameTitle || 'Frame' } : f
                            ));
                            setEditingFrameId(null);
                          }
                        }, 200);
                      }
                    }}
                    className="bg-transparent text-theme-chrome-fg px-2 py-0.5 rounded outline-none text-sm"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                  />
                  <button
                    ref={(button) => {
                      frameTitleSaveButtonRef.current = button;
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => {
                      e.preventDefault(); // Prevent input blur
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      // Save title
                      onUpdateFrames?.(frames.map(f => 
                        f.id === frame.id ? { ...f, title: editingFrameTitle || 'Frame' } : f
                      ));
                      setEditingFrameId(null);
                    }}
                    className="hover:bg-green-600 rounded p-0.5 transition-colors"
                  >
                    <Check size={14} />
                  </button>
                </>
              ) : (
                <span className="whitespace-nowrap" style={{ wordBreak: 'keep-all' }}>{frame.title}</span>
              )}
              {workspaceEditMode && selectedFrameId === frame.id && editingFrameId !== frame.id && (
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (isZooming) return;
                    console.log('Deleting frame:', frame.id);
                    const newFrames = frames.filter(f => f.id !== frame.id);
                    onUpdateFrames?.(newFrames);
                    setSelectedFrameId(null);
                  }}
                  className="hover:bg-red-600 rounded p-0.5 transition-colors"
                >
                  <Minus size={14} />
                </button>
              )}
                </div>
            </div>
            </React.Fragment>
          )          })}

          <BoardNoteLayer onMediaAspect={recordAspect} fitMedia={fitMedia}
            notes={boardDisplayNotes}
            frames={frames}
            leavingNoteIds={leavingBoardNoteIds}
            isNoteVisible={(note) =>
              notePassesBoardVisibilityFilters(note) &&
              isNoteVisibleInUnifiedLayer(note, mergedProjectBoardLayers, graphLayerGroupStandard)
            }
            showMedia={showBoardMedia}
            mediaMode={boardMediaMode}
            workspaceEditMode={workspaceEditMode}
            standardSizeScale={project?.standardSizeScale || 1}
            selectedNoteId={selectedNoteId}
            selectedNoteIds={selectedNoteIds}
            draggingNoteId={draggingNoteId}
            dragOffset={dragOffset}
            isMultiSelectDragging={isMultiSelectDragging}
            multiSelectDragOffset={multiSelectDragOffset}
            imageResizePreview={localResizingImageSize}
            selectionScalePreview={selectionScalePreview}
            introNoteId={introNote?.id ?? null}
            introNoteMotion={introNoteMotion}
            enteringNoteIds={enteringNoteIds}
            deletingNoteIds={deletingNoteIds}
            inlineEditingNoteId={inlineTitleEdit?.noteId}
            inlineTitleDraft={inlineTitleEdit?.value}
            onInlineTitleChange={updateInlineTitle}
            onInlineTitleCommit={commitInlineTitle}
            onInlineTitleCancel={cancelInlineTitle}
            onPointerDown={handleNotePointerDown}
            onPointerMove={handleNotePointerMove}
            onPointerUp={handleNotePointerUp}
            onPointerCancel={handleNotePointerCancel}
            consumeSuppressedClick={consumeSuppressedNoteClick}
            onClick={handleNoteClick}
            onDoubleClick={handleNoteDoubleClick}
          />
          {/* 选中包围盒：单选与多选同一套虚线描边 + 工具栏（编辑 / 浏览 Shift 共用） */}
          {selectedNoteIds.size >= 1 && (() => {
            // 被移进待定箱的记录即使父级项目更新尚未回写，也不能继续留在 Board 的选中框里。
            const selectedNotes = selectedBoardNotes.map(fitMedia);
            if (selectedNotes.length === 0) return null;
            
            const padding = 10;
            const selectionBounds = resolveBoardSelectionBounds(selectedNotes, {
              padding,
              imageResizePreview: localResizingImageSize,
              selectionScalePreview,
              draggingNoteId,
              dragOffset,
              isMultiSelectDragging,
              multiSelectDragOffset
            });
            if (!selectionBounds) return null;

            const stopToolbarEvent = (e: React.SyntheticEvent) => {
              e.stopPropagation();
              e.preventDefault();
            };

            return (
              <BoardSelectionOverlay
                bounds={selectionBounds}
                themeColor={themeColor}
                canvasScale={transform.scale}
                showBoundary={workspaceEditMode && selectedNoteIds.size > 1}
                showScaleHandles={
                  workspaceEditMode &&
                  (selectedNoteIds.size > 1 ||
                    (selectedNotes.length === 1 && noteRendersAsBoardSticker(selectedNotes[0])))
                }
                scaleHandleTitle={
                  selectedNoteIds.size > 1
                    ? '拖动以聚散选中卡片'
                    : '拖动缩放，按住 Shift 可自由变形'
                }
                onScaleStart={handleSelectionChromeHandleStart}
                onElementChange={setSelectionOverlayElement}
              >
                {isSelectionToolbarReady ? <BoardMultiSelectToolbar
                  copyAction={<CopySelection className="rounded-lg p-2 hover:bg-black/5" notes={notes.filter(n => selectedNoteIds.has(n.id))} />}
                  themeColor={themeColor}
                  panelChromeStyle={panelChromeStyle}
                  isDark={chromeAppearance === 'dark'}
                  inverseCanvasScale={1}
                  isEditMode={workspaceEditMode}
                  placeBelow={selectionBounds.y < 80 / Math.max(0.05, transform.scale)}
                  portal
                  portalAnchorElement={selectionOverlayElement}
                  portalScope="board-selection"
                  portalZIndex={9000}
                  multiBatchPanel={multiBatchPanel}
                  onExitMultiSelectToolbar={exitMultiSelectToolbar}
                  onToggleBatchTagPanel={() =>
                    setMultiBatchPanel((p) => (p === 'tag' ? 'none' : 'tag'))
                  }
                  onToggleBatchTimePanel={() =>
                    setMultiBatchPanel((p) => (p === 'time' ? 'none' : 'time'))
                  }
                  onRunBatchDelete={runBatchDelete}
                  selectionCount={selectedNoteIds.size}
                  onLocateOnMap={onLocateOnMap}
                  presentation={presentations.size === 1 ? boardPresentationOf(selectedBoardNotes[0]) : 'mixed'}
                  canShowMedia={showBoardMedia && selectedBoardNotes.every(noteHasBoardMedia)}
                  onPresentationChange={applyPresentation}
                  onBringToFront={() => applyBoardLayerOrder('front')}
                  onSendToBack={() => applyBoardLayerOrder('back')}
                  canGroup={canGroup}
                  canUngroup={canUngroup}
                  onRunGroup={runGroupSelected}
                  onRunUngroup={runUngroupSelected}
                  browseTagFilterPanelOpen={browseTagFilterPanelOpen}
                  browseTimeFilterPanelOpen={browseTimeFilterPanelOpen}
                  boardBrowseTagFilterButtonRef={boardBrowseTagFilterButtonRef}
                  boardBrowseTimeFilterButtonRef={boardBrowseTimeFilterButtonRef}
                  onEnterEditModeFromBrowse={() => {
                    setBrowseTagFilterPanelOpen(false);
                    setBrowseTimeFilterPanelOpen(false);
                    onWorkspaceEditModeChange(true);
                  }}
                  onOpenBrowseTagFilterPanel={toggleTagFilter}
                  onOpenBrowseTimeFilterPanel={toggleTimeFilter}
                  onStopToolbarEvent={stopToolbarEvent}
                  editPanelNode={
                    <>
                      {workspaceEditMode && multiBatchPanel === 'tag' && (
                        <TagAddPanel
                          themeColor={themeColor}
                          panelChromeStyle={panelChromeStyle}
                          title={
                            selectedNoteIds.size === 1
                              ? '为便签添加标签'
                              : `为 ${selectedNoteIds.size} 个便签添加标签`
                          }
                          label={batchTagLabel}
                          onLabelChange={setBatchTagLabel}
                          selectedColor={TAG_COLORS[batchTagColorIndex % TAG_COLORS.length]}
                          onColorChange={(c) => {
                            const i = TAG_COLORS.indexOf(c);
                            if (i >= 0) setBatchTagColorIndex(i);
                          }}
                          onApply={applyBatchTags}
                          onDismissOutside={dismissBatchTagPanel}
                          dismissIgnoreClosestSelector="[data-board-batch-toolbar-root]"
                        />
                      )}

                      {workspaceEditMode && multiBatchPanel === 'time' && (
                        <BoardBatchTimePanel
                          themeColor={themeColor}
                          panelChromeStyle={panelChromeStyle}
                          selectedCount={selectedNoteIds.size}
                          batchTimeStartStr={batchTimeStartStr}
                          onBatchTimeStartStrChange={setBatchTimeStartStr}
                          batchTimeEndStr={batchTimeEndStr}
                          onBatchTimeEndStrChange={setBatchTimeEndStr}
                          onApply={applyBatchTime}
                        />
                      )}
                    </>
                  }
                /> : null}
              </BoardSelectionOverlay>
            );
          })()}
        </BoardScene>

        <BoardTopChrome
          visible={isUIVisible}
          leftToolbarRef={boardToolbarRef}
          onLeftPointerDown={(event) => event.stopPropagation()}
          left={
            <>
                <ChromeIconButton
                  ref={settingsButtonRef}
                  themeColor={themeColor}
                  chromeSurfaceStyle={ch}
                  chromeHoverBackground={chHover}
                  nonChromeIdleHover="imperative-gray100"
                  active={showSettingsPanel}
                  pressThemeFlash
                  onClick={() => {
                    setShowSettingsPanel((v) => !v);
                    setShowLayerPanel(false);
                  }}
                  tooltip="设置"
                >
                  <Settings size={18} className="sm:w-5 sm:h-5" />
                </ChromeIconButton>
                {!workspaceEditMode && (
                <div className="relative" ref={boardLayerBtnRef}>
                    <ChromeIconButton
                        themeColor={themeColor}
                        chromeSurfaceStyle={ch}
                        chromeHoverBackground={chHover}
                        active={showLayerPanel}
                        pressThemeFlash
                        nonChromeIdleHover="imperative-gray100"
                        onClick={() => {
                            setShowLayerPanel(!showLayerPanel);
                            setShowSettingsPanel(false);
                        }}
                        tooltip="筛选"
                    >
                        <LayerToolbarIcon layerGroupStandard={graphLayerGroupStandard} />
                    </ChromeIconButton>
                </div>
                )}
                <ChromeToolbarSlot
                  kind={boardToolbarKind}
                  appearance={chromeAppearance}
                  onClose={() => {
                    setShowLayerPanel(false);
                    setShowSettingsPanel(false);
                  }}
                  top={boardLayerMenuTop}
                  dismissIgnoreRefs={[boardToolbarRef]}
                  resolve={(kind) => {
                    if (kind === 'settings') {
                      return {
                        align: 'start' as const,
                        surface: 'window' as const,
                        backdropLabel: '关闭设置',
                        className: CHROME_TOOLBAR_WINDOW_CLASS,
                        style: panelChromeStyle,
                        role: 'dialog',
                        'aria-label': '设置',
                        children: (
                          <SettingsPanel
                            shell={false}
                            isOpen={showSettingsPanel}
                            onClose={() => setShowSettingsPanel(false)}
                            anchorRef={settingsButtonRef}
                            settingsContextView="board"
                            themeColor={themeColor}
                            onThemeColorChange={onThemeColorChange ?? (() => {})}
                            uiDarkMode={uiDarkMode}
                            onUiDarkModeChange={onUiDarkModeChange}
                            mapUiChromeOpacity={mapUiChromeOpacity}
                            onMapUiChromeOpacityChange={onMapUiChromeOpacityChange ?? (() => {})}
                            mapUiChromeOpacityBottom={mapUiChromeOpacityBottom}
                            onMapUiChromeOpacityBottomChange={onMapUiChromeOpacityBottomChange ?? (() => {})}
                            mapUiChromeBlurPx={mapUiChromeBlurPx}
                            onMapUiChromeBlurPxChange={onMapUiChromeBlurPxChange ?? (() => {})}
                            currentMapStyle={mapStyleId}
                            onMapStyleChange={onMapStyleChange ?? (() => {})}
                            showBoardMedia={showBoardMedia}
                            onShowBoardMediaChange={setShowBoardMedia}
                            boardMediaMode={boardMediaMode}
                            onBoardMediaModeChange={setBoardMediaMode}
                          />
                        )
                      };
                    }
                    return {
                      align: 'start' as const,
                      surface: 'window' as const,
                      backdropLabel: '关闭筛选',
                      className: CHROME_TOOLBAR_WINDOW_CLASS,
                      style: panelChromeStyle,
                      role: 'dialog',
                      'aria-label': '筛选',
                      children: projectFull ? (
                        <div className="pointer-events-auto flex min-h-0 min-w-0 flex-1 flex-col">
                          <ProjectNotesLayerPanel
                            themeColor={themeColor ?? DEFAULT_THEME_COLOR}
                            variant="dock"
                            flow
                            hosted
                            dockAlign="start"
                            projectId={projectId ?? ''}
                            merged={mergedProjectBoardLayers}
                            layerGroupStandard={graphLayerGroupStandard}
                            onLayerGroupStandardChange={handleBoardLayerStandardChange}
                            onStateChange={handleBoardGraphLayersChange}
                            notes={notes}
                            onUpdateNote={onUpdateNote}
                            onBatchUpdateNotes={handleBoardBatchNotes}
                            frames={frames ?? []}
                            onUpdateFrame={
                              onUpdateFrames || onUpdateProject
                                ? handleBoardUpdateFrame
                                : undefined
                            }
                            onActivateNote={panBoardToNoteCenter}
                            linkedNoteId={editingNote && !isIntroPending ? editingNote.id : null}
                          />
                        </div>
                      ) : null
                    };
                  }}
                />
            </>
          }
          right={
            <BoardTopRightEditToggle
            isUIVisible={isUIVisible}
            isEditMode={workspaceEditMode}
            themeColor={themeColor}
            chromeSurfaceStyle={panelChromeStyle}
            chromeHoverBackground={chHover}
            onEnterEditMode={enterBoardEditMode}
            onExitEditMode={exitBoardEditMode}
            />
          }
          center={
            <BoardTopCenterEditToolbar
            isEditMode={workspaceEditMode}
            isSelectingNotePosition={isSelectingNotePosition}
            isDrawingFrame={isDrawingFrame}
            isBoxSelecting={isBoxSelecting}
            themeColor={themeColor}
            chromeSurfaceStyle={panelChromeStyle}
            chromeHoverBackground={chHover}
            onEnterEditMode={enterBoardEditMode}
            onExitEditMode={exitBoardEditMode}
            onClearSelectingNotePosition={() => setIsSelectingNotePosition(false)}
            onToggleSelectNotePosition={toggleSelectNotePosition}
            onAddImage={() => {
              if (isSelectingNotePosition) setIsSelectingNotePosition(false);
              boardImport.handleAddImageClick();
            }}
            onEnableDrawFrame={enableDrawFrame}
            onToggleBoxSelect={toggleBoxSelect}
            />
          }
        />
        
        {/* Hidden file inputs */}
        <input
            ref={dataImportInputRef}
            type="file"
            accept=".json,application/json,.csv,text/csv"
            style={{ display: 'none' }}
            onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const name = f.name.toLowerCase();
                if (name.endsWith('.csv') || f.type === 'text/csv') {
                  void handleCsvDataImport(f);
                } else {
                  void boardImport.handleDataImport(f);
                }
            }}
        />

        <WorkspaceWindowLinkOverlay
          sourceNoteId={
            showLayerPanel && editingNote && !isIntroPending ? editingNote.id : null
          }
          portal
          className="fixed inset-0 z-[var(--z-workspace-window-link)]"
        />

        <ChromeNoteSlot
          kind={editorOpen ? 'editor' : null}
          onClose={editorHost.editorProps.onRequestOutsideClose}
          appearance={chromeAppearance}
          motionAnchor={noteEditorAnimationAnchor}
          dismissIgnoreRefs={[boardToolbarRef]}
          resolve={() => {
            const stored = editingNote && notes.find(note => note.id === editingNote.id);
            return noteEditorSlot(compactViewport, boardNoteEditorSurface, {
              ...editorHost.editorProps,
              isOpen: editorOpen,
              animationAnchor: noteEditorAnimationAnchor,
              initialNote: boardEditorInitialNote(editingNote, stored),
              isNewNote: !!editingNote?.id && !stored,
              onDelete: id => deleteBoardNotesWithExit([id]),
              onSave: patch => saveBoardDraft(patch, editingNote, notes, onUpdateNote, onAddNote),
              onSwitchToMapView,
              mapStyleId,
              themeColor,
              mapUiChromeOpacity,
              mapUiChromeBlurPx,
              chromeAppearance
            });
          }}
        />

        <BoardImageLightbox src={previewImage} onClose={() => setPreviewImage(null)} />
      </BoardCanvasShell>

      <SaveBeforeCloseDialog
        {...editorHost.dialogProps}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
      />

      {/* 必须位于画布容器之外：Board 的原生双指/滚轮监听只属于画布，不能截获待定箱滚动。 */}
      <UnplacedNotesSidebar
        // 与 Mapping 一致：编辑态的待定位箱不受浏览 UI 显隐影响。
        open={workspaceEditMode}
        notes={unplacedBoardNotes}
        themeColor={themeColor}
        chromeSurfaceStyle={frameChromeStyle}
        isDark={chromeAppearance === 'dark'}
        panelRef={unplacedBoardSidebarRef}
        isDropTarget={isUnplacedBoardSidebarDropTarget}
        placementDragMime="application/x-mapp-unplaced-board-note"
        boardDragPreviewScale={transform.scale * (project?.standardSizeScale || 1)}
        onDeleteSelected={deleteUnplacedBoardNotes}
        onDropFiles={boardImport.handleUnplacedBoardFiles}
      />

      <BoardBrowseTagFilterPanel
        open={browseTagFilterPanelOpen}
        isEditMode={workspaceEditMode}
        selectedCount={selectedNoteIds.size}
        anchorRef={boardBrowseTagFilterButtonRef}
        layoutRevision={`${browseFilterLayoutRevision}:tag:${browseTagFilterPanelOpen}`}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        labelsInSelection={browseTagLabelsInSelection}
        selectionHasUntagged={browseSelectionHasUntagged}
        pendingDefault={browseTagFilterPendingDefault}
        onPendingDefaultChange={setBrowseTagFilterPendingDefault}
        pendingUntagged={browseTagFilterPendingUntagged}
        onPendingUntaggedChange={setBrowseTagFilterPendingUntagged}
        pendingLabels={browseTagFilterPendingLabels}
        onPendingLabelsChange={setBrowseTagFilterPendingLabels}
        canApply={browseTagFilterCanApply}
        onCancel={() => setBrowseTagFilterPanelOpen(false)}
        onApply={applyBrowseTagFilterFromPanel}
      />

      <BoardBrowseTimeFilterPanel
        open={browseTimeFilterPanelOpen}
        isEditMode={workspaceEditMode}
        selectedCount={selectedNoteIds.size}
        anchorRef={boardBrowseTimeFilterButtonRef}
        layoutRevision={`${browseFilterLayoutRevision}:time:${browseTimeFilterPanelOpen}`}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        hasTimedNotesInSelection={browseTimeSelectionHasTimedNotes}
        sliderMinBound={browseTimeFilterSliderMinBound}
        sliderMaxBound={browseTimeFilterSliderMaxBound}
        pendingMin={browseTimeFilterPendingMin}
        pendingMax={browseTimeFilterPendingMax}
        onPendingMinChange={setBrowseTimeFilterPendingMin}
        onPendingMaxChange={setBrowseTimeFilterPendingMax}
        onCancel={() => setBrowseTimeFilterPanelOpen(false)}
        onApply={applyBrowseTimeFilterFromPanel}
      />

      <DeleteConfirmDialog
        open={!!pendingKeyboardDeleteIds?.length}
        variant={(pendingKeyboardDeleteIds?.length ?? 0) > 1 ? 'notes-batch' : 'note'}
        titleHint={
          pendingKeyboardDeleteIds?.length === 1
            ? parseNoteContent(notes.find((note) => note.id === pendingKeyboardDeleteIds[0])?.text || '').title || '无标题'
            : undefined
        }
        batchCount={pendingKeyboardDeleteIds?.length}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        onCancel={() => setPendingKeyboardDeleteIds(null)}
        onConfirm={() => {
          const ids = pendingKeyboardDeleteIds ?? [];
          setPendingKeyboardDeleteIds(null);
          if (ids.length) deleteBoardNotesWithExit(ids);
        }}
      />

      {/* Settings hosted by ChromeToolbarSlot */}
    </div>
  );
};

export const BoardView = BoardViewComponent;
