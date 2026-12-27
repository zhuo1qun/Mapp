import React from 'react';
import { Check, Minus } from 'lucide-react';
import { parseHexToRgb } from '../../utils/theme/themeChrome';
import { BoardFrameBodies } from './BoardFrameBodies';
import { resolveBoardFrameLayout } from '../../utils/board/boardFrameLayout';
import { resolveBoardFrameTitleTint } from '../../utils/board/boardFrameTitleStyle';
import { clientPoint, clientToBoardPoint } from '../../utils/board/boardCoordinates';
import type { BoardViewOptions } from '../BoardView';
import type { BoardCanvas } from './useBoardCanvas';
import type { BoardGestures } from './useBoardGestures';

/** Frame 叠在玻璃底上的主题色/分组色（hex → rgba） */
function frameTintFromHex(hex: string, alpha: number): string {
  const rgb = parseHexToRgb(hex);
  if (rgb) return `rgba(${rgb.r},${rgb.g},${rgb.b},${alpha})`;
  return `rgba(156, 163, 175, ${alpha})`;
}

type Props = {
  options: BoardViewOptions;
  canvas: BoardCanvas;
  gestures: BoardGestures;
};

export function BoardFrameLayer({ options, canvas, gestures }: Props) {
  const { workspaceEditMode, frames, onUpdateFrames, themeColor } = options;
  const { ch, frameChromeStyle, containerRef, draggingFrameId, resizingFrame } = canvas;
  const { beginDraggingFrame } = canvas.machine;
  const { setSelectedNoteId } = canvas.selection;
  const { transform, isZooming, dragRectRef, stopAnimations } = canvas.viewport;
  const { localDraggingFramePos, localResizingFrameSize } = canvas.previews;
  const { isShiftPressed, selectedFrameId, setSelectedFrameId, filterFrameIds, setFilterFrameIds,
    editingFrameId, setEditingFrameId, editingFrameTitle, setEditingFrameTitle } = canvas.tools;
  const { frameTitleInputRef, frameTitleSaveButtonRef, handleFrameSelect, handleFrameDragStart,
    handleFrameResizeStart } = gestures;

  return (
    <>
      <BoardFrameBodies
        frames={frames}
        visible
        filterFrameIds={filterFrameIds}
        selectedFrameId={selectedFrameId}
        draggingFrameId={draggingFrameId}
        draggingPreview={localDraggingFramePos}
        resizingFrameId={resizingFrame?.id}
        resizingPreview={localResizingFrameSize}
        workspaceEditMode={workspaceEditMode}
        canvasScale={transform.scale}
        themeColor={themeColor}
        chromeStyle={frameChromeStyle}
        frameTint={frameTintFromHex}
        onSelect={handleFrameSelect}
        onDragStart={handleFrameDragStart}
        onResizeStart={handleFrameResizeStart}
      />

      {/* Frame Titles Layer - Above Notes - 标题始终显示以便多选 */}
      {frames.map((frame) => {
        const display = resolveBoardFrameLayout(frame, {
          draggingFrameId,
          draggingPreview: localDraggingFramePos,
          resizingFrameId: resizingFrame?.id,
          resizingPreview: localResizingFrameSize
        });

        const frameTitleTint = resolveBoardFrameTitleTint({
          frameId: frame.id,
          filterFrameIds,
          selectedFrameId,
          themeColor,
          frameTint: frameTintFromHex
        });

        return (
        <React.Fragment key={frame.id}>
          <div
            key={`title-${frame.id}`}
            data-board-export-frame=""
            className={`absolute -top-8 left-0 rounded-lg shadow-md flex flex-col pointer-events-auto overflow-hidden border ${
              ch ? 'border-gray-200/70' : 'border-white/45'
            }`}
            style={{
              left: `${display.x}px`,
              top: `${display.y - 32}px`,
              zIndex: selectedFrameId === frame.id ? 1500 : 201,
              cursor: draggingFrameId === frame.id ? 'grabbing' : 'grab',
              transform: `scale(${1 / transform.scale})`,
              transformOrigin: 'top left',
              wordBreak: 'keep-all',
              opacity: filterFrameIds.size > 0 && !filterFrameIds.has(frame.id) ? 0.3 : 1,
            }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            setEditingFrameId(frame.id);
            setEditingFrameTitle(frame.title);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (isZooming) return;
            if (workspaceEditMode) {
              setSelectedFrameId(frame.id);
              setSelectedNoteId(null);
            } else {
              // 非编辑模式下，点击frame标题进行过滤（支持shift多选）
              const newFilterFrameIds = new Set(filterFrameIds);
              if (isShiftPressed) {
                // Shift+点击：切换该frame的选中状态
                if (newFilterFrameIds.has(frame.id)) {
                  newFilterFrameIds.delete(frame.id);
                } else {
                  newFilterFrameIds.add(frame.id);
                }
              } else {
                // 普通点击：如果已选中则取消，否则只选中这一个
                if (newFilterFrameIds.has(frame.id)) {
                  // 如果已选中，则取消选中
                  newFilterFrameIds.delete(frame.id);
                } else {
                  // 如果未选中，则只选中这一个
                  newFilterFrameIds.clear();
                  newFilterFrameIds.add(frame.id);
                }
              }
              setFilterFrameIds(newFilterFrameIds);
            }
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            stopAnimations();
            if (!workspaceEditMode || editingFrameId === frame.id || isZooming) return;
            const rect = dragRectRef.current || containerRef.current?.getBoundingClientRect();
            if (!rect) return;
            dragRectRef.current = rect;
            const boardPoint = clientToBoardPoint(
              clientPoint(e.clientX, e.clientY),
              rect,
              transform
            );
            beginDraggingFrame(e.pointerId, frame.id, {
              x: boardPoint.x - frame.x,
              y: boardPoint.y - frame.y
            });
            setSelectedFrameId(frame.id);
            setSelectedNoteId(null);
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
        >
            <div className="absolute inset-0 pointer-events-none" style={frameChromeStyle} />
            <div
              className="absolute inset-0 pointer-events-none"
              style={{ backgroundColor: frameTitleTint }}
            />
            <div className="relative z-10 flex items-center gap-2 px-3 py-1 text-theme-chrome-fg text-sm font-bold whitespace-nowrap">
          {editingFrameId === frame.id ? (
            <>
              <input
                ref={(input) => {
                  frameTitleInputRef.current = input;
                  // Auto focus when editing starts
                  if (input && editingFrameId === frame.id) {
                    setTimeout(() => input.focus(), 0);
                  }
                }}
                value={editingFrameTitle}
                onChange={(e) => setEditingFrameTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    // Save title
                    const saveTitle = () => {
                      onUpdateFrames?.(frames.map(f =>
                        f.id === frame.id ? { ...f, title: editingFrameTitle || 'Frame' } : f
                      ));
                      setEditingFrameId(null);
                    };
                    saveTitle();
                  } else if (e.key === 'Escape') {
                    // Cancel editing, restore original title
                    setEditingFrameTitle(frame.title);
                    setEditingFrameId(null);
                  }
                }}
                onBlur={(e) => {
                  // Save title when clicking outside, but not when clicking the save button
                  const relatedTarget = e.relatedTarget as HTMLElement;
                  if (!relatedTarget || !frameTitleSaveButtonRef.current?.contains(relatedTarget)) {
                    // Use setTimeout to allow button click to process first
                    setTimeout(() => {
                      if (editingFrameId === frame.id) {
                        onUpdateFrames?.(frames.map(f =>
                          f.id === frame.id ? { ...f, title: editingFrameTitle || 'Frame' } : f
                        ));
                        setEditingFrameId(null);
                      }
                    }, 200);
                  }
                }}
                className="bg-transparent text-theme-chrome-fg px-2 py-0.5 rounded outline-none text-sm"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
              />
              <button
                ref={(button) => {
                  frameTitleSaveButtonRef.current = button;
                }}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => {
                  e.preventDefault(); // Prevent input blur
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  // Save title
                  onUpdateFrames?.(frames.map(f =>
                    f.id === frame.id ? { ...f, title: editingFrameTitle || 'Frame' } : f
                  ));
                  setEditingFrameId(null);
                }}
                className="hover:bg-green-600 rounded p-0.5 transition-colors"
              >
                <Check size={14} />
              </button>
            </>
          ) : (
            <span className="whitespace-nowrap" style={{ wordBreak: 'keep-all' }}>{frame.title}</span>
          )}
          {workspaceEditMode && selectedFrameId === frame.id && editingFrameId !== frame.id && (
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (isZooming) return;
                console.log('Deleting frame:', frame.id);
                const newFrames = frames.filter(f => f.id !== frame.id);
                onUpdateFrames?.(newFrames);
                setSelectedFrameId(null);
              }}
              className="hover:bg-red-600 rounded p-0.5 transition-colors"
            >
              <Minus size={14} />
            </button>
          )}
            </div>
        </div>
        </React.Fragment>
      )          })}
    </>
  );
}
