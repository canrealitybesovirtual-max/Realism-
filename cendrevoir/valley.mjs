// Cendrevoir: the valley round the town, filled in (backdrop, step 5b).
// The far terrain (build.mjs buildFar) is a coarse polar grid; this module adds what stands on it, seen from the
// town and the Belvedere:
// - the Chateau du Haut-Val: a red-sandstone ruin on a level summit 650 m north (174 m up), its knoll built finer
//   than the far grid, a crag of bare rock under its walls, an outer ward with a gate tower, a bastion and a chapel,
//   the keep with machicolations, the roofless hall with a tree growing in it, a lane winding up through the vines;
// - woods (firs high on the ridges, beech and oak in October colours lower down and on the castle's knoll), hedges
//   on the valley floor with field trees, Lombardy poplars along the canal beyond the walls, orchards near the town;
// - roads (the valley road, the castle lane, the roads out of the two south gates), two wine villages with their
//   churches, farms on the valley floor.
// buildValley(P) is pure (Node tests count it); makeValley puts it in the scene: baked-haze parts in the far grid's
// materials (M.hills, M.vines), the rest in M.valley (haze per pixel), trees and hedges instanced (one draw a kind).
import { hexRGB, farRadii, FAR_NA, inCastleHill, farSkip, farKind, farCol, farHazed } from './build.mjs';
import { rimR, outH, LIMIT } from './outland.mjs';
import { HOUSES, SQUARE, STREET, UPLANES } from './upplan.mjs';
import { layoutLand } from './outlay.mjs';
import { upCell, upGroundY, upBand, upWood, upDist, ONWARD } from './upland.mjs';

const UP = [0, 1, 0];
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

class G {                                 // flat-shaded triangle soup with vertex colours
  constructor() { this.p = []; this.n = []; this.c = []; }
  tri(a, b, c, col, face) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
    nx /= l; ny /= l; nz /= l;
    if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); }
  }
  quad(a, b, c, d, col, face) { this.tri(a, b, c, col, face); this.tri(a, c, d, col, face); }
  // box from (x0, z0) to (x1, z1); faces t (top), n (-z), s (+z), w (-x), e (+x), b (bottom)
  box(x0, z0, x1, z1, y0, y1, col, faces = 'tnsew') {
    const q = (a, b, c, d, f, k = 1) => this.quad(a, b, c, d, k === 1 ? col : col.map(v => v * k), f);
    if (faces.includes('t')) q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], UP, 1.06);
    if (faces.includes('b')) q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], 0.7);
    if (faces.includes('n')) q([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], 0.86);
    if (faces.includes('s')) q([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], [0, 0, 1]);
    if (faces.includes('w')) q([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], [-1, 0, 0], 0.92);
    if (faces.includes('e')) q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], 0.92);
  }
  // a cone / pyramid round (x, z): n sides, radius r at y0, apex at y1
  cone(x, z, r, y0, y1, n, col, a0 = 0) {
    for (let k = 0; k < n; k++) {
      const a = a0 + 2 * Math.PI * k / n, b = a0 + 2 * Math.PI * (k + 1) / n, m = (a + b) / 2;
      this.tri([x + r * Math.cos(a), y0, z + r * Math.sin(a)], [x, y1, z], [x + r * Math.cos(b), y0, z + r * Math.sin(b)], col, [Math.cos(m), r / (y1 - y0), Math.sin(m)]);
    }
  }
}

// ---------------------------------------------------------------- the ground as drawn
// The far grid's facets (two triangles a b c / a c d per quad), so whatever stands on it stands on what is drawn;
// on the castle's knoll the finer patch follows valleyY itself; inside the grid's first ring the walkable land.
function groundFn(P) {
  const radii = farRadii(), NA = FAR_NA, Y = P.valleyY;
  const pt = (j, k) => { const a = 2 * Math.PI * (k % NA) / NA, r = radii[j], x = r * Math.cos(a), z = r * Math.sin(a); return [x, Y(x, z), z]; };
  return (x, z) => {
    const r = Math.hypot(x, z); if (r < rimR()) return outH(x, z);                  // our own land (outland.mjs)
    const u = upGroundY(x, z); if (u !== null && u !== undefined) return u;         // the hill and the village you can walk (upland.mjs)
    if (inCastleHill(x, z)) return Y(x, z);
    let j = 0; while (j + 2 < radii.length && radii[j + 1] <= r) j++;
    let ang = Math.atan2(z, x); if (ang < 0) ang += 2 * Math.PI; const k = Math.floor(ang / (2 * Math.PI / NA));
    const a = pt(j, k), b = pt(j, k + 1), c = pt(j + 1, k + 1), d = pt(j + 1, k);
    if (farSkip((a[0] + c[0]) / 2, (a[2] + c[2]) / 2)) return 0;                // the canal's band: the flat far ground
    const bary = (p, q, s) => {
      const det = (q[2] - s[2]) * (p[0] - s[0]) + (s[0] - q[0]) * (p[2] - s[2]);
      const l1 = ((q[2] - s[2]) * (x - s[0]) + (s[0] - q[0]) * (z - s[2])) / det, l2 = ((s[2] - p[2]) * (x - s[0]) + (p[0] - s[0]) * (z - s[2])) / det;
      return [l1, l2, 1 - l1 - l2];
    };
    let w = bary(a, b, c); if (Math.min(...w) < -1e-6) { const v = bary(a, c, d); return v[0] * a[1] + v[1] * c[1] + v[2] * d[1]; }
    return w[0] * a[1] + w[1] * b[1] + w[2] * c[1];
  };
}

// ---------------------------------------------------------------- the castle's knoll: the far grid's quads round it, finer
function buildKnoll(P, out) {
  const radii = farRadii(), NA = FAR_NA, Y = P.valleyY, NR = 4, NK = 2;
  const at = (j, k) => { const a = 2 * Math.PI * k / NA, r = radii[j]; return [r * Math.cos(a), r * Math.sin(a)]; };
  const cen = (j, k) => { const p = at(j, k), q = at(j + 1, k + 1); return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; };
  const inP = (j, k) => j >= 0 && j + 1 < radii.length && !upCell(j, k) && inCastleHill(...cen(j, ((k % NA) + NA) % NA));
  for (let j = 0; j + 1 < radii.length; j++) for (let k = 0; k < NA; k++) {
    if (!inP(j, k)) continue;
    // a point at (s radial, t angular) in 0..1; on an edge whose neighbour is coarse, the straight line it draws
    const corner = (s, t) => { const p = at(j + s, k + t); return Y(p[0], p[1]); };
    const pos = (s, t) => {
      const a = 2 * Math.PI * (k + t) / NA, r = radii[j] + (radii[j + 1] - radii[j]) * s, x = r * Math.cos(a), z = r * Math.sin(a);
      let y = Y(x, z);
      if (s === 0 && !inP(j - 1, k)) y = corner(0, 0) * (1 - t) + corner(0, 1) * t;
      if (s === 1 && !inP(j + 1, k)) y = corner(1, 0) * (1 - t) + corner(1, 1) * t;
      if (t === 0 && !inP(j, k - 1)) y = corner(0, 0) * (1 - s) + corner(1, 0) * s;
      if (t === 1 && !inP(j, k + 1)) y = corner(0, 1) * (1 - s) + corner(1, 1) * s;
      return [x, y, z];
    };
    for (let a = 0; a < NR; a++) for (let b = 0; b < NK; b++) {
      const v0 = pos(a / NR, b / NK), v1 = pos(a / NR, (b + 1) / NK), v2 = pos((a + 1) / NR, (b + 1) / NK), v3 = pos((a + 1) / NR, b / NK);
      const cx = (v0[0] + v2[0]) / 2, cz = (v0[2] + v2[2]) / 2, cy = (v0[1] + v1[1] + v2[1] + v3[1]) / 4;
      const slope = Math.abs(v2[1] - v0[1]) / Math.hypot(v2[0] - v0[0], v2[2] - v0[2]), kind = farKind(cx, cz, cy, slope);
      (kind === 'vine' ? out.vines : out.hills).quad(v0, v1, v2, v3, farHazed(farCol(kind, cx, cz), Math.hypot(cx, cz)), UP);
    }
  }
}

// ---------------------------------------------------------------- the Chateau du Haut-Val
// The castle stands at the front of the knoll's level summit (22 m toward the town), so its walls show over the brow.
const castleAt = P => ({ x: P.VALLEY.chateau.x, z: P.VALLEY.chateau.z + 22 });
// Sizes from Alsace hill castles (keeps 9-11 m square, 25-35 m tall; wards 60-110 m long). +z faces the town.
// Faces never seen from the town (the north backs) are left out.
function buildCastle(P, A) {
  const ch = castleAt(P), X = x => ch.x + x, Z = z => ch.z + z, g = (x, z) => P.valleyY(X(x), Z(z)), gy = g(0, 0);
  const hc = h => farHazed(hexRGB(h), 650), st = hc('#b6826a'), st2 = hc('#a37460'), st3 = hc('#9a6a58'), dark = hc('#2b2421');
  const rock = hc('#8c6b5c'), rock2 = hc('#7b5e52'), roofC = hc('#4a5560'), tile = hc('#8a4a35'), ivy = hc('#3c4a2e');
  const mul = (c, k) => c.map(v => v * k);
  const W = (x, y, z) => [X(x), y, Z(z)];
  const Q = (a, b, c, d, col, n) => A.quad(W(...a), W(...b), W(...c), W(...d), col, n);
  const T = (a, b, c, col, n) => A.tri(W(...a), W(...b), W(...c), col, n);
  const box = (x0, z0, x1, z1, y0, y1, col, faces) => A.box(X(x0), Z(z0), X(x1), Z(z1), y0, y1, col, faces);
  // a wall from a to b with a ragged top (pieces of ~3 m), both faces; ground taken along it
  function wall(a, b, h, t, col, ragged = 2.5, base = null) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 3)), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, nx = uz, nz = -ux;
    let prev = null;
    for (let i = 0; i < n; i++) {
      const s0 = L * i / n, s1 = L * (i + 1) / n, p0 = [a[0] + ux * s0, a[1] + uz * s0], p1 = [a[0] + ux * s1, a[1] + uz * s1];
      const foot = base ?? Math.max(g(...p0), g(...p1)), top = foot + h - rnd() * ragged, yb = Math.min(g(...p0), g(...p1)) - 4;
      const P0 = (d, y) => [p0[0] + nx * d, y, p0[1] + nz * d], P1 = (d, y) => [p1[0] + nx * d, y, p1[1] + nz * d];
      Q(P0(0, yb), P0(0, top), P1(0, top), P1(0, yb), col, [nx, 0, nz]);
      Q(P0(-t, yb), P0(-t, top), P1(-t, top), P1(-t, yb), mul(col, 0.8), [-nx, 0, -nz]);
      Q(P0(0, top), P0(-t, top), P1(-t, top), P1(0, top), mul(col, 1.08), UP);
      if (prev !== null && Math.abs(prev - top) > 0.05) { const lo = Math.min(prev, top), hi = Math.max(prev, top); Q(P0(0, lo), P0(0, hi), P0(-t, hi), P0(-t, lo), mul(col, 0.9), [prev > top ? ux : -ux, 0, prev > top ? uz : -uz]); }
      prev = top;
      if (rnd() < 0.18) { const u = 0.3 + rnd() * 0.4, y = foot + 1 + rnd() * (top - foot - 3); Q([p0[0] + ux * L / n * u + nx * 0.05, y, p0[1] + uz * L / n * u + nz * 0.05], [p0[0] + ux * L / n * u + nx * 0.05, y + 2.6, p0[1] + uz * L / n * u + nz * 0.05], [p0[0] + ux * L / n * (u + 0.35) + nx * 0.05, y + 2.2, p0[1] + uz * L / n * (u + 0.35) + nz * 0.05], [p0[0] + ux * L / n * (u + 0.35) + nx * 0.05, y, p0[1] + uz * L / n * (u + 0.35) + nz * 0.05], ivy, [nx, 0, nz]); }   // ivy
    }
  }
  // round tower: n sides, roofed (cone) or ruined (ragged, open top)
  function tower(x, z, r, h, roofed, col = st, n = 10) {
    const foot = g(x, z);
    for (let k = 0; k < n; k++) {
      const a0 = 2 * Math.PI * (k - 0.5) / n, a1 = 2 * Math.PI * (k + 0.5) / n, am = (a0 + a1) / 2; if (Math.sin(am) < -0.55) continue;   // the north back
      const top = gy + h - (roofed ? 0 : rnd() * 3.5), yb = foot - 6;
      const p0 = [x + r * Math.cos(a0), z + r * Math.sin(a0)], p1 = [x + r * Math.cos(a1), z + r * Math.sin(a1)];
      Q([p0[0], yb, p0[1]], [p0[0], top, p0[1]], [p1[0], top, p1[1]], [p1[0], yb, p1[1]], k % 2 ? col : mul(col, 0.95), [Math.cos(am), 0, Math.sin(am)]);
      if (!roofed) Q([p0[0], top, p0[1]], [x + (r - 1.4) * Math.cos(a0), top, z + (r - 1.4) * Math.sin(a0)], [x + (r - 1.4) * Math.cos(a1), top, z + (r - 1.4) * Math.sin(a1)], [p1[0], top, p1[1]], mul(col, 1.08), UP);
      if (Math.sin(am) > 0.2 && k % 3 === 0) { const y = gy + h * 0.55, m0 = am - 0.06, m1 = am + 0.06, R = r + 0.03; Q([x + R * Math.cos(m0), y, z + R * Math.sin(m0)], [x + R * Math.cos(m0), y + 1.8, z + R * Math.sin(m0)], [x + R * Math.cos(m1), y + 1.8, z + R * Math.sin(m1)], [x + R * Math.cos(m1), y, z + R * Math.sin(m1)], dark, [Math.cos(am), 0, Math.sin(am)]); }   // slits
    }
    if (roofed) { A.cone(X(x), Z(z), r + 0.6, gy + h, gy + h + r * 2.1, n, roofC); box(x - 0.15, z - 0.15, x + 0.15, z + 0.15, gy + h + r * 2.1, gy + h + r * 2.1 + 1.6, roofC, 'tnsew'); }
    else Q([x - r + 1.4, gy + h - 4, z], [x - r + 1.4, gy + h - 4, z + 0.01], [x + r - 1.4, gy + h - 4, z + 0.01], [x + r - 1.4, gy + h - 4, z], dark, UP);
  }

  // the crag: bare red sandstone breaking out of the knoll under the inner ward's south and east walls
  const ring = [[-24, 4], [-22, -14], [-8, -20], [14, -19], [30, -10], [32, 6], [20, 16], [6, 18], [-2, 18], [-14, 14], [-24, 4]];
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i], b = ring[i + 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; if (mz < -12 && mx < 20) continue;   // the north back
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 4)), nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
    for (let m = 0; m < n; m++) {
      const t0 = m / n, t1 = (m + 1) / n, o0 = 2.5 + rnd() * 2.5, o1 = 2.5 + rnd() * 2.5;
      const p0 = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], p1 = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      const q0 = [p0[0] + nx * o0, p0[1] + nz * o0], q1 = [p1[0] + nx * o1, p1[1] + nz * o1], top = gy + 0.4, bot0 = g(...q0) - 9 - rnd() * 6, bot1 = g(...q1) - 9 - rnd() * 6;
      const sh = rnd() < 0.5 ? rock : rock2;
      Q([q0[0], bot0, q0[1]], [q0[0] + nx * 0.6, top - 2.5, q0[1] + nz * 0.6], [q1[0] + nx * 0.6, top - 2.5, q1[1] + nz * 0.6], [q1[0], bot1, q1[1]], sh, [nx, 0.2, nz]);
      Q([q0[0] + nx * 0.6, top - 2.5, q0[1] + nz * 0.6], [p0[0], top, p0[1]], [p1[0], top, p1[1]], [q1[0] + nx * 0.6, top - 2.5, q1[1] + nz * 0.6], mul(sh, 1.1), [nx, 1, nz]);
    }
  }
  // inner ward: curtain wall round the summit; the inner gatehouse sits in its south stretch
  for (let i = 0; i + 1 < ring.length; i++) if (!(ring[i][0] === 6 && ring[i + 1][0] === -2)) wall(ring[i], ring[i + 1], 9, 2, i % 3 ? st : st2, 2.5, gy);
  // the keep (bergfried): 10 m square, 31 m, slit windows, a corbelled parapet, machicolations, merlons, one corner broken
  const kx0 = -11, kz0 = -9, kx1 = -1, kz1 = 1, kt = gy + 31;
  box(kx0, kz0, kx1, kz1, gy - 5, kt - 2.5, st, 'sew');
  box(kx0, kz0, kx1 - 3.2, kz1, kt - 2.5, kt, st, 'swe'); box(kx1 - 3.2, kz0, kx1, kz1, kt - 2.5, kt - 5.5, st, 'set');   // the broken corner
  box(kx0 - 0.8, kz0 - 0.8, kx1 - 3.2, kz1 + 0.8, kt - 1.2, kt, mul(st, 1.06), 'tswb');
  for (let u = kx0 - 0.5; u < kx1 - 3.6; u += 1.15) box(u, kz1, u + 0.5, kz1 + 0.8, kt - 2.6, kt - 1.2, st3, 'swe');   // machicolation corbels
  for (let v = kz0 - 0.5; v < kz1 + 0.6; v += 1.15) box(kx0 - 0.8, v, kx0, v + 0.5, kt - 2.6, kt - 1.2, st3, 'snw');
  for (let u = kx0 - 0.8 + 0.4; u < kx1 - 4.6; u += 2.9) box(u, kz1 - 0.2, u + 1.7, kz1 + 0.8, kt, kt + 1.9, st, 'tsew');
  for (let v = kz0 - 0.4; v < kz1; v += 2.9) box(kx0 - 0.8, v, kx0 + 0.2, v + 1.7, kt, kt + 1.9, st, 'tsnw');
  for (const y of [gy + 9, gy + 16, gy + 23]) for (const u of [-8.5, -6, -3.5]) {   // slits (dark, a hand's depth proud)
    Q([u - 0.35, y, kz1 + 0.03], [u - 0.35, y + 1.8, kz1 + 0.03], [u + 0.35, y + 1.8, kz1 + 0.03], [u + 0.35, y, kz1 + 0.03], dark, [0, 0, 1]);
    const w = u + 3;
    for (const xs of [kx0 - 0.03, kx1 + 0.03]) Q([xs, y, w - 0.35], [xs, y + 1.8, w - 0.35], [xs, y + 1.8, w + 0.35], [xs, y, w + 0.35], dark, [Math.sign(xs - kx0 - 5), 0, 0]);
  }
  Q([-7.2, gy + 12, kz1 + 0.04], [-7.2, gy + 15, kz1 + 0.04], [-4.8, gy + 15, kz1 + 0.04], [-4.8, gy + 12, kz1 + 0.04], dark, [0, 0, 1]);   // the high entrance
  T([-7.2, gy + 15, kz1 + 0.04], [-6, gy + 16.2, kz1 + 0.04], [-4.8, gy + 15, kz1 + 0.04], dark, [0, 0, 1]);
  // the hall (palas) along the east: roofless, two rows of empty pointed windows, gables, a chimney stack, the west gable broken
  const hx0 = 6, hx1 = 27, hz0 = -14, hz1 = -2, ht = gy + 14;
  wall([hx0, hz1], [hx1, hz1], 14, 1.6, st2, 1.2, gy);
  wall([hx1, hz0], [hx0, hz0], 14, 1.6, st2, 1.2, gy);
  for (const [x, apex] of [[hx1, 9], [hx0, 4]]) {
    Q([x, gy - 4, hz0], [x, ht, hz0], [x, ht, hz1], [x, gy - 4, hz1], mul(st2, 0.85), [Math.sign(x - 16), 0, 0]);
    T([x, ht, hz0], [x, ht + apex, (hz0 + hz1) / 2 + (apex < 6 ? 2 : 0)], [x, ht, hz1], mul(st2, 0.85), [Math.sign(x - 16), 0, 0]);
  }
  box(hx1 - 0.2, -9, hx1 + 1.2, -6.6, ht, ht + 12, st3, 'tsew');                  // chimney stack on the east gable
  for (const [y, hgt] of [[gy + 4, 2.4], [gy + 9.5, 2.8]]) for (let x = hx0 + 2.5; x < hx1 - 1.5; x += 3.6) {
    const z = hz1 + 0.04;
    Q([x - 0.6, y, z], [x - 0.6, y + hgt, z], [x + 0.6, y + hgt, z], [x + 0.6, y, z], dark, [0, 0, 1]);
    T([x - 0.6, y + hgt, z], [x, y + hgt + 0.7, z], [x + 0.6, y + hgt, z], dark, [0, 0, 1]);
    if (y > gy + 8) box(x - 0.08, z - 0.05, x + 0.08, z + 0.05, y, y + hgt + 0.5, st2, 'se');   // mullion
  }
  // round towers: east ruined, south-west kept its cone roof
  tower(31, -2, 4.2, 17, false); tower(-15, 13, 3.6, 15, true);
  // inner gatehouse in the south wall: pointed arch, slit, merlons
  const gx0 = -3, gx1 = 7, gz0 = 14, gz1 = 21, gt = gy + 13;
  box(gx0, gz0, gx1, gz1, g(2, 21) - 4, gt, st, 'tsew');
  { const y0 = g(2, gz1 + 1), z = gz1 + 0.04;
    Q([0.6, y0, z], [0.6, y0 + 3.6, z], [3.4, y0 + 3.6, z], [3.4, y0, z], dark, [0, 0, 1]); T([0.6, y0 + 3.6, z], [2, y0 + 5.2, z], [3.4, y0 + 3.6, z], dark, [0, 0, 1]);
    Q([1.7, gt - 5, z], [1.7, gt - 3, z], [2.3, gt - 3, z], [2.3, gt - 5, z], dark, [0, 0, 1]); }
  for (let u = gx0 + 0.3; u < gx1 - 1; u += 2.6) box(u, gz1 - 0.8, u + 1.6, gz1, gt, gt + 1.7, st, 'tsew');

  // outer ward: a lower wall round the south and east slope, a gate tower on the lane, an open-backed bastion
  const outer = [[-30, 10], [-30, 28], [-12, 40], [6, 44], [28, 38], [44, 22], [48, 2], [42, -16]];
  for (let i = 0; i + 1 < outer.length; i++) if (i !== 2) wall(outer[i], outer[i + 1], 7, 1.6, i % 2 ? st2 : st3, 2.2);
  { const x0 = -14, x1 = -4, z0 = 37, z1 = 45, f = g(-9, 45), t = f + 12;         // the outer gate tower
    box(x0, z0, x1, z1, f - 6, t, st2, 'tsew');
    for (let u = x0 + 0.3; u < x1 - 1; u += 2.5) box(u, z1 - 0.7, u + 1.5, z1, t, t + 1.6, st2, 'tsew');
    const z = z1 + 0.04; Q([-10.4, f, z], [-10.4, f + 3.4, z], [-7.6, f + 3.4, z], [-7.6, f, z], dark, [0, 0, 1]); T([-10.4, f + 3.4, z], [-9, f + 4.9, z], [-7.6, f + 3.4, z], dark, [0, 0, 1]);
    Q([-9.3, t - 4, z], [-9.3, t - 2.4, z], [-8.7, t - 2.4, z], [-8.7, t - 4, z], dark, [0, 0, 1]); }
  { const cx = 40, cz = 27, r = 6.5, n = 9, f = g(cx, cz);                         // the bastion: a half round, open to the ward
    for (let k = 0; k < n; k++) {
      const a0 = -0.6 + 3.4 * k / n, a1 = -0.6 + 3.4 * (k + 1) / n, am = (a0 + a1) / 2, top = f + 8 - rnd() * 1.5;
      const p0 = [cx + r * Math.cos(a0), cz + r * Math.sin(a0)], p1 = [cx + r * Math.cos(a1), cz + r * Math.sin(a1)];
      Q([p0[0], f - 7, p0[1]], [p0[0], top, p0[1]], [p1[0], top, p1[1]], [p1[0], f - 7, p1[1]], k % 2 ? st2 : st3, [Math.cos(am), 0, Math.sin(am)]);
      Q([p0[0], top, p0[1]], [cx + (r - 1.6) * Math.cos(a0), top, cz + (r - 1.6) * Math.sin(a0)], [cx + (r - 1.6) * Math.cos(a1), top, cz + (r - 1.6) * Math.sin(a1)], [p1[0], top, p1[1]], mul(st2, 1.08), UP);
      if (k % 2) { const R = r + 0.03, y = f + 3; Q([cx + R * Math.cos(am - 0.05), y, cz + R * Math.sin(am - 0.05)], [cx + R * Math.cos(am - 0.05), y + 1.2, cz + R * Math.sin(am - 0.05)], [cx + R * Math.cos(am + 0.05), y + 1.2, cz + R * Math.sin(am + 0.05)], [cx + R * Math.cos(am + 0.05), y, cz + R * Math.sin(am + 0.05)], dark, [Math.cos(am), 0, Math.sin(am)]); }   // gun loops
    }
  }
  { const x0 = 12, x1 = 24, z0 = 26, z1 = 32, f = Math.min(g(x0, z1), g(x1, z1)) - 1, e = Math.max(g(x0, z0), g(x1, z0)) + 6;   // the chapel, still roofed
    box(x0, z0, x1, z1, f, e, hc('#c4957c'), 'sew');
    const r0 = e, r1 = e + 3.6, zm = (z0 + z1) / 2;
    Q([x0 - 0.4, r0, z1 + 0.4], [x0 - 0.4, r1, zm], [x1 + 0.4, r1, zm], [x1 + 0.4, r0, z1 + 0.4], tile, [0, 1, 1]);
    Q([x0 - 0.4, r0, z0 - 0.4], [x0 - 0.4, r1, zm], [x1 + 0.4, r1, zm], [x1 + 0.4, r0, z0 - 0.4], mul(tile, 0.85), [0, 1, -1]);
    for (const x of [x0, x1]) T([x, r0, z0], [x, r1, zm], [x, r0, z1], hc('#c4957c'), [x === x0 ? -1 : 1, 0, 0]);
    A.cone(X(x1 + 2.2), Z(zm), 3, e - 0.5, e + 2.4, 6, tile, Math.PI / 6);                                         // the apse's roof
    box(x1, z0 + 0.8, x1 + 2.6, z1 - 0.8, f, e - 0.5, hc('#c4957c'), 'tsen');
    box(x0 - 0.2, zm - 0.6, x0 + 0.8, zm + 0.6, r1 - 0.5, r1 + 2.2, st, 'tsew');                                     // bell gable
    for (const x of [x0 + 3, x0 + 6.5, x0 + 10]) { const z = z1 + 0.04; Q([x - 0.35, f + 2.4, z], [x - 0.35, f + 4.6, z], [x + 0.35, f + 4.6, z], [x + 0.35, f + 2.4, z], dark, [0, 0, 1]); }
  }
}

// ---------------------------------------------------------------- roads (pale gravel strips on the ground as drawn)
const ROADS = [
  { w: 5, pts: [[-1250, -320], [-900, -300], [-560, -305], [-200, -290], [120, -292], [450, -305], [900, -280], [1500, -235]] },   // the valley road, north of the canal
  ...UPLANES.filter(l => !l.flat).map(l => ({ w: l.hw * 2, pts: l.pts, up: true })),   // the ways up to the castle and to Haut-Val: drawn by the ground itself (uplands.mjs), kept clear here
  { w: 4, pts: [[ONWARD[0][0] - 6.5, ONWARD[0][1] - 0.4], ...ONWARD.slice(1)] },   // on from Haut-Val, down to the valley road
  { w: 5, pts: [[-78, 102], [-80, 220], [-120, 420], [-210, 700], [-260, 1000], [-330, 1450]] },   // out of the Porte du Moulin
  { w: 3, pts: [[-136, -22], [-136, -140], [136, -140], [136, -22]] },        // the cart track round the walls (north half)
  { w: 3, pts: [[-136, 22], [-136, 116], [136, 116], [136, 22]] },            // and the south half (the canal between)
  { w: 5, pts: [[78, 102], [82, 230], [160, 400], [300, 560], [470, 640], [760, 720], [1200, 800]] },   // out of the Porte de l'Ecluse to Sainte-Odile
];
function roadPts(R, step = 8) {
  const out = [];
  for (let i = 0; i + 1 < R.pts.length; i++) {
    const [ax, az] = R.pts[i], [bx, bz] = R.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let m = 0; m < n; m++) out.push([ax + (bx - ax) * m / n, az + (bz - az) * m / n]);
  }
  out.push(R.pts[R.pts.length - 1]); return out;
}
function buildRoads(gy, A) {
  for (const R of ROADS) { if (R.up) continue;
    const p = roadPts(R), hw = R.w / 2;
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1]; if (Math.hypot(bx, bz) < rimR() - 4) continue;   // (near the town the lanes are outland.mjs's)
      const L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L * hw, nz = (bx - ax) / L * hw;
      const lift = d => d < 300 ? 0.06 : 0.35 + (d - 300) / 400;
      const v = (x, z) => { const k = Math.min(1, upDist(x, z) / 160), l = lift(Math.hypot(x, z)); return [x, gy(x, z) + 0.22 + (l - 0.22) * (Math.hypot(x, z) < 300 ? 1 : k), z]; };   // laid on the ground where you can walk up to it, held clear of it far off
      const near = R.w <= 5 && (Math.hypot(ax, az) < 700 || upDist(ax, az) < 260);   // where you look along it from a barrier: two worn tracks, the grass left between them
      for (const [e, f] of near ? [[-0.9, -0.24], [0.24, 0.9]] : [[-1, 1]]) A.quad(v(ax + nx * e, az + nz * e), v(ax + nx * f, az + nz * f), v(bx + nx * f, bz + nz * f), v(bx + nx * e, bz + nz * e), farHazed(hexRGB(near ? '#877c66' : i % 7 ? '#968a70' : '#8c8067'), Math.max(300, Math.hypot(ax, az))), UP);
    }
  }
}
function nearRoad(x, z, m) {
  for (const R of ROADS) for (let i = 0; i + 1 < R.pts.length; i++) {
    const [ax, az] = R.pts[i], [bx, bz] = R.pts[i + 1], dx = bx - ax, dz = bz - az, l = R.w / 2 + m;
    if (x < Math.min(ax, bx) - l || x > Math.max(ax, bx) + l || z < Math.min(az, bz) - l || z > Math.max(az, bz) + l) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(x - ax - dx * t, z - az - dz * t) < R.w / 2 + m) return true;
  }
  return false;
}

// ---------------------------------------------------------------- villages and farms (Alsace: pastel walls, steep tile roofs)
const VCOL = ['#d9c08a', '#cda58a', '#d8cdb4', '#a9b89a', '#d1b077', '#b9c3c4', '#d6a48e', '#c9b48f', '#c4a08e', '#dccfae', '#b7a7b0', '#c4ab74', '#d3bfa0'];   // (hautval.mjs's limewash)
const WINC = hexRGB('#4b5054');
const WALLS = ['#e8dcc4', '#e9c9a0', '#d9a78f', '#c9d3b8', '#ece4d4', '#d6b67a', '#e2c2b6'], ROOFS = ['#8a4a35', '#7a4232', '#93573c', '#6e3b2e'];
function house(A, gy, x, z, yaw, w, d, e, wallC, roofC, pitch = 1.15, wins = null) {
  const ux = Math.cos(yaw), uz = Math.sin(yaw), nx = -uz, nz = ux;
  const P2 = (a, b) => [x + ux * a + nx * b, z + uz * a + nz * b], c4 = [P2(-w, -d), P2(w, -d), P2(w, d), P2(-w, d)];
  const f = Math.min(...c4.map(p => gy(...p))) - 1.2, top = Math.max(...c4.map(p => gy(...p))) + e, ridge = top + d * pitch, oh = 0.5;
  const V = (p, y) => [p[0], y, p[1]];
  for (let i = 0; i < 4; i++) { const a = c4[i], b = c4[(i + 1) % 4], mx = (a[0] + b[0]) / 2 - x, mz = (a[1] + b[1]) / 2 - z; A.quad(V(a, f), V(a, top), V(b, top), V(b, f), i % 2 ? wallC.map(v => v * 0.86) : wallC, [mx, 0, mz]); }
  const r0 = P2(-w - oh, 0), r1 = P2(w + oh, 0);
  for (const s of [-1, 1]) { const e0 = P2(-w - oh, s * (d + oh)), e1 = P2(w + oh, s * (d + oh)); A.quad(V(e0, top - oh * pitch), V(r0, ridge), V(r1, ridge), V(e1, top - oh * pitch), s > 0 ? roofC : roofC.map(v => v * 0.8), [nx * s, 1, nz * s]); }
  for (const s of [-1, 1]) A.tri(V(P2(s * w, -d), top), V(P2(s * w, 0), ridge), V(P2(s * w, d), top), wallC.map(v => v * 0.92), [ux * s, 0, uz * s]);
  if (wins) { const c = P2(w * 0.45, d * 0.12); A.box(c[0] - 0.4, c[1] - 0.4, c[0] + 0.4, c[1] + 0.4, ridge - 1.2, ridge + 0.9, hexRGB('#8d6a58'), 'tnsew'); }   // a chimney
  if (!wins) return;                                                    // windows on both long walls: a bay every ~3.2 m, a floor every 2.8 m
  const nb = Math.max(1, Math.floor(2 * w / 3.2)), fl = Math.max(1, Math.min(3, Math.floor((top - f - 1.2) / 2.8)));
  for (const s of [-1, 1]) for (let b = 0; b < nb; b++) for (let k = 0; k < fl; k++) {
    const a = -w + 2 * w * (b + 0.5) / nb, [px, pz] = P2(a, s * (d + 0.18)), g = gy(...P2(a, s * d));
    if (g + 1.5 + k * 2.8 > top - 0.6) continue;
    wins.push(px, g + 1.5 + k * 2.8, pz, nx * s, nz * s, rnd());
    { const [qx, qz] = P2(a, s * (d + 0.06)), y0 = g + 0.95 + k * 2.8, h = [ux * 0.48, uz * 0.48]; if (y0 + 1.45 < top - 0.2) A.quad([qx - h[0], y0, qz - h[1]], [qx + h[0], y0, qz + h[1]], [qx + h[0], y0 + 1.4, qz + h[1]], [qx - h[0], y0 + 1.4, qz - h[1]], WINC, [nx * s, 0, nz * s]); }   // the panes by day
  }
}
function buildVillage(A, gy, cx, cz, n, churchAt, list, wins) {
  const placed = [];
  const c = churchAt;   // church: nave along the street, a tower with a spire
  { const yaw = c[2], ux = Math.cos(yaw), uz = Math.sin(yaw);
    house(A, gy, c[0], c[1], yaw, 10, 4.5, 9, hexRGB('#e6dfd0'), hexRGB('#6e3b2e'), 1.3);
    const tx = c[0] - ux * 13, tz = c[1] - uz * 13, f = gy(tx, tz) - 1, t = f + 24;
    A.box(tx - 3, tz - 3, tx + 3, tz + 3, f, t, hexRGB('#ddd3c0'), 'tnsew');
    A.cone(tx, tz, 3.9, t, t + 15, 8, hexRGB('#5a4a3e'), Math.PI / 8);
    placed.push([c[0], c[1], 13], [tx, tz, 5]);
  }
  for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
    const a = rnd() * Math.PI * 2, r = 14 + rnd() * 70 * Math.sqrt(rnd()), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * 0.75;
    if (placed.some(p => Math.hypot(p[0] - x, p[1] - z) < p[2] + 9) || nearRoad(x, z, 3)) continue;
    const yaw = Math.atan2(cz - z, cx - x) + Math.PI / 2 + (rnd() - 0.5) * 0.3, w = 4 + rnd() * 2.2, d = 3.6 + rnd() * 1.2, e = 5.5 + rnd() * 3;
    house(A, gy, x, z, yaw, w, d, e, hexRGB(WALLS[Math.floor(rnd() * WALLS.length)]), hexRGB(ROOFS[Math.floor(rnd() * ROOFS.length)]), 1.15, wins);
    placed.push([x, z, Math.max(w, d) + 1]); i++;
  }
  list.push(...placed.map(p => [p[0], p[1], p[2] + 4]));
}

// ---------------------------------------------------------------- everything
const nearC = e => Math.hypot(e[0] - 64, e[2] + 640) < 240;                  // the trees round the castle, seen from its walls
export function buildValley(P) {
  seed = 7;
  const out = { hills: new G(), vines: new G(), mesh: new G(), inst: { fir: [], broad: [], poplar: [], hedge: [], tree: [] }, wins: [] };
  const gy = groundFn(P), V = P.VALLEY, ch = castleAt(P), T = P.TOWN;
  buildKnoll(P, out);
  out.castle = new G(); buildCastle(P, out.castle);                      // the plain far castle, for as long as you are far from the real one (castle.mjs)
  buildRoads(gy, out.hills);
  const keep = [];                                                    // places no tree or hedge may stand: villages, farms, the castle
  out.hv = new G(); out.hvWins = []; HOUSES.forEach((h, i) => { const e = h.storeys * 2.85 + 0.5; house(out.hv, gy, h.x, h.cz, h.roof === 'gable' ? 0 : Math.PI / 2, (h.roof === 'gable' ? h.w : h.d) / 2, (h.roof === 'gable' ? h.d : h.w) / 2, e, hexRGB(VCOL[(i * 5 + 2) % VCOL.length]), hexRGB(ROOFS[i % 4]), 1.15, out.hvWins); keep.push([h.x, h.cz, 10]); });   // Haut-Val, among the vines: the houses of hautval.mjs, plain
  house(out.hv, gy, -573, -423.5, Math.PI / 2, 5.8, 4.3, 6.2, hexRGB('#ded3bd'), hexRGB('#8a5040'), 1.15); house(out.hv, gy, -573, -415.1, 0, 2.7, 2.7, 13.2, hexRGB('#ded3bd'), hexRGB('#8a5040'), 1.5); keep.push([-573, -420, 16], [(SQUARE.x0 + SQUARE.x1) / 2, STREET.z, 20]);
  buildVillage(out.mesh, gy, 520, 650, 24, [505, 640, -0.2], keep, out.wins);              // Sainte-Odile, on the valley floor
  // farms on the valley floor: a house and a long barn round a yard
  for (let i = 0, tries = 0; i < 12 && tries < 600; tries++) {
    const x = (rnd() - 0.5) * 2600, z = (rnd() - 0.5) * 900, r = Math.hypot(x, z);
    if (r < 380 || r > 1300 || (x < -170 && x > -480 && z < -120) || Math.abs(z) < 50 || gy(x, z) > 18 || nearRoad(x, z, 12) || keep.some(k => Math.hypot(k[0] - x, k[1] - z) < k[2] + 40)) continue;
    if (farKind(x, z, gy(x, z), 0) === 'lake') continue;
    const yaw = rnd() * Math.PI, ux = Math.cos(yaw), uz = Math.sin(yaw);
    house(out.mesh, gy, x, z, yaw, 6, 4.5, 6.5, hexRGB(WALLS[Math.floor(rnd() * WALLS.length)]), hexRGB(ROOFS[Math.floor(rnd() * ROOFS.length)]), 1.15, out.wins);
    house(out.mesh, gy, x - uz * 16, z + ux * 16, yaw, 10, 6, 5, hexRGB('#b8a688'), hexRGB('#7a4232'), 0.9);
    { const bx = x - uz * 16, bz = z + ux * 16, y = gy(bx, bz); for (const s of [-1, 1]) { const X = bx - uz * 6.07 * s, Z = bz + ux * 6.07 * s, g = Math.min(y, gy(X, Z)) - 0.3; out.mesh.quad([X - ux * 1.9, g, Z - uz * 1.9], [X + ux * 1.9, g, Z + uz * 1.9], [X + ux * 1.9, y + 3.7, Z + uz * 1.9], [X - ux * 1.9, y + 3.7, Z - uz * 1.9], hexRGB('#5a4636'), [-uz * s, 0, ux * s]); } }   // the barn's cart doors
    keep.push([x, z, 26]); i++;
  }
  keep.push([ch.x + 8, ch.z + 10, 50]);
  keep.push([-575, -430, 78]);                                          // nothing plain close behind Haut-Val
  const free = (x, z, m = 0) => !keep.some(k => Math.hypot(k[0] - x, k[1] - z) < k[2] + m) && !nearRoad(x, z, 4 + m);
  const inTown = (x, z) => Math.abs(x) < LIMIT.x1 + 8 && z > -312 && z < 318;                 // the walkable land: outside.mjs plants it
  const hz = farHazed, C = hexRGB;
  // woods: a jittered grid; trees grow in size (clumps) with distance so the count stays small
  const FIR = ['#2f4a36', '#35503a', '#2a4232', '#3a5338'], UPB = ['#6d7836', '#7c7a38', '#87803c', '#5f6e32', '#8f7d3e'], BROAD = ['#6f7a34', '#88793a', '#96713a', '#7b6238', '#5f6e32', '#928440', '#75583a'];
  for (const [r0, r1, step] of [[300, 750, 17], [750, 1400, 28], [1400, 2350, 46]]) {
    for (let x = -r1; x <= r1; x += step) for (let z = -r1; z <= r1; z += step) {
      const px = x + (rnd() - 0.5) * step * 0.9, pz = z + (rnd() - 0.5) * step * 0.9, r = Math.hypot(px, pz);
      if (r < r0 || r >= r1 || (r < 1500 && Math.abs(pz) < 18)) continue;
      const y = gy(px, pz), sl = Math.hypot(gy(px + 6, pz) - y, gy(px, pz + 6) - y) / 6, kind = farKind(px, pz, y, sl);
      if (kind !== 'forest' || !free(px, pz)) continue;
      const k = step / 17 * (0.8 + rnd() * 0.5), kh = 1 + 0.35 * (k - 1), firShare = Math.min(0.9, Math.max(0.1, (y - 150) / 250)) * (Math.hypot(px - ch.x, pz - ch.z) < 170 ? 0.25 : 1);
      if (rnd() < firShare) out.inst.fir.push([px, y - 1, pz, 0.32 * step * (0.8 + rnd() * 0.45), 22 * kh * (0.85 + rnd() * 0.3), rnd() * 6.3, ...C(FIR[Math.floor(rnd() * FIR.length)]).map(v => v * (0.85 + rnd() * 0.3))]);
      else out.inst.broad.push([px, y - 1, pz, 0.45 * step * (0.8 + rnd() * 0.45), 16 * kh * (0.85 + rnd() * 0.3), rnd() * 6.3, ...C(BROAD[Math.floor(rnd() * BROAD.length)]).map(v => v * (0.85 + rnd() * 0.3))]);
    }
  }
  // the trees of the walkable hill and round the village stand apart: near you their real ones take over (uplands.mjs)
  const upOf = e => upBand(e[0], e[2]) || (upWood(e[0], e[2]) ? 1 : 0);
  out.upInst = { fir: [], broad: [1, 2].flatMap(r => layoutLand().up.trees[r].filter((t, i) => r === 2 || i % 2 === 0).map(t => [t.x, t.y - 0.4, t.z, 4.6 * t.s, 10.5 * t.s, t.yaw, ...C(UPB[Math.floor(t.c * 4.99)]).map(v => v * (0.85 + 0.3 * t.v))])) }; for (const k of ['fir', 'broad']) out.inst[k] = out.inst[k].filter(e => !upOf(e));
  // hedges on the valley floor, round fields of 70-110 x 45-70 m, with a field tree now and then
  const yawF = 0.21, cu = Math.cos(yawF), su = Math.sin(yawF);
  for (let i = -30; i <= 30; i++) for (let j = -14; j <= 14; j++) {
    const fw = 90, fd = 58, cx = (i * fw) * cu - (j * fd) * su, cz = (i * fw) * su + (j * fd) * cu;
    for (const [ex, ez, len, ang] of [[cx, cz - fd / 2 * cu, fw, yawF], [cx - fw / 2 * cu, cz, fd, yawF + Math.PI / 2]]) {
      if (rnd() > 0.34) continue;
      const n = Math.max(1, Math.round(len / 18)), ux = Math.cos(ang), uz = Math.sin(ang);
      for (let m = 0; m < n; m++) {
        if (rnd() < 0.15) continue;                                     // a gap (a gate)
        const t = (m + 0.5) / n - 0.5, x = ex + ux * len * t, z = ez + uz * len * t, r = Math.hypot(x, z);
        if (r < 140 || r > 1700 || (z < 0 && r < 460) || inTown(x, z) || Math.abs(z) < 26 || !free(x, z)) continue;
        const y = gy(x, z); if (y > 22 || farKind(x, z, y, 0) !== 'field') continue;
        out.inst.hedge.push([x, y - 0.3, z, len / n * 1.03, 2.2 + rnd() * 1.2, ang, ...C('#5b6b3e').map(v => v * (0.8 + rnd() * 0.35))]);
        if (rnd() < 0.12) out.inst.broad.push([x + uz * 1.5, y - 0.5, z - ux * 1.5, 4.5, 11 + rnd() * 5, rnd() * 6, ...C(BROAD[Math.floor(rnd() * BROAD.length)])]);
      }
    }
  }
  // Lombardy poplars along both banks of the canal beyond the walls, and round the lake
  for (const s of [-1, 1]) for (let x = rimR() + 4; x < 1500; x += 13) for (const sz of [-1, 1]) {
    const X = s * x, z = sz * (19 + rnd() * 1.5); if (!free(X, z)) continue;
    out.inst.poplar.push([X, gy(X, z), z, 2.1, 20 + rnd() * 6, rnd() * 6, ...C(rnd() < 0.55 ? '#a39a3a' : '#7e8a3c').map(v => v * (0.85 + rnd() * 0.3))]);
  }
  { const L = V.lake; for (let a = 0; a < Math.PI * 2; a += 0.05) { if (rnd() < 0.35) continue; const x = L.x + Math.cos(a) * (L.rx + 14), z = L.z + Math.sin(a) * (L.rz + 14);
    out.inst[rnd() < 0.5 ? 'poplar' : 'broad'].push([x, gy(x, z), z, 3, 16 + rnd() * 8, rnd() * 6, ...C('#8a8a3a')]); } }
  // (field trees within 500 m of the town are real ones: outlay.mjs)
  out.inst.broad = out.inst.broad.filter(e => Math.hypot(e[0], e[2]) >= 500);
  const n = o => o.p.length / 9;
  out.tris = n(out.hills) + n(out.vines) + n(out.mesh) + n(out.castle) + n(out.hv) + (out.upInst.fir.length + out.upInst.broad.length) * 15 + out.inst.fir.reduce((t, e) => t + (nearC(e) ? 50 : 5), 0) + out.inst.broad.reduce((t, e) => t + (Math.hypot(e[0], e[2]) < 600 || nearC(e) ? 106 : Math.hypot(e[0], e[2]) < 760 ? 66 : 15), 0) + out.inst.tree.length * 106 + out.inst.poplar.length * 15 + out.inst.hedge.reduce((t, e) => t + (Math.hypot(e[0], e[2]) < 700 ? 38 : 10), 0);
  return out;
}

// ---------------------------------------------------------------- the scene
export function makeValley(THREE, scene, P, M) {
  const V = buildValley(P);
  const mesh = (o, mat) => {
    if (!o.p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
    g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; scene.add(m); return m;
  };
  mesh(V.hills, M.hills); mesh(V.vines, M.vines); mesh(V.mesh, M.valley);
  { const m = M.castleFar, u = M.weatherU?.uFlood ?? { value: 0 };                                // the ruin is floodlit until one in the morning (tex.mjs nightLight): seen from town, an amber castle over the dark valley
    m.onBeforeCompile = sh => { sh.uniforms.uFlood = u; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCF;').replace('#include <project_vertex>', '#include <project_vertex>\nvCF = vec2((modelMatrix * vec4(transformed, 1.0)).y, abs(normal.y));');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uFlood; varying vec2 vCF;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.35, 0.74, 0.3) * uFlood * (1.0 - vCF.y) * exp(-max(vCF.x - 173.0, 0.0) / 13.0) * 0.6;'); }; m.customProgramCacheKey = () => 'castlefar'; }
  const far = { castle: [mesh(V.castle, M.castleFar)], hv: [mesh(V.hv, M.valley)], trees: [] };   // what the real castle, village and trees replace when you come near (uplands.mjs)
  // tree shapes (unit size, the light top to the shaded underside baked as vertex colour)
  const shape = (rings, N = 5) => {                                      // rings: [y, r, shade] from bottom apex to top apex
    const o = new G();
    for (let i = 0; i + 1 < rings.length; i++) {
      const [y0, r0, c0] = rings[i], [y1, r1, c1] = rings[i + 1];
      for (let k = 0; k < N; k++) {
        const a = 2 * Math.PI * k / N, b = 2 * Math.PI * (k + 1) / N, m = (a + b) / 2;
        const p = (y, r, t) => [r * Math.cos(t), y, r * Math.sin(t)], f = [Math.cos(m), (r0 - r1) / (y1 - y0), Math.sin(m)];
        if (r0 > 0) o.tri(p(y0, r0, a), p(y1, r1, b), p(y0, r0, b), [c0, c0, c0], f);
        if (r1 > 0) o.tri(p(y0, r0, a), p(y1, r1, a), p(y1, r1, b), [c1, c1, c1], f);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3));
    return g;
  };
  // a hedge: a grown-out body, broad at the foot, uneven along its top, its ends run down into the next piece (ns lengths; 10 triangles for the far ones)
  const hedgeShape = (v, ns) => {
    const o = new G(), R = k => { const h = Math.sin(k * 91.7 + v * 47.3) * 43758.5453; return h - Math.floor(h); }, PR = ns > 1 ? [[-0.5, 0, 0.62], [-0.46, 0.52, 0.86], [-0.2, 0.95, 1.12], [0.2, 0.97, 1.16], [0.46, 0.5, 0.9], [0.5, 0, 0.62]] : [[-0.5, 0, 0.66], [-0.36, 0.86, 1.06], [0.36, 0.86, 1.1], [0.5, 0, 0.66]];
    const at = (i, k) => { const e = i === 0 || i === ns, h = (e ? 0.74 : 0.86) + 0.26 * R(i * 7 + 1), w = (e ? 0.78 : 0.9) + 0.24 * R(i * 5 + k); return [-0.52 + 1.04 * i / ns + (e ? 0 : (R(i + 30) - 0.5) * 0.12), PR[k][1] * h * (ns > 1 ? 0.93 + 0.14 * R(i * 11 + k * 3) : 1), PR[k][0] * w]; };
    const T = (a, b, c, col, f) => { const n = o.c.length; o.tri(a, b, c, [1, 1, 1], f); const q = o.p.slice(-9); for (let t = 0; t < 3 && o.c.length > n; t++) { const y = q[t * 3 + 1], s = 0.58 + 0.6 * Math.min(1, y); for (let d = 0; d < 3; d++) o.c[n + t * 3 + d] = s * col; } };
    for (let i = 0; i < ns; i++) for (let k = 0; k + 1 < PR.length; k++) { const f = [0, 0.55 + (PR[k][1] + PR[k + 1][1]) * 0.8 - 0.6, PR[k][0] + PR[k + 1][0]], c = 0.88 + 0.24 * R(i * 13 + k); T(at(i, k), at(i + 1, k), at(i + 1, k + 1), c, f); T(at(i, k), at(i + 1, k + 1), at(i, k + 1), c, f); }
    for (const i of [0, ns]) for (let k = 1; k + 2 < PR.length + 0; k++) T(at(i, 0), at(i, k), at(i, k + 1), 0.8, [i ? 1 : -1, 0.2, 0]); for (const i of [0, ns]) T(at(i, 0), at(i, PR.length - 2), at(i, PR.length - 1), 0.8, [i ? 1 : -1, 0.2, 0]);
    const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', o.p], ['normal', o.n], ['color', o.c]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); return g; };
  const geo = {
    fir3: shape([[0.05, 1, 0.45], [0.45, 0.32, 0.9], [0.44, 0.78, 0.5], [0.74, 0.2, 1.0], [0.73, 0.5, 0.6], [1, 0, 1.15]], 6),   // 50: tiers, for the ones you look down on from the castle
    fir: shape([[0, 1, 0.55], [1, 0, 1.15]]),                                        // 5 triangles
    broad: shape([[0, 0.45, 0.45], [0.45, 1, 0.85], [1, 0, 1.2]]),                  // 15: a round crown down to the ground (far away)
    tree: (() => { const a = shape([[0, 0.05, 0.3], [0.36, 0.04, 0.3]], 3), b = shape([[0.3, 0.55, 0.5], [0.62, 1, 0.9], [1, 0, 1.2]]), g = new THREE.BufferGeometry();   // 21: a trunk under a crown
      for (const k of ['position', 'normal', 'color']) { const x = a.attributes[k].array, y = b.attributes[k].array, z = new Float32Array(x.length + y.length); z.set(x); z.set(y, x.length); g.setAttribute(k, new THREE.BufferAttribute(z, 3)); } return g; })(),
    poplar: shape([[0, 0.3, 0.5], [0.3, 1, 0.9], [1, 0, 1.15]]),                    // 15
    hedge: hedgeShape(0, 1),
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), Yax = new THREE.Vector3(0, 1, 0);
  // the hillside trees you see from the wine road and the towpaths: a trunk under five uneven leaf masses instead of one cut stone
  const lumpy = (v, nb = 5) => { const o = new G(), R = k => { const h = Math.sin(k * 127.1 + v * 311.7) * 43758.5453; return h - Math.floor(h); }, I = new THREE.IcosahedronGeometry(1, 0).attributes.position, key = (x, y, z) => Math.round(x * 50) * 7 + Math.round(y * 50) * 131 + Math.round(z * 50) * 1009;
    for (let k = 0; k < 3; k++) { const a = 2.1 * k, b = a + 2.1, q = (t, y, r) => [r * Math.cos(t), y, r * Math.sin(t)]; o.tri(q(a, -0.02, 0.07), q(b, 0.4, 0.05), q(b, -0.02, 0.07), [0.3, 0.3, 0.3], [Math.cos(a + 1), 0, Math.sin(a + 1)]); o.tri(q(a, -0.02, 0.07), q(a, 0.4, 0.05), q(b, 0.4, 0.05), [0.3, 0.3, 0.3], [Math.cos(a + 1), 0, Math.sin(a + 1)]); }
    for (let b = 0; b < nb; b++) { const t = b * 2.4 + v, rr = b === nb - 1 ? 0.12 : 0.34 + 0.16 * R(b), cx = rr * Math.cos(t), cz = rr * Math.sin(t), cy = b === nb - 1 ? 0.72 : 0.44 + 0.2 * R(b + 9), sx = (nb < 5 ? 0.56 : 0.46) + 0.16 * R(b + 20), sy = 0.2 + 0.07 * R(b + 30);
      for (let i = 0; i < 60; i += 3) { const T = [0, 1, 2].map(j => { const x = I.getX(i + j), y = I.getY(i + j), z = I.getZ(i + j), m = 0.78 + 0.4 * R(key(x, y, z) + b * 17); return [cx + x * sx * m, cy + y * sy * m, cz + z * sx * m]; }), n = [0, 1, 2].map(d => (T[0][d] + T[1][d] + T[2][d]) / 3 - [cx, cy, cz][d]); n[1] *= 4; const l = Math.hypot(...n); const sh = 0.42 + 0.95 * Math.min(1, Math.max(0, ((T[0][1] + T[1][1] + T[2][1]) / 3 - 0.24) / 0.7)); o.tri(T[0], T[1], T[2], [sh, sh, sh], n.map(c => c / l)); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); g.userData.trunk = 18; return g; };
  const rr = e => Math.hypot(e[0], e[2]), nearW = e => rr(e) < 760 || nearC(e), sets = Object.entries(V.inst).flatMap(([k, l]) => k === 'broad' || (k === 'tree') ? [[k, l.filter(e => !nearW(e)), geo[k]], ...[0, 1, 2, 3, 4].map(v => [k, l.filter(e => (v < 3 ? rr(e) < 600 || nearC(e) : nearW(e) && rr(e) >= 600 && !nearC(e)) && Math.floor(Math.abs(e[0] * 7.3 + e[2] * 3.1)) % (v < 3 ? 3 : 2) === v % 3), lumpy(v, v < 3 ? 5 : 3)])] : k === 'fir' ? [[k, l.filter(e => !nearC(e)), geo.fir], [k, l.filter(nearC), geo.fir3]] : k === 'hedge' ? [[k, l.filter(e => rr(e) >= 700), geo.hedge], ...[1, 2].map(v => [k, l.filter(e => rr(e) < 700 && Math.floor(Math.abs(e[0] * 3.7 + e[2])) % 2 === v - 1), hedgeShape(v, 3)])] : [[k, l, geo[k]]]);
  for (const k of ['fir', 'broad']) for (const r of [1, 2]) sets.push([k, V.upInst[k].filter(e => (upBand(e[0], e[2]) || 1) === r), geo[k], r]);
  for (const [kind, list, shp, up] of sets) {
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(shp, M.valley, list.length); im.userData.kind = kind;       // (landyear.mjs recolours them)
    list.forEach((e, i) => {
      const [x, y, z, w, h, yaw, r, g, b] = e;
      const wood = kind === 'broad' && nearC(e), l = 0.3 * r + 0.59 * g + 0.11 * b, t = wood ? 0.45 : 0;                           // the wood behind the castle, looked at from its walls: taller than wide, and the colours of the real trees before it
      p.set(x, y, z); q.setFromAxisAngle(Yax, kind === 'hedge' ? -yaw : yaw); s.set(wood ? w * 0.8 : w, wood ? h * 1.25 : h, kind === 'hedge' ? 2.1 : wood ? w * 0.8 : w);
      im.setMatrixAt(i, m4.compose(p, q, s)); im.setColorAt(i, c.setRGB((r + (l * 1.05 - r) * t) * (wood ? 0.72 : 1), (g + (l * 1.08 - g) * t) * (wood ? 0.8 : 1), (b + (l * 0.5 - b) * t) * (wood ? 0.8 : 1)));
    });
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false;
    scene.add(im); if (up) { im.userData.up = up; far.trees.push(im); }
  }
  // lit windows at night (warm points; each its own hours, like the town's; dim with distance and the mist)
  const WU = { uNight: { value: 0 }, uMin: { value: 390 }, uHalfH: { value: 300 }, uMist: { value: 0 }, uFar: { value: 900 }, uTime: { value: 0 } };
  for (const W of [V.wins, V.hvWins]) { const n = W.length / 6, pos = new Float32Array(n * 3), at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const o = i * 6; pos.set(W.slice(o, o + 3), i * 3); at.set([W[o + 3], W[o + 4], W[o + 5]], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.BufferAttribute(at, 3));
    const m = new THREE.ShaderMaterial({ uniforms: WU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aW; uniform float uNight, uMin, uHalfH, uMist, uFar, uTime; varying vec3 vC; varying float vK;
        float h(float x) { return fract(sin(x * 91.7) * 43758.5); }
        void main() { vec4 wp = modelMatrix * vec4(position, 1.0), mv = viewMatrix * wp; gl_Position = projectionMatrix * mv;
          float r = aW.z, d = -mv.z, lit = step(0.32, h(r * 3.1));                     // two in three rooms lived in
          float bed = 1320.0 + h(r * 5.3) * 120.0, wake = 360.0 + h(r * 7.9) * 110.0;  // to bed 22:00-24:00 (farms early), up 06:00-07:50
          float tOn = uMin >= 720.0 ? 1.0 - smoothstep(bed, bed + 4.0, uMin) : smoothstep(wake, wake + 4.0, uMin);
          float on = smoothstep(r * 0.8, r * 0.8 + 0.1, uNight) * tOn * lit;
          vec3 toC = normalize(cameraPosition - wp.xyz); float face = smoothstep(-0.05, 0.35, dot(vec3(aW.x, 0.0, aW.y), toC));
          float tv = step(0.88, h(r * 11.3));
          vC = tv > 0.5 ? vec3(0.5, 0.62, 1.0) * (0.65 + 0.35 * sin(uTime * 6.0 + r * 50.0)) : mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.78, 0.45), h(r * 2.7));
          vK = on * face * exp(-d / 2600.0) * (1.0 - smoothstep(uFar * 0.5, uFar * 1.6, d) * uMist);
          gl_PointSize = vK > 0.003 ? clamp(1.3 * projectionMatrix[1][1] * uHalfH / d, 1.6, 9.0) : 0.0; }`,
      fragmentShader: `varying vec3 vC; varying float vK; void main() { vec2 q = abs(gl_PointCoord - 0.5) * 2.0; float a = (1.0 - smoothstep(0.55, 1.0, max(q.x, q.y))) * vK;
        if (a < 0.004) discard; gl_FragColor = vec4(vC * a * 1.6, 1.0); }` });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 7; scene.add(pts); if (W === V.hvWins) far.hv.push(pts); }
  const update = (night, min, halfH, dt) => { WU.uNight.value = night; WU.uMin.value = min; WU.uHalfH.value = halfH; WU.uTime.value += dt; };
  const setFog = (k, far) => { WU.uMist.value = Math.min(1, k * 1.3); WU.uFar.value = far; };
  return { far, update, setFog, wins: V.wins.length / 6, tris: V.tris, counts: Object.fromEntries(Object.entries(V.inst).map(([k, v]) => [k, v.length])) };
}
