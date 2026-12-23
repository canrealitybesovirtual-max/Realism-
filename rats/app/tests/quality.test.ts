import { describe, expect, it } from 'vitest';
import type { QualityLevel } from '../src/core/types';
import { AutoQuality } from '../src/render/quality';

const COST: Record<QualityLevel, number> = { low: 1, medium: 1.9, high: 3, ultra: 5 };
/** A device that needs `ms` for a low picture at full resolution, shown on a screen with `hz` refreshes. `fixed`: time that no setting saves. */
function play(auto: AutoQuality, seconds: number, device: { ms: number; hz: number; fixed?: number }): { changes: number; ms: number } {
  const tick = 1000 / device.hz;
  let changes = 0,
    ms = tick;
  for (let t = 0; t < seconds * 1000; t += ms) {
    const work = (device.fixed ?? 0) + device.ms * COST[auto.level] * auto.scale ** 2;
    ms = Math.max(1, Math.ceil(work / tick - 0.02)) * tick;
    if (auto.frame(ms)) changes++;
  }
  return { changes, ms };
}

describe('automatic quality', () => {
  it('finds a setting that holds the frame rate and stays there', () => {
    for (const ms of [2, 5, 8, 11, 14]) {
      const a = new AutoQuality('high', false);
      play(a, 120, { ms, hz: 60 });
      const calm = play(a, 120, { ms, hz: 60 });
      expect(calm.changes, `${ms} ms`).toBe(0);
      expect(calm.ms, `${ms} ms`).toBeLessThan(17);
    }
  });
  it('leaves the picture alone on a screen that only shows 30 a second', () => {
    const a = new AutoQuality('medium', true);
    play(a, 60, { ms: 6, hz: 30 });
    expect([a.level, a.scale]).toEqual(['medium', 1]);
    expect(play(a, 120, { ms: 6, hz: 30 }).changes).toBe(0);
  });
  it('does not blur the picture for time the processor takes', () => {
    const a = new AutoQuality('medium', false);
    play(a, 60, { ms: 1, hz: 60, fixed: 40 });
    expect([a.level, a.scale]).toEqual(['medium', 1]);
  });
  it('climbs on a fast device that was guessed too low', () => {
    const a = new AutoQuality('low', false);
    play(a, 200, { ms: 2, hz: 60 });
    expect(a.level).toBe('ultra');
  });
  it('takes no notice of frames that were not drawn', () => {
    const a = new AutoQuality('low', false);
    for (let i = 0; i < 5000; i++) a.frame(Infinity);
    expect(a.level).toBe('low');
  });
});
