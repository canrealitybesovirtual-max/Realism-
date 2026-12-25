// Materials. All are MeshStandardMaterial extended through onBeforeCompile, so they keep
// three's PBR lighting, shadows, fog and IBL; one program per material kind.
//  terrain: 4 scanned layers by splat weight (vertex attribute), rock layer biplanar,
//           two-scale anti-tiling + macro tint, baked occlusion, road-shoulder gravel,
//           wetness (darker, glossier) and snow cover on up-facing ground.
//  road:    scanned gravel / asphalt / mud / snow with wheel ruts, loose-stone berms at the
//           edges, puddles in the ruts when wet, rain ripples.
//  foliage: scanned needle sprays, alpha test (+ alpha to coverage with MSAA), wind sway.
import * as THREE from 'three';
import { set, tex, ASSET, put, files } from './assets.js';
import { BIOMES } from '../gen/world.js';
import { LOOK } from './look.js';
import { LAMPS } from './lamps.js';
import { SWU, SWARD_GLSL, setSward } from './sward.js';
import { SCRUB, SCRUB_GLSL } from '../gen/scrub.js';
import { racingLine, puddleAt } from '../car/grip.js';

export const U = { uTime: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0.3) },
  uLine: { value: null }, uLineN: { value: new THREE.Vector3(0, 2, 0) },   // racing line (setRoadLine): texture, (samples, DS, row width)
  uPudFill: { value: 0 },   // how full grip.js's puddles are now (src/fx/weather.js, from the soak)
  uCorr: { value: new THREE.Vector4(0.01, 0.012, 0.008, 0) },
  // light on the ground (sky + a share of the sun, / pi: multiply by an albedo for radiance) and the verge's radiance
  // (sky.js): what the car's paint and glass mirror below the horizon (src/car/carModel.js carEnv)
  uGroundE: { value: 0.3 }, uVergeL: { value: new THREE.Vector3(0.03, 0.035, 0.02) },
  // the player's car for the road's reflections (src/car/carModel.js sync): world -> car model frame (ground at y 0), on
  uCarW: { value: new THREE.Matrix4() }, uCarOn: { value: 0 },
  uCarC: { value: new THREE.Vector3(0.36, 0.45, 0.33) },   // its paint's mean albedo (src/ui/turntable.js applyLook), for its reflection in the wet road
  uCarAO: { value: 0 },   // share of its wheels standing on the road (src/fx/fx.js): the road shader darkens under the car itself
  uShT: { value: null }, uShS: { value: 0 },   // the trees' shade past the shadow maps (src/world/treeshade.js), 1 / its size in m; 0: none
  uGrain: { value: 1 },   // the footprint the ground's textures are read with, in pixels: finer in the mirrors' small picture (src/render/mirrors.js)
  uBushT: { value: null } };   // the desert shrubs' card atlas (src/render/veg.js), for those the ground shader draws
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
// the trees' shade on the ground where the shadow maps end (sunOpen, look.js): one tap, and only there
const FAR_SHADE = /* glsl */`uniform sampler2D uShT; uniform float uShS;
float farShade(vec2 xz, float open) { vec2 dx = dFdx(xz) * uShS * .6, dy = dFdy(xz) * uShS * .6; return open * uShS > 0. ? mix(1., textureGrad(uShT, xz * uShS, dx, dy).r, open) : 1.; }
`;
// (look.js) where the ground asks the sun's maps: snow sparkles whichever way it faces, and while a car's lamps are on
// (lamps.js: their front and rear strengths) sunOpen is read for their light too
const sunSees = () => '#define SUN_SEES gGlint > 0. || dot( geometryNormal, directLight.direction ) > 0.'
  + (LAMPS.installed ? Array.from({ length: LAMPS.sets }, (_, s) => ` || hlU[${s * 6}].w + hlU[${s * 6 + 4}].w > 0.`).join('') : '') + '\n';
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
  interstate: ['forrest_ground_03', 'forest_leaves_02', 'turf', 'stony_dirt_path', 'mud_forest', 'brown_mud_rocks_01', 'mossy_rock', 'snow_02'],
  snow: ['forrest_ground_03', 'forest_leaves_02', 'snow_03', 'stony_dirt_path', 'mud_forest', 'snow_03', 'rock_face', 'snow_02'],
  mountain: ['sparse_grass', 'forest_leaves_02', 'turf', 'forest_ground_04', 'mud_forest', 'brown_mud_rocks_01', 'rock_face', 'snow_02'],
  mud: ['brown_mud_02', 'leafy_grass', 'turf', 'stony_dirt_path', 'mud_forest', 'brown_mud_rocks_01', 'mossy_rock', 'snow_02'],
  desert: ['red_sand', 'sandy_gravel_02', 'dry_ground_rocks', 'dry_ground_rocks', 'red_sand', 'rocky_gravel', 'rock_face', 'snow_02'],
};
// tile size (m) per set (tools/build_textures.py --ground writes assets/tex/ground.json; these are the same numbers)
const GTILE = { forrest_ground_03: 2, forest_leaves_02: 3, sparse_grass: 2, stony_dirt_path: 2.17, forest_ground_04: 3.15, mud_forest: 2.35, brown_mud_rocks_01: 1.3, lichen_rock: 2, rock_boulder_dry: 1.8, snow_02: 2, snow_03: 2, turf: 1.3, leafy_grass: 2, brown_mud_02: 1.3, mossy_rock: 3, red_sand: 3, sandy_gravel_02: 2.53, dry_ground_rocks: 4, rock_face: 2.38, rocky_gravel: 1.81 };
// base roughness per slot: litter, moss, grass, soil, ditch mud, stones, rock, snow
const GROUGH = [0.93, 0.86, 0.9, 0.9, 0.74, 0.84, 0.78, 0.55];
// specular strength per slot: litter / moss / grass are not a smooth dielectric interface, their fibres
// and gaps shadow most of the forward sheen (dry); bare soil, stones and rock keep more of it
const GSPEC = [0.3, 0.35, 0.3, 0.5, 0.5, 0.6, 0.8, 0.9];
// how much of each slot is living grass (takes the sward tone)
const GGRASS = { forest: [0, 0, 1, 0, 0, 0, 0, 0], tarmac: [0, 0, 1, 0, 0, 0, 0, 0], interstate: [0, 0, 1, 0, 0, 0, 0, 0], mountain: [0.8, 0, 1, 0.15, 0, 0, 0, 0], mud: [0.15, 0.85, 1, 0, 0, 0, 0, 0], snow: [0, 0, 0, 0, 0, 0, 0, 0], desert: [0, 0, 0, 0, 0, 0, 0, 0] };
// tone of the bare rock (linear albedo) where the scan's own colour is another country's: the scan gives the fractures only
const GROCK = { mountain: [0.235, 0.215, 0.185], snow: [0.225, 0.215, 0.2] };
// stones that stand out of a cut bank (linear albedo, dark and pale)
const GSTONE = { desert: ['.200, .112, .068', '.350, .225, .140'], mud: ['.120, .104, .086', '.255, .230, .195'], rest: ['.175, .158, .134', '.350, .320, .275'] };
const GBASE = new URL('../../assets/tex/', import.meta.url).href;
async function texArray(names, srgb, t) {   // t: the array to fill again (after a lost context)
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
  if (t) t.image.data = data;
  else {
    t = new THREE.DataArrayTexture(data, S, S, imgs.length); t.userData.means = means;
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = ASSET.maxAniso; files.push([[t], () => texArray(names, srgb, t).catch(e => console.warn('ground', e))]);
  }
  t.needsUpdate = true; put([t]); return t;   // on the GPU now, not in the first driven frame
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
  // variance-preserving blend (Heitz & Neyret 2018): the transition keeps the texture's contrast
  // instead of washing out into a visibly smoother band
  float t = smoothstep(.15, .85, f), w0 = 1. - t, w1 = t, k = inversesqrt(w0 * w0 + w1 * w1);
  vec3 mu = uGM[int(id)]; vec4 A0 = vec4(0.), N0 = A0, A1 = A0, N1 = A0;
  if (w0 > .004) { A0 = textureGrad(tGC, vec3(ua, id), Ra * dx, Ra * dy); N0 = textureGrad(tGN, vec3(ua, id), Ra * dx, Ra * dy); }   // a third of the ground lies in one pick only: half the taps there
  if (w1 > .004) { A1 = textureGrad(tGC, vec3(ub, id), Rb * dx, Rb * dy); N1 = textureGrad(tGN, vec3(ub, id), Rb * dx, Rb * dy); }
  col = max(mu + ((A0.rgb - mu) * w0 + (A1.rgb - mu) * w1) * k, 0.);
  nxy = ((N0.xy * 2. - 1.) * Ra * w0 + (N1.xy * 2. - 1.) * Rb * w1) * k; h = clamp(.5 + ((N0.b - .5) * w0 + (N1.b - .5) * w1) * k, 0., 1.);
}
`;

export function terrainMaterial(biome) {
  const B = BIOMES[biome], ids = GSET[biome] || GSET.forest, rs = set(biome === 'desert' ? 'red_sand' : 'scan_gravel');
  const lo = ASSET.q === 'lo', desert = biome === 'desert', CR = desert ? ['1.9', '.60'] : ['2.2', '.70'], STO = GSTONE[biome] || GSTONE.rest; setSward(biome);   // CR: how readily rock breaks out of a slope (gain on 1 - ny, threshold)
  const UG = { tGC: { value: blankArray(110) }, tGN: { value: blankArray(128) }, uGS: { value: ids.map(id => 1 / (GTILE[id] || 2)) }, uGR: { value: GROUGH }, uGP: { value: GSPEC }, uGG: { value: GGRASS[biome] || GGRASS.forest }, uGM: { value: ids.map(() => new THREE.Vector3(0.1, 0.1, 0.1)) }, uGT: { value: ids.map(() => new THREE.Vector3(0.1, 0.1, 0.1)) }, uSnowB: { value: B.snow }, uRoadT: { value: rs.diff }, uSunW: { value: LOOK.sunDir }, tNz: { value: noiseTex() } };
  groundReady = Promise.all([texArray(ids.map(i => `g_${i}_c`), true), texArray(ids.map(i => `g_${i}_n`), false)])
    .then(([c, n]) => { UG.tGC.value = c; UG.tGN.value = n; c.userData.means.forEach((m, i) => { UG.uGM.value[i].copy(m); UG.uGT.value[i].copy(m); });
      if (GROCK[biome]) UG.uGT.value[6].fromArray(GROCK[biome]); else if (!desert) UG.uGT.value[6].multiply(new THREE.Vector3(1.38, 1.27, 1.08)); })   // (the rock scans lean blue; dry stone under a blue sky is neutral to warm)
    .catch(e => console.error('ground textures', e));
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, UG, SWU);
    inject(s, {
      vert: 'attribute vec4 aMat, aMat2; attribute vec3 aAux; varying vec4 vMat, vMat2; varying vec3 vAux; varying vec3 vW; varying vec3 vWN;' + (lo ? 'varying vec3 vTone;' + SWARD_GLSL : ''),
      vMain: 'vMat = aMat; vMat2 = aMat2; vAux = aAux; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);' + (lo ? 'vTone = swardTone(vW.xz, vWN.y);' : ''),   // Quest: the tone's patches are much wider than the vertex spacing
      fPars: `#define GK ${lo ? 2 : 3}
        #define CLN ${desert || !lo ? 3 : 2}   // cells followed at most
        const vec4 CLM = vec4(${desert ? `${SCRUB.cell}, .8, 1.` : '1.05, .42, .75'}, ${desert ? (lo ? SCRUB.far[0] : SCRUB.far[1]) * 0.84 : lo ? '11.' : '34.'});   // upright growth: cell m, radius m, height / radius, distance it takes over from the drawn plants
        ${desert ? '#define DESERT' : ''}
        #define GRN ${desert ? '0.' : '1.'}   // turf and moss grow here
        ${lo ? 'varying vec3 vTone;' : ''}
        uniform highp sampler2DArray tGC, tGN; uniform sampler2D uRoadT, tNz${desert ? ', uBushT' : ''}; uniform float uGS[8], uGR[8], uGP[8], uGG[8]; uniform vec3 uGM[8], uGT[8]; uniform float uWet, uSnow, uSnowB, uRain, uTime, uGrain;
        varying vec4 vMat, vMat2; varying vec3 vAux; varying vec3 vW; varying vec3 vWN; uniform vec3 uSunW;
        ` + sunSees() + FAR_SHADE + `vec3 gAlb; vec3 gNW; float gRough; float gAO; float gSpec; float gWat; float gGlint; float gLeaf; float gSnow; float gSun;` + SWARD_GLSL + SCRUB_GLSL + HEX + `
        // height of the wind-packed snow surface (m): long drifts across the wind, small ripples on them
        float drift(vec2 p, float fine) { vec2 w = vec2(dot(p, vec2(.86, .51)), dot(p, vec2(-.51, .86)));
          w += (vnoise(w * .21) - .5) * 3.; float a = vnoise(w * vec2(.34, .12)), b = vnoise(w * vec2(1.15, .38) + 7.);
          return a * .34 + b * .075 + (fine > 0. ? vnoise(w * vec2(5.2, 2.1)) * .011 * fine : 0.); }
        // snow sparkle: ice facets that mirror the sun into the eye, always 1-2 px wide (world-fixed cells, octave by pixel size)
        float sparkle(vec2 p, vec3 N, vec3 V, vec3 L, float px) { vec2 ci = mod(floor(p * exp2(-floor(log2(max(px, .0005))))), 1021.);
          return step(.7, swH(ci)) * pow(max(dot(normalize(N + (vec3(swH(ci + 17.3), swH(ci + 41.9), swH(ci + 5.1)) - .5) * .9), normalize(L + V)), 0.), 1400.) * 12.; }
        // What stands on open ground past the drawn plants, at its real size and upright: the view ray is followed from the
        // ground point back toward the eye through a grid of CLM.x cells with one plant in each, so things keep
        // their height at a low angle where a flat texture would shorten to streaks. r: ray in x / height over the slope / z
        // per horizontal metre. Nothing is taller than the ray climbs within the cells it visits (else its top is cut flat).
        ${desert ? `
        // desert shrubs past the drawn ones: the cell's plant (scrub.js) as the same card, leaning back a little for an eye
        // above it. Out: colour x cover, cover; hn: outside of the crown
        vec4 bushes(vec2 p, vec3 r, float dens, float px, out vec3 hn) {
          vec4 o = vec4(0.), kd; hn = vec3(0.); vec2 sz, q = p / CLM.x, i = floor(q), sg = vec2(r.x < 0. ? -1. : 1., r.z < 0. ? -1. : 1.);
          vec2 inv = 1. / max(abs(r.xz), vec2(1e-4)), tm = (.5 + sg * (.5 - fract(q))) * inv * CLM.x;   // m along the ray to the next x / z wall
          float k1 = .5 * r.y, kh = r.y * sqrt(1. + k1 * k1) / (1. + k1 * r.y), top = r.y * CLM.x * float(CLN - 1) * .75;
          for (int k = 0; k < CLN; k++) {
            vec4 b = scrubBush(i, dens, kd, sz);
            if (b.z > .1) { vec2 d = p - (i + b.xy) * CLM.x; sz *= b.z * vec2(1.08, 1.06); sz.y = min(sz.y, max(top, .3 * sz.y));
              float x = (d.x * r.z - d.y * r.x) / sz.x, y = -dot(d, r.xz) * kh / sz.y;
              if (abs(x) < 1. && y > -.03 && y < 1.) {
                vec4 c = textureLod(uBushT, scrubFar(kd.x, b.w, vec2(.5 + .5 * x, y)), log2(max(px / sz.x * 128., 1.)) - .5);
                float a = clamp((c.a - .1) * 2., 0., 1.);
                o = mix(o, vec4(scrubTone(c.rgb, kd.x, b.w) * .65, 1.), a);
                hn = mix(hn, vec3(.8 * x * r.z + r.x * .15, .55 + .45 * y, r.z * .15 - .8 * x * r.x), a); } }
            if (min(tm.x, tm.y) * r.y > 1.8) break;   // over the tallest
            if (tm.x < tm.y) { i.x += sg.x; tm.x += inv.x * CLM.x; } else { i.y += sg.y; tm.y += inv.y * CLM.x; } }
          return o; }
        // the shade they throw: from the foot away from the sun, narrower and paler toward its end (L: toward the sun, m per
        // m of height); ft: way from the foot of the plant in this cell in its radii, z: how much of it stands there
        float bushShade(vec2 p, vec2 L, float dens, out vec3 ft) {
          float s = 0.; ft = vec3(9., 9., 0.); vec4 kd; vec2 sz, q = p / CLM.x, i = floor(q), sg = vec2(L.x < 0. ? -1. : 1., L.y < 0. ? -1. : 1.), inv = 1. / max(abs(L), vec2(1e-3)), tm = (.5 + sg * (.5 - fract(q))) * inv;
          for (int k = 0; k < 2; k++) {
            vec4 b = scrubBush(i, dens, kd, sz);
            if (b.z > .1) { sz *= b.z; vec2 d = p - (i + b.xy) * CLM.x; float t = clamp(-dot(d, L) / (dot(L, L) * sz.y + 1e-4), 0., 1.); if (k == 0) ft = vec3(d / sz.x, b.z);
              s = max(s, (1. - .5 * t) * (kd.x < 1.5 ? kd.x < .5 ? .7 : .3 : 1.) * smoothstep(1.1, .4, length(d + L * sz.y * t) / (sz.x * (1. - .4 * t)))); }   // creosote and dead twigs let more light through
            if (tm.x < tm.y) { i.x += sg.x; tm.x += inv.x; } else { i.y += sg.y; tm.y += inv.y; } }
          return s; }` : ''}
        // tussocks, and the stones in a cut bank: a dome in each cell (Donnelly-style relief tracing with a dome per cell instead of a height
        // map). p, r, L in any plane (the map, or the face of a slope): y is the height over it. G: cell m, radius m, height /
        // radius, contact shade; n cells are walked (what stands higher than they reach is drawn lower). Out: x how deep inside the outline (stones: pixels x .5), y height on the dome 0..1, z contact
        // shade on the ground, w the cell's own hash; hn: normal
        vec4 clutter(vec2 p, vec3 r, vec2 L, float dens, float px, vec4 G, bool stone, int n, out vec3 hn, out vec2 hp) {
          vec4 o = vec4(0., 0., 1., 0.); hn = vec3(0., 1., 0.); hp = p; vec2 q = p / G.x, i = floor(q), sg = vec2(r.x < 0. ? -1. : 1., r.z < 0. ? -1. : 1.);
          vec2 inv = 1. / max(abs(r.xz), vec2(1e-4)), tm = (.5 + sg * (.5 - fract(q))) * inv; float top = r.y * G.x * float(n - 1) * .8;
          for (int k = 0; k < n; k++) {
            vec4 b = groundBush(i, dens);
            if (b.z > 0.) { vec2 d = p - (i + b.xy) * G.x; float rr = stone ? min(b.z * b.z * G.y, .25 * G.x) : b.z * G.y, hh = rr * G.z * (.75 + .5 * b.w); hh = min(hh, max(top, .3 * hh));
              vec2 e = d + L * hh * .55; o.z = min(o.z, 1. - G.w * smoothstep(1.25, .45, length(e) / rr));
              vec3 dn = vec3(d / rr, 0.).xzy, rn = vec3(r.xz / rr, r.y / hh).xzy, bn = vec3(0.); float tb = 1e3, ta = -1e3;
              // a broken stone is a tilted block with its corners rounded off: the ray leaves the nearer of block and ellipsoid
              if (stone) { vec3 a = vec3(b.w * 43., b.x * 31., b.y * 37.), c = cos(a), s = sin(a) * vec3(1., .28, .28); mat3 R = mat3(c.x, s.y, s.x, -s.x * s.z, c.y, c.x * s.z, -s.x, -s.z, c.x);
                vec3 k = 1. / (R * rn + 1e-4), u = -(R * dn) * k, w = abs(k) * vec3(.80, .52 + .3 * b.w, .5 + .35 * b.x), f = u + w, g = u - w; tb = min(f.x, min(f.y, f.z)); ta = max(g.x, max(g.y, g.z)); bn = normalize((step(f, vec3(tb)) * sign(k)) * R); }
              float A = dot(rn, rn), Bq = dot(dn, rn), D = Bq * Bq - A * (dot(dn, dn) - 1.), t = (-Bq + sqrt(max(D, 0.))) / A;
              if (D > 0. && t > 0. && tb > max(ta, 0.)) { vec3 h = dn + rn * min(t, tb); float c = D / A * (stone ? rr / px * .5 : clamp(sqrt(D / A) * rr / px, 0., 1.));
                hp = h.xz * rr + h.y * hh * vec2(.35, .3) + b.xy * 7.;
                if (stone) { c = min(c, (tb - max(ta, 0.)) * sqrt(A) * rr / px); h = tb < t ? normalize(mix(h, bn, .85)) : h; h.y = max(h.y, .12); }   // (stuck in the soil: no undercut to see)
                o.x = max(o.x, c); o.y = max(h.y, 0.); o.w = b.w; hn = normalize(vec3(h.x, h.y * rr / hh, h.z)); } }
            if (tm.x < tm.y) { i.x += sg.x; tm.x += inv.x; } else { i.y += sg.y; tm.y += inv.y; } }
          return o; }`,
      frag: {
        map_fragment: `{
          float dist = length(vW - cameraPosition);
          vec3 Ng = normalize(vWN); vec2 p = vec2(vW.x, -vW.z);   // (u, v) = (+x, -z): right-handed with +y up
          // derivatives up front (uniform control flow)
          vec2 pdx = dFdx(p) * uGrain, pdy = dFdy(p) * uGrain; float px = length(pdx) + length(pdy), pw = min(length(pdx), length(pdy));   // m per pixel: every noise below fades out before it gets smaller than a pixel
          // noise of the place: one tap holds four independent fields with mips, so each fades to its mean by itself where
          // it would get smaller than a pixel. nA: 15-30 m, nB: 1-3 m, nC: 15-50 cm, nD: 5-16 cm (all with their finer octaves)
          vec4 nA = texture2D(tNz, p / 143. + vnoise(p / 190.) * .5), nB = texture2D(tNz, vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6) / 13.7), nC, nD;
          // Slopes (past ~30 deg, a ragged border) take their scans and fine noise on a plane tilted 45 deg that faces the
          // slope's own way, to the nearest eighth of a turn: within ~10 % true to size in every direction from 25 to 65 deg
          // and up to ~30 % off beyond. Laid from above or straight from the side everything there runs down the hill in streaks.
          float st = 1. - Ng.y; vec3 dWx = dFdx(vW) * uGrain, dWy = dFdy(vW) * uGrain; bool stp = st + (nB.r - .5) * .08 > .13;
          vec2 nh = normalize(Ng.xz + (nB.ga - .5) * .2 * st + vec2(1e-5, 0.)), sd = abs(nh.x) > .924 ? vec2(sign(nh.x), 0.) : abs(nh.y) > .924 ? vec2(0., sign(nh.y)) : sign(nh) * .70711, su = vec2(sd.y, -sd.x);
          vec2 pr = vec2(dot(vW.xz, su), (vW.y - dot(vW.xz, sd)) * .70711), prdx = vec2(dot(dWx.xz, su), (dWx.y - dot(dWx.xz, sd)) * .70711), prdy = vec2(dot(dWy.xz, su), (dWy.y - dot(dWy.xz, sd)) * .70711);
          vec2 ps = stp ? pr : p, psx = stp ? prdx : pdx, psy = stp ? prdy : pdy;
          // (the two finest scales pick their mip between the short and the long side of the pixel's footprint: by the long
          // side alone, short grass 10 m ahead is blurred to felt)
          { vec2 pc = vec2(ps.x * .96 - ps.y * .28, ps.y * .96 + ps.x * .28); float pl = max(length(psx), length(psy)), pm = max(min(length(psx), length(psy)), pl * .3) * 256.;
            nC = textureLod(tNz, pc / 2.3, log2(max(pm / 2.3, 1.))); nD = textureLod(tNz, pc.yx / .83 + .37, log2(max(pm / .83, 1.))); }
          float W[8]; W[0] = vMat.x; W[1] = vMat.y; W[2] = vMat.z; W[3] = vMat.w; W[4] = vMat2.x; W[5] = vMat2.y; W[6] = vMat2.z; W[7] = vMat2.w;
          // What a slope is made of, decided per pixel (the baked weights are 2-16 m apart): rock breaks out of steep ground
          // in ribs, stones lie in an apron around it, soil shows where turf cannot hold (from ~28 deg, on the fresh
          // cut bank beside the road earlier). Every border is frayed at the size of clods and tufts (fr), so turf ends in
          // scattered pieces, not on a painted line. Nothing here moves the ground: it is as solid as it looks
          float offR = smoothstep(1.2, 3.5, vAux.x), fr = (nC.r - .5) * .11 + (nD.r - .5) * .07, c0 = st * ${CR[0]} + (nA.r - .5) * .85 + (nB.r - .5) * .30 + fr * .9 - ${CR[1]};
          float crag = smoothstep(0., .04, c0) * offR, scree = smoothstep(-.17, -.02, c0) * (1. - crag) * smoothstep(.07, .13, st) * offR;
          // the baked occlusion tells the lip of a bank (convex, above .92) from its foot (hollow, below)
          float lip = smoothstep(.93, .97, vAux.y), foot = smoothstep(.92, .87, vAux.y) * smoothstep(17., 9., vAux.x) * smoothstep(.04, .1, st) * offR;
          float e0 = st + .07 * smoothstep(17., 5., vAux.x) + (nB.g - .5) * .14 + (nA.g - .5) * .20 - .16 * smoothstep(.55, .72, nB.b * .55 + nA.a * .45) - .17;   // (islands of turf hold on)
          float raw = smoothstep(-.02, .025, e0 + fr) * offR * smoothstep(.02, .07, st), soilB = smoothstep(-.02, .05, e0) * offR * (1. - crag);
${desert ? `          vec3 gnd = scrubGround(vW.xz); float away = smoothstep(5.8, 10., vAux.x);   // pans and washes ask for near level ground and end before the verge ribbon (chunk.js VERGE_R): its normals differ from the grid's by a few degrees, and a pan broke off along that line
          gnd.x = away * smoothstep(1., .35, (gnd.x + (nB.g - .5) * .03) / .026) * smoothstep(.38, .6, nA.r) * (1. - smoothstep(.012, .04, st));   // the bed of a wash, its banks, room for plants; frayed, only where the ground is near level, and broken off along its way: whole contour lines of the noise close into loops
          float lag = smoothstep(.42, .66, nA.a * .7 + nB.r * .3) * (1. - gnd.x);   // desert pavement: what the wind left of the soil, stones
` : ''}          { float veg = (1. - raw * .92) * (1. - scree * .7) * (1. - crag); W[0] *= veg; W[1] *= veg; W[2] *= veg; W[3] = (W[3] + raw * (1. - scree * .6)) * (1. - crag); W[5] = (W[5] + scree * (.5 + nB.b) + foot * raw * nB.a) * (1. - crag); W[4] *= 1. - crag; W[6] = max(W[6], crag);
            ${desert ? 'W[5] += .5 * lag * (1. - gnd.x); W[0] += 1.2 * gnd.x; W[2] *= 1. - .8 * gnd.x;\n            ' : ''}W[4] *= .3 + 1.4 * (nB.r * .5 + nC.b * .5); W[5] *= .3 + 1.4 * (nB.a * .5 + nC.r * .5);   // ditch silt and stones lie in patches: the baked weights alone meet along a straight line
            float ed = (1. - smoothstep(.7, 2.3, vAux.x + (nB.g - .5) * 1.5 + (nC.r - .5) * .7)) * ${desert ? '0.' : '1.'}; W[2] *= 1. - .72 * ed; W[3] += .55 * ed * (1. - uSnowB); W[5] += .22 * ed; }   // turf breaks up into soil and grit toward the road
          // the K heaviest of the 8 layer weights
          vec3 tone = ${lo ? 'vTone' : 'swardTone(vW.xz, Ng.y)'};
${desert ? '' : `          // forest floor: where trees stand over the ground (the shade baked by chunk.js groundAttr, without the ditch's own)
          // the living tone is no lawn but needle duff and moss in patches, with a ragged border; beyond the range of the
          // brush and bilberry (veg.js) it takes their dark green too, so the wood keeps its depth to the horizon mesh
          float m3 = vnoise(p / 6.3), m0 = vnoise(p * .55), fl0 = smoothstep(.87, .71, vAux.y + .2 * vAux.z) * smoothstep(2., 7., vAux.x), wood = smoothstep(.2, .55, (W[0] + W[1]) / max(W[0] + W[1] + W[2], .01));
          // in a wood the finer noise frays the border only; a few trees in a meadow (wood: the forest mask in the baked weights) let grass through all over their floor, or they stand on clean brown ovals
          float duff = smoothstep(.15, .85, fl0 * mix(.58, 1., wood) + (m3 - .5) * .4 * mix(fl0, 1., wood) + ((m0 - .5) * 1.6 + (nB.a - .5) * 2.4 + fr * 9.) * fl0 * (1. - fl0 * mix(.3, 1., wood)));
          tone = mix(tone, mix(mix(vec3(.088, .066, .040), vec3(.056, .074, .024), smoothstep(.42, .58, m0 * .45 + m3 * .3 + nC.b * .25)), vec3(.046, .058, .024), .45 * smoothstep(45., 110., dist)), duff);
          { float f = duff * smoothstep(-.05, .2, duff - .5 + (nC.g - .5) * 1.6 + (nD.b - .5) * 1.4); W[1] += W[2] * f; W[2] *= 1. - f; }   // no lawn there: the scan with twigs, cones and moss; the last turf stands in tufts
`}          int id[3]; float bw[3]; id[0] = 0; id[1] = 0; id[2] = 0; bw[0] = -1.; bw[1] = -1.; bw[2] = -1.;
          vec3 mW = vec3(0.); float gW = 0., wS = 1e-4;   // weighted mean colour and grass share of all layers
          for (int i = 0; i < 8; i++) { float x = W[i]; mW += x * mix(uGT[i], tone, uGG[i]); gW += x * uGG[i]; wS += x;
            if (x > bw[0]) { bw[2] = bw[1]; id[2] = id[1]; bw[1] = bw[0]; id[1] = id[0]; bw[0] = x; id[0] = i; }
            else if (x > bw[1]) { bw[2] = bw[1]; id[2] = id[1]; bw[1] = x; id[1] = i; }
            else if (x > bw[2]) { bw[2] = x; id[2] = i; } }
          mW /= wS; gW /= wS;
          int K = dist > 160. ? 1 : GK;
          vec3 cl[3]; vec2 nl[3]; float hl[3]; vec3 bl = vec3(0.);
          for (int k = 0; k < GK; k++) {
            if (k >= K || bw[k] <= .02) { cl[k] = vec3(0.); nl[k] = vec2(0.); hl[k] = 0.; continue; }
            float sc = uGS[id[k]];
            antiTile(float(id[k]), ps * sc, psx * sc, psy * sc, cl[k], nl[k], hl[k]);
            bl[k] = bw[k];
          }
          // height blend: the higher (stone, tuft) wins near the transition
          vec3 hb = bl + vec3(hl[0], hl[1], hl[2]) * .35 * step(.001, bl); float mx = max(hb.x, max(hb.y, hb.z));
          vec3 bb = max(hb - (mx - .3), 0.) * step(.001, bl); bb /= max(bb.x + bb.y + bb.z, 1e-5);
          // colour: each layer's scan as a ratio to its own mean (grass: its light and dark only) on the layer's tone;
          // with distance the tone is the mean of all layers
          // seen along the ground every flat blotch of turf shortens to a brush stroke: there its scan and patches lose contrast
          // (flt). Never soil and rock: without their grain a bank is a smooth half pipe; what stands on it is drawn upright below
          float graz = 1. - max(dot(Ng, normalize(cameraPosition - vW)), 0.), flt = 1. - .8 * smoothstep(.5, .88, graz) * smoothstep(4., 16., dist) * mix(.4, 1., smoothstep(.03, .1, st));
          float farT = smoothstep(18., 95., dist); vec3 alb = vec3(0.), nW = vec3(0.);   // nW: relief of slopes, world space
          for (int k = 0; k < GK; k++) { if (bb[k] <= 0.) continue;
            float g = uGG[id[k]]; vec3 mu = max(uGM[id[k]], vec3(.004)), r = cl[k] / mu;
            r = mix(r, vec3(dot(r, vec3(.3, .59, .11))), g * .5);
            alb += bb[k] * mix(vec3(1.), clamp(r, .34, 2.2), (1. - .15 * g) * (.2 + .8 * mix(1., flt, g${desert ? '' : ' * (1. - duff)'}))) * mix(mix(uGT[id[k]], tone, ${desert ? 'g' : 'max(g, id[k] < 2 ? .6 * duff : 0.)'}), mW, farT); }
          vec2 nT = nl[0] * bb.x + nl[1] * bb.y + nl[2] * bb.z; float hgt = hl[0] * bb.x + hl[1] * bb.y + hl[2] * bb.z;
          float rough = uGR[id[0]] * bb.x + uGR[id[1]] * bb.y + uGR[id[2]] * bb.z, spec = uGP[id[0]] * bb.x + uGP[id[1]] * bb.y + uGP[id[2]] * bb.z;
          float rockW = (id[0] == 6 ? bb.x : 0.) + (id[1] == 6 ? bb.y : 0.) + (id[2] == 6 ? bb.z : 0.);
          float gs = mix(uGG[id[0]] * bb.x + uGG[id[1]] * bb.y + uGG[id[2]] * bb.z, gW, farT) * (1. - rockW)${desert ? '' : ' * (1. - .75 * duff)'}; gLeaf = gs;
          // detail normal close up (fine grain of the dominant set at 3.7x)
          float near = 1. - smoothstep(4., 14., dist);
          if (near > 0.) { float ds = uGS[id[0]] * 3.7; vec4 dn = textureGrad(tGN, vec3(ps * ds, float(id[0])), psx * ds, psy * ds); nT += (dn.xy * 2. - 1.) * .45 * near * (1. - rockW); }
          // hummocks and lumps (fewer broad swells on a slope: seen along it they run together into folds), clods on bare soil
          // (small: the sun often only grazes a bank, and there every wider swell turns into a black blotch)
          float clod = soilB * (1. - gs);
          nT += ((nB.ga - .5) * mix(.34, .16, smoothstep(.08, .2, st)) + (nC.ga - .5) * mix(mix(.35, .22, clod), .38, gs) + (nD.ga - .5) * max(.42 * gs, .3 * clod)) * (1. - rockW);
          nT *= mix(1., .4 + .6 * flt, gs);
          vec3 Tc = normalize(vec3(Ng.z, 0., -Ng.x) + vec3(1e-4, 0., 0.));   // along the contour
          float soil = (1. - gs) * (1. - rockW)${desert ? '' : ' * (1. - .6 * duff)'};
          float led = max(rockW, .8 * clod * smoothstep(.17, .24, st) * smoothstep(.46, .58, nB.b * .6 + nA.a * .4));   // on soil in stretches: old slumps
          if (led > .05) {   // ledges 1-2 m high, broken along their length: the top catches the light, the overhung foot is dark, blocks between upright joints face their own way
            float by = (vW.y + dot(p, vec2(.13, .08)) + (nA.g - .5) * 2.6 + (nB.a - .5) * .9 + (nC.g - .5) * .25) / 1.7, bi = floor(by), bf = by - bi, bw2 = clamp(length(vec2(dWx.y, dWy.y)) / 1.7 * 1.5, .03, 1.), bv = 1. - smoothstep(.25, .8, bw2);
            float hv = swH(vec2(bi, 7.)), top = smoothstep(.6 + .3 * hv, .64 + .3 * hv + bw2, bf + (nC.r - .5) * .3) * smoothstep(.4, .55, nB.b * .5 + nC.g * .15 + nA.a * .35), ft = (1. - smoothstep(.0, .05 + .14 * hv + bw2, bf)) * smoothstep(.3, .5, nB.r * .6 + nA.b * .4), jx = pr.x / 2.3 + swH(vec2(bi, 3.)) * 9. + (nB.r - .5) * .6 + (nC.b - .5) * .12, jf = abs(fract(jx) - .5), jw = clamp(length(vec2(prdx.x, prdy.x)) / 2.3, .02, 1.), jt = smoothstep(.485 - jw, .5, jf) * (1. - smoothstep(.2, .6, jw)) * rockW;
            float bh = swH(vec2(bi, floor(jx + .5)));
            bv *= 1. - .6 * smoothstep(.8, .97, graz);   // (seen along the bank they run together into combed streaks)
            nW += (vec3(0., 1., 0.) * (top * .7 - .25) + Tc * (bh - .5) * .6 * rockW) * bv * led;
            alb *= mix(1., mix(1., .88 + .24 * bh, rockW) * (1. - .5 * ft) * (1. - .45 * jt), bv * led);
            alb = mix(alb, tone * mix(.85, .6, rockW), max(top * .5 * smoothstep(.5, .62, nB.b), .6 * rockW * smoothstep(.72, .84, nB.b * .5 + nA.a * .5)) * smoothstep(.3, .75, nC.g * .6 + nD.b * .4) * mix(.6, 1., bv) * led * GRN); }   // turf and moss in tufts on the ledges
          if (clod > .02) {   // a cut bank: clods and fresh slips, the dark topsoil under the turf's edge, damp at the foot
            float slip = nB.b * .7 + nA.g * .3 + fr * .7;
            alb *= mix(vec3(1.), mix(.8, 1.18, nC.b * .3 + nD.b * .7) * mix(vec3(1.), vec3(1.26, 1.18, 1.04), smoothstep(.62, .66, slip)) * (1. - .25 * smoothstep(.55, .61, slip) * (1. - smoothstep(.61, .65, slip))), clod);
            float under = smoothstep(-.015, .005, e0 + fr) * (1. - smoothstep(.005, .03, e0 + fr)) * mix(.35, 1., lip); alb = mix(alb, uSwSoil * (.2 + .5 * hgt), .75 * under * clod * GRN); alb *= 1. - .3 * foot * nA.b * clod; }
          // grazed turf, short and even, with patches (3-30 m) of rank grass left standing: tussocks, darker gaps, straw on top
          float rank = smoothstep(.47, .62, nB.r * .4 + nA.b * .6 + fr * .7);
          if (gs > .02) {   // sward: tufts with shaded gaps; on slopes the thin treads grazing animals leave along the contour
            float tu = .5 + ((nC.r - .5) * .35 + (nB.b - .5) * .3) * mix(.55, 1., rank) + (nD.r - .5) * mix(.4, .6, rank) + (hgt - .5) * .5;   // (mostly at the size of the blades: wider blotches alone look out of focus)
            alb *= mix(vec3(1.), mix(mix(vec3(.80, .90, .86), vec3(1.13, 1.06, .94), smoothstep(.25, .75, nA.a * .6 + nB.a * .4)), vec3(1.06, .98, .84), rank * .75), gs);
            float ty = vW.y / .7 + nA.r * 1.5 + nB.r * .5, tw = clamp(length(vec2(dWx.y, dWy.y)) / .62, .04, 1.), tr = 1. - smoothstep(.10, .16 + tw, abs(fract(ty) - .5)), tk = smoothstep(.05, .1, st) * smoothstep(.45, .7, nA.a) * smoothstep(.3, .6, nB.g) * (1. - smoothstep(.25, .6, tw)) * gs;
            alb = mix(alb, uSwSoil * (.35 + .9 * hgt), gs * .5 * flt * smoothstep(.62, .8, nD.b * .6 + nC.b * .4)); alb *= mix(1., mix(.62, 1.36, .5 + (tu - .5) * flt) * mix(.94, 1.06, graz), gs); alb = mix(alb, mix(alb * .85, uSwSoil * 1.1, .5 * tr), tk * .5); nW.y += tr * tk * .3;
            // between the drawn plants: thatch, the scan's own blades dead and in the shade of the living ones, not a lawn
            float btw = gs * (1. - smoothstep(16., 45., dist)); alb = mix(alb, dot(alb, vec3(.3, .59, .11)) * vec3(1.18, .96, .56), .75 * btw * mix(.5, smoothstep(.36, .56, nD.b * .25 + nC.g * .2 + hgt * .55), flt)) * (1. - .22 * btw); gLeaf *= 1. - .6 * btw;
            float bare = smoothstep(.70, .76, nB.a * .55 + nA.r * .45 + .06 * lip + fr * .6) * gs; alb = mix(alb, uSwSoil * (.55 + .9 * hgt), bare * .75); gLeaf *= 1. - bare; }
${desert ? '' : `          if (duff > .02) { float li = nD.g * .5 + nC.b * .3 + hgt * .2; alb *= mix(1., mix(.5, 1.5, li), duff * (1. - gs) * (1. - rockW)); nT += (nD.ba - .5) * .4 * duff * (1. - gs); }   // needles, cones and twigs: light bits over dark holes
`}
          #ifdef DESERT
          { // ochre / red field (170, 37, 8 m), gravel lag, clay pans, washes
            float L = dot(alb, vec3(.3, .59, .11)) / max(dot(mix(uGM[id[0]], mW, farT), vec3(.3, .59, .11)), .01);
            vec3 fl = tone * clamp(L, .45, 1.8); fl = mix(fl, fl * mix(vec3(.88, .88, .90), vec3(.60, .57, .59), smoothstep(.44, .70, nD.b * .6 + nC.g * .4)), lag * .7);   // pavement: dark varnished gravel, closer in some spots than in others
            float pan = smoothstep(.60, .80, nA.b + (nC.g - .5) * .16) * smoothstep(.98, .997, Ng.y) * away * (1. - lag); fl = mix(fl, vec3(.36, .245, .16) * clamp(L, .45, 1.5), pan * .8);   // pale clay pans
            fl = mix(fl, vec3(.37, .265, .175) * clamp(L, .7, 1.4) * (.86 + .28 * nC.r), gnd.x * .7); fl *= 1. - .12 * gnd.y * smoothstep(.4, .6, nB.g);   // washed sand, coarser banks
            // stones of 4-9 cm on it, at most one in 45 cm, the way low domes show from the side: one behind the other, not flat streaks
            float se = pw / .45, son = 1. - smoothstep(.05, .13, se);
            if (son > 0.) { vec2 g = vW.xz / .45, gi = floor(g); uint sh = cellHash(ivec2(gi) + 4711); vec4 r = vec4(sh & 255u, (sh >> 8) & 255u, (sh >> 16) & 255u, sh >> 24) / 255.;
              if (r.z < (.10 + .42 * lag + .2 * gnd.y + .12 * smoothstep(.02, .08, st)) * offR) {
                vec3 V = normalize(cameraPosition - vW); vec2 v = normalize(V.xz + 1e-4), e = g - gi - .5 - (r.xy - .5) * .5; float rr = mix(.05, .19, r.w * r.w * r.w), hid = min(.2, rr * .5 * length(V.xz) / max(dot(V, Ng), .05)), hl = rr + hid * .5;
                float a = dot(e, vec2(v.y, -v.x)) / rr, b = -(dot(e, v) + hid * .5) / hl, t = fract(r.w * 13.3) * 1.05; vec2 f = vec2(abs(a * cos(t) + b * sin(t)), abs(b * cos(t) - a * sin(t))); f.y = f.x * .5 + f.y * .87; float k = max(f.x, f.y) * 1.08 + (nD.r - .5) * .4, c = (1. - smoothstep(1. - 1.5 * se / rr, 1., k)) * son;   // broken, six-sided
                vec2 sc = (e + normalize(uSunW.xz + 1e-4) * rr * .5) / rr; fl *= 1. - .5 * son * (1. - c) * smoothstep(1.3, .5, dot(sc, sc));   // its shade
                fl = mix(fl, mix(mix(tone * .45, vec3(.12, .085, .066), lag), vec3(.30, .23, .165), step(.78, fract(r.w * 7.7))) * (f.x > f.y ? 1.12 : .86) * (.75 + .5 * nD.b), c);
                nT *= 1. - c; nW += (vec3(v.y * a - v.x * b * .7, 0., -v.x * a - v.y * b * .7) + vec3(0., .3, 0.)) * c * .8; } }
            fl = mix(fl, textureLod(uRoadT, p * .37, 5.).rgb * vec3(${dirtOf(biome).far}) * clamp(L, .6, 1.5), .9 * smoothstep(3.4, .1, vAux.x + (nB.g - .5) * 1.7 + (nC.r - .5) * .8 - hgt * .5));   // the road's own sand, in the tone the road has, thrown over the shoulder: thins out between the stones
            alb = mix(alb, fl, (1. - rockW) * .88);
            vec3 rk = mix(vec3(.150, .082, .050), vec3(.215, .128, .080), smoothstep(.35, .65, fract(vW.y / 3.1 + nA.g * 1.4)));   // sandstone beds
            alb = mix(alb, rk * clamp(L, .5, 1.6), rockW * .7); }
          #endif
          // upright growth past the drawn plants
          float cAO = 1.; gSun = 1.;
          { vec3 V = normalize(cameraPosition - vW), hn, rv = vec3(V.x, max(dot(V, Ng), .02) / Ng.y, V.z) / max(length(V.xz), .05); vec2 Ls = uSunW.xz / max(uSunW.y, .25); Ls *= min(1., 1.8 / max(length(Ls), .01));
${desert ? `            float fo = 1. - smoothstep(.35, 1.1, pw / CLM.y), dn = gnd.z * (1. - crag) * smoothstep(3., 6., vAux.x) * (1. - smoothstep(.12, .3, st)), cf = smoothstep(CLM.w, CLM.w * 1.19, dist) * fo;
            alb *= 1. - .12 * min(dn, 1.) * (1. - fo);
            if (dn * fo > .02) { vec3 ft; float sh = bushShade(vW.xz, Ls, dn, ft) * fo, fd = length(ft.xy); gSun = 1. - .68 * sh; cAO = 1. - .35 * sh;
              if (ft.z > 0. && fd < 1.6) {   // at the foot: litter and the little mound of sand it has caught
                alb = mix(alb, dot(alb, vec3(.3, .59, .11)) * vec3(1.0, .78, .56), ft.z * smoothstep(1.2, .3, fd + (nD.g - .5) * .8) * .8 * fo); nW.xz += ft.xy * ft.z * smoothstep(1.6, .9, fd) * .35 * fo; cAO *= 1. - .3 * ft.z * fo * smoothstep(.9, .2, fd); }
              if (cf > .01) { vec4 c = bushes(vW.xz, rv, dn, pw, hn); float cv = c.a * cf;
                if (cv > .004) { alb = mix(alb, c.rgb / c.a, cv); nT *= 1. - cv; nW = mix(nW, (normalize(hn) - Ng) * .7, cv); hgt = mix(hgt, .6, cv); gLeaf = mix(gLeaf, .5, cv); gSun = mix(gSun, 1., cv); cAO = mix(cAO, 1., cv); } } }`
: `            // tussocks on the sward (on a slope only while the eye looks into it: along it they merge into strokes)
            // and hand-high tufts on the short turf between them, from ~12 m on: seen along the ground its scan is only a blur there (nearer they show as the domes they are; PC only: ~5 % of the frame)
            bool low = ${lo ? 'false' : 'rank < .5'}; vec4 G = low ? vec4(.46, .17, .85, .3) : vec4(CLM.xyz, .3);
            float dn = (low ? .6 : .05 + rank) * gs * smoothstep(2., 6., vAux.x) * (1. - smoothstep(.2, .34, st)), cf = (low ? smoothstep(10., 15., dist) : smoothstep(CLM.w, CLM.w * 1.7, dist)) * (1. - smoothstep(.35, 1.1, pw / G.y)) * mix(1., smoothstep(.1, .35, rv.y), smoothstep(.04, .12, st));
            int cn = low ? CLN + 1 : CLN; cf *= smoothstep(1., 3., min(G.y * G.z, rv.y * G.x * float(cn - 1) * .8) / pw);   // under two pixels high they are dashes, not grass`}
            ${desert ? 'int cn;' : ''}
            // stones and clods that stand out of bare slopes, 5-40 cm, lying on the slope's own plane: stones in clusters and at its foot
            float sP = clamp(smoothstep(.46, .60, nB.a * .55 + nA.b * .45) + .6 * foot + .3 * scree, 0., 1.), dS = stp ? soilB * (.42 + .4 * sP) * (1. - smoothstep(.35, 1.1, pw / .16)) : 0.;
            vec2 hp;${desert ? ' vec4 G;' : ''}
            vec2 q = vW.xz + sin(vW.zx * vec2(.093, .071)) * 2.;   // bent rows: no grid to be seen from above
            bool sto = dS > .02; vec3 aU = vec3(su.x, 0., su.y), aN = vec3(sd.x, 1., sd.y) * .70711, aV = vec3(-sd.x, 1., -sd.y) * .70711;
            if (sto) { cn = CLN; q = pr + sin(pr.yx * vec2(.83, .61)) * .5; dn = dS; cf = 1.; G = vec4(.62, .115, .62, .6); float nn = max(dot(aN, Ng), .5); vec2 vh = vec2(dot(V, aU), dot(V, aV)); rv = vec3(vh.x, max(dot(V, Ng), .02) / nn, vh.y) / max(length(vh), .05);
              Ls = vec2(dot(uSunW, aU), dot(uSunW, aV)) * nn / max(dot(uSunW, Ng), .2); Ls *= min(1., 1.8 / max(length(Ls), .01)); }
            if (${desert ? 'sto' : 'cf > .01 && dn > .02'}) { vec4 c = clutter(q, rv, Ls, dn, pw, G, sto, cn, hn, hp);
              vec2 tw2 = textureLod(tNz, hp * .46 / G.y, log2(max(pw * 118. * .6 / G.y, 1.))).gb; float tw3 = tw2.x * .4 + tw2.y * .6, cv;
              if (sto) { cv = clamp(c.x, 0., 1.); vec3 cc = mix(vec3(${STO[0]}), vec3(${STO[1]}), fract(c.w * 5.3)) * mix(vec3(1.), vec3(1.14, 1., .8), fract(c.w * 17.1)) * (.6 + .8 * tw3); cc = mix(alb * .7, mix(cc, alb * (.85 + .5 * tw3), fract(c.w * 29.3) < .1 + .8 * sP ? .3 : 1.), smoothstep(-.1, .3, c.y));   // (a clod has the soil's own colour)
                alb = mix(alb, cc, cv); cAO *= mix(1., c.z, 1. - cv); gSun *= mix(1., c.z, 1. - cv); nT *= 1. - cv; nW = mix(nW, aU * hn.x + aN * hn.y + aV * hn.z - Ng, cv); hgt = mix(hgt, .6, cv); }
${desert ? '' : `              else { cv = smoothstep(0., .5, c.x - tw3 * mix(.3, .9, c.y)) * cf;   // the outline is blades, open toward the top
                vec3 cc = tone * mix(vec3(.80, .85, .85), vec3(1.25, 1.12, .95), c.w) * mix(.62, 1.1, smoothstep(0., .8, c.y)) * (.65 + .7 * tw3);
                alb = mix(alb * (1. - .1 * dn * (1. - cf)), cc, cv); cAO = mix(1., c.z, cf * (1. - cv)); gSun = cAO; nT *= 1. - cv; nW = mix(nW, (hn - Ng) * .35, cv); hgt = mix(hgt, .6, cv); gLeaf = mix(gLeaf, .8, cv); }`} } }
          // far: the road deck (no ribbon at LOD 2+) takes the road's gravel colour
          float onRoad = 1. - smoothstep(-.4, .2, vAux.x);
          if (onRoad > 0. && dist > 60.) alb = mix(alb, textureGrad(uRoadT, p * .37, pdx * .37, pdy * .37).rgb * vec3(${dirtOf(biome).far}), onRoad * smoothstep(60., 120., dist));
          // macro variation: value over 6-30 m (breaks large-scale sameness; the grass tone carries its own)
          alb *= mix(1., mix(.8, 1.16, nA.g) * mix(.93, 1.06, nA.b), 1. - .6 * gs);
          // cavities: deep texels darker (light can not reach into gaps between stones / needles)
          float cav = mix(mix(.62, 1., .6 * gs), 1., smoothstep(.0, .55, hgt));
          // ditch: moist, darker; standing water when wet (level follows uWet, fills the low texels first)
          float dd = vAux.z;
          alb *= 1. - .28 * smoothstep(.15, .7, dd);
          float flatG = smoothstep(.8, .97, Ng.y), wet = uWet * (.55 + .45 * smoothstep(.1, .6, dd));
          alb *= 1. - wet * (.34 - .16 * rockW - .14 * gs); rough = mix(rough, mix(.32, .12, smoothstep(.2, .8, dd)), wet * (.5 + .5 * flatG) * (1. - .6 * gs));
          float wl = dd + (1. - hgt) * .16 + (nB.b - .5) * .22 + (nC.r - .5) * .08${desert ? '' : ' + (m3 - .5) * .7 * smoothstep(.15, .6, dd)'} - 1.03 + uWet * .5, water = uWet * smoothstep(0., .035, wl) * flatG;   // pools of uneven length in the ditch bottom: an even strip reads as a canal or a pipe
          float rim = uWet * smoothstep(-.22, 0., wl) * flatG * (1. - water); alb = mix(alb, uGM[4] * (.35 + .4 * hgt), rim * .85); rough = mix(rough, .3, rim * .8); gLeaf *= 1. - rim;   // dark, soaked mud around them
          // snow cover on ground facing up (thinner on rock). Clean snow is nearly white and smooth: the scan only gives
          // it a faint grain (its dark specks read as scratches), the shape is wind drifts, in the shading normal
          float snow = max(uSnow, uSnowB); if (snow > .01) snow = clamp(snow * smoothstep(.55, .85, Ng.y + (nB.g - .5) * .3 + (hgt - .5) * .25 + uSnowB * .16) * (1. - rockW * .6), 0., 1.); gSnow = snow;
          if (snow > .01) { vec3 sc; vec2 sn; float sh; antiTile(7., p * uGS[7], pdx * uGS[7], pdy * uGS[7], sc, sn, sh);
            float lr = dot(sc, vec3(.3, .59, .11)) / max(dot(uGM[7], vec3(.3, .59, .11)), .01), e = max(.06, px), fine = 1. - smoothstep(.03, .12, px);
            float h0 = drift(p, fine); vec2 dg = vec2(drift(p + vec2(e, 0.), fine), drift(p + vec2(0., e), fine)) - h0;
            alb = mix(alb, vec3(.80, .825, .86) * mix(1., clamp(lr, .94, 1.05), .7) * (.93 + .16 * h0 * 2.4), snow);
            nT = mix(nT, clamp(sn, -.16, .16) * .35 - dg / e * (1. - smoothstep(.4, 1.6, px)), snow); rough = mix(rough, .62, snow); cav = mix(cav, 1., snow); water *= 1. - snow; }
          // peat-brown water: what shows is its reflection, the bank's dark near the rim, sky in the middle; a breath of wind
          // on it, and in the rain rings that spread and die
          alb = mix(alb, vec3(.016, .014, .010), water); rough = mix(rough, .04, water); gWat = water * mix(.22, 1., smoothstep(.03, .22, wl + (nC.a - .5) * .08)); gLeaf *= 1. - max(snow, water);
          if (water > .01) { vec2 wn = (nC.ba - .5) * .05;
            if (uRain > .01) for (int i = 0; i < 2; i++) { vec2 rp = p * (2.1 + float(i) * 1.3) + float(i) * 5.3, ci = floor(rp); float rt = fract(uTime * (.75 + .3 * hsh(ci + 3.7)) + hsh(ci));
              vec2 rf = fract(rp) - .3 - .4 * vec2(hsh(ci + 1.3), hsh(ci + 9.1)); float rl = length(rf), w = .035 + .03 * rt; wn += rf / max(rl, .01) * sin((rl - rt * .42) / w * 3.14) * smoothstep(w, 0., abs(rl - rt * .42)) * (1. - rt) * .5 * uRain; }
            nT = mix(nT, wn, water); nW *= 1. - water; }
          // world-space normal: tangent frame from the ground plane (u = +x, v = +z) or the side projection
          float fd = 1. - smoothstep(60., 220., dist) * .6; nT *= fd;
          vec3 T = normalize(vec3(1., 0., 0.) - Ng * Ng.x), Bt = cross(Ng, T);
          if (stp) { vec3 ax = vec3(su.x, 0., su.y); T = normalize(ax - Ng * dot(ax, Ng)); Bt = normalize(vec3(0., 1., 0.) - Ng * Ng.y); }
          gNW = normalize(T * nT.x + Bt * nT.y + Ng * max(.25, sqrt(max(0., 1. - dot(nT, nT)))) + nW * fd);
          gAO = mix(vAux.y * cav, 1., .4 * gLeaf) * cAO; gAlb = alb; gRough = clamp(rough, .03, 1.);
          gGlint = 0.; if (uSnowB > .5) gGlint = sparkle(p, gNW, normalize(cameraPosition - vW), uSunW, sqrt(length(pdx) * length(pdy))) * smoothstep(.6, .9, snow) * (1. - smoothstep(14., 28., dist));   // snow sparkle (snow biome)
          gSpec = mix(mix(spec, 1., max(wet * .7 * (1. - .6 * gs), snow * .6)), mix(.35, 1., gWat), water) * mix(mix(.55, 1., cav), 1., water);   // wet films and water are smooth interfaces
          diffuseColor.rgb = gAlb;
        }`,
        roughnessmap_fragment: 'float roughnessFactor = gRough;',
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(gNW, 0.)).xyz);',
        // grass toward the sun: light comes through the blades (same term as the cover plants', veg.js); snow: light
        // from the sky scatters inside it, so its shade is bluer than the sky light alone
        aomap_fragment: `reflectedLight.indirectDiffuse *= gAO * (1. + vec3(.3, .36, .14) * gLeaf); reflectedLight.indirectSpecular *= mix(gAO * gAO, 1., gWat) * gSpec; { float fs = farShade(vW.xz, sunOpen); reflectedLight.directSpecular *= gSpec * fs; reflectedLight.directDiffuse *= mix(1., gAO, .4) * gSun * fs; }
          reflectedLight.indirectDiffuse *= mix(vec3(1.), vec3(.90, .975, 1.10), gSnow);
          { vec3 Lw = normalize(uSunW), Vw = normalize(vW - cameraPosition); reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * gLeaf * pow(max(dot(Vw, Lw), 0.), 4.) * .9; }
          #if NUM_DIR_LIGHTS > 0
          reflectedLight.directSpecular += directLight.color * gGlint;
          #endif`,
      },
    });
  };
  m.customProgramCacheKey = () => 'terrain33' + (lo ? 'q' : 'p') + (desert ? 'd' : '');
  return m;
}

// Road surface model. A loose road is one material seen in different states, not painted bands: fines (dust, sand,
// clay) with stones of every size in them. The scanned gravel's height decides, stone by stone, what pokes out of
// the fines: the passing line presses them flush (fines on top, fewer stones), between and beside the lanes the
// stones lie loose. Damp patches, passing-line streaks and stone density follow a noise texture in road space.
// No repeat shows at any distance: every scan is laid in irregular hexagonal cells, each with its own rotation,
// offset and scale (one tap where gravel hides the seam, two only near the seams of smooth sets). The outer edge
// thins out stone by stone into the verge's soil and turf (discard) instead of ending on a line.
// KIND is compiled in (one road program per stage): 0 gravel, 1 mixed (gravel + tarmac), 2 asphalt, 3 mud, 4 snow, 5 sand.
// Sets: [main, second (the other surface of the stage, or the tyre prints pressed into the lanes)].
const ROADSET = { gravel: ['scan_gravel', 'brown_mud_02'], mixed: ['scan_gravel', 'worn_asphalt'], asphalt: ['worn_asphalt', 'brown_mud_02'], mud: ['brown_mud_02', 'brown_mud_02'], snow: ['snow_02', 'muddy_tracks'], sand: ['red_sand', 'muddy_tracks'] };
const KIND_ID = { gravel: 0, mixed: 1, asphalt: 2, mud: 3, snow: 4, sand: 5 };
const ALTID = { mixed: 1, gravel: 2, asphalt: 0, mud: 0, snow: 4, sand: 0 };
// metres per tile. The gravel scan is used twice: shrunk (chippings of 0.5-2 cm) and near its real size (2-5 cm stones)
const TILE = { scan_gravel: 0.34, worn_asphalt: 1.2, brown_mud_02: 1.8, muddy_tracks: 2.2 }, TILE_STONE = 0.82;
const RELIEF = { scan_gravel: 0.013 };   // metres of parallax (the scan's 37 mm relief, scaled with its tile)
// linear albedo of the fines, the stones' tint, the soil and the turf the edge runs into, per biome (measured against
// the reference photos: gravel is a grey-brown whose stones are nearly neutral, never pink); far: what brings the
// terrain's road scan (uRoadT) to the same mean, for the deck painted on the ground beyond the road mesh
const DIRT = {
  forest: { fine: [0.205, 0.18, 0.146], stone: [0.8, 0.79, 0.76], soil: [0.092, 0.073, 0.05], turf: [0.07, 0.08, 0.03, 1], far: '.77, .7, .59' },
  mountain: { fine: [0.215, 0.195, 0.165], stone: [0.82, 0.82, 0.8], soil: [0.105, 0.088, 0.064], turf: [0.09, 0.095, 0.04, 0.8], far: '.8, .74, .64' },
  mud: { fine: [0.15, 0.122, 0.09], stone: [0.68, 0.64, 0.58], soil: [0.075, 0.058, 0.038], turf: [0.06, 0.075, 0.028, 1], far: '.35, .29, .21' },
  snow: { fine: [0.13, 0.115, 0.1], stone: [0.6, 0.6, 0.6], soil: [0.6, 0.62, 0.66], turf: [0, 0, 0, 0], far: '1., 1., 1.' },
  desert: { fine: [0.285, 0.175, 0.108], stone: [0.86, 0.66, 0.5], soil: [0.3, 0.215, 0.135], turf: [0, 0, 0, 0], far: '1.3, 1.7, 1.83' },
};
DIRT.tarmac = { ...DIRT.forest, far: '.28, .28, .28' };
export const dirtOf = biome => DIRT[biome] || DIRT.forest;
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
// how far (m, peak to peak) the wheel lanes wind from side to side every ~5 m, on top of the slow drift of the line:
// deep mud is driven in short swerves, a razor-straight rut reads as a rail (src/fx/fx.js lanes() is the same)
export const WOB = { mud: 0.7, gravel: 0.22, mixed: 0.15, snow: 0.24, sand: 0.26, asphalt: 0.08 };
// cross-section profile (vertex: displacement + slope + sun occlusion; same r1 as the fragment's tracks)
const PROFILE = /* glsl */`
uniform vec4 uPrf; uniform float uAltK, uAltP, uWob; uniform sampler2D uLine; uniform vec3 uLineN;
vec2 lineAt(float v) {   // (offset m, cut) at distance v along the stage, linear between samples
  if (uLineN.x < 2.) return vec2(0.);
  float f = clamp(v / uLineN.y, 0., uLineN.x - 1.001); int i = int(f), W = int(uLineN.z);
  vec2 a = texelFetch(uLine, ivec2(i % W, i / W), 0).rg, b = texelFetch(uLine, ivec2((i + 1) % W, (i + 1) / W), 0).rg;
  return mix(a, b, fract(f));
}
float trackAt(float au, float c, float w) { float x = (au - c) / w; return exp(-x * x); }
float lanes(float u, float v, float hw) {   // u: metres off the line (lineAt)
  float au = abs(u), wide = smoothstep(2.6, 3.3, hw), c1 = mix(.8, hw * .5 - .78, wide), c2 = hw * .5 + .78;
  float wob = ((fbm2(vec2(v * .05, 1.7)) - .5) * .5 + uWob * (vnoise(vec2(v * .19, 5.3 + sign(u) * 2.)) - .5)) * smoothstep(0., .5, au);   // the racing line wanders
  float r1 = max(trackAt(au + wob * sign(u), c1, .36), trackAt(au + wob * sign(u), c2, .36) * wide);
  return clamp(r1 * (.85 + .3 * fbm2(vec2(v * .3, u))), 0., 1.);
}
float prof(float u, float v, float hw) {
  float au = abs(u), ul = u - lineAt(v).x, wide = smoothstep(2.6, 3.3, hw), r1 = lanes(ul, v, hw);
  float nv = fbm2(vec2(v * .17, u * 1.3)), edgeN = (fbm2(vec2(v * .35, u * .2)) - .5) * .7;
  float wc = (1. - smoothstep(.15, .7, abs(abs(ul) - mix(0., hw * .5, wide)))) * (1. - r1);     // centre windrow (between the lanes, moves with the line)
  float xb = au + edgeN * .6 - (hw - .35), wb = exp(-xb * xb / .18);                        // edge berm
  float off = 1. - smoothstep(.2, .65, r1);                                                  // beside the lanes
  float h = (uPrf.x * wc * (.6 + .8 * nv) + uPrf.y * wb * (.55 + .9 * nv) + uPrf.z * off * (.75 + .5 * nv)) * (1. - smoothstep(hw + .1, hw + .6, au));
  if (uPrf.w > 0.) {   // (only a ploughed road has a bank: three of the seven noise sums)
  float xk = au + edgeN * .8 + (fbm2(vec2(v * .23, sign(u) * 11.)) - .3) * .5 - (hw + .28), bank = exp(-xk * xk / .1) * (1. - smoothstep(hw + .6, hw + .88, au));   // snow bank: its crest wanders toward the road only (further out the ribbon ends)
  h += uPrf.w * bank * (.3 + .7 * fbm2(vec2(v * .06, sign(u) * 3.)) + .75 * fbm2(vec2(v * .31, sign(u) * 7.))); }   // thrown up by the plough: heaps and slumps, no even kerb
  return h;
}
`;
// Four independent tileable fbm fields (RGBA, 256 x 256), each with a uniform histogram, so a threshold is an area
// share. Replaces most of the road shader's procedural noise: one mipmapped tap instead of twelve hashes per octave.
let NZ = null;
export function noiseTex() {
  if (NZ) return NZ;
  const N = 256, d = new Uint8Array(N * N * 4), v = new Float32Array(N * N), hist = new Uint32Array(4096); let sd = 11;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let ch = 0; ch < 4; ch++) {
    v.fill(0); let lo = 1e9, hi = -1e9;
    for (let o = 0, P = ch === 2 ? 16 : 5 + ch, a = 1; P < N; o++, P *= 2, a *= 0.62) {
      const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = rnd();
      for (let y = 0; y < N; y++) { const fy = y / N * P, y0 = Math.floor(fy), y1 = (y0 + 1) % P; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < N; x++) { const fx = x / N * P, x0 = Math.floor(fx), x1 = (x0 + 1) % P; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
          const p = g[y0 * P + x0], q = g[y1 * P + x0]; v[y * N + x] += a * ((p + (g[y0 * P + x1] - p) * tx) * (1 - ty) + (q + (g[y1 * P + x1] - q) * tx) * ty); } }
    }
    for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
    hist.fill(0); const k = 4095 / (hi - lo); for (const x of v) hist[Math.round((x - lo) * k)]++;
    for (let i = 1; i < 4096; i++) hist[i] += hist[i - 1];
    for (let i = 0; i < v.length; i++) d[i * 4 + ch] = Math.round(hist[Math.round((v[i] - lo) * k)] / v.length * 255);
  }
  NZ = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); NZ.wrapS = NZ.wrapT = THREE.RepeatWrapping; NZ.magFilter = THREE.LinearFilter; NZ.minFilter = THREE.LinearMipmapLinearFilter;
  NZ.generateMipmaps = true; NZ.anisotropy = ASSET.maxAniso; NZ.needsUpdate = true; return NZ;
}
const HEX2 = /* glsl */`
vec3 hash3(vec2 v) { return fract(sin(vec3(dot(v, vec2(127.1, 311.7)), dot(v, vec2(269.5, 183.3)), dot(v, vec2(419.2, 371.9)))) * 43758.5453); }
// the two nearest cells of a triangular lattice (Mikkelsen, "Practical real-time hex-tiling") and how far the seam is
void hexNear(vec2 uv, out vec2 v1, out vec2 v2, out float e) {
  vec2 st = mat2(1., 0., -.57735027, 1.15470054) * uv, b = floor(st), f = fract(st); float z = 1. - f.x - f.y, s = step(0., -z), s2 = 2. * s - 1.;
  vec3 w = vec3(-z * s2, s - f.y * s2, s - f.x * s2); v1 = b + s; v2 = b + vec2(s, 1. - s); vec2 v3 = b + vec2(1. - s, s), t; float x;
  if (w.y > w.x) { t = v1; v1 = v2; v2 = t; w.xy = w.yx; }
  if (w.z > w.x) { t = v1; v1 = v3; v3 = v2; v2 = t; w = w.zxy; } else if (w.z > w.y) { v2 = v3; w.y = w.z; }
  e = w.x - w.y;
}
// a cell's own turn (R), scale and place in the scan; uv is taken from the cell's centre (keeps float precision km out)
vec2 cellUV(vec2 uv, vec2 v, out mat2 R, out float k) {
  vec3 h = hash3(v); float a = h.x * 6.2831853, c = cos(a), s = sin(a); R = mat2(c, s, -s, c); k = .78 + .5 * h.y;
  return R * (uv - mat2(1., 0., .5, .8660254) * v) * k + h.yz * 7.;
}
void cellTap(sampler2D tc, sampler2D tn, sampler2D tr, vec2 q, mat2 R, float k, vec2 dx, vec2 dy, out vec3 col, out vec2 n, out vec2 rh) {
  vec2 a = R * dx * k, b = R * dy * k; col = textureGrad(tc, q, a, b).rgb; n = (textureGrad(tn, q, a, b).xy * 2. - 1.) * R; rh = textureGrad(tr, q, a, b).gb;
}
// smooth sets: blended across a band at the seams (the second tap only there)
void softTile(sampler2D tc, sampler2D tn, sampler2D tr, vec2 uv, vec2 wob, vec2 dx, vec2 dy, float band, out vec3 col, out vec2 n, out vec2 rh) {
  vec2 v1, v2; float e, k; mat2 R; hexNear(uv + wob, v1, v2, e); vec2 q = cellUV(uv, v1, R, k); cellTap(tc, tn, tr, q, R, k, dx, dy, col, n, rh);
  float t = .5 - .5 * smoothstep(0., band, e);
  if (t > .02) { vec3 c2; vec2 n2, r2; q = cellUV(uv, v2, R, k); cellTap(tc, tn, tr, q, R, k, dx, dy, c2, n2, r2); col = mix(col, c2, t); n = mix(n, n2, t); rh = mix(rh, r2, t); }
}
`;
const ROAD_IBL = /* glsl */`
#ifdef USE_ENVMAP
// The road is a corridor through the forest. A reflected ray is followed sideways to the forest edge (a wall of
// crowns up to uCorr.w high, set back hw + 6 m from the centre line (verge, ditch), ragged tops, some gaps): below the crowns it sees the trees, above them
// the open sky. The env map's own treeline ring is skipped for these rays (lifted above it). So a puddle at the edge
// mirrors the dark trees beside it with the bright sky above, and the wet road ahead mirrors the gap of sky over
// the road, stretched toward the viewer. Rough lobes fade back to the plain env sample.
// The tree line has a silhouette: two rows of crowns (cones of uneven height, spaced along the road) over a closed lower
// storey. The ray is taken from the road's normal without most of its grain, so the outlines stay whole and only smear
// upward with roughness: streaks, as real wet asphalt draws them, not a mottle.
// how far along a ray (origin o, direction d) it enters the box [lo, hi]
float carBox(vec3 o, vec3 d, vec3 lo, vec3 hi) {
  vec3 id = 1. / (d + vec3(equal(d, vec3(0.))) * 1e-5), t = min((lo - o) * id, (hi - o) * id); return max(max(t.x, t.y), max(t.z, 0.));
}
// how much of a lobe a rounded body (centre c, half sizes r) covers: from how near the ray passes to it, over an edge as wide as the lobe has
// grown on the way. No corners, no straight ends: on rough ground a soft darkening round the car, only in still water an outline
float carCover(vec3 o, vec3 d, vec3 c, vec3 r, float ro) {
  vec3 q = (o - c) / r, k = d / r; float t = max(-dot(q, k) / dot(k, k), 0.), w = min(.06 + ro * (.3 + .8 * t), .9);
  q += k * t; q *= q; return (1. - smoothstep(1. - w, 1. + w, sqrt(sqrt(dot(q, q))))) * (1. - .35 * smoothstep(.2, .6, ro));
}
// one row of crowns seen at x along it: 1 at a trunk's tip, 0 between two trees; each tree has its own height
float crownRow(float x, float row) { vec2 h = vec2(floor(x), row); return (.62 + .5 * hsh(h)) * (1. - abs(fract(x) - .3 - .4 * hsh(h + 3.1)) * 1.45); }
vec3 roadIBL(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 R = reflect(-viewDir, normal); R = normalize(mix(R, normal, roughness * roughness));
    vec3 Rw = inverseTransformDirection(R, viewMatrix);
    float cw = (1. - smoothstep(.3, .62, roughness)) * step(1., uCorr.w);
    vec3 Rs = Rw; Rs.y = mix(Rs.y, max(Rs.y, .3 + .4 * Rs.y), cw); Rs = normalize(Rs);
    vec3 L = textureCubeUV(envMap, envMapRotation * Rs, roughness).rgb;
    bool own = uCarOn > .5 && dot(vW.xz - cameraPosition.xz, vW.xz - cameraPosition.xz) < 1600.;
    vec3 Rg = Rw, Rm = Rw; if (cw > 0. || own) { Rg = reflect(normalize(vW - cameraPosition), gNS); Rm = normalize(mix(Rg, Rw, .15)); }   // off the level water / the bare deck; with a little of the ripples and grain
    if (cw > 0.) {
      // where it meets the forest comes from the level ray, how high from the rippled one: rain rings then stretch the trees up and down,
      // as they do; along the road they threw every pixel to another tree, and the crowns came out as a mosaic of 2 x 2 blocks
      vec2 nL = vec2(-gRoadDir.y, gRoadDir.x); float rl = dot(Rg.xz, nL), al = max(abs(rl), 1e-3);
      float sd = rl > 0. ? 1. : -1., uw = sd * (gHW + 6.), s = abs(uw - gU) / al;
      float vh = gV + s * dot(Rg.xz, gRoadDir), y = Rm.y * s;
      // the crowns close up to their mean height where the ray runs along the road: seen lengthwise they overlap to a hedge
      // (each gap would be drawn out into a wavy dark thread across the lane), and there they alias
      // Only still water draws single crowns: on a wet film those are blotches nobody can place. There the wall is one mass of uneven height, lighter
      // and darker by where along the road the ray meets it (vh is the same down a whole line of sight): streaks that hang from the trees above them
      float grp = vnoise(vec2(vh * .09, uw)), fw = fwidth(vh), solo = smoothstep(.15, .4, al) * (1. - smoothstep(.15, .6, fw * .4)) * (1. - smoothstep(.05, .16, roughness)), crown = .4 + .45 * grp;
      float wd = fw + roughness * roughness * s * .45, str = wd < 2.4 ? mix(vnoise(vec2(vh * .42, uw + 9.)), .5, smoothstep(.2, 1., wd * .42)) : .5;   // wd: metres of tree line one pixel's lobe covers, wider the farther the ray flies
      float dens = .22 + .45 * smoothstep(.2, .8, str) + .4 * mix(grp, .5, smoothstep(.2, 1., wd * .12));
      if (solo > 0.) crown = mix(crown, max(crownRow(vh * .27, sd), crownRow(vh * .41 + 7.7, sd * 2.) * .8), solo);
      float top = uCorr.w * 1.25 * max(.3 + .35 * grp, crown);
      float tw = .35 + roughness * 22. + s * .01 + fwidth(Rg.y * s) + fw * .4 * uCorr.w * solo, tree = 1. - smoothstep(-tw, tw, y - top);
      #if KIND != 3   // mud: a ray that leaves downward, off a rut wall falling away, ends in the dark far bank; seeing the sky there, it drew a ruler-straight white line behind every crest
      tree *= smoothstep(-.02, .02, Rm.y);
      #endif
      L = mix(L, uCorr.rgb * mix(.7, 1.3, clamp(y / top, 0., 1.)), tree * cw * mix(min(dens, .92), .92, solo));
    }
    // the car above the road: rays that meet its body (two boxes: lower body, cabin) see the car instead of the sky: a dark
    // floor and sills, its paint above them, black glass, pale wheels, red lamps at the back; and on a dry road the sky's
    // sheen occluded around it
    if (own) {
      vec3 o = (uCarW * vec4(vW, 1.)).xyz;
      if (dot(o.xz, o.xz) < 400.) {
        vec3 d = mat3(uCarW) * Rm;
        vec2 a = vec2(carCover(o, d, vec3(0., .52, .08), vec3(.95, .5, 2.05), roughness), 0.), b = vec2(carCover(o, d, vec3(0., .95, -.28), vec3(.74, .5, 1.05), roughness), 0.);
        if (max(a.x, b.x) > .004) {
        a.y = carBox(o, d, vec3(-.88, .16, -1.86), vec3(.88, .93, 2.02)); b.y = carBox(o, d, vec3(-.7, .93, -1.25), vec3(.7, 1.42, .7));
        // which of the two: over the waistline of the lower body the ray goes on to the cabin (a soft step: a choice by the larger cover flipped from
        // pixel to pixel where the ray meets both)
        vec3 h = o + d * a.y, hc = o + d * b.y; float e = .03 + roughness * .35, cab = smoothstep(.93 - e, .93 + e, h.y);
        vec3 c = mix(vec3(.04, .038, .035), uCarC, smoothstep(.3 - e, .3 + e, h.y));
        float side = smoothstep(.7, .86, abs(h.x)), wh = length(vec2(abs(h.z) - 1.24, h.y - .32));
        c = mix(c, vec3(mix(.3, .015, smoothstep(.18 - e, .2 + e, wh))), side * smoothstep(.36 + e, .32 - e * .5, wh));
        float lamp = smoothstep(.54 - e, .58 + e, abs(h.x)) * smoothstep(.08 + e, .07 - e, abs(h.y - .76));
        c = mix(c, h.z < 0. ? vec3(.26, .02, .015) : vec3(.4), lamp * smoothstep(1.7, 1.84, abs(h.z)));
        c = mix(c, mix(vec3(.045), uCarC, smoothstep(1.34 - e, 1.34 + e, hc.y)), cab);
        L = mix(L, c * uGroundE * mix(.5, 1.1, smoothstep(.2, 1.4, mix(h.y, hc.y, cab))), max(a.x, b.x)); }
      }
    }
    return L * envMapIntensity;
  #else
    return vec3(0.);
  #endif
}
#endif
`;
// depth bias toward the eye (depth units) so the road wins over the verge that runs under its edge: 5 cm at 10 m, growing
// with distance. No slope factor: on a facet seen nearly edge-on (every rut crest) that jumps by metres from pixel to pixel,
// and the ambient occlusion pass, which reads this depth, drew each jump as a black dot. What lies on the road adds to it.
export const ROAD_BIAS = -400;
export function roadMaterial(biome, surface = BIOMES[biome].surface) {
  const k = surface, ids = ROADSET[k], [a, b] = ids.map(set), sh = set('scan_gravel'), dirt = dirtOf(biome), v3 = c => new THREE.Vector3(...c);
  const lo = ASSET.q === 'lo', tileOf = id => TILE[id] || 2.2;
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: ROAD_BIAS });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { tA: { value: a.diff }, tAN: { value: a.nor }, tAR: { value: a.arm }, tB: { value: b.diff }, tBN: { value: b.nor }, tS: { value: sh.diff }, tSN: { value: sh.nor }, tSR: { value: sh.arm }, tNz: { value: noiseTex() },
      uAlt: { value: ALTID[k] }, uTA: { value: tileOf(ids[0]) }, uPOM: { value: RELIEF[ids[0]] || 0 }, uTB: { value: tileOf(ids[1]) },
      uFine: { value: v3(dirt.fine) }, uStone: { value: v3(dirt.stone) }, uSoil: { value: v3(dirt.soil) }, uTurf: { value: new THREE.Vector4(...dirt.turf) },
      uPrf: { value: new THREE.Vector4(...(PRF[k] || PRF.gravel)) }, uAltK: { value: ALTK[k] ?? 1 }, uAltP: { value: ALTID[k] }, uWob: { value: WOB[k] ?? 0 }, uWetBase: { value: WETBASE[k] || 0 }, uSunW: { value: LOOK.sunDir } });
    inject(s, {
      vert: NOISE + PROFILE + `uniform sampler2D uShT; uniform float uShS; varying float vFSh; attribute vec2 aSf; attribute vec2 aRU; attribute vec2 aLX; uniform vec3 uSunW; varying vec2 vRU; varying vec2 vSf; varying vec3 vW; varying vec3 vWN; varying vec3 vPrf; varying float vSunSh; varying vec2 vLX;`,
      vMain: 'vRU = aRU; vLX = aLX; vSf = aSf; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vFSh = uShS > 0. ? textureLod(uShT, vW.xz * uShS, 0.).r : 1.; vWN = normalize(mat3(modelMatrix) * objectNormal);',
      fPars: `${lo ? '#define LO\n' : ''}${LOOK.night && LAMPS.installed ? '#define NIGHT\n' : ''}#define HL_FILL .05\n${sunSees()}#define KIND ${KIND_ID[k] ?? 0}\n#define TILE_S ${TILE_STONE.toFixed(2)}
        uniform sampler2D tA,tAN,tAR,tB,tBN,tS,tSN,tSR,tNz; uniform vec3 uSunW, uFine, uStone, uSoil; uniform vec4 uTurf; uniform float uTA, uTB, uPOM, uAlt, uWet, uWetBase, uRain, uTime, uPudFill, uGrain;
        varying float vFSh; varying vec2 vRU; varying vec2 vSf; varying vec3 vW; varying vec3 vWN; varying vec3 vPrf; varying float vSunSh; varying vec2 vLX; vec3 gAlb; vec3 gNW, gNS; float gRough; float gSpec; float gCav; float gSh; float gGlint; vec2 gRoadDir; float gSplash; float gU, gV, gHW; float gCar; uniform vec4 uCorr; uniform mat4 uCarW; uniform vec3 uCarC; uniform float uCarOn, uCarAO, uGroundE;` + PROFILE + GLINT + HEX2,
      frag: {
        map_fragment: `{
          float dist = length(vW - cameraPosition), far = smoothstep(20., 140., dist);
          float u = vRU.x, hw = vSf.y, au = abs(u); vec2 p = vW.xz, ruv = vRU;
          #if KIND == 4
          ruv.x += vPrf.x * (vPrf.y > 0. ? 1. : -1.);   // the ploughed bank is steep: measure across it along its slope, not its plan (no stretched scan)
          #endif
          float alt = 1. - clamp(abs(vSf.x - uAlt) * 2., 0., 1.), mudD = (1. - clamp(abs(vSf.x - 2.) * 2., 0., 1.));
          // tangent frame: across the road and along it, from the mesh (screen derivatives of metres that count up to
          // kilometres lose their low bits close to the eye and speckle every normal and reflection)
          vec2 du1 = dFdx(vRU) * uGrain, du2 = dFdy(vRU) * uGrain;
          vec3 Nw0 = normalize(vWN), Tt = vec3(vLX.x, 0., vLX.y), Bt = vec3(vLX.y, 0., -vLX.x);
          Tt = normalize(Tt - Nw0 * dot(Nw0, Tt)); Bt = normalize(Bt - Nw0 * dot(Nw0, Bt));
          // cross-section relief (vertex profile): ruts, windrows, berms, snow bank bend the surface normal
          vec3 Nw = normalize(Nw0 - Tt * vPrf.y - Bt * vPrf.z);
          Tt = normalize(Tt - Nw * dot(Nw, Tt)); Bt = normalize(Bt - Nw * dot(Nw, Bt));
          gSh = vSunSh; gGlint = 0.; gSplash = 0.;
          vec3 Ls = uSunW;   // what the stones throw their shade away from: the sun; at night the car's lamps, and there the moon's shade must not darken what they light
          #ifdef NIGHT
          if (hlU[0].w > 0.) { Ls = normalize((hlU[0].xyz + hlU[1].xyz) * .5 - vW); gSh = 1.; }
          #endif
          #if KIND == 4
          { float sg = vPrf.y > 0. ? 1. : -1.; du1.x += dFdx(vPrf.x) * sg * uGrain; du2.x += dFdy(vPrf.x) * sg * uGrain; }   // for the texture lookups below
          #endif
          // noise: nA patches stretched along the travel (8 x 37 m), nB blotches (10 m), nC grit (1.1 m), nS tyre streaks
          vec4 nA = texture2D(tNz, ruv * vec2(.13, .027) + .17), nB = texture2D(tNz, mat2(.8, .6, -.6, .8) * p * .097), nC = texture2D(tNz, p * .91 + .4), nS = texture2D(tNz, ruv * vec2(.83, .031));
          // nF: a slower field turned against the others. Far off (and from above) it takes over most of the 10 m blotches, so no patch comes back every 10 m
          vec4 nF = texture2D(tNz, mat2(.6, -.8, .8, .6) * p * .0213 + .3); nB = mix(nB, clamp((mix(nB, nF.barg, .55) - .5) * 1.35 + .5, 0., 1.), smoothstep(14., 60., dist));
          vec2 wob = (nB.rg - .5) * .5 + (nC.rg - .5) * .16;   // cell seams wander: no honeycomb
          // traffic: wheel lanes (one pair on narrow roads, two on wide ones). comp: how pressed the surface is, broken up by
          // patches and grit, so a lane is a tendency of the material, not a band with an outline
          vec2 ln = lineAt(vRU.y); float wide = smoothstep(2.6, 3.3, hw), r1 = lanes(u - ln.x, vRU.y, hw);
          float edgeN = (nA.g - .5) * .5 + (nB.b - .5) * .2;
          float cutIn = abs(ln.y) * smoothstep(hw - 1.7, hw - .3, u * sign(ln.y));   // inside edge of a corner the cars cut
          float comp = smoothstep(.2, .85, r1 * 1.2 + cutIn * .5 + (nB.r - .5) * .55 + (nC.r - .5) * .4 + (nS.r - .5) * .35);
          float wrC = (1. - smoothstep(.3, .85, abs(abs(u - ln.x) - mix(0., hw * .5, wide)))) * (1. - r1 * .8);   // centre windrow
          float wrE = max(smoothstep(hw - 1.1, hw - .3, au + edgeN) * (1. - cutIn * .7), abs(ln.y) * smoothstep(.1, .8, -u * sign(ln.y) / hw + edgeN * .4));   // edge windrows / berms: swept off the inside of a bend, thrown wide on its outside
          float loose = clamp(max(max(wrC * .85, wrE), .4 * (1. - r1)) * (.35 + .5 * nA.r + .55 * nB.g) * (1. - comp * .6), 0., 1.);
          // how far past the worn edge (m): tongues and bays; beyond 0 the road is only scattered stones on the verge
          float eg = au - hw - .16 + (nB.r - .5) * .55 + (nA.a - .5) * .35 + (nC.b - .5) * .22 - step(0., u * ln.y) * abs(ln.y) * .42 + (nF.g - .5) * .45;
          eg = max(eg, au - hw - .8);   // inside the ribbon, whatever the noise says
          #if KIND == 2
          float asph = 1. - alt;
          #elif KIND == 1
          float asph = alt;
          #else
          const float asph = 0.;
          #endif
          #if KIND == 1 || KIND == 2
          { float ae = au - hw + .06 + (nC.b - .5) * .14 + (nB.r - .5) * .2; asph *= 1. - smoothstep(-.012, .012, ae); }   // tarmac breaks off in chips at its edge, a gravel shoulder beyond
          #endif

          // ---- stones: the scan near its real size, hard seams (gravel hides them)
          vec3 cl = vec3(.3); vec2 nl = vec2(0.), rl = vec2(.85, .37);
          #if KIND == 4
          if (dist < 60.) softTile(tS, tSN, tSR, ruv / TILE_S, wob, du1 / TILE_S, du2 / TILE_S, .12, cl, nl, rl);
          #else
          if (dist < 60. && asph < .99) softTile(tS, tSN, tSR, ruv / TILE_S, wob, du1 / TILE_S, du2 / TILE_S, .015, cl, nl, rl);
          #endif
          float hS = clamp((rl.y - .2) * 2.6, 0., 1.), LS = dot(cl, vec3(.3, .59, .11)); vec3 stoneC = mix(vec3(LS), cl, .55) * uStone;

          vec3 alb; vec2 nT; float rough, hgtT, sheen = .45;
          #if KIND == 0 || KIND == 1
          // ---- gravel: chippings (parallax close up: stones stand up, gaps sink) with fines filling the gaps
          vec2 tuv = ruv / uTA, tdx = du1 / uTA, tdy = du2 / uTA, v1, v2; float e, ck; mat2 R; hexNear(tuv + wob, v1, v2, e); vec2 t2 = cellUV(tuv, v1, R, ck); tdx = R * tdx * ck; tdy = R * tdy * ck;
          vec2 ra = textureGrad(tAR, t2, tdx, tdy).gb;   // the march below goes on from this tap and leaves its last one here
          if (dist < 14. && asph < .5) {
            #ifdef LO
            const float LAY = 8.; const int SN = 3;
            #else
            const float LAY = 12.; const int SN = 5;
            #endif
            vec3 Vw = normalize(cameraPosition - vW); vec3 Vt = vec3(dot(Vw, Tt), dot(Vw, Bt), max(dot(Vw, Nw), .15));
            float fade = (1. - smoothstep(8., 14., dist)) * smoothstep(.05, .26, dot(Vw, Nw)), lay = 1.;
            vec2 stepUV = R * (-Vt.xy / Vt.z * uPOM / uTA / LAY * fade);
            for (float i = 0.; i < LAY; i++) { if (ra.y >= lay) break; lay -= 1. / LAY; t2 += stepUV; ra = textureGrad(tAR, t2, tdx, tdy).gb; }
            // contact shadows of the scanned stones: march from the hit toward the light; a taller texel on the
            // way shades it (each stone throws a small shadow into the gaps beside it)
            vec3 Lt = vec3(dot(Ls, Tt), dot(Ls, Bt), max(dot(Ls, Nw), .2));
            float hT = ra.y, dh = (1. - hT) / float(SN), occ = 0.; vec2 ls = R * (Lt.xy / Lt.z * uPOM / uTA * dh);
            for (int j = 1; j <= SN; j++) { float hj = textureGrad(tAR, t2 + ls * float(j), tdx, tdy).b; occ = max(occ, clamp((hj - hT - dh * float(j)) * 9., 0., 1.)); }
            gSh *= 1. - occ * .7 * fade * (1. - comp * .6);
          }
          vec3 ca = textureGrad(tA, t2, tdx, tdy).rgb; vec2 na = (textureGrad(tAN, t2, tdx, tdy).xy * 2. - 1.) * R;
          float hM = clamp((ra.y - .2) * 2.6, 0., 1.), LA = dot(ca, vec3(.3, .59, .11));
          float fill = .4 + .34 * comp - .3 * loose + (nA.g - .5) * .3 + (nB.a - .5) * .34, st = smoothstep(fill - .16, fill + .12, hM);
          vec3 fine = uFine * (.8 + .25 * nC.g + .5 * LA);
          alb = mix(fine, mix(mix(vec3(LA), ca, .55) * uStone, fine, .3), st); nT = na * mix(.35, .85, st); rough = mix(.95, .84, st); hgtT = max(hM, fill * .8);
          #elif KIND == 2
          vec3 ca; vec2 na, ra; softTile(tA, tAN, tAR, ruv / uTA, wob, du1 / uTA, du2 / uTA, .1, ca, na, ra);
          vec3 fine = uFine * (.8 + .5 * nC.g); alb = fine; nT = (nC.rg - .5) * .25; rough = .95; hgtT = .4;
          #elif KIND == 3
          // ---- mud: churned soil on the ridges, smeared smooth in the lanes (the tyres press the clods flat), with the treads'
          // chevrons printed where it was firm enough to hold them; hardly a stone shows, and those are coated
          vec3 ca; vec2 na, ra; softTile(tA, tAN, tAR, ruv / uTA, wob, du1 / uTA, du2 / uTA, .2, ca, na, ra);
          float smear = clamp(comp * .75 + (nS.a - .5) * .5, 0., 1.), LA = mix(dot(ca, vec3(.3, .59, .11)), .075, smear * .7);
          vec3 fine = uFine * (.42 + 6.5 * LA) * .8 * (1. + (nS.g - .5) * .3 * smear); alb = fine * mix(1.05, .78, comp); nT = na * mix(1.35, .4, smear); nT.x += (nS.r - .5) * .7 * smear; rough = .8; hgtT = clamp(LA * 5., 0., 1.);
          // a tread shows for a wheel's turn or two and only on the floor of a lane: short lengths, each from its own tyre (pitch, slant,
          // chevron or bar), pushed about by the ground, fading at both ends and closing up again
          if (dist < 16. && r1 > .58) { float sg = vRU.y * .5 + nB.r * 1.7 + step(0., u) * 7.3, si = floor(sg); vec3 h = hash3(vec2(si, 4.7)); sg -= si;
            float prt = step(.4, h.x) * smoothstep(.66, .9, r1 + (nC.r - .5) * .14) * smoothstep(.34, .14, abs(vPrf.y)) * smoothstep(0., .3, sg) * smoothstep(1., .65, sg) * smoothstep(.36, .66, nC.b * .45 + nB.a * .55) * (1. - smoothstep(6., 16., dist));
            float tt = fract(vRU.y * mix(10., 16., h.y) + (h.z - .5) * u * 13. + step(.7, h.x) * abs(fract(u * 4.3 + h.y) - .5) * 1.5 + (nC.g - .5) * 1.1 + (nB.b - .5) * 2.), lug = smoothstep(.04, .3, tt) * smoothstep(.8, .5, tt);
            nT.y += (max(0., 1. - abs(tt - .16) * 7.) - max(0., 1. - abs(tt - .66) * 7.)) * (.2 + .5 * nC.r) * prt; alb *= 1. - .3 * (1. - lug) * prt; hgtT = mix(hgtT, .1 + .5 * lug, prt); rough -= .3 * (1. - lug) * prt; }   // water stands in the grooves
          #elif KIND == 4
          // ---- snow road (Swedish stages): packed white snow, worn through in streaks along the passing line to grey ice and
          // the frozen gravel under it; loose crumbs beside the lanes; a lumpy ploughed bank at the edge
          vec3 ca; vec2 na, ra; softTile(tA, tAN, tAR, ruv / uTA, wob, du1 / uTA, du2 / uTA, .3, ca, na, ra);
          vec2 nb = textureGrad(tBN, ruv / uTB, du1 / uTB, du2 / uTB).xy * 2. - 1.;
          vec3 fine = vec3(.74, .76, .79) * (.93 + .1 * nC.g + .06 * nS.g); alb = fine; nT = na * .7 + nb * .5 * comp; rough = .62; hgtT = 0.;
          #else
          // ---- sand / desert piste: compacted red-brown earth, the lanes only firmer (tyre prints, less loose grit)
          vec3 ca; vec2 na, ra; softTile(tA, tAN, tAR, ruv / uTA, wob, du1 / uTA, du2 / uTA, .25, ca, na, ra);
          vec2 nb = textureGrad(tBN, ruv / uTB, du1 / uTB, du2 / uTB).xy * 2. - 1.;
          vec3 fine = uFine * (.82 + .2 * nC.g + .16 * nB.b) * mix(vec3(1.), vec3(1.06, 1.12, 1.2), (nA.r - .5) * .9); alb = fine * mix(1., .93, comp); nT = mix(na * 1.2, nb * .55 + na * .4, comp); rough = .93; hgtT = .3;
          #endif

          #if KIND != 4
          // ---- bigger stones: they stand out of whatever fills the road, many where it is loose, a few flush ones in the lanes
          { float px = length(du1) + length(du2);
            float thr = mix(1.02, .58, loose * ${'KIND_LOOSE'}) - (nB.b - .5) * .28 - max(eg + .45, 0.) * .25, sl = smoothstep(thr - .07, thr + .05, hS) * (1. - asph) * (1. - smoothstep(35., 60., dist));
            LS = LS / (1. + .9 * LS); stoneC = mix(vec3(LS), cl / (1. + .9 * LS), .55) * uStone * (.92 + .3 * nC.a);   // the scan's palest faces read as melted wax: hold them back
            #if KIND <= 1
            // broken stone, not wax: enlarged like this the scan is blurred, so the finer scan under it lends its grain and its bumps, and the slopes break into a few flat facets
            { vec2 k = nC.rg * 1.4; nl = mix(nl, (floor(nl * 3.2 + k) + .5 - k) / 3.2, .4 * (1. - smoothstep(6., 14., dist))) + na * .32; stoneC *= .66 + 1.35 * min(LA, .5); }
            #endif
            float ring = smoothstep(thr - .4, thr - .06, hS) * (1. - sl) * (1. - asph) * (1. - smoothstep(10., 30., dist)) * (.3 + .7 * ${'KIND_DAMP'});   // the seat of a stone: dark, damp fines around it (on dry sand only a hint)
            alb = mix(alb * (1. - .4 * ring - .18 * ring * smoothstep(thr - .2, thr - .09, hS)), mix(stoneC, fine, KIND_COAT + .3 * smoothstep(.35, .7, nC.g)), sl); nT = mix(nT, nl * .85, sl); rough = mix(rough, .84, sl); hgtT = mix(hgtT, hS, sl); }
          // damp: darker, browner, a little smoother, where water stays (patches, the pressed lanes, under the edge)
          { float dm = smoothstep(.62, .95, nA.b * .55 + nB.a * .35 + nC.g * .1 + comp * .08 + smoothstep(-.6, 0., eg) * .12) * (1. - asph) * ${'KIND_DAMP'};
            alb *= mix(vec3(1.), vec3(.6, .575, .55), dm); rough -= .1 * dm; }
          // the passing line: slightly darker streaks of polished fines, a dull shine only where nothing loose covers it
          { float pol = comp * smoothstep(.45, .85, nS.b * .6 + nB.g * .4) * (1. - asph); alb *= 1. - (.14 + .12 * far) * pol; rough -= .14 * pol; sheen += .2 * pol; }
          #endif

          #if KIND == 1 || KIND == 2
          // ---- tarmac: neutral grey (the scan is graded to its luminance), aged pale binder, darker repairs, cracks, polished lanes
          if (asph > 0.) {
            #if KIND == 1
            vec3 cq; vec2 nq, rq; softTile(tB, tBN, tAR, ruv / uTB, wob, du1 / uTB, du2 / uTB, .1, cq, nq, rq);
            #else
            vec3 cq = ca; vec2 nq = na;
            #endif
            float Lq = mix(.044, dot(cq, vec3(.3, .59, .11)), .7); vec3 aa = mix(vec3(Lq), cq, .06) * 1.6 + .012;
            vec2 rc = vec2(floor(vRU.y / 23.), step(0., u)); float rep = step(.8, hsh(rc + 3.7)) * step(abs(fract(vRU.y / 23.) - .5 + (nC.a - .5) * .004), .08 + .28 * hsh(rc + 9.1)) * step(.25 + (nC.b - .5) * .03, au) * step(au, hw - .5 - (nC.a - .5) * .03);
            aa *= mix(1., .66, rep) * mix(.88, 1.1, nA.g) * mix(.94, 1.06, nB.b) * (1. - .16 * r1 * (.4 + .6 * nS.r));
            float ck2 = smoothstep(.012, .003, abs(nB.r - .5)) * smoothstep(.7, .88, nA.b) + smoothstep(.012, .003, abs(nB.a - .47)) * smoothstep(hw - 1.6, hw - .4, au) * smoothstep(.35, .6, nA.r); ck2 = min(ck2, 1.) * (1. - rep) * (1. - smoothstep(8., 26., dist));
            aa *= 1. - .6 * ck2;
            // corner cuts: the inside wheels drag dirt and stones onto the tarmac (streaks along the travel, thickest at the edge)
            float dk = max(cutIn * smoothstep(.35, .8, nS.a * .7 + cutIn * .5), smoothstep(hw - .75, hw - .1, au) * smoothstep(.45, .95, nB.g * .6 + nC.r * .4) * .7);
            float gr = smoothstep(.86 - dk * .3, .95 - dk * .25, hS) * dk; aa = mix(mix(aa, fine * .75, dk * .75), stoneC, gr);
            alb = mix(alb, aa, asph); nT = mix(nT, nq * .8 + nl * gr, asph); rough = mix(rough, mix(.88 - .12 * r1, .94, dk), asph); hgtT = mix(hgtT, clamp(Lq * 9., 0., 1.), asph); sheen = mix(sheen, .85, asph);
          }
          #endif
          #if KIND == 0 || KIND == 1
          // muddy stretches of a gravel stage
          if (mudD > .01) { vec2 bu = ruv / ${(1.8).toFixed(1)}; vec3 cm = textureGrad(${'MUDTEX'}, bu, du1 / 1.8, du2 / 1.8).rgb; alb = mix(alb, uFine * (.3 + 5. * dot(cm, vec3(.33))), mudD * .75); rough = mix(rough, .75, mudD); }
          #endif

          #if KIND == 4
          { float bk = smoothstep(hw - .35, hw + .05, au + edgeN);   // the ploughed bank: no tyre polishes it, one consistent lumpy surface
            float worn = (1. - bk) * smoothstep(.62, .95, r1 * .62 + nS.r * .34 + (nB.g - .5) * .5 + (nA.b - .5) * .35 + (nC.r - .5) * .12), icy = (1. - bk) * smoothstep(.35, .8, r1 * .7 + (nB.r - .5) * .7 + (nS.b - .5) * .5) * (1. - worn * .6);
            alb = mix(alb, vec3(.47, .53, .6) * (.9 + .2 * nS.g), icy * .6); rough = mix(rough, .24, icy * .75); nT *= 1. - icy * .55;   // glazed: blue-grey, studded
            vec3 gr = mix(uFine, stoneC, smoothstep(.35, .7, hS)); alb = mix(alb, mix(gr, alb, .25 + .45 * nC.a), worn * .8); rough = mix(rough, .5, worn); nT = mix(nT, nl * .7, worn * .7);
            nT.x += (nS.g - .5) * .3 * comp;                                        // studs scratch the ice along the travel
            float crumb = clamp(max(wrE * .9, loose) * 1.1 - comp * .5, 0., 1.); nT = mix(nT, nl * 1.1 + na * .3, crumb * .75); alb *= mix(1., .8 + .32 * smoothstep(.1, .6, hS), crumb);   // loose crumbs: the scan's stones as snow
            nT = mix(nT, nl * .9 + na * .3 + (nB.ga - .5) * .3 + (nC.ga - .5) * 1.15, bk);   // thrown snow: lumps of 5-30 cm all over; broad swells in the shading alone lay on it like blurred clouds (the bank's own form is in the mesh)
            alb = mix(alb, vec3(.8, .81, .84) * (.86 + .2 * smoothstep(.1, .6, hS)), wrE * .85); rough = mix(rough, .7, crumb);
            alb *= mix(.95, 1.04, nA.g); }
          #else
          // ---- the edge: soil and turf creep in between the last stones, then the road breaks up (discard, below)
          { float sb = smoothstep(-.6, .05, eg) * (1. - asph), tf = uTurf.w * smoothstep(-.5, .1, eg + (nB.g - .5) * .9) * smoothstep(.3, .7, nC.r * .5 + nC.b * .5);
            float free = 1. - smoothstep(.35, .6, hS) * .75; alb = mix(alb, uSoil * (.7 + .6 * nC.g), sb * free * .8); alb = mix(alb, uTurf.rgb * (.55 + .9 * nC.a), tf * free * (1. - asph) * .85); rough = mix(rough, .95, sb); sheen *= 1. - sb * .5; }
          #endif
          alb *= mix(.9, 1.08, nA.r) * mix(.94, 1.05, nB.b);   // macro tint along the stage (fresh-graded vs dusty sections)

          #if KIND == 4
          nT.x += sign(u) * smoothstep(0., hw, au) * .05;
          #else
          nT.x += sign(u) * smoothstep(0., hw, au) * .07 * (1. - asph * .5);   // crown: the deck falls away to both sides
          #endif
          // wet (uWet = src/car/grip.js water film, soaking in over the stage): water fills the pores (darker), then a
          // film fills the low texels and the wheel lanes first (macro texture still pokes through when it is thin) and
          // glazes them nearly to a mirror; the crown between them stays rough and matt. grip.js's puddles (same spots,
          // same fill) stand in it. Mud: wet the whole time (glossy film on the ridges, water standing in the lanes)
          float mudK = max(${'KIND_MUD'}, mudD), lw = loose, shz = smoothstep(-.5, .1, eg), snowK = ${'KIND_SNOW'};
          float soak = 0., film = 0., pud = 0., deep = 0., wd = 0.;
          if (uWet + uWetBase > 0.) {   // (a uniform: a dry road pays for none of it)
          soak = smoothstep(.2, 1., uWet) * (1. - snowK); float nearD = 1. - smoothstep(6., 25., dist);
          // standing water: qW > 0 is under water, and how far above 0 is how deep. Where it lies: the lanes, cut up by blotches drawn
          // out along the travel (nW) and a slow field (nF); the threshold falls as the ground soaks. nW is read no sharper than
          // five texels: a shore drawn from the noise's finest grain steps along its texels like a piece of a jigsaw
          vec4 nW = textureLod(tNz, ruv * vec2(.11, .047) + .63, log2(5.1 + 256. * length(vec2(.11, .047) * max(abs(du1), abs(du2)))));
          float lvl = max(soak, mudK * step(.01, uWetBase) * .85);
          float qW = mix((nW.r - .5) * .7 + (nF.r - .5) * .42 + (nC.g - .5) * .1 + r1 * .42 - lw * .2 - vPrf.x * 3. - (hgtT - .4) * .1 * nearD - .52 + .41 * lvl,
                         r1 * .34 + (nF.a - .5) * .6 + (nW.g - .5) * 1.1 + (nC.g - .5) * .05 - (hgtT - .4) * .05 * nearD - .62 + .3 * soak, asph);
          pud = smoothstep(0., clamp(fwidth(qW), .02, .2), qW) * step(.01, lvl) * (1. - shz) * (1. - snowK); deep = smoothstep(0., .2, qW);
          if (uWet > .02) {   // the film around it: thin and dull on the crown, thicker toward the shores; on tarmac in streaks along the worn lanes
            float fL = soak * .4 - .25 + comp * .22 - (hgtT - .4) * .9 * nearD - lw * .3 - vPrf.x * 3. + (nF.a - .5) * .6 + (nW.g - .5) * .6;
            film = mix(clamp(fL * 3.2, 0., 1.), smoothstep(.05, .6, uWet) * (.42 + .4 * r1 * (.35 + nS.b) + .36 * smoothstep(-.4, 0., qW)), asph) * (1. - shz * .8) * (1. - snowK); }
          // grip.js puddles: base factor per road sample and side of its line (setRoadLine), linear along the road so the
          // ends taper, shaped by noise so the patch is a puddle, not a box. halo: the soaked rim round all standing water
          float halo = smoothstep(-.2, 0., qW) * step(.01, lvl) * (1. - shz) * (1. - snowK);
          if (uPudFill > 0. && uLineN.x > 2. && snowK < .5) {
            float f = clamp(vRU.y / uLineN.y, 0., uLineN.x - 1.001); int i = int(f), W = int(uLineN.z); f = fract(f);
            vec4 A = texelFetch(uLine, ivec2(i % W, i / W), 0), B = texelFetch(uLine, ivec2((i + 1) % W, (i + 1) / W), 0);
            float dl = u - mix(A.a, B.a, f); bool lft = dl > 0.;
            float fa = lft ? mod(A.b, 256.) : floor(A.b / 256.), fb = lft ? mod(B.b, 256.) : floor(B.b / 256.);
            float pg = mix(fa, fb, f) / 255. * uPudFill * smoothstep(.35, .8, min(1., abs(dl) / max(1., hw)));
            // outline: the deeper the patch (grip.js depth x fill), the more of it the noise lets through; ragged edge
            float pS = pg * .7 - (nW.a * .5 + nW.b * .3 + nC.r * .2) * .6 - hgtT * .03, pudG = smoothstep(.1, .1 + clamp(fwidth(pS), .012, .1), pS);
            halo = max(halo, smoothstep(-.02, .1, pS)); deep = max(deep, smoothstep(.1, .24, pS)); pud = max(pud, pudG);
          }
          halo *= 1. - pud; film = max(film, halo * .35);
          wd = smoothstep(0., .5, uWet);   // the pores darken with the first rain, the film needs the soak
          alb *= 1. - wd * mix(.45, .66, asph) * (1. - snowK * .85); rough = mix(rough, mix(mix(.5, .4, comp), .42 - .1 * r1, asph), wd * (1. - snowK * .7));
          nT *= 1. - film * mix(.5, .86, asph); alb *= 1. - film * .3; rough = mix(rough, mix(.07, .16, asph), film);
          alb *= 1. - halo * .32; rough = mix(rough, .34, halo * .7);   // the soaked rim is dark and dull: it leads into the water
          { float mw = mudK * uWetBase; alb *= 1. - mw * .75; rough = mix(rough, mix(.5, mix(.34, .15, smoothstep(.35, .7, nS.b * .5 + nA.b * .5)), comp), mw * 1.7); }
          alb = mix(alb, alb * mix(.7, .3, deep) + vec3(.012, .011, .009) * deep * (1. - asph), pud); rough = mix(rough, mix(.13, .03, deep), pud); }   // standing water: a mirror; at the rim a skin over the ground, which shows through and breaks it
          // rain rings on the water (two layers of drops), fainter ones in the film; faded out before they alias
          vec2 rv = vec2(0.);
          if (uRain > 0. && dist < 18.) {
            float fp = max(length(du1), length(du2));   // metres a pixel covers: thinner lines are drawn that wide and that much fainter, or they break into white dots
            for (int k = 0; k < 2; k++) { float sc = 4.2 + float(k) * 2.4, px = fp * sc; vec2 rp = p * sc + float(k) * 5.3; vec2 ri = floor(rp), rf = fract(rp) - .5; vec3 rh3 = hash3(ri); float rt = fract(uTime * (.9 + .3 * float(k)) + rh3.x);
              rf += (rh3.yz - .5) * .5; float on = step(rh3.y, .55), rr = smoothstep(.035 + px, 0., abs(length(rf) - rt * .24)) * (1. - rt) * on * .035 / (.035 + px); rv += rf * rr * 2.;
              float cr = .02 + rt * .4, rl = length(rf), c3 = rf.x / max(rl, 1e-4); c3 *= 4. * c3 * c3 - 3.;   // cos 3a: six droplets
              gSplash += on * smoothstep(.014 + px, .003, abs(rl - cr)) * .012 / (.012 + px) * (.25 + .75 * smoothstep(-.4, .7, 2. * c3 * c3 - 1.)) * (1. - smoothstep(.04, .13, rt)); }   // the crown the drop throws up: droplets on a small ring that opens for a tenth of a second
            float rf2 = 1. - smoothstep(6., 18., dist); rv *= uRain * rf2; gSplash *= 1.6 * uRain * soak * rf2 * (1. - snowK);   // sub-pixel rings further out would only widen the roughness (specular AA) and dull the mirror
          }
          nT = mix(nT, rv, pud * mix(.7, 1., deep)); nT += rv * film * .6 * (1. - pud);
          nT *= 1. - far * .5;
          vec3 Nb = normalize(mix(Nw, Nw0, pud)); gNS = Nb;   // standing water is level, whatever the rut wall does
          gNW = normalize(Tt * nT.x + Bt * nT.y + Nb * sqrt(max(.06, 1. - dot(nT, nT))));
          gRoadDir = normalize(Bt.xz + 1e-5); gU = u; gV = vRU.y; gHW = hw;
          #if KIND == 4
          gGlint = glint(p + (nC.ba - .5) * .7, gNW, normalize(cameraPosition - vW), uSunW, mix(.05, .02, r1)) * (1. - smoothstep(10., 18., dist)) * (1. - pud);
          #endif
          gAlb = alb; gRough = clamp(rough, .02, 1.);
          gCav = mix(mix(.6, 1., smoothstep(.0, .5, hgtT + asph * .4 + snowK)), 1., max(film, pud));   // stone gaps see less sky; water fills them
          gSpec = mix(sheen, 1., max(max(uWet * .8 * mix(.5, 1., max(film, asph)), mudK * uWetBase * 1.6), max(max(pud * mix(.6, 1., deep), film), snowK * .8))) * mix(.6, 1., gCav);   // dry crushed rock: little sheen, stone gaps shadow it
          gSpec = mix(gSpec, .42 + .58 * max(film, pud * mix(.6, 1., deep)), wd * asph);   // damp tarmac between the films: the rough stones hide most of its shine, so it goes dark, not grey
          if (uWet + uWetBase > 0.) { vec3 Ve = normalize(cameraPosition - vW);
          // wet tarmac at a low angle: only the filled tops of the stones are seen, so it mirrors sky and tree line from a few metres on, more where the film lies
          float lowA = wd * asph * (1. - shz) * (1. - snowK) * smoothstep(.34, .07, dot(Ve, Nw0)) * (.45 + .25 * r1 + .3 * smoothstep(.35, .65, nF.a * .6 + nS.b * .4));
          gRough = mix(gRough, min(gRough, .3), lowA); gSpec = mix(gSpec, max(gSpec, .8), lowA);
          // the far side of a crest, seen edge-on, would mirror the sky in full (Fresnel) as a white line along the rut: its own clods hide it
          gSpec *= mix(1., .25 + .75 * smoothstep(0., .55, dot(Ve, Nw) / max(dot(Ve, Nw0), .03)), 1. - asph); }
          // the car keeps the sky off the road under its floor pan, darkest where the tyres stand. Here, not as a plane
          // under the car, so it lies on the ruts and windrows instead of being cut by them
          gCar = 0.;
          if (uCarAO > .01) { vec3 o = (uCarW * vec4(vW, 1.)).xyz;
            if (dot(o.xz, o.xz) < 12.) {   // the share of the sky the floor (a slab 20 cm up) and the car's sides hide: the same sums as look.js makeContactShadow
              const vec2 hb = vec2(.86, 1.9); vec2 a = (hb - o.xz) / .2, b = (hb + o.xz) / .2, g = .5 * (a / sqrt(1. + a * a) + b / sqrt(1. + b * b));
              float d = max(length(max(abs(o.xz) - hb + .15, 0.)) - .15, 0.), open = (1. - g.x * g.y) * (1. - .48 * (1. - d / sqrt(d * d + .16)) * smoothstep(.75, .1, d));
              vec2 w = (abs(o.xz) - vec2(.79, 1.24)) / vec2(.15, .17); open *= 1. - .92 * exp(-dot(w, w) * dot(w, w));
              vec3 nO = mat3(uCarW) * gNW; open *= 1. + 2.2 * (1. - open) * smoothstep(0., .5, abs(o.x)) * sign(o.x) * nO.x;   // what light there is comes in low from the sides: the lumps under the car still show (only as far as the car hides the sky: a bank beside it keeps its light)
              gCar = .9 * (1. - clamp(open, 0., 1.)) * uCarAO * (1. - smoothstep(.15, .5, o.y)); } }
          diffuseColor.rgb = gAlb;
          // the outer edge: past eg = 0 only the stones that stand highest are left, fewer and fewer; the verge (terrain
          // ribbon underneath) shows between them. Snow: the bank runs to the ribbon's end (it comes back down to the verge there)
          #if KIND == 4
          { float ed = au - hw - .56 - .3 * nC.r; if (ed > .16 || (ed > 0. && hS < .3 + ed * 3.)) discard; }   // the bank's outer foot crumbles away
          #else
          if (eg > 0. && hS < .52 + eg * 1.1) discard;
          #endif
        }`
          .replaceAll('KIND_LOOSE', k === 'sand' ? '.62' : k === 'mud' ? '.22' : '.92').replaceAll('KIND_COAT', k === 'mud' ? '.62' : '.28').replaceAll('KIND_DAMP', k === 'sand' ? '.35' : '1.').replaceAll('KIND_MUD', k === 'mud' ? '1.' : '0.')
          .replaceAll('KIND_SNOW', k === 'snow' ? '1.' : '0.').replaceAll('MUDTEX', k === 'gravel' ? 'tB' : 'tS'),
        roughnessmap_fragment: 'float roughnessFactor = gRough;',
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(gNW, 0.)).xyz);',
        // reflections: the road is a corridor through the trees, so a reflected ray running along it sees the open
        // sky over the road ahead, which the environment map's treeline ring (sky.js) hides at low angles. Rays
        // within ~15 deg of the road's direction are lifted above the treeline: the wet road / puddles mirror the
        // bright sky toward the road's end, stretched toward the viewer as on real wet roads (no extra pass)
        envmap_physical_pars_fragment: THREE.ShaderChunk.envmap_physical_pars_fragment + ROAD_IBL,
        lights_fragment_maps: THREE.ShaderChunk.lights_fragment_maps.replace('radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'radiance += roadIBL( geometryViewDir, geometryNormal, material.roughness );'),
        // gSh: berm / bank / stone self-shadow (direct sun only); glints ride on the shadowed sun colour
        aomap_fragment: `{ float fs = mix(1., vFSh, sunOpen); reflectedLight.directDiffuse *= fs; reflectedLight.directSpecular *= fs; }   // the trees' shade goes on across the road (read per vertex: the ribbon is fine enough, and this shader has no texture unit to spare)
          reflectedLight.indirectDiffuse *= gCav * (1. - gCar); reflectedLight.directSpecular *= gSpec * gSh; reflectedLight.directDiffuse *= gSh; reflectedLight.indirectSpecular *= gSpec * gCav;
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
  m.customProgramCacheKey = () => 'road22' + k + (lo ? 'q' : 'p') + (LOOK.night ? 'n' : '');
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
