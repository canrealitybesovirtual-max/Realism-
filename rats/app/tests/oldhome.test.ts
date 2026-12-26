/** Homes kept by the game of Christmas morning 2026, before hands and food became what they are now (tests/homes), open as they were left. */
import { expect, it } from 'vitest';
import { type GameState, SAVE_VERSION } from '../src/core/types';
import { migrate } from '../src/save/migrate';
import { open, Witness } from './anykit';
import hand from './homes/hand.json';
import lid from './homes/lid.json';

it.each([
  ['a rat in the hands', hand],
  ['a raised lid', lid],
])(
  'a home left with %s opens rightly, and life goes on in it',
  async (_, home) => {
    const was = structuredClone(home) as unknown as GameState,
      { state, mended } = migrate(home);
    expect(mended).toEqual([]);
    expect(state.version).toBe(SAVE_VERSION);
    const g = await open({ seed: 1, w: 1100, h: 700, touch: false, trust: 0.9, deeds: [] }, s => {
        for (const k in s) delete (s as unknown as Record<string, unknown>)[k];
        Object.assign(s, state);
      }),
      seen = new Witness(g);
    g.run(20, () => seen.look());
    expect(seen.wrong).toEqual([]);
    expect(g.s.items.map(i => i.id).sort()).toEqual(was.items.map(i => i.id).sort());
    expect(g.s.items.some(i => i.lid || i.held)).toBe(false);
    expect(g.s.housing.doorOpen).toBe(was.housing.doorOpen);
    expect(g.s.economy.money).toBe(was.economy.money);
    for (const r of Object.values(was.rats)) {
      expect(g.s.rats[r.id]!.where).toBe('cage');
      expect(Object.keys(g.s.rats[r.id]!.learn as object)).toEqual(expect.arrayContaining(Object.keys(r.learn as object)));
    }
  },
  60_000,
);
