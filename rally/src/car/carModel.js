// Rally car model: GLB built by tools/build_cars.mjs (assets/cars/<id>.glb + <id>.json), driven by the
// vehicle state. Car frame: x = left, y = up, z = forward, origin at the centre of gravity (veh.p).
//   fabia    Skoda Fabia R5 by SenturyUK (CC-BY-4.0): exterior and its own full cockpit (dash, wheel,
//            seats, harnesses, roll cage, door cards), Skoda Motorsport livery.  (default)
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
import { CAR } from './vehicle.js';
import { loadDriver } from '../people/driver.js';
import { buildControls, buildDoor } from './controls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U as MU } from '../render/materials.js';   // shared weather uniforms (rain, wetness, time): wet paint, drops and wipers
import { carLamps } from './lamps.js';   // head / tail / brake lamps, glare, the light on the world
import { LAMPS } from '../render/lamps.js';

const BASE = new URL('../../assets/cars/', import.meta.url).href;
export const CARS = {
  fabia: { name: 'Skoda Fabia R5', eye: [0, 0.33, -0.5], exhaust: [-0.34, 0.27, -1.9],   // exhaust: tailpipe exit under the rear bumper (model frame; the GLB has no pipe node)           // eye: offset from the steering hub (driver's head)
    // mirror glass (model frame, m; measured from the housings / windscreen): src/render/mirrors.js.
    // The model has door-mirror housings but no glass and no rear-view mirror: both are added there.
    mirrors: [
      // aim: [yaw, pitch] degrees from straight back the glass is set to (door mirrors: outward, a
      // little down, the car's flank just in view); the glass sits 1.5 cm proud of the housing face
      { name: 'left', c: [0.845, 0.948, 0.558], w: 0.105, h: 0.062, r: 0.018, aim: [11, -2] },
      { name: 'right', c: [-0.845, 0.948, 0.558], w: 0.105, h: 0.062, r: 0.018, aim: [-17, -2], convex: true },
      { name: 'centre', c: [0, 1.236, 0.5], w: 0.24, h: 0.062, r: 0.02, housing: true },
    ] },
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

// ---- dirt: mixes a surface colour into paint / trim / tyres, heavy low on the body and at the back,
// broken up by noise; kills the clear coat and raises roughness where it lies. Positions in the car's
// model frame (metres, ground at y = 0) through uCarInv, so quantized meshes work.
const DIRT_PARS = /* glsl */`
uniform float uDirt, uRainC, uWetC, uTimeC, uCarV; uniform vec3 uDirtCol; uniform mat4 uCarInv; varying vec3 vDirtP;
uniform vec4 uRoadF, uCorrC; uniform vec3 uRoadA, uVergeL, uCarPos; uniform float uGroundE; uniform mat4 uCarM;
float dHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float dirtMask(vec3 p, float k) {
  float n = dNoise(p * 4.3) * 0.55 + dNoise(p * 16.0) * 0.3 + dNoise(p * 47.0) * 0.15;
  float low = 1.0 - smoothstep(0.08, 0.75 + 0.45 * n, p.y);            // sills, bumpers, arches
  float rear = smoothstep(-0.6, -2.0, p.z) * 0.55;                      // rear end catches the wake
  float arch = (1.0 - smoothstep(0.0, 0.55, min(length(p.xz - vec2(sign(p.x) * 0.78, 1.24)), length(p.xz - vec2(sign(p.x) * 0.78, -1.24))))) * 0.5;
  // tyre throw: speckled spray fanning up and back behind each wheel, along the sills to the rear bumper
  float behind = max(smoothstep(1.24, 0.6, p.z) * smoothstep(-0.2, 0.9, p.z), smoothstep(-1.24, -1.7, p.z) + smoothstep(-0.9, -1.24, p.z) * 0.6);
  float spray = behind * (1.0 - smoothstep(0.15, 0.9, p.y)) * smoothstep(0.55, 0.85, dNoise(p * vec3(9.0, 22.0, 3.0)) + n * 0.3);
  return clamp(uDirt * (low * 1.25 + rear + arch + spray * 0.9 + 0.12) * (0.45 + 0.85 * n) * k, 0.0, 0.92);
}`;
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
    if (uCorrC.w >= 1. && abs(rl) > .02) { float uw = sign(rl) * (uRoadF.w + 6.); tw = (uw - uf) / rl;
      vec2 wp = pw.xz + Rw.xz * tw; float top = uCorrC.w * (.55 + .9 * dNoise(vec3(dot(wp, rd) * .09, uw, 1.3)));
      wall = tw > 0. ? (1. - smoothstep(-bl * tw, bl * tw, h + Rw.y * tw - top)) : 0.; }
    // the ground: road / verge where the ray lands, dark under the floor pan, the wet road mirrors the sky
    if (Rw.y < 0.) { float tg = h / -Rw.y;
      if (tg < tw) {
        float uh = uf + rl * tg, onRoad = 1. - smoothstep(uRoadF.w - .3, uRoadF.w + .9, abs(uh)), wet = smoothstep(.1, .8, uWetC);
        vec3 Lg = mix(uVergeL, uRoadA * uGroundE * (1. - .5 * wet), onRoad);
        float F = .02 + .98 * pow(1. + Rw.y, 5.);
        Lg = mix(Lg, textureCubeUV(envMap, envMapRotation * vec3(Rw.x, -Rw.y, Rw.z), .12).rgb, F * wet * onRoad);
        vec3 hc = vDirtP + mat3(uCarInv) * Rw * tg;   // where it lands in the car frame
        float under = (1. - smoothstep(.78, .95 + tg * bl, abs(hc.x))) * (1. - smoothstep(1.8, 2.05 + tg * bl, abs(hc.z + .1)));
        Lg *= 1. - .85 * under;
        L = mix(L, Lg, smoothstep(0., -.02 - bl, Rw.y));
        wall = 0.;
      }
    }
    L = mix(L, uCorrC.rgb, wall * .85);   // gaps between the stems
    return mix(Le, L, sharp) * envMapIntensity;
  #else
    return vec3(0.);
  #endif
}
#endif
`;
function carEnv(sh) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', '#include <envmap_physical_pars_fragment>\n' + CAR_ENV)
    .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replaceAll('getIBLRadiance(', 'carIBL('));
}
function addDirt(mat, U, k = 1) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vDirtP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n{ vec4 dP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n dP = instanceMatrix * dP;\n#endif\n vDirtP = (uCarInv * modelMatrix * dP).xyz; }');
    // wet (rain): the dirt soaks dark and glossy, bare paint beads (water drops on the clear coat, close up only)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DIRT_PARS + '\nfloat dirtM, carW;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n carW = max(uRainC, uWetC * .5); dirtM = dirtMask(vDirtP, ${k.toFixed(2)}); diffuseColor.rgb = mix(diffuseColor.rgb, uDirtCol * (0.8 + 0.4 * dNoise(vDirtP * 31.0)) * (1. - .45 * carW), dirtM);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, mix(0.97, 0.45, carW), dirtM);')
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
        if (carW > .01) { vec3 bp = vDirtP * 110.; vec3 bi = floor(bp), o = fract(bp) - .5 - (vec3(dHash(bi + 1.3), dHash(bi + 2.7), dHash(bi + 4.9)) - .5) * .3;
          float bh = dHash(bi + 3.1), br = .2 + .2 * bh, bd = length(o) / br, px = length(fwidth(bp));
          float bead = step(bh, .6 * carW) * (1. - smoothstep(.7, 1., bd)) * (1. - smoothstep(.35, .9, px)) * (1. - dirtM);
          clearcoatNormal = normalize(clearcoatNormal + (viewMatrix * vec4(transpose(mat3(uCarInv)) * (o / br), 0.)).xyz * bead * 1.3); }
        #endif`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= 1.0 - dirtM * 1.05 * (1. - .6 * carW); material.clearcoatRoughness = mix(mix(material.clearcoatRoughness, 0.02, carW), mix(0.7, 0.15, carW), dirtM);\n#endif');
    carEnv(sh);
  };
  mat.customProgramCacheKey = () => 'cardirt3' + k;
}
// ---- tyre detail: the GLB's tyres are plain colour. In the wheel's own frame (uTyreM: tyre0 geometry -> wheel centre,
// x along the axle) a gravel tread (staggered blocks, ~4.5 cm pitch, 9 mm grooves: dark, rough, a bump from the
// block edges) on the running face and, on the outer sidewall, fine moulding ribs, the bead ring and a band of raised
// lettering. Everything fades to its mean once a block gets under ~3 px (no shimmer from the chase camera).
function tyreDetail(mat, M, R, W, outer) {
  const prev = mat.onBeforeCompile, uM = { value: M };
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r); sh.uniforms.uTyreM = uM;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uTyreM; varying vec3 vTy;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTy = (uTyreM * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTy; float tyH, tyB, face, blk;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { const float R = ${R.toFixed(4)}, W = ${(W / 2).toFixed(4)};
          float r = length(vTy.yz), cs = atan(vTy.z, vTy.y) * R, x = vTy.x; face = smoothstep(R - .022, R - .012, r) * step(abs(x), W);
          float row = floor((x + W) / (W * .5)), u = cs / .045 + row * .5, v = (x + W) / (W * .5);
          float au = fwidth(u) + .03, av = fwidth(v) + .03, fu = fract(u), fv = fract(v);
          blk = smoothstep(.1 - au, .1 + au, fu) * smoothstep(.1 - au, .1 + au, 1. - fu) * smoothstep(.08 - av, .08 + av, fv) * smoothstep(.08 - av, .08 + av, 1. - fv);
          float fadeT = 1. - smoothstep(.12, .35, max(fwidth(u), fwidth(v)));
          blk = mix(.8, blk, fadeT);
          // outer sidewall: moulding ribs, bead ring, a band of raised letters (blocky glyph cells)
          float side = (1. - face) * step(0., x * ${outer.toFixed(1)});
          float lb = step(R - .078, r) * step(r, R - .052), gc = floor(cs / .011), gr = floor((r - R + .078) / .0052);
          float glyph = lb * step(.45, fract(sin(gc * 12.9898 + gr * 78.233) * 43758.5453)) * step(.25, fract(cs / .11 + .3)) * (1. - smoothstep(.3, .8, fwidth(cs / .011)));
          float bead = smoothstep(.006, .0, abs(r - (R - .118)));
          tyH = face * blk * .009 + side * (glyph * .0008 + bead * .002);
          tyB = face * blk + side * glyph;
          diffuseColor.rgb *= mix(1., mix(.5, 1., blk), face) * (1. + side * (glyph * .45 + bead * .15)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .97, face * (1. - blk));   // grooves: packed grit, the blocks scrubbed smoother')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float dhx = dFdx(tyH), dhy = dFdy(tyH);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2)); }`);
  };
  const key = mat.customProgramCacheKey; mat.customProgramCacheKey = () => key() + 'tyre1';
}
// ---- windscreen dirt: the film of dust / mud spray the stage leaves on the glass, wiped clean in the
// wiper's arc (one central wiper, as on R5 cars) with smeared streaks along the arc; the corners and the
// band along the bottom stay dirty. Seen from inside (the inner shell, eye in the cabin) the glass is nearly invisible except for
// the dirt, which lights up when the sun is ahead (forward scattering: the real "dirty windscreen into the
// sun" glare). Side / rear windows get a lighter film. Model frame: windscreen bottom edge at y 0.92,
// z 1.10, rising back to y 1.32 (measured from fabia.glb).
function glassDirt(mat, U) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vDirtP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDirtP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + DIRT_PARS + '\nfloat gDirt, gInner, gDrop, gDropC;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 gn = normalize(cross(dFdx(vDirtP), dFdy(vDirtP)));   // geometric normal, model frame (sign free)
          float screen = smoothstep(.25, .45, abs(gn.z)) * step(.85, vDirtP.y) * step(.0, vDirtP.z);   // forward-raked glass above the bonnet
          vec2 w = vec2(vDirtP.x, length(vDirtP.yz - vec2(.918, 1.104)) + .04);   // on the glass: across, up the slope from the pivot
          float r = length(w), ang = atan(w.y, w.x);
          float n = dNoise(vDirtP * 23.) * .6 + dNoise(vDirtP * 71.) * .4;
          float swept = smoothstep(.8, .74, r + (n - .5) * .03) * smoothstep(.1, .16, r) * smoothstep(.0, .05, w.y - .04);
          float streak = dNoise(vec3(r * 60., ang * 2., 3.)) * smoothstep(.55, .78, r);   // smears along the arc, heavier at its edge
          float edge = smoothstep(.7, .79, r) * (1. - smoothstep(.79, .86, r));          // the rim of muck the blade pushes out
          float speck = smoothstep(.62, .8, dNoise(vDirtP * vec3(40., 90., 90.)));       // spray droplets dried to spots
          float film = mix(.16, 1., 1. - swept) * (.65 + .5 * n) + streak * .25 * swept + edge * .5 + speck * .45;
          float side = .3 * (.6 + .6 * n) + speck * .3;                                  // side / rear windows: lighter, low down more
          gDirt = clamp(uDirt * mix(side * (1.3 - smoothstep(.9, 1.3, vDirtP.y)), film, screen) * .9, 0., .85);
          // rain: drops land on the glass (more the longer since the blade passed; stretched up by the airflow at speed),
          // the wiper sweeps the arc (out, back, a short park) and clears it
          gDrop = 0.; gDropC = 0.; float blade = 0.;
          if (uRainC > 0.) {
            const float WT = 1.5; float t = mod(uTimeC, WT), th = t < .5 ? PI * t / .5 : t < 1. ? PI * (1. - (t - .5) / .5) : 0.;
            float a01 = clamp(ang / PI, 0., 1.), tOut = .5 * a01, tBack = .5 + .5 * (1. - a01);
            float age = mix(20., t >= tBack ? t - tBack : t >= tOut ? t - tOut : t + WT - tBack, swept * screen);
            vec2 dc = vec2(w.x, w.y / (1. + uCarV * .05)) * mix(55., 40., screen); vec2 ci = floor(dc), cf = fract(dc) - .5;
            float h = dHash(vec3(ci, 1.7)), h2 = dHash(vec3(ci, 5.3)), h3 = dHash(vec3(ci, 9.1)), rad = .1 + .22 * h3 * h3;
            float dd = length(cf + (vec2(h2, h3) - .5) * (.8 - 2. * rad)) / rad, on = step(h * 3., age * uRainC * (1. + uCarV * .03)) * step(h2, .55);   // jittered, mostly small drops
            gDrop = on * (1. - smoothstep(.75, 1., dd)) * (1. - smoothstep(.6, 1.6, length(fwidth(dc)))); gDropC = gDrop * (1. - dd);
            float da = ang - th; blade = screen * step(.15, r) * step(r, .79) * step(0., cos(da)) * (1. - smoothstep(.006, .012, abs(sin(da)) * r));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03), gDrop * smoothstep(.45, 1., 1. - gDropC * 2.) * .6);
          vec3 ce = (uCarInv * vec4(cameraPosition, 1.)).xyz;   // eye inside the cabin: the glass's inner shell faces it
          gInner = step(abs(ce.x), .78) * step(.35, ce.y) * step(ce.y, 1.4) * step(-1.6, ce.z) * step(ce.z, 1.15); float inner = gInner;
          diffuseColor.a = mix(diffuseColor.a * (1. - inner * .6), .9, gDirt);
          diffuseColor.rgb = mix(diffuseColor.rgb, uDirtCol * 1.15, gDirt);
          diffuseColor.a = max(diffuseColor.a, gDrop * .45); diffuseColor = mix(diffuseColor, vec4(.015, .015, .016, 1.), blade); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .85, gDirt);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse += iblIrradiance * RECIPROCAL_PI * gDropC * 1.1;   // a drop is a lens: the bright sky inverted in its core
        { float inner = gInner;
          reflectedLight.indirectSpecular *= mix(1. - inner * .5, .15, gDirt); reflectedLight.directSpecular *= mix(1. - inner * .4, .2, gDirt);
          #if NUM_DIR_LIGHTS > 0
          float c = dot(-geometryViewDir, directLight.direction), g = .6, hg = (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5);
          reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * hg * gDirt * .18 * RECIPROCAL_PI;   // glare into the sun
          #endif
        }`);
    carEnv(sh);
  };
  mat.customProgramCacheKey = () => 'glassdirt3';
}
// ---- brake discs glow when hot: per-wheel temperature (instance attribute aHeat, C above ambient) drives a
// blackbody-like emission on the friction ring (not the hat): dull red from ~550 C, orange-yellow toward 900 C.
function discGlow(im, node, c0) {
  const g = im.geometry, heat = new THREE.InstancedBufferAttribute(new Float32Array(4), 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aHeat', heat); im.userData.heat = heat;
  g.computeBoundingBox(); const bb = g.boundingBox, rMax = Math.max(bb.max.y - bb.min.y, bb.max.z - bb.min.z) * 0.5, ctr = bb.getCenter(new THREE.Vector3());
  const m = im.material = im.material.clone();
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHeat; varying float vHeat; varying float vRing;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvHeat = aHeat; vRing = smoothstep(${(rMax * 0.55).toFixed(3)}, ${(rMax * 0.68).toFixed(3)}, length(position.yz - vec2(${ctr.y.toFixed(4)}, ${ctr.z.toFixed(4)})));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeat; varying float vRing;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { float t = clamp((vHeat - 520.) / 420., 0., 1.);   // 0 at ~550 C, 1 at ~940 C
          vec3 bb = mix(vec3(.6, .03, 0.), vec3(2.2, .75, .12), t * t) * t;
          totalEmissiveRadiance += bb * vRing * 6.; }`);
  };
  m.customProgramCacheKey = () => 'discglow';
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
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uT: { value: 0 }, uL: { value: 1 } },
    vertexShader: 'attribute float aDisc; uniform float uL; varying vec2 vU; varying float vD; void main(){ vU = uv; vD = aDisc; vec3 p = position; p.z *= uL; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: `uniform float uK, uT; varying vec2 vU; varying float vD;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
      void main(){
        float a;
        vec3 c;
        if (vD > .5) { float r = length(vU - .5) * 2.; a = (1. - smoothstep(.2, 1., r)); c = mix(vec3(1., .95, .85), vec3(1., .45, .1), r); }
        else { float x = abs(vU.x - .5) * 2., v = vU.y, w = .85 - .7 * v + (n(vec2(v * 6. - uT * 30., uT * 7.)) - .5) * .4;
          a = (1. - smoothstep(w * .5, w, x)) * (1. - smoothstep(.35, 1., v)) * (.6 + .6 * n(vec2(x * 4., v * 9. - uT * 40.)));
          c = mix(mix(vec3(.55, .65, 1.), vec3(1., .85, .5), smoothstep(.0, .15, v)), vec3(1., .35, .05), smoothstep(.2, .8, v)); }
        gl_FragColor = vec4(c * a * uK * 3., 1.);
      }` });
  const m = new THREE.Mesh(g, mat); m.position.set(at[0], at[1], at[2]); m.visible = false; m.frustumCulled = false; m.renderOrder = 4; model.add(m);
  let k = 0, t = 0;
  return {
    fire(s) { k = Math.max(k, 0.7 + 0.3 * Math.min(1, s)); t = Math.random() * 10; mat.uniforms.uL.value = 0.6 + Math.random() * 0.9; m.rotation.z = Math.random() * 6.28; },
    update(dt) { if (k <= 0) { m.visible = false; return; } t += dt; k -= dt / 0.11; mat.uniforms.uK.value = Math.max(0, k); mat.uniforms.uT.value = t; m.visible = k > 0; },
  };
}
// ---- cabin: matte powder-coat / padded finishes instead of showroom gloss, and a cockpit occlusion
// term (no GTAO in VR): the footwell, under the dash and the seat bottoms see little of the sky, the
// upper cage and dash top see the windows. Bounce light from the bright outside lifts the upper half.
function cabinLook(m, U) {
  m.roughness = Math.max(m.roughness ?? 0.5, m.metalness > 0.5 ? 0.42 : 0.62);
  m.envMapIntensity = Math.min(m.envMapIntensity ?? 1, 0.55);
  if ('clearcoat' in m) m.clearcoat = 0;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uCarInv; varying vec3 vCabP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCabP = (uCarInv * modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCabP;')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float h = smoothstep(.25, 1.15, vCabP.y), side = smoothstep(.72, .5, abs(vCabP.x));
          float cav = mix(.28, 1., h) * mix(1., .8, side * (1. - h));
          reflectedLight.indirectDiffuse *= cav * 1.35; reflectedLight.indirectSpecular *= cav * cav; reflectedLight.directDiffuse *= mix(.6, 1., h); }`);
  };
  m.customProgramCacheKey = () => 'cabin1';
}
// dirt rates: metres of driving to fully coat, and the colour each surface leaves
const DIRT = {
  gravel: { m: 9000, c: [0.47, 0.39, 0.30] }, mud: { m: 2600, c: [0.20, 0.15, 0.10] }, sand: { m: 6000, c: [0.62, 0.46, 0.32] },
  snow: { m: 16000, c: [0.52, 0.52, 0.53] }, grass: { m: 7000, c: [0.25, 0.22, 0.15] },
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
  const model = new THREE.Group(); model.position.set(0, -CAR.cogH, CAR.front - wf); root.add(model);
  const U = { uDirt: { value: 0 }, uDirtCol: { value: new THREE.Color(0.47, 0.39, 0.30) }, uCarInv: { value: new THREE.Matrix4() }, uRainC: MU.uRain, uWetC: MU.uWet, uTimeC: MU.uTime, uCarV: { value: 0 },
    // carEnv: road frame at the car (direction x / z, the car's offset across, half width; w = 0: no road), road albedo, car pose
    uRoadF: { value: new THREE.Vector4(1, 0, 0, 0) }, uRoadA: { value: new THREE.Color(0.36, 0.3, 0.23) }, uCarM: { value: new THREE.Matrix4() }, uCarPos: { value: new THREE.Vector3() },
    uCorrC: MU.uCorr, uGroundE: MU.uGroundE, uVergeL: MU.uVergeL };
  const mats = new Map(), once = (m, f) => { if (!mats.has(m)) mats.set(m, f(m)); return mats.get(m); };
  // ---- paint: clear coat over the livery, dirt; own float geometry per car (dents)
  const paint = new THREE.Group(), deformables = [], srcPaint = part('paint'); paint.name = 'paint';
  if (srcPaint) {
    src.updateMatrixWorld(true); const ms = []; srcPaint.traverse(o => { if (o.isMesh) ms.push(o); });
    for (const o of ms) {
      o.material = once(o.material, m => { const p = new THREE.MeshPhysicalMaterial({ map: m.map, normalMap: m.normalMap, roughness: 0.3, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.0 }); p.name = 'paint'; addDirt(p, U, 1); return p; });
      const mw = o.matrixWorld.clone(); toFloat(o, mw); paint.add(o);   // own float geometry per car (dents)
      if (lod === 0) deformables.push({ geo: o.geometry, rest: o.geometry.attributes.position.array.slice() });   // geo: the whole mesh (the cockpit view may draw a subset)
    }
    model.add(paint);
  }
  // ---- glass: reflective tinted glass, no transmission pass (Quest)
  const glass = part('glass');
  if (glass) { glass.traverse(o => { if (o.isMesh) { o.material = once(o.material, () => { const g = new THREE.MeshPhysicalMaterial({ color: 0x1c2328, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.3, envMapIntensity: 1.7, specularIntensity: 1, depthWrite: false, side: THREE.FrontSide }); if (lod === 0) glassDirt(g, U); return g; }); o.renderOrder = 2; o.castShadow = false; } }); model.add(glass); }
  // ---- body trim, interior, driver
  const body = part('body'), interior = part('interior'), driver = part('driver');
  const tweak = (k) => o => { if (!o.isMesh) return; o.material = once(o.material, m => { const c = m.clone(); if (c.transmission) c.transmission = 0; if (k) addDirt(c, U, k); return c; }); };
  if (body) { body.traverse(tweak(0.9)); model.add(body); }
  if (interior) { interior.traverse(o => { if (!o.isMesh) return; o.material = once(o.material, m => { const c = m.clone(); if (c.transmission) c.transmission = 0; cabinLook(c, U); return c; }); }); model.add(interior); }
  if (driver) model.add(driver);
  // pedals, handbrake and shift lever cut out of the interior so they can move (player car only)
  const controls = lod === 0 ? buildControls(id, interior, model) : null;
  // the driver's door opens for getting in (src/ui/entry.js); player car only
  const door = lod === 0 ? buildDoor(id, [paint, body, glass, interior], model) : null;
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
    tweak(n === 'disc' ? 0 : 0.8)(ps[0]);
    const geo = n === 'disc' && lod === 0 ? ps[0].geometry.clone() : ps[0].geometry;
    const im = instKinds[n] = wheelIM(geo, ps[0].material, ps[0].matrixWorld.clone());
    im.castShadow = !proxied; im.receiveShadow = true;
    if (n === 'disc' && lod === 0) discGlow(im, ps[0].matrixWorld, c0);
    if (n === 'tyre' && lod === 0) tyreDetail(im.material, new THREE.Matrix4().makeTranslation(-c0[0], -c0[1], -c0[2]).multiply(ps[0].matrixWorld), info.wheels[0].r, info.wheels[0].width, Math.sign(c0[0]) || 1);
  }
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Group(), spinner = new THREE.Group(), c = info.wheels[i].c;
    const off = new THREE.Group(); off.position.set(-c[0], -c[1], -c[2]); spinner.add(off);
    const hubOff = new THREE.Group(); hubOff.position.copy(off.position);
    for (const n of ['tyre', 'rim', 'disc']) { if (instKinds[n]) continue; const p = part(n + i); if (p) { p.traverse(tweak(n === 'disc' ? 0 : 0.8)); off.add(p); } }
    const hub = part('hub' + i); if (hub) { hub.traverse(tweak(0.8)); hubOff.add(hub); }
    w.add(spinner, hubOff); w.userData.spinner = spinner;
    w.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    w.position.set((i % 2 === 0 ? 1 : -1) * CAR.track / 2, CAR.wheelR - CAR.cogH, i < 2 ? CAR.front : -CAR.rear);
    root.add(w); wheels.push(w);
  }
  // ---- steering wheel: sw (cog frame, at the hub, local z along the column toward the dash) turns about z
  const S = info.sw, sw = new THREE.Group(); sw.name = 'steering';
  sw.position.set(S.hub[0], S.hub[1], S.hub[2]).add(model.position); sw.rotation.x = S.tilt;
  const swa = new THREE.Group(); swa.rotation.x = -S.tilt; const swb = new THREE.Group(); swb.position.set(-S.hub[0], -S.hub[1], -S.hub[2]); swa.add(swb); sw.add(swa);
  const swNode = part('sw'); if (swNode) { swNode.traverse(tweak(0)); swb.add(swNode); }
  root.add(sw);
  // ---- eye: the driver's head, from the steering hub
  const e = CARS[id].eye, eye = new THREE.Vector3(S.hub[0] + e[0], S.hub[1] + e[1], S.hub[2] + e[2]).add(model.position);
  // ---- live displays: shift lights + gear (fabia), LCD (rallycar)
  const cockpit = new THREE.Group(); model.add(cockpit);
  const disp = {};
  for (const [n, w, h] of [['disp_shift', 256, 64], ['disp_gear', 64, 128], ['disp_lcd', 512, 256]]) { const p = part(n); if (!p) continue; disp[n] = canvasTex(w, h); displayMesh(p, disp[n]); cockpit.add(p); }
  let lastDraw = '';
  const drawGauges = (s) => {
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
    const g = hull.length ? mergeGeometries(hull) : null;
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
      const n = g.index ? g.index.count / 3 : g.attributes.position.count / 3; if (m.tris !== n) return;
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
      const gi = bakeGeo(li, ['position', 'normal', 'uv']); gi.setAttribute('aCtl', new THREE.BufferAttribute(new Uint8Array(gi.attributes.position.count), 1)); gi.setAttribute('aDoor', new THREE.BufferAttribute(new Uint8Array(gi.attributes.position.count), 1));   // controls shader (src/car/controls.js): part 0, at rest
      const mi = new THREE.Mesh(gi, interior.material), ms = new THREE.Mesh(bakeGeo(ls, ['position', 'normal', 'uv']), swNode.isMesh ? swNode.material : ls.material);
      for (const x of [mi, ms]) { x.visible = false; x.receiveShadow = true; }
      model.add(mi); swb.add(ms); lowCab = { interior: mi, sw: ms };
    }
  }
  // ---- exhaust flame on overrun / anti-lag (src/fx/audio.js bangs and pops call car.backfire through main.js)
  const flame = lod === 0 ? exhaustFlame(CARS[id].exhaust || [-0.34, 0.27, -1.9], model) : null;
  let view = '';
  // ---- crew: driver (hands on the real rim, head toward the road) and co-driver (reading the book)
  const crew = opts.crew !== false && lod === 0 ? await makeCrew(root, sw, eye, !!driver, { ...opts, controls, model }) : null;
  // ---- dents: push paint vertices near the impact toward the car's centre
  const _d = new THREE.Vector3(), centre = new THREE.Vector3(0, 0.65, 0);
  const DIRT0 = 0.3;   // start of a stage: dust from the liaison and the stages before (never showroom clean)
  let lastT = 0, lastHeatT = 0, dirt = DIRT0; U.uDirt.value = DIRT0;
  const col = U.uDirtCol.value, tmpC = new THREE.Color();
  // ---- lamps: glowing lamp glass, brake lamps, glare, the light they throw on the world (src/car/lamps.js)
  const lamps = carLamps({ id, model, groups: [paint, body, glass] }), own = player && !String(seedText).startsWith('ghost');
  return {
    lamps,
    id, info, root, model, wheels, sw, eye, cockpit, crew, controls, door, exterior: [paint, body, glass].filter(Boolean), drawGauges, mirrors: lod === 0 ? CARS[id].mirrors : null,
    shadowOnly,   // shadow-map-only meshes (src/render/look.js addShadowOnly)
    dent(local, k) {
      if (!deformables.length) return;
      const lx = local.x - model.position.x, ly = local.y - model.position.y, lz = local.z - model.position.z;
      _d.set(centre.x - lx, centre.y - ly, centre.z - lz).normalize();
      for (const d of deformables) {
        const p = d.geo.attributes.position, a = p.array;
        for (let i = 0; i < a.length; i += 3) {
          const dx = a[i] - lx, dy = a[i + 1] - ly, dz = a[i + 2] - lz, dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dd > 0.55) continue; const f = (1 - dd / 0.55) ** 1.5 * Math.min(1.5, k) * 0.07;
          a[i] += _d.x * f; a[i + 1] += _d.y * f * 0.5; a[i + 2] += _d.z * f;
        }
        p.needsUpdate = true; d.geo.computeVertexNormals();
      }
    },
    repair() { for (const d of deformables) { d.geo.attributes.position.array.set(d.rest); d.geo.attributes.position.needsUpdate = true; d.geo.computeVertexNormals(); } dirt = DIRT0; U.uDirt.value = DIRT0; },
    setDirt(v) { dirt = v; U.uDirt.value = v; },
    backfire(k = 1) { if (flame) flame.fire(k); },
    // 'cockpit' (desktop cockpit, VR), 'chase' (chase / bonnet camera), 'pre' (pre-stage walk-round: everything whole)
    setView(mode) {
      if (mode === view) return; view = mode;
      const cp = mode === 'cockpit';
      if (driver) driver.visible = !cp; if (crew) crew.view = cp ? 'cockpit' : 'chase';
      const cull = cp && !this.otherSeat;   // the masks are measured from the driver's seat: the co-driver's seat (main.js sets otherSeat) sees the whole body
      for (const [o, g, cg] of cockpitSet) { o.geometry = cull && cg ? cg : g; o.visible = !cull || !!cg; }
      if (wheelsHidden) for (const { im } of wInst) if (!shadowOnly.includes(im)) im.visible = !cull;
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
      sw.rotation.z = -veh.steer / CAR.maxSteer * 2.4;
      // dirt from distance driven on loose surfaces (wheels in contact), colour drifts to the surface's
      const now = performance.now(), dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now;
      const sp = Math.abs(veh.speed || 0); U.uCarV.value = sp;
      if (dt && sp > 0.5) {
        let rate = 0, n = 0;
        for (const wh of veh.wheels) { const D = wh.contact !== false && DIRT[wh.surf]; if (!D) continue; rate += 1 / D.m; tmpC.setRGB(D.c[0], D.c[1], D.c[2]); col.lerp(tmpC, Math.min(1, sp * dt / 400)); n++; }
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
const HAND_BLEND = 0.2;   // s: a hand moving between targets (rim <-> free VR hand <-> lever), both ways
async function makeCrew(root, sw, eye, hasModelDriver, opts) {
  const { controls, model } = opts;
  const [d, c] = await Promise.all([hasModelDriver ? null : loadDriver({ role: 'driver', proportions: { arm: SEAT.armScale, leg: SEAT.legScale }, gloves: true }), loadDriver({ role: 'codriver', lod: opts.crewLod || 0, proportions: { leg: SEAT.legScale }, gloves: true })]).catch(e => { console.warn('crew', e); return [null, null]; });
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
  const t0 = V(), t1 = V(), f0 = V(), f1 = V(), eyeW = V();
  // per limb: a target that moves to a new place blends from where the limb was over BLEND seconds
  const limb = () => ({ key: '', t: 1, p: V(), f: V(), th: V(), p0: V(), f0: V(), th0: V() });
  const hand = { Left: limb(), Right: limb() }, foot = { Left: { ankle: V(), toe: V() }, Right: { ankle: V(), toe: V() } };
  const ease = x => x >= 1 ? 1 : x * x * (3 - 2 * x);
  function blendLimb(L, key, p, f, th, dt) {
    if (key !== L.key) { L.key = key; L.t = 0; L.p0.copy(L.p); L.f0.copy(L.f); L.th0.copy(L.th); }
    L.t = Math.min(1, L.t + dt / (L.dur || HAND_BLEND)); const k = ease(L.t);
    if (!L.f.lengthSq() || k >= 1) { L.p.copy(p); L.f.copy(f); L.th.copy(th); if (!L.f0.lengthSq()) { L.p0.copy(p); L.f0.copy(f); L.th0.copy(th); } }
    if (k < 1) { L.p.lerpVectors(L.p0, p, k); L.f.lerpVectors(L.f0, f, k).normalize(); L.th.lerpVectors(L.th0, th, k).normalize(); }
  }
  // rim grip frame: fingers round the rim toward the dash and in, thumb along the rim toward 12 o'clock
  const rimDirs = (p, side, f, th) => { const r = t1.subVectors(p, C); r.addScaledVector(Nn, -r.dot(Nn)).normalize(); f.copy(Nn).multiplyScalar(0.92).addScaledVector(r, -0.4).normalize(); th.crossVectors(Nn, r).multiplyScalar(side); };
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
  const handOpts = { center: C, normal: Nn, free: { Left: { fingers: hand.Left.f, thumb: hand.Left.th, pose: null }, Right: { fingers: hand.Right.f, thumb: hand.Right.th, pose: null } } };
  // glove finger poses (src/people/hands.js): on the rim, on a lever, free on a VR controller / tracked hand
  const P_RIM = { mode: 'rim' }, P_LEVER = { mode: 'lever' }, P_LAP = { mode: 'open' }, pCtl = { Left: { mode: 'ctrl', trigger: 0, squeeze: 0, touch: false, joints: null }, Right: { mode: 'ctrl', trigger: 0, squeeze: 0, touch: false, joints: null } };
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
        L.p.set(x, 0.12, 0.36); d.root.localToWorld(L.p); L.f.set(0, -0.3, 1).transformDirection(d.root.matrixWorld); L.th.set(0, 1, 0).transformDirection(d.root.matrixWorld); }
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
            if (h.lever) pose = P_LEVER;
            else { pose = pCtl[S]; pose.mode = h.joints ? 'track' : 'ctrl'; pose.trigger = h.trigger ?? 0; pose.squeeze = h.squeeze ?? h.curl ?? 0; pose.touch = !!h.touch; pose.joints = h.joints || null; }
            blendLimb(L, 'free', h.p, h.fingers, h.thumb, dt);
          }
          else if (S === 'Right' && busy) {
            controls.grip(busy, t0); t0.add(lft.set(0.03, -0.01, 0).applyQuaternion(veh.q));   // beside the knob, on the driver's side
            f0.set(0, -0.35, 1).applyQuaternion(veh.q).normalize(); f1.set(0, 1, 0).applyQuaternion(veh.q);
            blendLimb(L, busy, t0, f0, f1, dt); pose = P_LEVER;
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
            rimDirs(t0, side, f0, f1); blendLimb(L, h ? 'vrim' : 'rim' + sh.n, t0, f0, f1, dt);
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
      for (const [x, left] of [[d, true], [c, false]]) { const h = head(x); if (h) h.scale.copy(inCar && left === camLeft ? tiny : one); }
    },
  };
  return api;
}
