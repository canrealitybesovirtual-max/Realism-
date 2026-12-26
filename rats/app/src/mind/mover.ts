import { Quaternion, Vector3 } from 'three';
import type { Body, PathStep, SurfaceKind } from '../core/types';
import { clamp, len, ramp, toward } from './util';

const UP = new Vector3(0, 1, 0),
  G = 9.81,
  MAX = 64,
  /** How far a move into place may end from where it was meant to (m). */
  DRIFT = 0.03,
  /** Seconds the legs push before they leave the ground. */
  PUSH = 0.07;
const a = new Vector3(),
  b = new Vector3(),
  n = new Vector3(),
  v = new Vector3(),
  aside = new Vector3(),
  q = new Quaternion();
/** What the legs are doing, for the choice of animation. */
export type Motion = 'still' | 'walk' | 'climb' | 'squeeze' | 'aim' | 'air' | 'land';
type Phase = 'idle' | 'path' | 'aim' | 'air' | 'land' | 'turn' | 'blend' | 'done' | 'stuck';

/**
 * Moves one body. On a path the body is drawn along behind a point that runs ahead of it, the way a nose leads a rat:
 * corners become arcs, the heading never snaps, and the track stays within a couple of centimetres of the planned one.
 */
export class Mover {
  phase: Phase = 'idle';
  /** Top speed asked for (m/s), how briskly it speeds up (m/s2), and 0..1 for whoever is in the way. */
  pace = 0.2;
  push = 2.5;
  clear = 1;
  /** Walk this far beside the way (m, + = to the left), to get round somebody. */
  veer = 0;
  /** Metres walked in all. */
  walked = 0;
  /** Seconds it still looks about before it sets out on the way it has been given. */
  wait = 0;
  private readonly p: Vector3[] = [];
  private readonly nn: Vector3[] = [];
  private readonly how: PathStep['how'][] = [];
  private readonly surf: SurfaceKind[] = [];
  /** Top of the rim to be leaped over on the way to each node, NaN when there is none. */
  private readonly over = new Float64Array(MAX).fill(NaN);
  private readonly cum = new Float64Array(MAX);
  private count = 0;
  private i = 1;
  private f = 0;
  private readonly c = new Vector3();
  private stall = 0;
  private best = 0;
  private t = 0;
  private T = 1;
  private vy0 = 0;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly plan = new Vector3();
  private readonly up0 = new Vector3();
  private readonly up1 = new Vector3();
  private readonly fwd0 = new Vector3();
  private readonly fwd1 = new Vector3();
  private left = 0;
  private rate = 5;
  /** How far it turns while it eases into a pose (rad). */
  private swing = 0;
  /** Metres left to the next take-off or the end, as of the last step. */
  private near = 0;
  private aim = 0.25;
  private hopping = false;
  private must = false;
  constructor(
    readonly body: Body,
    public size = 1,
  ) {
    for (let k = 0; k < MAX; k++) {
      this.p.push(new Vector3());
      this.nn.push(new Vector3(0, 1, 0));
      this.how.push('walk');
      this.surf.push('floor');
    }
  }

  get busy(): boolean {
    return this.phase !== 'idle' && this.phase !== 'done' && this.phase !== 'stuck';
  }
  get goal(): Vector3 {
    return this.p[Math.max(0, this.count - 1)]!;
  }
  /** Where a rat in the air comes down. */
  get touchdown(): Vector3 {
    return this.to;
  }
  /** The same from the moment it gathers itself, null when it stays on its feet. */
  get leaping(): Vector3 | null {
    return this.phase === 'aim' ? this.landing : this.phase === 'air' ? this.to : null;
  }
  /** Where the coming leap ends. */
  get landing(): Vector3 {
    return this.p[this.i]!;
  }
  /** How far it has to turn to set out (rad). */
  get behind(): number {
    let k = this.i;
    while (k < this.count - 1 && this.p[k]!.distanceTo(this.body.pos) < 0.05) k++;
    return this.phase === 'path' ? Math.abs(this.off(a.subVectors(this.p[k]!, this.body.pos))) : 0;
  }
  /** Metres still to go. */
  get rest(): number {
    return this.phase === 'path' ? this.body.pos.distanceTo(this.c) + this.cum[this.count - 1]! - this.along() : 0;
  }
  get motion(): Motion {
    if (this.phase === 'aim') return 'aim';
    if (this.phase === 'air') return 'air';
    if (this.phase === 'land') return 'land';
    if (this.phase === 'path') {
      if (this.wait > 0) return 'still';
      const h = this.how[this.i]!;
      return h === 'climb' ? 'climb' : h === 'squeeze' ? 'squeeze' : 'walk';
    }
    return this.phase === 'turn' || this.phase === 'blend' ? 'walk' : 'still';
  }
  /** In a doorway or a tube, or about to step into one: no room for a second rat. */
  get tight(): boolean {
    return this.phase === 'path' && (this.how[this.i] === 'squeeze' || (this.i > 1 && this.how[this.i - 1] === 'squeeze'));
  }
  /** Metres along the way to the next doorway within `far`, NaN when there is none; `door` and `inward` (not of unit length) are written then. */
  toDoor(far: number, door: Vector3, inward: Vector3): number {
    if (this.phase !== 'path') return NaN;
    const from = this.along();
    for (let k = this.i; k < this.count - 1; k++) {
      const d = this.cum[k]! - from;
      if (d > far) return NaN;
      if (this.how[k] !== 'squeeze' || (k > 0 && this.how[k - 1] === 'squeeze')) continue;
      door.copy(this.p[k]!);
      inward.subVectors(this.p[k + 1]!, this.p[k]!);
      return Math.max(0, d);
    }
    return NaN;
  }
  private along(): number {
    return this.cum[this.i - 1]! + (this.cum[this.i]! - this.cum[this.i - 1]!) * this.f;
  }

  // ─────────────────────────────── orders
  /** Follow a path from `World.path` (its steps are copied). */
  follow(steps: readonly PathStep[]): void {
    this.count = Math.min(steps.length, MAX);
    for (let k = 0; k < this.count; k++) {
      const s = steps[k]!;
      this.p[k]!.copy(s.pos);
      this.nn[k]!.copy(s.normal);
      this.how[k] = s.how;
      this.surf[k] = s.surface;
      this.over[k] = s.over ?? NaN;
    }
    this.begin();
  }
  /** Walk to one point on the same level ground, or add it to the way already being walked. */
  append(to: Vector3, surface: SurfaceKind): void {
    if (this.phase !== 'path' || this.count >= MAX) {
      this.count = 1;
      this.p[0]!.copy(this.body.pos);
      this.nn[0]!.copy(this.body.up);
      this.surf[0] = surface;
      this.put(to, surface);
      this.begin();
      return;
    }
    this.put(to, surface);
  }
  private put(to: Vector3, surface: SurfaceKind): void {
    const k = this.count++;
    this.p[k]!.copy(to);
    this.nn[k]!.copy(UP);
    this.how[k] = 'walk';
    this.surf[k] = surface;
    this.over[k] = NaN;
    this.cum[k] = this.cum[k - 1]! + this.p[k]!.distanceTo(this.p[k - 1]!);
  }
  private begin(): void {
    this.cum[0] = 0;
    for (let k = 1; k < this.count; k++) this.cum[k] = this.cum[k - 1]! + this.p[k]!.distanceTo(this.p[k - 1]!);
    if (this.count < 2) {
      this.finish();
      return;
    }
    this.i = 1;
    this.f = 0;
    this.c.copy(this.body.pos);
    this.phase = 'path';
    this.near = 0;
    this.veer = 0;
    this.wait = 0;
    this.stall = 0;
    this.best = 1e9;
    if (!this.join()) {
      // The path starts at the nearest standable spot; lead in from where the body is.
      // (From well off it, as under a wheel that was put down over it, by way of that spot and not straight through things.)
      if (this.p[0]!.distanceTo(this.body.pos) > 0.03 * this.size && this.count < MAX) this.leadIn();
      this.p[0]!.copy(this.body.pos);
      const d = this.p[0]!.distanceTo(this.p[1]!) - this.cum[1]!;
      for (let k = 1; k < this.count; k++) this.cum[k] = this.cum[k]! + d;
    }
    if (this.i === 1 && this.leap(1)) {
      this.phase = 'aim';
      this.t = 0;
      this.aim = 0.3;
    }
  }
  private leadIn(): void {
    for (let k = this.count++; k > 0; k--) {
      this.p[k]!.copy(this.p[k - 1]!);
      this.nn[k]!.copy(this.nn[k - 1]!);
      this.how[k] = this.how[k - 1]!;
      this.surf[k] = this.surf[k - 1]!;
      this.over[k] = this.over[k - 1]!;
      this.cum[k] = this.cum[k - 1]!;
    }
    this.nn[0]!.copy(this.body.up);
    this.how[1] = 'walk';
    this.over[1] = NaN;
  }
  /**
   * Is it already some way along? (It thinks again half way up a step, and the way begins at the last good standing place behind it.)
   * Then it goes on from there, and not back to the start first.
   */
  private join(): boolean {
    let near = 0.03 * this.size;
    for (let k = 1; k < this.count && this.cum[k - 1]! < 0.16 && !this.leap(k); k++) {
      const p0 = this.p[k - 1]!;
      v.subVectors(this.p[k]!, p0);
      const f = clamp(a.subVectors(this.body.pos, p0).dot(v) / Math.max(1e-9, v.lengthSq())),
        d = a.copy(p0).addScaledVector(v, f).distanceTo(this.body.pos);
      if (d >= near || (k === 1 && f <= 0)) continue;
      near = d;
      this.i = k;
      this.f = f;
      this.c.copy(a);
    }
    return near < 0.03 * this.size;
  }
  stop(): void {
    if (!this.bound) this.phase = 'idle';
  }
  /** In the air, or on its way out of a place it cannot stay in: nothing else until that is over. */
  get bound(): boolean {
    return this.phase === 'air' || (this.phase === 'blend' && this.must);
  }
  /** Turn on the spot to face a direction. */
  face(dir: Vector3, rate = 5): void {
    if (this.bound) return;
    this.fwd1.copy(dir).addScaledVector(this.body.up, -dir.dot(this.body.up));
    if (this.fwd1.lengthSq() < 1e-8) {
      this.finish();
      return;
    }
    this.fwd1.normalize();
    this.left = NaN;
    this.rate = rate;
    this.phase = 'turn';
  }
  /** Turn round and round by an angle (radians, + = to the left). */
  spin(angle: number, rate: number): void {
    if (this.bound) return;
    this.left = angle;
    this.rate = rate;
    this.phase = 'turn';
  }
  /** Ease into a pose that no path leads to (into the wheel, onto a hand). `must`: it is finished whatever comes. */
  settle(pos: Vector3, fwd: Vector3, up: Vector3, seconds: number, must = false): void {
    if (this.bound) return;
    const B = this.body;
    this.must = must;
    this.from.copy(B.pos);
    this.to.copy(pos);
    this.plan.copy(pos);
    this.up0.copy(B.up);
    this.up1.copy(up);
    this.fwd0.copy(B.fwd);
    this.fwd1.copy(fwd);
    this.t = 0;
    this.T = Math.max(seconds, 0.05);
    this.phase = 'blend';
    this.swing = this.off(a.copy(fwd).applyQuaternion(q.setFromUnitVectors(up, B.up)));
  }
  /** Is it easing to a place that may be moved a little? */
  get shifting(): boolean {
    return this.phase === 'blend' && !this.must;
  }
  /**
   * Pushed aside by (x, y, z) while it eases: the rest of the move goes on from there, to `to` (null: to where it was going anyway).
   * Pushed further off than `DRIFT` it gives the move up.
   */
  jostle(x: number, y: number, z: number, to: Vector3 | null): void {
    this.from.x += x;
    this.from.y += y;
    this.from.z += z;
    if (to) this.to.copy(to);
    if (this.to.distanceTo(this.plan) > DRIFT) this.phase = 'stuck';
  }
  /** Spring off the ground and come down `ahead` metres further on. */
  hop(height: number, ahead: number): void {
    if (this.bound) return;
    const B = this.body;
    this.hopping = true;
    this.to.copy(B.pos).addScaledVector(B.fwd, ahead);
    this.up1.copy(B.up);
    this.launch(height);
  }

  private finish(): void {
    this.phase = 'done';
  }

  // ─────────────────────────────── one step
  step(dt: number): void {
    const B = this.body;
    switch (this.phase) {
      case 'path':
        if ((this.wait -= dt) > 0) this.halt(dt);
        else this.walk(dt);
        break;
      case 'turn':
        this.pivot(dt);
        break;
      case 'aim': {
        this.slow(dt);
        const e = this.heading(a.subVectors(this.p[this.i]!, B.pos), dt, this.brisk);
        this.t += dt;
        // Somebody sits where it would land: it waits, gathered to spring, and gives up after a while.
        if (this.clear < 0.5 && this.t >= this.aim) {
          if (this.t > this.aim + 1.6) this.phase = 'stuck';
        } else if (this.t >= this.aim && (Math.abs(e) < 0.4 || this.t > this.aim + 1.5)) {
          // (It has to face where it leaps.)
          this.to.copy(this.p[this.i]!);
          this.up1.copy(this.nn[this.i]!);
          this.hopping = false;
          this.launch(this.arc());
        }
        break;
      }
      case 'air':
        this.fly(dt);
        break;
      case 'land':
        this.t += dt;
        B.speed = toward(B.speed, 0, dt * 6);
        if (this.t > 0.1) this.afterLanding();
        break;
      case 'blend': {
        this.t = Math.min(1, this.t + dt / this.T);
        const k = ramp(this.t, 0, 1),
          x = B.pos.x,
          y = B.pos.y,
          z = B.pos.z;
        B.pos.lerpVectors(this.from, this.to, k);
        B.up.lerpVectors(this.up0, this.up1, k).normalize();
        B.fwd.copy(this.fwd0).applyQuaternion(q.setFromAxisAngle(this.up0, this.swing * k));
        B.fwd.applyQuaternion(q.setFromUnitVectors(this.up0, B.up));
        this.square();
        B.speed = len(B.pos.x - x, B.pos.y - y, B.pos.z - z) / dt;
        B.turn = 0;
        if (this.t >= 1) {
          B.speed = 0;
          this.finish();
        }
        break;
      }
      default:
        this.halt(dt);
    }
  }
  private halt(dt: number): void {
    const B = this.body;
    this.slow(dt);
    B.turn = toward(B.turn, 0, 40 * dt);
    if (B.turn) this.rotate(B.turn * dt);
  }
  /** How fast it turns (rad/s): in no hurry it comes round in a second, at a gallop it whips about. */
  private get brisk(): number {
    return 2.8 + 6.4 * ramp(this.pace, 0.24, 0.9);
  }
  private slow(dt: number): void {
    this.body.speed = toward(this.body.speed, 0, 5 * dt);
  }
  /** Keep fwd square to up. */
  private square(): void {
    const B = this.body;
    B.fwd.addScaledVector(B.up, -B.fwd.dot(B.up));
    if (B.fwd.lengthSq() < 1e-6) {
      B.fwd.set(-B.up.z, B.up.x, B.up.y);
      B.fwd.addScaledVector(B.up, -B.fwd.dot(B.up));
    }
    B.fwd.normalize();
  }
  private rotate(angle: number): void {
    const B = this.body;
    B.fwd.applyQuaternion(q.setFromAxisAngle(B.up, angle));
    this.square();
  }
  /** Signed angle about `up` from the nose to a direction. */
  private off(dir: Vector3): number {
    const B = this.body;
    n.copy(dir).addScaledVector(B.up, -dir.dot(B.up));
    if (n.lengthSq() < 1e-10) return 0;
    n.normalize();
    b.crossVectors(B.fwd, n);
    return Math.atan2(b.dot(B.up), B.fwd.dot(n));
  }
  /** Turn the nose toward a direction, with a limited rate and a smooth start and stop. Returns what is still missing. */
  private heading(dir: Vector3, dt: number, rate: number): number {
    const B = this.body,
      e = this.off(dir),
      stopAt = Math.sqrt(2 * 34 * Math.abs(e)),
      want = clamp(e * 9, -Math.min(rate, stopAt), Math.min(rate, stopAt));
    B.turn = toward(B.turn, want, 48 * dt);
    this.rotate(B.turn * dt);
    return e;
  }
  private pivot(dt: number): void {
    const B = this.body;
    this.slow(dt);
    if (Number.isNaN(this.left)) {
      const e = this.heading(this.fwd1, dt, this.rate);
      if (Math.abs(e) < 0.04 && Math.abs(B.turn) < 0.6) {
        B.turn = 0;
        this.finish();
      }
      return;
    }
    const e = this.left,
      want = clamp(e * 9, -Math.min(this.rate, Math.sqrt(60 * Math.abs(e))), Math.min(this.rate, Math.sqrt(60 * Math.abs(e))));
    B.turn = toward(B.turn, want, 48 * dt);
    this.rotate(B.turn * dt);
    this.left -= B.turn * dt;
    if (Math.abs(this.left) < 0.04) {
      B.turn = 0;
      this.finish();
    }
  }
  /** Radians left of a `spin`. */
  get spinLeft(): number {
    return this.phase === 'turn' && !Number.isNaN(this.left) ? this.left : 0;
  }

  /** The lowest place on the way it is about to go. */
  get lowest(): number {
    let y = Infinity;
    for (let k = 0; k < this.count; k++) y = Math.min(y, this.p[k]!.y);
    return y;
  }

  /** Is the way to node k a leap (rather than a small step up or down that legs manage)? */
  private leap(k: number): boolean {
    if (k >= this.count || (this.how[k] !== 'jump' && this.how[k] !== 'drop')) return false;
    const p0 = this.p[k - 1]!,
      p1 = this.p[k]!,
      dy = Math.abs(p1.y - p0.y);
    return this.over[k]! > 0 || dy > 0.055 * this.size + 0.008 || len(p1.x - p0.x, p1.z - p0.z) > 0.13;
  }
  private walk(dt: number): void {
    const B = this.body,
      P = this.p,
      lead = (0.028 + 0.03 * ramp(B.speed, 0.1, 0.8)) * this.size;
    // Beside the way, not on it, while somebody is to be got round; back on it before a take-off or the end.
    a.subVectors(P[this.i]!, P[this.i - 1]!);
    aside.crossVectors(this.nn[this.i]!, a);
    const wide = aside.length(),
      veer = wide > 1e-5 ? clamp(this.veer, -this.near, this.near) / wide : 0;
    aside.multiplyScalar(veer);
    // Run the leading point on until it is far enough ahead, or at a take-off or the end.
    let gate = false;
    for (let guard = 0; guard < 24; guard++) {
      const d = a.copy(this.c).add(aside).distanceTo(B.pos);
      if (d >= lead) break;
      const p0 = P[this.i - 1]!,
        p1 = P[this.i]!,
        len = this.cum[this.i]! - this.cum[this.i - 1]!,
        room = len * (1 - this.f),
        go = Math.min(room, Math.max(lead - d, 0.0015));
      this.f = len > 1e-6 ? this.f + go / len : 1;
      this.c.lerpVectors(p0, p1, Math.min(this.f, 1));
      if (this.f >= 1 - 1e-6) {
        if (this.i === this.count - 1 || this.leap(this.i + 1)) {
          this.f = 1;
          gate = true;
          break;
        }
        this.i++;
        this.f = 0;
      }
    }
    a.copy(this.c).add(aside).sub(B.pos);
    const d = a.length();
    if (gate && d < 0.004) {
      B.pos.copy(this.c);
      if (this.i === this.count - 1) {
        this.finish();
        return;
      }
      this.i++;
      this.phase = 'aim';
      this.t = 0;
      this.aim = 0.22 + 0.5 * clamp(this.p[this.i]!.distanceTo(B.pos) - 0.1);
      return;
    }
    // How the ground lies here: tilt with it, no faster than a body can.
    n.lerpVectors(this.nn[this.i - 1]!, this.nn[this.i]!, clamp(this.f - (d * 0.4) / Math.max(0.02, this.cum[this.i]! - this.cum[this.i - 1]!)));
    if (n.lengthSq() < 0.05) n.copy(this.nn[this.i]!);
    this.tilt(n.normalize(), dt);
    const h = this.how[this.i]!,
      climb = h === 'climb';
    B.mode = climb || B.up.y < 0.55 ? 'climb' : 'ground';
    B.surface = this.surf[this.i]!;
    // The faster it goes the wider its bends: a galloping rat swings round at 5 rad/s, a creeping one about its own middle.
    const nimble = Math.min(this.brisk, 3.6 + 1.5 / Math.max(0.15, B.speed)),
      e = d > 0.008 ? Math.abs(this.heading(a, dt, nimble)) : 0;
    // Slow for bends, steep places, tight places, whoever is ahead, and the end.
    const stopping = Math.max(1.2, this.push * 0.9);
    let gateAt = this.count - 1,
      bend = 9;
    for (let k = this.i + 1; k < this.count && this.cum[k]! - this.along() < 0.5; k++) {
      if (this.leap(k)) {
        gateAt = k - 1;
        break;
      }
      // Slow enough before a corner to get round it.
      const sharp = this.corner(k - 1);
      if (sharp > 0.35) {
        const at = 0.2 + 0.45 / sharp;
        bend = Math.min(bend, Math.sqrt(at * at + 2 * stopping * Math.max(0, d + this.cum[k - 1]! - this.along() - 0.02)));
      }
    }
    const left = d + Math.max(0, this.cum[gateAt]! - this.along()),
      brake = Math.min(bend, Math.sqrt(2 * stopping * left) + 0.02);
    this.near = left;
    let go = this.pace * (climb ? 0.62 : h === 'squeeze' ? 0.75 : 1) * clamp(Math.cos(Math.min(e, 1.57)) * 1.25 - 0.18) * this.clear;
    go = Math.min(go, brake);
    B.speed += clamp(go - B.speed, -(this.push * 2.2 + 2) * dt, this.push * dt);
    if (B.speed < 0) B.speed = 0;
    const s = Math.min(B.speed * dt, d);
    if (d > 1e-6) {
      B.pos.addScaledVector(a, s / d);
      this.walked += s;
    }
    // Not getting anywhere for a while: give up and let the mind think again.
    const r = this.cum[this.count - 1]! - this.along() + d;
    if (r < this.best - 0.004) {
      this.best = r;
      this.stall = 0;
    } else if ((this.stall += dt) > 3) this.phase = 'stuck';
  }
  /** How sharply the way turns at node k (rad). */
  private corner(k: number): number {
    if (k < 1 || k >= this.count - 1) return 0;
    const p0 = this.p[k - 1]!,
      p1 = this.p[k]!,
      p2 = this.p[k + 1]!;
    b.subVectors(p1, p0);
    n.subVectors(p2, p1);
    const l = b.length() * n.length();
    return l > 1e-8 ? Math.acos(clamp(b.dot(n) / l, -1, 1)) : 0;
  }
  private tilt(to: Vector3, dt: number): void {
    const B = this.body,
      c = clamp(B.up.dot(to), -1, 1);
    if (c > 0.99999) return;
    const ang = Math.acos(c),
      k = Math.min(1, (Math.max(7, 9 * ang) * dt) / ang);
    b.crossVectors(B.up, to);
    if (b.lengthSq() < 1e-8) b.crossVectors(B.up, B.fwd);
    q.setFromAxisAngle(b.normalize(), ang * k);
    B.up.applyQuaternion(q).normalize();
    B.fwd.applyQuaternion(q);
    this.square();
  }

  // ─────────────────────────────── leaps
  /** Height of the top of the arc above the take-off. */
  private arc(): number {
    const B = this.body,
      dy = this.to.y - B.pos.y,
      d = len(this.to.x - B.pos.x, this.to.z - B.pos.z),
      rim = this.over[this.i]! - B.pos.y;
    return Math.max(dy + 0.022, 0.012, rim > 0 ? rim : 0) + 0.2 * d * (dy < -0.05 ? 0.35 : 1);
  }
  private launch(height: number): void {
    const B = this.body,
      dy = this.to.y - B.pos.y,
      top = Math.max(height, dy + 0.004, 0.004);
    this.from.copy(B.pos);
    this.up0.copy(B.up);
    this.vy0 = Math.sqrt(2 * G * top);
    this.T = this.vy0 / G + Math.sqrt((2 * (top - dy)) / G);
    this.t = 0;
    this.phase = 'air';
    B.mode = 'air';
    B.vy = 0;
    B.turn = 0;
  }
  private fly(dt: number): void {
    const B = this.body;
    this.t += dt;
    // Along the arc it only gathers the speed it takes off with: nothing goes from standing to two metres a second at a stroke.
    const push = Math.min(1, this.t / PUSH),
      t = Math.min(push < 1 ? 0.5 * PUSH * push * push : this.t - 0.5 * PUSH, this.T),
      k = t / this.T,
      flat = len(this.to.x - this.from.x, this.to.z - this.from.z);
    B.pos.lerpVectors(this.from, this.to, k);
    B.pos.y = this.from.y + this.vy0 * t - 0.5 * G * t * t;
    B.vy = push * (this.vy0 - G * t);
    B.speed = (push * flat) / this.T;
    B.up.lerpVectors(this.up0, this.up1, k);
    if (B.up.lengthSq() < 0.05) B.up.copy(this.up1);
    B.up.normalize();
    this.square();
    if (k >= 1) {
      B.pos.copy(this.to);
      B.up.copy(this.up1);
      this.square();
      B.vy = 0;
      this.walked += flat;
      this.t = 0;
      this.phase = 'land';
      B.mode = B.up.y < 0.55 ? 'climb' : 'ground';
      if (!this.hopping) B.surface = this.surf[this.i]!;
    }
  }
  private afterLanding(): void {
    if (this.hopping || this.i >= this.count - 1) {
      this.finish();
      return;
    }
    if (this.leap(this.i + 1)) {
      this.i++;
      this.phase = 'aim';
      this.t = 0;
      this.aim = 0.2;
      return;
    }
    this.i++;
    this.f = 0;
    this.c.copy(this.body.pos);
    this.phase = 'path';
  }
}
