import * as THREE from 'three';
import type { Act, BehaviourId } from '../core/types';
import { D } from '../world/kinds';
import { at, Bucket, lin } from '../world/look/bucket';
import { noise3, shaped, sheet, turned } from '../world/look/forms';
import { ballForm, treatForm } from '../world/look/small';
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

const HANDS: ReadonlySet<BehaviourId> = new Set(['eat', 'idle', 'sniff']);
const v = new THREE.Vector3(),
  X = new THREE.Vector3(1, 0, 0),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  q3 = new THREE.Quaternion(),
  dir = new THREE.Vector3();

/**
 * What a rat has in its paws or its teeth. Eaten food gets smaller bite by bite and is turned in the hands now and then.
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

  constructor(private readonly root: THREE.Object3D) {}

  /**
   * bite: tips of the incisors and head: its rotation, a / b: the palms, all in model space; up: how surely both hands are at the mouth, 0..1.
   */
  update(
    what: Act['holding'],
    act: BehaviourId,
    dt: number,
    scale: number,
    bite: THREE.Vector3,
    head: THREE.Quaternion,
    a: THREE.Vector3,
    b: THREE.Vector3,
    up: number,
  ): void {
    if (what !== this.kind) this.take(what);
    const m = this.mesh;
    if (!m || !what) return;
    const food = what === 'pellet' || what === 'treat',
      to = food && HANDS.has(act) ? ss(up, 0.6, 0.95) : 0;
    this.inHand += clamp(to - this.inHand, -dt / 0.2, dt / 0.2);
    if (food && act === 'eat') {
      this.left -= (this.left - 0.34) * (1 - Math.exp(-dt / 16));
      this.wait -= dt;
      if (this.wait < 0) {
        this.n++;
        this.wait = 0.9 + 1.6 * hash(this.n * 5);
        this.turnTo = 1.3 * hash(this.n * 5 + 1) - 0.65;
      }
    }
    this.turn += (this.turnTo - this.turn) * (1 - Math.exp(-dt * 7));
    const k = 1 / scale,
      reach = (what === 'ball' ? D.ball.r * 0.86 : what === 'pellet' ? PELLET.r * 0.5 : 0.001) * k;
    // Across the mouth, behind the incisors' tips ...
    m.position
      .set(0, -0.4 * reach, reach)
      .applyQuaternion(head)
      .add(bite);
    m.quaternion.copy(head);
    if (this.inHand > 0) {
      // ... or between the palms, pointing at the mouth and close enough to be bitten.
      v.copy(a).add(b).multiplyScalar(0.5);
      dir.subVectors(bite, v);
      const far = dir.length(),
        half = 0.5 * k * this.left * (what === 'pellet' ? PELLET.len : 0.0104);
      dir.multiplyScalar(1 / Math.max(far, 1e-5));
      v.addScaledVector(dir, clamp(far - half, -0.003, 0.005));
      m.position.lerp(v, this.inHand);
      q.setFromUnitVectors(X, dir);
      q2.setFromAxisAngle(X, this.turn).premultiply(head);
      q.premultiply(q2.multiply(q3.copy(head).invert()));
      m.quaternion.slerp(q, this.inHand);
    }
    const s = food ? this.left : 1;
    m.scale.set(s * k, (0.55 + 0.45 * s) * k, (0.55 + 0.45 * s) * k);
  }

  private take(what: Act['holding']): void {
    this.kind = what;
    this.left = 1;
    if (!what) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (!this.mesh) {
      stuff ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
      this.mesh = new THREE.Mesh(form(what), stuff);
      this.mesh.name = 'held';
      this.mesh.castShadow = this.mesh.receiveShadow = true;
      this.root.add(this.mesh);
    }
    this.mesh.geometry = form(what);
    this.mesh.visible = true;
  }
}
