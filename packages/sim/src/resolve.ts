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
import { findCombos } from './combos';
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
  type Boss,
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

/**
 * Where residents run from cell `from`: the nearest standing free food, else the nearest standing church or holy cow
 * (Manhattan, ties by cell index).
 */
export function refuge(board: Board, from: number, fired: ReadonlySet<number> = new Set()): number {
  const holy = board.holy ?? [];
  for (const tier of [0, 1]) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < N; i++) {
      const b = board.cells[i]!.b;
      const ok = tier === 0 ? b === 'food' : b === 'church' || (holy.includes(i) && b !== 'food');
      if (i === from || !ok || fired.has(i)) continue;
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

/** What changes an act: upgrades (decrees, §2.4) and the herd ban (boss). */
export interface ActMods {
  up?: boolean;
  /** herd ban: the tornado and the herd go at most 3 cells */
  short?: boolean;
}

/** Tornado path length: 4 cells (target + 3); upgraded 5; herd ban 3. */
export const tornadoLen = (m: ActMods = {}): number => (m.short ? 3 : m.up ? 5 : 4);

/** Spark II: the second cell (east, or west on the east edge). */
export const sparkTwin = (target: number): number => (xOf(target) < W - 1 ? target + 1 : target - 1);

/** Cells an act lands on at t = 0 (for the strike preview footprint). */
export function actFootprint(act: Act, target: number, m: ActMods = {}): number[] {
  const x = xOf(target);
  const y = yOf(target);
  switch (act) {
    case 'bolt':
      return [target];
    case 'spark':
      return m.up ? [target, sparkTwin(target)] : [target];
    case 'meteor': {
      const r = m.up ? 2 : 1;
      const out = [target];
      for (const [dx, dy] of ORTHO) for (let k = 1; k <= r; k++) if (inside(x + dx * k, y + dy * k)) out.push(idx(x + dx * k, y + dy * k));
      return out;
    }
    case 'flood':
    case 'quake':
      return Array.from({ length: W }, (_, i) => idx(i, y));
    case 'tornado': {
      const [dx, dy] = tornadoDir(target);
      const out: number[] = [];
      for (let k = 0; k < tornadoLen(m); k++) if (inside(x + dx * k, y + dy * k)) out.push(idx(x + dx * k, y + dy * k));
      return out;
    }
  }
}

export interface ResolveOptions {
  frames?: boolean;
}

/** Everything outside the board that changes a cascade (iteration 2). All optional: an empty context = the old rules. */
export interface ResolveCtx {
  /** money in the pocket (🏦 pawnshop) */
  money?: number;
  /** 🏛 museum stock: +mult when it is hit */
  museum?: number;
  /** the mayor cuts the ribbon on this cell (the player's last building); -1 = none */
  mayorAt?: number;
  /** ordinance of this round */
  boss?: Boss | null;
  /** 0 for the first act of the round (curfew) */
  strikeNo?: number;
  /** upgraded acts (decrees) */
  up?: readonly Act[];
  /** the player's buildings already paid for this round (one payment per building per round) */
  paid?: readonly number[];
  /** insurance still payable this round ($; the per-round cap) */
  payLeft?: number;
  /** temples a flood filled with a crowd earlier this round ("holy water") */
  blessed?: readonly number[];
}

const BURNS = (b: Kind) => b === 'grove' || b === 'gas' || b === 'fireworks';

export function resolve(board0: Board, act: Act, target: number, rules: Rules = DEFAULT_RULES, opts: ResolveOptions = {}, ctx: ResolveCtx = {}): Cascade {
  const board = cloneBoard(board0);
  board.holy = (board0.holy ?? []).slice();
  const { cells, people } = board;
  const holy = board.holy;
  const events: CascadeEvent[] = [];
  const frames: Board[] | undefined = opts.frames ? [] : undefined;
  const fired = new Set<number>();
  const wet = new Set<number>();
  const bowed = new Set<number>();
  const monument = new Map<number, number>();
  const buckets = new Map<number, Hit[]>();
  let seq = 0;
  let chipsTotal = 0;
  let mult = 1;
  let last: { chips: number; multAdd: number; multX: number; id: number } | null = null;
  let biggest: { chips: number; multAdd: number; multX: number; id: number; gain: number } | null = null;

  const boss = ctx.boss ?? null;
  const mods: ActMods = { up: !!ctx.up?.includes(act), short: boss === 'herd' };
  const has = (k: Kind) => cells.some((c) => c.b === k);
  const office = has('office');
  const telecom = has('telecom');
  const barn = has('barn');
  const circus = has('circus');
  const firehouse = cells.findIndex((c) => c.b === 'firehouse');
  const payRate = boss === 'money' ? 0 : office ? rules.insuranceOffice : rules.insurance;
  const paidBefore = new Set(ctx.paid ?? []);
  const paid: number[] = [];
  let money = 0;
  let mineGone = 0;
  const mayorAt = ctx.mayorAt ?? -1;
  let mayorGone = false;
  let doused = false;
  let circusLeft = circus ? rules.circusLinks : 0;
  const cows: number[] = [];
  const curfew = boss === 'crowd';
  const noFlee = curfew && (ctx.strikeNo ?? 0) === 0;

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
    const before = chipsTotal * mult;
    chipsTotal += chips;
    mult = (mult + multAdd) * multX;
    const gain = chipsTotal * mult - before;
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
    if (gain !== 0) ev.gain = gain;
    events.push(ev);
    if (chips !== 0 || multAdd !== 0 || multX !== 1) {
      last = { chips, multAdd, multX, id: ev.id };
      if (!biggest || gain > biggest.gain) biggest = { chips, multAdd, multX, id: ev.id, gain };
    }
    return ev;
  };

  /** A line of hits starting next to `at` in direction d. */
  const line = (at: number, d: Dir, kind: HitKind, t: number, cause: number, length: number) => {
    const x = xOf(at) + d[0];
    const y = yOf(at) + d[1];
    if (!inside(x, y) || length <= 0) return;
    schedule({ t, at: idx(x, y), kind, from: at, cause, dir: d, left: length - 1 });
  };

  const flee = (h: Hit, cause: number, relay: boolean) => {
    const n = people[h.at]!;
    if (n <= 0 || noFlee) return;
    const to = refuge(board, h.at, fired);
    if (to >= 0) {
      people[to] = people[to]! + n;
      people[h.at] = 0;
    }
    emit({ ...h, cause }, 'flee', { n, to });
    // 🎪 circus: a crowd leaving a refuge runs into the next one and sets it off (relay, up to 3 links)
    if (relay && to >= 0 && circusLeft > 0 && cells[to]!.b) {
      circusLeft--;
      schedule({ t: h.t + 1, at: to, kind: 'crowd', from: h.at, cause, dir: null, left: 0 });
    }
  };

  // act specials (author request 2026-12-09: every act destroys differently)
  const wildfire = act === 'spark'; // spark: everything that burns passes the fire on, not only groves
  const path = act === 'tornado' ? actFootprint('tornado', target, mods) : [];
  const cowAt = path[path.length - 1] ?? -1;
  const tdir = tornadoDir(target);

  const fire = (h: Hit, ruinFromHit: Ruin, destroy: boolean): CascadeEvent => {
    const c = cells[h.at]!;
    const b = c.b as Kind;
    let chips = rules.chips[b];
    let multAdd = 0;
    let multX = 1;
    let repeatOf: number | undefined;
    if (b === 'monument') {
      // indestructible; every hit ×1.5, up to 3 times a cascade
      const n = (monument.get(h.at) ?? 0) + 1;
      monument.set(h.at, n);
      if (n >= rules.monumentHits) fired.add(h.at);
      return emit(h, 'react', { b, chips, multX: rules.monumentX });
    }
    fired.add(h.at);
    if (b === 'food') chips += rules.foodPerHead * people[h.at]!;
    if (b === 'church') multAdd = rules.churchPerHead * people[h.at]! * (holy.includes(h.at) ? 2 : 1);
    if (b === 'bank') multX = boss === 'money' ? rules.bossBankX : rules.bankX;
    if (b === 'belfry') multAdd = cells.reduce((s, cc, i) => s + (cc.b === 'church' ? people[i]! : 0), 0);
    if (b === 'pawnshop') multAdd = Math.min(rules.pawnMax, rules.pawnPerFive * Math.floor((ctx.money ?? 0) / 5));
    if (b === 'museum') multAdd = ctx.museum ?? 0;
    const src = telecom ? biggest : last;
    if (b === 'tv' && src) {
      chips = src.chips;
      multAdd = src.multAdd;
      multX = src.multX;
      repeatOf = src.id;
    }
    let mayor = false;
    if (h.at === mayorAt && !mayorGone) {
      mayorGone = true;
      mayor = true;
      multX *= rules.mayorX;
    }
    const gone = destroy && b !== 'windmill';
    const ruin: Ruin = b === 'grove' ? 'ash' : ruinFromHit;
    let pay = 0;
    if (gone && c.mine && payRate > 0 && money + payRate <= (ctx.payLeft ?? Infinity) && !paidBefore.has(h.at) && !paid.includes(h.at)) {
      pay = payRate;
      paid.push(h.at);
      money += pay;
    }
    const ev = emit(h, 'react', {
      b,
      chips,
      multAdd,
      multX,
      ruin: gone ? ruin : null,
      ...(repeatOf !== undefined ? { repeatOf } : {}),
      ...(mayor ? { mayor } : {}),
      ...(pay ? { pay } : {}),
    });
    if (gone && c.mine) mineGone++;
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
        line(h.at, hitDir(h.at, h.from, h.dir), 'herd', t1, ev.id, mods.short ? 3 : W + H);
        break;
      case 'windmill': {
        const nd = turn(hitDir(h.at, h.from, h.dir));
        const travelling = h.kind === 'herd' || h.kind === 'wind';
        const kind: HitKind = h.kind === 'strike' || h.kind === 'hose' || h.kind === 'crowd' ? 'blast' : h.kind === 'shake' ? 'herd' : h.kind;
        line(h.at, nd, kind, t1, ev.id, travelling ? (mods.short && kind === 'herd' ? 3 : W + H) : rules.windmillRange);
        ev.dir = nd;
        break;
      }
      case 'house':
        flee(h, ev.id, false);
        break;
      case 'church':
      case 'food':
        flee(h, ev.id, true);
        break;
      default:
        break;
    }
    return ev;
  };

  /** Nearest standing building that has not fired, within `maxD` cells (Manhattan, ties by index). */
  const nearestBuilding = (from: number, maxD = 3): number => {
    let best = -1;
    let bestD = maxD + 1;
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

  const cowLands = (h: Hit) => {
    cows.push(h.at);
    if (!holy.includes(h.at)) holy.push(h.at);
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
    const cowHit = h.kind === 'strike' && (h.from === -2 || h.from === -3);
    if (cowHit) cowLands(h);
    // cow cult: residents bowing at a holy place give +1 mult each when the place is hit (a temple there doubles instead)
    if (holy.includes(h.at) && people[h.at]! > 0 && !bowed.has(h.at) && c.b !== 'church') {
      bowed.add(h.at);
      emit(h, 'bow', { multAdd: people[h.at]! });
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
          if (BURNS(c.b)) {
            wet.add(h.at);
            ev = emit(h, 'fizzle');
          } else ev = fire(h, 'rubble', true);
        } else if (travelling) ev = emit(h, 'pass');
        break;
      case 'fire':
        if (c.b !== null && !wet.has(h.at) && !fired.has(h.at)) {
          if (boss === 'fire' && !doused) {
            // fire inspection: the first fire of every cascade goes out
            doused = true;
            wet.add(h.at);
            ev = emit(h, 'douse');
          } else ev = fire(h, 'ash', true);
        } else if (travelling) ev = emit(h, 'pass');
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
      case 'hose':
      case 'crowd':
        // the fire brigade's hose / a stampeding crowd sets the building off, whatever it is
        if (c.b !== null && !fired.has(h.at)) ev = fire(h, 'rubble', true);
        break;
    }
    // 🐄 barn: the cow bounces and lands a second time, 3 cells further on
    if (cowHit && h.from === -2 && barn) {
      let k = 3;
      while (k > 0 && !inside(xOf(h.at) + tdir[0] * k, yOf(h.at) + tdir[1] * k)) k--;
      if (k > 0) schedule({ t: h.t + 1, at: idx(xOf(h.at) + tdir[0] * k, yOf(h.at) + tdir[1] * k), kind: 'strike', from: -3, cause: ev ? ev.id : h.cause, dir: null, left: 0 });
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
      const kind: HitKind = h.kind === 'wind' && h.from === -2 && idx(x, y) === cowAt ? 'strike' : h.kind;
      if (inside(x, y)) schedule({ t: h.t + 1, at: idx(x, y), kind, from: h.from === -2 ? -2 : h.at, cause: ev ? ev.id : h.cause, dir: h.dir, left: h.left - 1 });
    }
  };

  // ---- the act lands (t = 0) ----
  const y0 = yOf(target);
  const sky = (at: number, kind: HitKind, t = 0) => schedule({ t, at, kind, from: -1, cause: -1, dir: null, left: 0 });
  let t0 = 0;
  if (curfew && !noFlee) {
    // curfew, second act: everybody runs at once
    for (let i = 0; i < N; i++) if (cells[i]!.b === 'house' && people[i]! > 0) flee({ t: 0, at: i, kind: 'shake', from: -1, cause: -1, dir: null, left: 0, seq: -1 }, -1, false);
    if (events.length) t0 = 1;
  }
  switch (act) {
    case 'bolt':
      // chain lightning: the strike, then two jumps to the nearest building (three when upgraded)
      schedule({ t: t0, at: target, kind: 'strike', from: -1, cause: -1, dir: null, left: 0, jumps: mods.up ? 3 : 2 });
      break;
    case 'spark':
      for (const at of actFootprint('spark', target, mods)) sky(at, 'fire', t0);
      break;
    case 'meteor':
      for (const at of actFootprint('meteor', target, mods)) sky(at, 'strike', t0);
      // burning debris on the four diagonals
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const x = xOf(target) + dx;
        const y = yOf(target) + dy;
        if (inside(x, y)) schedule({ t: t0 + 1, at: idx(x, y), kind: 'fire', from: target, cause: -1, dir: null, left: 0 });
      }
      break;
    case 'flood':
      // a wave from the west edge running east along the row
      schedule({ t: t0, at: idx(0, y0), kind: 'water', from: -1, cause: -1, dir: [1, 0], left: W - 1 });
      break;
    case 'tornado': {
      // a travelling wind hit; from = -2 marks the tornado so its last cell becomes the cow (strike)
      if (path.length <= 1) schedule({ t: t0, at: target, kind: 'strike', from: -2, cause: -1, dir: null, left: 0 });
      else schedule({ t: t0, at: target, kind: 'wind', from: -2, cause: -1, dir: tdir, left: path.length - 1 });
      break;
    }
    case 'quake': {
      const row = cells.slice(y0 * W, y0 * W + W);
      const ppl = people.slice(y0 * W, y0 * W + W);
      for (let x = 0; x < W; x++) {
        cells[idx((x + 1) % W, y0)] = row[x]!;
        people[idx((x + 1) % W, y0)] = ppl[x]!;
      }
      const shiftEv = emit({ t: t0, at: idx(0, y0), kind: 'shake', from: -1, cause: -1, dir: null, left: 0, seq: -1 }, 'shift');
      for (let x = 0; x < W; x++) schedule({ t: t0 + 1, at: idx(x, y0), kind: 'shake', from: -1, cause: shiftEv.id, dir: null, left: 0 });
      break;
    }
  }

  // ---- step by step ----
  let t = 0;
  let capped = false;
  let lastT = events.length ? 0 : -1;
  let hosed = firehouse < 0;
  for (;;) {
    if (buckets.size === 0) {
      // 🚒 the fire brigade arrives after the cascade is over and hoses the building nearest to the station
      if (hosed) break;
      hosed = true;
      const target2 = nearestBuilding(firehouse, W + H);
      if (target2 < 0) break;
      t = Math.max(t, lastT + 2);
      schedule({ t, at: target2, kind: 'hose', from: firehouse, cause: -1, dir: null, left: 0 });
    }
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
  for (const e of events) if (e.from <= -2) e.from = -1;

  const steps = lastT + 1;
  if (frames) {
    frames.length = Math.max(steps, 1);
    for (let i = 0; i < frames.length; i++) frames[i] ??= cloneBoard(frames[i - 1] ?? board0);
  }
  const scoring = new Set(events.filter((e) => e.chips !== 0 || e.multAdd !== 0 || e.multX !== 1).map((e) => e.t));
  const score = Math.min(rules.maxScore, Math.floor(chipsTotal * mult));
  let main = -1;
  let mainGain = 0;
  for (const e of events) if ((e.gain ?? 0) > mainGain) {
    mainGain = e.gain!;
    main = e.id;
  }
  const c: Cascade = {
    act,
    target,
    events,
    steps,
    scoringSteps: scoring.size,
    chips: chipsTotal,
    mult,
    score,
    board,
    ...(frames ? { frames } : {}),
    capped,
    main,
    money,
    paid,
    cows,
    combos: [],
  };
  c.combos = findCombos(c, board0, ctx, mineGone);
  // `fired`, `wet` and friends are per cascade and never leak into the board
  return c;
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
  return Math.floor(chips * mult);
}
