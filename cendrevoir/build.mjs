// Cendrevoir step 1: plan.mjs -> blockout geometry (per material, per 80 x 100 m chunk) and colliders.
// buildTown(THREE) runs in the browser and in Node (tests). Geometry is non-indexed triangle soup with
// world-space UVs, so every surface gets the same texel density (pixel rule: 32 texels per metre).
// Every face is written with the direction it must face; Acc.tri flips the winding when needed.
import { buildLanes } from './lanes.mjs';
import { buildUp, upCell } from './upland.mjs';
import { buildCastleNear } from './castle.mjs';
import { buildVillageNear } from './hautval.mjs';
import { buildOratory } from './hvoratory.mjs';
import { buildMill } from './moulin.mjs';
import { buildFerme } from './ferme-build.mjs';
import { layoutFacades } from './facade-plan.mjs';
import { layoutStreet } from './street-plan.mjs';
import { FIR } from './advent.mjs';
import * as P from './plan.mjs';
import { buildChurch } from './church.mjs';
import { buildNave } from './nave.mjs';
import { buildHouses } from './kit.mjs';
import { buildInterior } from './interior.mjs';
import { EDGE, GATE, POSTERN, TOWGATE, RING, rimR, towY, buildLand, groundY } from './outland.mjs';
import { landColliders, layoutLand } from './outlay.mjs';
import { boxHole, dressDoor } from './gatehouse.mjs';
import { WY, buildWallWalk, clearOfStairs, crowned, taken } from './wallwalk.mjs';
import { pickCellars, dugAt } from './cellars-plan.mjs';
import { cellarColliders } from './cellar-build.mjs';
import { openRoofs } from './terraces.mjs';
import { openBalconies, bistroSeats } from './perches.mjs';
import { pickUppers, designUppers, windowTable } from './uppers.mjs';

const { CANAL, BRIDGES, BRIDGE, STAIRS, STAIR, TOWN, PARK, PARK_STAIR, FEATURES } = P;

// metres per texture repeat; the canvases in tex.mjs are 32 px per metre
export const TILE = { dressed: 2, oakdoor: 2, i_floor: 1, i_terra: 1, i_tile: 1, i_boards: 2, i_flags: 2, i_ashlar: 4, i_stain: 2, i_damier: 0.66, i_mosaic: 1, i_wall: 2, i_wood: 2, i_oak: 2, i_zinc: 2, i_plain: 1, glazing: 2, setts: 2, flags: 2, grass: 2, garden: 2, straw: 1, i_straw: 1, wharf: 2, brick: 2, quay: 2, stone: 4, plaster: 2, roof: 2, door: 2, metal: 2, wood: 2, bed: 4, water: 4, far: 8, hills: 64, vines: 64, sandstone: 4, gres: 3.4, glaze: 3.75, glass: 2, louvre: 1, openwork: 2 };

const CHUNK_W = 80, CHUNK_D = 100;
export function chunkOf(x, z) {
  if (x < TOWN.x0 - 2 || x > TOWN.x1 + 2 || z < TOWN.z0 - 2 || z > TOWN.z1 + 2) return 'far';
  const i = Math.min(2, Math.max(0, Math.floor((x - TOWN.x0) / CHUNK_W))), j = Math.min(2, Math.max(0, Math.floor((z - TOWN.z0) / CHUNK_D)));
  return `${i}${j}`;
}

// colours are given in sRGB hex; vertex colours are linear
export function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }
const STONE1 = [0.62, 0.59, 0.53], RAMP = [0.66, 0.61, 0.53];           // worn steps; the town wall's old limestone (pure white blinded you in the sun beside its own brown merlons)
const WHITE = [1, 1, 1], UP = [0, 1, 0], DOWN = [0, -1, 0];

P.OUT.y = (x, z) => groundY(x, z);                                                         // the ground you stand on outside the walls

// ---------------------------------------------------------------- triangle accumulator
export class Acc {
  constructor() { this.parts = new Map(); this.tris = 0; this.rub = 1; }                      // rub: smaller stones on 'stone' while a cottage or a garden wall is built (coursed rubble, not ashlar)
  bucket(mat, key) { const o = this._o; if (o && o.mat === mat && o.chunk === key && this._p === this.parts && this._n === this.parts.size) return o; const k = mat + '|' + key; let b = this.parts.get(k); if (!b) this.parts.set(k, b = { mat, chunk: key, p: [], n: [], u: [], c: [] }); this._o = b; this._p = this.parts; this._n = this.parts.size; return b; }
  // one flat triangle; `face` = the direction it must face (winding flipped to match)
  tri(mat, a, b, c, col = WHITE, face = null, chunk = null) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    const B = this.bucket(mat, chunk ?? chunkOf((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3)), T = (TILE[mat] || 2) / (mat === 'stone' ? this.rub : 1), up = mat === 'timber' && Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]) > 1.5 * Math.max(Math.abs(ux), Math.abs(vx), Math.abs(uz), Math.abs(vz));   // the grain of a post runs up it
    const flat = Math.abs(ny) > 0.92; let hx = 0, hz = 0, sx = 0, sy = 0, sz = 0, sl = 1;                       // uvOf() for all three corners at once
    if (!flat) { hx = -nz; hz = nx; const hl = Math.hypot(hx, hz); hx /= hl; hz /= hl; sx = ny * hz; sy = nz * hx - nx * hz; sz = -ny * hx; sl = Math.hypot(sx, sy, sz); }
    for (let i = 0; i < 3; i++) { const v = i === 0 ? a : i === 1 ? b : c, s = flat ? v[0] : v[0] * hx + v[2] * hz, t = flat ? v[2] : (v[0] * sx + v[1] * sy + v[2] * sz) / sl;
      B.p.push(v[0], v[1], v[2]); B.n.push(nx, ny, nz); if (up) B.u.push(t / T, s / T); else B.u.push(s / T, t / T); this.col(B, col, v, nx, ny, nz); }
    this.tris++;
  }
  // a triangle with smooth per-vertex normals (rolling ground); texture coordinates from its face as tri() does
  triN(mat, a, b, c, na, nb, nc, col = WHITE) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (ny < 0) { let t = b; b = c; c = t; t = nb; nb = nc; nc = t; nx = -nx; ny = -ny; nz = -nz; }
    const B = this.bucket(mat, chunkOf((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3)), T = TILE[mat] || 2;
    for (const [v, n] of [[a, na], [b, nb], [c, nc]]) { B.p.push(v[0], v[1], v[2]); B.n.push(n[0], n[1], n[2]); const [s, t] = uvOf(v, nx, ny, nz); B.u.push(s / T, t / T); this.col(B, col, v, n[0], n[1], n[2]); }
    this.tris++;
  }
  // vertex colour; with a `shade` hook set (interiors: baked light) the colour is lit per vertex
  col(B, col, v, nx, ny, nz) { if (this.shade) { const k = this.lit(v, nx, ny, nz); B.c.push(col[0] * k[0], col[1] * k[1], col[2] * k[2]); } else B.c.push(col[0], col[1], col[2]); }
  // the light on a corner: a quad's second triangle asks again for two of the first one's
  lit(v, nx, ny, nz) { const L = this._l ??= [[], [], [], []]; for (let i = 0; i < 4; i++) { const e = L[i]; if (e[0] === v && e[1] === v[0] && e[2] === v[1] && e[3] === v[2] && Math.abs(e[4] - nx) < 1e-9 && Math.abs(e[5] - ny) < 1e-9 && Math.abs(e[6] - nz) < 1e-9 && e[8] === this.shade) return e[7]; }
    const e = L[this._i = ((this._i ?? 0) + 1) & 3]; e[0] = v; e[1] = v[0]; e[2] = v[1]; e[3] = v[2]; e[4] = nx; e[5] = ny; e[6] = nz; e[8] = this.shade; return e[7] = this.shade(v, nx, ny, nz); }
  quad(mat, a, b, c, d, col, face, chunk) { this.tri(mat, a, b, c, col, face, chunk); this.tri(mat, a, c, d, col, face, chunk); }
  // a triangle with given texture coordinates (atlas parts: the house kit)
  triUV(mat, a, b, c, ta, tb, tc, col = WHITE, face = null, chunk = null) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { let t = b; b = c; c = t; t = tb; tb = tc; tc = t; nx = -nx; ny = -ny; nz = -nz; }
    const B = this.bucket(mat, chunk ?? chunkOf((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3));
    for (const [v, t] of [[a, ta], [b, tb], [c, tc]]) { B.p.push(v[0], v[1], v[2]); B.n.push(nx, ny, nz); B.u.push(t[0], t[1]); this.col(B, col, v, nx, ny, nz); }
    this.tris++;
  }
}
// world-space UV: floors (x, z); walls (along the wall, y); slopes (along the ridge, up the slope)
export function uvOf(v, nx, ny, nz) {
  if (Math.abs(ny) > 0.92) return [v[0], v[2]];
  let hx = -nz, hz = nx; const hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
  const sx = ny * hz, sy = nz * hx - nx * hz, sz = -ny * hx, sl = Math.hypot(sx, sy, sz);
  return [v[0] * hx + v[2] * hz, (v[0] * sx + v[1] * sy + v[2] * sz) / sl];
}

// oriented box: centre (x, z), unit u = (ux, uz), n = (-uz, ux); half sizes hw (u), hd (n); y0..y1
// faces: t top, b bottom, s (-n), n (+n), w (-u), e (+u)
const HK = { abox: (...a) => abox(...a) };                                    // (for gatehouse.mjs)
function obox(A, mat, x, z, ux, uz, hw, hd, y0, y1, col = WHITE, faces = 'tnsew') {
  const nx = -uz, nz = ux, Q = (a, b, y) => [x + ux * a + nx * b, y, z + uz * a + nz * b];
  if (faces.includes('t')) A.quad(mat, Q(-hw, -hd, y1), Q(-hw, hd, y1), Q(hw, hd, y1), Q(hw, -hd, y1), col, UP);
  if (faces.includes('b')) A.quad(mat, Q(-hw, -hd, y0), Q(-hw, hd, y0), Q(hw, hd, y0), Q(hw, -hd, y0), col, DOWN);
  if (faces.includes('s')) A.quad(mat, Q(-hw, -hd, y0), Q(-hw, -hd, y1), Q(hw, -hd, y1), Q(hw, -hd, y0), col, [-nx, 0, -nz]);
  if (faces.includes('n')) A.quad(mat, Q(-hw, hd, y0), Q(-hw, hd, y1), Q(hw, hd, y1), Q(hw, hd, y0), col, [nx, 0, nz]);
  if (faces.includes('w')) A.quad(mat, Q(-hw, -hd, y0), Q(-hw, -hd, y1), Q(-hw, hd, y1), Q(-hw, hd, y0), col, [-ux, 0, -uz]);
  if (faces.includes('e')) A.quad(mat, Q(hw, -hd, y0), Q(hw, -hd, y1), Q(hw, hd, y1), Q(hw, hd, y0), col, [ux, 0, uz]);
}
const abox = (A, mat, x0, z0, x1, z1, y0, y1, col, faces) => obox(A, mat, (x0 + x1) / 2, (z0 + z1) / 2, 1, 0, (x1 - x0) / 2, (z1 - z0) / 2, y0, y1, col, faces);

// ---------------------------------------------------------------- colliders (plain data; index.html makes the Rapier bodies)
// { t: 'box', c: [x, y, z], h: [hx, hy, hz], yaw } | { t: 'mesh', v, i } | { t: 'cyl', c, r, hh }
function colBox(list, x, z, ux, uz, hw, hd, y0, y1, tag) { list.push({ t: 'box', c: [x, (y0 + y1) / 2, z], h: [hw, (y1 - y0) / 2, hd], yaw: Math.atan2(-uz, ux), tag }); }
const colABox = (list, x0, z0, x1, z1, y0, y1, tag) => colBox(list, (x0 + x1) / 2, (z0 + z1) / 2, 1, 0, (x1 - x0) / 2, (z1 - z0) / 2, y0, y1, tag);

// ---------------------------------------------------------------- ground (0.5 m raster of surfaces, greedy quads)
const SURF = { none: 0, setts: 1, flags: 2, grass: 3, garden: 4, yard: 5, lane: 6 }, SURF_NAME = ['', 'setts', 'flags', 'grass', 'garden', 'grass', 'grass'];   // lane: under a slanting way (its setts are a ribbon over it)   // yard: grass behind the houses (gardens), not a space
const inCanal = (x, z) => Math.abs(z) < (x < CANAL.wharfX[1] ? CANAL.wharf : CANAL.water);
const inParkMesh = (x, z) => x > PARK.x0 && x < PARK.x1 && z > PARK.z0 - 1.2 && z < PARK.z1;
function surfaceAt(x, z, plots, ways = P.WAYS) {
  if (inParkMesh(x, z) || inCanal(x, z)) return SURF.none;
  if (x >= CANAL.wharfX[1] && Math.abs(z) < CANAL.wharf) return SURF.setts;          // the lockside: the quays come down to the chamber's coping
  { let n = 0; for (const p of plots) if (p.church) { if (P.inObb(p, x, z, -0.2)) return SURF.none; if (P.inObb(p, x, z, 0.3)) n++; } if (n > 1) return SURF.none; }   // ... and the seams where two of its parts meet   // the church has its own floor inside (nave.mjs): no paving under it to z-fight
  for (const s of P.SPACES) if (s.kind !== 'park' && P.inRect(s.rect, x, z)) return SURF[s.surface];
  for (const w of ways) if (P.inWay(w, x, z)) return slantOnly(w, x, z) ? SURF.lane : SURF.setts;
  for (const p of plots) if (P.inObb(p, x, z, 0.3)) return dugAt(CAVES, x, z) ? SURF.none : SURF.setts;      // under buildings (hidden)
  return SURF.yard;                                                        // yards and gardens
}
// a way's slanting segments: their setts are drawn as a ribbon along the line (on a 0.5 m grid the edge would step)
const slanted = (a, b) => Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6;
function slantOnly(w, x, z) {
  if (!w.pts.some((p, i) => i && slanted(w.pts[i - 1], p))) return false;
  for (let i = 0; i + 1 < w.pts.length; i++) if (!slanted(w.pts[i], w.pts[i + 1]) && P.inWay({ w: w.w, pts: [w.pts[i], w.pts[i + 1]] }, x, z)) return false;
  return true;
}
function buildLaneRibbons(A) {
  const up = (a, b, c) => ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0 ? A.tri('setts', a, b, c, WHITE, UP) : A.tri('setts', a, c, b, WHITE, UP));
  const Y = 0.004;
  for (const w of P.WAYS) {
    const r = w.w / 2, pts = w.pts;
    if (!pts.some((p, i) => i && slanted(pts[i - 1], p))) continue;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L * r, nz = (bx - ax) / L * r;
      const q = [[ax + nx, Y, az + nz], [bx + nx, Y, bz + nz], [bx - nx, Y, bz - nz], [ax - nx, Y, az - nz]];
      up(q[0], q[1], q[2]); up(q[0], q[2], q[3]);
      if (i > 0) for (let k = 0; k < 16; k++) { const a0 = k / 16 * 2 * Math.PI, a1 = (k + 1) / 16 * 2 * Math.PI;      // the round joint
        up([ax, Y, az], [ax + r * Math.cos(a0), Y, az + r * Math.sin(a0)], [ax + r * Math.cos(a1), Y, az + r * Math.sin(a1)]); }
    }
  }
}
let SURF_OUT = null;
function buildGround(A, plots) {
  const C = 0.5, NX = Math.round((TOWN.x1 - TOWN.x0) / C), NZ = Math.round((TOWN.z1 - TOWN.z0) / C), g = new Uint8Array(NX * NZ);
  // only the plots, squares and ways of a cell's own 16 m tile are asked
  const BT = 32, box = (p, e) => { const a = Math.abs(p.ux) * p.hw + Math.abs(p.uz) * p.hd + e, b = Math.abs(p.uz) * p.hw + Math.abs(p.ux) * p.hd + e; return [p.cx - a, p.cz - b, p.cx + a, p.cz + b]; };
  const PB = plots.map(p => box(p, 0.4)), WB = P.WAYS.map(w => { const e = w.w / 2 + 0.1, X = w.pts.map(q => q[0]), Z = w.pts.map(q => q[1]); return [Math.min(...X) - e, Math.min(...Z) - e, Math.max(...X) + e, Math.max(...Z) + e]; });
  for (let J = 0; J < NZ; J += BT) for (let I = 0; I < NX; I += BT) { const x0 = TOWN.x0 + I * C, z0 = TOWN.z0 + J * C, x1 = x0 + BT * C, z1 = z0 + BT * C, on = b => b[0] < x1 && b[2] > x0 && b[1] < z1 && b[3] > z0, pl = plots.filter((p, i) => on(PB[i])), wy = P.WAYS.filter((w, i) => on(WB[i]));
    for (let j = J; j < Math.min(NZ, J + BT); j++) for (let i = I; i < Math.min(NX, I + BT); i++) g[j * NX + i] = surfaceAt(TOWN.x0 + (i + 0.5) * C, TOWN.z0 + (j + 0.5) * C, pl, wy); }
  const walls = gardens(g, NX, NZ, C, plots);
  SURF_OUT = { g, NX, NZ, C, x0: TOWN.x0, z0: TOWN.z0 };
  // quads at most 8 m on a side: very large triangles crossing the near plane lose depth precision on some GPUs
  const used = new Uint8Array(NX * NZ), cw = CHUNK_W / C, cd = CHUNK_D / C, MAXQ = 16;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, s = g[k]; if (!s || used[k]) continue;
    const xw = Math.round((CANAL.wharfX[1] - TOWN.x0) / C), side = c => (c < xw) === (i < xw);     // the quay line changes at the wharf end
    let i1 = i; while (i1 + 1 < NX && i1 + 1 - i < MAXQ && g[j * NX + i1 + 1] === s && !used[j * NX + i1 + 1] && Math.floor((i1 + 1) / cw) === Math.floor(i / cw) && side(i1 + 1)) i1++;
    let j1 = j;
    grow: while (j1 + 1 < NZ && j1 + 1 - j < MAXQ && Math.floor((j1 + 1) / cd) === Math.floor(j / cd)) {
      for (let a = i; a <= i1; a++) { const q = (j1 + 1) * NX + a; if (g[q] !== s || used[q]) break grow; }
      j1++;
    }
    for (let b = j; b <= j1; b++) for (let a = i; a <= i1; a++) used[b * NX + a] = 1;
    const x0 = TOWN.x0 + i * C, x1 = TOWN.x0 + (i1 + 1) * C;
    let z0 = TOWN.z0 + j * C, z1 = TOWN.z0 + (j1 + 1) * C;
    const q = x1 <= CANAL.wharfX[1] + 1e-6 ? CANAL.wharf : CANAL.water;            // the street stops at the quay wall's face
    if (z0 < q && z1 > q) z0 = q; if (z0 < -q && z1 > -q) z1 = -q;
    A.quad(SURF_NAME[s], [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0], WHITE, UP);
  }
  // the squares above meet along their sides without sharing corners, and single pixels of sky showed through the seams: a coarse layer of setts lies 6 cm under them
  const u2 = new Uint8Array(NX * NZ), solid = k => g[k] !== 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    if (!solid(j * NX + i) || u2[j * NX + i] || Math.abs(TOWN.z0 + (j + 0.5) * C) < CANAL.wharf + 0.6) continue;
    let i1 = i; while (i1 + 1 < NX && i1 - i < 63 && solid(j * NX + i1 + 1) && !u2[j * NX + i1 + 1]) i1++;
    let j1 = j; down: while (j1 + 1 < NZ && j1 - j < 63 && Math.abs(TOWN.z0 + (j1 + 1.5) * C) >= CANAL.wharf + 0.6) { for (let a = i; a <= i1; a++) if (!solid((j1 + 1) * NX + a) || u2[(j1 + 1) * NX + a]) break down; j1++; }
    for (let b = j; b <= j1; b++) for (let a = i; a <= i1; a++) u2[b * NX + a] = 1;
    const X0 = TOWN.x0 + i * C, X1 = TOWN.x0 + (i1 + 1) * C, Z0 = TOWN.z0 + j * C, Z1 = TOWN.z0 + (j1 + 1) * C;
    A.quad('setts', [X0, -0.06, Z0], [X0, -0.06, Z1], [X1, -0.06, Z1], [X1, -0.06, Z0], [0.5, 0.5, 0.5], UP);
  }
  const lo = (v, o) => o + Math.floor((v - o) / C + 1e-6) * C, hi = (v, o) => o + Math.ceil((v - o) / C - 1e-6) * C, digs = [...CAVES.values()].map(K => K.dig);
  for (const d of digs) for (const [a, b, c, e] of subRects([lo(d[0], TOWN.x0), lo(d[1], TOWN.z0), hi(d[2], TOWN.x0), hi(d[3], TOWN.z0)], digs)) A.quad('setts', [a, 0, b], [a, 0, e], [c, 0, e], [c, 0, b], WHITE, UP);      // the strip round each cellar's hole
  return walls;
}
// back gardens: each house's party walls run on back into the yard as 1.4 m rubble walls (burgage plots) until they
// meet a street, a building or another wall; a quarter of the gardens are dug as kitchen gardens. Deterministic.
let KGARD = [], YARDS = [];
function gardens(g, NX, NZ, C, plots) {
  KGARD = []; YARDS = [];
  const at = (x, z) => { const i = Math.floor((x - TOWN.x0) / C), j = Math.floor((z - TOWN.z0) / C); return i < 0 || j < 0 || i >= NX || j >= NZ ? 0 : g[j * NX + i]; };
  const walls = [], seen = [], H = 1.4;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const p of plots) {
    if (p.lm || p.church) continue;
    const v = [-p.uz, p.ux];
    for (const [nx, nz, half, ax, az] of [[p.ux, p.uz, p.hd, v[0], v[1]], [-p.ux, -p.uz, p.hd, v[0], v[1]], [v[0], v[1], p.hw, p.ux, p.uz], [-v[0], -v[1], p.hw, p.ux, p.uz]]) {
      const ext = Math.abs(nx * p.ux + nz * p.uz) > 0.5 ? p.hw : p.hd, fx = p.cx + nx * ext, fz = p.cz + nz * ext;
      if (at(fx + nx * 1.2, fz + nz * 1.2) !== SURF.yard) continue;                // only the side that opens on the yard
      let depth = 0;                                                                // how far the yard runs behind this face
      for (let d = 0.6; d < 40; d += 0.5) { if (at(fx + nx * d, fz + nz * d) !== SURF.yard) break; depth = d; }
      if (depth < 3) continue;
      const ex = fx + nx * (depth + 0.6), ez = fz + nz * (depth + 0.6);             // a back garden ends on a building or the town wall,
      if (P.insideWalls(ex, ez) && !plots.some(q => q !== p && P.inObb(q, ex, ez, 0.4))) continue;   // not on a street or a square
      for (const s of [-1, 1]) {                                                    // the party walls at both ends of the face
        const sx = fx + ax * half * s, sz = fz + az * half * s;
        let len = 0; for (let d = 0.6; d <= depth + 0.25; d += 0.25) { if (at(sx + nx * d - ax * s * 0.2, sz + nz * d - az * s * 0.2) !== SURF.yard) break; len = d; }
        if (len < 2 || seen.some(q => Math.hypot(q[0] - sx, q[1] - sz) < 0.6 && q[2] * nx + q[3] * nz > 0.9)) continue;
        seen.push([sx, sz, nx, nz]); len = Math.min(len, 16); walls.push({ a: [sx, sz], b: [sx + nx * len, sz + nz * len], h: H });   // gardens run 16 m at most
      }
      if (depth > 16.4) walls.push({ a: [fx + nx * 16 - ax * half, fz + nz * 16 - az * half], b: [fx + nx * 16 + ax * half, fz + nz * 16 + az * half], h: H, back: true });   // a deeper yard is closed by a back wall at 16 m; the ground beyond stays rough grass
      depth = Math.min(depth, 16);
      const kitchen = rnd() < 0.27; if (kitchen) KGARD.push({ f: [fx, fz], n: [nx, nz], a: [ax, az], half, depth, id: p.id });   // its tools: garden.mjs
      else YARDS.push({ f: [fx, fz], n: [nx, nz], a: [ax, az], half, depth, id: p.id });                              // a yard: lanes.mjs
      if (kitchen) for (let d = 1.0; d < depth - 0.8; d += C) for (let t = -half + 0.8; t < half - 0.8; t += C) {   // a kitchen garden
        const x = fx + nx * d + ax * t, z = fz + nz * d + az * t, i = Math.floor((x - TOWN.x0) / C), j = Math.floor((z - TOWN.z0) / C);
        if (i >= 0 && j >= 0 && i < NX && j < NZ && g[j * NX + i] === SURF.yard) g[j * NX + i] = SURF.garden;
      }
    }
  }
  return walls;
}
function buildGardenWalls(A, cols, walls) {
  A.rub = 1.6;
  const col = hexRGB('#a49a88'), cap = hexRGB('#8f877a');
  for (const w of walls) {
    clearOfStairs(w);                                                                // (wallwalk.mjs: not across the stairs up the town wall)
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, cx = (w.a[0] + w.b[0]) / 2, cz = (w.a[1] + w.b[1]) / 2;
    obox(A, 'stone', cx, cz, ux, uz, L / 2, 0.15, -0.1, w.h, col, 'nse');
    obox(A, 'stone', cx, cz, ux, uz, L / 2 + 0.02, 0.2, w.h, w.h + 0.12, cap, 'tnse');   // coping
    colBox(cols, cx, cz, ux, uz, L / 2, 0.15, -0.1, w.h + 0.12, 'garden wall');
  }
  A.rub = 1;
}

// ---------------------------------------------------------------- the Belvedere hill and its stair
function buildPark(A, cols) {
  const x0 = PARK.x0, x1 = PARK.x1, z0 = PARK.z0 - 1.2, z1 = PARK.z1, nx = Math.round((x1 - x0) / 1.5);
  // z rows in three even runs that end on the embankment's two kinks (its top and foot), about 1.5 m apart
  const ZS = [z0]; for (const [a, b] of [[z0, PARK.zTop], [PARK.zTop, PARK.zFoot], [PARK.zFoot, z1]]) { const m = Math.max(1, Math.round((b - a) / 1.5)); for (let k = 1; k <= m; k++) ZS.push(a + (b - a) * k / m); }
  const nz = ZS.length - 1, X = i => x0 + (x1 - x0) * i / nx, Z = j => ZS[j], v = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) v.push(X(i), P.terrainY(X(i), Z(j)), Z(j));
  const V = k => [v[3 * k], v[3 * k + 1], v[3 * k + 2]];
  // smooth normals from the ground's slope (a grassy bank rounds over its top and foot; flat shading showed every facet)
  const NV = k => { const x = v[3 * k], z = v[3 * k + 2], e = 0.75, gx = (P.terrainY(x + e, z) - P.terrainY(x - e, z)) / (2 * e), gz = (P.terrainY(x, z + e) - P.terrainY(x, z - e)) / (2 * e), l = Math.hypot(gx, 1, gz); return [-gx / l, 1 / l, -gz / l]; };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    A.triN('grass', V(a), V(c), V(d), NV(a), NV(c), NV(d)); A.triN('grass', V(a), V(d), V(b), NV(a), NV(d), NV(b));
    idx.push(a, c, d, a, d, b);
  }
  cols.push({ t: 'mesh', v: new Float32Array(v), i: new Uint32Array(idx), tag: 'park' });
  // the stone stair on the main line: one 15 cm riser wherever the hill has risen 15 cm
  // uniform flights: 15 cm risers, treads as long as the face allows (30 cm for the 9 m terrace over 18 m)
  const n = Math.round(PARK.top / PARK_STAIR.riser), hw = PARK_STAIR.w / 2, tread = (PARK.zFoot - PARK.zTop) / n;
  let zf = PARK.zFoot;
  for (let k = 1; k <= n; k++) {
    const y = k * PARK_STAIR.riser, zb = PARK.zFoot - k * tread;
    abox(A, 'stone', -hw, zb, hw, zf, -0.3, y, WHITE, k === n ? 'tnsew' : 'tnew');        // solid to the ground; risers face the climber (+z)
    colABox(cols, -hw, zb, hw, zf, -0.3, y, 'park stair');
    zf = zb;
  }
  // low cheek walls beside the stair: one sloped wall with a coping 0.55 m above the steps; the colliders follow
  // the coping line over the wall's whole length (40 boxes, each as high as its upper end)
  const zF = PARK.zFoot + 0.3, zT = PARK.zTop - 0.3, yF = 0.55, yT = PARK.top + 0.55, NC = 40;
  for (const sx of [-1, 1]) {
    const xa = sx > 0 ? hw : -hw - 0.35, xb = sx > 0 ? hw + 0.35 : -hw;
    let zp = zF;
    for (let k = 1; k <= NC; k++) {
      const zz = zF + (zT - zF) * k / NC, top = yF + (yT - yF) * (zF - zz) / (zF - zT);
      colABox(cols, xa, zz, xb, zp, -0.5, top, 'cheek wall');
      zp = zz;
    }
    const out = [sx, 0, 0], inn = [-sx, 0, 0], up = [0, (zF - zT), PARK.top], yb = P.terrainY(0, zT) - 0.3;   // coping faces up and toward the foot
    A.quad('stone', [xa, -0.3, zF], [xa, yF, zF], [xa, yT, zT], [xa, -0.3, zT], WHITE, sx > 0 ? inn : out);
    A.quad('stone', [xb, -0.3, zF], [xb, yF, zF], [xb, yT, zT], [xb, -0.3, zT], WHITE, sx > 0 ? out : inn);
    A.quad('stone', [xa, yF, zF], [xb, yF, zF], [xb, yT, zT], [xa, yT, zT], WHITE, up);
    A.quad('stone', [xa, -0.3, zF], [xa, yF, zF], [xb, yF, zF], [xb, -0.3, zF], WHITE, [0, 0, 1]);
    A.quad('stone', [xa, yb, zT], [xa, yT, zT], [xb, yT, zT], [xb, yb, zT], WHITE, [0, 0, -1]);
  }
}

// ---------------------------------------------------------------- simple railing: posts every 1.2 m + top rail
function railing(A, cols, x0, z0, x1, z1, y0, y1, h = 1.0) {
  const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.2) return;
  const ux = (x1 - x0) / L, uz = (z1 - z0) / L, n = Math.max(1, Math.round(L / 1.2)), nx = -uz, nz = ux;
  for (let k = 0; k <= n; k++) { const t = k / n; obox(A, 'metal', x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, ux, uz, 0.025, 0.025, y0 + (y1 - y0) * t, y0 + (y1 - y0) * t + h, WHITE, 'tnsew'); }
  const a = [x0, y0 + h, z0], b = [x1, y1 + h, z1], d = 0.03, off = (p, s, dy) => [p[0] + nx * d * s, p[1] + dy, p[2] + nz * d * s];
  A.quad('metal', off(a, -1, -0.06), off(a, -1, 0.02), off(b, -1, 0.02), off(b, -1, -0.06), WHITE, [-nx, 0, -nz]);
  A.quad('metal', off(a, 1, -0.06), off(a, 1, 0.02), off(b, 1, 0.02), off(b, 1, -0.06), WHITE, [nx, 0, nz]);
  A.quad('metal', off(a, -1, 0.02), off(a, 1, 0.02), off(b, 1, 0.02), off(b, -1, 0.02), WHITE, UP);
  const segs = Math.abs(y1 - y0) < 0.01 ? 1 : Math.max(2, Math.round(L / 0.6));
  for (let k = 0; k < segs; k++) {
    const t0 = k / segs, t1 = (k + 1) / segs, lo = Math.min(y0 + (y1 - y0) * t0, y0 + (y1 - y0) * t1);
    colBox(cols, x0 + (x1 - x0) * (t0 + t1) / 2, z0 + (z1 - z0) * (t0 + t1) / 2, ux, uz, L / segs / 2, 0.06, lo - 0.2, lo + Math.abs(y1 - y0) / segs + h + 0.1, 'railing');
  }
}

// a rectangle less some holes, as rectangles (strips across x, then the pieces of each strip)
function subRects([x0, z0, x1, z1], holes) {
  if (!holes.length) return [[x0, z0, x1, z1]];
  const zs = [...new Set([z0, z1, ...holes.flatMap(h => [h[1], h[3]])])].filter(z => z >= z0 && z <= z1).sort((a, b) => a - b), out = [];
  for (let i = 0; i + 1 < zs.length; i++) {
    const za = zs[i], zb = zs[i + 1], cut = holes.filter(h => h[1] <= za + 1e-6 && h[3] >= zb - 1e-6 && h[2] > x0 && h[0] < x1).sort((a, b) => a[0] - b[0]);
    let x = x0; for (const h of cut) { if (h[0] > x) out.push([x, za, h[0], zb]); x = Math.max(x, h[2]); } if (x < x1) out.push([x, za, x1, zb]);
  }
  return out;
}
let CAVES = null;                                                            // the cellars under the houses (cellars-plan.mjs)
const CELLARS = P.INTERIORS.filter(I => I.type === 'cellar').map(I => ({ I, ...P.cellarOf(I) }));

// ---------------------------------------------------------------- the canal
const PARA = [0.8, 0.755, 0.69];                                             // the canal's ashlar: weathered buff sandstone, not white
function buildCanal(A, cols) {
  const { water, wharf, yWharf, yWater, yWaterLow, yBed, parapetT, parapetH } = CANAL, [wx0, wx1] = CANAL.wharfX;
  const lx1 = CANAL.gates[1][0];
  for (const s of [-1, 1]) {
    const Zw = s * wharf, Ze = s * water, toC = [0, 0, -s];
    // quay wall, with the cellar doors cut through it (a stone surround outside; the room is interior.mjs)
    const cuts = CELLARS.filter(K => Math.sign(K.door.p[1]) === s).map(K => [K.door.p[0] - K.c.door[0] / 2, K.door.p[0] + K.c.door[0] / 2, yWharf + K.c.door[1], K]).sort((a, b) => a[0] - b[0]);
    let qx = wx0;
    for (const [c0, c1, ch, K] of cuts) {
      A.quad('quay', [qx, yWharf, Zw], [qx, 0, Zw], [c0, 0, Zw], [c0, yWharf, Zw], WHITE, toC);
      A.quad('quay', [c0, ch, Zw], [c0, 0, Zw], [c1, 0, Zw], [c1, ch, Zw], WHITE, toC);
      colABox(cols, qx, s < 0 ? -wharf - 1 : wharf, c0, s < 0 ? -wharf : wharf + 1, yWharf, 0, 'quay wall');
      colABox(cols, c0, s < 0 ? -wharf - 1 : wharf, c1, s < 0 ? -wharf : wharf + 1, ch, 0, 'quay wall over a cellar door');
      const t = K.c.front, rd = t - 0.06, sz = z => s * (wharf + z);                                       // reveal through the wall
      A.quad('quay', [c0, yWharf, sz(0)], [c0, ch, sz(0)], [c0, ch, sz(rd)], [c0, yWharf, sz(rd)], WHITE, [1, 0, 0]);
      A.quad('quay', [c1, yWharf, sz(0)], [c1, ch, sz(0)], [c1, ch, sz(rd)], [c1, yWharf, sz(rd)], WHITE, [-1, 0, 0]);
      A.quad('quay', [c0, ch, sz(0)], [c1, ch, sz(0)], [c1, ch, sz(rd)], [c0, ch, sz(rd)], WHITE, DOWN);
      const zb = (a, b, x0, x1, ya, yb, f) => abox(A, 'stone', x0, Math.min(sz(a), sz(b)), x1, Math.max(sz(a), sz(b)), ya, yb, STEP, f);
      const face = s > 0 ? 'stwe' : 'ntwe';                                                                                                 // the side toward the canal
      for (const [a, b, ya, yb] of [[c0 - 0.22, c0, yWharf, ch], [c1, c1 + 0.22, yWharf, ch], [c0 - 0.22, c1 + 0.22, ch, ch + 0.32]]) zb(-0.04, 0, a, b, ya, yb, face);
      zb(-0.06, 0, K.door.p[0] - 0.14, K.door.p[0] + 0.14, ch - 0.02, ch + 0.38, face);                                                    // keystone
      zb(0, rd, c0, c1, yWharf, yWharf + 0.03, 't');                                                                                       // threshold
      qx = c1;
    }
    A.quad('quay', [qx, yWharf, Zw], [qx, 0, Zw], [wx1, 0, Zw], [wx1, yWharf, Zw], WHITE, toC);
    { const Zc = s * (water + 0.42); A.quad('wharf', [wx0, yWharf, Zc], [wx0, yWharf, Zw], [wx1, yWharf, Zw], [wx1, yWharf, Zc], WHITE, UP); } // wharf (its edge is a coping of granite slabs: canalkit.mjs)
    A.quad('quay', [wx0, yBed, Ze], [wx0, yWharf, Ze], [wx1, yWharf, Ze], [wx1, yBed, Ze], WHITE, toC);    // wharf edge
    A.quad('quay', [wx1, yWharf, Ze], [wx1, 0, Ze], [wx1, 0, Zw], [wx1, yWharf, Zw], WHITE, [-1, 0, 0]);   // wharf end at the lock
    A.quad('quay', [wx1, yBed, Ze], [wx1, 0, Ze], [lx1, 0, Ze], [lx1, yBed, Ze], WHITE, toC);              // lock chamber wall
    const zlo = Math.min(Ze, Zw), zhi = Math.max(Ze, Zw);
    colABox(cols, wx0, zlo, wx1, zhi, yBed, yWharf, 'wharf');
    colABox(cols, qx, s < 0 ? -wharf - 1 : wharf, wx1, s < 0 ? -wharf : wharf + 1, yWharf, 0, 'quay wall');
    colABox(cols, wx1, zlo, lx1, zhi, yBed, 0, 'lock wall');
    // no falling into the water from the wharf (boats and ladders come with step 5)
    colABox(cols, wx0, s < 0 ? -water - 0.1 : water - 0.05, wx1, s < 0 ? -water + 0.05 : water + 0.1, yWharf, yWharf + 1.1, 'water edge');
    // parapet along the street, open at the bridges and the stair landings
    // (its top courses are canalkit.mjs's granite capstones)
    for (const [a, b] of P.parapetRuns(s)) { const zz = s * (wharf + parapetT / 2);
      obox(A, 'stone', (a + b) / 2, zz, 1, 0, (b - a) / 2, parapetT / 2, -0.06, parapetH - 0.1, PARA, 'nsew');   // (its foot a little behind the cordon: met edge to edge, the lamplit ground inside showed through as a dashed line)
      colBox(cols, (a + b) / 2, zz, 1, 0, (b - a) / 2, parapetT / 2, 0, parapetH + 0.3, 'parapet'); }
    // the parapet turns along the lock chamber as a railing (gaps for the two footbridges)
    const L = CANAL.lock, rz = s * (water + 0.08);
    for (const [r0, r1] of [[wx1, L.x0 - L.walk / 2], [L.x0 + L.walk / 2, L.x1 - L.walk / 2], [L.x1 + L.walk / 2, lx1]]) railing(A, cols, r0, rz, r1, rz, 0, 0);
    railing(A, cols, wx1 + 0.05, s * (wharf + parapetT), wx1 + 0.05, rz, 0, 0);
  }
  // water: upper pool to the lower lock gate, lower pool beyond; the bed under both
  // (the pools end at the closed mitre gates' V, which points upstream; the chamber's own water rises and falls: lock.mjs)
  const vd = water * Math.tan(CANAL.lock.mitre);
  A.quad('water', [TOWN.x0, yWater, -water], [TOWN.x0, yWater, water], [CANAL.lock.x0 - vd, yWater, water], [CANAL.lock.x0 - vd, yWater, -water], WHITE, UP);
  for (const s of [-1, 1]) A.tri('water', [CANAL.lock.x0 - vd, yWater, s * water], [CANAL.lock.x0, yWater, s * water], [CANAL.lock.x0 - vd, yWater, 0], WHITE, UP);
  A.quad('water', [CANAL.lock.x1, yWaterLow, -water], [CANAL.lock.x1, yWaterLow, water], [TOWN.x1, yWaterLow, water], [TOWN.x1, yWaterLow, -water], WHITE, UP);
  for (const s of [-1, 1]) A.tri('water', [CANAL.lock.x1, yWaterLow, s * water], [CANAL.lock.x1 - vd, yWaterLow, 0], [CANAL.lock.x1, yWaterLow, 0], WHITE, UP);
  A.quad('bed', [TOWN.x0, yBed, -water], [TOWN.x0, yBed, water], [TOWN.x1, yBed, water], [TOWN.x1, yBed, -water], WHITE, UP);
  // the lock's footbridges with handrails (the mitre gates under them swing: lock.mjs)
  for (const g of [CANAL.lock.x0, CANAL.lock.x1]) {
    const w2 = CANAL.lock.walk / 2;
    abox(A, 'metal', g - w2, -water, g + w2, water, -0.16, -0.02, WHITE, 'bew'); for (let z = -water, k = 0; z < water - 0.01; z += 0.2, k++) abox(A, 'timber', g - w2, z, g + w2, z + 0.19, -0.02, 0.02, [0.36, 0.33, 0.29].map(v => v * (0.86 + 0.28 * Math.abs(Math.sin(k * 7.3)))), 'tew');   // an oak deck on two iron beams
    colABox(cols, g - w2, -water, g + w2, water, -0.4, 0.02, 'footbridge');
    for (const [px, pz] of CANAL.lock.posts.filter(q => Math.abs(q[0] - g) < 4)) colBox(cols, px, pz, 1, 0, 0.2, 0.2, 0, 1.1, 'lock post');
    for (const sx of [-1, 1]) railing(A, cols, g + sx * (w2 - 0.04), -water, g + sx * (w2 - 0.04), water, 0.02, 0.02);
  }
}

// ---------------------------------------------------------------- bridges (stone, arch over the water, small arches over the wharves)
function buildBridges(A, cols, THREE) {
  const { wharf, water, yBed, parapetT } = CANAL, { hump, wharfArchR: r, waterSpring, waterCrown, pier } = BRIDGE;
  const deckY = z => hump * Math.cos(Math.PI * Math.max(-wharf, Math.min(wharf, z)) / (2 * wharf)) ** 2;
  for (const b of BRIDGES) {
    const sh = new THREE.Shape(), springW = -0.4 - r, zp = water - pier;
    const arc = (cz, cy, R, a0, a1, n) => { for (let k = 1; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; sh.lineTo(cz + R * Math.cos(a), cy + R * Math.sin(a)); } };
    sh.moveTo(-wharf, 0);
    for (let k = 1; k <= 16; k++) { const z = -wharf + 2 * wharf * k / 16; sh.lineTo(z, deckY(z)); }
    sh.lineTo(wharf, springW);
    arc((wharf + water) / 2, springW, (wharf - water) / 2, 0, Math.PI, 10);
    sh.lineTo(water, yBed); sh.lineTo(zp, yBed); sh.lineTo(zp, waterSpring);
    const span = 2 * zp, rise = waterCrown - waterSpring, R = (span * span / 4 + rise * rise) / (2 * rise), cy = waterCrown - R, a = Math.asin(zp / R);
    arc(0, cy, R, Math.PI / 2 - a, Math.PI / 2 + a, 16);
    sh.lineTo(-zp, yBed); sh.lineTo(-water, yBed); sh.lineTo(-water, springW);
    arc(-(wharf + water) / 2, springW, (wharf - water) / 2, 0, Math.PI, 10);
    sh.lineTo(-wharf, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: b.w, bevelEnabled: false, curveSegments: 1, steps: 1 });
    // shape (u, v) -> world (z, y); extrusion -> world x (rotation of +90 deg about y, so windings stay outward)
    g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, b.x - b.w / 2, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
    const ng = g.index ? g.toNonIndexed() : g, pa = ng.getAttribute('position'), V = k => [pa.getX(k), pa.getY(k), pa.getZ(k)];
    for (let k = 0; k < pa.count; k += 3) {
      const a = V(k), b2 = V(k + 1), c = V(k + 2), ny = (b2[2] - a[2]) * (c[0] - a[0]) - (b2[0] - a[0]) * (c[2] - a[2]), l = Math.hypot((b2[1] - a[1]) * (c[2] - a[2]) - (b2[2] - a[2]) * (c[1] - a[1]), ny, (b2[0] - a[0]) * (c[1] - a[1]) - (b2[1] - a[1]) * (c[0] - a[0]));
      const deck = l > 1e-9 && ny / l > 0.6 && (a[1] + b2[1] + c[1]) / 3 > -0.3;      // the deck is paved like the street (setts), the rest is the quay walls' brick
      A.tri(deck ? 'setts' : 'quay', a, b2, c, WHITE, deck ? UP : null);   // the body in the quay walls' brick
    }
    cols.push({ t: 'mesh', v: new Float32Array(pa.array), i: Uint32Array.from({ length: pa.count }, (_, k) => k), tag: 'bridge ' + b.id });
    g.dispose(); if (ng !== g) ng.dispose();
    // parapets following the hump, 0.95 m over the deck, joining the quay parapets
    for (const sx of [-1, 1]) {
      const xc = b.x + sx * (b.w / 2 - parapetT / 2), h2 = parapetT / 2, Z1 = wharf + parapetT, n = 14;
      for (let k = 0; k < n; k++) {
        const za = -Z1 + 2 * Z1 * k / n, zb = -Z1 + 2 * Z1 * (k + 1) / n, ya = deckY(za), yb = deckY(zb);
        A.quad('stone', [xc - h2, ya, za], [xc - h2, ya + 0.85, za], [xc - h2, yb + 0.85, zb], [xc - h2, yb, zb], PARA, [-1, 0, 0]);
        A.quad('stone', [xc + h2, ya, za], [xc + h2, ya + 0.85, za], [xc + h2, yb + 0.85, zb], [xc + h2, yb, zb], PARA, [1, 0, 0]);
      }
      for (const s of [-1, 1]) A.quad('stone', [xc - h2, 0, s * Z1], [xc - h2, 0.85, s * Z1], [xc + h2, 0.85, s * Z1], [xc + h2, 0, s * Z1], PARA, [0, 0, s]);
      colBox(cols, xc, 0, 1, 0, h2, Z1, -0.2, hump + 1.25, 'bridge parapet');
    }
  }
}

// ---------------------------------------------------------------- wharf stairs (along the quay wall, landing through the parapet)
const STEP = [0.72, 0.69, 0.64];
function buildStairs(A, cols) {
  const { wharf, yWharf } = CANAL, rise = -yWharf / STAIR.risers;
  for (const s of STAIRS) {
    const za = Math.min(s.side * (wharf - STAIR.w), s.side * wharf), zb = Math.max(s.side * (wharf - STAIR.w), s.side * wharf);
    abox(A, 'stone', s.xs - STAIR.w, za, s.xs, zb, yWharf, 0, STEP, 'tnsew');
    colABox(cols, s.xs - STAIR.w, za, s.xs, zb, yWharf, 0, 'stair landing');
    for (let k = 1; k < STAIR.risers; k++) {
      const x0 = s.xs + (k - 1) * STAIR.tread, y = -k * rise;
      abox(A, 'stone', x0, za, x0 + STAIR.tread, zb, yWharf, y, STEP, 'tnse');
      colABox(cols, x0, za, x0 + STAIR.tread, zb, yWharf - 0.01, y, 'stair');
    }
    const zr = s.side * (wharf - STAIR.w + 0.05), run = P.stairRun();
    railing(A, cols, s.xs - STAIR.w + 0.05, zr, s.xs, zr, 0, 0);                          // landing, canal side
    railing(A, cols, s.xs, zr, s.xs + run, zr, -rise, yWharf);                            // down the flight
    railing(A, cols, s.xs - STAIR.w + 0.05, zr, s.xs - STAIR.w + 0.05, s.side * wharf, 0, 0); // landing, west end
  }
}

// ---------------------------------------------------------------- buildings (blockout: walls and roofs)
function roofOf(A, p, rc, col) {
  const { cx, cz, ux, uz, hw, hd, eaves: e } = p, nx = -uz, nz = ux, tan = Math.tan(p.pitch * Math.PI / 180);
  const Pt = (a, b, y) => [cx + ux * a + nx * b, y, cz + uz * a + nz * b];
  const out = (a, b, up = 0.6) => [ux * a + nx * b, up, uz * a + nz * b];         // outward-and-up facing hint
  if (p.roof === 'flat') { A.quad('roof', Pt(-hw, -hd, e), Pt(-hw, hd, e), Pt(hw, hd, e), Pt(hw, -hd, e), rc, UP); return; }
  if (p.roof === 'spire') {
    const top = Pt(0, 0, e + (p.lm?.spire || 10));
    A.tri('roof', Pt(-hw, -hd, e), top, Pt(hw, -hd, e), rc, out(0, -1)); A.tri('roof', Pt(hw, -hd, e), top, Pt(hw, hd, e), rc, out(1, 0));
    A.tri('roof', Pt(hw, hd, e), top, Pt(-hw, hd, e), rc, out(0, 1)); A.tri('roof', Pt(-hw, hd, e), top, Pt(-hw, -hd, e), rc, out(-1, 0));
    return;
  }
  if (p.roof === 'gable' || p.roof === 'gableFront') {
    const along = p.roof === 'gable', La = along ? hw : hd, Sb = along ? hd : hw, h = Math.min(Sb * tan, 9);
    const Q = (a, b, y) => along ? Pt(a, b, y) : Pt(b, a, y), O = (a, b) => along ? out(a, b) : out(b, a, 0.6);
    A.quad('roof', Q(-La, -Sb, e), Q(-La, 0, e + h), Q(La, 0, e + h), Q(La, -Sb, e), rc, O(0, -1));
    A.quad('roof', Q(-La, Sb, e), Q(-La, 0, e + h), Q(La, 0, e + h), Q(La, Sb, e), rc, O(0, 1));
    const flat = o => [o[0], 0, o[2]];                                            // gable ends are vertical walls
    A.tri(p.wall, Q(-La, Sb, e), Q(-La, 0, e + h), Q(-La, -Sb, e), col, flat(O(-1, 0)));
    A.tri(p.wall, Q(La, -Sb, e), Q(La, 0, e + h), Q(La, Sb, e), col, flat(O(1, 0)));
    return;
  }
  // hip: ridge along the longer side
  const longU = hw >= hd, La = longU ? hw : hd, Sb = longU ? hd : hw, h = Math.min(Sb * tan, 8), r = La - Sb;
  const Q = (a, b, y) => longU ? Pt(a, b, y) : Pt(b, a, y), O = (a, b) => longU ? out(a, b) : out(b, a);
  A.quad('roof', Q(-La, -Sb, e), Q(-r, 0, e + h), Q(r, 0, e + h), Q(La, -Sb, e), rc, O(0, -1));
  A.quad('roof', Q(-La, Sb, e), Q(-r, 0, e + h), Q(r, 0, e + h), Q(La, Sb, e), rc, O(0, 1));
  A.tri('roof', Q(-La, Sb, e), Q(-r, 0, e + h), Q(-La, -Sb, e), rc, O(-1, 0));
  A.tri('roof', Q(La, -Sb, e), Q(r, 0, e + h), Q(La, Sb, e), rc, O(1, 0));
}
// prism of n sides; faces are centred on angles 0, 2pi/n ... (so a face looks straight down each axis)
function cyl(A, mat, x, z, r, y0, y1, n, col) {
  for (let k = 0; k < n; k++) {
    const a0 = 2 * Math.PI * (k - 0.5) / n, a1 = 2 * Math.PI * (k + 0.5) / n, am = (a0 + a1) / 2;
    A.quad(mat, [x + r * Math.cos(a0), y0, z + r * Math.sin(a0)], [x + r * Math.cos(a0), y1, z + r * Math.sin(a0)], [x + r * Math.cos(a1), y1, z + r * Math.sin(a1)], [x + r * Math.cos(a1), y0, z + r * Math.sin(a1)], col, [Math.cos(am), 0, Math.sin(am)]);
  }
}
function cone(A, mat, x, z, r, y0, y1, n, col, rTop = 0, cap = false) {
  const dy = Math.abs(y1 - y0) < 0.01 ? 0.01 * (Math.sign(y1 - y0) || 1) : y1 - y0;    // a downward cone (corbel) faces down
  for (let k = 0; k < n; k++) {
    const a0 = 2 * Math.PI * (k - 0.5) / n, a1 = 2 * Math.PI * (k + 0.5) / n, am = (a0 + a1) / 2, face = [Math.cos(am), (r - rTop) / dy, Math.sin(am)];
    const b0 = [x + r * Math.cos(a0), y0, z + r * Math.sin(a0)], b1 = [x + r * Math.cos(a1), y0, z + r * Math.sin(a1)];
    const t0 = [x + rTop * Math.cos(a0), y1, z + rTop * Math.sin(a0)], t1 = [x + rTop * Math.cos(a1), y1, z + rTop * Math.sin(a1)];
    if (rTop > 0) A.quad(mat, b0, t0, t1, b1, col, face); else A.tri(mat, b0, t0, b1, col, face);
    if (cap && rTop > 0) A.tri(mat, [x, y1, z], t0, t1, col, [0, Math.sign(dy), 0]);
  }
}
// water gates (the town wall's arches over the canal); every other building comes from the house kit (kit.mjs)
function buildWaterGates(A, cols, plots) {
  const { yBed, water } = CANAL;
  for (const p of plots) {
    const lm = p.lm; if (!lm?.waterArch) continue;
    const col = hexRGB(p.col), rc = hexRGB(p.roofCol), [x0, , x1] = lm.box;
    for (const s of [-1, 1]) {                      // solid down to the bed beside the canal, a span over the water
      const za = s < 0 ? -21 : water, zb = s < 0 ? -water : 21;
      const yT = x0 < 0 ? CANAL.yWharf : 0, ta = s < 0 ? -TOWGATE.z1 : TOWGATE.z0, tb = s < 0 ? -TOWGATE.z0 : TOWGATE.z1;   // the way out to the towpath through its foot
      boxHole(HK, A, cols, p.wall, x0, za, x1, zb, yBed, WY, col, 'nsew', 'x', ta, tb, yT, yT + TOWGATE.h, 'water gate', 'flags');
      dressDoor(HK, A, 'x', x0 < 0 ? x1 : x0, x0 < 0 ? 1 : -1, ta, tb, yT, yT + TOWGATE.h);
      abox(A, p.wall, x0, s < 0 ? -21 : 15, x1, s < 0 ? -15 : 21, p.eaves, lm.towers, col, 'nsew');
      roofOf(A, { cx: (x0 + x1) / 2, cz: s * 18, ux: 1, uz: 0, hw: (x1 - x0) / 2, hd: 3, eaves: lm.towers, roof: 'hip', pitch: 52, wall: p.wall }, rc, col);
    }
    abox(A, p.wall, x0, -water, x1, water, -0.4, WY, col, 'ew');       // (from the wall-walk's height up to the eaves: watergate.mjs, the passage through)
    colABox(cols, x0, -water, x1, water, -0.4, WY, 'water gate arch');
    // a segmental arch over the water (springing 1.3 m above it), dressed voussoirs both faces, a portcullis let down to the bed
    const ys = CANAL.yWater + 1.3, yc0 = -0.4, rise = yc0 - ys, R = (water * water + rise * rise) / (2 * rise), cy = yc0 - R, N = 18;
    const yA = z => cy + Math.sqrt(Math.max(0, R * R - z * z)), stone = hexRGB('#c9c0ad'), iron = hexRGB('#2a2826');
    for (let i = 0; i < N; i++) {
      const za = -water + 2 * water * i / N, zb = -water + 2 * water * (i + 1) / N, ya = yA(za), yb = yA(zb);
      A.quad(p.wall, [x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb], col, [0, cy - (ya + yb) / 2, -(za + zb) / 2]);   // soffit
      for (const [x, nx] of [[x0, -1], [x1, 1]]) {
        A.quad(p.wall, [x, ya, za], [x, yc0, za], [x, yc0, zb], [x, yb, zb], col, [nx, 0, 0]);                            // spandrel
        const ra = (R + 0.75) / R, v = [[za, ya], [zb, yb]].map(([z, y]) => [z * ra, cy + (y - cy) * ra]), xo = x + nx * 0.07;
        const k = i % 2 ? 0.92 : 1, sc = stone.map(c => c * k);
        A.quad('stone', [xo, ya, za], [xo, v[0][1], v[0][0]], [xo, v[1][1], v[1][0]], [xo, yb, zb], sc, [nx, 0, 0]);        // voussoir face
        A.quad('stone', [x, ya, za], [xo, ya, za], [xo, yb, zb], [x, yb, zb], sc, [0, cy - (ya + yb) / 2, -(za + zb) / 2]);  // its soffit lip
      }
    }
    for (const [x, nx] of [[x0, -1], [x1, 1]]) { const xa = Math.min(x, x + nx * 0.12), xb = Math.max(x, x + nx * 0.12); abox(A, 'stone', xa, -0.5, xb, 0.5, yc0 - 0.05, yc0 + 0.95, stone, nx < 0 ? 'tbnsw' : 'tbnse'); }   // keystone
    const xg = (x0 + x1) / 2;
    // the portcullis itself is drawn by cruiser.mjs (it lifts for the hire cruiser); its collider stays here
    colABox(cols, xg - 0.05, -water, xg + 0.05, water, yBed, yc0, 'portcullis');
    A.quad('roof', [x0, p.eaves, -15], [x0, p.eaves, 15], [x1, p.eaves, 15], [x1, p.eaves, -15], rc, UP);
  }
}

// ---------------------------------------------------------------- pavements (12 cm kerb in front of the fronts)
function buildPavements(A, cols, plots) {
  for (const p of plots) {
    if (!(p.pave > 0) || !p.front) continue;
    const [fx, fz] = p.front, [ox, oz] = p.out, cx = fx + ox * p.pave / 2, cz = fz + oz * p.pave / 2;
    obox(A, 'flags', cx, cz, p.ux, p.uz, p.hw, p.pave / 2, -0.3, 0.12, WHITE, 'tnsew');
    colBox(cols, cx, cz, p.ux, p.uz, p.hw, p.pave / 2, -0.3, 0.12, 'pavement');
  }
}

// ---------------------------------------------------------------- town walls (the edge of step 1)
function buildWalls(A, cols, plots) {
  const t = TOWN.wallT, xi = TOWN.wallIn, zn = TOWN.wallInN, zs = TOWN.wallInS, H = 6;
  // north: rises with the Belvedere terrace (1.1 m parapet); joints between equal segments are not drawn
  const topAt = x => Math.max(H, Math.max(P.terrainY(x, -zn + 0.2), P.terrainY(Math.min(x + 2, xi + t), -zn + 0.2)) + 1.1);
  for (let x = -xi - t; x < xi + t - 1e-6; x += 2) {
    const x1 = Math.min(x + 2, xi + t), top = topAt(x), first = x <= -xi - t + 1e-6, last = x1 >= xi + t - 1e-6;
    const built = [x + 0.05, (x + x1) / 2, x1 - 0.05].every(s => plots.some(p => P.inObb(p, s, -zn + 0.3)));         // a house built against the wall hides its inner face
    const f = 't' + (built ? '' : 'n') + 's' + (first || topAt(x - 2) < top ? 'w' : '') + (last || topAt(x1) < top ? 'e' : '');
    if (x < POSTERN.x && x1 > POSTERN.x) {                          // the postern at the end of the churchyard walk
      const a = POSTERN.x - POSTERN.w / 2, b = a + POSTERN.w; boxHole(HK, A, cols, 'stone', x, -zn - t, x1, -zn, -0.3, top, RAMP, f, 'z', a, b, 0, POSTERN.h, 'wall', 'flags');
      dressDoor(HK, A, 'z', -zn, 1, a, b, 0, POSTERN.h); dressDoor(HK, A, 'z', -zn - t, -1, a, b, 0, POSTERN.h); continue;
    }
    abox(A, 'stone', x, -zn - t, x1, -zn, -0.3, top, RAMP, f);
    colABox(cols, x, -zn - t, x1, -zn, -0.3, top, 'wall');
  }
  for (const [a, b, f] of [[-xi - t, -78 - 4.7, 'tnsw'], [-78 + 4.7, 78 - 4.7, 'tns'], [78 + 4.7, xi + t, 'tnse']]) { abox(A, 'stone', a, zs, b, zs + t, -0.3, H, RAMP, f); colABox(cols, a, zs, b, zs + t, -0.3, H, 'wall'); }   // (the fore-gates stand in the gaps: gatehouse.mjs)
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -xi - t : xi, x1 = s < 0 ? -xi : xi + t;
    for (const [z0, z1] of [[-zn, -CANAL.water], [CANAL.water, zs]]) { const n = z0 < 0, yT = s < 0 ? CANAL.yWharf : 0, ta = n ? -TOWGATE.z1 : TOWGATE.z0, tb = n ? -TOWGATE.z0 : TOWGATE.z1;
      boxHole(HK, A, cols, 'stone', x0, z0, x1, z1, CANAL.yBed, H, RAMP, 'tnsew', 'x', ta, tb, yT, yT + TOWGATE.h, 'wall', 'flags'); dressDoor(HK, A, 'x', s < 0 ? x0 : x1, s, ta, tb, yT, yT + TOWGATE.h); }
    abox(A, 'stone', x0, -CANAL.water, x1, CANAL.water, -0.4, H, RAMP, 'tbew');      // over the canal
  }
  // dressing: a crenellated parapet on the outer edge, and on the free stretches of the inner face a battered plinth,
  // a string course under the wall-walk and buttresses every 12 m (none where a house is built against the wall)
  const st = hexRGB('#d8d0c0'), dk = hexRGB('#cdc4b2');
  const free = (x, z) => !plots.some(p => P.inObb(p, x, z));
  const runs = [   // [u0, u1, the inner face as (u) => [x, z], inward normal, outward normal, top(u)]
    [-xi - t, xi + t, u => [u, -zn], [0, 1], topAt, 'N'],
    [-xi - t, xi + t, u => [u, zs], [0, -1], () => H, 'S'],
    [-zn, zs, u => [-xi, u], [1, 0], () => H, 'W'],
    [-zn, zs, u => [xi, u], [-1, 0], () => H, 'E'],
  ];
  for (const [u0, u1, Fp, n, top, side] of runs) {
    const along = Math.abs(n[0]) > 0.5 ? [0, 1] : [1, 0];
    const at = (u, d, y) => { const [x, z] = Fp(u); return [x + n[0] * d, y, z + n[1] * d]; };
    const box = (ua, ub, d0, d1, y0, y1, col, faces, collide) => {   // a box in (u along, d inward) coordinates
      const a = at(ua, d0, 0), b = at(ub, d1, 0); abox(A, 'stone', Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), y0, y1, col, faces);
      if (collide) colABox(cols, Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), y0, y1, 'wall dress');
    };
    const gateAt = u => { const [x, z] = Fp(u); return (Math.abs(z) < 21 && Math.abs(x) > 111) || plots.some(p => p.lm?.gate && P.inObb(p, x + n[0] * 0.5, z + n[1] * 0.5)) || (Math.abs(x) > 111 && Math.abs(z) < CANAL.water + 0.5); };
    for (let u = u0; u < u1 - 0.5; u += 2) {                     // merlons: 1.2 m solid, 0.8 m crenel, on the outer 0.5 m
      const um = Math.min(u + 1.2, u1); if (gateAt(u + 0.6) || crowned(side, u + 0.6)) continue;      // (tall ones with slits along the wall-walk: wallwalk.mjs)
      const y = top(u + 0.6); box(u, um, -t, -t + 0.5, y, y + 1.05, dk, 'tnsew', false);
    }
    const post = u => n[1] > 0 && Math.abs(u - POSTERN.x) < 1.6;
    let ra = null;                                              // plinth and string course along each free stretch (one box per stretch and height)
    const flush = ub => { if (ra === null) return; const ys = [], seg = [];
      for (let u = ra; u < ub - 1e-6; u += 1) { const y = top(u + 0.5); if (!seg.length || Math.abs(y - ys[ys.length - 1]) > 1e-3) { seg.push(u); ys.push(y); } }
      seg.push(ub); box(ra, ub, 0, 0.28, -0.3, 0.75, dk, 'tnsew', true);
      for (let i = 0; i < ys.length; i++) box(seg[i], seg[i + 1], 0, 0.12, ys[i] - 0.55, ys[i] - 0.4, st, 'tbnsew', false);
      ra = null; };
    let uE = u0 + 0.6;
    for (let u = u0 + 0.6; u < u1 - 0.6; u += 1, uE = u) {
      const [x, z] = Fp(u + 0.5), ok = free(x + n[0] * 0.4, z + n[1] * 0.4) && !gateAt(u + 0.5) && !post(u + 0.5) && top(u + 0.5) - P.terrainY(x + n[0] * 0.4, z + n[1] * 0.4) > 3;   // not along the Belvedere's low parapet
      if (ok && ra === null) ra = u; else if (!ok) flush(u);
    }
    flush(uE);
    for (let u = u0 + 8; u < u1 - 6; u += 12) {                // buttresses with a weathered (stepped) cap
      const [x, z] = Fp(u); if (taken(side, u) || !free(x + n[0] * 0.8, z + n[1] * 0.8) || gateAt(u) || post(u) || top(u) - P.terrainY(x + n[0] * 0.8, z + n[1] * 0.8) < 4 || !free(x + n[0] * 0.8 + along[0] * 0.6, z + n[1] * 0.8 + along[1] * 0.6) || !free(x + n[0] * 0.8 - along[0] * 0.6, z + n[1] * 0.8 - along[1] * 0.6)) continue;
      const y = top(u);
      box(u - 0.5, u + 0.5, 0, 0.75, -0.3, y - 1.3, st, 'tnsew', true);
      box(u - 0.5, u + 0.5, 0, 0.45, y - 1.3, y - 0.75, st, 'tnsew', false);
    }
  }
}

// ---------------------------------------------------------------- small features and the doors
// the bandstand's ceiling: eight painted rafters on the boards meeting at a boss, and the iron rod of its lantern (squares.mjs lights it)
function squareLamp(A, V, yE, ap, rE, IRON, CEIL, cx, cz, y0) {
  for (let k = 0; k < 8; k++) { const q = V(rE * 0.9, k, 0), dx = q[0] - cx, dz = q[2] - cz, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    obox(A, 'steel', cx + ux * (L / 2 + 0.1), cz + uz * (L / 2 + 0.1), ux, uz, L / 2 - 0.1, 0.035, y0 + yE - 0.09, y0 + yE - 0.001, IRON, 'bns'); }
  cone(A, 'steel', cx, cz, 0.3, y0 + yE - 0.14, y0 + yE - 0.002, 8, IRON, 0.3); cone(A, 'steel', cx, cz, 0.02, y0 + yE - 0.14, y0 + yE - 0.139, 8, IRON, 0.3);
  abox(A, 'steel', cx - 0.012, cz - 0.012, cx + 0.012, cz + 0.012, y0 + yE - 0.55, y0 + yE - 0.13, IRON, 'nsew');
}
function buildFeatures(A, cols, doors, plots) {
  for (const f of FEATURES) {
    if (f.kind === 'well') {
      const WHITE = [0.74, 0.7, 0.62];                                            // weathered limestone
      cyl(A, 'stone', f.x, f.z, f.r, -0.1, f.h, 10, WHITE);
      const ri = f.r - 0.22;
      for (let k = 0; k < 10; k++) {
        const a0 = 2 * Math.PI * (k - 0.5) / 10, a1 = 2 * Math.PI * (k + 0.5) / 10, am = (a0 + a1) / 2;
        A.quad('stone', [f.x + ri * Math.cos(a0), f.h, f.z + ri * Math.sin(a0)], [f.x + f.r * Math.cos(a0), f.h, f.z + f.r * Math.sin(a0)], [f.x + f.r * Math.cos(a1), f.h, f.z + f.r * Math.sin(a1)], [f.x + ri * Math.cos(a1), f.h, f.z + ri * Math.sin(a1)], WHITE, UP);
        A.quad('stone', [f.x + ri * Math.cos(a0), f.h - 0.4, f.z + ri * Math.sin(a0)], [f.x + ri * Math.cos(a0), f.h, f.z + ri * Math.sin(a0)], [f.x + ri * Math.cos(a1), f.h, f.z + ri * Math.sin(a1)], [f.x + ri * Math.cos(a1), f.h - 0.4, f.z + ri * Math.sin(a1)], WHITE, [-Math.cos(am), 0, -Math.sin(am)]);
        A.tri('water', [f.x, f.h - 0.4, f.z], [f.x + ri * Math.cos(a0), f.h - 0.4, f.z + ri * Math.sin(a0)], [f.x + ri * Math.cos(a1), f.h - 0.4, f.z + ri * Math.sin(a1)], WHITE, UP);
      }
      cols.push({ t: 'cyl', c: [f.x, f.h / 2, f.z], r: f.r, hh: f.h / 2, tag: 'well' });
    } else if (f.kind === 'fountain') {
      // a wall fountain as in any Alsace court: a stone trough (hollow, holding water), a stele with a cornice against the
      // wall, a sandstone plaque, an iron spout and the stream falling into the trough
      const WHITE = [0.8, 0.66, 0.55];                                            // the grey-pink Vosges sandstone every fountain here is cut from
      const x0 = f.x - f.d / 2, x1 = f.x + f.d / 2, z0 = f.z - f.w / 2, z1 = f.z + f.w / 2, t = 0.16, sx = x0 + 0.3, yw = f.h - 0.12;
      abox(A, 'dressed', x0, z0 - 0.04, x1 + 0.04, z1 + 0.04, 0, 0.12, WHITE, 'tnse');                         // plinth
      abox(A, 'dressed', x1 - t, z0, x1, z1, 0.12, f.h, WHITE, 'tnsew'); abox(A, 'dressed', sx, z0, x1 - t, z0 + t, 0.12, f.h, WHITE, 'tnsew');
      abox(A, 'dressed', sx, z1 - t, x1 - t, z1, 0.12, f.h, WHITE, 'tnsew'); abox(A, 'dressed', sx, z0 + t, x1 - t, z1 - t, 0.12, 0.3, WHITE, 't');
      abox(A, 'dressed', x1 - t - 0.02, z0 - 0.02, x1 + 0.03, z1 + 0.02, f.h, f.h + 0.06, WHITE, 'tnsew');             // coping on the front rim
      A.quad('water', [sx, yw, z0 + t], [sx, yw, z1 - t], [x1 - t, yw, z1 - t], [x1 - t, yw, z0 + t], WHITE, UP);
      abox(A, 'dressed', x0, z0, sx, z1, 0.12, f.h, WHITE, 'tnse');                                                   // the trough's back against the wall
      abox(A, 'dressed', x0, f.z - 0.5, sx, f.z + 0.5, f.h, 2.2, WHITE, 'tnse');                                      // stele
      abox(A, 'dressed', x0, f.z - 0.58, sx + 0.08, f.z + 0.58, 2.2, 2.32, WHITE, 'tnse');                            // cornice
      abox(A, 'dressed', x0, f.z - 0.42, sx + 0.03, f.z + 0.42, 2.32, 2.5, WHITE, 'tnse');                            // cap
      abox(A, 'sandstone', sx, f.z - 0.3, sx + 0.025, f.z + 0.3, 1.35, 1.9, WHITE, 'tnse');                         // the plaque
      abox(A, 'steel', sx, f.z - 0.11, sx + 0.04, f.z + 0.11, 1.0, 1.22, [0.2, 0.2, 0.19], 'tnse');                            // spout rose
      abox(A, 'steel', sx, f.z - 0.025, sx + 0.26, f.z + 0.025, 1.08, 1.13, [0.2, 0.2, 0.19], 'tnse');                         // the pipe
      abox(A, 'water', sx + 0.24, f.z - 0.012, sx + 0.27, f.z + 0.012, yw, 1.09, WHITE, 'nsew');                    // the stream
      colABox(cols, f.x - f.d / 2, f.z - f.w / 2, f.x + f.d / 2, f.z + f.w / 2, 0, f.h, 'fountain');
    } else if (f.kind === 'lavoir') {
      // a canal lavoir: an oak lean-to against the quay wall (ledger just under the street, plate on posts at the wharf edge,
      // rafters every 0.6 m, sarking boards seen from below, red canal tiles at a low pitch), a stone step 0.42 m under the wharf standing 0.6 m out
      // into the water with a step down at each end, sloping washing stones along its front, two kneeling boxes
      const sd = f.side, yW = CANAL.yWharf, yS = yW - 0.42, xa = f.x - f.w / 2, xb = f.x + f.w / 2, Z = v => sd * v;
      const zE = CANAL.water, zF = zE - f.deep, zW = CANAL.wharf - 0.02, zP = zE + 0.16, zEv = zF - 0.08;
      const yTop = -0.06, yEv = -1.2, roofY = z => yEv + (yTop - yEv) * (Math.abs(z) - zEv) / (zW - zEv);   // underside of the rafters
      const OAK = [0.36, 0.3, 0.235], SARK = [0.4, 0.335, 0.265], ST = [0.78, 0.76, 0.72];
      const zb = (a, b) => [Math.min(Z(a), Z(b)), Math.max(Z(a), Z(b))];
      const bx = (mat, x0, x1, za, zb2, y0, y1, col, faces = 'tnsewb') => { const [z0, z1] = zb(za, zb2); abox(A, mat, x0, z0, x1, z1, y0, y1, col, faces); };
      // the step: stone slab on the water, end steps down from the wharf
      bx('quay', xa + 0.5, xb - 0.5, zF, zE, CANAL.yWater - 0.3, yS, ST, 'tnsew');
      for (const e of [-1, 1]) { const x0 = e < 0 ? xa + 0.5 : xb - 0.95, x1 = x0 + 0.45; bx('quay', x0, x1, zF, zE, yS, yW - 0.21, ST, 'tnsew');
        const [z0, z1] = zb(zF, zE); colABox(cols, x0, z0, x1, z1, yS, yW - 0.21, 'lavoir'); }
      { const [z0, z1] = zb(zF, zE); colABox(cols, xa + 0.5, z0, xb - 0.5, z1, CANAL.yWater - 0.3, yS, 'lavoir'); }
      // washing stones: slabs along the front, sloping toward the water (10 cm fall), a finger of gap between them
      for (let x = xa + 1.0; x + 0.85 <= xb - 0.98; x += 0.9) {
        const zt = zF + 0.36, za2 = Z(zF - 0.04), zt2 = Z(zt), y0 = yS + 0.02, yb = yS + 0.14, yf = yS + 0.04;
        A.quad('stone', [x, yb, zt2], [x + 0.86, yb, zt2], [x + 0.86, yf, za2], [x, yf, za2], ST, UP);
        A.quad('stone', [x, y0, za2], [x + 0.86, y0, za2], [x + 0.86, yf, za2], [x, yf, za2], ST, [0, 0, -sd]);
        A.quad('stone', [x, y0, zt2], [x + 0.86, y0, zt2], [x + 0.86, yb, zt2], [x, yb, zt2], ST, [0, 0, sd]);
        for (const xx of [x, x + 0.86]) A.quad('stone', [xx, y0, za2], [xx, yf, za2], [xx, yb, zt2], [xx, y0, zt2], ST, [xx === x ? -1 : 1, 0, 0]);
        const [z0, z1] = zb(zF - 0.04, zt); colABox(cols, x, z0, x + 0.86, z1, yS, yS + 0.1, 'lavoir');
      }
      // kneeling boxes (caisses a laver): three sides and a floor, straw inside, behind two of the stones
      for (const x of [f.x - 1.9, f.x + 1.1]) { const k0 = zF + 0.4, k1 = zE - 0.02;
        bx('timber', x, x + 0.5, k0, k1, yS, yS + 0.04, OAK); bx('timber', x, x + 0.03, k0, k1, yS, yS + 0.32, OAK); bx('timber', x + 0.47, x + 0.5, k0, k1, yS, yS + 0.32, OAK);
        bx('timber', x, x + 0.5, k1 - 0.03, k1, yS, yS + 0.38, OAK); bx('timber', x + 0.03, x + 0.47, k0, k1 - 0.03, yS + 0.04, yS + 0.08, [1.25, 1.1, 0.55], 't');   // straw
        const [z0, z1] = zb(k0, k1); colABox(cols, x, z0, x + 0.5, z1, yS, yS + 0.38, 'lavoir'); }
      // posts on stone pads, the plate, knee braces
      const nP = 5, px = i => xa + 0.12 + (f.w - 0.24) * i / (nP - 1), yPl = roofY(zP) - 0.2;
      for (let i = 0; i < nP; i++) { const x = px(i);
        bx('stone', x - 0.16, x + 0.16, zP - 0.16, zP + 0.16, yW, yW + 0.14, ST, 'tnsew');
        bx('timber', x - 0.08, x + 0.08, zP - 0.08, zP + 0.08, yW + 0.14, yPl, OAK, 'nsew');
        const [z0, z1] = zb(zP - 0.09, zP + 0.09); colABox(cols, x - 0.09, z0, x + 0.09, z1, yW, yPl, 'lavoir');
        for (const e of [-1, 1]) if ((i > 0 || e > 0) && (i < nP - 1 || e < 0)) {   // braces 45 deg from post to plate
          const x0 = x + e * 0.08, x1 = x + e * 0.62, y0 = yPl - 0.62, z0 = Z(zP - 0.04), z1 = Z(zP + 0.04);
          A.quad('timber', [x0, y0, z0], [x1, yPl, z0], [x1, yPl, z1], [x0, y0, z1], OAK, [-e, -1, 0]);
          A.quad('timber', [x0, y0 + 0.11, z0], [x1 - e * 0.11, yPl, z0], [x1 - e * 0.11, yPl, z1], [x0, y0 + 0.11, z1], OAK, [e, 1, 0]);
          for (const zz of [z0, z1]) A.quad('timber', [x0, y0, zz], [x1, yPl, zz], [x1 - e * 0.11, yPl, zz], [x0, y0 + 0.11, zz], OAK, [0, 0, zz === z0 ? -sd : sd]); }
      }
      bx('timber', xa - 0.15, xb + 0.15, zP - 0.1, zP + 0.1, yPl, yPl + 0.2, OAK);                         // the plate
      bx('timber', xa - 0.15, xb + 0.15, zW - 0.1, zW, roofY(zW) - 0.2, roofY(zW), OAK, 'bnsew');            // the ledger on the wall
      // rafters (7 x 14 cm) from the ledger over the plate to the eave, their ends cut plumb
      for (let x = xa - 0.1; x <= xb + 0.1001; x += (f.w + 0.2) / Math.round((f.w + 0.2) / 0.6)) {
        const r = (zz, d) => [roofY(zz) - d, Z(zz)], p = [[zEv, 0], [zW, 0]], h = 0.14;
        const [ya, za] = r(zEv, 0), [yb2, zb3] = r(zW, 0);
        for (const [x0, x1, sgn] of [[x - 0.035, x - 0.035, -1], [x + 0.035, x + 0.035, 1]]) A.quad('timber', [x0, ya - h, za], [x0, yb2 - h, zb3], [x0, yb2, zb3], [x0, ya, za], OAK, [sgn, 0, 0]);
        A.quad('timber', [x - 0.035, ya - h, za], [x + 0.035, ya - h, za], [x + 0.035, yb2 - h, zb3], [x - 0.035, yb2 - h, zb3], OAK, DOWN);
        A.quad('timber', [x - 0.035, ya - h, za], [x + 0.035, ya - h, za], [x + 0.035, ya, za], [x - 0.035, ya, za], OAK, [0, 0, -sd]);
      }
      // sarking (boards seen from below), the tiles above, fascia at the eave, verge boards at the ends
      const e0 = [xa - 0.2, roofY(zEv), Z(zEv)], e1 = [xb + 0.2, roofY(zEv), Z(zEv)], w0 = [xa - 0.2, roofY(zW), Z(zW)], w1 = [xb + 0.2, roofY(zW), Z(zW)];
      A.quad('timber', e0, e1, w1, w0, SARK, DOWN);
      const up = v => [v[0], v[1] + 0.07, v[2]];
      A.quad('roof', up(e0), up(e1), up(w1), up(w0), hexRGB('#7a4a38'), UP);   // old red canal tiles, weathered
      A.quad('timber', [xa - 0.2, roofY(zEv) - 0.04, Z(zEv)], [xb + 0.2, roofY(zEv) - 0.04, Z(zEv)], [xb + 0.2, roofY(zEv) + 0.1, Z(zEv)], [xa - 0.2, roofY(zEv) + 0.1, Z(zEv)], OAK, [0, 0, -sd]);
      for (const x of [xa - 0.2, xb + 0.2]) A.quad('timber', [x, roofY(zEv) - 0.04, Z(zEv)], [x, roofY(zW) - 0.04, Z(zW)], [x, roofY(zW) + 0.1, Z(zW)], [x, roofY(zEv) + 0.1, Z(zEv)], OAK, [x < f.x ? -1 : 1, 0, 0]);
    } else if (f.kind === 'bandstand') {
      // a kiosque a musique: an octagonal sandstone base 1 m high (plinth, cornice, oak floor), six steps up on the east face,
      // eight cast-iron columns with capitals and lattice brackets, a cast-iron balustrade, a frieze and a scalloped zinc
      // lambrequin, a bell-curved zinc roof up to a small lantern and finial. Painted iron in the old municipal green.
      const cx = f.x, cz = f.z, ap = f.a, R0 = ap / Math.cos(Math.PI / 8), H = f.h, y0 = P.terrainY(cx, cz);
      const SD = [0.8, 0.75, 0.69], ST = [0.62, 0.59, 0.53], IRON = hexRGB('#3f6e58'), GILT = hexRGB('#c9a24a'), ROOF = hexRGB('#6a747c'), FLOOR = hexRGB('#94795a'), CEIL = hexRGB('#e6dcc0');
      const ang = k => Math.PI / 8 + k * Math.PI / 4, V = (r, k, y) => [cx + r * Math.cos(ang(k)), y0 + y, cz + r * Math.sin(ang(k))];
      const ring = (mat, r, ya, yb, col, rb = r) => { for (let k = 0; k < 8; k++) { const out = [Math.cos(ang(k) + Math.PI / 8), 0, Math.sin(ang(k) + Math.PI / 8)];
        A.quad(mat, V(r, k, ya), V(r, k + 1, ya), V(rb, k + 1, yb), V(rb, k, yb), col, out); } };
      const disc = (mat, r, y, col, face) => { const c = [cx, y0 + y, cz]; for (let k = 0; k < 8; k++) A.tri(mat, c, V(r, k, y), V(r, k + 1, y), col, face); };
      ring('stone', R0 + 0.1, -0.1, 0.25, ST); for (let k = 0; k < 8; k++) A.quad('stone', V(R0 + 0.1, k, 0.25), V(R0, k, 0.25), V(R0, k + 1, 0.25), V(R0 + 0.1, k + 1, 0.25), ST, UP);   // plinth (its top: the ledge round the base)
      ring('sandstone', R0, 0.25, H - 0.1, SD);                                                           // the base
      ring('stone', R0 + 0.12, H - 0.1, H, ST); disc('stone', R0 + 0.12, H - 0.1, ST, DOWN);              // cornice
      disc('timber', R0 + 0.12, H, FLOOR, UP);                                                              // oak floor
      // steps on the east face (k 7..0 flat faces +x): six risers, cheek walls
      const nS = 6, rs = H / nS, tr = 0.3, sw = 1.0;
      for (let i = 0; i < nS; i++) { const xa = cx + ap + 0.12 + (nS - 1 - i) * tr, ya = y0 + i * rs;
        abox(A, 'dressed', cx + ap, cz - sw, xa + tr, cz + sw, ya, ya + rs, ST, 'tnsew'); colABox(cols, cx + ap, cz - sw, xa + tr, cz + sw, ya - 0.05, ya + rs, 'bandstand'); }
      for (const sd of [-1, 1]) { { const zz = cz + sd * (sw + 0.18), xe2 = cx + ap + 0.12 + nS * tr; abox(A, 'dressed', cx + ap, zz - 0.09, xe2, zz + 0.09, y0, y0 + H + 0.04, [0.56, 0.47, 0.4], 'nsew');
        abox(A, 'dressed', cx + ap, zz - 0.13, xe2 + 0.05, zz + 0.13, y0 + H + 0.04, y0 + H + 0.12, ST); }                  // a cheek wall and its coping
        colABox(cols, cx + ap, cz + sd * (sw + 0.18) - 0.09, cx + ap + 0.12 + nS * tr, cz + sd * (sw + 0.18) + 0.09, y0, y0 + H + 0.12, 'bandstand'); }
      // base collider: four strips between opposite flats (their union is the octagon)
      const sideHalf = ap * Math.tan(Math.PI / 8);
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 4; colBox(cols, cx, cz, Math.cos(a), Math.sin(a), ap + 0.12, sideHalf + 0.05, y0 - 0.1, y0 + H, 'bandstand'); }
      // columns at the corners, capitals, a frieze beam round the top, lattice brackets in each bay
      const rc = R0 - 0.18, yT = H + 2.55;
      for (let k = 0; k < 8; k++) { const [x, , z] = V(rc, k, 0);
        abox(A, 'steel', x - 0.11, z - 0.11, x + 0.11, z + 0.11, y0 + H, y0 + H + 0.14, IRON);         // base block
        abox(A, 'steel', x - 0.055, z - 0.055, x + 0.055, z + 0.055, y0 + H + 0.14, y0 + yT - 0.2, IRON, 'nsew');
        abox(A, 'steel', x - 0.1, z - 0.1, x + 0.1, z + 0.1, y0 + yT - 0.2, y0 + yT - 0.1, IRON);          // capital
        colABox(cols, x - 0.07, z - 0.07, x + 0.07, z + 0.07, y0 + H, y0 + yT, 'bandstand'); }
      for (let k = 0; k < 8; k++) {                                                                       // frieze beam and brackets
        const a = V(rc, k, yT - 0.1), b = V(rc, k + 1, yT - 0.1), mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, L = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
        obox(A, 'steel', mx, mz, ux, uz, L / 2 + 0.06, 0.06, y0 + yT - 0.1, y0 + yT + 0.15, IRON);
        for (let j = 0; j <= 6; j++) { const s = j / 6, x = a[0] + (b[0] - a[0]) * s, z = a[2] + (b[2] - a[2]) * s, dip = 0.42 * (1 - Math.pow(2 * s - 1, 2));   // the bracket's arch: a curved bar, bars down to it
          if (j < 6) { const s2 = (j + 1) / 6, x2 = a[0] + (b[0] - a[0]) * s2, z2 = a[2] + (b[2] - a[2]) * s2, dip2 = 0.42 * (1 - Math.pow(2 * s2 - 1, 2)), yA = y0 + yT - 0.1 - 0.5 + dip * 0.9, yB = y0 + yT - 0.1 - 0.5 + dip2 * 0.9;
            const nx = -uz * 0.012, nz = ux * 0.012; A.quad('steel', [x + nx, yA, z + nz], [x2 + nx, yB, z2 + nz], [x2 + nx, yB + 0.035, z2 + nz], [x + nx, yA + 0.035, z + nz], IRON, null);
            A.quad('steel', [x - nx, yA, z - nz], [x - nx, yA + 0.035, z - nz], [x2 - nx, yB + 0.035, z2 - nz], [x2 - nx, yB, z2 - nz], IRON, null); }
          if (j > 0 && j < 6 && j % 2 === 0) abox(A, 'steel', x - 0.01, z - 0.01, x + 0.01, z + 0.01, y0 + yT - 0.6 + dip * 0.9, y0 + yT - 0.1, IRON, 'nsew'); }
      }
      // balustrade: posts at the corners, top and bottom rails, bars every 13.5 cm; open at the steps
      const rr = R0 - 0.06;
      for (let k = 0; k < 8; k++) {
        const a = V(rr, k, 0), b = V(rr, k + 1, 0), L = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
        const open = k === 7;                                                                             // the flat facing +x, over the steps
        for (const [ya, yb] of [[H + 0.12, H + 0.16], [H + 0.86, H + 0.92]]) {
          if (open) { for (const [s0, s1] of [[0, L / 2 - sw], [L / 2 + sw, L]]) if (s1 > s0) obox(A, 'steel', a[0] + ux * (s0 + s1) / 2, a[2] + uz * (s0 + s1) / 2, ux, uz, (s1 - s0) / 2, 0.025, y0 + ya, y0 + yb, IRON); }
          else obox(A, 'steel', (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, ux, uz, L / 2, 0.025, y0 + ya, y0 + yb, IRON); }
        for (let s = 0.12; s < L - 0.05; s += 0.135) { if (open && Math.abs(s - L / 2) < sw + 0.02) continue; const x = a[0] + ux * s, z = a[2] + uz * s;
          abox(A, 'steel', x - 0.009, z - 0.009, x + 0.009, z + 0.009, y0 + H + 0.16, y0 + H + 0.86, IRON, 'nsew'); }
        if (!open) colBox(cols, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2, ux, uz, L / 2, 0.04, y0 + H, y0 + H + 0.95, 'bandstand');
        else for (const [s0, s1] of [[0, L / 2 - sw], [L / 2 + sw, L]]) if (s1 > s0) colBox(cols, a[0] + ux * (s0 + s1) / 2, a[2] + uz * (s0 + s1) / 2, ux, uz, (s1 - s0) / 2, 0.04, y0 + H, y0 + H + 0.95, 'bandstand');
      }
      // roof: ceiling boards under it, a scalloped zinc lambrequin hanging from the eave, a bell curve up to the lantern
      const yE = yT + 0.22, rE = R0 + 0.55;
      disc('timber', rE, yE, CEIL, DOWN);
      for (let k = 0; k < 8; k++) {                                                                       // the lambrequin: a strip with points
        const a = V(rE, k, yE), b = V(rE, k + 1, yE), n = 6, out = [Math.cos(ang(k) + Math.PI / 8), 0, Math.sin(ang(k) + Math.PI / 8)];
        for (let j = 0; j < n; j++) { const p0 = [a[0] + (b[0] - a[0]) * j / n, a[1], a[2] + (b[2] - a[2]) * j / n], p1 = [a[0] + (b[0] - a[0]) * (j + 1) / n, a[1], a[2] + (b[2] - a[2]) * (j + 1) / n];
          const m = [(p0[0] + p1[0]) / 2, a[1] - 0.34, (p0[2] + p1[2]) / 2], d0 = [p0[0], a[1] - 0.2, p0[2]], d1 = [p1[0], a[1] - 0.2, p1[2]];
          A.quad('steel', d0, d1, p1, p0, IRON, out); A.tri('steel', d0, m, d1, IRON, out);
          A.quad('steel', d0, p0, p1, d1, IRON, [-out[0], 0, -out[2]]); A.tri('steel', d0, d1, m, IRON, [-out[0], 0, -out[2]]); }
      }
      const prof = [[rE, yE], [rE * 0.94, yE + 0.22], [rE * 0.74, yE + 0.75], [rE * 0.5, yE + 1.3], [0.62, yE + 1.75]];
      for (let i = 0; i + 1 < prof.length; i++) ring('roof', prof[i][0], prof[i][1], prof[i + 1][1], ROOF, prof[i + 1][0]);   // zinc sheets over boards
      ring('steel', 0.5, yE + 1.75, yE + 2.15, IRON); disc('roof', 0.62, yE + 1.75, ROOF, UP);            // the lantern, its little roof, the finial
      ring('roof', 0.62, yE + 2.15, yE + 2.55, ROOF, 0.05);
      abox(A, 'steel', cx - 0.04, cz - 0.04, cx + 0.04, cz + 0.04, y0 + yE + 2.5, y0 + yE + 2.95, IRON);
      abox(A, 'steel', cx - 0.09, cz - 0.09, cx + 0.09, cz + 0.09, y0 + yE + 2.62, y0 + yE + 2.78, GILT);
      squareLamp(A, V, yE, ap, rE, IRON, CEIL, cx, cz, y0);
    } else if (f.kind === 'recycle') {
      colABox(cols, f.x - f.w / 2, f.z - f.d / 2, f.x + f.w / 2, f.z + f.d / 2, 0, 1.8, 'recycling banks');   // drawn by civic.mjs
    } else if (f.kind === 'presse') {
      cols.push({ t: 'cyl', c: [f.x, 1.5, f.z], r: f.r, hh: 1.5, tag: 'kiosk' });   // drawn by kiosk.mjs
    } else if (f.kind === 'bookbox') {
      colABox(cols, f.x - f.w / 2, f.z - f.w / 2, f.x + f.w / 2, f.z + f.w / 2, 0, 2.4, 'bookbox');   // drawn by bookbox.mjs
    } else if (f.kind === 'monument') {
      // a French war memorial: a granite platform with a kerb and four corner posts (chains: monument.mjs), two granite steps,
      // a red Vosges sandstone pedestal (base moulding, die, cornice, cap) and an obelisk tapering to a pyramidion, 6.5 m in all
      const GR = [0.6, 0.62, 0.66], SD = [0.5, 0.37, 0.31];   // grey granite; the sandstone weathered darker than the church's                                                                 // grey Vosges granite
      const sq = (mat, h, y0, y1, faces = 'tnsew') => abox(A, mat, f.x - h, f.z - h, f.x + h, f.z + h, y0, y1, mat === 'sandstone' ? SD : GR, faces);
      const SQ = (mat, h, y0, y1, faces = 'tnsew') => abox(A, mat, f.x - h, f.z - h, f.x + h, f.z + h, y0, y1, SD, faces);   // whole blocks of sandstone: no ashlar joints on a memorial
      const W2 = f.w / 2;
      sq('stone', W2, 0, 0.12);                                                                     // platform
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {                                // corner posts with a pyramid cap
        const px = f.x + dx * (W2 - 0.2), pz = f.z + dz * (W2 - 0.2);
        abox(A, 'dressed', px - 0.12, pz - 0.12, px + 0.12, pz + 0.12, 0.12, 0.84, GR, 'nsew'); cone(A, 'dressed', px, pz, 0.17, 0.84, 0.95, 4, GR); }
      sq('dressed', 1.4, 0.12, 0.3); sq('dressed', 1.1, 0.3, 0.48);                                    // two steps
      SQ('dressed', 0.8, 0.48, 0.62); cone(A, 'dressed', f.x, f.z, 0.8 * Math.SQRT2, 0.62, 0.7, 4, SD, 0.65 * Math.SQRT2);   // base moulding and its bevel
      SQ('dressed', 0.65, 0.7, 1.96, 'nsew');                                                     // the die (the tablets go on it)
      cone(A, 'dressed', f.x, f.z, 0.65 * Math.SQRT2, 1.96, 2.04, 4, SD, 0.82 * Math.SQRT2); SQ('dressed', 0.82, 2.04, 2.14);   // cornice
      SQ('dressed', 0.7, 2.14, 2.26); SQ('dressed', 0.45, 2.26, 2.56, 'nsew');                  // cap, obelisk base
      const y0 = 2.56, y1 = 6.1, r0 = 0.38, r1 = 0.24, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      cone(A, 'dressed', f.x, f.z, 0.45 * Math.SQRT2, 2.56, 2.6, 4, SD, r0 * Math.SQRT2);
      for (let k = 0; k < 4; k++) { const [ax, az] = C[k], [bx, bz] = C[(k + 1) % 4], nx = (ax + bx) / 2, nz = (az + bz) / 2, t = (r0 - r1) / (y1 - y0);
        A.quad('dressed', [f.x + bx * r0, y0 + 0.04, f.z + bz * r0], [f.x + bx * r1, y1, f.z + bz * r1], [f.x + ax * r1, y1, f.z + az * r1], [f.x + ax * r0, y0 + 0.04, f.z + az * r0], SD, [nx, t, nz]);
        A.tri('dressed', [f.x + bx * r1, y1, f.z + bz * r1], [f.x, 6.5, f.z], [f.x + ax * r1, y1, f.z + az * r1], SD, [nx, 0.6, nz]); }
      colABox(cols, f.x - W2, f.z - W2, f.x + W2, f.z + W2, 0, 0.95, 'monument');
      colABox(cols, f.x - 0.82, f.z - 0.82, f.x + 0.82, f.z + 0.82, 0.95, 6.5, 'monument');
    } else if (f.kind === 'basin') {
      // an Alsace market fountain: octagonal basin on a step, coping, water; a column with four iron spouts (its shaft, capital and pine cone are turned in squares.mjs)
      const n = 8, R = f.r, ri = R - 0.26, yw = f.h - 0.22, at = (r, a, y) => [f.x + r * Math.cos(a), y, f.z + r * Math.sin(a)];
      cyl(A, 'stone', f.x, f.z, R + 0.4, -0.1, 0.14, n, STONE1);                                                    // the step
      for (let k = 0; k < n; k++) { const a0 = 2 * Math.PI * (k - 0.5) / n, a1 = 2 * Math.PI * (k + 0.5) / n, am = (a0 + a1) / 2;
        A.quad('stone', at(R, a0, 0.14), at(R + 0.4, a0, 0.14), at(R + 0.4, a1, 0.14), at(R, a1, 0.14), STONE1, UP);
        A.quad('sandstone', at(ri, a0, f.h), at(R + 0.05, a0, f.h), at(R + 0.05, a1, f.h), at(ri, a1, f.h), WHITE, UP);   // coping
        A.quad('sandstone', at(ri, a0, yw), at(ri, a0, f.h), at(ri, a1, f.h), at(ri, a1, yw), WHITE, [-Math.cos(am), 0, -Math.sin(am)]);
        A.tri('water', [f.x, yw, f.z], at(ri, a1, yw), at(ri, a0, yw), WHITE, UP); }
      cyl(A, 'sandstone', f.x, f.z, R, 0.14, f.h - 0.08, n, WHITE); cyl(A, 'sandstone', f.x, f.z, R + 0.05, f.h - 0.08, f.h, n, WHITE);
      obox(A, 'sandstone', f.x, f.z, 1, 0, 0.38, 0.38, yw, 1.45, WHITE, 'tnsew');                                // column base
      for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4, c = Math.cos(a), sn = Math.sin(a);
        obox(A, 'metal', f.x + c * 0.4, f.z + sn * 0.4, c, sn, 0.2, 0.03, 1.12, 1.17, WHITE, 'tnsew');             // spout
        obox(A, 'metal', f.x + c * 0.26, f.z + sn * 0.26, c, sn, 0.04, 0.09, 1.04, 1.25, WHITE, 'tnsew'); }       // its lion-mask rose (the arcing streams: fountain.mjs)
      cols.push({ t: 'cyl', c: [f.x, f.h / 2, f.z], r: R + 0.05, hh: f.h / 2, tag: 'market fountain' });
      cols.push({ t: 'cyl', c: [f.x, 2.9, f.z], r: 0.45, hh: 2.9, tag: 'fountain column' });
    } else if (f.kind === 'railing') {
      if (!f.gap) { railing(A, cols, f.a[0], f.a[1], f.b[0], f.b[1], 0, 0, f.h); continue; }
      railing(A, cols, f.a[0], f.a[1], f.gap[0], f.a[1], 0, 0, f.h);
      railing(A, cols, f.gap[1], f.a[1], f.b[0], f.b[1], 0, 0, f.h);
    }
  }
  // doors the house kit does not build (the wharf doors, the villa tower): timber slabs proud of the wall
  for (const d of doors) {
    const [x, z] = d.p, [nx, nz] = d.n, wharf = d.level === 'wharf';
    const host = plots.find(p => P.inObb(p, x - nx * 0.2, z - nz * 0.2));
    if (host?.church) continue;                      // the church's doors are part of its portals (church.mjs)
    const y0 = wharf ? CANAL.yWharf : (host?.pave > 0 ? 0.12 : 0), y1 = y0 + (wharf ? 2.1 : 2.4);
    obox(A, 'door', x + nx * 0.04, z + nz * 0.04, -nz, nx, 0.6, 0.06, y0, y1, WHITE, 'tnsew');
  }
}

// ---------------------------------------------------------------- outside the walls: fields, the canal going on, hazy hills
function buildFar(A) {
  // inside the far grid's first ring the land is outland.mjs's (you can walk on it); out here the canal goes on between its banks
  const R = 1500, { water, yWater, yWaterLow, yBed } = CANAL, r1 = rimR(), xo = TOWN.wallIn + TOWN.wallT, bk = 17;
  for (const s of [-1, 1]) {
    const xa = s < 0 ? -R : TOWN.x1, xb = s < 0 ? -TOWN.x1 : R, y = s < 0 ? yWater : yWaterLow;
    A.quad('water', [xa, y, -water], [xa, y, water], [xb, y, water], [xb, y, -water], WHITE, UP, 'far');
    A.quad('bed', [xa, yBed, -water], [xa, yBed, water], [xb, yBed, water], [xb, yBed, -water], WHITE, UP, 'far');
    for (const t of [-1, 1]) {
      const xe = r1 - 4, L = towY(s * R), g = farHazed(hexRGB('#6f7a4c'), 900);
      for (let k = 0, a = xo; a < R; k++) {                                     // the canal's stone edge, down with the ramp below the lock
        const b = a < 190 ? a + 6 : R, ya = towY(s * a), yb = towY(s * b);
        A.quad('quay', [s * a, yBed, t * water], [s * a, ya + 0.02, t * water], [s * b, yb + 0.02, t * water], [s * b, yBed, t * water], WHITE, [0, 0, -t], 'far');
        if (a < 440) for (let q = a; q < Math.min(b, 440) - 1e-6; q += 6) { const e = Math.min(q + 6, b), c = (0.86 + 0.1 * Math.abs(Math.sin(q * 3.7))); A.quad('stone', [s * q, towY(s * q) + 0.05, t * water], [s * q, towY(s * q) + 0.05, t * (water + 0.42)], [s * e, towY(s * e) + 0.05, t * (water + 0.42)], [s * e, towY(s * e) + 0.05, t * water], [c, c, c], UP, 'far'); }   // its coping
        a = b;
      }
      A.quad('hills', [s * xe, L, t * water], [s * xe, L, t * 8.7], [s * R, L, t * 8.7], [s * R, L, t * water], g, UP, 'far');
      A.quad('hills', [s * xe, L, t * 8.7], [s * xe, 0, t * bk], [s * R, 0, t * bk], [s * R, L, t * 8.7], g, [0, 1, 0], 'far');
      A.quad('hills', [s * xe, -0.02, t * bk], [s * xe, -0.02, t * 60], [s * R, -0.02, t * 60], [s * R, -0.02, t * bk], g, UP, 'far');
    }
  }
  // the valley: a polar grid of baked terrain (plan.mjs VALLEY / valleyY), coloured by what grows there and faded
  // toward the fog colour with distance (the material ignores scene fog, so far ridges stay faintly visible).
  // Vineyards go to their own bucket (tex.mjs M.vines draws the rows); the chateau's hill is built finer by valley.mjs.
  const radii = farRadii(), NA = FAR_NA;
  const pts = radii.map(r => Array.from({ length: NA }, (_, k) => { const a = 2 * Math.PI * k / NA, x = r * Math.cos(a), z = r * Math.sin(a); return [x, P.valleyY(x, z), z]; }));
  for (let j = RING; j + 1 < radii.length; j++) for (let k = 0; k < NA; k++) {
    const a = pts[j][k], b = pts[j][(k + 1) % NA], c = pts[j + 1][(k + 1) % NA], d = pts[j + 1][k];
    const cx = (a[0] + c[0]) / 2, cz = (a[2] + c[2]) / 2;
    if (farSkip(cx, cz) || upCell(j, k)) continue;   // (the walkable hill and the wine village are upland.mjs's)
                                             // the canal's band; the chateau's hill (valley.mjs)
    const cy = (a[1] + b[1] + c[1] + d[1]) / 4, slope = Math.abs(c[1] - a[1]) / Math.hypot(c[0] - a[0], c[2] - a[2]);
    const kind = farKind(cx, cz, cy, slope);
    A.quad(kind === 'vine' ? 'vines' : 'hills', a, b, c, d, farHazed(farCol(kind, cx, cz), Math.hypot(cx, cz)), UP, 'far');
  }
}
// the far terrain: shared with valley.mjs (its finer patch on the chateau's hill, trees and roads standing on it)
export const FAR_NA = 180;
export function farRadii() { const V = P.VALLEY, r = []; for (let x = V.r0; x < V.r1 * 1.001; x *= 1.075) r.push(Math.min(x, V.r1)); return r; }
export const inCastleHill = (x, z) => Math.hypot(x - P.VALLEY.chateau.x, z - P.VALLEY.chateau.z) < 230;
export const farSkip = (cx, cz) => (Math.hypot(cx, cz) < 1500 && Math.abs(cz) < 16) || inCastleHill(cx, cz);
// what grows there: lake, chaumes (open summits), forest, vineyard, fields
export function farKind(x, z, y, slope) {
  const V = P.VALLEY, L = V.lake; if (Math.hypot((x - L.x) / L.rx, (z - L.z) / L.rz) < 1) return 'lake';
  if (z < 0 && y > 470) return 'chaume';
  const c = V.chateau, dc = Math.hypot(x - c.x, z - c.z);
  if (dc < 210 && z > c.z + 25 && Math.abs(x - c.x) < 95) return 'vine';            // the castle's knoll: vines on its town face,
  if (dc < 170) return 'forest';                                                   // woods all round the rest
  if (y > (z < 0 ? 240 : 150) || slope > 0.55) return 'forest';
  if (z < 0 && y > 25) return 'vine';                                           // vineyards in October
  return 'field';
}
export function farCol(kind, x, z) {
  const n = vnoise2(x, z), C = hexRGB;
  if (kind === 'lake') return C('#6f8086');
  if (kind === 'chaume') return C(n > 0 ? '#9c9672' : '#8d8a6a');
  if (kind === 'forest') return C(n > 0.3 ? '#3d5240' : n > -0.3 ? '#34493a' : '#4a5a3a');
  if (kind === 'vine') { const a = Math.floor(x / 60), b = Math.floor(z / 45), m = (a * a * 3 + b * 7 + a * b) % 5; return C((m + 5) % 5 < 2 ? '#7a7a42' : '#8a8248'); }   // (parcels as they fell to their owners, not a chessboard; outside.mjs draws the same ones)
  return C(n > 0.4 ? '#7d7f4c' : n > -0.2 ? '#66784a' : '#8a7e52');
}
export function farHazed(col) { return col; }                                // the haze is worked out per pixel by the distance you see it from (tex.mjs airHaze), so it is right on foot out there too
const vnoise2 = (x, z) => Math.sin(x * 0.013 + z * 0.007) * Math.cos(z * 0.011 - x * 0.005);

// ---------------------------------------------------------------- everything
export function buildTown(THREE) {
  const A = new Acc(), cols = [], plots = P.plots(), doors = P.doors();
  if (!P.BENCHES.some(b => b.land)) P.BENCHES.push(...layoutLand().benches.map(b => ({ ...b, land: true })));   // the benches out in the fields: drawn, sat on and bumped into like the town's
  const uppers = pickUppers(P); CAVES = pickCellars(P, uppers);   // the houses with real floors upstairs, their stair hall behind the back door; the cellars under some of them
  buildGardenWalls(A, cols, buildGround(A, plots)); buildLaneRibbons(A);
  buildPark(A, cols);
  buildCanal(A, cols);
  buildBridges(A, cols, THREE);
  buildStairs(A, cols);
  buildWaterGates(A, cols, plots);
  const up = windowTable(uppers);                               // their windows flagged
  const shops = new Map(), chimneys = [], windows = [], houseDoors = [], shopFronts = [], awnings = [], shutters = [], roofs = [], vents = [], steps = [], sills = [], balc = [], placed = buildHouses(A, cols, plots, doors, { hexRGB, colBox, obox, abox, cyl, cone, shops, chimneys, windows, houseDoors, shopFronts, awnings, shutters, roofs, vents, steps, sills, balc, up });
  A.rub = 1;
  designUppers(uppers, { roofs });
  const perch = openBalconies(A, cols, uppers, { balc, sills, hexRGB });   // French doors onto the iron balconies (perches.mjs, high.mjs)
  const up2 = openRoofs(A, cols, uppers, { roofs, windows, sills, hexRGB }); perch.doors.push(...up2.doors);   // roof terraces and a skylight (terraces.mjs)
  for (const K of CELLARS) {                                    // a cellar: the room's frame as the house kit would give it, a plank door
    const n = K.door.n, r = [-n[1], n[0]], o = K.door.p, yW = CANAL.yWharf, [dw, dh] = K.c.door;
    const F = { o, r, n, hw: K.hw, W: (s, y, d) => [o[0] + r[0] * s + n[0] * d, y, o[1] + r[1] * s + n[1] * d], out: [n[0], 0, n[1]], inn: [-n[0], 0, -n[1]], R: [r[0], 0, r[1]], L: [-r[0], 0, -r[1]] };
    const p = { id: K.I.plot, cx: K.cx, cz: K.cz, ux: K.ux, uz: K.uz, hw: K.pw, hd: K.pd };
    shops.set(K.I.plot, { p, F, h: { s0: -dw / 2, s1: dw / 2, y0: yW, y1: yW + dh }, house: true, plank: true, rd: K.c.front - 0.06, ds0: -dw / 2, ds1: dw / 2, yD: yW, yT: yW + dh,
      fcol: hexRGB('#5a4632'), frameCol: hexRGB('#5a4632'), spans: [], wins: [], y0: yW - 0.3, e: 0, floor: yW, ceil: yW + 2.6 });
    placed.add(K.door.id);
  }
  const CD = buildChurch(A, cols, THREE, { colBox, hollow: true });
  { const Q = P.turretStair(), r = Q.R + 0.12; A.quad('flags', [Q.x - r, 0, Q.z - r], [Q.x - r, 0, Q.z + r], [Q.x + r, 0, Q.z + r], [Q.x + r, 0, Q.z - r], [0.72, 0.69, 0.64], UP); }   // and under the eight-sided stair turret: its plot is a square, sky showed through at the corners and the doorstep
  A.quad('flags', [P.CHURCH_X0 - 0.02, 0, P.CHURCH_ZC - 2.75], [P.CHURCH_X0 - 0.02, 0, P.CHURCH_ZC + 2.75], [P.CHURCH_X0 + 1.12, 0, P.CHURCH_ZC + 2.75], [P.CHURCH_X0 + 1.12, 0, P.CHURCH_ZC - 2.75], [0.72, 0.69, 0.64], UP);   // the west portal's threshold (the square's paving stops at the walls: you looked under the doors at the sky)
  const fascias = P.INTERIORS.flatMap(I => { const S = shops.get(I.plot); if (!S?.F?.hw || !S.spans || S.house || S.carriage) return []; const o = S.F.W(0, S.h.y1, -(-S.gz - 0.1 - 0.16)); return [{ id: I.id, o, r: S.F.r, n: S.F.n, y: S.h.y1, w: S.F.hw * 2, awn: awnings.some(q => q.id === I.plot), low: S.ceil - S.floor < 3 }]; });   // the boards over the shopfronts (fascia.mjs)
  const interiors = P.INTERIORS.map(I => buildInterior(A, cols, I, shops.get(I.plot), { hexRGB, colBox })).filter(Boolean);
  interiors.push(buildNave(A, cols, THREE, CD, { hexRGB, colBox }));                // the church's inside (step 9p)
  buildPavements(A, cols, plots);
  buildWalls(A, cols, plots);
  buildFeatures(A, cols, doors.filter(d => !placed.has(d.id)), plots);
  const ferme = buildFerme(A, cols, { hexRGB, groundAt: groundY });               // the farm outside the south-east gate (fermeplan.mjs)
  const HA = new Acc(), high = { parts: HA.parts, perch, ...buildWallWalk(HA, cols, P, { abox, hexRGB, gate: plots.find(p => p.lm?.waterArch) }) }; high.lamps.push(...up2.lamps); high.places = up2.places;   // the walk along the town wall (its own meshes: high.mjs)
  const lanes = [];                                                                  // passages, the well, yards, the orchard: after all colliders (below)
  const VT = { windows: [], steps: [], shutters: [], vchim: [] }, castle = buildCastleNear(A), village = buildVillageNear(A, cols, buildHouses, { Acc, hexRGB, colBox, obox, abox, cyl, cone }, VT); interiors.push(...village.interiors); buildOratory(A, cols, { hexRGB, colBox }); const mill = buildMill(A, cols, { hexRGB, colBox }); interiors.push(mill.interior);   // the ruin (castle.mjs) and Haut-Val (hautval.mjs)
  cols.push({ t: 'mesh', v: castle.solid, i: Uint32Array.from({ length: castle.solid.length / 3 }, (_, k) => k), tag: 'castle' }); { const U = buildUp(); cols.push({ t: 'mesh', v: U.pos, i: U.idx, tag: 'land' }); }
  buildFar(A);
  // the ground the streets stand on (the hill, the canal and the lock have their own)
  const { wharf, water } = CANAL, lx = CANAL.wharfX[1];
  for (const s of [-1, 1]) {
    const holes = CELLARS.filter(K => Math.sign(K.door.p[1]) === s).map(K => [K.cx - K.pw, K.cz - K.pd, K.cx + K.pw, K.cz + K.pd]);
    for (const K of CAVES.values()) if (Math.sign(K.dig[1]) === s) holes.push(K.dig);
    for (const [a, b, c, d] of subRects([-EDGE.x, s < 0 ? EDGE.zn : wharf, EDGE.x, s < 0 ? -wharf : GATE.zOut], holes)) colABox(cols, a, b, c, d, -1, 0, 'ground');
    colABox(cols, lx, s < 0 ? -wharf : water, EDGE.x, s < 0 ? -water : wharf, -1, 0, 'ground by the lock');
  }
  { const L = buildLand(); cols.push({ t: 'mesh', v: L.pos, i: L.idx, tag: 'land' }, ...landColliders()); }   // outside the walls: the triangles that are drawn (outland.mjs)
  for (const t of P.TREES) cols.push({ t: 'box', c: [t.p[0], P.terrainY(t.p[0], t.p[1]) + 1.5, t.p[1]], h: [0.2, 1.5, 0.2], yaw: 0, tag: 'tree' });
  for (const b of P.BENCHES) cols.push({ t: 'box', c: [b.p[0], (b.y ?? 0) + 0.25, b.p[1]], h: [0.9, 0.25, 0.3], yaw: Math.atan2(b.face[0], b.face[1]), tag: 'bench' });
  for (const b of P.PARTERRE?.beds ?? []) { const H = P.PARTERRE.hedge, y = P.PARTERRE.y + H.h / 2;   // the parterre's box edging
    for (const [x0, z0, x1, z1] of [[b[0], b[1], b[2], b[1] + H.w], [b[0], b[3] - H.w, b[2], b[3]], [b[0], b[1], b[0] + H.w, b[3]], [b[2] - H.w, b[1], b[2], b[3]]])
      cols.push({ t: 'box', c: [(x0 + x1) / 2, y, (z0 + z1) / 2], h: [(x1 - x0) / 2, H.h / 2, (z1 - z0) / 2], yaw: 0, tag: 'hedge' }); }
  if (P.PARTERRE?.viewing) for (const q of [P.PARTERRE.viewing, P.PARTERRE.telescope]) cols.push({ t: 'box', c: [q[0], 9.6, q[1]], h: [0.32, 0.6, 0.32], yaw: 0, tag: 'belvedere fixture' });
  lanes.push(buildLanes(HA, cols, P, null, { obox, abox, cyl, cone, colBox, surf: SURF_OUT, yards: YARDS, kitchens: KGARD, windows, plots, lamps: high.lamps }));
  for (const m of P.MARKET ?? []) cols.push({ t: 'box', c: [m.x, 0.45, m.z], h: [1.35, 0.45, 0.52], yaw: 0, tag: 'market stall' });   // the market tables
  for (const m of P.MARKET ?? []) cols.push({ t: 'box', c: [m.x, 1.2, m.z - m.face * 0.13], h: [1.49, 1.2, 0.78], yaw: 0, tag: 'chalet' });   // Advent's chalets over them and the fir on the square (advent.mjs): switched on for their weeks
  cols.push({ t: 'box', c: [FIR.x, 1.5, FIR.z], h: [FIR.r, 1.5, FIR.r], yaw: Math.PI / 8, tag: 'noel' });
  for (const g of P.GRAVES ?? []) {                                   // the churchyard: kerbs and headstones
    const y = P.terrainY(g.p[0], g.p[1]);
    cols.push({ t: 'box', c: [g.p[0], y + 0.08, g.p[1] + 0.97], h: [0.46, 0.08, 0.95], yaw: 0, tag: 'grave' });
    if (g.kind !== 3) cols.push({ t: 'box', c: [g.p[0], y + 0.55, g.p[1] - 0.03], h: [0.3, 0.55, 0.12], yaw: 0, tag: 'headstone' });
  }
  for (const b of P.BOLLARDS) cols.push({ t: 'box', c: [b.p[0], b.y + 0.23, b.p[1]], h: [0.17, 0.23, 0.17], yaw: 0, tag: 'bollard' });
  for (const b of P.BINS) cols.push({ t: 'box', c: [b.p[0], 0.45, b.p[1]], h: [0.2, 0.45, 0.2], yaw: 0, tag: 'bin' });
  P.BIKE_STANDS.forEach((b, i) => { const bike = (P.FURNITURE?.bikes ?? []).includes(i), l = bike ? 0.9 : 0.4, w = bike ? 0.16 : 0.03;    // a parked bike is longer and wider than its hoop
    cols.push({ t: 'box', c: [b.p[0], 0.5, b.p[1]], h: b.along === 'z' ? [w, 0.5, l] : [l, 0.5, w], yaw: 0, tag: 'bike stand' }); });
  if (P.FURNITURE?.morris) { const [x, z] = P.FURNITURE.morris; cols.push({ t: 'box', c: [x, P.terrainY(x, z) + 1.8, z], h: [0.6, 1.8, 0.6], yaw: 0, tag: 'morris column' }); }
  if (P.FURNITURE?.postbox) { const [x, z] = P.FURNITURE.postbox; cols.push({ t: 'box', c: [x, P.terrainY(x, z) + 0.7, z - 0.07], h: [0.2, 0.7, 0.2], yaw: 0, tag: 'letter box' }); }
  for (const e of P.PROPS) { const h = P.PROP_BOX[e.m]; if (!h || e.wall) continue;
    cols.push({ t: 'box', c: [e.p[0], (e.y ?? P.terrainY(e.p[0], e.p[1])) + (e.dy || 0) + h[1], e.p[1]], h, yaw: e.yaw || 0, tag: e.m }); }
  for (const l of P.LAMPS) cols.push({ t: 'box', c: [l.p[0], P.terrainY(l.p[0], l.p[1]) + 1.5, l.p[1]], h: [0.09, 1.5, 0.09], yaw: 0, tag: 'lamp' });
  for (const f of P.FLAGS ?? []) { const gy = P.terrainY(f.p[0], f.p[1]); colBox(cols, f.p[0], f.p[1], 1, 0, 0.06, 0.06, gy, gy + f.h, 'flagpole'); }   // flag poles
  cols.push(...cellarColliders(CAVES));                          // the cellars under the houses: stairs, walls, what stands in them
  const street = layoutStreet(P, { plots, windows, houseDoors, shopFronts, interiors }); cols.push(...street.colliders);   // signs, bollards, hydrants, corner stones, tree guards (street-plan.mjs)
  const facade = layoutFacades(P, { plots, windows, houseDoors, shopFronts, interiors, doors, sills, balc, cols, terraces: up2.places }); cols.push(...facade.colliders); high.seats.push(...bistroSeats(facade, balc));   // washing, sill pots, leaning bicycles, mats (facade-plan.mjs)
  return { ferme, lanes: lanes[0], high, castle, village: { ...village, vchim: VT.vchim }, street, facade, sills, balc, parts: A.parts, tris: A.tris, colliders: cols, plots, doors: [...doors, ...village.doors, mill.door], interiors, chimneys, windows: [...windows, ...VT.windows], houseDoors, shopFronts, fascias, awnings, shutters: [...shutters, ...VT.shutters], surf: SURF_OUT, kgardens: KGARD, roofs, vents, steps: [...steps, ...VT.steps], uppers, caves: CAVES, upWindows: up.n() };
}
