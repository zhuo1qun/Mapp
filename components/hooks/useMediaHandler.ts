import { fetchImageBlob, measureImage, rotateImageLeft } from '../../utils/media/imageOperations';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Note, NoteMediaItem, NormPoint } from '../../types';
import { fileToBase64 } from '../../utils';
import {
  ensureAssetIdForKind, loadAssetOriginal, persistDraftMedia, resolveEditorMedia
} from '../../utils/persistence/editorMedia';
import { blobToDataUrl, isMediaRefId } from '../../utils/persistence/imageAssetStore';
import { isDisplayableImageSrc, isMediaItemCropActive } from '../../utils/persistence/mediaDisplay';
import {
  generateNoteMediaItemId,
  initialEditorMedia
} from '../../utils/persistence/noteMediaSync';
import { createLassoSticker } from '../../utils/media/createLassoSticker';
import { createAutoBackgroundRemovalSticker, type AutoMaskProgress } from '../../utils/media/autoBackgroundRemoval';
import { extractDroppedImageFiles } from '../../utils/media/dataTransferImages';
import { resolveVariantDisplayUrl } from '../../utils/media/imageMaskRender';

import type { ConfirmDownload } from '../../utils/resources/downloadRequest';

interface UseMediaHandlerArgs {
  confirmDownload: ConfirmDownload;
  initialNote?: Partial<Note>;
  isOpen: boolean;
  text: string;
  setText: (text: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  /** 富文本编辑器中，图文混合粘贴时将文字写回当前选区。 */
  insertTextAtSelection?: (text: string) => void;
}

export function useMediaHandler({
  confirmDownload,
  initialNote,
  isOpen,
  text,
  setText,
  textareaRef,
  insertTextAtSelection
}: UseMediaHandlerArgs) {
  const [mediaItems, setMediaItems] = useState<NoteMediaItem[]>(() => initialEditorMedia(initialNote).items);
  const [displaySrcs, setDisplaySrcs] = useState<string[]>(() =>
    mediaItems.map((item) => item.source?.kind === 'remote' ? item.source.url : '')
  );
  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const [isResolvingMedia, setIsResolvingMedia] = useState(false);


  const prevIsOpenRef = useRef(false);
  const prevNoteIdRef = useRef<string | undefined>(undefined);
  const prevChecksumRef = useRef('');
  const noteId = initialNote?.id;
  const loadGenRef = useRef(0);

  const noteMediaChecksum = useMemo(() => {
    const media = initialNote?.media;
    if (media?.length) {
      return media
        .map(
          (m) =>
            `${m.id}:${m.kind}:${m.assetId}>${m.variantId || ''}>${m.variantEnabled === false ? '0' : '1'}`
        )
        .join(';');
    }
    return [
      (initialNote?.images || []).join(','),
      (initialNote?.imageRefs || [])
        .map((r) => `${r.assetId}>${r.variantId || ''}>${r.variantEnabled === false ? '0' : '1'}`)
        .join(';'),
      initialNote?.sketch || ''
    ].join('|');
  }, [initialNote?.media, initialNote?.images, initialNote?.imageRefs, initialNote?.sketch]);

  const appendDisplayImages = useCallback((base64Images: string[]) => {
    if (base64Images.length === 0) return;
    setMediaItems((prev) => [
      ...prev,
      ...base64Images.map(() => ({
        id: generateNoteMediaItemId(),
        kind: 'image' as const,
        assetId: ''
      }))
    ]);
    setDisplaySrcs((prev) => [...prev, ...base64Images]);
  }, []);

  const appendSketch = useCallback((dataUrl: string) => {
    if (!dataUrl) return;
    setMediaItems((prev) => [
      ...prev,
      {
        id: generateNoteMediaItemId(),
        kind: 'sketch' as const,
        assetId: isMediaRefId(dataUrl) ? dataUrl : ''
      }
    ]);
    setDisplaySrcs((prev) => [...prev, dataUrl]);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      loadGenRef.current++;
      prevIsOpenRef.current = false;
      setIsResolvingMedia(false);
      return;
    }

    const openedNow = !prevIsOpenRef.current;
    const noteChanged = noteId !== prevNoteIdRef.current;
    const mediaChanged = noteMediaChecksum !== prevChecksumRef.current;
    prevIsOpenRef.current = true;
    prevNoteIdRef.current = noteId;
    prevChecksumRef.current = noteMediaChecksum;

    if (!(openedNow || noteChanged || mediaChanged)) return;

    const gen = ++loadGenRef.current;
    const { items, needsResolve } = initialEditorMedia(initialNote);
    setMediaItems(items);
    setDisplaySrcs(items.map((m) => m.source?.kind === 'remote' ? m.source.url : ''));
    if (!needsResolve) {
      setIsResolvingMedia(false);
      return;
    }

    setIsResolvingMedia(true);
    void (async () => {
      try {
        const srcs = await resolveEditorMedia(items);
        if (loadGenRef.current !== gen) return;
        setMediaItems(items);
        setDisplaySrcs(srcs);
      } catch (err) {
        console.error('Failed to resolve note media for editor', err);
        if (loadGenRef.current !== gen) return;
        setDisplaySrcs(items.map(() => ''));
      } finally {
        if (loadGenRef.current === gen) setIsResolvingMedia(false);
      }
    })();
  }, [noteId, isOpen, noteMediaChecksum, initialNote]);

  const reorderMedia = useCallback((nextItems: NoteMediaItem[]) => {
    const sources = new Map(mediaItems.map((item, i) => [item.id, displaySrcs[i]]));
    setDisplaySrcs(nextItems.map(item => sources.get(item.id) ?? ''));
    setMediaItems(nextItems);
  }, [mediaItems, displaySrcs]);

  const replaceMediaWithLocalBlob = useCallback(async (index: number, blob: Blob, signal?: AbortSignal) => {
    if (!blob.type.startsWith('image/')) throw new Error('所选内容不是图片');
    const dataUrl = await blobToDataUrl(blob);
    const assetId = await ensureAssetIdForKind(dataUrl, 'image');
    signal?.throwIfAborted();
    setMediaItems((prev) => prev.map((entry, i) => i === index ? {
      ...entry,
      assetId,
      source: { kind: 'local' as const },
      variantId: undefined,
      variantEnabled: undefined
    } : entry));
    setDisplaySrcs((prev) => prev.map((src, i) => i === index ? dataUrl : src));
    return { assetId, dataUrl };
  }, []);

  /** 将远程图片自动保存为本地资产；跨域禁止读取像素时返回 null。 */
  const materializeRemoteAt = useCallback(async (index: number, signal?: AbortSignal) => {
    const item = mediaItems[index];
    const remoteUrl = item?.source?.kind === 'remote' ? item.source.url : null;
    if (!remoteUrl) return null;
    setIsProcessingImages(true);
    try {
      const blob = await fetchImageBlob(remoteUrl, signal);
      return await replaceMediaWithLocalBlob(index, blob, signal);
    } catch (error) {
      signal?.throwIfAborted();
      console.warn('Failed to save remote image locally', error);
      setMediaItems((prev) => prev.map((entry, i) => i === index && entry.source?.kind === 'remote' ? {
        ...entry,
        source: { ...entry.source, cacheStatus: 'failed' as const }
      } : entry));
      return null;
    } finally {
      setIsProcessingImages(false);
    }
  }, [mediaItems, replaceMediaWithLocalBlob]);

  const rotateMediaCounterClockwise = useCallback(async (index: number, signal?: AbortSignal) => {
    const item = mediaItems[index];
    if (!item) throw new Error('Media missing');

    let source = displaySrcs[index] || '';
    if (item.source?.kind === 'remote') {
      const local = await materializeRemoteAt(index, signal);
      if (!local) throw new Error('REMOTE_IMAGE_ACCESS_BLOCKED');
      source = local.dataUrl;
    } else if (isMediaRefId(item.assetId)) {
      source = (await loadAssetOriginal(item.assetId, item.kind)) || source;
    }
    if (!source) throw new Error('Image source missing');

    const { dataUrl, width, height } = await rotateImageLeft(source);
    signal?.throwIfAborted();
    const assetId = await ensureAssetIdForKind(dataUrl, 'image');
    signal?.throwIfAborted();

    setMediaItems((prev) => prev.map((entry, i) => i === index ? {
      ...entry,
      assetId,
      source: { kind: 'local' as const },
      // 旋转后旧蒙版坐标不再对应新像素。
      variantId: undefined,
      variantEnabled: undefined
    } : entry));
    setDisplaySrcs((prev) => prev.map((src, i) => i === index ? dataUrl : src));
    return { width, height };
  }, [displaySrcs, materializeRemoteAt, mediaItems]);

  const removeMediaAt = useCallback((index: number) => {
    setMediaItems(items => items.filter((_, i) => i !== index));
    setDisplaySrcs(srcs => srcs.filter((_, i) => i !== index));
  }, []);

  const applyVariant = useCallback(async (
    index: number, assetId: string, variantId: string, fallback: string, forceRerender: boolean, signal?: AbortSignal
  ) => {
    signal?.throwIfAborted();
    const url = await resolveVariantDisplayUrl(variantId, { rasterizeIfMissing: true, forceRerender }) || fallback;
    signal?.throwIfAborted();
    setMediaItems(prev => prev.map((entry, i) => i === index ? {
      ...entry, assetId, source: { kind: 'local' as const }, variantId, variantEnabled: true
    } : entry));
    if (!url) return null;
    setDisplaySrcs(prev => prev.map((src, i) => i === index ? url : src));
    return measureImage(url);
  }, []);

  const applyLassoSticker = useCallback(
    async (index: number, rawPoints: NormPoint[], signal?: AbortSignal): Promise<{ width: number; height: number } | null> => {
      const item = mediaItems[index];
      if (!item) throw new Error('Media missing');
      const displaySrc = displaySrcs[index] || '';
      const assetId = await ensureAssetIdForKind(displaySrc, item.kind, item.assetId);
      signal?.throwIfAborted();
      const { variant } = await createLassoSticker({
        assetId,
        rawPoints,
        outlineWidth: 0
      });
      return applyVariant(index, assetId, variant.id, displaySrc, true, signal);
    },
    [mediaItems, displaySrcs, applyVariant]
  );

  const applyAutoBackgroundRemoval = useCallback(
    async (
      index: number,
      onProgress?: (progress: AutoMaskProgress) => void,
      localInput?: { assetId: string; imageSrc: string },
      signal?: AbortSignal
    ): Promise<{ width: number; height: number } | null> => {
      const item = mediaItems[index];
      if (!item || item.kind !== 'image') throw new Error('Media missing');
      let displaySrc = localInput?.imageSrc || displaySrcs[index] || '';
      let assetId = localInput?.assetId || item.assetId;

      if (localInput) {
        // 剪贴板或文件恢复已经产生本地资产，可直接继续原请求。
      } else if (item.source?.kind === 'remote') {
        const local = await materializeRemoteAt(index, signal);
        if (!local) throw new Error('REMOTE_IMAGE_ACCESS_BLOCKED');
        assetId = local.assetId;
        displaySrc = local.dataUrl;
      } else if (isMediaRefId(assetId)) {
        // 重制蒙版始终以原始资产为输入，不能把已经抠过的显示结果再次送入模型。
        displaySrc = (await loadAssetOriginal(assetId, item.kind)) || displaySrc;
      } else {
        if (/^https?:\/\//i.test(displaySrc)) {
          const blob = await fetchImageBlob(displaySrc, signal);
          displaySrc = await blobToDataUrl(blob);
        }
        assetId = await ensureAssetIdForKind(displaySrc, item.kind, assetId);
      }

      signal?.throwIfAborted();
      const { variant } = await createAutoBackgroundRemovalSticker({
        signal,
        confirmDownload: request => signal?.aborted ? Promise.resolve(false) : confirmDownload(request),
        assetId,
        imageSrc: displaySrc,
        onProgress
      });
      return applyVariant(index, assetId, variant.id, displaySrc, false, signal);
    },
    [mediaItems, displaySrcs, materializeRemoteAt, confirmDownload, applyVariant]
  );

  const setImageVariantEnabled = useCallback(
    async (index: number, enabled: boolean, signal?: AbortSignal) => {
      const item = mediaItems[index];
      if (!item || !isMediaRefId(item.assetId)) return;

      if (!enabled) {
        const original = await loadAssetOriginal(item.assetId, item.kind);
        signal?.throwIfAborted();
        setMediaItems((prev) =>
          prev.map((m, i) => (i === index ? { ...m, variantEnabled: false } : m))
        );
        if (original) {
          setDisplaySrcs((prev) => prev.map((s, i) => (i === index ? original : s)));
        }
        return;
      }

      setMediaItems((prev) =>
        prev.map((m, i) => (i === index ? { ...m, variantEnabled: true } : m))
      );
      if (!item.variantId) return;
      const url = await resolveVariantDisplayUrl(item.variantId, { rasterizeIfMissing: true });
      signal?.throwIfAborted();
      if (url) {
        setDisplaySrcs((prev) => prev.map((s, i) => (i === index ? url : s)));
      }
    },
    [mediaItems]
  );

  const loadOriginalImageSrc = useCallback(
    async (index: number): Promise<string | null> => {
      const item = mediaItems[index];
      if (!item) return null;
      if (isMediaRefId(item.assetId)) {
        const url = await loadAssetOriginal(item.assetId, item.kind);
        if (url) return url;
      }
      const fallback = displaySrcs[index];
      return isDisplayableImageSrc(fallback) ? fallback : null;
    },
    [mediaItems, displaySrcs]
  );

  const persistMediaForSave = useCallback(
    () => persistDraftMedia(mediaItems, displaySrcs),
    [mediaItems, displaySrcs]
  );

  const handleImageUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    try {
      const files = Array.from(e.target.files) as File[];
      setIsProcessingImages(true);
      const base64Images = await Promise.all(files.map((file: File) => fileToBase64(file)));
      appendDisplayImages(base64Images);
      e.target.value = '';
    } catch (err) {
      console.error('Failed to convert image', err);
    } finally {
      setIsProcessingImages(false);
    }
  }, [appendDisplayImages]);

  const handlePaste = useCallback(
    async (e: { clipboardData: DataTransfer | null; preventDefault: () => void }) => {
      if (!e.clipboardData) return;
      const items = Array.from(e.clipboardData.items) as DataTransferItem[];
      const imageItems = items.filter((item) => item.type.startsWith('image/'));
      const textData = e.clipboardData.getData('text/plain');

      if (imageItems.length > 0) {
        e.preventDefault();
        setIsProcessingImages(true);
        try {
          if (textData && insertTextAtSelection) {
            insertTextAtSelection(textData);
          } else if (textData && textareaRef.current) {
            const start = textareaRef.current.selectionStart;
            const end = textareaRef.current.selectionEnd;
            const newText = text.substring(0, start) + textData + text.substring(end);
            setText(newText);
            setTimeout(() => {
              if (textareaRef.current) {
                textareaRef.current.selectionStart = textareaRef.current.selectionEnd =
                  start + textData.length;
              }
            }, 0);
          }
          const imageFiles = imageItems
            .map((item) => item.getAsFile())
            .filter((file) => file !== null) as File[];
          const base64Images = await Promise.all(imageFiles.map((file) => fileToBase64(file)));
          if (base64Images.length > 0) appendDisplayImages(base64Images);
        } catch (err) {
          console.error('Failed to process pasted content', err);
        } finally {
          setIsProcessingImages(false);
        }
      }
    },
    [setText, text, textareaRef, insertTextAtSelection, appendDisplayImages]
  );

  const handleDropImages = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      // Apple 的“长按主体抠图”常以 promised file / image item 传递，files 可能为空。
      const imageFiles = await extractDroppedImageFiles(e.dataTransfer);
      if (imageFiles.length === 0 || isProcessingImages) return;
      setIsProcessingImages(true);
      try {
        const base64Images = await Promise.all(imageFiles.map((file) => fileToBase64(file)));
        appendDisplayImages(base64Images);
      } catch (err) {
        console.error('Failed to convert dragged image', err);
      } finally {
        setIsProcessingImages(false);
      }
    },
    [isProcessingImages, appendDisplayImages]
  );

  return {
    mediaItems,
    displaySrcs,
    reorderMedia,
    removeMediaAt,
    appendSketch,
    appendDisplayImages,
    isProcessingImages,
    isResolvingMedia,
    handleImageUpload,
    handlePaste,
    handleDropImages,
    applyLassoSticker,
    applyAutoBackgroundRemoval,
    setImageVariantEnabled,
    loadOriginalImageSrc,
    persistMediaForSave,
    materializeRemoteAt,
    rotateMediaCounterClockwise,
    replaceMediaWithLocalBlob,
    isVariantAppliedAt: (index: number) => isMediaItemCropActive(mediaItems[index]),
  };
}
