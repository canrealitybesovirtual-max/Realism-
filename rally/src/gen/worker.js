// Generation worker: builds the road once per world, then chunks on request.
import { buildRoad } from './road.js';
import { genChunk } from './chunk.js';
import { height } from './terrain.js';
import { standCanopy } from './chunk.js';
import { hash } from './rng.js';
import { chunkShade } from './treeshade.js';
let world = null, road = null, sun = null;
self.onmessage = e => {
  const m = e.data;
  if (m.type === 'init') { world = m.world; sun = m.sun; const t = performance.now(); road = buildRoad(world); self.postMessage({ type: 'ready', ms: performance.now() - t }); return; }
  if (m.type === 'far') {      // horizon terrain: coarse grid, distant forest raised into a canopy silhouette
    const t = performance.now(), n = m.res + 1, step = m.size / m.res;
    const pos = new Float32Array(n * n * 3), can = new Float32Array(n * n), col = new Float32Array(n * n), idx = new Uint32Array(m.res * m.res * 6), info = {};
    const h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = m.x + (i - m.res / 2) * step, z = m.z + (j - m.res / 2) * step; h[j * n + i] = height(world, road, x, z, info); }
    const SC = [0, 0];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = (i - m.res / 2) * step, z = (j - m.res / 2) * step;
      const sl = Math.max(Math.abs((h[Math.min(k + 1, n * n - 1)] - h[Math.max(k - 1, 0)]) / (2 * step)), Math.abs((h[Math.min(k + n, n * n - 1)] - h[Math.max(k - n, 0)]) / (2 * step)));
      // canopy: the stand's mean tree top from the tree field's own fields (chunk.js standCanopy), on a world-fixed
      // grid (chunks.js snaps the centre), uneven from vertex to vertex as the age of a wood is, so its outline is not
      // the straight lines of the grid; the raise is applied in the vertex shader by distance to the camera (chunks.js)
      const gx = Math.round((m.x + x) / step), gz = Math.round((m.z + z) / step);
      standCanopy(world, m.x + x, m.z + z, sl, SC); const jit = 0.8 + 0.4 * ((hash(world.seed, 77, gx, gz) & 1023) / 1023);
      const cov = Math.min(1, Math.max(0, (SC[1] - 0.08) / 0.4)), fm = cov * cov * (3 - 2 * cov);   // closed enough to read as forest from afar
      // the coarse grid cuts across crests: the canopy stands on the highest ground around its vertex (half a cell)
      let hx = h[k]; if (fm > 0) for (const [a, b] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) hx = Math.max(hx, height(world, road, m.x + x + a * step, m.z + z + b * step, info));
      pos[k * 3] = x; pos[k * 3 + 1] = h[k]; pos[k * 3 + 2] = z; can[k] = (SC[0] * jit + Math.min(hx - h[k], 14)) * fm;
      // rock on steep ground, but not under a closed stand (it read as pale grey crowns on forested crests); the tone
      // of ground, rock and forest is the shader's (chunks.js farMaterial, the same field as the near terrain)
      col[k] = Math.min(1, Math.max(0, (sl - 0.5) * 2)) * (1 - 0.8 * fm);
    }
    { const B = blur3(can, n); for (let k = 0; k < n * n; k++) can[k] = (can[k] + B[k]) / 2; }   // a wood ends over two cells, so the shader can fray its edge (chunks.js) instead of drawing the grid's own straight one
    let o = 0; for (let j = 0; j < m.res; j++) for (let i = 0; i < m.res; i++) { const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o); o += 6; }
    // Crown line (src/world/chunks.js farMaterial): upright strips of tree tops standing in the canopy, one per forested cell,
    // across the direction it is seen in from the centre. The camera moves up to ~700 m before the next rebuild: cells near
    // the centre may be seen from any side and get two crossing ones, and the strips reach 700 m past where they have
    // sunk into the canopy (1.7 km). Past 1.3 km only those on convex ground are kept: the others never make an outline.
    // The upper corners are a second set of vertices after the grid's own (aRock 2 marks them).
    const N = n * n, fidx = new Uint32Array(idx.length), FIN_R = 2400 + step; let nf = 0;
    const fin = (a, b) => { fidx.set([a, b, a + N, a + N, b, b + N], nf); nf += 6; };
    for (let j = 1; j < m.res - 1; j++) for (let i = 1; i < m.res - 1; i++) {
      const a = j * n + i; if (!(can[a] > 2 || can[a + 1] > 2 || can[a + n] > 2 || can[a + n + 1] > 2)) continue;
      const x = (i + 0.5 - m.res / 2) * step, z = (j + 0.5 - m.res / 2) * step, r = Math.hypot(x, z); if (r > FIN_R) continue;
      if (r < 800) { fin(a, a + 1); fin(a, a + n); continue; }
      const u = Math.abs(x) / r, v = Math.abs(z) / r, di = u > 0.38 ? Math.sign(x) : 0, dj = v > 0.38 ? Math.sign(z) : 0;   // one cell on, away from the centre
      if (r > 1300 && 2 * h[a] < h[a + dj * n + di] + h[a - dj * n - di] - 0.02 * step) continue;
      if (!di) fin(a, a + 1); else if (!dj) fin(a, a + n); else if (di * dj > 0) fin(a + 1, a + n); else fin(a, a + n + 1);
    }
    const nor = farNormals(h, can, n, step), twice = (A, sz) => { const B = new Float32Array(A.length * 2); B.set(A); B.set(A, N * sz); return B; };   // here, not on the main thread (26k vertices every 700 m was a frame spike)
    const pos2 = twice(pos, 3), nor2 = twice(nor, 3), can2 = twice(can, 1), col2 = new Float32Array(2 * N).fill(2); col2.set(col);
    self.postMessage({ type: 'far', pos: pos2, nor: nor2, bs: sphere(pos), can: can2, col: col2, idx, fidx, nf, x: m.x, z: m.z, ms: performance.now() - t }, [pos2.buffer, nor2.buffer, can2.buffer, col2.buffer, idx.buffer, fidx.buffer]); return;
  }
  if (m.type === 'chunk') {
    const t = performance.now(); const c = genChunk(world, road, m.cx, m.cz, m.lod); c.type = 'chunk'; c.key = m.key; c.gen = m.gen;
    // main-thread work done here instead (src/world/chunks.js build runs inside the frame): bounding
    // spheres and the road ribbon's vertex normals
    c.terrain.bs = sphere(c.terrain.pos);
    if (c.road) { c.road.bs = sphere(c.road.pos); c.road.nor = normals(c.road.pos, c.road.idx); }
    c.shade = sun ? chunkShade(c.trees, m.cx, m.cz, sun) : null; delete c.trees;
    c.ms = performance.now() - t;
    const tr = [c.terrain.pos.buffer, c.terrain.nor.buffer, c.terrain.mat.buffer, c.terrain.aux.buffer, c.terrain.idx.buffer];
    if (c.road) tr.push(c.road.pos.buffer, c.road.uv.buffer, c.road.sf.buffer, c.road.idx.buffer);
    for (const v of c.veg) if (v) tr.push(v.buffer);
    // subarray views share one buffer: copy terrain arrays to their own buffers before transfer
    for (const k of ['pos', 'nor', 'mat', 'aux']) c.terrain[k] = c.terrain[k].slice();
    self.postMessage(c, [...new Set([c.terrain.pos.buffer, c.terrain.nor.buffer, c.terrain.mat.buffer, c.terrain.aux.buffer, c.terrain.idx.buffer, ...(c.road ? Object.values(c.road).filter(a => a?.buffer).map(a => a.buffer) : []), ...c.veg.filter(Boolean).map(v => v.buffer), ...(c.shade ? [c.shade.buffer] : [])])]);
  }
};
// bounding sphere [cx, cy, cz, r]: box centre, farthest vertex
function sphere(p) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2; let r2 = 0;
  for (let i = 0; i < p.length; i += 3) { const d = (p[i] - cx) ** 2 + (p[i + 1] - cy) ** 2 + (p[i + 2] - cz) ** 2; if (d > r2) r2 = d; }
  return [cx, cy, cz, Math.sqrt(r2)];
}
// n x n grid: index with the border repeated; 3 x 3 binomial smoothing
const clampAt = n => (i, j) => Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i));
function blur3(I, n) {
  const O = new Float32Array(n * n), at = clampAt(n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) O[j * n + i] = (4 * I[at(i, j)] + 2 * (I[at(i - 1, j)] + I[at(i + 1, j)] + I[at(i, j - 1)] + I[at(i, j + 1)]) + I[at(i - 1, j - 1)] + I[at(i + 1, j - 1)] + I[at(i - 1, j + 1)] + I[at(i + 1, j + 1)]) / 16;
  return O;
}
// Normals of the horizon grid: light over far hills changes slowly. From heights smoothed over the neighbouring cells, more
// under forest (whose crowns even out what is below them), so the 50-110 m facets of the grid do not show as folded card.
function farNormals(h, can, n, step) {
  const S = blur3(h, n), B = blur3(S, n), nor = new Float32Array(n * n * 3), at = clampAt(n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, f = Math.min(1, can[k] / 6), d = (a, b) => ((S[a] - S[b]) * (1 - f) + (B[a] - B[b]) * f) / (2 * step), x = -d(at(i + 1, j), at(i - 1, j)), z = -d(at(i, j + 1), at(i, j - 1)), l = Math.hypot(x, 1, z);
    nor[k * 3] = x / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = z / l;
  }
  return nor;
}
// area-weighted vertex normals of an indexed triangle list (what three's computeVertexNormals does)
function normals(p, idx) {
  const n = new Float32Array(p.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
