// Cendrevoir: where the rain goes once it is down.
// - Low spots: a map of the paving (0.5 m) says where water stands. Streets are crowned, so it gathers toward their
//   edges and in the worn hollows of the squares and wharves, never at a door or over a drain, nor under a vault or a
//   bridge. The fifth of the paving that lies lowest is ranked, so the level (climate.mjs pud) drowns it hollow by
//   hollow and gives it back the same way. The ground's own shader draws the water (tex.mjs, rainglsl.mjs).
// - Gutters: streams run along the street gutters into the drain grates from half way to the next one, wider toward the
//   grate, carrying the odd leaf.
// - Downpipes gush over the pavement from their shoes; in a downpour the choked gutters above spill over in ropes, and
//   the market's canopies empty themselves off their back edge.
// - Your feet: every step in standing water throws up a spray of drops and sends rings across it.
const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hs(i, j) * (1 - u) + hs(i + 1, j) * u) * (1 - v) + (hs(i, j + 1) * (1 - u) + hs(i + 1, j + 1) * u) * v; };

// the low-spot map (pure: test.mjs checks it). S: build.mjs surf grid; plots; drains and doors: [x, z] to keep dry
export function lowSpots(P, S, plots, drains = [], doors = []) {
  const T0 = P.TOWN, C = 0.5, X0 = T0.x0 - 20, Z0 = T0.z0 - 20, W = Math.round((T0.x1 - T0.x0 + 40) / C), H = Math.round((T0.z1 - T0.z0 + 40) / C);
  const f = new Float32Array(W * H).fill(-1), open = new Uint8Array(W * H).fill(255), low = new Uint8Array(W * H).fill(255), CN = P.CANAL, K = P.FEATURES?.find(q => q.kind === 'bandstand'), LV = P.FEATURES?.find(q => q.kind === 'lavoir');
  const houses = new Uint8Array(W * H), cells = (p, pad, fn) => { const e = Math.abs(p.ux) * p.hw + Math.abs(p.uz) * p.hd + pad, g = Math.abs(p.uz) * p.hw + Math.abs(p.ux) * p.hd + pad;
    for (let j = Math.max(0, Math.floor((p.cz - g - Z0) / C)); j <= Math.min(H - 1, Math.ceil((p.cz + g - Z0) / C)); j++) for (let i = Math.max(0, Math.floor((p.cx - e - X0) / C)); i <= Math.min(W - 1, Math.ceil((p.cx + e - X0) / C)); i++)
      if (P.inObb(p, X0 + (i + 0.5) * C, Z0 + (j + 0.5) * C, pad)) fn(j * W + i); };
  for (const p of plots) { cells(p, 0, k => { houses[k] = 1; if (p.under > 0) open[k] = 0; }); }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C, k = j * W + i, az = Math.abs(z);
    if (K && Math.hypot(x - K.x, z - K.z) < K.a) open[k] = 0;
    const wharf = x > CN.wharfX[0] && x < CN.wharfX[1] && az > CN.water - 0.1 && az < CN.wharf;
    if (wharf) { if (P.BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2) || (LV && z * LV.side > 0 && Math.abs(x - LV.x) < LV.w / 2)) { low[k] = 0; continue; }
      f[k] = 0.62 * vn(x / 3.4 + 50, z / 1.9) + 0.3 * vn(x / 1.3, z / 1.1 + 9) + 0.12 * Math.max(0, 1 - Math.abs(az - 8.0) / 1.2); continue; }   // the wharves: worn flags, wettest at the foot of the quay wall
    const gi = Math.floor((x - S.x0) / S.C), gj = Math.floor((z - S.z0) / S.C); if (gi < 0 || gj < 0 || gi >= S.NX || gj >= S.NZ) continue;
    const sv = S.g[gj * S.NX + gi]; if ((sv !== 1 && sv !== 2 && sv !== 6) || houses[k] || !open[k]) continue;
    if (Math.abs(P.terrainY(x + 0.5, z) - P.terrainY(x - 0.5, z)) + Math.abs(P.terrainY(x, z + 0.5) - P.terrainY(x, z - 0.5)) > 0.03) continue;   // it runs off a slope
    let v = 0.56 * vn(x / 5.2, z / 5.2) + 0.3 * vn(x / 2.1 + 7, z / 2.1) + 0.14 * vn(x + 3, z + 40);
    for (const w of P.WAYS) if (w.kind !== 'path' && P.inWay(w, x, z)) { const r = w.w / 2; let d = 1e9; for (let s = 0; s + 1 < w.pts.length; s++) { const [ax, bz] = w.pts[s], [cx, cz] = w.pts[s + 1], L2 = (cx - ax) ** 2 + (cz - bz) ** 2, t = Math.max(0, Math.min(1, ((x - ax) * (cx - ax) + (z - bz) * (cz - bz)) / L2)); d = Math.min(d, Math.hypot(ax + (cx - ax) * t - x, bz + (cz - bz) * t - z)); }
      v -= 0.13 * (1 - Math.min(1, d / r)); break; }                                                                       // the crown of the street sheds it
    f[k] = v; }
  const dry = (list, r, m) => { for (const [x, z] of list) for (let j = Math.floor((z - r - Z0) / C); j <= Math.ceil((z + r - Z0) / C); j++) for (let i = Math.floor((x - r - X0) / C); i <= Math.ceil((x + r - X0) / C); i++) { const k = j * W + i; if (i < 0 || j < 0 || i >= W || j >= H || f[k] < 0) continue; const d = Math.hypot(X0 + (i + 0.5) * C - x, Z0 + (j + 0.5) * C - z); if (d < r) f[k] -= m * (1 - d / r); } };
  dry(drains, 1.8, 0.35); dry(doors, 1.6, 0.7);
  const v = []; for (const q of f) if (q >= 0) v.push(q); v.sort((a, b) => a - b); const cut = v[Math.floor(v.length * 0.8)], top = v[Math.floor(v.length * 0.999)];
  const data = new Uint8Array(W * H * 4); let n = 0;
  for (let k = 0; k < W * H; k++) { let r = 0; if (f[k] >= cut) { let lo = 0, hi = v.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v[m] < f[k]) lo = m + 1; else hi = m; } r = Math.max(1, Math.round((lo / v.length - 0.8) / 0.2 * 255)); n++; }
    data[k * 4] = r; data[k * 4 + 1] = open[k]; data[k * 4 + 2] = low[k]; data[k * 4 + 3] = 255; }
  void top;
  const at = (x, z, ch = 0) => { const u = (x - X0) / C - 0.5, w = (z - Z0) / C - 0.5, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j; if (i < 0 || j < 0 || i + 1 >= W || j + 1 >= H) return 0;
    const q = (ii, jj) => data[(jj * W + ii) * 4 + ch] / 255; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
  return { data, W, H, X0, Z0, C, at, paved: v.length, low: n };
}
// the gutter streams (pure): from each drain grate both ways along the kerb, to half way to the next grate or to where the
// street stops: { x, z (at the drain), dx, dz (upstream), L, y }
export function gutterRuns(P, S, plots, grates) {
  const out = [], near = plots, solid = [...(P.TREES ?? []).map(t => [t.p[0], t.p[1], 0.45]), ...(P.LAMPS ?? []).filter(l => l.kind !== 'console').map(l => [l.p[0], l.p[1], 0.35])];
  const clear = (x, z) => { const gi = Math.floor((x - S.x0) / S.C), gj = Math.floor((z - S.z0) / S.C), sv = gi < 0 || gj < 0 || gi >= S.NX || gj >= S.NZ ? 0 : S.g[gj * S.NX + gi];
    return (sv === 1 || sv === 2 || sv === 6) && !near.some(p => P.inObb(p, x, z, (p.under > 0 ? 0 : 0.14) + (p.pave || 0))) && !solid.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2]); };
  for (const g of grates) for (const sd of [-1, 1]) {
    const dx = Math.sin(g.yaw) * sd, dz = Math.cos(g.yaw) * sd; let max = 9;
    for (const q of grates) { if (q === g) continue; const ex = q.x - g.x, ez = q.z - g.z, al = ex * dx + ez * dz, ac = Math.abs(ex * dz - ez * dx); if (al > 0.5 && al / 2 < max && ac < 0.7) max = al / 2 - 0.1; }
    let L = 0; for (let s = 0.4; s <= max; s += 0.4) { if (!clear(g.x + dx * s, g.z + dz * s) || Math.abs(P.terrainY(g.x + dx * s, g.z + dz * s) - g.y) > 0.6) break; L = s; }
    if (L > 1.4) out.push({ x: g.x, z: g.z, dx, dz, L, y: g.y }); }
  return out;
}

export function makeRunoff(THREE, o) {
  const { scene, P, T, CLUT, WU, sky, groundAt, lite, roofs, PUD } = o;
  const plots = T.plots ?? P.plots(), grates = CLUT.grateList, doors = [...(T.doors ?? []).filter(d => d.p).map(d => d.p), ...(T.houseDoors ?? []).map(d => [d.o[0] + d.r[0] * (d.s0 + d.s1) / 2 + d.n?.[0] * 0.5 || 0, d.o[1] + d.r[1] * (d.s0 + d.s1) / 2 + d.n?.[1] * 0.5 || 0])];
  const LS = lowSpots(P, T.surf, plots, grates.map(g => [g.x, g.z]), doors);
  const tx = new THREE.DataTexture(LS.data, LS.W, LS.H); tx.magFilter = tx.minFilter = THREE.LinearFilter; tx.needsUpdate = true; WU.uPud.value = tx;
  const U = { uT: WU.uRT, uFlow: { value: 0 }, uPour: { value: 0 }, uSky: { value: new THREE.Color() }, uAir: { value: new THREE.Color() } };
  const fog = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  const NOI = `float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }`;
  const FOGF = `#ifdef USE_FOG
          gl_FragColor *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif`;
  // ------------------------------------------------ the gutter streams
  const runs = gutterRuns(P, T.surf, plots, grates);
  const streams = (() => {
    const pos = [], fl = [], idx = [];
    for (const r of runs) { const n = Math.max(2, Math.ceil(r.L / 0.8)), base = pos.length / 3, nx = -r.dz, nz = r.dx;
      for (let i = 0; i <= n; i++) { const s = r.L * i / n, wob = Math.sin(s * 1.3 + r.x) * 0.035, x = r.x + r.dx * s + nx * wob, z = r.z + r.dz * s + nz * wob, y = P.terrainY(x, z) + 0.011;
        for (const a of [-1, 1]) { pos.push(x + nx * a * 0.3, y, z + nz * a * 0.3); fl.push(s, a, r.L, hs(r.x, r.z + r.dx) * 60); } }
      for (let i = 0; i < n; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(fl, 4)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ uniforms: { ...fog(), uT: U.uT, uFlow: U.uFlow, uSky: U.uSky, uAir: U.uAir }, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
      vertexShader: `attribute vec4 aF; varying vec4 vF; varying vec3 vW;
        #include <fog_pars_vertex>
        void main() { vF = aF; vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uT, uFlow; uniform vec3 uSky, uAir; varying vec4 vF; varying vec3 vW;
        #include <fog_pars_fragment>
        ${NOI}
        void main() {
          float s = vF.x, L = vF.z, sd = vF.w, run = (0.55 + 0.6 * uFlow) * uT, near = 1.0 - s / L;              // s: metres to the drain; the water runs toward it
          float w = (0.26 + 0.74 * near) * (0.3 + 0.75 * uFlow) * smoothstep(0.0, 0.25, uFlow * 1.6 - (1.0 - near) * 0.75) ;     // it starts at the drains and reaches further up as the street fills
          float D = distance(cameraPosition, vW), nr = 1.0 - smoothstep(3.5, 11.0, D);
          w *= 0.35 + 0.95 * smoothstep(0.2, 0.8, vn(vec2(s * 0.9 + sd, 3.0)) * 0.65 + vn(vec2(s * 2.7 + sd, 9.0)) * 0.35);                         // it pools in the dips between the setts and squeezes through the next joint
          float e = abs(vF.y) + (vn(vec2(s * 7.0 + run * 2.0, vF.y * 2.0 + sd)) - 0.5) * 0.16, wat = smoothstep(w, w - 0.12, e);
          if (wat < 0.02) discard;
          vec2 q = vec2(s + run, vF.y * 0.3);
          float n1 = vn(q * vec2(5.0, 16.0) + sd), n2 = vn(q * vec2(11.0, 34.0) + vec2(sd, run * 1.4)), rip = n1 * 0.6 + n2 * 0.4;
          vec3 V = normalize(cameraPosition - vW), N = normalize(vec3((n1 - 0.5) * 0.7, 1.0, (n2 - 0.5) * 0.7)); float c = max(dot(V, N), 0.0), fr = 0.03 + 0.97 * pow(1.0 - c, 4.0);
          vec3 col = mix(uSky * 0.16, uSky * 0.9, smoothstep(0.25, 0.75, reflect(-V, N).y)) * min(fr, 0.6) + uSky * smoothstep(0.66, 0.8, rip) * (0.03 + 0.09 * nr);                  // dark water under the houses across the way, bright threads where it runs
          float foam = smoothstep(0.55, 0.8, n2 + 0.35 * smoothstep(0.7, 0.0, s)) * uFlow * (0.05 + 0.25 * nr); col = mix(col, uAir * 0.6, foam); float a = 0.5 + 0.2 * fr + foam * 0.3;
          vec2 lc = vec2((s + run * 0.8) / 1.7, sd), li = floor(lc); float lh = hh(li + 0.7);                                                        // a leaf comes down now and then
          if (lh < 0.3) { vec2 ld = vec2((fract(lc.x) - 0.5) * 1.7, vF.y * 0.3 - (hh(li + 4.0) - 0.5) * 0.16 * w); float la = lh * 40.0 + uT * 0.7; ld = mat2(cos(la), -sin(la), sin(la), cos(la)) * ld;
            if (abs(ld.x) < 0.042 && abs(ld.y) < 0.022 * (1.0 - abs(ld.x) * 14.0)) { col = mix(vec3(0.3, 0.17, 0.05), vec3(0.42, 0.3, 0.08), fract(lh * 91.0)) * dot(uSky, vec3(0.6)); a = 1.0; } }
          gl_FragColor = vec4(col * wat, a * wat);
          ${FOGF}
        }` });
    const me = new THREE.Mesh(g, m); me.renderOrder = 3; me.visible = false; scene.add(me); return me; })();

  // ------------------------------------------------ water falling: gutters spilling over, the canopies' back edges
  const pours = [];                                                       // { x, y, z, n: [nx, nz], H, w, v0, th }
  const nearDoor = (x, z, r) => doors.some(d => Math.hypot(d[0] - x, d[1] - z) < r);
  for (const r of roofs ?? []) { if (!r.id) continue;
    const [ux, uz] = r.u, [vx, vz] = r.v, W = (a, b) => [r.c[0] + ux * a + vx * b, r.c[1] + uz * a + vz * b], [, hw, B0n, B1] = r.rect, B0 = -B0n, [x0, x1, z0, z1] = r.ext, ev = [];
    if (r.type === 'gable' || r.type === 'hip') { if (z1 > B1 + 0.05) ev.push([x0, x1, z1, 0]); if (z0 < -B0 - 0.05) ev.push([x0, x1, z0, 0]); }
    if (r.type === 'gableFront' || r.type === 'hip') { if (x0 < -hw - 0.05) ev.push([z0, z1, x0, 1]); if (x1 > hw + 0.05) ev.push([z0, z1, x1, 1]); }
    ev.forEach(([a0, a1, off, side], ei) => { const h = hs(r.c[0] + ei * 3.1, r.c[1]); if (h > 0.42) return;                 // about two eaves in five have a choked or sagging length
      const t = a0 + 0.7 + (a1 - a0 - 1.4) * hs(r.c[1], r.c[0] + ei), out = Math.sign(off) * 0.05, p = side ? W(off + out, t) : W(t, off + out), n = side ? [ux * Math.sign(off), uz * Math.sign(off)] : [vx * Math.sign(off), vz * Math.sign(off)];
      const y = r.e + r.tv - 0.02, g = groundAt(p[0], p[1]); if (y - g < 2 || g > 1.5 && y - g < 2.5) return;
      if (nearDoor(p[0], p[1], 1.5) || Math.abs(p[1]) < P.CANAL.wharf + 0.6) return;
      pours.push({ x: p[0], y, z: p[1], n, H: y - g, w: 0.1 + 0.32 * hs(r.c[0], ei + 9), v0: 0.25 + 0.3 * h, th: 0.2 + 1.5 * h }); }); }
  const nRoof = pours.length;                                                   // the market's come last: left out while the stalls are away
  for (const m of P.MARKET ?? []) { const f = m.face > 0 ? 1 : -1, y0 = P.terrainY(m.x, m.z);                                  // the canopies slope back: their low edge empties behind the stall
    for (const s of [-0.95, 0.75]) if (hs(m.x, s) < 0.8) pours.push({ x: m.x + f * (s + hs(m.x, s + 1) * 0.3), y: y0 + 2.09, z: m.z - f * 0.88, n: [0, -f], H: 2.09, w: 0.05 + 0.1 * hs(s, m.x), v0: 0.3, th: 0.1 + 0.35 * hs(m.x + s, 2) }); }
  const spill = (() => {
    const SEG = 9, pos = [], idx = []; for (let k = 0; k <= SEG; k++) for (const x of [-1, 0, 1]) pos.push(x, k / SEG, 0); for (let k = 0; k < SEG; k++) for (let j = 0; j < 2; j++) { const a = k * 3 + j; idx.push(a, a + 1, a + 4, a, a + 4, a + 3); }
    const b = pos.length / 3; pos.push(-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = pours.length;
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(pours.flatMap(p => [p.x, p.y, p.z, p.H])), 4)); g.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(pours.flatMap(p => [...p.n, p.w, p.v0])), 4)); g.setAttribute('aH', new THREE.InstancedBufferAttribute(new Float32Array(pours.flatMap((p, i) => [p.th, hs(i, 3)])), 2));
    const m = new THREE.ShaderMaterial({ uniforms: { ...fog(), uT: U.uT, uPour: U.uPour, uAir: U.uAir, uSky: U.uSky }, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 aP, aN; attribute vec2 aH; uniform float uPour; varying vec3 vQ; varying float vK, vS, vL;
        #include <fog_pars_vertex>
        void main() { vK = smoothstep(aH.x, aH.x + 0.25, uPour); float T = sqrt(aP.w / 4.905), v0 = aN.w * (0.6 + 0.6 * vK); vec2 sd = vec2(-aN.y, aN.x); vec3 p = aP.xyz;
          if (position.z < 0.5) { float t = position.y * T; p.xz += aN.xy * v0 * t + sd * position.x * aN.z * (1.0 - 0.45 * position.y) * (0.5 + 0.5 * vK); p.y -= 4.905 * t * t; vL = 4.905 * t * t; }
          else { p.xz += aN.xy * v0 * T + position.xy * (aN.z * 0.7 + 0.16); p.y -= aP.w - 0.02; vL = 0.0; }
          vQ = position; vS = aH.y * 40.0; vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = vK < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uT; uniform vec3 uAir, uSky; varying vec3 vQ; varying float vK, vS, vL;
        #include <fog_pars_fragment>
        ${NOI}
        void main() { float a; vec3 c = uAir * 0.85;
          if (vQ.z < 0.5) { float y = sqrt(vL + 0.02) * 4.0 - uT * 8.0, x = vQ.x * 2.4 + vS;                                 // ropes and beads speeding up as they fall
            float n = vn(vec2(x * 1.7, y * 1.5)) * 0.55 + vn(vec2(x * 4.0 + 5.0, y * 4.3)) * 0.45, br = 0.36 + 0.26 * vQ.y;
            a = smoothstep(br, br + 0.22, n) * (1.0 - vQ.x * vQ.x * 0.8) * 0.5; c = mix(uSky * 0.7, uAir * 1.05, n); }
          else { float r = length(vQ.xy), n = vn(vQ.xy * 5.0 + vec2(vS, uT * 9.0)); a = smoothstep(1.0, 0.2, r) * smoothstep(0.35, 0.75, n) * 0.6; }   // the churn where it lands
          a *= vK; if (a < 0.02) discard; gl_FragColor = vec4(c, a);
          #ifdef USE_FOG
            gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        }` });
    const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 6; me.visible = false; scene.add(me); return me; })();

  // ------------------------------------------------ the downpipes' shoes gushing over the pavement
  const gushes = []; for (const p of CLUT.pipeAll ?? []) { const nx = Math.sin(p.yaw), nz = Math.cos(p.yaw), g0 = groundAt(p.x + nx * 0.3, p.z + nz * 0.3); let L = 0.3;
    for (let s = 0.35; s <= 1.5; s += 0.1) { if (Math.abs(groundAt(p.x + nx * s, p.z + nz * s) - g0) > 0.04) break; L = s; }
    if (L > 0.45) gushes.push({ x: p.x + nx * 0.17, y: g0, z: p.z + nz * 0.17, nx, nz, L: L - 0.17, s: hs(p.x, p.z) }); }
  const gush = (() => { if (!gushes.length) return null;
    const SEG = 7, pos = [], idx = []; for (let k = 0; k <= SEG; k++) for (const x of [-1, 1]) pos.push(x, 0, k / SEG); for (let k = 0; k < SEG; k++) { const a = k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = gushes.length;
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(gushes.flatMap(p => [p.x, p.y, p.z, p.L])), 4)); g.setAttribute('aN', new THREE.InstancedBufferAttribute(new Float32Array(gushes.flatMap(p => [p.nx, p.nz, p.s])), 3));
    const m = new THREE.ShaderMaterial({ uniforms: { ...fog(), uT: U.uT, uFlow: U.uFlow, uAir: U.uAir, uSky: U.uSky }, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
      vertexShader: `attribute vec4 aP; attribute vec3 aN; uniform float uFlow; varying vec2 vQ; varying float vS, vL;
        #include <fog_pars_vertex>
        void main() { float s = position.z, L = aP.w, d = s * L, w = mix(0.045, 0.1 + 0.22 * uFlow, smoothstep(0.0, 0.7, s)); vec3 p = aP.xyz; p.xz += aN.xy * d + vec2(-aN.y, aN.x) * position.x * w;
          p.y += 0.013 + 0.075 * max(0.0, 1.0 - d * d / (0.02 + 0.05 * uFlow));                                                 // out of the shoe in a short arc, then flat over the stone
          vQ = vec2(position.x, d); vS = aN.z * 30.0; vL = L; vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uT, uFlow; uniform vec3 uAir, uSky; varying vec2 vQ; varying float vS, vL;
        #include <fog_pars_fragment>
        ${NOI}
        void main() { float run = uT * (0.8 + 1.1 * uFlow), n = vn(vec2(vQ.x * 2.2 + vS, (vQ.y - run) * 6.0)) * 0.6 + vn(vec2(vQ.x * 5.0, (vQ.y - run * 1.2) * 15.0) + vS) * 0.4;
          float e = smoothstep(1.0, 0.55, abs(vQ.x) + (n - 0.5) * 0.5) * (1.0 - smoothstep(0.55, 1.0, vQ.y / vL + (1.0 - uFlow) * 0.6)) * smoothstep(0.02, 0.2, uFlow); if (e < 0.02) discard;
          float w = smoothstep(0.5, 0.78, n) * (1.0 - 0.6 * vQ.y / vL); vec3 c = uSky * 0.16 + uAir * 0.42 * w; gl_FragColor = vec4(c * e, e * (0.42 + 0.3 * w));
          ${FOGF}
        }` });
    const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.renderOrder = 4; me.visible = false; scene.add(me); return me; })();

  // ------------------------------------------------ your steps in the water
  const NE = 6, ND = 16, EV = Array.from({ length: NE }, () => new THREE.Vector4(0, -999, 0, -99)), EK = Array.from({ length: NE }, () => new THREE.Vector3(0, 0, 0));
  const spray = (() => { const id = new Float32Array(NE * ND * 3), pp = new Float32Array(NE * ND * 3); for (let i = 0; i < NE * ND; i++) id.set([Math.floor(i / ND), hs(i, 1), hs(i, 2)], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pp, 3)); g.setAttribute('aI', new THREE.BufferAttribute(id, 3));
    const m = new THREE.ShaderMaterial({ uniforms: { uT: U.uT, uEv: { value: EV }, uEk: { value: EK }, uAir: U.uAir, uHalfH: { value: 450 } }, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aI; uniform float uT, uHalfH; uniform vec4 uEv[${NE}]; uniform vec3 uEk[${NE}]; varying float vA;
        void main() { int k = int(aI.x + 0.5); vec4 E = uEv[0]; vec3 K = uEk[0]; for (int i = 1; i < ${NE}; i++) if (i == k) { E = uEv[i]; K = uEk[i]; }
          float t = uT - E.w, a = aI.y * 6.2832, v = (0.5 + 0.9 * aI.z) * K.z, up = (0.9 + 1.5 * fract(aI.y * 7.3)) * K.z; vec3 p = E.xyz + vec3((cos(a) * v + K.x * 0.35) * t, up * t - 4.905 * t * t, (sin(a) * v + K.y * 0.35) * t);
          vA = t > 0.0 && t < 0.6 && p.y > E.y - 0.02 ? 0.85 * (1.0 - t * 1.4) : 0.0; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; gl_PointSize = clamp(uHalfH * 0.022 * (0.6 + aI.z) / -mv.z, 1.0, 5.0); }`,
      fragmentShader: `uniform vec3 uAir; varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; if (dot(c, c) > 0.25) discard; gl_FragColor = vec4(uAir, vA); }` });
    const me = new THREE.Points(g, m); me.frustumCulled = false; me.renderOrder = 8; me.visible = false; scene.add(me); return me; })();
  const S = { x: 1e9, z: 0, d: 0, foot: 1, k: 0, last: null, n: 0 };
  // how deep the water is under a foot: 0 dry .. 1
  function depthAt(x, z, y) {
    const L = WU.uPudL.value; let v = 0;
    if (L > 0.02 && LS.at(x, z, y < -1 ? 2 : 1) > 0.5) v = Math.max(0, Math.min(1, (LS.at(x, z) - (1 - 0.62 * L)) * 8));
    for (const p of PUD?.pools ?? []) { const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) + Math.abs(dz) > 3 || Math.abs(y - p.y) > 0.6) continue; const c = Math.cos(p.yaw), s = Math.sin(p.yaw), a = (dx * c - dz * s) / p.W, b = (dx * s + dz * c) / p.L; if (Math.hypot(a, b) < PUD.shore) v = Math.max(v, 0.8); }
    if (U.uFlow.value > 0.15 && y > -1) for (const r of runs) { const dx = x - r.x, dz = z - r.z, al = dx * r.dx + dz * r.dz; if (al > -0.2 && al < r.L && Math.abs(dx * r.dz - dz * r.dx) < 0.2) { v = Math.max(v, 0.55 * U.uFlow.value); break; } }
    return v; }
  function step(x, y, z, vx, vz, k) { const i = S.k = (S.k + 1) % NE, t = U.uT.value; EV[i].set(x, y + 0.015, z, t); EK[i].set(vx, vz, k); WU.uStep.value[i].set(x, z, t, k); S.last = { x, z, t, k }; S.n++; }
  function feet(dt, pos, grounded) {
    const dx = pos.x - S.x, dz = pos.z - S.z, d = Math.hypot(dx, dz); if (d > 1.5) { S.x = pos.x; S.z = pos.z; S.d = 0; return; } if (d < 1e-5) return;
    S.d += d; const sp = d / Math.max(dt, 1e-3); S.x = pos.x; S.z = pos.z;
    if (!grounded || S.d < (sp > 4 ? 1.05 : 0.72)) return; S.d = 0; S.foot = -S.foot;
    const ux = dx / d, uz = dz / d, fx = pos.x + ux * 0.18 - uz * 0.1 * S.foot, fz = pos.z + uz * 0.18 + ux * 0.1 * S.foot, w = depthAt(fx, fz, pos.y); if (w > 0.03) step(fx, pos.y, fz, ux * sp, uz * sp, (0.3 + 0.7 * w) * Math.min(1.5, 0.45 + 0.21 * sp)); }
  function update(dt, s) {                 // s: { I, runoff, pud, sky, air, pos, grounded, wet, halfH }
    U.uFlow.value = s.runoff; U.uPour.value = Math.max(0, (s.I - 0.34) / 0.66) * 1.2; U.uSky.value.copy(s.sky); U.uAir.value.copy(s.air); WU.uPudL.value = s.pud;
    streams.visible = s.runoff > 0.03; spill.visible = U.uPour.value > 0.03; if (gush) gush.visible = s.runoff > 0.04;
    if (s.pos) feet(dt, s.pos, s.grounded); spray.visible = U.uT.value - (S.last?.t ?? -9) < 1; spray.material.uniforms.uHalfH.value = s.halfH ?? 450; }
  return { market: up => { spill.geometry.instanceCount = up ? pours.length : nRoof; }, LS, runs, pours, gushes, streams, spill, gush, spray, depthAt, update, S, U, step };
}
