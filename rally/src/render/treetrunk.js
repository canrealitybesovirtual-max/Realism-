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

// The LOLIPOP trees' feet, in place. Their trunks are plain pipes: they get the same root swelling. The birches' foot (its own
// triangles, isFoot by uv) ended in a rim narrower or wider than the stem it stands under: it is fitted to that stem.
// The firs' bark coordinates (7 / 3 tiles round) are scaled so the spruce scan goes round the trunk once: no seam, real scale.
//  bark, leaf: { pos, uv, idx } of one tree and LOD; birch: a foot is in `leaf`
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function plantTrunks(bark, leaf, birch, isFoot) {
  const mid = (P, L) => { let x = 0, z = 0; for (const i of L) { x += P[i * 3]; z += P[i * 3 + 2]; } return [x / L.length, z / L.length]; }, far = (P, L, [x, z]) => L.reduce((s, i) => s + Math.hypot(P[i * 3] - x, P[i * 3 + 2] - z), 0) / L.length;
  if (!birch) {
    for (let i = 0; i < bark.uv.length; i++) bark.uv[i] *= 3 / 7;
    const P = bark.pos, base = [...Array(P.length / 3).keys()].filter(i => P[i * 3 + 1] < 0.03); if (base.length < 5) return;
    const c = mid(P, base), r = far(P, base, c);
    for (let i = 0; i < P.length; i += 3) { const x = P[i] - c[0], z = P[i + 2] - c[1]; if (P[i + 1] > 0.7 || Math.hypot(x, z) > r * 1.25) continue; const k = 1 + (rootFlare(P[i + 1], Math.atan2(x, z), r * 90) - 1) * 0.7 * Math.min(1, r / 0.12); P[i] = c[0] + x * k; P[i + 2] = c[1] + z * k; }
    return;
  }
  // feet: connected triangles of the foot's part of the atlas
  const P = leaf.pos, B = bark.pos, key = i => `${Math.round(P[i * 3] * 500)},${Math.round(P[i * 3 + 1] * 500)},${Math.round(P[i * 3 + 2] * 500)}`, up = new Map(), find = a => { while (up.get(a) !== a) a = up.get(a); return a; };
  const foot = [...Array(P.length / 3).keys()].filter(i => isFoot(leaf.uv[i * 2], leaf.uv[i * 2 + 1])); for (const i of foot) up.set(key(i), key(i));
  for (let t = 0; t < leaf.idx.length; t += 3) if (up.has(key(leaf.idx[t]))) { const a = find(key(leaf.idx[t])); up.set(find(key(leaf.idx[t + 1])), a); up.set(find(key(leaf.idx[t + 2])), a); }
  const feet = new Map(); for (const i of foot) { const k = find(key(i)); (feet.get(k) || feet.set(k, []).get(k)).push(i); }
  for (const F of feet.values()) {
    const ys = F.map(i => P[i * 3 + 1]), y1 = Math.max(...ys), y0 = Math.min(...ys); if (y1 - y0 < 0.5) continue;
    const rim = F.filter(i => P[i * 3 + 1] > y1 - 0.08), c1 = mid(P, rim), r1 = far(P, rim, c1), c0 = mid(P, F.filter(i => P[i * 3 + 1] < y0 + 0.08));
    let S = []; for (const h of [0.12, 0.3, 0.6]) { S = [...Array(B.length / 3).keys()].filter(i => B[i * 3 + 1] < y1 + h && Math.hypot(B[i * 3] - c1[0], B[i * 3 + 2] - c1[1]) < 0.6); if (S.length > 7) break; } if (S.length < 5) continue;
    const c2 = mid(B, S), r2 = far(B, S, c2);
    for (const i of F) {
      const y = P[i * 3 + 1], t = (y - y0) / (y1 - y0), k = ease(0.35, 1, t), cx = c0[0] + (c1[0] - c0[0]) * t, cz = c0[1] + (c1[1] - c0[1]) * t, x = P[i * 3] - cx, z = P[i * 3 + 2] - cz;
      const f = (1 + (r2 * 0.985 / r1 - 1) * k) * (1 + (rootFlare(Math.max(0, y), Math.atan2(x, z), r1 * 90) - 1.12) * 0.75 * (1 - k)); P[i * 3] = cx + (c2[0] - c1[0]) * k + x * f; P[i * 3 + 2] = cz + (c2[1] - c1[1]) * k + z * f;
    }
  }
}
