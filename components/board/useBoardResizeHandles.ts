import { useCallback, type RefObject } from 'react';
import type { Note, Frame } from '../../types';
import type { useBoardInteractionMachine } from '../hooks/useBoardInteractionMachine';
import type { useBoardViewport } from './useBoardViewport';
import type { useBoardGesturePreviews } from './useBoardGesturePreviews';
import { noteRendersAsBoardSticker } from '../../utils/persistence/mediaDisplay';
import { boardNoteDimensions } from '../../utils/board/boardPlacement';
import { clientPoint, clientToBoardPoint } from '../../utils/board/boardCoordinates';
import type { BoardFrameResizeCorner } from './BoardFrameControls';
import {
  computeSelectionContentBounds,
  scaledSelectionPositions,
  selectionFixedPoint,
  selectionMovingCorner,
  snapshotSelectionPoses,
  type SelectionScaleCorner
} from '../../utils/board/boardSelectionScale';

type Options = {
  containerRef: RefObject<HTMLDivElement | null>;
  notes: Note[];
  workspaceEditMode: boolean;
  selectedNoteIds: Set<string>;
  setSelectedNoteId: (id: string | null) => void;
  setSelectedFrameId: (id: string | null) => void;
  capturePointer: (pointerId: number) => void;
  machine: ReturnType<typeof useBoardInteractionMachine>;
  viewport: ReturnType<typeof useBoardViewport>;
  previews: ReturnType<typeof useBoardGesturePreviews>;
};

export function useBoardResizeHandles({
  containerRef, notes, workspaceEditMode, selectedNoteIds, setSelectedNoteId, setSelectedFrameId, capturePointer,
  machine: { beginDraggingFrame, beginResizingFrame, beginScalingSelection, beginResizingImage },
  viewport: { transform, dragRectRef, stopAnimations, isZooming, isZoomingRef },
  previews: {
    setLocalResizingFrameSize, beginScalePreview, setSelectionScalePreview, localResizingImageSize
  }
}: Options) {
  const handleFrameSelect = useCallback(
    (frameId: string) => {
      if (isZooming || !workspaceEditMode) return;
      setSelectedFrameId(frameId);
      setSelectedNoteId(null);
    },
    [isZooming, workspaceEditMode]
  );

  const handleFrameDragStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>, frame: Frame) => {
      event.stopPropagation();
      stopAnimations();
      if (!workspaceEditMode || isZooming) return;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      dragRectRef.current = rect;
      const boardPoint = clientToBoardPoint(
        clientPoint(event.clientX, event.clientY),
        rect,
        transform
      );
      beginDraggingFrame(event.pointerId, frame.id, {
        x: boardPoint.x - frame.x,
        y: boardPoint.y - frame.y
      });
      setSelectedFrameId(frame.id);
      setSelectedNoteId(null);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [
      beginDraggingFrame,
      isZooming,
      stopAnimations,
      transform.scale,
      transform.x,
      transform.y,
      workspaceEditMode
    ]
  );

  const handleFrameResizeStart = useCallback(
    (
      event: React.PointerEvent<HTMLDivElement>,
      frame: Frame,
      corner: BoardFrameResizeCorner
    ) => {
      event.stopPropagation();
      stopAnimations();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      dragRectRef.current = rect;
      const { x: worldX, y: worldY } = clientToBoardPoint(
        clientPoint(event.clientX, event.clientY),
        rect,
        transform
      );
      const fixedX = corner.includes('left') ? frame.x + frame.width : frame.x;
      const fixedY = corner.includes('top') ? frame.y + frame.height : frame.y;
      beginResizingFrame(event.pointerId, frame.id, fixedX, fixedY);
      setLocalResizingFrameSize({
        x: Math.min(fixedX, worldX),
        y: Math.min(fixedY, worldY),
        width: Math.max(100, Math.abs(fixedX - worldX)),
        height: Math.max(100, Math.abs(fixedY - worldY))
      });
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [beginResizingFrame, stopAnimations, transform.scale, transform.x, transform.y]
  );

  const handleSelectionScaleStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>, corner: SelectionScaleCorner) => {
      event.stopPropagation();
      event.preventDefault();
      if (!workspaceEditMode || selectedNoteIds.size < 2 || isZoomingRef.current) return;
      stopAnimations();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      dragRectRef.current = rect;

      const selected = notes.filter((n) => selectedNoteIds.has(n.id));
      const bounds = computeSelectionContentBounds(selected);
      if (!bounds) return;

      const fixed = selectionFixedPoint(bounds, corner);
      const moving = selectionMovingCorner(bounds, corner);
      const startPoses = snapshotSelectionPoses(notes, selectedNoteIds);
      if (startPoses.size < 2) return;

      beginScalePreview(startPoses);
      setSelectionScalePreview(scaledSelectionPositions(startPoses, fixed, { scaleX: 1, scaleY: 1 }));
      beginScalingSelection(event.pointerId, {
        corner,
        fixedX: fixed.x,
        fixedY: fixed.y,
        startMovingX: moving.x,
        startMovingY: moving.y
      });
      capturePointer(event.pointerId);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    },
    [
      beginScalingSelection,
      beginScalePreview,
      capturePointer,
      notes,
      selectedNoteIds,
      stopAnimations,
      workspaceEditMode
    ]
  );

  const handleSelectionChromeHandleStart = useCallback(
    (event: React.PointerEvent<HTMLDivElement>, corner: SelectionScaleCorner) => {
      if (selectedNoteIds.size > 1) {
        handleSelectionScaleStart(event, corner);
        return;
      }
      event.stopPropagation();
      event.preventDefault();
      if (!workspaceEditMode || selectedNoteIds.size !== 1 || isZoomingRef.current) return;
      const note = notes.find((n) => selectedNoteIds.has(n.id));
      if (!note || !noteRendersAsBoardSticker(note)) return;
      stopAnimations();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      dragRectRef.current = rect;
      const preview = localResizingImageSize?.id === note.id ? localResizingImageSize : null;
      const { width, height } = boardNoteDimensions(note);
      beginResizingImage(event.pointerId, {
        id: note.id,
        corner,
        startWidth: preview?.width ?? width,
        startHeight: preview?.height ?? height,
        startBoardX: preview?.x ?? note.boardX,
        startBoardY: preview?.y ?? note.boardY
      });
      capturePointer(event.pointerId);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    },
    [
      beginResizingImage,
      capturePointer,
      handleSelectionScaleStart,
      localResizingImageSize,
      notes,
      selectedNoteIds,
      stopAnimations,
      workspaceEditMode
    ]
  );

  return { handleFrameSelect, handleFrameDragStart, handleFrameResizeStart, handleSelectionChromeHandleStart };
}
