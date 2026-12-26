import * as THREE from 'three';
import type { Act, Surroundings } from '../core/types';
import { D } from '../world/kinds';
import { at, Bucket, lin } from '../world/look/bucket';
import { noise3, shaped, sheet, turned } from '../world/look/forms';
import { ballForm, bitten, SEED, treatForm } from '../world/look/small';
import { clamp, hash, ss } from './anim/math';

type Kind = NonNullable<Act['holding']>;

/** An extruded pellet, long axis along x, broken off unevenly at both ends (m). */
const PELLET = { len: 0.0145, r: 0.0041 };
function pelletForm(): THREE.BufferGeometry {
  const { len, r } = PELLET,
    e = len / 2,
    side = [-1, -0.94, -0.5, 0, 0.5, 0.94, 1].map((t): [number, number] => [r * (Math.abs(t) === 1 ? 0.84 : 1), t * e]),
    b = new Bucket();
  const g = shaped(
    turned([[0, -e], ...side, [0, e]], 14),
    p => {
      const out = Math.hypot(p.x, p.z);
      if (out < 1e-4) return;
      const end = Math.abs(p.y) > len * 0.42 ? 1 : 0,
        q = 1 + 0.07 * noise3(p.y * 420, (p.x / out) * 2, (p.z / out) * 2) - 0.1 * end * Math.max(0, noise3(p.x * 500, 3, p.z * 500));
      p.x *= q;
      p.z *= q;
      p.y += end * 0.0011 * noise3(p.x * 380, p.z * 380, p.y > 0 ? 9 : 0);
    },
    true,
  );
  const tone = lin(0x8a785f);
  b.add(g, at(0, 0, 0, 0, 0, Math.PI / 2), { color: p => tone.clone().multiplyScalar(0.84 + 0.4 * noise3(p.x * 900, p.y * 900, p.z * 900)) });
  return b.build();
}
/** A mouthful of torn paper strips that hang down to both sides. */
function paperForm(): THREE.BufferGeometry {
  const b = new Bucket(),
    tone = lin(0xd8cebb);
  for (let i = 0; i < 9; i++) {
    const r = (k: number): number => hash(i * 17 + k),
      long = 0.022 + 0.014 * r(1),
      wide = 0.0022 + 0.0018 * r(2),
      lift = 0.0015 * (i % 3) - 0.001,
      fall = 14 + 16 * r(3),
      shift = 0.012 * (r(4) - 0.5),
      yaw = 1.1 * (r(5) - 0.5);
    const g = sheet(12, 2, (u, v, p) => {
      const x = (u - 0.5) * 2 * long,
        w = (v - 0.5) * 2 * wide,
        crease = 0.0012 * noise3(x * 260 + i * 9, w * 200, i);
      p.set(x + shift, lift - fall * x * x + crease, w + 0.003 * noise3(x * 90, i * 5, 1) + 0.0012 * (i - 4));
    });
    b.add(g, at(0, 0, 0, yaw), { color: p => tone.clone().multiplyScalar(0.86 + 0.2 * noise3(p.x * 300 + i, p.y * 300, p.z * 300)) });
  }
  return b.build();
}
const FORMS: Record<Kind, () => THREE.BufferGeometry> = { pellet: pelletForm, treat: treatForm, paper: paperForm, ball: ballForm };
const made = new Map<Kind, THREE.BufferGeometry>();
const form = (k: Kind): THREE.BufferGeometry => {
  let g = made.get(k);
  if (!g) made.set(k, (g = FORMS[k]()));
  return g;
};
let stuff: THREE.MeshStandardMaterial | null = null;
let willow: THREE.Material | null = null;
/** The stuff the ball on the ground is made of: it is the same ball between a rat's teeth. */
export const ballOf = (m: THREE.Material): void => void (willow = m);

/** Where the middle of a thing lies that hangs across the mouth, from the tips of the incisors (head axes; k: model metres in a metre). */
export function inTeeth(what: Kind, k: number, out: THREE.Vector3): THREE.Vector3 {
  const reach = (what === 'ball' ? D.ball.r * 0.86 : what === 'pellet' ? PELLET.r * 0.5 : 0.001) * k;
  return out.set(0, -0.4 * reach, reach);
}

const HANDS: ReadonlySet<Act['id']> = new Set(['eat', 'idle', 'sniff']);
/** Seconds from fingers to teeth. */
const HANDED = 0.16;
const v = new THREE.Vector3(),
  m4 = new THREE.Matrix4(),
  back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI),
  X = new THREE.Vector3(1, 0, 0),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  q3 = new THREE.Quaternion(),
  dir = new THREE.Vector3();

/** A dropped piece: how fast it sinks into the bedding (m/s), and how long before it is out of sight (s). */
const SETTLE = 0.004,
  GONE = 4;
/**
 * What a rat has in its paws or its teeth. Eaten food gets smaller bite by bite and is turned in the hands now and then; what it lets go of falls.
 * Forms and material are shared by all rats and made when the first one picks something up.
 */
export class Held {
  private mesh: THREE.Mesh | null = null;
  private kind: Kind | null = null;
  /** Share of the piece that is left, how far it is from the mouth to the hands, and how it is turned. */
  private left = 1;
  private inHand = 0;
  private turn = 0;
  private turnTo = 0;
  private wait = 0;
  private n = 0;
  /** Just picked up; and how a ball lies to the head. */
  private fresh = false;
  private readonly lie = new THREE.Quaternion();
  /** A piece on its way down: where it is, turned how, how fast it falls (world), and how long it has lain (s; below nothing while nothing falls). */
  private readonly spot = new THREE.Vector3();
  private readonly tilt = new THREE.Quaternion();
  private readonly way = new THREE.Vector3();
  private lain = -1;
  /** Where the thing is that is taken next: in the world, and from then on as seen from the teeth; and how much of the way to them is still to go. */
  private readonly from = new THREE.Matrix4();
  private readonly off = new THREE.Vector3();
  private readonly lay = new THREE.Quaternion();
  private readonly size = new THREE.Vector3();
  private far = 0;
  private due = false;

  constructor(private readonly root: THREE.Object3D) {}

  given(o: THREE.Object3D): void {
    o.updateWorldMatrix(true, false);
    this.from.copy(o.matrixWorld);
    this.due = true;
  }

  /**
   * bite: tips of the incisors and head: its rotation, a / b: the palms, all in model space; up: how surely both hands are at the mouth, 0..1.
   */
  update(
    doing: Act,
    dt: number,
    around: Surroundings | null,
    scale: number,
    bite: THREE.Vector3,
    head: THREE.Quaternion,
    a: THREE.Vector3,
    b: THREE.Vector3,
    up: number,
  ): void {
    const { holding: what, id: act, turn } = doing;
    if (what !== this.kind) this.take(what, doing.left ?? 1);
    const m = this.mesh;
    if (!m) return;
    if (!what) {
      this.sink(m, dt, around);
      return;
    }
    const food = what === 'pellet' || what === 'treat',
      // (The last crumb is taken into the mouth.)
      to = food && HANDS.has(act) ? ss(up, 0.6, 0.95) * ss(this.left, 0.05, 0.14) : 0;
    this.inHand += clamp(to - this.inHand, -dt / 0.2, dt / 0.2);
    if (food) this.left += ((doing.left ?? 1) - this.left) * (1 - Math.exp(-dt * 9));
    if (food && act === 'eat') {
      this.wait -= dt;
      if (this.wait < 0) {
        this.n++;
        this.wait = 0.9 + 1.6 * hash(this.n * 5);
        this.turnTo = 1.3 * hash(this.n * 5 + 1) - 0.65;
      }
    }
    this.turn += (this.turnTo - this.turn) * (1 - Math.exp(-dt * 7));
    const k = 1 / scale;
    // Across the mouth, behind the incisors' tips ...
    inTeeth(what, k, m.position).applyQuaternion(head).add(bite);
    m.quaternion.copy(head);
    if (what === 'ball' && turn) {
      // Held fast as it was when the teeth closed on it.
      if (this.fresh) this.lie.multiplyQuaternions(this.root.quaternion, head).invert().multiply(turn);
      m.quaternion.multiply(this.lie);
      turn.multiplyQuaternions(this.root.quaternion, m.quaternion);
    }
    this.fresh = false;
    if (this.inHand > 0) {
      // ... or between the palms, pointing at the mouth and close enough to be bitten.
      v.copy(a).add(b).multiplyScalar(0.5);
      dir.subVectors(bite, v);
      const far = dir.length(),
        half = 0.5 * k * this.left * (what === 'pellet' ? PELLET.len : SEED);
      dir.multiplyScalar(1 / Math.max(far, 1e-5));
      v.addScaledVector(dir, clamp(far - half, -0.003, 0.005));
      m.position.lerp(v, this.inHand);
      q.setFromUnitVectors(X, dir);
      q2.setFromAxisAngle(X, this.turn).premultiply(head);
      q.premultiply(q2.multiply(q3.copy(head).invert()));
      m.quaternion.slerp(q, this.inHand);
    }
    const s = what === 'treat' ? bitten(this.left) * ss(this.left, 0, 0.08) : food ? this.left : 1,
      thick = (0.55 + 0.45 * s) * ss(s, 0, 0.12);
    m.scale.set(s * k, thick * k, thick * k);
    if (this.far > 0) this.carry(m, dt, bite, head);
  }
  /** The last bit of the way from the fingers: it does not leap into the mouth, it is drawn in, and goes where the head goes. */
  private carry(m: THREE.Mesh, dt: number, bite: THREE.Vector3, head: THREE.Quaternion): void {
    const { root, off, lay, size } = this;
    if (this.far === 1) {
      m4.compose(root.position, root.quaternion, root.scale).invert().multiply(this.from).decompose(off, lay, size);
      // (A left hand is the mirror of a right one, and so is what hangs on it: a seed turned round looks the same.)
      if (size.x < 0) lay.multiply(back);
      size.x = Math.abs(size.x);
      q.copy(head).invert();
      off.sub(bite).applyQuaternion(q);
      lay.premultiply(q);
    }
    const k = ss(this.far, 0, 1);
    m.position.lerp(v.copy(off).applyQuaternion(head).add(bite), k);
    m.quaternion.slerp(q.multiplyQuaternions(head, lay), k);
    m.scale.lerp(size, k);
    this.far = Math.max(0, this.far - dt / HANDED);
  }

  private take(what: Act['holding'], left: number): void {
    const m = this.mesh,
      food = this.kind === 'pellet' || this.kind === 'treat';
    this.kind = what;
    this.lain = -1;
    // (Whatever it is, it was picked up with the teeth.)
    this.inHand = 0;
    this.fresh = true;
    this.far = what && this.due ? 1 : 0;
    this.due = false;
    if (!what) {
      // Eaten up, laid down or handed on: gone. Let go of: it drops from where it was.
      if (!m) return;
      if (food && left > 0.08) {
        m.updateWorldMatrix(true, false);
        m.matrixWorld.decompose(this.spot, this.tilt, v);
        this.way.set(0, 0, 0);
        this.lain = 0;
      } else m.visible = false;
      return;
    }
    this.left = left;
    if (!this.mesh) {
      stuff ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
      this.mesh = new THREE.Mesh(form(what), stuff);
      this.mesh.name = 'held';
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      this.root.add(this.mesh);
    }
    this.mesh.geometry = form(what);
    this.mesh.material = (what === 'ball' && willow) || stuff!;
    this.mesh.visible = true;
  }

  /** Down onto whatever is under it, and there slowly in among the bedding. */
  private sink(m: THREE.Mesh, dt: number, around: Surroundings | null): void {
    if (this.lain < 0) return;
    const p = this.spot;
    if (this.lain > 0) {
      this.lain += dt;
      p.y -= SETTLE * dt;
    } else {
      const floor = (around ? around.height(p) : -Infinity) + PELLET.r * 0.6;
      this.way.y -= 9.81 * dt;
      p.addScaledVector(this.way, dt);
      if (p.y < floor) {
        p.y = floor;
        this.lain = dt;
      }
    }
    if (this.lain > GONE) {
      this.lain = -1;
      m.visible = false;
      return;
    }
    // It hangs on the rat it fell from but keeps its place in the world.
    m.position.copy(this.root.worldToLocal(v.copy(p)));
    m.quaternion.copy(this.root.getWorldQuaternion(q).invert()).multiply(this.tilt);
  }
}
