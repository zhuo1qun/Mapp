import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PROJECT_ENTER_SETTLE_MS,
  PROJECT_OPEN_SLIDE_DURATION_S,
  PROJECT_RETURN_HOME_LIST_MOVE_DURATION_S,
  PROJECT_RETURN_HOME_SELECTION_DURATION_S
} from '../../constants';
import { afterNextPaint, waitForAnimation } from '../../utils/ui/animationTiming';

type Entry = {
  step: 'from-home' | 'switch' | 'collapse' | 'preview';
  id: string;
  room: boolean;
};
type Phase = Entry | { step: 'idle' | 'clear-selection' | 'expand-home' };
type Target = { id: string; kind: 'local' | 'room' | 'preview' };

const slideMs = Math.round(PROJECT_OPEN_SLIDE_DURATION_S * 1000);
const selectionMs = Math.round(PROJECT_RETURN_HOME_SELECTION_DURATION_S * 1000);
const homeMs = Math.max(slideMs * 2, Math.round(PROJECT_RETURN_HOME_LIST_MOVE_DURATION_S * 1000)) + 80;

/** Only one transition may own the sidebar. Returning home can interrupt a pending load. */
export function useWorkspaceTransition(hasProject: boolean, reduced: boolean) {
  const [phase, setPhase] = useState<Phase>({ step: 'idle' });
  const [sidebar, setSidebar] = useState(true);
  const operation = useRef<AbortController | null>(null);
  const returning = useRef(false);
  const restore = useRef<{ id: string; resolve: (ok: boolean) => void } | null>(null);

  useEffect(() => () => {
    operation.current?.abort();
    operation.current = null;
    returning.current = false;
  }, []);

  const openSidebar = useCallback(() => setSidebar(true), []);
  const closeProjectSidebar = useCallback(() => {
    if (!operation.current) setSidebar(false);
  }, []);

  const enter = useCallback(async (target: Target, load: (signal: AbortSignal) => Promise<boolean>) => {
    if (operation.current) return false;
    const controller = new AbortController();
    operation.current = controller;
    const { signal } = controller;
    const preview = target.kind === 'preview';
    const entry = { id: target.id, room: target.kind === 'room' };
    setPhase({ ...entry, step: preview ? 'preview' : hasProject ? 'switch' : 'from-home' });
    setSidebar(true);
    try {
      if (!preview && !reduced) {
        if (!await afterNextPaint(signal) || !await waitForAnimation(slideMs, signal)) return false;
      }
      if (signal.aborted || !await load(signal) || signal.aborted) return false;
      if (preview) {
        setSidebar(false);
      } else if (!reduced) {
        if (!await waitForAnimation(slideMs + PROJECT_ENTER_SETTLE_MS, signal)) return false;
        setPhase({ ...entry, step: 'collapse' });
        if (!await afterNextPaint(signal) || !await waitForAnimation(slideMs, signal)) return false;
      }
      return !signal.aborted;
    } finally {
      if (operation.current === controller) {
        operation.current = null;
        setPhase({ step: 'idle' });
      }
    }
  }, [hasProject, reduced]);

  // Room data arrives through InviteRoom's lifecycle callbacks instead of a local read.
  const enterRoom = useCallback((id: string, mount: () => void) =>
    enter({ id, kind: 'room' }, signal => new Promise<boolean>(resolve => {
      restore.current = { id, resolve };
      signal.addEventListener('abort', () => {
        restore.current = null;
        resolve(false);
      }, { once: true });
      mount();
    })), [enter]);

  const finishRoomRestore = useCallback((id: string, success: boolean) => {
    if (restore.current?.id !== id) return;
    restore.current.resolve(success);
    restore.current = null;
  }, []);

  const returnHome = useCallback(async (commit: () => void) => {
    if (returning.current) return;
    returning.current = true;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    const { signal } = controller;
    setSidebar(true);
    setPhase({ step: 'clear-selection' });
    try {
      if (!reduced && !await waitForAnimation(selectionMs, signal)) return;
      setPhase({ step: 'expand-home' });
      if (!reduced && !await waitForAnimation(homeMs, signal)) return;
      commit();
      // Keep the full-width list mounted through the first home paint.
      if (!reduced) await afterNextPaint(signal);
    } finally {
      if (operation.current === controller) {
        returning.current = false;
        operation.current = null;
        setPhase({ step: 'idle' });
      }
    }
  }, [reduced]);

  const fullWidth = phase.step === 'from-home' || phase.step === 'switch';
  const atHome = !hasProject && (phase.step === 'idle' || phase.step === 'preview');
  return {
    enter, enterRoom, finishRoomRestore, returnHome, openSidebar, closeProjectSidebar,
    isSidebarOpen: atHome || sidebar,
    atSteadyProjectHome: atHome,
    openingRoom: 'room' in phase && phase.room ? phase.id : undefined,
    pendingProjectId: 'id' in phase && phase.step !== 'preview' ? phase.id : undefined,
    inProjectHomeTransition: phase.step !== 'idle' && phase.step !== 'preview',
    pendingEnterWorkspaceFromHome: phase.step === 'from-home',
    isProjectEnterFullWidth: fullWidth,
    isProjectEnterTransition: fullWidth || phase.step === 'collapse',
    sidebarExpandingToHome: phase.step === 'expand-home',
    returnHomeClearingSelection: phase.step === 'clear-selection'
  };
}
