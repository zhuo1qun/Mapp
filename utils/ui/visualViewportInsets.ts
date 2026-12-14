type NavigatorWithStandalone = Navigator & { standalone?: boolean };

interface LayoutViewportSize {
  width: number;
  height: number;
}

interface VisualViewportGeometry {
  offsetTop: number;
  offsetLeft: number;
  width: number;
  height: number;
}

export interface VisualViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const roundInset = (value: number) => Math.round(Math.max(0, value) * 100) / 100;

export function calculateVisualViewportInsets(
  layout: LayoutViewportSize,
  viewport: VisualViewportGeometry
): VisualViewportInsets {
  const top = Math.max(0, viewport.offsetTop);
  const left = Math.max(0, viewport.offsetLeft);
  const right = Math.max(0, layout.width - viewport.offsetLeft - viewport.width);
  const rawBottom = Math.max(0, layout.height - viewport.offsetTop - viewport.height);
  // 软键盘也会缩小 VisualViewport，但它不属于浏览器或设备安全区。
  const keyboardLikely = viewport.height < layout.height * 0.72;

  return {
    top: roundInset(top),
    right: roundInset(right),
    bottom: roundInset(keyboardLikely ? 0 : rawBottom),
    left: roundInset(left)
  };
}

function isStandaloneDisplay(): boolean {
  return Boolean(
    (navigator as NavigatorWithStandalone).standalone ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  );
}

/**
 * 将浏览器动态工具栏占用的可视区域写入 CSS 变量。
 * 物理刘海 / Home Indicator 仍由 env(safe-area-inset-*) 提供；这里只补足普通浏览器模式。
 */
export function installVisualViewportInsets(): () => void {
  const root = document.documentElement;
  const standaloneQuery = window.matchMedia('(display-mode: standalone)');
  const fullscreenQuery = window.matchMedia('(display-mode: fullscreen)');
  const viewport = window.visualViewport;
  let settleFrame: number | null = null;
  const settleTimers = new Set<number>();

  const update = () => {
    const standalone = isStandaloneDisplay();
    root.dataset.displayMode = standalone ? 'standalone' : 'browser';

    if (standalone || !viewport) {
      root.style.setProperty('--app-browser-top-inset', '0px');
      root.style.setProperty('--app-browser-right-inset', '0px');
      root.style.setProperty('--app-browser-bottom-inset', '0px');
      root.style.setProperty('--app-browser-left-inset', '0px');
      return;
    }

    // clientWidth/clientHeight 是当前布局视口；不要与可能尚未完成旋转的 innerWidth/innerHeight
    // 取 max，否则横屏 iPhone / iPad 会把上一方向的尺寸误算成巨大安全区。
    const layoutWidth = root.clientWidth || window.innerWidth;
    const layoutHeight = root.clientHeight || window.innerHeight;
    const insets = calculateVisualViewportInsets(
      { width: layoutWidth, height: layoutHeight },
      viewport
    );
    root.style.setProperty('--app-browser-top-inset', `${insets.top}px`);
    root.style.setProperty('--app-browser-right-inset', `${insets.right}px`);
    root.style.setProperty('--app-browser-bottom-inset', `${insets.bottom}px`);
    root.style.setProperty('--app-browser-left-inset', `${insets.left}px`);
  };

  const updateAfterViewportSettles = () => {
    update();
    if (settleFrame !== null) window.cancelAnimationFrame(settleFrame);
    settleFrame = window.requestAnimationFrame(() => {
      settleFrame = null;
      update();
    });
    settleTimers.forEach((timer) => window.clearTimeout(timer));
    settleTimers.clear();
    for (const delay of [120, 360]) {
      const timer = window.setTimeout(() => {
        settleTimers.delete(timer);
        update();
      }, delay);
      settleTimers.add(timer);
    }
  };

  const updateWhenVisible = () => {
    if (document.visibilityState === 'visible') updateAfterViewportSettles();
  };

  update();
  viewport?.addEventListener('resize', update);
  viewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', updateAfterViewportSettles);
  // 外部 App 返回或 bfcache 恢复时不一定触发 resize，但 Safari 的浏览器工具栏
  // 可能已经变化，需重新计算安全区变量。
  window.addEventListener('pageshow', updateAfterViewportSettles);
  document.addEventListener('visibilitychange', updateWhenVisible);
  standaloneQuery.addEventListener?.('change', updateAfterViewportSettles);
  fullscreenQuery.addEventListener?.('change', updateAfterViewportSettles);

  return () => {
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', updateAfterViewportSettles);
    window.removeEventListener('pageshow', updateAfterViewportSettles);
    document.removeEventListener('visibilitychange', updateWhenVisible);
    standaloneQuery.removeEventListener?.('change', updateAfterViewportSettles);
    fullscreenQuery.removeEventListener?.('change', updateAfterViewportSettles);
    if (settleFrame !== null) window.cancelAnimationFrame(settleFrame);
    settleTimers.forEach((timer) => window.clearTimeout(timer));
    settleTimers.clear();
  };
}

