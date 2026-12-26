import { describe, expect, it, vi } from 'vitest';
import type { Affordance } from '../src/core/types';
import type { Agent } from '../src/mind/agent';
import { claim, BALL, fits, LOAF } from '../src/mind/places';
import { Around } from '../src/rig/anim/around';
import { D } from '../src/world/kinds';
import { perches } from '../src/world/layout';
import { Vector3 } from 'three';
import { Doll, Skin } from './bodykit';
import { at, clear, friends, house, type House } from './mindkit';
import { Truth } from './truth';

vi.setConfig({ testTimeout: 120000 });
const agents = (h: House): Agent[] => (h.minds as unknown as { hub: { list: Agent[] } }).hub.list;

describe('in the nest box', () => {
  it('there is a place for as many bodies as fit between the walls, and none for one more', () => {
    for (const [days, weight, room] of [
      [35, 0.09, 3],
      [63, 0.19, 2],
      [200, 0.3, 2],
      [300, 0.52, 1],
    ] as const) {
      const h = house(3, clear);
      for (let i = 0; i < 6; i++) h.add('f', days, { weight });
      h.run(0.1);
      const all = agents(h),
        size = all[0]!.size;
      for (const shape of [BALL, LOAF]) {
        const box = h.w.affordances('cage').find(o => o.room && o.kind === (shape === BALL ? 'sleep' : 'hide')) as Affordance,
          { hx, hz } = box.room!;
        for (const a of all) a.berth = null;
        const inside = all.filter(a => fits(a, box) && claim(a, box, shape));
        if (shape === BALL) expect(inside.length, `rats of size ${size.toFixed(2)}`).toBeGreaterThanOrEqual(room);
        if (days > 60) expect(inside.length).toBeLessThan(3);
        for (const a of inside) {
          const p = a.berth!;
          expect(Math.abs(p.x) + Math.min(p.hx, hx)).toBeLessThan(hx + 1e-6);
          expect(Math.abs(p.z) + Math.min(p.hz, hz)).toBeLessThan(hz + 1e-6);
          for (const b of inside) {
            const q = b.berth!;
            if (a !== b) expect(Math.min(p.hx + q.hx - Math.abs(p.x - q.x), p.hz + q.hz - Math.abs(p.z - q.z))).toBeLessThan(0.0125 * a.size);
          }
        }
      }
    }
  });
  it('the one that lies further in gets out when it wants to: the other makes way', () => {
    let both = 0;
    for (const seed of [2, 4, 5, 6, 9]) {
      const h = house(seed, clear),
        a = h.add('f', 90, { trust: 0.3 }),
        b = h.add('f', 120, { trust: 0.3 });
      h.s.items = h.s.items.filter(i => i.kind !== 'hammock');
      h.w.sync(h.s);
      friends(h.s, a, b);
      at(h.s, 12);
      a.needs.sleep = b.needs.sleep = 0.95;
      h.run(70);
      const boxed = agents(h).filter(x => x.berth && x.asleep);
      if (boxed.length < 2) continue;
      both++;
      const far = boxed[0]!.berth!.x < boxed[1]!.berth!.x ? boxed[0]! : boxed[1]!,
        box = h.s.items.find(i => i.kind === 'nestBox')!;
      far.rat.needs.sleep = 0;
      far.rat.needs.hunger = 0.9;
      let out = false;
      h.run(30, () => (out ||= Math.hypot(far.body.pos.x - box.x, far.body.pos.z - box.z) > 0.2));
      expect(out, `seed ${seed}`).toBe(true);
    }
    expect(both).toBeGreaterThan(2);
  });
  it('nothing of a sleeper comes through the walls, tail, snout or back', async () => {
    const skin = await Skin.load();
    let looks = 0,
      bad = 0;
    for (const [seed, n, days] of [
      [1, 2, 63],
      [2, 2, 200],
      [1, 5, 200],
      [3, 4, 63],
    ] as const) {
      const h = house(seed, clear),
        rats = Array.from({ length: n }, () => h.add(seed % 2 ? 'm' : 'f', days, { trust: 0.05, calm: 0.7 }));
      for (const a of rats) for (const b of rats) if (a !== b) friends(h.s, a, b);
      at(h.s, 11);
      for (const r of rats) r.needs.sleep = 0.85;
      const around = new Around(h.s, h.w),
        truth = new Truth(h.w as never, h.s),
        box = h.s.items.find(i => i.kind === 'nestBox')!,
        dolls = new Map<string, Doll>();
      let frame = 0;
      h.run(110, t => {
        for (const [id, rt] of h.minds.runtimes) {
          rt.around ??= around;
          let d = dolls.get(id);
          if (!d) dolls.set(id, (d = new Doll(rt.morph, 7, rt)));
          d.tick(rt.act.partner ? (dolls.get(rt.act.partner)?.view ?? null) : null);
        }
        if (frame++ % 20 || t < 5) return;
        for (const d of dolls.values()) {
          const p = d.rt.body.pos;
          if (Math.hypot(p.x - box.x, p.z - box.z) > 0.13 || p.y > box.y + 0.1 || !/^sleep/.test(d.rt.act.id) || d.rt.act.t < 1.5) continue;
          looks++;
          let out = false;
          truth.look(d, skin, 'cage', (what, _part, depth) => {
            if ((what === 'nest wall' || what === 'nest roof') && depth > D.nest.t - 0.001) out = true;
          });
          if (out) bad++;
        }
      });
    }
    console.log(`asleep in the box: ${looks} looks, something outside in ${bad}`);
    expect(looks).toBeGreaterThan(400);
    expect(bad / looks).toBeLessThan(0.02);
  });
});

it('a rat that lands on a perch has its feet on the wood at once', () => {
  let beside = 0,
    seen = 0;
  for (const seed of [5, 7, 23]) {
    const h = house(seed);
    at(h.s, 20);
    const around = new Around(h.s, h.w),
      dolls = new Map<string, Doll>(),
      since = new Map<string, number>(),
      flown = new Set<string>(),
      rods = perches(h.s.housing).map(p => ({ a: new Vector3(...p.a), b: new Vector3(...p.b) })),
      v = new Vector3(),
      w = new Vector3();
    /** From the middle of a rod (m). */
    const off = (p: Vector3): number =>
      Math.min(
        ...rods.map(r =>
          v
            .subVectors(p, r.a)
            .addScaledVector(w.subVectors(r.b, r.a), -Math.max(0, Math.min(1, v.dot(w) / w.lengthSq())))
            .length(),
        ),
      );
    h.run(300, t => {
      for (const [id, rt] of h.minds.runtimes) {
        rt.around ??= around;
        let d = dolls.get(id);
        if (!d) dolls.set(id, (d = new Doll(rt.morph, 7, rt)));
        d.tick();
        // (Who comes walking, up the step from the hammock, has its hind paws still behind it.)
        if (rt.body.mode === 'air') flown.add(id);
        if (rt.body.mode !== 'ground' || off(rt.body.pos) > 0.012) since.delete(id);
        else if (flown.has(id)) since.set(id, t);
        if (rt.body.mode === 'ground') flown.delete(id);
        if (Math.abs(t - (since.get(id) ?? -9) - 0.12) > 0.005) continue;
        seen++;
        for (const b of ['fingers_l', 'fingers_r', 'toes_l', 'toes_r']) if (off(d.world(b)) > 0.02) beside++;
      }
    });
  }
  console.log(`landed on a perch ${seen} times, ${beside} paws beside it 0.12 s later`);
  expect(seen).toBeGreaterThan(5);
  expect(beside / seen).toBeLessThan(0.5);
});
