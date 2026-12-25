// Cendrevoir: the way the rain takes to the canal, during a shower and for an hour or two after it.
// - The network (pure, tested): every half metre of open paving looks for its cheapest way down to a drain grate. Gutters
//   and the worn hollows are cheap, the crown of a street, a pavement or a climb dear, houses, trees and benches closed.
//   Followed back up, these ways make a real little river system: threads join into rills, rills into the gutters. Each
//   carries the rain of the ground above it, and what the downpipes bring from the roofs.
// - Drawn as one mesh of ribbons that lie on whatever they cross (over the pavement, down the kerb, along the gutter).
//   At low water it only fills the joints between the setts, higher up it covers them. When the rain stops, the small
//   threads run dry first and the gutters last; the stone they ran over stays dark longest.
// - The drains lead to the canal: iron outfalls in the wharf walls run hard in a downpour and dribble long after.
const hs = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
const vn = (x, z) => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hs(i, j) * (1 - u) + hs(i + 1, j) * u) * (1 - v) + (hs(i, j + 1) * (1 - u) + hs(i + 1, j + 1) * u) * v; };
export const ROOF_M2 = 32;                                    // the piece of roof one downpipe drains
const THREAD = 24, FULL = 420;                                // m2 of rain that make a visible thread, and a full gutter
export const share = Q => Math.max(0, Math.min(1, Math.log(Q / THREAD) / Math.log(FULL / THREAD)));

// LS: runoff.mjs lowSpots (its grid and its idea of where the paving is low); runs: its gutters beside the grates.
// Returns { paths: [{ p: [[x, z, d metres to the drain, Q m2]...], pipe }], Q (Float32Array on the LS grid), to (next cell) }
export function network(P, S, plots, grates, pipes, runs, LS, solid = []) {
  const { W, H, X0, Z0, C } = LS, N = W * H, cost = new Float32Array(N), kind = new Uint8Array(N), CN = P.CANAL;      // kind 0 closed, 1 paving, 2 pavement
  const cell = (x, z) => { const i = Math.floor((x - X0) / C), j = Math.floor((z - Z0) / C); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
  const over = (x0, z0, x1, z1, fn) => { for (let j = Math.max(0, Math.floor((z0 - Z0) / C)); j <= Math.min(H - 1, Math.floor((z1 - Z0) / C)); j++) for (let i = Math.max(0, Math.floor((x0 - X0) / C)); i <= Math.min(W - 1, Math.floor((x1 - X0) / C)); i++) fn(j * W + i, X0 + (i + 0.5) * C, Z0 + (j + 0.5) * C); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C; if (Math.abs(z) < CN.wharf + 0.55) continue;
    const gi = Math.floor((x - S.x0) / S.C), gj = Math.floor((z - S.z0) / S.C); if (gi < 0 || gj < 0 || gi >= S.NX || gj >= S.NZ) continue;
    const sv = S.g[gj * S.NX + gi]; if (sv === 1 || sv === 2 || sv === 6) { const k = j * W + i; kind[k] = 1; cost[k] = 1.15 - 0.75 * LS.data[k * 4] / 255 + 0.9 * vn(x / 1.7 + 31, z / 1.7) ** 2; } }
  { const full = new Uint8Array(N), keep = new Uint8Array(N);                                                             // the half metre of paving that runs on under the house walls is no way for water
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; let n = 0; if (kind[k]) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (kind[k + a + b * W]) n++; if (n === 9) full[k] = 1; }
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (full[k]) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) keep[k + a + b * W] = 1; }
    for (let k = 0; k < N; k++) if (!keep[k]) kind[k] = 0; }
  for (const w of P.WAYS) { if (w.kind === 'path' || w.kind === 'passage') continue;                                       // a street is crowned: dear in the middle, cheap at its edges
    for (let s = 0; s + 1 < w.pts.length; s++) { const [ax, az] = w.pts[s], [bx, bz] = w.pts[s + 1], r = w.w / 2, L2 = (bx - ax) ** 2 + (bz - az) ** 2;
      over(Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r, (k, x, z) => { if (!kind[k]) return; const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / L2)), d = Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z); if (d < r) cost[k] += 0.5 * (1 - d / r); }); } }
  for (const p of plots) { const e = Math.abs(p.ux) * p.hw + Math.abs(p.uz) * p.hd, g = Math.abs(p.uz) * p.hw + Math.abs(p.ux) * p.hd, q = Math.max(0.25, p.pave || 0) + 0.3;
    over(p.cx - e - q, p.cz - g - q, p.cx + e + q, p.cz + g + q, (k, x, z) => { if (P.inObb(p, x, z, 0.12)) { if (!(p.under > 0)) kind[k] = 0; } else if (kind[k] === 1 && p.pave > 0 && P.inObb(p, x, z, p.pave)) { kind[k] = 2; cost[k] = 2.6; } }); }
  for (const [x, z, r] of solid) over(x - r, z - r, x + r, z + r, (k, a, b) => { if (Math.hypot(a - x, b - z) < r) kind[k] = 0; });
  const line = new Map(); runs.forEach((r, n) => { for (let s = 0; s <= r.L; s += 0.25) { const k = cell(r.x + r.dx * s, r.z + r.dz * s); if (k >= 0 && kind[k]) { cost[k] = 0.16; line.set(k, n); } } });
  // Dijkstra outward from the drains
  const dist = new Float32Array(N).fill(1e9), to = new Int32Array(N).fill(-1), len = new Float32Array(N), done = new Uint8Array(N), order = [], hk = [], hv = [];
  const push = (v, k) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
  const pop = () => { const r = hk[0], k = hk.pop(), v = hv.pop(), n = hk.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hv[c + 1] < hv[c]) c++; if (hv[c] >= v) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = k; hv[i] = v; } return r; };
  const mouth = new Map(); for (const g of grates) { const k = cell(g.x, g.z); if (k < 0) continue; if (!kind[k]) { kind[k] = 1; } dist[k] = 0; mouth.set(k, g); push(0, k); }
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], yAt = new Float32Array(N).fill(NaN), Y = k => Number.isNaN(yAt[k]) ? (yAt[k] = P.terrainY(X0 + (k % W + 0.5) * C, Z0 + (Math.floor(k / W) + 0.5) * C)) : yAt[k];
  while (hk.length) { const k = pop(); if (done[k]) continue; done[k] = 1; order.push(k); const i = k % W, j = (k - i) / W;
    for (const [a, b] of NB) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const m = jj * W + ii; if (!kind[m] || done[m]) continue; if (a && b && (!kind[k + a] || !kind[k + b * W])) continue;
      const L = a && b ? 0.7071 : 0.5, up = Y(k) - Y(m); if (up > 0.02) continue;                                             // water never climbs
      const v = dist[k] + L * (cost[k] + cost[m]) * 0.5 + (kind[k] === 2 && kind[m] === 1 ? 6 : 0); if (v < dist[m]) { dist[m] = v; to[m] = k; len[m] = len[k] + L; push(v, m); } } }
  // the rain each cell passes on
  const Q = new Float32Array(N), led = new Uint8Array(N); for (const k of order) Q[k] = LS.data[k * 4 + 1] / 255 * C * C;
  let lost = 0; const heads = []; for (const p of pipes) { const nx = Math.sin(p.yaw), nz = Math.cos(p.yaw); let k = -1; for (const o of [0.35, 0.6, 0.9, 1.3]) { const q = cell(p.x + nx * o, p.z + nz * o); if (q >= 0 && done[q]) { k = q; break; } } if (k < 0) { lost++; continue; } Q[k] += ROOF_M2; led[k] = 1; heads.push([k, p]); }
  for (let n = order.length - 1; n >= 0; n--) { const k = order[n]; if (to[k] >= 0) Q[to[k]] += Q[k]; }
  // threads: from every spring down to the drain or to where they meet one already drawn, the longest first
  const fed = new Uint8Array(N); for (const k of order) if (Q[k] >= THREAD && to[k] >= 0) fed[to[k]] = 1;
  const first = order.filter(k => Q[k] >= THREAD && !fed[k]).map(k => [k, heads.find(h => h[0] === k)?.[1]]); for (const h of heads) if (fed[h[0]]) first.push([h[0], h[1], 1]);
  first.sort((a, b) => len[b[0]] - len[a[0]]);
  const drawn = new Uint8Array(N), paths = [], at = k => { const i = k % W, j = (k - i) / W; let x = X0 + (i + 0.5) * C, z = Z0 + (j + 0.5) * C; if (mouth.has(k)) return [mouth.get(k).x, mouth.get(k).z];
    if (line.has(k)) { const r = runs[line.get(k)], s = (x - r.x) * r.dx + (z - r.z) * r.dz, w = Math.sin(s * 1.3 + r.x) * 0.035; return [r.x + r.dx * s - r.dz * w, r.z + r.dz * s + r.dx * w]; }
    return [x + (hs(i, j) - 0.5) * 0.34, z + (hs(j, i + 7) - 0.5) * 0.34]; };
  for (const [k0, pipe] of first) { if (drawn[k0] && !pipe) continue; let p = []; if (pipe) p.push([pipe.x + Math.sin(pipe.yaw) * 0.12, pipe.z + Math.cos(pipe.yaw) * 0.12, len[k0] + 0.35, ROOF_M2]);
    for (let k = k0; k >= 0; k = to[k]) { const [x, z] = at(k); p.push([x, z, len[k], Q[k]]); if (drawn[k]) break; drawn[k] = 1; }
    if (p.length < 3 || !pipe && p[0][2] - p[p.length - 1][2] < 1.6) continue;
    for (let it = 0; it < 2; it++) { const o = [p[0]]; for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i + 1]; if (i > 0) o.push(a.map((v, c) => v * 0.75 + b[c] * 0.25)); if (i + 2 < p.length) o.push(a.map((v, c) => v * 0.25 + b[c] * 0.75)); } o.push(p[p.length - 1]); p = o; }
    const o = [p[0]]; for (let i = 1; i < p.length; i++) { const a = o[o.length - 1], b = p[i]; if (i === p.length - 1 || Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.27) o.push(b); }      // no more corners than it needs
    paths.push({ p: o, pipe }); }
  return { paths, Q, to, len, done, kind, cell, lost, C, W, X0, Z0, reached: order.length };
}
// where the drains come out: an iron pipe in the wharf's face for each pair of quay grates, clear of bridges, stairs' feet, the lavoir and the lock
export function outfalls(P, grates) {
  const CN = P.CANAL, LV = P.FEATURES.find(f => f.kind === 'lavoir'), out = [];
  for (const g of grates) { if (Math.abs(g.z) > CN.wharf + 14) continue; const sd = Math.sign(g.z); let x = g.x + 0.8;
    for (let n = 0; n < 12; n++) { if (!P.BRIDGES.some(b => Math.abs(b.x - x) < b.w / 2 + 0.8) && !(LV && LV.side === sd && Math.abs(LV.x - x) < LV.w / 2 + 1)) break; x += 1; }
    if (x < CN.wharfX[0] + 2 || x > CN.wharfX[1] - 2 || out.some(o => o.sd === sd && Math.abs(o.x - x) < 6)) continue;
    out.push({ x, z: sd * CN.water, sd, y: CN.yWharf - 0.3, s: hs(g.x, g.z) }); }
  return out;
}

export function makeWaterways(THREE, o) {
  const { scene, P, T, grates, pipes, runs, LS, WU, water, setts, fall, lite } = o;
  const solid = [...(P.TREES ?? []).map(t => [t.p[0], t.p[1], 0.5]), ...(P.LAMPS ?? []).filter(l => l.kind !== 'console').map(l => [l.p[0], l.p[1], 0.4]),
    ...(P.FEATURES ?? []).filter(f => f.x !== undefined && f.kind !== 'lavoir' && f.kind !== 'boules').map(f => [f.x, f.z, (f.r ?? f.a ?? (f.w ?? 1) * 0.6) + 0.45])];
  for (const f of P.FEATURES ?? []) if (f.kind === 'boules') for (let x = -f.w / 2; x <= f.w / 2; x += 1) for (const z of [-f.d / 2 + 0.6, 0, f.d / 2 - 0.6]) solid.push([f.x + x, f.z + z, 1.05]);
  const N = network(P, T.surf, T.plots ?? P.plots(), grates, pipes, runs, LS, solid);
  const walks = (T.plots ?? P.plots()).filter(p => p.pave > 0), up = (x, z) => { const k = N.cell(x, z); if (k < 0 || N.kind[k] !== 2 && N.kind[k + 1] !== 2 && N.kind[k - 1] !== 2 && N.kind[k + N.W] !== 2 && N.kind[k - N.W] !== 2) return 0; return walks.some(p => P.inObb(p, x, z, p.pave) && !P.inObb(p, x, z, -0.05)) ? 0.12 : 0; };
  const pos = [], aF = [], idx = []; let metres = 0;
  for (const { p, pipe } of N.paths) { const v = []; let h0 = null, a = null; const sd = hs(p[0][0], p[0][1]) * 60;
    for (const b of p) { const h = up(b[0], b[1]); if (a && h !== h0) { let lo = 0, hi = 1; for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (up(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m) === h0) lo = m; else hi = m; }      // over the kerb: down its face
          const m = a.map((q, c) => q + (b[c] - q) * hi); v.push([...m, h0], [...m, h]); } v.push([...b, h]); a = b; h0 = h; }
    metres += p[0][2] - p[p.length - 1][2]; const base = pos.length / 3, n = v.length;
    for (let i = 0; i < n; i++) { let f = i, g = i; while (f > 0 && Math.hypot(v[f][0] - v[i][0], v[f][1] - v[i][1]) < 0.05) f--; while (g < n - 1 && Math.hypot(v[g][0] - v[i][0], v[g][1] - v[i][1]) < 0.05) g++;
      let dx = v[g][0] - v[f][0], dz = v[g][1] - v[f][1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const q = share(Math.max(v[i][3], pipe && i < 3 ? ROOF_M2 : 0)), w = 0.12 + 0.5 * q, y = P.terrainY(v[i][0], v[i][1]) + v[i][4] + 0.012 + 0.003 * q;
      const kerb = v[i][4] !== (v[i + 1]?.[4] ?? v[i][4]) ? 0 : v[i][4] !== (v[i - 1]?.[4] ?? v[i][4]) ? 0.012 : 0;                                          // the fall down the kerb stands a finger clear of it
      for (const e of [-1, 1]) { pos.push(v[i][0] + dx * kerb - dz * w * e, y, v[i][1] + dz * kerb + dx * w * e); aF.push(v[i][2], w * e, q, sd + (e > 0 ? 0 : 0)); } }
    for (let i = 0; i + 1 < n; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
  const U = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uFlow: { value: 0 }, uSeep: { value: 0 }, uPh: { value: 0 }, uSky: { value: new THREE.Color() }, uSun: water.uSun, uSunCol: water.uSunCol, uSet: { value: setts.map }, uPud: WU.uPud, uPudL: WU.uPudL, uTerB: WU.uTerB, uLmp: WU.uLmp, uLmpK: WU.uLmpK };
  const NOI = `float hh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hh(i), hh(i + vec2(1.0, 0.0)), f.x), mix(hh(i + vec2(0.0, 1.0)), hh(i + vec2(1.0, 1.0)), f.x), f.y); }`;
  const FOGF = '#ifdef USE_FOG\n gl_FragColor *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);\n #endif';
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 4)); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
    vertexShader: `attribute vec4 aF; varying vec4 vF; varying vec3 vW;
      #include <fog_pars_vertex>
      void main() { vF = aF; vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uFlow, uSeep, uPh, uLmpK; uniform vec3 uSky, uSun, uSunCol, uLmp[8]; uniform sampler2D uSet, uPud; uniform float uPudL; uniform vec4 uTerB; varying vec4 vF; varying vec3 vW;
      #include <fog_pars_fragment>
      ${NOI}
      void main() {
        float s = vF.x, q = vF.z, a = 1.0 - q, G = 0.12 + 0.5 * q;                                             // metres to the drain; how much of the town's rain comes this way; half the ribbon
        float f = max(smoothstep(a * 0.7, a * 0.7 + 0.32, uFlow * 1.08), 0.42 * smoothstep(a * 0.8 + 0.03, a * 0.8 + 0.3, uSeep));   // running: with the rain, then what still seeps out of the joints, the small threads dry first
        float full = 0.07 + 0.36 * q, hw = full * (0.4 + 0.6 * f) * (0.75 + 0.5 * vn(vec2(s * 1.1, vF.w)));
        float mid = (vn(vec2(s * 0.8, vF.w + 7.0)) - 0.5) * 2.0 * max(G - full * 1.1, 0.0) * 0.8, l = vF.y - mid;    // it wanders between the stones
        vec3 st = texture2D(uSet, vec2(vW.x, vW.z) * 0.5).rgb; float lum = dot(st, vec3(0.3, 0.5, 0.2));
        float stone = smoothstep(0.05, 0.3, lum) * 0.8 + 0.2 * vn(vW.xz * 6.0);                                // 0 in a joint .. 1 on a sett's crown
        float e = l / hw, lvl = (1.0 - e * e) * (0.32 + 0.95 * f) * step(0.004, f), wat = smoothstep(0.0, 0.16, lvl - stone * 0.62) * smoothstep(0.0, 0.12, f) * smoothstep(0.1, 0.34, s);                                                                     // gone between the bars of the grate
        float et = abs(l) / (full * 1.25 + 0.05), wet = (1.0 - smoothstep(0.55, 1.0, et + (vn(vW.xz * 9.0) - 0.5) * 0.4)) * smoothstep(0.0, 0.22, uSeep) * 0.34 * smoothstep(0.0, 1.6, s);   // the dark way it leaves
        if (uPudL > 0.02) { float th = 1.0 - 0.62 * uPudL, in_ = smoothstep(th - 0.05, th + 0.03, texture2D(uPud, (vW.xz - uTerB.xy) * uTerB.zw).r); wat *= 1.0 - in_; wet *= 1.0 - in_; }          // it runs into the puddles and is lost there
        if (wat < 0.02 && wet < 0.02) discard;
        vec3 V = cameraPosition - vW; float D = length(V); V /= D; float near = 1.0 - smoothstep(5.0, 16.0, D);
        vec2 u = vec2(s + uPh, l); float n1 = vn(u * vec2(6.0, 13.0) + vF.w), n2 = vn(vec2(s + uPh * 1.35, l) * vec2(13.0, 30.0) + vF.w), amp = (0.35 + 0.65 * f) * (0.12 + 0.88 * near);
        vec3 N = normalize(vec3((n1 - 0.5) * 0.5 * amp + (n2 - 0.5) * 0.35 * amp, 1.0, (n2 - 0.5) * 0.5 * amp)), R = reflect(-V, N); float c = max(dot(V, N), 0.0), fr = 0.03 + 0.97 * pow(1.0 - c, 5.0);
        vec3 col = mix(uSky * 0.17, uSky, smoothstep(0.2, 0.75, R.y)) * min(fr * 1.4, 0.55);           // low rays meet the houses across the way
        col += uSky * smoothstep(0.62, 0.82, n1 * 0.55 + n2 * 0.45) * 0.1 * near * f;                          // the bright threads where it runs quick
        col += uSunCol * pow(max(dot(R, normalize(uSun)), 0.0), 220.0) * step(0.02, uSun.y) * 1.6;
        if (uLmpK > 0.01) { float S = 0.0; for (int i = 0; i < 8; i++) { vec3 d = uLmp[i] - vW; float dd = dot(d, d); S += pow(max(dot(R, d / sqrt(dd)), 0.0), 160.0) / (1.0 + dd * 0.006); } col += vec3(1.0, 0.72, 0.42) * S * 2.2 * uLmpK * (0.25 + 0.75 * fr); }
        gl_FragColor = vec4(col * wat, max(wat * (0.5 + 0.25 * fr), wet) * (1.0 - 0.35 * min(uLmpK, 1.0)));
        ${FOGF}
      }` });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'waterways'; mesh.renderOrder = 3; mesh.visible = false; scene.add(mesh);

  // ------------------------------------------------ the outfalls in the wharf walls
  const outs = outfalls(P, grates), m4 = new THREE.Matrix4(), iron = o.iron;
  const pg = new THREE.CylinderGeometry(0.1, 0.1, 0.34, 10, 1, true).rotateX(Math.PI / 2), rim = new THREE.TorusGeometry(0.1, 0.018, 5, 12), cap = new THREE.CircleGeometry(0.1, 10);
  const parts = [[pg, 0, 0x3c3833], [rim, 0.17, 0x4a453e], [rim, 0.02, 0x4a453e], [cap, 0.03, 0x080808]].map(([g, z, c]) => { const im = new THREE.InstancedMesh(g, iron(c), outs.length); outs.forEach((q, i) => im.setMatrixAt(i, m4.makeRotationY(q.sd > 0 ? Math.PI : 0).setPosition(q.x, q.y, q.z - q.sd * z))); im.instanceMatrix.needsUpdate = true; im.name = 'outfall'; im.userData.near = 60; scene.add(im); return im; });
  const drop = P.CANAL.yWharf - 0.3 - P.CANAL.yWater, UO = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uK: { value: 0 }, uT: WU.uRT, uSky: U.uSky };
  const jet = (() => { const p = [], ix = [], SEG = 8; for (let k = 0; k <= SEG; k++) for (const a of [-1, 0, 1]) p.push(a, k / SEG, 0); for (let k = 0; k < SEG; k++) for (let j = 0; j < 2; j++) { const a = k * 3 + j; ix.push(a, a + 1, a + 4, a, a + 4, a + 3); }
    const b = p.length / 3; p.push(-1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1); ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.instanceCount = outs.length; g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(outs.flatMap(q => [q.x, q.z - q.sd * 0.17, -q.sd, q.s])), 4));
    const m = new THREE.ShaderMaterial({ uniforms: UO, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, forceSinglePass: true,
      vertexShader: `attribute vec4 aO; uniform float uK; varying vec3 vQ; varying float vK, vS;
        #include <fog_pars_vertex>
        void main() { vK = clamp(uK * (0.7 + 0.6 * aO.w), 0.0, 1.0); vQ = position; vS = aO.w * 40.0; float H = ${drop.toFixed(3)}, r = mix(0.012, 0.075, vK), v0 = 0.25 + 1.1 * vK, T = sqrt((H - 0.07) / 4.905); vec3 p = vec3(aO.x, ${(P.CANAL.yWharf - 0.3).toFixed(3)} - 0.07, aO.y);
          if (position.z < 0.5) { float t = position.y * T; p += vec3(position.x * r * (1.0 - 0.3 * position.y), -4.905 * t * t + (1.0 - position.x * position.x) * r * 0.5 * (1.0 - position.y), aO.z * (v0 * t + (1.0 - position.x * position.x) * r)); }
          else { p.z += aO.z * v0 * T; p.xz += position.xy * (0.1 + 0.24 * vK); p.y = ${(P.CANAL.yWater + 0.03).toFixed(3)}; }
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uT; uniform vec3 uSky; varying vec3 vQ; varying float vK, vS;
        #include <fog_pars_fragment>
        ${NOI}
        void main() { float al; vec3 c;
          if (vQ.z < 0.5) { float n = vn(vec2(vQ.x * 2.0 + vS, sqrt(vQ.y + 0.05) * 5.0 - uT * 5.0)), bead = mix(smoothstep(0.35, 0.6, vn(vec2(vS, sqrt(vQ.y + 0.02) * 7.0 - uT * 6.0))), 1.0, smoothstep(0.08, 0.3, vK));   // a dribble falls in beads, a full pipe in one rope
            al = (0.4 + 0.4 * n) * bead * (1.0 - 0.5 * vQ.x * vQ.x); c = uSky * (0.35 + 0.6 * smoothstep(0.5, 0.8, n)); }
          else { float r = length(vQ.xy), n = vn(vQ.xy * 4.0 + vec2(vS, uT * 6.0)); al = smoothstep(1.0, 0.25, r) * smoothstep(0.4, 0.75, n) * (0.15 + 0.5 * vK); c = uSky * 0.85; }
          if (al < 0.02) discard; gl_FragColor = vec4(c, al);
          #ifdef USE_FOG
            gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        }` });
    const me = new THREE.Mesh(g, m); me.name = 'outfall water'; me.frustumCulled = false; me.renderOrder = 6; me.visible = false; scene.add(me); return me; })();

  // how deep a thread runs under a foot, 0..1
  const act = q => { const a = 1 - q, sm = (x, y, v) => { const t = Math.max(0, Math.min(1, (v - x) / (y - x))); return t * t * (3 - 2 * t); }; return Math.max(sm(a * 0.7, a * 0.7 + 0.32, U.uFlow.value * 1.08), 0.42 * sm(a * 0.8 + 0.03, a * 0.8 + 0.3, U.uSeep.value)); };
  const at = (x, z) => { const k = N.cell(x, z); return k < 0 || N.Q[k] < THREAD ? 0 : act(share(N.Q[k])) * (0.25 + 0.75 * share(N.Q[k])); };
  let next = 0;
  function update(dt, s) {                 // s: { flow, wet, frozen, sky, pos }
    U.uFlow.value = s.flow; U.uSeep.value = s.frozen ? 0 : s.wet; U.uPh.value = (U.uPh.value + dt * (0.3 + 0.55 * s.flow)) % 4096; U.uSky.value.copy(s.sky);
    mesh.visible = s.flow > 0.02 || U.uSeep.value > 0.01; const k = Math.max(s.flow, 0.26 * Math.max(0, U.uSeep.value - 0.12)); UO.uK.value = k; jet.visible = k > 0.01 && s.pos && Math.abs(s.pos.z) < 60;
    if (jet.visible && fall && (next -= dt) < 0) { next = 0.16; let b = null, d = 196; for (const q of outs) { const e = (q.x - s.pos.x) ** 2 + (q.z - s.pos.z) ** 2; if (e < d) { d = e; b = q; } } if (b) fall(b.x + (Math.random() - 0.5) * 0.1, b.z - b.sd * (0.3 + 0.4 * k), 0.12 + 0.1 * k, 0.006 + 0.02 * k); } }
  return { N, mesh, outs, parts, jet, U, UO, at, update, metres, tris: idx.length / 3 };
}
