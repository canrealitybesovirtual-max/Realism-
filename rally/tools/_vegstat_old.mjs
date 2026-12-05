import { makeWorld } from '../src/gen/world.js';
import { buildRoad } from '../src/gen/road.js';
import { genChunk, KIND, IREC } from '../src/gen/_chunk_old.js';
const w = makeWorld({ seed: process.argv[2] || 1977, biome: process.argv[3] || 'forest' }), road = buildRoad(w);
const cnt = {}; let t = 0, n = 0;
const cx0 = Math.floor(road.x[200] / 128), cz0 = Math.floor(road.z[200] / 128);
for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const t0 = performance.now(); const c = genChunk(w, road, cx0 + a, cz0 + b, 0); t += performance.now() - t0; n++;
  c.veg.forEach((v, i) => { if (v) cnt[KIND[i]] = (cnt[KIND[i]] || 0) + v.length / IREC; }); }
console.log('ms/chunk', (t / n).toFixed(1)); console.log(Object.entries(cnt).map(([k, v]) => k + ':' + (v / n).toFixed(0)).join(' '));
