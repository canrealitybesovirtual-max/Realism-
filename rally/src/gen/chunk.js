// One spatial chunk: terrain grid (+ skirts), road ribbon, vegetation instances.
// Pure (no three.js), runs in the generation worker. All output is typed arrays.
import { netBare } from './highway.js';
import { height, roadAt, deckY } from './terrain.js';
import { nearest, at, DS } from './road.js';
import { fbm, noise2 } from './noise.js';
import { rand, rngAt, STREAM, hash } from './rng.js';
import { BIOMES } from './world.js';
import { SCRUB, scrubAt, scrubDensity, scrubOwn } from './scrub.js';

export const CHUNK = 128;
export const LOD_STEP = [2, 4, 8, 16];            // terrain grid spacing per LOD (m)
// Vegetation kinds (index = instance list slot); KLOD = highest chunk LOD a kind is generated for.
// Assets per kind: src/render/veg.js (real scanned / Poly Haven models, docs/ASSETS.md).
export const KIND = ['fir0', 'fir1', 'fir2', 'pine0', 'pine1', 'pine2', 'snag', 'sapFir', 'sapPine', 'deadTree',
  'rock', 'mossRock', 'mossRock2', 'mossRock3', 'boulder', 'stump', 'log', 'logPine', 'logTrunk', 'roots',
  'fern', 'fern2', 'shrub', 'shrub2', 'weed', 'grass', 'grass2', 'grass3', 'grassDry', 'branches', 'twigs', 'roadStone', 'scrub', 'quiver', 'litter',
  'lpFir1', 'lpFir2', 'lpFir3', 'lpFir4', 'lpFir5', 'lpFir6', 'lpFir7', 'lpFir8', 'lpFir9', 'lpBirch1', 'lpBirch2', 'lpBirch3', 'lpBirch4', 'lpBirch5',
  'cover', 'cactus0', 'cactus1', 'cactus2', 'brush', 'desertBush'];
const KI = Object.fromEntries(KIND.map((k, i) => [k, i]));
const LP_SMALL = /^lpFir[789]$/;
const KLOD = KIND.map((k, i) => LP_SMALL.test(k) ? 1 : /^(lp|cactus)/.test(k) ? 3 : k === 'cover' ? 0 : i <= 6 ? 3 : i <= 19 || k === 'shrub' || k === 'shrub2' || k === 'scrub' || k === 'quiver' || k === 'desertBush' ? 1 : 0);
// LOLIPOP spruce / birch models (src/render/lolipop.js, assets/veg/lolipop/manifest.json): modelled
// height (m). The tree field asks for a height (sc x 16 m); the model whose shape suits it is drawn
// at instance scale height / model height (big spruces 1.5-2.4x: the pack's trees are 8-9 m).
export const LP_H = { lpFir1: 9.29, lpFir2: 9.23, lpFir3: 8.03, lpFir4: 4.42, lpFir5: 4.16, lpFir6: 6.59, lpFir7: 1.53, lpFir8: 1.34, lpFir9: 1.52, lpBirch1: 11.85, lpBirch2: 11.79, lpBirch3: 12.18, lpBirch4: 13.54, lpBirch5: 11.6 };
const LP_BIG = ['lpFir1', 'lpFir2', 'lpFir3'], LP_POLE = ['lpFir4', 'lpFir5', 'lpFir6'], LP_SAP = ['lpFir7', 'lpFir8', 'lpFir9'], LP_BIRCH = ['lpBirch1', 'lpBirch2', 'lpBirch3', 'lpBirch4', 'lpBirch5'];
// pick a model for a wanted height H: returns [kind index, instance scale]
function lpPick(list, H, u) { const k = list[Math.min(list.length - 1, Math.floor(u * list.length))]; return [KI[k], H / LP_H[k]]; }
const CACTUS = ['cactus0', 'cactus0', 'cactus1', 'cactus2', 'cactus2'];   // mostly old stems with arms, some plain young ones
// strips of the cover card atlas (tools/build_sward.py; tones and heights in src/render/veg.js COVER): instance
// field 8 of a cover patch = strip + height fraction
const CV = { turf: 0, meadow: 1, dry: 2, seed: 3, dwarf: 4, weeds: 5, bunch: 6, flowers: 7 };
// cells of the brush card atlas (tools/build_brush.py), field 8 of a brush = cell + variation: summer / winter
const BR = { birch: 0, rowan: 1, spruce: 2, bracken: 3, raspberry: 4, nettle: 5, heath: 6, hazel: 7 }, BR_TWIGS = [0, 1, 3, 4, 6], BR_SNOWFIR = [2, 7], BR_SNOWLOW = 5;   // SNOWLOW: a little fir half buried
const BR_H = [[1.2, 2.5], [1.1, 2.3], [0.8, 2.5], [0.7, 1.25], [0.7, 1.35], [0.7, 1.25], [0.45, 1.15], [1.1, 2.3]];   // heights (m)
export const IREC = 9;                              // floats per instance: x y z rotY scale tiltX tiltZ tint forestMask

const sm = (a, b, t) => { t = (t - a) / (b - a); return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); };
export const forestMask = (w, x, z) => sm(-0.2, 0.25, fbm(w.seed + 101, x / 240, z / 240, 4) + 0.18 * BIOMES[w.biome].treeDensity - 0.1);

// Interstate (road.net, src/gen/highway.js): mown and kept free of trees and rocks this much further out than a rally road's edge (m)
const clear = road => road.net ? 7.5 : 0;
// samples of all roads the ground lies against; a place at d beside sample n that another road's pavement covers is no edge
const samples = road => road.T || road.N;

export function genChunk(w, road, cx, cz, lod) {
  const B = BIOMES[w.biome], step = LOD_STEP[lod], n = CHUNK / step + 1, ox = cx * CHUNK, oz = cz * CHUNK;
  const info = {}, verge = lod <= 1, TF = treeField(w, road, ox, oz);          // LOD 0/1: an exact verge ribbon (shoulder, ditch, bank toe) replaces the coarse grid near the road
  // ---- terrain heights on a padded grid (1 extra ring for normals) --------------------
  const P = n + 2, H = new Float32Array(P * P), RD = new Float32Array(P * P), DD = new Float32Array(P * P);
  for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
    const x = ox + (i - 1) * step, z = oz + (j - 1) * step;
    H[j * P + i] = height(w, road, x, z, info);
    RD[j * P + i] = info.dist > 1e8 ? 1e9 : Math.abs(info.d) - info.hw; if (road.net && info.end && RD[j * P + i] < VERGE_R) RD[j * P + i] = VERGE_R + 0.01;   // past a road's end (a bridge): no verge ribbon there, the grid is the ground
    DD[j * P + i] = ditchDepth(road, info, H[j * P + i]);
  }
  const ring = []; for (let i = 0; i < n; i++) ring.push(i); for (let j = 1; j < n; j++) ring.push(j * n + n - 1); for (let i = n - 2; i >= 0; i--) ring.push((n - 1) * n + i); for (let j = n - 2; j > 0; j--) ring.push(j * n);
  const vg = verge ? vergeRibbon(w, road, ox, oz, lod) : null;
  const V = n * n + ring.length + (vg ? vg.count : 0);
  const pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), mat = new Uint8Array(V * 8), aux = new Float32Array(V * 3);
  const idx = new Uint32Array((n - 1) ** 2 * 6 + ring.length * 12 + (vg ? vg.idx.length : 0)); let v = 0, ii = 0;
  const quad = (a, b, c, d, e, f) => { idx[ii] = a; idx[ii + 1] = b; idx[ii + 2] = c; idx[ii + 3] = d; idx[ii + 4] = e; idx[ii + 5] = f; ii += 6; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++, v++) {
    const p = (j + 1) * P + i + 1, h = H[p];
    const hx = H[p + 1] - H[p - 1], hz = H[p + P] - H[p - P];
    let nx = -hx, ny = 2 * step, nz = -hz; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const x = ox + i * step, z = oz + j * step, rd = RD[p];
    // inside the verge ribbon the coarse grid sinks out of sight (the ribbon draws the exact profile)
    pos[v * 3] = i * step; pos[v * 3 + 1] = h - (verge ? rd < VERGE_R ? 0.3 : 0 : road.net && rd < step * 0.8 ? 0.2 + step * 0.07 : 0); pos[v * 3 + 2] = j * step;
    nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
    const avg = (H[p + 1] + H[p - 1] + H[p + P] + H[p - P]) * 0.25;
    groundAttr(w, B, x, z, ny, rd, Math.max(-1, Math.min(1, (h - avg) / step * 2)), DD[p], mat, aux, v, TF, lod);
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    if (verge) { const r0 = (j + 1) * P + i + 1; if (RD[r0] < VERGE_R && RD[r0 + 1] < VERGE_R && RD[r0 + P] < VERGE_R && RD[r0 + P + 1] < VERGE_R) continue; }
    // split along the shorter diagonal to follow ridges
    const h00 = pos[a * 3 + 1], h11 = pos[d * 3 + 1], h10 = pos[b * 3 + 1], h01 = pos[c * 3 + 1];
    if (Math.abs(h00 - h11) < Math.abs(h10 - h01)) quad(a, c, d, a, d, b); else quad(a, c, b, b, c, d);
  }
  // skirts: duplicate the border ring 3 m lower
  const s0 = v;
  for (const r of ring) { for (let k = 0; k < 3; k++) { pos[v * 3 + k] = pos[r * 3 + k]; nor[v * 3 + k] = nor[r * 3 + k]; aux[v * 3 + k] = aux[r * 3 + k]; } pos[v * 3 + 1] = pos[r * 3 + 1] - 3 - step * 0.5; for (let k = 0; k < 8; k++) mat[v * 8 + k] = mat[r * 8 + k]; v++; }
  for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length], c = s0 + k, d = s0 + (k + 1) % ring.length; quad(a, c, b, b, c, d); quad(a, b, c, b, d, c); }
  if (vg) {   // append the verge ribbon (same attributes, same material)
    const v0 = v; nor.set(vg.nor, v * 3);
    for (let k = 0; k < vg.count; k++, v++) {
      pos[v * 3] = vg.pos[k * 3] - ox; pos[v * 3 + 1] = vg.pos[k * 3 + 1]; pos[v * 3 + 2] = vg.pos[k * 3 + 2] - oz;
      groundAttr(w, B, vg.pos[k * 3], vg.pos[k * 3 + 2], vg.nor[k * 3 + 1], vg.rd[k], vg.conc[k], vg.dd[k], mat, aux, v, TF, lod);
    }
    for (const i of vg.idx) idx[ii++] = v0 + i;
  }
  return { cx, cz, lod, terrain: { pos, nor, mat, aux, idx: ii < idx.length ? idx.slice(0, ii) : idx }, road: lod <= 1 && !road.net ? roadRibbon(w, road, ox, oz, lod) : null, veg: veg(w, road, ox, oz, lod, TF, { H, P, step }), trees: TF.list };   // trees: for src/gen/treeshade.js, not sent on
}

// ---- ground layers (8 splat weights, u8) ------------------------------------------------
// Slots (src/render/materials.js GSET maps them to scanned sets per biome):
//  0 litter (needles, cones)  1 moss carpet  2 grass  3 bare soil (fresh cuts, worn)
//  4 wet ditch mud            5 loose stones (shoulder, bank toes)  6 rock (cuts, steep)  7 snow (shader)
// aux = [distance from the road edge (m), baked occlusion, ditch depth 0..1 (standing water)]
export const VERGE_R = 5.6;
// the innermost column runs on under the deck: seen low from the side, the gaps between the last stones of the road's edge
// (raised by its berm) look in under it by more than a metre, and past the ribbon there is only sky
const RDS = [-1.9, -0.6, 0, 0.3, 0.6, 0.9, 1.15, 1.45, 1.8, 2.2, 2.6, 3.0, 3.5, 4.1, 4.8, VERGE_R];
const RDS1 = [-0.6, 0.45, 0.9, 1.45, 2.2, 3.0, 4.1, VERGE_R];   // LOD 1: coarser cross-section, every 2nd sample
function ditchDepth(road, info, h) {
  if (!(info.dist < 1e8) || road.net) return 0;   // (an interstate's swales are wide, grassed and drained)
  const rd = Math.abs(info.d) - info.hw; if (rd < 0.9 || rd > VERGE_R) return 0;
  const yEdge = deckY(road, info, Math.sign(info.d) * info.hw) - 0.06;
  return Math.max(0, Math.min(1, (yEdge - h) / 0.55));
}
const WT = new Float32Array(8);
const SHG = [0, 0, 0, 0];
function groundAttr(w, B, x, z, ny, rd, conc, dd, mat, aux, v, TF, lod) {
  const s = w.seed, slope = 1 - ny, fm = forestMask(w, x, z), snowy = B.snow > 0, dry = B.dryness;
  const n1 = fbm(s + 113, x / 25, z / 25, 3), n2 = fbm(s + 117, x / 7, z / 7, 2), n3 = fbm(s + 119, x / 2.2, z / 2.2, 2);
  const W = WT; W.fill(0);
  const rock = slope < 0.1 ? 0 : sm(0.3, 0.55, slope + fbm(s + 111, x / 30, z / 30, 2) * 0.14 + (rd > 3 && rd < 25 ? 0.06 : 0));   // (|fbm| < 1: none on gentle ground)
  // floor under the canopy: moss carpet and needle litter in patches (moss likes flat, moist ground)
  const mossy = sm(-0.3, 0.3, n1 * 0.55 + n2 * 0.45 + n3 * 0.3 + 0.2 + 0.25 * conc - slope * 0.8 + (dry > 0.5 ? -0.6 : 0)) * (snowy ? 0.5 : 1);   // patches at 2-25 m, moss the commoner
  W[0] = fm * (1 - mossy) * (0.75 + 0.5 * sm(-0.2, 0.4, n2));
  W[1] = fm * mossy * (1 - dry);
  W[2] = (1 - fm) * (0.7 + 0.6 * sm(-0.5, 0.4, n2)) + 1.1 * sm(9, 2, rd) * sm(0.8, 1.6, rd + n3 * 0.5) * (0.6 + 0.6 * sm(-0.4, 0.3, n1));   // openings, the grassy verge and ditch walls
  // bare soil: fresh cut banks next to the road, eroded slopes, worn patches
  W[3] = sm(0.12, 0.35, slope) * sm(18, 3, rd) * (0.12 + 0.8 * sm(-0.2, 0.5, n1 + n3 * 0.4)) + 0.25 * sm(0.25, 0.6, n2) * (1 - fm) * 0.5;   // patchy: grass and stones break it up along the bank
  // ditch: wet mud in the bottom, spreads with depth; hollows elsewhere collect some too
  W[4] = Math.max(sm(0.5, 0.92, dd + n3 * 0.25 + n2 * 0.1) * (0.5 + 1.4 * sm(-0.1, 0.45, n1)), sm(-0.3, -0.6, conc) * 0.5);   // wet mud in the ditch bottom where it stays open (most ditches grow over), damp hollows
  // loose stones: the shoulder past the deck, kicked-out gravel on the bank toe, scattered
  W[5] = 1.6 * sm(1.35, 0.55, rd + n3 * 0.45 + n2 * 0.25) + 0.35 * sm(0.35, 0.8, n2) * sm(4, 1.5, rd) + 0.25 * rock * sm(0.3, 0.7, n3) + 0.4 * sm(0.15, 0.4, slope) * sm(12, 3, rd) * sm(0.1, 0.6, n3)   // scree on cut banks
    + 0.5 * (1 - fm) * sm(0.15, 0.5, conc + n2 * 0.6 + slope) * sm(0.05, 0.5, n3);   // stones showing on open crests and slopes
  const rest = 1 - rock;
  for (let k = 0; k < 6; k++) W[k] *= rest;
  W[6] = rock * 1.4;
  let sum = 0; for (let k = 0; k < 8; k++) sum += W[k]; sum = 1 / Math.max(sum, 1e-4);
  for (let k = 0; k < 8; k++) mat[v * 8 + k] = Math.min(255, Math.round(W[k] * sum * 255));
  // baked occlusion: concavity (ditches, gullies), deep ditches, and the trees: near (LOD 0 / 1)
  // from each tree of the field (contact darkening at the trunk base, shade under the drip line)
  // a stand over the place (all LODs) hides more of the sky than its single crowns: this share also tells the terrain
  // shader where the forest floor is (materials.js duff), so it only ever comes from the trees that stand there, and from
  // two or more grown ones: a lone tree in a meadow has grass up to its trunk, not a disc of needles
  treeShade(TF, x, z, lod, SHG);
  const sh = Math.min(0.46, (lod <= 1 ? SHG[0] + SHG[1] : SHG[1]) + 0.2 * sm(1, 1.7, SHG[3]));
  const ao = Math.max(0.3, Math.min(1, 0.92 + conc * 0.25 - sh - 0.2 * dd));
  aux[v * 3] = rd; aux[v * 3 + 1] = ao; aux[v * 3 + 2] = dd;
}

// Verge ribbon: the exact cross-section from under the road edge out past the ditch (shoulder,
// gap, ditch, bank toe), one row per road sample, so ditches are real geometry at every LOD 0/1
// chunk and ground cover sits on the drawn surface. Outer edge has a skirt that hides the step
// to the coarse grid (which is sunk 0.3 m inside VERGE_R).
function vergeRibbon(w, road, ox, oz, lod) {
  const M = 12, list = [], RD = lod ? RDS1 : RDS, ST = lod ? 2 : 1;
  for (let k = 0; k < samples(road); k++) { const x = road.x[k], z = road.z[k]; if (road.net && road.deck[k]) continue; if (x >= ox - M && x < ox + CHUNK + M && z >= oz - M && z < oz + CHUNK + M) list.push(k); }
  if (!list.length) return null;
  const runs = []; let cur = [list[0]];
  for (let k = 1; k < list.length; k++) { if (list[k] === list[k - 1] + 1 && !(road.net && road.id[list[k]] !== road.id[list[k - 1]])) cur.push(list[k]); else { runs.push(cur); cur = [list[k]]; } } runs.push(cur);
  const C = RD.length, CS = C + 1, info = {};   // + skirt vertex
  const lo = r => { const n = r[0]; return road.net ? Math.max(road.net.roads[road.id[n]].a, n - 1) : Math.max(0, n - 1); }, hi = r => { const n = r[r.length - 1]; return road.net ? Math.min(road.net.roads[road.id[n]].b, n + 1) : Math.min(road.N - 1, n + 1); };
  const rowsOf = r => Math.ceil((hi(r) - lo(r)) / ST) + 1;
  let count = 0; for (const r of runs) count += rowsOf(r) * 2 * CS;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), rdA = new Float32Array(count), conc = new Float32Array(count), dd = new Float32Array(count), idx = [];
  let base = 0;
  for (const run of runs) {
    const a = lo(run), b = hi(run), rows = rowsOf(run);
    for (let side = -1; side <= 1; side += 2) {
      const s0 = base;
      for (let r = 0; r < rows; r++) {
        const nn = Math.min(b, a + r * ST), hw = road.width[nn] * 0.5, hd = road.heading[nn], lx = -Math.sin(hd), lz = Math.cos(hd);
        for (let c = 0; c < C; c++) {
          const d = side * (hw + RD[c]), x = road.x[nn] + lx * d, z = road.z[nn] + lz * d, k = base + r * CS + c;
          let y = height(w, road, x, z, info); if (road.net && c > 1 && info.dist < 1e8 && Math.abs(info.d) - info.hw < -0.3) y -= 0.3;   // under the pavement of another road
          pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
          rdA[k] = info.dist > 1e8 ? RD[c] : Math.abs(info.d) - info.hw; dd[k] = ditchDepth(road, info, y);
        }
        const k = base + r * CS + C, kl = k - 1;   // skirt
        pos[k * 3] = pos[kl * 3]; pos[k * 3 + 1] = pos[kl * 3 + 1] - 1.0; pos[k * 3 + 2] = pos[kl * 3 + 2]; rdA[k] = rdA[kl]; dd[k] = 0;
      }
      // normals by finite differences on the ribbon grid; concavity across it
      const P = (r, c) => base + Math.max(0, Math.min(rows - 1, r)) * CS + Math.max(0, Math.min(C - 1, c));
      for (let r = 0; r < rows; r++) for (let c = 0; c <= C; c++) {
        const k = base + r * CS + c, cc = Math.min(c, C - 1);
        const a1 = P(r + 1, cc), a0 = P(r - 1, cc), b1 = P(r, cc + 1), b0 = P(r, cc - 1);
        const tx = pos[a1 * 3] - pos[a0 * 3], ty = pos[a1 * 3 + 1] - pos[a0 * 3 + 1], tz = pos[a1 * 3 + 2] - pos[a0 * 3 + 2];
        const ux = pos[b1 * 3] - pos[b0 * 3], uy = pos[b1 * 3 + 1] - pos[b0 * 3 + 1], uz = pos[b1 * 3 + 2] - pos[b0 * 3 + 2];
        let nx = ty * uz - tz * uy, ny = tz * ux - tx * uz, nz = tx * uy - ty * ux; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const l = Math.hypot(nx, ny, nz) || 1; nor[k * 3] = nx / l; nor[k * 3 + 1] = ny / l; nor[k * 3 + 2] = nz / l;
        if (c > 0 && c < C - 1) { const kp = P(r, cc), dx = Math.hypot(pos[b1 * 3] - pos[b0 * 3], pos[b1 * 3 + 2] - pos[b0 * 3 + 2]) * 0.5 || 1;
          conc[k] = Math.max(-1, Math.min(1, (pos[kp * 3 + 1] - (pos[b1 * 3 + 1] + pos[b0 * 3 + 1]) * 0.5) / dx * 3)); }
      }
      // quads, wound so the face points up (or outward, for the skirt)
      const tri = (i0, i1, i2) => {
        const ex = pos[i1 * 3] - pos[i0 * 3], ez = pos[i1 * 3 + 2] - pos[i0 * 3 + 2], fx = pos[i2 * 3] - pos[i0 * 3], fz = pos[i2 * 3 + 2] - pos[i0 * 3 + 2];
        if (ez * fx - ex * fz >= 0) idx.push(i0 - 0, i1, i2); else idx.push(i0, i2, i1);
      };
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < C - 1; c++) { const i0 = s0 + r * CS + c, i1 = i0 + 1, i2 = i0 + CS, i3 = i2 + 1; tri(i0, i1, i2); tri(i1, i3, i2); }
      for (let r = 0; r < rows - 1; r++) { const i0 = s0 + r * CS + C - 1, i1 = s0 + (r + 1) * CS + C - 1, i2 = i0 + 1, i3 = i1 + 1; idx.push(i0, i1, i2, i1, i3, i2, i0, i2, i1, i1, i2, i3); }
      base += rows * CS;
    }
  }
  return { count, pos, nor, rd: rdA, conc, dd, idx };
}

// Road deck + shoulders as a ribbon over the samples inside this chunk.
// LOD 0: 41 columns (~0.22 m) so the road shader's cross-section relief (ruts, windrows, berms, snow
// bank: render only, src/render/materials.js PRF) has vertices to move; LOD 1 keeps 13 (relief faded out).
function roadRibbon(w, road, ox, oz, lod = 0) {
  const COLS = lod === 0 ? 41 : 13, list = [];
  for (let n = 0; n < road.N; n++) { const x = road.x[n], z = road.z[n]; if (x >= ox - DS && x < ox + CHUNK + DS && z >= oz - DS && z < oz + CHUNK + DS) list.push(n); }
  if (!list.length) return null;
  // contiguous runs (the stage may cross a chunk several times)
  const runs = []; let cur = [list[0]];
  for (let k = 1; k < list.length; k++) { if (list[k] === list[k - 1] + 1) cur.push(list[k]); else { runs.push(cur); cur = [list[k]]; } } runs.push(cur);
  const pos = [], uv = [], sf = [], lxz = [], idx = []; let base = 0; const q = {};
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
        uv.push(d, n * DS); sf.push(road.surf[n], hw); lxz.push(lx, lz);
      }
    }
    const rows = b - a + 1;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < COLS - 1; c++) { const i0 = base + r * COLS + c, i1 = i0 + 1, i2 = i0 + COLS, i3 = i2 + 1; idx.push(i0, i1, i2, i1, i3, i2); }
    base += rows * COLS;
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), sf: new Float32Array(sf), lx: new Float32Array(lxz), idx: new Uint32Array(idx) };
}

// Vegetation: one decision per cell from hash(seed, stream, cell) (order-free). Forest structure
// (round 2, after real boreal stands):
//  - stands: spruce / pine share from a 300 m noise; density from the forest mask, 42 m clumping,
//    15 m tree groups (clusters with gaps) and a 70 m stand field that opens clearings; stand age
//    from a 160 m field: young stands are dense pole-stage, old ones fewer, bigger trees with more
//    standing dead (snags) and fallen wood; trees on slopes lean a little downhill
//  - tree field (treeField): the same trees for the chunk + a margin, shared by the instances, the
//    terrain's baked occlusion (contact darkening at trunk bases, drip-line shade) and the floor
//  - understorey: saplings where light reaches the floor (gaps, clearings, forest edge), a dense
//    light-loving edge of young trees and bushes on the road cut, dead wood
//  - floor: needle / leaf litter and moss decal cards (a needle-duff ring at every trunk), grass in
//    light (clearings, verges) and thinning to nothing under dense canopy, ferns in half shade,
//    scattered stones; field 8 = forest mask (the shader mixes the ground colour from it)
const TC = 4, TM = 3;   // tree cell (m), margin cells around the chunk (shade / floor need neighbours)
// Euler (tx, ry, tz, 'XYZ', as the vegetation pool composes it) whose up axis is (ux, uy, uz);
// ry is the wanted yaw (shifted a quarter turn when it would make the solve unstable)
function upEuler(ry, ux, uy, uz, out) {
  let c = Math.cos(ry); if (Math.abs(c) < 0.5) { ry += Math.PI / 2; c = Math.cos(ry); }
  const st = Math.max(-0.95, Math.min(0.95, -ux / c)), tz = Math.asin(st), A = Math.cos(tz), Bs = st * Math.sin(ry);
  out[0] = ry; out[1] = Math.atan2(uz, uy) - Math.atan2(Bs, A); out[2] = tz; return out;
}
export function treeField(w, road, ox, oz) {
  const B = BIOMES[w.biome], info = {}, dens0 = B.treeDensity * w.mods.trees, dry = B.dryness, snowy = B.snow > 0, desert = dry > 0.8;
  // one tree per cell at most: dense stands already fill every 4 m cell at trees = 1, so a trees modifier above 1
  // shrinks the cell (area / trees) and keeps the per-cell chance; the tree count then scales with the modifier
  // (gen-6; at trees <= 1 the grid and every tree are those of gen-5)
  const tk = Math.max(1, w.mods.trees), tc = TC / Math.sqrt(tk), tm = Math.ceil(TM * TC / tc);
  const i0 = Math.floor(ox / tc) - tm, j0 = Math.floor(oz / tc) - tm, ni = Math.ceil(CHUNK / tc) + 1 + 2 * tm, shade = new Float64Array(ni * ni * 7);
  const list = [];
  for (let b = 0; b < ni; b++) for (let a = 0; a < ni; a++) {
    const i = i0 + a, j = j0 + b, r = rngAt(w.seed, STREAM.TREES, i, j);
    const x = (i + 0.1 + r.next() * 0.8) * tc, z = (j + 0.1 + r.next() * 0.8) * tc;
    const fm = forestMask(w, x, z), cl = fbm(w.seed + 151, x / 42, z / 42, 3), p = r.next() * tk;
    let dens = desert ? 0.012 : dens0 * (0.05 + 0.95 * fm) * (0.5 + 0.9 * sm(-0.45, 0.35, cl));
    if (p > dens * 2.2) continue;   // cannot pass whatever the stand fields say (they multiply by <= 2.2)
    const stand = fbm(w.seed + 161, x / 70, z / 70, 2), grp = fbm(w.seed + 171, x / 15, z / 15, 2), ageF = fbm(w.seed + 181, x / 160, z / 160, 2);
    const young = sm(0.1, -0.4, ageF), old = sm(-0.05, 0.45, ageF);
    dens *= (0.25 + 1.15 * sm(-0.35, 0.3, grp))   // groups and gaps
      * (0.03 + 0.97 * sm(-0.62, -0.32, stand))                                                               // clearings
      * (1 + 0.55 * young - 0.2 * old);
    if (desert) dens = 0.012;
    if (p > dens) continue;
    let rd = roadAt(road, x, z, info) ? Math.abs(info.d) - info.hw : 1e9; if (road.net) rd = Math.min(rd, netBare(road, x, z));
    if (rd < 3.2 + clear(road) + r.next() * 3.5) continue;
    const d = 1.5, gx = (height(w, road, x + d, z) - height(w, road, x - d, z)) / (2 * d), gz = (height(w, road, x, z + d) - height(w, road, x, z - d)) / (2 * d);
    const sl = Math.max(Math.abs(gx), Math.abs(gz)); if (sl > 0.95) continue;
    // size: old stands carry big trees, young ones pole-stage; a mix everywhere
    const u = r.next(), v = r.next(), pBig = 0.12 + 0.5 * old, pPole = 0.2 + 0.45 * young;
    let sc = u < pBig ? 1.02 + Math.pow(v, 0.7) * 0.42 : u < pBig + pPole ? 0.42 + v * 0.3 : 0.7 + v * 0.36;
    sc += (r.next() - 0.5) * 0.06;
    // snags: dead standing trees, more in old stands and among the suppressed poles of young ones
    const snag = desert || r.next() < 0.03 + 0.05 * dry + 0.06 * old + (sc < 0.75 ? 0.04 * young : 0);
    let k, is = 0;   // is: instance scale when it differs from sc (LOLIPOP models)
    if (snag) k = desert ? KI[CACTUS[hash(w.seed, 79, i, j) % 5]] : KI.snag;   // desert: a saguaro on the same spot (same trunk radius and collider, src/render/veg.js)
    else {
      const pine = r.next() < Math.min(1, Math.max(0, 0.45 + fbm(w.seed + 141, x / 300, z / 300, 3) * 0.9 + (w.biome === 'mountain' || w.biome === 'mud' ? 0.35 : 0) - (snowy ? 0.5 : 0))), vv = r.next();
      // birch: deciduous patches (220 m field), more in young stands and at forest edges, few in snow
      const birch = !pine && r.next() < Math.min(0.7, Math.max(0, 0.12 + 0.45 * young + 0.35 * fbm(w.seed + 191, x / 220, z / 220, 2) + (fm < 0.6 ? 0.15 : 0)) * (snowy ? 0.4 : 1) * (w.biome === 'mountain' ? 0.5 : 1));
      if (pine) k = vv < 0.4 ? KI.pine0 : vv < 0.75 ? KI.pine2 : KI.pine1;
      else { const H = sc * 16; [k, is] = birch ? lpPick(LP_BIRCH, Math.min(17, sc * 14), vv) : lpPick(H > 7.5 ? LP_BIG : LP_POLE, H, vv); }
    }
    // lean: downhill on slopes (soil creep), a little random everywhere
    const gl = Math.hypot(gx, gz) || 1, lean = Math.min(0.075, sl * 0.11) + r.next() * 0.012, la = r.next() * 6.283;
    const lx = -gx / gl * lean + Math.cos(la) * 0.012, lz = -gz / gl * lean + Math.sin(la) * 0.012;
    const t = { k, x, z, gx, gz, sc, is: is || sc, rot: r.next() * 6.283, tint: 0.86 + r.next() * 0.26, fm, lx, lz, snag };
    list.push(t); const rc = 0.9 * sc + 0.35, rs = 3.1 * sc; shade.set([snag ? 1 : 2, x, z, rc * rc, rs * rs, 0.085 * sc, Math.min(1, sc)], (b * ni + a) * 7);
  }
  return { i0, j0, ni, tc, shade, list, dens0 };   // shade: what treeShade() reads of the tree in each cell: 0 none, 1 dead, 2 living; x, z, squared radii of the contact and of the crown, its weight, its size up to 1
}
// Canopy of the stand around (x, z) for the horizon mesh (src/gen/worker.js 'far', drawn beyond the streamed
// radius): the expectation of treeField's trees from the same fields (forest mask, clumps, groups, clearings,
// stand age, slope), so far ridges carry the forest the chunks would grow there. Returns [height m, cover 0..1]:
// height = mean top of the trees (old stands big, young ones pole-stage), cover = crown cover of the ground.
export function standCanopy(w, x, z, slope, out = [0, 0]) {
  const B = BIOMES[w.biome], dry = B.dryness, desert = dry > 0.8;
  if (desert || slope > 0.95) { out[0] = out[1] = 0; return out; }
  const fm = forestMask(w, x, z), cl = fbm(w.seed + 151, x / 42, z / 42, 3), stand = fbm(w.seed + 161, x / 70, z / 70, 2), grp = fbm(w.seed + 171, x / 15, z / 15, 2), ageF = fbm(w.seed + 181, x / 160, z / 160, 2);
  const young = sm(0.1, -0.4, ageF), old = sm(-0.05, 0.45, ageF);
  const dens = B.treeDensity * w.mods.trees * (0.05 + 0.95 * fm) * (0.5 + 0.9 * sm(-0.45, 0.35, cl)) * (0.25 + 1.15 * sm(-0.35, 0.3, grp))
    * (0.03 + 0.97 * sm(-0.62, -0.32, stand)) * (1 + 0.55 * young - 0.2 * old) * (slope > 0.8 ? 0.5 : 1);
  const tk = Math.max(1, w.mods.trees), dn = Math.min(1, dens / tk) * tk;   // treeField: at most one tree per (area / tk) cell
  const pBig = 0.12 + 0.5 * old, pPole = 0.2 + 0.45 * young, sc = pBig * 1.27 + pPole * 0.57 + Math.max(0, 1 - pBig - pPole) * 0.88;
  out[0] = 16 * sc * 1.6 * (0.75 + 0.25 * Math.min(1, dn * 1.5));   // the outline of a stand seen from afar is the upper envelope of its crowns (~90th percentile of the tops); open stands look lower
  out[1] = 1 - Math.exp(-dn * 1.6);               // ~ crowns of 4-5 m on 4 m cells
  return out;
}
// occlusion from the trees around (x, z): contact darkening at trunk bases, drip-line shade
// out: contact, crown shade, and how much a place is inside the stand (living trees within ~8 m by nearness: ~0.6 for
// one tree 4 m away, 2 in a common stand, 4 and more in a dense one); the same, young trees counting by their size
function treeShade(TF, x, z, lod, out) {
  let c = 0, s = 0, st = 0, sz = 0; const ci = Math.floor(x / TF.tc) - TF.i0, cj = Math.floor(z / TF.tc) - TF.j0, R = Math.ceil(2 * TC / TF.tc), S = TF.shade;   // 8 m around
  for (let b = Math.max(0, cj - R), b1 = Math.min(TF.ni - 1, cj + R); b <= b1; b++) for (let o = (b * TF.ni + Math.max(0, ci - R)) * 7, o1 = (b * TF.ni + Math.min(TF.ni - 1, ci + R)) * 7; o <= o1; o += 7) {
    const g = S[o]; if (!g) continue;
    const dx = S[o + 1] - x, dz = S[o + 2] - z, d2 = dx * dx + dz * dz;
    if (lod === 0) c += 0.2 * Math.exp(-d2 / S[o + 3]);
    if (g > 1) { s += S[o + 5] * Math.exp(-d2 / S[o + 4]); const e = Math.exp(-d2 / 30); st += e; sz += e * S[o + 6]; }
  }
  out[0] = c; out[1] = s; out[2] = st; out[3] = sz; return out;
}
// instances of one kind: records of IREC floats, room doubled as they come
class Recs {
  constructor() { this.a = NONE; this.n = 0; }
  add(x, y, z, ry, sc, tx, tz, tint, f) {
    let a = this.a; const n = this.n; if (n === a.length) { a = new Float32Array(n * 2 || IREC * 64); a.set(this.a); this.a = a; }
    a[n] = x; a[n + 1] = y; a[n + 2] = z; a[n + 3] = ry; a[n + 4] = sc; a[n + 5] = tx; a[n + 6] = tz; a[n + 7] = tint; a[n + 8] = f; this.n = n + IREC;
  }
}
const NONE = new Float32Array(0);
function veg(w, road, ox, oz, lod, TF, HG) {
  // terrain slope from the chunk's padded height grid (cheap; floor decals are oriented with it)
  const grad = (x, z, out) => { const { H, P, step } = HG, fx = (x - ox) / step + 1, fz = (z - oz) / step + 1;
    const i = Math.max(0, Math.min(P - 2, Math.floor(fx))), j = Math.max(0, Math.min(P - 2, Math.floor(fz))), tx = Math.min(1, Math.max(0, fx - i)), tz = Math.min(1, Math.max(0, fz - j)), k = j * P + i;
    out[0] = ((H[k + 1] - H[k]) * (1 - tz) + (H[k + P + 1] - H[k + P]) * tz) / step; out[1] = ((H[k + P] - H[k]) * (1 - tx) + (H[k + P + 1] - H[k + 1]) * tx) / step; return out; };
  const GR = [0, 0];
  const B = BIOMES[w.biome], lists = KIND.map(() => new Recs()), info = {}, K = KI, E = [0, 0, 0], SH = [0, 0, 0, 0];
  const put = (k, x, z, rot, sc, r, tint = 1, tilt = 0.04, fmv = 0.5) => {
    const y = height(w, road, x, z, info);
    lists[k].add(x - ox, y, z - oz, rot, sc, (r.next() - 0.5) * tilt, (r.next() - 0.5) * tilt, tint, fmv);
  };
  // explicit orientation: up axis (ux, uz horizontal parts), yaw ry; y offset dy
  const putUp = (k, x, z, ry, sc, ux, uz, tint, fmv, dy = 0) => {
    const y = height(w, road, x, z, info) + dy, uy = Math.sqrt(Math.max(0.2, 1 - ux * ux - uz * uz)); upEuler(ry, ux, uy, uz, E);
    lists[k].add(x - ox, y, z - oz, E[0], sc, E[1], E[2], tint, fmv);
  };
  const roadD = (x, z) => { const d = roadAt(road, x, z, info) ? Math.abs(info.d) - info.hw : 1e9; return road.net ? Math.min(d, netBare(road, x, z)) : d; };
  const steep = (x, z, d = 1.5) => { const h0 = height(w, road, x + d, z), h1 = height(w, road, x - d, z), h2 = height(w, road, x, z + d), h3 = height(w, road, x, z - d); return Math.max(Math.abs(h0 - h1), Math.abs(h2 - h3)) / (2 * d); };
  const dens0 = TF.dens0, dry = B.dryness, snowy = B.snow > 0, desert = dry > 0.8;
  const pineShare = (x, z) => Math.min(1, Math.max(0, 0.45 + fbm(w.seed + 141, x / 300, z / 300, 3) * 0.9 + (w.biome === 'mountain' || w.biome === 'mud' ? 0.35 : 0) - (snowy ? 0.5 : 0)));
  const clump = (x, z) => fbm(w.seed + 151, x / 42, z / 42, 3);
  // canopy over (x, z), 0 open .. ~1 closed (from the tree field)
  const canopy = (x, z) => Math.min(1, treeShade(TF, x, z, 1, SH)[1] * 3.2);
  const inside = (x, z) => x >= ox && x < ox + CHUNK && z >= oz && z < oz + CHUNK;
  // ---- trees (from the field) ----
  for (const t of TF.list) {
    if (!inside(t.x, t.z) || KLOD[t.k] < lod) continue;
    // (far chunk LODs keep every tree: a chunk changing LOD must not drop trees; small ones are thinned per tree and
    // dithered by distance in the impostor shader, src/world/vegpool.js / src/render/veg.js FARFADE)
    putUp(t.k, t.x, t.z, t.rot, t.is, t.lx, t.lz, t.tint, t.fm);
  }
  if (lod > 1) return pack(lists);
  // ---- understorey + dead wood + rocks: 6 m cells ----
  const UC = 6;
  for (let j = Math.floor(oz / UC); j < Math.floor((oz + CHUNK) / UC); j++) for (let i = Math.floor(ox / UC); i < Math.floor((ox + CHUNK) / UC); i++) {
    const r = rngAt(w.seed, STREAM.ROCKS, i, j), x = (i + r.next()) * UC, z = (j + r.next()) * UC;
    if (!inside(x, z)) continue;
    const fm = forestMask(w, x, z), rd = roadD(x, z); if (rd < 2.2 + clear(road)) continue;
    const edge = fm > 0.15 && fm < 0.75 ? 1 : 0, verge = rd < 12 ? 1 : 0, rockiness = 0.5 + fbm(w.seed + 121, x / 140, z / 140, 2);
    const p = r.next(), rot = r.next() * 6.283;
    if (desert) {
      if (p < 0.18) put(K.scrub, x, z, rot, 0.8 + r.next() * 1.0, r, 0.9 + r.next() * 0.2, 0.1, scrubOwn(rot));
      else if (p < 0.24 * rockiness) put(K.boulder, x, z, rot, 0.5 + r.next() * r.next() * 1.8, r, 0.85 + r.next() * 0.3, 0.3, 0);
      else if (p < 0.30) put(K.quiver, x, z, rot, 1 + r.next() * 1.5, r, 1, 1.2, 0);
      continue;
    }
    const light = 1 - canopy(x, z);
    // light-loving regrowth: gaps and clearings in the forest, forest edges, and a dense wall of young
    // trees / bushes on the road cut (sun reaches it from the road side)
    const cut = rd > 3 && rd < 15 ? sm(15, 6, rd) * (0.2 + 0.8 * fm) : 0;   // edge regrowth where the road cuts through forest
    const sapP = Math.min(0.85, dens0 * (0.35 * fm * light * light + 0.25 * edge + 0.75 * cut) * (snowy ? 0.7 : 1));
    if (p < sapP && steep(x, z) < 0.8) {
      const pine = r.next() < pineShare(x, z), n = 1 + (r.next() < 0.45 + 0.4 * cut ? 1 : 0) + (r.next() < 0.3 * cut ? 1 : 0);   // regrowth comes in groups
      for (let m = 0; m < n; m++) {
        const xs = x + (m ? (r.next() - 0.5) * 3.2 : 0), zs = z + (m ? (r.next() - 0.5) * 3.2 : 0);
        if (!inside(xs, zs) || roadD(xs, zs) < 2.6 + clear(road)) continue;
        const ry = r.next() * 6.283, v = r.next();
        if (v < 0.38) {   // young trees: the mid layer (3-7 m; spruce poles or young birch)
          const H = (0.2 + r.next() * 0.26) * 16, u = r.next(); let kk = K.pine1, sc = H / 16;
          if (!pine) [kk, sc] = u < 0.3 * (snowy ? 0.4 : 1) ? lpPick(LP_BIRCH, H, u / 0.3) : lpPick(LP_POLE, H, u);
          putUp(kk, xs, zs, ry, sc, (r.next() - 0.5) * 0.06, (r.next() - 0.5) * 0.06, 0.85 + r.next() * 0.3, fm);
        } else if (v < 0.78 || snowy) {
          const sc = 1.0 + r.next() * r.next() * 2.6, u = r.next();
          if (pine || u < 0.4) putUp(pine ? K.sapPine : K.sapFir, xs, zs, ry, sc, (r.next() - 0.5) * 0.08, (r.next() - 0.5) * 0.08, 0.85 + r.next() * 0.3, fm);
          else { const [kk, s2] = lpPick(LP_SAP, sc * 1.3, (u - 0.4) / 0.6); putUp(kk, xs, zs, ry, s2, (r.next() - 0.5) * 0.08, (r.next() - 0.5) * 0.08, 0.85 + r.next() * 0.3, fm); }
        }
        else put(r.next() < 0.5 ? K.shrub : K.shrub2, xs, zs, ry, 0.75 + r.next() * 0.8, r, 0.85 + r.next() * 0.3, 0.1, fm);
      }
      continue; }
    let q = p - sapP;
    if (q < 0.10 * rockiness) { const v = r.next(); put(!fm || steep(x, z) > 0.4 ? K.rock : v < 0.33 ? K.mossRock : v < 0.66 ? K.mossRock2 : K.mossRock3, x, z, rot, 0.45 + r.next() * r.next() * 1.4, r, 0.85 + r.next() * 0.3, 0.5, fm); continue; }
    q -= 0.10 * rockiness;
    const forest = fm > 0.35 && dens0 > 0.25, oldF = sm(-0.05, 0.45, fbm(w.seed + 181, x / 160, z / 160, 2));
    const logP = forest ? 0.09 + 0.08 * oldF + 0.04 * verge : 0;   // fallen wood: more in old stands
    if (q < logP) { const v = r.next(); put(v < 0.4 ? K.log : v < 0.7 ? K.logPine : K.logTrunk, x, z, rot, 0.75 + r.next() * 0.55, r, 0.9 + r.next() * 0.2, 0.08, fm); continue; }
    q -= logP;
    if ((forest || verge) && q < 0.035 + 0.06 * verge) { put(K.stump, x, z, rot, 0.45 + r.next() * 0.45, r, 0.9 + r.next() * 0.2, 0.06, fm); continue; }
    q -= (forest || verge) ? 0.035 + 0.06 * verge : 0;
    if (verge && q < 0.05 && steep(x, z) > 0.25) { put(K.roots, x, z, rot, 0.8 + r.next() * 0.5, r, 0.9, 0.3, fm); continue; }
    if ((edge || verge) && q < 0.05 + 0.03 * light && !snowy) { put(r.next() < 0.5 ? K.shrub : K.shrub2, x, z, rot, 0.6 + r.next() * 0.7, r, 0.85 + r.next() * 0.3, 0.1, fm); continue; }
    if (forest && q < 0.14 + 0.05 * oldF) put(K.deadTree, x, z, rot, 1.0 + r.next() * 1.4, r, 0.9 + r.next() * 0.2, 0.12, fm);
  }
  // ---- soft growth of the forest edge: 2 m cells, own stream ----
  // What closes a real forest to the eye: young birch, rowan, hazel and spruce, bracken, raspberry and nettles in thickets
  // along the tree line, round the trunks and in the gaps, thickest 8-40 m from the road, thinner deep in the stand where
  // no light comes. A thicket is graded like a real one: tall in its heart, bracken, raspberry and nettles along its skirt. Cards
  // without a collider (veg.js brush): everything here gives way to a car. Low beside the road and on the inside of corners,
  // so the road ahead stays in sight.
  if (!desert && nearest(road, ox + CHUNK / 2, oz + CHUNK / 2, {}, 64 + 0.71 * CHUNK).dist < 64 + 0.71 * CHUNK) for (let j = Math.floor(oz / 2); j < Math.floor((oz + CHUNK) / 2); j++) for (let i = Math.floor(ox / 2); i < Math.floor((ox + CHUNK) / 2); i++) {
    const r = rngAt(w.seed, STREAM.VEG, i, j, 13), x = (i + r.next()) * 2, z = (j + r.next()) * 2, u = r.next(), mtn = w.biome === 'mountain';
    const tn = fbm(w.seed + 197, x / 13, z / 13, 2), most = (0.2 + 0.8 * sm(-0.38, 0, tn)) * (mtn ? 0.6 : 1); if (u > most || !inside(x, z)) continue;
    const rd = roadD(x, z); if (rd < 2.6 + clear(road) || rd > 80) continue;   // (the road is looked for within 64 m)
    const st = treeShade(TF, x, z, 1, SH)[2], deep = sm(2.6, 5.5, st), edge = Math.max(sm(0.08, 0.7, st), 0.45 * sm(0.35, 0.8, forestMask(w, x, z)));
    const core = sm(-0.12, 0.24, tn) * sm(0.25, 0.8, edge);   // 0 skirt of the thicket .. 1 its heart
    let P = most * edge * (1 - 0.55 * deep);
    if (u > P) continue;
    const kv = info.dist < 1e8 ? road.curv[info.i] * info.d : 0, inner = kv > 0 && rd < 18 ? sm(0.004, 0.014, Math.abs(road.curv[info.i])) : 0;
    P *= sm(1.8, 7, rd) * (1 - 0.6 * sm(42, 78, rd)) * (1 - 0.45 * inner); if (u > P || steep(x, z) > 0.9) continue;
    const v = r.next(), g = fbm(w.seed + 199, x / 19, z / 19, 2) + (r.next() - 0.5) * 0.3, cap = Math.min(0.75 + 0.3 * Math.max(0, rd - 3), 2.6 - 1.7 * inner);
    const pick = (...a) => { let t = v; for (let n = 0; n < a.length; n += 2) if ((t -= a[n + 1]) < 0) return a[n]; return a[0]; }, tall = r.next() < 0.12 + 0.75 * core && cap > 1.1;
    // winter: young firs stand among the others in the heart of a thicket, not one by one as dark dots on the open snow
    const c = snowy ? (v < 0.5 || core < 0.3 ? BR_TWIGS[Math.floor(v * 40) % 5] : v < 0.66 || cap < 1.3 ? BR_SNOWLOW : BR_SNOWFIR[v < 0.83 ? 0 : 1])
      : mtn ? (tall ? pick(BR.spruce, 0.4, BR.birch, 0.4, BR.heath, 0.2) : pick(BR.heath, 0.75, BR.bracken, 0.25))
      : tall ? (st > 2.6 ? pick(BR.spruce, 0.6, BR.rowan, 0.4) : g < -0.1 ? pick(BR.birch, 0.4, BR.hazel, 0.35, BR.rowan, 0.15, BR.spruce, 0.1) : pick(BR.spruce, 0.34, BR.birch, 0.32, BR.rowan, 0.22, BR.hazel, 0.12))
      : st > 2.6 ? pick(BR.bracken, 0.75, BR.raspberry, 0.25) : g > 0.08 ? pick(BR.raspberry, 0.45, BR.nettle, 0.42, BR.bracken, 0.13) : pick(BR.bracken, 0.6, BR.raspberry, 0.25, BR.nettle, 0.15);
    const [h0, h1] = snowy ? (c === BR_SNOWLOW ? [0.6, 1.2] : BR_SNOWFIR.includes(c) ? [1.2, 1.9 + core] : [0.5, 1.2 + 0.6 * core]) : BR_H[c], H = Math.min(cap, h0 + (h1 - h0) * r.next() * (0.35 + 0.65 * core)) * (0.9 + 0.2 * r.next());
    put(K.brush, x, z, r.next() * 6.283, H, r, (0.86 + 0.28 * r.next()) * (1 - 0.25 * deep) * (!snowy && (c === BR.spruce || c === BR.heath) ? 1.12 : 1), 0.12, c + 0.98 * r.next());
  }
  // ---- desert bushes (soft): the plants of the shared grid, src/gen/scrub.js; the same limits as in the ground shader ----
  if (desert) {
    const C = SCRUB.cell, S = [0, 0, 0, 0];
    for (let j = Math.floor(oz / C); j <= Math.floor((oz + CHUNK) / C); j++) for (let i = Math.floor(ox / C); i <= Math.floor((ox + CHUNK) / C); i++) {
      scrubAt(i, j, 1, S); const x = (i + S[0]) * C, z = (j + S[1]) * C; if (!inside(x, z)) continue;
      const [hx, hz] = grad(x, z, GR), l = Math.hypot(hx, 1, hz);
      const sz = scrubAt(i, j, scrubDensity(x, z) * sm(3, 6, roadD(x, z)) * (1 - sm(0.12, 0.3, 1 - 1 / l)), S)[2]; if (sz < 0.1) continue;
      lists[K.desertBush].add(x - ox, height(w, road, x, z, info), z - oz, S[3] * 570, sz, 0, 0, 1, S[3]);   // the rest follows from its number (veg.js)
    }
  }
  if (lod > 0) return pack(lists);
  // ---- floor decals: needle duff ring at each trunk (contact darkening), litter / moss under canopy ----
  // litter instance field 8 = atlas cell (0 needle duff, 1 needles + cones, 2 brown leaves, 3 moss)
  if (!desert) for (const t of TF.list) {
    if (!inside(t.x, t.z)) continue;
    const r = rngAt(w.seed, STREAM.VEG, Math.floor(t.x * 8), Math.floor(t.z * 8), 11), stand = sm(1, 1.7, treeShade(TF, t.x, t.z, 1, SH)[3]), n = t.sc > 0.9 && stand > 0.3 ? 2 : 1;   // a lone tree: one small patch at the trunk
    for (let m = 0; m < n; m++) {
      const a = r.next() * 6.283, o = m ? 0.5 + r.next() * 0.9 : r.next() * 0.25, x = t.x + Math.cos(a) * o, z = t.z + Math.sin(a) * o;
      if (!inside(x, z) || roadD(x, z) < 1.2) continue;
      const rs = (1.5 + r.next() * 0.9) * (0.55 + 0.6 * t.sc) * (0.6 + 0.4 * stand), [hx, hz] = grad(x, z, GR), l = Math.hypot(hx, 1, hz);
      putUp(K.litter, x, z, r.next() * 6.283, rs, -hx / l, -hz / l, (snowy ? 0.85 : 0.62) + r.next() * 0.16, m && !snowy && r.next() < 0.35 ? 1 : 0, 0.025);
    }
  }
  // ---- ground cover: 1.25 m cells ----
  // One cover patch per cell (four small ones on the verge, whose shoulder and ditch curve too tightly for big ones) makes a closed sward of mixed heights: short turf at the road edge,
  // meadow with weeds, dry grass and seed heads in patches beyond it, blueberry and bare needle floor under the trees.
  // Scanned 3D tufts, ferns and weeds stand in it near the eye.
  const GC = 1.25, LAND = 32 * (1 + Object.keys(BIOMES).indexOf(w.biome));   // LAND: weeds and the plants of the road's edge lie differently in every country, else a seed has the same tuft at the same bend in all of them
  // a big patch keeps to the middle half of its cell: free in it, neighbours stood up to 2.5 m apart and left bald spots with
  // a hard edge. It stays in its chunk, so the cell's later plants draw the same random numbers.
  const mid = (v, c, o) => Math.min(o + CHUNK - 0.01, Math.max(o, (v + (c + 0.5) * GC) / 2));
  const cover = (r, x, z, rd, row, hf, sc, tint) => {
    if (!inside(x, z)) return;
    const y = height(w, road, x, z, info); let hx, hz;
    if (rd < 7) { const e = 0.3; hx = (height(w, road, x + e, z) - y) / e; hz = (height(w, road, x, z + e) - y) / e; }   // shoulder and ditch: the 2 m grid misses them
    else [hx, hz] = grad(x, z, GR);
    const l = Math.hypot(hx, 1, hz); upEuler(r.next() * 6.283, -hx / l, 1 / l, -hz / l, E);
    lists[K.cover].add(x - ox, y, z - oz, E[0], sc, E[1], E[2], tint, row + Math.min(0.99, Math.max(0, hf)));
  };
  for (let j = Math.floor(oz / GC); j < Math.floor((oz + CHUNK) / GC); j++) for (let i = Math.floor(ox / GC); i < Math.floor((ox + CHUNK) / GC); i++) {
    const r = rngAt(w.seed, STREAM.VEG, i, j), x = (i + r.next()) * GC, z = (j + r.next()) * GC;
    if (!inside(x, z)) continue;
    const p = r.next(), rd = roadD(x, z), rot = r.next() * 6.283, tint = 0.88 + r.next() * 0.24;
    if (rd < 0.45 + r.next() * 0.5 || rd > 95) continue;   // (further out than any cover band reaches from the road)
    const fm = forestMask(w, x, z), clumpN = fbm(w.seed + 133, x / 9, z / 9, 2);
    if (snowy) {   // grass tips and twigs through the snow, in patches
      if (p < 0.02) put(K.branches, x, z, rot, 0.6 + r.next() * 0.6, r, 1, 0.1, fm); else if (p < 0.032) put(K.twigs, x, z, rot, 0.8 + r.next(), r, 1, 0.1, fm);
      else if (rd > 1.6 && r.next() < 0.015 + 0.4 * sm(0.1, 0.5, clumpN)) cover(r, x, z, rd, r.next() < 0.6 ? CV.bunch : CV.seed, r.next() * 0.5, 0.2 + r.next() * 0.22, tint);
      continue;
    }
    grad(x, z, GR); const sl = Math.hypot(GR[0], GR[1]);
    if (desert) {   // bunch grass in loose colonies, stones between
      if (sl > 0.75) continue;
      const col = 0.03 + 0.42 * sm(0.0, 0.5, clumpN);
      if (p < col) for (let m = r.next() < 0.6 ? 3 : 1; m > 0; m--) { const s = r.next(), a = r.next() * 6.283, d = m > 1 ? 0.35 + r.next() * 0.6 : 0, xs = x + Math.cos(a) * d, zs = z + Math.sin(a) * d; cover(r, xs, zs, roadD(xs, zs), CV.bunch, s * 0.75, 0.26 + s * 0.24, tint * 0.8); }   // tussocks, each one patch
      else if (p > 0.89 && p < 0.898 && rd > 2.5) put(K.scrub, x, z, rot, 0.6 + r.next() * r.next() * 1.4, r, tint, 0.1, scrubOwn(rot));
      else if (p > 0.80 && p < 0.86) put(K.roadStone, x, z, rot, 0.08 + r.next() * r.next() * 0.6, r, tint, 1.5, fm);
      continue;
    }
    const cov = canopy(x, z), stand = SH[3], patch = fbm(w.seed + 131, x / 16, z / 16, 2), verge = rd < 8 ? Math.min(1, 1.3 - rd / 8) : 0;
    const open = (1 - cov) * (1 - 0.55 * fm * dens0), under = sm(0.9, 1.7, stand) * (1 - 0.85 * verge);   // light on the floor; share of forest floor (needles, moss, bilberry) among the trees, where the terrain shader has it too (groundAttr)
    const near1 = sm(0.3, 1.2, SH[2]) * (1 - 0.85 * verge);   // near any tree: no scanned tufts (the costliest of the cover)
    const small = rd < 6.5; if (sl < (small ? 1.1 : 0.7) + r.next() * 0.9) for (let m = 0; m < (small ? 4 : 1); m++) {
      const xs = m ? (i + r.next()) * GC : small ? x : mid(x, i, ox), zs = m ? (j + r.next()) * GC : small ? z : mid(z, j, oz), rs = m ? roadD(xs, zs) : rd, u = r.next(), v = r.next(), tn = tint * (1 - 0.35 * cov * fm), sc = small ? 0.5 + r.next() * 0.16 : 0.85 + r.next() * 0.3;
      if (rs < 0.55 || r.next() > sm(0.3, 1.2, rs + clumpN * 0.5)) continue;   // ragged start on the shoulder
      if (r.next() < under) {   // forest floor: blueberry in patches, a little thin grass, moss and needles between
        const berry = sm(-0.3, 0.15, patch) * (1 - 0.6 * sm(0.75, 1, cov)) * (1 - dry);
        if (u < 0.85 * berry) cover(r, xs, zs, rs, CV.dwarf, 0.2 + v * 0.7, sc, tn); else if (u > 0.86) cover(r, xs, zs, rs, CV.turf, v * 0.5, sc, tn);
        continue;
      }
      const near = sm(0.6, 3.2, rs), tall = near * (0.25 + 0.5 * v + 0.35 * patch), dk = sm(-0.05, 0.45, clumpN + (dry - 0.2) * 0.5 + sl * 0.3), wk = sm(0.1, 0.45, fbm(w.seed + 135 + LAND, x / 4.5, z / 4.5, 2)) * (1 - dry);
      const row = u < 0.10 + 0.45 * wk ? (near > 0.4 && v * wk > 0.45 ? CV.flowers : CV.weeds) : near < 0.5 || u < 0.32 ? CV.turf : u > 1 - 0.30 * dk * near ? CV.seed : u > 1 - 0.75 * dk ? CV.dry : w.biome === 'mountain' && patch > 0.12 && rs > 4 ? CV.dwarf : CV.meadow;
      cover(r, xs, zs, rs, row, row === CV.turf ? 0.35 * near + 0.5 * v : tall, sc, tn);
    }
    // scanned 3D plants near the eye: tufts in light, almost none under closed canopy
    const gp = Math.min(0.97, (0.92 * open * open + 0.03) * (0.6 + 0.75 * sm(-0.4, 0.3, patch)) + 0.9 * verge) * 0.42;
    if (p < gp) {
      if (rd < 1.2 || r.next() < 0.9 * near1) continue;
      const v = r.next(); put(v < 0.3 ? K.grass : v < 0.5 ? K.grass2 : K.grass3, x, z, rot, (0.55 + r.next() * 0.4) * (0.6 + 0.4 * sm(1, 4, rd)), r, tint, 0.12, fm);
      continue;
    }
    const q = (p - gp) / Math.max(0.08, 1 - gp), shade = cov * fm;
    // ferns in half shade (moist, under open canopy), weeds in light
    if (shade > 0.15 && cov < 0.85 && q < 0.3 * (0.5 + patch)) { put(r.next() < 0.5 ? K.fern : K.fern2, x, z, rot, 0.75 + r.next() * 0.6, r, 0.85 + r.next() * 0.3, 0.15, fm); continue; }
    if (q < 0.26 && shade > 0.15) { put(r.next() < 0.5 ? K.twigs : K.branches, x, z, rot, 0.8 + r.next() * 0.9, r, 0.9 + r.next() * 0.2, 0.1, fm); continue; }
    if (q >= 0.22 && q < 0.27 && cov < 0.5) { put(K.weed, x, z, rot, 1.2 + r.next() * 1.2, r, 0.9 + r.next() * 0.2, 0.15, fm); continue; }
    if (q < 0.33 && (shade > 0.1 || sl > 0.3)) { put(K.roadStone, x, z, rot, 0.12 + r.next() * r.next() * 0.45, r, 0.75 + r.next() * 0.3, 1.5, fm); continue; }   // stones on the forest floor and on open slopes
  }
  // Road edge: small low patches from the last gravel outward, own stream: grass gets shorter, thinner and drier toward the road, with a single weed or
  // dead stalk in it, and leaves bare ground between (materials.js thins the turf there too).
  if (!desert && !snowy) for (let n = 0; n < samples(road); n++) {
    if (road.net && road.deck[n]) continue;
    const x0 = road.x[n], z0 = road.z[n]; if (x0 < ox - 12 || x0 > ox + CHUNK + 12 || z0 < oz - 12 || z0 > oz + CHUNK + 12) continue;
    const hw = road.width[n] * 0.5, hh = road.heading[n];
    for (let side = -1; side <= 1; side += 2) { const r = rngAt(w.seed, STREAM.VEG, n, side, 14 + LAND);
      for (let m = 0; m < 5; m++) {
        const a = r.next(), o = 0.25 + 1.7 * a, t = r.next() * DS, u = r.next(), v = r.next(), d = side * (hw + o), x = x0 - Math.sin(hh) * d + Math.cos(hh) * t, z = z0 + Math.cos(hh) * d + Math.sin(hh) * t;
        if (road.net && roadD(x, z) < o * 0.7) continue;   // on another road's pavement
        const cl = fbm(w.seed + 133 + LAND, x / 3.1, z / 3.1, 2) + 0.35 * fbm(w.seed + 137 + LAND, x / 14, z / 14, 2); if (cl < 0.12 - 0.42 * a) continue;   // in clumps at the edge, closing behind it
        const weed = u < 0.1 && a > 0.25;   // broad leaves: one small plant, and none on the bare gravel
        cover(r, x, z, o, weed ? CV.weeds : u < 0.3 ? CV.dry : u < 0.38 && a > 0.4 ? CV.seed : u < 0.6 ? CV.meadow : CV.turf, u < 0.6 ? 0.02 + 0.2 * v * a : 0.1 + 0.6 * v * a, weed ? 0.13 + 0.1 * v : 0.2 + 0.2 * v + 0.12 * a, 0.85 + 0.3 * v);
      } }
  }
  // litter and moss patches under the canopy (own stream: placement above is unchanged by them)
  const LC = 2.5;
  if (!desert) for (let j = Math.floor(oz / LC); j < Math.floor((oz + CHUNK) / LC); j++) for (let i = Math.floor(ox / LC); i < Math.floor((ox + CHUNK) / LC); i++) {
    const r = rngAt(w.seed, STREAM.VEG, i, j, 12), x = (i + r.next()) * LC, z = (j + r.next()) * LC;
    if (!inside(x, z)) continue;
    const cov = canopy(x, z), under = sm(0.9, 1.7, SH[3]); if (r.next() > (0.05 * under + 0.45 * Math.max(cov, under)) * (snowy ? 0.4 : 1)) continue;
    const rd = roadD(x, z); if (rd < 1.6) continue;
    const moist = fbm(w.seed + 191, x / 11, z / 11, 2), pine = pineShare(x, z) > 0.6;
    const cell = snowy ? 1 : moist > 0.25 && cov > 0.3 && dry < 0.5 ? 3 : (!pine && r.next() < 0.25) || (cov < 0.35 && r.next() < 0.5) ? 2 : r.next() < 0.55 ? 0 : 1;
    const rs = 1.4 + r.next() * 1.6, [hx, hz] = grad(x, z, GR), l = Math.hypot(hx, 1, hz);
    if (Math.abs(hx) + Math.abs(hz) > 0.9) continue;
    putUp(K.litter, x, z, r.next() * 6.283, rs, -hx / l, -hz / l, 0.78 + r.next() * 0.3, cell, 0.02);
  }
  // loose stones along the shoulders (1 m along the road)
  for (let n = 0; n < samples(road); n += 1) {
    if (road.net && road.deck[n]) continue;
    const x = road.x[n], z = road.z[n]; if (!inside(x, z)) continue;
    for (let side = -1; side <= 1; side += 2) {
      const r = rngAt(w.seed, STREAM.DEBRIS, n, side + 1);
      if (r.next() > 0.35) continue;
      const hw = road.width[n] * 0.5, d = side * (hw + 0.1 + r.next() * r.next() * 1.4), hh = road.heading[n];
      if (road.net && roadD(x - Math.sin(hh) * d, z + Math.cos(hh) * d) < 0.05) continue;
      put(K.roadStone, x - Math.sin(hh) * d + Math.cos(hh) * r.next() * 2, z + Math.cos(hh) * d + Math.sin(hh) * r.next() * 2, r.next() * 6.28, 0.06 + r.next() * r.next() * 0.25, r, 0.8 + r.next() * 0.4, 1.5, 0.5);
    }
  }
  return pack(lists);
}
const pack = lists => lists.map(l => l.n ? l.a.slice(0, l.n) : null);
