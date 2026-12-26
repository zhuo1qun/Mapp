/** Browser-only preferences. Persist the user's choice, never the resolved system value. */
export const languages = ['zh-CN', 'en', 'system'] as const;
export const motions = ['system', 'reduce', 'full'] as const;
export type Language = typeof languages[number];
export type Motion = typeof motions[number];

export function resolveLanguage(choice: Language, browserLanguage: string) {
  return choice === 'system' ? (/^zh(?:-|$)/i.test(browserLanguage) ? 'zh-CN' : 'en') : choice;
}

export function resolveMotion(choice: Motion, reduce: boolean) {
  return choice === 'system' ? reduce : choice === 'reduce';
}

const keys = { language: 'mapp.ui.language.v1', motion: 'mapp.ui.motion.v1' };
function read<T extends string>(key: string, choices: readonly T[]): T {
  try {
    const value = localStorage.getItem(key);
    return choices.find(item => item === value) ?? choices[0];
  } catch { return choices[0]; }
}
const systemMotion = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
function resolve(language: Language, motion: Motion) {
  return {
    language, motion,
    locale: resolveLanguage(language, typeof navigator === 'undefined' ? 'zh' : navigator.language),
    reduced: resolveMotion(motion, !!systemMotion?.matches)
  };
}
let state = resolve(read(keys.language, languages), read(keys.motion, motions));
const listeners = new Set<() => void>();
export const getPreferences = () => state;
export function subscribePreferences(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function publish(language: Language, motion: Motion) {
  state = resolve(language, motion);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = state.locale;
    document.documentElement.dataset.motion = state.reduced ? 'reduce' : 'full';
  }
  listeners.forEach(listener => listener());
}
function persist(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Keep the in-memory choice in private browsing. */ }
}
export function setLanguage(choice: Language) {
  persist(keys.language, choice);
  publish(choice, state.motion);
}
export function setMotion(choice: Motion) {
  persist(keys.motion, choice);
  publish(state.language, choice);
}

export function startPreferences() {
  const refresh = () => publish(state.language, state.motion);
  const sync = (event: StorageEvent) => {
    if (event.key && event.key !== keys.language && event.key !== keys.motion) return;
    publish(event.key === keys.motion ? state.language : read(keys.language, languages),
      event.key === keys.language ? state.motion : read(keys.motion, motions));
  };
  refresh();
  systemMotion?.addEventListener?.('change', refresh);
  window.addEventListener('languagechange', refresh);
  window.addEventListener('storage', sync);
  return () => {
    systemMotion?.removeEventListener?.('change', refresh);
    window.removeEventListener('languagechange', refresh);
    window.removeEventListener('storage', sync);
  };
}
