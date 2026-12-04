// Zombie complex, Phase 1 loader: levels.mjs -> greybox geometry, streaming cells, portals, colliders.
// Pure data (no three.js), so it runs in Node for tests and in the browser for the game.
// Plan units metres. world.x = plan x, world.z = plan y, world.y = up.
import { FLOORS, CORE, COLS, W, H, doorsOf, buildCells, G } from './levels.mjs';
import { PH_DIMS } from './props-dims.mjs';
import { settleProps } from './zc-settle.mjs';
export const settleLog = [], settleLists = [];
import { SCRAP, MAT } from './zc-scrap.mjs';
import { roomSpec } from './rooms100.mjs';

// Heights: 3.75 m floor to floor (21 risers of 178.6 mm: 11 + 10, as Stair 3 in the tour photos), 0.45 m slab,
// 2.75 m finished room ceiling and 2.5 m in corridors (services run above them), 2.1 m doors.
export const DIM = {
  slab: 0.45, roomH: 2.75, corrH: 2.5, ftf: 3.75, doorH: 2.1, wallT: 0.2, outerT: 1.0,
  riser: 3.75 / 21, tread: 0.26,
  coreHalf: 0.1, f1N: 11, f2N: 10,                    // stair: centre wall half thickness, risers per flight
  waterH: 0.4, colR: 0.6, railH: 1.05, fireW: 1.8,
};
DIM.farY = DIM.f1N * DIM.riser;                       // 1.96: half landing (vault tunnel joins here, between 100 and 200)
// Machine room's orange steel stair: 100 floor up through the 200 void onto the mezzanine (east edge of the void).
export const MSTAIR = { x0: 12.0 - 20 * DIM.tread, x1: 12.0, z0: 36.75, z1: 37.85 };
// LEAN: fewer props (the user: clear floors for the squad fights). keep = share of wall groups placed; fill = shelf stock.
export const LEAN = { keep: 0.45, fill: 0.4 };
export const LEVEL_Y = { l400: 3 * DIM.ftf, l300: 2 * DIM.ftf, l200: DIM.ftf, l100: 0, b: -DIM.ftf };
const E = 1e-6;

// Greybox colours (linear-ish pastels from plan-viewer, darkened for floors).
const COL = { corr: 0xbdbab2, off: 0xb8ae9c, bunk: 0x9eb08f, soq: 0x9eb08f, wc: 0x93a9b8, wet: 0x93a9b8, food: 0xb8a37c, mess: 0xb8a37c,
  safe: 0x7fa886, store: 0xa8a59d, plant: 0x8f949b, med: 0xb89ca5, ward: 0xb89ca5, cmd: 0x9d97b5, arm: 0xa88480, rec: 0x97ada8,
  entry: 0xb89a7a, hatch: 0x8f968a, res: 0x6f8ea6, stair: 0x8e98a6, lift: 0x1a1a1a };
const C_WALL = 0xd8d4c8, C_CEIL = 0xb7b7b2, C_CORR_WALL = 0xc9c6bb, C_FRAME = 0x55575a, C_STEP = 0x8a8f96, C_COL = 0x9a9890,
  C_LIFT = 0x141414, C_RAIL = 0xc8a227, C_MARK = 0xf08a24, C_SLAB = 0x8c8a84,
  C_BASE = 0x1e1e1e, C_DUCT = 0x9da3a7, C_PIPE = 0xd8d5cb, C_SPRINK = 0xa3352c, C_COND = 0x8e9295, C_HANG = 0x6d7073, C_LAMP = 0xfff6dc,
  C_HAND = 0x4a4d50, C_RED = 0xa82a22, C_GEN = 0x7e9a7a, C_GEN2 = 0x5f7a5c;
const rgb = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
// Replica-level finishes and tints (photos: cream painted walls, bare concrete in the 100 corridors, sealed concrete and
// vinyl tile floors, painted concrete ceilings).
const C_FL_CONC = 0x8e8a83, C_FL_VINYL = 0xbcb7a9, C_FL_BASE = 0x75716a, C_RAW_WALL = 0xb7b4ab, C_ORANGE = 0xc4521f, C_TREAD = 0x7b7f82, C_EMERG = 0xffe2b0;
const VINYL_T = new Set(['bunk', 'soq', 'safe', 'off', 'med', 'ward', 'rec', 'cmd', 'mess']);
function layerOf(col) {
  switch (col) {
    case 0xb7b7b2: return LAY.ceil;                                               // C_CEIL
    case 0x9a9890: case 0x8c8a84: case C_RAW_WALL: return LAY.raw;                // columns, slab edges, bare walls
    case 0xc8a227: case C_ORANGE: case 0xf08a24: return LAY.wpaint;              // worn safety paint: rails, machine stair, posts
    case 0x55575a: case 0x141414: case 0xa3352c: case 0x4a4d50: case C_TREAD: case 0x6b6e70: return LAY.steel;
    case 0x1e1e1e: return LAY.rubber;
    case 0x9da3a7: case 0x8e9295: case 0x6d7073: return LAY.galv;
    case 0xfff6dc: return LAY.lamp;
    case C_EMERG: return LAY.emerg;
    case C_FL_CONC: case C_FL_BASE: return LAY.concF;
    case C_FL_VINYL: return LAY.vinyl;
    default: return LAY.paint;
  }
}

// ---------------------------------------------------------------- geometry accumulator (triangles, per cell)
// Accumulator per cell. Besides position / normal / colour every vertex carries its finish layer (m) and, for the
// lightmap, the quad it belongs to (lq, -1 = lit per vertex) and its corner parameters (lp: s along a->b, t along a->d).
// q lists the lightmapped quads (corners a, b, d and the normal).
function Acc() { return { p: [], n: [], c: [], m: [], lq: [], lp: [], q: [], su: [] }; }
// Finish layers (texture array slices, see zc-look.mjs)
export const LAY = { paint: 0, ceil: 1, concF: 2, vinyl: 3, galv: 4, steel: 5, rubber: 6, raw: 7, lamp: 8, emerg: 9, stencil: 10, exit: 11, wpaint: 12 };
let SIGNUV = null;                                     // [u0, v0, u1, v1] in the level's sign atlas for the next quad
let EDGE = null;                                        // box(): which edges of the next quad are rounded (shader bevel) + radius
let LAYER = -1;                                         // set by a caller to force the finish of the next pieces
const setLayer = l => { LAYER = l; };
const SHADE_OFF = { on: false };                        // replica levels: the bake supplies shading, no fake darkening
function quad(A, a, b, c, d, n, col, shade, lmq) {    // a,b,c,d corners in order round the quad; triangle winding fixed to face n
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
  const V = flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d], ST = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  const k = rgb(col), lay = LAYER >= 0 ? LAYER : layerOf(col);
  let qi = lmq;
  if (qi === undefined) { qi = A.q.length; A.q.push(EDGE ? { a, b, d, n, e: [EDGE.m, Math.hypot(ux, uy, uz), Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]), EDGE.R] } : { a, b, d, n }); }
  const CS = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (let i = 0; i < 6; i++) {
    const v = V[i];
    A.p.push(v[0], v[1], v[2]); A.n.push(n[0], n[1], n[2]);
    const s = shade && !SHADE_OFF.on ? shade(v) : 1; A.c.push(k[0] * s, k[1] * s, k[2] * s);
    A.m.push(lay); A.lq.push(qi); A.lp.push(CS[ST[i]][0], CS[ST[i]][1]);
    if (SIGNUV) A.su.push(SIGNUV[0] + CS[ST[i]][0] * (SIGNUV[2] - SIGNUV[0]), SIGNUV[1] + CS[ST[i]][1] * (SIGNUV[3] - SIGNUV[1])); else A.su.push(0, 0);
  }
  return qi;
}
const pushVL = (A, lay) => { A.m.push(lay); A.lq.push(-1); A.lp.push(0, 0); A.su.push(0, 0); };   // a per-vertex-lit vertex
// Box (axis aligned) -> 6 faces (skip faces in `skip`, e.g. 'b' bottom)
let colsDropped = 0;   // columns left out because they stood in front of a doorway (all levels)
function box(A, x0, y0, z0, x1, y1, z1, col, skip = '') {
  // Every face carries the edges it shares with another face of this box that is drawn: the shader rounds those by R
  // (no extra triangles); edges against a skipped face (sitting on a floor, built into a wall) stay sharp.
  const R = Math.min(0.016, 0.4 * Math.min(x1 - x0, y1 - y0, z1 - z0));
  const side = p => (Math.abs(p[0] - x0) < 1e-6 ? 'x' : Math.abs(p[0] - x1) < 1e-6 ? 'X' : '') + (Math.abs(p[1] - y0) < 1e-6 ? 'b' : Math.abs(p[1] - y1) < 1e-6 ? 't' : '') + (Math.abs(p[2] - z0) < 1e-6 ? 'z' : Math.abs(p[2] - z1) < 1e-6 ? 'Z' : '');
  const F = (a, b, c, d, n, sh, own) => {
    let m = 0;
    [[a, d, 1], [b, c, 2], [a, b, 4], [d, c, 8]].forEach(([p, q, bit]) => {     // edges s=0, s=1, t=0, t=1
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], nb = side(mid).replace(own, '');
      if (nb.length === 1 && !skip.includes(nb)) m |= bit;
    });
    EDGE = R > 0.002 && m ? { m, R } : null; quad(A, a, b, c, d, n, col, sh); EDGE = null;
  };
  const s = v => 1;
  if (!skip.includes('t')) F([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], s, 't');
  if (!skip.includes('b')) F([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], s, 'b');
  const sh = v => (v[1] - y0 < 0.01 ? 0.8 : 1);
  if (!skip.includes('x')) F([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], sh, 'x');
  if (!skip.includes('X')) F([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], sh, 'X');
  if (!skip.includes('z')) F([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], sh, 'z');
  if (!skip.includes('Z')) F([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], sh, 'Z');
}
// Tube (n-sided prism) from p0 to p1, radius r, smooth normals.
function tube(A, p0, p1, r, n, col, caps = false) {
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(...d) || 1, w = d.map(v => v / L);
  const ref = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = cross(w, ref); const ul = Math.hypot(...u); u = u.map(v => v / ul); const v = cross(w, u);
  const k = rgb(col), ring = [], lay = LAYER >= 0 ? LAYER : layerOf(col);
  for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); ring.push([u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]); }
  const P = (q, nn) => [q[0] + nn[0] * r, q[1] + nn[1] * r, q[2] + nn[2] * r];
  // winding: front faces outward (checked on the first segment, the same for all)
  const f0 = P(p0, ring[0]), f1 = P(p1, ring[0]), f2 = P(p1, ring[1]), cr0 = cross([f1[0] - f0[0], f1[1] - f0[1], f1[2] - f0[2]], [f2[0] - f0[0], f2[1] - f0[1], f2[2] - f0[2]]);
  const out = cr0[0] * (ring[0][0] + ring[1][0]) + cr0[1] * (ring[0][1] + ring[1][1]) + cr0[2] * (ring[0][2] + ring[1][2]) > 0;
  for (let i = 0; i < n; i++) {
    const n0 = ring[i], n1 = ring[i + 1];
    for (const [q, nn] of out ? [[p0, n0], [p1, n0], [p1, n1], [p0, n0], [p1, n1], [p0, n1]] : [[p0, n0], [p1, n1], [p1, n0], [p0, n0], [p0, n1], [p1, n1]]) { A.p.push(...P(q, nn)); A.n.push(...nn); A.c.push(...k); pushVL(A, lay); }
  }
  if (caps) for (const [q, sg] of [[p0, -1], [p1, 1]]) for (let i = 0; i < n; i++) {
    const nn = w.map(x => x * sg);
    for (const pt of sg > 0 ? [q, P(q, ring[i]), P(q, ring[i + 1])] : [q, P(q, ring[i + 1]), P(q, ring[i])]) { A.p.push(...pt); A.n.push(...nn); A.c.push(...k); pushVL(A, lay); }
  }
}
// Bent pipe along a polyline: corners rounded with radius rad (arc segments), rings carried along by parallel transport,
// so a handrail is one continuous tube with smooth bends. Ends capped with a domed cap. Vertex-lit.
function roundPath(pts, rad, seg = 6) {
  const out = [pts[0]];
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const d0 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], d1 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const l0 = Math.hypot(...d0), l1 = Math.hypot(...d1); if (l0 < 1e-6 || l1 < 1e-6) continue;
    const u0 = d0.map(v => v / l0), u1 = d1.map(v => v / l1), cosA = u0[0] * u1[0] + u0[1] * u1[1] + u0[2] * u1[2];
    if (cosA > 0.9995) { out.push(b); continue; }
    const half = Math.acos(Math.max(-1, Math.min(1, cosA))) / 2, t = Math.min(rad * Math.tan(half), l0 * 0.49, l1 * 0.49);
    const p0 = b.map((v, k) => v - u0[k] * t), p2 = b.map((v, k) => v + u1[k] * t);
    for (let j = 0; j <= seg; j++) { const s = j / seg, q0 = p0.map((v, k) => v + (b[k] - v) * s), q1 = b.map((v, k) => v + (p2[k] - v) * s); out.push(q0.map((v, k) => v + (q1[k] - v) * s)); }
  }
  out.push(pts[pts.length - 1]); return out;
}
function pipe(A, pts, r, n, col, caps = true) {
  const k = rgb(col), lay = LAYER >= 0 ? LAYER : layerOf(col), m = pts.length;
  const T = pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return d.map(v => v / l); });
  const t0 = T[0]; let u = cross(t0, Math.abs(t0[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]); { const l = Math.hypot(...u); u = u.map(v => v / l); }
  const rings = [];
  for (let i = 0; i < m; i++) {
    if (i) { const t = T[i], dp = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; u = u.map((v, kk) => v - t[kk] * dp); const l = Math.hypot(...u) || 1; u = u.map(v => v / l); }
    const v = cross(T[i], u), ring = [];
    for (let j = 0; j <= n; j++) { const a = j / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); ring.push([u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]); }
    rings.push(ring);
  }
  const P = (q, nn) => [q[0] + nn[0] * r, q[1] + nn[1] * r, q[2] + nn[2] * r];
  const emit = (q, nn) => { A.p.push(...P(q, nn)); A.n.push(...nn); A.c.push(...k); pushVL(A, lay); };
  for (let i = 0; i + 1 < m; i++) for (let j = 0; j < n; j++) {
    const a = [pts[i], rings[i][j]], b = [pts[i + 1], rings[i + 1][j]], c = [pts[i + 1], rings[i + 1][j + 1]], d = [pts[i], rings[i][j + 1]];
    const f0 = P(...a), f1 = P(...b), f2 = P(...c), cr = cross([f1[0] - f0[0], f1[1] - f0[1], f1[2] - f0[2]], [f2[0] - f0[0], f2[1] - f0[1], f2[2] - f0[2]]);
    const nn = rings[i][j], out = cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2] > 0;
    for (const q of out ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) emit(q[0], q[1]);
  }
  if (caps) for (const [i, sg] of [[0, -1], [m - 1, 1]]) {           // domed end cap: two rings toward the axis
    const q = pts[i], t = T[i].map(v => v * sg), ring = rings[i], mid = q.map((v, kk) => v + t[kk] * r * 0.55), tip = q.map((v, kk) => v + t[kk] * r * 0.85);
    for (let j = 0; j < n; j++) {
      const a0 = P(q, ring[j]), a1 = P(q, ring[j + 1]);
      const b0 = ring[j].map((v, kk) => mid[kk] + v * r * 0.72), b1 = ring[j + 1].map((v, kk) => mid[kk] + v * r * 0.72);
      const nA0 = ring[j], nA1 = ring[j + 1], nB0 = ring[j].map((v, kk) => v * 0.6 + t[kk] * 0.8), nB1 = ring[j + 1].map((v, kk) => v * 0.6 + t[kk] * 0.8);
      const tri = (p1, n1, p2, n2, p3, n3) => {
        const cr = cross([p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]], [p3[0] - p1[0], p3[1] - p1[1], p3[2] - p1[2]]);
        const flip = cr[0] * t[0] + cr[1] * t[1] + cr[2] * t[2] < 0;
        for (const [pp, nn] of flip ? [[p1, n1], [p3, n3], [p2, n2]] : [[p1, n1], [p2, n2], [p3, n3]]) { A.p.push(...pp); A.n.push(...nn); A.c.push(...k); pushVL(A, lay); }
      };
      tri(a0, nA0, a1, nA1, b1, nB1); tri(a0, nA0, b1, nB1, b0, nB0); tri(b0, nB0, b1, nB1, tip, t);
    }
  }
}
// Wall bracket for a handrail: round wall rose, cranked arm, saddle under the rail. w = wall point, o = unit out of the wall.
function railBracket(A, w, o, rail, col) {
  const rose = [w[0] + o[0] * 0.008, w[1], w[2] + o[2] * 0.008];
  tube(A, w, rose, 0.032, 10, col, true);
  const elbow = [w[0] + o[0] * 0.035, rail[1] - 0.055, w[2] + o[2] * 0.035], under = [rail[0], rail[1] - 0.034, rail[2]];
  pipe(A, roundPath([[w[0] + o[0] * 0.008, rail[1] - 0.055, w[2] + o[2] * 0.008], elbow, [under[0], rail[1] - 0.055, under[2]], under], 0.012, 3), 0.007, 6, col, false);
  tube(A, [under[0], under[1] - 0.004, under[2]], [under[0], under[1] + 0.012, under[2]], 0.014, 8, col, true);   // saddle
}
// Surface of revolution about a vertical axis: prof = [[r, y], ...] bottom to top, smooth normals.
function lathe(A, cx, cz, prof, n, col, shade) {
  const k = rgb(col), lay = LAYER >= 0 ? LAYER : layerOf(col);
  for (let j = 0; j + 1 < prof.length; j++) {
    const [r0, y0] = prof[j], [r1, y1] = prof[j + 1], dr = (r1 - r0) / ((y1 - y0) || 1e-6);
    const ny = -dr, nl = Math.hypot(1, ny);
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI;
      const V = (r, y, a) => [cx + r * Math.cos(a), y, cz + r * Math.sin(a)], N = a => [Math.cos(a) / nl, ny / nl, Math.sin(a) / nl];
      const am = (a0 + a1) / 2, nm = N(am), q0 = V(r0, y0, a0), q1 = V(r1, y1, a1), q2 = V(r1, y1, a0);
      const cr = cross([q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]], [q2[0] - q0[0], q2[1] - q0[1], q2[2] - q0[2]]);
      const T = cr[0] * nm[0] + cr[1] * nm[1] + cr[2] * nm[2] > 0 ? [[r0, y0, a0], [r1, y1, a1], [r1, y1, a0], [r0, y0, a0], [r0, y0, a1], [r1, y1, a1]] : [[r0, y0, a0], [r1, y1, a0], [r1, y1, a1], [r0, y0, a0], [r1, y1, a1], [r0, y0, a1]];
      for (const [r, y, a] of T) {
        const s = shade && !SHADE_OFF.on ? shade(y) : 1; A.p.push(...V(r, y, a)); A.n.push(...N(a)); A.c.push(k[0] * s, k[1] * s, k[2] * s); pushVL(A, lay);
      }
    }
  }
}
// Wall face on a plan line. o 'v': plane x=c, t along z. o 'h': plane z=c, t along x. ns = normal sign along the line normal.
function wallFace(A, o, c, t0, t1, y0, y1, ns, col, floorY) {
  const P = o === 'v' ? (t, y) => [c, y, t] : (t, y) => [t, y, c];
  const n = o === 'v' ? [ns, 0, 0] : [0, 0, ns];
  const fy = floorY ?? y0;                            // fake contact darkening toward the floor
  const sh = v => 0.66 + 0.34 * Math.min(1, Math.max(0, (v[1] - fy) / 1.6));
  quad(A, P(t0, y0), P(t1, y0), P(t1, y1), P(t0, y1), n, col, sh);
}
// Rect minus rect (axis aligned, in some 2D space) -> up to 4 rects. r = [a0,b0,a1,b1]
function subRect(r, h) {
  const [a0, b0, a1, b1] = r, [h0, k0, h1, k1] = h;
  if (h0 >= a1 - E || h1 <= a0 + E || k0 >= b1 - E || k1 <= b0 + E) return [r];
  const out = [];
  if (h0 > a0 + E) out.push([a0, b0, h0, b1]);
  if (h1 < a1 - E) out.push([h1, b0, a1, b1]);
  const m0 = Math.max(a0, h0), m1 = Math.min(a1, h1);
  if (k0 > b0 + E) out.push([m0, b0, m1, k0]);
  if (k1 < b1 - E) out.push([m0, k1, m1, b1]);
  return out;
}
const subAll = (rs, holes) => holes.reduce((acc, h) => acc.flatMap(r => subRect(r, h)), rs);

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function basisQuat(X, Y, Z) {                           // rotation matrix with columns X, Y, Z -> quaternion [x, y, z, w]
  const m00 = X[0], m10 = X[1], m20 = X[2], m01 = Y[0], m11 = Y[1], m21 = Y[2], m02 = Z[0], m12 = Z[1], m22 = Z[2], t = m00 + m11 + m22;
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}

// ---------------------------------------------------------------- stairs (same plan position on every level)
// Local frame: u from the door wall into the room, v along the room's long side (plan y). Door at v = m.
export function stairFrame(s) {
  // Switchback in the stair room: landing A (door) at the end of the long axis nearest the door, flight 1 up the
  // first half of the width to the half landing at the far end, flight 2 back up the other half to the next level.
  const d = doorsOf(s)[0], alongY = s.h >= s.w, L = alongY ? s.h : s.w, Wd = alongY ? s.w : s.h;
  const dt = alongY ? d.y - s.y : d.x - s.x, flip = dt > L / 2;
  const P = (u, v) => { const a = flip ? L - u : u; return alongY ? [s.x + v, s.y + a] : [s.x + a, s.y + v]; };
  const uDir = alongY ? [0, flip ? -1 : 1] : [flip ? -1 : 1, 0], vDir = alongY ? [1, 0] : [0, 1];
  const la = 0.95, lb = Math.max(0.75, Math.min(1.0, L - la - (DIM.f1N - 1) * DIM.tread));   // tread shrinks in short stair rooms
  const rect = (u0, v0, u1, v1) => { const a = P(u0, v0), b = P(u1, v1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
  return { s, alongY, L, Wd, P, uDir, vDir, la, lb, u1: L - lb, vm: Wd / 2, rect };
}

// ---------------------------------------------------------------- one level
function buildLevel(L) {
  const F = FLOORS[L], key = F.key, y0 = LEVEL_Y[key], O = F.out || { corr: [], rooms: [] };
  const top = L === 0, bottom = L === FLOORS.length - 1;
  const rep = key === 'l100';                            // Phase 2 replica detail (100 Level only: the other floors are not built yet)
  const segs = [];                                      // wall segments, for column flare clearance
  const props = []; let settleCheck = null;                                     // baked models placed by the runtime: { k, p: [x, y, z] wall foot, n: [nx, nz] out of the wall, ci }
  const lights = [];                                    // light sources for the bake: t tube | bulb | emerg, e = emergency (blackout set)
  SHADE_OFF.on = rep;
  const rooms = [...F.rooms, ...O.rooms, ...CORE.stairs, CORE.lift];   // same order as buildCells
  const nStair0 = F.rooms.length + O.rooms.length, liftI = nStair0 + CORE.stairs.length;
  const corr = [...F.corr, ...O.corr].map(c => ({ x: c[0], y: c[1], w: c[2], h: c[3] }));
  const S = buildCells(F);
  const isStair = i => i >= nStair0 && i < liftI, isLift = i => i === liftI;
  const roomAt = (x, y) => rooms.findIndex(r => x > r.x + E && x < r.x + r.w - E && y > r.y + E && y < r.y + r.h - E);
  const inCorr = (x, y) => corr.some(c => x >= c.x - E && x <= c.x + c.w + E && y >= c.y - E && y <= c.y + c.h + E);
  const spaceAt = (x, y) => { const r = roomAt(x, y); return r >= 0 ? r : inCorr(x, y) ? 'C' : -1; };
  const outY = (x, y) => (x < -E || x > W + E || y < -E || y > H + E ? (O.dy || 0) : 0);   // outside the box (vault tunnel side)
  const floorOf = (sp, x, y) => y0 + outY(x, y);
  const heightOf = sp => sp === 'C' ? DIM.corrH : (isStair(sp) || isLift(sp)) ? (top ? DIM.roomH : DIM.ftf) : DIM.roomH;
  const cellAt = (x, y) => S.cellAt(x, y);

  const cells = S.cells.map((c, i) => ({ n: c.n, area: c.area, corr: !!c.corr, t: c.r ? c.r.t : 'corr', A: Acc(), W: Acc(), bb: [1e9, 1e9, -1e9, -1e9] }));
  const accOf = i => cells[i] && cells[i].A;
  const grow = (i, x, z) => { const b = cells[i] && cells[i].bb; if (!b) return; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); };
  const colliders = [], openings = [], portals = [], doors = [], openSegs = [];
  const addCol = (c, cs) => colliders.push({ ...c, cells: [...new Set(cs.filter(i => i >= 0))] });
  const cuboid = (x0, y0_, z0, x1, y1, z1, cs, mat = 'concrete') => addCol({ t: 'box', c: [(x0 + x1) / 2, (y0_ + y1) / 2, (z0 + z1) / 2], h: [Math.abs(x1 - x0) / 2, Math.abs(y1 - y0_) / 2, Math.abs(z1 - z0) / 2], mat }, cs);

  // Side-cell lookup with fallbacks (fire-door strips have no cell).
  function sideCell(o, c, a, b, sgn) {
    const off = 0.3 * sgn;
    for (const f of [0.5, 0.25, 0.75, 0.1, 0.9]) {
      const t = a + (b - a) * f, k = o === 'v' ? cellAt(c + off, t) : cellAt(t, c + off);
      if (k >= 0) return k;
    }
    return -1;
  }

  // ---- openings on wall lines: room doors, lift door, blast doors that sit on a wall line
  rooms.forEach((r, ri) => doorsOf(r).forEach(d => {
    const o = (d.s === 'n' || d.s === 's') ? 'h' : 'v', c = o === 'v' ? d.x : d.y, t = o === 'v' ? d.y : d.x;
    const tt = d.rot * Math.PI / 180, inX = -Math.sin(tt), inY = Math.cos(tt);
    const other = cellAt(d.x - inX * 0.6, d.y - inY * 0.6);
    const kind = isLift(ri) ? 'lift' : isStair(ri) ? 'stair' : 'room';
    const fy = floorOf(ri, d.x - inX * 0.6, d.y - inY * 0.6);
    openings.push({ o, c, a: t - d.d / 2, b: t + d.d / 2, y0: fy, y1: fy + DIM.doorH, kind, room: ri, other, dbl: d.dbl, lock: d.lock, inN: [inX, inY], w: d.d });
  }));
  const edgeCoords = { v: new Set(), h: new Set() };
  for (const r of [...rooms, ...corr]) { edgeCoords.v.add(+r.x.toFixed(4)); edgeCoords.v.add(+(r.x + r.w).toFixed(4)); edgeCoords.h.add(+r.y.toFixed(4)); edgeCoords.h.add(+(r.y + r.h).toFixed(4)); }
  const freeParts = [];                                // fire doors + blast doors standing across a corridor
  for (const [x, y, o0, d] of F.blast) {
    const o = o0 === 'v' ? 'v' : 'h', c = o === 'v' ? x : y, t = o === 'v' ? y : x;
    const sA = o === 'v' ? spaceAt(x - 0.01, y) : spaceAt(x, y - 0.01), sB = o === 'v' ? spaceAt(x + 0.01, y) : spaceAt(x, y + 0.01);
    if (edgeCoords[o].has(+c.toFixed(4)) && sA !== sB) {
      const cA = o === 'v' ? cellAt(x - 0.75, y) : cellAt(x, y - 0.75), cB = o === 'v' ? cellAt(x + G + 0.75, y) : cellAt(x, y + G + 0.75);
      const fy = Math.max(o === 'v' ? floorOf(sA, x - 0.6, y) : floorOf(sA, x, y - 0.6), o === 'v' ? floorOf(sB, x + 0.6, y) : floorOf(sB, x, y + 0.6));
      openings.push({ o, c, a: t - d / 2, b: t + d / 2, y0: fy, y1: fy + DIM.doorH + 0.2, kind: 'blast', A: cA, B: cB, w: d, outside: cA < 0 || cB < 0 });
    } else freeParts.push({ o, c: c, t, d, kind: 'blast', A: o === 'v' ? cellAt(x - 0.75, y) : cellAt(x, y - 0.75), B: o === 'v' ? cellAt(x + G + 0.75, y) : cellAt(x, y + G + 0.75) });
  }
  for (const [x, y, o0, d] of S.cuts) {                // fire doors: grid strip [p, p+G], door plane in its middle
    const o = o0 === 'v' ? 'v' : 'h';
    freeParts.push({ o, c: (o === 'v' ? x : y) + G / 2, t: o === 'v' ? y : x, d, kind: 'fire',
      A: o === 'v' ? cellAt(x - 0.75, y) : cellAt(x, y - 0.75), B: o === 'v' ? cellAt(x + G + 0.75, y) : cellAt(x, y + G + 0.75) });
  }

  // ---- walls: every plan line where the space on each side differs
  const lineSets = { v: new Map(), h: new Map() };
  const allRects = [...rooms, ...corr];
  for (const r of allRects) for (const [o, c] of [['v', r.x], ['v', r.x + r.w], ['h', r.y], ['h', r.y + r.h]]) lineSets[o].set(+c.toFixed(4), c);
  const yTop = top ? DIM.roomH : DIM.ftf;
  let wallSegs = 0;
  for (const o of ['v', 'h']) for (const c of lineSets[o].values()) {
    const bp = new Set();
    for (const r of allRects) {
      const [p0, p1, q0, q1] = o === 'v' ? [r.x, r.x + r.w, r.y, r.y + r.h] : [r.y, r.y + r.h, r.x, r.x + r.w];
      if (Math.abs(p0 - c) < E || Math.abs(p1 - c) < E || (p0 < c - E && p1 > c + E)) { bp.add(q0); bp.add(q1); }
    }
    for (const [x, y, oo] of S.cuts) if ((oo === 'h') === (o === 'v')) { const p = o === 'v' ? y : x; bp.add(p); bp.add(p + G); }
    const pts = [...bp].sort((a, b) => a - b);
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1]; if (b - a < 1e-4) continue;
      const mid = (a + b) / 2;
      const sL = o === 'v' ? spaceAt(c - 1e-3, mid) : spaceAt(mid, c - 1e-3), sR = o === 'v' ? spaceAt(c + 1e-3, mid) : spaceAt(mid, c + 1e-3);
      if (sL === sR) continue;
      if (typeof sL === 'number' && typeof sR === 'number' && sL >= 0 && sR >= 0 && rooms[sL].g && rooms[sL].g === rooms[sR].g) { openSegs.push({ o, c, a, b, sL, sR }); continue; }
      wallSegs++; segs.push({ o, c, a, b });
      const ops = openings.filter(p => p.o === o && Math.abs(p.c - c) < 1e-3 && p.b > a + E && p.a < b - E);
      const cL = sL === -1 ? -1 : sideCell(o, c, a, b, -1), cR = sR === -1 ? -1 : sideCell(o, c, a, b, 1);
      // collider (outer walls thick, outward)
      const outward = sL === -1 ? -1 : sR === -1 ? 1 : 0;
      const t0 = outward ? (outward < 0 ? -DIM.outerT : -DIM.wallT / 2) : -DIM.wallT / 2, t1 = outward ? (outward < 0 ? DIM.wallT / 2 : DIM.outerT) : DIM.wallT / 2;
      const sides = [[sL, c - 0.5], [sR, c + 0.5]].filter(q => q[0] !== -1).map(([sp, q]) => ({ f: o === 'v' ? floorOf(sp, q, mid) : floorOf(sp, mid, q), H: heightOf(sp) }));
      const yb = Math.min(...sides.map(q => q.f)), ytop = Math.max(y0 + yTop, ...sides.map(q => q.f + q.H));
      for (const [ta, ya, tb, yb2] of subAll([[a, yb, b, ytop]], ops.map(p => [p.a, p.y0, p.b, p.y1]))) {
        if (o === 'v') cuboid(c + t0, ya, ta, c + t1, yb2, tb, [cL, cR]); else cuboid(ta, ya, c + t0, tb, yb2, c + t1, [cL, cR]);
      }
      // faces, one per side
      for (const [sp, cell, sg] of [[sL, cL, -1], [sR, cR, 1]]) {
        if (sp === -1 || cell < 0) continue;
        // a face ends on the plan line; at a convex corner (the wall stops and this side's space wraps round it) that
        // leaves a wallT/2 x wallT/2 column with no face, seen through as a bright line: the face runs on to close it
        const T2 = DIM.wallT / 2, at = (t, q) => o === 'v' ? spaceAt(q, t) : spaceAt(t, q);
        const convex = (t, dir) => { const q = t + dir * 0.02; if (at(q, c + sg * (T2 + 0.02)) !== sp) return false;
          return at(q, c - 1e-3) === at(q, c + 1e-3); };   // no wall carries on along this line
        const eA = convex(a, -1), eB = convex(b, 1); const rr = [a - (eA ? T2 : 0), b + (eB ? T2 : 0)];
        const fy = o === 'v' ? floorOf(sp, c + sg * 0.3, mid) : floorOf(sp, mid, c + sg * 0.3), H = heightOf(sp);
        const col = isLift(sp) ? C_LIFT : sp === 'C' ? (rep ? C_RAW_WALL : C_CORR_WALL) : C_WALL;
        if (sg < 0) for (const [t, dir, e] of [[a, -1, eA], [b, 1, eB]]) {   // a free wall end (both sides wrap round it): close its end
          if (!e) continue; const sg2 = 1, q2 = t + dir * 0.02; if (at(q2, c + sg2 * (T2 + 0.02)) !== sR || sR === -1 || cR < 0) continue;
          const te = t + dir * T2, B = cells[cell].A;
          o === 'v' ? quad(B, [c - T2, fy, te], [c + T2, fy, te], [c + T2, fy + H, te], [c - T2, fy + H, te], [0, 0, dir], col) : quad(B, [te, fy, c + T2], [te, fy, c - T2], [te, fy + H, c - T2], [te, fy + H, c + T2], [dir, 0, 0], col);
        }
        const cf = c + sg * DIM.wallT / 2;
        for (const [ta, ya, tb, yb2] of subAll([[rr[0], fy, rr[1], fy + H]], ops.map(p => [p.a, p.y0, p.b, p.y1]))) {
          wallFace(cells[cell].A, o, cf, ta, tb, ya, yb2, sg, col, fy);
          if (rep && !isLift(sp) && ya < fy + 1e-3) {      // black vinyl cove base, 10 cm, 1 cm proud
            const cb = cf + sg * 0.012, B = cells[cell].A;
            wallFace(B, o, cb, ta, tb, fy, fy + 0.1, sg, C_BASE);
            o === 'v' ? quad(B, [cf, fy + 0.1, ta], [cb, fy + 0.1, ta], [cb, fy + 0.1, tb], [cf, fy + 0.1, tb], [0, 1, 0], C_BASE) : quad(B, [ta, fy + 0.1, cf], [ta, fy + 0.1, cb], [tb, fy + 0.1, cb], [tb, fy + 0.1, cf], [0, 1, 0], C_BASE);
          }
          grow(cell, o === 'v' ? cf : ta, o === 'v' ? ta : cf); grow(cell, o === 'v' ? cf : tb, o === 'v' ? tb : cf);
        }
      }
      for (const p of ops) { p.hit = true; p.cL = p.cL ?? cL; p.cR = p.cR ?? cR; p.tL = outward < 0 ? DIM.outerT : DIM.wallT / 2; p.tR = outward > 0 ? DIM.outerT : DIM.wallT / 2; }
    }
  }

  // ---- door frames (jambs, head, casing) in both adjacent cells; portals and leaves
  const frameInto = (cs, fn) => { for (const k of [...new Set(cs)]) if (k >= 0) fn(cells[k].A, k); };
  function frame(o, c, a, b, ya, yb, tA, tB, cs, col = C_FRAME) {
    frameInto(cs, A => {
      const P = o === 'v' ? (t, y, n) => [c + n, y, t] : (t, y, n) => [t, y, c + n];
      const nA = o === 'v' ? [0, 0, 1] : [1, 0, 0], nB = o === 'v' ? [0, 0, -1] : [-1, 0, 0];
      quad(A, P(a, ya, -tA), P(a, ya, tB), P(a, yb, tB), P(a, yb, -tA), nA, col);       // jamb at a faces +t
      quad(A, P(b, ya, -tA), P(b, ya, tB), P(b, yb, tB), P(b, yb, -tA), nB, col);       // jamb at b faces -t
      quad(A, P(a, yb, -tA), P(b, yb, -tA), P(b, yb, tB), P(a, yb, tB), [0, -1, 0], col); // head soffit
      // floor across the opening's whole depth, drawn by both sides: with the far cell not drawn (door shut) nothing shows
      // through under the leaf or along the wall line (was a slit to the void)
      if (rep) quad(A, P(a, ya + 0.002, -tA), P(b, ya + 0.002, -tA), P(b, ya + 0.002, tB), P(a, ya + 0.002, tB), [0, 1, 0], key === 'b' ? C_FL_BASE : C_FL_CONC);
      // casing trims on both faces (5 cm proud)
      for (const [n0, sg] of [[-tA, -1], [tB, 1]]) {
        const n1 = n0 + sg * 0.02, w = 0.07;
        const bx = (t0, t1, y0_, y1_) => {
          const p = (t, y, n) => P(t, y, n), nn = o === 'v' ? [sg, 0, 0] : [0, 0, sg], nt = o === 'v' ? [0, 0, 1] : [1, 0, 0];
          quad(A, p(t0, y0_, n1), p(t1, y0_, n1), p(t1, y1_, n1), p(t0, y1_, n1), nn, col);          // face
          quad(A, p(t0, y0_, n0), p(t0, y0_, n1), p(t0, y1_, n1), p(t0, y1_, n0), nt.map(x => -x), col);   // edges (casing depth)
          quad(A, p(t1, y0_, n0), p(t1, y0_, n1), p(t1, y1_, n1), p(t1, y1_, n0), nt, col);
          quad(A, p(t0, y1_, n0), p(t1, y1_, n0), p(t1, y1_, n1), p(t0, y1_, n1), [0, 1, 0], col);
        };
        bx(a - w, a, ya, yb + w); bx(b, b + w, ya, yb + w); bx(a - w, b + w, yb, yb + w);
      }
    });
  }
  function addPortal(pt) { portals.push(pt); return portals.length - 1; }
  function addLeaves(spec) {                           // spec: o,c,a,b,y0,h,thick,dbl,inN,kind,lock,portal
    const dirT = spec.o === 'v' ? [0, 1] : [1, 0];     // along the line in plan (x,y)
    const hin = (t) => spec.o === 'v' ? [spec.c, t] : [t, spec.c];
    const n = spec.inN;                                 // swing side (unit plan vector)
    const ls = spec.dbl
      ? [{ h: hin(spec.a), e: dirT, w: (spec.b - spec.a) / 2 }, { h: hin(spec.b), e: [-dirT[0], -dirT[1]], w: (spec.b - spec.a) / 2 }]
      : [{ h: hin(spec.a), e: dirT, w: spec.b - spec.a }];
    const d = { kind: spec.kind, lock: !!spec.lock, portal: spec.portal, y0: spec.y0, h: spec.h, thick: spec.thick, n, leaves: [] };
    for (const l of ls) d.leaves.push({ hinge: l.h, e: l.e, w: l.w - 0.01 });
    d.both = !!spec.swingBoth;
    doors.push(d); return d;
  }

  for (const p of openings) {
    if (!p.hit) continue;
    const cs = [p.cL, p.cR];
    frame(p.o, p.c, p.a, p.b, p.y0, p.y1, p.tL ?? DIM.wallT / 2, p.tR ?? DIM.wallT / 2, cs);
    const quadP = p.o === 'v' ? [[p.c, p.y0, p.a], [p.c, p.y0, p.b], [p.c, p.y1, p.b], [p.c, p.y1, p.a]] : [[p.a, p.y0, p.c], [p.b, p.y0, p.c], [p.b, p.y1, p.c], [p.a, p.y1, p.c]];
    if (p.kind === 'blast') {
      const pi = addPortal({ a: p.A, b: p.B, q: quadP, kind: 'blast', y: p.y0 });
      addLeaves({ o: p.o, c: p.c, a: p.a + 0.02, b: p.b - 0.02, y0: p.y0, h: p.y1 - p.y0 - 0.02, thick: 0.35, dbl: true, inN: p.o === 'v' ? [-1, 0] : [0, 1], kind: 'blast', lock: p.outside, portal: pi });
      continue;
    }
    const pi = addPortal({ a: p.room, b: p.other, q: quadP, kind: p.kind, y: p.y0 });
    if (p.kind === 'lift') {                            // pried half open, sealed: static half doors, bar across
      const A2 = [p.cL, p.cR];
      frameInto(A2, A => {
        const g = 0.25, mid = (p.a + p.b) / 2;
        for (const [t0, t1] of [[p.a, mid - g], [mid + g, p.b]]) p.o === 'v' ? box(A, p.c - 0.03, p.y0, t0, p.c + 0.03, p.y1, t1, 0x6b6e70) : box(A, t0, p.y0, p.c - 0.03, t1, p.y1, p.c + 0.03, 0x6b6e70);
      });
      p.o === 'v' ? cuboid(p.c - 0.1, p.y0, p.a, p.c + 0.1, p.y1, p.b, A2) : cuboid(p.a, p.y0, p.c - 0.1, p.b, p.y1, p.c + 0.1, A2);
      portals[pi].always = true;
      continue;
    }
    addLeaves({ o: p.o, c: p.c, a: p.a + 0.02, b: p.b - 0.02, y0: p.y0, h: DIM.doorH - 0.03, thick: 0.045, dbl: p.dbl, inN: p.inN, kind: p.kind === 'stair' ? 'stair' : 'room', lock: p.lock, portal: pi });
  }

  // ---- free-standing partitions across corridors: fire doors and corridor blast doors
  for (const f of freeParts) {
    const t0 = f.t - f.d / 2, t1 = f.t + f.d / 2, fy = y0 + (f.o === 'v' ? outY(f.c, f.t) : outY(f.t, f.c)), H = DIM.corrH;
    const ow = f.kind === 'blast' ? f.d - 0.04 : Math.min(DIM.fireW, f.d - 0.4);
    const oa = f.t - ow / 2, ob = f.t + ow / 2, oy1 = fy + DIM.doorH + (f.kind === 'blast' ? 0.2 : 0);
    const hT = f.kind === 'blast' ? 0.45 : DIM.wallT / 2;
    for (const [cell, sg] of [[f.A, -1], [f.B, 1]]) {
      if (cell < 0) continue;
      for (const [ta, ya, tb, yb] of subRect([t0, fy, t1, fy + H], [oa, fy, ob, oy1])) wallFace(cells[cell].A, f.o, f.c + sg * hT, ta, tb, ya, yb, sg, C_CORR_WALL, fy);
    }
    for (const [ta, ya, tb, yb] of subRect([t0, fy, t1, y0 + yTop], [oa, fy, ob, oy1]))
      f.o === 'v' ? cuboid(f.c - hT, ya, ta, f.c + hT, yb, tb, [f.A, f.B]) : cuboid(ta, ya, f.c - hT, tb, yb, f.c + hT, [f.A, f.B]);
    frame(f.o, f.c, oa, ob, fy, oy1, hT, hT, [f.A, f.B]);
    const q = f.o === 'v' ? [[f.c, fy, oa], [f.c, fy, ob], [f.c, oy1, ob], [f.c, oy1, oa]] : [[oa, fy, f.c], [ob, fy, f.c], [ob, oy1, f.c], [oa, oy1, f.c]];
    const pi = addPortal({ a: f.A, b: f.B, q, kind: f.kind, y: fy });
    addLeaves({ o: f.o, c: f.c, a: oa + 0.02, b: ob - 0.02, y0: fy, h: oy1 - fy - 0.03, thick: f.kind === 'blast' ? 0.35 : 0.055, dbl: true,
      inN: f.o === 'v' ? [1, 0] : [0, 1], kind: f.kind, lock: false, portal: pi, swingBoth: true });
  }

  // open portals between rooms of one group (one open space)
  for (const g of openSegs) {
    const fy = y0, cy = y0 + DIM.roomH;
    const q = g.o === 'v' ? [[g.c, fy, g.a], [g.c, fy, g.b], [g.c, cy, g.b], [g.c, cy, g.a]] : [[g.a, fy, g.c], [g.b, fy, g.c], [g.b, cy, g.c], [g.a, cy, g.c]];
    addPortal({ a: g.sL, b: g.sR, q, kind: 'open', always: true, y: fy });
  }

  // ---- floors and ceilings
  const voidsHere = F.voids.map(v => [v[0], v[1], v[0] + v[2], v[1] + v[3]]);
  const below = FLOORS[L + 1], voidsAbove = (L > 0 ? FLOORS[L - 1].voids : []).map(v => [v[0], v[1], v[0] + v[2], v[1] + v[3]]);
  const shade1 = () => 1;
  function floorRect(cell, x0, z0, x1, z1, fy, col) {
    const A = cells[cell].A, qi = quad(A, [x0, fy, z0], [x1, fy, z0], [x1, fy, z1], [x0, fy, z1], [0, 1, 0], col, shade1);
    grow(cell, x0, z0); grow(cell, x1, z1);
    if (F.water.length) { const W = cells[cell].W, wy = y0 + DIM.waterH; if (fy < wy - 0.05) quad(W, [x0, wy, z0], [x1, wy, z0], [x1, wy, z1], [x0, wy, z1], [0, 1, 0], 0x3f6f8a, shade1, qi); }
  }
  const ceilRect = (cell, x0, z0, x1, z1, cy) => quad(cells[cell].A, [x0, cy, z0], [x1, cy, z0], [x1, cy, z1], [x0, cy, z1], [0, -1, 0], C_CEIL, shade1);
  const slabUnder = (x0, z0, x1, z1, fy, cs) => cuboid(x0, fy - 0.4, z0, x1, fy, z1, cs);

  rooms.forEach((r, ri) => {
    if (isStair(ri) || isLift(ri)) return;
    const fy = floorOf(ri, r.x + r.w / 2, r.y + r.h / 2), H = heightOf(ri), col = rep ? (key === 'b' ? C_FL_BASE : VINYL_T.has(r.t) ? C_FL_VINYL : C_FL_CONC) : COL[r.t] ?? COL.store;
    for (const [x0, z0, x1, z1] of subAll([[r.x, r.y, r.x + r.w, r.y + r.h]], voidsHere)) { floorRect(ri, x0, z0, x1, z1, fy, col); slabUnder(x0, z0, x1, z1, fy, [ri]); }
    for (const [x0, z0, x1, z1] of subAll([[r.x, r.y, r.x + r.w, r.y + r.h]], voidsAbove)) ceilRect(ri, x0, z0, x1, z1, fy + H);
  });
  // columns kept clear of doorways: none standing within 1.9 m in front of / behind an opening, or 0.7 m to either side of it
  const cols = COLS.filter(([gx, gy]) => !openings.some(p => { const t = p.o === 'v' ? gy : gx, c = p.o === 'v' ? gx : gy; return t > p.a - 0.7 && t < p.b + 0.7 && Math.abs(c - p.c) < 1.9; })
    && !freeParts.some(f => f.t !== undefined && f.c !== undefined && (() => { const t = f.o === 'v' ? gy : gx, c = f.o === 'v' ? gx : gy; return Math.abs(t - f.t) < 1.6 && Math.abs(c - f.c) < 1.9; })()));
  colsDropped += COLS.length - cols.length;
  // columns on the 6.5 m grid; none inside stairs / the elevator. Replica levels: 0.9 m chamfered square shaft
  // flaring to cones at floor and ceiling (10 ft, cut back where a wall is near).
  const wallDist = (x, y) => { let m = 1e9; for (const g of segs) { const [p, q] = g.o === 'v' ? [x, y] : [y, x], dn = Math.abs(p - g.c), dt = Math.max(0, g.a - q, q - g.b); m = Math.min(m, Math.hypot(dn, dt)); } return m; };
  for (const [gx, gy] of cols) {
    if (voidsHere.some(v => gx > v[0] && gx < v[2] && gy > v[1] && gy < v[3])) continue;   // the level below draws it full height
    if (rep) {
      const ri = roomAt(gx, gy); if (ri >= 0 && (isStair(ri) || isLift(ri))) continue;
      const ci = cellAt(gx, gy); if (ci < 0) continue;
      const fy = y0, tall = voidsAbove.some(v => gx > v[0] && gx < v[2] && gy > v[1] && gy < v[3]) || voidsHere.some(v => gx > v[0] && gx < v[2] && gy > v[1] && gy < v[3]);
      const cy = fy + (tall ? DIM.ftf + DIM.roomH : ri >= 0 ? heightOf(ri) : DIM.corrH), A = cells[ci].A;
      // one lofted shape: the chamfered square section (0.9 m, 90 mm chamfers) swells concave into a 1.2 m foot and a
      // drop capital under the slab (up to 2.5 m across, kept off walls). Same section all the way, so nothing intersects.
      const hw = 0.45, clr = wallDist(gx, gy), Rf = Math.max(hw, Math.min(0.6, clr - 0.04)), Rc = Math.max(hw, Math.min(1.25, clr - 0.06));
      const hf = Rf > hw + 0.02 ? 0.28 : 0, hc = Rc > hw + 0.05 ? Math.min(0.85, (Rc - hw) * 1.05 + 0.12) : 0;
      const sh = y => 0.68 + 0.32 * Math.min(1, (y - fy) / 1.5);
      const sec = s => { const c = 0.09 * s / hw; return [[s, s - c], [s - c, s], [-s + c, s], [-s, s - c], [-s, -s + c], [-s + c, -s], [s - c, -s], [s, -s + c]]; };
      const prof = [];
      if (hf) for (let i = 0; i <= 4; i++) { const t = i / 4; prof.push([hw + (Rf - hw) * (1 - t) * (1 - t), fy + hf * t]); } else prof.push([hw, fy]);
      if (hc) for (let i = 0; i <= 6; i++) { const t = i / 6; prof.push([hw + (Rc - hw) * t * t, cy - hc + hc * t]); } else prof.push([hw, cy]);
      for (let j = 0; j + 1 < prof.length; j++) {
        const [s0, y0r] = prof[j], [s1, y1r] = prof[j + 1], P0 = sec(s0), P1 = sec(s1);
        for (let k = 0; k < 8; k++) {
          const a0 = P0[k], b0 = P0[(k + 1) % 8], a1 = P1[k], b1 = P1[(k + 1) % 8];
          const ex = b0[0] - a0[0], ez = b0[1] - a0[1], el = Math.hypot(ex, ez), ox = ez / el, oz = -ex / el;   // outward in plan
          const dr = ((a1[0] + b1[0]) - (a0[0] + b0[0])) / 2 * ox + ((a1[1] + b1[1]) - (a0[1] + b0[1])) / 2 * oz, dy = y1r - y0r, l = Math.hypot(dr, dy) || 1;
          quad(A, [gx + a0[0], y0r, gy + a0[1]], [gx + b0[0], y0r, gy + b0[1]], [gx + b1[0], y1r, gy + b1[1]], [gx + a1[0], y1r, gy + a1[1]], [ox * dy / l, -dr / l, oz * dy / l], C_COL, v => sh(v[1]));
        }
      }
      if (hf) addCol({ t: 'cyl', c: [gx, fy + hf * 0.35, gy], r: Rf - 0.06, hh: hf * 0.35, mat: 'concrete' }, [ci]);
      addCol({ t: 'cyl', c: [gx, (fy + cy) / 2, gy], r: 0.5, hh: (cy - fy) / 2, mat: 'concrete' }, [ci]);
      continue;
    }
    const ri = roomAt(gx, gy); if (ri >= 0 && (isStair(ri) || isLift(ri))) continue;
    const ci = cellAt(gx, gy); if (ci < 0) continue;
    const fy = y0, tall = voidsAbove.some(v => gx > v[0] && gx < v[2] && gy > v[1] && gy < v[3]) || voidsHere.some(v => gx > v[0] && gx < v[2] && gy > v[1] && gy < v[3]);
    const cy = fy + (tall ? DIM.ftf + DIM.roomH : ri >= 0 ? heightOf(ri) : DIM.corrH), rr = DIM.colR, A = cells[ci].A;
    for (let k = 0; k < 8; k++) {
      const a0 = (k + 0.5) * Math.PI / 4, a1 = a0 + Math.PI / 4, am = (a0 + a1) / 2;
      const p0 = [gx + rr * Math.cos(a0), gy + rr * Math.sin(a0)], p1 = [gx + rr * Math.cos(a1), gy + rr * Math.sin(a1)];
      quad(A, [p0[0], fy, p0[1]], [p1[0], fy, p1[1]], [p1[0], cy, p1[1]], [p0[0], cy, p0[1]], [Math.cos(am), 0, Math.sin(am)], C_COL, v => 0.7 + 0.3 * Math.min(1, (v[1] - fy) / 1.5));
    }
    addCol({ t: 'cyl', c: [gx, (fy + cy) / 2, gy], r: rr, hh: (cy - fy) / 2, mat: 'concrete' }, [ci]);
  }

  // corridor ceiling services (replica levels): duct along one wall, insulated pipes + sprinkler main + conduit along
  // the other, hangers every 2 m, caged bulkhead lamps every 5 m (light comes from them in Phase 3)
  // solid wall behind wall-mounted kit: no corridor junction behind it and no door opening within 0.6 m
  const wallBehind = (x, z, ox, oz) => {
    for (const k of [-0.6, 0, 0.6]) { const bx = x + ox * 0.25 + (oz ? k : 0), bz = z + oz * 0.25 + (ox ? k : 0); if (spaceAt(bx, bz) === 'C' || spaceAt(bx, bz) === -1 && outY(bx, bz) !== 0) return false; }
    for (const p of openings) { const c = p.o === 'v' ? x : z, t = p.o === 'v' ? z : x; if ((p.o === 'v') === !!ox && Math.abs(p.c - c) < 0.4 && t > p.a - 0.6 && t < p.b + 0.6) return false; }
    return true;
  };
  function services(ci, x0, z0, x1, z1, fy) {
    const lx = x1 - x0, lz = z1 - z0, alongX = lx >= lz, len = alongX ? lx : lz, wid = alongX ? lz : lx;
    if (wid > 4 || len < 0.6) return;
    const A = cells[ci].A, cyy = fy + DIM.corrH;
    const P = (t, w, y) => alongX ? [x0 + t, y, z0 + w] : [x0 + w, y, z0 + t];
    const lo = alongX ? z0 : x0, side = Math.round(lo / G) % 2 ? 1 : 0;   // which wall gets the duct (varies along the plan)
    const wD = side ? wid - 0.38 : 0.38, wP = side ? 0.3 : wid - 0.3;
    // duct 0.5 x 0.28
    // the corridor's grid rect reaches over the wall band at its ends: runs stop 2 cm inside the end walls, never through them
    let ta = 0, tb = len; { const ok = t => { const q = P(t, wid / 2, 0); return spaceAt(q[0], q[2]) === 'C'; };
      if (!ok(0.01)) { while (ta < len && !ok(ta)) ta += 0.01; ta = Math.max(0, ta - DIM.wallT / 2 + 0.02); }
      if (!ok(len - 0.01)) { while (tb > ta && !ok(tb)) tb -= 0.01; tb = Math.min(len, tb + DIM.wallT / 2 - 0.02); } }
    if (tb - ta < 0.3) return;
    { const a = P(ta, wD - 0.25, cyy - 0.3), b = P(tb, wD + 0.25, cyy - 0.02);
      box(A, Math.min(a[0], b[0]), cyy - 0.3, Math.min(a[2], b[2]), Math.max(a[0], b[0]), cyy - 0.02, Math.max(a[2], b[2]), C_DUCT, 't' + (alongX ? 'xX' : 'zZ')); }
    for (const [dw, r, y, col] of [[0, 0.075, cyy - 0.14, C_PIPE], [0.2 * (side ? 1 : -1), 0.055, cyy - 0.12, C_PIPE], [0.38 * (side ? 1 : -1), 0.04, cyy - 0.09, C_SPRINK]])
      tube(A, P(ta, wP + dw, y), P(tb, wP + dw, y), r, 8, col);
    for (const dw of [0.5, 0.56]) tube(A, P(ta, wP + dw * (side ? 1 : -1), cyy - 0.03), P(tb, wP + dw * (side ? 1 : -1), cyy - 0.03), 0.012, 5, C_COND);
    for (let t = ta + 0.4; t < tb - 0.2; t += 2) {             // hangers: rod + strap under the pipes
      tube(A, P(t, wP, cyy), P(t, wP, cyy - 0.23), 0.006, 4, C_HANG);
      const q0 = P(t, wP - 0.45, cyy - 0.22), q1 = P(t, wP + 0.45, cyy - 0.22);
      tube(A, q0, q1, 0.01, 4, C_HANG);
    }
    for (let t = 11; t < len - 1.5; t += 20) {             // fire point on the duct-side wall: extinguisher on a hook, pull station above
      const w = side ? wid - 0.06 : 0.06, dn = side ? -1 : 1, q = (tt, ww, y) => P(t + tt, w + dn * ww, y);
      { const at = P(t + 0.25, side ? wid : 0, 0), ow = side ? 1 : -1; if (!wallBehind(at[0], at[2], alongX ? 0 : ow, alongX ? ow : 0)) continue; }
      { const at = P(t, side ? wid - DIM.wallT / 2 - 0.004 : DIM.wallT / 2 + 0.004, fy); props.push({ k: 'ext', p: at, n: alongX ? [0, dn] : [dn, 0], ci }); }   // CQC's baked extinguisher
      { const at = P(t + 0.52, side ? wid - DIM.wallT / 2 - 0.004 : DIM.wallT / 2 + 0.004, fy + 1.32); props.push({ k: 'alarm', p: at, n: alongX ? [0, dn] : [dn, 0], ci, wall: true, ly: fy + 1.5 }); }   // pull station (Poly Haven)
    }
    for (let t = 15.5; t < len - 2; t += 30) {             // CCTV camera on the duct-side wall (below the services), a mousetrap at the far wall's foot
      const dn = side ? -1 : 1, ow = side ? 1 : -1, at = P(t, side ? wid - DIM.wallT / 2 - 0.004 : DIM.wallT / 2 + 0.004, fy + 1.85);
      if (wallBehind(at[0], at[2], alongX ? 0 : ow, alongX ? ow : 0)) props.push({ k: 'cctv', p: at, n: alongX ? [0, dn] : [dn, 0], ci, wall: true, ly: fy + 1.7 });
      const mt = P(t + 4, side ? 0.18 : wid - 0.18, fy); props.push({ k: 'mousetrap', p: mt, n: alongX ? [0.3, -dn] : [-dn, 0.3], ci, nocol: true, ly: fy + 0.3 });
    }
    for (let t = 7.5; t < len - 1; t += 15) {              // battery twin-head emergency unit high on the pipe-side wall
      const w = side ? 0.06 : wid - 0.06, c = P(t, w, cyy - 0.5), dn = side ? 1 : -1;
      { const at = P(t, side ? 0 : wid, 0), ow = side ? -1 : 1; if (!wallBehind(at[0], at[2], alongX ? 0 : ow, alongX ? ow : 0)) continue; }
      emergUnit(A, c, alongX ? [0, 0, dn] : [dn, 0, 0], alongX ? [1, 0, 0] : [0, 0, 1]);
    }
    for (let t = 2.5; t < len - 0.3; t += 5) {             // caged bulkhead lamp on the ceiling centre line
      const c = P(t, wid / 2, cyy), h = 0.06;
      lights.push({ t: 'bulb', p: [c[0], cyy - 0.13, c[2]], I: 2.6, e: false });
      box(A, c[0] - 0.08, cyy - 0.05, c[2] - 0.08, c[0] + 0.08, cyy, c[2] + 0.08, C_HANG, 't');
      tube(A, [c[0], cyy - 0.05, c[2]], [c[0], cyy - 0.17, c[2]], 0.055, 8, C_LAMP, true);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; tube(A, [c[0] + Math.cos(a) * 0.07, cyy - 0.05, c[2] + Math.sin(a) * 0.07], [c[0] + Math.cos(a) * 0.07, cyy - 0.19, c[2] + Math.sin(a) * 0.07], 0.005, 3, C_HANG); }
      void h;
    }
  }
  // battery emergency unit: steel box, two lamp heads aimed down and out; `out` = unit's outward normal, `ax` = along the wall
  function emergUnit(A, c, out, ax) {
    const o = (u, v, w) => [c[0] + out[0] * u + ax[0] * v, c[1] + w, c[2] + out[2] * u + ax[2] * v];
    const b0 = o(0, -0.16, -0.1), b1 = o(0.11, 0.16, 0.08);
    box(A, Math.min(b0[0], b1[0]), Math.min(b0[1], b1[1]), Math.min(b0[2], b1[2]), Math.max(b0[0], b1[0]), Math.max(b0[1], b1[1]), Math.max(b0[2], b1[2]), C_FRAME);
    for (const v of [-0.11, 0.11]) { tube(A, o(0.13, v, 0.12), o(0.2, v * 1.3, 0.06), 0.035, 8, C_EMERG, true); }
    lights.push({ t: 'emerg', p: o(0.25, 0, 0.05), d: [out[0] * 0.7, -0.7, out[2] * 0.7], I: 1.4, e: true });
  }
  // 1960s surface fluorescent fixture: white body, glowing diffuser underneath, light along its length
  // The fixture itself is the weathered fluorescent model (models/ph, 'fluo': 1.26 m batten, 9 cm deep, tubes glow off the mains)
  function fixture(A, x, z, cy, alongX) {
    const ci = cellAt(x, z);
    if (ci >= 0) props.push({ k: 'fluo', p: [x, cy - PH_DIMS.fluo.s[1], z], n: alongX ? [1, 0] : [0, 1], ci, nocol: true, ly: cy - 0.45 });
    lights.push({ t: 'tube', p: [x, cy - 0.11, z], ax: alongX ? [1, 0, 0] : [0, 0, 1], len: 1.15, I: 3.2, e: false });
  }
  // corridor floors/ceilings from the streaming grid (fire-door strips join the cell before them)
  const { grid, nx, ny } = S, R = S.R;
  const lab = new Int32Array(grid.length);
  for (let i = 0; i < grid.length; i++) lab[i] = grid[i];
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const i = iy * nx + ix; if (lab[i] !== -3) continue;
    for (const j of [i - 1, i - nx, i + 1, i + nx]) if (j >= 0 && j < lab.length && grid[j] >= 0) { lab[i] = grid[j]; break; }
  }
  const rectsOf = new Map();
  for (let iy = 0; iy < ny; iy++) { let ix = 0; while (ix < nx) { const v = lab[iy * nx + ix]; if (v < 0) { ix++; continue; } let e = ix; while (e + 1 < nx && lab[iy * nx + e + 1] === v) e++; if (!rectsOf.has(v)) rectsOf.set(v, []); rectsOf.get(v).push([ix, iy, e, iy]); ix = e + 1; } }
  for (const [v, rows] of rectsOf) {                 // merge equal row spans downward
    const merged = [], open = new Map();
    for (const r of rows) { const k = r[0] + ',' + r[2], m = open.get(k); if (m && m[3] === r[1] - 1) m[3] = r[1]; else { const n = [...r]; merged.push(n); open.set(k, n); } }
    const ci = R + v;
    for (const [ix0, iy0, ix1, iy1] of merged) {
      const x0 = ix0 * G, z0 = iy0 * G, x1 = (ix1 + 1) * G, z1 = (iy1 + 1) * G, fy = y0 + outY((x0 + x1) / 2, (z0 + z1) / 2);
      floorRect(ci, x0, z0, x1, z1, fy, rep ? (key === 'b' ? C_FL_BASE : C_FL_CONC) : COL.corr); ceilRect(ci, x0, z0, x1, z1, fy + DIM.corrH); slabUnder(x0, z0, x1, z1, fy, [ci]);
      if (rep) services(ci, x0, z0, x1, z1, fy);
    }
  }
  // void edges + rails (200 mezzanine open to the 100 machinery room)
  for (const v of voidsHere) {
    const ci = roomAt((v[0] + v[2]) / 2, (v[1] + v[3]) / 2);
    const edges = [['h', v[1], v[0], v[2], -1], ['h', v[3], v[0], v[2], 1], ['v', v[0], v[1], v[3], -1], ['v', v[2], v[1], v[3], 1]];
    for (const [o, c, a0, b0, sg] of edges) {
      wallFace(cells[ci].A, o, c, a0, b0, y0 - DIM.slab, y0, -sg, C_SLAB);           // slab edge facing into the hole
      const gap = key === 'l200' && o === 'v' && Math.abs(c - MSTAIR.x1) < 1e-3 ? [MSTAIR.z0, MSTAIR.z1] : null;   // stair arrives here
      for (const [a, b] of gap ? [[a0, gap[0]], [gap[1], b0]] : [[a0, b0]]) {
      for (let t = a; t <= b + 1e-6; t += 1.5) { const tt = Math.min(t, b); o === 'v' ? box(cells[ci].A, c - 0.03, y0, tt - 0.03, c + 0.03, y0 + DIM.railH, tt + 0.03, C_RAIL) : box(cells[ci].A, tt - 0.03, y0, c - 0.03, tt + 0.03, y0 + DIM.railH, c + 0.03, C_RAIL); }
      for (const ry of [DIM.railH - 0.05, 0.5]) o === 'v' ? box(cells[ci].A, c - 0.025, y0 + ry, a, c + 0.025, y0 + ry + 0.05, b, C_RAIL) : box(cells[ci].A, a, y0 + ry, c - 0.025, b, y0 + ry + 0.05, c + 0.025, C_RAIL);
      o === 'v' ? cuboid(c - 0.05, y0, a, c + 0.05, y0 + DIM.railH, b, [ci]) : cuboid(a, y0, c - 0.05, b, y0 + DIM.railH, c + 0.05, [ci]);
      }
    }
  }
  // machine room stair (100 -> 200 mezzanine): open steel treads, orange stringers and rails, one collider block per step
  if (key === 'l100') {
    const M = MSTAIR, N = 21, r = DIM.riser, tr = (M.x1 - M.x0) / (N - 1), ci = cellAt((M.x0 + M.x1) / 2, (M.z0 + M.z1) / 2);
    if (ci >= 0) {
      const A = cells[ci].A, C_OR = 0xc4521f, C_TR = 0x7b7f82;
      for (let i = 1; i < N; i++) {
        const xa = M.x0 + (i - 1) * tr, xb = xa + tr + 0.02, yt = y0 + i * r;
        box(A, xa, yt - 0.035, M.z0 + 0.06, xb, yt, M.z1 - 0.06, C_TR);
        cuboid(xa, Math.max(y0, yt - 0.4), M.z0, xa + tr, yt, M.z1, [ci]);
      }
      for (const [z, sg] of [[M.z0 + 0.03, -1], [M.z1 - 0.03, 1]]) {
        const p = (x, y, dz) => [x, y, z + dz], d = 0.03;   // stringer: sloped channel plate 0.25 deep
        const xa = M.x0 - 0.15, xb = M.x1, ya = y0, yb = y0 + DIM.ftf - 0.04, h = 0.26;
        for (const dz of [-d, d]) quad(A, p(xa, ya, dz), p(xb, yb - h, dz), p(xb, yb, dz), p(xa, ya + h, dz), [0, 0, Math.sign(dz)], C_OR);
        quad(A, p(xa, ya + h, -d), p(xb, yb, -d), p(xb, yb, d), p(xa, ya + h, d), [-(yb - ya), xb - xa, 0].map(v => v / Math.hypot(yb - ya, xb - xa)), C_OR);
        quad(A, p(xa, ya, -d), p(xb, yb - h, -d), p(xb, yb - h, d), p(xa, ya, d), [(yb - ya), -(xb - xa), 0].map(v => v / Math.hypot(yb - ya, xb - xa)), C_OR);
        // handrail, knee rail and posts: one welded frame per side. End posts stand on the floor / mezzanine, the top rail
        // bends over them; intermediate posts sit on the stringer; 42 mm top rail, 33 mm knee rail and posts.
        const zr = z + sg * 0.045, nose = x => y0 + r + (x - M.x0) / tr * r, hh = 0.95;
        const xs = M.x0 - 0.12, xe = M.x1 + 0.3, yTop = y0 + DIM.ftf, ys = nose(M.x0) + hh, ye = yTop + hh;
        pipe(A, roundPath([[xs, y0 + 0.01, zr], [xs, ys, zr], [M.x1, ye, zr], [xe, ye, zr], [xe, yTop + 0.01, zr]], 0.12, 7), 0.021, 10, C_OR);
        pipe(A, roundPath([[xs, nose(M.x0) + 0.45, zr], [M.x1, yTop + 0.45, zr], [xe, yTop + 0.45, zr]], 0.1, 6), 0.016, 8, C_OR, false);   // knee rail
        for (const x of [xs, xe]) { const yb = x === xs ? y0 : yTop; tube(A, [x, yb, zr], [x, yb + 0.01, zr], 0.055, 10, C_OR, true); }   // base plates
        for (let x = M.x0 + 1.2; x < M.x1 - 0.4; x += 1.25) { const yb = nose(x) - r - 0.12; tube(A, [x, yb, zr], [x, nose(x) + hh - 0.02, zr], 0.0165, 8, C_OR, true); }
      }
      addCol({ t: 'box', c: [M.x0 - 0.1, y0 + 0.02, (M.z0 + M.z1) / 2], h: [0.12, 0.02, (M.z1 - M.z0) / 2], mat: 'metal' }, [ci]);
    }
  }

  // ---- stairs (switchback; see stairFrame)
  CORE.stairs.forEach((s, k) => {
    const ri = nStair0 + k, f = stairFrame(s), A = cells[ri].A;
    const W3 = (u, v, yy) => { const p = f.P(u, v); return [p[0], yy, p[1]]; };
    const nW = (nu, nv, ny) => [f.uDir[0] * nu + f.vDir[0] * nv, ny, f.uDir[1] * nu + f.vDir[1] * nv];
    const Q = (a, b, c, d, n, col, sh) => quad(A, a, b, c, d, nW(...n), col, sh);
    const wTop = y0 + (top ? DIM.roomH : DIM.ftf), vm = f.vm, ch = DIM.coreHalf;
    const lr = f.rect(0, 0, f.la, f.Wd), sr = f.rect(f.la, 0, f.L, f.Wd);
    floorRect(ri, lr[0], lr[1], lr[2], lr[3], y0, rep ? C_FL_CONC : COL.stair); slabUnder(lr[0], lr[1], lr[2], lr[3], y0, [ri]);
    if (top) ceilRect(ri, s.x, s.y, s.x + s.w, s.y + s.h, y0 + DIM.roomH); else ceilRect(ri, lr[0], lr[1], lr[2], lr[3], y0 + DIM.roomH);
    if (bottom) { floorRect(ri, sr[0], sr[1], sr[2], sr[3], y0, rep ? C_FL_CONC : COL.stair); slabUnder(sr[0], sr[1], sr[2], sr[3], y0, [ri]); }
    if (!top) Q(W3(f.la, 0, y0 + DIM.roomH), W3(f.la, f.Wd, y0 + DIM.roomH), W3(f.la, f.Wd, y0 + DIM.ftf), W3(f.la, 0, y0 + DIM.ftf), [1, 0, 0], C_SLAB);   // slab edge facing the shaft
    { const cr = f.rect(f.la, vm - ch, f.u1, vm + ch); box(A, cr[0], y0, cr[1], cr[2], wTop, cr[3], C_WALL, 'tb'); cuboid(cr[0], y0, cr[1], cr[2], wTop, cr[3], [ri]); }   // centre wall
    if (top) {                                          // top level: rail along the drop to the flight below
      const rr = f.rect(f.la - 0.03, 0, f.la + 0.03, vm - ch);
      box(A, rr[0], y0 + DIM.railH - 0.05, rr[1], rr[2], y0 + DIM.railH, rr[3], C_RAIL);
      for (let v = 0.15; v < vm - ch; v += 0.5) { const pr = f.rect(f.la - 0.025, v - 0.025, f.la + 0.025, v + 0.025); box(A, pr[0], y0, pr[1], pr[2], y0 + DIM.railH, pr[3], C_RAIL); }
      cuboid(rr[0], y0, rr[1], rr[2], y0 + DIM.railH, rr[3], [ri]);
      return;
    }
    const flight = (uA, yA, uB, yB, N, vA, vB) => {
      const r = (yB - yA) / N, tr = Math.abs(uB - uA) / (N - 1), sgn = Math.sign(uB - uA);
      for (let s1 = 1; s1 <= N; s1++) {
        const uR = uA + sgn * (s1 - 1) * tr, yR0 = yA + (s1 - 1) * r, yR1 = yA + s1 * r;
        Q(W3(uR, vA, yR0), W3(uR, vB, yR0), W3(uR, vB, yR1), W3(uR, vA, yR1), [-sgn, 0, 0], C_STEP, null);                      // riser
        if (s1 < N) Q(W3(uR, vA, yR1), W3(uR + sgn * tr, vA, yR1), W3(uR + sgn * tr, vB, yR1), W3(uR, vB, yR1), [0, 0, 1], C_STEP, null);   // tread
      }
      const th = 0.2;
      Q(W3(uA, vA, yA - th), W3(uB, vA, yB - th), W3(uB, vB, yB - th), W3(uA, vB, yA - th), [0, 0, -1], C_SLAB, null);      // sloped soffit
      // colliders: one block per step, 0.4 m deep under its tread (the controller climbs them with autostep)
      for (let s1 = 1; s1 < N; s1++) {
        const uR = uA + sgn * (s1 - 1) * tr, br = f.rect(Math.min(uR, uR + sgn * tr), Math.min(vA, vB), Math.max(uR, uR + sgn * tr), Math.max(vA, vB));
        cuboid(br[0], Math.max(yA - 0.15, yA + s1 * r - 0.4), br[1], br[2], yA + s1 * r, br[3], [ri]);   // under-side follows the soffit (headroom over the flight below)
      }
    };
    flight(f.la, y0, f.u1, y0 + DIM.farY, DIM.f1N, 0, vm - ch);
    const yh = y0 + DIM.farY, hr = f.rect(f.u1, 0, f.L, f.Wd);
    box(A, hr[0], yh - 0.25, hr[1], hr[2], yh, hr[3], C_STEP, '');                                                     // half landing
    cuboid(hr[0], yh - 0.25, hr[1], hr[2], yh, hr[3], [ri]);
    flight(f.u1, yh, f.la, y0 + DIM.ftf, DIM.f2N, vm + ch, f.Wd);
    { // handrails, both sides of both flights (42 mm steel pipe, centre 65 mm off the wall, 0.9 m over the nosing line):
      // the wall-side rail runs on round the half landing without a break, the inner rail wraps the end of the centre wall
      // rising by a riser; 300 mm level extensions at top and bottom; ends return into the wall; brackets every ~1 m.
      const hh = 0.9, R = 0.021, off = 0.065, wf = DIM.wallT / 2, yT = y0 + DIM.ftf;
      const r1 = DIM.farY / DIM.f1N, t1 = (f.u1 - f.la) / (DIM.f1N - 1), r2 = (yT - yh) / DIM.f2N, t2 = (f.u1 - f.la) / (DIM.f2N - 1);
      const rail1 = u => y0 + r1 + hh + (u - f.la) * r1 / t1, rail2 = u => yh + r2 + hh + (f.u1 - u) * r2 / t2;
      const v1 = wf + off, v2 = f.Wd - wf - off, uE = f.L - wf - off, uB = Math.max(wf + off + 0.05, f.la - t1 - 0.3), uT = Math.max(0.15, f.la - 0.3);
      const W = q => W3(q[0], q[1], q[2]);
      const outer = [[uB, wf + 0.004, y0 + hh], [uB, v1, y0 + hh], [f.la - t1, v1, y0 + hh], [f.u1, v1, yh + hh], [uE, v1, yh + hh], [uE, v2, yh + hh],
        [f.u1 + t2, v2, yh + hh], [f.la, v2, yT + hh], [uT, v2, yT + hh], [uT, f.Wd - wf - 0.004, yT + hh]];
      pipe(A, roundPath(outer.map(W), 0.09, 6), R, 10, C_HAND);
      const vc1 = vm - ch - off, vc2 = vm + ch + off, ua = f.la + 0.07, inner = [[ua, vm - ch - 0.004, rail1(ua)], [ua, vc1, rail1(ua)], [f.u1, vc1, yh + hh]];
      for (let k = 1; k < 12; k++) { const a = -Math.PI / 2 + Math.PI * k / 12; inner.push([f.u1 + (ch + off) * Math.cos(a), vm + (ch + off) * Math.sin(a), yh + hh + r2 * k / 12]); }
      inner.push([f.u1, vc2, rail2(f.u1)], [ua, vc2, rail2(ua)], [ua, vm + ch + 0.004, rail2(ua)]);
      pipe(A, roundPath(inner.map(W), 0.06, 5), R, 10, C_HAND);
      const brk = (a, b, wallV, wallU, o) => {           // brackets along the rail segment a -> b (u, v, y), wall at v = wallV (or u = wallU)
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.05));
        for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
          const w = wallU === undefined ? [q[0], wallV, q[2] - 0.055] : [wallU, q[1], q[2] - 0.055];
          railBracket(A, W(w), nW(o[0], o[1], 0), W(q), C_HAND); }
      };
      brk([f.la - t1, v1, y0 + hh], [f.u1, v1, yh + hh], wf, undefined, [0, 1]);
      brk([f.u1 + 0.2, v1, yh + hh], [uE - 0.15, v1, yh + hh], wf, undefined, [0, 1]);
      brk([uE, v1 + 0.15, yh + hh], [uE, v2 - 0.15, yh + hh], 0, f.L - wf, [-1, 0]);
      brk([uE - 0.15, v2, yh + hh], [f.u1 + t2, v2, yh + hh], f.Wd - wf, undefined, [0, -1]);
      brk([f.u1 + t2, v2, yh + hh], [f.la, v2, yT + hh], f.Wd - wf, undefined, [0, -1]);
      brk([ua + 0.2, vc1, rail1(ua + 0.2)], [f.u1 - 0.1, vc1, rail1(f.u1 - 0.1)], vm - ch, undefined, [0, -1]);
      brk([f.u1 - 0.1, vc2, rail2(f.u1 - 0.1)], [ua + 0.2, vc2, rail2(ua + 0.2)], vm + ch, undefined, [0, 1]);
    }
  });

  // ---- signs (stencilled room numbers by the door, lit EXIT / SORTIE boxes over stair doors), equipment on the walls
  const signs = [];                                     // texts for the level's sign atlas: { t, kind: 'stencil' | 'exit' }
  const SIGN_COLS = 8, SIGN_ROWS = 32;                   // atlas grid (1024 x 1024 canvas, 128 x 32 px cells)
  function signUV(text, kind) {
    let i = signs.findIndex(g => g.t === text && g.kind === kind); if (i < 0) { i = signs.length; signs.push({ t: text, kind }); }
    const cx = i % SIGN_COLS, cy = Math.floor(i / SIGN_COLS);
    return [(cx + 0.02) / SIGN_COLS, (cy + 0.04) / SIGN_ROWS, (cx + 0.98) / SIGN_COLS, (cy + 0.96) / SIGN_ROWS];
  }
  // flat sign on a wall face: o/c wall line, t centre along it, y centre, sg = side (normal sign), w x h metres
  function wallSign(A, o, c, t, y, sg, w, h, text, kind) {
    const cf = c + sg * (DIM.wallT / 2 + (kind === 'exit' ? 0.06 : 0.004)), P = (tt, yy) => o === 'v' ? [cf, yy, tt] : [tt, yy, cf];
    const n = o === 'v' ? [sg, 0, 0] : [0, 0, sg], flipT = (o === 'v') === (sg > 0);   // text reads left to right from the front
    if (kind === 'exit') {                                // lit box sign
      const c0 = c + sg * DIM.wallT / 2, a = P(t - w / 2, y - h / 2), b = P(t + w / 2, y + h / 2);
      o === 'v' ? box(A, Math.min(c0, cf), y - h / 2, t - w / 2, Math.max(c0, cf), y + h / 2, t + w / 2, 0xe8e6e0) : box(A, t - w / 2, y - h / 2, Math.min(c0, cf), t + w / 2, y + h / 2, Math.max(c0, cf), 0xe8e6e0);
      void a; void b;
    }
    const cf2 = cf + sg * 0.002, P2 = (tt, yy) => o === 'v' ? [cf2, yy, tt] : [tt, yy, cf2];
    SIGNUV = signUV(text, kind); setLayer(kind === 'exit' ? LAY.exit : LAY.stencil);
    const t0 = flipT ? t + w / 2 : t - w / 2, t1 = flipT ? t - w / 2 : t + w / 2;
    quad(A, P2(t0, y - h / 2), P2(t1, y - h / 2), P2(t1, y + h / 2), P2(t0, y + h / 2), n, 0xffffff);
    SIGNUV = null; setLayer(-1);
  }
  const roomCode = n => (n.match(/\b\d{3}[A-Z]?\b/) || [])[0];
  if (rep) {
    for (const p of openings) {
      if (!p.hit || (p.kind !== 'room' && p.kind !== 'stair')) continue;
      const r = rooms[p.room]; if (!r) continue;
      const out = p.o === 'v' ? Math.sign(-p.inN[0]) : Math.sign(-p.inN[1]);              // corridor side of the wall
      const cell = out < 0 ? p.cL : p.cR, A = cell >= 0 ? cells[cell].A : null; if (!A) continue;
      if (p.kind === 'stair') { wallSign(A, p.o, p.c, (p.a + p.b) / 2, p.y0 + DIM.doorH + 0.22, out, 0.36, 0.15, 'EXIT', 'exit'); continue; }
      const code = roomCode(r.n); if (!code) continue;
      const side = (p.a + p.b) / 2 > (p.o === 'v' ? r.y + r.h / 2 : r.x + r.w / 2) ? -1 : 1;   // the side with more wall
      const t = side > 0 ? p.b + 0.3 : p.a - 0.3;
      wallSign(A, p.o, p.c, t + side * 0.2, p.y0 + 1.75, out, 0.4, 0.13, code, 'stencil');
      // light switch inside the room, beside the latch jamb
      const B = cells[p.room]?.A; if (!B) continue;
      const ins = -out, cf = p.c + ins * (DIM.wallT / 2 + 0.008), ts = side > 0 ? p.b + 0.16 : p.a - 0.16;
      p.o === 'v' ? box(B, Math.min(cf, p.c + ins * DIM.wallT / 2), p.y0 + 1.12, ts - 0.035, Math.max(cf, p.c + ins * DIM.wallT / 2), p.y0 + 1.24, ts + 0.035, 0x2a2b2c)
                  : box(B, ts - 0.035, p.y0 + 1.12, Math.min(cf, p.c + ins * DIM.wallT / 2), ts + 0.035, p.y0 + 1.24, Math.max(cf, p.c + ins * DIM.wallT / 2), 0x2a2b2c);
    }
  }

  // ---- 100 Level machine room: four diesel generator sets (engine + alternator on a plinth, exhaust up to the ceiling)
  if (key === 'l100') {
    const GENS = [[3.2, 21.0], [3.2, 27.3], [9.8, 21.0], [9.8, 27.3]];
    for (const [gx, gz] of GENS) {
      const ci = cellAt(gx, gz + 2); if (ci < 0) continue;
      const A = cells[ci].A, fy = y0, L1 = 3.1, L2 = 1.5;   // engine and alternator lengths, along z
      box(A, gx - 1.0, fy, gz - 0.2, gx + 1.0, fy + 0.22, gz + L1 + L2 + 0.4, C_RAW_WALL, 'b');                 // plinth
      box(A, gx - 0.62, fy + 0.22, gz, gx + 0.62, fy + 1.05, gz + L1, C_GEN, 'b');                              // crankcase
      box(A, gx - 0.5, fy + 1.05, gz + 0.1, gx + 0.5, fy + 1.55, gz + L1 - 0.1, C_GEN, 'b');                    // cylinder block
      for (let k = 0; k < 6; k++) { const z0 = gz + 0.2 + k * 0.47; box(A, gx - 0.32, fy + 1.55, z0, gx + 0.32, fy + 1.7, z0 + 0.4, C_GEN2, 'b');   // rocker covers
        tube(A, [gx + 0.5, fy + 1.4, z0 + 0.2], [gx + 0.7, fy + 1.4, z0 + 0.2], 0.04, 6, 0x6e6e6a); }       // exhaust stubs
      tube(A, [gx + 0.72, fy + 1.4, gz + 0.2], [gx + 0.72, fy + 1.4, gz + 2.65], 0.11, 10, 0x8d8a82, true);   // exhaust manifold (lagged)
      tube(A, [gx + 0.6, fy + 1.55, gz - 0.25], [gx + 0.6, fy + 2.0, gz - 0.25], 0.26, 12, C_GEN2, true);   // turbocharger
      tube(A, [gx + 0.6, fy + 2.0, gz - 0.25], [gx + 0.6, fy + DIM.roomH - 0.02, gz - 0.25], 0.16, 10, 0xb9b4a8, true);   // exhaust riser
      tube(A, [gx, fy + 0.85, gz + L1], [gx, fy + 0.85, gz + L1 + 0.12], 0.72, 16, 0x474b47, true);         // flywheel housing
      tube(A, [gx, fy + 0.85, gz + L1 + 0.12], [gx, fy + 0.85, gz + L1 + L2], 0.6, 16, C_GEN2, true);       // alternator
      box(A, gx - 0.66, fy + 0.22, gz + L1 + 0.3, gx + 0.66, fy + 0.4, gz + L1 + L2 - 0.1, 0x3c3e3c);        // alternator feet
      box(A, gx - 0.95, fy + 0.22, gz + 0.4, gx - 0.68, fy + 1.3, gz + 1.0, 0x6c6f70);                       // control box
      box(A, gx - 0.97, fy + 0.95, gz + 0.5, gx - 0.95, fy + 1.2, gz + 0.9, 0x1d1f20);                       // gauge panel
      cuboid(gx - 1.0, fy, gz - 0.45, gx + 1.0, fy + 1.7, gz + L1 + L2 + 0.4, [ci], 'metal');
    }
  }

  // ---- replica lighting fixtures: rooms (grid of fluorescents, emergency unit inside the door), stairs (bulkhead + unit)
  if (rep) {
    const colNear = (x, z) => cols.some(([gx, gy]) => Math.hypot(gx - x, gy - z) < 1.75);
    rooms.forEach((r, ri) => {
      if (isLift(ri)) return;
      const A = cells[ri].A, fy = floorOf(ri, r.x + r.w / 2, r.y + r.h / 2);
      if (isStair(ri)) {
        const f = stairFrame(r), c = f.P(f.la / 2, f.Wd / 2), cy = fy + DIM.roomH;
        box(A, c[0] - 0.08, cy - 0.05, c[1] - 0.08, c[0] + 0.08, cy, c[1] + 0.08, C_HANG, 't');
        tube(A, [c[0], cy - 0.05, c[1]], [c[0], cy - 0.17, c[1]], 0.055, 8, C_LAMP, true);
        lights.push({ t: 'bulb', p: [c[0], cy - 0.13, c[1]], I: 2.2, e: false });
        const d = doorsOf(r)[0], tt = d.rot * Math.PI / 180, inX = -Math.sin(tt), inY = Math.cos(tt);
        emergUnit(A, [d.x + inX * 0.06, fy + DIM.doorH + 0.32, d.y + inY * 0.06], [inX, 0, inY], [Math.abs(inY), 0, Math.abs(inX)]);
        return;
      }
      // fixtures only as many as the use needs: spacing by use (stores / plant dimmer and wider apart, offices and
      // operations brighter), one centred in small rooms, rows along the long axis kept >= 0.9 m off the walls; a fixture
      // that would hit a column capital slides along its row instead of leaving a dark hole
      const alongX = r.w >= r.h, Lr = alongX ? r.w : r.h, Wr = alongX ? r.h : r.w, area = r.w * r.h;
      const S = /store|plant|food|arm|res/.test(r.t || '') ? 4.6 : /wc|wet/.test(r.t || '') ? 3.8 : /cmd|med|mess/.test(r.t || '') ? 3.3 : 3.8;
      const n1 = area < 12 ? 1 : Math.max(1, Math.round((Lr - 1.0) / S)), n2 = area < 12 || Wr < 4.2 ? 1 : Math.max(1, Math.min(Wr > 9 ? 3 : 2, Math.round((Wr - 0.8) / S)));
      const pos = (L, n, k) => n === 1 ? L / 2 : Math.max(0.9, Math.min(L - 0.9, (k + 0.5) / n * L));
      for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
        let a = pos(Lr, n1, i); const b = pos(Wr, n2, j), at = a2 => [alongX ? r.x + a2 : r.x + b, alongX ? r.y + b : r.y + a2];
        let [x, z] = at(a);
        if (colNear(x, z)) { let ok = false; for (const dd of [0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) { const a2 = a + dd; if (a2 < 0.7 || a2 > Lr - 0.7) continue; const q = at(a2); if (!colNear(q[0], q[1])) { [x, z] = q; ok = true; break; } } if (!ok) continue; }
        const tall = voidsAbove.some(v => x > v[0] && x < v[2] && z > v[1] && z < v[3]);
        fixture(A, x, z, fy + (tall ? DIM.ftf + DIM.roomH : DIM.roomH), alongX);
      }
      const d = doorsOf(r)[0];
      if (d && r.w * r.h > 18) { const tt = d.rot * Math.PI / 180, inX = -Math.sin(tt), inY = Math.cos(tt); emergUnit(A, [d.x + inX * 0.11, fy + DIM.doorH + 0.32, d.y + inY * 0.11], [inX, 0, inY], [Math.abs(inY), 0, Math.abs(inX)]); }
    });
  }
  SHADE_OFF.on = false;

  // lift: dark shaft, floor only at the bottom
  { const r = CORE.lift; if (bottom) floorRect(liftI, r.x, r.y, r.x + r.w, r.y + r.h, y0, C_LIFT); if (top) ceilRect(liftI, r.x, r.y, r.x + r.w, r.y + r.h, y0 + DIM.roomH); }

  // item / objective markers (placeholders until Phase 4)
  const marks = [];
  for (const [x, y, t] of F.marks) {
    const ci = cellAt(x, y); if (ci < 0) continue;
    const fy = y0 + outY(x, y); if (!rep) box(cells[ci].A, x - 0.08, fy, y - 0.08, x + 0.08, fy + 1.1, y + 0.08, C_MARK, 'b');   // the orange posts are greybox placeholders: not drawn on finished levels
    marks.push({ x, y, t, cell: ci, fy });
  }
  // ---- furnishing (replica levels). CQC's crates, its air handler and wall grilles, openable steel lockers, and the
  // Poly Haven photoscanned props (props-dims.mjs). Each room gets a profile by its use: items stand along the walls (front
  // to the room) away from doors and columns and never overlap one another or a collider (generators, stairs); shelves,
  // desks and benches are stocked. Floor items get a collider; things on shelves / desks and on walls do not.
  {   // replica levels: every room by its use; other levels: washrooms only
    const FOOT = { crateA: [0.85, 0.65, 0.6], crateC: [0.65, 0.55, 0.45], crateD: [0.65, 0.55, 0.45], locker: [0.9, 0.45, 1.86], ahu: [2.44, 1.86, 1.65] };
    for (const [k, d] of Object.entries(PH_DIMS)) FOOT[k] = [d.s[0], d.s[2], d.s[1]];   // [along the wall, depth, height]
    const METAL = new Set(['locker', 'ahu', 'rack', 'drum', 'drumR', 'drumP', 'chest', 'toolcart', 'welder', 'desk', 'jbox', 'bin', 'bed', 'wheelchair', 'scart', 'stool3', 'mjerry']);
    let seed = 0;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const rects = [];                                     // placed floor footprints (this level)
    const hit = (x0, z0, x1, z1, ci, fy, h, m = 0.03) => rects.some(r => r.ci === ci && x0 - m < r.x1 && x1 + m > r.x0 && z0 - m < r.z1 && z1 + m > r.z0)   // m: gap kept to other items
      || colliders.some(c => c.t === 'box' && c.cells.includes(ci) && c.c[1] + c.h[1] > fy + 0.06 && c.c[1] - c.h[1] < fy + h
        && x0 < c.c[0] + c.h[0] - 0.01 && x1 > c.c[0] - c.h[0] + 0.01 && z0 < c.c[2] + c.h[2] - 0.01 && z1 > c.c[2] - c.h[2] + 0.01);
    // put(k, x, y, z, n): n is the direction the item's front faces (into the room). ex: { open, top, ly, nocol, rot (extra yaw) }
    const put = (k, x, fy, z, n, ci, ex = {}) => {
      props.push(Object.assign({ k, p: [x, fy, z], n, ci }, ex));
      const f = FOOT[k]; if (!f || ex.nocol || ex.wall) return;
      const hw = (n[0] ? f[1] : f[0]) / 2, hd = (n[0] ? f[0] : f[1]) / 2;
      rects.push({ x0: x - hw, z0: z - hd, x1: x + hw, z1: z + hd, ci });
      cuboid(x - hw, fy, z - hd, x + hw, fy + f[2] + (ex.top || 0), z + hd, [ci], METAL.has(k) ? 'metal' : 'wood');
      props[props.length - 1].col = colliders[colliders.length - 1];   // dropped with the prop if the settle pass leaves it out
    };
    // things that fit on a shelf / top of a given clear height and depth
    const SMALL = { stock: ['cardboard', 'cardboard', 'cardboard', 'pcrate', 'pcrate', 'gallon', 'medbox', 'toolbox', 'torch', 'oiltin', 'pjerry', 'thermos', 'rustcan', 'bcrate', 'mjerry'], food: ['cardboard', 'cardboard', 'pcrate', 'gallon', 'gallon', 'thermos', 'rustcan', 'rustcan', 'bcrate', 'pot', 'jug'],
      safe: ['gallon', 'gallon', 'medbox', 'medbox', 'cardboard', 'cardboard', 'torch', 'thermos', 'cigs', 'kettle', 'pot', 'mthermos', 'searchlight', 'binoculars', 'medtape'], arm: ['cardboard', 'cardboard', 'medbox', 'pcrate', 'pcrate3', 'searchlight'], records: ['cardboard', 'cardboard', 'cardboard', 'pcrate', 'medbox', 'binder', 'binder', 'pcrate3'],
      work: ['toolbox', 'toolbox', 'meter', 'pcrate', 'gallon', 'cardboard', 'torch', 'wrench', 'oiltin', 'cleantin', 'pjerry', 'oilcan', 'lube', 'rustcan', 'screwdrivers', 'tape', 'awrench', 'circuit', 'drainc'], plant: ['gallon', 'gallon', 'toolbox', 'pcrate', 'pcrate', 'cardboard', 'jerry', 'torch', 'wrench', 'oiltin', 'cleantin', 'pjerry', 'bleach', 'oilcan', 'lube', 'rustcan', 'mjerry', 'drainc'] };
    const PAPER = new Set(['binder', 'clipboard', 'notepads']);
    const TINY = new Set(['torch', 'wrench', 'meter', 'gallon', 'cigs', 'oiltin', 'cleantin', 'thermos', 'oilcan', 'lube', 'rustcan', 'screwdrivers', 'tape', 'awrench', 'drainc', 'medtape', 'binoculars', 'mthermos']);
    // fill a shelf (top at y, from u0 to u1 along the wall, depth d in front of the wall line c) with small items
    let stockPar;                                       // the shelf unit things are stocked on (props index): they are only drawn once it is
    const stock = (list, ci, n, alongX, c, u0, u1, y, d, clear, fill) => {
      let u = u0 + 0.02, lastK = '', lastK2 = '';
      while (u < u1 - 0.08) {
        if (rnd() > fill) { u += 0.15 + rnd() * 0.2; continue; }
        let k = list[Math.floor(rnd() * list.length)]; if (TINY.has(k) && rnd() < 0.5) k = list[Math.floor(rnd() * list.length)];
        for (let r2 = 0; r2 < 3 && k === lastK && k === lastK2; r2++) k = list[Math.floor(rnd() * list.length)];   // no three of a kind in a row
        lastK2 = lastK; lastK = k;
        const f = FOOT[k]; if (!f || f[2] > clear - 0.03) { u += 0.1; continue; }
        const turn = f[1] <= d - 0.04 ? 0 : 1, w = turn ? f[1] : f[0], dd = turn ? f[0] : f[1]; if (dd > d + 0.02) { u += 0.1; continue; }
        if (u + w > u1 - 0.02) break;
        const small = w <= 0.15 && dd <= 0.15 && /^f[a-z]/.test(k);   // food and pharmacy packs stand in facings; other small things one at a time
        // small packs (tins, bottles, jars, boxes of pills) stand as facings: 1-3 columns of one kind, each a row from the front
        // edge back to the wall, as on a real store shelf; bigger things one at a time, anywhere in the depth
        const cols = small ? 1 + Math.floor(rnd() * 3) : 1, j = (rnd() - 0.5) * (small ? 0.12 : 0.25);
        const nn = turn ? (alongX ? [n[1], 0] : [0, -n[0]]) : n, nj = [nn[0] * Math.cos(j) + nn[1] * Math.sin(j), -nn[0] * Math.sin(j) + nn[1] * Math.cos(j)];
        const pitch = w + 0.008 + dd * 0.07, step = dd + 0.012 + w * 0.07;
        let cu = u + w / 2, made = 0;
        for (let cc = 0; cc < cols && cu + w / 2 <= u1 - 0.02; cc++, cu += pitch) {
          const off = small ? d - dd / 2 - 0.02 - rnd() * 0.02 : dd / 2 + 0.02 + rnd() * Math.max(0, d - dd - 0.04);
          const row = small ? Math.floor((off - dd / 2 - 0.01) / step) : 0;
          // flat things (notebooks, binders, clipboards) are kept in piles, a few to a dozen high
          const pile = f[2] < 0.05 ? Math.min(Math.floor((clear - 0.03) / f[2]), PAPER.has(k) ? 3 + Math.floor(rnd() * 9) : 1 + Math.floor(rnd() * 2)) : 1;   // paper piles high; flat tins two at most
          for (let r2 = 0; r2 <= row; r2++) { if (r2 && rnd() > 0.9) break; const o2 = off - r2 * step, x = alongX ? cu : c + n[0] * o2, z = alongX ? c + n[1] * o2 : cu;
            for (let h2 = 0; h2 < pile; h2++) { const jj = (rnd() - 0.5) * 0.08, nh = h2 ? [nj[0] * Math.cos(jj) + nj[1] * Math.sin(jj), -nj[0] * Math.sin(jj) + nj[1] * Math.cos(jj)] : nj; props.push({ k, p: [x, y + h2 * (f[2] + 0.001), z], n: nh, ci, ly: y + 0.25, par: stockPar }); } }
          made++;
        }
        const x = props[props.length - 1].p[0], z = props[props.length - 1].p[2];
        if (k === 'cardboard' && clear - f[2] > f[2] + 0.04 && rnd() < 0.5) props.push({ k, p: [x + (rnd() - 0.5) * 0.04, y + 0.322, z + (rnd() - 0.5) * 0.04], n: nj, ci, ly: y + 0.55, par: stockPar });
        if (k === 'pcrate' && clear - f[2] > f[2] && rnd() < 0.6) props.push({ k, p: [x, y + 0.235, z], n: nj, ci, ly: y + 0.45, par: stockPar });
        u += small ? made * pitch + 0.02 + rnd() * 0.05 : w + 0.03 + rnd() * 0.08;
      }
    };
    const PROF = {   // weights of wall groups per room use
      store: { rack: 3, crateA: 2, crateS: 1.5, boxes: 2, drums: 0.8, pcrates: 1, tub: 0.6, jerry: 0.5, wcrate: 0.5, mcrate: 0.3, gas: 0.4, pbin: 0.5, cement: 0.4, trashbag: 0.25, handtruck: 0.2, scart: 0.3, bcrates: 0.6, mjerry: 0.3 },
      food: { rack: 5, boxes: 3, pcrates: 2, crateS: 0.5, bcrates: 1.2 },
      bigstore: { rack: 4, crateA: 2, crateS: 1.5, boxes: 2, drums: 1, pcrates: 1, tub: 0.8, wcrate: 0.8, mcrate: 0.5, welder: 0.2, gas: 0.6, pbin: 0.6, cement: 0.6, handtruck: 0.3, ladder: 0.2, scart: 0.5, bcrates: 0.6, mjerry: 0.3 },
      saferoom: { bed: 5, rack: 1, boxes: 1, cabinet: 0.6, bookshelf: 0.6, suitcase: 0.5 },
      safestore: { rack: 5, boxes: 2, pcrates: 1 },
      bunk: { bed: 6, suitcase: 1, cabinet: 0.4 },
      records: { filing: 4, rack: 2, boxes: 1, bookshelf: 2, cabinet: 0.8 },
      weapons: { wcrate: 2, mcrate: 1, rack: 1, mjerry: 0.4 },
      workshop: { bench: 9, chest: 2, toolcart: 2, welder: 1, rack: 1, drillpress: 1.5, compressor: 0.8, ladder: 0.3, scart: 1, stool3: 0.6 },
      office: { desk: 9, filing: 3, rack: 1, bookshelf: 1.2, cabinet: 0.8 },
      radiac: { radio: 9, filing: 2, rack: 2, chest: 1, cabinet: 1, stool3: 0.5 },
      morgue: { bed: 4, wheelchair: 1, rack: 1, drumsP: 0.5, crutches: 0.6, cabinet: 0.8 },
      plant: { drums: 3, jerry: 1, tub: 0.8, bin: 0.3, toolcart: 0.25, jbox: 0.4, gas: 0.8, compressor: 0.3, genset: 0.3, trashbag: 0.2, mjerry: 0.5 },
      mach: { drums: 2, toolcart: 1, welder: 1, chest: 1, jbox: 1, rack: 1, compressor: 1, genset: 0.7, gas: 0.7, scart: 0.8 },
      bstore: { rack: 3, drums: 2, pcrates: 1.5, boots: 1, tub: 1, boxes: 1, pbin: 1, cement: 0.6, trashbag: 0.5, bcrates: 0.6, mjerry: 0.4 },
    };
    const profOf = (r, nm) => {
      if (r.t === 'wc') return /Shower|Decontamination/i.test(nm) ? null : 'wc';
      if (!rep) return null;
      if (r.t === 'safe') return 'saferoom';
      if (/Saferoom store/i.test(nm)) return 'safestore';
      if (/Food/i.test(nm)) return 'food';
      if (/bunk/i.test(nm)) return 'bunk';
      if (/Records/i.test(nm)) return 'records';
      if (/Weapons/i.test(nm)) return 'weapons';
      if (/workshop/i.test(nm)) return 'workshop';
      if (/Radiac/i.test(nm)) return 'radiac';
      if (r.t === 'off') return 'office';
      if (r.t === 'med') return 'morgue';
      if (r.t === 'plant') return /Main machine/i.test(nm) ? 'mach' : /Filter/i.test(nm) ? 'filter' : 'plant';
      if (r.t === 'store') return key === 'b' ? 'bstore' : /Sprinkled|Store 1|Maintenance/i.test(nm) ? 'bigstore' : 'store';
      return null;
    };
    const nameSeen = {};
    const lockRoom = /bunk|Saferoom|workshop|Weapons|Records/i;
    rooms.forEach((r, ri) => {                         // the Bank of Canada vault: an old steel hatch, swung open, round its locked door
      if (!/Bank of Canada vault/.test(r.n || '')) return;
      const d = doorsOf(r)[0]; if (!d) return;
      const tt = d.rot * Math.PI / 180, ox = Math.sin(tt), oz = -Math.cos(tt), fy = floorOf(ri, d.x, d.y), k = PH_DIMS.bunkerdoor.s[2] / 1.403;   // out of the vault
      const wx = d.x + ox * DIM.wallT / 2, wz = d.y + oz * DIM.wallT / 2, x = wx + ox * 0.6 * k, z = wz + oz * 0.6 * k, ci = cellAt(wx + ox * 0.5, wz + oz * 0.5);
      if (ci < 0) return;
      props.push({ k: 'bunkerdoor', p: [x, fy, z], n: [ox, oz], ci, nocol: true, ly: fy + 1.4 });
      // its leaf is the vault door's leaf (zc-world): it collides as the door, no fixed collider here
    });
    F.rooms.forEach((r, ri) => {
      const t = r.t, nm = r.n || '', nth = (nameSeen[nm] = (nameSeen[nm] ?? -1) + 1), SP = key === 'l100' ? roomSpec(nm, nth) : null;   // Floor 100 purpose (rooms100.mjs)
      let prof = profOf(r, nm); if (prof && SP && SP.P && SP.P.base) prof = SP.P.base; if (!prof) return;
      seed = (L * 7919 + ri * 104729 + 12345) >>> 0; rnd(); rnd();
      const dl = doorsOf(r), wf = DIM.wallT / 2 + 0.02, x0 = r.x + wf, z0 = r.y + wf, x1 = r.x + r.w - wf, z1 = r.y + r.h - wf;
      if (x1 - x0 < 1.4 || z1 - z0 < 1.4) {             // a closet: only its wall equipment, on the walls without the door, middle of each
        if (!(SP && SP.P && SP.P.wall)) return;
        const ci2 = cellAt(r.x + r.w / 2, r.y + r.h / 2); if (ci2 < 0) return;
        const fy2 = floorOf(ri, r.x + r.w / 2, r.y + r.h / 2), ws = [['n', [0, 1], x0, x1, r.y + DIM.wallT / 2, true], ['s', [0, -1], x0, x1, r.y + r.h - DIM.wallT / 2, true], ['w', [1, 0], z0, z1, r.x + DIM.wallT / 2, false], ['e', [-1, 0], z0, z1, r.x + r.w - DIM.wallT / 2, false]]
          .filter(w => !dl.some(d => d.s === w[0])).sort((p2, q2) => (q2[3] - q2[2]) - (p2[3] - p2[2]));
        SP.P.wall.forEach(([k, y], i) => { const w = ws[i % ws.length]; if (!w) return; const [, n, a, b, c, ax] = w, cu = (a + b) / 2 + (ws.length < SP.P.wall.length && i >= ws.length ? 0.35 : 0) * (i % 2 ? 1 : -1);
          props.push({ k, p: ax ? [cu, fy2 + y, c + n[1] * 0.004] : [c + n[0] * 0.004, fy2 + y, cu], n, ci: ci2, wall: true, ly: fy2 + y + 0.2 }); });
        return;
      }
      const ci = cellAt(r.x + r.w / 2, r.y + r.h / 2); if (ci < 0) return;
      const fy = floorOf(ri, r.x + r.w / 2, r.y + r.h / 2), H = heightOf(ri);
      const nearDoor = (x, z, rad) => dl.some(d => Math.hypot(d.x - x, d.y - z) < rad + 1.0) || cols.some(([gx, gy]) => Math.hypot(gx - x, gy - z) < rad + 0.7);
      // a floor item: free footprint (turned to the wall), off doors and columns
      const fits = (k, x, z, n, rad) => { const f = FOOT[k], hw = (n[0] ? f[1] : f[0]) / 2, hd = (n[0] ? f[0] : f[1]) / 2;
        return !nearDoor(x, z, rad) && !hit(x - hw, z - hd, x + hw, z + hd, ci, fy, f[2]); };
      // a wall-hung item (sink): back on the wall face, footprint clear from the floor to its top; collider over its bowl
      const hang = (k, cu, c, n, alongX, y, ex = {}) => { const f = FOOT[k], hw = (n[0] ? f[1] : f[0]) / 2, hd = (n[0] ? f[0] : f[1]) / 2;
        const x = alongX ? cu : c - n[0] * 0.016, z = alongX ? c - n[1] * 0.016 : cu, cx = x + n[0] * f[1] / 2, cz = z + n[1] * f[1] / 2;
        if (nearDoor(cx, cz, 0.3) || hit(cx - hw, cz - hd, cx + hw, cz + hd, ci, fy, y + f[2]) || props.some(q => q.ci === ci && q.wall && q.k !== k && Math.hypot(q.p[0] - x, q.p[2] - z) < 0.75)) return false;
        props.push(Object.assign({ k, p: [x, fy + y, z], n, ci, wall: true, ly: fy + y + 0.3 }, ex)); rects.push({ x0: cx - hw, z0: cz - hd, x1: cx + hw, z1: cz + hd, ci });
        cuboid(cx - hw, fy + y + 0.2, cz - hd, cx + hw, fy + y + f[2] - 0.05, cz + hd, [ci], 'metal'); return true; };
      if (prof === 'wc') {                                 // washroom: a row of stalls (steel partitions, a toilet in each) on the longest
        const A = cells[ri].A, ws = [['n', [0, 1], x0, x1, z0, true], ['s', [0, -1], x0, x1, z1, true], ['w', [1, 0], z0, z1, x0, false], ['e', [-1, 0], z0, z1, x1, false]];   // wall, sinks facing them
        const score = w => (w[3] - w[2]) - (dl.some(d => d.s === w[0]) ? 3 : 0);
        const tw = ws.reduce((a, b) => score(b) > score(a) ? b : a), [ts, tn, ta, tb, tc, tx] = tw;
        const SW = 0.92, SD = 1.45, nSt = Math.min(6, Math.floor((tb - ta - 0.3) / SW));
        let u0 = ta + 0.15 + (tb - ta - 0.3 - nSt * SW) * rnd(), made = 0;
        for (let i = 0; i < nSt; i++) {
          const cu = u0 + SW * (i + 0.5), [mx, mz] = tx ? [cu, tc + tn[1] * SD / 2] : [tc + tn[0] * SD / 2, cu];
          if (nearDoor(mx, mz, 0.6)) continue;
          const x = tx ? cu : tc - tn[0] * 0.016, z = tx ? tc - tn[1] * 0.016 : cu, f = FOOT.toilet;
          props.push({ k: 'toilet', p: [x, fy, z], n: tn, ci, wall: true, ly: fy + 0.7, rot: (rnd() - 0.5) * 0.06 });
          const cx = x + tn[0] * f[1] / 2, cz = z + tn[1] * f[1] / 2, hw = (tn[0] ? f[1] : f[0]) / 2, hd = (tn[0] ? f[0] : f[1]) / 2;
          cuboid(cx - hw, fy, cz - hd, cx + hw, fy + 0.42, cz + hd, [ci], 'metal'); rects.push({ x0: cx - hw, z0: cz - hd, x1: cx + hw, z1: cz + hd, ci });
          for (const e of [cu - SW / 2, cu + SW / 2]) {     // partitions (painted steel, 15 cm off the floor, 1.8 m tall)
            if (e < ta + 0.05 || e > tb - 0.05) continue;
            const [px0, pz0] = tx ? [e - 0.015, Math.min(tc, tc + tn[1] * SD)] : [Math.min(tc, tc + tn[0] * SD), e - 0.015], [px1, pz1] = tx ? [e + 0.015, Math.max(tc, tc + tn[1] * SD)] : [Math.max(tc, tc + tn[0] * SD), e + 0.015];
            box(A, px0, fy + 0.15, pz0, px1, fy + 1.95, pz1, 0x7d8478); cuboid(px0, fy + 0.15, pz0, px1, fy + 1.95, pz1, [ci], 'metal');
          }
          made++;
        }
        const op = ws.find(w => w[1][0] === -tn[0] && w[1][1] === -tn[1]);   // sinks on the opposite wall
        if (op) { const [, sn, sa, sb, sc, sx] = op; for (let cu = sa + 0.6; cu < sb - 0.5; cu += 0.72) hang('sink', cu, sc, sn, sx, 0.45); }
        { const pr0 = props.filter(q => q.ci === ci && q.k === 'toilet');
          for (const q of pr0) if (rnd() < 0.35) props.push({ k: 'plunger', p: [q.p[0] + (tx ? 0.32 : tn[0] * 0.15), fy, q.p[2] + (tx ? tn[1] * 0.15 : 0.32)], n: tn, ci, ly: fy + 0.4, nocol: true }); }
        if (op) { const [, sn, sa, sb, sc, sx] = op, cu = sa + 0.25, at2 = (dep, du = 0) => sx ? [cu + du, sc + sn[1] * dep] : [sc + sn[0] * dep, cu + du];
          const [bx, bz] = at2(0.25); if (!nearDoor(bx, bz, 0.2)) { props.push({ k: 'bleach', p: [bx, fy, bz], n: sn, ci, ly: fy + 0.4, nocol: true }); const [cx2, cz2] = at2(0.25, 0.18); props.push({ k: 'cleaner5', p: [cx2, fy, cz2], n: sn, ci, ly: fy + 0.4, nocol: true }); } }
        { const [, cn, ca, cb, cc, cx_] = tw, cu = cb - 0.35, [x, z] = cx_ ? [cu, cc + cn[1] * 0.3] : [cc + cn[0] * 0.3, cu];
          if (!nearDoor(x, z, 0.3) && !hit(x - 0.3, z - 0.3, x + 0.3, z + 0.3, ci, fy, 1.2)) { if (rnd() < 0.75) props.push({ k: 'mop', p: [x, fy, z], n: cn, ci, ly: fy + 0.8, nocol: true }); else { props.push({ k: 'broom', p: [x, fy, z], n: cn, ci, ly: fy + 0.8, nocol: true, rot: 2.2 }); props.push({ k: 'dustpan', p: [x + 0.25, fy, z + 0.2], n: cn, ci, ly: fy + 0.3, nocol: true }); } } }
        void made; return;
      }
      if (prof === 'filter') {                             // two air handlers on the long axis, panels facing the room's length
        const along = r.w >= r.h, cx = r.x + r.w / 2, cz = r.y + r.h / 2;
        for (const s of [-1, 1]) { const x = along ? cx + s * r.w * 0.24 : cx, z = along ? cz : cz + s * r.h * 0.24;
          if (!nearDoor(x, z, 1.2)) put('ahu', x, fy, z, along ? [0, 1] : [1, 0], ci); }
      }
      // walls: side, inward normal, from-to along it, the wall's line, runs along x
      const walls = [['n', [0, 1], x0, x1, z0, true], ['s', [0, -1], x0, x1, z1, true], ['w', [1, 0], z0, z1, x0, false], ['e', [-1, 0], z0, z1, x1, false]];
      for (let i = walls.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [walls[i], walls[j]] = [walls[j], walls[i]]; }   // deterministic shuffle (sort with a random comparator differs between engines)
      const W = (SP && SP.P && SP.P.w) || PROF[prof === 'filter' ? 'plant' : prof], tot = Object.values(W).reduce((a, b) => a + b, 0);
      // variety: each wall group (and so each big kind) only a few times per room; a group at its cap is re-rolled
      const gN = {}, gCap = g => g === 'rack' ? (prof === 'bigstore' ? 6 : /store|food|safestore|bstore/.test(prof) ? 4 : 2) : g === 'bed' ? (prof === 'bunk' ? 8 : 4)
        : g === 'boxes' ? 3 : g === 'bench' || g === 'desk' || g === 'radio' ? 3 : g === 'filing' ? 3 : 2;
      const mustQ = SP && SP.P && SP.P.must ? [...SP.P.must] : [];   // the room's primary equipment first
      // sleeping rooms: the beds stand side by side along one wall (the longest one without a door), not scattered
      if ((prof === 'saferoom' || prof === 'bunk') && mustQ.includes('bed')) {
        const nb = mustQ.filter(g => g === 'bed').length, kind = prof === 'bunk' || rnd() < 0.95 ? 'bunk' : 'bed', f = FOOT[kind];
        const dw = w => dl.some(d => d.s === w[0]) ? 1 : 0, cand = [...walls].sort((p2, q2) => dw(p2) - dw(q2) || (q2[3] - q2[2]) - (p2[3] - p2[2]));   // walls without a door first, longest first
        // long side to the wall in a row (gap 12 cm); else heads to the wall side by side, pairs facing each other across a 0.8 m aisle
        const plan = (perp) => { for (const [, n, a, b, c, alongX] of cand) {
          const wid = perp ? f[1] : f[0], dep = perp ? f[0] : f[1], gap = perp ? 0.8 : 0.12, L = nb * wid + (nb - 1) * gap; if (b - a - 0.4 < L) continue;
          const at2 = (cu, d2) => alongX ? [cu, c + n[1] * d2] : [c + n[0] * d2, cu], span = b - a - 0.4 - L, r0 = rnd(), ax = alongX ? [1, 0] : [0, 1];
          const row = u0 => Array.from({ length: nb }, (_, i) => { const cu = u0 + wid / 2 + i * (wid + gap), [x, z] = at2(cu, dep / 2 + 0.01);
            const fn = perp ? (i % 2 ? [-ax[0], -ax[1]] : ax) : n; return [x, z, cu, fn]; });   // perp: front toward the shared aisle
          for (let k = 0, nk = Math.max(1, Math.ceil(span / 0.1)); k <= nk; k++) { const r = row(a + 0.2 + ((r0 + k / nk) % 1) * span); if (r.every(([x, z, , fn]) => fits(kind, x, z, fn, 0.3))) return { r, n, alongX, at2, perp }; }   // slid along the wall until it clears the doors
        } return null; };
        const P = plan(false) || plan(true);
        if (P) {
          for (const [x, z, cu, fn] of P.r) {
            put(kind, x, fy, z, fn, ci); const par = props.length - 1;
            if (kind === 'bunk') { const tp = PH_DIMS.bunk.tops, ax = [Math.abs(fn[1]), Math.abs(fn[0])];   // along the bunk
              for (const [lv, pr] of [[1, 0.6], [3, 0.35]]) if (rnd() < pr) { const sh = (rnd() - 0.5) * 1.2; props.push({ par, k: rnd() < 0.5 ? 'clothes' : 'tees', p: [x + ax[0] * sh, fy + tp[lv], z + ax[1] * sh], n: ax, ci, ly: fy + tp[lv] + 0.3 }); }
              if (rnd() < 0.5) { const sh = (rnd() - 0.5) * 1.2, o = f[1] / 2 + 0.16; props.push({ k: 'boots', p: [x + fn[0] * o + ax[0] * sh, fy, z + fn[1] * o + ax[1] * sh], n: fn, ci, ly: fy + 0.3, nocol: true, rot: (rnd() - 0.5) * 0.5 }); } }
          }
          for (let i = mustQ.length - 1; i >= 0; i--) if (mustQ[i] === 'bed') mustQ.splice(i, 1);
        }
      }
      let lastMust = null; const pickG = () => { lastMust = null; if (mustQ.length) { const g = mustQ.shift(); gN[g] = (gN[g] || 0) + 1; lastMust = g; return g; } for (let tries = 0; tries < 10; tries++) { let x = rnd() * tot, g = Object.keys(W)[0]; for (const [gg, w] of Object.entries(W)) { x -= w; if (x <= 0) { g = gg; break; } } if ((gN[g] || 0) < gCap(g)) { gN[g] = (gN[g] || 0) + 1; return g; } } return null; };
      let lockRun = lockRoom.test(nm) || t === 'safe' || t === 'arm' ? 1 : 0, once = new Set();
      const goods = SP && SP.P && SP.P.goods ? SP.P.goods : prof === 'food' ? SMALL.food : prof === 'safestore' || prof === 'saferoom' ? SMALL.safe : prof === 'weapons' ? SMALL.arm : prof === 'records' ? SMALL.records
        : prof === 'workshop' || prof === 'radiac' ? SMALL.work : /plant|mach|bstore/.test(prof) ? SMALL.plant : SMALL.stock;
      for (const [side, n, a, b, c, alongX] of walls) {
        if (dl.some(d => d.s === side) && rnd() < (prof === 'office' || prof === 'workshop' ? 0.4 : 0.7)) continue;   // keep the door wall mostly free
        const at = (cu, dep) => alongX ? [cu, c + n[1] * dep] : [c + n[0] * dep, cu];
        let u = a + 0.25;
        while (u < b - 0.4) {
          if (lockRun && lockRun < 5) {                    // a run of lockers side by side
            const half = 0.45, cu = u + half, [x, z] = at(cu, 0.225);
            if (cu + half <= b && fits('locker', x, z, n, 0.5)) { put('locker', x, fy, z, n, ci, { open: 1 }); u += 0.92; lockRun++; continue; }
            lockRun = lockRun >= 3 ? 0 : lockRun; u += 0.3; continue;
          }
          if (!mustQ.length && rnd() > LEAN.keep) { u += 0.8 + rnd() * 1.6; continue; }   // LEAN: about half the wall groups (clear floors to fight across)
          stockPar = undefined; let g = pickG(); if (!g) break;                   // every group used up for this room
          if ((g === 'bench' || g === 'desk' || g === 'radio') && once.has(g) && rnd() < 0.7) g = prof === 'workshop' ? 'chest' : 'filing';
          // the item(s) of the group, their width along the wall
          const one = (k, dep, ex = {}) => { const f = FOOT[k], cu = u + f[0] / 2 + 0.02, [x, z] = at(cu, dep ?? f[1] / 2 + 0.01);
            if (cu + f[0] / 2 > b || !fits(k, x, z, n, Math.max(f[0], f[1]) / 2)) return 0; put(k, x, fy, z, n, ci, ex); return f[0] + 0.05; };
          let used = 0;
          if (g === 'pipes') {                               // spare pipe lengths lying along the wall, a small stack (bottom row of 3-4, 2-3 on top)
            const L = FOOT.pipeS2[1], D = FOOT.pipeS2[0] + 0.006, nb = 3 + (rnd() < 0.5 ? 1 : 0), cu = u + L / 2 + 0.03, nt = alongX ? [1, 0] : [0, 1];
            const [x0, z0] = at(cu, nb * D / 2 + 0.02);
            if (cu + L / 2 <= b && fits('pipeS2', x0, z0, nt, L / 2)) {
              for (let i = 0; i < nb; i++) { const [x, z] = at(cu + (rnd() - 0.5) * 0.06, 0.02 + D / 2 + i * D); props.push({ k: 'pipeS2', p: [x, fy, z], n: nt, ci, ly: fy + 0.3 }); }
              for (let i = 0; i < nb - 1 - (rnd() < 0.4 ? 1 : 0); i++) { const [x, z] = at(cu + (rnd() - 0.5) * 0.06, 0.02 + D + i * D); props.push({ k: 'pipeS2', p: [x, fy + D * 0.87, z], n: nt, ci, ly: fy + 0.3 }); }
              const [xa, za] = at(cu - L / 2, 0.02), [xb, zb] = at(cu + L / 2, 0.02 + nb * D);
              rects.push({ x0: Math.min(xa, xb), z0: Math.min(za, zb), x1: Math.max(xa, xb), z1: Math.max(za, zb), ci }); cuboid(Math.min(xa, xb), fy, Math.min(za, zb), Math.max(xa, xb), fy + D * 1.9, Math.max(za, zb), [ci], 'metal');
              used = L + 0.08;
            }
          } else if (g === 'rack' || g === 'mshelf') {             // steel shelving: the worn rack or the lighter shelf unit, stocked shelf by shelf
            const f = FOOT[g], cu = u + f[0] / 2 + 0.02, [x, z] = at(cu, f[1] / 2 + 0.01);
            if (cu + f[0] / 2 <= b && fits(g, x, z, n, 0.55)) {
              put(g, x, fy, z, n, ci); stockPar = props.length - 1;
              const tops = PH_DIMS[g].tops, fill = LEAN.fill * (SP && SP.P && SP.P.fill ? SP.P.fill : prof === 'store' || prof === 'bigstore' || prof === 'bstore' ? 0.65 : 0.85);
              [0.06, ...tops].forEach((ty, i) => { const clear = i < tops.length ? tops[i] - ty - 0.04 : Math.min(0.5, H - ty - 0.1); if (clear < 0.12) return;
                // on the floor under the lowest deck only bulk goods (cartons, crates, gallons): small things are not kept on the floor
                let gl = i === 0 ? goods.filter(k => FOOT[k] && FOOT[k][2] >= 0.15) : goods; if (!gl.length) gl = ['cardboard', 'pcrate', 'bcrate'];
                stock(gl, ci, n, alongX, c, cu - f[0] / 2 + 0.03, cu + f[0] / 2 - 0.03, fy + ty, f[1] - 0.06, clear, fill); });
              used = f[0] + 0.04 + (rnd() < 0.6 ? 0 : 0.3 + rnd());
            }
          } else if (g === 'boxes') {                       // a stack of cardboard boxes, sometimes two side by side
            const nb = 1 + Math.floor(rnd() * 2);
            for (let s = 0; s < nb; s++) { const w = one('cardboard', 0.27, {}); if (!w) break;
              const last = props[props.length - 1], h = 1 + Math.floor(rnd() * 3);
              for (let k2 = 1; k2 < h; k2++) props.push({ k: 'cardboard', p: [last.p[0] + (rnd() - 0.5) * 0.05, fy + 0.322 * k2, last.p[2] + (rnd() - 0.5) * 0.05], n: [n[0] + (rnd() - 0.5) * 0.2, n[1] + (rnd() - 0.5) * 0.2], ci, ly: fy + 0.322 * k2 + 0.3 });
              rects[rects.length - 1] && (colliders[colliders.length - 1].h[1] = 0.161 * h, colliders[colliders.length - 1].c[1] = fy + 0.161 * h);
              used += w; u += w; }
            u -= used;
          } else if (g === 'pcrates') {
            const w = one('pcrate', 0.22); if (w) { const last = props[props.length - 1], h = 1 + Math.floor(rnd() * 4);
              for (let k2 = 1; k2 < h; k2++) props.push({ k: 'pcrate', p: [last.p[0], fy + 0.235 * k2, last.p[2]], n, ci, ly: fy + 0.235 * k2 + 0.3 });
              colliders[colliders.length - 1].h[1] = 0.12 * h + 0.01; colliders[colliders.length - 1].c[1] = fy + 0.12 * h; used = w; }
          } else if (g === 'drums' || g === 'drumsP') {     // two or three drums in a row, mixed
            const nd = 2 + Math.floor(rnd() * 2);
            for (let s = 0; s < nd; s++) { const k = g === 'drumsP' ? 'drumP' : ['drum', 'drum', 'drumR', 'drumP'][Math.floor(rnd() * 4)];
              const w = one(k, 0.34, { rot: rnd() * 6.28 }); if (!w) break; used += w - 0.03; u += w - 0.03; }
            u -= used;
          } else if (g === 'crateA') {
            const f = FOOT.crateA, cu = u + 0.45, [x, z] = at(cu, 0.33);
            if (cu + 0.43 <= b && fits('crateA', x, z, n, 0.55)) {
              const stack = rnd() < 0.45;
              put('crateA', x, fy, z, n, ci, { open: stack ? 0 : 1, top: stack ? 0.45 : 0 });
              if (stack) props.push({ k: rnd() < 0.5 ? 'crateC' : 'crateD', p: [x + (rnd() - 0.5) * 0.06, fy + 0.602, z + (rnd() - 0.5) * 0.06], n, ci, open: 1 });
              used = f[0] + 0.2 + rnd() * 1.2;
            }
          } else if (g === 'crateS') used = one(rnd() < 0.5 ? 'crateC' : 'crateD', 0.28, { open: 1 });
          else if (g === 'jerry') { for (let s = 0; s < 2 + Math.floor(rnd() * 3); s++) { const w = one('jerry', 0.1, { rot: (rnd() - 0.5) * 0.3 }); if (!w) break; used += w - 0.03; u += w - 0.03; } u -= used; }
                    else if (g === 'bed') {                           // bed, head against the wall; a locker-side stool sometimes
            const bk = (prof === 'bunk' && rnd() < 0.85) || (prof === 'saferoom' && rnd() < 0.95) ? 'bunk' : 'bed';   // dormitories: steel bunk beds
            used = one(bk, undefined, bk === 'bed' ? { rot: Math.PI } : {});   // the bed model's front is its head end: turned so the head is at the wall
            if (used && bk === 'bunk') {                    // someone sleeps here: folded kit on a mattress, boots on the floor by the bunk
              const last = props[props.length - 1], par = props.length - 1, tp = PH_DIMS.bunk.tops, ax = alongX ? [1, 0] : [0, 1];
              for (const [lv, pr] of [[1, 0.6], [3, 0.35]]) if (rnd() < pr) { const sh = (rnd() - 0.5) * 1.2; props.push({ par, k: rnd() < 0.5 ? 'clothes' : 'tees', p: [last.p[0] + ax[0] * sh, fy + tp[lv], last.p[2] + ax[1] * sh], n: ax, ci, ly: fy + tp[lv] + 0.3 }); }
              if (rnd() < 0.5) { const sh = (rnd() < 0.5 ? -1 : 1) * 0.55, dep = FOOT.bunk[1] + 0.16; const [bx, bz] = at(u + FOOT.bunk[0] / 2 + 0.02 + sh, dep); props.push({ k: 'boots', p: [bx, fy, bz], n, ci, ly: fy + 0.3, nocol: true, rot: (rnd() - 0.5) * 0.5 }); }
            }
            if (used && rnd() < 0.4) { const last = props[props.length - 1], par = props.length - 1; props.push({ par, k: prof === 'morgue' ? (rnd() < 0.5 ? 'medbox' : 'medtape') : ['medbox', 'torch', 'binoculars', 'specs', 'mthermos'][Math.floor(rnd() * 5)], p: [last.p[0], fy + (bk === 'bunk' ? PH_DIMS.bunk.tops[1] : 0.45), last.p[2]], n, ci, ly: fy + 0.9, nocol: true }); }
          } else if (g === 'desk' && SP && SP.P && SP.P.store) {   // a furniture store: desks put away against the wall, cartons on them, no chair at them
            const f = FOOT.desk, cu = u + f[0] / 2 + 0.02, [x, z] = at(cu, f[1] / 2 + 0.01);
            if (cu + f[0] / 2 <= b && fits('desk', x, z, n, 1.0)) { put('desk', x, fy, z, n, ci); const dk = props.length - 1, ty = fy + PH_DIMS.desk.tops.at(-1);
              for (let i = 0; i < 1 + Math.floor(rnd() * 2); i++) { const [xx, zz] = at(cu + (i - 0.5) * 0.55 + (rnd() - 0.5) * 0.1, f[1] / 2); props.push({ k: 'cardboard', p: [xx, ty, zz], n, ci, ly: ty + 0.3, par: dk, rot: (rnd() - 0.5) * 0.3 }); }
              used = f[0] + 0.05; }
          } else if (g === 'desk' || g === 'bench' || g === 'radio') {   // desk / workbench: chair or stool in front, things on the top
            const f = FOOT.desk, cu = u + f[0] / 2 + 0.02, [x, z] = at(cu, f[1] / 2 + 0.01), [cx2, cz2] = at(cu + (rnd() - 0.5) * 0.4, f[1] + 0.42);
            if (cu + f[0] / 2 <= b && fits('desk', x, z, n, 1.0) && fits(g === 'bench' ? 'stool' : 'chair', cx2, cz2, n, 0.3)) {
              put('desk', x, fy, z, n, ci); once.add(g); const dk = props.length - 1;
              const ty = fy + PH_DIMS.desk.tops.at(-1), on = (k, du, dd, ex = {}) => { const [xx, zz] = at(cu + du, f[1] / 2 + 0.01 + dd); props.push(Object.assign({ k, p: [xx, ty, zz], n, ci, ly: ty + 0.3, par: dk }, ex)); };
              const jt = () => ({ rot: (rnd() - 0.5) * 0.8 });
              if (g === 'bench') { on('vice', -0.55, 0.36); on('toolbox', 0.45, -0.15, { n: [n[0] * 0.9 + n[1] * 0.4, n[1] * 0.9 - n[0] * 0.4] }); on('meter', 0.05, -0.2); if (rnd() < 0.7) on('wrench', -0.15, 0.2);
                if (rnd() < 0.6) on('oiltin', 0.85, -0.2, jt()); if (rnd() < 0.5) on('cleantin', 0.75, 0.1, jt());
                const bx = [['screwdrivers', 0.3], ['tape', 0.3], ['hacksaw', 0.25], ['awrench', 0.3], ['cwrench', 0.3], ['lube', 0.35], ['oilcan', 0.3], ['magnifier', 0.15]];
                let du = -0.95; for (const [k, pr] of bx) if (rnd() < pr && du < -0.25) { on(k, du, 0.25 + rnd() * 0.08, jt()); du += 0.18; }
                if (rnd() < 0.55) on('pipelamp', -0.85, -0.18, { rot: 0.4 + rnd() * 0.5 }); }
              else if (g === 'radio') { on('radio', -0.2, -0.12); if (prof === 'radiac' && rnd() < 0.6) on('instrument', 0.55, -0.12); else on('meter', 0.55, 0); if (rnd() < 0.6) on('torch', 0.8, 0.15);
                if (prof === 'radiac' && rnd() < 0.4) on('clipboard', 0.25, 0.15, jt());
                if (prof === 'radiac' && rnd() < 0.35) on('circuit', -0.75, -0.08, jt()); if (rnd() < 0.25) on('magnifier', 0.1, 0.22, jt()); if (prof === 'radiac' && rnd() < 0.25) on('bunsen', -0.75, -0.15); }
              else { if (rnd() < 0.5) on('medbox', 0.55, -0.1); if (rnd() < 0.4) on('torch', -0.7, 0.05); if (rnd() < 0.4) on('gallon', 0.85, -0.25);
                if (rnd() < 0.6) on('clipboard', -0.1, 0.12, jt()); if (rnd() < 0.5) on('binder', -0.55, -0.15, jt()); if (rnd() < 0.4) on('stapler', 0.3, 0.05, jt());
                if (rnd() < 0.35) on(rnd() < 0.5 ? 'thermos' : 'mthermos', 0.75, -0.2); if (rnd() < 0.3) on(rnd() < 0.6 ? 'cigs' : 'cigcase', 0.15, -0.2, jt());
                if (rnd() < 0.25) on('specs', -0.3, 0.2, jt()); if (rnd() < 0.3) on('pipelamp', -0.8, -0.2, { rot: 0.5 + rnd() * 0.4 }); else if (rnd() < 0.15) on('kettle', -0.75, -0.15, jt()); }
              put(g === 'bench' ? 'stool' : 'chair', cx2, fy, cz2, [-n[0], -n[1]], ci, { rot: (rnd() - 0.5) * 0.6 });
              used = f[0] + 0.3;
            }
          } else if (g === 'gas') {                         // two or three gas cylinders
            const nd = 2 + Math.floor(rnd() * 2);
            for (let s2 = 0; s2 < nd; s2++) { const w = one(rnd() < 0.6 ? 'propane' : 'lpg', 0.22, { rot: rnd() * 6.28 }); if (!w) break; used += w - 0.04; u += w - 0.04; }
            u -= used;
          } else if (g === 'cement') {                      // a stack of cement bags
            used = one('cement', undefined, { rot: (rnd() - 0.5) * 0.3 }); if (used) { const last = props[props.length - 1], h = 1 + Math.floor(rnd() * 4);
              for (let k2 = 1; k2 < h; k2++) props.push({ k: 'cement', p: [last.p[0] + (rnd() - 0.5) * 0.06, fy + 0.15 * k2, last.p[2] + (rnd() - 0.5) * 0.06], n: [n[0] + (rnd() - 0.5) * 0.3, n[1] + (rnd() - 0.5) * 0.3], ci, ly: fy + 0.15 * k2 + 0.3 });
              colliders[colliders.length - 1].h[1] = 0.09 * h + 0.01; colliders[colliders.length - 1].c[1] = fy + 0.09 * h; }
          } else if (g === 'bookshelf') {                   // worn wooden bookshelf, stocked shelf by shelf (binders, boxes...)
            const f = FOOT.bookshelf, cu = u + f[0] / 2 + 0.02, [x, z] = at(cu, f[1] / 2 + 0.01);
            if (cu + f[0] / 2 <= b && fits('bookshelf', x, z, n, 0.6)) { put('bookshelf', x, fy, z, n, ci); stockPar = props.length - 1;
              const tops = PH_DIMS.bookshelf.tops, gl = SP && SP.P && SP.P.goods ? SP.P.goods : prof === 'records' || prof === 'office' ? SMALL.records : SMALL.safe;
              tops.slice(0, -1).forEach((ty, i) => { const clear = tops[i + 1] - ty - 0.05; if (clear < 0.12) return;
                stock(gl, ci, n, alongX, c, cu - f[0] / 2 + 0.06, cu + f[0] / 2 - 0.06, fy + ty, f[1] - 0.1, clear, 0.6); });
              used = f[0] + 0.05; }
          } else if (g === 'bcrates') {                     // milk crates, two kinds, stacked 1-3 high
            const k = rnd() < 0.5 ? 'bcrate' : 'pcrate3', w = one(k, undefined, { rot: (rnd() - 0.5) * 0.2 });
            if (w) { const last = props[props.length - 1], hh = PH_DIMS[k].s[1] - 0.01, h = 1 + Math.floor(rnd() * 3);
              for (let k2 = 1; k2 < h; k2++) props.push({ k, p: [last.p[0] + (rnd() - 0.5) * 0.03, fy + hh * k2, last.p[2] + (rnd() - 0.5) * 0.03], n: [n[0] + (rnd() - 0.5) * 0.12, n[1] + (rnd() - 0.5) * 0.12], ci, ly: fy + hh * k2 + 0.3 });
              colliders[colliders.length - 1].h[1] = hh * h / 2 + 0.01; colliders[colliders.length - 1].c[1] = fy + hh * h / 2; used = w; }
          } else if (g === 'mjerry') { for (let s = 0; s < 1 + Math.floor(rnd() * 3); s++) { const w = one('mjerry', undefined, { rot: (rnd() - 0.5) * 0.25 }); if (!w) break; used += w - 0.03; u += w - 0.03; } u -= used;
          } else if (g === 'scart') {                       // steel storage cart, things on its shelves
            used = one('scart', undefined, { rot: (rnd() - 0.5) * 0.15 });
            if (used) { stockPar = props.length - 1; const last = props[props.length - 1], tops = PH_DIMS.scart.tops, gl = SP && SP.P && SP.P.goods ? SP.P.goods : prof === 'workshop' ? SMALL.work : SMALL.plant, cu = u + FOOT.scart[0] / 2 + 0.02;
              [tops.at(-2), tops.at(-1)].forEach((ty, i) => stock(gl, ci, n, alongX, c, cu - 0.7, cu + 0.7, fy + ty, FOOT.scart[1] - 0.15, i ? 0.5 : tops.at(-1) - tops.at(-2) - 0.05, 0.5)); void last; }
          } else if (g === 'wet') { used = one('wetsign', 0.25, { rot: (rnd() - 0.5) * 1.2 }); if (!used) used = 0.3; }
          else if (g === 'mcrate') used = one('mcrate', 0.5);
          else if (g === 'cabinet' && SP && SP.P && SP.P.goods) {   // dresser + open hutch: the room's goods on the counter and the hutch shelves
            const f = FOOT.cabinet, cu = u + f[0] / 2 + 0.02; used = one('cabinet');
            if (used) { stockPar = props.length - 1; const u0 = cu - f[0] / 2 + 0.06, u1 = cu + f[0] / 2 - 0.06;
              stock(SP.P.goods, ci, n, alongX, c, u0, u1, fy + 0.92, 0.55, 0.6, 0.55);
              for (const [ty, clr] of [[1.58, 0.3], [1.9, 0.26]]) stock(SP.P.goods, ci, n, alongX, c, u0, u1, fy + ty, 0.3, clr, 0.8); } }
          else if (g === 'mop') used = one(rnd() < 0.2 ? 'broom' : 'mop');   // now and then a broom stands in for the mop
          else used = FOOT[g] ? one(g, undefined, g === 'bin' || g === 'tub' || g === 'boots' || g === 'welder' ? { rot: (rnd() - 0.5) * 0.4 } : {}) : 0;
          if (!used && lastMust) { mustQ.unshift(lastMust); gN[lastMust]--; lastMust = null; }   // primary equipment that did not fit here: try the next spot / wall
          u += used ? used + rnd() * (prof === 'mach' || prof === 'plant' ? 2.8 : 1.2) : 0.35 + rnd() * 0.5;
        }
      }
      // on the walls: a clock in offices, a breaker board in plant rooms / workshop, a gas mask in the saferoom, a return-air grille
      const wallItem = (k, y, along = 0.5) => { for (const w of walls) { const [side, n, a, b, c, alongX] = w; if (dl.some(d => d.s === side)) continue;
        for (let tries = 0; tries < 14; tries++) { const cu = a + 0.5 + (b - a - 1) * (tries < 6 ? along + (rnd() - 0.5) * 0.6 : rnd()), x = alongX ? cu : c - n[0] * 0.016, z = alongX ? c - n[1] * 0.016 : cu;
          if (nearDoor(x, z, 0.2) || props.some(q => q.ci === ci && q.wall && Math.hypot(q.p[0] - x, q.p[2] - z) < 0.8)) continue;
          // never behind / inside a floor item standing at that height (rack, cart, tank, locker)
          const fw = FOOT[k] || [0.4, 0.15, 0.4], hw = (alongX ? fw[0] : fw[1]) / 2 + 0.05, hd = (alongX ? fw[1] : fw[0]) / 2 + 0.05, cx = x + n[0] * fw[1] / 2, cz = z + n[1] * fw[1] / 2;
          if (props.some(q => { if (q.ci !== ci || q.wall || q.nocol) return false; const g = FOOT[q.k]; if (!g || q.p[1] > fy + y + fw[2] || q.p[1] + g[2] < fy + y) return false;
            const qa = Math.abs(q.n[0]) > Math.abs(q.n[1]), qx = (qa ? g[1] : g[0]) / 2, qz = (qa ? g[0] : g[1]) / 2;
            return Math.abs(q.p[0] - cx) < qx + (alongX ? hw : hd) && Math.abs(q.p[2] - cz) < qz + (alongX ? hd : hw); })) continue;
          props.push({ k, p: [x, fy + y, z], n, ci, wall: true, ly: fy + y + 0.2 }); return; } } };
      if (prof === 'office' || prof === 'radiac' || prof === 'saferoom' || prof === 'workshop') wallItem('clock', Math.min(2.1, H - 0.45));
      if (/plant|mach|workshop|bstore/.test(prof)) wallItem('panel', 1.15, 0.3);
      if (prof === 'saferoom' || prof === 'weapons') wallItem('gasmask', 1.45, 0.7);
      if (SP && SP.P && SP.P.wall) for (const [k, y] of SP.P.wall) wallItem(k, y, 0.3 + 0.4 * rnd());   // the purpose's wall equipment
      if (prof === 'saferoom' || prof === 'workshop' || prof === 'morgue') for (const w of walls) { const [side, n, a, b, c, alongX] = w; if (dl.some(d => d.s === side)) continue;
        let ok = false; for (let tries = 0; tries < 8 && !ok; tries++) ok = hang('sink', a + 0.5 + (b - a - 1) * rnd(), c, n, alongX, 0.45); if (ok) break; }
      { const side = walls.find(w => !dl.some(d => d.s === w[0])) || walls[0], [, n, a, b, c, alongX] = side, cu = (a + b) / 2 + (rnd() - 0.5) * (b - a) * 0.4;
        props.push({ k: 'vent', p: alongX ? [cu, fy + 2.25, c - n[1] * 0.02] : [c - n[0] * 0.02, fy + 2.25, cu], n, ci, wall: true }); }   // return-air grille high on a wall
      if (/plant|mach/.test(prof) && rnd() < 0.5) { const x = r.x + r.w * (0.3 + rnd() * 0.4), z = r.y + r.h * (0.3 + rnd() * 0.4);   // a drain cover flush in the floor
        if (!nearDoor(x, z, 0.4) && !hit(x - 0.36, z - 0.36, x + 0.36, z + 0.36, ci, fy, 0.1)) { props.push({ k: 'manhole', p: [x, fy - 0.06, z], n: [Math.cos(rnd() * 6.28), Math.sin(rnd() * 6.28)], ci, nocol: true, ly: fy + 0.2 }); rects.push({ x0: x - 0.36, z0: z - 0.36, x1: x + 0.36, z1: z + 0.36, ci }); } }
      if (key === 'b' && rnd() < 0.5) { const w = walls[0], [, n, a, b, c, alongX] = w, cu = a + (b - a) * (0.2 + rnd() * 0.6), x = alongX ? cu : c + n[0] * 0.6, z = alongX ? c + n[1] * 0.6 : cu;
        if (!nearDoor(x, z, 0) && !hit(x - 0.2, z - 0.2, x + 0.2, z + 0.2, ci, fy, 0.6)) props.push({ k: rnd() < 0.5 ? 'wetsign' : 'boots', p: [x, fy, z], n: [n[0] + rnd() - 0.5, n[1] + rnd() - 0.5], ci }); }
    });
    // production rules (zc-settle.mjs): everything stands exactly on the floor or a shelf / desk / lid, not off its edge,
    // and nothing intersects another prop
    const TOPS = { crateA: [FOOT.crateA[2]], crateC: [FOOT.crateC[2]], crateD: [FOOT.crateD[2]] };
    for (const [k, d] of Object.entries(PH_DIMS)) TOPS[k] = d.tops;
    const st = settleProps(props, { foot: FOOT, tops: TOPS, floorAt: (x, z) => y0 + outY(x, z), colliders });
    for (let pass = 0; pass < 6; pass++) { const s2 = settleProps(props, { foot: FOOT, tops: TOPS, floorAt: (x, z) => y0 + outY(x, z), colliders }); if (!s2.shifted && !s2.snapped && !s2.dropped) break; }   // more passes: a pile one item settled onto can shift the next
    for (let it = 0; it < 6; it++) { const cp = JSON.parse(JSON.stringify(props)), s3 = settleProps(cp, { foot: FOOT, tops: TOPS, floorAt: (x, z) => y0 + outY(x, z) });   // anything still moving (a pair that keeps swapping, a pile over it): left out
      if (!(s3.shifted || s3.snapped) || s3.dropped || cp.length !== props.length) break;
      for (let i = props.length - 1; i >= 0; i--) if (s3.movedI.has(i) && !props.some((o) => o.par === i)) { props.splice(i, 1); for (const o of props) if (o.par > i) o.par--; } }
    settleCheck = settleProps(JSON.parse(JSON.stringify(props)), { foot: FOOT, tops: TOPS, floorAt: (x, z) => y0 + outY(x, z) });   // a second pass must find nothing (test.mjs)
    settleLists.push([key, st.list]); if (st.dropped || st.snapped || st.shifted) settleLog.push(`${key}: ${st.snapped} snapped, ${st.shifted} slid onto their shelf, ${st.dropped} left out` + (st.list.length ? ' (' + st.list.slice(0, 6).map(w => w[1] + ': ' + w[0]).join(', ') + (st.list.length > 6 ? ', ...' : '') + ')' : ''));
  }
  for (const q of props) { const s = SCRAP[q.k]; if (s) { q.mat = MAT[s.m]; q.pick = s.pick; } }   // recycling: material ID (zc-scrap.mjs), pickup or not
  return { key, title: F.title, y0, top, bottom, rep, lights, props, settleCheck, signs, S, rooms, cells, portals, colliders, doors, marks, nStair0, liftI, wallSegs,
    unhit: openings.filter(p => !p.hit).map(p => p.kind + ':' + (p.room >= 0 ? rooms[p.room].n : '?')) };
}

// ---------------------------------------------------------------- whole complex
export function buildComplex() {
  const levels = FLOORS.map((_, L) => buildLevel(L));
  // global cell ids
  let base = 0; for (const lv of levels) { lv.base = base; base += lv.cells.length; }
  const N = base, adj = Array.from({ length: N }, () => new Set()), portals = [];
  const gid = (lv, i) => (i >= 0 ? lv.base + i : -1);
  levels.forEach((lv, L) => {
    lv.S.adj.forEach((s, i) => s.forEach(j => adj[gid(lv, i)].add(gid(lv, j))));
    for (const p of lv.portals) { const g = { ...p, a: gid(lv, p.a), b: gid(lv, p.b), L }; portals.push(g); p.g = portals.length - 1; }
    for (const d of lv.doors) d.portal = d.portal >= 0 ? lv.portals[d.portal].g : -1;
  });
  // vertical links: stair shafts and floor voids
  for (let L = 0; L + 1 < levels.length; L++) {
    const up = levels[L], dn = levels[L + 1];
    CORE.stairs.forEach((s, k) => {
      const f = stairFrame(s), a = gid(up, up.nStair0 + k), b = gid(dn, dn.nStair0 + k), y = up.y0, r = f.rect(f.la, 0, f.L, f.Wd);
      portals.push({ a, b, q: [[r[0], y, r[1]], [r[2], y, r[1]], [r[2], y, r[3]], [r[0], y, r[3]]], kind: 'shaft', always: true, L });
      adj[a].add(b); adj[b].add(a);
    });
    for (const v of FLOORS[L].voids) {
      const cx = v[0] + v[2] / 2, cy = v[1] + v[3] / 2, a = gid(up, up.S.cellAt(cx, cy)), b = gid(dn, dn.S.cellAt(cx, cy)), y = up.y0;
      portals.push({ a, b, q: [[v[0], y, v[1]], [v[0] + v[2], y, v[1]], [v[0] + v[2], y, v[1] + v[3]], [v[0], y, v[1] + v[3]]], kind: 'void', always: true, L });
      adj[a].add(b); adj[b].add(a);
    }
  }
  const cellLevel = new Int16Array(N); levels.forEach((lv, L) => { for (let i = 0; i < lv.cells.length; i++) cellLevel[lv.base + i] = L; });
  const portalsOf = Array.from({ length: N }, () => []);
  portals.forEach((p, i) => { if (p.a >= 0) portalsOf[p.a].push(i); if (p.b >= 0) portalsOf[p.b].push(i); });
  return { levels, N, adj, portals, portalsOf, cellLevel, gid };
}

// Loaded / prefetch sets across levels (brief §9: your cell + one door; prefetch one more)
export function loadSetsG(cx, g) {
  const now = new Set([g, ...cx.adj[g]]), pre = new Set(now);
  for (const j of now) for (const k of cx.adj[j]) pre.add(k);
  return { now, pre };
}

// Which level a world height is on (feet height).
export function levelAtY(y) {
  let best = FLOORS.length - 1;
  for (let L = FLOORS.length - 1; L >= 0; L--) if (y >= LEVEL_Y[FLOORS[L].key] - 0.35) best = L;
  return best;
}
