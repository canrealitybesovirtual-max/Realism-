// Rally car model: GLB built by tools/build_cars.mjs (assets/cars/<id>.glb + <id>.json), driven by the
// vehicle state. Car frame: x = left, y = up, z = forward, origin at the centre of gravity (veh.p).
//   fabia    Skoda Fabia R5 by SenturyUK (CC-BY-4.0): exterior and its own full cockpit (dash, wheel,
//            seats, harnesses, roll cage, door cards); livery repainted without lettering (tools/build_livery.py), an
//            invented team's vinyl on it (decals.js).  (default)
//   rallycar "Rally Car" by SpatialNeglect (CC-BY-NC-4.0: NON-COMMERCIAL, development only), with driver.
// Wheels spin / steer / follow the suspension, the steering wheel turns with the rack, the dash displays
// (shift lights, gear, LCD) are live canvases, clear-coat paint with a dirt layer that builds up with the
// distance driven on loose surfaces, dents on impacts. LOD0 for the player, LOD1 (about 25k triangles)
// for other players' cars.
// Draw calls (Quest perf): the four wheels are one instanced draw per part kind (tyre, rim, disc: wheel 0's
// geometry, turned 180 deg about the vertical for the other side); the player's car casts its shadow from a
// merged LOD1 hull (paint, body, interior, steering wheel: one draw, shadow maps only, src/render/look.js
// addShadowOnly) plus LOD1 tyres, not from the full model. opts.lite (Quest): in the cockpit only the exterior
// triangles that can be seen from the seat are drawn (assets/cars/<id>_cockpit.json, tools/build_cockpit_vis.cjs;
// wheels and the underside go), in the chase view the cabin is the LOD1 interior and steering wheel.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { carSpec } from './vehicle.js';
import { loadDriver } from '../people/driver.js';
import { buildControls, buildDoor } from './controls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U as MU } from '../render/materials.js';   // shared weather uniforms (rain, wetness, time): wet paint, drops and wipers
import { carLamps, addProjectors, plateLamp } from './lamps.js';   // head / tail / brake lamps, glare, the light on the world
import { LAMPS } from '../render/lamps.js';
import { markPanelGaps } from './gaps.js';   // the dark shut lines between the panels
import { carDecals } from './decals.js';   // start numbers, plates, names
import { cabinKit, instruments } from './cabinKit.js';   // what the cabin lacks (padding, vents, firewall, loom), the lit screens
import { LOOK } from '../render/look.js';
import { GLOW, GLOW_GLSL, GRIP, matteIBL } from '../people/hands.js';   // the screens' light on hands, wheel, dash
import { grimeTexture, GRIME_GLSL, BODY_GRIME_GLSL } from './grime.js';   // dirt: where it lands, what it looks like
import { garageGlass } from './mirrorbody.js';   // the mirrors of other players' cars
import { tyreGeometry, tyreLook } from './tyre.js';   // the player's tyres: real tread blocks, moulded lettering

const BASE = new URL('../../assets/cars/', import.meta.url).href;
// The inner edge of the door mirrors' rims, mm along the glass (+ = outward, away from the car) and up it: the open border of
// the housing in fabia.glb's paint mesh. Its 28 points lie in one plane (0.04 mm), and right and left are mirror images (0.04 mm).
const DOOR_RIM = [[71.4, -10.2], [67.9, -4.6], [61.7, 5.7], [54.4, 16], [47.7, 23.8], [39.3, 32], [32.9, 35.3], [-0.3, 39.3], [-24.7, 40.4], [-46.2, 39.5], [-62.6, 38.1], [-65.9, 35.6], [-70, 13.6], [-71.4, -5.2],
  [-69.2, -20], [-66.1, -36.2], [-65.4, -38.5], [-63.7, -40.1], [-62.2, -40.4], [-58.9, -40.3], [-42.4, -39.8], [-19.6, -37.9], [2, -36], [28.7, -32.3], [53.6, -27.8], [60.8, -24.6], [66.5, -20], [71.1, -13.9]];
export const CARS = {
  fabia: { name: 'Skoda Fabia R5', eye: [0, 0.33, -0.5], exhaust: [-0.34, 0.27, -1.9],   // exhaust: tailpipe exit under the rear bumper (model frame; the GLB has no pipe node)           // eye: offset from the steering hub (driver's head)
    // mirrors (model frame, m): bodies in src/car/mirrorbody.js, images in src/render/mirrors.js. c, n: middle of the glass (doors:
    // of the housing's rim) and the way it faces. aim: [yaw, pitch] degrees from straight back the driver has set it to (yaw > 0:
    // to the car's left). convex: 1 / radius of the glass (1 / m): the driver's a little, the passenger's more, rear-view flat.
    // foot: where the rear-view mirror's arm is glued to the windscreen, screen: the way the pane faces there
    mirrors: [
      { name: 'left', c: [0.8341, 0.9452, 0.5932], n: [-0.2154, 0.005, -0.9765], rim: DOOR_RIM, aim: [6, -1.5], convex: 0.5 },
      { name: 'right', c: [-0.838, 0.9452, 0.5932], n: [0.2154, 0.005, -0.9765], rim: DOOR_RIM, aim: [-4.5, -1.5], convex: 0.8 },
      { name: 'centre', c: [0, 1.232, 0.42], n: [0.213, -0.05, -0.976], w: 0.26, h: 0.06, aim: [0, -1.6], convex: 0, foot: [0, 1.303, 0.4513], screen: [0, -0.894, -0.447] },
    ] },
  // the road cars: mirrors with `glass`, the outline (mm along the glass, the car's left and up) in a housing the model has;
  // gauges: a needle's spindle, the dial's normal and what it shows: [value, degrees clockwise from its rest]
  saloon97: { name: "Saloon '97", eye: [-.004, .285, -.63], road: true, paint: '#8f979e', noseLamp: .3,
    gauges: [
      { node: 'needle_rpm', of: 'rpm', c: [.4412, .9466, .788], n: [0, .316, -.949], at: [[0, 0], [1000, 20], [2000, 46], [3000, 75], [4000, 109], [5000, 145], [6000, 177], [7000, 209], [8000, 243]] },
      { node: 'needle_spd', of: 'mph', c: [.2985, .9489, .7842], n: [0, .316, -.949], at: [[0, 0], [20, 18], [40, 43], [60, 68], [80, 98], [100, 131], [120, 174], [140, 214], [160, 253]] }],
    mirrors: [
      { name: 'left', c: [.892, 1.031, .563], out: -.021, n: [-.458, -.033, -.888], flank: .79, aim: [6, -2], convex: .5, glass: [[-100, 33], [-95, -28], [-89, -43], [-78, -54], [-62, -61], [67, -57], [83, -53], [93, -45], [100, -32], [96, 33], [88, 46], [74, 55], [61, 58], [-56, 61], [-77, 56], [-91, 47]] },
      { name: 'right', c: [-.883, 1.031, .563], out: -.021, n: [.458, -.033, -.888], flank: .79, aim: [-4.5, -2], convex: .8, glass: [[-100, -32], [-93, -45], [-83, -53], [-67, -57], [62, -61], [78, -54], [89, -43], [95, -28], [100, 33], [91, 47], [77, 56], [56, 61], [-61, 58], [-74, 55], [-88, 46], [-96, 33]] },
      { name: 'centre', c: [.038, 1.288, .361], out: .014, n: [.265, 0, -.964], aim: [0, -1.6], convex: 0, glass: [[-122, -13], [-121, -19], [-117, -23], [-108, -24], [-91, -25], [91, -25], [108, -24], [117, -23], [121, -19], [122, -13], [120, 3], [115, 16], [110, 21], [102, 24], [93, 25], [-93, 25], [-102, 24], [-110, 21], [-115, 16], [-120, 3]] }] },
  patrol04: { name: "Highway Patrol '04", eye: [0, .235, -.61], road: true,
    gauges: [
      { node: 'needle_spd', of: 'mph', c: [.3832, 1.04, .6685], n: [0, .146, -.989], tick: [[0, -143, -87], [20, -133, 45], [40, -100, 128], [60, -8, 180], [80, 72, 143], [100, 135, 50], [120, 137, -80]] },
      { node: 'needle_rpm', of: 'rpm', c: [.2882, 1.0273, .6659], n: [0, .146, -.989], tick: [[0, -93, -28], [1000, -90, 32], [2000, -70, 100], [3000, -25, 135], [4000, 22, 135], [5000, 65, 98], [6000, 90, 45], [7000, 97, -25]] }],
    mirrors: [
      { name: 'left', c: [.969, 1.049, .567], out: .003, n: [-.362, -.001, -.932], flank: .83, aim: [6, -2], convex: .5, glass: [[-114, 6], [-112, -15], [-104, -41], [-87, -62], [-80, -68], [-70, -74], [-56, -77], [-37, -77], [26, -69], [70, -61], [89, -54], [100, -47], [106, -39], [111, -25], [114, 10], [110, 31], [103, 45], [91, 56], [69, 66], [24, 74], [-7, 77], [-49, 76], [-70, 72], [-85, 65], [-95, 58], [-106, 43], [-110, 34], [-113, 22]] },
      { name: 'right', c: [-.968, 1.049, .567], out: .003, n: [.362, -.001, -.932], flank: .83, aim: [-4.5, -2], convex: .8, glass: [[-114, 10], [-111, -25], [-106, -39], [-100, -47], [-89, -54], [-70, -61], [-26, -69], [37, -77], [56, -77], [70, -74], [80, -68], [87, -62], [104, -41], [112, -15], [114, 6], [113, 22], [110, 34], [106, 43], [95, 58], [85, 65], [70, 72], [49, 76], [7, 77], [-24, 74], [-69, 66], [-91, 56], [-103, 45], [-110, 31]] },
      { name: 'centre', c: [-.008, 1.281, .392], out: .002, n: [0, -.309, -.951], aim: [0, -1.6], convex: 0, glass: [[-134, -28], [-130, -33], [-120, -34], [121, -34], [131, -33], [134, -28], [134, 27], [131, 32], [121, 34], [-120, 34], [-130, 32], [-134, 27]] }] },
  rallycar: { name: 'Rally Car (NC, dev only)', eye: [0, 0.29, -0.62] },
};
export const DEFAULT_CAR = 'fabia';
const cache = new Map();
const loader = new GLTFLoader();
function load(id, lod) {
  const key = id + lod;
  if (!cache.has(key)) cache.set(key, Promise.all([
    loader.loadAsync(`${BASE}${id}${lod ? '_lod1' : ''}.glb`),
    fetch(`${BASE}${id}.json`).then(r => r.json()),
  ]));
  return cache.get(key);
}
// cockpit visibility masks (tools/build_cockpit_vis.cjs); null when the car has none
const cockpitMasks = id => { const k = id + ':cockpit'; if (!cache.has(k)) cache.set(k, fetch(`${BASE}${id}_cockpit.json`).then(r => (r.ok ? r.json() : null)).catch(() => null)); return cache.get(k); };
export const preloadCar = (id = DEFAULT_CAR, lod = 0) => load(CARS[id] ? id : DEFAULT_CAR, lod);

// ---- dirt (src/car/grime.js): mixes the road's colour into paint / trim / wheels where it is thrown, kills the clear
// coat and raises roughness where it lies. Positions in the car's model frame (metres, ground at y = 0) through
// uCarInv, so quantized meshes work.
const DIRT_PARS = /* glsl */`
uniform float uDirt, uDirtW, uRainC, uWetC, uTimeC, uCarV, uInner; uniform vec3 uDirtCol; uniform mat4 uCarInv; varying vec3 vDirtP, vDirtN;
uniform vec4 uRoadF, uCorrC; uniform vec3 uRoadA, uVergeL, uCarPos; uniform float uGroundE; uniform mat4 uCarM;
float dHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }   // no rows: a factor of 1 / pi repeats every 22 cells, the drops stood in bands
${GRIME_GLSL}`;
// ---- what the paint and glass mirror (no extra pass): the env map holds the sky, a ring of treeline and flat
// ground. Close to the car the real surroundings are a corridor: the road under and around it, the verge, the
// forest edge hw + 6 m from the centre line (crowns up to uCorr.w, the same wall the road's reflections use,
// src/render/materials.js roadIBL), open sky along the road. A reflected ray is followed to whichever it meets first:
// the ground plane at the car's wheels (road / verge by the lateral offset where it lands; wet road: darker, mirroring
// the sky by Fresnel; under the floor pan: the dark gap), or the wall of crowns; otherwise the env map, with rays
// near the road's direction lifted over the env's treeline ring (the gap of sky over the road ahead / behind).
// Sharp lobes only (clear coat, glass, smooth trim); rough ones fade back to the plain env sample. uRoadF.w = 0 (no
// road: garage, other players' cars) keeps the env map alone.
const CAR_ENV = /* glsl */`
#ifdef USE_ENVMAP
vec3 carIBL(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  #ifdef ENVMAP_TYPE_CUBE_UV
    vec3 R = reflect(-viewDir, normal); R = normalize(mix(R, normal, roughness * roughness));
    vec3 Rw = inverseTransformDirection(R, viewMatrix);
    float sharp = (1. - smoothstep(.3, .75, roughness)) * step(.5, uRoadF.w);
    vec2 rd = uRoadF.xy, nL = vec2(-rd.y, rd.x); float rl = dot(Rw.xz, nL), ra = abs(dot(Rw.xz, rd)) / max(length(Rw.xz), 1e-4);
    vec3 Rs = Rw; float lift = sharp * step(1., uCorrC.w) * smoothstep(.93, .99, ra);   // along the road: over the treeline ring
    Rs.y = mix(Rs.y, max(Rs.y, .25 + .5 * Rs.y), lift * step(0., Rs.y)); Rs = normalize(Rs);
    vec3 Le = textureCubeUV(envMap, envMapRotation * Rs, roughness).rgb;
    if (sharp <= 0.) return Le * envMapIntensity;
    vec3 L = Le, pw = (uCarM * vec4(vDirtP, 1.)).xyz;
    float h = max(vDirtP.y, .03), uf = uRoadF.z + dot(pw.xz - uCarPos.xz, nL), bl = .015 + roughness * .8;
    // the forest edge (a ray running along the road never reaches it)
    float tw = 1e6, wall = 0.;
    if (uCorrC.w >= 1. && abs(rl) > .015) { float uw = sign(rl) * (uRoadF.w + 6.); tw = (uw - uf) / rl;
      vec2 wp = pw.xz + Rw.xz * tw; float top = uCorrC.w * (.55 + .9 * textureLod(uGrime, vec2(dot(wp, rd) * .022, uw * .1), 1.).b);
      wall = tw > 0. ? (1. - smoothstep(-bl * tw, bl * tw, h + Rw.y * tw - top)) * smoothstep(.015, .07, abs(rl)) : 0.; }
    // the ground: road / verge where the ray lands, dark under the floor pan, the wet road mirrors the sky
    float land = 0.; vec3 Lg = vec3(0.);
    if (Rw.y < 0.) { float tg = h / -Rw.y;
      if (tg < tw) {
        float uh = uf + rl * tg, onRoad = 1. - smoothstep(uRoadF.w - .3, uRoadF.w + .9, abs(uh)), wet = smoothstep(.1, .8, uWetC);
        Lg = mix(uVergeL, uRoadA * uGroundE * (1. - .5 * wet), onRoad);
        float F = .02 + .98 * pow(1. + Rw.y, 5.);
        Lg = mix(Lg, textureCubeUV(envMap, envMapRotation * vec3(Rw.x, -Rw.y, Rw.z), .12).rgb, F * wet * onRoad);
        vec3 hc = vDirtP + mat3(uCarInv) * Rw * tg;   // where it lands in the car frame
        float under = (1. - smoothstep(.78, .95 + tg * bl, abs(hc.x))) * (1. - smoothstep(1.8, 2.05 + tg * bl, abs(hc.z + .1)));
        Lg *= 1. - .85 * under;
        land = smoothstep(0., -.02 - bl, Rw.y);   // (toward the horizon the wall shows through, not the sky: a flank seen along its length, as in the door mirrors, had a torn line there)
      }
    }
    // the edge of the forest is not a wall: lit and shaded crowns, stems, and sky through the gaps toward the top. This is what
    // makes a pane or a flank read as a mirror
    vec3 Lw = uCorrC.rgb;
    if (wall > 0. && land < 1.) { vec2 wq = pw.xz + Rw.xz * tw; float wy = h + Rw.y * tw, wx = dot(wq, rd), lod = 1.5 + 4. * roughness;
      float cr = textureLod(uGrime, vec2(wx * .11, wy * .05), lod).b, st = textureLod(uGrime, vec2(wx * .23 + .4, wy * .012), lod).b;
      Lw *= .35 + 1.3 * cr * smoothstep(-1., 6., wy) + .35 * st; wall *= 1. - .85 * smoothstep(.55, .8, cr * .6 + st * .4 + .25 * smoothstep(.2, 1.1, wy / max(uCorrC.w, 1.)) - .12); }
    L = mix(mix(L, Lw, wall * .9), Lg, land);
    return mix(Le, L, sharp) * envMapIntensity;
  #else
    return vec3(0.);
  #endif
}
#endif
// How much of the sky's light a panel gets (no GTAO in VR, and the env map knows neither the forest close by nor the
// car's own shade): the walls of trees take the low sky from the flanks, faces turned down and the bottom of the doors
// see the dark ground beside and under the car, and the wheel arches are holes.
float carSky(vec3 n) {
  vec3 w = inverseTransformDirection(n, viewMatrix); float y = vDirtP.y, ax = abs(vDirtP.x);
  float s = 1. - .3 * step(1., uCorrC.w) * step(.5, uRoadF.w) * (1. - abs(w.y)) * abs(dot(w.xz, vec2(-uRoadF.y, uRoadF.x)));
  float gb = dot(uRoadA, vec3(.333));   // bright ground (snow) fills the lower half
  s *= mix(1., mix(mix(.3, .8, smoothstep(.15, 1.1, y)), 1., gb), smoothstep(.3, -.6, w.y)) * mix(mix(.6, .9, gb), 1., smoothstep(.05, .85, y + max(w.y, 0.) * .8));
  float arch = 1. - smoothstep(.4, .5, length(vec2(abs(vDirtP.z) - 1.24, y - .32)));
  s *= mix(mix(.72, 1., smoothstep(-.15, .7, w.y)), 1., gb * .7);   // the flanks see half a sky, and its darker half: a step down from the bonnet and the roof
  return s * mix(1., mix(.36, 1., smoothstep(.56, .84, ax)), arch);
}
`;
function carEnv(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', '#include <envmap_physical_pars_fragment>\n' + CAR_ENV)
    .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replaceAll('getIBLRadiance(', 'carIBL(')
      .replace('getIBLIrradiance( geometryNormal );', 'getIBLIrradiance( geometryNormal ) * carSky( geometryNormal );'));
}
// Rain on a standing surface, q in metres (y up on a vertical one): drops of all sizes in two layers, each its own place, size
// and slightly flattened shape, and on vertical faces runs that creep down and leave a thin wet trail. Returns the drop's
// normal slope (xy), its lens shading (z: + below, where it holds the sky, - above) and how much there is (w)
export const RUNS = /* glsl */`
vec4 dropsAt(vec2 q, float amount, float vertical) {
  vec4 o = vec4(0.); vec2 qx = dFdx(q), qy = dFdy(q); float px = sqrt(abs(qx.x * qy.y - qx.y * qy.x) + 1e-10);   // a pixel's size by its area: a pane seen at a slant keeps its drops
  for (int i = 0; i < 2; i++) {
    float cell = i == 0 ? .0062 : .017; vec2 u = q / cell + float(i) * 13.7, c = floor(u), f = fract(u) - .5;
    float fade = 1. - smoothstep(.3, .8, px / cell); if (fade <= 0.) continue;
    float h = dHash(vec3(c, 1.7)), h2 = dHash(vec3(c, 5.3)), h3 = dHash(vec3(c, 9.1)); if (h > amount * (i == 0 ? .8 : .5)) continue;
    float r = .12 + .27 * h3 * h3; vec2 d = (f - (vec2(h2, fract(h3 * 7.3)) - .5) * (.96 - 2. * r)) / r; d.y *= mix(1., .82 + .3 * h2, vertical); d.x += .25 * (h2 - .5) * d.y;
    float l = length(d), aa = max(.5 * px / (r * cell), .1), l2 = min(l * l, 1.);   // the rim is a pixel wide: a drop of a pixel or two is a soft dot, not a splinter
    if (l < 1. + aa) o = vec4(d / max(l, 1.), clamp(-d.y * 1.3 + .1, -1., 1.) * (.5 + .5 * l2), (1. - l2 * l2 * l2 * .4) * fade * smoothstep(1. + aa, 1. - aa, l));
  }
  if (vertical > .5 && uRainC > .05) {   // runs: one column in four, a head sliding down in fits, its trail above
    float x = q.x / .031, c = floor(x), h = dHash(vec3(c, 3.3, 7.7)); if (h < .3) {
      float t = uTimeC * (.05 + .1 * h) + h * 9., yh = -fract(t + .12 * sin(t * 9.)) * 1.3 + 1.5 - floor(h * 40.) * .012, dy = q.y - yh, wob = sin(q.y * 38. + h * 60.) * .0035 + (h * 3.3 - .5) * .016;
      float dx = (fract(x) - .5) * .031 - wob, w = .0016 + .0016 * smoothstep(.012, 0., abs(dy)), m = (1. - smoothstep(w * .7, w + px, abs(dx))) * smoothstep(-.004, 0., dy) * (1. - smoothstep(.12, .4, dy)) * (1. - smoothstep(.003, .008, px));
      if (m > o.w) o = vec4(dx / w, 0., -dx / w * .7, m * .8); } }
  return o;
}
`;
// what the dirt does per kind of part: the GLSL that sets dirtM (0..1) and dirtC (its colour)
const GRIME = {
  // clear-coated livery / black plastic and lamps. Paint white is ~0.54, not paper: the texture's 0.93 leaves no room for form.
  // The livery texture has 4 mm to the pixel; vinyl is cut with a knife: where it is magnified each pixel is pushed to the
  // nearer of the two colours around it, which turns the blurred border into a clean edge (five taps, close up only; the map
  // holds the exact coverage in the border's pixels, tools/build_livery.py, so that edge is a straight line)
  paint: `
    #ifdef USE_MAP
    { vec2 ts = vec2(textureSize(map, 0)), fw = fwidth(vMapUv) * ts; float tp = max(fw.x, fw.y);
      if (tp < .8) { vec2 h = .8 / ts; vec3 c = diffuseColor.rgb, a = textureLod(map, vMapUv + h, 0.).rgb, b = textureLod(map, vMapUv - h, 0.).rgb, d = textureLod(map, vMapUv + vec2(h.x, -h.y), 0.).rgb, e = textureLod(map, vMapUv + vec2(-h.x, h.y), 0.).rgb;
        vec3 lo = min(min(a, b), min(d, e)), hi = max(max(a, b), max(d, e)), r = hi - lo; float w = clamp(tp * .75, .1, .5), big = max(r.r, max(r.g, r.b));
        vec3 k = smoothstep(.5 - w, .5 + w, clamp((c - lo) / max(r, vec3(1e-3)), 0., 1.));
        diffuseColor.rgb = mix(c, lo + r * k, (1. - smoothstep(.45, .8, tp)) * smoothstep(.06, .2, big)); } }
    #endif
    diffuseColor.rgb *= .58 * (1. - .9 * vGap.x); dirtM = bodyGrime(vDirtP, normalize(vDirtN), uDirt); dirtC *= grimeTone;`,
  decal: 'diffuseColor.rgb *= .62; dirtM = bodyGrime(vDirtP, normalize(vDirtN), uDirt); dirtC *= grimeTone;',
  trim: 'dirtM = bodyGrime(vDirtP, normalize(vDirtN), uDirt); dirtC *= grimeTone;',
  // wheels, in the wheel's own frame (the dirt turns with it; x: outward). Rims take the road's colour first: a film over the
  // faces, thicker toward the lip; the spokes' flanks, their roots and the barrel (faces that do not look
  // outward) hold it caked, snow packs them white. Brake dust darkens the film: a face turned to the sun still looks dirty
  rim: `{ vec4 g = grimeAt(vTy, normalize(vTyN)); float r = length(vTy.yz), sn = smoothstep(1.2, 1.5, uDirtW), far = smoothstep(.8, 3., grimePx), corner = 1. - smoothstep(.45, .97, normalize(vTyN).x);
    float a = (.3 + .7 * uDirt) * (.8 + .35 * smoothstep(.1, .22, r) + .7 * corner) * (.6 + .8 * g.z), film = 1. - exp(-4.8 * a * (1. - .55 * sn));
    film += .7 * film * (1. - film) * (g.x - .5) * (1. - far); float cake = smoothstep(.4, .75, corner * (.55 + .5 * g.z) + .4 * (g.y - .5)) * smoothstep(.02, .3, uDirt);
    dirtM = min(1. - (1. - film) * (1. - cake), .96); dirtC *= mix(.75 + .5 * g.z, uDirtW * (.65 + .45 * g.y), cake) * mix(.55, 1., sn); diffuseColor.rgb *= .8; }`,
  // tyres: black rubber, dusted all over by the road; the grooves hold more of it in one place than in the next and lie in
  // their own shade; snow packs them white
  tyre: `{ vec4 g = grimeAt(vTy, normalize(vTyN)); float d = .25 + .75 * uDirt, sn = smoothstep(1.2, 1.5, uDirtW), fill = smoothstep(.25, .75, g.z);
    dirtM = min((tyG * mix(.25 + .6 * d * fill, .5 + .5 * fill, sn) + (1. - tyG) * mix(d * (.05 + .34 * tyS), mix(.62 * d, .2 * d, sn) * (.35 + .9 * g.y), tyF)) * (.6 + .8 * g.z) * (1. - .5 * carW), .92);
    dirtC *= mix(1., uDirtW, tyG * sn) * mix(1., .42, tyG * (1. - sn)); }`,
};
// kind: see GRIME; M (wheel parts): the geometry's matrix into the wheel's frame (x along the axle)
function addDirt(mat, U, kind, M) {
  const wheel = !!M, paint = kind === 'paint', plastic = kind === 'trim' || kind === 'rim', uM = { value: M };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U); if (wheel) sh.uniforms.uTyreM = uM;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform mat4 uCarInv; varying vec3 vDirtP, vDirtN;${wheel ? ' uniform mat4 uTyreM; varying vec3 vTy, vTyN;' : ''}${paint ? ' attribute vec2 aGap; varying vec2 vGap;' : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        { vec4 dP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          dP = instanceMatrix * dP;
        #endif
        vDirtP = (uCarInv * modelMatrix * dP).xyz; vDirtN = mat3(uCarInv) * inverseTransformDirection(transformedNormal, viewMatrix);
        ${wheel ? 'vTy = (uTyreM * vec4(transformed, 1.)).xyz; vTyN = mat3(uTyreM) * objectNormal;' : ''}${paint ? 'vGap = aGap;' : ''} }`);
    // wet (rain): the dirt soaks dark and glossy, bare paint beads (water drops on the clear coat, close up only)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${DIRT_PARS}\n${wheel ? 'varying vec3 vTy, vTyN; float tyG = 0., tyS = 0., tyF = 0.;' : BODY_GRIME_GLSL}${paint ? '\nvarying vec2 vGap;' : ''}\nfloat dirtM, carW, carBead;\n${RUNS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { carW = max(uRainC, uWetC * .5); vec3 dirtC = uDirtCol * (1. - .45 * carW);
          ${GRIME[kind]}
          ${kind === 'trim' ? 'dirtM *= 1. - step(1.2, vDirtP.y) * step(abs(vDirtP.z - .42), .2) * step(abs(vDirtP.x), .66);   // the black band along the windscreen\'s top lies under the glass: no dirt on it (from the seat it hung there as a grey, speckled strip)' : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, dirtC, dirtM); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, mix(0.97, 0.45, carW), dirtM);' + (plastic ? '\n roughnessFactor = max(roughnessFactor, .55 * smoothstep(2.4, 9.7, grimePx));' : ''))   // thin parts under a pixel: no mirror glints that crawl
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1. - dirtM;')
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        carBead = 0.;
        #ifdef USE_CLEARCOAT
        if (carW > .01) {   // rain on wax: beads of 2-7 mm, thickest on the level panels, and runs down the flanks
          vec3 dn = normalize(vDirtN); vec4 q = dropsAt(abs(dn.y) > .6 ? vDirtP.xz : abs(dn.x) > abs(dn.z) ? vDirtP.zy : vDirtP.xy, .75 * carW, abs(dn.y) > .6 ? 0. : 1.);
          q.w *= 1. - dirtM; carBead = q.w * q.z;
          vec3 ax = abs(dn.y) > .6 ? vec3(q.x, 0., q.y) : abs(dn.x) > abs(dn.z) ? vec3(0., q.y, q.x) : vec3(q.xy, 0.);
          clearcoatNormal = normalize(clearcoatNormal + (viewMatrix * vec4(transpose(mat3(uCarInv)) * ax, 0.)).xyz * q.w * 1.2);
          // a bead's far side turns away from the eye: held at a grazing angle, or the coat's Fresnel blacks out the pixel
          vec3 bv = normalize(vViewPosition); clearcoatNormal = normalize(clearcoatNormal + bv * max(0., .35 - dot(clearcoatNormal, bv))); }
        #endif`)
      // the coat over the base coat: stronger than a single glass surface (F0 0.04), as polished lacquer and vinyl read in photos
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoatF0 = vec3(.09); material.clearcoat *= 1.0 - dirtM * 1.05 * (1. - .6 * carW);${paint ? ' { float thin = max(vGap.x, vGap.y * smoothstep(2.4, 8., grimePx)); material.clearcoat *= 1. - thin; material.specularColor *= 1. - thin; }' : ''} material.clearcoatRoughness = mix(mix(material.clearcoatRoughness, 0.02, carW), mix(0.7, 0.15, carW), dirtM);\n#endif`);
    // a bead is a lens: the sky below, the dark ground above; the wet coat round it deepens the colour
    if (!wheel) sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n { float w = 1. - .22 * carW * (1. - dirtM); reflectedLight.indirectDiffuse *= w * (1. + .55 * carBead); reflectedLight.directDiffuse *= w * (1. + .3 * carBead); }');
    carEnv(sh);
  };
  mat.customProgramCacheKey = () => 'cardirt13' + kind;
}
// ---- glass: what a real pane does. Light through it is tinted by the plastic (rally cars: polycarbonate, the rear ones
// filmed darker), and both its faces mirror the surroundings by Fresnel: ~8 % looking straight in, everything at
// grazing angles, whatever the tint. So opacity and reflection are kept apart: alpha = 1 - (1 - tint) (1 - Fresnel),
// colour = (tint x diffuse + reflection) / alpha. On it the stage's dirt: a film of dust and dried droplets, wiped clean
// in the wiper's arc (one central wiper, as on R5 cars) with a rim of muck along the arc's edge; the tail pane, in the
// wake, is the dirtiest. From inside (the inner shell, eye in the cabin) the glass is nearly invisible except for the
// dirt, which lights up when the sun is ahead (forward scattering: the "dirty windscreen into the sun" glare). The lamp
// covers and the sliding vent of the front windows (rails, scoop: the same material in the GLB) are told apart by place.
// Model frame: windscreen bottom edge at y 0.92, z 1.10, rising back to y 1.32 (measured from fabia.glb).
function glassDirt(mat, U) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vDirtP, vDirtN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDirtP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz; vDirtN = mat3(uCarInv) * inverseTransformDirection(transformedNormal, viewMatrix);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DIRT_PARS + '\n#define SUN_SEES true   // the dirt glows against the sun (src/render/look.js)\n#define HL_INDOORS uInner   // the dust on the tail pane as the rear-view mirror sees it: from the cabin (src/render/lamps.js)\n#ifdef TONE_MAPPING\n#define FRAME_A .2   // blended after tone mapping (Quest): covers far more than the same alpha in linear light\n#else\n#define FRAME_A .5\n#endif\nfloat gDirt, gInner, gDrop, gDropC, gFrame, gVent, lampG;\n' + RUNS)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 p = vDirtP, gn = normalize(cross(dFdx(p), dFdy(p)));   // geometric normal, model frame (sign free)
          float ax = abs(p.x), lamp = step(.38, ax) * step(p.y, .92) * step(1.5, abs(p.z)) + step(1.3, p.y) * step(p.z, -1.34);   // covers of the lamps
          lampG = lamp;
          float screen = smoothstep(.25, .45, abs(gn.z)) * step(.85, p.y) * step(.0, p.z);   // forward-raked glass above the bonnet
          vec3 ce = (uCarInv * vec4(cameraPosition, 1.)).xyz;   // eye inside the cabin: the glass's inner shell faces it
          gInner = max(uInner, step(abs(ce.x), .78) * step(.35, ce.y) * step(ce.y, 1.4) * step(-1.6, ce.z) * step(ce.z, 1.15));
          // the side and tail panes have no inner shell: from the seat their backs are drawn, in the rain only (the drops on
          // them), and in the rear-view mirror (uInner: its picture is taken from an eye mirrored to in front of the car)
          if (!gl_FrontFacing && (gInner < .5 || screen > .5 || uRainC < .02 && uInner < .5)) discard;
          float rear = (1. - lamp) * smoothstep(-1.2, -1.36, p.z), back = smoothstep(-.2, -.4, p.z);
          vec2 w = vec2(p.x, length(p.yz - vec2(.918, 1.104)) + .04);   // on the glass: across, up the slope from the pivot
          float r = length(w), ang = atan(w.y, w.x);
          vec4 g = grimeAt(p * .95, gn);
          float swept = screen * smoothstep(.79, .75, r + (g.z - .5) * .03) * smoothstep(.1, .16, r) * smoothstep(.0, .05, w.y - .04);
          float edge = screen * smoothstep(.72, .79, r) * (1. - smoothstep(.79, .85, r)) * smoothstep(.0, .06, w.y - .04);   // the rim of muck the blade pushes out
          // how dirty: the unwiped screen, the tail pane, the side panes low down and toward the back; lamp covers little. The
          // swept arc keeps a haze that only shows from outside, against the dark cabin
          float a = (uDirt + .06 * rear) * mix(mix(.2 + .45 * (1. - smoothstep(.9, 1.2, p.y)) + .3 * back, 1.15, rear), mix(1. + .9 * edge, .27 - .22 * gInner, swept), screen) * (1. - .6 * lamp);
          float film = a * (.3 + .5 * g.z), spots = cover(g.x, a * .5 - .01, mix(.12, .5, smoothstep(.6, 2.5, grimePx)));
          gDirt = clamp(film + spots * (.35 + .3 * g.z) * (1. - film), 0., .85);
          // rain: drops land on the glass (more the longer since the blade passed; stretched up by the airflow at speed),
          // the wiper sweeps the arc (out, back, a short park) and clears it
          gDrop = 0.; gDropC = 0.; float blade = 0.;
          if (uRainC > 0.) {
            const float WT = 1.5; float t = mod(uTimeC, WT), th = t < .5 ? PI * t / .5 : t < 1. ? PI * (1. - (t - .5) / .5) : 0.;
            float a01 = clamp(ang / PI, 0., 1.), tOut = .5 * a01, tBack = .5 + .5 * (1. - a01);
            float age = mix(20., t >= tBack ? t - tBack : t >= tOut ? t - tOut : t + WT - tBack, swept);
            if (screen > .5) {
              vec2 dc = vec2(w.x, w.y / (1. + uCarV * .05)) * 40.; vec2 ci = floor(dc), cf = fract(dc) - .5;
              float h = dHash(vec3(ci, 1.7)), h2 = dHash(vec3(ci, 5.3)), h3 = dHash(vec3(ci, 9.1)), rad = .08 + .26 * h3 * h3;
              vec2 dv = (cf - (vec2(h2, h3) - .5) * (.9 - 2. * rad)) / rad; float dd = length(dv), fw = length(fwidth(dc)), aa = max(.35 * fw / rad, .12), on = step(h * 3., age * uRainC * (1. + uCarV * .03)) * step(h2, .55);   // jittered, mostly small drops
              gDrop = on * smoothstep(1. + aa, 1. - aa, dd) * (1. - smoothstep(.6, 1.6, fw)); gDropC = gDrop * smoothstep(.9, -.9, dv.y);
            } else {   // the other panes, each in its own plane: drops and runs
              vec4 q = dropsAt(abs(gn.x) > abs(gn.z) ? p.zy : p.xy, uRainC * .5, 1.); gDrop = q.w; gDropC = q.w * smoothstep(-.7, .9, q.z); }
            float da = ang - th; blade = screen * step(.15, r) * step(r, .79) * step(0., cos(da)) * (1. - smoothstep(.006, .012, abs(sin(da)) * r));
          }
          { float seen = 1. - gInner * screen * smoothstep(0., .01, p.y - 1.253 + .2 * max(0., ax - .34)); gDrop *= seen; gDropC *= seen; gDirt *= seen; }   // from the seat the painted sunstrip along the top (lower toward the pillars) hides the drops and the dirt on it
          // (seen from outside the cabin behind the pane is darker than any daylight scene: more of it is lost in the tint)
          float tint = mix(mix(mix(.34, .66, back), .58, rear), .1, max(screen, lamp)) * (1. - gInner * .78);
          tint = mix(max(tint, mix(mix(mix(.58, .8, back), .86, rear), .48, screen) * (1. - lamp)), tint, gInner);
          // the sliding vent: two rails and the clear moulded scoop standing in from the glass
          gVent = step(.58, ax) * step(-.068, p.z) * step(p.z, .331) * step(.4, abs(gn.x) + abs(gn.y)) * (1. - screen) * float(gl_FrontFacing);
          gFrame = gVent * max(step(abs(p.y - 1.063), .0105), step(abs(p.y - 1.1595), .0105)) * FRAME_A * (1. - .6 * gInner);   // smoked plastic, not a black bar; from the seat, against the light, hardly there
          float vent = gVent * step(1.05, p.y) * step(p.y, 1.17) * step(p.z, .045) * step(.016, 1.105 - .3817 * p.y - ax), rimV = 1. - abs(dot(gn, normalize(ce - p)));
          gDrop *= 1. - step(.01, gFrame);   // the rails are no pane: drops only on them stood in two rows
          tint = max(tint * (1. - .7 * gVent * gInner), max(vent * (.05 + .34 * rimV * rimV) * (1. - .65 * gInner), gFrame)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03), max(gFrame, vent * rimV));   // clear plastic: darkest seen edge on (from the seat it takes a tenth of the light: more stood there as grey boards on snow)
          gDirt *= 1. - max(vent, step(.01, gFrame));
          diffuseColor.a = mix(tint, .92, gDirt);
          diffuseColor.rgb = mix(diffuseColor.rgb, uDirtCol * 1.1, gDirt);
          gDropC *= step(.001, gDrop); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03), gDrop * (1. - smoothstep(0., .35, gDropC)) * .8); diffuseColor.a = max(diffuseColor.a, .2 * gDrop + .32 * gDropC);   // clear water: a faint dark rim above, the sky's light below, the view through both
           diffuseColor = mix(diffuseColor, vec4(.015, .015, .016, 1.), blade); gFrame = max(gFrame, blade); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .85, max(gDirt, gFrame * .7));')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse += mix(iblIrradiance * RECIPROCAL_PI, vec3(uGroundE), gInner) * gDropC * .85;   // a drop is a lens: the bright sky inverted in its core (seen from the seat too, where the pane's own normal looks into the cabin)
        { float k = mix(1. - gInner * .75, .15, gDirt) * (1. - gVent * gInner); reflectedLight.indirectSpecular *= k; reflectedLight.directSpecular *= k * (1. - .9 * gInner);   // seen from inside the pane mirrors the dark cabin
          #if NUM_DIR_LIGHTS > 0
          float c = dot(-geometryViewDir, directLight.direction), g = .6, hg = (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5);
          reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * hg * gDirt * .18 * RECIPROCAL_PI;   // glare into the sun
          #endif
        }`)
      .replace('#include <opaque_fragment>', `{
        float f = 1. - saturate(dot(normal, geometryViewDir)), Fr = (mix(.13, .06, lampG) + .87 * f * f * f * f * f) * mix(1., .2, gInner) * (1. - max(gDirt, gFrame));
        float ad = diffuseColor.a, a = 1. - (1. - ad) * (1. - Fr);
        #ifdef TONE_MAPPING
        // drawn straight to the display (Quest): blended after tone mapping, so a bright reflection (sky, sun) must also cover
        a = max(a, min(1., dot(totalSpecular, vec3(.333)) * toneMappingExposure * 1.2));
        #endif
        outgoingLight = (totalDiffuse * ad + totalSpecular) / max(a, .01) + totalEmissiveRadiance; diffuseColor.a = a; }
        #include <opaque_fragment>`);
    carEnv(sh);
  };
  mat.customProgramCacheKey = () => 'glassdirt18';
}
// ---- brake discs glow when hot: per-wheel temperature (instance attribute aHeat, C above ambient) drives a
// blackbody-like emission on the friction ring (not the hat): dull red from ~550 C, orange-yellow toward 900 C.
// The road's dust lies on the hat, in the slots and on the outer edge; the pads sweep the ring between them clean, in rings.
function discGlow(im, node, c0, U) {
  const g = im.geometry, heat = new THREE.InstancedBufferAttribute(new Float32Array(4), 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aHeat', heat); im.userData.heat = heat;
  g.computeBoundingBox(); const bb = g.boundingBox, rMax = Math.max(bb.max.y - bb.min.y, bb.max.z - bb.min.z) * 0.5, ctr = bb.getCenter(new THREE.Vector3());
  const m = im.material = im.material.clone();
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uDirt: U.uDirt, uDirtCol: U.uDirtCol });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat; varying float vHeat; varying vec2 vDisc;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHeat = aHeat; vDisc = (position.yz - vec2(${ctr.y.toFixed(4)}, ${ctr.z.toFixed(4)})) / ${rMax.toFixed(4)};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat; varying vec2 vDisc; uniform float uDirt; uniform vec3 uDirtCol; float dRing, dDust;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float r = length(vDisc), px = fwidth(r); dRing = smoothstep(.55, .68, r);
          float swept = smoothstep(.62, .66, r) * (1. - smoothstep(.95, .975, r)), slot = 1. - smoothstep(.025, .07, dot(diffuseColor.rgb, vec3(.333)));
          dDust = (.45 + .5 * uDirt) * mix(1. - .8 * (1. - smoothstep(.36, .44, r)), .12 + .5 * slot, swept);   // (the hub's bore, seen through the rim's middle, stays a dark hole)
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .72 + .1 * sin(r * 190.) + .07 * sin(r * 463.), swept * (1. - smoothstep(.004, .012, px))), uDirtCol * .8, dDust); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .95, dDust);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1. - dDust;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float t = clamp((vHeat - 520.) / 420., 0., 1.);   // 0 at ~550 C, 1 at ~940 C
          vec3 bb = mix(vec3(.6, .03, 0.), vec3(2.2, .75, .12), t * t) * t;
          totalEmissiveRadiance += bb * dRing * 6.; }`);
  };
  m.customProgramCacheKey = () => 'discglow3';
}
// exhaust flame: a short additive burst at the tailpipe (crossed quads along the pipe + a disc facing back),
// procedural flickering core (blue-white at the pipe, orange tongue), ~70-140 ms per bang. No light (a point
// light would recompile every lit program).
function exhaustFlame(at, model) {
  const g = new THREE.BufferGeometry(), P = [], UV = [];
  const quad = (ax) => { for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const w = (u - 0.5) * 0.24; P.push(ax ? w : 0, ax ? 0 : w, -v * 0.55); UV.push(u, v); } };
  quad(0); quad(1);
  for (let i = 0; i < 8; i++) for (const k of [0, i, i + 1]) { const a = k / 8 * 6.283; P.push(k ? Math.cos(a) * 0.09 : 0, k ? Math.sin(a) * 0.09 : 0, -0.02); UV.push(k ? 0.5 + Math.cos(a) * 0.5 : 0.5, k ? 0.5 + Math.sin(a) * 0.5 : 0.5); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  const n = P.length / 3, disc = new Float32Array(n); disc.fill(1, 12); g.setAttribute('aDisc', new THREE.BufferAttribute(disc, 1));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uT: { value: 0 }, uL: { value: 1 }, uE: { value: 3 } },
    vertexShader: 'attribute float aDisc; uniform float uL; varying vec2 vU; varying float vD; void main(){ vU = uv; vD = aDisc; vec3 p = position; p.z *= uL; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: `uniform float uK, uT, uE; varying vec2 vU; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      void main(){
        float a;
        vec3 c;
        if (vD > .5) { float r = length(vU - .5) * 2.; a = (1. - smoothstep(.2, 1., r)); c = mix(vec3(1., .95, .85), vec3(1., .45, .1), r); }
        else { float x = abs(vU.x - .5) * 2., v = vU.y, w = .85 - .7 * v + (n(vec2(v * 6. - uT * 30., uT * 7.)) - .5) * .4;
          a = (1. - smoothstep(w * .5, w, x)) * (1. - smoothstep(.35, 1., v)) * (.6 + .6 * n(vec2(x * 4., v * 9. - uT * 40.)));
          c = mix(mix(vec3(.55, .65, 1.), vec3(1., .85, .5), smoothstep(.0, .15, v)), vec3(1., .35, .05), smoothstep(.2, .8, v)); }
        gl_FragColor = vec4(c * a * uK * uE, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const m = new THREE.Mesh(g, mat); m.position.set(at[0], at[1], at[2]); m.visible = false; m.frustumCulled = false; m.renderOrder = 4; model.add(m);
  let k = 0, t = 0;
  return {
    fire(s) { k = Math.max(k, 0.7 + 0.3 * Math.min(1, s)); t = Math.random() * 10; mat.uniforms.uL.value = 0.6 + Math.random() * 0.9; m.rotation.z = Math.random() * 6.28; },
    update(dt) { if (k <= 0) { m.visible = false; return; } t += dt; k -= dt / 0.11; mat.uniforms.uK.value = Math.max(0, k); mat.uniforms.uE.value = Math.min(3, 3 / (LOOK.exposure || 1)); mat.uniforms.uT.value = t; m.visible = k > 0; },
  };
}
// ---- cabin: what a stripped rally cockpit is made of, told apart by the atlas colour: black flocked dash and matt
// trim (never pure black: ~3 % grey, a fine fuzz that lightens toward grazing angles), painted cage and floor (satin,
// chipped here and there). Light (no GTAO in VR): it comes in through the windscreen and the side windows, so faces
// turned to the glass are lit and those turned to the seats or the roof are not; the footwell and the seat bottoms are
// caves. The bright road outside bounces a little back up onto the lower half.
function cabinLook(m, U) {
  const colour = m.vertexColors ? '#include <color_fragment>' : '#include <map_fragment>';   // (the kit is painted by vertex colour, the GLB by its atlas)
  m.roughness = Math.max(m.roughness ?? 0.5, m.metalness > 0.5 ? 0.42 : 0.62);
  m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.8); m.metalness = Math.min(m.metalness, 0.6);
  if ('clearcoat' in m) m.clearcoat = 0;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, GLOW);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vCabP, vCabN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCabP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz; vCabN = mat3(uCarInv) * inverseTransformDirection(transformedNormal, viewMatrix);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCabP, vCabN; float cabMatt, cabRoof; vec3 cabN;\n${GLOW_GLSL}\n#undef HL_INDOORS\n#define HL_INDOORS (1. + .2 * smoothstep(.1, -.7, vCabP.z))   // little of it gets past the seats: the rear hoop was the brightest thing in the rear-view mirror\n${GRIME_GLSL}`)
      .replace(colour, `${colour}
        { cabN = normalize(vCabN) * (gl_FrontFacing ? 1. : -1.);
          float l = dot(diffuseColor.rgb, vec3(.3, .6, .1)); cabMatt = 1. - smoothstep(.02, .07, l);
          vec4 g = grimeAt(vCabP * 3., cabN); float grain = (g.a - .5) * .7 * (1. - smoothstep(3., 13., grimePx));   // ~1 mm grain, gone before it could shimmer
          vec4 c = grimeAt(vCabP * 7. + 3.1, cabN); float chip = cover(c.g, .02, mix(.03, .5, smoothstep(1.6, 8., grimePx))) * smoothstep(.2, .4, l);
          diffuseColor.rgb = max(diffuseColor.rgb, vec3(.03, .031, .033)) * (1. + grain * mix(.12, .9, cabMatt)) * (1. - .5 * chip) * (.94 + .12 * c.b);
          // the roof: grey felt glued to the skin, sagging a little between the roof bows it is stitched along
          cabRoof = smoothstep(.55, .8, -cabN.y) * smoothstep(1.325, 1.345, vCabP.y) * cabMatt;
          vec2 rq = vCabP.xz / vec2(.31, .235); vec2 rd = abs(fract(rq + vec2(.5, .3)) - .5) * vec2(.31, .235); float rl = min(rd.x, rd.y), rw = fwidth(rl) + .0012;
          float seam = 1. - smoothstep(.0008, .0008 + rw, rl), st = step(.4, fract((rd.x < rd.y ? vCabP.z : vCabP.x) * 240.)) * (1. - smoothstep(.0025, .005, rw));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.112, .103, .114) * (1. + grain * .5) * (.55 + .45 * smoothstep(0., .05, rl)) * (1. - .5 * seam * (1. - .5 * st)), cabRoof); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor * .85, .95, cabMatt);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1. - cabMatt;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float h = smoothstep(.25, 1.1, vCabP.y), lit = dot(cabN, normalize(vec3(clamp(vCabP.x * 2.5, -.8, .8), .45, .75)));
          float cav = mix(.45, 1., h) * mix(.7, 1.2, smoothstep(-.7, .9, lit)), nv = 1. - saturate(dot(normal, geometryViewDir));
          #ifndef TONE_MAPPING
          cav *= 1.7;   // PC: the screen-space occlusion pass (1.6 m radius) finds everything in a cabin occluded; this carries the light the windows let in
          #endif
          reflectedLight.indirectDiffuse *= cav * mix(1.4, 2.4, cabMatt); reflectedLight.indirectSpecular *= cav * cav * .6; reflectedLight.directDiffuse *= mix(.6, 1., h);
          reflectedLight.indirectDiffuse += iblIrradiance * RECIPROCAL_PI * cav * cabMatt * .07 * nv * nv * nv;
          reflectedLight.directDiffuse += diffuseColor.rgb * dashGlow(vCabP, cabN); }`);   // the fuzz of the flocking
  };
  m.customProgramCacheKey = () => 'cabin7' + colour.length;
}
// The steering wheel: the light of the screens on top of its own material, and its rim in suede: the model paints it
// flat black, which at arm's length is a hole in the picture. A dark grey nap (brushed lighter in patches where the hands
// work it) with the seam along its inside, a slanted stitch every 4 mm. toWheel: geometry -> wheel frame (hub at the origin,
// z along the column toward the dash)
function wheelLook(m, U, toWheel) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, GLOW, { uCarInv: U.uCarInv, uToWheel: { value: toWheel } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv, uToWheel; varying vec3 vCabP, vCabN, vRim;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCabP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz; vCabN = mat3(uCarInv) * inverseTransformDirection(transformedNormal, viewMatrix); vRim = (uToWheel * vec4(position, 1.)).xyz;');
    sh.fragmentShader = matteIBL(sh.fragmentShader).replace('#include <common>', `#include <common>\nvarying vec3 vCabP, vCabN, vRim;\n${GLOW_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float r = length(vRim.xy); diffuseColor.rgb = max(diffuseColor.rgb, vec3(.013));   // no pigment is blacker
          if (r > .1455) {
            vec3 q = vRim * 1000.; float px = length(fwidth(q)), near = 1. - smoothstep(.3, 1.1, px);   // mm; mm per pixel
            float nap = fract(sin(dot(floor(q * 1.6), vec3(12.99, 78.23, 37.72))) * 43758.5), worn = .5 + .5 * sin(q.x * .06 + sin(q.y * .09) * 2.) * sin(q.y * .05 + q.z * .15);
            float s = atan(vRim.y, vRim.x) * 161. + q.z * .8, d = q.z + 6., in_ = step(r, .158);
            float groove = in_ * (1. - smoothstep(.3, .5 + px, abs(d))), stitch = in_ * (1. - smoothstep(1.9, 1.9 + px, abs(d))) * smoothstep(.62 - .2 * px, .62 + .2 * px, abs(fract(s * .25) - .5) * 2.) * near;
            vec3 suede = vec3(.027, .0265, .027) * (.85 + .3 * worn) * (1. + near * (nap - .5) * .7) * (1. - .6 * groove);
            diffuseColor.rgb = max(diffuseColor.rgb, mix(suede, vec3(.20, .21, .23), stitch * .8));
          } }`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.directDiffuse += max(diffuseColor.rgb, vec3(.03)) * dashGlow(vCabP, normalize(vCabN));');
  };
  m.customProgramCacheKey = () => 'wheel3';
}
// the maker's sticker on the right spoke is a quad of its own: leave the spoke bare. area: [x0, y0, x1, y1] in the texture
const WHEEL_STICKER = [655 / 1024, 884 / 1024, 835 / 1024, 945 / 1024];
function peel(g, [x0, y0, x1, y1]) {
  const uv = g.attributes.uv, i = g.index, on = k => { const u = uv.getX(k), v = uv.getY(k); return u > x0 && u < x1 && v > y0 && v < y1; }, keep = [];
  for (let t = 0; t < i.count; t += 3) { const a = i.getX(t), b = i.getX(t + 1), c = i.getX(t + 2); if (!(on(a) && on(b) && on(c))) keep.push(a, b, c); }
  g.setIndex(keep);
}
// dirt rates: metres of driving to fully coat, the colour of the film each surface leaves, and the clods' brightness
// against it (gravel: damp lumps, darker than the dry dust; snow: white powder over the grey film of melt and salt).
// d0: how dirty the car comes to the start: it has driven the day's earlier stages, a rally car is never showroom clean
const DIRT = {
  gravel: { m: 9000, c: [0.47, 0.39, 0.30], w: 0.8, d0: .36 }, mud: { m: 2600, c: [0.20, 0.15, 0.10], w: 0.8, d0: .5 }, sand: { m: 6000, c: [0.62, 0.46, 0.32], w: 0.9, d0: .36 },
  snow: { m: 11000, c: [0.50, 0.52, 0.55], w: 1.6, d0: .4 }, ice: { m: 16000, c: [0.50, 0.52, 0.55], w: 1.5, d0: .4 }, grass: { m: 7000, c: [0.25, 0.22, 0.15], w: 0.85, d0: .36 },
  asphalt: { m: 40000, c: [0.17, 0.165, 0.155], w: 0.8, d0: .18 },
};

// road albedo per surface (what the paint mirrors below the car: carEnv)
const ROAD_ALB = { gravel: [0.34, 0.28, 0.21], mud: [0.15, 0.115, 0.085], sand: [0.46, 0.34, 0.24], snow: [0.68, 0.7, 0.74], ice: [0.55, 0.6, 0.66], asphalt: [0.09, 0.09, 0.09], grass: [0.12, 0.13, 0.08] };

// ---- live displays
function canvasTex(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { c, x: c.getContext('2d'), t }; }
// the display quad's UVs pointed into a sprite sheet: stretch them over the whole canvas
function displayMesh(node, cv) {
  node.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry = o.geometry.clone(), uv = g.attributes.uv; if (!uv) return;
    let a = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < uv.count; i++) { a[0] = Math.min(a[0], uv.getX(i)); a[1] = Math.min(a[1], uv.getY(i)); a[2] = Math.max(a[2], uv.getX(i)); a[3] = Math.max(a[3], uv.getY(i)); }
    const f = new Float32Array(uv.count * 2); for (let i = 0; i < uv.count; i++) { f[i * 2] = (uv.getX(i) - a[0]) / (a[2] - a[0] || 1); f[i * 2 + 1] = (uv.getY(i) - a[1]) / (a[3] - a[1] || 1); }
    g.setAttribute('uv', new THREE.BufferAttribute(f, 2));
    o.material = new THREE.MeshBasicMaterial({ map: cv.t, toneMapped: false });
  });
}
// quantized (KHR_mesh_quantization) geometry -> float in the model frame (dents edit positions)
function toFloat(o, m) {
  const g = o.geometry.clone();
  for (const k of ['position', 'normal']) { const a = g.attributes[k]; if (!a) continue; const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(f, 3)); }
  g.applyMatrix4(m); g.computeBoundingSphere(); g.computeBoundingBox(); o.geometry = g; o.matrix.identity(); o.matrix.decompose(o.position, o.quaternion, o.scale);
}

export async function buildCar(seedText = '1977', opts = {}) {
  const id = CARS[opts.id] ? opts.id : DEFAULT_CAR;
  const roadCar = !!CARS[id].road, G = carSpec(id).car;   // G: this car's own geometry (another player's need not be the chosen car's)
  const lod = opts.lod ?? (String(seedText).startsWith('ghost') ? 1 : 0);   // other players' cars (src/net/net.js) get LOD1
  const [gltf, info] = await load(id, lod);
  // the player's car: LOD1 for the shadow proxy (and the chase-view cabin on Quest), the cockpit masks on Quest
  const player = lod === 0, lite = player && !!opts.lite;
  const [lo, masks] = player ? await Promise.all([opts.shadowProxy === false && !lite ? null : load(id, 1).then(r => r[0], () => null), lite ? cockpitMasks(id) : null]) : [null, null];
  const src = gltf.scene.clone(true);   // shares geometry and textures with other instances
  const part = name => src.getObjectByName(name);
  const root = new THREE.Group(); root.name = 'car-' + id;
  // model frame (ground, axle midpoint) -> cog frame
  const wf = (info.wheels[0].c[2] + info.wheels[1].c[2]) / 2;
  const model = new THREE.Group(); model.position.set(0, -G.cogH, G.front - wf); root.add(model);
  const U = { uGrime: { value: grimeTexture() }, uDirt: { value: 0 }, uDirtW: { value: DIRT.gravel.w }, uDirtCol: { value: new THREE.Color().fromArray(DIRT.gravel.c) }, uCarInv: { value: new THREE.Matrix4() }, uRainC: MU.uRain, uWetC: MU.uWet, uTimeC: MU.uTime, uCarV: { value: 0 }, uInner: { value: 0 },
    // carEnv: road frame at the car (direction x / z, the car's offset across, half width; w = 0: no road), road albedo, car pose
    uRoadF: { value: new THREE.Vector4(1, 0, 0, 0) }, uRoadA: { value: new THREE.Color(0.36, 0.3, 0.23) }, uCarM: { value: new THREE.Matrix4() }, uCarPos: { value: new THREE.Vector3() },
    uCorrC: MU.uCorr, uGroundE: MU.uGroundE, uVergeL: MU.uVergeL };
  const mats = {}, once = (m, f, kind = '') => { const k = m.uuid + kind; return mats[k] ??= f(m); };   // (rallycar: one source material on tyres, hubs and brakes, each kind gets its own)
  // ---- paint: clear coat over the livery, dirt; own float geometry per car (dents)
  const paint = new THREE.Group(), deformables = [], srcPaint = part('paint'); paint.name = 'paint';
  if (srcPaint) {
    src.updateMatrixWorld(true); const ms = []; srcPaint.traverse(o => { if (o.isMesh) ms.push(o); });
    for (const o of ms) {
      o.material = once(o.material, m => { const p = new THREE.MeshPhysicalMaterial({ map: m.map, normalMap: m.normalMap, roughness: 0.3, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15 }); p.name = 'paint'; addDirt(p, U, 'paint'); return p; });
      const mw = o.matrixWorld.clone(); toFloat(o, mw); paint.add(o); if (lod === 0) markPanelGaps(o);   // own float geometry per car (dents)
      if (lod === 0) deformables.push({ geo: o.geometry, rest: o.geometry.attributes.position.array.slice() });   // geo: the whole mesh (the cockpit view may draw a subset)
    }
    model.add(paint);
  }
  // ---- glass: reflective tinted glass, no transmission pass (Quest)
  const glass = part('glass');
  let windows = null;   // the windows' material (the GLB has a second one for the lamp covers)
  if (glass) { glass.traverse(o => { if (o.isMesh) { o.material = once(o.material, m => { const g = new THREE.MeshPhysicalMaterial({ color: 0x1c2328, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.3, envMapIntensity: 2, specularIntensity: 1, depthWrite: false, side: lod ? THREE.FrontSide : THREE.DoubleSide, forceSinglePass: true }); if (lod === 0) glassDirt(g, U); if (m.name === 'mat_25') windows = g; return g; }); o.renderOrder = 2; o.castShadow = false; } }); model.add(glass); }
  // ---- body trim, interior, driver
  const body = part('body'), interior = part('interior'), driver = part('driver');
  // kind: which dirt it gets (GRIME; null: none), M: a wheel part's frame. The GLB's untextured black parts are pure
  // black: black plastic and rubber return 2-3 % of the light, or their form is lost
  const tweak = (kind, M) => o => { if (!o.isMesh) return; o.material = once(o.material, m => {
    const c = m.clone(); if (c.transmission) c.transmission = 0; if (kind) addDirt(c, U, kind, M);
    if (!c.map && c.color.r + c.color.g + c.color.b < 0.02) { c.color.setScalar(kind === 'tyre' ? 0.028 : 0.022); c.metalness = 0; if (kind === 'tyre') c.roughness = 0.85; }
    return c; }, kind); };
  if (body) { body.traverse(tweak('trim')); if (lod === 0 && id === 'fabia') { hideVentKnob(body); body.traverse(o => { if (o.isMesh && o.material.name === 'mat_7') addProjectors(o); }); } model.add(body); }
  if (interior) { interior.traverse(o => { if (!o.isMesh) return; o.material = once(o.material, m => { const c = m.clone(); if (c.transmission) c.transmission = 0; cabinLook(c, U); return c; }); }); model.add(interior); }
  if (driver) model.add(driver);
  // ---- start numbers, plates, names (src/car/decals.js): the player's car, from outside
  let decals = null;
  if (lod === 0 && id === 'fabia') {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.38, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, name: 'decals' });
    addDirt(m, U, 'decal'); plateLamp(m); decals = new THREE.Group(); decals.name = 'decals'; const d = carDecals({ paint, glass }, model, m); decals.add(d); model.add(decals);
    deformables.push({ geo: d.geometry, rest: d.geometry.attributes.position.array.slice(), flat: true });
  }
  // pedals, handbrake and shift lever cut out of the interior so they can move (player car only)
  const controls = lod === 0 ? buildControls(id, interior, model) : null;
  // the driver's door opens for getting in (src/ui/entry.js); player car only
  const door = lod === 0 ? buildDoor(id, [paint, body, glass, interior, decals], model) : null;
  const proxied = !!lo;   // the LOD1 shadow proxy casts for the hull (built below)
  for (const o of [paint, body, glass, interior, driver]) o?.traverse(m => { if (m.isMesh) { m.castShadow = o !== glass && (!proxied || o === driver); m.receiveShadow = true; } });
  // ---- wheels: wrapper (suspension + steer, cog frame) > spinner > offset (model frame -> wheel centre)
  // Tyres, rims and discs that are single meshes on all four wheels are drawn instanced (one draw per kind):
  // wheel 0's geometry, turned 180 deg about the vertical for the other side; matrices written in sync().
  const wheels = [], c0 = info.wheels[0].c, wInst = [];
  src.updateMatrixWorld(true);
  const flip = i => Math.sign(info.wheels[i].c[0]) !== Math.sign(c0[0]) ? new THREE.Matrix4().makeRotationY(Math.PI) : new THREE.Matrix4();
  const wheelIM = (geo, mat, node) => {   // node: the source mesh's matrix in the model frame (identity for baked geometry)
    const im = new THREE.InstancedMesh(geo, mat, 4); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.8);   // the car's wheels in the root frame (instances move a few cm)
    im.userData.ownShadow = true;   // look.js CasterSets: not a static instanced caster (matrices change every frame)
    const B = [0, 1, 2, 3].map(i => flip(i).multiply(new THREE.Matrix4().makeTranslation(-c0[0], -c0[1], -c0[2])).multiply(node));
    root.add(im); wInst.push({ im, B }); return im;
  };
  const instKinds = {};
  for (const n of ['tyre', 'rim', 'disc']) {
    const ps = [0, 1, 2, 3].map(i => part(n + i)); if (!ps.every(p => p?.isMesh)) continue;
    const WM = new THREE.Matrix4().makeTranslation(-c0[0], -c0[1], -c0[2]).multiply(ps[0].matrixWorld);   // geometry -> wheel centre
    tweak(n === 'disc' ? null : n, WM)(ps[0]);
    const built = n === 'tyre' && lod === 0 && !roadCar && !ps[0].material.map, W0 = info.wheels[0];   // an untextured tyre (fabia.glb) is a ruin of a scan: built instead
    if (built) WM.identity();
    const geo = built ? tyreGeometry(W0.r, W0.width) : n === 'disc' && lod === 0 ? ps[0].geometry.clone() : ps[0].geometry;
    const im = instKinds[n] = wheelIM(geo, ps[0].material, built ? new THREE.Matrix4().makeTranslation(...c0) : ps[0].matrixWorld.clone());
    im.castShadow = !proxied; im.receiveShadow = true;
    if (n === 'disc' && lod === 0) discGlow(im, ps[0].matrixWorld, c0, U);
    if (built) tyreLook(im.material);
  }
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Group(), spinner = new THREE.Group(), c = info.wheels[i].c;
    const off = new THREE.Group(); off.position.set(-c[0], -c[1], -c[2]); spinner.add(off);
    const hubOff = new THREE.Group(); hubOff.position.copy(off.position);
    for (const n of ['tyre', 'rim', 'disc']) { if (instKinds[n]) continue; const p = part(n + i); if (p) { p.traverse(tweak(n === 'disc' ? null : 'trim')); off.add(p); } }
    const hub = part('hub' + i); if (hub) { hub.traverse(tweak('trim')); hubOff.add(hub); }
    w.add(spinner, hubOff); w.userData.spinner = spinner;
    w.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    w.position.set((i % 2 === 0 ? 1 : -1) * G.track / 2, G.wheelR - G.cogH, i < 2 ? G.front : -G.rear);
    root.add(w); wheels.push(w);
  }
  // ---- steering wheel: sw (cog frame, at the hub, local z along the column toward the dash) turns about z
  const S = info.sw, sw = new THREE.Group(); sw.name = 'steering';
  sw.position.set(S.hub[0], S.hub[1], S.hub[2]).add(model.position); sw.rotation.x = S.tilt;
  const swa = new THREE.Group(); swa.rotation.x = -S.tilt; const swb = new THREE.Group(); swb.position.set(-S.hub[0], -S.hub[1], -S.hub[2]); swa.add(swb); sw.add(swa);
  const swNode = part('sw'); if (swNode) { swNode.traverse(tweak(null)); swb.add(swNode); }
  if (swNode && lod === 0 && !roadCar) {
    sw.updateMatrixWorld(true); const inv = sw.matrixWorld.clone().invert();
    swNode.traverse(o => { if (!o.isMesh) return; if (id === 'fabia') peel(o.geometry, WHEEL_STICKER); wheelLook(o.material, U, inv.clone().multiply(o.matrixWorld)); });
  }
  root.add(sw);
  // ---- eye: the driver's head, from the steering hub
  const e = CARS[id].eye, eye = new THREE.Vector3(S.hub[0] + e[0], S.hub[1] + e[1], S.hub[2] + e[2]).add(model.position);
  // ---- live displays: shift lights + gear (fabia), LCD (rallycar)
  const cockpit = new THREE.Group(); model.add(cockpit);
  const disp = {};
  // fabia: its own instruments and what else the cabin lacks (src/car/cabinKit.js); seats only, not in the chase view
  const kit = lod === 0 && id === 'fabia' && interior ? cabinKit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0, name: 'cabin-kit' })) : null, screens = kit ? instruments() : null;
  if (kit) { cabinLook(kit.material, U); model.add(kit); cockpit.add(screens.mesh); }
  else for (const [n, w, h] of [['disp_shift', 256, 64], ['disp_gear', 64, 128], ['disp_lcd', 512, 256]]) { const p = part(n); if (!p) continue; disp[n] = canvasTex(w, h); displayMesh(p, disp[n]); cockpit.add(p); }
  // the road cars' dials: needles on their spindles (`tick`: where each mark lies from the spindle, px of the 1024 x 512 dial picture)
  const dials = lod ? [] : (CARS[id].gauges || []).flatMap(({ node, of, c, n, at, tick }) => {
    const p = part(node); if (!p) return [];
    if (tick) { let a0 = 0, was = 0; at = tick.map(([v, x, y], i) => { let a = Math.atan2(x * .3167, y * .224) * -180 / Math.PI; if (!i) a0 = a; a -= a0; while (a < was - 1e-3) a += 360; was = a; return [v, a]; }); }
    const o = new THREE.Group(), off = new THREE.Group(); o.position.set(...c); off.position.set(-c[0], -c[1], -c[2]); p.traverse(tweak(null)); off.add(p); o.add(off); model.add(o); return [{ o, of, at, n: new THREE.Vector3(...n) }];
  });
  const lit = [];   // their dials and needles are backlit once it is dark
  if (roadCar && !lod) for (const o of [interior, ...dials.map(d => d.o)]) o?.traverse(q => { for (const m of [q.material].flat()) if (m && /INT_Decals|p_Speed|^needle$/.test(m.name) && !lit.includes(m)) { m.emissive = m.map ? new THREE.Color(1, .95, .85) : m.color.clone(); m.emissiveMap = m.map; m.emissiveIntensity = 0; lit.push(m); } });
  const trip = { m: 0, t: 0 };   // driven since the start, time in motion (the trip meter)
  let lastDraw = '';
  const drawGauges = (s) => {
    if (screens) { if (cockpit.visible) screens.draw({ ...s, trip: trip.m, avg: trip.t > 1 ? trip.m / trip.t * 3.6 : 0 }); return; }
    const rpm = s.rpm, f = Math.min(1, Math.max(0, (rpm - 4200) / (7400 - 4200))), gear = String(s.gear), key = gear + Math.round(f * 12) + Math.round(s.kmh);
    if (key === lastDraw) return; lastDraw = key;
    if (disp.disp_shift) { const { x, c, t } = disp.disp_shift; x.fillStyle = '#050505'; x.fillRect(0, 0, c.width, c.height); const n = 10; for (let i = 0; i < n; i++) { const on = f * n > i + 0.5, col = i < 4 ? '#2bff4a' : i < 7 ? '#ffb000' : '#ff2020'; x.fillStyle = on ? col : '#1a1d1f'; x.beginPath(); x.arc(14 + i * 25.5, 32, 10, 0, 7); x.fill(); } t.needsUpdate = true; }
    if (disp.disp_gear) { const { x, c, t } = disp.disp_gear; x.fillStyle = '#050505'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = f > 0.95 ? '#ff2a20' : '#ff7a10'; x.font = 'bold 118px ui-monospace,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(gear, 32, 68); t.needsUpdate = true; }
    if (disp.disp_lcd) {
      const { x, c, t } = disp.disp_lcd; x.fillStyle = '#05070a'; x.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < 20; i++) { x.fillStyle = i / 20 < Math.min(1, rpm / 8000) ? (i > 16 ? '#ff3030' : i > 13 ? '#ffc400' : '#3ccf5a') : '#1c2228'; x.fillRect(16 + i * 24, 16, 20, 36); }
      x.fillStyle = '#e8eaed'; x.font = 'bold 120px ui-monospace,monospace'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(gear, 120, 200);
      x.font = 'bold 72px ui-monospace,monospace'; x.fillText(Math.round(s.kmh), 340, 170); x.font = '28px system-ui'; x.fillStyle = '#8d99a6'; x.fillText('km/h', 340, 215); x.fillText(Math.round(rpm) + ' rpm', 340, 248);
      t.needsUpdate = true;
    }
  };
  // ---- shadow proxy (player's car): the LOD1 hull merged into one shadow-only draw, LOD1 tyres instanced
  let shadowOnly = [];
  if (lo) {
    lo.scene.updateMatrixWorld(true);
    const hull = [], under = (o, n) => { for (let x = o; x; x = x.parent) if (x.name === n) return true; return false; };
    lo.scene.traverse(o => { if (o.isMesh && (under(o, 'paint') || under(o, 'body') || o.name === 'interior')) hull.push(bakeGeo(o, ['position'])); });
    // a floor pan (the LOD1 hull has none): no light through the windows onto the road inside the car's own shadow; short and
    // narrow enough that its square corners stay inside the bumpers' slanted ones (they threw a dark spot on the front lip)
    const pan = new THREE.BoxGeometry(1.36, 0.05, roadCar ? 3.8 : 3.1).translate(0, 0.21, 0.02); pan.deleteAttribute('normal'); pan.deleteAttribute('uv'); hull.push(pan);
    if (!roadCar) for (const s of [-1, 1]) { const m = new THREE.BoxGeometry(0.13, 0.075, 0.02).translate(s * 0.834, 0.945, 0.6); m.deleteAttribute('normal'); m.deleteAttribute('uv'); hull.push(m); }   // the mirrors' glasses
    const g = hull.length > 3 ? mergeGeometries(hull) : null;
    if (g) {
      g.computeBoundingSphere();
      const proxy = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); proxy.name = 'shadow-proxy';
      proxy.castShadow = true; proxy.receiveShadow = false; proxy.visible = false; model.add(proxy); shadowOnly.push(proxy);
    }
    const t0 = lo.scene.getObjectByName('tyre0');
    if (t0?.isMesh && instKinds.tyre) { const im = wheelIM(bakeGeo(t0, ['position']), new THREE.MeshBasicMaterial(), new THREE.Matrix4()); im.name = 'shadow-tyres'; im.castShadow = true; im.visible = false; shadowOnly.push(im); }
  }
  // ---- Quest (lite): cockpit view draws only the exterior triangles visible from the seat (masks), chase view
  // draws the LOD1 cabin; parts with only a few sliver triangles seen from the corners of the head box are hidden
  const cockpitSet = [], SLIVER = 8;
  let wheelsHidden = false, lowCab = null;
  if (masks?.parts) {
    const M = masks.parts, few = n => M[n] && (M[n].raw ?? M[n].seen) <= SLIVER;
    for (const grp of [paint, body, glass]) grp?.traverse(o => {
      const m = o.isMesh && M[o.name], g = o.geometry; if (!m) return;
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3 - (g.userData.added || 0); if (m.tris !== n) return;
      if (few(o.name)) { cockpitSet.push([o, g, null]); return; }
      const bits = atob(m.vis), list = [];
      for (let t = 0; t < n; t++) if (bits.charCodeAt(t >> 3) & (1 << (t & 7))) for (let k = 0; k < 3; k++) list.push(g.index ? g.index.getX(t * 3 + k) : t * 3 + k);
      const cg = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) cg.setAttribute(k, a);
      cg.setIndex(list); cg.boundingSphere = g.boundingSphere; cg.boundingBox = g.boundingBox; cockpitSet.push([o, g, cg]);
    });
    wheelsHidden = !!M.tyre0 && [0, 1, 2, 3].every(i => ['tyre', 'rim', 'disc'].every(n => !part(n + i) || few(n + i)));   // every wheel part masked and unseen
  }
  if (lite && lo && interior?.isMesh && swNode) {
    const li = lo.scene.getObjectByName('interior'), ls = lo.scene.getObjectByName('sw');
    if (li?.isMesh && ls?.isMesh) {
      const gi = bakeGeo(li, ['position', 'normal', 'uv']).scale(.993, 1, 1);   // 4 mm in on each side: the decimated flanges poke through the black trim over the rear windows
      gi.setAttribute('aCtl', new THREE.BufferAttribute(new Uint8Array(gi.attributes.position.count), 1)); gi.setAttribute('aDoor', new THREE.BufferAttribute(new Uint8Array(gi.attributes.position.count), 1));   // controls shader (src/car/controls.js): part 0, at rest
      const mi = new THREE.Mesh(gi, interior.material), ms = new THREE.Mesh(bakeGeo(ls, ['position', 'normal', 'uv']), swNode.isMesh ? swNode.material : ls.material);
      if (swNode.isMesh) { swNode.updateMatrix(); ms.geometry.applyMatrix4(swNode.matrix.clone().invert()); ms.applyMatrix4(swNode.matrix); }   // in the full wheel's own frame: its material places the rim there (wheelLook)
      for (const x of [mi, ms]) { x.visible = false; x.receiveShadow = true; }
      model.add(mi); swb.add(ms); lowCab = { interior: mi, sw: ms };
    }
  }
  if (lod && CARS[id].mirrors) garageGlass(model, CARS[id].mirrors.filter(m => m.rim || m.glass));   // the door mirrors; the player's own: src/render/mirrors.js, in the garage src/ui/turntable.js
  // ---- exhaust flame on overrun / anti-lag (src/fx/audio.js bangs and pops call car.backfire through main.js)
  const flame = lod === 0 && !roadCar ? exhaustFlame(CARS[id].exhaust || [-0.34, 0.27, -1.9], model) : null;
  let view = '';
  // ---- crew: driver (hands on the real rim, head toward the road) and co-driver (reading the book)
  const crew = opts.crew !== false && lod === 0 ? await makeCrew(root, sw, eye, !!driver, { ...opts, controls, model, alone: roadCar, hub: S.hub }) : null;
  // drawn before every other solid thing (sky.js: the sky after them all): the cabin covers half the view from the seat, and
  // what lies behind a pixel that is already there is never shaded. One order for all its parts: they keep their own among them
  root.traverse(o => { if (o.isMesh && !o.renderOrder && !o.material.transparent) o.renderOrder = -0.7; });
  // ---- dents: push paint vertices near the impact toward the car's centre
  const _d = new THREE.Vector3(), centre = new THREE.Vector3(0, 0.65, 0);
  let dirt0 = 0.2, lastT = 0, lastHeatT = 0, dirt = dirt0, dirtSet = false; U.uDirt.value = dirt0;   // the stage's own d0 once the wheels stand on it
  const col = U.uDirtCol.value, tmpC = new THREE.Color();
  // ---- lamps: glowing lamp glass, brake lamps, glare, the light they throw on the world (src/car/lamps.js)
  const lamps = carLamps({ id, model, groups: [paint, body, glass] }), own = player && !String(seedText).startsWith('ghost');
  return {
    lamps,
    ownPaint: CARS[id].paint, id, info, root, model, wheels, sw, eye, cockpit, crew, controls, door, exterior: [paint, body, glass].filter(Boolean), drawGauges, mirrors: lod === 0 ? CARS[id].mirrors : null, look: U,   // look: the shared uniforms (dirt, weather, pose), for the mirrors
    shadowOnly,   // shadow-map-only meshes (src/render/look.js addShadowOnly)
    dent(local, k) {
      if (!deformables.length) return;
      const lx = local.x - model.position.x, ly = local.y - model.position.y, lz = local.z - model.position.z;
      _d.set(centre.x - lx, centre.y - ly, centre.z - lz).normalize();
      for (const d of deformables) {
        const p = d.geo.attributes.position, a = p.array;
        for (let i = 0; i < a.length; i += 3) {
          const dx = a[i] - lx, dy = a[i + 1] - ly, dz = a[i + 2] - lz, dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dd > 0.55 || (Math.abs(a[i]) > (roadCar ? .8 : 0.76) && a[i + 1] > (roadCar ? .94 : 0.89) && a[i + 2] > (roadCar ? .45 : 0.56) && a[i + 2] < 0.74)) continue;   // the mirror housings keep their shape: their glasses are parts of their own
          const f = (1 - dd / 0.55) ** 1.5 * Math.min(1.5, k) * 0.07;
          a[i] += _d.x * f; a[i + 1] += _d.y * f * 0.5; a[i + 2] += _d.z * f;
        }
        p.needsUpdate = true; if (!d.flat) d.geo.computeVertexNormals();   // (decals: separate triangles, their panel's normals stay)
      }
    },
    repair() { for (const d of deformables) { d.geo.attributes.position.array.set(d.rest); d.geo.attributes.position.needsUpdate = true; if (!d.flat) d.geo.computeVertexNormals(); } dirt = dirt0; U.uDirt.value = dirt0; },
    setDirt(v) { dirt = v; dirtSet = true; U.uDirt.value = v; },
    backfire(k = 1) { if (flame) flame.fire(k); },
    // 'cockpit' (desktop cockpit, VR), 'chase' (chase / bonnet camera), 'pre' (pre-stage walk-round: everything whole)
    setView(mode) {
      if (mode === view) return; view = mode;
      const cp = mode === 'cockpit';
      if (driver) driver.visible = !cp; if (crew) crew.view = cp ? 'cockpit' : 'chase';
      // from outside the windows are in the depth buffer (PC): the occlusion pass must see the pane, not darken its
      // reflections by the cabin behind it
      if (windows && !lite) windows.depthWrite = !cp;
      const cull = cp && !this.otherSeat;   // the masks are measured from the driver's seat: the co-driver's seat (main.js sets otherSeat) sees the whole body
      for (const [o, g, cg] of cockpitSet) { o.geometry = cull && cg ? cg : g; o.visible = !cull || !!cg; }
      if (wheelsHidden) for (const { im } of wInst) if (!shadowOnly.includes(im)) im.visible = !cull;
      if (decals) decals.visible = !cp;
      if (kit) kit.visible = mode !== 'chase';
      if (lowCab) { const lc = mode === 'chase'; interior.visible = swNode.visible = !lc; lowCab.interior.visible = lowCab.sw.visible = lc; }
    },
    sync(veh) {
      root.position.copy(veh.p); root.quaternion.copy(veh.q);
      veh.wheels.forEach((wh, i) => {
        const w = wheels[i], sp = w.userData.spinner; w.position.set(wh.mount.x, wh.mount.y - wh.L, wh.mount.z);
        w.rotation.set(0, wh.angle, 0); sp.rotation.x = wh.spin;
        if (wInst.length) { w.updateMatrix(); sp.updateMatrix(); _wm.multiplyMatrices(w.matrix, sp.matrix); for (const { im, B } of wInst) im.setMatrixAt(i, _wm2.multiplyMatrices(_wm, B[i])); }
      });
      for (const { im } of wInst) im.instanceMatrix.needsUpdate = true;
      // brake disc temperature (C above ambient): brake power into ~6 kg of iron, convective cooling that grows
      // with road speed. A stop from 100 km/h adds ~50 C per front disc; glow starts ~550 C (repeated hard stops on tarmac).
      const heat = instKinds.disc?.userData.heat;
      if (heat) { const hdt = Math.min(0.1, Math.max(0, (performance.now() - (lastHeatT || performance.now())) / 1000)); lastHeatT = performance.now();
        const vs = Math.abs(veh.speed || 0);
        veh.wheels.forEach((wh, i) => { const T = heat.array[i], P = (wh.tb || 0) * Math.abs(wh.omega || 0);
          heat.array[i] = Math.max(0, T + (P / 2800 - T * (0.012 + vs * 0.0016)) * hdt); });
        heat.needsUpdate = true; }
      sw.rotation.z = -veh.steer / G.maxSteer * 2.4;
      for (const d of dials) { const v = d.of === 'rpm' ? veh.rpm || 0 : Math.abs(veh.speed || 0) * 2.23694; let i = 1; while (i < d.at.length - 1 && v > d.at[i][0]) i++;
        const [a, b] = [d.at[i - 1], d.at[i]], k = Math.min(1.08, Math.max(0, (v - a[0]) / (b[0] - a[0]))); d.o.quaternion.setFromAxisAngle(d.n, -(a[1] + (b[1] - a[1]) * k) * Math.PI / 180); }
      // dirt from distance driven on loose surfaces (wheels in contact), colour drifts to the surface's
      const now = performance.now(), dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now;
      const sp = Math.abs(veh.speed || 0); U.uCarV.value = sp;
      if (!dirtSet && !veh.wheels.some(wh => wh.contact === false)) { const D = DIRT[veh.wheels[0]?.surf]; if (D) { dirtSet = true; col.setRGB(D.c[0], D.c[1], D.c[2]); U.uDirtW.value = D.w; dirt = dirt0 = D.d0; U.uDirt.value = dirt; } }   // the start's dirt is this stage's own
      for (const m of lit) m.emissiveIntensity = (LOOK.night ? .7 : LAMPS.autoOn ? .3 : 0) / Math.max(LOOK.exposure || 1, .05);
      if (screens && cockpit.visible) { screens.setExposure(LOOK.exposure || 1);
        GLOW.uGlowInv.value = U.uCarInv.value; GLOW.uGlowI.value = (LOOK.night ? 1 : LAMPS.autoOn ? .3 : 0) / Math.max(LOOK.exposure || 1, .05); }   // as bright on screen whatever the exposure; lost in daylight
      if (dt && sp > 0.5) {
        trip.m += sp * dt; trip.t += dt;
        let rate = 0, n = 0;
        for (const wh of veh.wheels) { const D = wh.contact !== false && DIRT[wh.surf]; if (!D) continue; rate += 1 / D.m; tmpC.setRGB(D.c[0], D.c[1], D.c[2]); { const k = Math.min(1, sp * dt / 400); col.lerp(tmpC, k); U.uDirtW.value += (D.w - U.uDirtW.value) * k; } n++; }
        if (n) { dirt = Math.min(1, dirt + rate / 4 * sp * dt * (0.6 + Math.min(1, sp / 25))); U.uDirt.value = dirt; }
      }
      model.updateWorldMatrix(true, false); U.uCarM.value.copy(model.matrixWorld); U.uCarInv.value.copy(model.matrixWorld).invert();
      if (own) { MU.uCarW.value.copy(U.uCarInv.value); MU.uCarOn.value = 1; }   // the road mirrors the player's car (materials.js roadIBL)
      // the road at the car for carEnv: its direction, the car's offset across it, half width; the road colour drifts to
      // the surface under the wheels
      const r = veh.road, n = veh.roadHint;
      if (r && n >= 0 && n < r.N) { const h = r.heading[n], cx = Math.cos(h), sz = Math.sin(h);
        U.uRoadF.value.set(cx, sz, (veh.p.x - r.x[n]) * -sz + (veh.p.z - r.z[n]) * cx, r.width[n] * 0.5); U.uCarPos.value.copy(veh.p);
        const A = ROAD_ALB[veh.wheels[0]?.surf]; if (A && dt) U.uRoadA.value.lerp(tmpC.setRGB(A[0], A[1], A[2]), Math.min(1, dt * 2)); }
      if (controls && dt) controls.update(dt, veh);
      if (flame && dt) flame.update(dt);
      door?.update();
      if (!own) { lamps.state.on = LAMPS.autoOn; lamps.state.high = false; }   // other players' cars: lamps by the conditions (not sent over the net)
      lamps.update(veh, own);
    },
  };
}

const _wm = new THREE.Matrix4(), _wm2 = new THREE.Matrix4();
// a GLB mesh's geometry baked into the model frame as float attributes (LOD1 proxies and the chase cabin)
function bakeGeo(o, keys) {
  const g = new THREE.BufferGeometry();
  for (const k of keys) { const a = o.geometry.attributes[k]; if (!a) continue; const n = a.itemSize, f = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) { f[i * n] = a.getX(i); if (n > 1) f[i * n + 1] = a.getY(i); if (n > 2) f[i * n + 2] = a.getZ(i); }
    g.setAttribute(k, new THREE.BufferAttribute(f, n)); }
  if (o.geometry.index) g.setIndex(new THREE.BufferAttribute(new Uint32Array(o.geometry.index.array), 1));
  g.applyMatrix4(o.matrixWorld); g.computeBoundingSphere(); return g;
}
// The knob of the front windows' sliding vent stands on a pane whose inner face the GLB leaves out: from the seat it is
// a black blob floating beside the mirror. Its triangles are folded into one point (never rasterized).
function hideVentKnob(body) {
  const v = new THREE.Vector3();
  body.traverse(o => {
    const p = o.geometry?.attributes.position; if (!p || o.geometry.userData.knob) return;
    o.geometry.userData.knob = true; o.updateWorldMatrix(true, false);   // (geometry is shared between cars: once)
    const first = [-1, -1];   // per side
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      if (Math.abs(v.x) < 0.65 || Math.abs(v.x) > 0.69 || v.y < 1.095 || v.y > 1.12 || v.z < 0.108 || v.z > 0.127) continue;
      const k = +(v.x > 0); if (first[k] < 0) first[k] = i;
      p.setXYZ(i, p.getX(first[k]), p.getY(first[k]), p.getZ(first[k]));
    }
    p.needsUpdate = true;
  });
}
// ---- crew ---------------------------------------------------------------------------------------------
// The rigged driver / co-driver (src/people/driver.js). The driver's eyes are at the car's eye point (the
// camera in the cockpit view and the VR seat); the co-driver's hips sit on his cushion. Both clips sit
// upright, the bucket seats are reclined: the root moves forward and the spine leans back (recline) so
// the back rests on the seat back and the helmet stays under the roof and in front of the main hoop.
// Driver: hands on the rim of the turning wheel at 9 and 3 (desktop, VR joystick steering), on the VR
// controllers (free hands, src/xr/vr.js crewHands()), the right hand flicks the shift lever and pulls
// the handbrake; feet on the pedals (right foot gas / brake, left foot clutch or footrest, left-foot
// braking when both pedals are down). The camera's body is clipped near the eye (no inside of the
// neck / torso in view) and in VR leans with the player's head. Co-driver: CoDriver clip (book in both
// hands, five-finger gloves: fingers under the cover, thumb on the page; a call lifts an index off the book:
// codriver.gesture()), feet flat in the footwell, glances up at the road now and then.
// legScale / armScale: the model's legs and arms are short for its body: lengthened in the bind pose at load
// (src/people/driver.js stretchLimbs: longer, not thicker) so the feet reach the pedals and the hands the rim
const SEAT = { recline: 0.12, legScale: 1.2, armScale: 1.22, codriverHips: [-0.316, 0.345, -0.19], codriverFeet: { x: 0.1, ankle: [0.29, 0.48], toe: [0.215, 0.63] } };
const BLEND = 0.16;   // s: a foot moving between targets
const LEVER_FIST = 0.035;   // m: the middle of the fist below a lever's top
const HAND_BLEND = 0.2;   // s: a hand moving between targets (rim <-> free VR hand <-> lever), both ways
async function makeCrew(root, sw, eye, hasModelDriver, opts) {
  const { controls, model } = opts;
  const [d, c] = await Promise.all([hasModelDriver ? null : loadDriver({ role: 'driver', proportions: { arm: SEAT.armScale, leg: SEAT.legScale }, gloves: true }), opts.alone ? null : loadDriver({ role: 'codriver', lod: opts.crewLod || 0, proportions: { leg: SEAT.legScale }, gloves: true })]).catch(e => { console.warn('crew', e); return [null, null]; });
  if (!d && !c) return null;
  // rim radius (outermost point of the wheel, less the grip tube), wheel frame at rest
  sw.updateMatrixWorld(true); let R = 0; { const inv = new THREE.Matrix4().copy(sw.matrixWorld).invert(), m = new THREE.Matrix4(), p = new THREE.Vector3(); sw.traverse(o => { const pos = o.geometry?.attributes?.position; if (!pos) return; m.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < pos.count; i += 3) { p.fromBufferAttribute(pos, i).applyMatrix4(m); if (Math.abs(p.z) < 0.08) R = Math.max(R, Math.hypot(p.x, p.y)); } }); }
  R = R > 0.1 && R < 0.26 ? R * 0.92 : 0.17;
  const head = x => x?.model.getObjectByName('mixamorigHead'), top = x => x?.model.getObjectByName('mixamorigHeadTop_End');
  const local = (x, b) => { x.root.updateMatrixWorld(true); return x.root.worldToLocal(b.getWorldPosition(new THREE.Vector3())); };
  const eyeOf = x => { x.root.position.set(0, 0, 0); x.mixer.update(0); x.root.updateMatrixWorld(true); return local(x, head(x)).lerp(local(x, top(x)), 0.42).add(new THREE.Vector3(0, 0, 0.085)); };
  const rec = new THREE.Vector3(0, 0, -SEAT.recline);
  const eyeNow = x => local(x, head(x)).lerp(local(x, top(x)), 0.42).add(new THREE.Vector3(0, 0, 0.085));
  if (d) {   // eyes at the car's eye point once reclined: place, recline, then take out the residual
    const e = eyeOf(d); root.add(d.root);
    d.root.position.set(eye.x - e.x, eye.y - e.y, eye.z - e.z + SEAT.recline);
    d.recline.copy(rec); d.update(0);
    const e2 = eyeNow(d); d.root.position.set(eye.x - e2.x, eye.y - e2.y, eye.z - e2.z); d.eyeRest = e2;
  }
  if (c) {   // hips on the cushion
    eyeOf(c); const h = local(c, c.bones.hips), H = new THREE.Vector3().fromArray(SEAT.codriverHips).add(model.position);
    if (eye.x < 0) H.x = -H.x;   // right-hand drive: the co-driver sits on the left
    root.add(c.root); c.root.position.copy(H).sub(h); c.recline.copy(rec).multiplyScalar(0.6);
  }
  for (const x of [d, c]) x?.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  for (const x of [d, c]) x?.book?.traverse(o => { o.castShadow = false; });   // the pacenote book's shadow is lost in the cabin's
  const footLen = x => x ? local(x, x.bones.Left.foot).distanceTo(local(x, x.bones.Left.toe)) : 0.14, dFoot = footLen(d);
  const V = () => new THREE.Vector3(), C = V(), Nn = V(), look = V(), lft = V(), q = new THREE.Quaternion(), tiny = new THREE.Vector3(1e-4, 1e-4, 1e-4), one = new THREE.Vector3(1, 1, 1);
  const t0 = V(), t1 = V(), f0 = V(), f1 = V(), f1x = V(), eyeW = V();
  // per limb: a target that moves to a new place blends from where the limb was over BLEND seconds
  const limb = () => ({ key: '', t: 1, p: V(), f: V(), th: V(), o: V(), p0: V(), f0: V(), th0: V(), o0: V() });   // point, fingers, thumb, palm offset (src/people/driver.js setHands free.palm)
  const HOLD = new THREE.Vector3(GRIP.palm[0], GRIP.palm[1], 0), FREE = new THREE.Vector3(0.095, 0.028, 0);   // gripping a tube; a hand on a VR controller
  const hand = { Left: limb(), Right: limb() }, foot = { Left: { ankle: V(), toe: V() }, Right: { ankle: V(), toe: V() } };
  const ease = x => x >= 1 ? 1 : x * x * (3 - 2 * x);
  function blendLimb(L, key, p, f, th, o, dt) {
    if (key !== L.key) { L.key = key; L.t = 0; L.p0.copy(L.p); L.f0.copy(L.f); L.th0.copy(L.th); L.o0.copy(L.o); }
    L.t = Math.min(1, L.t + dt / (L.dur || HAND_BLEND)); const k = ease(L.t);
    if (!L.f.lengthSq() || k >= 1) { L.p.copy(p); L.f.copy(f); L.th.copy(th); L.o.copy(o); if (!L.f0.lengthSq()) { L.p0.copy(p); L.f0.copy(f); L.th0.copy(th); L.o0.copy(o); } }
    if (k < 1) { L.p.lerpVectors(L.p0, p, k); L.f.lerpVectors(L.f0, f, k).normalize(); L.th.lerpVectors(L.th0, th, k).normalize(); L.o.lerpVectors(L.o0, o, k); }
  }
  // rim grip frame (GRIP, src/people/hands.js): thumb along the rim toward 12 o'clock, fingers round it toward the dash
  const rimDirs = (p, side, f, th) => {
    const r = t1.subVectors(p, C); r.addScaledVector(Nn, -r.dot(Nn)).normalize(); th.crossVectors(Nn, r).multiplyScalar(side);
    f.copy(Nn).multiplyScalar(Math.cos(GRIP.in)).addScaledVector(r, -Math.sin(GRIP.in)).multiplyScalar(Math.cos(GRIP.up)).addScaledVector(th, Math.sin(GRIP.up));
    return Math.abs(r.dot(f1x.set(1, 0, 0).transformDirection(sw.matrixWorld))) > 0.989;   // within ~8 deg of 9 or 3 o'clock: a spoke is under the fingers
  };
  // pedal pad frame (world): ball of the foot on the pad, ankle behind and above it along the pad face
  const ped = { gas: [V(), V()], brake: [V(), V()], clutch: [V(), V()], rest: [V(), V()], brakeL: [V(), V()] };
  const pedal = (name, out, dx = 0) => {
    // the pivot's world matrix must be this frame's: car.sync() moved the car but only refreshed the model
    // group, so the pivot still held last frame's pose (the feet trailed the car by speed x frame time: at
    // 100 km/h and 72 Hz ~0.4 m backwards, the legs stretched back out of the footwell)
    const P = controls.parts[name]; P.pivot.updateWorldMatrix(true, false);
    const M = P.pivot.matrixWorld, up = f0.copy(P.grip).normalize(), n = f1.set(0, up.z, -up.y);   // n = up x (1,0,0): toward the driver
    out[1].copy(up).multiplyScalar(0.14).addScaledVector(n, 0.025); out[1].x += dx;
    out[0].copy(out[1]).addScaledVector(up, -dFoot * 0.92).addScaledVector(n, 0.075);
    out[0].applyMatrix4(M); out[1].applyMatrix4(M); return out;
  };
  const st = { rb: 0, cl: 0, lb: 0 };
  const handOpts = { center: C, normal: Nn, free: { Left: { fingers: hand.Left.f, thumb: hand.Left.th, palm: hand.Left.o, pose: null }, Right: { fingers: hand.Right.f, thumb: hand.Right.th, palm: hand.Right.o, pose: null } } };
  // glove finger poses (src/people/hands.js): on the rim, on a lever, free on a VR controller / tracked hand
  const P_RIM = { mode: 'rim' }, P_RING = { mode: 'ring' }, P_LEVER = { mode: 'lever' }, P_LAP = { mode: 'open' }, pCtl = { Left: { mode: 'ctrl', trigger: 0, squeeze: 0, touch: false, joints: null }, Right: { mode: 'ctrl', trigger: 0, squeeze: 0, touch: false, joints: null } };
  // where each animated hand is on the rim (world, both sides every frame): src/xr/vr.js keeps a VR hand on the
  // wheel animation until its controller is clearly away from this point
  const animP = { left: V(), right: V() };
  // shuffle steering of the animated hands: g = the hand's grip angle on the rim from its home (rad)
  const SHUFFLE = { lim: 1.2, back: 0.35 }, shuffle = { Left: { g: 0, n: 0 }, Right: { g: 0, n: 0 } };
  let glance = 0, glanceT = 3;
  const api = {
    driver: d, codriver: c, rimR: R, view: 'chase', shuffle, animP,
    // getting in (src/ui/entry.js): the hands start on the lap and reach for the wheel over `dur` seconds
    handsFromLap(dur = 0.6) {
      if (!d) return; d.root.updateMatrixWorld(true);
      for (const [S, x] of [['Left', 0.12], ['Right', -0.12]]) { const L = hand[S]; L.key = 'lap'; L.t = 1; L.dur = dur;
        L.o.copy(FREE); L.p.set(x, 0.12, 0.36); d.root.localToWorld(L.p); L.f.set(0, -0.3, 1).transformDirection(d.root.matrixWorld); L.th.set(0, 1, 0).transformDirection(d.root.matrixWorld); }
    },
    // vr (src/xr/vr.js crewHands()): { eye: world | null, left / right: null (animation) or { p: world palm
    // centre, rim: true (on the wheel rim) | false (fingers / thumb: world grip axes) } }
    update(dt, veh, vr) {
      sw.updateMatrixWorld(true);
      const inCar = this.view === 'cockpit' || !!vr, camLeft = eye.x > 0;
      if (d) {
        C.setFromMatrixPosition(sw.matrixWorld); Nn.set(0, 0, 1).applyQuaternion(sw.getWorldQuaternion(q));
        // right hand to a lever while the animation shifts / pulls the handbrake (not when a VR hand drives it)
        const busy = controls && !vr?.right ? controls.busy : null;
        for (const [S, side, key] of [['Left', 1, 'left'], ['Right', -1, 'right']]) {
          const h = vr?.[key], L = hand[S];
          handOpts.free[S].curl = h && !h.rim ? h.curl ?? 1 : null;   // a free VR hand opens its fingers with the grip button
          if (L.dur && L.t >= 1 && L.key !== 'lap') L.dur = 0;   // the slower reach from the lap is done
          // the animated hand's rim point (also while a VR hand is elsewhere: vr.js measures the controller from it)
          { const sh = shuffle[S], a = (side > 0 ? 0 : Math.PI) + sh.g; animP[key].set(Math.cos(a) * R, Math.sin(a) * R, 0).applyMatrix4(sw.matrixWorld); }
          let pose = P_RIM;
          if (h && !h.rim) {
            t0.copy(h.p);
            if (h.lever) { pose = P_LEVER; t0.addScaledVector(lft.set(0, 1, 0).applyQuaternion(veh.q), -LEVER_FIST); }
            else { pose = pCtl[S]; pose.mode = h.joints ? 'track' : 'ctrl'; pose.trigger = h.trigger ?? 0; pose.squeeze = h.squeeze ?? h.curl ?? 0; pose.touch = !!h.touch; pose.joints = h.joints || null; }
            blendLimb(L, h.lever ? 'vlever' : 'free', t0, h.fingers, h.thumb, h.lever ? HOLD : FREE, dt);
          }
          else if (S === 'Right' && busy) {
            controls.grip(busy, t0); t0.add(lft.set(0, -LEVER_FIST, 0).applyQuaternion(veh.q));   // the fist round the stick, its top level with the thumb
            f0.set(0.12, 0.15, 0.98).applyQuaternion(veh.q).normalize(); f1.set(0, 1, 0).applyQuaternion(veh.q);
            blendLimb(L, busy, t0, f0, f1, HOLD, dt); pose = P_LEVER;
          } else {
            // animated hands: at 9 and 3 on the turning rim; past ~85 deg from there a hand lets go and takes
            // the rim again on the other side of its home (shuffle steering), so the arms never cross the face
            const sh = shuffle[S];
            if (!h) {
              const off = sh.g + sw.rotation.z, otherSet = hand[S === 'Left' ? 'Right' : 'Left'].t >= 1;   // one hand moves at a time
              if (Math.abs(off) > SHUFFLE.lim && otherSet && L.t >= 1) { sh.g = -sw.rotation.z - Math.sign(off) * SHUFFLE.back; sh.n++; }
              else if (sh.g && Math.abs(sw.rotation.z) < 0.15 && Math.abs(off) > 0.2 && otherSet && L.t >= 1) { sh.g = 0; sh.n++; }   // wheel back near the middle: home
              const a = (side > 0 ? 0 : Math.PI) + sh.g; t0.set(Math.cos(a) * R, Math.sin(a) * R, 0).applyMatrix4(sw.matrixWorld);
            } else { t0.copy(h.p); sh.g = 0; }
            if (!rimDirs(t0, side, f0, f1)) pose = P_RING;
            blendLimb(L, h ? 'vrim' : 'rim' + sh.n, t0, f0, f1, HOLD, dt);
          }
          handOpts.free[S].pose = L.key === 'lap' ? P_LAP : pose;
        }
        d.setHands(hand.Left.p, hand.Right.p, handOpts);
        // feet: right foot gas or brake, left foot footrest / clutch, left-foot braking with both pedals down
        if (controls) {
          const I = veh.in || {}, br = I.brake || 0, th = I.throttle || 0, lfb = br > 0.05 && th > 0.1;
          const k = 1 - Math.exp(-dt * 9);
          st.rb += ((br > 0.05 && !lfb ? 1 : 0) - st.rb) * k; st.lb += ((lfb ? 1 : 0) - st.lb) * k; st.cl += ((controls.parts.clutch.a > 0.04 ? 1 : 0) - st.cl) * k;
          pedal('gas', ped.gas); pedal('brake', ped.brake, -0.015); pedal('brake', ped.brakeL, 0.03); pedal('clutch', ped.clutch);
          const lift = lft.set(0, 0.05, -0.04).applyQuaternion(veh.q);
          const R0 = foot.Right, L0 = foot.Left;
          for (let i = 0; i < 2; i++) {
            const k2 = i ? 'toe' : 'ankle';
            R0[k2].lerpVectors(ped.gas[i], ped.brake[i], st.rb).addScaledVector(lift, Math.sin(Math.PI * st.rb));
            // footrest: left of the clutch, the pedal at rest
            ped.rest[i].copy(ped.clutch[i]).add(t1.set(0.09, 0.01, -0.03).applyQuaternion(veh.q));
            L0[k2].lerpVectors(ped.rest[i], ped.clutch[i], st.cl).lerp(ped.brakeL[i], st.lb).addScaledVector(lift, Math.sin(Math.PI * Math.max(st.cl, st.lb)));
          }
          d.setFeet(L0, R0);
        }
        else if (opts.alone && model) {   // a road car: heel on the floor, the right foot between its two pedals, the left on its rest
          const th = veh.in?.throttle || 0, br = veh.in?.brake || 0, k = 1 - Math.exp(-dt * 9); st.rb += ((br > 0.05 ? 1 : 0) - st.rb) * k;
          for (const [S, x, press] of [['Left', .15, 0], ['Right', -.15 + .09 * st.rb, Math.max(th, br)]]) { const F = foot[S];
            model.localToWorld(F.ankle.set(opts.hub[0] + x, .335, opts.hub[2] + .28)); model.localToWorld(F.toe.set(opts.hub[0] + x, .40 - .035 * press, opts.hub[2] + .39 + .02 * press)); }
          d.setFeet(foot.Left, foot.Right);
        }
        // eyes on the road: 20-35 m ahead, into the turn
        const f = veh.forward || look.set(0, 0, 1).applyQuaternion(veh.q);
        look.copy(veh.p).addScaledVector(f, 22 + Math.min(14, Math.abs(veh.speed) * 0.3));
        lft.set(1, 0, 0).applyQuaternion(veh.q); look.addScaledVector(lft, veh.steer / 0.6 * 9); look.y += 0.4;
        d.lookAt(look);
        // the body the camera is in: lean with the player's head (VR), clip near the eye (cockpit and VR)
        if (vr?.eye) eyeW.copy(vr.eye); else eyeW.copy(eye).applyMatrix4(root.matrixWorld);
        d.setLean(vr?.eye || null); d.setClip(inCar && camLeft ? eyeW : null, 0.2);
        d.update(dt);
      }
      if (c) {
        glanceT -= dt; if (glanceT < 0) { glance = glance ? 0 : 1; glanceT = glance ? 0.8 + Math.random() * 0.8 : 2.5 + Math.random() * 4; }
        if (glance) { const f = look.set(0, 0, 1).applyQuaternion(veh.q).multiplyScalar(30).add(veh.p); c.lookAt(f); } else c.lookAt(null);
        if (model) {   // feet flat on the footwell floor, a little apart
          const F = SEAT.codriverFeet, cx = (eye.x < 0 ? -1 : 1) * SEAT.codriverHips[0];
          for (const [S, s] of [['Left', 1], ['Right', -1]]) {   // the character's left is +x (it faces +z)
            const fo = foot[S].c || (foot[S].c = { ankle: V(), toe: V() }), x = cx + s * F.x;
            model.localToWorld(fo.ankle.set(x, F.ankle[0], F.ankle[1])); model.localToWorld(fo.toe.set(x + s * 0.01, F.toe[0], F.toe[1]));
          }
          c.setFeet(foot.Left.c, foot.Right.c);
        }
        c.setClip(inCar && !camLeft ? eyeW.copy(eye).applyMatrix4(root.matrixWorld) : null, 0.2);
        c.update(dt);
      }
      // hide the head of the seat the camera is in (cockpit / VR); the Head bone scale is not animated
      for (const [x, left] of [[d, true], [c, false]]) { const h = x?.bones.head; if (h) h.scale.copy(inCar && left === camLeft ? tiny : one); }
    },
    cull(frustum) { d?.cull(frustum); c?.cull(frustum); },
  };
  return api;
}
