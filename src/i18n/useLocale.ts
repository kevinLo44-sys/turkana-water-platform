import { useEffect, useState } from 'react';
import { translate, type Locale, type MessageKey } from './messages';

const KEY = 'twp-locale';

function readLocale(): Locale {
  try {
    return localStorage.getItem(KEY) === 'sw' ? 'sw' : 'en';
  } catch {
    return 'en';
  }
}

let locale: Locale = typeof localStorage === 'undefined' ? 'en' : readLocale();
const listeners = new Set<(next: Locale) => void>();

export function setLocale(next: Locale): void {
  locale = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // The choice still applies for this visit if storage is blocked.
  }
  listeners.forEach((listener) => listener(locale));
}

export function useLocale(): { locale: Locale; setLocale: (next: Locale) => void; t: (key: MessageKey) => string } {
  const [current, setCurrent] = useState(locale);
  useEffect(() => {
    const listener = (next: Locale) => setCurrent(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return {
    locale: current,
    setLocale,
    t: (key) => translate(current, key),
  };
}
