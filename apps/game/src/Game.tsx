/**
 * One run on screen (iteration 2): the fair (free build, shop, decrees, delta preview) → strikes with the full preview,
 * "NOT HERE" signs, one omen and a discard → the cascade with juice (numbers from cells, rising tempo and pitch, the main link
 * in slow motion) → silence, count-up, one finisher, the council's stamp → payout and Channel 7 news → the next fair.
 * The UI only plays what the sim returns; every number on screen comes from resolve() events.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_RULES,
  FAMILIES5,
  actFootprint,
  applyAction,
  canPlaceKind,
  canPlayAct,
  canStrikeAt,
  contributions,
  ctxFor,
  isOmen,
  isSpecial,
  leadingComplaint,
  links,
  newRun,
  payoutFor,
  reach,
  rebuild,
  resolve,
  rounds,
  strikeTargets,
  type Act,
  type Board,
  type Cascade,
  type CascadeEvent,
  type ComboId,
  type Contribution,
  type Kind,
  type RunState,
} from '@fm/sim';
import {
  ACT_NAME,
  ACT_RULE,
  ACT_UP,
  BOSS_NAME,
  BOSS_RULE,
  COMBO_NAME,
  COUNT_MS,
  FINISHER_MS,
  HOLD_SPEEDUP,
  KIND_NAME,
  KIND_RULE,
  NEWS_MS,
  REBUILD_MS,
  REBUILT,
  RUIN_RULE,
  SILENCE_MS,
  TIPS,
  caption,
  finisherFor,
  hysteria,
  stampFor,
  stepDurations,
  t,
  type Finisher,
  type Lang,
  type TipId,
} from '@fm/content';
import { BoardView, HIT_COLOR, fmtX, type LinkOverlay, type StrikeOverlay } from './Board';
import { Journal, chainOf, totalChain } from './panels';
import { ActIcon, KindIcon } from './icons';
import {
  buildSound,
  coinSound,
  cutMusic,
  duckMusic,
  musicAccent,
  setMusicMood,
  stampSound,
  stepNote,
  stepSound,
  tickSound,
  totalSound,
  tromboneSound,
  uiClick,
  xSound,
} from './audio';
import { decision, track } from './tele';
import { Survey } from './Survey';
import { flag, seenTips, setFlag, markTip, testParams } from './settings';
import { FairPanel, type FairSel } from './Fair';
import { bestByAct, bestCell, buildDelta, type ActBest } from './preview';
import { News, Postcard, actGlyph, glyphOf, savePng, type NewsItem } from './News';

const rules = DEFAULT_RULES;

type After = 'silence' | 'count' | 'finish' | 'done';

interface Play {
  c: Cascade;
  before: Board;
  step: number;
  finished: boolean;
  durs: number[];
  /** step of the main link (-1 = none) */
  mainStep: number;
  after: After;
  /** 0..1 of the count-up */
  count: number;
  finisher: Finisher;
  quiet: boolean;
}

export interface GameProps {
  seed: string;
  tutorial: boolean;
  lang: Lang;
  paused: boolean;
  onMenu: () => void;
  onAnother: () => void;
}

const fmt = (n: number) => Math.round(n).toLocaleString('ru-RU');
const FAMILY_ICON: Record<string, string> = { fire: '🔥', crowd: '🙏', money: '💰', herd: '🦓', sky: '⚡' };

function strikeColor(act: Act): string {
  return HIT_COLOR[act === 'flood' ? 'water' : act === 'spark' ? 'fire' : act === 'tornado' ? 'wind' : act === 'quake' ? 'shake' : 'strike'];
}

/** Headline of a cascade: what set off the main link → the main link. */
function headline(c: Cascade): { from: string; to: string; at: number; t: number } {
  const m = c.main >= 0 ? c.events[c.main]! : c.events[c.events.length - 1];
  if (!m) return { from: actGlyph(c.act), to: actGlyph(c.act), at: c.target, t: 0 };
  const cause = m.cause >= 0 ? c.events[m.cause]! : null;
  const from = cause?.b ? glyphOf(cause.b) : cause?.type === 'bow' ? '🐄' : actGlyph(c.act);
  const to = m.type === 'bow' ? '🐄' : m.b ? glyphOf(m.b) : actGlyph(c.act);
  return { from, to, at: m.at, t: m.t };
}

export function Game({ seed, tutorial, lang, paused, onMenu, onAnother }: GameProps) {
  const [run, setRun] = useState<RunState>(() => newRun(seed, rules, { tutorial, ...testParams() }));
  const [play, setPlay] = useState<Play | null>(null);
  const [last, setLast] = useState<Play | null>(null);
  const [chain, setChain] = useState<CascadeEvent[] | null>(null);
  const [selRow, setSelRow] = useState<number | null>(null);
  const [selCard, setSelCard] = useState(0);
  const [discardSel, setDiscardSel] = useState<number[] | null>(null);
  const [fairSel, setFairSel] = useState<FairSel>(null);
  const [burnSlot, setBurnSlot] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [ended, setEnded] = useState<'survey' | 'screen' | null>(null);
  const [plaque, setPlaque] = useState<{ id: ComboId; k: number } | null>(null);
  const [news, setNews] = useState<NewsItem | null>(null);
  const [postcards, setPostcards] = useState<NewsItem[]>([]);
  const [whatsUp, setWhatsUp] = useState(false);
  const [breakdown, setBreakdown] = useState<Contribution[] | null>(null);
  const [tipsSeen, setTipsSeen] = useState<Set<string>>(() => (tutorial ? new Set() : seenTips()));
  const best = useRef<{ score: number; act: Act; chain: Kind[]; chips: number; mult: number } | null>(null);
  const press = useRef<{ t: number; timer: ReturnType<typeof setTimeout> | null } | null>(null);
  const fairT0 = useRef(0);
  const due = useRef(0);
  const started = useRef(false);
  const oneSign = useRef(flag('runDone'));
  const roundBest = useRef<{ c: Cascade; before: Board; ctx: ReturnType<typeof ctxFor> } | null>(null);

  useEffect(() => {
    // StrictMode (dev) runs effects twice; log the run once
    if (started.current) return;
    started.current = true;
    track('run_start', { seed, tutorial });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const playing = !!play && !play.finished;

  // ---- music: calm / boss; the cascade theme while a cascade plays ----
  useEffect(() => {
    setMusicMood(playing ? 'cascade' : run.boss ? 'boss' : 'calm');
    duckMusic(playing);
    return () => duckMusic(false);
  }, [playing, run.boss]);

  // ---- cascade playback (variable step lengths, main link in slow motion) ----
  useEffect(() => {
    if (!play || paused || play.finished) return;
    // steps are scheduled against the clock (not one timeout after another), so rendering never stretches the cascade
    const now = performance.now();
    const ms = play.step < 0 ? 80 : play.durs[play.step]! / (holding ? HOLD_SPEEDUP : 1);
    if (play.step < 0 || now - due.current > ms + 250) due.current = now;
    const wait = Math.max(0, due.current + ms - now);
    const id = setTimeout(() => {
      due.current += ms;
      const nextStep = play.step + 1;
      if (nextStep >= Math.max(1, play.c.steps)) {
        cutMusic(false);
        setPlay({ ...play, finished: true, after: 'silence' });
        return;
      }
      const evs = play.c.events.filter((e) => e.t === nextStep);
      stepNote(nextStep);
      stepSound({
        blast: evs.some((e) => e.type === 'react' && (e.hit === 'blast' || e.hit === 'strike')) || evs.some((e) => e.type === 'scorch'),
        fire: evs.some((e) => e.hit === 'fire' && e.type === 'react'),
        water: evs.some((e) => e.hit === 'water' || e.hit === 'hose'),
        herd: evs.some((e) => e.hit === 'herd' || e.hit === 'wind'),
        mult: evs.reduce((s, e) => s + e.multAdd, 0),
        step: nextStep,
      });
      if (evs.some((e) => e.multX > 1)) xSound();
      const pay = evs.reduce((s, e) => s + (e.pay ?? 0), 0);
      if (pay) coinSound(pay);
      // the beat before the main link: the music drops out
      if (nextStep === play.mainStep - 1) cutMusic(true);
      if (nextStep === play.mainStep) cutMusic(false);
      const combo = play.c.combos.find((k) => play.c.events[k.at]!.t === nextStep);
      if (combo) {
        setPlaque({ id: combo.id, k: Date.now() });
        musicAccent();
      }
      setPlay({ ...play, step: nextStep });
    }, wait);
    return () => clearTimeout(id);
  }, [play, paused, holding]);

  // ---- the end of a cascade: silence → count-up → finisher + stamp → rebuild / round result ----
  useEffect(() => {
    if (!play?.finished || paused || play.after === 'done') return;
    if (play.after === 'silence') {
      const id = setTimeout(() => setPlay({ ...play, after: 'count', count: 0 }), SILENCE_MS / (holding ? HOLD_SPEEDUP : 1));
      return () => clearTimeout(id);
    }
    if (play.after === 'count') {
      // accelerating ticks: 10 ticks over ≤ 1.5 s
      const k = Math.round(play.count * 10);
      if (k >= 10) {
        totalSound(play.c.score >= run.quota / 2);
        if (play.quiet) tromboneSound();
        setPlay({ ...play, after: 'finish', count: 1 });
        return;
      }
      // ticks speed up: 1.6, 1.5 … 0.7 parts of 11.5 — 10 ticks fill exactly COUNT_MS
      const ms = (COUNT_MS * (1.6 - k / 10)) / 11.5 / (holding ? HOLD_SPEEDUP : 1);
      const id = setTimeout(() => {
        tickSound(k);
        setPlay({ ...play, count: (k + 1) / 10 });
      }, ms);
      return () => clearTimeout(id);
    }
    if (play.after === 'finish') {
      stampSound();
      const id = setTimeout(() => {
        setPlay({ ...play, after: 'done' });
        setLast(play);
        if (run.phase === 'strike') {
          setBanner(REBUILT[0]![lang]);
          buildSound();
          setTimeout(() => setBanner(null), REBUILD_MS);
          setPlay(null);
          setChain(null);
          setSelRow(null);
        } else if (run.phase === 'score' && run.roundScore >= run.quota && roundBest.current) {
          // Channel 7 news for the round (3 s)
          const rb = roundBest.current;
          const h = headline(rb.c);
          const contrib = contributions(rb.before, rb.c, rules, rb.ctx, 16);
          const mineC = contrib.find((x) => x.mine && x.delta > 0);
          const placed = mineC ? [...run.placed].reverse().find((p) => p.at === mineC.at && p.kind === mineC.kind) : undefined;
          const item: NewsItem = {
            round: run.round,
            seed: run.seed,
            score: run.roundScore,
            quota: run.quota,
            act: rb.c.act,
            from: h.from,
            to: h.to,
            mult: rb.c.mult,
            combo: rb.c.combos[0]?.id ?? null,
            mine: mineC ? { kind: mineC.kind, round: placed?.round ?? run.round } : null,
            frame: rb.before,
            at: h.at,
          };
          setNews(item);
          setPostcards((xs) => [...xs, item]);
          track('news', { round: run.round, combo: item.combo, mine: !!item.mine, from: item.from, to: item.to });
        }
      }, FINISHER_MS / (holding ? HOLD_SPEEDUP : 1));
      return () => clearTimeout(id);
    }
  }, [play, paused, holding, run.phase, run.quota, run.roundScore, run.round, run.placed, run.seed, lang]);

  // the news closes itself after 3 s
  useEffect(() => {
    if (!news || paused) return;
    const id = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(id);
  }, [news, paused]);

  // hold Space to speed up
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.code === 'Space' && setHolding(true);
    const up = (e: KeyboardEvent) => e.code === 'Space' && setHolding(false);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
    };
  }, []);

  const busy = !!play && play.after !== 'done';
  const roundOver = run.phase === 'score' && (!play || play.after === 'done');
  // the selected card, or the first card that can be played now (an omen already used this round cannot)
  const playableIdx = run.hand.findIndex((a) => canPlayAct(run, a));
  const selIdx = run.hand[selCard] && canPlayAct(run, run.hand[selCard]) ? selCard : playableIdx >= 0 ? playableIdx : 0;
  const act = run.hand[selIdx];
  const canStrike = run.phase === 'strike' && !play && !!act && canPlayAct(run, act) && discardSel === null;
  const fairSelKind: Kind | undefined = run.phase === 'fair' && run.fair && fairSel ? (fairSel.src === 'free' ? run.fair.free[fairSel.i] : run.fair.shop[fairSel.i]?.kind) : undefined;
  const canBuild = run.phase === 'fair' && !!fairSelKind;
  const pvCell = pinned ?? hover;
  const ctx = useMemo(() => ctxFor(run, rules), [run]);

  // ---- strike preview (always the full cascade) ----
  const strikePv = useMemo(() => {
    if (!canStrike || pvCell === null || !act || !canStrikeAt(run, pvCell)) return null;
    const c = resolve(run.board, act, pvCell, rules, {}, ctx);
    const overlay: StrikeOverlay = { footprint: actFootprint(act, pvCell, { up: run.up.includes(act), short: run.boss === 'herd' }), color: strikeColor(act), events: isOmen(act) ? [] : c.events, frontier: [] };
    return { overlay, c, after: isOmen(act) ? rebuild(c.board, rules, false) : null };
  }, [canStrike, pvCell, act, run, ctx]);

  // ---- "NOT HERE" signs: the best cells for the selected act (from resolve, so they never lie) ----
  const signs = useMemo(() => {
    if (!canStrike || !act) return [];
    return strikeTargets(act)
      .filter((tt) => canStrikeAt(run, tt))
      .map((tt) => ({ tt, v: resolve(run.board, act, tt, rules, {}, ctx).score }))
      .sort((a, b) => b.v - a.v || a.tt - b.tt)
      .slice(0, oneSign.current ? 1 : 3)
      .map((x) => x.tt);
  }, [canStrike, act, run, ctx]);

  // ---- build preview: links + delta for every act in hand + the best cell ----
  const before = useMemo(() => (run.phase === 'fair' ? bestByAct(run, rules, run.board, ctx) : null), [run, ctx]);
  const bestAt = useMemo(() => (canBuild && fairSelKind ? bestCell(run, rules, fairSelKind) : null), [canBuild, fairSelKind, run]);
  const delta = useMemo((): ActBest[] | null => {
    if (!canBuild || !fairSelKind || pvCell === null || !before || !canPlaceKind(run, fairSelKind, pvCell)) return null;
    const t0 = performance.now();
    const d = buildDelta(run, rules, fairSelKind, pvCell, before);
    const ms = performance.now() - t0;
    if (ms > 30) track('slow_delta', { ms: Math.round(ms) });
    return d;
  }, [canBuild, fairSelKind, pvCell, before, run]);
  const linkPv = useMemo((): LinkOverlay | null => {
    if (!canBuild || !fairSelKind || pvCell === null) return null;
    const l = links(run.board, fairSelKind, pvCell, rules);
    const cells = run.board.cells.slice();
    cells[pvCell] = { b: fairSelKind, ruin: null, was: null };
    const r = reach({ cells, people: run.board.people }, fairSelKind, pvCell, rules);
    return { at: pvCell, kind: fairSelKind, reach: r, ...l };
  }, [canBuild, fairSelKind, pvCell, run.board]);

  // ---- tips: at most three with "Got it" in the first run ----
  const tipOrder: [TipId, boolean][] = [
    ['strike1', run.tutorial && run.round === 0 && canStrike],
    ['fair', run.phase === 'fair' && !fairSel],
    ['build', canBuild],
  ];
  const tip = !busy ? (tipOrder.find(([id, when]) => when && !tipsSeen.has(id))?.[0] ?? null) : null;
  const closeTip = (id: TipId) => {
    markTip(id);
    setTipsSeen((x) => new Set(x).add(id));
    track('tip', { id });
  };

  // ---- actions ----
  const strike = useCallback(
    (target: number) => {
      const a = run.hand[selIdx];
      if (!a) return;
      const ctx0 = ctxFor(run, rules);
      const next = applyAction(run, rules, { type: 'strike', card: selIdx, target }, { frames: true });
      const c = next.last!;
      decision('strike', { round: run.round, act: a, target, score: c.score, steps: c.steps, events: c.events.length, money: c.money, combos: c.combos.map((x) => x.id), boss: run.boss, omen: isOmen(a) });
      track('cascade', { round: run.round, act: a, steps: c.steps, scoringSteps: c.scoringSteps, chips: c.chips, mult: c.mult, score: c.score, money: c.money, combos: c.combos.map((x) => x.id) });
      if (!best.current || c.score > best.current.score)
        best.current = { score: c.score, act: a, chips: c.chips, mult: c.mult, chain: c.events.filter((e) => e.type === 'react' && e.b).map((e) => e.b!) };
      if (!roundBest.current || roundBest.current.c.score < c.score || run.strikeNo === 0) {
        if (run.strikeNo === 0 || !roundBest.current || roundBest.current.c.score < c.score) roundBest.current = { c, before: run.board, ctx: ctx0 };
      }
      const mainStep = c.main >= 0 ? c.events[c.main]!.t : -1;
      setPlay({ c, before: run.board, step: -1, finished: false, durs: stepDurations(c.steps, mainStep), mainStep, after: 'silence', count: 0, finisher: finisherFor(c), quiet: c.scoringSteps <= 2 });
      setBreakdown(contributions(run.board, c, rules, ctx0, 16).slice(0, 3));
      setRun(next);
      setSelCard(0);
      setPinned(null);
      setHover(null);
      setChain(null);
      setSelRow(null);
    },
    [run, selIdx],
  );

  const placeAt = useCallback(
    (target: number) => {
      if (!fairSel || !run.fair || !fairSelKind) return;
      if (!canPlaceKind(run, fairSelKind, target)) return;
      const a = fairSel.src === 'free' ? ({ type: 'free', offer: fairSel.i, target } as const) : ({ type: 'buy', slot: fairSel.i, target } as const);
      const price = fairSel.src === 'free' ? 0 : run.fair.shop[fairSel.i]!.price;
      const next = applyAction(run, rules, a);
      const l = links(run.board, fairSelKind, target, rules);
      decision(fairSel.src === 'free' ? 'place' : 'buy', {
        round: run.round,
        kind: fairSelKind,
        price,
        target,
        best: bestAt,
        special: isSpecial(fairSelKind),
        replaced: run.board.cells[target]!.b,
        money: next.money,
        linksOut: l.out.length,
        linksIn: l.in.length,
        delta: delta?.map((d) => [d.act, d.before, d.after]),
      });
      buildSound();
      if (price) coinSound(1);
      setRun(next);
      setFairSel(null);
      setPinned(null);
    },
    [run, fairSel, fairSelKind, bestAt, delta],
  );

  const toFair = () => {
    uiClick();
    const p = run.roundScore >= run.quota ? payoutFor(run, rules) : null;
    const next = applyAction(run, rules, { type: 'next' });
    decision('round_end', { round: run.round, score: run.roundScore, quota: run.quota, boss: run.boss, payout: p, money: next.money, hysteria: hysteria(run.roundScore, run.quota) });
    if (p) coinSound(3);
    roundBest.current = null;
    setRun(next);
    setPlay(null);
    setLast(null);
    setChain(null);
    setNews(null);
    setBreakdown(null);
    setFairSel(null);
    fairT0.current = Date.now();
    if (next.phase === 'fair') track('fair_open', { round: next.round, money: next.money, boss: next.boss, shop: next.fair!.shop.map((x) => x.kind), decrees: next.fair!.decrees.map((d) => d.type) });
    if (next.phase === 'won' || next.phase === 'lost') {
      setFlag('runDone');
      track('run_end', { result: next.phase, round: next.round, rounds: next.rounds, best: best.current, money: next.money, income: next.income, combos: next.combosSeen, purchases: next.placed.filter((x) => x.price > 0).length, rerolls: next.rerollsTotal, discards: next.discardsUsed, decrees: next.decreesUsed.length, plots: next.plotsBought });
      setEnded(flag('surveyed') ? 'screen' : 'survey');
    }
  };

  const fairAct = (a: Parameters<typeof applyAction>[2], name: string, extra: Record<string, unknown> = {}) => {
    uiClick();
    const next = applyAction(run, rules, a);
    decision(name, { round: run.round, money: next.money, ...extra });
    if (name !== 'fair_leave') coinSound(1);
    setRun(next);
  };
  const leaveFair = () => {
    track('fair_time', { round: run.round, ms: Date.now() - fairT0.current, money: run.money });
    fairAct({ type: 'leave' }, 'fair_leave', { ms: Date.now() - fairT0.current });
    setFairSel(null);
    setBurnSlot(null);
  };

  const discard = () => {
    if (!discardSel) return;
    if (discardSel.length) {
      const next = applyAction(run, rules, { type: 'discard', cards: discardSel });
      decision('discard', { round: run.round, cards: discardSel.map((i) => run.hand[i]), hand: next.hand });
      setRun(next);
    }
    setDiscardSel(null);
    setSelCard(0);
  };

  const skip = () => {
    if (!play || play.finished) return;
    track('cascade_skip', { round: run.round, at: play.step, steps: play.c.steps });
    cutMusic(false);
    setPlay({ ...play, step: Math.max(0, play.c.steps - 1), finished: true, after: 'silence' });
  };

  const onCell = (i: number, pointer: string) => {
    if (play && !play.finished) return;
    const confirm = pinned === i || (pointer === 'mouse' && pinned === null && hover === i);
    if (canStrike) {
      if (!canStrikeAt(run, i)) return;
      if (confirm) strike(i);
      else setPinned(i);
    } else if (canBuild) {
      if (confirm) placeAt(i);
      else setPinned(i);
    }
  };

  // ---- chain / breakdown ----
  const shown = play ?? last;
  const onRow = (row: number) => {
    if (!shown) return;
    const ids = shown.c.events.filter((e) => e.t === row && (e.chips || e.multAdd || e.multX !== 1 || e.type === 'flee')).map((e) => e.id);
    const ch = chainOf(shown.c, ids.length ? ids : shown.c.events.filter((e) => e.t === row).map((e) => e.id));
    track('chain_highlight', { round: run.round, from: 'journal', step: row, length: ch.length });
    setSelRow(row);
    setChain(ch);
  };
  const onTotal = () => {
    if (!shown?.finished) return;
    const ch = totalChain(shown.c);
    track('chain_highlight', { round: run.round, from: 'total', length: ch.length });
    setChain(ch);
    setSelRow(null);
  };
  const onBreakdown = (b: Contribution) => {
    if (!shown) return;
    const ids = shown.c.events.filter((e) => e.at === b.at && e.type === 'react').map((e) => e.id);
    const ch = chainOf(shown.c, ids);
    track('chain_highlight', { round: run.round, from: 'breakdown', kind: b.kind, length: ch.length });
    setChain(ch);
  };

  // ---- what the board shows ----
  let board: Board = run.board;
  let stepEvents: CascadeEvent[] = [];
  let stepKey = 'idle';
  if (play) {
    board = play.step < 0 ? play.before : (play.c.frames?.[Math.min(play.step, play.c.frames.length - 1)] ?? play.before);
    stepEvents = play.step >= 0 && !play.finished ? play.c.events.filter((e) => e.t === play.step) : [];
    stepKey = `s${play.step}`;
  } else if (strikePv?.after) board = strikePv.after;

  // live score: "prayers × faith"
  const liveEv = play && play.step >= 0 ? play.c.events.filter((e) => e.t <= play.step).at(-1) : null;
  const lineChips = play ? (play.finished ? play.c.chips : (liveEv?.totalChips ?? 0)) : shown ? shown.c.chips : strikePv ? strikePv.c.chips : null;
  const lineMult = play ? (play.finished ? play.c.mult : (liveEv?.totalMult ?? 1)) : shown ? shown.c.mult : strikePv ? strikePv.c.mult : null;
  const lineTotal = play ? (play.finished ? play.c.score * (play.after === 'count' ? play.count : 1) : null) : shown ? shown.c.score : strikePv ? strikePv.c.score : null;
  const shownRoundScore = play && !play.finished ? run.roundScore - play.c.score + Math.floor((liveEv?.totalChips ?? 0) * (liveEv?.totalMult ?? 1)) : run.roundScore;
  const pct = Math.min(100, (100 * shownRoundScore) / run.quota);
  const hyst = hysteria(shownRoundScore, run.quota);
  const season = Math.floor(run.round / rules.roundsPerSeason) + 1;
  const roundInSeason = (run.round % rules.roundsPerSeason) + 1;
  const tutorialCell = run.tutorial && run.round === 0 && canStrike ? run.board.cells.findIndex((c) => c.b === 'fireworks') : -1;

  // juice: shake ∝ log(points) of this step; × multipliers shake hardest
  const stepGain = stepEvents.reduce((s, e) => s + e.chips + e.multAdd * 10, 0);
  const shakeX = stepEvents.some((e) => e.multX > 1);
  const shakePx = shakeX ? 10 : stepGain > 0 ? Math.min(9, Math.max(2, 2 + 4 * Math.log10(stepGain / 5))) : 0;
  const isMain = !!play && !play.finished && play.step === play.mainStep;

  let hint = '';
  if (tutorialCell >= 0) hint = t('firstHint', lang);
  else if (canStrike) hint = pinned !== null ? t('tapAgain', lang) : t('strikeHint', lang);
  else if (canBuild) hint = pinned !== null ? t('tapAgain', lang) : t('buildHint', lang);

  // complaints picket
  const leader = leadingComplaint(run.complaints);

  // ---- "what is happening" (collapsed by default) ----
  const nameOf = (k: Kind) => KIND_NAME[k][lang];
  const ref = shown?.before ?? run.board;
  const nameAt = (cell: number) => {
    const k = ref.cells[cell]?.b;
    return k ? KIND_NAME[k][lang] : '…';
  };
  const capStep = play && !play.finished ? play.step : selRow;
  const caps =
    whatsUp && shown && capStep !== null && capStep >= 0
      ? shown.c.events
          .filter((e) => e.t === capStep)
          .map((e) => ({ e, txt: caption(e, lang, nameOf, nameAt, shown.c.act) }))
          .filter((x): x is { e: CascadeEvent; txt: string } => !!x.txt)
          .slice(0, 3)
      : [];

  const infoCell = !playing && pvCell !== null ? pvCell : null;
  const infoC = infoCell !== null ? run.board.cells[infoCell]! : null;
  const finisherOn = play?.finished && play.after === 'finish';
  const stamp = finisherOn ? stampFor(play.c) : null;
  const newsroom = run.board.cells.some((c) => c.b === 'newsroom');
  const payout = roundOver && run.roundScore >= run.quota ? payoutFor(run, rules) : null;
  const totalActs = run.strikesLeft + run.strikeNo;

  return (
    <div
      className="game"
      onPointerDown={(e) => {
        if (play && !play.finished && (e.target as HTMLElement).closest('.boardwrap')) {
          press.current = { t: Date.now(), timer: setTimeout(() => setHolding(true), 220) };
        }
      }}
      onPointerUp={() => {
        if (press.current) {
          if (press.current.timer) clearTimeout(press.current.timer);
          if (Date.now() - press.current.t < 220) skip();
          press.current = null;
        }
        setHolding(false);
      }}
    >
      <div className="topbar">
        <div className="where">
          {t('season', lang)} {season} · {t('round', lang)} {roundInSeason}/3
          <span className="dots">
            {Array.from({ length: rounds(rules) }, (_, r) => (
              <i key={r} className={`${r < run.round ? 'done' : r === run.round ? 'cur' : ''} ${(r + 1) % 3 === 0 ? 'bossdot' : ''}`} />
            ))}
          </span>
        </div>
        <div className={`meter h${hyst}`}>
          <div className={`fill ${shownRoundScore >= run.quota ? 'ok' : ''}`} style={{ width: `${pct}%` }} />
          <div className="txt">
            🙏 {t('prayers', lang)} <b>{fmt(shownRoundScore)}</b> / {fmt(run.quota)}
          </div>
          {hyst >= 1 && <span className="flames">🔥🔥🔥</span>}
        </div>
        {hyst >= 2 && <div className="helmets">🏛⛑⛑⛑</div>}
        <div className="money">
          <b>${run.money}</b>
        </div>
        {run.phase !== 'fair' && (
          <div className="acts">
            {Array.from({ length: totalActs }, (_, k) => (
              <i key={k} className={k < run.strikeNo ? 'used' : ''} />
            ))}
            {run.omensLeft > 0 && <span className="omendot">🌊</span>}
          </div>
        )}
      </div>

      {/* one line over the board: prayers × faith */}
      <div className={`scoreline ${play?.finished && play.after === 'count' ? 'counting' : ''}`} onClick={onTotal}>
        {lineChips !== null && lineMult !== null && (
          <>
            🙏 <span className="chips">{fmt(lineChips)}</span> <span className="x">×</span> <span key={`m${fmtX(lineMult)}`} className="multv bump">{fmtX(Math.round(lineMult * 10) / 10)}</span>
            {lineTotal !== null && <span className="eq"> = {fmt(lineTotal)}</span>}
            {strikePv && !play && strikePv.c.money > 0 && <span className="pay"> +${strikePv.c.money}</span>}
            {strikePv && !play && strikePv.c.combos.length > 0 && <span className="cname"> «{COMBO_NAME[strikePv.c.combos[0]!.id][lang]}»</span>}
            {shown?.finished && !play && <span className="lens">🔍</span>}
          </>
        )}
        <span className="picket" title="complaints">
          🪧{leader ? `${FAMILY_ICON[leader]} ${run.complaints[leader]}` : '—'}
          <span className="hands">{leader && run.complaints[leader] > 5 ? '🙋🙋' : ''}</span>
        </span>
      </div>

      {hint && !busy && !news && <div className="hint">{hint}</div>}
      {banner && <div className="banner">🏛 {banner} 🏗</div>}

      <div
        className={`boardwrap ${shakePx ? 'shake' : ''} ${isMain ? 'mainlink' : ''}`}
        key={shakePx ? `b${stepKey}` : 'bw'}
        style={{ ['--shake' as string]: `${shakePx}px` }}
      >
        <BoardView
          board={board}
          marks={{ mayorAt: run.mayorAt, holy: board.holy ?? [], cowFlights: run.cowFlights, bannedRow: run.boss === 'sky' ? run.bannedRow : -1 }}
          signs={pinned === null ? signs : []}
          signText={t('notHere', lang)}
          look={canStrike ? hover : null}
          pose={play && !play.finished ? 'film' : finisherOn && play?.quiet ? 'clap' : 'idle'}
          best={bestAt}
          stepEvents={stepEvents}
          stepKey={stepKey}
          act={play?.c.act ?? null}
          stepMs={play && play.step >= 0 ? play.durs[play.step]! / (holding ? HOLD_SPEEDUP : 1) : 300}
          strike={strikePv?.overlay ?? null}
          link={linkPv}
          chain={chain}
          pulse={tutorialCell >= 0 ? [tutorialCell] : []}
          selected={pinned}
          dim={!!play && !play.finished}
          onEnter={(i) => {
            setHover(i);
            if (pinned !== null && pinned !== i) setPinned(null);
          }}
          onLeave={() => setHover(null)}
          onCell={onCell}
        />
        {strikePv?.after && <div className="aftertag">{lang === 'ru' ? 'после' : 'after'}</div>}
        {plaque && play && (
          <div className="plaque" key={plaque.k}>
            «{COMBO_NAME[plaque.id][lang]}»
          </div>
        )}
        {finisherOn && play && <FinisherFx f={play.finisher} />}
        {stamp && <div className={`stamp ${stamp}`}>{t(stamp, lang)}</div>}
        {roundOver && !news && hysteria(run.roundScore, run.quota) >= 3 && <div className="stamp landmark">{t('landmark', lang)}</div>}
        {roundOver && payout && payout.overkill > 0 && <div className="coinrain">{'🪙'.repeat(Math.min(8, payout.overkill * 2))}</div>}
        {news && <News n={news} lang={lang} onClose={() => setNews(null)} onSave={(svg) => (savePng(svg, `fm-${seed}-r${news.round + 1}.png`), track('postcard', { round: news.round }))} />}
        {play && !play.finished && !tip && <div className="holdhint">⏩ {t('hold', lang)}</div>}
      </div>

      {tip && (
        <div className="coach">
          <span className="cico">💡</span>
          <span className="ctext">{TIPS[tip][lang]}</span>
          <button onClick={() => closeTip(tip)}>{t('gotIt', lang)}</button>
        </div>
      )}

      <div className="side">
        {run.phase === 'fair' && run.fair && (
          <FairPanel
            run={run}
            rules={rules}
            lang={lang}
            sel={fairSel}
            burnSlot={burnSlot}
            delta={delta}
            onSel={(s) => {
              uiClick();
              setFairSel(s);
              setBurnSlot(null);
              setPinned(null);
            }}
            onDecree={(slot) => {
              const d = run.fair!.decrees[slot]!;
              if (d.type === 'burn') setBurnSlot(burnSlot === slot ? null : slot);
              else fairAct({ type: 'decree', slot }, 'decree', { decree: d.type, act: d.act, price: d.price });
            }}
            onBurn={(a) => {
              fairAct({ type: 'decree', slot: burnSlot!, act: a }, 'decree', { decree: 'burn', act: a, price: run.fair!.decrees[burnSlot!]!.price });
              setBurnSlot(null);
            }}
            onReroll={() => fairAct({ type: 'reroll' }, 'reroll', { price: run.rerollsTotal })}
            onPlot={() => fairAct({ type: 'plot' }, 'plot', { plots: run.plots + 1 })}
            onLeave={leaveFair}
          />
        )}

        {(run.phase === 'strike' || run.phase === 'score' || run.phase === 'fair') && (
          <div className="strikepanel">
            <div className="cap">
              {t('hand', lang)}
              {run.phase === 'strike' && run.discardsLeft > 0 && !play && (
                <button className="discardbtn" onClick={() => (discardSel ? discard() : setDiscardSel([]))}>
                  🗑 {t('discard', lang)} {discardSel ? `(${discardSel.length}) ✓` : `×${run.discardsLeft}`}
                </button>
              )}
            </div>
            <div className="hand">
              {run.hand.map((a, i) => {
                const marked = discardSel?.includes(i);
                const playable = run.phase === 'strike' && canPlayAct(run, a);
                return (
                  <button
                    key={`${a}${i}`}
                    className={`card ${isOmen(a) ? 'omen' : ''} ${discardSel ? (marked ? 'marked' : '') : canStrike && selIdx === i ? 'on' : ''} ${run.up.includes(a) ? 'up' : ''}`}
                    disabled={run.phase !== 'strike' || !!play || (!discardSel && !playable)}
                    onClick={() => {
                      uiClick();
                      if (discardSel) setDiscardSel(marked ? discardSel.filter((x) => x !== i) : [...discardSel, i]);
                      else {
                        setSelCard(i);
                        setPinned(null);
                      }
                    }}
                  >
                    <ActIcon act={a} size={46} />
                    <div className="cn">
                      {ACT_NAME[a][lang]}
                      {run.up.includes(a) ? ' II' : ''}
                    </div>
                    {isOmen(a) && <div className="omentag">{t('omen', lang)}</div>}
                  </button>
                );
              })}
            </div>
            {newsroom && run.deck.length > 0 && (
              <div className="deckpeek">
                📰 {run.deck.slice(0, 3).map((a, i) => (
                  <ActIcon key={i} act={a} size={22} />
                ))}
              </div>
            )}
            {canStrike && act && (
              <div className="rulebox">
                <ActIcon act={act} size={22} /> <b>{ACT_NAME[act][lang]}</b> — {ACT_RULE[act][lang]}
                {run.up.includes(act) && ACT_UP[act] ? ` II: ${ACT_UP[act]![lang]}` : ''}
              </div>
            )}
          </div>
        )}

        {run.boss && run.phase !== 'fair' && (
          <div className="shield">
            📜 <b>«{BOSS_NAME[run.boss][lang]}»</b> — {BOSS_RULE[run.boss][lang]}
          </div>
        )}

        {breakdown && shown?.finished && breakdown.length > 0 && (
          <div className="breakdown">
            {breakdown.map((b) => {
              const p = [...run.placed].reverse().find((x) => x.at === b.at && x.kind === b.kind);
              return (
                <div key={b.at} className={`bd ${b.mine ? 'mine' : ''}`} onClick={() => onBreakdown(b)}>
                  {b.mine ? '🔨' : '·'} <KindIcon kind={b.kind} size={22} /> {b.mine && p ? `(${t('round1', lang)} ${p.round + 1})` : ''} → <b>{b.delta >= 0 ? '+' : ''}{fmt(b.delta)}</b>
                </div>
              );
            })}
          </div>
        )}

        {infoC && (infoC.b || infoC.ruin) && !canBuild && (
          <div className="rulebox info">
            {infoC.b ? <KindIcon kind={infoC.b} size={26} /> : null}
            <span>
              {infoC.b ? (
                <>
                  <b>{KIND_NAME[infoC.b][lang]}</b> — {KIND_RULE[infoC.b][lang]}
                </>
              ) : (
                RUIN_RULE[infoC.ruin!][lang]
              )}
              {run.board.people[infoCell!]! > 0 && <span className="ppl"> 👤×{run.board.people[infoCell!]}</span>}
            </span>
          </div>
        )}

        {shown && (
          <div className={`whatsup ${whatsUp ? 'open' : ''}`}>
            <button className="wtoggle" onClick={() => (setWhatsUp(!whatsUp), track('whatsup', { open: !whatsUp }))}>
              👁 {t('whatsUp', lang)} {whatsUp ? '▾' : '▸'}
            </button>
            {whatsUp && (
              <>
                {caps.map(({ e, txt }) => (
                  <div key={e.id} className="capline">
                    {e.b && e.type === 'react' ? <KindIcon kind={e.b} size={20} /> : <span className="capico">{e.type === 'flee' ? '🏃' : '💧'}</span>}
                    {txt}
                  </div>
                ))}
                <Journal
                  c={shown.c}
                  upto={shown.finished ? shown.c.steps - 1 : Math.max(0, shown.step)}
                  lang={lang}
                  selRow={selRow}
                  onRow={onRow}
                  mine={new Set(shown.before.cells.flatMap((c, i) => (c.mine ? [i] : [])))}
                />
              </>
            )}
          </div>
        )}

        {roundOver && (
          <div className={`result ${run.roundScore >= run.quota ? 'ok' : 'bad'}`}>
            <div>
              {t('roundDone', lang)} {run.round + 1}: <b>{fmt(run.roundScore)}</b> / {fmt(run.quota)} {run.roundScore >= run.quota ? '✓' : '✗'}
              {payout && (
                <div className="payout">
                  {payout.insurance > 0 && <span>🔨 {t('payInsurance', lang)} +${payout.insurance}</span>}
                  <span>
                    {t('payQuota', lang)} +${payout.quota}
                  </span>
                  {payout.overkill > 0 && (
                    <span className="over">
                      {t('payOver', lang)} +${payout.overkill}
                    </span>
                  )}
                  {payout.interest > 0 && (
                    <span>
                      {t('payInterest', lang)} +${payout.interest}
                    </span>
                  )}
                  {payout.boss > 0 && (
                    <span>
                      {t('payBoss', lang)} +${payout.boss}
                    </span>
                  )}
                </div>
              )}
            </div>
            <button className={`primary big ${run.tutorial && run.round === 0 ? 'pulse' : ''}`} onClick={toFair}>
              {run.roundScore >= run.quota && run.round + 1 < rounds(rules) ? `🎪 ${t('toFair', lang)}` : t('next', lang)} ▶
            </button>
          </div>
        )}
      </div>

      {ended === 'survey' && <Survey lang={lang} meta={{ seed, result: run.phase, round: run.round }} onDone={() => (setFlag('surveyed'), setEnded('screen'))} />}
      {ended === 'screen' && (
        <div className="overlay end">
          <h2>{run.phase === 'won' ? '🏘🎉' : '🏚🙏'}</h2>
          <div className="endtxt">{run.phase === 'won' ? t('won', lang) : t('lost', lang)}</div>
          {postcards.length > 0 && (
            <div className="collage">
              {postcards.map((n) => (
                <div key={n.round} className="pc">
                  <Postcard n={n} lang={lang} />
                </div>
              ))}
            </div>
          )}
          {best.current && (
            <div className="bestc">
              {t('bestCascade', lang)}: <ActIcon act={best.current.act} size={24} /> →
              {best.current.chain.slice(0, 14).map((k, i) => (
                <KindIcon key={i} kind={k} size={22} />
              ))}
              {best.current.chain.length > 14 && '…'} = <b>{fmt(best.current.score)}</b>
            </div>
          )}
          <div className="endbtns">
            <button className="primary big" onClick={onAnother}>
              {t('again', lang)} ▶
            </button>
            <button
              onClick={() => {
                void navigator.clipboard?.writeText(seed).catch(() => undefined);
                track('copy_seed', { seed });
              }}
            >
              📋 {t('copySeed', lang)}: {seed}
            </button>
            <button onClick={onMenu}>⌂ {t('toMenu', lang)}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The one finisher after a cascade (≤ 1 s), chosen by the event (content/finisher.ts). */
function FinisherFx({ f }: { f: Finisher }) {
  switch (f) {
    case 'clap':
      return <div className="fin clap">👏</div>;
    case 'firetruck':
      return <div className="fin truck">🚒💦</div>;
    case 'hose':
      return <div className="fin truck">🚒✅</div>;
    case 'cow':
      return <div className="fin cow">🐄🌿</div>;
    case 'mayor':
      return <div className="fin mayor">🎩🙂</div>;
  }
}

export const COMPLAINT_FAMILIES = FAMILIES5;
