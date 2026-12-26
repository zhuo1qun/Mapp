import { useSyncExternalStore } from 'react';
import { translateEnglish } from './messages';
import { getPreferences, subscribePreferences } from './preferences/store';

const translations = {
  'zh-CN': {
    locale: 'zh-CN',
    msg: (key: string) => key,
    t: (chinese: string, _english: string) => chinese
  },
  en: {
    locale: 'en',
    msg: translateEnglish,
    t: (_chinese: string, english: string) => english
  }
} as const;

const getTranslations = () => translations[getPreferences().locale];

export function useI18n() {
  return useSyncExternalStore(subscribePreferences, getTranslations);
}

/** Only use with interface copy. Leave user labels, tags and serialized values untouched. */
export function useMessages() {
  return useI18n().msg;
}
