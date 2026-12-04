// Ground height = natural land with the road cut in: road deck (crown + bank), shoulder,
// drainage ditch, then cut / fill banks whose width grows with the height difference
// (about 1:1.6 slopes). Switchback legs close to each other are both honoured.
import { baseHeight } from './terrainbase.js';
import { nearest, at, DS } from './road.js';
import { noise2 } from './noise.js';

const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const qa = {}, qb = {};
// Road deck height at lateral offset d for query q.
export function deckY(road, q, d) {
  const y = at(road.y, q.i, q.t), b = at(road.bank, q.i, q.t), hw = at(road.width, q.i, q.t) * 0.5;
  const ad = Math.min(Math.abs(d), hw);
  return y + b * Math.max(-hw, Math.min(hw, d)) - 0.022 * ad - 0.012 * ad * ad / hw;   // crown
}
// Carved height for one road query. Returns [height, weight of the road's influence 0..1].
function carve(w, road, q, x, z, hNat, out) {
  const hw = at(road.width, q.i, q.t) * 0.5, ad = Math.abs(q.d);
  const yEdge = deckY(road, q, Math.sign(q.d) * hw);
  if (ad <= hw) { out[0] = deckY(road, q, q.d); out[1] = 1; return; }
  const sh = hw + 0.9, ditchIn = sh + 0.4, ditchW = 1.8 + 0.8 * (noise2(w.seed + 91, q.s / 40, 0) + 0.5);
  const ditchD = 0.45 + 0.25 * noise2(w.seed + 93, q.s / 25, 1);
  let hRoad;
  if (ad < sh) hRoad = yEdge - 0.06 * (ad - hw) / 0.9;                       // shoulder, falls a little
  else if (ad < ditchIn + ditchW) { const t = (ad - ditchIn) / ditchW; hRoad = yEdge - 0.06 - (t > 0 ? ditchD * Math.sin(Math.PI * Math.min(1, t)) : 0); }
  else hRoad = yEdge - 0.06;
  const outer = ditchIn + ditchW, dh = hNat - yEdge;
  // bank width: steeper in rock (cuts), gentler in fill (embankments)
  const bankW = Math.min(55, 3 + Math.abs(dh) * (dh > 0 ? 1.2 : 1.8));
  const t = (ad - outer) / bankW;
  if (t <= 0) { out[0] = hRoad; out[1] = 1; return; }
  const k = sm(t);
  out[0] = hRoad + (hNat - hRoad) * k; out[1] = 1 - k;
}
const ca = [0, 0], cb = [0, 0];
// Full height query. `info` (optional) receives road data for the nearest leg.
export function height(w, road, x, z, info) {
  const hNat = baseHeight(w, x, z);
  nearest(road, x, z, qa, 64);
  if (qa.i < 0 || qa.dist > 64) { if (info) { info.onRoad = false; info.dist = 1e9; info.d = 1e9; } return hNat; }
  carve(w, road, qa, x, z, hNat, ca);
  let h = ca[0];
  // a second leg (switchback) further than 120 m along the stage but within reach
  const second = findOther(road, x, z, qa.s);
  if (second) {
    carve(w, road, qb, x, z, hNat, cb);
    if (cb[1] >= 1 && ca[1] < 1) h = cb[0];
    else if (ca[1] < 1 && cb[1] > 0) { const wa = ca[1], wb = cb[1]; h = (ca[0] * wa + cb[0] * wb + hNat * 1e-3) / (wa + wb + 1e-3); }
  }
  if (info) {
    const q = second && Math.abs(qb.d) < Math.abs(qa.d) ? qb : qa;
    info.i = q.i; info.t = q.t; info.s = q.s; info.d = q.d; info.dist = q.dist;
    info.hw = at(road.width, q.i, q.t) * 0.5; info.onRoad = Math.abs(q.d) <= info.hw + 0.9; info.surf = road.surf[q.i]; info.hNat = hNat;
  }
  return h;
}
function findOther(road, x, z, sA) {
  const r = 2, CELL = 32, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  let best = 4096, bi = -1;
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    const l = road.grid.get(road.gk(cx + a, cz + b)); if (!l) continue;
    for (const n of l) { if (Math.abs(n * DS - sA) < 120) continue; const dd = (road.x[n] - x) ** 2 + (road.z[n] - z) ** 2; if (dd < best) { best = dd; bi = n; } }
  }
  if (bi < 0) return false;
  nearest(road, x, z, qb, 64, bi); return Math.abs(qb.s - sA) >= 100;
}
// Surface normal by central differences (e = step in m).
export function normalAt(w, road, x, z, e, out) {
  const hx = height(w, road, x + e, z) - height(w, road, x - e, z), hz = height(w, road, x, z + e) - height(w, road, x, z - e);
  const nx = -hx, ny = 2 * e, nz = -hz, l = Math.hypot(nx, ny, nz); out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; return out;
}
