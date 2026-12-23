// Trunks of the scanned conifers (pine0-2, snag). The scan's atlas covers the root flare well, but above it the trunk
// was stretched over a few smeared texels (the snag: a single one) and the simplified LOD1 trunk is pinched and lumpy.
// The flare keeps the scan; from FLARE m up the trunk gets the tiling bark at its real scale: cylindrical UVs about the
// scan's own axis, and for LOD1 a clean tube through the measured axis and radii. Plain arrays, no three import: the
// game (veg.js) and the impostor bake share it.
const FLARE = 0.4, TILE = 1.5;   // m: top of the flare; height of one bark tile (plates 3-6 cm)
const RINGS = [0.3, 0.7, 1.2, 2, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5, 15, 16.5], SIDES = 8;

// axis and radius of the trunk at a height, from area-weighted samples of its surface
export function trunkProfile({ pos, idx }) {
  const S = 0.5, bins = [];
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], P = (u, v, k) => pos[a + k] * (1 - u - v) + pos[b + k] * u + pos[c + k] * v;
    const e1 = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), e2 = [0, 1, 2].map(k => pos[c + k] - pos[a + k]), w = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
    for (const [u, v] of [[1 / 3, 1 / 3], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.45, 0.1], [0.1, 0.45], [0.45, 0.45]]) {
      const y = P(u, v, 1); if (y < 0.3) continue; (bins[Math.floor(y / S)] ||= []).push([P(u, v, 0), P(u, v, 2), w, y]);
    }
  }
  const prof = [];
  for (const b of bins) { if (!b || b.length < 24) continue;
    const med = (A, k) => { A.sort((p, q) => p[0] - q[0]); let t = 0, h = A.reduce((s, x) => s + x[1], 0) / 2; for (const [x, w] of A) if ((t += w) >= h) return x; return A[k][0]; };
    // the middle of the extent the bulk of the samples spans; medians ignore branch stubs
    const x = med(b.map(s => [s[0], s[2]]), 0), z = med(b.map(s => [s[1], s[2]]), 0);
    let cx = x, cz = z; for (let it = 0; it < 3; it++) { let sx = 0, sz = 0, n = 0; for (const s of b) { const d = Math.hypot(s[0] - cx, s[1] - cz); if (d > 0.25) continue; sx += s[0] * s[2]; sz += s[1] * s[2]; n += s[2]; } if (n) { cx = sx / n; cz = sz / n; } }
    prof.push({ y: b.reduce((s, q) => s + q[3], 0) / b.length, x: cx, z: cz, r: med(b.map(s => [Math.hypot(s[0] - cx, s[1] - cz), s[2]]), 0) });
  }
  return y => { let i = 0; while (i < prof.length - 2 && y > prof[i + 1].y) i++; const p = prof[i], q = prof[i + 1], t = Math.min(1.5, Math.max(-0.5, (y - p.y) / (q.y - p.y))), m = k => p[k] + (q[k] - p[k]) * t; return { x: m('x'), z: m('z'), r: Math.max(0.015, m('r')) }; };
}

// triangles of the flare / of the trunk above it
function cut({ pos, idx }) {
  const lo = [], hi = [];
  for (let i = 0; i < idx.length; i += 3) (Math.min(pos[idx[i] * 3 + 1], pos[idx[i + 1] * 3 + 1], pos[idx[i + 2] * 3 + 1]) < FLARE ? lo : hi).push(idx[i], idx[i + 1], idx[i + 2]);
  return [Uint32Array.from(lo), Uint32Array.from(hi)];
}

// -> { flare: idx of the scan's own triangles, bark: { pos, nor, uv, idx } } for LOD0
export function barkTrunk(g, prof) {
  const [flare, hi] = cut(g), pos = [], nor = [], uv = [], idx = [], seen = new Map();
  for (let i = 0; i < hi.length; i += 3) {
    let u0;
    for (let k = 0; k < 3; k++) {
      const v = hi[i + k], x = g.pos[v * 3], y = g.pos[v * 3 + 1], z = g.pos[v * 3 + 2], c = prof(y); let u = Math.atan2(x - c.x, z - c.z) / (2 * Math.PI);
      if (k) u -= Math.round(u - u0); else u0 = u;   // no triangle runs back across the seam: its vertices are doubled there
      const key = v + '|' + Math.round(u * 8); let n = seen.get(key);
      if (n === undefined) { n = pos.length / 3; seen.set(key, n); pos.push(x, y, z); nor.push(g.nor[v * 3], g.nor[v * 3 + 1], g.nor[v * 3 + 2]); uv.push(u, y / TILE); }
      idx.push(n);
    }
  }
  return { flare, bark: { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) } };
}
// the same for LOD1, the trunk as a tube. prof: of LOD0; top: its height. The simplified flare has slivers reaching far
// up the trunk: their upper ends are tucked in under the tube (pos)
export function tubeTrunk(g, prof, top) {
  const [flare] = cut(g), P = g.pos.slice(), Y = FLARE + 0.1, c0 = prof(Y);
  for (const v of flare) if (P[v * 3 + 1] > Y) { const x = P[v * 3] - c0.x, z = P[v * 3 + 2] - c0.z, k = 0.9 * c0.r / (Math.hypot(x, z) || 1); P[v * 3] = c0.x + x * k; P[v * 3 + 1] = Y; P[v * 3 + 2] = c0.z + z * k; }
  const ys = [...RINGS.filter(y => y < top - 0.8), top], pos = [], nor = [], uv = [], idx = [], n = SIDES + 1;
  ys.forEach((y, j) => { const c = prof(y), r = j === ys.length - 1 ? 0.01 : c.r * 1.03;   // 1.03: an octagon as wide as the round trunk
    for (let i = 0; i <= SIDES; i++) { const a = i / SIDES * 2 * Math.PI, s = Math.sin(a), k = Math.cos(a); pos.push(c.x + s * r, y, c.z + k * r); nor.push(s, 0, k); uv.push(i / SIDES, y / TILE);
      if (j && i) { const p = j * n + i; idx.push(p - n - 1, p - n, p, p - n - 1, p, p - 1); } } });
  return { pos: P, flare, bark: { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) } };
}
