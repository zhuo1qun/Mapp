import { prefersReducedMotion } from '../../utils/preferences/motion';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Note } from '../../types';
import { getViewPositionCache } from '../../utils/persistence/storage';
import { boardNoteDimensions } from '../../utils/board/boardPlacement';
import { fitBoardNotesToViewport } from '../../utils/board/boardViewport';
import { fitBoardNotesForEditMode } from '../../utils/board/boardEditModeFit';
import { isNoteBoardPlaced } from '../../utils/note/notePlacement';
import { WORKSPACE_PAGE_RESUME_EVENT } from '../../utils/ui/workspacePageLifecycle';

type Options = {
  containerRef: RefObject<HTMLDivElement | null>;
  notes: Note[];
  workspaceEditMode: boolean;
  projectId?: string;
  navigateToCoords?: { x: number; y: number } | null;
  onNavigateComplete?: () => void;
};

export function useBoardViewport({
  containerRef, notes, workspaceEditMode, projectId, navigateToCoords, onNavigateComplete
}: Options) {
  // Calculate initial transform: cache -> fit all objects -> default
  const calculateInitialTransform = useCallback(() => {
    if (!containerRef.current) return { x: 0, y: 0, scale: 1 };

    // 1. Check cache first
    if (projectId) {
      const cached = getViewPositionCache(projectId, 'board');
      if (cached?.x !== undefined && cached?.y !== undefined && cached?.scale !== undefined) {
        return { x: cached.x, y: cached.y, scale: cached.scale };
      }
    }

    // 2. Calculate to fit all objects. The geometry is pure and covered independently.
    const { width, height } = containerRef.current.getBoundingClientRect();
    return fitBoardNotesToViewport(notes, { width, height });
  }, [notes, projectId, containerRef]);

  // 返回 Board 时直接使用当前项目的缓存视图，避免先绘制一帧 (0, 0, 1)。
  // 首次进入且没有缓存时，再由下方 layout effect 在首帧绘制前完成自动适配。
  const [transform, setTransform] = useState(() => {
    if (projectId) {
      const cached = getViewPositionCache(projectId, 'board');
      if (cached?.x !== undefined && cached?.y !== undefined && cached?.scale !== undefined) {
        return { x: cached.x, y: cached.y, scale: cached.scale };
      }
    }
    return { x: 0, y: 0, scale: 1 };
  });
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const panBoardToNoteCenter = useCallback(
    (note: Note) => {
      const { width, height } = boardNoteDimensions(note);
      const cx = note.boardX + width / 2;
      const cy = note.boardY + height / 2;
      const el = containerRef.current;
      if (!el) return;
      const { width: vw, height: vh } = el.getBoundingClientRect();
      setTransform((prev) => ({
        ...prev,
        x: vw / 2 - cx * prev.scale,
        y: vh / 2 - cy * prev.scale
      }));
    },
    [containerRef]
  );

  const isZoomingRef = useRef(false);
  const [isZooming, setIsZooming] = useState(false);
  isZoomingRef.current = isZooming;
  const dragRectRef = useRef<DOMRect | null>(null);

  // 保持用户的 x/y/scale，不做重新适配；只在外部 App / bfcache 返回后更新视口测量，
  // 让后续拖拽与编辑器锚点使用当前尺寸而不是离开前的陈旧 rect。
  useEffect(() => {
    let frame: number | null = null;
    const refreshAfterResume = () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        frame = null;
        dragRectRef.current = containerRef.current?.getBoundingClientRect() ?? null;
        setTransform((current) => ({ ...current }));
      });
    };
    window.addEventListener(WORKSPACE_PAGE_RESUME_EVENT, refreshAfterResume);
    return () => {
      window.removeEventListener(WORKSPACE_PAGE_RESUME_EVENT, refreshAfterResume);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [containerRef]);

  const animationFrameRef = useRef<number | null>(null);
  // 触屏长按卡片进入编辑时保留当前视图，不触发“进入编辑自动适配”。
  const skipNextEditModeZoomRef = useRef(false);

  // 停止所有正在运行的画布动画
  const stopAnimations = useCallback(() => {
    if (animationFrameRef.current !== null) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
  }, []);

  // Apply initial transform when project changes or container is ready
  const lastProjectIdRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!containerRef.current || !projectId) return;

    // Only auto-initialize if the project has changed or it's the first time
    if (lastProjectIdRef.current !== projectId || (transform.x === 0 && transform.y === 0 && transform.scale === 1)) {
      lastProjectIdRef.current = projectId;
      const initial = calculateInitialTransform();

      // Only set if different enough to avoid unnecessary updates
      setTransform(prev => {
        if (Math.abs(prev.x - initial.x) > 0.1 ||
            Math.abs(prev.y - initial.y) > 0.1 ||
            Math.abs(prev.scale - initial.scale) > 0.01) {
          return initial;
        }
        return prev;
      });
    }
  }, [projectId, calculateInitialTransform]); // 首帧绘制前恢复，避免默认缩放闪现

  // 退出编辑模式时允许已开始的适配动画自然结束，只在卸载时撤销回调。
  const pendingMeasures = useRef(new Set<() => void>());
  useEffect(() => {
    const pending = pendingMeasures.current;
    return () => {
      pending.forEach(cancel => cancel());
      pending.clear();
      stopAnimations();
    };
  }, [stopAnimations]);

  // 保留首帧测量、50ms 等待及 400ms easeOutCubic。
  useEffect(() => {
    if (!workspaceEditMode || !notes.some(isNoteBoardPlaced) || !containerRef.current) return;
    if (skipNextEditModeZoomRef.current) {
      skipNextEditModeZoomRef.current = false;
      return;
    }
    const start = transform;
    let measureTimer: ReturnType<typeof setTimeout> | undefined;
    const measureFrame = requestAnimationFrame(() => {
      measureTimer = setTimeout(() => {
        pendingMeasures.current.delete(cancelMeasure);
        if (!containerRef.current) return;
        const { width, height } = containerRef.current.getBoundingClientRect();
        const end = fitBoardNotesForEditMode(notes, { width, height });
        if (!end) return;
        if (prefersReducedMotion()) {
          stopAnimations();
          setTransform(end);
          return;
        }
        const startTime = Date.now();
        const animate = () => {
          const progress = Math.min((Date.now() - startTime) / 400, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setTransform({
            x: start.x + (end.x - start.x) * eased,
            y: start.y + (end.y - start.y) * eased,
            scale: start.scale + (end.scale - start.scale) * eased
          });
          animationFrameRef.current = progress < 1 ? requestAnimationFrame(animate) : null;
        };
        animationFrameRef.current = requestAnimationFrame(animate);
      }, prefersReducedMotion() ? 0 : 50);
    });
    const cancelMeasure = () => {
      cancelAnimationFrame(measureFrame);
      clearTimeout(measureTimer);
    };
    pendingMeasures.current.add(cancelMeasure);
    // 仅进入编辑模式时触发。便签同步和动画帧不重新适配。
  }, [workspaceEditMode]);

  useEffect(() => {
    if (!containerRef.current || !projectId || navigateToCoords) return;
    if (transform.x !== 0 || transform.y !== 0 || transform.scale !== 1) return;
    const initial = calculateInitialTransform();
    if (Math.abs(initial.x - transform.x) > 0.1 ||
        Math.abs(initial.y - transform.y) > 0.1 ||
        Math.abs(initial.scale - transform.scale) > 0.01) {
      setTransform(initial);
      onNavigateComplete?.();
    }
  }, [navigateToCoords, projectId]);

  return {
    transform, setTransform, transformRef, panBoardToNoteCenter, isZooming, setIsZooming,
    isZoomingRef, dragRectRef, skipNextEditModeZoomRef, stopAnimations
  };
}
