// Generated conifers wearing Poly Haven's scanned fir bark and keyed needle sprays (D-4).
// LOD0: tapered trunk + whorls of drooping branches carrying crossed needle cards.
// LOD1: half the branches, single cards. Impostor: a crossed pair of quads with a baked side view.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../gen/rng.js';

// Variant parameters: height, crown radius, branch droop, whorl spacing, dead.
export const PINE = {
  pineA: { h: 19, r: 3.4, droop: 0.35, gap: 0.55, taper: 1.0, seed: 11 },   // Norway-spruce-like, full
  pineB: { h: 15, r: 2.6, droop: 0.15, gap: 0.65, taper: 0.8, seed: 23 },   // narrower, upturned
  pineC: { h: 22, r: 3.0, droop: 0.5, gap: 0.6, taper: 1.15, seed: 37 },    // tall, low skirt pruned
  deadPine: { h: 14, r: 1.6, droop: -0.1, gap: 0.7, taper: 0.9, seed: 51, dead: true },
};

function trunk(H, R0, seg, rings) {
  const g = new THREE.CylinderGeometry(R0 * 0.08, R0, H, seg, rings, true); g.translate(0, H / 2, 0);
  // bark UVs in metres: u around (circumference), v up
  const uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) { const y = p.getY(i); uv.setXY(i, uv.getX(i) * R0 * 6.28 / 1.2, y / 1.2); }
  return g;
}
// One needle card: quad along a branch from base b to tip t, `w` wide, atlas cell `cell`.
function card(b, t, w, up, cell, out) {
  const dir = new THREE.Vector3().subVectors(t, b), side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(w / 2);
  const pts = [b.clone().sub(side), b.clone().add(side), t.clone().add(side), t.clone().sub(side)];
  const u0 = (cell % 2) * 0.5, v0 = 1 - ((cell >> 1) + 1) * 0.5;   // atlas: stem at the bottom of each cell
  const uvs = [[u0 + 0.5, v0], [u0, v0], [u0, v0 + 0.5], [u0 + 0.5, v0 + 0.5]];
  // bend normals outward from the trunk (soft, crown-like lighting)
  const n = new THREE.Vector3(b.x + t.x, (b.y + t.y) * 0.2, b.z + t.z).normalize();
  const base = out.p.length / 3;
  for (let k = 0; k < 4; k++) { out.p.push(pts[k].x, pts[k].y, pts[k].z); out.n.push(n.x, n.y + 0.35, n.z); out.uv.push(uvs[k][0], uvs[k][1]); out.c.push(k < 2 ? 0.55 : 1); }
  out.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
export function pineGeometry(kind, lod) {
  const P = PINE[kind], r = new Rng(P.seed * 97 + lod), H = P.h;
  const bark = trunk(H, 0.28 * P.taper, lod ? 5 : 7, lod ? 2 : 5);
  const branches = [], cards = { p: [], n: [], uv: [], c: [], i: [] };
  const up = new THREE.Vector3(0, 1, 0);
  const start = H * (P.dead ? 0.35 : 0.22);
  for (let y = start, wi = 0; y < H - 0.4; y += P.gap * (0.85 + r.next() * 0.3), wi++) {
    const f = (y - start) / (H - start);                  // 0 bottom .. 1 top
    const len = P.r * Math.pow(1 - f, 0.95) * (0.75 + r.next() * 0.35) + 0.25;
    const count = (lod ? 3 : 5) + (r.next() * 2 | 0);
    const rot = r.next() * 6.28;
    for (let k = 0; k < count; k++) {
      const a = rot + k / count * 6.28 + r.range(-0.3, 0.3), dx = Math.cos(a), dz = Math.sin(a);
      const droop = P.droop * (1 - f) * 1.4 - 0.1;
      const b = new THREE.Vector3(dx * 0.1, y, dz * 0.1), t = new THREE.Vector3(dx * len, y - droop * len + 0.15 * len * f, dz * len);
      if (P.dead || (lod === 0 && (f < 0.45 || k % 2 === 0))) {      // woody branch (hidden in the needles higher up)
        const bg = new THREE.CylinderGeometry(0.012, 0.035 * (1 - f * 0.6), len, 3, 1, true);
        bg.translate(0, len / 2, 0);
        const m = new THREE.Matrix4().lookAt(b, t, up); const q = new THREE.Quaternion().setFromRotationMatrix(m);
        bg.rotateX(-Math.PI / 2); bg.applyQuaternion(q); bg.translate(b.x, b.y, b.z);
        const uv = bg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.15, uv.getY(i) * len / 1.2);
        branches.push(bg);
      }
      if (P.dead) continue;
      // needle cards: a spray along the branch, then a second crossed spray (LOD0)
      const segs = lod ? 1 : 2;
      for (let s = 0; s < segs; s++) {
        const s0 = s / segs, s1 = (s + 1) / segs;
        const cb = new THREE.Vector3().lerpVectors(b, t, s0 * 0.7), ct = new THREE.Vector3().lerpVectors(b, t, s1).add(new THREE.Vector3(0, 0.1, 0));
        const w = len * (lod ? 1.7 : 1.25) / segs + 0.45;
        const n1 = new THREE.Vector3(-dz, 0.3, dx).normalize();
        card(cb, ct, w, new THREE.Vector3(0, 1, 0), r.int(0, 3), cards);
        card(cb, ct, w * (lod ? 0.9 : 0.85), n1, r.int(0, 3), cards);
        if (!lod) card(cb, ct, w * 0.7, new THREE.Vector3(dz, 0.6, -dx).normalize(), r.int(0, 3), cards);
      }
    }
  }
  if (!P.dead) {                       // leader: crossed sprays at the top
    const tb = new THREE.Vector3(0, H - 1.6, 0), tt = new THREE.Vector3(0, H + 0.3, 0);
    card(tb, tt, 1.1, new THREE.Vector3(1, 0, 0), 0, cards); card(tb, tt, 1.1, new THREE.Vector3(0, 0, 1), 2, cards);
  }
  const wood = mergeGeometries([bark, ...branches].map(g => g.toNonIndexed ? g : g), false);
  let leaves = null;
  if (cards.i.length) {
    leaves = new THREE.BufferGeometry();
    leaves.setAttribute('position', new THREE.Float32BufferAttribute(cards.p, 3));
    leaves.setAttribute('normal', new THREE.Float32BufferAttribute(cards.n, 3).normalizeAll?.() ?? new THREE.Float32BufferAttribute(cards.n, 3));
    leaves.setAttribute('uv', new THREE.Float32BufferAttribute(cards.uv, 2));
    leaves.setAttribute('aShade', new THREE.Float32BufferAttribute(cards.c, 1));
    leaves.setIndex(cards.i); leaves.computeBoundingSphere();
    const nrm = leaves.attributes.normal; for (let i = 0; i < nrm.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(nrm, i).normalize(); nrm.setXYZ(i, v.x, v.y, v.z); }
  }
  wood.computeBoundingSphere();
  return { wood, leaves, height: H };
}
