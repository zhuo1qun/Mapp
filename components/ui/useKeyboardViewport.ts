import { useLayoutEffect } from 'react';

/** Fixed dialogs live in layout coordinates even while iOS pans the visual viewport. */
export function useKeyboardViewport(active: boolean) {
  useLayoutEffect(() => {
    if (!active) return;
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement.style;
    const update = () => {
      root.setProperty('--keyboard-view-top', viewport.offsetTop + 'px');
      root.setProperty('--keyboard-view-height', viewport.height + 'px');
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      root.removeProperty('--keyboard-view-top');
      root.removeProperty('--keyboard-view-height');
    };
  }, [active]);
}
