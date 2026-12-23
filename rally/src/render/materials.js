// Materials. All are MeshStandardMaterial extended through onBeforeCompile, so they keep
// three's PBR lighting, shadows, fog and IBL; one program per material kind.
//  terrain: 4 scanned layers by splat weight (vertex attribute), rock layer biplanar,
//           two-scale anti-tiling + macro tint, baked occlusion, road-shoulder gravel,
//           wetness (darker, glossier) and snow cover on up-facing ground.
//  road:    scanned gravel / asphalt / mud / snow with wheel ruts, loose-stone berms at the
//           edges, puddles in the ruts when wet, rain ripples.
//  foliage: scanned needle sprays, alpha test (+ alpha to coverage with MSAA), wind sway.
import * as THREE from 'three';
import { set, tex, ASSET } from './assets.js';
import { BIOMES } from '../gen/world.js';
import { LOOK } from './look.js';
import { SWU, SWARD_GLSL, setSward } from './sward.js';
import { racingLine, puddleAt } from '../car/grip.js';

export const U = { uTime: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0.3) },
  uLine: { value: null }, uLineN: { value: new THREE.Vector3(0, 2, 0) },   // racing line (setRoadLine): texture, (samples, DS, row width)
  uPudFill: { value: 0 },   // how full grip.js's puddles are now (src/fx/weather.js, from the soak)
  uCorr: { value: new THREE.Vector4(0.01, 0.012, 0.008, 0) },
  // light on the ground (sky + a share of the sun, / pi: multiply by an albedo for radiance) and the verge's radiance
  // (sky.js): what the car's paint and glass mirror below the horizon (src/car/carModel.js carEnv)
  uGroundE: { value: 0.3 }, uVergeL: { value: new THREE.Vector3(0.03, 0.035, 0.02) },
  // the player's car for the road's reflections (src/car/carModel.js sync): world -> car model frame (ground at y 0), on
  uCarW: { value: new THREE.Matrix4() }, uCarOn: { value: 0 } };   // road corridor for reflections: tree-wall radiance, wall height (m) (sky.js)   // how full grip.js's puddles are now (src/fx/weather.js, from the soak)
// Racing line along the stage (render only, from the road's curvature; nothing generated changes): per road
// sample R = the line's lateral offset (m, toward the inside of the corner: drivers cut, so the wheel lanes,
// the windrow between them and the polished tracks move in), G = corner-cut strength (signed by side: inside
// wheels run over the inner edge, dragging dirt onto tarmac and widening the worn edge on gravel).
// LINE.off / LINE.cut are the same numbers for the CPU (src/fx/fx.js RoadBits).
export const LINE = { off: null, cut: null, DS: 2 };
// B, A: the standing water of src/car/grip.js puddleAt (B = the base depth factor per side, 0 = no puddle, packed
// right * 256 + left in 1/255 steps; A = grip.js's own racing line, which puddleAt measures the edge from), so the
// puddles you see are the puddles the tyres feel; the soak (uPudFill) fills them over the stage.
export function setRoadLine(road, DS, cond = null) {
  const N = road.N, k = road.curv, ks = new Float32Array(N), off = new Float32Array(N), cut = new Float32Array(N), H = Math.max(1, Math.round(14 / DS));
  let acc = 0; for (let i = -H; i <= H; i++) acc += k[Math.min(N - 1, Math.max(0, i))];
  for (let n = 0; n < N; n++) { ks[n] = acc / (2 * H + 1); acc += k[Math.min(N - 1, n + H + 1)] - k[Math.max(0, n - H)]; }
  for (let n = 0; n < N; n++) {
    const a = Math.abs(ks[n]), sg = Math.sign(ks[n]), hw = road.width[n] * 0.5;
    off[n] = sg * Math.min(1, Math.max(0, a * 70 - 0.12)) * Math.max(0, hw - 1.45);   // R ~60 m and tighter: the line runs at the inside
    cut[n] = sg * Math.min(1, Math.max(0, a * 55 - 0.35));
  }
  const W = 1024, R = Math.ceil(N / W), d = new Float32Array(W * R * 4);
  const gl = cond?.puddles ? racingLine(road) : null, full = { water: 0.9, snow: 0 };
  for (let n = 0; n < N; n++) {
    d[n * 4] = off[n]; d[n * 4 + 1] = cut[n];
    if (!gl) continue;
    const a = Math.max(1, n - 3), b = Math.min(N - 2, n + 3), dip = (road.y[a] + road.y[b]) * 0.5 - road.y[n];   // = vehicle.js surfaceAt
    const f = side => Math.round(Math.min(1, puddleAt(cond, full, n, side, 1, dip)) * 255);   // full soak, at the edge: the base factor
    d[n * 4 + 2] = f(0) * 256 + f(1); d[n * 4 + 3] = gl[n];
  }
  const t = new THREE.DataTexture(d, W, R, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true;
  U.uLine.value = t; U.uLineN.value.set(N, DS, W); Object.assign(LINE, { off, cut, DS });
}

const NOISE = /* glsl */`
float hsh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }
float fbm2(vec2 p){ return vnoise(p)*.5 + vnoise(p*2.03+7.1)*.3 + vnoise(p*4.1-3.3)*.2; }
// anti-tiling: two scales blended by distance, slight rotation on the large one
vec4 tsample(sampler2D t, vec2 uv, float far){ vec4 a = texture2D(t, uv); vec4 b = texture2D(t, mat2(.8,-.6,.6,.8) * uv * .23 + .37); return mix(a, mix(a, b, .5), far); }
vec3 nsample(sampler2D t, vec2 uv, float far){ return mix(texture2D(t, uv).xyz, texture2D(t, mat2(.8,-.6,.6,.8)*uv*.23+.37).xyz, far*.5) * 2. - 1.; }
`;
const GLINT = /* glsl */`
// snow / ice sparkle: a few ice crystals per cell (~1.6 cm) are tilted facets; one that reflects the sun
// into the eye flashes. Fades out where a cell gets under ~1 px (no shimmer at distance).
float glint(vec2 p, vec3 N, vec3 V, vec3 L, float dens) {
  vec2 c = p * 62.; vec2 ci = floor(c); float h = hsh(ci), h2 = hsh(ci + 17.3), h3 = hsh(ci + 41.9);
  vec3 n = normalize(N + (vec3(h2, h3, hsh(ci + 5.1)) - .5) * .9);
  float on = step(1. - dens, h) * pow(max(dot(n, normalize(L + V)), 0.), 900.);
  float px = length(fwidth(c)); return on * (1. - smoothstep(.35, 1.2, px)) * 40.;
}
`;
function inject(sh, { vert = '', vMain = '', frag = '', fPars = '' }) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vert).replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + vMain);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + fPars);
  for (const [k, v] of Object.entries(frag)) sh.fragmentShader = sh.fragmentShader.replace(`#include <${k}>`, v);
}

// ---- terrain ---------------------------------------------------------------------------
// Eight scanned ground sets per biome (slots, see src/gen/chunk.js groundAttr) live in two
// texture arrays: albedo (sRGB) and normal.xy + height. Per pixel only the K heaviest layers are
// sampled (Quest 2, PC 3), each with noise-indexed offset / rotation anti-tiling (two taps, the
// scanned height decides the blend), so no repeat shows at any distance. Layers blend by height (stones stick up through grass), cut banks use a
// side projection, a detail normal adds grain close up, and macro noise varies tone and moisture
// over tens / hundreds of metres. Ditches darken and hold standing water when wet.
// Colour: the scans give structure, the tone comes from the place. Grass takes swardTone (sward.js, shared with the
// cover plants and the horizon mesh), the desert floor its own ochre / red field with washes, gravel lag and cracked
// pans, snow a bright clean cover with wind drifts. With distance the tone becomes the weighted mean of ALL layers and
// the sampled ones only add relief, so far borders between layers are gradients, never flat patches with an edge.
const GSET = {
  forest: ['forrest_ground_03', 'forest_leaves_02', 'turf', 'stony_dirt_path', 'mud_forest', 'brown_mud_rocks_01', 'mossy_rock', 'snow_02'],
  tarmac: ['forrest_ground_03', 'forest_leaves_02', 'turf', 'stony_dirt_path', 'mud_forest', 'brown_mud_rocks_01', 'mossy_rock', 'snow_02'],
  snow: ['forrest_ground_03', 'forest_leaves_02', 'snow_03', 'stony_dirt_path', 'mud_forest', 'snow_03', 'rock_boulder_dry', 'snow_02'],
  mountain: ['sparse_grass', 'forest_leaves_02', 'turf', 'forest_ground_04', 'mud_forest', 'brown_mud_rocks_01', 'rock_boulder_dry', 'snow_02'],
  mud: ['brown_mud_02', 'leafy_grass', 'turf', 'stony_dirt_path', 'mud_forest', 'brown_mud_rocks_01', 'mossy_rock', 'snow_02'],
  desert: ['red_sand', 'sandy_gravel_02', 'dry_ground_rocks', 'dry_ground_rocks', 'red_sand', 'rocky_gravel', 'rock_face', 'snow_02'],
};
// tile size (m) per set (tools/build_textures.py --ground writes assets/tex/ground.json; these are the same numbers)
const GTILE = { forrest_ground_03: 2, forest_leaves_02: 3, sparse_grass: 2, stony_dirt_path: 2.17, forest_ground_04: 3.15, mud_forest: 2.35, brown_mud_rocks_01: 1.3, lichen_rock: 2, rock_boulder_dry: 1.8, snow_02: 2, snow_03: 2, turf: 2, leafy_grass: 2, brown_mud_02: 1.3, mossy_rock: 3, red_sand: 3, sandy_gravel_02: 2.53, dry_ground_rocks: 4, rock_face: 2.38, rocky_gravel: 1.81 };
// base roughness per slot: litter, moss, grass, soil, ditch mud, stones, rock, snow
const GROUGH = [0.93, 0.86, 0.9, 0.9, 0.74, 0.84, 0.78, 0.55];
// specular strength per slot: litter / moss / grass are not a smooth dielectric interface, their fibres
// and gaps shadow most of the forward sheen (dry); bare soil, stones and rock keep more of it
const GSPEC = [0.3, 0.35, 0.3, 0.5, 0.5, 0.6, 0.8, 0.9];
// how much of each slot is living grass (takes the sward tone)
const GGRASS = { forest: [0, 0, 1, 0, 0, 0, 0, 0], tarmac: [0, 0, 1, 0, 0, 0, 0, 0], mountain: [0.8, 0, 1, 0.15, 0, 0, 0, 0], mud: [0.15, 0.85, 1, 0, 0, 0, 0, 0], snow: [0, 0, 0, 0, 0, 0, 0, 0], desert: [0, 0, 0, 0, 0, 0, 0, 0] };
const GBASE = new URL('../../assets/tex/', import.meta.url).href;
async function texArray(names, srgb) {
  const imgs = await Promise.all(names.map(n => fetch(`${GBASE}${ASSET.q}/${n}.webp`).then(r => r.blob()).then(b => createImageBitmap(b))));
  const S = imgs[0].width, cv = new OffscreenCanvas(S, S), cx = cv.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(S * S * 4 * imgs.length);
  const means = [], lin = x => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  imgs.forEach((im, i) => {
    cx.clearRect(0, 0, S, S); cx.drawImage(im, 0, 0, S, S); const px = cx.getImageData(0, 0, S, S).data; data.set(px, i * S * S * 4); im.close?.();
    const m = new THREE.Vector3(); let c = 0;   // mean (linear) colour: the anti-tiling blend preserves variance around it
    for (let k = 0; k < px.length; k += 4 * 61) { m.x += srgb ? lin(px[k] / 255) : px[k] / 255; m.y += srgb ? lin(px[k + 1] / 255) : px[k + 1] / 255; m.z += srgb ? lin(px[k + 2] / 255) : px[k + 2] / 255; c++; }
    means.push(m.multiplyScalar(1 / c));
  });
  const t = new THREE.DataArrayTexture(data, S, S, imgs.length); t.userData.means = means;
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = ASSET.maxAniso; t.needsUpdate = true; return t;
}
const blankArray = v => { const t = new THREE.DataArrayTexture(new Uint8Array(8 * 4).fill(v), 1, 1, 8); t.needsUpdate = true; return t; };
export let groundReady = Promise.resolve();
const HEX = /* glsl */`
// one layer: albedo, tangent normal xy (in uv space), height.
// Anti-tiling by noise-indexed offsets (Quilez, "texture repetition" #3): a smooth noise picks
// one of many random offset + rotation pairs; between two neighbouring picks the two samples blend
// with a variance-preserving blend, so patches are irregular, never a grid, and keep their contrast.
mat2 rotK(float i) { float a = fract(sin(i * 12.9898) * 43758.5453) * 6.2831853; float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec2 offK(float i) { return fract(sin(vec2(i * 3.13, i * 7.71 + 1.3)) * 43758.5453) * 7.3; }
void antiTile(float id, vec2 uv, vec2 dx, vec2 dy, out vec3 col, out vec2 nxy, out float h) {
  float l = vnoise(uv * .55 + id * 17.3) * 9., ia = floor(l), f = fract(l);
  mat2 Ra = rotK(ia + id * 31.), Rb = rotK(ia + 1. + id * 31.);
  vec2 ua = Ra * uv + offK(ia + id * 31.), ub = Rb * uv + offK(ia + 1. + id * 31.);
  vec4 A0 = textureGrad(tGC, vec3(ua, id), Ra * dx, Ra * dy), N0 = textureGrad(tGN, vec3(ua, id), Ra * dx, Ra * dy);
  vec4 A1 = textureGrad(tGC, vec3(ub, id), Rb * dx, Rb * dy), N1 = textureGrad(tGN, vec3(ub, id), Rb * dx, Rb * dy);
  // variance-preserving blend (Heitz & Neyret 2018): the transition keeps the texture's contrast
  // instead of washing out into a visibly smoother band
  float t = smoothstep(.15, .85, f), w0 = 1. - t, w1 = t, k = inversesqrt(w0 * w0 + w1 * w1);
  vec3 mu = uGM[int(id)];
  col = max(mu + ((A0.rgb - mu) * w0 + (A1.rgb - mu) * w1) * k, 0.);
  nxy = ((N0.xy * 2. - 1.) * Ra * w0 + (N1.xy * 2. - 1.) * Rb * w1) * k; h = clamp(.5 + ((N0.b - .5) * w0 + (N1.b - .5) * w1) * k, 0., 1.);
}
`;

export function terrainMaterial(biome) {
  const B = BIOMES[biome], ids = GSET[biome] || GSET.forest, rs = set(biome === 'desert' ? 'red_sand' : 'scan_gravel');
  const lo = ASSET.q === 'lo', desert = biome === 'desert'; setSward(biome);
  const UG = { tGC: { value: blankArray(110) }, tGN: { value: blankArray(128) }, uGS: { value: ids.map(id => 1 / (GTILE[id] || 2)) }, uGR: { value: GROUGH }, uGP: { value: GSPEC }, uGG: { value: GGRASS[biome] || GGRASS.forest }, uGM: { value: ids.map(() => new THREE.Vector3(0.1, 0.1, 0.1)) }, uSnowB: { value: B.snow }, uRoadT: { value: rs.diff }, uSunW: { value: LOOK.sunDir } };
  groundReady = Promise.all([texArray(ids.map(i => `g_${i}_c`), true), texArray(ids.map(i => `g_${i}_n`), false)])
    .then(([c, n]) => { UG.tGC.value = c; UG.tGN.value = n; c.userData.means.forEach((m, i) => UG.uGM.value[i].copy(m)); }).catch(e => console.error('ground textures', e));
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, UG, SWU);
    inject(s, {
      vert: 'attribute vec4 aMat, aMat2; attribute vec3 aAux; varying vec4 vMat, vMat2; varying vec3 vAux; varying vec3 vW; varying vec3 vWN;' + (lo ? 'varying vec3 vTone;' + SWARD_GLSL : ''),
      vMain: 'vMat = aMat; vMat2 = aMat2; vAux = aAux; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);' + (lo ? 'vTone = swardTone(vW.xz, vWN.y);' : ''),   // Quest: the tone's patches are much wider than the vertex spacing
      fPars: `#define GK ${lo ? 2 : 3}
        ${desert ? '#define DESERT' : ''}
        ${lo ? 'varying vec3 vTone;' : ''}
        uniform highp sampler2DArray tGC, tGN; uniform sampler2D uRoadT; uniform float uGS[8], uGR[8], uGP[8], uGG[8]; uniform vec3 uGM[8]; uniform float uWet, uSnow, uSnowB, uRain, uTime;
        varying vec4 vMat, vMat2; varying vec3 vAux; varying vec3 vW; varying vec3 vWN; uniform vec3 uSunW;
        vec3 gAlb; vec3 gNW; float gRough; float gAO; float gSpec; float gWat; float gGlint; float gLeaf; float gSnow;` + SWARD_GLSL + HEX + `
        // height of the wind-packed snow surface (m): long drifts across the wind, small ripples on them
        float drift(vec2 p, float fine) { vec2 w = vec2(dot(p, vec2(.86, .51)), dot(p, vec2(-.51, .86)));
          w += (vnoise(w * .21) - .5) * 3.; float a = vnoise(w * vec2(.34, .12)), b = vnoise(w * vec2(1.15, .38) + 7.);
          return a * .34 + b * .075 + (fine > 0. ? vnoise(w * vec2(5.2, 2.1)) * .011 * fine : 0.); }
        // snow sparkle: ice facets that mirror the sun into the eye, always 1-2 px wide (world-fixed cells, octave by pixel size)
        float sparkle(vec2 p, vec3 N, vec3 V, vec3 L, float px) { vec2 ci = mod(floor(p * exp2(-floor(log2(max(px, .0005))))), 1021.);
          return step(.7, swH(ci)) * pow(max(dot(normalize(N + (vec3(swH(ci + 17.3), swH(ci + 41.9), swH(ci + 5.1)) - .5) * .9), normalize(L + V)), 0.), 1400.) * 12.; }
        #ifdef DESERT
        // dry wash network: thin branching lines where two warped noises cross their middle (1 on the wash bed)
        float wash(vec2 p) { vec2 q = p / 62. + (vec2(vnoise(p / 21.), vnoise(p / 21. + 9.)) - .5) * .5; float a = abs(vnoise(q) - .5), b = abs(vnoise(q * 2.3 + 4.) - .5);
          return max(1. - smoothstep(.012, .05, a), (1. - smoothstep(.01, .045, b)) * .6 * smoothstep(.2, .1, a)); }
        // low scrub seen from afar, where the plants themselves are no longer drawn: one bush per jittered cell in loose
        // colonies (x: cover, y: light from the round top to the shaded foot); under ~1 px their mean
        vec2 scrubDots(vec2 p, float px) { vec2 q = p / 2.7, i = floor(q), f = fract(q); float d = smoothstep(.35, .7, vnoise(p / 15. + 3.)) * .55 + .06, h = swH(i), r = .10 + .17 * swH(i + 9.7), l = length(f - .3 - .4 * vec2(swH(i + 3.1), swH(i + 7.7))) + (swN(p * 2.7) - .5) * .13 + (swN(p * 7.) - .5) * .07;   // ragged, not round
          float k = smoothstep(.3, 1., px); return vec2(mix(step(h, d) * smoothstep(r, r * .45, l), d * .12, k), mix(1.15 - .8 * l / r, .8, k)); }
        #endif`,
      frag: {
        map_fragment: `{
          float dist = length(vW - cameraPosition);
          vec3 Ng = normalize(vWN); vec2 p = vec2(vW.x, -vW.z);   // (u, v) = (+x, -z): right-handed with +y up
          // derivatives up front (uniform control flow)
          vec2 pdx = dFdx(p), pdy = dFdy(p); float px = length(pdx) + length(pdy);   // m per pixel: every noise below fades out before it gets smaller than a pixel
          vec3 an = abs(Ng); bool sx = an.x > an.z; vec2 pr = sx ? vec2(-vW.z * sign(Ng.x), vW.y) : vec2(vW.x * sign(Ng.z), vW.y);
          vec2 prdx = dFdx(pr), prdy = dFdy(pr); float side = smoothstep(.45, .75, 1. - an.y);
          // the K heaviest of the 8 layer weights
          float W[8]; W[0] = vMat.x; W[1] = vMat.y; W[2] = vMat.z; W[3] = vMat.w; W[4] = vMat2.x; W[5] = vMat2.y; W[6] = vMat2.z; W[7] = vMat2.w;
          vec3 tone = ${lo ? 'vTone' : 'swardTone(vW.xz, Ng.y)'};
          int id[3]; float bw[3]; id[0] = 0; id[1] = 0; id[2] = 0; bw[0] = -1.; bw[1] = -1.; bw[2] = -1.;
          vec3 mW = vec3(0.); float gW = 0., wS = 1e-4;   // weighted mean colour and grass share of all layers
          for (int i = 0; i < 8; i++) { float x = W[i]; mW += x * mix(uGM[i], tone, uGG[i]); gW += x * uGG[i]; wS += x;
            if (x > bw[0]) { bw[2] = bw[1]; id[2] = id[1]; bw[1] = bw[0]; id[1] = id[0]; bw[0] = x; id[0] = i; }
            else if (x > bw[1]) { bw[2] = bw[1]; id[2] = id[1]; bw[1] = x; id[1] = i; }
            else if (x > bw[2]) { bw[2] = x; id[2] = i; } }
          mW /= wS; gW /= wS;
          int K = dist > 160. ? 1 : GK;
          vec3 cl[3]; vec2 nl[3]; float hl[3]; vec3 bl = vec3(0.);
          for (int k = 0; k < GK; k++) {
            if (k >= K || bw[k] <= .02) { cl[k] = vec3(0.); nl[k] = vec2(0.); hl[k] = 0.; continue; }
            float sc = uGS[id[k]]; bool rk = id[k] == 6 && side > .01;
            vec2 uv = (rk ? pr : p) * sc;
            antiTile(float(id[k]), uv, (rk ? prdx : pdx) * sc, (rk ? prdy : pdy) * sc, cl[k], nl[k], hl[k]);
            bl[k] = bw[k];
          }
          // height blend: the higher (stone, tuft) wins near the transition
          vec3 hb = bl + vec3(hl[0], hl[1], hl[2]) * .35 * step(.001, bl); float mx = max(hb.x, max(hb.y, hb.z));
          vec3 bb = max(hb - (mx - .3), 0.) * step(.001, bl); bb /= max(bb.x + bb.y + bb.z, 1e-5);
          // colour: each layer's scan as a ratio to its own mean (grass: its light and dark only) on the layer's tone;
          // with distance the tone is the mean of all layers
          float farT = smoothstep(18., 95., dist); vec3 alb = vec3(0.);
          for (int k = 0; k < GK; k++) { if (bb[k] <= 0.) continue;
            float g = uGG[id[k]]; vec3 mu = max(uGM[id[k]], vec3(.004)), r = cl[k] / mu;
            r = mix(r, vec3(dot(r, vec3(.3, .59, .11))), g * .5);
            alb += bb[k] * mix(vec3(1.), clamp(r, .2, 2.4), 1. - .15 * g) * mix(mix(uGM[id[k]], tone, g), mW, farT); }
          vec2 nT = nl[0] * bb.x + nl[1] * bb.y + nl[2] * bb.z; float hgt = hl[0] * bb.x + hl[1] * bb.y + hl[2] * bb.z;
          float rough = uGR[id[0]] * bb.x + uGR[id[1]] * bb.y + uGR[id[2]] * bb.z, spec = uGP[id[0]] * bb.x + uGP[id[1]] * bb.y + uGP[id[2]] * bb.z;
          float rockW = (id[0] == 6 ? bb.x : 0.) + (id[1] == 6 ? bb.y : 0.) + (id[2] == 6 ? bb.z : 0.);
          float gs = mix(uGG[id[0]] * bb.x + uGG[id[1]] * bb.y + uGG[id[2]] * bb.z, gW, farT) * (1. - rockW); gLeaf = gs;
${desert ? '' : '          alb *= mix(vec3(1.), vec3(1.09, 1., .84), rockW);   // the rock scans lean blue; dry stone under a blue sky is neutral to warm\n'}          // detail normal close up (fine grain of the dominant set at 3.7x)
          float near = 1. - smoothstep(4., 14., dist);
          if (near > 0.) { vec2 du = p * uGS[id[0]] * 3.7; vec4 dn = textureGrad(tGN, vec3(du, float(id[0])), pdx * uGS[id[0]] * 3.7, pdy * uGS[id[0]] * 3.7); nT += (dn.xy * 2. - 1.) * .45 * near * (1. - rockW); }
          // distance: the dominant set again at 1/8 scale (rotated) adds structure 10-30 m across (rock
          // ledges, litter drifts) as a ratio to its mean, so tone stays put while the sameness breaks up
          float farW = smoothstep(25., 70., dist);
          if (farW > 0.) { float s8 = uGS[id[0]] * .125; mat2 R8 = mat2(.8, .6, -.6, .8); vec2 u8 = R8 * ((id[0] == 6 && side > .01) ? pr : p) * s8 + .37;
            vec4 c8 = textureGrad(tGC, vec3(u8, float(id[0])), R8 * pdx * s8, R8 * pdy * s8); vec4 n8 = textureGrad(tGN, vec3(u8, float(id[0])), R8 * pdx * s8, R8 * pdy * s8);
            float l8 = dot(c8.rgb, vec3(.3, .59, .11)) / max(dot(uGM[id[0]], vec3(.3, .59, .11)), .002);
            alb *= mix(1., clamp(l8, .5, 1.6), farW * .4); nT += (n8.xy * 2. - 1.) * R8 * farW * .5; }
          // sward: tussocks and stems with shaded gaps between, seen as lit tips at a low angle and down into the dark
          // base from above; worn and stony spots on crests and slopes
          float pg = sqrt(length(pdx) * length(pdy)), gr = swGrain(p, pg);
          // bare slopes: rain rills down the fall line, coarse grain
          float sb = (1. - gs) * smoothstep(.06, .22, 1. - Ng.y); if (sb > .02) { float ri = vnoise(vec2(pr.x * 1.7, vW.y * .22)) * .65 + vnoise(vec2(pr.x * 4.3, vW.y * .5)) * .35, rf = 1. - smoothstep(.12, .6, px); alb *= mix(1., (.62 + .7 * ri), sb * rf); }
          alb *= mix(.62 + .76 * gr, 1., gs);
${desert ? '' : `          // worn and eroded ground away from the road is thin grass with soil showing, not a clean brown patch
          alb = mix(alb, tone * .85, smoothstep(.48, .72, gr) * .6 * (1. - gs) * (1. - rockW) * smoothstep(1.5, 5., vAux.x));\n`}          if (gs > .02) {
            float t1 = vnoise(p * .43), f1 = 1. - smoothstep(.3, 1.1, px);
            float tu = .5 + (t1 - .5) * .5 * f1 + (gr - .5) * 1.8 * smoothstep(.002, .012, pg), graz = 1. - max(dot(Ng, normalize(cameraPosition - vW)), 0.);
            alb *= mix(1., mix(.62, 1.38, tu) * mix(.94, 1.06, graz), gs);
${lo ? '' : '            nT += (vec2(vnoise(p * .43 + vec2(.3, 0.)), vnoise(p * .43 + vec2(0., .3))) - t1) * -.8 * f1 * f1 * gs;\n'}            float bare = smoothstep(.60, .74, vnoise(p / 5.3 + 21.) * .6 + vnoise(p / 1.9 + 8.) * .28 + (1. - Ng.y) * .9 + (vAux.y - .85) * .35 + (gr - .5) * .3) * gs;   // grain: a ragged edge
            alb = mix(alb, uSwSoil * (.55 + .9 * hgt), bare * .75); gLeaf *= 1. - bare; }
          #ifdef DESERT
          { // ochre / red field (170, 37, 8 m), gravel lag, washes with pale sand, clay pans, scrub
            float L = dot(alb, vec3(.3, .59, .11)) / max(dot(mix(uGM[id[0]], mW, farT), vec3(.3, .59, .11)), .01), lag = smoothstep(.45, .7, vnoise(p / 27. + 31.) * .7 + vnoise(p / 6.1) * .3), ws = wash(p) * (1. - smoothstep(.05, .22, 1. - Ng.y)) * smoothstep(1., 4., vAux.x);
            vec3 fl = tone * clamp(L, .45, 1.8); fl = mix(fl, fl * vec3(.70, .74, .80), lag * .6);
            float peb = vnoise(p * 9.) * vnoise(p * 23. + 5.), pf = 1. - smoothstep(.03, .10, px);   // desert pavement: dark varnished pebbles
            fl *= mix(1., mix(1.10, .42, smoothstep(.34, .46, peb)), pf * lag);
            fl = mix(fl, vec3(.42, .29, .185) * (.8 + .35 * L * .5), ws * .75);
            float pan = smoothstep(.62, .76, vnoise(p / 13. + 71.)) * smoothstep(.985, .996, Ng.y) * (1. - lag); fl = mix(fl, vec3(.36, .245, .16) * clamp(L, .45, 1.5), pan * .8);   // pale clay pans
            float sf = smoothstep(${lo ? '26., 44.' : '55., 90.'}, dist) * (1. - ws); if (sf > 0.) { vec2 sd = scrubDots(p, pg); fl = mix(fl, mix(vec3(.150, .128, .078), vec3(.33, .262, .145), step(.6, vnoise(p / 31. + 8.))) * sd.y, sd.x * sf * .85); }
            fl = mix(fl, textureLod(uRoadT, p * .37, 5.).rgb * vec3(.95, .92, .88) * clamp(L, .5, 1.6), .8 * smoothstep(3.2, .3, vAux.x + (vnoise(p * .7) - .5) * 1.6));   // the road's own sand thrown over the shoulder
            alb = mix(alb, fl, (1. - rockW) * .88);
            vec3 rk = mix(vec3(.150, .082, .050), vec3(.215, .128, .080), smoothstep(.35, .65, fract(vW.y / 3.1 + vnoise(p / 17.) * 1.4)));   // sandstone beds
            alb = mix(alb, rk * clamp(L, .5, 1.6), rockW * .7); }
          #endif
          // far: the road deck (no ribbon at LOD 2+) takes the road's gravel colour
          float onRoad = 1. - smoothstep(-.4, .2, vAux.x);
          if (onRoad > 0.) alb = mix(alb, textureGrad(uRoadT, p * .37, pdx * .37, pdy * .37).rgb * vec3(.95, .92, .88), onRoad * smoothstep(60., 120., dist));
          // macro variation: value over 6-140 m (breaks large-scale sameness; the grass tone carries its own)
          float m1 = ${lo ? 'vnoise' : 'fbm2'}(p / 23.), m2 = fbm2(p / 140. + 3.7), m3 = vnoise(p / 6.3);
          alb *= mix(1., mix(.8, 1.16, m2) * mix(.9, 1.08, m1) * mix(.95, 1.04, m3), 1. - .6 * gs);
          // cavities: deep texels darker (light can not reach into gaps between stones / needles)
          float cav = mix(mix(.62, 1., .6 * gs), 1., smoothstep(.0, .55, hgt));
          // ditch: moist, darker; standing water when wet (level follows uWet, fills the low texels first)
          float dd = vAux.z;
          alb *= 1. - .28 * smoothstep(.15, .7, dd);
          float flatG = smoothstep(.8, .97, Ng.y), wet = uWet * (.55 + .45 * smoothstep(.1, .6, dd));
          alb *= 1. - wet * (.34 - .16 * rockW - .14 * gs); rough = mix(rough, mix(.32, .12, smoothstep(.2, .8, dd)), wet * (.5 + .5 * flatG) * (1. - .6 * gs));
          float water = uWet * smoothstep(1.02 - uWet * .5, 1.1 - uWet * .5, dd + (1. - hgt) * .22 + (m3 - .5) * .25) * flatG;   // pools in the ditch bottom, not a canal
          // snow cover on ground facing up (thinner on rock). Clean snow is nearly white and smooth: the scan only gives
          // it a faint grain (its dark specks read as scratches), the shape is wind drifts, in the shading normal
          float snow = max(uSnow, uSnowB); if (snow > .01) snow = clamp(snow * smoothstep(.55, .85, Ng.y + (fbm2(p * .25) - .5) * .3 + (hgt - .5) * .25) * (1. - rockW * .6), 0., 1.); gSnow = snow;
          if (snow > .01) { vec3 sc; vec2 sn; float sh; antiTile(7., p * uGS[7], pdx * uGS[7], pdy * uGS[7], sc, sn, sh);
            float lr = dot(sc, vec3(.3, .59, .11)) / max(dot(uGM[7], vec3(.3, .59, .11)), .01), e = max(.06, px), fine = 1. - smoothstep(.03, .12, px);
            float h0 = drift(p, fine); vec2 dg = vec2(drift(p + vec2(e, 0.), fine), drift(p + vec2(0., e), fine)) - h0;
            alb = mix(alb, vec3(.80, .825, .86) * mix(1., clamp(lr, .94, 1.05), .7) * (.93 + .16 * h0 * 2.4), snow);
            nT = mix(nT, clamp(sn, -.16, .16) * .35 - dg / e * (1. - smoothstep(.4, 1.6, px)), snow); rough = mix(rough, .62, snow); cav = mix(cav, 1., snow); water *= 1. - snow; }
          alb = mix(alb, alb * .3 + vec3(.012, .014, .012), water); rough = mix(rough, .03, water); gWat = water; gLeaf *= 1. - max(snow, water);
          // rain rings on the water
          vec2 rp = p * 3.; vec2 ri = floor(rp), rf = fract(rp) - .5; float rt = fract(uTime * .9 + hsh(ri));
          float ring = uRain * water * smoothstep(.03, 0., abs(length(rf) - rt * .45)) * (1. - rt) * step(hsh(ri + 7.1), .45);
          nT = mix(nT, rf * ring * 3., water);
          // world-space normal: tangent frame from the ground plane (u = +x, v = +z) or the side projection
          float fd = 1. - smoothstep(60., 220., dist) * .6; nT *= fd;
          vec3 T = normalize(vec3(1., 0., 0.) - Ng * Ng.x), Bt = cross(Ng, T);
          if (rockW > .5 && side > .01) { vec3 ax = sx ? vec3(0., 0., -sign(Ng.x)) : vec3(sign(Ng.z), 0., 0.); T = normalize(ax - Ng * dot(ax, Ng)); Bt = normalize(vec3(0., 1., 0.) - Ng * Ng.y); }
          gNW = normalize(T * nT.x + Bt * nT.y + Ng * max(.25, sqrt(max(0., 1. - dot(nT, nT)))));
          gAO = mix(vAux.y * cav, 1., .4 * gLeaf); gAlb = alb; gRough = clamp(rough, .03, 1.);
          gGlint = 0.; if (uSnowB > .5) gGlint = sparkle(p, gNW, normalize(cameraPosition - vW), uSunW, pg) * smoothstep(.6, .9, snow) * (1. - smoothstep(14., 28., dist));   // snow sparkle (snow biome)
          gSpec = mix(mix(spec, 1., max(wet * .7 * (1. - .6 * gs), snow * .6)), 1., water) * mix(.55, 1., cav);   // wet films and water are smooth interfaces
          diffuseColor.rgb = gAlb;
        }`,
        roughnessmap_fragment: 'float roughnessFactor = gRough;',
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(gNW, 0.)).xyz);',
        // grass toward the sun: light comes through the blades (same term as the cover plants', veg.js); snow: light
        // from the sky scatters inside it, so its shade is bluer than the sky light alone
        aomap_fragment: `reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= mix(gAO * gAO, 1., gWat) * gSpec; reflectedLight.directSpecular *= gSpec; reflectedLight.directDiffuse *= mix(1., gAO, .4);
          reflectedLight.indirectDiffuse *= mix(vec3(1.), vec3(.90, .975, 1.10), gSnow);
          { vec3 Lw = normalize(uSunW), Vw = normalize(vW - cameraPosition); reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * gLeaf * pow(max(dot(Vw, Lw), 0.), 4.) * .9; }
          #if NUM_DIR_LIGHTS > 0
          reflectedLight.directSpecular += directLight.color * gGlint;
          #endif`,
      },
    });
  };
  m.customProgramCacheKey = () => 'terrain17' + (lo ? 'q' : 'p') + (desert ? 'd' : '');
  return m;
}

// Road texture sets by surface id: [main, alt]
// Scan sets come from the uploaded photogrammetry patches (tools/build_scans.py): metres per tile
// [across, along]; they are mapped in road space (u across, v along) so the tyre tracks of the mud
// scan run with the road.
// Surface model (gravel): wheel tracks compacted by traffic (finer, smoother, a little lighter with
// dust), loose gravel windrows between the tracks and along both edges (coarser stones, rougher,
// self-shadowed), parallax from the scanned height close up and noise-indexed anti-tiling further out so
// the 0.75 m scan never repeats visibly, a ragged outer edge where the ribbon breaks up (discard)
// into the verge underneath, puddles in the tracks when wet.
const ROADSET = { mixed: ['scan_gravel', 'worn_asphalt'], gravel: ['scan_gravel', 'scan_mud'], asphalt: ['worn_asphalt', 'scan_gravel'], mud: ['scan_mud', 'scan_gravel'], snow: ['snow_02', 'snow_02'], sand: ['red_sand', 'rocky_gravel'] };
const ALTID = { mixed: 1, gravel: 2, asphalt: 0, mud: 0, snow: 4, sand: 0 };
const TILE = { scan_gravel: [0.3, 0.3], scan_mud: [1.29, 2.15] };   // gravel scan shrunk 2.5x: real forest-road chippings are 1-3 cm, not cobbles
const tileOf = id => TILE[id] || [2.2, 2.2];
const RELIEF = { scan_gravel: 0.015, scan_mud: 0.126 };   // metres (tools/build_scans.py)
const SURFID = { gravel: 0, asphalt: 1, mud: 2, snow: 3, sand: 5 };
// colour of the main set per surface (northern forest gravel is a warm light grey-beige, crushed granite)
const RTINT = { gravel: [1.0, 0.84, 0.64], mixed: [1.0, 0.86, 0.68], mud: [0.95, 0.85, 0.72], asphalt: [1, 1, 1], snow: [1.06, 1.08, 1.12], sand: [1, 1, 1] };   // compacted brown-ochre gravel (references), not grey
// Road cross-section relief (metres, render only: physics keeps the smooth deck, so the wheels sit in the
// lanes and sink into loose material): [centre windrow, edge berm, raise beside the wheel lanes (= rut
// depth), snow bank at the edge]. Gravel: loose windrows 4-6 cm, edge berms ~9 cm, lanes 1.5 cm below
// (forest stage references; src/fx/fx.js RoadBits evaluates the same profile on the CPU); mud: lanes 6-7 cm deep with ridges; snow: packed ruts 6 cm, ploughed
// bank ~0.35 m at the edge; tarmac nearly flat.
export const PRF = { gravel: [0.06, 0.11, 0.02, 0], mixed: [0.06, 0.11, 0.02, 0], asphalt: [0, 0, 0.004, 0], mud: [0.06, 0.11, 0.07, 0], snow: [0.03, 0, 0.06, 0.34], sand: [0.05, 0.1, 0.035, 0] };
const ALTK = { mixed: 0 };   // profile scale on the alt surface (mixed: the alt is tarmac)
// profile scale at a road sample (gen/road.js SURF code) for a stage surface: the shader's altW * uAltK (fx.js RoadBits matches it)
export const profScale = (surface, code) => code === ALTID[surface] ? (ALTK[surface] ?? 1) : 1;
const WETBASE = { mud: 0.45 };   // standing water in the ruts whatever the weather
// cross-section profile (vertex: displacement + slope + sun occlusion; same r1 as the fragment's tracks)
const PROFILE = /* glsl */`
uniform vec4 uPrf; uniform float uAltK, uAltP; uniform sampler2D uLine; uniform vec3 uLineN;
vec2 lineAt(float v) {   // (offset m, cut) at distance v along the stage, linear between samples
  if (uLineN.x < 2.) return vec2(0.);
  float f = clamp(v / uLineN.y, 0., uLineN.x - 1.001); int i = int(f), W = int(uLineN.z);
  vec2 a = texelFetch(uLine, ivec2(i % W, i / W), 0).rg, b = texelFetch(uLine, ivec2((i + 1) % W, (i + 1) / W), 0).rg;
  return mix(a, b, fract(f));
}
float trackAt(float au, float c, float w) { float x = (au - c) / w; return exp(-x * x); }
float lanes(float u, float v, float hw) {
  u -= lineAt(v).x;
  float au = abs(u), wide = smoothstep(2.6, 3.3, hw), c1 = mix(.8, hw * .5 - .78, wide), c2 = hw * .5 + .78;
  float wob = (fbm2(vec2(v * .05, 1.7)) - .5) * .5;   // the racing line wanders
  float r1 = max(trackAt(au + wob * sign(u), c1, .36), trackAt(au + wob * sign(u), c2, .36) * wide);
  return clamp(r1 * (.85 + .3 * fbm2(vec2(v * .3, u))), 0., 1.);
}
float prof(float u, float v, float hw) {
  float au = abs(u), wide = smoothstep(2.6, 3.3, hw), r1 = lanes(u, v, hw);
  float nv = fbm2(vec2(v * .17, u * 1.3)), edgeN = (fbm2(vec2(v * .35, u * .2)) - .5) * .7;
  float wc = (1. - smoothstep(.15, .7, abs(abs(u - lineAt(v).x) - mix(0., hw * .5, wide)))) * (1. - r1);     // centre windrow (between the lanes, moves with the line)
  float xb = au + edgeN * .6 - (hw - .35), wb = exp(-xb * xb / .18);                        // edge berm
  float xk = au + edgeN * .8 - (hw + .28), bank = exp(-xk * xk / .1) * (1. - smoothstep(hw + .6, hw + .88, au));   // snow bank
  float off = 1. - smoothstep(.2, .65, r1);                                                  // beside the lanes
  float h = (uPrf.x * wc * (.6 + .8 * nv) + uPrf.y * wb * (.55 + .9 * nv) + uPrf.z * off * (.75 + .5 * nv)) * (1. - smoothstep(hw + .1, hw + .6, au))
          + uPrf.w * bank * (.65 + .7 * fbm2(vec2(v * .06, sign(u) * 3.)));
  return h;
}
`;
const HEX2 = /* glsl */`
mat2 rotK(float i) { float a = fract(sin(i * 12.9898) * 43758.5453) * 6.2831853; float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec2 offK(float i) { return fract(sin(vec2(i * 3.13, i * 7.71 + 1.3)) * 43758.5453) * 7.3; }
void antiTile2(sampler2D tc, sampler2D tn, sampler2D th, vec2 uv, vec2 dx, vec2 dy, out vec3 col, out vec2 nxy, out vec2 rh) {
  float l = vnoise(uv * .55) * 9., ia = floor(l), f = fract(l);
  mat2 Ra = rotK(ia), Rb = rotK(ia + 1.); vec2 ua = Ra * uv + offK(ia), ub = Rb * uv + offK(ia + 1.);
  vec2 r0 = textureGrad(th, ua, Ra * dx, Ra * dy).gb, r1 = textureGrad(th, ub, Rb * dx, Rb * dy).gb;
  float t = smoothstep(.3, .7, f + (r1.y - r0.y) * .35);
  col = mix(textureGrad(tc, ua, Ra * dx, Ra * dy).rgb, textureGrad(tc, ub, Rb * dx, Rb * dy).rgb, t);
  nxy = mix((textureGrad(tn, ua, Ra * dx, Ra * dy).xy * 2. - 1.) * Ra, (textureGrad(tn, ub, Rb * dx, Rb * dy).xy * 2. - 1.) * Rb, t); rh = mix(r0, r1, t);
}
`;
const ROAD_IBL = /* glsl */`
#ifdef USE_ENVMAP
// The road is a corridor through the forest. A reflected ray is followed sideways to the forest edge (a wall of
// crowns up to uCorr.w high, set back hw + 6 m from the centre line (verge, ditch), ragged tops, some gaps): below the crowns it sees the trees, above them
// the open sky. The env map's own treeline ring is skipped for these rays (lifted above it). So a puddle at the edge
// mirrors the dark trees beside it with the bright sky above, and the wet road ahead mirrors the gap of sky over
// the road, stretched toward the viewer. Rough lobes fade back to the plain env sample.
// soft coverage of a ray (origin o, direction d) by the box [lo, hi], and the height where it enters
vec2 carBox(vec3 o, vec3 d, vec3 lo, vec3 hi, float soft) {
  vec3 id = 1. / (d + vec3(equal(d, vec3(0.))) * 1e-5), t1 = (lo - o) * id, t2 = (hi - o) * id, tn = min(t1, t2), tf = max(t1, t2);
  float a = max(max(tn.x, tn.y), max(tn.z, 0.)), b = min(min(tf.x, tf.y), tf.z);
  return vec2(smoothstep(0., soft * (.3 + .15 * a), b - a), o.y + d.y * a);
}
vec3 roadIBL(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 R = reflect(-viewDir, normal); R = normalize(mix(R, normal, roughness * roughness));
    vec3 Rw = inverseTransformDirection(R, viewMatrix);
    float cw = (1. - smoothstep(.15, .4, roughness)) * step(1., uCorr.w);
    vec3 Rs = Rw; Rs.y = mix(Rs.y, max(Rs.y, .3 + .4 * Rs.y), cw); Rs = normalize(Rs);
    vec3 L = textureCubeUV(envMap, envMapRotation * Rs, roughness).rgb;
    if (cw > 0.) {
      vec2 nL = vec2(-gRoadDir.y, gRoadDir.x); float rl = dot(Rw.xz, nL);
      float uw = (rl > 0. ? 1. : -1.) * (gHW + 6.), s = (uw - gU) / (abs(rl) < 1e-3 ? (rl < 0. ? -1e-3 : 1e-3) : rl);
      float vh = gV + s * dot(Rw.xz, gRoadDir), top = uCorr.w * (.55 + .9 * vnoise(vec2(vh * .09, uw)));
      float tw = 1.5 + roughness * 30., tree = (1. - smoothstep(-tw, tw, Rw.y * s - top)) * smoothstep(-.02, .02, Rw.y);
      L = mix(L, uCorr.rgb, tree * cw * .8);   // gaps between the stems
    }
    // the car above the road: rays that meet its body (two boxes: lower body, cabin) see the car instead of the sky:
    // its dark sills and floor in the wet road / puddles under and beside it, and the sky's sheen occluded on the dry
    // road around it. Soft edges from the chord length through the box (wider for rough lobes); within 20 m only.
    if (uCarOn > .5) {
      vec3 o = (uCarW * vec4(vW, 1.)).xyz;
      if (dot(o.xz, o.xz) < 400.) {
        vec3 d = mat3(uCarW) * Rw; float s = .06 + roughness * 1.2;
        vec2 a = carBox(o, d, vec3(-.9, .13, -1.88), vec3(.9, .95, 2.07), s), b = carBox(o, d, vec3(-.74, .95, -1.3), vec3(.74, 1.45, .85), s);
        vec2 hit = a.x >= b.x ? a : b;
        vec3 Lc = vec3(.25, .23, .21) * uGroundE * mix(.12, .85, smoothstep(.3, 1., hit.y));   // floor pan dark, flanks lit
        L = mix(L, Lc, hit.x);
      }
    }
    return L * envMapIntensity;
  #else
    return vec3(0.);
  #endif
}
#endif
`;
export function roadMaterial(biome, surface = BIOMES[biome].surface) {
  const B = BIOMES[biome], k = surface, ids = ROADSET[k], [a, b] = ids.map(set), sh = set(biome === 'desert' ? 'rocky_gravel' : 'scan_gravel');
  const lo = ASSET.q === 'lo';
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { tA: { value: a.diff }, tAN: { value: a.nor }, tAR: { value: a.arm }, tB: { value: b.diff }, tBN: { value: b.nor }, tS: { value: sh.diff }, tSN: { value: sh.nor },
      uMain: { value: SURFID[k] ?? 0 }, uAlt: { value: ALTID[k] }, uTA: { value: new THREE.Vector2(...tileOf(ids[0])) }, uPOM: { value: RELIEF[ids[0]] || 0 }, uTB: { value: new THREE.Vector2(...tileOf(ids[1])) },
      uAsph: { value: k === 'asphalt' ? 1 : 0 }, uSnowRoad: { value: k === 'snow' ? 1 : 0 }, uTint: { value: new THREE.Vector3(...(RTINT[k] || [1, 1, 1])) },
      uPrf: { value: new THREE.Vector4(...(PRF[k] || PRF.gravel)) }, uAltK: { value: ALTK[k] ?? 1 }, uAltP: { value: ALTID[k] }, uWetBase: { value: WETBASE[k] || 0 }, uSunW: { value: LOOK.sunDir } });
    inject(s, {
      vert: NOISE + PROFILE + `attribute vec2 aSf; attribute vec2 aRU; attribute vec2 aLX; uniform vec3 uSunW; varying vec2 vRU; varying vec2 vSf; varying vec3 vW; varying vec3 vWN; varying vec3 vPrf; varying float vSunSh;`,
      vMain: 'vRU = aRU; vSf = aSf; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);',
      fPars: `${lo ? '#define LO\n' : ''}uniform sampler2D tA,tAN,tAR,tB,tBN,tS,tSN; uniform vec2 uTA, uTB; uniform vec3 uTint, uSunW; uniform float uPOM, uAlt, uMain, uAsph, uSnowRoad, uWet, uWetBase, uRain, uTime, uPudFill;
        varying vec2 vRU; varying vec2 vSf; varying vec3 vW; varying vec3 vWN; varying vec3 vPrf; varying float vSunSh; vec3 gAlb; vec3 gNW; float gRough; float gSpec; float gCav; float gSh; float gGlint; vec2 gRoadDir; float gSplash; float gU, gV, gHW; uniform vec4 uCorr; uniform mat4 uCarW; uniform float uCarOn, uGroundE;` + PROFILE + GLINT + HEX2,
      frag: {
        map_fragment: `{
          float dist = length(vW - cameraPosition), far = smoothstep(20., 140., dist);
          float u = vRU.x, hw = vSf.y, au = abs(u); vec2 p = vW.xz;
          float alt = 1. - clamp(abs(vSf.x - uAlt) * 2., 0., 1.); float mudD = (1. - clamp(abs(vSf.x - 2.) * 2., 0., 1.)) * (1. - alt);
          vec2 ruv = vec2(u, vRU.y); vec2 tuv = ruv / uTA, tuvB = ruv / uTB;
          // cotangent frame (road UVs are metres): derivatives first, outside any branch
          vec3 dp1 = dFdx(vW), dp2 = dFdy(vW); vec2 du1 = dFdx(ruv), du2 = dFdy(ruv);
          vec2 tdx = du1 / uTA, tdy = du2 / uTA, bdx = du1 / uTB, bdy = du2 / uTB;
          vec3 Nw0 = normalize(vWN); vec3 dp2p = cross(dp2, Nw0), dp1p = cross(Nw0, dp1);
          vec3 Tt = dp2p * du1.x + dp1p * du2.x, Bt = dp2p * du1.y + dp1p * du2.y;
          Tt = normalize(Tt - Nw0 * dot(Nw0, Tt) + 1e-6); Bt = normalize(Bt - Nw0 * dot(Nw0, Bt) + 1e-6);
          // cross-section relief (vertex profile): ruts, windrows, berms, snow bank bend the surface normal
          vec3 Nw = normalize(Nw0 - Tt * vPrf.y - Bt * vPrf.z);
          Tt = normalize(Tt - Nw * dot(Nw, Tt)); Bt = normalize(Bt - Nw * dot(Nw, Bt));
          gSh = vSunSh; gGlint = 0.; gSplash = 0.;
          // traffic: wheel tracks (one pair on narrow roads, two on wide ones), windrows of loose gravel
          float wide = smoothstep(2.6, 3.3, hw), c1 = mix(.8, hw * .5 - .78, wide), c2 = hw * .5 + .78;
          float r1 = lanes(u, vRU.y, hw);
          float edgeN = (fbm2(vec2(vRU.y * .35, u * .2)) - .5) * .7;
          vec2 ln = lineAt(vRU.y); float cutIn = abs(ln.y) * smoothstep(hw - 1.7, hw - .3, u * sign(ln.y));   // inside edge of a corner the cars cut
          float wrC = (1. - smoothstep(.3, .85, abs(abs(u - ln.x) - mix(0., hw * .5, wide)))) * (1. - r1 * .8);   // centre windrow
          float wrE = smoothstep(hw - 1.1, hw - .35, au + edgeN * .6);                              // edge windrows / berms
          float loose = clamp(max(max(wrC, wrE), .35 * (1. - r1)) * (.65 + .6 * fbm2(vec2(vRU.y * .17, u * 1.3))), 0., 1.) * (1. - uAsph * .9);   // between the tracks the gravel is loose
          // main surface: parallax close up (the scanned stones stand up, gaps sink), anti-tiled further out
          vec2 t2 = tuv; float hex = smoothstep(9., 15., dist);
          if (uPOM > 0. && dist < 16.) {
            vec3 Vw = normalize(cameraPosition - vW); vec3 Vt = vec3(dot(Vw, Tt), dot(Vw, Bt), max(dot(Vw, Nw), .15));
            float fade = 1. - smoothstep(10., 16., dist);
            vec2 stepUV = -Vt.xy / Vt.z * uPOM / uTA / 12. * fade; float lay = 1., hT = textureGrad(tAR, t2, tdx, tdy).b;
            for (int i = 0; i < 12; i++) { if (hT >= lay) break; lay -= 1. / 12.; t2 += stepUV; hT = textureGrad(tAR, t2, tdx, tdy).b; }
            // contact shadows of the scanned stones: march from the hit toward the sun; a taller texel on the
            // way shades it (each stone throws a small shadow into the gaps beside it)
            vec3 Lt = vec3(dot(uSunW, Tt), dot(uSunW, Bt), max(dot(uSunW, Nw), .2));
            #ifdef LO
            const int SN = 3;
            #else
            const int SN = 5;
            #endif
            float dh = (1. - hT) / float(SN), occ = 0.; vec2 ls = Lt.xy / Lt.z * uPOM / uTA * dh;
            for (int j = 1; j <= SN; j++) { float hj = textureGrad(tAR, t2 + ls * float(j), tdx, tdy).b; occ = max(occ, clamp((hj - hT - dh * float(j)) * 9., 0., 1.)); }
            gSh *= 1. - occ * .75 * fade;
          }
          vec3 ca = textureGrad(tA, t2, tdx, tdy).rgb; vec2 na = textureGrad(tAN, t2, tdx, tdy).xy * 2. - 1.; vec2 ra = textureGrad(tAR, t2, tdx, tdy).gb;
          if (hex > 0.) { vec3 hc; vec2 hn; vec2 hr; antiTile2(tA, tAN, tAR, tuv, tdx, tdy, hc, hn, hr); ca = mix(ca, hc, hex); na = mix(na, hn, hex); ra = mix(ra, hr, hex); }
          // loose layer: the same scan, bigger stones (coarser scale), another orientation
          vec2 luv = mat2(.6, -.8, .8, .6) * tuv * .62 + .31; vec3 cl; vec2 nl; vec2 rl;
          if (loose > .01 && uAsph < .5) { mat2 Rl = mat2(.6, -.8, .8, .6); vec2 ldx = Rl * tdx * .62, ldy = Rl * tdy * .62;
            #ifdef LO
            cl = textureGrad(tA, luv, ldx, ldy).rgb; nl = (textureGrad(tAN, luv, ldx, ldy).xy * 2. - 1.) * Rl; rl = textureGrad(tAR, luv, ldx, ldy).gb;   // Quest: one tap
            #else
            antiTile2(tA, tAN, tAR, luv, ldx, ldy, cl, nl, rl);
            #endif
          }
          else { cl = ca; nl = na; rl = ra; }
          vec3 cb = textureGrad(tB, tuvB, bdx, bdy).rgb; vec2 nb = textureGrad(tBN, tuvB, bdx, bdy).xy * 2. - 1.;
          // loose stones sit on top (height-weighted): stones poke out of the windrow edge
          float lw = clamp(loose * 1.4 + (rl.y - ra.y) * .6 * loose - .2, 0., 1.);
          vec3 alb = mix(ca * uTint, cl * mix(uTint, vec3(1.), .35) * 1.04, lw); vec2 nT = mix(na * .85, nl * 1.35, lw); float rough = mix(ra.x, min(1., ra.x + .08), lw);
          alb = mix(alb, cb, alt) * (1. - mudD * .35); nT = mix(nT, nb, alt); rough = mix(rough, .85, alt);
          // tracks: compacted (finer, smoother, dusted lighter) on gravel; tyre-polished on asphalt
          float rutD = r1 * (1. - uAsph * .6) * (1. - lw * .7);
          if (uAsph < .5 && uSnowRoad < .5) { alb = mix(alb, alb * vec3(.66, .62, .58), rutD * .85); nT *= 1. - rutD * .75; rough -= rutD * .3; }   // tracks: compacted fines, dark and tyre-polished
          if (uAsph > .5) { alb *= 1. - r1 * .12; rough -= r1 * .12; }
          // snow road: packed white with icy glazed lanes
          if (uSnowRoad > .5) {   // packed snow: white-grey, ruts glazed to blue ice, ploughed bank at the edges
            alb = max(alb, vec3(.62, .64, .68)) * vec3(.97, .98, 1.);
            alb = mix(alb, vec3(.34, .42, .52) + alb * .12, r1 * .85);
            alb = mix(alb, vec3(.86, .88, .92), wrE * .85);
            nT *= 1. - r1 * .8; rough = mix(rough, .06, r1 * .85 + alt * .8); }   // packed, glazed, dirty tracks
          // outer strip (past the deck): loose stone in dirt, then the ribbon breaks up into the verge
          float shz = smoothstep(hw - .1, hw + .45, au + edgeN);
          vec2 suv = p * 1.3; vec3 cs = textureGrad(tS, suv, dFdx(p) * 1.3, dFdy(p) * 1.3).rgb * vec3(.8, .76, .7);
          cs = mix(cs, vec3(.84, .86, .9), uSnowRoad); alb = mix(alb, cs, shz * .8); nT = mix(nT, textureGrad(tSN, suv, dFdx(p) * 1.3, dFdy(p) * 1.3).xy * 2. - 1., shz * .8); rough = mix(rough, .9, shz);
          // corner cuts: on tarmac the inside wheels drag dirt and stones onto the road (streaks along the line of travel,
          // thickest at the edge); on loose roads the inside edge is churned darker
          { float streak = smoothstep(.35, .75, fbm2(vec2(vRU.y * .12, u * 2.6)) + cutIn * .35), dk = cutIn * streak;
            alb = mix(alb, mix(cs, cs * vec3(.8, .72, .6), .5) * mix(1., .85, uWet), dk * (uAsph * .85 + (1. - uAsph) * (1. - uSnowRoad) * .35));
            nT = mix(nT, nT * .5 + (vec2(fbm2(p * 9.), fbm2(p * 9. + 3.)) - .5) * .6, dk * uAsph); rough = mix(rough, .92, dk * uAsph); }
          // macro tint along the stage (fresh-graded vs dusty sections)
          alb *= mix(.9, 1.07, fbm2(vec2(vRU.y / 60., u * .05))) * mix(.95, 1.04, vnoise(vec2(vRU.y / 9., u * .4)));
          { float ochre = smoothstep(.35, .75, fbm2(p * .045 + 3.1)) * (1. - uAsph) * (1. - uSnowRoad);   // ochre / rust patches in the gravel
            alb = mix(alb, alb * vec3(1.12, .92, .7), ochre * .6); }
          nT.x += sign(u) * smoothstep(0., hw, au) * .07 * (1. - uAsph * .5);   // crown: the deck falls away to both sides
          // wet (uWet = src/car/grip.js water film, soaking in over the stage): water fills the pores (darker), then a
          // film fills the low texels and the polished / compacted wheel lanes first (macro texture still pokes through
          // when it is thin) and glazes them nearly to a mirror; grip.js's puddles (same spots, same fill) stand in it
          // mud: wet the whole time (glossy film on the ridges, water standing in the lanes)
          float mudK = max(1. - clamp(abs(uMain - 2.) * 2., 0., 1.), mudD), wetS = max(uWet, uWetBase * mudK);
          float hgtT = mix(ra.y, rl.y, lw), soak = smoothstep(.25, 1., uWet) * (1. - uSnowRoad);
          float film = 0.;
          if (soak > 0.) film = clamp((soak * mix(.3, .4, uAsph) - .2 + r1 * mix(.15, .2, uAsph) + rutD * .1 - (hgtT - .5) * 1.2 * (1. - smoothstep(6., 25., dist)) - lw * .35 - vPrf.x * 3. - shz * .5 + (fbm2(p * .07 + 2.1) - .5) * .5) * 3., 0., 1.);   // patches: the deck holds more water in places
          // water in the ruts of loose roads (deeper the wetter), none on tarmac (the film is its water)
          float pud = smoothstep(.55, .72, fbm2(vec2(vRU.y * .09, u * .35)) + rutD * .35 - lw * .2 - vPrf.x * 3.) * max(soak, uWetBase * mudK) * (1. - shz) * (1. - uSnowRoad) * (1. - uAsph);
          // grip.js puddles: base factor per road sample and side of its line (setRoadLine), linear along the road so the
          // ends taper, shaped by noise so the patch is a puddle, not a box; a darker soaked rim around it
          float pudG = 0., halo = 0.;
          if (uPudFill > 0. && uLineN.x > 2.) {
            float f = clamp(vRU.y / uLineN.y, 0., uLineN.x - 1.001); int i = int(f), W = int(uLineN.z); f = fract(f);
            vec4 A = texelFetch(uLine, ivec2(i % W, i / W), 0), B = texelFetch(uLine, ivec2((i + 1) % W, (i + 1) / W), 0);
            float dl = u - mix(A.a, B.a, f); bool lft = dl > 0.;
            float fa = lft ? mod(A.b, 256.) : floor(A.b / 256.), fb = lft ? mod(B.b, 256.) : floor(B.b / 256.);
            float pg = mix(fa, fb, f) / 255. * uPudFill * smoothstep(.35, .8, min(1., abs(dl) / max(1., hw)));
            // outline: the deeper the patch (grip.js depth x fill), the more of it the noise lets through; ragged edge
            float nS = clamp((fbm2(p * .45 + 7.3) * .7 + vnoise(p * 2.3) * .3 - .25) * 2., 0., 1.);
            float pS = pg * .7 - nS * .6 - hgtT * .04;
            pudG = smoothstep(.1, .14, pS) * (1. - uSnowRoad); halo = smoothstep(.02, .1, pS) * (1. - pudG) * (1. - uSnowRoad);
          }
          pud = max(pud, pudG); film = max(film, halo * .5);
          float wd = smoothstep(0., .5, uWet);   // the pores darken with the first rain, the film needs the soak
          alb *= 1. - wd * mix(.45, .55, uAsph) * (1. - uSnowRoad * .8); rough = mix(rough, mix(.34, .2, rutD), wd * .8);   // snow does not darken like wet gravel
          alb *= 1. - film * .3; rough = mix(rough, .11, film); nT *= 1. - film * .5;
          alb *= 1. - halo * .25; rough = mix(rough, .3, halo * .8);   // the soaked rim is dull: it outlines the mirror   // a thin film, pocked by the rain: its reflection stays broken; standing water is the clean mirror
          alb *= 1. - mudK * uWetBase * .6; alb = mix(alb, vec3(dot(alb, vec3(.3, .59, .11))) * vec3(1.04, .98, .9), mudK * uWetBase * .5); rough = mix(rough, mix(.38, .2, rutD), mudK * uWetBase);
          alb = mix(alb, alb * .32 + vec3(.012, .011, .009) * (1. - uAsph), pud); rough = mix(rough, .02, pud);   // standing water: dark, a mirror
          // rain rings on the water (two layers of drops), fainter ones in the film; faded out before they alias
          float ring = 0.; vec2 rv = vec2(0.);
          if (uRain > 0. && dist < 30.) {
            for (int k = 0; k < 2; k++) { vec2 rp = p * (3. + float(k) * 1.7) + float(k) * 5.3; vec2 ri = floor(rp), rf = fract(rp) - .5; float rt = fract(uTime * (.9 + .3 * float(k)) + hsh(ri));
              float on = step(hsh(ri + 7.1), .5), rr = smoothstep(.035, 0., abs(length(rf) - rt * .45)) * (1. - rt) * on; rv += rf * rr; ring = max(ring, rr);
              gSplash += (1. - smoothstep(.0, .06, length(rf))) * (1. - smoothstep(.0, .07, rt)) * on; }   // the crown of the drop, a few ms
            rv *= uRain * (1. - smoothstep(6., 18., dist));   // rings are sub-pixel further out: as normals they would only widen the roughness (specular AA) and dull the mirror gSplash *= uRain * soak * (1. - smoothstep(6., 16., dist)) * (1. - uSnowRoad);
          }
          nT = mix(nT, rv * 1.4, pud); nT += rv * film * .6 * (1. - pud);
          nT *= 1. - far * .5;
          vec3 Nb = normalize(mix(Nw, Nw0, pud));   // standing water is level, whatever the rut wall does
          gNW = normalize(Tt * nT.x + Bt * nT.y + Nb * sqrt(max(.06, 1. - dot(nT, nT))));
          gRoadDir = normalize(Bt.xz + 1e-5); gU = u; gV = vRU.y; gHW = hw;
          if (uSnowRoad > .5) gGlint = glint(p, gNW, normalize(cameraPosition - vW), uSunW, mix(.05, .02, r1)) * (1. - smoothstep(10., 18., dist)) * (1. - pud);
          gAlb = alb; gRough = clamp(rough, .02, 1.);
          float hgt = hgtT; gCav = mix(mix(.6, 1., smoothstep(.0, .6, hgt + rutD * .3)), 1., max(film, pud));   // water fills the gaps: no specular occlusion there
          gSpec = mix(mix(.45, 1., rutD) * (1. - uAsph) + uAsph * .9, 1., max(max(uWet * .8, mudK * uWetBase * 1.6), max(pud, film))) * mix(.6, 1., gCav);   // dry crushed rock: little sheen, stone gaps shadow it
          diffuseColor.rgb = gAlb;
          // ragged outer edge: stones and gaps; the verge (terrain ribbon underneath) shows through
          float rag = hw + .12 + (edgeN + .35) * .55 + (vnoise(ruv * 2.3) - .5) * .35 + (ca.r - .5) * .15 + step(0., u * ln.y) * abs(ln.y) * .45 * (1. - uAsph);   // cut corners wear the inside edge wider
          rag = mix(rag, hw + .8 + (vnoise(ruv * 2.3) - .5) * .12, uSnowRoad);   // snow: the bank runs to the ribbon's end (it comes back down to the verge there)
          if (au > rag) discard;
        }`,
        roughnessmap_fragment: 'float roughnessFactor = gRough;',
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(gNW, 0.)).xyz);',
        // reflections: the road is a corridor through the trees, so a reflected ray running along it sees the open
        // sky over the road ahead, which the environment map's treeline ring (sky.js) hides at low angles. Rays
        // within ~15 deg of the road's direction are lifted above the treeline: the wet road / puddles mirror the
        // bright sky toward the road's end, stretched toward the viewer as on real wet roads (no extra pass)
        envmap_physical_pars_fragment: THREE.ShaderChunk.envmap_physical_pars_fragment + ROAD_IBL,
        lights_fragment_maps: THREE.ShaderChunk.lights_fragment_maps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'radiance += roadIBL( geometryViewDir, geometryNormal, material.roughness );'),
        // gSh: berm / bank / stone self-shadow (direct sun only); glints ride on the shadowed sun colour
        aomap_fragment: `reflectedLight.indirectDiffuse *= gCav; reflectedLight.directSpecular *= gSpec * gSh; reflectedLight.directDiffuse *= gSh; reflectedLight.indirectSpecular *= gSpec * gCav;
          reflectedLight.indirectDiffuse += iblIrradiance * RECIPROCAL_PI * .7 * gSplash;   // rain splashes: white water lit by the sky
          #if NUM_DIR_LIGHTS > 0
          reflectedLight.directSpecular += directLight.color * gGlint * gSh;
          #endif`,
      },
    });
    // relief: the profile displaces the ribbon close up (fades out by 60 m, before the coarse LOD 1 ribbon),
    // its slope bends the normal, and four steps toward the sun give the berms' / bank's shadow
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vPrf = vec3(0.); vSunSh = 1.;
      { float dCam = length((modelMatrix * vec4(transformed, 1.)).xyz - cameraPosition), kD = 1. - smoothstep(35., 60., dCam);
        float altW = 1. - clamp(abs(aSf.x - uAltP) * 2., 0., 1.); kD *= mix(1., uAltK, altW);
        if (kD > 0.) {
          float u = aRU.x, v = aRU.y, hw = aSf.y, h0 = prof(u, v, hw);
          vPrf = vec3(h0, (prof(u + .06, v, hw) - h0) / .06, (prof(u, v + .25, hw) - h0) / .25) * kD;
          transformed.y += h0 * kD;
          vec2 sxz = vec2(uSunW.x, uSunW.z); float hl = max(length(sxz), .05), tanE = uSunW.y / hl;
          vec2 sd = vec2(dot(sxz, aLX), dot(sxz, vec2(aLX.y, -aLX.x))) / hl;   // sun across / along the road
          float occ = 0.;
          for (int j = 1; j <= 4; j++) { float t = .1 * float(j * j); occ = max(occ, smoothstep(0., .02, (prof(u + sd.x * t, v + sd.y * t, hw) - h0) - t * tanE)); }
          vSunSh = 1. - occ * .85 * kD;
        } }`);
  };
  m.customProgramCacheKey = () => 'road5' + (lo ? 'q' : 'p');
  return m;
}

// Wind: sway grows with height (h^2); phase from the instance position so trees differ.
const WIND = /* glsl */`
  vec3 ip = vec3(0.); 
  #ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  #endif
  float sw = uWindK * transformed.y * transformed.y;
  float ph = uTime * 1.3 + ip.x * .07 + ip.z * .05;
  transformed.xz += uWind * sw * (sin(ph) * .6 + sin(ph * 2.7 + transformed.y) * .25);
`;
export function foliageMaterial(map, { wind = 0.0012, aShade = true, alphaToCoverage = false, color = 0xffffff } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, alphaToCoverage });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uWindK: { value: wind } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWindK; uniform vec2 uWind;' + (aShade ? 'attribute float aShade; varying float vShade;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND + (aShade ? 'vShade = aShade;' : ''));
    if (aShade) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(.45, 1., vShade);');
    // translucency: sun shining through the needles toward the eye (thin foliage glows when back-lit)
    const d = LOOK.sunDir;
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(${d.x.toFixed(4)}, ${d.y.toFixed(4)}, ${d.z.toFixed(4)}, 0.)).xyz);
        float back = pow(max(dot(V, L), 0.), 4.) * .9 + .12;
        reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * vec3(.9, 1., .55) * back * 1.4 ${aShade ? '* vShade' : ''}; }`);
  };
  m.customProgramCacheKey = () => 'fol' + wind + aShade;
  return m;
}
export function barkMaterial() {
  const b = set('bark');
  const m = new THREE.MeshStandardMaterial({ map: b.diff, normalMap: b.nor, roughnessMap: b.arm, aoMap: null, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uWindK: { value: 0.0012 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWindK; uniform vec2 uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND);
  };
  m.customProgramCacheKey = () => 'bark1';
  return m;
}
export const needles = () => tex('needles', { srgb: true, repeat: false });
