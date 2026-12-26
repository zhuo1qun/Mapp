import { useSyncExternalStore } from 'react';
import { getPreferences, subscribePreferences } from './store';

export const prefersReducedMotion = () => getPreferences().reduced;
export const useReducedMotion = () => useSyncExternalStore(subscribePreferences, prefersReducedMotion);
