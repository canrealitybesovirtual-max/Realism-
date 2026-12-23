// Cendrevoir: through the water gates at the height of the wall-walk (pure, called by wallwalk.mjs with its helpers).
// The two towers beside the canal are pierced by a vaultless stone passage 1.4 m wide; over the canal's arch it opens into the
// portcullis room: the windlass over the grating it lifts, a bench, barred windows down onto the water on both sides.
// West the passage joins the two halves of the walk; east the wall north of the canal has none, so it ends in the room.
// Local frame as in wallwalk.mjs: u = z, d inward from the wall's inner face (the gate's body is d 0..6.2), y up.
export const WR = { d0: 0.3, d1: 1.7, y1: 8.3, D1: 5.85, Y1: 9.2, u: 6, U: 21, D: 6.2 };
export function buildWaterRooms({ B, bench, V, WY, OAK, mul, hs, IRON, lamps, p }) {
  const iron = mul(IRON, 1.9), { d0, d1, y1, D1, Y1, u, U, D } = WR, col = p.rgb, dim = mul(col, 1.05), e = p.eaves, bar = [0.42, 0.42, 0.44];
  for (const S of ['W', 'E']) {
    const n0 = S === 'W' ? -U : -u;                                              // the north end of what is open
    // a skin d a..b between u p..q with openings [u, half width] at y ya..yb: the outside in the gate's own stone, the inside dimmer
    const skin = (a, b, p0, q0, top, holes, ya, yb, out, inn) => {
      const slab = (s, t, y0, y2, f) => { for (const [fc, c] of [[out, col], [inn, dim], [f, mul(col, 0.8)]]) if (fc) B(S, p.wall, s, t, a, b, y0, y2, c, fc); };
      let at = p0; slab(p0, q0, WY, ya, 't'); slab(p0, q0, yb, top, 'b'); for (const [h, w] of holes) { slab(at, h - w, ya, yb, at > p0 ? 'az' : 'z'); at = h + w; } slab(at, q0, ya, yb, 'a'); B(S, null, p0, q0, a, b, WY, top, null, '', 'water gate');
      for (const [h, w] of holes) if (w > 0.2) { const m = (a + b) / 2; for (const k of [-w / 3, w / 3]) B(S, 'metal', h + k - 0.012, h + k + 0.012, m - 0.012, m + 0.012, ya, yb, bar, 'ioaz'); B(S, 'metal', h - w, h + w, m - 0.014, m + 0.014, (ya + yb) / 2 - 0.014, (ya + yb) / 2 + 0.014, bar, 'tbio'); }
    };
    const win = [[-3.6, 0.32], [0, 0.32], [3.6, 0.32]], arms = S === 'W' ? [[-U, -u], [u, U]] : [[u, U]];
    // the room over the arch, then the passages through the towers; above both the gate is solid up to its eaves
    skin(0, d0, -u, u, e, win, WY + 0.95, WY + 1.95, 'o', 'i'); skin(D1, D, -u, u, e, win, WY + 0.95, WY + 1.95, 'i', 'o');
    B(S, p.wall, -u, u, d0, D1, Y1, e, dim, '', 'water gate'); B(S, 'wood', -u, u, d0, D1, Y1 - 0.01, Y1, mul(OAK, 0.7), 'b');
    for (const [a, b] of arms) { const m = (a + b) / 2, end = a < 0 ? 'a' : 'z';
      skin(0, d0, a, b, e, [m - 4, m, m + 4].map(q => [q, 0.09]), WY + 0.9, WY + 1.9, 'o', 'i'); B(S, p.wall, a, b, 0, d0, WY, e, col, end); B(S, p.wall, a, b, d1, D, WY, e, col, 'i' + end); B(S, p.wall, a, b, d1, D, WY, Y1, dim, 'o' + (a < 0 ? 'z' : 'a')); B(S, null, a, b, d1, D, WY, e, null, '', 'water gate');
      B(S, p.wall, a, b, d0, d1, y1, e, col, end, 'water gate'); B(S, p.wall, a, b, d0, d1, y1, Y1, dim, 'b' + (a < 0 ? 'z' : 'a'));
      B(S, 'wood', a, b, d0, d1, WY - 0.05, WY + 0.012, mul(OAK, 1.25), 't'); B(S, null, a, b, d0, d1, WY - 0.3, WY, null, '', 'gate room');
      for (let k = 0; k < 5; k++) { const q = a + 1.5 + k * (b - a - 3) / 4; B(S, 'wood', q - 0.08, q + 0.08, d0, d1, y1 - 0.17, y1, mul(OAK, 0.85), 'baz'); }
      lamps.push({ p: V(S, m + 2, (d0 + d1) / 2, y1 - 0.02), r: 2, y: WY, room: true, w: 0.68 });
      // the dressed doorway in the tower's end, its oak door standing open against the passage wall
      const o = a < 0 ? a : b, s = a < 0 ? -1 : 1, st = mul([0.84, 0.8, 0.72], 0.96); for (const [x0, x1, y2, y3] of [[d0 - 0.18, d0, WY, y1 + 0.24], [d1, d1 + 0.18, WY, y1 + 0.24], [d0, d1, y1, y1 + 0.24]]) B(S, 'stone', o, o + s * 0.08, x0, x1, y2, y3, st, 'tbioaz');
      const i0 = o - s * 0.16, i1 = o - s * 1.5; for (let k = 0; k < 6; k++) { const q = (i1 - i0) / 6; B(S, 'wood', i0 + q * k + s * -0.004, i0 + q * (k + 1) + s * 0.004, d1 - 0.075, d1 - 0.03, WY + 0.03, y1 - 0.2, mul(OAK, 1.1 + 0.2 * hs(k, o)), 'tioaz'); } for (const y of [0.4, 1.6]) B(S, 'metal', i0, i1 + s * 0.2, d1 - 0.085, d1 - 0.07, WY + y, WY + y + 0.06, IRON, 'tbo');
    }
    if (S === 'E') { B(S, p.wall, -U, -u, 0, D, WY, e, col, 'ioa', 'water gate'); B(S, p.wall, -u - 0.01, -u, d0, D1, WY, Y1, dim, 'z'); }
    // the room: boards round the slot the grating's chains go down, beams, the windlass on its two trestles
    const g = 3.1, W = 1.15, sl = 0.16; for (const [a, b, x0, x1] of [[-u, u, d0, g - sl], [-u, u, g + sl, D1], [-u, -W - 0.3, g - sl, g + sl], [W + 0.3, u, g - sl, g + sl], [-W + 0.3, W - 0.3, g - sl, g + sl]]) B(S, 'wood', a, b, x0, x1, WY - 0.05, WY + 0.012, mul(OAK, 1.25), 't');
    for (const q of [-W, W]) { B(S, 'stone', q - 0.45, q + 0.45, g - sl - 0.15, g + sl + 0.15, WY - 0.13, WY - 0.12, [0.05, 0.05, 0.05], 't'); for (const x of [g - sl, g + sl]) B(S, 'metal', q - 0.32, q + 0.32, x - 0.015, x + 0.015, WY - 0.3, WY + 0.02, IRON, 'tio'); }
    B(S, null, -u, u, d0, D1, WY - 0.3, WY, null, '', 'gate room');
    for (let k = 0; k < 7; k++) { const q = -5.2 + k * 10.4 / 6; B(S, 'wood', q - 0.1, q + 0.1, d0, D1, Y1 - 0.24, Y1, mul(OAK, 0.85), 'baz'); }
    const y = WY + 1.0, wd = k => mul(OAK, k * 2.1); for (const s of [-1, 1]) { const a = s * 1.6;
      B(S, 'wood', a - 0.08, a + 0.08, g - 0.62, g + 0.62, WY, WY + 0.14, wd(0.6), 'tioaz'); B(S, 'wood', a - 0.07, a + 0.07, g - 0.09, g + 0.09, WY + 0.14, y + 0.24, wd(0.66), 'tioaz'); for (const t of [-1, 1]) B(S, 'wood', a - 0.05, a + 0.05, g + t * 0.3 - 0.05, g + t * 0.3 + 0.05, WY + 0.14, WY + 0.62, wd(0.58), 'tioaz');
      for (const [r, c] of [[0.56, 0.03], [0.03, 0.56]]) B(S, 'wood', s * 1.86 - 0.03, s * 1.86 + 0.03, g - r, g + r, y - c, y + c, wd(0.85), 'tbioaz'); B(S, 'metal', s * 1.86 - 0.05, s * 1.86 + 0.05, g - 0.08, g + 0.08, y - 0.08, y + 0.08, iron, 'tbioaz');
      B(S, 'metal', s * W - 0.14, s * W + 0.14, g - 0.17, g + 0.17, y - 0.17, y + 0.17, iron, 'tbioaz'); for (let k = 0; k < 11; k++) { const t = k % 2 ? 0.03 : 0.011, q = 0.041 - t, yy = y - 0.17 - (k + 1) * 0.1; B(S, 'metal', s * W - t, s * W + t, g - 0.15 - q, g - 0.15 + q, yy, yy + 0.105, iron, 'ioaz'); } }     // two turns of chain, one down each slot
    B(S, 'wood', -1.95, 1.95, g - 0.11, g + 0.11, y - 0.11, y + 0.11, wd(0.7), 'tbioaz'); B(S, 'metal', 0.5, 0.56, g - 0.2, g + 0.2, y - 0.2, y + 0.2, iron, 'tbioaz'); B(S, 'metal', 0.5, 0.56, g + 0.18, g + 0.34, WY, y + 0.02, iron, 'tioaz');      // the drum, its ratchet and pawl
    B(S, null, -1.95, 1.95, g - 0.6, g + 0.6, WY, y + 0.3, null, '', 'windlass');
    bench(S, -5.5, -4.2, d0 + 0.03); bench(S, 4.3, 5.7, d0 + 0.03);
    // grease and lamp oil in the corner, spare chain in a tub, two boat poles along the wall
    for (const [a, x, y0, w, h, k] of [[-5.8, 5.2, 0, 0.62, 0.44, 0.6], [-5.1, 5.28, 0, 0.5, 0.36, 0.72], [-5.74, 5.24, 0.44, 0.48, 0.32, 0.5]]) B(S, 'wood', a, a + w, x, x + 0.5, WY + y0, WY + y0 + h, mul([0.95, 0.8, 0.6], k * 1.8), 'tioaz'); B(S, null, -5.85, -4.55, 5.15, D1, WY, WY + 0.6, null, '', 'crates');
    B(S, 'wood', 5.0, 5.6, 5.2, 5.75, WY, WY + 0.4, mul(OAK, 1.2), 'oaz'); B(S, 'metal', 5.05, 5.55, 5.25, 5.7, WY + 0.33, WY + 0.36, mul(iron, 1.3), 't'); B(S, 'metal', 4.98, 5.62, 5.18, 5.77, WY + 0.26, WY + 0.3, iron, 'oaz'); B(S, null, 5.0, 5.6, 5.2, D1, WY, WY + 0.4, null, '', 'crates');
    for (const [h, q] of [[1.98 + 0.12, 0], [1.98 + 0.24, 0.3]]) B(S, 'wood', -2.6 + q, 2.5 + q, D1 - 0.09, D1 - 0.045, WY + h, WY + h + 0.045, [1.3, 1.1, 0.8], 'tboaz'); for (const q of [-1.8, 1.8]) B(S, 'metal', q - 0.02, q + 0.02, D1 - 0.12, D1, WY + 2.06, WY + 2.1, iron, 'tboaz');
    lamps.push({ p: V(S, -2.6, g - 1.1, Y1 - 0.24), r: 2.6, y: WY, room: true, k: 9 });
  }
}
export function waterWhere(x, z) { if (Math.abs(x) < 112 || Math.abs(x) > 118.2 || Math.abs(z) > WR.U) return null; return (x < 0 ? "Porte d'Eau Ouest" : "Porte d'Eau Est") + (Math.abs(z) < WR.u ? ', the portcullis room' : ', the passage'); }
