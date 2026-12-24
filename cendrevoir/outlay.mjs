// Cendrevoir: what stands on the land outside the walls (pure data, from outland.mjs): trees, hedges, fences, vine rows, the
// allotments' sheds, the hay shelter, hives, the wayside cross, signs, barriers, milestones, benches, and every collider.
// Everything takes its height from the drawn ground (groundY), its variety from hashes of its place.
import { upEdges, plantUp, STREET, HOUSES, SQUARE, COURT } from './upland.mjs';
import { LANES, FIELDS, KIND, PLOTS, VROW, LIMIT, NLIM, HEDGES, FENCES, hedgeRuns, fenceRuns, gapsOf, laneAt, groundY, hsh, EDGE, brookZ, brookY, towY, inTownBox, outH } from './outland.mjs';

import { nearMill, leatX, leatY, WEIR } from './moulinplan.mjs';
import { nearFarm, farmGap } from './fermeplan.mjs';
import { EMPRESS, WORK } from './hvplan.mjs';

const lerp = (a, b, t) => a + (b - a) * t;
let _p = null;
export function layoutLand() {
  if (_p) return _p;
  const G = (x, z) => groundY(x, z) ?? outH(x, z), cols = [], O = { trees: [], hedges: [], posts: [], wires: [], vines: [], sheds: [], bales: [], hives: [], signs: [], barriers: [], stones: [], benches: [], crates: [], ladders: [], plotFence: [], colliders: cols };
  const box = (x, y, z, hx, hy, hz, yaw = 0, tag = 'land thing', thin = false) => cols.push({ t: 'box', c: [x, y, z], h: [hx, hy, hz], yaw, tag, thin });
  const post = (x, z, r, h, tag) => cols.push({ t: 'box', c: [x, G(x, z) + h / 2, z], h: [r, h / 2, r], yaw: 0, tag, thin: true });
  const inside = (x, z) => x > LIMIT.x0 && x < LIMIT.x1 && z > NLIM(x) && z < LIMIT.zs;

  // ---- hedges: segments of about 2.2 m along each run
  for (const [x0, z0, x1, z1] of hedgeRuns()) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.2)), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = lerp(x0, x1, t), z = lerp(z0, z1, t); if (Math.abs(z) < 21) continue; const q = laneAt(x, z); if (q && q.e < 0.9) continue;
      O.hedges.push({ x, z, y: G(x, z), yaw, l: L / n, h: 1.55 + 0.75 * hsh(x, z) + 0.35 * Math.sin((x + z) * 0.07), k: hsh(z, x) }); }
    const m = Math.max(1, Math.ceil(L / 12)); for (let k = 0; k < m; k++) { const x = lerp(x0, x1, (k + 0.5) / m), z = lerp(z0, z1, (k + 0.5) / m); if (Math.abs(z) < 21) continue; box(x, G(x, z) + 0.9, z, L / m / 2, 1.6, 0.5, yaw, 'hedge', true); }
  }
  // ---- fences: a post every 2.6 m, three wires; the brook side ones too
  const stile = { x: -139.6, z: 170 };
  for (const [x0, z0, x1, z1] of fenceRuns()) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.6)), yaw = Math.atan2(-(z1 - z0), x1 - x0); let p = null;
    for (let k = 0; k <= n; k++) { const x = lerp(x0, x1, k / n), z = lerp(z0, z1, k / n), y = G(x, z), h = 1.12 + 0.12 * hsh(x, z), q = [x + (hsh(z, 3) - 0.5) * 0.06, y, z + (hsh(x, 5) - 0.5) * 0.06, h, (hsh(x, z + 1) - 0.5) * 0.12, (hsh(z, x + 1) - 0.5) * 0.12]; O.posts.push(q); if (p) O.wires.push([p, q]); p = q; }
    const m = Math.max(1, Math.ceil(L / 12)); for (let k = 0; k < m; k++) { const x = lerp(x0, x1, (k + 0.5) / m), z = lerp(z0, z1, (k + 0.5) / m); box(x, G(x, z) + 0.7, z, L / m / 2, 1.0, 0.05, yaw, 'fence', true); }
  }
  O.stile = { ...stile, y: G(stile.x, stile.z) };                              // the step stile in the orchard hedge's gap: a rail to climb over, two steps each side
  for (const s of [-1, 1]) { box(stile.x + s * 0.68, O.stile.y + 0.13, stile.z, 0.17, 0.14, 0.5, 0, 'stile'); box(stile.x + s * 0.34, O.stile.y + 0.27, stile.z, 0.17, 0.28, 0.5, 0, 'stile'); box(stile.x, O.stile.y + 0.6, stile.z + s * 1.12, 0.06, 0.62, 0.56, 0, 'stile side'); }
  box(stile.x, O.stile.y + 0.4, stile.z, 0.17, 0.41, 0.5, 0, 'stile');
  // ---- field gates: a five-bar gate in each gap; most stand open against the fence, the rest shut
  O.gates = []; for (const l of [...HEDGES, ...FENCES]) for (const g of gapsOf(l)) {
    if (Math.hypot(g.x - stile.x, g.z - stile.z) < 3 || laneAt(g.x, g.z)?.e < 0.5 && (laneAt(g.x, g.z).L.kind === 1 || laneAt(g.x, g.z).L.id === 'ferme')) continue;
    if (farmGap(g.x, g.z)) continue;                                            // the farm's gates open and shut (ferme.mjs)
    if (g.x === LIMIT.x0 || g.x === LIMIT.x1) continue;
    const w = g.w - 0.3, h = hsh(g.x, g.z), y = G(g.x, g.z), a = Math.atan2(-g.u[1], g.u[0]), open = h < 0.75 ? 1.75 + h * 0.5 : 0; O.gates.push({ x: g.x - g.u[0] * w / 2, z: g.z - g.u[1] * w / 2, y, a, w, open });
    const b = a + open, hx = g.x - g.u[0] * w / 2 + Math.cos(b) * w / 2, hz = g.z - g.u[1] * w / 2 - Math.sin(b) * w / 2; box(hx, G(hx, hz) + 0.7, hz, w / 2, 0.75, 0.05, b, 'field gate', true); for (const s of [-1, 1]) post(g.x + s * g.u[0] * (w / 2 + 0.1), g.z + s * g.u[1] * (w / 2 + 0.1), 0.09, 1.4, 'gate post');
  }

  // ---- trees: [kind, x, z, size]
  const tree = (kind, x, z, s, own = false) => { if (laneAt(x, z)?.e < 0.6 || (!own && (nearMill(x, z, 1.2) || nearFarm(x, z, 2)))) return; const y = G(x, z); O.trees.push({ kind, x, z, y, s, yaw: hsh(x, z) * 6.283, c: hsh(z * 1.7, x), v: hsh(x * 0.7, z * 1.3) < 0.5 ? 0 : 1 }); const r = kind === 'poplar' ? 0.32 : kind === 'apple' ? 0.13 : 0.26; box(x, y + 1.4, z, r * s, 1.6, r * s, 0, 'tree', true); };
  // lone field trees just past the edge of the walk (these stood there as the far valley's plain lumps, 40 m from the road)
  for (const [k, x, z, s] of [['ash', -215.8, -304.5, 1.0], ['oak', -108.6, -302.4, 1.15], ['oak', -87, -462.3, 1.05], ['ash', -73.3, -492.2, 1.2], ['oak', 212.4, -428, 1.0], ['ash', 222, -313.5, 1.05], ['ash', -422.8, 57.6, 0.95], ['oak', -355, 170.9, 1.1], ['oak', -383.6, 303.5, 1.1], ['ash', -127.2, 397.4, 1.0], ['oak', 52.9, 416, 1.05], ['oak', 239.1, 317.6, 1.05], ['ash', 357.3, 283.2, 0.95]]) tree(k, x, z, s);
  O.barn = { x: -206, z: 197, yaw: 0, w: 9.6, d: 5.4 }; O.hiveAt = { x: -286, z: 158 };
  const Or = FIELDS.find(f => f[4] === KIND.orchard);
  for (let x = Or[0] + 7; x < Or[2] - 4; x += 9) for (let z = Or[1] + 6; z < Or[3] - 4; z += 9) {
    const px = x + (hsh(x, z) - 0.5) * 1.1, pz = z + (hsh(z, x) - 0.5) * 1.1; if (hsh(x + 3, z) < 0.07) continue;                 // a gap where an old tree came down
    if (laneAt(px, pz)?.e < 1.7 || (Math.abs(px - O.barn.x) < 10 && Math.abs(pz - O.barn.z) < 7.5) || Math.hypot(px - O.hiveAt.x, pz - O.hiveAt.z) < 9) continue;
    tree('apple', px, pz, 0.85 + 0.4 * hsh(px, 9));
  }
  for (const [k, x, z, s] of [['oak', -222, 66, 1.35], ['oak', 206, -62, 1.25], ['oak', -18, -246, 1.3], ['oak', 244, 252, 1.4], ['oak', -232, -154, 1.2], ['ash', 52, -236, 1.2], ['ash', -172, -78, 1.15], ['ash', 262, 60, 1.2], ['oak', -110, 150, 1.1], ['ash', 105, 160, 1.05], ['oak', 129.5, -276, 1.1]]) tree(k, x, z, s);
  let hk = 0; for (const [x0, z0, x1, z1] of hedgeRuns()) { const L = Math.hypot(x1 - x0, z1 - z0); for (let s = 9; s < L - 6; s += 17, hk++) if (hsh(hk, 71) < 0.4) { const x = lerp(x0, x1, (s + hsh(hk, 5) * 7) / L), z = lerp(z0, z1, (s + hsh(hk, 5) * 7) / L); if (Math.abs(z) < 24 || laneAt(x, z)?.e < 3) continue; tree(hsh(hk, 9) < 0.55 ? 'oak' : 'ash', x, z, 0.7 + 0.5 * hsh(hk, 13)); } }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let a = 150; a < 428; a += 13.5) { const x = sx * a + (hsh(a, sx) - 0.5) * 1.4, z = sz * (22.4 + hsh(a, sz + 3) * 0.8), q = laneAt(x, z); if ((q && q.e < 2) || Math.abs(Math.abs(x) - 300) < 3 || hsh(a * sx, sz) < 0.06) continue; tree('poplar', x, z, 0.85 + 0.3 * hsh(a, sx * sz)); }
  for (const s of [-1, 1]) for (let x = -330; x < 330; x += s < 0 ? 15 : 8) { const px = x + hsh(x, s) * 6, pz = brookZ(px) + s * (4.6 + 3.4 * hsh(s, x)); if ([-95.6, 111.6].some(r => Math.abs(px - r) < 7) || (s < 0 && pz < LIMIT.zs + 1.2)) continue; tree(hsh(x, s + 7) < 0.62 ? 'alder' : 'willow', px, pz, 0.75 + 0.5 * hsh(px, pz)); }

  for (const [z, s, d] of [[39, 0.8, -3.9], [47.5, 0.95, -4], [55, 0.72, -3.9], [66, 1.0, -4.1], [77, 0.85, -3.9], [96, 0.9, -4.1], [150, 0.95, -4], [268, 0.9, -4.3], [279, 1.05, -4.2]]) tree('willow', leatX(z) + d, z, s, true);   // pollard willows hold the leat's west bank

  // ---- vines: bays of 5 m along each row (posts at the bay ends); a headland half way down for the tractor
  for (const f of FIELDS) if (f[4] === KIND.vine) {
    const zm = (f[1] + f[3]) / 2;
    for (let r = Math.ceil((f[0] + 1) / VROW), x; (x = r * VROW) < f[2] - 1; r++) for (const [za, zb] of [[f[1] + 1.5, zm - 2.2], [zm + 2.2, f[3] - 1.5]]) {
      const n = Math.floor((zb - za) / 5); let run = null;
      for (let k = 0; k < n; k++) { const z = za + (k + 0.5) * 5; const q = laneAt(x, z); if (q && q.e < 1.6) { run = null; continue; } const y0 = G(x, z - 2.5), y1 = G(x, z + 2.5); O.vines.push({ x, z, y: (y0 + y1) / 2, sl: (y1 - y0) / 5, v: hsh(x * 3.1, z), row: r, last: k === n - 1 }); }
      box(x, G(x, (za + zb) / 2) + 0.95, za + n * 2.5, 0.14, 1.5, n * 2.5, 0, 'vine row', true);
    }
  }
  // ---- round bales on the stubble, left where the baler dropped them
  for (const f of FIELDS) if (f[4] === KIND.stubble) for (let k = 0; k < 26; k++) { const x = lerp(f[0] + 8, f[2] - 8, hsh(k, f[0])), z = Math.round(lerp(f[1] + 6, f[3] - 6, hsh(f[1], k)) / 11) * 11, y = G(x, z); if (O.bales.some(b => Math.hypot(b.x - x, b.z - z) < 9) || laneAt(x, z)?.e < 3 || hsh(k, 3) < 0.35 || z < f[1] + 3 || z > f[3] - 3) continue; const yaw = Math.PI / 2 * (f[5] ? 1 : 0) + (hsh(x, z) - 0.5) * 0.5; O.bales.push({ x, z, y, yaw }); box(x, y + 0.6, z, 0.6, 0.62, 0.6, yaw, 'bale'); }

  // ---- the hay shelter in the orchard: posts, a rack of square bales, room to walk under
  { const b = O.barn; b.y = Math.min(...[-1, 1].flatMap(i => [-1, 1].map(j => G(b.x + i * b.w / 2, b.z + j * b.d / 2)))); b.gy = (i, j) => G(b.x + i, b.z + j);
    for (const i of [-1, -1 / 3, 1 / 3, 1]) for (const j of [-1, 1]) post(b.x + i * b.w / 2, b.z + j * b.d / 2, 0.1, 2.6, 'barn post');
    box(b.x, b.y + 1.3, b.z + b.d / 2, b.w / 2, 1.3, 0.06, 0, 'barn back'); box(b.x - 2.1, b.y + 0.95, b.z + 1.35, 2.4, 0.95, 1.2, 0, 'hay'); }
  // ---- hives in the lee of the orchard's west hedge, facing south-east
  for (let k = 0; k < 7; k++) { const x = O.hiveAt.x + (k % 2) * 0.5, z = O.hiveAt.z - 6 + k * 1.9, y = G(x, z); O.hives.push({ x, z, y, yaw: 1.05 + (hsh(k, 2) - 0.5) * 0.2, k, sup: hsh(k, 8) < 0.5 ? 1 : 2 }); box(x, y + 0.5, z, 0.28, 0.55, 0.28, 0, 'hive'); }
  // ---- picking ladders, crates
  const app = O.trees.filter(t => t.kind === 'apple'); for (const i of [23, 71, 104]) { const t = app[i % app.length], a = hsh(i, 1) * 6.28, r = 1.35; O.ladders.push({ x: t.x + Math.cos(a) * r, z: t.z + Math.sin(a) * r, y: G(t.x + Math.cos(a) * r, t.z + Math.sin(a) * r), yaw: -a, h: 2.9 }); for (let k = 0; k < 3 + (i % 3); k++) { const x = t.x + Math.cos(a + 1.3) * (1.6 + (k % 2) * 0.62), z = t.z + Math.sin(a + 1.3) * 1.6 + Math.floor(k / 2) * 0.45; O.crates.push({ x, z, y: G(x, z), yaw: hsh(k, i) * 0.5, full: k < 2 + (i % 2) }); box(x, G(x, z) + 0.15, z, 0.27, 0.16, 0.2, 0, 'crate'); } }

  // ---- the allotments: a chestnut paling round the whole, a gate at the path's east end, sheds, butts, compost
  { const x0 = -61, x1 = 60.4, z0 = -175.4, z1 = -147.6, P = (a, b, c, d, gap) => O.plotFence.push([a, b, c, d, gap]);
    P(x0, z0, x1, z0); P(x0, z1, x1, z1); P(x0, z0, x0, z1); P(x1, z0, x1, -162.5); P(x1, -160.5, x1, z1);
    for (const [a, b, c, d] of O.plotFence) { const L = Math.hypot(c - a, d - b), m = Math.max(1, Math.ceil(L / 10)); for (let k = 0; k < m; k++) { const x = lerp(a, c, (k + 0.5) / m), z = lerp(b, d, (k + 0.5) / m); box(x, G(x, z) + 0.5, z, L / m / 2, 0.75, 0.04, Math.atan2(-(d - b), c - a), 'paling', true); } }
    for (const q of PLOTS) { const h = hsh(q.x0, q.s + 5), back = q.s < 0 ? q.z0 + 1.35 : q.z1 - 1.35, x = q.x0 + 1.7 + h * 1.2, y = G(x, back), kind = h < 0.68 ? 'shed' : h < 0.86 ? 'glass' : 'bench';
      const S = { x, z: back, y, s: q.s, kind, w: 1.9 + 0.5 * hsh(q.k, 3), d: 1.6 + 0.3 * hsh(q.k, 4), h, k: q.k, q, butt: null, comp: null }; O.sheds.push(S);
      if (kind !== 'bench') box(x, y + 1.05, back, S.w / 2, 1.1, S.d / 2, 0, 'garden shed');
      if (kind === 'shed') { S.butt = [x + S.w / 2 + 0.36, back - q.s * 0.2]; box(S.butt[0], G(...S.butt) + 0.45, S.butt[1], 0.27, 0.5, 0.27, 0, 'water butt'); }
      S.comp = [q.x1 - 1.0, back]; box(S.comp[0], G(...S.comp) + 0.4, S.comp[1], 0.55, 0.45, 0.55, 0, 'compost'); }
    O.pump = { x: 63.2, z: -158.6, y: G(63.2, -158.6) }; box(O.pump.x, O.pump.y + 0.5, O.pump.z, 0.2, 0.6, 0.2, 0, 'pump'); }

  // ---- the wayside cross where the castle lane leaves the wine road, a bench beside it; another bench by the towpath
  { const x = 111.2, z = -283.4; O.cross = { x, z, y: G(x, z) }; box(x, O.cross.y + 0.2, z, 0.95, 0.35, 0.95, 0, 'calvaire step'); box(x, O.cross.y + 1.0, z, 0.42, 1.0, 0.42, 0, 'calvaire'); }
  for (const [x, z, fx, fz] of [[107.6, -280.6, 0, 1], [-231, -9.0, 0, 1], [232, 9.0, 0, -1], [-84.8, 214, -1, 0], [166.4, -334, 0, 1], [-1, -414.6, 0.3, 0.95], [139.4, -571.4, -0.2, 0.98], [COURT.x + 12, COURT.z + 10.6, 0, -1], [COURT.x - 3.4, COURT.z + 29.6, 0.7, 0.7], [SQUARE.x0 + 6.5, -391.2, 0, 1], [SQUARE.x1 - 20.5, -391.2, 0, 1], [SQUARE.x1 - 2.2, -408, -1, 0], [-431, -359, 0, 1]]) O.benches.push({ p: [x, z], face: [fx, fz], y: G(x, z) + 0.01, park: true });

  // ---- signs: { x, z, n (faces), blades or board }
  const sign = (o) => { o.y = G(o.x, o.z); O.signs.push(o); post(o.x, o.z, 0.06, 2.2, 'sign'); if (o.x2 !== undefined) post(o.x2, o.z2, 0.06, 2.2, 'sign'); };
  const N = [0, -1], S = [0, 1], E = [1, 0], W = [-1, 0];
  sign({ id: 'entree-m', x: -74.4, z: 118.6, n: S, board: 'ville' }); sign({ id: 'entree-e', x: 81.6, z: 118.6, n: S, board: 'ville' });
  sign({ id: 'dir-colmar', x: -82.6, z: 104.4, blades: [['Colmar', '14', S], ['Verger communal', '0,1', W], ['Moulin du Val', '0,15', W], ['Halage', '0,2', W]] });
  sign({ id: 'dir-odile', x: 73.4, z: 104.4, blades: [['Sainte-Odile', '9', S], ['Sélestat', '17', S], ['Ferme du Breuil', '0,1', S], ['Halage', '0,2', E]] });
  sign({ id: 'dir-ferme', x: 84.4, z: 184.6, blades: [['Ferme du Breuil', '', E], ['Œufs · lait · munster', '', E]] });
  sign({ id: 'dir-poterne', x: 71.3, z: -127.6, blades: [['Jardins familiaux', '', W], ['Route des Vins', '0,2', N], ['Halage', '0,2', E]] });
  sign({ id: 'dir-vins', x: 114.0, z: -287.4, blades: [['Haut-Val', '1,5', W], ['Château du Haut-Val', '0,9', N], ['Cendrevoir', '0,2', S]] });
  sign({ id: 'vins', x: 106.4, z: -287.6, n: S, board: 'vins' });
  sign({ id: 'jardins', x: 62.6, z: -164.2, n: E, board: 'jardins' }); sign({ id: 'abeilles', x: -281.6, z: 152.2, n: E, board: 'abeilles' });
  sign({ id: 'dir-chateau', x: 124.9, z: -302.6, blades: [['Château du Haut-Val', '0,9', N], ['Sentier du Château (raide)', '0,4', N]] });
  sign({ id: 'dir-haut-val', x: -279.9, z: -299.9, blades: [['Haut-Val', '0,3', W], ['Cendrevoir', '0,5', E]] });
  sign({ id: 'haut-val', x: -506.8, z: -396.2, n: E, board: 'hautval' }); sign({ id: 'degustation', x: HOUSES[1].x + 6.9, z: -404.2, blades: [['Dégustation', '', W]] });
  // ---- the edge of the walk: barriers with their notices on the lanes, hedges and fences between them
  const fordAt = () => { const L = LANES.find(l => l.id === 'route-odile'); let i = 1; while (L.pts[i][1] < brookZ(L.pts[i][0])) i++; const a = L.pts[i - 1], b = L.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = (brookZ(a[0]) - a[1]) / (b[1] - a[1]), x = lerp(a[0], b[0], t); return { x, z: brookZ(x), y: brookY(x), t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; };
  const bar = (o) => { const L = o.w / 2; o.y = G(o.x, o.z); O.barriers.push(o); box(o.x, o.y + 0.6, o.z, L, 0.9, 0.12, o.yaw, 'barrier'); };
  bar({ x: -95.9, z: 291.0, yaw: 0, w: 7.6, board: 'pont', n: N }); bar({ x: 110.9, z: 291.0, yaw: 0, w: 7.6, board: 'gue', n: N, kind: 'ford', ford: fordAt() });
  bar({ x: -299, z: -293.4, yaw: Math.PI / 2, w: 6.4, board: 'eboulement', n: E, kind: 'slip' }); bar({ x: STREET.x0 - 0.8, z: STREET.z, yaw: Math.PI / 2, w: 8.6, board: 'exploitation', n: E, kind: 'farm' }); bar({ x: 299, z: -297.2, yaw: Math.PI / 2, w: 7.6, board: 'foret', n: W, kind: 'forest' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) bar({ x: sx * 299, z: sz * 7.3, yaw: Math.PI / 2, w: 3.6, n: sx < 0 ? E : W, ...(sx < 0 ? (sz < 0 ? { kind: 'poplar', board: 'arbre' } : { kind: 'pasture', board: 'pature' }) : sz < 0 ? { kind: 'chain', board: 'vnf' } : { board: 'berge' }) });   // no two ends closed the same way (hvways.mjs draws them)
  for (const q of WORK) box(q.x, (q.street ? STREET.y : G(q.x, q.z)) + q.h[2] / 2, q.z, q.h[0], q.h[2] / 2, q.h[1], q.yaw, 'vine work ' + q.k, true);   // there in their season only (index.html)
  { const [x, z] = EMPRESS.p, y = G(x, z), a = Math.atan2(...EMPRESS.face), c = Math.cos(a), s = Math.sin(a); for (const e of [-1, 1]) box(x + e * 0.98 * c, y + 0.9, z - e * 0.98 * s, 0.17, 1.1, 0.26, a, 'reposoir'); O.benches.push({ p: [x, z], face: EMPRESS.face, y, park: true, stone: true }); }
  O.castleGate = { x: 122.2, z: NLIM(122.2) - 0.1, w: 3.6 }; O.castleGate.y = G(O.castleGate.x, O.castleGate.z); O.castleGate.open = 2.96; { const g = O.castleGate, a = g.open, x = g.x - g.w / 2 + Math.cos(a) * g.w / 2, z = g.z - 0.1 - Math.sin(a) * g.w / 2; box(x, G(x, z) + 0.7, z, g.w / 2, 0.75, 0.05, a, 'field gate', true); for (const e of [-1, 1]) post(g.x + e * (g.w / 2 + 0.16), g.z, 0.16, 1.6, 'gate post'); }   // folded back against the vines: the way up to the castle is open
  const wall = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0); box((x0 + x1) / 2, 3, (z0 + z1) / 2, L / 2, 9, 0.3, Math.atan2(-(z1 - z0), x1 - x0), 'edge of the walk', true); };   // nobody climbs over the edge
  for (const s of [-1, 1]) { wall(s * 300.7, s < 0 ? -297.4 : -306, s * 300.7, -5); wall(s * 300.7, 5, s * 300.7, 292); }
  wall(-301, 291.9, 301, 291.9); const WG = [[-279.5, 119.9], [124.5, 301]]; for (const [a, b] of WG) for (let x = a; x < b - 0.1; x += 20) { const e = Math.min(b, x + 20.2); wall(x, NLIM(x) - 0.45, e, NLIM(e) - 0.45); }   // (open where the castle lane and the road up to Haut-Val go through)
  // the terrace wall along the wine road (drawn by outside.mjs) and the canal's edge (nobody walks into the water)
  O.terrace = []; for (let x = -340; x < 340; x += 4) { const a = [x, NLIM(x)], b = [x + 4, NLIM(x + 4)]; if (Math.abs(x + 2 - O.castleGate.x) < 2.1 || (x + 2 < -279.5 && x + 2 > -302)) continue; O.terrace.push([a, b]); }
  // ---- the hill beyond it (upland.mjs): post and wire along the edge of the walk, the vines, the wood, signs, benches
  for (const [x0, z0, x1, z1] of upEdges()) {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.8)), yaw = Math.atan2(-(z1 - z0), x1 - x0); let p = null;
    for (let k = 0; k <= n; k++) { const x = lerp(x0, x1, k / n), z = lerp(z0, z1, k / n); if (x < STREET.x0 + 6 && Math.abs(z - STREET.z) < STREET.hw + 1.9) { p = null; continue; }   // (the village street goes out between the posts: the barrier closes it)
      const y = G(x, z), h = 1.14 + 0.12 * hsh(x, z), q = [x, y, z, h, (hsh(x, z + 1) - 0.5) * 0.12, (hsh(z, x + 1) - 0.5) * 0.12]; O.posts.push(q); if (p) O.wires.push([p, q]); p = q; }
    const m = Math.max(1, Math.ceil(L / 5)); for (let k = 0; k < m; k++) { const x = lerp(x0, x1, (k + 0.5) / m), z = lerp(z0, z1, (k + 0.5) / m); box(x, G(x, z) + 1, z, L / m / 2 + 0.1, 4.2, 0.05, yaw, 'edge of the walk', true); }
  }
  // log steps where the forest path goes over a lane's bank (40 degrees and more): earth treads held by oak logs
  O.logSteps = []; { const L = LANES.find(l => l.id === 'sentier'), S = []; let s = 0; for (let i = 0; i + 1 < L.pts.length; i++) { const [a, b] = [L.pts[i], L.pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 0.4)); for (let k = 0; k < n; k++) { const x = lerp(a[0], b[0], k / n), z = lerp(a[1], b[1], k / n); S.push([x, z, G(x, z), s + l * k / n]); } s += l; }
    const st = S.map((p, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)]; return (b[2] - a[2]) / Math.max(0.1, b[3] - a[3]); }), on = st.map((v, i) => [-3, -2, -1, 0, 1, 2, 3].some(d => (st[i + d] ?? 0) > 0.66));
    for (let i = 0; i < S.length; i++) if (on[i] && !on[i - 1]) { let j = i; while (on[j + 1]) j++; const A = S[Math.max(0, i - 1)], B = S[Math.min(S.length - 1, j + 1)], dy = B[2] - A[2], n = Math.max(2, Math.ceil(dy / 0.21)), at = t => { const s = lerp(A[3], B[3], t); let q = i - 1; while (q + 1 < S.length - 1 && S[q + 1][3] < s) q++; const [u, v] = [S[Math.max(0, q)], S[q + 1]], f = (s - u[3]) / Math.max(1e-6, v[3] - u[3]); return [lerp(u[0], v[0], f), lerp(u[1], v[1], f), lerp(u[2], v[2], f)]; };
      for (let k = 0; k < n; k++) { const p = at(k / n), q = at((k + 1) / n), l = Math.hypot(q[0] - p[0], q[1] - p[1]), e = { x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, y: Math.max(q[2] + 0.02, p[2] + 0.1), yaw: Math.atan2(-(q[1] - p[1]), q[0] - p[0]), l: l + 0.12, w: 0.62 }; O.logSteps.push(e); } } }
  O.up = plantUp(G, NLIM, VROW); cols.push(...O.up.cols);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { const st = []; for (let a = EDGE.x; a < 300; a += a < 190 ? 8 : 40) st.push(a); st.push(301); for (let i = 0; i + 1 < st.length; i++) { const xm = s * (st[i] + st[i + 1]) / 2; box(xm, towY(xm) + 0.4, t * 4.95, (st[i + 1] - st[i]) / 2, 1.0, 0.06, 0, 'water edge', true); } }
  // ---- milestones on the towpath (the canal's kilometres) and on the roads
  for (const [x, t] of [[-150, 'PK 31'], [-250, 'PK 30,9'], [160, 'PK 31,3'], [260, 'PK 31,4']]) { const z = -8.5, y = G(x, z); O.stones.push({ x, z, y, t: t.split(' '), n: S, canal: true }); box(x, y + 0.25, z, 0.15, 0.3, 0.12, 0, 'milestone', true); }
  for (const [x, z, t, n] of [[-76.7, 205, ['COLMAR', '14'], N], [86.4, 205, ['STE-ODILE', '9'], N], [-160, -285.8, ['HAUT-VAL', '1'], S]]) { const q = laneAt(x, z, L => L.kind === 1), y = G(x, z); O.stones.push({ x, z, y, t, n }); box(x, y + 0.3, z, 0.18, 0.35, 0.14, 0, 'milestone', true); }
  O.inside = inside; return _p = O;
}
export const landColliders = () => layoutLand().colliders;
