// Deterministic randomness (D-5). Every value is a pure function of
// (seed, stream, integer coordinates): no shared sequence, so the order in which
// chunks or features are generated never changes what they contain.
// No Math.random anywhere in generation.

export const STREAM = { ROAD: 1, TERRAIN: 2, TREES: 3, VEG: 4, ROCKS: 5, DEBRIS: 6, SURFACE: 7, WEATHER: 8, GRASS: 9, PROPS: 10 };

// 32-bit integer hash of up to 5 ints (murmur3-style finaliser per lane).
export function hash(a, b = 0, c = 0, d = 0, e = 0) {
  let h = 0x9e3779b9 ^ (a | 0);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) ^ (b | 0);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) ^ (c | 0);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) ^ (d | 0);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) ^ (e | 0);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return h >>> 0;
}
// [0, 1)
export const rand = (seed, stream, x = 0, y = 0, k = 0) => hash(seed, stream, x, y, k) / 4294967296;

// Small sequential generator for work inside one cell (seeded from hash, so still order-free
// between cells). mulberry32.
export class Rng {
  constructor(s) { this.s = s >>> 0; }
  next() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return a + Math.floor((b - a + 1) * this.next()); }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  // Gaussian-ish (sum of 3)
  norm() { return (this.next() + this.next() + this.next() - 1.5) / 0.5; }
}
export const rngAt = (seed, stream, x = 0, y = 0, k = 0) => new Rng(hash(seed, stream, x, y, k));
// String seed -> int (players type words or numbers).
export function seedOf(s) { if (typeof s === 'number') return s >>> 0; let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
