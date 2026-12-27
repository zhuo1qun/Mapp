import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const GAP_PX = 6;
const VIEW_PAD_PX = 10;
const LONG_PRESS_MS = 480;
const TOUCH_HOLD_MS = 1600;
/** 高于地图 modal，但低于阻断性确认框；与 index.css 的 --z-map-tooltip 对应。 */
export const PORTAL_TOOLTIP_Z = 7000;

export type PortalTooltipTone = 'neutral' | 'warning';

type PortalTooltipProps = {
  content: React.ReactNode;
  tone?: PortalTooltipTone;
  /**
   * 短标签：内容宽度自适应、尽量单行（工具栏按钮名）。
   * 长说明（HelpHint）保持默认换行宽盒。
   */
  compact?: boolean;
  /** 单个可聚焦元素（如 button），悬停 / 聚焦 / 移动端长按显示 content */
  children: React.ReactElement;
};

/**
 * 挂到 document.body + fixed 定位；子元素合并 onFocus/onBlur。
 * 桌面：悬停；移动端：长按约 480ms。
 */
export const PortalTooltip: React.FC<PortalTooltipProps> = ({
  content,
  tone = 'neutral',
  compact = false,
  children
}) => {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchHideTimerRef = useRef<number | null>(null);
  const longPressOpenedRef = useRef(false);
  const [open, setOpen] = useState(false);
  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const clearTouchHideTimer = useCallback(() => {
    if (touchHideTimerRef.current != null) {
      window.clearTimeout(touchHideTimerRef.current);
      touchHideTimerRef.current = null;
    }
  }, []);

  const show = useCallback(() => {
    clearTouchHideTimer();
    setOpen(true);
  }, [clearTouchHideTimer]);

  const hide = useCallback(() => {
    clearLongPressTimer();
    clearTouchHideTimer();
    longPressOpenedRef.current = false;
    setOpen(false);
  }, [clearLongPressTimer, clearTouchHideTimer]);

  useEffect(
    () => () => {
      clearLongPressTimer();
      clearTouchHideTimer();
    },
    [clearLongPressTimer, clearTouchHideTimer]
  );

  const childProps = children.props as {
    onFocus?: React.FocusEventHandler;
    onBlur?: React.FocusEventHandler;
    onClick?: React.MouseEventHandler;
  };

  const trigger = React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
    onFocus: (e: React.FocusEvent) => {
      show();
      childProps.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent) => {
      if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) hide();
      childProps.onBlur?.(e);
    },
    onClick: (e: React.MouseEvent) => {
      // 长按唤出提示后，避免误触点击
      if (longPressOpenedRef.current) {
        e.preventDefault();
        e.stopPropagation();
        longPressOpenedRef.current = false;
        return;
      }
      childProps.onClick?.(e);
    }
  });

  return (
    <>
      <span
        ref={wrapRef}
        className="inline-flex shrink-0 items-center align-middle"
        onMouseEnter={show}
        onMouseLeave={hide}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
          clearLongPressTimer();
          clearTouchHideTimer();
          longPressOpenedRef.current = false;
          longPressTimerRef.current = window.setTimeout(() => {
            longPressTimerRef.current = null;
            longPressOpenedRef.current = true;
            show();
            clearTouchHideTimer();
            touchHideTimerRef.current = window.setTimeout(() => {
              hide();
            }, TOUCH_HOLD_MS);
          }, LONG_PRESS_MS);
        }}
        onPointerUp={clearLongPressTimer}
        onPointerCancel={() => {
          clearLongPressTimer();
          if (!longPressOpenedRef.current) hide();
        }}
        onContextMenu={(e) => {
          // 长按系统菜单与提示冲突时优先提示
          if (longPressOpenedRef.current || longPressTimerRef.current != null) {
            e.preventDefault();
          }
        }}
      >
        {trigger}
      </span>
      {open && wrapRef.current && (
        <TooltipSurface anchor={wrapRef.current} content={content} compact={compact} tone={tone} />
      )}
    </>
  );
};

function TooltipSurface({ anchor, content, compact, tone = 'neutral' }:
  Omit<PortalTooltipProps, 'children'> & { anchor: HTMLElement }) {
  const tipRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip) return;
    function position() {
      if (!tip) return;
      const maxW = Math.min(compact ? 192 : 272, window.innerWidth - VIEW_PAD_PX * 2);
      tip.style.maxWidth = maxW + 'px';
      const wr = anchor.getBoundingClientRect();
      const rect = tip.getBoundingClientRect();
      const left = wr.left + (wr.width - rect.width) / 2;
      const below = wr.bottom + GAP_PX;
      const top = below + rect.height > window.innerHeight - VIEW_PAD_PX
        ? wr.top - rect.height - GAP_PX : below;
      tip.style.left = Math.max(VIEW_PAD_PX, Math.min(left, window.innerWidth - rect.width - VIEW_PAD_PX)) + 'px';
      tip.style.top = Math.max(VIEW_PAD_PX, top) + 'px';
    }
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [anchor, compact, content]);

  return createPortal(
    <span ref={tipRef} role="tooltip" className="ui-tooltip" data-tone={tone} data-compact={compact || undefined}>
      {content}
    </span>, document.body
  );
}

/** Delegate native button hints without introducing wrappers into toolbars. */
export function ButtonTooltips() {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    function hide() {
      window.clearTimeout(timer);
      setAnchor(null);
    }
    function button(target: EventTarget | null) {
      return target instanceof Element ? target.closest<HTMLButtonElement>('button[data-tooltip]') : null;
    }
    function enter(event: PointerEvent | FocusEvent) {
      const target = button(event.target);
      if (!target || target === button(event.relatedTarget)) return;
      if ('pointerType' in event && event.pointerType === 'touch') return;
      if (event.type === 'focusin' && !target.matches(':focus-visible')) return;
      hide();
      timer = window.setTimeout(() => {
        if (target.isConnected) setAnchor(target);
      }, event.type === 'focusin' ? 0 : 400);
    }
    function leave(event: PointerEvent | FocusEvent) {
      if (button(event.target) !== button(event.relatedTarget)) hide();
    }
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') hide();
    }
    document.addEventListener('pointerover', enter, true);
    document.addEventListener('pointerout', leave, true);
    document.addEventListener('focusin', enter, true);
    document.addEventListener('focusout', leave, true);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', key, true);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', enter, true);
      document.removeEventListener('pointerout', leave, true);
      document.removeEventListener('focusin', enter, true);
      document.removeEventListener('focusout', leave, true);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  if (!anchor) return null;
  const content = anchor.dataset.tooltip || anchor.getAttribute('aria-label');
  return content ? <TooltipSurface anchor={anchor} compact content={content} /> : null;
}
