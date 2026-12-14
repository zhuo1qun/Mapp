import React, { Suspense, lazy, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Note, Tag } from '../types';
import { THEME_COLOR } from '../constants';
import { generateId, parseNoteContent } from '../utils';
import { buildEditorModel, fromEditorModel } from '../utils/note/editorModel';
import { firstLineInputEmoji, resolveNoteEmoji } from '../utils/note/textEmoji';
import { isNoteContentEmpty, submitNoteDraft, type NoteDraftOutcome } from '../utils/note/draftLifecycle';
import { useTiptapEditor } from './hooks/useTiptapEditor';
import { useNoteState } from './hooks/useNoteState';
import { useMediaHandler } from './hooks/useMediaHandler';
import { NoteHeader } from './note-editor/NoteHeader';
import { ContentSection } from './note-editor/ContentSection';
import { PropertySection } from './note-editor/PropertySection';
import { MediaSection } from './note-editor/MediaSection';
import { MetadataSection } from './note-editor/MetadataSection';
import { NOTE_LOCATION_NAVIGATION_ZOOM, NoteLocationPreview } from './note-editor/NoteLocationPreview';
import { Camera, Image as ImageIcon, PenTool, Minus, Smile } from 'lucide-react';
import { blobToDataUrl } from '../utils/persistence/imageAssetStore';
import {
  NOTE_EDITOR_ADD_PILL_ACTIVE,
  NOTE_EDITOR_ADD_PILL_CLASS,
  NOTE_EDITOR_ADD_PILL_IDLE,
  NoteEditorAddPillLabel
} from './note-editor/addPillStyles';
import { DeleteConfirmDialog } from './ui/DeleteConfirmDialog';
import {
  DEFAULT_MAP_UI_CHROME_BLUR_PX,
  DEFAULT_MAP_UI_CHROME_OPACITY,
  mapChromeContentStyle,
  type MapChromeAppearance
} from '../utils/map/mapChromeStyle';
import {
  hasNavigableGpsCoords
} from '../utils/map/openExternalNavigation';
import { ExternalNavigationSheet } from './map/overlays/ExternalNavigationSheet';
import { ChromePresence } from './ui/ChromeSheetPresence';
import { CHROME_DIALOG_SURFACE_SHELL_CLASS } from './ui/ChromeDialogSurface';
import { useChromeAppearance } from './ui/chromeAppearanceContext';
import { fitBoardMediaDimensions } from '../utils/board/boardPlacement';
import { loadCameraResource, loadDrawingResource, loadMediaDetailResource } from '../utils/resources/featureResources';
import { ensureNoteMediaSynced } from '../utils/persistence/noteMediaSync';

const LazyDrawingCanvas = lazy(async () => {
  const module = await loadDrawingResource();
  return { default: module.DrawingCanvas };
});
const LazyCameraCaptureDialog = lazy(async () => {
  const module = await loadCameraResource();
  return { default: module.CameraCaptureDialog };
});
const LazyMediaDetailWindow = lazy(async () => {
  const module = await loadMediaDetailResource();
  return { default: module.MediaDetailWindow };
});
const LazyEmojiPicker = lazy(async () => {
  const module = await import('./note-editor/EmojiPicker');
  return { default: module.EmojiPicker };
});

export interface NoteEditorProps {
  initialNote?: Partial<Note>;
  isOpen: boolean;
  onClose: () => void;
  /** 保存成功后的关闭路径；可与取消草稿的关闭过渡不同。 */
  onSaveClose?: () => void;
  /** 仅点击编辑器外部时触发；用于先询问是否保存。 */
  onRequestOutsideClose?: () => void;
  /** 供记录切换等场景先提交当前草稿、但不关闭编辑器。 */
  saveDraftRef?: React.MutableRefObject<(() => Promise<NoteDraftOutcome>) | null>;
  /** 点击外部关闭前，供窗口宿主同步判断当前编辑会话是否有未保存修改。 */
  hasUnsavedChangesRef?: React.MutableRefObject<boolean>;
  onSave: (note: Partial<Note>) => void | Promise<void>;
  /** 调用方尚未把这条便签写入项目数据。 */
  isNewNote?: boolean;
  onDelete?: (noteId: string) => void | Promise<void>;
  onSwitchToMapView?: (coords?: { lat: number; lng: number; zoom?: number }) => void;
  onSwitchToBoardView?: (coords?: { x: number; y: number }, mapInstance?: any) => void;
  themeColor?: string;
  /** 编辑器自行使用这组全局「界面外观」参数生成表面，不依赖调用方传入样式对象。 */
  mapUiChromeOpacity?: number;
  mapUiChromeBlurPx?: number;
  /** 深色玻璃面板；不传则跟随主题设置的暗色模式（卫星底图在 Mapping 页强制暗色）。 */
  chromeAppearance?: MapChromeAppearance;
  /** 视口坐标中的点位锚点；存在时编辑器像从该点位展开、收回。 */
  animationAnchor?: { x: number; y: number };
  /** 宽屏 Table 可把编辑器作为画布节点并列摆放，而不是覆盖整个工作区。 */
  presentation?: 'modal' | 'canvas-window';
  /** Table 中的位置预览与 Mapping 采用相同的底图类型。 */
  mapStyleId?: string;
  /** 宽屏 Table 用它同步媒体详情窗口与横向导航的位置。 */
  onCanvasMediaDetailOpenChange?: (open: boolean, shouldFocus?: boolean) => void;
  /** 为 false 时只渲染内容，由地图便签槽提供 ChromeWindow。 */
  shell?: boolean;
  /**
   * 打开编辑器时自动进入拍照取景（对标涂鸦 overlay）。
   * 用于「拍照新建点位」：先落临时图钉再开编辑器拍照挂媒体。
   */
  autoOpenCamera?: boolean;
  /** 从外部详情卡指定本次打开后自动展开的媒体。 */
  initialMediaPreviewRequest?: { key: number; index: number } | null;
  onInitialMediaPreviewConsumed?: () => void;
}

export const NoteEditor: React.FC<NoteEditorProps> = ({
  initialNote,
  isOpen,
  onClose,
  onSaveClose,
  onRequestOutsideClose,
  saveDraftRef,
  hasUnsavedChangesRef,
  onSave,
  isNewNote = false,
  onDelete,
  onSwitchToMapView,
  onSwitchToBoardView,
  themeColor = THEME_COLOR,
  mapUiChromeOpacity = DEFAULT_MAP_UI_CHROME_OPACITY,
  mapUiChromeBlurPx = DEFAULT_MAP_UI_CHROME_BLUR_PX,
  chromeAppearance: chromeAppearanceProp,
  animationAnchor,
  presentation = 'modal',
  mapStyleId = 'carto-light-nolabels',
  onCanvasMediaDetailOpenChange,
  shell = true,
  autoOpenCamera = false,
  initialMediaPreviewRequest,
  onInitialMediaPreviewConsumed
}) => {
  const chromeAppearance = useChromeAppearance(chromeAppearanceProp);
  const isCanvasWindow = presentation === 'canvas-window';
  // 关闭时父级可能已清掉选中便签，须保留打开瞬间的锚点以完成回收动画。
  const [activeAnimationAnchor, setActiveAnimationAnchor] = useState<{ x: number; y: number } | null>(null);
  // 打开首帧直接取调用方的锚点，避免先播放一帧通用对话框渐显动画。
  const motionAnchor = animationAnchor ?? activeAnimationAnchor;
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  // 编辑器是材质的唯一所有者：窗口及其内部的二级浮层均由相同参数生成。
  // 不再依赖各视图拼出 panelChromeStyle，避免其中一个入口漏传后退回默认白底。
  const editorChromeStyle = useMemo(
    () =>
      mapChromeContentStyle(
        mapUiChromeOpacity,
        mapUiChromeBlurPx,
        chromeAppearance
      ),
    [chromeAppearance, mapUiChromeBlurPx, mapUiChromeOpacity]
  );
  useEffect(() => {
    if (isOpen && animationAnchor) setActiveAnimationAnchor(animationAnchor);
  }, [animationAnchor?.x, animationAnchor?.y, isOpen]);
  const [deleteConfirming, setDeleteConfirming] = useState(false);
  const [navSheetOpen, setNavSheetOpen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const richPasteHandlerRef = useRef<(event: ClipboardEvent) => void>(() => {});

  const [startYear, setStartYear] = useState<number | undefined>(initialNote?.startYear);
  const [endYear, setEndYear] = useState<number | undefined>(initialNote?.endYear);
  const dismissTimeRangePanelRef = useRef<() => void>(() => {});

  const {
    isCompactMode,
    noteState,
    setEmoji,
    setText,
    setIsFavorite,
    setTags,
    setIsAddingTag,
    setEditingTagId,
    setNewTagLabel,
    setNewTagColor
  } = useNoteState({ initialNote, isOpen });

  const {
    emoji,
    text,
    isFavorite,
    tags,
    isPreviewMode,
    isAddingTag,
    editingTagId,
    newTagLabel,
    newTagColor
  } = noteState;
  const inputEmoji = useMemo(() => firstLineInputEmoji(text), [text]);
  const effectiveEmoji = useMemo(() => resolveNoteEmoji(text, emoji), [emoji, text]);

  useEffect(() => {
    if (inputEmoji) setShowEmojiPicker(false);
  }, [inputEmoji]);

  useEffect(() => {
    if (!isOpen) return;
    setStartYear(initialNote?.startYear);
    setEndYear(initialNote?.endYear);
  }, [initialNote?.id, isOpen]);

  const { editor } = useTiptapEditor({
    noteId: initialNote?.id,
    content: text,
    onMarkdownChange: setText,
    onImagePaste: (event) => richPasteHandlerRef.current(event)
  });
  const autoFocusNewTextRef = useRef<string | null>(null);
  const shouldAutoFocusNewText =
    isNewNote && !autoOpenCamera && isNoteContentEmpty(initialNote ?? {});

  /**
   * 空白的新草稿没有可浏览的内容，直接把光标放进正文；
   * 已有内容、媒体草稿以及「拍照新建」均维持原先不抢焦点的打开行为。
   */
  useEffect(() => {
    if (!isOpen) {
      autoFocusNewTextRef.current = null;
      return;
    }
    if (!shouldAutoFocusNewText || !editor) return;

    const noteKey = initialNote?.id ?? '__new-note__';
    if (autoFocusNewTextRef.current === noteKey) return;
    const frame = requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      editor.commands.focus('end');
      autoFocusNewTextRef.current = noteKey;
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, initialNote?.id, isOpen, shouldAutoFocusNewText]);

  const insertTextAtEditorSelection = useCallback(
    (value: string) => {
      if (!value || !editor) return;
      const { from, to } = editor.state.selection;
      editor.view.dispatch(editor.state.tr.insertText(value, from, to).scrollIntoView());
      editor.commands.focus();
    },
    [editor]
  );

  const color = '#FFFFFF';

  const {
    mediaItems,
    displaySrcs,
    reorderMedia,
    removeMediaAt,
    images,
    setImages,
    imageRefs,
    sketch,
    appendSketch,
    appendDisplayImages,
    isProcessingImages,
    isResolvingMedia,
    handleImageUpload,
    handlePaste,
    handleDropImages,
    removeImage,
    removeSketch,
    applyLassoSticker,
    applyAutoBackgroundRemoval,
    setImageVariantEnabled,
    loadOriginalImageSrc,
    persistMediaForSave,
    materializeRemoteAt,
    rotateMediaCounterClockwise,
    replaceMediaWithLocalBlob,
    isVariantAppliedAt,
    previewImage,
    setPreviewImage,
    previewImageIndex,
    setPreviewImageIndex
  } = useMediaHandler({
    initialNote,
    isOpen,
    text,
    setText,
    textareaRef,
    insertTextAtSelection: insertTextAtEditorSelection
  });
  richPasteHandlerRef.current = handlePaste;
  const consumedMediaPreviewRequestRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen || !initialMediaPreviewRequest) return;
    if (consumedMediaPreviewRequestRef.current === initialMediaPreviewRequest.key) return;
    const index = Math.min(initialMediaPreviewRequest.index, displaySrcs.length - 1);
    if (index < 0 || !displaySrcs[index]) return;
    consumedMediaPreviewRequestRef.current = initialMediaPreviewRequest.key;
    setPreviewImageIndex(index);
    setPreviewImage(displaySrcs[index]);
    onInitialMediaPreviewConsumed?.();
  }, [
    displaySrcs,
    initialMediaPreviewRequest,
    isOpen,
    onInitialMediaPreviewConsumed,
    setPreviewImage,
    setPreviewImageIndex
  ]);

  const [isSketching, setIsSketching] = useState(false);
  const [isCapturingPhoto, setIsCapturingPhoto] = useState(false);
  const mediaOverlayActive = isSketching || isCapturingPhoto;
  const autoCameraConsumedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      setIsSketching(false);
      setIsCapturingPhoto(false);
      autoCameraConsumedRef.current = false;
      return;
    }
    // 拍照新建：编辑器打开后只自动进入一次取景，关掉后不反复弹出
    if (autoOpenCamera && !autoCameraConsumedRef.current) {
      autoCameraConsumedRef.current = true;
      setIsSketching(false);
      setIsCapturingPhoto(true);
    }
  }, [isOpen, autoOpenCamera]);

  const [lassoIndex, setLassoIndex] = useState<number | null>(null);
  const [lassoSourceSrc, setLassoSourceSrc] = useState<string | null>(null);
  const [cropBusy, setCropBusy] = useState(false);
  const [autoRemoveStatus, setAutoRemoveStatus] = useState<string | null>(null);
  const [remoteAccessRequest, setRemoteAccessRequest] = useState<{
    index: number;
    url: string;
    action: 'auto' | 'lasso';
  } | null>(null);
  const [remoteAccessBusy, setRemoteAccessBusy] = useState(false);
  const [remoteAccessError, setRemoteAccessError] = useState<string | null>(null);
  const [stickerSize, setStickerSize] = useState<{ width: number; height: number } | null>(null);
  const [canvasMediaDetailDismissed, setCanvasMediaDetailDismissed] = useState(false);
  const hasExplicitMediaPreview = !!previewImage && displaySrcs.length > 0;
  // Table 首张媒体随记录出现，但只有用户点缩略图时才移动画布到详情窗。
  const showInitialCanvasMediaDetail =
    isCanvasWindow && !canvasMediaDetailDismissed && displaySrcs.length > 0;
  const mediaDetailOpen =
    isOpen &&
    (hasExplicitMediaPreview || showInitialCanvasMediaDetail || (lassoIndex != null && !!lassoSourceSrc));
  const canvasMediaDetailOpen = isCanvasWindow && mediaDetailOpen;

  useEffect(() => {
    setCanvasMediaDetailDismissed(false);
  }, [initialNote?.id, isOpen]);

  useEffect(() => {
    setAutoRemoveStatus(null);
  }, [initialNote?.id, previewImageIndex]);

  useEffect(() => {
    onCanvasMediaDetailOpenChange?.(
      canvasMediaDetailOpen,
      canvasMediaDetailOpen && hasExplicitMediaPreview
    );
  }, [canvasMediaDetailOpen, hasExplicitMediaPreview, onCanvasMediaDetailOpenChange]);

  useEffect(
    () => () => onCanvasMediaDetailOpenChange?.(false),
    [onCanvasMediaDetailOpenChange]
  );

  const updateCursorPosition = useCallback(() => {
    if (!textareaRef.current) return;
  }, []);

  const emojiAnchorRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const dismissOverlays = useCallback(() => {
    setShowEmojiPicker(false);
    dismissTimeRangePanelRef.current();
  }, []);

  const dismissOverlaysExceptTime = useCallback(() => {
    setShowEmojiPicker(false);
    setIsAddingTag(false);
    setEditingTagId(null);
    setNewTagLabel('');
  }, [setIsAddingTag, setEditingTagId, setNewTagLabel]);

  const registerTimeRangeDismiss = useCallback((fn: () => void) => {
    dismissTimeRangePanelRef.current = fn;
  }, []);

  const openEmojiPicker = useCallback(() => {
    setIsAddingTag(false);
    setEditingTagId(null);
    setNewTagLabel('');
    dismissTimeRangePanelRef.current();
    setShowEmojiPicker((open) => !open);
  }, [setIsAddingTag, setEditingTagId, setNewTagLabel]);

  const handleSaveTag = () => {
    if (newTagLabel.trim()) {
      if (editingTagId) {
        setTags(tags.map((t) => (t.id === editingTagId ? { ...t, label: newTagLabel.trim(), color: newTagColor } : t)));
        setEditingTagId(null);
      } else {
        const newTag: Tag = {
          id: generateId(),
          label: newTagLabel.trim(),
          color: newTagColor
        };
        setTags([...tags, newTag]);
      }
      setNewTagLabel('');
      setIsAddingTag(false);
    } else {
      setNewTagLabel('');
      setIsAddingTag(false);
      setEditingTagId(null);
    }
  };

  const handleEditTag = (tag: Tag) => {
    setEditingTagId(tag.id);
    setNewTagLabel(tag.label);
    setNewTagColor(tag.color);
    setIsAddingTag(false);
  };

  const handleCancelTagEdit = () => {
    setNewTagLabel('');
    setIsAddingTag(false);
    setEditingTagId(null);
  };

  const removeTag = (id: string) => {
    setTags(tags.filter((t) => t.id !== id));
  };

  const displayTitle = useMemo(() => parseNoteContent(text || '').title || undefined, [text]);

  const getCurrentNoteData = (persisted?: {
    media: import('../types').NoteMediaItem[];
    images: string[];
    imageRefs: import('../types').NoteImageRef[] | undefined;
    sketch?: string;
  }): Partial<Note> => {
    const media = persisted?.media;
    const persistImages =
      persisted?.images ||
      (imageRefs.length > 0 && imageRefs.every((r) => r.assetId && r.assetId.startsWith('img-'))
        ? imageRefs.map((r) => r.assetId)
        : images || []);
    const persistRefs =
      persisted?.imageRefs || imageRefs.filter((r) => r.assetId && r.assetId.startsWith('img-'));
    const persistSketch =
      persisted?.sketch !== undefined
        ? persisted.sketch
        : sketch && sketch.startsWith('img-')
          ? sketch
          : sketch === ''
            ? undefined
            : sketch;

    const model = buildEditorModel({
      text,
      emoji: isCompactMode ? '' : effectiveEmoji,
      tags: isCompactMode ? [] : tags,
      startYear,
      endYear,
      images: persistImages,
      imageRefs: persistRefs,
      sketch: persistSketch,
      id: initialNote?.id,
      createdAt: initialNote?.createdAt
    });

    const first = media?.[0];
    const firstCrop =
      first?.variantId && first.variantEnabled !== false
        ? true
        : imageRefs[0]?.variantId && imageRefs[0].variantEnabled !== false;

    // 首项裁剪只影响 Board 贴纸呈现；variant 保持 standard，以保留 mapping 点位
    return fromEditorModel(model, {
      coords: initialNote?.coords,
      boardX: initialNote?.boardX,
      boardY: initialNote?.boardY,
      isInitialPosition: initialNote?.isInitialPosition,
      unplacedOrder: initialNote?.unplacedOrder,
      groupId: initialNote?.groupId,
      groupName: initialNote?.groupName,
      groupIds: initialNote?.groupIds,
      groupNames: initialNote?.groupNames,
      variant: firstCrop ? 'standard' : initialNote?.variant || 'standard',
      imageWidth: stickerSize?.width ?? initialNote?.imageWidth,
      imageHeight: stickerSize?.height ?? initialNote?.imageHeight,
      noteGroupId: initialNote?.noteGroupId,
      isFavorite,
      imageRefs: persistRefs,
      sketch: persistSketch,
      media,
      fontSize: 3,
      isBold: false,
      color: '#FFFFFF'
    });
  };

  const isDiscardableDraft = isNoteContentEmpty({
    text,
    emoji: effectiveEmoji,
    tags,
    startYear,
    endYear,
    images,
    imageRefs,
    sketch,
    media: mediaItems,
  }, isCompactMode);

  const initialDraftSignature = useMemo(() => {
    const initial = initialNote ?? {};
    const synced = ensureNoteMediaSynced({
      ...(initial as Note),
      images: initial.images || [],
      imageRefs: initial.imageRefs,
      sketch: initial.sketch,
      media: initial.media
    });
    return JSON.stringify({
      text: initial.text || '',
      emoji: resolveNoteEmoji(initial.text || '', initial.emoji || ''),
      favorite: initial.isFavorite ?? false,
      tags: initial.tags || [],
      startYear: initial.startYear ?? null,
      endYear: initial.endYear ?? null,
      imageWidth: initial.imageWidth ?? null,
      imageHeight: initial.imageHeight ?? null,
      media: (synced.media || []).map((item) => ({
        kind: item.kind,
        assetId: item.assetId,
        source: item.source?.kind === 'remote'
          ? { kind: 'remote', url: item.source.url, cachedAssetId: item.source.cachedAssetId ?? null }
          : item.source?.kind === 'local' ? { kind: 'local' } : null,
        variantId: item.variantId ?? null,
        variantEnabled: item.variantEnabled !== false
      }))
    });
  }, [initialNote]);

  const currentDraftSignature = useMemo(() => JSON.stringify({
    text,
    emoji: effectiveEmoji,
    favorite: isFavorite,
    tags,
    startYear: startYear ?? null,
    endYear: endYear ?? null,
    imageWidth: stickerSize?.width ?? initialNote?.imageWidth ?? null,
    imageHeight: stickerSize?.height ?? initialNote?.imageHeight ?? null,
    media: mediaItems.map((item) => ({
      kind: item.kind,
      assetId: item.assetId,
      source: item.source?.kind === 'remote'
        ? { kind: 'remote', url: item.source.url, cachedAssetId: item.source.cachedAssetId ?? null }
        : item.source?.kind === 'local' ? { kind: 'local' } : null,
      variantId: item.variantId ?? null,
      variantEnabled: item.variantEnabled !== false
    }))
  }), [
    effectiveEmoji,
    endYear,
    initialNote?.imageHeight,
    initialNote?.imageWidth,
    isFavorite,
    mediaItems,
    startYear,
    stickerSize?.height,
    stickerSize?.width,
    tags,
    text
  ]);

  const draftBaselineRef = useRef<{ noteId: string; signature: string } | null>(null);
  const draftNoteId = initialNote?.id ?? '__new-note__';
  if (!isOpen) {
    draftBaselineRef.current = null;
    if (hasUnsavedChangesRef) hasUnsavedChangesRef.current = false;
  } else {
    if (!draftBaselineRef.current || draftBaselineRef.current.noteId !== draftNoteId) {
      draftBaselineRef.current = { noteId: draftNoteId, signature: initialDraftSignature };
    }
    if (hasUnsavedChangesRef) {
      hasUnsavedChangesRef.current = currentDraftSignature !== draftBaselineRef.current.signature;
    }
  }

  const handleSave = async (closeAfterSave = true): Promise<NoteDraftOutcome> => {
    const persisted = await persistMediaForSave();
    const noteData = getCurrentNoteData(persisted);

    if (!noteData.images) {
      noteData.images = persisted.images || images || [];
    }
    if (!noteData.media) noteData.media = persisted.media;

    const outcome = await submitNoteDraft(noteData, { isNewNote, onSave, onDelete });

    if (closeAfterSave) {
      if (outcome === 'discarded') onClose();
      // 保存回调会更新父级项目状态；不要再延后一轮事件循环，否则刚重渲染的
      // 编辑器可能覆盖这次关闭请求，导致“完成”看似没有反应。
      else (onSaveClose ?? onClose)();
    }
    return outcome;
  };

  if (saveDraftRef) saveDraftRef.current = () => handleSave(false);

  useEffect(
    () => () => {
      if (saveDraftRef) saveDraftRef.current = null;
      if (hasUnsavedChangesRef) hasUnsavedChangesRef.current = false;
    },
    [hasUnsavedChangesRef, saveDraftRef]
  );

  const deleteTitleHint = useMemo(
    () => parseNoteContent(initialNote?.text || '').title || '无标题',
    [initialNote?.id, initialNote?.text]
  );

  const openDeleteConfirm = () => {
    dismissOverlays();
    setDeleteConfirmOpen(true);
  };

  const executeDeleteNote = async () => {
    if (!initialNote?.id || !onDelete) return;
    setDeleteConfirming(true);
    try {
      await Promise.resolve(onDelete(initialNote.id));
      setDeleteConfirmOpen(false);
      onClose();
    } finally {
      setDeleteConfirming(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setDeleteConfirmOpen(false);
      setDeleteConfirming(false);
      setLassoIndex(null);
      setLassoSourceSrc(null);
      setCropBusy(false);
      setAutoRemoveStatus(null);
      setStickerSize(null);
    }
  }, [isOpen]);

  const startLassoForIndex = useCallback(
    async (index: number) => {
      setAutoRemoveStatus(null);
      setCropBusy(true);
      try {
        const item = mediaItems[index];
        let src: string | null;
        if (item?.source?.kind === 'remote') {
          const local = await materializeRemoteAt(index);
          if (!local) {
            setRemoteAccessError(null);
            setRemoteAccessRequest({ index, url: item.source.url, action: 'lasso' });
            return;
          }
          src = local.dataUrl;
        } else {
          src = await loadOriginalImageSrc(index);
        }
        if (!src) return;
        setLassoSourceSrc(src);
        setLassoIndex(index);
      } finally {
        setCropBusy(false);
      }
    },
    [loadOriginalImageSrc, materializeRemoteAt, mediaItems]
  );

  const handleMaskEnabledChange = useCallback(
    async (enabled: boolean) => {
      const index = previewImageIndex;
      const item = mediaItems[index];
      if (!item?.variantId) return;

      setAutoRemoveStatus(null);
      setCropBusy(true);
      try {
        await setImageVariantEnabled(index, enabled);
        if (!enabled) setStickerSize(null);
      } finally {
        setCropBusy(false);
      }
    },
    [previewImageIndex, mediaItems, setImageVariantEnabled]
  );

  const handleRotateCounterClockwise = useCallback(async () => {
    setAutoRemoveStatus(null);
    setCropBusy(true);
    try {
      await rotateMediaCounterClockwise(previewImageIndex);
      setStickerSize(null);
      setAutoRemoveStatus('已逆时针旋转 90°');
    } finally {
      setCropBusy(false);
    }
  }, [previewImageIndex, rotateMediaCounterClockwise]);

  const handleAutoRemoveBackground = useCallback(async (
    index = previewImageIndex,
    localInput?: { assetId: string; imageSrc: string }
  ) => {
    setCropBusy(true);
    setAutoRemoveStatus('正在检查图片…');
    try {
      const dims = await applyAutoBackgroundRemoval(index, ({ status, progress }) => {
        if (status === 'checking') setAutoRemoveStatus('正在检查透明背景…');
        else if (status === 'downloading') {
          const percent = progress == null ? '' : ` ${Math.round(progress * 100)}%`;
          setAutoRemoveStatus(`首次使用，正在下载抠图模型${percent}`);
        } else if (status === 'processing') setAutoRemoveStatus('正在本机识别主体…');
        else setAutoRemoveStatus('正在保存抠图结果…');
      }, localInput);
      if (dims) setStickerSize(fitBoardMediaDimensions(dims.width, dims.height));
      setAutoRemoveStatus('自动蒙版已创建并应用');
    } catch (error) {
      console.error('Automatic background removal failed', error);
      const item = mediaItems[index];
      if (error instanceof Error && error.message === 'REMOTE_IMAGE_ACCESS_BLOCKED' && item?.source?.kind === 'remote') {
        setAutoRemoveStatus(null);
        setRemoteAccessError(null);
        setRemoteAccessRequest({ index, url: item.source.url, action: 'auto' });
      } else {
        setAutoRemoveStatus(error instanceof Error ? `抠图失败：${error.message}` : '抠图失败，请稍后重试');
      }
    } finally {
      setCropBusy(false);
    }
  }, [applyAutoBackgroundRemoval, mediaItems, previewImageIndex]);

  const recoverRemoteImage = useCallback(async (blob: Blob) => {
    const request = remoteAccessRequest;
    if (!request) return;
    setRemoteAccessBusy(true);
    setRemoteAccessError(null);
    try {
      const local = await replaceMediaWithLocalBlob(request.index, blob);
      setRemoteAccessRequest(null);
      if (request.action === 'lasso') {
        setLassoSourceSrc(local.dataUrl);
        setLassoIndex(request.index);
      } else {
        await handleAutoRemoveBackground(request.index, {
          assetId: local.assetId,
          imageSrc: local.dataUrl
        });
      }
    } catch (error) {
      setRemoteAccessError(error instanceof Error ? error.message : '无法读取这张图片');
    } finally {
      setRemoteAccessBusy(false);
    }
  }, [handleAutoRemoveBackground, remoteAccessRequest, replaceMediaWithLocalBlob]);

  const recoverRemoteImageFromClipboard = useCallback(async () => {
    try {
      if (!navigator.clipboard?.read) throw new Error('当前浏览器不支持直接读取图片剪贴板，请选择本地图片');
      const clipboardItems = await navigator.clipboard.read();
      for (const clipboardItem of clipboardItems) {
        const imageType = clipboardItem.types.find((type) => type.startsWith('image/'));
        if (!imageType) continue;
        await recoverRemoteImage(await clipboardItem.getType(imageType));
        return;
      }
      throw new Error('剪贴板里没有图片；请在原图上选择“复制图片”后重试');
    } catch (error) {
      setRemoteAccessError(error instanceof Error ? error.message : '无法读取剪贴板图片');
    }
  }, [recoverRemoteImage]);

  const emojiTrailingSlot = !isCompactMode ? (
    <div className="relative group">
      <button
        ref={emojiAnchorRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (inputEmoji) return;
          openEmojiPicker();
        }}
        disabled={Boolean(inputEmoji)}
        className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${
          showEmojiPicker || effectiveEmoji ? NOTE_EDITOR_ADD_PILL_ACTIVE : NOTE_EDITOR_ADD_PILL_IDLE
        } ${inputEmoji ? 'cursor-default opacity-70' : ''}`}
        title={inputEmoji ? '已使用标题第一行输入的 Emoji' : emoji ? '更换表情' : '添加表情'}
        aria-expanded={showEmojiPicker}
      >
        {effectiveEmoji ? (
          <span className="text-[1.05rem] leading-none select-none" role="img" aria-label="当前表情">
            {effectiveEmoji}
          </span>
        ) : (
          <>
            <NoteEditorAddPillLabel expanded={showEmojiPicker}>+ Emoji</NoteEditorAddPillLabel>
            <Smile size={14} strokeWidth={2} className="shrink-0" aria-hidden />
          </>
        )}
      </button>
      {emoji && !inputEmoji ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setEmoji('');
            setShowEmojiPicker(false);
          }}
          className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity z-10 border-0 cursor-pointer shadow-sm hover:bg-red-600"
          title="清除表情"
        >
          <Minus size={11} strokeWidth={2.5} />
        </button>
      ) : null}
      {showEmojiPicker ? (
        <Suspense fallback={null}>
          <LazyEmojiPicker
            isOpen
            anchorRef={emojiAnchorRef}
            onClose={() => setShowEmojiPicker(false)}
            onSelectEmoji={(e) => setEmoji(e)}
            panelChromeStyle={editorChromeStyle}
            chromeAppearance={chromeAppearance}
          />
        </Suspense>
      ) : null}
    </div>
  ) : null;

  const mediaActionsSlot = !isCompactMode ? (
    <div className="flex items-center gap-1 shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        multiple
        className="hidden"
        onChange={(e) => {
          dismissOverlays();
          handleImageUpload(e);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => {
          dismissOverlays();
          fileInputRef.current?.click();
        }}
        className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${NOTE_EDITOR_ADD_PILL_IDLE}`}
        title="添加图片"
      >
        <NoteEditorAddPillLabel>+ 图片</NoteEditorAddPillLabel>
        <ImageIcon size={14} strokeWidth={2} className="shrink-0" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => {
          dismissOverlays();
          setIsSketching(false);
          setIsCapturingPhoto(true);
        }}
        className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${isCapturingPhoto ? NOTE_EDITOR_ADD_PILL_ACTIVE : NOTE_EDITOR_ADD_PILL_IDLE}`}
        title="拍照"
      >
        <NoteEditorAddPillLabel>+ 拍照</NoteEditorAddPillLabel>
        <Camera size={14} strokeWidth={2} className="shrink-0" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => {
          dismissOverlays();
          setIsCapturingPhoto(false);
          setIsSketching(true);
        }}
        className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${isSketching ? NOTE_EDITOR_ADD_PILL_ACTIVE : NOTE_EDITOR_ADD_PILL_IDLE}`}
        title="添加涂鸦"
      >
        <NoteEditorAddPillLabel>+ 涂鸦</NoteEditorAddPillLabel>
        <PenTool size={14} strokeWidth={2} className="shrink-0" aria-hidden />
      </button>
    </div>
  ) : null;

  const propertySection = !isCompactMode ? (
    <PropertySection
      standalone={isCanvasWindow}
      startYear={startYear}
      endYear={endYear}
      onTimeChange={(next) => {
        setStartYear(next.startYear);
        setEndYear(next.endYear);
      }}
      themeColor={themeColor}
      panelChromeStyle={editorChromeStyle}
      chromeAppearance={chromeAppearance}
      active={isOpen}
      onProvideTimeDismiss={registerTimeRangeDismiss}
      tags={tags}
      editingTagId={editingTagId}
      isAddingTag={isAddingTag}
      newTagLabel={newTagLabel}
      newTagColor={newTagColor}
      setNewTagLabel={setNewTagLabel}
      setNewTagColor={setNewTagColor}
      onEditTag={handleEditTag}
      onRemoveTag={removeTag}
      onReorderTags={setTags}
      onSaveTag={handleSaveTag}
      onCancelTagEdit={handleCancelTagEdit}
      onStartAddTag={() => setIsAddingTag(true)}
      onDismissOverlays={dismissOverlays}
      onBeforeOpenTime={dismissOverlaysExceptTime}
      trailingSlot={emojiTrailingSlot}
    />
  ) : null;

  const mediaSection = !isCompactMode ? (
    <MediaSection
      standalone={isCanvasWindow}
      mediaItems={mediaItems}
      displaySrcs={displaySrcs}
      mediaLoading={isResolvingMedia}
      onReorder={reorderMedia}
      onPreview={(index) => {
        dismissOverlays();
        setCanvasMediaDetailDismissed(false);
        setPreviewImageIndex(index);
        setPreviewImage(displaySrcs[index] || null);
      }}
      onRemove={(index) => {
        dismissOverlays();
        removeMediaAt(index);
      }}
      onSaveRemoteCopy={materializeRemoteAt}
      onDismissOverlays={dismissOverlays}
      moreActionsSlot={mediaActionsSlot}
    />
  ) : null;

  const inlineLocationPreview = !isCanvasWindow && onSwitchToMapView ? (
    <NoteLocationPreview
      className="!h-full !w-full !aspect-auto"
      coords={initialNote?.coords}
      themeColor={themeColor}
      mapStyleId={mapStyleId}
      onOpenMap={
        hasNavigableGpsCoords(initialNote?.coords)
          ? () => {
              dismissOverlays();
              onSwitchToMapView({
                ...initialNote!.coords,
                zoom: NOTE_LOCATION_NAVIGATION_ZOOM
              });
            }
          : undefined
      }
    />
  ) : null;

  const renderLocationPreview = (phase: string, animateIndependently = true) => {
    if (!isCanvasWindow || isCompactMode) return null;

    return (
      <div
        data-table-canvas-window="editor-location"
        className={`note-editor-aux-panel ${animateIndependently ? `chrome-dialog-${phase}` : ''} map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} flex aspect-square flex-col overflow-hidden`}
        style={editorChromeStyle}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pt-2 pb-1">
          <span
            className="text-[11px] font-medium uppercase tracking-wide text-gray-400"
          >
            位置
          </span>
        </div>
        <div className="min-h-0 flex-1 px-3 pb-3">
          <NoteLocationPreview
            className="h-full !aspect-auto"
            coords={initialNote?.coords}
            themeColor={themeColor}
            mapStyleId={mapStyleId}
            onOpenMap={
              hasNavigableGpsCoords(initialNote?.coords)
                ? () => {
                    dismissOverlays();
                    onSwitchToMapView?.({
                      ...initialNote!.coords,
                      zoom: NOTE_LOCATION_NAVIGATION_ZOOM
                    });
                  }
                : undefined
            }
          />
        </div>
      </div>
    );
  };

  const editorMain = (
    <>
      {isSketching ? (
        <div className="absolute inset-0 z-50" onPointerDown={(e) => e.stopPropagation()}>
          <Suspense fallback={null}>
          <LazyDrawingCanvas
            backgroundColor={color}
            themeColor={themeColor}
            chromeAppearance={chromeAppearance}
            chromeSurfaceStyle={editorChromeStyle}
            onSave={(data) => {
              if (data && data !== '') appendSketch(data);
              setIsSketching(false);
            }}
            onCancel={() => setIsSketching(false)}
          />
          </Suspense>
        </div>
      ) : null}

      {isCapturingPhoto ? (
        <Suspense fallback={null}>
        <LazyCameraCaptureDialog
          open
          variant="overlay"
          themeColor={themeColor}
          chromeAppearance={chromeAppearance}
          chromeSurfaceStyle={editorChromeStyle}
          onClose={() => setIsCapturingPhoto(false)}
          onCapture={async (blob) => {
            const dataUrl = await blobToDataUrl(blob);
            appendDisplayImages([dataUrl]);
            setIsCapturingPhoto(false);
          }}
        />
        </Suspense>
      ) : null}

      <div
        className={`flex flex-col flex-1 h-full min-h-0 ${mediaOverlayActive ? 'invisible' : ''}`}
        style={{ zIndex: 10 }}
      >
        <NoteHeader
          themeColor={themeColor}
          title={displayTitle}
          isFavorite={isFavorite}
          onToggleFavorite={() => {
            dismissOverlays();
            setIsFavorite(!isFavorite);
          }}
          showUpgrade={false}
          onUpgrade={() => {}}
          showLocateBoard={
            !!(
              initialNote?.boardX !== undefined &&
              initialNote?.boardY !== undefined &&
              onSwitchToBoardView
            )
          }
          onLocateBoard={() => {
            dismissOverlays();
            const noteWidth = initialNote!.variant === 'image' ? initialNote!.imageWidth || 256 : 256;
            const noteHeight = initialNote!.variant === 'image' ? initialNote!.imageHeight || 256 : 256;
            const centerX = initialNote!.boardX! + noteWidth / 2;
            const centerY = initialNote!.boardY! + noteHeight / 2;
            onSwitchToBoardView?.({ x: centerX, y: centerY });
          }}
          showNavigateGo={hasNavigableGpsCoords(initialNote?.coords)}
          onNavigateGo={() => {
            if (!hasNavigableGpsCoords(initialNote?.coords)) return;
            setNavSheetOpen(true);
          }}
          onSave={() => {
            dismissOverlays();
            void handleSave();
          }}
          discardDraft={isDiscardableDraft}
          onDiscardDraft={() => {
            dismissOverlays();
            void handleSave();
          }}
        />

        {isProcessingImages && (
          <div className="px-4 py-2 text-sm text-blue-700 bg-blue-50/90 border border-blue-200/80 rounded-xl flex items-center gap-2 mx-4">
            <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin shrink-0" />
            正在处理图片…
          </div>
        )}

        <ContentSection
          isPreviewMode={isPreviewMode}
          text={text}
          onTextChange={setText}
          onPaste={handlePaste}
          onDropImages={handleDropImages}
          isProcessingImages={isProcessingImages}
          textareaRef={textareaRef}
          updateCursorPosition={updateCursorPosition}
          editor={editor}
          themeColor={themeColor}
          cornerOverlay={inlineLocationPreview}
        />

        {!isCanvasWindow ? propertySection : null}

        {!isCanvasWindow ? mediaSection : null}

        <MetadataSection
          id={initialNote?.id}
          createdAt={initialNote?.createdAt}
          coords={initialNote?.coords}
          mediaCount={mediaItems.length}
          showDelete={!!(initialNote?.id && onDelete)}
          onDeleteNote={
            initialNote?.id && onDelete
              ? () => {
                  dismissOverlays();
                  openDeleteConfirm();
                }
              : undefined
          }
          onDismissOverlays={dismissOverlays}
        />
      </div>
    </>
  );

  const editorOverlays = (
    <>
      {mediaDetailOpen ? (
      <Suspense fallback={null}>
      <LazyMediaDetailWindow
        images={displaySrcs}
        previewIndex={hasExplicitMediaPreview ? previewImageIndex : 0}
        open={mediaDetailOpen}
        onClose={() => {
          if (isCanvasWindow) setCanvasMediaDetailDismissed(true);
          setPreviewImage(null);
          setLassoIndex(null);
          setLassoSourceSrc(null);
          setRemoteAccessRequest(null);
          setRemoteAccessError(null);
        }}
        onChangeIndex={(idx) => {
          setRemoteAccessRequest(null);
          setRemoteAccessError(null);
          setPreviewImageIndex(idx);
          setPreviewImage(displaySrcs[idx] || null);
        }}
        themeColor={themeColor}
        hasMask={!!mediaItems[previewImageIndex]?.variantId}
        maskEnabled={isVariantAppliedAt(previewImageIndex)}
        onMaskEnabledChange={(enabled) => {
          void handleMaskEnabledChange(enabled);
        }}
        onStartLasso={() => {
          void startLassoForIndex(previewImageIndex);
        }}
        onRotateCounterClockwise={() => void handleRotateCounterClockwise()}
        cropBusy={cropBusy}
        lassoImageSrc={lassoIndex != null ? lassoSourceSrc : null}
        onBackFromLasso={() => {
          setLassoIndex(null);
          setLassoSourceSrc(null);
        }}
        onConfirmLasso={async (points) => {
          if (lassoIndex == null) return;
          const dims = await applyLassoSticker(lassoIndex, points);
          if (dims) {
            setStickerSize(fitBoardMediaDimensions(dims.width, dims.height));
          }
          setAutoRemoveStatus('套索蒙版已创建并应用');
          setLassoIndex(null);
          setLassoSourceSrc(null);
        }}
        onAutoRemoveBackground={handleAutoRemoveBackground}
        autoRemoveBusy={cropBusy && !!autoRemoveStatus && !autoRemoveStatus.startsWith('抠图完成') && !autoRemoveStatus.startsWith('抠图失败')}
        autoRemoveStatus={autoRemoveStatus}
        remoteAccessUrl={remoteAccessRequest?.url}
        remoteAccessBusy={remoteAccessBusy}
        remoteAccessError={remoteAccessError}
        onRecoverRemoteFromClipboard={recoverRemoteImageFromClipboard}
        onRecoverRemoteFromFile={recoverRemoteImage}
        onDismissRemoteAccess={() => {
          if (remoteAccessBusy) return;
          setRemoteAccessRequest(null);
          setRemoteAccessError(null);
        }}
        presentation={isCanvasWindow ? 'canvas-window' : 'modal'}
        panelChromeStyle={editorChromeStyle}
        chromeAppearance={chromeAppearance}
      />
      </Suspense>
      ) : null}

      <DeleteConfirmDialog
        open={deleteConfirmOpen}
        variant="note"
        titleHint={deleteTitleHint}
        confirming={deleteConfirming}
        onCancel={() => !deleteConfirming && setDeleteConfirmOpen(false)}
        onConfirm={executeDeleteNote}
        themeColor={themeColor}
        panelChromeStyle={editorChromeStyle}
      />
      {hasNavigableGpsCoords(initialNote?.coords) && initialNote?.coords ? (
        <ExternalNavigationSheet
          open={navSheetOpen}
          lat={initialNote.coords.lat}
          lng={initialNote.coords.lng}
          label={parseNoteContent(initialNote?.text || '').title || undefined}
          onClose={() => setNavSheetOpen(false)}
          panelChromeStyle={editorChromeStyle}
          chromeAppearance={chromeAppearance}
        />
      ) : null}
    </>
  );

  if (!shell) {
    return (
      <>
        <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col">{editorMain}</div>
        {editorOverlays}
      </>
    );
  }

  return (
    <ChromePresence open={isOpen} kind="dialog" exitDurationMs={280}>
      {(phase) => {
        const groupOwnsExitMotion = isCanvasWindow && phase === 'exiting';
        const panelPhaseClass = groupOwnsExitMotion ? '' : `chrome-dialog-${phase}`;
        return (
    <div
      data-workspace-modal
      className={isCanvasWindow
        ? `note-editor-canvas-window relative z-10 flex w-max shrink-0 items-start gap-3 touch-none cursor-auto ${groupOwnsExitMotion ? 'note-editor-canvas-window--exiting chrome-dialog-exiting pointer-events-none' : ''}`
        : `note-editor-overlay fixed inset-y-0 ui-workspace-overlay z-[1000] flex items-center justify-center p-4 ui-safe-dialog-padding touch-none cursor-auto ${phase === 'exiting' ? 'pointer-events-none' : ''}`}
      // Table 宽屏将这里当作一组并列画布窗口：只有实际面板拦截拖拽，
      // 列间和面板外的留白应继续落到画布，不能形成不可拖动的死区。
      onPointerDown={(e) => {
        if (!isCanvasWindow) e.stopPropagation();
      }}
      onPointerMove={(e) => {
        if (!isCanvasWindow) e.stopPropagation();
      }}
      onPointerUp={(e) => {
        if (!isCanvasWindow) e.stopPropagation();
      }}
      onWheel={(e) => e.stopPropagation()}
      onDragOver={(e) => e.stopPropagation()}
      onDragEnter={(e) => e.stopPropagation()}
      onDragLeave={(e) => e.stopPropagation()}
      onDrop={(e) => e.stopPropagation()}
    >
      {!isCanvasWindow ? (
        <div className="absolute inset-0" onClick={() => onRequestOutsideClose ? onRequestOutsideClose() : void handleSave()} style={{ zIndex: 1 }} />
      ) : null}

      <div className={`note-editor-shell note-editor-canvas-main relative z-10 flex flex-col items-end ${isCanvasWindow ? 'w-[min(38rem,calc(100vw-2rem))] shrink-0' : ''}`}>
        <div
          data-table-canvas-window={isCanvasWindow ? 'editor' : undefined}
          data-workspace-link-target={isCanvasWindow ? 'note-editor' : undefined}
          className={`note-editor-panel ${panelPhaseClass} ${
            motionAnchor ? `note-editor-panel--anchored ${groupOwnsExitMotion ? '' : `note-editor-panel--anchored-${phase}`}` : ''
          } map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} ${
            isCanvasWindow
              ? 'w-full max-w-full max-h-[calc(100dvh-8rem)]'
              : 'w-[500px] max-w-[min(95%,calc(100%-2rem))] max-h-[90vh] max-h-[90dvh]'
          } flex flex-col relative transition-colors duration-300 min-h-[300px] ${mediaOverlayActive ? 'min-h-[500px]' : ''}`}
          style={{
            ...editorChromeStyle,
            overflow: 'hidden',
            ...(motionAnchor
              ? ({
                  '--note-editor-anchor-x': `${motionAnchor.x}px`,
                  '--note-editor-anchor-y': `${motionAnchor.y}px`
                } as React.CSSProperties)
              : {})
          }}
          onDragOver={(e) => e.stopPropagation()}
          onDragEnter={(e) => e.stopPropagation()}
          onDragLeave={(e) => e.stopPropagation()}
          onDrop={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {editorMain}
        </div>
      </div>

      {isCanvasWindow && !isCompactMode ? (
        <div className="note-editor-canvas-side flex w-80 shrink-0 flex-col gap-3">
          <div
            data-table-canvas-window="editor-properties"
            className={`note-editor-aux-panel ${panelPhaseClass} map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} overflow-hidden`}
            style={editorChromeStyle}
          >
            {propertySection}
          </div>
          {renderLocationPreview(phase, !groupOwnsExitMotion)}
          <div
            data-table-canvas-window="editor-media"
            data-workspace-link-target="editor-media"
            className={`note-editor-aux-panel ${panelPhaseClass} map-chrome-content-${chromeAppearance} ${CHROME_DIALOG_SURFACE_SHELL_CLASS} overflow-hidden`}
            style={editorChromeStyle}
          >
            {mediaSection}
          </div>
        </div>
      ) : null}

      {editorOverlays}
    </div>
        );
      }}
    </ChromePresence>
  );
};
