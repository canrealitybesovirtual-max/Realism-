// Generation worker: builds the road once per world, then chunks on request.
import { buildRoad } from './road.js';
import { genChunk } from './chunk.js';
import { height } from './terrain.js';
let world = null, road = null;
self.onmessage = e => {
  const m = e.data;
  if (m.type === 'init') { world = m.world; const t = performance.now(); road = buildRoad(world); self.postMessage({ type: 'ready', ms: performance.now() - t }); return; }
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
