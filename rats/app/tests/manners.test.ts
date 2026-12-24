import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Rat } from '../src/core/types';
import type { Agent } from '../src/mind/agent';
import { nearYou } from '../src/mind/places';
import { allogroom, playFight } from '../src/mind/social';
import { WorldModel } from '../src/world/model';
import { CAGE } from '../src/world/kinds';
import { at, clear, friends, house, type House } from './mindkit';

vi.setConfig({ testTimeout: 60000 });
const agent = (h: House, r: Rat): Agent => (h.minds as unknown as { hub: { agents: Map<string, Agent> } }).hub.agents.get(r.id)!;
const nest = (h: House) => h.s.items.find(i => i.kind === 'nestBox')!;
/** Puts a rat somewhere, at rest and awake. */
const put = (h: House, r: Rat, x: number, y: number, z: number, yaw = 0): Agent => {
  const a = agent(h, r);
  a.drop();
  expect(h.w.project(new Vector3(x, y, z), 'cage', a.hub.hit, 0.1)).toBe(true);
  a.body.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
  a.place(a.hub.hit.pos.clone());
  return a;
};
/** Holds still until told otherwise. */
const still = (a: Agent): void =>
  a.begin(
    'idle',
    3,
    (function* () {
      a.set('idle');
      yield () => false;
    })(),
  );

describe('manners', () => {
  it('on a first evening somebody is there to be seen', () => {
    let dark = 0,
      longest = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const h = house(seed),
        rats = Object.values(h.s.rats);
      let run = 0;
      h.run(
        90,
        t => {
          if (t > 20 && t < 21) h.you.set(-1.9, 1.5, CAGE.z);
          const seen = rats.some(r => h.w.cover(h.rt(r).body.pos, 'cage') < 0.8);
          run = seen ? 0 : run + 1 / 60;
          longest = Math.max(longest, run);
          if (!seen) dark += 1 / 60;
        },
        10,
      );
    }
    expect(dark / 900).toBeLessThan(0.02);
    expect(longest).toBeLessThan(6);
  });

  it('a knock on the lid gets her down from it without a fright, and then it opens', () => {
    for (const trust of [0.1, 0.5]) {
      const h = house(3, clear),
        r = h.add('f', 120, { trust });
      h.run(0.1);
      const box = nest(h),
        roof = h.w.affordances('cage').find(a => a.itemId === box.id && a.kind === 'perch')!,
        a = put(h, r, roof.pos.x, roof.pos.y, roof.pos.z);
      still(a);
      a.hold = 0;
      h.run(0.5);
      expect((h.w as unknown as WorldModel).setLid(box.id, true, h.s)).toContain('sitting on the lid');
      let fear = 0,
        open = Infinity;
      h.run(14, t => {
        fear = Math.max(fear, a.fear);
        if (box.lid && t < open) open = t;
      });
      expect(open).toBeLessThan(10);
      expect(fear).toBeLessThan(0.3);
    }
  });

  it('a sleeper in the doorway of the box shuffles over for one that wants out, and sleeps on', () => {
    let out = 0;
    for (const seed of [1, 2, 3, 4]) {
      const h = house(seed, clear);
      at(h.s, 12);
      const a = h.add('f', 120),
        b = h.add('f', 120);
      friends(h.s, a, b);
      a.needs.sleep = b.needs.sleep = 0.9;
      h.run(0.1);
      const door = h.w.affordances('cage').find(o => o.id === `${nest(h).id}:hide`)!.focus,
        bed = h.w.affordances('cage').find(o => o.id === `${nest(h).id}:sleep`)!.pos,
        k = 0.055 / door.distanceTo(bed),
        A = put(h, a, door.x + (bed.x - door.x) * k, bed.y, door.z + (bed.z - door.z) * k),
        B = put(h, b, 2 * bed.x - door.x, bed.y, bed.z);
      A.begin(
        'sleep',
        0,
        (function* () {
          A.asleep = A.packed = true;
          A.sleptAt = A.hub.clock;
          A.set('sleepCurl');
          yield () => false;
        })(),
      );
      let left = Infinity;
      B.begin(
        'explore',
        2,
        (function* () {
          yield* B.go(new Vector3(2 * door.x - bed.x + 0.08, bed.y, door.z), { gait: 'walk' });
        })(),
      );
      h.run(12, t => {
        if (left > 12 && h.w.cover(B.body.pos, 'cage') < 0.8) left = t;
      });
      if (left < 6) out++;
      expect(A.goal).toBe('sleep');
    }
    expect(out).toBe(4);
  });

  it('two that romp keep clear of a third, and nobody is groomed through a wall', () => {
    const h = house(5, clear),
      a = h.add('f', 60, { trust: 0.5 }),
      b = h.add('f', 60, { trust: 0.5 }),
      c = h.add('f', 200, { trust: 0.5 });
    for (const [x, y] of [
      [a, b],
      [a, c],
      [b, c],
    ] as const)
      friends(h.s, x, y);
    h.run(0.1);
    const mid = h.w.affordances('cage').find(o => o.kind === 'food')!.pos;
    let near = 1,
      romps = 0;
    for (let k = 0; k < 8; k++) {
      const C = put(h, c, mid.x + 0.02, mid.y, mid.z - 0.2),
        A = put(h, a, mid.x - 0.08, mid.y, mid.z - 0.12),
        B = put(h, b, mid.x - 0.08, mid.y, mid.z - 0.3);
      still(C);
      still(B);
      B.hold = 0;
      A.begin('playFight', 2, playFight(A, B));
      A.romp = B.romp = 1;
      h.run(9, () => {
        if (A.act.id !== 'wrestle' || A.act.t < 0.4) return;
        romps++;
        near = Math.min(near, C.body.pos.distanceTo(A.body.pos), C.body.pos.distanceTo(B.body.pos));
      });
    }
    expect(romps).toBeGreaterThan(60);
    expect(near).toBeGreaterThan(0.09);

    const box = nest(h),
      bed = h.w.affordances('cage').find(o => o.id === `${box.id}:sleep`)!.pos;
    let through = 0;
    for (let k = 0; k < 12; k++) {
      const w = (k * Math.PI) / 6,
        B = put(h, b, bed.x, bed.y, bed.z),
        to = new Vector3(bed.x + Math.sin(w) * 0.19, bed.y, bed.z + Math.cos(w) * 0.16);
      if (!h.w.project(to, 'cage', B.hub.hit, 0.1) || h.w.cover(B.hub.hit.pos, 'cage') > 0.8) continue;
      const A = put(h, a, to.x, to.y, to.z);
      still(B);
      B.hold = 0;
      A.begin('allogroom', 2, allogroom(A, B));
      h.run(4, () => {
        const wall = Math.abs(h.w.cover(A.body.pos, 'cage') - h.w.cover(B.body.pos, 'cage')) > 0.5;
        if (wall && (A.act.id === 'allogroom' || (A.act.id === 'sniff' && A.act.partner === b.id))) through++;
      });
    }
    // (A step or two in the doorway itself.)
    expect(through).toBeLessThan(6);
  });
  it('washing or sniffing each other nobody sits with its rump out through the wire', () => {
    let looks = 0,
      out = 0;
    for (const seed of [51, 52, 53, 54]) {
      const h = house(seed, clear),
        rats = [h.add('f', 63), h.add('f', 64)];
      friends(h.s, rats[0]!, rats[1]!);
      friends(h.s, rats[1]!, rats[0]!);
      for (const hour of [12, 20]) {
        at(h.s, hour);
        let n = 0;
        h.run(300, () => {
          if (n++ % 15) return;
          for (const r of rats) {
            const a = agent(h, r),
              { pos, fwd, mode } = a.body,
              k = 0.075 * a.size,
              x = pos.x - k * fwd.x,
              z = pos.z - k * fwd.z;
            if (mode !== 'ground') continue;
            looks++;
            if (Math.max(x - CAGE.x1, CAGE.x0 - x, z - CAGE.z1, CAGE.z0 - z) > 0.012) out++;
          }
        });
      }
    }
    // (Every fortieth look before they minded their backs.)
    expect(out / looks).toBeLessThan(0.005);
  });
  it('with the door open a rat that comes to see you comes to where your hand gets', () => {
    const h = house(3, clear),
      a = agent(h, (h.add('f', 120, { trust: 0.9 }), h.run(0.1), Object.values(h.s.rats)[0]!)),
      to = new Vector3();
    h.you.set(CAGE.x1 + 0.4, 1.1, 0.45);
    h.run(0.1);
    expect(nearYou(a, to) && to.z).toBeGreaterThan(0.35);
    h.s.housing.doorOpen = true;
    expect(nearYou(a, to)).toBe(true);
    expect(to.z).toBeLessThan(CAGE.door.z1 + 0.09);
  });
});
