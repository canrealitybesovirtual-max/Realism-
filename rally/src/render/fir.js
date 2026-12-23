// Spruces (lpFir1 .. 9), grown from numbers: a trunk with whorls of drooping boughs, within the height, the crown outline and
// the trunk of the pack's models (manifest.json), which colliders and shade maps are made for. Used by the game (lolipop.js)
// and the impostor bake (tools/bake_impostors.mjs); the pictures on the cards are drawn by tools/build_spray_cards.mjs.
// Plain arrays, no three import.
//  bough    one card folded along its stem like a roof and bent along its length (down from the trunk, up again at the tip),
//           normals of a round bough; twigs hang under it on a second card, so from no side is it a flat plane or a line
//  sprays   side boughs standing out of that roof (none on the mid tier); the short boughs of a top or a young tree are one spray
//  stations every tier cuts the cards at the same places, so a bough keeps its line when the tier changes
// L: 0 PC near, 1 Quest near and PC mid, 2 Quest mid
import { rootFlare } from './treetrunk.js';

// cards in the 2048 x 1024 atlas (px): start of the stem, its length, reach to a side; the outline (place along the stem, share
// of the reach) is the mesh itself, the drawing stays inside. fringe: hangs from its upper edge
export const ATLAS = [2048, 1024];
export const CARDS = {
  bough: [[14, 224, 1000, 212], [1038, 224, 1000, 212]], fringe: [[14, 456, 1000, 290], [1038, 456, 1000, 290]],
  spray: [[14, 888, 656, 128], [698, 888, 656, 128], [1382, 888, 652, 128]],
};
export const OUT = { bough: [[0, 0.04], [0.32, 0.9], [0.76, 0.96], [1, 0.05]], fringe: [[0, 0.5], [0.3, 0.95], [0.78, 0.8], [1, 0.05]], spray: [[0, 0.06], [0.58, 1], [1, 0.05]] };
const BOUGH = 2.25, SPRAY = 0.74;   // m a card stands for
// trunk: [height, x, z, radius] measured on the pack's models, the wobble of the axis above 3 m halved (spruces stand straight)
const T = {
  fir1: { n: 134, trunk: [[0, 0, 0, 0.2], [0.8, 0.01, 0.06, 0.18], [1.6, 0.02, 0.1, 0.178], [3.1, 0.06, 0.1, 0.154], [4.6, 0, 0.12, 0.12], [6.2, -0.01, 0.17, 0.081], [7.7, -0.04, 0.12, 0.03], [9.1, -0.07, 0.08, 0.008]] },
  fir2: { n: 108, trunk: [[0, 0, 0, 0.2], [0.8, 0, 0.01, 0.188], [1.5, -0.02, 0.01, 0.178], [3.1, -0.05, -0.05, 0.157], [4.6, -0.04, -0.06, 0.123], [6.2, -0.03, 0, 0.087], [7.7, 0.06, 0.1, 0.03], [9, 0.1, 0.18, 0.008]] },
  fir3: { n: 116, trunk: [[0, 0, 0, 0.21], [0.7, 0, 0, 0.178], [1.4, 0.02, 0.03, 0.172], [2.7, 0, 0.04, 0.154], [4, -0.02, 0.08, 0.121], [5.4, -0.03, 0.09, 0.082], [6.7, -0.1, 0.09, 0.028], [7.8, -0.11, 0.12, 0.008]] },
  fir4: { n: 96, trunk: [[0, 0, 0, 0.066], [0.7, 0, 0.01, 0.059], [1.5, -0.03, -0.02, 0.049], [2.2, -0.04, 0.01, 0.038], [3.3, 0, 0.05, 0.014], [4.3, 0.06, 0.04, 0.005]] },
  fir5: { n: 112, trunk: [[0, 0, 0, 0.076], [0.7, -0.01, 0.01, 0.066], [1.7, -0.01, 0.02, 0.042], [2.8, -0.01, 0.02, 0.018], [4.05, 0, 0.03, 0.005]] },
  fir6: { n: 116, trunk: [[0, 0, 0, 0.08], [1.1, -0.01, 0, 0.065], [2.7, -0.02, 0, 0.044], [4.4, -0.03, 0, 0.022], [6.45, 0.01, 0.03, 0.005]] },
  fir7: { n: 40, trunk: [[0, 0, 0, 0.026], [0.5, -0.01, 0, 0.014], [1.45, 0, 0.01, 0.003]] },
  fir8: { n: 34, trunk: [[0, 0, 0, 0.025], [0.45, 0, 0, 0.014], [1.27, 0, 0, 0.003]] },
  fir9: { n: 38, trunk: [[0, 0, 0, 0.026], [0.5, 0.01, 0, 0.014], [1.45, 0, 0, 0.003]] },
};
// how steeply a bough leaves the trunk (rad), by the height of its tip in the crown: old boughs hang, the young ones of the top rise
const RISE = [[0, -0.42], [0.3, -0.34], [0.55, -0.16], [0.75, 0.08], [0.9, 0.34], [1, 0.75]];
const lerpT = (A, x, k = 1) => { let i = 0; while (i < A.length - 2 && x > A[i + 1][0]) i++; const a = A[i], b = A[i + 1], t = Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0]))); return a[k] + (b[k] - a[k]) * t; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mixV = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);

// crown: { y0, y1, B, R } of the manifest; -> { bark: { pos, nor, uv, idx }, leaf: { pos, nor, uv, idx, crown, shade, ridge } }
// loaded: snow lies on it (the Quest's near boughs get all the stations: the white top edge shows every corner)
export function firModel(id, t, L, loaded = false) {
  const D = T[id], cp = t.crown, H = cp.y1 - cp.y0; let sd = 77 + id.charCodeAt(3) * 7919;
  const seed = i => { sd = 77 + id.charCodeAt(3) * 7919 + i * 104729; };   // every bough its own numbers: the same on every tier
  const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let q = Math.imul(sd ^ (sd >>> 15), sd | 1); q ^= q + Math.imul(q ^ (q >>> 7), q | 61); return ((q ^ (q >>> 14)) >>> 0) / 4294967296; };
  const crownR = y => { const f = Math.min(cp.B - 1.001, Math.max(0, (y - cp.y0) / H * cp.B - 0.5)), i = Math.floor(f); return cp.R[i] + (cp.R[Math.min(cp.B - 1, i + 1)] - cp.R[i]) * (f - i); };
  const axis = y => [lerpT(D.trunk, y, 1), y, lerpT(D.trunk, y, 2)], bark = { pos: [], nor: [], uv: [], idx: [] }, leaf = { pos: [], nor: [], uv: [], idx: [], crown: [], shade: [], ridge: [] };

  // light inside the crown: less toward the trunk, lower down, and under a bough (k)
  const leafVert = (p, n, u, v, k, ridge = 0) => {
    const R = Math.max(0.12, crownR(p[1])), hf = Math.min(1, Math.max(0, (p[1] - cp.y0) / H)), a = axis(p[1]), dx = p[0] - a[0], dz = p[2] - a[2], deep = Math.max(0, 1 - Math.hypot(dx, dz) / R);
    leaf.pos.push(...p); leaf.nor.push(...unit(n)); leaf.uv.push(u / ATLAS[0], v / ATLAS[1]); leaf.crown.push(...unit([dx / R, 0.25 + 0.55 * hf, dz / R])); leaf.ridge.push(ridge);
    leaf.shade.push(Math.max(0.3, Math.min(1, 1.02 - 0.62 * deep ** 1.3 - 0.22 * (1 - hf))) * k); return leaf.pos.length / 3 - 1;
  };
  // the line of a bough from p: heading az, first angle el, sag down and up again at the tip; -> place and direction at t 0 .. 1
  const line = (p, az, el, len, sag) => { const N = 12, P = [p], D_ = [], c = Math.cos(az), s = Math.sin(az); for (let i = 0; i <= N; i++) { const q = i / N, a = el + sag * (0.28 - 1.35 * q + 1.5 * q * q); D_.push([c * Math.cos(a), Math.sin(a), s * Math.cos(a)]); if (i < N) P.push(add(P[i], D_[i], len / N)); }
    return q => { const f = Math.min(N - 1e-6, Math.max(0, q * N)), i = Math.floor(f); return [mixV(P[i], P[i + 1], f - i), unit(mixV(D_[i], D_[i + 1], f - i))]; }; };
  // a card folded along the line like a roof: fold: how far each side hangs (rad); roll: the whole card turned about its stem
  const roof = (at, len, kind, c, stations, fold, roll, k = 1) => {
    const [x0, y0, l, h] = CARDS[kind][c], native = kind === 'bough' ? BOUGH : SPRAY, wide = h / l * native * (len / native), flip = rnd() < 0.5 ? -1 : 1; let prev = null;
    for (const s of stations) {
      const [p, d] = at(s), side0 = unit(cross(d, [0, 1, 0])), up0 = cross(side0, d), cr = Math.cos(roll), sr = Math.sin(roll), side = add(side0.map(x => x * cr), up0, sr), up = add(up0.map(x => x * cr), side0, -sr), w = lerpT(OUT[kind], s) * wide * (kind === 'spray' ? 1.25 : 1), end = s === 0 || s === 1;
      const v = [leafVert(p, up, x0 + s * l, y0, k * (0.96 + 0.08 * s), end ? (s ? 0.35 : 0) : 1)];
      if (!end) for (const e of [-1, 1]) v.push(leafVert(add(add(p, side, e * w * Math.cos(fold[e > 0 ? 1 : 0])), up, -w * Math.sin(fold[e > 0 ? 1 : 0])), add(up.map(x => x * 0.62), side, e * 0.78), x0 + s * l, y0 + e * flip * h * lerpT(OUT[kind], s), k));
      if (prev) { const [a, b] = [prev, v]; if (a.length === 1) leaf.idx.push(a[0], b[0], b[1], a[0], b[2], b[0]); else if (b.length === 1) leaf.idx.push(a[0], b[0], a[1], a[0], a[2], b[0]); else leaf.idx.push(a[0], b[0], a[1], a[1], b[0], b[1], a[0], a[2], b[0], a[2], b[2], b[0]); }
      prev = v;
    }
  };
  // twigs hanging from the stem, swung a little to one side
  const fringe = (at, len, c, stations, deep, swing) => {
    const [x0, y0, l, h] = CARDS.fringe[c]; let prev = null;
    for (const s of stations) {
      const [p, d] = at(s), side = unit(cross(d, [0, 1, 0])), w = lerpT(OUT.fringe, s), end = s === 1, n = add(side, [0, 0.35, 0]), v = [leafVert(add(p, [0, -0.012, 0]), n, x0 + s * l, y0, 0.86)];
      if (!end) v.push(leafVert(add(add(p, side, swing * w * deep), [0, -1, 0], w * deep), add(side, [0, -0.1, 0]), x0 + s * l, y0 + h * w, 0.74));
      if (prev) { const [a, b] = [prev, v]; if (b.length === 1) leaf.idx.push(a[0], a[1], b[0]); else leaf.idx.push(a[0], a[1], b[0], a[1], b[1], b[0]); }
      prev = v;
    }
  };
  // twigs hanging across the bough, from edge to edge of its roof: a bough that points at the viewer is only an edge on both its
  // other cards, and the trunk stood bare behind it
  const across = (at, q, len, c, fold, roll, deep) => {
    const [x0, y0, l, h] = CARDS.fringe[c], [p, d] = at(q), side0 = unit(cross(d, [0, 1, 0])), up0 = cross(side0, d), cr = Math.cos(roll), sr = Math.sin(roll), side = add(side0.map(x => x * cr), up0, sr), up = add(up0.map(x => x * cr), side0, -sr), w = lerpT(OUT.bough, q) * CARDS.bough[0][3] / CARDS.bough[0][2] * len, n = add([d[0], 0, d[2]], [0, 0.3, 0]);
    const v = [leafVert(add(p, [0, -0.012, 0]), n, x0 + 0.5 * l, y0, 0.84)];
    for (const e of [-1, 1]) { const f = fold[e > 0 ? 1 : 0], E = add(add(p, side, e * w * Math.cos(f)), up, -w * Math.sin(f)), x = x0 + (0.5 + e * 0.2) * l; v.push(leafVert(E, n, x, y0, 0.84), leafVert(add(E, [0, -deep, 0]), n, x, y0 + 0.9 * h, 0.72)); }
    leaf.idx.push(...(L > 1 ? [v[1], v[2], v[4], v[1], v[4], v[3]] : [v[0], v[1], v[2], v[0], v[2], v[4], v[0], v[4], v[3]]));
  };
  const tube = (at, r0, r1, ts, sides) => { const b0 = bark.pos.length / 3; ts.forEach((q, j) => { const [p, d] = at(q), x = unit(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), y = cross(x, d), r = r0 + (r1 - r0) * j / (ts.length - 1);
    for (let i = 0; i < sides; i++) { const a = i / sides * 2 * Math.PI, n = add(x.map(v => v * Math.cos(a)), y, Math.sin(a)); bark.pos.push(...add(p, n, r)); bark.nor.push(...n); bark.uv.push(i / sides, q); if (j) { const o = b0 + (j - 1) * sides, k = (i + 1) % sides; bark.idx.push(o + i, o + sides + i, o + k, o + k, o + sides + i, o + sides + k); } } }); };

  // ---------- trunk: rings to the top, the foot swelling into roots as the scans' (treetrunk.js) ----------
  { const top = D.trunk.at(-1)[0], r1 = lerpT(D.trunk, 1, 3), sides = [12, 9, 6][L], small = top < 2, ys = small ? [-0.05, 0.1, top * 0.5, top] : [-0.05, 0.08, 0.25, 0.6, 1.3, ...(L > 1 ? [0.45, 0.75, 1] : [0.3, 0.42, 0.55, 0.67, 0.79, 0.9, 1]).map(q => q * top)].filter((y, i, A) => (!i || y > A[i - 1] + 0.05) && !(L > 1 && (y === 0.08 || y === 0.6)));
    ys.forEach((y, j) => { const a = axis(Math.max(0, y)), r = lerpT(D.trunk, y, 3); for (let i = 0; i <= sides; i++) { const q = i / sides * 2 * Math.PI, f = 1 + (rootFlare(y, q, r1 * 90) - 1) * 0.7 * Math.min(1, r1 / 0.12); bark.pos.push(a[0] + Math.sin(q) * r * f, y, a[2] + Math.cos(q) * r * f); bark.nor.push(Math.sin(q), 0.02, Math.cos(q)); bark.uv.push(i / sides, y / (r1 * 9));
      if (j && i) { const n = sides + 1, p = j * n + i; bark.idx.push(p - n - 1, p - n, p, p - n - 1, p, p - 1); } } }); }

  // ---------- boughs: whorl over whorl, each at its own angle ----------
  const K = Math.round(D.n / 5.2), top = D.trunk.at(-1)[0], small = t.height < 2.5, S3 = [0, 0.32, 0.76, 1], S5 = [0, 0.16, 0.32, 0.54, 0.76, 0.89, 1], P3 = [0, 0.58, 1], P5 = [0, 0.29, 0.58, 0.8, 1], SB = L && !(L === 1 && loaded) ? S3 : S5; let turn = rnd() * 6.28;
  for (let k = 0; k < K; k++) {
    const m = 5 + (k % 5 === 2 ? 1 : 0); turn += 2.4;
    for (let i = 0; i < m; i++) {
      seed(k * 8 + i + 1); const h = Math.min(0.985, ((k + 0.5 + (rnd() - 0.5) * 0.9) / K) ** 0.93), yT = cp.y0 + h * (H - 0.12), az = turn + (i + (rnd() - 0.5) * 0.5) / m * 6.283, el = lerpT(RISE, h) + (rnd() - 0.5) * 0.2, sag = 0.75 + 0.35 * rnd();
      const reach = Math.min(crownR(yT), 0.12 + 0.62 * (cp.y1 - yT)) * (0.78 + 0.27 * rnd()) * (rnd() < 0.14 ? 0.7 : 1), long = reach * 1.04 / Math.max(0.55, Math.cos(el * 0.9)); let at = line([0, 0, 0], az, el, long, sag);
      const dy = at(1)[0][1], yB = Math.min(top * 0.97, Math.max(0.06 * H, yT - dy)), b = axis(yB); at = line(b, az, el, long, sag);
      const big = long > 1.05, f = 0.3 - 0.25 * h, fold = [f + (rnd() - 0.4) * 0.6, f + (rnd() - 0.4) * 0.6], roll = (rnd() - 0.5) * 0.6, c = rnd() < 0.5 ? 0 : 1;
      if (!small && L < 2 && long > 0.7) tube(at, 0.007 + 0.0075 * long, 0.003, L ? [0, 0.5] : [0, 0.3, 0.6], 3);
      if (!big) { roof(at, long, 'spray', Math.floor(rnd() * 3), L ? P3 : P5, fold, roll); if (small || h > 0.93) continue; }
      else { const deep = (0.55 + 0.3 * rnd()) * Math.min(0.9, long / BOUGH) * (1.1 - 0.5 * h); roof(at, long, 'bough', c, SB, fold, roll); fringe(at, long, 1 - c, SB, deep, (rnd() - 0.5) * 0.7); across(at, 0.4 + 0.25 * rnd(), long, c, fold, roll, deep * 0.8); }
      // side boughs, alternating, a little above the roof near the tip and hanging beside it further in
      const nS = L === 2 ? 0 : L ? (big ? 2 : long > 0.45 ? 2 : 0) : big ? 6 : 3; let e = rnd() < 0.5 ? 1 : -1;
      for (let j = 0; j < nS; j++) { const q = (L ? 0.36 : 0.2) + (0.8 - (L ? 0.36 : 0.2)) * (j + 0.3 + 0.5 * rnd()) / nS, [p, d] = at(q), a = Math.atan2(d[2], d[0]) + e * (0.65 + 0.35 * rnd()), sl = long * (0.42 - 0.2 * q) * (0.85 + 0.3 * rnd()); e = -e;
        roof(line(add(p, [0, 0.01, 0]), a, Math.asin(d[1]) * 0.6 - 0.12 + 0.3 * rnd(), sl, 0.6), sl, 'spray', Math.floor(rnd() * 3), P3, [0.7 * rnd() - 0.1, 0.7 * rnd() - 0.1], (rnd() - 0.5) * 0.9); }
    }
  }
  // the leader: this year's shoot, two crossed sprays, and the ring of buds round its foot
  { seed(0); const l = Math.min(0.75, H * 0.12) * 1.1, p = axis(cp.y1 - l), at = q => [add(p, [0, l * q, 0]), [0.02, 1, 0.01]]; for (const r of [0, 1.57]) { const c = Math.floor(rnd() * 3); roof(at, l, 'spray', c, P3, [0, 0], r); } }
  return { bark: arrays(bark), leaf: arrays(leaf) };
}
const arrays = g => Object.fromEntries(Object.entries(g).map(([k, a]) => [k, k === 'idx' ? Uint32Array.from(a) : Float32Array.from(a)]));
// Snow has thickness: it lifts the ridge of a loaded bough, the needles of its sides hang from under it (load: treelook.js skyLoad)
// 1 to 11 cm, by place: at one height the top of every bough was cut with a ruler
export function snowRidge(leaf, load) { const P = leaf.pos; for (let i = 0; i < load.length; i++) { const j = i * 3; P[j + 1] += (0.06 + 0.05 * Math.sin(P[j] * 11 + P[j + 1] * 5) * Math.sin(P[j + 2] * 12 - P[j + 1] * 3 + 1)) * leaf.ridge[i] * Math.min(1, Math.max(0, load[i] * 1.6 - 0.5)); } }
