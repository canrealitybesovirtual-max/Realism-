// Cendrevoir: where the street furniture stands (pure data and rules: build.mjs takes its colliders from here, street.mjs
// draws it, test.mjs checks it). French municipal logic:
// - the whole old town is a pedestrian area (aire pietonne): B54 at the two land gates with "sauf riverains 6h-11h", B55
//   on the way out; the north bank is the core, closed by bollards at the south head of each bridge (B54 again there);
// - bollards also before the narrow lanes and vaulted passages, gaps 1.35-1.4 m (French accessibility rule: 1.4 m between
//   posts, 1.2 m at a single tight spot); the middle two of a vehicle row lift out for residents and the fire engine;
// - weight limit 3.5 t at both heads of the old arched bridges; Rue du Four and Cotswold Lane are one-way uphill from the
//   quay (C12 at their foot, B1 "sauf cyclistes" at the far end); Ruelle du Puits is a dead end (C13a); height limits
//   over the passages, 30 cm under the real headroom; no parking on market day on Place du Marche;
// - way out: white direction blades to Colmar, Haut-Val, Sainte-Odile on the south quay and at the gates;
// - fire hydrants less than 200 m apart: red pillars (DN100) on the quays, the market and Rue des Jardins, flush covers in the
//   lanes where a pillar would be in the way, each with a yellow plate on the nearest wall giving the measured distances;
// - iron grates round the plane trees in the paving, setted pits round the limes (the kerb is 0.6 m from their trunks),
//   iron guards round the smaller trunks; granite corner stones (chasse-roues) at lane mouths, porches, the carriage door.
import * as P0 from './plan.mjs';
const S = [0, 1], N = [0, -1], E = [1, 0], W = [-1, 0];
const row = (id, c, u, n, gap, o = {}) => Array.from({ length: n }, (_, k) => { const s = (k - (n - 1) / 2) * gap;
  return { row: id, p: [c[0] + u[0] * s, c[1] + u[1] * s], k, lift: !!o.lift && Math.abs(k - (n - 1) / 2) < 1, lean: o.lean === k ? o.dir : null }; });
export function bollards(P) {
  const out = [], zq = P.CANAL.wharf + P.CANAL.parapetT + 0.45;
  out.push(...row('porte-moulin', [-77.32, 86.4], E, 5, 1.35, { lift: true }), ...row('porte-ecluse', [77.32, 86.4], E, 5, 1.35, { lift: true }));
  for (const b of P.BRIDGES) out.push(...row(b.id, [b.x, zq], E, b.main ? 6 : 4, 1.4, { lift: true }));
  out.push(...row('rue-du-four', [33, -22.3], E, 4, 1.4, { lift: true, lean: 3, dir: [0.75, 0.66] }), ...row('cotswold-lane', [-78, -22.3], E, 4, 1.4, { lift: true }));
  out.push(...row('ruelle-du-puits', [-82.2, -58], S, 2, 1.4), ...row('passage-fontaine', [-15.3, -48], S, 2, 1.4), ...row('porche-ouest', [-6.5, 52], S, 2, 1.4), ...row('porche-est', [6.5, 52], S, 2, 1.4));
  return out;
}
// sign faces: art, width, height (m); a post carries them bottom edge at 2.2 m or more, over head height
const SZ = { B54: [0.5, 0.5], B55: [0.5, 0.5], C12: [0.45, 0.45], C13a: [0.45, 0.45], B1: [0.45, 0.45], B13: [0.45, 0.45], B12: [0.45, 0.45], B6a1: [0.45, 0.45], panel: [0.5, 0.21], panel3: [0.5, 0.32] };
const pan = (...t) => ({ art: t.length > 2 ? 'panel3' : 'panel', t });
export const onPave = (T, x, z) => T.plots.some(p => p.pave > 0 && p.front && Math.abs((x - p.front[0]) * p.ux + (z - p.front[1]) * p.uz) <= p.hw && (() => { const d = (x - p.front[0]) * p.out[0] + (z - p.front[1]) * p.out[1]; return d >= 0 && d <= p.pave; })());
export function signPosts(P, T) {
  const out = [], zq = P.CANAL.wharf + P.CANAL.parapetT + 0.5;
  // right side of the road for whoever reads it; back to back at the gates (B55 takes no panel)
  for (const s of [-1, 1]) out.push({ id: s < 0 ? 'porte-moulin' : 'porte-ecluse', p: [s * 80.75, 86.4], f: [{ n: S, l: [{ art: 'B54' }, pan('SAUF RIVERAINS', '6h - 11h')] }, { n: N, l: [{ art: 'B55' }] }] });
  for (const b of P.BRIDGES) {
    out.push({ id: b.id + '-s', p: [b.x + b.w / 2 + 0.5, zq], f: [{ n: S, l: [{ art: 'B54' }, pan('SAUF RIVERAINS', '6h - 11h'), { art: 'B13', t: ['3,5 t'] }] }] });
    out.push({ id: b.id + '-n', p: [b.x - b.w / 2 - 0.5, -zq], f: [{ n: N, l: [{ art: 'B13', t: ['3,5 t'] }] }] });
  }
  out.push({ id: 'four-s', p: [35.72, -22.0], f: [{ n: S, l: [{ art: 'C12' }] }] }, { id: 'cotswold-s', p: [-75.28, -22.0], f: [{ n: S, l: [{ art: 'C12' }] }] });
  out.push({ id: 'four-n', p: [30.45, -34.3], f: [{ n: N, l: [{ art: 'B1' }, pan('SAUF', 'CYCLISTES')] }] });
  out.push({ id: 'porche-o', p: [-6.35, 49.6], f: [{ n: E, l: [{ art: 'B12', t: ['3,9 m'] }] }] }, { id: 'porche-e', p: [6.35, 54.4], f: [{ n: W, l: [{ art: 'B12', t: ['3,9 m'] }] }] });
  out.push({ id: 'cotswold-n', p: [-15.6, -86.6], f: [{ n: E, l: [{ art: 'B1' }, pan('SAUF', 'CYCLISTES')] }] });
  out.push({ id: 'puits', p: [-81.2, -60.45], f: [{ n: E, l: [{ art: 'C13a' }] }] });
  out.push({ id: 'marche', p: [81.6, -35.6], f: [{ n: S, l: [{ art: 'B6a1' }, pan('MARCHÉ', 'VENDREDI', '4h - 15h')] }] });
  // direction blades: [text, km, way it points]; on the quay pavement's corner by the two streets that lead out, and by the Pont-Neuf
  out.push({ id: 'dir-moulin', p: [-84.02, 17.95], b: [['Colmar', 14, S], ['Haut-Val', 3, S]] }, { id: 'dir-ecluse', p: [82.6, 17.95], b: [['Sainte-Odile', 9, S], ['Sélestat', 17, S]] });
  out.push({ id: 'dir-pont', p: [-7.6, 17.95], b: [['Colmar', 14, W], ['Haut-Val', 3, W], ['Sainte-Odile', 9, E]] });
  for (const q of out) {
    q.y = P.terrainY(...q.p) + (onPave(T, ...q.p) ? 0.12 : 0); let top = 2.2;
    for (const f of q.f ?? []) { let y = 2.2 + (f.l[0].art === 'B55' ? 0.205 : 0); for (const it of [...f.l].reverse()) { [it.w, it.h] = SZ[it.art]; it.y = q.y + y + it.h / 2; y += it.h + 0.035; } top = Math.max(top, y); }
    (q.b ?? []).forEach((b, k) => { b.y = q.y + 2.42 + (q.b.length - 1 - k) * 0.285; top = Math.max(top, 2.42 + (q.b.length - 1 - k) * 0.285 + 0.14); });
    q.h = top + 0.03;
  }
  return out;
}
export const wallSigns = () => [   // flat on a wall (centre, facing): the headroom over the vaulted passage (the porches have French windows right over their arch: theirs stand on posts)
  { id: 'fontaine-h', c: [-16, 3.9, -48], n: E, l: [{ art: 'B12', t: ['3,2 m'] }] },
].map(q => { let y = q.c[1]; for (const it of q.l) { [it.w, it.h] = SZ[it.art]; it.y = y; y -= it.h / 2 + 0.03 + 0.085; } return q; });
export const HYDRANTS = [   // red pillars: the big outlet toward the street
  { no: 3, p: [-47.6, 18.05], n: N, y: 0.12 }, { no: 5, p: [55.0, -18.05], n: S, y: 0.12 }, { no: 8, p: [56.4, -35.5], n: N, y: 0 }, { no: 11, p: [-23.4, 73.3], n: S, y: 0.12 }];
export const COVERS = [   // flush covers: the long side along `u`
  { no: 2, p: [-102.2, -55.5], u: S }, { no: 4, p: [-12.7, -37.2], u: E }, { no: 6, p: [-40.6, 55.6], u: E }, { no: 9, p: [76.3, 62.6], u: S }, { no: 10, p: [-5.4, 73.4], u: E }, { no: 7, p: [40.4, 55.5], u: E }];
// corner stones: foot centre, the way it leans back (toward the wall's corner), size, y; iron = a cast-iron scroll guard
export const CORNERS = (() => { const c = [], add = (x, z, lx, lz, o = {}) => c.push({ p: [x, z], l: [lx, lz], h: 0.52, r: 0.2, y: 0, ...o });
  for (const [x, z, sx, sz] of [[-5, -35, 1, -1], [5, -35, -1, -1]]) add(x + sx * 0.05, z + sz * 0.05, -sx, -sz);                       // Rue du Pont's mouth on the square (the other lanes have a downpipe on that corner)
  for (const [x, z, sx] of [[30, -21, 1], [74, -21, 1]]) add(x + sx * 0.12, z - 0.22, -sx, 0);              // the quay ends of Rue du Four and Rue des Tanneurs, on the lane's side of the kerb
  for (const [x, z, sx, sz] of [[-7, 50, 1, 1], [-7, 54, 1, -1], [7, 50, -1, 1], [7, 54, -1, -1], [-21, 54, -1, -1], [21, 54, 1, -1]]) add(x + sx * 0.04, z + sz * 0.1, 0, -sz, { iron: Math.abs(x) === 7, h: Math.abs(x) === 7 ? 0.6 : 0.48, out: [0, sz] });   // the jambs of the passages
  for (const s of [-1, 1]) add(103.93, -57.66 + s * 1.5, 1, 0, { y: 0.12, h: 0.45, r: 0.17 });                                   // the workshop's carriage door
  return c; })();
export const inPaving = t => (t.kind === 'plane' && t.p[1] > -110) || t.kind === 'lime';
export const hash = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };   // the tree's own size (index.html draws it with the same hash)
export const treeScale = t => 0.85 + 0.3 * hash(t.p[1], t.p[0]);
export const GRATE_R = 0.76, PIT = 0.55, GUARD_R = 0.36, GUARD_H = 1.55;

export function layoutStreet(P, T) {
  const L = { bollards: bollards(P), posts: signPosts(P, T), walls: wallSigns(), hydrants: HYDRANTS, covers: COVERS.map(c => ({ ...c })), corners: CORNERS, colliders: [] }, cols = L.colliders;
  const trees = P.TREES.filter(inPaving).map(t => ({ p: t.p, kind: t.kind, r: treeScale(t) }));
  L.grates = trees.filter(t => t.kind === 'plane'); L.pits = trees.filter(t => t.kind === 'lime');
  L.guards = trees.filter(t => t.r < (t.kind === 'lime' ? 0.95 : 0.915));                                     // the younger trunks
  // the plate for a flush cover: the nearest blank piece of wall that faces it, distances measured from the plate
  for (const c of L.covers) { let best = null;
    for (const pl of T.plots) { if (pl.church || (pl.style === 'house' && pl.id !== 'ecluse-e.3') || pl.style === 'stone') continue;   // most of those carry open shutters beside every window
      for (const [fu, fn, half, along] of [[1, 0, pl.hw, pl.hd], [-1, 0, pl.hw, pl.hd], [0, 1, pl.hd, pl.hw], [0, -1, pl.hd, pl.hw]]) {
        const nx = fu * pl.ux - fn * pl.uz, nz = fu * pl.uz + fn * pl.ux, x0 = pl.cx + nx * half, z0 = pl.cz + nz * half, d = (c.p[0] - x0) * nx + (c.p[1] - z0) * nz; if (d < 0.5 || d > 7) continue;
        const s0 = (c.p[0] - x0) * nz - (c.p[1] - z0) * nx;                                          // along the wall, + to the right for the reader (right = [nz, -nx])
        for (let o = 0; o < 6; o = o > 0 ? -o : -o + 0.1) { const s = s0 + o; if (Math.abs(s) > along - 0.35) continue;
          const x = x0 + nz * s, z = z0 - nx * s, sc = Math.hypot(d, o); if (best && sc >= best.sc) continue;
          if (blank(T, x, z, nx, nz, 1.95, 0.12, 0.16) && !T.plots.some(q => q !== pl && P.inObb(q, x + nx * 0.12, z + nz * 0.12, 0))) best = { sc, x, z, n: [nx, nz], d, o: -o }; } } }
    if (best) c.plate = { c: [best.x, P.terrainY(best.x, best.z) + 1.95, best.z], n: best.n, front: best.d, side: best.o }; }
  // thin colliders (thin: things that fall or walk look for the ground beside them, not for their tops: index.html groundAt)
  const cyl = (x, y, z, r, h, tag) => cols.push({ t: 'cyl', c: [x, y + h / 2, z], r, hh: h / 2, tag, thin: true });
  for (const b of L.bollards) cyl(b.p[0], P.terrainY(...b.p), b.p[1], 0.075, 0.98, 'street bollard');
  for (const q of L.posts) cyl(q.p[0], q.y, q.p[1], 0.035, q.h, 'sign post');
  for (const h of L.hydrants) cyl(h.p[0], h.y, h.p[1], 0.17, 0.95, 'fire hydrant');
  for (const c of L.corners) cyl(c.p[0], c.y, c.p[1], c.iron ? 0.13 : c.r * 0.85, c.h, 'corner stone');
  for (const t of L.guards) cyl(t.p[0], 0, t.p[1], GUARD_R + 0.02, GUARD_H, 'tree guard');
  return L;
}
// a blank piece of wall (half width w, half height h round y): no window, house door or shopfront on it
export function blank(T, x, z, nx, nz, y, w, h) {   // T.interiors: the see-through windows of the flats and shops
  const along = (px, pz) => (px - x) * nz - (pz - z) * nx, off = (px, pz) => Math.abs((px - x) * nx + (pz - z) * nz);
  for (const wn of T.windows) { const q = wn.q; if (off(q[0][0], q[0][2]) > 0.5 || Math.abs(wn.n[0] * nx + wn.n[2] * nz) < 0.9) continue; const s = q.map(v => along(v[0], v[2])), ys = q.map(v => v[1]), m = Math.max(0.3, Math.min(1.3, Math.max(...s) - Math.min(...s)) * 0.5 + 0.05);   // its open shutters lie on the wall beside it
    if (Math.min(...s) - m < w && Math.max(...s) + m > -w && Math.min(...ys) - 0.2 < y + h && Math.max(...ys) + 0.2 > y - h) return false; }
  for (const I of T.interiors ?? []) for (const wn of I.sunWins ?? []) { const q = wn.q; if (off(q[0][0], q[0][2]) > 0.75 || Math.abs(wn.n[0] * nx + wn.n[1] * nz) < 0.9) continue; const s = q.map(v => along(v[0], v[2])), ys = q.map(v => v[1]), m = Math.max(0.3, Math.min(1.3, Math.max(...s) - Math.min(...s)) * 0.5 + 0.05); if (Math.min(...s) - m < w && Math.max(...s) + m > -w && Math.min(...ys) - 0.3 < y + h && Math.max(...ys) + 0.3 > y - h) return false; }
  for (const d of T.houseDoors) { const a = [d.o[0] + d.r[0] * d.s0, d.o[1] + d.r[1] * d.s0], b = [d.o[0] + d.r[0] * d.s1, d.o[1] + d.r[1] * d.s1]; if (off(...a) > 0.5 || Math.abs(d.n[0] * nx + d.n[1] * nz) < 0.9) continue;
    const s = [along(...a), along(...b)]; if (Math.min(...s) - 0.6 < w && Math.max(...s) + 0.6 > -w && y - h < 3) return false; }
  for (const d of P0.DOORS) if (d.p && d.n && off(...d.p) < 0.5 && Math.abs(d.n[0] * nx + d.n[1] * nz) > 0.9 && Math.abs(along(...d.p)) < (d.kind === 'carriage' ? 2.7 : 1.2) && y - h < 3.2) return false;
  for (const f of T.shopFronts) { if (off(f.a[0], f.a[2]) > 0.5 || Math.abs((f.n?.[0] ?? 0) * nx + (f.n?.[2] ?? 0) * nz) < 0.9) continue; const s = [along(f.a[0], f.a[2]), along(f.b[0], f.b[2])]; if (Math.min(...s) - 0.3 < w && Math.max(...s) + 0.3 > -w && y - h < 4) return false; }
  return true;
}
// what test.mjs asks: nothing in a building, on a door's way, a bench, a stair, a stall, a lamp, another object; walks stay open
export function streetIssues(P, T) {
  const L = T.street, bad = [], solids = [...L.bollards.map(b => ['bollard', b.p, 0.075]), ...L.posts.map(b => ['post ' + b.id, b.p, 0.04]), ...L.hydrants.map(b => ['hydrant ' + b.no, b.p, 0.2])];
  const flats = [...L.covers.map(c => ['cover ' + c.no, c.p, 0.33]), ...L.grates.map(t => ['grate', t.p, GRATE_R]), ...L.pits.map(t => ['pit', t.p, PIT])], guards = L.guards.map(t => ['guard', t.p, GUARD_R]);
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const [k, p, r] of [...solids, ...flats, ...guards]) { if (T.plots.some(q => P.inObb(q, p[0], p[1], r - 0.02))) bad.push([k, 'in a building', p]);
    if (/cover|grate|pit/.test(k)) for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7]]) if (onPave(T, p[0] + a * r, p[1] + b * r) !== onPave(T, ...p)) { bad.push([k, 'on a kerb', p]); break; } }
  for (const [k, p, r] of solids) {
    for (const d of T.houseDoors) { const m = [d.o[0] + d.r[0] * (d.s0 + d.s1) / 2 + d.n[0] * 0.8, d.o[1] + d.r[1] * (d.s0 + d.s1) / 2 + d.n[1] * 0.8]; if (D(p, m) < 1 + r) bad.push([k, 'before a door', d.id]); }
    for (const d of [...T.houseDoors.map(d => ({ id: d.id, m: [d.o[0] + d.r[0] * (d.s0 + d.s1) / 2, d.o[1] + d.r[1] * (d.s0 + d.s1) / 2], n: d.n })), ...T.doors.filter(d => d.n && d.level !== 'wharf').map(d => ({ id: d.id, m: d.p, n: d.n }))]) {   // nor straight ahead of whoever comes out
      const dx = p[0] - d.m[0], dz = p[1] - d.m[1], o = dx * d.n[0] + dz * d.n[1]; if (o > 0 && o < 4.5 && Math.abs(dz * d.n[0] - dx * d.n[1]) < 0.9 + r) bad.push([k, 'on the axis of a door', d.id]); }
    for (const d of T.doors) if (d.n && d.level !== 'wharf' && D(p, [d.p[0] + d.n[0], d.p[1] + d.n[1]]) < 1.1 + r) bad.push([k, 'before a shop door', d.id]);
    for (const b of P.BENCHES) if (!b.y && D(p, [b.p[0] + b.face[0] * 0.3, b.p[1] + b.face[1] * 0.3]) < 1.25 + r) bad.push([k, 'at a bench', b.p]);
    for (const s of P.STAIRS) if (D(p, [s.xs - 0.65, s.side * 9.6]) < 1.4) bad.push([k, 'at a stair', s.id]);
    for (const m of P.MARKET) if (Math.abs(p[0] - m.x) < 1.6 && Math.abs(p[1] - m.z) < 1.3) bad.push([k, 'at a stall']);
    for (const o of [...P.LAMPS.filter(l => l.kind !== 'console'), ...P.TREES, ...P.BINS, ...P.BIKE_STANDS]) if (D(p, o.p) < 0.85 + r) bad.push([k, 'against a lamp, tree, bin or bike', o.p]);
    for (const e of P.PROPS) if (!e.wall && (e.y ?? 0) > -1 && D(p, e.p) < 0.8 + r) bad.push([k, 'against', e.m]);
  }
  for (const c of L.corners) for (const e of P.PROPS) if (!e.wall && (e.y ?? 0) > -1 && D(c.p, e.p) < 0.7) bad.push(['corner stone', 'against', e.m]);
  for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) if (D(solids[i][1], solids[j][1]) < 0.5) bad.push([solids[i][0], solids[j][0], 'touch']);
  for (const c of L.covers) if (!c.plate) bad.push(['cover without a plate', c.no]);
  for (const w of L.walls) { const it = w.l[w.l.length - 1], lo = it.y - it.h / 2, hi = w.l[0].y + w.l[0].h / 2; if (!blank(T, w.c[0], w.c[2], w.n[0], w.n[1], (lo + hi) / 2, 0.25, (hi - lo) / 2)) bad.push(['wall sign on an opening', w.id]); if (lo < 2) bad.push(['wall sign too low', w.id]); }
  for (const id of new Set(L.bollards.map(b => b.row))) { const r = L.bollards.filter(b => b.row === id); for (let k = 1; k < r.length; k++) if (D(r[k].p, r[k - 1].p) - 0.15 < 1.19) bad.push(['bollard gap', id]); }
  return bad;
}
