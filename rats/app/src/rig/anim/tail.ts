import * as THREE from 'three';
import { clamp, eulerQ, lerp, limitQ } from './math';
import { bone, type Rig, TAIL } from './rig';
import type { Frame } from './gait';

const q = new THREE.Quaternion(), dq = new THREE.Quaternion(), held = new THREE.Quaternion(), par = new THREE.Quaternion(), inv = new THREE.Quaternion();
const d = new THREE.Vector3(), t = new THREE.Vector3(), old = new THREE.Vector3(), prevHeld = new THREE.Vector3(), prevDir = new THREE.Vector3(), g = new THREE.Vector3();
const FLOPPY = 1 / 110;

/** The shape the rat asks of its tail. */
export interface TailPose { up: number; side: number; curl: number; curlX: number; hold: number; }

/** Tail as a hanging chain in the world: muscle holds a shape (firm at the root, limp at the tip), the rest is inertia, gravity and the ground. */
export class Tail {
  private readonly p: THREE.Vector3[] = []; private readonly vel: THREE.Vector3[] = []; private readonly want: THREE.Vector3[] = [];
  readonly out: THREE.Quaternion[] = [];
  private ready = false; private readonly first: number;
  constructor(private readonly rig: Rig) {
    this.first = bone('tail1');
    for (let i = 0; i <= TAIL; i++) { this.p.push(new THREE.Vector3()); this.vel.push(new THREE.Vector3()); }
    for (let i = 0; i < TAIL; i++) { this.out.push(new THREE.Quaternion()); this.want.push(new THREE.Vector3()); }
  }
  reset(): void { this.ready = false; }

  /** base: tail root joint, qPelvis: pelvis rotation, both model space. ground: whether the plane under the body is there to lie on. */
  update(dt: number, f: Frame, base: THREE.Vector3, qPelvis: THREE.Quaternion, s: TailPose, length: number, ground: boolean): void {
    const L = f.scale * length, p = this.p;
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
      for (let i = 0; i < TAIL; i++) { p[i + 1]!.copy(p[i]!).addScaledVector(this.want[i]!, this.rig.tailLen[i]! * L); this.vel[i + 1]!.set(0, 0, 0); }
    }
    const steps = clamp(Math.ceil(dt / FLOPPY), 1, 5), h = Math.min(dt, 0.05) / steps;
    for (let k = 0; k < steps && h > 0; k++) this.step(h, f, L, s.hold, ground);
    // Bone rotations: smallest turn from each parent, inside the joint limits; the chain takes the limited shape back.
    par.copy(f.q).multiply(qPelvis);
    for (let i = 0; i < TAIL; i++) {
      d.subVectors(p[i + 1]!, p[i]!).normalize().applyQuaternion(inv.copy(par).invert());
      const o = this.out[i]!; q.setFromUnitVectors(this.rig.tailDir[i]!, d); limitQ(q, this.rig.lim[this.first + i]!);
      const a = o.angleTo(q), most = Math.max(dt, 1e-3) * 24; if (a > most && !fresh) { o.slerp(q, most / a); limitQ(o, this.rig.lim[this.first + i]!); } else o.copy(q);
      par.multiply(o); p[i + 1]!.copy(this.rig.tailDir[i]!).applyQuaternion(par).multiplyScalar(this.rig.tailLen[i]! * L).add(p[i]!);
    }
  }

  private step(h: number, f: Frame, L: number, hold: number, ground: boolean): void {
    const p = this.p, drag = Math.exp(-h * 9);
    for (let i = 0; i < TAIL; i++) {
      const a = p[i]!, b = p[i + 1]!, u = this.vel[i + 1]!, want = this.want[i]!, x = i / (TAIL - 1);
      old.copy(b);
      u.multiplyScalar(drag); u.addScaledVector(g.set(0, -9.8, 0), h * 0.9);
      b.addScaledVector(u, h);
      // Follow the held bend from wherever the joint before it really points.
      if (i === 0) t.copy(want); else t.copy(want).applyQuaternion(dq.setFromUnitVectors(prevHeld, prevDir)).lerp(want, hold * 0.6).normalize();
      const stiff = lerp(lerp(90, 7, Math.pow(x, 0.6)), lerp(140, 60, x), hold);
      t.multiplyScalar(this.rig.tailLen[i]! * L).add(a);
      b.lerp(t, 1 - Math.exp(-h * stiff));
      if (ground) {
        const r = Math.max(0.0012, this.rig.info.tailRadius[i]! * 0.55 * (i < 3 ? 0.5 : 1)) * f.scale, y = d.subVectors(b, f.pos).dot(f.up) - r;
        if (y < 0) { b.addScaledVector(f.up, -y); d.subVectors(b, old); d.addScaledVector(f.up, -d.dot(f.up)); b.addScaledVector(d, -(1 - Math.exp(-h * 14))); }
      }
      d.subVectors(b, a); d.normalize();
      b.copy(a).addScaledVector(d, this.rig.tailLen[i]! * L);
      u.subVectors(b, old).multiplyScalar(1 / h);
      if (u.lengthSq() > 9) u.setLength(3);
      prevHeld.copy(want); prevDir.copy(d);
    }
  }
}
