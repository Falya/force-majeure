/** Sound (TZ §2: 3–4 cascade and scoring sounds, no music). Pure WebAudio, no files — works in the single HTML. */
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.7;
let paused = false;

function ac(): AudioContext | null {
  if (ctx) return ctx;
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call on the first user gesture (browsers block audio before it). */
export function unlockAudio(): void {
  const c = ac();
  if (c && c.state === 'suspended') void c.resume();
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
