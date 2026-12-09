/**
 * Background music score: a small-town waltz arranged for accordion, pizzicato strings, tuba
 * and marimba (FluidR3_GM samples, see docs/music-credits.md), plus a darker boss variant.
 * Everything here is data + a pure arranger; audio.ts schedules the notes.
 */

export type Instrument = 'accordion' | 'tuba' | 'pizz' | 'marimba' | 'glock' | 'tremolo' | 'timpani';
export type Mood = 'calm' | 'cascade' | 'boss';

export interface NoteEvent {
  inst: Instrument;
  /** MIDI note number */
  midi: number;
  /** start, in beats from the bar start */
  beat: number;
  /** length in beats; 0 = let the sample ring out (percussive) */
  len: number;
  /** 0..1 */
  vel: number;
}

export interface Track {
  bpm: number;
  beatsPerBar: number;
  bars: number;
  /** events of bar `i` (0-based) */
  bar(i: number): NoteEvent[];
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C#5" / "Bb4" / "E5" -> MIDI number. */
export function midiOf(n: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  if (!m) throw new Error(`bad note ${n}`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return PC[m[1]!]! + acc + 12 * (Number(m[3]) + 1);
}

/** "E5:2 G5:1" -> melody notes (r = rest). */
function phrase(src: string): { midi: number; beat: number; len: number }[] {
  const out: { midi: number; beat: number; len: number }[] = [];
  let beat = 0;
  for (const tok of src.trim().split(/\s+/)) {
    const [n, d] = tok.split(':');
    const len = Number(d);
    if (n !== 'r') out.push({ midi: midiOf(n!), beat, len });
    beat += len;
  }
  return out;
}

/** Chord symbol -> root pitch class + intervals. */
function chord(sym: string): { root: number; tones: number[] } {
  const m = /^([A-G])([#b]?)(.*)$/.exec(sym)!;
  const root = (PC[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const q = m[3];
  const tones =
    q === 'm' ? [0, 3, 7] : q === '7' ? [0, 4, 7, 10] : q === 'm7' ? [0, 3, 7, 10] : q === 'dim' ? [0, 3, 6, 9] : [0, 4, 7];
  return { root, tones };
}

/** Chord tones (3 of them) voiced inside [lo, lo+12). */
function voicing(sym: string, lo: number): number[] {
  const { root, tones } = chord(sym);
  const pick = tones.length > 3 ? [tones[1]!, tones[2]!, tones[3]!] : tones; // 7th chords: drop the root
  return pick.map((t) => {
    const pc = (root + t) % 12;
    let n = lo - (lo % 12) + pc;
    if (n < lo) n += 12;
    return n;
  });
}

/** Bass note for a chord, octave 2 (C2 = 36) or a fifth above. */
function bass(sym: string, fifth = false): number {
  const r = chord(sym).root;
  const n = 36 + r - (r > 7 ? 12 : 0); // keep it between G#1 and G2
  return fifth ? n + 7 : n;
}

// ---------------- the town waltz (C major, 32 bars: A A' B A'') ----------------
const WALTZ_CHORDS = [
  'C', 'Am', 'F', 'G7', 'C', 'Am', 'Dm', 'G7',
  'C', 'Am', 'F', 'Fm', 'C', 'A7', 'G7', 'C',
  'F', 'F#dim', 'C', 'A7', 'Dm', 'Fm', 'C', 'G7',
  'C', 'Am', 'F', 'Fm', 'C', 'A7', 'Dm', 'G7',
];
const WALTZ_TUNE = [
  'E5:2 G5:1', 'E5:2 C5:1', 'D5:1 C5:1 A4:1', 'B4:2 G4:1',
  'E5:2 G5:1', 'A5:2 G5:1', 'F5:1 E5:1 D5:1', 'D5:2 r:1',
  'E5:2 G5:1', 'E5:2 C5:1', 'A5:1 G5:1 F5:1', 'Ab5:2 F5:1',
  'E5:1 G5:1 C6:1', 'G5:2 C#5:1', 'D5:1 F5:1 B4:1', 'C5:2 r:1',
  'A4:2 C5:1', 'Eb5:2 C5:1', 'E5:1 D5:1 C5:1', 'C#5:2 A4:1',
  'D5:2 F5:1', 'Ab5:2 F5:1', 'G5:1 E5:1 C5:1', 'B4:1 D5:1 F5:1',
  'E5:0.5 F5:0.5 G5:1 E5:1', 'A5:1 G5:1 E5:1', 'F5:1 A5:1 C6:1', 'Ab5:1 G5:1 F5:1',
  'E5:2 G5:1', 'C#5:1 E5:1 A5:1', 'F5:1 E5:1 D5:1', 'B4:2 D5:1',
].map(phrase);

function waltzBar(i: number, intense: boolean): NoteEvent[] {
  const k = i % 32;
  const sym = WALTZ_CHORDS[k]!;
  const ev: NoteEvent[] = [];
  const section = Math.floor(k / 8); // 0 A, 1 A', 2 B, 3 A''
  // melody: accordion; in B the accordion drops an octave and gets softer, like a sigh
  for (const n of WALTZ_TUNE[k]!) {
    const midi = section === 2 && !intense ? n.midi - 12 : n.midi;
    ev.push({ inst: 'accordion', midi, beat: n.beat, len: n.len * 0.92, vel: n.beat === 0 ? 0.62 : 0.5 });
    if (intense && n.beat === 0) ev.push({ inst: 'glock', midi: n.midi + 12, beat: 0, len: 0, vel: 0.28 });
  }
  // oom: tuba on beat 1, walking up on cadences
  const cadence = k % 8 === 7;
  ev.push({ inst: 'tuba', midi: bass(sym, k % 2 === 1 && !cadence), beat: 0, len: 0.9, vel: 0.75 });
  if (cadence) {
    ev.push({ inst: 'tuba', midi: bass(sym) + 4, beat: 1, len: 0.8, vel: 0.55 });
    ev.push({ inst: 'tuba', midi: bass(sym) + 7, beat: 2, len: 0.8, vel: 0.6 });
  } else if (intense) {
    ev.push({ inst: 'tuba', midi: bass(sym, true), beat: 2, len: 0.7, vel: 0.5 });
  }
  // pah-pah: pizzicato chord on beats 2 and 3
  const ch = voicing(sym, 55);
  for (const b of [1, 2]) for (const m of ch) ev.push({ inst: 'pizz', midi: m, beat: b, len: 0, vel: b === 1 ? 0.42 : 0.34 });
  // marimba: a rolling arpeggio — always in the cascade, only in A'' when calm
  if (intense || section === 3) {
    const arp = voicing(sym, 60);
    const notes = intense ? [arp[0]!, arp[1]!, arp[2]!, arp[1]!, arp[2]!, arp[0]! + 12] : [arp[0]!, arp[1]!, arp[2]!];
    const step = intense ? 0.5 : 1;
    notes.forEach((m, j) => ev.push({ inst: 'marimba', midi: m, beat: j * step, len: 0, vel: intense ? 0.4 : 0.3 }));
  }
  return ev;
}

export const CALM: Track = { bpm: 112, beatsPerBar: 3, bars: 32, bar: (i) => waltzBar(i, false) };
/** Same theme and harmony, faster, with marimba runs and glockenspiel on top. */
export const CASCADE: Track = { bpm: 140, beatsPerBar: 3, bars: 32, bar: (i) => waltzBar(i, true) };

// ---------------- boss: the same town, things going wrong (A minor, 16 bars) ----------------
const BOSS_CHORDS = ['Am', 'Am', 'F', 'E', 'Am', 'Dm', 'Bb', 'E7', 'Am', 'Am', 'F', 'E', 'Dm', 'Bb', 'E', 'E'];
const BOSS_TUNE = [
  'A4:2 C5:1', 'B4:1 A4:1 G#4:1', 'A4:2 F4:1', 'E4:2 r:1',
  'C5:2 E5:1', 'F5:2 D5:1', 'D5:1 Bb4:1 F4:1', 'G#4:2 B4:1',
  'A4:2 C5:1', 'E5:1 D5:1 C5:1', 'C5:2 A4:1', 'B4:1 G#4:1 E4:1',
  'D5:2 F5:1', 'F5:1 D5:1 Bb4:1', 'G#4:1 B4:1 D5:1', 'E5:2 r:1',
].map(phrase);

function bossBar(i: number): NoteEvent[] {
  const k = i % 16;
  const sym = BOSS_CHORDS[k]!;
  const ev: NoteEvent[] = [];
  // sustained tremolo strings under everything
  for (const m of voicing(sym, 52)) ev.push({ inst: 'tremolo', midi: m, beat: 0, len: 2.9, vel: 0.32 });
  // timpani: root on 1; a pounding run into the loop
  const r = chord(sym).root;
  const timp = 33 + ((r - 9 + 12) % 12); // A1 upwards
  ev.push({ inst: 'timpani', midi: timp, beat: 0, len: 0, vel: 0.8 });
  if (k === 15) [1, 1.5, 2, 2.5].forEach((b, j) => ev.push({ inst: 'timpani', midi: timp, beat: b, len: 0, vel: 0.45 + j * 0.1 }));
  // tuba on 1, pizzicato eighths ticking like a clock
  ev.push({ inst: 'tuba', midi: bass(sym), beat: 0, len: 1.6, vel: 0.65 });
  const tick = voicing(sym, 57)[0]!;
  [1, 1.5, 2, 2.5].forEach((b) => ev.push({ inst: 'pizz', midi: tick, beat: b, len: 0, vel: 0.3 }));
  // the accordion keeps the tune, now in minor, from bar 5 on (first 4 bars: strings alone)
  if (i % 32 >= 4) for (const n of BOSS_TUNE[k]!) ev.push({ inst: 'accordion', midi: n.midi, beat: n.beat, len: n.len * 0.9, vel: 0.5 });
  return ev;
}

export const BOSS: Track = { bpm: 100, beatsPerBar: 3, bars: 32, bar: bossBar };

export const TRACKS: Record<Mood, Track> = { calm: CALM, cascade: CASCADE, boss: BOSS };

/** Short sting for a big combo: glockenspiel + marimba up the tonic chord (≤ 1.5 s). */
export function accentNotes(mood: Mood): NoteEvent[] {
  const tonic = mood === 'boss' ? [81, 84, 88, 93] : [84, 88, 91, 96]; // A6 C7 E7 A7 / C7 E7 G7 C8
  const ev: NoteEvent[] = [];
  tonic.forEach((m, j) => {
    ev.push({ inst: 'glock', midi: m - 12, beat: j * 0.25, len: 0, vel: 0.5 });
    ev.push({ inst: 'marimba', midi: m - 24, beat: j * 0.25, len: 0, vel: 0.45 });
  });
  for (const m of voicing(mood === 'boss' ? 'Am' : 'C', 60)) ev.push({ inst: 'pizz', midi: m, beat: 1, len: 0, vel: 0.5 });
  return ev;
}
