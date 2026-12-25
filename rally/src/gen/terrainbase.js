// Natural ground before the road is cut in. Pure function of (world, x, z).
import { fbm, ridged, warped, noise2 } from './noise.js';
import { BIOMES } from './world.js';
let goal = NaN, gx = 0, gz = 0;   // the stage's direction
export function baseHeight(w, x, z) {
  if (w.goal !== goal) { goal = w.goal; gx = Math.cos(goal); gz = Math.sin(goal); }
  const B = BIOMES[w.biome], s = w.seed, R = B.relief * w.mods.relief;
  const cont = fbm(s + 11, x / 2200, z / 2200, 3) * R * 1.3;
  const hills = warped(s + 23, x / 650, z / 650, 5, 0.7) * R * 0.55;
  const rid = (ridged(s + 37, x / 950, z / 950, 5) - 0.45) * R * B.ridge * 1.7;
  // gullies: inverted ridges cut small valleys (water erosion look)
  const gul = -Math.max(0, ridged(s + 41, x / 260, z / 260, 3) - 0.62) * R * 0.25;
  const det = fbm(s + 53, x / 70, z / 70, 3) * 1.6 + noise2(s + 59, x / 9, z / 9) * 0.25;
  // trend: the whole land tilts along the stage direction (uphill > 0)
  const tilt = w.mods.trend * (w.biome === 'interstate' ? 0.02 : 0.06) * (x * gx + z * gz);
  return cont + hills + rid + gul + det * Math.min(1, 0.3 + w.mods.relief) + tilt;
}
