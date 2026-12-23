import {
  BufferAttribute,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  type Camera,
  type Material,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import { makeRng } from '../../core/rng';
import type { Housing, QualityLevel } from '../../core/types';
import { DETAIL_LAYER } from '../../render/quality';
import { openSpot, type Bedding } from '../bedding';
import { CAGE, cageFloor } from '../kinds';
import type { Placed } from '../layout';
import type { Live } from './glsl';
import { THIN } from './litter';

/** Lumps drawn at most. Only the nearest ones in view are; beyond them the picture of the same lumps on the surface takes over. */
const MOST: Record<QualityLevel, number> = { low: 0, medium: 420, high: 700, ultra: 1700 };
/** Half size of a lump in metres, and how close they lie. */
const SIZE = [0.0062, 0.0112] as const;
const PITCH = 0.0122;
/** A lump's dome: rings this far from its crown, in radians, of so many points. What lies lower is buried. */
const RINGS = [0.62, 1.2, 1.8] as const;
const ROUND = 8;
/** Distances are sorted into this many bins to find how far the nearest ones reach. */
const BINS = 96;
const PER = 8;

/**
 * Soft lumps of torn paper lying all over the bedding. One small dome, bent for every lump to one of sixteen baked shapes and drawn
 * for the few hundred that are near and in view, so the pile has real depth where it is looked at closely and costs nothing elsewhere.
 */
export class Fluff {
  readonly mesh: Mesh;
  /** x, height over the bedding, z, turn, size, shape 0..15 and in its fraction when it goes, tilt, shade: for every lump there is. */
  private all = new Float32Array(0);
  private free = new Uint8Array(0);
  private count = 0;
  private far = new Float32Array(0);
  private readonly bins = new Uint16Array(BINS);
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;
  private most = MOST.high;
  private ready = 0;
  private stale = true;
  private readonly was = new Float32Array(17);
  private readonly m = new Matrix4();
  private readonly geometry = new InstancedBufferGeometry();

  constructor(
    material: Material,
    private readonly u: Live,
    private readonly bed: Bedding,
  ) {
    const g = this.geometry;
    dome(g);
    this.a = new InstancedBufferAttribute(new Float32Array(MOST.ultra * 4), 4).setUsage(DynamicDrawUsage);
    this.b = new InstancedBufferAttribute(new Float32Array(MOST.ultra * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aAt', this.a);
    g.setAttribute('aForm', this.b);
    g.instanceCount = 0;
    this.mesh = new Mesh(g, material);
    this.mesh.name = 'fluff';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.set(DETAIL_LAYER);
    this.mesh.onBeforeRender = (r, _scene, camera) => this.choose(r, camera);
    this.lay();
  }
  setQuality(q: QualityLevel): void {
    this.most = MOST[q];
    this.stale = true;
    if (!this.most) {
      this.geometry.instanceCount = this.ready = 0;
      this.u.uReach.value = 0;
    }
  }

  /** Where they lie: a loose jittered grid, more of them kicked up along the walls, a few over the lip and out on the table. */
  private lay(): void {
    const rng = makeRng(77);
    const out: number[] = [];
    const lump = (x: number, y: number, z: number, size: number): void => {
      out.push(x, y, z, rng() * 6.283, size, rng() * 16, rng.gauss(0, 0.42), rng.range(0.9, 1.06));
    };
    const size = (): number => rng.range(...SIZE);
    for (let z = CAGE.z0 + PITCH / 2; z < CAGE.z1; z += PITCH)
      for (let x = CAGE.x0 + PITCH / 2; x < CAGE.x1; x += PITCH) {
        const e = PITCH * 0.75;
        const s = size();
        const px = Math.min(Math.max(x + rng.range(-e, e), CAGE.x0 + s), CAGE.x1 - s);
        const pz = Math.min(Math.max(z + rng.range(-e, e), CAGE.z0 + s), CAGE.z1 - s);
        lump(px, rng.range(-0.0046, 0.0004), pz, s);
      }
    const along = 2 * (CAGE.x1 - CAGE.x0 + CAGE.z1 - CAGE.z0);
    for (let k = 0; k < 460; k++) {
      const t = rng() * along;
      const spilt = k < 26;
      const s = size() * (spilt ? 0.72 : 0.85);
      // Inward from the wire; what rats kick over the lip lies a hand's breadth out at most.
      const inward = spilt ? -(0.012 + rng() ** 2 * 0.034) : rng() ** 1.5 * 0.02;
      const [x, z] = edge(t, inward);
      if (spilt) lump(x, CAGE.y + s * 0.34, z, s);
      else lump(x, rng.range(-0.0045, 0.0035), z, s);
    }
    this.all = new Float32Array(out);
    this.count = out.length / PER;
    this.free = new Uint8Array(this.count).fill(1);
    this.far = new Float32Array(this.count);
  }
  /** Leaves out the lumps that would lie inside something. */
  furnish(placed: readonly Placed[]): void {
    for (let i = 0; i < this.count; i++)
      this.free[i] = openSpot(this.all[i * PER]!, this.all[i * PER + 2]!, this.all[i * PER + 4]! * 0.62, placed) ? 1 : 0;
    this.stale = true;
  }
  /** Level of the bedding they lie on. */
  level(h: Housing): void {
    this.u.uLevel.value = cageFloor(h);
    this.stale = true;
  }

  /** Picks the nearest lumps in view. What it picks reaches the graphics card with the next picture. */
  private choose(r: WebGLRenderer, camera: Camera): void {
    const g = this.geometry;
    g.instanceCount = this.ready;
    if (!this.most || !(camera as PerspectiveCamera).isPerspectiveCamera) return;
    const w = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    if (!this.stale && !this.moved(w, p)) return;
    this.stale = false;
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const e = this.m.elements;
    const tall = r.getRenderTarget()?.height ?? r.domElement.height;
    // Seen smaller than a few pixels a lump is no better than its picture.
    const reach = Math.min(2.4, (tall * p[5]! * SIZE[1]) / 7);
    const { all, free, far, bins, count, bed } = this;
    const level = this.u.uLevel.value;
    const spread = Math.max(p[0]!, p[5]!) * 0.016;
    bins.fill(0);
    let n = 0;
    for (let i = 0; i < count; i++) {
      far[i] = -1;
      if (!free[i]) continue;
      const k = i * PER;
      const x = all[k]!;
      const z = all[k + 2]!;
      const y = all[k + 1]! > 0.1 ? all[k + 1]! : level + bed.offset(x, z);
      const cw = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
      if (cw < 0.01 || cw > reach) continue;
      const room = cw + spread;
      if (Math.abs(e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) > room) continue;
      if (Math.abs(e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) > room) continue;
      // Sorted by distance and turn together: all of the near ones stay, fewer and fewer of the farther ones.
      const turn = all[k + 5]!;
      const d = cw * (1 + THIN * (turn - Math.floor(turn)));
      if (d > reach) continue;
      far[i] = d;
      n++;
      const bin = Math.min(BINS - 1, Math.floor((d / reach) * BINS));
      bins[bin] = bins[bin]! + 1;
    }
    let last = BINS;
    if (n > this.most) {
      let sum = 0;
      last = 0;
      while (sum + bins[last]! <= this.most) sum += bins[last++]!;
    }
    const limit = (reach * last) / BINS;
    const A = this.a.array;
    const B = this.b.array;
    let at = 0;
    for (let i = 0; i < count; i++) {
      if (far[i]! < 0 || far[i]! >= limit) continue;
      const k = i * PER;
      for (let c = 0; c < 4; c++) {
        A[at * 4 + c] = all[k + c]!;
        B[at * 4 + c] = all[k + 4 + c]!;
      }
      at++;
    }
    this.ready = at;
    this.a.needsUpdate = this.b.needsUpdate = true;
    this.u.uReach.value = limit;
  }
  /** Has the view changed since lumps were last picked? Remembers it. */
  private moved(w: readonly number[], p: readonly number[]): boolean {
    let far = 0;
    for (let i = 0; i < 16; i++) far = Math.max(far, Math.abs(w[i]! - this.was[i]!));
    if (far < 0.004 && Math.abs(p[5]! - this.was[16]!) < 0.02) return false;
    for (let i = 0; i < 16; i++) this.was[i] = w[i]!;
    this.was[16] = p[5]!;
    return true;
  }
  dispose(): void {
    this.geometry.dispose();
  }
}

/** Point `inward` metres from the wire, `t` metres round the cage. */
function edge(t: number, inward: number): [number, number] {
  const w = CAGE.x1 - CAGE.x0;
  const l = CAGE.z1 - CAGE.z0;
  if (t < w) return [CAGE.x0 + t, CAGE.z0 + inward];
  if (t < 2 * w) return [CAGE.x0 + t - w, CAGE.z1 - inward];
  if (t < 2 * w + l) return [CAGE.x0 + inward, CAGE.z0 + t - 2 * w];
  return [CAGE.x1 - inward, CAGE.z0 + t - 2 * w - l];
}

/** Directions from a lump's middle, each ring turned half a step against the last. The shader gives them their distances. */
function dome(g: InstancedBufferGeometry): void {
  const P: number[] = [0, 1, 0];
  const I: number[] = [];
  RINGS.forEach((a, k) => {
    for (let i = 0; i < ROUND; i++) {
      const t = ((i + (k % 2) / 2) / ROUND) * Math.PI * 2;
      P.push(Math.sin(a) * Math.sin(t), Math.cos(a), Math.sin(a) * Math.cos(t));
      const next = (i + 1) % ROUND;
      const here = 1 + k * ROUND;
      if (!k) {
        I.push(0, here + i, here + next);
        continue;
      }
      const up = here - ROUND;
      // Odd rings lie half a step ahead of the one above, even ones half a step behind.
      const [a0, a1] = k % 2 ? [i, next] : [(i + ROUND - 1) % ROUND, i];
      I.push(up + a0, here + i, up + a1, up + (k % 2 ? a1 : i), here + i, here + next);
    }
  });
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
}
