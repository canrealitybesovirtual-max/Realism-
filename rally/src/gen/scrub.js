// Desert plants on a fixed grid of cells, at most one per cell, known both to the generator (real plants near the eye,
// src/gen/chunk.js) and to the ground shader (upright cards past them, src/render/materials.js bushes): the two draw the
// same bush at the same place, so none appears, moves or vanishes on the way in. Integer hash: the same bits in JS and on
// the GPU. Soft plants, no colliders. Pure data (runs in the chunk worker).
export const SCRUB = { cell: 2.6, r: 0.85, far: [44, 90] };   // m: grid, radius of a plant of size 1, reach of the near models on Quest / PC (veg.js BANDS.shrub)
// species by the plant's own number w: creosote, bur-sage, dead shrub, prickly pear (cells of desert_shrubs_c.webp):
// upper end of w, height / radius, share of the radius
export const SCRUB_KIND = [[0.36, 1.30, 1], [0.66, 0.90, 0.78], [0.93, 1.05, 0.8], [1.01, 0.85, 0.6]];
const CLUMP = 7, CLUMP_SALT = 977;   // cells across a clump

const fr = x => x - Math.floor(x), ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const h1 = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };   // sward.js swH
const n1 = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (h1(i, j) * (1 - f) + h1(i + 1, j) * f) * (1 - g) + (h1(i, j + 1) * (1 - f) + h1(i + 1, j + 1) * f) * g; };
const ih = (i, j) => { let h = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0; };
// how well the ground feeds plants: country of ~70 m, bare flats between
export const scrubDensity = (x, z) => ss(0.30, 0.62, n1(x / 70 + 3, z / 70 + 3));
// the plant of cell (i, j): [x, z in the cell 0..1, size (0: none), its own number]. Within a clump (a loose group of cells
// with a frayed border) most cells grow one, between the clumps hardly any; most are small, one in ten is big (0.26..1.5).
export function scrubAt(i, j, dens, o) {
  const h = ih(i, j), w = (h >>> 24) / 255, sz = 0.26 + 1.25 * fr(w * 7.3) ** 2.4, room = 1 - 1.6 * Math.min(0.5, sz * SCRUB.r / SCRUB.cell);   // a big one stands nearer the middle: the shader looks for it in its own cell only
  const g = ih(Math.floor((i + ((h >>> 4) & 7) - 2.5) / CLUMP), Math.floor((j + ((h >>> 12) & 7) - 2.5) / CLUMP) + CLUMP_SALT);
  const e = dens * (0.05 + ss(0.46, 0.86, (g & 255) / 255)) - ((h >>> 16) & 255) / 255;
  o[0] = 0.5 + ((h & 255) / 255 - 0.5) * room; o[1] = 0.5 + (((h >>> 8) & 255) / 255 - 0.5) * room; o[2] = e < 0 ? 0 : ss(0, 0.06, e) * sz; o[3] = w; return o;
}
// how far this plant has dried out: 0 green .. 1 straw
export const scrubPale = w => Math.min(1, Math.max(0, fr(w * 13.7) * 1.6 - 0.45));
const f3 = x => x.toFixed(3), pick = f => SCRUB_KIND.map((k, i) => `${i < 3 ? `w < ${f3(k[0])} ? ` : ''}${f(k, i)}`).join(' : ');
// a dried plant's colour: straw of the same brightness and a little over
export const FADE_GLSL = 'vec3 scrubFade(vec3 c, float f) { return mix(c, dot(c, vec3(.3, .59, .11)) * vec3(1.75, 1.4, .95), f * .8); }';
export const SCRUB_GLSL = /* glsl */`
uint cellHash(ivec2 i) { uvec2 q = uvec2(i); uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u); h = (h ^ (h >> 15)) * 2246822519u; return h ^ (h >> 13); }
// one tussock per cell of the grid (ground shader only): x, z in the cell, size, hash
vec4 groundBush(vec2 i, float dens) {
  uint h = cellHash(ivec2(i)); vec4 r = vec4(h & 255u, (h >> 8) & 255u, (h >> 16) & 255u, h >> 24) / 255.; float e = dens - r.z;
  return vec4(.25 + .5 * r.xy, step(0., e) * smoothstep(0., .08, e) * (.42 + .95 * fract(r.w * 7.3)), r.w); }
// scrubAt, scrubDensity and scrubPale above
vec4 scrubBush(vec2 i, float dens) {
  uint h = cellHash(ivec2(i)); vec4 r = vec4(h & 255u, (h >> 8) & 255u, (h >> 16) & 255u, h >> 24) / 255.; if (r.z > dens * 1.05) return vec4(0.);
  uint g = cellHash(ivec2(floor((i + vec2((h >> 4) & 7u, (h >> 12) & 7u) - 2.5) / ${CLUMP}.)) + ivec2(0, ${CLUMP_SALT}));
  float sz = .26 + 1.25 * pow(fract(r.w * 7.3), 2.4), e = dens * (.05 + smoothstep(.46, .86, float(g & 255u) / 255.)) - r.z;
  return vec4(.5 + (r.xy - .5) * (1. - 1.6 * min(.5, sz * ${f3(SCRUB.r / SCRUB.cell)})), step(0., e) * smoothstep(0., .06, e) * sz, r.w); }
float scrubDensity(vec2 p) { return smoothstep(.30, .62, swN(p / 70. + 3.)); }
float scrubPale(float w) { return clamp(fract(w * 13.7) * 1.6 - .45, 0., 1.); }
float scrubKind(float w) { return ${pick((k, i) => `${i}.`)}; }
vec2 scrubSize(float w) { return ${pick(k => `vec2(${f3(k[2])}, ${f3(k[1])})`)}; }   // radius, height
${FADE_GLSL}
`;
