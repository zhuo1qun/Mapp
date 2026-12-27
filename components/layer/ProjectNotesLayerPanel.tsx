import { useI18n } from '../../utils/i18n';
import {isNoteVisibleInUnifiedLayer as included} from '../../utils/layer/unifiedNoteLayer';
import {copyPoints} from '../../utils/clipboard/copyPoints';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Eye,
  EyeOff,
  Frame as FrameIcon,
  GripVertical,
  Image as ImageIcon,
  MapPin,
  PenTool,
  Smile,
  Tag as TagIcon
} from 'lucide-react';
import { TAG_COLORS } from '../../constants';
import type { Frame, GraphLayerState, Note } from '../../types';
import {
  UNTYPED_NOTE_LAYER_GROUP,
  type NoteLayerGroupStandard
} from '../../utils/layer/noteLayerState';
import {
  groupDisplayLabel,
  noteBelongsToLayerGroupKey,
  normalizeTagVisibilityLogic,
  sortNotesForLayerPanelDesc,
  truncateRawTextLabel
} from '../../utils/layer/unifiedNoteLayer';
import { TagAddPanel } from '../ui/TagAddPanel';
import { TagLayerHierarchyList } from './TagLayerHierarchyList';
import { ChromeSegmentedControl } from '../ui/ChromeSegmentedControl';
import { PortalTooltip } from '../ui/PortalTooltip';
import { AnchoredWorkspaceWindow } from '../ui/AnchoredWorkspaceWindow';
import { insertLayerOrderRelative } from '../../utils/layer/tagHierarchy';
import { useChromeMenuTop } from '../../utils/ui/chromeMenuPosition';
import type { MapChromeAppearance } from '../../utils/map/mapChromeStyle';
import { useChromeAppearance } from '../ui/chromeAppearanceContext';

function insertRelative(order: string[], fromKey: string, toKey: string, place: 'before' | 'after'): string[] {
  return insertLayerOrderRelative(order, fromKey, toKey, place);
}

function normalizeTagLabel(v: string | undefined | null): string {
  return String(v ?? '').trim();
}

function accordionStorageKey(projectId: string, standard: NoteLayerGroupStandard): string {
  return `unifiedNotesLayerAccordion:v1:${projectId}:${standard}`;
}

export interface ProjectNotesLayerPanelProps {
  themeColor: string;
  panelChromeStyle?: React.CSSProperties;
  chromeAppearance?: MapChromeAppearance;
  variant?: 'graph' | 'dock';
  projectId: string;
  merged: GraphLayerState;
  layerGroupStandard: NoteLayerGroupStandard;
  onLayerGroupStandardChange: (standard: NoteLayerGroupStandard) => void;
  onStateChange: (next: GraphLayerState) => void;
  notes: Note[];
  onUpdateNote: (note: Note) => void;
  onBatchUpdateNotes?: (nextNotes: Note[]) => void | Promise<void>;
  frames: Frame[];
  pointsOnly?: boolean;
  onRoomVisibility?: (hidden:Set<string>)=>void;
  onActivateNote?: (note: Note) => void;
  /** 当前连出到右侧窗口的记录：高亮行并作为贝塞尔起点。 */
  linkedNoteId?: string | null;
  /** Table 等：嵌入滚动区，不用 absolute 下拉 */
  embed?: boolean;
  /**
   * 由父级负责定位（如顶栏 absolute left-0 / MapLayerControl 门户内），
   * 面板自身不再 absolute/fixed。
   */
  flow?: boolean;
  /** 由顶栏槽提供 ChromeWindow 外壳时只渲染内容，不再自绘卡片。 */
  hosted?: boolean;
  /** 非 flow 时：`start` 对齐页面左侧，`end` 对齐页面右侧（与顶栏按钮 margin 一致） */
  dockAlign?: 'start' | 'end';
  /** flow=false 时用于计算菜单 top 的锚点（通常为图层按钮容器） */
  menuAnchorRef?: React.RefObject<HTMLElement | null>;
  /** Table：点位记录不显示显隐，展示所有 tag + 时间；双击组名重命名在各视图均可用 */
  renderSelection?: (note: Note) => React.ReactNode;
  tableMode?: boolean;
  /** 重命名 frame（更新 project.frames.title）；缺省时可用 onUpdateFrame */
  onUpdateFrameTitle?: (frameId: string, nextTitle: string) => void;
  /** 更新整簇（如图谱面板改 Frame.color） */
  onUpdateFrame?: (frame: Frame) => void;
  /** 隐藏面板内 tag/frame 切换条（图谱顶栏已拆成两钮时） */
  hideStandardToggle?: boolean;
}

export const ProjectNotesLayerPanel: React.FC<ProjectNotesLayerPanelProps> = ({
  themeColor,
  panelChromeStyle,
  chromeAppearance: chromeAppearanceProp,
  variant: _layerPanelVariant = 'dock',
  projectId,
  merged,
  layerGroupStandard,
  onLayerGroupStandardChange,
  onStateChange,
  notes,
  onUpdateNote,
  onBatchUpdateNotes,
  frames,
  pointsOnly, onRoomVisibility,
  onActivateNote,
  linkedNoteId = null,
  embed = false,
  flow = false,
  hosted = false,
  dockAlign = 'start',
  menuAnchorRef,
  renderSelection,
  tableMode = false,
  onUpdateFrameTitle,
  onUpdateFrame,
  hideStandardToggle = false
}) => {
  const { msg, t } = useI18n();
  const chromeAppearance = useChromeAppearance(chromeAppearanceProp);
  const hiddenSet = new Set((merged.hidden ?? []).map((h) => String(h).trim()));
  const keysSet = useMemo(() => new Set((merged.order ?? []).map((k) => String(k).trim())), [merged.order]);
  const framesById = useMemo(() => new Map(frames.map((f) => [String(f.id).trim(), f])), [frames]);

  const tagColorsByKey = useMemo(() => {
    if (layerGroupStandard !== 'tag') return new Map<string, string[]>();
    const map = new Map<string, string[]>();
    const seenColorSetByKey = new Map<string, Set<string>>();

    for (const note of notes) {
      for (const t of note.tags ?? []) {
        const label = normalizeTagLabel(t.label);
        if (!keysSet.has(label)) continue;
        const c = t.color;
        if (!map.has(label)) {
          map.set(label, []);
          seenColorSetByKey.set(label, new Set());
        }
        const seen = seenColorSetByKey.get(label)!;
        if (!seen.has(c)) {
          seen.add(c);
          map.get(label)!.push(c);
        }
      }
    }

    return map;
  }, [notes, keysSet, layerGroupStandard]);

  const frameColorsByKey = useMemo(() => {
    if (layerGroupStandard !== 'frame') return new Map<string, string[]>();
    const map = new Map<string, string[]>();
    for (const f of frames) {
      const id = String(f.id).trim();
      if (!keysSet.has(id)) continue;
      map.set(id, [f.color]);
    }
    return map;
  }, [frames, keysSet, layerGroupStandard]);

  type TagColorBatchEditor = {
    tagLabelKey: string;
    fromColor: string;
    toColor: string;
    portalPlacement: { top: number; left: number };
  };
  const [tagColorBatchEditor, setTagColorBatchEditor] = useState<TagColorBatchEditor | null>(null);

  type FrameColorEditor = {
    frameId: string;
    fromColor: string;
    toColor: string;
    portalPlacement: { top: number; left: number };
  };
  const [frameColorEditor, setFrameColorEditor] = useState<FrameColorEditor | null>(null);

  const openFrameColorEditor = useCallback(
    (frameId: string, fromColor: string, anchorEl: HTMLElement) => {
      if (layerGroupStandard !== 'frame' || !onUpdateFrame) return;
      const rect = anchorEl.getBoundingClientRect();
      const TAG_PANEL_EST_W = 260;
      const TAG_PANEL_EST_H = 220;
      const gap = 8;
      let top = rect.bottom + gap;
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < TAG_PANEL_EST_H && rect.top > TAG_PANEL_EST_H + gap) {
        top = rect.top - TAG_PANEL_EST_H - gap;
      }
      let left = rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - TAG_PANEL_EST_W - 8));
      const idx = TAG_COLORS.indexOf(fromColor);
      const defaultToColor = idx >= 0 ? TAG_COLORS[(idx + 1) % TAG_COLORS.length] : TAG_COLORS[0];
      setFrameColorEditor({
        frameId,
        fromColor,
        toColor: defaultToColor,
        portalPlacement: { top, left }
      });
    },
    [layerGroupStandard, onUpdateFrame]
  );

  const applyFrameColorChange = useCallback(
    (frameId: string, toColor: string) => {
      if (!onUpdateFrame) return;
      const frame = framesById.get(String(frameId).trim());
      if (!frame || frame.color === toColor) return;
      onUpdateFrame({ ...frame, color: toColor });
    },
    [framesById, onUpdateFrame]
  );

  const openTagColorBatchEditor = useCallback(
    (tagLabelKey: string, fromColor: string, anchorEl: HTMLElement) => {
      if (layerGroupStandard !== 'tag') return;
      const rect = anchorEl.getBoundingClientRect();
      const TAG_PANEL_EST_W = 260;
      const TAG_PANEL_EST_H = 220;
      const gap = 8;
      let top = rect.bottom + gap;
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < TAG_PANEL_EST_H && rect.top > TAG_PANEL_EST_H + gap) {
        top = rect.top - TAG_PANEL_EST_H - gap;
      }
      let left = rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - TAG_PANEL_EST_W - 8));

      const idx = TAG_COLORS.indexOf(fromColor);
      const defaultToColor = idx >= 0 ? TAG_COLORS[(idx + 1) % TAG_COLORS.length] : TAG_COLORS[0];

      setTagColorBatchEditor({
        tagLabelKey,
        fromColor,
        toColor: defaultToColor,
        portalPlacement: { top, left }
      });
    },
    [layerGroupStandard]
  );

  const applyBatchTagColorChange = useCallback(
    async (tagLabelKey: string, fromColor: string, toColor: string) => {
      if (layerGroupStandard !== 'tag') return;
      if (toColor === fromColor) return;

      const nextNotes = notes.map((note) => {
        let changed = false;
        const nextTags = (note.tags ?? []).map((t) => {
          const label = normalizeTagLabel(t.label);
          if (label === tagLabelKey && t.color === fromColor) {
            changed = true;
            return { ...t, color: toColor };
          }
          return t;
        });
        return changed ? { ...note, tags: nextTags } : note;
      });

      if (onBatchUpdateNotes) {
        await onBatchUpdateNotes(nextNotes);
        return;
      }

      for (let i = 0; i < nextNotes.length; i++) {
        const nextNote = nextNotes[i];
        const origNote = notes[i];
        if (nextNote === origNote) continue;
        await Promise.resolve(onUpdateNote(nextNote));
      }
    },
    [layerGroupStandard, notes, onUpdateNote, onBatchUpdateNotes]
  );

  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);

  useEffect(() => {
    if (!projectId) {
      setExpandedGroupKey(null);
      return;
    }
    try {
      const raw = localStorage.getItem(accordionStorageKey(projectId, layerGroupStandard));
      if (raw == null || raw === 'null') {
        setExpandedGroupKey(null);
        return;
      }
      const parsed = JSON.parse(raw) as string | null;
      setExpandedGroupKey(typeof parsed === 'string' ? parsed : null);
    } catch {
      setExpandedGroupKey(null);
    }
  }, [projectId, layerGroupStandard]);

  const persistExpanded = useCallback(
    (key: string | null) => {
      setExpandedGroupKey(key);
      if (!projectId) return;
      try {
        localStorage.setItem(accordionStorageKey(projectId, layerGroupStandard), JSON.stringify(key));
      } catch {
        /* ignore */
      }
    },
    [projectId, layerGroupStandard]
  );

  const toggleAccordion = useCallback(
    (rowKey: string) => {
      persistExpanded(expandedGroupKey === rowKey ? null : rowKey);
    },
    [expandedGroupKey, persistExpanded]
  );

  useEffect(() => {
    if (!linkedNoteId) return;
    const note = notes.find((n) => n.id === linkedNoteId);
    if (!note) return;
    const key = (merged.order ?? []).find((item) =>
      noteBelongsToLayerGroupKey(note, String(item).trim(), layerGroupStandard)
    );
    if (key == null) return;
    const trimmed = String(key).trim();
    const rowKey = trimmed === '' && layerGroupStandard === 'frame' ? '__empty_frame__' : trimmed;
    setExpandedGroupKey(rowKey);
  }, [layerGroupStandard, linkedNoteId, merged.order, notes]);

  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [dropPlace, setDropPlace] = useState<'before' | 'after'>('before');

  const [dragNoteId, setDragNoteId] = useState<string | null>(null);
  const [overNoteId, setOverNoteId] = useState<string | null>(null);
  const [noteDropPlace, setNoteDropPlace] = useState<'before' | 'after'>('before');

  // Table：双击组名内联重命名（不额外打开浮层）
  const [editingGroupKey, setEditingGroupKey] = useState<string | null>(null);
  const [editingGroupDraft, setEditingGroupDraft] = useState<string>('');
  const cancelRenameRef = useRef(false);

  type TableTagEditDraft = {
    noteId: string;
    tagIndex: number;
    draftLabel: string;
    draftColor: string;
    portalPlacement: { top: number; left: number };
  };
  const [tableTagEditDraft, setTableTagEditDraft] = useState<TableTagEditDraft | null>(null);

  const cancelEditingGroup = useCallback(() => {
    cancelRenameRef.current = true;
    setEditingGroupKey(null);
    setEditingGroupDraft('');
  }, []);

  const toTagGroupKey = useCallback(
    (label: string | undefined) => {
      const s = String(label ?? '').trim();
      return s === '' ? UNTYPED_NOTE_LAYER_GROUP : s;
    },
    []
  );

  const openTableTagEditPanel = useCallback(
    (noteId: string, tagIndex: number, t: { label: string; color?: string }, anchorEl: HTMLElement) => {
      const rect = anchorEl.getBoundingClientRect();
      const TAG_PANEL_EST_W = 260;
      const TAG_PANEL_EST_H = 220;
      const gap = 8;

      let top = rect.bottom + gap;
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < TAG_PANEL_EST_H && rect.top > TAG_PANEL_EST_H + gap) {
        top = rect.top - TAG_PANEL_EST_H - gap;
      }

      let left = rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - TAG_PANEL_EST_W - 8));

      const color = t.color != null && TAG_COLORS.includes(t.color) ? t.color : TAG_COLORS[0];

      setTableTagEditDraft({
        noteId,
        tagIndex,
        draftLabel: t.label ?? '',
        draftColor: color,
        portalPlacement: { top, left }
      });
    },
    []
  );

  const patch = useCallback(
    (fn: (prev: GraphLayerState) => GraphLayerState) => {
      onStateChange(fn(merged));
    },
    [merged, onStateChange]
  );

  const renameTagLayerKeyInState = useCallback(
    (oldKey: string, nextKey: string) => {
      if (oldKey === nextKey) return;
      patch((p) => {
        const dedupePreserveOrder = (arr: string[]) => {
          const seen = new Set<string>();
          const out: string[] = [];
          for (const x of arr) {
            const v = String(x).trim();
            if (seen.has(v)) continue;
            seen.add(v);
            out.push(v);
          }
          return out;
        };

        const nextOrder = dedupePreserveOrder(
          (p.order ?? []).map((k) => (String(k).trim() === oldKey ? nextKey : String(k).trim()))
        );
        const nextHidden = dedupePreserveOrder(
          (p.hidden ?? []).map((k) => (String(k).trim() === oldKey ? nextKey : String(k).trim()))
        );

        const nextWeights =
          p.weights == null
            ? p.weights
            : (() => {
                const w = { ...p.weights };
                if (w[oldKey] != null) {
                  if (w[nextKey] == null) w[nextKey] = w[oldKey];
                  delete w[oldKey];
                }
                return w;
              })();

        return { ...p, order: nextOrder, hidden: nextHidden, weights: nextWeights };
      });
    },
    [patch]
  );

  /** 批量重命名标签（所有便签上匹配的 tag.label）；旧键迁移 order/hidden/weights */
  const applyRenameTagGroup = useCallback(
    async (oldKey: string, nextKey: string) => {
      const oldK = String(oldKey).trim();
      const newK = String(nextKey).trim();
      if (!newK || oldK === newK) return;
      if (oldK === '' || oldK === UNTYPED_NOTE_LAYER_GROUP) return;
      if (newK === '' || newK === UNTYPED_NOTE_LAYER_GROUP) return;

      const updatedNotes: Note[] = [];
      for (const note of notes) {
        const tags = note.tags ?? [];
        let changed = false;
        const nextTags = tags.map((t) => {
          if (normalizeTagLabel(t.label) === oldK) {
            changed = true;
            return { ...t, label: newK };
          }
          return t;
        });
        if (changed) updatedNotes.push({ ...note, tags: nextTags });
      }

      if (updatedNotes.length > 0) {
        if (onBatchUpdateNotes) {
          const byId = new Map(updatedNotes.map((n) => [n.id, n]));
          await onBatchUpdateNotes(notes.map((n) => byId.get(n.id) ?? n));
        } else {
          updatedNotes.forEach((n) => void onUpdateNote(n));
        }
      }

      renameTagLayerKeyInState(oldK, newK);
    },
    [notes, onBatchUpdateNotes, onUpdateNote, renameTagLayerKeyInState]
  );

  const applyRenameFrameGroup = useCallback(
    async (oldFrameId: string, nextTitle: string) => {
      if (!onUpdateFrameTitle && !onUpdateFrame) return;
      const oldId = String(oldFrameId).trim();
      const newTitleTrim = String(nextTitle).trim();
      if (!oldId || !newTitleTrim) return;

      const oldTitle = framesById.get(oldId)?.title ?? oldId;

      if (onUpdateFrameTitle) {
        await onUpdateFrameTitle(oldId, newTitleTrim);
      } else if (onUpdateFrame) {
        const f = framesById.get(oldId);
        if (!f) return;
        onUpdateFrame({ ...f, title: newTitleTrim });
      }

      const affectedNotes = notes.filter((n) => noteBelongsToLayerGroupKey(n, oldId, 'frame'));
      if (affectedNotes.length > 0) {
        const updatedNotes = affectedNotes.map((note) => {
          const nextGroupNames =
            note.groupNames?.length != null
              ? note.groupNames?.map((name) => (name === oldTitle ? newTitleTrim : name))
              : note.groupNames;
          const nextGroupName = note.groupName === oldTitle ? newTitleTrim : note.groupName;
          return { ...note, groupNames: nextGroupNames, groupName: nextGroupName };
        });

        if (onBatchUpdateNotes) {
          await onBatchUpdateNotes(
            notes.map((n) => updatedNotes.find((u) => u.id === n.id) ?? n)
          );
        } else {
          updatedNotes.forEach((n) => void onUpdateNote(n));
        }
      }
    },
    [framesById, notes, onBatchUpdateNotes, onUpdateFrame, onUpdateFrameTitle, onUpdateNote]
  );

  const commitEditingGroup = useCallback(
    async (oldKey: string, draft: string) => {
      cancelRenameRef.current = false;
      const next = String(draft).trim();
      if (layerGroupStandard === 'tag') {
        await applyRenameTagGroup(oldKey, next);
      } else if (layerGroupStandard === 'frame') {
        await applyRenameFrameGroup(oldKey, next);
      }
      setEditingGroupKey(null);
      setEditingGroupDraft('');
      cancelRenameRef.current = false;
    },
    [applyRenameFrameGroup, applyRenameTagGroup, layerGroupStandard]
  );

  const clearDropIndicator = useCallback(() => {
    setOverKey(null);
  }, []);

  const clearNoteDrop = useCallback(() => {
    setOverNoteId(null);
  }, []);

  const applyReorderInGroup = useCallback(
    (groupKey: string, newOrderTopFirst: Note[]) => {
      const base = Date.now();
      const len = newOrderTopFirst.length;
      const updates: Note[] = newOrderTopFirst.map((n, i) => ({
        ...n,
        layerStackOrder: base + (len - i) * 10
      }));
      if (onBatchUpdateNotes) {
        void onBatchUpdateNotes(
          notes.map((n) => {
            const u = updates.find((x) => x.id === n.id);
            return u ?? n;
          })
        );
        return;
      }
      updates.forEach((u) => onUpdateNote(u));
    },
    [notes, onBatchUpdateNotes, onUpdateNote]
  );

  const pageMenuOpen = !embed && !flow && !hosted;
  const fallbackAnchorRef = useRef<HTMLElement | null>(null);
  const menuTop = useChromeMenuTop(
    pageMenuOpen,
    (menuAnchorRef as React.RefObject<HTMLElement | null> | undefined) ?? fallbackAnchorRef,
    8
  );
  const pageEdgeCls = dockAlign === 'end' ? 'ui-chrome-menu-page-right' : 'ui-chrome-menu-page-left';

  const posCls = embed
    ? 'relative z-[40] my-2'
    : hosted
      ? 'relative min-h-0 min-w-0 flex-1'
      : flow
        ? 'relative z-[2000]'
        : `fixed z-[2000] ${pageEdgeCls}`;
  const frameCls = hosted
    ? 'w-full max-h-none overflow-hidden'
    : `${embed ? 'w-full max-w-xl' : 'w-[min(20rem,calc(100vw-2rem))]'} ${
        tableMode ? 'max-h-none overflow-visible' : 'max-h-[min(24rem,70vh)] overflow-hidden'
      } rounded-xl border border-gray-100/80 shadow-xl`;
  const appearanceCls = hosted ? '' : `map-chrome-content-${chromeAppearance}`;

  const [copied,setCopied]=React.useState('');
  const toastTimer=React.useRef<number | undefined>(undefined);
  React.useEffect(()=>()=>window.clearTimeout(toastTimer.current),[]);
  async function copyVisible(){
    setCopied('');
    if(!await copyPoints(visiblePoints))return;
    window.clearTimeout(toastTimer.current);
    setCopied(visiblePoints.length===1?msg('点位网址已复制'):msg('点位代码已复制')+' · '+visiblePoints.length);
    toastTimer.current=window.setTimeout(()=>setCopied(''),2000);
  }
  const visiblePoints=Array.from(new Map(notes.filter(n=>pointsOnly?!n.layerItemHidden:included(n,merged,layerGroupStandard)).map(n=>[n.id,n])).values());
  function saveVisible(){
    window.dispatchEvent(new CustomEvent('mapp:save-subset',{detail:visiblePoints}));
  }
  const pointActions=(
        <footer className="relative shrink-0 px-2 pb-2 pt-1">
          <div className="mb-2 flex justify-between text-xs text-gray-500"><span>{msg("可见")} {visiblePoints.length} / {notes.length}</span></div>
          <div className="flex gap-2">
            <button type="button" disabled={!visiblePoints.length} className="chrome-field flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-700 transition-colors flex-1 disabled:opacity-50" onClick={copyVisible}>{visiblePoints.length===1?msg("复制网址"):msg("复制点位代码")}</button>
            <button type="button" disabled={!visiblePoints.length} className="chrome-field flex h-8 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-gray-700 transition-colors flex-1 disabled:opacity-50" onClick={saveVisible}>{msg("另存为项目")}</button>
          </div>
          {copied&&<div role="status" className="pointer-events-none absolute bottom-full left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-xl bg-zinc-900/90 px-3 py-2 text-xs text-white shadow-lg">{copied}</div>}
        </footer>
  );
  if(pointsOnly){
    const hidden=new Set(notes.filter(n=>n.layerItemHidden).map(n=>n.id));
    const allVisible=visiblePoints.length===notes.length;
    function toggle(id:string){
      const next=new Set(hidden);
      if(next.has(id))next.delete(id);else next.add(id);
      onRoomVisibility?.(next);
    }
    return <div className="room-point-list flex min-h-0 max-h-[70dvh] flex-col py-2">
      <div className="flex shrink-0 items-center justify-between px-3 text-xs font-medium text-gray-500">
        <h2>{msg("全部点位")}</h2>
        <button type="button" disabled={!notes.length} className="rounded-lg p-2 hover:bg-gray-500/10" onClick={()=>onRoomVisibility?.(new Set(allVisible?notes.map(n=>n.id):[]))}>{allVisible?msg("全部隐藏"):msg("全部显示")}</button>
      </div>
      <div className="min-h-0 overflow-y-auto px-2 theme-surface-scrollbar">
        {!notes.length&&<p className="p-2 text-xs opacity-60">{msg("暂无点位")}</p>}
        {notes.slice().reverse().map((note,index)=>{
          const off=hidden.has(note.id);
          const label=note.text||msg('未命名点位');
          return <div key={note.id} className="flex items-center rounded-lg hover:bg-gray-500/10">
            <button type="button" style={{animationDelay:Math.min(index,10)*32+'ms'}} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-xs" onClick={()=>{if(off)toggle(note.id);onActivateNote?.(note)}}>
              <span>{note.emoji}</span><span className={'truncate text-gray-500'+(off?' opacity-50':'')}>{label}</span>
            </button>
            <button type="button" aria-label={(off?msg('显示节点'):msg('隐藏节点'))+' '+label} className="rounded-lg p-2 text-gray-500 hover:bg-gray-500/10" onClick={()=>toggle(note.id)}>{off?<EyeOff size={16}/>:<Eye size={16}/>}</button>
          </div>
        })}
      </div>
      {pointActions}
    </div>;
  }
  const panelBody = (
    <AnchoredWorkspaceWindow
      data-graph-top-left-panel
      className={`map-layer-panel-body ${appearanceCls} ${posCls} ${embed ? 'mt-2' : ''} flex ${frameCls}`.trim()}
      style={
        hosted
          ? undefined
          : {
              ...(panelChromeStyle ?? { backgroundColor: 'rgba(255,255,255,0.96)' }),
              ...(pageMenuOpen && menuTop != null ? { top: menuTop } : undefined)
            }
      }
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!tableMode ? (
          <div className="flex shrink-0 items-center gap-1.5 px-3 pt-2.5">
            <h2 className="text-xs font-medium text-gray-500">{msg("筛选")}</h2>
            <PortalTooltip content={msg("按标签、Emoji 或簇分层。标签和 Emoji 可在节点编辑中设置，簇可在画布中编辑。")}>
              <button
                type="button"
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700"
                aria-label={msg("筛选说明")}
              >
                <HelpCircle size={14} strokeWidth={2} aria-hidden />
              </button>
            </PortalTooltip>
            <ChromeSegmentedControl
              aria-label={msg("多分组显隐逻辑")}
              size="sm"
              className="ml-auto shrink-0"
              value={normalizeTagVisibilityLogic(merged.tagVisibilityLogic)}
              onChange={(logic) => patch((p) => ({ ...p, tagVisibilityLogic: logic }))}
              options={[
                { id: 'and', label: 'AND', title: msg("且：任一所属分组隐藏则隐藏对象") },
                { id: 'or', label: 'OR', title: msg("或：任一所属分组显示则显示对象") }
              ]}
            />
          </div>
        ) : null}
        {!hideStandardToggle ? (
          <div className="shrink-0">
            <ChromeSegmentedControl
              className="mx-1.5 my-1.5"
              aria-label={msg("筛选分组方式")}
              value={layerGroupStandard}
              onChange={onLayerGroupStandardChange}
              options={[
                {
                  id: 'tag',
                  label: <TagIcon size={18} strokeWidth={2} aria-hidden />,
                  title: msg("按标签分组"),
                },
                {
                  id: 'emoji',
                  label: <Smile size={18} strokeWidth={2} aria-hidden />,
                  title: msg("按 Emoji 分组"),
                },
                {
                  id: 'frame',
                  label: <FrameIcon size={18} strokeWidth={2} aria-hidden />,
                  title: msg("按簇分组"),
                }
              ]}
            />
          </div>
        ) : null}
        <div className={`${tableMode ? 'overflow-visible' : hosted ? 'overflow-y-auto overscroll-contain theme-surface-scrollbar' : 'max-h-[min(22rem,68vh)] overflow-y-auto overscroll-contain theme-surface-scrollbar'} min-h-0 flex-1 px-1.5 py-0.5`}>
          {layerGroupStandard === 'tag' ? (
            <TagLayerHierarchyList
              themeColor={themeColor}
              merged={merged}
              onStateChange={onStateChange}
              notes={notes}
              onUpdateNote={onUpdateNote}
              onActivateNote={onActivateNote}
              linkedNoteId={linkedNoteId}
              tagColorsByKey={tagColorsByKey}
              onOpenTagColor={openTagColorBatchEditor}
              onRenameTag={(oldKey, nextKey) => void applyRenameTagGroup(oldKey, nextKey)}
              showVisibilityControls={!tableMode}
            />
          ) : (
          merged.order.map((key) => {
            const k = String(key).trim();
            const visible = !hiddenSet.has(k);
            const rowKey = k === '' && layerGroupStandard === 'frame' ? '__empty_frame__' : k;
            const isDragging = dragKey === k;
            const isOver = overKey === k && dragKey != null && dragKey !== k;
            const showLineBefore = isOver && dropPlace === 'before';
            const showLineAfter = isOver && dropPlace === 'after';
            const expanded = expandedGroupKey === rowKey;
            const groupNotes = notes.filter((n) => noteBelongsToLayerGroupKey(n, k, layerGroupStandard));
            const panelNotes = sortNotesForLayerPanelDesc(groupNotes);

            return (
              <div key={rowKey}>
                {showLineBefore ? (
                  <div
                    className="mx-2 h-0.5 rounded-full transition-opacity duration-150"
                    style={{ backgroundColor: themeColor }}
                  />
                ) : null}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragKey == null || dragKey === k) return;
                    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                    const before = e.clientY < rect.top + rect.height / 2;
                    setOverKey(k);
                    setDropPlace(before ? 'before' : 'after');
                  }}
                  onDragLeave={(e) => {
                    const related = e.relatedTarget as Node | null;
                    if (related && (e.currentTarget as HTMLElement).contains(related)) return;
                    if (overKey === k) clearDropIndicator();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragKey;
                    setDragKey(null);
                    clearDropIndicator();
                    if (from == null || from === k) return;
                    patch((p) => ({
                      ...p,
                      order: insertRelative(p.order, from, k, dropPlace)
                    }));
                  }}
                  className={`flex flex-col rounded-lg transition-colors duration-150 ${
                    isOver && !isDragging ? 'bg-gray-50/90' : ''
                  }`}
                >
                  <div
                    className={`flex items-center gap-1 px-2 py-1 transition-[opacity,transform] duration-150 ease-out ${
                      isDragging ? 'opacity-45 scale-[0.98]' : 'opacity-100 scale-100'
                    }`}
                  >
                    <button
                      type="button"
                      className="shrink-0 rounded-md p-0.5 text-gray-500 hover:bg-gray-100"
                      aria-expanded={expanded}
                      onClick={() => toggleAccordion(rowKey)}
                    >
                      {expanded ? (
                        <ChevronDown size={18} strokeWidth={2} />
                      ) : (
                        <ChevronRight size={18} strokeWidth={2} />
                      )}
                    </button>
                    <div
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', k);
                        setDragKey(k);
                        try {
                          e.dataTransfer.setDragImage(e.currentTarget, 12, 12);
                        } catch {
                          /* ignore */
                        }
                      }}
                      onDragEnd={() => {
                        setDragKey(null);
                        clearDropIndicator();
                      }}
                      className="shrink-0 cursor-grab text-gray-400 active:cursor-grabbing"
                      aria-hidden
                    >
                      <GripVertical size={16} strokeWidth={2} />
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1 pr-0.5">
                      {(frameColorsByKey.get(k) ?? []).slice(0, 6).map((c) => (
                          <button
                            key={`${k}:${c}`}
                            type="button"
                            draggable={false}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (k) openFrameColorEditor(k, c, e.currentTarget);
                            }}
                            className="h-3 w-3 rounded-full border border-white/90 shadow-sm transition-transform hover:scale-110"
                            style={{ backgroundColor: c }}
                            data-tooltip={
                              onUpdateFrame
                                ? `${msg("点击切换簇颜色")} · ${c}`
                                : `${msg("簇颜色")} · ${c}`
                            }
                            aria-label={`${msg("颜色")} · ${groupDisplayLabel(k, layerGroupStandard, framesById, msg)}`}
                          />
                        ))}
                      {(frameColorsByKey.get(k) ?? []).length > 6 ? (
                        <span className="pl-0.5 text-[10px] leading-none text-gray-400">
                          +{(frameColorsByKey.get(k) ?? []).length - 6}
                        </span>
                      ) : null}
                    </div>
                    {editingGroupKey === k ? (
                      <input
                        autoFocus
                        value={editingGroupDraft}
                        onChange={(e) => setEditingGroupDraft(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelEditingGroup();
                            return;
                          }
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void commitEditingGroup(k, editingGroupDraft);
                          }
                        }}
                        onBlur={() => {
                          if (cancelRenameRef.current) {
                            cancelRenameRef.current = false;
                            return;
                          }
                          void commitEditingGroup(k, editingGroupDraft);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                        className="min-w-0 flex-1 truncate px-2 py-0.5 text-sm font-medium text-gray-800 border border-gray-200 rounded-md outline-none focus:ring-2"
                        style={{ ['--tw-ring-color' as string]: themeColor }}
                        title={editingGroupDraft}
                      />
                    ) : (
                      <span
                        className="min-w-0 flex-1 truncate text-sm font-medium text-gray-800 cursor-default"
                        title={
                          layerGroupStandard === 'frame'
                            ? `${groupDisplayLabel(k, layerGroupStandard, framesById, msg)} · ${msg("双击重命名")}`
                            : groupDisplayLabel(k, layerGroupStandard, framesById, msg)
                        }
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          const canRenameGroup =
                            layerGroupStandard === 'frame' &&
                            k !== '' &&
                            (!!onUpdateFrameTitle || !!onUpdateFrame);
                          if (!canRenameGroup) return;

                          cancelRenameRef.current = false;
                          setEditingGroupKey(k);
                          setEditingGroupDraft(groupDisplayLabel(k, layerGroupStandard, framesById, msg));
                        }}
                      >
                        {groupDisplayLabel(k, layerGroupStandard, framesById, msg)}
                      </span>
                    )}
                    <span className="shrink-0 text-[10px] text-gray-400">{groupNotes.length}</span>
                    {!tableMode ? (
                      <button
                        type="button"
                        draggable={false}
                        className="shrink-0 rounded-md p-1.5 text-gray-500 hover:bg-gray-100"
                        aria-label={visible ? msg("隐藏分组") : msg("显示分组")}
                        onClick={() =>
                          patch((p) => {
                            const h = new Set((p.hidden ?? []).map((x) => String(x).trim()));
                            if (h.has(k)) h.delete(k);
                            else h.add(k);
                            return { ...p, hidden: [...h] };
                          })
                        }
                      >
                        {visible ? <Eye size={18} strokeWidth={2} /> : <EyeOff size={18} strokeWidth={2} />}
                      </button>
                    ) : null}
                  </div>

                  {expanded ? (
                    <div className="chrome-content-shift-in space-y-0.5 border-t border-gray-100/90 pb-1 pl-1 pr-1 pt-0.5">
                      {panelNotes.map((note) => {
                        const nVisible = !note.layerItemHidden;
                        const isNDrag = dragNoteId === note.id;
                        const isNOver = overNoteId === note.id && dragNoteId != null && dragNoteId !== note.id;
                        const lineB = isNOver && noteDropPlace === 'before';
                        const lineA = isNOver && noteDropPlace === 'after';
                        const hasImage =
                          (note.media ?? []).some((item) => item.kind === 'image') ||
                          (note.imageRefs?.length ?? 0) > 0 ||
                          (note.images?.length ?? 0) > 0;
                        const hasSketch =
                          (note.media ?? []).some((item) => item.kind === 'sketch') ||
                          Boolean(note.sketch);
                        const hasEmoji = Boolean(note.emoji?.trim());
                        const hasLocation =
                          Number.isFinite(note.coords?.lat) &&
                          Number.isFinite(note.coords?.lng) &&
                          (note.coords.lat !== 0 || note.coords.lng !== 0);
                        return (
                          <div key={note.id}>
                            {lineB ? (
                              <div
                                className="mx-3 h-0.5 rounded-full"
                                style={{ backgroundColor: themeColor }}
                              />
                            ) : null}
                            <div
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                e.dataTransfer.dropEffect = 'move';
                                if (!dragNoteId || dragNoteId === note.id) return;
                                const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                                const before = e.clientY < rect.top + rect.height / 2;
                                setOverNoteId(note.id);
                                setNoteDropPlace(before ? 'before' : 'after');
                              }}
                              onDragLeave={(e) => {
                                const related = e.relatedTarget as Node | null;
                                if (related && (e.currentTarget as HTMLElement).contains(related)) return;
                                if (overNoteId === note.id) clearNoteDrop();
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const fromId = dragNoteId;
                                setDragNoteId(null);
                                clearNoteDrop();
                                if (!fromId || fromId === note.id) return;
                                const orderIds = panelNotes.map((n) => n.id);
                                const fromIdx = orderIds.indexOf(fromId);
                                const toIdx = orderIds.indexOf(note.id);
                                if (fromIdx < 0 || toIdx < 0) return;
                                const nextIds = [...orderIds];
                                nextIds.splice(fromIdx, 1);
                                let insertAt = toIdx;
                                if (fromIdx < toIdx) insertAt -= 1;
                                if (noteDropPlace === 'after') insertAt += 1;
                                insertAt = Math.max(0, Math.min(nextIds.length, insertAt));
                                nextIds.splice(insertAt, 0, fromId);
                                const reordered = nextIds
                                  .map((id) => panelNotes.find((x) => x.id === id))
                                  .filter(Boolean) as Note[];
                                applyReorderInGroup(k, reordered);
                              }}
                              className={`map-layer-note-row flex items-center gap-1 rounded-md border border-transparent px-1 py-0.5 ${
                                linkedNoteId === note.id ? 'map-layer-note-row--linked' : ''
                              } ${isNOver && !isNDrag ? 'map-layer-note-row--drop-target' : ''}`}
                              data-workspace-link-source={note.id}
                            >
                              {renderSelection?.(note)}
                              <div
                                draggable
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', note.id);
                                  setDragNoteId(note.id);
                                }}
                                onDragEnd={() => {
                                  setDragNoteId(null);
                                  clearNoteDrop();
                                }}
                                className="shrink-0 cursor-grab text-gray-400 active:cursor-grabbing"
                              >
                                <GripVertical size={14} strokeWidth={2} />
                              </div>
                              {tableMode ? (
                                <div
                                  className="flex-1 min-w-0 flex items-center gap-2 cursor-pointer"
                                  onClick={() => onActivateNote?.(note)}
                                >
                                  <div
                                    className="min-w-0 flex-1 truncate text-left text-xs text-gray-500"
                                    title={note.text || ''}
                                  >
                                    {truncateRawTextLabel(note.text || '')}
                                  </div>

                                  {(note.tags ?? []).length > 0 ? (
                                    <div className="min-w-0 flex flex-wrap items-center gap-1">
                                      {(note.tags ?? []).map((t, tagIndex) => {
                                        const tagKey = normalizeTagLabel(t.label);
                                        return (
                                          <button
                                            key={`${note.id}:${t.id}:${t.label}`}
                                            type="button"
                                            draggable={false}
                                            className="inline-flex items-center px-2 py-0.5 rounded-full border border-white/70 shadow-sm text-[10px] font-semibold transition-transform hover:scale-105"
                                            style={{
                                              backgroundColor: t.color ?? themeColor,
                                              color: 'white'
                                            }}
                                            data-tooltip="" aria-label={msg("点击编辑该便签的这一条标签")}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openTableTagEditPanel(note.id, tagIndex, t, e.currentTarget);
                                            }}
                                          >
                                            {tagKey || msg('无标签')}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  ) : null}

                                  <div className="ml-auto flex shrink-0 items-center gap-2">
                                    {(hasImage || hasSketch || hasEmoji || hasLocation) ? (
                                      <div className="flex items-center gap-1 text-gray-400" aria-label={msg("便签内容标记")}>
                                        {hasImage ? <ImageIcon size={14} strokeWidth={2} aria-label={msg("含图片")} /> : null}
                                        {hasSketch ? <PenTool size={14} strokeWidth={2} aria-label={msg("含涂鸦")} /> : null}
                                        {hasEmoji ? <Smile size={14} strokeWidth={2} aria-label={msg("含 Emoji")} /> : null}
                                        {hasLocation ? <MapPin size={14} strokeWidth={2} aria-label={msg("含地点")} /> : null}
                                      </div>
                                    ) : null}
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    draggable={false}
                                    className="min-w-0 flex-1 truncate text-left text-xs text-gray-500 hover:text-gray-700"
                                    data-tooltip={note.text || ''}
                                    onClick={() => onActivateNote?.(note)}
                                  >
                                    {truncateRawTextLabel(note.text || '')}
                                  </button>
                                  <button
                                    type="button"
                                    draggable={false}
                                    className="shrink-0 rounded-md p-1 text-gray-500 hover:bg-gray-100"
                                    aria-label={nVisible ? msg("隐藏节点") : msg("显示节点")}
                                    onClick={() =>
                                      onUpdateNote({ ...note, layerItemHidden: !note.layerItemHidden })
                                    }
                                  >
                                    {nVisible ? <Eye size={16} strokeWidth={2} /> : <EyeOff size={16} strokeWidth={2} />}
                                  </button>
                                </>
                              )}
                            </div>
                            {lineA ? (
                              <div
                                className="mx-3 h-0.5 rounded-full"
                                style={{ backgroundColor: themeColor }}
                              />
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
                {showLineAfter ? (
                  <div
                    className="mx-2 h-0.5 rounded-full transition-opacity duration-150"
                    style={{ backgroundColor: themeColor }}
                  />
                ) : null}
              </div>
            );
          })
          )}
        </div>
        {!tableMode && pointActions}
      </div>

      {tagColorBatchEditor && (
        <TagAddPanel
          themeColor={themeColor}
          panelChromeStyle={panelChromeStyle}
          chromeAppearance={chromeAppearance}
          title={t('批量修改标签颜色', 'Change tag color') + ' · ' + groupDisplayLabel(tagColorBatchEditor.tagLabelKey, 'tag', framesById, msg)}
          label={tagColorBatchEditor.tagLabelKey}
          hideLabelInput
          selectedColor={tagColorBatchEditor.toColor}
          onColorChange={(c) => {
            setTagColorBatchEditor((prev) => (prev ? { ...prev, toColor: c } : prev));
          }}
          onApply={async () => {
            await applyBatchTagColorChange(
              tagColorBatchEditor.tagLabelKey,
              tagColorBatchEditor.fromColor,
              tagColorBatchEditor.toColor
            );
            setTagColorBatchEditor(null);
          }}
          onDismissOutside={() => setTagColorBatchEditor(null)}
          portalPlacement={tagColorBatchEditor.portalPlacement}
          closeOnInteractOutside
          dismissIgnoreClosestSelector={undefined}
          autoFocus={false}
          onLabelChange={() => {}}
        />
      )}

      {frameColorEditor && (
        <TagAddPanel
          themeColor={themeColor}
          panelChromeStyle={panelChromeStyle}
          chromeAppearance={chromeAppearance}
          title={msg('簇颜色') + ' · ' + groupDisplayLabel(frameColorEditor.frameId, 'frame', framesById, msg)}
          label={frameColorEditor.frameId}
          hideLabelInput
          selectedColor={frameColorEditor.toColor}
          onColorChange={(c) => {
            setFrameColorEditor((prev) => (prev ? { ...prev, toColor: c } : prev));
          }}
          onApply={() => {
            applyFrameColorChange(frameColorEditor.frameId, frameColorEditor.toColor);
            setFrameColorEditor(null);
          }}
          onDismissOutside={() => setFrameColorEditor(null)}
          portalPlacement={frameColorEditor.portalPlacement}
          closeOnInteractOutside
          dismissIgnoreClosestSelector={undefined}
          autoFocus={false}
          onLabelChange={() => {}}
        />
      )}

      {tableTagEditDraft && (
        <TagAddPanel
          themeColor={themeColor}
          panelChromeStyle={panelChromeStyle}
          chromeAppearance={chromeAppearance}
          title={msg("编辑便签标签")}
          label={tableTagEditDraft.draftLabel}
          onLabelChange={(v) =>
            setTableTagEditDraft((prev) => (prev ? { ...prev, draftLabel: v } : prev))
          }
          selectedColor={tableTagEditDraft.draftColor}
          onColorChange={(c) =>
            setTableTagEditDraft((prev) => (prev ? { ...prev, draftColor: c } : prev))
          }
          onApply={async () => {
            const note = notes.find((n) => n.id === tableTagEditDraft.noteId);
            if (!note) return;

            const oldFirstKey = toTagGroupKey(note.tags?.[0]?.label);
            const newFirstKey = toTagGroupKey(tableTagEditDraft.tagIndex === 0 ? tableTagEditDraft.draftLabel : note.tags?.[0]?.label);

            const nextTags = (note.tags ?? []).map((t, i) =>
              i !== tableTagEditDraft.tagIndex
                ? t
                : {
                    ...t,
                    label: tableTagEditDraft.draftLabel,
                    color: tableTagEditDraft.draftColor
                  }
            );

            onUpdateNote({ ...note, tags: nextTags });

            // 如果编辑的是第一个标签，迁移层状态 key（保证“重新分组”且保留显隐/权重）
            if (tableTagEditDraft.tagIndex === 0 && oldFirstKey !== newFirstKey) {
              renameTagLayerKeyInState(oldFirstKey, newFirstKey);
            }

            setTableTagEditDraft(null);
          }}
          onDismissOutside={() => setTableTagEditDraft(null)}
          portalPlacement={tableTagEditDraft.portalPlacement}
          closeOnInteractOutside
          dismissIgnoreClosestSelector={undefined}
          autoFocus={false}
        />
      )}
    </AnchoredWorkspaceWindow>
  );

  if (embed || flow || hosted) return panelBody;
  if (menuTop == null) return null;
  return createPortal(panelBody, document.body);
};
