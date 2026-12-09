/**
 * Sound: cascade and scoring sounds + a generated background waltz (author request 2026-12-09).
 * Pure WebAudio, no files — works in the single HTML.
 */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicOn = true;
let musicTimer: ReturnType<typeof setTimeout> | null = null;
let volume = 0.7;
let paused = false;

function ac(): AudioContext | null {
  if (ctx) return ctx;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = MUSIC_LEVEL;
    musicGain.connect(master);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call on the first user gesture (browsers block audio before it). */
export function unlockAudio(): void {
  const c = ac();
  if (c && c.state === 'suspended') void c.resume();
  if (musicOn && !musicTimer) scheduleMusic();
}

export function setVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume;
}

export function setAudioPaused(p: boolean): void {
  paused = p;
  if (!ctx) return;
  if (p) void ctx.suspend();
  else void ctx.resume();
}

function blip(freq: number, dur: number, type: OscillatorType, gain: number, when = 0, out: AudioNode | null = master): void {
  const c = ac();
  if (!c || !out || paused) return;
  const t = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function uiClick(): void {
  blip(880, 0.04, 'triangle', 0.12);
}

/** One cascade step: a thud for blasts/strikes, a crackle for fire, a splash for water, a rising ding when the multiplier grows. */
export function stepSound(kinds: { blast: boolean; fire: boolean; water: boolean; herd: boolean; mult: number; step: number }): void {
  if (kinds.blast) {
    blip(90, 0.25, 'sawtooth', 0.22);
    blip(60, 0.3, 'sine', 0.35);
  }
  if (kinds.fire) blip(300 + kinds.step * 20, 0.06, 'square', 0.06);
  if (kinds.water) blip(700, 0.12, 'sine', 0.12, 0, master);
  if (kinds.herd) blip(140, 0.12, 'triangle', 0.2);
  if (kinds.mult > 0) {
    const f = 440 * Math.min(4, 1 + Math.log2(1 + kinds.mult) / 3);
    blip(f, 0.12, 'triangle', 0.2);
    blip(f * 1.5, 0.16, 'sine', 0.14, 0.05);
  }
}

/** The cascade total lands. */
export function totalSound(big: boolean): void {
  [523, 659, 784].forEach((f, i) => blip(f, 0.3, 'triangle', 0.18, i * 0.07));
  if (big) blip(1046, 0.5, 'sine', 0.16, 0.24);
}

/** A building is placed / the council rebuilds. */
export function buildSound(): void {
  blip(330, 0.08, 'square', 0.1);
  blip(495, 0.1, 'triangle', 0.14, 0.06);
}

// ---------- background music: a small-town waltz on a music box, a little too calm for what happens ----------
const MUSIC_LEVEL = 0.16;
/** 3/4, one entry per beat: melody note (scale degree, -1 = rest) */
const TUNE = [4, 2, 4, 7, 6, 4, 5, 4, 2, 0, -1, -1, 2, 1, 2, 4, 2, 0, 1, -1, -4, -3, -1, -1, 4, 2, 4, 7, 6, 4, 9, 7, 6, 4, -1, 2, 5, 4, 2, 1, 2, 4, 0, -1, -1, -1, -1, -1];
/** chord root per bar (semitones over C): C, Am, F, G, C, Am, Dm, G… */
const ROOTS = [0, 9, 5, 7, 0, 9, 2, 7, 0, 9, 5, 7, 5, 7, 0, 0];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const hz = (semi: number) => 261.63 * 2 ** (semi / 12);
const degree = (d: number) => MAJOR[((d % 7) + 7) % 7]! + 12 * Math.floor(d / 7);
let beat = 0;

function scheduleMusic(): void {
  const c = ac();
  if (!c || !musicOn) {
    musicTimer = null;
    return;
  }
  const step = 60 / 104;
  if (!paused && musicGain) {
    const bar = Math.floor(beat / 3);
    const inBar = beat % 3;
    const root = ROOTS[bar % ROOTS.length]!;
    const minor = root === 9 || root === 2;
    if (inBar === 0) blip(hz(root - 24), step * 1.4, 'triangle', 0.55, 0, musicGain);
    else [0, minor ? 3 : 4, 7].forEach((d) => blip(hz(root - 12 + d), step * 0.35, 'triangle', 0.12, 0, musicGain));
    const n = TUNE[beat % TUNE.length]!;
    if (n !== -1) {
      blip(hz(degree(n) + 12), step * 1.1, 'sine', 0.32, 0, musicGain);
      blip(hz(degree(n) + 24), step * 0.5, 'sine', 0.06, 0.01, musicGain); // music-box shimmer
    }
  }
  beat++;
  musicTimer = setTimeout(scheduleMusic, step * 1000);
}

export function setMusic(on: boolean): void {
  musicOn = on;
  if (!on && musicTimer) {
    clearTimeout(musicTimer);
    musicTimer = null;
  } else if (on && ctx && !musicTimer) scheduleMusic();
}

/** Quieter while a cascade plays, so its sounds read. */
export function duckMusic(on: boolean): void {
  if (!ctx || !musicGain) return;
  musicGain.gain.setTargetAtTime(on ? MUSIC_LEVEL * 0.35 : MUSIC_LEVEL, ctx.currentTime, 0.15);
}
