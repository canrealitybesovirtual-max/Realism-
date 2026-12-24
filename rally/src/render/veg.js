// Vegetation library (step 3 rebuild): every KIND maps to real assets per distance band.
//  Trees (Poly Haven fir_tree_01 / pine_tree_01 / saplings, CC0): real trunk + branch geometry
//    (meshoptimizer LODs) carrying cards that sit exactly where the real needle sprays are, textured
//    from renders of the real needle geometry (tools/build_trees.mjs + tools/bake/vegbake.html);
//    crown occlusion + crown normal per card vertex; wind; species colour and leaf light: treelook.js.
//    Far: impostors baked from the same models (tools/bake_impostors.mjs: albedo, coverage, normal, depth),
//    lit by the scene sun with the same leaf light, casting shadows.
//  Ground cover: a continuous sward of card patches (kind 'cover', one draw per band, tools/build_sward.py) with
//    scanned grass tufts, ferns and weeds standing in it near the eye; all take their colour from the tone of the
//    ground they stand on (sward.js), so the cover ends in the terrain's own grass, not at an edge.
//  Dead wood / rocks: scanned assets (tools/build_veg.mjs). Desert: saguaros (tools/build_cactus.py).
// lib[kind] = { bands: [{ d, parts: [{ geo, mat, shadow }] }], obst: { r, h } | null, size: Vector3 }
// Band d = maximum camera distance for that band (metres, before q.lodScale).
import * as THREE from 'three';
import { U } from './materials.js';
import { model } from './assets.js';
import { LOOK } from './look.js';
import { KIND } from '../gen/chunk.js';
import { loadLolipopLibrary } from './lolipop.js';
import { BIOMES } from '../gen/world.js';
import { SCRUB, SCRUB_LOOK } from '../gen/scrub.js';
import { VIEWU, VIEW_GLSL } from '../world/viewcone.js';
import { LEAF, leafLook, leafLight, barkGLSL, depthGLSL, treeSnow, skyLoad, SHAPE_GLSL, SHAPE_VERT } from './treelook.js';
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
const treeSnowify = (m, o) => treeSnow(m, { uSnowCov: VU.uSnowCov, uSnow: U.uSnow, uWetV: U.uWet }, o);
const tl = new THREE.TextureLoader();
const TEX = new Map();
export function vtex(name, { srgb = false, flip = false, q }) {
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
// crown (a treelook.js species): tree cards, crown normal blend + the species' colour and leaf light; otherwise light
// through thin foliage toward the eye (grass, ferns)
// ground: mean colour (linear) of the plant's texture: it then takes the tone of the ground it stands on
function foliageExtra({ crown = null, ground = null, bias = -0.6, trans = 0.55, fadeEnd = 0 } = {}) {
  return s => {
    let mapCode = `vec4 sampledDiffuseColor = texture2D(map, vMapUv, ${bias.toFixed(2)}); diffuseColor *= sampledDiffuseColor;`;
    if (crown) {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown; attribute float shade; varying vec3 vCrownV; varying float vShade; varying float vFace;' + SHAPE_GLSL)
        // fade a card as it turns edge-on (no streaks)
        .replace('#include <project_vertex>', `#include <project_vertex>
          { vec3 nn = objectNormal;
            #ifdef USE_INSTANCING
            nn = mat3(instanceMatrix) * nn;
            #endif
            vFace = abs(dot(normalize(mat3(modelViewMatrix) * nn), normalize(-mvPosition.xyz))); }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${SHAPE_VERT} vShade = shade; vec3 cn = crown;
          #ifdef USE_INSTANCING
          cn = mat3(instanceMatrix) * cn;
          #endif
          vCrownV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * cn);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrownV; varying float vShade; varying float vFace;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n vec3 nGeo = normal; normal = normalize(mix(normal, vCrownV, .5));');
      mapCode += depthGLSL('vShade', crown) + ' diffuseColor.a *= smoothstep(.1, .32, vFace);';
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
          ${crown ? `// needles are thinner than blades: they start lower. Smaller than a pixel they are averages: a wider range, or a brush of needles closes into a leaf with a hard outline
          vec2 ftA_ = fwidth(vMapUv); float far_ = smoothstep(1., 5., max(ftA_.x, ftA_.y) * 1024.);
          diffuseColor.a = clamp((diffuseColor.a - mix(.17, .06, far_)) / mix(.42, .74, far_), 0., 1.);` : 'diffuseColor.a = clamp((diffuseColor.a - .22) / .42, 0., 1.);'} if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`);
    if (crown) { leafLook(s, crown); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        // ground plants as the cover and the terrain: only where the sun reaches; their normals point up, so without the damping leaves mirrored the blue sky like foil
        ${ground ? 'reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * pow(max(-dot(V, L), 0.), 4.) * .9; reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .3;'
    : `float back = pow(max(dot(V, L), 0.), 6.) * ${trans.toFixed(2)} + .03;
        reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * vec3(.7, .95, .4) * back * 1.2;`} }`)
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;');
  };
}

// ---------- impostors: one texture array, one draw for every tree kind ----------
// Every tree kind's impostor atlas (tools/bake_impostors.mjs; Poly Haven trees and LOLIPOP spruce / birch alike) is one
// layer of a texture array, so the far band of the whole forest is a single instanced draw (world/vegpool.js): per
// instance aInst = (layer + thinning fraction, visibility). Atlas: 6 x 3 cells of 1 : 2, tight around the tree: rows 0-1
// 12 azimuths seen level, row 2 six from 35 deg above. Snow stages load their own set (tex/imp/winter: snow lying on the
// boughs, birches without leaves), so the shader does nothing for it.
//  The quad faces the eye round the trunk; the nearest frame is shown, turned to the exact view by the crown's depth, and
//  a neighbour blends in only close to the switch, so there is one sharp picture instead of the average of three.
//  Up close (Quest from ~40 m) an atlas texel covers several pixels: a tiling needle / leaf texture cuts the coverage
//  into crisp sprays at the pixel's own size; far away the plain coverage goes to MSAA.
//  visibility 1: drawn; 0.5: drawn by a near band (the full model), hidden here unless IMPREF is far (the mirror
//  camera, src/render/mirrors.js, shows every tree as an impostor); 0: hidden behind 2+ rows of forest (vegpool.js
//  occlusion); +-(1000 + t0): fading in / out since LODT t0. A dead slot (freed chunk) has instanceMatrix[3].w = 0.
//  The shadow pass ignores visibility: a tree hidden from the eye can still shade the road.
// IMPREF: the pool keeps it at the camera; x > 1e8 (the mirror; y > 0: only trees nearer than y m) means "draw the
// near-band trees here too".
export const IMPREF = { value: new THREE.Vector3(1e9, 0, 0) };
export const LODT = { value: 0 };   // s: clock of the LOD crossfades (world/vegpool.js keeps it)
export const FADE_T = 0.3;          // s: a change of LOD is a short crossfade in time, so a still camera never shows a dither
// Distance fades of the far band that end in another representation, never in nothing (world/vegpool.js, world/chunks.js):
//  the horizon handover: every tree sinks into the ground over 14 m at its own distance inside viewcone.js viewBand while
//        the horizon mesh's canopy rises over the same range (chunks.js farMat), well inside the streamed radius, so
//        chunks arriving / leaving at the edge are never seen
//  z, w: thinning of small trees: a thinned tree (aInst.x fraction > 0.05, per-tree random r in it) shrinks away at
//        z + r * w m; the big trees stay
export const FARFADE = { value: new THREE.Vector4(1e9, 1e9 + 1, 1e9, 0) };
export const DITHER = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))';
const IMP_VERT = L => /* glsl */`
#define IMP_LAYERS ${L}
uniform vec4 uImpA[IMP_LAYERS]; uniform float uImpMY; attribute vec2 aInst;   // uImpA: radius, half height, detail channel, light through the leaves
flat varying vec4 vC0, vC1, vIm; flat varying vec4 vIs; varying vec3 vQ; varying vec2 vD;   // cells (column, row, tan / 2, 1 / 2 cos of the turn), (layer, weight of the 2nd, detail, light through), (sun in the quad's frame, azimuth)
void impFrame(float row, float k, float az, float ev, vec4 A, out vec4 c, out float ys) {
  float w = row < .5 ? .5235988 : 1.0471976, d = az - k * w, ef = row * .6108652; k = mod(k, row < .5 ? 12. : 6.);
  c = vec4(mod(k, 6.), row < .5 ? floor(k / 6.) : 2., tan(d) * .5, .5 / cos(d));
  ys = .5 * cos(ef) / (cos(ev) * (A.y * cos(ef) + A.x * sin(ef)) * uImpMY);
}
`;
const IMP_FRAG = /* glsl */`
uniform highp sampler2DArray tImpC, tImpN; flat varying vec4 vC0, vC1, vIm; flat varying vec4 vIs; varying vec3 vQ; varying vec2 vD;
vec3 cellUV(vec4 c, vec2 f) { f = clamp(f, .006, .994); return vec3((c.x + f.x) / 6., (c.y + 1. - f.y) / 3., vIm.x); }   // atlases are stored top row first
`;
function impostorArrayMaterial(cArr, nArr, dTex, A, my, q, winter, depth = false) {
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5 })
    : new THREE.MeshStandardMaterial({ alphaTest: 0.45, roughness: 0.9, metalness: 0, alphaToCoverage: q.msaa > 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uImpA: { value: A }, uImpMY: { value: my }, tImpC: { value: cArr }, tImpN: { value: nArr }, tImpD: { value: dTex }, uImpRef: IMPREF, uLodT: LODT, uFarFade: FARFADE }, VU, VIEWU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + IMP_VERT(A.length) + (depth ? '' : 'uniform vec3 uImpRef, uSun; uniform float uLodT; uniform vec4 uFarFade; flat varying vec3 vBX, vBY, vBZ; flat varying vec2 vImF;' + VIEW_GLSL) + SHAPE_GLSL)
      .replace('#include <begin_vertex>', `
        int imL_ = int(aInst.x + .5); vec4 imA_ = uImpA[imL_];
        mat4 imM_ = modelMatrix; bool imOff_ = false; float imS_ = 1.;
        #ifdef USE_INSTANCING
        imM_ = modelMatrix * instanceMatrix;
        imOff_ = imM_[3].w < .5 ${depth ? '' : '|| (aInst.y < .25 && aInst.y > -999.) || (aInst.y < .75 && aInst.y > -999. && uImpRef.x < 1e8) || (uImpRef.x > 1e8 && uImpRef.y > 0. && distance(imM_[3].xyz, cameraPosition) > uImpRef.y)'};   // dead slot / occluded / drawn by a near band / past the mirror's tree range
        if (imM_[3].w < .5) imM_ = modelMatrix;
        #endif
        vec3 imV_ = ${depth ? 'normalize(transpose(mat3(imM_)) * vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]));   // the sun sees every tree from the same side: turned to the shadow camera itself, which rides with the car, each shadow slid about and changed its picture on the way'
          : 'normalize((inverse(imM_) * vec4(cameraPosition, 1.)).xyz - vec3(0., imA_.y, 0.));'}
        float imAz_ = atan(imV_.x, imV_.z), imEv_ = clamp(asin(clamp(imV_.y, -1., 1.)), 0., 1.2), imCa_ = cos(imAz_), imSa_ = sin(imAz_), imCe_ = cos(imEv_), imSe_ = sin(imEv_);
        vec3 imBx_ = vec3(imCa_, 0., -imSa_), imBy_ = vec3(-imSa_ * imSe_, imCe_, -imCa_ * imSe_);
        float imRy_ = (imA_.y * imCe_ + imA_.x * imSe_) * uImpMY, imY_ = position.y * imRy_;
        vec3 imCs_ = crownShape(imM_[3].xz), transformed = vec3(0., imA_.y, 0.) + position.x * imA_.x * imCs_.z * imBx_ + imY_ * imBy_; transformed.xz += imCs_.xy * max(transformed.y - 2., 0.);
        // the nearest frame, and across the nearer cell border a neighbour that blends in only close to the switch
        float imE_ = imEv_ / .6108652, imR_ = min(floor(imE_ + .5), 1.), imFe_ = imE_ - imR_, imG_ = imAz_ / (imR_ < .5 ? .5235988 : 1.0471976), imK_ = floor(imG_ + .5), imFa_ = imG_ - imK_;
        float imWa_ = .5 * smoothstep(.4, .5, abs(imFa_)), imWe_ = imR_ > .5 && imFe_ > 0. ? 0. : .5 * smoothstep(.38, .5, abs(imFe_)), imY0_, imY1_;
        impFrame(imR_, imK_, imAz_, imEv_, imA_, vC0, imY0_);
        if (imWe_ > imWa_) { float r1 = imR_ + sign(imFe_); impFrame(r1, floor(imAz_ / (r1 < .5 ? .5235988 : 1.0471976) + .5), imAz_, imEv_, imA_, vC1, imY1_); }
        else impFrame(imR_, imK_ + (imFa_ < 0. ? -1. : 1.), imAz_, imEv_, imA_, vC1, imY1_);
        vQ = vec3(position.x, imY_ * imY0_ + .5, imY_ * imY1_ + .5); vIm = vec4(float(imL_), max(imWa_, imWe_), imA_.zw);
        vD = vec2(position.x * imA_.x, imY_) / 3.2 + fract(imM_[3].xz * .37);   // 3.2 m tile
        ${depth ? '' : `mat3 imNm_ = mat3(viewMatrix) * mat3(imM_); vBX = normalize(imNm_[0]); vBY = normalize(imNm_[1]); vBZ = normalize(imNm_[2]);
        vec3 imLs_ = normalize(transpose(mat3(imM_)) * uSun); vIs = vec4(dot(imLs_, imBx_), imLs_.x * imSa_ + imLs_.z * imCa_, imCa_, imSa_);
        vImF = vec2(0.);
        #ifdef USE_INSTANCING
        if (uImpRef.x < 1e8 && abs(aInst.y) > 999.) { float f = clamp((uLodT - (abs(aInst.y) - 1000.)) / ${FADE_T.toFixed(2)}, 0., 1.); if (aInst.y < 0. ? f >= 1. : f <= 0.) imOff_ = true; if (f < 1.) vImF = vec2(sign(aInst.y), f); }
        // horizon handover inside the radius streamed in this direction (src/world/viewcone.js) + small-tree thinning
        // (FARFADE.zw), sooner beside the view direction: every tree at its own distance, growing out of the ground
        { vec2 fdV_ = imM_[3].xz - cameraPosition.xz; float fdD_ = length(fdV_), fdR_ = aInst.x - float(imL_); vec2 fdB_ = viewBand(viewR(fdV_), uViewH.xy);
          imS_ = clamp((mix(fdB_.x + 14., fdB_.y, fract(sin(dot(imM_[3].xz, vec2(12.9898, 78.233))) * 43758.5453)) - fdD_) / 14., 0., 1.);
          if (fdR_ > .05) { float thD_ = (uFarFade.z + (fdR_ - .05) * 2.5 * uFarFade.w) * (1. - .45 * viewSide(fdV_)); imS_ *= clamp((thD_ - fdD_) / (.08 * thD_), 0., 1.); }
          if (imS_ <= 0.) imOff_ = true; }
        #endif`}
        transformed *= imOff_ ? 0. : imS_;   // off: all four corners on one point, nothing rasterised
      `)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 0., 1.);');
    if (depth) {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + IMP_FRAG)
        .replace('#include <map_fragment>', 'diffuseColor.a = texture(tImpC, cellUV(vC0, vec2(vQ.x * vC0.w + .5, vQ.y))).a;').replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .4) discard;');
      return;
    }
    // receivers: look the shadow up one tree size toward the sun, so the camera-facing quad is not shadowed by its own
    // sun-facing caster quad (the two planes cross through the tree centre: half of every impostor went dark)
    s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
        vec4 imWp_ = worldPosition; worldPosition.xyz += normalize(uSun) * length(imA_.xy);
        #endif
        #include <shadowmap_vertex>
        #ifdef USE_SHADOWMAP
        worldPosition = imWp_;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + IMP_FRAG + 'uniform sampler2D tImpD; flat varying vec3 vBX, vBY, vBZ; flat varying vec2 vImF;\n')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vImF.x != 0. && (${DITHER} < vImF.y) == (vImF.x < 0.)) discard;   // crossfade with the model (complementary pattern, vegpool.js lodFade)`)
      .replace('#include <map_fragment>', `
        vec2 imF_ = vec2(vQ.x * vC0.w + .5, vQ.y); vec4 imN_ = texture(tImpN, cellUV(vC0, imF_));
        imF_.x += (imN_.a * 2. - 1.) * vC0.z; vec4 imC_ = texture(tImpC, cellUV(vC0, imF_));   // the crown turned by its depth
        if (vIm.y > .01) { vec2 f1 = vec2(vQ.x * vC1.w + .5, vQ.z); vec4 n1 = texture(tImpN, cellUV(vC1, f1)); f1.x += (n1.a * 2. - 1.) * vC1.z; vec4 c1 = texture(tImpC, cellUV(vC1, f1));
          float a = mix(imC_.a, c1.a, vIm.y); imC_ = vec4(mix(imC_.rgb * imC_.a, c1.rgb * c1.a, vIm.y) / max(a, .004), a); imN_ = mix(imN_, n1, vIm.y); }
        bool imBi_ = vIm.z > 1.5 && vIm.z < 2.5; ${winter || q.texQ !== 'lo' ? '' : 'if (imBi_) imC_.a *= .84;   // birches: as open as their near model, on Quest a lighter one'}
        float imSn_ = ${winter ? 'smoothstep(.16, .4, dot(imC_.rgb, vec3(.3, .59, .11)))' : '0.'};   // snow in the atlas
        vec3 imT_ = texture(tImpD, vD).rgb; float imBk_ = max(${winter ? 'imBi_ ? 1. : (1. - imSn_) * ' : 'imBi_ ? smoothstep(.5, .66, imC_.b / (imC_.g + 1e-4)) : '}smoothstep(.96, 1.12, imC_.r / (imC_.g + 1e-4)), abs(vIm.z - 1.) > .5 && vC0.y < 1.5 && vQ.y < .14 && abs(vQ.x) < .16 ? 1. : 0.), imLf_ = 1. - max(imBk_, imSn_), imPx_ = fwidth(vD.x) * 512.;
        // how far in front a needle stands: small mip levels average that away, so it is spread again; the front ones are bright and the last to go where the crown is thin, the gaps between them are dark and open first
        float imFr_ = clamp(.5 + ((vIm.z < .5 ? imT_.r : vIm.z < 1.5 ? imT_.g : vIm.z < 2.5 ? imT_.b : .5) - .5) * min(1. + .09 * imPx_, 2.2), 0., 1.), imCut_ = mix(.4, 1. - imFr_, imLf_);
        float imMag_ = 1. - smoothstep(8., 22., imPx_), imSd_ = imC_.a - (.12 + .76 * imCut_);   // 1: the brushes of the detail texture are resolved
        // a soft cut: a texel of the atlas is 8 cm of tree, and cut hard its smooth outlines were leaves the size of a hand; so the needles are feathery at the rim and thin boughs stay
        diffuseColor = vec4(imC_.rgb * mix(1., vIm.z < 1.5 ? .45 + .9 * imFr_ : .62 + .68 * imFr_, imLf_), mix(clamp((imC_.a - .16) / .5, 0., 1.), imC_.a > .04 ? clamp(imSd_ / .55 + .5, 0., 1.) : 0., imMag_));${winter ? '\n        if (imBi_) diffuseColor.a = clamp((imC_.a - .02) / .9, 0., 1.);   // bare twigs are thinner than a texel: no cut' : ''}
        tlBark = imBk_ > .5 ? 1. : 0.; float imOp_ = smoothstep(.02, .07, dot(imC_.rgb, vec3(.3, .59, .11)));   // open to the sky: the crown shade baked into the colour`)
      .replace('#include <color_fragment>', `#ifdef USE_INSTANCING_COLOR
        diffuseColor.rgb *= mix(mix(vColor, vec3(dot(vColor, vec3(.333))), imBk_), vec3(1.), imSn_);
        #endif`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          if (diffuseColor.a < .04) discard;
        #else
          if (diffuseColor.a < .5) discard;
        #endif`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { vec3 on = imN_.xyz * 2. - 1.; normal = normalize(vBX * on.x + vBY * on.y + vBZ * on.z); }`)
      .replace('#include <normal_fragment_maps>', `
        float imZ_ = imN_.a * 2. - 1.;
        tlSelf = mix(.22, .82, smoothstep(-.7, .6, vQ.x * vIs.x + imZ_ * vIs.y));   // the crown's own shadow: no map holds it here`);
    leafLight(s, 'vIm.w * (1. - imSn_)');
  };
  // the shadow pass draws the depth material with shadowSide[material.side] (FrontSide -> BackSide),
  // which culled every camera-facing impostor quad: far trees cast no shadow at all
  if (!depth) m.shadowSide = THREE.DoubleSide;
  m.customProgramCacheKey = () => 'impF' + A.length + (depth ? 'd' : winter ? 'w' : '');
  return m;
}
// Build the texture arrays for every kind whose last band is an impostor and swap in the shared material / quad / layer.
// The atlases are copied on the GPU (texSubImage3D straight from the decoded images: no canvas, so colour under zero
// alpha survives for the mips). only: the kinds this biome grows (the desert: dead trees; the others share one layer), null: all.
async function attachImpostors(renderer, lib, q, only, winter) {
  const J = await fetch(BASE + 'tex/imp/imp.json').then(r => r.json());
  const list = Object.entries(lib).map(([k, L]) => { const b = L.bands?.[L.bands.length - 1]; return [k, b && b.d === Infinity && J.trees[k] && b.parts.find(x => x.imp)]; }).filter(x => x[1]);
  const names = list.map(x => x[0]).filter(k => !only || only.includes(k)), n = names.length; if (!n) return;
  const tl2 = new THREE.TextureLoader(), load = p => Promise.all(names.map(k => tl2.loadAsync(`${BASE}tex/imp/${winter ? 'winter/' : ''}${k}_${p}.webp`)));
  const pos = new THREE.Vector3(), arr = (imgs, srgb) => {
    const { width, height } = imgs[0].image, t = new THREE.DataArrayTexture(null, width, height, n); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
    t.flipY = false; t.premultiplyAlpha = false; t.source.dataReady = false; t.needsUpdate = true;
    imgs.forEach((im, j) => { pos.set(0, 0, j); renderer.copyTextureToTexture(im, t, null, pos); }); return t; };
  const cA = arr(await load('c'), true), nA = arr(await load('n'), false), dT = await tl2.loadAsync(`${BASE}tex/imp/detail.webp`); dT.wrapS = dT.wrapT = THREE.RepeatWrapping;
  const A = names.map(k => { const t = J.trees[k], g = LEAF[t.sp]; return new THREE.Vector4(t.r, t.h, g.det, g.trans); });
  const mat = treeSnowify(impostorArrayMaterial(cA, nA, dT, A, J.my, q, winter), { bark: 'tlBark', open: 'imOp_', baked: winter }), depthMat = impostorArrayMaterial(cA, nA, dT, A, J.my, q, winter, true), geo = quad();
  for (const [k, p] of list) Object.assign(p, { geo, mat, depthMat, layer: Math.max(0, names.indexOf(k)) });
}
let impQuad; const quad = () => impQuad || (impQuad = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; })());

// ---------- sward cover: patches of blade cards ----------
const halton2 = i => { let r = 0, f = 0.5; for (; i > 0; i >>= 1, f /= 2) r += f * (i & 1); return r; };
// Row (strip of sward_c.webp, tools/build_sward.py) and height come per instance in aInst.x = row + height fraction.
// Per row: height (m), width and the tone it leans to (rgb, share): meadow = the ground's own tone, seed heads straw,
// dwarf shrubs dark green, desert bunch grass pale straw, the flower strip has its own.
const COVER = { h: [0.20, 0.40, 0.48, 0.80, 0.26, 0.42, 0.42, 0.60],
  u: [1, 1, 1.3, 1.9, 1, 1.6, 1, 1],   // how often the strip repeats across a card: the drawn stalks, heads and broad leaves are wider than life
  tone: [[0, 0, 0, 0], [0.105, 0.140, 0.032, 0.25], [0.250, 0.205, 0.085, 0.55], [0.235, 0.195, 0.080, 0.5], [0.056, 0.082, 0.024, 0.75], [0.075, 0.124, 0.028, 0.6], [0.330, 0.262, 0.145, 0.8], [0.200, 0.232, 0.150, 1]] };
// n cards ~w m wide scattered over a 1.5 m patch, each leaning outward; aLean: m sideways per m of height, side of the card (-1 .. 1)
// each card's blades lean (sh) and curl (cu) their own way in the picture
// A geometry holds the cards of the next, farther band in the same places (every prefix of the angles and radii is evenly
// spread), and turns into it over the last third of its band (to: { n, seg, w }, ends at `end` m): the cards the next
// one leaves out sink into the ground, the others grow to its width. aNext: sideways step (m), step in u, end (< 0: sinks)
function coverGeo(n, seg, w, to = null, end = 1e6) {
  const pos = [], nor = [], uv = [], lean = [], next = [], idx = [], gw = to ? to.w / w - 1 : 0; let u = 7; const rnd = () => (u = (u * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const a = ((i * 0.618034) % 1 + rnd() * 0.12) * Math.PI, r = 0.56 * Math.sqrt(halton2(i + 1)), g = i * 2.4 + rnd(), cx = Math.cos(g) * r, cz = Math.sin(g) * r;
    const tx = Math.cos(a), tz = Math.sin(a), hw = w * (0.42 + rnd() * 0.2), s = tx * cz - tz * cx < 0 ? -1 : 1, l = s * (0.12 + rnd() * 0.3), u0 = rnd(), h = 0.62 + rnd() * 0.56, sh = (rnd() - 0.5) * 0.2, cu = (rnd() - 0.5) * 0.12, b = pos.length / 3;
    for (let k = 0; k <= seg; k++) for (const e of [-1, 1]) {
      const y = k / seg, keep = !to || i < to.n; pos.push(cx + tx * hw * e, y * h, cz + tz * hw * e);
      next.push(keep ? tx * hw * e * gw : 0, keep ? tz * hw * e * gw : 0, keep ? e * hw * gw / 2.4 + (to?.seg === 1 ? cu * (y - y * y) : 0) : 0, keep ? end : -end); lean.push(-tz * l * y, tx * l * y, e); uv.push(u0 + e * hw / 2.4 + sh * y + cu * y * y, y); nor.push(-tz * s * 0.3, 1, tx * s * 0.3);
    }
    for (let k = 0; k < seg; k++) { const q = b + k * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, v, z] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aLean', lean, 3], ['aNext', next, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, z));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
// fadeEnd: the cover sinks into the terrain's own grass over the last third of its range
function coverMaterial(map, fadeEnd, ms, B) {
  const snowy = B.snow > 0, tone = COVER.tone.map(t => new THREE.Vector4(...t));
  map.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, alphaToCoverage: ms, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, VU, SWU, { uCvH: { value: COVER.h }, uCvU: { value: COVER.u }, uCvT: { value: tone } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 aInst; attribute vec3 aLean; attribute vec4 aNext; uniform float uCvH[8], uCvU[8]; uniform vec4 uCvT[8]; uniform float uTime; uniform vec2 uWind; varying vec3 vTone, vCv;` + SWARD_GLSL)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n float cR = swH(floor(instanceMatrix[3].xz * 8.)), toN = smoothstep(.65, 1., distance(instanceMatrix[3].xyz, cameraPosition) / abs(aNext.w)); vMapUv = vec2((uv.x + aNext.z * toN) * length(instanceMatrix[1].xyz) * uCvU[int(aInst.x)] * (cR > .5 ? 1. : -1.) + cR * 7.3, (floor(aInst.x) + 1. - uv.y) * .125);')
      .replace('#include <begin_vertex>', `
        int row = int(aInst.x); vec3 wp0 = instanceMatrix[3].xyz; float d0 = distance(wp0, cameraPosition);
        float H = uCvH[row] * (.6 + .8 * fract(aInst.x)) * smoothstep(${fadeEnd.toFixed(1)}, ${(fadeEnd * 0.66).toFixed(1)}, d0);
        H *= max(.3, 1. - ${B.dryness > 0.8 || snowy ? '.62' : '.18'} * dot(position.xz, position.xz));   // single tussocks are round, a sward only a little uneven
        if (aNext.w < 0.) H *= 1. - toN;
        // the instance scale sc is the patch's footprint, heights are metres. The foot follows the slope and reaches into the
        // ground, the blades grow up, so a bank faces the eye with its grass. From above, cards would show as lines: near
        // ones lose their foot (fragment shader), far ones sink into the terrain's own grass; the few cards of the far
        // patches do so on any ground that faces the eye (a hillside across the valley), and stay on what is seen edge-on.
        vec3 toE = (cameraPosition - wp0) / d0; float sc = length(instanceMatrix[1].xyz);
        ${B.dryness > 0.8 || snowy ? '' : 'H *= min(1., .3 + 1.4 * sc);   // a small patch is a young or grazed plant, not a full-grown one squeezed together\n        '}H *= 1. - max(smoothstep(.24, .48, toE.y) * smoothstep(8., 18., d0), smoothstep(.12, .3, dot(toE, instanceMatrix[1].xyz) / sc) * smoothstep(${(fadeEnd * 0.28).toFixed(1)}, ${(fadeEnd * 0.5).toFixed(1)}, d0));
        vec3 up = mix(vec3(0., 1., 0.), vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y) / sc, .75) / sc;
        vec3 transformed = vec3(position.x + aNext.x * toN, position.y > 0. ? 0. : -.07, position.z + aNext.y * toN) + up * (position.y * H); H /= sc; transformed.xz += aLean.xy * H;
        // gusts travel across the sward with the wind; tall thin stems move most
        float gu = sin(uTime * 1.6 - dot(wp0.xz, uWind) * .35) * .6 + sin(uTime * 3.7 + wp0.x * 1.3 + position.x * 4.) * .25 + .4;
        transformed.xz += uWind * gu * position.y * position.y * H * H * .32;
        vec4 tn = uCvT[row]; vTone = mix(plantTone(swardTone(wp0.xz, normalize(instanceMatrix[1].xyz).y)), tn.rgb, tn.a); vCv = vec3(position.y, aLean.z, dot(toE, instanceMatrix[1].xyz) / sc);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTone, vCv; uniform vec3 uSun; uniform float uWet, uSnow;` + SWARD_GLSL)
      // strip colours are ratios (mean 0.25); the foot of the sward gets little light; the tips fade before the next strip
      .replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv, -.5);
        float vY = vCv.x, rag = swH(floor(vMapUv * vec2(170., 8.))) * .34;   // each bunch of blades leaves the ground at its own height: no straight foot
        float gap = smoothstep(-.35, .9, sin(vMapUv.x * 13.7) * sin(vMapUv.x * 31.3 + 1.7) + .35 * sin(vMapUv.x * 71.));   // a card is a few bunches with low growth between, never one even comb
        diffuseColor = vec4(tx.rgb * 4. * vTone * mix(.56, 1.16, smoothstep(.05, .62, vY)) * (1. - uWet * .14), tx.a * smoothstep(1., .93, vY) * smoothstep(-.02, .04, vY - rag)
          - smoothstep(.45, 1., abs(vCv.y)) * (.25 + .9 * vY) - smoothstep(.2, .55, vCv.z) * (1. - smoothstep(0., .5, vY)) * .75 - gap * smoothstep(.12, .75, vY) * .85);   // blades thin out to the sides, tall ones first; no straight foot seen from above
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .825, .86), ${snowy ? '.22' : 'uSnow * .6'} * smoothstep(.2, .9, vY));`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .2) / .36, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal *= faceDirection;')   // both faces of a card take the light of the up side
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition), L = normalize((viewMatrix * vec4(uSun, 0.)).xyz); float b = pow(max(-dot(V, L), 0.), 4.);
          reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * b * .9 * vCv.x; reflectedLight.indirectDiffuse *= 1. + vec3(.42, .5, .2) * vCv.x;   // thin blades also pass on the sky light that falls on their other side: shade stays green, not black
          reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .3; }`);
  };
  m.customProgramCacheKey = () => 'cover9' + fadeEnd.toFixed(1) + snowy;
  return m;
}

// ---------- desert plants ----------
// One instance is a plant of src/gen/scrub.js, aInst.x its own number w: species, size, colour and the lengths of its cards
// all follow from it in the shader, so one geometry and one draw per band serve six species. Two stands of the same n
// cards: branches on every side from one foot, upright to leaning well out, each turned about its own stem (position:
// creosote, dead shrub), and slices through a low cushion, some across its middle, the others off it and leaning out (aLow:
// the rest). Radius and height 1; aLow.w: the card's random number.
function bushGeo(n, seg) {
  const pos = [], low = [], uv = [], idx = []; let u = 11; const rnd = () => (u = (u * 16807) % 2147483647) / 2147483647, mid = Math.ceil(n * 0.36);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = i * 2.4 + rnd() * 0.6, tilt = 0.06 + 0.6 * t + (rnd() - 0.5) * 0.16, tw = a + Math.PI / 2 + (rnd() - 0.5) * 2.4, b = pos.length / 3, fl = rnd() < 0.5, id = rnd();
    const c = i < mid, a2 = c ? i * Math.PI / mid + rnd() * 0.3 : i * 2.4 + rnd() * 0.5, d2 = c ? 0 : 0.3 + 0.32 * rnd(), s2 = Math.sqrt(1 - d2 * d2), tw2 = a2 + Math.PI / 2 + (c ? 0 : (rnd() - 0.5) * 0.7), lean = c ? 0 : 0.25 + 0.3 * rnd();
    let out = 0.03 + 0.08 * t, y = -0.05;   // the root reaches a little into the ground
    for (let k = 0; k <= seg; k++) {
      const v = k / seg; if (k) { const q = tilt * (0.8 + 0.4 * (k - 0.5) / seg); out += Math.sin(q) * 1.08 / seg; y += Math.cos(q) * 1.08 / seg; }
      const o2 = d2 + Math.sin(lean) * v * s2, y2 = -0.05 + Math.cos(lean) * v * s2 * 1.12;
      for (const e of [-1, 1]) {
        pos.push(Math.cos(a) * out + Math.cos(tw) * 0.52 * e, y, Math.sin(a) * out + Math.sin(tw) * 0.52 * e);
        low.push(Math.cos(a2) * o2 + Math.cos(tw2) * 1.1 * s2 * e, y2, Math.sin(a2) * o2 + Math.sin(tw2) * 1.1 * s2 * e, id); uv.push(0.5 + 0.495 * (fl ? -e : e), v); }
    }
    for (let k = 0; k < seg; k++) { const q = b + k * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
  }
  return cardsGeo(pos, low, uv, idx);
}
const cardsGeo = (pos, low, uv, idx) => { const g = new THREE.BufferGeometry(); for (const [k, v, z] of [['position', pos, 3], ['aLow', low, 4], ['uv', uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, z)); g.setIndex(idx); g.computeBoundingSphere(); return g; };
// a distant plant: one card with the whole of it, turned to the eye (aLow.w < 0)
const farBushGeo = () => cardsGeo([-1.08, 0, 0, 1.08, 0, 0, -1.08, 1.06, 0, 1.08, 1.06, 0], [0, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0, -1, 0, 0, 0, -1], [0, 0, 1, 0, 0, 1, 1, 1], [0, 1, 2, 2, 1, 3]);
// end: m, where the distant ones have shrunk away on their foot while the ground shader's rise on the same spot
const bushVert = end => `
  float bw = aInst.x - 2. * step(1.5, aInst.x); vec4 bk = scrubKind(bw); vec2 bs = scrubSize(bk, bw, aInst.x > 1.5 ? .62 : scrubQ(bw)); vec3 bP, bN; float bA;
  if (aLow.w < 0.) {   // leaning back a little for an eye above it
    vec3 e = cameraPosition - instanceMatrix[3].xyz; float d = length(e.xz); e /= max(length(e), .1); vec2 h = e.xz / max(length(e.xz), .01); float x = position.x / 1.08, up = clamp(e.y, 0., .7);
    vec3 q = (vec3(h.y * position.x, 0., -h.x * position.x) * bs.x + (vec3(0., 1., 0.) - vec3(h.x, 0., h.y) * up * .6) * position.y * bs.y) * (1. - smoothstep(${(end * 0.84).toFixed(1)}, ${end.toFixed(1)}, d)); q.y -= .02;
    mat3 im = mat3(instanceMatrix); float sc = length(im[0]); bP = q * im / sc;   // instance space
    bN = normalize(vec3(.8 * h.y * x + h.x * .15, .55 + .45 * position.y, -.8 * h.x * x + h.y * .15)) * im / sc;   // the light a whole crown takes, not a wall facing the eye: against the sun it is as bright as the near cards
    bA = .6; vMapUv = scrubFar(bk.x, bw, uv);
  } else {
    bool low = bk.x > 1.5; float r = fract(aLow.w * 17.3 + bw * 57.1);
    bP = low ? aLow.xyz * mix(.78, 1.1, r) : position * mix(.74, 1.36, r) * (bk.x > .5 ? 1. : step(fract(aLow.w * 29.1 + bw * 83.), .62));   // creosote stands open, some of its branches left out
    bP.xz *= 1. + vec2(.22, -.22) * (fract(bw * 23.9) - .5);   // no card as long as the next, no plant round
    bA = length(bP); bN = normalize(vec3(bP.x, bP.y * .8 + .3, bP.z)); bP *= bs.xyx;
    vec4 cell = low ? vec4(.5 + .25 * floor((bk.x - 2.) * .5), mod(bk.x, 2.) / 3., .25, 1. / 3.) : vec4(bk.x * .25, 0., .25, 2. / 3.); vMapUv = cell.xy + vec2(uv.x, 1. - max(uv.y * .97, .004)) * cell.zw;
  }`;
function bushMaterial(map, ms, end) {
  map.wrapT = THREE.ClampToEdgeWrapping;
  const pars = '#include <common>\nattribute vec2 aInst; attribute vec4 aLow;' + SCRUB_LOOK;
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, alphaToCoverage: ms, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, VU);
    s.vertexShader = s.vertexShader.replace('#include <common>', pars + ' uniform vec2 uWind; uniform vec3 uSun; uniform float uTime; flat varying vec2 vBK; varying float vBA;')
      .replace('#include <uv_vertex>', bushVert(end) + ' vBK = vec2(bk.x, bw); vBA = bA;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = bN;')
      .replace('#include <begin_vertex>', `vec3 transformed = bP;
        { vec2 c = instanceMatrix[3].xz; float gu = sin(uTime * 2.3 + c.x * 1.7 + c.y * 2.1 + position.x * 3.) * .5 + .5; transformed.xz += uWind * gu * uv.y * uv.y * .012 * (1. - step(abs(bk.x - 4.), .5)); }`)
      // the bush's own cards threw ruled shadows across each other, one half dark: what shades it is looked for outside its crown, on the sun's side
      .replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
          worldPosition.xyz = mix(instanceMatrix[3].xyz + vec3(0., worldPosition.y - instanceMatrix[3].y, 0.), worldPosition.xyz, .4) + uSun * bs.x * length(instanceMatrix[0].xyz) * 1.3;
        #endif
        #include <shadowmap_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec2 vBK; varying float vBA; uniform vec3 uSun; uniform float uWet;' + SCRUB_LOOK)
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = scrubTone(diffuseColor.rgb, vBK.x, vBK.y) * mix(.36, .8, smoothstep(.15, .9, vBA)) * (1. - uWet * .2);')   // little light reaches the middle of the bush
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - (vBK.x < .5 ? .43 : .38)) / max(fwidth(diffuseColor.a), .02) + .5, 0., 1.); if (diffuseColor.a < .03) discard;   // leaves with a one-pixel edge and sky between them, no haze
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(normal * faceDirection + normalize((viewMatrix * vec4(uSun + vec3(0., .6, 0.), 0.)).xyz) * .25);')   // both faces of a card take the light of the crown's outside, bent a little toward sun and sky: an open crown lets light through, its far side is in shade but never black
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition), L = normalize((viewMatrix * vec4(uSun, 0.)).xyz); reflectedLight.directDiffuse *= 1. + vec3(.75, .85, .3) * pow(max(-dot(V, L), 0.), 4.) * .35 * vBA; reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .3; }`);
  };
  m.customProgramCacheKey = () => 'bush9' + end.toFixed(1);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide });   // the shadow of the same plant
  depth.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', pars).replace('#include <uv_vertex>', bushVert(end)).replace('#include <begin_vertex>', 'vec3 transformed = bP;'); };
  depth.customProgramCacheKey = () => 'bushShade9' + end.toFixed(1);
  return { mat: m, depthMat: depth };
}

// ---------- brush: the soft growth of the forest edge ----------
// One instance is a bush (chunk.js veg): a cell of the brush atlas (tools/build_brush.py; the snow biome has its own) and
// a variation in aInst.x, its height in metres as the instance scale. Near, crossing cards with smaller ones leaning out
// round them; further out one card that turns about its stem to face the eye (two triangles, no thin edge-on cards).
// Width / height of the plant that fills each cell (printed by the tool):
const BRUSH = { summer: [0.63, 0.79, 0.85, 1.75, 1.44, 1.43, 1.45, 0.73], snow: [0.79, 0.94, 0.79, 0.86, 1.04, 0.74, 1.37, 0.56] };
// inner cards through the stem, outer ones round it; 0 / 0: the turning card. Units: bush widths (x, z), heights (y); aCard: turns, hash, angle of the card
function brushGeo(inner, outer) {
  const pos = [], nor = [], uv = [], card = [], idx = [];
  const add = (cx, cz, a, w, h, lean, face) => { const b = pos.length / 3, tx = Math.cos(a), tz = Math.sin(a), hs = (b * 0.377) % 1;
    for (const y of [0, 1]) for (const e of [-1, 1]) {   // the foot is a little under the ground: no gap on a slope
      const x = cx + tx * e * w / 2 - tz * lean * y, z = cz + tz * e * w / 2 + tx * lean * y; pos.push(x, y ? h : -0.1, z); uv.push(e / 2 + 0.5, y); card.push(face, hs, a);
      const n = [x * 1.5, 0.8 + 0.5 * y, z * 1.5], l = Math.hypot(...n); nor.push(n[0] / l, n[1] / l, n[2] / l); }   // lit as a round bush
    idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); };
  if (!inner) add(0, 0, 0, 1.12, 1, 0, 1);
  for (let i = 0; i < inner; i++) { const a = i * Math.PI / inner + 0.2; add(-Math.sin(a) * 0.07, Math.cos(a) * 0.07, a, 1, 1 - 0.07 * i, 0, 0); }
  for (let i = 0; i < outer; i++) { const g = i * 6.283 / outer + 0.5; add(Math.cos(g) * 0.34, Math.sin(g) * 0.34, g + Math.PI / 2, 0.8, 0.5 + 0.17 * (i * 0.618 % 1), -0.2, 0); }
  const g = new THREE.BufferGeometry(); for (const [k, v, z] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['aCard', card, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, z));
  g.setIndex(idx); g.computeBoundingSphere(); return g;
}
function brushMaterial(map, fadeEnd, ms, snowy) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, alphaToCoverage: ms, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, VU, SWU, { uBrW: { value: snowy ? BRUSH.snow : BRUSH.summer } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 aInst; attribute vec3 aCard; uniform float uBrW[8]; uniform float uTime; uniform vec2 uWind; varying vec3 vTone; varying vec2 vH;` + SWARD_GLSL)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        int cell = int(aInst.x); float vr = fract(aInst.x), mir = step(.5, fract(vr * 7.3 + aCard.y));
        vMapUv = (vec2(float(cell % 4), float(cell / 4)) + vec2(mix(uv.x, 1. - uv.x, mir), 1. - uv.y)) * vec2(.25, .5);`)
      // the turning card: its right and front in the instance's own frame
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 bw = instanceMatrix[3].xyz; float bs = length(instanceMatrix[1].xyz), bd = distance(bw, cameraPosition); vec2 be = normalize(cameraPosition.xz - bw.xz); mat3 bi = transpose(mat3(instanceMatrix)) / bs;
        vec3 bR = bi * vec3(be.y, 0., -be.x), bF = bi * vec3(be.x, 0., be.y);
        if (aCard.x > .5) objectNormal = normalize(bR * position.x * 1.5 + vec3(0., .8 + .5 * uv.y, 0.) + bF * .3);`)
      .replace('#include <begin_vertex>', `
        // the last quarter of the range: each bush sinks away at a distance of its own, into ground that has taken its tone
        float up = 1. - smoothstep(.72, .98, bd / ${fadeEnd.toFixed(1)} + .16 * (vr - .5)), W = uBrW[cell] * (.88 + .3 * vr);
        // a card seen edge on narrows to nothing instead of standing there as a blade; it is a few pixels wide by then
        vec2 cn = vec2(-sin(aCard.z), cos(aCard.z)), ct = vec2(cn.y, -cn.x); float face = aCard.x > .5 ? 1. : smoothstep(.04, .26, abs(dot(cn, vec2(dot(be, instanceMatrix[0].xz), dot(be, instanceMatrix[2].xz)) / bs)));
        vec2 cp = position.xz - ct * dot(position.xz, ct) * (1. - face);
        vec3 transformed = aCard.x > .5 ? bR * position.x * W : vec3(cp.x * W, 0., cp.y * W); transformed.y += ${snowy ? 'max(position.y, -.03)' : 'position.y'} * up - .1 * (1. - up);   // (snow: the plant stands in a small drift, that stays above the ground)
        float gu = sin(uTime * 1.5 - dot(bw.xz, uWind) * .3) * .6 + sin(uTime * 3.3 + bw.x * 1.7 + position.x * 5.) * .3 + .4;
        transformed.xz += (bi * vec3(uWind.x, 0., uWind.y)).xz * gu * uv.y * uv.y * ${snowy ? '.012' : '.05'};
        vH = vec2(uv.y, ${snowy ? '.4' : 'cell == 2 || cell == 6 ? .35 : 1.'});   // needles let less through
        vTone = ${snowy ? 'vec3(1.)' : 'mix(vec3(1.), swardTone(bw.xz, 1.) / vec3(.106, .138, .032), .3)'};`)   // drier and lusher places tint the leaves a little
      // a card is flat, a bush is not: a trunk's shadow would cross it as a ruled line. The shade is taken near the stem of
      // the card instead (true height, a sixth of the width), so it comes as a soft change over the whole bush
      .replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
          vec2 cs = aCard.x > .5 ? vec2(0.) : cn * dot(position.xz, cn) * W;
          worldPosition.xz = mix(bw.xz + (mat3(instanceMatrix) * vec3(cs.x, 0., cs.y)).xz, worldPosition.xz, .16);
        #endif
        #include <shadowmap_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vTone; varying vec2 vH; uniform vec3 uSun;   // vH: height in the bush, light its leaves let through
        uniform float uWet, uSnow;`)
      .replace('#include <map_fragment>', `vec4 tx = texture2D(map, vMapUv, -.5);${snowy ? '' : ' tx.rgb *= clamp(pow(tx.g / .075, .3), .6, 1.35);   // near by the leaves stand out from the dark between them; from afar the mean stays'}
        diffuseColor = vec4(tx.rgb * vTone * mix(.78, 1.1, smoothstep(0., .7, vH.x)) * (1. - uWet * ${snowy ? '0.' : '.16'}), tx.a);   // the shade inside and at the foot is in the picture (tools/plantkit.py shade)
        ${snowy ? '' : 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .825, .86), uSnow * .7 * smoothstep(.03, .1, tx.g) * smoothstep(.2, .8, vH.x));'}`)
      // the picture's alpha is its true cover, and a cut at one half keeps that cover at every mip level (the tool prints it):
      // leaves stay solid with a one-pixel edge at any distance, no half-transparent smear
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .5) / max(fwidth(diffuseColor.a), .02) + .5, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      // both faces take the light of the bush's outside, bent toward the sun: thin leaves pass light on, no side goes black
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n vec3 sunV = normalize((viewMatrix * vec4(uSun, 0.)).xyz); normal = normalize(normal * faceDirection + sunV * .55 * vH.y);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float b = pow(max(-dot(normalize(vViewPosition), sunV), 0.), 4.);
          reflectedLight.directDiffuse *= 1. + vec3(.75, .95, .35) * b * .7 * vH.x * vH.y; reflectedLight.directSpecular *= .2; reflectedLight.indirectSpecular *= .2;
          reflectedLight.indirectDiffuse *= mix(.75, 1.05, vH.x); }`);   // the sky does not reach into the thicket
  };
  m.customProgramCacheKey = () => 'brush7' + fadeEnd.toFixed(1) + snowy;
  return m;
}

// distance bands per kind group (metres, PC; multiplied by q.lodScale)
const BANDS = {
  tree: [40, 95, Infinity], sap: [30, 70], deadTree: [45, 120], cover: [17, 44, 92], brush: [24, 130], grass: [20], fern: [22, 50], shrub: [32, 90], bush: [32, 90, SCRUB.far[1]],
  rock: [35, 120], log: [35, 110], small: [18, 40], litter: [55],
};
// kind -> asset
const TREE_K = { pine0: 'pine0', pine1: 'pine1', pine2: 'pine2', snag: 'snag', sapFir: 'sapFir', sapPine: 'sapPine' };
const PROP_K = { deadTree: ['deadTree', 'deadTree'], mossRock: ['mossRockA', 'rock'], mossRock2: ['mossRockB', 'rock'], mossRock3: ['mossRockC', 'rock'], boulder: ['boulder', 'rock'],
  stump: ['stump', 'log'], log: ['logLarge', 'log'], logPine: ['logPine', 'log'], logTrunk: ['logTrunk', 'log'], roots: ['roots', 'log'],
  fern: ['fernA', 'fern'], fern2: ['fernB', 'fern'], shrub: ['shrubA', 'shrub'], shrub2: ['shrubB', 'shrub'], weed: ['weed', 'fern'],
  grass: ['tuftA', 'grass'], grass2: ['tuftB', 'grass'], grass3: ['tuftC', 'grass'], twigs: ['twigs', 'small'], quiver: ['quiver', 'small'] };
const OLD_K = { rock: ['rock_07', 'rock'], roadStone: ['rock_09', 'small'], branches: ['dry_branches_medium_01', 'small'] };
const WINDY = { fern: [0.18, 0.02], shrub: [0.012, 0.015], grass: [0.55, 0.0], small: [0, 0], rock: [0, 0], log: [0, 0], deadTree: [0.0008, 0.0] };

export async function buildVegLib(renderer, q, world) {
  const tq = q.texQ || 'hi', s = q.lodScale || 1, ms = q.msaa > 0, lite = tq === 'lo';
  const B = BIOMES[world?.biome || 'forest'], desert = world?.biome === 'desert'; setSward(world?.biome);
  const [TJ, TB] = await bin('trees'), [PJ, PB] = await bin('props');
  const lib = {}, mats = new Map(); VU.uSnowCov.value = B.snow ? 0.9 : 0;
  const band = (key, list) => BANDS[key].map((d, i) => ({ d: d * s * (key === 'grass' || key === 'cover' || key === 'fern' || key === 'small' || key === 'litter' || (lite && key === 'shrub') ? (q.groundScale ?? 1) : key === 'tree' ? (q.treeScale ?? 1) : 1), parts: list[i] || [] }));
  // ---- trees (tools/build_sprays.mjs) ----
  // one card atlas for every conifer of the scans; the pines and the spruce saplings differ in the look only
  const cards = { map: vtex('cards_c', { srgb: true, flip: true, q: tq }), normalMap: vtex('cards_n', { flip: true, q: tq }) }, cardMat = {}, snowy = B.snow > 0 || world?.weather === 'snow';
  for (const sp of ['pine', 'fir']) {
    const m = new THREE.MeshStandardMaterial({ ...cards, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, alphaToCoverage: ms });
    cardMat[sp] = treeSnowify(windMat(m, 0.0011, 0.012, 'cards7' + sp, foliageExtra({ crown: sp === 'fir' ? 'sapFir' : sp })));
  }
  const woodMat = (tex, sp) => { const k = 'w' + tex.diff + sp; if (mats.has(k)) return mats.get(k);
    const m = new THREE.MeshStandardMaterial({ map: vtex(tex.diff, { srgb: true, q: tq }), normalMap: vtex(tex.nor, { q: tq }), roughnessMap: vtex(tex.arm, { q: tq }), roughness: 1, metalness: 0 });
    m.normalScale.set(1, -1);   // OpenGL normal maps, images stored top row first
    windMat(m, 0.0011, 0.004, 'wood5' + sp, s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTrH;' + SHAPE_GLSL).replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrH = position.y;' + SHAPE_VERT);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrH;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + barkGLSL(sp));
    }); treeSnowify(m, { bark: '1.' }); mats.set(k, m); return m; };
  // the shadow is cast by the tree as it stands: same lean and width
  const depth = (o, key) => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, ...o }); m.customProgramCacheKey = () => key;
    m.onBeforeCompile = st => { st.vertexShader = st.vertexShader.replace('#include <common>', '#include <common>\n' + SHAPE_GLSL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SHAPE_VERT); }; return m; };
  const woodDepth = depth({}, 'treeShadeW'), cardDepth = depth({ map: cards.map, alphaTest: 0.3, side: THREE.DoubleSide }, 'treeShadeC');
  const cardGeo = c => { const g = geom(TB, c, { crown: [c.crown, 3], shade: [c.shade, 1] }), P = g.attributes.position; g.setAttribute('load', new THREE.BufferAttribute(snowy ? skyLoad(P.array, g.index.array) : new Float32Array(P.count).fill(1), 1)); return g; };
  for (const [kind, id] of Object.entries(TREE_K)) {
    const t = TJ.trees[id]; if (!t) continue; const sp = id === 'snag' ? 'snag' : t.sp;
    // near: every twig a card (PC: both twig sets), mid: a card per group of twigs. Quest draws the mid wood near too
    const tier = (wood, c) => [{ geo: geom(TB, wood), mat: woodMat(wood.tex, sp), depthMat: woodDepth, shadow: true }, ...(c ? [{ geo: cardGeo(c), mat: cardMat[t.sp], depthMat: cardDepth, shadow: true }] : [])];
    const [l0, l1] = t.lods, parts = [tier((lite ? l1 : l0).wood, (!lite && l0.cardsHi) || l0.cards), tier(l1.wood, l1.cards)];
    if (!t.small) parts.push([{ geo: null, shadow: (q.shadowFar || 0) > BANDS.tree[1] * s * (q.treeScale ?? 1), imp: true }]);   // impostors cast only if the shadow range reaches them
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
    if (lite && kind === 'twigs') bands[0].d = bands.pop().d * 0.8;   // Quest: one draw is enough for a few twigs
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
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aInst; varying vec3 vLq;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vLq = vec3(uv * 2. - 1., smoothstep(${(BANDS.litter[0] * s * (q.groundScale ?? 1) * 0.45).toFixed(1)}, ${(BANDS.litter[0] * s * (q.groundScale ?? 1) * 0.95).toFixed(1)}, distance(instanceMatrix[3].xyz, cameraPosition)));
          { float c = floor(aInst.x + .5); vec2 o = vec2(mod(c, 2.), floor(c * .5)) * .5;
            vMapUv = .004 + vMapUv * .492 + o; vNormalMapUv = .004 + vNormalMapUv * .492 + o; }`);
      // needle sprigs from the scan are orange-red; real duff reads grey-brown: pull toward it. The patch thins out to its
      // rim and, needle by needle, with distance: in the small mips the scan's alpha fills the card, which left dark
      // red polygons lying on the hills
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLq;').replace('#include <map_fragment>', `#include <map_fragment>
          { float L = dot(diffuseColor.rgb, vec3(.3, .59, .11)), r = length(vLq.xy); diffuseColor.rgb = mix(vec3(L) * vec3(1.18, .98, .72), diffuseColor.rgb, .35);
            float wob = sin(vLq.x * 7. + vMapUv.y * 31.) * sin(vLq.y * 6. + vMapUv.x * 23.) * .12; diffuseColor.a *= 1. - smoothstep(.3 - .3 * vLq.z, 1. - .65 * vLq.z, r + wob); }`)
        .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
            diffuseColor.a = clamp((diffuseColor.a - .3) / .4, 0., 1.); if (diffuseColor.a < .03) discard;
          #else
            if (diffuseColor.a < alphaTest) discard;
          #endif`);
    };
    m.customProgramCacheKey = () => 'litter2';
    snowify(m, 'card');
    lib.litter = { bands: band('litter', [[{ geo: g, mat: m, shadow: false }]]), obst: null, size: new THREE.Vector3(1, 0.05, 1) };
  }
  lib.cover = { bands: band('cover', coverBands()).map((b, i) => ({ ...b, thin: i === 2 ? 450 : 0 }))   /* per mille left out (vegpool.js gather) */, obst: null, size: new THREE.Vector3(1.6, 0.7, 1.6) };
  function coverBands() {
    const mat = coverMaterial(vtex('sward_c', { srgb: true, q: tq }), BANDS.cover[2] * s * (q.groundScale ?? 1), ms, B);
    // cards per patch, segments up a card: bent blades near, flat cards further out, two wide ones at the end
    const C = [{ n: lite ? 9 : 14, seg: 2, w: 1 }, { n: lite ? 5 : 7, seg: 1, w: 1.25 }, { n: 2, seg: 1, w: 1.9 }], end = band('cover', []);
    return C.map((c, i) => coverGeo(c.n, c.seg, c.w, C[i + 1], C[i + 1] ? end[i].d : undefined)).map(geo => [{ geo, mat, shadow: false }]);
  }
  if (!desert) {
    const mat = brushMaterial(vtex(B.snow ? 'brush_snow_c' : 'brush_c', { srgb: true, q: tq }), BANDS.brush[1] * s, ms, B.snow > 0);
    lib.brush = { bands: band('brush', [[{ geo: brushGeo(3, lite ? 4 : 6), mat, shadow: false }], [{ geo: brushGeo(0, 0), mat, shadow: false }]]), obst: null, size: new THREE.Vector3(1.3, 1.1, 1.3) };
  }
  // ---- desert: saguaros where the generator puts its standing trees (same place, trunk radius and collider as the
  // dead conifer it would be elsewhere) ----
  if (desert && lib.snag) {
    const [CJ, CB] = await bin('cactus');
    const m = snowify(new THREE.MeshStandardMaterial({ map: vtex('cactus_c', { srgb: true, q: tq }), vertexColors: true, color: new THREE.Color(1.45, 1.42, 1.38), roughness: 0.78, metalness: 0 }), 'wood'), wood = m.onBeforeCompile;
    // A far stem gets a few cm wider so it does not break up into dashes (more would close the gaps between the arms), and
    // well before the ground under it stops being drawn each cactus shrinks away on its foot at a distance of its own, over
    // 30 m: it is never cut off by the end of the view, never a stump without arms and never stands on nothing
    m.onBeforeCompile = st => { wood(st); Object.assign(st.uniforms, VIEWU);
      st.vertexShader = st.vertexShader.replace('#include <common>', '#include <common>\n' + VIEW_GLSL).replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec2 cd = instanceMatrix[3].xz - cameraPosition.xz; float cD = length(cd), cE = min(viewR(cd), ${q.view.toFixed(1)}) * mix(.5, .86, fract(sin(dot(floor(instanceMatrix[3].xz * 4.), vec2(12.9898, 78.233))) * 43758.5453));
          transformed += normalize(vec3(normal.x, 0., normal.z) + 1e-4) * clamp(cD * .0002 - .05, 0., .06);
          transformed *= 1. - smoothstep(cE - 30., cE, cD); }`); };
    m.customProgramCacheKey = () => 'cactus4';
    CJ.trees.forEach((t, i) => {   // sparse and light: real geometry out to the end of the view, no impostors
      const parts = t.lods.map(l => [{ geo: geom(CB, l, { color: [l.col, 3] }), mat: m, shadow: true }]);
      lib[`cactus${i}`] = { bands: [60 * s, 170 * s, q.view].map((d, b) => ({ d, parts: parts[b] })), obst: lib.snag.obst, size: new THREE.Vector3(t.radius * 2, t.height, t.radius * 2), height: t.height };
    });
  }
  if (desert) {   // the generator's own bushes (they bend under the car, src/world/solids.js) and the soft ones of the shared grid, in one pool (src/world/chunks.js joinKinds)
    const map = U.uBushT.value = vtex('desert_shrubs_c', { srgb: true, q: tq }), mats = bushMaterial(map, ms, SCRUB.far[lite ? 0 : 1]), g = lite ? s * (q.groundScale ?? 1) : s;
    lib.scrub = { obst: null, size: new THREE.Vector3(2.2, 1.6, 2.2), bands: [bushGeo(lite ? 11 : 16, 2), bushGeo(lite ? 7 : 9, 1), farBushGeo()].map((geo, i) => ({ d: i < 2 ? BANDS.bush[i] * g : SCRUB.far[lite ? 0 : 1], parts: [{ geo, ...mats, shadow: i === 0 }] })) };
  }
  Object.assign(lib, await loadLolipopLibrary(q, { band, ownImpostors: false, merge: true, winter: B.snow > 0, snowy }));   // LOLIPOP spruce / birch (CC-BY, docs/ASSETS.md)
  await attachImpostors(renderer, lib, q, B.dryness > 0.8 ? ['snag'] : null, B.snow > 0);   // one texture array + one far-band draw for every tree kind
  for (const k of KIND) if (!lib[k]) lib[k] = { bands: [], obst: null, size: new THREE.Vector3(1, 1, 1) };
  return lib;
}
