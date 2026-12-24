// Cendrevoir: the live surface of the canal near you. A window of water (48 m of the canal, wall to wall, 1/6 m cells; 36 m
// and 1/4 m on phones and Quest) runs as a real wave field (watersim.mjs) and slides along with you. Everything that
// touches the water stirs it: hulls, oar blades, ducks, swans, fish, frogs, the float, a heron's stab, hard rain, the
// lock's paddles, you falling in. The waves turn back off quay walls, piers, the lavoir's step, shut gates and moored hulls.
// It is drawn by the canal's own material on a displaced patch (the flat sheet leaves a hole there and takes over
// again where the patch dies out at its ends), wets the walls and hulls as it laps (a dark band that dries, a bright line where
// water meets stone), rocks the moored boats against their fenders and lifts what floats. A slow current runs to the lock and
// quickens when it fills. Nothing runs when you are far from the canal, or once the water has gone still.
import { makeSim, trains, WATER, WAVE_GLSL } from './watersim.mjs';

export function makeWaterSurface(THREE, o) {
  const { scene, P, M, LOCK, BOATS, ROW, CRUISE, ducks, swans, rain } = o, C = P.CANAL, K = C.lock, W = C.water, vd = LOCK.vd, WU = M.water.userData.u, U = WATER.U, V = new THREE.Vector3(), rnd = Math.random;
  const Q = { full: { nx: 288, nz: 60, dx: 1 / 6, terms: 3, hz: 60, end: 3.5 }, lite: { nx: 144, nz: 40, dx: 0.25, terms: 2, hz: 30, end: 3 } };
  U.uWvW.value = new THREE.Vector4(0, 1, C.yWater, 0); U.uWvC.value = new THREE.Vector4(0, 0, 1, 1); U.uWvTm = WU.uTime;
  const LV = (P.FEATURES ?? []).find(f => f.kind === 'lavoir'), S = { q: 'off', k: 0, want: 0, reg: '', on: false, ms: 0, flow: 0, surge: 0, drops: 0, shifts: 0 };
  let sim = null, tex = null, buf = null, Y = null, mesh = null, mat = null, acc = 0, key = '', keyT = 0, x0w = 0, x1w = 0, fl0 = 0, calm = 0;
  const hF = new Float32Array(1), hU = new Uint32Array(hF.buffer), hB = new Uint32Array(512), hS = new Uint32Array(512);     // (three's own toHalfFloat, without its range checks: 4 numbers a cell, every step)
  for (let i = 0; i < 256; i++) { const e = i - 127, b = e < -27 ? 0 : e < -14 ? 0x0400 >> (-e - 14) : e <= 15 ? (e + 15) << 10 : 0x7c00, q = e < -27 ? 24 : e < -14 ? -e - 1 : e <= 15 ? 13 : e < 128 ? 24 : 13; hB[i] = b; hB[i | 256] = b | 0x8000; hS[i] = hS[i | 256] = q; }
  const half = v => { hF[0] = v; const f = hU[0], e = f >>> 23; return hB[e] + ((f & 0x7fffff) >> hS[e]); };

  // ------------------------------------------------ the patch: the canal's material, lifted by the waves
  function material() {
    const m = new THREE.MeshPhongMaterial(); m.copy(M.water); m.userData = {}; m.defines = { ...(m.defines ?? {}), WV_PATCH: 1 }; m.depthWrite = false;   // rings, wakes and fish lie on it whatever its height
    m.onBeforeCompile = (sh, r) => M.water.onBeforeCompile(sh, r); m.customProgramCacheKey = () => M.water.customProgramCacheKey() + 'patch'; m.map = M.water.map; return m;
  }
  function build(q) {
    if (S.q === q) return; S.q = q; S.k = 0; S.on = false; U.uWvW.value.w = 0; key = ''; S.reg = '';
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); tex.dispose(); mesh = sim = null; }
    if (q === 'off') return;
    const c = Q[q]; sim = makeSim({ ...c, z0: -W }); buf = new Uint16Array(c.nx * c.nz * 4);
    tex = new THREE.DataTexture(buf, c.nx, c.nz, THREE.RGBAFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true; U.uWvT.value = tex; U.uWvW.value.y = 1 / (c.nx * c.dx);
    const g = new THREE.PlaneGeometry(c.nx * c.dx, 2 * W, c.nx, c.nz).rotateX(-Math.PI / 2).translate(c.nx * c.dx / 2, 0, 0); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    mat ??= material(); mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.visible = false; mesh.raycast = () => { }; mesh.name = 'live water'; scene.add(mesh);
  }

  // ------------------------------------------------ where the water is: the pools and the chamber, joined where a gate stands open
  const A0 = -118, RG = { a: ['a', A0, K.x0 - vd], c: ['c', K.x0, K.x1 - vd], l: ['l', K.x1, C.gates[1][0] + 6], ac: ['ac', A0, K.x1 - vd], cl: ['cl', K.x0, C.gates[1][0] + 6] };
  function region(x) {
    const up = LOCK.S.gate.up > 0.9, low = LOCK.S.gate.low > 0.9, at = x < K.x0 - vd / 2 ? 'a' : x < K.x1 - vd / 2 ? 'c' : 'l';
    return up && at !== 'l' ? RG.ac : low && at !== 'a' ? RG.cl : RG[at];
  }
  const solidAt = (x, z) => {
    if (x < x0w || x > x1w) return true; const az = Math.abs(z);
    if (az > W - P.BRIDGE.pier) for (const b of P.BRIDGES) if (Math.abs(x - b.x) < b.w / 2) return true;
    if (LV && Math.sign(z) === LV.side && az > W - LV.deep && Math.abs(x - LV.x) < LV.w / 2) return true;
    for (const b of BOATS.list) { if (b.free) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), l = ((x - b.x) * c - (z - b.z) * s) / (b.len / 2), w = ((x - b.x) * s + (z - b.z) * c) / (b.beam / 2); if (Math.abs(l) < 0.97 && Math.abs(w) < 0.92 * (1 - l ** 6)) return true; }
    return false; };
  function place(fx) {                       // the window follows you in long steps
    const c = Q[S.q], len = c.nx * c.dx, [rg, a, b] = region(fx);
    let x = Math.max(a, Math.min(b - len, fx - len / 2)); if (b - a < len) x = a; x = Math.floor(x / 0.5 + 1e-6) * 0.5;
    const bs = BOATS.list.reduce((s, q) => s + (q.free ? '-' : Math.round(q.x * 10)) + ',', rg);
    const same = S.reg && (rg.includes(S.reg) || S.reg.includes(rg)) && Math.abs(U.uWvW.value.z - LOCK.levelAt(fx)) < 0.3;
    if (!same) { sim.clear(); sim.x0 = x; S.k = 0; } else if (Math.abs(x - sim.x0) < 6 && bs === key && x0w === a && x1w === b) return; else if (Math.abs(x - sim.x0) >= 6 || x0w !== a || x1w !== b) { const n = Math.round((x - sim.x0) / c.dx); if (n) { sim.shift(n); S.shifts++; } }
    S.reg = rg; key = bs; x0w = a; x1w = b; sim.setSolid(solidAt);
    const oL = sim.x0 > a + 0.6, oR = sim.x0 + len < b - 0.6; sim.setEnds(oL, oR, c.end / c.dx);
    const e0 = Math.max(a, sim.x0), e1 = Math.min(b, sim.x0 + len); U.uWvC.value.set(e0, e1, 1 / (oL ? c.end : 0.5), 1 / (oR ? c.end : 0.5)); U.uWvW.value.x = sim.x0; mesh.position.x = sim.x0;
  }

  // ------------------------------------------------ what the others ask
  const sm = f => f * f * (3 - 2 * f), cl = f => f < 0 ? 0 : f > 1 ? 1 : f;
  const k = x => { if (!S.on) return 0; const c = U.uWvC.value; return sm(cl((x - c.x) * c.z)) * sm(cl((c.y - x) * c.w)) * U.uWvW.value.w; };
  WATER.k = k; WATER.s = (x, z) => { const f = k(x); return f > 0 ? f * sim.at(x, z) : 0; };
  WATER.h = (x, z) => { const f = k(x); return f > 0 ? f * (sim.at(x, z) + trains(x, z, WU.uTime.value)) : 0; };
  WATER.drop = (x, z, r = 0.3, amp = 0.05) => { if (!S.on || Math.abs(z) > W) return; sim.drop(x, z, r, amp); S.drops++; calm = 0; };
  // the current: a hand's breadth a second to the lock; when the paddles are up the chamber's water comes from (or goes to) the pools
  const wake = br => { const d = br.x + br.w / 2; return x => x > d && x < d + 2.4; }, EDDY = P.BRIDGES.map(wake);
  WATER.flow = (x, z = 0) => { const az = Math.abs(z), prof = 1 - 0.75 * sm(cl((az - 2.8) / 2)); let u = 0.055;
    if (x < K.x0) { u += Math.max(0, S.flow) * Math.exp((x - K.x0) / 70); if (az > 3.6 && EDDY.some(e => e(x))) return -0.4 * u; } else if (x > K.x1) u = 0.055 + Math.max(0, -S.flow) * Math.exp((K.x1 - x) / 40); else u = 0; return u * prof; };

  // ------------------------------------------------ the feeders: what moves in the water since the last step
  const last = new Map();
  function hull(id, x, z, yaw, L, B, D, dt) {
    let a = last.get(id); if (!a) { last.set(id, a = { x, z, yaw, t: 0 }); return; } const b = HB; b.x = x; b.z = z; b.yaw = yaw; const d = Math.hypot(x - a.x, z - a.z), dy = Math.abs(yaw - a.yaw);
    if (d > 0.8 || dy > 1) { a.x = x; a.z = z; a.yaw = yaw; return; }
    if (d + dy * L * 0.3 < 1e-4) return;
    sim.hull(a, b, L, B, D); a.x = x; a.z = z; a.yaw = yaw; if (d / dt > 0.05) calm = 0; }
  let PR = false; const HB = { x: 0, z: 0, yaw: 0 }, OA = [0, 1].map(() => ({ x: 0, y: 0, z: 0, in: false }));
  function feed(dt) {
    const c = Q[S.q], x0 = sim.x0 - 2, x1 = sim.x0 + c.nx * c.dx + 2, near = x => x > x0 && x < x1;
    for (const b of BOATS.list) { if (!b.free || !b.g.visible || !near(b.x)) { last.delete(b); continue; } const big = b.len > 6; hull(b, b.x, b.z, b.yaw, b.len, b.beam, big ? 0.26 : 0.1, dt); }
    // the cruiser fills a third of the canal: the water squeezed past her runs faster and stands lower (a few centimetres), so she carries a hollow with her that tugs at every boat she passes; her screw churns the wake
    const cr = CRUISE?.boat, u = cr && cr.g.visible ? CRUISE.ST.v : 0, D = Math.min(0.08, u * u * 0.048); if (D > 0.002 && near(cr.x)) { PR = true; calm = 0; for (let i = 0; i < c.nx; i++) { const e = (sim.x0 + (i + 0.5) * c.dx - cr.x) / (cr.len * 0.55); sim.pr[i] = D * Math.exp(-e * e); }
      if (u > 0.3 && rnd() < 0.5) { const sx = cr.x - CRUISE.ST.dir * (cr.len / 2 + 0.3 + rnd()); if (near(sx)) sim.drop(sx, cr.z + (rnd() - 0.5) * 1.4, 0.25 + rnd() * 0.2, (rnd() - 0.4) * 0.03 * u); } }
    else if (PR) { PR = false; sim.pr.fill(0); }
    if (ROW?.R.on) ROW.oars.forEach((q, i) => { q.g.updateWorldMatrix(true, false); V.set(0, 0, 1.68).applyMatrix4(q.g.matrixWorld); const a = OA[i], lvl = LOCK.levelAt(V.x), wet = V.y < lvl + 0.03, vx = V.x - a.x, vz = V.z - a.z, d = Math.hypot(vx, vz);
      if (wet && d < 0.5 && near(V.x) && Math.abs(V.z) < W) { if (!a.in) sim.drop(V.x, V.z, 0.22, 0.05); else if (d > 1e-4) sim.push(V.x, V.z, 0.26, vx * 0.42, vz * 0.42); calm = 0; }
      a.x = V.x; a.z = V.z; a.in = wet; });
    const m = Math.max(0.5, c.dx * 3);
    for (const d of ducks) if (d.st !== 'fly' && near(d.x) && d.sp > 0.03) hull(d, d.x, d.z, d.yaw - Math.PI / 2, m, m * 0.7, 0.022, dt); else last.delete(d);
    for (const d of swans) if (!d.gone && near(d.x) && d.sp > 0.03) hull(d, d.x, d.z, d.yaw - Math.PI / 2, Math.max(m, d.size), Math.max(m * 0.7, d.size * 0.5), 0.04 * d.size, dt); else last.delete(d);
    // hard rain roughens it (the fine rings of a drizzle stay in the shader)
    const I = rain(); if (I > 0.25) { calm = 0; for (let n = (I - 0.2) * (S.q === 'full' ? 9 : 4); n > 0; n--) if (n >= 1 || rnd() < n) sim.drop(sim.x0 + rnd() * c.nx * c.dx, (rnd() - 0.5) * 2 * W, c.dx * 1.4, 0.006 + 0.008 * rnd()); }
    // the paddles: the chamber boils while it fills, the lower pool while it empties; the first pull draws a long low wave out of the pool, shutting them sends one back
    const f = LOCK.S.flow ?? 0, df = f - fl0; fl0 = f;
    if (Math.abs(f) > 0.004) { calm = 0; const bx = f > 0 ? K.x0 + 0.6 : K.x1 + 0.6, a = Math.abs(f); for (let n = 0; n < (S.q === 'full' ? 3 : 2); n++) { const x = bx + rnd() * 4.5; if (near(x)) sim.drop(x, (rnd() - 0.5) * 7.5, 0.3 + rnd() * 0.35, (rnd() - 0.35) * a * 1.5 * Math.exp(-(x - bx) / 3)); } }
    if (Math.abs(df) > 0.01) { const up = near(K.x0 - vd - 1); for (const z of [-3.2, 0, 3.2]) if (up && (f > 0 || df < 0)) sim.drop(K.x0 - vd - 1.2, z, 1.5, df * 0.9); }
  }

  // ------------------------------------------------ to the card: height, slopes, and how high the walls were wetted
  function pack(dt, ahead) {
    const { nx, nz, dx, h, v, wet, solid } = sim, i2 = 1 / (2 * dx), dry = dt * 0.0011, lap = 0.012;
    if (!Y || Y.length !== nx * nz) Y = new Float64Array(nx * nz); for (let q = 0; q < Y.length; q++) Y[q] = h[q] + v[q] * ahead;
    for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) {
      const p = q * 4; if (solid[q]) { buf[p] = buf[p + 1] = buf[p + 2] = buf[p + 3] = 0; continue; }
      const y = Y[q], l = i > 0 && !solid[q - 1] ? Y[q - 1] : y, r = i < nx - 1 && !solid[q + 1] ? Y[q + 1] : y, a = j > 0 && !solid[q - nx] ? Y[q - nx] : y, b = j < nz - 1 && !solid[q + nx] ? Y[q + nx] : y;
      const e = wet[q] - dry; wet[q] = y + lap > e ? y + lap : e;
      buf[p] = half(y); buf[p + 1] = half((r - l) * i2); buf[p + 2] = half((b - a) * i2); buf[p + 3] = half(wet[q]);
    }
    // stone takes its water's colour of height, so nothing fades to zero where a bilinear read touches it
    for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) if (solid[q]) { const n = j > 0 && !solid[q - nx] ? q - nx : j < nz - 1 && !solid[q + nx] ? q + nx : i > 0 && !solid[q - 1] ? q - 1 : i < nx - 1 && !solid[q + 1] ? q + 1 : -1; if (n >= 0) { const p = q * 4, s = n * 4; buf[p] = buf[s]; buf[p + 1] = buf[s + 1]; buf[p + 2] = buf[s + 2]; buf[p + 3] = buf[s + 3]; } }
    tex.needsUpdate = true;
  }

  // ------------------------------------------------ the wet edge along the walls: quays, piers, the lavoir's step, the pool below the lock
  const edge = (() => {
    const pos = [], nor = [], lv = [], idx = [], add = (x0, z0, x1, z1, nx, nz, y) => { const b = pos.length / 3; for (const [x, z] of [[x0, z0], [x1, z1]]) for (const dy of [-0.14, 0.34]) { pos.push(x + nx * 0.006, y + dy, z + nz * 0.006); nor.push(nx, 0, nz); lv.push(y); } idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); };
    for (const s of [-1, 1]) { const cut = [...P.BRIDGES.map(b => [b.x - b.w / 2, b.x + b.w / 2, W - P.BRIDGE.pier]), ...(LV && LV.side === s ? [[LV.x - LV.w / 2, LV.x + LV.w / 2, W - LV.deep]] : [])].sort((a, b) => a[0] - b[0]); let x = A0;
      for (const [a, b, z] of cut) { add(x, s * W, a, s * W, 0, -s, C.yWater); add(a, s * W, a, s * z, -1, 0, C.yWater); add(a, s * z, b, s * z, 0, -s, C.yWater); add(b, s * z, b, s * W, 1, 0, C.yWater); x = b; }
      add(x, s * W, K.x0, s * W, 0, -s, C.yWater); add(K.x1, s * W, RG.l[2], s * W, 0, -s, C.yWaterLow); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(lv, 1)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...U, uSky: WU.uSkyHor },
      vertexShader: 'attribute float aL; varying vec3 vP; varying vec2 vN; varying float vL;\n#include <fog_pars_vertex>\nvoid main() { vP = position; vN = normal.xz; vL = aL; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
      fragmentShader: `uniform vec3 uSky; varying vec3 vP; varying vec2 vN; varying float vL;
        #include <fog_pars_fragment>
        ${WAVE_GLSL}
        float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.0) * 127.1) * 43758.5), f); }
        void main() {
          vec2 p = vP.xz + vN * 0.12; float s = dot(vP.xz, abs(vN.yx)), f = abs(uWvW.z - vL) < 0.05 ? wvF(p.x) : 0.0, tr = wvTr(p, uWvTm);
          vec4 w = f > 0.0 ? wvS(p) : vec4(0.0); float h = tr * max(f, 0.35) + w.x * f + 0.004, top = max(max(w.w * f, h) + 0.012, 0.045) + 0.03 * (n1(s * 5.0) - 0.4) + 0.012 * n1(s * 23.0), y = vP.y - vL;     // the film climbs a little and its edge is ragged
          if (y < h - 0.004 || y > top) discard;
          float px = fwidth(vP.y) + 1e-5, band = smoothstep(top, top - 0.03, y), lit = dot(uSky, vec3(0.3, 0.55, 0.15));
          float line = smoothstep(0.009 + px, 0.004, y - h) * min(1.0, 0.012 / px) * (0.55 + 0.45 * n1(s * 9.0 + uWvTm * 0.7));       // the meniscus: water drawn up the stone, a hair of sky in it
          float gl = smoothstep(0.55, 0.9, n1(s * 14.0) * n1(y * 60.0 + s * 3.0 + 7.0)) * band * 0.25;                               // the wet stone shines here and there
          vec3 c = mix(vec3(0.012, 0.016, 0.013) * (0.3 + lit), uSky * 0.7, clamp(line * 0.7 + gl * 0.5, 0.0, 1.0)); gl_FragColor = vec4(c, max(band * 0.5, line * 0.75));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` });
    const e = new THREE.Mesh(g, m); e.frustumCulled = false; e.renderOrder = 2; e.raycast = () => { }; scene.add(e); return e; })();
  // hulls too: wetted a hand above the water, darker below it (outside only: a boat's floor lies under the water line and is dry)
  for (const m of new Set([BOATS.mat, CRUISE?.mat].filter(Boolean))) { const was = m.onBeforeCompile, wk = m.customProgramCacheKey, ck = Object.hasOwn(m, 'customProgramCacheKey') ? wk.call(m) : '';
    m.onBeforeCompile = (sh, r) => { was?.call(m, sh, r); Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vWq, vWc;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWq = (modelMatrix * vec4(transformed, 1.0)).xyz; vWc = modelMatrix[3].xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWq, vWc;\n${WAVE_GLSL}`).replace('#include <opaque_fragment>', `{ vec3 wn = inverseTransformDirection(normal, viewMatrix);
        if (vWq.y < vWc.y + 0.3 && dot(wn.xz, vWq.xz - vWc.xz) > 0.0) { vec2 q = vWq.xz + normalize(wn.xz + 1e-4) * 0.22; float f = wvF(q.x); vec4 w = f > 0.0 ? wvS(q) : vec4(0.0); float lv = f > 0.0 ? uWvW.z : vWc.y, y = vWq.y - lv - f * (w.x + wvTr(q, uWvTm));
          float t = max(0.035, w.w * f) + 0.012 * sin(vWq.x * 9.0) ; outgoingLight *= mix(1.0, 0.5, smoothstep(t + 0.015, t - 0.015, y)); outgoingLight += vec3(0.07, 0.08, 0.085) * smoothstep(0.02, 0.006, abs(y - 0.008)) * dot(outgoingLight, vec3(1.5)); } }
      #include <opaque_fragment>`); };
    m.customProgramCacheKey = () => ck + '|wethull1'; m.needsUpdate = true; }

  // ------------------------------------------------ moored boats: lifted, tipped and pushed about by the water round them
  const lift = (b, c, s, l, a) => WATER.s(b.x + c * l + s * a, Math.max(-W + 0.05, Math.min(W - 0.05, b.z - s * l + c * a)));
  BOATS.ride = (b, dt) => {
    const w = b.wv ??= { y: 0, vy: 0, p: 0, vp: 0, r: 0, vr: 0, z: 0, vz: 0, x: 0, vx: 0 }; if (!S.on || k(b.x) <= 0) { for (const q in w) w[q] *= 1 - Math.min(1, dt * 2); return w; }
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), L = b.len * 0.36, B = b.beam / 2 + 0.2;
    const bp = lift(b, c, s, L, B), bs = lift(b, c, s, L, -B), mp = lift(b, c, s, 0, B), ms = lift(b, c, s, 0, -B), sp = lift(b, c, s, -L, B), ss = lift(b, c, s, -L, -B), big = Math.min(1, 4 / b.len), wall = Math.sign(b.z);
    const oY = 6.2 * Math.sqrt(big) + 0.6, oR = b.len > 10 ? 1.9 : 2.7, oP = 4.2 * Math.sqrt(big) + 0.5;
    const ty = (bp + bs + mp + ms + sp + ss) / 6, tp = (bp + bs - sp - ss) / 2 / (2 * L), tr = (bp + mp + sp - bs - ms - ss) / 3 / (2 * B);       // tr > 0: higher to port (+z)
    w.vy += (oY * oY * (ty - w.y) - 2 * 0.3 * oY * w.vy) * dt; w.y += w.vy * dt; w.vp += (oP * oP * (tp * 1.2 - w.p) - 2 * 0.25 * oP * w.vp) * dt; w.p += w.vp * dt; w.vr += (oR * oR * (tr * 1.5 - w.r) - 2 * 0.12 * oR * w.vr) * dt; w.r += w.vr * dt;
    // sideways she slides down the wave: off the wall until the lines come taut, back onto her fenders with a soft stop
    w.vz += (-9.81 * tr * (c >= 0 ? 1 : -1) * 0.8 * big - 0.8 * w.z - 0.5 * w.vz) * dt; w.z += w.vz * dt; const out = -wall * w.z; if (out < -0.05) { w.z = wall * 0.05; w.vz *= -0.25; } else if (out > 0.16) { w.z = -wall * 0.16; w.vz *= -0.1; }
    w.vx += (-9.81 * tp * (c >= 0 ? 1 : -1) * 0.6 * big + WATER.flow(b.x, b.z) * 0.05 - 0.7 * w.x - 0.5 * w.vx) * dt; w.x = Math.max(-0.14, Math.min(0.14, w.x + w.vx * dt));
    return w; };

  let lastPos = null;
  function update(dt, pos, eyeY) {
    S.flow += (((LOCK.S.flow ?? 0) * 4.4) - S.flow) * Math.min(1, dt / 2.5); U.uWvD.value += Math.max(0, S.flow) * 0.5 * dt;                                   // the surge carries the leaves along
    if (S.q === 'off') { S.on = false; return; }
    const fx = Math.max(A0 + 1, Math.min(RG.l[2], pos.x)), near = Math.abs(pos.z) < 30 && pos.y < 12 && Math.abs(pos.x) < 135; S.want = near ? 1 : 0;
    if (!near && S.k <= 0) { S.on = false; mesh.visible = false; U.uWvW.value.w = 0; return; }
    const t0 = performance.now(); S.on = true; if (near) { keyT -= dt; const rg = region(fx); if (keyT <= 0 || rg[0] !== S.reg || (lastPos !== null && Math.abs(fx - lastPos) > 2)) { keyT = 0.3; lastPos = fx; place(fx); } }
    S.k = Math.max(0, Math.min(1, S.k + (near ? dt / 0.8 : -dt / 0.8))); const w = U.uWvW.value; w.w = sm(S.k); w.z = LOCK.levelAt((U.uWvC.value.x + U.uWvC.value.y) / 2); if (S.reg !== 'ac') w.z = LOCK.levelAt(fx); else w.z = C.yWater;
    mesh.position.y = w.z; mesh.visible = S.k > 0;
    const hz = Q[S.q].hz; acc = Math.min(acc + dt, 3.01 / hz); calm += dt; let n = 0; while (acc >= 1 / hz) { acc -= 1 / hz; feed(1 / hz); if (sim.amp > 2e-4 || calm < 3) sim.step(1 / hz); else if (sim.amp > 0) { sim.h.fill(0); sim.v.fill(0); sim.amp = 0; } n++; }
    if (n || S.q === 'lite') pack(dt, S.q === 'lite' ? acc : 0);
    S.ms += (performance.now() - t0 - S.ms) * 0.05;
  }
  return { S, U, update, build, k, edge, get sim() { return sim; }, get mesh() { return mesh; }, Q, region };
}
