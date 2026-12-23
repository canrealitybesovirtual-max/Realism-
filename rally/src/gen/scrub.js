// Desert plants on a fixed grid of cells, at most one per cell, known both to the generator (real plants near the eye,
// src/gen/chunk.js) and to the ground shader (upright stand-ins past them, src/render/materials.js clutter): the two
// draw the same bush at the same place, so none appears, moves or vanishes on the way in. Integer hash: the same bits in
// JS and on the GPU. Soft plants, no colliders. Pure data (runs in the chunk worker).
export const SCRUB = { cell: 3.4, r: 0.85 };   // m: grid, radius of an average plant
// species by the plant's own number w: creosote, bur-sage, dead shrub, prickly pear (cells of desert_shrubs_c.webp):
// upper end of w, height / radius, share of the radius, mean colour (linear)
export const SCRUB_KIND = [[0.50, 1.30, 1, [0.098, 0.104, 0.038]], [0.84, 0.72, 0.85, [0.205, 0.204, 0.138]], [0.94, 0.95, 0.8, [0.200, 0.165, 0.125]], [1.01, 0.85, 0.6, [0.120, 0.155, 0.070]]];

const fr = x => x - Math.floor(x), ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const h1 = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };   // sward.js swH
const n1 = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (h1(i, j) * (1 - f) + h1(i + 1, j) * f) * (1 - g) + (h1(i, j + 1) * (1 - f) + h1(i + 1, j + 1) * f) * g; };
// share of the cells that grow a plant: colonies of 20-70 m, bare ground between
export const scrubDensity = (x, z) => ss(0.30, 0.68, n1(x / 70 + 3, z / 70 + 3) * 0.7 + n1(x / 19 + 40, z / 19 + 40) * 0.3) * 0.7;
// the plant of cell (i, j): [x, z in the cell 0..1, size (0: none), its own number]
export function scrubAt(i, j, dens, o) {
  let h = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801); h = Math.imul(h ^ (h >>> 15), 2246822519); h = (h ^ (h >>> 13)) >>> 0;
  const w = (h >>> 24) / 255, e = dens - ((h >>> 16) & 255) / 255;
  o[0] = 0.25 + 0.5 * (h & 255) / 255; o[1] = 0.25 + 0.5 * ((h >>> 8) & 255) / 255; o[2] = e < 0 ? 0 : ss(0, 0.08, e) * (0.55 + 0.75 * fr(w * 7.3)); o[3] = w; return o;
}
const f3 = x => x.toFixed(3);
export const SCRUB_GLSL = /* glsl */`
vec4 groundBush(vec2 i, float dens) {
  uvec2 q = uvec2(ivec2(i)); uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u); h = (h ^ (h >> 15)) * 2246822519u; h ^= h >> 13;
  vec4 r = vec4(h & 255u, (h >> 8) & 255u, (h >> 16) & 255u, h >> 24) / 255.; float e = dens - r.z;
  return vec4(.25 + .5 * r.xy, step(0., e) * smoothstep(0., .08, e) * (.55 + .75 * fract(r.w * 7.3)), r.w); }
float scrubDensity(vec2 p) { return smoothstep(.30, .68, swN(p / 70. + 3.) * .7 + swN(p / 19. + 40.) * .3) * .7; }
// mean colour, height / radius
vec4 scrubLook(float w) { return ${SCRUB_KIND.map(([t, h, r, c], i) => `${i < 3 ? `w < ${f3(t)} ? ` : ''}vec4(${c.map(f3)}, ${f3(h / r)})`).join(' : ')}; }
vec2 scrubSize(float w) { return ${SCRUB_KIND.map(([t, h, r], i) => `${i < 3 ? `w < ${f3(t)} ? ` : ''}vec2(${f3(r)}, ${f3(h)})`).join(' : ')}; }
`;
