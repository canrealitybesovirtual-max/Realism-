import * as THREE from 'three';
import type { Surroundings } from '../../core/types';
import { basisQ, clamp, frac, hang, hash, lerp, square, ss, TAU } from './math';
import { F, paw, type Pose } from './pose';

/** The rat's body frame in the world (model space = this frame, scaled). */
export interface Frame {
  pos: THREE.Vector3;
  q: THREE.Quaternion;
  up: THREE.Vector3;
  fwd: THREE.Vector3;
  left: THREE.Vector3;
  scale: number;
}
/** A point of the body in the world. */
export function toWorld(f: Frame, p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const s = f.scale;
  out.x = p.x * s;
  out.y = p.y * s;
  out.z = p.z * s;
  return hang(out, f.q, f.pos);
}

class Foot {
  /** Where the toe joint is planted or was lifted from, and where a swing is heading (world). Height of the joint above the ground is not included. */
  readonly at = new THREE.Vector3();
  readonly from = new THREE.Vector3();
  readonly to = new THREE.Vector3();
  /** Surface normal and paw heading of the plant. */
  readonly n = new THREE.Vector3(0, 1, 0);
  readonly h = new THREE.Vector3(0, 0, 1);
  readonly n0 = new THREE.Vector3(0, 1, 0);
  readonly h0 = new THREE.Vector3(0, 0, 1);
  readonly nTo = new THREE.Vector3(0, 1, 0);
  swing = false;
  fresh = false;
  u = 0;
  dur = 0.13;
  height = 0.008;
  lift0 = 0;
  /** Heel lift asked of the limb and lift it really used (fed back), and how far short the leg fell (m). */
  lift = 0;
  used = 0;
  miss = 0;
  /** Where this posture lets the paw stand, off its usual mark (left, forward; body units): learnt when the leg falls short. */
  bx = 0;
  bz = 0;
  /** 1 while the paw belongs to an action instead of the ground. */
  free = 0;
  held = false;
  since = 9;
}

const v = new THREE.Vector3(),
  w = new THREE.Vector3(),
  home = new THREE.Vector3(),
  r = new THREE.Vector3(),
  slope = new THREE.Vector3(),
  core = new THREE.Vector3();
const TRAIL = 28;
/** How high a paw steps up in its stride (m, a grown rat). */
const STEP_UP = 0.03;

/**
 * Footfalls. Every paw is either planted at a fixed world point or swinging to the next one; nothing in between, so paws cannot slide.
 * Walk: lateral sequence LH, LF, RH, RF; the fore follows its own hind by 30% of the stride and by 50% in the trot. Above that a half bound.
 */
export class Gait {
  readonly feet = [new Foot(), new Foot(), new Foot(), new Foot()] as const;
  phase = 0;
  /** 0 standing .. 1 moving, smoothed; bound share; speed in body units; stride rate Hz. */
  amp = 0;
  bound = 0;
  speed = 0;
  rate = 0;
  lag = 0.3;
  private readonly lead = 0.09;
  /** The place the rat is in (null: a bare plane), and whether its paws share one round perch. */
  around: Surroundings | null = null;
  narrow = false;
  private moving = false;
  private idle = 0;
  private steps = 0;
  private readonly trailP: THREE.Vector3[] = [];
  private readonly trailN: THREE.Vector3[] = [];
  private head = 0;
  private trailCount = 0;
  constructor(
    private readonly toeHeight: readonly number[],
    private readonly seed: number,
  ) {
    for (let i = 0; i < TRAIL; i++) {
      this.trailP.push(new THREE.Vector3());
      this.trailN.push(new THREE.Vector3(0, 1, 0));
    }
  }

  /** Put all four paws at home (first frame, teleports). */
  reset(f: Frame, p: Pose): void {
    for (let i = 0; i < 4; i++) {
      const t = this.feet[i]!;
      this.homeOf(f, p, i, t.at);
      t.n.copy(f.up);
      t.h.copy(f.fwd);
      t.swing = t.held = false;
      t.lift = t.used = 0;
    }
    this.amp = this.speed = 0;
    this.moving = false;
    this.trailCount = 0;
  }

  /** Take `d` off every place remembered: the ground has slid by that much under a rat in the wheel. */
  shift(d: THREE.Vector3): void {
    for (const t of this.feet) {
      t.at.sub(d);
      t.from.sub(d);
      t.to.sub(d);
    }
    for (let i = 0; i < this.trailCount; i++) this.trailP[i]!.sub(d);
  }

  private homeOf(f: Frame, p: Pose, i: number, out: THREE.Vector3): THREE.Vector3 {
    const o = paw(i),
      t = this.feet[i]!;
    return out
      .copy(f.pos)
      .addScaledVector(f.left, (p[o + F.sx]! + t.bx) * f.scale)
      .addScaledVector(f.fwd, (p[o + F.sz]! + t.bz) * f.scale);
  }

  /** Drop a point onto the ground the body has walked over: hind paws land where the body was, not on the plane it is on now. */
  private ground(i: number, f: Frame, at: THREE.Vector3, normal: THREE.Vector3): void {
    normal.copy(f.up);
    let k = -1;
    if (i > 1 && this.trailCount) {
      let best = v.subVectors(at, f.pos).lengthSq();
      for (let j = 0; j < this.trailCount; j++) {
        const d = v.subVectors(at, this.trailP[j]!).lengthSq();
        if (d < best) {
          best = d;
          k = j;
        }
      }
    }
    const o = k < 0 ? f.pos : this.trailP[k]!;
    if (k >= 0) normal.copy(this.trailN[k]!);
    const h = v.subVectors(at, o).dot(normal),
      lean = Math.max(0.35, normal.dot(f.up));
    at.addScaledVector(f.up, -h / lean);
    this.feel(i, f, at, normal);
  }

  /** Correct a landing spot by what is really there: a perch to grip, the rise and fall of the bedding, a wall beside it. */
  private feel(i: number, f: Frame, at: THREE.Vector3, normal: THREE.Vector3): void {
    const a = this.around;
    if (!a || f.up.y < 0.8) return;
    if (this.narrow) {
      slope.copy(f.left).multiplyScalar(i & 1 ? -1 : 1);
      if (a.grip(at, 0.55, slope)) {
        normal.copy(slope);
        return;
      }
    }
    const pad = 0.007 * f.scale,
      y0 = at.y;
    square(core.subVectors(at, f.pos), f.left).add(f.pos);
    core.y += 0.03 * f.scale;
    at.y += pad;
    a.push(at, core, pad);
    // Folds and rims this high it steps up onto; what is steeper or drops deeper than a leg is long it does not step into: it lands short of it.
    const most = 0.045 * f.scale,
      top = y0 + STEP_UP * f.scale;
    at.y = top;
    if (Math.abs(a.height(at) - y0) > most) {
      slope.copy(at);
      let near = 0,
        far = 1;
      for (let n = 0; n < 4; n++) {
        const k = (near + far) / 2;
        at.x = lerp(core.x, slope.x, k);
        at.z = lerp(core.z, slope.z, k);
        if (Math.abs(a.height(at) - y0) > most) far = k;
        else near = k;
      }
      at.x = lerp(core.x, slope.x, near);
      at.z = lerp(core.z, slope.z, near);
    }
    const y = a.ground(at, slope);
    at.y = y0;
    if (Math.abs(y - y0) <= most) {
      at.y = y;
      normal.copy(slope);
    }
  }
  /** Ground gives way or heaps up under a standing paw (digging, cloth that sags): it goes along. */
  private follow(f: Frame, dt: number): void {
    const a = this.around;
    if (!a || this.narrow || f.up.y < 0.8) return;
    for (const t of this.feet) {
      if (t.swing || t.free > 0.3) continue;
      v.copy(t.at).y += 0.012 * f.scale;
      const y = a.height(v);
      if (Math.abs(y - t.at.y) < 0.045 * f.scale) t.at.y += (y - t.at.y) * (1 - Math.exp(-dt * 30));
    }
  }

  /** The leg of a standing paw falls short by d (body axes, body units): the paw comes along, and its next step will not go back there. */
  drag(i: number, f: Frame, d: THREE.Vector3, dt: number): void {
    const t = this.feet[i]!,
      k = 1 - Math.exp(-dt * 12);
    t.at.addScaledVector(f.left, d.x * k * f.scale).addScaledVector(f.fwd, d.z * k * f.scale);
    t.bx = clamp(t.bx + d.x * k, -0.03, 0.03);
    t.bz = clamp(t.bz + d.z * k, -0.045, 0.045);
  }

  private liftOff(i: number, dur: number, f: Frame, height: number): void {
    const t = this.feet[i]!;
    t.swing = t.fresh = true;
    t.u = 0;
    t.dur = dur;
    t.from.copy(t.at);
    t.n0.copy(t.n);
    t.h0.copy(t.h);
    t.lift0 = t.used;
    t.height = height * f.scale;
    this.steps++;
  }

  /**
   * vel: ground velocity of the body (world), turn rate about up. coord: 0..1 coordination, legs: leg length ratio, climb: on a wall.
   */
  update(dt: number, f: Frame, p: Pose, vel: THREE.Vector3, turn: number, coord: number, legs: number, climb: boolean, stiff: number): void {
    this.follow(f, dt);
    // The path under the body is only ground while a paw is on it.
    const last = this.trailP[this.head]!;
    let onFoot = false;
    for (const t of this.feet) if (t.free < 0.9) onFoot = true;
    if (!onFoot) this.trailCount = 0;
    else if (!this.trailCount || v.subVectors(f.pos, last).lengthSq() > (0.009 * f.scale) ** 2) {
      this.head = (this.head + 1) % TRAIL;
      this.trailP[this.head]!.copy(f.pos);
      this.trailN[this.head]!.copy(f.up);
      this.trailCount = Math.min(TRAIL, this.trailCount + 1);
    }
    const lin = vel.length() / f.scale,
      s = lin + Math.abs(turn) * 0.05;
    this.speed += (s - this.speed) * (1 - Math.exp(-dt * 16));
    const sp = this.speed,
      go = s > 0.018 || (this.moving && s > 0.008);
    // Stride length grows with speed (7.9 cm at 0.1 m/s to 12.6 cm at 0.3 m/s in measured rats); the swing time stays nearly constant.
    let len = 0.228 * Math.pow(Math.max(sp, 0.02), 0.47) * Math.pow(legs, 0.6) * (0.55 + 0.45 * coord) * (1 - 0.18 * stiff);
    if (climb) len = Math.min(len, 0.085 * legs);
    const wantBound = sp > (this.bound > 0.5 ? 0.6 : 0.7) && !climb ? 1 : 0;
    this.bound += clamp(wantBound - this.bound, -dt * 5, dt * 5);
    len *= 1 + 0.22 * this.bound;
    // Turning on the spot takes quick small steps: a paw cannot twist far under the body.
    const rate = Math.min(6.5, Math.max(sp / len, Math.abs(turn) * 1.9));
    this.rate = rate;
    const lag = lerp(lerp(0.3, 0.5, ss(sp, 0.2, 0.45)), 0.46, this.bound);
    this.lag = lag;
    const swingT = lerp(climb ? 0.17 : 0.145, 0.105, ss(sp, 0.2, 0.9)) * (1 + 0.25 * stiff) * (1 + 0.5 * (1 - coord));
    if (go && !this.moving) {
      // Set off with the paw that has the furthest to go.
      let best = 2,
        d = -1e9;
      for (let i = 0; i < 4; i++) {
        const t = this.feet[i]!;
        if (t.free > 0.3) continue;
        const e = v.subVectors(this.homeOf(f, p, i, home), t.at).dot(vel) + (i > 1 ? 1e-7 : 0);
        if (e > d) {
          d = e;
          best = i;
        }
      }
      this.phase = this.offset(best, lag) - Math.min(0.3, swingT * rate);
      this.idle = 0;
    }
    this.moving = go;
    if (go) this.phase = frac(this.phase + rate * dt + 1);
    this.amp += ((go ? 1 : 0) - this.amp) * (1 - Math.exp(-dt * (go ? 12 : 8)));
    this.idle += dt;
    let swinging = 0;
    for (const t of this.feet) if (t.swing) swinging++;

    for (let i = 0; i < 4; i++) {
      const t = this.feet[i]!,
        fore = i < 2;
      t.since += dt;
      const keep = Math.exp(-dt * (go || t.free > 0.3 ? 8 : 0.25));
      t.bx *= keep;
      t.bz *= keep;
      const sw = fore ? swingT * 1.18 : swingT;
      // The stance may not carry the paw further than the leg reaches.
      const travel = (fore ? 0.062 : 0.074) * legs * (1 + 0.12 * this.bound),
        duty = Math.min(1 - clamp(sw * rate, 0.12, 0.62), (travel * rate) / Math.max(sp, 0.01));
      const lead = go ? duty / (2 * Math.max(rate, 0.5)) : 0;
      if (t.free > 0.3) {
        // held by an action: come back down at home
        this.homeOf(f, p, i, home);
        if (t.free < 0.95) this.ground(i, f, home, t.n);
        else t.n.copy(f.up);
        t.at.lerp(home, 1 - Math.exp(-dt * 25));
        t.h.lerp(f.fwd, 1 - Math.exp(-dt * 25)).normalize();
        t.swing = false;
        t.lift += (0 - t.lift) * (1 - Math.exp(-dt * 20));
        t.held = true;
        continue;
      }
      if (t.held) {
        // Given back to the ground while still off it (just landed, let go of what it held): it steps down there, and does not stand on air.
        t.held = false;
        this.homeOf(f, p, i, home);
        this.ground(i, f, home, t.nTo);
        if (v.subVectors(home, t.at).length() > 0.008 * f.scale) {
          this.liftOff(i, 0.075, f, 0.002);
          swinging++;
        }
      }
      if (!t.swing) {
        this.homeOf(f, p, i, home);
        if (!go) this.ground(i, f, home, t.nTo);
        const dx = v.subVectors(home, t.at).length() / f.scale,
          still = !go || dx > 0.05;
        if (go) {
          const psi = frac(this.phase - this.offset(i, lag) + 2);
          const late = 1 - psi;
          if ((psi > duty && late > (1 - duty) * 0.45 && t.since > 0.03) || this.outOfReach(i, f, t, vel, legs)) {
            this.liftOff(i, clamp(late / Math.max(rate, 0.3), 0.075, 0.24), f, this.stepHeight(fore, coord, stiff, climb));
            swinging++;
          }
        }
        if (!t.swing && !go && still) {
          // Standing: a paw that is off its mark steps back, one at a time, sooner when it is far off.
          const off = dx > 0.012 && ((this.idle > 0.12 && dx > 0.02) || dx > 0.034 || this.idle > 1.2 + 2 * hash(this.steps + this.seed));
          // A posture that leaves the leg too short takes a quick step instead of dragging the paw.
          if (t.miss > 0.0025 && t.since > 0.35 && dx > 0.004) {
            this.liftOff(i, 0.11, f, 0.007);
            swinging++;
          } else if (off && swinging < (dx > 0.034 ? 2 : 1)) {
            this.liftOff(i, 0.15 + 0.04 * hash(this.steps), f, 0.006);
            swinging++;
            this.idle = Math.min(this.idle, 0.6);
          }
        }
      }
      if (t.swing) {
        t.u += dt / t.dur;
        const rem = Math.max(0, 1 - t.u) * t.dur + lead;
        // Aim where the paw's home will be at the middle of the coming stance.
        this.homeOf(f, p, i, home);
        if (go) {
          const back = fore ? -0.004 : -0.017,
            a = clamp(turn * rem, -0.7, 0.7);
          r.subVectors(home, f.pos)
            .addScaledVector(f.left, (i & 1 ? -1 : 1) * Math.min(0.011, Math.abs(turn) * 0.008) * f.scale)
            .addScaledVector(f.fwd, back * f.scale * Math.min(1, sp * 6));
          w.crossVectors(f.up, r);
          home.copy(f.pos).addScaledVector(r, Math.cos(a)).addScaledVector(w, Math.sin(a));
          // Land where the leg can hold on for the whole stance, not further ahead than it reaches.
          const z = r.dot(f.fwd) / f.scale,
            along = vel.dot(f.fwd) / f.scale,
            room = along > 0 ? (fore ? 0.074 : -0.02) - z : z - (fore ? 0.018 : -0.088);
          home.addScaledVector(vel, Math.max(0, 1 - t.u) * t.dur + Math.min(lead, Math.max(0, room) / Math.max(Math.abs(along), 0.02)));
          if (coord < 0.75) home.addScaledVector(f.left, (hash(this.steps * 3 + i) - 0.5) * 0.02 * (0.75 - coord) * f.scale);
        }
        this.ground(i, f, home, t.nTo);
        // A landing spot that jumps (the body was shoved, a wall came between) is followed at the speed of a leg, less and less near the end.
        // (Its own speed comes on top: a paw that is late must not fall behind for good.)
        const far = v.subVectors(home, t.to).length(),
          most = ((2.4 * Math.max(0, 1 - t.u) + 0.15) * f.scale + vel.length()) * dt;
        if (t.fresh || far <= most) t.to.copy(home);
        else t.to.addScaledVector(v, most / far);
        t.fresh = false;
        // Whirled away from its spot in mid-air, a paw stays up until it has somewhere useful to land.
        if (t.u >= 1 && far > 0.04 * f.scale) t.u = 0.8;
        if (t.u >= 1) {
          t.swing = false;
          t.since = 0;
          t.at.copy(t.to);
          t.n.copy(t.nTo);
          t.lift = 0;
          t.h.copy(f.fwd).applyAxisAngle(f.up, clamp(turn * lead, -0.5, 0.5));
          square(t.h, t.n).normalize();
        } else {
          const u = t.u,
            e = u * u * (3 - 2 * u),
            m = lerp(e, u, 0.25),
            arc = Math.sin(Math.PI * Math.pow(u, 0.8));
          const rise = Math.max(0, v.subVectors(t.to, t.from).dot(f.up));
          t.at.lerpVectors(t.from, t.to, m).addScaledVector(f.up, (t.height + rise * 0.9) * arc);
          t.n.lerpVectors(t.n0, t.nTo, e).normalize();
          t.h.lerpVectors(t.h0, f.fwd, e);
          square(t.h, t.n).normalize();
          // Peel off the toes, fold, then reach with the toes up and settle flat.
          const peel = (fore ? 0.95 : 0.7) * Math.sin(Math.PI * clamp(u / 0.62)),
            reach = (fore ? -0.35 : -0.25) * Math.sin(Math.PI * clamp((u - 0.55) / 0.45));
          t.lift = t.lift0 * (1 - ss(u, 0, 0.55)) + peel * (1 - 0.3 * stiff) + reach + ss(u, 0.6, 1) * this.stanceLift(i, f, t, sp);
        }
      } else t.lift = this.stanceLift(i, f, t, sp);
    }
  }

  /** A planted paw the body has left too far behind, ahead or inside: lift it now, whatever the rhythm says. */
  private outOfReach(i: number, f: Frame, t: Foot, vel: THREE.Vector3, legs: number): boolean {
    v.subVectors(t.at, f.pos).multiplyScalar(1 / f.scale);
    const s = vel.dot(f.fwd) / f.scale,
      z = v.dot(f.fwd) - s * 0.034,
      x = v.dot(f.left) * (i & 1 ? -1 : 1);
    const mid = i < 2 ? 0.043 : -0.049,
      half = 0.037 * legs;
    return t.miss > 0.00015 || (s >= 0 ? z < mid - half : z > mid + half) || (!this.narrow && x < (i < 2 ? 0.005 : 0.013));
  }
  /** Heel rises as the leg trails behind; a standing rat rests on the whole hind foot. */
  private stanceLift(i: number, f: Frame, t: Foot, sp: number): number {
    const z = v.subVectors(t.at, f.pos).dot(f.fwd) / f.scale,
      m = ss(sp, 0.03, 0.12);
    return i < 2 ? 0.5 * ss(z, 0.036, 0.0) * m : (0.16 + 0.55 * ss(z, -0.045, -0.088)) * m;
  }
  private stepHeight(fore: boolean, coord: number, stiff: number, climb: boolean): number {
    return ((fore ? 0.0095 : 0.0075) + 0.006 * this.bound + (climb ? 0.004 : 0)) * (1 - 0.55 * stiff) * (0.6 + 0.4 * coord);
  }
  /** Touch-down moment of a paw in the stride. */
  private offset(i: number, lag: number): number {
    const b = this.bound,
      right = lerp(0.5, this.lead, b);
    return i === 2 ? 0 : i === 3 ? right : i === 0 ? lag : lag + lerp(0.5, this.lead * 1.3, b);
  }

  /** Paw pose in model space: toe joint position and flat-foot orientation. rim: radius of the wheel it runs in (body units), 0 = plain ground. */
  pose(i: number, f: Frame, pos: THREE.Vector3, q: THREE.Quaternion, inv: THREE.Quaternion, rim: number): void {
    const t = this.feet[i]!;
    pos
      .subVectors(t.at, f.pos)
      .applyQuaternion(inv)
      .multiplyScalar(1 / f.scale);
    if (rim > 0) {
      // The track it runs on is rolled up into the rim.
      const a = pos.z / rim;
      pos.y += rim * (1 - Math.cos(a));
      pos.z = rim * Math.sin(a);
      v.set(0, Math.cos(a), -Math.sin(a));
    } else v.copy(t.n).applyQuaternion(inv);
    w.copy(t.h).applyQuaternion(inv);
    r.crossVectors(v, w).normalize();
    w.crossVectors(r, v);
    pos.addScaledVector(v, this.toeHeight[i]!);
    basisQ(r, v, w, q);
  }

  /** Sway of the body with the steps, added to the pose channels by the animator. */
  sway(c: number): number {
    return Math.cos(TAU * (this.phase - c));
  }
}
