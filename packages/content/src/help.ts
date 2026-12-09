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
export const REBUILT: L[] = [
  { ru: 'Горсовет постановил: отстроить заново', en: 'The council has voted: rebuild' },
  { ru: 'Горсовет постановил: отстроить. В точности так же', en: 'The council has voted: rebuild. Exactly as it was' },
  { ru: 'Горсовет: катастрофа признана плановой', en: 'The council: the disaster is declared scheduled' },
  { ru: 'Горсовет постановил: ничего не менять', en: 'The council has voted: change nothing' },
  { ru: 'Горсовет: единогласно. Отстроить', en: 'The council: unanimous. Rebuild' },
];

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
  strike1: { ru: 'Это твой городок. Ударь молнией в склад 🎆 — он мигает.', en: 'This is your town. Strike the blinking 🎆 depot with lightning.' },
  watch: { ru: 'Смотри: огонь идёт по рощам, жители бегут в храм 🔔. Держи кнопку мыши — быстрее.', en: 'Watch: fire runs along the groves, residents run to the temple 🔔. Hold the mouse to speed up.' },
  score: {
    ru: 'Очки = фишки × множитель. Храм дал множитель за каждого жителя внутри. Нажми на итог 🔍 — увидишь, откуда он.',
    en: 'Score = chips × multiplier. The temple added one per resident inside. Click the total 🔍 to see where it came from.',
  },
  quota: { ru: 'Каждый раунд нужно набрать квоту молитв 🙏 — полоска сверху. Не набрал — забег окончен.', en: 'Each round you must reach the prayer quota 🙏 (top bar). Miss it and the run ends.' },
  council: { ru: 'Горсовет отстраивает город. Выбери одно здание из трёх — на табличке видно, что оно делает.', en: 'The council rebuilds. Pick one of three buildings: each placard shows what it does.' },
  arrows: {
    ru: 'Наведи на клетку: оранжевые стрелки — кого здание заденет, синие — кто заденет его, пунктир — куда побегут жители.',
    en: 'Hover a cell: orange arrows show what it will hit, blue what will hit it, dotted where residents run.',
  },
  build2: { ru: 'Ставь здания цепочкой, чтобы один удар прошёл через весь город. Твои здания помечены 🔨.', en: 'Chain your buildings so one strike runs through the town. Yours are marked 🔨.' },
  strike2: { ru: 'Два удара за раунд. Выбери акт и наведи на клетку — увидишь первые шаги каскада, дальше «…?».', en: 'Two strikes per round. Pick an act and hover a cell to see the first steps; "…?" means it goes on.' },
  between: { ru: 'Город отстроен, но жители остались там, куда убежали. Полный храм — отличная цель для второго удара.', en: 'The town is rebuilt, but residents stay where they ran. A packed temple is a great second target.' },
  help: { ru: 'Все здания и акты — по кнопке ❓ вверху.', en: 'All buildings and acts: the ❓ button at the top.' },
} satisfies Record<string, L>;
export type TipId = keyof typeof TIPS;

export const HELP = {
  title: { ru: 'Как это работает', en: 'How it works' },
  loop: {
    ru: 'Раунд: горсовет строит 3 здания → ты бьёшь 2 актами божьими → каскад → очки против квоты. 3 сезона по 3 раунда.',
    en: 'A round: the council builds 3 buildings → you strike with 2 acts of God → the cascade → score against the quota. 3 seasons of 3 rounds.',
  },
  score: {
    ru: 'Очки = фишки (синие) × множитель (красный). Каждое здание срабатывает за каскад один раз. Жители не гибнут — бегут и молятся.',
    en: 'Score = chips (blue) × multiplier (red). Each building fires once per cascade. Residents never die: they run and pray.',
  },
  arrows: {
    ru: 'Стрелки при стройке: → кого здание заденет, ← кто заденет его, пунктир — куда побегут жители. 🔨 — твои здания.',
    en: 'Arrows while building: → what it will hit, ← what will hit it, dotted: where residents run. 🔨 marks your buildings.',
  },
  buildings: { ru: 'Здания', en: 'Buildings' },
  acts: { ru: 'Акты божьи', en: 'Acts of God' },
  ruins: { ru: 'Руины', en: 'Ruins' },
  close: { ru: 'Понятно', en: 'Got it' },
} satisfies Record<string, L>;

export function allHelpText(lang: Lang): string[] {
  return [KIND_RULE, ACT_RULE, RUIN_RULE, REACT_VERB, TIPS, HELP, { ...REBUILT }].flatMap((m) => Object.values(m as Record<string, L>).map((v) => v[lang]));
}
