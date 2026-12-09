/** All player-facing text (TZ §2: ≤ 800 words per language). RU is the default, EN is a working translation. */
export type Lang = 'ru' | 'en';

const TEXT = {
  title: { ru: 'ФОРС-МАЖОР', en: 'FORCE MAJEURE' },
  newRun: { ru: 'Новый забег', en: 'New run' },
  firstRun: { ru: 'Начать', en: 'Start' },
  volume: { ru: 'Громкость', en: 'Volume' },
  language: { ru: 'English', en: 'Русский' },
  paused: { ru: 'Пауза', en: 'Paused' },
  resume: { ru: 'Продолжить', en: 'Resume' },
  restart: { ru: 'Заново', en: 'Restart' },
  toMenu: { ru: 'В меню', en: 'Main menu' },
  downloadLog: { ru: 'Скачать лог', en: 'Download log' },
  next: { ru: 'Дальше', en: 'Next' },
} as const;

export type TextKey = keyof typeof TEXT;

export function t(key: TextKey, lang: Lang): string {
  return TEXT[key][lang];
}

/** Every string, for the word-count check. */
export function allText(lang: Lang): string[] {
  return Object.values(TEXT).map((v) => v[lang]);
}
