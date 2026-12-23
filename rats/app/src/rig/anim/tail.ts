import * as THREE from 'three';
import type { Surroundings } from '../../core/types';
import { clamp, eulerQ, lerp, limitQ } from './math';
import { bone, type Rig, TAIL } from './rig';
import type { Frame } from './gait';

const q = new THREE.Quaternion(),
  dq = new THREE.Quaternion(),
  held = new THREE.Quaternion(),
  par = new THREE.Quaternion(),
  inv = new THREE.Quaternion();
const d = new THREE.Vector3(),
  t = new THREE.Vector3(),
  old = new THREE.Vector3(),
  prevHeld = new THREE.Vector3(),
  prevDir = new THREE.Vector3(),
  g = new THREE.Vector3();
const slope = new THREE.Vector3(),
  probe = new THREE.Vector3();
const FLOPPY = 1 / 110;

/** The shape the rat asks of its tail. */
export interface TailPose {
  up: number;
  side: number;
  curl: number;
  curlX: number;
  hold: number;
}

/** Tail as a hanging chain in the world: muscle holds a shape (firm at the root, limp at the tip), the rest is inertia, gravity and the ground. */
export class Tail {
  private readonly p: THREE.Vector3[] = [];
  private readonly vel: THREE.Vector3[] = [];
  private readonly want: THREE.Vector3[] = [];
  readonly out: THREE.Quaternion[] = [];
  /** There is a floor for it to lie on. */
  private lies = false;
  private ready = false;
  private readonly first: number;
  /** The side it takes round an obstacle: the way it already bends. */
  private lean = 1;
  /** World height of the ground under each joint (NaN: nothing there), looked up a few joints per frame. */
  private readonly under = new Float64Array(TAIL + 1);
  private turnOf = 0;
  private around: Surroundings | null = null;
  /** The first joints fold far enough for a tail to lie flat behind a rat that sits upright. */
  private readonly lim: Float64Array[];
  constructor(private readonly rig: Rig) {
    this.first = bone('tail1');
    this.lim = Array.from({ length: TAIL }, (_, i) => rig.lim[this.first + i]!.map((l, k) => (i < 4 && k < 4 ? 2.3 * l : l)));
    for (let i = 0; i <= TAIL; i++) {
      this.p.push(new THREE.Vector3());
      this.vel.push(new THREE.Vector3());
    }
    for (let i = 0; i < TAIL; i++) {
      this.out.push(new THREE.Quaternion());
      this.want.push(new THREE.Vector3());
    }
  }
  reset(): void {
    this.ready = false;
  }

  /** base: tail root joint, qPelvis: pelvis rotation, both model space. ground: whether the plane under the body is there to lie on. */
  update(
    dt: number,
    f: Frame,
    base: THREE.Vector3,
    qPelvis: THREE.Quaternion,
    s: TailPose,
    length: number,
    ground: boolean,
    around: Surroundings | null,
  ): void {
    const L = f.scale * length,
      p = this.p;
    this.around = f.up.y > 0.8 ? around : null;
    held.copy(f.q).multiply(qPelvis);
    // The held shape, joint by joint, in the world.
    for (let i = 0; i < TAIL; i++) {
      const bend = i === 0 ? 1 : 0;
      held.multiply(eulerQ(s.up * bend + s.curlX * (i > 0 ? 1 : 0), s.side * bend + s.curl * (i > 0 ? 1 : 0), 0, q));
      this.want[i]!.copy(this.rig.tailDir[i]!).applyQuaternion(held);
    }
    p[0]!.copy(base).multiplyScalar(f.scale).applyQuaternion(f.q).add(f.pos);
    const fresh = !this.ready;
    if (fresh) {
      this.ready = true;
      for (let i = 0; i < TAIL; i++) {
        p[i + 1]!.copy(p[i]!).addScaledVector(this.want[i]!, this.rig.tailLen[i]! * L);
        this.around?.push(p[i + 1]!, p[i]!, 0.003 * f.scale);
        this.vel[i + 1]!.set(0, 0, 0);
      }
    }
    this.lies = ground;
    if (this.around) this.feel(f, fresh ? TAIL : 3);
    const tip = d.subVectors(p[TAIL]!, p[1]!).dot(f.left);
    if (Math.abs(tip) > 0.01) this.lean = Math.sign(tip);
    const steps = clamp(Math.ceil(dt / FLOPPY), 1, 5),
      h = Math.min(dt, 0.05) / steps;
    for (let k = 0; k < steps && h > 0; k++) this.step(h, f, L, s.hold, ground);
    // Bone rotations: smallest turn from each parent, inside the joint limits; the chain takes the limited shape back.
    par.copy(f.q).multiply(qPelvis);
    const most = fresh ? Infinity : Math.max(dt, 1e-3) * 24;
    for (let i = 0; i < TAIL; i++) {
      this.turn(i, most, 1);
      // The limits can lay a joint back into a wall: a tail in a corner gives more, and faster, than one in the open.
      const r = this.rig.info.tailRadius[i]! * 0.4 * f.scale;
      this.place(i, L);
      const hit = this.clear(i, p[i + 1]!, p[i]!, f, r);
      if (hit) {
        this.turn(i, 3 * most, hit > 1 ? 1.9 : 1);
        this.place(i, L);
      }
      if (hit > 1 && this.clear(i, p[i + 1]!, p[i]!, f, 0.5 * r) > 1) {
        this.turn(i, 3 * most, 2.8);
        this.place(i, L);
      }
      par.multiply(this.out[i]!);
    }
  }

  /** Joint i from its parent toward the point the chain has found for the next one, at most `most` radians on from last frame. */
  private turn(i: number, most: number, give: number): void {
    const o = this.out[i]!,
      lim = this.lim[i]!;
    d.subVectors(this.p[i + 1]!, this.p[i]!)
      .normalize()
      .applyQuaternion(inv.copy(par).invert());
    q.setFromUnitVectors(this.rig.tailDir[i]!, d);
    limitQ(q, lim, give);
    const a = o.angleTo(q);
    if (a > most) {
      q.copy(o.slerp(q, most / a));
      limitQ(q, lim, give);
    }
    o.copy(q);
  }
  /** Puts the next point where joint i really points. */
  private place(i: number, L: number): void {
    const b = this.p[i + 1]!.copy(this.rig.tailDir[i]!).applyQuaternion(this.out[i]!).applyQuaternion(par);
    b.multiplyScalar(this.rig.tailLen[i]! * L).add(this.p[i]!);
  }

  private feel(f: Frame, count: number): void {
    const a = this.around!,
      low = a.floor();
    for (let n = 0; n < count; n++) {
      const i = (this.turnOf = (this.turnOf % TAIL) + 1),
        q = this.p[i]!;
      // Looked for a little above, so that a joint that has just sunk in still finds the surface.
      probe.copy(q);
      probe.y = Math.max(q.y, low);
      probe.y += 0.01 * f.scale;
      const y = a.ground(probe, slope);
      this.under[i] = Number.isNaN(y) ? low : y;
    }
  }

  private step(h: number, f: Frame, L: number, hold: number, ground: boolean): void {
    const p = this.p,
      drag = Math.exp(-h * 9),
      a0 = this.around;
    for (let i = 0; i < TAIL; i++) {
      const a = p[i]!,
        b = p[i + 1]!,
        u = this.vel[i + 1]!,
        want = this.want[i]!,
        x = i / (TAIL - 1);
      old.copy(b);
      u.multiplyScalar(drag);
      u.addScaledVector(g.set(0, -9.8, 0), h * 0.9);
      b.addScaledVector(u, h);
      // Follow the held bend from wherever the joint before it really points.
      if (i === 0) t.copy(want);
      else
        t.copy(want)
          .applyQuaternion(dq.setFromUnitVectors(prevHeld, prevDir))
          .lerp(want, hold * 0.6)
          .normalize();
      const r = Math.max(0.0012, this.rig.info.tailRadius[i]! * 0.55 * (i < 3 ? 0.5 : 1)) * f.scale;
      if (ground && i > 0) {
        // What lies on the floor stays lying: muscle that lifts the whole tail has to be asked for.
        const up = t.dot(f.up),
          lie = clamp(1 - (this.over(i, a, f, r) - 0.004) / 0.02) * clamp(1 - hold * 1.6);
        if (up > -0.12) t.addScaledVector(f.up, (-0.12 - up) * lie * clamp(i / 3)).normalize();
      }
      const stiff = lerp(lerp(90, 7, Math.pow(x, 0.6)), lerp(140, 60, x), hold);
      t.multiplyScalar(this.rig.tailLen[i]! * L).add(a);
      b.lerp(t, 1 - Math.exp(-h * stiff));
      if (ground) {
        const y = this.over(i + 1, b, f, r);
        if (y < 0) {
          b.addScaledVector(f.up, -y);
          d.subVectors(b, old);
          d.addScaledVector(f.up, -d.dot(f.up));
          b.addScaledVector(d, -(1 - Math.exp(-h * 14)));
        }
      }
      d.subVectors(b, a).normalize();
      b.copy(a).addScaledVector(d, this.rig.tailLen[i]! * L);
      // Against a wall it slides along: out, back to its length, and again. One that meets it head on has to choose a side.
      if (a0)
        for (let n = 0; n < 4 && this.clear(i, b, a, f, r); n++) {
          u.multiplyScalar(0.7);
          d.subVectors(b, a);
          if (d.lengthSq() < 0.25 * (this.rig.tailLen[i]! * L) ** 2) d.addScaledVector(f.left, 0.5 * this.rig.tailLen[i]! * L * this.lean);
          d.normalize();
          b.copy(a).addScaledVector(d, this.rig.tailLen[i]! * L);
        }
      u.subVectors(b, old).multiplyScalar(1 / h);
      if (u.lengthSq() > 9) u.setLength(3);
      prevHeld.copy(want);
      prevDir.copy(d);
    }
  }
  /** Takes the end b of joint i out of the floor and, above all, out of walls. 0 = it was free, 1 = the floor, 2 = a wall. */
  private clear(i: number, b: THREE.Vector3, a: THREE.Vector3, f: Frame, r: number): number {
    const wall = this.around?.push(b, a, r) ? 2 : 0,
      y = this.lies ? this.over(i + 1, b, f, r) : 0;
    if (y > -0.0004) return wall;
    b.addScaledVector(f.up, -y);
    return this.around?.push(b, a, r) ? 2 : Math.max(1, wall);
  }
  /** Height of joint i, now at q, over the ground, less its thickness r. */
  private over(i: number, q: THREE.Vector3, f: Frame, r: number): number {
    return (this.around && i > 0 ? q.y - this.under[i]! : d.subVectors(q, f.pos).dot(f.up)) - r;
  }
}
