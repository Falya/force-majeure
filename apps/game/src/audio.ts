/**
 * Sound: cascade and scoring SFX (WebAudio oscillators) + background music played from real
 * instrument samples (FluidR3_GM, CC BY 3.0 — docs/music-credits.md), arranged in music/score.ts.
 * The samples are inlined into the bundle, so the single HTML works offline.
 */
import { accentNotes, TRACKS, type Instrument, type Mood, type NoteEvent, type Track } from './music/score';

export type { Mood as MusicMood } from './music/score';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicOn = true;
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
  if (musicOn) startMusic();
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

/** A cascade step "note": the pitch climbs a semitone per step (iteration 2 §4.2). */
export function stepNote(step: number): void {
  blip(330 * Math.pow(2, Math.min(step, 24) / 12), 0.09, 'triangle', 0.08);
}

/** The count-up tick (accelerating). */
export function tickSound(k: number): void {
  blip(1200 + k * 30, 0.025, 'square', 0.04);
}

/** Insurance money / payout coins. */
export function coinSound(n = 1): void {
  for (let i = 0; i < Math.min(n, 5); i++) blip(1568, 0.08, 'square', 0.06, i * 0.06);
}

/** The council's stamp on the board. */
export function stampSound(): void {
  blip(70, 0.18, 'sine', 0.4);
  blip(140, 0.08, 'square', 0.12);
}

/** A quiet strike: a sad trombone (wah-wah). */
export function tromboneSound(): void {
  [233, 220, 208, 196].forEach((f, i) => blip(f, i === 3 ? 0.6 : 0.28, 'sawtooth', 0.1, i * 0.3));
}

/** A ×multiplier lands: a gold stamp. */
export function xSound(): void {
  blip(880, 0.12, 'triangle', 0.2);
  blip(1320, 0.2, 'sine', 0.16, 0.05);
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

// ---------- background music: a sampled small-town waltz (music/score.ts) ----------
const MUSIC_LEVEL = 1.0;
const CROSSFADE = 0.7; // seconds
const LOOKAHEAD = 0.35; // a bar is scheduled this long before it starts

type Bank = Record<Instrument, { midi: number; buf: AudioBuffer }[]>;
let bank: Bank | null = null;
let bankLoading: Promise<void> | null = null;
let mood: Mood = 'calm';
let timer: ReturnType<typeof setInterval> | null = null;

/** One running track; its own gain node lets it fade out while the next one fades in. */
interface Player {
  track: Track;
  out: GainNode;
  bar: number;
  nextBarAt: number;
}
let player: Player | null = null;

function b64ToBuf(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Decode the samples once (a lazy chunk; inlined in the single HTML as well). */
function loadBank(c: AudioContext): Promise<void> {
  if (!bankLoading) {
    // `?raw` keeps the big base64 blob out of the TS program; it is parsed here once
    bankLoading = import('./music/samples.json?raw')
      .then(async (mod) => {
        const data = JSON.parse(mod.default) as Record<string, Record<string, string>>;
        const out: Partial<Bank> = {};
        await Promise.all(
          Object.entries(data).map(async ([inst, notes]) => {
            const list = await Promise.all(
              Object.entries(notes).map(async ([m, b64]) => ({ midi: Number(m), buf: await c.decodeAudioData(b64ToBuf(b64)) })),
            );
            out[inst as Instrument] = list.sort((a, b) => a.midi - b.midi);
          }),
        );
        bank = out as Bank;
      })
      .catch(() => {
        bankLoading = null; // music stays silent; SFX still work
      });
  }
  return bankLoading;
}

/** One sampled note: the nearest sample (≤ 2 semitones away) re-pitched with playbackRate. */
function playNote(c: AudioContext, out: AudioNode, ev: NoteEvent, t: number, secPerBeat: number): void {
  const list = bank?.[ev.inst];
  if (!list || list.length === 0) return;
  let best = list[0]!;
  for (const s of list) if (Math.abs(s.midi - ev.midi) < Math.abs(best.midi - ev.midi)) best = s;
  const src = c.createBufferSource();
  src.buffer = best.buf;
  src.playbackRate.value = 2 ** ((ev.midi - best.midi) / 12);
  const g = c.createGain();
  // slight humanisation so the band does not sound like a step sequencer
  const start = t + ev.beat * secPerBeat + Math.random() * 0.012;
  const vel = ev.vel * (0.92 + Math.random() * 0.12);
  g.gain.setValueAtTime(vel, start);
  const ring = best.buf.duration / src.playbackRate.value;
  let end = start + ring;
  if (ev.len > 0) {
    const off = start + Math.max(0.05, Math.min(ev.len * secPerBeat, ring - 0.1));
    g.gain.setValueAtTime(vel, off);
    g.gain.linearRampToValueAtTime(0, off + 0.08);
    end = off + 0.1;
  }
  src.connect(g).connect(out);
  src.start(start);
  src.stop(end);
}

function scheduleBar(c: AudioContext, p: Player): void {
  const spb = 60 / p.track.bpm;
  for (const ev of p.track.bar(p.bar)) playNote(c, p.out, ev, p.nextBarAt, spb);
  p.nextBarAt += spb * p.track.beatsPerBar;
  p.bar = (p.bar + 1) % p.track.bars;
}

function tick(): void {
  const c = ctx;
  if (!c || !player || !bank) return;
  // after a long suspend/background tab, do not try to catch up on missed bars
  if (player.nextBarAt < c.currentTime - 0.5) player.nextBarAt = c.currentTime + 0.05;
  while (player.nextBarAt < c.currentTime + LOOKAHEAD) scheduleBar(c, player);
}

function stopPlayer(p: Player, fade: number): void {
  const c = ctx;
  if (!c) return;
  const now = c.currentTime;
  p.out.gain.cancelScheduledValues(now);
  p.out.gain.setValueAtTime(p.out.gain.value, now);
  p.out.gain.linearRampToValueAtTime(0, now + Math.max(0.05, fade));
  setTimeout(() => p.out.disconnect(), (fade + 4) * 1000); // once already-queued notes are silent
  if (player === p) player = null;
}

/** Fade the current track out and start `m`; the calm and cascade waltzes keep the bar position. */
function startPlayer(m: Mood, fade: number): void {
  const c = ctx;
  if (!c || !musicGain) return;
  const now = c.currentTime;
  let bar = 0;
  const old = player;
  if (old) {
    if (m !== 'boss' && old.track !== TRACKS.boss) bar = old.bar;
    stopPlayer(old, fade);
  }
  const out = c.createGain();
  out.gain.setValueAtTime(0, now);
  out.gain.linearRampToValueAtTime(1, now + Math.max(0.05, fade));
  out.connect(musicGain);
  player = { track: TRACKS[m], out, bar, nextBarAt: now + 0.05 };
  if (!timer) timer = setInterval(tick, 50);
  tick();
}

function startMusic(): void {
  const c = ac();
  if (!c || !musicOn || player) return;
  void loadBank(c).then(() => {
    if (musicOn && !player && bank) startPlayer(mood, 1.5);
  });
}

export function setMusic(on: boolean): void {
  musicOn = on;
  if (on) {
    if (ctx) startMusic();
    return;
  }
  if (player) stopPlayer(player, 0.4);
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** Background track: 'calm' (fair, normal rounds), 'cascade' (a strike plays out), 'boss'. Crossfades ~0.7 s. */
export function setMusicMood(m: Mood): void {
  if (m === mood) return;
  mood = m;
  if (musicOn && player) startPlayer(m, CROSSFADE);
}

/** Quieter while a cascade plays, so its sounds read. */
export function duckMusic(on: boolean): void {
  if (!ctx || !musicGain) return;
  musicGain.gain.setTargetAtTime(on ? MUSIC_LEVEL * 0.35 : MUSIC_LEVEL, ctx.currentTime, 0.15);
}

/** The beat before the main link: the music drops out (iteration 2 §4.2); `false` brings it back (ducked level). */
export function cutMusic(on: boolean): void {
  if (!ctx || !musicGain) return;
  musicGain.gain.setTargetAtTime(on ? 0 : MUSIC_LEVEL * 0.35, ctx.currentTime, on ? 0.02 : 0.2);
}

/** A short musical sting for a big combo (≤ 1.5 s). Bypasses the ducked music bus; silent with music off. */
export function musicAccent(): void {
  const c = ac();
  if (!c || !master || paused || !bank || !musicOn) return;
  const out = c.createGain();
  out.gain.value = MUSIC_LEVEL;
  out.connect(master);
  const spb = 0.3;
  const t = c.currentTime + 0.01;
  for (const ev of accentNotes(mood)) playNote(c, out, { ...ev, len: ev.len || 3.8 }, t, spb);
  setTimeout(() => out.disconnect(), 2000);
}

