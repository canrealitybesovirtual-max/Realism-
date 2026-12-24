/** The advice about shaping, followed to the letter by a keeper who is no quicker and no sharper than people are. */
import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { DAY, type GameState, type TrickId } from '../src/core/types';
import { newChoices } from '../src/ui/hud';
import { Tries, worth, type Try } from '../src/ui/tries';
import { CAGE } from '../src/world/kinds';
import { at, clear, house } from './mindkit';

vi.setConfig({ testTimeout: 240000 });

const some = (...reach: number[]): Try[] => reach.map(r => ({ reach: r, worth: true }));

describe('the bars of the last tries', () => {
  it('at first any step the right way is worth a click, then what goes as far as usual, and the whole trick always', () => {
    expect(worth(0.1, [])).toBe(true);
    expect(worth(0, [])).toBe(false);
    expect(worth(0.1, some(0.4, 0.5))).toBe(true);
    expect(worth(0.3, some(0.2, 0.4, 0.5))).toBe(false);
    expect(worth(0.4, some(0.2, 0.4, 0.5))).toBe(true);
    // Something else in between says nothing about how far the trick goes.
    expect(worth(0.3, some(0.4, 0, 0.5, 0, 0, 0.45))).toBe(false);
    expect(worth(0.82, some(1, 1, 1))).toBe(true);
    expect(worth(0.7, some(1, 1, 1))).toBe(false);
  });
  it('are kept apart for every rat and every cue, eight of them', () => {
    const t = new Tries();
    for (let i = 0; i < 12; i++) t.note('a', { trick: 'spin', asked: i % 2 === 1, reach: 0.5 });
    expect(t.of('a', 'spin').length).toBe(8);
    expect(t.of('a', 'spin').map(x => x.reach > 0)).toEqual([false, true, false, true, false, true, false, true]);
    expect(t.of('a', 'stand')).toEqual([]);
    expect(t.of('b', 'spin')).toEqual([]);
  });
});

describe('new choices', () => {
  const p = (...text: string[]) => text.map(t => ({ key: t === 'Step back' ? 'X' : t[0]!, text: t, act: () => undefined }));
  it('are those that come when something has ended, not one more or less among the old', () => {
    expect(newChoices([], p('Open the door', 'Step back'))).toBe(true);
    expect(newChoices(p('Stop the run', 'Step back'), p('Let Pip run', 'Lottie instead', 'Step back'))).toBe(true);
    expect(newChoices(p('Close the door', 'Step back'), p('Close the door', 'Pick up Pip', 'Step back'))).toBe(false);
    expect(newChoices(p('Close the door', 'Pick up Pip', 'Step back'), p('Close the door', 'Step back'))).toBe(false);
    expect(newChoices(p('Take your hand back', 'Step back'), p('Step back'))).toBe(false);
  });
});

/** Whether to click a try, from what the card showed before it. */
type Rule = (reach: number, before: readonly Try[]) => boolean;
const EVENINGS = 5,
  CUES = 20;
/** Ten clicks with a treat, then twenty cues every evening. Returns how sure the rat is after each. */
function course(seed: number, trick: TrickId, rule: Rule, reaction: number): number[] {
  const h = house(seed, (s: GameState) => {
      clear(s);
      for (const i of s.items) if (i.kind === 'foodBowl' || i.kind === 'waterBottle') i.amount = 400;
    }),
    r = h.add(seed % 2 ? 'm' : 'f', 100, { trust: 0.75 }),
    hand = new Vector3(-2.3, 0.86, CAGE.z),
    pay = (): void => h.minds.stimulus({ kind: 'treat', ratId: r.id, pos: hand }),
    click = (): void => h.minds.stimulus({ kind: 'click', pos: hand }),
    curve: number[] = [];
  at(h.s, 20);
  h.you.set(-1.85, 1.3, CAGE.z);
  h.run(5);
  for (let i = 0; i < 10; i++) {
    click();
    h.run(0.7);
    pay();
    h.run(8);
  }
  for (let n = 0; n < EVENINGS; n++) {
    if (n) h.s.time.bio += DAY;
    r.needs.hunger = 0.4;
    // (A day goes by in one leap here, and the belly has to be told.)
    (h.minds as unknown as { hub: { agents: Map<string, { full: number }> } }).hub.agents.get(r.id)!.full = 0;
    const card = new Tries();
    let clickAt = -1,
      treatAt = -1,
      t = 0;
    const off = h.bus.on('skill', () => {
      const last = h.minds.lesson!(r.id)!.last!,
        before = card.of(r.id, trick);
      if (last.asked && rule(last.reach, before)) clickAt = t + reaction;
      card.note(r.id, last);
    });
    for (let i = 0; i < CUES; i++) {
      r.needs.sleep = Math.min(r.needs.sleep, 0.3);
      h.minds.stimulus({ kind: 'cue', trick, pos: hand, to: r.id });
      h.run(9, () => {
        t += 1 / 60;
        if (clickAt >= 0 && t >= clickAt) {
          click();
          clickAt = -1;
          treatAt = t + 1;
        } else if (treatAt >= 0 && t >= treatAt) {
          treatAt = -1;
          pay();
        }
      });
    }
    off();
    curve.push(r.skills[trick]?.level ?? 0);
  }
  return curve;
}
const RATS = [1, 2, 3, 4, 5, 6, 7, 8];
const mean = (all: number[][]): number[] => all[0]!.map((_, i) => all.reduce((s, c) => s + c[i]!, 0) / all.length);
const words = (all: number[][]): string =>
  `${mean(all)
    .map(x => x.toFixed(2))
    .join(' ')} | after the last ${all.map(c => c[EVENINGS - 1]!.toFixed(2)).join(' ')}`;

describe('a keeper who does as the card says', () => {
  it('teaches every rat to spin within five evenings, and sooner than by clicking each small step', () => {
    const told = RATS.map(s => course(s, 'spin', worth, 0.5)),
      every = RATS.map(s => course(s, 'spin', () => true, 0.5));
    console.log('as told', words(told), '\nevery step', words(every));
    expect(Math.min(...told.map(c => c[EVENINGS - 1]!))).toBeGreaterThan(0.7);
    expect(mean(told)[1]!).toBeGreaterThan(mean(every)[1]!);
  });
});
