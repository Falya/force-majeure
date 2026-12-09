/**
 * Channel 7 news (iteration 2 §4.1 gag 8) and the round postcard (§4.3): an anchor pictogram, a still of the main link,
 * a headline-equation `🐄 → 🔔 = ×27` and "Source: YOU built this (round 3)". The same picture is the postcard (PNG from SVG).
 */
import { useRef } from 'react';
import { COMBO_NAME, t, type Lang } from '@fm/content';
import { W, xOf, yOf, type Act, type Board, type ComboId, type Kind } from '@fm/sim';
import { ACT_EMOJI, KIND_EMOJI } from './icons';
import { fmtX } from './Board';

export interface NewsItem {
  round: number;
  seed: string;
  score: number;
  quota: number;
  act: Act;
  /** the headline equation: what set off the main link → the main link = ×mult */
  from: string;
  to: string;
  mult: number;
  combo: ComboId | null;
  /** the player's building named as the source */
  mine: { kind: Kind; round: number } | null;
  /** the board at the main link, and its cell */
  frame: Board;
  at: number;
}

export const glyphOf = (k: Kind | null | undefined): string => (k ? KIND_EMOJI[k] : '·');
export const actGlyph = (a: Act): string => ACT_EMOJI[a];
const fmt = (n: number) => n.toLocaleString('ru-RU');

/** The postcard picture: 420×260 SVG (also the news still). */
export function Postcard({ n, lang, id }: { n: NewsItem; lang: Lang; id?: string }) {
  const C = 26;
  const ox = 14;
  const oy = 52;
  return (
    <svg id={id} xmlns="http://www.w3.org/2000/svg" width={420} height={260} viewBox="0 0 420 260" className="postcard">
      <rect width={420} height={260} rx={10} fill="#ece2c8" />
      <rect x={6} y={6} width={408} height={248} rx={8} fill="none" stroke="#b8a67e" strokeWidth={3} strokeDasharray="8 5" />
      <text x={16} y={34} fontSize={20} fontWeight={800} fill="#2a2316" fontFamily="system-ui, sans-serif">
        📺 7 · {n.from} → {n.to} = ×{fmtX(Math.round(n.mult * 10) / 10)}
      </text>
      <g>
        <rect x={ox - 3} y={oy - 3} width={W * C + 6} height={W * C + 6} rx={6} fill="#2a2a31" />
        {n.frame.cells.map((c, i) => (
          <g key={i}>
            <rect x={ox + xOf(i) * C + 1} y={oy + yOf(i) * C + 1} width={C - 2} height={C - 2} rx={3} fill={i === n.at ? '#c98b2b' : c.b ? '#3d3d47' : '#34343c'} />
            {c.b && (
              <text x={ox + xOf(i) * C + C / 2} y={oy + yOf(i) * C + C / 2 + 1} fontSize={16} textAnchor="middle" dominantBaseline="central">
                {KIND_EMOJI[c.b]}
              </text>
            )}
          </g>
        ))}
      </g>
      <g fontFamily="system-ui, sans-serif" fill="#2a2316">
        <text x={210} y={80} fontSize={15} fontWeight={700}>
          {t('roundDone', lang)} {n.round + 1}
        </text>
        <text x={210} y={112} fontSize={30} fontWeight={900}>
          {fmt(n.score)}
        </text>
        <text x={210} y={134} fontSize={14}>
          🙏 / {fmt(n.quota)}
        </text>
        {n.combo && (
          <text x={210} y={164} fontSize={16} fontWeight={800} fill="#8a3a1c">
            «{COMBO_NAME[n.combo][lang]}»
          </text>
        )}
        {n.mine && (
          <>
            <text x={210} y={192} fontSize={13} fontWeight={700}>
              {t('source', lang)}
            </text>
            <text x={210} y={212} fontSize={14} fontWeight={700}>
              🔨 {glyphOf(n.mine.kind)} ({t('round1', lang)} {n.mine.round + 1})
            </text>
          </>
        )}
        <text x={210} y={240} fontSize={11} opacity={0.7}>
          FORCE MAJEURE · seed {n.seed}
        </text>
      </g>
    </svg>
  );
}

/** Save an SVG element as PNG (2×). */
export function savePng(svg: SVGSVGElement, name: string): void {
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = svg.width.baseVal.value * 2;
    c.height = svg.height.baseVal.value * 2;
    const g = c.getContext('2d');
    if (!g) return;
    g.scale(2, 2);
    g.drawImage(img, 0, 0);
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
}

/** The news overlay over the board (3 s, click to close). */
export function News({ n, lang, onClose, onSave }: { n: NewsItem; lang: Lang; onClose: () => void; onSave: (svg: SVGSVGElement) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div className="news" onClick={onClose}>
      <div className="anchor">
        <span className="tv">📺</span>
        <span className="anchorman">🧑‍💼</span>
        <span className="ch">7</span>
      </div>
      <div ref={ref}>
        <Postcard n={n} lang={lang} />
      </div>
      <button
        className="cam"
        onClick={(e) => {
          e.stopPropagation();
          const svg = ref.current?.querySelector('svg');
          if (svg) onSave(svg);
        }}
      >
        📷
      </button>
    </div>
  );
}
