/** All player-facing text (TZ §2: ≤ 800 words per language). RU is the default, EN is a working translation. */
import type { Act, Boss, ComboId, Kind } from '@fm/sim';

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
  rebuilt: { ru: 'Горсовет постановил: отстроить заново', en: 'The council has voted: rebuild' },
  hand: { ru: 'Акты божьи', en: 'Acts of God' },
  nextHand: { ru: 'На этот раунд', en: 'This round' },
  strikeHint: { ru: 'Выбери акт и клетку', en: 'Pick an act and a cell' },
  buildHint: { ru: 'Выбери здание и клетку', en: 'Pick a building and a cell' },
  tapAgain: { ru: 'ещё раз — подтвердить', en: 'again to confirm' },
  roundDone: { ru: 'Раунд', en: 'Round' },
  toFair: { ru: 'На ярмарку', en: 'To the fair' },
  fair: { ru: 'Ярмарка подрядчиков', en: 'Contractors’ fair' },
  free: { ru: 'Горсовет строит бесплатно', en: 'The council builds for free' },
  forSale: { ru: 'Продаётся', en: 'For sale' },
  decrees: { ru: 'Указы', en: 'Decrees' },
  reroll: { ru: 'Обновить', en: 'Restock' },
  plot: { ru: 'Участок', en: 'Plot' },
  plots: { ru: 'участки', en: 'plots' },
  upgrade: { ru: 'Улучшить', en: 'Upgrade' },
  burn: { ru: 'Сжечь карту', en: 'Burn a card' },
  buyAct: { ru: 'Купить акт', en: 'Buy an act' },
  discard: { ru: 'Сброс', en: 'Discard' },
  omen: { ru: 'предвестник, не тратит удар', en: 'omen, free' },
  withThis: { ru: 'с этим', en: 'with this' },
  insurance: { ru: 'Твоё снесли — тебе платят', en: 'They wrecked yours, you get paid' },
  payInsurance: { ru: 'страховка', en: 'insurance' },
  payQuota: { ru: 'квота', en: 'quota' },
  payOver: { ru: 'сверх квоты', en: 'overkill' },
  payInterest: { ru: 'проценты', en: 'interest' },
  payBoss: { ru: 'постановление', en: 'ordinance' },
  ordinance: { ru: 'Постановление на раунд', en: 'Ordinance for round' },
  source: { ru: 'Источник: это поставил ТЫ', en: 'Source: YOU built this' },
  postcard: { ru: 'Открытка', en: 'Postcard' },
  copySeed: { ru: 'Скопировать сид', en: 'Copy seed' },
  planned: { ru: 'ПЛАНОВАЯ', en: 'SCHEDULED' },
  noVictims: { ru: '0 ПОСТРАДАВШИХ', en: '0 CASUALTIES' },
  landmark: { ru: 'ДОСТОПРИМЕЧАТЕЛЬНОСТЬ', en: 'LANDMARK' },
  notHere: { ru: 'НЕ СЮДА', en: 'NOT HERE' },
  won: { ru: 'Город выстоял. Город голосует за ещё одно лето.', en: 'The town held. The town votes for another summer.' },
  lost: { ru: 'Молитв не хватило. Горсовет распущен.', en: 'Not enough prayers. The council is dissolved.' },
  again: { ru: 'Ещё забег', en: 'Another run' },
  journal: { ru: 'Журнал каскада', en: 'Cascade log' },
  hold: { ru: 'держи — быстрее', en: 'hold to speed up' },
  firstHint: { ru: 'Ударь молнией в склад 🎆', en: 'Strike the 🎆 depot with lightning' },
  bestCascade: { ru: 'Лучший каскад', en: 'Best cascade' },
  skip: { ru: 'Пропустить', en: 'Skip' },
  survey: { ru: 'Пара вопросов — минута', en: 'A few questions — one minute' },
  thanks: { ru: 'Спасибо!', en: 'Thank you!' },
  music: { ru: 'Музыка', en: 'Music' },
  gotIt: { ru: 'Понятно', en: 'Got it' },
  whatsUp: { ru: 'Что происходит', en: 'What is happening' },
  round1: { ru: 'раунд', en: 'round' },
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
  office: { ru: 'Страховая контора', en: 'Insurance office' },
  monument: { ru: 'Памятник мэру', en: 'Mayor’s statue' },
  firehouse: { ru: 'Пожарная часть', en: 'Fire station' },
  museum: { ru: 'Музей катастроф', en: 'Disaster museum' },
  telecom: { ru: 'Телебашня', en: 'TV mast' },
  barn: { ru: 'Коровник', en: 'Cowshed' },
  belfry: { ru: 'Колокольня', en: 'Bell tower' },
  pawnshop: { ru: 'Ломбард', en: 'Pawnshop' },
  newsroom: { ru: 'Редакция', en: 'Newsroom' },
  circus: { ru: 'Цирк', en: 'Circus' },
};

/** Ordinances (bosses, iteration 2 §2.6): ≤ 6 words on the shield + the rule. */
export const BOSS_NAME: Record<Boss, { ru: string; en: string }> = {
  fire: { ru: 'Пожарная инспекция', en: 'Fire inspection' },
  crowd: { ru: 'Комендантский час', en: 'Curfew' },
  money: { ru: 'Страховой следователь', en: 'Insurance investigator' },
  herd: { ru: 'Запрет выгула', en: 'No walking animals' },
  sky: { ru: 'Молнии здесь запрещены', en: 'No lightning here' },
  press: { ru: 'Пресс-конференция мэра', en: 'Mayor’s press conference' },
};

export const BOSS_RULE: Record<Boss, { ru: string; en: string }> = {
  fire: { ru: 'первый огонь в каскаде гаснет', en: 'the first fire of a cascade goes out' },
  crowd: { ru: 'на первый акт жители не бегут, на второй бегут все', en: 'nobody runs on the first act, everybody on the second' },
  money: { ru: 'банк ×1,5, страховка не платит', en: 'bank ×1.5, no insurance' },
  herd: { ru: 'стадо и смерч — не дальше 3 клеток', en: 'herds and tornadoes go 3 cells at most' },
  sky: { ru: 'закрыт ряд, куда ты бил чаще всего', en: 'the row you hit most is closed' },
  press: { ru: 'один удар, квота ×0,6', en: 'one strike, quota ×0.6' },
};

/** Named combos (iteration 2 §4.3). */
export const COMBO_NAME: Record<ComboId, { ru: string; en: string }> = {
  bbq: { ru: 'Барбекю в зоопарке', en: 'Zoo barbecue' },
  salute: { ru: 'Молебен с салютом', en: 'Service with fireworks' },
  panic: { ru: 'Банковская паника', en: 'Bank panic' },
  missionary: { ru: 'Корова-миссионер', en: 'Missionary cow' },
  claim: { ru: 'Страховой случай года', en: 'Claim of the year' },
  planned: { ru: 'Плановое мероприятие', en: 'Scheduled event' },
  mayorTv: { ru: 'Мэр в эфире', en: 'Mayor on air' },
  inTime: { ru: 'Успели!', en: 'Just in time!' },
  holyWater: { ru: 'Святая вода', en: 'Holy water' },
  relay: { ru: 'Эстафета', en: 'Relay race' },
  faith: { ru: 'Банк уверовал', en: 'The bank found faith' },
  domino: { ru: 'Весь город в деле', en: 'The whole town joins in' },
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
  return [...Object.values(TEXT), ...Object.values(KIND_NAME), ...Object.values(ACT_NAME), ...Object.values(BOSS_NAME), ...Object.values(BOSS_RULE), ...Object.values(COMBO_NAME)].map(
    (v) => v[lang],
  );
}
