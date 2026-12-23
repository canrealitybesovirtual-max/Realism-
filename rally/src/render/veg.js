// Vegetation library (step 3 rebuild): every KIND maps to real assets per distance band.
//  Trees (Poly Haven fir_tree_01 / pine_tree_01 / saplings, CC0): real trunk + branch geometry
//    (meshoptimizer LODs) carrying cards that sit exactly where the real needle sprays are, textured
//    from renders of the real needle geometry (tools/build_trees.mjs + tools/bake/vegbake.html);
//    crown occlusion + crown normal per card vertex; translucency; wind. Far: octahedral
//    (hemisphere) impostors baked from the real model with albedo, normal and depth, 3-frame
//    blending, lit by the scene sun, casting shadows.
//  Ground cover: a continuous sward of card patches (kind 'cover', one draw per band, tools/build_sward.py) with
//    scanned grass tufts, ferns and weeds standing in it near the eye; all take their colour from the tone of the
//    ground they stand on (sward.js), so the cover ends in the terrain's own grass, not at an edge.
//  Dead wood / rocks: scanned assets (tools/build_veg.mjs). Desert: saguaros (tools/build_cactus.py).
// lib[kind] = { bands: [{ d, parts: [{ geo, mat, shadow }] }], obst: { r, h } | null, size: Vector3 }
// Band d = maximum camera distance for that band (metres, before q.lodScale).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';
import { model } from './assets.js';
import { LOOK } from './look.js';
import { KIND } from '../gen/chunk.js';
import { loadLolipopLibrary } from './lolipop.js';
import { BIOMES } from '../gen/world.js';
import { VIEWU, VIEW_GLSL } from '../world/viewcone.js';
import { SWU, SWARD_GLSL, setSward } from './sward.js';

const BASE = new URL('../../assets/veg/', import.meta.url).href;
// mean linear colour of the plant textures that take the ground's tone (foliageExtra ground)
const PMEAN = { grass: [0.137, 0.195, 0.052], fern: [0.07, 0.104, 0.016], weed: [0.076, 0.085, 0.017] };
export const VU = { uSun: { value: LOOK.sunDir }, uSnowCov: { value: 0 } };   // uSnowCov: snow lying on branches / logs (snow biome)
// Snow cover: settles on faces turned to the sky (world normal.y), more on the top of the crown and
// on logs / stumps; read from the final shading normal so needle cards and bark relief both take it.
function snowify(m, kind = 'card') {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.uniforms.uSnowCov = VU.uSnowCov; s.uniforms.uSnow = s.uniforms.uSnow || U.uSnow;
    // rain: wet bark goes nearly black and glossy, wet needles / leaves a little darker with a sheen (U.uWet follows grip.js)
    s.uniforms.uWetV = U.uWet; const bark = s.fragmentShader.includes('varying float vBark') ? 'vBark' : kind === 'card' ? '0.' : '1.';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnowCov; uniform float uSnow; uniform float uWetV;')
      .replace('#include <lights_physical_fragment>', `{
        float wv = uWetV * (1. - min(1., max(uSnowCov, uSnow))), wb = ${bark};
        if (wv > .01) { diffuseColor.rgb *= 1. - wv * mix(.16, .5, wb); roughnessFactor = mix(roughnessFactor, mix(.5, .38, wb), wv * .6); }
      }
      {
        float cov = max(uSnowCov, uSnow);
        if (cov > .01) {
          vec3 upV = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);
          float sn = smoothstep(${kind === 'card' ? '.05, .6' : '.25, .75'}, dot(normal, upV)) * cov;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .85, .9), sn * ${kind === 'card' ? '.8' : '.92'});
        }
      }
      #include <lights_physical_fragment>`);
  };
  return m;
}
const tl = new THREE.TextureLoader();
const TEX = new Map();
function vtex(name, { srgb = false, flip = false, q }) {
  const key = name + srgb + flip; if (TEX.has(key)) return TEX.get(key);
  const t = tl.load(`${BASE}tex/${q}/${name}.webp`); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flip;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; TEX.set(key, t); return t;
}
async function bin(name) { const [j, b] = await Promise.all([fetch(BASE + name + '.json').then(r => r.json()), fetch(BASE + name + '.bin').then(r => r.arrayBuffer())]); return [j, b]; }
function geom(b, p, extra = {}) {
  const A = (T, [o, n]) => new T(b, o, n), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(A(Float32Array, p.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(A(Float32Array, p.nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(A(Float32Array, p.uv), 2)); g.setIndex(new THREE.BufferAttribute(A(Uint32Array, p.idx), 1));
  for (const [k, [n, sz]] of Object.entries(extra)) g.setAttribute(k, new THREE.BufferAttribute(A(Float32Array, n), sz));
  g.computeBoundingSphere(); return g;
}

// ---------- shared shader pieces ----------
const WIND_PARS = 'uniform float uTime, uWindK, uFlut; uniform vec2 uWind;';
// trunk sway grows with height^2; branch tips flutter (amplitude from distance to the trunk)
const WIND = /* glsl */`
  vec3 ip = vec3(0.);
  #ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  #endif
  float ph = uTime * 1.25 + ip.x * .071 + ip.z * .053;
  float sw = uWindK * transformed.y * transformed.y;
  transformed.xz += uWind * sw * (sin(ph) * .6 + sin(ph * 2.3 + 1.7) * .3);
  float lr = length(transformed.xz);
  transformed.y += uFlut * lr * sin(uTime * 3.1 + transformed.x * 2.3 + transformed.z * 1.9 + ip.x) * length(uWind);
`;
function windMat(m, k, flut, key, extra) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    Object.assign(s.uniforms, U, VU, { uWindK: { value: k }, uFlut: { value: flut } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WIND_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND);
    extra?.(s);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// light through thin foliage toward the eye (back-lit needles / grass glow), and crown normal blend
// ground: mean colour (linear) of the plant's texture: it then takes the tone of the ground it stands on
function foliageExtra({ crown = false, ground = null, bias = -0.6, trans = 0.55, fadeEnd = 0 } = {}) {
  return s => {
    let mapCode = `vec4 sampledDiffuseColor = texture2D(map, vMapUv, ${bias.toFixed(2)}); diffuseColor *= sampledDiffuseColor;`;
    if (crown) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown; attribute float shade; varying vec3 vCrownV; varying float vShade; varying float vFace;')
        // each spray is three crossed cards: fade a card as it turns edge-on (no streaks)
        .replace('#include <project_vertex>', `#include <project_vertex>
          { vec3 nn = objectNormal;
            #ifdef USE_INSTANCING
            nn = mat3(instanceMatrix) * nn;
            #endif
            vFace = abs(dot(normalize(mat3(modelViewMatrix) * nn), normalize(-mvPosition.xyz))); }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vShade = shade; vec3 cn = crown;
          #ifdef USE_INSTANCING
          cn = mat3(instanceMatrix) * cn;
          #endif
          vCrownV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * cn);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrownV; varying float vShade; varying float vFace;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, vCrownV, .5));');
      mapCode += ' diffuseColor.rgb *= vShade * vShade * 1.05; diffuseColor.a *= smoothstep(.18, .5, vFace);';
    }
    if (ground) {
      // colour: the plant's own light and dark on the tone of the ground it stands on (sward.js), a third of its own hue
      Object.assign(s.uniforms, SWU);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aInst; varying vec3 vTone; varying float vH;' + SWARD_GLSL)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          objectNormal = normalize(objectNormal * .35 + vec3(0., 1., 0.));   // a sward is lit like the ground under it, not like upright boards`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 wp0 = vec3(0.); float up0 = 1.;
          #ifdef USE_INSTANCING
          wp0 = instanceMatrix[3].xyz; up0 = normalize(instanceMatrix[1].xyz).y;
          #endif
          vTone = plantTone(swardTone(wp0.xz, up0)); vH = transformed.y;
          ${fadeEnd ? `transformed *= smoothstep(${fadeEnd.toFixed(1)}, ${(fadeEnd * 0.72).toFixed(1)}, length((modelMatrix * vec4(wp0, 1.)).xyz - cameraPosition));` : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTone; varying float vH;')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          normal *= faceDirection;   // thin blades: both faces take the light of the up side
          #ifdef USE_NORMALMAP_TANGENTSPACE
          tbn[2] = normal;
          #endif`);
      mapCode += ` { vec3 r = diffuseColor.rgb / vec3(${ground.map(x => x.toFixed(3)).join(', ')}); float L = dot(r, vec3(.3, .59, .11));
        diffuseColor.rgb = vTone * mix(vec3(L), r, .35) * mix(.42, 1.12, smoothstep(0., .26, vH)); }`;
    }
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', mapCode)
      // alpha to coverage without three's fwidth sharpening: mip-averaged needle / blade coverage stays
      // partial (sky shows through sprays at distance instead of solid blobs)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .22) / .42, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        // ground plants as the cover and the terrain: only where the sun reaches; their normals point up, so without the damping leaves mirrored the blue sky like foil
        ${ground ? 'reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * pow(max(-dot(V, L), 0.), 4.) * .9; reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .3;'
    : `float back = pow(max(dot(V, L), 0.), 6.) * ${trans.toFixed(2)} + .03;
        reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * vec3(.7, .95, .4) * back * ${crown ? 'vShade *' : ''} 1.2;`} }`)
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;');
  };
}

// ---------- octahedral impostors: one texture array, one draw for every tree kind ----------
// Every tree kind's impostor atlas (8 x 8 hemisphere frames, albedo + alpha and normal; Poly Haven trees and
// LOLIPOP spruce / birch alike) is one layer of a texture array, so the far band of the whole forest is a single
// instanced draw (world/vegpool.js): per instance aInst = (layer, visibility). Layer size and radius / centre height
// come from small uniform arrays.
//  visibility 1: drawn; 0.5: drawn by a near band (the full model), hidden here unless IMPREF is far (the mirror
//  camera, src/render/mirrors.js, shows every tree as an impostor); 0: hidden behind 2+ rows of forest (vegpool.js
//  occlusion). A dead slot (freed chunk) has instanceMatrix[3].w = 0. The shadow pass ignores visibility: a tree
//  hidden from the eye can still shade the road.
const IMP_VERT = /* glsl */`
uniform float uN; uniform float uImpR[IMP_LAYERS], uImpCy[IMP_LAYERS]; attribute vec2 aInst;
float uR, uCy; varying vec2 vF0, vF1, vF2; varying vec3 vBX, vBY, vBZ; varying float vImL;
vec3 octDec(vec2 uv){ vec2 t = uv * 2. - 1.; vec2 p = vec2(t.x + t.y, t.x - t.y) * .5; float y = max(1. - abs(p.x) - abs(p.y), 0.); return normalize(vec3(p.x, y, p.y)); }
vec2 octEnc(vec3 d){ d.y = max(d.y, .02); d /= (abs(d.x) + abs(d.y) + abs(d.z)); vec2 p = d.xz; return vec2(p.x + p.y, p.x - p.y) * .5 + .5; }
void frameBasis(vec3 d, out vec3 x, out vec3 y){ vec3 up = abs(d.y) > .999 ? vec3(0.,0.,-1.) : vec3(0.,1.,0.); x = normalize(cross(up, d)); y = cross(d, x); }
vec2 frameUV(vec2 cell, vec3 P){ vec3 d = octDec(cell / (uN - 1.)); vec3 x, y; frameBasis(d, x, y); vec3 q = P - vec3(0., uCy, 0.); return vec2(dot(q, x), dot(q, y)) / uR * .5 + .5; }
`;
// Far band (world/vegpool.js): the impostor buffer holds every tree of every live chunk; IMPREF.x > 1e8 (the mirror; y > 0: only trees nearer than y m) means "draw
// the near-band trees here too" (mirrors). The pool keeps it at the camera otherwise.
export const IMPREF = { value: new THREE.Vector3(1e9, 0, 0) };
export const LODT = { value: 0 };   // s: clock of the LOD crossfades by time (world/vegpool.js keeps it)
// Distance fades of the far band that end in another representation, never in nothing (world/vegpool.js, world/chunks.js):
//  x, y: the horizon handover: impostors dither out over [x, y] m while the horizon mesh's canopy rises over the same
//        range (chunks.js farMat), well inside the streamed radius, so chunks arriving / leaving at the edge are never seen
//  z, w: thinning of small trees (the old far-chunk-LOD drop, now per tree and continuous): a thinned tree (aInst.x
//        fraction > 0.05, per-tree random r in it) dithers out at z + r * w m; the big trees stay
export const FARFADE = { value: new THREE.Vector4(1e9, 1e9 + 1, 1e9, 0) };
function impostorArrayMaterial(cArr, nArr, R, Cy, n, q, depth = false) {
  const L = R.length;
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5 })
    : new THREE.MeshStandardMaterial({ alphaTest: 0.45, roughness: 0.9, metalness: 0, alphaToCoverage: q.msaa > 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uN: { value: n }, uImpR: { value: R }, uImpCy: { value: Cy }, tImpC: { value: cArr }, tImpN: { value: nArr }, uImpRef: IMPREF }, VU);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#define IMP_LAYERS ${L}\n` + IMP_VERT + 'uniform vec3 uImpRef; varying vec3 vWgt; varying vec4 vCells; varying vec2 vCell2;')
      .replace('#include <begin_vertex>', `
        int imL_ = int(aInst.x + .5); uR = uImpR[imL_]; uCy = uImpCy[imL_]; vImL = float(imL_);
        mat4 imM_ = modelMatrix; bool imOff_ = false;
        #ifdef USE_INSTANCING
        imM_ = modelMatrix * instanceMatrix;
        imOff_ = imM_[3].w < .5 ${depth ? '' : '|| (aInst.y < .25 && aInst.y > -999.) || (aInst.y < .75 && uImpRef.x < 1e8) || (uImpRef.x > 1e8 && uImpRef.y > 0. && distance(imM_[3].xyz, cameraPosition) > uImpRef.y)'};   // dead slot / occluded / drawn by a near band / past the mirror's tree range
        if (imM_[3].w < .5) imM_ = modelMatrix;
        #endif
        vec3 imCam_ = (inverse(imM_) * vec4(cameraPosition, 1.)).xyz;
        vec3 imV_ = normalize(imCam_ - vec3(0., uCy, 0.)); imV_.y = max(imV_.y, .02); imV_ = normalize(imV_);
        vec3 imBx_, imBy_; frameBasis(imV_, imBx_, imBy_);
        vec3 transformed = vec3(0., uCy, 0.) + (position.x * imBx_ + position.y * imBy_) * uR;
        vec2 imG_ = octEnc(imV_) * (uN - 1.); vec2 imC0_ = clamp(floor(imG_), 0., uN - 2.); vec2 imF_ = imG_ - imC0_;
        vec2 imC1_, imC2_; vec3 imW_;
        if (imF_.x > imF_.y) { imC1_ = imC0_ + vec2(1., 0.); imC2_ = imC0_ + vec2(1., 1.); imW_ = vec3(1. - imF_.x, imF_.x - imF_.y, imF_.y); }
        else { imC1_ = imC0_ + vec2(0., 1.); imC2_ = imC0_ + vec2(1., 1.); imW_ = vec3(1. - imF_.y, imF_.y - imF_.x, imF_.x); }
        vF0 = frameUV(imC0_, transformed); vF1 = frameUV(imC1_, transformed); vF2 = frameUV(imC2_, transformed);
        vWgt = imW_; vCells = vec4(imC0_, imC1_); vCell2 = imC2_;
        mat3 imNm_ = mat3(viewMatrix) * mat3(imM_); vBX = normalize(imNm_[0]); vBY = normalize(imNm_[1]); vBZ = normalize(imNm_[2]);
        ${depth ? '' : `vImF = 1.;   // LOD crossfade (world/vegpool.js): aInst.y = 2 + D: the model fades out over [D - W, D] m, this impostor dithers in
        #ifdef USE_INSTANCING
        if (uImpRef.x < 1e8 && abs(aInst.y) > 999.) { vImF = clamp((uLodT - (abs(aInst.y) - 1000.)) / .5, 0., 1.); if (aInst.y < 0.) vImF = 1. - vImF; if (vImF <= 0.) imOff_ = true; }   // occlusion switch: by time (world/vegpool.js FADE_T)
        else if (aInst.y > 1.5 && uImpRef.x < 1e8) { float lfD_ = aInst.y - 2., lfW_ = max(2.5, lfD_ * .12); vImF = clamp((distance(imM_[3].xyz, cameraPosition) - (lfD_ - lfW_)) / lfW_, 0., 1.); if (vImF <= 0.) imOff_ = true; }
        // horizon handover inside the radius streamed in this direction (src/world/viewcone.js) + small-tree thinning
        // (FARFADE.zw), sooner beside the view direction (fewer trees where the player is not looking)
        { vec2 fdV_ = imM_[3].xz - cameraPosition.xz; float fdD_ = length(fdV_), fdR_ = aInst.x - float(imL_); vec2 fdB_ = viewBand(viewR(fdV_));
          vImF *= clamp((fdB_.y - fdD_) / (fdB_.y - fdB_.x), 0., 1.);
          if (fdR_ > .05) { float thD_ = (uFarFade.z + (fdR_ - .05) * 2.5 * uFarFade.w) * (1. - .45 * viewSide(fdV_)); vImF *= clamp((thD_ - fdD_) / (.2 * thD_), 0., 1.); }
          if (vImF <= 0.) imOff_ = true; }
        #endif`}
        if (imOff_) transformed = vec3(0.);   // all four corners on one point: nothing rasterised
      `)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 0., 1.);');
    // receivers: look the shadow up R toward the sun, so the camera-facing quad is not shadowed by its own
    // sun-facing caster quad (the two planes cross through the tree centre: half of every impostor went dark)
    if (!depth) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun;')
      .replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
        vec4 imWp_ = worldPosition; worldPosition.xyz += normalize(uSun) * uR;
        #endif
        #include <shadowmap_vertex>
        #ifdef USE_SHADOWMAP
        worldPosition = imWp_;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uN; uniform highp sampler2DArray tImpC, tImpN; varying vec2 vF0, vF1, vF2; varying vec3 vWgt; varying vec4 vCells; varying vec2 vCell2; varying vec3 vBX, vBY, vBZ; varying float vImL;
        vec3 cellUV(vec2 c, vec2 f){ vec2 u = (c + clamp(f, .004, .996)) / uN; return vec3(u.x, 1. - u.y, vImL); }   // atlases are stored top row first
        vec4 impS(highp sampler2DArray t){ return texture(t, cellUV(vCells.xy, vF0)) * vWgt.x + texture(t, cellUV(vCells.zw, vF1)) * vWgt.y + texture(t, cellUV(vCell2, vF2)) * vWgt.z; }`)
      .replace('#include <map_fragment>', `vec4 ic = impS(tImpC); diffuseColor *= ic;`)
      .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .45) discard;');
    if (!depth) { s.uniforms.uLodT = LODT; s.uniforms.uFarFade = FARFADE; Object.assign(s.uniforms, VIEWU); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vImF; uniform float uLodT; uniform vec4 uFarFade;' + VIEW_GLSL); }
    if (!depth) s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vImF;')
      .replace('if (diffuseColor.a < .45) discard;', `if (diffuseColor.a < .45) discard;
        if (vImF < 1. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= vImF) discard;   // screen-door crossfade with the model (complementary pattern)`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { vec3 on = impS(tImpN).xyz * 2. - 1.; normal = normalize(vBX * on.x + vBY * on.y + vBZ * on.z); }`)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
          reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * vec3(.85, 1., .5) * (pow(max(dot(V, L), 0.), 5.) * .6 + .05);
          // the quad stands in for a porous crown: needles shadow each other's sheen, so the smooth-surface
          // Fresnel of a flat quad seen at a grazing angle (camera above the canopy) read as frost
          reflectedLight.directSpecular *= .2; reflectedLight.indirectSpecular *= .35; }`)
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;');
  };
  // the shadow pass draws the depth material with shadowSide[material.side] (FrontSide -> BackSide),
  // which culled every camera-facing impostor quad: far trees cast no shadow at all
  if (!depth) m.shadowSide = THREE.DoubleSide;
  m.customProgramCacheKey = () => 'impA3' + L + (depth ? 'd' : '');
  return m;
}
// Build the texture arrays from every kind whose last band is an impostor ({ imp, impSrc: { c, n, R, cy, n } } part:
// atlas URLs and frame layout) and swap in the shared material / quad / layer. The atlases are copied on the GPU
// (texSubImage3D straight from the decoded images: no canvas, so colour under zero alpha survives for the mips).
async function attachImpostors(renderer, lib, q) {
  const list = [];
  for (const L of Object.values(lib)) { const b = L.bands?.[L.bands.length - 1], p = b && b.d === Infinity && b.parts.find(x => x.imp && x.impSrc); if (p) list.push(p); }
  if (!list.length) return;
  const tl2 = new THREE.TextureLoader(), srcs = [...new Map(list.map(p => [p.impSrc.c, p.impSrc])).values()];
  const imgs = await Promise.all(srcs.map(sr => Promise.all([tl2.loadAsync(sr.c), tl2.loadAsync(sr.n)])));
  const size = imgs[0][0].image.width, n = srcs.length;
  const arr = srgb => { const t = new THREE.DataArrayTexture(null, size, size, n); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
    t.flipY = false; t.premultiplyAlpha = false; t.source.dataReady = false; t.needsUpdate = true; return t; };
  const cA = arr(true), nA = arr(false), pos = new THREE.Vector3();
  imgs.forEach(([c, nn], j) => {
    if (c.image.width !== size || nn.image.width !== size) console.warn('impostor atlas size differs', srcs[j].c);
    pos.set(0, 0, j); renderer.copyTextureToTexture(c, cA, null, pos); renderer.copyTextureToTexture(nn, nA, null, pos);
  });
  const R = new Float32Array(n), Cy = new Float32Array(n); srcs.forEach((sr, j) => { R[j] = sr.R; Cy[j] = sr.cy; });
  const frames = srcs[0].frames, mat = snowify(impostorArrayMaterial(cA, nA, R, Cy, frames, q)), depthMat = impostorArrayMaterial(cA, nA, R, Cy, frames, q, true), geo = quad();
  const layer = new Map(srcs.map((sr, j) => [sr.c, j]));
  for (const p of list) Object.assign(p, { geo, mat, depthMat, layer: layer.get(p.impSrc.c) });
}
let impQuad; const quad = () => impQuad || (impQuad = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; })());

// ---------- sward cover: patches of blade cards ----------
// Row (strip of sward_c.webp, tools/build_sward.py) and height come per instance in aInst.x = row + height fraction.
// Per row: height (m) and the tone it leans to (rgb, share): meadow = the ground's own tone, seed heads straw,
// dwarf shrubs dark green, desert bunch grass pale straw, the flower strip has its own.
const COVER = { h: [0.20, 0.40, 0.48, 0.80, 0.26, 0.42, 0.42, 0.60],
  tone: [[0, 0, 0, 0], [0.105, 0.140, 0.032, 0.25], [0.250, 0.205, 0.085, 0.55], [0.235, 0.195, 0.080, 0.5], [0.056, 0.082, 0.024, 0.75], [0.075, 0.124, 0.028, 0.6], [0.330, 0.262, 0.145, 0.8], [0.200, 0.232, 0.150, 1]],
  scrub: [0.150, 0.142, 0.088, 0.9] };   // the dwarf shrub row in the desert: grey-green saltbush
// n cards ~w m wide scattered over a 1.5 m patch, each leaning outward; aLean: m sideways per m of height, side of the card (-1 .. 1)
function coverGeo(n, seg, w) {
  const pos = [], nor = [], uv = [], lean = [], idx = []; let u = 7; const rnd = () => (u = (u * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const a = (i / n + rnd() * 0.12) * Math.PI * (i % 2 ? 1 : -1), r = 0.56 * Math.sqrt((i + 0.5) / n), g = i * 2.4 + rnd(), cx = Math.cos(g) * r, cz = Math.sin(g) * r;
    const tx = Math.cos(a), tz = Math.sin(a), hw = w * (0.42 + rnd() * 0.2), s = tx * cz - tz * cx < 0 ? -1 : 1, l = s * (0.12 + rnd() * 0.3), u0 = rnd(), h = 0.78 + rnd() * 0.4, b = pos.length / 3;
    for (let k = 0; k <= seg; k++) for (const e of [-1, 1]) {
      const y = k / seg; pos.push(cx + tx * hw * e, y * h, cz + tz * hw * e); lean.push(-tz * l * y, tx * l * y, e); uv.push(u0 + e * hw / 2.4, y); nor.push(-tz * s * 0.3, 1, tx * s * 0.3);
    }
    for (let k = 0; k < seg; k++) { const q = b + k * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, v, z] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aLean', lean, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, z));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
// fadeEnd: the cover sinks into the terrain's own grass over the last third of its range
function coverMaterial(map, fadeEnd, ms, B) {
  const snowy = B.snow > 0, tone = COVER.tone.map((t, i) => new THREE.Vector4(...(i === 4 && B.dryness > 0.8 ? COVER.scrub : t)));
  map.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, alphaToCoverage: ms, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, VU, SWU, { uCvH: { value: COVER.h }, uCvT: { value: tone } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 aInst; attribute vec3 aLean; uniform float uCvH[8]; uniform vec4 uCvT[8]; uniform float uTime; uniform vec2 uWind; varying vec3 vTone, vCv;` + SWARD_GLSL)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2(uv.x * length(instanceMatrix[1].xyz) + swH(floor(instanceMatrix[3].xz * 8.)), (floor(aInst.x) + 1. - uv.y) * .125);')
      .replace('#include <begin_vertex>', `
        int row = int(aInst.x); vec3 wp0 = instanceMatrix[3].xyz; float d0 = distance(wp0, cameraPosition);
        float H = uCvH[row] * (.6 + .8 * fract(aInst.x)) * smoothstep(${fadeEnd.toFixed(1)}, ${(fadeEnd * 0.66).toFixed(1)}, d0);
        H *= max(.3, 1. - ${B.dryness > 0.8 || snowy ? '.62' : '.18'} * dot(position.xz, position.xz));   // single tussocks are round, a sward only a little uneven
        // the instance scale sc is the patch's footprint, heights are metres. The foot follows the slope and reaches into the
        // ground, the blades grow up, so a bank faces the eye with its grass. From above, cards would show as lines: near
        // ones lose their foot (fragment shader), far ones sink into the terrain's own grass; the few cards of the far
        // patches do so on any ground that faces the eye (a hillside across the valley), and stay on what is seen edge-on.
        vec3 toE = (cameraPosition - wp0) / d0; float sc = length(instanceMatrix[1].xyz);
        H *= 1. - max(smoothstep(.24, .48, toE.y) * smoothstep(8., 18., d0), smoothstep(.12, .3, dot(toE, instanceMatrix[1].xyz) / sc) * smoothstep(${(fadeEnd * 0.28).toFixed(1)}, ${(fadeEnd * 0.5).toFixed(1)}, d0));
        vec3 up = mix(vec3(0., 1., 0.), vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y) / sc, .75) / sc;
        vec3 transformed = vec3(position.x, position.y > 0. ? 0. : -.07, position.z) + up * (position.y * H); H /= sc; transformed.xz += aLean.xy * H;
        // gusts travel across the sward with the wind; tall thin stems move most
        float gu = sin(uTime * 1.6 - dot(wp0.xz, uWind) * .35) * .6 + sin(uTime * 3.7 + wp0.x * 1.3 + position.x * 4.) * .25 + .4;
        transformed.xz += uWind * gu * position.y * position.y * H * H * .32;
        vec4 tn = uCvT[row]; vTone = mix(plantTone(swardTone(wp0.xz, normalize(instanceMatrix[1].xyz).y)), tn.rgb, tn.a); vCv = vec3(position.y, aLean.z, dot(toE, instanceMatrix[1].xyz) / sc);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTone, vCv; uniform vec3 uSun; uniform float uWet, uSnow;` + SWARD_GLSL)
      // strip colours are ratios (mean 0.25); the foot of the sward gets little light; the tips fade before the next strip
      .replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv, -.5);
        float vY = vCv.x, rag = swH(floor(vMapUv * vec2(170., 8.))) * .34;   // each bunch of blades leaves the ground at its own height: no straight foot
        diffuseColor = vec4(tx.rgb * 4. * vTone * mix(.56, 1.16, smoothstep(.05, .62, vY)) * (1. - uWet * .14), tx.a * smoothstep(1., .93, vY) * smoothstep(-.02, .04, vY - rag)
          - smoothstep(.45, 1., abs(vCv.y)) * (.25 + .9 * vY) - smoothstep(.2, .55, vCv.z) * (1. - smoothstep(0., .5, vY)) * .75);   // blades thin out to the sides, tall ones first; no straight foot seen from above
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .825, .86), ${snowy ? '.22' : 'uSnow * .6'} * smoothstep(.2, .9, vY));`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .2) / .36, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;')   // both faces of a card take the light of the up side
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition), L = normalize((viewMatrix * vec4(uSun, 0.)).xyz); float b = pow(max(-dot(V, L), 0.), 4.);
          reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * b * .9 * vCv.x; reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .3; }`);
  };
  m.customProgramCacheKey = () => 'cover6' + fadeEnd.toFixed(1) + snowy;
  return m;
}

// distance bands per kind group (metres, PC; multiplied by q.lodScale)
const BANDS = {
  tree: [40, 95, Infinity], sap: [30, 70], deadTree: [45, 120], cover: [17, 44, 92], grass: [20], fern: [22, 50], shrub: [32, 90],
  rock: [35, 120], log: [35, 110], small: [18, 40], litter: [55],
};
// kind -> asset
const TREE_K = { pine0: 'pine0', pine1: 'pine1', pine2: 'pine2', snag: 'snag', sapFir: 'sapFir', sapPine: 'sapPine' };
const PROP_K = { deadTree: ['deadTree', 'deadTree'], mossRock: ['mossRockA', 'rock'], mossRock2: ['mossRockB', 'rock'], mossRock3: ['mossRockC', 'rock'], boulder: ['boulder', 'rock'],
  stump: ['stump', 'log'], log: ['logLarge', 'log'], logPine: ['logPine', 'log'], logTrunk: ['logTrunk', 'log'], roots: ['roots', 'log'],
  fern: ['fernA', 'fern'], fern2: ['fernB', 'fern'], shrub: ['shrubA', 'shrub'], shrub2: ['shrubB', 'shrub'], weed: ['weed', 'fern'],
  grass: ['tuftA', 'grass'], grass2: ['tuftB', 'grass'], grass3: ['tuftC', 'grass'], twigs: ['twigs', 'small'], scrub: ['scrub', 'shrub'], quiver: ['quiver', 'small'] };
const OLD_K = { rock: ['rock_07', 'rock'], roadStone: ['rock_09', 'small'], branches: ['dry_branches_medium_01', 'small'] };
const WINDY = { fern: [0.18, 0.02], shrub: [0.012, 0.015], grass: [0.55, 0.0], small: [0, 0], rock: [0, 0], log: [0, 0], deadTree: [0.0008, 0.0] };

export async function buildVegLib(renderer, q, world) {
  const tq = q.texQ || 'hi', s = q.lodScale || 1, ms = q.msaa > 0, lite = tq === 'lo';
  const B = BIOMES[world?.biome || 'forest'], desert = world?.biome === 'desert'; setSward(world?.biome);
  const [TJ, TB] = await bin('trees'), [PJ, PB] = await bin('props');
  const lib = {}, mats = new Map(); VU.uSnowCov.value = B.snow ? 0.9 : 0;
  const band = (key, list) => BANDS[key].map((d, i) => ({ d: d * s * (key === 'grass' || key === 'cover' || key === 'fern' || key === 'small' || key === 'litter' || (lite && key === 'shrub') ? (q.groundScale ?? 1) : key === 'tree' ? (q.treeScale ?? 1) : 1), parts: list[i] || [] }));
  // ---- trees ----
  const cardMat = {};
  for (const sp of ['fir', 'pine']) {
    const m = new THREE.MeshStandardMaterial({ map: vtex(`cards_${sp}_c`, { srgb: true, flip: true, q: tq }), normalMap: vtex(`cards_${sp}_n`, { flip: true, q: tq }), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, alphaToCoverage: ms });
    cardMat[sp] = snowify(windMat(m, 0.0011, 0.012, 'cards3', foliageExtra({ crown: true })));
  }
  const woodMat = (tex) => { const k = 'w' + tex.diff; if (mats.has(k)) return mats.get(k);
    const m = new THREE.MeshStandardMaterial({ map: vtex(tex.diff, { srgb: true, q: tq }), normalMap: tex.nor && vtex(tex.nor, { q: tq }), roughnessMap: tex.arm && vtex(tex.arm, { q: tq }), roughness: 1, metalness: 0 });
    windMat(m, 0.0011, 0.004, 'wood3', s => {
      // trunk foot: the bottom ring of the root flare reaches 0.6 m into the ground, so a tree on a
      // slope never shows a gap on its downhill side (no other wood sits below 1.7 m)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTrH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrH = position.y; transformed.y -= smoothstep(.12, -.09, position.y) * .6;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrH;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float L = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(L), diffuseColor.rgb, .72) * vec3(.95, .95, 1.);   // bark: less orange
            float moss = smoothstep(1.6, .1, vTrH);   // foot of the trunk: moss, damp soil splash, darker
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .085, .045) + L * .25, moss * .55) * mix(1., .7, moss); }`);
    }); snowify(m, 'wood'); mats.set(k, m); return m; };
  for (const [kind, id] of Object.entries(TREE_K)) {
    const t = TJ.trees[id]; if (!t) continue;
    // wood: separate trunk / branch / dead-branch materials near (PC); one merged part with the trunk
    // bark material for LOD1 and on Quest (fewer draw calls, bark reads the same at that size)
    const woodParts = (l, L) => {
      if (L === 0 && !lite) return l.wood.map(w => ({ geo: geom(TB, w), mat: woodMat(w.tex), shadow: true }));
      const lw = lite ? t.lods[1].wood : l.wood, trunk = lw.find(w => /trunk/.test(w.mat)) || lw[0];   // Quest: LOD1 wood also near
      return [{ geo: mergeGeometries(lw.map(w => geom(TB, w))), mat: woodMat(trunk.tex), shadow: true }];
    };
    const lodParts = t.lods.map((l, L) => [
      ...woodParts(l, L),
      ...(l.cards ? [{ geo: geom(TB, l.cards, { crown: [l.cards.crown, 3], shade: [l.cards.shade, 1] }), mat: cardMat[t.sp], shadow: true }] : []),
    ]);
    let parts = lodParts;
    if (!t.small) {
      const impSrc = { c: `${BASE}tex/${tq}/imp_${id}_c.webp`, n: `${BASE}tex/${tq}/imp_${id}_n.webp`, R: Math.hypot(t.height / 2, t.radius) * 1.02, cy: t.height / 2, frames: TJ.imp.n };
      parts = [...lodParts, [{ geo: null, impSrc, shadow: (q.shadowFar || 0) > BANDS.tree[1] * s * (q.treeScale ?? 1), imp: true }]];
    }
    lib[kind] = { bands: band(t.small ? 'sap' : 'tree', parts), obst: t.small ? null : { r: t.trunkR + 0.05, h: 30 }, size: new THREE.Vector3(t.radius * 2, t.height, t.radius * 2), height: t.height };
  }
  // ---- scanned props ----
  const propMat = (p, grp, ground) => { const k = p.tex.map + grp + !!ground; if (mats.has(k)) return mats.get(k);
    const fl = !!p.flip;
    const m = new THREE.MeshStandardMaterial({ map: p.tex.map && vtex(p.tex.map, { srgb: true, q: tq, flip: fl }), normalMap: p.tex.nor && vtex(p.tex.nor, { q: tq, flip: fl }), roughnessMap: p.tex.arm && vtex(p.tex.arm, { q: tq, flip: fl }),
      roughness: p.tex.arm ? 1 : (p.rough ?? 0.85), metalness: 0, side: p.double ? THREE.DoubleSide : THREE.FrontSide, alphaTest: p.cut ? 0.45 : 0, alphaToCoverage: p.cut && ms, vertexColors: !!p.vcol });
    const [wk, fl2] = WINDY[grp] || [0, 0];
    if (p.cut) windMat(m, wk, fl2, 'prop3' + grp + (ground || '') + (p.vcol ? 'v' : ''), foliageExtra({ ground, trans: grp === 'grass' ? 1.3 : 0.8, fadeEnd: ground ? BANDS[grp][BANDS[grp].length - 1] * s * (q.groundScale ?? 1) : 0 }));
    else if (wk) windMat(m, wk, fl2, 'propw' + grp);
    snowify(m, p.cut ? 'card' : 'wood');
    mats.set(k, m); return m; };
  // Quest: the far band of grass / ferns / shrubs draws simpler index buffers over the same LOD1 vertices
  // (tools/build_veg_lolipop_quest.mjs -> props_quest.*: grass blades ~2 triangles instead of 4, fronds ~45 %)
  const PQ = lite ? await Promise.all([fetch(BASE + 'props_quest.json').then(r => (r.ok ? r.json() : null)), fetch(BASE + 'props_quest.bin').then(r => (r.ok ? r.arrayBuffer() : null))])
    .then(([j, b]) => (j && b ? { j, idx: new Uint32Array(b) } : null)).catch(() => null) : null;
  for (const [kind, [id, grp]] of Object.entries(PROP_K)) {
    const P = PJ.props[id]; if (!P) continue;
    const ground = kind === 'weed' ? PMEAN.weed : PMEAN[grp] || null, q1 = PQ?.j.props[id];
    const lods = P.lods.map((l, L) => (lite && grp === 'grass' ? P.lods[1] : l).map((p, pi) => {
      const geo = geom(PB, p, p.vcol ? { color: [p.vcol, 3] } : {}), r = L === 1 && q1?.[pi];
      if (r) geo.setIndex(new THREE.BufferAttribute(PQ.idx.slice(r.o, r.o + r.n), 1));
      return { geo, mat: propMat(p, grp, ground), shadow: L === 0 && (grp === 'rock' || grp === 'log' || grp === 'shrub' || grp === 'deadTree'), ground }; }));
    const size = new THREE.Vector3(...P.size);
    const obst = grp === 'rock' ? { r: Math.max(size.x, size.z) * 0.4, h: size.y, rock: true } : (kind === 'stump' ? { r: 0.45, h: 0.5, rock: true } : kind === 'deadTree' ? { r: 0.15, h: 2.5 } : null);
    const bands = band(grp, lods);
    if (lite && grp === 'deadTree') bands[0].d *= 0.6;   // Quest: the 5k-triangle twig LOD0 only within ~19 m
    lib[kind] = { bands, obst, size };
  }
  await Promise.all(Object.entries(OLD_K).map(async ([kind, [id, grp]]) => {
    const [m0, m1] = await Promise.all([model(id, 0), model(id, 1)]);
    lib[kind] = { bands: band(grp, [[{ geo: m0.geo, mat: m0.mat, shadow: grp === 'rock' }], [{ geo: m1.geo, mat: m1.mat, shadow: false }]]), obst: grp === 'rock' ? { r: Math.max(m0.size.x, m0.size.z) * 0.42, h: m0.size.y, rock: true } : null, size: m0.size.clone() };
  }));
  // ---- forest-floor decals: needle duff / needles + cones / leaves / moss (tools/build_veg_litter.mjs,
  // ambientCG CC0), a 1 m quad lying on the ground (chunk.js orients it to the slope), atlas cell
  // from instance field 8; tinted per instance (darker at trunk bases: contact darkening)
  {
    const g = new THREE.PlaneGeometry(1, 1, 1, 1); g.rotateX(-Math.PI / 2); g.computeBoundingSphere();
    const m = new THREE.MeshStandardMaterial({ map: vtex('litter_c', { srgb: true, q: tq }), normalMap: vtex('litter_n', { q: tq }), alphaTest: 0.45, alphaToCoverage: ms,
      roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aInst;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          { float c = floor(aInst.x + .5); vec2 o = vec2(mod(c, 2.), floor(c * .5)) * .5;
            vMapUv = .004 + vMapUv * .492 + o; vNormalMapUv = .004 + vNormalMapUv * .492 + o; }`);
      // needle sprigs from the scan are orange; real duff reads grey-brown: pull toward it
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          { float L = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(L), diffuseColor.rgb, .72) * vec3(.97, .96, 1.); }`)
        .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
            diffuseColor.a = clamp((diffuseColor.a - .3) / .4, 0., 1.); if (diffuseColor.a < .03) discard;
          #else
            if (diffuseColor.a < alphaTest) discard;
          #endif`);
    };
    m.customProgramCacheKey = () => 'litter1';
    snowify(m, 'card');
    lib.litter = { bands: band('litter', [[{ geo: g, mat: m, shadow: false }]]), obst: null, size: new THREE.Vector3(1, 0.05, 1) };
  }
  lib.cover = { bands: band('cover', coverBands()).map((b, i) => ({ ...b, thin: i === 2 ? 450 : 0 }))   /* per mille left out (vegpool.js classify) */, obst: null, size: new THREE.Vector3(1.6, 0.7, 1.6) };
  function coverBands() {
    const mat = coverMaterial(vtex('sward_c', { srgb: true, q: tq }), BANDS.cover[2] * s * (q.groundScale ?? 1), ms, B);
    // cards per patch, segments up a card: bent blades near, flat cards further out, two wide ones at the end
    return [coverGeo(lite ? 9 : 14, 2, 1.0), coverGeo(lite ? 5 : 7, 1, 1.25), coverGeo(2, 1, 1.9)].map(geo => [{ geo, mat, shadow: false }]);
  }
  // ---- desert: saguaros where the generator puts its standing trees (same place, trunk radius and collider as the
  // dead conifer it would be elsewhere) ----
  if (desert && lib.snag) {
    const [CJ, CB] = await bin('cactus');
    const m = snowify(new THREE.MeshStandardMaterial({ map: vtex('cactus_c', { srgb: true, q: tq }), vertexColors: true, color: new THREE.Color(1.45, 1.42, 1.38), roughness: 0.78, metalness: 0 }), 'wood'), wood = m.onBeforeCompile;
    m.onBeforeCompile = st => { wood(st);   // a far stem never gets thinner than about a pixel (it would break up into dots)
      st.vertexShader = st.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize(vec3(normal.x, 0., normal.z) + 1e-4) * clamp(distance(instanceMatrix[3].xyz, cameraPosition) * .0006 - .19, 0., .6);'); };
    m.customProgramCacheKey = () => 'cactus';
    CJ.trees.forEach((t, i) => {   // sparse and light: real geometry out to the end of the view, no impostors
      const parts = t.lods.map(l => [{ geo: geom(CB, l, { color: [l.col, 3] }), mat: m, shadow: true }]);
      lib[`cactus${i}`] = { bands: [60 * s, 170 * s, q.view].map((d, b) => ({ d, parts: parts[b] })), obst: lib.snag.obst, size: new THREE.Vector3(t.radius * 2, t.height, t.radius * 2), height: t.height };
    });
  }
  Object.assign(lib, await loadLolipopLibrary(q, { band, ownImpostors: false, merge: true }));   // LOLIPOP spruce / birch (CC-BY, docs/ASSETS.md)
  await attachImpostors(renderer, lib, q);   // one texture array + one far-band draw for every tree kind
  for (const k of KIND) if (!lib[k]) lib[k] = { bands: [], obst: null, size: new THREE.Vector3(1, 1, 1) };
  return lib;
}
