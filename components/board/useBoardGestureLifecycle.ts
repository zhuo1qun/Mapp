import { useCallback, useEffect, type MutableRefObject } from 'react';
import type { useBoardInteractionMachine } from '../hooks/useBoardInteractionMachine';
import type { useBoardPointerCapture } from '../hooks/useBoardPointerCapture';
import type { useBoardNoteCreation } from './useBoardNoteCreation';

type Options = {
  machine: ReturnType<typeof useBoardInteractionMachine>;
  capture: ReturnType<typeof useBoardPointerCapture>;
  creation: Pick<ReturnType<typeof useBoardNoteCreation>,
    'clearBoardLongPress' | 'boardLongPressTriggeredRef' | 'cancelBoardLongPressPreview'>;
  clearGestureBounds: () => void;
  cancelPreviews: () => void;
  dragRectRef: MutableRefObject<DOMRect | null>;
  handleBoardPointerUpController: (event: React.PointerEvent<HTMLDivElement>) => void;
};

export function useBoardGestureLifecycle({
  machine: { interactionRef, resetInteraction },
  capture: { releaseAllPointers, releasePointer },
  creation: { clearBoardLongPress, boardLongPressTriggeredRef, cancelBoardLongPressPreview },
  clearGestureBounds, cancelPreviews, dragRectRef, handleBoardPointerUpController
}: Options) {
  const cancelTransientBoardInteraction = useCallback((pointerId?: number) => {
    const active = interactionRef.current;
    if (pointerId != null && active.kind !== 'idle' && active.pointerId !== pointerId) return;
    clearBoardLongPress();
    if (boardLongPressTriggeredRef.current) cancelBoardLongPressPreview();
    boardLongPressTriggeredRef.current = false;
    resetInteraction(pointerId);
    if (pointerId == null) releaseAllPointers();
    else releasePointer(pointerId);
    clearGestureBounds();
    cancelPreviews();
    dragRectRef.current = null;
  }, [
    interactionRef, boardLongPressTriggeredRef, cancelBoardLongPressPreview, clearBoardLongPress,
    resetInteraction, releaseAllPointers, releasePointer, clearGestureBounds, cancelPreviews, dragRectRef
  ]);

  useEffect(() => {
    const handleWindowBlur = () => cancelTransientBoardInteraction();
    window.addEventListener('blur', handleWindowBlur);
    return () => window.removeEventListener('blur', handleWindowBlur);
  }, [cancelTransientBoardInteraction]);

  // A note layer may deliberately stop a bubbling pointer-up for its own drag.
  // A marquee's pointer is captured by the canvas, so end its b-state during
  // capture before a child can absorb that release. Other pointer-up flows
  // keep their existing bubbling behaviour.
  const handleBoxSelectPointerUpCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (interactionRef.current.kind !== 'box-selecting') return;
      event.stopPropagation();
      handleBoardPointerUpController(event);
    },
    [handleBoardPointerUpController, interactionRef]
  );

  const handleBoxSelectPointerCancelCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (interactionRef.current.kind !== 'box-selecting') return;
      event.stopPropagation();
      cancelTransientBoardInteraction(event.pointerId);
    },
    [cancelTransientBoardInteraction, interactionRef]
  );

  const handleBoxSelectLostPointerCapture = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (interactionRef.current.kind === 'box-selecting') {
        cancelTransientBoardInteraction(event.pointerId);
      }
    },
    [cancelTransientBoardInteraction, interactionRef]
  );

  return {
    cancelTransientBoardInteraction, handleBoxSelectPointerUpCapture,
    handleBoxSelectPointerCancelCapture, handleBoxSelectLostPointerCapture
  };
}
