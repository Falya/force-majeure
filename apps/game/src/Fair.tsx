/**
 * The contractors' fair (iteration 2 §2.3): the council's free build, 3 buildings for sale, 2 decrees,
 * restock, a plot and a visible "Next". Pick an item, then a cell on the board.
 */
import { ACT_NAME, ACT_UP, BOSS_NAME, BOSS_RULE, KIND_NAME, KIND_RULE, t, type Lang } from '@fm/content';
import { canBurn, collection, isSpecial, plotPrice, rarityOf, rerollPrice, specialsOn, type Act, type Rules, type RunState } from '@fm/sim';
import { ActIcon, KindIcon } from './icons';
import { RuleDiagram } from './panels';
import type { ActBest } from './preview';

export type FairSel = { src: 'free' | 'buy'; i: number } | null;

const fmt = (n: number) => n.toLocaleString('ru-RU');

export function FairPanel({
  run,
  rules,
  lang,
  sel,
  burnSlot,
  delta,
  onSel,
  onDecree,
  onBurn,
  onReroll,
  onPlot,
  onLeave,
}: {
  run: RunState;
  rules: Rules;
  lang: Lang;
  sel: FairSel;
  burnSlot: number | null;
  delta: ActBest[] | null;
  onSel: (s: FairSel) => void;
  onDecree: (slot: number) => void;
  onBurn: (act: Act) => void;
  onReroll: () => void;
  onPlot: () => void;
  onLeave: () => void;
}) {
  const fair = run.fair!;
  const rr = rerollPrice(run, rules);
  const pp = plotPrice(run, rules);
  const selKind = sel ? (sel.src === 'free' ? fair.free[sel.i] : fair.shop[sel.i]?.kind) : undefined;
  const burnables = [...new Set(collection(run))].filter((a) => canBurn(run, rules, a));
  return (
    <div className="fairp">
      <div className="ftitle">
        🎪 {t('fair', lang)}
        <span className="plots">
          {t('plots', lang)} {specialsOn(run.board)}/{run.plots}
        </span>
      </div>
      {run.boss && (
        <div className="shield">
          📜 {t('ordinance', lang)} {run.round + 1}: <b>«{BOSS_NAME[run.boss][lang]}»</b> — {BOSS_RULE[run.boss][lang]}
        </div>
      )}
      {!fair.freeUsed && (
        <div className="frow">
          <div className="cap">🏛 {t('free', lang)}</div>
          <div className="items">
            {fair.free.map((k, i) => (
              <button key={`f${i}`} className={`item ${sel?.src === 'free' && sel.i === i ? 'on' : ''}`} onClick={() => onSel(sel?.src === 'free' && sel.i === i ? null : { src: 'free', i })}>
                <KindIcon kind={k} size={40} />
                <span className="iname">{KIND_NAME[k][lang]}</span>
                <span className="price free">$0</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="frow">
        <div className="cap">🛒 {t('forSale', lang)}</div>
        <div className="items">
          {fair.shop.map((it, i) => {
            const r = rarityOf(it.kind);
            const blocked = isSpecial(it.kind) && specialsOn(run.board) >= run.plots;
            return (
              <button
                key={`s${i}${it.kind}`}
                className={`item ${r} ${sel?.src === 'buy' && sel.i === i ? 'on' : ''}`}
                disabled={it.sold || it.price > run.money}
                onClick={() => onSel(sel?.src === 'buy' && sel.i === i ? null : { src: 'buy', i })}
              >
                <KindIcon kind={it.kind} size={40} />
                <span className="iname">{KIND_NAME[it.kind][lang]}</span>
                <span className={`price ${it.price === 0 ? 'free' : ''}`}>{it.sold ? '✓' : `$${it.price}`}</span>
                {blocked && !it.sold && <span className="needplot">🏗</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className="frow">
        <div className="cap">📜 {t('decrees', lang)}</div>
        <div className="items">
          {fair.decrees.map((d, i) => (
            <button key={`d${i}`} className={`item decree ${burnSlot === i ? 'on' : ''}`} disabled={d.sold || d.price > run.money || (d.type === 'burn' && !burnables.length)} onClick={() => onDecree(i)}>
              {d.type === 'burn' ? <span className="dico">🔥🃏</span> : <ActIcon act={d.act} size={36} />}
              <span className="iname">
                {d.type === 'upgrade' ? `${t('upgrade', lang)}: ${ACT_UP[d.act]![lang]}` : d.type === 'burn' ? t('burn', lang) : `${t('buyAct', lang)}: ${ACT_NAME[d.act][lang]}`}
              </span>
              <span className="price">{d.sold ? '✓' : `$${d.price}`}</span>
            </button>
          ))}
        </div>
        {burnSlot !== null && (
          <div className="burnpick">
            {burnables.map((a) => (
              <button key={a} onClick={() => onBurn(a)}>
                <ActIcon act={a} size={30} />
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="fbtns">
        <button disabled={run.money < rr} onClick={onReroll}>
          🔄 {t('reroll', lang)} ${rr}
        </button>
        <button disabled={pp === null || run.money < pp} onClick={onPlot}>
          🏗 {t('plot', lang)} {pp !== null ? `$${pp}` : '—'}
        </button>
        <button className="primary big" onClick={onLeave}>
          {t('next', lang)} ▶
        </button>
      </div>
      {selKind && (
        <div className="rulebox">
          <KindIcon kind={selKind} size={26} />
          <RuleDiagram kind={selKind} />
          <span>
            <b>{KIND_NAME[selKind][lang]}</b> — {KIND_RULE[selKind][lang]}
          </span>
        </div>
      )}
      {delta && (
        <div className="pvscore delta">
          {t('withThis', lang)}:
          {delta.map((d) => (
            <span key={d.act} className={`dl ${d.after > d.before ? 'up' : d.after < d.before ? 'down' : ''}`}>
              <ActIcon act={d.act} size={22} /> {fmt(d.before)} → <b>{fmt(d.after)}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
