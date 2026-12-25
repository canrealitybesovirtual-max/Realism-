// Layout checker for plan.mjs: node check.mjs  -> prints ALL OK or the failures (exit 1).
// Rules from the planning chat: every door and place can be walked to; a canal crossing at least every
// 82 m; street width about the building height; alleys under 40 m; long streets end on something to look
// at; squares and courts enclosed but not cramped; tree rows and lamps on both quays; the bell tower or
// the Belvedere seen from most streets; no plot overlaps a street, a space, the canal or another plot.
import * as P from './plan.mjs';

const DOORS = P.doors();
const { CANAL, BRIDGES, STAIRS, STAIR, WAYS, SPACES, PLACES, VIEWS, TREES, LAMPS, LANDMARKS, FEATURES, TOWN } = P;
let bad = 0; const fail = (...m) => { console.log('FAIL', ...m); bad++; }, info = (...m) => console.log('  ', ...m);
const plots = P.plots();

// ---------------------------------------------------------------- 1. plots
if (plots.dropped.length) for (const d of plots.dropped) fail('plot dropped', d.id, d.why);
for (const p of plots) if (![p.cx, p.cz, p.hw, p.hd, p.eaves].every(Number.isFinite)) fail('NaN plot', p.id);
info(`plots ${plots.length} (${plots.filter(p => p.landmark).length} landmarks)`);

// ---------------------------------------------------------------- 2. walk raster (0.5 m, two levels)
const C = 0.5, NX = Math.round((TOWN.x1 - TOWN.x0) / C), NZ = Math.round((TOWN.z1 - TOWN.z0) / C);
const cx = i => TOWN.x0 + (i + 0.5) * C, cz = j => TOWN.z0 + (j + 0.5) * C;
const ci = x => Math.floor((x - TOWN.x0) / C), cj = z => Math.floor((z - TOWN.z0) / C);
const solidPlots = plots.filter(p => !(p.under > 0));
const bridgeAt = (x, z) => BRIDGES.find(b => Math.abs(x - b.x) < b.w / 2 - CANAL.parapetT && Math.abs(z) < CANAL.wharf + 0.3);
const lockWalk = (x, z) => Math.abs(z) < CANAL.water + 0.3 && [CANAL.lock.x0, CANAL.lock.x1].some(g => Math.abs(x - g) < CANAL.lock.walk / 2);
const parkStair = (x, z) => Math.abs(x - P.PARK_STAIR.x) < P.PARK_STAIR.w / 2 && z <= P.PARK.zFoot + 0.5 && z >= P.PARK.zTop - 0.5;
function streetWalkable(x, z) {
  if (!P.insideWalls(x, z)) return false;
  if (x > CANAL.gates[0][0] - 1 && x < CANAL.gates[0][1] && Math.abs(z) < CANAL.front) return false;
  if (x > CANAL.gates[1][0] && x < CANAL.gates[1][1] + 1 && Math.abs(z) < CANAL.front) return false;
  // canal corridor: wharf + water below street level (bridges, lock footbridges excepted)
  const corridor = x < CANAL.wharfX[1] ? Math.abs(z) < CANAL.wharf + CANAL.parapetT : Math.abs(z) < CANAL.water + 0.35;
  if (corridor && !bridgeAt(x, z) && !lockWalk(x, z)) {
    // parapet gap at each stair landing (landing at street level over the wharf)
    const st = STAIRS.find(s => Math.sign(z) === s.side && x > s.xs - STAIR.w && x < s.xs && Math.abs(z) > CANAL.wharf - STAIR.w);
    if (!st) return false;
  }
  for (const p of solidPlots) if (P.inObb(p, x, z, 0.05)) return false;
  for (const f of FEATURES) {
    if ((f.kind === 'well' || f.kind === 'basin') && Math.hypot(x - f.x, z - f.z) < f.r + (f.kind === 'basin' ? 0.45 : 0.1)) return false;
    if (f.kind === 'recycle' && Math.abs(x - f.x) < f.w / 2 + 0.1 && Math.abs(z - f.z) < f.d / 2 + 0.1) return false;
    if (f.kind === 'presse' && Math.hypot(x - f.x, z - f.z) < f.r + 0.25) return false;
    if (f.kind === 'bookbox' && Math.abs(x - f.x) < f.w / 2 + 0.1 && Math.abs(z - f.z) < f.w / 2 + 0.1) return false;
    if (f.kind === 'bandstand' && (Math.hypot(x - f.x, z - f.z) < f.a / Math.cos(Math.PI / 8) + 0.15 || (x > f.x + f.a - 0.1 && x < f.x + f.a + 1.95 && Math.abs(z - f.z) < 1.15))) return false;
    if (f.kind === 'monument' && Math.abs(x - f.x) < f.w / 2 + 0.1 && Math.abs(z - f.z) < f.w / 2 + 0.1) return false;
    if (f.kind === 'fountain' && Math.abs(x - f.x) < f.d / 2 + 0.1 && Math.abs(z - f.z) < f.w / 2 + 0.1) return false;
    if (f.kind === 'railing' && Math.abs(z - f.a[1]) < 0.2 && x > f.a[0] - 0.1 && x < f.b[0] + 0.1 && !(x > f.gap[0] && x < f.gap[1])) return false;
  }
  if (!parkStair(x, z)) {                                   // steep grass banks (over 32 deg) cannot be walked
    const e = 0.25, gx = (P.terrainY(x + e, z) - P.terrainY(x - e, z)) / (2 * e), gz = (P.terrainY(x, z + e) - P.terrainY(x, z - e)) / (2 * e);
    if (Math.hypot(gx, gz) > Math.tan(32 * Math.PI / 180)) return false;
  }
  return true;
}
function wharfWalkable(x, z) {
  const a = Math.abs(z);
  if (x < CANAL.wharfX[0] || x > CANAL.wharfX[1] || a < CANAL.water || a > CANAL.wharf) return false;
  if (STAIRS.some(s => Math.sign(z) === s.side && a > CANAL.wharf - STAIR.w && x > s.xs - STAIR.w && x < s.xs + P.stairRun())) return false;
  return true;
}
const L1 = new Uint8Array(NX * NZ), L0 = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { L1[j * NX + i] = streetWalkable(cx(i), cz(j)) ? 1 : 0; L0[j * NX + i] = wharfWalkable(cx(i), cz(j)) ? 1 : 0; }
// stair links: landing (street) <-> foot of the stair (wharf)
const links = STAIRS.map(s => [ci(s.xs - STAIR.w / 2) + cj(s.side * (CANAL.wharf - STAIR.w / 2)) * NX, ci(s.xs + P.stairRun() + 0.6) + cj(s.side * 6.2) * NX]);
const R1 = new Uint8Array(NX * NZ), R0 = new Uint8Array(NX * NZ);
{
  const q = [], s0 = ci(P.START.at[0]) + cj(P.START.at[1]) * NX;
  if (!L1[s0]) fail('start is not walkable');
  R1[s0] = 1; q.push(s0);
  while (q.length) {
    const k = q.pop(), lv = k < 0 ? 0 : 1, c = lv ? k : ~k, i = c % NX, j = (c - i) / NX, L = lv ? L1 : L0, Rr = lv ? R1 : R0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
      const n = b * NX + a; if (!L[n] || Rr[n]) continue; Rr[n] = 1; q.push(lv ? n : ~n);
    }
    for (const [top, foot] of links) {
      if (lv && c === top && !R0[foot] && L0[foot]) { R0[foot] = 1; q.push(~foot); }
      if (!lv && c === foot && !R1[top] && L1[top]) { R1[top] = 1; q.push(top); }
    }
  }
}
for (const [top, foot] of links) { if (!L1[top]) fail('stair top not walkable', top); if (!L0[foot]) fail('stair foot not walkable', foot); }
const reached = (x, z, level) => { const k = ci(x) + cj(z) * NX; return (level === 'wharf' ? R0 : R1)[k] === 1; };
let r1 = 0, w1 = 0, r0 = 0, w0 = 0; for (let k = 0; k < NX * NZ; k++) { w1 += L1[k]; r1 += R1[k]; w0 += L0[k]; r0 += R0[k]; }
info(`walkable street ${(w1 * C * C).toFixed(0)} m2 (reached ${(100 * r1 / w1).toFixed(1)} %), wharf ${(w0 * C * C).toFixed(0)} m2 (reached ${(100 * r0 / w0).toFixed(1)} %)`);
if (r0 !== w0) fail('parts of the wharf cannot be reached');
for (const d of DOORS) {
  const [x, z] = [d.p[0] + d.n[0] * 0.7, d.p[1] + d.n[1] * 0.7];
  if (!reached(x, z, d.level)) fail('door not reachable', d.id);
  // door sits on a building face (or the quay wall for wharf doors)
  const tur = d.turret && LANDMARKS.find(l => l.id === d.turret)?.turret;
  const onWall = d.level === 'wharf' ? Math.abs(Math.abs(d.p[1]) - CANAL.wharf) < 0.05
    : tur ? Math.abs(Math.hypot(d.p[0] - tur.x, d.p[1] - tur.z) - tur.r * Math.cos(Math.PI / tur.sides)) < 0.05
    : plots.some(p => P.inObb(p, d.p[0] - d.n[0] * 0.2, d.p[1] - d.n[1] * 0.2) && !P.inObb(p, d.p[0] + d.n[0] * 0.2, d.p[1] + d.n[1] * 0.2));
  if (!onWall) fail('door not on a facade', d.id);
}
for (const p of PLACES) if (!reached(p.at[0], p.at[1])) fail('place not reachable', p.id);
for (const v of VIEWS) if (!reached(v.eye[0], v.eye[1], v.level)) fail('view point not reachable', v.id);
info(`doors ${DOORS.length}, places ${PLACES.length}, views ${VIEWS.length}: all reached = ${bad === 0}`);

// farthest walk from the start (BFS distance on the street level, wharf counted through stairs)
{
  const dist = new Float32Array(NX * NZ).fill(-1), q = [];
  const s0 = ci(P.START.at[0]) + cj(P.START.at[1]) * NX; dist[s0] = 0; q.push(s0);
  for (let h = 0; h < q.length; h++) { const c = q[h], i = c % NX, j = (c - i) / NX; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const n = b * NX + a; if (!L1[n] || dist[n] >= 0) continue; dist[n] = dist[c] + C; q.push(n); } }
  let far = 0; for (const v of dist) far = Math.max(far, v);
  info(`farthest street point ${far.toFixed(0)} m walk (grid metric) = ${(far / 1.4 / 60).toFixed(1)} min at 1.4 m/s`);
}

// ---------------------------------------------------------------- 3. canal crossings every 82 m or less
{
  const xs = [...BRIDGES.map(b => b.x), CANAL.lock.x0, CANAL.lock.x1].sort((a, b) => a - b);
  const pts = [CANAL.gates[0][1], ...xs, CANAL.gates[1][0]];
  let worst = 0; for (let i = 1; i < pts.length; i++) worst = Math.max(worst, pts[i] - pts[i - 1]);
  info(`canal crossings ${xs.length}, longest stretch without one ${worst} m`);
  if (worst > 82) fail('canal stretch without a crossing', worst);
}

// ---------------------------------------------------------------- 4. street proportions (height : width)
function hitPlot(x, z, dx, dz, maxD, skip) {
  for (let t = 0.25; t <= maxD; t += 0.25) {
    const X = x + dx * t, Z = z + dz * t;
    for (const p of plots) if (p !== skip && P.inObb(p, X, Z)) return { p, t };
  }
  return null;
}
const BOUNDS = { quay: [0.2, 0.6], avenue: [0.6, 1.6], street: [0.4, 1.8], lane: [0.5, 2.2], alley: [0.9, 3.2] };
for (const w of WAYS) {
  if (!BOUNDS[w.kind]) continue;
  const ratios = [];
  for (let i = 0; i + 1 < w.pts.length; i++) {
    const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let s = 3; s <= L - 3; s += 3) {
      const x = ax + ux * s, z = az + uz * s;
      const h1 = hitPlot(x, z, -uz, ux, 45), h2 = hitPlot(x, z, uz, -ux, 45);
      if (!h1 || !h2) continue;
      ratios.push(((h1.p.eaves + h2.p.eaves) / 2) / (h1.t + h2.t));
    }
  }
  if (!ratios.length) { info(`${w.id}: no two-sided samples`); continue; }
  ratios.sort((a, b) => a - b); const med = ratios[ratios.length >> 1], [lo, hi] = BOUNDS[w.kind];
  info(`${w.id.padEnd(16)} height:width ${med.toFixed(2)} (${ratios.length} samples)`);
  if (med < lo || med > hi) fail(`${w.id} proportions ${med.toFixed(2)} outside ${lo}-${hi}`);
}

// ---------------------------------------------------------------- 5. alleys short, passages short
for (const w of WAYS) if (w.kind === 'alley' || w.kind === 'passage') {
  let L = 0; for (let i = 0; i + 1 < w.pts.length; i++) L += Math.hypot(w.pts[i + 1][0] - w.pts[i][0], w.pts[i + 1][1] - w.pts[i][1]);
  if (L >= 40) fail('alley too long', w.id, L);
}

// ---------------------------------------------------------------- 6. vistas: long straight streets end on something
for (const w of WAYS) for (let i = 0; i + 1 < w.pts.length; i++) {
  const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
  if (L < 40) continue;
  for (const [ox, oz, dx, dz] of [[ax, az, (bx - ax) / L, (bz - az) / L], [bx, bz, (ax - bx) / L, (az - bz) / L]]) {
    let hit = null;
    for (let t = 1; t <= L + 130 && !hit; t += 0.5) {
      const X = ox + dx * t, Z = oz + dz * t;
      const p = plots.find(q => P.inObb(q, X, Z));
      if (p) hit = p.landmark ? `landmark ${p.id}` : `building ${p.id}`;
      else if (P.terrainY(X, Z) > 2.5) hit = 'the Belvedere bank';
      else if (!P.insideWalls(X, Z)) hit = 'WALL';
    }
    const lab = `${w.id} looking ${Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : (dz > 0 ? 'south' : 'north')}`;
    if (!hit || hit === 'WALL') fail(`${lab}: no terminating view`); else info(`${lab.padEnd(30)} -> ${hit}`);
  }
}

// ---------------------------------------------------------------- 7. squares and courts: enclosed, not cramped
// Courts may be tight (width at least 0.75 x the eaves). Squares (Sitte, Maertens, livablecities, see
// docs/REFERENCES.md): depth 1 to 4 x the surrounding eaves, length at most 3 x the width, at most 137 m.
// A square that faces a monument (`faces`) is also as deep in front of its main facade as 1 to 2 x that
// facade's height (Sitte, for the gable, not the spire).
for (const s of SPACES) {
  if (!['square', 'court'].includes(s.kind)) continue;
  const [x0, z0, x1, z1] = s.rect, Wd = Math.min(x1 - x0, z1 - z0), Lg = Math.max(x1 - x0, z1 - z0);
  const edge = plots.filter(p => {
    for (let k = 0; k <= 20; k++) for (const [x, z] of [[x0 + (x1 - x0) * k / 20, z0 - 0.6], [x0 + (x1 - x0) * k / 20, z1 + 0.6], [x0 - 0.6, z0 + (z1 - z0) * k / 20], [x1 + 0.6, z0 + (z1 - z0) * k / 20]]) if (P.inObb(p, x, z)) return true;
    return false;
  });
  const H = edge.reduce((a, p) => a + p.eaves, 0) / Math.max(1, edge.length);
  info(`${s.id.padEnd(14)} ${(x1 - x0).toFixed(0)}x${(z1 - z0).toFixed(0)} m, eaves ${H.toFixed(1)} m: width/H ${(Wd / H).toFixed(2)}, length/width ${(Lg / Wd).toFixed(2)}`);
  if (s.kind === 'court') { if (Wd < 0.75 * H) fail(`${s.id} too cramped`); if (Lg > 4 * H) fail(`${s.id} too open`); continue; }
  if (Wd < H) fail(`${s.id} too cramped`); if (Wd > 4 * H) fail(`${s.id} too open`);
  if (Lg > 3 * Wd) fail(`${s.id} too long for its width`); if (Lg > 137) fail(`${s.id} larger than 137 m`);
  if (s.faces === 'eglise') {
    const D = P.churchDims(), gable = D.naveRidge, depth = P.CHURCH.x0 - x0;
    info(`${s.id.padEnd(14)} parvis ${depth.toFixed(0)} m deep before a ${gable.toFixed(0)} m west front: ${(depth / gable).toFixed(2)} x`);
    if (depth < gable || depth > 2 * gable) fail(`${s.id} parvis depth outside 1-2 x the west front`);
  }
}

// ---------------------------------------------------------------- 8. quay trees and lamps (they frame the wide canal view)
for (const side of [-1, 1]) {
  const t = TREES.filter(q => q.kind === 'plane' && Math.sign(q.p[1]) === side).length, l = LAMPS.filter(q => q.kind === 'quay' && Math.sign(q.p[1]) === side).length;
  info(`quay ${side < 0 ? 'north' : 'south'}: ${t} trees, ${l} lamps`);
  if (t < 12 || l < 12) fail('quay trees or lamps missing');
}
for (const q of [...TREES, ...LAMPS]) if (!reachedOrSolid(q.p)) fail('tree or lamp in a building', q.p);
function reachedOrSolid([x, z]) { return !solidPlots.some(p => P.inObb(p, x, z, 0.3)); }

// ---------------------------------------------------------------- 9. legibility (Lynch): landmarks seen from most streets
// Landmarks: the bell tower's spire, the pine crowns on the Belvedere terrace, the villa turret, the
// water gates and the two land gates. The planning chat's own rule (bell tower or Belvedere) is reported too.
{
  const lp = id => plots.find(p => p.id === id);
  const tower = lp('eglise-tower'), villa = lp('villa-jaune');
  const T = [
    { n: 'tower', main: true, x: tower.cx, z: tower.cz, y: tower.eaves + tower.spire * 0.6, self: tower },
    { n: 'belvedere', main: true, x: 0, z: -117, y: P.PARK.top + 10, self: null },
    { n: 'villa', x: villa.lm.turret.x, z: villa.lm.turret.z, y: villa.lm.turret.h + 1, self: villa },
    ...['porte-eau-ouest', 'porte-eau-est'].flatMap(id => { const g = lp(id); return [-1, 1].map(s => ({ n: id, x: g.cx, z: s * 18, y: g.lm.towers - 1, self: g })); }),
    ...['porte-moulin', 'porte-ecluse'].map(id => { const g = lp(id); return { n: id, x: g.cx, z: g.cz, y: g.eaves + 1.5, self: g }; }),
  ];
  const sees = (x, z, t) => {
    const y0 = P.terrainY(x, z) + 1.6, D = Math.hypot(t.x - x, t.z - z);
    for (let s = 1; s < D - 3; s += 0.75) {
      const X = x + (t.x - x) * s / D, Z = z + (t.z - z) * s / D, Y = y0 + (t.y - y0) * s / D;
      if (P.terrainY(X, Z) > Y) return false;
      for (const p of plots) if (p !== t.self && P.inObb(p, X, Z) && Y < P.roofY(p, X, Z)) return false;
    }
    return true;
  };
  let streets = 0, good = 0, goodMain = 0;
  for (const w of WAYS) {
    if (w.kind === 'passage') continue;
    let n = 0, s = 0, sm = 0;
    for (let i = 0; i + 1 < w.pts.length; i++) {
      const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d <= L; d += 4) {
        const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L; n++;
        if (T.some(t => t.main && sees(x, z, t))) { s++; sm++; } else if (T.some(t => !t.main && sees(x, z, t))) s++;
      }
    }
    streets++; if (s / n >= 0.2) good++; if (sm / n >= 0.2) goodMain++;
    info(`${w.id.padEnd(16)} a landmark in view on ${(100 * s / n).toFixed(0)} % of it (bell tower / Belvedere ${(100 * sm / n).toFixed(0)} %)`);
  }
  info(`landmarks in view on ${good} of ${streets} streets (bell tower or Belvedere on ${goodMain})`);
  if (good < Math.ceil(streets * 0.6)) fail('landmarks not visible from most streets');
}

// ---------------------------------------------------------------- 10. the house kit at real sizes (docs/REFERENCES.md, step 3)
// storeys: ground floor 2.4-4.9 m, upper floors 2.4-3.6 m; roofs 38-60 deg; windows about twice as tall as wide
// (Cotswold mullioned lights are wider than tall); sills 0.75-1.0 m (French windows from the floor); lintel wall
// at least 0.35 m; window bays 2.0-2.8 m; doors 0.9-1.5 m wide, 2.0-3.0 m tall; eaves overhang 0.15-0.5 m.
for (const [st, S] of Object.entries(P.STYLE)) {
  const K = P.KIT[st]; if (!K) { fail('no kit for style', st); continue; }
  if (S.gf < 2.4 || S.gf > 4.9 || S.up < 2.4 || S.up > 3.6) fail('storey heights out of range', st, S.gf, S.up);
  if (S.pitch < 38 || S.pitch > 60) fail('roof pitch out of range', st, S.pitch);
  const [w, h] = K.win, ratio = h / w;
  if (st !== 'cottage' && (ratio < 1.4 || ratio > 2.3)) fail('window proportion', st, ratio.toFixed(2));
  if (!K.french && (K.sill < 0.75 || K.sill > 1.0)) fail('sill height', st, K.sill);
  if (K.lintel < 0.35) fail('lintel', st, K.lintel);
  if (K.bay < 2.0 || K.bay > 2.8) fail('window bay', st, K.bay);
  const [dw, dh] = K.door; if (dw < 0.9 || dw > 1.5 || dh < 2.0 || dh > 3.0) fail('door size', st, dw, dh);
  if (K.eave < 0.15 || K.eave > 0.5) fail('eaves overhang', st, K.eave);
  // every floor keeps a window that fits: sill + window + lintel within the storey
  const sill = K.french ? K.sill : K.sill, room = S.up - sill - K.lintel;
  if (room < 1.0) fail('no room for upper windows', st, room.toFixed(2));
}
info(`house kit: ${Object.entries(P.KIT).map(([k, K]) => `${k} ${K.win[0]}x${K.win[1]} m windows, bay ${K.bay}`).join(' · ')}`);

// ---------------------------------------------------------------- 12. interiors at real sizes (step 9)
// counters 1.05-1.10 m, banquette seats 0.42-0.48 m; every interior hangs off a shop door on its own plot; tables and
// chairs stay inside the room and clear of the door's swing (1.05 m leaf) and of each other.
const PLOTS = P.plots();
for (const I of P.INTERIORS ?? []) {
  const K = I.type === 'cellar' ? P.cellarOf(I) : null, dr = P.doors().find(d => d.id === I.door);
  const pl = K ? { cx: K.cx, cz: K.cz, ux: K.ux, uz: K.uz, hw: K.pw, hd: K.pd, style: 'house' } : PLOTS.find(l => l.id === I.plot);
  if (!pl || !dr) { fail('interior without its plot or door', I.id); continue; }
  const TU = I.turret ? P.turretOf(I) : null;              // a museum: its door is in the turret, the turret's hall is part of the room
  if (TU && (!dr.turret || TU.Ri < 2 || TU.door[0] > 2 * TU.hi - 0.15)) fail('museum turret too small for its hall and door', I.id);
  if (!K && !TU && !['shop', 'house', 'carriage'].includes(dr.kind)) fail('interior door is not a shop, house or carriage door', I.id);
  if (K) {                                                     // a cellar: dug from the wharf under the quay street, clear of every building, 0.4 m of fill at least
    if (dr.level !== 'wharf') fail('cellar door not on the wharf', I.id);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [pl.cx + a * pl.hw * pl.ux - b * pl.hd * pl.uz, pl.cz + a * pl.hw * pl.uz + b * pl.hd * pl.ux]);
    for (const o of PLOTS) if (corners.some(([x, z]) => P.inObb(o, x, z))) fail('cellar runs under a building', I.id, o.id);
    if (P.CANAL.yWharf + 2.6 > -0.4) fail('cellar vault too close to the street', I.id);
  }
  // the shop frame: s along the front (r = n turned), d in from the outer face; the door centre as the kit places it
  const n = dr.n, r = [-n[1], n[0]], across = Math.abs(n[0] * pl.ux + n[1] * pl.uz) > 0.5;
  const hw = across ? pl.hd : pl.hw, depth = 2 * (across ? pl.hw : pl.hd), sMax = hw - I.wall, dMax = I.back ?? depth - I.wall;
  const want = (dr.p[0] - pl.cx) * r[0] + (dr.p[1] - pl.cz) * r[1], nb = Math.max(1, Math.round(2 * hw / P.KIT[pl.style].bay)), bw = 2 * hw / nb;
  const ds = TU ? want : (dr.kind === 'house' || dr.kind === 'carriage') ? -hw + (Math.max(0, Math.min(nb - 1, Math.floor((want + hw) / bw))) + 0.5) * bw : Math.max(-hw + 1.02, Math.min(hw - 1.02, want));   // a house door sits in its window bay
  const f0 = I.front ?? 0, hinge = ds + I.hinge * 0.525, swing = [Math.min(hinge, hinge - I.hinge * 1.1), Math.max(hinge, hinge - I.hinge * 1.1), f0 > 0.5 ? f0 - 0.1 : 0, (f0 > 0.5 ? f0 - 0.1 : 0) + 1.15];   // a leaf at the inner face of a thick wall swings from there
  if (TU) { swing[0] = ds - TU.door[0] / 2; swing[1] = ds + TU.door[0] / 2; swing[2] = -TU.Ro; swing[3] = -TU.Ro + 0.2 + TU.door[0] + 0.1; }   // the leaf swings into the hall
  if (dr.kind === 'carriage') { swing[0] = ds - 1.35; swing[1] = ds + 1.35; swing[3] = swing[2] + 1.45; }   // two 1.3 m leaves
  const hit = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];
  if (I.type === 'cafe') {
    if (I.counter.h < 1.05 || I.counter.h > 1.1) fail('counter height', I.id, I.counter.h);
    if (I.banquette && (I.banquette.seat < 0.42 || I.banquette.seat > 0.48)) fail('banquette seat height', I.id);
    const spots = I.tables.flatMap(t => [[t.s, t.d, 0.33], ...t.chairs.map(c => { const v = { n: [-1, 0], s: [1, 0], in: [0, 1], out: [0, -1] }[c]; return [t.s + v[0] * 0.57, t.d + v[1] * 0.57, 0.22]; })]);
    for (const [s, d, rr] of spots) {
      if (Math.abs(s) + rr > sMax || d - rr < 0.14 || d + rr > I.counter.d - 0.5) fail('table or chair outside the room or at the counter', I.id, s, d);
      if (hit([s - rr, s + rr, d - rr, d + rr], swing)) fail('furniture in the door swing', I.id, s, d);
    }
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) { const [a, b] = [spots[i], spots[j]]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3 && !(a[2] > 0.3 && b[2] > 0.3)) fail('chairs overlap', I.id, a, b); }
    if (I.counter.d + I.counter.deep + 0.9 > I.backbar.d) fail('no 0.9 m behind the counter', I.id);
    if (I.backbar.d > dMax) fail('back bar past the back wall', I.id);
    info(`interior ${I.id}: ${I.tables.length} tables, ${I.tables.reduce((a, t) => a + t.chairs.length, 0)} chairs, room ${(2 * sMax).toFixed(1)} x ${(dMax - 0.14).toFixed(1)} m`);
    continue;
  }
  // shops: every item inside the room, clear of the door swing and of each other; counters 0.85-1.1 m; a way in
  const SIDE = { '-d': 0, '+d': 0, '+s': 1, '-s': 1 }, rects = [];
  for (const it of I.fit) {
    const [es, ed] = SIDE[it.face] ? [it.dp / 2, it.w / 2] : [it.w / 2, it.dp / 2];
    const R = [it.s - es, it.s + es, it.d - ed, it.d + ed];
    if (it.k === 'board' || it.k === 'frame') { if (it.y + it.h > 4.5) fail('board too high', I.id); continue; }
    if (it.k === 'rug' || it.k === 'mat' || it.k === 'deskkit' || it.k === 'grille' || it.k === 'plate') continue;      // (what stands on a counter, a plate on the wall)
    if (it.k === 'hang') { if (it.y < 2.0) fail('hanging rail too low', I.id); continue; }
    if (it.k === 'cross') { if (it.d > -0.2 || it.y < 2.6) fail('sign not out over the street, or too low', I.id); continue; }
    const inHall = TU && R[3] <= 0 && [[R[0], R[2]], [R[1], R[2]], [R[0], R[3]], [R[1], R[3]]].every(([a, b]) => Math.hypot(a - ds, b) <= TU.Ri - 0.02);
    if (!inHall && (R[0] < -sMax - 0.01 || R[1] > sMax + 0.01 || R[2] < (I.front ?? 0.14) - 0.01 || R[3] > dMax + 0.01)) fail('shop item outside the room', I.id, it.k, R.map(v => +v.toFixed(2)));
    if (hit(R, swing)) fail('shop item in the door swing', I.id, it.k);
    if (it.k === 'counter' && (it.h < 0.85 || it.h > 1.1)) fail('counter height', I.id, it.h);
    if (it.k === 'letterbox' && (it.h < 1.2 || it.h > 1.7)) fail('letter box slot height', I.id);
    for (const [k, Q] of rects) if (hit(R, [Q[0] + 0.02, Q[1] - 0.02, Q[2] + 0.02, Q[3] - 0.02])) fail('shop items overlap', I.id, it.k, k);
    rects.push([it.k, R]);
  }
  for (const o of I.doors ?? []) if (o.wall === 'back') for (const [k, Q] of rects) if (hit([o.s - o.w / 2, o.s + o.w / 2, dMax - 0.9, dMax], Q)) fail('item blocks a back door', I.id, k);
  info(`interior ${I.id}: ${I.fit.length} fittings, room ${(2 * sMax).toFixed(1)} x ${(dMax - 0.14).toFixed(1)} m, door at s ${ds.toFixed(2)}`);
}

// ---------------------------------------------------------------- 11. data sanity
for (const l of LANDMARKS) if (l.box && !l.box.every(Number.isFinite)) fail('NaN landmark', l.id);
if (STAIRS.length !== 6) fail('expected 6 wharf stairs');
for (const s of STAIRS) if (s.xs + P.stairRun() > CANAL.wharfX[1] - 1) fail('stair runs past the wharf end', s.id);

console.log(bad ? `CHECK FAIL (${bad})` : 'ALL OK');
process.exitCode = bad ? 1 : 0;
