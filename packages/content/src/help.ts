/**
 * Explanations (author request 2026-12-09: more hints, a tutorial, more information):
 * one-line rules for buildings, acts and ruins; step captions for the cascade; tutorial coach tips.
 */
import type { Act, CascadeEvent, Kind, Ruin } from '@fm/sim';
import type { Lang } from './text';

type L = { ru: string; en: string };

export const KIND_RULE: Record<Kind, L> = {
  grove: { ru: 'Горит и поджигает соседей слева, справа, сверху и снизу.', en: 'Burns and sets fire to its four neighbours.' },
  gas: { ru: 'Взрывается: задевает все 8 клеток вокруг.', en: 'Explodes, hitting all 8 cells around it.' },
  fireworks: { ru: 'Бьёт взрывом по прямой в 4 стороны на 2 клетки.', en: 'Blasts in 4 straight lines, 2 cells each.' },
  tower: { ru: 'Пускает воду по своему ряду: горючее тушит, остальное срабатывает.', en: 'Floods its row: douses what burns, sets off the rest.' },
  church: { ru: '+1 к множителю за каждого жителя внутри. Сначала согнать толпу, потом задеть.', en: '+1 multiplier per resident inside. Gather a crowd first, then hit it.' },
  tv: { ru: 'Повторяет очки предыдущего события каскада.', en: 'Repeats the score of the previous event.' },
  zoo: { ru: 'Выпускает стадо по прямой прочь от удара; стадо задевает всё на пути.', en: 'Releases a herd straight away from the hit; it tramples everything in line.' },
  food: { ru: 'Жители бегут сюда, а не в храм. +10 очков за каждого.', en: 'Residents run here instead of the temple. +10 per resident.' },
  bank: { ru: 'Множитель ×2. Чем позже в каскаде, тем лучше.', en: 'Multiplier ×2. The later in the cascade, the better.' },
  windmill: { ru: 'Поворачивает пришедший удар на 90° и шлёт дальше. Сам цел.', en: 'Turns the incoming hit 90° and sends it on. Survives.' },
  house: { ru: '3 жителя. Задели дом — бегут к еде или в храм.', en: '3 residents. Hit the house and they run to food or the temple.' },
  office: { ru: 'Страховой случай платит $2 вместо $1.', en: 'Each claim pays $2 instead of $1.' },
  monument: { ru: 'Неразрушим. Каждое попадание ×1,5, до трёх раз.', en: 'Indestructible. Each hit ×1.5, up to three times.' },
  firehouse: { ru: 'После каскада поливает ближайшее здание — оно срабатывает.', en: 'After the cascade it hoses the nearest building, which fires.' },
  museum: { ru: '+1× за каждое новое комбо забега, отдаёт при попадании.', en: '+1× per new combo this run, paid out when hit.' },
  telecom: { ru: '📺 повторяют самое крупное событие, а не последнее.', en: '📺 repeat the biggest event, not the last one.' },
  barn: { ru: 'Корова приземляется дважды: второй раз на 3 клетки дальше.', en: 'The cow lands twice, the second time 3 cells further.' },
  belfry: { ru: '+1× за каждого жителя во всех храмах.', en: '+1× per resident in all temples.' },
  pawnshop: { ru: '+2× за каждые $5 в кармане, до +12.', en: '+2× per $5 in your pocket, up to +12.' },
  newsroom: { ru: 'Видны 3 верхние карты колоды. Сброс +1.', en: 'Shows the top 3 cards. +1 discard.' },
  circus: { ru: 'Толпа из убежища бежит в следующее и задевает его, до 3 раз.', en: 'A crowd leaving a refuge runs into the next one and sets it off, up to 3 times.' },
};

/** Upgraded acts (decree "Upgrade"). */
export const ACT_UP: Partial<Record<Act, L>> = {
  bolt: { ru: 'три прыжка', en: 'three jumps' },
  meteor: { ru: 'крест радиуса 2', en: 'cross of radius 2' },
  spark: { ru: 'искра в две клетки', en: 'sparks two cells' },
  tornado: { ru: 'путь 5 клеток', en: 'a 5-cell path' },
};

export const ACT_RULE: Record<Act, L> = {
  bolt: { ru: 'Бьёт в клетку и дважды перескакивает на ближайшее здание.', en: 'Hits a cell, then jumps twice to the nearest building.' },
  flood: { ru: 'Волна по ряду слева направо: тушит горючее, остальное смывает, воронки заполняет.', en: 'A wave along the row: douses what burns, washes away the rest, fills craters.' },
  meteor: { ru: 'Сносит крестом, горящие обломки поджигают 4 клетки по диагоналям.', en: 'Smashes a cross; burning debris ignites the 4 diagonal cells.' },
  tornado: { ru: '4 клетки по диагонали, уносит жителей с пути — туда, где падает корова.', en: '4 cells diagonally; carries residents off its path to where the cow lands.' },
  spark: { ru: 'Пожар: в этот раз огонь передаёт дальше всё, что горит, а не только роща.', en: 'Wildfire: this time everything that burns passes the fire on, not just groves.' },
  quake: { ru: 'Сдвигает ряд вправо и трясёт его: каждое здание в ряду срабатывает.', en: 'Shifts the row right and shakes it: every building in the row fires.' },
};

/** Deadpan council lines after each act and each round (humour from the system, TZ §5). */
export const REBUILT: L[] = [{ ru: 'Горсовет постановил: отстроить заново', en: 'The council has voted: rebuild' }];

export function minutes(lang: Lang, destroyed: number, ran: number, score: number): string {
  return lang === 'ru'
    ? `Протокол: разрушено зданий — ${destroyed}, жителей разбежалось — ${ran}, пострадавших — 0. Молитв — ${score}.`
    : `Minutes: buildings destroyed ${destroyed}, residents fled ${ran}, casualties 0. Prayers ${score}.`;
}

export const RUIN_RULE: Record<Ruin, L> = {
  ash: { ru: 'Пепелище: больше не горит.', en: 'Ashes: will not burn again.' },
  crater: { ru: 'Воронка: вода её заполнит, +20.', en: 'Crater: water fills it, +20.' },
  rubble: { ru: 'Завал.', en: 'Rubble.' },
  pond: { ru: 'Пруд.', en: 'Pond.' },
};

/** What a building "does" in a caption. */
const REACT_VERB: Record<Kind, L> = {
  grove: { ru: 'загорелась', en: 'caught fire' },
  gas: { ru: 'взорвалась', en: 'exploded' },
  fireworks: { ru: 'рванул', en: 'went off' },
  tower: { ru: 'пустила воду', en: 'let the water out' },
  church: { ru: 'молится', en: 'prays' },
  tv: { ru: 'повтор в эфире', en: 'shows a replay' },
  zoo: { ru: 'выпустил стадо', en: 'released the herd' },
  food: { ru: 'кормит толпу', en: 'feeds the crowd' },
  bank: { ru: 'сыплет монетами', en: 'spills its coins' },
  windmill: { ru: 'развернул удар', en: 'turned the hit' },
  house: { ru: 'задеты', en: 'are hit' },
  office: { ru: 'оформляет случай', en: 'files a claim' },
  monument: { ru: 'стоит', en: 'stands' },
  firehouse: { ru: 'выехала', en: 'rolls out' },
  museum: { ru: 'открыл фонды', en: 'opens its vaults' },
  telecom: { ru: 'в эфире', en: 'is on air' },
  barn: { ru: 'мычит', en: 'moos' },
  belfry: { ru: 'звонит', en: 'rings' },
  pawnshop: { ru: 'выдаёт залог', en: 'pays out' },
  newsroom: { ru: 'верстает', en: 'goes to print' },
  circus: { ru: 'даёт представление', en: 'puts on a show' },
};

/** A caption for one event (null for events not worth a line). `name` resolves building names. */
export function caption(e: CascadeEvent, lang: Lang, name: (k: Kind) => string, nameAt: (cell: number) => string, act: Act | null = null): string | null {
  const score = [e.chips ? `+${e.chips}` : '', e.multAdd ? `+${e.multAdd}×` : '', e.multX !== 1 ? `×${e.multX}` : ''].filter(Boolean).join(' ');
  const ru = lang === 'ru';
  switch (e.type) {
    case 'react': {
      if (!e.b) return null;
      const tail = score ? `: ${score}` : '';
      if (act === 'tornado' && e.hit === 'strike')
        return e.b === 'church'
          ? ru ? `Корова приземлилась на храм. Прихожане сочли это знаком${tail}` : `The cow landed on the temple. The faithful took it as a sign${tail}`
          : ru ? `Корова приземлилась на: ${name(e.b)}${tail}` : `The cow landed on: ${name(e.b)}${tail}`;
      if (act === 'bolt' && e.hit === 'strike' && e.from >= 0) return ru ? `Молния перескочила → ${name(e.b)}${tail}` : `Lightning jumped → ${name(e.b)}${tail}`;
      if (e.hit === 'shake') return ru ? `${name(e.b)} трясётся${tail}` : `${name(e.b)} shakes${tail}`;
      return `${name(e.b)} — ${REACT_VERB[e.b][lang]}${tail}`;
    }
    case 'flee':
      if (!e.n) return null;
      if (e.hit === 'wind') return ru ? `Смерч унёс ${e.n} жит. туда, где сядет корова` : `The tornado carried ${e.n} residents to where the cow lands`;
      if ((e.to ?? -1) < 0) return lang === 'ru' ? `${e.n} жит. мечутся — бежать некуда` : `${e.n} residents panic: nowhere to run`;
      return lang === 'ru' ? `${e.n} жит. бегут → ${nameAt(e.to!)}` : `${e.n} residents run → ${nameAt(e.to!)}`;
    case 'fill':
      return lang === 'ru' ? `Воронка стала прудом: ${score}` : `A crater became a pond: ${score}`;
    case 'shift':
      return lang === 'ru' ? 'Ряд сдвинулся вправо' : 'The row shifted right';
    default:
      return null;
  }
}

/** Tutorial / first-time coach tips, shown once each (the first run shows all of them in order). */
export const TIPS = {
  strike1: { ru: 'Ударь молнией в склад 🎆 — он мигает.', en: 'Strike the blinking 🎆 depot with lightning.' },
  fair: { ru: 'Твоё снесли — тебе платят. Чем больше твоих 🔨 рухнет, тем больше $.', en: 'They wrecked yours, you get paid. The more of your 🔨 fall, the more $.' },
  build: { ru: 'Наведи здание на клетку — увидишь, сколько даст каждый акт.', en: 'Hover a building over a cell to see what each act would score.' },
} satisfies Record<string, L>;
export type TipId = keyof typeof TIPS;

export const HELP = {
  title: { ru: 'Как это работает', en: 'How it works' },
  loop: {
    ru: 'Раунд: ярмарка → 2 удара и 1 предвестник → очки против квоты → выплата. Каждый третий раунд — постановление. 3 сезона по 3 раунда.',
    en: 'A round: the fair → 2 strikes and 1 omen → score vs the quota → payout. Every third round has an ordinance. 3 seasons of 3 rounds.',
  },
  money: {
    ru: 'Деньги: твоё 🔨 снесли — страховка $1; квота $3; сверх квоты до $4; $1 за каждые $5 в кармане.',
    en: 'Money: one of your 🔨 wrecked pays $1; quota $3; overkill up to $4; $1 per $5 in your pocket.',
  },
  score: {
    ru: 'Очки = фишки (синие) × множитель (красный). Каждое здание срабатывает за каскад один раз. Жители не гибнут — бегут и молятся.',
    en: 'Score = chips (blue) × multiplier (red). Each building fires once per cascade. Residents never die: they run and pray.',
  },
  arrows: {
    ru: 'Стрелки при стройке: → кого заденет, ← кто заденет его. Золотая рамка — особое здание, нужен свободный участок.',
    en: 'Arrows while building: → what it hits, ← what hits it. Gold frame: a special building, needs a free plot.',
  },
  buildings: { ru: 'Здания', en: 'Buildings' },
  acts: { ru: 'Акты божьи', en: 'Acts of God' },
  ruins: { ru: 'Руины', en: 'Ruins' },
  close: { ru: 'Понятно', en: 'Got it' },
} satisfies Record<string, L>;

export function allHelpText(lang: Lang): string[] {
  return [KIND_RULE, ACT_RULE, ACT_UP as Record<string, L>, RUIN_RULE, REACT_VERB, TIPS, HELP, { ...REBUILT }].flatMap((m) => Object.values(m as Record<string, L>).map((v) => v[lang]));
}
