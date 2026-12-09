/**
 * A run (TZ §3.3): 3 seasons × 3 rounds. Pure state machine: applyAction(state, action) → new state.
 *
 * Round order in the prototype: [council: 3 builds, the hand already dealt] → 2 acts → score vs quota. The very first round has no builds —
 * the town is already standing and the first decision is a strike (TZ task 7, concept "first 30 seconds").
 * After every act the council rebuilds every destroyed building where it stood; ruins of empty plots stay.
 * Residents stay where they ran until the round ends.
 */
import { boardFromRows, homes, newCity } from './city';
import { makeRng, type Rng } from './rng';
import { quota, DEFAULT_RULES, type Rules } from './rules';
import { resolve } from './resolve';
import { ACTS, KINDS, N, type Act, type Board, type Cascade, type Kind } from './types';

export type Phase = 'build' | 'strike' | 'score' | 'won' | 'lost';

export interface StrikeRecord {
  round: number;
  act: Act;
  target: number;
  score: number;
  steps: number;
  scoringSteps: number;
  events: number;
}

export interface Placement {
  round: number;
  kind: Kind;
  at: number;
  /** what stood there before (null = empty plot or ruin) */
  replaced: Kind | null;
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
  actsLeft: number;
  roundScore: number;
  quota: number;
  buildTurn: number;
  offers: Kind[];
  /** the last cascade (for the UI to play) */
  last: Cascade | null;
  strikes: StrikeRecord[];
  placed: Placement[];
  rounds: { round: number; quota: number; score: number }[];
}

export type Action = { type: 'strike'; card: number; target: number } | { type: 'place'; offer: number; target: number } | { type: 'next' };

/** The tutorial town (TZ task 7): one bolt on the fireworks → gas → a line of groves; residents run into the temple, the fire reaches it last (135 × 28). */
export const TUTORIAL_TOWN = ['hh.hh..', 'GGGGGh.', 'h.SF.G.', '.h...Gh', '...h.G.', '....CGh', '..h....'];

function rngFor(seed: string, label: string): Rng {
  return makeRng(`${seed}|${label}`);
}

export function rounds(rules: Rules): number {
  return rules.seasons * rules.roundsPerSeason;
}

function deckFor(rules: Rules): Act[] {
  return ACTS.flatMap((a) => Array.from({ length: rules.deck[a] }, () => a));
}

function draw(s: RunState, rules: Rules): void {
  while (s.hand.length < rules.handSize) {
    if (!s.deck.length) {
      if (!s.used.length) break;
      s.shuffles++;
      s.deck = rngFor(s.seed, `shuffle:${s.shuffles}`).shuffle(s.used);
      s.used = [];
    }
    s.hand.push(s.deck.shift()!);
  }
}

export function offersFor(seed: string, round: number, turn: number, rules: Rules): Kind[] {
  const rng = rngFor(seed, `offer:${round}:${turn}`);
  const out: Kind[] = [];
  while (out.length < rules.offers) {
    const pool = KINDS.filter((k) => !out.includes(k));
    const total = pool.reduce((s, k) => s + rules.offerWeight[k], 0);
    let r = rng.int(total);
    for (const k of pool) {
      r -= rules.offerWeight[k];
      if (r < 0) {
        out.push(k);
        break;
      }
    }
  }
  return out;
}

export function newRun(seed: string, rules: Rules = DEFAULT_RULES, opts: { tutorial?: boolean } = {}): RunState {
  const tutorial = !!opts.tutorial;
  const board = tutorial ? tutorialBoard(rules) : newCity(`${seed}|city`, rules);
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
    actsLeft: rules.actsPerRound,
    roundScore: 0,
    quota: quota(rules, 0),
    buildTurn: 0,
    offers: [],
    last: null,
    strikes: [],
    placed: [],
    rounds: [],
  };
  if (tutorial) {
    // first 30 seconds: one bolt in hand, one act this round
    s.hand = ['bolt'];
    s.actsLeft = 1;
    s.quota = Math.round(quota(rules, 0) / 2);
  } else draw(s, rules);
  return s;
}

function tutorialBoard(rules: Rules): Board {
  return boardFromRows(TUTORIAL_TOWN, rules);
}

/**
 * The council rebuilds every destroyed building where it stood.
 * After an act (`endOfRound` false): residents stay where they ran — a crowd gathered by the first act is still in the church for the second.
 * At the end of the round: ponds drain back into craters and everyone goes home.
 */
export function rebuild(board: Board, rules: Rules = DEFAULT_RULES, endOfRound = true): Board {
  const cells = board.cells.map((c) => {
    const mine = c.mine ? { mine: true } : {};
    if (c.was) return { b: c.was, ruin: null, was: null, ...mine };
    return { b: c.b, ruin: endOfRound && c.ruin === 'pond' ? ('crater' as const) : c.ruin, was: null, ...mine };
  });
  if (!endOfRound) return { cells, people: board.people.slice() };
  return homes({ cells, people: board.people }, rules);
}

export function canPlace(s: RunState, target: number): boolean {
  return s.phase === 'build' && target >= 0 && target < N;
}

export function applyAction(prev: RunState, rules: Rules, a: Action, opts: { frames?: boolean } = {}): RunState {
  const s: RunState = { ...prev, hand: prev.hand.slice(), deck: prev.deck.slice(), used: prev.used.slice(), strikes: prev.strikes.slice(), placed: prev.placed.slice(), rounds: prev.rounds.slice() };
  switch (a.type) {
    case 'strike': {
      if (s.phase !== 'strike') throw new Error(`strike in phase ${s.phase}`);
      const act = s.hand[a.card];
      if (!act) throw new Error(`no card ${a.card}`);
      if (a.target < 0 || a.target >= N) throw new Error(`bad target ${a.target}`);
      const c = resolve(s.board, act, a.target, rules, opts);
      // the town stands again for the next act ("Горсовет постановил: отстроить заново")
      s.board = rebuild(c.board, rules, false);
      s.last = c;
      s.hand.splice(a.card, 1);
      s.used.push(act);
      s.actsLeft--;
      s.roundScore += c.score;
      s.strikes.push({ round: s.round, act, target: a.target, score: c.score, steps: c.steps, scoringSteps: c.scoringSteps, events: c.events.length });
      if (s.actsLeft <= 0 || s.hand.length === 0) {
        s.phase = 'score';
        s.rounds.push({ round: s.round, quota: s.quota, score: s.roundScore });
      }
      return s;
    }
    case 'next': {
      if (s.phase !== 'score') throw new Error(`next in phase ${s.phase}`);
      if (s.roundScore < s.quota) {
        s.phase = 'lost';
        return s;
      }
      if (s.round + 1 >= rounds(rules)) {
        s.phase = 'won';
        return s;
      }
      s.board = rebuild(s.board, rules, true);
      s.round++;
      s.phase = 'build';
      s.buildTurn = 0;
      s.roundScore = 0;
      s.quota = quota(rules, s.round);
      s.offers = offersFor(s.seed, s.round, 0, rules);
      s.last = null;
      // the next hand is dealt now, so the council builds for the acts the player holds
      draw(s, rules);
      return s;
    }
    case 'place': {
      if (s.phase !== 'build') throw new Error(`place in phase ${s.phase}`);
      const kind = s.offers[a.offer];
      if (!kind) throw new Error(`no offer ${a.offer}`);
      if (a.target < 0 || a.target >= N) throw new Error(`bad target ${a.target}`);
      const cells = s.board.cells.slice();
      const before = cells[a.target]!;
      s.placed.push({ round: s.round, kind, at: a.target, replaced: before.b });
      cells[a.target] = { b: kind, ruin: null, was: null, mine: true };
      const people = s.board.people.slice();
      people[a.target] = kind === 'house' ? rules.perHouse : 0;
      s.board = { cells, people };
      s.buildTurn++;
      if (s.buildTurn >= rules.buildsPerRound) {
        s.phase = 'strike';
        s.offers = [];
        s.actsLeft = rules.actsPerRound;
        s.roundScore = 0;
        s.quota = quota(rules, s.round);
      } else s.offers = offersFor(s.seed, s.round, s.buildTurn, rules);
      return s;
    }
  }
}

/** Distinct strike targets for an act: row acts only need one cell per row. */
export function strikeTargets(act: Act): number[] {
  if (act === 'flood' || act === 'quake') return Array.from({ length: 7 }, (_, y) => y * 7);
  return Array.from({ length: N }, (_, i) => i);
}
