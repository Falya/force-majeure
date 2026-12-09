/** All player-facing text (TZ §2: ≤ 800 words per language). RU is the default, EN is a working translation. */
import type { Act, Kind } from '@fm/sim';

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
  season: { ru: 'Сезон', en: 'Season' },
  round: { ru: 'раунд', en: 'round' },
  prayers: { ru: 'Молитвы', en: 'Prayers' },
  council: { ru: 'Горсовет постановил: отстроить заново. Что строим?', en: 'The council has voted: rebuild. What do we build?' },
  rebuilt: { ru: 'Горсовет постановил: отстроить заново', en: 'The council has voted: rebuild' },
  hand: { ru: 'Акты божьи', en: 'Acts of God' },
  nextHand: { ru: 'На этот раунд', en: 'This round' },
  strikeHint: { ru: 'Выбери акт и клетку', en: 'Pick an act and a cell' },
  buildHint: { ru: 'Выбери здание и клетку', en: 'Pick a building and a cell' },
  tapAgain: { ru: 'ещё раз — подтвердить', en: 'again to confirm' },
  roundDone: { ru: 'Раунд', en: 'Round' },
  toCouncil: { ru: 'В горсовет', en: 'To the council' },
  won: { ru: 'Город выстоял. Город голосует за ещё одно лето.', en: 'The town held. The town votes for another summer.' },
  lost: { ru: 'Молитв не хватило. Горсовет распущен.', en: 'Not enough prayers. The council is dissolved.' },
  again: { ru: 'Ещё забег', en: 'Another run' },
  journal: { ru: 'Журнал каскада', en: 'Cascade log' },
  hold: { ru: 'держи — быстрее', en: 'hold to speed up' },
  linksHint: { ru: 'Стрелки — кого оно заденет', en: 'Arrows: what it will hit' },
  firstHint: { ru: 'Ударь молнией в склад 🎆', en: 'Strike the 🎆 depot with lightning' },
  bestCascade: { ru: 'Лучший каскад', en: 'Best cascade' },
  skip: { ru: 'Пропустить', en: 'Skip' },
  survey: { ru: 'Пара вопросов — минута', en: 'A few questions — one minute' },
  thanks: { ru: 'Спасибо!', en: 'Thank you!' },
  music: { ru: 'Музыка', en: 'Music' },
  gotIt: { ru: 'Понятно', en: 'Got it' },
  whatsUp: { ru: 'Что происходит', en: 'What is happening' },
} as const;

export type TextKey = keyof typeof TEXT;

export function t(key: TextKey, lang: Lang): string {
  return TEXT[key][lang];
}

export const KIND_NAME: Record<Kind, { ru: string; en: string }> = {
  grove: { ru: 'Роща', en: 'Grove' },
  gas: { ru: 'Заправка', en: 'Gas station' },
  fireworks: { ru: 'Склад фейерверков', en: 'Fireworks depot' },
  tower: { ru: 'Водонапорная башня', en: 'Water tower' },
  church: { ru: 'Храм', en: 'Temple' },
  tv: { ru: 'Телефургон', en: 'TV van' },
  zoo: { ru: 'Зоопарк', en: 'Zoo' },
  food: { ru: 'Бесплатная еда', en: 'Free food' },
  bank: { ru: 'Банк', en: 'Bank' },
  windmill: { ru: 'Ветряк', en: 'Windmill' },
  house: { ru: 'Дома', en: 'Houses' },
};

export const ACT_NAME: Record<Act, { ru: string; en: string }> = {
  bolt: { ru: 'Молния', en: 'Lightning' },
  flood: { ru: 'Потоп', en: 'Flood' },
  meteor: { ru: 'Метеорит', en: 'Meteor' },
  tornado: { ru: 'Смерч с коровой', en: 'Tornado with a cow' },
  spark: { ru: 'Искра', en: 'Spark' },
  quake: { ru: 'Землетрясение', en: 'Earthquake' },
};

/** Every string, for the word-count check. */
export function allText(lang: Lang): string[] {
  return [...Object.values(TEXT), ...Object.values(KIND_NAME), ...Object.values(ACT_NAME)].map((v) => v[lang]);
}
