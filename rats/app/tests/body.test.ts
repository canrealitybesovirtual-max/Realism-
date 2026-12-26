import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { makeRng } from '../src/core/rng';
import type { Body } from '../src/core/types';
import { Mover } from '../src/mind/mover';
import { CAGE } from '../src/world/kinds';
import { house, clear, friends, at, STEP } from './mindkit';
import { ADULT, setup } from './worldkit';

// (These play out long stretches of life; a busy machine needs its time.)
vi.setConfig({ testTimeout: 120000 });

const body = (): Body => ({
  pos: new Vector3(),
  prevPos: new Vector3(),
  up: new Vector3(0, 1, 0),
  prevUp: new Vector3(0, 1, 0),
  fwd: new Vector3(0, 0, 1),
  prevFwd: new Vector3(0, 0, 1),
  speed: 0,
  turn: 0,
  mode: 'ground',
  surface: 'floor',
  vy: 0,
});
/** Distance from a point to a line of points. */
const off = (p: Vector3, way: Vector3[]): number => {
  let d = 9;
  const ab = new Vector3(),
    ap = new Vector3();
  for (let i = 1; i < way.length; i++) {
    ab.subVectors(way[i]!, way[i - 1]!);
    ap.subVectors(p, way[i - 1]!);
    const k = Math.min(1, Math.max(0, ap.dot(ab) / Math.max(ab.lengthSq(), 1e-9)));
    d = Math.min(d, ap.addScaledVector(ab, -k).length());
  }
  return d;
};

describe('mover', () => {
  it('walks paths smoothly: bounded turning and acceleration, close to the way, right to the end', () => {
    const { m } = setup(),
      r = makeRng(4),
      hit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' as const };
    let runs = 0,
      swerve = 0,
      turn = 0,
      acc = 0,
      stray = 0,
      miss = 0;
    for (let k = 0; k < 60; k++) {
      const zone = k % 2 ? 'cage' : 'floor',
        rnd = (): Vector3 =>
          zone === 'cage'
            ? new Vector3(r.range(CAGE.x0, CAGE.x1), CAGE.y + 0.03, r.range(CAGE.z0, CAGE.z1))
            : new Vector3(r.range(-2, 2), 0, r.range(-2, 2));
      if (!m.project(rnd(), zone, hit, 0.6)) continue;
      const B = body(),
        M = new Mover(B);
      B.pos.copy(hit.pos);
      if (!m.project(rnd(), zone, hit, 0.6)) continue;
      const to = hit.pos.clone(),
        way = m.path(B.pos, to, zone, { ...ADULT, climb: false });
      if (!way || way.length < 2) continue;
      const line = [B.pos.clone(), ...way.map(s => s.pos.clone())];
      M.pace = r.range(0.15, 0.9);
      M.push = 3;
      M.follow(way);
      let v0 = 0,
        w0 = 0,
        n = 0;
      const f0 = B.fwd.clone();
      while (M.busy && n++ < 60 * 90) {
        const motion = M.motion;
        f0.copy(B.fwd);
        M.step(STEP);
        if (motion !== 'air' && M.motion !== 'air' && motion !== 'land') {
          turn = Math.max(turn, f0.angleTo(B.fwd) / STEP);
          if (B.speed > 0.55) swerve = Math.max(swerve, f0.angleTo(B.fwd) / STEP);
          acc = Math.max(acc, Math.abs(B.speed - v0) / STEP);
          stray = Math.max(stray, off(B.pos, line));
          expect(Math.abs(B.turn - w0) / STEP).toBeLessThan(60);
        }
        v0 = B.speed;
        w0 = B.turn;
        expect(Math.abs(B.fwd.dot(B.up))).toBeLessThan(1e-6);
        expect(B.up.length()).toBeCloseTo(1, 5);
      }
      expect(M.phase).toBe('done');
      miss = Math.max(miss, B.pos.distanceTo(way[way.length - 1]!.pos));
      runs++;
    }
    expect(runs).toBeGreaterThan(40);
    expect(turn).toBeLessThan(11);
    expect(swerve).toBeLessThan(8.5);
    expect(acc).toBeLessThan(12);
    expect(stray).toBeLessThan(0.045);
    expect(miss).toBeLessThan(0.012);
    console.log(
      `${runs} walks: turning at most ${turn.toFixed(1)} rad/s (${swerve.toFixed(1)} at a run), speeding up ${acc.toFixed(1)} m/s2, ${(stray * 1000).toFixed(0)} mm off the way, ${(miss * 1000).toFixed(1)} mm from the goal`,
    );
  });
  it('leaps on a true throwing curve, once its legs have pushed it off', () => {
    const B = body(),
      M = new Mover(B);
    M.hop(0.09, 0.1);
    const ys: number[] = [0];
    while (M.busy) {
      M.step(STEP);
      if (B.mode === 'air') ys.push(B.pos.y);
    }
    expect(Math.max(...ys)).toBeCloseTo(0.09, 2);
    // (It is off the ground after four frames or so; no frame goes from standing to the full speed of the leap.)
    expect(ys[1]! / STEP).toBeLessThan(0.3);
    for (let i = 7; i < ys.length; i++) expect((ys[i]! - 2 * ys[i - 1]! + ys[i - 2]!) / STEP ** 2).toBeCloseTo(-9.81, 3);
    expect(B.pos.z).toBeCloseTo(0.1, 5);
    expect(B.pos.y).toBe(0);
    expect(B.mode).toBe('ground');
  });
  it('climbs with the body plane on the wire', () => {
    const { m } = setup(),
      B = body(),
      M = new Mover(B),
      o = m.affordances('cage').find(q => q.kind === 'climb')!,
      hit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' as const };
    expect(m.project(new Vector3(CAGE.x, CAGE.y + 0.03, CAGE.z + 0.3), 'cage', hit, 0.5)).toBe(true);
    B.pos.copy(hit.pos);
    const way = m.path(B.pos, o.pos, 'cage', ADULT)!;
    expect(way).toBeTruthy();
    M.pace = 0.25;
    M.follow(way);
    let climbed = 0,
      tilt = 0;
    const up = new Vector3();
    while (M.busy) {
      up.copy(B.up);
      M.step(STEP);
      tilt = Math.max(tilt, up.angleTo(B.up) / STEP);
      if (B.mode === 'climb') climbed++;
    }
    expect(M.phase).toBe('done');
    expect(climbed).toBeGreaterThan(30);
    expect(B.pos.distanceTo(o.pos)).toBeLessThan(0.015);
    expect(B.up.y).toBeLessThan(0.3);
    expect(Math.abs(B.up.x) + Math.abs(B.up.z)).toBeGreaterThan(0.9);
    expect(tilt).toBeLessThan(20);
  });
});

describe('bodies in the cage', () => {
  it('five rats: nobody jumps through space, leaves the cage or walks through another', () => {
    const h = house(21, s => {
      clear(s);
    });
    at(h.s, 20);
    const rats = [0, 1, 2, 3, 4].map(() => h.add('f', 120, { trust: 0.6 }));
    for (const a of rats) for (const b of rats) if (a !== b) friends(h.s, a, b);
    let step = 0,
      close = 0,
      pairs = 0,
      deep = 1;
    const ups: number[] = [],
      prev = new Vector3();
    h.run(1);
    h.run(420, () => {
      for (let i = 0; i < rats.length; i++) {
        const x = h.rt(rats[i]!),
          B = x.body;
        prev.copy(B.prevPos);
        step = Math.max(step, prev.distanceTo(B.pos));
        expect(Number.isFinite(B.pos.x + B.pos.y + B.pos.z + B.fwd.x + B.up.y + B.speed)).toBe(true);
        expect(B.pos.x).toBeGreaterThan(CAGE.x0 - 0.01);
        expect(B.pos.x).toBeLessThan(CAGE.x1 + 0.01);
        expect(B.pos.z).toBeGreaterThan(CAGE.z0 - 0.01);
        expect(B.pos.z).toBeLessThan(CAGE.z1 + 0.01);
        expect(B.pos.y).toBeGreaterThan(CAGE.y - 0.002);
        expect(B.pos.y).toBeLessThan(CAGE.y + CAGE.storey);
        ups.push(B.up.length());
        for (let j = 0; j < i; j++) {
          const y = h.rt(rats[j]!);
          if (x.act.partner || y.act.partner || x.body.mode !== 'ground' || y.body.mode !== 'ground' || Math.abs(x.body.pos.y - y.body.pos.y) > 0.04)
            continue;
          const d = x.body.pos.distanceTo(y.body.pos);
          pairs++;
          if (d < 0.045) close++;
          deep = Math.min(deep, d);
        }
      }
    });
    expect(step).toBeLessThan(0.055);
    expect(close / pairs).toBeLessThan(0.02);
    expect(Math.min(...ups.filter((_, i) => i % 50 === 0))).toBeGreaterThan(0.99);
    console.log(
      `longest step ${(step * 1000).toFixed(1)} mm; overlapping ${((100 * close) / pairs).toFixed(2)} % of the time two rats shared a level`,
    );
  });
  it('twelve in one cage: nobody stands in another, is thrown about, or stays stuck behind a mate', () => {
    const h = house(5);
    at(h.s, 19);
    for (let i = 0; i < 10; i++) h.add('f', 90 + i * 5, { trust: 0.6 });
    h.run(5);
    const L = [...h.minds.runtimes.values()],
      stuck = L.map(() => 0),
      SPOTS = [0.05, 0.018, -0.018, -0.054],
      // Sitting up, the front of a body reaches less far ahead.
      SITS = /^(eat|groomFace|groomFlank|rearUp|stand)$/,
      along = (r: (typeof L)[number], k: number): number => k * r.morph.scale * (k > 0 && SITS.test(r.act.id) ? 0.65 : 1),
      p = new Vector3(),
      q = new Vector3();
    let frames = 0,
      inside = 0,
      spin = 0,
      jump = 0,
      jams = 0,
      walked = 0;
    h.run(180, () => {
      frames++;
      L.forEach((x, i) => {
        const B = x.body;
        if (B.mode !== 'ground') return;
        const step = B.pos.distanceTo(B.prevPos);
        walked += step;
        spin = Math.max(spin, B.fwd.angleTo(B.prevFwd) / STEP);
        jump = Math.max(jump, step);
        stuck[i] = (x.act.id === 'walk' || x.act.id === 'chase') && step < 0.0002 ? stuck[i]! + 1 : 0;
        if (stuck[i] === 300) jams++;
      });
      if (frames % 3) return;
      for (let i = 1; i < L.length; i++)
        for (let j = 0; j < i; j++) {
          const a = L[i]!,
            b = L[j]!;
          if (a.rat.where !== b.rat.where || a.body.mode !== 'ground' || b.body.mode !== 'ground' || a.mount || b.mount) continue;
          if (a.act.partner || b.act.partner || a.body.pos.distanceToSquared(b.body.pos) > 0.04) continue;
          let d = 9;
          for (const k of SPOTS)
            for (const l of SPOTS) {
              p.copy(a.body.pos).addScaledVector(a.body.fwd, along(a, k));
              q.copy(b.body.pos).addScaledVector(b.body.fwd, along(b, l));
              d = Math.min(d, p.distanceTo(q));
            }
          if (d < 0.03 * (a.morph.scale + b.morph.scale) * 0.6) inside += 3 * STEP;
        }
    });
    console.log(
      `12 rats walk ${(walked / 3).toFixed(0)} m a minute; ${(inside / 3).toFixed(2)} s a minute one in another, ${jams} jams of 5 s, turning at most ${spin.toFixed(1)} rad/s`,
    );
    expect(walked).toBeGreaterThan(30);
    expect(inside / 3).toBeLessThan(1.5);
    expect(jams).toBeLessThan(4);
    expect(spin).toBeLessThan(26);
    expect(jump).toBeLessThan(0.055);
  });
  it('wheel: the runner stays on the rim and the wheel turns at its speed', () => {
    const p = new Vector3(),
      f = new Vector3(),
      u = new Vector3();
    let on = 0,
      fast = 0,
      worst = 0;
    // (Three homes: in one of them nobody may feel like it for four minutes.)
    for (const seed of [3, 4, 5]) {
      const h = house(seed);
      at(h.s, 21);
      const w = h.s.items.find(i => i.kind === 'wheel')!;
      h.run(240, () => {
        for (const id in h.s.rats) {
          const x = h.minds.runtimes.get(id)!;
          if (x.body.mode !== 'wheel') continue;
          on++;
          h.w.wheelPose(w.id, p, f, u);
          worst = Math.max(worst, p.distanceTo(x.body.pos));
          if (x.act.id === 'wheel') fast = Math.max(fast, x.body.speed);
        }
      });
    }
    expect(on).toBeGreaterThan(900);
    expect(worst).toBeLessThan(0.02);
    expect(fast).toBeGreaterThan(0.45);
    expect(fast).toBeLessThan(1.5);
  });
  it('a hand carries it, a shoulder gives it a ride, and it is put down where you let go', () => {
    const h = house(4);
    at(h.s, 20);
    const r = Object.values(h.s.rats)[0]!;
    r.trust = 0.9;
    h.run(2);
    const x = h.rt(r),
      hand = x.body.pos.clone(),
      put = new Vector3(0.3, 0.4, 0.4);
    h.minds.stimulus({ kind: 'grab', ratId: r.id, gentle: true });
    h.run(2, () => {
      hand.lerp(put, 0.03);
      h.minds.stimulus({ kind: 'held', ratId: r.id, pos: hand, steady: 1 });
    });
    expect(x.body.mode).toBe('held');
    expect(r.where).toBe('hand');
    expect(x.body.pos.distanceTo(hand)).toBeLessThan(0.02);
    h.minds.stimulus({ kind: 'release', ratId: r.id, zone: 'shoulder' });
    h.run(1.5);
    expect(x.body.mode).toBe('ride');
    expect(r.where).toBe('shoulder');
    expect(x.body.pos.distanceTo(new Vector3(h.you.x, h.you.y - 0.2, h.you.z))).toBeLessThan(0.05);
    h.minds.stimulus({ kind: 'held', ratId: r.id, pos: put.set(0.3, 0.08, 0.4), steady: 1 });
    h.minds.stimulus({ kind: 'release', ratId: r.id, zone: 'hand' });
    h.run(0.6, () => h.minds.stimulus({ kind: 'held', ratId: r.id, pos: put, steady: 1 }));
    h.minds.stimulus({ kind: 'release', ratId: r.id, zone: 'floor' });
    h.run(1);
    expect(x.body.mode).toBe('ground');
    expect(r.where).toBe('floor');
    expect(x.body.pos.y).toBeLessThan(0.03);
    h.run(30);
    expect(r.where).toBe('floor');
    expect(x.body.pos.y).toBeLessThan(1.5);
  });
});
