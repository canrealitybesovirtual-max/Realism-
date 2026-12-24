import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ADULT, runtime, SCENARIOS, setAct, STAGES, STEP, step, view } from '../lab/anim.drive';
import { makeRng } from '../src/core/rng';
import rigText from '../public/assets/rat/rig.json?raw';
import type { BehaviourId, Morph, RatRuntime, RatView } from '../src/core/types';
import { Around } from '../src/rig/anim/around';
import { BEND, ROOT } from '../src/rig/anim/tail';
import { Animator, type AnimatorOut, type RigInfo } from '../src/rig/animator';
import { D } from '../src/world/kinds';
import { Skin } from './bodykit';
import { house } from './mindkit';

const info = JSON.parse(rigText) as RigInfo;
const FEET = ['fingers_l', 'fingers_r', 'toes_l', 'toes_r'] as const;

class Doll {
  readonly bones: Record<string, THREE.Bone> = {};
  readonly root = new THREE.Group();
  readonly rt: RatRuntime;
  readonly anim: Animator;
  readonly out: AnimatorOut;
  readonly view: RatView;
  constructor(m: Morph = ADULT, seed = 5) {
    for (const j of info.joints) {
      const b = new THREE.Bone();
      b.name = j.name;
      this.bones[j.name] = b;
      (j.parent ? this.bones[j.parent]! : this.root).add(b);
    }
    this.rt = runtime(m);
    this.anim = new Animator(this.bones, info, seed);
    this.out = { morphs: { blinkL: 0, blinkR: 0, breath: 0 }, root: this.root };
    this.view = view(this.root, this.bones);
  }
  tick(partner: RatView | null = null): void {
    this.anim.update(this.rt, 1, STEP, this.out, partner);
  }
  world(bone: string, at?: [number, number, number]): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const j = info.joints.find((k) => k.name === bone)!.at;
    return this.bones[bone]!.localToWorld(at ? new THREE.Vector3(at[0] - j[0], at[1] - j[1], at[2] - j[2]) : new THREE.Vector3());
  }
}
/** Joint angles as the rig states its limits: q = Rx Ry Rz. */
function overLimit(d: Doll): string | null {
  const e = new THREE.Euler();
  for (const [name, l] of Object.entries(info.limits)) {
    e.setFromQuaternion(d.bones[name]!.quaternion, 'XYZ');
    if (/^tail/.test(name)) continue;
    for (const k of ['x', 'y', 'z'] as const)
      if (e[k] < l[k][0] - 0.002 || e[k] > l[k][1] + 0.002)
        return `${name}.${k} = ${e[k].toFixed(3)} outside ${l[k].join('..')}`;
  }
  // The tail has one limit, the same all round: between two links wherever they point. Only at its root it folds further, or it could not lie flat behind a sitting rat.
  const a = d.world('tail1'),
    b = d.world('tail2'),
    was = b.clone().sub(a).normalize();
  if (2 * Math.acos(Math.min(1, Math.abs(d.bones.tail1!.quaternion.w))) > ROOT + 0.01) return 'tail1 folds too far';
  for (let i = 3; i <= 12; i++) {
    a.copy(b);
    const way = b.copy(d.world(`tail${i}`)).clone().sub(a).normalize(),
      bend = Math.acos(Math.min(1, way.dot(was)));
    if (bend > BEND + 0.01) return `tail${i - 1} bends ${bend.toFixed(3)}`;
    was.copy(way);
  }
  return null;
}
function sane(d: Doll): void {
  for (const b of Object.values(d.bones)) {
    const q = b.quaternion;
    if (!Number.isFinite(q.x + q.y + q.z + q.w + b.position.x + b.position.y + b.position.z)) throw new Error(`${b.name} is not a number`);
  }
}

/** Longest drift of any paw between touching down and lifting off, and the order they land in. */
function slide(
  speed: number,
  turn: number,
  seconds: number,
): { worst: number; plants: number; lh: number[]; order: string; over: string | null } {
  const d = new Doll();
  for (let i = 0; i < 40; i++) {
    step(d.rt, 0, 0);
    d.tick();
  }
  setAct(d.rt, 'walk');
  const at: (THREE.Vector3 | null)[] = [null, null, null, null];
  let worst = 0,
    plants = 0,
    order = '',
    over: string | null = null;
  const lh: number[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    step(d.rt, speed, turn);
    d.tick();
    over ??= overLimit(d);
    FEET.forEach((f, k) => {
      if (!d.anim.down[k]) {
        at[k] = null;
        return;
      }
      const p = d.world(f);
      if (!at[k]) {
        at[k] = p.clone();
        if (i) {
          plants++;
          order += 'fFhH'[k];
          if (k === 2) lh.push(i / 60);
        }
      }
      worst = Math.max(worst, p.distanceTo(at[k]!));
    });
  }
  return { worst, plants, lh, order, over };
}

describe('gait', () => {
  it.each([
    [0.1, 0],
    [0.3, 0],
    [0.8, 0],
    [0.12, 1.2],
    [0, 1.5],
    [-0.07, 0],
  ])('paws stay where they are planted at %f m/s, turning %f rad/s', (speed, turn) => {
    const s = slide(speed, turn, 6);
    expect(s.plants).toBeGreaterThan(speed === 0 ? 12 : 20);
    expect(s.worst).toBeLessThan(0.001);
    expect(s.over).toBeNull();
  });
  it('walks in lateral sequence (LH, LF, RH, RF) with a measured rat stride', () => {
    const s = slide(0.2, 0, 6),
      cycle = s.order.slice(6);
    for (let i = 0; i + 1 < cycle.length; i++) expect('hfHF'.indexOf(cycle[i + 1]!)).toBe(('hfHF'.indexOf(cycle[i]!) + 1) % 4);
    const n = s.lh.length - 1,
      period = (s.lh[n]! - s.lh[1]!) / (n - 1);
    expect(period * 0.2).toBeGreaterThan(0.09);
    expect(period * 0.2).toBeLessThan(0.125);
  });
});

describe('behaviours', () => {
  it('never snaps, breaks a joint or goes NaN across 1000 random changes of behaviour, speed, stage and support', () => {
    const rng = makeRng(77),
      ids = [
        ...new Set(
          Object.values(SCENARIOS).map((s) => {
            const r = { a: runtime(), b: runtime() };
            s.start(r);
            return r.a.act.id;
          }),
        ),
      ] as BehaviourId[],
      other = new Doll(),
      stages = Object.values(STAGES);
    let d = new Doll(),
      worst = 0,
      where = '',
      limb = 0,
      limbAt = '';
    const last = new Map<string, THREE.Quaternion>();
    for (let i = 0; i < 20; i++) {
      step(other.rt, 0, 0);
      other.tick();
    }
    for (let n = 0; n < 1000; n++) {
      if (n % 100 === 0) {
        d = new Doll(stages[(n / 100) % stages.length]!, n);
        last.clear();
      }
      const id = rng.pick(ids),
        b = d.rt.body,
        was = d.rt.act.id;
      setAct(d.rt, id, {
        power: rng(),
        side: rng.pick([-1, 0, 1]),
        dur: rng.chance(0.5) ? rng.range(0.5, 4) : Infinity,
        holding: rng.pick([null, 'pellet', 'treat', 'paper']),
        look: rng.chance(0.5)
          ? d.view.root.localToWorld(new THREE.Vector3(rng.range(-0.05, 0.05), rng.range(0, 0.2), rng.range(0.05, 0.18)))
          : null,
      });
      d.rt.mood.fear = rng();
      d.rt.mood.sleepiness = rng();
      b.mode =
        id === 'held'
          ? 'held'
          : id === 'ride'
            ? 'ride'
            : id === 'wheel'
              ? 'wheel'
              : id === 'climb'
                ? 'climb'
                : id === 'jump' && rng.chance(0.5)
                  ? 'air'
                  : 'ground';
      const v = rng.chance(0.5) ? 0 : rng.range(-0.05, 0.9),
        w = rng.chance(0.6) ? 0 : rng.range(-3, 3),
        partner = rng.chance(0.3) ? other.view : null,
        frames = rng.int(4, 40);
      other.rt.body.pos.copy(b.pos).addScaledVector(b.fwd, 0.1);
      other.rt.body.prevPos.copy(other.rt.body.pos);
      other.tick();
      for (let i = 0; i < frames; i++) {
        step(d.rt, v, w);
        d.tick(partner);
        sane(d);
        const over = overLimit(d);
        if (over) throw new Error(`${id}: ${over}`);
        for (const [name, bone] of Object.entries(d.bones)) {
          const q = last.get(name);
          if (!q) {
            last.set(name, bone.quaternion.clone());
            continue;
          }
          const a = q.angleTo(bone.quaternion),
            trunk = /pelvis|spine|neck|head|root|scap/.test(name);
          q.copy(bone.quaternion);
          if (trunk) {
            if (a > worst) {
              worst = a;
              where = `${name} ${a.toFixed(2)} rad in ${id} after ${was}, frame ${i} v ${v.toFixed(2)} w ${w.toFixed(1)} ${d.rt.morph.stage}`;
            }
          } else if (a > limb && !/tail/.test(name)) {
            limb = a;
            limbAt = `${name} ${a.toFixed(2)} rad in ${id} after ${was}, frame ${i} v ${v.toFixed(2)} w ${w.toFixed(1)}  ${d.rt.morph.stage}`;
          }
        }
      }
    }
    expect(worst, where).toBeLessThan(0.35);
    expect(limb, limbAt).toBeLessThan(0.9);
  }, 60000);

  /** Play a scenario and look at it every step once it has settled. */
  function play(name: string, from: number, each: (d: Doll, t: number, other: Doll | null) => void, stage = 'adult'): void {
    const sc = SCENARIOS[name]!,
      d = new Doll(STAGES[stage]!),
      o = sc.partner ? new Doll(STAGES[stage]!, 9) : null,
      s = { a: d.rt, b: o?.rt ?? null };
    const tick = () => {
      d.tick(o?.view ?? null);
      o?.tick(d.view);
    };
    for (let i = 0; i < 60; i++) {
      step(d.rt, 0, 0);
      if (o) step(o.rt, 0, 0);
      tick();
    }
    sc.start(s);
    for (let i = 0; i * STEP < sc.dur; i++) {
      if (sc.run) sc.run(s, i * STEP);
      else step(d.rt, 0, 0);
      if (o) step(o.rt, 0, 0);
      tick();
      if (i * STEP >= from) each(d, i * STEP, o);
    }
  }
  it.each(Object.keys(STAGES))(
    'keeps every joint inside its limits in every behaviour (%s)',
    (stage) => {
      for (const name of Object.keys(SCENARIOS))
        play(
          name,
          0,
          (d, t) => {
            sane(d);
            const over = overLimit(d);
            if (over) throw new Error(`${name} at ${t.toFixed(2)} s: ${over}`);
          },
          stage,
        );
    },
    30000,
  );

  const bite = info.points.bite!.at as [number, number, number],
    hands = ['fingers_l', 'fingers_r'] as const;
  it.each(['drink', 'chew', 'eatBowl'])('%s: the teeth are on the thing', (name) => {
    let near = 0,
      n = 0;
    play(name, 1.2, (d) => {
      n++;
      if (d.world('head', bite).distanceTo(d.rt.act.look!) < 0.009) near++;
    });
    expect(near / n).toBeGreaterThan(name === 'eatBowl' ? 0.35 : name === 'drink' ? 0.7 : 0.85);
  });
  it('eating and washing bring the hands to the mouth', () => {
    for (const name of ['eat', 'eatTreat', 'groomFace']) {
      let best = 1;
      play(name, 1.2, (d) => {
        const m = d.world('head', bite);
        for (const h of hands) best = Math.min(best, d.world(h).distanceTo(m));
      });
      expect(best, name).toBeLessThan(0.014);
    }
  });
  it('sits to wash and to eat: rump and haunches on the ground, hind feet flat', async () => {
    const skin = await Skin.load(),
      low = (names: RegExp): number => {
        let y = 9;
        for (let i = 0; i < skin.count; i++) if (names.test(skin.names[skin.bone[i]!]!)) y = Math.min(y, skin.at[i * 3 + 1]!);
        return y * 1000;
      };
    for (const stage of ['adult', 'senior'])
      for (const id of ['groomFace', 'groomFlank', 'eat'] as const) {
        const d = new Doll(STAGES[stage]!),
          k = d.rt.morph.scale;
        setAct(d.rt, id, { holding: id === 'eat' ? 'pellet' : null });
        for (let i = 0; i < 90; i++) {
          d.rt.act.t += STEP;
          d.tick();
        }
        skin.pose(d);
        const what = `${stage} ${id}`;
        expect(low(/pelvis|tail1$/), `${what}: rump over the floor (mm)`).toBeLessThan(6 * k);
        expect(low(/pelvis|tail1$/), `${what}: rump in the floor (mm)`).toBeGreaterThan(-6 * k);
        expect(low(/toes/), `${what}: toes`).toBeLessThan(2.5);
        expect(low(/femur|tibia/), `${what}: haunches (mm)`).toBeLessThan(9 * k);
        // The whole hind foot carries it, heel to toe, and points forward and a little out.
        for (const [s, side] of [
          ['l', 1],
          ['r', -1],
        ] as const) {
          expect(low(new RegExp(`^foot_${s}$`)), `${what}: ${s} heel over the floor (mm)`).toBeLessThan(2.5 * k);
          const way = d.world(`toes_${s}`).sub(d.world(`foot_${s}`)),
            out = (Math.atan2(way.x * side, way.z) * 180) / Math.PI;
          expect(out, `${what}: ${s} foot turned out (deg)`).toBeGreaterThan(-15);
          expect(out, `${what}: ${s} foot turned out (deg)`).toBeLessThan(40);
        }
      }
  });
  it('a pup of some days lies with its limbs out to the sides of its belly', async () => {
    const skin = await Skin.load(),
      d = new Doll(STAGES['newborn']!);
    setAct(d.rt, 'huddle');
    for (let i = 0; i < 120; i++) {
      d.rt.act.t += STEP;
      d.tick();
    }
    skin.pose(d);
    const wide = (names: RegExp): number => {
      let x = 0;
      for (let i = 0; i < skin.count; i++) if (names.test(skin.names[skin.bone[i]!]!)) x = Math.max(x, Math.abs(skin.at[i * 3]!));
      return x;
    };
    expect(wide(/toes/)).toBeGreaterThan(1.4 * wide(/pelvis|spine/));
    expect(wide(/fingers/)).toBeGreaterThan(0.85 * wide(/pelvis|spine/));
  });
  it('what it eats is seen between its hands, at the mouth', () => {
    const d = new Doll();
    setAct(d.rt, 'eat', { holding: 'pellet' });
    const food = new THREE.Vector3(),
      mouth = new THREE.Vector3();
    let near = 0,
      seen = 0;
    for (let i = 0; i < 480; i++) {
      d.rt.act.t += STEP;
      d.tick();
      if (i < 60) continue;
      const m = d.root.children.find((o) => o instanceof THREE.Mesh)!;
      if (!m?.visible) continue;
      seen++;
      d.root.updateMatrixWorld(true);
      m.getWorldPosition(food);
      mouth.copy(d.world('head', [0, 0.0243, 0.0966]));
      if (food.distanceTo(mouth) < 0.022) near++;
    }
    expect(seen).toBe(420);
    expect(near / seen).toBeGreaterThan(0.6);
  });
  it('comes back onto its feet after a pin as fast as a rat and no faster', () => {
    for (const next of ['idle', 'walk', 'chase', 'sniff'] as const) {
      const d = new Doll(),
        mate = new Doll(ADULT, 9),
        up = new THREE.Vector3(),
        q = new THREE.Quaternion();
      mate.rt.body.pos.set(0, 0, 0.062);
      mate.rt.body.prevPos.copy(mate.rt.body.pos);
      mate.tick();
      setAct(d.rt, 'pinned', { side: 1 });
      let from = -1,
        to = -1;
      for (let i = 0; i < 240; i++) {
        if (i === 150) setAct(d.rt, next, {});
        d.rt.act.t += STEP;
        d.tick(mate.view);
        d.root.updateMatrixWorld(true);
        const y = up.set(0, 1, 0).applyQuaternion(d.bones.spine2!.getWorldQuaternion(q)).y;
        if (y < -0.8) from = i;
        if (to < 0 && i > 150 && y > 0.8) to = i;
      }
      expect((to - from) * STEP, next).toBeGreaterThan(0.24);
      expect((to - from) * STEP, next).toBeLessThan(0.5);
    }
  });
  it('the lever is pressed and the wall is touched by the hands', () => {
    let lever = 1;
    play('pressLever', 0.2, (d) => {
      for (const h of hands)
        lever = Math.min(lever, Math.abs(d.world(h).y - d.rt.act.look!.y) + Math.max(0, d.world(h).distanceTo(d.rt.act.look!) - 0.02));
    });
    expect(lever).toBeLessThan(0.006);
    let wall = 0;
    play('rearWall', 1.8, (d) => {
      for (const h of hands) wall = Math.max(wall, Math.abs(d.world(h).z - d.rt.act.look!.z));
    });
    expect(wall).toBeLessThan(0.016);
  });
  it('sniffs and whisks at the rate rats do, and blinks rarely', () => {
    const w: number[] = [];
    let shut = 0;
    play('sniff', 0.5, (d) => {
      w.push(2 * Math.asin(d.bones.whisk_l!.quaternion.y));
    });
    let peaks = 0;
    const mean = w.reduce((a, b) => a + b, 0) / w.length;
    for (let i = 1; i < w.length; i++) if (w[i - 1]! < mean && w[i]! >= mean) peaks++;
    const hz = peaks / (w.length * STEP);
    expect(hz).toBeGreaterThan(5.5);
    expect(hz).toBeLessThan(12.5);
    const d = new Doll();
    let was = 0;
    for (let i = 0; i < 60 * 60; i++) {
      step(d.rt, 0, 0);
      d.tick();
      const b = d.out.morphs.blinkL;
      if (b > 0.5 && was <= 0.5) shut++;
      was = b;
    }
    expect(shut).toBeGreaterThan(1);
    expect(shut).toBeLessThan(16);
  });
  it('costs little: under 0.15 ms a rat a frame', () => {
    const d = new Doll(),
      o = new Doll();
    setAct(d.rt, 'walk');
    for (let i = 0; i < 3000; i++) {
      step(d.rt, 0.2, 0.3);
      d.tick(o.view);
    }
    let best = 9;
    for (let k = 0; k < 8; k++) {
      const t = performance.now();
      for (let i = 0; i < 400; i++) {
        step(d.rt, 0.2, 0.3);
        d.tick(o.view);
      }
      best = Math.min(best, (performance.now() - t) / 400);
    }
    expect(best).toBeLessThan(0.15);
  });
});

describe('in the cage', () => {
  const h = house(3),
    around = new Around(h.s, h.w),
    item = (kind: string) => h.s.items.find((i) => i.kind === kind)!;
  /** A point in an item's own axes, in the world. */
  const inside = (it: { x: number; y: number; z: number; yaw: number }, x: number, y: number, z: number): THREE.Vector3 =>
    new THREE.Vector3(it.x + x * Math.cos(it.yaw) + z * Math.sin(it.yaw), it.y + y, it.z - x * Math.sin(it.yaw) + z * Math.cos(it.yaw));
  const stand = (d: Doll, p: THREE.Vector3, yaw: number): void => {
    const b = d.rt.body,
      y = around.ground(p.clone(), new THREE.Vector3());
    d.rt.rat = { ...d.rt.rat, where: 'cage' };
    d.rt.around = around;
    if (Number.isFinite(y)) p.y = y;
    b.pos.copy(p);
    b.prevPos.copy(p);
    b.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    b.prevFwd.copy(b.fwd);
  };

  it('knows the walls of the nest box, its doorway and the round floor of the tunnel', () => {
    const nest = item('nestBox'),
      n = D.nest,
      d = new Doll();
    stand(d, inside(nest, 0, 0.02, 0), 0);
    around.enter(d.rt);
    const from = inside(nest, n.holeX, 0.03, 0.05),
      wall = inside(nest, -n.x / 2, 0.03, 0),
      door = inside(nest, n.holeX, 0.03, n.z / 2);
    expect(around.push(door, from, 0.01)).toBe(false);
    const was = wall.clone();
    expect(around.push(wall, from, 0.01)).toBe(true);
    expect(wall.distanceTo(from)).toBeLessThan(was.distanceTo(from));
    expect(wall.distanceTo(was)).toBeCloseTo(0.01 + n.t, 3);
    const tunnel = item('tunnel'),
      slope = new THREE.Vector3();
    stand(d, inside(tunnel, 0, D.tunnel.r - D.tunnel.inner, 0), tunnel.yaw);
    around.enter(d.rt);
    const y = around.ground(inside(tunnel, 0.02, 0.01, 0.05), slope);
    expect(y - tunnel.y - D.tunnel.r).toBeCloseTo(-Math.sqrt(D.tunnel.inner ** 2 - 0.02 ** 2), 4);
    expect(slope.length()).toBeCloseTo(1, 5);
    expect(slope.dot(inside(tunnel, 1, 0, 0).sub(inside(tunnel, 0, 0, 0)))).toBeLessThan(-0.3);
  });
  it('lies along a tunnel it is too long to lie across, and keeps its paws on the curved floor', () => {
    const tunnel = item('tunnel'),
      d = new Doll(),
      axis = inside(tunnel, 0, 0, 1).sub(inside(tunnel, 0, 0, 0)),
      slope = new THREE.Vector3();
    stand(d, inside(tunnel, 0, D.tunnel.r - D.tunnel.inner, 0), tunnel.yaw + 1.1);
    for (let i = 0; i < 180; i++) {
      step(d.rt, 0, 0);
      d.tick();
      sane(d);
    }
    expect(Math.abs(new THREE.Vector3(0, 0, 1).applyQuaternion(d.root.quaternion).dot(axis))).toBeGreaterThan(0.9);
    around.enter(d.rt);
    FEET.forEach((f, i) => {
      const p = d.world(f),
        y = around.ground(p.clone(), slope);
      if (d.anim.down[i]) expect(Math.abs(p.y - y)).toBeLessThan(0.0075);
    });
  });
  it('keeps trunk and tail on its own side of a wall it stands or turns beside', () => {
    const nest = item('nestBox'),
      bones = ['pelvis', 'spine2', 'spine4', 'head', ...Array.from({ length: 11 }, (_, i) => `tail${i + 2}`)];
    for (const yaw of [1.1, 1.6, 2.1, 4.2, 4.7, 5.2]) {
      const d = new Doll();
      stand(d, inside(nest, -0.05, 0.012, -0.005), nest.yaw + yaw);
      for (let i = 0; i < 150; i++) {
        step(d.rt, 0, 0);
        d.tick();
      }
      for (const b of bones) {
        const p = d.world(b).sub(new THREE.Vector3(nest.x, nest.y, nest.z)),
          c = Math.cos(nest.yaw),
          s = Math.sin(nest.yaw);
        expect(Math.abs(p.x * c - p.z * s), `${b} at ${yaw}`).toBeLessThan(D.nest.x / 2 - 0.002);
        expect(p.x * s + p.z * c, `${b} at ${yaw}`).toBeGreaterThan(-D.nest.z / 2 + 0.002);
      }
    }
  });
  it('steps out of the wheel with its paws under it, however far it ran', () => {
    const d = new Doll();
    d.rt.body.mode = 'wheel';
    setAct(d.rt, 'wheel');
    for (let i = 0; i < 600; i++) {
      step(d.rt, 0, 0);
      d.rt.body.speed = 0.8;
      d.tick();
    }
    d.rt.body.mode = 'ground';
    d.rt.body.speed = 0;
    setAct(d.rt, 'idle');
    for (let i = 0; i < 5; i++) {
      step(d.rt, 0, 0);
      d.tick();
    }
    for (const f of FEET) expect(d.world(f).distanceTo(d.root.position)).toBeLessThan(0.12);
  });
});
