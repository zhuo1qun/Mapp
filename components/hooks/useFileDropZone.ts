import { useState, useCallback, useEffect } from 'react';
import { isFileDragLeavingViewport, isFileDragTypes } from '../../utils/ui/fileDrag';

export function useFileDropZone(onFiles: (data: DataTransfer) => void, enabled = true) {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragEnter = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (enabled && isFileDragTypes(e.dataTransfer.types)) {
      setIsDragging(true);
    }
  }, [enabled]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (enabled && isFileDragTypes(e.dataTransfer.types)) {
      e.dataTransfer.dropEffect = 'copy';
    }
  }, [enabled]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const { clientX: x, clientY: y } = e;
    if (
      isFileDragLeavingViewport(x, y) ||
      x < rect.left ||
      x > rect.right ||
      y < rect.top ||
      y > rect.bottom
    ) {
      setIsDragging(false);
    }
  }, []);

  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  useEffect(() => {
    if (!enabled) setIsDragging(false);
  }, [enabled]);

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (enabled) onFiles(event.dataTransfer);
  };

  return {
    isDragging: enabled && isDragging,
    dismissDrag: handleDragEnd,
    rootProps: {
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDragEnd: handleDragEnd,
      onDrop
    }
  };
}
