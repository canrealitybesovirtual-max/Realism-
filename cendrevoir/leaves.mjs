// Cendrevoir: the town's fallen leaves, one by one. Every leaf lying about keeps its own place in a bucket's instance buffer
// (vibes.mjs lays them round the trunks and along the walls; November's thick carpet is laid here), so a leaf that moves is
// the same leaf in another place, and the way you kicked through a drift stays as you left it.
// - Near you up to a few hundred are alive (leafphys.mjs: plates in the air): shed from the crowns, more in a gust; tipped up
//   and bowled along by the street's gusts, banked against walls and kerbs, whirled in the lee of corners; kicked aside by
//   your feet. Soaked ones lie flat and dark; the gutter streams carry them down to the grates.
// - On the canal they ride the live water, drift down to the lock gates, are pushed about by hulls, ducks, swans and the
//   wind, turn brown and go down after some days. Those near you are at the front of the same buffer: nothing is swapped.
// A live leaf is drawn by the same shader from the same numbers as a lying one: waking and settling cannot be seen.
import { makePlates, character, stepPlate, gust, eddies } from './leafphys.mjs';
import { WATER, WAVE_GLSL } from './watersim.mjs';
import { SPECIES } from './season.mjs';

// outlines: the radius at eight angles from the tip round to the stalk (mirrored), half lengths; plane (five lobes), lime (a heart), a chestnut's leaflet, oak, apple
const RAD = [[1, 0.6, 0.95, 0.52, 0.8, 0.52, 0.5, 0.42], [1, 0.8, 0.74, 0.74, 0.78, 0.82, 0.78, 0.6], [1, 0.74, 0.5, 0.42, 0.38, 0.42, 0.6, 0.86], [1, 0.72, 0.52, 0.4, 0.42, 0.42, 0.62, 0.9], [1, 0.76, 0.6, 0.54, 0.55, 0.6, 0.72, 0.84]];
const TONE = [[0.62, 0.36, 0.1], [0.55, 0.42, 0.13], [0.45, 0.3, 0.12], [0.5, 0.5, 0.18], [0.66, 0.46, 0.15]], TONE2 = [[0.5, 0.33, 0.13], [0.46, 0.27, 0.1], [0.55, 0.42, 0.15], [0.38, 0.24, 0.12], [0.5, 0.36, 0.12]];
const FTONE = [[0.58, 0.32, 0.025], [0.69, 0.43, 0.03], [0.39, 0.13, 0.025], [0.2, 0.07, 0.018]];
const fract = x => x - Math.floor(x), cl = x => x < 0 ? 0 : x > 1 ? 1 : x;

export function makeLeaves(THREE, o) {
  const { scene, P, T, LIT, M, WIND, WEATHER, RUN, LOCK, BOATS, ducks, swans, TREEY, camera, clouds, lite } = o, C = P.CANAL, WU = M.weatherU;
  // the parapets' colliders stand higher than the stone (so nobody climbs them): on top it is the coping that counts
  const ray = (x, y, z) => { const h = o.ray(x, y, z), a = Math.abs(z), W = C.wharf, Z1 = W + C.parapetT; if (h === null || a > Z1 + 0.02 || h < 0.5) return h;
    for (const b of P.BRIDGES) { const e = b.w / 2 - Math.abs(x - b.x); if (e > -0.02 && e < C.parapetT + 0.02) return 0.95 + P.BRIDGE.hump * Math.cos(Math.PI * Math.min(W, a) / (2 * W)) ** 2; } return a > W - 0.02 && h > C.parapetH + 0.2 && h < C.parapetH + 0.4 ? C.parapetH : h; };
  const LIVE = lite ? 190 : 420, NFALL = lite ? 380 : 950, REACH = lite ? 10 : 14, CELL = 32, housed = LIT.housed, W3 = { x: 0, y: 0, z: 0 }, rnd = Math.random;
  // ------------------------------------------------ the leaf: a fan of fourteen (the first six triangles are the far one), a stalk
  const base = (() => { const p = [0, 0, 0], k = [-1], ix = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; p.push(Math.sin(a), 0, Math.cos(a)); k.push(i <= 7 ? i : 14 - i); }
    p.push(-0.03, 0, 0, 0.03, 0, 0, 0.05, 0, -0.55); k.push(9, 9, 9); const far = [0, 2, 5, 7, 9, 12]; far.forEach((a, i) => ix.push(0, a + 1, far[(i + 1) % 6] + 1)); for (let i = 0; i < 14; i++) ix.push(0, i + 1, (i + 1) % 14 + 1); ix.push(15, 16, 17);
    return { pos: new THREE.Float32BufferAttribute(p, 3), k: new THREE.Float32BufferAttribute(k, 1), nor: new THREE.Float32BufferAttribute(new Array(18).fill([0, 1, 0]).flat(), 3), ix: new THREE.Uint16BufferAttribute(ix, 1) }; })();
  const NEAR = [18, 45], FAR = [0, 18], uRad = { value: RAD.flat() }, uDay = { value: 0 }, uFT = { value: 0 };
  function geo(n, names, arrs) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', base.pos); g.setAttribute('normal', base.nor); g.setAttribute('aK', base.k); g.setIndex(base.ix); names.forEach((s, i) => { const a = new THREE.InstancedBufferAttribute(arrs[i], 4); g.setAttribute(s, a); }); g.instanceCount = n; return g; }
  const VD0 = float => `attribute float aK; attribute vec4 aC${float ? ', aF, aR' : ', aP, aQ'}; uniform float uRad[40]; uniform float uWetL; varying vec3 vL, vLC; varying float vW;
        vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
        ${float ? 'uniform float uDay, uFT, uWvD;\n' + WAVE_GLSL : ''}
        `, VB0 = float => `
        int kd = int(aC.w); vW = ${float ? '0.45' : 'uWetL'}; float cu = fract(aC.w) * 0.6 * (1.0 - 0.85 * vW);
        vec3 lp = aK > 8.5 ? position - vec3(0.0, 0.0, uRad[kd * 8 + 7]) : aK < -0.5 ? vec3(0.0) : position * uRad[kd * 8 + int(aK + 0.5)];
        vL = vec3(lp.xz, aK < -0.5 ? 0.0 : 1.0); lp.y = cu * (0.9 * lp.x * lp.x + 0.4 * lp.z * lp.z); vLC = aC.rgb;
        ${float ? `float an = aR.x * 0.5; vec4 aQ = vec4(0.0, sin(an), 0.0, cos(an));
        vec3 fp; { float s = aF.z; if (s < 0.0) { float r = 0.15 + 0.75 * fract(aF.w * 37.1), w = -s * uFT / (0.35 + r) + aF.w * 40.0, d = aF.y < 0.0 ? -1.0 : 1.0; fp = vec3(aF.x + r * cos(w * d), 0.0, aF.y - r * 0.95 * sin(w * d)); aQ = vec4(0.0, sin(an + w * 0.3), 0.0, cos(an + w * 0.3)); }      // caught in the slack water behind a pier: round and round
          else { float x = s > 0.0 ? mod(aF.x + 108.0 + s * uFT + uWvD, 204.0) - 108.0 : aF.x; fp = vec3(x, 0.0, aF.y + 0.15 * sin(x * 0.35 + aF.w * 9.0) * step(0.001, s)); } }
        float age = fract(uDay / (5.0 + 4.0 * aF.w) + aR.z); vLC = mix(vLC * 1.06, vec3(dot(vLC, vec3(0.3, 0.45, 0.1))) * vec3(0.75, 0.5, 0.3), smoothstep(0.25, 0.95, age));                                                                                          // browner every day, then it goes down
        fp.y = ${(C.yWater + 0.02).toFixed(2)} - 0.12 * smoothstep(0.95, 1.0, age); { float lf = wvF(fp.x); if (lf > 0.001) { fp.y += wvH(fp.xz); fp.xz -= lf * wvS(fp.xz).yz * 0.35; } }` : ''}
        vec3 objectNormal = qrot(aQ, normalize(vec3(-1.8 * cu * lp.x, 1.0, -0.8 * cu * lp.z)));`, VT0 = float => float ? 'vec3 transformed = fp + qrot(aQ, lp) * aR.y;' : 'vec3 transformed = aP.xyz + qrot(aQ, lp) * aP.w;';
  const FC0 = `{ float fw = fwidth(vL.x) + fwidth(vL.y), nr = 1.0 - smoothstep(0.05, 0.2, fw), ax = abs(vL.x); vec3 lc = vLC;
          float vein = (1.0 - smoothstep(0.012, 0.035 + fw, ax)) + 0.55 * (1.0 - smoothstep(0.02, 0.1, abs(fract((vL.y - ax * 0.85) * 3.0 + 0.3) - 0.5)));
          lc *= 1.0 + nr * 0.3 * vein; lc *= mix(1.05, 0.8, smoothstep(0.6, 1.0, vL.z));                              // paler ribs, the rim going brown
          vec2 cl = floor(vL.xy * 5.0 + vLC.r * 91.0); lc *= 1.0 - 0.3 * nr * step(0.8, fract(sin(dot(cl, vec2(12.99, 78.23))) * 43758.5));          // spots
          if (!gl_FrontFacing) lc = mix(lc, vec3(dot(lc, vec3(0.333))), 0.3) * 1.15;                                                      // the dull underside
`;
  function material(float) {
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.onBeforeCompile = s => { s.uniforms.uRad = uRad; s.uniforms.uWetL = WU.uWet; if (float) { Object.assign(s.uniforms, WATER.U); s.uniforms.uDay = uDay; s.uniforms.uFT = uFT; }
      s.vertexShader = VD0(float) + s.vertexShader.replace('#include <beginnormal_vertex>', VB0(float)).replace('#include <begin_vertex>', VT0(float));
      s.fragmentShader = 'varying vec3 vL, vLC; varying float vW;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        ${FC0}          diffuseColor.rgb *= lc * (1.0 - 0.42 * vW); }`); };
    m.customProgramCacheKey = () => 'leaf1' + (float ? 'f' : ''); clouds?.(m); return m;
  }
  const matL = material(false), matF = material(true);
  // under the street lamps the light on the ground is a sheet laid over it (nightlights.mjs): after dark the leaves tint what falls on them, or they would drown in it
  const matN = new THREE.ShaderMaterial({ uniforms: { uRad, uWetL: WU.uWet, uK: { value: 0 }, uOld: { value: matL.color }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, fog: true, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
    vertexShader: `#include <fog_pars_vertex>\n${VD0(false)} void main() { ${VB0(false)} ${VT0(false)} vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }`,
    fragmentShader: `uniform float uK; uniform vec3 uOld; varying vec3 vL, vLC; varying float vW;\n#include <fog_pars_fragment>\n void main() { ${FC0} lc = min(lc * uOld * 2.3 * (1.0 - 0.3 * vW), vec3(1.25)); float k = uK;\n#ifdef USE_FOG\n k *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);\n#endif\n gl_FragColor = vec4(mix(vec3(1.0), lc, k), 1.0); } }` });
  const nightly = [], twin = (m, all) => { const w = new THREE.Mesh(m.geometry, matN); w.renderOrder = 6; w.frustumCulled = m.frustumCulled; w.matrixAutoUpdate = false; w.visible = false; scene.add(w); nightly.push({ m, w, all }); };
  // ------------------------------------------------ the buckets: every lying leaf has a slot for good
  const L0 = LIT.list, n0 = L0.length / 9, trees = LIT.trees, bmap = new Map(), B = [], cellOf = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
  const bucket = (x, z) => { const k = cellOf(x, z); let b = bmap.get(k); if (!b) { b = { i: B.length, ids: [], ne: 0, made: 0 }; bmap.set(k, b); B.push(b); } return b; };
  for (let i = 0; i < n0; i++) bucket(L0[i * 9], L0[i * 9 + 2]).ids.push(i);
  const MORE = 15000, hx = (i, n) => fract(Math.sin(i * 0.8191 + n * 57.31) * 43758.5453), treeAt = i => trees[Math.floor(hx(i, 1) * trees.length)]; for (let i = 0; i < MORE * 2; i++) { const t = treeAt(i); bucket(t.p[0], t.p[1]).ne++; }
  const FB = { i: B.length, ids: [], ne: NFALL, made: NFALL }; B.push(FB);                                            // the last one: what has come down since you came
  let N = 0; for (const b of B) { b.nb = b.ids.length; b.n = b.nb + b.ne; b.off = N; N += b.n; }
  const bOf = new Uint16Array(N), next = new Int32Array(N).fill(-1), home = new Float32Array(N * 4), moved = new Uint8Array(N), GN = 300, head = new Int32Array(GN * GN).fill(-1), many = new Uint16Array(GN * GN);
  const gc = (x, z) => { const i = Math.floor(x + 150), j = Math.floor(z + 150); return i < 0 || j < 0 || i >= GN || j >= GN ? -1 : j * GN + i; };
  const put = g => { const b = B[bOf[g]], l = (g - b.off) * 4, c = gc(b.P[l], b.P[l + 2]); if (c < 0) return; next[g] = head[c]; head[c] = g; many[c]++; };
  const take = g => { const b = B[bOf[g]], l = (g - b.off) * 4, c = gc(b.P[l], b.P[l + 2]); if (c < 0) return; let a = head[c], pr = -1; while (a >= 0 && a !== g) { pr = a; a = next[a]; } if (a < 0) return; if (pr < 0) head[c] = next[g]; else next[pr] = next[g]; many[c]--; };
  const touch = (at, l) => { if (at.updateRanges.length > 200) { at.clearUpdateRanges(); at.addUpdateRange(0, at.array.length); } else at.addUpdateRange(l, 4); at.needsUpdate = true; };
  const flush = (g, col) => { const b = B[bOf[g]], l = (g - b.off) * 4; touch(b.aP, l); touch(b.aQ, l); if (col) touch(b.aC, l); const s = b.g.boundingSphere, d = Math.hypot(b.P[l] - s.center.x, b.P[l + 1] - s.center.y, b.P[l + 2] - s.center.z) + 0.3; if (d > s.radius) s.radius = d; };
  const pack = (k, cu) => k + Math.min(0.98, Math.max(0.02, cu));
  for (const b of B) {
    b.P = new Float32Array(b.n * 4); b.Q = new Float32Array(b.n * 4); b.C = new Float32Array(b.n * 4); b.r = new Float32Array(0); bOf.fill(b.i, b.off, b.off + b.n);
    let s3 = 5 + b.i * 77; for (let i = b.nb - 1; i > 0; i--) { s3 = (s3 * 16807) % 2147483647; const j = s3 % (i + 1), q = b.ids[i]; b.ids[i] = b.ids[j]; b.ids[j] = q; }      // shuffled: any share of them can be drawn
    b.ids.forEach((id, l) => { const e = id * 9, a = L0[e + 4] / 2, up = hx(id, 3) < 0.34, cu = 0.15 + hx(id, 4) * 0.8, s = L0[e + 3], q = l * 4; b.P[q] = L0[e]; b.P[q + 1] = L0[e + 1] + (up ? cu * 0.2 * s : 0); b.P[q + 2] = L0[e + 2]; b.P[q + 3] = s; const sa = Math.sin(a), ca = Math.cos(a); b.Q.set(up ? [sa, 0, ca, 0] : [0, sa, 0, ca], q); b.C.set([L0[e + 5], L0[e + 6], L0[e + 7], pack(L0[e + 8], cu)], q); });
    b.g = geo(b === FB ? NFALL : b.nb, ['aP', 'aQ', 'aC'], [b.P, b.Q, b.C]); b.aP = b.g.attributes.aP; b.aQ = b.g.attributes.aQ; b.aC = b.g.attributes.aC;
    { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let l = 0; l < b.nb; l++) { const x = b.P[l * 4], y = b.P[l * 4 + 1], z = b.P[l * 4 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      if (!b.nb) { x0 = x1 = y0 = y1 = z0 = z1 = 0; } b.g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.3); b.g.boundingBox = new THREE.Box3(new THREE.Vector3(x0 - 0.3, y0 - 0.3, z0 - 0.3), new THREE.Vector3(x1 + 0.3, y1 + 0.3, z1 + 0.3)); }
    b.m = new THREE.Mesh(b.g, matL); b.m.receiveShadow = true; b.m.frustumCulled = b !== FB; b.m.matrixAutoUpdate = false; scene.add(b.m); twin(b.m, b === FB); b.count = b === FB ? NFALL : b.nb;
    for (let l = 0; l < b.nb; l++) { home.set([b.P[l * 4], b.P[l * 4 + 1], b.P[l * 4 + 2], b.P[l * 4 + 3]], (b.off + l) * 4); put(b.off + l); } b.ids = null;
  }
  // ------------------------------------------------ the live ones
  const A = makePlates(LIVE + 1), lP = new Float32Array(LIVE * 4), lC = new Float32Array((LIVE + 1) * 4), gid = new Int32Array(LIVE + 1), st = new Uint8Array(LIVE + 1), tm = new Float32Array(LIVE + 1), age = new Float32Array(LIVE + 1), TQ = new Float32Array((LIVE + 1) * 4), ty = new Float32Array(LIVE + 1), rn = new Int16Array(LIVE + 1), gyA = new Float32Array(LIVE + 1); let n = 0, air = 0;
  const lg = geo(0, ['aP', 'aQ', 'aC'], [lP, A.q.subarray(0, LIVE * 4), lC.subarray(0, LIVE * 4)]), lm = new THREE.Mesh(lg, matL), LR = [0, 1, 2].map(() => ({ start: 0, count: 0 })), LA = ['aP', 'aQ', 'aC'].map(k => lg.attributes[k]); lg.setDrawRange(...NEAR); for (const a of LA) a.setUsage(THREE.DynamicDrawUsage); lm.frustumCulled = false; lm.receiveShadow = true; lm.matrixAutoUpdate = false; scene.add(lm); twin(lm, true);
  const AIR = 0, SETTLE = 1, STREAM = 2;
  const drop = i => { const j = --n; if (i === j) return; for (const [a, w] of COPY) a.copyWithin(i * w, j * w, j * w + w); }, COPY = [[A.p, 3], [A.v, 3], [A.q, 4], [A.w, 3], [A.kn, 1], [A.ks, 1], [A.kb, 1], [A.ba, 1], [A.kc, 1], [A.s, 1], [lC, 4], [gid, 1], [st, 1], [tm, 1], [age, 1], [TQ, 4], [ty, 1], [rn, 1], [gyA, 1]];
  // a lying leaf starts to move
  function wake(g, vx, vy, vz, wx, wy, wz) {
    if (n >= LIVE) return -1; const b = B[bOf[g]], l = (g - b.off) * 4, i = n++, k = i * 3; take(g);
    A.p[k] = b.P[l]; A.p[k + 1] = b.P[l + 1]; A.p[k + 2] = b.P[l + 2]; A.v[k] = vx; A.v[k + 1] = vy; A.v[k + 2] = vz; A.w[k] = wx; A.w[k + 1] = wy; A.w[k + 2] = wz; for (let c = 0; c < 4; c++) { A.q[i * 4 + c] = b.Q[l + c]; lC[i * 4 + c] = b.C[l + c]; }
    character(A, i, b.P[l + 3], rnd(), rnd(), rnd(), rnd()); gid[i] = g; st[i] = AIR; tm[i] = 0; age[i] = 1; gyA[i] = b.P[l + 1] - 0.012; b.P[l + 3] = 0; touch(b.aP, l); moved[g] = 1; if (b === FB) busy[g - FB.off] = 1; return i;
  }
  // and is lying again, in its own slot
  function lay(i) {
    const g = gid[i], b = B[bOf[g]], l = (g - b.off) * 4; b.P[l] = A.p[i * 3]; b.P[l + 1] = A.p[i * 3 + 1]; b.P[l + 2] = A.p[i * 3 + 2]; b.P[l + 3] = A.s[i]; for (let c = 0; c < 4; c++) { b.Q[l + c] = A.q[i * 4 + c]; b.C[l + c] = lC[i * 4 + c]; } put(g); flush(g, b === FB); if (b === FB) born[g - b.off] = ++stamp; drop(i);
  }
  const born = new Int32Array(NFALL); let stamp = 0, ringAt = 0;                                // the ones that came down: a slot is used again when its leaf is old and out of your sight
  function freeSlot() { let best = -1, bs = 1e9; for (let q = 0; q < 60; q++) { ringAt = (ringAt + 1) % NFALL; const l = ringAt * 4, g = FB.off + ringAt; if (busy[ringAt]) continue; if (FB.P[l + 3] === 0) return ringAt; if (seen(FB.P[l], FB.P[l + 2])) continue; if (born[ringAt] < bs) { bs = born[ringAt]; best = ringAt; } } if (best >= 0) take(FB.off + best); return best; }
  const busy = new Uint8Array(NFALL), VD = new THREE.Vector3(), VP = new THREE.Vector3(), seen = (x, z) => { const dx = x - VP.x, dz = z - VP.z, d = Math.hypot(dx, dz); return d < 45 && (d < 2.5 || (dx * VD.x + dz * VD.z) / d > 0.35); };
  // ------------------------------------------------ the ground under them: rays down onto the town's colliders, kept in a 12.5 cm grid round you
  const Q = 0.125, QN = 256, tag = [new Int32Array(QN * QN).fill(-1), new Int32Array(QN * QN).fill(-1)], val = [new Float32Array(QN * QN), new Float32Array(QN * QN)]; let rays = 0;
  const canal = (x, z) => Math.abs(z) < C.water + 0.1 && x > C.wharfX[0] && x < C.lock.x1 && !P.BRIDGES.some(onB, x), onB = function (b) { return Math.abs(this - b.x) < b.w / 2; };
  function cell(x, z, hi) {
    const i = Math.floor(x / Q), j = Math.floor(z / Q), k = (j & QN - 1) * QN + (i & QN - 1), t = (i + 4096) * 8192 + j + 4096, cx = (i + 0.5) * Q, cz = (j + 0.5) * Q, tr = P.terrainY(cx, cz);
    if (tag[hi][k] !== t) { if (rays > 150) return LIT.canalY(x, z) ?? P.terrainY(x, z); rays++; const b0 = LIT.canalY(cx, cz) ?? tr, h = ray(cx, b0 + (hi ? 8 : 1.7), cz); tag[hi][k] = t; val[hi][k] = h === null ? b0 : h; }
    return val[hi][k] + P.terrainY(x, z) - tr;
  }
  // a shop's awning (clutter.mjs AW): canvas sloping out from the wall, until it is wound in
  const awn = o.cover?.AW.list ?? [], nearA = []; let folded = false; const SL = { x: 0, z: 0 };
  function awning(x, z, L) { if (folded) return null; for (let i = 0; i < L.length; i++) { const w = L[i], ex = x - w.a[0], ez = z - w.a[2], a = ex * w.t[0] + ez * w.t[1], out = ex * w.n[0] + ez * w.n[1]; if (a < 0 || a > w.L || out < 0.08 || out > w.OUT) continue; const k = w.DROP / (w.OUT - 0.08); SL.x = -k * w.n[0]; SL.z = -k * w.n[1]; return w.y0 - k * (out - 0.08); } return null; }
  // it lay on canvas that is being wound in: down it comes, before your eyes or not
  function fell(g, b, l, vx, vz) { const x = b.P[l], z = b.P[l + 2]; if (Math.hypot(x - VP.x, z - VP.z) < 40 && n < LIVE - 20) wake(g, vx, 0, vz, 2, 0, 2); else { b.P[l + 1] = o.groundAt(x, z) + 0.014; flush(g, false); } }
  // wound in: what lay on it comes down
  function foldAwnings() { for (const w of awn) for (let a = 0; a < w.L + 0.4; a += 0.4) for (const u of [0.1, 0.5, 0.9, 1.35]) { const c = gc(w.a[0] + w.t[0] * a + w.n[0] * u, w.a[2] + w.t[1] * a + w.n[1] * u); if (c < 0) continue; for (let g = head[c], nx; g >= 0; g = nx) { nx = next[g]; const b = B[bOf[g]], l = (g - b.off) * 4, x = b.P[l], z = b.P[l + 2]; if (b.P[l + 1] < P.terrainY(x, z) + 1.6) continue;
      fell(g, b, l, w.n[0] * 0.4, w.n[1] * 0.4); } } }
  let onWater = false;
  function under(x, y, z) {                       // what a leaf at height y would come down on
    onWater = false; if (canal(x, z) || (Math.abs(z) < C.water && y < -0.8)) { onWater = true; return LOCK.levelAt(x); }
    const b0 = LIT.canalY(x, z) ?? P.terrainY(x, z); if (y > b0 + 1.5) { if (nearA.length) { const a = awning(x, z, nearA); if (a !== null && y > a - 0.15) return a; } const h = cell(x, z, 1); if (h <= y + 0.05) return h; } return cell(x, z, 0); }
  // a house wall at (x, z): how deep inside (less than m outside counts), its face in WN
  const WN = { x: 0, z: 0 };
  function wall(x, z, m) { const L = LIT.near(x, z); if (!L) return 0; for (let i = 0; i < L.length; i++) { const q = L[i], dx = x - q.cx, dz = z - q.cz, a = dx * q.ux + dz * q.uz, c = -dx * q.uz + dz * q.ux, pa = q.hw + m - Math.abs(a), pc = q.hd + m - Math.abs(c); if (pa <= 0 || pc <= 0) continue;
      if (pa < pc) { const s = a < 0 ? -1 : 1; WN.x = q.ux * s; WN.z = q.uz * s; return pa; } const s = c < 0 ? -1 : 1; WN.x = -q.uz * s; WN.z = q.ux * s; return pc; } return 0; }
  // ------------------------------------------------ the air: the town's wind (wind.mjs), in gusts, slack behind the houses, turning in their lee
  let t = 0, bv = 2, dx = 0.93, dz = -0.36, sdx = 9, SH = new Float32Array(150 * 150).fill(-1), ED = null; const near = new Int16Array(4), en = { n: 0 }, pv = { x: 0, z: 0, s: 0 }, pp = { x: 0, y: 0, z: 0, ok: false };
  function shelter(x, z) { const i = Math.floor((x + 150) / 2), j = Math.floor((z + 150) / 2); if (i < 0 || j < 0 || i > 149 || j > 149) return 1; const k = j * 150 + i; if (SH[k] >= 0) return SH[k]; const cx = i * 2 - 149, cz = j * 2 - 149; let d = 1; while (d < 9 && !housed(cx - dx * d, cz - dz * d)) d++; return SH[k] = d >= 9 ? 1 : 0.28 + 0.07 * d; }
  function wind(x, y, z, gy) {                            // -> W3
    const gu = gust(x, z, t, dx, dz) * bv, v = gu * shelter(x, z) * (0.5 + 0.5 * cl((y - gy) / 0.7)); W3.x = dx * v; W3.y = 0; W3.z = dz * v;
    for (let i = 0; i < en.n; i++) { const e = ED[near[i]], ex = x - e.x, ez = z - e.z, r = Math.hypot(ex, ez); if (r > 2.4 || r < 0.02) continue; const s = 0.8 * gust(e.x, e.z, t, dx, dz) * bv * (r < e.r ? r / e.r : e.r / r) * cl((2.4 - r) / 0.8), k = cl((2 - r) / 1.2); W3.x += (-W3.x * k) + (e.s * ez - 0.3 * ex) / r * s; W3.z += (-W3.z * k) + (-e.s * ex - 0.3 * ez) / r * s; W3.y += (r < 0.7 ? 0.75 : 0.2) * s * cl(1.4 - (y - gy)); }
    if (pv.s > 1.5) { const ex = x - pp.x, ez = z - pp.z, r = Math.hypot(ex, ez); if (r < 1 && y - pp.y < 1.4) { const k = 0.55 * (1 - r); W3.x += pv.x * k; W3.z += pv.z * k; W3.y += pv.s * 0.12 * k; } }            // the draught of you going by
    const w = wall(x, z, 0.35); if (w > 0) { const a = W3.x * WN.x + W3.z * WN.z; if (a < 0) { W3.x -= a * WN.x; W3.z -= a * WN.z; } }
  }
  // ------------------------------------------------ the gutters (runoff.mjs): which stream runs over a square metre
  const RC = new Int16Array(GN * GN).fill(-1); (RUN?.runs ?? []).forEach((r, i) => { for (let s = 0; s <= r.L; s += 0.4) { const c = gc(r.x + r.dx * s, r.z + r.dz * s); if (c >= 0) RC[c] = i; } });
  // ------------------------------------------------ the crowns: where a leaf can let go
  const crowns = []; { const m4 = new THREE.Matrix4(), v = new THREE.Vector3(); for (const c of TREEY.crowns) { const k = SPECIES.indexOf(c.kind); if (k < 0) continue; for (let i = 0; i < c.im.count; i++) { c.im.getMatrixAt(i, m4); const L = new Float32Array(c.G.clusters.length * 4); c.G.clusters.forEach((q, j) => { v.set(q[0], q[1], q[2]).applyMatrix4(m4); L.set([v.x, v.y, v.z, q[3]], j * 4); }); crowns.push({ x: m4.elements[12], z: m4.elements[14], k, L }); } } }
  const S = { amt: [1, 1, 1, 1, 1], col: SPECIES.map(() => [0, 0, 0, 0]), want: 0, share: 1, lie: 1, old: 0, live: 0, air: 0, rays: 0, floats: 0, ms: 0, force: 0 }, nearT = []; let tick = 0;
  function shed(c) {
    if (n >= LIVE - 40 || air > (lite ? 70 : 150)) return; const f = freeSlot(); if (f < 0) return; const j = Math.floor(rnd() * c.L.length / 4) * 4, r = c.L[j + 3] * 0.36, a = rnd() * 6.283, x = c.L[j] + Math.cos(a) * r, z = c.L[j + 2] + Math.sin(a) * r; if (wall(x, z, 0.1) > 0) return;
    const i = n++, k = i * 3, q = i * 4; A.p[k] = x; A.p[k + 1] = c.L[j + 1] - rnd() * r; A.p[k + 2] = z; wind(x, 4, z, 0); A.v[k] = W3.x * 0.3; A.v[k + 1] = -0.2; A.v[k + 2] = W3.z * 0.3; for (let e = 0; e < 3; e++) A.w[k + e] = (rnd() - 0.5) * 5; { const p0 = rnd() - 0.5, p1 = rnd() - 0.5, p2 = rnd() - 0.5, p3 = rnd() - 0.5, l = 1 / Math.max(0.05, Math.hypot(p0, p1, p2, p3)); A.q[q] = p0 * l; A.q[q + 1] = p1 * l; A.q[q + 2] = p2 * l; A.q[q + 3] = p3 * l; }
    character(A, i, (0.06 + rnd() * 0.05) * (c.k === 4 ? 0.62 : c.k === 1 ? 0.8 : 1), rnd(), rnd(), rnd(), rnd()); const T0 = TONE[Math.floor(rnd() * 5)], f0 = 0.75 + rnd() * 0.4, F = S.col[c.k], w = F[3]; for (let e = 0; e < 3; e++) lC[q + e] = (T0[e] * (1 - w) + F[e] * w) * f0; lC[q + 3] = pack(c.k, 0.2 + rnd() * 0.75);
    gid[i] = FB.off + f; busy[f] = 1; FB.P[f * 4 + 3] = 0; touch(FB.aP, f * 4); st[i] = AIR; tm[i] = 0; age[i] = 0; gyA[i] = 0;
  }
  function settle(i) {
    const k = i * 3, q = i * 4, x = A.p[k], z = A.p[k + 2], b0 = A.p[k + 1], h0 = ray(x, b0 + 0.25, z), h = h0 !== null && Math.abs(h0 - gyA[i]) < 0.3 ? h0 : gyA[i]; const X = A.q[q], Y = A.q[q + 1], Z = A.q[q + 2], U = A.q[q + 3], up = 1 - 2 * (X * X + Z * Z) < 0, a = Math.atan2(2 * (X * Z + Y * U), 1 - 2 * (X * X + Y * Y)) / 2, sa = Math.sin(a), ca = Math.cos(a);
    let e0 = up ? sa : 0, e1 = up ? 0 : sa, e2 = up ? ca : 0, e3 = up ? 0 : ca; let sx = (P.terrainY(x + 0.2, z) - P.terrainY(x - 0.2, z)) / 0.4, sz = (P.terrainY(x, z + 0.2) - P.terrainY(x, z - 0.2)) / 0.4, tilt = Math.abs(h - P.terrainY(x, z)) < 0.05; if (h > P.terrainY(x, z) + 1.5) { const a = awning(x, z, nearA); if (a !== null && Math.abs(a - h) < 0.05) { sx = SL.x; sz = SL.z; tilt = true; } }
    if (Math.abs(sx) + Math.abs(sz) > 0.02 && tilt) { const l = 1 / Math.hypot(sx, 1, sz), nx = -sx * l, ny = l, nz = -sz * l, m = 1 / Math.hypot(nz, nx, 1 + ny), a0 = nz * m, a2 = -nx * m, a3 = (1 + ny) * m, b0 = a3 * e0 + a0 * e3 - a2 * e1, b1 = a3 * e1 - a0 * e2 + a2 * e0, b2 = a3 * e2 + a0 * e1 + a2 * e3, b3 = a3 * e3 - a0 * e0 - a2 * e2; e0 = b0; e1 = b1; e2 = b2; e3 = b3; }   // flat on a bank, or on a shop's awning
    if (e0 * X + e1 * Y + e2 * Z + e3 * U < 0) { e0 = -e0; e1 = -e1; e2 = -e2; e3 = -e3; } TQ[q] = e0; TQ[q + 1] = e1; TQ[q + 2] = e2; TQ[q + 3] = e3;
    const c = gc(x, z); ty[i] = h + 0.011 + Math.min(0.045, (c >= 0 ? many[c] : 0) * 0.0009 * rnd() * 2) + (up ? fract(lC[q + 3]) * 0.2 * A.s[i] : 0); st[i] = SETTLE; tm[i] = 0;
  }
  // ------------------------------------------------ on the canal: aF (where, how fast it drifts, seed), aR (turn, size, how old), the ones near you first
  const NF = 3400, fF = new Float32Array(NF * 4), fR = new Float32Array(NF * 4), fC = new Float32Array(NF * 4), fX = new Float32Array(NF * 2), fV = new Float32Array(NF * 3), hf = (i, k) => fract(Math.sin(i * 127.1 + k * 311.7) * 43758.5453), K = C.lock; let nf = 0, fscan = 0;
  for (let i = 0; i < NF; i++) { const e = hf(i, 1) < 0.5, side = hf(i, 2) < 0.5 ? -1 : 1, sd = hf(i, 3), u = hf(i, 4), ty = hf(i, 5); let x = -108 + u * 204, z = e ? side * (4.2 + hf(i, 6) * 0.7) : (hf(i, 6) - 0.5) * 8.6, s = 0.035 + 0.085 * (1 - cl((Math.abs(z) - 3.5) / 1.1));
    if (ty < 0.07) { const b = P.BRIDGES[Math.floor(hf(i, 7) * P.BRIDGES.length)]; x = b.x + b.w / 2 + 1.15; z = side * 3.95; s = -0.16; }
    else if (ty < 0.17) { const f = hf(i, 8), a = Math.abs(z); x = K.x0 - 0.35 - (LOCK.vd ?? 1.6) * (1 - a / C.water) - f * f * 3.2; s = 0; }                                         // a raft against the lock's gates
    fF.set([x, z, s, sd], i * 4); const T0 = FTONE[Math.floor(hf(i, 9) * 4)], k0 = 0.8 + hf(i, 10) * 0.35; fC.set([T0[0] * k0, T0[1] * k0, T0[2] * k0, pack([0, 0, 1, 1, 2, 3][Math.floor(hf(i, 11) * 6)], 0.1 + hf(i, 12) * 0.5)], i * 4); fR.set([hf(i, 13) * 6.283, 0.062 + hf(i, 14) * 0.048, hf(i, 15), 0], i * 4); }
  const fg = geo(1300, ['aF', 'aR', 'aC'], [fF, fR, fC]), fm = new THREE.Mesh(fg, matF), FA = ['aF', 'aR', 'aC'].map(k => fg.attributes[k]), FRG = { start: 0, count: 0 }, FRR = { start: 0, count: 0 }; fm.frustumCulled = false; fm.receiveShadow = true; fm.matrixAutoUpdate = false; scene.add(fm);
  const SW = new Float32Array(4), swap = (a, b) => { for (const u of [fF, fR, fC]) for (let c = 0; c < 4; c++) { const s = u[a * 4 + c]; u[a * 4 + c] = u[b * 4 + c]; u[b * 4 + c] = s; } for (const at of FA) { touch(at, a * 4); touch(at, b * 4); } }, wob = (x, sd) => 0.15 * Math.sin(x * 0.35 + sd * 9), mod = (a, m) => ((a % m) + m) % m;
  function fpos(i) { const e = i * 4, s = fF[e + 2]; if (s < 0) { const r = 0.15 + 0.75 * fract(fF[e + 3] * 37.1), w = -s * uFT.value / (0.35 + r) + fF[e + 3] * 40, d = fF[e + 1] < 0 ? -1 : 1; W3.x = fF[e] + r * Math.cos(w * d); W3.z = fF[e + 1] - r * 0.95 * Math.sin(w * d); W3.y = fR[e] + w * 0.6; return; } W3.x = s > 0 ? mod(fF[e] + 108 + s * uFT.value + WATER.U.uWvD.value, 204) - 108 : fF[e]; W3.z = fF[e + 1] + (s > 0 ? wob(W3.x, fF[e + 3]) : 0); W3.y = fR[e]; }
  const fput = (i, x, z, s) => { const e = i * 4; fF[e + 2] = s; fF[e] = s > 0 ? x - s * uFT.value - WATER.U.uWvD.value : x; fF[e + 1] = z - (s > 0 ? wob(x, fF[e + 3]) : 0); };
  const edge = x => { for (const b of P.BRIDGES) if (Math.abs(x - b.x) < b.w / 2 + 0.1) return C.water - P.BRIDGE.pier - 0.07; return C.water - 0.07; };
  function flive(i) { fpos(i); if (i !== nf) swap(i, nf); const j = nf++; fX[j * 2] = W3.x; fX[j * 2 + 1] = W3.z; fV[j * 3] = fV[j * 3 + 1] = fV[j * 3 + 2] = 0; fR[j * 4] = W3.y; fput(j, W3.x, W3.z, 0); }
  // one that came down on the water: it takes the place of one far off
  function toWater(i) {
    const cnt = fg.instanceCount; let j = -1; const x = A.p[i * 3], z = A.p[i * 3 + 2]; if (x < K.x0 - 0.5 && x > -108 && cnt > nf + 20) for (let q = 0; q < 24; q++) { const c = nf + Math.floor(rnd() * (cnt - nf)); fpos(c); if (!seen(W3.x, W3.z) || Math.abs(W3.x - VP.x) > 40) { j = c; break; } }
    if (j >= 0) { const e = j * 4, X = A.q[i * 4], Y = A.q[i * 4 + 1], Z = A.q[i * 4 + 2], U = A.q[i * 4 + 3], s = fF[e + 3]; fC.set(lC.subarray(i * 4, i * 4 + 4), e); fR[e] = Math.atan2(2 * (X * Z + Y * U), 1 - 2 * (X * X + Y * Y)); fR[e + 1] = A.s[i]; fR[e + 2] = 1 - fract(uDay.value / (5 + 4 * s)); fput(j, x, z, 0); flive(j); fV[(nf - 1) * 3] = A.v[i * 3] * 0.3; fV[(nf - 1) * 3 + 1] = A.v[i * 3 + 2] * 0.3; for (const at of FA) touch(at, (nf - 1) * 4); WATER.drop(x, z, 0.12, 0.004); }
    gone(i);
  }
  // over a moored boat it goes into the hold or under the thwarts, not through the bottom
  const aboard = (x, z) => { for (const b of BOATS.list) { if (!b.g.visible) continue; const ex = x - b.x, ez = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw), al = (ex * c - ez * s) / (b.len / 2), ac = (ex * s + ez * c) / (b.beam / 2); if (Math.abs(al) < 1 && Math.abs(ac) < Math.sqrt(1 - al * al * al * al)) return true; } return false; };
  function gone(i) { const g = gid[i]; if (g >= FB.off) busy[g - FB.off] = 0; drop(i); }                                        // (a lying leaf blown into the canal: its place stays empty until you are away)
  function floats(dt) {
    uFT.value += dt; const wy = Math.abs(VP.z) < 26 && VP.x > -125 && VP.x < 112; fg.setDrawRange(...(wy && !lite ? NEAR : FAR)); if (!wy && !nf) return; const cnt = fg.instanceCount, R = lite ? 9 : 14, cap = lite ? 90 : 260;
    if (wy) for (let q = 0; q < 90 && cnt > nf; q++) { fscan = fscan + 1 < cnt ? fscan + 1 : nf; if (fscan < nf || nf >= cap) continue; const s = fF[fscan * 4 + 2]; fpos(fscan); if (Math.abs(W3.x - VP.x) < R) flive(fscan); }
    for (let i = nf - 1; i >= 0; i--) {
      let x = fX[i * 2], z = fX[i * 2 + 1], u = fV[i * 3], w = fV[i * 3 + 1], r = fV[i * 3 + 2]; const e = 0.15, sx = (WATER.s(x + e, z) - WATER.s(x - e, z)) / 0.3, sz = (WATER.s(x, z + e) - WATER.s(x, z - e)) / 0.3, zm0 = edge(x), byWall = Math.abs(z) > zm0 - 0.12, gu = gust(x, z, t, dx, dz) * bv * 0.022;
      u += ((WATER.flow(x, z) + dx * gu - u) * (byWall ? 0.5 : 1.1) - 9.81 * sx * 0.4) * dt; w += ((dz * gu + 0.012 * Math.sin(t * 0.2 + fF[i * 4 + 3] * 40) - w) * 1.1 - 9.81 * sz * 0.4) * dt;
      for (const b of BOATS.list) { if (!b.g.visible) continue; const ex = x - b.x, ez = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw), al = ex * c - ez * s, ac = ex * s + ez * c, hl = b.len / 2 + 0.06, bw = b.beam / 2 * Math.sqrt(Math.max(0.08, 1 - Math.pow(Math.min(1, Math.abs(al) / hl), 4))) + 0.06; if (Math.abs(al) > hl || Math.abs(ac) > bw) continue;
        const sd = ac < 0 ? -1 : 1, pu = bw - Math.abs(ac); x += s * sd * Math.min(pu, 3 * dt); z += c * sd * Math.min(pu, 3 * dt); u = u * 0.8 + s * sd * 0.12; w = w * 0.8 + c * sd * 0.12; r += sd * dt * 3; }
      for (const D of [ducks, swans]) for (const d of D ?? []) { const ex = x - d.x, ez = z - d.z, m = D === swans ? 0.55 : 0.24, l = Math.hypot(ex, ez); if (l > m || l < 1e-3 || (d.y ?? -3.9) > -3.4) continue; const k = (m - l) * 6 * dt / l * 3; u += ex * k * 4; w += ez * k * 4; r += (ex > 0 ? 1 : -1) * dt * 4; }
      const sp = Math.hypot(u, w); if (sp > 1.2) { u *= 1.2 / sp; w *= 1.2 / sp; } x += u * dt; z += w * dt; r += (-r * 0.8 + (byWall ? 0 : 0.03 * Math.sin(fF[i * 4 + 3] * 70))) * dt; const xc = LOCK.clampBoat(x, 0.07); if (xc !== x) { x = xc; u *= 0.2; w *= 0.97; } const zm = edge(x); if (Math.abs(z) > zm) { if (Math.abs(z) - zm > 0.25) { x = fX[i * 2]; u *= -0.2; } else z = Math.sign(z) * zm; w *= -0.1; } if (x < -108) x = -108;
      fX[i * 2] = x; fX[i * 2 + 1] = z; fV[i * 3] = u; fV[i * 3 + 1] = w; fV[i * 3 + 2] = r; fR[i * 4] += r * dt; fput(i, x, z, 0);
      if (Math.abs(x - VP.x) > R + 3 || !wy) { fput(i, x, z, x > K.x0 - 5 ? 0 : 0.035 + 0.085 * (1 - cl((Math.abs(z) - 3.5) / 1.1))); if (i !== nf - 1) { swap(i, nf - 1); fX.copyWithin(i * 2, nf * 2 - 2, nf * 2); fV.copyWithin(i * 3, nf * 3 - 3, nf * 3); } else touch(FA[0], i * 4); nf--; }
    }
    if (nf) { FRG.start = FRR.start = 0; FRG.count = FRR.count = nf * 4; FA[0].updateRanges.push(FRG); FA[1].updateRanges.push(FRR); FA[0].needsUpdate = FA[1].needsUpdate = true; }
  }
  // ------------------------------------------------ the year (season.mjs): how many lie about, their colour, how fast they come down
  let day0 = null;
  function season(Y) {
    const x = Y.sd, early = cl((x - 248) / 20), k = Math.min(1, Y.litter), old = cl((x - 290) / 45) + (x < 120 ? 1 : 0); matL.color.setRGB(1 - 0.42 * Math.min(1, old), 1 - 0.5 * Math.min(1, old), 1 - 0.55 * Math.min(1, old)); S.share = k; S.want = Math.max(0, (Y.litter - 1) / 2);
    SPECIES.forEach((s, i) => { S.amt[i] = x === 275 ? 1 : (s === 'apple' && Y.bloom.apple > 0.02 && x < 200) || x < 248 || Y.leaf[s] < 0.02 ? 0 : early + 3 * Y.falling[s]; const c = Y.leafc[s]; for (let e = 0; e < 3; e++) S.col[i][e] = c.A[e] * 1.15; S.col[i][3] = Math.min(1, c.w * 0.8); });
    const fc = Math.round(Y.litter <= 1 ? 1300 * Y.litter : 1300 + 1050 * (Y.litter - 1)); fg.instanceCount = Math.min(NF, fc); nf = Math.min(nf, fg.instanceCount); fm.visible = fc > 0; FB.m.visible = lm.visible = Y.litter > 0.02;
    if (day0 !== null && Math.abs(Y.day - day0) > 2) { for (let i = n - 1; i >= 0; i--) gone(i); born.fill(0); for (let l = 0; l < NFALL; l++) if (FB.P[l * 4 + 3] > 0) { take(FB.off + l); FB.P[l * 4 + 3] = 0; } FB.aP.clearUpdateRanges(); FB.aP.needsUpdate = true; for (let g = 0; g < FB.off; g++) if (moved[g]) back(g); } day0 = Y.day; counts();
  }
  let buried = false;                       // under the snow: 2 cm hides what lay there before
  function counts() { for (const b of B) { if (b === FB) continue; b.count = S.share < 1 ? Math.floor(b.nb * S.share) : b.nb + Math.floor(b.made * Math.min(1, S.want)); b.g.instanceCount = b.count; b.m.visible = b.count > 0 && !buried; } }
  function back(g) { for (let i = 0; i < n; i++) if (gid[i] === g) return false; const b = B[bOf[g]], l = (g - b.off) * 4, e = g * 4; if (b.P[l + 3] > 0) take(g); b.P[l] = home[e]; b.P[l + 1] = home[e + 1]; b.P[l + 2] = home[e + 2]; b.P[l + 3] = home[e + 3]; moved[g] = 0; put(g); flush(g, false); return true; }
  // November's extra carpet: round every tree and in the lee of the kerbs, a few hundred leaves a frame, once
  let tries = 0, tidy = 0, laid = 0;
  function layMore() {
    for (let q = 0; q < 260 && tries < MORE * 2 && laid < MORE; q++) {
      const i = tries++, t0 = treeAt(i), a = hx(i, 2) * 6.283, r = 0.3 + Math.pow(hx(i, 3), 0.62) * 6.2, x = t0.p[0] + Math.cos(a) * r + 0.55 * hx(i, 4) * 3, z = t0.p[1] + Math.sin(a) * r - 0.18 * hx(i, 5) * 3, cy = LIT.canalY(x, z); if (cy === null || housed(x, z)) continue; const g0 = cy ?? o.groundAt(x, z); if (Math.abs(g0 - P.terrainY(x, z)) > 0.6 && cy == null) continue;                     // not on roofs, stalls or awnings
      const b = bucket(t0.p[0], t0.p[1]), l = (b.nb + b.made) * 4, g = b.off + b.nb + b.made; if (b.made >= b.ne) continue; b.made++; laid++; const s = (0.055 + hx(i, 7) * 0.055) * (t0.kind === 'apple' ? 0.65 : 1), th = hx(i, 8) * 3.1416, up = hx(i, 12) < 0.4, cu = 0.1 + 0.8 * hx(i, 9), T0 = TONE2[Math.floor(hx(i, 10) * 5)], k0 = 0.7 + hx(i, 11) * 0.45, y = g0 + 0.011 + hx(i, 6) * 0.014 + (up ? cu * 0.2 * s : 0);
      b.P[l] = x; b.P[l + 1] = y; b.P[l + 2] = z; b.P[l + 3] = s; b.Q[l] = up ? Math.sin(th) : 0; b.Q[l + 1] = up ? 0 : Math.sin(th); b.Q[l + 2] = up ? Math.cos(th) : 0; b.Q[l + 3] = up ? 0 : Math.cos(th); b.C[l] = T0[0] * k0; b.C[l + 1] = T0[1] * k0; b.C[l + 2] = T0[2] * k0; b.C[l + 3] = pack(Math.max(0, SPECIES.indexOf(t0.kind)), cu); home[g * 4] = x; home[g * 4 + 1] = y; home[g * 4 + 2] = z; home[g * 4 + 3] = s; put(g); flush(g, true); }
    counts();
  }
  // ------------------------------------------------ each frame
  function wakeWind(c, wet, flow) {
    for (let g = head[c], nx; g >= 0; g = nx) { nx = next[g]; const b = B[bOf[g]], l = g - b.off; if (l >= b.count || n >= LIVE - 60) continue; const q = l * 4, x = b.P[q], y = b.P[q + 1], z = b.P[q + 2];
      if (flow > 0.2 && RC[c] >= 0 && Math.abs(y - P.terrainY(x, z)) < 0.06) { const r = RUN.runs[RC[c]], ex = x - r.x, ez = z - r.z, al = ex * r.dx + ez * r.dz, ac = Math.abs(ex * r.dz - ez * r.dx); if (al > 0.5 && al < r.L * Math.min(1, flow * 1.4) && ac < 0.24) { const i = wake(g, 0, 0, 0, 0, 0, 0); if (i >= 0) { st[i] = STREAM; rn[i] = RC[c]; tm[i] = 0.12 + 0.3 * rnd() * rnd(); } continue; } }
      const h = fract(g * 0.61803), th = (1.0 + 1.6 * h) * (1 + 3.5 * wet); wind(x, y + 0.03, z, y); const v = Math.hypot(W3.x, W3.z); if (v < th || rnd() > (v / th - 0.8) * 0.5) continue;
      const u = (0.25 + 0.3 * rnd()) , s = 5 + 9 * rnd(); wake(g, W3.x * u, 0.25 + 0.4 * v * rnd() * 0.6 + W3.y, W3.z * u, W3.z / v * s, (rnd() - 0.5) * 6, -W3.x / v * s); }
  }
  function kick(wet) {                                    // your feet: along with you, up, and out to the side they strike it on
    const s = pv.s, ux = pv.x / s, uz = pv.z / s, r = s > 3.6 ? 0.42 : 0.31, fx = pp.x + ux * 0.18, fz = pp.z + uz * 0.18;
    for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) { const c = gc(fx + a * 0.6, fz + e * 0.6); if (c < 0 || (a && c === gc(fx, fz + e * 0.6)) || (e && c === gc(fx + a * 0.6, fz)) ) continue; for (let g = head[c], nx; g >= 0; g = nx) { nx = next[g]; const b = B[bOf[g]], l = g - b.off; if (l >= b.count) continue; const q = l * 4, ex = b.P[q] - fx, ez = b.P[q + 2] - fz; if (ex * ex + ez * ez > r * r || Math.abs(b.P[q + 1] - pp.y) > 0.3) continue;
        const sd = ex * -uz + ez * ux, h = rnd(), m = Math.min(s, 5.5); if (wet > 0.35) { if (h > 0.3) continue; wake(g, (ux * 0.25 - uz * Math.sign(sd) * 0.2) * m, 0.05, (uz * 0.25 + ux * Math.sign(sd) * 0.2) * m, 0, (h - 0.15) * 12, 0); continue; }
        const f = (0.3 + 0.55 * rnd()) * m, si = Math.sign(sd) * (0.18 + 0.4 * rnd()) * m, k = 6 + 14 * rnd(); wake(g, ux * f - uz * si, (0.12 + 0.3 * rnd()) * m * 0.8, uz * f + ux * si, uz * k + (rnd() - 0.5) * 8, (rnd() - 0.5) * 10, -ux * k + (rnd() - 0.5) * 8); } }
    // the ones already on the move are kicked again
    for (let i = 0; i < n; i++) { const k = i * 3, ex = A.p[k] - fx, ez = A.p[k + 2] - fz; if (st[i] === AIR && A.p[k + 1] - pp.y < 0.12 && A.p[k + 1] - pp.y > -0.2 && ex * ex + ez * ez < r * r * 0.7 && A.v[k] * ux + A.v[k + 2] * uz < s * 0.25) { A.v[k] += ux * s * 0.45; A.v[k + 2] += uz * s * 0.45; A.v[k + 1] += s * 0.2 * rnd(); } }
  }
  function simulate(dt, wet, flow) {
    const steps = Math.max(1, Math.min(4, Math.ceil(dt * 90))), h = dt / steps; air = 0;
    for (let i = n - 1; i >= 0; i--) {
      const k = i * 3, q = i * 4; age[i] += dt; const x0 = A.p[k], y0 = A.p[k + 1], z0 = A.p[k + 2];
      if (st[i] === SETTLE) { const f = 1 - Math.exp(-dt * 11); tm[i] += dt; A.p[k + 1] += (ty[i] - y0) * f; let l = 0; for (let c = 0; c < 4; c++) { const a = A.q[q + c] += (TQ[q + c] - A.q[q + c]) * f; l += a * a; } l = 1 / Math.sqrt(l); for (let c = 0; c < 4; c++) A.q[q + c] *= l; if (tm[i] > 0.45) { A.p[k + 1] = ty[i]; for (let c = 0; c < 4; c++) A.q[q + c] = TQ[q + c]; if (gid[i] >= FB.off) busy[gid[i] - FB.off] = 0; lay(i); } continue; }
      if (st[i] === STREAM) { const r = RUN.runs[rn[i]], ex = x0 - r.x, ez = z0 - r.z, al = ex * r.dx + ez * r.dz, ac = ex * r.dz - ez * r.dx, nr = 1 - al / r.L; if (flow < 0.12 || al < tm[i]) { gyA[i] = P.terrainY(x0, z0); settle(i); continue; }
        const v = (0.12 + 0.5 * flow) * (0.6 + 0.6 * nr) * (0.75 + 0.5 * Math.sin(t * 1.7 + al * 3 + i) * Math.sin(al * 5)), sw = Math.sin(al * 2.3 + rn[i]) * 0.1 - ac; A.p[k] += (-r.dx * v + r.dz * sw * 1.5) * dt; A.p[k + 2] += (-r.dz * v - r.dx * sw * 1.5) * dt; const yy = P.terrainY(A.p[k], A.p[k + 2]) + 0.03; A.p[k + 1] += (yy - y0) * Math.min(1, dt * 8);
        const w = Math.sin(al * 4 + i) * 1.6 * dt * 0.5, X = A.q[q], Y = A.q[q + 1], Z = A.q[q + 2], U = A.q[q + 3]; A.q[q] = X + w * Z; A.q[q + 1] = Y + w * U; A.q[q + 2] = Z - w * X; A.q[q + 3] = U - w * Y; const l = 1 / Math.hypot(A.q[q], A.q[q + 1], A.q[q + 2], A.q[q + 3]); for (let c = 0; c < 4; c++) A.q[q + c] *= l; continue; }
      const far = Math.hypot(x0 - VP.x, z0 - VP.z); if (far > 46) { gone(i); continue; } let gy = under(x0, y0, z0); const wat = onWater; if (gy > y0 + 0.4) gy = gyA[i]; gyA[i] = gy; wind(x0, y0, z0, gy); const ax = W3.x, ay = W3.y, az = W3.z; let hit = false;
      for (let s = 0; s < steps; s++) hit = stepPlate(A, i, h, ax, ay, az, wet, wat ? gy - 1 : gy + 0.01) || hit;
      if (wat) { air++; if (A.p[k + 1] < gy + 0.03) { if (aboard(A.p[k], A.p[k + 2])) gone(i); else toWater(i); } continue; }
      { const m = wall(A.p[k], A.p[k + 2], 0.03 + A.s[i] * 0.45); if (m > 0) { A.p[k] += WN.x * Math.min(m, 0.25); A.p[k + 2] += WN.z * Math.min(m, 0.25); const a = A.v[k] * WN.x + A.v[k + 2] * WN.z; if (a < 0) { A.v[k] -= a * 1.1 * WN.x; A.v[k + 2] -= a * 1.1 * WN.z; } } }
      for (let c = 0; c < nearT.length; c++) { const ex = A.p[k] - nearT[c].x, ez = A.p[k + 2] - nearT[c].z, d = ex * ex + ez * ez; if (d < 0.055 && d > 1e-6 && A.p[k + 1] - gy < 3) { const l = Math.sqrt(d), u = (0.235 - l) / l; A.p[k] += ex * u; A.p[k + 2] += ez * u; A.v[k] *= 0.6; A.v[k + 2] *= 0.6; } }                  // round the trunks
      { const y = A.p[k + 1], g1 = under(A.p[k], y, A.p[k + 2]); if (!onWater && g1 > y + 0.02 && g1 > gy + 0.03) { const gx = under(A.p[k], y, z0), gz = under(x0, y, A.p[k + 2]); if (gz > y + 0.02 || gx <= y + 0.02) { A.p[k + 2] = z0; A.v[k + 2] *= -0.15; } if (gx > y + 0.02) { A.p[k] = x0; A.v[k] *= -0.15; } } }                                          // a kerb, a step, a plinth: it banks up there
      if (y0 - gy > 0.25) air++; const sp = Math.hypot(A.v[k], A.v[k + 1], A.v[k + 2]), wr = Math.hypot(A.w[k], A.w[k + 1], A.w[k + 2]);
      if (hit && ((sp < 0.22 && wr < 5) || (wet > 0.5 && sp < 0.6))) { if ((tm[i] += dt) > 0.12) settle(i); } else if (hit && far > 26) settle(i); else tm[i] = Math.max(0, tm[i] - dt * 0.5);
    }
  }
  function update(dt, pos, wetNow) {
    const T0 = performance.now(); dt = Math.min(dt, 0.05); t += dt; rays = 0; bv = WIND.blow.v; dx = WIND.U.uW.value.y; dz = WIND.U.uW.value.z; if (Math.abs(dx - sdx) > 0.4) { sdx = dx; SH.fill(-1); ED = null; }
    camera.getWorldPosition(VP); camera.getWorldDirection(VD); { const l = Math.hypot(VD.x, VD.z) || 1; VD.x /= l; VD.z /= l; } uDay.value = o.now(); const wet = wetNow, flow = RUN?.U.uFlow.value ?? 0;
    { const mx = pos.x - pp.x, mz = pos.z - pp.z, l = Math.hypot(mx, mz); if (!pp.ok || l > 1.5) { pv.x = pv.z = pv.s = 0; pp.ok = true; } else if (dt > 0) { const f = Math.min(1, dt * 14); pv.x += (mx / dt - pv.x) * f; pv.z += (mz / dt - pv.z) * f; pv.s = Math.hypot(pv.x, pv.z); } pp.x = pos.x; pp.y = pos.y; pp.z = pos.z; }
    if ((tick -= dt) <= 0) { tick = 0.4; nearT.length = 0; for (const c of crowns) if (S.amt[c.k] > 0 && Math.hypot(c.x - VP.x, c.z - VP.z) < 28) nearT.push(c); nearA.length = 0; for (const w of awn) if (Math.hypot(w.a[0] - VP.x, w.a[2] - VP.z) < 44) nearA.push(w); { const f = (o.cover?.S.fold ?? 0) > 0.25; if (f && !folded) foldAwnings(); folded = f; }
      ED ??= eddies(LIT.plots, dx, dz, (x, z) => !housed(x, z) && Math.abs(z) > C.wharf + 0.6 && P.insideWalls(x, z)); en.n = 0; for (let i = 0; i < ED.length && en.n < 4; i++) if (Math.hypot(ED[i].x - VP.x, ED[i].z - VP.z) < REACH + 1) near[en.n++] = i;
      for (const b of B) { const s = b.g.boundingSphere, nr = b === FB || Math.hypot(s.center.x - VP.x, s.center.z - VP.z) - s.radius < (lite ? 8 : 16); if (nr !== b.nr) { b.nr = nr; b.g.setDrawRange(...(nr ? NEAR : FAR)); } }
      { const u = (WEATHER.W.cold?.sn ?? 0) > 0.02; if (u !== buried) { buried = u; counts(); } }
      const nk = o.night(); matN.uniforms.uK.value = Math.min(1, nk * 1.2); for (const q of nightly) { const s = q.m.geometry.boundingSphere; q.w.visible = nk > 0.05 && q.m.visible && (q.all || Math.hypot(s.center.x - VP.x, s.center.z - VP.z) - s.radius < (lite ? 22 : 45)); } }
    if (lm.visible) {
      if (S.want > 0 && tries < MORE * 2 && laid < MORE) layMore();
      for (const c of nearT) { const g = gust(c.x, c.z, t, dx, dz) * bv * 0.5; if (rnd() < dt * 0.34 * S.amt[c.k] * Math.min(2.2, 0.25 + 0.9 * g * g)) shed(c); }
      if (pv.s > 0.5) kick(wet);
      for (let q = 0; q < 46; q++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * REACH, c = gc(VP.x + Math.cos(a) * r, VP.z + Math.sin(a) * r); if (c >= 0 && head[c] >= 0) wakeWind(c, wet, flow); }
      if (n) simulate(dt, wet, flow);
      for (let i = 0; i < n; i++) { lP[i * 4] = A.p[i * 3]; lP[i * 4 + 1] = A.p[i * 3 + 1]; lP[i * 4 + 2] = A.p[i * 3 + 2]; lP[i * 4 + 3] = A.s[i] * Math.min(1, age[i] * 4 + 0.05); } lg.instanceCount = n;
      if (n) LA.forEach((a, i) => { LR[i].start = 0; LR[i].count = n * 4; a.clearUpdateRanges(); a.updateRanges.push(LR[i]); a.needsUpdate = true; });
      for (let q = 0; q < 40; q++) { tidy = (tidy + 1) % FB.off; if (moved[tidy]) { const b = B[bOf[tidy]], l = (tidy - b.off) * 4, e = tidy * 4; if (Math.hypot(home[e] - VP.x, home[e + 2] - VP.z) > 48 && (b.P[l + 3] === 0 || Math.hypot(b.P[l] - VP.x, b.P[l + 2] - VP.z) > 48)) back(tidy); } }      // swept back while you are away: no street runs out of leaves
    }
    floats(dt); S.live = n; S.air = air; S.rays = rays; S.floats = nf; S.ms += (performance.now() - T0 - S.ms) * 0.05;
  }
  return { S, update, season, get n() { return n; }, A, B, FB, st, wake, shed, crowns, eddies: () => ED, awn, foldAwnings, near: LIT.near, housed, under, wall: (x, z, m, N) => { const w = wall(x, z, m); N.x = WN.x; N.z = WN.z; return w; }, fX, fg, mats: [matL, matF], state: () => ({ live: n, air, floats: nf, lying: B.reduce((s, b) => s + b.count, 0), moved: moved.reduce((s, v) => s + v, 0), fallen: born.reduce((s, v) => s + (v > 0), 0) }) };
}
