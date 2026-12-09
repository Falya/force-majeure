/**
 * The 7×7 town (SVG). Draws buildings, ruins and residents, plus three overlays:
 *  - the current cascade step: popup numbers, a short line "from whom it came", running residents;
 *  - the preview (strike: footprint + first steps exactly + "…?"; build: links to neighbours);
 *  - a highlighted chain (journal / total click).
 * Hover and click/tap show the same preview; nothing is hover-only (TZ §1).
 */
import { memo } from 'react';
import { W, xOf, yOf, type Act, type Board as BoardT, type CascadeEvent, type HitKind, type Kind } from '@fm/sim';
import { KindIcon, RuinShape } from './icons';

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

export interface BoardProps {
  board: BoardT;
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

function People({ i, n }: { i: number; n: number }) {
  if (n <= 0) return null;
  const x0 = PAD + xOf(i) * S;
  const y0 = PAD + yOf(i) * S;
  const shown = Math.min(n, 9);
  return (
    <g className="people">
      {Array.from({ length: shown }, (_, k) => (
        <circle key={k} cx={x0 + 12 + (k % 9) * 7.5} cy={y0 + S - 9} r={3.2} className="dot" />
      ))}
      {n > 9 && (
        <text x={x0 + S - 6} y={y0 + 16} textAnchor="end" className="crowd">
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
  const parts: string[] = [];
  if (e.chips) parts.push(`+${e.chips}`);
  if (e.multAdd) parts.push(`+${e.multAdd}×`);
  if (e.multX !== 1) parts.push(`×${e.multX}`);
  if (!parts.length) return null;
  const mult = e.multAdd !== 0 || e.multX !== 1;
  return (
    <text x={cx(e.at)} y={cy(e.at) - 18} textAnchor="middle" className={`pop ${mult ? 'mult' : ''}`}>
      {parts.join(' ')}
    </text>
  );
}

function Runners({ e }: { e: CascadeEvent }) {
  if (e.type !== 'flee' || !e.n) return null;
  const to = e.to ?? -1;
  const dx = to >= 0 ? cx(to) - cx(e.at) : 0;
  const dy = to >= 0 ? cy(to) - cy(e.at) : 0;
  return (
    <g className={to >= 0 ? 'runners' : 'runners panic'} style={{ ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px` }}>
      {Array.from({ length: Math.min(e.n, 9) }, (_, k) => (
        <circle key={k} cx={cx(e.at) - 12 + (k % 5) * 6} cy={cy(e.at) + 8 + Math.floor(k / 5) * 6} r={3.4} className="dot run" />
      ))}
    </g>
  );
}

/** What travels from the cell that fired to the cell it hits. */
const TRAVEL: Record<HitKind, string> = { fire: '🔥', blast: '💥', water: '💧', herd: '🦓', wind: '🌪️', strike: '⚡', shake: '〰' };
/** What falls from the sky on the first step. */
const SKY: Record<Act, string> = { bolt: '⚡', meteor: '☄️', spark: '🔥', tornado: '🌪️', flood: '🌊', quake: '' };
/** What appears where a hit lands. */
const LAND: Record<HitKind, string> = { fire: '🔥', blast: '💥', water: '💦', herd: '💨', wind: '💨', strike: '💥', shake: '' };

function Fly({ e, act }: { e: CascadeEvent; act: Act | null }) {
  if (e.type === 'flee' || e.type === 'shift') return null;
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
  const glyph = e.type === 'fill' ? '💦' : e.type === 'shift' ? '' : e.b === 'church' ? '🙏' : e.b === 'bank' ? '🪙' : e.b === 'tv' ? '📡' : LAND[e.hit];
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
        return (
          <g
            key={i}
            className={`cell ${p.selected === i ? 'sel' : ''} ${p.pulse?.includes(i) ? 'pulse' : ''} ${chainCells && !inChain ? 'faded' : ''}`}
            onPointerEnter={() => p.onEnter?.(i)}
            onClick={(ev) => p.onCell?.(i, (ev.nativeEvent as PointerEvent).pointerType || 'mouse')}
          >
            <rect x={x + 2} y={y + 2} width={S - 4} height={S - 4} rx={8} className={`plot ${c.b ? 'built' : ''}`} />
            {c.ruin && <RuinShape ruin={c.ruin} x={x} y={y} s={S} />}
            {c.b && <KindIcon kind={c.b} size={50} x={x + (S - 50) / 2} y={y + 6} />}
            {c.mine && (c.b || c.was) && (
              <text x={x + 8} y={y + 20} className="mine">
                🔨
              </text>
            )}
            <People i={i} n={board.people[i]!} />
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
