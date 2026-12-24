// Cendrevoir: the bodies of the town's animals (pigeons, mallards, swans, herons, storks, crows, cats, dogs, squirrels).
// Each species is one smooth skinned mesh lofted from real measurements (fauna-shapes.mjs), drawn instanced: the bones and the
// two coat colours of every animal stand in a small float texture, so a flock is one draw. Coats are painted per pixel in the
// animal's own rest space: wing bars, speculum, tabby stripes, pied patches differ from one to the next.
// S.bird(i, s, dt) / S.quad(i, s, dt) pose animal i: feet stand planted in the world until they step (nothing slides), legs
// bend at real joints, wings fold on the flanks and open on the shoulder and wrist, tails and necks are chains.
// The makers (life, swans, herons, storks, corvids, cats, dogs, squirrels) keep the brains; here there are only bodies.
import { mul, joint, at, basis, boneTo, hex, hs } from './fermebeasts.mjs';
import { SHAPES } from './fauna-shapes.mjs';
import { farIndex } from './thin.mjs';
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ss = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const M12 = () => new Float64Array(12), _a = M12(), _s = M12(), I0 = Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
// scale a bone about a rest point
function scale(m, px, py, pz, kx, ky = kx, kz = kx) { _s.set(I0); _s[0] = kx; _s[5] = ky; _s[10] = kz; _s[3] = px * (1 - kx); _s[7] = py * (1 - ky); _s[11] = pz * (1 - kz); mul(_a, m, _s); m.set(_a); }
export const COL = hex;
const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);      // (Math.hypot packs its arguments into an array)
let KIT = null;
export function fauna(THREE, scene) { if (KIT && KIT.scene === scene) return KIT; return (KIT = makeFauna(THREE, scene)); }

function makeFauna(THREE, scene) {
  const all = {}, SMAX = 96, U = { uNightF: { value: 0 } };
  // ---------------------------------------------------------------- where they touch the ground: a soft dark patch, and in the sun the body's own shadow, thrown away from it
  const sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); sg.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); sg.setIndex([0, 2, 1, 0, 3, 2]);
  const sA = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * 4), 4), sB = new THREE.InstancedBufferAttribute(new Float32Array(SMAX * 4), 4); sA.setUsage(THREE.DynamicDrawUsage); sB.setUsage(THREE.DynamicDrawUsage); sg.setAttribute('sA', sA); sg.setAttribute('sB', sB); sg.instanceCount = 0; let slots = 0;
  const sm = new THREE.ShaderMaterial({ lights: true, fog: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, { uSun: { value: new THREE.Vector4(0, 1, 0, 0) } }]),
    vertexShader: `attribute vec4 sA, sB; uniform vec4 uSun; varying vec2 vQ; varying vec4 vS; varying vec2 vD;
      #include <common>
      #include <fog_pars_vertex>
      #include <shadowmap_pars_vertex>
      void main() { float c = cos(sA.w), s = sin(sA.w); vec2 f = vec2(s, c); vec2 th = -uSun.xz / max(uSun.y, 0.3) * sB.z; vec2 lo = min(vec2(0.0), th) - sB.y * 1.5 - sB.x, hi = max(vec2(0.0), th) + sB.y * 1.5 + sB.x;
        vQ = mix(lo, hi, position.xz * 0.5 + 0.5); vS = sB; vD = f; vec3 objectNormal = vec3(0.0, 1.0, 0.0), transformedNormal = normalMatrix * objectNormal; vec4 worldPosition = vec4(sA.x + vQ.x, sA.y, sA.z + vQ.y, 1.0); vec4 mvPosition = viewMatrix * worldPosition; gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform vec4 uSun; varying vec2 vQ; varying vec4 vS; varying vec2 vD;
      #include <common>
      #include <packing>
      #include <fog_pars_fragment>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      float el(vec2 p, vec2 r) { vec2 q = vec2(dot(p, vec2(vD.y, -vD.x)), dot(p, vD)) / r; return length(q); }
      void main() { vec2 th = -uSun.xz / max(uSun.y, 0.3) * vS.z; float a = 0.42 * (1.0 - smoothstep(0.25, 1.15, el(vQ, vS.yx * vec2(1.15, 1.05)))) * vS.w;
        if (uSun.w > 0.01) { float t = clamp(dot(vQ, th) / max(dot(th, th), 1e-5), 0.0, 1.0), d = el(vQ - th * max(t, 0.45), vS.yx); a = max(a, (1.0 - smoothstep(0.72, 1.05, d)) * 0.62 * uSun.w * getShadowMask()); }
        #ifdef USE_FOG
          a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        if (a < 0.01) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }` });
  const smesh = new THREE.Mesh(sg, sm); smesh.frustumCulled = false; smesh.receiveShadow = true; smesh.renderOrder = 1; smesh.matrixAutoUpdate = false; smesh.name = 'fauna shadows'; scene.add(smesh);

  function add(name, n, o = {}) {
    const D = SHAPES[name](THREE), g = D.geo, NB = D.NB, TW = NB * 3 + 2, data = new Float32Array(TW * 4 * n), tex = new THREE.DataTexture(data, TW, n, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
    const aI = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); aI.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aI', aI); g.instanceCount = 0;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), un = { uBones: { value: tex } };
    mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, un, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec2 aB, aM; attribute float aW, aI; uniform highp sampler2D uBones; varying vec3 vRP; varying float vR; flat varying vec4 vC0; flat varying vec4 vC1;
        mat4 boneM(float b) { int x = int(b + 0.5) * 3, y = int(aI + 0.5); vec4 r0 = texelFetch(uBones, ivec2(x, y), 0), r1 = texelFetch(uBones, ivec2(x + 1, y), 0), r2 = texelFetch(uBones, ivec2(x + 2, y), 0); return transpose(mat4(r0, r1, r2, vec4(0.0, 0.0, 0.0, 1.0))); }`)
        .replace('#include <beginnormal_vertex>', 'mat4 sk = boneM(aB.x) * (1.0 - aW) + boneM(aB.y) * aW; vec3 objectNormal = normalize(mat3(sk) * normal + vec3(0.0, 1e-9, 0.0));')
        .replace('#include <begin_vertex>', `vec3 transformed = (sk * vec4(position, 1.0)).xyz; vRP = position; vR = aM.x; int yI = int(aI + 0.5); vC0 = texelFetch(uBones, ivec2(${NB * 3}, yI), 0); vC1 = texelFetch(uBones, ivec2(${NB * 3 + 1}, yI), 0);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRP; varying float vR; flat varying vec4 vC0; flat varying vec4 vC1;
        float bh(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float bn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(bh(i), bh(i + vec3(1, 0, 0)), f.x), mix(bh(i + vec3(0, 1, 0)), bh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(bh(i + vec3(0, 0, 1)), bh(i + vec3(1, 0, 1)), f.x), mix(bh(i + vec3(0, 1, 1)), bh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
        vec3 coat(vec3 q, int R, vec4 c0, vec4 c1, vec3 V, vec3 N) { vec3 c = vec3(1.0); float s = c0.w, v = c1.w; ${D.glsl} return c; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
        { int R = int(vR + 0.5); if (R > 0) diffuseColor.rgb *= coat(vRP, R, vC0, vC1, normalize(vViewPosition), normalize(vNormal)); }`); };
    mat.customProgramCacheKey = () => 'fauna1' + name; o.shade?.(mat);
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.name = 'fauna ' + name; scene.add(mesh);
    // far off, a few pixels tall: the same creature with half its triangles (thin.mjs)
    g.computeBoundingBox(); const bb = g.boundingBox, tall = Math.max(bb.max.y - bb.min.y, bb.max.z - bb.min.z), gF = new THREE.InstancedBufferGeometry(), aF = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); aF.setUsage(THREE.DynamicDrawUsage); for (const q in g.attributes) if (q !== 'aI') gF.setAttribute(q, g.attributes[q]); gF.setAttribute('aI', aF); gF.setIndex(new THREE.BufferAttribute(farIndex(g, tall / 11, ['aB', 'aM']), 1)); gF.instanceCount = 0;
    const meshF = new THREE.Mesh(gF, mat); meshF.frustumCulled = false; meshF.receiveShadow = true; meshF.matrixAutoUpdate = false; meshF.visible = false; meshF.name = mesh.name + ' far'; scene.add(meshF);
    const B = Array.from({ length: NB }, M12), A = Array.from({ length: n }, () => ({ seen: false, x: 0, Y: 0, sc: 1, z: 0, vx: 0, vz: 0, yaw: 0, ph: 0, y: 0, F: D.legs.map(() => ({ x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 0, st: 0, t: 0 })), P: null })), on = new Uint8Array(n), slot = slots; if (o.shadow !== false) slots += n;
    const S = { name, D, n, mesh, meshF, tall, tex, A, B, range: o.range ?? 120, on };
    const c0 = [1, 1, 1], c1 = [1, 1, 1];
    S.color = (i, a, b, seed = hs(i, 5) * 40 + 1, v = 0) => { const q = (i * TW + NB * 3) * 4; data[q] = a[0]; data[q + 1] = a[1]; data[q + 2] = a[2]; data[q + 3] = seed; data[q + 4] = b[0]; data[q + 5] = b[1]; data[q + 6] = b[2]; data[q + 7] = v; tex.needsUpdate = true; };
    for (let i = 0; i < n; i++) S.color(i, c0, c1);
    const LG = D.legs.map(L => { const R = [0, 1, 2].map(q => { const m = new Float64Array(9); basis(...L.P[q], ...L.P[q + 1], 0, 0, q === 2 ? 1 : L.pole, m); return m; }), d = (a, b) => hyp(a[0] - b[0], a[1] - b[1], a[2] - b[2]); return { ...L, R, l1: d(L.P[0], L.P[1]), l2: d(L.P[1], L.P[2]), an: L.P[2][1] - L.P[3][1], az: L.P[2][2] - L.P[3][2], lf: d(L.P[2], L.P[3]) }; });
    const o1 = [0, 0, 0], o2 = [0, 0, 0];

    // ================================================================ feet: a stance foot is not touched; a lifted one flies to where the body will be
    function walk(a, s, dt, sc, moved) {
      const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), G = D.gait, fresh = !a.seen || Math.abs(a.x - s.x) + Math.abs(a.z - s.z) > 1.5, k = Math.min(1, dt * 12), i1 = 1 / Math.max(dt, 1e-3);
      let dy = s.yaw - a.yaw; dy = fresh ? 0 : Math.atan2(Math.sin(dy), Math.cos(dy)); a.vx = fresh ? 0 : a.vx + ((s.x - a.x) * i1 - a.vx) * k; a.vz = fresh ? 0 : a.vz + ((s.z - a.z) * i1 - a.vz) * k; a.x = s.x; a.z = s.z; a.yaw = s.yaw; a.seen = true;
      const v = hyp(a.vx, a.vz), run = G.run && v > G.run, sp = v + Math.abs(dy) * i1 * G.half * sc, moving = sp > G.min * sc, stride = (run ? G.rs[0] + G.rs[1] * v : G.s[0] + G.s[1] * v) * sc, duty = Math.min(run ? 0.42 : G.duty, 1.15 * G.reach * sc / stride), off = run ? G.ro : G.off; a.ph = (a.ph + sp * dt / stride) % 1; a.v = v; a.run = run; a.moving = moving;
      let busy = 0; for (const L of a.F) busy += L.st;
      for (let j = 0; j < LG.length; j++) { const L = a.F[j], g = LG[j], rx = (g.P[3][0] + (s.fx?.[j] ?? 0)) * sc, rz = (g.P[3][2] + (s.fz?.[j] ?? 0)) * sc, hx = s.x + cy * rx + sy * rz, hz = s.z - sy * rx + cy * rz; if (fresh || s.air) { L.x = hx; L.z = hz; L.y = s.air ? s.y : (s.gnd ? s.gnd(hx, hz) : s.y); L.st = 0; continue; }
        const p = (a.ph + off[j]) % 1, ex = stride * duty * 0.5, dx = v > 0.02 ? a.vx / v : 0, dz = v > 0.02 ? a.vz / v : 0;
        if (!L.st) { const err = hyp(L.x - hx, L.z - hz); if ((moving && p < (1 - duty) * 0.6 && err > 0.02 * sc) || err > ex + 0.6 * G.reach * sc || (!moving && err > 0.16 * G.reach * sc && !busy)) { L.st = 1; L.t = 0; L.fx = L.x; L.fz = L.z; L.fy = L.y; busy++; } }
        if (L.st) { const rate = Math.max(sp / stride / (1 - duty), G.rate); L.t += dt * rate; const left = Math.max(0, 1 - L.t) / rate, lead = moving ? ex : 0, e = ss(L.t); L.x = mix(L.fx, hx + a.vx * left + dx * lead, e); L.z = mix(L.fz, hz + a.vz * left + dz * lead, e); const ty = s.gnd ? s.gnd(L.x, L.z) : s.y; L.y = mix(L.fy, ty, e) + Math.sin(Math.PI * Math.min(1, L.t)) * G.lift * sc * (run ? 1.5 : moving ? 1 : 0.5); if (L.t >= 1) { L.st = 0; L.y = ty; } } }
      void moved; }
    // hip -> middle joint -> ankle -> toes, two-bone solve; (tx, ty, tz) = the toe point in the body's frame, flat = shank of the foot laid on the ground, heel = foot rolled up
    function leg(j, T, tx, ty, tz, cy, sy, flat, heel) { const g = LG[j], P = g.P, b0 = g.b; at(T, P[0][0], P[0][1], P[0][2], o1); let px = o1[0], py = o1[1], pz = o1[2]; const ay = mix(g.an, 0.35 * g.an * 0.3 + 0.006, flat) + heel * 0.35 * g.lf, az = mix(g.az, -g.lf * 0.98, flat) * (1 - heel * 0.2);
      let ax = tx + sy * az, aY = ty + ay, aZ = tz + cy * az; let dx = ax - px, dy = aY - py, dz = aZ - pz, d = hyp(dx, dy, dz) || 1e-6; const max = (g.l1 + g.l2) * 0.998, mn = Math.abs(g.l1 - g.l2) + 1e-4; if (d > max) { const u = (d - max) / d; px += dx * u; py += dy * u; pz += dz * u; d = max; dx = ax - px; dy = aY - py; dz = aZ - pz; } else if (d < mn) d = mn;
      const ux = dx / d, uy = dy / d, uz = dz / d, a = (g.l1 * g.l1 - g.l2 * g.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, g.l1 * g.l1 - a * a)), wx = sy * g.pole, wz = cy * g.pole; let q = wx * ux + wz * uz, qx = wx - ux * q, qy = -uy * q, qz = wz - uz * q; const ql = hyp(qx, qy, qz) || 1; qx /= ql; qy /= ql; qz /= ql; const kx = px + ux * a + qx * h, ky = py + uy * a + qy * h, kz = pz + uz * a + qz * h;
      boneTo(B[b0], g.R[0], P[0], px, py, pz, kx, ky, kz, wx, 0, wz); boneTo(B[b0 + 1], g.R[1], P[1], kx, ky, kz, ax, aY, aZ, wx, 0, wz); boneTo(B[b0 + 2], g.R[2], P[2], ax, aY, aZ, tx, ty, tz, sy, 0, cy); }
    // the body's own frame: turned about (0, py, pz); a creature on a trunk brings its own axes in s.M (columns x, y, z)
    function frame(m, s, pitch, roll, py, pz, dy, dz) { const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), ca = Math.cos(pitch), sa = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll), r10 = ca * sr, r11 = ca * cr, r20 = sa * sr, r21 = sa * cr; m[0] = cy * cr + sy * r20; m[1] = -cy * sr + sy * r21; m[2] = sy * ca; m[4] = r10; m[5] = r11; m[6] = -sa; m[8] = -sy * cr + cy * r20; m[9] = sy * sr + cy * r21; m[10] = cy * ca;
      m[3] = sy * (pz + dz) - m[1] * py - m[2] * pz; m[7] = py + dy - m[5] * py - m[6] * pz; m[11] = cy * (pz + dz) - m[9] * py - m[10] * pz; }
    function store(i, s, sc) { let q = i * TW * 4; for (let b = 0; b < NB; b++) { const m = B[b]; for (let r = 0; r < 3; r++, q += 4) { data[q] = m[r * 4] * sc; data[q + 1] = m[r * 4 + 1] * sc; data[q + 2] = m[r * 4 + 2] * sc; data[q + 3] = m[r * 4 + 3] * sc + (r === 0 ? s.x : r === 1 ? s.y : s.z); } } on[i] = 1; S.dirty = true; }
    function shadow(i, s, sc, k, h) { if (o.shadow === false) return; const q = (slot + i) * 4, r = D.foot; sA.array[q] = s.x; sA.array[q + 1] = (s.sy ?? s.y) + 0.012; sA.array[q + 2] = s.z; sA.array[q + 3] = s.yaw; sB.array[q] = r[0] * sc; sB.array[q + 1] = r[1] * sc; sB.array[q + 2] = h * sc; sB.array[q + 3] = k; S.sh = true; }

    // nobody can see it (too far, or behind you; eye() has run before anything is posed): it only keeps its place, and stands ready when you turn to it
    let lx, lz; const away = (a, s) => { a.Y = s.y; a.sc = s.sc ?? 1; if (lx === undefined || (Math.abs(s.x - lx) + Math.abs(s.z - lz) < S.range + 2 && inView(s.x, s.z))) return false; a.x = s.x; a.z = s.z; a.yaw = s.yaw; a.vx = a.vz = a.v = 0; a.moving = false; a.seen = false; return true; };
    // ================================================================ a bird
    // s: x y z yaw(+z = its beak) pitch roll sc | nk [n1..n4, head] bends, hy look round, hr head roll, hz head thrust | open 0..1 wings, f1 f2 shoulder and wrist angles, tw twist | legs: 0 stand (planted), 1 tucked, 2 trailing, 3 none (afloat) | fan, tail | gnd(x, z), air, crouch, one = standing on one leg
    S.bird = (i, s, dt) => { const a = A[i]; if (away(a, s)) { on[i] = 1; shadow(i, s, s.sc ?? 1, s.shk ?? (s.legs > 1 ? 0 : 1), D.cy); return; } const sc = s.sc ?? 1, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), lm = s.legs ?? 0; walk(a, s, dt, sc); const T2 = a.ph * 12.566, mv = a.moving ? Math.min(1, a.v / (D.gait.min * 3)) : 0, crouch = s.crouch ?? 0;
      frame(B[0], s, s.pitch ?? 0, (s.roll ?? 0) + (lm ? 0 : D.waddle * mv * Math.sin(a.ph * 6.283)), D.cy, 0, (s.dy ?? 0) - crouch * D.hip + (lm ? 0 : 0.012 * D.hip * mv * Math.sin(T2)), 0);
      const nk = s.nk, J = D.nj; let par = B[0]; const thr = (s.hz ?? 0); for (let q = 0; q < 4; q++) { const p = J[q]; joint(B[1 + q], par, 0, p[0], p[1], nk ? nk[q] : 0, (s.hy ?? 0) * D.yawK[q], 0, 0, thr * 0.25); par = B[1 + q]; }
      joint(B[5], par, 0, J[4][0], J[4][1], nk ? nk[4] : 0, (s.hy ?? 0) * D.yawK[4], s.hr ?? 0); if (s.jaw) B[5][7] += 0;
      joint(B[6], B[0], 0, D.tp[0], D.tp[1], s.tail ?? 0, s.ty ?? 0, 0); { const f = 1 + (s.fan ?? 0) * D.fan; scale(B[6], 0, D.tp[0], D.tp[1], f, 1, 1); }
      const op = s.open ?? 0, k = ss(op); for (let w = 0; w < 2; w++) { const sd = w ? -1 : 1, W = D.wing, p = W.p, bi = B[7 + w * 3], bo = B[8 + w * 3], bf = B[9 + w * 3]; joint(bi, B[0], sd * p[0], p[1], p[2], s.tw ?? 0, sd * ((1 - k) * 1.35 + (s.sw ?? 0)), sd * (s.f1 ?? 0)); if (k < 0.999) scale(bi, sd * p[0], p[1], p[2], k < 0.02 ? 0 : 0.25 + 0.75 * k); joint(bo, bi, sd * (p[0] + W.a), p[1], p[2] + W.wz, 0, sd * ((1 - k) * 1.5 + (s.s2 ?? 0)), sd * (s.f2 ?? 0)); bf.set(B[0]); if (s.lift) { joint(bf, B[0], sd * p[0], p[1], p[2], s.lift * 0.35, 0, sd * s.lift); } if (op > 0.02) scale(bf, sd * p[0], p[1], p[2], op > 0.45 ? 0 : 1 - op * 1.2); }
      for (let j = 0; j < 2; j++) { const g = LG[j], F = a.F[j], b0 = g.b; if (lm === 3) { for (let q = 0; q < 3; q++) { B[b0 + q].set(B[0]); scale(B[b0 + q], g.P[0][0], g.P[0][1], g.P[0][2], 0); } continue; }
        if (lm || (s.one && j === s.one - 1)) { const u = lm === 2; at(B[0], g.P[0][0], g.P[0][1] - (u ? 0.02 : 0.55) * (g.l1 + 0.2 * g.l2), g.P[0][2] + (u ? -(g.l1 + g.l2) * 0.985 : 0.35 * g.l1), o2); const r = u ? (s.trail ?? 1) : 1; if (r < 1) { o2[0] = mix((F.x - s.x) / sc, o2[0], r); o2[1] = mix((F.y - s.y) / sc, o2[1], r); o2[2] = mix((F.z - s.z) / sc, o2[2], r); } leg(j, B[0], o2[0], o2[1], o2[2], cy, sy, u ? r : 0.6, 0); if (u) { /* toes stream behind */ const P3 = g.P[2]; at(B[b0 + 1], P3[0], P3[1], P3[2], o1); at(B[0], 0, 0, -1, o2); at(B[0], 0, 0, 0, _t3); if (r > 0.5) boneTo(B[b0 + 2], g.R[2], g.P[2], o1[0], o1[1], o1[2], o1[0] + (o2[0] - _t3[0]), o1[1] + (o2[1] - _t3[1]) - 0.15, o1[2] + (o2[2] - _t3[2]), 0, 1, 0); } }
        else leg(j, B[0], (F.x - s.x) / sc, (F.y - s.y) / sc, (F.z - s.z) / sc, cy, sy, 0, F.st ? 0.9 * Math.sin(Math.PI * Math.min(1, F.t)) : 0); }
      store(i, s, sc); shadow(i, s, sc, s.shk ?? (lm === 0 || lm === 1 ? 1 : 0), D.cy); };

    // ================================================================ four legs: a pose is a row of numbers, and going from one to the next is a slide between rows (it gets up, it lies down)
    // [0 dy, 1 dz, 2 pitch, 3 mid pitch, 4 chest pitch, 5 mid turn, 6 chest turn, 7 roll, 8 neck, 9 neck turn, 10 head, 11 head turn, 12 head roll, 13-16 tail up, 17-20 tail aside, 21 planted, fore paws x y z flat (22-25), hind paws x y z flat (26-29), 30 right paws' x if it lies on its side (else 0), 31 eyes shut]
    S.quad = (i, s, dt) => { const a = A[i]; if (away(a, s)) { on[i] = 1; shadow(i, s, s.sc ?? 1, s.shk ?? 1, D.root[0]); return; } const sc = s.sc ?? 1, cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), W = s.pose, was = a.seen, P = (a.P ??= Float64Array.from(W)), r = was ? Math.min(1, dt * (s.rate ?? 3.2)) : 1; for (let q = 0; q < P.length; q++) P[q] += (W[q] - P[q]) * r; walk(a, s, dt, sc);
      const mv = a.moving ? Math.min(1, a.v * 3) : 0, T1 = a.ph * 6.283, T2 = T1 * 2, run = a.run ? 1 : 0, H = D.H, br = (s.breath ?? 0) * 0.004;
      const pl = P[21], pitch = P[2] + (s.pitch ?? 0) + (run ? 0.13 * Math.sin(T1) : 0.012 * mv * Math.sin(T2)); frame(B[0], s, pitch, P[7] + 0.02 * mv * Math.sin(T1), D.root[0], D.root[1], P[0] * H + (run ? 0.03 * H * Math.sin(T1 + 1) : 0.008 * H * mv * Math.sin(T2 + 0.6)) + br + (s.hop ?? 0) / sc, P[1] * H);
      if (s.M) { const m = s.M, b = B[0]; b[0] = m[0]; b[1] = m[3]; b[2] = m[6]; b[4] = m[1]; b[5] = m[4]; b[6] = m[7]; b[8] = m[2]; b[9] = m[5]; b[10] = m[8]; b[3] = b[7] = b[11] = 0; const y0 = D.clingY ?? 0; b[3] = -b[1] * y0; b[7] = -b[5] * y0; b[11] = -b[9] * y0; }
      joint(B[1], B[0], 0, D.mid[0], D.mid[1], P[3] - (run ? 0.16 * Math.sin(T1 + 0.5) : 0), P[5] + 0.05 * mv * Math.sin(T1)); joint(B[2], B[1], 0, D.chest[0], D.chest[1], P[4] - (run ? 0.1 * Math.sin(T1 + 0.5) : 0) - br * 4, P[6] - 0.05 * mv * Math.sin(T1));
      const ny = s.hy ?? 0, np = s.hp ?? 0; joint(B[3], B[2], 0, D.nk[0], D.nk[1], P[8] + np * 0.4 + (run ? 0.1 * Math.sin(T1 + 2) : 0.03 * mv * Math.sin(T2 + 1)), P[9] + ny * 0.45); joint(B[4], B[3], 0, D.hd[0], D.hd[1], P[10] + np * 0.6, P[11] + ny * 0.55, P[12] + (s.hr ?? 0)); joint(B[5], B[4], 0, D.jaw[0], D.jaw[1], (s.jaw ?? 0));
      for (const [b, sd, e] of [[6, 1, s.eL ?? 0], [7, -1, s.eR ?? 0]]) joint(B[b], B[4], sd * D.ear[0], D.ear[1], D.ear[2], e * 0.5, sd * e * 0.5, 0);
      let par = B[0]; for (let q = 0; q < 4; q++) { const p = D.tj[q]; joint(B[8 + q], par, 0, p[0], p[1], P[13 + q] + (s.tu ? s.tu[q] : 0), P[17 + q] + (s.ts ? s.ts[q] : 0)); par = B[8 + q]; }
      { const g = D.lids, e = P[31]; B[12].set(B[4]); if (g) scale(B[12], 0, g[0], g[1], 1, e > 0.6 ? 1 : 0.02, 1); }
      for (let j = 0; j < 4; j++) { const g = LG[j], F = a.F[j], sd = j % 2 ? -1 : 1, q = j < 2 ? 22 : 26, x = P[30] ? (sd > 0 ? P[q] : P[30] + 0.02 * (j - 1)) : sd * P[q]; const low = P[30] && sd < 0 ? 0.04 * H / 0.5 * 2 : 0, pz = P[q + 2] + low; o2[0] = cy * x + sy * pz; o2[1] = low ? 0.02 * H : P[q + 1]; o2[2] = -sy * x + cy * pz; if (s.M || s.air) { const m = s.air && !s.M ? B[0] : B[0], tk = s.tuck ?? 0; at(m, x * 1.3, (s.M ? D.clingY ?? 0 : 0.05 * H) + 0.1 * H * tk, P[q + 2] + (j < 2 ? 1 : -1) * (s.stretch ?? 0) * H, o2); }
        const k = s.air || s.M ? 0 : pl; if (k > 0.001) { o2[0] = mix(o2[0], (F.x - s.x) / sc, k); o2[1] = mix(o2[1], (F.y - s.y) / sc, k); o2[2] = mix(o2[2], (F.z - s.z) / sc, k); }
        leg(j, j < 2 ? B[2] : B[0], o2[0], o2[1], o2[2], cy, sy, P[q + 3] * (1 - k), k * (F.st ? 0.8 * Math.sin(Math.PI * Math.min(1, F.t)) : 0)); }
      store(i, s, sc); shadow(i, s, sc, s.shk ?? 1, D.root[0] * (0.35 + 0.65 * pl)); };

    // which are drawn: posed ones within reach of the eye; call once a frame when all are posed
    S.hide = i => { on[i] = 0; if (o.shadow !== false) { sB.array[(slot + i) * 4 + 3] = 0; S.sh = true; } };
    S.end = (px, pz) => { lx = px; lz = pz; let c = 0, f = 0; const lim = tall * K.lod; for (let i = 0; i < n; i++) { if (!on[i]) continue; const a = A[i]; if (px !== undefined && Math.abs(a.x - px) + Math.abs(a.z - pz) >= S.range || !inView(a.x, a.z) || (K.hid !== null && !K.every && K.hid(a.x, a.Y, a.z, tall * a.sc))) continue; const dx = a.x - E.x, dz = a.z - E.z, q = lim * a.sc; if (K.lod && !K.every && dx * dx + dz * dz > q * q) aF.array[f++] = i; else aI.array[c++] = i; }
      g.instanceCount = c; gF.instanceCount = f; mesh.visible = c > 0; meshF.visible = f > 0; if (c) aI.needsUpdate = true; if (f) aF.needsUpdate = true; if (c + f && S.dirty) tex.needsUpdate = true; S.dirty = false; if (S.sh) { sg.instanceCount = slots; sA.needsUpdate = sB.needsUpdate = true; S.sh = false; } };
    all[name] = S; return S;
  }
  const _t3 = [0, 0, 0];
  // only what is in front of the eye is drawn (a wide cone on the level: half the picture's width and 25 deg more; looking steeply up or down, all of it). For shots with a camera of your own set FAUNA.every = true
  const _d = new THREE.Vector3(), E = { on: false, x: 0, z: 0, fx: 0, fz: 1, c: 0 };
  function inView(x, z) { if (!E.on || K.every) return true; const dx = x - E.x, dz = z - E.z, d = Math.hypot(dx, dz); return d < 4 || dx * E.fx + dz * E.fz > E.c * d; }
  function eye(cam) { cam.getWorldPosition(_d); E.x = _d.x; E.z = _d.z; cam.getWorldDirection(_d); const l = Math.hypot(_d.x, _d.z); E.on = l > 0.75; E.fx = _d.x / (l || 1); E.fz = _d.z / (l || 1); E.c = Math.cos(Math.min(2.6, Math.atan(Math.tan(cam.fov * 0.00873) * Math.max(1, cam.aspect || 1)) / Math.max(l, 0.75) + 0.44)); }
  // can the eye see this spot (its picture, a little wider)? What comes and goes (in out of the rain) does it behind your back
  const sees = (x, z) => { const e = K.every; K.every = false; const r = inView(x, z); K.every = e; return r; };
  const K = { lod: 26, hid: null, scene, add, all, U, eye, sees, every: false, fright: { t: 0, x: 0, y: 0, z: 0 }, scared(x, y, z, r) { const f = K.fright; return f.t > 0 && Math.hypot(f.x - x, f.z - z) < r && Math.abs(f.y - y) < 2.5; },   // something thrown or kicked goes by (index.html)
    water: { r: 0.6, g: 0.65, b: 0.7 }, sun(dir, k) { sm.uniforms.uSun.value.set(dir.x, dir.y, dir.z, dir.y > 0.05 ? cl(k) : 0); } };
  return K;
}

// ------------------------------------------------ on the water: ripples behind a swimmer, and hulls
// The wake: two feathered lines of small ripples opening at about 19 degrees each side, the colour of the sky they mirror (never brighter: white lines glowed at night)
export function makeWakes(THREE, K, n, arm, name) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const cx = cv.getContext('2d'), im = cx.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const u = Math.abs((x - 31.5) / 32), v = y / 63, d = u - v * arm, crest = 0.5 + 0.5 * Math.sin((v * 1.0 + u * 0.75) * 58), a = Math.exp(-((d / (0.035 + 0.05 * v)) ** 2)) * (0.35 + 0.65 * crest) + 0.22 * Math.exp(-((u / Math.max(0.02, v * arm)) ** 2)) * (0.5 + 0.5 * Math.sin(v * 46)) * (v > 0.05 ? 1 : 0); im.data.set([255, 255, 255, Math.min(255, 235 * a * (1 - v) ** 1.4 * Math.min(1, v * 9))], (y * 64 + x) * 4); }
  cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv), m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.42 }), W = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), m, n);
  W.instanceMatrix.setUsage(THREE.DynamicDrawUsage); W.frustumCulled = false; W.renderOrder = 3; W.name = name; K.scene.add(W);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0); let any = false;
  return { mesh: W, set(i, x, y, z, yaw, w, l) { if (w > 0) any = true; Q.setFromAxisAngle(Y, yaw); W.setMatrixAt(i, M4.compose(V.set(x, y, z), Q, S.set(w, w > 0 ? 1 : 0, w > 0 ? l : 0))); }, end(near) { W.visible = any && near; any = false; if (W.visible) W.instanceMatrix.needsUpdate = true; m.color.setRGB(K.water.r, K.water.g, K.water.b); } };
}
// how each hull moves (once a frame), and a swimmer beside one: `ahead` = the side to make for when a boat is coming, `clear` eases it out of a hull instead of putting it elsewhere at once
export function hulls(boats) {
  const was = boats.map(b => ({ b, x: b.x, z: b.z, vx: 0, vz: 0 }));
  return { tick(dt) { for (const b of boats) if (!was.some(w => w.b === b)) was.push({ b, x: b.x, z: b.z, vx: 0, vz: 0 }); if (dt > 0) for (const w of was) { const vx = (w.b.x - w.x) / dt, vz = (w.b.z - w.z) / dt, jump = Math.abs(vx) + Math.abs(vz) > 8; w.vx = jump ? 0 : w.vx + (vx - w.vx) * 0.1; w.vz = jump ? 0 : w.vz + (vz - w.vz) * 0.1; w.x = w.b.x; w.z = w.b.z; } },
    hit(x, z, pad) { return was.some(({ b }) => { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < b.len / 2 + pad && Math.abs(dx * s + dz * c) < b.beam / 2 + pad; }); },
    ahead(d, reach) { for (const w of was) { const v = Math.hypot(w.vx, w.vz); if (v < 0.25) continue; const ex = d.x - w.b.x, ez = d.z - w.b.z, f = (ex * w.vx + ez * w.vz) / v; if (f > -w.b.len / 2 - 0.5 && f < w.b.len / 2 + reach && Math.abs(ez) < w.b.beam / 2 + 1.1) return w; } return null; },
    clear(d, dt, pad, ZM, cx) { for (const w of was) { const b = w.b, c = Math.cos(b.yaw), sn = Math.sin(b.yaw), lx = (d.x - b.x) * c - (d.z - b.z) * sn, lz = (d.x - b.x) * sn + (d.z - b.z) * c, hx = b.len / 2 + pad, hz = b.beam / 2 + pad; if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
      const side = lz >= 0 ? 1 : -1; let tx = b.x + lx * c + side * hz * sn, tz = b.z - lx * sn + side * hz * c; if (Math.abs(tz) > ZM) { tx = cx(b.x + Math.sign(lx || 1) * (hx + 0.1) * c); tz = d.z; }
      const ex = tx - d.x, ez = tz - d.z, l = Math.hypot(ex, ez), s = Math.min(l, dt * (1.1 + Math.hypot(w.vx, w.vz) * 1.4)); if (l > 1e-4) { d.x += ex / l * s; d.z += ez / l * s; } } } };
}
