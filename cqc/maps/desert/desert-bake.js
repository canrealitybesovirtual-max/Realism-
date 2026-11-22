/* DESERT ARENA: terrain bake (runs in a module Worker; also importable for a main-thread fallback).
 * Everything heavy happens here, once, then is cached by the page: the height grid (2 m), hydraulic erosion, the
 * material masks, the baked sun shadow (soft, from the heights) and sky occlusion, the colour / splat / normal+light
 * textures, the scatter (rocks, bushes, grass) and the far mountain ring. Pure JS, no three.js. Deterministic per seed.
 * Frame: x east, z south (the game's -z is north), metres, centre (0, 0). */

export const DESERT_VER = 7;

// ---------------------------------------------------------------- noise (seeded gradient noise, fbm, ridged)
function makeNoise(seed) {
  const p = new Uint8Array(512), g = new Float32Array(512);
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const perm = new Uint8Array(256); for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
  for (let i = 0; i < 512; i++) { p[i] = perm[i & 255]; const a = (p[i] / 256) * Math.PI * 2; g[i] = a; }
  const gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { const a = rnd() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const a = p[p[X] + Y], b = p[p[X + 1] + Y], c = p[p[X] + Y + 1], d = p[p[X + 1] + Y + 1];
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const va = gx[a] * xf + gy[a] * yf, vb = gx[b] * (xf - 1) + gy[b] * yf, vc = gx[c] * xf + gy[c] * (yf - 1), vd = gx[d] * (xf - 1) + gy[d] * (yf - 1);
    return (va + u * (vb - va) + v * (vc + u * (vd - vc) - va - u * (vb - va))) * 1.42;   // ~[-1, 1]
  };
  const fbm = (x, y, o, lac = 2.03, gain = 0.5) => { let s = 0, a = 1, n = 0; for (let i = 0; i < o; i++) { s += a * n2(x, y); n += a; a *= gain; x = x * lac + 17.3; y = y * lac - 9.1; } return s / n; };
  const ridged = (x, y, o) => { let s = 0, a = 1, n = 0, w = 1; for (let i = 0; i < o; i++) { let r = 1 - Math.abs(n2(x, y)); r *= r; s += a * r * w; w = Math.min(1, r * 1.8); n += a; a *= 0.5; x = x * 2.07 + 5.1; y = y * 2.07 - 3.3; } return s / n; };
  return { n2, fbm, ridged, rnd };
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- the bake
export function bake(P) {
  const T0 = Date.now(), log = [];
  const mark = (k) => log.push([k, Date.now() - T0]);
  const SIZE = 2048, N = 1025, C = 2, H0 = SIZE / 2;       // grid: 1025 x 1025 heights, 2 m apart, x / z in [-1024, 1024]
  const TX = P.tex || 2048;                                  // colour / normal / light textures (2048: 1 m per texel; 1024 on low memory)
  const NZ = makeNoise(P.seed || 1337), { n2, fbm, ridged } = NZ;
  const pads = P.pads || [];
  const sun = P.sun;                                         // direction toward the sun, normalised [x, y, z]
  const wind = [0.93, -0.36];                                // the dunes' wind (from the west-north-west), unit
  const H = new Float32Array(N * N);
  // masks per grid point (0..1): dunes, wash (bed), playa, rock (outcrop / mesa cliff), mesa top, pad
  const mDune = new Float32Array(N * N), mWash = new Float32Array(N * N), mPlaya = new Float32Array(N * N), mRock = new Float32Array(N * N), mPad = new Float32Array(N * N);
  const mesas = [[-640, -420, 150, 48], [560, 470, 120, 38], [-760, 610, 95, 30], [820, -660, 170, 56], [120, -860, 110, 34]];   // x, z, radius, height
  const playa = [-330, 470, 170];
  // wash centre lines (z as a function of x, x as a function of z), meandering
  const washA = (x) => -120 + 90 * Math.sin(x / 260 + 0.6) + 60 * fbm(x / 420, 3.7, 3);
  const washB = (z) => 380 + 110 * Math.sin(z / 300 + 2.1) + 70 * fbm(z / 380, 9.2, 3);
  const washC = (x) => 520 + 70 * Math.sin(x / 210 + 4.0) + 50 * fbm(x / 300, 21.7, 3);
  const heightAt = (x, z, k) => {
    // domain warp: nothing lines up
    const wx = x + 120 * fbm(x / 900 + 3.1, z / 900 - 1.7, 3), wz = z + 120 * fbm(x / 900 - 7.4, z / 900 + 2.3, 3);
    let h = 3.6 * fbm(wx / 430, wz / 430, 5) + 1.1 * fbm(x / 95, z / 95, 4) + 0.35 * fbm(x / 23, z / 23, 3);
    // the bowl: a bajada rising toward the ring of hills, so the arena has a natural edge
    const r = Math.hypot(x, z * 1.08), e = sstep(560, 1020, r + 90 * fbm(x / 500, z / 500, 3));
    h += Math.pow(e, 1.7) * (55 + 35 * fbm(wx / 300, wz / 300, 4)) + e * e * 30 * ridged(wx / 210, wz / 210, 4);
    // rock outcrops in the middle ground: low ridged hills where a slow mask says so (cover to shoot from)
    const om = sstep(0.18, 0.42, fbm(wx / 330 + 11.2, wz / 330 - 4.4, 4));
    let rock = 0;
    if (om > 0) {
      const rr = ridged(wx / 62, wz / 62, 5), oh = om * (2.5 + 11 * rr * rr);
      const step = 2.2, q = Math.floor(oh / step) * step, terr = mix(oh, q + step * sstep(0.35, 0.65, (oh - q) / step), 0.55);
      h += terr; rock = Math.max(rock, sstep(3.0, 7.5, oh) * om);
    }
    // mesas: flat tops, terraced cliffs, a talus apron
    let top = 0;
    for (const [mx, mz, R0, MH] of mesas) {
      const dx = x - mx, dz = z - mz, d = Math.hypot(dx, dz);
      if (d > R0 + 160) continue;
      const a = Math.atan2(dz, dx), R = R0 * (1 + 0.22 * fbm(Math.cos(a) * 1.7 + mx * 0.01, Math.sin(a) * 1.7 + mz, 4)) + 14 * n2(x / 30, z / 30);
      const cliff = 1 - sstep(R - 3, R + 6, d), talus = 1 - sstep(R, R + 140, d);
      const cap = MH * (0.94 + 0.06 * fbm(x / 60, z / 60, 3));
      const terr = Math.floor(cap * cliff / 6) * 6 + 6 * sstep(0.45, 0.55, ((cap * cliff) / 6) % 1);
      const hm = Math.max(mix(cap * cliff, terr, 0.5 * cliff * (1 - cliff) * 4), talus * talus * MH * 0.32);
      h += hm;
      top = Math.max(top, sstep(0.9, 1, cliff));
      rock = Math.max(rock, sstep(0.05, 0.25, cliff) * (1 - sstep(0.92, 1, cliff)) + sstep(0.88, 1, cliff) * 0.35);
    }
    // the dune field (north-east): transverse dunes, gentle windward side, steep slip face, crests breaking into barchans
    const dm = sstep(150, 420, x - 0.55 * z + 60 * fbm(x / 400, z / 400, 3)) * sstep(-40, 250, -z + 60 * fbm(x / 350 + 4, z / 350, 3)) * (1 - e * 0.85);
    if (dm > 0.001) {
      const u = x * wind[0] + z * wind[1] + 30 * fbm(x / 260, z / 260, 3), v = -x * wind[1] + z * wind[0];
      const lam = 62 + 18 * fbm(v / 500, 2.3, 2), ph = ((u / lam) % 1 + 1) % 1;
      const prof = ph < 0.8 ? Math.pow(ph / 0.8, 1.35) : 1 - sstep(0, 1, (ph - 0.8) / 0.2);
      const amp = (4.5 + 5.5 * (0.5 + 0.5 * fbm(v / 170, u / 900, 3))) * (0.55 + 0.45 * sstep(-0.3, 0.4, n2(v / 120, u / 400)));
      h += dm * (amp * prof + 2.5 * fbm(x / 140, z / 140, 3));
    }
    // dry washes: flat sandy beds, cut banks
    let wash = 0;
    const carve = (d, w, depth) => { const bed = 1 - sstep(w * 0.5, w * 0.5 + 5, d), bank = 1 - sstep(w * 0.5, w * 0.5 + 16, d); wash = Math.max(wash, bed); return depth * (0.75 * bed + 0.25 * bank); };
    const dA = Math.abs(z - washA(x)), dB = Math.abs(x - washB(z)), dC = Math.abs(z - washC(x));
    const cut = Math.max(carve(dA, 14 + 6 * n2(x / 200, 1.3), 2.4), carve(dB, 10 + 5 * n2(z / 180, 7.7), 1.9) * sstep(-900, -400, z) * (1 - sstep(300, 600, z)), carve(dC, 9, 1.5) * sstep(-950, -500, x) * (1 - sstep(100, 400, x)));
    h -= cut * (1 - e);
    // the playa: an old lake bed, dead flat, pale clay
    const pd = Math.hypot(x - playa[0], (z - playa[1]) * 1.3) + 25 * fbm(x / 120, z / 120, 3), pm = 1 - sstep(playa[2] - 40, playa[2] + 30, pd);
    if (pm > 0) h = mix(h, -0.6 + 0.05 * n2(x / 40, z / 40), pm);
    if (k !== undefined) { mDune[k] = dm; mWash[k] = wash * (1 - e); mPlaya[k] = pm; mRock[k] = clamp(rock, 0, 1); }
    return h;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; H[k] = heightAt(i * C - H0, j * C - H0, k); }
  mark('heights');
  // ------------------------------------------------ hydraulic erosion (droplets): gullies on slopes, fans below (not on dunes, playa, pads)
  {
    const rnd = NZ.rnd, drops = P.drops ?? 70000, inertia = 0.06, capK = 4, minCap = 0.01, dep = 0.25, ero = 0.28, evap = 0.022, grav = 4, maxL = 48;
    const lock = (i, j) => { const k = j * N + i; return mDune[k] > 0.5 || mPlaya[k] > 0.5; };
    const gh = (x, y) => {   // height + gradient at a grid position (cells)
      const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * N + i;
      const a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];
      return [a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v, (b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u];
    };
    for (let n = 0; n < drops; n++) {
      let x = 2 + rnd() * (N - 5), y = 2 + rnd() * (N - 5), dx = 0, dy = 0, sp = 1, wat = 1, sed = 0;
      if (lock(x | 0, y | 0)) continue;
      for (let l = 0; l < maxL; l++) {
        const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
        const [h0, gx, gy] = gh(x, y);
        dx = dx * inertia - gx * (1 - inertia); dy = dy * inertia - gy * (1 - inertia);
        const len = Math.hypot(dx, dy); if (len < 1e-6) break;
        dx /= len; dy /= len; x += dx; y += dy;
        if (x < 2 || y < 2 || x > N - 3 || y > N - 3) break;
        const h1 = gh(x, y)[0], dh = h1 - h0, k = j * N + i;
        const cap = Math.max(-dh * sp * wat * capK, minCap);
        if (sed > cap || dh > 0) {
          const a = dh > 0 ? Math.min(dh, sed) : (sed - cap) * dep;
          sed -= a;
          H[k] += a * (1 - u) * (1 - v); H[k + 1] += a * u * (1 - v); H[k + N] += a * (1 - u) * v; H[k + N + 1] += a * u * v;
        } else if (!lock(i, j) && mPad[k] < 0.5) {
          const a = Math.min((cap - sed) * ero, -dh);
          // a 3 x 3 brush, so gullies are smooth
          for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) { const w = (q === 0 && r === 0) ? 0.36 : (q === 0 || r === 0 ? 0.11 : 0.05); H[k + q * N + r] -= a * w; }
          sed += a;
        }
        sp = Math.sqrt(Math.max(0, sp * sp + dh * grav)); wat *= 1 - evap;
      }
    }
  }
  mark('erosion');
  // ------------------------------------------------ building pads: flat, with a soft blend into the ground round them
  for (const pd of pads) {
    const ci = Math.round((pd.x + H0) / C), cj = Math.round((pd.z + H0) / C);
    let s = 0, n = 0; const rr = Math.ceil(pd.r / C);
    for (let j = -rr; j <= rr; j++) for (let i = -rr; i <= rr; i++) { const ii = ci + i, jj = cj + j; if (ii < 0 || jj < 0 || ii >= N || jj >= N || i * i + j * j > rr * rr) continue; s += H[jj * N + ii]; n++; }
    const ph = n ? s / n : 0, R = pd.r, B = pd.blend || 40, rb = Math.ceil((Math.max(R, pd.hx || 0, pd.hz || 0) * 1.5 + B) / C);
    pd.y = ph;
    for (let j = -rb; j <= rb; j++) for (let i = -rb; i <= rb; i++) {
      const ii = ci + i, jj = cj + j; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
      const x = ii * C - H0, z = jj * C - H0;
      const dd = Math.hypot(Math.max(Math.abs(x - pd.x) - (pd.hx || R), 0), Math.max(Math.abs(z - pd.z) - (pd.hz || R), 0));   // outside the pad's rectangle
      const t = 1 - sstep(0, B, dd), k = jj * N + ii;
      if (t > 0) { H[k] = mix(H[k], ph + 0.15 * n2(x / 9, z / 9), t); mPad[k] = Math.max(mPad[k], t); mRock[k] *= 1 - t; mWash[k] *= 1 - t; }
    }
  }
  // ------------------------------------------------ the sight corridor (phase 2): the two buildings must see each other from their upper floors, so
  // between pads 0 and 1 the ground is lowered (never raised) wherever it stands above the line between the two upper-floor eyes less `margin`:
  // full within w of the line, faded out over `fade` beyond (a cut through a dune or a ridge, a gentle valley through the flats)
  if (P.corridor && pads.length >= 2) {
    const Cr = P.corridor, a = pads[0], b = pads[1], eye = Cr.eye || 5.2, mar = Cr.margin || 2, w = Cr.w || 12, fd = Cr.fade || 30;
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L, ya = a.y + eye, yb = b.y + eye, R = w + fd;
    const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - R + H0) / C)), i1 = Math.min(N - 1, Math.ceil((Math.max(a.x, b.x) + R + H0) / C));
    const j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - R + H0) / C)), j1 = Math.min(N - 1, Math.ceil((Math.max(a.z, b.z) + R + H0) / C));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * C - H0, z = j * C - H0, t = ((x - a.x) * ux + (z - a.z) * uz) / L;
      if (t < 0 || t > 1) continue;
      const dd = Math.abs((x - a.x) * -uz + (z - a.z) * ux); if (dd > R) continue;
      const k = j * N + i, cap = ya + (yb - ya) * t - mar, kk = 1 - sstep(w, R, dd);
      if (H[k] > cap && kk > 0) H[k] = mix(H[k], cap, kk);
    }
  }
  // ------------------------------------------------ normals, slope, curvature on the grid
  const Nx = new Float32Array(N * N), Ny = new Float32Array(N * N), Nz = new Float32Array(N * N), Cv = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, l = H[j * N + Math.max(0, i - 1)], r = H[j * N + Math.min(N - 1, i + 1)], u = H[Math.max(0, j - 1) * N + i], d = H[Math.min(N - 1, j + 1) * N + i];
    const nx = (l - r) / (2 * C), nz = (u - d) / (2 * C), inv = 1 / Math.hypot(nx, 1, nz);
    Nx[k] = nx * inv; Ny[k] = inv; Nz[k] = nz * inv;
    Cv[k] = (l + r + u + d - 4 * H[k]) / (C * C);           // > 0: a hollow (sand collects), < 0: a crest
  }
  mark('normals');
  const bil = (A, x, z) => {                                  // bilinear on the grid at world x, z
    const fx = clamp((x + H0) / C, 0, N - 1.001), fz = clamp((z + H0) / C, 0, N - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v;
  };
  // ------------------------------------------------ baked light per grid point: soft sun shadow (heights only) + sky occlusion
  const SH = new Float32Array(N * N), AO = new Float32Array(N * N);
  {
    const lx = sun[0], ly = sun[1], lz = sun[2], lh = Math.hypot(lx, lz), dx = lx / lh, dz = lz / lh, tanS = ly / lh;
    const steps = []; for (let t = 1.5; t < 1600; t *= 1.16) steps.push(t);
    const pen = 0.018;                                        // the penumbra: ~1 degree each side (sun 0.5 deg + scattering)
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, x = i * C - H0, z = j * C - H0, h0 = H[k] + 0.25;
      let s = 1;
      for (const t of steps) {
        const px = x + dx * t, pz = z + dz * t;
        if (px < -H0 || pz < -H0 || px > H0 || pz > H0) break;
        const clr = (h0 + t * tanS - bil(H, px, pz)) / t;   // tan of the clearance angle
        s = Math.min(s, 0.5 + clr / (2 * pen));
        if (s <= 0) break;
      }
      SH[k] = sstep(0, 1, clamp(s, 0, 1));
    }
    mark('shadow');
    // sky occlusion: 10 directions, horizon angle out to 80 m, on every other grid point (filled in after)
    const dirs = 10, dist = [2, 4.5, 8, 13, 21, 33, 52, 80];
    for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) {
      const k = j * N + i, x = i * C - H0, z = j * C - H0, h0 = H[k] + 0.1;
      let occ = 0;
      for (let a = 0; a < dirs; a++) {
        const ang = (a + (i * 7 + j * 3) % 2 * 0.5) / dirs * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
        let m = 0;
        for (const t of dist) { const e = (bil(H, x + ca * t, z + sa * t) - h0) / t; if (e > m) m = e; }
        occ += m / Math.sqrt(1 + m * m);                    // sin of the horizon elevation
      }
      AO[k] = clamp(1 - occ / dirs * 1.25, 0, 1);
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {   // the odd points: from their even neighbours
      if (!(i & 1) && !(j & 1)) continue;
      const i0 = i & ~1, j0 = j & ~1, i1 = Math.min(N - 1, i0 + 2), j1 = Math.min(N - 1, j0 + 2), u = (i - i0) / 2, v = (j - j0) / 2;
      AO[j * N + i] = (AO[j0 * N + i0] * (1 - u) + AO[j0 * N + i1] * u) * (1 - v) + (AO[j1 * N + i0] * (1 - u) + AO[j1 * N + i1] * u) * v;
    }
    mark('ao');
  }
  // ------------------------------------------------ scatter: rocks, creosote bushes, grass tufts (jittered grid, densities from the masks)
  const rocks = [], bushes = [], grass = [];
  {
    const rnd = makeNoise((P.seed || 1337) + 99).rnd, cell = 4.5, R = 960;
    for (let z = -R; z < R; z += cell) for (let x = -R; x < R; x += cell) {
      const px = x + rnd() * cell, pz = z + rnd() * cell, k = Math.round((pz + H0) / C) * N + Math.round((px + H0) / C);
      const slope = 1 - bil(Ny, px, pz), dn = bil(mDune, px, pz), wa = bil(mWash, px, pz), pl = bil(mPlaya, px, pz), rk = bil(mRock, px, pz), pad = bil(mPad, px, pz);
      if (pad > 0.2 || pl > 0.6) continue;
      const y = bil(H, px, pz), r1 = rnd(), r2 = rnd(), patch = 0.5 + 0.5 * fbm(px / 90, pz / 90, 3);
      // rocks: on outcrops and talus, a few on the flats
      const pr = 0.012 + 0.32 * rk + 0.12 * sstep(0.12, 0.4, slope) * (1 - dn) - 0.2 * wa;
      if (r1 < pr * (1 - dn * 0.95) && slope < 0.42) { const big = rk > 0.4 && rnd() < 0.35; rocks.push(px, y, pz, big ? 0.9 + rnd() * 2.2 : 0.18 + rnd() * rnd() * 0.9, rnd() * 6.283, (rnd() - 0.5) * 0.5, Math.floor(rnd() * 4), 0); continue; }
      // creosote: evenly spaced on the flats and the bajada, thicker along the washes, none on the dunes
      const pb = (0.02 + 0.22 * sstep(0.35, 0.8, patch)) * (1 - dn) * (1 - rk) * (1 - sstep(0.25, 0.5, slope)) + 0.18 * sstep(0.1, 0.9, wa) * (1 - dn);
      if (r2 < pb) { bushes.push(px, y, pz, 0.65 + rnd() * 0.85, rnd() * 6.283, Math.floor(rnd() * 2), 0, 0); continue; }
      // grass: in the hollows and on dune flanks, in patches
      const pg = (0.03 + 0.2 * sstep(0.55, 0.85, patch)) * (1 - rk) * (1 - sstep(0.3, 0.55, slope)) * (0.35 + 0.65 * dn * 0.6 + 0.4 * wa);
      if (rnd() < pg) for (let q = 0; q < 1 + (rnd() * 3 | 0); q++) { const gx2 = px + (rnd() - 0.5) * 3, gz2 = pz + (rnd() - 0.5) * 3; grass.push(gx2, bil(H, gx2, gz2), gz2, 0.5 + rnd() * 0.6, rnd() * 6.283, rnd() < 0.5 ? 0 : 1, 0, 0); }
    }
  }
  mark('scatter');
  // ------------------------------------------------ textures: colour (sRGB, A = rock), splat (sand, gravel, clay, dune ripples), normal + light (n.x, n.z, sun, sky)
  const ALB = new Uint8Array(TX * TX * 4), SPL = new Uint8Array(TX * TX * 4), NLT = new Uint8Array(TX * TX * 4);
  // bush canopies splatted into a coverage map at texture resolution (soft discs)
  const BM = new Float32Array(TX * TX);
  { const st = SIZE / TX;
    for (let i = 0; i < bushes.length; i += 8) {
      const cx = (bushes[i] + H0) / st, cz = (bushes[i + 2] + H0) / st, rr = bushes[i + 3] * 0.75 / st, R2 = Math.ceil(rr + 1);
      for (let j = -R2; j <= R2; j++) for (let q = -R2; q <= R2; q++) {
        const tx = Math.floor(cx) + q, ty = Math.floor(cz) + j; if (tx < 0 || ty < 0 || tx >= TX || ty >= TX) continue;
        const d = Math.hypot(tx + 0.5 - cx, ty + 0.5 - cz), v = clamp(1 - (d - rr + 0.5), 0, 1) * 0.85;
        if (v > BM[ty * TX + tx]) BM[ty * TX + tx] = v;
      }
    }
  }
  {
    const st = SIZE / TX;
    const lerp3 = (o, a, b, t) => { o[0] = mix(a[0], b[0], t); o[1] = mix(a[1], b[1], t); o[2] = mix(a[2], b[2], t); return o; };
    const SAND = [0.80, 0.665, 0.49], SAND2 = [0.86, 0.70, 0.50], SAND3 = [0.73, 0.59, 0.43], DUNE = [0.87, 0.665, 0.44], DUNE2 = [0.80, 0.58, 0.38];
    const GRAV = [0.50, 0.425, 0.345], VARN = [0.36, 0.295, 0.24], ROCK = [0.63, 0.40, 0.27], ROCKL = [0.74, 0.55, 0.39], ROCKD = [0.47, 0.29, 0.20], STREAK = [0.27, 0.205, 0.165];
    const CLAY = [0.79, 0.735, 0.655], WASH = [0.79, 0.71, 0.59], TOP = [0.50, 0.33, 0.24], CALI = [0.83, 0.77, 0.66], REDS = [0.76, 0.55, 0.40], BUSH = [0.36, 0.34, 0.24];
    const c = [0, 0, 0], t1 = [0, 0, 0];
    for (let ty = 0; ty < TX; ty++) for (let tx = 0; tx < TX; tx++) {
      const x = (tx + 0.5) * st - H0, z = (ty + 0.5) * st - H0, o = (ty * TX + tx) * 4;
      const h = bil(H, x, z), ny = bil(Ny, x, z), nx = bil(Nx, x, z), nz = bil(Nz, x, z), slope = 1 - ny, cv = bil(Cv, x, z);
      const dn = bil(mDune, x, z), wa = bil(mWash, x, z), pl = bil(mPlaya, x, z), rk0 = bil(mRock, x, z), pad = bil(mPad, x, z);
      const f1 = fbm(x / 140, z / 140, 4), f2 = fbm(x / 31, z / 31, 3), f3 = n2(x / 7.3, z / 7.3);
      const pav = sstep(0.05, 0.35, fbm(x / 260 + 31, z / 260 - 12, 4)) * (1 - dn) * (1 - wa), cal = sstep(0.25, 0.5, fbm(x / 180 - 7, z / 180 + 22, 3)) * (1 - dn) * (1 - pav);
      const red = sstep(0.0, 0.45, fbm(x / 520 + 4, z / 520 + 9, 3)) * 0.6 + rk0 * 0.4;
      // weights
      let rock = clamp(Math.max(rk0 * sstep(0.08, 0.3, slope + 0.1 * f2), sstep(0.42, 0.62, slope + 0.08 * f2)), 0, 1) * (1 - pl);
      let sand = clamp(0.35 + 0.5 * dn + 0.8 * wa + clamp(cv * 3, -0.4, 0.5) + 0.25 * f1 - 0.6 * sstep(0.18, 0.4, slope), 0, 1);
      let grav = clamp(0.35 - 0.35 * f1 + 0.4 * sstep(0.05, 0.25, slope) + 0.9 * pav - 0.8 * dn - 0.9 * wa, 0, 1);
      let clay = pl;
      sand *= 1 - rock; grav *= 1 - rock; clay *= 1 - rock;
      if (pad > 0) { sand = mix(sand, 0.3, pad); grav = mix(grav, 0.7, pad); }
      const sum = Math.max(1e-4, rock + sand + grav + clay); rock /= sum; sand /= sum; grav /= sum; clay /= sum;
      // colours
      lerp3(c, SAND3, SAND2, 0.5 + 0.5 * f1); lerp3(c, c, SAND, 0.35 + 0.2 * f3);
      if (dn > 0) { lerp3(t1, DUNE2, DUNE, sstep(-0.3, 0.6, -cv * 6 + 0.3 * f2)); lerp3(c, c, t1, dn); }   // crests lighter, slip-face foot darker
      if (wa > 0) lerp3(c, c, WASH, wa * 0.45);
      if (cal > 0) lerp3(c, c, CALI, cal * 0.45);
      lerp3(c, c, REDS, red * 0.35);
      let r = c[0] * sand, g = c[1] * sand, b = c[2] * sand;
      lerp3(t1, GRAV, VARN, clamp(sstep(-0.2, 0.7, f2 + 0.4 * f1) * 0.6 + pav * 0.6, 0, 1)); r += t1[0] * grav; g += t1[1] * grav; b += t1[2] * grav;
      // rock: sandstone strata by height, varnish streaks running down steep faces, lighter on flat tops
      const band = Math.sin(h * 1.9 + 2.2 * fbm(x / 60, z / 60, 2)) * 0.5 + 0.5, band2 = Math.sin(h * 5.3 + 1.3 * f2) * 0.5 + 0.5;
      lerp3(t1, ROCKD, ROCKL, band * 0.75 + 0.25 * band2); lerp3(t1, t1, ROCK, 0.35);
      const streak = sstep(0.25, 0.9, n2(x / 2.2 + nz * 3, z / 2.2 - nx * 3 + h * 0.08) * 0.5 + fbm(x / 9, h / 4 + z / 9, 3)) * sstep(0.45, 0.75, slope);
      lerp3(t1, t1, STREAK, streak * 0.8);
      if (ny > 0.93) lerp3(t1, t1, TOP, 0.5);
      r += t1[0] * rock; g += t1[1] * rock; b += t1[2] * rock;
      lerp3(t1, CLAY, WASH, 0.25 + 0.25 * f2); r += t1[0] * clay; g += t1[1] * clay; b += t1[2] * clay;
      // fine mottling everywhere (never one flat colour), darker in hollows (fines, moisture), lighter on crests (wind-scoured)
      const m = 1 + 0.06 * f3 + 0.05 * fbm(x / 3.1, z / 3.1, 2) - clamp(cv * 0.9, -0.08, 0.1);
      const bm = BM ? BM[ty * TX + tx] : 0;
      if (bm > 0) { r = mix(r, BUSH[0], bm * 0.75); g = mix(g, BUSH[1], bm * 0.75); b = mix(b, BUSH[2], bm * 0.75); }
      ALB[o] = clamp(r * m, 0, 1) * 255; ALB[o + 1] = clamp(g * m, 0, 1) * 255; ALB[o + 2] = clamp(b * m, 0, 1) * 255; ALB[o + 3] = rock * 255;
      SPL[o] = sand * 255; SPL[o + 1] = grav * 255; SPL[o + 2] = clay * 255; SPL[o + 3] = clamp(dn * 1.2 + wa * 0.5, 0, 1) * 255;
      const sh = bil(SH, x, z), ao = bil(AO, x, z);
      NLT[o] = (nx * 0.5 + 0.5) * 255; NLT[o + 1] = (nz * 0.5 + 0.5) * 255; NLT[o + 2] = sh * 255; NLT[o + 3] = ao * 255;
    }
  }
  mark('textures');
  // ------------------------------------------------ the far ring: hills and mountains to the horizon (vertex heights + colours)
  const RA = 512, RR = 44, ring = new Float32Array(RA * RR * 4);
  {
    for (let b = 0; b < RR; b++) {
      const t = b / (RR - 1), r = 980 + Math.pow(t, 1.6) * 11000;
      for (let a = 0; a < RA; a++) {
        const ang = a / RA * Math.PI * 2, x = Math.cos(ang) * r, z = Math.sin(ang) * r, o = (b * RA + a) * 4;
        let h;
        if (Math.abs(x) < H0 - 4 && Math.abs(z) < H0 - 4) h = bil(H, x, z) - 3;   // under the terrain (hidden by it)
        else {
          const near = Math.max(Math.abs(x), Math.abs(z)) < H0 + 60 ? bil(H, clamp(x, -H0, H0), clamp(z, -H0, H0)) : null;
          const m = sstep(1100, 5200, r), wx = x + 600 * fbm(x / 3000, z / 3000, 3), wz = z + 600 * fbm(x / 3000 + 9, z / 3000, 3);
          const rg = ridged(wx / 1500 + 3, wz / 1500 - 2, 7), base = 70 + 60 * fbm(x / 900, z / 900, 4);
          h = base + m * (160 + 900 * rg * rg * (0.5 + 0.5 * fbm(x / 4000, z / 4000, 3)) + 60 * fbm(wx / 300, wz / 300, 4));
          if (near !== null) h = mix(near, h, sstep(H0, H0 + 60, Math.max(Math.abs(x), Math.abs(z))));
        }
        ring[o] = x; ring[o + 1] = h; ring[o + 2] = z; ring[o + 3] = sstep(1200, 9000, r);
      }
    }
  }
  mark('ring');
  const DET = bakeDetail(512, (P.seed || 1337) + 5);
  mark('detail');
  return { ver: DESERT_VER, N, C, SIZE, TX, H, ALB, SPL, NLT, DET, ring, RA, RR, rocks: new Float32Array(rocks), bushes: new Float32Array(bushes), grass: new Float32Array(grass), pads, sun, log };
}

// ---------------------------------------------------------------- detail layers (tiling, 512 px each): RG normal, B albedo factor (128 = 1), A height
// 0 sand ripples (tile 1.6 m, ripples along x), 1 gravel / desert pavement (tile 1.2 m), 2 sandstone (tile 3 m), 3 cracked clay (tile 4 m)
export function bakeDetail(S = 512, seed = 7) {
  const out = new Uint8Array(S * S * 4 * 4), Hh = new Float32Array(S * S), Al = new Float32Array(S * S);
  let s0 = seed >>> 0;
  const rnd = () => { s0 = (s0 + 0x6D2B79F5) >>> 0; let t = s0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hash = (i, j, k) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y, P, k) => {                               // periodic value noise, period P lattice cells
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const g = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P, k);
    return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
  };
  const fbp = (x, y, P, o, k) => { let s = 0, a = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x, y, P, k + i); n += a; a *= 0.5; x *= 2; y *= 2; P *= 2; } return s / n; };
  const vor = (x, y, P, k) => {                              // periodic Voronoi: F1, F2, cell id
    const xi = Math.floor(x), yi = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j, wx = ((cx % P) + P) % P, wy = ((cy % P) + P) % P;
      const px = cx + hash(wx, wy, k), py = cy + hash(wx, wy, k + 1), d = Math.hypot(px - x, py - y);
      if (d < f1) { f2 = f1; f1 = d; id = hash(wx, wy, k + 2); } else if (d < f2) f2 = d;
    }
    return [f1, f2, id];
  };
  const pack = (L, scale) => {                               // normals from the height (wrapping), then the layer's bytes
    const o0 = L * S * S * 4;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const k = j * S + i, l = Hh[j * S + ((i - 1 + S) % S)], r = Hh[j * S + ((i + 1) % S)], u = Hh[((j - 1 + S) % S) * S + i], d = Hh[((j + 1) % S) * S + i];
      let nx = (l - r) * scale, ny = (u - d) * scale; const inv = 1 / Math.hypot(nx, ny, 1); nx *= inv; ny *= inv;
      const o = o0 + k * 4;
      out[o] = clamp(nx * 0.5 + 0.5, 0, 1) * 255; out[o + 1] = clamp(ny * 0.5 + 0.5, 0, 1) * 255;
      out[o + 2] = clamp(Al[k] * 128, 0, 255); out[o + 3] = clamp(Hh[k], 0, 1) * 255;
    }
  };
  // 0: sand: wind ripples (crests along y, ~10 cm), wobbling, with grains and a few bigger grains / dark mica specks
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i / S, y = j / S, k = j * S + i;
    const w = fbp(x * 4, y * 4, 4, 3, 11) - 0.5, u = x * 16 + w * 1.6 + 0.25 * Math.sin(y * Math.PI * 2 * 3);
    const ph = ((u % 1) + 1) % 1, rip = ph < 0.7 ? Math.pow(ph / 0.7, 1.4) : 1 - (ph - 0.7) / 0.3;
    const g = hash(i, j, 3), g2 = hash(i >> 1, j >> 1, 4);
    Hh[k] = 0.62 * rip * (0.75 + 0.5 * fbp(x * 8, y * 8, 8, 2, 21)) + 0.22 * g + 0.16 * g2;
    Al[k] = 0.92 + 0.1 * g + (g2 > 0.985 ? -0.35 : 0) + (rip > 0.8 ? 0.05 : 0) + 0.06 * (fbp(x * 6, y * 6, 6, 2, 31) - 0.5);
  }
  pack(0, 6);
  // 1: gravel / desert pavement: packed pebbles (2-4 cm) in a sandy matrix, dark varnished and pale ones
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i / S, y = j / S, k = j * S + i;
    const [f1, f2, id] = vor(x * 34, y * 34, 34, 51), [g1, , id2] = vor(x * 70 + 0.37, y * 70, 70, 61);
    const peb = Math.max(0, 1 - f1 / 0.48) * (id < 0.85 ? 1 : 0), peb2 = Math.max(0, 1 - g1 / 0.42) * (id2 < 0.6 ? 0.6 : 0);
    const dome = Math.sqrt(Math.max(peb, peb2)), sandy = hash(i, j, 71);
    Hh[k] = 0.15 + 0.7 * dome + 0.1 * sandy - 0.1 * (f2 - f1 < 0.05 ? 1 : 0);
    const tone = id < 0.25 ? 0.55 : id < 0.5 ? 0.78 : id < 0.75 ? 1.05 : 1.25;
    Al[k] = dome > 0.05 ? tone * (0.9 + 0.2 * hash(i >> 2, j >> 2, 81)) : 0.95 + 0.12 * sandy;
  }
  pack(1, 9);
  // 2: sandstone: cross-bedded layers, pits, fine cracks
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i / S, y = j / S, k = j * S + i;
    const lay = Math.sin((y * 9 + 0.6 * fbp(x * 3, y * 3, 3, 3, 91)) * Math.PI * 2) * 0.5 + 0.5;
    const [f1, f2] = vor(x * 7, y * 7, 7, 101), crack = 1 - Math.min(1, (f2 - f1) / 0.06);
    const n = fbp(x * 12, y * 12, 12, 4, 111);
    Hh[k] = 0.45 * lay + 0.45 * n - 0.35 * crack * crack + 0.15 * hash(i, j, 121);
    Al[k] = 0.82 + 0.3 * lay * 0.6 + 0.2 * (n - 0.5) - 0.25 * crack * crack;
  }
  pack(2, 5);
  // 3: cracked clay: polygon plates, curled edges, dark cracks
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = i / S, y = j / S, k = j * S + i;
    const [f1, f2] = vor(x * 9 + 0.3 * fbp(x * 4, y * 4, 4, 2, 131), y * 9, 9, 141), e = f2 - f1;
    const crack = 1 - Math.min(1, e / 0.045), curl = Math.min(1, e / 0.25);
    Hh[k] = 0.7 - 0.65 * crack * crack + 0.12 * (1 - curl) * (1 - crack) + 0.05 * hash(i, j, 151);
    Al[k] = 1.04 + 0.06 * (fbp(x * 9, y * 9, 9, 2, 161) - 0.5) - 0.45 * crack * crack;
  }
  pack(3, 6);
  void rnd;
  return out;
}

// module worker entry
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) => {
    try {
      const R = bake(e.data);
      self.postMessage(R, [R.H.buffer, R.ALB.buffer, R.SPL.buffer, R.NLT.buffer, R.DET.buffer, R.ring.buffer, R.rocks.buffer, R.bushes.buffer, R.grass.buffer]);
    } catch (err) { self.postMessage({ error: String(err && err.stack || err) }); }
  };
}
