// Cendrevoir: the winged altarpiece on the high altar of Saint-Val (nave.mjs), after the late Gothic ones of the Upper
// Rhine: a gilt shrine with a brocade ground and three carved, painted limewood figures (the bishop with his crozier, the
// crowned Virgin, a martyr with her book and palm) under tracery canopies on turned shafts, two open wings with painted
// panels in gilt mouldings, a painted predella, a crest of crocketed pinnacles joined by ogees. The altar in front has a
// linen cloth with a lace hem and a green damask frontal. Local frame of nave.mjs: the front looks to -x.
import { artUV } from './shopart.mjs';
export function buildAltarpiece({ A, W, CH, box, cyl, quadL, triL, col }, X, y, GOLD) {
  const G1 = GOLD.map(v => v * 0.72), G2 = GOLD.map(v => v * 1.2), RED = col('#6e2420'), BLUE = col('#26407a'), GREEN = col('#2e5a40'), FLESH = col('#d6ab86'), WOOD = col('#5a3a22'), WHITE = [1, 1, 1];
  // a painted panel facing the nave: z0 is its left edge as you look at it (north)
  const paint = (name, x, y0, y1, z0, z1, c = WHITE, aspect = (z1 - z0) / (y1 - y0)) => { const [u0, v0, u1, v1] = artUV(name, aspect), a = W(x, y0, z0), b = W(x, y1, z0), d = W(x, y1, z1), e = W(x, y0, z1), n = [-1, 0, 0];
    A.triUV('i_art', a, b, d, [u0, v0], [u0, v1], [u1, v1], c, n, CH); A.triUV('i_art', a, d, e, [u0, v0], [u1, v1], [u1, v0], c, n, CH); };
  const R0 = X + 0.7, R1 = X + 1.0, yb = y + 1.15, H = 2.6;
  // ------------------------------------------------ the frontal and the cloth's lace hem
  paint('ret-frontal', X - 0.512, y + 0.06, y + 0.86, -1.24, 1.24);
  for (let i = 0; i < 34; i++) { const z = -1.36 + (i + 0.5) * 0.08; triL('i_plain', [X - 0.566, y + 0.86, z - 0.04], [X - 0.566, y + 0.86, z + 0.04], [X - 0.566, y + 0.815, z], col('#f2efe6'), [-1, 0, 0], 9); }
  // ------------------------------------------------ the predella: a moulded chest with its painted front
  box('i_oak', R0 + 0.02, y, -1.5, R1, yb, 1.5, WOOD, 'txzZ', 2); box('i_plain', R0 - 0.04, yb - 0.07, -1.56, R1, yb, 1.56, G1, 'txbzZ', 2); box('i_plain', R0 - 0.02, y + 0.3, -1.5, R1, y + 0.35, 1.5, G1, 'txbzZ', 2);
  paint('ret-predella', R0 + 0.014, y + 0.36, yb - 0.08, -1.42, 1.42);
  // ------------------------------------------------ the shrine: deep sides, brocade behind the figures, shafts between
  const xg = R1 - 0.02, y1 = yb + H;
  box('i_plain', R0 - 0.02, yb, -1.5, R1, y1, -1.4, G1, 'xzZ', 2); box('i_plain', R0 - 0.02, yb, 1.4, R1, y1, 1.5, G1, 'xzZ', 2); box('i_plain', R0, y1 - 0.02, -1.4, R1, y1, 1.4, RED, 'b', 2);
  for (const [a, b] of [[-1.4, -0.42], [-0.42, 0.42], [0.42, 1.4]]) paint('ret-brocade', xg, yb, y1, a, b, a === -0.42 ? [1, 0.95, 0.9] : WHITE, 0.4);
  box('i_plain', R0 - 0.05, y1, -1.54, R1, y1 + 0.06, 1.54, G2, 'txbzZ', 2); box('i_plain', R0 - 0.08, y1 + 0.06, -1.58, R1, y1 + 0.13, 1.58, G1, 'txbzZ', 2);
  for (const z of [-1.4, -0.44, 0.44, 1.4]) { cyl('i_plain', R0 + 0.03, z, 0.05, 0.035, yb, yb + 0.12, 8, G2, 't'); cyl('i_plain', R0 + 0.03, z, 0.026, 0.026, yb + 0.12, y1 - 0.42, 7, G1, ''); cyl('i_plain', R0 + 0.03, z, 0.028, 0.055, y1 - 0.42, y1 - 0.34, 8, G2, 't'); }
  // canopies: an ogee arch of gilt bars with cusps, a finial, a row of small lancets behind it
  const barZ = (a, b, r, c) => { const dy = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dy, dz) || 1, py = -dz / l * r, pz = dy / l * r, x0 = R0 - 0.02, x1 = R0 + 0.03;   // a bar in the plane of the front, from (y, z) to (y, z)
    quadL('i_plain', [x0, a[0] + py, a[1] + pz], [x0, b[0] + py, b[1] + pz], [x0, b[0] - py, b[1] - pz], [x0, a[0] - py, a[1] - pz], c, [-1, 0, 0], 9);
    for (const s of [1, -1]) quadL('i_plain', [x0, a[0] + py * s, a[1] + pz * s], [x0, b[0] + py * s, b[1] + pz * s], [x1, b[0] + py * s, b[1] + pz * s], [x1, a[0] + py * s, a[1] + pz * s], c.map(v => v * 0.6), [0, py * s, pz * s], 9); };
  const ogee = (zc, hw, ya, h, r, c) => { const P = t => t < 0.6 ? [ya + h * 0.62 * Math.sin(t / 0.6 * 1.3), hw * Math.cos(t / 0.6 * 1.18)] : [ya + h * (0.597 + 0.403 * ((t - 0.6) / 0.4) ** 1.7), hw * 0.38 * (1 - (t - 0.6) / 0.4) ** 1.5];
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const [a, b] = P(i / 9), [d, e] = P((i + 1) / 9); barZ([a, zc + s * b], [d, zc + s * e], r, c); if (i > 1 && i < 8 && i % 2) crocket(a + 0.03, zc + s * (b + 0.035), 0.022); } };
  const crocket = (yy, z, r) => { cyl('i_plain', R0, z, r * 0.3, r, yy - r, yy, 5, G2, ''); cyl('i_plain', R0, z, r, 0, yy, yy + r, 5, G2, ''); };
  for (const [z, w] of [[-0.92, 0.45], [0, 0.41], [0.92, 0.45]]) { for (let k = -2; k <= 2; k++) { box('i_plain', R0 + 0.05, y1 - 0.34, z + k * w * 0.4 - 0.012, R0 + 0.075, y1, z + k * w * 0.4 + 0.012, G1, 'xzZ', 9); }
    box('i_plain', R0 + 0.055, y1 - 0.09, z - w, R0 + 0.07, y1, z + w, G1, 'xb', 9); ogee(z, w - 0.02, y1 - 0.42, 0.42, 0.02, G2); for (const s of [-1, 1]) ogee(z + s * w * 0.42, w * 0.3, y1 - 0.42, 0.2, 0.012, G1); }
  // ------------------------------------------------ the figures: a robe lofted in folds, an open mantle, hands, a face, what each one carries
  const N = 16, xs = R0 + 0.12;
  function figure(z0, h, sway, mantle, lining, dress, kind) {
    const S = h / 1.9, rows = [[0, 0.23, 0.14, 0.2], [0.12, 0.21, 0.13, 0.2], [0.5, 0.185, 0.12, 0.17], [0.9, 0.165, 0.115, 0.12], [1.12, 0.15, 0.11, 0.07], [1.32, 0.19, 0.12, 0.05], [1.45, 0.17, 0.1, 0.03], [1.54, 0.06, 0.055, 0], [1.6, 0.046, 0.048, 0]];
    const at = ([yy, rw, rd, f], k) => { const t = k / N * Math.PI * 2, r = 1 + f * Math.cos(t * 5 + yy * 2.2 + z0 * 3), fr = Math.cos(t); return [xs - fr * rd * r * S, yb + 0.1 + yy * S, z0 + (sway * Math.sin(yy * 1.9) + Math.sin(t) * rw * r) * S]; };
    box('i_plain', R0 - 0.02, yb, z0 - 0.27, xg, yb + 0.1, z0 + 0.27, G1, 'txzZ', 9);                                 // the console it stands on
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < N; k++) { const a = at(rows[i], k), b = at(rows[i + 1], k), c = at(rows[i + 1], k + 1), d = at(rows[i], k + 1), t = (k + 0.5) / N * Math.PI * 2, front = Math.min(t, Math.PI * 2 - t);
      if (front > 2.6) continue; const cl = i > 6 ? FLESH : front < 0.5 ? dress : front < 0.8 ? lining : mantle; quadL('i_plain', a, b, c, d, front < 0.5 ? cl.map(v => v * 0.92) : cl, [-Math.cos(t), 0.05, Math.sin(t)], 9); }
    const hz = z0 + sway * S * 0.35, hy = yb + 0.1 + 1.71 * S, hx = xs - 0.012, r = 0.088 * S;                               // the head, turned a little down
    const ball = (x, yy, z, rx, ry, rz, n, m, c, keep = () => true) => { for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) { const q = (i2, k2) => { const p = i2 / m * Math.PI, t = k2 / n * Math.PI * 2; return [x - Math.sin(p) * Math.cos(t) * rx, yy + Math.cos(p) * ry, z + Math.sin(p) * Math.sin(t) * rz]; }, pm = (i + 0.5) / m * Math.PI, tm = (k + 0.5) / n * Math.PI * 2, nn = [-Math.sin(pm) * Math.cos(tm), Math.cos(pm), Math.sin(pm) * Math.sin(tm)]; if (keep(nn)) quadL('i_plain', q(i, k), q(i + 1, k), q(i + 1, k + 1), q(i, k + 1), typeof c === 'function' ? c(nn) : c, nn, 9); } };
    const HAIR = kind === 'bishop' ? col('#b8b2a6') : col('#6a4220');
    ball(hx, hy, hz, r * 0.95, r * 1.25, r * 0.86, 12, 8, n => n[0] < -0.45 && n[1] < 0.5 && (kind !== 'bishop' || n[1] > -0.55) ? n[1] > 0.02 && n[1] < 0.3 && Math.abs(n[2]) > 0.15 && Math.abs(n[2]) < 0.55 ? FLESH.map(v => v * 0.45) : FLESH : HAIR);
    box('i_plain', hx - r * 1.08, hy - r * 0.3, hz - r * 0.12, hx - r * 0.7, hy + r * 0.2, hz + r * 0.12, FLESH.map(v => v * 1.08), 'xzZb', 9);     // nose
    if (kind !== 'bishop') for (const s of [-1, 1]) for (const [q, w] of [[0.6, 0.5], [1.4, 0.42], [2.1, 0.3]]) ball(hx + r * 0.1, hy - r * q, hz + s * r * (0.75 + q * 0.12), r * w, r * 0.62, r * w, 6, 4, HAIR);       // long hair in waves
    for (let k = 0; k < 20; k++) { const a = k / 20 * Math.PI * 2, b = (k + 1) / 20 * Math.PI * 2, x = R1 - 0.06, q = (t, R) => [x, hy + Math.sin(t) * R, hz + Math.cos(t) * R], R = r * (k % 2 ? 2.35 : 2.6); triL('i_plain', [x, hy, hz], q(a, R), q(b, R), k % 2 ? G2 : GOLD, [-1, 0, 0], 9); }   // the rayed nimbus
    // arms: sleeve from the shoulder to the elbow, forearm forward, a hand
    const hand = (s, up, out) => { const sh = [xs - 0.02, yb + 0.1 + 1.38 * S, z0 + s * 0.17 * S], el = [xs - 0.07, yb + 0.1 + 1.06 * S, z0 + s * 0.215 * S], ha = [xs - 0.17, yb + 0.1 + up * S, z0 + s * out * S];
      const tube = (a, b, ra, rb, c) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), u = d.map(v => v / l), p = Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], e1 = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]], l1 = Math.hypot(...e1), e = e1.map(v => v / l1), g = [u[1] * e[2] - u[2] * e[1], u[2] * e[0] - u[0] * e[2], u[0] * e[1] - u[1] * e[0]];
        for (let k = 0; k < 7; k++) { const q = (o, R, kk) => { const t = kk / 7 * 6.2832; return o.map((v, i) => v + (e[i] * Math.cos(t) + g[i] * Math.sin(t)) * R); }, tm = (k + 0.5) / 7 * 6.2832; quadL('i_plain', q(a, ra, k), q(b, rb, k), q(b, rb, k + 1), q(a, ra, k + 1), c, e.map((v, i) => v * Math.cos(tm) + g[i] * Math.sin(tm)), 9); } };
      tube(sh, el, 0.062 * S, 0.06 * S, mantle); tube(el, ha, 0.062 * S, 0.075 * S, mantle); ball(ha[0] - 0.02, ha[1] + 0.02, ha[2], 0.034, 0.045, 0.028, 6, 4, FLESH); return ha; };
    if (kind === 'bishop') { const a = hand(-1, 1.16, 0.2), b = hand(1, 1.12, 0.08); cyl('i_plain', a[0], a[2], 0.011, 0.011, yb + 0.1, hy + 0.1, 6, G2, ''); for (let k = 0; k < 9; k++) { const t0 = Math.PI - k / 9 * 5.2, t1 = Math.PI - (k + 1) / 9 * 5.2, R = 0.07 * (1 - k * 0.07); cyl('i_plain', a[0], a[2] + 0.07 - 0.07 + Math.cos(t0) * R + 0.07, 0.012, 0.012, hy + 0.1 + Math.sin(t0) * R, hy + 0.1 + Math.sin(t0) * R + 0.028, 5, G2, 'tb'); }   // the crozier's crook
      box('i_plain', b[0] - 0.06, b[1] - 0.02, b[2] - 0.07, b[0] - 0.02, b[1] + 0.16, b[2] + 0.07, RED, 'txzZ', 9);              // the Gospel book
      for (const s of [1, -1]) triL('i_plain', [hx - s * r * 0.7, hy + r * 0.7, hz - r * 0.95], [hx - s * r * 0.7, hy + r * 0.7, hz + r * 0.95], [hx - s * r * 0.25, hy + r * 3.1, hz], WHITE.map(v => v * 0.8), [-s, 0.3, 0], 9); box('i_plain', hx - r * 0.86, hy + r * 0.62, hz - r * 0.9, hx + r * 0.6, hy + r * 0.92, hz + r * 0.9, G2, 'txzZ', 9); box('i_plain', hx - r * 0.74, hy + r * 0.9, hz - 0.012, hx - r * 0.5, hy + r * 2.5, hz + 0.012, G2, 'xzZ', 9); }   // the mitre
    else { cyl('i_plain', hx, hz, r * 0.92, r * 0.98, hy + r * 0.72, hy + r * 1.05, 10, G2, ''); for (let k = 0; k < 10; k += kind === 'virgin' ? 1 : 2) { const t = k / 10 * 6.283; cyl('i_plain', hx + Math.cos(t) * r * 0.95, hz + Math.sin(t) * r * 0.95, 0.012, 0, hy + r * 1.05, hy + r * (kind === 'virgin' ? 1.7 : 1.3), 4, G2, ''); }
      if (kind === 'virgin') { hand(-1, 1.22, 0.045); hand(1, 1.22, 0.045); }                                                   // hands joined
      else { const a = hand(1, 1.24, 0.17), b = hand(-1, 1.05, 0.1); for (let k = 0; k < 7; k++) triL('i_plain', [a[0] - 0.03, a[1] - 0.05 + k * 0.05, a[2] + k * 0.012], [a[0] - 0.03, a[1] + 0.02 + k * 0.05, a[2] + k * 0.012 + 0.01], [a[0] - 0.03, a[1] + 0.07 + k * 0.05, a[2] + (k % 2 ? 0.07 : -0.05) + k * 0.012], col('#6a8a3a'), [-1, 0, 0], 9); box('i_plain', b[0] - 0.06, b[1] - 0.02, b[2] - 0.06, b[0] - 0.02, b[1] + 0.14, b[2] + 0.06, GREEN, 'txzZ', 9); } }   // the martyr's palm, her book
  }
  figure(-0.92, 1.76, -0.03, G1, RED, col('#d8d0bc'), 'bishop'); figure(0, 1.96, 0.035, GOLD, BLUE, RED, 'virgin'); figure(0.92, 1.72, 0.04, G1, GREEN, col('#7a3440'), 'martyr');
  // ------------------------------------------------ the open wings: frame, two panels each, hinges
  [[-2.8, -1.54, 'ret-annonciation', 'ret-nativite'], [1.54, 2.8, 'ret-resurrection', 'ret-urbain']].forEach(([a, b, top, low]) => {
    box('i_oak', R0 + 0.06, yb, a, R0 + 0.12, y1, b, WOOD, 'xXtbzZ', 2);
    for (const [ya, yc, n] of [[yb + 0.09, yb + H / 2 - 0.035, low], [yb + H / 2 + 0.035, y1 - 0.09, top]]) { paint(n, R0 + 0.054, ya, yc, a + 0.09, b - 0.09);
      for (const [y2, y3, z2, z3] of [[ya - 0.03, ya, a + 0.06, b - 0.06], [yc, yc + 0.03, a + 0.06, b - 0.06], [ya, yc, a + 0.06, a + 0.09], [ya, yc, b - 0.09, b - 0.06]]) box('i_plain', R0 + 0.035, y2, z2, R0 + 0.06, y3, z3, G2, 'xtbzZ', 9); }
    const zh = a < 0 ? b : a; for (const yy of [yb + 0.4, y1 - 0.4]) box('i_plain', R0 + 0.03, yy, zh - 0.05, R0 + 0.06, yy + 0.05, zh + 0.05, col('#2a2724'), 'xtbzZ', 9); });
  // ------------------------------------------------ the crest: five pinnacles with crockets, ogees between them
  const pin = [[-1.4, 0.95], [-0.7, 1.5], [0, 2.3], [0.7, 1.5], [1.4, 0.95]], yc = y1 + 0.13;
  for (const [z, h] of pin) { const w = 0.045; box('i_plain', R0 - w, yc, z - w, R0 + w, yc + h * 0.45, z + w, G1, 'xXzZ', 9); box('i_plain', R0 - w - 0.015, yc + h * 0.45, z - w - 0.015, R0 + w + 0.015, yc + h * 0.45 + 0.03, z + w + 0.015, G2, 'tbxXzZ', 9);
    cyl('i_plain', R0, z, 0.058, 0.006, yc + h * 0.45 + 0.03, yc + h, 4, GOLD, '', Math.PI / 4); for (let k = 0; k < 5; k++) { const t = k / 5, r = 0.05 * (1 - t) + 0.012; for (const s of [-1, 1]) crocket(yc + h * (0.5 + 0.44 * t), z + s * r, 0.018); } crocket(yc + h + 0.02, z, 0.035); }
  for (let i = 0; i < 4; i++) { const zc = (pin[i][0] + pin[i + 1][0]) / 2; ogee(zc, 0.3, yc, 0.55, 0.018, G2); ogee(zc, 0.18, yc, 0.3, 0.012, G1); crocket(yc + 0.6, zc, 0.03); }
}
