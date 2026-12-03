// Phase 3 look: finish textures (one texture-array slice per finish, generated here, no image files), the shared
// level material that reads the baked lightmap (normal / blackout), the water material and the door-leaf light hook.
import * as THREE from 'three';
import { LAY } from './zc-build.mjs';
import { PROBE, PROBE_PARS, PROBE_SO } from './zc-probe.mjs';
import { MIRROR } from './zc-mirror.mjs';
const probeFrag = f => f.replace('#include <envmap_physical_pars_fragment>', PROBE_PARS + PROBE_SO);
const ZW_V = '#include <worldpos_vertex>\n#if defined( USE_ENVMAP )\nvZW = worldPosition.xyz;\n#endif';

// Finish textures: photo scans (Poly Haven / ambientCG, CC0) prepared by tools/build_finishes.py into three vertical
// strips (textures/finish_{alb,nor,orm}.jpg, 10 layers of 512 px, layer order = LAY). Loaded into three texture arrays:
// albedo (sRGB, mean 0.5: the vertex colour sets the hue), GL normal, and ORM (R occlusion, G roughness, B height).
// PC (GFXOPT.hd): the same at 1024 px from 2k scans (finish_*_hd.jpg).
let S = 512; const NL = 11;                                // array layer 10 = LAY.wpaint (12)
// metres per texture repeat and metalness per finish (scan sizes from the sources)
const SCALE = [2.0, 2.71, 3.0, 0.61, 1.2, 1.0, 0.5, 2.3, 1, 1, 1, 1, 1.0], METAL = [0, 0, 0, 0, 0.85, 0.3, 0, 0, 0, 0, 0, 0, 0.1];
// how much water darkens / soaks into each finish (paint, ceiling, concrete, vinyl, galv, painted steel, rubber, raw)
const PORO = [0.45, 0.55, 0.9, 0.12, 0.0, 0.04, 0.1, 1.0, 0, 0, 0, 0, 0.05];

function arrayTex(data, srgb) {
  const t = new THREE.DataArrayTexture(data, S, S, NL);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = GFXOPT.aniso; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
async function stripData(url) {
  const blob = await (await fetch(url)).blob();
  const bm = await createImageBitmap(blob, { imageOrientation: 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const cv = document.createElement('canvas'); cv.width = S; cv.height = S * NL;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0, S, S * NL); bm.close?.();
  return new Uint8Array(g.getImageData(0, 0, S, S * NL).data.buffer);
}
// Returns { alb, nor, orm } texture arrays; a failed load gives neutral layers (flat grey, flat normal).
export async function finishTextures(base = 'textures/') {
  try {
    let a, n, o;
    if (GFXOPT.hd) {                                     // PC: the 1024 px set from 2k scans (else the 512 px one)
      S = 1024;
      try { [a, n, o] = await Promise.all(['alb', 'nor', 'orm'].map(k => stripData(`${base}finish_${k}_hd.jpg`))); } catch (e) { S = 512; a = null; }
    }
    if (!a) { S = 512; [a, n, o] = await Promise.all(['alb', 'nor', 'orm'].map(k => stripData(`${base}finish_${k}.jpg`))); }
    const st = await new THREE.TextureLoader().loadAsync(`${base}streaks.jpg`).catch(() => null);   // photographed water runs (tools/build_streaks.py)
    if (st) { st.wrapS = st.wrapT = THREE.RepeatWrapping; st.colorSpace = THREE.NoColorSpace; st.anisotropy = 4; LOOK.uStreak.value = st; }
    return { alb: arrayTex(a, true), nor: arrayTex(n, false), orm: arrayTex(o, false), ok: true };
  } catch (e) {
    const fill = (r, g, b) => { const d = new Uint8Array(S * S * NL * 4); for (let i = 0; i < d.length; i += 4) { d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; } return d; };
    return { alb: arrayTex(fill(188, 188, 188), true), nor: arrayTex(fill(128, 128, 255), false), orm: arrayTex(fill(255, 200, 128), false), ok: false, err: e.message };
  }
}

// Sign atlas per level (zc-build signs: 8 x 32 cells of 128 x 32 px, row 0 at the bottom): stencilled room numbers
// (black spray paint, soft overspray edge, alpha) and lit EXIT / SORTIE faces (red, white letters).
export function signAtlas(signs) {
  const W = 1024, H = 1024, cw = W / 8, ch = H / 32, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  signs.forEach((sg, i) => {
    const x = (i % 8) * cw, y = H - (Math.floor(i / 8) + 1) * ch;
    if (sg.kind === 'exit') {
      g.fillStyle = '#c8211b'; g.fillRect(x, y, cw, ch);
      g.fillStyle = '#fff4ea'; g.font = 'bold 15px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('EXIT · SORTIE', x + cw / 2, y + ch / 2 + 1);
    } else {
      g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip();
      g.font = 'bold 26px "Courier New", Courier, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(20,20,20,0.6)'; g.shadowBlur = 2.5; g.fillStyle = 'rgba(28,28,28,0.95)';
      g.fillText(sg.t.split('').join(String.fromCharCode(8202)), x + cw / 2, y + ch / 2 + 1);
      g.restore();
    }
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ---------------------------------------------------------------- shared uniforms (one set for every level material)
const STREAK0 = (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })();
export const LOOK = {
  uTexA: { value: null }, uTexN: { value: null }, uTexO: { value: null }, uScale: { value: SCALE }, uMetal: { value: METAL }, uPoro: { value: PORO },
  uLevel0: { value: 0 }, uFtf: { value: 3.75 }, uDampTop: { value: -1e4 },
  uBlack: { value: 0 }, uFlick: { value: 1 }, uDetail: { value: 1 }, uStreak: { value: STREAK0 }, uLMK: { value: 1 }, uEmax: { value: 6 }, uTime: { value: 0 },
  uTorchPos: { value: new THREE.Vector3() }, uTorchDir: { value: new THREE.Vector3(0, 0, -1) }, uTorchCos: { value: Math.cos(0.5) }, uTorchOn: { value: 1 },
  uGrT: { value: new THREE.Vector3(1, 1, 1) }, uGrS: { value: 1 }, uGrC: { value: 1 },   // colour grade of the area you are in (index.html eases it)
  uWaterY: { value: -1e4 }, uRip: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0)) },
};
// colour grade, before tone mapping (scene-linear): saturation, tint, contrast about mid grey
const GRADE_U = 'uniform vec3 uGrT; uniform float uGrS, uGrC;';
const GRADE = `{ vec3 gc = max(gl_FragColor.rgb, vec3(0.0)); float gl = dot(gc, vec3(0.2126, 0.7152, 0.0722));
  gc = mix(vec3(gl), gc, uGrS) * uGrT; gl_FragColor.rgb = pow(gc / 0.18 + 1e-6, vec3(uGrC)) * 0.18; }
#include <tonemapping_fragment>`;
const grade = f => f.replace('#include <tonemapping_fragment>', GRADE);
const WARM = 'vec3(1.0, 0.93, 0.82)';                   // 1960s fluorescent / incandescent mix
const EMG = 'vec3(1.0, 0.86, 0.62)';                    // battery lamps: warmer, yellowish

// Level material: vertex colour x finish texture, baked light from the lightmap (or the per-vertex bake), the torch as
// the only real-time light, lamps glow (off in a blackout), emergency lamps glow in a blackout. Caustics on flooded floors
// inside the torch cone.
const LDIR0 = (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 128]), 1, 1); t.needsUpdate = true; return t; })();   // no direction: straight on
// ZC_LITE (Quest / mobile, GRAPHICS_PLAN.md phase 3): the same look with fewer shader instructions: one bilinear
// lightmap tap instead of the 4-tap cubic, single-octave noise instead of 3, no close-up detail normals.
export const GFXOPT = { lite: false, aniso: 8, hd: false };   // hd: 1024 px finishes (PC)   // aniso: 4 on Quest / mobile (8x on the triplanar arrays measured ~35 % of the frame in SwiftShader)
export function levelMaterial(lm, sign, ldir = null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  if (GFXOPT.lite) m.defines = { ZC_LITE: '' };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, LOOK, PROBE, MIRROR, { uLM: { value: lm }, uSign: { value: sign }, uLD: { value: ldir || LDIR0 } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aLay; attribute vec2 aLM; attribute vec4 aLMR; attribute vec3 aVL; attribute vec2 aSU; attribute vec2 aLP; attribute vec4 aE;
varying vec2 vLP; flat varying vec4 vE;
flat varying int vLay; varying vec2 vLM; flat varying vec4 vLMR; varying vec3 vVL; varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vSU;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vLP = aLP; vE = aE; vLay = int(aLay + 0.5); vLM = aLM; vLMR = aLMR; vVL = aVL; vSU = aSU; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = grade(probeFrag(sh.fragmentShader))
      .replace('#include <common>', `#include <common>
${GRADE_U}
uniform highp sampler2DArray uTexA, uTexN, uTexO; uniform sampler2D uStreak; uniform sampler2D uLM, uSign, uLD, uRefl; uniform mat4 uReflVP; uniform float uReflOn, uReflY; uniform float uScale[13]; uniform float uMetal[13]; uniform float uPoro[13];
uniform float uBlack, uFlick, uLMK, uEmax, uTime, uTorchCos, uTorchOn, uWaterY, uLevel0, uFtf, uDampTop, uDetail; uniform vec3 uTorchPos, uTorchDir;
flat varying int vLay; varying vec2 vLM; flat varying vec4 vLMR; varying vec3 vVL; varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vSU;
varying vec2 vLP; flat varying vec4 vE;
float zcCaustic(vec2 p, float t) {
  vec2 q = p * 3.1; float c = 0.0;
  for (int i = 0; i < 3; i++) { q = vec2(q.x + sin(q.y * 1.7 + t * 0.9) * 0.6, q.y + sin(q.x * 1.3 - t * 0.7) * 0.6); c += 1.0 / (1.0 + 30.0 * abs(sin(q.x) * sin(q.y))); q *= 1.6; }
  return c * 0.5;
}
float zcH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float zcN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(zcH(i), zcH(i + vec2(1, 0)), f.x), mix(zcH(i + vec2(0, 1)), zcH(i + vec2(1, 1)), f.x), f.y); }
#ifdef ZC_LITE
float zcF(vec2 p) { return zcN(p); }
#else
float zcF(vec2 p) { return zcN(p) * 0.55 + zcN(p * 2.07 + 17.3) * 0.3 + zcN(p * 4.31 + 5.1) * 0.15; }
#endif
// lightmap: cubic B-spline from 4 bilinear taps, each kept inside this quad's rect + its 1-texel border (no texel steps)
vec4 zcCubic(float v) { vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v; vec4 s = n * n * n; float x = s.x, y = s.y - 4.0 * s.x, z = s.z - 4.0 * s.y + 6.0 * s.x; return vec4(x, y, z, 6.0 - x - y - z) / 6.0; }
vec4 zcLM(vec2 uv, vec4 r) {
#ifdef ZC_LITE
  vec2 hs = 0.5 / vec2(textureSize(uLM, 0)); return texture2D(uLM, clamp(uv, r.xy - hs, r.zw + hs));
#endif
  vec2 sz = vec2(textureSize(uLM, 0)), st = uv * sz - 0.5, f = fract(st); st -= f;
  vec4 xc = zcCubic(f.x), yc = zcCubic(f.y), c = st.xxyy + vec2(-0.5, 1.5).xyxy, s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = c + vec4(xc.yw, yc.yw) / s;
  o = clamp(o, r.xxyy * sz.xxyy + vec4(-0.5, -0.5, -0.5, -0.5), r.zzww * sz.xxyy + vec4(0.5)); o /= sz.xxyy;
  vec4 a0 = texture2D(uLM, o.xz), a1 = texture2D(uLM, o.yz), a2 = texture2D(uLM, o.xw), a3 = texture2D(uLM, o.yw);
  float sx = s.x / (s.x + s.y), sy = s.z / (s.z + s.w);
  return mix(mix(a3, a2, sx), mix(a1, a0, sx), sy);
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
zcPW = vWPos;
// ---- finishes: triplanar (sharp blend: axis-aligned faces read one plane, slopes blend, nothing stretches)
vec3 zN = normalize(vWNrm), zab = abs(zN);
vec3 zbw = pow(zab, vec3(8.0)); zbw /= dot(zbw, vec3(1.0));
vec3 zsg3 = vec3(zN.x < 0.0 ? -1.0 : 1.0, zN.y < 0.0 ? -1.0 : 1.0, zN.z < 0.0 ? -1.0 : 1.0);
float zL = vLay == 12 ? 10.0 : float(min(vLay, 9)), zLy = vLay == 7 ? 1.0 : zL, zsc = 1.0 / uScale[vLay];   // raw concrete faces up: no form-board lines
vec2 zux = vec2(vWPos.z * zsg3.x, vWPos.y) * zsc, zuy = vec2(vWPos.x * zsg3.y, vWPos.z) * zsc, zuz = vec2(-vWPos.x * zsg3.z, vWPos.y) * zsc;
vec2 zdxX = dFdx(zux), zdyX = dFdy(zux), zdxY = dFdx(zuy), zdyY = dFdy(zuy), zdxZ = dFdx(zuz), zdyZ = dFdy(zuz);
vec3 zalb = vec3(0.0), zorm = vec3(0.0), zwn = vec3(0.0);
#ifndef ZC_LITE
// parallax (height in ORM.b, 0.5 = the surface): each plane's uv moves along the view by the depth at that texel, two
// refinement steps; real relief depth per finish (ZPD, metres), faded out past ~9 m and at grazing angles
const float ZPD[13] = float[13](0.006, 0.009, 0.005, 0.0015, 0.0, 0.0, 0.002, 0.016, 0.0, 0.0, 0.0, 0.0, 0.0);
vec3 zV = normalize(cameraPosition - vWPos);
float zpd = ZPD[vLay] * zsc * (1.0 - smoothstep(5.0, 9.0, length(cameraPosition - vWPos)));
if (zpd > 0.0) {
  if (zbw.x > 0.004) { vec2 o = -vec2(zV.z * zsg3.x, zV.y) / max(abs(zV.x), 0.35);
    float h = textureGrad(uTexO, vec3(zux, zL), zdxX, zdyX).b; h = textureGrad(uTexO, vec3(zux + o * (0.5 - h) * zpd, zL), zdxX, zdyX).b; zux += o * (0.5 - h) * zpd; }
  if (zbw.y > 0.004) { vec2 o = -vec2(zV.x * zsg3.y, zV.z) / max(abs(zV.y), 0.35);
    float h = textureGrad(uTexO, vec3(zuy, zLy), zdxY, zdyY).b; h = textureGrad(uTexO, vec3(zuy + o * (0.5 - h) * zpd, zLy), zdxY, zdyY).b; zuy += o * (0.5 - h) * zpd; }
  if (zbw.z > 0.004) { vec2 o = -vec2(-zV.x * zsg3.z, zV.y) / max(abs(zV.z), 0.35);
    float h = textureGrad(uTexO, vec3(zuz, zL), zdxZ, zdyZ).b; h = textureGrad(uTexO, vec3(zuz + o * (0.5 - h) * zpd, zL), zdxZ, zdyZ).b; zuz += o * (0.5 - h) * zpd; }
}
#endif
if (zbw.x > 0.004) { vec3 tn = textureGrad(uTexN, vec3(zux, zL), zdxX, zdyX).xyz * 2.0 - 1.0; tn.x *= zsg3.x;
  zalb += textureGrad(uTexA, vec3(zux, zL), zdxX, zdyX).rgb * zbw.x; zorm += textureGrad(uTexO, vec3(zux, zL), zdxX, zdyX).rgb * zbw.x;
  tn = vec3(tn.xy + zN.zy, abs(tn.z) * zN.x); zwn += tn.zyx * zbw.x; }
if (zbw.y > 0.004) { vec3 tn = textureGrad(uTexN, vec3(zuy, zLy), zdxY, zdyY).xyz * 2.0 - 1.0; tn.x *= zsg3.y;
  zalb += textureGrad(uTexA, vec3(zuy, zLy), zdxY, zdyY).rgb * zbw.y; zorm += textureGrad(uTexO, vec3(zuy, zLy), zdxY, zdyY).rgb * zbw.y;
  tn = vec3(tn.xy + zN.xz, abs(tn.z) * zN.y); zwn += tn.xzy * zbw.y; }
if (zbw.z > 0.004) { vec3 tn = textureGrad(uTexN, vec3(zuz, zL), zdxZ, zdyZ).xyz * 2.0 - 1.0; tn.x *= -zsg3.z;
  zalb += textureGrad(uTexA, vec3(zuz, zL), zdxZ, zdyZ).rgb * zbw.z; zorm += textureGrad(uTexO, vec3(zuz, zL), zdxZ, zdyZ).rgb * zbw.z;
  tn = vec3(tn.xy + zN.xy, abs(tn.z) * zN.z); zwn += tn.xyz * zbw.z; }
zwn = normalize(zwn);
float zpo = uPoro[vLay], zlhp = mod(vWPos.y - uLevel0, uFtf);
// large-scale mottle so the scan's repeat does not show across a long corridor
float zmac = zcF(vWPos.xz * 0.23 + vWPos.y * 0.17) - 0.5;
diffuseColor.rgb *= zalb * 2.0 * (1.0 + zmac * 0.16 * zpo);
float zchip = 0.0;
if (vLay == 12) {                                                            // worn safety paint: chipped to steel (or concrete on floors), rust round the chips
  zchip = smoothstep(0.3, 0.7, zorm.b); float rr = smoothstep(0.06, 0.3, zorm.b) * (1.0 - zchip);
  vec3 vc = max(vColor, vec3(0.04)), bare = (zN.y > 0.6 ? vec3(0.27, 0.26, 0.24) : vec3(0.36, 0.36, 0.35)) * zalb * 2.0;
  diffuseColor.rgb = mix(diffuseColor.rgb, bare / vc, zchip);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.1, 0.05) / vc, rr * 0.45);
  diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(0.0, 0.9, zlhp);              // grime low down
}
// ---- wetness, all in world space: the basement is damp throughout, the floors above have leaks
float zlh = mod(vWPos.y - uLevel0, uFtf);                                    // height over this level's floor
bool zbase = vWPos.y < uDampTop;
float zleak = zcF(vWPos.xz * 0.16 + 3.7);                                    // leak patches ~5 m across
float zwet = zbase ? 0.42 : 0.0, zpud = 0.0, zsalt = 0.0, zstain = 0.0;
if (zN.y > 0.6) {                                                            // floors: puddles in dips and cracks
  float t = zbase ? 0.5 : 0.6, v = zleak + (0.5 - zorm.b) * 0.12 + (zcN(vWPos.xz * 1.6) - 0.5) * 0.08;
  zpud = smoothstep(t + 0.03, t + 0.06, v); zwet = max(zwet, smoothstep(t - 0.06, t + 0.03, v)); zwet = max(zwet, zpud);
} else if (zN.y < -0.6) {                                                    // ceilings: damp patches with a stain ring
  float v = zleak * 0.75 + zcF(vWPos.xz * 0.9) * 0.25, t = zbase ? 0.52 : 0.62;
  zwet = max(zwet, smoothstep(t, t + 0.06, v) * 0.8); zstain = smoothstep(t - 0.05, t, v) * (1.0 - smoothstep(t + 0.01, t + 0.05, v));
} else {                                                                     // walls: streaks from the ceiling, rising damp
  float al = dot(vWPos.xz, vec2(-zN.z, zN.x));
  // water runs: a photographed streak pattern (one fetch; channel by 1.7 m stretch of wall), only where the leak source is wet
  vec3 stx = texture(uStreak, vec2(al * 0.24, (zlh - uFtf) * 0.2)).rgb; float sel = zcN(vec2(al * 0.6, 4.2));
  float run = sel < 0.33 ? stx.r : (sel < 0.66 ? stx.g : stx.b);
  float src = zcF(vec2(al * 0.35, vWPos.y * 0.05) + 9.1);
  float streak = smoothstep(0.05, 0.3, run) * smoothstep(zbase ? 0.3 : 0.42, zbase ? 0.45 : 0.58, src) * (0.35 + 0.65 * smoothstep(0.4, 2.4, zlh));
  float rise = 1.0 - smoothstep(0.06, (zbase ? 1.15 : 0.22) + zcN(vec2(al * 1.3, 2.0)) * (zbase ? 0.6 : 0.3), zlh);
  zwet = max(zwet, max(streak * 0.85, rise * (zbase ? 0.85 : 0.6 * smoothstep(0.35, 0.6, zleak))));
  zsalt = smoothstep(0.04, 0.12, run) * (1.0 - smoothstep(0.12, 0.3, run)) * smoothstep(0.42, 0.58, src) + rise * (1.0 - rise) * 1.6;   // salt bloom at the run edges
}
if (vWPos.y < uWaterY + 0.08 && vWPos.y > uWaterY - 1.2 && abs(zN.y) < 0.5) {   // flooded walls: soaked below, tide mark above
  float zw = vWPos.y - uWaterY;
  if (zw < 0.0) zwet = 1.0; else { zwet = max(zwet, 1.0 - smoothstep(0.0, 0.45, zw)); diffuseColor.rgb *= mix(vec3(0.62, 0.56, 0.45), vec3(1.0), smoothstep(0.0, 0.07, zw)); }
}
zwet = clamp(zwet, 0.0, 1.0);
diffuseColor.rgb *= mix(1.0, 0.42 + 0.5 * (1.0 - zpo), zwet * max(zpo, 0.25));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.76, 0.72) * (0.7 + 0.3 * zcN(vWPos.xz * 9.0 + vWPos.y * 9.0)), clamp(zsalt, 0.0, 1.0) * zpo * 0.35);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.62, 0.48), zstain * zpo);
vec4 zsg = vec4(0.0);
if (vLay == 10 || vLay == 11) { zsg = texture2D(uSign, vSU); if (vLay == 10) { if (zsg.a < 0.35) discard; diffuseColor.rgb = zsg.rgb; } else diffuseColor.rgb = zsg.rgb; zwet = 0.0; zpud = 0.0; zorm = vec3(1.0, vLay == 10 ? 0.8 : 0.3, 0.5); zwn = zN; }
vec4 zlm = vLM.x >= 0.0 ? zcLM(vLM, vLMR) : vec4(vVL, 1.0);
float zao = zlm.b;
// ---- grime where dirt really collects (no decals: the baked AO knows the corners, under things, along the walls),
// a dark band at the foot of walls, and dust settled on ledges, duct tops and capitals (faces up, off the floor)
float zgrime = 0.0;
if (vLay != 10 && vLay != 11 && vLay != 8 && vLay != 9) {
  float gn = zcF(vWPos.xz * 1.7 + vWPos.y * 2.3), gn2 = zcN(vWPos.xz * 7.0 + vWPos.y * 5.0);
  zgrime = smoothstep(0.92, 0.45, zao) * (0.55 + 0.45 * gn);                  // corners, under things, inside recesses
  if (abs(zN.y) < 0.5) zgrime = max(zgrime, (1.0 - smoothstep(0.02, 0.12 + 0.22 * gn, zlh)) * 0.8);   // kick marks and mop line at the wall foot
  if (zN.y > 0.6 && zlh < 0.05) zgrime = max(zgrime, smoothstep(0.95, 0.6, zao) * 0.6 * gn);         // floor dirt drifts along the walls
  zgrime *= 0.7 + 0.3 * gn2;
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.56, 0.5), clamp(zgrime, 0.0, 1.0) * (1.0 - zpud));
  if (zN.y > 0.6 && zlh > 0.35 && zlh < uFtf - 0.6) {                        // dust on ledges
    float du = smoothstep(0.3, 0.7, zcF(vWPos.xz * 3.1 + 1.3)) * 0.55 * (1.0 - zwet);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.48, 0.45) / max(vColor, vec3(0.05)), du); zgrime = max(zgrime, du);
  }
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(min(1.0, zorm.g + zgrime * 0.25), mix(0.32, 0.05, zpud), zwet * (0.55 + 0.45 * max(zpo, 0.3)));`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(uMetal[vLay], 0.75, zchip);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ // detail within reach: the same scan at 7x its scale, faded in under ~2 m (pores, grit, brush marks where you look closely)
  float zdd = length(vWPos - cameraPosition), zdk = (1.0 - smoothstep(0.8, 2.2, zdd)) * uDetail;   // uDetail: graphics manager (zc-gfx.mjs)
#ifdef ZC_LITE
  zdk = 0.0;
#endif
  if (zdk > 0.01 && vLay != 10 && vLay != 11) {
    vec2 duv = (zbw.y > 0.5 ? zuy : (zbw.x > zbw.z ? zux : zuz)) * 7.0;
    vec3 dn = texture(uTexN, vec3(duv, zbw.y > 0.5 ? zLy : zL)).xyz * 2.0 - 1.0;
    vec3 ta = zbw.y > 0.5 ? vec3(1, 0, 0) : (zbw.x > zbw.z ? vec3(0, 0, 1) : vec3(1, 0, 0)), tb = zbw.y > 0.5 ? vec3(0, 0, 1) : vec3(0, 1, 0);
    zwn = normalize(zwn + (ta * dn.x + tb * dn.y) * 0.35 * zdk * (1.0 - zpud));
  }
}
vec3 zns = normalize(mix(zwn, zN, max(zpud, zwet * 0.5)));
{ // rounded box edges (shader bevel): the face's edges shared with another face bend the normal over the last R metres
  vec3 dpx = dFdx(vWPos), dpy = dFdy(vWPos); vec2 dsx = dFdx(vLP), dsy = dFdy(vLP);
  float det = dsx.x * dsy.y - dsx.y * dsy.x;
  if (vE.w > 0.0 && abs(det) > 1e-12) {
    vec3 Ts = normalize((dpx * dsy.y - dpy * dsx.y) / det), Tt = normalize((dpy * dsx.x - dpx * dsy.x) / det);
    float R = vE.w, px = max(length(dpx), length(dpy)), k = smoothstep(0.8, 2.2, R / max(px, 1e-5));
    int m = int(vE.x + 0.5); vec3 b = vec3(0.0);
    float d0 = vLP.x * vE.y, d1 = (1.0 - vLP.x) * vE.y, d2 = vLP.y * vE.z, d3 = (1.0 - vLP.y) * vE.z;
    if ((m & 1) != 0) b -= Ts * tan(0.78 * pow(max(1.0 - d0 / R, 0.0), 2.0));
    if ((m & 2) != 0) b += Ts * tan(0.78 * pow(max(1.0 - d1 / R, 0.0), 2.0));
    if ((m & 4) != 0) b -= Tt * tan(0.78 * pow(max(1.0 - d2 / R, 0.0), 2.0));
    if ((m & 8) != 0) b += Tt * tan(0.78 * pow(max(1.0 - d3 / R, 0.0), 2.0));
    zns = normalize(zns + b * k);
  }
}
normal = normalize(mat3(viewMatrix) * zns);
{ vec3 zfw = fwidth(zns); roughnessFactor = max(roughnessFactor, min(0.6, sqrt(dot(zfw, zfw)) * 0.9)); }   // specular anti-aliasing: no sparkle where the normal changes within a pixel`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (vLay == 8) totalEmissiveRadiance = vColor * 4.0 * (1.0 - uBlack) * uFlick;
if (vLay == 9) totalEmissiveRadiance = vColor * ${EMG} * 2.5 * uBlack;
if (vLay == 11) totalEmissiveRadiance = zsg.rgb * zsg.rgb * 1.1;                       // exit signs: battery backed, always lit
if (vWPos.y < uWaterY - 0.03 && uTorchOn > 0.5 && vWNrm.y > 0.7) {
  vec3 zd = vWPos - uTorchPos; float zl = length(zd), zc = dot(zd / zl, uTorchDir);
  float cone = smoothstep(uTorchCos, uTorchCos + 0.06, zc);
  totalEmissiveRadiance += vec3(0.55, 0.85, 0.95) * zcCaustic(vWPos.xz, uTime) * cone * 1.6 / (1.0 + zl * zl * 0.25) * diffuseColor.rgb;
}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
{ float zn = zlm.r * zlm.r * uEmax, zb = zlm.g * zlm.g * uEmax;
  if (vLM.x >= 0.0) {                                                        // directional lightmap: bumps and bevels answer the baked light
    vec2 luv = clamp(vLM, vLMR.xy - 0.5 / vec2(textureSize(uLD, 0)), vLMR.zw + 0.5 / vec2(textureSize(uLD, 0)));
    vec4 ld = texture2D(uLD, luv) * 2.0 - 1.0;
    vec3 zgn = normalize(vWNrm); vec3 zda = abs(zgn);
    vec3 ta, tb; if (zda.x >= zda.y && zda.x >= zda.z) { ta = vec3(0, 0, 1); tb = vec3(0, 1, 0); } else if (zda.y >= zda.z) { ta = vec3(1, 0, 0); tb = vec3(0, 0, 1); } else { ta = vec3(1, 0, 0); tb = vec3(0, 1, 0); }
    vec3 dN = ta * ld.x + tb * ld.y, dB = ta * ld.z + tb * ld.w;
    dN += zgn * sqrt(max(0.0, 1.0 - dot(dN, dN))); dB += zgn * sqrt(max(0.0, 1.0 - dot(dB, dB)));
    zn *= clamp(max(dot(zns, dN), 0.0) / max(dot(zgn, dN), 0.2), 0.25, 1.75);
    zb *= clamp(max(dot(zns, dB), 0.0) / max(dot(zgn, dB), 0.2), 0.25, 1.75);
  }
  irradiance = (zn * uFlick * (1.0 - uBlack) * ${WARM} + zb * uBlack * ${EMG}) * uLMK * mix(1.0, zorm.r, 0.75) + vec3(0.003);
  vec3 zfake = irradiance * (0.06 + 0.14 * zwet + 0.7 * zpud) * mix(1.0, zao, 0.5);   // no probe yet: a guess at the room's light
  radiance = mix(zfake, radiance * zcSO(zao * mix(1.0, zorm.r, 0.5), normal, geometryViewDir, material.roughness), uPrK);
  if (uReflOn > 0.5 && zN.y > 0.6 && abs(vWPos.y - uReflY) < 0.06) {       // PC: the floor's planar reflection where it is smooth or wet
    vec4 rc = uReflVP * vec4(vWPos + vec3(zns.x, 0.0, zns.z) * 0.06, 1.0);
    vec2 ruv = rc.xy / rc.w * 0.5 + 0.5;
    float sm = (1.0 - smoothstep(0.08, 0.42, material.roughness)) * smoothstep(0.0, 0.05, min(min(ruv.x, 1.0 - ruv.x), min(ruv.y, 1.0 - ruv.y)));
    if (rc.w > 0.0 && sm > 0.0) radiance = mix(radiance, texture2D(uRefl, ruv).rgb * zcSO(zao, normal, geometryViewDir, material.roughness), sm);
  } }   // the room itself, from the probe`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.directDiffuse *= mix(1.0, zao, 0.6) * mix(1.0, zorm.r, 0.6); reflectedLight.directSpecular *= zao;`);
  };
  m.customProgramCacheKey = () => 'zc-level-10' + (GFXOPT.lite ? 'L' : '');
  return m;
}

// Basement water: clear, still, under knee height. Floor's baked light (same lightmap texel) gives its brightness, the
// torch adds a hot highlight, fresnel sets how much you see through, small waves + footstep rings bend the normal.
export function waterMaterial(lm) {
  const u = Object.assign({}, LOOK, { uLM: { value: lm } });
  return new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `attribute vec2 aLM; varying vec2 vLM; varying vec3 vW;
void main() { vLM = aLM; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${GRADE_U}
uniform sampler2D uLM; uniform float uBlack, uFlick, uLMK, uEmax, uTime, uTorchCos, uTorchOn; uniform vec3 uTorchPos, uTorchDir; uniform vec4 uRip[8];
varying vec2 vLM; varying vec3 vW;
void main() {
  vec2 p = vW.xz; vec2 g = vec2(0.0);
  g += vec2(cos(p.x * 2.3 + uTime * 0.7), 0.0) * 0.012 + vec2(0.0, cos(p.y * 1.9 - uTime * 0.6)) * 0.012;
  g += vec2(cos((p.x + p.y) * 5.1 + uTime * 1.3)) * 0.006;
  for (int i = 0; i < 8; i++) {
    vec4 r = uRip[i]; float age = uTime - r.z; if (age < 0.0 || age > 3.0) continue;
    vec2 d = p - r.xy; float dl = length(d) + 1e-4, front = age * 0.55;
    float env = exp(-pow((dl - front) * 7.0, 2.0)) * exp(-age * 1.4) * r.w;
    g += d / dl * cos(dl * 38.0 - age * 14.0) * env * 0.5;
  }
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(cameraPosition - vW);
  float fr = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec4 c = texture2D(uLM, vLM); float e = (c.r * c.r * (1.0 - uBlack) * uFlick + c.g * c.g * uBlack) * uEmax * uLMK;
  vec3 tl = uTorchPos - vW; float td = length(tl); tl /= td;
  float cone = smoothstep(uTorchCos, uTorchCos + 0.06, dot(-tl, uTorchDir)) * uTorchOn;
  float spec = pow(max(dot(n, normalize(tl + v)), 0.0), 220.0) * cone * 22.0 / (1.0 + td * td * 0.3);
  vec3 body = vec3(0.05, 0.11, 0.12) * e * 0.35 * mix(1.0, c.b, 0.4);
  vec3 col = body + vec3(0.62, 0.7, 0.74) * (e * 0.22 * fr + spec);
  float a = clamp(0.22 + 0.7 * fr + (1.0 - c.b) * 0.08 + spec, 0.0, 0.95);
  gl_FragColor = vec4(col, a);
  ${GRADE}
  #include <colorspace_fragment>
}`,
  });
}

// Door leaves and their hardware (unit boxes, instanced): baked light per leaf (instance attribute aLeaf = normal,
// blackout irradiance; x < 0 = not baked) and a scan finish box-mapped in the part's own frame, in metres (layer).
export function leafHook(mat, layer = 5) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, PROBE, { uGrT: LOOK.uGrT, uGrS: LOOK.uGrS, uGrC: LOOK.uGrC, uBlack: LOOK.uBlack, uFlick: LOOK.uFlick, uLMK: LOOK.uLMK, uTexA: LOOK.uTexA, uTexN: LOOK.uTexN, uTexO: LOOK.uTexO, uScale: LOOK.uScale });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLeaf; varying vec2 vLeaf; varying vec3 vFP; flat varying int vFA; varying vec3 vFT, vFB; varying vec3 vZW;').replace('#include <worldpos_vertex>', ZW_V)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vLeaf = aLeaf;
{ mat4 im = mat4(1.0);
#ifdef USE_INSTANCING
  im = instanceMatrix;
#endif
  vec3 sc = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz)); vFP = position * sc;
  vec3 an = abs(normal); vFA = an.x > 0.5 ? 0 : (an.y > 0.5 ? 1 : 2);
  vec3 t = vFA == 0 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), b = vFA == 1 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
  mat3 mv = mat3(modelViewMatrix) * mat3(im); vFT = normalize(mv * t); vFB = normalize(mv * b); }`);
    sh.fragmentShader = grade(probeFrag(sh.fragmentShader)).replace('#include <common>', `#include <common>
${GRADE_U}
uniform float uBlack, uFlick, uLMK; uniform float uScale[13]; uniform highp sampler2DArray uTexA, uTexN, uTexO;
varying vec2 vLeaf; varying vec3 vFP; flat varying int vFA; varying vec3 vFT, vFB; varying vec3 vZW;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
zcPW = vZW;
vec2 fuv = (vFA == 0 ? vFP.zy : (vFA == 1 ? vFP.xz : vFP.xy)) / uScale[${layer}];
vec3 fA = texture(uTexA, vec3(fuv, ${layer}.0)).rgb, fN = texture(uTexN, vec3(fuv, ${layer}.0)).xyz * 2.0 - 1.0, fO = texture(uTexO, vec3(fuv, ${layer}.0)).rgb;
diffuseColor.rgb *= fA * 2.0;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, fO.g, 0.7);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(vFT * fN.x + vFB * fN.y + normal * fN.z);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
if (vLeaf.x >= 0.0) irradiance = (vLeaf.x * uFlick * (1.0 - uBlack) * ${WARM} + vLeaf.y * uBlack * ${EMG}) * uLMK * mix(1.0, fO.r, 0.7) + vec3(0.003);
radiance *= uPrK * zcSO(fO.r, normal, geometryViewDir, material.roughness);`);
  };
  mat.customProgramCacheKey = () => 'zc-leaf-3-' + layer;
}
// Baked models (lv.props, e.g. CQC's extinguisher): their own atlas material, lit by the bake at a point in front of each
// (instance attribute aPL = normal, blackout irradiance).
export function propHook(mat) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, PROBE, { uGrT: LOOK.uGrT, uGrS: LOOK.uGrS, uGrC: LOOK.uGrC, uBlack: LOOK.uBlack, uFlick: LOOK.uFlick, uLMK: LOOK.uLMK });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aPL; varying vec2 vPL; varying vec3 vZW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPL = aPL;').replace('#include <worldpos_vertex>', ZW_V);
    sh.fragmentShader = grade(probeFrag(sh.fragmentShader)).replace('#include <common>', '#include <common>\n' + GRADE_U + '\nuniform float uBlack, uFlick, uLMK; varying vec2 vPL; varying vec3 vZW;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nzcPW = vZW;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
irradiance = (vPL.x * uFlick * (1.0 - uBlack) * ${WARM} + vPL.y * uBlack * ${EMG}) * uLMK + vec3(0.003);
radiance = mix(irradiance * mix(0.12, 0.7, metalnessFactor), radiance, uPrK);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance *= (1.0 - uBlack) * uFlick;`);   // glowing parts (fluorescent tubes): off in a blackout, flicker with the mains
  };
  mat.customProgramCacheKey = () => 'zc-prop-3';
}
export { LAY };
