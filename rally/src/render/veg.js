// Vegetation library (step 3 rebuild): every KIND maps to real assets per distance band.
//  Trees (Poly Haven fir_tree_01 / pine_tree_01 / saplings, CC0): real trunk + branch geometry
//    (meshoptimizer LODs) carrying cards that sit exactly where the real needle sprays are, textured
//    from renders of the real needle geometry (tools/build_trees.mjs + tools/bake/vegbake.html);
//    crown occlusion + crown normal per card vertex; wind; species colour and leaf light: treelook.js.
//    Far: impostors baked from the same models (tools/bake_impostors.mjs: albedo, coverage, normal, depth),
//    lit by the scene sun with the same leaf light, casting shadows.
//  Ground cover / dead wood / rocks: scanned assets (tools/build_veg.mjs), grass and ferns take
//    the colour of the ground they stand on (terrain texture at the instance position).
// lib[kind] = { bands: [{ d, parts: [{ geo, mat, shadow }] }], obst: { r, h } | null, size: Vector3 }
// Band d = maximum camera distance for that band (metres, before q.lodScale).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';
import { model, set } from './assets.js';
import { LOOK } from './look.js';
import { KIND } from '../gen/chunk.js';
import { loadLolipopLibrary } from './lolipop.js';
import { BIOMES } from '../gen/world.js';
import { VIEWU, VIEW_GLSL } from '../world/viewcone.js';
import { LEAF, leafLook, leafLight, barkGLSL, frostGLSL, treeSnow, SNOW_N } from './treelook.js';
import { trunkProfile, barkTrunk, tubeTrunk } from './treetrunk.js';

const BASE = new URL('../../assets/veg/', import.meta.url).href;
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
function vtex(name, { srgb = false, flip = false, q }) {
  const key = name + srgb + flip; if (TEX.has(key)) return TEX.get(key);
  const t = tl.load(`${BASE}tex/${q}/${name}.webp`); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flip;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; TEX.set(key, t); return t;
}
async function bin(name) { const [j, b] = await Promise.all([fetch(BASE + name + '.json').then(r => r.json()), fetch(BASE + name + '.bin').then(r => r.arrayBuffer())]); return [j, b]; }
const arrays = (b, p) => ({ pos: new Float32Array(b, ...p.pos), nor: new Float32Array(b, ...p.nor), uv: new Float32Array(b, ...p.uv), idx: new Uint32Array(b, ...p.idx) });
const toGeo = a => { const g = new THREE.BufferGeometry(); for (const [k, n, s] of [['position', 'pos', 3], ['normal', 'nor', 3], ['uv', 'uv', 2]]) g.setAttribute(k, new THREE.BufferAttribute(a[n], s)); g.setIndex(new THREE.BufferAttribute(a.idx, 1)); g.computeBoundingSphere(); return g; };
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
function foliageExtra({ crown = null, ground = false, groundTex = null, bias = -0.6, trans = 0.55, fadeEnd = 0 } = {}) {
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
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n vec3 nGeo = normal; normal = normalize(mix(normal, vCrownV, .5));');
      mapCode += ' diffuseColor.rgb *= vShade * vShade * 1.05; diffuseColor.a *= smoothstep(.18, .5, vFace);';
    }
    if (ground) {
      // colour from the ground under the plant: terrain textures sampled at the instance position
      Object.assign(s.uniforms, { tG0: { value: groundTex[0] }, tG1: { value: groundTex[1] }, uGS: { value: groundTex[2] } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D tG0, tG1; uniform vec2 uGS; attribute vec2 aInst; varying vec3 vGround; varying float vH; varying float vDead;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 wp0 = vec3(0.);
          #ifdef USE_INSTANCING
          wp0 = instanceMatrix[3].xyz;
          #endif
          vec3 g0 = textureLod(tG0, wp0.xz * uGS.x, 7.).rgb, g1 = textureLod(tG1, wp0.xz * uGS.y, 7.).rgb;
          vGround = mix(g1, g0, aInst.x); vH = transformed.y;
          vDead = smoothstep(.15, .85, .5 + .5 * sin(wp0.x * .19 + 1.3) * sin(wp0.z * .23 + .7) + (fract(sin(dot(wp0.xz, vec2(12.9898, 78.233))) * 43758.5) - .5) * .5);
          ${fadeEnd ? `transformed *= smoothstep(${fadeEnd.toFixed(1)}, ${(fadeEnd * 0.72).toFixed(1)}, length((modelMatrix * vec4(wp0, 1.)).xyz - cameraPosition));` : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGround; varying float vH; varying float vDead;');
      mapCode += ` float bh = smoothstep(.0, .3, vH); diffuseColor.rgb = mix(vGround * .75, diffuseColor.rgb, .35 + .65 * bh) * mix(.55, 1., bh);
      { float L = dot(diffuseColor.rgb, vec3(.3, .59, .11));   // olive, not lawn green; dead straw / bracken brown in clusters
        vec3 olive = mix(vec3(L), diffuseColor.rgb, .55) * vec3(1.04, .98, .78);
        diffuseColor.rgb = mix(olive, vec3(L) * vec3(1.35, 1.05, .62) + vec3(.02, .012, 0.), vDead * .7); }`;
    }
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', mapCode)
      // alpha to coverage without three's fwidth sharpening: mip-averaged needle / blade coverage stays
      // partial (sky shows through sprays at distance instead of solid blobs)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .22) / .42, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`);
    if (crown) { leafLook(s, crown); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        float back = pow(max(dot(V, L), 0.), 6.) * ${trans.toFixed(2)} + .03;
        reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * vec3(.7, .95, .4) * back * 1.2; }`)
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;');
  };
}

// ---------- impostors: one texture array, one draw for every tree kind ----------
// Every tree kind's impostor atlas (tools/bake_impostors.mjs; Poly Haven trees and LOLIPOP spruce / birch alike) is one
// layer of a texture array, so the far band of the whole forest is a single instanced draw (world/vegpool.js): per
// instance aInst = (layer + thinning fraction, visibility). Atlas: 8 x 4 cells of 1 : 2, tight around the tree: rows 0-1
// 16 azimuths seen level, row 2 / 3 eight from 30 / 60 deg above.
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
  float w = row < .5 ? .39269908 : .78539816, d = az - k * w, ef = row * .5235988; k = mod(k, row < .5 ? 16. : 8.);
  c = vec4(mod(k, 8.), row < .5 ? floor(k / 8.) : row + 1., tan(d) * .5, .5 / cos(d));
  ys = .5 * cos(ef) / (cos(ev) * (A.y * cos(ef) + A.x * sin(ef)) * uImpMY);
}
`;
const IMP_FRAG = /* glsl */`
uniform highp sampler2DArray tImpC, tImpN; flat varying vec4 vC0, vC1, vIm; flat varying vec4 vIs; varying vec3 vQ; varying vec2 vD;
vec3 cellUV(vec4 c, vec2 f) { f = clamp(f, .006, .994); return vec3((c.x + f.x) / 8., (c.y + 1. - f.y) / 4., vIm.x); }   // atlases are stored top row first
`;
function impostorArrayMaterial(cArr, nArr, dTex, A, my, q, depth = false) {
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5 })
    : new THREE.MeshStandardMaterial({ alphaTest: 0.45, roughness: 0.9, metalness: 0, alphaToCoverage: q.msaa > 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uImpA: { value: A }, uImpMY: { value: my }, tImpC: { value: cArr }, tImpN: { value: nArr }, tImpD: { value: dTex }, uImpRef: IMPREF, uLodT: LODT, uFarFade: FARFADE }, VU, VIEWU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + IMP_VERT(A.length) + (depth ? '' : 'uniform vec3 uImpRef, uSun; uniform float uLodT; uniform vec4 uFarFade; flat varying vec3 vBX, vBY, vBZ; flat varying vec2 vImF;' + VIEW_GLSL))
      .replace('#include <begin_vertex>', `
        int imL_ = int(aInst.x + .5); vec4 imA_ = uImpA[imL_];
        mat4 imM_ = modelMatrix; bool imOff_ = false; float imS_ = 1.;
        #ifdef USE_INSTANCING
        imM_ = modelMatrix * instanceMatrix;
        imOff_ = imM_[3].w < .5 ${depth ? '' : '|| (aInst.y < .25 && aInst.y > -999.) || (aInst.y < .75 && aInst.y > -999. && uImpRef.x < 1e8) || (uImpRef.x > 1e8 && uImpRef.y > 0. && distance(imM_[3].xyz, cameraPosition) > uImpRef.y)'};   // dead slot / occluded / drawn by a near band / past the mirror's tree range
        if (imM_[3].w < .5) imM_ = modelMatrix;
        #endif
        vec3 imV_ = normalize((inverse(imM_) * vec4(cameraPosition, 1.)).xyz - vec3(0., imA_.y, 0.));
        float imAz_ = atan(imV_.x, imV_.z), imEv_ = clamp(asin(clamp(imV_.y, -1., 1.)), 0., 1.2), imCa_ = cos(imAz_), imSa_ = sin(imAz_), imCe_ = cos(imEv_), imSe_ = sin(imEv_);
        vec3 imBx_ = vec3(imCa_, 0., -imSa_), imBy_ = vec3(-imSa_ * imSe_, imCe_, -imCa_ * imSe_);
        float imRy_ = (imA_.y * imCe_ + imA_.x * imSe_) * uImpMY, imY_ = position.y * imRy_;
        vec3 transformed = vec3(0., imA_.y, 0.) + position.x * imA_.x * imBx_ + imY_ * imBy_;
        // the nearest frame, and across the nearer cell border a neighbour that blends in only close to the switch
        float imE_ = imEv_ / .5235988, imR_ = min(floor(imE_ + .5), 2.), imFe_ = imE_ - imR_, imG_ = imAz_ / (imR_ < .5 ? .39269908 : .78539816), imK_ = floor(imG_ + .5), imFa_ = imG_ - imK_;
        float imWa_ = .5 * smoothstep(.4, .5, abs(imFa_)), imWe_ = imR_ > 1.5 && imFe_ > 0. ? 0. : .5 * smoothstep(.38, .5, abs(imFe_)), imY0_, imY1_;
        impFrame(imR_, imK_, imAz_, imEv_, imA_, vC0, imY0_);
        if (imWe_ > imWa_) { float r1 = imR_ + sign(imFe_); impFrame(r1, floor(imAz_ / (r1 < .5 ? .39269908 : .78539816) + .5), imAz_, imEv_, imA_, vC1, imY1_); }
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
        { vec2 fdV_ = imM_[3].xz - cameraPosition.xz; float fdD_ = length(fdV_), fdR_ = aInst.x - float(imL_); vec2 fdB_ = viewBand(viewR(fdV_));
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
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + IMP_FRAG + 'uniform sampler2D tImpD; flat varying vec3 vBX, vBY, vBZ; flat varying vec2 vImF;\n' + SNOW_N)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (vImF.x != 0. && (${DITHER} < vImF.y) == (vImF.x < 0.)) discard;   // crossfade with the model (complementary pattern, vegpool.js lodFade)`)
      .replace('#include <map_fragment>', `
        vec2 imF_ = vec2(vQ.x * vC0.w + .5, vQ.y); vec4 imN_ = texture(tImpN, cellUV(vC0, imF_));
        imF_.x += (imN_.a * 2. - 1.) * vC0.z; vec4 imC_ = texture(tImpC, cellUV(vC0, imF_));   // the crown turned by its depth
        if (vIm.y > .01) { vec2 f1 = vec2(vQ.x * vC1.w + .5, vQ.z); vec4 n1 = texture(tImpN, cellUV(vC1, f1)); f1.x += (n1.a * 2. - 1.) * vC1.z; vec4 c1 = texture(tImpC, cellUV(vC1, f1));
          float a = mix(imC_.a, c1.a, vIm.y); imC_ = vec4(mix(imC_.rgb * imC_.a, c1.rgb * c1.a, vIm.y) / max(a, .004), a); imN_ = mix(imN_, n1, vIm.y); }
        if (vIm.z > 1.5 && vIm.z < 2.5) imC_.a *= uSnowCov > .5 ? .7 : ${q.texQ === 'lo' ? '.84' : '1.'};   // birches: as open as their near model (Quest: a lighter one), frosted twigs in winter
        vec3 imT_ = texture(tImpD, vD).rgb; float imBk_ = max(smoothstep(.95, 1.08, imC_.r / (imC_.g + 1e-4)), abs(vIm.z - 1.) > .5 && vC0.y < 1.5 && vQ.y < .14 && abs(vQ.x) < .16 ? 1. : 0.), imCut_ = mix(vIm.z < .5 ? imT_.r : vIm.z < 1.5 ? imT_.g : vIm.z < 2.5 ? imT_.b : .5, .5, imBk_);
        float imMag_ = 1. - smoothstep(1.5, 7., fwidth(vD.x) * 256.), imSd_ = imC_.a - (.08 + .84 * imCut_);   // 1: the needles of the detail texture are resolved
        diffuseColor = vec4(imC_.rgb * (vIm.z < 1.5 ? .4 + 1.2 * imCut_ : .6 + .8 * imCut_), mix(clamp((imC_.a - .16) / .5, 0., 1.), clamp(imSd_ / max(fwidth(imSd_), .05) + .5, 0., 1.), imMag_));
        tlBark = imBk_ > .5 ? 1. : 0.; float imOp_ = smoothstep(.02, .07, dot(imC_.rgb, vec3(.3, .59, .11)));   // open to the sky: the crown shade baked into the colour
        if (vIm.z > 1.5 && vIm.z < 2.5) { float lf_ = 1. - imBk_; ${frostGLSL} }`)
      .replace('#include <color_fragment>', `#ifdef USE_INSTANCING_COLOR
        diffuseColor.rgb *= mix(vColor, vec3(dot(vColor, vec3(.333))), imBk_);
        #endif`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          if (diffuseColor.a < .04) discard;
        #else
          if (diffuseColor.a < .5) discard;
        #endif`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { vec3 on = imN_.xyz * 2. - 1.; normal = normalize(vBX * on.x + vBY * on.y + vBZ * on.z); }`)
      .replace('#include <normal_fragment_maps>', `
        float imZ_ = imN_.a * 2. - 1.; vec2 imP_ = vec2(vIs.z * vQ.x + vIs.w * imZ_, vIs.z * imZ_ - vIs.w * vQ.x) * 3.;   // place in the crown, about its xz (m)
        tlSelf = mix(.22, .82, smoothstep(-.7, .6, vQ.x * vIs.x + imZ_ * vIs.y));   // the crown's own shadow: no map holds it here`);
    leafLight(s, 'vIm.w');
  };
  // the shadow pass draws the depth material with shadowSide[material.side] (FrontSide -> BackSide),
  // which culled every camera-facing impostor quad: far trees cast no shadow at all
  if (!depth) m.shadowSide = THREE.DoubleSide;
  m.customProgramCacheKey = () => 'impB' + A.length + (depth ? 'd' : '');
  return m;
}
// Build the texture arrays for every kind whose last band is an impostor and swap in the shared material / quad / layer.
// The atlases are copied on the GPU (texSubImage3D straight from the decoded images: no canvas, so colour under zero
// alpha survives for the mips). only: the kinds this biome grows (the desert: dead trees; the others share one layer).
async function attachImpostors(renderer, lib, q, only = null) {
  const J = await fetch(BASE + 'tex/imp/imp.json').then(r => r.json());
  const list = Object.entries(lib).map(([k, L]) => { const b = L.bands?.[L.bands.length - 1]; return [k, b && b.d === Infinity && J.trees[k] && b.parts.find(x => x.imp)]; }).filter(x => x[1]);
  const names = list.map(x => x[0]).filter(k => !only || only.includes(k)), n = names.length; if (!n) return;
  const tl2 = new THREE.TextureLoader(), load = p => Promise.all(names.map(k => tl2.loadAsync(`${BASE}tex/imp/${k}_${p}.webp`)));
  const pos = new THREE.Vector3(), arr = (imgs, srgb) => {
    const size = imgs[0].image.width, t = new THREE.DataArrayTexture(null, size, size, n); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
    t.flipY = false; t.premultiplyAlpha = false; t.source.dataReady = false; t.needsUpdate = true;
    imgs.forEach((im, j) => { pos.set(0, 0, j); renderer.copyTextureToTexture(im, t, null, pos); }); return t; };
  const cA = arr(await load('c'), true), nA = arr(await load('n'), false), dT = await tl2.loadAsync(`${BASE}tex/imp/detail.webp`); dT.wrapS = dT.wrapT = THREE.RepeatWrapping;
  const A = names.map(k => { const t = J.trees[k], g = LEAF[t.sp]; return new THREE.Vector4(t.r, t.h, g.det, g.trans); });
  const mat = treeSnowify(impostorArrayMaterial(cA, nA, dT, A, J.my, q), { bark: 'tlBark', patch: '.8 * treeSnowN(vec3(imP_, vQ.y * 9.).xzy) + 1.4 * imCut_ - 1.2', open: 'imOp_' }), depthMat = impostorArrayMaterial(cA, nA, dT, A, J.my, q, true), geo = quad();
  for (const [k, p] of list) Object.assign(p, { geo, mat, depthMat, layer: Math.max(0, names.indexOf(k)) });
}
let impQuad; const quad = () => impQuad || (impQuad = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); return g; })());

// distance bands per kind group (metres, PC; multiplied by q.lodScale)
const BANDS = {
  tree: [40, 95, Infinity], sap: [30, 70], deadTree: [45, 120], grass: [18, 44], fern: [22, 50], shrub: [32, 90],
  rock: [35, 120], log: [35, 110], small: [18, 40], litter: [55],
};
// kind -> asset
const TREE_K = { pine0: 'pine0', pine1: 'pine1', pine2: 'pine2', snag: 'snag', sapFir: 'sapFir', sapPine: 'sapPine' };
const PROP_K = { deadTree: ['deadTree', 'deadTree'], mossRock: ['mossRockA', 'rock'], mossRock2: ['mossRockB', 'rock'], mossRock3: ['mossRockC', 'rock'], boulder: ['boulder', 'rock'],
  stump: ['stump', 'log'], log: ['logLarge', 'log'], logPine: ['logPine', 'log'], logTrunk: ['logTrunk', 'log'], roots: ['roots', 'log'],
  fern: ['fernA', 'fern'], fern2: ['fernB', 'fern'], shrub: ['shrubA', 'shrub'], shrub2: ['shrubB', 'shrub'], weed: ['weed', 'fern'],
  grass: ['tuftA', 'grass'], grass2: ['tuftB', 'grass'], grass3: ['tuftC', 'grass'], grassDry: ['grassDry', 'grass'], twigs: ['twigs', 'small'], scrub: ['scrub', 'shrub'], quiver: ['quiver', 'small'] };
const OLD_K = { rock: ['rock_07', 'rock'], roadStone: ['rock_09', 'small'], branches: ['dry_branches_medium_01', 'small'] };
const WINDY = { fern: [0.18, 0.02], shrub: [0.012, 0.015], grass: [0.55, 0.0], small: [0, 0], rock: [0, 0], log: [0, 0], deadTree: [0.0008, 0.0] };

export async function buildVegLib(renderer, q, world) {
  const tq = q.texQ || 'hi', s = q.lodScale || 1, ms = q.msaa > 0, lite = tq === 'lo';
  const B = BIOMES[world?.biome || 'forest'], gs = [set(B.ground[0]).diff, set(B.ground[1]).diff, new THREE.Vector2(1 / 3.2, 1 / 2.4)];
  const [TJ, TB] = await bin('trees'), [PJ, PB] = await bin('props');
  const lib = {}, mats = new Map(); VU.uSnowCov.value = B.snow ? 0.9 : 0;
  const band = (key, list) => BANDS[key].map((d, i) => ({ d: d * s * (key === 'grass' || key === 'fern' || key === 'small' || key === 'litter' || (lite && key === 'shrub') ? (q.groundScale ?? 1) : key === 'tree' ? (q.treeScale ?? 1) : 1), parts: list[i] || [] }));
  // ---- trees ----
  const cardMat = {};
  for (const sp of ['fir', 'pine']) {
    const m = new THREE.MeshStandardMaterial({ map: vtex(`cards_${sp}_c`, { srgb: true, flip: true, q: tq }), normalMap: vtex(`cards_${sp}_n`, { flip: true, q: tq }), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, alphaToCoverage: ms });
    cardMat[sp] = treeSnowify(windMat(m, 0.0011, 0.012, 'cards4' + sp, foliageExtra({ crown: sp === 'fir' ? 'sapFir' : sp })), { up: 'normalize(nGeo + .6 * vCrownV)', patch: 'vSnowN', open: 'smoothstep(.45, .85, vShade)' });
  }
  const woodMat = (tex, sp) => { const k = 'w' + tex.diff + sp; if (mats.has(k)) return mats.get(k);
    const m = new THREE.MeshStandardMaterial({ map: vtex(tex.diff, { srgb: true, q: tq }), normalMap: tex.nor && vtex(tex.nor, { q: tq }), roughnessMap: tex.arm && vtex(tex.arm, { q: tq }), roughness: 1, metalness: 0 });
    windMat(m, 0.0011, 0.004, 'wood4' + sp, s => {
      // trunk foot: the bottom ring of the root flare reaches 0.6 m into the ground, so a tree on a
      // slope never shows a gap on its downhill side, and the scanned plate of soil round it bends down into the
      // ground instead of ending in an edge (no other wood sits below 1.7 m)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTrH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrH = position.y; transformed.y -= smoothstep(.12, -.09, position.y) * .6 + smoothstep(.34, .66, length(position.xz)) * step(position.y, .5) * .3;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrH;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + barkGLSL(sp));
    }); treeSnowify(m, { bark: '1.' }); mats.set(k, m); return m; };
  for (const [kind, id] of Object.entries(TREE_K)) {
    const t = TJ.trees[id]; if (!t) continue; const sp = /^snag/.test(id) ? 'snag' : t.sp;
    // wood: separate root flare / bark / dead-branch materials near (PC); one merged part with the bark material for
    // LOD1 and on Quest (fewer draw calls). The trunk above the flare: treetrunk.js
    const trunkOf = l => l.wood.find(w => /trunk/.test(w.mat)), T0 = trunkOf(t.lods[0]) && arrays(TB, trunkOf(t.lods[0])), prof = T0 && trunkProfile(T0), top = T0 && T0.pos.reduce((m, y, i) => (i % 3 === 1 && y > m ? y : m), 0);
    const woodParts = (l, L) => {
      const near = L === 0 && !lite, src = lite ? t.lods[1] : l, tr = trunkOf(src), bark = src.wood.find(w => w.mat === 'bark') || src.wood[0];   // Quest: LOD1 wood also near
      const a = tr && arrays(TB, tr), cut = tr && (near ? barkTrunk(a, prof) : tubeTrunk(a, prof, top)), flare = tr && toGeo({ ...a, pos: cut.pos || a.pos, idx: cut.flare }), up = tr ? [toGeo(cut.bark)] : [];
      if (near) return src.wood.map(w => ({ geo: w === tr ? flare : w === bark && tr ? mergeGeometries([geom(TB, w), ...up]) : geom(TB, w), mat: woodMat(w.tex, sp), shadow: true }));
      return [{ geo: mergeGeometries([...src.wood.map(w => (w === tr ? flare : geom(TB, w))), ...up]), mat: woodMat(bark.tex, sp), shadow: true }];
    };
    const lodParts = t.lods.map((l, L) => [
      ...woodParts(l, L),
      ...(l.cards ? [{ geo: geom(TB, l.cards, { crown: [l.cards.crown, 3], shade: [l.cards.shade, 1] }), mat: cardMat[t.sp], shadow: true }] : []),
    ]);
    let parts = lodParts;
    if (!t.small) parts = [...lodParts, [{ geo: null, shadow: (q.shadowFar || 0) > BANDS.tree[1] * s * (q.treeScale ?? 1), imp: true }]];   // impostors cast only if the shadow range reaches them
    lib[kind] = { bands: band(t.small ? 'sap' : 'tree', parts), obst: t.small ? null : { r: t.trunkR + 0.05, h: 30 }, size: new THREE.Vector3(t.radius * 2, t.height, t.radius * 2), height: t.height };
  }
  // ---- scanned props ----
  const propMat = (p, grp, ground) => { const k = p.tex.map + grp + ground; if (mats.has(k)) return mats.get(k);
    const fl = !!p.flip;
    const m = new THREE.MeshStandardMaterial({ map: p.tex.map && vtex(p.tex.map, { srgb: true, q: tq, flip: fl }), normalMap: p.tex.nor && vtex(p.tex.nor, { q: tq, flip: fl }), roughnessMap: p.tex.arm && vtex(p.tex.arm, { q: tq, flip: fl }),
      roughness: p.tex.arm ? 1 : (p.rough ?? 0.85), metalness: 0, side: p.double ? THREE.DoubleSide : THREE.FrontSide, alphaTest: p.cut ? 0.45 : 0, alphaToCoverage: p.cut && ms, vertexColors: !!p.vcol });
    const [wk, fl2] = WINDY[grp] || [0, 0];
    if (p.cut) windMat(m, wk, fl2, 'prop' + grp + ground + (p.vcol ? 'v' : ''), foliageExtra({ ground, groundTex: gs, trans: grp === 'grass' ? 1.3 : 0.8, fadeEnd: ground ? BANDS[grp][1] * s * (q.groundScale ?? 1) : 0 }));
    else if (wk) windMat(m, wk, fl2, 'propw' + grp);
    snowify(m, p.cut ? 'card' : 'wood');
    mats.set(k, m); return m; };
  // Quest: the far band of grass / ferns / shrubs draws simpler index buffers over the same LOD1 vertices
  // (tools/build_veg_lolipop_quest.mjs -> props_quest.*: grass blades ~2 triangles instead of 4, fronds ~45 %)
  const PQ = lite ? await Promise.all([fetch(BASE + 'props_quest.json').then(r => (r.ok ? r.json() : null)), fetch(BASE + 'props_quest.bin').then(r => (r.ok ? r.arrayBuffer() : null))])
    .then(([j, b]) => (j && b ? { j, idx: new Uint32Array(b) } : null)).catch(() => null) : null;
  for (const [kind, [id, grp]] of Object.entries(PROP_K)) {
    const P = PJ.props[id]; if (!P) continue;
    const ground = grp === 'grass' || grp === 'fern', q1 = PQ?.j.props[id];
    const lods = P.lods.map((l, L) => (lite && grp === 'grass' ? P.lods[1] : l).map((p, pi) => {
      const geo = geom(PB, p, p.vcol ? { color: [p.vcol, 3] } : {}), r = L === 1 && q1?.[pi];
      if (r) geo.setIndex(new THREE.BufferAttribute(PQ.idx.slice(r.o, r.o + r.n), 1));
      return { geo, mat: propMat(p, grp, ground), shadow: L === 0 && (grp === 'rock' || grp === 'log' || grp === 'shrub' || grp === 'deadTree'), ground }; }));
    const size = new THREE.Vector3(...P.size);
    const obst = grp === 'rock' ? { r: Math.max(size.x, size.z) * 0.4, h: size.y, rock: true } : (kind === 'stump' ? { r: 0.45, h: 0.5, rock: true } : kind === 'deadTree' ? { r: 0.15, h: 2.5 } : null);
    const bands = band(grp, lods);
    if (lite && grp === 'deadTree') bands[0].d *= 0.6;   // Quest: the 5k-triangle twig LOD0 only within ~19 m
    if (lite && grp === 'grass' && q1) bands[0].d *= 0.7;   // Quest: full blades within ~6 m, the 2-triangle blades beyond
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
  Object.assign(lib, await loadLolipopLibrary(q, { band, ownImpostors: false, merge: true }));   // LOLIPOP spruce / birch (CC-BY, docs/ASSETS.md)
  await attachImpostors(renderer, lib, q, B.dryness > 0.8 ? ['snag'] : null);   // one texture array + one far-band draw for every tree kind
  for (const k of KIND) if (!lib[k]) lib[k] = { bands: [], obst: null, size: new THREE.Vector3(1, 1, 1) };
  return lib;
}
