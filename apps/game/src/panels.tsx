/** Side panels: act cards, council placards with wordless rule diagrams, the cascade journal. */
import { ACT_NAME, KIND_NAME, t, type Lang } from '@fm/content';
import type { Act, Cascade, CascadeEvent, Kind } from '@fm/sim';
import { ActIcon, KindIcon } from './icons';

const C = 11;
/** A 5×5 diagram of what the building does when it fires. Center = the building. */
export function RuleDiagram({ kind }: { kind: Kind }) {
  const cells: { x: number; y: number; cls: string }[] = [];
  const mark = (x: number, y: number, cls: string) => cells.push({ x: x + 2, y: y + 2, cls });
  let glyph: string | null = null;
  switch (kind) {
    case 'grove':
      for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) mark(x, y, 'fire');
      break;
    case 'gas':
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y) mark(x, y, 'blast');
      break;
    case 'fireworks':
      for (const [x, y] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) for (const k of [1, 2]) mark(x * k, y * k, 'blast');
      break;
    case 'tower':
      for (let x = -2; x <= 2; x++) if (x) mark(x, 0, 'water');
      break;
    case 'zoo':
      for (const x of [1, 2]) mark(x, 0, 'herd');
      glyph = '→';
      break;
    case 'windmill':
      mark(-1, 0, 'herd');
      mark(0, 1, 'herd');
      mark(0, 2, 'herd');
      glyph = '↴';
      break;
    case 'church':
      glyph = '+👤×';
      break;
    case 'food':
      glyph = '+👤';
      break;
    case 'bank':
      glyph = '×2';
      break;
    case 'tv':
      glyph = '🔁';
      break;
    case 'house':
      glyph = '👤👤👤';
      break;
  }
  return (
    <svg width={5 * C + 2} height={5 * C + 2} className="rule">
      {Array.from({ length: 25 }, (_, k) => (
        <rect key={k} x={1 + (k % 5) * C} y={1 + Math.floor(k / 5) * C} width={C - 1} height={C - 1} className="rc" />
      ))}
      {cells.map((c, k) => (
        <rect key={`m${k}`} x={1 + c.x * C} y={1 + c.y * C} width={C - 1} height={C - 1} className={`rc ${c.cls}`} />
      ))}
      <rect x={1 + 2 * C} y={1 + 2 * C} width={C - 1} height={C - 1} className="rc me" />
      {glyph && (
        <text x={(5 * C) / 2 + 1} y={kind === 'zoo' || kind === 'windmill' ? 13 : 5 * C - 6} textAnchor="middle" className="rg">
          {glyph}
        </text>
      )}
    </svg>
  );
}

export function Placards({ offers, sel, lang, onPick }: { offers: Kind[]; sel: number | null; lang: Lang; onPick: (i: number) => void }) {
  return (
    <div className="placards">
      {offers.map((k, i) => (
        <button key={`${k}${i}`} className={`placard ${sel === i ? 'on' : ''}`} onClick={() => onPick(i)}>
          <KindIcon kind={k} size={54} />
          <div className="pn">{KIND_NAME[k][lang]}</div>
          <RuleDiagram kind={k} />
          <div className="stick" />
        </button>
      ))}
    </div>
  );
}

export function Hand({ hand, sel, lang, disabled, onPick }: { hand: Act[]; sel: number | null; lang: Lang; disabled?: boolean; onPick?: (i: number) => void }) {
  return (
    <div className={`hand ${disabled ? 'off' : ''}`}>
      {hand.map((a, i) => (
        <button key={`${a}${i}`} className={`card ${sel === i ? 'on' : ''}`} disabled={disabled} onClick={() => onPick?.(i)}>
          <ActIcon act={a} size={52} />
          <div className="cn">{ACT_NAME[a][lang]}</div>
        </button>
      ))}
    </div>
  );
}

/** One journal row per cascade step: the buildings that fired, and what the step added. */
export function Journal({
  c,
  upto,
  lang,
  selRow,
  onRow,
  onScrub,
  mine,
}: {
  mine?: ReadonlySet<number>;
  c: Cascade;
  upto: number;
  lang: Lang;
  selRow: number | null;
  onRow: (t: number) => void;
  onScrub: (t: number) => void;
}) {
  const rows: { t: number; evs: CascadeEvent[] }[] = [];
  for (const e of c.events) {
    if (e.t > upto) break;
    const r = rows[rows.length - 1];
    if (r && r.t === e.t) r.evs.push(e);
    else rows.push({ t: e.t, evs: [e] });
  }
  return (
    <div className="journal">
      <div className="jcap">
        📜 {t('journal', lang)}
        <span className="scrub">
          <button onClick={() => onScrub(Math.max(0, upto - 1))} disabled={upto <= 0}>
            ◀
          </button>
          <input type="range" min={0} max={Math.max(0, c.steps - 1)} value={upto} onChange={(e) => onScrub(Number(e.target.value))} />
          <button onClick={() => onScrub(Math.min(c.steps - 1, upto + 1))} disabled={upto >= c.steps - 1}>
            ▶
          </button>
        </span>
      </div>
      <div className="jrows">
        {rows.map((r) => {
          const chips = r.evs.reduce((s, e) => s + e.chips, 0);
          const madd = r.evs.reduce((s, e) => s + e.multAdd, 0);
          const mx = r.evs.reduce((s, e) => s * e.multX, 1);
          const reacts = r.evs.filter((e) => (e.type === 'react' && e.b) || e.type === 'fill');
          const runs = r.evs.filter((e) => e.type === 'flee').reduce((s, e) => s + (e.n ?? 0), 0);
          return (
            <div key={r.t} className={`jrow ${selRow === r.t ? 'on' : ''}`} onClick={() => onRow(r.t)}>
              <span className="jt">{r.t + 1}</span>
              <span className="jicons">
                {r.t === 0 && <ActIcon act={c.act} size={22} />}
                {reacts.map((e) =>
                  e.b ? (
                    <span key={e.id} className={mine?.has(e.at) ? 'mine' : ''}>
                      <KindIcon kind={e.b} size={22} />
                    </span>
                  ) : (
                    <span key={e.id}>💧</span>
                  ),
                )}
                {runs > 0 && <span className="jrun">🏃{runs}</span>}
                {!reacts.length && !runs && r.t > 0 && <span className="jpass">· · ·</span>}
              </span>
              <span className="jsc">
                {chips ? <b className="chips">+{chips}</b> : null}
                {madd ? <b className="multv"> +{madd}×</b> : null}
                {mx !== 1 ? <b className="multv"> ×{mx}</b> : null}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Ancestors of the given events (following `cause`), the events themselves included. */
export function chainOf(c: Cascade, ids: number[]): CascadeEvent[] {
  const keep = new Set<number>();
  for (let id of ids) {
    while (id >= 0 && !keep.has(id)) {
      keep.add(id);
      id = c.events[id]!.cause;
    }
  }
  // a crowd multiplier comes from the residents who ran in before: show their runs too
  for (const e of c.events) {
    if (!keep.has(e.id) || e.type !== 'react' || (e.b !== 'church' && e.b !== 'food')) continue;
    for (const f of c.events) if (f.type === 'flee' && f.to === e.at && f.id < e.id) keep.add(f.id);
  }
  return c.events.filter((e) => keep.has(e.id));
}

/** The chain behind the total: every event that changed the multiplier, else every scoring event. */
export function totalChain(c: Cascade): CascadeEvent[] {
  const mult = c.events.filter((e) => e.multAdd !== 0 || e.multX !== 1).map((e) => e.id);
  const ids = mult.length ? mult : c.events.filter((e) => e.chips > 0).map((e) => e.id);
  return chainOf(c, ids);
}
