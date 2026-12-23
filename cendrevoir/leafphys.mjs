// Cendrevoir: how a leaf moves (pure maths, tested in Node; leaves.mjs keeps and draws them).
// A leaf is a light plate: the air pushes hard on its face and hardly at all along it, and it pushes ahead of the middle, so
// the leading edge is lifted. That alone makes a leaf rock from side to side and swoop, and a heavier one turn over and over;
// a twisted blade spins like a winged seed, a lopsided one goes down in a spiral. The same plate, on the ground, is tipped up
// and bowled along by a gust. One set of typed arrays, no allocation.

export const LEAFG = 9.81;
// p position, v velocity, q attitude (x y z w; the face's normal is the plate's y), w spin; per leaf: kn (9.81 / settling speed squared),
// ks (twist), kb (lopsided: strength), ba (which way), s (half its length)
export function makePlates(n) {
  const F = k => new Float32Array(n * k); return { n, p: F(3), v: F(3), q: F(4), w: F(3), kn: F(1), ks: F(1), kb: F(1), ba: F(1), kc: F(1), s: F(1) };
}
// what kind of faller: r four random numbers
export function character(A, i, s, r0, r1, r2, r3) {
  A.s[i] = s; const vt = 0.72 + 0.3 * r1; A.kn[i] = LEAFG / (vt * vt); A.ks[i] = (r1 - 0.5) * 2; A.kb[i] = 0.25 + r2 * 0.5; A.ba[i] = r3 * 6.283; A.kc[i] = 30 + 14 * r2;                       // most flutter
  if (r0 < 0.2) { A.ks[i] = (r3 < 0.5 ? -1 : 1) * (75 + 40 * r2); A.kb[i] = 0.7; A.kc[i] = 16; }                                                        // spins about its stalk
  else if (r0 < 0.42) { A.kb[i] = 2.2 + 1.6 * r2; A.ks[i] = (r3 < 0.5 ? -1 : 1) * (9 + 6 * r1); A.kc[i] = 22; }                                      // a spiral
  else if (r0 < 0.6) { A.kc[i] = 95 + 50 * r2; A.kn[i] *= 0.8; }                                                                                   // turns over and over
}
export function spin(A, i, dt) {                                                      // the attitude follows the spin
  const Q = A.q, j = i * 4, wx = A.w[i * 3] * dt * 0.5, wy = A.w[i * 3 + 1] * dt * 0.5, wz = A.w[i * 3 + 2] * dt * 0.5, x = Q[j], y = Q[j + 1], z = Q[j + 2], w = Q[j + 3];
  const a = x + wx * w + wy * z - wz * y, b = y + wy * w + wz * x - wx * z, c = z + wz * w + wx * y - wy * x, d = w - wx * x - wy * y - wz * z, l = 1 / Math.hypot(a, b, c, d); Q[j] = a * l; Q[j + 1] = b * l; Q[j + 2] = c * l; Q[j + 3] = d * l;
}
const WMAX = 26, K2 = 0.0022;                                                            // the spin's limit; the gyration radius squared (with the air the plate carries)
// one step in air moving at (ax, ay, az); wet: soaked leaves are heavier and drop straighter; gy: the ground (null: far below), returns true while it touches
export function stepPlate(A, i, dt, ax, ay, az, wet, gy) {
  const k = i * 3, j = i * 4, P = A.p, V = A.v, W = A.w, Q = A.q, qx = Q[j], qy = Q[j + 1], qz = Q[j + 2], qw = Q[j + 3];
  const nx = 2 * (qx * qy - qz * qw), ny = 1 - 2 * (qx * qx + qz * qz), nz = 2 * (qy * qz + qx * qw);
  const rx = V[k] - ax, ry = V[k + 1] - ay, rz = V[k + 2] - az, sp = Math.min(9, Math.sqrt(rx * rx + ry * ry + rz * rz)), vn = rx * nx + ry * ny + rz * nz, tx = rx - vn * nx, ty = ry - vn * ny, tz = rz - vn * nz, m = 1 / (1 + 1.1 * wet);
  const f = Math.max(-0.8 / dt * Math.abs(vn), Math.min(0.8 / dt * Math.abs(vn), A.kn[i] * m * vn * sp)), g = 1.9 * sp * m;
  V[k] -= (f * nx + g * tx) * dt; V[k + 1] -= (f * ny + g * ty + LEAFG) * dt; V[k + 2] -= (f * nz + g * tz) * dt;
  // the push ahead of the middle, the lopsided blade, the twist, the air's drag on turning
  const C = A.kc[i] * vn, ca = Math.cos(A.ba[i]), sa = Math.sin(A.ba[i]), bx = (1 - 2 * (qy * qy + qz * qz)) * ca + 2 * (qx * qz + qy * qw) * sa, by = 2 * (qx * qy + qz * qw) * ca + 2 * (qy * qz - qx * qw) * sa, bz = 2 * (qx * qz - qy * qw) * ca + (1 - 2 * (qx * qx + qy * qy)) * sa, B = A.kb[i] * vn * sp * 4, T = A.ks[i] * Math.abs(vn) * vn * 1.4;
  const wn = W[k] * nx + W[k + 1] * ny + W[k + 2] * nz, wl = Math.sqrt(W[k] * W[k] + W[k + 1] * W[k + 1] + W[k + 2] * W[k + 2]), D = (A.kc[i] > 60 ? 1.6 : A.kc[i] < 20 ? 5.5 : 3.2) * sp + 0.09 * wl;
  W[k] += (-C * (ty * nz - tz * ny) - B * (by * nz - bz * ny) + T * nx - D * W[k] - 1.2 * sp * wn * nx) * dt; W[k + 1] += (-C * (tz * nx - tx * nz) - B * (bz * nx - bx * nz) + T * ny - D * W[k + 1] - 1.2 * sp * wn * ny) * dt; W[k + 2] += (-C * (tx * ny - ty * nx) - B * (bx * ny - by * nx) + T * nz - D * W[k + 2] - 1.2 * sp * wn * nz) * dt;
  { const l = Math.sqrt(W[k] * W[k] + W[k + 1] * W[k + 1] + W[k + 2] * W[k + 2]); if (l > WMAX) { const u = WMAX / l; W[k] *= u; W[k + 1] *= u; W[k + 2] *= u; } }
  P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt; spin(A, i, dt); if (gy === null) return false;
  // on the ground: tip, stalk and both sides strike it, bounce a little and drag
  if (P[k + 1] - gy > A.s[i]) return false; let hit = false, deep = 0;
  const X = Q[j], Y = Q[j + 1], Z = Q[j + 2], U = Q[j + 3], L = A.s[i] * 0.85;
  for (let c = 0; c < 4; c++) {
    const lx = c === 2 ? L * 0.8 : c === 3 ? -L * 0.8 : 0, lz = c === 0 ? L : c === 1 ? -L : 0, ex = (1 - 2 * (Y * Y + Z * Z)) * lx + 2 * (X * Z + Y * U) * lz, ey = 2 * (X * Y + Z * U) * lx + 2 * (Y * Z - X * U) * lz, ez = 2 * (X * Z - Y * U) * lx + (1 - 2 * (X * X + Y * Y)) * lz;
    const d = gy - (P[k + 1] + ey); if (d < 0) continue; hit = true; if (d > deep) deep = d;
    const ux = V[k] + W[k + 1] * ez - W[k + 2] * ey, uy = V[k + 1] + W[k + 2] * ex - W[k] * ez, uz = V[k + 2] + W[k] * ey - W[k + 1] * ex; if (uy > 0) continue;
    const jn = -1.12 * uy / (1 + (ex * ex + ez * ez) / K2); V[k + 1] += jn; W[k] -= ez * jn / K2; W[k + 2] += ex * jn / K2;
    const ul = Math.sqrt(ux * ux + uz * uz); if (ul < 1e-4) continue; const jt = Math.min((0.5 + 0.5 * wet) * (jn + 0.012), ul / (1 + (ey * ey) / K2 + 0.4)) / ul, jx = -ux * jt, jz = -uz * jt; V[k] += jx; V[k + 2] += jz;
    W[k] += ey * jz / K2; W[k + 1] += (ez * jx - ex * jz) / K2; W[k + 2] -= ey * jx / K2;
  }
  if (deep > 0) P[k + 1] += deep * 0.8; return hit;
}

// ------------------------------------------------ the air near the ground
// gusts travel downwind as patches some metres across: 0.4 in the lulls to about 2 in a gust, times the street wind (wind.mjs blow)
export function gust(x, z, t, dx, dz) {
  const a = (x * dx + z * dz) * 0.3 - t * 0.85, c = x * -dz + z * dx, n = Math.sin(a + 1.6 * Math.sin(c * 0.21 + t * 0.12)) * Math.sin(a * 0.37 + c * 0.17 + 2 + t * 0.05), m = n > 0 ? n * n : 0; return 0.42 + 0.22 * Math.sin(a * 2.3 + c * 0.5) * Math.sin(t * 0.7 + c) + 1.75 * m; }
// the lee of a corner: the wind goes on past the side of a house and turns back behind it, in an eddy a couple of metres across.
// plots: { cx, cz, ux, uz, hw, hd }; free(x, z): open ground. Returns [{ x, z, s (which way round), r }]
export function eddies(plots, dx, dz, free) {
  const out = [];
  for (const o of plots) { if (o.under || o.church) continue; const ax = [o.ux, o.uz], az = [-o.uz, o.ux];
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const f of [0, 1]) {
      const l = f ? az : ax, s = f ? ax : az, ls = f ? b : a, ss = f ? a : b, lx = l[0] * ls, lz = l[1] * ls, sx = s[0] * ss, sz = s[1] * ss, le = lx * dx + lz * dz, si = sx * dx + sz * dz; if (le < 0.35 || si > 0.4) continue;   // l: the sheltered face, s: the side the wind runs along
      const cx = o.cx + ax[0] * a * o.hw + az[0] * b * o.hd, cz = o.cz + ax[1] * a * o.hw + az[1] * b * o.hd, x = cx + lx * 0.95 - sx * 0.6, z = cz + lz * 0.95 - sz * 0.6;
      if (!free(x, z) || !free(x + lx * 0.7, z + lz * 0.7) || !free(cx + sx * 0.8 + lx * 0.5, cz + sz * 0.8 + lz * 0.5) || !free(cx + sx * 0.7 - lx * 1.5, cz + sz * 0.7 - lz * 1.5)) continue;
      const w = sz * dx - sx * dz; out.push({ x, z, s: w >= 0 ? 1 : -1, r: 0.85 }); } }
  return out;
}
