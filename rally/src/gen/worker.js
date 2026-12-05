// Generation worker: builds the road once per world, then chunks on request.
import { buildRoad } from './road.js';
import { genChunk } from './chunk.js';
import { height } from './terrain.js';
import { forestMask } from './chunk.js';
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
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = (i - m.res / 2) * step, z = (j - m.res / 2) * step, r = Math.hypot(x, z);
      const sl = Math.abs((h[Math.min(k + 1, n * n - 1)] - h[Math.max(k - 1, 0)]) / (2 * step));
      const fm = forestMask(world, m.x + x, m.z + z) * B.treeDensity * world.mods.trees * (sl < 0.9 ? 1 : 0);
      // canopy raise is applied in the vertex shader by distance to the camera (chunks.js): the car moves
      // up to 700 m between rebuilds, so a raise baked around the rebuild point stood over streamed hills
      pos[k * 3] = x; pos[k * 3 + 1] = h[k]; pos[k * 3 + 2] = z; can[k] = fm * 14;
      const rock = Math.min(1, Math.max(0, (sl - 0.5) * 2)), snow = B.snow;
      const g = [0.05, 0.075, 0.045], soil = B.dryness > 0.8 ? [0.42, 0.27, 0.17] : [0.2, 0.19, 0.11], rk = [0.33, 0.32, 0.3];
      for (let c = 0; c < 3; c++) col[k * 3 + c] = snow ? 0.75 * (1 - fm * 0.7) + rk[c] * rock * 0.2 : (soil[c] * (1 - fm) + g[c] * fm) * (1 - rock) + rk[c] * rock;
    }
    let o = 0; for (let j = 0; j < m.res; j++) for (let i = 0; i < m.res; i++) { const a = j * n + i; idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], o); o += 6; }
    self.postMessage({ type: 'far', pos, can, col, idx, x: m.x, z: m.z, ms: performance.now() - t }, [pos.buffer, can.buffer, col.buffer, idx.buffer]); return;
  }
  if (m.type === 'chunk') {
    const t = performance.now(); const c = genChunk(world, road, m.cx, m.cz, m.lod); c.ms = performance.now() - t; c.type = 'chunk'; c.key = m.key; c.gen = m.gen;
    const tr = [c.terrain.pos.buffer, c.terrain.nor.buffer, c.terrain.mat.buffer, c.terrain.aux.buffer, c.terrain.idx.buffer];
    if (c.road) tr.push(c.road.pos.buffer, c.road.uv.buffer, c.road.sf.buffer, c.road.idx.buffer);
    for (const v of c.veg) if (v) tr.push(v.buffer);
    // subarray views share one buffer: copy terrain arrays to their own buffers before transfer
    for (const k of ['pos', 'nor', 'mat', 'aux']) c.terrain[k] = c.terrain[k].slice();
    self.postMessage(c, [...new Set([c.terrain.pos.buffer, c.terrain.nor.buffer, c.terrain.mat.buffer, c.terrain.aux.buffer, c.terrain.idx.buffer, ...(c.road ? [c.road.pos.buffer, c.road.uv.buffer, c.road.sf.buffer, c.road.idx.buffer] : []), ...c.veg.filter(Boolean).map(v => v.buffer)])]);
  }
};
