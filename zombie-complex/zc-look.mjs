// Phase 3 look: finish textures (one texture-array slice per finish, generated here, no image files), the shared
// level material that reads the baked lightmap (normal / blackout), the water material and the door-leaf light hook.
import * as THREE from 'three';
import { LAY } from './zc-build.mjs';

// ---------------------------------------------------------------- tileable noise
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y, p, s) {                           // value noise, period p
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const m = v => ((v % p) + p) % p, a = hash(m(xi), m(yi), s), b = hash(m(xi + 1), m(yi), s), c = hash(m(xi), m(yi + 1), s), d = hash(m(xi + 1), m(yi + 1), s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, p, oct, s) { let v = 0, a = 0.5, f = 1, n = 0; for (let o = 0; o < oct; o++) { v += vnoise(x * f, y * f, p * f, s + o) * a; n += a; a *= 0.5; f *= 2; } return v / n; }

const S = 256;                                          // texels per slice
// Each generator returns [r, g, b, rough] for a texel (u, v in texels). Colour is a grey-ish detail map (tinted by the
// vertex colour in the shader), normalised later to a mean of 0.5.
const GEN = [
  /* paint: painted concrete, roller stipple, faint patching */ (u, v) => {
    const m = fbm(u / 64, v / 64, 4, 4, 1), g = vnoise(u / 2.2, v / 2.2, S / 2.2, 9);
    const k = 0.5 + (m - 0.5) * 0.09 + (g - 0.5) * 0.035; return [k, k, k * 0.99, 0.74 + (m - 0.5) * 0.12];
  },
  /* ceiling: board-formed concrete, painted: plank joints every 0.6 m */ (u, v) => {
    const m = fbm(u / 48, v / 48, 256 / 48, 4, 2), j = v % 77 < 1.6 ? 0.8 : 1, g = vnoise(u / 3, v / 3, S / 3, 5);
    const k = (0.5 + (m - 0.5) * 0.12 + (g - 0.5) * 0.03) * j; return [k, k, k, 0.86];
  },
  /* sealed concrete floor: stains, aggregate, cracks, glossy worn lanes */ (u, v) => {
    const st = fbm(u / 96, v / 96, 256 / 96, 4, 3), ag = vnoise(u / 1.3, v / 1.3, S / 1.3, 7), cr = Math.abs(fbm(u / 40, v / 40, 256 / 40, 3, 11) - 0.5);
    const cm = fbm(u / 70, v / 70, 256 / 70, 2, 19);   // cracks only in some areas, hairline
    let k = 0.5 + (st - 0.5) * 0.22 + (ag > 0.82 ? 0.05 : ag < 0.1 ? -0.04 : 0); if (cr < 0.0045 && cm > 0.55) k *= 0.86;
    return [k, k * 0.985, k * 0.96, 0.34 + st * 0.4];
  },
  /* vinyl tile, 12 in (0.305 m): two tiles per side of the slice, chips, joints */ (u, v) => {
    const tx = Math.floor(u / 128), ty = Math.floor(v / 128), tone = (hash(tx, ty, 21) - 0.5) * 0.06, ch = vnoise(u / 1.6, v / 1.6, S / 1.6, 13);
    const jt = u % 128 < 1.2 || v % 128 < 1.2 ? 0.62 : 1, sp = ch > 0.86 ? 0.1 : ch < 0.12 ? -0.09 : 0, sc = fbm(u / 30, v / 30, 256 / 30, 2, 17);
    const k = (0.5 + tone + sp + (sc - 0.5) * 0.05) * jt; return [k, k, k * 0.97, jt < 1 ? 0.8 : 0.4 + (sc - 0.5) * 0.15];
  },
  /* galvanised steel: spangle */ (u, v) => {
    const sp = vnoise(u / 9, v / 9, S / 9, 31), f = vnoise(u / 2, v / 2, S / 2, 33);
    const k = 0.5 + (sp - 0.5) * 0.22 + (f - 0.5) * 0.05; return [k, k, k * 1.01, 0.36 + (sp - 0.5) * 0.12];
  },
  /* painted steel: fine orange peel, scratches */ (u, v) => {
    const f = vnoise(u / 2.5, v / 2.5, S / 2.5, 41), s2 = Math.abs(vnoise(u / 60, v / 0.8, 256 / 60, 43) - 0.5) < 0.006 ? 1.25 : 1;
    const k = (0.5 + (f - 0.5) * 0.05) * s2; return [k, k, k, 0.46];
  },
  /* rubber */ (u, v) => { const k = 0.5 + (vnoise(u / 2, v / 2, S / 2, 51) - 0.5) * 0.08; return [k, k, k, 0.88]; },
  /* raw board-formed concrete: pour lines every 0.6 m, form-tie holes, mottle */ (u, v) => {
    const m = fbm(u / 40, v / 40, 256 / 40, 5, 61), ag = vnoise(u / 1.5, v / 1.5, S / 1.5, 63);
    let k = 0.5 + (m - 0.5) * 0.24 + (ag > 0.84 ? 0.05 : ag < 0.08 ? -0.07 : 0);
    if (Math.abs((v % 64) - 0.5) < 1.1) k *= 0.8;                                     // pour line
    const hx = (u % 128) - 64, hy = (v % 64) - 32; if (hx * hx + hy * hy < 2.2) k *= 0.72;   // form-tie hole (plugged)
    return [k, k * 0.99, k * 0.97, 0.88];
  },
  /* lamp diffuser */ () => [0.5, 0.5, 0.5, 0.5],
  /* emergency lamp lens */ () => [0.5, 0.5, 0.5, 0.4],
];
// metres per slice repeat and metalness per finish
const SCALE = [2.0, 2.4, 3.0, 0.61, 0.8, 1.0, 0.5, 2.4, 1, 1, 1, 1], METAL = [0, 0, 0, 0, 0.85, 0.3, 0, 0, 0, 0, 0, 0];

export function finishTextures() {
  const n = GEN.length, data = new Uint8Array(S * S * 4 * n);
  for (let l = 0; l < n; l++) {
    const f = new Float32Array(S * S * 4); let mr = 0, mg = 0, mb = 0;
    for (let v = 0; v < S; v++) for (let u = 0; u < S; u++) { const c = GEN[l](u, v), o = (v * S + u) * 4; f[o] = c[0]; f[o + 1] = c[1]; f[o + 2] = c[2]; f[o + 3] = c[3]; mr += c[0]; mg += c[1]; mb += c[2]; }
    const N = S * S, kr = 0.5 / (mr / N), kg = 0.5 / (mg / N), kb = 0.5 / (mb / N), base = l * S * S * 4;
    for (let i = 0; i < N; i++) { data[base + 4 * i] = Math.min(255, f[4 * i] * kr * 255); data[base + 4 * i + 1] = Math.min(255, f[4 * i + 1] * kg * 255); data[base + 4 * i + 2] = Math.min(255, f[4 * i + 2] * kb * 255); data[base + 4 * i + 3] = Math.min(255, f[4 * i + 3] * 255); }
  }
  const t = new THREE.DataArrayTexture(data, S, S, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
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
export const LOOK = {
  uTex: { value: null }, uScale: { value: SCALE }, uMetal: { value: METAL },
  uBlack: { value: 0 }, uFlick: { value: 1 }, uLMK: { value: 1 }, uEmax: { value: 6 }, uTime: { value: 0 },
  uTorchPos: { value: new THREE.Vector3() }, uTorchDir: { value: new THREE.Vector3(0, 0, -1) }, uTorchCos: { value: Math.cos(0.5) }, uTorchOn: { value: 1 },
  uWaterY: { value: -1e4 }, uRip: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -100, 0)) },
};
const WARM = 'vec3(1.0, 0.93, 0.82)';                   // 1960s fluorescent / incandescent mix
const EMG = 'vec3(1.0, 0.86, 0.62)';                    // battery lamps: warmer, yellowish

// Level material: vertex colour x finish texture, baked light from the lightmap (or the per-vertex bake), the torch as
// the only real-time light, lamps glow (off in a blackout), emergency lamps glow in a blackout. Caustics on flooded floors
// inside the torch cone.
export function levelMaterial(lm, sign) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, LOOK, { uLM: { value: lm }, uSign: { value: sign } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aLay; attribute vec2 aLM; attribute vec3 aVL; attribute vec2 aSU;
flat varying int vLay; varying vec2 vLM; varying vec3 vVL; varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vSU;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vLay = int(aLay + 0.5); vLM = aLM; vVL = aVL; vSU = aSU; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWNrm = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform highp sampler2DArray uTex; uniform sampler2D uLM, uSign; uniform float uScale[12]; uniform float uMetal[12];
uniform float uBlack, uFlick, uLMK, uEmax, uTime, uTorchCos, uTorchOn, uWaterY; uniform vec3 uTorchPos, uTorchDir;
flat varying int vLay; varying vec2 vLM; varying vec3 vVL; varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vSU;
float zcCaustic(vec2 p, float t) {
  vec2 q = p * 3.1; float c = 0.0;
  for (int i = 0; i < 3; i++) { q = vec2(q.x + sin(q.y * 1.7 + t * 0.9) * 0.6, q.y + sin(q.x * 1.3 - t * 0.7) * 0.6); c += 1.0 / (1.0 + 30.0 * abs(sin(q.x) * sin(q.y))); q *= 1.6; }
  return c * 0.5;
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec3 zan = abs(vWNrm); vec2 zuv = zan.y > max(zan.x, zan.z) ? vWPos.xz : (zan.x > zan.z ? vWPos.zy : vWPos.xy);
vec4 ztx = texture(uTex, vec3(zuv / uScale[vLay], float(min(vLay, 9))));
diffuseColor.rgb *= ztx.rgb * 2.0;
vec4 zsg = vec4(0.0);
if (vLay >= 10) { zsg = texture2D(uSign, vSU); if (vLay == 10) { if (zsg.a < 0.35) discard; diffuseColor.rgb = zsg.rgb; ztx.a = 0.8; } else { diffuseColor.rgb = zsg.rgb; ztx.a = 0.3; } }
vec4 zlm = vLM.x >= 0.0 ? texture2D(uLM, vLM) : vec4(vVL, 1.0);
float zao = zlm.b;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = ztx.a;
if (vWPos.y < uWaterY + 0.08 && vWPos.y > uWaterY - 1.2 && abs(vWNrm.y) < 0.5) {   // flooded walls: wet below the line, tide mark above
  float zw = vWPos.y - uWaterY;
  if (zw < 0.0) { diffuseColor.rgb *= 0.55; roughnessFactor *= 0.45; }
  else diffuseColor.rgb *= mix(vec3(0.62, 0.56, 0.45), vec3(1.0), smoothstep(0.0, 0.07, zw));
}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = uMetal[vLay];`)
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
  irradiance = (zn * uFlick * (1.0 - uBlack) * ${WARM} + zb * uBlack * ${EMG}) * uLMK + vec3(0.003); }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.directDiffuse *= mix(1.0, zao, 0.6); reflectedLight.directSpecular *= zao;`);
  };
  m.customProgramCacheKey = () => 'zc-level-2';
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
    fragmentShader: `uniform sampler2D uLM; uniform float uBlack, uFlick, uLMK, uEmax, uTime, uTorchCos, uTorchOn; uniform vec3 uTorchPos, uTorchDir; uniform vec4 uRip[8];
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
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

// Door leaves: baked light per leaf (instance attribute aLeaf = normal, blackout irradiance; x < 0 = not baked).
export function leafHook(mat) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uBlack: LOOK.uBlack, uFlick: LOOK.uFlick, uLMK: LOOK.uLMK });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aLeaf; varying vec2 vLeaf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLeaf = aLeaf;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBlack, uFlick, uLMK; varying vec2 vLeaf;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
if (vLeaf.x >= 0.0) irradiance = (vLeaf.x * uFlick * (1.0 - uBlack) * ${WARM} + vLeaf.y * uBlack * ${EMG}) * uLMK + vec3(0.003);`);
  };
  mat.customProgramCacheKey = () => 'zc-leaf-1';
}
export { LAY };
