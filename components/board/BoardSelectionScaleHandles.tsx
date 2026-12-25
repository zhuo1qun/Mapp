import type { PointerEvent as ReactPointerEvent } from 'react';
import type { SelectionScaleCorner } from '../../utils/board/boardSelectionScale';

type BoardSelectionScaleHandlesProps = {
  themeColor: string;
  /** 画布缩放，手柄屏幕尺寸大致恒定 */
  canvasScale: number;
  /** 悬停提示：多选聚散 / 图片缩放等 */
  handleTitle?: string;
  onResizeStart: (
    event: ReactPointerEvent<HTMLDivElement>,
    corner: SelectionScaleCorner
  ) => void;
};

export function BoardSelectionScaleHandles({
  themeColor,
  canvasScale,
  handleTitle,
  onResizeStart
}: BoardSelectionScaleHandlesProps) {
  const inv = 1 / Math.max(0.05, canvasScale);
  return (
    <div
      data-mapp-selection-scale-handle="br"
      title={handleTitle}
      className="absolute left-full top-full z-[60] pointer-events-auto flex size-[36px] cursor-nwse-resize touch-none items-center justify-center"
      style={{ transformOrigin: 'bottom right', transform: 'translate(-100%, -100%) scale(' + inv + ')', color: themeColor }}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.preventDefault();
        onResizeStart(event, 'br');
      }}
    >
      <svg aria-hidden="true" width="36" height="36" viewBox="0 0 36 36">
        <path d="M6 24H24V6A6 6 0 0 1 36 6V36H6A6 6 0 0 1 6 24Z" fill="currentColor" />
      </svg>
    </div>
  );
}
