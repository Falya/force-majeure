/**
 * The 7×7 town (SVG). Draws buildings, ruins and residents, plus three overlays:
 *  - the current cascade step: popup numbers, a short line "from whom it came", running residents;
 *  - the preview (strike: footprint + first steps exactly + "…?"; build: links to neighbours);
 *  - a highlighted chain (journal / total click).
 * Hover and click/tap show the same preview; nothing is hover-only (TZ §1).
 */
import { memo } from 'react';
import { W, isSpecial, xOf, yOf, type Act, type Board as BoardT, type CascadeEvent, type HitKind, type Kind } from '@fm/sim';
import { KindIcon, RuinShape } from './icons';

/** 1.5 → "1,5"; integers as they are. */
export const fmtX = (x: number): string => (Number.isInteger(x) ? String(x) : (Math.round(x * 10) / 10).toString().replace('.', ','));

export const S = 84;
export const PAD = 6;
export const BOARD_PX = W * S + PAD * 2;

export const HIT_COLOR: Record<HitKind, string> = {
  strike: '#ffd84a',
  fire: '#ff8a2a',
  blast: '#ff4d4d',
  water: '#4aa8ff',
  herd: '#c9925a',
  wind: '#b8c4cc',
  shake: '#c7905a',
  hose: '#7fd3ff',
  crowd: '#e0c060',
};

const cx = (i: number) => PAD + xOf(i) * S + S / 2;
const cy = (i: number) => PAD + yOf(i) * S + S / 2;

export interface LinkOverlay {
  at: number;
  kind: Kind;
  reach: number[];
  out: number[];
  in: number[];
  crowd: number[];
}

export interface StrikeOverlay {
  footprint: number[];
  color: string;
  events: CascadeEvent[];
  /** cells where the cascade goes on beyond the preview */
  frontier: number[];
}

/** What stands on the board besides buildings: characters and charges (iteration 2 §4, §5.3). */
export interface Marks {
  /** the mayor with scissors on the player's last building (-1 = none) */
  mayorAt: number;
  /** holy cows */
  holy: number[];
  /** cow flights this run (a helmet from the 5th) */
  cowFlights: number;
  /** the row closed by "No lightning here" */
  bannedRow: number;
}

/** Idle residents: look at the cursor (before a strike), film the disaster (during it), clap (after a quiet strike). */
export type Pose = 'idle' | 'film' | 'clap';

export interface BoardProps {
  board: BoardT;
  marks?: Marks;
  /** "NOT HERE" signs over these cells (the best cells for the selected act) */
  signs?: number[];
  signText?: string;
  /** the cell under the cursor: residents' eyes follow it */
  look?: number | null;
  pose?: Pose;
  /** the best cell for the selected building (fair) */
  best?: number | null;
  stepEvents: CascadeEvent[];
  stepKey: string;
  /** the act being played (what falls from the sky on step 0) and the step length, ms (animations scale to it) */
  act?: Act | null;
  stepMs?: number;
  strike?: StrikeOverlay | null;
  link?: LinkOverlay | null;
  chain?: CascadeEvent[] | null;
  pulse?: number[];
  selected?: number | null;
  dim?: boolean;
  onEnter?: (i: number) => void;
  onLeave?: () => void;
  onCell?: (i: number, pointer: string) => void;
}

/** One resident: a round body with two eyes; arms show the pose. */
function Resident({ x, y, lx, ly, pose }: { x: number; y: number; lx: number; ly: number; pose: 'idle' | 'pray' | 'film' | 'clap' | 'run' }) {
  return (
    <g className={`res ${pose}`}>
      {pose === 'run' && <path d={`M${x - 4} ${y - 2} l-3 -6 M${x + 4} ${y - 2} l3 -6`} className="arm" />}
      {pose === 'clap' && <path d={`M${x - 4} ${y + 1} l3 -4 M${x + 4} ${y + 1} l-3 -4`} className="arm clapper" />}
      {pose === 'film' && <rect x={x + 3} y={y - 7} width={4} height={6} rx={1} className="phone" />}
      <circle cx={x} cy={pose === 'pray' ? y + 1.5 : y} r={4.6} className="dot" />
      <circle cx={x - 1.7 + lx * 0.7} cy={y - 1 + ly * 0.7 + (pose === 'pray' ? 1.5 : 0)} r={1.15} className="eye" />
      <circle cx={x + 1.7 + lx * 0.7} cy={y - 1 + ly * 0.7 + (pose === 'pray' ? 1.5 : 0)} r={1.15} className="eye" />
      {pose === 'pray' && <circle cx={x} cy={y + 5} r={1.4} className="hands" />}
    </g>
  );
}

function People({ i, n, look, pose, pray }: { i: number; n: number; look: number | null; pose: Pose; pray: boolean }) {
  if (n <= 0) return null;
  const x0 = PAD + xOf(i) * S;
  const y0 = PAD + yOf(i) * S;
  const shown = Math.min(n, 7);
  let lx = 0;
  let ly = 0;
  if (look !== null && look !== undefined && look !== i) {
    const dx = xOf(look) - xOf(i);
    const dy = yOf(look) - yOf(i);
    const d = Math.hypot(dx, dy) || 1;
    lx = dx / d;
    ly = dy / d;
  }
  return (
    <g className="people">
      {Array.from({ length: shown }, (_, k) => (
        <Resident key={k} x={x0 + 12 + k * 10} y={y0 + S - 10} lx={lx} ly={ly} pose={pray ? 'pray' : pose} />
      ))}
      {n > 7 && (
        <text x={x0 + S - 6} y={y0 + S - 18} textAnchor="end" className="crowd">
          {n}
        </text>
      )}
    </g>
  );
}

function Arrow({ from, to, cls }: { from: number; to: number; cls: string }) {
  const x1 = cx(from);
  const y1 = cy(from);
  const x2 = cx(to);
  const y2 = cy(to);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const k = (len - 26) / len;
  return <line x1={x1 + (x2 - x1) * (1 - k) * 0.5} y1={y1 + (y2 - y1) * (1 - k) * 0.5} x2={x1 + (x2 - x1) * k} y2={y1 + (y2 - y1) * k} className={cls} markerEnd="url(#arr)" />;
}

function Pop({ e }: { e: CascadeEvent }) {
  const out = [];
  const x = cx(e.at);
  const y = cy(e.at) - 18;
  if (e.chips) out.push(<text key="c" x={x} y={y} textAnchor="middle" className="pop chip">+{e.chips}</text>);
  if (e.multAdd) out.push(<text key="m" x={x} y={y - 14} textAnchor="middle" className="pop madd">+{fmtX(e.multAdd)}</text>);
  if (e.multX !== 1) out.push(<text key="x" x={x} y={y - 2} textAnchor="middle" className="pop mx">×{fmtX(e.multX)}</text>);
  if (e.pay) out.push(<text key="$" x={x + 20} y={y + 30} textAnchor="middle" className="pop pay">+${e.pay}</text>);
  if (e.mayor) out.push(<text key="my" x={x - 22} y={y + 4} textAnchor="middle" className="pop mayorfly">🎩</text>);
  if (!out.length) return null;
  return <g>{out}</g>;
}

function Runners({ e }: { e: CascadeEvent }) {
  if (e.type !== 'flee' || !e.n) return null;
  const to = e.to ?? -1;
  const dx = to >= 0 ? cx(to) - cx(e.at) : 0;
  const dy = to >= 0 ? cy(to) - cy(e.at) : 0;
  return (
    <g className={to >= 0 ? 'runners' : 'runners panic'} style={{ ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px` }}>
      {Array.from({ length: Math.min(e.n, 9) }, (_, k) => (
        <Resident key={k} x={cx(e.at) - 16 + (k % 5) * 8} y={cy(e.at) + 8 + Math.floor(k / 5) * 8} lx={0} ly={-1} pose="run" />
      ))}
    </g>
  );
}

/** What travels from the cell that fired to the cell it hits. */
const TRAVEL: Record<HitKind, string> = { fire: '🔥', blast: '💥', water: '💧', herd: '🦓', wind: '🌪️', strike: '⚡', shake: '〰', hose: '💦', crowd: '🏃' };
/** What falls from the sky on the first step. */
const SKY: Record<Act, string> = { bolt: '⚡', meteor: '☄️', spark: '🔥', tornado: '🌪️', flood: '🌊', quake: '' };
/** What appears where a hit lands. */
const LAND: Record<HitKind, string> = { fire: '🔥', blast: '💥', water: '💦', herd: '💨', wind: '💨', strike: '💥', shake: '', hose: '💦', crowd: '🎪' };

function Fly({ e, act }: { e: CascadeEvent; act: Act | null }) {
  if (e.type === 'flee' || e.type === 'shift' || e.type === 'bow') return null;
  if (e.hit === 'hose' && e.from >= 0) {
    return (
      <text x={cx(e.from)} y={cy(e.from)} className="fly hose" textAnchor="middle" dominantBaseline="central" style={{ ['--dx' as string]: `${cx(e.at) - cx(e.from)}px`, ['--dy' as string]: `${cy(e.at) - cy(e.from)}px` }}>
        🚒
      </text>
    );
  }
  if (e.from < 0) {
    // from the sky: the act itself (the tornado's last cell is the cow)
    const glyph = act === 'tornado' && e.hit === 'strike' ? '🐄' : act ? SKY[act] : '';
    if (!glyph) return null;
    return (
      <text x={cx(e.at)} y={cy(e.at)} className={`sky ${act === 'flood' ? 'wave' : ''}`} textAnchor="middle" dominantBaseline="central">
        {glyph}
      </text>
    );
  }
  const dx = cx(e.at) - cx(e.from);
  const dy = cy(e.at) - cy(e.from);
  return (
    <text
      x={cx(e.from)}
      y={cy(e.from)}
      className={`fly ${e.hit}`}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px` }}
    >
      {TRAVEL[e.hit]}
    </text>
  );
}

/** A building that fired: it jolts; if destroyed, it sinks into its ruin. */
function Fall({ e }: { e: CascadeEvent }) {
  if (!e.b) return null;
  const x = PAD + xOf(e.at) * S + (S - 50) / 2;
  const y = PAD + yOf(e.at) * S + 6;
  return (
    <g className={e.ruin ? 'fall' : 'jolt'}>
      <KindIcon kind={e.b} size={50} x={x} y={y} />
    </g>
  );
}

function Impact({ e }: { e: CascadeEvent }) {
  if (e.type === 'pass' || e.type === 'flee' || e.type === 'fizzle') return null;
  const glyph =
    e.type === 'fill' ? '💦' : e.type === 'shift' ? '' : e.type === 'bow' ? '🙏' : e.type === 'douse' ? '🧯' : e.b === 'church' || e.b === 'belfry' ? '🙏' : e.b === 'bank' || e.b === 'pawnshop' ? '🪙' : e.b === 'tv' ? '📡' : e.b === 'monument' ? '🗿' : LAND[e.hit];
  if (!glyph) return null;
  return (
    <text x={cx(e.at)} y={cy(e.at) - 4} className={`land ${e.hit} ${e.type}`} textAnchor="middle" dominantBaseline="central">
      {glyph}
    </text>
  );
}

export const BoardView = memo(function BoardView(p: BoardProps) {
  const { board } = p;
  const chainCells = p.chain ? new Set(p.chain.flatMap((e) => (e.to !== undefined && e.to >= 0 ? [e.at, e.to] : [e.at]))) : null;
  return (
    <svg className={`board ${p.dim ? 'dim' : ''}`} width={BOARD_PX} height={BOARD_PX} onPointerLeave={p.onLeave}>
      <defs>
        <marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
        </marker>
      </defs>
      {board.cells.map((c, i) => {
        const x = PAD + xOf(i) * S;
        const y = PAD + yOf(i) * S;
        const inChain = chainCells?.has(i);
        const holy = p.marks?.holy.includes(i);
        return (
          <g
            key={i}
            className={`cell ${p.selected === i ? 'sel' : ''} ${p.pulse?.includes(i) ? 'pulse' : ''} ${chainCells && !inChain ? 'faded' : ''}`}
            onPointerEnter={() => p.onEnter?.(i)}
            onClick={(ev) => p.onCell?.(i, (ev.nativeEvent as PointerEvent).pointerType || 'mouse')}
          >
            <rect x={x + 2} y={y + 2} width={S - 4} height={S - 4} rx={8} className={`plot ${c.b ? 'built' : ''} ${isSpecial(c.b) ? 'gold' : ''} ${p.marks && yOf(i) === p.marks.bannedRow ? 'banned' : ''}`} />
            {c.ruin && <RuinShape ruin={c.ruin} x={x} y={y} s={S} />}
            {c.b && <KindIcon kind={c.b} size={50} x={x + (S - 50) / 2} y={y + 6} />}
            {c.mine && (c.b || c.was) && (
              <text x={x + 8} y={y + 20} className="mine">
                🔨
              </text>
            )}
            {holy && (
              <g className="holycow">
                <text x={x + S - 20} y={y + 26} textAnchor="middle">
                  🐄
                </text>
                {(p.marks?.cowFlights ?? 0) >= 5 && (
                  <text x={x + S - 20} y={y + 12} textAnchor="middle" className="helmet">
                    ⛑
                  </text>
                )}
              </g>
            )}
            {c.b === 'monument' && (
              <text x={x + S - 8} y={y + 20} textAnchor="end" className="charge">
                ×1,5
              </text>
            )}
            {(c.b === 'church' || holy) && board.people[i]! > 0 && (
              <text x={x + S - 6} y={y + S - 22} textAnchor="end" className="charge">
                🙏{board.people[i]}
              </text>
            )}
            <People i={i} n={board.people[i]!} look={p.look ?? null} pose={p.pose ?? 'idle'} pray={c.b === 'church' || !!holy} />
            {p.marks?.mayorAt === i && c.b && (
              <text x={x + 10} y={y + S - 26} className="mayor">
                🎩✂️
              </text>
            )}
            {p.best === i && <rect x={x + 3} y={y + 3} width={S - 6} height={S - 6} rx={9} className="bestcell" />}
          </g>
        );
      })}

      {/* placement preview: reach, links out / in, crowd paths */}
      {p.link && (
        <g className="links" pointerEvents="none">
          {p.link.reach.map((i) => (
            <rect key={`r${i}`} x={PAD + xOf(i) * S + 4} y={PAD + yOf(i) * S + 4} width={S - 8} height={S - 8} rx={8} className="reach" />
          ))}
          <g opacity={0.55}>
            <KindIcon kind={p.link.kind} size={50} x={PAD + xOf(p.link.at) * S + (S - 50) / 2} y={PAD + yOf(p.link.at) * S + 6} />
          </g>
          {p.link.out.map((i) => (
            <Arrow key={`o${i}`} from={p.link!.at} to={i} cls="lk out" />
          ))}
          {p.link.in.map((i) => (
            <Arrow key={`i${i}`} from={i} to={p.link!.at} cls="lk in" />
          ))}
          {p.link.crowd.map((i) => (
            <Arrow key={`c${i}`} from={i} to={p.link!.at} cls="lk crowdl" />
          ))}
        </g>
      )}

      {/* strike preview: footprint, the first steps exactly, then "…?" */}
      {p.strike && (
        <g className="spv" pointerEvents="none">
          {p.strike.footprint.map((i) => (
            <rect key={`f${i}`} x={PAD + xOf(i) * S + 3} y={PAD + yOf(i) * S + 3} width={S - 6} height={S - 6} rx={9} className="foot" style={{ stroke: p.strike!.color }} />
          ))}
          {p.strike.events
            .filter((e) => e.from >= 0 && e.type !== 'flee')
            .map((e) => (
              <Arrow key={`a${e.id}`} from={e.from} to={e.at} cls="pvline" />
            ))}
          {p.strike.events
            .filter((e) => e.type === 'flee' && (e.to ?? -1) >= 0)
            .map((e) => (
              <Arrow key={`p${e.id}`} from={e.at} to={e.to!} cls="lk crowdl" />
            ))}
          {p.strike.events
            .filter((e) => e.type === 'react')
            .map((e) => (
              <circle key={`h${e.id}`} cx={cx(e.at)} cy={cy(e.at)} r={S * 0.42} className="pvhit" style={{ stroke: HIT_COLOR[e.hit] }} />
            ))}
          {p.strike.frontier.map((i) => (
            <text key={`q${i}`} x={cx(i) + 22} y={cy(i) - 20} className="more">
              …?
            </text>
          ))}
        </g>
      )}

      {/* "NOT HERE": residents hold signs over the best cells and glance at the cursor */}
      {p.signs && p.signs.length > 0 && (
        <g className="signs" pointerEvents="none">
          {p.signs.map((i) => (
            <g key={`s${i}`} className="sign">
              <line x1={cx(i)} y1={cy(i) - 20} x2={cx(i)} y2={cy(i) - 4} className="pole" />
              <rect x={cx(i) - 30} y={cy(i) - 38} width={60} height={18} rx={3} className="plate" />
              <text x={cx(i)} y={cy(i) - 25} textAnchor="middle" className="signtxt">
                {p.signText ?? 'НЕ СЮДА'}
              </text>
            </g>
          ))}
        </g>
      )}

      {/* the chain that led to a number */}
      {p.chain && (
        <g pointerEvents="none">
          {p.chain
            .filter((e) => e.from >= 0 && e.type !== 'flee')
            .map((e) => (
              <Arrow key={`ch${e.id}`} from={e.from} to={e.at} cls="chainline" />
            ))}
          {p.chain
            .filter((e) => e.type === 'flee' && (e.to ?? -1) >= 0)
            .map((e) => (
              <Arrow key={`cf${e.id}`} from={e.at} to={e.to!} cls="lk crowdl" />
            ))}
        </g>
      )}

      {/* the current cascade step: things fly from the cell that fired, land, and buildings fall into ruins */}
      <g key={p.stepKey} pointerEvents="none" className="stepfx" style={{ ['--st' as string]: `${p.stepMs ?? 300}ms` }}>
        {p.stepEvents.map((e) => (
          <Fly key={`f${e.id}`} e={e} act={p.act ?? null} />
        ))}
        {p.stepEvents
          .filter((e) => e.type === 'react' && e.b)
          .map((e) => (
            <Fall key={`c${e.id}`} e={e} />
          ))}
        {p.stepEvents.map((e) => (
          <Impact key={`i${e.id}`} e={e} />
        ))}
        {p.stepEvents.map((e) => (
          <Runners key={`r${e.id}`} e={e} />
        ))}
        {p.stepEvents.map((e) => (
          <Pop key={`p${e.id}`} e={e} />
        ))}
      </g>
    </svg>
  );
});

export { cx as cellX, cy as cellY };
