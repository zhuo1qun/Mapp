import { useCallback, useEffect, useRef, useState } from 'react';
import type { Note, Frame } from '../../types';
import type { BoardInteractionKind } from '../hooks/useBoardInteractionMachine';
import type { snapshotSelectionPoses } from '../../utils/board/boardSelectionScale';

// 每类预览单独计时。前一次回写的超时不能提前清掉下一次预览。
function usePreviewTimeout() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);
  const schedule = useCallback((clear: () => void) => {
    cancel();
    timer.current = setTimeout(() => {
      timer.current = null;
      clear();
    }, 500);
  }, [cancel]);
  return { schedule, cancel, timer };
}

/** 松手不等于数据已经回写。预览保留到项目状态对齐或原有超时结束。 */
export function useBoardGesturePreviews(
  notes: Note[], frames: Frame[], selectedCount: number, interactionKind: BoardInteractionKind
) {
  const [localDraggingFramePos, setLocalDraggingFramePos] = useState<{ x: number; y: number } | null>(null);
  const [localResizingFrameSize, setLocalResizingFrameSize] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const { schedule: scheduleFrame, cancel: cancelFrame, timer: frameTimer } = usePreviewTimeout();
  const { schedule: scheduleImage, cancel: cancelImage } = usePreviewTimeout();
  const { schedule: scheduleScale, cancel: cancelScale } = usePreviewTimeout();

  const clearFramePreview = useCallback(() => {
    cancelFrame();
    setLocalResizingFrameSize(null);
    setLocalDraggingFramePos(null);
  }, [cancelFrame]);

  const settleFrame = useCallback(() => scheduleFrame(clearFramePreview), [scheduleFrame, clearFramePreview]);
  useEffect(() => {
    if (frameTimer.current !== null) clearFramePreview();
  }, [frames, frameTimer, clearFramePreview]);

  const [localResizingImageSize, setLocalResizingImageSize] = useState<{ id: string; x: number; y: number; width: number; height: number } | null>(null);
  const settleImage = useCallback(() => scheduleImage(() => setLocalResizingImageSize(null)), [scheduleImage]);

  useEffect(() => {
    if (!localResizingImageSize || interactionKind === 'resizing-image') return;
    const note = notes.find((n) => n.id === localResizingImageSize.id);
    if (
      note &&
      note.boardX === localResizingImageSize.x &&
      note.boardY === localResizingImageSize.y &&
      (note.imageWidth || 256) === localResizingImageSize.width &&
      (note.imageHeight || 256) === localResizingImageSize.height
    ) {
      cancelImage();
      setLocalResizingImageSize(null);
    }
  }, [interactionKind, localResizingImageSize, notes, cancelImage]);

  /** 多选包围盒缩放预览：id → 新 board 坐标（松手后保留至 notes 对齐） */
  const [selectionScalePreview, setSelectionScalePreview] = useState<Map<
    string,
    { boardX: number; boardY: number }
  > | null>(null);
  const selectionScaleStartPosesRef = useRef<ReturnType<typeof snapshotSelectionPoses> | null>(
    null
  );
  const selectionScaleSettleExpectedRef = useRef<Map<string, { boardX: number; boardY: number }> | null>(
    null
  );

  const clearSelectionScalePreview = useCallback(() => {
    cancelScale();
    selectionScaleStartPosesRef.current = null;
    selectionScaleSettleExpectedRef.current = null;
    setSelectionScalePreview(null);
  }, [cancelScale]);

  const beginScalePreview = useCallback((poses: ReturnType<typeof snapshotSelectionPoses>) => {
    cancelScale();
    selectionScaleSettleExpectedRef.current = null;
    selectionScaleStartPosesRef.current = poses;
  }, [cancelScale]);

  const settleSelectionScale = useCallback((positions: Map<string, { boardX: number; boardY: number }>) => {
    selectionScaleSettleExpectedRef.current = new Map(positions);
    scheduleScale(clearSelectionScalePreview);
  }, [scheduleScale, clearSelectionScalePreview]);

  useEffect(() => {
    const expected = selectionScaleSettleExpectedRef.current;
    if (!expected || !selectionScalePreview) return;
    for (const [id, pos] of expected) {
      const n = notes.find((x) => x.id === id);
      if (!n || n.boardX !== pos.boardX || n.boardY !== pos.boardY) return;
    }
    clearSelectionScalePreview();
  }, [notes, selectionScalePreview, clearSelectionScalePreview]);

  useEffect(() => {
    if (selectedCount <= 1 && selectionScalePreview) {
      clearSelectionScalePreview();
    }
  }, [selectedCount, selectionScalePreview, clearSelectionScalePreview]);

  const clearLocalPreviews = useCallback(() => {
    cancelImage();
    clearFramePreview();
    setLocalResizingImageSize(null);
  }, [cancelImage, clearFramePreview]);

  const cancelPreviews = useCallback(() => {
    clearLocalPreviews();
    clearSelectionScalePreview();
  }, [clearLocalPreviews, clearSelectionScalePreview]);

  return {
    localDraggingFramePos, setLocalDraggingFramePos, localResizingFrameSize, setLocalResizingFrameSize,
    localResizingImageSize, setLocalResizingImageSize, selectionScalePreview, setSelectionScalePreview,
    selectionScaleStartPosesRef, beginScalePreview, settleFrame, settleImage, settleSelectionScale,
    clearSelectionScalePreview, clearLocalPreviews, cancelPreviews
  };
}
