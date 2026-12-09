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

/** Test harness only (Playwright): ?town=row/row/… (letters as in boardFromRows) and ?hand=spark,bolt. Not shown to players. */
export function testParams(): { town?: string[]; hand?: ('bolt' | 'flood' | 'meteor' | 'tornado' | 'spark' | 'quake')[]; mayorAt?: number } {
  const q = new URLSearchParams(location.search);
  const town = q.get('town');
  const hand = q.get('hand');
  const mayor = q.get('mayor');
  const acts = ['bolt', 'flood', 'meteor', 'tornado', 'spark', 'quake'] as const;
  return {
    ...(town ? { town: town.split('/') } : {}),
    ...(mayor ? { mayorAt: Number(mayor) } : {}),
    ...(hand ? { hand: hand.split(',').filter((a): a is (typeof acts)[number] => (acts as readonly string[]).includes(a)) } : {}),
  };
}
