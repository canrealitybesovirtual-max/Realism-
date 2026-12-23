// Desert plants on a fixed grid of cells, at most one per cell, known both to the generator (the drawn plants,
// src/gen/chunk.js, src/render/veg.js) and to the ground shader (their cast shade and litter near the eye, the plants
// themselves past the drawn ones, src/render/materials.js): all draw the same plant at the same place, so none appears,
// moves or changes on the way in. Integer hash: the same bits in JS and on the GPU. Soft plants, no colliders. Pure data
// (runs in the chunk worker).
export const SCRUB = { cell: 2.6, far: [168, 240] };   // m: grid; reach of the drawn plants on Quest / PC (veg.js BANDS.bush)
// Species (atlas: tools/build_desert_shrubs.py) by the plant's own number w: upper end of its share, smallest and largest
// radius (m), height / radius. Everything else about a plant follows from w too.
export const SCRUB_KIND = [
  [0.30, 0.42, 1.22, 1.25],   // creosote: tall and open, many crooked stems from the ground
  [0.40, 0.30, 0.80, 1.05],   // dead shrub: bare grey twigs
  [0.56, 0.26, 0.72, 0.80],   // brittlebush: silvery cushion, dry flower stalks over it
  [0.80, 0.20, 0.60, 0.74],   // bur-sage: low, ragged, grey-green
  [0.86, 0.28, 0.75, 0.80],   // prickly pear
  [1.01, 0.18, 0.44, 1.15],   // dry bunch grass
];
const CLUMP = 7, CLUMP_SALT = 977;   // cells across a clump

const fr = x => x - Math.floor(x), ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const ih = (i, j) => { let h = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0; };
// smooth noise 0..1 on a lattice of that hash (a hash in floats now and then wraps to the other end of its range on one of
// the two sides only, and a whole patch of plants stands without its shade)
const n1 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), v = (a, b) => (ih(a, b) & 65535) / 65535; let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  return (v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g; };
// How well the ground feeds plants, 0 .. ~1.9: country of ~70 m and bare flats between; most along the banks of the small
// dry washes that wind through both, none in their beds
export function scrubDensity(x, z) {
  const f = Math.abs(n1(x / 34 + 7.7, z / 34 + 7.7) - 0.5);
  return (ss(0.30, 0.62, n1(x / 70 + 3, z / 70 + 3)) + 0.9 * ss(0.014, 0.034, f) * (1 - ss(0.05, 0.1, f))) * ss(0.01, 0.03, f);
}
// radius and height (m) of plant w; q 0..1: how big it is among its kind (most are small)
const sizeQ = w => fr(w * 37.3) ** 2;
const kindOf = w => SCRUB_KIND[Math.max(0, SCRUB_KIND.findIndex(k => w < k[0]))];
const radius = w => { const k = kindOf(w); return k[1] + (k[2] - k[1]) * sizeQ(w); };
// the plant of cell (i, j): [x, z in the cell 0..1, how much of it stands there (0: none), its own number w]. Within a clump
// (a loose group of cells with a frayed border) most cells grow one, between the clumps few.
export function scrubAt(i, j, dens, o) {
  const h = ih(i, j), w = ((h >>> 24) * 256 + ((h >>> 6) & 255)) / 65535, room = 1 - 1.6 * Math.min(0.5, radius(w) / SCRUB.cell);   // a big one stands nearer the middle: the shader looks for it in its own cell only
  const g = ih(Math.floor((i + ((h >>> 4) & 7) - 2.5) / CLUMP), Math.floor((j + ((h >>> 12) & 7) - 2.5) / CLUMP) + CLUMP_SALT);
  const e = dens * (0.08 + 0.92 * ss(0.44, 0.84, (g & 255) / 255)) - ((h >>> 16) & 255) / 255;
  o[0] = 0.5 + ((h & 255) / 255 - 0.5) * room; o[1] = 0.5 + (((h >>> 8) & 255) / 255 - 0.5) * room; o[2] = e < 0 ? 0 : ss(-0.03, 0.05, e); o[3] = w; return o;
}
// the look of the generator's own bushes (chunk.js K.scrub, these bend under the car): + 2 = of middling size, their scale
// is their own; creosote, dead or brittlebush by the turn they stand at
export const scrubOwn = rot => 2 + 0.56 * fr(rot * 77.7);

const f3 = x => x.toFixed(3), pick = f => SCRUB_KIND.map((k, i) => `${i < SCRUB_KIND.length - 1 ? `w < ${f3(k[0])} ? ` : ''}${f(k, i)}`).join(' : ');
// what a plant looks like, for the drawn plants (veg.js) and the ground shader
export const SCRUB_LOOK = /* glsl */`
vec4 scrubKind(float w) { return ${pick((k, i) => `vec4(${i}., ${f3(k[1])}, ${f3(k[2] - k[1])}, ${f3(k[3])})`)}; }   // species, smallest radius, + to the largest, height / radius
float scrubQ(float w) { float q = fract(w * 37.3); return q * q; }
vec2 scrubSize(vec4 k, float w, float q) { float r = k.y + k.z * q; return vec2(r, r * k.w * (.8 + .42 * fract(w * 91.7))); }   // radius, height
// the atlas picture of a whole distant plant (lower row, 8 columns; u, v 0..1 from its foot), some turned the other way
vec2 scrubFar(float k, float w, vec2 uv) { float c = k < .5 ? floor(fract(w * 53.1) * 3.) : k + 2.; return vec2((c + .5 + (fract(w * 71.3) < .5 ? .92 : -.92) * (uv.x - .5)) * .125, 1. - max(uv.y * .95, .004) / 3.); }
// its colour: each a little lighter or darker, some dried out toward straw (creosote stays green, the dead ones are grey already)
vec3 scrubTone(vec3 c, float k, float w) { float f = clamp(fract(w * 13.7) * 1.7 - .8, 0., 1.) * (k < 1.5 ? .28 : .75); return mix(c, dot(c, vec3(.3, .59, .11)) * vec3(1.62, 1.36, .92), f) * (abs(k - 1.) < .5 ? .76 : 1.) * (.84 + .32 * fract(w * 9.7)); }
`;
export const SCRUB_GLSL = /* glsl */`
uint cellHash(ivec2 i) { uvec2 q = uvec2(i); uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u); h = (h ^ (h >> 15)) * 2246822519u; return h ^ (h >> 13); }
// one tussock per cell of the grid (ground shader only): x, z in the cell, size, hash
vec4 groundBush(vec2 i, float dens) {
  uint h = cellHash(ivec2(i)); vec4 r = vec4(h & 255u, (h >> 8) & 255u, (h >> 16) & 255u, h >> 24) / 255.; float e = dens - r.z;
  return vec4(.25 + .5 * r.xy, step(0., e) * smoothstep(0., .08, e) * (.42 + .95 * fract(r.w * 7.3)), r.w); }
` + SCRUB_LOOK + /* glsl */`
// scrubAt above: x, z in the cell, how much of it stands there, w; k: its species, S: its radius and height
vec4 scrubBush(vec2 i, float dens, out vec4 k, out vec2 S) {
  uint h = cellHash(ivec2(i)); vec3 r = vec3(h & 255u, (h >> 8) & 255u, (h >> 16) & 255u) / 255.; k = vec4(0.); S = vec2(1.); if (r.z > dens) return vec4(0.);
  uint g = cellHash(ivec2(floor((i + vec2((h >> 4) & 7u, (h >> 12) & 7u) - 2.5) / ${CLUMP}.)) + ivec2(0, ${CLUMP_SALT}));
  float w = float((h >> 24) * 256u + ((h >> 6) & 255u)) / 65535., e = dens * (.08 + .92 * smoothstep(.44, .84, float(g & 255u) / 255.)) - r.z; if (e < 0.) return vec4(0.);
  k = scrubKind(w); S = scrubSize(k, w, scrubQ(w));
  return vec4(.5 + (r.xy - .5) * (1. - 1.6 * min(.5, S.x / ${f3(SCRUB.cell)})), smoothstep(-.03, .05, e), w); }
float scrubN(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); ivec2 k = ivec2(i);
  vec4 v = vec4(uvec4(cellHash(k), cellHash(k + ivec2(1, 0)), cellHash(k + ivec2(0, 1)), cellHash(k + 1)) & 65535u) / 65535.; return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y); }
// scrubDensity above, z; x: 0 in the middle of a wash, y: its banks
vec3 scrubGround(vec2 p) { float f = abs(scrubN(p / 34. + 7.7) - .5), b = smoothstep(.014, .034, f) * (1. - smoothstep(.05, .1, f)), o = smoothstep(.01, .03, f);
  return vec3(f, b, (smoothstep(.30, .62, scrubN(p / 70. + 3.)) + .9 * b) * o); }
`;
