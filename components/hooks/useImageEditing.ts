import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { NormPoint } from '../../types';
import { fitBoardMediaDimensions } from '../../utils/board/boardPlacement';
import { CutoutCancelled } from '../../utils/resources/cutoutAssets';
import type { AutoMaskProgress } from '../../utils/media/autoBackgroundRemoval';
import { readClipboardImage } from '../../utils/media/imageOperations';
import type { useMediaHandler } from './useMediaHandler';

type Media = Pick<ReturnType<typeof useMediaHandler>,
  'mediaItems' | 'applyLassoSticker' | 'applyAutoBackgroundRemoval' | 'setImageVariantEnabled' |
  'loadOriginalImageSrc' | 'materializeRemoteAt' | 'rotateMediaCounterClockwise' |
  'replaceMediaWithLocalBlob' | 'isVariantAppliedAt'>;
export type ImageEditAction = 'auto' | 'lasso' | 'rotate' | 'toggle';
type Recovery = { url: string; action: 'auto' | 'lasso' };
type Size = { width: number; height: number };

function progressLabel({ status, progress }: AutoMaskProgress) {
  switch (status) {
    case 'checking': return '正在检查透明背景…';
    case 'downloading': return '正在下载抠图组件' + (progress == null ? '' : ` ${Math.round(progress * 100)}%`);
    case 'initializing': return '正在启动本机抠图引擎…';
    case 'processing': return '正在本机识别主体…';
    case 'saving': return '正在保存抠图结果…';
  }
}

export function useImageEditing(media: Media, index: number, noteId: string | undefined, open: boolean) {
  const item = media.mediaItems[index];
  const active = useRef<AbortController | null>(null);
  const [action, setAction] = useState<ImageEditAction | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [lasso, setLasso] = useState<string | null>(null);
  const [stickerSize, setStickerSize] = useState<Size | null>(null);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const resetPreview = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setAction(null);
    setStatus(null);
    setLasso(null);
    setRecovery(null);
    setRecoveryError(null);
  }, []);

  useLayoutEffect(() => {
    resetPreview();
    return () => active.current?.abort();
  }, [index, item?.id, noteId, open, resetPreview]);
  useLayoutEffect(() => { setStickerSize(null); }, [noteId, open]);

  async function run(kind: ImageEditAction, execute: (signal: AbortSignal) => Promise<void>) {
    if (!open || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setAction(kind);
    setStatus(null);
    try {
      await execute(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof CutoutCancelled) setStatus(null);
      else if (kind === 'auto' && error instanceof Error && error.message === 'REMOTE_IMAGE_ACCESS_BLOCKED'
        && item?.source?.kind === 'remote') {
        setStatus(null);
        setRecovery({ action: 'auto', url: item.source.url });
      } else {
        const label = kind === 'auto' ? '抠图失败' : '图片处理失败';
        setStatus(error instanceof Error ? `${label}：${error.message}` : label);
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setAction(null);
      }
    }
  }

  function finishMask(dims: Size | null, label: string) {
    if (dims) setStickerSize(fitBoardMediaDimensions(dims.width, dims.height));
    setStatus(label);
    setLasso(null);
  }

  async function auto(signal: AbortSignal, local?: { assetId: string; imageSrc: string }) {
    setStatus('正在检查图片…');
    const dims = await media.applyAutoBackgroundRemoval(index, progress => {
      if (!signal.aborted) setStatus(progressLabel(progress));
    }, local, signal);
    if (!signal.aborted) finishMask(dims, '自动蒙版已创建并应用');
  }

  async function startLasso(signal: AbortSignal) {
    if (item?.source?.kind === 'remote') {
      const local = await media.materializeRemoteAt(index, signal);
      if (signal.aborted) return;
      if (!local) setRecovery({ action: 'lasso', url: item.source.url });
      else setLasso(local.dataUrl);
    } else {
      const src = await media.loadOriginalImageSrc(index);
      if (!signal.aborted) setLasso(src);
    }
  }

  function recover(read: () => Promise<Blob>) {
    if (!recovery) return;
    const { action } = recovery;
    return run(action, async signal => {
      setRecoveryError(null);
      let local: Awaited<ReturnType<Media['replaceMediaWithLocalBlob']>>;
      try {
        const blob = await read();
        signal.throwIfAborted();
        local = await media.replaceMediaWithLocalBlob(index, blob, signal);
      } catch (error) {
        if (!signal.aborted) setRecoveryError(error instanceof Error ? error.message : '无法读取图片');
        return;
      }
      if (signal.aborted) return;
      setRecovery(null);
      if (action === 'lasso') setLasso(local.dataUrl);
      else await auto(signal, { assetId: local.assetId, imageSrc: local.dataUrl });
    });
  }

  return {
    stickerSize, resetPreview,
    detailProps: {
      hasMask: !!item?.variantId,
      maskEnabled: media.isVariantAppliedAt(index),
      editAction: action,
      editStatus: status,
      lassoImageSrc: lasso,
      onStartLasso: () => run('lasso', startLasso),
      onBackFromLasso: () => { setLasso(null); setStatus(null); },
      onConfirmLasso: (points: NormPoint[]) => run('lasso', async signal => {
        const dims = await media.applyLassoSticker(index, points, signal);
        if (!signal.aborted) finishMask(dims, '套索蒙版已创建并应用');
      }),
      onMaskEnabledChange: (enabled: boolean) => run('toggle', async signal => {
        if (!item?.variantId) return;
        await media.setImageVariantEnabled(index, enabled, signal);
        if (!signal.aborted && !enabled) setStickerSize(null);
      }),
      onRotateCounterClockwise: () => run('rotate', async signal => {
        await media.rotateMediaCounterClockwise(index, signal);
        if (signal.aborted) return;
        setStickerSize(null);
        setStatus('已逆时针旋转 90°');
      }),
      onAutoRemoveBackground: () => run('auto', auto),
      remoteAccessUrl: recovery?.url,
      remoteAccessBusy: !!recovery && !!action,
      remoteAccessError: recoveryError,
      onRecoverRemoteFromClipboard: () => recover(readClipboardImage),
      onRecoverRemoteFromFile: (file: File) => recover(async () => file),
      onDismissRemoteAccess: () => {
        if (active.current) return;
        setRecovery(null);
        setRecoveryError(null);
      }
    }
  };
}

type PreviewOptions = {
  isOpen: boolean;
  noteId?: string;
  isCanvasWindow: boolean;
  initialMediaPreviewRequest?: { key: number; index: number } | null;
  onInitialMediaPreviewConsumed?: () => void;
  onCanvasMediaDetailOpenChange?: (open: boolean, focus?: boolean) => void;
};

export function useEditorMediaPreview(
  media: ReturnType<typeof useMediaHandler>,
  { isOpen, noteId, isCanvasWindow, initialMediaPreviewRequest: request,
    onInitialMediaPreviewConsumed, onCanvasMediaDetailOpenChange }: PreviewOptions
) {
  const { mediaItems, displaySrcs, removeMediaAt } = media;
  // undefined lets Table show its first item without moving the canvas. null means dismissed.
  const [selectedId, select] = useState<string | null | undefined>();
  const consumed = useRef<number | null>(null);
  const selected = selectedId == null ? -1 : mediaItems.findIndex(item => item.id === selectedId);
  const detailIndex = Math.max(0, selected);
  const { stickerSize, resetPreview, detailProps } = useImageEditing(media, detailIndex, noteId, isOpen);
  const mediaDetailOpen = isOpen && (selected >= 0 ||
    (isCanvasWindow && selectedId === undefined && displaySrcs.length > 0) || !!detailProps.lassoImageSrc);

  useEffect(() => {
    select(undefined);
    consumed.current = null;
  }, [noteId, isOpen]);

  useEffect(() => {
    if (!isOpen || !request || consumed.current === request.key) return;
    const index = Math.min(request.index, displaySrcs.length - 1);
    if (!displaySrcs[index] || !mediaItems[index]) return;
    consumed.current = request.key;
    select(mediaItems[index].id);
    onInitialMediaPreviewConsumed?.();
  }, [isOpen, request, displaySrcs, mediaItems, onInitialMediaPreviewConsumed]);

  const canvasOpen = isCanvasWindow && mediaDetailOpen;
  const focus = canvasOpen && selected >= 0;
  useEffect(() => {
    onCanvasMediaDetailOpenChange?.(canvasOpen, focus);
  }, [canvasOpen, focus, onCanvasMediaDetailOpenChange]);
  useEffect(() => () => onCanvasMediaDetailOpenChange?.(false), [onCanvasMediaDetailOpenChange]);

  return {
    stickerSize, detailProps, detailIndex, mediaDetailOpen,
    openPreview(index: number) {
      resetPreview();
      select(mediaItems[index]?.id ?? null);
    },
    closePreview() {
      select(null);
      resetPreview();
    },
    removePreviewItem(index: number) {
      if (selected === index) select(mediaItems[index + 1]?.id ?? mediaItems[index - 1]?.id ?? null);
      removeMediaAt(index);
    }
  };
}
