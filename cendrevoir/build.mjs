// Cendrevoir step 1: plan.mjs -> blockout geometry (per material, per 80 x 100 m chunk) and colliders.
// buildTown(THREE) runs in the browser and in Node (tests). Geometry is non-indexed triangle soup with
// world-space UVs, so every surface gets the same texel density (pixel rule: 32 texels per metre).
// Every face is written with the direction it must face; Acc.tri flips the winding when needed.
import * as P from './plan.mjs';
import { buildChurch } from './church.mjs';

const { CANAL, BRIDGES, BRIDGE, STAIRS, STAIR, TOWN, PARK, PARK_STAIR, FEATURES } = P;

// metres per texture repeat; the canvases in tex.mjs are 32 px per metre
export const TILE = { setts: 2, flags: 2, grass: 2, wharf: 2, brick: 2, quay: 2, stone: 4, plaster: 2, roof: 2, door: 2, metal: 2, wood: 2, bed: 4, water: 4, far: 8, hills: 64, sandstone: 4, glaze: 3.75, glass: 2, louvre: 1, openwork: 2 };

const CHUNK_W = 80, CHUNK_D = 100;
export function chunkOf(x, z) {
  if (x < TOWN.x0 - 2 || x > TOWN.x1 + 2 || z < TOWN.z0 - 2 || z > TOWN.z1 + 2) return 'far';
  const i = Math.min(2, Math.max(0, Math.floor((x - TOWN.x0) / CHUNK_W))), j = Math.min(2, Math.max(0, Math.floor((z - TOWN.z0) / CHUNK_D)));
  return `${i}${j}`;
}

// colours are given in sRGB hex; vertex colours are linear
export function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }
const WHITE = [1, 1, 1], UP = [0, 1, 0], DOWN = [0, -1, 0];

// ---------------------------------------------------------------- triangle accumulator
class Acc {
  constructor() { this.parts = new Map(); this.tris = 0; }
  bucket(mat, key) { const k = mat + '|' + key; let b = this.parts.get(k); if (!b) this.parts.set(k, b = { mat, chunk: key, p: [], n: [], u: [], c: [] }); return b; }
  // one flat triangle; `face` = the direction it must face (winding flipped to match)
  tri(mat, a, b, c, col = WHITE, face = null, chunk = null) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    const B = this.bucket(mat, chunk ?? chunkOf((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3)), T = TILE[mat] || 2;
    for (const v of [a, b, c]) { B.p.push(v[0], v[1], v[2]); B.n.push(nx, ny, nz); const [s, t] = uvOf(v, nx, ny, nz); B.u.push(s / T, t / T); B.c.push(col[0], col[1], col[2]); }
    this.tris++;
  }
  quad(mat, a, b, c, d, col, face, chunk) { this.tri(mat, a, b, c, col, face, chunk); this.tri(mat, a, c, d, col, face, chunk); }
}
// world-space UV: floors (x, z); walls (along the wall, y); slopes (along the ridge, up the slope)
function uvOf(v, nx, ny, nz) {
  if (Math.abs(ny) > 0.92) return [v[0], v[2]];
  let hx = -nz, hz = nx; const hl = Math.hypot(hx, hz); hx /= hl; hz /= hl;
  const sx = ny * hz, sy = nz * hx - nx * hz, sz = -ny * hx, sl = Math.hypot(sx, sy, sz);
  return [v[0] * hx + v[2] * hz, (v[0] * sx + v[1] * sy + v[2] * sz) / sl];
}

// oriented box: centre (x, z), unit u = (ux, uz), n = (-uz, ux); half sizes hw (u), hd (n); y0..y1
// faces: t top, b bottom, s (-n), n (+n), w (-u), e (+u)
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
const SURF = { none: 0, setts: 1, flags: 2, grass: 3 }, SURF_NAME = ['', 'setts', 'flags', 'grass'];
const inCanal = (x, z) => Math.abs(z) < (x < CANAL.wharfX[1] ? CANAL.wharf : CANAL.water);
const inParkMesh = (x, z) => x > PARK.x0 && x < PARK.x1 && z > PARK.z0 - 1.2 && z < PARK.z1;
function surfaceAt(x, z, plots) {
  if (inParkMesh(x, z) || inCanal(x, z)) return SURF.none;
  for (const s of P.SPACES) if (s.kind !== 'park' && P.inRect(s.rect, x, z)) return SURF[s.surface];
  for (const w of P.WAYS) if (P.inWay(w, x, z)) return SURF.setts;
  for (const p of plots) if (P.inObb(p, x, z, 0.3)) return SURF.setts;      // under buildings (hidden)
  return SURF.grass;                                                       // yards and gardens
}
function buildGround(A, plots) {
  const C = 0.5, NX = Math.round((TOWN.x1 - TOWN.x0) / C), NZ = Math.round((TOWN.z1 - TOWN.z0) / C), g = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) g[j * NX + i] = surfaceAt(TOWN.x0 + (i + 0.5) * C, TOWN.z0 + (j + 0.5) * C, plots);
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
}

// ---------------------------------------------------------------- the Belvedere hill and its stair
function buildPark(A, cols) {
  const x0 = PARK.x0, x1 = PARK.x1, z0 = PARK.z0 - 1.2, z1 = PARK.z1, nx = Math.round((x1 - x0) / 1.5), nz = Math.round((z1 - z0) / 1.5);
  const X = i => x0 + (x1 - x0) * i / nx, Z = j => z0 + (z1 - z0) * j / nz, v = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) v.push(X(i), P.terrainY(X(i), Z(j)), Z(j));
  const V = k => [v[3 * k], v[3 * k + 1], v[3 * k + 2]];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    A.tri('grass', V(a), V(c), V(d), WHITE, UP); A.tri('grass', V(a), V(d), V(b), WHITE, UP);
    idx.push(a, c, d, a, d, b);
  }
  cols.push({ t: 'mesh', v: new Float32Array(v), i: new Uint32Array(idx), tag: 'park' });
  // the stone stair on the main line: one 15 cm riser wherever the hill has risen 15 cm
  // uniform flights: 15 cm risers, treads as long as the face allows (30 cm for the 9 m terrace over 18 m)
  const n = Math.round(PARK.top / PARK_STAIR.riser), hw = PARK_STAIR.w / 2, tread = (PARK.zFoot - PARK.zTop) / n;
  const stairY = z => Math.min(PARK.top, Math.max(0, Math.ceil((PARK.zFoot - z) / tread - 1e-6) * PARK_STAIR.riser));
  let zf = PARK.zFoot;
  for (let k = 1; k <= n; k++) {
    const y = k * PARK_STAIR.riser, zb = PARK.zFoot - k * tread;
    abox(A, 'stone', -hw, zb, hw, zf, -0.3, y, WHITE, 'tnew');        // solid to the ground; risers face the climber (+z)
    colABox(cols, -hw, zb, hw, zf, -0.3, y, 'park stair');
    zf = zb;
  }
  // low cheek walls beside the stair, above whichever is higher: the steps or the bank
  for (const sx of [-1, 1]) {
    let zp = PARK.zFoot;
    for (let k = 1; k <= 13; k++) {
      const zz = PARK.zFoot + (PARK.zTop - PARK.zFoot) * k / 13, top = Math.max(P.terrainY(0, zp), P.terrainY(0, zz), stairY(zp), stairY(zz)) + 0.5;
      const xa = sx > 0 ? hw : -hw - 0.35, xb = sx > 0 ? hw + 0.35 : -hw;
      colABox(cols, xa, zz, xb, zp, -0.5, top, 'cheek wall');
      zp = zz;
    }
    // drawn as one sloped wall with a coping following the stair (0.55 m above the steps)
    const xa = sx > 0 ? hw : -hw - 0.35, xb = sx > 0 ? hw + 0.35 : -hw, zF = PARK.zFoot + 0.3, zT = PARK.zTop - 0.3, yF = 0.55, yT = PARK.top + 0.55;
    const out = [sx, 0, 0], inn = [-sx, 0, 0], up = [0, (zF - zT), PARK.top];        // coping faces up and toward the foot
    A.quad('stone', [xa, -0.3, zF], [xa, yF, zF], [xa, yT, zT], [xa, -0.3, zT], WHITE, sx > 0 ? inn : out);
    A.quad('stone', [xb, -0.3, zF], [xb, yF, zF], [xb, yT, zT], [xb, -0.3, zT], WHITE, sx > 0 ? out : inn);
    A.quad('stone', [xa, yF, zF], [xb, yF, zF], [xb, yT, zT], [xa, yT, zT], WHITE, up);
    A.quad('stone', [xa, -0.3, zF], [xa, yF, zF], [xb, yF, zF], [xb, -0.3, zF], WHITE, [0, 0, 1]);
    A.quad('stone', [xa, yT - 0.6, zT], [xa, yT, zT], [xb, yT, zT], [xb, yT - 0.6, zT], WHITE, [0, 0, -1]);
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

// ---------------------------------------------------------------- the canal
function buildCanal(A, cols) {
  const { water, wharf, yWharf, yWater, yWaterLow, yBed, parapetT, parapetH } = CANAL, [wx0, wx1] = CANAL.wharfX;
  const lx1 = CANAL.gates[1][0];
  for (const s of [-1, 1]) {
    const Zw = s * wharf, Ze = s * water, toC = [0, 0, -s];
    A.quad('quay', [wx0, yWharf, Zw], [wx0, 0, Zw], [wx1, 0, Zw], [wx1, yWharf, Zw], WHITE, toC);         // quay wall
    A.quad('wharf', [wx0, yWharf, Ze], [wx0, yWharf, Zw], [wx1, yWharf, Zw], [wx1, yWharf, Ze], WHITE, UP); // wharf
    A.quad('quay', [wx0, yBed, Ze], [wx0, yWharf, Ze], [wx1, yWharf, Ze], [wx1, yBed, Ze], WHITE, toC);    // wharf edge
    A.quad('quay', [wx1, yWharf, Ze], [wx1, 0, Ze], [wx1, 0, Zw], [wx1, yWharf, Zw], WHITE, [-1, 0, 0]);   // wharf end at the lock
    A.quad('quay', [wx1, yBed, Ze], [wx1, 0, Ze], [lx1, 0, Ze], [lx1, yBed, Ze], WHITE, toC);              // lock chamber wall
    const zlo = Math.min(Ze, Zw), zhi = Math.max(Ze, Zw);
    colABox(cols, wx0, zlo, wx1, zhi, yBed, yWharf, 'wharf');
    colABox(cols, wx0, s < 0 ? -wharf - 1 : wharf, wx1, s < 0 ? -wharf : wharf + 1, yWharf, 0, 'quay wall');
    colABox(cols, wx1, zlo, lx1, zhi, yBed, 0, 'lock wall');
    // no falling into the water from the wharf (boats and ladders come with step 5)
    colABox(cols, wx0, s < 0 ? -water - 0.1 : water - 0.05, wx1, s < 0 ? -water + 0.05 : water + 0.1, yWharf, yWharf + 1.1, 'water edge');
    // parapet along the street, open at the bridges and the stair landings
    const gaps = [...BRIDGES.map(b => [b.x - b.w / 2, b.x + b.w / 2]), ...STAIRS.filter(t => t.side === s).map(t => [t.xs - STAIR.w, t.xs])].sort((a, b) => a[0] - b[0]);
    let x = wx0;
    for (const [g0, g1] of [...gaps, [wx1, Infinity]]) {
      if (g0 - x > 0.05) {
        const zz = s * (wharf + parapetT / 2);
        obox(A, 'stone', (x + g0) / 2, zz, 1, 0, (g0 - x) / 2, parapetT / 2, 0, parapetH, WHITE, 'tnsew');
        colBox(cols, (x + g0) / 2, zz, 1, 0, (g0 - x) / 2, parapetT / 2, 0, parapetH + 0.3, 'parapet');
      }
      x = Math.max(x, g1);
    }
    // the parapet turns along the lock chamber as a railing (gaps for the two footbridges)
    const L = CANAL.lock, rz = s * (water + 0.08);
    for (const [r0, r1] of [[wx1, L.x0 - L.walk / 2], [L.x0 + L.walk / 2, L.x1 - L.walk / 2], [L.x1 + L.walk / 2, lx1]]) railing(A, cols, r0, rz, r1, rz, 0, 0);
    railing(A, cols, wx1 + 0.05, s * (wharf + parapetT), wx1 + 0.05, rz, 0, 0);
  }
  // water: upper pool to the lower lock gate, lower pool beyond; the bed under both
  A.quad('water', [TOWN.x0, yWater, -water], [TOWN.x0, yWater, water], [CANAL.lock.x1, yWater, water], [CANAL.lock.x1, yWater, -water], WHITE, UP);
  A.quad('water', [CANAL.lock.x1, yWaterLow, -water], [CANAL.lock.x1, yWaterLow, water], [TOWN.x1, yWaterLow, water], [TOWN.x1, yWaterLow, -water], WHITE, UP);
  A.quad('bed', [TOWN.x0, yBed, -water], [TOWN.x0, yBed, water], [TOWN.x1, yBed, water], [TOWN.x1, yBed, -water], WHITE, UP);
  // lock gates (leaves drawn closed straight across) and their footbridges with handrails
  for (const g of [CANAL.lock.x0, CANAL.lock.x1]) {
    const w2 = CANAL.lock.walk / 2;
    abox(A, 'wood', g - 0.22, -water, g + 0.22, water, yBed, -0.2, WHITE, 'tew');
    abox(A, 'metal', g - w2, -water, g + w2, water, -0.12, 0.02, WHITE, 'tbew');
    colABox(cols, g - w2, -water, g + w2, water, -0.4, 0.02, 'footbridge');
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
    for (let k = 0; k < pa.count; k += 3) A.tri('stone', V(k), V(k + 1), V(k + 2));
    cols.push({ t: 'mesh', v: new Float32Array(pa.array), i: Uint32Array.from({ length: pa.count }, (_, k) => k), tag: 'bridge ' + b.id });
    g.dispose(); if (ng !== g) ng.dispose();
    // parapets following the hump, 0.95 m over the deck, joining the quay parapets
    for (const sx of [-1, 1]) {
      const xc = b.x + sx * (b.w / 2 - parapetT / 2), h2 = parapetT / 2, Z1 = wharf + parapetT, n = 14;
      for (let k = 0; k < n; k++) {
        const za = -Z1 + 2 * Z1 * k / n, zb = -Z1 + 2 * Z1 * (k + 1) / n, ya = deckY(za), yb = deckY(zb);
        A.quad('stone', [xc - h2, ya, za], [xc - h2, ya + 0.95, za], [xc - h2, yb + 0.95, zb], [xc - h2, yb, zb], WHITE, [-1, 0, 0]);
        A.quad('stone', [xc + h2, ya, za], [xc + h2, ya + 0.95, za], [xc + h2, yb + 0.95, zb], [xc + h2, yb, zb], WHITE, [1, 0, 0]);
        A.quad('stone', [xc - h2, ya + 0.95, za], [xc + h2, ya + 0.95, za], [xc + h2, yb + 0.95, zb], [xc - h2, yb + 0.95, zb], WHITE, UP);
      }
      for (const s of [-1, 1]) A.quad('stone', [xc - h2, 0, s * Z1], [xc - h2, 0.95, s * Z1], [xc + h2, 0.95, s * Z1], [xc + h2, 0, s * Z1], WHITE, [0, 0, s]);
      colBox(cols, xc, 0, 1, 0, h2, Z1, -0.2, hump + 1.25, 'bridge parapet');
    }
  }
}

// ---------------------------------------------------------------- wharf stairs (along the quay wall, landing through the parapet)
function buildStairs(A, cols) {
  const { wharf, yWharf } = CANAL, rise = -yWharf / STAIR.risers;
  for (const s of STAIRS) {
    const za = Math.min(s.side * (wharf - STAIR.w), s.side * wharf), zb = Math.max(s.side * (wharf - STAIR.w), s.side * wharf);
    abox(A, 'stone', s.xs - STAIR.w, za, s.xs, zb, yWharf, 0, WHITE, 'tnsew');
    colABox(cols, s.xs - STAIR.w, za, s.xs, zb, yWharf, 0, 'stair landing');
    for (let k = 1; k < STAIR.risers; k++) {
      const x0 = s.xs + (k - 1) * STAIR.tread, y = -k * rise;
      abox(A, 'stone', x0, za, x0 + STAIR.tread, zb, yWharf, y, WHITE, 'tnse');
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
function buildPlots(A, cols, plots) {
  const { yBed, water } = CANAL;
  for (const p of plots) {
    if (p.church) continue;                         // the church draws itself (church.mjs)
    const lm = p.lm, col = hexRGB(p.col), rc = hexRGB(p.roofCol);
    const yb = Math.min(...P.obbCorners(p).map(([x, z]) => P.terrainY(x, z))) - 0.3;
    if (lm?.waterArch) {            // water gate: solid down to the bed beside the canal, a span over the water
      const [x0, , x1] = lm.box;
      for (const s of [-1, 1]) {
        const za = s < 0 ? -21 : water, zb = s < 0 ? -water : 21;
        abox(A, p.wall, x0, za, x1, zb, yBed, p.eaves, col, 'nsew');
        colABox(cols, x0, za, x1, zb, yBed, p.eaves, 'water gate');
        abox(A, p.wall, x0, s < 0 ? -21 : 15, x1, s < 0 ? -15 : 21, p.eaves, lm.towers, col, 'nsew');
        roofOf(A, { cx: (x0 + x1) / 2, cz: s * 18, ux: 1, uz: 0, hw: (x1 - x0) / 2, hd: 3, eaves: lm.towers, roof: 'hip', pitch: 52, wall: p.wall }, rc, col);
      }
      abox(A, p.wall, x0, -water, x1, water, -0.4, p.eaves, col, 'bew');
      colABox(cols, x0, -water, x1, water, -0.4, p.eaves, 'water gate arch');
      A.quad('roof', [x0, p.eaves, -15], [x0, p.eaves, 15], [x1, p.eaves, 15], [x1, p.eaves, -15], rc, UP);
      continue;
    }
    const y0 = p.under > 0 ? p.under : yb;
    obox(A, p.wall, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0, p.eaves, col, p.under > 0 ? 'nsewb' : 'nsew');
    roofOf(A, p, rc, col);
    colBox(cols, p.cx, p.cz, p.ux, p.uz, p.hw, p.hd, y0, p.eaves, 'building ' + p.id);
    if (lm?.oriel) {                // corbelled oriel turret on the corner, from the first floor up
      const o = lm.oriel, top = p.eaves + 1.5;
      cyl(A, p.wall, o.x, o.z, o.r, o.y0, top, 8, col);
      cone(A, p.wall, o.x, o.z, o.r, o.y0, o.y0 - 1.3, 8, col, 0.25, true);
      cone(A, 'roof', o.x, o.z, o.r + 0.15, top, top + o.cone, 8, rc);
    }
    if (lm?.turret) {               // the villa's round tower on the main line
      const t = lm.turret;
      cyl(A, p.wall, t.x, t.z, t.r, yb, t.h, t.sides, col);
      cone(A, 'roof', t.x, t.z, t.r + 0.2, t.h, t.h + t.cone, t.sides, rc);
      cols.push({ t: 'cyl', c: [t.x, (yb + t.h) / 2, t.z], r: t.r * Math.cos(Math.PI / t.sides), hh: (t.h - yb) / 2, tag: 'turret' });
    }
    if (lm?.gate) {                 // closed town gate: timber doors on the street face
      const gx = (lm.box[0] + lm.box[2]) / 2;
      abox(A, 'door', gx - 3, lm.box[1] - 0.1, gx + 3, lm.box[1], 0, 5.2, WHITE, 'tsew');
    }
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
    const built = plots.some(p => P.inObb(p, (x + x1) / 2, -zn + 0.3));         // a house built against the wall hides its inner face
    const f = 't' + (built ? '' : 'n') + 's' + (first || topAt(x - 2) < top ? 'w' : '') + (last || topAt(x1) < top ? 'e' : '');
    abox(A, 'stone', x, -zn - t, x1, -zn, -0.3, top, WHITE, f);
    colABox(cols, x, -zn - t, x1, -zn, -0.3, top, 'wall');
  }
  abox(A, 'stone', -xi - t, zs, xi + t, zs + t, -0.3, H, WHITE, 'tnsew'); colABox(cols, -xi - t, zs, xi + t, zs + t, -0.3, H, 'wall');
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -xi - t : xi, x1 = s < 0 ? -xi : xi + t;
    for (const [z0, z1] of [[-zn, -CANAL.water], [CANAL.water, zs]]) { abox(A, 'stone', x0, z0, x1, z1, CANAL.yBed, H, WHITE, 'tnsew'); colABox(cols, x0, z0, x1, z1, CANAL.yBed, H, 'wall'); }
    abox(A, 'stone', x0, -CANAL.water, x1, CANAL.water, -0.4, H, WHITE, 'tbew');      // over the canal
  }
}

// ---------------------------------------------------------------- small features and the doors
function buildFeatures(A, cols, doors, plots) {
  for (const f of FEATURES) {
    if (f.kind === 'well') {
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
      abox(A, 'stone', f.x - f.d / 2, f.z - f.w / 2, f.x + f.d / 2, f.z + f.w / 2, 0, f.h, WHITE, 'tnsew');
      abox(A, 'stone', f.x - f.d / 2, f.z - 0.5, f.x - f.d / 2 + 0.3, f.z + 0.5, f.h, 2.2, WHITE, 'tnse');
      colABox(cols, f.x - f.d / 2, f.z - f.w / 2, f.x + f.d / 2, f.z + f.w / 2, 0, f.h, 'fountain');
    } else if (f.kind === 'railing') {
      railing(A, cols, f.a[0], f.a[1], f.gap[0], f.a[1], 0, 0, f.h);
      railing(A, cols, f.gap[1], f.a[1], f.b[0], f.b[1], 0, 0, f.h);
    }
  }
  // doors: dark timber slabs proud of the facade (the building kit replaces them in step 2)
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
  const R = 1500, x1 = TOWN.x1, z1 = TOWN.z1, z0 = TOWN.z0, { water, yWater, yWaterLow, yBed } = CANAL;
  A.quad('far', [-R, -0.02, -R], [-R, -0.02, z0], [R, -0.02, z0], [R, -0.02, -R], WHITE, UP, 'far');
  A.quad('far', [-R, -0.02, z1], [-R, -0.02, R], [R, -0.02, R], [R, -0.02, z1], WHITE, UP, 'far');
  for (const s of [-1, 1]) {
    const xa = s < 0 ? -R : x1, xb = s < 0 ? -x1 : R, y = s < 0 ? yWater : yWaterLow, xo = TOWN.wallIn + TOWN.wallT;
    const qa = s < 0 ? -R : xo, qb = s < 0 ? -xo : R;          // quays and banks start at the wall's outer face
    A.quad('far', [qa, -0.02, z0], [qa, -0.02, -water], [qb, -0.02, -water], [qb, -0.02, z0], WHITE, UP, 'far');
    A.quad('far', [qa, -0.02, water], [qa, -0.02, z1], [qb, -0.02, z1], [qb, -0.02, water], WHITE, UP, 'far');
    A.quad('water', [xa, y, -water], [xa, y, water], [xb, y, water], [xb, y, -water], WHITE, UP, 'far');
    A.quad('bed', [xa, yBed, -water], [xa, yBed, water], [xb, yBed, water], [xb, yBed, -water], WHITE, UP, 'far');
    for (const t of [-1, 1]) A.quad('quay', [qa, yBed, t * water], [qa, 0, t * water], [qb, 0, t * water], [qb, yBed, t * water], WHITE, [0, 0, -t], 'far');
  }
  // hazy hills: a ring of low ridges 450-1400 m out, higher to the north behind the Belvedere
  const n = 96, rings = [450, 700, 1000, 1400];
  const h = (a, r) => { const north = Math.max(0, -Math.sin(a)); return r <= 450 ? 0 : (18 + 46 * north) * (r - 450) / 950 * (0.7 + 0.3 * Math.sin(a * 5 + 1.3) * Math.cos(a * 3 - 0.4)) + 5; };
  for (let k = 0; k < n; k++) for (let j = 0; j + 1 < rings.length; j++) {
    const a0 = 2 * Math.PI * k / n, a1 = 2 * Math.PI * (k + 1) / n, V = (a, r) => [r * Math.cos(a), h(a, r), r * Math.sin(a)];
    A.quad('hills', V(a0, rings[j]), V(a1, rings[j]), V(a1, rings[j + 1]), V(a0, rings[j + 1]), WHITE, UP, 'far');
  }
}

// ---------------------------------------------------------------- everything
export function buildTown(THREE) {
  const A = new Acc(), cols = [], plots = P.plots(), doors = P.doors();
  buildGround(A, plots);
  buildPark(A, cols);
  buildCanal(A, cols);
  buildBridges(A, cols, THREE);
  buildStairs(A, cols);
  buildPlots(A, cols, plots);
  buildChurch(A, cols, THREE, { colBox });
  buildPavements(A, cols, plots);
  buildWalls(A, cols, plots);
  buildFeatures(A, cols, doors, plots);
  buildFar(A);
  // the ground the streets stand on (the hill, the canal and the lock have their own)
  const { wharf, water } = CANAL, lx = CANAL.wharfX[1];
  for (const s of [-1, 1]) {
    colABox(cols, TOWN.x0 - 40, s < 0 ? TOWN.z0 - 40 : wharf, TOWN.x1 + 40, s < 0 ? -wharf : TOWN.z1 + 40, -1, 0, 'ground');
    colABox(cols, lx, s < 0 ? -wharf : water, TOWN.x1 + 40, s < 0 ? -water : wharf, -1, 0, 'ground by the lock');
  }
  for (const t of P.TREES) cols.push({ t: 'box', c: [t.p[0], P.terrainY(t.p[0], t.p[1]) + 1.5, t.p[1]], h: [0.2, 1.5, 0.2], yaw: 0, tag: 'tree' });
  for (const l of P.LAMPS) cols.push({ t: 'box', c: [l.p[0], P.terrainY(l.p[0], l.p[1]) + 1.5, l.p[1]], h: [0.09, 1.5, 0.09], yaw: 0, tag: 'lamp' });
  return { parts: A.parts, tris: A.tris, colliders: cols, plots, doors };
}
