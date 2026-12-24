// Cendrevoir: graffiti on the wharf walls beside the bridges, out of sight from the street, as on real canal and underpass
// walls: years of layers on one stretch of wall. Each panel (4.4 x 2.2 m, 1024 x 512 px) is painted once at load on a
// canvas: old tags faded under newer ones, patches buffed over in grey or off-white paint, hand-style tags in spray
// (soft edge, overspray dots, drips) and in marker (thin, crisp), a bubble throw-up (white fill with roller streaks, a
// black outline, an outer colour outline with drips, a tag over it), and the small stuff: stars, hearts, smileys,
// clovers, arrows, numbers. The letters are drawn from a single-stroke alphabet with per-letter slant, size and
// wobble, never a font. DRENN and SAIYY are on every wall. Four panels in one atlas, placed so no two alike are close.
import { sent } from './lean.mjs';
export function makeGraffiti(THREE, scene, P, ivy = []) {
  // ---------------------------------------------------------------- the single-stroke alphabet (x 0..w, y 0 top .. 1 base)
  const L = {
    A: [[[0, 1], [0.3, 0], [0.6, 1]], [[0.13, 0.62], [0.47, 0.6]]],
    B: [[[0, 1], [0, 0], [0.38, 0.02], [0.5, 0.14], [0.44, 0.38], [0, 0.47]], [[0, 0.47], [0.48, 0.54], [0.58, 0.76], [0.44, 0.97], [0, 1]]],
    C: [[[0.58, 0.14], [0.42, 0], [0.14, 0.06], [0, 0.5], [0.14, 0.94], [0.44, 1], [0.6, 0.84]]],
    D: [[[0, 0], [0, 1]], [[0, 0], [0.34, 0.05], [0.58, 0.42], [0.5, 0.8], [0.25, 1], [0, 1]]],
    E: [[[0.55, 0], [0, 0], [0, 1], [0.56, 1]], [[0, 0.5], [0.44, 0.5]]],
    F: [[[0.55, 0], [0, 0], [0, 1]], [[0, 0.5], [0.42, 0.5]]],
    G: [[[0.6, 0.16], [0.4, 0], [0.1, 0.1], [0, 0.5], [0.14, 0.94], [0.44, 1], [0.6, 0.76], [0.6, 0.56], [0.34, 0.56]]],
    H: [[[0, 0], [0, 1]], [[0.56, 0], [0.56, 1]], [[0, 0.5], [0.56, 0.5]]],
    I: [[[0.08, 0], [0.08, 1]]],
    J: [[[0.5, 0], [0.5, 0.74], [0.35, 1], [0.1, 0.96], [0, 0.76]]],
    K: [[[0, 0], [0, 1]], [[0.52, 0], [0, 0.56], [0.56, 1]]],
    L: [[[0, 0], [0, 1], [0.5, 1]]],
    M: [[[0, 1], [0.05, 0], [0.36, 0.62], [0.66, 0], [0.72, 1]]],
    N: [[[0, 1], [0, 0], [0.56, 1], [0.56, 0]]],
    O: [[[0.3, 0], [0.05, 0.16], [0, 0.52], [0.12, 0.9], [0.36, 1], [0.56, 0.84], [0.6, 0.44], [0.48, 0.1], [0.28, 0.02]]],
    P: [[[0, 1], [0, 0], [0.4, 0.03], [0.55, 0.22], [0.44, 0.45], [0, 0.5]]],
    Q: [[[0.3, 0], [0.05, 0.16], [0, 0.52], [0.12, 0.9], [0.36, 1], [0.56, 0.84], [0.6, 0.44], [0.48, 0.1], [0.28, 0.02]], [[0.36, 0.74], [0.66, 1.06]]],
    R: [[[0, 1], [0, 0], [0.4, 0.03], [0.55, 0.22], [0.44, 0.45], [0, 0.5]], [[0.16, 0.5], [0.56, 1]]],
    S: [[[0.56, 0.1], [0.36, 0], [0.08, 0.08], [0.05, 0.3], [0.3, 0.48], [0.56, 0.65], [0.55, 0.9], [0.3, 1], [0, 0.9]]],
    T: [[[0, 0], [0.62, 0]], [[0.31, 0], [0.31, 1]]],
    U: [[[0, 0], [0, 0.7], [0.15, 1], [0.4, 1], [0.56, 0.7], [0.56, 0]]],
    V: [[[0, 0], [0.3, 1], [0.6, 0]]],
    W: [[[0, 0], [0.18, 1], [0.36, 0.36], [0.54, 1], [0.72, 0]]],
    X: [[[0, 0], [0.56, 1]], [[0.56, 0], [0, 1]]],
    Y: [[[0, 0], [0.3, 0.5], [0.6, 0]], [[0.3, 0.5], [0.3, 1]]],
    Z: [[[0, 0], [0.56, 0], [0, 1], [0.6, 1]]],
    0: [[[0.24, 0], [0.04, 0.2], [0, 0.55], [0.12, 0.92], [0.3, 1], [0.46, 0.8], [0.48, 0.4], [0.38, 0.08], [0.22, 0.02]]],
    1: [[[0.02, 0.22], [0.22, 0], [0.22, 1]]],
    2: [[[0.04, 0.2], [0.24, 0], [0.48, 0.1], [0.48, 0.36], [0, 1], [0.54, 1]]],
    3: [[[0.04, 0.1], [0.3, 0], [0.48, 0.18], [0.2, 0.46], [0.5, 0.66], [0.44, 0.94], [0.18, 1], [0, 0.88]]],
    4: [[[0.4, 1], [0.4, 0], [0, 0.68], [0.56, 0.68]]],
    6: [[[0.46, 0.04], [0.2, 0.14], [0.02, 0.6], [0.14, 0.96], [0.4, 0.96], [0.48, 0.7], [0.3, 0.52], [0.04, 0.64]]],
    7: [[[0, 0], [0.52, 0], [0.16, 1]]],
    9: [[[0.44, 0.4], [0.2, 0.48], [0.02, 0.28], [0.18, 0.02], [0.42, 0.06], [0.46, 0.4], [0.36, 1]]],
  };
  const wOf = ch => ch === ' ' ? 0.45 : Math.max(...(L[ch] || L.O).flat().map(p => p[0])) + 0.2;
  let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), rr = (a, b) => a + (b - a) * rnd(), pick = a => a[Math.floor(rnd() * a.length)];
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;

  // ---------------------------------------------------------------- strokes: a smooth path through the points, resampled
  function smooth(pts, step = 1.5) {
    const out = [];
    const seg = (a, b, c) => { const n = Math.max(2, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])) / step)); for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]); } };
    if (pts.length === 2) { const n = Math.max(2, Math.ceil(Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) / step)); for (let k = 0; k <= n; k++) out.push([pts[0][0] + (pts[1][0] - pts[0][0]) * k / n, pts[0][1] + (pts[1][1] - pts[0][1]) * k / n]); return out; }
    let prev = pts[0];                                     // sharp where the stroke turns hard (letters), round on curves
    for (let k = 1; k < pts.length - 1; k++) {
      const a = pts[k - 1], b = pts[k], c = pts[k + 1], d1 = [b[0] - a[0], b[1] - a[1]], d2 = [c[0] - b[0], c[1] - b[1]];
      const cos = (d1[0] * d2[0] + d1[1] * d2[1]) / (Math.hypot(...d1) * Math.hypot(...d2) + 1e-9), m2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
      if (cos < 0.1) { seg(prev, [(prev[0] + b[0]) / 2, (prev[1] + b[1]) / 2], b); prev = b; } else { seg(prev, b, m2); prev = m2; }
    }
    const e = pts[pts.length - 1]; seg(prev, [(prev[0] + e[0]) / 2, (prev[1] + e[1]) / 2], e);
    return out;
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  function line(g, p) { g.beginPath(); g.moveTo(p[0][0], p[0][1]); for (let k = 1; k < p.length; k++) g.lineTo(p[k][0], p[k][1]); g.stroke(); }
  // one stroke in spray paint: a soft halo, an uneven core, overspray dots, the odd drip running down
  function spray(g, pts, col, lw, a = 0.9, drips = 0.025) {
    const p = smooth(pts); if (p.length < 2) return;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = rgba(col, a * 0.16); g.lineWidth = lw * 2.1; line(g, p);
    for (let k = 0; k < p.length - 1; k += 6) { g.strokeStyle = rgba(col, a * rr(0.72, 1)); g.lineWidth = lw * rr(0.85, 1.12); line(g, p.slice(k, k + 8)); }
    g.fillStyle = rgba(col, a * 0.32); for (const q of p) for (let j = 0; j < 2; j++) { const r = lw * (0.9 + Math.abs(gauss()) * 1.6), t = rnd() * 6.28, s = rnd() < 0.85 ? 1 : 2; g.fillRect(q[0] + Math.cos(t) * r, q[1] + Math.sin(t) * r, s, s); }
    for (let k = 3; k < p.length - 3; k += 3) if (rnd() < drips) drip(g, p[k], col, lw, a);
  }
  function drip(g, q, col, lw, a) {
    const len = rr(6, 36) * (lw / 5), w = Math.max(1, lw * rr(0.25, 0.42));
    g.fillStyle = rgba(col, a * 0.85); g.fillRect(q[0] - w / 2, q[1], w, len); g.beginPath(); g.arc(q[0], q[1] + len, w * 0.75, 0, 7); g.fill();
  }
  function marker(g, pts, col, lw, a = 0.92) { const p = smooth(pts); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = rgba(col, a * 0.25); g.lineWidth = lw * 1.5; line(g, p); g.strokeStyle = rgba(col, a); g.lineWidth = lw; line(g, p); }

  // ---------------------------------------------------------------- a word as strokes: each letter its own slant, size, wobble
  function wordStrokes(word, x, y, h, o = {}) {
    const slant = o.slant ?? rr(-0.25, 0.1), out = []; let cx = x;
    for (const ch of word) {
      if (ch === ' ') { cx += h * 0.45; continue; }
      const s = h * rr(0.82, 1.18), rot = rr(-0.14, 0.14), by = y + rr(-0.09, 0.09) * h, jit = o.jit ?? 0.055;
      for (const st of L[ch] || L.O) out.push(st.map(([u, v]) => {
        const px = u * s + rr(-jit, jit) * s, py = (v - 1) * s + rr(-jit, jit) * s;
        return [cx + px * Math.cos(rot) - py * Math.sin(rot) - py * slant, by + px * Math.sin(rot) + py * Math.cos(rot)];
      }));
      cx += wOf(ch) * s * (o.tight ?? 0.92);
    }
    if (o.join) for (let k = out.length - 1; k > 0; k--) { const a = out[k - 1], b = out[k], e = a[a.length - 1], f = b[0]; if (f[0] > e[0] && f[0] - e[0] < h * 0.8 && rnd() < 0.6) out.splice(k, 0, [e, [(e[0] + f[0]) / 2, Math.max(e[1], f[1]) + h * 0.08], f]); }
    if (o.swoosh) { const e = out[out.length - 1], q = e[e.length - 1]; out.push([q, [q[0] + h * 0.4, q[1] + h * 0.1], [q[0] + h * 1.1, q[1] - h * 0.05]]); }
    if (o.under) out.push([[x - h * 0.1, y + h * 0.16], [(x + cx) / 2, y + h * 0.24], [cx + h * 0.15, y + h * 0.12]]);
    return { strokes: out, w: cx - x };
  }
  function tag(g, word, x, y, h, col, kind, a, o = {}) {
    const W = wordStrokes(word, x, y, h, o);
    for (const st of W.strokes) kind === 'marker' ? marker(g, st, col, Math.max(1.6, h * rr(0.06, 0.085)), a) : spray(g, st, col, Math.max(2.5, h * rr(0.08, 0.12)), a, o.drips ?? 0.03);
    return W.w;
  }
  // a bubble throw-up: per letter an outer colour, a black outline and a white fill with roller streaks, overlapping left to right
  const tmp = document.createElement('canvas'), t = tmp.getContext('2d');
  function throwUp(g, word, x, y, h, fillC, haloC) {
    const W = wordStrokes(word, x, y, h, { slant: rr(-0.08, 0.04), jit: 0.015, tight: 0.86 }), bw = h * 0.25, ol = h * 0.05, halo = h * 0.065;
    const per = []; let k = 0; for (const ch of word) { const n = (L[ch] || L.O).length; per.push(W.strokes.slice(k, k + n).map(st => smooth(st, 3))); k += n; }
    tmp.width = g.canvas.width; tmp.height = g.canvas.height; t.setTransform(g.getTransform());
    for (const st of per) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (const p of st) { g.strokeStyle = rgba(haloC, 0.95); g.lineWidth = bw + 2 * ol + 2 * halo; line(g, p); }
      for (const p of st) for (let j = 0; j < p.length; j += 9) if (rnd() < 0.12) drip(g, [p[j][0] + rr(-bw * 0.4, bw * 0.4), p[j][1] + bw / 2 + ol + halo * 0.6], haloC, halo * 2.2, 0.95);
      for (const p of st) { g.strokeStyle = 'rgba(92,88,84,0.85)'; g.lineWidth = bw + 2 * ol; line(g, p); }
      t.save(); t.setTransform(1, 0, 0, 1, 0, 0); t.clearRect(0, 0, tmp.width, tmp.height); t.restore();
      t.globalCompositeOperation = 'source-over'; t.lineCap = 'round'; t.lineJoin = 'round';
      for (const p of st) { t.strokeStyle = rgba(fillC, 1); t.lineWidth = bw; line(t, p); }
      t.globalCompositeOperation = 'source-atop';                                  // roller streaks and thin patches in the fill
      for (let yy = y - h * 1.3; yy < y + h * 0.4; yy += rr(2, 6)) { t.fillStyle = rgba(rnd() < 0.5 ? [150, 152, 158] : [250, 250, 252], rr(0.08, 0.3)); t.fillRect(x - h, yy, W.w + h * 2, rr(1, 3)); }
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(tmp, 0, 0); g.restore();
    }
    return W.w;
  }
  // ---------------------------------------------------------------- the small stuff
  const doodle = {
    stars: (g, x, y, s, c) => { for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) { const a = j * Math.PI / 3 + rr(-0.1, 0.1), cx = x + k * s * 1.2; marker(g, [[cx - Math.cos(a) * s / 2, y - Math.sin(a) * s / 2], [cx + Math.cos(a) * s / 2, y + Math.sin(a) * s / 2]], c, s * 0.13); } },
    heart: (g, x, y, s, c) => { const p = []; for (let k = 0; k <= 40; k++) { const a = k / 40 * 6.283; p.push([x + s * 0.5 * Math.sin(a) ** 3, y - s * 0.5 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16]); } marker(g, p, c, s * 0.1); },
    smile: (g, x, y, s, c) => { const p = []; for (let k = 0; k <= 30; k++) { const a = k / 30 * 6.283; p.push([x + Math.cos(a) * s / 2, y + Math.sin(a) * s / 2]); } marker(g, p, c, s * 0.08); g.fillStyle = rgba(c, 0.9); g.fillRect(x - s * 0.17, y - s * 0.14, s * 0.07, s * 0.12); g.fillRect(x + s * 0.1, y - s * 0.14, s * 0.07, s * 0.12); marker(g, [[x - s * 0.22, y + s * 0.1], [x, y + s * 0.24], [x + s * 0.22, y + s * 0.1]], c, s * 0.08); },
    clover: (g, x, y, s, c) => { for (const [dx, dy] of [[0, -0.28], [-0.27, 0.08], [0.27, 0.08]]) { const p = []; for (let k = 0; k <= 24; k++) { const a = k / 24 * 6.283; p.push([x + (dx + Math.cos(a) * 0.22) * s, y + (dy + Math.sin(a) * 0.22) * s]); } marker(g, p, c, s * 0.08); } marker(g, [[x, y + 0.2 * s], [x + 0.08 * s, y + 0.5 * s]], c, s * 0.08); },
    arrow: (g, x, y, s, c) => { marker(g, [[x, y], [x + s * 0.5, y - s * 0.06], [x + s, y]], c, s * 0.07); marker(g, [[x + s * 0.82, y - s * 0.14], [x + s, y], [x + s * 0.82, y + s * 0.14]], c, s * 0.07); },
    cross: (g, x, y, s, c) => { marker(g, [[x - s / 2, y], [x + s / 2, y]], c, s * 0.12); marker(g, [[x, y - s / 2], [x, y + s / 2]], c, s * 0.12); },
  };
  // a patch buffed over: flat grey or off-white with ragged edges and roller marks
  function buff(g, x, y, w, h) {
    const c = pick([[132, 96, 84], [150, 128, 116], [118, 104, 98], [140, 112, 100]]), n = 22;   // dull paint over brick, gone patchy
    g.fillStyle = rgba(c, 0.72); g.beginPath();
    for (let k = 0; k < n; k++) g.lineTo(x + w * k / n + rr(-6, 6), y + rr(-8, 4));
    for (let k = 0; k < n; k++) g.lineTo(x + w + rr(-8, 4), y + h * k / n + rr(-6, 6));
    for (let k = 0; k < n; k++) g.lineTo(x + w * (1 - k / n) + rr(-6, 6), y + h + rr(-4, 8));
    for (let k = 0; k < n; k++) g.lineTo(x + rr(-4, 8), y + h * (1 - k / n) + rr(-6, 6));
    g.fill();
    for (let yy = y; yy < y + h; yy += rr(3, 8)) { g.fillStyle = rgba(rnd() < 0.5 ? [255, 255, 255] : [60, 60, 60], rr(0.03, 0.08)); g.fillRect(x, yy, w, rr(2, 5)); }
  }
  // ---------------------------------------------------------------- the four panels
  const PW = 1024, PH = 512, cv = document.createElement('canvas'); cv.width = PW * 2; cv.height = PH * 2; const G = cv.getContext('2d');
  const INK0 = { black: [24, 23, 22], navy: [40, 52, 96], blue: [52, 84, 150], red: [138, 34, 30], maroon: [96, 26, 30], orange: [214, 104, 40], ochre: [150, 128, 60], olive: [110, 110, 58], sky: [120, 160, 210] };
  // years of sun and rain: every colour bleached toward the chalky stone (pastel), black only to a soft charcoal
  const INK = {}; for (const k in INK0) { const f = k === 'black' ? 0.38 : 0.5; INK[k] = INK0[k].map((v, i) => Math.round(v + ([206, 200, 188][i] - v) * f)); }
  const FADED = ['red', 'maroon', 'navy', 'orange', 'ochre', 'olive', 'black', 'blue'], NEW = ['black', 'black', 'navy', 'red', 'blue', 'maroon', 'orange'];
  const NAMES = ['DACA', 'FILB', 'SASA', 'BIKO', 'TANO', 'KROM', 'ZEPH', 'LUKA', 'MIRO', 'VEX', 'NOE', 'KORS', 'BOBA', 'IVAN', 'PIXO', 'RAKE', 'OSKE', 'TEMO', 'JUNO', 'BRAT', 'KAJA', 'ZORA', 'MILE', 'OLJA'];
  function panel(ox, oy, ps) {
    seed = ps * 7919; G.save(); G.beginPath(); G.rect(ox, oy, PW, PH); G.clip(); G.translate(ox, oy);
    const at = (fx, fy) => [fx * PW, fy * PH];
    for (let k = 0; k < 34; k++) { const [x, y] = at(rr(-0.08, 0.86), rr(0.2, 1.02)); tag(G, pick(NAMES), x, y, rr(40, 140), INK[pick(FADED)], rnd() < 0.55 ? 'spray' : 'marker', rr(0.22, 0.52), { drips: 0.02, join: rnd() < 0.4, slant: rr(-0.35, 0.15) }); }   // years of old tags
    for (let k = 0, n = 1 + (rnd() < 0.6 ? 1 : 0); k < n; k++) buff(G, rr(0, PW * 0.7), rr(PH * 0.05, PH * 0.45), rr(PW * 0.18, PW * 0.38), rr(PH * 0.25, PH * 0.5));
    const tu = ps % 2 === 1;                                                          // a throw-up on two of the four
    if (tu) {
      const word = ps === 1 ? 'DRENN' : 'SAIYY', h = PH * rr(0.42, 0.48), x = PW * rr(0.06, 0.12), y = PH * rr(0.74, 0.8);
      const w = throwUp(G, word, x, y, h, ps === 1 ? [236, 236, 238] : [226, 230, 238], ps === 1 ? INK.orange : INK.sky);
      tag(G, ps === 1 ? 'SAIYY' : 'DRENN', x + w * 0.22, y - h * 0.34, h * 0.3, INK.black, 'spray', 0.95, { drips: 0.05 });   // tagged over the piece
      tag(G, '07', x + w * 0.86, y - h * 0.18, h * 0.17, INK.black, 'marker', 0.9);
    }
    const spots = [[0.05, 0.38], [0.5, 0.3], [0.62, 0.62], [0.3, 0.95], [0.72, 0.93], [0.08, 0.98], [0.45, 0.6], [0.8, 0.34]];
    for (let k = spots.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [spots[k], spots[j]] = [spots[j], spots[k]]; }
    const want = tu ? [['DRENN', 'marker'], ['SAIYY', 'marker']] : [['DRENN', 'spray'], ['SAIYY', 'spray'], ['DRENN', 'marker']];
    let put = 0; for (let k = 0; k < spots.length && put < 6; k++) {
      const [x, y] = at(...spots[k]); if (tu && x < PW * 0.66 && y > PH * 0.28 && y < PH * 0.92) continue;   // not over the piece
      const [w, kind] = want[put] ?? [pick(NAMES), rnd() < 0.55 ? 'spray' : 'marker']; put++;
      tag(G, w, x, y, rr(55, kind === 'spray' ? 115 : 80), INK[pick(NEW)], kind, rr(0.85, 0.97), { swoosh: rnd() < 0.35, under: rnd() < 0.25, drips: 0.04, join: kind === 'marker' && rnd() < 0.6, slant: rr(-0.35, 0.12) });
    }
    const smalls = ['stars', 'heart', 'smile', 'clover', 'arrow', 'cross', 'stars'];
    for (let k = 0; k < 7; k++) { const [x, y] = at(rr(0.03, 0.95), rr(0.12, 0.95)); doodle[pick(smalls)](G, x, y, rr(26, 50), INK[pick(['black', 'navy', 'red', 'blue'])]); }
    for (let k = 0; k < 4; k++) { const [x, y] = at(rr(0.05, 0.9), rr(0.15, 0.95)); tag(G, pick(['24', '2026', '19', '67', '33', 'DRENN', 'SAIYY']), x, y, rr(22, 34), INK[pick(['black', 'navy', 'maroon'])], 'marker', 0.9); }
    // ageing: chalky bleach over the paint (blotchy, sun-faded), then paint worn away in patches, grain and rain runs
    G.globalCompositeOperation = 'source-atop';
    G.fillStyle = 'rgba(208,202,190,0.2)'; G.fillRect(0, 0, PW, PH);
    for (let k = 0; k < 40; k++) { const x = rnd() * PW, y = rnd() * PH, r = rr(60, 200), gr = G.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(214,208,196,${rr(0.1, 0.3)})`); gr.addColorStop(1, 'rgba(214,208,196,0)'); G.fillStyle = gr; G.fillRect(x - r, y - r, 2 * r, 2 * r); }
    G.globalCompositeOperation = 'destination-out';
    G.fillStyle = 'rgba(0,0,0,0.38)'; G.fillRect(0, 0, PW, PH);                                    // thin, barely there
    for (let k = 0; k < 70; k++) { const x = rnd() * PW, y = rnd() * PH, r = rr(25, 130), gr = G.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(0,0,0,${rr(0.25, 0.7)})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); G.fillStyle = gr; G.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let k = 0; k < 140; k++) { const x = rnd() * PW, y = rr(-0.1, 0.9) * PH, w = rr(2, 9); G.fillStyle = `rgba(0,0,0,${rr(0.15, 0.45)})`; G.fillRect(x, y, w, rr(40, 220)); }   // rain runs
    for (let k = 0; k < 4000; k++) { G.fillStyle = `rgba(0,0,0,${rr(0.3, 0.9)})`; const s = rr(1, 4); G.fillRect(rnd() * PW, rnd() * PH, s, s * rr(0.6, 1.6)); }
    for (let k = 0; k < 900; k++) { G.fillStyle = `rgba(0,0,0,${rr(0.2, 0.8)})`; const s = rr(1, 3); G.fillRect(rnd() * PW, rnd() * PH, s, s); }
    const fade = G.createLinearGradient(0, PH, 0, PH * 0.75); fade.addColorStop(0, 'rgba(0,0,0,0.5)'); fade.addColorStop(1, 'rgba(0,0,0,0)'); G.fillStyle = fade; G.fillRect(0, PH * 0.75, PW, PH * 0.25);
    const edge = G.createLinearGradient(0, 0, PW, 0); edge.addColorStop(0, 'rgba(0,0,0,0.75)'); edge.addColorStop(0.05, 'rgba(0,0,0,0)'); edge.addColorStop(0.95, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,0.75)'); G.fillStyle = edge; G.fillRect(0, 0, PW, PH);
    G.globalCompositeOperation = 'source-over'; G.restore();
  }
  for (let k = 0; k < 4; k++) panel((k % 2) * PW, Math.floor(k / 2) * PH, k + 1);
  tmp.width = tmp.height = 1;
  const tex = sent(new THREE.CanvasTexture(cv)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  // ---------------------------------------------------------------- where: the wharf walls beside the bridges, clear of stairs, doors, the lavoir, lifebuoys, ivy
  const zw = P.CANAL.wharf, yw = P.CANAL.yWharf, W = 4.4, Hh = 2.2, SW = P.STAIR.w;
  const blocked = (x, sd) => P.BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2 + W / 2 + 0.3)
    || P.STAIRS.some(s => s.side === sd && x + W / 2 > s.xs - SW - 2.2 && x - W / 2 < s.xs + 0.6)
    || (P.DOORS ?? []).some(d => d.level === 'wharf' && Math.sign(d.p[1]) === sd && Math.abs(d.p[0] - x) < W / 2 + 1.2)
    || (P.FEATURES ?? []).some(f => f.kind === 'lavoir' && f.side === sd && Math.abs(x - f.x) < f.w / 2 + W / 2 + 0.5)
    || (P.PROPS ?? []).some(pp => pp.m === 'lifebuoy' && Math.sign(pp.p[1]) === sd && Math.abs(pp.p[0] - x) < W / 2 + 0.6)
    || ivy.some(([ix, isd, iw]) => isd === sd && Math.abs(ix - x) < W / 2 + iw / 2 + 0.3)
    || x - W / 2 < P.CANAL.wharfX[0] + 1 || x + W / 2 > P.CANAL.wharfX[1] - 1;
  const pos = [], nor = [], uvs = [], placed = [];
  P.BRIDGES.forEach((b, i) => {
    for (const sd of [-1, 1]) for (const dir of [-1, 1]) {
      let x = null; for (let k = 0; k < 8 && x == null; k++) { const c = b.x + dir * (b.w / 2 + W / 2 + 0.5 + k * 1.5); if (!blocked(c, sd)) x = c; }
      if (x == null) continue;
      const near = placed.filter(p => Math.abs(p.x - x) < 40).map(p => p.cell); let cell = (i * 3 + sd + 1 + (dir + 1) / 2) % 4; for (let k = 0; k < 4 && near.includes(cell); k++) cell = (cell + 1) % 4;
      placed.push({ x, sd, cell });
      const z = sd * zw - sd * 0.008, y0 = yw + 0.12, u0 = (cell % 2) / 2, v0 = 1 - (Math.floor(cell / 2) + 1) / 2;
      const x0 = x + sd * W / 2, x1 = x - sd * W / 2;                                     // the left edge as seen from the canal
      const q = [[x0, y0, z], [x1, y0, z], [x1, y0 + Hh, z], [x0, y0 + Hh, z]], uv = [[u0, v0], [u0 + 0.5, v0], [u0 + 0.5, v0 + 0.5], [u0, v0 + 0.5]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); nor.push(0, 0, -sd); uvs.push(...uv[k]); }
    }
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; scene.add(m);
  return { n: placed.length, placed, canvas: cv };
}
