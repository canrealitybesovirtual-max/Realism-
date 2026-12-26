import mapJson from '../public/assets/room/map.json';
import { PerspectiveCamera, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { Minds, RatView, RoomMap } from '../src/core/types';
import { BODY_R, insideOutline, planOf, room, slide, standable } from '../src/player/collide';
import { Limb, POINT } from '../src/player/hand/limb';
import type { Arm } from '../src/player/hand/model';
import { CageSpace, DOOR, WALL, wayOut } from '../src/player/reach';
import { Lean, type Needs } from '../src/player/lean';
import { facing, introView, mazeView, Rig, SEATS, wrap, type View } from '../src/player/rig';
import { PARTS, Sight, partsOf } from '../src/player/sight';
import { Watching, type Shot } from '../src/player/watching';
import { RealArm } from './handkit';
import { house } from './mindkit';
import { Walker } from '../src/player/walk';
import { CAGE, D, cageTop } from '../src/world/kinds';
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
      [-1.7, CAGE.z, 0.35],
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
      at: new Vector3(-2.5, 0.86, CAGE.z - 0.15),
      facing: new Vector3(0, 0, 1),
      width: 0.2,
      height: 0.07,
      pace: 0,
      leap: false,
      hidden: false,
      empty: false,
      parts: PARTS.map(() => new Vector3(-2.5, 0.87, CAGE.z - 0.15)),
      chosen: false,
      others: [],
    },
    needs: Needs = { hands: false, whole: false, still: false, hold: false, arm: null, side: 0, held: null, by: 1, nest: null },
    eye = new Vector3(),
    at = new Vector3(),
    S = 1 / 60;
  const sight = new Sight();
  space.sync(1, state);
  sight.sync(space);
  /** What each mode asks for; the laptop view is where the stage puts it, in front of the desk. */
  const views: Record<string, (v: View, t: number) => void> = {
    walk: v => {
      facing(v, eye.set(-1.5, 1.62, CAGE.z + 0.15), at.set(-2.55, 1, CAGE.z - 0.03));
      v.fov = 62;
    },
    corner: v => {
      facing(v, eye.set(0.9, 1.62, -1.5), at.set(1.6, 1.2, 0.4));
      v.fov = 62;
    },
    lean: v => {
      lean.update(S, housing, shot, sight, needs, NO_CARD, 16 / 9);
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
  const fly = (rig: Rig, camera: PerspectiveCamera, mode: string, seconds: number, clock: { t: number }, off = true): void => {
    for (let i = 0; i < seconds / S; i++) {
      clock.t += S;
      const was = { ...rig.now };
      views[mode]!(rig.want, clock.t);
      if (!i && off) rig.begin(false);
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
  it('is turned round softly by that, never stopped dead', () => {
    const rng = makeRng(12),
      [rig, camera, clock] = start();
    let turn = 0,
      go = 0,
      most = 0,
      jolt = 0;
    for (let i = 0; i < 400; i++) {
      const mode = rng.pick(names);
      for (let k = 0, n = rng.int(4, 70); k < n; k++) {
        const { x, z, yaw } = rig.now;
        fly(rig, camera, mode, S, clock, !k);
        const t = wrap(rig.now.yaw - yaw),
          v = Math.hypot(rig.now.x - x, rig.now.z - z);
        most = Math.max(most, Math.abs(t - turn));
        jolt = Math.max(jolt, Math.abs(v - go) / S);
        turn = t;
        go = v;
      }
    }
    // Radians a frame from one frame to the next, and metres a second.
    expect(most).toBeLessThan(0.012);
    expect(jolt).toBeLessThan(1.2);
  });
  it('gives way beside the cage as softly at its back as at its front', () => {
    for (let z = 0.76; z < 0.95; z += 0.02)
      for (const y of [0.92, 1.3, 1.62]) {
        const [rig, camera] = start();
        views.walk!(rig.want, 0);
        Object.assign(rig.want, { x: -1.9, y, z });
        rig.update(S, camera, housing);
        for (let x = -1.9; x > -3.2; x -= 0.02) {
          const was = rig.now.x;
          rig.want.x = x;
          rig.update(S, camera, housing);
          expect(Math.abs(rig.now.x - was), `${x.toFixed(2)}, ${y}, ${z.toFixed(2)}`).toBeLessThan(0.028);
        }
      }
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
          s: Shot = {
            ...shot,
            at: new Vector3(-2.5, 0.85, CAGE.z - 0.15),
            facing: new Vector3(0, 0, 1),
            chosen,
            others: [],
            parts: PARTS.map(() => new Vector3()),
          };
        s.others.push(s.at);
        let turn = 0,
          travel = 0,
          lost = 0,
          frames = 0;
        l.enter(CAGE.z);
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
            for (const p of s.parts) p.copy(s.at);
            s.pace = d > 0.01 ? pace / 0.5 : 0;
            const was = { ...v };
            l.update(S, housing, s, sight, needs, NO_CARD, aspect);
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
  /** Views of living rats without pictures: where head and nose would be. */
  const stand = (minds: Minds): ReadonlyMap<string, RatView> => {
    const out = new Map<string, RatView>();
    for (const [id, rt] of minds.runtimes) {
      const parts = PARTS.map(() => new Vector3()),
        part = (i: number) => (o: Vector3) => {
          partsOf(rt, undefined, parts);
          return o.copy(parts[i]!);
        };
      out.set(id, { headPos: part(0), mouthPos: part(1) } as unknown as RatView);
    }
    return out;
  };
  it('shows a living rat in plain sight and does not wander about', () => {
    const camera = new PerspectiveCamera(),
      p = new Vector3();
    for (const [seed, hour] of [
      [1, 17.5],
      [2, 21],
      [3, 10],
      [4, 18],
    ] as const) {
      const h = house(seed, s => {
        s.time.bio = hour * 3600;
      });
      // They come to life with the first step.
      h.run(S);
      const views = stand(h.minds),
        cage = new CageSpace(),
        look = new Sight(),
        w = new Watching(),
        l = new Lean(),
        v: View = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 },
        from = new Vector3(-1.7, 1.2, CAGE.z + 0.05);
      l.enter(CAGE.z + 0.55);
      w.reset();
      let all = 0,
        clear = 0,
        framed = 0,
        changes = 0,
        travel = 0,
        who: string | null = null;
      h.run(
        120,
        t => {
          cage.sync(1, h.s);
          look.sync(cage);
          w.update(S, h.minds, views, look, from, cage.top, null, false);
          l.update(S, h.s.housing, w.shot, look, needs, NO_CARD, 1.6);
          l.view(v, 1.6);
          travel += t ? from.distanceTo(p.set(v.x, v.y, v.z)) : 0;
          from.set(v.x, v.y, v.z);
          if (w.who !== who) changes++;
          who = w.who;
          if (t < 3 || w.shot.empty) return;
          all++;
          if (look.share(from, w.shot.parts, w.shot.others) > 0.45) clear++;
          camera.position.copy(from);
          camera.rotation.set(v.pitch, v.yaw, 0, 'YXZ');
          camera.fov = v.fov;
          camera.aspect = 1.6;
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();
          p.copy(w.shot.parts[0]!).project(camera);
          if (Math.abs(p.x) < 0.92 && Math.abs(p.y) < 0.92) framed++;
        },
        10,
      );
      expect(clear / all, `${hour} h`).toBeGreaterThan(0.92);
      expect(framed / all, `${hour} h`).toBeGreaterThan(0.92);
      expect(changes).toBeLessThan(14);
      expect(travel).toBeLessThan(14);
    }
  }, 60000);
  it('shows the whole cage when they are all in hiding, and the doorway of one that is chosen', () => {
    const h = house(1);
    h.run(S);
    const views = stand(h.minds),
      cage = new CageSpace(),
      look = new Sight(),
      w = new Watching(),
      l = new Lean(),
      v: View = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 0 },
      from = new Vector3(-1.7, 1.2, CAGE.z + 0.05),
      way = new Vector3(),
      door = new Vector3();
    cage.sync(1, h.s);
    look.sync(cage);
    const box = cage.placed.find(o => o.kind === 'nestBox')!,
      see = (seconds: number, chosen: string | null): void => {
        for (let i = 0; i < seconds * 60; i++) {
          w.update(S, h.minds, views, look, from, cage.top, chosen, !!chosen);
          l.update(S, h.s.housing, w.shot, look, needs, NO_CARD, 1.6);
          l.view(v, 1.6);
          from.set(v.x, v.y, v.z);
        }
      },
      put = (x: number, z: number): void => {
        for (const rt of h.minds.runtimes.values()) {
          rt.body.pos.set(box.x + x * Math.cos(box.yaw) + z * Math.sin(box.yaw), box.y + 0.01, box.z - x * Math.sin(box.yaw) + z * Math.cos(box.yaw));
          rt.body.fwd.set(-Math.cos(box.yaw), 0, Math.sin(box.yaw));
        }
      };
    // Out in the open before the box, then in its far corner.
    put(0.055, 0.19);
    l.enter(CAGE.z + 0.55);
    w.reset();
    see(4, null);
    expect(w.shot.empty).toBe(false);
    put(-0.04, -0.03);
    see(12, null);
    expect(w.shot.empty).toBe(true);
    // The picture is a metre wide and taken from outside, a step back.
    expect(v.x).toBeGreaterThan(CAGE.x1 + 0.3);
    const id = [...h.minds.runtimes.keys()][0]!;
    see(8, id);
    expect(w.shot.hidden).toBe(true);
    expect(look.mouth(h.minds.runtimes.get(id)!.body.pos, door, way)).toBe(true);
    expect(w.shot.at.distanceTo(door)).toBeLessThan(1e-6);
    expect(look.blocked(from, door.addScaledVector(way, 0.01))).toBe(false);
    // Out again: the view comes back.
    put(0.055, 0.19);
    see(5, null);
    expect(w.shot.empty).toBe(false);
    expect(look.share(from, w.shot.parts)).toBeGreaterThan(0.45);
  });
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
    camera.position.set(-1.45, 1.42, CAGE.z);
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
          else if (out) l.to(tip.set(-1.85, 1.1, CAGE.z + 0.2 * side), POINT.palm, new Vector3(-1, 0, 0), new Vector3(0, 1, 0));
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
  }, 30000);

  it('goes down when there is nothing for it to do, however near the wire the eyes are', () => {
    const space = new CageSpace(),
      camera = new PerspectiveCamera(),
      arm = { root: { visible: false }, bend: () => {}, place: () => {} } as unknown as Arm;
    space.sync(1, newGame(1));
    for (const x of [0.03, 0.1, 0.25, 0.6])
      for (const yaw of [0.6, Math.PI / 2, 2.5])
        for (const pitch of [0, -0.5, -1.2])
          for (const side of [1, -1] as const) {
            camera.position.set(WALL + x, 1.2, CAGE.z);
            camera.rotation.set(pitch, yaw, 0, 'YXZ');
            camera.updateMatrixWorld();
            const l = new Limb(arm, side);
            l.to(new Vector3(WALL + 0.35, 1.05, CAGE.z), POINT.palm, new Vector3(-1, 0, 0), new Vector3(0, 1, 0));
            for (let i = 0; i < 60; i++) l.update(1 / 60, camera, space);
            l.rest();
            for (let i = 0; i < 180; i++) l.update(1 / 60, camera, space);
            expect([x, yaw, pitch, side, l.shown]).toEqual([x, yaw, pitch, side, false]);
          }
  });

  it('that slides along the front in a hurry goes back over the front, not up over the top', () => {
    const top = 1.2,
      moved = new Vector3(-0.036, 0.005, 0.036),
      p = new Vector3(WALL - 0.006, top + 0.01, CAGE.z1 - 0.2);
    // 3 cm deep behind the front, 2 cm under the top: it came over the front.
    const n = wayOut(p, 0.025, top, new Vector3(), moved);
    expect(n.x).toBeCloseTo(0.031, 6);
    expect(n.y).toBe(0);
    // One that is simply there takes the shortest way.
    expect(wayOut(p, 0.025, top, new Vector3()).y).toBeCloseTo(0.015, 6);
  });
  it('goes into an open nest box over its walls, and out again', () => {
    const state = newGame(1),
      box = state.items.find(i => i.kind === 'nestBox')!,
      space = new CageSpace(),
      camera = new PerspectiveCamera(),
      elbow = new Vector3(),
      tip = new Vector3(),
      at = new Vector3(),
      arm = {
        root: { visible: false },
        bend: () => undefined,
        place: (_a: Vector3, _t: unknown, e: Vector3) => void elbow.copy(e),
      } as unknown as Arm;
    box.lid = true;
    space.sync(1, state);
    camera.position.set(-1.6, 1.4, CAGE.z);
    camera.rotation.set(-0.4, Math.PI / 2, 0, 'YXZ');
    camera.updateMatrixWorld();
    const rim = box.y + D.nest.h;
    for (const [dx, dz] of [
      [0, 0],
      [0.02, 0.05],
      [-0.03, -0.05],
    ] as const) {
      const l = new Limb(arm, 1),
        goal = new Vector3(box.x + dx, box.y + 0.05, box.z + dz);
      let over = 9;
      for (let i = 0; i < 480; i++) {
        if (i < 240) l.into(space, goal, POINT.pads);
        else l.rest();
        l.update(1 / 60, camera, space);
        if (!l.shown) continue;
        if (i === 239) expect(l.point(POINT.pads, tip).distanceTo(goal)).toBeLessThan(0.02);
        l.point(new Vector3(-0.02, -0.01, -0.13), tip);
        for (const to of [tip, elbow])
          for (let k = 0; k <= 20; k++) {
            at.lerpVectors(l.at, to, k / 20);
            // (The front of the box looks into the room: its long side lies along z.)
            const x = Math.abs(at.z - box.z) - D.nest.x / 2,
              z = Math.abs(at.x - box.x) - D.nest.z / 2;
            if (Math.max(x, z) < 0 && Math.max(x, z) > -D.nest.t) over = Math.min(over, at.y - rim);
          }
      }
      expect(l.shown).toBe(false);
      expect(over).toBeGreaterThan(0);
    }
  });

  it('holds out a treat without lying across the picture', () => {
    const state = newGame(1),
      space = new CageSpace(),
      sight = new Sight(),
      UP = new Vector3(0, 1, 0),
      line = new Ray(),
      a = new Vector3(),
      b = new Vector3(),
      covers: number[] = [],
      over: number[] = [];
    state.housing.doorOpen = true;
    space.sync(1, state);
    sight.sync(space);
    for (const z of [0.12, 0.35, 0.65, 0.88])
      for (const yaw of [0, Math.PI / 2, Math.PI]) {
        const cam = new PerspectiveCamera(50, 1.77, 0.02, 20),
          lean = new Lean(),
          elbow = new Vector3(),
          shoulder = new Vector3(),
          arm = {
            root: { visible: false },
            bend() {
              /* no fingers here */
            },
            place(_at: Vector3, _turn: unknown, e: Vector3, s: Vector3) {
              elbow.copy(e);
              shoulder.copy(s);
            },
          } as unknown as Arm,
          fwd = new Vector3(Math.sin(yaw), 0, Math.cos(yaw)),
          pos = new Vector3(CAGE.x1 - 0.3, space.floor, CAGE.z0 + z * (CAGE.z1 - CAGE.z0)),
          parts = [0.02, 0.045, -0.015, -0.06, -0.1].map(l =>
            pos
              .clone()
              .addScaledVector(fwd, l)
              .setY(space.floor + 0.04),
          ),
          at = parts[2]!,
          shot: Shot = {
            at,
            facing: fwd,
            width: 0.2,
            height: 0.07,
            pace: 0,
            leap: false,
            hidden: false,
            empty: false,
            parts,
            chosen: false,
            others: [],
          },
          treat = parts[1]!.clone().addScaledVector(fwd, 0.03),
          forearm = { hand: new Vector3(), tip: new Vector3(), wrist: new Vector3(), door: new Vector3(), side: 1, there: false },
          asks: Needs = { hands: true, whole: false, still: false, hold: true, arm: null, side: 0, held: null, by: 1, nest: null },
          view: View = { x: 0, y: 0, z: 0, yaw: Math.PI / 2, pitch: 0, fov: 50 };
        let hand = new Limb(arm, 1);
        lean.enter(CAGE.z);
        for (let i = 0; i < 480; i++) {
          // The hand on whose side the door is.
          const dx = WALL - view.x,
            dz = (DOOR.z0 + DOOR.z1) / 2 - view.z,
            right = (dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw)) / Math.hypot(dx, dz);
          if (i && right * hand.side < -0.3) hand = new Limb(arm, hand.side === 1 ? -1 : 1);
          hand.into(space, treat, POINT.pinch, UP, 0.24);
          asks.arm = hand.shown ? forearm : null;
          hand.point(POINT.palm, forearm.hand);
          hand.point(POINT.pinch, forearm.tip);
          forearm.wrist.copy(hand.at);
          forearm.door.copy(hand.goal.via);
          forearm.side = hand.side;
          forearm.there = hand.gap < 0.05;
          lean.update(1 / 60, state.housing, shot, sight, asks, NO_CARD, 1.77);
          lean.view(view, 1.77);
          cam.position.set(view.x, view.y, view.z);
          cam.rotation.set(view.pitch, view.yaw, 0, 'YXZ');
          cam.fov = view.fov;
          cam.updateProjectionMatrix();
          cam.updateMatrixWorld();
          hand.update(1 / 60, cam, space);
        }
        const hidden = (to: Vector3, far: number): boolean => {
          line.set(cam.position, a.copy(to).sub(cam.position).normalize().clone());
          return (
            [
              [hand.at, elbow],
              [elbow, shoulder],
            ] as const
          ).some(([p, q]) => line.distanceSqToSegment(p, q, a, b) < 0.0022 && a.distanceTo(cam.position) < far);
        };
        let n = 0;
        for (let i = 0; i < 24; i++)
          for (let j = 0; j < 14; j++)
            if (
              hidden(
                b
                  .set(i / 11.5 - 1, j / 6.5 - 1, 0.5)
                  .unproject(cam)
                  .clone(),
                9,
              )
            )
              n++;
        covers.push(n / 336);
        over.push(parts.reduce((k, q, i) => k + (hidden(q, q.distanceTo(cam.position) - 0.02) ? PARTS[i]! : 0), 0));
      }
    const mean = (l: number[]): number => l.reduce((x, y) => x + y, 0) / l.length;
    const [all, most, rat] = [mean(covers), Math.max(...covers), mean(over)].map(x => (100 * x).toFixed(0));
    console.log(`sleeve over ${all} % of the picture, at most ${most} %; over ${rat} % of the rat`);
    expect(mean(covers)).toBeLessThan(0.24);
    expect(Math.max(...covers)).toBeLessThan(0.36);
    expect(mean(over)).toBeLessThan(0.25);
  }, 60000);
});

it('a hand that is done sinks out of the picture before it is gone, wherever one looks', async () => {
  const real = await RealArm.load(1),
    space = new CageSpace(),
    cam = new PerspectiveCamera(62, 1.6),
    v = new Vector3(),
    left: number[] = [];
  for (let pitch = 0; pitch < 1.4; pitch += 0.15) {
    // In the middle of the room, away from the cage.
    cam.position.set(-0.4, 1.6, 1.6);
    cam.rotation.set(-pitch, 0, 0, 'YXZ');
    cam.updateMatrixWorld();
    const l = new Limb(real.arm, 1);
    for (let i = 0; i < 90; i++) {
      l.to(v.set(0, 0, -0.4).applyMatrix4(cam.matrixWorld), POINT.palm, new Vector3(0, 0, -1), new Vector3(0, 1, 0));
      l.update(1 / 60, cam, space);
    }
    expect(l.shown).toBe(true);
    let seen = 1;
    for (let i = 0; i < 240 && l.shown; i++) {
      l.rest();
      real.arm.root.updateMatrixWorld(true);
      real.skin.pose();
      let n = 0;
      for (let k = 0; k < real.skin.count; k++) {
        v.fromArray(real.skin.at, k * 3).project(cam);
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1) n++;
      }
      seen = n / real.skin.count;
      l.update(1 / 60, cam, space);
    }
    expect(l.shown).toBe(false);
    left.push(seen);
  }
  expect(Math.max(...left), 'share of the hand in the picture when it goes').toBeLessThan(0.02);
});
