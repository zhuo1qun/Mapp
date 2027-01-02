import { useSyncExternalStore, type SetStateAction } from 'react';

/** One key per browser preference so concurrent tabs can update unrelated fields. */
function displayPreference<T extends boolean | number>(name: string, fallback: T, min = 0, max = 1) {
  const key = 'mapp.display.' + name + '.v1';
  const valid = (v: unknown): v is T => typeof v === typeof fallback &&
    (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max));
  const read = () => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
      return valid(value) ? value : fallback;
    } catch { return fallback; }
  };
  let current = read();
  const snapshot = () => current;
  const listeners = new Set<() => void>();
  const publish = (value: T) => {
    if (current === value) return;
    current = value;
    listeners.forEach(fn => fn());
  };
  const update = (action: SetStateAction<T>) => {
    const value = typeof action === 'function' ? action(current) : action;
    if (!valid(value)) return;
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Session only. */ }
    publish(value);
  };
  const sync = (event: StorageEvent) => {
    if (event.key === key || event.key === null) publish(read());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const start = () => {
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  };
  return {
    start,
    useValue: () => [useSyncExternalStore(subscribe, snapshot), update] as const
  };
}

export const display = {
  retainSelection: displayPreference<boolean>('retainSelection', false),
  labels: displayPreference<boolean>('map.labels', false),
  mapMedia: displayPreference<boolean>('map.media', true),
  scale: displayPreference<boolean>('map.scale', true),
  pinSize: displayPreference<number>('map.pinSize', 1, 0.5, 2),
  labelSize: displayPreference<number>('map.labelSize', 1, 0.5, 2),
  imageSize: displayPreference<number>('map.imageSize', 1, 0.5, 2),
  cluster: displayPreference<number>('map.cluster', 40, 1, 100),
  boardMedia: displayPreference<boolean>('board.media', true)
};

export function startDisplayPreferences() {
  const stop = Object.values(display).map(item => item.start());
  return () => stop.forEach(unsubscribe => unsubscribe());
}
