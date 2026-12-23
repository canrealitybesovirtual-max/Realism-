// One tone for the living ground: what the grass (or the desert floor) of a place looks like, from the world position
// alone. The terrain shader (materials.js), the cover plants (veg.js) and the horizon mesh (world/chunks.js) all take
// their colour from here, so plants, ground and far hills cannot differ and no edge shows where one hands over to the
// next. Colours are linear albedo measured against photographs of road verges: lush, common and dry grass.
import * as THREE from 'three';

const SW = {   // a lush (hollows, shade), b common, c dry (crests, slopes); d dryness bias; soil: bare ground between; plant: tone of
  // what grows there and its share, where it differs from the floor's (dry bunch grass on red sand)
  forest: { a: [0.056, 0.098, 0.020], b: [0.106, 0.138, 0.032], c: [0.225, 0.196, 0.080], d: -0.10, soil: [0.115, 0.085, 0.055] },
  tarmac: { a: [0.056, 0.098, 0.020], b: [0.106, 0.138, 0.032], c: [0.225, 0.196, 0.080], d: -0.08, soil: [0.115, 0.085, 0.055] },
  mountain: { a: [0.064, 0.100, 0.024], b: [0.124, 0.142, 0.040], c: [0.245, 0.208, 0.094], d: 0.02, soil: [0.150, 0.120, 0.082] },
  mud: { a: [0.052, 0.098, 0.018], b: [0.092, 0.130, 0.028], c: [0.190, 0.172, 0.068], d: -0.16, soil: [0.090, 0.066, 0.042] },
  snow: { a: [0.150, 0.125, 0.075], b: [0.210, 0.170, 0.100], c: [0.290, 0.236, 0.145], d: 0.1, soil: [0.115, 0.085, 0.055] },
  desert: { a: [0.215, 0.112, 0.062], b: [0.290, 0.170, 0.095], c: [0.365, 0.245, 0.150], d: 0, soil: [0.170, 0.090, 0.052], plant: [0.33, 0.262, 0.145, 0.85] },
};
const V = () => ({ value: new THREE.Vector3() });
export const SWU = { uSwA: V(), uSwB: V(), uSwC: V(), uSwSoil: V(), uSwD: { value: 0 }, uSwP: { value: new THREE.Vector4() } };
export function setSward(biome) {
  const s = SW[biome] || SW.forest;
  SWU.uSwA.value.fromArray(s.a); SWU.uSwB.value.fromArray(s.b); SWU.uSwC.value.fromArray(s.c); SWU.uSwSoil.value.fromArray(s.soil); SWU.uSwD.value = s.d; SWU.uSwP.value.fromArray(s.plant || [0, 0, 0, 0]);
}
export const SWARD_GLSL = /* glsl */`
uniform vec3 uSwA, uSwB, uSwC, uSwSoil; uniform float uSwD; uniform vec4 uSwP;
float swH(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float swN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(swH(i), swH(i + vec2(1., 0.)), f.x), mix(swH(i + vec2(0., 1.)), swH(i + 1.), f.x), f.y); }
// light and dark of tufts, seed heads and stems, always at the size of a few pixels: world-fixed noise whose octave follows
// the pixel's footprint (px m), so open ground keeps the grain of grass at any distance instead of going smooth
float swGrain(vec2 p, float px) { float l = log2(max(px, .008)) + 1.7, i = floor(l), s = exp2(-i);
  return mix(swN(p * s + i * 7.3), swN(p * s * .5 + (i + 1.) * 7.3), l - i); }
// p: world xz; ny: up part of the ground normal (slopes dry out). Patches of 170, 37 and 8 m.
vec3 swardTone(vec2 p, float ny) {
  float a = swN(p / 170.), b = swN(p / 37. + 11.), c = swN(p / 8.3 + 5.);
  float k = clamp(.42 + uSwD + (a - .5) * .8 + (b - .5) * .75 + (c - .5) * .4 + (1. - ny) * .8, 0., 1.);
  vec3 g = mix(mix(uSwA, uSwB, smoothstep(.05, .5, k)), uSwC, smoothstep(.5, 1., k));
  return g * (.84 + .32 * swN(p / 19. + 3.));
}
vec3 plantTone(vec3 ground) { return mix(ground, uSwP.rgb, uSwP.a); }
// one plant per grid cell: xy where in the cell, z its size (0: none; plants at the edge of a colony are small, so no
// plant is ever cut), w its own number. dens 0..1: share of the cells that grow one. JS twin: scrubAt below
vec3 swH3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec4 groundBush(vec2 i, float dens) { vec3 h = swH3(i); float e = dens - h.z; return vec4(.25 + .5 * h.xy, step(0., e) * smoothstep(0., .08, e) * (.55 + .75 * fract(h.z * 37.7)), fract(h.z * 91.3)); }
float scrubDensity(vec2 p) { return smoothstep(.34, .72, swN(p / 70. + 3.) * .7 + swN(p / 19. + 40.) * .3) * .62; }
`;
