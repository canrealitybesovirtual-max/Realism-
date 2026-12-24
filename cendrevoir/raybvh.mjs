// Cendrevoir: while the town is laid out, leaves, conkers, droppings, crows and butterflies find the drawn ground with rays, and
// every ray went through every triangle of every mesh under it (20 of 70 seconds of loading). Here a big still mesh that is asked
// for the third time gets a tree of boxes, and three's own test then runs over the few triangles the ray can touch: same hits, same
// numbers, same order. stop() forgets the trees and goes back to the plain way (things move once the game runs).
export function fastRays(THREE) {
  const proto = THREE.Mesh.prototype, plain = proto._computeIntersections, trees = new WeakMap(), asked = new WeakMap(); if (typeof plain !== 'function') return { stop() { } };
  const LEAF = 6, MIN = 200, hit = [], stack = new Int32Array(128);
  function build(g) {
    const p = g.attributes.position, ix = g.index, n = Math.floor((ix ? ix.count : p.count) / 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), ids = new Uint32Array(n), P = p.array, X = ix?.array;
    for (let t = 0; t < n; t++) { ids[t] = t; for (let a = 0; a < 3; a++) { let l = Infinity, h = -Infinity; for (let k = 0; k < 3; k++) { const v = P[(X ? X[t * 3 + k] : t * 3 + k) * 3 + a]; if (v < l) l = v; if (v > h) h = v; } lo[t * 3 + a] = l; hi[t * 3 + a] = h; } }
    const B = [], N = [];                                                                    // boxes; [first, count] of a leaf or [-right child, 0]
    const node = (s, e) => {
      const me = N.length / 2; N.push(0, 0); const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = s; i < e; i++) { const t = ids[i] * 3; for (let a = 0; a < 3; a++) { const l = lo[t + a], h = hi[t + a], m = l + h; if (l < b[a]) b[a] = l; if (h > b[a + 3]) b[a + 3] = h; if (m < c[a]) c[a] = m; if (m > c[a + 3]) c[a + 3] = m; } }
      for (const v of b) B.push(v);
      let ax = 0; for (let a = 1; a < 3; a++) if (c[a + 3] - c[a] > c[ax + 3] - c[ax]) ax = a;
      if (e - s <= LEAF || !(c[ax + 3] - c[ax] > 1e-6)) { N[me * 2] = s; N[me * 2 + 1] = e - s; return; }
      const mid = (c[ax] + c[ax + 3]) / 2; let i = s, j = e - 1; while (i <= j) { const t = ids[i] * 3 + ax; if (lo[t] + hi[t] < mid) i++; else { const q = ids[i]; ids[i] = ids[j]; ids[j--] = q; } }
      if (i === s || i === e) i = (s + e) >> 1;
      node(s, i); N[me * 2] = -(N.length / 2); node(i, e);
    };
    node(0, n); return { v: p.version, p: P, n, ids, B: new Float64Array(B), N: new Int32Array(N) };
  }
  proto._computeIntersections = function (rc, out, ray) {
    const g = this.geometry, p = g.attributes.position; if (!p || p.isInterleavedBufferAttribute || p.itemSize !== 3 || p.count < MIN * 3 || g.morphAttributes.position || this.isSkinnedMesh || Array.isArray(this.material)) return plain.call(this, rc, out, ray);
    let T = trees.get(g); if (!T || T.v !== p.version || T.p !== p.array) { const k = (asked.get(g) ?? 0) + 1; asked.set(g, k); if (k < 3) return plain.call(this, rc, out, ray); trees.set(g, T = build(g)); asked.set(g, 0); }
    const { ids, B, N } = T, o = ray.origin, d = ray.direction, e = 1e-4; let sp = 0, me = 0; hit.length = 0;
    const ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z;
    for (;;) {
      const q = me * 6; let t0 = -e, t1 = Infinity, a, b, on = true;
      if (Number.isFinite(ix)) { a = (B[q] - e - o.x) * ix; b = (B[q + 3] + e - o.x) * ix; if (a > b) { const w = a; a = b; b = w; } if (a > t0) t0 = a; if (b < t1) t1 = b; } else if (o.x < B[q] - e || o.x > B[q + 3] + e) on = false;
      if (Number.isFinite(iy)) { a = (B[q + 1] - e - o.y) * iy; b = (B[q + 4] + e - o.y) * iy; if (a > b) { const w = a; a = b; b = w; } if (a > t0) t0 = a; if (b < t1) t1 = b; } else if (o.y < B[q + 1] - e || o.y > B[q + 4] + e) on = false;
      if (Number.isFinite(iz)) { a = (B[q + 2] - e - o.z) * iz; b = (B[q + 5] + e - o.z) * iz; if (a > b) { const w = a; a = b; b = w; } if (a > t0) t0 = a; if (b < t1) t1 = b; } else if (o.z < B[q + 2] - e || o.z > B[q + 5] + e) on = false;
      if (on && t0 <= t1 + e) { const f = N[me * 2], c = N[me * 2 + 1]; if (c) for (let i = f; i < f + c; i++) hit.push(ids[i]); else { stack[sp++] = -f; me++; continue; } }
      if (!sp) break; me = stack[--sp];
    }
    if (!hit.length) return; hit.sort((a, b) => a - b);
    const r = g.drawRange, s0 = r.start, c0 = r.count; for (const t of hit) { const s = t * 3; if (s < s0 || s >= s0 + c0) continue; r.start = s; r.count = 3; plain.call(this, rc, out, ray); } r.start = s0; r.count = c0;
  };
  return { stop() { proto._computeIntersections = plain; } };
}
