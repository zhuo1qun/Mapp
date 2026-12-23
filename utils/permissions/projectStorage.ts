const decisionKey = 'mapp-project-storage-explained-v1';
type PromptState = 'hidden' | 'offer' | 'requesting' | 'declined';
let state: PromptState = 'hidden';
let checked = false;
let decided = false;
let pending: Promise<boolean> | undefined;
const listeners = new Set<() => void>();

export const storagePromptSnapshot = () => state;
export function subscribeStoragePrompt(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: PromptState) {
  state = next;
  listeners.forEach(listener => listener());
}

function rememberDecision() {
  decided = true;
  try { localStorage.setItem(decisionKey, '1'); } catch { /* Session only. */ }
}

// Only a completed user save can offer persistence. Never ask on startup or migration.
export async function offerStorageAfterSave() {
  if (checked || decided || typeof navigator === 'undefined') return;
  checked = true;
  try { if (localStorage.getItem(decisionKey)) return; } catch { /* Session only. */ }
  try {
    if (!navigator.storage?.persist || await navigator.storage.persisted?.()) return;
  } catch {
    checked = false;
    return;
  }
  if (!decided) publish('offer');
}

export function deferStoragePrompt() {
  rememberDecision();
  publish('hidden');
}

// Both entry points call this directly from a click. A failed attempt remains retryable.
export function requestPersistentProjectStorage(): Promise<boolean> {
  if (pending) return pending;
  rememberDecision();
  if (state === 'offer') publish('requesting');
  const request = async () => {
    try { return !!(await navigator.storage?.persist?.()); }
    catch { return false; }
  };
  pending = request().then(granted => {
    if (state === 'requesting') publish(granted ? 'hidden' : 'declined');
    return granted;
  }).finally(() => { pending = undefined; });
  return pending;
}
