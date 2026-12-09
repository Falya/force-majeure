/** Player settings and link parameters. Storage is a convenience: every access is guarded. */
import type { Lang } from '@fm/content';

export interface Settings {
  lang: Lang;
  /** 0–100 */
  volume: number;
  music: boolean;
}

const KEY = 'fm.settings';

export function loadSettings(): Settings {
  const def: Settings = { lang: 'ru', volume: 70, music: true };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) Object.assign(def, JSON.parse(raw) as Partial<Settings>);
  } catch {
    /* private mode */
  }
  const l = new URLSearchParams(location.search).get('lang');
  if (l === 'en' || l === 'ru') def.lang = l;
  return def;
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function flag(name: string): boolean {
  try {
    return localStorage.getItem(`fm.${name}`) === '1';
  } catch {
    return false;
  }
}

export function setFlag(name: string): void {
  try {
    localStorage.setItem(`fm.${name}`, '1');
  } catch {
    /* ignore */
  }
}

/** ?seed=… from the link */
export function linkSeed(): string | null {
  return new URLSearchParams(location.search).get('seed');
}

export function randomSeed(): string {
  return `r-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Strike preview depth (TZ §4 A/B flag): `?preview=2` shows the first two cascade steps exactly and "…?" after;
 * `?preview=full` shows the whole cascade. Default: full (author asked for more information, 2026-12-09); VITE_PREVIEW=2 flips the build default.
 */
export function previewMode(): '2' | 'full' {
  const q = new URLSearchParams(location.search).get('preview');
  if (q === '2' || q === 'full') return q;
  return import.meta.env.VITE_PREVIEW === '2' ? '2' : 'full';
}

/** Coach tips already seen in this browser. */
export function seenTips(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem('fm.tips') ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function markTip(id: string): void {
  try {
    const s = seenTips();
    s.add(id);
    localStorage.setItem('fm.tips', JSON.stringify([...s]));
  } catch {
    /* ignore */
  }
}
