// Cendrevoir: the canal's surface as a height field (pure maths, tested in Node; drawn and fed by watersurf.mjs).
// Deep water waves, not a drum skin: every wavelength runs at its own speed (w^2 = g k), so a boat draws the real
// feathered V with cross waves inside it and a dropped thing sends out rings that lengthen as they go. g k is made of
// three low-pass filters, g sum c k^2/(k^2 + s^2) (within 2 % from 0.45 to 15 m of wavelength; two on the lite grid,
// 9 %), each solved exactly along the rows, then across them. Water cells couple only to water cells, so waves turn back
// off walls, piers, gates and hulls. CPU: 17 000 cells take well under a millisecond, 5 800 on the lite grid.

export const G = 9.81;
const FIT3 = [[0.3, 0.4645], [2, 2.2606], [14, 22.199]], FIT2 = [[0.6, 1.1061], [8.5, 15.796]];

export function makeSim({ nx, nz, dx, z0, terms = 3, damp = 0.22, relax = 0.03 }) {
  const N = nx * nz, F = () => new Float32Array(N), h = F(), v = F(), wet = F(), t1 = F(), t2 = F(), acc = F(), solid = new Uint8Array(N), spg = new Float32Array(nx).fill(1), pr = new Float32Array(nx);      // pr: a pressure along the canal, in metres of water (a big hull squeezing by draws the level down round it)
  const T = (terms === 3 ? FIT3 : FIT2).map(([s, c]) => ({ q: 1 / (s * dx) ** 2, c: c * G, mx: F(), ax: F(), cx: F(), mz: F(), az: F(), cz: F() }));
  const S = { nx, nz, dx, z0, x0: 0, h, v, wet, solid, pr, amp: 0, steps: 0 };
  // which cells are stone, hull or air; the filters' weights follow
  S.setSolid = fn => {
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) { solid[k] = fn(S.x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dx) ? 1 : 0; if (solid[k]) h[k] = v[k] = wet[k] = 0; }
    for (const t of T) for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
      const w = !solid[k], W = w && i > 0 && !solid[k - 1] ? t.q : 0, E = w && i < nx - 1 && !solid[k + 1] ? t.q : 0, U = w && j > 0 && !solid[k - nx] ? t.q : 0, D = w && j < nz - 1 && !solid[k + nx] ? t.q : 0;
      const m = 1 / (1 + W + E - (W ? W * t.cx[k - 1] : 0)), n = 1 / (1 + U + D - (U ? U * t.cz[k - nx] : 0));
      t.mx[k] = m; t.ax[k] = W * m; t.cx[k] = E * m; t.mz[k] = n; t.az[k] = U * n; t.cz[k] = D * n;
    }
  };
  // an end open to more water swallows what reaches it over its last n cells
  S.setEnds = (left, right, n) => { for (let i = 0; i < nx; i++) { const l = left ? Math.max(0, 1 - i / n) : 0, r = right ? Math.max(0, 1 - (nx - 1 - i) / n) : 0, e = Math.max(l, r); spg[i] = e * e * 7; } };
  S.clear = () => { h.fill(0); v.fill(0); wet.fill(0); S.amp = 0; };
  // move the window by whole cells: what is still inside stays where it is in the world
  S.shift = n => { S.x0 += n * dx; if (Math.abs(n) >= nx) { S.clear(); return; }
    for (const a of [h, v, wet]) for (let j = 0; j < nz; j++) { const o = j * nx; if (n > 0) { a.copyWithin(o, o + n, o + nx); a.fill(0, o + nx - n, o + nx); } else { a.copyWithin(o - n, o, o + nx + n); a.fill(0, o, o - n); } } };
  S.step = dt => {
    acc.fill(0); let any = false; for (let i = 0; i < nx; i++) if (pr[i]) { any = true; break; }
                                 // (the 1e-9: the filters' tails never sink into slow denormal numbers)
    for (const t of T) {
      const { mx, ax, cx, mz, az, cz, c } = t;
      for (let j = 0, k = 0; j < nz; j++) { let d = 0; for (let i = 0; i < nx; i++, k++) { d = (h[k] + pr[i] + 1e-9) * mx[k] + d * ax[k]; t1[k] = d; } let u = 0; for (let i = nx - 1, p = k - 1; i >= 0; i--, p--) { u = t1[p] + cx[p] * u; t1[p] = u; } }
      for (let i = 0; i < nx; i++) t2[i] = t1[i] * mz[i];
      for (let k = nx; k < N; k++) t2[k] = t1[k] * mz[k] + t2[k - nx] * az[k];
      for (let k = N - nx - 1; k >= 0; k--) t2[k] += cz[k] * t2[k + nx];
      if (any) for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) acc[k] += solid[k] ? 0 : c * (h[k] + pr[i] + 1e-9 - t2[k]); else for (let k = 0; k < N; k++) acc[k] += c * (h[k] + 1e-9 - t2[k]);
    }
    let a = 0; const rl = 1 - relax * dt;
    for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
      const f = 1 - (damp + spg[i]) * dt, w = (v[k] - dt * acc[k]) * f; v[k] = w; let y = (h[k] + dt * w) * (spg[i] ? f : rl);
      if (y > 0.3) y = 0.3; else if (y < -0.3) y = -0.3; h[k] = y; const b = y < 0 ? -y : y; if (b > a) a = b; }
    S.amp = a; S.steps++;
  };
  // ---- what stirs it. A drop: a dent (or a heap) with a rim, no water made or lost
  S.drop = (x, z, r, amp) => {
    r = Math.max(r, dx * 1.25); const R = r * 2.4, i0 = Math.max(0, Math.floor((x - R - S.x0) / dx)), i1 = Math.min(nx - 1, Math.floor((x + R - S.x0) / dx)), j0 = Math.max(0, Math.floor((z - R - z0) / dx)), j1 = Math.min(nz - 1, Math.floor((z + R - z0) / dx)); let sum = 0, n = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (solid[k]) continue; const a = (S.x0 + (i + 0.5) * dx - x) / r, b = (z0 + (j + 0.5) * dx - z) / r, q = a * a + b * b, e = (1 - q) * Math.exp(-q) * amp; h[k] -= e; sum += e; n++; }
    if (n > 1) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (!solid[k]) h[k] += sum / n; }
  };
  // a shove along (px, pz): water heaps ahead of an oar blade and drops behind it
  S.push = (x, z, r, px, pz) => {
    r = Math.max(r, dx * 1.2); const R = r * 2.4, i0 = Math.max(0, Math.floor((x - R - S.x0) / dx)), i1 = Math.min(nx - 1, Math.floor((x + R - S.x0) / dx)), j0 = Math.max(0, Math.floor((z - R - z0) / dx)), j1 = Math.min(nz - 1, Math.floor((z + R - z0) / dx));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (solid[k]) continue; const a = (S.x0 + (i + 0.5) * dx - x) / r, b = (z0 + (j + 0.5) * dx - z) / r; h[k] += (a * px + b * pz) * Math.exp(-a * a - b * b); }
  };
  // a hull (L x B, draught D) gone from pose a to pose b { x, z, yaw }: what it pushes aside at the bow rises, what it leaves at the stern falls
  S.hull = (a, b, L, B, D) => {
    const R = Math.hypot(L, B) / 2 + dx, xa = Math.min(a.x, b.x) - R, xb = Math.max(a.x, b.x) + R, za = Math.min(a.z, b.z) - R, zb = Math.max(a.z, b.z) + R; if (xb < S.x0 || xa > S.x0 + nx * dx) return;
    const i0 = Math.max(0, Math.floor((xa - S.x0) / dx)), i1 = Math.min(nx - 1, Math.floor((xb - S.x0) / dx)), j0 = Math.max(0, Math.floor((za - z0) / dx)), j1 = Math.min(nz - 1, Math.floor((zb - z0) / dx));
    const ca = Math.cos(a.yaw), sa = Math.sin(a.yaw), cb = Math.cos(b.yaw), sb = Math.sin(b.yaw), l = 2 / L, w = 2 / B;
    for (let j = j0; j <= j1; j++) { const z = z0 + (j + 0.5) * dx; for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (solid[k]) continue; const x = S.x0 + (i + 0.5) * dx; h[k] += D * (dep((x - b.x) * cb - (z - b.z) * sb, (x - b.x) * sb + (z - b.z) * cb, l, w) - dep((x - a.x) * ca - (z - a.z) * sa, (x - a.x) * sa + (z - a.z) * ca, l, w)); } }
  };
  const dep = (x, z, l, w) => { x *= l; z *= w; x *= x; z *= z; return x < 1 && z < 1 ? (1 - x * x) * (1 - z) : 0; };
  S.at = (x, z) => {                       // the height at a point, between the cells; stone counts as its neighbours' water
    const u = (x - S.x0) / dx - 0.5, w = Math.max(0, Math.min(nz - 1.001, (z - z0) / dx - 0.5)); if (u < 0 || u > nx - 1.001) return 0;
    const i = u | 0, j = w | 0, a = u - i, b = w - j, k = j * nx + i; let s = 0, q = 0, e;
    if (!solid[k]) { e = (1 - a) * (1 - b); s += e * h[k]; q += e; } if (!solid[k + 1]) { e = a * (1 - b); s += e * h[k + 1]; q += e; } if (!solid[k + nx]) { e = (1 - a) * b; s += e * h[k + nx]; q += e; } if (!solid[k + nx + 1]) { e = a * b; s += e * h[k + nx + 1]; q += e; }
    return q > 0.02 ? s / q : 0;
  };
  S.energy = () => { let e = 0; for (let k = 0; k < N; k++) e += h[k] * h[k]; return e; };
  S.setSolid(() => false); S.setEnds(true, true, 24);
  return S;
}

// the travelling trains of the water shader (tex.mjs wN: the first four), as a height: the same waves for whatever floats
const TR = [[1, 0.08, 0.55, 0.02], [0.9, 0.4, 1.3, 0.016], [0.6, -0.8, 2.3, 0.011], [-0.3, 1, 3.7, 0.008]].map(([x, z, k, a], i) => { const l = Math.hypot(x, z); return { x: x / l * k, z: z / l * k, w: Math.sqrt(G / k) * 0.35 * k, a, p: i * 1.7 }; });
export const trains = (x, z, t) => { let h = 0; for (const T of TR) h += T.a * Math.sin(T.x * x + T.z * z - T.w * t + T.p); return h; };
export const TRAIN_GLSL = `float wvTr(vec2 p, float t) { return ${TR.map(T => `${T.a.toFixed(4)} * sin(dot(p, vec2(${T.x.toFixed(5)}, ${T.z.toFixed(5)})) - t * ${T.w.toFixed(5)} + ${T.p.toFixed(2)})`).join(' + ')}; }`;

// what the rest of the game asks (flat, still water until watersurf.mjs fills these in): height with and without the
// ambient trains, the current along the canal, something falling in; and the uniforms its floating things share
export const WATER = {
  h: () => 0, s: () => 0, k: () => 0, flow: () => 0, drop: () => { },
  U: { uWvT: { value: null }, uWvW: { value: { x: 0, y: 1, z: -3.9, w: 0 } }, uWvC: { value: { x: 0, y: 0, z: 1, w: 1 } }, uWvTm: { value: 0 }, uWvD: { value: 0 } },
};
// GLSL: wvF = how much of the live surface is at x (0 outside the window), wvS = height, slope x, slope z, wet line; wvH = the lift there
export const WAVE_GLSL = `uniform highp sampler2D uWvT; uniform vec4 uWvW, uWvC; uniform float uWvTm;
  ${TRAIN_GLSL}
  float wvF(float x) { vec2 f = clamp(vec2((x - uWvC.x) * uWvC.z, (uWvC.y - x) * uWvC.w), 0.0, 1.0); f = f * f * (3.0 - 2.0 * f); return f.x * f.y * uWvW.w; }
  vec4 wvS(vec2 p) { return textureLod(uWvT, vec2((p.x - uWvW.x) * uWvW.y, p.y * 0.1 + 0.5), 0.0); }
  float wvH(vec2 p) { float f = wvF(p.x); return f > 0.001 && abs(p.y) < 5.3 ? f * (wvS(p).x + wvTr(p, uWvTm)) : 0.0; }`;
