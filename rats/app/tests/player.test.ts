import mapJson from '../public/assets/room/map.json';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { Minds, RoomMap } from '../src/core/types';
import { BODY_R, insideOutline, planOf, room, slide, standable } from '../src/player/collide';
import { Limb, POINT } from '../src/player/hand/limb';
import type { Arm } from '../src/player/hand/model';
import { CageSpace, DOOR, WALL } from '../src/player/reach';
import { Lean, type Needs } from '../src/player/lean';
import { facing, introView, mazeView, Rig, SEATS, wrap, type View } from '../src/player/rig';
import type { Shot } from '../src/player/watching';
import { Walker } from '../src/player/walk';
import { CAGE, cageTop } from '../src/world/kinds';
import { dist3 } from '../src/world/shapes';

const map = mapJson as unknown as RoomMap,
  plan = planOf(map),
  solid = map.boxes.filter(b => b.solid && b.max[1] > 0.12 && b.min[1] < 1.7),
  NO_CARD = { right: 0, bottom: 0 };

describe('walking', () => {
  it('10,000 random walks stay in the room and out of the furniture', () => {
    const rng = makeRng(3);
    let least = Infinity,
      moved = 0;
    for (let w = 0; w < 10000; w++) {
      const p = standable(plan, rng.range(-3.4, 1.3), rng.range(-1.8, 1.6));
      let a = rng.range(0, 7);
      for (let i = 0; i < 40; i++) {
        a += rng.gauss(0, 0.5);
        const d = rng.chance(0.03) ? rng.range(0.2, 0.9) : rng.range(0, 0.06),
          x = p.x,
          z = p.z;
        slide(plan, p, Math.cos(a) * d, Math.sin(a) * d);
        moved += Math.hypot(p.x - x, p.z - z);
        if (Math.hypot(p.x - x, p.z - z) > d + 2 * BODY_R) throw new Error('thrown across the room');
      }
      least = Math.min(least, room(plan, p.x, p.z));
      expect(insideOutline(plan, p.x, p.z)).toBe(true);
      for (const b of solid) if (p.x > b.min[0] && p.x < b.max[0] && p.z > b.min[2] && p.z < b.max[2]) throw new Error(`inside ${b.name}`);
    }
    expect(least).toBeGreaterThan(BODY_R - 2e-3);
    expect(moved).toBeGreaterThan(5000);
  }, 30000);

  it('slides along a wall instead of sticking, without trembling', () => {
    // Pushing slantwise into the long side of the bed.
    const p = standable(plan, 0.3, 0.45),
      z0 = p.z;
    let last = p.x,
      back = 0;
    for (let i = 0; i < 60; i++) {
      slide(plan, p, -0.015, -0.015);
      if (p.x > last + 1e-9) back++;
      last = p.x;
    }
    expect(back).toBe(0);
    expect(p.x).toBeLessThan(-0.4);
    expect(p.z).toBeLessThanOrEqual(z0 + 1e-6);
    const q = { ...p };
    for (let i = 0; i < 50; i++) slide(plan, p, 0, -0.02);
    expect(Math.abs(p.x - q.x)).toBeLessThan(1e-6);
  });

  it('reaches every place that matters', () => {
    // Flood fill at the body's own width: cage, desk, bed, stool, maze board, wardrobe alcove and the room door.
    const step = 0.05,
      seen = new Set<string>(),
      start = standable(plan, -1.5, 0.6),
      todo = [[0, 0]];
    const at = (i: number, j: number): [number, number] => [start.x + i * step, start.z + j * step];
    seen.add('0,0');
    while (todo.length) {
      const [i, j] = todo.pop()!;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const k = `${i! + a!},${j! + b!}`,
          [x, z] = at(i! + a!, j! + b!);
        if (!seen.has(k) && room(plan, x, z) >= BODY_R) {
          seen.add(k);
          todo.push([i! + a!, j! + b!]);
        }
      }
    }
    const near = (x: number, z: number): number => {
      let d = 9;
      for (const k of seen) {
        const [i, j] = k.split(',').map(Number),
          [u, v] = at(i!, j!);
        d = Math.min(d, Math.hypot(u - x, v - z));
      }
      return d;
    };
    for (const [x, z, max] of [
      [-1.7, 0.45, 0.35],
      [-2.2, -1.2, 0.8],
      [-1.35, -0.6, 0.35],
      [-0.36, 0.825, 0.75],
      [0.9, 1.3, 0.45],
      [-3.2, 1.3, 0.4],
    ] as const)
      expect(near(x, z), `${x}, ${z}`).toBeLessThan(max);
  });
});

describe('the camera', () => {
  const state = newGame(1),
    { housing } = state,
    space = new CageSpace(),
    shot: Shot = {
      at: new Vector3(-2.5, 0.86, 0.3),
      facing: new Vector3(0, 0, 1),
      width: 0.2,
      height: 0.07,
      pace: 0,
      hidden: false,
      chosen: false,
      others: [],
    },
    needs: Needs = { hands: false, whole: false, still: false, arm: null, side: 0 },
    eye = new Vector3(),
    at = new Vector3(),
    S = 1 / 60;
  space.sync(1, state);
  /** What each mode asks for; the laptop view is where the stage puts it, in front of the desk. */
  const views: Record<string, (v: View, t: number) => void> = {
    walk: v => {
      facing(v, eye.set(-1.5, 1.62, 0.6), at.set(-2.55, 1, 0.42));
      v.fov = 62;
    },
    corner: v => {
      facing(v, eye.set(0.9, 1.62, -1.5), at.set(1.6, 1.2, 0.4));
      v.fov = 62;
    },
    lean: v => {
      lean.update(S, housing, shot, space.boxes, needs, NO_CARD, 16 / 9);
      lean.view(v, 16 / 9);
    },
    sit: v => {
      const s = SEATS.bed;
      facing(v, eye.set(s.x, s.y, s.z), at.set(s.lookX, s.lookY, s.lookZ));
      v.fov = 62;
    },
    stool: v => {
      const s = SEATS.stool;
      facing(v, eye.set(s.x, s.y, s.z), at.set(s.lookX, s.lookY, s.lookZ));
      v.fov = 62;
    },
    laptop: v => {
      facing(v, eye.set(-2.38, 0.98, -1.46), at.set(-2.62, 0.86, -1.62));
      v.fov = 34;
    },
    maze: v => mazeView(v, 16 / 9),
    intro: (v, t) => introView(v, t, 16 / 9, false),
  };
  const lean = new Lean(),
    names = Object.keys(views),
    inCage = (v: View): boolean => v.x > CAGE.x0 && v.x < CAGE.x1 && v.z > CAGE.z0 && v.z < CAGE.z1 && v.y > CAGE.y && v.y < cageTop(housing);
  const fly = (rig: Rig, camera: PerspectiveCamera, mode: string, seconds: number, clock: { t: number }): void => {
    for (let i = 0; i < seconds / S; i++) {
      clock.t += S;
      const was = { ...rig.now };
      views[mode]!(rig.want, clock.t);
      if (!i) rig.begin(false);
      rig.update(S, camera, housing, mode === 'lean');
      const n = rig.now;
      // Nothing jumps: at most 5 m/s, 200 degrees a second, 150 degrees of zoom a second, and never through the wire.
      expect(Math.hypot(n.x - was.x, n.y - was.y, n.z - was.z)).toBeLessThan(5 * S);
      expect(Math.abs(wrap(n.yaw - was.yaw)) + Math.abs(n.pitch - was.pitch)).toBeLessThan(3.5 * S);
      expect(Math.abs(n.fov - was.fov)).toBeLessThan(150 * S);
      expect(inCage(n)).toBe(false);
      expect(camera.rotation.z).toBe(0);
    }
  };
  const start = (): [Rig, PerspectiveCamera, { t: number }] => {
    const rig = new Rig(),
      camera = new PerspectiveCamera();
    views.walk!(rig.want, 0);
    rig.update(S, camera, housing);
    return [rig, camera, { t: 0 }];
  };

  it('goes smoothly from every mode to every other', () => {
    for (const a of names)
      for (const b of names) {
        const [rig, camera, clock] = start();
        fly(rig, camera, a, 2.3, clock);
        fly(rig, camera, b, 2.3, clock);
        const w = rig.want,
          n = rig.now;
        expect(rig.arrived).toBe(1);
        expect(Math.hypot(n.x - w.x, n.y - w.y, n.z - w.z), `${a} to ${b}`).toBeLessThan(1e-9);
        expect(Math.abs(wrap(n.yaw - w.yaw))).toBeLessThan(1e-9);
      }
  });
  it('can change its mind at any moment', () => {
    const rng = makeRng(11),
      [rig, camera, clock] = start();
    for (let i = 0; i < 300; i++) fly(rig, camera, rng.pick(names), rng.range(0.05, 1.4), clock);
  });
  it('follows a rat all over the cage without swinging, losing it or touching anything', () => {
    for (const aspect of [16 / 9, 4 / 3, 0.46])
      for (const chosen of [false, true]) {
        const l = new Lean(),
          rng = makeRng(17),
          v: View = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 },
          camera = new PerspectiveCamera(),
          to = new Vector3(),
          seen = new Vector3(),
          s: Shot = { ...shot, at: new Vector3(-2.5, 0.85, 0.3), facing: new Vector3(0, 0, 1), chosen, others: [] };
        s.others.push(s.at);
        let turn = 0,
          travel = 0,
          lost = 0,
          frames = 0;
        l.enter(0.45);
        for (let leg = 0; leg < 40; leg++) {
          to.set(rng.range(CAGE.x0 + 0.05, CAGE.x1 - 0.04), rng.chance(0.2) ? rng.range(0.9, 1.15) : 0.85, rng.range(CAGE.z0 + 0.05, CAGE.z1 - 0.05));
          const pace = rng.range(0.1, 0.45);
          for (let i = 0; i < 240; i++) {
            seen.subVectors(to, s.at);
            const d = seen.length();
            if (d > 0.01) {
              s.at.addScaledVector(seen, Math.min(1, (pace * S) / d));
              s.facing.set(seen.x, 0, seen.z).normalize();
            }
            s.pace = d > 0.01 ? pace / 0.5 : 0;
            const was = { ...v };
            l.update(S, housing, s, space.boxes, needs, NO_CARD, aspect);
            l.view(v, aspect);
            expect(v.x).toBeGreaterThanOrEqual(CAGE.x1);
            for (const b of space.boxes) expect(dist3(b, v.x, v.y, v.z)).toBeGreaterThan(-0.001);
            expect(s.at.distanceTo(seen.set(v.x, v.y, v.z))).toBeGreaterThan(0.09);
            if (!frames++) continue;
            turn = Math.max(turn, Math.hypot(wrap(v.yaw - was.yaw), v.pitch - was.pitch) / S);
            travel = Math.max(travel, Math.hypot(v.x - was.x, v.y - was.y, v.z - was.z) / S);
            camera.position.set(v.x, v.y, v.z);
            camera.rotation.set(v.pitch, v.yaw, 0, 'YXZ');
            camera.fov = v.fov;
            camera.aspect = aspect;
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld();
            seen.copy(s.at).project(camera);
            if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1) lost++;
          }
        }
        expect(turn).toBeLessThan(1.2);
        expect(travel).toBeLessThan(0.8);
        expect(lost / frames).toBeLessThan(0.05);
      }
  }, 30000);
  it('keeps what one looks at in its place while bending down and rising', () => {
    const w = new Walker(map, makeBus()),
      minds = { runtimes: new Map() } as unknown as Minds,
      target = new Vector3(-0.9, 0.46, -0.3),
      e = new Vector3();
    w.stand(-1.5, -0.3);
    w.yaw = -Math.PI / 2;
    const angle = (): number => {
      w.eye(e, true);
      return Math.atan2(target.y - e.y, Math.hypot(target.x - e.x, target.z - e.z)) - w.pitch;
    };
    w.pitch = angle() + 0.05;
    const a = angle();
    let low = 9;
    for (let i = 0; i < 240; i++) {
      w.move(S, { x: 0, z: 0, hurry: false, low: false, laden: false, eye: i < 120 ? 0.95 : 0, watch: target }, minds);
      low = Math.min(low, w.height);
      expect(Math.abs(angle() - a)).toBeLessThan(1e-3);
    }
    expect(low).toBeLessThan(0.97);
    expect(w.height).toBeCloseTo(1.62, 2);
  });
});

describe('a hand in the cage', () => {
  it('only ever goes in and out through the open door', () => {
    const state = newGame(1),
      space = new CageSpace(),
      rng = makeRng(5),
      camera = new PerspectiveCamera();
    space.sync(1, state);
    camera.position.set(-1.45, 1.42, 0.45);
    camera.rotation.set(-0.4, Math.PI / 2, 0, 'YXZ');
    camera.updateMatrixWorld();
    const elbow = new Vector3(),
      tip = new Vector3(),
      arm = {
        root: { visible: false },
        bend() {
          /* no fingers here */
        },
        place(_a: Vector3, _t: unknown, e: Vector3) {
          elbow.copy(e);
        },
      } as unknown as Arm;
    let deepest = 9,
      crossings = 0,
      jump = 0,
      hits = 0;
    const old = new Vector3();
    for (const side of [1, -1] as const) {
      const l = new Limb(arm, side),
        goal = new Vector3();
      for (let n = 0; n < 160; n++) {
        const local = rng.chance(0.5) ? POINT.pads : POINT.palm,
          out = rng.chance(0.25),
          rest = !out && rng.chance(0.15);
        goal.set(
          rng.range(CAGE.x0 + 0.06, CAGE.x1 - 0.04),
          rng.range(space.floor + 0.01, space.floor + 0.3),
          rng.range(CAGE.z0 + 0.05, CAGE.z1 - 0.05),
        );
        for (let i = 0, m = rng.int(8, 110); i < m; i++) {
          if (rest) l.rest();
          else if (out) l.to(tip.set(-1.85, 1.1, 0.45 + 0.2 * side), POINT.palm, new Vector3(-1, 0, 0), new Vector3(0, 1, 0));
          else l.into(space, goal, local);
          const seen = l.shown;
          old.copy(l.at);
          l.update(1 / 60, camera, space);
          if (!l.shown) continue;
          if (seen) jump = Math.max(jump, old.distanceTo(l.at));
          l.point(new Vector3(-0.02, -0.01, -0.17), tip);
          deepest = Math.min(deepest, l.at.x);
          for (const [a, b] of [
            [l.at, tip],
            [l.at, elbow],
          ] as const)
            if ((a.x - WALL) * (b.x - WALL) < 0) {
              crossings++;
              const k = (WALL - a.x) / (b.x - a.x),
                p = a.clone().lerp(b, k);
              if (p.z < DOOR.z0 || p.z > DOOR.z1 || p.y < DOOR.y0 || p.y > DOOR.y1) hits++;
            }
        }
      }
    }
    expect(crossings).toBeGreaterThan(5000);
    expect(deepest).toBeLessThan(CAGE.x0 + 0.35);
    expect(hits).toBe(0);
    expect(jump).toBeLessThan(0.05);
  });
});
