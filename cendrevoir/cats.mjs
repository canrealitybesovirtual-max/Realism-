// Cendrevoir: the town's six cats (step 12, the animals; there are no people). Each has its own coat and a few
// favourite spots near each other (a doorstep, the well kerb, a bench in the sun, the wharf by the boats); it rests
// there sitting, as a loaf or curled up asleep, now and then gets up and walks to another of its spots (a straight
// way checked clear of buildings and steps at load, a jump at the end onto a bench or a kerb). It watches you when
// you are near (the head turns to you), wakes if you come close, and runs off if you rush at it.
// One material; the poses are separate instanced meshes (sit, loaf, curl, two walk frames) plus the head, so all six
// cats are six draw calls. Coat colour, a white bib / socks and tabby stripes are per cat (instance attributes).
export function makeCats(THREE, scene, P, groundY) {
  const merge = gs => { const out = gs.map(g => g.index ? g.toNonIndexed() : g); let n = 0; for (const g of out) n += g.getAttribute('position').count;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), kind = new Float32Array(n), nor = new Float32Array(n * 3); let o = 0;
    for (const g of out) { const c = g.getAttribute('position').count; pos.set(g.getAttribute('position').array, o * 3); nor.set(g.getAttribute('normal').array, o * 3);
      col.set(g.getAttribute('color').array, o * 3); kind.set(g.getAttribute('aK').array, o); o += c; }
    const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    r.setAttribute('color', new THREE.BufferAttribute(col, 3)); r.setAttribute('aK', new THREE.BufferAttribute(kind, 1)); return r; };
  // paint a part: k 0 = coat, 1 = fixed colour c, 2 = bib (white on a cat with a bib, else coat); f(p) may choose per vertex
  const part = (g, f) => { g = g.toNonIndexed(); g.computeVertexNormals(); const p = g.getAttribute('position'), n = p.count, c = new Float32Array(n * 3), k = new Float32Array(n);
    for (let i = 0; i < n; i++) { const [kk, cc] = f(p.getX(i), p.getY(i), p.getZ(i)); k[i] = kk; c.set(cc ?? [1, 1, 1], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1)); return g; };
  const COAT = () => [0], ell = (r, sx, sy, sz, x, y, z, f = COAT) => part(new THREE.IcosahedronGeometry(r, 1).scale(sx, sy, sz).translate(x, y, z), f);
  const box = (w, h, d, x, y, z, f = COAT, rx = 0) => part(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), f);
  const paws = (x, y, z) => y < 0.035 ? [2] : [0];
  // a tail: a chain of small boxes through points
  const tail = pts => { const gs = []; for (let i = 0; i < pts.length - 1; i++) { const a = new THREE.Vector3(...pts[i]), b = new THREE.Vector3(...pts[i + 1]), m = a.clone().add(b).multiplyScalar(0.5), L = a.distanceTo(b);
    const g = new THREE.BoxGeometry(0.03 - i * 0.002, 0.03 - i * 0.002, L + 0.012); g.lookAt(b.clone().sub(a)); g.translate(m.x, m.y, m.z); gs.push(part(g, COAT)); } return gs; };
  const leg = (x, z, rx, len = 0.17) => part(new THREE.BoxGeometry(0.036, len, 0.04).translate(0, -len / 2, 0).rotateX(rx).translate(x, 0.175, z), (px, py) => py < 0.035 ? [2] : [0]);
  // standing / walking body (nose to -z): torso, chest bib, four legs, tail up and over
  const walk = s => merge([ell(0.5, 0.13, 0.14, 0.4, 0, 0.21, 0.01, (x, y, z) => (z < -0.1 && y < 0.2) ? [2] : [0]),
    leg(0.045, -0.13, 0.32 * s), leg(-0.045, -0.13, -0.32 * s), leg(0.045, 0.13, -0.3 * s), leg(-0.045, 0.13, 0.3 * s),
    ...tail([[0, 0.25, 0.19], [0, 0.3, 0.27], [0, 0.38, 0.31], [0, 0.46, 0.3], [0, 0.5, 0.26]])]);
  const sit = merge([ell(0.5, 0.16, 0.15, 0.22, 0, 0.09, 0.07), ell(0.5, 0.11, 0.2, 0.12, 0, 0.2, -0.03, (x, y, z) => (z < -0.05 && y < 0.26) ? [2] : [0]),
    box(0.034, 0.18, 0.04, 0.034, 0.09, -0.08, paws), box(0.034, 0.18, 0.04, -0.034, 0.09, -0.08, paws), ell(0.5, 0.05, 0.04, 0.1, 0.07, 0.02, 0.0, paws), ell(0.5, 0.05, 0.04, 0.1, -0.07, 0.02, 0.0, paws),
    ...tail([[0, 0.03, 0.17], [0.06, 0.02, 0.17], [0.11, 0.02, 0.1], [0.12, 0.02, 0.0], [0.1, 0.02, -0.09]])]);
  const loaf = merge([ell(0.5, 0.19, 0.15, 0.32, 0, 0.1, 0.03), ell(0.5, 0.13, 0.11, 0.1, 0, 0.12, -0.11, (x, y, z) => z < -0.16 ? [2] : [0]),
    box(0.035, 0.03, 0.07, 0.035, 0.015, -0.2, () => [2]), box(0.035, 0.03, 0.07, -0.035, 0.015, -0.2, () => [2]),
    ...tail([[0, 0.04, 0.2], [0.06, 0.02, 0.22], [0.12, 0.02, 0.17], [0.14, 0.02, 0.07], [0.13, 0.02, -0.04]])]);
  // curled up asleep: body round in a ring, head tucked down on the paws, tail over the nose; the head is part of it
  const head = (dx, dy, dz, ry, rx) => { const parts = headParts(); for (const g of parts) { g.rotateX(rx); g.rotateY(ry); g.translate(dx, dy, dz); } return parts; };
  const curl = merge([part(new THREE.TorusGeometry(0.1, 0.07, 6, 12, 5.0).rotateX(Math.PI / 2).rotateY(1.9).scale(1.05, 0.9, 1).translate(0, 0.065, 0), COAT),
    ell(0.5, 0.2, 0.13, 0.2, 0.01, 0.065, 0.01), ...head(0.07, 0.05, -0.1, 0.7, 0.45),
    ...tail([[-0.06, 0.04, 0.12], [-0.12, 0.04, 0.03], [-0.1, 0.05, -0.08], [-0.02, 0.06, -0.15], [0.06, 0.07, -0.16]])]);
  function headParts() {                     // pivot at the top of the neck; nose to -z
    const pink = [0.86, 0.55, 0.58], eye = [0.62, 0.7, 0.22];
    return [ell(0.5, 0.1, 0.085, 0.095, 0, 0.04, -0.045), ell(0.5, 0.055, 0.04, 0.05, 0, 0.018, -0.09, () => [2]),
      part(new THREE.ConeGeometry(0.022, 0.045, 3).translate(0.03, 0.095, -0.04), COAT), part(new THREE.ConeGeometry(0.022, 0.045, 3).translate(-0.03, 0.095, -0.04), COAT),
      part(new THREE.ConeGeometry(0.012, 0.03, 3).translate(0.03, 0.09, -0.047), () => [1, pink]), part(new THREE.ConeGeometry(0.012, 0.03, 3).translate(-0.03, 0.09, -0.047), () => [1, pink]),
      box(0.016, 0.01, 0.006, 0.022, 0.05, -0.093, () => [1, eye]), box(0.016, 0.01, 0.006, -0.022, 0.05, -0.093, () => [1, eye]),
      box(0.012, 0.008, 0.008, 0, 0.033, -0.112, () => [1, pink])]; }
  const headG = merge(headParts());
  // ------------------------------------------------ the cats
  const doorOut = (id, d = 0.9) => { const D = P.DOORS.find(x => x.id === id); return D ? [D.p[0] + D.n[0] * d, D.p[1] + D.n[1] * d] : null; };
  const bench = P.BENCHES.find(b => b.p[1] > 0 && b.p[0] > 10) ?? P.BENCHES[0];
  const CATS = [
    { coat: [0.86, 0.47, 0.18], tab: 0.9, bib: 1, spots: [doorOut('boulangerie'), [-20.5, -19.6], [-26, -19.4]] },                    // ginger tabby at the bakery
    { coat: [0.07, 0.07, 0.08], tab: 0, bib: 0, spots: [[-24, -96], [-30, -93], [-16, -98]] },                                          // black, on the Belvedere
    { coat: [0.46, 0.47, 0.5], tab: 0.45, bib: 1, spots: [[-101.5, -62.5], [-98.4, -56.6], [-93, -63]] },                              // grey, Old Well Court
    { coat: [0.33, 0.21, 0.13], tab: 0.85, bib: 0, spots: [[-38, -7.4], [-41.5, -7.6], [-45, -7.4]] },                                   // tortie on the wharf
    { coat: [0.07, 0.07, 0.08], tab: 0, bib: 1, spots: [[bench.p[0], bench.p[1] + 0.1], [bench.p[0] + 3, bench.p[1] + 0.9], [bench.p[0] - 2.5, bench.p[1] + 1]] },   // tuxedo on a quay bench
    { coat: [0.42, 0.33, 0.24], tab: 1, bib: 0, spots: [[30, 40], [36, 44], [27, 50]] },                                                 // brown tabby, Cour Est
  ].map(c => ({ ...c, spots: c.spots.filter(Boolean) }));
  const N = CATS.length;
  const PLOTS = P.plots(); const inPlot = (x, z) => PLOTS.some(pl => P.inObb(pl, x, z, 0.15));
  // a way between two spots: straight, clear of buildings, no step over 0.3 m but the last 0.6 m (a jump up or down)
  const clearWay = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / 0.4)); let yp = groundY(a[0], a[1]);
    for (let i = 1; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = groundY(x, z);
      if (inPlot(x, z)) return false; if (Math.abs(y - yp) > (L * (1 - t) < 0.6 ? 1.0 : 0.3)) return false; yp = y; } return true; };
  const cats = CATS.map((c, i) => {
    const sp = c.spots.filter(s => !inPlot(s[0], s[1])), links = sp.map((a, ia) => sp.map((b, ib) => ia !== ib && clearWay(a, b) ? ib : -1).filter(k => k >= 0));
    const s0 = sp[0], pose = ['sit', 'loaf', 'curl'][i % 3];
    return { ...c, sp, links, at: 0, x: s0[0], z: s0[1], y: groundY(s0[0], s0[1]), yaw: (i * 2.1) % 6.28, st: 'rest', pose, t: 0, tRest: 25 + i * 11, hy: 0, hp: 0, path: null, ph: i * 1.7 };
  });
  // ------------------------------------------------ meshes, one material
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aK; attribute vec3 aCoat; attribute vec2 aCat; varying vec3 vLp; varying float vCoatK;\n' + sh.vertexShader
      .replace('#include <color_vertex>', `vColor = aK < 0.5 ? aCoat : (aK < 1.5 ? color : mix(aCoat, vec3(0.93, 0.91, 0.86), aCat.y));
        vCoatK = (aK < 0.5 || (aK > 1.5 && aCat.y < 0.5)) ? aCat.x : 0.0; vLp = position;`);
    sh.fragmentShader = 'varying vec3 vLp; varying float vCoatK;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float stp = step(0.55, fract(vLp.z * 22.0 + sin(vLp.y * 41.0 + vLp.x * 17.0) * 0.45));   // tabby bands round the body
      diffuseColor.rgb *= 1.0 - vCoatK * stp * 0.42;`); };
  mat.customProgramCacheKey = () => 'cat1';
  const mk = g => { const m = new THREE.InstancedMesh(g, mat, N); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.geometry.setAttribute('aCoat', new THREE.InstancedBufferAttribute(new Float32Array(CATS.flatMap(c => c.coat)), 3));
    m.geometry.setAttribute('aCat', new THREE.InstancedBufferAttribute(new Float32Array(CATS.flatMap(c => [c.tab, c.bib])), 2));
    m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
  const POSES = { sit: mk(sit), loaf: mk(loaf), curl: mk(curl), w0: mk(walk(1)), w1: mk(walk(-1)) }, HEAD = mk(headG);
  const NECK = { sit: [0, 0.29, -0.07], loaf: [0, 0.18, -0.16], w0: [0, 0.27, -0.2], w1: [0, 0.27, -0.2] };
  const M4 = new THREE.Matrix4(), M5 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Z = new THREE.Matrix4().makeScale(0, 0, 0);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const go = (c, to, speed) => { c.path = { a: [c.x, c.z, c.y], b: [c.sp[to][0], c.sp[to][1], groundY(c.sp[to][0], c.sp[to][1])], to, s: 0, L: Math.hypot(c.sp[to][0] - c.x, c.sp[to][1] - c.z), v: speed }; c.st = 'walk'; c.yaw = Math.atan2(c.x - c.sp[to][0], c.z - c.sp[to][1]); };
  function update(dt, pos, running, rain = 0) {                // no cat sits out in the rain: they are gone indoors (never while you watch one close by), back when it has stopped
    for (const c of cats) {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), near = Math.abs(pos.y - c.y) < 2.4;
      c.t += dt;
      const shy = rain > 0.05; if (shy !== !!c.hid && d > 12) c.hid = shy; if (shy && !c.hid && c.st === 'rest' && c.t > 3 && c.links[c.at].length) { const to = c.links[c.at].reduce((b, k) => Math.hypot(c.sp[k][0] - pos.x, c.sp[k][1] - pos.z) > Math.hypot(c.sp[b][0] - pos.x, c.sp[b][1] - pos.z) ? k : b); go(c, to, 2.3); }
      if (c.st === 'rest') {
        if (near && d < 2.4 && c.pose === 'curl') { c.pose = 'loaf'; c.t = 0; }            // wakes up
        if (near && (d < 1.3 || (running && d < 3.5)) && c.links[c.at].length) {          // runs off: to the spot farthest from you
          const to = c.links[c.at].reduce((b, k) => Math.hypot(c.sp[k][0] - pos.x, c.sp[k][1] - pos.z) > Math.hypot(c.sp[b][0] - pos.x, c.sp[b][1] - pos.z) ? k : b);
          go(c, to, 2.3);
        } else if (c.t > c.tRest && c.links[c.at].length && !(near && d < 5)) { go(c, c.links[c.at][Math.floor(rnd() * c.links[c.at].length)], 0.42); }
      } else if (c.st === 'walk') {
        const p = c.path; p.s = Math.min(p.L, p.s + p.v * dt); const t = p.L ? p.s / p.L : 1;
        c.x = p.a[0] + (p.b[0] - p.a[0]) * t; c.z = p.a[1] + (p.b[1] - p.a[1]) * t;
        const g = groundY(c.x, c.z), left = p.L - p.s; c.y = Math.abs(g - c.y) > 0.3 && left < 0.6 ? c.y + (g - c.y) * Math.min(1, dt * 9) + Math.sin(Math.PI * (1 - left / 0.6)) * 0.02 : g;   // a hop at the end
        if (t >= 1) { c.at = p.to; c.st = 'rest'; c.t = 0; c.tRest = 30 + rnd() * 70; c.pose = ['sit', 'loaf', 'sit', 'curl'][Math.floor(rnd() * 4)]; c.y = p.b[2]; c.yaw += (rnd() - 0.5) * 1.5; }
      }
      // the head: toward you within 7 m (not asleep), else a slow look about
      let ty = Math.sin(c.t * 0.3 + c.ph) * 0.5, tp = 0;
      if (near && d < 7) { const a = Math.atan2(-dx, -dz) - c.yaw; ty = Math.atan2(Math.sin(a), Math.cos(a)); tp = Math.atan2(pos.y - (c.y + 0.3), d) * 0.6; }
      ty = Math.max(-1.3, Math.min(1.3, ty)); c.hy += (ty - c.hy) * Math.min(1, dt * 4); c.hp += (Math.max(-0.4, Math.min(0.6, tp)) - c.hp) * Math.min(1, dt * 4);
    }
    cats.forEach((c, i) => {
      const pose = c.st === 'walk' ? ((c.path.s / (c.path.v > 1 ? 0.22 : 0.16)) % 2 < 1 ? 'w0' : 'w1') : c.pose;
      Q.setFromEuler(E.set(0, c.yaw, 0)); M4.compose(V.set(c.x, c.y, c.z), Q, S);
      for (const k in POSES) POSES[k].setMatrixAt(i, k === pose && !c.hid ? M4 : Z);
      if (pose === 'curl' || c.hid) HEAD.setMatrixAt(i, Z);
      else { const n = NECK[pose]; M5.compose(V.set(...n), Q.setFromEuler(E.set(-c.hp, c.hy, 0, 'YXZ')), S); HEAD.setMatrixAt(i, M5.premultiply(M4)); }
    });
    for (const k in POSES) POSES[k].instanceMatrix.needsUpdate = true; HEAD.instanceMatrix.needsUpdate = true;
  }
  update(0, { x: 1e5, y: 0, z: 1e5 }, false);
  return { update, cats, list: () => cats.map(c => [+c.x.toFixed(1), +c.z.toFixed(1), +c.y.toFixed(2), c.pose, c.st, c.sp.length, c.links.map(l => l.length).join('')]) };
}
