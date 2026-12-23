import { describe, expect, it } from 'vitest';
import { bedWeights, isLoop, loopOf, rainAt, shotFor, volumeGain, type BedWeights, type Shot } from '../src/audio/mix';
import { DAY, HOUR, type SoundEvent, type SurfaceKind } from '../src/core/types';

const IDS: SoundEvent['id'][] = ['step', 'chew', 'brux', 'squeak', 'squeal', 'chirp', 'sniff', 'scratch', 'lap', 'bottle', 'dig', 'wheel', 'land', 'rustle', 'sneeze', 'lever',
  'door', 'clicker', 'treat', 'pour', 'footfall', 'switch', 'curtain', 'key', 'chime', 'coin', 'birth'];
const SURFACES: (SurfaceKind | undefined)[] = [undefined, 'plastic', 'bedding', 'wood', 'wire', 'fabric', 'rug', 'floor', 'skin', 'metal', 'card'];

describe('sounds', () => {
  it('every event has recordings, and the short ones have variations', () => {
    const out: Shot = { takes: [], db: 0, rate: 1, priority: 0, gap: 0 };
    for (const id of IDS) {
      if (isLoop(id)) { expect(loopOf(id).at[1]).toBeGreaterThan(3); continue; }
      for (const s of SURFACES) {
        shotFor(id, 1, s, out);
        expect(out.takes.length).toBeGreaterThanOrEqual(2);
        expect(Number.isFinite(out.db)).toBe(true);
        for (const [at, dur] of out.takes) { expect(at).toBeGreaterThan(0.2); expect(dur).toBeGreaterThan(0.05); }
      }
    }
  });
  it('pups have their own voice', () => {
    const adult = shotFor('squeak', 1, undefined, { takes: [], db: 0, rate: 1, priority: 0, gap: 0 }), pup = shotFor('squeak', 1.5, undefined, { takes: [], db: 0, rate: 1, priority: 0, gap: 0 });
    expect(pup.takes).not.toBe(adult.takes); expect(pup.rate).toBeCloseTo(1.03, 1);
  });
  it('the slider is silent at 0, neutral at its default', () => { expect(volumeGain(0, false)).toBe(0); expect(volumeGain(0.8, false)).toBe(1); expect(volumeGain(1, true)).toBe(0); });
});

describe('outside', () => {
  const w = (h: number, speed = 1): BedWeights => bedWeights(3, h * HOUR, speed, { day: 0, evening: 0, street: 0, rain: 0 });
  it('has birds by day, crickets in the evening, and never jumps', () => {
    let dry = 0; while (rainAt(3, dry * DAY + 8 * HOUR) || rainAt(3, dry * DAY + 21 * HOUR)) dry++;
    expect(w(dry * 24 + 8).day).toBeGreaterThan(0.6); expect(w(dry * 24 + 8).evening).toBe(0);
    expect(w(dry * 24 + 21).evening).toBeGreaterThan(0.8); expect(w(dry * 24 + 21).day).toBe(0);
    let p = { ...w(0) };
    for (let h = 0.05; h < 24 * 30; h += 0.05) { const q = w(h); for (const k in q) expect(Math.abs(q[k as keyof BedWeights] - p[k as keyof BedWeights])).toBeLessThan(0.35); p = { ...q }; }
  });
  it('rains now and then, the same for the same save', () => {
    let wet = 0, n = 0;
    for (let t = 0; t < 200 * DAY; t += 600) { const r = rainAt(9, t); expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(1); if (r > 0.05) wet++; n++; }
    expect(wet / n).toBeGreaterThan(0.015); expect(wet / n).toBeLessThan(0.1);
    expect(rainAt(9, 1234567)).toBe(rainAt(9, 1234567));
  });
  it('holds still when days fly past', () => { expect(w(3, 10080)).toEqual(w(15, 10080)); });
});
