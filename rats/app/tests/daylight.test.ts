import { describe, expect, it } from 'vitest';
import { bounceWeights, BOUNCE_HOURS, daylightAt, makeDaylight, mixDaylight } from '../src/render/daylight';
import { guessLevel, AutoQuality } from '../src/render/quality';

const at = (h: number) => daylightAt(h, makeDaylight());

describe('daylight', () => {
  it('never jumps: a minute changes the light by a little', () => {
    let a = at(0);
    for (let h = 1 / 60; h <= 24.001; h += 1 / 60) {
      const b = at(h);
      expect(Math.abs(b.sky.g - a.sky.g)).toBeLessThan(0.02);
      expect(b.sky.g).toBeGreaterThan(0.001);
      // Sun and moon trade places while neither of them gives light.
      if (a.dir.distanceTo(b.dir) > 0.05) {
        expect(a.beam.g).toBeLessThan(0.002);
        expect(b.beam.g).toBeLessThan(0.002);
      }
      a = b;
    }
  });
  it('sun enters in the afternoon, golden before dusk, moon at night', () => {
    expect(at(9).dir.x).toBeLessThan(0);
    const three = at(15),
      gold = at(18.5),
      night = at(23);
    expect(three.dir.x).toBeGreaterThan(0.3);
    expect(three.beam.g).toBeGreaterThan(3);
    expect(gold.beam.r / gold.beam.b).toBeGreaterThan((three.beam.r / three.beam.b) * 1.3);
    expect(night.day).toBe(0);
    expect(night.beam.b).toBeGreaterThan(night.beam.r);
  });
  it('gives the garden sun by day only, and lets it go dark in one long dusk', () => {
    const day = at(12.3),
      last = at(19.4),
      lamps = at(20),
      late = at(23);
    expect(day.gardenSun.g).toBeGreaterThan(day.garden.g * 2);
    expect(day.dusk).toBe(0);
    expect(last.dusk).toBeLessThan(0.2);
    expect(lamps.gardenSun.g).toBe(0);
    expect(lamps.dusk).toBeGreaterThan(0.4);
    expect(late.dusk).toBe(1);
    // A full moon is a hint of light, not a floodlight: far less than the sky it stands in gives by day.
    expect(late.beam.g).toBeLessThan(0.004);
    expect(late.beam.g).toBeGreaterThan(0.0005);
  });
  it('bounce layers cross-fade and add to one while the sun is in the room', () => {
    const w = new Float32Array(BOUNCE_HOURS.length);
    for (let h = 13; h < 19.7; h += 0.1) expect(bounceWeights(h, w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    expect(Math.max(...bounceWeights(9, w))).toBe(0);
  });
  it('fades one light into another without a beam in two places', () => {
    const a = at(18.5),
      b = at(10.5),
      m = makeDaylight();
    for (const [w, one] of [
      [0, a],
      [1, b],
    ] as const) {
      mixDaylight(a, b, w, m);
      expect(m.sky.g).toBeCloseTo(one.sky.g, 9);
      expect(m.beam.r).toBeCloseTo(one.beam.r, 9);
      expect(m.dir.distanceTo(one.dir)).toBeLessThan(1e-9);
      expect(m.beamHour).toBe(one.beamHour);
    }
    expect(mixDaylight(a, b, 0.5, m).beam.g).toBe(0);
    for (let w = 0, last = a.sky.g; w <= 1; w += 0.02) {
      const g = mixDaylight(a, b, w, m).sky.g;
      expect(Math.abs(g - last)).toBeLessThan(0.05);
      last = g;
    }
  });
});

describe('automatic quality', () => {
  const run = (q: AutoQuality, ms: number, seconds: number) => {
    for (let t = 0; t < seconds * 1000; t += ms) q.frame(ms);
  };
  it('gives up resolution first, then the level, and settles', () => {
    const q = new AutoQuality('high', false);
    run(q, 24, 4);
    expect(q.level).toBe('high');
    expect(q.scale).toBeLessThan(1);
    // A chip this slow gains from every step. (One that gains nothing gets its picture back: see quality.test.ts.)
    const cost = { ultra: 80, high: 50, medium: 32, low: 18 };
    for (let i = 0; i < 1500; i++) q.frame(cost[q.level] * (0.4 + 0.6 * q.scale ** 2));
    expect(q.level).toBe('low');
  });
  it('climbs after a calm stretch but not back to a level that failed twice', () => {
    const q = new AutoQuality('medium', false);
    run(q, 12, 40);
    expect(q.level).toBe('high');
    for (let i = 0; i < 3; i++) {
      run(q, 45, 6);
      run(q, 12, 90);
    }
    run(q, 12, 120);
    expect(q.level).not.toBe('ultra');
  });
  it('keeps software renderers on low', () => {
    const gl = { getExtension: () => null, RENDERER: 1, getParameter: () => 'Google SwiftShader' } as unknown as WebGL2RenderingContext;
    (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: false });
    expect(guessLevel(gl)).toBe('low');
  });
});
