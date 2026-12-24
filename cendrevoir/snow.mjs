// Cendrevoir: snow in the scene (what lies where: snowplan.mjs; how much: coldmodel.mjs through weather.mjs W.cold; its
// look on every material: snowglsl.mjs). Here is what the shader alone cannot do:
// - The sheet: a fine grid of real height round you (8 cm cells, a coarser one beyond) lying on the paving, the lawns and
//   the wharves at the snow's own depth, so it buries kerbs and grates, drifts up against walls and takes your footprints.
// - Footprints: every step stamps a boot into a height map that travels with you (press and the rim thrown up); the last
//   four thousand are kept, fill as new snow falls (6 cm covers one) and are saved with the game.
// - The caps: the same thickness on roofs, copings, sills and steps (snowplan.mjs snowCaps), and on benches, bins, bollards.
// - Flakes, icicles, slabs sliding off thawing roofs, snow shaken from branches, powder smoking off the ridges.
import { SNOW_U as U, SNOW_GL, defSnow } from './snowglsl.mjs';
import './plan.mjs';
import { LANES } from './outland.mjs';
import { HOUSE as MILLH } from './moulinplan.mjs';
import { BARN, HOUSE as FARMH } from './fermeplan.mjs';
import { planHeaps, makeHeaps, OUTWAYS } from './snowheaps.mjs';
import { snowSite, snowHeights, snowCaps, capList, eaveIce, CAPW, WINDX, WINDZ } from './snowplan.mjs';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export function makeSnow(THREE, o) {
  const { scene, renderer, camera, P, T, M, lite } = o, WU = M.weatherU, Z = { ready: false, on: false };
  // which materials are ground, tiles, far land; the grass blades take less
  for (const k of ['setts', 'flags', 'wharf']) defSnow(M[k], { SN_GND: '0.35' }); for (const k of ['grass', 'garden']) defSnow(M[k], { SN_GND: '1.0' });
  for (const k of ['roof', 'glaze']) defSnow(M[k], { SN_ROOF: 1 }); for (const k of ['hills', 'vines', 'valley']) defSnow(M[k], { SN_LAND: 1 });
  for (const k of ['needles', 'pine', 'leafp', 'twig']) defSnow(M[k], { SN_UP: k === 'twig' ? '0.35' : '0.5' }); for (const k of ['bark', 'bough']) defSnow(M[k], { SN_STICK: 1 });
  for (const m of o.blades ?? []) defSnow(m, { SN_K: '0.45' });
  { const s = P.PARK_STAIR; U.snStair.value.set([s.x - s.w / 2 - 0.05, P.PARK.zTop - 0.1, s.x + s.w / 2 + 0.05, P.PARK.zFoot + 0.3]); }
  const tex = (d, w, h, f) => { const t = new THREE.DataTexture(d, w, h); t.magFilter = t.minFilter = f; t.needsUpdate = true; return t; };

  // ------------------------------------------------ the ground's own height, for the sheet (vertex shader)
  const GU = { snH: { value: tex(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.NearestFilter) }, snHB: { value: new THREE.Vector4(0, 0, 1, 1) }, snHN: { value: new THREE.Vector4(1, 1, 2048, 8) },
    snPr: { value: null }, snPrB: { value: new THREE.Vector4(0, 0, 1, 0) }, snHok: { value: 0 } };
  let site = null, HT = null, townH = null, landH = null, out = false;
  // ------------------------------------------------ footprints: x, z, heading, side, when (metres of snow fallen by then), how deep
  const NP = lite ? 2000 : 4000, PR = new Float32Array(NP * 6), PW = 16, PN = 512; let pn = 0, pTotal = 0;
  const prt = new THREE.WebGLRenderTarget(PN, PN, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); GU.snPr.value = prt.texture;
  const pS = new THREE.Scene(), pC = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), pG = new THREE.InstancedBufferGeometry();
  pG.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); pG.setIndex([0, 1, 2, 0, 2, 3]);
  const pA = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4), pB = new THREE.InstancedBufferAttribute(new Float32Array(NP * 2), 2); pA.setUsage(THREE.DynamicDrawUsage); pB.setUsage(THREE.DynamicDrawUsage); pG.setAttribute('aP', pA); pG.setAttribute('aQ', pB);
  const pM = new THREE.ShaderMaterial({ uniforms: { uB: { value: GU.snPrB.value } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    vertexShader: `attribute vec4 aP; attribute vec2 aQ; uniform vec4 uB; varying vec2 vQ; varying vec2 vS; void main() { vQ = position.xy * vec2(0.17, 0.25); vS = aQ; float c = cos(aP.z), s = sin(aP.z);
      vec2 w = aP.xy + vec2(c * vQ.x + s * vQ.y, -s * vQ.x + c * vQ.y); gl_Position = vec4((w - uB.xy) * uB.z * 2.0 - 1.0, 0.0, 1.0); }`,
    fragmentShader: `varying vec2 vQ, vS; float seg(vec2 p, vec2 a, vec2 b, float r) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)) - r; }
      void main() { vec2 p = vec2(vQ.x * vS.x, vQ.y);                              // a boot: heel, waist, ball and toe (the forward end is +y), turned out a little by its side
        float d = min(seg(p, vec2(0.0, -0.095), vec2(0.0, -0.085), 0.036), min(seg(p, vec2(0.0, -0.08), vec2(0.006, 0.02), 0.030), seg(p, vec2(0.006, 0.045), vec2(-0.004, 0.088), 0.046)));
        float inn = 1.0 - smoothstep(-0.014, 0.012, d), rim = smoothstep(0.004, 0.02, d) * (1.0 - smoothstep(0.02, 0.062, d)); gl_FragColor = vec4(inn * vS.y, rim * vS.y, 0.0, 1.0); }` });
  const pMesh = new THREE.Mesh(pG, pM); pMesh.frustumCulled = false; pS.add(pMesh);
  let pAt = [1e9, 1e9], pFall = -1, pNew = 0; const pOld = new THREE.Color();
  function drawPrints(all) {
    let n = 0; const f = Z.fall ?? 0, m = Math.min(pn, pTotal), [cx, cz] = pAt, from = all ? 0 : Math.max(0, m - pNew), first = all ? 0 : pTotal - pNew;
    for (let i = 0; i < (all ? m : Math.min(m, pNew)); i++) { const k = (all ? i : (first + i) % NP) * 6, x = PR[k], z = PR[k + 1]; if (Math.abs(x - cx) > PW / 2 + 0.3 || Math.abs(z - cz) > PW / 2 + 0.3) continue;
      const s = PR[k + 5] * (1 - clamp((f - PR[k + 4]) / 0.06)); if (s < 0.03) continue; pA.setXYZW(n, x, z, PR[k + 2], 0); pB.setXY(n, PR[k + 3], s); n++; }
    pNew = 0; pA.needsUpdate = pB.needsUpdate = true; pG.instanceCount = n; if (!n && !all) return;
    const rt = renderer.getRenderTarget(), xr = renderer.xr.enabled, ac = renderer.autoClear, ca = renderer.getClearAlpha(), sh = renderer.shadowMap.needsUpdate; renderer.getClearColor(pOld);
    renderer.xr.enabled = false; renderer.autoClear = false; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(prt); if (all) { renderer.setClearColor(0, 0); renderer.clear(); }
    if (n) renderer.render(pS, pC); renderer.setRenderTarget(rt); renderer.setClearColor(pOld, ca); renderer.autoClear = ac; renderer.xr.enabled = xr; renderer.shadowMap.needsUpdate = sh; }
  const print = (x, z, yaw, side, deep) => { const k = (pTotal % NP) * 6; PR[k] = x; PR[k + 1] = z; PR[k + 2] = yaw; PR[k + 3] = side; PR[k + 4] = Z.fall ?? 0; PR[k + 5] = deep; pTotal++; pn = Math.min(NP, pn + 1); pNew++; };

  // ------------------------------------------------ the sheet
  const HGL = `uniform sampler2D snH, snPr; uniform vec4 snHB, snHN, snPrB; uniform float snHok;
    vec2 gH(vec2 xz) {                       // ground height (and whether there is ground), never blended across a wall's drop
      vec2 f = (xz - snHB.xy) * snHB.zw * snHN.xy - 0.5, i = floor(f), w = f - i; vec2 hi = vec2(-99.0, 0.0), r = vec2(0.0); float s = 0.0; vec4 t[4];
      ivec2 mx = ivec2(snHN.xy) - 1; float best = 0.0;
      for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); t[k] = texelFetch(snH, clamp(ivec2(i) + o, ivec2(0), mx), 0); float wt = (o.x > 0 ? w.x : 1.0 - w.x) * (o.y > 0 ? w.y : 1.0 - w.y); if (wt > best) { best = wt; hi.x = (t[k].r * 65280.0 + t[k].g * 255.0) / snHN.z - snHN.w; } }
      for (int k = 0; k < 4; k++) { float y = (t[k].r * 65280.0 + t[k].g * 255.0) / snHN.z - snHN.w, wt = ((k & 1) > 0 ? w.x : 1.0 - w.x) * ((k >> 1) > 0 ? w.y : 1.0 - w.y); if (abs(y - hi.x) > 0.5) continue; r += wt * vec2(y, max(snHok, step(0.5, t[k].b))); s += wt; }
      return r / max(s, 1e-4); }
    vec2 snPress(vec2 xz) { vec2 uv = (xz - snPrB.xy) * snPrB.z; if (snPrB.w < 0.5 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec2(0.0); return textureLod(snPr, uv, 0.0).rg; }
    float snLie(vec2 xz, float open, out float ground, out float ok, out float rawD) { vec2 g = gH(xz); ground = g.x; ok = g.y; vec3 p = vec3(xz.x, g.x, xz.y); rawD = snGround(p, snPlace(xz)) * open; vec2 pr = snPress(xz); return rawD * (1.0 - 0.86 * pr.r) + pr.g * min(rawD * 0.22, 0.018); }`;
  const sheetMat = (R, inner) => { const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); m.defines = { SN_OFF: 1, SHEET_IN: inner ? 1 : 0 }; m.userData.u = { uO: { value: new THREE.Vector4() }, uIn: { value: new THREE.Vector4(0, 0, 0, 0) }, uSpark: { value: new THREE.Color(0, 0, 0) } };
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, GU, U, m.userData.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SNOW_GL + HGL + `\nuniform vec4 uO; varying vec3 vSw; varying vec2 vSk;`)
        .replace('#include <beginnormal_vertex>', `vec2 sxz = uO.xy + position.xz * uO.z; float sg, sok, sd, sd2, sg2, so2; float sop = snOpen(vec3(sxz.x, gH(sxz).x + 0.05, sxz.y));
          float slf = 1.0 - smoothstep(${(R * 0.72).toFixed(1)}, ${R.toFixed(1)}, distance(sxz, uO.xy)), sy = snLie(sxz, sop, sg, sok, sd); float shh = sg + sy * slf;
          float e = uO.z, hx = snLie(sxz + vec2(e, 0.0), sop, sg2, so2, sd2); hx = clamp(sg2 + hx * slf - shh, -0.3, 0.3) * step(abs(sg2 - sg), 0.4); float hz = snLie(sxz + vec2(0.0, e), sop, sg2, so2, sd2); hz = clamp(sg2 + hz * slf - shh, -0.3, 0.3) * step(abs(sg2 - sg), 0.4);
          vec3 objectNormal = normalize(vec3(-hx, e, -hz)); vSk = vec2(sok, sd * slf);`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(sxz.x, shh - 0.004 - 0.05 * step(sd * slf, 0.0015), sxz.y); vSw = transformed;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSw; varying vec2 vSk; uniform vec4 uIn; uniform vec3 uSpark; uniform sampler2D snPr; uniform vec4 snPrB;')
        .replace('#include <map_fragment>', `if (vSk.x < 0.6 || vSk.y < 0.009) discard;                                             // (a film thinner than this is the paving's own shader's: drawn twice it flickered in stripes)
          vec3 fN = normalize(cross(dFdx(vSw), dFdy(vSw))); if (abs(fN.y) < 0.34) discard;                                        // never a sheet down a wall
          if (vSw.y < -1.0 && abs(vSw.z) < ${(P.CANAL.water + 0.04).toFixed(2)}) discard;
          ${[MILLH, BARN, FARMH].map(h => `if (vSw.x > ${(h.x0 + 0.1).toFixed(2)} && vSw.x < ${(h.x1 - 0.1).toFixed(2)} && vSw.z > ${(h.z0 + 0.1).toFixed(2)} && vSw.z < ${(h.z1 - 0.1).toFixed(2)}) discard;`).join(' ')}      // never up through the floor of the mill or the barn
          #if SHEET_IN == 0
          if (all(lessThan(abs(vSw.xz - uIn.xy), uIn.zz))) discard;
          #endif`)
        .replace('#include <lights_lambert_fragment>', `{ vec4 sp = snPlace(vSw.xz); float tr = smoothstep(0.1, 0.8, sp.g) * snB.y; vec2 uv = (vSw.xz - snPrB.xy) * snPrB.z, pr = vec2(0.0), g = vec2(0.0);
            if (snPrB.w > 0.5 && all(greaterThan(uv, vec2(0.004))) && all(lessThan(uv, vec2(0.996)))) { pr = texture2D(snPr, uv).rg; float e = 1.0 / ${PN.toFixed(1)}; vec2 ax = texture2D(snPr, uv + vec2(e, 0.0)).rg - texture2D(snPr, uv - vec2(e, 0.0)).rg, az = texture2D(snPr, uv + vec2(0.0, e)).rg - texture2D(snPr, uv - vec2(0.0, e)).rg;
              g = vec2(ax.r * 0.86 - ax.g * 0.3, az.r * 0.86 - az.g * 0.3) * min(vSk.y, 0.09) / (2.0 * e * ${PW.toFixed(1)}); }
            float D = distance(vSw, cameraPosition), nf = 1.0 - smoothstep(6.0, 30.0, D); vec2 b = vec2(snv(vSw.xz * 2.7 + 0.4) - snv(vSw.xz * 2.7), snv(vSw.zx * 2.7 + 5.4) - snv(vSw.zx * 2.7 + 5.0)) * 0.35 + vec2(snh(floor(vSw.xz * 16.0)) - 0.5, snh(floor(vSw.xz * 16.0) + 7.0) - 0.5) * (0.1 + 0.3 * tr) * nf + vec2(snv(vSw.xz * 7.0) - 0.5, snv(vSw.zx * 7.0 + 9.0) - 0.5) * 1.5 * tr * nf;                       // trodden: lumpy with other people's steps
            vec3 wn = normalize(normal * mat3(viewMatrix) + vec3(g.x + b.x, 0.0, g.y + b.y)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
            float dirt = clamp(tr * (0.35 + 0.55 * snv(vSw.xz * 1.3 + 2.0)) + snB.z * (0.3 + 0.55 * tr * smoothstep(0.05, 0.012, vSk.y)), 0.0, 0.95); diffuseColor.rgb = snWhite(vSw, dirt) * (1.0 - 0.2 * pr.r) * mix(vec3(1.0), vec3(0.93, 0.97, 1.03), pr.r);
            diffuseColor.rgb *= mix(1.0, 0.72, snB.z * smoothstep(0.03, 0.006, vSk.y));                                      // the thin wet edge of a thaw
            float gl = step(0.9965, snh(floor(vSw.xz * 60.0) + floor(normalize(cameraPosition - vSw).xz * 9.0))) * snA.y * (1.0 - smoothstep(2.0, 11.0, D)); totalEmissiveRadiance += uSpark * gl; }
          #include <lights_lambert_fragment>`); };
    m.customProgramCacheKey = () => 'snowsheet1' + (inner ? 'i' : 'o'); return m; };
  const grid = (n, hole) => { const p = [], ix = [], h = n / 2; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.push(i - h, 0, j - h);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (hole && Math.abs(i - h + 0.5) < hole && Math.abs(j - h + 0.5) < hole) continue; const a = j * (n + 1) + i; ix.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(ix); return g; };
  const Q = lite ? { c1: 0.1, n1: 72, c2: 0.5, n2: 56 } : { c1: 0.08, n1: 128, c2: 0.4, n2: 104 }, r1 = Q.c1 * Q.n1 / 2, r2 = Q.c2 * Q.n2 / 2; U.snE.value[3] = r2;
  const add = (g, m) => { const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.matrixAutoUpdate = false; me.receiveShadow = true; me.name = 'snow'; scene.add(me); return me; };
  const near = add(grid(Q.n1), sheetMat(1e3, true)), wide = add(grid(Q.n2, Math.floor(r1 / Q.c2) - 2), sheetMat(r2, false)); near.material.userData.R = r1;

  // ------------------------------------------------ the caps
  const capM = new THREE.MeshLambertMaterial({ color: 0xffffff }); capM.defines = { SN_OFF: 1 };
  capM.onBeforeCompile = sh => { Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aL; varying vec3 vSw; varying vec2 vSk;\n' + SNOW_GL)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', `float cop = snOpen(vec3(aL.z, position.y, aL.w)), cd = (aL.y > 0.5 ? mix(snA.z, snA.w, snShed(aL.zw, 1.0)) : snA.x * 0.92) * step(0.45, cop) * cop;
        cd *= (0.8 + 0.36 * snv(position.xz * 0.9)); vSk = vec2(aL.y, cd); vec3 transformed = position + vec3(0.0, cd * aL.x - 0.006 * (1.0 - aL.x), 0.0); if (cd < 0.004) transformed.y -= 0.06; vSw = transformed;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSw; varying vec2 vSk;')
      .replace('#include <map_fragment>', 'if (vSk.y < 0.004 || (vSk.x > 0.5 && snA.w < 0.004 && snShed(vSw.xz, 0.0) > 0.5)) discard;')
      .replace('#include <lights_lambert_fragment>', `{ vec3 fN = normalize(cross(dFdx(vSw), dFdy(vSw))); if (dot(fN, cameraPosition - vSw) < 0.0) fN = -fN;
          float thin = 1.0 - snC.x * clamp(dot(fN.xz, snC.yz) * 1.7, 0.0, 1.0); if (fN.y > 0.3 && vSk.y * thin < 0.004 + 0.012 * snv(vSw.xz * 4.0)) discard;                  // the sunny side bares first
          vec2 b = vec2(snv(vSw.xz * 2.7 + 0.4) - snv(vSw.xz * 2.7), snv(vSw.zx * 2.7 + 5.4) - snv(vSw.zx * 2.7 + 5.0)) * 0.4; vec3 wn = normalize(fN + vec3(b.x, 0.3, b.y)); normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); diffuseColor.rgb = snWhite(vSw + vec3(0.0, 0.0, vSw.y), snB.z * 0.25) * (fN.y < 0.3 ? 0.94 : 1.0); }
        #include <lights_lambert_fragment>`); };
  capM.customProgramCacheKey = () => 'snowcap1';
  const caps = []; let capQ = null, capOut = null;
  function capStep(ms) {                     // built from the town's own triangles, a few buckets a frame, the first time it turns cold
    if (!capQ) return; const t0 = performance.now(); while (capQ.length && performance.now() - t0 < ms) { const l = []; for (let k = 0; k < 4 && capQ.length; k++) l.push(capQ.pop()); snowCaps(l, capOut); }
    if (capQ.length) return; capQ = null;
    for (const [key, c] of capOut) { const [i, j] = key.split(',').map(Number), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(c.p.length), 3, true)); g.setAttribute('aL', new THREE.Float32BufferAttribute(c.l, 4)); g.computeBoundingSphere(); g.boundingSphere.radius += 0.6;
      const m = new THREE.Mesh(g, capM); m.matrixAutoUpdate = false; m.receiveShadow = true; m.name = 'snow'; m.visible = false; scene.add(m); caps.push({ m, x: (i + 0.5) * CAPW, z: (j + 0.5) * CAPW }); } capOut = null; }
  // benches, bins, bollards, stands: their upward faces, once, in world space
  function propCaps() { const L = [], v = new THREE.Vector3(), nm = new THREE.Matrix3(), mt = new THREE.Matrix4(); let tris = 0;
    for (const m of o.props?.() ?? []) { const g = m.geometry, pa = g.attributes.position, ix = g.index, nt = (ix ? ix.count : pa.count) / 3, F = []; const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
      for (let i = 0; i < nt; i++) { const q = [0, 1, 2].map(k => ix ? ix.getX(i * 3 + k) : i * 3 + k); A.fromBufferAttribute(pa, q[0]); B.fromBufferAttribute(pa, q[1]).sub(A); C.fromBufferAttribute(pa, q[2]).sub(A); B.cross(C); if (B.y > 0.6 * B.length() && B.length() > 0.0016) F.push(...q); }
      if (!F.length) continue; m.updateMatrixWorld(); const n = m.isInstancedMesh ? m.count : 1; if (tris + n * F.length / 3 > 24000) continue; tris += n * F.length / 3; const p = [], nn = [];
      for (let i = 0; i < n; i++) { if (m.isInstancedMesh) { m.getMatrixAt(i, mt); mt.premultiply(m.matrixWorld); } else mt.copy(m.matrixWorld); for (const k of F) { v.fromBufferAttribute(pa, k).applyMatrix4(mt); p.push(v.x, v.y, v.z); nn.push(0, 1, 0); } }
      L.push({ p, n: nn, roof: false }); }
    return L; }

  // ------------------------------------------------ the flakes
  const FL = o.fall, NF = lite ? 4200 : 15000, FB = lite ? [16, 9, 16] : [20, 11, 20]; let sd = 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const fg = new THREE.InstancedBufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); { const a = new Float32Array(NF * 4); for (let i = 0; i < a.length; i++) a[i] = r(); fg.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); } fg.instanceCount = 0;
  const FU = { uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uK: { value: 0 }, uFall: { value: 0 }, uT: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uFar: { value: 200 }, uPx: { value: 0.002 }, uWarm: { value: new THREE.Color(1, 0.72, 0.42) }, uGustB: WU.uGustB, uLmp: WU.uLmp, uLmpK: WU.uLmpK, ...FL.RU };
  const flakes = new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: FU, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute vec4 aS; uniform vec3 uCam; uniform float uFall, uT, uFar, uPx; uniform vec2 uDrift; varying float vA, vL; varying vec2 vQ; ${FL.ROOF_GL}${FL.LAMP_GL}
      void main() { vec3 B = vec3(${FB.map(v => v.toFixed(1)).join(',')}); float cl = (10.0 + floor(aS.w * 7.0)) / 16.0, h = fract(aS.w * 13.7);         // big wet flakes fall a little faster than the small ones
        vec3 w0 = aS.xyz * B + vec3(uDrift.x, -uFall * cl, uDrift.y), p = uCam + mod(w0 - uCam + 0.5 * B, B) - 0.5 * B;
        p.xz += vec2(sin(uT * (0.7 + h) + aS.x * 40.0), cos(uT * (0.55 + 0.8 * h) + aS.z * 40.0)) * (0.12 + 0.16 * h);                                   // each on its own swinging way down
        float d = distance(p, cameraPosition); vA = smoothstep(0.35, 1.2, d) * (1.0 - smoothstep(${(FB[0] * 0.36).toFixed(1)}, ${(FB[0] * 0.5).toFixed(1)}, d)) * exp(-d / max(uFar * 0.6, 6.0)); vA = p.y < roofY(p.xz) + 0.04 ? 0.0 : vA;
        for (int i = 0; i < ${lite ? 1 : 2}; i++) { float hh = i == 0 ? 1.5 : 5.0; vec2 u = p.xz - vec2(${WINDX}, ${WINDZ}) * hh * 0.5; if (vA > 0.0 && p.y + hh < roofY(u) - 0.4) vA *= 0.25; }
        float sz = 0.0026 + 0.0042 * h * h, px = d * uPx; vA *= min(1.0, sz / px + 0.28); sz = max(sz, px * 0.75); vL = vA > 0.0 ? lampLit(p) : 0.0; vQ = position.xy;
        vec4 mv = viewMatrix * vec4(p, 1.0); float a = uT * (1.0 - 2.0 * h) * 2.0 + h * 6.0; mv.xy += mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * sz; gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol, uWarm; uniform float uK; varying float vA, vL; varying vec2 vQ; void main() { float r = max(abs(vQ.x) + abs(vQ.y) * 0.4, abs(vQ.y) + abs(vQ.x) * 0.4); if (r > 1.0) discard; gl_FragColor = vec4(uCol + uWarm * vL * 1.5, vA * uK * 0.92); }` })); flakes.frustumCulled = false; flakes.renderOrder = 9; flakes.name = 'snow'; scene.add(flakes);

  // ------------------------------------------------ icicles
  const icU = { uIc: { value: 0 }, uEye: FU.uCam }, icM = new THREE.MeshPhongMaterial({ color: 0xc3d3dc, specular: 0xdfe8ee, shininess: 90, transparent: true, opacity: 0.72 }); let ice = null;
  icM.onBeforeCompile = sh => { Object.assign(sh.uniforms, icU, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uIc; uniform vec3 uEye; attribute vec3 aI;\n' + SNOW_GL)
      .replace('#include <begin_vertex>', `vec3 at = instanceMatrix[3].xyz; float ik = clamp(uIc * (0.35 + 0.65 * aI.y) * 1.5 - aI.z * 0.5, 0.0, 1.0); ik *= 1.0 - smoothstep(42.0, 60.0, distance(at, uEye)); if (snShed(aI.x > 0.5 ? at.xz : at.xz, 1.0) > 0.5) ik = 0.0;
        vec3 transformed = position * vec3(0.4 + 0.6 * ik, ik, 0.4 + 0.6 * ik) * step(0.03, ik);`); }; icM.customProgramCacheKey = () => 'icicle1';
  function buildIce() { const L = [...eaveIce(T), ...(o.spouts ?? []).map(([x, y, z], i) => [x, y, z, 0.16 + 0.1 * ((i * 7) % 5) / 5, 0.016, 1, ''])], g = new THREE.ConeGeometry(1, 1, 5, 1, true).rotateX(Math.PI).translate(0, -0.5, 0), a = new Float32Array(L.length * 3);
    ice = new THREE.InstancedMesh(g, icM, L.length); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(); L.forEach(([x, y, z, len, th, sh], i) => { ice.setMatrixAt(i, m.compose(v.set(x, y, z), q.setFromAxisAngle(v.clone().set(0, 1, 0), i * 2.4), s.set(th, len, th))); a[i * 3] = 1; a[i * 3 + 1] = sh; a[i * 3 + 2] = (i * 0.618) % 1; });
    g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 3)); ice.frustumCulled = false; ice.visible = false; ice.name = 'snow'; ice.matrixAutoUpdate = false; scene.add(ice); }

  // ------------------------------------------------ slabs off the roofs, lumps off the branches, powder off the ridges: one pool
  const NB = lite ? 90 : 200, bp = new Float32Array(NB * 3), bv = new Float32Array(NB * 3), bl = new Float32Array(NB * 4), bm = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0xdde2e8 }), NB); bm.material.defines = { SN_OFF: 1 }; bm.count = 0; bm.frustumCulled = false; bm.name = 'snow'; scene.add(bm);
  const NW = lite ? 70 : 170, wp = new Float32Array(NW * 3), wv = new Float32Array(NW * 3), wl = new Float32Array(NW * 4), pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(wp, 3).setUsage(THREE.DynamicDrawUsage)); pg.setAttribute('aW', new THREE.BufferAttribute(wl, 4).setUsage(THREE.DynamicDrawUsage)); pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const PU = { uCol: FU.uCol, uH: { value: 400 } }, puffs = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: PU, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute vec4 aW; uniform float uH; varying float vA, vS; void main() { float k = aW.x / max(aW.y, 0.01); vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aW.x >= aW.y ? 0.0 : aW.w * smoothstep(0.0, 0.12, k) * (1.0 - k); vS = aW.z; gl_Position = projectionMatrix * mv; gl_PointSize = vA < 0.004 ? 0.0 : clamp(aW.z * (0.5 + 1.6 * k) * uH / -mv.z, 1.0, 260.0); }`,
    fragmentShader: `uniform vec3 uCol; varying float vA, vS; float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() { vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0; if (r > 1.0) discard; float g = 0.55 + 0.45 * h(floor(gl_PointCoord * 14.0) + vS * 91.0); gl_FragColor = vec4(uCol, vA * (1.0 - r) * (1.0 - r * 0.4) * g); }` })); puffs.frustumCulled = false; puffs.renderOrder = 8; puffs.name = 'snow'; scene.add(puffs);
  let bi = 0, wi = 0, live = 0;
  const lump = (x, y, z, vx, vy, vz, s, fl) => { const k = bi++ % NB; bp.set([x, y, z], k * 3); bv.set([vx, vy, vz], k * 3); bl.set([0, s, fl, r()], k * 4); live = 4; };
  const puff = (x, y, z, vx, vy, vz, s, life, a) => { const k = wi++ % NW; wp.set([x, y, z], k * 3); wv.set([vx, vy, vz], k * 3); wl.set([0, life, s, a], k * 4); live = Math.max(live, life + 0.2); };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), gy = (x, z) => HT?.at(x, z) ?? P.terrainY(x, z);
  const hashR = T.roofs.map(R => { const p = T.plots.find(q => q.id === R.id); return p ? { R, h: 0, p } : null; }).filter(Boolean); let lastSl = 0, gustT = 3, ridgeT = 0;
  function slide(R, side, cam) {             // the sheet goes over the eave: a line of slabs, their crash and the smoke of it
    const front = R.type === 'gableFront', nx = (front ? R.u[0] : R.v[0]) * side, nz = (front ? R.u[1] : R.v[1]) * side, tx = front ? R.v[0] : R.u[0], tz = front ? R.v[1] : R.u[1], [a0, a1, b0, b1] = R.rect, off = (front ? (side > 0 ? a1 : -a0) : (side > 0 ? b1 : -b0)) + 0.4, lo = front ? b0 : a0, hi = front ? b1 : a1, dp = clamp(U.snA.value[2] * 6, 0.25, 1);
    for (let i = 0; i < (lite ? 14 : 30); i++) { const t = lo + (hi - lo) * r(), x = R.c[0] + nx * off + tx * t, z = R.c[1] + nz * off + tz * t; lump(x, R.e - 0.1 + r() * 0.5, z, nx * (0.9 + r()), -0.4 - r() * 1.6, nz * (0.9 + r()), (0.09 + 0.36 * r() * r()) * dp + 0.03, gy(x, z)); if (i % 2 === 0) puff(x, R.e, z, nx * 0.8, -1.6, nz * 0.8, 1.1, 1.6 + r(), 0.35); } }

  // ------------------------------------------------ the first cold
  let step = 0;
  function prep(now) {
    if (Z.ready) { if (now && capQ) capStep(1e9); return; }
    if (step++ === 0) {                     // one piece a frame, so the first cold is no hitch
    site = snowSite(P, T); U.snSite.value = tex(site.data, site.NX, site.NZ * 2, THREE.LinearFilter); U.snSB.value.set([site.x0, site.z0, 1 / (site.NX * site.C), 1 / (site.NZ * site.C)]);
    if (!now) return; }
    if (step === 2 || now) { townH = HT = snowHeights(P, T); townH.tex = tex(HT.data, HT.NX, HT.NZ, THREE.NearestFilter); if (o.land) { const S = o.land; landH = { tex: S.tex ?? tex(S.data, S.NX, S.NZ, THREE.NearestFilter), NX: S.NX, NZ: S.NZ, C: S.C, x0: S.x0, z0: S.z0, scale: 2048, off: 6 }; }
    ground(townH); for (const e of hashR) { const k = site.at(e.p.cx, e.p.cz); e.h = site.data[k + site.NX * site.NZ * 4] / 255; }
    if (!now) return; }
    if (step === 3 || now) { buildIce(); heaps = makeHeaps(THREE, scene, planHeaps(P, T, townH, site), U); if (!now) return; }
    Z.ready = true; capQ = capList(T); capOut = new Map(); for (const c of propCaps()) capQ.push(c); if (now) capStep(1e9); }
  // the lanes outside, in stretches; the sixteen nearest go to the shader, cart lanes first
  const SEGS = []; for (const l of LANES) for (let i = 0; i + 1 < l.pts.length; i++) SEGS.push([...l.pts[i], ...l.pts[i + 1], l.kind < 3 || l.kind === 5]); for (const w of OUTWAYS) for (let i = 0; i + 1 < w.length; i++) SEGS.push([...w[i], ...w[i + 1], false]);
  const near16 = (x, z) => SEGS.map(s => { const dx = s[2] - s[0], dz = s[3] - s[1], t = clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1)); return [Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t), s]; }).sort((a, b) => a[0] - b[0]).slice(0, 16).map(e => e[1]).sort((a, b) => b[4] - a[4]);
  function ground(H) { GU.snH.value = H.tex; GU.snHB.value.set(H.x0, H.z0, 1 / (H.NX * H.C), 1 / (H.NZ * H.C)); GU.snHN.value.set(H.NX, H.NZ, H.scale, H.off); }

  // ------------------------------------------------ the frame (from weather.mjs, after the rain's own)
  let heaps = null, tAt = [1e9, 1e9], iceWas = -1, boot = 0, foot = 1, lx = 1e9, lz = 1e9, walked = 0, press = 0; const spots = [];
  function update(dt, e) {
    const c = e.W.cold, S = e.W.S, A = U.snA.value, B = U.snB.value, C = U.snC.value, day = e.day, sun = e.sun; Z.fall = c.fall;
    const some = c.sn > 0.0004 || c.rs > 0.0004 || c.rn > 0.0004, any = some || S > 0.01 || c.hoar > 0.01 || c.hs > 0.004;
    if (boot < 3) { boot++; if (boot === 3) for (const m of [near, wide, flakes, bm, puffs]) m.visible = false; }                                    // drawn empty in the first frames, so their shaders are ready long before the first snow
    if (!Z.ready && (any || e.W.T < 3)) prep(o.booting?.() ?? !Z.seen); Z.seen = true; if (!Z.ready) return; if (capQ) capStep(some ? 6 : 2);
    if ((any || S > 0) && (!FL.R.tex || FL.R.dirty)) { FL.R.dirty = false; FL.roofMap(); }
    if (FL.R.tex) { U.snRoof.value = FL.R.tex; U.snRB.value.set([FL.R.b.x, FL.R.b.y, FL.R.b.z, FL.R.b.w]); U.snE.value[2] = 1; }
    A[0] = c.sn; A[1] = c.pw; A[2] = c.rs; A[3] = c.rn; B[0] = c.sl; B[1] = c.tr; B[2] = c.slush; B[3] = Math.max(0, c.hoar - 0.02) * (some ? 0.5 : 1); C[0] = c.me; U.snE.value[0] = c.hs; U.snE.value[1] = c.fz;
    { const d = day?.D.sunDir; if (d) { const l = Math.hypot(d.x, d.z) || 1; if (d.y > 0.02) { C[1] += (d.x / l * 0.5 - C[1]) * 0.02; C[2] += (0.86 - C[2]) * 0.02; } } }                                                // the thaw comes from the south, leaning after the sun
    if (WU.uIcy) WU.uIcy.value = c.fz; const wu = M.water.userData.u; if (wu.uIce) wu.uIce.value.set(sm(0.7, 9, c.fd), sm(8, 22, c.fd), clamp(c.sn * 12), c.hoar); Z.ice = sm(8, 22, c.fd);
    if (Z.ice !== iceWas) { iceWas = Z.ice; const D = o.ducks?.(Z.ice > 0.45); if (wu.uDuck && D) wu.uDuck.value.set(D[0], D[1], 3.4 * sm(0, 0.45, Z.ice), 0); }                            // the mallards keep one hole open with their paddling
    if (e.hemi) { const cv = sm(0.004, 0.05, c.sn); e.hemi.groundColor.lerp(e.hemi.color, 0.55 * cv); e.hemi.intensity *= 1 + cv * (0.05 + 0.4 * e.nightK); }                      // the ground gives the light back: brighter undersides, pale winter nights
    camera.getWorldPosition(FU.uCam.value); const cam = FU.uCam.value, pos = o.pos(), outNow = !o.inTown(pos.x, pos.z);
    if (outNow !== out) { out = outNow; if (landH) ground(out ? landH : townH), GU.snHok.value = out ? 1 : 0; }
    if (heaps) { const h = c.hp ?? c.sn * c.tr; heaps.update(h, clamp(0.15 + 0.6 * c.slush + 0.5 * (1 - sm(0, 1, c.sn / Math.max(0.01, h))))); }
    if (outNow && Math.hypot(cam.x - tAt[0], cam.z - tAt[1]) > 4) { tAt = [cam.x, cam.z]; const L = near16(cam.x, cam.z), V = U.snT.value; L.forEach((s, i) => { V[i * 4] = s[0]; V[i * 4 + 1] = s[1]; V[i * 4 + 2] = s[2] - s[0]; V[i * 4 + 3] = s[3] - s[1]; }); U.snTn.value[0] = L.length; U.snTn.value[1] = L.filter(s => s[4]).length; }
    // flakes
    flakes.visible = S > 0.008 || boot < 3; if (S > 0.008) { const sp = 0.85 + 0.45 * S, wr = (v, m) => ((v % m) + m) % m, vx = e.vx * 0.75, vz = e.vz * 0.75; FU.uFall.value = (FU.uFall.value + sp * dt) % (FB[1] * 16); FU.uT.value = (FU.uT.value + dt) % 3600; FU.uDrift.value.set(wr(FU.uDrift.value.x + vx * dt, FB[0]), wr(FU.uDrift.value.y + vz * dt, FB[2]));
      FU.uK.value = Math.min(1, S * 8); FU.uFar.value = e.far; fg.instanceCount = Math.ceil(NF * clamp(0.1 + 1.05 * S) * Math.min(1, S * 10)); }
    FU.uCol.value.copy(e.air).multiplyScalar(0.98); { const hh = o.halfH?.() ?? 400; FU.uPx.value = 1 / (hh * camera.projectionMatrix.elements[5]); PU.uH.value = hh * camera.projectionMatrix.elements[5]; }
    // the sheet follows in whole cells
    const deep = some && Math.abs(cam.y - pos.y) < 4; near.visible = wide.visible = deep || boot < 3;
    if (deep) { const g1 = Q.c1 * 2, g2 = Q.c2 * 2; near.material.userData.u.uO.value.set(Math.round(cam.x / g1) * g1, Math.round(cam.z / g1) * g1, Q.c1, 0); const w = wide.material.userData.u; w.uO.value.set(Math.round(cam.x / g2) * g2, Math.round(cam.z / g2) * g2, Q.c2, 0); w.uIn.value.set(near.material.userData.u.uO.value.x, near.material.userData.u.uO.value.y, r1 - 0.02, 0);
      near.material.userData.u.uSpark.value.copy(sun.color).multiplyScalar(Math.min(2.2, sun.intensity) * 0.6); }
    for (const q of caps) q.m.visible = some && !(out && Math.hypot(q.x - cam.x, q.z - cam.z) > 200) && Math.hypot(q.x - cam.x, q.z - cam.z) < (lite ? 85 : 190);
    if (ice) { ice.visible = c.ic > 0.03; icU.uIc.value = sm(0.03, 1, c.ic); }
    // your steps
    Z.high = !outNow && Math.abs(pos.y - gy(pos.x, pos.z)) > 0.6;                                                                     // up on the walls or a terrace: no prints in the street below
    const gr = Z.high ? null : o.walker?.(), sn = c.sn; if (gr && o.grounded() && sn > 0.006) { const d = Math.hypot(gr.x - lx, gr.z - lz); if (d > 3) { lx = gr.x; lz = gr.z; } else if (d > 0.62) { const yaw = Math.atan2(gr.x - lx, gr.z - lz), sx = Math.cos(yaw) * 0.09 * foot, sz = -Math.sin(yaw) * 0.09 * foot; print(gr.x + sx, gr.z + sz, yaw + foot * 0.1, foot, 1); foot = -foot; lx = gr.x; lz = gr.z; } } else if (gr) { lx = gr.x; lz = gr.z; }
    if (deep) { const mv = Math.abs(cam.x - pAt[0]) > 3 || Math.abs(cam.z - pAt[1]) > 3; if (mv || Math.abs(c.fall - pFall) > 0.004) { if (mv) pAt = [Math.round(cam.x), Math.round(cam.z)]; pFall = c.fall; GU.snPrB.value.set(pAt[0] - PW / 2, pAt[1] - PW / 2, 1 / PW, pTotal ? 1 : 0); drawPrints(true); } else if (pNew) { GU.snPrB.value.w = 1; drawPrints(false); } }
    if (c.sn < 0.0008 && pTotal && S === 0) { pTotal = pn = pNew = 0; GU.snPrB.value.w = 0; }
    // the roofs let go
    if (c.sl > lastSl && c.sl - lastSl < 0.2 && c.rs > 0.02) for (const q of hashR) { const at = (q.h * 0.92 + 0.02) / 1.08; if (at > lastSl && at <= c.sl && Math.hypot(q.R.c[0] - cam.x, q.R.c[1] - cam.z) < 55 && q.R.tan > 0.35) { slide(q.R, 1); if (q.R.type !== 'gableFront' || r() < 0.7) slide(q.R, -1); } } lastSl = c.sl;
    // gusts: the branches drop their load, the ridges smoke
    const wd = Math.hypot(e.vx, e.vz); if (some && c.rs > 0.012 && c.pw > 0.15 && wd > 2.4 && (ridgeT -= dt) < 0) { ridgeT = 0.05 + 0.3 / wd; const q = hashR[Math.floor(r() * hashR.length)], R = q.R, d = Math.hypot(R.c[0] - cam.x, R.c[1] - cam.z); if (d < 60 && R.type !== 'hip') { const f = R.type === 'gableFront', L = f ? (R.rect[2] + (R.rect[3] - R.rect[2]) * r()) : (R.rect[0] + (R.rect[1] - R.rect[0]) * r()), tx = f ? R.v[0] : R.u[0], tz = f ? R.v[1] : R.u[1]; puff(R.c[0] + tx * L, R.e + R.rise + 0.2, R.c[1] + tz * L, e.vx * 0.9, 0.25, e.vz * 0.9, 1.6 + r(), 1.5 + r() * 1.6, 0.2 * c.pw); } }
    if (some && c.sn > 0.012 && c.me < 0.8 && (gustT -= dt * (0.3 + wd * 0.35)) < 0) { gustT = 1.6 + r() * 4; const t = P.TREES[Math.floor(r() * P.TREES.length)], [x, z] = t.p; if (Math.hypot(x - cam.x, z - cam.z) < 34 && t.kind !== 'apple') { const a = r() * 6.28, q = 1 + r() * 1.6, X = x + Math.cos(a) * q, Z2 = z + Math.sin(a) * q, y = P.terrainY(x, z) + 4.2 + r() * 2.4; for (let i = 0; i < 5; i++) { lump(X + r() * 0.5, y + r() * 0.4, Z2 + r() * 0.5, e.vx * 0.12, 0, e.vz * 0.12, 0.02 + 0.045 * r(), gy(X, Z2)); puff(X, y - 0.3 * i, Z2, e.vx * 0.3, -0.9 - r(), e.vz * 0.3, 0.5, 1.1 + r(), 0.3); } } }
    if (live > 0) { live -= dt; let n = 0;
      for (let k = 0; k < NB; k++) { const s = bl[k * 4 + 1]; if (s <= 0) continue; bl[k * 4] += dt; const i = k * 3, fl = bl[k * 4 + 2]; if (bp[i + 1] > fl + s * 0.4 + c.sn * 0.5) { bv[i + 1] -= 9.81 * dt; bp[i] += bv[i] * dt; bp[i + 1] += bv[i + 1] * dt; bp[i + 2] += bv[i + 2] * dt; if (bp[i + 1] <= fl + s * 0.4 + c.sn * 0.5) { bl[k * 4] = 0; if (k % 2) puff(bp[i], fl + 0.15, bp[i + 2], bv[i] * 0.5, 0.5 + r() * 0.6, bv[i + 2] * 0.5, 0.5 + s * 3, 0.9 + r() * 0.7, 0.4); } live = Math.max(live, 1); } else if (bl[k * 4] > 400) { bl[k * 4 + 1] = 0; continue; } else live = Math.max(live, 0.5);
        const w = bl[k * 4 + 3], sz = s * Math.min(1, (401 - bl[k * 4]) / 60), fly = bp[i + 1] > fl + s * 0.4 + c.sn * 0.5 ? bl[k * 4] * 3 : w * 6; bm.setMatrixAt(n++, _m.compose(_v.set(bp[i], bp[i + 1], bp[i + 2]), _q.setFromEuler(_e.set(fly, w * 6, fly * 0.6)), _s.set(sz, sz * (s > 0.14 ? 0.3 + 0.2 * w : 0.5 + 0.4 * w), sz * (0.7 + 0.5 * w)))); }
      bm.count = n; bm.visible = n > 0; bm.instanceMatrix.needsUpdate = true; let on = false;
      for (let k = 0; k < NW; k++) { if (wl[k * 4] >= wl[k * 4 + 1]) continue; on = true; wl[k * 4] += dt; const i = k * 3; wv[i + 1] -= 0.5 * dt; wp[i] += wv[i] * dt; wp[i + 1] += wv[i + 1] * dt; wp[i + 2] += wv[i + 2] * dt; } puffs.visible = on; if (on) { pg.attributes.position.needsUpdate = true; pg.attributes.aW.needsUpdate = true; } }
    else if (boot >= 3) { puffs.visible = false; if (bm.count === 0) bm.visible = false; } }
  // the newest prints are kept in the save (centimetres and hundredths)
  Z.save = () => { const L = [], n = Math.min(pn, 600); for (let i = pTotal - n; i < pTotal; i++) { const k = (i % NP) * 6; L.push(Math.round(PR[k] * 100), Math.round(PR[k + 1] * 100), Math.round(PR[k + 2] * 50), PR[k + 3], Math.round(((Z.fall ?? 0) - PR[k + 4]) * 1000)); } return L.length ? L : undefined; };
  Z.load = L => { pTotal = pn = pNew = 0; if (!Array.isArray(L)) return; const f = Z.fall = o.cold().fall; for (let i = 0; i + 4 < L.length && i < 3000; i += 5) { if (!L.slice(i, i + 5).every(Number.isFinite)) continue; print(L[i] / 100, L[i + 1] / 100, L[i + 2] / 50, Math.sign(L[i + 3]) || 1, 1); PR[((pTotal - 1) % NP) * 6 + 4] = f - Math.max(0, L[i + 4]) / 1000; } pFall = -1; };
  // how deep it lies here now (0 indoors is up to the asker): whatever is drawn flat on the ground lifts itself by it
  Z.depth = (x, z) => { const d = U.snA.value[0]; if (!site || d < 0.001) return 0; const k = site.at(x, z); return k < 0 ? d : d * site.data[k] / 100 * (1 - 0.72 * U.snB.value[1] * sm(0.1, 0.8, site.data[k + 1] / 255)); };
  // how slippery it is underfoot 0..1: a frozen puddle, or snow trodden hard on the ways; a hand of fresh snow gives a hold again
  Z.slick = (x, z, puddle) => { const c = o.cold(); if (c.fz < 0.3 || Z.high) return 0; const k = site ? site.at(x, z) : -1, t = k < 0 ? 0 : c.tr * sm(0.1, 0.8, site.data[k + 1] / 255) * (1 - site.data[k + 3] / 255), d = Z.depth(x, z); return sm(0.3, 0.9, c.fz) * Math.max(sm(0.2, 0.7, puddle) * (1 - sm(0.015, 0.05, d)), d > 0.004 ? 0.4 * sm(0.45, 0.95, t) * (1 - 0.6 * c.pw) : 0); };
  Object.assign(Z, { update, prep, near, wide, caps, flakes, puffs, slide, print, U, GU, iceMesh: () => ice, roofs: () => hashR, count: () => pTotal, tris: () => caps.reduce((a, q) => a + q.m.geometry.attributes.position.count / 3, 0) }); return Z;
}
