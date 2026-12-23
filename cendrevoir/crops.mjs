// Cendrevoir: crops in the kitchen gardens that grow a little every day (build.mjs T.kgardens, T.surf). Each garden is laid out
// in beds across its depth (1.2 m beds, 0.4 m paths), each bed one crop in rows along the house: leeks, Savoy-type cabbages,
// Swiss chard on white / red / yellow stalks, lettuce sown a row a week (rows at every stage), carrots in feathery rows.
// Every plant has its sowing day, the days it takes to mature, the day it is picked and a fallow before the bed is sown
// again; on the GPU its size follows the game's day (uDay = days since Friday 2 Oct, from daytime D.day + D.min) along a
// growth curve, young plants paler, picked ones gone. One instanced mesh per crop, flat-shaded vertex colours: five draws.
import { dateOf, dayOf } from './season.mjs';
// Growth through the year: a growing day counts fully from late March to the end of October and hardly at all in the
// winter (the plants stand still in the cold ground), so uDay is the days grown since 2 October, not the calendar's.
const RATE = x => x >= 85 && x <= 305 ? 1 : x > 305 && x < 335 ? 1 - (x - 305) / 31.5 : x > 55 && x < 85 ? 0.05 + 0.95 * (x - 55) / 30 : 0.05, GD = [0];
const grownDays = d => { while (GD.length <= d + 1) GD.push(GD[GD.length - 1] + RATE(dateOf(GD.length - 1).sd)); return GD[d]; };
// when each crop is in the ground (day of the year sown out, day cleared; past the new year for leeks and winter cabbages)
const SEASON = { leek: [140, 455], cabbage: [135, 392], chard: [108, 330], lettuce: [92, 320], carrot: [100, 338] };
export function makeCrops(THREE, scene, P, T, avoid = [], group = 0, FAR = 70) {   // group: that many gardens share their meshes (the allotments)
  const KG = T.kgardens ?? [], S = T.surf; if (!KG.length || !S) return null;
  const R = (a, b) => { const h = Math.sin(a * 91.7 + b * 47.13) * 43758.5453; return h - Math.floor(h); };
  const isGarden = (x, z) => { const i = Math.floor((x - S.x0) / S.C), j = Math.floor((z - S.z0) / S.C); return i >= 0 && j >= 0 && i < S.NX && j < S.NZ && S.g[j * S.NX + i] === 4; };
  // ------------------------------------------------ plant geometry (metres at maturity, origin on the soil)
  const parts = [], col = [];
  const tri = (a, b, c, k) => { parts.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(...k); };
  const leaf = (base, dir, up, L, W, bend, k, k2 = k) => {           // a leaf from base along dir, rising, arched: two segments, a diamond outline
    const side = [dir[2], 0, -dir[0]], P2 = (s, w, droop) => [base[0] + dir[0] * L * s + side[0] * w, base[1] + up * L * s - droop * L * s * s + 0, base[2] + dir[2] * L * s + side[2] * w];
    const a = P2(0, 0, bend), m1 = P2(0.45, -W, bend), m2 = P2(0.45, W, bend), t = P2(1, 0, bend);
    tri(a, m1, m2, k); tri(m1, t, m2, k2); tri(a, m2, m1, k); tri(m1, m2, t, k2);   // both faces
  };
  const build = (fn) => { parts.length = 0; col.length = 0; fn(); const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(parts.slice(), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col.slice(), 3)); g.computeVertexNormals(); return g; };
  const lin = h => { const v = parseInt(h.slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255].map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); };
  const GEO = {
    leek: build(() => {                                   // white shaft, blue-green straps fanning in one plane, the outer ones flopping
      const sh = lin('#d9dcc4'), gB = lin('#4f6e5a'), gL = lin('#6d8a6a');
      for (let i = 0; i < 6; i++) { const a0 = i / 6 * 6.283, a1 = (i + 1) / 6 * 6.283, r = 0.016;   // the shaft: a six-sided column, white at the soil, greening up
        const b0 = [Math.cos(a0) * r, 0, Math.sin(a0) * r], b1 = [Math.cos(a1) * r, 0, Math.sin(a1) * r], t0 = [b0[0] * 0.8, 0.19, b0[2] * 0.8], t1 = [b1[0] * 0.8, 0.19, b1[2] * 0.8];
        tri(b0, t1, b1, sh); tri(b0, t0, t1, gL); }
      for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, tilt = 0.18 + i * 0.07; leaf([0, 0.17 + i * 0.012, 0], [s * Math.sin(tilt), 0, Math.cos(tilt) * 0.12], 1, 0.42 - i * 0.02, 0.025, 0.35 + i * 0.14, gB, gL); }
    }),
    cabbage: build(() => {                               // a pale tight head in a ring of broad dark wrapper leaves cupping up and out
      const hd = lin('#b9cf8a'), hd2 = lin('#9fbc74'), wr = lin('#3f5f45'), wr2 = lin('#5b7d55');
      const ico = new THREE.IcosahedronGeometry(0.1, 1).toNonIndexed(), p = ico.attributes.position;
      for (let i = 0; i < p.count; i += 3) tri([p.getX(i), p.getY(i) * 0.85 + 0.12, p.getZ(i)], [p.getX(i + 1), p.getY(i + 1) * 0.85 + 0.12, p.getZ(i + 1)], [p.getX(i + 2), p.getY(i + 2) * 0.85 + 0.12, p.getZ(i + 2)], i % 2 ? hd : hd2);
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + (i % 2) * 0.2; leaf([Math.cos(a) * 0.05, 0.03, Math.sin(a) * 0.05], [Math.cos(a), 0, Math.sin(a)], 0.55, 0.24, 0.1, 0.55, wr, wr2); }
    }),
    chard: build(() => {                                 // upright crinkled dark leaves on stalks (stalk colour from the instance)
      const st = [1, 1, 1], bl = lin('#2f5a2c'), bl2 = lin('#3f7038');
      for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283, d = [Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35];
        tri([0, 0, 0], [d[0] * 0.18 + 0.01, 0.2, d[2] * 0.18], [d[0] * 0.18 - 0.01, 0.2, d[2] * 0.18 + 0.01], st);
        leaf([d[0] * 0.18, 0.17, d[2] * 0.18], d, 2.2, 0.17, 0.065, 0.25, bl, bl2); }
    }),
    lettuce: build(() => {                               // a loose rosette, pale heart
      const o = lin('#7aa24a'), o2 = lin('#94b85c'), h = lin('#c4d98a');
      for (let i = 0; i < 11; i++) { const a = i * 2.4, r = i < 7 ? 1 : 0.4; leaf([0, 0.01 + (1 - r) * 0.05, 0], [Math.cos(a), 0, Math.sin(a)], r < 1 ? 1.4 : 0.55, r < 1 ? 0.07 : 0.12, 0.055 * r + 0.02, 0.4, r < 1 ? h : o, r < 1 ? h : o2); }
    }),
    carrot: build(() => {                                // finely cut fronds: a stem arching out with leaflets along it; an orange shoulder at the soil
      const f = lin('#4f8a36'), f2 = lin('#6aa244'), or = lin('#c8611c');
      for (let s = 0; s < 4; s++) { const a = s * 1.57 + 0.4; tri([Math.cos(a) * 0.011, 0, Math.sin(a) * 0.011], [Math.cos(a + 1.57) * 0.011, 0, Math.sin(a + 1.57) * 0.011], [0, 0.012, 0], or); }
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.3, ca = Math.cos(a), sa = Math.sin(a), out = 0.06 + (i % 2) * 0.02;
        const at = (u) => [ca * out * u * 1.6, 0.17 * Math.sin(u * 1.35) + 0.005, sa * out * u * 1.6];
        tri(at(0), [at(1)[0] + sa * 0.003, at(1)[1], at(1)[2] - ca * 0.003], at(1), f);                     // the stem
        for (let u = 0.4; u <= 1.0; u += 0.25) { const p0 = at(u); for (const side of [-1, 1]) {       // leaflets, pairs along it
          const tip = [p0[0] + (-sa * side * 0.035) + ca * 0.02, p0[1] + 0.01, p0[2] + (ca * side * 0.035) + sa * 0.02];
          tri(p0, tip, [p0[0] + ca * 0.025, p0[1] + 0.004, p0[2] + sa * 0.025], u > 0.7 ? f2 : f); } } }
    }),
  };
  // ------------------------------------------------ the crops: spacing, growth (days), stalk / leaf colour variety
  //   mat: days from sowing to full size; pick: days after sowing it is picked (+ random spread); cyc: whole cycle with fallow;
  //   at0: how far along the bed is on Friday 2 October (days since sowing)
  const CROP = {
    leek:    { row: 0.3, gap: 0.15, mat: 70, pick: 75, spread: 50, cyc: 170, at0: [48, 62] },
    cabbage: { row: 0.5, gap: 0.45, mat: 62, pick: 64, spread: 30, cyc: 120, at0: [36, 50] },
    chard:   { row: 0.4, gap: 0.3,  mat: 45, pick: 48, spread: 60, cyc: 130, at0: [22, 40] },
    lettuce: { row: 0.3, gap: 0.27, mat: 38, pick: 40, spread: 9,  cyc: 56,  at0: null },      // a row sown every week: every stage at once
    carrot:  { row: 0.25, gap: 0.1, mat: 78, pick: 80, spread: 25, cyc: 125, at0: [46, 68] },
  };
  const NAMES = Object.keys(CROP), inst = Object.fromEntries(NAMES.map(n => [n, []])), counts = Object.fromEntries(NAMES.map(n => [n, 0]));
  const gardens = [];
  KG.forEach((k, gi) => {
    for (const n of NAMES) inst[n] = [];
    let [ax, az] = k.a; const [nx, nz] = k.n;
    const order = NAMES.slice().sort((a, b) => R(gi, a.length) - R(gi, b.length + 3));       // this garden's crops in its own order
    let bed = 0;
    for (let d0 = 1.25; d0 + 1.0 <= k.depth - 0.8; d0 += 1.6, bed++) {
      const name = order[bed % order.length], C = CROP[name], at0 = C.at0 ? C.at0[0] + R(gi, bed) * (C.at0[1] - C.at0[0]) : 0;
      let row = 0;
      for (let d = d0 + C.row / 2; d < d0 + 1.2; d += C.row, row++) {
        const rowAt = C.at0 ? at0 + (R(gi * 7 + bed, row) - 0.5) * 4 : (row * 7 + R(gi, bed) * 7) % C.cyc;   // lettuce: a week between rows
        for (let t = -k.half + 0.85 + C.gap / 2; t < k.half - 0.85; t += C.gap) {
          const x = k.f[0] + ax * t + nx * d + (R(t, d) - 0.5) * C.gap * 0.25, z = k.f[1] + az * t + nz * d + (R(d, t) - 0.5) * C.gap * 0.25;
          if (!isGarden(x, z) || avoid.some(([ax2, az2, r]) => Math.hypot(x - ax2, z - az2) < r)) continue;
          if (R(x, z) < 0.04) continue;                                                        // a gap where a seed failed
          const sown = -(rowAt + (R(z, x) - 0.5) * 3);                                       // the day it was sown (before day 0)
          inst[name].push({ x, z, y: P.terrainY(x, z), yaw: R(x * 3, z) * 6.28, sown, mat: C.mat * (0.9 + R(x, 2) * 0.2), pick: C.pick + R(z, 3) * C.spread, cyc: C.cyc,
            sz: 0.85 + R(x + 1, z) * 0.3, stalk: name === 'chard' ? [[0.95, 0.93, 0.85], [0.85, 0.18, 0.2], [0.95, 0.75, 0.15]][Math.floor(R(x, z + 4) * 3)] : null });
        }
      }
    }
    gardens.push({ c: [k.f[0] + k.n[0] * k.depth / 2, k.f[1] + k.n[1] * k.depth / 2], inst: Object.fromEntries(NAMES.map(n => [n, inst[n]])) });
  });
  if (group > 1) { const G = gardens.splice(0); for (let i = 0; i < G.length; i += group) { const q = G.slice(i, i + group); gardens.push({ c: [q.reduce((a, g) => a + g.c[0], 0) / q.length, q.reduce((a, g) => a + g.c[1], 0) / q.length], inst: Object.fromEntries(NAMES.map(n => [n, q.flatMap(g => g.inst[n])])) }); } }
  // ------------------------------------------------ growth on the GPU
  const U = { uDay: { value: 0 } };
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uDay = U.uDay;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aG; attribute vec3 aStalk; uniform float uDay;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float age = mod(uDay - aG.x, aG.w);                                 // days since this plant (or its bed's next sowing) went in
        float f = clamp(age / aG.y, 0.0, 1.0), grown = age < aG.z ? 1.0 : 0.0;   // picked: gone until the bed is sown again
        float sg = 0.06 + 0.94 * (1.0 - exp(-2.6 * f)) / (1.0 - exp(-2.6));    // fast when young, slower as it matures
        transformed *= sg * grown;
        #ifdef USE_COLOR
          if (min(min(color.r, color.g), color.b) > 0.97) vColor.rgb = aStalk;   // chard stalks: white, red or yellow per plant
          vColor.rgb *= mix(vec3(1.18, 1.22, 0.95), vec3(1.0), f);           // seedlings paler and yellower
        #endif`);
  };
  mat.customProgramCacheKey = () => 'crops1';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
  // one instanced mesh per crop per garden (the base shapes shared), so out-of-view and far gardens are not drawn
  const meshes = [];
  for (const G of gardens) { G.meshes = [];
    for (const name of NAMES) {
      const L = G.inst[name]; if (!L.length) continue; counts[name] += L.length;
      const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'color']) g.setAttribute(a, GEO[name].attributes[a]);
      const aG = new Float32Array(L.length * 4), aS = new Float32Array(L.length * 3);
      L.forEach((o, i) => { aG.set([o.sown, o.mat, o.pick, o.cyc], i * 4); aS.set(o.stalk ?? [1, 1, 1], i * 3); });
      g.setAttribute('aG', new THREE.InstancedBufferAttribute(aG, 4)); g.setAttribute('aStalk', new THREE.InstancedBufferAttribute(aS, 3));
      const m = new THREE.InstancedMesh(g, mat, L.length);
      L.forEach((o, i) => { q.setFromAxisAngle(Y, o.yaw); m.setMatrixAt(i, m4.compose(p.set(o.x, o.y, o.z), q, s.setScalar(o.sz)));
        c.setRGB(0.9 + R(o.x, 7) * 0.2, 0.9 + R(o.z, 7) * 0.2, 0.9 + R(o.x, o.z) * 0.15); m.setColorAt(i, c); });
      m.computeBoundingSphere(); m.receiveShadow = true; scene.add(m); G.meshes.push(m); meshes.push(m); m.userData.crop = { name, at: g.attributes.aG, first: aG.slice(), sow: null, n: L.length };
    } }
  // which sowing stands in the beds today: October's as drawn until it is cleared, then each spring's own, a row a few days after the other
  function season(S, day) {
    for (const m of meshes) { const C = m.userData.crop, [a, b] = SEASON[C.name], y = S.date.y; let sow = null, k = 0;
      for (const yy of [y, y - 1]) { const d0 = dayOf(yy, 1, 1) + a - 1, d1 = d0 + b - a; if (day >= d0 && day < d1 + 12) { sow = d0; k = day > d1 ? (day - d1) / 12 : 0; break; } }
      if (sow !== null && sow < 0) sow = 'first';
      if (sow !== null && C.sow !== sow) { C.sow = sow; const A = C.at.array; if (sow === 'first') A.set(C.first); else { const g0 = grownDays(sow); for (let i = 0; i < C.n; i++) A[i * 4] = g0 + (C.name === 'lettuce' ? Math.floor(R(i >> 4, 3) * 7) * 7 : R(i >> 4, 5) * 18) + R(i, 6) * 3; } C.at.needsUpdate = true; }
      m.count = sow === null ? 0 : Math.round(C.n * (1 - k)); m.userData.off = m.count === 0; }
  }
  return { U, counts, season, grownDays, gardens: gardens.length, meshes: meshes.length, update: (day, min, eye) => { const g0 = grownDays(day); U.uDay.value = g0 + (grownDays(day + 1) - g0) * min / 1440;
    if (eye) for (const G of gardens) { const v = Math.hypot(eye.x - G.c[0], eye.z - G.c[1]) < FAR; for (const m of G.meshes) m.visible = v && !m.userData.off; } } };
}
