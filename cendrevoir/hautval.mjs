// Cendrevoir: the wine village Haut-Val at walking distance: thirteen half-timbered growers' houses from the town's own house kit
// (kit.mjs) on the level bench upland.mjs cuts into the vines, arched yard gates between them, the fountain, the little church
// of Saint-Urbain (the growers' patron), the terrace over the valley, and the cellar of the Schoenleber family you can walk into.
// Every house is built in the kit's flat frame and lifted to the street's level with its colliders and its lit windows.
import * as P from './plan.mjs';
import { HOUSES, SQUARE, STREET } from './upplan.mjs';
import { buildInterior } from './interior.mjs';
import { buildSaintUrbain } from './hvchurch.mjs';
import { buildKlipfel, buildChai, KLIPFEL, CHAI } from './hvhouses.mjs';

const LV = STREET.y, BASE = LV - 0.12, UP = [0, 1, 0];
const H = (a, b = 0) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const COL = ['#d9c08a', '#cda58a', '#d8cdb4', '#a9b89a', '#d1b077', '#b9c3c4', '#d6a48e', '#c9b48f', '#c4a08e', '#dccfae', '#b7a7b0', '#c4ab74', '#d3bfa0'];   // limewash: ochre, rose, cream, sage, blue-grey, oxblood
export const TASTING = HOUSES[1];                                             // the Schoenleber cellar
const DOOR = { id: 'degustation', name: 'Domaine Schoenleber, caveau de dégustation', plot: TASTING.id, kind: 'shop', p: [TASTING.x + 1.4, TASTING.zf], n: [0, 1], y: LV };
P.SHOPS.degustation = { keeper: 'Monsieur Schoenleber', title: 'Domaine Schoenleber', hours: [[10, 12.5], [14, 18.5]], sat: [[10, 18.5]], sun: [[10, 12.5]], col: '#5a2a2a', apron: '#3b2a1e', hair: '#8a8a86', woman: false,
  list: [['RIESLING LE VERRE', '3,50'], ['GEWURZTRAMINER LE VERRE', '4,00'], ['PINOT GRIS 75 CL', '9,80'], ['RIESLING GRAND CRU', '16,50'], ['CREMANT D ALSACE', '11,50'], ['JUS DE RAISIN', '3,20'], ['BRETZEL', '1,80']] };
const ROOM = {
  id: 'degustation', type: 'shop', plot: TASTING.id, door: 'degustation', name: 'Domaine Schoenleber, the tasting room', wall: 0.3, hinge: 1, back: 7.4,
  floor: 'i_flags', wallCol: '#e6dcc6', ceilCol: '#d9ccb2', dado: 'none', oak: '#7a5a3c', lampKind: 'shade', lampDrop: 0.75, lampK: 0.55, lamps: [[-2.6, 2.4], [1.6, 2.6], [-1.2, 5.4]],
  doors: [{ wall: 'back', s: 3.4, w: 0.95, h: 2.05, sign: 'CHAI' }],
  fit: [
    { k: 'counter', s: -1.9, d: 5.5, w: 3.6, dp: 0.7, h: 1.05, face: '-d', top: 'oak', col: '#5f4330', on: [['bottles', -1.1], ['glasses', 0.1], ['till', 1.2]] },
    { k: 'shelves', s: -1.9, d: 7.18, w: 3.4, dp: 0.36, h: 2.0, face: '-d', levels: 5, goods: 'wine' },
    { k: 'casktable', s: -3.7, d: 2.6, w: 0.62, dp: 0.62, h: 0.95, face: '-d' }, { k: 'casktable', s: 1.3, d: 3.3, w: 0.62, dp: 0.62, h: 0.95, face: '-d' },
    { k: 'winerack', s: 4.92, d: 4.4, w: 4.2, dp: 0.34, h: 1.45, face: '-s' }, { k: 'winerack', s: -4.92, d: 4.3, w: 3.0, dp: 0.34, h: 1.45, face: '+s' },
    { k: 'casks', s: 1.6, d: 6.75, w: 2.2, dp: 0.9, h: 1.3, face: '-d' },
    { k: 'board', s: 5.08, d: 1.6, y: 1.5, w: 0.8, h: 0.75, face: '-s', cell: 9 },
  ],
};
export const VLAMPS = [[1, 0.42], [3, -0.4], [5, 0.4], [7, 0.42], [8, -0.42], [10, 0.4], [12, -0.4]].map(([i, k]) => { const h = HOUSES[i], s = h.north ? 1 : -1; return { p: [h.x + k * h.w, h.zf + s * 1.1], n: [0, s], kind: 'console', y: LV }; }).concat([[-553.6, -408.4], [-572.3, -391.5]].map(p => ({ p, kind: 'square', y: LV })));   // lanterns on the house corners
export const VBENCH = [{ p: [-566, -390.2], face: [0, 1] }, { p: [-578.5, -390.2], face: [0, 1] }, { p: [-553.4, -405.5], face: [-1, 0] }];
const STONE = [0.9, 0.8, 0.74];

// lib: build.mjs's helpers { Acc, hexRGB, colBox, obox, abox, cyl, cone }; T: the town's lists the village adds to
export function buildVillageNear(A, cols, buildHouses, lib, T) {
  const { Acc, hexRGB: C, colBox } = lib, before = cols.length, interiors = [], doors = [DOOR], pots = [], fronts = [], S0 = v => [v[0], v[1] + BASE, v[2]];
  const plots = HOUSES.map((h, i) => ({ id: h.id, run: 'haut-val', style: 'house', cx: h.x, cz: h.cz, ux: 1, uz: 0, hw: h.w / 2, hd: h.d / 2, out: [0, h.north ? 1 : -1], storeys: h.storeys, eaves: P.eavesOf('house', h.storeys), roof: h.roof, pitch: 50, wall: 'plaster', col: COL[(i * 5 + 2) % COL.length], roofCol: ['#8a5040', '#7a4a3a', '#925a44', '#74463a'][Math.floor(H(i, 3) * 4)], pave: 1, front: [h.x, h.zf], free: true, timber: true, yb: -2.2, under: 0, fascia: '#7a3b34' }));
  const lift = (o, k) => { for (const q of ['y', 'y0', 'y1']) if (Number.isFinite(o[q])) o[q] += BASE; return k ? k(o) : o; };
  plots.forEach(p => { if (p.id === KLIPFEL.id || p.id === CHAI.id) return;                                                        // one house at a time, in the flat frame, then lifted
    const B = new Acc(), c2 = [], shops = new Map(), L = { chimneys: [], windows: [], houseDoors: [], shopFronts: [], awnings: [], shutters: [], steps: [], roofs: [] }, taste = p.id === TASTING.id; if (taste) P.INTERIORS.push(ROOM);
    buildHouses(B, c2, plots.map(q => (q === p ? p : q)).filter(q => q === p), taste ? [DOOR] : [], { ...lib, shops, ...L });
    if (taste) { P.INTERIORS.pop(); const I = buildInterior(B, c2, ROOM, shops.get(p.id), { hexRGB: C, colBox });
      if (I) { I.floor = (I.floor ?? 0) + BASE; const Lf = I.leaf; Lf.hinge = S0(Lf.hinge); for (const q of Lf.pair ?? []) q.hinge = S0(q.hinge); if (I.staff) I.staff.p = S0(I.staff.p); if (I.sunWins) I.sunWins = I.sunWins.map(w => ({ ...w, q: w.q?.map(S0) ?? w.q, y0: w.y0 === undefined ? w.y0 : w.y0 + BASE, y1: w.y1 === undefined ? w.y1 : w.y1 + BASE })); I.village = true; interiors.push(I); } }
    for (const b of B.parts.values()) { const d = A.bucket(b.mat, String(b.chunk).startsWith('in:') ? b.chunk : 'haut-val'); for (let i = 0; i < b.p.length; i += 3) d.p.push(b.p[i], b.p[i + 1] + BASE, b.p[i + 2]); for (const k of ['n', 'u', 'c']) for (const v of b[k]) d[k].push(v); } A.tris += B.tris;
    for (const c of c2) { if (c.c) c.c[1] += BASE; else if (c.v) for (let i = 1; i < c.v.length; i += 3) c.v[i] += BASE; cols.push(c); }
    for (const w of L.windows) { w.q = w.q.map(S0); w.village = true; T.windows.push(w); } for (const q of L.steps) T.steps.push(lift(q)); for (const q of L.shutters) T.shutters.push(lift(q)); L.chimneys.forEach(q => T.vchim.push(S0(q))); fronts.push(...L.houseDoors.map(q => lift({ ...q })));
  });

  // ---------------------------------------------------------------- between the houses: a yard wall with an arched gate, its keystone dated
  const K = 'haut-val', oak = C('#6a5238'), quad = (m, a, b, c, d, col, n) => A.quad(m, a, b, c, d, col, n, K), box = (m, x0, z0, x1, z1, y0, y1, col, f = 'tnsew') => { const q = (a, b, c, d, n, k = 1) => quad(m, a, b, c, d, col.map(v => v * k), n);
    if (f.includes('t')) q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], UP); if (f.includes('n')) q([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1]); if (f.includes('s')) q([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [0, 0, 1]); if (f.includes('w')) q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0]); if (f.includes('e')) q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0]); if (f.includes('b')) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], 0.7); };
  const solid = (x0, z0, x1, z1, y0, y1, tag) => colBox(cols, (x0 + x1) / 2, (z0 + z1) / 2, 1, 0, (x1 - x0) / 2, (z1 - z0) / 2, y0, y1, tag);
  HOUSES.forEach((h, i) => { if (!h.gap) return; const s = h.north ? 1 : -1, x1 = h.x - h.w / 2, x0 = x1 - h.gap, xm = (x0 + x1) / 2, zf = h.zf - s * 0.5, zb = zf - s * 0.42, r = h.gap > 3.5 ? 1.35 : 1.25, ys = LV + 1.55, top = LV + 3.15 + 0.2 * H(i, 7), y0 = LV - 1.4, wc = [0.86, 0.8, 0.72], N = 8, dg = C(['#8a4a38', '#6c7f60', '#9a7850', '#7f8f98', '#a08a5e'][(i + (h.north ? 0 : 1)) % 5]);
    for (const [z, n] of [[zf, s], [zb, -s]]) { for (const [a, b] of [[x0, xm - r], [xm + r, x1]]) quad('plaster', [a, y0, z], [a, top, z], [b, top, z], [b, y0, z], wc, [0, 0, n]);
      for (let k = 0; k < N; k++) { const a = Math.PI * k / N, b = Math.PI * (k + 1) / N, p = t => [xm - r * Math.cos(t), ys + r * Math.sin(t), z]; quad('plaster', p(a), [p(a)[0], top, z], [p(b)[0], top, z], p(b), wc, [0, 0, n]); if (n === s) { const R = r + 0.24, o = t => [xm - R * Math.cos(t), ys + R * Math.sin(t), z + s * 0.035], q = t => [xm - r * Math.cos(t), ys + r * Math.sin(t), z + s * 0.035]; quad('sandstone', q(a), o(a), o(b), q(b), STONE.map(v => v * (0.92 + 0.14 * H(k, i))), [0, 0, s]); } } }
    for (let k = 0; k < N; k++) { const a = Math.PI * k / N, b = Math.PI * (k + 1) / N, p = (t, z) => [xm - r * Math.cos(t), ys + r * Math.sin(t), z], m = (a + b) / 2; quad('sandstone', p(a, zf + s * 0.035), p(b, zf + s * 0.035), p(b, zb), p(a, zb), STONE.map(v => v * 0.8), [Math.cos(m), -Math.sin(m), 0]); }
    for (const e of [-1, 1]) { const a = xm + e * r; quad('sandstone', [a, y0, zf + s * 0.035], [a, ys, zf + s * 0.035], [a, ys, zb], [a, y0, zb], STONE.map(v => v * 0.85), [-e, 0, 0]); quad('sandstone', [a, LV - 0.2, zf + s * 0.035], [a, ys, zf + s * 0.035], [a + e * 0.24, ys, zf + s * 0.035], [a + e * 0.24, LV - 0.2, zf + s * 0.035], STONE, [0, 0, s]); }
    box('sandstone', xm - 0.15, Math.min(zf, zf + s * 0.09), xm + 0.15, Math.max(zf, zf + s * 0.09), ys + r - 0.03, ys + r + 0.36, STONE, 'tnsewb'); box('roof', x0, Math.min(zf, zb) - 0.14, x1, Math.max(zf, zb) + 0.14, top, top + 0.09, C('#8a5444'), 'tnsb');
    const zd = zf - s * 0.22; for (let k = 0; k < 14; k++) { const a = xm - r + 2 * r * k / 14, b = a + 2 * r / 14 , hh = t => ys + Math.sqrt(Math.max(0, r * r - (t - xm) ** 2)), c = dg.map(v => v * (0.82 + 0.3 * H(k, i + 20))); for (const n of [s, -s]) quad('timber', [a, LV + 0.04, zd + n * 0.03], [a, hh(a), zd + n * 0.03], [b, hh(b), zd + n * 0.03], [b, LV + 0.04, zd + n * 0.03], c, [0, 0, n]); }
    for (const y of [LV + 0.5, LV + 1.5]) for (const e of [-1, 1]) box('metal', Math.min(xm + e * 0.1, xm + e * (r - 0.03)), Math.min(zd + s * 0.03, zd + s * 0.05), Math.max(xm + e * 0.1, xm + e * (r - 0.03)), Math.max(zd + s * 0.03, zd + s * 0.05), y, y + 0.055, C('#33302c')); box('metal', xm + 0.08, Math.min(zd + s * 0.03, zd + s * 0.07), xm + 0.14, Math.max(zd + s * 0.03, zd + s * 0.07), LV + 1.0, LV + 1.16, C('#33302c'));
    { const zs = h.zf + s * 0.02; for (let k = 0, n = Math.round((x1 - x0) / 0.62); k < n; k++) { const a = x0 + (x1 - x0) * k / n, b = x0 + (x1 - x0) * (k + 1) / n; box('stone', a, Math.min(zs, zf - s * 0.2), b, Math.max(zs, zf - s * 0.2), LV - 0.25, LV + 0.035, wc.map(v => v * (0.6 + 0.16 * H(k, i + 40))), 't' + (s > 0 ? 's' : 'n')); } }   // flags before the gate, where the street's paving stops (grass grew in the doorway)
    solid(x0, Math.min(zf, zb), x1, Math.max(zf, zb), y0, top, 'yard gate'); });

  // the backs, seen from the vines and the Montee: a timber gallery with its stair foot, a lean-to with the winter's wood, a ladder on its hooks
  HOUSES.forEach((h, i) => { if (h.id === KLIPFEL.id || h.id === CHAI.id) return; const s = h.north ? 1 : -1, zb = h.cz - s * h.d / 2, zz = d => zb - s * d, bx = (m, x0, x1, d0, d1, y0, y1, c, f) => box(m, x0, Math.min(zz(d0), zz(d1)), x1, Math.max(zz(d0), zz(d1)), y0, y1, c, f), L = h.x - h.w / 2, R = h.x + h.w / 2, tan = v => C('#8a7256').map(q => q * v), out = [0, 0, -s], q0 = quad;
    const roofS = (x0, x1, d1, yt, yb) => { q0('roof', [x0, yt, zz(0)], [x1, yt, zz(0)], [x1, yb, zz(d1)], [x0, yb, zz(d1)], C('#8a5040'), [0, 0.9, -s * 0.42]); q0('timber', [x0, yt - 0.05, zz(0)], [x1, yt - 0.05, zz(0)], [x1, yb - 0.05, zz(d1)], [x0, yb - 0.05, zz(d1)], tan(0.7), [0, -1, 0]); bx('timber', x0, x1, d1 - 0.03, d1, yb - 0.12, yb, tan(0.9), 'nsewb'); };
    if (h.roof === 'gable') { const a = L + 0.5 + 0.8 * H(i, 91), b = a + 4.4 + 1.6 * H(i, 92), y = LV + 2.92, D = 1.25;                                      // the gallery along the first floor, under the eaves
      bx('timber', a, b, 0, D, y - 0.12, y, tan(0.95), 'tbnsew'); bx('timber', a, b, D - 0.06, D, y + 0.88, y + 0.95, tan(1.1), 'tbnsew'); bx('timber', a, b, D - 0.05, D - 0.01, y + 0.1, y + 0.16, tan(1), 'tbns');
      for (let k = 0, n = Math.round((b - a) / 0.16); k <= n; k++) { const x = a + (b - a) * k / n; bx('timber', x - 0.045, x + 0.045, D - 0.04, D - 0.02, y + 0.05, y + 0.9, tan(0.85 + 0.3 * H(k, i + 60)), 'ns'); }
      for (const x of [a + 0.08, (a + b) / 2, b - 0.08]) bx('timber', x - 0.07, x + 0.07, D - 0.16, D - 0.02, LV - 2.6, y + 2.0, tan(0.9), 'nsew'); for (const x of [a, b]) { bx('timber', x - 0.03, x + 0.03, 0, D, y + 0.88, y + 0.95, tan(1), 'tbew'); for (let k = 1; k < 7; k++) bx('timber', x - 0.01, x + 0.01, k * D / 7 - 0.04, k * D / 7 + 0.04, y, y + 0.9, tan(0.9), 'ew'); }
      roofS(a - 0.2, b + 0.2, D + 0.25, y + 2.42, y + 1.98); }
    else { const w = 3 + 1.4 * H(i, 93), a = H(i, 94) < 0.5 ? L + 0.3 : R - 0.3 - w, b = a + w, D = 1.5, y1 = LV + 1.75, y0 = LV - 2.4;                       // the lean-to: posts, slatted ends, split logs to the roof
      for (const x of [a + 0.07, (a + b) / 2, b - 0.07]) bx('timber', x - 0.06, x + 0.06, D - 0.14, D - 0.02, y0, y1, tan(0.9), 'nsew'); roofS(a - 0.2, b + 0.2, D + 0.2, y1 + 0.75, y1);
      for (const x of [a, b]) q0('timber', [x, y0, zz(0)], [x, y1 + 0.7, zz(0)], [x, y1, zz(D - 0.05)], [x, y0, zz(D - 0.05)], tan(0.8), [x === a ? -1 : 1, 0, 0]);
      for (let r = 0; r < 24; r++) for (let k = 0, n = Math.round(w / 0.42); k < n; k++) { const x = a + 0.12 + (w - 0.24) * (k + 0.5 * (r % 2) * (k < n - 1)) / n, y = LV - 1.7 + r * 0.14; if (y > y1 - 0.25 - 0.3 * H(k, 95)) continue; const t = 0.75 + 0.5 * H(r * 31 + k, i); q0('timber', [x, y, zz(D - 0.3)], [x, y + 0.13, zz(D - 0.3)], [x + (w - 0.24) / n - 0.02, y + 0.13, zz(D - 0.3)], [x + (w - 0.24) / n - 0.02, y, zz(D - 0.3)], [0.56 * t, 0.42 * t, 0.26 * t], out); } }
    if (i % 3 === 1) { const a = h.x + 0.6, y = LV + (h.roof === 'gable' ? 0.6 : 2.6); for (const e of [0, 0.36]) bx('timber', a - 2.6, a + 1, 0.06, 0.1, y + e, y + e + 0.06, tan(1.2), 'tbnsew'); for (let k = 0; k < 11; k++) bx('timber', a - 2.45 + k * 0.32, a - 2.41 + k * 0.32, 0.07, 0.09, y + 0.05, y + 0.37, tan(1.15), 'nsew'); } });

  // the church of Saint-Urbain and the two growers' houses you walk through (hvchurch.mjs, hvhouses.mjs)
  for (const H2 of [buildSaintUrbain(A, cols, lib, LV), buildKlipfel(A, cols, lib, LV, { ...T, pots }), buildChai(A, cols, lib, LV)]) { doors.push(H2.door); interiors.push(H2.interior); }

  // ---------------------------------------------------------------- the fountain: a round trough, a column with two spouts and a bunch of grapes on top
  for (const l of VLAMPS) if (l.kind === 'square') cols.push({ t: 'box', c: [l.p[0], LV + 1.5, l.p[1]], h: [0.09, 1.5, 0.09], yaw: 0, tag: 'lamp' });
  const FT = SQUARE.fountain; { const [x, z] = FT, n = 12, p = (i, r, y) => [x + r * Math.cos(6.28319 * i / n), y, z + r * Math.sin(6.28319 * i / n)], sc = STONE.map(v => v * 0.92);
    const ringw = (m, r0, y0, r1, y1, c, inn = 1) => { for (let k = 0; k < n; k++) { const a = 6.28319 * (k + 0.5) / n; quad(m, p(k, r0, y0), p(k, r1, y1), p(k + 1, r1, y1), p(k + 1, r0, y0), c.map(v => v * (0.94 + 0.08 * (k % 2))), Math.abs(y1 - y0) < 1e-6 ? UP : [Math.cos(a) * inn, (r0 - r1) / (Math.abs(y1 - y0) || 1), Math.sin(a) * inn]); } };
    ringw('sandstone', 2.1, LV - 0.4, 2.1, LV + 0.14, sc); ringw('sandstone', 2.1, LV + 0.14, 1.55, LV + 0.14, sc); ringw('sandstone', 1.55, LV + 0.14, 1.62, LV + 0.72, sc); ringw('sandstone', 1.68, LV + 0.72, 1.68, LV + 0.84, sc); ringw('sandstone', 1.68, LV + 0.84, 1.36, LV + 0.84, sc.map(v => v * 1.05)); ringw('sandstone', 1.36, LV + 0.84, 1.36, LV + 0.3, sc.map(v => v * 0.6), -1);
    for (const [r0, y0, r1, y1] of [[0.34, 0.3, 0.34, 1.0], [0.34, 1.0, 0.22, 1.12], [0.2, 1.12, 0.17, 2.3], [0.17, 2.3, 0.3, 2.42], [0.3, 2.42, 0.3, 2.54], [0.3, 2.54, 0.0, 2.6]]) ringw('sandstone', r0, LV + y0, r1, LV + y1, sc); for (let k = 0; k < 26; k++) { const t = k / 26, a = k * 2.4, r = 0.17 * Math.sin(Math.PI * (0.12 + 0.8 * t)), y = LV + 2.62 + 0.42 * (1 - t); box('sandstone', x + r * Math.cos(a) - 0.045, z + r * Math.sin(a) - 0.045, x + r * Math.cos(a) + 0.045, z + r * Math.sin(a) + 0.045, y - 0.045, y + 0.045, sc.map(v => v * (0.75 + 0.2 * H(k, 1))), 'tnsewb'); }
    for (const s of [-1, 1]) box('metal', Math.min(x + s * 0.16, x + s * 0.55), z - 0.022, Math.max(x + s * 0.16, x + s * 0.55), z + 0.022, LV + 1.42, LV + 1.465, C('#3a3834'), 'tnsewb'); cols.push({ t: 'cyl', c: [x, LV + 0.42, z], r: 1.68, hh: 0.42, tag: 'fountain' }); cols.push({ t: 'cyl', c: [x, LV + 1.4, z], r: 0.32, hh: 1.4, tag: 'fountain' }); }

  // ---------------------------------------------------------------- the terrace over the valley: a breast wall with a coping; barrels, crates and a hand press along the street
  { const [x0, , x1, z1] = SQUARE.terrace, z0 = z1, w = [[x0 + 0.2, z0, x1 - 0.2, z0 + 0.45]]; for (const [a, b, c, d] of w) { box('sandstone', a, b, c, d, LV - 2.6, LV + 0.72, STONE.map(v => v * 0.9)); box('sandstone', a - 0.06, b - 0.06, c + 0.06, d + 0.06, LV + 0.72, LV + 0.84, STONE); solid(a, b, c, d, LV - 2.6, LV + 0.84, 'terrace wall'); } }
  const barrel = (x, z, s = 1, planted = -1) => { const n = 10, pr = [[0.27, 0], [0.335, 0.24], [0.35, 0.44], [0.335, 0.64], [0.27, 0.88]], c = C('#7a5c3e'), at = (i, r, y) => [x + s * r * Math.cos(6.28319 * i / n), LV + s * y, z + s * r * Math.sin(6.28319 * i / n)]; for (let k = 0; k < n; k++) { const m = 6.28319 * (k + 0.5) / n, o = [Math.cos(m), 0, Math.sin(m)], cc = c.map(v => v * (0.82 + 0.25 * H(k, x))); for (let j = 0; j < 4; j++) quad('timber', at(k, ...pr[j]), at(k, ...pr[j + 1]), at(k + 1, ...pr[j + 1]), at(k + 1, ...pr[j]), cc, o); for (const y of [0.1, 0.27, 0.6, 0.77]) { const r = 0.275 + 0.075 * Math.sin(Math.PI * y / 0.88) + 0.008; quad('steel', at(k, r, y), at(k, r, y + 0.045), at(k + 1, r, y + 0.045), at(k + 1, r, y), C('#4a4844'), o); } A.tri('timber', at(k, 0.265, 0.84), at(k + 1, 0.265, 0.84), at(0, 0, 0.84), planted < 0 ? c.map(v => v * 0.9) : C('#3a2c20'), UP, K); }
    colBox(cols, x, z, 1, 0, 0.3 * s, 0.3 * s, LV, LV + 0.88 * s, 'barrel'); if (planted >= 0) pots.push([x, LV + 0.84 * s, z, H(x, z) * 6.28, 1, planted]); };
  const front = (i, k) => { const h = HOUSES[i], s = h.north ? 1 : -1; return [h.x + k * h.w, h.zf + s * 0.52]; };
  for (const [i, k, p] of [[1, -0.44, 0], [1, -0.36, -1], [2, 0.42, 1], [4, -0.43, 0], [6, 0.43, 2], [8, 0.43, 1], [9, -0.44, 0], [11, 0.44, -1], [12, 0.44, 2]]) barrel(...front(i, k), 1, p);
  return { doors, fronts, interiors, pots, solids: cols.length - before, spouts: [-1, 1].map(s => [FT[0] + s * 0.55, LV + 1.44, FT[1], s]), water: [FT[0], LV + 0.74, FT[1], 1.36] };
}
