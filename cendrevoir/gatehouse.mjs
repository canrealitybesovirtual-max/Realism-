// Cendrevoir: the ways out of the town (drawn into the town mesh, with their colliders; the swinging leaves are gates.mjs).
// - the two land gates are carriage ways through the gatehouse and the wall: a round arch each end, stone sides, a boarded
//   ceiling on oak beams, setts underfoot, a crenellated fore-gate standing proud of the wall outside;
// - the postern in the north wall at the end of the churchyard walk; the passages through the water gates' towers that carry
//   the wharves out to the towpath (west) and the lockside out to the ramp down to it (east).
import { hexRGB } from './build.mjs';
import { GATE, POSTERN, TOWGATE, EDGE, towY } from './outland.mjs';
import { GROOM, WY } from './wallwalk.mjs';

const mul = (c, k) => c.map(v => v * k);
// a box with a doorway through it: axis 'x' = you walk along x, the opening spans z a..b; 'z' the other way; y0h..y1h its height
export function boxHole(H, A, cols, mat, x0, z0, x1, z1, y0, y1, col, faces, axis, a, b, y0h, y1h, tag, floor = null) {
  const B = (xa, za, xb, zb, ya, yb, f) => { if (xb - xa < 1e-4 || zb - za < 1e-4 || yb - ya < 1e-4) return; H.abox(A, mat, xa, za, xb, zb, ya, yb, col, f); cols.push({ t: 'box', c: [(xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2], h: [(xb - xa) / 2, (yb - ya) / 2, (zb - za) / 2], yaw: 0, tag }); };
  const X = axis === 'x', rm = (f, s) => [...f].filter(c => !s.includes(c)).join(''), lo = X ? 's' : 'w', hi = X ? 'n' : 'e';   // (build.mjs obox faces: n = +z, s = -z)
  if (X) { B(x0, z0, x1, a, y0, y1, rm(faces, hi)); B(x0, b, x1, z1, y0, y1, rm(faces, lo)); B(x0, a, x1, b, y1h, y1, rm(faces, lo + hi + 'b')); B(x0, a, x1, b, y0, y0h, rm(faces, lo + hi + 't')); }
  else { B(x0, z0, a, z1, y0, y1, rm(faces, hi)); B(b, z0, x1, z1, y0, y1, rm(faces, lo)); B(a, z0, b, z1, y1h, y1, rm(faces, lo + hi + 'b')); B(a, z0, b, z1, y0, y0h, rm(faces, lo + hi + 't')); }
  const Q = (p, n, k = 0.8) => A.quad(mat, ...p, mul(col, k), n);                   // the reveal: sides, lintel, floor
  if (X) { Q([[x0, y0h, a], [x0, y1h, a], [x1, y1h, a], [x1, y0h, a]], [0, 0, 1]); Q([[x0, y0h, b], [x0, y1h, b], [x1, y1h, b], [x1, y0h, b]], [0, 0, -1]); Q([[x0, y1h, a], [x1, y1h, a], [x1, y1h, b], [x0, y1h, b]], [0, -1, 0], 0.6); }
  else { Q([[a, y0h, z0], [a, y1h, z0], [a, y1h, z1], [a, y0h, z1]], [1, 0, 0]); Q([[b, y0h, z0], [b, y1h, z0], [b, y1h, z1], [b, y0h, z1]], [-1, 0, 0]); Q([[a, y1h, z0], [b, y1h, z0], [b, y1h, z1], [a, y1h, z1]], [0, -1, 0], 0.6); }
  const [xa, za, xb, zb] = X ? [x0, a, x1, b] : [a, z0, b, z1]; A.quad(floor || mat, [xa, y0h, za], [xb, y0h, za], [xb, y0h, zb], [xa, y0h, zb], floor ? [0.86, 0.86, 0.86] : mul(col, 0.8), [0, 1, 0]);
}
// a gatehouse's body (the house kit's block for it) with the carriage way through it, out to the fore-gate's face
export function gateBody(H, A, cols, p, wall, col, yb, e) {
  const [x0, z0, x1, z1] = p.lm.box, gx = (x0 + x1) / 2, h = GATE.half, T = GATE.top, zO = GATE.zOut, W = GATE.w, ys = GATE.ys, N = 14;
  const st = hexRGB('#cfc6b4'), oak = [1.25, 1.0, 0.78], B = (mat, xa, za, xb, zb, ya, yb2, c, f, solid = true) => { H.abox(A, mat, xa, za, xb, zb, ya, yb2, c, f); if (solid) cols.push({ t: 'box', c: [(xa + xb) / 2, (ya + yb2) / 2, (za + zb) / 2], h: [(xb - xa) / 2, (yb2 - ya) / 2, (zb - za) / 2], yaw: 0, tag: 'gatehouse' }); };
  // (the wall-walk goes through the gatehouse over the carriage way: a guard room is left out of it, wallwalk.mjs draws its inside)
  const gz0 = z1 - GROOM.d1, gz1 = z1 - GROOM.d0; for (const [xa, xb, y0, f] of [[x0, gx - h, yb, 'we'], [gx + h, x1, yb, 'we'], [gx - h, gx + h, T, '']]) { if (y0 < WY) B(wall, xa, z0, xb, z1, y0, WY, col, f); B(wall, xa, z0, xb, z1, GROOM.y1, e, col, f); B(wall, xa, z0, xb, gz0, WY, GROOM.y1, col, f); B(wall, xa, gz1, xb, z1, WY, GROOM.y1, col, f); }
  // each end's wall: the arch cut out of it (a fan of quads from the arch to the rectangle round it), then plain wall
  const end = (zf, n, xa, xb, top, c) => {
    const V = (x, y) => [x, y, zf], f = [0, 0, n];
    A.quad(wall, V(xa, yb), V(xa, top), V(gx - W, top), V(gx - W, yb), c, f); A.quad(wall, V(gx + W, yb), V(gx + W, top), V(xb, top), V(xb, yb), c, f);
    for (let i = 0; i < N; i++) { const t0 = Math.PI * i / N, t1 = Math.PI * (i + 1) / N, a = [gx - W * Math.cos(t0), ys + W * Math.sin(t0)], b = [gx - W * Math.cos(t1), ys + W * Math.sin(t1)]; A.quad(wall, V(...a), V(a[0], top), V(b[0], top), V(...b), c, f); }
  };
  // the arch's thickness at each end: jambs and soffit between the outer face and the passage (d deep)
  const arch = (za, zb, n) => {
    const c = mul(st, 0.82);
    for (const s of [-1, 1]) { const x = gx + s * W; A.quad(wall, [x, 0, za], [x, ys, za], [x, ys, zb], [x, 0, zb], c, [-s, 0, 0]); const xw = gx + s * (W + h) / 2; cols.push({ t: 'box', c: [xw, T / 2, (za + zb) / 2], h: [(h - W) / 2, T / 2, Math.abs(zb - za) / 2], yaw: 0, tag: 'gatehouse' }); }
    for (let i = 0; i < N; i++) { const t0 = Math.PI * i / N, t1 = Math.PI * (i + 1) / N, m = (t0 + t1) / 2, x0a = gx - W * Math.cos(t0), y0a = ys + W * Math.sin(t0), x1a = gx - W * Math.cos(t1), y1a = ys + W * Math.sin(t1); A.quad(wall, [x0a, y0a, za], [x0a, y0a, zb], [x1a, y1a, zb], [x1a, y1a, za], mul(c, 0.85), [Math.cos(m), -Math.sin(m), 0]); }
    const zi = n < 0 ? Math.max(za, zb) : Math.min(za, zb); { const V = (x, y) => [x, y, zi], f = [0, 0, -n];                             // the back of it, seen from the passage
      for (const s of [-1, 1]) A.quad(wall, V(gx + s * h, 0), V(gx + s * h, T), V(gx + s * W, T), V(gx + s * W, 0), mul(col, 0.75), f);
      for (let i = 0; i < N; i++) { const t0 = Math.PI * i / N, t1 = Math.PI * (i + 1) / N, a = [gx - W * Math.cos(t0), ys + W * Math.sin(t0)], b = [gx - W * Math.cos(t1), ys + W * Math.sin(t1)]; A.quad(wall, V(...a), V(a[0], T), V(b[0], T), V(...b), mul(col, 0.75), f); } }
    cols.push({ t: 'box', c: [gx, (ys + W + T) / 2 + 0.1, (za + zb) / 2], h: [W, (T - ys - W) / 2, Math.abs(zb - za) / 2], yaw: 0, tag: 'gatehouse' });
  };
  end(z0, -1, x0, x1, e, col); arch(z0, z0 + 0.8, -1);
  // the outer face over the wall, the fore-gate: a block 9.4 m wide standing 20 cm proud of the town wall, with merlons and a machicolated band
  const fw = 4.7, fh = 8.3; A.quad(wall, [x0, 5.9, z1], [x0, e, z1], [x1, e, z1], [x1, 5.9, z1], col, [0, 0, 1]);
  B(wall, gx - fw, z1, gx - h, zO, -0.4, fh, col, 'we'); B(wall, gx + h, z1, gx + fw, zO, -0.4, fh, col, 'we'); B(wall, gx - h, z1, gx + h, zO, T, fh, col, ''); H.abox(A, 'stone', gx - fw, z1, gx + fw, zO, fh - 0.02, fh, st, 't');
  end(zO, 1, gx - fw, gx + fw, fh, col); arch(zO - 0.9, zO, 1);
  for (let k = 0; k < 9; k++) { const x = gx - fw + 0.5 + k * (2 * fw - 1) / 8; H.abox(A, 'stone', x - 0.14, zO, x + 0.14, zO + 0.24, fh - 1.05, fh - 0.62, mul(st, 0.9), 'bsew'); }   // corbels under the parapet's band
  H.abox(A, 'stone', gx - fw - 0.06, zO - 0.2, gx + fw + 0.06, zO + 0.28, fh - 0.62, fh + 0.05, st, 'tbsewn');
  for (let k = 0; k < 5; k++) { const x = gx - fw + 0.75 + k * (2 * fw - 1.5) / 4; H.abox(A, 'stone', x - 0.62, zO - 0.12, x + 0.62, zO + 0.28, fh + 0.05, fh + 1.0, mul(st, 0.96), 'tnsew'); }
  // the passage: sides, ceiling boards on beams, setts with a pair of granite wheel tracks
  const zp0 = z0 + 0.8, zp1 = zO - 0.9;
  for (const s of [-1, 1]) { A.quad(wall, [gx + s * h, -0.05, zp0], [gx + s * h, T, zp0], [gx + s * h, T, zp1], [gx + s * h, -0.05, zp1], mul(col, 0.72), [-s, 0, 0]); H.abox(A, 'stone', gx + s * (h - 0.1) - 0.1, zp0, gx + s * (h - 0.1) + 0.1, zp1 - 2.55, 0, 0.34, mul(st, 0.8), 'tewns'); }
  A.quad('wood', [gx - h, T, zp0], [gx + h, T, zp0], [gx + h, T, zp1], [gx - h, T, zp1], mul(oak, 0.7), [0, -1, 0]);
  for (let k = 0; k < 6; k++) { const z = zp0 + 0.6 + k * (zp1 - zp0 - 1.2) / 5; H.abox(A, 'wood', gx - h, z - 0.13, gx + h, z + 0.13, T - 0.3, T, oak, 'bns'); }
  A.quad('setts', [gx - h, 0.004, z0 - 0.02], [gx + h, 0.004, z0 - 0.02], [gx + h, 0.004, zO + 0.02], [gx - h, 0.004, zO + 0.02], [0.92, 0.92, 0.92], [0, 1, 0]);
  for (const s of [-1, 1]) A.quad('flags', [gx + s * 0.78 - 0.24, 0.009, z0], [gx + s * 0.78 + 0.24, 0.009, z0], [gx + s * 0.78 + 0.24, 0.009, zO], [gx + s * 0.78 - 0.24, 0.009, zO], [0.9, 0.88, 0.85], [0, 1, 0]);
}
// a dressed surround for the small doorways: jambs, lintel (d proud of the face at `at`, facing n along the axis)
export function dressDoor(H, A, axis, at, n, a, b, y0, y1, col = hexRGB('#d2c9b6'), d = 0.06, w = 0.2) {
  const lo = Math.min(at, at + n * d), hi = Math.max(at, at + n * d), box = (s0, s1, ya, yb) => (axis === 'x' ? H.abox(A, 'stone', lo, s0, hi, s1, ya, yb, col, 'tbnsew') : H.abox(A, 'stone', s0, lo, s1, hi, ya, yb, col, 'tbnsew'));
  box(a - w, a, y0, y1); box(b, b + w, y0, y1); box(a - w - 0.06, b + w + 0.06, y1, y1 + 0.3);
}
