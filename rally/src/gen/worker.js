// Generation worker: builds the road once per world, then chunks on request.
import { buildRoad } from './road.js';
import { genChunk } from './chunk.js';
import { height } from './terrain.js';
import { standCanopy } from './chunk.js';
import { hash } from './rng.js';
import { BIOMES } from './world.js';
let world = null, road = null;
self.onmessage = e => {
  const m = e.data;
  if (m.type === 'init') { world = m.world; const t = performance.now(); road = buildRoad(world); self.postMessage({ type: 'ready', ms: performance.now() - t }); return; }
  if (m.type === 'far') {      // horizon terrain: coarse grid, distant forest raised into a canopy silhouette
    const t = performance.now(), n = m.res + 1, step = m.size / m.res, B = BIOMES[world.biome];
    const pos = new Float32Array(n * n * 3), can = new Float32Array(n * n), col = new Float32Array(n * n * 3), idx = new Uint32Array(m.res * m.res * 6), info = {};
    const h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = m.x + (i - m.res / 2) * step, z = m.z + (j - m.res / 2) * step; h[j * n + i] = height(world, road, x, z, info); }
    const SC = [0, 0];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = (i - m.res / 2) * step, z = (j - m.res / 2) * step;
      const sl = Math.max(Math.abs((h[Math.min(k + 1, n * n - 1)] - h[Math.max(k - 1, 0)]) / (2 * step)), Math.abs((h[Math.min(k + n, n * n - 1)] - h[Math.max(k - n, 0)]) / (2 * step)));
      // canopy: the stand's mean tree top from the tree field's own fields (chunk.js standCanopy), on a world-fixed
      // grid (chunks.js snaps the centre), with a per-vertex crown jitter so ridges show a ragged treeline;
      // the raise is applied in the vertex shader by distance to the camera (chunks.js)
      const gx = Math.round((m.x + x) / step), gz = Math.round((m.z + z) / step);
      standCanopy(world, m.x + x, m.z + z, sl, SC); const jit = 0.9 + 0.2 * ((hash(world.seed, 77, gx, gz) & 1023) / 1023);   // small: the crown fringe (chunks.js) gives the ragged outline
      const cov = Math.min(1, Math.max(0, (SC[1] - 0.08) / 0.4)), fm = cov * cov * (3 - 2 * cov);   // closed enough to read as forest from afar
      // the coarse grid cuts across crests: the canopy stands on the highest ground around its vertex (half a cell)
      let hx = h[k]; if (fm > 0) for (const [a, b] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) hx = Math.max(hx, height(world, road, m.x + x + a * step, m.z + z + b * step, info));
      pos[k * 3] = x; pos[k * 3 + 1] = h[k]; pos[k * 3 + 2] = z; can[k] = (SC[0] * jit + hx - h[k]) * fm;
      // rock on steep ground, but not under a closed stand (it read as pale grey crowns on forested crests); darker,
      // browner rock and soil than before (0.33 grey was as bright as the haze); the shader adds tone / strata (chunks.js)
      const rock = Math.min(1, Math.max(0, (sl - 0.5) * 2)) * (1 - 0.8 * fm), snow = B.snow;
      const g = [0.035, 0.055, 0.034], soil = B.dryness > 0.8 ? [0.42, 0.27, 0.17] : [0.14, 0.135, 0.085], rk = [0.17, 0.16, 0.145];
      for (let c = 0; c < 3; c++) col[k * 3 + c] = snow ? 0.75 * (1 - fm * 0.7) + rk[c] * rock * 0.2 : (soil[c] * (1 - fm) + g[c] * fm) * (1 - rock) + rk[c] * rock;
    }
    let o = 0; for (let j = 0; j < m.res; j++) for (let i = 0; i < m.res; i++) { const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o); o += 6; }
    // crown fringe (src/world/chunks.js): the forested cells within FRINGE_R of the centre (beyond it a crown is under a pixel)
    const fidx = new Uint32Array(idx.length), FR = Math.min(m.size / 2, 3000); let nf = 0;
    for (let j = 0; j < m.res; j++) for (let i = 0; i < m.res; i++) {
      const a = j * n + i; if (!(can[a] > 0 || can[a + 1] > 0 || can[a + n] > 0 || can[a + n + 1] > 0)) continue;
      if (Math.hypot((i + 0.5 - m.res / 2) * step, (j + 0.5 - m.res / 2) * step) > FR) continue;
      fidx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], nf); nf += 6;
    }
    const nor = normals(pos, idx);   // here, not on the main thread (26k vertices every 700 m was a frame spike)
    self.postMessage({ type: 'far', pos, nor, bs: sphere(pos), can, col, idx, fidx, nf, x: m.x, z: m.z, ms: performance.now() - t }, [pos.buffer, nor.buffer, can.buffer, col.buffer, idx.buffer, fidx.buffer]); return;
  }
  if (m.type === 'chunk') {
    const t = performance.now(); const c = genChunk(world, road, m.cx, m.cz, m.lod); c.type = 'chunk'; c.key = m.key; c.gen = m.gen;
    // main-thread work done here instead (src/world/chunks.js build runs inside the frame): bounding
    // spheres and the road ribbon's vertex normals
    c.terrain.bs = sphere(c.terrain.pos);
    if (c.road) { c.road.bs = sphere(c.road.pos); c.road.nor = normals(c.road.pos, c.road.idx); }
    c.ms = performance.now() - t;
    const tr = [c.terrain.pos.buffer, c.terrain.nor.buffer, c.terrain.mat.buffer, c.terrain.aux.buffer, c.terrain.idx.buffer];
    if (c.road) tr.push(c.road.pos.buffer, c.road.uv.buffer, c.road.sf.buffer, c.road.idx.buffer);
    for (const v of c.veg) if (v) tr.push(v.buffer);
    // subarray views share one buffer: copy terrain arrays to their own buffers before transfer
    for (const k of ['pos', 'nor', 'mat', 'aux']) c.terrain[k] = c.terrain[k].slice();
    self.postMessage(c, [...new Set([c.terrain.pos.buffer, c.terrain.nor.buffer, c.terrain.mat.buffer, c.terrain.aux.buffer, c.terrain.idx.buffer, ...(c.road ? Object.values(c.road).filter(a => a?.buffer).map(a => a.buffer) : []), ...c.veg.filter(Boolean).map(v => v.buffer)])]);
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
