import { makeWorld } from '../src/gen/world.js';
import { buildRoad } from '../src/gen/road.js';
import { treeField } from '../src/gen/chunk.js';
import sharp from 'sharp';
const w = makeWorld({ seed: 1977 }), road = buildRoad(w);
const S = 6, N = 6 * 128 / 1, img = Buffer.alloc(N * N * 3, 235);   // 6x6 chunks, 1 px / m
const cx0 = Math.floor(road.x[200] / 128) - 3, cz0 = Math.floor(road.z[200] / 128) - 3;
for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) {
  const ox = (cx0 + a) * 128, oz = (cz0 + b) * 128, TF = treeField(w, road, ox, oz);
  for (const t of TF.list) { if (t.x < ox || t.x >= ox + 128 || t.z < oz || t.z >= oz + 128) continue;
    const px = Math.floor(t.x - cx0 * 128), pz = Math.floor(t.z - cz0 * 128), R = Math.max(1, Math.round(t.sc * 2.2));
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) { if (dx * dx + dz * dz > R * R) continue; const X = px + dx, Z = pz + dz; if (X < 0 || Z < 0 || X >= N || Z >= N) continue;
      const o = (Z * N + X) * 3; const c = t.snag ? [150, 90, 60] : t.sc < 0.8 ? [80, 160, 80] : [20, 70, 30]; img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; } } }
for (let n = 0; n < road.N; n++) { const X = Math.floor(road.x[n] - cx0 * 128), Z = Math.floor(road.z[n] - cz0 * 128); if (X >= 0 && Z >= 0 && X < N && Z < N) { const o = (Z * N + X) * 3; img[o] = 200; img[o + 1] = 50; img[o + 2] = 50; } }
await sharp(img, { raw: { width: N, height: N, channels: 3 } }).png().toFile(process.argv[2]);
