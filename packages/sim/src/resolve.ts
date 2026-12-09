/**
 * The cascade (TZ §3, §4): an act lands, buildings fire their one rule, residents run.
 * `resolve()` is a pure function: same board + act + target → same events, every time.
 *
 * Order: hits are processed step by step (t = 0, 1, 2, …). Within a step — by cell index (row, then column),
 * then by the order they were scheduled. Every reaction schedules its consequences at t + 1 or later,
 * so a step never grows while it is being processed. A building fires at most once per cascade,
 * which bounds the cascade; `maxSteps` is a safety net only.
 */
import { DEFAULT_RULES, type Rules } from './rules';
import {
  H,
  N,
  W,
  idx,
  inside,
  xOf,
  yOf,
  type Act,
  type Board,
  type Cascade,
  type CascadeEvent,
  type Dir,
  type EventType,
  type HitKind,
  type Kind,
  type Ruin,
} from './types';

interface Hit {
  t: number;
  at: number;
  kind: HitKind;
  /** cell the hit came from (-1 = from the sky) */
  from: number;
  cause: number;
  /** travelling hits (herd, water flow, rays, tornado) carry a direction and how many cells are left after this one */
  dir: Dir | null;
  left: number;
  seq: number;
  /** bolt: how many more times the lightning jumps to the nearest building */
  jumps?: number;
}

const ORTHO: Dir[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const AROUND: Dir[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

/** 90° clockwise on screen (y grows down): east → south → west → north. */
export const turn = (d: Dir): Dir => [-d[1] || 0, d[0] || 0];

export function cloneBoard(b: Board): Board {
  return { cells: b.cells.map((c) => ({ ...c })), people: b.people.slice() };
}

const sign = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);

/** Direction of a hit: its own travel direction, else from the source cell (diagonals → horizontal), else south. */
export function hitDir(at: number, from: number, dir: Dir | null): Dir {
  if (dir) return dir;
  if (from >= 0) {
    const dx = sign(xOf(at) - xOf(from));
    const dy = sign(yOf(at) - yOf(from));
    if (dx !== 0) return [dx, 0];
    if (dy !== 0) return [0, dy];
  }
  return [0, 1];
}

/** Where residents run from cell `from`: the nearest standing free food, else the nearest standing church (Manhattan, ties by cell index). */
export function refuge(board: Board, from: number, fired: ReadonlySet<number> = new Set()): number {
  for (const kind of ['food', 'church'] as const) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      if (i === from || board.cells[i]!.b !== kind || fired.has(i)) continue;
      const d = Math.abs(xOf(i) - xOf(from)) + Math.abs(yOf(i) - yOf(from));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** Tornado direction: diagonally toward the middle of the board (always fits 3 cells). */
export function tornadoDir(target: number): Dir {
  return [xOf(target) <= 3 ? 1 : -1, yOf(target) <= 3 ? 1 : -1];
}

/** Cells an act lands on at t = 0 (for the strike preview footprint). */
export function actFootprint(act: Act, target: number): number[] {
  const x = xOf(target);
  const y = yOf(target);
  switch (act) {
    case 'bolt':
    case 'spark':
      return [target];
    case 'meteor':
      return [target, ...ORTHO.filter(([dx, dy]) => inside(x + dx, y + dy)).map(([dx, dy]) => idx(x + dx, y + dy))];
    case 'flood':
    case 'quake':
      return Array.from({ length: W }, (_, i) => idx(i, y));
    case 'tornado': {
      const [dx, dy] = tornadoDir(target);
      return [0, 1, 2, 3].map((k) => idx(x + dx * k, y + dy * k));
    }
  }
}

export interface ResolveOptions {
  frames?: boolean;
}

export function resolve(board0: Board, act: Act, target: number, rules: Rules = DEFAULT_RULES, opts: ResolveOptions = {}): Cascade {
  const board = cloneBoard(board0);
  const { cells, people } = board;
  const events: CascadeEvent[] = [];
  const frames: Board[] | undefined = opts.frames ? [] : undefined;
  const fired = new Set<number>();
  const wet = new Set<number>();
  const buckets = new Map<number, Hit[]>();
  let seq = 0;
  let chipsTotal = 0;
  let mult = 1;
  let last: { chips: number; multAdd: number; multX: number; id: number } | null = null;

  const schedule = (h: Omit<Hit, 'seq'>) => {
    if (h.t >= rules.maxSteps) return;
    let b = buckets.get(h.t);
    if (!b) buckets.set(h.t, (b = []));
    b.push({ ...h, seq: seq++ });
  };

  const emit = (h: Hit, type: EventType, p: Partial<CascadeEvent> = {}): CascadeEvent => {
    const chips = p.chips ?? 0;
    const multAdd = p.multAdd ?? 0;
    const multX = p.multX ?? 1;
    chipsTotal += chips;
    mult = (mult + multAdd) * multX;
    const ev: CascadeEvent = {
      id: events.length,
      t: h.t,
      cause: h.cause,
      type,
      at: h.at,
      from: h.from,
      hit: h.kind,
      b: cells[h.at]!.b,
      chips,
      multAdd,
      multX,
      totalChips: chipsTotal,
      totalMult: mult,
      ruin: null,
      ...p,
    };
    events.push(ev);
    if (chips !== 0 || multAdd !== 0 || multX !== 1) last = { chips, multAdd, multX, id: ev.id };
    return ev;
  };

  /** A line of hits starting next to `at` in direction d. */
  const line = (at: number, d: Dir, kind: HitKind, t: number, cause: number, length: number) => {
    const x = xOf(at) + d[0];
    const y = yOf(at) + d[1];
    if (!inside(x, y) || length <= 0) return;
    schedule({ t, at: idx(x, y), kind, from: at, cause, dir: d, left: length - 1 });
  };

  const flee = (h: Hit, cause: number) => {
    const n = people[h.at]!;
    if (n <= 0) return;
    const to = refuge(board, h.at, fired);
    if (to >= 0) {
      people[to] = people[to]! + n;
      people[h.at] = 0;
    }
    emit({ ...h, cause }, 'flee', { n, to });
  };

  // act specials (author request 2026-12-09: every act destroys differently)
  const wildfire = act === 'spark'; // spark: everything that burns passes the fire on, not only groves
  const path = act === 'tornado' ? actFootprint('tornado', target) : [];
  const cowAt = path[path.length - 1] ?? -1;

  const fire = (h: Hit, ruinFromHit: Ruin, destroy: boolean): CascadeEvent => {
    const c = cells[h.at]!;
    const b = c.b as Kind;
    fired.add(h.at);
    let chips = rules.chips[b];
    let multAdd = 0;
    let multX = 1;
    let repeatOf: number | undefined;
    if (b === 'food') chips += rules.foodPerHead * people[h.at]!;
    if (b === 'church') multAdd = rules.churchPerHead * people[h.at]!;
    if (b === 'bank') multX = rules.bankX;
    if (b === 'tv' && last) {
      chips = last.chips;
      multAdd = last.multAdd;
      multX = last.multX;
      repeatOf = last.id;
    }
    const gone = destroy && b !== 'windmill';
    const ruin: Ruin = b === 'grove' ? 'ash' : ruinFromHit;
    const ev = emit(h, 'react', { b, chips, multAdd, multX, ruin: gone ? ruin : null, ...(repeatOf !== undefined ? { repeatOf } : {}) });
    if (gone) {
      c.was = c.was ?? b;
      c.b = null;
      c.ruin = ruin;
    }
    const t1 = h.t + 1;
    const x = xOf(h.at);
    const y = yOf(h.at);
    if (wildfire && h.kind === 'fire' && b !== 'grove')
      for (const [dx, dy] of ORTHO) if (inside(x + dx, y + dy)) schedule({ t: t1, at: idx(x + dx, y + dy), kind: 'fire', from: h.at, cause: ev.id, dir: null, left: 0 });
    switch (b) {
      case 'grove':
        for (const [dx, dy] of ORTHO) if (inside(x + dx, y + dy)) schedule({ t: t1, at: idx(x + dx, y + dy), kind: 'fire', from: h.at, cause: ev.id, dir: null, left: 0 });
        break;
      case 'gas':
        for (const [dx, dy] of AROUND) if (inside(x + dx, y + dy)) schedule({ t: t1, at: idx(x + dx, y + dy), kind: 'blast', from: h.at, cause: ev.id, dir: null, left: 0 });
        break;
      case 'fireworks':
        for (const d of ORTHO) line(h.at, d, 'blast', t1, ev.id, rules.fireworksRange);
        break;
      case 'tower':
        line(h.at, [-1, 0], 'water', t1, ev.id, W);
        line(h.at, [1, 0], 'water', t1, ev.id, W);
        break;
      case 'zoo':
        line(h.at, hitDir(h.at, h.from, h.dir), 'herd', t1, ev.id, W + H);
        break;
      case 'windmill': {
        const nd = turn(hitDir(h.at, h.from, h.dir));
        const travelling = h.kind === 'herd' || h.kind === 'wind';
        const kind: HitKind = h.kind === 'strike' ? 'blast' : h.kind === 'shake' ? 'herd' : h.kind;
        line(h.at, nd, kind, t1, ev.id, travelling ? W + H : rules.windmillRange);
        ev.dir = nd;
        break;
      }
      case 'house':
      case 'church':
      case 'food':
        flee(h, ev.id);
        break;
      case 'bank':
      case 'tv':
        break;
    }
    return ev;
  };

  /** Nearest standing building that has not fired, within 3 cells (Manhattan, ties by index). */
  const nearestBuilding = (from: number): number => {
    let best = -1;
    let bestD = 4;
    for (let i = 0; i < N; i++) {
      if (i === from || !cells[i]!.b || fired.has(i)) continue;
      const d = Math.abs(xOf(i) - xOf(from)) + Math.abs(yOf(i) - yOf(from));
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const process = (h: Hit) => {
    const c = cells[h.at]!;
    // tornado: residents on its path are carried off and dropped where the cow lands
    if (h.from === -2 && h.at !== cowAt && people[h.at]! > 0) {
      const n = people[h.at]!;
      people[cowAt] = people[cowAt]! + n;
      people[h.at] = 0;
      emit(h, 'flee', { n, to: cowAt });
    }
    const travelling = h.dir !== null;
    let ev: CascadeEvent | null = null;
    let goOn = travelling;
    switch (h.kind) {
      case 'water':
        // water fills craters, douses what burns (grove, gas, fireworks: wet, they will not fire this cascade)
        // and sets off everything else, washing it away (the windmill just turns it)
        if (c.b === null && c.ruin === 'crater') {
          c.ruin = 'pond';
          ev = emit(h, 'fill', { chips: rules.fillChips, ruin: 'pond' });
        } else if (c.b !== null && !fired.has(h.at) && !wet.has(h.at)) {
          if (c.b === 'grove' || c.b === 'gas' || c.b === 'fireworks') {
            wet.add(h.at);
            ev = emit(h, 'fizzle');
          } else ev = fire(h, 'rubble', true);
        } else if (travelling) ev = emit(h, 'pass');
        break;
      case 'fire':
        if (c.b !== null && !wet.has(h.at) && !fired.has(h.at)) ev = fire(h, 'ash', true);
        else if (travelling) ev = emit(h, 'pass');
        break;
      case 'blast':
      case 'strike':
        if (c.b !== null && !fired.has(h.at)) ev = fire(h, 'crater', true);
        else if (h.kind === 'strike' && c.b === null && c.ruin !== 'crater' && c.ruin !== 'pond') {
          // only a strike from the sky (bolt, meteor, the cow) digs a crater in bare ground
          c.ruin = 'crater';
          ev = emit(h, 'scorch', { ruin: 'crater' });
        } else if (travelling) ev = emit(h, 'pass');
        break;
      case 'herd':
      case 'wind':
        if (c.b !== null && !fired.has(h.at)) {
          const isMill = c.b === 'windmill';
          ev = fire(h, 'rubble', true);
          if (isMill) goOn = false; // the windmill sent it on, turned
        } else if (travelling) ev = emit(h, 'pass');
        break;
      case 'shake':
        // the quake shakes every building in the row: each fires its rule (houses stand, residents run)
        if (c.b !== null && !fired.has(h.at)) ev = fire(h, 'rubble', c.b !== 'house');
        break;
    }
    // bolt: the lightning jumps on to the nearest building
    if (h.kind === 'strike' && h.jumps && h.jumps > 0) {
      const next = nearestBuilding(h.at);
      if (next >= 0) schedule({ t: h.t + 1, at: next, kind: 'strike', from: h.at, cause: ev ? ev.id : h.cause, dir: null, left: 0, jumps: h.jumps - 1 });
    }
    if (goOn && h.dir && h.left > 0) {
      const x = xOf(h.at) + h.dir[0];
      const y = yOf(h.at) + h.dir[1];
      // tornado: the cow lands at the end of the path
      const kind: HitKind = h.kind === 'wind' && h.left === 1 && h.from === -2 ? 'strike' : h.kind;
      if (inside(x, y)) schedule({ t: h.t + 1, at: idx(x, y), kind, from: h.from === -2 ? -2 : h.at, cause: ev ? ev.id : h.cause, dir: h.dir, left: h.left - 1 });
    }
  };

  // ---- the act lands (t = 0) ----
  const y0 = yOf(target);
  const sky = (at: number, kind: HitKind, t = 0) => schedule({ t, at, kind, from: -1, cause: -1, dir: null, left: 0 });
  switch (act) {
    case 'bolt':
      // chain lightning: the strike, then two jumps to the nearest building
      schedule({ t: 0, at: target, kind: 'strike', from: -1, cause: -1, dir: null, left: 0, jumps: 2 });
      break;
    case 'spark':
      sky(target, 'fire');
      break;
    case 'meteor':
      for (const at of actFootprint('meteor', target)) sky(at, 'strike');
      // burning debris on the four diagonals
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const x = xOf(target) + dx;
        const y = yOf(target) + dy;
        if (inside(x, y)) schedule({ t: 1, at: idx(x, y), kind: 'fire', from: target, cause: -1, dir: null, left: 0 });
      }
      break;
    case 'flood':
      // a wave from the west edge running east along the row
      schedule({ t: 0, at: idx(0, y0), kind: 'water', from: -1, cause: -1, dir: [1, 0], left: W - 1 });
      break;
    case 'tornado': {
      // a travelling wind hit; from = -2 marks the tornado so its last cell becomes the cow (strike)
      schedule({ t: 0, at: target, kind: 'wind', from: -2, cause: -1, dir: tornadoDir(target), left: 3 });
      break;
    }
    case 'quake': {
      const row = cells.slice(y0 * W, y0 * W + W);
      const ppl = people.slice(y0 * W, y0 * W + W);
      for (let x = 0; x < W; x++) {
        cells[idx((x + 1) % W, y0)] = row[x]!;
        people[idx((x + 1) % W, y0)] = ppl[x]!;
      }
      const shiftEv = emit({ t: 0, at: idx(0, y0), kind: 'shake', from: -1, cause: -1, dir: null, left: 0, seq: -1 }, 'shift');
      for (let x = 0; x < W; x++) schedule({ t: 1, at: idx(x, y0), kind: 'shake', from: -1, cause: shiftEv.id, dir: null, left: 0 });
      break;
    }
  }

  // ---- step by step ----
  let t = 0;
  let capped = false;
  let lastT = events.length ? 0 : -1;
  while (buckets.size > 0) {
    const bucket = buckets.get(t);
    if (bucket) {
      buckets.delete(t);
      bucket.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const before = events.length;
      for (const h of bucket) process(h);
      if (events.length > before) lastT = t;
    }
    if (frames) frames[t] = cloneBoard(board);
    t++;
    if (t >= rules.maxSteps) {
      capped = buckets.size > 0;
      break;
    }
  }
  for (const e of events) if (e.from === -2) e.from = -1;

  const steps = lastT + 1;
  if (frames) frames.length = Math.max(steps, 1);
  const scoring = new Set(events.filter((e) => e.chips !== 0 || e.multAdd !== 0 || e.multX !== 1).map((e) => e.t));
  const score = Math.min(1e12, chipsTotal * mult);
  // `fired` and `wet` are per cascade and never leak into the board
  return { act, target, events, steps, scoringSteps: scoring.size, chips: chipsTotal, mult, score, board, ...(frames ? { frames } : {}), capped };
}

/** Score of the events visible in the strike preview (first `n` steps). */
export function previewScore(c: Cascade, n: number): number {
  let chips = 0;
  let mult = 1;
  for (const e of c.events) {
    if (e.t >= n) break;
    chips = e.totalChips;
    mult = e.totalMult;
  }
  return chips * mult;
}
