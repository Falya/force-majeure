/**
 * Pictograms. Emoji for most things; hand-drawn SVG where emoji would mislead or may be missing:
 * the temple (fictional, no real religious symbols — TZ §5), the windmill and the earthquake.
 * Every glyph is an <svg>, so it works both in HTML panels and nested inside the board SVG.
 */
import type { Act, Kind, Ruin } from '@fm/sim';

export const KIND_EMOJI: Record<Kind, string> = {
  grove: '🌲',
  gas: '⛽',
  fireworks: '🎆',
  tower: '🚰',
  church: '🔔',
  tv: '📺',
  zoo: '🦓',
  food: '🍔',
  bank: '🏦',
  windmill: '🌀',
  house: '🏠',
  office: '🏢',
  monument: '🗿',
  firehouse: '🚒',
  museum: '🏛️',
  telecom: '📡',
  barn: '🛖',
  belfry: '🛎️',
  pawnshop: '💍',
  newsroom: '📰',
  circus: '🎪',
};
export const ACT_EMOJI: Record<Act, string> = { bolt: '⚡', flood: '🌊', meteor: '☄️', tornado: '🌪️', spark: '🔥', quake: '〰' };

function Temple() {
  return (
    <g>
      <path d="M8 46 V24 L32 8 L56 24 V46 Z" fill="#d9cdb8" stroke="#6b5d48" strokeWidth="3" strokeLinejoin="round" />
      <rect x="25" y="30" width="14" height="16" rx="7" fill="#6b5d48" />
      <path d="M26 20 a6 6 0 0 1 12 0 v4 h-12 z" fill="#e2b13c" stroke="#8a6a1c" strokeWidth="1.5" />
      <circle cx="32" cy="26" r="2" fill="#8a6a1c" />
    </g>
  );
}

function Windmill() {
  return (
    <g>
      <path d="M24 58 L28 30 H36 L40 58 Z" fill="#c9b89a" stroke="#6b5d48" strokeWidth="2.5" />
      <path d="M26 30 L32 24 L38 30 Z" fill="#8a6a3a" />
      <g transform="translate(32 26) rotate(45)" fill="#efe9dc" stroke="#6b5d48" strokeWidth="2">
        {[0, 90, 180, 270].map((a) => (
          <rect key={a} transform={`rotate(${a})`} x="2" y="-5" width="21" height="10" rx="1.5" />
        ))}
        <circle r="4" fill="#6b5d48" />
      </g>
    </g>
  );
}

function Quake() {
  return (
    <g fill="none" stroke="#c7905a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 22 L18 14 L28 26 L38 14 L48 26 L58 18" />
      <path d="M6 42 L18 34 L28 46 L38 34 L48 46 L58 38" opacity="0.6" />
    </g>
  );
}

export function KindIcon({ kind, size = 36, x, y }: { kind: Kind; size?: number; x?: number; y?: number }) {
  const custom = kind === 'church' ? <Temple /> : kind === 'windmill' ? <Windmill /> : null;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" x={x} y={y} className="glyph" aria-label={kind}>
      {custom ?? (
        <text x="32" y="34" fontSize="46" textAnchor="middle" dominantBaseline="central">
          {KIND_EMOJI[kind]}
        </text>
      )}
    </svg>
  );
}

export function ActIcon({ act, size = 36, x, y }: { act: Act; size?: number; x?: number; y?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" x={x} y={y} className="glyph" aria-label={act}>
      {act === 'quake' ? (
        <Quake />
      ) : (
        <text x="32" y="34" fontSize="46" textAnchor="middle" dominantBaseline="central">
          {ACT_EMOJI[act]}
        </text>
      )}
    </svg>
  );
}

/** Ruins drawn as plain shapes (gray prototype). */
export function RuinShape({ ruin, x, y, s }: { ruin: Ruin; x: number; y: number; s: number }) {
  const cx = x + s / 2;
  const cy = y + s / 2;
  switch (ruin) {
    case 'ash':
      return (
        <g>
          <rect x={x + 6} y={y + 6} width={s - 12} height={s - 12} rx={6} fill="#2b2a2a" />
          {[0.3, 0.55, 0.75].map((f, i) => (
            <circle key={i} cx={x + s * f} cy={y + s * (0.35 + i * 0.15)} r={3} fill="#555" />
          ))}
        </g>
      );
    case 'crater':
      return <ellipse cx={cx} cy={cy} rx={s * 0.32} ry={s * 0.24} fill="#1c1b1d" stroke="#4a4642" strokeWidth={4} />;
    case 'pond':
      return <ellipse cx={cx} cy={cy} rx={s * 0.32} ry={s * 0.24} fill="#3a78b8" stroke="#4a4642" strokeWidth={4} />;
    case 'rubble':
      return (
        <g fill="#6d5c4b">
          <rect x={cx - 18} y={cy + 2} width={14} height={9} rx={2} />
          <rect x={cx - 2} y={cy + 4} width={16} height={8} rx={2} />
          <rect x={cx - 9} y={cy - 7} width={12} height={9} rx={2} />
        </g>
      );
  }
}
