// Panel gaps. The car's shut lines are modelled (each panel's edge is turned in by a strip a few millimetres wide), but
// no light model here knows that hardly any sky reaches into a 5 mm slot: the strips caught the sun and the gaps drew as
// bright lines. This finds them once at load: narrow triangles that have another panel's edge right in front of their
// face. The paint shader darkens them (attribute aGap.x, 0 or 1; carModel.js), so a shut line reads as the dark line it
// is. The other narrow strips are creases and open edges (aGap.y): they keep their highlights up close, and lose the
// mirror-sharp part once they are thinner than a pixel (it drew as broken, crawling bright dashes).
import * as THREE from 'three';

const WIDTH = 0.009, REACH = 0.007, FRONT = 0.0012;   // m: widest edge strip, how close the other edge is, how far in front of the face
export function markPanelGaps(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, ix = g.index, n = pos.count, nt = (ix ? ix.count : n) / 3;
  const P = new Float32Array(n * 3), p = new THREE.Vector3(); mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < n; i++) p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(P, i * 3);
  const at = (t, k) => (ix ? ix.getX(t * 3 + k) : t * 3 + k), dist = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  const cell = v => Math.floor(v / REACH) + 512, key = (x, y, z) => (x * 1024 + y) * 1024 + z, grid = new Map(), strips = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let t = 0; t < nt; t++) {
    const v = [at(t, 0), at(t, 1), at(t, 2)], e = [dist(v[0], v[1]), dist(v[1], v[2]), dist(v[2], v[0])], long = Math.max(...e);
    if (long < 0.012) continue;
    A.fromArray(P, v[0] * 3); B.fromArray(P, v[1] * 3).sub(A); C.fromArray(P, v[2] * 3).sub(A); N.crossVectors(B, C); const h = N.length() / long;
    if (h < 1e-6 || h > WIDTH || long < 3 * h) continue;
    strips.push(t);
    for (let k = 0; k < 3; k++) for (let a = v[k] * 3, b = v[(k + 1) % 3] * 3, s = Math.ceil(e[k] / 0.006), m = 0; m < s; m++) {
      const f = (m + 0.5) / s, x = P[a] + (P[b] - P[a]) * f, y = P[a + 1] + (P[b + 1] - P[a + 1]) * f, z = P[a + 2] + (P[b + 2] - P[a + 2]) * f, c = key(cell(x), cell(y), cell(z));
      const l = grid.get(c); if (l) l.push(x, y, z); else grid.set(c, [x, y, z]);
    }
  }
  const gap = new Uint8Array(n * 2);
  for (const t of strips) {
    const v = [at(t, 0), at(t, 1), at(t, 2)];
    A.fromArray(P, v[0] * 3); B.fromArray(P, v[1] * 3); C.fromArray(P, v[2] * 3); N.subVectors(B, A).cross(M.subVectors(C, A)).normalize();
    M.set(0, 0, 0); for (const i of v) M.add(p.fromBufferAttribute(nor, i)); if (M.applyMatrix3(nm).dot(N) < 0) N.negate();   // outward
    const covered = (x, y, z) => {
      for (let i = cell(x) - 1, i1 = i + 3; i < i1; i++) for (let j = cell(y) - 1, j1 = j + 3; j < j1; j++) for (let k = cell(z) - 1, k1 = k + 3; k < k1; k++) {
        const l = grid.get(key(i, j, k)); if (!l) continue;
        for (let q = 0; q < l.length; q += 3) { const dx = l[q] - x, dy = l[q + 1] - y, dz = l[q + 2] - z; if (dx * N.x + dy * N.y + dz * N.z > FRONT && dx * dx + dy * dy + dz * dz < REACH * REACH) return 1; }
      }
      return 0;
    };
    const mid = (a, b) => covered((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    if (covered((A.x + B.x + C.x) / 3, (A.y + B.y + C.y) / 3, (A.z + B.z + C.z) / 3) + mid(A, B) + mid(B, C) + mid(C, A) >= 2) for (const i of v) gap[i * 2] = 255; else for (const i of v) gap[i * 2 + 1] = 255;
  }
  g.setAttribute('aGap', new THREE.BufferAttribute(gap, 2, true));
}
