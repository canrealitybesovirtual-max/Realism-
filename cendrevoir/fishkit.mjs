// Cendrevoir: the angler's things for the model kit: the canal's fish as they lie in the hand or on a table (one builder,
// each kind by its measures and colours in angling.mjs), the telescopic rod shut up to carry, and the pages of the day's
// permit with the catch book. Used by goods.mjs / goodsart.mjs; no scene, no DOM.
import { C, mix, mul, H, N3 } from './goodskit.mjs';
import { FISH, KINDS, cm, kgs, dateAt } from './angling.mjs';

const TAU = Math.PI * 2, sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const at = (A, u) => { for (let i = 1; i < A.length; i++) if (u <= A[i][0]) { const [x0, y0] = A[i - 1], [x1, y1] = A[i]; return y0 + (y1 - y0) * sm(x0, x1, u); } return A[A.length - 1][1]; };
// half depth and half thickness along the body, snout to tail root
const DEEP = [[0, 0.1], [0.06, 0.36], [0.17, 0.7], [0.38, 1], [0.62, 0.84], [0.86, 0.38], [1, 0.3]], THICK = [[0, 0.16], [0.08, 0.6], [0.2, 0.92], [0.36, 1], [0.62, 0.72], [0.86, 0.26], [1, 0.12]];
const PIKE = [[0, 0.2], [0.05, 0.4], [0.15, 0.6], [0.26, 0.86], [0.45, 1], [0.74, 0.94], [0.88, 0.5], [1, 0.4]], PIKET = [[0, 0.5], [0.08, 0.66], [0.22, 0.9], [0.42, 1], [0.72, 0.8], [0.9, 0.34], [1, 0.16]];
const WELS = [[0, 0.3], [0.05, 0.66], [0.14, 0.95], [0.24, 1], [0.45, 0.82], [0.72, 0.5], [1, 0.16]], WELST = [[0, 0.55], [0.05, 0.96], [0.14, 1], [0.24, 0.8], [0.45, 0.56], [0.72, 0.28], [1, 0.07]];

// lying on its side on y 0, the head at -x, the back at +z
export function poisson(b, p) {
  const f = FISH[p.k], B = f.body, L = b.it?.L ?? f.L[1], tl = B.tail * L, x0 = -L / 2, x1 = L / 2 - tl, bl = x1 - x0, hz = B.h * L / 2, ty = B.t * L / 2, [A, T] = B.snout ? [PIKE, PIKET] : B.long ? [WELS, WELST] : [B.round ? DEEP.map(([u, v]) => [u, u > 0.8 ? v + 0.2 : v]) : DEEP, THICK], cy = ty * 1.0, sd = b.sd;
  const Z = u => hz * at(A, u), Y = u => ty * at(T, u), zc = u => hz * 0.1 * (B.long || B.snout ? 0 : Math.sin(Math.PI * Math.min(1, u * 1.15)));      // the back arches more than the belly
  const back = C(B.back), flank = C(B.flank), belly = C(B.belly), n = b.lod ? 20 : 52, na = b.lod ? 16 : 22, net = b.lod ? 0 : B.scales ? 0.15 : B.long || B.snout ? 0.03 : B.slime ? 0.05 : 0.075;
  const skin = (u, a) => {                                      // a: angle round the body from the back (0) to the belly (PI)
    const c = Math.cos(a), g = N3(u * 60, a * 9, sd); let q = c > 0 ? mix(flank, back, sm(0.32, 0.86, c + (g - 0.5) * 0.16)) : mix(flank, belly, sm(0.2, 0.72, -c));
    if (u > 0.23) q = mul(q, 1 - net / 2 + net * ((Math.round(u * n) + Math.round(a / TAU * na)) % 2)); if (!B.long) q = mul(q, 0.94 + 0.12 * g);        // the net of scales (none on the head)
    if (B.bars && u > 0.2 && c > -0.45) q = mix(q, B.bars, 0.72 * sm(0.1, 0.65, Math.sin(u * 47 + Math.sin(a * 3) * 0.3)) * sm(-0.45, 0.1, c)); if (B.spots && c < 0.9 && c > -0.5) q = mix(q, B.spots, 0.75 * sm(0.62, 0.74, N3(u * 24, c * 4.5, sd + 2)));
    if (B.long) q = mix(q, '#77725c', 0.5 * sm(0.55, 0.75, N3(u * 14, a * 3, sd))); if (B.slime) q = mix(q, '#8a7a34', 0.3 * sm(-0.6, 0.2, c) * sm(0.8, 0.1, c));
    const gl = 0.215 - (B.snout ? -0.03 : 0.03) * c * c + 0.01 * c; if (Math.abs(u - gl) < 0.0125 && Math.abs(c) < 0.86) q = mul(q, 0.5); else if (u < gl && u > gl - 0.05 && c < 0.75) q = mul(q, 1.1); if (u < 0.03) q = mul(q, 0.75); if (u > 0.02 && u < (B.snout ? 0.1 : 0.06) && c < 0.05 && c > -0.3) q = mul(q, 0.55); return q;                       // the gill cover's edge, the lips
  };
  b.patch(n, na, (u, v) => { const a = v * TAU, s = Math.sin(a), c = Math.cos(a); return [x0 + bl * u, cy + Y(u) * Math.sign(s) * Math.pow(Math.abs(s), 0.86), zc(u) + Z(u) * c]; }, { col: (u, v) => skin(u, v <= 0.5 ? v * TAU : TAU - v * TAU) });
  b.patch(8, 1, (u, v) => { const a = u * TAU; return [x0 - 0.004 * L * (1 - v), cy + Y(0) * Math.sin(a) * v, zc(0) + Z(0) * Math.cos(a) * v]; }, { col: mul(B.belly, 0.72) });
  // fins, thin skins between rays in the middle plane; the paired ones on the side that shows and under it
  const fin = C(B.fin), ray = (u, v) => mul(fin, 0.82 + 0.3 * (Math.round(u * 8) % 2) + 0.1 * v), web = (u0, u1, side, h, lean, o = {}) => b.patch(8, 2, (u, v) => { const q = u0 + (u1 - u0) * u, z = zc(q) + side * Z(q) * 0.96, hh = h * L * (o.spiny ? 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.22 + u)) - (Math.round(u * 8) % 2 ? 0.1 : 0) : Math.pow(1 - u, 0.55) * 0.9 + 0.12); return [x0 + bl * q + v * lean * L, cy, z + side * v * hh]; }, { col: ray });
  if (B.spiny) { web(0.29, 0.55, 1, 0.085, 0.02, { spiny: 1 }); web(0.58, 0.8, 1, 0.055, 0.03); web(0.64, 0.78, -1, 0.05, 0.03); } else if (B.snout) { web(0.76, 0.93, 1, 0.075, 0.035); web(0.79, 0.93, -1, 0.065, 0.035); } else if (B.long) { web(0.24, 0.28, 1, 0.035, 0.02); web(0.44, 0.99, -1, 0.032, 0.012, { spiny: 1 }); }
  else { web(B.scales ? 0.4 : 0.46, B.scales ? 0.76 : 0.62, 1, B.h * 0.36, 0.045); web(0.72, p.k === 'breme' ? 0.96 : 0.84, -1, B.h * 0.24, 0.035); }
  web(B.snout ? 0.52 : B.spiny ? 0.32 : 0.46, B.snout ? 0.58 : B.spiny ? 0.38 : 0.53, -1, 0.05, 0.03);
  for (const s of [1, -1]) b.patch(5, 2, (u, v) => { const q = 0.225 + 0.02 * u; return [x0 + bl * q + v * L * 0.075, cy + s * (Y(q) * 0.93 + v * L * 0.011), zc(q) - Z(q) * 0.42 - (u - 0.35) * v * L * 0.06]; }, { col: (u, v) => mix(mix(flank, belly, 0.4), fin, 0.25 + 0.5 * v) });
  // the tail: forked, round in the tench and the wels
  const ped = Z(1), fork = B.round || B.long ? 0.06 : B.snout ? 0.24 : 0.36, sp = L * (B.long ? 0.045 : B.h * 0.42 + 0.03); b.patch(10, 3, (u, v) => { const e = u * 2 - 1; return [x1 - 0.012 * L * (1 - v) + v * tl * (1.0 - fork * (1 - Math.abs(e))), cy, zc(1) + e * (ped * (1 - v * 0.2) + v * sp)]; }, { col: ray });
  // the eyes; the wels has long whiskers
  const eu = B.long ? 0.045 : B.snout ? 0.115 : 0.095, er = L * (B.long ? 0.0075 : 0.021 * Math.pow(0.18 / Math.max(0.12, L), 0.22)), ez = zc(eu) + Z(eu) * (B.long ? 0.55 : B.snout ? 0.5 : 0.3), ex = x0 + bl * eu, sa = Math.sqrt(Math.max(0, 1 - ((ez - zc(eu)) / Z(eu)) ** 2));
  for (const s of [1, -1]) { const y = cy + s * Y(eu) * Math.pow(sa, 0.86); b.at(ex, y - s * er * 0.25, ez, () => b.blob(er, er * 0.55, er, { col: B.eye, seg: 8, nv: 5 })); b.at(ex, y + s * er * 0.1, ez, () => b.blob(er * 0.6, er * 0.42, er * 0.6, { col: '#0e0e0c', seg: 7, nv: 4 })); }
  if (B.whiskers) for (const s of [1, -1]) { b.tube([[x0 + 0.01 * L, cy + s * ty * 0.5, zc(0) + Z(0) * 0.6], [x0 + 0.04 * L, cy + s * ty * 0.9, hz * 0.2], [x0 + 0.17 * L, cy + s * ty * 0.7, -hz * 0.5]], v => L * 0.0035 * (1.15 - v), { col: '#4a463a', seg: 4, nv: 8 }); b.tube([[x0 + 0.02 * L, cy + s * ty * 0.35, -Z(0) * 0.8], [x0 + 0.045 * L, cy + s * ty * 0.4, -hz * 1.15]], L * 0.002, { col: '#a39a86', seg: 3 }); }
}

// a telescopic rod pushed together (0.98 m), lying along x: cork handle, the reel under it, the sections' rings close together
export function canne(b, p) {
  const c = p.c ?? '#26332e', y = 0.026; const o = { seg: 8 }, R = '#8d9190';
  b.tube([[-0.49, y, 0], [-0.17, y, 0]], v => 0.0135 + 0.0018 * Math.sin(v * 9), { ...o, nv: 8, col: (u, v) => mix('#b78c58', '#8d6538', N3(v * 40, u * 9, 3) * 0.8) }); b.tube([[-0.5, y, 0], [-0.485, y, 0]], 0.015, { ...o, col: '#1b1c1b' });
  if (!p.butt) {
  b.tube([[-0.17, y, 0], [0.4, y, 0]], v => 0.0125 - 0.003 * v, { ...o, nv: 3, col: c }); b.tube([[-0.165, y, 0], [-0.15, y, 0]], 0.0135, { ...o, col: '#a88a3c' });
  for (let i = 0; i < 5; i++) b.at(0.4 + i * 0.016, y, 0, () => { b.tube([[0, 0, 0], [0.012, 0, 0]], 0.0092 - i * 0.0013, { ...o, col: i % 2 ? c : '#121413' }); b.tube([...Array(9)].map((_, k) => { const a = k / 8 * TAU; return [0.006, Math.cos(a) * (0.008 - i * 0.0011), 0.017 - i * 0.002 + Math.sin(a) * (0.008 - i * 0.0011)]; }), 0.0009, { seg: 4, nv: 8, closed: true, col: R }); });
  b.tube([[0.476, y, 0], [0.49, y, 0]], 0.0042, { ...o, col: '#101211' });
  }
  // the reel: foot, body, spool with its line, bail, crank
  b.at(-0.24, y, 0.03, () => { b.box(0.07, 0.006, 0.012, { c: 1, col: '#3a3d3c' }); b.at(0.004, 0, 0.018, () => b.box(0.012, 0.01, 0.034, { c: 1, col: '#3a3d3c' })); b.at(-0.004, 0, 0.044, () => { b.blob(0.03, 0.017, 0.02, { col: '#4a4e4d' }); b.tube([[0.022, 0, 0], [0.034, 0, 0]], 0.0225, { seg: 12, col: R }); b.tube([[0.034, 0, 0], [0.052, 0, 0]], 0.0175, { seg: 12, col: '#c9c9a4' }); b.tube([[0.052, 0, 0], [0.057, 0, 0]], 0.0215, { seg: 12, col: R }); b.tube([[0.03, 0, -0.024], [0.055, 0.012, -0.012], [0.058, 0.016, 0.008], [0.032, 0, 0.024]], 0.0011, { seg: 4, col: '#c0c4c2' }); b.tube([[-0.004, 0.016, 0], [-0.004, 0.026, 0], [-0.03, 0.028, 0.012]], 0.0026, { seg: 5, col: R }); b.at(-0.032, 0.033, 0.012, () => b.blob(0.006, 0.009, 0.006, { col: '#1b1c1b' })); }); });
}

// ------------------------------------------------ the day's permit and, on its back, the catch book
export const ANGLER = { book: {}, total: 0, today: {} };            // fishing.mjs keeps it
const MON = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], full = d => { const t = dateAt(d); return `${t.getUTCDate() === 1 ? '1er' : t.getUTCDate()} ${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };
function silhouette(g, k, x, y, w) {                                // a fish drawn as in a guide, head to the left
  const B = FISH[k].body, h = w * B.h * 0.5, A = B.snout ? PIKE : B.long ? WELS : DEEP, bl = w * (1 - B.tail); g.beginPath(); for (let i = 0; i <= 20; i++) g.lineTo(x + bl * i / 20, y - h * at(A, i / 20) * 1.06); g.lineTo(x + w, y - h * 0.62); g.lineTo(x + w * (B.long || B.round ? 0.995 : 0.95), y); g.lineTo(x + w, y + h * 0.62); for (let i = 20; i >= 0; i--) g.lineTo(x + bl * i / 20, y + h * at(A, i / 20) * 0.94); g.closePath();
  const q = g.createLinearGradient(0, y - h, 0, y + h); q.addColorStop(0, B.back); q.addColorStop(0.45, B.flank); q.addColorStop(1, B.belly); g.fillStyle = q; g.fill(); g.strokeStyle = 'rgba(40,34,24,0.7)'; g.lineWidth = 1.2; g.stroke(); g.fillStyle = B.fin; g.beginPath(); const d = B.snout ? 0.68 : 0.36; g.moveTo(x + bl * d, y - h * 0.98); g.lineTo(x + bl * (d + 0.05), y - h * 1.5); g.lineTo(x + bl * (d + 0.24), y - h * 0.92); g.fill(); g.fillStyle = '#15140f'; g.beginPath(); g.arc(x + bl * 0.1, y - h * 0.2, Math.max(1.4, w * 0.011), 0, 7); g.fill();
}
export function permisPages(it, g, W, H, page, { PAPER, foot, wrap }) {
  const ink = '#2b2620', d = it.d ?? 0;
  if (page === 0) {
    PAPER(g, W, H, '#dfe6d6', 9); g.strokeStyle = '#4a6a52'; g.lineWidth = 6; g.strokeRect(24, 24, W - 48, H - 84); g.fillStyle = '#3f5f49'; g.fillRect(24, 24, W - 48, 132); g.fillStyle = '#f0ecd8'; g.textAlign = 'center'; g.font = 'bold 54px Georgia, serif'; g.fillText('CARTE DE PÊCHE', W / 2, 92); g.font = '25px Georgia, serif'; g.fillText('Carte journalière · Canal du Val', W / 2, 134);
    g.fillStyle = ink; g.font = '23px Georgia, serif'; g.fillText('AAPPMA « La Gaule du Val », Cendrevoir', W / 2, 200); silhouette(g, 'brochet', W * 0.2, 262, W * 0.6); g.font = '22px Georgia, serif'; g.fillStyle = '#5a5444'; g.fillText('valable le', W / 2, 346); g.fillStyle = '#8a2f34'; g.font = 'bold 44px Georgia, serif'; g.fillText(full(d), W / 2, 396); g.fillStyle = ink; g.textAlign = 'left'; g.font = '21px Georgia, serif'; let y = 458;
    for (const t of ["Pêche autorisée d'une demi-heure avant le lever du soleil à une demi-heure après son coucher. Une ligne.", 'Brochet : 60 cm au moins. Sandre : 50 cm au moins. Trois carnassiers par jour, dont deux brochets.', "Brochet et sandre fermés du dernier dimanche de janvier au dernier samedi d'avril.", 'Tout poisson trop petit est remis à l’eau aussitôt, avec soin.', "Pas de canne sous l'orage : elle conduit la foudre."]) { g.fillText('•', 58, y); y += wrap(g, t, 84, y, W - 146, 29) * 29 + 13; }
    g.fillStyle = '#5a5444'; g.font = 'italic 20px Georgia, serif'; g.textAlign = 'right'; g.fillText('n° ' + String(2140 + (it.i ?? 0) * 3).padStart(6, '0'), W - 56, H - 84); foot(g, W, H, 'Day permit: from half an hour before sunrise to half an hour after sunset; pike 60 cm, pike-perch 50 cm'); return 2;
  }
  PAPER(g, W, H, '#ece5d3', 12); g.fillStyle = ink; g.textAlign = 'center'; g.font = 'bold 44px Georgia, serif'; g.fillText('Carnet de prises', W / 2, 78); g.font = 'italic 21px Georgia, serif'; g.fillStyle = '#5a5444'; const n = KINDS.reduce((a, k) => a + (ANGLER.book[k]?.n ?? 0), 0); g.fillText(n ? `${n} poisson${n > 1 ? 's' : ''} pris au canal` : 'Rien encore', W / 2, 110); g.fillStyle = '#8f8468'; g.fillRect(40, 128, W - 80, 1.5);
  KINDS.forEach((k, i) => { const b = ANGLER.book[k], y = 176 + i * 82; g.globalAlpha = b ? 1 : 0.22; silhouette(g, k, 48, y - 4, 150); g.globalAlpha = 1; g.textAlign = 'left'; g.fillStyle = b ? ink : '#a59b84'; g.font = 'bold 25px Georgia, serif'; g.fillText(FISH[k].n, 222, y - 4); g.font = '18px Georgia, serif'; g.fillStyle = b ? '#5a5444' : '#a59b84'; g.fillText(b ? full(b.day) : '…', 222, y + 20); g.textAlign = 'right'; if (b) { g.fillStyle = ink; g.font = 'bold 25px Georgia, serif'; g.fillText(`${cm(b.L)} cm · ${kgs(b.kg)}`, W - 48, y - 4); g.font = '18px Georgia, serif'; g.fillStyle = '#5a5444'; g.fillText(`${b.n} pris`, W - 48, y + 20); } g.fillStyle = 'rgba(143,132,104,0.5)'; g.fillRect(40, y + 36, W - 80, 1); });
  foot(g, W, H, 'Catch book: your best of each kind'); return 2;
}
export const permisFace = (g, W, H) => { g.fillStyle = '#dfe6d6'; g.fillRect(0, 0, W, H); g.fillStyle = '#3f5f49'; g.fillRect(0, 0, W, H * 0.3); g.fillStyle = '#f0ecd8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${Math.round(W * 0.1)}px Georgia, serif`; g.fillText('CARTE DE PÊCHE', W / 2, H * 0.16); silhouette(g, 'brochet', W * 0.22, H * 0.5, W * 0.56); g.fillStyle = 'rgba(50,45,38,0.55)'; for (let i = 0; i < 4; i++) g.fillRect(W * 0.12, H * (0.68 + i * 0.07), W * (i === 3 ? 0.4 : 0.76), 2); };
