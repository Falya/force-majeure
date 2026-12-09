/** Deterministic PRNG (mulberry32) seeded from a string hash. No Math.random anywhere in sim. */
export interface Rng {
  /** uint32 */
  next(): number;
  /** integer in [0, n) */
  int(n: number): number;
  pick<T>(arr: readonly T[]): T;
  shuffle<T>(arr: readonly T[]): T[];
  /** derive an independent stream */
  fork(label: string): Rng;
}

export function hashString(s: string): number {
  // FNV-1a 32-bit
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function makeRng(seed: string | number): Rng {
  let a = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
  const self: Rng = {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return (t ^ (t >>> 14)) >>> 0;
    },
    int(n) {
      if (n <= 0) throw new Error('rng.int: n must be > 0');
      return self.next() % n;
    },
    pick(arr) {
      if (!arr.length) throw new Error('rng.pick: empty');
      return arr[self.int(arr.length)]!;
    },
    shuffle(arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = self.int(i + 1);
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
    fork(label) {
      return makeRng(hashString(`${a}:${label}`));
    },
  };
  return self;
}
