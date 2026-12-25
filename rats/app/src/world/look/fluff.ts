import {
  BufferAttribute,
  DynamicDrawUsage,
  Group,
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
import { footing, openSpot, type Bedding } from '../bedding';
import { CAGE, cageFloor } from '../kinds';
import type { Placed } from '../layout';
import type { Live } from './glsl';
import { THIN } from './litter';

/** Pieces drawn at most: how many as a finely rounded dome (those that look largest) and how many altogether. Only the nearest ones in view
 *  are; beyond them the picture of the same pieces on the surface takes over. */
const MOST: Record<QualityLevel, readonly [fine: number, all: number]> = {
  low: [40, 340],
  medium: [90, 780],
  high: [200, 1500],
  ultra: [420, 3200],
};
/** Weak devices look at every so many-th piece only: they lie sparser there, but reach farther. Those along the wire all stay: they break the edge. */
const SPARSE = { low: 3, medium: 1, high: 1, ultra: 1 } as const;
/** Half size of a crumb and of a larger flake in metres, and how close they lie. Torn paper is mostly crumbs, one in twelve is a flake. */
const CRUMB = [0.0022, 0.0095] as const;
const FLAKE = [0.0085, 0.015] as const;
const FLAKES = 0.1;
const PITCH = 0.0112;
/** Pieces along the wire: how many altogether, how many of them lie out on the table and how many on the lip of the tray. */
const ALONG = 1700,
  SPILT = 60,
  LIP = 420;
/** The first so many of the sixteen baked shapes are crumbs. */
const CRUMBS = 11;
/** A piece's dome: rings this far from its crown, in radians, of so many points. What lies lower is buried. */
const FINE = { rings: [0.42, 0.88, 1.36, 1.86], round: 11 } as const;
const COARSE = { rings: [0.72, 1.62], round: 8 } as const;
/** Distances and apparent sizes are sorted into this many bins to find where the nearest and the largest ones end. */
const BINS = 96;
const PER = 8;
/** Largest half size over distance that is told apart. */
const WIDE = 0.09;

/** One dome bent to every piece it is drawn for. */
class Domes {
  readonly mesh: Mesh;
  private readonly at: InstancedBufferAttribute;
  private readonly form: InstancedBufferAttribute;
  private readonly geometry = new InstancedBufferGeometry();
  /** Picked for the next picture. */
  ready = 0;

  constructor(material: Material, most: number, shape: typeof FINE | typeof COARSE) {
    const g = this.geometry;
    dome(g, shape.rings, shape.round);
    this.at = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    this.form = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aAt', this.at);
    g.setAttribute('aForm', this.form);
    g.instanceCount = 0;
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.receiveShadow = true;
    this.mesh.layers.set(DETAIL_LAYER);
  }
  /** What was picked during the last picture has reached the graphics card by now. */
  show(): void {
    this.geometry.instanceCount = this.ready;
  }
  put(all: Float32Array, k: number): void {
    const n = this.ready++ * 4;
    const A = this.at.array;
    const B = this.form.array;
    for (let c = 0; c < 4; c++) {
      A[n + c] = all[k + c]!;
      B[n + c] = all[k + 4 + c]!;
    }
  }
  sent(): void {
    this.at.needsUpdate = this.form.needsUpdate = true;
  }
  dispose(): void {
    this.geometry.dispose();
  }
}

/**
 * Soft crumbs and flakes of torn paper lying all over the bedding. Small domes, bent for every piece to one of sixteen baked shapes and
 * drawn for the many hundred that are near and in view, so the pile has real depth where it is looked at closely and costs nothing elsewhere.
 */
export class Fluff {
  readonly root = new Group();
  /** x, height over the bedding, z, turn, size, shape 0..15 and in its fraction when it goes, tilt, shade: for every piece there is. */
  private all = new Float32Array(0);
  private free = new Uint8Array(0);
  private count = 0;
  /** From this piece on they lie along the wire. */
  private strewn = 0;
  private far = new Float32Array(0);
  private readonly bins = new Uint16Array(BINS);
  private readonly fine: Domes;
  private readonly coarse: Domes;
  private most = MOST.high;
  private step: number = SPARSE.high;
  private stale = true;
  private readonly was = new Float32Array(17);
  private readonly m = new Matrix4();

  constructor(
    material: Material,
    private readonly u: Live,
    private readonly bed: Bedding,
  ) {
    this.root.name = 'fluff';
    const [fine, all] = MOST.ultra;
    // The first of the two is drawn first, and picks for both.
    this.fine = new Domes(material, fine, FINE);
    this.coarse = new Domes(material, all, COARSE);
    this.fine.mesh.onBeforeRender = (r, _scene, camera) => this.choose(r, camera);
    this.root.add(this.fine.mesh, this.coarse.mesh);
    this.lay();
  }
  setQuality(q: QualityLevel): void {
    this.most = MOST[q];
    this.step = SPARSE[q];
    this.stale = true;
  }

  /** Where they lie: a loose jittered grid, more of them kicked up along the walls, a few over the lip and out on the table. */
  private lay(): void {
    const rng = makeRng(77);
    const out: number[] = [];
    const size = (flake: boolean): number =>
      flake ? rng.range(...FLAKE) : Math.min(CRUMB[1], Math.max(CRUMB[0], 0.0048 * Math.exp(rng.gauss(0, 0.42))));
    const piece = (x: number, y: number, z: number, s: number, flake: boolean): void => {
      const shape = flake ? CRUMBS + Math.floor(rng() * (16 - CRUMBS)) : Math.floor(rng() * CRUMBS);
      out.push(x, y, z, rng() * 6.283, s, shape, rng.gauss(0, flake ? 0.45 : 0.7), rng.range(0.9, 1.06));
    };
    for (let z = CAGE.z0 + PITCH / 2; z < CAGE.z1; z += PITCH)
      for (let x = CAGE.x0 + PITCH / 2; x < CAGE.x1; x += PITCH) {
        const e = PITCH * 0.8;
        const flake = rng() < FLAKES;
        const s = size(flake);
        const px = Math.min(Math.max(x + rng.range(-e, e), CAGE.x0 + s), CAGE.x1 - s);
        const pz = Math.min(Math.max(z + rng.range(-e, e), CAGE.z0 + s), CAGE.z1 - s);
        piece(px, flake ? rng.range(-0.0045, 0) : rng.range(-0.003, 0.0008) - s * 0.35, pz, s, flake);
      }
    this.strewn = out.length / PER;
    const along = 2 * (CAGE.x1 - CAGE.x0 + CAGE.z1 - CAGE.z0);
    for (let k = 0; k < ALONG; k++) {
      const t = rng() * along;
      const spilt = k < SPILT;
      const lip = !spilt && k < SPILT + LIP;
      const flake = rng() < FLAKES * (lip ? 3 : 2);
      const s = size(flake) * 0.9;
      // Inward from the wire. What rats kick over the lip lies a hand's breadth out at most; more of it is caught on the lip, half out between
      // the bars, so that the pile has no ruled edge.
      const inward = spilt ? -(0.012 + rng() ** 2 * 0.034) : lip ? 0.006 - rng() ** 1.6 * 0.0095 : rng() ** 2.2 * 0.022;
      const [x, z] = edge(t, inward);
      // (Alone on the dark table only small ones look like paper.)
      if (spilt) piece(x, CAGE.y + s * 0.25, z, s * 0.6, false);
      else if (lip) piece(x, CAGE.y + CAGE.lip + s * 0.35 + rng() ** 2 * 0.006, z, s, flake);
      else piece(x, rng.range(-0.006, 0.0035), z, s, flake);
    }
    this.all = new Float32Array(out);
    this.count = out.length / PER;
    // The smaller a piece, the sooner it goes with distance: they are ranked by size, with some luck in it.
    const all = this.all;
    const rank = Array.from({ length: this.count }, (_, i) => i);
    const weight = rank.map(i => Math.log(all[i * PER + 4]!) + rng.gauss(0, 0.3));
    rank.sort((a, b) => weight[b]! - weight[a]!);
    rank.forEach((i, k) => (all[i * PER + 5]! += k / this.count));
    this.free = new Uint8Array(this.count).fill(1);
    this.far = new Float32Array(this.count);
  }
  /** Leaves out the pieces that would lie inside something. */
  furnish(placed: readonly Placed[]): void {
    const feet = footing(placed);
    for (let i = 0; i < this.count; i++)
      this.free[i] = openSpot(this.all[i * PER]!, this.all[i * PER + 2]!, this.all[i * PER + 4]! * 0.62, feet) ? 1 : 0;
    this.stale = true;
  }
  /** Level of the bedding they lie on. */
  level(h: Housing): void {
    this.u.uLevel.value = cageFloor(h);
    this.stale = true;
  }

  /** Picks the nearest pieces in view, and the largest looking among them for the finer dome. They are drawn with the next picture. */
  private choose(r: WebGLRenderer, camera: Camera): void {
    const { fine, coarse, bins } = this;
    fine.show();
    coarse.show();
    if (!(camera as PerspectiveCamera).isPerspectiveCamera) return;
    const w = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    if (!this.stale && !this.moved(w, p)) return;
    this.stale = false;
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const e = this.m.elements;
    const tall = r.getRenderTarget()?.height ?? r.domElement.height;
    // Seen smaller than a few pixels a piece is no better than its picture.
    const reach = Math.min(2.4, (tall * p[5]! * FLAKE[0]) / 5);
    const { all, free, far, count, strewn, bed, step } = this;
    const [mostFine, most] = this.most;
    const level = this.u.uLevel.value;
    const spread = Math.max(p[0]!, p[5]!) * 0.014;
    bins.fill(0);
    let n = 0;
    for (let i = 0; i < count; i += i < strewn ? step : 1) {
      far[i] = -1;
      if (!free[i]) continue;
      const k = i * PER;
      const x = all[k]!;
      const z = all[k + 2]!;
      const cw = e[3]! * x + e[7]! * level + e[11]! * z + e[15]!;
      if (cw < 0 || cw > reach + 0.05) continue;
      const y = all[k + 1]! > 0.1 ? all[k + 1]! : level + bed.offset(x, z);
      const room = cw + spread;
      if (Math.abs(e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) > room) continue;
      if (Math.abs(e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) > room) continue;
      // Sorted by distance and turn together: all of the near ones stay, fewer and fewer of the farther ones.
      const turn = all[k + 5]! % 1;
      const d = Math.max(0.01, cw) * (1 + THIN * turn);
      if (d > reach) continue;
      far[i] = d;
      n++;
      const bin = Math.min(BINS - 1, Math.floor((d / reach) * BINS));
      bins[bin] = bins[bin]! + 1;
    }
    let last = BINS;
    if (n > most) {
      let sum = 0;
      last = 0;
      while (sum + bins[last]! <= most) sum += bins[last++]!;
    }
    const limit = (reach * last) / BINS;
    bins.fill(0);
    for (let i = 0; i < count; i += i < strewn ? step : 1) {
      if (far[i]! < 0) continue;
      if (far[i]! >= limit) {
        far[i] = -1;
        continue;
      }
      const k = i * PER;
      // From here on: how large it looks.
      far[i] = Math.min(0.999, (all[k + 4]! * (1 + THIN * (all[k + 5]! % 1))) / far[i]! / WIDE);
      const bin = Math.floor(far[i]! * BINS);
      bins[bin] = bins[bin]! + 1;
    }
    // Half a dozen corners do for anything less than some twenty pixels wide.
    const enough = Math.ceil(Math.min(1, 20 / (tall * p[5]! * WIDE)) * BINS);
    let big = BINS;
    for (let sum = 0; big > enough && sum + bins[big - 1]! <= mostFine; ) sum += bins[--big]!;
    fine.ready = coarse.ready = 0;
    for (let i = 0; i < count; i += i < strewn ? step : 1) if (far[i]! >= 0) (far[i]! * BINS >= big ? fine : coarse).put(all, i * PER);
    fine.sent();
    coarse.sent();
    this.u.uReach.value = limit;
  }
  /** Has the view changed since pieces were last picked? Remembers it. */
  private moved(w: readonly number[], p: readonly number[]): boolean {
    let far = 0;
    for (let i = 0; i < 16; i++) far = Math.max(far, Math.abs(w[i]! - this.was[i]!));
    if (far < 0.004 && Math.abs(p[5]! - this.was[16]!) < 0.02) return false;
    for (let i = 0; i < 16; i++) this.was[i] = w[i]!;
    this.was[16] = p[5]!;
    return true;
  }
  dispose(): void {
    this.fine.dispose();
    this.coarse.dispose();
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

/** Directions from a piece's middle, each ring turned half a step against the last. The shader gives them their distances. */
function dome(g: InstancedBufferGeometry, rings: readonly number[], round: number): void {
  const P: number[] = [0, 1, 0];
  const I: number[] = [];
  rings.forEach((a, k) => {
    for (let i = 0; i < round; i++) {
      const t = ((i + (k % 2) / 2) / round) * Math.PI * 2;
      P.push(Math.sin(a) * Math.sin(t), Math.cos(a), Math.sin(a) * Math.cos(t));
      const next = (i + 1) % round;
      const here = 1 + k * round;
      if (!k) {
        I.push(0, here + i, here + next);
        continue;
      }
      const up = here - round;
      // Odd rings lie half a step ahead of the one above, even ones half a step behind.
      const [a0, a1] = k % 2 ? [i, next] : [(i + round - 1) % round, i];
      I.push(up + a0, here + i, up + a1, up + (k % 2 ? a1 : i), here + i, here + next);
    }
  });
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setIndex(I);
}
