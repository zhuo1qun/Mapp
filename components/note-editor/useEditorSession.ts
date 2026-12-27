import { useMessages } from '../../utils/i18n';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { firstLineInputEmoji, resolveNoteEmoji } from '../../utils/note/textEmoji';
import { isNoteContentEmpty } from '../../utils/note/draftLifecycle';
import { useTiptapEditor } from '../hooks/useTiptapEditor';
import { useNoteState } from '../hooks/useNoteState';
import { mapChromeContentStyle } from '../../utils/map/mapChromeStyle';
import { type PointMapAction } from '../map/overlays/ExternalNavigationSheet';
import { useChromeAppearance } from '../ui/chromeAppearanceContext';
import type { NoteEditorOptions } from '../NoteEditor';

export function useEditorSession(
  options: NoteEditorOptions
) {
  const { initialNote, isOpen, isNewNote, mapUiChromeOpacity, mapUiChromeBlurPx, chromeAppearanceProp,
    animationAnchor, presentation, autoOpenCamera } = options;

  const msg = useMessages();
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
  const [mapAction, setMapAction] = useState<PointMapAction | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const richPasteHandlerRef = useRef<(event: ClipboardEvent) => void>(() => {});

  const dismissTimeRangePanelRef = useRef<() => void>(() => {});

  const {
    isCompactMode,
    noteState,
    setEmoji,
    setText,
    setIsFavorite,
    setStartYear,
    setEndYear,
    setTags,
    setIsAddingTag,
    setEditingTagId,
    setNewTagLabel,
    setNewTagColor
  } = useNoteState({ initialNote, isOpen });

  const { emoji, text } = noteState;
  const inputEmoji = useMemo(() => firstLineInputEmoji(text), [text]);
  const effectiveEmoji = useMemo(() => resolveNoteEmoji(text, emoji), [emoji, text]);

  useEffect(() => {
    if (inputEmoji) setShowEmojiPicker(false);
  }, [inputEmoji]);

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

  return {
    msg, chromeAppearance, isCanvasWindow, motionAnchor, showEmojiPicker, setShowEmojiPicker,
    deleteConfirmOpen, setDeleteConfirmOpen, editorChromeStyle, deleteConfirming, setDeleteConfirming,
    mapAction, setMapAction, textareaRef, richPasteHandlerRef, dismissTimeRangePanelRef, isCompactMode,
    setEmoji, setText, setIsFavorite, setStartYear, setEndYear, setTags, setIsAddingTag, setEditingTagId,
    setNewTagLabel, setNewTagColor, inputEmoji, effectiveEmoji, editor, insertTextAtEditorSelection,
    noteState
  };
}

export type EditorSession = ReturnType<typeof useEditorSession>;
