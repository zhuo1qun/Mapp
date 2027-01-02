import { useMessages } from '../../../utils/i18n';
import { mapMotionOptions } from '../../../utils/map/mapMotion';
import type { CSSProperties, RefObject } from 'react';
import type { Map as LeafletMap } from 'leaflet';
import type { Note } from '../../../types';
import type { EditorControls } from '../../hooks/useNoteEditorHost';
import type { MapChromeAppearance } from '../../../utils/map/mapChromeStyle';
import { ChromeNoteSlot } from '../../ui/ChromeNoteSlot';
import { noteEditorSlot } from '../../note-editor/noteEditorSlot';
import { NOTE_LOCATION_NAVIGATION_ZOOM } from '../../note-editor/NoteLocationPreview';
import { NotePreviewCard } from './NotePreviewCard';

type MapNoteSlotProps = {
  kind: 'preview' | 'editor' | null;
  onClose: () => void;
  appearance: MapChromeAppearance;
  motionAnchor: { x: number; y: number } | null;
  toolbarPanelRef: RefObject<HTMLElement | null>;
  toolbarRef: RefObject<HTMLElement | null>;
  markerPaneRef: RefObject<HTMLElement | null>;
  compactViewport: boolean;
  contentSurfaceStyle: CSSProperties;
  menuTop: number | null;
  editorControls: EditorControls;
  onSave: (note: Partial<Note>) => void | Promise<void>;
  onDelete: (noteId: string) => void | Promise<void>;
  editingNote: Partial<Note> | null;
  notes: Note[];
  autoOpenCamera: boolean;
  onSwitchToBoardView?: (coords?: { x: number; y: number }, mapInstance?: LeafletMap) => void;
  mapInstance: LeafletMap | null;
  themeColor?: string;
  mapUiChromeOpacity?: number;
  mapUiChromeBlurPx?: number;
  onToggleSelection: (id: string) => void;
  selectedNote: Note | null;
  currentImageIndex: number;
  onImageIndexChange: (index: number) => void;
  canModifyNote: (note: Note) => boolean;
  onOpenSelectedNote: (noteId: string) => void;
  onOpenSelectedMedia: (noteId: string, mediaIndex: number) => void;
  editorMediaPreviewRequest?: { key: number; index: number } | null;
  onEditorMediaPreviewConsumed?: () => void;
  isEditMode: boolean;
};

/** Map 的预览卡和 NoteEditor 共用窗口壳，页面仅提供当前状态与操作回调。 */
export function MapNoteSlot({
  kind,
  onClose,
  appearance,
  motionAnchor,
  toolbarRef,
  toolbarPanelRef,
  markerPaneRef,
  compactViewport,
  contentSurfaceStyle,
  menuTop,
  editorControls,
  onSave,
  onDelete,
  editingNote,
  notes,
  autoOpenCamera,
  onSwitchToBoardView,
  mapInstance,
  themeColor,
  mapUiChromeOpacity,
  mapUiChromeBlurPx,
  onToggleSelection,
  selectedNote,
  currentImageIndex,
  onImageIndexChange,
  canModifyNote,
  onOpenSelectedNote,
  onOpenSelectedMedia,
  editorMediaPreviewRequest,
  onEditorMediaPreviewConsumed,
  isEditMode
}: MapNoteSlotProps) {
  const msg = useMessages();
  return (
    <ChromeNoteSlot
      kind={kind}
      onClose={onClose}
      appearance={appearance}
      motionAnchor={motionAnchor}
      dismissIgnoreRefs={kind === 'preview' ? [toolbarRef, toolbarPanelRef, markerPaneRef] : [toolbarRef]}
      resolve={(slotKind) => {
        const pagePad = compactViewport ? '0.5rem' : '1rem';
        const previewLeft = `calc(var(--workspace-ui-left-inset, 0px) + ${pagePad})`;
        if (slotKind === 'editor') {
          return noteEditorSlot(compactViewport, contentSurfaceStyle, {
            ...editorControls,
            isOpen: true,
            onSave,
            onDelete,
            initialNote: editingNote || {},
            isNewNote: !!editingNote?.id && !notes.some(note => note.id === editingNote.id),
            autoOpenCamera,
            initialMediaPreviewRequest: editorMediaPreviewRequest,
            onInitialMediaPreviewConsumed: onEditorMediaPreviewConsumed,
            onSwitchToBoardView: onSwitchToBoardView ? coords => onSwitchToBoardView(coords, mapInstance ?? undefined) : undefined,
            themeColor,
            mapUiChromeOpacity,
            mapUiChromeBlurPx,
            chromeAppearance: appearance
          }, msg);
        }

        return {
          backdropLabel: msg("关闭预览"),
          'aria-label': msg("便签预览"),
          className: 'flex min-h-0 flex-col',
          style: compactViewport
            ? {
                // 窄屏详情与其它工作抽屉保持相同的初始停靠高度；外壳会接管左右与底部安全区。
                height: 'min(64dvh, calc(100dvh - 1rem))',
                maxHeight: 'min(64dvh, calc(100dvh - 1rem))',
                ...contentSurfaceStyle
              }
            : {
                top: menuTop ?? 56,
                left: previewLeft,
                width: 'min(20rem, calc(100vw - 1rem))',
                // 详情卡最多延伸到视口底部，并保留与页面边缘一致的外边距。
                height: 'auto',
                maxHeight: `calc(100dvh - ${menuTop ?? 56}px - ${pagePad})`,
                ...contentSurfaceStyle
              },
          children: selectedNote ? (
            <NotePreviewCard
              hosted
              note={selectedNote}
              onToggleSelection={onToggleSelection}
              currentImageIndex={currentImageIndex}
              onImageIndexChange={onImageIndexChange}
              chromeSurfaceStyle={contentSurfaceStyle}
              chromeAppearance={appearance}
              onOpenEditor={canModifyNote(selectedNote) ? onOpenSelectedNote : undefined}
              onOpenMediaEditor={canModifyNote(selectedNote) ? onOpenSelectedMedia : undefined}
              onDelete={isEditMode && canModifyNote(selectedNote) ? onDelete : undefined}
              onFocusMap={(note) => {
                if (!mapInstance) return;
                mapInstance.flyTo(
                  [note.coords.lat, note.coords.lng],
                  NOTE_LOCATION_NAVIGATION_ZOOM,
                  mapMotionOptions(0.9)
                );
              }}
            />
          ) : null
        };
      }}
    />
  );
}
