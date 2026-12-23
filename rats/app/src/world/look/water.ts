import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { D } from '../kinds';
import { blob } from './forms';
import { BOTTLE_EMPTY, BOTTLE_FULL } from './feeding';

const SEG = 64,
  Z = -D.bottle.r - 0.008;
/** Inside radius of the bottle at a height: neck, shoulder, body. */
const inside = (y: number): number => {
  const r = D.bottle.r - 0.0018;
  return y < 0.131 ? 0.0155 : y < 0.146 ? 0.0155 + (r - 0.0155) * Math.sin(((y - 0.131) / 0.015) * (Math.PI / 2)) : r;
};
/** Rings up the wall, and then over the surface: how far in from the glass, how far under the rim, how steep, how much of the bright line. */
const WALL = 9;
const TOP = [
  { in: 0.0001, under: 0, up: 0.35, line: 1 },
  { in: 0.0007, under: 0.0009, up: 0.75, line: 1 },
  { in: 0.0022, under: 0.0015, up: 0.97, line: 0.25 },
  { in: 1, under: 0.0017, up: 1, line: 0 },
] as const;
const RINGS = WALL + TOP.length;

/** Water standing in an upturned bottle, with a level that follows what is left and a slight climb up the glass at its rim. */
export class WaterColumn {
  readonly mesh: Mesh;
  private level = -1;
  constructor(m: Material) {
    const g = new BufferGeometry();
    const n = RINGS * (SEG + 1);
    const I: number[] = [];
    const line = new Float32Array(n);
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    for (let j = 0; j < RINGS; j++) {
      if (j >= WALL) line.fill(TOP[j - WALL]!.line, j * (SEG + 1), (j + 1) * (SEG + 1));
      if (j === RINGS - 1 || j === WALL - 1) continue;
      for (let i = 0; i < SEG; i++) {
        const a = j * (SEG + 1) + i;
        const b = a + SEG + 1;
        I.push(a, b, a + 1, a + 1, b, b + 1);
        // The surface also mirrors when seen from under the water.
        if (j >= WALL) I.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    g.setAttribute('aLine', new BufferAttribute(line, 1));
    g.setIndex(I);
    this.mesh = new Mesh(g, m);
    this.mesh.matrixAutoUpdate = false;
    this.set(1);
    g.computeBoundingSphere();
  }
  /** share 0..1 of a full bottle. */
  set(share: number): void {
    const y1 = BOTTLE_EMPTY + (BOTTLE_FULL - BOTTLE_EMPTY) * Math.min(1, Math.max(0, share));
    if (Math.abs(y1 - this.level) < 0.00012) return;
    this.level = y1;
    this.mesh.visible = share > 0.004;
    const P = this.mesh.geometry.attributes.position as BufferAttribute;
    const N = this.mesh.geometry.attributes.normal as BufferAttribute;
    const y0 = BOTTLE_EMPTY - 0.002;
    let k = 0;
    for (let j = 0; j < RINGS; j++) {
      const top = j < WALL ? null : TOP[j - WALL]!;
      const y = top ? y1 + 0.0012 - top.under : y0 + (y1 + 0.0012 - y0) * (j / (WALL - 1));
      const r = Math.max(0.0001, inside(y) - (top ? top.in : 0));
      const up = top ? top.up : 0;
      const out = top ? -Math.sqrt(1 - up * up) : 1;
      for (let i = 0; i <= SEG; i++) {
        const a = (i / SEG) * 2 * Math.PI;
        const c = Math.cos(a);
        const s = -Math.sin(a);
        P.setXYZ(k, c * r, y, Z + s * r);
        N.setXYZ(k++, c * out, up, s * out);
      }
    }
    P.needsUpdate = N.needsUpdate = true;
  }
  /** Places a bubble that rises from the neck to the surface as t runs 1 -> 0. */
  rise(b: Mesh, t: number): boolean {
    if (t <= 0 || !this.mesh.visible) return false;
    const k = 1 - t,
      y = 0.129 + (this.level - 0.132) * Math.min(1, k * 1.08),
      s = 0.6 + 0.4 * k,
      m = b.matrix;
    b.updateMatrix();
    m.elements[12] += m.elements[8]! * (Z + 0.004 * Math.sin(k * 17)) + m.elements[0]! * 0.005 * Math.cos(k * 13);
    m.elements[13] += y;
    m.elements[14] += m.elements[10]! * (Z + 0.004 * Math.sin(k * 17)) + m.elements[2]! * 0.005 * Math.cos(k * 13);
    for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) m.elements[i]! *= s;
    b.matrixWorldNeedsUpdate = true;
    return true;
  }
}
export function bubbles(m: Material): Mesh {
  const g = blob(0.0034, 2),
    P = g.attributes.position!;
  for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) * 0.72);
  g.computeVertexNormals();
  const q = new Mesh(g, m);
  q.matrixAutoUpdate = false;
  q.visible = false;
  return q;
}
