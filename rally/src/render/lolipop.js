// LOLIPOP tree library (Sketchfab, CC-BY 4.0, credits in docs/ASSETS.md): 9 firs + 5 birches, built by
// tools/build_veg_lolipop.mjs into assets/veg/lolipop/ (one quantized GLB per tree and LOD, shared WebP atlases,
// octahedral impostors baked from LOD0, manifest.json with the measurements).
//
// loadLolipopLibrary(q, opts) -> { lpFir1 .. lpFir9, lpBirch1 .. lpBirch5 } in the vegetation library format of
// src/render/veg.js / src/world/vegpool.js:
//   entry = { bands: [{ d, parts }], tiers: [tier0 near, tier1 mid, tier2 far impostor], lods: [LOD0, LOD1, LOD2, (firs) LOD3 billboard],
//             obst: { r, h } | null, size: Vector3, height, trunkR, crownR, kind: 'fir' | 'birch', id, small }
//   part  = { geo, mat, shadow, depthMat?, imp? }
//   tier0 = LOD0 (q.texQ 'lo' / Quest: LOD1), tier1 = the pack's LOD2, tier2 = octahedral impostor (lit by the
//   scene sun, normal + depth atlas, 3-frame blend, shadows via depthMat). Small firs (fir7-9, 1.3-1.5 m) have no
//   impostor (sapling bands) and no obstacle.
// opts.band(key, tiers) -> bands: pass veg.js's own `band` helper so the distances follow its BANDS table and the
//   q.lodScale / q.treeScale / q.groundScale rules; without it the same defaults are used here.
// The material hooks are the same as veg.js applies (wind sway + branch flutter, crown normal blend + crown
// occlusion from per-vertex attributes, light through foliage, snow on upward faces, moss at the trunk foot,
// alpha-to-coverage remap); they read veg.js's VU (sun direction, snow cover) and materials.js U (time, wind, snow).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';
import { LOOK } from './look.js';
import * as VEG from './veg.js';

const BASE = new URL('../../assets/veg/lolipop/', import.meta.url).href;
const VU0 = { uSun: { value: LOOK.sunDir }, uSnowCov: { value: 0 } };
const vu = () => VEG.VU || VU0;   // shared with veg.js (snow cover set per biome there)
const DEF_BANDS = { tree: [40, 95, Infinity], sap: [30, 70] };

// ---------- textures ----------
const tl = new THREE.TextureLoader(), TEX = new Map();
function tex(name, q, { srgb = false, flip = false, clamp = false } = {}) {
  const key = name + q + srgb + flip; if (TEX.has(key)) return TEX.get(key);
  const t = tl.load(`${BASE}tex/${q}/${name}.webp`); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.flipY = flip;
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
    out.push({ role: o.material.name, geo });   // material names in the GLBs: bark | leaf | bb
    src.dispose(); o.material.map?.dispose(); o.material.normalMap?.dispose(); o.material.dispose();
  });
  return out;
}

// ---------- shader hooks (same model as src/render/veg.js) ----------
function snowify(m, kind = 'card') {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r);
    s.uniforms.uSnowCov = vu().uSnowCov; s.uniforms.uSnow = s.uniforms.uSnow || U.uSnow;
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
// foliage: crown normal blend + crown occlusion (per-vertex `crown` / `shade` from the build), light through the
// leaves / needles toward the eye, alpha-to-coverage remap without three's fwidth sharpening. No edge-on card
// fade (veg.js fades its crossed spray cards; these are real branch planes, mostly seen edge-on from the road).
function foliageExtra({ trans = 0.55, bias = -0.6, tint = 'vec3(.7, .95, .4)' } = {}) {
  return s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown; attribute float shade; varying vec3 vCrownV; varying float vShade;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vShade = shade; vec3 cn = crown;
        #ifdef USE_INSTANCING
        cn = mat3(instanceMatrix) * cn;
        #endif
        vCrownV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * cn);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun; varying vec3 vCrownV; varying float vShade;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, vCrownV, .5));')
      .replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D(map, vMapUv, ${bias.toFixed(2)}); diffuseColor *= sampledDiffuseColor; diffuseColor.rgb *= vShade * vShade * 1.05;`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .22) / .42, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        float back = pow(max(dot(V, L), 0.), 6.) * ${trans.toFixed(2)} + .03;
        reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * ${tint} * back * vShade * 1.2; }`);
  };
}
// bark: veg.js woodMat look (less orange, moss / damp soil at the foot)
function barkExtra(birch) {
  return s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vTrH;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrH = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTrH;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { float L = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(L), diffuseColor.rgb, ${birch ? '.85' : '.72'}) * vec3(.95, .95, 1.);
          float moss = smoothstep(${birch ? '1.1' : '1.6'}, .1, vTrH);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .085, .045) + L * .25, moss * .55) * mix(1., .7, moss); }`);
  };
}

// ---------- bark + foliage in ONE draw (game: opts.merge) ----------
// Each LOD's bark and leaf primitives become one geometry (aBark = 1 on bark vertices; bark gets crown = its normal
// and shade = 1) drawn by one material that samples the bark or the foliage atlas per fragment (per-triangle branch,
// coherent): half the draw calls of a separate bark / leaf pair, in the main pass and in every shadow cascade.
// Same look as the pair: bark keeps its colour grade, moss foot and roughness, foliage its crown normal, crown
// occlusion, translucency and alpha-to-coverage. Wind: the foliage flutter on both, so needles stay on their twigs.
function mergeParts(parts) {
  const geos = parts.map(p => {
    const g = p.geo.clone(), n = g.attributes.position.count, bark = p.role === 'bark';
    if (bark) { g.setAttribute('crown', g.attributes.normal.clone()); g.setAttribute('shade', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); }
    g.setAttribute('aBark', new THREE.BufferAttribute(new Float32Array(n).fill(bark ? 1 : 0), 1));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'crown', 'shade', 'aBark'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  const g = mergeGeometries(geos); for (const x of geos) x.dispose(); g.computeBoundingSphere(); return g;
}
function mergedMaterials(m, birch, ms, cutoff) {
  const tq = m.tq, bC = tex(m.bark.c, tq, { srgb: true }), bN = tex(m.bark.n, tq), lC = tex(m.leaf.c, tq, { srgb: true }), lN = tex(m.leaf.n, tq);
  const trans = birch ? 0.85 : 0.55, tint = birch ? 'vec3(.75, 1., .35)' : 'vec3(.7, .95, .4)';
  const mat = new THREE.MeshStandardMaterial({ map: lC, normalMap: lN, alphaTest: cutoff, side: THREE.DoubleSide, roughness: 1, metalness: 0, alphaToCoverage: ms });
  mat.normalScale.set(1, -1);   // glTF UVs (flipY false) with derivative tangents: green flipped, as GLTFLoader does
  snowify(windMat(mat, 0.0011, birch ? 0.03 : 0.012, 'lpboth-' + (birch ? 'b' : 'f'), s => {
    s.uniforms.tBarkC = { value: bC }; s.uniforms.tBarkN = { value: bN };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 crown; attribute float shade; attribute float aBark; varying vec3 vCrownV; varying float vShade; varying float vBark; varying float vTrH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vShade = shade; vBark = aBark; vTrH = position.y; vec3 cn = crown;
        #ifdef USE_INSTANCING
        cn = mat3(instanceMatrix) * cn;
        #endif
        vCrownV = normalize(mat3(viewMatrix) * mat3(modelMatrix) * cn);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uSun; uniform sampler2D tBarkC, tBarkN; varying vec3 vCrownV; varying float vShade; varying float vBark; varying float vTrH;')
      .replace('#include <map_fragment>', `
        if (vBark > .5) {
          diffuseColor *= texture2D(tBarkC, vMapUv); diffuseColor.a = 1.;
          float L = dot(diffuseColor.rgb, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(L), diffuseColor.rgb, ${birch ? '.85' : '.72'}) * vec3(.95, .95, 1.);
          float moss = smoothstep(${birch ? '1.1' : '1.6'}, .1, vTrH);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .085, .045) + L * .25, moss * .55) * mix(1., .7, moss);
        } else { diffuseColor *= texture2D(map, vMapUv, -.6); diffuseColor.rgb *= vShade * vShade * 1.05; }`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
          diffuseColor.a = clamp((diffuseColor.a - .22) / .42, 0., 1.); if (diffuseColor.a < .03) discard;
        #else
          if (diffuseColor.a < alphaTest) discard;
        #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(${m.leaf.rough.toFixed(3)}, ${m.bark.rough.toFixed(3)}, vBark);`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('texture2D( normalMap, vNormalMapUv )', '(vBark > .5 ? texture2D( tBarkN, vNormalMapUv ) : texture2D( normalMap, vNormalMapUv ))')
        + '\n normal = normalize(mix(normal, vCrownV, .5 * (1. - vBark)));')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(uSun, 0.)).xyz);
        float back = pow(max(dot(V, L), 0.), 6.) * ${trans.toFixed(2)} + .03;
        reflectedLight.directDiffuse += uLightK * diffuseColor.rgb * ${tint} * back * vShade * 1.2 * (1. - vBark); }`);
  }), 'card');
  // shadow caster: the foliage alpha, bark solid
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lC, alphaTest: cutoff });
  depth.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBark; varying float vBark;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBark = aBark;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBark;').replace('#include <alphatest_fragment>', 'if (vBark > .5) diffuseColor.a = 1.;\n#include <alphatest_fragment>');
  };
  depth.customProgramCacheKey = () => 'lpbothd';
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
  // one material set per species (shared by every tree: the packs share their atlases)
  const mats = {};
  const matsFor = (sp, m) => mats[sp] || (mats[sp] = (() => {
    const birch = sp === 'birch';
    const bark = new THREE.MeshStandardMaterial({ map: tex(m.bark.c, tq, { srgb: true }), normalMap: tex(m.bark.n, tq), roughness: m.bark.rough, metalness: 0, side: THREE.DoubleSide });
    snowify(windMat(bark, 0.0011, 0.004, 'lpbark-' + sp, barkExtra(birch)), 'wood');
    const leaf = new THREE.MeshStandardMaterial({ map: tex(m.leaf.c, tq, { srgb: true }), normalMap: tex(m.leaf.n, tq), alphaTest: man.cutoff ?? 0.4, side: THREE.DoubleSide, roughness: m.leaf.rough, metalness: 0, alphaToCoverage: ms });
    snowify(windMat(leaf, 0.0011, birch ? 0.03 : 0.012, 'lpleaf-' + sp, foliageExtra(birch ? { trans: 0.85, tint: 'vec3(.75, 1., .35)' } : { trans: 0.55 })), 'card');
    // glTF UVs (flipY false) with derivative tangents: green channel flipped, as GLTFLoader does
    bark.normalScale.set(1, -1); leaf.normalScale.set(1, -1);
    return { bark, leaf };
  })());
  const files = new Map(), load = f => files.get(f) || (files.set(f, loadParts(f)), files.get(f)), merged = {};
  const questLods = lite ? await Promise.all([fetch(BASE + 'quest.json').then(r => (r.ok ? r.json() : null)), fetch(BASE + 'quest.bin').then(r => (r.ok ? r.arrayBuffer() : null))])
    .then(([json, bin]) => (json && bin ? { json, idx: new Uint32Array(bin) } : null)).catch(() => null) : null;
  // a LOD file's parts with the Quest index buffers swapped in (same vertices; roles bark / leaf, one primitive each)
  const questParts = async (file, rec) => (await loadParts(file)).map(p => {
    const r = rec.parts.find(x => x && x.role === p.role); if (!r) return p;
    const a = questLods.idx.subarray(r.o, r.o + r.n), n = p.geo.attributes.position.count;
    p.geo.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(a) : a.slice(), 1)); return p;
  });
  const lib = {};
  await Promise.all(Object.entries(man.trees).map(async ([id, t]) => {
    const M = matsFor(t.kind, t.mats), part = p => ({ geo: p.geo, mat: p.role === 'bark' ? M.bark : M.leaf, shadow: true, role: p.role });
    const lods = await Promise.all([0, 1, 2].map(L => load(t.files[L]).then(ps => ps.filter(p => p.role !== 'bb').map(part))));
    if (t.billboard) {
      // fir LOD3: the pack's own billboard cross (per-tree atlas). Not in the tiers (the impostor is better); kept as
      // lods[3] for tests / a cheaper far tier
      const bm = new THREE.MeshStandardMaterial({ map: tex(t.billboard.c, tq, { srgb: true }), normalMap: tex(t.billboard.n, tq), alphaTest: man.cutoff ?? 0.4, side: THREE.DoubleSide, roughness: 0.85, metalness: 0, alphaToCoverage: ms });
      bm.normalScale.set(1, -1); snowify(windMat(bm, 0.0011, 0, 'lpbb'), 'card');
      lods.push((await load(t.files[3])).map(p => ({ geo: p.geo, mat: bm, shadow: true })));
    }
    // tier0 / tier1 are separate part lists (separate geometry objects: the pool sets per-band instance attributes)
    // Quest ('lo'): the lighter index buffers of tools/build_veg_lolipop_quest.mjs (quest.json: q0 over LOD1, or LOD2
    // where LOD1 is over 8k triangles; q1 over LOD2; cards and bark simplified, about 55 % / 27 % of the pack's LODs)
    const Q = lite && questLods && questLods.json.trees[id];
    let tier0 = Q ? (await questParts(t.files[Q.q0.lod], Q.q0)).map(part) : lite ? (await loadParts(t.files[(t.tris?.[1] || 0) > 8000 ? 2 : 1])).map(part) : lods[0];
    let tier1 = Q ? (await questParts(t.files[Q.q1.lod], Q.q1)).map(part) : lods[2];
    if (opts.merge) {   // one draw per tier (bark + foliage), see mergedMaterials
      const MM = merged[t.kind] || (merged[t.kind] = mergedMaterials({ ...t.mats, tq }, t.kind === 'birch', ms, man.cutoff ?? 0.4));
      const one = ps => [{ geo: mergeParts(ps), mat: MM.mat, depthMat: MM.depth, shadow: true }];
      tier0 = one(tier0); tier1 = one(tier1);
    }
    const tiers = [tier0, tier1];
    if (t.imp) {
      // impostor atlas source; the game (src/render/veg.js attachImpostors, opts.ownImpostors false) puts every
      // kind's atlas in one texture array and draws the whole far band at once; tools get a per-tree material
      const impSrc = { c: `${BASE}tex/${tq}/${t.imp.c}.webp`, n: `${BASE}tex/${tq}/${t.imp.n}.webp`, R: t.imp.R, cy: t.imp.cy, frames: man.imp.n };
      const farFrom = DEF_BANDS.tree[1] * s * (q.treeScale ?? 1);   // impostors cast shadows only if the shadow range reaches them
      const part = { geo: null, impSrc, shadow: (q.shadowFar || 0) > farFrom, imp: true };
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
