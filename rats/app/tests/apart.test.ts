import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { hash32 } from '../src/core/rng';
import type { BehaviourId, RatRuntime, RatView } from '../src/core/types';
import { Around } from '../src/rig/anim/around';
import { CAGE } from '../src/world/kinds';
import { Doll } from './bodykit';
import { at, clear, friends, house, STEP, type House } from './mindkit';

// (These play out long stretches of life; a busy machine needs its time.)
vi.setConfig({ testTimeout: 180000 });

const SPINE = ['pelvis', 'spine1', 'spine2', 'spine3', 'spine4', 'neck', 'head'] as const,
  REST: ReadonlySet<BehaviourId> = new Set(['sleepCurl', 'sleepPile', 'sleepFlat', 'huddle', 'nurse', 'rest']);

/** Every rat of a house with its skeleton, posed as the game does. */
class Cast {
  readonly dolls = new Map<string, Doll>();
  readonly spines = new Map<string, Vector3[]>();
  private readonly around: Around;
  constructor(private readonly h: House) {
    this.around = new Around(h.s, h.w);
  }
  tick(dt: number): void {
    for (const [id, rt] of this.h.minds.runtimes) {
      let d = this.dolls.get(id);
      if (!d) {
        d = new Doll(rt.morph, hash32(id), rt);
        rt.around = this.around;
        this.dolls.set(id, d);
        this.spines.set(
          id,
          SPINE.map(() => new Vector3()),
        );
      }
      const mate = rt.act.partner,
        view: RatView | null = (mate && this.dolls.get(mate)?.view) || null;
      d.anim.update(rt, 1, dt, d.out, view);
      d.root.updateMatrixWorld(true);
      this.spines.get(id)!.forEach((p, i) => p.setFromMatrixPosition(d.bones[SPINE[i]!]!.matrixWorld));
    }
  }
  /** Distance between the nearest joints of two backs (m, for grown rats). */
  bones(a: RatRuntime, b: RatRuntime): number {
    let d = 9;
    for (const p of this.spines.get(a.rat.id)!) for (const q of this.spines.get(b.rat.id)!) d = Math.min(d, p.distanceTo(q));
    return (2 * d) / (a.morph.scale + b.morph.scale);
  }
}
/** The most of the tail of `a` that is inside `b` (m), without its root. */
function tailIn(c: Cast, a: RatRuntime, b: RatRuntime): number {
  const d = c.dolls.get(a.rat.id)!,
    f = b.flesh!;
  let m = 0;
  for (let i = 3; i <= 12; i++) {
    p3.setFromMatrixPosition(d.bones[`tail${i}`]!.matrixWorld);
    for (let k = 0; k < 28; k += 4) m = Math.max(m, f[k + 3]! - Math.hypot(p3.x - f[k]!, p3.y - f[k + 1]!, p3.z - f[k + 2]!));
  }
  return m;
}
const p3 = new Vector3();
/** How deep the flesh of two rats lies in each other (m). */
function deep(a: RatRuntime, b: RatRuntime): number {
  const p = a.flesh!,
    q = b.flesh!;
  let m = 0;
  for (let i = 0; i < 28; i += 4)
    for (let j = 0; j < 28; j += 4) m = Math.max(m, p[i + 3]! + q[j + 3]! - Math.hypot(p[i]! - q[j]!, p[i + 1]! - q[j + 1]!, p[i + 2]! - q[j + 2]!));
  return m;
}
function crowd(seed: number, hour: number, n: number): { h: House; c: Cast; rts: RatRuntime[] } {
  const h = house(seed, clear);
  at(h.s, hour);
  const rats = Array.from({ length: n }, (_, i) => h.add('f', 85 + i * 9, { trust: 0.6 }));
  for (const a of rats) for (const b of rats) if (a.id < b.id) friends(h.s, a, b);
  h.run(STEP);
  return { h, c: new Cast(h), rts: rats.map(r => h.rt(r)) };
}

describe('two rats never share a place', () => {
  it('in a crowd whoever turns into another, or lets go of it, is eased aside and not thrown', () => {
    let far = 0,
      where = '';
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { h, rts } = crowd(seed, 19, 6),
        was = rts.map(rt => ({ p: rt.body.pos.clone(), on: false }));
      h.run(60, t => {
        rts.forEach((rt, i) => {
          const B = rt.body,
            w = was[i]!,
            // What it did not walk itself.
            by = Math.hypot(B.pos.x - w.p.x, B.pos.z - w.p.z) - B.speed * STEP;
          if (B.mode === 'ground' && w.on && by > far) {
            far = by;
            where = `seed ${seed}, ${rt.act.id} at ${t.toFixed(2)} s`;
          }
          w.p.copy(B.pos);
          w.on = B.mode === 'ground';
        });
      });
    }
    // (11 mm in the step in which they part; it was up to 27, a quarter of a rat.)
    expect(far, where).toBeLessThan(0.015);
  });
  it('awake: over many lives and minutes backs and heads stay out of each other', () => {
    const runs: [number, number][] = [
      [5, 20],
      [11, 21],
      [17, 6],
      [29, 19],
    ];
    let frames = 0,
      near = 0,
      inside = 0,
      sunk = 0,
      pressed = 0,
      through = 0,
      worst = 9;
    for (const [seed, hour] of runs) {
      const { h, c } = crowd(seed, hour, 6);
      h.run(8);
      h.run(1, () => c.tick(STEP));
      const L = [...h.minds.runtimes.values()];
      let f = 0;
      h.run(45, () => {
        if (f++ % 2) return;
        c.tick(2 * STEP);
        frames++;
        for (let i = 1; i < L.length; i++)
          for (let j = 0; j < i; j++) {
            const a = L[i]!,
              b = L[j]!;
            if (a.rat.where !== b.rat.where || a.body.pos.distanceTo(b.body.pos) > 0.3) continue;
            const d = c.bones(a, b),
              s = deep(a, b);
            near++;
            worst = Math.min(worst, d);
            if (d < 0.015) inside++;
            if (s > 0.015) sunk++;
            if (s > 0.008) pressed++;
            if (Math.max(tailIn(c, a, b), tailIn(c, b, a)) > 0.01) through++;
          }
      });
    }
    const minutes = frames / 1800,
      line = (k: number): string => (k / 30 / minutes).toFixed(2);
    console.log(
      `${near} meetings watched: joints within 15 mm ${line(inside)} s a minute, flesh 15 mm deep ${line(sunk)}, 8 mm ${line(pressed)}; nearest joints ${(worst * 1000).toFixed(1)} mm`,
    );
    expect(near).toBeGreaterThan(7000);
    // A tail goes round a mate, not through it (it was one meeting in fifty).
    expect(through / near).toBeLessThan(0.004);
    expect(inside / near).toBeLessThan(0.0004);
    expect(sunk / 30 / minutes).toBeLessThan(0.7);
    expect(pressed / 30 / minutes).toBeLessThan(3);
  });
  it('asleep: a heap is fur on fur, no deeper than a centimetre', () => {
    let touching = 0,
      most = 0,
      bones = 9;
    for (const seed of [5, 11, 23]) {
      const { h, c, rts } = crowd(seed, 12.5, 5);
      h.run(900);
      h.run(12, () => c.tick(STEP));
      for (let i = 1; i < rts.length; i++)
        for (let j = 0; j < i; j++) {
          const a = rts[i]!,
            b = rts[j]!;
          if (a.rat.where !== b.rat.where || !REST.has(a.act.id) || !REST.has(b.act.id)) continue;
          const d = deep(a, b);
          if (d > 0) touching++;
          most = Math.max(most, d);
          bones = Math.min(bones, c.bones(a, b));
        }
    }
    console.log(`${touching} pairs of sleepers touch, ${(most * 1000).toFixed(0)} mm deep at most; joints ${(bones * 1000).toFixed(0)} mm apart`);
    expect(touching).toBeGreaterThan(1);
    expect(most).toBeLessThan(0.013);
    expect(bones).toBeGreaterThan(0.02);
  });
  it('put into one another they bend apart within half a second, without a jerk', () => {
    const { h, c, rts } = crowd(3, 20, 2);
    h.run(1);
    const [a, b] = rts as [RatRuntime, RatRuntime],
      put = (r: RatRuntime, x: number, z: number, yaw: number): void => {
        const B = r.body;
        B.pos.set(CAGE.x + x, B.pos.y, CAGE.z + 0.05 + z);
        B.prevPos.copy(B.pos);
        B.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
        B.prevFwd.copy(B.fwd);
        B.up.set(0, 1, 0);
        B.prevUp.copy(B.up);
        B.speed = B.turn = 0;
        r.act.id = 'idle';
        r.act.partner = null;
        r.mount = undefined;
      },
      head = new Vector3(),
      was = new Vector3();
    for (const [name, x, z, yaw] of [
      ['nose in the flank', 0.1, 0, -Math.PI / 2],
      ['heads crossed', 0.04, 0.13, -2.4],
      ['side by side', 0.055, 0, 0],
      ['head on the rump', 0, 0.15, 0.2],
    ] as const) {
      a.near = [];
      b.near = [];
      put(a, 0, 0, 0);
      put(b, x, z, yaw);
      for (let i = 0; i < 60; i++) c.tick(STEP);
      a.near = [b];
      b.near = [a];
      let jerk = 0;
      was.copy(c.spines.get(a.rat.id)![6]!);
      for (let i = 0; i < 30; i++) {
        c.tick(STEP);
        head.copy(c.spines.get(a.rat.id)![6]!);
        jerk = Math.max(jerk, head.distanceTo(was));
        was.copy(head);
      }
      expect(deep(a, b), name).toBeLessThan(0.005);
      expect(jerk, name).toBeLessThan(0.02);
    }
  });
});
