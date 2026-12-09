/**
 * A run (iteration 2 §2): 3 seasons × 3 rounds. Pure state machine: applyAction(state, action) → new state.
 *
 * Round order: [the fair, except before round 1; the hand is already dealt] → up to 2 strikes and 1 omen, 1 discard →
 * score vs quota → payout (quota, overkill, interest, boss) → the next fair.
 * Insurance is paid during the round: +$1 for every one of the player's 🔨 buildings a cascade destroys (once per building per round).
 * After every act the council rebuilds every destroyed building where it stood; ruins of empty plots stay.
 * Residents stay where they ran until the round ends; holy cows too.
 * Bosses (§2.6): every cascade adds signatures to the complaint of its main link's family; after the 2nd round of a season
 * the council issues an ordinance against the leading complaint, in force in the 3rd round only.
 */
import { boardFromRows, homes, newCity } from './city';
import { freeOffers, shopFor, suitedSpecial, type Fair } from './fair';
import { makeRng, type Rng } from './rng';
import { quota, DEFAULT_RULES, type Rules } from './rules';
import { resolve, type ResolveCtx } from './resolve';
import {
  ACTS,
  FAMILIES5,
  N,
  W,
  isOmen,
  isSpecial,
  yOf,
  type Act,
  type Board,
  type Boss,
  type Cascade,
  type ComboId,
  type Family,
  type Kind,
} from './types';

export type Phase = 'fair' | 'strike' | 'score' | 'won' | 'lost';

export interface StrikeRecord {
  round: number;
  act: Act;
  target: number;
  score: number;
  steps: number;
  scoringSteps: number;
  events: number;
  money: number;
  combos: ComboId[];
}

export interface Placement {
  round: number;
  kind: Kind;
  at: number;
  /** what stood there before (null = empty plot or ruin) */
  replaced: Kind | null;
  /** how it came: the council's free build, or bought (price) */
  price: number;
}

export interface Payout {
  insurance: number;
  quota: number;
  overkill: number;
  interest: number;
  boss: number;
}

export interface RoundRecord {
  round: number;
  quota: number;
  score: number;
  boss: Boss | null;
  payout?: Payout;
}

export interface RunState {
  seed: string;
  tutorial: boolean;
  round: number;
  phase: Phase;
  board: Board;
  hand: Act[];
  deck: Act[];
  used: Act[];
  shuffles: number;
  strikesLeft: number;
  omensLeft: number;
  discardsLeft: number;
  /** acts played this round */
  strikeNo: number;
  roundScore: number;
  quota: number;
  /** ---- money ---- */
  money: number;
  /** licences for special buildings */
  plots: number;
  /** +$ on the next plot (hysteria at 1 000 %) */
  plotSurcharge: number;
  /** insurance earned this round */
  roundInsurance: number;
  /** the player's buildings already paid for this round */
  paidRound: number[];
  income: Payout;
  /** upgraded acts */
  up: Act[];
  fair: Fair | null;
  /** a special is guaranteed at the next fair (boss beaten) */
  owedSpecial: boolean;
  /** ---- complaints and bosses ---- */
  complaints: Record<Family, number>;
  /** ordinance in force this round */
  boss: Boss | null;
  /** the row closed by "No lightning here" */
  bannedRow: number;
  /** strikes per row (for "No lightning here") */
  rowHits: number[];
  bossesBeaten: number;
  /** ---- characters ---- */
  /** the mayor cuts the ribbon on the player's last building (-1 = none yet) */
  mayorAt: number;
  cowFlights: number;
  combosSeen: ComboId[];
  /** temples a flood filled earlier this round (holy water) */
  blessed: number[];
  /** ---- history ---- */
  last: Cascade | null;
  strikes: StrikeRecord[];
  placed: Placement[];
  rounds: RoundRecord[];
  rerollsTotal: number;
  discardsUsed: number;
  decreesUsed: { round: number; type: string; act?: Act; price: number }[];
  plotsBought: number;
}

export type Action =
  | { type: 'strike'; card: number; target: number }
  | { type: 'discard'; cards: number[] }
  | { type: 'next' }
  | { type: 'free'; offer: number; target: number }
  | { type: 'buy'; slot: number; target: number }
  | { type: 'decree'; slot: number; act?: Act }
  | { type: 'reroll' }
  | { type: 'plot' }
  | { type: 'leave' };

/** The tutorial town (TZ task 7): one bolt on the fireworks → gas → a line of groves; residents run into the temple, the fire reaches it last. */
export const TUTORIAL_TOWN = ['hh.hh..', 'GGGGGh.', 'h.SF.G.', '.h...Gh', '...h.G.', '....CGh', '..h....'];

export const FAMILY: Record<Kind, Family> = {
  grove: 'fire',
  gas: 'fire',
  fireworks: 'fire',
  house: 'crowd',
  church: 'crowd',
  food: 'crowd',
  belfry: 'crowd',
  circus: 'crowd',
  monument: 'crowd',
  bank: 'money',
  tv: 'money',
  office: 'money',
  pawnshop: 'money',
  telecom: 'money',
  museum: 'money',
  newsroom: 'money',
  zoo: 'herd',
  windmill: 'herd',
  barn: 'herd',
  tower: 'sky',
  firehouse: 'sky',
};

/** Family of a cascade's main link (complaints, §2.6): a direct hit of the act is "sky", the cow is "herd". */
export function mainFamily(c: Cascade): Family | null {
  if (c.main < 0) return null;
  const e = c.events[c.main]!;
  if (e.type === 'bow') return 'herd';
  if (e.cause === -1 && e.from === -1 && e.hit !== 'hose') return 'sky';
  return e.b ? FAMILY[e.b] : 'sky';
}

function rngFor(seed: string, label: string): Rng {
  return makeRng(`${seed}|${label}`);
}

export function rounds(rules: Rules): number {
  return rules.seasons * rules.roundsPerSeason;
}

function deckFor(rules: Rules): Act[] {
  return ACTS.flatMap((a) => Array.from({ length: rules.deck[a] }, () => a));
}

const strikesIn = (xs: readonly Act[]) => xs.filter((a) => !isOmen(a)).length;

/** Draw up to the hand size; guarantee ≥ 2 strike acts in hand (an extra omen goes under the deck). */
function draw(s: RunState, rules: Rules): void {
  const take = (): Act | null => {
    if (!s.deck.length) {
      if (!s.used.length) return null;
      s.shuffles++;
      s.deck = rngFor(s.seed, `shuffle:${s.shuffles}`).shuffle(s.used);
      s.used = [];
    }
    return s.deck.shift() ?? null;
  };
  while (s.hand.length < rules.handSize) {
    const c = take();
    if (!c) break;
    s.hand.push(c);
  }
  for (let guard = 0; guard < 24 && strikesIn(s.hand) < rules.minStrikesInHand; guard++) {
    let omen = -1;
    s.hand.forEach((a, i) => {
      if (isOmen(a)) omen = i;
    });
    if (omen < 0) break;
    if (!s.deck.some((a) => !isOmen(a))) {
      if (!s.used.some((a) => !isOmen(a))) break;
      s.shuffles++;
      s.deck = s.deck.concat(rngFor(s.seed, `shuffle:${s.shuffles}`).shuffle(s.used));
      s.used = [];
    }
    s.deck.push(s.hand.splice(omen, 1)[0]!);
    const c = take();
    if (c) s.hand.push(c);
  }
}

export function specialsOn(board: Board): number {
  return board.cells.filter((c) => isSpecial(c.b)).length;
}

export function discardsFor(board: Board, rules: Rules): number {
  return rules.discardsPerRound + (board.cells.some((c) => c.b === 'newsroom') ? 1 : 0);
}

export function plotPrice(s: RunState, rules: Rules): number | null {
  if (s.plots >= rules.plotsMax) return null;
  return rules.plotPrice[s.plots - rules.plotsStart]! + s.plotSurcharge;
}

export function rerollPrice(s: RunState, rules: Rules): number {
  return rules.reroll + (s.fair?.rerolls ?? 0);
}

/** Can `kind` go on `target`? A special needs a free plot; replacing a special frees its plot. */
export function canPlaceKind(s: RunState, kind: Kind, target: number): boolean {
  if (target < 0 || target >= N) return false;
  if (!isSpecial(kind)) return true;
  const freed = isSpecial(s.board.cells[target]!.b) ? 1 : 0;
  return specialsOn(s.board) - freed < s.plots;
}

/** What a strike sees beyond the board (pawnshop money, museum, the mayor, the ordinance…). */
export function ctxFor(s: RunState, rules: Rules = DEFAULT_RULES): ResolveCtx {
  const rate = s.board.cells.some((c) => c.b === 'office') ? rules.insuranceOffice : rules.insurance;
  return {
    payLeft: Math.max(0, rules.insuranceCases * rate - s.roundInsurance),
    money: s.money,
    museum: s.combosSeen.length,
    mayorAt: s.mayorAt,
    boss: s.boss,
    strikeNo: s.strikeNo,
    up: s.up,
    paid: s.paidRound,
    blessed: s.blessed,
  };
}

/** Is a strike on `target` allowed (the ordinance "No lightning here" closes a row)? */
export function canStrikeAt(s: RunState, target: number): boolean {
  return target >= 0 && target < N && !(s.boss === 'sky' && yOf(target) === s.bannedRow);
}

/** Would this act be playable now (strikes / omens left)? */
export function canPlayAct(s: RunState, act: Act): boolean {
  return s.phase === 'strike' && (isOmen(act) ? s.omensLeft > 0 : s.strikesLeft > 0);
}

/** The deck the player owns (hand + draw pile + discard pile). */
export function collection(s: RunState): Act[] {
  return [...s.hand, ...s.deck, ...s.used];
}

export function newRun(seed: string, rules: Rules = DEFAULT_RULES, opts: { tutorial?: boolean; town?: string[]; hand?: Act[]; mayorAt?: number } = {}): RunState {
  const tutorial = !!opts.tutorial;
  const board = tutorial ? boardFromRows(TUTORIAL_TOWN, rules) : opts.town ? boardFromRows(opts.town, rules) : newCity(`${seed}|city`, rules);
  const s: RunState = {
    seed,
    tutorial,
    round: 0,
    phase: 'strike',
    board,
    hand: [],
    deck: rngFor(seed, 'deck').shuffle(deckFor(rules)),
    used: [],
    shuffles: 0,
    strikesLeft: rules.strikesPerRound,
    omensLeft: rules.omensPerRound,
    discardsLeft: rules.discardsPerRound,
    strikeNo: 0,
    roundScore: 0,
    quota: quota(rules, 0),
    money: 0,
    plots: rules.plotsStart,
    plotSurcharge: 0,
    roundInsurance: 0,
    paidRound: [],
    income: { insurance: 0, quota: 0, overkill: 0, interest: 0, boss: 0 },
    up: [],
    fair: null,
    owedSpecial: false,
    complaints: { fire: 0, crowd: 0, money: 0, herd: 0, sky: 0 },
    boss: null,
    bannedRow: -1,
    rowHits: new Array<number>(W).fill(0),
    bossesBeaten: 0,
    mayorAt: -1,
    cowFlights: 0,
    combosSeen: [],
    blessed: [],
    last: null,
    strikes: [],
    placed: [],
    rounds: [],
    rerollsTotal: 0,
    discardsUsed: 0,
    decreesUsed: [],
    plotsBought: 0,
  };
  if (tutorial) {
    // first 30 seconds: one bolt in hand, one act this round (the rest of the deck stays for later)
    const i = s.deck.indexOf('bolt');
    s.deck.splice(i, 1);
    s.hand = ['bolt'];
    s.strikesLeft = 1;
    s.omensLeft = 0;
    s.discardsLeft = 0;
    s.quota = Math.round(quota(rules, 0) / 2);
  } else if (opts.hand?.length) {
    // test harness (?hand=): this hand, taken out of the deck
    for (const a of opts.hand) {
      const i = s.deck.indexOf(a);
      if (i >= 0) s.deck.splice(i, 1);
    }
    s.hand = opts.hand.slice(0, rules.handSize);
  } else draw(s, rules);
  if (opts.mayorAt !== undefined) s.mayorAt = opts.mayorAt;
  return s;
}

/**
 * The council rebuilds every destroyed building where it stood.
 * After an act (`endOfRound` false): residents stay where they ran — a crowd gathered by the first act is still in the church for the second;
 * the holy cows stay. At the end of the round: ponds drain back into craters, everyone goes home, the cows are gone.
 */
export function rebuild(board: Board, rules: Rules = DEFAULT_RULES, endOfRound = true): Board {
  const cells = board.cells.map((c) => {
    const mine = c.mine ? { mine: true } : {};
    if (c.was) return { b: c.was, ruin: null, was: null, ...mine };
    return { b: c.b, ruin: endOfRound && c.ruin === 'pond' ? ('crater' as const) : c.ruin, was: null, ...mine };
  });
  if (!endOfRound) return { cells, people: board.people.slice(), holy: (board.holy ?? []).slice() };
  return homes({ cells, people: board.people }, rules);
}

/** Leader of the complaints (ties: fixed family order), or null when nobody complained. */
export function leadingComplaint(c: Record<Family, number>): Family | null {
  let best: Family | null = null;
  for (const f of FAMILIES5) if (c[f] > 0 && (best === null || c[f] > c[best])) best = f;
  return best;
}

function startRound(s: RunState, rules: Rules): void {
  s.phase = 'strike';
  s.fair = null;
  s.strikesLeft = s.boss === 'press' ? 1 : rules.strikesPerRound;
  s.omensLeft = rules.omensPerRound;
  s.discardsLeft = discardsFor(s.board, rules);
  s.strikeNo = 0;
  s.roundScore = 0;
  s.roundInsurance = 0;
  s.paidRound = [];
  s.blessed = [];
}

function openFair(s: RunState, rules: Rules): void {
  const first = s.round === 1;
  const second = s.round === 2;
  const special = s.owedSpecial ? true : second ? suitedSpecial(s.board) : undefined;
  const { shop, decrees } = shopFor(s.seed, s.round, 0, rules, s.board, { up: s.up, ...(special ? { special } : {}), ...(first ? { gift: 'office' as const } : {}) });
  s.fair = { free: freeOffers(s.seed, s.round, rules), freeUsed: false, shop, decrees, rerolls: 0 };
  s.owedSpecial = false;
}

function placeOn(s: RunState, rules: Rules, kind: Kind, target: number, price: number): void {
  if (!canPlaceKind(s, kind, target)) throw new Error(`cannot place ${kind} on ${target}`);
  const cells = s.board.cells.slice();
  const before = cells[target]!;
  s.placed.push({ round: s.round, kind, at: target, replaced: before.b, price });
  cells[target] = { b: kind, ruin: null, was: null, mine: true };
  const people = s.board.people.slice();
  people[target] = kind === 'house' ? rules.perHouse : 0;
  s.board = { cells, people };
  s.mayorAt = target;
}

function pay(s: RunState, price: number): void {
  if (price > s.money) throw new Error(`not enough money: ${s.money} < ${price}`);
  s.money -= price;
}

export function applyAction(prev: RunState, rules: Rules, a: Action, opts: { frames?: boolean } = {}): RunState {
  const s: RunState = {
    ...prev,
    hand: prev.hand.slice(),
    deck: prev.deck.slice(),
    used: prev.used.slice(),
    strikes: prev.strikes.slice(),
    placed: prev.placed.slice(),
    rounds: prev.rounds.slice(),
    up: prev.up.slice(),
    paidRound: prev.paidRound.slice(),
    complaints: { ...prev.complaints },
    rowHits: prev.rowHits.slice(),
    combosSeen: prev.combosSeen.slice(),
    blessed: prev.blessed.slice(),
    income: { ...prev.income },
    decreesUsed: prev.decreesUsed.slice(),
    fair: prev.fair ? { ...prev.fair, free: prev.fair.free.slice(), shop: prev.fair.shop.map((x) => ({ ...x })), decrees: prev.fair.decrees.map((x) => ({ ...x })) } : null,
  };
  switch (a.type) {
    case 'strike': {
      if (s.phase !== 'strike') throw new Error(`strike in phase ${s.phase}`);
      const act = s.hand[a.card];
      if (!act) throw new Error(`no card ${a.card}`);
      if (!canPlayAct(s, act)) throw new Error(`cannot play ${act} now`);
      if (!canStrikeAt(s, a.target)) throw new Error(`bad target ${a.target}`);
      const c = resolve(s.board, act, a.target, rules, opts, ctxFor(s, rules));
      // the town stands again for the next act ("Горсовет постановил: отстроить заново")
      s.board = rebuild(c.board, rules, false);
      s.last = c;
      s.hand.splice(a.card, 1);
      s.used.push(act);
      if (isOmen(act)) s.omensLeft--;
      else s.strikesLeft--;
      s.strikeNo++;
      s.roundScore += c.score;
      s.money += c.money;
      s.roundInsurance += c.money;
      s.income.insurance += c.money;
      s.paidRound.push(...c.paid);
      s.cowFlights += c.cows.length;
      s.rowHits[yOf(a.target)]!++;
      for (const k of c.combos) if (!s.combosSeen.includes(k.id)) s.combosSeen.push(k.id);
      const fam = mainFamily(c);
      if (fam) s.complaints[fam] += Math.max(1, c.scoringSteps);
      if (act === 'flood') for (const e of c.events) if (e.type === 'flee' && e.to !== undefined && e.to >= 0 && s.board.cells[e.to]!.b === 'church' && !s.blessed.includes(e.to)) s.blessed.push(e.to);
      // a quiet strike (≤ 2 scoring steps) gives this round's discard back — a flop is a joke, not a dead end
      if (c.scoringSteps <= 2) s.discardsLeft = Math.max(s.discardsLeft, discardsFor(s.board, rules));
      s.strikes.push({ round: s.round, act, target: a.target, score: c.score, steps: c.steps, scoringSteps: c.scoringSteps, events: c.events.length, money: c.money, combos: c.combos.map((x) => x.id) });
      if (s.strikesLeft <= 0 || strikesIn(s.hand) === 0) {
        s.phase = 'score';
        s.rounds.push({ round: s.round, quota: s.quota, score: s.roundScore, boss: s.boss });
      }
      return s;
    }
    case 'discard': {
      if (s.phase !== 'strike') throw new Error(`discard in phase ${s.phase}`);
      if (s.discardsLeft <= 0) throw new Error('no discards left');
      const cards = [...new Set(a.cards)].sort((x, y) => y - x);
      if (!cards.length || cards.some((i) => i < 0 || i >= s.hand.length)) throw new Error('bad discard');
      for (const i of cards) s.used.push(s.hand.splice(i, 1)[0]!);
      s.discardsLeft--;
      s.discardsUsed++;
      draw(s, rules);
      return s;
    }
    case 'next': {
      if (s.phase !== 'score') throw new Error(`next in phase ${s.phase}`);
      if (s.roundScore < s.quota) {
        s.phase = 'lost';
        return s;
      }
      const p = payoutFor(s, rules);
      s.rounds[s.rounds.length - 1] = { ...s.rounds[s.rounds.length - 1]!, payout: p };
      s.money += p.interest + p.quota + p.overkill + p.boss;
      s.income.interest += p.interest;
      s.income.quota += p.quota;
      s.income.overkill += p.overkill;
      s.income.boss += p.boss;
      if (s.boss) {
        s.bossesBeaten++;
        s.owedSpecial = true;
      }
      // hysteria at 1 000 %: the scoreboard is a landmark now, the next plot costs $1 more
      if (s.roundScore >= 10 * s.quota && !(s.tutorial && s.round === 0)) s.plotSurcharge++;
      if (s.round + 1 >= rounds(rules)) {
        s.phase = 'won';
        return s;
      }
      const inSeason = s.round % rules.roundsPerSeason;
      let next: Boss | null = null;
      if (inSeason === rules.roundsPerSeason - 2) next = leadingComplaint(s.complaints) ?? 'press';
      if (inSeason === rules.roundsPerSeason - 1) s.complaints = { fire: 0, crowd: 0, money: 0, herd: 0, sky: 0 };
      s.board = rebuild(s.board, rules, true);
      s.round++;
      s.boss = next;
      s.bannedRow = -1;
      if (next === 'sky') s.bannedRow = s.rowHits.indexOf(Math.max(...s.rowHits));
      s.quota = Math.round(quota(rules, s.round) * (next === 'press' ? rules.pressQuota : 1));
      s.roundScore = 0;
      s.last = null;
      s.phase = 'fair';
      openFair(s, rules);
      // the next hand is dealt now, so the player builds for the acts they hold
      draw(s, rules);
      return s;
    }
    case 'free': {
      if (s.phase !== 'fair' || !s.fair) throw new Error(`free build in phase ${s.phase}`);
      if (s.fair.freeUsed) throw new Error('free build used');
      const kind = s.fair.free[a.offer];
      if (!kind) throw new Error(`no offer ${a.offer}`);
      placeOn(s, rules, kind, a.target, 0);
      s.fair.freeUsed = true;
      return s;
    }
    case 'buy': {
      if (s.phase !== 'fair' || !s.fair) throw new Error(`buy in phase ${s.phase}`);
      const item = s.fair.shop[a.slot];
      if (!item || item.sold) throw new Error(`no item ${a.slot}`);
      if (!canPlaceKind(s, item.kind, a.target)) throw new Error(`no plot for ${item.kind}`);
      pay(s, item.price);
      placeOn(s, rules, item.kind, a.target, item.price);
      item.sold = true;
      return s;
    }
    case 'decree': {
      if (s.phase !== 'fair' || !s.fair) throw new Error(`decree in phase ${s.phase}`);
      const d = s.fair.decrees[a.slot];
      if (!d || d.sold) throw new Error(`no decree ${a.slot}`);
      if (d.type === 'burn') {
        const act = a.act;
        if (!act || !canBurn(s, rules, act)) throw new Error(`cannot burn ${act}`);
        pay(s, d.price);
        const from = s.used.includes(act) ? s.used : s.deck.includes(act) ? s.deck : s.hand;
        from.splice(from.lastIndexOf(act), 1);
        if (from === s.hand) draw(s, rules);
        s.decreesUsed.push({ round: s.round, type: d.type, act, price: d.price });
      } else if (d.type === 'upgrade') {
        pay(s, d.price);
        s.up.push(d.act);
        s.decreesUsed.push({ round: s.round, type: d.type, act: d.act, price: d.price });
      } else {
        pay(s, d.price);
        s.used.push(d.act);
        s.decreesUsed.push({ round: s.round, type: d.type, act: d.act, price: d.price });
      }
      d.sold = true;
      return s;
    }
    case 'reroll': {
      if (s.phase !== 'fair' || !s.fair) throw new Error(`reroll in phase ${s.phase}`);
      pay(s, rerollPrice(s, rules));
      s.fair.rerolls++;
      s.rerollsTotal++;
      const { shop, decrees } = shopFor(s.seed, s.round, s.fair.rerolls, rules, s.board, { up: s.up });
      s.fair.shop = shop;
      s.fair.decrees = decrees;
      return s;
    }
    case 'plot': {
      if (s.phase !== 'fair') throw new Error(`plot in phase ${s.phase}`);
      const price = plotPrice(s, rules);
      if (price === null) throw new Error('no more plots');
      pay(s, price);
      s.plots++;
      s.plotsBought++;
      return s;
    }
    case 'leave': {
      if (s.phase !== 'fair') throw new Error(`leave in phase ${s.phase}`);
      startRound(s, rules);
      return s;
    }
  }
}

/** The payout of a passed round (§2.2): insurance (already in the pocket), quota, overkill, interest on the pocket, boss. */
export function payoutFor(s: RunState, rules: Rules): Payout {
  return {
    insurance: s.roundInsurance,
    interest: Math.min(rules.interestMax, Math.floor(s.money / rules.interestStep)),
    quota: rules.quotaBonus,
    overkill: Math.min(rules.overkillMax, Math.max(0, Math.floor(s.roundScore / s.quota) - 1)),
    boss: s.boss ? rules.bossBonus : 0,
  };
}

/** A card can be burned while the deck stays ≥ 6 cards and keeps ≥ 2 strike acts. */
export function canBurn(s: RunState, rules: Rules, act: Act): boolean {
  const all = collection(s);
  if (!all.includes(act) || all.length - 1 < rules.minDeck) return false;
  return isOmen(act) || strikesIn(all) - 1 >= rules.minStrikesInHand;
}

/** Distinct strike targets for an act: row acts only need one cell per row. */
export function strikeTargets(act: Act): number[] {
  if (act === 'flood' || act === 'quake') return Array.from({ length: 7 }, (_, y) => y * 7);
  return Array.from({ length: N }, (_, i) => i);
}
