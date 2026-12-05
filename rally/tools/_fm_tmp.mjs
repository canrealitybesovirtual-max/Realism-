import { makeWorld } from '../src/gen/world.js';
import { buildRoad } from '../src/gen/road.js';
import { forestMask } from '../src/gen/chunk.js';
const w = makeWorld({ seed: 1977 }), road = buildRoad(w);
let o = '';
for (let n = 0; n < road.N; n += 100) { let f = 0; for (const d of [-25, -12, 12, 25]) { const h = road.heading[n]; f += forestMask(w, road.x[n] - Math.sin(h) * d, road.z[n] + Math.cos(h) * d); } o += `${n * 2}:${(f / 4).toFixed(2)} `; }
console.log(o);
