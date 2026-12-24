// Seeded 2D gradient noise + fractal sums. Pure functions of (seed, x, z).

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
// the 1024 directions a lattice point can have: looked up, their cosines and sines were 40 % of the time a chunk takes
const GX = new Float64Array(1024), GZ = new Float64Array(1024);
for (let i = 0; i < 1024; i++) { const a = i / 1024 * Math.PI * 2; GX[i] = Math.cos(a); GZ[i] = Math.sin(a); }
// The four gradients at the corners of a lattice cell, kept for the cells met last (a table by seed and cell; a cell that
// falls on a taken place replaces it). Neighbouring samples ask for the same cells again and again (a chunk lies in one cell
// of the wide octaves), and hashing the corners was half of the time a chunk takes.
const CELLS = 2048, KEY = new Int32Array(CELLS * 3), GRAD = new Float64Array(CELLS * 8);
KEY[0] = -1;   // an empty place reads as cell 0, 0 of seed 0, which belongs to place 0
// hash(seed, x, z) of rng.js for the corners (x 0..1, z 0..1): the rounds they share are done once
function cell(o, s, ix, iz) {
  KEY[o * 3] = s; KEY[o * 3 + 1] = ix; KEY[o * 3 + 2] = iz; o *= 8;
  let h0 = 0x9e3779b9 ^ s; h0 = Math.imul(h0 ^ (h0 >>> 16), 0x85ebca6b);
  for (let b = 0; b < 2; b++) {
    let h1 = h0 ^ (ix + b); h1 = Math.imul(h1 ^ (h1 >>> 13), 0xc2b2ae35);
    for (let c = 0; c < 2; c++) {
      let h = h1 ^ (iz + c); h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h = (h ^ (h >>> 16)) & 1023;
      const k = o + b * 2 + c * 4; GRAD[k] = GX[h]; GRAD[k + 1] = GZ[h];
    }
  }
}
// Perlin-style gradient noise, range about [-0.7, 0.7].
export function noise2(seed, x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, s = seed | 0, i = ix | 0, j = iz | 0;
  let o = (Math.imul(s, 0x2545f491) + Math.imul(i, 0x9e3779b1) + Math.imul(j, 0x85ebca77)) >>> 21;
  if (KEY[o * 3] !== s || KEY[o * 3 + 1] !== i || KEY[o * 3 + 2] !== j) cell(o, s, i, j);
  o *= 8; const u = fade(fx), v = fade(fz);
  const a = GRAD[o] * fx + GRAD[o + 1] * fz, b = GRAD[o + 2] * (fx - 1) + GRAD[o + 3] * fz;
  const c = GRAD[o + 4] * fx + GRAD[o + 5] * (fz - 1), d = GRAD[o + 6] * (fx - 1) + GRAD[o + 7] * (fz - 1);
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
