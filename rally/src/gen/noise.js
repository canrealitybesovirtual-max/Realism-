// Seeded 2D gradient noise + fractal sums. Pure functions of (seed, x, z).
import { hash } from './rng.js';

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
// the 1024 directions a lattice point can have: looked up, their cosines and sines were 40 % of the time a chunk takes
const GX = new Float64Array(1024), GZ = new Float64Array(1024);
for (let i = 0; i < 1024; i++) { const a = i / 1024 * Math.PI * 2; GX[i] = Math.cos(a); GZ[i] = Math.sin(a); }
function grad(seed, ix, iz, x, z) { const h = hash(seed, ix, iz) & 1023; return GX[h] * x + GZ[h] * z; }
// Perlin-style gradient noise, range about [-0.7, 0.7].
export function noise2(seed, x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const u = fade(fx), v = fade(fz);
  const a = grad(seed, ix, iz, fx, fz), b = grad(seed, ix + 1, iz, fx - 1, fz);
  const c = grad(seed, ix, iz + 1, fx, fz - 1), d = grad(seed, ix + 1, iz + 1, fx - 1, fz - 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// Fractal Brownian motion, normalised to about [-1, 1].
export function fbm(seed, x, z, oct = 5, lac = 2.03, gain = 0.5) {
  let s = 0, amp = 1, norm = 0;
  for (let i = 0; i < oct; i++) { s += amp * noise2(seed + i * 1013, x, z); norm += amp; amp *= gain; x = x * lac + 17.3; z = z * lac - 9.1; }
  return s / norm * 1.4;
}
// Ridged multifractal: sharp crests (mountain ridges / erosion gullies when inverted).
export function ridged(seed, x, z, oct = 5) {
  let s = 0, amp = 0.5, w = 1, norm = 0;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise2(seed + i * 7919, x, z) * 1.4); n *= n * w; w = Math.min(1, n * 2);
    s += n * amp; norm += amp; amp *= 0.5; x = x * 2.1 + 3.7; z = z * 2.1 - 5.3;
  }
  return s / norm;
}
// Domain-warped fbm (breaks up obvious noise shapes).
export function warped(seed, x, z, oct = 5, warp = 0.6) {
  const wx = fbm(seed + 31, x * 0.7, z * 0.7, 3), wz = fbm(seed + 57, x * 0.7 + 5.2, z * 0.7 - 1.3, 3);
  return fbm(seed, x + warp * wx, z + warp * wz, oct);
}
