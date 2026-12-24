// LOLIPOP tree library (Sketchfab, CC-BY 4.0, credits in docs/ASSETS.md): 5 birches, built by tools/build_veg_lolipop.mjs
// into assets/veg/lolipop/ (one quantized GLB per tree and LOD, shared WebP atlases, manifest.json with the measurements),
// and 9 spruces grown by fir.js to the measurements of the pack's firs (its boughs were flat cards).
//
// loadLolipopLibrary(q, opts) -> { lpFir1 .. lpFir9, lpBirch1 .. lpBirch5 } in the vegetation library format of
// src/render/veg.js / src/world/vegpool.js:
//   entry = { bands: [{ d, parts }], tiers: [tier0 near, tier1 mid, tier2 far impostor], lods: [LOD0, LOD1, LOD2],
//             obst: { r, h } | null, size: Vector3, height, trunkR, crownR, kind: 'fir' | 'birch', id, small }
//   part  = { geo, mat, shadow, depthMat?, imp? }
//   tier0 = LOD0 (q.texQ 'lo' / Quest: LOD1), tier1 = LOD2 (firs on PC: LOD1), tier2 = octahedral impostor (lit by the
//   scene sun, normal + depth atlas, 3-frame blend, shadows via depthMat). Small firs (fir7-9, 1.3-1.5 m) have no
//   impostor (sapling bands) and no obstacle.
// opts.winter: snow stage, the birches are bare; opts.snowy: snow lies or falls, the needles need their `load`.
// opts.band(key, tiers) -> bands: pass veg.js's own `band` helper so the distances follow its BANDS table and the
//   q.lodScale / q.treeScale / q.groundScale rules; without it the same defaults are used here.
// The material hooks are the same as veg.js applies (wind sway + branch flutter, crown normal blend + crown
// occlusion from per-vertex attributes, alpha-to-coverage remap; species colour, bark, light through leaves and snow:
// treelook.js); they read veg.js's VU (sun direction, snow cover) and materials.js U (time, wind, snow).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';
import { image } from './assets.js';
import { LOOK } from './look.js';
import { leafLook, barkGLSL, footGLSL, depthGLSL, isFoot, treeSnow, skyLoad, SHAPE_GLSL, SHAPE_VERT } from './treelook.js';
import { birchCrown, birchFeet, addPart, thinTwigs } from './treetrunk.js';
import { firModel, snowRidge } from './fir.js';
import * as VEG from './veg.js';

const BASE = new URL('../../assets/veg/lolipop/', import.meta.url).href;
const VU0 = { uSun: { value: LOOK.sunDir }, uSnowCov: { value: 0 } };
const vu = () => VEG.VU || VU0;   // shared with veg.js (snow cover set per biome there)
const DEF_BANDS = { tree: [40, 95, Infinity], sap: [30, 70] };

// ---------- textures ----------
const TEX = new Map();
function tex(name, q, { srgb = false, flip = false, clamp = false } = {}) {
  const key = name + q + srgb + flip; if (TEX.has(key)) return TEX.get(key);
  const t = image(`${BASE}tex/${q}/${name}.webp`, flip); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.anisotropy = 4; TEX.set(key, t); return t;
}

// ---------- GLB -> float geometries in the tree frame (the shared atlases are bound by our own materials) ----------
const EMPTY = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const manager = new THREE.LoadingManager(); manager.setURLModifier(u => (/\.webp($|\?)/.test(u) ? EMPTY : u));   // GLB image URIs: not fetched here
const gltf = new GLTFLoader(manager);
function floatAttr(a) {
  const n = a.count, s = a.itemSize, out = new Float32Array(n * s);
  for (let i = 0; i < n; i++) for (let k = 0; k < s; k++) out[i * s + k] = a.getComponent(i, k);   // de-normalizes quantized data
  return new THREE.BufferAttribute(out, s);
}
async function loadParts(file) {
  const g = await gltf.loadAsync(BASE + file); g.scene.updateMatrixWorld(true);
  const out = [];
  g.scene.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, geo = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(src.attributes)) {
      const name = k === '_crown' ? 'crown' : k === '_shade' ? 'shade' : k;
      if (!['position', 'normal', 'uv', 'crown', 'shade'].includes(name)) continue;
      geo.setAttribute(name, floatAttr(a));
    }
    geo.setIndex(src.index); geo.applyMatrix4(o.matrixWorld);   // the node carries the dequantization transform
    if (geo.attributes.crown) { const c = geo.attributes.crown; for (let i = 0; i < c.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(c, i).normalize(); c.setXYZ(i, v.x, v.y, v.z); } }
    geo.computeBoundingSphere();
    out.push({ role: o.material.name, geo });   // material names in the GLBs: bark | leaf
    src.dispose(); o.material.map?.dispose(); o.material.normalMap?.dispose(); o.material.dispose();
  });
  return out;
}

const firParts = (id, t, L, loaded) => Object.entries(firModel(id, t, L, loaded)).map(([role, m]) => {
  const geo = new THREE.BufferGeometry(); for (const [k, name, n] of [['pos', 'position', 3], ['nor', 'normal', 3], ['uv', 'uv', 2], ['crown', 'crown', 3], ['shade', 'shade', 1]]) if (m[k]) geo.setAttribute(name, new THREE.BufferAttribute(m[k], n));
  geo.setIndex(new THREE.BufferAttribute(m.idx, 1)); geo.computeBoundingSphere(); return { role, geo, ridge: m.ridge };
});

// ---------- shader hooks (same model as src/render/veg.js; colour, light and snow in treelook.js) ----------
const snowify = (m, o) => treeSnow(m, { uSnowCov: vu().uSnowCov, uSnow: U.uSnow, uWetV: U.uWet }, o);
// leaves catch a little falling snow by the branch's own plane; needles carry pads (treelook.js); bare twigs only their frost
const SNOW_LEAF = sp => ({ up: 'normalize(nGeo + .5 * vCrownV)', open: sp === 'bare' ? '0.' : 'smoothstep(.45, .85, vShade)' });
const WIND_PARS = 'uniform float uTime, uWindK, uFlut; uniform vec2 uWind;';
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
    Object.assign(s.uniforms, U, vu(), { uWindK: { value: k }, uFlut: { value: flut } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WIND_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND);
    extra?.(s);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
// foliage: crown normal blend + crown occlusion (per-vertex `crown` / `shade` from the build), species colour and light
// through the leaves (treelook.js), alpha-to-coverage remap without three's fwidth sharpening. No edge-on card
// fade (veg.js fades its crossed spray cards; these are real branch planes, mostly seen edge-on from the road).
const foliageExtra = sp => s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown; attribute float shade; varying vec3 vCrownV; varying float vShade;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vShade = shade; vec3 cn = crown;
      #ifdef USE_INSTANCING
      cn = mat3(instanceMatrix) * cn;
      #endif
      vCrownV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * cn);`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCrownV; varying float vShade;')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n vec3 nGeo = normal; normal = normalize(mix(normal, vCrownV, .5));')
    .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, -.6); ' + depthGLSL('vShade', sp))
    .replace('#include <alphatest_fragment>', leafAlpha(sp));
  leafLook(s, sp, '0.', sp === 'fir');
};
// bare twigs are thinner than leaves and sprays: their coverage starts lower
const leafAlpha = sp => `#ifdef ALPHA_TO_COVERAGE
    diffuseColor.a = clamp((diffuseColor.a - ${sp === 'bare' ? '.03) / .9' : '.22) / .42'}, 0., 1.); if (diffuseColor.a < .03) discard;
  #else
    if (diffuseColor.a < alphaTest) discard;
  #endif`;
const barkExtra = sp => s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTrH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrH = position.y;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrH;').replace('#include <map_fragment>', '#include <map_fragment>\n' + barkGLSL(sp));
};

// ---------- bark + foliage in ONE draw (game: opts.merge) ----------
// Each LOD's bark and leaf primitives become one geometry (aBark = 1 on bark vertices, 2 on the birches' trunk foot, which
// carries its place in the leaf atlas's picture of old bark in shade and load; bark gets crown = its normal and shade = 1) drawn by one material that samples the bark or the foliage atlas per fragment (per-triangle branch,
// coherent): half the draw calls of a separate bark / leaf pair, in the main pass and in every shadow cascade.
// Same look as the pair: bark keeps its colour grade, moss foot and roughness, foliage its crown normal, crown
// occlusion, translucency and alpha-to-coverage. Wind: the foliage flutter on both, so needles stay on their twigs.
function mergeParts(parts, birch, snowy, winter, L) {   // birch: its manifest entry, null for a fir
  let feet = null;
  if (birch) {
    parts = parts.map(p => ({ ...p, geo: p.geo.clone() }));   // changed in place
    const [B, F] = ['bark', 'leaf'].map(r => { const p = parts.find(q => q.role === r), a = p.geo.attributes; return { pos: a.position.array, nor: a.normal.array, uv: a.uv.array, crown: a.crown?.array, shade: a.shade?.array, idx: p.geo.index.array, all: p.all }; });
    const twigs = birchCrown(F, B, isFoot, birch); if (L) { B.idx = twigs.firm; parts.find(p => p.role === 'bark').geo.setIndex(twigs.firm); } feet = birchFeet(B, F, isFoot, L); addPart(feet.foot, twigs);
  }
  const geos = parts.map(p => {
    const g = p.geo.clone(), n = g.attributes.position.count, bark = p.role === 'bark';
    if (bark) { g.setAttribute('crown', g.attributes.normal.clone()); g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); }
    if (feet && !bark) g.setIndex(winter ? thinTwigs(g.attributes.position.array, feet.leafIdx) : feet.leafIdx);
    const load = snowy && !bark && !birch ? skyLoad(g.attributes.position.array, g.index.array) : new Float32Array(n).fill(1); g.setAttribute('load', new THREE.BufferAttribute(load, 1));   // snow on needles, treelook.js
    if (p.ridge && snowy) snowRidge({ pos: g.attributes.position.array, ridge: p.ridge }, load);
    g.setAttribute('aBark', new THREE.BufferAttribute(new Float32Array(n).fill(bark ? 1 : 0), 1));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'crown', 'shade', 'load', 'aBark'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  if (feet && feet.foot.idx.length) {
    const { pos, nor, uv, uv2, idx } = feet.foot, f = new THREE.BufferGeometry(), set = (k, a, s) => f.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(a), s)), n = pos.length / 3;
    set('position', pos, 3); set('normal', nor, 3); set('crown', nor, 3); set('uv', uv, 2); set('shade', uv2.filter((_, i) => !(i & 1)), 1); set('load', uv2.filter((_, i) => i & 1), 1); set('aBark', new Array(n).fill(2), 1); f.setIndex(idx); geos.push(f);
  }
  const g = mergeGeometries(geos); for (const x of geos) x.dispose(); g.computeBoundingSphere(); return g;
}
function mergedMaterials(m, birch, ms, cutoff, winter) {
  const tq = m.tq, sp = birch ? (winter ? 'bare' : 'birch') : 'fir', lC = tex(sp === 'bare' ? 'birch_winter_c' : m.leaf.c, tq, { srgb: true }), lN = tex(m.leaf.n, tq);
  // the firs take the spruce bark of the scans (it is loaded for the dead trees anyway): the pack's looks like brickwork
  const [bC, bN] = birch ? [tex(m.bark.c, tq, { srgb: true }), tex(m.bark.n, tq)] : [VEG.vtex('fir_bark_diff', { srgb: true, q: tq }), VEG.vtex('fir_bark_nor', { q: tq })];
  const mat = new THREE.MeshStandardMaterial({ map: lC, normalMap: lN, alphaTest: cutoff, side: THREE.DoubleSide, roughness: 1, metalness: 0, alphaToCoverage: ms });
  mat.normalScale.set(1, -1);   // glTF UVs (flipY false) with derivative tangents: green flipped, as GLTFLoader does
  snowify(windMat(mat, 0.0011, birch ? 0.03 : 0.012, 'lpboth8-' + sp, s => {
    s.uniforms.tBarkC = { value: bC }; s.uniforms.tBarkN = { value: bN };
    // the lowest ring of the trunk reaches 0.6 m into the ground: no gap on the downhill side of a slope
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown; attribute float shade; attribute float aBark; varying vec3 vCrownV; varying float vShade; varying float vBark; varying float vTrH;' + SHAPE_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${SHAPE_VERT} vShade = shade; vBark = aBark; vTrH = position.y; vec3 cn = crown; if (aBark > .5 && aBark < 1.5) transformed.y -= smoothstep(.12, -.05, position.y) * .6;
        #ifdef USE_INSTANCING
        cn = mat3(instanceMatrix) * cn;
        #endif
        vCrownV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * cn);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tBarkC, tBarkN; varying vec3 vCrownV; varying float vShade; varying float vBark; varying float vTrH;')
      .replace('#include <map_fragment>', `
        tlBark = vBark > .5 ? 1. : 0.;
        if (tlBark > .5) {
          diffuseColor *= texture2D(tBarkC, vMapUv); diffuseColor.a = 1.;${birch ? `
          if (vBark > 1.5) { float u_ = vShade, h_ = vLoad; vec3 f_ = texture2D(map, vec2(u_, h_)).rgb; ${footGLSL} }` : ''}
          ${barkGLSL(birch ? 'birch' : 'fir')}
        } else { diffuseColor *= texture2D(map, vMapUv, -.6); ${depthGLSL('vShade', birch ? 'birch' : 'fir')} }`)
      .replace('#include <alphatest_fragment>', leafAlpha(sp))
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(${m.leaf.rough.toFixed(3)}, ${m.bark.rough.toFixed(3)}, tlBark);`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', `(vBark > .5${birch ? ' && (vBark < 1.5 || vLoad > .22)' : ''} ? texture2D( tBarkN, vNormalMapUv ) : texture2D( normalMap, ${birch ? 'vBark > 1.5 ? vec2(vShade, vLoad) : ' : ''}vNormalMapUv ))`)
        + '\n vec3 nGeo = normal; normal = normalize(mix(normal, vCrownV, .5 * (1. - tlBark)));');
    leafLook(s, sp, sp === 'bare' ? '1.' : 'aBark', !birch);
    // Wood has no use for the two snow values, so there they carry its light. vSnowN: how much of the sky a side of the stem
    // sees, more toward the sun, little at the ground: a trunk stays round and stands on something in the shade too. vLoad
    // (firs; the birches' foot has its place in the picture there): sun that comes through the boughs, in soft patches (in_: among
    // the boughs, where the sky is half hidden too); the
    // shadow map is read 2.5 m nearer the sun, past the outlines of the tree's own lowest needle cards.
    s.vertexShader = s.vertexShader.replace('vLoad = load;', `vLoad = load;
      if (aBark > .5) { vec3 bn_ = normal;
        #ifdef USE_INSTANCING
        bn_ = mat3(instanceMatrix) * bn_;
        #endif
        vSnowN = (${birch ? '.95 + .3' : '.78 + .4'} * dot(normalize(mat3(modelMatrix) * bn_), normalize(vec3(uSun.x, .3, uSun.z)))) * mix(.45, 1., smoothstep(-.1, .7, position.y));${birch ? '' : ` float in_ = smoothstep(.4, 2.4, position.y); vSnowN *= 1. - .5 * in_; vLoad = mix(1., clamp(.34 + .3 * treeSnowN(position * .7), .08, .7), in_);`} }`)
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;');
    if (!birch) s.vertexShader = s.vertexShader.replace('#include <shadowmap_vertex>', `#ifdef USE_SHADOWMAP
        vec4 wp_ = worldPosition; worldPosition.xyz += normalize(uSun) * 2.5 * aBark;
        #endif
        #include <shadowmap_vertex>
        #ifdef USE_SHADOWMAP
        worldPosition = wp_;
        #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', `${birch ? '' : 'if (tlBark > .5) tlSelf = vLoad;\n'}#include <lights_fragment_begin>`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (tlBark > .5) reflectedLight.indirectDiffuse *= vSnowN;');
  }), { ...SNOW_LEAF(sp), bark: 'tlBark' });
  // shadow caster: the foliage alpha, bark solid
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lC, alphaTest: cutoff });
  depth.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBark; varying float vBark;' + SHAPE_GLSL).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBark = aBark;' + SHAPE_VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBark;').replace('#include <alphatest_fragment>', 'if (vBark > .5) diffuseColor.a = 1.;\n#include <alphatest_fragment>');
  };
  depth.customProgramCacheKey = () => 'lpbothd2';
  return { mat, depth };
}

// ---------- octahedral impostor (layout of tools/bake/lolipopbake.html = veg.js) ----------
const IMP_VERT = /* glsl */`
uniform float uN, uR, uCy; varying vec2 vF0, vF1, vF2; varying vec3 vBX, vBY, vBZ;
vec3 octDec(vec2 uv){ vec2 t = uv * 2. - 1.; vec2 p = vec2(t.x + t.y, t.x - t.y) * .5; float y = max(1. - abs(p.x) - abs(p.y), 0.); return normalize(vec3(p.x, y, p.y)); }
vec2 octEnc(vec3 d){ d.y = max(d.y, .02); d /= (abs(d.x) + abs(d.y) + abs(d.z)); vec2 p = d.xz; return vec2(p.x + p.y, p.x - p.y) * .5 + .5; }
void frameBasis(vec3 d, out vec3 x, out vec3 y){ vec3 up = abs(d.y) > .999 ? vec3(0.,0.,-1.) : vec3(0.,1.,0.); x = normalize(cross(up, d)); y = cross(d, x); }
vec2 frameUV(vec2 cell, vec3 P){ vec3 d = octDec(cell / (uN - 1.)); vec3 x, y; frameBasis(d, x, y); vec3 q = P - vec3(0., uCy, 0.); return vec2(dot(q, x), dot(q, y)) / uR * .5 + .5; }
`;
function impostorMaterial(cTex, nTex, t, q, depth = false) {
  const m = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5, map: cTex })
    : new THREE.MeshStandardMaterial({ map: cTex, alphaTest: 0.45, roughness: 0.9, metalness: 0, alphaToCoverage: !depth && q.msaa > 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uN: { value: t.n }, uR: { value: t.R }, uCy: { value: t.cy }, tImpN: { value: nTex } }, vu());
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + IMP_VERT + 'varying vec3 vWgt; varying vec4 vCells; varying vec2 vCell2;')
      .replace('#include <begin_vertex>', `
        mat4 imM_ = modelMatrix;
        #ifdef USE_INSTANCING
        imM_ = modelMatrix * instanceMatrix;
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
        uniform float uN; uniform sampler2D tImpN; varying vec2 vF0, vF1, vF2; varying vec3 vWgt; varying vec4 vCells; varying vec2 vCell2; varying vec3 vBX, vBY, vBZ;
        vec2 cellUV(vec2 c, vec2 f){ return (c + clamp(f, .004, .996)) / uN; }
        vec4 impS(sampler2D t){ return texture2D(t, cellUV(vCells.xy, vF0)) * vWgt.x + texture2D(t, cellUV(vCells.zw, vF1)) * vWgt.y + texture2D(t, cellUV(vCell2, vF2)) * vWgt.z; }`)
      .replace('#include <map_fragment>', `vec4 ic = impS(map); diffuseColor *= ic;`)
      .replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .45) discard;');
    if (!depth) s.fragmentShader = s.fragmentShader
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { vec3 on = impS(tImpN).xyz * 2. - 1.; normal = normalize(vBX * on.x + vBY * on.y + vBZ * on.z); }`)
      .replace('#include <normal_fragment_maps>', '')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
          reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * vec3(.85, 1., .5) * (pow(max(dot(V, L), 0.), 5.) * .6 + .05);
          reflectedLight.directSpecular *= .2; reflectedLight.indirectSpecular *= .35; }`)   // porous crown, not a glossy card (frost from above)
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;');
  };
  if (!depth) m.shadowSide = THREE.DoubleSide;   // see veg.js: the shadow pass would cull camera-facing quads
  m.customProgramCacheKey = () => 'lpimp' + (depth ? 'd' : '');
  return m;
}
function quad() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

// ---------- library ----------
export async function loadLolipopLibrary(q = {}, opts = {}) {
  const tq = q.texQ || 'hi', lite = tq === 'lo', ms = q.msaa > 0, s = q.lodScale || 1;
  const man = opts.manifest || await fetch(BASE + 'manifest.json').then(r => r.json());
  const band = opts.band || ((key, list) => DEF_BANDS[key].map((d, i) => ({ d: d * s * (q.treeScale ?? 1), parts: list[i] || [] })));
  // one material set per species (shared by every tree: the packs share their atlases); the game has its merged ones
  const mats = {};
  const matsFor = (sp, m) => mats[sp] || (mats[sp] = (() => {
    const birch = sp === 'birch';
    const bark = new THREE.MeshStandardMaterial({ map: tex(m.bark.c, tq, { srgb: true }), normalMap: tex(m.bark.n, tq), roughness: m.bark.rough, metalness: 0, side: THREE.DoubleSide });
    snowify(windMat(bark, 0.0011, 0.004, 'lpbark2-' + sp, barkExtra(sp)), { bark: '1.' });
    const leaf = new THREE.MeshStandardMaterial({ map: tex(m.leaf.c, tq, { srgb: true }), normalMap: tex(m.leaf.n, tq), alphaTest: man.cutoff ?? 0.4, side: THREE.DoubleSide, roughness: m.leaf.rough, metalness: 0, alphaToCoverage: ms });
    snowify(windMat(leaf, 0.0011, birch ? 0.03 : 0.012, 'lpleaf4-' + sp, foliageExtra(sp)), SNOW_LEAF(sp));
    // glTF UVs (flipY false) with derivative tangents: green channel flipped, as GLTFLoader does
    bark.normalScale.set(1, -1); leaf.normalScale.set(1, -1);
    return { bark, leaf };
  })());
  const files = new Map(), load = f => files.get(f) || (files.set(f, loadParts(f)), files.get(f)), merged = {};
  const questLods = lite ? await Promise.all([fetch(BASE + 'quest.json').then(r => (r.ok ? r.json() : null)), fetch(BASE + 'quest.bin').then(r => (r.ok ? r.arrayBuffer() : null))])
    .then(([json, bin]) => (json && bin ? { json, idx: new Uint32Array(bin) } : null)).catch(() => null) : null;
  // a LOD file's parts with the Quest index buffers swapped in (same vertices; roles bark / leaf, one primitive each)
  const questParts = async (file, rec) => (await load(file)).map(p => {
    const r = rec.parts.find(x => x && x.role === p.role); if (!r) return p;
    const a = questLods.idx.subarray(r.o, r.o + r.n), geo = p.geo.clone();   // the file's own parts stay as they are: both tiers may be cut from one file
    geo.setIndex(new THREE.BufferAttribute(geo.attributes.position.count < 65536 ? Uint16Array.from(a) : a.slice(), 1)); return { ...p, geo, all: p.geo.index.array };
  });
  const lib = {};
  await Promise.all(Object.entries(man.trees).map(async ([id, t]) => {
    const M = opts.merge ? {} : matsFor(t.kind, t.mats), part = p => ({ geo: p.geo, mat: p.role === 'bark' ? M.bark : M.leaf, shadow: true, role: p.role, all: p.all, ridge: p.ridge });
    const fir = t.kind === 'fir', lod = L => (fir ? firParts(id, t, L, opts.snowy).map(part) : load(t.files[L]).then(ps => ps.map(part)));   // made or fetched only when a tier is cut from it
    // tier0 / tier1 are separate part lists (separate geometry objects: the pool sets per-band instance attributes)
    // Quest ('lo'): the lighter index buffers of tools/build_veg_lolipop_quest.mjs (quest.json: q0 over LOD1, or LOD2
    // where LOD1 is over 8k triangles; q1 over LOD2; cards and bark simplified, about 55 % / 27 % of the pack's LODs)
    const Q = !fir && lite && questLods && questLods.json.trees[id];
    let [tier0, tier1] = await Promise.all([Q ? questParts(t.files[Q.q0.lod], Q.q0).then(ps => ps.map(part)) : lod(!lite ? 0 : !fir && (t.tris?.[1] || 0) > 8000 ? 2 : 1),
      Q ? questParts(t.files[Q.q1.lod], Q.q1).then(ps => ps.map(part)) : fir ? firParts(id, t, lite ? 2 : 1).map(part) : lod(2)]);
    const lods = opts.merge ? null : await Promise.all([0, 1, 2].map(lod));   // the tools' sheets show them (tools/lolipopsheet.html)
    if (opts.merge) {   // one draw per tier (bark + foliage), see mergedMaterials
      const MM = merged[t.kind] || (merged[t.kind] = mergedMaterials({ ...t.mats, tq }, t.kind === 'birch', ms, man.cutoff ?? 0.4, opts.winter));
      const one = (ps, L) => [{ geo: mergeParts(ps, t.kind === 'birch' ? t : null, opts.snowy, opts.winter, L), mat: MM.mat, depthMat: MM.depth, shadow: true }];
      tier0 = one(tier0, lite ? 1 : 0); tier1 = one(tier1, 2);
    }
    const tiers = [tier0, tier1];
    if (t.imp) {
      // the game (src/render/veg.js attachImpostors, opts.ownImpostors false) draws every kind's far band at once
      // from the atlases of tools/bake_impostors.mjs; tools get a per-tree octahedral material
      const farFrom = DEF_BANDS.tree[1] * s * (q.treeScale ?? 1);   // impostors cast shadows only if the shadow range reaches them
      const part = { geo: null, shadow: (q.shadowFar || 0) > farFrom, imp: true };
      if (opts.ownImpostors !== false) {
        const imp = { n: man.imp.n, R: t.imp.R, cy: t.imp.cy };
        const cT = tex(t.imp.c, tq, { srgb: true, flip: true, clamp: true }), nT = tex(t.imp.n, tq, { flip: true, clamp: true });
        Object.assign(part, { geo: quad(), mat: snowify(impostorMaterial(cT, nT, imp, q)), depthMat: impostorMaterial(cT, nT, imp, q, true) });
      }
      tiers.push([part]);
    }
    const key = 'lp' + t.kind[0].toUpperCase() + t.kind.slice(1) + id.replace(/\D/g, '');
    lib[key] = {
      id, kind: t.kind, small: t.small, tiers, lods, bands: band(t.small ? 'sap' : 'tree', tiers),
      obst: t.small ? null : { r: t.trunkR + 0.05, h: 30 }, size: new THREE.Vector3(t.radius * 2, t.height, t.radius * 2),
      height: t.height, trunkR: t.trunkR, crownR: t.crownR, credit: man.sources[t.kind].credit,
    };
  }));
  Object.defineProperty(lib, 'manifest', { value: man, enumerable: false });
  return lib;
}
