import { zhCN } from './messages';
import type { CanvasShapeItem } from './types/design';

export type Language = 'en' | 'zh-CN';
export type Preference = Language | 'auto';
type Message = keyof typeof zhCN;
const storageKey = 'open-design.language';
const listeners = new Set<() => void>();
let hostLocale: string | undefined;

function readPreference(): Preference {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === 'en' || stored === 'zh-CN') return stored;
  } catch { /* Sandboxed clients can still switch for the current session. */ }
  return 'auto';
}

let preference = readPreference();

function resolveLanguage(): Language {
  if (preference !== 'auto') return preference;
  const locale = hostLocale || (typeof navigator !== 'undefined' && navigator.language) || 'en';
  return /^zh(?:[-_]|$)/i.test(locale) ? 'zh-CN' : 'en';
}

let language = resolveLanguage();
export const getLanguage = () => language;
export const getPreference = () => preference;

function update() {
  language = resolveLanguage();
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  listeners.forEach(listener => listener());
}

export function setHostLocale(locale?: string) {
  if (hostLocale === locale) return;
  hostLocale = locale;
  update();
}

export function setPreference(value: Preference) {
  preference = value;
  try {
    if (value === 'auto') window.localStorage.removeItem(storageKey);
    else window.localStorage.setItem(storageKey, value);
  } catch { /* Storage may be disabled by the host. */ }
  update();
}

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== 'undefined') {
    window.addEventListener('languagechange', update);
    update();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && typeof window !== 'undefined') window.removeEventListener('languagechange', update);
  };
}

// Only translate authored UI strings. Insert project content after choosing the translation.
export function t(key: Message, ...values: unknown[]): string {
  return formatMessage(language, key, ...values);
}

export function shapeName(kind: CanvasShapeItem['kind']): string {
  const key = { rectangle: 'Rectangle', ellipse: 'Oval', line: 'Line', arrow: 'Arrow', drawing: 'Drawing' } as const;
  return t(key[kind]);
}

export function formatMessage(locale: Language, key: Message, ...values: unknown[]): string {
  const message = locale === 'zh-CN' ? zhCN[key] : key;
  return values.length ? message.replace(/\{(\d+)\}/g, (_, slot) => String(values[Number(slot)])) : message;
}
