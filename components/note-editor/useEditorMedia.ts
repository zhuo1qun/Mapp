import { useDownloadConfirmation } from '../ui/DownloadDialog';
import { useEditorMediaPreview } from '../hooks/useImageEditing';
import { useState, useEffect, useRef } from 'react';
import { useMediaHandler } from '../hooks/useMediaHandler';
import type { NoteEditorOptions } from '../NoteEditor';
import type { EditorSession } from './useEditorSession';

export function useEditorMedia(
  options: NoteEditorOptions,
  session: EditorSession
) {
  const { initialNote, isOpen, onCanvasMediaDetailOpenChange, autoOpenCamera, initialMediaPreviewRequest,
    onInitialMediaPreviewConsumed } = options;
  const { isCanvasWindow, textareaRef, richPasteHandlerRef, setText, insertTextAtEditorSelection } =
    session;
  const { text } = session.noteState;

  const download = useDownloadConfirmation(isOpen);

  const media = useMediaHandler({
    confirmDownload: download.ask,
    initialNote,
    isOpen,
    text,
    setText,
    textareaRef,
    insertTextAtSelection: insertTextAtEditorSelection
  });
  const { handlePaste } = media;
  richPasteHandlerRef.current = handlePaste;
  const preview = useEditorMediaPreview(media, {
    isOpen, noteId: initialNote?.id, isCanvasWindow, initialMediaPreviewRequest,
    onInitialMediaPreviewConsumed, onCanvasMediaDetailOpenChange
  });

  const [mediaOverlay, setMediaOverlay] = useState<'camera' | 'sketch' | null>(null);
  const autoCameraConsumedRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      setMediaOverlay(null);
      autoCameraConsumedRef.current = false;
      return;
    }
    // 拍照新建：编辑器打开后只自动进入一次取景，关掉后不反复弹出
    if (autoOpenCamera && !autoCameraConsumedRef.current) {
      autoCameraConsumedRef.current = true;
      setMediaOverlay('camera');
    }
  }, [isOpen, autoOpenCamera]);

  return {
    download, mediaOverlay, setMediaOverlay, media, preview
  };
}

export type EditorMedia = ReturnType<typeof useEditorMedia>;
