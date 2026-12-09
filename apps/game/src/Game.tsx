/**
 * One run on screen (TZ §3.3, §4): council builds with link preview → acts with strike preview → the cascade
 * played step by step from resolve() events → score against the quota → next round / end.
 * The UI only plays what the sim returns; every number on screen comes from the events.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_RULES,
  actFootprint,
  applyAction,
  links,
  newRun,
  reach,
  resolve,
  rounds,
  type Act,
  type Board,
  type Cascade,
  type CascadeEvent,
  type Kind,
  type RunState,
} from '@fm/sim';
import { ACT_NAME, ACT_RULE, AFTER_CASCADE_MS, HOLD_SPEEDUP, KIND_NAME, KIND_RULE, REBUILD_MS, REBUILT, RUIN_RULE, TIPS, caption, minutes, stepMs, t, type Lang, type TipId } from '@fm/content';
import { BoardView, HIT_COLOR, type LinkOverlay, type StrikeOverlay } from './Board';
import { Hand, Journal, Placards, chainOf, totalChain } from './panels';
import { ActIcon, KindIcon } from './icons';
import { buildSound, duckMusic, stepSound, totalSound, uiClick } from './audio';
import { decision, track } from './tele';
import { Survey } from './Survey';
import { flag, seenTips, setFlag, markTip } from './settings';

const rules = DEFAULT_RULES;

interface Play {
  c: Cascade;
  before: Board;
  step: number;
  finished: boolean;
}

export interface GameProps {
  seed: string;
  tutorial: boolean;
  lang: Lang;
  paused: boolean;
  preview: '2' | 'full';
  onMenu: () => void;
  onAnother: () => void;
}

/** Cells where the cascade continues beyond the preview (shown as "…?"). */
function frontier(c: Cascade, n: number): number[] {
  const out = new Set<number>();
  for (const e of c.events) {
    if (e.t < n) continue;
    let id = e.cause;
    while (id >= 0 && c.events[id]!.t >= n) id = c.events[id]!.cause;
    if (id >= 0) out.add(c.events[id]!.at);
  }
  return [...out];
}

const fmt = (n: number) => n.toLocaleString('ru-RU');

export function Game({ seed, tutorial, lang, paused, preview, onMenu, onAnother }: GameProps) {
  const [run, setRun] = useState<RunState>(() => newRun(seed, rules, { tutorial }));
  const [play, setPlay] = useState<Play | null>(null);
  const [last, setLast] = useState<Play | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [chain, setChain] = useState<CascadeEvent[] | null>(null);
  const [selRow, setSelRow] = useState<number | null>(null);
  const [selCard, setSelCard] = useState(0);
  const [selOffer, setSelOffer] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [ended, setEnded] = useState<'survey' | 'screen' | null>(null);
  const journalOpened = useRef(false);
  /** a press that started during a cascade (hold to speed up) must not commit on release */
  const holdStarted = useRef(false);
  const [tipsSeen, setTipsSeen] = useState<Set<string>>(() => (tutorial ? new Set() : seenTips()));
  const [cascades, setCascades] = useState(0);
  const best = useRef<{ score: number; act: Act; chain: Kind[]; chips: number; mult: number } | null>(null);

  const started = useRef(false);
  const roundStats = useRef({ destroyed: 0, ran: 0, acts: 0 });
  useEffect(() => {
    // StrictMode (dev) runs effects twice; log the run once
    if (started.current) return;
    started.current = true;
    track('run_start', { seed, tutorial, preview });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- cascade playback ----
  useEffect(() => {
    if (!play || paused || play.finished) return;
    const ms = play.step < 0 ? 150 : stepMs(play.c.steps) / (holding ? HOLD_SPEEDUP : 1);
    const id = setTimeout(() => {
      const nextStep = play.step + 1;
      if (nextStep >= Math.max(1, play.c.steps)) {
        setPlay({ ...play, finished: true });
        totalSound(play.c.score >= run.quota / 2);
        return;
      }
      const evs = play.c.events.filter((e) => e.t === nextStep);
      stepSound({
        blast: evs.some((e) => e.type === 'react' && (e.hit === 'blast' || e.hit === 'strike')) || evs.some((e) => e.type === 'scorch'),
        fire: evs.some((e) => e.hit === 'fire' && e.type === 'react'),
        water: evs.some((e) => e.hit === 'water'),
        herd: evs.some((e) => e.hit === 'herd' || e.hit === 'wind'),
        mult: evs.reduce((s, e) => s + e.multAdd + (e.multX > 1 ? 4 : 0), 0),
        step: nextStep,
      });
      setPlay({ ...play, step: nextStep });
    }, ms);
    return () => clearTimeout(id);
  }, [play, paused, holding, run.quota]);

  // after the total: the council rebuilds (more acts this round) or the round result waits for the player
  useEffect(() => {
    if (!play?.finished || paused) return;
    const id = setTimeout(() => {
      setLast(play);
      if (run.phase === 'strike') {
        setBanner(REBUILT[roundStats.current.acts % REBUILT.length]![lang]);
        buildSound();
        setTimeout(() => setBanner(null), REBUILD_MS);
        setPlay(null);
        setScrub(null);
        setChain(null);
        setSelRow(null);
      }
    }, AFTER_CASCADE_MS);
    return () => clearTimeout(id);
  }, [play, paused, run.phase, lang]);

  const playing = !!play && !play.finished;
  useEffect(() => {
    duckMusic(playing);
    return () => duckMusic(false);
  }, [playing]);

  // hold (pointer or Space) to speed up
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.code === 'Space' && setHolding(true);
    const up = (e: KeyboardEvent) => e.code === 'Space' && setHolding(false);
    const pu = () => setHolding(false);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('pointerup', pu);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('pointerup', pu);
    };
  }, []);

  const busy = !!play && !(play.finished && run.phase === 'score');
  const roundOver = run.phase === 'score' && !!play?.finished;
  const act = run.hand[selCard] ?? run.hand[0];
  const canStrike = run.phase === 'strike' && !play && !!act;
  const canBuild = run.phase === 'build' && !play;
  const pvCell = pinned ?? hover;
  const actsTotal = run.tutorial && run.round === 0 ? 1 : rules.actsPerRound;

  // ---- previews ----
  const strikePv = useMemo(() => {
    if (!canStrike || pvCell === null || !act || scrub !== null) return null;
    const c = resolve(run.board, act, pvCell, rules);
    const n = preview === 'full' ? Infinity : 2;
    const events = c.events.filter((e) => e.t < n);
    const lastEv = events[events.length - 1];
    const overlay: StrikeOverlay = {
      footprint: actFootprint(act, pvCell),
      color: HIT_COLOR[act === 'flood' ? 'water' : act === 'spark' ? 'fire' : act === 'tornado' ? 'wind' : act === 'quake' ? 'shake' : 'strike'],
      events,
      frontier: preview === 'full' ? [] : frontier(c, 2),
    };
    return { overlay, chips: lastEv?.totalChips ?? 0, mult: lastEv?.totalMult ?? 1, more: c.steps > n, full: c.score };
  }, [canStrike, pvCell, act, run.board, preview, scrub]);

  const linkPv = useMemo((): LinkOverlay | null => {
    if (!canBuild || pvCell === null) return null;
    const kind = run.offers[selOffer];
    if (!kind) return null;
    const l = links(run.board, kind, pvCell, rules);
    const cells = run.board.cells.slice();
    cells[pvCell] = { b: kind, ruin: null, was: null };
    const r = reach({ cells, people: run.board.people }, kind, pvCell, rules);
    return { at: pvCell, kind, reach: r, ...l };
  }, [canBuild, pvCell, run.offers, selOffer, run.board]);

  // ---- actions ----
  const strike = useCallback(
    (target: number) => {
      const a = run.hand[selCard];
      if (!a) return;
      const next = applyAction(run, rules, { type: 'strike', card: selCard, target }, { frames: true });
      const c = next.last!;
      decision('strike', { round: run.round, act: a, target, score: c.score, steps: c.steps, events: c.events.length, preview });
      track('cascade', { round: run.round, act: a, steps: c.steps, scoringSteps: c.scoringSteps, chips: c.chips, mult: c.mult, score: c.score });
      if (!best.current || c.score > best.current.score)
        best.current = { score: c.score, act: a, chips: c.chips, mult: c.mult, chain: c.events.filter((e) => e.type === 'react' && e.b).map((e) => e.b!) };
      setPlay({ c, before: run.board, step: -1, finished: false });
      setCascades((n) => n + 1);
      roundStats.current.acts++;
      roundStats.current.destroyed += c.events.filter((e) => e.type === 'react' && e.ruin).length;
      roundStats.current.ran += c.events.filter((e) => e.type === 'flee').reduce((n, e) => n + (e.n ?? 0), 0);
      setRun(next);
      setSelCard(0);
      setPinned(null);
      setHover(null);
      setChain(null);
      setScrub(null);
      setSelRow(null);
      journalOpened.current = false;
    },
    [run, selCard, preview],
  );

  const place = useCallback(
    (target: number) => {
      const kind = run.offers[selOffer];
      if (!kind) return;
      const next = applyAction(run, rules, { type: 'place', offer: selOffer, target });
      const l = links(run.board, kind, target, rules);
      decision('place', { round: run.round, kind, target, offers: run.offers, replaced: run.board.cells[target]!.b, linksOut: l.out.length, linksIn: l.in.length, crowd: l.crowd.length });
      buildSound();
      setRun(next);
      setSelOffer(0);
      setPinned(null);
      setLast(null);
    },
    [run, selOffer],
  );

  const toCouncil = () => {
    uiClick();
    const next = applyAction(run, rules, { type: 'next' });
    roundStats.current = { destroyed: 0, ran: 0, acts: roundStats.current.acts };
    decision('round_next', { round: run.round, score: run.roundScore, quota: run.quota });
    setRun(next);
    setPlay(null);
    setLast(null);
    setChain(null);
    setScrub(null);
    if (next.phase === 'won' || next.phase === 'lost') {
      track('run_end', { result: next.phase, round: next.round, rounds: next.rounds, best: best.current });
      setEnded(flag('surveyed') ? 'screen' : 'survey');
    }
  };

  const onCell = (i: number, pointer: string) => {
    if (holdStarted.current) {
      holdStarted.current = false;
      return;
    }
    if (scrub !== null) {
      // leaving rewind only returns to the live board; it never commits
      setScrub(null);
      setChain(null);
      setSelRow(null);
      return;
    }
    const confirm = pinned === i || (pointer === 'mouse' && pinned === null && hover === i);
    if (canStrike) {
      if (confirm) strike(i);
      else setPinned(i);
    } else if (canBuild) {
      if (confirm) place(i);
      else setPinned(i);
    }
  };

  // ---- journal / rewind / chain ----
  const shown = play ?? last;
  const openJournal = () => {
    if (!journalOpened.current) {
      journalOpened.current = true;
      track('journal_open', { round: run.round });
    }
  };
  const onScrub = (s: number) => {
    openJournal();
    track('rewind', { round: run.round, step: s });
    setScrub(s);
  };
  const onRow = (row: number) => {
    if (!shown) return;
    openJournal();
    const ids = shown.c.events.filter((e) => e.t === row && (e.chips || e.multAdd || e.multX !== 1 || e.type === 'flee')).map((e) => e.id);
    const ch = chainOf(shown.c, ids.length ? ids : shown.c.events.filter((e) => e.t === row).map((e) => e.id));
    track('chain_highlight', { round: run.round, from: 'journal', step: row, length: ch.length });
    setSelRow(row);
    setChain(ch);
    setScrub(shown.finished ? row : null);
  };
  const onTotal = () => {
    if (!shown?.finished) return;
    const ch = totalChain(shown.c);
    track('chain_highlight', { round: run.round, from: 'total', length: ch.length });
    setChain(ch);
    setSelRow(null);
    setScrub(shown.c.steps - 1);
  };

  // ---- what the board shows ----
  let board: Board = run.board;
  let stepEvents: CascadeEvent[] = [];
  let stepKey = 'idle';
  if (shown && scrub !== null && shown.c.frames) {
    board = shown.c.frames[Math.min(scrub, shown.c.frames.length - 1)]!;
    stepKey = `scrub${scrub}`;
  } else if (play) {
    board = play.step < 0 ? play.before : (play.c.frames?.[Math.min(play.step, play.c.frames.length - 1)] ?? play.before);
    stepEvents = play.step >= 0 && !play.finished ? play.c.events.filter((e) => e.t === play.step) : [];
    stepKey = `s${play.step}`;
  }

  // live score
  const live = play && !play.finished ? (play.step < 0 ? { chips: 0, mult: 1 } : (() => {
    const evs = play.c.events.filter((e) => e.t <= play.step);
    const l = evs[evs.length - 1];
    return { chips: l?.totalChips ?? 0, mult: l?.totalMult ?? 1 };
  })()) : null;
  const shownRoundScore = play && !play.finished ? run.roundScore - play.c.score + (live ? live.chips * live.mult : 0) : run.roundScore;
  const pct = Math.min(100, (100 * shownRoundScore) / run.quota);
  const season = Math.floor(run.round / rules.roundsPerSeason) + 1;
  const roundInSeason = (run.round % rules.roundsPerSeason) + 1;
  const tutorialCell = run.tutorial && run.round === 0 && canStrike ? run.board.cells.findIndex((c) => c.b === 'fireworks') : -1;

  let hint = '';
  if (tutorialCell >= 0) hint = t('firstHint', lang);
  else if (canStrike) hint = pinned !== null ? `${t('tapAgain', lang)}` : t('strikeHint', lang);
  else if (canBuild) hint = pinned !== null ? `${t('tapAgain', lang)}` : run.tutorial && run.round === 1 && run.buildTurn === 0 ? t('linksHint', lang) : t('buildHint', lang);
  // ---- coach tips: the first applicable tip not yet seen (the tutorial run shows them all) ----
  const tipOrder: [TipId, boolean][] = [
    ['strike1', tutorialCell >= 0],
    ['watch', !!play && !play.finished && cascades === 1],
    ['score', roundOver || (!!shown?.finished && cascades === 1)],
    ['quota', roundOver],
    ['council', canBuild],
    ['arrows', canBuild],
    ['build2', canBuild && run.buildTurn >= 1],
    ['strike2', canStrike && run.round >= 1 && run.actsLeft === rules.actsPerRound],
    ['between', canStrike && run.round >= 1 && run.actsLeft < rules.actsPerRound],
    ['help', canStrike && run.round >= 2],
  ];
  const tip = tipOrder.find(([id, when]) => when && !tipsSeen.has(id))?.[0] ?? null;
  const closeTip = (id: TipId) => {
    markTip(id);
    setTipsSeen((x) => new Set(x).add(id));
    track('tip', { id });
  };
  // tips tied to an action close themselves when it happens
  useEffect(() => {
    if (cascades >= 1 && !tipsSeen.has('strike1')) closeTip('strike1');
    if (shown?.finished && cascades >= 1 && !tipsSeen.has('watch')) closeTip('watch');
  });

  // ---- "what is happening": captions for the current step (or the selected journal row) ----
  const nameOf = (k: Kind) => KIND_NAME[k][lang];
  const ref = shown?.before ?? run.board;
  const nameAt = (cell: number) => {
    const k = ref.cells[cell]?.b;
    return k ? KIND_NAME[k][lang] : '…';
  };
  const capStep = play && !play.finished ? play.step : scrub !== null ? scrub : selRow;
  const caps =
    shown && capStep !== null && capStep >= 0
      ? shown.c.events
          .filter((e) => e.t === capStep)
          .sort((a, b) => b.multAdd + (b.multX - 1) * 50 + b.chips / 10 - (a.multAdd + (a.multX - 1) * 50 + a.chips / 10))
          .map((e) => ({ e, txt: caption(e, lang, nameOf, nameAt, shown.c.act) }))
          .filter((x): x is { e: CascadeEvent; txt: string } => !!x.txt)
          .slice(0, 3)
      : [];

  // ---- "what is this": the hovered cell when nothing plays ----
  const infoCell = !playing && pvCell !== null ? pvCell : null;
  const infoC = infoCell !== null ? run.board.cells[infoCell]! : null;

  const boom = stepEvents.some((e) => e.type === 'react' && (e.hit === 'blast' || e.hit === 'strike') && (e.b === 'gas' || e.b === 'fireworks'));

  return (
    <div
      className="game"
      onPointerDown={(e) => {
        if (play && !play.finished && (e.target as HTMLElement).closest('.boardwrap')) {
          setHolding(true);
          holdStarted.current = true;
        }
      }}
    >
      <div className="topbar">
        <div className="where">
          {t('season', lang)} {season} · {t('round', lang)} {roundInSeason}/3
          <span className="dots">
            {Array.from({ length: rounds(rules) }, (_, r) => (
              <i key={r} className={r < run.round ? 'done' : r === run.round ? 'cur' : ''} />
            ))}
          </span>
        </div>
        <div className="meter">
          <div className={`fill ${shownRoundScore >= run.quota ? 'ok' : ''}`} style={{ width: `${pct}%` }} />
          <div className="txt">
            🙏 {t('prayers', lang)} <b>{fmt(shownRoundScore)}</b> / {fmt(run.quota)}
          </div>
        </div>
        <div className="acts">
          {Array.from({ length: actsTotal }, (_, k) => (
            <i key={k} className={run.phase !== 'build' && k < actsTotal - run.actsLeft ? 'used' : ''} />
          ))}
        </div>
        {(live || (shown?.finished && shown.c)) && (
          <div className={`live ${shown?.finished ? 'final' : ''}`} onClick={onTotal}>
            <span className="chips">{fmt(live ? live.chips : shown!.c.chips)}</span>
            <span className="x">×</span>
            <span className="multv">{fmt(live ? live.mult : shown!.c.mult)}</span>
            {shown?.finished && !live && <span className="eq"> = {fmt(shown.c.score)}</span>}
            {shown?.finished && !live && <span className="lens">🔍</span>}
          </div>
        )}
      </div>

      {hint && !busy && <div className="hint">{hint}</div>}
      {banner && <div className="banner">🏛 {banner} 🏗</div>}

      <div className={`boardwrap ${boom ? 'shake' : ''}`} key={boom ? `b${stepKey}` : 'bw'}>
        <BoardView
          board={board}
          stepEvents={stepEvents}
          stepKey={stepKey}
          act={play?.c.act ?? null}
          stepMs={play ? stepMs(play.c.steps) / (holding ? HOLD_SPEEDUP : 1) : 300}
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
        {run.phase === 'build' && (
          <div className="council">
            <div className="ctitle">🏛 {t('council', lang)}</div>
            <div className="votes">
              {Array.from({ length: rules.buildsPerRound }, (_, k) => (
                <i key={k} className={k < run.buildTurn ? 'done' : k === run.buildTurn ? 'cur' : ''} />
              ))}
            </div>
            <Placards offers={run.offers} sel={selOffer} lang={lang} onPick={(i) => (uiClick(), setSelOffer(i))} />
            <div className="nexthand">
              <div className="cap">{t('nextHand', lang)}</div>
              <Hand hand={run.hand} sel={null} lang={lang} disabled />
            </div>
          </div>
        )}

        {(run.phase === 'strike' || run.phase === 'score') && (
          <div className="strikepanel">
            <div className="cap">{t('hand', lang)}</div>
            <Hand hand={run.hand} sel={canStrike ? selCard : null} lang={lang} disabled={!canStrike} onPick={(i) => (uiClick(), setSelCard(i), setPinned(null))} />
            {strikePv && (
              <div className="pvscore">
                <ActIcon act={act!} size={24} /> {ACT_NAME[act!][lang]}:{' '}
                <span className="chips">{strikePv.chips}</span> × <span className="multv">{strikePv.mult}</span> = <b>{fmt(strikePv.chips * strikePv.mult)}</b>
                {strikePv.more && <span className="more"> …?</span>}
              </div>
            )}
            {canStrike && act && (
              <div className="rulebox">
                <ActIcon act={act} size={22} /> <b>{ACT_NAME[act][lang]}</b> — {ACT_RULE[act][lang]}
              </div>
            )}
          </div>
        )}

        {canBuild && linkPv && (
          <div className="pvscore">
            <KindIcon kind={linkPv.kind} size={24} /> {KIND_NAME[linkPv.kind][lang]}: <span className="lout">→ {linkPv.out.length}</span> <span className="lin">← {linkPv.in.length}</span>
            {linkPv.crowd.length > 0 && <span className="lcrowd"> 🏃 {linkPv.crowd.length}</span>}
          </div>
        )}

      {caps.length > 0 && (
          <div className="captions" key={`c${capStep}`}>
            <div className="cap">👁 {t('whatsUp', lang)}</div>
            {caps.map(({ e, txt }) => (
              <div key={e.id} className="capline">
                {e.b && e.type === 'react' ? <KindIcon kind={e.b} size={22} /> : <span className="capico">{e.type === 'flee' ? '🏃' : '💧'}</span>}
                {txt}
              </div>
            ))}
          </div>
        )}

        {infoC && (infoC.b || infoC.ruin) && (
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
        {canBuild && run.offers[selOffer] && (
          <div className="rulebox">
            <KindIcon kind={run.offers[selOffer]!} size={22} /> <b>{KIND_NAME[run.offers[selOffer]!][lang]}</b> — {KIND_RULE[run.offers[selOffer]!][lang]}
          </div>
        )}

        {shown && (
          <Journal
            c={shown.c}
            upto={scrub ?? (shown.finished ? shown.c.steps - 1 : Math.max(0, shown.step))}
            lang={lang}
            selRow={selRow}
            onRow={onRow}
            onScrub={onScrub}
            mine={new Set(shown.before.cells.flatMap((c, i) => (c.mine ? [i] : [])))}
          />
        )}

        {roundOver && (
          <div className={`result ${run.roundScore >= run.quota ? 'ok' : 'bad'}`}>
            <div>
              {t('roundDone', lang)} {run.round + 1}: <b>{fmt(run.roundScore)}</b> / {fmt(run.quota)} {run.roundScore >= run.quota ? '✓' : '✗'}
              <div className="minutes">📜 {minutes(lang, roundStats.current.destroyed, roundStats.current.ran, run.roundScore)}</div>
            </div>
            <button className={`primary big ${run.tutorial && run.round === 0 ? 'pulse' : ''}`} onClick={toCouncil}>
              {run.roundScore >= run.quota && run.round + 1 < rounds(rules) ? `🏛 ${t('toCouncil', lang)}` : t('next', lang)} ▶
            </button>
          </div>
        )}
      </div>

      {ended === 'survey' && <Survey lang={lang} meta={{ seed, result: run.phase, round: run.round }} onDone={() => (setFlag('surveyed'), setEnded('screen'))} />}
      {ended === 'screen' && (
        <div className="overlay end">
          <h2>{run.phase === 'won' ? '🏘🎉' : '🏚🙏'}</h2>
          <div className="endtxt">{run.phase === 'won' ? t('won', lang) : t('lost', lang)}</div>
          <div className="endrounds">
            {run.rounds.map((r) => (
              <span key={r.round} className={r.score >= r.quota ? 'ok' : 'bad'}>
                {fmt(r.score)}
              </span>
            ))}
          </div>
          {best.current && (
            <div className="bestc">
              {t('bestCascade', lang)}: <ActIcon act={best.current.act} size={24} /> →
              {best.current.chain.slice(0, 16).map((k, i) => (
                <KindIcon key={i} kind={k} size={22} />
              ))}
              {best.current.chain.length > 16 && '…'} = <span className="chips">{fmt(best.current.chips)}</span> × <span className="multv">{fmt(best.current.mult)}</span> ={' '}
              <b>{fmt(best.current.score)}</b>
            </div>
          )}
          <button className="primary big" onClick={onAnother}>
            {t('again', lang)} ▶
          </button>
          <button onClick={onMenu}>⌂ {t('toMenu', lang)}</button>
        </div>
      )}
    </div>
  );
}
