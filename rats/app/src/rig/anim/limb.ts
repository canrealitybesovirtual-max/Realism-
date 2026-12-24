import * as THREE from 'three';
import { basisQ, clamp, limitQ } from './math';
import { bone, type Rig } from './rig';

const a = new THREE.Vector3(),
  b = new THREE.Vector3(),
  c = new THREE.Vector3(),
  W = new THREE.Vector3(),
  K = new THREE.Vector3(),
  E = new THREE.Vector3(),
  axis = new THREE.Vector3(),
  pole = new THREE.Vector3(),
  u = new THREE.Vector3();
const q1 = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  q3 = new THREE.Quaternion(),
  qA = new THREE.Quaternion(),
  inv = new THREE.Quaternion(),
  turn = new THREE.Quaternion();
const bu = new THREE.Quaternion(),
  bl = new THREE.Quaternion(),
  bf = new THREE.Quaternion(),
  bA = new THREE.Quaternion();
const PASSES = 6,
  X = new THREE.Vector3(1, 0, 0),
  /** From the root of the fingers to the hollow of the hand. */
  GRIP = new THREE.Vector3(0, -0.0035, 0.001);

const frameQ = (dir: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion => {
  a.copy(dir);
  b.copy(up).addScaledVector(a, -up.dot(a)).normalize();
  c.crossVectors(a, b);
  return basisQ(a, b, c, out);
};
const bendX = (v: THREE.Vector3, x: number, out: THREE.Vector3): THREE.Vector3 => {
  const s = Math.sin(x),
    k = Math.cos(x);
  return out.set(v.x, v.y * k - v.z * s, v.y * s + v.z * k);
};

/**
 * One leg: two long bones and a foot that rolls over its toe joint. The elbow / knee is a true hinge about the rig's x axis, the shoulder / hip takes the rest.
 * The target is the toe joint, so a planted paw stays exactly where it is while the heel lifts.
 */
export class Limb {
  readonly iu: number;
  readonly il: number;
  readonly ifoot: number;
  readonly itoe: number;
  /** Bone vectors at rest: upper, lower, ankle to toe joint; direction and bend side of the whole leg at rest. */
  private readonly o1: THREE.Vector3;
  private readonly o2: THREE.Vector3;
  private readonly foot: THREE.Vector3;
  private readonly restAxis = new THREE.Vector3();
  private readonly restPole = new THREE.Vector3();
  /** dist² = k + 2 r cos(x - mid), and the distances the hinge limits allow. */
  private readonly k: number;
  private readonly r: number;
  private readonly mid: number;
  private readonly near: number;
  private readonly far: number;
  /** Results, local rotations. */
  readonly qu = new THREE.Quaternion();
  readonly ql = new THREE.Quaternion();
  readonly qf = new THREE.Quaternion();
  readonly qt = new THREE.Quaternion();
  /** Heel lift used, and how far (and which way) from the target it ended (m). */
  lift = 0;
  miss = 0;
  readonly err = new THREE.Vector3();
  private readonly side: number;
  constructor(
    private readonly rig: Rig,
    fore: boolean,
    left: boolean,
  ) {
    this.side = left === fore ? 1 : -1;
    const s = left ? '_l' : '_r',
      names = fore ? (['humerus', 'radius', 'hand', 'fingers'] as const) : (['femur', 'tibia', 'foot', 'toes'] as const);
    [this.iu, this.il, this.ifoot, this.itoe] = names.map((n) => bone(`${n}${s}` as Parameters<typeof bone>[0])) as [
      number,
      number,
      number,
      number,
    ];
    const p = (this.o1 = rig.off[this.il]!),
      q = (this.o2 = rig.off[this.ifoot]!);
    this.foot = rig.off[this.itoe]!;
    const B = p.y * q.y + p.z * q.z,
      C = p.z * q.y - p.y * q.z;
    this.k = p.lengthSq() + q.lengthSq() + 2 * p.x * q.x;
    this.r = Math.hypot(B, C);
    this.mid = Math.atan2(C, B);
    const l = rig.lim[this.il]!,
      d = (x: number) =>
        Math.sqrt(
          this.k +
            2 * this.r * Math.cos(clamp(x, this.mid > 0 ? this.mid - Math.PI : -9, this.mid > 0 ? 9 : this.mid + Math.PI) - this.mid),
        );
    this.near = Math.min(d(l[0]!), d(l[1]!));
    this.far = Math.max(d(l[0]!), d(l[1]!));
    this.restAxis.copy(p).add(q).normalize();
    this.restPole.copy(p).addScaledVector(this.restAxis, -p.dot(this.restAxis)).normalize();
  }
  /** How far the upper joint is from being able to keep a planted paw (m); out = direction it should move. */
  short(top: THREE.Vector3, toe: THREE.Vector3, qFoot: THREE.Quaternion, legs: number, most: number, out: THREE.Vector3): number {
    this.ankle(toe, qA.copy(qFoot).multiply(q3.setFromAxisAngle(X, most)), out).sub(top);
    const d = out.length(),
      over = d - this.far * legs * 0.97;
    out.multiplyScalar(1 / Math.max(d, 1e-6));
    return over;
  }
  /** Ankle position that puts the toe joint on `toe` with the foot turned by q. */
  private ankle(toe: THREE.Vector3, q: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.foot).applyQuaternion(q).negate().add(toe);
  }

  /** How far to swing the knee about the line from hip to ankle, on top of `out`, so that it comes to lie toward `to` (all in model space). */
  swivel(top: THREE.Vector3, to: THREE.Vector3, knee: THREE.Vector3, ankle: THREE.Vector3): number {
    axis.subVectors(ankle, top);
    const l = axis.length();
    if (l < 1e-5) return 0;
    axis.multiplyScalar(1 / l);
    a.subVectors(knee, top);
    a.addScaledVector(axis, -a.dot(axis));
    b.subVectors(to, top);
    b.addScaledVector(axis, -b.dot(axis));
    return Math.atan2(c.crossVectors(a, b).dot(axis), a.dot(b)) * this.side;
  }
  /** Middle of the grip of a hand, just under the root of its fingers, for the local rotations L of all bones. */
  palm(top: THREE.Vector3, qTop: THREE.Quaternion, L: readonly THREE.Quaternion[], legs: number, out: THREE.Vector3): void {
    q1.copy(qTop).multiply(L[this.iu]!);
    out.copy(this.o1).applyQuaternion(q1).multiplyScalar(legs).add(top);
    out.add(a.copy(this.o2).applyQuaternion(q1.multiply(L[this.il]!)).multiplyScalar(legs));
    out.add(a.copy(this.foot).add(GRIP).applyQuaternion(q1.multiply(L[this.ifoot]!)));
  }
  /** Knee (elbow) and ankle (wrist) of the last solution, model space. */
  bend(top: THREE.Vector3, qTop: THREE.Quaternion, legs: number, knee: THREE.Vector3, ankle: THREE.Vector3): void {
    q1.copy(qTop).multiply(this.qu);
    knee.copy(this.o1).applyQuaternion(q1).multiplyScalar(legs).add(top);
    ankle.copy(this.o2).applyQuaternion(q1.multiply(this.ql)).multiplyScalar(legs).add(knee);
  }

  /**
   * top: upper joint and qTop: rotation of the bone above it (model space); toe: target of the toe joint; qFoot: flat-foot orientation;
   * out: knee swung outward about the hip-ankle line; lift: wanted heel lift; curl: toe curl;
   * ground: 1 = planted (toes stay flat, the heel lifts further when the leg would not reach), 0 = free.
   */
  solve(
    top: THREE.Vector3,
    qTop: THREE.Quaternion,
    toe: THREE.Vector3,
    qFoot: THREE.Quaternion,
    lift: number,
    ground: number,
    curl: number,
    legs: number,
    out = 0,
  ): void {
    const far = this.far * legs * 0.9995,
      near = this.near * legs * 1.0005;
    let h = lift;
    this.ankle(toe, qA.copy(qFoot).multiply(q3.setFromAxisAngle(X, h)), W);
    if (ground > 0 && W.distanceTo(top) > far) {
      let lo = h,
        hi = 1.15;
      for (let i = 0; i < 8; i++) {
        const m = (lo + hi) / 2;
        if (this.ankle(toe, qA.copy(qFoot).multiply(q3.setFromAxisAngle(X, m)), W).distanceTo(top) > far) lo = m;
        else hi = m;
      }
      h = lift + (hi - lift) * ground;
      this.ankle(toe, qA.copy(qFoot).multiply(q3.setFromAxisAngle(X, h)), W);
    }
    if (ground < 1 && W.distanceTo(top) > far) {
      // A free paw that is asked too far straightens its wrist toward the target.
      q1.setFromUnitVectors(K.copy(this.foot).applyQuaternion(qA).normalize(), E.subVectors(toe, top).normalize()).multiply(qA);
      q2.copy(qA);
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 6; i++) {
        const m = (lo + hi) / 2;
        if (this.ankle(toe, qA.slerpQuaternions(q2, q1, m), W).distanceTo(top) > far) lo = m;
        else hi = m;
      }
      qA.slerpQuaternions(q2, q1, hi * (1 - ground));
      this.ankle(toe, qA, W);
    }
    this.lift = h;
    inv.copy(qTop).invert();
    // The ankle limits can turn the foot; then the leg is solved again for the ankle that still puts the toes on their spot.
    for (let pass = 0; ; pass++) {
      axis.subVectors(W, top).applyQuaternion(inv);
      const len = axis.length(),
        d = clamp(len, near, far) / legs;
      axis.multiplyScalar(1 / Math.max(len, 1e-6));
      const open = Math.acos(clamp((d * d - this.k) / (2 * this.r), -1, 1)),
        x = this.mid > 0 ? this.mid - open : this.mid + open;
      this.ql.setFromAxisAngle(X, x);
      u.copy(this.o1)
        .add(bendX(this.o2, x, E))
        .normalize();
      pole.copy(this.restPole).applyQuaternion(turn.setFromUnitVectors(this.restAxis, axis));
      if (out) pole.applyAxisAngle(axis, out * this.side);
      this.qu.copy(frameQ(axis, pole, q1)).multiply(frameQ(u, this.o1, q2).invert());
      limitQ(this.qu, this.rig.lim[this.iu]!);
      q1.copy(qTop).multiply(this.qu);
      q2.copy(q1).multiply(this.ql);
      E.copy(this.o1).applyQuaternion(q1).add(K.copy(this.o2).applyQuaternion(q2)).multiplyScalar(legs).add(top); // where the ankle really is
      this.qf.copy(q3.copy(q2).invert()).multiply(qA);
      if (limitQ(this.qf, this.rig.lim[this.ifoot]!)) qA.copy(q2).multiply(this.qf);
      K.copy(this.foot).applyQuaternion(qA).add(E);
      const miss = K.distanceTo(toe);
      if (pass === 0 || miss < this.miss) {
        this.miss = miss;
        this.err.subVectors(K, toe);
        bu.copy(this.qu);
        bl.copy(this.ql);
        bf.copy(this.qf);
        bA.copy(qA);
      }
      if (this.miss < 0.00008 || pass === PASSES) break;
      this.ankle(toe, qA, W).addScaledVector(K.sub(toe), -0.35);
    }
    this.qu.copy(bu);
    this.ql.copy(bl);
    this.qf.copy(bf);
    qA.copy(bA);
    // Toes flat on the ground whatever the foot does, or curled round what the paw holds.
    this.qt.copy(q3.copy(qA).invert()).multiply(qFoot);
    if (ground < 1) this.qt.slerp(q3.identity(), 1 - ground);
    if (curl) this.qt.premultiply(q3.setFromAxisAngle(X, curl));
    limitQ(this.qt, this.rig.lim[this.itoe]!);
  }
}
