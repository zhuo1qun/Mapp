/** Resolve false on cancellation so stale transitions cannot commit after a newer navigation. */
function wait(signal: AbortSignal, schedule: (done: () => void) => () => void): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const cancel = schedule(() => {
      signal.removeEventListener('abort', abort);
      resolve(true);
    });
    function abort() {
      cancel();
      resolve(false);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export function afterNextPaint(signal: AbortSignal) {
  return wait(signal, done => {
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(done); });
    return () => cancelAnimationFrame(frame);
  });
}

export function waitForAnimation(ms: number, signal: AbortSignal) {
  return wait(signal, done => {
    const timer = window.setTimeout(done, ms);
    return () => window.clearTimeout(timer);
  });
}
