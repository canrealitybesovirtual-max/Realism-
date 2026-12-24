import { describe, expect, it } from 'vitest';
import { share, SPEC, type LevelCost, type Share } from '../src/rig/budget';
import type { QualityLevel } from '../src/core/types';

/** The meshes as they come out of the reducer, eyes, mouth and whiskers included. */
const COST: LevelCost[] = [
  { skin: 26100, fur: [7000, 4200, 2600, 1800] },
  { skin: 11500, fur: [4200, 2600, 1800] },
  { skin: 4300, fur: [] },
];
const rat = (ppm: number, seen = true, blur = 0): Share => ({ seen, ppm, tall: 0.0042 * ppm, blur, lod: 1, mesh: 0, count: 0, edge: false });
const triangles = (rats: Share[]): number =>
  rats.reduce((n, r) => n + (r.seen ? COST[r.lod]!.skin + (r.count ? r.count * COST[Math.min(1, r.lod)]!.fur[r.mesh]! : 0) : 0), 0);
const SCREEN = 2880 * 1620,
  LEVELS: QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

describe('what rats may cost', () => {
  it('stays under the limit of each quality for any crowd at any distance', () => {
    for (const q of LEVELS)
      for (let n = 1; n <= 12; n++)
        for (const near of [200, 600, 1200, 2500, 5000, 9000]) {
          const rats = Array.from({ length: n }, (_, i) => rat(near / (1 + i * 0.12)));
          share(rats, SPEC[q], COST, SCREEN);
          expect(triangles(rats), `${q}, ${n} rats at ${near}`).toBeLessThanOrEqual(SPEC[q].triangles);
          const fill = rats.reduce((s, r) => s + r.count * Math.min(SCREEN * 0.7, 0.0115 * r.ppm * r.ppm) * (r.edge ? 0.35 : 1), 0);
          expect(fill).toBeLessThanOrEqual(SPEC[q].fill * 1.0001);
        }
  });
  it('gives the nearest rat the whole coat and the finest skin, and the next at least a hairy outline', () => {
    const rats = [rat(6000), rat(3500), rat(2400), rat(1500), rat(900)];
    share(rats, SPEC.high, COST, SCREEN);
    expect(rats[0]).toMatchObject({ lod: 0, edge: false });
    expect(rats[0]!.count).toBeGreaterThanOrEqual(20);
    expect(rats[1]!.count).toBeGreaterThanOrEqual(6);
    share(rats, SPEC.low, COST, SCREEN);
    expect(rats[0]).toMatchObject({ edge: true });
    expect(rats[4]!.count).toBe(0);
  });
  it('leaves no rat of a small group bald beside hairy ones', () => {
    for (const q of ['medium', 'high', 'ultra'] as const)
      for (const n of [2, 3, 4]) {
        const rats = Array.from({ length: n }, (_, i) => rat(3200 - i * 300));
        share(rats, SPEC[q], COST, SCREEN);
        expect(Math.min(...rats.map(r => r.count)), `${q}, ${n}`).toBeGreaterThanOrEqual(6);
      }
  });
  it('spends nothing on rats out of the picture and little on blurred ones', () => {
    const rats = [rat(5000), rat(4000, true, 14), rat(3000, false)];
    share(rats, SPEC.high, COST, SCREEN);
    expect(rats[2]!.count).toBe(0);
    const blurred = rats[1]!.count;
    const sharp = [rat(5000), rat(4000)];
    share(sharp, SPEC.high, COST, SCREEN);
    expect(blurred).toBeLessThanOrEqual(sharp[1]!.count);
  });
  it('does not flicker between levels when a rat stands on a border', () => {
    const r = [rat(SPEC.high.lod1 * 1.01)];
    share(r, SPEC.high, COST, SCREEN);
    expect(r[0]!.lod).toBe(1);
    const back: Share[] = [{ ...rat(SPEC.high.lod1 * 0.95), lod: 1 }];
    share(back, SPEC.high, COST, SCREEN);
    expect(back[0]!.lod).toBe(1);
  });
});
