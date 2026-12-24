import { describe, expect, it } from 'vitest';
import type { Rat } from '../src/core/types';
import { catalogEntry } from '../src/sim/catalog';
import { CAUSES, given, saving, settled } from '../src/sim/giving';
import { bottleAdvice, groupAdvice } from '../src/ui/advice';
import type { AppCtx } from '../src/ui/ctx';
import { dividerNeeds, fitDivider } from '../src/ui/divider';
import { upcoming } from '../src/ui/events';
import { awake } from '../src/ui/laptop';
import { LAYOUTS } from '../src/ui/layouts';
import { kit, type Kit } from './simkit';

const app = (k: Kit): AppCtx => ({ getState: () => k.s, commands: k.cmd }) as unknown as AppCtx;

describe('the divider', () => {
  it('names and buys what is missing, and leaves everything as it was when the money is spoken for', () => {
    const k = kit(5);
    expect(dividerNeeds(k.s)).toBeNull();
    k.s.economy.stock.waterBottle = 0;
    const need = dividerNeeds(k.s)!;
    expect(need).toMatchObject({ price: catalogEntry('bottle')!.price, text: 'a second bottle' });
    k.s.economy.money = 30;
    expect(fitDivider(app(k), 28)).toMatch(/second bottle, \$6.*more than you have/);
    expect(k.s).toMatchObject({ housing: { divider: false }, economy: { money: 30 } });
    expect(fitDivider(app(k), 20)).toBeNull();
    expect(k.s.housing.divider).toBe(true);
    expect(k.s.economy.money).toBe(24);
    expect(k.s.items.filter((i) => i.kind === 'waterBottle')).toHaveLength(2);
  });
});

describe('advice', () => {
  it('many mouths at one bottle get a word about a second, a pair does not', () => {
    const k = kit(5),
      one = Object.values(k.s.rats)[0]!,
      more = (n: number): Rat[] => Array.from({ length: n }, (_, i) => ({ ...one, id: `n${i}` }));
    expect(bottleAdvice(k.s)).toBeNull();
    expect(groupAdvice(k.s, more(2)).some((a) => /second one from your cupboard/.test(a.text))).toBe(true);
    k.s.economy.stock.waterBottle = 0;
    expect(bottleAdvice(k.s, 3)!.text).toMatch(/good insurance/);
  });
  it('the desktop says who is really awake', () => {
    expect(awake([], 2, 13)).toMatch(/asleep/);
    expect(awake([], 2, 23)).toMatch(/nap/);
    expect(awake(['Pip'], 2, 13)).toBe('Pip is up, the others asleep.');
    expect(awake(['Pip', 'Moss'], 2, 13)).toBe('Everyone is up.');
  });
  it('the visit of the rescue stands in the diary', () => {
    const k = kit(5);
    expect(upcoming(k.s).find((e) => /Ruth/.test(e.text))?.bio).toBe(k.s.economy.visits.nextBio);
  });
  it('one maze kit is enough for every ready-made maze', () => {
    expect(Math.max(...LAYOUTS.map((l) => l.gaps.length))).toBeLessThanOrEqual(catalogEntry('maze')!.gives.mazeWall!);
  });
});

describe('giving to the rescue', () => {
  it('adds up toward one thing after another, never below nothing, and Ruth writes when it is there', () => {
    const k = kit(5),
      told: string[] = [];
    k.bus.on('alert', (a) => told.push(a.text));
    k.s.economy.money = 45;
    expect(k.cmd.give(50)).toMatch(/45 to spare/);
    expect(k.cmd.give(20)).toBeNull();
    expect(k.s.economy).toMatchObject({ money: 25 });
    expect(k.s.economy.ledger.at(-1)).toMatchObject({ kind: 'gift', amount: -20 });
    expect(settled(k.s)).toBe(0);
    k.s.economy.money = 400;
    const good = k.s.economy.reputation;
    expect(k.cmd.give(50)).toBeNull();
    expect(told).toHaveLength(1);
    expect(settled(k.s)).toBeGreaterThan(0);
    expect(k.s.economy.reputation).toBeGreaterThan(good);
    expect(saving(given(k.s))).toMatchObject({ cause: CAUSES[1], had: 10, done: 1 });
    expect(saving(1000).cause).toBe(CAUSES[2]);
  });
});
