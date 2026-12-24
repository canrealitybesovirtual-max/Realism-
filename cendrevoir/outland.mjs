// Cendrevoir: the land outside the walls you can walk on (pure data: Node tests and the game build the same thing).
// - outH(x, z): the lie of the land: level at the foot of the walls, rolling into the valley (plan.mjs valleyY), the canal's
//   banks falling to a towpath beside the water, a brook along the south edge, meeting the far grid's facets at its rim;
// - lanes, fields, hedges, fences and the limits of the walk (LANES, FIELDS, HEDGES, FENCES, LIMIT);
// - buildLand(P): the ground as triangles (a grid whose lines crowd together where it matters, so it has no cracks, and the
//   three made roads as strips with a crown and ditches lying over a trench in it); the same triangles are the collider and
//   groundY(x, z), so what you see is what you stand on;
// - the way out: the arches of the two land gates, the postern to the allotments, the passages beside the canal.
import { farRadii, FAR_NA } from './build.mjs';
import * as P0 from './plan.mjs';
import { addUpLanes, regionAt } from './upplan.mjs';
import * as MO from './moulinplan.mjs';
import * as FE from './fermeplan.mjs';
import { carveUp, upGroundY, upKind, upWhere } from './upland.mjs';

export const EDGE = { x: 119.4, zn: -123.4, zs: 99.4 };                       // the town wall's outer faces
export const RING = 5;                                                        // the far grid starts at this ring of farRadii(); inside it the land is ours
export const rimR = () => farRadii()[RING];
export const LIMIT = { x0: -300, x1: 300, zs: 291 };                          // (north: the wall along the wine road, NLIM)
const ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)), mix = (a, b, t) => a + (b - a) * t;
export const hsh = (a, b = 0) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
export const inTownBox = (x, z, m = 0) => Math.abs(x) < EDGE.x + m && z > EDGE.zn - m && z < EDGE.zs + m;

// ---------------------------------------------------------------- the ways out
export const GATE = { w: 2.3, ys: 3.3, half: 2.62, top: 6.0, zIn: 90, zOut: 99.6, xs: [-78, 78] };           // arch half width, springing; the passage behind it
export const POSTERN = { x: 69.4, w: 1.1, h: 2.05 };                          // through the north wall at the end of the churchyard walk
export const TOWGATE = { z0: 5.55, z1: 7.35, h: 2.3 };                        // through the water gates' towers beside the canal (both banks, both ends)
export const towY = x => (x < 0 ? -3.2 : -4.7 * ss((x - 123) / 52));           // the towpath: level with the wharf in the west; east of the lock it goes down to the lower pool

// ---------------------------------------------------------------- the brook along the south edge
export const brookZ = x => 303 + 3.2 * Math.sin(x * 0.021) + 1.6 * Math.sin(x * 0.057 + 1);
export const brookY = x => 1.7 - x * 0.0035 + (x < MO.WEIR.x ? MO.WEIR.rise * Math.max(0, 1 - (MO.WEIR.x - x) / 95) : 0);                                   // its water: falls gently east

export function facetY(x, z) {                                                       // the far grid as drawn (its facets), for the rim
  const radii = farRadii(), r = Math.hypot(x, z), Y = P0.valleyY; let j = 0; while (j + 2 < radii.length && radii[j + 1] <= r) j++;
  let a = Math.atan2(z, x); if (a < 0) a += 2 * Math.PI; const f = a / (2 * Math.PI / FAR_NA), k = Math.floor(f), t = f - k, s = Math.max(0, Math.min(1, (r - radii[j]) / (radii[j + 1] - radii[j])));
  const pt = (jj, kk) => { const b = 2 * Math.PI * kk / FAR_NA; return Y(radii[jj] * Math.cos(b), radii[jj] * Math.sin(b)); };
  return mix(mix(pt(j, k), pt(j, k + 1), t), mix(pt(j + 1, k), pt(j + 1, k + 1), t), s);
}
let _lev = false;
export function outH(x, z) {
  const dx = Math.max(Math.abs(x) - EDGE.x, 0), dz = Math.max(EDGE.zn - z, z - EDGE.zs, 0), d = Math.hypot(dx, dz), r = Math.hypot(x, z), R1 = rimR(), az = Math.abs(z);
  let y = P0.valleyY(x, z) * ss((d - 8) / 140);
  if (r > R1 - 26) y = mix(y, facetY(x, z), ss((r - R1 + 26) / 20));
  if (z > 150 && x > 120 && x < 182) y = FE.levelF(x, z, y);                     // the farm's yard is level
  if (z < -270 && !_lev) { const zr = NLIM(x) + 7.6, d = Math.abs(z - zr); if (d < 11 && Math.abs(x) < 344) { const k = (1 - ss((d - 3.6) / 7)) * (1 - ss((r - R1 + 8) / 8)); if (k > 0) { _lev = true; const ym = outH(x, zr); _lev = false; y = mix(y, ym, k); } } }   // the wine road is cut level into the hillside: it does not tip toward the valley
  if (z < -286 && !_lev) return carveUp(x, z, y);                                       // the castle lane and the road up to Haut-Val, cut into the slope
  if (z > 230 && r < R1 - 6) {                                                 // the brook's little valley and its bed
    const b = Math.abs(z - brookZ(x)), k = 1 - ss((r - R1 + 40) / 30), lev = brookY(x) + 1.15;
    y = mix(y, mix(lev, y, ss((b - 7) / 48)), k); y -= 1.75 * (1 - ss((b - 1.2) / 3.4)) * k;
  }
  if (az < 40) { const L = towY(x), run = 3.5 + 2.3 * Math.abs(L); if (az <= 8.7) y = L; else if (az < 8.7 + run) y = mix(L, y, ss((az - 8.7) / run)); }   // the canal's banks
  return y;
}

// ---------------------------------------------------------------- lanes: [pts, half width, kind]; kind 1 road (gravel, ditches), 2 cart track (two ruts, grass between), 3 footpath, 4 towpath
const rnd2 = p => { for (let n = 0; n < 3; n++) { const o = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]]; o.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]); } o.push(p[p.length - 1]); p = o; } return p; };   // corners rounded (Chaikin)
export const LANES = [
  { id: 'route-colmar', name: 'Route de Colmar', kind: 1, hw: 2.3, pts: rnd2([[-78, 99.4], [-78, 140], [-80, 220], [-96, 296], [-120, 420], [-124, 440]]) },
  { id: 'route-odile', name: 'Route de Sainte-Odile', kind: 1, hw: 2.3, pts: rnd2([[78, 99.4], [78, 140], [82, 230], [112, 296], [160, 400], [180, 440]]) },
  { id: 'route-vins', name: 'Route des Vins', kind: 1, hw: 2.3, pts: rnd2([[-340, -295.8], [-200, -290], [120, -292], [340, -300.7]]) },
  { id: 'tour-nord', name: 'Chemin de ronde extérieur', kind: 2, hw: 1.25, pts: rnd2([[-136, -21], [-136, -133], [-129, -140], [129, -140], [136, -133], [136, -21]]) },
  { id: 'tour-sud', name: 'Chemin de ronde extérieur', kind: 2, hw: 1.25, pts: rnd2([[-136, 21], [-136, 109], [-129, 116], [129, 116], [136, 109], [136, 21]]) },
  { id: 'descente-no', name: 'Chemin de halage', kind: 3, hw: 0.7, pts: rnd2([[-136, -22], [-137, -15], [-142, -7]]) },
  { id: 'descente-so', name: 'Chemin de halage', kind: 3, hw: 0.7, pts: rnd2([[-136, 22], [-137, 15], [-142, 7]]) },
  { id: 'descente-ne', name: 'Chemin de halage', kind: 3, hw: 0.7, pts: rnd2([[136, -22], [137, -14], [141, -7]]) },
  { id: 'descente-se', name: 'Chemin de halage', kind: 3, hw: 0.7, pts: rnd2([[136, 22], [137, 14], [141, 7]]) },
  { id: 'halage-on', name: 'Chemin de halage', kind: 4, hw: 1.05, pts: [[-440, -6.9], [-119.4, -6.9]] }, { id: 'halage-os', name: 'Chemin de halage', kind: 4, hw: 1.05, pts: [[-440, 6.9], [-119.4, 6.9]] },
  { id: 'halage-en', name: 'Chemin de halage', kind: 4, hw: 1.05, pts: [[119.4, -6.9], [440, -6.9]] }, { id: 'halage-es', name: 'Chemin de halage', kind: 4, hw: 1.05, pts: [[119.4, 6.9], [440, 6.9]] },
  { id: 'poterne', name: 'Sentier de la Poterne', kind: 3, hw: 0.75, pts: rnd2([[69.4, -123.4], [69.4, -141], [80, -155], [98, -210], [112, -262], [117, -290]]) },
  { id: 'jardins', name: 'Jardins familiaux', kind: 3, hw: 0.9, pts: [[72, -161.5], [-62, -161.5]] },
  { id: 'jardins-l', name: 'Jardins familiaux', kind: 3, hw: 0.9, pts: rnd2([[69.6, -141], [70, -150], [73, -161.5], [66, -161.5]]) },
  { id: 'chateau', name: 'Chemin du Château', kind: 2, hw: 1.5, pts: rnd2([[120, -292], [150, -330], [70, -370], [150, -410], [100, -432.5]]) },
  { id: 'verger', name: 'Sentier du Verger', kind: 3, hw: 0.6, pts: rnd2([[-79, 170], [-110, 172], [-140, 170], [-172, 172], [-206, 186]]) },
  { id: 'bief', name: 'Sentier du Bief', kind: 3, hw: 0.5, pts: Array.from({ length: 67 }, (_, k) => 24 + k * 4).map(z => [MO.leatX(z) + 2.3, z]) },   // on the leat's dyke, up to the weir (moulinplan.mjs)
  { id: 'moulin', name: 'Chemin du Moulin', kind: 3, hw: 0.95, pts: rnd2([[-136, 27.5], [-139, 25.4], [-142.4, 24.4]]) }, { id: 'moulin-cour', name: 'Moulin du Val', kind: 3, hw: 1.5, pts: rnd2([[-149.2, 24.4], [-151.6, 24.2], [-153.6, 22.6], [-153.6, 20.9]]) },
  { id: 'ferme', name: 'Chemin du Breuil', kind: 2, hw: 1.35, pts: rnd2(FE.LANE) },
  { id: 'prairie', name: 'Sentier de la Prairie', kind: 3, hw: 0.6, pts: rnd2([[-137, -120], [-139, -170], [-146, -198], [-143, -250], [-138, -290]]) },
];
addUpLanes(LANES);                                                            // the ways up the hill (upland.mjs)
for (const L of LANES) if (!L.up) { let s = 0; L.len = L.pts.map((p, i) => (i ? s += Math.hypot(p[0] - L.pts[i - 1][0], p[1] - L.pts[i - 1][1]) : 0)); L.bb = [Math.min(...L.pts.map(p => p[0])) - 9, Math.min(...L.pts.map(p => p[1])) - 9, Math.max(...L.pts.map(p => p[0])) + 9, Math.max(...L.pts.map(p => p[1])) + 9]; }
// nearest lane (by distance from its edge) within 9 m: { L, d (from the middle), e (from the edge), s (along it) }
export function laneAt(x, z, pick = null) {
  let best = null;
  for (const L of LANES) { if ((pick && !pick(L)) || x < L.bb[0] || x > L.bb[2] || z < L.bb[1] || z > L.bb[3]) continue;
    for (let i = 0; i + 1 < L.pts.length; i++) { const [ax, az] = L.pts[i], [bx, bz] = L.pts[i + 1], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)), qx = x - ax - ex * t, qz = z - az - ez * t; if (best && Math.max(Math.abs(qx), Math.abs(qz)) - L.hw > best.e) continue; const d = Math.hypot(qx, qz);
      if (!best || d - L.hw < best.e) best = { L, d, e: d - L.hw, s: L.len[i] + Math.sqrt(l2) * t }; } }
  return best;
}
export const NLIM = x => { const r = LANES[2].pts; let i = 0; while (i + 2 < r.length && r[i + 1][0] < x) i++; const t = (x - r[i][0]) / (r[i + 1][0] - r[i][0]); return mix(r[i][1], r[i + 1][1], t) - 7.6; };   // the terrace wall on the far side of the wine road

// ---------------------------------------------------------------- fields: [x0, z0, x1, z1, kind, rows along x (0) or z (1)]
export const KIND = { meadow: 0, mown: 1, plough: 2, stubble: 3, wheat: 4, cabbage: 5, vine: 6, plot: 7, verge: 8, bank: 9, orchard: 10, wood: 11 };
const K = KIND;
export const FIELDS = [
  [-298, 24, -160, 110, K.meadow, 0], [-296, 124, -151.6, 208, K.orchard, 0], [-298, 214, -152.4, 290, K.stubble, 0], [-134, 122, -86, 208, K.meadow, 1],
  [-70, 124, 2, 204, K.plough, 0], [8, 124, 72, 204, K.wheat, 1], [-72, 212, -4, 288, K.cabbage, 1], [2, 212, 74, 288, K.mown, 1],
  [142, 24, 298, 110, K.mown, 0], [248.4, 124, 298, 204, K.stubble, 1], [126, 212, 298, 288, K.meadow, 0], [86.6, 125, 122, 179.4, K.meadow, 1], [90, 187, 120, 206, K.mown, 1],
  [126, 126, 168.4, 160.2, K.meadow, 0], [170.4, 126, 246.2, 206, K.meadow, 0],                      // (the farm's: sheep, a hay strip, the horse, the cows)
  [-298, -108, -142, -26, K.meadow, 0], [-298, -196, -150, -116, K.mown, 0], [-292, -280, -152, -204, K.vine, 1],
  [-128, -204, -66, -148, K.mown, 1], [-132, -282, 92, -212, K.meadow, 0], [-62, -204, 66, -184, K.mown, 0], [130, -282, 292, -206, K.vine, 1], [112, -198, 298, -118, K.plough, 0], [142, -110, 298, -26, K.meadow, 0],
  [-139.4, 214, -104, 290, K.stubble, 0], [-160, 34, -151.6, 110, K.meadow, 0],                     // (either side of the leat)
];
export const VROW = 1.9;                                                       // vine rows this far apart, run down the slope (north-south)
// the allotment plots under the north wall: two rows of twelve either side of the garden path, each 9 x 11.4 m
export const PLOTS = (() => { const o = []; for (const s of [-1, 1]) for (let k = 0; k < 12; k++) { const x0 = -58 + k * 9.7; o.push({ x0, x1: x0 + 9, z0: s < 0 ? -173.4 : -160, z1: s < 0 ? -163 : -149.6, s, k }); } return o; })();
export function kindAt(x, z) {
  if (Math.abs(z) < 20) return K.bank;
  for (const f of FIELDS) if (x > f[0] && x < f[2] && z > f[1] && z < f[3]) return f[4];
  for (const q of PLOTS) if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) return K.plot;
  if (z < NLIM(x) - 1) return upKind(x, z);
  return K.verge;
}

// ---------------------------------------------------------------- hedges, fences (field side lines, with their gaps) and the edge of the walk
// [x0, z0, x1, z1, [gap centre, width], ...] gaps measured along the line from its start
export const HEDGES = [
  [-300, -285, -300, -21], [300, -290, 300, -21], [-300, 21, -300, 291], [300, 21, 300, 291],                    // the west and east limits
  [-139.6, 124, -139.6, 210, [46, 3.4]], [-296, 211, -151.4, 211, [60, 5]], [-139.6, 211, -106, 211], [-296, 117, -151.4, 117, [130, 4]],               // round the orchard, the stubble
  [5, 122, 5, 206], [-70, 208, 74, 208, [74, 5]], [124, 122, 124, 288, [57.6, 5], [84, 6]], [128, 208, 298, 208, [100, 5]],
  [139.5, -200, 139.5, -26, [86, 5]], [142, -114, 298, -114, [20, 4]], [-298, -112, -142, -112, [140, 5]], [-298, -200, -150, -200, [30, 5]],
  [-64, -208, 90, -208, [100, 6]], [-131, -207, -66, -207, [40, 5]],
];
export const FENCES = [                                                       // chestnut posts, three wires
  [-139.6, 33, -139.6, 109, [50, 3.4]], [-298, 23, -160, 23], [-160, 23, -160, 33], [-160, 33, -151.2, 33, [4.4, 3.2]], [141, -110, 141, -25, [40, 3.4]], [141, 24, 141, 110, [40, 3.4]],
  ...FE.FARMFENCES,
  [-72.5, 122, -75, 206, [20, 4]], [75.5, 122, 77, 206, [50, 4]], [-300, 291.2, -149.2, 291.2], [-142.6, 291.2, -101, 291.2], [-91, 291.2, 105.5, 291.2], [116, 291.2, 300, 291.2],   // (the last three: the brook side, the edge of the walk)
];
const lineParts = l => { const [x0, z0, x1, z1, ...g] = l, L = Math.hypot(x1 - x0, z1 - z0), cut = g.map(([c, w]) => [c - w / 2, c + w / 2]).sort((a, b) => a[0] - b[0]), o = []; let s = 0; for (const [a, b] of [...cut, [L, L]]) { if (a - s > 0.5) o.push([s, a]); s = b; } return o.map(([a, b]) => [mix(x0, x1, a / L), mix(z0, z1, a / L), mix(x0, x1, b / L), mix(z0, z1, b / L)]); };
export const hedgeRuns = () => HEDGES.flatMap(lineParts), fenceRuns = () => FENCES.flatMap(lineParts);
export const gapsOf = l => { const [x0, z0, x1, z1, ...g] = l, L = Math.hypot(x1 - x0, z1 - z0); return g.map(([c, w]) => ({ x: mix(x0, x1, c / L), z: mix(z0, z1, c / L), w, u: [(x1 - x0) / L, (z1 - z0) / L] })); };

// ---------------------------------------------------------------- the ground
const ditchFree = [];                                                         // where a ditch is piped under a crossing: every lane and field gap that meets a road
function ditchK(x, z) {
  if (!ditchFree.length) {
    for (const R of LANES.slice(0, 3)) for (const [a, b, r] of [[-78, 116, 5], [78, 116, 5], [-79, 170, 3.5], [80.6, 181.4, 4], [117, -290, 4], [-138, -290, 4], [120, -292, 6]]) ditchFree.push([a, b, r]);
    ditchFree.push([-78, 100, 9], [78, 100, 9], [-95.6, 294, 6], [111.6, 294, 6]);
  }
  let k = 1; for (const [a, b, r] of ditchFree) k = Math.min(k, ss((Math.hypot(x - a, z - b) - r) / 3.5)); return k;
}
const SEC = [[-8.4, -0.75, 0], [-6.7, 0.01, 0], [-5.9, 0.03, 0], [-4.75, -0.34, 1], [-4.35, -0.34, 1], [-3.3, 0.03, 0], [-2.3, 0.04, 0], [-1.1, 0.1, 0], [0, 0.12, 0]];   // offset from the middle, height over the land, ditch
export const SECTION = [...SEC, ...SEC.slice(0, -1).reverse().map(([o, h, d]) => [-o, h, d])];
function lines(lo, hi, fixed, bands, step) {
  const f = [...new Set([lo, hi, ...fixed, ...bands.flatMap(b => [b[0], b[1]])])].sort((a, b) => a - b), o = [];
  for (let i = 0; i + 1 < f.length; i++) { const a = f[i], b = f[i + 1], m = (a + b) / 2, s = Math.min(step, ...bands.filter(q => m > q[0] && m < q[1]).map(q => q[2])), n = Math.max(1, Math.round((b - a) / s)); for (let k = 0; k < n; k++) o.push(a + (b - a) * k / n); }
  o.push(hi); return o;
}
// the height you stand at: the highest triangle over (x, z), found by a 6 m hash
export function groundOf(pos, idx, ox, oz, w, h) {
  const C = 6, N = Math.ceil(w / C), H = new Map(); void h;
  for (let t = 0; t < idx.length; t += 3) { const v = [0, 1, 2].map(k => idx[t + k] * 3), x0 = Math.min(...v.map(k => pos[k])), x1 = Math.max(...v.map(k => pos[k])), z0 = Math.min(...v.map(k => pos[k + 2])), z1 = Math.max(...v.map(k => pos[k + 2]));
    for (let i = Math.floor((x0 - ox) / C); i <= Math.floor((x1 - ox) / C); i++) for (let j = Math.floor((z0 - oz) / C); j <= Math.floor((z1 - oz) / C); j++) { const k = j * N + i; let l = H.get(k); if (!l) H.set(k, l = []); l.push(t); } }
  return (x, z) => {
    const l = H.get(Math.floor((z - oz) / C) * N + Math.floor((x - ox) / C)); let best = null; if (!l) return null;
    for (const t of l) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, x0 = pos[a], z0 = pos[a + 2], bx = pos[b] - x0, bz = pos[b + 2] - z0, cx = pos[c] - x0, cz = pos[c + 2] - z0, det = bx * cz - cx * bz; if (Math.abs(det) < 1e-9) continue;
      const u = ((x - x0) * cz - cx * (z - z0)) / det, w = (bx * (z - z0) - (x - x0) * bz) / det; if (u < -1e-5 || w < -1e-5 || u + w > 1.00001) continue;
      const y = pos[a + 1] + u * (pos[b + 1] - pos[a + 1]) + w * (pos[c + 1] - pos[a + 1]); if (best === null || y > best) best = y; }
    return best;
  };
}
const FINER = [[-30, -440, 200, -304], [-341, -341, -262, -297], [122, 152, 182, 210]];                // boxes round the lanes that climb out of the wine road
let _land = null;
export function buildLand() {
  if (_land) return _land;
  const R1 = rimR(), E = EDGE, W = P0.CANAL.water, H = MO.HOUSE, Q = MO.RACE, Rm = Math.ceil(R1 / 10) * 10;
  const xs = lines(-Rm, Rm, [-E.x, E.x, H.x0, H.x1, Q.x0, Q.x1, FE.YARD[0], FE.YARD[2], ...FINER.flatMap(f => [f[0], f[2]])], [[-153, -139, 2.4], [-139, -132, 2], [-132, -64, 2.6], [64, 142, 2.6], [119.4, 178, 5]], 11);
  const zs = lines(-Rm, Rm, [...FINER.map(f => f[3]), FINER[2][1], FE.YARD[1], FE.YARD[3], E.zn, E.zs, -W, W, -8.7, 8.7, H.z0, H.z1, Q.z1], [[-304, -278, 2.4], [-178, -134, 6], [-30, -8.7, 2.1], [8.7, 30, 2.1], [111, 121, 2.5], [293, 313, 1.7]], 11);
  const nx = xs.length, nz = zs.length, Y = new Float32Array(nx * nz), pos = [], idx = [], nor = [], vi = new Int32Array(nx * nz).fill(-1);
  const roads = L => L.kind === 1;
  const gridY = (x, z) => { const r = Math.hypot(x, z); let y = outH(x, z); const q = laneAt(x, z, roads); if (q && q.d < 7) y -= 1.15 * (1 - ss((q.d - 4.1) / 2.3)); y -= MO.leatDip(x, z, y); if (r >= R1) y -= z < -290 && regionAt(x, z) ? 0.07 : 0.5; return y; };   // (where you walk on over the rim the two overlap without a ledge)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Y[j * nx + i] = gridY(xs[i], zs[j]);
  const normal = (x, z) => { const e = 1.2, hx = outH(x + e, z) - outH(x - e, z), hz = outH(x, z + e) - outH(x, z - e), l = Math.hypot(hx, 2 * e, hz); return [-hx / l, 2 * e / l, -hz / l]; };
  const vert = (i, j) => { const k = j * nx + i; if (vi[k] < 0) { vi[k] = pos.length / 3; pos.push(xs[i], Y[k], zs[j]); nor.push(...normal(xs[i], zs[j])); } return vi[k]; };
  // where a lane climbs the slope the grid's cells are cut into pieces of about 3 m; an edge against an uncut cell stays its straight line
  const isF = (i, j) => { if (i < 0 || j < 0 || i + 1 >= nx || j + 1 >= nz) return false; const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2; return FINER.some(f => cx > f[0] && cx < f[2] && cz > f[1] && cz < f[3]); };
  const finer = (i, j) => {
    const nu = Math.max(1, Math.round((xs[i + 1] - xs[i]) / 3.2)), nv = Math.max(1, Math.round((zs[j + 1] - zs[j]) / 3.2)), id = [], Yc = (a, b) => Y[(j + b) * nx + i + a];
    for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) { const s = u / nu, t = v / nv, x = mix(xs[i], xs[i + 1], s), z = mix(zs[j], zs[j + 1], t); let y = gridY(x, z);
      if (u === 0 && !isF(i - 1, j)) y = mix(Yc(0, 0), Yc(0, 1), t); else if (u === nu && !isF(i + 1, j)) y = mix(Yc(1, 0), Yc(1, 1), t); else if (v === 0 && !isF(i, j - 1)) y = mix(Yc(0, 0), Yc(1, 0), s); else if (v === nv && !isF(i, j + 1)) y = mix(Yc(0, 1), Yc(1, 1), s);
      id.push(pos.length / 3); pos.push(x, y, z); nor.push(...normal(x, z)); }
    for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) { const a = id[v * (nu + 1) + u], b = id[(v + 1) * (nu + 1) + u], c = id[(v + 1) * (nu + 1) + u + 1], d = id[v * (nu + 1) + u + 1]; if ((u + v) & 1) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d); }
  };
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    if (inTownBox(cx, cz) || Math.abs(cz) < W || MO.noLand(cx, cz)) continue;
    if (Math.min(...[[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, b]) => Math.hypot(xs[a], zs[b]))) > R1) continue;
    if (FINER.some(f => cx > f[0] && cx < f[2] && cz > f[1] && cz < f[3])) { finer(i, j); continue; }
    const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j + 1), d = vert(i + 1, j);
    if ((i + j) & 1) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
  }
  const gridTris = idx.length / 3;
  // the made roads: a strip along each, crown and ditches, its outer edges buried in the land
  for (const L of LANES.filter(roads)) {
    const p = []; { const n = Math.ceil(L.len[L.len.length - 1] / 4.5); let k = 0; for (let m = 0; m <= n; m++) { const s = L.len[L.len.length - 1] * m / n; while (k + 2 < L.pts.length && L.len[k + 1] < s) k++; const t = (s - L.len[k]) / (L.len[k + 1] - L.len[k]); p.push([mix(L.pts[k][0], L.pts[k + 1][0], t), mix(L.pts[k][1], L.pts[k + 1][1], t)]); } }
    let prev = null;
    for (let m = 0; m < p.length; m++) {
      const a = p[Math.max(0, m - 1)], b = p[Math.min(p.length - 1, m + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
      if (Math.hypot(...p[m]) > R1 + 6) { prev = null; continue; }
      const row = SECTION.map(([o, h, dk]) => { const x = p[m][0] - uz * o, z = p[m][1] + ux * o, end = z < EDGE.zs + 3 && z > 90 ? ss((z - EDGE.zs) / 3) : 1; const bz = p[m][1] - brookZ(p[m][0]), dk1 = Math.abs(bz) < 12 && p[m][1] > 200 ? 1 - ss((Math.abs(bz) - 5.5) / 6) : 0; if (dk1) h = Math.max(h, mix(h, Math.abs(o) < 3 ? h : 0, dk1));   // over the brook the Colmar road rides on its bridge; the Sainte-Odile road goes down through a ford
        return { x, z, y: mix(outH(x, z), brookY(p[m][0]) + (L.id === 'route-odile' ? Math.min(1.25, (Math.abs(bz) - 2.5) * 0.17) : 1.25), dk1) + (h < -0.7 ? h : (dk ? h * ditchK(x, z) + 0.03 * (1 - ditchK(x, z)) : h) * (h < 0 ? 1 : 0.35 + 0.65 * end)), o }; });
      const hs = row.map((v, i) => { const q = row[Math.max(0, i - 1)], r = row[Math.min(row.length - 1, i + 1)], sl = (r.y - q.y) / (Math.hypot(r.x - q.x, r.z - q.z) || 1), nl = Math.hypot(sl, 1); return [uz * sl / nl, 1 / nl, -ux * sl / nl]; });
      const cur = row.map((v, i) => { pos.push(v.x, v.y, v.z); nor.push(...hs[i]); return pos.length / 3 - 1; });
      if (prev) for (let i = 0; i + 1 < cur.length; i++) idx.push(prev[i], cur[i + 1], cur[i], prev[i], prev[i + 1], cur[i + 1]);
      prev = cur;
    }
  }
  // the mill's leat: bed, banks and the dyke it rides on where the land lies lower than its water
  { const n = Math.ceil((MO.LEAT.z1 - MO.LEAT.z0) / 3.6); let prev = null;
    for (let m = 0; m <= n; m++) { const z = mix(MO.LEAT.z0, MO.LEAT.z1, m / n), x0 = MO.leatX(z), wy = MO.leatY(z), row = MO.LEATSEC.map(([o, h, up]) => [x0 + o, h === null ? outH(x0 + o, z) + up : wy + h, z]);
      const cur = row.map((v, i) => { const a = row[Math.max(0, i - 1)], b = row[Math.min(row.length - 1, i + 1)], sl = (b[1] - a[1]) / (b[0] - a[0]), l = Math.hypot(sl, 1); pos.push(...v); nor.push(-sl / l, 1 / l, 0); return pos.length / 3 - 1; });
      if (prev) for (let i = 0; i + 1 < cur.length; i++) idx.push(prev[i], cur[i + 1], cur[i], prev[i], prev[i + 1], cur[i + 1]); prev = cur; } }
  for (let t = 0; t < idx.length; t += 3) {                                    // every face up
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
    if ((pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) < 0) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; }
  }
  const groundY = groundOf(pos, idx, -(Rm + 12), -(Rm + 12), 2 * (Rm + 12), 2 * (Rm + 12));
  return _land = { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx), groundY, gridTris, tris: idx.length / 3, Rm };
}
export const groundY = (x, z) => { if (inTownBox(x, z)) return null; const a = buildLand().groundY(x, z), b = upGroundY(x, z); return a === null ? b : b === null ? a : Math.max(a, b); };

// where you are, out here
export function outWhere(x, z, y) {
  for (const gx of GATE.xs) if (Math.abs(x - gx) < 3 && z > GATE.zIn && z < EDGE.zs + 1) return gx < 0 ? 'Porte du Moulin' : "Porte de l'Écluse";
  if (inTownBox(x, z, -0.2)) return null;
  if (x > -87.5 && x < -84.5 && z > -288.3 && z < -284.2) return "Oratoire des Vignerons";                    // hvplan.mjs ORATORY
  if (MO.inHouse(x, z)) return 'Moulin du Val'; if (x > MO.YARD[0] && x < -140.6 && z > 9 && z < MO.YARD[3]) return 'Moulin du Val, the yard';
  { const f = FE.farmWhere(x, z, y); if (f) return f; }
  const az = Math.abs(z); if (az < 17) return 'Towpath, ' + (z < 0 ? 'north' : 'south') + ' bank, ' + (x < 0 ? 'upstream' : 'below the lock');
  if (z < -296) { const u = upWhere(x, z, y); if (u) return u; }
  const q = laneAt(x, z); if (q && q.e < 1.5) return q.L.name;
  if (z < -146 && z > -176 && x > -60 && x < 62) return 'Jardins familiaux';
  for (const f of FIELDS) if (x > f[0] && x < f[2] && z > f[1] && z < f[3]) return f[4] === K.vine ? 'Among the vines' : f[4] === K.orchard ? 'The apple orchard' : f[4] === K.cabbage ? 'The cabbage field' : f[4] === K.meadow || f[4] === K.mown ? 'In the meadows' : 'In the fields';
  return x < -EDGE.x ? 'West of the walls' : x > EDGE.x ? 'East of the walls' : z < 0 ? 'Under the north wall' : 'Before the south wall';
}
export const outside = (x, z) => !inTownBox(x, z, 0);
