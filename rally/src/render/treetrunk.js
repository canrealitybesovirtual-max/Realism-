// Trunks of the scanned conifers (pine0-2, snag), built by tools/build_sprays.mjs: a clean tube through the scan's own axis
// and radii with tiling bark at its real scale (the scan's atlas is smeared over the trunk and ends in a plate of soil).
// rootFlare also shapes the birches' feet (lolipop.js). Plain arrays, no three import.
const TILE = 1.5;   // m: height of one bark tile (plates 3-6 cm)
const RINGS = [[-0.6, -0.12, 0, 0.1, 0.24, 0.45, 0.8, 1.3, 2, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5, 15, 16.5], [-0.5, 0, 0.2, 0.6, 1.3, 3, 4.5, 6, 7.5, 9, 10.5, 12, 13.5, 15, 16.5]], SIDES = [14, 8];

// axis and radius of the trunk at a height, from area-weighted samples of its surface
export function trunkProfile({ pos, idx }) {
  const S = 0.5, bins = [];
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], P = (u, v, k) => pos[a + k] * (1 - u - v) + pos[b + k] * u + pos[c + k] * v;
    const e1 = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), e2 = [0, 1, 2].map(k => pos[c + k] - pos[a + k]), w = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]);
    for (const [u, v] of [[1 / 3, 1 / 3], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.45, 0.1], [0.1, 0.45], [0.45, 0.45]]) {
      const y = P(u, v, 1); if (y < 0.45) continue; (bins[Math.floor(y / S)] ||= []).push([P(u, v, 0), P(u, v, 2), w, y]);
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


// How far the foot swells at height y (m) and angle a: a round swelling, and roots as uneven lobes that grow toward the
// ground and on below it, so on any slope they run out into the soil. Factor on the radius
export function rootFlare(y, a, seed = 0) {
  const d = Math.exp(-Math.max(y, -0.2) / 0.17), low = Math.max(0, -y);
  const lobe = 0.5 + 0.5 * Math.sin(a * 3 + seed + 0.9 * Math.sin(a + seed * 2.1)), fine = 0.5 + 0.5 * Math.sin(a * 5 - seed * 1.7 + 1.3 * Math.sin(2 * a + seed));
  return 1 + d * (0.14 + 0.5 * lobe * lobe + 0.16 * fine) + 0.12 * Math.exp(-Math.max(0, y) / 0.7) + 0.5 * low * lobe;
}
// The trunk from 0.6 m under the ground to its top (m); prof: trunkProfile; L: level of detail
export function trunkTube(prof, top, L) {
  const ys = [...RINGS[L].filter(y => y < top - 0.8), top], N = SIDES[L], n = N + 1, pos = [], nor = [], uv = [], idx = [], c0 = prof(0.6), seed = c0.r * 40;
  ys.forEach((y, j) => { const c = y < 0.6 ? c0 : prof(y), last = j === ys.length - 1, R = a => (last ? 0.01 : c.r * (L ? 1.03 : 1 + 0.03 * Math.sin(a * 4 + y * 3.1 + seed)) * rootFlare(y, a, seed));   // LOD0 a little uneven; 1.03: an octagon as wide as the round trunk
    for (let i = 0; i <= N; i++) { const a = i / N * 2 * Math.PI, s = Math.sin(a), k = Math.cos(a), r = R(a), dr = (R(a + 0.05) - R(a - 0.05)) / 0.1 / r, up = y < 1 ? Math.max(0, (c.r * rootFlare(y - 0.05, a, seed) - c.r * rootFlare(y + 0.05, a, seed)) / 0.1) : 0;
      const v = [s - dr * k, Math.min(1.2, up), k + dr * s], l = Math.hypot(...v); pos.push(c.x + s * r, y, c.z + k * r); nor.push(v[0] / l, v[1] / l, v[2] / l); uv.push(i / N, y / TILE);
      if (j && i) { const p = j * n + i; idx.push(p - n - 1, p - n, p, p - n - 1, p, p - 1); } } });
  return { pos, nor, uv, idx };
}

// The LOLIPOP firs' trunks are plain pipes: they get the same root swelling, in place. Their bark coordinates (7 / 3 tiles
// round) are scaled so the spruce scan goes round the trunk once: no seam, real scale. bark: { pos, uv }
export function plantFir({ pos: P, uv }) {
  for (let i = 0; i < uv.length; i++) uv[i] *= 3 / 7;
  let x = 0, z = 0, n = 0, r = 0; const base = []; for (let i = 0; i < P.length; i += 3) if (P[i + 1] < 0.03) { base.push(i); x += P[i]; z += P[i + 2]; n++; } if (n < 5) return;
  x /= n; z /= n; for (const i of base) r += Math.hypot(P[i] - x, P[i + 2] - z) / n;
  for (let i = 0; i < P.length; i += 3) { const dx = P[i] - x, dz = P[i + 2] - z; if (P[i + 1] > 0.7 || Math.hypot(dx, dz) > r * 1.25) continue; const k = 1 + (rootFlare(P[i + 1], Math.atan2(dx, dz), r * 90) - 1) * 0.7 * Math.min(1, r / 0.12); P[i] = x + dx * k; P[i + 2] = z + dz * k; }
}

// The birches' feet. The pack ends the white bark 1.4 to 1.9 m up and stands every stem in a straight cone of its own, in
// another texture and of another width. This builds the foot from the stem itself: the outline of the stem where the bark
// ends, carried on down to the roots with the bark's own coordinates running on, so there is no joint to see.
//  bark, leaf: { pos, uv, idx } of one LOD (the cone is in `leaf`, isFoot by uv; all: its triangles before Quest's
//  lighter index, which leaves too few to find it); L: detail, 0 PC near, 1 Quest near, 2 mid
//  -> { foot: { pos, nor, uv, uv2, idx }, leafIdx }; uv2: place in the cone's picture of old fissured bark (v 0 at the ground)
export function birchFeet(bark, leaf, isFoot, L = 0) {
  const N = [16, 12, 8][L], P = leaf.pos, B = bark.pos, key = i => `${Math.round(P[i * 3] * 500)},${Math.round(P[i * 3 + 1] * 500)},${Math.round(P[i * 3 + 2] * 500)}`, up = new Map(), find = a => { while (up.get(a) !== a) a = up.get(a); return a; };
  const cone = i => isFoot(leaf.uv[i * 2], leaf.uv[i * 2 + 1]), join = (a, b) => { for (const k of [a, b]) if (!up.has(k)) up.set(k, k); up.set(find(a), find(b)); }, verts = new Map(), leafIdx = [];
  for (let t = 0; t < leaf.idx.length; t += 3) if (!cone(leaf.idx[t])) leafIdx.push(leaf.idx[t], leaf.idx[t + 1], leaf.idx[t + 2]);
  const all = leaf.all || leaf.idx; for (let t = 0; t < all.length; t += 3) { const [a, b, c] = [all[t], all[t + 1], all[t + 2]]; if (!cone(a)) continue; join(key(a), key(b)); join(key(b), key(c)); for (const i of [a, b, c]) verts.set(i, 0); }
  const cones = new Map(); for (const i of verts.keys()) { const k = find(key(i)); (cones.get(k) || cones.set(k, []).get(k)).push(i); }
  const mid = I => { let x = 0, z = 0; for (const i of I) { x += P[i * 3]; z += P[i * 3 + 2]; } return [x / I.length, z / I.length]; }, foot = { pos: [], nor: [], uv: [], uv2: [], idx: [] };
  for (const I of cones.values()) {
    const ys = I.map(i => P[i * 3 + 1]), y1 = Math.max(...ys), y0 = Math.min(...ys); if (y1 - y0 < 0.5) continue;
    const rim = I.filter(i => P[i * 3 + 1] > y1 - 0.08), c1 = mid(rim), reach = 0.08 + 1.35 * Math.max(...rim.map(i => Math.hypot(P[i * 3] - c1[0], P[i * 3 + 2] - c1[1]))), c0 = mid(I.filter(i => P[i * 3 + 1] < y0 + 0.08));
    // the stem's outline just above the end of its bark: the segments in which the bark crosses that height, corners [x, z, u, v]
    const cut = y => { const O = []; for (let t = 0; t < bark.idx.length; t += 3) { const E = []; for (let e = 0; e < 3; e++) {
      const a = bark.idx[t + e], b = bark.idx[t + (e + 1) % 3], ya = B[a * 3 + 1], yb = B[b * 3 + 1]; if ((ya < y) === (yb < y)) continue;
      const k = (y - ya) / (yb - ya), m = (A, s, q) => A[a * s + q] + (A[b * s + q] - A[a * s + q]) * k, x = m(B, 3, 0), z = m(B, 3, 2); if (Math.hypot(x - c1[0], z - c1[1]) < reach) E.push([x, z, m(bark.uv, 2, 0), m(bark.uv, 2, 1)]); } if (E.length === 2) O.push(...E); } return O; };
    let top = y1 + 0.04, S = cut(top); while (S.length < 6 && top < y1 + 0.6) S = cut(top += 0.08); if (S.length < 6) continue;
    const c = [0, 1].map(k => (Math.min(...S.map(p => p[k])) + Math.max(...S.map(p => p[k]))) / 2), R = Array.from({ length: N }, (_, i) => {   // the ray from the middle to the outline's far side
      const a = i / N * 2 * Math.PI, dx = Math.sin(a), dz = Math.cos(a); let r = 0;
      for (let k = 0; k < S.length; k += 2) { const x = S[k][0] - c[0], z = S[k][1] - c[1], ex = S[k + 1][0] - S[k][0], ez = S[k + 1][1] - S[k][1], q = (z * dx - x * dz) / (ex * dz - ez * dx); if (q >= -1e-3 && q <= 1.001) r = Math.max(r, (x + ex * q) * dx + (z + ez * q) * dz); }
      return r; });
    const known = R.filter(r => r > 0), rm = known.reduce((a, b) => a + b, 0) / known.length; R.forEach((r, i) => { if (!r) R[i] = rm; });
    // the bark's own coordinates round and along the stem (its tiles are 1 round and about 2 m high)
    const wrap = a => a - Math.round(a), sgn = [1, -1].map(s => { let x = 0, y = 0; for (const p of S) { const q = (p[2] - s * Math.atan2(p[0] - c[0], p[1] - c[1]) / 2 / Math.PI) * 2 * Math.PI; x += Math.cos(q); y += Math.sin(q); } return [Math.hypot(x, y), s, Math.atan2(y, x) / 2 / Math.PI]; }).sort((a, b) => b[0] - a[0])[0], meanV = A => A.reduce((s, p) => s + p[3], 0) / A.length, v1 = meanV(S), vy = Math.min(1, Math.max(0.4, (meanV(cut(top + 0.3)) - v1) / 0.3 || 0.54));
    const H = [top, y1 * 0.8, y1 * 0.6, y1 * 0.42, 0.42, 0.2, 0.06, -0.12, -0.6].filter((y, j, A) => !j || (y < A[j - 1] - 0.05 && !(L && (y === y1 * 0.8 || y === 0.06)) && !(L > 1 && (y === 0.42 || y === y1 * 0.6)))), seed = rm * 90, b0 = foot.pos.length / 3;
    const rad = (i, y) => { const t = Math.max(0, y) / top, w = t * t * (3 - 2 * t); return (rm * 1.12 + (R[i % N] * 0.99 - rm * 1.12) * w) * (1 + (rootFlare(y, i / N * 2 * Math.PI, seed) - 1) * 0.4 * (1 - w)); };
    H.forEach((y, j) => { const t = Math.max(0, y) / top; for (let i = 0; i <= N; i++) {
      const a = i / N * 2 * Math.PI, sa = Math.sin(a), ca = Math.cos(a), r = rad(i, y), dr = (rad(i + 1, y) - rad(i + N - 1, y)) / (4 * Math.PI / N) / r, g = (rad(i, y - 0.06) - rad(i, y + 0.06)) / 0.12, n = [sa - dr * ca, Math.min(1.2, g), ca + dr * sa], l = Math.hypot(...n);
      foot.pos.push(c0[0] + (c[0] - c0[0]) * t + sa * r, y, c0[1] + (c[1] - c0[1]) * t + ca * r); foot.nor.push(...n.map(q => q / l));
      foot.uv.push(sgn[1] * i / N + sgn[2], v1 + (y - top) * vy); foot.uv2.push(0.004 + 0.5 * i / N, 0.02 + 0.47 * t);
      if (j && i) { const p = b0 + j * (N + 1) + i; foot.idx.push(p - N - 2, p, p - N - 1, p - N - 2, p - 1, p); } } });
  }
  return { foot, leafIdx };
}

// Birches in winter: the bare twigs are drawn on the cards of the leaves, twice as many as a leafless crown needs. Keeps
// every other card (connected triangles; which, by the place of its first corner). -> indices
export function thinTwigs(pos, idx) {
  const up = new Map(), find = a => { while (up.get(a) !== a) a = up.get(a); return a; }, out = [];
  for (let t = 0; t < idx.length; t += 3) { for (let k = 0; k < 3; k++) if (!up.has(idx[t + k])) up.set(idx[t + k], idx[t + k]); for (let k = 1; k < 3; k++) { const a = find(idx[t]), b = find(idx[t + k]); up.set(Math.max(a, b), Math.min(a, b)); } }
  for (let t = 0; t < idx.length; t += 3) { const f = find(idx[t]) * 3; if (Math.abs(Math.round(pos[f] * 50) + 3 * Math.round(pos[f + 1] * 50) + 5 * Math.round(pos[f + 2] * 50)) % 2) out.push(idx[t], idx[t + 1], idx[t + 2]); }
  return out;
}
