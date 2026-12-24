// Cendrevoir house kit (step 3): every house built from its plot at real sizes (sizes: KIT in plan.mjs).
// Floors from the style's storey heights; window bays from the frontage; walls with real openings (the
// reveals have depth) holding framed glass, panelled doors with fanlights and steps, or timber shopfronts;
// stone sills, casings, lintels with keystones or Cotswold drip moulds; shutters, window boxes, balconies with
// wrought-iron rails; Alsace timber framing on jettied upper floors; plinths, belt courses and cornices;
// roofs with real thickness, overhanging eaves and verges, ridge tiles, dormers and chimneys with pots; canal
// houses with crow-stepped, neck or bell gables and a hoist beam. Party walls stay blind.
// Small parts use one atlas texture ('kit'): glass, door planks, paint, louvres, wrought iron, geraniums, terracotta.
import * as P from './plan.mjs';
import { gateBody } from './gatehouse.mjs';

const UP = [0, 1, 0], DOWN = [0, -1, 0], WHITE = [1, 1, 1];
const shutHash = str => { let x = 2166136261; for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); } return ((x >>> 0) % 100000) / 100000; };   // own hash: the house's random draws stay as they were
export const AT = 256, CELL = { pane: [0, 0, 64, 96], door: [64, 0, 64, 96], paint: [128, 0, 32, 96], shutter: [160, 0, 32, 96],
  grille: [192, 0, 64, 48], flower: [192, 48, 64, 32], pot: [192, 80, 64, 16],
  // whole windows and doors (frame, glazing bars, panels drawn in), stretched over the opening
  winFr3: [0, 96, 36, 64], winFr4: [36, 96, 38, 74], winSash: [74, 96, 34, 66], winMul: [108, 96, 40, 34], winAtt: [148, 96, 26, 37], doorPan: [174, 96, 36, 88], doorPlank: [210, 96, 32, 68],
  sh0: [0, 184, 32, 72], sh1: [32, 184, 32, 72], sh2: [64, 184, 32, 72], sh3: [96, 184, 32, 72], sh4: [128, 184, 32, 72], sh5: [160, 184, 32, 72], sh6: [192, 184, 32, 72], sh7: [224, 184, 32, 72] };   // shutter leaves: louvred / plank / half-panel, fresh to peeled
for (let i = 0; i < 8; i++) { const [x, y, w, h] = CELL['sh' + i]; CELL['sh' + i + 'm'] = [x + w, y, -w, h]; }                       // and mirrored: neighbours do not peel alike
const SHUTTER = ['#566b4c', '#4b6375', '#7a3f35', '#6e6046', '#5b5f63', '#8b6f45', '#5f7c74', '#8aa3b5', '#a3b48e', '#c49a4a', '#3e5c6e', '#9b5a3c', '#c8c2b2', '#6f8f6a'];   // Alsace: sage, blue-grey, oxblood, ochre, pale blue, off-white
const DOORCOL = ['#5c7065', '#6b5d50', '#744f49', '#4f6072', '#5d5c5a', '#84694c', '#706259'];
const FASCIA = ['#4d675c', '#704843', '#4b5c70', '#55514c', '#85704e', '#606c54'];
const TIMBER = ['#624838', '#664a40', '#5d5a55', '#6e5744'];      // oiled oak, ox-blood, weathered grey, brown (on 'timber', a neutral grain: on 'wood' they came out black)
const BOXCOL = ['#5b4a36', '#4e5a3c', '#6a5a46'];
// The town blocks (two on each side of the avenue, the quay and Rue des Jardins fronts) are not one architect's: by plot,
// 0 iron balconies on two floors and French windows all the way up; 1 a noble first floor under pediments, shuttered windows
// with sills above it, low ones under the eaves, chained corners; 2 rosy sandstone trim, pilasters every second bay, keystones,
// the upper balcony on the third floor; 3 buff brick with stone chains and flat arches. Ground and first floors keep their openings (rooms, balconies).
const BLOCKS = { 'ilot-o-n.0': 1, 'ilot-o-n.1': 2, 'ilot-o-n.2': 3, 'ilot-o-e1.0': 1, 'ilot-o-e2.0': 2, 'ilot-e-w1.0': 3, 'ilot-e-w2.0': 1, 'ilot-o-s.1': 1, 'ilot-o-w.0': 2, 'ilot-o-w.1': 1,
  'ilot-e-n.0': 2, 'ilot-e-n.2': 1, 'ilot-e-n.3': 3, 'ilot-e-s.0': 2, 'ilot-e-s.1': 1, 'ilot-e-e.0': 1, 'ilot-e-e.1': 2 };
const BRICKC = { 'ilot-o-n.2': '#d2c1a8', 'ilot-e-w1.0': '#c9b39c', 'ilot-e-n.3': '#d8c8ac' };
function hrng(str) { let h = 2166136261; for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6D2B79F5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];

// floor levels of a plot: the style's heights, scaled to the plot's eaves (landmarks give eaves, not storeys)
export function floorsOf(p) {
  const st = P.STYLE[p.style], n = Math.max(1, p.storeys);
  let hs = [st.gf, ...Array(n - 1).fill(st.up)];
  const sum = hs.reduce((a, b) => a + b, 0), want = p.eaves - P.PLINTH;
  if (Math.abs(sum - want) > 0.05) hs = hs.map(h => h * want / sum);
  let y = P.PLINTH; return hs.map((h, f) => { const L = { f, y, h }; y += h; return L; });
}

export function buildHouses(A, cols, plots, doors, H) {
  const { hexRGB, colBox } = H, placed = new Set();
  const C = h => hexRGB(h), mulc = (c, k) => c.map(v => v * k);

  // ------------------------------------------------ a face frame: origin o on the wall, r along it, n out of it
  const F_ = (o, r, n, hw) => ({ o, r, n, hw, W: (s, y, d) => [o[0] + r[0] * s + n[0] * d, y, o[1] + r[1] * s + n[1] * d],
    out: [n[0], 0, n[1]], inn: [-n[0], 0, -n[1]], R: [r[0], 0, r[1]], L: [-r[0], 0, -r[1]] });
  const q4 = (m, F, a, b, c, d, col, face) => A.quad(m, F.W(...a), F.W(...b), F.W(...c), F.W(...d), col, face);
  // box in face coordinates; faces: o (outer), i, l, r, t, b
  function fbox(m, F, s0, s1, y0, y1, d0, d1, col, faces = 'olrtb') {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4 || d1 - d0 < 1e-4) return;
    if (faces.includes('o')) q4(m, F, [s0, y0, d1], [s0, y1, d1], [s1, y1, d1], [s1, y0, d1], col, F.out);
    if (faces.includes('i')) q4(m, F, [s0, y0, d0], [s0, y1, d0], [s1, y1, d0], [s1, y0, d0], col, F.inn);
    if (faces.includes('l')) q4(m, F, [s0, y0, d0], [s0, y1, d0], [s0, y1, d1], [s0, y0, d1], col, F.L);
    if (faces.includes('r')) q4(m, F, [s1, y0, d0], [s1, y1, d0], [s1, y1, d1], [s1, y0, d1], col, F.R);
    if (faces.includes('t')) q4(m, F, [s0, y1, d0], [s1, y1, d0], [s1, y1, d1], [s0, y1, d1], col, UP);
    if (faces.includes('b')) q4(m, F, [s0, y0, d0], [s1, y0, d0], [s1, y0, d1], [s0, y0, d1], col, DOWN);
  }
  // an atlas quad facing `face`: (s0..s1) x (y0..y1) at depth d, texture cell scaled at 32 px per metre (capped to the cell)
  function aquad(cell, F, s0, s1, y0, y1, d, col, face = F.out) {
    const [cx, cy, cw, ch] = CELL[cell], w = s1 - s0, h = y1 - y0; if (w < 1e-4 || h < 1e-4) return;
    const u0 = cx / AT, u1 = (cx + Math.sign(cw) * Math.min(w * 32, Math.abs(cw))) / AT, v0 = 1 - (cy + ch) / AT, v1 = v0 + Math.min(h * 32, ch) / AT;
    const a = F.W(s0, y0, d), b = F.W(s0, y1, d), c = F.W(s1, y1, d), e = F.W(s1, y0, d);
    A.triUV('kit', a, b, c, [u0, v0], [u0, v1], [u1, v1], col, face); A.triUV('kit', a, c, e, [u0, v0], [u1, v1], [u1, v0], col, face);
  }
  // a whole cell stretched over a rectangle (windows and doors drawn complete in the atlas)
  function cquad(cell, F, s0, s1, y0, y1, d, col, face = F.out, code = 0) {      // code: whole units added to u, the window's number for the real room behind it (tex.mjs, upstairs.mjs)
    const [cx, cy, cw, ch] = CELL[cell], u0 = cx / AT + code, u1 = (cx + cw) / AT + code, v0 = 1 - (cy + ch) / AT, v1 = 1 - cy / AT;
    const a = F.W(s0, y0, d), b = F.W(s0, y1, d), c = F.W(s1, y1, d), e = F.W(s1, y0, d);
    A.triUV('kit', a, b, c, [u0, v0], [u0, v1], [u1, v1], col, face); A.triUV('kit', a, c, e, [u0, v0], [u1, v1], [u1, v0], col, face);
  }
  // an atlas box (frames, shutters, window boxes): the outer face carries the cell, the edges use its first texels
  function abox(cell, F, s0, s1, y0, y1, d0, d1, col, faces = 'olrtb') {
    if (faces.includes('o')) aquad(cell, F, s0, s1, y0, y1, d1, col);
    const G = (o, r, n) => F_(o, r, n, 0);
    const P0 = F.W(s0, 0, 0), P1 = F.W(s1, 0, 0);
    if (faces.includes('l')) aquad(cell, G([P0[0], P0[2]], [F.n[0], F.n[1]], [-F.r[0], -F.r[1]]), d0, d1, y0, y1, 0, col);
    if (faces.includes('r')) aquad(cell, G([P1[0], P1[2]], [F.n[0], F.n[1]], [F.r[0], F.r[1]]), d0, d1, y0, y1, 0, col);
    if (faces.includes('t')) { const [cx, cy, cw] = CELL[cell], t = [(cx + Math.sign(cw)) / AT, 1 - (cy + 2) / AT]; const a = F.W(s0, y1, d0), b = F.W(s1, y1, d0), c = F.W(s1, y1, d1), e = F.W(s0, y1, d1); A.triUV('kit', a, b, c, t, t, t, col, UP); A.triUV('kit', a, c, e, t, t, t, col, UP); }
    if (faces.includes('b')) { const [cx, cy, cw] = CELL[cell], t = [(cx + Math.sign(cw)) / AT, 1 - (cy + 2) / AT]; const a = F.W(s0, y0, d0), b = F.W(s1, y0, d0), c = F.W(s1, y0, d1), e = F.W(s0, y0, d1); A.triUV('kit', a, b, c, t, t, t, col, DOWN); A.triUV('kit', a, c, e, t, t, t, col, DOWN); }
  }

  // ------------------------------------------------ a wall with rectangular holes under a top profile
  // prof: [[s, y], ...] from -hw to hw (vertical steps = two points at one s); holes {s0, s1, y0, y1} under it
  function wallPanel(m, F, col, y0, prof, holes, d = 0) {
    const eps = 1e-4, xs = [...new Set([...prof.map(q => q[0]), ...holes.flatMap(h => [h.s0, h.s1])].map(v => +v.toFixed(4)))].sort((a, b) => a - b);
    const segAt = (xa, xb) => { for (let i = 0; i + 1 < prof.length; i++) { const [a0, b0] = prof[i], [a1, b1] = prof[i + 1]; if (a1 - a0 > eps && a0 <= xa + eps && a1 >= xb - eps) return x => b0 + (b1 - b0) * (x - a0) / (a1 - a0); } return null; };
    for (let k = 0; k + 1 < xs.length; k++) {
      const xa = xs[k], xb = xs[k + 1]; if (xb - xa < 1e-3) continue;
      const top = segAt(xa, xb); if (!top) continue;
      const ta = top(xa), tb = top(xb), lo = Math.min(ta, tb);
      const hs = holes.filter(h => h.s0 <= xa + eps && h.s1 >= xb - eps).sort((a, b) => a.y0 - b.y0);
      let y = y0;
      for (const h of hs) { if (h.y0 > y + 1e-3) q4(m, F, [xa, y, d], [xa, Math.min(h.y0, lo), d], [xb, Math.min(h.y0, lo), d], [xb, y, d], col, F.out); y = Math.max(y, h.y1); }
      if (lo > y + 1e-3) q4(m, F, [xa, y, d], [xa, lo, d], [xb, lo, d], [xb, y, d], col, F.out);
      if (Math.abs(ta - tb) > 1e-3) A.tri(m, F.W(xa, lo, d), F.W(ta > tb ? xa : xb, Math.max(ta, tb), d), F.W(xb, lo, d), col, F.out);
    }
  }
  const profTop = (prof, s) => { for (let i = 0; i + 1 < prof.length; i++) { const [a0, b0] = prof[i], [a1, b1] = prof[i + 1]; if (a1 - a0 > 1e-4 && s >= a0 - 1e-4 && s <= a1 + 1e-4) return b0 + (b1 - b0) * (s - a0) / (a1 - a0); } return -1; };

  // reveal (the wall's depth round an opening): jambs, head, bottom
  function reveal(m, F, h, rd, col, d = 0, bottom = true) {
    q4(m, F, [h.s0, h.y0, d - rd], [h.s0, h.y1, d - rd], [h.s0, h.y1, d], [h.s0, h.y0, d], col, F.R);
    q4(m, F, [h.s1, h.y0, d - rd], [h.s1, h.y1, d - rd], [h.s1, h.y1, d], [h.s1, h.y0, d], col, F.L);
    q4(m, F, [h.s0, h.y1, d - rd], [h.s1, h.y1, d - rd], [h.s1, h.y1, d], [h.s0, h.y1, d], col, DOWN);
    if (bottom) q4(m, F, [h.s0, h.y0, d - rd], [h.s1, h.y0, d - rd], [h.s1, h.y0, d], [h.s0, h.y0, d], col, UP);
  }
  // a framed window in its hole: the whole window (frame, glass, bars) is one atlas cell
  function glazing(F, h, rd, frameCol, bars, d = 0) {
    const ht = h.y1 - h.y0, cell = bars === 'sash' ? 'winSash' : bars === 'mullion' ? 'winMul' : h.attic ? 'winAtt' : ht > 1.95 ? 'winFr4' : 'winFr3';
    const up = H.up?.win(H.upP, F, h, rd, d, CELL[cell].map(v => v / AT)) ?? null;
    cquad(cell, F, h.s0, h.s1, h.y0, h.y1, d - rd, frameCol, F.out, up ? up.code : 0);
    H.windows?.push({ q: [F.W(h.s0, h.y0, d - rd + 0.012), F.W(h.s0, h.y1, d - rd + 0.012), F.W(h.s1, h.y1, d - rd + 0.012), F.W(h.s1, h.y0, d - rd + 0.012)], n: F.out, attic: !!h.attic, up, cell: CELL[cell].map(v => v / AT) });   // for the lit windows at night (cell: its glass mask in the atlas)
  }

  // ------------------------------------------------ roof: sloped planes over the wall rectangle, with overhangs
  // R: { e, tan, tv, rect: [a0, a1, b0, b1] (walls), ext: [a0, a1, b0, b1] (with overhangs), slopes: ['f','b'] | ['l','r'] | all }
  function planeRoof(Fp, R, rc, under) {
    const [A0, A1, B0, B1] = R.rect, dist = { f: [0, -1, B1], b: [0, 1, -B0], l: [1, 0, -A0], r: [-1, 0, A1] };   // dist = alpha a + beta b + gamma
    const inward = { f: [0, -1], b: [0, 1], l: [1, 0], r: [-1, 0] };
    const D = (k, a, b) => dist[k][0] * a + dist[k][1] * b + dist[k][2];
    const W = (a, b, y) => Fp.W(a, b, y);
    const clip = (poly, f) => {                // keep f(a, b) <= 0
      const out = [];
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
        if (fp <= 1e-9) out.push(p);
        if ((fp < -1e-9 && fq > 1e-9) || (fp > 1e-9 && fq < -1e-9)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      }
      return out;
    };
    const [E0, E1, G0, G1] = R.ext, rect = [[E0, G0], [E1, G0], [E1, G1], [E0, G1]];
    const fan = (m, pts, col, face) => { for (let i = 1; i + 1 < pts.length; i++) A.tri(m, pts[0], pts[i], pts[i + 1], col, face); };
    for (const k of R.slopes) {
      let poly = rect;
      for (const j of R.slopes) if (j !== k) poly = clip(poly, ([a, b]) => D(k, a, b) - D(j, a, b));
      if (poly.length < 3) continue;
      const y = ([a, b]) => R.e + R.tan * D(k, a, b), iw = inward[k], wi = Fp.dir(iw[0], iw[1]);
      const face = [-R.tan * wi[0], 1, -R.tan * wi[2]];
      fan('roof', poly.map(q => W(q[0], q[1], y(q) + R.tv)), rc, face);
      // underside where the slope overhangs the walls (convex pieces outside the wall rectangle)
      const mid = clip(clip(poly, ([, b]) => b - B1), ([, b]) => B0 - b);
      const pieces = [clip(poly, ([, b]) => B1 - b), clip(poly, ([, b]) => b - B0), clip(mid, ([a]) => A1 - a), clip(mid, ([a]) => a - A0)];
      for (const pc of pieces) if (pc.length >= 3) fan('wood', pc.map(q => W(q[0], q[1], y(q))), under, [-face[0], -1, -face[2]]);
      // edge boards on the outer boundary
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i], q = poly[(i + 1) % poly.length];
        const side = Math.abs(p[0] - E0) < 1e-6 && Math.abs(q[0] - E0) < 1e-6 ? [-1, 0] : Math.abs(p[0] - E1) < 1e-6 && Math.abs(q[0] - E1) < 1e-6 ? [1, 0]
          : Math.abs(p[1] - G0) < 1e-6 && Math.abs(q[1] - G0) < 1e-6 ? [0, -1] : Math.abs(p[1] - G1) < 1e-6 && Math.abs(q[1] - G1) < 1e-6 ? [0, 1] : null;
        if (!side) continue;
        const yp = y(p), yq = y(q), o = Fp.dir(side[0], side[1]);
        A.quad('roof', W(p[0], p[1], yp), W(p[0], p[1], yp + R.tv), W(q[0], q[1], yq + R.tv), W(q[0], q[1], yq), mulc(rc, 0.8), o);
      }
    }
  }

  // ------------------------------------------------ one house
  const allDoors = doors.filter(d => !d.level && !d.turret);
  for (const p of plots) {
    if (p.church || p.lm?.waterArch) continue;
    H.upP = p.id; A.rub = p.style === 'cottage' ? 1.7 : p.style === 'house' ? 1.25 : 1;
    const BK = p.style === 'block' ? BLOCKS[p.id] ?? 0 : 0; if (BK === 3) { p.wall = 'brick'; p.col = BRICKC[p.id]; }
    const K = P.KIT[p.style], BALC = K.balconies && (BK === 2 ? [1, 3] : BK ? [1] : K.balconies), r = hrng(p.id), lm = p.lm, col = C(p.col), rc = C(p.roofCol), wall = p.wall;
    const st = P.STYLE[p.style], nx = -p.uz, nz = p.ux;
    const fsg = p.out ? (Math.sign(p.out[0] * nx + p.out[1] * nz) || 1) : 1;
    const levels = floorsOf(p), e = p.eaves, yb = p.yb ?? Math.min(...P.obbCorners(p).map(([x, z]) => P.terrainY(x, z))) - 0.3;
    const plain = !!(lm?.gate);
    // the plot frame for roofs: a along u, b toward the front (+fsg n), y up
    const Fp = { W: (a, b, y) => [p.cx + p.ux * a + nx * fsg * b, y, p.cz + p.uz * a + nz * fsg * b], dir: (da, db) => [p.ux * da + nx * fsg * db, 0, p.uz * da + nz * fsg * db] };
    // the four faces: front (+b), back (-b), right (+a), left (-a)
    const faceOf = (key) => {
      const sa = key === 'right' ? 1 : key === 'left' ? -1 : 0, sb = key === 'front' ? 1 : key === 'back' ? -1 : 0;
      const n2 = sa ? [p.ux * sa, p.uz * sa] : [nx * fsg * sb, nz * fsg * sb], r2 = [-n2[1], n2[0]];
      const hw = sa ? p.hd : p.hw, dist = sa ? p.hw : p.hd, o = [p.cx + n2[0] * dist, p.cz + n2[1] * dist];
      const F = F_(o, r2, n2, hw);
      let free = 0;
      for (const t of [-0.7, 0, 0.7]) { const x = o[0] + r2[0] * t * hw + n2[0] * 0.6, z = o[1] + r2[1] * t * hw + n2[1] * 0.6; if (!plots.some(q => q !== p && P.inObb(q, x, z)) && (p.free || P.insideWalls(x, z))) free++; }   /* free: a house outside the town, seen from every side (hautval.mjs) */
      return { key, F, sa, sb, exposed: free >= 2, front: key === 'front' && !!p.out };
    };
    const faces = ['front', 'back', 'left', 'right'].map(faceOf);
    if (!p.out) faces[0].front = faces[0].exposed;
    const roofT = p.roof, gableFront = roofT === 'gableFront', jet = (K.jetty && p.style === 'house' && (r() < K.timber || p.timber) && levels.length > 1) ? K.jetty : 0;
    const timber = jet > 0 && wall === 'plaster';
    const jetty = timber ? jet : 0; p.jetty = jetty;                                            /* read by clutter.mjs (wall lanterns hang clear of a jettied upper floor) */
    // the roof's rise (capped as the old blockout did: 9 m gables, 8 m hips)
    const tan0 = Math.tan(p.pitch * Math.PI / 180);
    const span = roofT === 'gable' ? p.hd + jetty / 2 : roofT === 'gableFront' ? p.hw : roofT === 'hip' ? Math.min(p.hw, p.hd + jetty / 2) : 0;
    const tanE = span ? Math.min(tan0, (roofT === 'hip' ? 8 : 9) / span) : 0, rise = span * tanE;
    // gable type of the front (canal houses with the gable on the street)
    let gtype = 'plain';
    if (gableFront && p.style === 'canal') { const g = K.gables, x = r(); gtype = x < g.step ? 'step' : x < g.step + g.neck ? 'neck' : x < g.step + g.neck + g.bell ? 'bell' : 'plain'; }
    const parapet = gableFront && gtype !== 'plain';
    const shutterCol = C(pick(r, SHUTTER)), frameCol = C(r() < 0.8 ? K.frame : pick(r, SHUTTER)), doorCol = C(pick(r, DOORCOL));
    const timberCol = C(pick(r, TIMBER)), dressMat = p.style === 'house' ? 'sandstone' : 'stone';
    const dressCol = p.style === 'house' ? [1, 1, 1] : p.style === 'canal' ? C('#d8d4ca') : p.lm?.trim ? C(p.lm.trim) : BK === 2 ? C('#cdb09c') : BK === 3 ? C('#d2c9b6') : mulc(col, 1.1);
    const hasShutters = r() < K.shutters, boxP = K.boxes;
    const drawn = new Set();

    // ---- the body: blind walls where a face is not a facade; under a passage the ceiling
    const facadeFaces = faces.filter(f => !plain && (f.exposed || f.front));
    for (const f of facadeFaces) drawn.add(f.key);
    // does this side of the house look onto a street or a quay (its middle, 3 m out)? A corner block is dressed there as well
    const onStreet = F => { const [x, , z] = F.W(0, 0, 3); return P.WAYS.some(w => /avenue|street|quay/.test(w.kind) && w.pts.some((b, i) => { if (!i) return false; const a = w.pts[i - 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < w.w / 2 + 0.5; })); };
    const letter = f => f.sa ? (f.sa * 1 > 0 ? 'e' : 'w') : ((f.sb * fsg) > 0 ? 'n' : 's');
    const blind = faces.filter(f => !drawn.has(f.key)).map(letter).join('');
    const y0 = p.under > 0 ? p.under : yb;
    if (plain) gateBody(H, A, cols, p, wall, col, y0, e);              // a land gate: the carriage way goes through it (gatehouse.mjs)
    else if (blind) H.obox(A, wall, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0, e, col, blind + (p.under > 0 ? 'b' : ''));
    else if (p.under > 0) H.obox(A, wall, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0, e, col, 'b');
    const IN = P.INTERIORS.find(i => i.plot === p.id);          // a room behind the shopfront: interior.mjs builds its walls and colliders
    if (!IN && !plain) colBox(cols, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0, e, 'building ' + p.id);
    const TU = lm?.turret && IN?.turret ? P.turretOf(IN) : null;   // a museum: the turret's ground floor is hollow (interior.mjs)
    if (TU) placed.add(TU.d.id);

    // ---- facades
    for (const fc of facadeFaces) {
      const F = fc.F, hw = F.hw, full = fc.front || !!lm, flank = !full && p.style === 'block' && !(p.under > 0) && onStreet(F), isGableEnd = gableFront ? !!fc.sb : roofT === 'gable' ? !!fc.sa : false;
      const nb = Math.max(1, Math.round(2 * hw / K.bay)), bayC = i => -hw + (i + 0.5) * 2 * hw / nb;
      const myDoors = allDoors.filter(d => { const [x, z] = d.p; return P.inObb(p, x - d.n[0] * 0.2, z - d.n[1] * 0.2) && d.n[0] * F.n[0] + d.n[1] * F.n[1] > 0.9; });
      const street = p.pave > 0 ? 0.12 : Math.max(0, P.terrainY(...F.W(0, 0, 0.5).filter((v, i) => i !== 1)));
      const holes = [], lower = [], upper = [];       // lower: ground-floor panel, upper: above the jetty
      // band ends (plinth, belts, cornice) are drawn only where the face does not run on into a neighbour
      const endFree = sg => { const q = F.W(sg * (hw + 0.3), 0, 0.3); return !plots.some(o => o !== p && P.inObb(o, q[0], q[2])); };
      const eL = endFree(-1), eR = endFree(1), ends = base => base + (eL ? 'l' : '') + (eR ? 'r' : '');
      const yJ = jetty && fc.front ? levels[1].y - 0.15 : null;
      // ground floor: shopfront, door, carriage door or windows
      let shop = null, doorBay = -1, door = null;
      const tFace = TU && F.n[0] * (TU.c[0] - p.cx) + F.n[1] * (TU.c[1] - p.cz) > 0.5;
      const sTur = tFace ? (TU.c[0] - F.o[0]) * F.r[0] + (TU.c[1] - F.o[1]) * F.r[1] : 0;
      if (levels[0].y >= (p.under || 0) - 1e-6 && levels[0].y + 1 > y0) {
        const dShop = myDoors.find(d => d.kind === 'shop'), dHouse = myDoors.find(d => d.kind !== 'shop');
        for (const d of myDoors) placed.add(d.id);
        const sOf = d => (d.p[0] - F.o[0]) * F.r[0] + (d.p[1] - F.o[1]) * F.r[1];
        if (tFace) {                                                // the turret's back half opens the whole ground floor into the hall
          door = { s0: sTur - TU.Ri, s1: sTur + TU.Ri, y0: levels[0].y, y1: levels[0].y + levels[0].h - 0.45, dh: levels[0].h - 0.45, fan: 0, kind: 'door', inner: true, gap: true };
          holes.push(door);
        } else if (dShop || (fc.front && !lm && !myDoors.length && K.shop && (p.pave >= 1.4 || p.style === 'stone') && r() < K.shop)) {
          const pil = 0.32, low = levels[0].h < 3, ytop = low ? levels[0].y + levels[0].h - 0.32 : Math.min(levels[0].y + levels[0].h - 0.75, levels[0].y + 3.3);   // low cottage storeys: a shallow fascia, a 2 m door
          shop = { s0: -hw + pil, s1: hw - pil, y0: street, y1: ytop, kind: 'shop', door: dShop ? Math.max(-hw + pil + 0.7, Math.min(hw - pil - 0.7, sOf(dShop))) : (r() < 0.5 ? -1 : 1) * (hw - pil - 0.75) };
          H.shopFronts?.push({ a: F.W(-hw, 0, 0), b: F.W(hw, 0, 0), n: F.out, shop: dShop?.id ?? null });
          if (!low) H.awnings?.push({ a: F.W(shop.s0, ytop, 0), b: F.W(shop.s1, ytop, 0), n: F.n, y0: street, named: !!dShop, id: p.id });   // canvas awnings over shopfronts (clutter.mjs)                       // no posters over a shopfront (clutter.mjs)
          holes.push(shop);
        } else if (fc.front || dHouse) {
          const want = dHouse ? sOf(dHouse) : null;
          if (dHouse?.gen && !(p.style === 'block' || nb === 1)) r();      // a generated flat's door (apartments.mjs) keeps the house's own random draws
          doorBay = want != null ? Math.max(0, Math.min(nb - 1, Math.floor((want + hw) / (2 * hw / nb)))) : (p.style === 'block' || nb === 1) ? Math.floor(nb / 2) : (r() < 0.5 ? 0 : nb - 1);
          const carriage = dHouse?.kind === 'carriage', [dw, dh, fan] = carriage ? [2.6, 3.1, 0] : K.door;
          const s = bayC(doorBay);
          door = { s0: s - dw / 2, s1: s + dw / 2, y0: carriage ? street : levels[0].y, y1: (carriage ? street : levels[0].y) + dh + fan, dh, fan, kind: carriage ? 'carriage' : 'door', inner: !!(IN && dHouse && IN.door === dHouse.id) };
          holes.push(door);
        }
      }
      // windows on every floor (ground floor too, except door / shop bays)
      for (const L of levels) {
        if (L.y < (p.under || 0) - 1e-6) continue;
        if (L.f === 0 && shop) continue;
        const low = (BK === 1 || BK === 3) && L.f > 1, french = K.french && L.f > 0 && !low, sill = low ? 0.85 : french ? K.sill : (L.f === 0 ? Math.max(K.sill, 0.9) : K.sill);
        let [ww, wh] = low ? [1.0, BK === 3 ? 1.75 : 1.65] : K.win; if (french && L.f === 0) wh = Math.min(wh, 2.0);
        if (!french) { if (L.f === 0 && p.style === 'canal') wh += 0.2; if (L.f === levels.length - 1 && levels.length > 2) wh *= 0.85; }
        wh = Math.min(wh, L.h - (low ? sill : L.f === 0 && !french ? Math.max(K.sill, 0.9) : sill) - K.lintel);
        if (wh < 0.6) continue;
        for (let i = 0; i < nb; i++) {
          if (L.f === 0 && i === doorBay) continue;
          if (tFace && L.f === 0 && Math.abs(bayC(i) - sTur) < TU.Ro + 0.85) continue;
          let s = bayC(i), w2 = Math.min(ww, 2 * hw / nb - 0.5) / 2, y = L.y + (low ? sill : L.f === 0 && !french ? Math.max(K.sill, 0.9) : sill), hh = wh; if (w2 < 0.25) continue;
          // the backs and sides of the village houses: no regular grid as on the street, but bare wall, a small window for the stair or the larder, one a little out of line
          if (p.free && !full) { const v = shutHash(p.id + fc.key + L.f + ':' + i); if (v < 0.34) continue; if (v < 0.56) { w2 = 0.3; hh = 0.62; y += 0.5; } s += (shutHash(p.id + fc.key + i) - 0.5) * 0.5; }
          holes.push({ s0: s - w2, s1: s + w2, y0: y, y1: y + hh, kind: 'win', f: L.f, french: french && L.f > 0 });
        }
      }
      // the top: eaves, or the gable (plain, stepped, neck or bell)
      let prof = [[-hw, e], [hw, e]];
      if (gableFront && fc.sb) {
        const h = rise;
        if (fc.key === 'back' || gtype === 'plain') prof = [[-hw, e], [0, e + h], [hw, e]];
        else if (gtype === 'step') {
          const aw = 0.45, ns = Math.max(3, Math.min(8, Math.round(h / 0.95))), sw = (hw - aw) / ns, pts = [[-hw, e]];
          for (let k = 0; k < ns; k++) { const yk = e + (k + 1) * sw * tanE + 0.3; pts.push([-hw + k * sw, yk], [-hw + (k + 1) * sw, yk]); }
          pts.push([-aw, e + h + 0.75], [aw, e + h + 0.75]);
          for (let k = ns - 1; k >= 0; k--) { const yk = e + (k + 1) * sw * tanE + 0.3; pts.push([hw - (k + 1) * sw, yk], [hw - k * sw, yk]); }
          pts.push([hw, e]); prof = pts;
        } else {
          const nw = Math.min(1.35, hw * 0.4), ys = e + (hw - nw) * tanE + 0.35, top = e + h + 0.55, pts = [[-hw, e], [-hw, e + 0.3]];
          if (gtype === 'neck') {
            for (let k = 1; k <= 6; k++) { const t = k / 6 * Math.PI / 2; pts.push([-hw + (hw - nw) * (1 - Math.cos(t)), e + 0.3 + (ys - e - 0.3) * Math.sin(t)]); }
            pts.push([-nw, top], [0, top + 0.6], [nw, top], [nw, ys]);
            for (let k = 5; k >= 0; k--) { const t = k / 6 * Math.PI / 2; pts.push([hw - (hw - nw) * (1 - Math.cos(t)), e + 0.3 + (ys - e - 0.3) * Math.sin(t)]); }
          } else {                                  // bell: one convex curve to a small flat top
            const tw = 0.45;
            for (let k = 1; k <= 8; k++) { const t = k / 8 * Math.PI / 2; pts.push([-hw + (hw - tw) * (1 - Math.cos(t)), e + 0.3 + (top - e - 0.3) * Math.sin(t)]); }
            for (let k = 8; k >= 1; k--) { const t = k / 8 * Math.PI / 2; pts.push([hw - (hw - tw) * (1 - Math.cos(t)), e + 0.3 + (top - e - 0.3) * Math.sin(t)]); }
          }
          pts.push([hw, e + 0.3], [hw, e]); prof = pts;
        }
        // attic windows in the gable, and the loading door with its hoist beam on canal houses
        const fits = (s0, s1, yt) => profTop(prof, s0) >= yt + 0.3 && profTop(prof, s1) >= yt + 0.3 && profTop(prof, (s0 + s1) / 2) >= yt + 0.3;
        let ya = e + 0.6, n1 = 2 * hw >= 6.5 ? 2 : 1;
        for (let lvl = 0; lvl < 3; lvl++) {
          const loft = p.style === 'canal' && lvl > 0 && fc.key === 'front', w = loft ? 1.0 : 0.8, h2 = loft ? 1.6 : 1.15, n = lvl === 0 ? n1 : 1;
          let any = false;
          for (let i = 0; i < n; i++) {
            const s = n === 1 ? 0 : (i ? 1 : -1) * hw * 0.36;
            if (!fits(s - w / 2, s + w / 2, ya + h2)) continue;
            holes.push({ s0: s - w / 2, s1: s + w / 2, y0: ya, y1: ya + h2, kind: loft ? 'loft' : 'win', f: 9, attic: true }); any = true;
          }
          if (!any) break;
          ya += h2 + 0.9;
        }
      }
      if (yJ != null) { for (const h of holes) (h.y1 <= yJ ? lower : upper).push(h); }
      // ---- the wall itself
      if (yJ != null) {
        wallPanel(wall, F, col, y0, [[-hw, yJ], [hw, yJ]], lower, 0);
        wallPanel(wall, F, col, yJ + 0.3, prof, upper, jetty);
        // jetty beam over the ground floor, joist ends under it, the overhang's ends
        fbox('timber', F, -hw, hw, yJ, yJ + 0.3, 0, jetty + 0.03, timberCol, ends('otb'));
        for (let s = -hw + 0.3; s < hw - 0.1; s += 0.6) fbox('timber', F, s - 0.06, s + 0.06, yJ - 0.12, yJ, 0, jetty, timberCol, 'olrb');
        for (const sg of [-1, 1]) {
          const s = sg * hw, ytop = profTop(prof, s);
          q4(wall, F, [s, yJ + 0.3, 0], [s, ytop, 0], [s, ytop, jetty], [s, yJ + 0.3, jetty], col, sg > 0 ? F.R : F.L);
        }
      } else wallPanel(wall, F, col, y0, prof, holes, 0);
      if (parapet && fc.key === 'front') {
        // the gable is a 0.3 m parapet wall: its back face, and copings along its top
        wallPanel(wall, F_(F.W(0, 0, -0.3).filter((v, i) => i !== 1), [-F.r[0], -F.r[1]], [-F.n[0], -F.n[1]], hw), col, e - 0.5, prof.map(([s, y]) => [-s, y]).reverse(), H.upP ? holes.filter(h => h.attic && h.kind === 'win').map(h => ({ ...h, s0: -h.s1, s1: -h.s0 })) : []);      // (a real attic behind: its windows go through)
        for (let i = 0; i + 1 < prof.length; i++) {
          const [s0, ya] = prof[i], [s1, yb2] = prof[i + 1]; if (s1 - s0 < 1e-3 || Math.min(ya, yb2) < e + 0.05) continue;
          const nrm = [-(yb2 - ya), s1 - s0], l = Math.hypot(...nrm), up = [F.r[0] * nrm[0] / l, nrm[1] / l, F.r[1] * nrm[0] / l];
          q4('stone', F, [s0, ya + 0.08, 0.04], [s1, yb2 + 0.08, 0.04], [s1, yb2 + 0.08, -0.34], [s0, ya + 0.08, -0.34], dressCol, up);
          q4('stone', F, [s0, ya, 0.04], [s0, ya + 0.08, 0.04], [s1, yb2 + 0.08, 0.04], [s1, yb2, 0.04], dressCol, F.out);
        }
        // vertical edges of the steps / neck: cap them with the wall colour
        for (let i = 0; i + 1 < prof.length; i++) {
          const [s0, ya] = prof[i], [s1, yb2] = prof[i + 1]; if (Math.abs(s1 - s0) > 1e-3 || Math.abs(yb2 - ya) < 1e-3) continue;
          const sideL = profTop(prof, s0 - 0.05) > profTop(prof, s0 + 0.05);
          q4(wall, F, [s0, Math.min(ya, yb2), 0], [s0, Math.max(ya, yb2), 0], [s0, Math.max(ya, yb2), -0.3], [s0, Math.min(ya, yb2), -0.3], col, sideL ? F.R : F.L);
        }
        if (p.style === 'canal') {               // the hoist beam under the apex
          const ytop = Math.max(...prof.map(q => q[1]));
          fbox('wood', F, -0.09, 0.09, ytop - 1.0, ytop - 0.82, 0, 0.95, C('#3a3028'), 'olrtb');
        }
      }
      // ---- each opening
      const pd = o => (yJ != null && o.y0 >= yJ) ? jetty : 0;
      for (const h of holes) {
        const d = pd(h);
        if (h.kind === 'win' || h.kind === 'loft') {
          const rd = K.reveal, attic = !!h.attic;
          const dressed = K.dress === 'surround' && !timber;
          reveal(dressed ? dressMat : wall, F, h, rd, dressed ? dressCol : col, d);
          if (h.kind === 'loft') { H.up?.loft(p.id, F, h, rd, doorCol); aquad('door', F, h.s0, h.s1, h.y0, h.y1, d - rd, doorCol); aquad('paint', F, (h.s0 + h.s1) / 2 - 0.02, (h.s0 + h.s1) / 2 + 0.02, h.y0, h.y1, d - rd + 0.01, mulc(doorCol, 0.6)); }
          else if (IN && door?.inner && h.f === 0) {                 // a room behind it: real glass and the frame's outer face (interior.mjs draws its inner face)
            q4('glazing', F, [h.s0, h.y0, d - rd], [h.s0, h.y1, d - rd], [h.s1, h.y1, d - rd], [h.s1, h.y0, d - rd], WHITE, F.out);
            for (const [a, b, ya, yb] of P.winBars(h.s0, h.s1, h.y0, h.y1)) abox('paint', F, a, b, ya, yb, d - rd - 0.03, d - rd + 0.03, frameCol, 'olrtb');
          }
          else glazing(F, h, rd, frameCol, p.style === 'canal' ? 'sash' : p.style === 'cottage' ? 'mullion' : K.bars, d);
          if (p.style === 'cottage' && !attic) fbox('stone', F, (h.s0 + h.s1) / 2 - 0.05, (h.s0 + h.s1) / 2 + 0.05, h.y0, h.y1, d - rd, d, mulc(col, 1.05), 'olr');
          const SL = { id: p.id, style: p.style, front: fc.front, full, o: F.o, r: F.r, n: F.n, s0: h.s0, s1: h.s1, y0: h.y0, y1: h.y1, d, rd, f: h.f, french: !!h.french, attic, loft: h.kind === 'loft', out: h.french ? 0 : !full && !flank ? 0.05 : timber ? 0 : 0.07 };
          H.sills?.push(SL);                                          // pots and washing at the windows (facade-plan.mjs; no random draws)
          if (!full && !flank) { fbox(dressMat, F, h.s0 - 0.04, h.s1 + 0.04, h.y0 - 0.06, h.y0, d, d + 0.05, dressCol, 'ot'); continue; }
          // sill
          if (!h.french && !timber) fbox(dressMat, F, h.s0 - 0.07, h.s1 + 0.07, h.y0 - 0.07, h.y0, d, d + 0.07, dressCol, 'otb');
          // dressings
          if (K.dress === 'surround' && !timber) {
            const cw = 0.13;
            fbox(dressMat, F, h.s0 - cw, h.s0, h.y0, h.y1, d, d + 0.025, dressCol, 'o');
            fbox(dressMat, F, h.s1, h.s1 + cw, h.y0, h.y1, d, d + 0.025, dressCol, 'o');
            fbox(dressMat, F, h.s0 - cw, h.s1 + cw, h.y1, h.y1 + 0.17, d, d + 0.03, dressCol, 'olrt');
            if (BK >= 2) fbox(dressMat, F, (h.s0 + h.s1) / 2 - 0.1, (h.s0 + h.s1) / 2 + 0.1, h.y1 - 0.02, h.y1 + (h.f === 1 ? 0.17 : 0.24), d, d + 0.07, mulc(dressCol, 1.04), 'olrtb');      // keystone
            if (p.style === 'block' && h.f > 0 && (h.f === 1 || !BK || (BK === 2 && h.f === 3))) fbox(dressMat, F, h.s0 - cw - 0.04, h.s1 + cw + 0.04, h.y1 + 0.17, h.y1 + 0.26, d, d + 0.08, dressCol, 'otb');   // cornice shelf
            if (BK === 1 && h.f === 1) {                                 // the noble floor: pediments on the shelf, a triangle over one window and a low arch over the next (or all alike)
              const a0 = h.s0 - cw - 0.04, a1 = h.s1 + cw + 0.04, m = (a0 + a1) / 2, yb = h.y1 + 0.26, kind = shutHash(p.id + 'ped') < 0.5 ? 0 : 1, tri = kind === 0 || Math.round((h.s0 + hw) / (2 * hw / nb) - 0.3) % 2 === 0;
              const top = tri ? [[a0, yb + 0.05], [m, yb + 0.31], [a1, yb + 0.05]] : [0, 1, 2, 3, 4].map(i => { const t = i / 4 * 2 - 1; return [m + (a1 - a0) / 2 * t, yb + 0.05 + 0.23 * (1 - t * t)]; });
              for (let i = 0; i + 1 < top.length; i++) { const [sa, ya] = top[i], [sb, yb2] = top[i + 1], l = Math.hypot(sb - sa, yb2 - ya), up = [-F.r[0] * (yb2 - ya) / l, (sb - sa) / l, -F.r[1] * (yb2 - ya) / l], t = 0.065;
                q4(dressMat, F, [sa, yb, d + 0.04], [sa, ya - t, d + 0.04], [sb, yb2 - t, d + 0.04], [sb, yb, d + 0.04], mulc(dressCol, 0.94), F.out);      // the field, set back
                q4(dressMat, F, [sa, ya - t, d + 0.09], [sa, ya, d + 0.09], [sb, yb2, d + 0.09], [sb, yb2 - t, d + 0.09], dressCol, F.out); q4(dressMat, F, [sa, ya, d], [sb, yb2, d], [sb, yb2, d + 0.09], [sa, ya, d + 0.09], dressCol, up); }      // the raking moulding
            }
          } else if (K.dress === 'lintel') {
            fbox('stone', F, h.s0 - 0.08, h.s1 + 0.08, h.y1, h.y1 + 0.22, d, d + 0.015, dressCol, 'olrt');
            fbox('stone', F, (h.s0 + h.s1) / 2 - 0.08, (h.s0 + h.s1) / 2 + 0.08, h.y1 - 0.04, h.y1 + 0.28, d, d + 0.03, dressCol, 'olrt');
          } else if (K.dress === 'hood' && !attic) {
            fbox('stone', F, h.s0 - 0.12, h.s1 + 0.12, h.y1 + 0.06, h.y1 + 0.16, d, d + 0.07, mulc(col, 1.05), 'olrtb');
            fbox('stone', F, h.s0 - 0.12, h.s0 - 0.04, h.y1 - 0.12, h.y1 + 0.06, d, d + 0.07, mulc(col, 1.05), 'olrb');
            fbox('stone', F, h.s1 + 0.04, h.s1 + 0.12, h.y1 - 0.12, h.y1 + 0.06, d, d + 0.07, mulc(col, 1.05), 'olrb');
          }
          // shutters, folded back against the wall
          if (full && (hasShutters || (BK === 1 && h.f > 1 && h.f < levels.length - 1)) && !h.french && h.kind === 'win' && !attic) {
            // this house's shutters: louvred, plank or half-panel; painted this year, a few years back, or long ago (faded, peeling)
            const ag = shutHash(p.id + 'age'), ks = shutHash(p.id + 'kind'), set = ks < 0.55 ? [0, 1, 2] : ks < 0.8 ? [3, 4, 7] : [5, 6, 6];
            const shCell = 'sh' + set[ag < 0.36 ? 0 : ag < 0.76 ? 1 : 2], fade = ag < 0.36 ? 0 : ag < 0.76 ? 0.18 : 0.4;
            const shCol = (hasShutters ? shutterCol : C(['#8f9c93', '#a7a596', '#7f8f98', '#9a8f7c'][Math.floor(shutHash(p.id + 'sc') * 4)])).map((v, i) => v + ([0.62, 0.61, 0.58][i] - v) * fade);
            const shOf = sg => shCell + (shutHash(p.id + 'mir' + Math.round(h.s0 * 10) + ':' + h.f + sg) < 0.5 ? 'm' : '');
            const gap = (K.dress === 'surround' && !timber) ? 0.15 : timber ? 0.17 : 0.03, sw = (h.s1 - h.s0) / 2 + 0.02;
            const hs = shutHash(p.id + ':' + Math.round(h.s0 * 10) + ':' + Math.round(h.y0 * 10)), hp = shutHash(p.id);
            SL.shut = H.shutters && hp < 0.42 && hs < 0.88 ? 2 : 1;                       // 2: closes at dusk (nothing may stand in its way)
            if (H.shutters && hp < 0.42 && hs < 0.88) {          // this house closes its shutters at dusk (shutters.mjs swings them on hinges)
              const tc = 1160 + shutHash(p.id + 'c') * 130 + hs * 6, to = 435 + shutHash(p.id + 'o') * 105 + hs * 8;
              const leaf = (a0, a1, sh, sg, dh) => H.shutters.push({ o: F.o, r: F.r, n: F.n, s0: a0, s1: a1, y0: h.y0 - 0.01, y1: h.y1 + 0.01, d0: d + 0.005, d1: d + 0.04, sh, dh, sg, col: shCol, cell: CELL[shOf(sg)], tc, to });
              leaf(h.s0 - gap - sw, h.s0 - gap, h.s0 - gap / 2, -1, d + 0.045);
              leaf(h.s1 + gap, h.s1 + gap + sw, h.s1 + gap / 2, 1, d + 0.057);
            } else {
              abox(shOf(-1), F, h.s0 - gap - sw, h.s0 - gap, h.y0 - 0.01, h.y1 + 0.01, d + 0.005, d + 0.04, shCol, 'olr');
              abox(shOf(1), F, h.s1 + gap, h.s1 + gap + sw, h.y0 - 0.01, h.y1 + 0.01, d + 0.005, d + 0.04, shCol, 'olr');
            }
          }
          // geraniums in a window box
          if (full && !h.french && h.kind === 'win' && !attic && h.f > 0 && (BK ? shutHash(p.id + 'box' + Math.round(h.s0 * 10) + ':' + h.f) : r()) < boxP) {
            abox('paint', F, h.s0 - 0.02, h.s1 + 0.02, h.y0, h.y0 + 0.17, d + 0.07, d + 0.27, C(pick(r, BOXCOL)), 'olrtb');
            const wilt = shutHash(p.id + 'wilt') < 0.14 && shutHash(p.id + h.s0) < 0.75; SL.box = true;   // one house in seven has let its geraniums go (early October)
            abox('flower', F, h.s0, h.s1, h.y0 + 0.17, h.y0 + (wilt ? 0.29 : 0.36), d + 0.09, d + 0.25, wilt ? [0.62, 0.42, 0.2] : WHITE, 'olrt');
          }
          // French windows: wrought-iron guard (balcony floors get the balcony instead)
          if (h.french && !(full && BALC && BALC.includes(h.f) && levels.length >= 5)) {
            SL.guard = true;
            for (const side of [1, -1]) aquad('grille', F, h.s0, h.s1, h.y0 + 0.05, h.y0 + 0.95, d + 0.07, C('#2a2d30'), side > 0 ? F.out : F.inn);
            fbox('metal', F, h.s0, h.s1, h.y0 + 0.93, h.y0 + 0.97, d + 0.055, d + 0.09, WHITE, 'ot');
          }
        } else if (h.gap) {
          H.shops?.set(p.id, { p, F, h, house: true, gap: true, rd: -0.045, ds0: h.s0, ds1: h.s1, yD: h.y0, yT: h.y1, fcol: doorCol, frameCol, spans: [], y0, e, floor: levels[0].y, ceil: levels[0].y + levels[0].h,
            wins: holes.filter(o => o.kind === 'win' && o.f === 0).map(o => ({ s0: o.s0, s1: o.s1, y0: o.y0, y1: o.y1, rd: K.reveal })) });
        } else if (h.kind === 'door' || h.kind === 'carriage') {
          const rd = h.kind === 'carriage' ? 0.3 : 0.24, dressed = K.dress !== 'lintel' && !timber;
          reveal(dressed ? dressMat : wall, F, h, rd, dressed ? dressCol : col, d, false);
          if (h.kind === 'carriage' && h.inner) {                     // two leaves that open (index.html); the room behind is interior.mjs
            H.shops?.set(p.id, { p, F, h, house: true, carriage: true, plank: true, rd, ds0: h.s0, ds1: h.s1, yD: h.y0, yT: h.y1, fcol: doorCol, frameCol, spans: [], y0: Math.min(y0, street - 0.3), e, floor: street, ceil: levels[0].y + levels[0].h,
              wins: holes.filter(o => o.kind === 'win' && o.f === 0).map(o => ({ s0: o.s0, s1: o.s1, y0: o.y0, y1: o.y1, rd: K.reveal })) });
          } else if (h.kind === 'carriage') {
            aquad('door', F, h.s0, (h.s0 + h.s1) / 2 - 0.01, h.y0, h.y1, d - rd, doorCol); aquad('door', F, (h.s0 + h.s1) / 2 + 0.01, h.s1, h.y0, h.y1, d - rd, doorCol);
            aquad('paint', F, (h.s0 + h.s1) / 2 - 0.02, (h.s0 + h.s1) / 2 + 0.02, h.y0, h.y1, d - rd + 0.005, mulc(doorCol, 0.5));
          } else {
            if (h.inner) {                                          // the leaf opens (index.html); the fanlight is real glass over a transom
              const yf = h.y0 + h.dh, gz = d - rd;
              if (h.fan > 0) { q4('glazing', F, [h.s0, yf, gz], [h.s0, h.y1, gz], [h.s1, h.y1, gz], [h.s1, yf, gz], WHITE, F.out);
                for (const [a, b, ya, yb] of P.fanBars(h.s0, h.s1, yf, h.y1)) abox('paint', F, a, b, ya, yb, gz - 0.03, gz + 0.03, doorCol, 'olrtb'); }
              H.shops?.set(p.id, { p, F, h, house: true, rd, gz: -(gz - 0.03), ds0: h.s0, ds1: h.s1, yD: h.y0, yT: yf, fcol: doorCol, frameCol, spans: [], y0, e, floor: levels[0].y, ceil: levels[0].y + levels[0].h,
                wins: holes.filter(o => o.kind === 'win' && o.f === 0).map(o => ({ s0: o.s0, s1: o.s1, y0: o.y0, y1: o.y1, rd: K.reveal })) });
            } else {
            cquad(h.fan > 0 ? 'doorPan' : 'doorPlank', F, h.s0, h.s1, h.y0, h.y1, d - rd, doorCol);   // panelled with a fanlight, or ledged planks
            fbox('metal', F, h.s1 - 0.16, h.s1 - 0.1, h.y0 + 1.02, h.y0 + 1.08, d - rd, d - rd + 0.06, C('#b8a46a'), 'olrt');   // brass knob
            }
          }
          if (full && dressed) {
            const cw = 0.18;
            fbox(dressMat, F, h.s0 - cw, h.s0, Math.max(y0, street), h.y1, d, d + 0.03, dressCol, 'olrt');
            fbox(dressMat, F, h.s1, h.s1 + cw, Math.max(y0, street), h.y1, d, d + 0.03, dressCol, 'olrt');
            fbox(dressMat, F, h.s0 - cw, h.s1 + cw, h.y1, h.y1 + 0.24, d, d + 0.04, dressCol, 'olrt');
            fbox(dressMat, F, (h.s0 + h.s1) / 2 - 0.1, (h.s0 + h.s1) / 2 + 0.1, h.y1 - 0.05, h.y1 + 0.3, d, d + 0.06, dressCol, 'olrtb');
          } else if (full && timber) fbox('timber', F, h.s0 - 0.15, h.s1 + 0.15, h.y1, h.y1 + 0.2, d, d + 0.03, timberCol, 'olrt');
          else if (full) fbox('stone', F, h.s0 - 0.1, h.s1 + 0.1, h.y1, h.y1 + 0.24, d, d + 0.02, dressCol, 'olrt');
          if (h.kind === 'carriage') { if (h.y0 > street + 0.01) fbox('stone', F, h.s0, h.s1, street, h.y0, d - rd, d, mulc(col, 0.9), 'olrt'); }
          else {
            // threshold and steps down to the street (risers 15-18 cm, treads 30 cm)
            const riseT = h.y0 - street, n = Math.max(0, Math.round(riseT / 0.17));
            const sc = (h.s0 + h.s1) / 2, wearTop = (a, b, y, e0, e1, w) => H.steps ? H.steps.push({ o: F.o, r: F.r, n: F.n, s0: a, s1: b, d0: e0, d1: e1, y, sc, w }) : fbox('stone', F, a, b, y - 0.001, y, e0, e1, C('#9a968c'), 't');   // worn tops: steps.mjs
            if (riseT > 0.01) { fbox('stone', F, h.s0, h.s1, street, h.y0, d - rd, d, C('#9a968c'), 'o'); wearTop(h.s0, h.s1, h.y0, d - rd, d, 0.5); }   // the threshold's top: without it you look down under the door
            for (let k = 0; k < n; k++) {
              const yt = h.y0 - riseT * k / n, d0 = d + k * 0.3, d1 = d + (k + 1) * 0.3;
              fbox('stone', F, h.s0 - 0.15, h.s1 + 0.15, street - 0.05, yt, d0, d1, C('#9a968c'), 'olr'); wearTop(h.s0 - 0.15, h.s1 + 0.15, yt, d0, d1, 1 - k * 0.15);
              const c0 = F.W((h.s0 + h.s1) / 2, 0, (d0 + d1) / 2);
              colBox(cols, c0[0], c0[2], F.r[0], F.r[1], (h.s1 - h.s0) / 2 + 0.15, 0.15, street - 0.3, yt, 'step');
            }
            H.houseDoors?.push({ id: p.id, s0: h.s0, s1: h.s1, d: d + n * 0.3, y: street, o: F.o, r: F.r, n: F.n });   // pots by the door go here (clutter.mjs)
          }
        } else if (h.kind === 'shop') {
          // timber shopfront: pilasters, fascia and cornice, stallriser, glazing between mullions, door, step
          const fc0 = pick(r, FASCIA), fcol = C(p.fascia ?? fc0), rd = 0.14, gz = d - 0.1;
          reveal(wall, F, h, rd, col, d, false);
          fbox('stone', F, h.s0, h.s1, h.y0, h.y0 + 0.02, d - rd, d, C('#9a968c'), 't');
          abox('paint', F, -hw + 0.02, h.s0 + 0.04, Math.max(y0, h.y0), h.y1 + 0.62, d, d + 0.12, fcol, 'ort' + (eL ? 'l' : ''));
          abox('paint', F, h.s1 - 0.04, hw - 0.02, Math.max(y0, h.y0), h.y1 + 0.62, d, d + 0.12, fcol, 'olt' + (eR ? 'r' : ''));
          abox('paint', F, -hw + 0.02, hw - 0.02, h.y1, h.y1 + 0.58, d, d + 0.16, fcol, ends('ob'));
          abox('paint', F, -hw + 0.01, hw - 0.01, h.y1 + 0.58, h.y1 + 0.68, d, d + 0.24, mulc(fcol, 0.8), ends('otb'));
          const dw = 1.05, ds0 = h.door - dw / 2, ds1 = h.door + dw / 2, yS = h.y0 + 0.55, yT = h.y1 - (levels[0].h < 3 ? 0.25 : 0.45);
          const spans = [[h.s0, ds0], [ds1, h.s1]].filter(([a, b]) => b - a > 0.2);
          for (const [a, b] of spans) {
            abox('paint', F, a, b, h.y0, yS, gz - 0.04, gz + 0.04, fcol, 'ot');
            const n = Math.max(1, Math.round((b - a) / 1.3));
            if (IN) q4('glazing', F, [a, yS, gz], [a, yT, gz], [b, yT, gz], [b, yS, gz], WHITE, F.out); else aquad('pane', F, a, b, yS, yT, gz, WHITE);
            for (let k = 1; k < n; k++) { const s = a + (b - a) * k / n; abox('paint', F, s - 0.035, s + 0.035, yS, yT, gz, gz + 0.06, fcol, 'olr'); }
          }
          if (IN) q4('glazing', F, [h.s0, yT + 0.06, gz], [h.s0, h.y1, gz], [h.s1, h.y1, gz], [h.s1, yT + 0.06, gz], WHITE, F.out);
          else aquad('pane', F, h.s0, h.s1, yT + 0.06, h.y1, gz, WHITE);                              // transom lights
          abox('paint', F, h.s0, h.s1, yT, yT + 0.06, gz, gz + 0.06, fcol, 'otb');
          abox('paint', F, ds0 - 0.05, ds0, h.y0, yT, gz, gz + 0.06, fcol, 'olr'); abox('paint', F, ds1, ds1 + 0.05, h.y0, yT, gz, gz + 0.06, fcol, 'olr');
          const yD = Math.max(h.y0, levels[0].y);
          if (IN) H.shops?.set(p.id, { p, F, h, gz, ds0, ds1, yS, yT, yD, fcol, spans, y0, e, floor: levels[0].y, ceil: levels[0].y + levels[0].h });   // the leaf opens (index.html)
          else {
            aquad('door', F, ds0, ds1, yD, yD + 0.9, gz - 0.02, fcol); aquad('pane', F, ds0 + 0.1, ds1 - 0.1, yD + 0.9, yT - 0.1, gz - 0.02, WHITE);
            aquad('paint', F, ds0, ds0 + 0.1, yD + 0.9, yT, gz - 0.015, fcol); aquad('paint', F, ds1 - 0.1, ds1, yD + 0.9, yT, gz - 0.015, fcol); aquad('paint', F, ds0, ds1, yT - 0.1, yT, gz - 0.015, fcol);
          }
          if (yD > h.y0 + 0.01) {
            fbox('stone', F, ds0, ds1, h.y0, yD, gz - 0.02, d + 0.3, C('#9a968c'), 'olr');
            if (H.steps) H.steps.push({ o: F.o, r: F.r, n: F.n, s0: ds0, s1: ds1, d0: gz - 0.02, d1: d + 0.3, y: yD, sc: h.door, w: 0.9 }); else fbox('stone', F, ds0, ds1, yD - 0.001, yD, gz - 0.02, d + 0.3, C('#9a968c'), 't');   // the shop step's worn top: steps.mjs
            const c0 = F.W(h.door, 0, (gz + d + 0.3) / 2);
            colBox(cols, c0[0], c0[2], F.r[0], F.r[1], dw / 2, (d + 0.3 - gz) / 2, h.y0 - 0.3, yD, 'step');
          }
        }
      }
      // ---- bands: plinth, belt courses, cornice (full facades)
      if ((full || flank) && !(p.under > 0)) {
        const pt = P.PLINTH + 0.35, cuts = holes.filter(h => h.y0 < pt).map(h => [h.s0 - (h.kind === 'shop' ? 0.32 : 0.18), h.s1 + (h.kind === 'shop' ? 0.32 : 0.18)]).sort((a, b) => a[0] - b[0]);
        let s = -hw;
        for (const [a, b] of [...cuts, [hw, hw]]) { if (a - s > 0.05) fbox('stone', F, s, a, y0, pt, 0, 0.05, mulc(dressCol, 0.82), 'ot' + (s > -hw + 1e-3 || eL ? 'l' : '') + (a < hw - 1e-3 || eR ? 'r' : '')); s = Math.max(s, b); }
        // cellar vents (soupiraux) in the plinth under about half the ground-floor windows: drawn by vents.mjs (no random draws here)
        const vt = Math.min(pt - 0.07, street + 0.44);
        if (H.vents && vt - street > 0.22) holes.forEach((h, i) => {
          if (h.kind !== 'win' || h.f !== 0) return;
          let k = 2166136261; for (const ch of p.id + fc.key + i) k = Math.imul(k ^ ch.charCodeAt(0), 16777619); const u = (k >>> 0) / 4294967296;
          if (u > 0.55) return;
          const w = Math.min(0.62, (h.s1 - h.s0) * 0.78), sc = (h.s0 + h.s1) / 2;
          H.vents.push({ o: F.W(sc, 0, 0.05), r: F.R, n: F.out, w, y0: street + 0.13, y1: vt, col: mulc(dressCol, 0.82), kind: (k2 => k2 < 0.62 ? 0 : k2 < 0.86 ? 1 : 2)((Math.imul(k, 2654435761) >>> 0) / 4294967296) });
        });
      }
      if ((full || flank) && K.belt) for (const L of levels) if (L.f > 0 && L.y > (p.under || 0)) fbox(dressMat, F, -hw, hw, L.y - 0.08, L.y + 0.08, 0, 0.045, dressCol, ends('otb'));
      if ((full || flank) && BK && nb > 1) {                        // chained corners, or flat pilasters between the bays, from the first floor to the cornice
        const ya = levels[1].y + 0.08, yb = e - 0.34;
        if (BK === 2) { const step = nb > 4 ? 2 : nb, w = 0.17; for (let i = 0; i <= nb; i += step) for (const s of [Math.max(-hw + w, Math.min(hw - w, -hw + i * 2 * hw / nb))]) {
          for (let f = 1; f < levels.length; f++) { const a = levels[f].y + 0.08, b = f + 1 < levels.length ? levels[f + 1].y - 0.08 : yb; fbox(dressMat, F, s - w, s + w, a, b, 0, 0.035, dressCol, 'olr'); fbox(dressMat, F, s - w - 0.03, s + w + 0.03, b - 0.2, b - 0.1, 0.03, 0.055, dressCol, 'olrtb'); } } }
        else for (const sg of [-1, 1]) for (let y = ya, i = 0; y < yb - 0.05; i++) { const h = Math.min(0.42, yb - y), w = i % 2 ? 0.3 : 0.46; if (!levels.some(L => L.y - 0.08 < y + h && L.y + 0.08 > y && L.f > 1)) fbox(dressMat, F, sg > 0 ? hw - w : -hw, sg > 0 ? hw : -hw + w, y + 0.012, y + h - 0.012, 0, 0.03, mulc(dressCol, 0.96 + 0.08 * shutHash(p.id + i + sg)), 'o' + (sg > 0 ? (eR ? 'lr' : 'l') : (eL ? 'lr' : 'r')) + (i % 2 ? '' : 'b')); y += h; }
      }
      if ((full || flank) && K.cornice && !(gableFront && fc.sb)) {
        fbox(dressMat, F, -hw, hw, e - 0.34, e - 0.22, 0, 0.08, dressCol, ends('ob'));
        fbox(dressMat, F, -hw, hw, e - 0.22, e, 0, 0.2, dressCol, ends('otb'));
      } else if (full && p.style === 'canal' && fc.sb && !jetty) fbox('stone', F, -hw, hw, e - 0.1, e + 0.02, 0, 0.05, dressCol, ends('otb'));
      // balconies (blocks: 2nd and 5th floors)
      if (full && BALC && levels.length >= 5) for (const f of BALC) {
        const L = levels[f]; if (!L) continue;
        H.balc?.push({ id: p.id, o: F.o, r: F.r, n: F.n, s0: -hw + 0.3, s1: hw - 0.3, y: L.y, f, front: fc.front });
        fbox('stone', F, -hw + 0.3, hw - 0.3, L.y - 0.16, L.y, 0, 0.75, dressCol, 'olrtb');
        for (let s = -hw + 0.3; s < hw - 0.31; s += 2) { const s1 = Math.min(hw - 0.3, s + 2); for (const side of [1, -1]) aquad('grille', F, s, s1, L.y, L.y + 1.0, 0.72, C('#2a2d30'), side > 0 ? F.out : F.inn); }
        fbox('metal', F, -hw + 0.3, hw - 0.3, L.y + 0.97, L.y + 1.02, 0.7, 0.75, WHITE, 'olrtb');
        for (const s of [-hw + 0.3, hw - 0.3]) for (const side of [1, -1]) {
          const G = F_(F.W(s, 0, 0).filter((v, i) => i !== 1), [F.n[0], F.n[1]], [F.r[0] * side, F.r[1] * side], 0);
          aquad('grille', G, 0, 0.72, L.y, L.y + 1.0, 0, C('#2a2d30'), [F.r[0] * side, 0, F.r[1] * side]);
        }
      }
      // ---- Alsace timber framing on the jettied upper floors (and the gable)
      if (timber && fc.front) {
        const tb = (s0, s1, y1a, y1b) => fbox('timber', F, s0, s1, y1a, y1b, jetty, jetty + 0.03, timberCol, 'olrtb');
        const diag = (sa, ya, sb, yb2, wv = 0.075) => {   // a brace with vertical ends
          const k = wv * Math.hypot(sb - sa, yb2 - ya) / Math.abs(sb - sa), z = jetty + 0.028;
          q4('timber', F, [sa, ya - k, z], [sa, ya + k, z], [sb, yb2 + k, z], [sb, yb2 - k, z], timberCol, F.out);
        };
        const ups = levels.filter(L => L.f > 0);
        for (const L of ups) {
          const yTop = L.f === levels.length - 1 ? e : L.y + L.h, wins = upper.filter(h => h.f === L.f).sort((a, b) => a.s0 - b.s0);
          tb(-hw, hw, L.y - 0.1, L.y + 0.12);
          if (L.f === levels.length - 1) tb(-hw, hw, e - 0.16, e);
          const posts = [[-hw, -hw + 0.18], [hw - 0.18, hw]];
          for (const h of wins) { posts.push([h.s0 - 0.15, h.s0], [h.s1, h.s1 + 0.15]); tb(h.s0 - 0.15, h.s1 + 0.15, h.y0 - 0.14, h.y0); tb(h.s0 - 0.15, h.s1 + 0.15, h.y1, h.y1 + 0.14); }
          posts.sort((a, b) => a[0] - b[0]);
          for (const [a, b] of posts) tb(a, b, L.y + 0.12, yTop - (L.f === levels.length - 1 ? 0.16 : 0.1));
          // braces in the solid panels; a St Andrew's cross under each window
          for (let i = 0; i + 1 < posts.length; i++) {
            const a = posts[i][1], b = posts[i + 1][0]; if (b - a < 0.45) continue;
            const under = wins.find(h => h.s0 >= a - 0.01 && h.s1 <= b + 0.01);
            if (under) { const yA = L.y + 0.12, yB = under.y0 - 0.14; if (yB - yA > 0.3) { diag(a, yA, b, yB, 0.055); diag(a, yB, b, yA, 0.055); } continue; }
            const ym = L.y + 0.12 + (yTop - L.y - 0.3) * 0.62, leftUp = (i % 2 === 0);
            diag(a, leftUp ? L.y + 0.12 : ym, b, leftUp ? ym : L.y + 0.12);
            tb(a, b, L.y + 0.12 + (yTop - L.y) * 0.45, L.y + 0.12 + (yTop - L.y) * 0.45 + 0.12);
          }
        }
        if (gableFront) {                          // king post, collar and struts in the gable
          const h = rise; tb(-0.08, 0.08, e, e + h - 0.15);
          const yc = e + Math.min(2.4, h * 0.55), sc = hw * (1 - (yc - e) / h);
          if (sc > 0.6) { tb(-sc + 0.1, sc - 0.1, yc, yc + 0.12); diag(-sc + 0.15, e + 0.05, -0.09, yc); diag(0.09, yc, sc - 0.15, e + 0.05); }
        }
      }
    }

    // ---- roof (real thickness, overhangs only where nothing abuts)
    const ex = k => faces.find(f => f.key === k).exposed || (k === 'front' && !!p.out);
    if (roofT === 'flat') { A.quad('roof', Fp.W(-p.hw, -p.hd, e), Fp.W(-p.hw, p.hd, e), Fp.W(p.hw, p.hd, e), Fp.W(p.hw, -p.hd, e), rc, UP); }
    else if (roofT === 'spire') {
      const top = Fp.W(0, 0, e + (lm?.spire || 10)), c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let k = 0; k < 4; k++) { const [a0, b0] = c[k], [a1, b1] = c[(k + 1) % 4], d = Fp.dir((a0 + a1) / 2, (b0 + b1) / 2); A.tri('roof', Fp.W(a0 * p.hw, b0 * p.hd, e), top, Fp.W(a1 * p.hw, b1 * p.hd, e), rc, [d[0], 0.6, d[2]]); }
    } else {
      const B1 = p.hd + (jetty || 0), B0 = p.hd, tv = 0.17, oe = K.eave, ov = K.verge, under = C('#4a3c30');
      let R;
      if (roofT === 'gable') R = { slopes: ['f', 'b'], ext: [-p.hw - (ex('left') ? ov : 0), p.hw + (ex('right') ? ov : 0), -B0 - oe, B1 + oe] };
      else if (roofT === 'gableFront') R = { slopes: ['l', 'r'], ext: [-p.hw - (ex('left') ? oe : 0), p.hw + (ex('right') ? oe : 0), -B0 - (ex('back') ? ov * 0.6 : 0), parapet ? B1 - 0.3 : B1 + (ex('front') ? ov : 0)] };
      else R = { slopes: ['f', 'b', 'l', 'r'], ext: [-p.hw - (ex('left') ? oe : 0), p.hw + (ex('right') ? oe : 0), -B0 - (ex('back') ? oe : 0), B1 + oe] };
      Object.assign(R, { e, tan: tanE, tv, rect: [-p.hw, p.hw, -B0, B1] });
      planeRoof(Fp, R, rc, under);
      const ridgeY = e + rise + tv;
      // gable walls the facades do not draw
      if (roofT === 'gable') for (const sa of [-1, 1]) {
        A.tri(wall, Fp.W(sa * p.hw, -B0, e), Fp.W(sa * p.hw, (B1 - B0) / 2, e + rise), Fp.W(sa * p.hw, B1, e), col, Fp.dir(sa, 0));
      }
      if (gableFront) for (const sb of [-1, 1]) {
        const k = sb > 0 ? 'front' : 'back'; if (drawn.has(k)) continue;
        const bb = sb > 0 ? B1 : -B0;
        A.tri(wall, Fp.W(-p.hw, bb, e), Fp.W(0, bb, e + rise), Fp.W(p.hw, bb, e), col, Fp.dir(0, sb));
      }
      // ridge tiles
      const capA = roofT === 'gable' ? [R.ext[0], R.ext[1]] : null;
      const ridgeTile = (a0, b0, a1, b1) => {
        const L = Math.hypot(a1 - a0, b1 - b0); if (L < 0.2) return;
        const ua = (a1 - a0) / L, ub = (b1 - b0) / L, na = -ub, nb2 = ua, w = 0.13, y1 = ridgeY + 0.1, y0r = ridgeY - 0.06;
        const Q = (s, t, y) => Fp.W(a0 + ua * s + na * t, b0 + ub * s + nb2 * t, y);
        A.quad('roof', Q(0, -w, y1), Q(0, w, y1), Q(L, w, y1), Q(L, -w, y1), mulc(rc, 0.75), UP);
        for (const sg of [-1, 1]) A.quad('roof', Q(0, sg * w, y0r), Q(0, sg * w, y1), Q(L, sg * w, y1), Q(L, sg * w, y0r), mulc(rc, 0.75), Fp.dir(na * sg, nb2 * sg));
        for (const [s, sg] of [[0, -1], [L, 1]]) A.quad('roof', Q(s, -w, y0r), Q(s, -w, y1), Q(s, w, y1), Q(s, w, y0r), mulc(rc, 0.75), Fp.dir(ua * sg, ub * sg));
      };
      const midB = (B1 - B0) / 2;
      if (roofT === 'gable') ridgeTile(capA[0], midB, capA[1], midB);
      else if (gableFront) ridgeTile(0, R.ext[2], 0, R.ext[3]);
      else if (p.hw >= (B0 + B1) / 2) { const h2 = (B0 + B1) / 2; ridgeTile(-p.hw + h2, midB, p.hw - h2, midB); }
      else { const h2 = p.hw; ridgeTile(0, -B0 + h2, 0, B1 - h2); }

      // ---- dormers on the front slope of ridge-parallel roofs (and hips)
      if ((roofT === 'gable' || roofT === 'hip') && rise >= 2.4 && !plain && r() < K.dormer) {
        p._dorm = true;
        const nbD = Math.max(1, Math.round(2 * p.hw / K.bay)), dw = 0.62, set = 0.55;
        for (let i = 0; i < nbD; i++) {
          if (nbD > 2 && i % 2 !== (nbD % 2 ? 0 : 1) && nbD !== 3) continue;
          if (nbD === 3 && i !== 1 && !(2 * p.hw > 8)) continue;
          const ac = -p.hw + (i + 0.5) * 2 * p.hw / nbD; if (Math.abs(ac) > p.hw - 1.0 && roofT === 'hip') continue;
          const yr = q => e + tanE * q + tv, qd = set, yb2 = yr(qd) - 0.04, yt = yb2 + 1.45, apex = yt + 0.55;
          const Fd = F_(Fp.W(ac, B1 - qd, 0).filter((v, k) => k !== 1), [Fp.dir(1, 0)[0], Fp.dir(1, 0)[2]], [Fp.dir(0, 1)[0], Fp.dir(0, 1)[2]], dw);
          const hole = { s0: -0.42, s1: 0.42, y0: yb2 + 0.18, y1: yb2 + 1.28 };
          wallPanel(wall === 'brick' ? 'brick' : 'plaster', Fd, mulc(col, 1.02), yb2, [[-dw, yt], [0, apex], [dw, yt]], [hole]);
          reveal('plaster', Fd, hole, 0.1, col); glazing(Fd, hole, 0.1, frameCol, p.style === 'canal' ? 'sash' : 'casement');
          const qt = (yt - e - tv) / tanE, qa = (apex - e - tv) / tanE;
          for (const sg of [-1, 1]) {
            A.tri(wall === 'brick' ? 'brick' : 'plaster', Fp.W(ac + sg * dw, B1 - qd, yb2), Fp.W(ac + sg * dw, B1 - qd, yt), Fp.W(ac + sg * dw, B1 - qt, yt), mulc(col, 0.95), Fp.dir(sg, 0));
            // dormer roof slope: from the eave line (0.12 out) back to where it meets the main roof
            const o = 0.14, ea = ac + sg * (dw + o), ey = yt - o * 0.55 / dw;
            A.quad('roof', Fp.W(ea, B1 - qd + 0.12, ey + 0.08), Fp.W(ac, B1 - qd + 0.12, apex + 0.08), Fp.W(ac, B1 - qa - 0.05, apex + 0.08), Fp.W(ea, B1 - qa - 0.05, ey + 0.08), rc, (() => { const d = Fp.dir(sg, 0); return [d[0] * 0.6, 1, d[2] * 0.6]; })());
            A.quad('wood', Fp.W(ea, B1 - qd + 0.12, ey), Fp.W(ac, B1 - qd + 0.12, apex), Fp.W(ac, B1 - qd, apex), Fp.W(ea, B1 - qd, ey), under, (() => { const d = Fp.dir(sg, 0); return [-d[0] * 0.6, -1, -d[2] * 0.6]; })());
          }
        }
      }
      // ---- chimneys with a cap and two clay pots
      const chimAB = [];
      if (!plain) {
        const nC = 2 * p.hw >= 10 && roofT === 'gable' ? 2 : 1, side = r() < 0.5 ? -1 : 1;
        const stackMat = p.style === 'canal' || wall === 'brick' ? 'brick' : p.style === 'cottage' || wall === 'stone' ? 'stone' : 'plaster';
        for (let k = 0; k < nC; k++) {
          let a, b;
          if (roofT === 'gable') { a = (k ? -side : side) * (p.hw - 0.55); b = midB; }
          else if (gableFront) { a = 0; b = -B0 + Math.min(2.2, (B0 + B1) * 0.3); }
          else { const along = p.hw >= (B0 + B1) / 2; a = along ? side * Math.max(0, p.hw - (B0 + B1) / 2 - 0.3) : 0; b = along ? midB : midB + side * Math.max(0, (B0 + B1) / 2 - p.hw - 0.3); }
          const c0 = Fp.W(a, b, 0), top = ridgeY + 0.95;
          H.obox(A, stackMat, c0[0], c0[2], p.ux, p.uz, 0.3, 0.36, ridgeY - 1.2, top, stackMat === 'brick' ? C('#9c5b4a') : mulc(col, 0.92), 'tnsew');
          H.obox(A, 'stone', c0[0], c0[2], p.ux, p.uz, 0.36, 0.42, top, top + 0.07, C('#8d8a83'), 'tbnsew');
          for (const sg of [-1, 1]) { const q = Fp.W(a + sg * 0.14, b, 0); H.cyl(A, 'stone', q[0], q[2], 0.085, top + 0.07, top + 0.42, 6, C('#a35a3c')); }
          H.chimneys?.push([c0[0], top + 0.42, c0[2]]);                              // the stack's top, for the game's smoke
          chimAB.push([a, b, top]);
        }
      }
      // what rooftop.mjs needs: the roof's frame, eave lines and slopes (no random draws here)
      H.roofs?.push({ id: p.id, style: p.style, type: roofT, c: [p.cx, p.cz], u: [p.ux, p.uz], v: [nx * fsg, nz * fsg], e, tv, tan: tanE, rise, rect: [-p.hw, p.hw, -B0, B1], ext: R.ext.slice(), chim: chimAB, dorm: !!p._dorm });
    }
    // oriel, turret, gate (landmarks)
    if (lm?.oriel) {
      const o = lm.oriel, top = e + 1.5;
      H.cyl(A, wall, o.x, o.z, o.r, o.y0, top, 8, col);
      H.cone(A, wall, o.x, o.z, o.r, o.y0, o.y0 - 1.3, 8, col, 0.25, true);
      H.cone(A, 'roof', o.x, o.z, o.r + 0.15, top, top + o.cone, 8, rc);
    }
    // a hollow turret (the museum): above the ground floor it stays solid; below, only the half standing out of the
    // facade is built, with a door in its front facet and a window either side (the half inside is the gallery's bay)
    function turretHollow(t) {
      const yF = levels[0].y, yC = yF + levels[0].h, out = [TU.c[0] - p.cx, TU.c[1] - p.cz], ol = Math.hypot(...out); out[0] /= ol; out[1] /= ol;
      H.cyl(A, wall, t.x, t.z, t.r, yC, t.h, t.sides, col);
      cols.push({ t: 'cyl', c: [t.x, (yC + t.h) / 2, t.z], r: TU.Ro, hh: (t.h - yC) / 2, tag: 'turret' });
      // cornice on a corbel ring, then the slate cone (the solid turret's roof)
      H.cone(A, dressMat, t.x, t.z, t.r, t.h - 0.6, t.h - 0.32, t.sides, dressCol, t.r + 0.16);
      H.cyl(A, dressMat, t.x, t.z, t.r + 0.16, t.h - 0.32, t.h, t.sides, dressCol);
      H.cone(A, 'roof', t.x, t.z, t.r + 0.32, t.h, t.h + t.cone, t.sides, rc);
      // windows on the upper storeys of the facets facing out (the turret is solid up there: a casing 14 cm proud fakes the reveal)
      const rows = levels.slice(1).map(l => [l.y + 0.95, l.y + 0.95 + Math.min(1.55, l.h - 1.25)]);
      if (t.h - e > 2.8) rows.push([e + 0.55, e + 0.55 + Math.min(1.4, t.h - e - 1.6)]);
      const [uw] = TU.win;
      for (let k = 0; k < TU.n; k++) {
        const f = TU.facet(k); if (f.n[0] * out[0] + f.n[1] * out[1] < 0.35) continue;
        const Fw = F_([TU.c[0] + f.n[0] * TU.Ro, TU.c[1] + f.n[1] * TU.Ro], f.t, f.n, TU.ho);
        for (const [y0, y1] of rows) {
          if (y1 - y0 < 0.6) continue;
          cquad(y1 - y0 > 1.4 ? 'winFr3' : 'winAtt', Fw, -uw / 2, uw / 2, y0, y1, 0.004, frameCol);
          H.windows?.push({ q: [Fw.W(-uw / 2, y0, 0.016), Fw.W(-uw / 2, y1, 0.016), Fw.W(uw / 2, y1, 0.016), Fw.W(uw / 2, y0, 0.016)], n: Fw.out, attic: y0 > e, cell: CELL[y1 - y0 > 1.4 ? 'winFr3' : 'winAtt'].map(v => v / AT) });
          fbox(dressMat, Fw, -uw / 2 - 0.12, -uw / 2, y0, y1, 0, 0.14, dressCol, 'olrt'); fbox(dressMat, Fw, uw / 2, uw / 2 + 0.12, y0, y1, 0, 0.14, dressCol, 'olrt');
          fbox(dressMat, Fw, -uw / 2 - 0.12, uw / 2 + 0.12, y1, y1 + 0.16, 0, 0.14, dressCol, 'olrtb');
          fbox(dressMat, Fw, -uw / 2 - 0.08, uw / 2 + 0.08, y0 - 0.07, y0, 0, 0.17, dressCol, 'olrtb');
          A.quad(wall, Fw.W(-uw / 2, y1, 0.004), Fw.W(uw / 2, y1, 0.004), Fw.W(uw / 2, y1, 0.14), Fw.W(-uw / 2, y1, 0.14), mulc(col, 0.7), DOWN);
        }
      }
      const [dw, dh] = TU.door, [ww, wh, sill] = TU.win, half = TU.wall / 2;
      for (let k = 0; k < TU.n; k++) {
        const f = TU.facet(k), dot = f.n[0] * out[0] + f.n[1] * out[1]; if (dot < -1e-3) continue;
        const sg = Math.abs(dot) < 1e-3 ? Math.sign(f.t[0] * out[0] + f.t[1] * out[1]) : 0, u0 = sg > 0 ? 0 : -TU.ho, u1 = sg < 0 ? 0 : TU.ho;
        const o = [TU.c[0] + f.n[0] * TU.Ro, TU.c[1] + f.n[1] * TU.Ro], Ff = F_(o, f.t, f.n, TU.ho);
        const hs = k === TU.kd ? [{ s0: -dw / 2, s1: dw / 2, y0: yF, y1: yF + dh, door: true }] : TU.wins.includes(k) ? [{ s0: -ww / 2, s1: ww / 2, y0: yF + sill, y1: yF + sill + wh }] : [];
        const xs = [...new Set([u0, u1, ...hs.flatMap(h => [h.s0, h.s1])])].sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i++) {
          const a = xs[i], b = xs[i + 1], h = hs.find(q => q.s0 <= a + 1e-6 && q.s1 >= b - 1e-6);
          for (const [ya, yb2] of h ? [[yb, h.y0], [h.y1, yC]] : [[yb, yC]]) if (yb2 - ya > 1e-3) q4(wall, Ff, [a, ya, 0], [a, yb2, 0], [b, yb2, 0], [b, ya, 0], col, Ff.out);
        }
        fbox('stone', Ff, u0, u1, yb, P.PLINTH + 0.35, 0, 0.05, mulc(dressCol, 0.82), 'ot');      // the plinth round the turret
        for (const h of hs) {
          reveal(wall, Ff, h, half, col, 0, !h.door);
          fbox(dressMat, Ff, h.s0 - 0.12, h.s0, h.y0, h.y1, 0, 0.03, dressCol, 'olrt'); fbox(dressMat, Ff, h.s1, h.s1 + 0.12, h.y0, h.y1, 0, 0.03, dressCol, 'olrt');
          fbox(dressMat, Ff, h.s0 - 0.12, h.s1 + 0.12, h.y1, h.y1 + 0.18, 0, 0.04, dressCol, 'olrt');
          if (h.door) {
            fbox(dressMat, Ff, -0.09, 0.09, h.y1 - 0.05, h.y1 + 0.24, 0, 0.06, dressCol, 'olrtb');        // keystone
            fbox('stone', Ff, h.s0, h.s1, yF - 0.02, yF, -TU.wall, 0.03, C('#9a968c'), 't');              // threshold
          } else {
            fbox(dressMat, Ff, h.s0 - 0.07, h.s1 + 0.07, h.y0 - 0.07, h.y0, 0, 0.07, dressCol, 'otb');      // sill
            q4('glazing', Ff, [h.s0, h.y0, -half], [h.s0, h.y1, -half], [h.s1, h.y1, -half], [h.s1, h.y0, -half], WHITE, Ff.out);
            for (const [a, b, ya, yb2] of P.winBars(h.s0, h.s1, h.y0, h.y1)) abox('paint', Ff, a, b, ya, yb2, -half - 0.03, -half + 0.03, frameCol, 'oilrtb');
          }
        }
        // the ring wall's colliders, the door gap left open
        const seg = (ua, ub, ya, yb2) => { const c = Ff.W((ua + ub) / 2, 0, -half); colBox(cols, c[0], c[2], f.t[0], f.t[1], (ub - ua) / 2, half, ya, yb2, 'turret wall'); };
        if (k === TU.kd) { seg(u0, -dw / 2, yb, yC); seg(dw / 2, u1, yb, yC); seg(-dw / 2, dw / 2, yF + dh, yC); } else seg(u0, u1, yb, yC);
      }
      // steps down to the avenue (risers ~17 cm, treads 30 cm)
      const f = TU.facet(TU.kd), o = [TU.c[0] + f.n[0] * TU.Ro, TU.c[1] + f.n[1] * TU.Ro], Fd = F_(o, f.t, f.n, TU.ho);
      const street = Math.max(0, P.terrainY(o[0] + f.n[0] * 0.8, o[1] + f.n[1] * 0.8)), riseT = yF - street, ns = Math.max(0, Math.round(riseT / 0.17));
      for (let k = 0; k < ns; k++) {
        const yt = yF - riseT * k / ns, d0 = k * 0.3, d1 = (k + 1) * 0.3;
        fbox('stone', Fd, -0.75, 0.75, street - 0.05, yt, d0, d1, C('#9a968c'), 'olrt');
        const c0 = Fd.W(0, 0, (d0 + d1) / 2); colBox(cols, c0[0], c0[2], f.t[0], f.t[1], 0.75, 0.15, street - 0.3, yt, 'step');
      }
    }
    if (lm?.turret && TU) turretHollow(lm.turret);
    else if (lm?.turret) {
      const t = lm.turret;
      H.cyl(A, wall, t.x, t.z, t.r, yb, t.h, t.sides, col);
      H.cone(A, 'roof', t.x, t.z, t.r + 0.2, t.h, t.h + t.cone, t.sides, rc);
      cols.push({ t: 'cyl', c: [t.x, (yb + t.h) / 2, t.z], r: t.r * Math.cos(Math.PI / t.sides), hh: (t.h - yb) / 2, tag: 'turret' });
    }
    if (lm?.gate) { gateway(lm); gateway(lm, true); }
  }
  // a land gate's face, to the town and to the fields: a dressed surround standing 45 cm proud round the open arch, a
  // string course, arrow slits either side (the leaves: gates.mjs)
  function gateway(lm, out = false) {
    const gx = (lm.box[0] + lm.box[2]) / 2, zf = out ? 99.6 : lm.box[1], sF = out ? 1 : -1, F = F_([gx, zf], [-sF, 0], [0, sF], 0);
    const g0 = 0, w = 2.3, ys = g0 + 3.3, yc = ys + w, D = 0.45, ring = 0.55, N = 14;
    const st = C('#cfc6b4'), dark = C('#1c1a17');
    const arc = (r, t) => [-r * Math.cos(t), ys + r * Math.sin(t)];
    // jambs (plinth, shafts, impost blocks), then the voussoir ring with a keystone
    for (const sg of [-1, 1]) {
      const a = sg < 0 ? -w - ring : w, b = sg < 0 ? -w : w + ring;
      fbox('stone', F, a - 0.05, b + 0.05, g0 - 0.1, g0 + 0.5, 0, D + 0.05, mulc(st, 0.9), 'olrt');
      fbox('stone', F, a, b, g0 + 0.5, ys - 0.25, 0, D, st, 'olr');
      fbox('stone', F, a - 0.08, b + 0.08, ys - 0.25, ys, 0, D + 0.08, mulc(st, 1.05), 'olrtb');
      const c = F.W((a + b) / 2, 0, D / 2); cols.push({ t: 'box', c: [c[0], (g0 + ys) / 2, zf + sF * D / 2], h: [ring / 2 + 0.05, (ys - g0) / 2, D / 2 + 0.05], yaw: 0, tag: 'gate jamb' });
    }
    for (let i = 0; i < N; i++) {
      const t0 = Math.PI * i / N, t1 = Math.PI * (i + 1) / N, key = i === N / 2 - 1 || i === N / 2, r1 = w + ring + (key ? 0.18 : 0);
      const [p0, q0] = arc(w, t0), [p1, q1] = arc(w, t1), [P0, Q0] = arc(r1, t0), [P1, Q1] = arc(r1, t1), sc = mulc(st, i % 2 ? 0.93 : 1.02);
      q4('stone', F, [p0, q0, D], [P0, Q0, D], [P1, Q1, D], [p1, q1, D], sc, F.out);                          // face
      const mid = (t0 + t1) / 2, inn = [Math.cos(mid), 0, 0], sofN = [inn[0], -Math.sin(mid), 0];
      q4('stone', F, [p0, q0, 0], [p0, q0, D], [p1, q1, D], [p1, q1, 0], mulc(sc, 0.8), sofN);                   // soffit
      q4('stone', F, [P0, Q0, 0], [P0, Q0, D], [P1, Q1, D], [P1, Q1, 0], sc, [-inn[0], Math.sin(mid), 0]);          // extrados
    }
    // string course over the arch along the whole face, two arrow slits above it
    if (out) return;
    const L = lm.box[0] - gx, R = lm.box[2] - gx, ysc = yc + 1.1;
    fbox('stone', F, L, R, ysc, ysc + 0.22, 0, 0.16, st, 'otb');
    for (const sx of [-4.2, 4.2]) {
      fbox('stone', F, sx - 0.32, sx + 0.32, ysc + 1.2, ysc + 3.0, 0, 0.08, mulc(st, 0.96), 'olrtb');
      q4('stone', F, [sx - 0.07, ysc + 1.4, 0.085], [sx - 0.07, ysc + 2.8, 0.085], [sx + 0.07, ysc + 2.8, 0.085], [sx + 0.07, ysc + 1.4, 0.085], dark, F.out);
    }
  }
  return placed;
}
