// Interstate network (biome 'interstate'): two carriageways; interchanges, each side of the road by itself a cloverleaf half with
// its collector-distributor road or a diamond ramp (both diamond: a diamond; one of each: a partial cloverleaf); river bridges;
// rest areas; turnarounds through the median. Pure (no three.js), a function of the world only. Spec and sources: docs/INTERSTATE_PROMPT.md.
//
// All roads share the sample arrays of `road` (2 m samples): the stage (the carriageway the player starts on) is 0..N-1, as
// everywhere in the game; the others follow, up to T. road.net.roads[k] = { kind, a, b } says which samples are whose; a lower
// k wins where pavements overlap. +d is the driver's right.
//   pl, pr   lateral place of the left / right edge line; lanes lie between them, LANE wide
//   deck     1: the sample is on a bridge. The ground (netHeight) is not shaped by it; cars use deckAt at its level
//   ms       the stage metre beside it (progress, finish and resets work on every road)
import { rngAt } from './rng.js';
import { baseHeight } from './terrainbase.js';

export const LANE = 3.7, MED = 9, SHR = 3, SHL = 1.2;          // m; MED: half the median
const DS = 2, HWY = 43;                                         // HWY: own rng stream (src/gen/rng.js, src/stage/dressing.js)
const MAINW = SHL + 2 * LANE + SHR, IN = MED + SHL, OUT = IN + 2 * LANE;   // from the axis: inner edge line, outer edge line
const CDL = MED + MAINW + 5, CDW = SHL + 2 * LANE + 2.4;        // collector-distributor road: its left edge, width
const AUX = CDL + SHL + 1.5 * LANE;                             // centre of its right lane
const XAUX = 1.2 + 2.5 * LANE, XHW = 1.2 + 3 * LANE + 2.4;      // crossroad: centre of its ramp lane, half width with ramp lanes
const RW = 7.6, RPL = -2.9, RPR = 1.7, ROFF = 0.6;              // ramp: width, edge lines, pavement centre right of the lane centre
export const DECK_H = 7.05, DECK_D = 1.6;                        // m: bridge deck over the axis; slab and girders
export const EXIT = { taper: 90, lane: 180, part: 150 }, ENTRY = { part: 150, lane: 330, taper: 100 };   // m
const DIA = { D: 80, part: 340, level: 90 };                     // diamond ramp: its centre from the axis at the crossroad, m to get there, m level and straight beside it
export const REST = { D: 66, part: 210, half: 130, lot: 27 };    // rest area: as DIA; half its length; depth of its parking
const REACH = 96;

const cl = (x, a, b) => x < a ? a : x > b ? b : x, sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t), smr = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a, b, t) => a + (b - a) * t;
// running mean over r samples each side, carried on straight past both ends (they keep their place and slope)
function box(a, r, times = 1) {
  const n = a.length, v = i => i < 0 ? 2 * a[0] - a[Math.min(n - 1, -i)] : i >= n ? 2 * a[n - 1] - a[Math.max(0, 2 * n - 2 - i)] : a[i];
  for (let q = 0; q < times; q++) { const o = new Float64Array(n); let s = 0; for (let i = -r; i <= r; i++) s += v(i); for (let i = 0; i < n; i++) { o[i] = s / (2 * r + 1); s += v(i + r + 1) - v(i - r); } a = o; }
  return a;
}
// points of a path from a list of curvatures (+ = right), 1 m steps, in a frame: p ahead, q to the right
function trace(ks) { const P = [0], Q = [0]; let f = 0, p = 0, q = 0; for (const k of ks) { const g = f + k / 2; p += Math.cos(g); q += Math.sin(g); f += k; P.push(p); Q.push(q); } return { P, Q }; }
function bend(R, ang, Ls) { const k = 1 / R, n = Math.round(Ls), arc = Math.max(0, Math.round(ang * R - Ls)), o = []; for (let i = 0; i < n; i++) o.push(k * (i + 0.5) / n); for (let i = 0; i < arc; i++) o.push(k); for (let i = 0; i < n; i++) o.push(k * (1 - (i + 0.5) / n)); const s = ang / o.reduce((a, b) => a + b, 0); return o.map(x => x * s); }
const flat = n => new Array(Math.round(n)).fill(0);
// Ramp shapes of one quadrant pair. loop: exit after the bridge, 270 deg right. outer: the right turn round the other loop. The
// two entry ramps are their mirror images driven backwards. LEAD: metres on the parent's lane at both ends.
const LEAD = 12;
function shapes(R) {
  const l = trace([...flat(LEAD), ...bend(R, Math.PI * 1.5, 42), ...flat(LEAD)]), e = l.P.length - 1, lp = XAUX + ROFF - l.P[e], lq = AUX + ROFF;
  const loop = { P: l.P.map(p => p + lp), Q: l.Q.map(q => q + lq) }, other = { P: loop.P.map(p => -p), Q: loop.Q };
  let outer;
  for (let D = 60; ; D += 5) {
    const o = trace([...flat(LEAD), ...bend(170, Math.PI / 4, 45), ...flat(D), ...bend(170, Math.PI / 4, 45), ...flat(LEAD)]), n = o.P.length - 1;
    const op = -(XAUX + ROFF) - o.P[n]; outer = { P: o.P.map(p => p + op), Q: o.Q.map(q => q + lq) };
    let m = 1e9; for (let i = 0; i <= n; i += 6) for (let j = 20; j < other.P.length - 20; j += 6) m = Math.min(m, Math.hypot(outer.P[i] - other.P[j], outer.Q[i] - other.Q[j]));
    if (m > 18 || D > 600) break;
  }
  return { loop, outer, half: Math.ceil(-outer.P[0]) + 30, vEnd: Math.ceil(outer.Q[outer.Q.length - 1]) };
}
// the right turns at a diamond: from its ramp onto the crossroad (the entry's is this one mirrored and driven backwards)
function corner() { const o = trace([...flat(LEAD), ...bend(45, Math.PI / 2, 20), ...flat(LEAD)]), n = o.P.length - 1, op = -(XAUX + ROFF) - o.P[n]; return { P: o.P.map(p => p + op), Q: o.Q.map(q => q + DIA.D + 0.45) }; }
const reverse = s => ({ P: s.P.map(p => -p).reverse(), Q: s.Q.slice().reverse() });

export function buildHighway(w) {
  const M = w.mods, r = rngAt(w.seed, HWY, 0, 0), L = w.stageKm * 1000, NA = Math.ceil(L / DS) + 1;
  // ---- interchanges: one in the middle of a short stage, else every 5 km or so
  const ics = [], one = s => { const R = 50 + Math.round(r.next() * 10); return { s: Math.round(s / DS) * DS, R, ...shapes(R) }; }, tr = rngAt(w.seed, HWY, 3, 0);
  if (L < 3200) { /* too short for its lanes */ } else if (L <= 7000) ics.push(one(L / 2)); else for (let s = 2400; s < L - 2000; s += 4600 + r.next() * 1000) ics.push(one(s));
  // each side's kind: cloverleaf, partial, diamond in an order of the seed's own, so a long road has them all
  const order = [[0, 0], tr.next() < 0.5 ? [0, 1] : [1, 0], [1, 1]], o0 = Math.floor(tr.next() * 3), od = tr.next() < 0.5 ? 1 : 2, turnR = corner();
  ics.forEach((c, i) => { c.exit = 1 + i; const k = order[(o0 + i * od) % 3]; c.dia = { 1: k[0], [-1]: k[1] }; c.kind = ['clover', 'parclo', 'diamond'][k[0] + k[1]];
    const v = Math.ceil(turnR.Q[turnR.Q.length - 1]); if (c.kind === 'diamond') { c.half = 120; c.vEnd = v; } else if (c.kind === 'parclo') c.vEnd = Math.max(c.vEnd, v); });
  // ---- axis (middle of the median): long curves; straight and even through an interchange
  const k = new Float64Array(NA), kr = rngAt(w.seed, HWY, 1, 0), bendK = cl(1 + M.twist, 0, 1.5) / 1.25, open = 1.35 - 0.7 * M.sharpness; let dev = 0;
  const busy = (a, b) => ics.find(c => a < c.s + c.half + 60 && b > c.s - c.half - 60);
  for (let s = 220; s < L - 500;) {
    const R = Math.max(900, kr.range(1000, 2300) * open), ang = kr.range(0.14, 0.42) * bendK, u = kr.next(), rest = kr.range(80, 420), dir = Math.abs(dev) > 0.4 ? -Math.sign(dev) : u < 0.5 ? -1 : 1;
    const Ls = 130, len = ang * R + Ls, c = busy(s, s + len); if (c) { s = c.s + c.half + 62; continue; }
    if (ang > 0.03 && s + len < L - 300) { for (let x = 0; x < len; x += DS) k[Math.floor((s + x) / DS)] = dir / R * Math.min(1, x / Ls, (len - x) / Ls); dev += dir * ang; }
    s += len + rest;
  }
  const ax = new Float64Array(NA), az = new Float64Array(NA), ah = new Float64Array(NA); let h = w.goal, x = 0, z = 0;
  for (let i = 0; i < NA; i++) { ax[i] = x; az[i] = z; ah[i] = h; const g = h + k[i]; x += Math.cos(g) * DS; z += Math.sin(g) * DS; h += k[i] * DS; }
  let ay = new Float64Array(NA); for (let i = 0; i < NA; i++) ay[i] = baseHeight(w, ax[i], az[i]);
  // the land smoothed; an interchange is even ground (1 % at most); between them the nearest profile no steeper than g, then
  // rounded so a crest hides nothing within the stopping distance at 70 mph (75 m of road per 1 % of change)
  const even = (y, g) => {   // the profile nearest to y with no grade above g
    const up = y.slice(), lo = y.slice(); for (let i = 1; i < NA; i++) { up[i] = Math.min(up[i], up[i - 1] + g); lo[i] = Math.max(lo[i], lo[i - 1] - g); }
    for (let i = NA - 2; i >= 0; i--) { up[i] = Math.min(up[i], up[i + 1] + g); lo[i] = Math.max(lo[i], lo[i + 1] - g); } return up.map((v, i) => (v + lo[i]) / 2); };
  ay = box(ay, 70); const g = 0.034 * DS, pins = [], raw = even(ay, 0.026 * DS);
  for (const c of ics) { const n = c.s / DS, y0 = raw[n], gr = cl((raw[n + 100] - raw[n - 100]) / 200, -0.01, 0.01), m = 230; pins.push([n - m, y0 - gr * m], [n + m, y0 + gr * m]); for (let i = n - m; i <= n + m; i++) if (i >= 0 && i < NA) ay[i] = y0 + gr * (i - n); }
  for (let i = 0; i < NA; i++) for (const [n, y] of pins) if (!ics.some(c => Math.abs(i - c.s / DS) <= 230)) ay[i] = cl(ay[i], y - g * Math.abs(i - n), y + g * Math.abs(i - n));
  ay = even(ay, g);
  ay = box(ay, 100, 3);
  const A = (s, a) => { const f = cl(s / DS, 0, NA - 1.001), i = Math.floor(f); return a[i] + (a[i + 1] - a[i]) * (f - i); };
  // ---- what else stands along the road, where there is room: a river (the road straight there, and of the likely places the one where
  // the water needs the least digging and damming), a rest area, turnarounds. [from, to] is taken
  const taken = ics.map(c => [c.s - 900, c.s + 900]), free = (a, b) => a > 440 && b < L - 440 && !taken.some(t => a < t[1] && b > t[0]), rivers = [], rests = [], xovers = [];
  const spots = (len, step) => { const o = []; for (let q = 440 + len; q < L - 440 - len; q += step) if (free(q - len, q + len)) o.push(q); return o; };
  for (let j = 0, n = L < 3200 ? 0 : Math.max(1, Math.round(L / 13000)); j < n; j++) {
    const even = q => { for (let i = (q - 80) / DS; i <= (q + 80) / DS; i++) if (Math.abs(k[i]) > 1e-4) return false; return true; }, hw = tr.range(12, 19), skew = tr.range(-0.22, 0.22);
    const o = spots(110, 20).filter(q => even(q) && (n < 2 || Math.floor(q / L * n) === j)).map(s => ({ s, v: raw[s / DS] - (raw[Math.max(0, s / DS - 150)] + raw[Math.min(NA - 1, s / DS + 150)]) / 2 })).sort((a, b) => a.v - b.v || a.s - b.s);
    let best = null, m = 1e18; for (const { s } of [...o.slice(0, 8), ...o.slice(8).filter((_, i) => i % 5 === 0).slice(0, 6)]) { const q = { s, hw, skew, n: s / DS }; let lo = 1e9; for (const v of [-40, -20, 0, 20, 40]) lo = Math.min(lo, baseHeight(w, ax[q.n] - Math.sin(ah[q.n]) * v, az[q.n] + Math.cos(ah[q.n]) * v));
      q.y = Math.min(lo - 1.2, ay[q.n] - DECK_D - 6.2); q.track = riverTrack(w, q, ax[q.n], az[q.n], ah[q.n], ax, az, NA, ics); if (q.track.cost < m) { m = q.track.cost; best = q; } }
    if (best) { rivers.push(best); taken.push([best.s - 200, best.s + 200]); } }
  for (let j = 0, n = Math.max(1, Math.round(L / 14000)); j < n; j++) { const o = spots(780, 60); if (!o.length) break; const q = Math.round(tr.pick(o) / DS) * DS; rests.push({ s: q, side: tr.sign() }); taken.push([q - 800, q + 800]); }
  for (let j = 0, n = Math.max(1, Math.round(L / 5000)); j < n; j++) { const o = spots(40, 30); if (!o.length) break; const q = Math.round(tr.pick(o) / DS) * DS; xovers.push(q); taken.push([q - 900, q + 900]); }
  // slope across the pavement of one side: 2 % to the right, tipped into the curve up to 5 %
  const kb = box(k, 32, 2);
  const slope = (s, side) => { const c = A(s, kb) * side, e = Math.sign(c) * Math.min(0.05, Math.abs(c) * 45); return -0.02 * (1 - Math.min(1, Math.abs(e) / 0.02)) - e; };
  // ---- roads as raw rows, then evenly sampled
  const roads = [];
  const add = (kind, rows, o = {}) => {   // rows: { x, z, y, w, bank, crown, pl, pr, deck, ms }
    const F = ['x', 'z', 'y', 'w', 'bank', 'crown', 'pl', 'pr', 'deck', 'ms'], S = [0]; for (let i = 1; i < rows.length; i++) S.push(S[i - 1] + Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z));
    const n = Math.max(2, Math.round(S[S.length - 1] / DS) + 1), st = S[S.length - 1] / (n - 1), R = { kind, n, ...o }; for (const f of F) R[f] = new Float64Array(n);
    for (let i = 0, j = 0; i < n; i++) { const s = i * st; while (j < S.length - 2 && S[j + 1] < s) j++; const t = cl((s - S[j]) / (S[j + 1] - S[j] || 1), 0, 1); for (const f of F) R[f][i] = mix(rows[j][f] || 0, rows[j + 1][f] || 0, t); }
    R.h = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let q = Math.atan2(R.z[b] - R.z[a], R.x[b] - R.x[a]); if (i) q = R.h[i - 1] + Math.atan2(Math.sin(q - R.h[i - 1]), Math.cos(q - R.h[i - 1])); R.h[i] = q; }
    if (kind !== 'loop' && kind !== 'outer' && kind !== 'turn') R.y = box(R.y, 4, 2);   // the rows' own spacing leaves kinks of a millimetre
    R.k = new Float64Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); R.k[i] = (R.h[b] - R.h[a]) / ((b - a) * DS); }
    roads.push(R); return R;
  };
  // a road beside the axis: at(s) -> edges and lines as distances from the axis; side -1 drives the other way
  const along = (kind, s0, s1, side, at, o, fin) => {
    const rows = []; for (let s = s0; s <= s1 + 0.01; s += DS) { const e = at(s), c = (e.a + e.b) / 2, H = A(s, ah), b = slope(s, side); rows.push({ x: A(s, ax) - Math.sin(H) * c * side, z: A(s, az) + Math.cos(H) * c * side, y: A(s, ay) + b * (c - MED - MAINW / 2), w: e.b - e.a, bank: b, crown: 0, pl: e.l - c, pr: e.r - c, deck: 0, ms: s }); if (fin) fin(rows[rows.length - 1]); }
    return add(kind, side > 0 ? rows : rows.reverse(), { side, ...o });
  };
  const main = { a: MED, b: MED + MAINW, l: IN, r: OUT };
  along('main', 0, L, 1, () => main); along('main', 0, L, -1, () => main);
  for (const c of ics) for (const side of [1, -1]) if (!c.dia[side]) {   // u: metres from the bridge, driving
    const H = c.half, X0 = H + EXIT.part, X1 = X0 + EXIT.lane, X2 = X1 + EXIT.taper, Y0 = H + ENTRY.part, Y1 = Y0 + ENTRY.lane, Y2 = Y1 + ENTRY.taper;
    const at = s => { const u = (s - c.s) * side, t = u < 0 ? smr((u + X0) / EXIT.part) : smr((Y0 - u) / ENTRY.part), q = u < 0 ? cl((u + X2) / EXIT.taper, 0, 1) : cl((Y2 - u) / ENTRY.taper, 0, 1);   // t: parted from the main road, q: width of the added lane
      return { a: mix(OUT - 0.2, CDL, t), b: mix(MED + MAINW + LANE * q, CDL + CDW, t), l: mix(OUT, CDL + SHL, t), r: mix(OUT + LANE * q, CDL + SHL + 2 * LANE, t) }; };
    along('cd', side > 0 ? c.s - X2 : c.s - Y2, side > 0 ? c.s + Y2 : c.s + X2, side, at, { ic: c.exit });
  }
  for (const q of rests) { const { s, side } = q, T = REST;   // u: metres from its middle, driving; the lot widens the pavement to the right
    const X0 = T.half + T.part, X1 = X0 + EXIT.lane, X2 = X1 + EXIT.taper, Y1 = X0 + ENTRY.lane, Y2 = Y1 + ENTRY.taper;
    const at = m => { const u = (m - s) * side, t = smr((X0 - Math.abs(u)) / T.part), k = u < 0 ? cl((u + X2) / EXIT.taper, 0, 1) : cl((Y2 - u) / ENTRY.taper, 0, 1), lot = T.lot * smr((T.half - Math.abs(u)) / 80);
      return { a: mix(OUT - 0.2, T.D - RW / 2, t), b: mix(MED + MAINW + LANE * k, T.D + RW / 2, t) + lot, l: mix(OUT, T.D - ROFF - 2.3, t), r: mix(OUT + LANE * k, T.D - ROFF + 2.3, t) }; };
    q.id = roads.length; along('cd', side > 0 ? s - X2 : s - Y2, side > 0 ? s + Y2 : s + X2, side, at, { rest: 1 }); const R = roads[q.id]; R.mid = 0; for (let i = 0; i < R.n; i++) if (Math.abs(R.ms[i] - s) < Math.abs(R.ms[R.mid] - s)) R.mid = i; }
  // turnarounds: a paved strip through the median, for those who may
  for (const s of xovers) { const H = A(s, ah), gr = (A(s + 4, ay) - A(s - 4, ay)) / 8, rows = [], e = MED + 1.6, yl = sd => A(s, ay) + slope(s, sd) * (-MAINW / 2);
    for (let v = -e; v <= e + 0.01; v += 0.5) rows.push({ x: A(s, ax) - Math.sin(H) * v, z: A(s, az) + Math.cos(H) * v, y: mix(yl(-1), yl(1), cl((v + MED) / (2 * MED), 0, 1)) + (Math.abs(v) > MED ? slope(s, Math.sign(v)) * (Math.abs(v) - MED) : 0), w: 7.4, bank: -gr, crown: 0, pl: -3.7, pr: 3.7, deck: 0, ms: s });
    add('xover', rows); }
  // rivers: both carriageways cross on a bridge; the water is as low as the land lets it be, and well under the road
  const decks = [], tracks = [];
  for (const q of rivers) { const m = Math.round((q.hw + 34 + Math.abs(q.skew) * 30) / DS);
    for (const id of [0, 1]) { const R = roads[id]; let j = 0; for (let i = 0; i < R.n; i++) if (Math.abs(R.ms[i] - q.s) < Math.abs(R.ms[j] - q.s)) j = i; for (let i = j - m; i <= j + m; i++) R.deck[i] = 1; decks.push({ road: id, x: R.x[j], z: R.z[j], dx: Math.cos(R.h[j]), dz: Math.sin(R.h[j]), half: m * DS, hw: MAINW / 2, ic: 0, river: q }); }
    tracks.push(q.track); }
  // ---- crossroads and ramps
  for (const c of ics) {
    const n = c.s / DS, X = ax[n], Z = az[n], H = ah[n], tx = Math.cos(H), tz = Math.sin(H), rx = -tz, rz = tx, y0 = ay[n], cr = rngAt(w.seed, HWY, 2, n), half = c.kind === 'diamond' ? MED + MAINW + 18.4 : MED + MAINW + 5 + CDW + 18.4;
    // the crossroad: level over the bridge, then down (or up) to the land at 4.5 % at most, bending away further out
    const V = 860, turn = [cr.sign() * cr.range(0.1, 0.4), cr.sign() * cr.range(0.1, 0.4)], arms = [1, -1].map((sg, j) => { const o = []; let f = 0, u = 0, v = 0; const far = c.vEnd + 60; for (let q = 0; q <= V; q += DS) { const kk = q > far && q < far + 300 ? turn[j] / 300 * 1.0 : 0; o.push({ u, v: v * sg, q }); f += kk * DS; u += Math.sin(f) * DS; v += Math.cos(f) * DS; } return o; });
    const line = [...arms[1].slice(1).reverse(), ...arms[0]], m = arms[1].length - 1, lev = Math.floor((c.kind === 'clover' ? half + 60 : DIA.D + 80) / DS);
    let y = new Float64Array(line.length); line.forEach((p, i) => { p.x = X + tx * p.u + rx * p.v; p.z = Z + tz * p.u + rz * p.v; y[i] = baseHeight(w, p.x, p.z); }); y = box(y, 40);
    // (down at 3 % as far as the ramps reach, so none of them has to climb more than the bridge is high)
    const ramps = Math.ceil((c.vEnd + 60) / DS);
    for (const d of [1, -1]) for (let j = 0, i = m; i >= 0 && i < y.length; i += d, j++) y[i] = j <= lev ? y0 + DECK_H : j <= ramps ? Math.max(y0 + 1, y[i - d] - 0.03 * DS) : cl(y[i], y[i - d] - 0.045 * DS, y[i - d] + 0.045 * DS);
    y = box(y, 24, 2);
    const cross = add('cross', line.map((p, i) => { const q = Math.abs(i - m) * DS, hw = XHW - LANE * sm((q - c.vEnd - 40) / 90); return { x: p.x, z: p.z, y: y[i], w: hw * 2, bank: 0, crown: 0.018, pl: -(hw - 2.4), pr: hw - 2.4, deck: q <= half ? 1 : 0, ms: c.s }; }), { ic: c.exit, two: 1 });
    const cx = roads.length - 1; decks.push({ road: cx, x: X, z: Z, dx: rx, dz: rz, half: Math.floor(half / DS) * DS, hw: XHW, ic: c.exit });
    const ramp = (kind, S, a, b, side) => { const rows = S.P.map((p, i) => { const u = p * side, v = S.Q[i] * side; return { x: X + tx * u + rx * v, z: Z + tz * u + rz * v, y: 0, w: RW, bank: 0, crown: 0, pl: RPL, pr: RPR, deck: 0, ms: cl(c.s + u, 0, L) }; }); const R = add(kind, rows, { ic: c.exit, side, from: a, to: b }); profile(R, roads[a], roads[b]); };
    for (const side of [1, -1]) {
      if (c.dia[side]) {   // one road down from the interstate to the crossroad, over it on the level behind a stop line, and back
        const X0 = DIA.level + DIA.part, X1 = X0 + EXIT.lane, X2 = X1 + EXIT.taper, Y1 = X0 + ENTRY.lane, Y2 = Y1 + ENTRY.taper, C = cross, j = Math.round((C.n - 1) / 2 + side * DIA.D / DS), yc = C.y[j], gc = (C.y[j + side * 4] - C.y[j - side * 4]) / (8 * DS), up = DIA.level - 30 + DIA.part * 0.8;
        const at = s => { const u = (s - c.s) * side, t = smr((X0 - Math.abs(u)) / DIA.part), k = u < 0 ? cl((u + X2) / EXIT.taper, 0, 1) : cl((Y2 - u) / ENTRY.taper, 0, 1);
          return { a: mix(OUT - 0.2, DIA.D - RW / 2, t), b: mix(MED + MAINW + LANE * k, DIA.D + RW / 2, t), l: mix(OUT, DIA.D - ROFF - 2.3, t), r: mix(OUT + LANE * k, DIA.D - ROFF + 2.3, t), u, k: smr((30 + up - Math.abs(u)) / up) }; };
        const fin = q => { const e = at(q.ms), t = e.k; q.y = mix(q.y, yc - 0.018 * Math.min(XHW, Math.abs(e.u)), t); q.bank = mix(q.bank, gc, t); };
        const R = along('cd', side > 0 ? c.s - X2 : c.s - Y2, side > 0 ? c.s + Y2 : c.s + X2, side, at, { ic: c.exit, dia: 1, cross: cx }, fin), cd = roads.length - 1;
        let m = 1e9; for (let i = 0; i < R.n; i++) { const d = Math.hypot(R.x[i] - C.x[j], R.z[i] - C.z[j]); if (d < m) { m = d; R.mid = i; } } R.stop = R.mid - Math.ceil((XHW + 1.5) / DS);
        for (const [S, a, b] of [[turnR, cd, cx], [reverse(turnR), cx, cd]]) ramp('turn', S, a, b, side); continue; }
      const cd = roads.findIndex(q => q.kind === 'cd' && q.ic === c.exit && q.side === side);
      const put = (kind, S, a, b) => ramp(kind, S, a, b, side);
      put('loop', c.loop, cd, cx); put('loop', reverse(c.loop), cx, cd); put('outer', c.outer, cd, cx); put('outer', reverse(c.outer), cx, cd);
    }
  }
  return pack(w, roads, { ics: ics.map(({ s, exit, half, R, vEnd, kind, dia }) => ({ s, exit, half, R, vEnd, kind, dia })), decks, rivers: tracks, rests, xovers, axis: { x: ax, z: az, h: ah, y: ay, k } });
}
// plane of a raw road at a place, carried on past its edge; also how far outside its pavement the place is
const PL = { y: 0, e: 0, d: 0, i: 0 };
function plane(R, x, z, hint) {
  let best = 1e18, n = 0; const a = hint >= 0 ? Math.max(0, hint - 40) : 0, b = hint >= 0 ? Math.min(R.n - 1, hint + 40) : R.n - 1;
  for (let i = a; i <= b; i++) { const d = (R.x[i] - x) ** 2 + (R.z[i] - z) ** 2; if (d < best) { best = d; n = i; } }
  const h = R.h[n], dx = x - R.x[n], dz = z - R.z[n], l = dx * Math.cos(h) + dz * Math.sin(h), d = -dx * Math.sin(h) + dz * Math.cos(h), j = l >= 0 ? Math.min(R.n - 1, n + 1) : Math.max(0, n - 1), t = Math.min(1, Math.abs(l) / DS), f = q => mix(q[n], q[j], t);
  PL.y = f(R.y) + f(R.bank) * d - f(R.crown) * Math.abs(d); PL.d = d; PL.e = Math.abs(d) - f(R.w) / 2; PL.i = n; return PL;
}
// Height and bank of a ramp: its parent's plane while the pavements touch, a cubic with matching grades in between
function profile(R, P0, P1) {
  const n = R.n, side = (P, i, h) => { const c = plane(P, R.x[i], R.z[i], h), y = c.y, e = c.e - RW / 2, id = c.i, s = Math.sin(R.h[i]), q = Math.cos(R.h[i]); const a = plane(P, R.x[i] - s * 2, R.z[i] + q * 2, id).y, b = plane(P, R.x[i] + s * 2, R.z[i] - q * 2, id).y; return { y, e, id, bank: (a - b) / 4 }; };
  let a = 0, h = -1; const lo = [], hi = []; for (; a < n; a++) { const p = side(P0, a, h); h = p.id; lo.push(p); if (p.e > 0.4 && a > 2) break; }
  let b = n - 1; h = -1; for (; b > a; b--) { const p = side(P1, b, h); h = p.id; hi[b] = p; if (p.e > 0.4 && b < n - 3) break; }
  for (let i = 0; i <= a; i++) { R.y[i] = lo[i].y; R.bank[i] = lo[i].bank; } for (let i = b; i < n; i++) { R.y[i] = hi[i].y; R.bank[i] = hi[i].bank; }
  const S = (b - a) * DS, g0 = (lo[a].y - lo[a - 2].y) / (2 * DS), g1 = (hi[b + 2].y - hi[b].y) / (2 * DS), ks = box(R.k, 8, 2);
  for (let i = a + 1; i < b; i++) {
    const t = (i - a) / (b - a), t2 = t * t, t3 = t2 * t; R.y[i] = (2 * t3 - 3 * t2 + 1) * lo[a].y + (t3 - 2 * t2 + t) * S * g0 + (3 * t2 - 2 * t3) * hi[b].y + (t3 - t2) * S * g1;
    const e = cl(ks[i] * 12, -0.06, 0.06), own = -0.02 * (1 - Math.min(1, Math.abs(e) / 0.02)) - e, u = sm((i - a) * DS / 40), v = sm((b - i) * DS / 40); R.bank[i] = mix(hi[b].bank, mix(lo[a].bank, own, u), v);
  }
  R.free = [a, b];
}
function pack(w, roads, net) {
  let T = 0; for (const R of roads) { R.a = T; T += R.n; R.b = T - 1; }
  const f = (key, C = Float32Array) => { const o = new C(T); for (const R of roads) o.set(R[key], R.a); return o; }, N = roads[0].n;
  const road = { N, T, L: (N - 1) * DS, x: f('x'), z: f('z'), y: f('y'), heading: f('h'), curv: f('k'), width: f('w'), bank: f('bank'), crown: f('crown'), pl: f('pl'), pr: f('pr'), ms: f('ms'), deck: f('deck', Uint8Array), surf: new Uint8Array(T).fill(1), id: new Uint8Array(T), len: new Float64Array(T), net };
  for (let i = 0; i < N; i++) road.ms[i] = i * DS;
  roads.forEach((R, j) => road.id.fill(j, R.a, R.b + 1)); for (let i = 0; i < T - 1; i++) road.len[i] = Math.hypot(road.x[i + 1] - road.x[i], road.z[i + 1] - road.z[i]);
  net.roads = roads.map(R => ({ kind: R.kind, a: R.a, b: R.b, side: R.side || 0, ic: R.ic || 0, from: R.from ?? -1, to: R.to ?? -1, two: R.two || 0, free: R.free || null, dia: R.dia || 0, rest: R.rest || 0, cross: R.cross ?? -1, mid: R.mid ? R.a + R.mid : -1, stop: R.stop ? R.a + R.stop : -1 }));
  // the stage alone: what the maps and the co-driver look at
  let b = [1e9, 1e9, -1e9, -1e9]; for (let n = 0; n < N; n++) b = [Math.min(b[0], road.x[n]), Math.min(b[1], road.z[n]), Math.max(b[2], road.x[n]), Math.max(b[3], road.z[n])]; road.bounds = b;
  const grid = net.grid = new Map(); for (let i = 0; i < T; i++) { const q = key(Math.floor(road.x[i] / 32), Math.floor(road.z[i] / 32)); let l = grid.get(q); if (!l) grid.set(q, l = []); l.push(i); }
  // the ground of each rest area's building: its middle, behind the parking; y as the pavement's edge
  net.pads = net.roads.filter(R => R.rest).map(R => { const i = R.mid, h = road.heading[i], e = road.width[i] / 2, d = e + 15; return { road: net.roads.indexOf(R), x: road.x[i] - Math.sin(h) * d, z: road.z[i] + Math.cos(h) * d, h, y: road.y[i] + road.bank[i] * e + 0.05 }; });
  riverGrid(net); net.cells = new Map(); net.hits = []; net.n = 0; net.lx = NaN; net.lz = NaN;
  for (const d of net.decks) { const R = net.roads[d.road], m = (R.a + R.b) / 2; d.i0 = R.b; d.i1 = R.a; for (let i = R.a; i <= R.b; i++) if (road.deck[i] && Math.hypot(road.x[i] - d.x, road.z[i] - d.z) < d.half + 3) { d.i0 = Math.min(d.i0, i); d.i1 = Math.max(d.i1, i); } }
  return road;
}
const key = (a, b) => ((a + 32768) << 16) ^ (b + 32768);
// ---- queries ---------------------------------------------------------------------------------------------------------
// Runs of segments that can hold the nearest point of each road, for the places of one 16 m cell: [road, first, last, ..]
const C = 16, HD = C * Math.SQRT1_2;
function cell(road, cx, cz) {
  const net = road.net, q = key(cx, cz); let o = net.cells.get(q); if (o) return o;
  const x = (cx + 0.5) * C, z = (cz + 0.5) * C, R = REACH + HD + DS, r = Math.ceil(R / 32), gx = Math.floor(x / 32), gz = Math.floor(z / 32), by = new Map();
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const l = net.grid.get(key(gx + a, gz + b)); if (l) for (const i of l) { const d = Math.hypot(road.x[i] - x, road.z[i] - z); if (d < R) { let p = by.get(road.id[i]); if (!p) by.set(road.id[i], p = []); p.push(i, d); } } }
  o = [];
  for (const [id, p] of [...by].sort((a, b) => a[0] - b[0])) for (const deck of [0, 1]) {   // a bridge is asked for apart from the ground
    let m = 1e9, a = 1e9, b = -1; const on = i => (road.deck[i] ? 1 : 0) === deck || (deck === 0 && (!road.deck[i - 1] && i > net.roads[id].a || !road.deck[i + 1] && i < net.roads[id].b));
    for (let j = 0; j < p.length; j += 2) if (on(p[j])) m = Math.min(m, p[j + 1]); if (m > R) continue;
    const runs = []; const ok = []; for (let j = 0; j < p.length; j += 2) if (on(p[j]) && p[j + 1] <= m + 2 * HD + 2 * DS) ok.push(p[j]); ok.sort((u, v) => u - v);
    for (const i of ok) { const l = runs[runs.length - 1]; if (l && l[1] >= i - 2) l[1] = i; else runs.push([i, i]); }
    for (const [u, v] of runs) { a = Math.max(net.roads[id].a, u - 1); b = Math.min(net.roads[id].b - 1, v); if (!deck) { while (a < b && road.deck[a] && road.deck[a + 1]) a++; while (b > a && road.deck[b] && road.deck[b + 1]) b--; if (road.deck[a] && road.deck[a + 1]) continue; } o.push(id, a, b, deck); }
  }
  if (net.cells.size > 60000) net.cells.clear(); net.cells.set(q, o); return o;
}
// All roads near a place into net.hits: { id, i, t, d, hw, e (m outside the pavement, < 0 on it), dist, deck }; returns their number
function hits(road, x, z) {
  const net = road.net; if (net.lx === x && net.lz === z) return net.n; net.lx = x; net.lz = z;
  const l = cell(road, Math.floor(x / C), Math.floor(z / C)), X = road.x, Z = road.z, H = net.hits; let n = 0;
  for (let j = 0; j < l.length; j += 4) {
    const id = l[j], a = l[j + 1], b = l[j + 2]; let best = 1e18, bi = -1, bt = 0;
    for (let i = a; i <= b; i++) { const ux = X[i + 1] - X[i], uz = Z[i + 1] - Z[i], px = x - X[i], pz = z - Z[i]; let t = (px * ux + pz * uz) / (ux * ux + uz * uz); t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - ux * t, qz = pz - uz * t, d = qx * qx + qz * qz; if (d < best) { best = d; bi = i; bt = t; } }
    if (bi < 0 || best > REACH * REACH) continue;
    const ux = (X[bi + 1] - X[bi]) / road.len[bi], uz = (Z[bi + 1] - Z[bi]) / road.len[bi], qx = x - X[bi] - ux * road.len[bi] * bt, qz = z - Z[bi] - uz * road.len[bi] * bt;
    const d = qz * ux - qx * uz, hw = (road.width[bi] + (road.width[bi + 1] - road.width[bi]) * bt) / 2, end = l[j + 3] ? false : bt === 0 ? bi === net.roads[id].a || road.deck[bi] > 0 : bt === 1 && (bi + 1 === net.roads[id].b || road.deck[bi + 1] > 0), over = end ? Math.abs(qx * ux + qz * uz) : 0;
    const out = Math.abs(d) - hw, h = H[n] || (H[n] = {}); n++;
    h.id = id; h.i = bi; h.t = bt; h.hw = hw; h.deck = l[j + 3]; h.dist = Math.sqrt(best); h.e = over > 0.01 ? Math.hypot(over, Math.max(0, out)) : out; h.end = over > 0.01; h.d = d; h.sg = d < 0 ? -1 : 1;
  }
  return net.n = n;
}
export { hits as netHits };
const lerp = (a, i, t) => a[i] + (a[i + 1] - a[i]) * t;
export const netDeckY = (road, i, t, d) => { const hw = lerp(road.width, i, t) / 2; d = cl(d, -hw, hw); return lerp(road.y, i, t) + lerp(road.bank, i, t) * d - lerp(road.crown, i, t) * Math.abs(d); };
const surfY = (road, h) => netDeckY(road, h.i, h.t, h.d);
// The pavement under a place, else the nearest one (at ground level); null: none near
function pick(road, n) { const H = road.net.hits; let b = null; for (let j = 0; j < n; j++) { const h = H[j]; if (h.deck) continue; if (h.e <= 0) return h; if (!b || h.e < b.e) b = h; } return b; }
export function netRoadAt(road, x, z, info) {
  const h = pick(road, hits(road, x, z)); if (!h) { info.onRoad = false; info.dist = info.d = 1e9; info.i = -1; return 0; }
  info.i = h.i; info.t = h.t; info.s = road.ms[h.i]; info.hw = h.hw; info.d = h.e > 0 ? h.sg * (h.hw + h.e) : h.d; info.dist = Math.abs(info.d); info.onRoad = h.e <= 0.9; info.surf = 1; info.id = h.id; info.end = h.end; return 1;
}
// ---- rivers: { x, z, y (water), hw (half its width), n } every STEP m downstream
const STEP = 10, BANK = 110;
function riverTrack(w, q, X, Z, H, ax, az, NA, ics) {
  const near = (x, z) => { let m = 1e9; for (let i = 0; i < NA; i += 16) m = Math.min(m, (ax[i] - x) ** 2 + (az[i] - z) ** 2); return Math.sqrt(m); };
  const arm = (h0, other = []) => { const P = []; let x = X, z = Z, h = h0; for (let j = 1; j <= 120; j++) {   // straight under the bridges, then wherever the land is lowest, bending no tighter than ~90 m
      if (j > 7) { let b = 0, m = 1e18; for (const t of [0, -0.05, 0.05, -0.11, 0.11]) { let v = Math.abs(t) * 12; for (const f of [40, 90, 160]) { const px = x + Math.cos(h + t * f / STEP * 0.5) * f, pz = z + Math.sin(h + t * f / STEP * 0.5) * f, d = near(px, pz); v += baseHeight(w, px, pz) * 0.5; if (d < 170) v += (170 - d) * 0.6; for (const Q of [other, P]) for (let i = 0; i < Q.length - (Q === P ? 28 : 0); i += 4) { const e = Math.hypot(px - Q[i].x, pz - Q[i].z); if (e < 260) v += (260 - e) * 0.5; } for (const c of ics) { const e = Math.hypot(px - ax[c.s / DS], pz - az[c.s / DS]); if (e < 560) v += (560 - e) * 0.6; } } if (v < m) { m = v; b = t; } } h += b; }
      x += Math.cos(h) * STEP; z += Math.sin(h) * STEP; P.push({ x, z, g: baseHeight(w, x, z) }); } return P; };
  const a = arm(H + Math.PI / 2 + q.skew), b = arm(H - Math.PI / 2 + q.skew, a), sum = p => p.slice(20, 60).reduce((t, o) => t + o.g, 0), [dn, up] = sum(a) < sum(b) ? [a, b] : [b, a];   // it runs to the lower side
  let y = q.y; for (const o of dn) o.y = y = Math.max(y - 0.35, Math.min(y - 0.01, o.g - 1.2)); y = q.y; for (const o of up) o.y = y = Math.min(y + 0.35, Math.max(y + 0.01, Math.min(o.g - 1.2, y + 0.35)));
  const L = [...up.reverse(), { x: X, z: Z, y: q.y, g: 0 }, ...dn], n = L.length, wob = i => 1 + 0.16 * Math.sin(i * 0.31 + q.hw * 9) + 0.1 * Math.sin(i * 0.83 + q.hw * 5);
  let cost = 0; for (const o of L) if (o.g) cost += Math.max(0, o.y - o.g) ** 2 * 3 + Math.max(0, o.g - o.y - 6) ** 2;
  for (let i = 0; i < n; i += 4) for (let j = i + 32; j < n; j += 4) { const e = Math.hypot(L[i].x - L[j].x, L[i].z - L[j].z); if (e < 250) cost += (250 - e) * 60; }   // no loop back beside itself
  return { cost, x: L.map(o => o.x), z: L.map(o => o.z), y: L.map(o => o.y), hw: L.map((o, i) => q.hw * wob(i) * sm(Math.min(i, n - 1 - i) / 8)) };
}
function riverGrid(net) {
  const G = net.wet = new Map(); (net.rivers || []).forEach((R, id) => { for (let i = 0; i < R.x.length - 1; i++) { const r = Math.ceil(BANK / 64), gx = Math.floor(R.x[i] / 64), gz = Math.floor(R.z[i] / 64); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const q = key(gx + a, gz + b); let l = G.get(q); if (!l) G.set(q, l = []); l.push(id, i); } } });
}
const RV = { e: 1e9, y: 0, k: 0 };
// The nearest river: e = m outside its water's edge (< 0 in it), y = the water, k = 1 .. 0 towards its ends; null: none near
export function riverAt(road, x, z) {
  const l = road.net.wet.get(key(Math.floor(x / 64), Math.floor(z / 64))); if (!l) return null; let m = BANK, f = 0;
  for (let j = 0; j < l.length; j += 2) { const R = road.net.rivers[l[j]], i = l[j + 1], ux = R.x[i + 1] - R.x[i], uz = R.z[i + 1] - R.z[i], t = cl(((x - R.x[i]) * ux + (z - R.z[i]) * uz) / (ux * ux + uz * uz), 0, 1), hw = mix(R.hw[i], R.hw[i + 1], t), e = Math.hypot(x - R.x[i] - ux * t, z - R.z[i] - uz * t) - hw; if (e < m) { m = e; f = 1; RV.e = e; RV.y = mix(R.y[i], R.y[i + 1], t); RV.hw = hw; RV.k = sm(Math.min(i + t, R.x.length - 1 - i - t) / 24); } }
  return f ? RV : null;
}
// how far a place is from what no plant grows on beside the roads: a river, a building's ground (m; < 0 in it)
export function netBare(road, x, z) {
  let e = 1e9; if (road.net.wet.size) { const R = riverAt(road, x, z); if (R) e = R.e < 0.3 ? -9 : R.e + 6; }
  for (const P of road.net.pads) { const dx = x - P.x, dz = z - P.z; if (dx * dx + dz * dz < 900) { const C = Math.cos(P.h), S = Math.sin(P.h), o = Math.max(Math.abs(dx * C + dz * S) - 10, Math.abs(dz * C - dx * S) - 6); e = Math.min(e, o < 0 ? -9 : o + 1.5); } }
  return e;
}
// the natural ground with its rivers: a bed 1.8 m deep, a low bank, then a valley side no steeper than about 1:2
function land(w, road, x, z) {
  const g = baseHeight(w, x, z); if (!road.net.wet.size) return g; const R = riverAt(road, x, z); if (!R) return g;
  const e = R.e, top = R.y + (e < 0 ? -1.8 * sm(-e / 5) - 0.12 : e < 3 ? e * 0.28 - 0.12 : 0.72 + (e - 3) * 0.16 + Math.max(0, e - 9) ** 1.35 * 0.14), low = e > 0 ? R.y - 0.12 + 0.62 * sm(e / 2.2) - Math.max(0, e - 10) * 0.35 : top;
  const s = 1.2, q = cl(0.5 + (top - g) / (2 * s), 0, 1), y = top + (g - top) * q - s * q * (1 - q);   // the lower of the two, run together
  return mix(g, Math.max(y, low), R.k * (1 - sm((e - BANK + 30) / 30)));
}
// Ground: pavement, else its shoulder and slopes run together. Between two roads the height goes evenly from one to the other,
// towards the open land it meets the natural ground over a bank about three times as wide as it is high.
export function netHeight(w, road, x, z, info) {
  const n = hits(road, x, z), H = road.net.hits; if (info) netRoadAt(road, x, z, info);
  if (!n) return land(w, road, x, z);
  const p = pick(road, n); if (!p) return land(w, road, x, z); if (p.e <= 0) return surfY(road, p);
  const nat = land(w, road, x, z); let sw = 0, sh = 0, W = 0;
  for (let j = 0; j < n; j++) {
    const h = H[j]; if (h.deck) continue; const e = h.e, y = surfY(road, h) - 0.05 * Math.min(1, e / 0.9) - 0.13 * cl(e - 0.9, 0, 4.5);
    const bank = Math.min(REACH - 24, 9 + Math.abs(nat - y) * 3.2), k = 1 - sm((e - 5) / bank); if (k <= 0) continue;
    const q = k * Math.pow(e + 0.02, -1.5); sw += q; sh += q * y; if (k > W) W = k;
  }
  if (sw <= 0) return nat; let y = nat + (sh / sw - nat) * W;
  for (const P of road.net.pads) { const dx = x - P.x, dz = z - P.z; if (dx * dx + dz * dz > 1600) continue; const C = Math.cos(P.h), S = Math.sin(P.h), o = Math.max(Math.abs(dx * C + dz * S) - 19, Math.abs(dz * C - dx * S) - 10, 0); y = mix(y, P.y, (1 - sm(o / 9)) * sm(p.e / 3)); }
  const R = road.net.wet.size ? riverAt(road, x, z) : null; if (!R) return y;
  return Math.min(y, Math.max(nat, R.y + (R.e < 0 ? -1.8 * sm(-R.e / 5) - 0.12 : R.e < 3 ? R.e * 0.28 - 0.12 : 0.72 + (R.e - 3) * 0.55)));   // a road's bank ends at the water
}
// Bridge deck at a place: its height, else NaN
export function deckAt(road, x, z) {
  for (const d of road.net.decks) { const px = x - d.x, pz = z - d.z, v = px * d.dx + pz * d.dz; if (v < -d.half || v > d.half) continue; const u = px * d.dz - pz * d.dx; if (u < -d.hw - 0.5 || u > d.hw + 0.5) continue;
    const f = d.i0 + (v + d.half) / (2 * d.half) * (d.i1 - d.i0), i = Math.min(d.i1 - 1, Math.floor(f)); return netDeckY(road, i, f - i, -u); }
  return NaN;
}
// Nearest road for the car: like road.js nearest. y: the car's height, which decides between a bridge and what is under it.
export function netNearest(road, x, z, out, reach = 40, y = NaN) {
  const n = hits(road, x, z), H = road.net.hits; let b = null;
  if (y === y) { const dy = deckAt(road, x, z); if (dy === dy && y > dy - 2) for (let j = 0; j < n; j++) if (H[j].deck && H[j].e <= 0.5) { b = H[j]; break; } }
  if (!b) b = pick(road, n);
  if (!b || b.dist > reach) { out.i = -1; out.dist = 1e9; return out; }
  const X = road.x, Z = road.z, i = b.i, t = b.t; out.i = i; out.t = t; out.s = mix(road.ms[i], road.ms[i + 1], t); out.cx = mix(X[i], X[i + 1], t); out.cz = mix(Z[i], Z[i + 1], t); out.d = b.d; out.dist = b.dist; out.id = b.id; return out;
}
