// Cendrevoir: how the town meets the rain.
// - Awnings are wound in when it comes on hard or the wind gets up (each shop in its own minute), the canvas and its
//   arms folding back to the roller box; out again once it is dry. Washing is reeled in along its pulley line at the
//   first drops and hung out again when the stone has dried.
// - Shop windows and glazed doors are beaded with drops, some running down in streaks, for a while after the rain too.
// - In a downpour spray smokes off the roof slopes, ridges and the quay parapets; when the sun comes out on wet tiles they
//   steam. One instanced draw for both.
// - Where drips fall: awning bars, the market canopies' valances, the bridges' arches, the trees (drips.mjs draws them).
const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };

export function makeRainCover(THREE, o) {
  const { scene, P, T, CLUT, M, WU, roofs, groundAt, lite, onFold } = o;
  // ------------------------------------------------ the awnings fold
  const AW = CLUT.aw ?? { list: [] }, F = { uFold: { value: 0 } };
  function foldable(mesh, per, kindOf) {        // aFo: how far each vertex comes in along the wall normal, how far it rises, its shop's turn
    if (!mesh) return; const p = mesh.geometry.attributes.position, a = new Float32Array(p.count * 4); let v = 0;
    AW.list.forEach((w, i) => { const cnt = per(w), ph = hs(w.a[0], w.a[2]); for (let k = 0; k < cnt; k++, v++) { const ox = p.getX(v) - w.a[0], oz = p.getZ(v) - w.a[2], out = ox * w.n[0] + oz * w.n[1], f = Math.max(0, Math.min(1, (out - 0.08) / (w.OUT - 0.08)));
      const inn = f * (w.OUT - 0.11 - (kindOf ? 0 : 0.02)); a.set([-w.n[0] * inn, f * (w.DROP - 0.04), -w.n[1] * inn, ph], v * 4); } });
    mesh.geometry.setAttribute('aFo', new THREE.BufferAttribute(a, 4));
    const hook = (m, key) => { m.onBeforeCompile = sh => { sh.uniforms.uFold = F.uFold; sh.vertexShader = 'uniform float uFold; attribute vec4 aFo;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float f = clamp(uFold * 1.7 - aFo.w * 0.7, 0.0, 1.0); f = f * f * (3.0 - 2.0 * f); transformed += aFo.xyz * f; }'); }; m.customProgramCacheKey = () => key; m.needsUpdate = true; return m; };
    hook(mesh.material, 'awfold1'); mesh.customDepthMaterial = hook(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), 'awfoldd1'); }
  foldable(AW.canvas, w => w.quads * 6, false); foldable(AW.metal, () => 4 * 36, true);

  // ------------------------------------------------ rain on the window glass (the shopfronts' see-through panes and the shop doors)
  const G = { uGl: { value: 0 }, uGT: { value: 0 }, uGA: { value: new THREE.Color() }, uGI: { value: 0 }, uGW: { value: new THREE.Vector2(-1, 0) } };
  function rainGlass(mat, key, local) {
    mat.onBeforeCompile = sh => { Object.assign(sh.uniforms, G);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGP, vGN, vGW;').replace('#include <project_vertex>', `#include <project_vertex>\nvGP = ${local ? 'transformed' : '(modelMatrix * vec4(transformed, 1.0)).xyz'}; vGN = ${local ? 'objectNormal' : 'mat3(modelMatrix) * objectNormal'}; vGW = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uGl, uGT, uGI; uniform vec3 uGA; uniform vec2 uGW; varying vec3 vGP, vGN, vGW;
        float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec2 beads(vec2 p, float cs, float amt, float sd) {           // still drops: x coverage, y height across the drop (its foot is bright: it turns the sky upside down)
          vec2 q = p / cs + sd, c = floor(q), f = fract(q) - 0.5; float h = gh(c + sd); if (h > amt) return vec2(0.0);
          vec2 o = vec2(gh(c + 1.7), gh(c + 5.3)) * 0.5 - 0.25; float r = 0.14 + 0.2 * gh(c + 9.1); vec2 d = (f - o) * vec2(1.0, 0.85); return vec2(smoothstep(r, r * 0.7, length(d)), 0.5 - d.y / r * 0.5); }`)
        .replace('#include <opaque_fragment>', `if (uGl > 0.01) {
          float D = distance(cameraPosition, vGW), nr = 1.0 - smoothstep(3.0, 9.0, D);
          if (nr > 0.0) {
            vec2 p = vec2(abs(vGN.x) > abs(vGN.z) ? vGP.z : vGP.x, vGP.y); vec2 b = beads(p, 0.035, uGl * 0.34, 3.0), b2 = beads(p, 0.017, uGl * 0.4, 11.0); if (b2.x > b.x) b = b2;
            float cw = 0.055, c = floor(p.x / cw), hc = gh(vec2(c, 2.0)), run = 0.0, foot = 0.5;                                   // runnels: a drop gathers, lets go, slips down in fits and starts and leaves a trail of beads
            if (hc < uGl * 0.5) { float sp = (0.05 + 0.16 * gh(vec2(c, 7.0))) * (0.25 + uGI), tt = uGT * sp + hc * 20.0, y = 2.8 * (1.0 - fract(tt)) + 0.05 * sin(tt * 60.0), wob = sin(p.y * 14.0 + hc * 40.0) * 0.008 + sin(p.y * 37.0 + c) * 0.004, x = p.x - (c + 0.5) * cw - wob, dy = p.y - fract(hc * 7.0) - y + 0.4;
              float hd = smoothstep(0.011, 0.007, length(vec2(x, dy * 0.7))), tr = smoothstep(0.005, 0.002, abs(x)) * step(0.0, dy) * smoothstep(0.7, 0.0, dy) * step(0.42, gh(vec2(c, floor(p.y * 70.0)))); run = max(hd, tr * 0.75); foot = hd > 0.1 ? 0.5 - dy / 0.022 : 0.6; }
            float a = max(b.x, run) * nr, ft = run > b.x ? foot : b.y;
            vec3 dc = uGA * mix(0.22, 0.8, smoothstep(0.45, 1.0, ft));
            outgoingLight = mix(outgoingLight, dc, a); diffuseColor.a = mix(diffuseColor.a, 0.42, a * 0.9);
            float film = uGl * 0.05 * nr; diffuseColor.a = min(1.0, diffuseColor.a + film); } }
        #include <opaque_fragment>`); };
    mat.customProgramCacheKey = () => key; mat.needsUpdate = true; return mat; }

  // ------------------------------------------------ spray off the roofs and parapets, steam from wet tiles in the sun
  const NW = lite ? 260 : 800, wp = new Float32Array(NW * 4), ws = new Float32Array(NW * 4); let nw = 0;
  const RF = (roofs ?? []).filter(r => r.type === 'gable' || r.type === 'gableFront' || r.type === 'hip');
  for (let k = 0; nw < NW * 0.84 && k < NW * 4 && RF.length; k++) { const r = RF[Math.floor(hs(k, 1.3) * RF.length)], [ux, uz] = r.u, [vx, vz] = r.v, [hw0, hw1, B0n, B1] = r.rect, B0 = -B0n; void hw0;
    const a = (hs(k, 2) * 2 - 1) * (hw1 - 0.4), ridge = hs(k, 3) < 0.55, b0 = -B0 + 0.3 + hs(k, 4) * (B0 + B1 - 0.6), b = ridge && r.type !== 'gableFront' ? (B1 - B0) / 2 : b0, aa = ridge && r.type === 'gableFront' ? 0 : a;
    const qd = r.type === 'gable' ? Math.min(B1 - b, b + B0) : r.type === 'gableFront' ? Math.min(hw1 - aa, aa + hw1) : Math.min(B1 - b, b + B0, hw1 - aa, aa + hw1), y = r.e + r.tv + r.tan * qd;
    wp.set([r.c[0] + ux * aa + vx * b, y + 0.1, r.c[1] + uz * aa + vz * b, 0], nw * 4); ws.set([hs(k, 5), hs(k, 6), hs(k, 7), hs(k, 8)], nw * 4); nw++; }
  for (let k = 0; nw < NW; k++) { const x = -106 + hs(k, 21) * 200, sd = k % 2 ? 1 : -1; if (P.BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2 + 1)) { if (k > NW * 6) break; continue; }
    wp.set([x, P.CANAL.parapetH + 0.05, sd * (P.CANAL.wharf + 0.17), 1], nw * 4); ws.set([hs(k, 5), hs(k, 6), hs(k, 7), hs(k, 8)], nw * 4); nw++; }
  const WI = { uT: WU.uRT, uSp: { value: 0 }, uSt: { value: 0 }, uV: { value: new THREE.Vector2() }, uAir: { value: new THREE.Color() }, uGustB: WU.uGustB };
  const wg = new THREE.InstancedBufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); wg.setIndex([0, 1, 2, 0, 2, 3]); wg.setAttribute('aP', new THREE.InstancedBufferAttribute(wp, 4)); wg.setAttribute('aS', new THREE.InstancedBufferAttribute(ws, 4)); wg.instanceCount = nw;
  const wisps = new THREE.Mesh(wg, new THREE.ShaderMaterial({ uniforms: WI, transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute vec4 aP, aS; uniform float uT, uSp, uSt; uniform vec2 uV; uniform vec4 uGustB; varying vec2 vQ; varying float vA, vS;
      void main() { float st = step(uSp, uSt), per = mix(0.9 + 0.7 * aS.x, 4.5 + 3.0 * aS.x, st), T = uT / per + aS.y * 7.0, ph = fract(T), t = ph * per;          // spray: torn off downwind in a second; steam: lifts slowly
        vec3 p = aP.xyz; p.xz += uV * t * mix(0.55, 0.25, st); p.y += mix(0.25 * t, (0.32 + 0.25 * aS.z) * t, st);
        float a = dot(p.xz, uGustB.xy) - uGustB.z, bd = 0.45 + 0.55 * sin(a * 0.16), sz = mix(mix(0.5, 1.5, ph), mix(0.8, 3.0, ph), st) * (0.7 + 0.6 * aS.w), d = distance(p, cameraPosition);
        vA = sin(3.1416 * min(1.0, ph * 1.15)) * mix(uSp * bd * 0.42, uSt * 0.24 * step(aP.w, 0.5), st) * smoothstep(1.5, 5.0, d) * (1.0 - smoothstep(75.0, 120.0, d)); vQ = position.xy; vS = aS.z * 30.0;
        vec4 mv = viewMatrix * vec4(p, 1.0); mv.xy += position.xy * vec2(sz * mix(1.5, 1.25, st), sz * mix(0.38, 0.85, st)); gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
    fragmentShader: `uniform float uT, uSp, uSt; uniform vec3 uAir; varying vec2 vQ; varying float vA, vS;
      float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() { float r = dot(vQ, vQ); if (r > 1.0) discard; vec2 q = vQ + 0.35 * vec2(vn(vQ * 1.6 + vS) - 0.5, vn(vQ * 1.6 + vS + 9.0) - 0.5);
        float n = vn(q * vec2(2.4, 1.3) + vec2(vS, -uT * 0.35)) * 0.65 + vn(q * vec2(5.0, 2.8) + vS) * 0.35; gl_FragColor = vec4(uAir * (uSt > uSp ? 1.15 : 1.0), vA * (1.0 - r) * (1.0 - r) * 1.5 * mix(0.3, 1.0, smoothstep(0.15, 0.85, n))); }         // a soft body with thinner places in it: holes cut right through made smoke rings of them` }));
  wisps.frustumCulled = false; wisps.renderOrder = 6; wisps.visible = false; scene.add(wisps);

  // ------------------------------------------------ where else it drips: { x, y, z, g (ground), kind: 1 awning bar, 2 tree, 3 canopy / arch }
  const drips = [];
  for (const w of AW.list) for (let s = 0.15; s < w.L; s += 0.22 + hs(s, w.a[0]) * 0.2) { const x = w.a[0] + w.t[0] * s + w.n[0] * (w.OUT + 0.02), z = w.a[2] + w.t[1] * s + w.n[1] * (w.OUT + 0.02); drips.push([x, w.y0 - w.DROP - w.VH, z, groundAt(x, z), 1]); }
  for (const m of P.MARKET ?? []) { const f = m.face > 0 ? 1 : -1, y = P.terrainY(m.x, m.z); for (let k = 0; k < 11; k++) drips.push([m.x - 1.45 + k * 0.29 + hs(k, m.x) * 0.1, y + 2.14, m.z + f * 0.72, y, 4], [m.x - 1.4 + k * 0.28 + hs(m.x, k) * 0.1, y + 2.08, m.z - f * 0.88, y, 4]); }
  for (const b of P.BRIDGES) for (const sx of [-1, 1]) for (let k = 0; k < 16; k++) { const z = (hs(k, b.x + sx) * 2 - 1) * 8.2, az = Math.abs(z), x = b.x + sx * (b.w / 2 + 0.03); if (az > 4.5 && az < 5.1) continue; const u = az < 4.4 ? -0.62 - 0.13 * az * az / 4 : -0.75; drips.push([x, u, z, az < 5 ? P.CANAL.yWater : P.CANAL.yWharf, 3]); }
  for (const t of P.TREES ?? []) { const y = P.terrainY(t.p[0], t.p[1]), n = lite ? 4 : 8, R = t.kind === 'apple' ? 1.4 : t.kind === 'lime' ? 1.8 : 2.6; for (let k = 0; k < n; k++) { const a = hs(t.p[0], k) * 6.283, r = R * Math.sqrt(hs(k, t.p[1])), x = t.p[0] + Math.cos(a) * r, z = t.p[1] + Math.sin(a) * r; drips.push([x, y + (t.kind === 'apple' ? 1.7 : 3.4) + hs(x, z) * 0.8, z, groundAt(x, z), 2]); } }

  const S = { fold: 0, want: 0, reel: 0, open: true, glass: 0 };
  function update(dt, s) {                    // s: { I, wind, wet, dry (settled and dry enough to put things out), air, sun, day, vx, vz, gm, eye, fwd }
    // awnings: in once it rains in earnest or blows; out again when it has cleared
    if (s.I > 0.3 || s.wind > 0.5) S.want = 1; else if (s.I < 0.02 && s.wind < 0.35 && s.wet < 0.75) S.want = 0;
    if (S.fold !== S.want) { S.fold = S.want > S.fold ? Math.min(1, S.fold + dt / 16) : Math.max(0, S.fold - dt / 18); F.uFold.value = S.fold; const op = S.fold < 0.5; if (op !== S.open || S.fold === S.want) { S.open = op; onFold?.(); } }
    // washing: in at the first drops, out by day once the stone is dry
    const wr = s.dark || s.I > 0.03 || s.over > 0.9 && s.wind > 0.45 ? 1 : s.I < 0.01 && s.wet < 0.25 ? 0 : S.wr ?? 0; S.wr = wr;
    if (S.reel !== wr) { S.reel = wr > S.reel ? Math.min(1, S.reel + dt / 9) : Math.max(0, S.reel - dt / 12); }
    if (CLUT.cloth) { CLUT.cloth.uReel.value = S.reel; CLUT.cloth.uGustK.value = 1 + 1.1 * s.wind; if (CLUT.cloth.mesh) CLUT.cloth.mesh.visible = S.reel < 1; }
    // glass: wet within a minute, dry in about ten
    S.glass = s.I > 0.03 ? Math.min(1, S.glass + dt * (0.02 + 0.1 * s.I)) : Math.max(0, S.glass - dt / 110 - s.gm / 25);
    G.uGl.value = Math.min(1, S.glass * (0.45 + 0.6 * Math.min(1, s.I * 1.6 + 0.25))); G.uGT.value = (G.uGT.value + dt) % 3600; G.uGI.value = s.I; G.uGA.value.copy(s.air);
    WI.uSp.value = Math.max(0, (s.I - 0.4) / 0.6); WI.uSt.value = s.I < 0.05 ? Math.max(0, Math.min(1, (s.wet - 0.12) * 1.8)) * s.sun : 0; WI.uV.value.set(s.vx, s.vz); WI.uAir.value.copy(s.air); wisps.visible = WI.uSp.value > 0.02 || WI.uSt.value > 0.03; }
  // loading a save, or a jump of the clock: as it would have been left by now, nobody running to wind the awnings in
  function snap(s) { S.want = S.fold = s.I > 0.3 || s.wind > 0.5 ? 1 : 0; F.uFold.value = S.fold; S.open = S.fold < 0.5; S.wr = S.reel = s.dark || s.I > 0.03 || s.wet >= 0.25 || s.rk > 0.9 && s.wind > 0.45 ? 1 : 0; S.glass = s.I > 0.03 ? 1 : s.wet > 0.5 ? 0.3 : 0; onFold?.(); }
  return { snap, S, F, G, AW, rainGlass, drips, wisps, WI, update, get open() { return 1 - S.fold; } };
}
