// Ground height = natural land with the road cut in: road deck (crown + bank), shoulder,
// drainage ditch, then cut / fill banks whose width grows with the height difference
// (about 1:1.6 slopes). Switchback legs close to each other are both honoured.
import { baseHeight } from './terrainbase.js';
import { nearest, otherLeg, at } from './road.js';
import { noise2 } from './noise.js';

const sm = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const qa = {}, qb = {};
// Road deck height at lateral offset d for query q.
export function deckY(road, q, d) {
  const y = at(road.y, q.i, q.t), b = at(road.bank, q.i, q.t), hw = at(road.width, q.i, q.t) * 0.5;
  const ad = Math.min(Math.abs(d), hw);
  return y + b * Math.max(-hw, Math.min(hw, d)) - 0.022 * ad - 0.012 * ad * ad / hw;   // crown
}
// Natural height of the place asked for, worked out the first time it is needed: on the deck, the shoulder and in the ditch it is not.
let nat = NaN;
const natural = (w, x, z) => nat === nat ? nat : (nat = baseHeight(w, x, z));
// Carved height for one road query. Returns [height, weight of the road's influence 0..1].
function carve(w, road, q, x, z, out) {
  const hw = at(road.width, q.i, q.t) * 0.5, ad = Math.abs(q.d); out[1] = 1;
  if (ad <= hw) { out[0] = deckY(road, q, q.d); return; }
  const yEdge = deckY(road, q, Math.sign(q.d) * hw), sh = hw + 0.9;
  if (ad < sh) { out[0] = yEdge - 0.06 * (ad - hw) / 0.9; return; }          // shoulder, falls a little
  const ditchIn = sh + 0.4, ditchW = 1.8 + 0.8 * (noise2(w.seed + 91, q.s / 40, 0) + 0.5), outer = ditchIn + ditchW;
  if (ad < outer) { const t = (ad - ditchIn) / ditchW; out[0] = yEdge - 0.06 - (t > 0 ? (0.45 + 0.25 * noise2(w.seed + 93, q.s / 25, 1)) * Math.sin(Math.PI * Math.min(1, t)) : 0); return; }
  const hRoad = yEdge - 0.06, hNat = natural(w, x, z), dh = hNat - yEdge;
  // bank width: steeper in rock (cuts), gentler in fill (embankments)
  const bankW = Math.min(55, 3 + Math.abs(dh) * (dh > 0 ? 1.2 : 1.8));
  const t = (ad - outer) / bankW;
  if (t <= 0) { out[0] = hRoad; return; }
  const k = sm(t);
  out[0] = hRoad + (hNat - hRoad) * k; out[1] = 1 - k;
}
const ca = [0, 0], cb = [0, 0];
// Legs of the road within reach: 0; 1 (qa: the nearest); 2 (qb: a second one, a switchback further than 120 m along the stage).
// The same place is often asked for twice in a row (is it off the road? then how high is it): qa and qb still stand then.
let lr = null, lx = NaN, lz = NaN, ln = 0;
function legs(road, x, z) {
  if (x === lx && z === lz && road === lr) return ln;
  lr = road; lx = x; lz = z; nearest(road, x, z, qa, 64, -1, 64); if (qa.i < 0 || qa.dist > 64) return ln = 0;
  const i = otherLeg(road, x, z, qa.s); if (i < 0) return ln = 1;
  nearest(road, x, z, qb, 64, i); return ln = Math.abs(qb.s - qa.s) >= 100 ? 2 : 1;
}
// Road data of the leg nearest to a place, into `info`; returns legs(). All that most plants ask about a place, at a
// fraction of the price of its height.
export function roadAt(road, x, z, info) {
  const n = legs(road, x, z); if (!n) { info.onRoad = false; info.dist = 1e9; info.d = 1e9; return 0; }
  const q = n > 1 && Math.abs(qb.d) < Math.abs(qa.d) ? qb : qa;
  info.i = q.i; info.t = q.t; info.s = q.s; info.d = q.d; info.dist = q.dist;
  info.hw = at(road.width, q.i, q.t) * 0.5; info.onRoad = Math.abs(q.d) <= info.hw + 0.9; info.surf = road.surf[q.i]; return n;
}
// Full height query. `info` (optional) receives road data for the nearest leg.
export function height(w, road, x, z, info) {
  const n = info ? roadAt(road, x, z, info) : legs(road, x, z); if (!n) return baseHeight(w, x, z);
  nat = NaN; carve(w, road, qa, x, z, ca); if (n < 2 || ca[1] >= 1) return ca[0];
  carve(w, road, qb, x, z, cb); if (cb[1] >= 1) return cb[0];
  const wa = ca[1], wb = cb[1]; return wb > 0 ? (ca[0] * wa + cb[0] * wb + natural(w, x, z) * 1e-3) / (wa + wb + 1e-3) : ca[0];
}
// Surface normal by central differences (e = step in m).
export function normalAt(w, road, x, z, e, out) {
  const hx = height(w, road, x + e, z) - height(w, road, x - e, z), hz = height(w, road, x, z + e) - height(w, road, x, z - e);
  const nx = -hx, ny = 2 * e, nz = -hz, l = Math.hypot(nx, ny, nz); out[0] = nx / l; out[1] = ny / l; out[2] = nz / l; return out;
}
