import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { hash32 } from '../src/core/rng';
import type { RatRuntime, Surroundings } from '../src/core/types';
import { Around } from '../src/rig/anim/around';
import { Tail } from '../src/rig/anim/tail';
import { D } from '../src/world/kinds';
import { Doll, info } from './bodykit';
import { at, house, STEP } from './mindkit';

const END = info.joints.find(j => j.name === 'tail12')!.at,
  names = Array.from({ length: 12 }, (_, i) => `tail${i + 1}`);
/** Joints of the tail in the world, tip last. */
function joints(d: Doll): Vector3[] {
  d.root.updateMatrixWorld(true);
  const out = names.map(n => new Vector3().setFromMatrixPosition(d.bones[n]!.matrixWorld));
  out.push(d.bones.tail12!.localToWorld(new Vector3(...info.tailTip).sub(new Vector3(...END))));
  return out;
}
/** Sharpest bend between two links (deg). */
function sharpest(p: readonly Vector3[]): number {
  let most = 0;
  for (let i = 2; i < p.length; i++)
    most = Math.max(
      most,
      p[i]!.clone()
        .sub(p[i - 1]!)
        .angleTo(p[i - 1]!.clone().sub(p[i - 2]!)),
    );
  return (most * 180) / Math.PI;
}

describe('a tail in the cage', () => {
  it('is always a curve, never a corner, never a whip, and lies quietly behind a rat that rests', () => {
    let looks = 0,
      wild = 0,
      worst = 0;
    const calm: number[] = [];
    let ruler = 0;
    for (const seed of [5, 23]) {
      const h = house(seed),
        around = new Around(h.s, h.w),
        dolls = new Map<string, { d: Doll; was: Vector3[] | null; still: number }>();
      at(h.s, 20.9);
      h.run(45, () => {
        for (const [id, rt] of h.minds.runtimes) {
          rt.around = around;
          const c = dolls.get(id) ?? { d: new Doll(rt.morph, hash32(id), rt), was: null, still: 0 };
          dolls.set(id, c);
          c.d.tick((rt.act.partner && dolls.get(rt.act.partner)?.d.view) || null);
          const p = joints(c.d),
            pace = (i: number): number => (c.was ? p[i]!.distanceTo(c.was[i]!) / STEP / rt.morph.scale : 0);
          looks++;
          worst = Math.max(worst, sharpest(p));
          const go = pace(0),
            far = Math.max(...p.map((_, i) => pace(i)));
          if (far - go > 1.5) wild++;
          c.still = go < 0.012 ? c.still + 1 : 0;
          if (c.still > 90) {
            calm.push(far);
            let long = 0;
            for (let i = 1; i < p.length; i++) long += p[i]!.distanceTo(p[i - 1]!);
            if (p[0]!.distanceTo(p[12]!) > 0.98 * long) ruler++;
          }
          c.was = p;
        }
      });
    }
    expect(looks).toBeGreaterThan(8000);
    expect(worst).toBeLessThan(40);
    expect(wild / looks).toBeLessThan(0.001);
    // Dropped, it lies in a bow. (Six looks in ten it lay like a ruler.)
    expect(ruler / calm.length).toBeLessThan(0.2);
    calm.sort((a, b) => a - b);
    expect(calm.length).toBeGreaterThan(1000);
    // (It used to creep and shake at 70 mm/s for one look in ten.)
    expect(calm[Math.floor(0.9 * calm.length)]!).toBeLessThan(0.02);
  }, 120000);

  /** A tail on its own, its foot at `at`, pointing along `way`, in surroundings of its own. */
  const alone = (foot: Vector3, way: Vector3, around: Partial<Surroundings>, seconds: number): Vector3[] => {
    const d = new Doll(),
      tail = new Tail((d.anim as unknown as { rig: ConstructorParameters<typeof Tail>[0] }).rig),
      q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), way),
      f = { pos: foot, q, scale: 1, up: new Vector3(0, 1, 0), left: new Vector3(1, 0, 0) },
      world = { push: () => false, height: () => -Infinity, ground: () => 0, ...around } as unknown as Surroundings,
      pose = { up: 0, side: 0, curl: 0, curlX: 0, hold: 0.1 };
    for (let t = 0; t < seconds; t += STEP) tail.update(STEP, f as never, new Vector3(), new Quaternion(), pose, 1, false, world, [] as RatRuntime[]);
    return Array.from({ length: 13 }, (_, i) => new Vector3().fromArray((tail as unknown as { p: Float64Array }).p, 3 * i));
  };
  it('turns aside before a wall as a curve does, and stays on its side of it', () => {
    const wall = -0.03;
    const p = alone(
      new Vector3(0, 0.02, 0),
      new Vector3(0.05, 0, -1).normalize(),
      {
        height: () => 0,
        push: (at, _from, r) => at.z < wall + r && ((at.z = wall + r), true),
      },
      1.5,
    );
    expect(sharpest(p)).toBeLessThan(40);
    for (const j of p) expect(j.z).toBeGreaterThan(wall - 0.0005);
  });
  it('hangs down over an edge in a bow and touches the corner without cutting it', () => {
    const h = house(5),
      around = new Around(h.s, h.w),
      nest = h.s.items.find(i => i.kind === 'nestBox')!,
      d = new Doll(),
      n = D.nest,
      fwd = new Vector3(Math.cos(nest.yaw), 0, -Math.sin(nest.yaw));
    d.rt.rat = { ...d.rt.rat, where: 'cage' };
    d.rt.around = around;
    d.rt.body.fwd.copy(fwd);
    d.rt.body.prevFwd.copy(fwd);
    d.rt.body.pos.set(nest.x, nest.y + n.h, nest.z).addScaledVector(fwd, -n.x / 2 + 0.11);
    d.rt.body.prevPos.copy(d.rt.body.pos);
    for (let i = 0; i < 240; i++) d.tick();
    const p = joints(d);
    expect(sharpest(p)).toBeLessThan(40);
    const local = p.map(j => j.clone().sub(new Vector3(nest.x, nest.y, nest.z)));
    for (const j of local) {
      const out = -n.x / 2 - j.dot(fwd);
      if (out < -0.003) expect(j.y).toBeGreaterThan(n.h - 0.003);
    }
  });
});
