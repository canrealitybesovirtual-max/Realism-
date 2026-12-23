import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import { D } from '../kinds';
import { blob } from './forms';
import { BOTTLE_EMPTY, BOTTLE_FULL } from './things';

const SEG = 28, Z = -D.bottle.r - 0.008;
/** Inside radius of the bottle at a height: neck, shoulder, body. */
const inside = (y: number): number => { const r = D.bottle.r - 0.0018; return y < 0.131 ? 0.0155 : y < 0.146 ? 0.0155 + (r - 0.0155) * Math.sin(((y - 0.131) / 0.015) * (Math.PI / 2)) : r; };
const RINGS = 9;

/** Water standing in an upturned bottle, with a level that follows what is left and a slight climb up the glass at its rim. */
export class WaterColumn {
  readonly mesh: Mesh; private level = -1;
  constructor(m: Material) {
    const g = new BufferGeometry(), n = (RINGS + 2) * (SEG + 1), I: number[] = [];
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
    for (let j = 0; j < RINGS + 1; j++) for (let i = 0; i < SEG; i++) { const a = j * (SEG + 1) + i, b = a + SEG + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    g.setIndex(I); this.mesh = new Mesh(g, m); this.mesh.matrixAutoUpdate = false; this.set(1); g.computeBoundingSphere();
  }
  /** share 0..1 of a full bottle. */
  set(share: number): void {
    const y1 = BOTTLE_EMPTY + (BOTTLE_FULL - BOTTLE_EMPTY) * Math.min(1, Math.max(0, share)); if (Math.abs(y1 - this.level) < 0.00012) return; this.level = y1; this.mesh.visible = share > 0.004;
    const P = this.mesh.geometry.attributes.position as BufferAttribute, N = this.mesh.geometry.attributes.normal as BufferAttribute; let k = 0;
    for (let j = 0; j < RINGS + 2; j++) {
      // Wall rings, then the rim and the middle of the surface.
      const top = j >= RINGS, t = Math.min(1, j / (RINGS - 1)), y = j === RINGS + 1 ? y1 - 0.0008 : BOTTLE_EMPTY - 0.002 + (y1 - BOTTLE_EMPTY + 0.002) * t, r = j === RINGS + 1 ? 0.0001 : inside(y) - (j === RINGS ? 0.0014 : 0), yy = j === RINGS ? y1 - 0.0007 : y;
      for (let i = 0; i <= SEG; i++) { const a = (i / SEG) * 2 * Math.PI, c = Math.cos(a), s = -Math.sin(a); P.setXYZ(k, c * r, yy, Z + s * r); N.setXYZ(k++, top ? 0 : c, top ? 1 : 0, top ? 0 : s); }
    }
    P.needsUpdate = N.needsUpdate = true;
  }
  /** Places a bubble that rises from the neck to the surface as t runs 1 -> 0. */
  rise(b: Mesh, t: number): boolean {
    if (t <= 0 || !this.mesh.visible) return false; const k = 1 - t, y = 0.129 + (this.level - 0.132) * Math.min(1, k * 1.08), s = 0.6 + 0.4 * k, m = b.matrix; b.updateMatrix();
    m.elements[12] += m.elements[8]! * (Z + 0.004 * Math.sin(k * 17)) + m.elements[0]! * 0.005 * Math.cos(k * 13); m.elements[13] += y; m.elements[14] += m.elements[10]! * (Z + 0.004 * Math.sin(k * 17)) + m.elements[2]! * 0.005 * Math.cos(k * 13);
    for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) m.elements[i]! *= s; b.matrixWorldNeedsUpdate = true; return true;
  }
}
export function bubbles(m: Material): Mesh { const g = blob(0.0034, 2), P = g.attributes.position!; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) * 0.72); g.computeVertexNormals(); const q = new Mesh(g, m); q.matrixAutoUpdate = false; q.visible = false; return q; }
