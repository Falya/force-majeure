/**
 * One bot run → a plain JSON summary (iteration 2 §7.1 metrics). Used by the runner (in worker threads) and scripts.
 */
import {
  DEFAULT_RULES,
  SPECIALS,
  LEGENDARY,
  applyAction,
  isSpecial,
  makeRng,
  newRun,
  xOf,
  yOf,
  type Act,
  type Action,
  type Boss,
  type ComboId,
  type Kind,
  type Rules,
  type RunState,
} from '@fm/sim';
import { FAMILY_OF, greedyBot, handPotential, omniscientBot, plannerBot, randomBot, touristBot, type Strategy } from './strategies';

export const SPECIAL_KINDS: Kind[] = [...SPECIALS, ...LEGENDARY];

export function botByName(name: string): Strategy {
  if (name === 'random') return randomBot;
  if (name === 'tourist') return touristBot;
  if (name === 'greedy') return greedyBot;
  if (name === 'omniscient') return omniscientBot;
  if (name.startsWith('planner:')) return plannerBot(name.slice(8));
  throw new Error(`unknown bot ${name}`);
}

export interface StrikeSum {
  round: number;
  act: Act;
  score: number;
  steps: number;
  scoringSteps: number;
  combos: ComboId[];
  money: number;
  /** building kinds of the three largest gains (summed per cell) */
  top3: Kind[];
  /** top-3 includes one of the player's buildings */
  mineTop: boolean;
  chain: string;
  kinds: number;
  target: string;
}

export interface RunSum {
  seed: string;
  bot: string;
  won: boolean;
  lostAt: number;
  rounds: { quota: number; score: number; boss: Boss | null }[];
  strikes: StrikeSum[];
  income: RunState['income'];
  /** per fair: was something paid for (building, decree, plot, reroll)? */
  fairBuys: boolean[];
  deckChanged: boolean;
  earnedBy6: number;
  spentBy6: number;
  /** per round of greedy: [hand estimate < quota at round start, still < quota after the discard] */
  deadHands: number;
  handRounds: number;
  archetype: string;
  specialsAtEnd: Kind[];
  nondet: boolean;
  capped: number;
  badScore: number;
  fairDecisions: number;
}

const EMOJI: Record<string, string> = {
  grove: '🌲', gas: '⛽', fireworks: '🎆', tower: '🚰', church: '🔔', tv: '📺', zoo: '🦓', food: '🍔', bank: '🏦', windmill: '🌀', house: '🏠',
  office: '🏢', monument: '🗿', firehouse: '🚒', museum: '🏛', telecom: '📡', barn: '🐄', belfry: '🛎', pawnshop: '💍', newsroom: '📰', circus: '🎪',
};
const ACT_EMOJI: Record<Act, string> = { bolt: '⚡', flood: '🌊', meteor: '☄', tornado: '🌪', spark: '🔥', quake: '🫨' };

/** Archetype: a special building in the top-3 gains of ≥ 50 % of the won rounds after it was built (≥ 3 rounds); else families ≥ 30 % of builds. */
function archetype(s: RunState, strikes: StrikeSum[]): string {
  const byRound = new Map<number, Set<Kind>>();
  for (const st of strikes) {
    const set = byRound.get(st.round) ?? new Set<Kind>();
    st.top3.forEach((k) => set.add(k));
    byRound.set(st.round, set);
  }
  let bestSp: string | null = null;
  let bestShare = 0;
  for (const sp of SPECIAL_KINDS) {
    const first = s.placed.find((p) => p.kind === sp);
    if (!first) continue;
    const rs = [...byRound.entries()].filter(([r]) => r >= first.round);
    if (rs.length < 3) continue;
    const share = rs.filter(([, set]) => set.has(sp)).length / rs.length;
    if (share >= 0.5 && share > bestShare) {
      bestShare = share;
      bestSp = sp;
    }
  }
  if (bestSp) return `★${bestSp}`;
  const count: Record<string, number> = {};
  const common = s.placed.filter((p) => !isSpecial(p.kind));
  for (const p of common) count[FAMILY_OF[p.kind]!] = (count[FAMILY_OF[p.kind]!] ?? 0) + 1;
  const total = common.length || 1;
  const fams = Object.entries(count)
    .filter(([, n]) => n / total >= 0.3)
    .map(([f]) => f)
    .sort();
  return fams.length ? fams.join('+') : 'mixed';
}

export function play(seed: string, name: string, rules: Rules = DEFAULT_RULES, measureHands = false): RunSum {
  const bot = botByName(name);
  const rng = makeRng(`bot:${name}:${seed}`);
  let s = newRun(seed, rules);
  const actions: Action[] = [];
  const strikes: StrikeSum[] = [];
  const fairBuys: boolean[] = [];
  let capped = 0;
  let badScore = 0;
  let deadHands = 0;
  let handRounds = 0;
  let pendingWeak = false;
  let fairDecisions = 0;
  let guard = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && guard++ < 400) {
    if (measureHands && s.phase === 'strike' && s.strikeNo === 0 && !pendingWeak && actions[actions.length - 1]?.type !== 'discard') {
      handRounds++;
      pendingWeak = handPotential(s, rules).est < s.quota;
      if (pendingWeak && s.discardsLeft <= 0) {
        deadHands++;
        pendingWeak = false;
      }
    }
    const a = bot(s, rules, rng);
    actions.push(a);
    if (s.phase === 'fair') fairDecisions++;
    const prev = s;
    s = applyAction(s, rules, a);
    if (a.type === 'discard' && pendingWeak) {
      if (handPotential(s, rules).est < s.quota - s.roundScore) deadHands++;
      pendingWeak = false;
    }
    if (a.type === 'strike' && pendingWeak) pendingWeak = false;
    if (prev.phase === 'fair' && (a.type === 'buy' || a.type === 'decree' || a.type === 'plot' || a.type === 'reroll')) fairBuys[fairBuys.length - 1] = true;
    if (s.phase === 'fair' && prev.phase !== 'fair') fairBuys.push(false);
    if (a.type === 'strike' && s.last) {
      const c = s.last;
      if (c.capped) capped++;
      if (!Number.isSafeInteger(c.score) || c.score < 0) badScore++;
      const gainBy = new Map<number, number>();
      for (const e of c.events) if (e.type === 'react' && e.b && e.gain) gainBy.set(e.at, (gainBy.get(e.at) ?? 0) + e.gain);
      const kindAt = new Map<number, Kind>();
      const mineAt = new Set<number>();
      for (const e of c.events)
        if (e.type === 'react' && e.b && !kindAt.has(e.at)) {
          kindAt.set(e.at, e.b);
          if (prev.board.cells[e.at]?.mine && prev.board.cells[e.at]?.b === e.b) mineAt.add(e.at);
        }
      const top = [...gainBy.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3);
      const reacts = c.events.filter((e) => e.type === 'react' && e.b);
      const act = prev.hand[a.card]!;
      strikes.push({
        round: prev.round,
        act,
        score: c.score,
        steps: c.steps,
        scoringSteps: c.scoringSteps,
        combos: c.combos.map((x) => x.id),
        money: c.money,
        top3: top.map(([at]) => kindAt.get(at)!),
        mineTop: top.some(([at]) => mineAt.has(at)),
        chain: `${ACT_EMOJI[act]}(${xOf(a.target)},${yOf(a.target)}) → ${reacts.map((e) => EMOJI[e.b!]).join('')} = ${c.chips}×${Math.round(c.mult * 10) / 10}`,
        kinds: new Set(reacts.map((e) => e.b)).size,
        target: `${xOf(a.target)},${yOf(a.target)}`,
      });
    }
  }
  // replay determinism: the same actions on the same seed give the same run
  let r = newRun(seed, rules);
  for (const a of actions) r = applyAction(r, rules, a);
  const nondet = JSON.stringify({ ...r, last: null }) !== JSON.stringify({ ...s, last: null });
  const spentBy6 = s.placed.filter((p) => p.round <= 5).reduce((x, p) => x + p.price, 0) + s.decreesUsed.filter((d) => d.round <= 5).reduce((x, d) => x + d.price, 0);
  const earnedBy6 = s.rounds.filter((x) => x.round <= 5).reduce((x, rr) => x + (rr.payout ? rr.payout.insurance + rr.payout.quota + rr.payout.overkill + rr.payout.interest + rr.payout.boss : 0), 0);
  return {
    seed,
    bot: name,
    won: s.phase === 'won',
    lostAt: s.phase === 'lost' ? s.round : -1,
    rounds: s.rounds.map((x) => ({ quota: x.quota, score: x.score, boss: x.boss })),
    strikes,
    income: s.income,
    fairBuys,
    deckChanged: s.decreesUsed.length > 0,
    earnedBy6,
    spentBy6,
    deadHands,
    handRounds,
    archetype: s.phase === 'won' ? archetype(s, strikes) : '',
    specialsAtEnd: s.board.cells.map((c) => c.b).filter((b): b is Kind => isSpecial(b)),
    nondet,
    capped,
    badScore,
    fairDecisions,
  };
}
