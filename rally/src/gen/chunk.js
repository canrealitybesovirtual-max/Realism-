// One spatial chunk: terrain grid (+ skirts), road ribbon, vegetation instances.
// Pure (no three.js), runs in the generation worker. All output is typed arrays.
import { height, deckY } from './terrain.js';
import { nearest, at, DS } from './road.js';
import { fbm, noise2 } from './noise.js';
import { rand, rngAt, STREAM } from './rng.js';
import { BIOMES } from './world.js';

export const CHUNK = 128;
export const LOD_STEP = [2, 4, 8, 16];            // terrain grid spacing per LOD (m)
// Vegetation kinds (index = instance list slot). `lod` = highest chunk LOD it is generated for.
export const KIND = ['pineA', 'pineB', 'pineC', 'deadPine', 'rock', 'mossRock', 'stump', 'log', 'fern', 'shrub', 'branches', 'grass', 'roadStone'];
const KLOD = [3, 3, 3, 2, 1, 1, 1, 1, 0, 0, 0, 0, 0];
export const IREC = 8;                              // floats per instance: x y z rotY scale tiltX tiltZ tint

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

// Vegetation: one decision per cell from hash(seed, stream, cell) (order-free).
function veg(w, road, ox, oz, lod) {
  const B = BIOMES[w.biome], lists = KIND.map(() => []), info = {};
  const put = (k, x, z, rot, sc, r, tint = 1, tilt = 0.04) => {
    const y = height(w, road, x, z, info);
    lists[k].push(x - ox, y, z - oz, rot, sc, (r.next() - 0.5) * tilt, (r.next() - 0.5) * tilt, tint);
  };
  const clear = (x, z, m) => { height(w, road, x, z, info); return !(Math.abs(info.d) < info.hw + m); };
  // trees: 4.5 m cells
  const TC = 4.5, i0 = Math.floor(ox / TC), j0 = Math.floor(oz / TC), i1 = Math.floor((ox + CHUNK) / TC), j1 = Math.floor((oz + CHUNK) / TC);
  for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const r = rngAt(w.seed, STREAM.TREES, i, j);
    const x = (i + r.next()) * TC, z = (j + r.next()) * TC;
    if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    const fm = forestMask(w, x, z), p = r.next(), dens = B.treeDensity * w.mods.trees * (0.08 + 0.92 * fm);
    if (p > dens) continue;
    if (!clear(x, z, 4 + r.next() * 3)) continue;
    const slope = info.dist < 1e8 ? 0 : 0; // (slope test below via normal-free height probe)
    const h0 = height(w, road, x + 1.5, z), h1 = height(w, road, x - 1.5, z), h2 = height(w, road, x, z + 1.5), h3 = height(w, road, x, z - 1.5);
    if (Math.max(Math.abs(h0 - h1), Math.abs(h2 - h3)) / 3 > 0.9 + slope) continue;   // too steep for a tree
    const dead = r.next() < (B.dryness > 0.8 ? 0.85 : 0.05);
    const age = r.next(), sc = 0.55 + age * age * 0.75 + r.next() * 0.15;
    const kind = dead ? 3 : (r.next() * 3) | 0;
    if (KLOD[kind] < lod) continue;
    // far LODs keep fewer, taller trees (silhouette survives, cost does not)
    if (lod >= 2 && sc < 0.8 && r.next() < 0.5) continue;
    put(kind, x, z, r.next() * 6.283, sc, r, 0.85 + r.next() * 0.3, 0.05);
  }
  if (lod > 1) return pack(lists);
  // rocks, stumps, logs: 9 m cells
  const RC = 9;
  for (let j = Math.floor(oz / RC); j < Math.floor((oz + CHUNK) / RC); j++) for (let i = Math.floor(ox / RC); i < Math.floor((ox + CHUNK) / RC); i++) {
    const r = rngAt(w.seed, STREAM.ROCKS, i, j), x = (i + r.next()) * RC, z = (j + r.next()) * RC;
    if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    const p = r.next(), fm = forestMask(w, x, z), rockiness = 0.5 + fbm(w.seed + 121, x / 140, z / 140, 2);
    if (!clear(x, z, 2.5)) continue;
    if (p < 0.12 * rockiness) put(4, x, z, r.next() * 6.28, 0.6 + r.next() * r.next() * 3.2, r, 0.8 + r.next() * 0.3, 0.6);
    else if (p < 0.17 * rockiness + 0.02) put(5, x, z, r.next() * 6.28, 0.6 + r.next() * 0.9, r, 1, 0.3);
    else if (p < 0.24 && fm > 0.4 && B.treeDensity > 0.3) put(6, x, z, r.next() * 6.28, 0.7 + r.next() * 0.6, r);
    else if (p < 0.30 && fm > 0.4 && B.treeDensity > 0.3) put(7, x, z, r.next() * 6.28, 0.7 + r.next() * 0.5, r, 1, 0.1);
  }
  if (lod > 0) return pack(lists);
  // ground cover: 1.6 m cells
  const GC = 1.6;
  for (let j = Math.floor(oz / GC); j < Math.floor((oz + CHUNK) / GC); j++) for (let i = Math.floor(ox / GC); i < Math.floor((ox + CHUNK) / GC); i++) {
    const r = rngAt(w.seed, STREAM.VEG, i, j), x = (i + r.next()) * GC, z = (j + r.next()) * GC;
    if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    const p = r.next(), fm = forestMask(w, x, z);
    height(w, road, x, z, info); const rd = Math.abs(info.d) - info.hw;
    if (rd < 1.2) continue;
    if (B.snow) { if (p < 0.02) put(10, x, z, r.next() * 6.28, 0.6 + r.next() * 0.6, r); continue; }
    const clump = fbm(w.seed + 131, x / 18, z / 18, 2);
    if (p < (fm > 0.5 ? 0.025 : 0.006) * (1 + clump) * (1 - B.dryness)) put(8, x, z, r.next() * 6.28, 0.6 + r.next() * 0.7, r, 0.85 + r.next() * 0.3, 0.2);
    else if (p < 0.08 && clump > 0.2 && B.dryness < 0.9) put(9, x, z, r.next() * 6.28, 0.5 + r.next() * 0.6, r, 0.85 + r.next() * 0.3, 0.1);
    else if (p < 0.10 && fm > 0.5) put(10, x, z, r.next() * 6.28, 0.6 + r.next() * 0.6, r);
    else if (p < 0.10 + (1 - fm) * 0.55 * (1 - B.dryness * 0.8) && rd > 1.6) put(11, x, z, r.next() * 6.28, 0.7 + r.next() * 0.6, r, 0.8 + r.next() * 0.35, 0.25);
  }
  // loose stones along the shoulders (1 m along the road)
  const q = {};
  for (let n = 0; n < road.N; n += 1) {
    const x = road.x[n], z = road.z[n]; if (x < ox || x >= ox + CHUNK || z < oz || z >= oz + CHUNK) continue;
    for (let side = -1; side <= 1; side += 2) {
      const r = rngAt(w.seed, STREAM.DEBRIS, n, side + 1);
      if (r.next() > 0.35) continue;
      const hw = road.width[n] * 0.5, d = side * (hw + 0.1 + r.next() * r.next() * 1.4), hh = road.heading[n];
      put(12, x - Math.sin(hh) * d + Math.cos(hh) * r.next() * 2, z + Math.cos(hh) * d + Math.sin(hh) * r.next() * 2, r.next() * 6.28, 0.06 + r.next() * r.next() * 0.25, r, 0.8 + r.next() * 0.4, 1.5);
    }
  }
  return pack(lists);
}
const pack = lists => lists.map(l => l.length ? new Float32Array(l) : null);
