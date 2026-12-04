// One spatial chunk: terrain grid (+ skirts), road ribbon, vegetation instances.
// Pure (no three.js), runs in the generation worker. All output is typed arrays.
import { height, deckY } from './terrain.js';
import { nearest, at, DS } from './road.js';
import { fbm, noise2 } from './noise.js';
import { rand, rngAt, STREAM } from './rng.js';
import { BIOMES } from './world.js';

export const CHUNK = 128;
export const LOD_STEP = [2, 4, 8, 16];            // terrain grid spacing per LOD (m)
// Vegetation kinds (index = instance list slot); KLOD = highest chunk LOD a kind is generated for.
// Assets per kind: src/render/veg.js (real scanned / Poly Haven models, docs/ASSETS.md).
export const KIND = ['fir0', 'fir1', 'fir2', 'pine0', 'pine1', 'pine2', 'snag', 'sapFir', 'sapPine', 'deadTree',
  'rock', 'mossRock', 'mossRock2', 'mossRock3', 'boulder', 'stump', 'log', 'logPine', 'logTrunk', 'roots',
  'fern', 'fern2', 'shrub', 'shrub2', 'weed', 'grass', 'grass2', 'grass3', 'grassDry', 'branches', 'twigs', 'roadStone', 'scrub', 'quiver'];
const KI = Object.fromEntries(KIND.map((k, i) => [k, i]));
const KLOD = KIND.map((k, i) => i <= 6 ? 3 : i <= 19 || k === 'shrub' || k === 'shrub2' || k === 'scrub' || k === 'quiver' ? 1 : 0);
export const IREC = 9;                              // floats per instance: x y z rotY scale tiltX tiltZ tint forestMask

const sm = (a, b, t) => { t = (t - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
export const forestMask = (w, x, z) => sm(-0.2, 0.25, fbm(w.seed + 101, x / 240, z / 240, 4) + 0.18 * BIOMES[w.biome].treeDensity - 0.1);

export function genChunk(w, road, cx, cz, lod) {
  const B = BIOMES[w.biome], step = LOD_STEP[lod], n = CHUNK / step + 1, ox = cx * CHUNK, oz = cz * CHUNK;
  const info = {};
  // ---- terrain heights on a padded grid (1 extra ring for normals) --------------------
  const P = n + 2, H = new Float32Array(P * P), RD = new Float32Array(P * P), SF = new Uint8Array(P * P);
  for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
    const x = ox + (i - 1) * step, z = oz + (j - 1) * step;
    H[j * P + i] = height(w, road, x, z, info);
    RD[j * P + i] = info.dist > 1e8 ? 1e9 : Math.abs(info.d) - info.hw; SF[j * P + i] = info.surf ?? 0;
  }
  const skirt = 4 * n;                       // extra verts round the edge, dropped down
  const V = n * n + skirt, pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), mat = new Float32Array(V * 4), aux = new Float32Array(V * 3);
  const idx = []; let v = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, v++) {
    const p = (j + 1) * P + i + 1, h = H[p];
    const hx = H[p + 1] - H[p - 1], hz = H[p + P] - H[p - P];
    let nx = -hx, ny = 2 * step, nz = -hz; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const x = ox + i * step, z = oz + j * step;
    pos[v * 3] = i * step; pos[v * 3 + 1] = h; pos[v * 3 + 2] = j * step;
    nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
    // splat weights: [primary ground, secondary ground, moss, rock]
    const slope = 1 - ny, fm = forestMask(w, x, z);
    let rock = sm(0.28, 0.5, slope + fbm(w.seed + 111, x / 30, z / 30, 2) * 0.12);
    const moss = (1 - rock) * sm(0.05, 0.25, slope) * sm(-0.1, 0.4, fbm(w.seed + 113, x / 25, z / 25, 3)) * (B.snow ? 0.2 : 1) * (1 - B.dryness);
    const prim = fm, sec = 1 - fm;
    mat[v * 4] = prim * (1 - rock - moss); mat[v * 4 + 1] = sec * (1 - rock - moss); mat[v * 4 + 2] = moss; mat[v * 4 + 3] = rock;
    // baked occlusion: concavity (ditches, gullies) and canopy shade
    const avg = (H[p + 1] + H[p - 1] + H[p + P] + H[p - P]) * 0.25;
    const conc = Math.max(-1, Math.min(1, (h - avg) / step * 2));
    const ao = Math.max(0.35, Math.min(1, 0.92 + conc * 0.25 - 0.32 * fm * B.treeDensity));
    // road proximity (shoulder gravel / ditch mud) and surface id
    const rd = RD[p];
    aux[v * 3] = rd; aux[v * 3 + 1] = ao; aux[v * 3 + 2] = SF[p];
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    // split along the shorter diagonal to follow ridges
    const h00 = pos[a * 3 + 1], h11 = pos[d * 3 + 1], h10 = pos[b * 3 + 1], h01 = pos[c * 3 + 1];
    if (Math.abs(h00 - h11) < Math.abs(h10 - h01)) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
  }
  // skirts: duplicate the border ring 3 m lower
  const ring = []; for (let i = 0; i < n; i++) ring.push(i); for (let j = 1; j < n; j++) ring.push(j * n + n - 1); for (let i = n - 2; i >= 0; i--) ring.push((n - 1) * n + i); for (let j = n - 2; j > 0; j--) ring.push(j * n);
  const s0 = v;
  for (const r of ring) { pos.set([pos[r * 3], pos[r * 3 + 1] - 3 - step * 0.5, pos[r * 3 + 2]], v * 3); nor.set(nor.subarray(r * 3, r * 3 + 3), v * 3); mat.set(mat.subarray(r * 4, r * 4 + 4), v * 4); aux.set(aux.subarray(r * 3, r * 3 + 3), v * 3); v++; }
  for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length], c = s0 + k, d = s0 + (k + 1) % ring.length; idx.push(a, c, b, b, c, d, a, b, c, b, d, c); }
  const terrain = { pos: pos.subarray(0, v * 3), nor: nor.subarray(0, v * 3), mat: mat.subarray(0, v * 4), aux: aux.subarray(0, v * 3), idx: new Uint32Array(idx) };
  const out = { cx, cz, lod, terrain, road: lod <= 1 ? roadRibbon(w, road, ox, oz) : null, veg: veg(w, road, ox, oz, lod) };
  return out;
}

// Road deck + shoulders as a ribbon over the samples inside this chunk.
function roadRibbon(w, road, ox, oz) {
  const COLS = 13, list = [];
  for (let n = 0; n < road.N; n++) { const x = road.x[n], z = road.z[n]; if (x >= ox - DS && x < ox + CHUNK + DS && z >= oz - DS && z < oz + CHUNK + DS) list.push(n); }
  if (!list.length) return null;
  // contiguous runs (the stage may cross a chunk several times)
  const runs = []; let cur = [list[0]];
  for (let k = 1; k < list.length; k++) { if (list[k] === list[k - 1] + 1) cur.push(list[k]); else { runs.push(cur); cur = [list[k]]; } } runs.push(cur);
  const pos = [], uv = [], sf = [], idx = []; let base = 0; const q = {};
  for (const run of runs) {
    // extend by one sample each side so neighbouring chunks overlap seamlessly
    const a = Math.max(0, run[0] - 1), b = Math.min(road.N - 1, run[run.length - 1] + 1);
    for (let n = a; n <= b; n++) {
      const hw = road.width[n] * 0.5, h = road.heading[n], lx = -Math.sin(h), lz = Math.cos(h); // left
      q.i = Math.min(n, road.N - 2); q.t = n === road.N - 1 ? 1 : 0;
      for (let c = 0; c < COLS; c++) {
        const u = (c / (COLS - 1)) * 2 - 1, d = u * (hw + 0.9);
        let y = deckY(road, q, d); if (Math.abs(d) > hw) y -= 0.06 * (Math.abs(d) - hw) / 0.9;
        pos.push(road.x[n] + lx * d - ox, y + 0.015, road.z[n] + lz * d - oz);
        uv.push(d, n * DS); sf.push(road.surf[n], hw);
      }
    }
    const rows = b - a + 1;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < COLS - 1; c++) { const i0 = base + r * COLS + c, i1 = i0 + 1, i2 = i0 + COLS, i3 = i2 + 1; idx.push(i0, i1, i2, i1, i3, i2); }
    base += rows * COLS;
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), sf: new Float32Array(sf), idx: new Uint32Array(idx) };
}

// Vegetation: one decision per cell from hash(seed, stream, cell) (order-free). Forest structure:
//  - stands: spruce / pine share from a 300 m noise, density from the forest mask and 40 m clumping
//    noise (gaps, thickets); age from a skewed distribution; standing dead snags
//  - understorey: saplings in gaps and along the forest edge, edge thicket on the road cut
//  - dead wood: fallen logs, stumps (more near the road: logging), root plates on banks
//  - near field: dense scanned grass patches on verges and openings, ferns / weeds under trees,
//    twigs and branches litter; field 8 = forest mask (the shader mixes the ground colour from it)
function veg(w, road, ox, oz, lod) {
  const B = BIOMES[w.biome], lists = KIND.map(() => []), info = {}, K = KI;
  const put = (k, x, z, rot, sc, r, tint = 1, tilt = 0.04, fmv = 0.5) => {
    const y = height(w, road, x, z, info);
    lists[k].push(x - ox, y, z - oz, rot, sc, (r.next() - 0.5) * tilt, (r.next() - 0.5) * tilt, tint, fmv);
  };
  const roadD = (x, z) => { height(w, road, x, z, info); return info.dist > 1e8 ? 1e9 : Math.abs(info.d) - info.hw; };
  const steep = (x, z, d = 1.5) => { const h0 = height(w, road, x + d, z), h1 = height(w, road, x - d, z), h2 = height(w, road, x, z + d), h3 = height(w, road, x, z - d); return Math.max(Math.abs(h0 - h1), Math.abs(h2 - h3)) / (2 * d); };
  const dens0 = B.treeDensity * w.mods.trees, dry = B.dryness, snowy = B.snow > 0, desert = dry > 0.8;
  const pineShare = (x, z) => Math.min(1, Math.max(0, 0.45 + fbm(w.seed + 141, x / 300, z / 300, 3) * 0.9 + (w.biome === 'mountain' || w.biome === 'mud' ? 0.35 : 0) - (snowy ? 0.5 : 0)));
  const clump = (x, z) => fbm(w.seed + 151, x / 42, z / 42, 3);
  // ---- trees: 4 m cells ----
  const TC = 4;
  for (let j = Math.floor(oz / TC); j < Math.floor((oz + CHUNK) / TC); j++) for (let i = Math.floor(ox / TC); i < Math.floor((ox + CHUNK) / TC); i++) {
    const r = rngAt(w.seed, STREAM.TREES, i, j), x = (i + 0.1 + r.next() * 0.8) * TC, z = (j + 0.1 + r.next() * 0.8) * TC;
    if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    const fm = forestMask(w, x, z), cl = clump(x, z), p = r.next();
    let dens = dens0 * (0.05 + 0.95 * fm) * (0.55 + 0.9 * sm(-0.45, 0.35, cl));
    if (desert) dens = 0.012;
    if (p > dens) continue;
    const rd = roadD(x, z); if (rd < 3.2 + r.next() * 3.5) continue;
    if (steep(x, z) > 0.95) continue;
    const age = r.next(), snag = desert || r.next() < 0.035 + 0.05 * dry;
    let sc = 0.62 + Math.pow(age, 0.7) * 0.75 + r.next() * 0.12;
    let k;
    if (snag) k = K.snag;
    else { const pine = r.next() < pineShare(x, z), v = r.next(); k = pine ? (v < 0.4 ? K.pine0 : v < 0.75 ? K.pine2 : K.pine1) : (v < 0.45 ? K.fir0 : v < 0.85 ? K.fir1 : K.fir2); }
    if (KLOD[k] < lod) continue;
    if (lod >= 2 && sc < 0.85 && r.next() < 0.5) continue;   // far rings keep the tall ones
    put(k, x, z, r.next() * 6.283, sc, r, 0.86 + r.next() * 0.26, 0.04, fm);
  }
  if (lod > 1) return pack(lists);
  // ---- understorey + dead wood + rocks: 6 m cells ----
  const UC = 6;
  for (let j = Math.floor(oz / UC); j < Math.floor((oz + CHUNK) / UC); j++) for (let i = Math.floor(ox / UC); i < Math.floor((ox + CHUNK) / UC); i++) {
    const r = rngAt(w.seed, STREAM.ROCKS, i, j), x = (i + r.next()) * UC, z = (j + r.next()) * UC;
    if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    const fm = forestMask(w, x, z), rd = roadD(x, z), cl = clump(x, z); if (rd < 2.2) continue;
    const edge = fm > 0.15 && fm < 0.75 ? 1 : 0, verge = rd < 9 ? 1 : 0, rockiness = 0.5 + fbm(w.seed + 121, x / 140, z / 140, 2), st = steep(x, z);
    const p = r.next(), rot = r.next() * 6.283;
    if (desert) {
      if (p < 0.18) put(K.scrub, x, z, rot, 0.8 + r.next() * 1.0, r, 0.9 + r.next() * 0.2, 0.1, 0);
      else if (p < 0.24 * rockiness) put(K.boulder, x, z, rot, 0.5 + r.next() * r.next() * 1.8, r, 0.85 + r.next() * 0.3, 0.3, 0);
      else if (p < 0.30) put(K.quiver, x, z, rot, 1 + r.next() * 1.5, r, 1, 1.2, 0);
      continue;
    }
    // saplings: gaps (low clump value) inside forest, forest edges, road verge thicket
    const sapP = dens0 * (0.08 * fm * sm(0.2, -0.3, cl) + 0.22 * edge + 0.28 * verge * (rd > 3 ? 1 : 0)) * (snowy ? 0.7 : 1);
    if (p < sapP && st < 0.8) {
      const pine = r.next() < pineShare(x, z);
      if (r.next() < 0.4) put(pine ? K.pine1 : (r.next() < 0.5 ? K.fir1 : K.fir0), x, z, rot, 0.28 + r.next() * 0.3, r, 0.85 + r.next() * 0.3, 0.05, fm);   // young trees: the mid layer
      else put(pine ? K.sapPine : K.sapFir, x, z, rot, 1.1 + r.next() * r.next() * 2.4, r, 0.85 + r.next() * 0.3, 0.06, fm);
      continue; }
    let q = p - sapP;
    if (q < 0.10 * rockiness) { const v = r.next(); put(st > 0.4 || !fm ? K.rock : v < 0.33 ? K.mossRock : v < 0.66 ? K.mossRock2 : K.mossRock3, x, z, rot, 0.45 + r.next() * r.next() * 1.4, r, 0.85 + r.next() * 0.3, 0.5, fm); continue; }
    q -= 0.10 * rockiness;
    const forest = fm > 0.35 && dens0 > 0.25;
    if (forest && q < 0.07 + 0.04 * verge) { const v = r.next(); put(v < 0.4 ? K.log : v < 0.7 ? K.logPine : K.logTrunk, x, z, rot, 0.75 + r.next() * 0.5, r, 0.9 + r.next() * 0.2, 0.08, fm); continue; }
    q -= forest ? 0.07 + 0.04 * verge : 0;
    if ((forest || verge) && q < 0.035 + 0.06 * verge) { put(K.stump, x, z, rot, 0.45 + r.next() * 0.45, r, 0.9 + r.next() * 0.2, 0.06, fm); continue; }
    q -= (forest || verge) ? 0.035 + 0.06 * verge : 0;
    if (verge && st > 0.25 && q < 0.05) { put(K.roots, x, z, rot, 0.8 + r.next() * 0.5, r, 0.9, 0.3, fm); continue; }
    if ((edge || verge) && q < 0.08 && !snowy) { put(r.next() < 0.5 ? K.shrub : K.shrub2, x, z, rot, 0.7 + r.next() * 0.7, r, 0.85 + r.next() * 0.3, 0.1, fm); continue; }
    if (forest && q < 0.10) put(K.deadTree, x, z, rot, 1.0 + r.next() * 1.4, r, 0.9 + r.next() * 0.2, 0.12, fm);
  }
  if (lod > 0) return pack(lists);
  // ---- ground cover: 1.25 m cells ----
  const GC = 1.25;
  for (let j = Math.floor(oz / GC); j < Math.floor((oz + CHUNK) / GC); j++) for (let i = Math.floor(ox / GC); i < Math.floor((ox + CHUNK) / GC); i++) {
    const r = rngAt(w.seed, STREAM.VEG, i, j), x = (i + r.next()) * GC, z = (j + r.next()) * GC;
    if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    const p = r.next(), fm = forestMask(w, x, z), rd = roadD(x, z), rot = r.next() * 6.283;
    if (rd < 0.9 + r.next() * 0.6) continue;
    if (snowy) { if (p < 0.025) put(K.branches, x, z, rot, 0.6 + r.next() * 0.6, r, 1, 0.1, fm); else if (p < 0.04) put(K.twigs, x, z, rot, 0.8 + r.next(), r, 1, 0.1, fm); continue; }
    if (desert) { if (p < 0.05) put(K.grassDry, x, z, rot, 0.6 + r.next() * 0.5, r, 0.9 + r.next() * 0.2, 0.2, 0); continue; }
    const cover = fm * dens0, patch = fbm(w.seed + 131, x / 16, z / 16, 2), verge = rd < 7 ? 1 - rd / 7 : 0;
    // grass: verges and openings dense, under the canopy sparse
    const gp = Math.min(0.95, (0.9 * (1 - cover) + 0.22 * cover + 0.6 * verge) * (0.65 + 0.7 * sm(-0.4, 0.3, patch)));
    if (p < gp) {
      const dryG = r.next() < dry * 0.9 + (rd < 2.5 ? 0.15 : 0);
      const v = r.next(); put(dryG ? K.grassDry : v < 0.4 ? K.grass : v < 0.75 ? K.grass2 : K.grass3, x, z, rot, 0.75 + r.next() * 0.45, r, 0.85 + r.next() * 0.3, 0.12, fm); continue;
    }
    const q = (p - gp) / Math.max(0.08, 1 - gp);
    if (cover > 0.3 && q < 0.36 * (0.5 + patch)) { put(r.next() < 0.5 ? K.fern : K.fern2, x, z, rot, 0.75 + r.next() * 0.6, r, 0.85 + r.next() * 0.3, 0.15, fm); continue; }
    if (q < 0.30 && cover > 0.2) { put(r.next() < 0.5 ? K.twigs : K.branches, x, z, rot, 0.8 + r.next() * 0.9, r, 0.9 + r.next() * 0.2, 0.1, fm); continue; }
    if (q < 0.36 && cover < 0.6) put(K.weed, x, z, rot, 1.2 + r.next() * 1.2, r, 0.9 + r.next() * 0.2, 0.15, fm);
  }
  // loose stones along the shoulders (1 m along the road)
  for (let n = 0; n < road.N; n += 1) {
    const x = road.x[n], z = road.z[n]; if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    for (let side = -1; side <= 1; side += 2) {
      const r = rngAt(w.seed, STREAM.DEBRIS, n, side + 1);
      if (r.next() > 0.35) continue;
      const hw = road.width[n] * 0.5, d = side * (hw + 0.1 + r.next() * r.next() * 1.4), hh = road.heading[n];
      put(K.roadStone, x - Math.sin(hh) * d + Math.cos(hh) * r.next() * 2, z + Math.cos(hh) * d + Math.sin(hh) * r.next() * 2, r.next() * 6.28, 0.06 + r.next() * r.next() * 0.25, r, 0.8 + r.next() * 0.4, 1.5, 0.5);
    }
  }
  return pack(lists);
}
const pack = lists => lists.map(l => l.length ? new Float32Array(l) : null);
