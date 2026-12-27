import { useEffect, useCallback, useMemo } from 'react';
import { Tag } from '../../types';
import { generateId, parseNoteContent } from '../../utils';
import { useNoteDraft } from '../hooks/useNoteDraft';
import type { NoteEditorOptions } from '../NoteEditor';
import type { EditorSession } from './useEditorSession';
import type { EditorMedia } from './useEditorMedia';

export function useEditorActions(
  options: NoteEditorOptions,
  session: EditorSession,
  mediaState: EditorMedia
) {
  const { initialNote, isOpen, onClose, onSaveClose, onRequestSave, saving, saveDraftRef, hasUnsavedChangesRef,
    onSave, isNewNote, onDelete } = options;
  const { setShowEmojiPicker, setDeleteConfirmOpen, setDeleteConfirming, dismissTimeRangePanelRef,
    isCompactMode, setTags, setIsAddingTag, setEditingTagId, setNewTagLabel, setNewTagColor, effectiveEmoji
    } = session;
  const { text, isFavorite, startYear, endYear, tags, editingTagId, newTagLabel, newTagColor } =
    session.noteState;
  const { mediaItems, persistMediaForSave } = mediaState.media;
  const { stickerSize } = mediaState.preview;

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

  const imageWidth = stickerSize?.width ?? initialNote?.imageWidth;
  const imageHeight = stickerSize?.height ?? initialNote?.imageHeight;
  const draft = useMemo(() => ({
    text, emoji: effectiveEmoji, tags, isFavorite, startYear, endYear,
    imageWidth, imageHeight, media: mediaItems
  }), [text, effectiveEmoji, tags, isFavorite, startYear, endYear, imageWidth, imageHeight, mediaItems]);
  const { handleSave, isDiscardableDraft } = useNoteDraft({
    initialNote, isOpen, isNewNote, compact: isCompactMode, draft,
    persistMedia: persistMediaForSave,
    onSave, onDelete, onClose, onSaveClose, saveDraftRef, hasUnsavedChangesRef
  });

  const requestSave = () => {
    if (saving) return;
    dismissOverlays();
    if (onRequestSave) void onRequestSave();
    else void handleSave();
  };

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
    }
  }, [isOpen]);

  return {
    dismissOverlays, dismissOverlaysExceptTime, registerTimeRangeDismiss,
    openEmojiPicker, handleSaveTag, handleEditTag, handleCancelTagEdit, removeTag, displayTitle,
    handleSave, isDiscardableDraft, requestSave, deleteTitleHint, openDeleteConfirm, executeDeleteNote
  };
}

export type EditorActions = ReturnType<typeof useEditorActions>;
