// Cendrevoir: atmosphere (step 10a). Air and sound, all generated (no files):
// - light shafts: the sun through the church's windows, swept down to the floor (additive, fading), with dust motes
//   drifting in them; rebuilt as the sun moves through the day;
// - footsteps by surface (setts and flags, oak boards, tiles, gravel), each with the room it is in: the church rings
//   for three and a half seconds, a shop a quarter second, the street a short slap-back;
// - an ambient bed: wind in the streets (gusting), the canal lapping at the quay walls (louder down on the wharves),
//   sparrows and a blackbird outside, a low room tone indoors; the church bells toll every two minutes from the tower.
// - outdoors (step 10b): smoke from a third of the chimneys drifting off on the wind, plane-tree leaves falling and
//   lying in drifts round the trunks, low mist breathing over the canal. Smoke and leaves move on the GPU (no CPU work).
// The sound starts on the first click / VR entry (browsers need a gesture); visuals are built at once.

import { SPECIES } from './season.mjs';
export function makeVibes(THREE, scene, P, T, sunDir, groundY = () => 0, occ = null) {
  // where a lying leaf would be over the canal: null on the water (none there: the floating leaves are clutter.mjs's), the wharf's height on a wharf
  const canalY = (x, z) => (x < P.CANAL.wharfX[0] || x > P.CANAL.wharfX[1] || Math.abs(z) > P.CANAL.wharf || P.BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2 + 0.2)) ? undefined : Math.abs(z) < P.CANAL.water + 0.1 ? null : Math.abs(z) > 7.25 ? undefined : P.CANAL.yWharf;   // the wharf stairs along the wall: the ray finds the step
  const church = T.interiors.find(I => I.church), L = sunDir.clone().negate();     // L: the way the sunlight travels
  const group = new THREE.Group(); scene.add(group);
  // ------------------------------------------------ light shafts in the church
  let motes = null, shafts = null, lastL = null;
  // the beams: every window the sun reaches, swept along the sunlight down to the floor; rebuilt as the sun moves (step 10e)
  // the church's inside (tower hall, nave with its aisles, choir): a beam stops where it would leave it
  const CD = P.churchDims ? P.churchDims() : null, CX0 = P.CHURCH_X0, CZC = P.CHURCH_ZC;
  const inChurch = (x, z) => { if (!CD) return true; const lx = x - CX0, lz = Math.abs(z - CZC);
    return (lx > 0.8 && lx < CD.T && lz < CD.T / 2 - 0.8) || (lx >= CD.T && lx < CD.XNe && lz < CD.Za - 1.0) || (lx >= CD.XNe && lx < CD.XA - 1.0 && lz < CD.cw2 - 1.0); };
  function clipIn(p, L, len) { for (let t = 1.2; t < len; t += 0.4) if (!inChurch(p[0] + L.x * t, p[2] + L.z * t)) return Math.max(0.5, t - 0.4); return len; }
  function buildShafts(L) {
    const pos = [], col = [], beams = [];
    if (L.y < -0.02) for (const w of church.windows) {
      const d = w.n[0] * L.x + w.n[1] * L.z; if (d < 0.12) continue;             // only windows the sun reaches
      const len = w.q.map(p => clipIn(p, L, Math.min(34, (p[1] - 0.02) / -L.y))), far = w.q.map((p, k) => [p[0] + L.x * len[k], p[1] + L.y * len[k], p[2] + L.z * len[k]]);
      const a = 0.04 * Math.min(1, d * 1.6);
      for (let k = 0; k < 4; k++) {
        const j = (k + 1) % 4, v = [w.q[k], w.q[j], far[j], w.q[k], far[j], far[k]], cc = [a, a, 0, a, 0, 0];
        v.forEach((p, i) => { pos.push(...p); col.push(cc[i], cc[i] * 0.92, cc[i] * 0.74); });
      }
      beams.push({ q: w.q, far });
    }
    const g = shafts.geometry, gp = g.attributes.position, gc = g.attributes.color;      // fixed buffers (sized for every window): no new GPU buffers as the sun moves
    gp.array.set(pos); gc.array.set(col); gp.needsUpdate = gc.needsUpdate = true; g.setDrawRange(0, pos.length / 3);
    // dust motes: scattered through the beams, each drifting slowly round its own spot
    const { base, ph } = motes; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < ph.length; i++) {
      if (!beams.length) { base.set([0, -50, 0], i * 3); continue; }
      const b = beams[Math.floor(rnd() * beams.length)], s = rnd(), t = rnd(), f = 0.05 + rnd() * 0.85;
      const lerp = (a, c, x) => a.map((v, k) => v + (c[k] - v) * x), nearP = lerp(lerp(b.q[0], b.q[1], s), lerp(b.q[3], b.q[2], s), t), farP = lerp(lerp(b.far[0], b.far[1], s), lerp(b.far[3], b.far[2], s), t);
      base.set(lerp(nearP, farP, f), i * 3); ph[i] = rnd() * 100;
    }
    motes.mp.set(base); motes.pts.geometry.attributes.position.needsUpdate = true; lastL = L.clone();
  }
  if (church?.windows) {
    shafts = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    shafts.renderOrder = 5; shafts.frustumCulled = false; group.add(shafts);
    const NV = church.windows.length * 24; shafts.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NV * 3), 3)); shafts.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NV * 3), 3));
    const N = 700, base = new Float32Array(N * 3), mp = new Float32Array(N * 3), ph = new Float32Array(N);
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    const pts = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xffe6b8, size: 0.035, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    pts.frustumCulled = false; pts.renderOrder = 6; group.add(pts);
    motes = { pts, base, mp, ph, t: 0 };
    buildShafts(L);
  }
  // the time of day (step 10e): where the sun is and how strong; the birds' busyness
  const DAY = { sunK: 1, birdK: 1 }, _L2 = new THREE.Vector3();
  function setFogSun(k) { DAY.fogSun = k; }
  function setRain(I, wind, light = 1) { U.uLight.value *= light; DAY.birdK = Math.max(Math.min(DAY.birdK, 0.06), DAY.birdK * (1 - Math.min(1, I * 1.6))); WIND.set(0.55, 0, -0.18).multiplyScalar(1 + 1.5 * wind); }   // weather.mjs: the birds go quiet in the rain; smoke and leaves tear off faster in a blow, greyer under the cloud
  function setCanalMist(k) { U.uMist.value = k; }            // weather.mjs: 0 a clear afternoon .. 1 dawn fog
  function setDay(sunDir, sunK, birdK, light = 1) {
    sunK *= DAY.fogSun ?? 1;
    DAY.sunK = sunK; DAY.birdK = birdK; U.uLight.value = light;
    if (shafts) { const L2 = _L2.copy(sunDir).negate(); if (!lastL || lastL.angleTo(L2) > 0.02) buildShafts(L2); shafts.material.opacity = sunK; motes.pts.material.opacity = 0.55 * sunK; shafts.visible = motes.pts.visible = sunK > 0.01; }
  }

  // ------------------------------------------------ candle flames (step 10d): every wick in the church burns
  // A teardrop on each wick, drawn on the GPU: it leans and stretches with its own draught, gutters now and then, white-
  // yellow at the root with a faint blue base and an orange tip; round it a soft glow that breathes with the flame. The
  // sanctuary lamp's red glass glows the same way. 77 points, no CPU work.
  const UF = { uTime: { value: 0 }, uHalfH: { value: 300 } };
  if (church?.candles?.length) {
    const org = [], ph = [];
    for (const [x, y, z, s] of church.candles) { org.push(x, y, z); ph.push((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 + 1, s, 0); }
    if (church.sanct) { const [x, y, z] = church.sanct; org.push(x, y, z); ph.push(0.37, 0.3, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(org, 3)); g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 3));
    const vs = (glow) => `attribute vec3 aPh; uniform float uTime, uHalfH; varying float vK; varying float vR; varying float vS;
      void main() { float t = uTime + aPh.x * 50.0;
        float k = 0.82 + 0.1 * sin(t * 9.3) + 0.06 * sin(t * 23.1 + 1.3) + 0.05 * sin(t * 3.7);
        float gut = smoothstep(0.93, 1.0, sin(t * 0.37 + aPh.x * 9.0) * sin(t * 1.13)); k *= 1.0 - 0.45 * gut;   // a guttering now and then
        vK = k; vR = aPh.z; vS = sin(t * 2.1) * 0.6 + sin(t * 5.3 + 2.0) * 0.4 + gut * sin(t * 31.0) * 1.5;      // vS: the draught's lean
        float h = aPh.y * (aPh.z > 0.5 ? 1.0 : (0.9 + 0.4 * k));
        vec4 mv = modelViewMatrix * vec4(position + vec3(0.0, ${glow ? 'aPh.y * 0.5' : 'h * 0.5'}, 0.0), 1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = ${glow ? '(aPh.z > 0.5 ? 0.9 : 7.0) * aPh.y * (0.85 + 0.25 * k)' : 'h'} * projectionMatrix[1][1] * uHalfH / -mv.z;
        if (-mv.z > 60.0) gl_PointSize = 0.0; }`;
    const flame = new THREE.ShaderMaterial({ uniforms: UF, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: vs(false),
      fragmentShader: `varying float vK; varying float vR; varying float vS;
        void main() { if (vR > 0.5) discard; vec2 c = gl_PointCoord; float v = 1.0 - c.y, x = (c.x - 0.5) - vS * 0.06 * v * v;
          float w = 0.2 * pow(max(sin(3.14159 * pow(clamp(v, 0.0, 1.0), 0.62)), 0.0), 0.9) * (1.0 - 0.25 * v); float r = abs(x) / max(w, 1e-3); if (r > 1.0 || v < 0.02) discard;
          float core = smoothstep(0.75, 0.0, r) * smoothstep(0.95, 0.3, v);
          vec3 col = mix(vec3(1.0, 0.55, 0.16), vec3(1.0, 0.93, 0.7), core) + vec3(0.1, 0.2, 0.9) * smoothstep(0.16, 0.0, v) * 0.6;
          gl_FragColor = vec4(col * vK, (1.0 - r * r) * smoothstep(1.0, 0.75, v)); }` });
    const glow = new THREE.ShaderMaterial({ uniforms: UF, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: vs(true),
      fragmentShader: `varying float vK; varying float vR;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float a = pow(1.0 - r, 2.2) * vK;
          gl_FragColor = vec4(vR > 0.5 ? vec3(0.9, 0.12, 0.08) * 0.8 : vec3(1.0, 0.7, 0.35) * 0.45, a); }` });
    for (const m of [glow, flame]) { const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 7; group.add(pts); }
  }

  // ------------------------------------------------ outdoors: chimney smoke, falling leaves and leaf drifts, canal mist
  const WIND = new THREE.Vector3(0.55, 0, -0.18);                                 // from the west-south-west, as the weather
  const CN = P.CANAL, BR = P.BRIDGES;
  const U = { uCan: { value: new THREE.Vector4(CN.water, CN.wharf, CN.wharfX[0], CN.wharfX[1]) }, uBrX: { value: new THREE.Vector3(...BR.map(b => b.x)) }, uBrW: { value: new THREE.Vector3(...BR.map(b => b.w / 2 + 0.2)) }, uTime: { value: 0 }, uHalfH: { value: 300 }, uWind: { value: WIND }, uLight: { value: 1 }, uMist: { value: 0.5 } };
  const FU = { uFall: { value: [1, 1, 1, 1, 1] }, uFallC: { value: SPECIES.map(() => new THREE.Vector4()) } }, DRIFT = { mesh: null, n: 0, more: null }, fract = x => x - Math.floor(x); U.uSmoke = { value: 1 };
  // the year (season.mjs): smoke from more or fewer hearths, how thickly the leaves fall and lie. November's extra carpet is
  // laid once, a few hundred leaves a frame, the first time it is wanted: kites of two triangles round every tree and in the gutters' lee
  function season(S) {
    U.uSmoke.value = S.amt.smoke; const x = S.sd, early = Math.max(0, Math.min(1, (x - 248) / 20));
    SPECIES.forEach((s, i) => { const petal = s === 'apple' && S.bloom.apple > 0.02 && x < 200; FU.uFall.value[i] = x === 275 ? 1 : petal ? 2.2 * S.bloom.apple : x < 248 || S.leaf[s] < 0.02 || (s === 'oak' && x < 240) ? (S.leaf[s] < 0.02 ? -1 : -1) : early + 3 * S.falling[s];
      const c = S.leafc[s]; if (petal) FU.uFallC.value[i].set(0.92, 0.82, 0.82, 2); else FU.uFallC.value[i].set(c.A[0] * 1.15, c.A[1] * 1.15, c.A[2] * 1.15, Math.min(1, c.w * 0.8)); });
    const L = S.litter, k = Math.min(1, L); DRIFT.mesh.geometry.setDrawRange(0, 18 * Math.floor(DRIFT.n * k)); DRIFT.mesh.visible = k > 0.002;
    const old = Math.max(0, Math.min(1, (x - 290) / 45)) + (x < 120 ? 1 : 0); DRIFT.mesh.material.color.setRGB(1 - 0.42 * old, 1 - 0.5 * old, 1 - 0.55 * old);                  // brown, then dark and sodden
    DRIFT.want = Math.max(0, (L - 1) / 2); if (DRIFT.want > 0 && !DRIFT.more) startMore(); if (DRIFT.more) { DRIFT.more.mesh.visible = DRIFT.want > 0; DRIFT.more.mesh.material.color.copy(DRIFT.mesh.material.color); showMore(); }
  }
  const MORE = 15000;
  function startMore() { const g = new THREE.BufferGeometry(), nor = new Float32Array(MORE * 18); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MORE * 18), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MORE * 18), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); mesh.frustumCulled = false; mesh.receiveShadow = true; group.add(mesh); DRIFT.more = { mesh, tries: 0, made: 0 }; }
  const showMore = () => { const m = DRIFT.more; m.mesh.geometry.setDrawRange(0, 6 * Math.min(m.made, Math.floor(MORE * Math.min(1, DRIFT.want)))); };
  const TONE2 = [[0.5, 0.33, 0.13], [0.46, 0.27, 0.1], [0.55, 0.42, 0.15], [0.38, 0.24, 0.12], [0.5, 0.36, 0.12]];
  function layMore() {                                       // one frame's share
    const M = DRIFT.more, P3 = M.mesh.geometry.attributes.position, C3 = M.mesh.geometry.attributes.color, n0 = M.made;
    for (let q = 0; q < 260 && M.made < MORE && M.tries < MORE * 2; q++) {
      const i = M.tries++, h = n => fract(Math.sin(i * 0.8191 + n * 57.31) * 43758.5453), t = DRIFT.trees[Math.floor(h(1) * DRIFT.trees.length)], a = h(2) * 6.283, r = 0.3 + Math.pow(h(3), 0.62) * 6.2;
      const x = t.p[0] + Math.cos(a) * r + WIND.x * h(4) * 3, z = t.p[1] + Math.sin(a) * r + WIND.z * h(5) * 3, cy = DRIFT.canalY(x, z); if (cy === null) continue;
      const g0 = cy ?? groundY(x, z); if (Math.abs(g0 - P.terrainY(x, z)) > 0.6 && cy == null) continue;                         // not on roofs, stalls or awnings
      const y = g0 + 0.011 + h(6) * 0.01, s = 0.055 + h(7) * 0.055, th = h(8) * 6.283, c = Math.cos(th) * s, d = Math.sin(th) * s, w = 0.45, up = 0.012 * h(9), A = [x - d, y + up, z + c], B = [x + c * w, y, z + d * w], C = [x + d, y + up * 0.5, z - c], D = [x - c * w, y + 0.006, z - d * w];
      [A, B, C, A, C, D].forEach((p, k) => P3.array.set(p, (M.made * 6 + k) * 3)); const T0 = TONE2[Math.floor(h(10) * 5)], k0 = 0.7 + h(11) * 0.45; for (let k = 0; k < 6; k++) { const f = k0 * (k < 3 ? 1 : 0.86); C3.array[(M.made * 6 + k) * 3] = T0[0] * f; C3.array[(M.made * 6 + k) * 3 + 1] = T0[1] * f; C3.array[(M.made * 6 + k) * 3 + 2] = T0[2] * f; } M.made++; }
    if (M.made > n0) { for (const at of [P3, C3]) { at.clearUpdateRanges(); at.addUpdateRange(n0 * 18, (M.made - n0) * 18); at.needsUpdate = true; } showMore(); } else if (M.tries >= MORE * 2) M.done = true; if (M.made >= MORE) M.done = true;
  }
  let seed2 = 11; const rn = () => (seed2 = (seed2 * 16807) % 2147483647) / 2147483647;
  {
    const org = [], ph = [];
    T.chimneys.forEach((c, i) => { if (i % 3) return; for (let k = 0; k < 14; k++) { org.push(...c); ph.push(k / 14 + rn() * 0.04, rn(), 0); } });
    T.chimneys.forEach((c, i) => { if (!(i % 3)) return; for (let k = 0; k < 14; k++) { org.push(...c); ph.push(k / 14 + fract(i * 0.37 + k * 0.71) * 0.04, fract(i * 1.31 + k * 0.53), 1); } });   // the other hearths: lit as the winter comes (uSmoke over 1)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(org, 3)); g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 3));
    const m = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aPh; uniform float uTime, uHalfH, uSmoke; uniform vec3 uWind; varying float vA; varying float vS;
        void main() { if (fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453) + aPh.z >= uSmoke) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vA = 0.0; vS = 0.0; return; }
          float P = 11.0, a = fract(uTime / P + aPh.x), t = a * P;
          vec3 p = position + vec3(0.0, t * 0.42 + 0.1, 0.0) + uWind * t * (0.3 + 0.7 * a) + vec3(sin(t * 0.6 + aPh.y * 6.0), 0.0, cos(t * 0.45 + aPh.y * 4.0)) * 0.35 * a;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = mix(0.5, 3.4, a) * projectionMatrix[1][1] * uHalfH / -mv.z;
          vA = smoothstep(0.0, 0.1, a) * (1.0 - a) * 0.55 * (1.0 - smoothstep(220.0, 520.0, length(mv.xyz))); vS = aPh.y; }`,
      fragmentShader: `varying float vA; varying float vS; uniform float uLight;
        void main() { vec2 c = gl_PointCoord - 0.5; float r = length(c) * 2.0; if (r > 1.0) discard;
          float n = 0.75 + 0.25 * sin(c.x * 9.0 + vS * 20.0) * sin(c.y * 7.0 - vS * 13.0);
          gl_FragColor = vec4(vec3(0.6, 0.62, 0.66) * uLight, vA * (1.0 - r * r) * n); }` });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; group.add(pts);
  }
  {
    const trees = P.TREES.filter(t => t.kind !== 'pine'), org = [], ph = [], col = [], tone = [[0.62, 0.36, 0.1], [0.55, 0.42, 0.13], [0.45, 0.3, 0.12], [0.5, 0.5, 0.18], [0.66, 0.46, 0.15]];
    const lit = [], lcol = [], sp = [];                       // sp: species, rank (under 1: as drawn on 2 October; 1 to 4: the big fall in November)
    // a lying leaf: a pointed oval (tip, two shoulders, base) with a darker midrib side, curled a little at the edges
    const LEAF = [[0, 1], [0.42, 0.35], [0.36, -0.35], [0, -0.8], [-0.36, -0.35], [-0.42, 0.35]];
    // no leaf lies inside a house (their see-through ground floors would show it): the footprints on a 4 m grid
    const HG = new Map(), hk = (x, z) => Math.floor(x / 4) * 4096 + Math.floor(z / 4);
    for (const o of P.plots()) { if (o.under) continue; const R = Math.hypot(o.hw, o.hd) + 4; for (let i = Math.floor((o.cx - R) / 4); i <= (o.cx + R) / 4; i++) for (let j = Math.floor((o.cz - R) / 4); j <= (o.cz + R) / 4; j++) { const k = i * 4096 + j; if (!HG.has(k)) HG.set(k, []); HG.get(k).push(o); } }
    const housed = (x, z) => (HG.get(hk(x, z)) ?? []).some(o => { const dx = x - o.cx, dz = z - o.cz; return Math.abs(dx * o.ux + dz * o.uz) < o.hw - 0.02 && Math.abs(-dx * o.uz + dz * o.ux) < o.hd - 0.02; });
    const leafAt = (x, y, z, s, q, c, k2) => {
      if (housed(x, z)) return;
      const cq = Math.cos(q) * s, sq = Math.sin(q) * s, P2 = LEAF.map(([a, b], i) => [x + a * cq - b * sq, y + (i === 0 || i === 3 ? 0 : 0.006 * s * 10), z + a * sq + b * cq]), C0 = [x, y + 0.002, z];
      for (let i = 0; i < 6; i++) { const A = P2[i], B = P2[(i + 1) % 6], d = i < 3 ? 1 : 0.82;
        for (const p of [C0, A, B]) { lit.push(...p); lcol.push(c[0] * k2 * d, c[1] * k2 * d, c[2] * k2 * d); } }
    };
    for (const t of trees) {
      const gy = groundY(t.p[0], t.p[1]);
      for (let k = 0; k < 7; k++) { const a = rn() * 6.283, r = Math.sqrt(rn()) * 2.4; org.push(t.p[0] + Math.cos(a) * r, gy, t.p[1] + Math.sin(a) * r); ph.push(rn(), 5.2 + rn() * 3.2); col.push(...tone[k % 5]); sp.push(SPECIES.indexOf(t.kind), (k + 0.5) / 7); }
      for (let k = 0; k < 46; k++) {                                              // the drift: more near the trunk and downwind
        const a = rn() * 6.283, r = 0.3 + Math.pow(rn(), 0.7) * 3.4, x = t.p[0] + Math.cos(a) * r + WIND.x * rn() * 1.5, z = t.p[1] + Math.sin(a) * r + WIND.z * rn() * 1.5;
        const cy = canalY(x, z); if (cy === null) continue;
        const y = (cy ?? groundY(x, z)) + 0.012, s = 0.06 + rn() * 0.05, q = rn() * 3.14, cs = Math.cos(q) * s, sn = Math.sin(q) * s, c = tone[Math.floor(rn() * 5)], k2 = 0.7 + rn() * 0.4;
        leafAt(x, y, z, s, q, c, k2);
      }
    }
    // leaves blown against the walls: along every building's foot within 16 m of a leafy tree, banked in the corner
    // the wind drives them into (the downwind side of the tree, against walls facing it), thinning away from the tree
    {
      const leafy = trees, wl = (x, z) => { let b = 0; for (const t of leafy) { const dx = x - t.p[0], dz = z - t.p[1], d = Math.hypot(dx, dz); if (d < 16) b = Math.max(b, (1 - d / 16) * (0.55 + 0.45 * Math.max(0, (dx * WIND.x + dz * WIND.z) / (d + 0.01)))); } return b; };
      const doors = (T.doors ?? P.DOORS).filter(d => d.p);
      for (const o of P.plots()) {
        if (o.church) continue;
        const ux = o.ux, uz = o.uz, vx = -uz, vz = ux;
        for (const [ax, az, nx0, nz0, len, off] of [[ux, uz, vx, vz, o.hw, o.hd], [vx, vz, ux, uz, o.hd, o.hw]]) for (const sd of [-1, 1]) {
          const nx = nx0 * sd, nz = nz0 * sd;
          for (let t = -len + 0.25; t <= len - 0.25; t += 0.5) {
            const x = o.cx + ax * t + nx * (off + 0.04), z = o.cz + az * t + nz * (off + 0.04), b = wl(x, z);
            if (b < 0.08 || rn() > b * 2.4 || !P.insideWalls(x, z) || Math.abs(z) < P.CANAL.wharf + 0.3) continue;
            if (doors.some(d => Math.hypot(d.p[0] - x, d.p[1] - z) < 1.0)) continue;
            const n = 4 + Math.floor(b * 18 * rn());
            for (let k = 0; k < n; k++) {
              const dd = Math.pow(rn(), 1.6) * 0.55, tt = t + (rn() - 0.5) * 0.5, lx = o.cx + ax * tt + nx * (off + 0.05 + dd), lz = o.cz + az * tt + nz * (off + 0.05 + dd);
              const cy = canalY(lx, lz); if (cy === null) continue;
              const y = (cy ?? groundY(lx, lz)) + 0.012 + (0.55 - dd) * 0.03 * rn(), sz = 0.07 + rn() * 0.05, q = rn() * 3.14, cs = Math.cos(q) * sz, sn = Math.sin(q) * sz, c = tone[Math.floor(rn() * 5)], k2 = 0.62 + rn() * 0.4;
              leafAt(lx, y, lz, sz, q, c, k2);
            }
          }
        }
      }
    }
    for (const [i, t] of trees.entries()) { const gy = groundY(t.p[0], t.p[1]); for (let k = 0; k < 21; k++) { const h = n => fract(Math.sin(i * 12.99 + k * 78.23 + n * 37.7) * 43758.5453), a = h(1) * 6.283, r = Math.sqrt(h(2)) * 2.8; org.push(t.p[0] + Math.cos(a) * r, gy, t.p[1] + Math.sin(a) * r); ph.push(h(3), 5.2 + h(4) * 3.6); col.push(...tone[k % 5]); sp.push(SPECIES.indexOf(t.kind), 1 + (k + 0.5) / 7); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(org, 3)); g.setAttribute('aPh', new THREE.Float32BufferAttribute(ph, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSp', new THREE.Float32BufferAttribute(sp, 2));
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...FU, uOcc: occ?.uOcc ?? { value: null }, uTerB: occ?.uTerB ?? { value: new THREE.Vector4() }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, vertexColors: true, fog: true,   // lit by the day, lost in the fog
      vertexShader: `#include <fog_pars_vertex>
        attribute vec2 aPh, aSp; uniform float uFall[5]; uniform vec4 uFallC[5]; uniform float uTime, uHalfH; uniform vec3 uWind; varying vec3 vC; varying float vK; varying float vR;
        uniform vec4 uCan, uTerB; uniform vec3 uBrX, uBrW; uniform sampler2D uOcc;
        float landY(vec2 q, float y0) {                // where a leaf that drifted out over the canal comes down: the water or a wharf
          if (q.x < uCan.z || q.x > uCan.w || abs(q.y) > uCan.y) return y0;
          for (int i = 0; i < 3; i++) if (abs(q.x - uBrX[i]) < uBrW[i]) return y0;   // a bridge deck
          return abs(q.y) < uCan.x ? ${(P.CANAL.yWater + 0.02).toFixed(2)} : ${(P.CANAL.yWharf + 0.01).toFixed(2)}; }
        void main() { float P = aPh.y / 0.8, a = fract(uTime / P + aPh.x), t = a * P, h = aPh.y * (1.0 - a);
          vec2 fin = position.xz + vec2(sin(P * 1.3 + aPh.x * 30.0) * 0.5, cos(P * 0.9 + aPh.x * 17.0) * 0.4) + uWind.xz * P * 0.5;
          float drop = landY(fin, position.y) - position.y;
          vec3 p = position + vec3(sin(t * 1.3 + aPh.x * 30.0) * 0.5, h + drop * a, cos(t * 0.9 + aPh.x * 17.0) * 0.4) + uWind * t * 0.5;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = 0.13 * projectionMatrix[1][1] * uHalfH / -mv.z; vR = t * (2.0 + aPh.x * 3.0) * (1.0 - a * a) + aPh.x * 40.0; vC = color; vK = 0.55 + 0.45 * abs(sin(t * 5.0 + aPh.x * 40.0));
          int sk = int(aSp.x + 0.5); vC = mix(vC, uFallC[sk].rgb * (0.75 + 0.5 * aPh.x), uFallC[sk].a); if (uFallC[sk].a > 1.5) gl_PointSize *= 0.32;   // (petals: small)
          if (length(mv.xyz) > 90.0) gl_PointSize = 0.0; vec4 mvPosition = mv;
          if (aSp.y > uFall[sk]) { gl_PointSize = 0.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
          if (texture2D(uOcc, (p.xz - uTerB.xy) * uTerB.zw).r > 0.6) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);        // none blow through a house (its rooms are real)
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <fog_pars_fragment>
        uniform float uLight; varying vec3 vC; varying float vK; varying float vR; void main() {
          vec2 c = gl_PointCoord - 0.5; c = mat2(cos(vR), -sin(vR), sin(vR), cos(vR)) * c;          // a leaf, turning as it falls
          float w = 0.27 * sin(clamp(c.y + 0.5, 0.0, 1.0) * 3.1416) * (1.0 - 0.25 * (c.y + 0.5));
          if (abs(c.x) > w || abs(c.y) > 0.47) discard; float vein = 1.0 - 0.35 * step(abs(c.x), 0.035);
          gl_FragColor = vec4(vC * vK * vein * (0.08 + 0.92 * uLight), 1.0);
        #include <fog_fragment>
      }` });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; group.add(pts);
    // (the leaves shuffled, 18 corners each: any share of them can be drawn)
    { const n = lit.length / 54, ord = Array.from({ length: n }, (_, i) => i); let s3 = 5; for (let i = n - 1; i > 0; i--) { s3 = (s3 * 16807) % 2147483647; const j = s3 % (i + 1); [ord[i], ord[j]] = [ord[j], ord[i]]; }
      const P3 = new Float32Array(lit.length), C3 = new Float32Array(lit.length); ord.forEach((o, i) => { for (let k = 0; k < 54; k++) { P3[i * 54 + k] = lit[o * 54 + k]; C3[i * 54 + k] = lcol[o * 54 + k]; } });
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(P3, 3)); lg.setAttribute('color', new THREE.BufferAttribute(C3, 3)); lg.computeVertexNormals();
      DRIFT.mesh = new THREE.Mesh(lg, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); DRIFT.n = n; DRIFT.trees = trees; DRIFT.canalY = canalY; group.add(DRIFT.mesh); }
  }
  const mist = (() => {                                                           // a soft noise sheet, scrolled two ways
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 32; const cx = cv.getContext('2d'), im = cx.createImageData(256, 32);
    const blobs = Array.from({ length: 40 }, () => [rn() * 256, rn() * 32, 10 + rn() * 26, 0.3 + rn() * 0.7]);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 256; x++) {
      let v = 0; for (const [bx, by, br, bk] of blobs) for (const ox of [-256, 0, 256]) { const d = Math.hypot(x - bx - ox, (y - by) * 2.2) / br; if (d < 1) v += bk * (1 - d * d); }
      const edge = Math.sin(Math.PI * (y + 0.5) / 32), i = (y * 256 + x) * 4; im.data.set([230, 234, 238, Math.min(255, v * 120 * edge)], i);
    }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const mists = [[-3.55, 0.32, 1], [-3.2, 0.2, -0.6]].map(([y, op, sp]) => {
    const t = mist.clone(); t.repeat.set(4, 1); t.needsUpdate = true;
    const w = P.TOWN.x1 - P.TOWN.x0, m = new THREE.Mesh(new THREE.PlaneGeometry(w, 2 * P.CANAL.water - 0.6).rotateX(-Math.PI / 2).translate((P.TOWN.x0 + P.TOWN.x1) / 2, y, 0),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
    m.material.onBeforeCompile = s => {                                         // thins out close to you (it is only a haze), lit by the day
      s.uniforms.uLight = U.uLight; s.uniforms.uMist = U.uMist;
      s.vertexShader = 'varying float vMD; varying vec3 vMW;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vMD = -mvPosition.z; vMW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      // only when the air is cool and still (weather.mjs: mist level, dusk to morning); a sheet seen edge-on would pile up into a bright band, so it thins at grazing angles
      s.fragmentShader = 'uniform float uLight, uMist; varying float vMD; varying vec3 vMW;\n' + s.fragmentShader.replace('#include <opaque_fragment>',
        '#include <opaque_fragment>\n vec3 vd = cameraPosition - vMW; gl_FragColor.a *= smoothstep(3.0, 16.0, vMD) * uMist * smoothstep(0.05, 0.35, abs(vd.y) / length(vd)); gl_FragColor.rgb *= 0.25 + 0.75 * uLight;');
    };
    m.renderOrder = 4; group.add(m); return { t, sp };
  });

  // ------------------------------------------------ sound
  const floorKind = new Map(P.INTERIORS.map(I => [I.id, I.type === 'cellar' ? 'stone' : I.floor === 'i_boards' ? 'wood' : I.floor === 'i_flags' ? 'stone' : 'tile']));
  if (church) floorKind.set(church.id, 'stone');
  const S = { ctx: null };
  function noiseBuf(ctx, sec, brown = false) {
    const b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } }
    return b;
  }
  function impulse(ctx, sec, decay) {
    const b = ctx.createBuffer(2, Math.floor(ctx.sampleRate * sec), ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { const t = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 40 ? i / 40 : 1); } }
    return b;
  }
  function audio(ctx) {
    if (S.ctx || !ctx) return; S.ctx = ctx;
    try {
      const out = ctx.createGain(); out.gain.value = 0.9; out.connect(ctx.master || ctx.destination); S.out = out;
      // three rooms' reverbs; their sends follow where you are
      S.rev = {};
      for (const [k, sec, dec] of [['church', 3.6, 2.2], ['room', 0.5, 3.2], ['street', 1.0, 5.0]]) {
        const cv = ctx.createConvolver(); cv.buffer = impulse(ctx, sec, dec); const g = ctx.createGain(); g.gain.value = 0; cv.connect(g).connect(out); S.rev[k] = { in: cv, g };
      }
      S.fx = ctx.createGain(); S.fx.connect(out);                                                     // dry effects (footsteps, birds, bells)
      for (const r of Object.values(S.rev)) S.fx.connect(r.in);
      S.white = noiseBuf(ctx, 2); S.brown = noiseBuf(ctx, 6, true);
      // wind: brown noise through a low-pass that drifts, its level gusting
      const w = ctx.createBufferSource(); w.buffer = S.brown; w.loop = true;
      S.windF = ctx.createBiquadFilter(); S.windF.type = 'lowpass'; S.windF.frequency.value = 420;
      S.windG = ctx.createGain(); S.windG.gain.value = 0; w.connect(S.windF).connect(S.windG).connect(out); w.start();
      // the canal: white noise band-passed, its level lapping on a slow wave
      const wa = ctx.createBufferSource(); wa.buffer = S.white; wa.loop = true;
      const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 650; wf.Q.value = 0.8;
      const wf2 = ctx.createBiquadFilter(); wf2.type = 'lowpass'; wf2.frequency.value = 1400;
      S.waterG = ctx.createGain(); S.waterG.gain.value = 0; S.lapG = ctx.createGain(); S.lapG.gain.value = 0.6;
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain(); lfo.frequency.value = 0.32; lfoG.gain.value = 0.4; lfo.connect(lfoG).connect(S.lapG.gain); lfo.start();
      wa.connect(wf).connect(wf2).connect(S.lapG).connect(S.waterG).connect(out); wa.start();
      // room tone indoors: a faint low hum of the building
      const rt = ctx.createBufferSource(); rt.buffer = S.brown; rt.loop = true; rt.playbackRate.value = 0.5;
      const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 160; S.toneG = ctx.createGain(); S.toneG.gain.value = 0;
      rt.connect(rf).connect(S.toneG).connect(out); rt.start();
      S.nextBird = ctx.currentTime + 2; S.step = 0; S.last = null; S.gust = 0;
    } catch { S.ctx = null; }
  }
  const tgt = (p, v, tc = 0.4) => p.setTargetAtTime(v, S.ctx.currentTime, tc);
  // one footstep: a filtered noise tick and a low knock, shaped by the floor
  function footstep(kind, strong) {
    const ctx = S.ctx, t = ctx.currentTime, k = { stone: [1500, 1.3, 0.22, 0.07, 150], wood: [520, 1.6, 0.3, 0.1, 110], tile: [2600, 2.2, 0.16, 0.05, 200], gravel: [3200, 0.6, 0.2, 0.17, 0] }[kind] ?? [1500, 1.3, 0.2, 0.07, 150];
    const [f, q, gain, dur, thump] = k, a = gain * (strong ? 1.25 : 1) * (0.8 + Math.random() * 0.4);
    const src = ctx.createBufferSource(); src.buffer = S.white; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.85 + Math.random() * 0.3); bp.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.005);
    if (kind === 'gravel') for (let i = 1; i < 6; i++) g.gain.linearRampToValueAtTime(a * (i % 2 ? 0.35 : 0.8), t + dur * i / 6);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(S.fx); src.start(t, Math.random() * 1.5, dur + 0.05);
    if (thump) {
      const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(thump, t); o.frequency.exponentialRampToValueAtTime(thump * 0.5, t + 0.06);
      og.gain.setValueAtTime(a * 0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.08); o.connect(og).connect(S.fx); o.start(t); o.stop(t + 0.1);
    }
  }
  // a bird outside: a sparrow's chirps or a blackbird's phrase, somewhere left or right
  function bird() {
    const ctx = S.ctx, t0 = ctx.currentTime + 0.05, pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.6 - 0.8;
    const g0 = ctx.createGain(); g0.gain.value = 0.018 + Math.random() * 0.03; pan.connect(g0).connect(S.fx);
    const black = Math.random() < 0.3, n = black ? 5 + Math.floor(Math.random() * 4) : 2 + Math.floor(Math.random() * 4);
    let t = t0;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), f = black ? 1500 + Math.random() * 1300 : 3800 + Math.random() * 1400, d = black ? 0.1 + Math.random() * 0.15 : 0.05 + Math.random() * 0.03;
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * (black ? 0.75 + Math.random() * 0.6 : 1.25), t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g).connect(pan); o.start(t); o.stop(t + d + 0.02); t += d + (black ? 0.05 + Math.random() * 0.1 : 0.06 + Math.random() * 0.05);
    }
  }
  // a bell stroke: the partials of a cast bell (hum, prime, minor third, fifth, nominal and up), the high ones dying first
  function bellStroke(at, level, muffle) {
    const ctx = S.ctx, g0 = ctx.createGain(); g0.gain.value = level;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = muffle ? 900 : 6000; g0.connect(lp).connect(S.fx);
    const F = 196;
    for (const [r, a, dec] of [[0.5, 0.5, 7], [1, 0.8, 5], [1.2, 0.55, 4], [1.5, 0.35, 3], [2, 0.6, 3], [2.5, 0.25, 2], [2.67, 0.2, 1.6], [3, 0.15, 1.2], [4.2, 0.1, 0.8]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = F * r * (1 + (Math.random() - 0.5) * 0.003);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, at + dec);
      o.connect(g).connect(g0); o.start(at); o.stop(at + dec + 0.1);
    }
  }
  const tower = [P.CHURCH.x0 + P.CHURCH.tower.w / 2, P.CHURCH.tower.stages[1] + 6, P.CHURCH.zc];
  // the church clock and the Angelus (step 10e): the hours struck on the big bell, one stroke at the half hour; at 7, 12
  // and 19 h the Angelus: three strokes, a pause, three, a pause, three, then the bells swung in a peal
  function ring(kind, n = 1) {
    if (!S.ctx || S.ctx.state !== 'running' || !S.where) return;
    const { pos, inside, inChurch } = S.where, now = S.ctx.currentTime, d = Math.hypot(pos.x - tower[0], pos.z - tower[2]);
    const lvl = inChurch ? 0.16 : 0.24 / (1 + d / 70) * (inside ? 0.3 : 1), muf = inside && !inChurch;
    if (kind === 'hour') for (let k = 0; k < n; k++) bellStroke(now + 0.1 + k * 2.1, lvl, muf);
    else if (kind === 'half') bellStroke(now + 0.1, lvl * 0.8, muf);
    else if (kind === 'angelus') {
      let t = now + 0.1; for (let g = 0; g < 3; g++) { for (let k = 0; k < 3; k++) { bellStroke(t, lvl, muf); t += 2.2; } t += 4.5; }
      for (let k = 0; k < 36; k++) { const at = t + k * 0.55 + Math.random() * 0.05, b = k % 3; bellStrokeF(at, lvl * (0.55 + 0.15 * b), muf, [196, 247, 294][b]); }
    }
  }
  function bellStrokeF(at, level, muffle, F) {           // a smaller bell of the peal
    const ctx = S.ctx, g0 = ctx.createGain(); g0.gain.value = level; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = muffle ? 900 : 6000; g0.connect(lp).connect(S.fx);
    for (const [r, a, dec] of [[0.5, 0.4, 4], [1, 0.8, 3], [1.2, 0.5, 2.5], [2, 0.5, 2], [3, 0.15, 1]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = F * r; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, at + dec); o.connect(g).connect(g0); o.start(at); o.stop(at + dec + 0.1); }
  }
  // a tawny owl at night: the hen's ke-wick, or the male's long quavering hoot
  function owl() {
    const ctx = S.ctx, t = ctx.currentTime + 0.05, g = ctx.createGain(); g.gain.value = 0.03; const pan = ctx.createStereoPanner(); pan.pan.value = Math.random() * 1.4 - 0.7; g.connect(pan).connect(S.fx);
    const note = (at, f0, f1, dur, a) => { const o = ctx.createOscillator(), e = ctx.createGain(); o.frequency.setValueAtTime(f0, at); o.frequency.linearRampToValueAtTime(f1, at + dur); e.gain.setValueAtTime(0, at); e.gain.linearRampToValueAtTime(a, at + 0.05); e.gain.linearRampToValueAtTime(0, at + dur); o.connect(e).connect(g); o.start(at); o.stop(at + dur + 0.02); };
    if (Math.random() < 0.5) { note(t, 1400, 1000, 0.25, 0.6); note(t + 0.35, 900, 1300, 0.3, 0.7); }
    else { note(t, 640, 680, 0.8, 0.8); note(t + 1.6, 600, 640, 0.25, 0.4); for (let k = 0; k < 5; k++) note(t + 2.0 + k * 0.16, 640, 620, 0.13, 0.6); note(t + 2.9, 650, 600, 0.6, 0.7); }
  }

  // ------------------------------------------------ every frame: where am I, the beds' levels, steps, birds, bells
  function update(dt, pos, I, grounded, halfH = 300) {
    if (DRIFT.more && !DRIFT.more.done && DRIFT.want > 0) layMore();
    U.uTime.value += dt; U.uHalfH.value = halfH; UF.uTime.value = U.uTime.value; UF.uHalfH.value = halfH;
    for (const m of mists) m.t.offset.x = (m.t.offset.x + dt * 0.004 * m.sp + 1) % 1;
    if (motes && (!I || I.church)) {                          // the motes drift only while you can see them
      motes.t += dt; const { base, mp, ph, t } = motes;
      for (let i = 0; i < ph.length; i++) { const p = ph[i]; mp[i * 3] = base[i * 3] + Math.sin(t * 0.21 + p) * 0.18; mp[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.13 + p * 1.7) * 0.25 - ((t * 0.02 + p) % 1) * 0.15; mp[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.17 + p * 0.6) * 0.18; }
      motes.pts.geometry.attributes.position.needsUpdate = true;
    }
    if (!S.ctx || S.ctx.state !== 'running') return;
    const inside = !!I, inChurch = !!I?.church, wharf = pos.y < -2, cellar = I && P.INTERIORS.find(x => x.id === I.id)?.type === 'cellar';
    const az = Math.abs(pos.z), nearWater = Math.max(0, Math.min(1, 1 - (az - P.CANAL.water) / 26));
    S.gust += dt * 0.3; const gust = 0.6 + 0.4 * Math.sin(S.gust) * Math.sin(S.gust * 0.37 + 1);
    tgt(S.windG.gain, inside ? 0.004 : (wharf ? 0.03 : 0.055) * gust, 0.6); tgt(S.windF.frequency, 300 + 300 * gust, 0.8);
    tgt(S.waterG.gain, (inside ? (cellar ? 0.05 : 0.008) : wharf ? 0.14 : 0.08) * nearWater, 0.5);
    tgt(S.toneG.gain, inside ? (inChurch ? 0.05 : 0.02) : 0, 0.5);
    tgt(S.rev.church.g.gain, inChurch ? 0.85 : 0, 0.3); tgt(S.rev.room.g.gain, inside && !inChurch ? 0.35 : 0, 0.3); tgt(S.rev.street.g.gain, inside ? 0 : wharf ? 0.25 : 0.12, 0.3);
    // footsteps: one every stride along the ground actually covered
    if (S.last && grounded) {
      const d = Math.hypot(pos.x - S.last.x, pos.z - S.last.z), sp = d / Math.max(dt, 1e-3);
      if (d < 1.5) S.step += d;
      if (sp < 0.2) S.step = Math.min(S.step, 0.35);
      const stride = sp > 2 ? 0.95 : 0.72;
      if (S.step > stride) {
        S.step = 0;
        const kind = I ? I.step ?? floorKind.get(I.id) ?? 'stone' : Math.abs(pos.x) > 119.4 || pos.z > 99.6 || pos.z < -123.4 ? 'gravel' : wharf ? 'stone' : P.terrainY(pos.x, pos.z) > 0.3 ? 'gravel' : 'stone';
        footstep(kind, sp > 2);
      }
    }
    S.last = { x: pos.x, z: pos.z };
    const now = S.ctx.currentTime;
    if (now > S.nextBird) { if (!inside) { if (Math.random() < DAY.birdK) bird(); else if (DAY.birdK < 0.05 && Math.random() < 0.08) owl(); } S.nextBird = now + (1.5 + Math.random() * 5) / Math.max(0.25, DAY.birdK); }
    S.where = { pos, inside, inChurch };
  }
  // the flock taking off: a clatter of wing claps fading as they climb; a pigeon cooing on the ground
  let ear = { x: 0, z: 0 };
  function flutter(x, z) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime, lvl = 0.35 / (1 + Math.hypot(x - ear.x, z - ear.z) / 8);
    for (let k = 0; k < 26; k++) {
      const at = t + k * 0.045 + Math.random() * 0.03, src = ctx.createBufferSource(); src.buffer = S.white;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 900; bp.Q.value = 0.9;
      const g = ctx.createGain(), a = lvl * (1 - k / 30) * (0.6 + Math.random() * 0.4); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.004); g.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
      src.connect(bp).connect(g).connect(S.fx); src.start(at, Math.random(), 0.07);
    }
  }
  function coo(x, z) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime, lvl = 0.05 / (1 + Math.hypot(x - ear.x, z - ear.z) / 5);
    for (const [d, dur, f] of [[0, 0.35, 380], [0.45, 0.25, 420], [0.75, 0.45, 360]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), v = ctx.createOscillator(), vg = ctx.createGain(); o.frequency.value = f; v.frequency.value = 22; vg.gain.value = 14; v.connect(vg).connect(o.frequency);
      g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(lvl, t + d + 0.06); g.gain.linearRampToValueAtTime(0, t + d + dur);
      o.connect(g).connect(S.fx); o.start(t + d); v.start(t + d); o.stop(t + d + dur + 0.05); v.stop(t + d + dur + 0.05);
    }
  }
  // ducks: the hen's run of loud quacks falling in pitch, the drake's soft rasp; a splash on taking off or landing
  function quack(x, z, kind) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime, lvl = 0.12 / (1 + Math.hypot(x - ear.x, z - ear.z) / 6), hen = kind === 'hen', n = hen ? 2 + Math.floor(Math.random() * 4) : 1 + Math.floor(Math.random() * 2);
    for (let k = 0; k < n; k++) {
      const at = t + k * (hen ? 0.22 : 0.3), dur = hen ? 0.13 : 0.18, o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime((hen ? 300 : 210) * (1 - k * 0.04), at); o.frequency.linearRampToValueAtTime((hen ? 250 : 180) * (1 - k * 0.04), at + dur);
      bp.type = 'bandpass'; bp.frequency.value = hen ? 1100 : 850; bp.Q.value = hen ? 3.5 : 2;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(lvl * (hen ? 1 - k * 0.12 : 0.45), at + 0.015); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
      o.connect(bp).connect(g).connect(S.fx); o.start(at); o.stop(at + dur + 0.02);
    }
  }
  function splash(x, z, k = 1) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime, lvl = 0.3 * k / (1 + Math.hypot(x - ear.x, z - ear.z) / 6);
    for (let j = 0; j < 3; j++) {
      const at = t + j * 0.07 + Math.random() * 0.03, src = ctx.createBufferSource(); src.buffer = S.white;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(2600, at); lp.frequency.exponentialRampToValueAtTime(500, at + 0.4);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(lvl * (1 - j * 0.25), at + 0.01); g.gain.exponentialRampToValueAtTime(0.001, at + 0.45);
      src.connect(lp).connect(g).connect(S.fx); src.start(at, Math.random(), 0.5);
    }
    if (k > 0.8) flutter(x, z);
  }
  // the rowboat: a hollow wooden knock when it bumps a wall or a hull; the creak of boards and a rope as you step in
  function bump(x, z) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime;
    for (const [f, a] of [[110, 0.35], [190, 0.2], [340, 0.08]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.25);
      g.gain.setValueAtTime(a * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3); o.connect(g).connect(S.fx); o.start(t); o.stop(t + 0.32); }
    splash(x, z, 0.25);
  }
  function creak(x, z) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime;
    for (let k = 0; k < 2; k++) { const at = t + k * 0.35, o = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createOscillator(), ag = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(95 + k * 30, at); o.frequency.linearRampToValueAtTime(140 + k * 20, at + 0.3); am.frequency.value = 38; ag.gain.value = 0.5; am.connect(ag).connect(g.gain);
      bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 5; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.05); g.gain.linearRampToValueAtTime(0, at + 0.32);
      o.connect(bp).connect(g).connect(S.fx); o.start(at); am.start(at); o.stop(at + 0.34); am.stop(at + 0.34); }
    splash(x, z, 0.3);
  }
  // the lock: water roaring through the paddles (a loop, its level set every frame); the paddle gear's ratchet
  function roar(f, x, z) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    if (!S.roar) { const ctx = S.ctx, src = ctx.createBufferSource(); src.buffer = S.white; src.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 900; const b2 = ctx.createBiquadFilter(); b2.type = 'peaking'; b2.frequency.value = 220; b2.gain.value = 9;
      S.roar = ctx.createGain(); S.roar.gain.value = 0; src.connect(bp).connect(b2).connect(S.roar).connect(S.fx); src.start(); }
    tgt(S.roar.gain, f * 0.32 / (1 + Math.hypot(x - ear.x, z - ear.z) / 9), 0.4);
  }
  function clank(x, z) {
    if (!S.ctx || S.ctx.state !== 'running') return;
    const ctx = S.ctx, t = ctx.currentTime, lvl = 0.25 / (1 + Math.hypot(x - ear.x, z - ear.z) / 8);
    for (let k = 0; k < 9; k++) { const at = t + k * 0.11, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 1400 + (k % 2) * 300;
      g.gain.setValueAtTime(lvl * 0.25, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.04); o.connect(g).connect(S.fx); o.start(at); o.stop(at + 0.05); }
  }
  return { season, drift: DRIFT, audio, update: (dt, pos, ...a) => { ear = pos; update(dt, pos, ...a); }, group, flutter, coo, quack, splash, bump, creak, roar, clank, setDay, setFogSun, setCanalMist, setRain, ring };
}
