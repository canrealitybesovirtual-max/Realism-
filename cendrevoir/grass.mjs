// grass.mjs: grass blades on the lawns, the churchyard, the back gardens and the Belvedere bank, near the eye only.
// One fixed patch of tufts (two crossed alpha cards each) that wraps round the camera on the GPU; each tuft looks up
// a baked map of the town (grass or not, ground height) where it lands, so it stands on the ground and is never on
// setts, flags, gravel, beds or the Belvedere stair. Tufts shrink into the ground toward the patch's edge (no pop).
// October: mostly green, some patches yellowing, a few dry seed stems; tips sway with the wind.
// opts.land = { data, NX, NZ, C, x0, z0 } (outside.mjs) makes the patch for the land outside the walls: R,G = height (y + 6 in
// 1/2048 m), B = grass, A = how tall (low half) and whether it is straw (high half): verges and meadows knee-high, stubble.
import { shed } from './lean.mjs';
import { tiles } from './thin.mjs';
// the same lawns beyond the blades: the ground takes the tufts' colour, their yellowing patches and a dappled nap as the blades
// give out, so no ring of longer grass walks round with you
export function farSward(THREE, mat, R) {
  const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => { prev(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFsW;').replace('#include <project_vertex>', '#include <project_vertex>\nvFsW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vFsW; float fsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float fsn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fsh(i), fsh(i + vec2(1.0, 0.0)), f.x), mix(fsh(i + vec2(0.0, 1.0)), fsh(i + vec2(1.0, 1.0)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 w = vFsW.xz; float d = length(w - cameraPosition.xz), far = smoothstep(${(R * 0.4).toFixed(1)}, ${R.toFixed(1)}, d), pt = smoothstep(0.25, 0.85, sin(w.x * 0.21 + sin(w.y * 0.13) * 2.0) * sin(w.y * 0.17 - w.x * 0.05)) * 0.6 + 0.075;
        float nap = fsn(w * 3.1) * 0.5 + fsn(w * 0.62 + 7.0) * 0.5, px = fsh(floor(w * 9.0)) * (1.0 - smoothstep(20.0, 60.0, d));
        vec3 sw = vec3(0.101, 0.131, 0.061) * mix(vec3(1.0), vec3(1.25, 1.1, 0.62), pt) * (0.72 + 0.42 * nap + 0.3 * (px - 0.5));
        diffuseColor.rgb = mix(mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.72) * vec3(1.06, 0.98, 1.0), sw, far * 0.85); }`); };
  mat.customProgramCacheKey = () => k0 + '|sward2'; mat.needsUpdate = true;
}
export function makeGrass(THREE, scene, P, T, uTime, opts = {}) {
  const O = opts.land, S = O ?? T.surf; if (!S) return null;
  const lite = !!opts.lite, R = lite ? 11 : 18, s = lite ? 0.36 : 0.3, N = Math.ceil(2 * R / s), W = N * s;

  // the map: R,G = ground height (16 bit, y + 2 in 1/4096 m), B = grass (0 / 255). 0.5 m, the town's surface grid.
  const { g, NX, NZ, C, x0, z0 } = S, W0 = O ? 1.7 : 1, PK = P.PARK, PR = P.PARTERRE, st = P.PARK_STAIR;
  const data = O ? O.data : new Uint8Array(NX * NZ * 4);
  if (!O) for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C, k = j * NX + i, sv = g[k];
    let grass = sv === 3 || sv === 5 || sv === 6;                                  // grass spaces, yards, under-lane strips (masked by the ribbon)
    const inPark = x > PK.x0 && x < PK.x1 && z > PK.z0 - 1.2 && z < PK.z1;
    if (inPark) grass = !(x > PR.gravel[0] - 0.3 && x < PR.gravel[2] + 0.3 && z > PR.gravel[1] - 1.6 && z < PR.gravel[3] + 0.3)   // the parterre's gravel
      && !(Math.abs(x - st.x) < st.w / 2 + 0.5 && z < PK.zFoot + 1.2 && z > PK.zTop - 0.5) && z > PK.z0 + 0.2;          // the grand stair, the wall
    if ((z > 97 && Math.abs(Math.abs(x) - 78) < 3) || (z < -121.5 && Math.abs(x - 69.4) < 1)) grass = false;   // the roads out through the gates and the postern: gravel and earth, seen from inside
    if (sv === 6) grass = false;                                                   // a slanting lane's setts lie on it
    const y = Math.max(0, Math.min(65535, Math.round((P.terrainY(x, z) + 2) * 4096)));
    data[k * 4] = y >> 8; data[k * 4 + 1] = y & 255; data[k * 4 + 2] = grass ? 255 : 0; data[k * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(data, NX, NZ); map.magFilter = map.minFilter = THREE.NearestFilter; map.needsUpdate = true;

  // the blades: a 64 x 32 canvas of fine lawn blades, a few yellowing, rare seed stems
  const cv = document.createElement('canvas'); cv.width = O ? 128 : 64; cv.height = 32; const c2 = cv.getContext('2d');
  let rs = 23; const rn = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 70; k++) {
    const x = 3 + rn() * 58, h = 9 + rn() * 21, lean = (rn() - 0.5) * 10, y = rn();
    c2.strokeStyle = y < 0.12 ? `rgb(${150 + rn() * 30 | 0},${138 + rn() * 25 | 0},${70 + rn() * 20 | 0})` : `rgb(${62 + rn() * 40 | 0},${96 + rn() * 46 | 0},${34 + rn() * 22 | 0})`;
    c2.lineWidth = 1; c2.beginPath(); c2.moveTo(x, 32); c2.quadraticCurveTo(x + lean * 0.2, 32 - h * 0.6, x + lean, 32 - h); c2.stroke();
  }
  for (let k = 0; k < 2; k++) { const x = 15 + rn() * 34, xt = x + (rn() - 0.5) * 6; c2.strokeStyle = '#a69e6c'; c2.beginPath(); c2.moveTo(x, 32); c2.lineTo(xt, 1); c2.stroke(); c2.fillStyle = '#b6aa78'; c2.fillRect(Math.round(xt) - 1, 1, 2, 4); }
  if (O) {                                                                      // out in the fields: most tufts without a seed stem (left half), one in seven with two (right half)
    c2.drawImage(cv, 0, 0, 64, 32, 64, 0, 64, 32); c2.clearRect(0, 0, 64, 32); rs = 57;
    for (let k = 0; k < 74; k++) { const x = 3 + rn() * 58, h = 9 + rn() * 20, lean = (rn() - 0.5) * 12, y = rn(); c2.strokeStyle = y < 0.1 ? `rgb(${132 + rn() * 26 | 0},${126 + rn() * 22 | 0},${68 + rn() * 18 | 0})` : `rgb(${62 + rn() * 40 | 0},${94 + rn() * 44 | 0},${36 + rn() * 22 | 0})`; c2.lineWidth = 1; c2.beginPath(); c2.moveTo(x, 32); c2.quadraticCurveTo(x + lean * 0.2, 32 - h * 0.6, x + lean, 32 - h); c2.stroke(); }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapNearestFilter;

  // the patch: N x N tufts, each two crossed cards 0.34 m wide, 0.2 m tall (scaled per tuft in the shader)
  const nT = N * N, pos = new Float32Array(nT * 8 * 3), uv = new Float32Array(nT * 8 * 2), cell = new Float32Array(nT * 8 * 2), idx = new Uint32Array(nT * 12);
  for (let t = 0; t < nT; t++) {
    const ci = t % N, cj = (t / N) | 0;
    for (let q = 0; q < 2; q++) {
      const a = q * Math.PI / 2 + 0.4, dx = Math.cos(a) * 0.17, dz = Math.sin(a) * 0.17;
      const v = [[-dx, 0, -dz, 0, 0], [dx, 0, dz, 1, 0], [dx, 0.17, dz, 1, 1], [-dx, 0.17, -dz, 0, 1]];
      for (let k = 0; k < 4; k++) { const o = t * 8 + q * 4 + k; pos.set(v[k].slice(0, 3), o * 3); uv.set(v[k].slice(3), o * 2); cell.set([ci, cj], o * 2); }
      const b = t * 8 + q * 4; idx.set([b, b + 1, b + 2, b, b + 2, b + 3], t * 12 + q * 6);
    }
  }
  // the triangles lie in squares of 8 x 8 tufts: only those with lawn in them, within reach and in the picture are drawn
  const TQ = 8, TN = Math.ceil(N / TQ), at0 = new Int32Array(TN * TN), atN = new Int32Array(TN * TN); { const src = idx.slice(); let w = 0; for (let J = 0; J < TN; J++) for (let I = 0; I < TN; I++) { at0[J * TN + I] = w; for (let j = J * TQ; j < Math.min(N, J * TQ + TQ); j++) for (let i = I * TQ; i < Math.min(N, I * TQ + TQ); i++) { const t = (j * N + i) * 12; for (let k = 0; k < 12; k++) idx[w++] = src[t + k]; } atN[J * TN + I] = w - at0[J * TN + I]; } }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('aCell', new THREE.BufferAttribute(cell, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nT * 8 * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1)); shed(geo, ['normal', 'uv', 'aCell']);

  const U = { uGrassMap: { value: map }, uGB: { value: new THREE.Vector4(x0, z0, 1 / (NX * C), 1 / (NZ * C)) }, uGN: { value: new THREE.Vector2(NX, NZ) }, uGP: { value: new THREE.Vector3(s, W, R) }, uGH: { value: new THREE.Vector2(O ? 2048 : 4096, O ? 6 : 2) }, uTime };
  const mat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    if (opts.WIND) Object.assign(sh.uniforms, { uWind: opts.WIND.U.uWind, uWi: opts.WIND.U.uWi, uMe: opts.WIND.U.uMe });
    sh.vertexShader = (opts.WIND ? opts.WIND.GLSL : '') + `uniform sampler2D uGrassMap; uniform vec4 uGB; uniform vec2 uGN; uniform vec3 uGP; uniform vec2 uGH; uniform float uTime; uniform vec4 snA, snE; attribute vec2 aCell; varying float vTint, vFar;
      vec3 gAt(vec2 p) {                              // ground height and grass, bilinear by hand (the map is nearest-sampled 16-bit)
        vec2 f = (p - uGB.xy) * uGB.zw * uGN - 0.5, i = floor(f), w = f - i; vec3 r = vec3(0.0);
        for (int k = 0; k < 4; k++) { vec2 o = vec2(float(k - (k / 2) * 2), float(k / 2)); vec4 t = texture2D(uGrassMap, (i + o + 0.5) / uGN);
          float wt = (o.x > 0.5 ? w.x : 1.0 - w.x) * (o.y > 0.5 ? w.y : 1.0 - w.y); r += wt * vec3((t.r * 255.0 * 256.0 + t.g * 255.0) / uGH.x - uGH.y, t.b, ${O ? 't.a * 2.0 - step(0.5, t.a)' : '0.0'}); }
        return r; }
      float gh(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
      ` + sh.vertexShader.replace('#include <begin_vertex>', `
      vec2 base = (aCell + 0.5) * uGP.x; base += uGP.y * floor((cameraPosition.xz - base) / uGP.y + 0.5);   // wraps round the eye
      vec2 wc = floor(base / uGP.x + 0.5); float h1 = gh(wc), h2 = gh(wc + 17.3), h3 = gh(wc + 41.9);
      vec2 wp = base + (vec2(h1, h2) - 0.5) * uGP.x * 0.9;
      vec3 gd = gAt(wp); float d = length(wp - cameraPosition.xz);
      float k = smoothstep(0.55, 0.75, gd.y) * (1.0 - smoothstep(0.45, 1.0, d / (uGP.z * (0.52 + 0.48 * sqrt(gh(wc + 5.5)))))) * step(h3, 0.93);      // each tuft has its own farthest place: they thin out one by one, no edge
      vFar = smoothstep(0.3, 1.0, d / uGP.z);
      float an = h1 * 6.2832, ca = cos(an), sa = sin(an), sc = (0.55 + h2 * 0.75) * k${O ? ' * (0.45 + 2.6 * gd.z)' : ''};
      vec3 lp = position; lp.xz = mat2(ca, -sa, sa, ca) * lp.xz; lp.xz *= (0.8 + h3 * 0.5) * ${W0.toFixed(1)}; lp.y *= sc;
      lp.xz *= step(0.001, k);
      float sway = uv.y * uv.y * k; ${opts.WIND ? 'float li = windLift(windAt(wp).x, 5.0); vec3 br = brushAt(vec3(wp.x, gd.x + 0.08, wp.y)); lp.xz += uWi.zw * (sway * (0.075 * li + 0.02 * li * sin(uTime * 2.9 + wp.x * 0.8 + wp.y * 0.5))) + vec2(0.012) * sway * (0.4 + li) * sin(uTime * 5.1 + wp.x * 3.0) + br.xz * (0.09 * sway); lp.y *= 1.0 - 0.4 * length(br.xz);' : 'lp.xz += vec2(0.03, 0.018) * sway * sin(uTime * 2.3 + wp.x * 0.8 + wp.y * 0.5);'}
      float sd = mix(snA.x, max(snE.x, snA.x), clamp((gd.x - 8.0) / 380.0, 0.0, 1.0)); lp *= 1.0 - smoothstep(0.008, 0.045, sd) * step(gh(wc + 63.1), 0.955);   // snow lays the grass flat: only a dead stalk here and there still stands out
      vec3 transformed = vec3(wp.x, gd.x + 0.005, wp.y) + lp; transformed.y -= sd * 0.85;
      float pt = sin(wp.x * 0.21 + sin(wp.y * 0.13) * 2.0) * sin(wp.y * 0.17 - wp.x * 0.05);     // patches of yellowing grass
      vTint = smoothstep(0.25, 0.85, pt) * 0.6 + h2 * 0.15;${O ? '\n      { vec2 q = (floor((wp - uGB.xy) * uGB.zw * uGN) + 0.5) / uGN; vTint = mix(vTint * 0.9 + 0.12 * gd.z, 2.0, step(0.5, texture2D(uGrassMap, q).a)); }\n vMapUv = vec2((clamp(uv.x, 0.02, 0.98) + step(0.9 - 0.16 * smoothstep(0.1, 0.7, pt), gh(wc + 77.7))) * 0.5, uv.y);' : ''}`);
    sh.fragmentShader = 'varying float vTint, vFar;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(vec3(1.0), vec3(1.25, 1.1, 0.62), min(vTint, 1.0)) * 0.7; ' + (O ? 'diffuseColor.rgb *= 1.0 + 0.55 * vFar; ' : '') + (O ? ' diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.72) * vec3(1.08, 0.98, 0.95); /*sward*/ if (vTint > 1.5) { diffuseColor.rgb = vec3(0.33, 0.265, 0.13) * clamp(0.62 + 5.0 * diffuseColor.g, 0.6, 1.25); /*straw*/ }' : ' diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.72) * vec3(1.06, 0.98, 1.0); /*sward*/'))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal); nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'grass6' + (lite ? 'l' : '') + (O ? 'o' : '');
  // is there any lawn within reach of the patch? (squares of 4 m that hold some; down on the quays and in most streets there is none)
  const Q = 4, QX = Math.ceil(NX * C / Q), QZ = Math.ceil(NZ * C / Q), lawn = new Uint8Array(QX * QZ), yLo = new Float32Array(QX * QZ).fill(1e9), yHi = new Float32Array(QX * QZ).fill(-1e9);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (data[(j * NX + i) * 4 + 2] > 0) { const q = Math.floor(j * C / Q) * QX + Math.floor(i * C / Q), d = (j * NX + i) * 4, y = (data[d] * 256 + data[d + 1]) / (O ? 2048 : 4096) - (O ? 6 : 2); lawn[q] = 1; if (y < yLo[q]) yLo[q] = y; if (y > yHi[q]) yHi[q] = y; }
  const near = (x, z) => { if (cur !== null) return true; const r = R + Q, a = Math.floor((x - x0) / Q), b = Math.floor((z - z0) / Q), n = Math.ceil(r / Q); for (let j = Math.max(0, b - n); j <= Math.min(QZ - 1, b + n); j++) for (let i = Math.max(0, a - n); i <= Math.min(QX - 1, a + n); i++) if (lawn[j * QX + i]) { const dx = Math.max(0, x0 + i * Q - x, x - x0 - (i + 1) * Q), dz = Math.max(0, z0 + j * Q - z, z - z0 - (j + 1) * Q); if (dx * dx + dz * dz < R * R) return true; } return false; };
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.name = 'grass';
  const RUN = tiles(mesh, TN * TN), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), ev = new THREE.Vector3();
  mesh.onBeforeRender = (r, sc, cam) => { RUN.n = 0; ev.setFromMatrixPosition(cam.matrixWorld); fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (let J = 0; J < TN; J++) for (let I = 0; I < TN; I++) { // where the shader puts this square: a square cut by the wrap lies at the rim, where no tuft is left (but for the last metres of the furthest)
      const ax = (I * TQ + 0.5) * s, bx = (Math.min(N, I * TQ + TQ) - 0.5) * s, az = (J * TQ + 0.5) * s, bz = (Math.min(N, J * TQ + TQ) - 0.5) * s, wx = Math.floor((ev.x - ax) / W + 0.5), wz = Math.floor((ev.z - az) / W + 0.5), ux = Math.floor((ev.x - bx) / W + 0.5), uz = Math.floor((ev.z - bz) / W + 0.5); let on = false;
      for (let q = 0; q < 4 && !on; q++) { if ((q & 1 && ux === wx) || (q & 2 && uz === wz)) continue; const X0 = ax + W * (q & 1 ? ux : wx) - s, X1 = bx + W * (q & 1 ? ux : wx) + s, Z0 = az + W * (q & 2 ? uz : wz) - s, Z1 = bz + W * (q & 2 ? uz : wz) + s, dx = Math.max(X0 - ev.x, 0, ev.x - X1), dz = Math.max(Z0 - ev.z, 0, ev.z - Z1); if (dx * dx + dz * dz > R * R) continue; if (cur !== null) { on = true; break; }
        let lo = 1e9, hi = -1e9; for (let j = Math.max(0, Math.floor((Z0 - z0) / Q)), je = Math.min(QZ - 1, Math.floor((Z1 - z0) / Q)); j <= je; j++) for (let i = Math.max(0, Math.floor((X0 - x0) / Q)), ie = Math.min(QX - 1, Math.floor((X1 - x0) / Q)); i <= ie; i++) { const k = j * QX + i; if (lawn[k]) { if (yLo[k] < lo) lo = yLo[k]; if (yHi[k] > hi) hi = yHi[k]; } } if (hi < lo) continue;
        sph.center.set((X0 + X1) / 2, (lo + hi) / 2 + 0.2, (Z0 + Z1) / 2); sph.radius = Math.hypot(X1 - X0, Z1 - Z0, hi - lo + 0.8) / 2 + 0.3; on = fr.intersectsSphere(sph); }
      if (on) RUN.put(at0[J * TN + I], atN[J * TN + I]); }
    RUN.set(); };
  scene.add(mesh);
  const at = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i >= 0 && j >= 0 && i < NX && j < NZ && data[(j * NX + i) * 4 + 2] > 0; };   // is it lawn here?
  // another stretch of land under the same patch (the hill, Haut-Val: uplands.mjs); null = its own again
  const sets = new Map([[null, { map, b: U.uGB.value.clone(), n: U.uGN.value.clone(), h: U.uGH.value.clone() }]]); let cur = null;
  const use = L => { if (L === cur) return; cur = L; let q = sets.get(L); if (!q) { const t = new THREE.DataTexture(L.data, L.NX, L.NZ); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; sets.set(L, q = { map: t, b: new THREE.Vector4(L.x0, L.z0, 1 / (L.NX * L.C), 1 / (L.NZ * L.C)), n: new THREE.Vector2(L.NX, L.NZ), h: new THREE.Vector2(L.k, L.y0) }); }
    U.uGrassMap.value = q.map; U.uGB.value.copy(q.b); U.uGN.value.copy(q.n); U.uGH.value.copy(q.h); };
  return { mesh, tufts: nT, U, at, use, near };
}
