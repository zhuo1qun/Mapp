import React, { useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { Note, Project, Frame, type GraphLayerState } from '../types';
import {
  buildTableCsv,
  formatTableNoteYearRange,
  noteRowTitle,
  sanitizeTableExportFilenamePart,
  triggerTableCsvDownload
} from '../utils/table/tableExport';
import { mergeNoteLayerState, type NoteLayerGroupStandard } from '../utils/layer/noteLayerState';
import { emojiLayerStateFromLegacyTagState, groupDisplayLabel, noteBelongsToLayerGroupKey } from '../utils/layer/unifiedNoteLayer';
import { DeferredNoteEditor } from './note-editor/DeferredNoteEditor';
import type { NoteDraftOutcome } from '../utils/note/draftLifecycle';
import { ProjectNotesLayerPanel } from './layer/ProjectNotesLayerPanel';
import { WorkspaceWindowLinkOverlay } from './ui/WorkspaceWindowLinkOverlay';
import { DeleteConfirmDialog } from './ui/DeleteConfirmDialog';
import { SaveBeforeCloseDialog } from './ui/SaveBeforeCloseDialog';
import { SettingsPanel } from './SettingsPanel';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { TableTopLeftSettingsButton } from './table/TableTopLeftSettingsButton';
import { TableTopRightDownloadButton } from './table/TableTopRightDownloadButton';
import { TableWindowNavigator, type TableWindowTarget } from './table/TableWindowNavigator';

interface TableViewProps {
  project: Project;
  /** 写入 Graph Style 等到项目 */
  projectId?: string;
  onUpdateProject?: (projectOrId: Project | string, updates?: Partial<Project>) => void | Promise<void>;
  onUpdateNote: (note: Note) => void;
  onDeleteNote?: (noteId: string) => void | Promise<void>;
  onUpdateFrames?: (frames: Frame[]) => void;
  onSwitchToBoardView?: (coords?: { x: number; y: number }) => void;
  onSwitchToMapView?: (coords?: { lat: number; lng: number; zoom?: number }) => void;
  onToggleEditor?: (isOpen: boolean) => void;
  themeColor: string;
  panelChromeStyle?: React.CSSProperties;
  isUIVisible?: boolean;
  chromeHoverBackground?: string;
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

type PendingTableDelete =
  { kind: 'note'; noteId: string; titleHint: string };

/** 与 NoteEditor 的 @media (max-width: 639px) 恰好共用同一条边界。 */
const TABLE_CANVAS_MEDIA_QUERY = '(min-width: 640px)';
const TABLE_CANVAS_WINDOW_GAP = 24;
const TABLE_EDITOR_MAIN_WIDTH = 608;
const TABLE_EDITOR_SIDE_GAP = 12;
const TABLE_EDITOR_SIDE_WIDTH = 320;
const TABLE_EDITOR_DETAIL_GAP = 12;
const TABLE_EDITOR_DETAIL_WIDTH = 576;


export const TableView: React.FC<TableViewProps> = ({
  project,
  projectId = '',
  onUpdateProject,
  onUpdateNote,
  onDeleteNote,
  onUpdateFrames: _onUpdateFrames,
  onSwitchToBoardView,
  onSwitchToMapView,
  onToggleEditor,
  themeColor,
  panelChromeStyle,
  isUIVisible = true,
  chromeHoverBackground,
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
  const chromeAppearance = useChromeAppearance();
  const ch = panelChromeStyle;
  const chHover = chromeHoverBackground;
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingTableDelete | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [editorNoteId, setEditorNoteId] = useState<string | null>(null);
  const editorSaveDraftRef = useRef<(() => Promise<NoteDraftOutcome>) | null>(null);
  const editorDirtyRef = useRef(false);
  const [confirmOutsideClose, setConfirmOutsideClose] = useState(false);
  const [savingOutsideClose, setSavingOutsideClose] = useState(false);
  const canvasViewportRef = useRef<HTMLDivElement>(null);
  const canvasStageRef = useRef<HTMLDivElement>(null);
  const listWindowRef = useRef<HTMLDivElement>(null);
  const canvasDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);
  const editorWasOpenRef = useRef(false);
  const mediaDetailWasOpenRef = useRef(false);
  const mediaDetailFocusTokenRef = useRef(0);
  const canvasAutoPanFrameRef = useRef<number | null>(null);
  const canvasAutoPanTimerRef = useRef<number | null>(null);
  const [isWideTableCanvas, setIsWideTableCanvas] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(TABLE_CANVAS_MEDIA_QUERY).matches
  );
  const [isCanvasDragging, setIsCanvasDragging] = useState(false);
  const [isCanvasAutoPanning, setIsCanvasAutoPanning] = useState(false);
  const [canvasPan, setCanvasPan] = useState({ x: 0, y: 0 });
  const canvasPanRef = useRef(canvasPan);
  canvasPanRef.current = canvasPan;
  const [canvasScale, setCanvasScale] = useState(1);
  const canvasScaleRef = useRef(canvasScale);
  canvasScaleRef.current = canvasScale;
  const [listWindowWidth, setListWindowWidth] = useState(576);
  const [isCanvasMediaDetailOpen, setIsCanvasMediaDetailOpen] = useState(false);
  const [canvasMediaDetailFocusToken, setCanvasMediaDetailFocusToken] = useState(0);

  useEffect(() => {
    const query = window.matchMedia(TABLE_CANVAS_MEDIA_QUERY);
    const updateMode = () => setIsWideTableCanvas(query.matches);
    updateMode();
    query.addEventListener('change', updateMode);
    return () => query.removeEventListener('change', updateMode);
  }, []);

  useLayoutEffect(() => {
    const listWindow = listWindowRef.current;
    if (!listWindow) return;
    const updateWidth = () => setListWindowWidth(listWindow.getBoundingClientRect().width);
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(listWindow);
    return () => observer.disconnect();
  }, [isWideTableCanvas]);

  useEffect(() => {
    setCanvasPan({ x: 0, y: 0 });
    setCanvasScale(1);
  }, [project.id]);

  // 窄屏 Table 是常规可滚动表格，不保留桌面画布的缩放状态。
  useEffect(() => {
    if (isWideTableCanvas) return;
    canvasScaleRef.current = 1;
    setCanvasScale(1);
  }, [isWideTableCanvas]);

  useEffect(() => {
    // 宽屏 Table 的编辑器是可平移画布上的并列窗口，而非覆盖工作区的 modal。
    // 因此不占用 App 的全局 editor 状态，侧栏入口与视图栏仍应可用。
    onToggleEditor?.(!!editorNoteId && !isWideTableCanvas);
  }, [editorNoteId, isWideTableCanvas, onToggleEditor]);

  useEffect(
    () => () => onToggleEditor?.(false),
    [onToggleEditor]
  );

  useEffect(() => {
    const editorIsOpen = !!editorNoteId;
    const editorWasOpen = editorWasOpenRef.current;
    editorWasOpenRef.current = editorIsOpen;
    if (editorIsOpen === editorWasOpen) return;

    if (editorIsOpen) {
      setShowSettingsPanel(false);
    }

    if (canvasAutoPanFrameRef.current != null) cancelAnimationFrame(canvasAutoPanFrameRef.current);
    if (canvasAutoPanTimerRef.current != null) window.clearTimeout(canvasAutoPanTimerRef.current);

    if (!isWideTableCanvas) {
      setIsCanvasAutoPanning(false);
      if (!editorIsOpen) setCanvasPan({ x: 0, y: 0 });
      return;
    }

    const alignCanvas = (attempt = 0) => {
      const viewport = canvasViewportRef.current;
      const listWindow = listWindowRef.current;
      if (!viewport || !listWindow) return;
      const viewportRect = viewport.getBoundingClientRect();

      if (editorIsOpen) {
        const editorWindow = viewport.querySelector<HTMLElement>('.note-editor-canvas-window');
        // ChromePresence 会在打开后的下一次提交才真正挂载窗口；等节点出现再测量，
        // 否则首次打开会漏掉自动定位。
        if (!editorWindow) {
          if (attempt < 5) {
            canvasAutoPanFrameRef.current = requestAnimationFrame(() => alignCanvas(attempt + 1));
          }
          return;
        }
        const editorMainWindow = editorWindow.querySelector<HTMLElement>('.note-editor-canvas-main') ?? editorWindow;
        const listRect = listWindow.getBoundingClientRect();
        const editorRect = editorWindow.getBoundingClientRect();
        const editorMainRect = editorMainWindow.getBoundingClientRect();
        const sidePadding = 24;
        const bothWindowsFit =
          listRect.left >= viewportRect.left + sidePadding &&
          editorRect.right <= viewportRect.right - sidePadding;
        if (bothWindowsFit) return;

        const deltaX =
          viewportRect.left + viewportRect.width / 2 -
          (editorMainRect.left + editorMainRect.width / 2);
        setIsCanvasAutoPanning(true);
        setCanvasPan((current) => ({ x: current.x + deltaX, y: 0 }));
        canvasAutoPanTimerRef.current = window.setTimeout(() => {
          setIsCanvasAutoPanning(false);
        }, 400);
        return;
      }

      const listRect = listWindow.getBoundingClientRect();
      const deltaX = viewportRect.left + viewportRect.width / 2 - (listRect.left + listRect.width / 2);
      setIsCanvasAutoPanning(true);
      setCanvasPan((current) => ({ x: current.x + deltaX, y: 0 }));
      // 与 NoteEditor 的退出挂载时间同步；编辑器移除后画布归零，图层窗口位置不会跳变。
      canvasAutoPanTimerRef.current = window.setTimeout(() => {
        setIsCanvasAutoPanning(false);
        setCanvasPan({ x: 0, y: 0 });
      }, 400);
    };
    canvasAutoPanFrameRef.current = requestAnimationFrame(() => alignCanvas());
  }, [editorNoteId, isWideTableCanvas]);

  useEffect(() => () => {
    if (canvasAutoPanFrameRef.current != null) cancelAnimationFrame(canvasAutoPanFrameRef.current);
    if (canvasAutoPanTimerRef.current != null) window.clearTimeout(canvasAutoPanTimerRef.current);
  }, []);

  const handleCanvasPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!isWideTableCanvas || event.button !== 0) return;
    const target = event.target as Element;
    if (target.closest('[data-table-canvas-window]')) return;
    canvasDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      panX: canvasPan.x,
      panY: canvasPan.y
    };
    if (canvasAutoPanTimerRef.current != null) window.clearTimeout(canvasAutoPanTimerRef.current);
    setIsCanvasAutoPanning(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsCanvasDragging(true);
  }, [canvasPan.x, canvasPan.y, isWideTableCanvas]);

  const handleCanvasPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = canvasDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    setCanvasPan({
      x: drag.panX + event.clientX - drag.startX,
      y: drag.panY + event.clientY - drag.startY
    });
  }, []);

  const finishCanvasDrag = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = canvasDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    canvasDragRef.current = null;
    setIsCanvasDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  /** 宽屏 Table 也作为画布：双指滑动平移，捏合 / Cmd(Ctrl)+滚轮以光标为锚缩放。 */
  useEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport || !isWideTableCanvas) return;

    let pendingPanX = 0;
    let pendingPanY = 0;
    let panFrame: number | null = null;

    const wheelPixels = (event: WheelEvent) => {
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return 16;
      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return viewport.clientHeight;
      return 1;
    };

    const flushPan = () => {
      panFrame = null;
      if (pendingPanX === 0 && pendingPanY === 0) return;
      const current = canvasPanRef.current;
      const next = { x: current.x - pendingPanX, y: current.y - pendingPanY };
      pendingPanX = 0;
      pendingPanY = 0;
      canvasPanRef.current = next;
      setCanvasPan(next);
    };

    const handleWheel = (event: WheelEvent) => {
      const target = event.target as Element;
      // 表格/编辑器窗口本身仍保留原生滚动；画布背景接收导航手势。
      if (target.closest('[data-table-canvas-window]')) return;
      event.preventDefault();
      if (!(event.ctrlKey || event.metaKey)) {
        const pixels = wheelPixels(event);
        pendingPanX += event.deltaX * pixels;
        pendingPanY += event.deltaY * pixels;
        if (panFrame == null) panFrame = requestAnimationFrame(flushPan);
        return;
      }

      const stage = canvasStageRef.current;
      if (!stage) return;
      const currentScale = canvasScaleRef.current;
      const scrollDelta = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      const nextScale = Math.max(0.45, Math.min(2.5, currentScale * Math.exp(-scrollDelta * 0.004)));
      if (Math.abs(nextScale - currentScale) < 0.0001) return;

      const stageRect = stage.getBoundingClientRect();
      const scaleRatio = nextScale / currentScale;
      const currentPan = canvasPanRef.current;
      const nextPan = {
        x: currentPan.x + (event.clientX - stageRect.left) * (1 - scaleRatio),
        y: currentPan.y + (event.clientY - stageRect.top) * (1 - scaleRatio)
      };
      canvasPanRef.current = nextPan;
      canvasScaleRef.current = nextScale;
      setCanvasPan(nextPan);
      setCanvasScale(nextScale);
    };

    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      viewport.removeEventListener('wheel', handleWheel);
      if (panFrame != null) cancelAnimationFrame(panFrame);
    };
  }, [isWideTableCanvas]);

  const editorCanvasSnapX = -(
    listWindowWidth / 2 + TABLE_CANVAS_WINDOW_GAP + TABLE_EDITOR_MAIN_WIDTH / 2
  );
  const moreCanvasSnapX = -(
    listWindowWidth / 2 +
    TABLE_CANVAS_WINDOW_GAP +
    TABLE_EDITOR_MAIN_WIDTH +
    TABLE_EDITOR_SIDE_GAP +
    TABLE_EDITOR_SIDE_WIDTH / 2
  );
  const detailCanvasSnapX = -(
    listWindowWidth / 2 +
    TABLE_CANVAS_WINDOW_GAP +
    TABLE_EDITOR_MAIN_WIDTH +
    TABLE_EDITOR_SIDE_GAP +
    TABLE_EDITOR_SIDE_WIDTH +
    TABLE_EDITOR_DETAIL_GAP +
    TABLE_EDITOR_DETAIL_WIDTH / 2
  );
  const navigatorSnapXs = isCanvasMediaDetailOpen
    ? [0, editorCanvasSnapX, moreCanvasSnapX, detailCanvasSnapX]
    : [0, editorCanvasSnapX, moreCanvasSnapX];
  const navigatorMaxPosition = navigatorSnapXs.length - 1;
  let rawWindowNavigatorPosition = navigatorMaxPosition;
  for (let index = 0; index < navigatorMaxPosition; index += 1) {
    const fromX = navigatorSnapXs[index];
    const toX = navigatorSnapXs[index + 1];
    if (canvasPan.x >= toX) {
      rawWindowNavigatorPosition = index + (canvasPan.x - fromX) / (toX - fromX);
      break;
    }
  }
  const windowNavigatorPosition = Math.max(
    0,
    Math.min(navigatorMaxPosition, rawWindowNavigatorPosition)
  );

  const previewWindowNavigator = useCallback((position: number) => {
    if (canvasAutoPanTimerRef.current != null) window.clearTimeout(canvasAutoPanTimerRef.current);
    setIsCanvasAutoPanning(false);
    const snapXs = isCanvasMediaDetailOpen
      ? [0, editorCanvasSnapX, moreCanvasSnapX, detailCanvasSnapX]
      : [0, editorCanvasSnapX, moreCanvasSnapX];
    const safePosition = Math.max(0, Math.min(snapXs.length - 1, position));
    const lowerIndex = Math.floor(safePosition);
    const upperIndex = Math.min(snapXs.length - 1, Math.ceil(safePosition));
    const progress = safePosition - lowerIndex;
    const nextX = snapXs[lowerIndex] + (snapXs[upperIndex] - snapXs[lowerIndex]) * progress;
    setCanvasPan((current) => ({ ...current, x: nextX }));
  }, [detailCanvasSnapX, editorCanvasSnapX, isCanvasMediaDetailOpen, moreCanvasSnapX]);

  const commitWindowNavigator = useCallback((target: TableWindowTarget) => {
    if (canvasAutoPanTimerRef.current != null) window.clearTimeout(canvasAutoPanTimerRef.current);
    setIsCanvasAutoPanning(true);
    setCanvasPan((current) => ({
      ...current,
      x:
        target === 'editor'
          ? editorCanvasSnapX
          : target === 'more'
            ? moreCanvasSnapX
            : target === 'detail' && isCanvasMediaDetailOpen
              ? detailCanvasSnapX
              : 0
    }));
    canvasAutoPanTimerRef.current = window.setTimeout(() => {
      setIsCanvasAutoPanning(false);
    }, 400);
  }, [detailCanvasSnapX, editorCanvasSnapX, isCanvasMediaDetailOpen, moreCanvasSnapX]);

  const handleCanvasMediaDetailOpenChange = useCallback((open: boolean, shouldFocus = false) => {
    setIsCanvasMediaDetailOpen(open);
    if (open && shouldFocus) setCanvasMediaDetailFocusToken((token) => token + 1);
  }, []);

  useEffect(() => {
    const wasOpen = mediaDetailWasOpenRef.current;
    const hasNewFocusRequest = canvasMediaDetailFocusToken !== mediaDetailFocusTokenRef.current;
    mediaDetailWasOpenRef.current = isCanvasMediaDetailOpen;
    mediaDetailFocusTokenRef.current = canvasMediaDetailFocusToken;
    if (!isWideTableCanvas || !editorNoteId) return;
    // 默认详情窗不抢走当前工作区；点击缩略图时才定位过去。
    if (!isCanvasMediaDetailOpen && wasOpen) {
      commitWindowNavigator('more');
    } else if (isCanvasMediaDetailOpen && hasNewFocusRequest) {
      commitWindowNavigator('detail');
    }
  }, [canvasMediaDetailFocusToken, commitWindowNavigator, editorNoteId, isCanvasMediaDetailOpen, isWideTableCanvas]);

  const textNotes = useMemo(
    () => project.notes.filter(note => note.variant !== 'image'),
    [project.notes]
  );

  const tableGraphLayerStandard = (project.graphLayerStandard ?? 'tag') as NoteLayerGroupStandard;
  const mergedTagTableLayers = useMemo(
    () => mergeNoteLayerState(textNotes, project.graphLayers ?? null, 'tag'),
    [textNotes, project.graphLayers]
  );
  const mergedFrameTableLayers = useMemo(
    () => mergeNoteLayerState(textNotes, project.graphFrameLayers ?? null, 'frame'),
    [textNotes, project.graphFrameLayers]
  );
  const mergedEmojiTableLayers = useMemo(
    () => mergeNoteLayerState(textNotes, project.graphEmojiLayers ?? emojiLayerStateFromLegacyTagState(project.graphLayers), 'emoji'),
    [textNotes, project.graphEmojiLayers, project.graphLayers]
  );
  const mergedTableLayers =
    tableGraphLayerStandard === 'frame'
      ? mergedFrameTableLayers
      : tableGraphLayerStandard === 'emoji'
        ? mergedEmojiTableLayers
        : mergedTagTableLayers;

  const handleTableGraphLayersChange = useCallback(
    (next: GraphLayerState) => {
      if (!onUpdateProject) return;
      if (tableGraphLayerStandard === 'frame') {
        void onUpdateProject(project, { graphFrameLayers: next });
      } else if (tableGraphLayerStandard === 'emoji') {
        void onUpdateProject(project, { graphEmojiLayers: next });
      } else {
        void onUpdateProject(project, { graphLayers: next });
      }
    },
    [onUpdateProject, project, tableGraphLayerStandard]
  );

  const handleTableLayerStandardChange = useCallback(
    (standard: NoteLayerGroupStandard) => {
      if (!onUpdateProject) return;
      void onUpdateProject(project, { graphLayerStandard: standard });
    },
    [onUpdateProject, project]
  );

  const handleTableBatchNotes = useCallback(
    async (nextSubset: Note[]) => {
      if (!onUpdateProject) return;
      const map = new Map(nextSubset.map((n) => [n.id, n]));
      const mergedAll = project.notes.map((n) => map.get(n.id) ?? n);
      await onUpdateProject(project, { notes: mergedAll });
    },
    [onUpdateProject, project]
  );

  const handleUpdateFrameTitle = useCallback(
    async (frameId: string, nextTitle: string) => {
      if (!onUpdateProject) return;
      const nextFrames = (project.frames ?? []).map((f) => (f.id === frameId ? { ...f, title: nextTitle } : f));
      await onUpdateProject(project, { frames: nextFrames });
    },
    [onUpdateProject, project]
  );

  const confirmPendingDelete = async () => {
    if (!pendingDelete || deleteSubmitting) return;
    setDeleteSubmitting(true);
    try {
      if (onDeleteNote) {
        await onDeleteNote(pendingDelete.noteId);
      }
      setPendingDelete(null);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  const downloadCurrentTable = useCallback(() => {
    const base = sanitizeTableExportFilenamePart(project.name);
    const ts = new Date().toISOString().slice(0, 19).replace(/[:-]/g, '').replace('T', '_');
    const header = ['分组', '节点ID', '标题', '正文', '时间段', '标签'];
    const rows: (string | number | undefined | null)[][] = [header];
    const std = (project.graphLayerStandard ?? 'tag') as NoteLayerGroupStandard;
    const merged =
      std === 'frame'
        ? mergeNoteLayerState(textNotes, project.graphFrameLayers ?? null, 'frame')
        : std === 'emoji'
          ? mergeNoteLayerState(textNotes, project.graphEmojiLayers ?? emojiLayerStateFromLegacyTagState(project.graphLayers), 'emoji')
          : mergeNoteLayerState(textNotes, project.graphLayers ?? null, 'tag');
    const fm = new Map((project.frames ?? []).map((f) => [String(f.id).trim(), f]));
    for (const key of merged.order) {
      const gl = groupDisplayLabel(String(key).trim(), std, fm);
      const inGroup = textNotes.filter((n) => noteBelongsToLayerGroupKey(n, String(key).trim(), std));
      for (const note of inGroup) {
        rows.push([
          gl,
          note.id,
          noteRowTitle(note),
          note.text || '',
          formatTableNoteYearRange(note),
          note.tags.map((t) => t.label).join('; '),
        ]);
      }
    }
    triggerTableCsvDownload(`${base}_节点表_${ts}.csv`, buildTableCsv(rows));
  }, [textNotes, project.name, project.graphLayerStandard, project.graphLayers, project.graphEmojiLayers, project.graphFrameLayers, project.frames]);

  /** 与左上角设置、系统状态栏错开，避免分组标题紧贴视口顶 */
  const tableScrollTopPad =
    'max(5.5rem, calc(var(--app-safe-top, 0px) + 3.25rem))';

  const activateTableNote = useCallback(
    async (note: Note) => {
      if (note.id === editorNoteId) return;
      await editorSaveDraftRef.current?.();
      setEditorNoteId(note.id);
    },
    [editorNoteId]
  );

  return (
    <div className={`workspace-canvas workspace-canvas--table relative h-full flex flex-col min-h-0 ${
      chromeAppearance === 'dark' ? 'workspace-canvas--dark' : ''
    }`}>
      <TableTopLeftSettingsButton
        isUIVisible={isUIVisible}
        themeColor={themeColor}
        chromeSurfaceStyle={ch}
        chromeHoverBackground={chHover}
        settingsOpen={showSettingsPanel}
        settingsButtonRef={settingsButtonRef}
        onOpenSettings={() => setShowSettingsPanel((v) => !v)}
      />
      <TableTopRightDownloadButton
        isUIVisible={isUIVisible}
        chromeSurfaceStyle={ch}
        chromeHoverBackground={chHover}
        onDownload={downloadCurrentTable}
      />
      <TableWindowNavigator
        visible={isUIVisible && isWideTableCanvas && !!editorNoteId}
        detailVisible={isCanvasMediaDetailOpen}
        position={windowNavigatorPosition}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        onPreview={previewWindowNavigator}
        onCommit={commitWindowNavigator}
      />
      <div
        ref={canvasViewportRef}
        className={isWideTableCanvas
            ? `table-node-canvas ${isCanvasDragging ? 'table-node-canvas--dragging ' : ''}relative flex-1 min-h-0 overflow-hidden box-border ${
              chromeAppearance === 'dark' ? 'workspace-canvas--dark ' : ''
            }${isCanvasDragging ? 'cursor-grabbing' : 'cursor-grab'}`
          : 'flex-1 min-h-0 overflow-auto px-4 sm:px-6 box-border pb-8'}
        style={isWideTableCanvas ? { touchAction: 'none' } : { paddingTop: tableScrollTopPad }}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={finishCanvasDrag}
        onPointerCancel={finishCanvasDrag}
        onDoubleClick={(event) => {
          if (!isWideTableCanvas) return;
          const target = event.target as Element;
          if (!target.closest('[data-table-canvas-window]')) {
            setCanvasPan({ x: 0, y: 0 });
            setCanvasScale(1);
          }
        }}
      >
        <div
          ref={canvasStageRef}
          className={isWideTableCanvas
            ? 'table-node-canvas-stage absolute flex w-max items-start gap-6 pb-24'
            : undefined}
          style={isWideTableCanvas
            ? {
                top: tableScrollTopPad,
                left: `calc(50% - ${listWindowWidth / 2}px)`,
                transform: `translate3d(${canvasPan.x}px, ${canvasPan.y}px, 0) scale(${canvasScale})`,
                transformOrigin: 'top left',
                transition: isCanvasAutoPanning && !isCanvasDragging
                  ? 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)'
                  : undefined,
                willChange: isCanvasDragging ? 'transform' : undefined
              }
            : undefined}
        >
        <div
          ref={listWindowRef}
          data-table-canvas-window={isWideTableCanvas ? 'list' : undefined}
          className={isWideTableCanvas
            ? `relative z-0 ${editorNoteId ? 'w-[28rem]' : 'w-[36rem]'} max-w-[calc(100vw-6rem)] shrink-0 cursor-auto`
            : undefined}
        >
        {onUpdateProject ? (
          <div className="relative mb-6 w-full max-w-xl mx-auto">
            <ProjectNotesLayerPanel
              embed
              themeColor={themeColor}
              panelChromeStyle={panelChromeStyle}
              variant="dock"
              dockAlign="start"
              projectId={projectId || project.id}
              merged={mergedTableLayers}
              layerGroupStandard={tableGraphLayerStandard}
              onLayerGroupStandardChange={handleTableLayerStandardChange}
              onStateChange={handleTableGraphLayersChange}
              notes={textNotes}
              onUpdateNote={onUpdateNote}
              onBatchUpdateNotes={handleTableBatchNotes}
              frames={project.frames ?? []}
              onActivateNote={(n) => void activateTableNote(n)}
              linkedNoteId={editorNoteId}
              tableMode
              onUpdateFrameTitle={handleUpdateFrameTitle}
            />
          </div>
        ) : (
          <p className="mb-4 text-sm text-gray-500">只读模式：筛选面板需要项目写入权限。</p>
        )}
        {textNotes.length === 0 ? (
          <div className="py-12 text-center italic text-gray-400">暂无便签数据</div>
        ) : null}

        </div>

        {isWideTableCanvas ? (
          <WorkspaceWindowLinkOverlay
            sourceNoteId={editorNoteId}
            className="absolute inset-0 z-20"
          />
        ) : null}

        <DeferredNoteEditor
          initialNote={project.notes.find(n => n.id === editorNoteId)}
          isOpen={!!editorNoteId}
          onClose={() => setEditorNoteId(null)}
          onRequestOutsideClose={() => {
            if (editorDirtyRef.current) setConfirmOutsideClose(true);
            else setEditorNoteId(null);
          }}
          saveDraftRef={editorSaveDraftRef}
          hasUnsavedChangesRef={editorDirtyRef}
          onDelete={onDeleteNote}
          onSave={(updatedNote) => {
            if (editorNoteId) {
              const existingNote = project.notes.find(n => n.id === editorNoteId);
              if (existingNote) {
                onUpdateNote({ ...existingNote, ...updatedNote });
              }
            }
          }}
          onSwitchToBoardView={onSwitchToBoardView}
          onSwitchToMapView={onSwitchToMapView}
          themeColor={themeColor}
          mapUiChromeOpacity={mapUiChromeOpacity}
          mapUiChromeBlurPx={mapUiChromeBlurPx}
          mapStyleId={mapStyleId}
          presentation={isWideTableCanvas ? 'canvas-window' : 'modal'}
          onCanvasMediaDetailOpenChange={handleCanvasMediaDetailOpenChange}
        />
        </div>

      <SaveBeforeCloseDialog
        open={confirmOutsideClose && !!editorNoteId}
        saving={savingOutsideClose}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
        onCancel={() => setConfirmOutsideClose(false)}
        onDiscard={() => {
          setConfirmOutsideClose(false);
          setEditorNoteId(null);
        }}
        onSave={async () => {
          const save = editorSaveDraftRef.current;
          if (!save) return;
          setSavingOutsideClose(true);
          try {
            await save();
            setConfirmOutsideClose(false);
            setEditorNoteId(null);
          } finally {
            setSavingOutsideClose(false);
          }
        }}
      />

      </div>

      <SettingsPanel
        isOpen={showSettingsPanel}
        onClose={() => setShowSettingsPanel(false)}
        anchorRef={settingsButtonRef}
        settingsContextView="table"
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
      />

      <DeleteConfirmDialog
        open={!!pendingDelete}
        variant="note"
        titleHint={pendingDelete?.titleHint}
        confirming={deleteSubmitting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmPendingDelete}
        themeColor={themeColor}
        panelChromeStyle={panelChromeStyle}
      />
    </div>
  );
};
