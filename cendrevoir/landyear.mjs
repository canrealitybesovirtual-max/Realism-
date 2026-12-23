// Cendrevoir: the open land through the year. All of it is the 2 October picture until the calendar leaves that day.
// - The lawns, the grass blades, the weeds and the fields beyond the walls take the sward's colour (season.mjs SWARD):
//   washed-out in January, bright in late April, straw in a dry August. The blades are longest before the hay.
// - The valley's terrain: each quad knows what grows on it (worked out from its baked colour: pasture, maize, wheat,
//   wood, high pasture, vineyard) and follows that crop's year under the same baked haze. The vines: brown wood in rows
//   until late April, green from June, gold at the end of October.
// - The far woods, orchards and poplars: each tree its own few days early or late; bare crowns are see-through close to.
// - The quay trees' reflection in the canal thins and turns with the planes.
import { WOODC, POPLARC, WOODLEAF, VINEC, SWARD, colours, curve } from './season.mjs';
import { hexRGB } from './build.mjs';
const G0 = 0, one = keys => colours(keys.map(([x, w, c]) => [x, w, c, c]));
// what the fields do: 1 maize (its October colour is the ripe crop), 2 pasture (the sward), 3 winter wheat (October: stubble and plough), 4 woods seen as a carpet, 5 high pasture
export const FIELD = {
  1: one([[1, 1, 0x6c6450], [105, 1, 0x766a50], [140, 1, 0x7a7a50], [170, 1, 0x5f7a3c], [225, 1, 0x587238], [255, 0.7, 0x74783e], [275, 0, G0], [300, 0.8, 0x857650], [320, 1, 0x6c6450]]),
  3: one([[1, 1, 0x677048], [70, 1, 0x64783f], [110, 1, 0x5c8238], [150, 1, 0x73883f], [180, 1, 0xa3974e], [198, 1, 0xba9c58], [225, 0.9, 0xb2a068], [260, 0.4, 0x94845a], [275, 0, G0], [300, 0.8, 0x73664a], [330, 1, 0x687046]]),
  4: one([[1, 0.62, 0x5c5548], [95, 0.6, 0x635b48], [118, 0.65, 0x6d8248], [140, 0.6, 0x557040], [200, 0.5, 0x3e5838], [255, 0.35, 0x465a38], [275, 0, G0], [300, 0.55, 0x7a5c38], [325, 0.6, 0x645646]]),
  5: one([[1, 0.7, 0x8a8264], [110, 0.7, 0x8a8660], [150, 0.8, 0x7a8c50], [200, 0.7, 0x86905a], [245, 0.3, 0x918f62], [275, 0, G0], [330, 0.6, 0x8a8062]]),
};
const PAL = [['#7d7f4c', 1], ['#66784a', 2], ['#8a7e52', 3], ['#3d5240', 4], ['#34493a', 4], ['#4a5a3a', 4], ['#9c9672', 5], ['#8d8a6a', 5]];
const BLADE = curve([[1, 0.7], [75, 0.72], [105, 1.05], [140, 1.35], [170, 1.2], [200, 1], [275, 1], [330, 0.8]]);
const ORCHARD = curve([[96, 0], [103, 0.75], [114, 1], [124, 0.8], [132, 0]]);                                  // the orchards' white: cherry and pear first, then the apples
export const wrap = x => ((x - 1 + 730) % 365) + 1, H = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };

export function makeLandYear(THREE, o) {
  const { scene, M, GRASS, WEEDS, tex } = o, v3 = () => new THREE.Vector3(), fogC = [0, 0, 0];                 // (the far haze is worked out per pixel after this: tex.mjs)
  const U = { uSwA: { value: v3() }, uSwB: { value: v3() }, uSwK: { value: new THREE.Vector2(0, 0.5) }, uBl: { value: 1 }, uAl: { value: 1 }, uLd: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uVA: { value: v3() }, uVB: { value: v3() }, uVK: { value: new THREE.Vector2(0, 0.4) }, uFogC: { value: new THREE.Vector3(...fogC) }, uWl: { value: 1 } };
  const chain = (mat, key, vs, fs) => { if (!mat) return; const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? '' : mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => { if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r); Object.assign(sh.uniforms, U); sh.vertexShader = vs(sh.vertexShader); sh.fragmentShader = fs(sh.fragmentShader); };
    mat.customProgramCacheKey = () => k0 + '|' + key; mat.needsUpdate = true; };
  // the mean brightness (linear) of a painted texture: what the season's colour is set against
  const mean = t => { const c = t?.image, g = c?.getContext?.('2d', { willReadFrequently: true }); if (!g) return 0.12; const D = g.getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0;
    for (let i = 0; i < D.length; i += 28) if (D[i + 3] > 127) { const q = [D[i], D[i + 1], D[i + 2]].map(v => (v / 255) ** 2.2); s += q[0] * 0.2126 + q[1] * 0.7152 + q[2] * 0.0722; n++; } return s / Math.max(1, n); };
  const SWG = `uniform vec3 uSwA, uSwB; uniform vec2 uSwK; varying vec3 vLw;
    float swH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float swN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(swH(i), swH(i + vec2(1, 0)), f.x), mix(swH(i + vec2(0, 1)), swH(i + vec2(1, 1)), f.x), f.y); }
    vec3 sward(vec3 c, float m) { if (uSwK.x < 0.002) return c; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)) / m, n = swN(vLw.xz * 0.043) * 0.5 + swN(vLw.xz * 0.13 + 7.0) * 0.32 + swN(vLw.xz * 0.61 + 3.0) * 0.18;     // (patches at three sizes, with soft edges: no pattern from the tower)
      return mix(c, mix(uSwA, uSwB, smoothstep(0.22, 0.78, n + uSwK.y - 0.5)) * clamp(0.3 + 0.7 * l, 0.35, 1.8), uSwK.x); }`;
  const vsW = s => s.replace('#include <common>', '#include <common>\nvarying vec3 vLw;').replace('#include <project_vertex>', '#include <project_vertex>\nvLw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  for (const k of ['grass', 'far']) { const m = mean(tex[k]).toFixed(4); chain(M[k], 'land1' + m, vsW, s => s.replace('#include <common>', '#include <common>\n' + SWG).replace('#include <map_fragment>', `#include <map_fragment>\n diffuseColor.rgb = sward(diffuseColor.rgb, ${m});`)); }
  for (const G of [GRASS, o.GRASSOUT]) if (G) { const m = (mean(G.mesh.material.map) * (G === GRASS ? 0.7 : 0.68)).toFixed(4);
    chain(G.mesh.material, 'land1', s => vsW(s).replace('uniform float uTime;', 'uniform float uTime, uBl;').replace('sc = (0.55 + h2 * 0.75) * k', 'sc = (0.55 + h2 * 0.75) * k * uBl'),
      s => s.replace('#include <common>', '#include <common>\n' + SWG + '\nuniform vec4 uLd[6];').replace('/*sward*/', `diffuseColor.rgb = sward(diffuseColor.rgb, ${m});`).replace('/*straw*/', 'diffuseColor.rgb = mix(diffuseColor.rgb, uLd[3].rgb * 1.1, uLd[3].w);')); }

  // ---------------------------------------------------------------- the terrain: what each vertex is, and how much haze is baked over it
  const pal = PAL.map(([h, k]) => [hexRGB(h), k]);
  scene.traverse(m => { if (!m.isMesh || m.isInstancedMesh || (m.material !== M.hills && m.material !== M.vines) || !m.geometry.attributes.color) return;
    const c = m.geometry.attributes.color, n = c.count, K = new Float32Array(n), Z = new Float32Array(n), p = m.geometry.attributes.position, vines = m.material === M.vines;
    for (let i = 0; i < n; i++) { const r = [c.getX(i), c.getY(i), c.getZ(i)]; let best = 1e-6, bk = 0, bz = 0;
      if (vines) bk = 1;
      else for (const [q, k] of pal) { const e2 = (r[0] - q[0]) ** 2 + (r[1] - q[1]) ** 2 + (r[2] - q[2]) ** 2; if (e2 < best) { best = e2; bk = k; } }
      K[i] = bk; Z[i] = Math.min(0.9, bz); }
    m.geometry.setAttribute('aKd', new THREE.BufferAttribute(K, 1)); m.geometry.setAttribute('aHz', new THREE.BufferAttribute(Z, 1)); });
  const vsH = s => vsW(s).replace('#include <common>', '#include <common>\nattribute float aKd, aHz; flat varying float vKd; varying float vHz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKd = aKd; vHz = aHz;');
  const FSH = '#include <common>\nflat varying float vKd; varying float vHz; varying vec3 vLw; uniform vec3 uFogC; float lh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }';
  chain(M.hills, 'land1', vsH, s => s.replace('#include <common>', FSH + '\nuniform vec4 uLd[6];').replace('#include <color_fragment>', `#include <color_fragment>
    { vec4 L = uLd[int(vKd + 0.5)]; if (L.w > 0.001) { vec3 raw = (diffuseColor.rgb - uFogC * vHz) / (1.0 - vHz); raw = mix(raw, L.rgb * (0.88 + 0.24 * lh(floor(vLw.xz / vec2(74.0, 52.0)))), L.w); diffuseColor.rgb = raw * (1.0 - vHz) + uFogC * vHz; }
      if (abs(vKd - 4.0) < 0.5) diffuseColor.rgb *= vec3(0.44, 0.47, 0.44); }`));                 // the ground under the woods lies in their shade
  chain(M.vines, 'land1', vsH, s => s.replace('#include <common>', FSH + '\nuniform vec3 uVA, uVB; uniform vec2 uVK;')
    .replace('vec3 leaf = mix(vec3(1.06, 0.98, 0.72), vec3(1.12, 0.78, 0.55), step(0.82, fract(h * 7.31)));', 'vec3 leaf = mix(mix(vec3(1.06, 0.98, 0.72), vec3(1.12, 0.78, 0.55), step(0.82, fract(h * 7.31))), vec3(1.08), uVK.x);')      // (the October rows' gold belongs to October)
    .replace('#include <color_fragment>', `#include <color_fragment>
    if (uVK.x > 0.001) { vec3 raw = (diffuseColor.rgb - uFogC * vHz) / (1.0 - vHz); float ph = lh(floor(vLw.xz / vec2(58.0, 42.0)) + 7.0); raw = mix(raw, mix(uVA, uVB, step(1.0 - uVK.y, ph)) * (0.9 + 0.2 * fract(ph * 9.7)), uVK.x); diffuseColor.rgb = raw * (1.0 - vHz) + uFogC * vHz; }`));

  // ---------------------------------------------------------------- the trees of the valley
  const woods = []; scene.traverse(m => { if (m.isInstancedMesh && m.material === M.valley && m.userData.kind && m.userData.kind !== 'fir') woods.push(m); });
  for (const m of woods) { const g = m.geometry, n = g.attributes.position.count, A = new Float32Array(n); for (let i = 0; i < n; i++) A[i] = m.userData.kind === 'hedge' ? 0.35 : g.userData.trunk ? (i < g.userData.trunk ? 0 : 1) : m.userData.kind === 'tree' && g.attributes.position.getY(i) < 0.29 ? 0 : 1; g.setAttribute('aCr', new THREE.BufferAttribute(A, 1));
    m.userData.c0 = m.instanceColor.array.slice(); const mm = new THREE.Matrix4(); m.userData.orch = Float32Array.from({ length: m.count }, (_, i) => { m.getMatrixAt(i, mm); return m.userData.kind === 'tree' && Math.abs(Math.hypot(mm.elements[0], mm.elements[2]) - 2.6) < 1e-3 ? 1 : 0; }); }
  chain(M.valley, 'land1', s => vsW(s).replace('#include <common>', '#include <common>\nattribute float aCr; varying float vCr;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nvCr = aCr;\n#else\nvCr = 0.0;\n#endif'),
    s => s.replace('#include <common>', '#include <common>\nvarying float vCr; varying vec3 vLw; uniform float uWl, uAl;').replace('#include <color_fragment>', `#include <color_fragment>
    if (vCr < 0.01 && uAl < 0.99 && vLw.z < -147.0 && vLw.z > -176.0 && abs(vLw.x) < 59.0) { vec3 c = diffuseColor.rgb;                 // the allotments' crop rows: lifted bed by bed for the winter
      if (c.g > 0.7 * c.r && c.b < 0.38 * c.g && fract(sin(floor(vLw.x / 2.2) * 12.99 + step(-161.5, vLw.z) * 7.7) * 43758.5) > uAl) diffuseColor.rgb = vec3(0.085, 0.056, 0.032) * (0.8 + 1.4 * c.g); }
    if (vCr > 0.01 && uWl < 0.995) { float d = length(vViewPosition), n = fract(sin(dot(floor(vLw * 2.2), vec3(12.9898, 39.346, 78.233))) * 43758.5453);          // twigs with the sky between them, a solid soft mass from far off
      if (n < vCr * (1.0 - uWl) * 0.58 * (1.0 - smoothstep(350.0, 900.0, d))) discard; }`));
  const oA = { A: [0, 0, 0], B: [0, 0, 0] };
  function trees(x) {
    const run = f => Array.from({ length: 9 }, (_, k) => f(wrap(x + (k - 4) * 2.2), { A: [0, 0, 0], B: [0, 0, 0] })), K0 = run(WOODC), KP = run(POPLARC), bl = ORCHARD(x), still = x === 275;
    for (const m of woods) { const C = m.instanceColor.array, C0 = m.userData.c0, kd = m.userData.kind, K = kd === 'poplar' ? KP : K0;
      for (let i = 0; i < m.count; i++) { const h = H(i, 3.7), q = still ? null : K[Math.floor(h * 9)], w = q ? q.w * (kd === 'hedge' ? 0.7 : 1) : 0, t = q && H(i, 9.1) < q.m ? q.B : q?.A, j = i * 3, s = 0.86 + 0.28 * H(i, 5.3), ob = m.userData.orch[i] * bl * (0.55 + 0.45 * H(i, 2.2));
        for (let c = 0; c < 3; c++) { let v = w ? C0[j + c] * (1 - w) + t[c] * s * w : C0[j + c]; if (ob) v = v * (1 - ob) + [0.78, 0.72, 0.7][c] * ob; C[j + c] = v; } }
      m.instanceColor.needsUpdate = true; }
  }
  const WU = M.water.userData.u, tc = new THREE.Color();
  function set(S) {
    const x = S.sd, sw = SWARD(x, oA); U.uSwA.value.set(...sw.A); U.uSwB.value.set(...sw.B); U.uSwK.value.set(sw.w, sw.m); U.uBl.value = BLADE(x);
    for (const k of [1, 3, 4, 5]) { const f = FIELD[k](x, oA); U.uLd.value[k].set(...f.A, f.w); }
    { const f = SWARD(x, oA); U.uLd.value[2].set((f.A[0] + f.B[0]) / 2, (f.A[1] + f.B[1]) / 2, (f.A[2] + f.B[2]) / 2, f.w * 0.85); }
    { const f = VINEC(x, oA); U.uVA.value.set(...f.A); U.uVB.value.set(...f.B); U.uVK.value.set(f.w, f.m); }
    U.uWl.value = WOODLEAF(x); U.uAl.value = S.amt.crop; trees(x);
    if (WEEDS) { const g = S.amt.weed, sp = Math.max(0, 1 - Math.abs(x - 125) / 50); WEEDS.mat.color.setRGB(1 - 0.1 * sp - 0.12 * (1 - g), 1 + 0.12 * sp - 0.2 * (1 - g), 1 - 0.22 * sp - 0.3 * (1 - g)); }
    if (WU.uCrA) { const q = S.leafc.plane, k = q.w; for (const [u, base, t] of [[WU.uCrA, [0.16, 0.17, 0.07], q.A], [WU.uCrB, [0.42, 0.32, 0.1], q.B]]) { tc.setRGB(...base.map((b, c) => b * (1 - k) + t[c] * 2.2 * k)); u.value.set(tc.r, tc.g, tc.b); } WU.uCrL.value = Math.max(0.16, S.leaf.plane); if (S.leaf.plane < 0.3) for (const u of [WU.uCrA, WU.uCrB]) u.value.lerp(new THREE.Vector3(0.24, 0.21, 0.18), 1 - S.leaf.plane / 0.3); }
  }
  return { set, U, woods: woods.length };
}
