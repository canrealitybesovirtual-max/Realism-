// Rally stage centreline: pacenote segments (straights, corners with clothoid entries,
// hairpins, chicanes) integrated into 2 m samples, elevation from the land with grade limits
// and vertical curves, width / camber / bank / surface along the stage, and a spatial index.
import { rngAt, STREAM } from './rng.js';
import { fbm, noise2 } from './noise.js';
import { BIOMES, surfaceOf } from './world.js';
import { baseHeight } from './terrainbase.js';
import { buildHighway, netNearest } from './highway.js';

export const DS = 2;                 // metres between samples
export const SURF = { gravel: 0, asphalt: 1, mud: 2, snow: 3, ice: 4, sand: 5 };
const CELL = 32;

export function buildRoad(w) {
  if (w.biome === 'interstate') return buildHighway(w);   // a network of roads in the same arrays
  const B = BIOMES[w.biome], rng = rngAt(w.seed, STREAM.ROAD, 0, 0, 1), M = w.mods;
  const sharpK = 1.6 - 1.2 * M.sharpness;   // radius multiplier: 1.6 (open) .. 0.4 (tight)
  const L = w.stageKm * 1000, N = Math.ceil(L / DS) + 1;
  const kArr = new Float32Array(N);              // curvature per sample (1/m, + = left)
  // ---- 1. curvature profile from pacenotes -----------------------------------------
  const hairpinP = ({ mountain: 0.16, snow: 0.08, forest: 0.07, tarmac: 0.08, desert: 0.03, mud: 0.04 }[w.biome] ?? 0.06) * 2 * M.sharpness;
  const straightP = 0.42 - 0.36 * M.twist;   // twist 0: long straights; 1: corner after corner
  // twist below 0 (the straight end of the Corners slider): the same pacenote draws, every bend scaled
  // down (smaller angle, wider radius: corners become fast kinks, then nothing) and fewer hairpins.
  // bend 1 at twist >= 0 (stages unchanged), 0 at twist -1: dead straight in plan view.
  const bend = M.twist < 0 ? (1 + M.twist) ** 1.5 : 1;
  const ptsX = new Float32Array(N), ptsZ = new Float32Array(N), head = new Float32Array(N);
  const occ = new Map(); const key = (x, z) => ((Math.floor(x / 60) + 4096) << 13) ^ (Math.floor(z / 60) + 4096);
  const occAdd = (i) => { const k = key(ptsX[i], ptsZ[i]); let a = occ.get(k); if (!a) occ.set(k, a = []); a.push(i); };
  const clearOf = (x, z, upto, minD) => {         // is (x,z) >= minD from samples [0, upto)?
    const cx = Math.floor(x / 60), cz = Math.floor(z / 60);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = occ.get(((cx + a + 4096) << 13) ^ (cz + b + 4096)); if (!l) continue;
      for (const j of l) if (j < upto && (ptsX[j] - x) ** 2 + (ptsZ[j] - z) ** 2 < minD * minD) return false;
    } return true;
  };
  rng.next(); let i = 0, x = 0, z = 0, h = w.goal;
  const goal = h;                                   // stage runs broadly away from the start
  const push = k => { if (i >= N) return; kArr[i] = k; ptsX[i] = x; ptsZ[i] = z; head[i] = h; occAdd(i); h += k * DS; x += Math.cos(h) * DS; z += Math.sin(h) * DS; i++; };
  // simulate a curvature list from the current state without committing; true if it stays clear
  const fits = ks => { let sx = x, sz = z, sh = h; for (let n = 0; n < ks.length; n++) { sh += ks[n] * DS; sx += Math.cos(sh) * DS; sz += Math.sin(sh) * DS; if (n % 2 === 0 && !clearOf(sx, sz, Math.max(0, i - 40), 60)) return false; } return true; };
  // nothing fitted: turn away toward open ground (tried in a seed-decided order) so the stage never crosses itself
  const escape = () => { const s0 = rng.sign(); for (const a of [0.5, 1.0, 1.5, 2.1, 2.7]) for (const sg of [s0, -s0]) { const ks = [...corner(rng.range(40, 70), a, sg), ...straight(30)]; if (fits(ks)) return ks; } return null; };
  const corner = (R, ang, dir) => {                 // clothoid in, arc, clothoid out
    const k = dir / R, Lc = Math.min(70, Math.max(12, R * 0.45)), arc = Math.max(0, ang * R - Lc);
    const ks = []; const nc = Math.round(Lc / DS), na = Math.round(arc / DS);
    for (let n = 0; n < nc; n++) ks.push(k * (n + 0.5) / nc);
    for (let n = 0; n < na; n++) ks.push(k);
    for (let n = 0; n < nc; n++) ks.push(k * (1 - (n + 0.5) / nc));
    return ks;
  };
  const straight = len => new Array(Math.round(len / DS)).fill(0);
  for (const k of straight(140)) push(k);          // start area
  let guard = 0, backs = 0; const stack = [];
  // boxed in (nothing fits, not even an escape turn): undo the last few segments and draw again.
  // Stale grid entries need no removal: clearOf only looks at indices < i - 40.
  const backtrack = n => { let st = null; for (let k = 0; k < n && stack.length > 1; k++) st = stack.pop(); if (!st) return false; i = st.i; x = st.x; z = st.z; h = st.h; backs++; return true; };
  while (i < N - 80 && guard++ < 20000) {
    const dev = Math.atan2(Math.sin(h - goal), Math.cos(h - goal));   // heading off the stage direction
    const roll = rng.next(); let cand;
    const steer = Math.abs(dev) > 1.0 ? -Math.sign(dev) : rng.sign();
    if (roll < straightP) cand = [straight(rng.range(40, 260) * (1.6 - M.twist))];
    else if (roll < straightP + hairpinP * bend * bend && Math.abs(dev) < 0.6) {
      // hairpin pair (a switchback climbs in the real world): there and back again
      const R = rng.range(10, 17) * Math.max(0.8, sharpK), d = rng.sign();
      cand = [corner(R, rng.range(2.7, 3.15), d), straight(rng.range(40, 120)), corner(R * rng.range(0.9, 1.2), rng.range(2.7, 3.15), -d)];
    } else if (roll < straightP + 0.14 + hairpinP) {
      const R = rng.range(35, 70) * sharpK, d = rng.sign();      // chicane / S
      cand = [corner(R, rng.range(0.35, 0.8), d), straight(rng.range(0, 20)), corner(R * rng.range(0.8, 1.3), rng.range(0.35, 0.8), -d)];
    } else {
      const sharp = rng.next();
      const R = Math.max(14, (sharp < 0.25 ? rng.range(18, 35) : sharp < 0.65 ? rng.range(35, 110) : rng.range(110, 320)) * sharpK);
      const ang = R < 40 ? rng.range(0.9, 2.1) : rng.range(0.2, 1.2);
      cand = [corner(R, ang, steer), straight(rng.range(10, 90))];
    }
    let ks = cand.flat();
    if (bend < 1) ks = ks.map(k => bend > 0 ? k * bend : 0);
    if (!fits(ks)) {                                   // mirror it, then shrink it, then a short straight
      const m = ks.map(k => -k); if (fits(m)) ks = m;
      else { const half = ks.slice(0, Math.max(4, ks.length >> 1)).map(k => k * 0.5); ks = fits(half) ? half : fits(straight(20)) ? straight(20) : escape(); }
    }
    if (!ks) { if (backs < 2000 && backtrack(1 + (backs % 6))) continue; ks = straight(20); }
    stack.push({ i, x, z, h }); for (const k of ks) push(k);
  }
  while (i < N) { let ks = fits(straight(20)) ? straight(20) : escape(); if (!ks) { if (backs < 2000 && backtrack(2 + (backs % 4))) { while (i < N - 80) { const e = escape() || straight(20); stack.push({ i, x, z, h }); for (const k of e) push(k); } continue; } ks = straight(20); } for (const k of ks) push(k); }
  // ---- 2. elevation: land profile, grade limits, vertical curves ------------------
  const nat = new Float32Array(N); for (let n = 0; n < N; n++) nat[n] = baseHeight(w, ptsX[n], ptsZ[n]);
  // straighter stages get longer vertical curves (more cut and fill, like a road engineered straight)
  let y = smooth(nat, 30 + (M.twist < 0 ? Math.round(-40 * M.twist) : 0)); const g = (w.biome === 'mountain' ? 0.13 : 0.1) * DS * (1 + 0.5 * Math.abs(M.trend));
  for (let n = 1; n < N; n++) y[n] = Math.min(y[n], y[n - 1] + g), y[n] = Math.max(y[n], y[n - 1] - g);
  for (let n = N - 2; n >= 0; n--) y[n] = Math.min(y[n], y[n + 1] + g), y[n] = Math.max(y[n], y[n + 1] - g);
  y = smooth(smooth(y, Math.round(10 - 6 * M.jumps)), Math.round(8 - 5 * M.jumps));   // crests and dips become round (less so with jumps)
  // jumps: short crests ("yumps") placed by the seed: a 30-55 m rise and a steep take-off lip
  if (M.jumps > 0) {
    const jr = rngAt(w.seed, STREAM.ROAD, 0, 0, 7);
    for (let s0 = 300; s0 < (N - 60) * DS; s0 += jr.range(260, 900) * (1.3 - M.jumps)) {
      if (Math.abs(fbm(w.seed + 311, s0 / 500, 2.2, 2)) > 0.5) continue;                 // not every slot
      const len = jr.range(30, 55), amp = M.jumps * jr.range(1.2, 3.2), n0 = Math.floor(s0 / DS), nl = Math.floor(len / DS);
      let straightish = true; for (let k = 0; k < nl; k++) if (Math.abs(kArr[n0 + k] || 0) > 1 / 120) straightish = false;
      if (!straightish) continue;                                                         // jumps only where you land straight
      // rise to a crest (lip ~10-20 %), then the road falls away over twice the length: at speed the
      // car leaves the ground because the road drops faster than it does
      const rise = Math.floor(nl * 0.6), fall = nl * 2;
      for (let k = 0; k <= rise + fall && n0 + k < N; k++) {
        const add = k <= rise ? amp * Math.sin(k / rise * Math.PI / 2) ** 2 : amp * (1 - (1 - Math.cos((k - rise) / fall * Math.PI)) / 2 * 1.25);
        y[n0 + k] += add;
      }
      for (let k = rise + fall + 1; k < rise + fall + 12 && n0 + k < N; k++) y[n0 + k] -= amp * 0.25 * (1 - (k - rise - fall) / 12);
    }
  }
  // ---- 3. cross-section along the stage ---------------------------------------------
  const width = new Float32Array(N), bank = new Float32Array(N), surf = new Uint8Array(N);
  const surface = surfaceOf(w), base = surface === 'mixed' ? SURF.gravel : (SURF[surface] ?? 0);
  const kS = smooth(kArr, 8);
  for (let n = 0; n < N; n++) {
    const s = n * DS;
    width[n] = ((surface === 'asphalt' ? 6.8 : 5.6) + fbm(w.seed + 71, s / 900, 0.5, 2) * 1.2 - Math.min(1.2, Math.abs(kS[n]) * 25)) * M.width;
    bank[n] = Math.max(-0.07, Math.min(0.07, kS[n] * 4));    // slope across, inside lower
    let sf = base;
    if (base === SURF.gravel && fbm(w.seed + 73, s / 400, 3.1, 2) > 0.42) sf = SURF.mud;           // muddy dips
    if (base === SURF.snow && noise2(w.seed + 79, s / 180, 1.7) > 0.32) sf = SURF.ice;             // ice patches
    if (base === SURF.mud && fbm(w.seed + 83, s / 500, 7.7, 2) > 0.3) sf = SURF.gravel;
    if (surface === 'mixed') { const m = fbm(w.seed + 89, s / 1500, 4.4, 2); sf = m > 0.25 ? SURF.asphalt : m < -0.3 ? SURF.mud : SURF.gravel; }
    surf[n] = sf;
  }
  const len = new Float64Array(N - 1); for (let n = 0; n < N - 1; n++) len[n] = Math.hypot(ptsX[n + 1] - ptsX[n], ptsZ[n + 1] - ptsZ[n]);
  // ---- 4. spatial index ----------------------------------------------------------------
  const grid = new Map(); const gk = (cx, cz) => ((cx + 8192) << 14) | (cz + 8192);   // small enough for V8 to keep it out of the heap
  for (let n = 0; n < N - 1; n++) {
    const x0 = Math.min(ptsX[n], ptsX[n + 1]), x1 = Math.max(ptsX[n], ptsX[n + 1]), z0 = Math.min(ptsZ[n], ptsZ[n + 1]), z1 = Math.max(ptsZ[n], ptsZ[n + 1]);
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
      const kk = gk(cx, cz); let a = grid.get(kk); if (!a) grid.set(kk, a = []); a.push(n);
    }
  }
  const road = { N, L: (N - 1) * DS, x: ptsX, z: ptsZ, y, heading: head, curv: kS, width, bank, surf, grid, gk, len, near: null, last: 0 };   // len: of each segment; near: around(); last: legs()
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9; for (let n = 0; n < N; n++) { minX = Math.min(minX, ptsX[n]); maxX = Math.max(maxX, ptsX[n]); minZ = Math.min(minZ, ptsZ[n]); maxZ = Math.max(maxZ, ptsZ[n]); }
  road.bounds = [minX, minZ, maxX, maxZ];
  return road;
}
function smooth(a, r) { const n = a.length, o = new Float32Array(n); let s = 0, c = 0; for (let i = 0; i < Math.min(n, r); i++) { s += a[i]; c++; } for (let i = 0; i < n; i++) { if (i + r < n) { s += a[i + r]; c++; } if (i - r - 1 >= 0) { s -= a[i - r - 1]; c--; } o[i] = s / c; } return o; }

// The segments indexed within r cells of cell (cx, cz), in the order they are searched (of two at the same distance the
// first one counts), each once, as runs [first, last, first, last, ..].
function runsAround(road, cx, cz, r) {
  const seen = new Set(), o = [];
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const l = road.grid.get(road.gk(cx + a, cz + b)); if (l) for (const n of l) { if (seen.has(n)) continue; seen.add(n); if (o[o.length - 1] === n - 1) o[o.length - 1] = n; else o.push(n, n); } }
  return o;
}
// The runs within REACH, kept per cell (thousands of questions come from the same few cells), and for each quarter of the
// cell the share of them that can hold the nearest segment to a place in it: null until asked for. undefined: no road near.
const REACH = 64, NONE = { runs: null }, R = REACH / CELL, HALF = CELL / 4 * Math.SQRT2 + 0.01;   // HALF: from the middle of a quarter to its corner
function around(road, x, z) {
  if (!road.near) { road.near = new Map(); for (const k of road.grid.keys()) { const cx = (k >> 14) - 8192, cz = (k & 16383) - 8192; for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) road.near.set(road.gk(cx + a, cz + b), NONE); } }
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), k = road.gk(cx, cz); let w = road.near.get(k);
  if (w === NONE) road.near.set(k, w = { runs: runsAround(road, cx, cz, R), quarter: [null, null, null, null] });
  return w;
}
const off = {};
function quarter(road, w, x, z) {
  const a = Math.floor(x / CELL * 2), b = Math.floor(z / CELL * 2), k = (a & 1) + (b & 1) * 2; let o = w.quarter[k]; if (o) return o;
  // from the middle m of the quarter: the winner for a place in it is at most HALF farther from m than from the place, and no farther from the place than what is nearest to m
  const mx = (a + 0.5) * CELL / 2, mz = (b + 0.5) * CELL / 2, one = [0, 0]; find(road, w.runs, mx, mz, off); const most = Math.min(off.dist + HALF, REACH) + HALF;
  o = []; for (let j = 0; j < w.runs.length; j += 2) for (let n = w.runs[j]; n <= w.runs[j + 1]; n++) { one[0] = one[1] = n; if (find(road, one, mx, mz, off) > most * most) continue; if (o[o.length - 1] === n - 1 && n > w.runs[j]) o[o.length - 1] = n; else o.push(n, n); }
  return w.quarter[k] = o;
}
// The nearest of these runs of segments, into `out`; returns its squared distance. most: it is known to be, or only of use, within this distance.
function find(road, runs, x, z, out, most = Infinity) {
  const X = road.x, Z = road.z; let best = 1e18, n = -1, t = 0, far = (most + DS + 0.01) ** 2;   // far: no segment that starts farther away than this (squared) can win: it is DS long
  for (let k = 0; k < runs.length; k += 2) for (let i = runs[k], e = runs[k + 1]; i <= e; i++) {
    const ax = X[i], az = Z[i]; if ((ax - x) * (ax - x) + (az - z) * (az - z) > far) continue;
    const ex = X[i + 1] - ax, ez = Z[i + 1] - az;
    let u = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez); u = u < 0 ? 0 : u > 1 ? 1 : u;
    const px = ax + ex * u - x, pz = az + ez * u - z, dd = px * px + pz * pz;
    if (dd < best) { best = dd; n = i; t = u; far = (Math.sqrt(dd) + DS + 0.01) ** 2; }
  }
  if (n < 0) { out.i = -1; out.dist = 1e9; return best; }
  const ex = X[n + 1] - X[n], ez = Z[n + 1] - Z[n];
  out.i = n; out.t = t; out.s = (n + t) * DS; out.cx = X[n] + ex * t; out.cz = Z[n] + ez * t;
  out.dist = Math.sqrt(best);
  out.d = ((x - out.cx) * -ez + (z - out.cz) * ex) / road.len[n];   // left of travel = +
  return best;
}
// Nearest point of the centreline to (x,z) within `reach` m. Writes into `out`:
// {i (segment), t, s (m along), d (signed lateral, + = left), cx, cz (closest point), dist}.
// `hint` (a segment index) makes repeated physics queries a short local search.
const hinted = [0, 0];
export function nearest(road, x, z, out, reach = 40, hint = -1) {
  if (road.net) return netNearest(road, x, z, out, reach);
  if (hint >= 0) { hinted[0] = Math.max(0, hint - 12); hinted[1] = Math.min(road.N - 2, hint + 12); if (find(road, hinted, x, z, out) <= 64) return out; }
  const r = Math.ceil(reach / CELL), runs = r === R ? around(road, x, z)?.runs : runsAround(road, Math.floor(x / CELL), Math.floor(z / CELL), r);
  find(road, runs || [], x, z, out); return out;
}
// Legs of the road within REACH of (x, z): 0; 1 (a: the nearest point of the road); 2 (b: that of a second one, a switchback further than 120 m along the stage)
export function legs(road, x, z, a, b) {
  const w = around(road, x, z); if (!w) return 0;
  const g = road.last, near = Math.sqrt((road.x[g] - x) ** 2 + (road.z[g] - z) ** 2);   // the last answer is mostly close to this one: a bound from the start
  find(road, quarter(road, w, x, z), x, z, a, Math.min(near, REACH)); if (a.dist > REACH) return 0;
  road.last = a.i;
  const s = a.s, l = w.runs, past = Math.ceil((s + 120) / DS) - 2; let best = REACH * REACH, bi = -1;   // the nearest sample of another leg
  for (let k = 0; k < l.length; k += 2) for (let n = l[k]; n <= l[k + 1]; n++) {
    if (Math.abs(n * DS - s) < 120) { if (n < past) n = past; continue; }
    const dd = (road.x[n] - x) ** 2 + (road.z[n] - z) ** 2; if (dd < best) { best = dd; bi = n; }
  }
  if (bi < 0) return 1;
  nearest(road, x, z, b, REACH, bi); return Math.abs(b.s - s) >= 100 ? 2 : 1;
}
// Interpolate a per-sample array at segment i, t.
export const at = (arr, i, t) => arr[i] + (arr[Math.min(i + 1, arr.length - 1)] - arr[i]) * t;
