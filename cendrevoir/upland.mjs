// Cendrevoir: the hillside beyond the wine road you can walk up (pure data, like outland.mjs): the castle lane in switchbacks
// through the vines, the steep forest path that cuts them, the road up to the wine village Haut-Val, and the ground of both.
// - UPLANES are pushed into outland.mjs's LANES (named, drawn on the map, kept clear of trees and vines);
// - carveUp(x, z, y): the lanes cut level into the slope, the village's street and house plots, on both sides of the rim where
//   outland.mjs's land meets the far grid;
// - buildUp(): inside REGION 1 (the castle's hill) and 2 (the village) the far grid's quads are drawn finer, their outer edges
//   kept on the far grid's straight lines so there are no cracks; the same triangles are the collider.
import { farRadii } from './build.mjs';                                       // (its FAR_NA is NA below: the modules import each other)
import * as P0 from './plan.mjs';
import { LANES, RING, facetY, groundOf, laneAt, hsh, outH, rimR } from './outland.mjs';

import { inRegion, ss, mix, CX, CZ, STREET, COURT, UPLANES, REGION, inPoly, regionAt, HOUSES, SQUARE, DUG } from './upplan.mjs';
import { PYRE } from './feastplan.mjs';
export { STREET, COURT, UPLANES, addUpLanes, REGION, inPoly, regionAt, HOUSES, SQUARE } from './upplan.mjs';

const PADS = [
  [SQUARE.x0, SQUARE.z0, SQUARE.x1, SQUARE.z1, STREET.y], ...HOUSES.map(h => [h.x - h.w / 2 - 1.6, Math.min(h.zf, h.zf + (h.north ? -h.d : h.d)) - 1.2, h.x + h.w / 2 + 1.6, Math.max(h.zf, h.zf + (h.north ? -h.d : h.d)) + 1.2, STREET.y]),
  [CX(-31), CZ(-21), CX(47), CZ(31), COURT.y],
];
const CARVE = UPLANES.filter(L => !L.flat).flatMap(L => L.legs.map(p => {
  let s = 0; const S = p.map((q, i) => (i ? s += Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0));
  return { L, p, S, soft: L.kind === 3 ? 3.0 : 6.5, bb: [Math.min(...p.map(q => q[0])) - 9, Math.min(...p.map(q => q[1])) - 9, Math.max(...p.map(q => q[0])) + 9, Math.max(...p.map(q => q[1])) + 9], y: null };
}));
let level = false;                                                            // while a lane's own levels are being worked out
const raw = (x, z) => { level = true; const r = Math.hypot(x, z), y = r < rimR() ? outH(x, z) : baseUp(x, z); level = false; return y; };
// the lanes' levels: the slope under the middle, evened out, then no steeper than a cart (or your legs) can climb; the path
// takes the lane's level where it crosses it; the ends meet what they join
const GMAX = { 2: 0.215, 3: 0.5, 5: 0.02 };
const nearY = (L, x, z, m) => { let bd = m, y = null; for (const c of CARVE) if (c.L === L) for (let i = 0; i + 1 < c.p.length; i++) { const [ax, az] = c.p[i], [bx, bz] = c.p[i + 1], ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))), d = Math.hypot(x - ax - ex * t, z - az - ez * t); if (d < bd) { bd = d; y = mix(c.y[i], c.y[i + 1], t); } } return y; };
function laneYs(c) {
  const L = c.L; if (L.id === 'haut-val') { c.y = c.p.map(() => STREET.y); return; }
  const cs = CARVE.filter(q => q.L === L), P = [], S = []; let s = 0; for (const q of cs) q.p.forEach((v, i) => { if (P.length && !i) return; if (P.length) s += Math.hypot(v[0] - P[P.length - 1][0], v[1] - P[P.length - 1][1]); P.push(v); S.push(s); });
  const n = P.length, h = P.map(q => raw(...q)), y = h.map((v, i) => { let a = 0, w = 0; for (let j = 0; j < n; j++) { const k = Math.max(0, 1 - Math.abs(S[j] - S[i]) / 9); a += h[j] * k; w += k; } return a / w; }), pin = new Set([0, n - 1]); y[0] = h[0]; y[n - 1] = L.id === 'montee' ? STREET.y : L.id === 'chateau' ? COURT.y : h[n - 1];
  if (L.id === 'sentier') { const ch = UPLANES[0]; if (!CARVE[0].y) laneYs(CARVE[0]); P.forEach((q, i) => { const v = nearY(ch, q[0], q[1], ch.hw + 1.6); if (v !== null) { y[i] = v; pin.add(i); } }); }
  const g = GMAX[L.kind]; for (let it = 0; it < 4000; it++) { let m = 0; for (let i = 0; i + 1 < n; i++) { const l = S[i + 1] - S[i], d = y[i + 1] - y[i], o = Math.abs(d) - g * l; if (o > 0.002) { m = Math.max(m, o); const a = pin.has(i) ? 0 : 1, b = pin.has(i + 1) ? 0 : 1; if (a + b) { const e = Math.sign(d) * o / (a + b); y[i] += e * a; y[i + 1] -= e * b; } } } if (m < 0.004) break; }
  let k = 0; for (const q of cs) { q.y = q.p.map((_, i) => y[k + i]); k += q.p.length - 1; }
}
export function carveUp(x, z, y) {
  if (level || z > -286) return y;
  let W = 0, Y = 0, keep = 1;
  for (const c of CARVE) {
    const b = c.bb; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue; if (!c.y) laneYs(c);
    let bd = 1e9, by = 0; for (let i = 0; i + 1 < c.p.length; i++) { const p = c.p[i], q = c.p[i + 1], ax = p[0], az = p[1], ex = q[0] - ax, ez = q[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))), u = x - ax - ex * t, v = z - az - ez * t, d = Math.sqrt(u * u + v * v); if (d < bd) { bd = d; by = mix(c.y[i], c.y[i + 1], t); } }
    const w = 1 - ss((bd - c.L.hw - (c.L.kind === 3 ? 0.8 : 0.5)) / c.soft); if (w <= 0) continue; const k = w * w * (c.L.kind === 3 ? 6 : 1); W += k; Y += by * k; keep *= 1 - w;
  }
  if (W > 0) y = mix(y, Y / W, 1 - keep);
  for (const [x0, z0, x1, z1, py] of PADS) { if (x < x0 - 5.6 || x > x1 + 5.6 || z < z0 - 5.6 || z > z1 + 5.6) continue; const e = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); if (e < 5.5) y = mix(y, py, 1 - ss((e - 1.2) / 4.3)); }
  return y;
}

// ---------------------------------------------------------------- the far grid's cells inside the regions
const NA = 180, A0 = 2 * Math.PI / NA; let RR = null, _cells = null;
const at = (j, k) => { const a = A0 * k, r = RR[j]; return [r * Math.cos(a), r * Math.sin(a)]; };
function cells() {                                                            // Map 'j,k' -> region
  if (_cells) return _cells; RR = farRadii(); _cells = new Map();
  for (let j = RING; j + 1 < RR.length && RR[j] < 800; j++) for (let k = 0; k < NA; k++) { let R = 0; for (const s of [0, 0.25, 0.5, 0.75, 1]) for (const t of [0, 0.5, 1]) R ||= regionAt(...at(j + 0, k + t).map((v, i) => mix(v, at(j + 1, k + t)[i], s))); if (R) _cells.set(j + ',' + k, R); }
  return _cells;
}
export const upCell = (j, k) => cells().get(j + ',' + ((k % NA) + NA) % NA) ?? 0;
const inC = (j, k) => upCell(j, k) > 0;
// how far inside the regions (0 on the edge to an ordinary far quad, 1 from 14 m in)
function edgeK(x, z) {
  cells(); const r = Math.hypot(x, z); let j = RING; while (j + 2 < RR.length && RR[j + 1] <= r) j++; if (r < RR[RING]) return 0;
  let a = Math.atan2(z, x); if (a < 0) a += 2 * Math.PI; const f = a / A0, k = Math.floor(f), t = f - k, dr = RR[j + 1] - RR[j], s = (r - RR[j]) / dr; if (!inC(j, k)) return 0; let m = 99;
  const e = [s * dr, (1 - s) * dr, t * A0 * r, (1 - t) * A0 * r];
  if (j === RING || !inC(j - 1, k)) m = Math.min(m, e[0]);   // (at the rim it meets outland.mjs's land on the same straight lines)
  if (!inC(j + 1, k)) m = Math.min(m, e[1]); if (!inC(j, k - 1)) m = Math.min(m, e[2]); if (!inC(j, k + 1)) m = Math.min(m, e[3]);
  for (const [dj, dk, p, q] of [[-1, -1, 0, 2], [-1, 1, 0, 3], [1, -1, 1, 2], [1, 1, 1, 3]]) if (!inC(j + dj, k + dk)) m = Math.min(m, Math.hypot(e[p], e[q]));
  return ss(m / 14);
}
const baseUp = (x, z) => { const k = edgeK(x, z), f = k < 1 ? facetY(x, z) : 0; return k >= 1 ? P0.valleyY(x, z) : mix(f, P0.valleyY(x, z), k); };
export const upH = (x, z) => carveUp(x, z, baseUp(x, z));

let _up = null;
export function buildUp() {
  if (_up) return _up; const C = cells(), pos = [], nor = [], idx = [], part = { 1: [], 2: [] };
  const normal = (x, z) => { const e = 1.0, hx = upH(x + e, z) - upH(x - e, z), hz = upH(x, z + e) - upH(x, z - e), l = Math.hypot(hx, 2 * e, hz); return [-hx / l, 2 * e / l, -hz / l]; };
  const laney = (j, k) => { const [x, z] = at(j + 0.5 | 0, k), q = at(j + 1, k + 1), cx = (x + q[0]) / 2, cz = (z + q[1]) / 2, R = Math.hypot(q[0] - x, q[1] - z) / 2; return CARVE.some(c => c.p.some(p => Math.hypot(p[0] - cx, p[1] - cz) < R + 9)) || Math.hypot(cx - COURT.x - 8, cz - COURT.z) < 66 || (upCell(j, k) === 2 && cz > -432 && cx < -500); };
  const F = new Map(); for (const key of C.keys()) F.set(key, laney(...key.split(',').map(Number)));
  const fineAt = (j, k) => F.get(j + ',' + ((k % NA) + NA) % NA);
  for (const [key, R] of C) {
    const [j, k] = key.split(',').map(Number), dr = RR[j + 1] - RR[j], half = Math.max(2, Math.round(dr / 5.2)), fine = F.get(key), NR = fine ? half * 2 : half, NK = fine ? 10 : 5, id = [];
    const P = (s, t) => { const r = RR[j] + dr * s, a = A0 * (k + t); return [r * Math.cos(a), r * Math.sin(a)]; };
    for (let a = 0; a <= NR; a++) for (let b = 0; b <= NK; b++) {
      const s = a / NR, t = b / NK, [x, z] = P(s, t); let y = upH(x, z);
      // a fine cell's edge against a coarse one: its odd points on the line between the coarse cell's
      const lerp2 = (p, q) => (upH(...p) + upH(...q)) / 2;
      if (fine && b % 2 && ((a === 0 && fineAt(j - 1, k) === false) || (a === NR && fineAt(j + 1, k) === false))) y = lerp2(P(s, t - 1 / NK), P(s, t + 1 / NK));
      if (fine && a % 2 && ((b === 0 && fineAt(j, k - 1) === false) || (b === NK && fineAt(j, k + 1) === false))) y = lerp2(P(s - 1 / NR, t), P(s + 1 / NR, t));
      // the outermost edge: the straight line the far quad beyond it draws
      const out = (a === 0 && j > RING && !inC(j - 1, k)) || (a === NR && !inC(j + 1, k)) || (b === 0 && !inC(j, k - 1)) || (b === NK && !inC(j, k + 1));
      if (out) { const c = (p, q, u) => mix(P0.valleyY(...p), P0.valleyY(...q), u); y = a === 0 && !inC(j - 1, k) ? c(P(0, 0), P(0, 1), t) : a === NR && !inC(j + 1, k) ? c(P(1, 0), P(1, 1), t) : b === 0 ? c(P(0, 0), P(1, 0), s) : c(P(0, 1), P(1, 1), s); }
      id.push(pos.length / 3); pos.push(x, y, z); nor.push(...normal(x, z));
    }
    const l = part[R], v = (a, b) => id[a * (NK + 1) + b];
    for (let a = 0; a < NR; a++) for (let b = 0; b < NK; b++) { const p = v(a, b), q = v(a, b + 1), r = v(a + 1, b + 1), s = v(a + 1, b); if ((a + b) & 1) l.push(p, q, r, p, r, s); else l.push(p, q, s, q, r, s); }
  }
  for (const l of [part[1], part[2]]) { for (let t = 0; t < l.length; t += 3) { const [a, b, c] = [l[t] * 3, l[t + 1] * 3, l[t + 2] * 3]; if ((pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) < 0) { const q = l[t + 1]; l[t + 1] = l[t + 2]; l[t + 2] = q; } idx.push(l[t], l[t + 1], l[t + 2]); } }
  const groundY = groundOf(pos.slice(), idx.slice(), -690, -720, 900, 440);
  // the hole over the press house's cellar: every triangle it touches keeps only what lies outside (groundY stays the whole ground)
  { const cut = [], [x0, z0, x1, z1] = DUG, pl = [[0, 1, x0], [0, -1, -x1], [2, 1, z0], [2, -1, -z1]], put = q => { for (let i = 1; i + 1 < q.length; i++) for (const p of [q[0], q[i], q[i + 1]]) { cut.push(pos.length / 3); pos.push(p[0], p[1], p[2]); nor.push(0, 1, 0); } }; let w = 0;
    for (let t = 0; t < idx.length; t += 3) { let q = [0, 1, 2].map(i => pos.slice(idx[t + i] * 3, idx[t + i] * 3 + 3)); if (pl.some(([a, s, d]) => q.every(p => p[a] * s <= d))) { idx[w++] = idx[t]; idx[w++] = idx[t + 1]; idx[w++] = idx[t + 2]; continue; }
      for (const [a, s, d] of pl) { const inn = [], out = []; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length], e = p[a] * s - d, f = r[a] * s - d; (e > 0 ? inn : out).push(p); if (e * f < 0) { const k = e / (e - f), m = p.map((v, j) => v + (r[j] - v) * k); inn.push(m); out.push(m); } } if (out.length > 2) put(out); q = inn; if (q.length < 3) break; } }
    const n1 = part[1].length; idx.length = w; idx.push(...cut); part[2] = idx.slice(n1); }
  return _up = { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx), part, groundY, tris: idx.length / 3 };
}
const near = (x, z) => z < -285 && z > -720 && x > -690 && x < 210;
export const upGroundY = (x, z) => (near(x, z) && Math.hypot(x, z) > rimR() - 1 ? buildUp().groundY(x, z) : null);

// ---------------------------------------------------------------- what grows there: 6 vines, 11 woodland floor, 0 meadow
export function upKind(x, z) {
  const R = regionAt(x, z);
  if (R === 2 || (!R && x < -240)) return x < -500 && z < -376 && z > -436 ? 0 : 6;
  if (Math.hypot(x - CX(8), z - CZ(4)) < 47) return 0;                         // round the castle: rough grass
  const wood = -486 + 9 * Math.sin(x * 0.07) - 26 * ss((x - 120) / 50);         // the wood begins on the steep upper slope
  return z < wood ? 11 : 6;
}
export function upWhere(x, z, y) {
  if (inRegion(1, x, z)) {
    const cx = x - COURT.x, cz = z - COURT.z;
    if (z < -582 && cx > -31 && cx < 49 && cz > -21 && cz < 45.5 && y > 168) {
      if (cx > -11 && cx < -1 && cz > -9 && cz < 1) return y > COURT.y + 27 ? 'Top of the keep, Château du Haut-Val' : 'The keep, Château du Haut-Val';
      if (cx > 6 && cx < 27 && cz > -14 && cz < -2) return 'The great hall, Château du Haut-Val';
      if (cx > 12 && cx < 27 && cz > 25.5 && cz < 32.5) return 'The castle chapel';
      return (cz < 14 ? 'Inner' : 'Outer') + ' ward, Château du Haut-Val';
    }
    const q = laneAt(x, z); if (q && q.e < 1.2) return q.L.name; return upKind(x, z) === 11 ? "The castle wood" : upKind(x, z) === 0 ? 'Under the castle walls' : 'The castle vineyard';
  }
  if (inRegion(2, x, z)) { if (x < -500) return x > SQUARE.x0 && x < SQUARE.x1 && z < -403.5 ? 'Place de la Fontaine, Haut-Val' : 'Rue des Vignerons, Haut-Val'; return 'Montée de Haut-Val'; }
  return null;
}
// ---------------------------------------------------------------- the edges of the walk: posts and wire along both regions, solid
export function upEdges() {                                                   // runs [x0, z0, x1, z1] with the entrances left open
  const o = []; for (const [R, open] of [[1, [0]], [2, [0, 18]]]) { const P = REGION[R]; P.forEach((a, i) => { if (!open.includes(i)) { const b = P[(i + 1) % P.length]; o.push([...a, ...b, R]); } }); } return o;
}

// how far outside both regions (0 inside), and what is planted on the hill: vine bays, trees, for outside.mjs's shapes
const segD = (x, z, a, b) => { const ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez))); const u = x - a[0] - ex * t, v = z - a[1] - ez * t; return Math.sqrt(u * u + v * v); };
export function upDist(x, z, only = 0) { let m = 1e9; for (const R of only ? [only] : [1, 2]) { if (inRegion(R, x, z)) return 0; const P = REGION[R]; for (let i = 0; i < P.length; i++) m = Math.min(m, segD(x, z, P[i], P[(i + 1) % P.length])); } return m; }
export const BAND = 24;                                                        // planted this far past the fences, so the hill does not end at the wire
export const upBand = (x, z) => z < -297 && z > -720 && ((x > -45 && x < 215 && upDist(x, z, 1) < BAND) ? 1 : (x > -690 && x < -262 && upDist(x, z, 2) < BAND) ? 2 : 0);
// round the castle's back the real wood reaches further out: from the keep you look down into it
export const upWood = (x, z) => z < -430 && upDist(x, z, 1) < 66;
export const ONWARD = [[STREET.x0, STREET.z], [-690, -402], [-730, -392], [-790, -352], [-840, -318], [-868, -301]];   // on from Haut-Val, down to the valley road
export function plantUp(G, NLIM, VROW) {
  const vines = { 1: [], 2: [] }, trees = { 1: [], 2: [] }, cols = [];
  const kindOut = (x, z, R) => (R === 1 ? (Math.hypot(x - CX(8), z - CZ(4)) < 47 ? 0 : z < -486 + 9 * Math.sin(x * 0.07) - 26 * ss((x - 120) / 50) ? 11 : 6) : x < -497 && z < -374 && z > -440 ? 0 : 6);
  for (const [R, x0, x1, z0, z1] of [[1, -42, 212, -512, -302], [2, -688, -262, -462, -300]]) for (let r = Math.ceil(x0 / VROW), x; (x = r * VROW) < x1; r++) for (let z = z1 - 2.5; z > z0; z -= 5) {
    if (upBand(x, z) !== R || z > NLIM(Math.max(-339, Math.min(339, x))) - 3.4 || kindOut(x, z, R) !== 6 || kindOut(x, z - 3, R) !== 6) continue;
    if (R === 1 && segD(x, z, [PYRE.x, PYRE.z], [-6.5, -406]) < 6.6) continue;                       // the shoulder by the lane's bend is left in grass: the bonfire's place (feastplan.mjs)
    let ok = true; for (const d of [-2.5, 0, 2.5]) { const q = laneAt(x, z + d, L => L.up); if (q && q.e < (q.L.kind === 3 ? 0.9 : 1.9)) { ok = false; break; } } if (!ok || hsh(x * 1.7, z) < 0.012) continue;
    const ya = G(x, z - 2.5), yb = G(x, z + 2.5); if (Math.abs(yb - ya) > 4.4) continue;
    vines[R].push({ x, z, y: (ya + yb) / 2, sl: (yb - ya) / 5, v: hsh(x * 3.1, z), row: r, last: false }); if (regionAt(x, z)) cols.push({ t: 'box', c: [x, (ya + yb) / 2 + 0.95, z], h: [0.13, 1.7, 2.5], yaw: 0, tag: 'vine row', thin: true });
  }
  // past the village's west barrier the road goes on down between vineyards: the slope you look along from the end of the street
  for (let r = Math.ceil(-786 / VROW), x; (x = r * VROW) < -668; r++) for (let z = -328; z > -474; z -= 5) {
    if (upBand(x, z) || hsh(Math.floor(x / 38), Math.floor(z / 45)) < 0.2 || Math.abs((z + 1000) % 45) < 5 || hsh(x * 1.7, z) < 0.012 || ONWARD.some((a, i) => i && segD(x, z, ONWARD[i - 1], a) < 5.4)) continue;
    const ya = G(x, z - 2.5), yb = G(x, z + 2.5); if (Math.abs(yb - ya) < 3.6) vines[2].push({ x, z, y: (ya + yb) / 2, sl: (yb - ya) / 5, v: hsh(x * 3.1, z), row: r, last: false });
  }
  const tree = (R, kind, x, z, s) => { const y = G(x, z);
    if (R === 1 && z > -592 && x > 2 && x < 104 && Math.hypot(x - CX(8), z - CZ(4)) > 40 && Math.atan2(y + s * 14.5 - 10.6, -119 - z) > 0.329) return;   // the commune keeps the brow cut back, so the walls show from the Belvedere
    trees[R].push({ kind, x, z, y, s, yaw: hsh(x, z) * 6.283, c: hsh(z * 1.7, x), v: hsh(x * 0.7, z * 1.3) < 0.5 ? 0 : 1 }); if (regionAt(x, z)) cols.push({ t: 'box', c: [x, y + 1.4, z], h: [0.24, 1.6, 0.24], yaw: 0, tag: 'tree', thin: true }); };
  for (let i = -16; i < 44; i++) for (let j = -120; j < -73; j++) { const x = (i + 0.5 + (hsh(i, j) - 0.5) * 0.75) * 6.4, z = (j + 0.5 + (hsh(j, i) - 0.5) * 0.75) * 6.4; const inB = upBand(x, z) === 1; if (!inB && (!upWood(x, z) || hsh(i * 5, j * 3) < 0.3)) continue; if (kindOut(x, z, 1) !== 11 || kindOut(x, z + 4, 1) === 6 && hsh(i, 3) < 0.5) continue; const q = laneAt(x, z, L => L.up); if (q && q.e < 1.5) continue; if (x > CX(-36) && x < CX(56) && z > CZ(-28) && z < CZ(62) && Math.abs(x - 90) < 40) continue; tree(1, hsh(i * 3, j) < 0.6 ? 'oak' : 'ash', x, z, 0.75 + 0.6 * hsh(j, i + 7)); }
  tree(1, 'oak', CX(-21), CZ(-5), 0.8); tree(1, 'ash', CX(20), CZ(36.5), 0.72); tree(1, 'ash', CX(19), CZ(-8.6), 0.7);                        // trees that have grown up inside the ruin
  for (const [k, x, z, s] of [['oak', -600, -384.5, 1.0], ['ash', -648, -382, 0.95], ['ash', -503, -412, 0.9], ['oak', -640, -428, 1.1], ['ash', -533, -428, 0.95], ['ash', -590, -428, 0.85], ['oak', -556, -424, 0.85], ['ash', -676, -409, 0.8], ['oak', -702, -392.5, 0.75], ['ash', -727, -401, 0.9], ['ash', -752, -371, 0.7], ['oak', -775, -371, 0.95]]) if (!HOUSES.some(h => Math.abs(x - h.x) < h.w / 2 + 2.5 && Math.abs(z - h.cz) < h.d / 2 + 2.5)) tree(2, k, x, z, s);
  return { vines, trees, cols };
}
