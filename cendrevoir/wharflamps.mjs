// Cendrevoir: the lamps down on the wharves. The town's lanterns stand up on the quays, so by night the wharves, the stairs' feet
// and above all the bridges' wharf arches were black holes. Cast-iron bulkhead lamps (a round opal glass behind a guard, fed by a
// conduit down the wall) hang where someone needs to see: at every stair foot, by the two wharf doors, in the lavoir, over the
// west gate's passage, and one at the crown of each wharf arch. They light at dusk with the street's: a pool on the setts and a
// glow on the wall (one mesh, worked out per pixel from the lamp's place), a small halo; nightlights.mjs gives the nearest their
// real light and the canal their image.
export function makeWharfLamps(THREE, scene, P, U) {
  const L = P.WHARF_LAMPS, C = P.CANAL, iron = new THREE.MeshLambertMaterial({ vertexColors: true }), glass = new THREE.MeshBasicMaterial({ color: 0x4a4740 });
  const pos = [], nor = [], col = [], gp = [], IR = [0.075, 0.08, 0.075], ZN = [0.2, 0.205, 0.2];
  // the lamp's own frame: n out of the wall (or down from the vault), a and b across it
  const frame = l => { const n = l.n, a = n[1] ? [1, 0, 0] : [n[2], 0, -n[0]], b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]]; return (u, v, w) => [0, 1, 2].map(k => l.p[k] + a[k] * u + b[k] * v + n[k] * w); };
  const tri = (a, b, c, m, cl) => { const e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), q = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], out = q[0] * (a[0] - m[0]) + q[1] * (a[1] - m[1]) + q[2] * (a[2] - m[2]) >= 0, s = Math.hypot(...q) || 1, T = out ? [a, b, c] : [a, c, b];
    if (!cl) { for (const v of T) gp.push(...v); return; } for (const v of T) { pos.push(...v); nor.push(...q.map(x => (out ? x : -x) / s)); col.push(...cl); } };
  const ring = (F, r0, w0, r1, w1, m, cl, n = 10) => { for (let k = 0; k < n; k++) { const t = 6.28319 * k / n, s = 6.28319 * (k + 1) / n, p = (r, w, h) => F(r * Math.cos(h), r * Math.sin(h), w), A = p(r0, w0, t), B = p(r0, w0, s), D = p(r1, w1, s), E = p(r1, w1, t); if (r0 > 1e-4) tri(A, B, D, m, cl); if (r1 > 1e-4) tri(A, D, E, m, cl); } };
  const bar = (a, b, r, cl) => { const d = b.map((v, k) => v - a[k]), i = Math.abs(d[1]) > Math.abs(d[0]) + Math.abs(d[2]) ? 1 : Math.abs(d[0]) > Math.abs(d[2]) ? 0 : 2, [j, k] = [0, 1, 2].filter(q => q !== i), o = (c, x, y) => { const q = [...c]; q[j] += x * r; q[k] += y * r; return q; }, m = a.map((v, q) => (v + b[q]) / 2), K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let q = 0; q < 4; q++) { const [x, y] = K[q], [X, Y] = K[(q + 1) % 4], A = o(a, x, y), B = o(a, X, Y), D = o(b, X, Y), E = o(b, x, y); tri(A, B, D, m, cl); tri(A, D, E, m, cl); } };
  for (const l of L) { const F = frame(l), m = F(0, 0, 0.03);
    ring(F, 0.15, 0, 0.15, 0.045, m, IR); ring(F, 0.15, 0.045, 0.125, 0.06, m, IR.map(v => v * 1.5)); ring(F, 0.125, 0.06, 0.112, 0.06, F(0, 0, 0), IR);
    ring(F, 0.112, 0.055, 0.09, 0.1, m); ring(F, 0.09, 0.1, 0.045, 0.125, m); ring(F, 0.045, 0.125, 0, 0.13, m);                       // the opal glass
    for (const q of [-0.05, 0.05]) { const pts = [[-0.118, 0.058], [-0.085, 0.118], [0, 0.146], [0.085, 0.118], [0.118, 0.058]]; for (let k = 0; k < 4; k++) bar(F(pts[k][0], q, pts[k][1]), F(pts[k + 1][0], q, pts[k + 1][1]), 0.005, IR); }   // its guard
    if (l.top != null) { const c = (u, y) => { const q = F(u, 0, 0.014); q[1] = y; return q; }; bar(c(0, l.p[1] + 0.14), c(0, l.top), 0.011, ZN); for (let y = l.p[1] + 0.3; y < l.top; y += 0.45) bar(c(-0.03, y), c(0.03, y), 0.014, ZN.map(v => v * 0.8)); }   // the conduit, up to the cordon
    if (l.run) bar([l.p[0], l.p[1] - 0.012, l.p[2]], [l.run, l.p[1] - 0.012, l.p[2]], 0.011, ZN); }                                      // along the crown of the vault to its mouth
  const geo = (p, n, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (n) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); if (c) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const body = new THREE.Mesh(geo(pos, nor, col), iron), lens = new THREE.Mesh(geo(gp), glass); body.name = 'wharf lamps'; body.receiveShadow = true; scene.add(body, lens);
  // ---- the light they lay down: the wharf under each, and the wall (or, in an arch, the pier walls) behind it
  const lp = [], ln = [], la = [], quad = (a, b, c, d, n, q) => { for (const v of [a, b, c, a, c, d]) { lp.push(...v); ln.push(...n); la.push(...q); } };
  for (const l of L) { const o = l.n[1] ? 0.12 : 0.42, q = [l.p[0] + l.n[0] * o, l.p[1] + l.n[1] * o, l.p[2] + l.n[2] * o], [x, , z] = q, y = C.yWharf + 0.03;
    if (l.n[0]) { const s = Math.sign(z); quad([x, y, s * C.water], [x + 4.5, y, s * C.water], [x + 4.5, y, s * C.wharf], [x, y, s * C.wharf], [0, 1, 0], q); continue; }
    const s = Math.sign(z), x0 = x - 4.5, x1 = x + 4.5, zw = s * (C.wharf - 0.012); quad([x0, y, s * C.water], [x1, y, s * C.water], [x1, y, zw], [x0, y, zw], [0, 1, 0], q);
    const yt = l.n[1] ? -0.4 - P.BRIDGE.wharfArchR : l.lav ? l.p[1] + 0.15 : -0.17, h = l.n[1] ? l.half : 4.5;
    for (const [w, k] of l.n[1] ? [[zw, -s], [s * (C.water + 0.012), s]] : [[zw, -s]]) quad([x - h, y, w], [x + h, y, w], [x + h, yt, w], [x - h, yt, w], [0, 0, k], q); }
  const lg = geo(lp, ln); lg.setAttribute('aL', new THREE.Float32BufferAttribute(la, 3));
  const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uNight: U.uNight, uFogFar: U.uFogFar },
    vertexShader: 'attribute vec3 aL; varying vec3 vL, vN; varying float vF; uniform float uFogFar; void main() { vL = aL - position; vN = normal; vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = exp(-max(-mv.z - 25.0, 0.0) / (uFogFar * 0.45)) * mix(0.25, 1.0, smoothstep(5.0, 18.0, -mv.z)); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 vL, vN; varying float vF; uniform float uNight; void main() { float d2 = dot(vL, vL); float e = max(dot(normalize(vL), vN), 0.0) / (1.1 + d2) * (1.0 - smoothstep(2.0, 4.5, sqrt(d2))); gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.33), vec3(1.0, 0.72, 0.42), vN.y) * e * 1.05 * uNight * vF, 1.0); }' });
  // (near you nightlights.mjs's real lights do most of it, so the sheet steps back)
  const lay = new THREE.Mesh(lg, lm); lay.renderOrder = 2; lay.name = 'wharf lamp light'; scene.add(lay);
  // ---- a small halo at each glass
  const hm = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uNight, uHalfH, uFog, uFogFar; varying float vK; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = (0.95 + 3.0 * uFog) * projectionMatrix[1][1] * uHalfH / -mv.z; mv.xyz *= 1.0 - 0.25 / max(-mv.z, 0.6); gl_Position = projectionMatrix * mv; vK = uNight * (1.0 + 0.5 * uFog) * exp(-max(-mv.z - 10.0, 0.0) / (uFogFar * 0.4)); if (vK < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }',
    fragmentShader: 'varying float vK; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vec3(1.0, 0.78, 0.48) * (pow(1.0 - r, 2.5) * 0.7) * vK, 1.0); }' });
  const halo = new THREE.Points(geo(L.flatMap(l => [0, 1, 2].map(k => l.p[k] + l.n[k] * 0.14))), hm); halo.renderOrder = 8; scene.add(halo);
  const ON = new THREE.Color(1.5, 1.08, 0.62), OFF = new THREE.Color(0x4a4740); let was = -1;
  return { tris: (pos.length + gp.length + lp.length) / 9, update(night) { if (Math.abs(night - was) < 0.01 && (night > 0) === (was > 0)) return; was = night; lay.visible = halo.visible = night > 0.005; glass.color.copy(OFF).lerp(ON, Math.min(1, night * 1.6)); } };
}
