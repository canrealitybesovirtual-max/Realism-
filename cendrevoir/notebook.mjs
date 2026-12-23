// Cendrevoir: the notebook, a school exercise book you carry (J, NOTES on a phone, hold X in the headset). Five pages:
// À faire (the notes you have taken, in the hand they were written in, with what they say in English), Cartes (twelve old
// postcards), Herbier (ten pressed leaves), Courrier (cards you write and post, and the answers), Carnet (places you have
// walked to, the stamps, what stands in your flat). It also shows one thing large: a note just read, a card just found, a
// letter. One canvas, drawn only when something changes, shown as a page on a computer and phone and as a sheet in front
// of you in the headset; the same ring, keys and stick as the calendar (index.html sends them here while it is open).
import { CARDS, LEAVES, PLACES, STAMPS, PIECES, PEOPLE, TOPICS } from './errandplan.mjs';
import { dateOf, MO, WD } from './season.mjs';

const W = 640, H = 900, INK = '#27314e', PENCIL = '#7b7567', RED = '#a83a2c', PAPER = '#f3ecd9';
export const HANDS = ["'Segoe Script'", "'Bradley Hand'", "'Snell Roundhand'", "'Comic Sans MS'"], hand = (px, k = 0, b = '') => `${b} ${px}px ${HANDS[k % 4]}, 'Segoe Script', 'Bradley Hand', 'Apple Chancery', 'Dancing Script', Georgia, cursive`.trim();
const serif = (px, b = '') => `${b} ${px}px Georgia, 'Times New Roman', serif`.trim(), sans = (px, b = '') => `${b} ${px}px system-ui, sans-serif`.trim();
export const dayName = d => { const t = dateOf(d); return `${WD[t.wd]} ${t.d} ${MO[t.m - 1]}`; };
const rnd = s => { let v = s % 2147483646 + 1; return () => (v = v * 16807 % 2147483647) / 2147483647; };
export function wrap(g, text, x, y, w, lh, max = 99) { text = String(text).replace(/ ([!?:;])/g, '\u00a0$1'); let line = '', n = 0; for (const q of text.split(' ')) { const t = line ? line + ' ' + q : q; if (g.measureText(t).width > w && line) { g.fillText(line, x, y + n++ * lh); line = q; if (n >= max) return y + n * lh; } else line = t; } if (line) g.fillText(line, x, y + n++ * lh); return y + n * lh; }

// ---------------------------------------------------------------- a leaf pressed on the page, drawn from its real outline (unit: 1 = its length)
const LCOL = { platane: ['#a8853f', '#6d5426'], tilleul: ['#b7a045', '#77682b'], marronnier: ['#a5682f', '#6a3f1c'], chene: ['#8f6a35', '#5b421f'], sapin: ['#3f5a3a', '#6b5437'], buis: ['#5c7040', '#4a4a2a'], lierre: ['#48603c', '#a9b28a'], roseau: ['#a89a62', '#7d7146'], peuplier: ['#c2a83e', '#85722a'], vigne: ['#a34a2c', '#6b2c1c'] };
export function drawLeaf(g, id, cx, cy, s, tilt = 0) {
  const [c, v] = LCOL[id]; g.save(); g.translate(cx, cy); g.rotate(tilt); g.scale(s, s); g.lineJoin = g.lineCap = 'round';
  const grad = g.createLinearGradient(-0.3, -0.5, 0.3, 0.5); grad.addColorStop(0, c); grad.addColorStop(0.55, c); grad.addColorStop(1, v);
  const fill = () => { g.fillStyle = 'rgba(70,50,20,0.16)'; g.save(); g.translate(0.015, 0.02); g.fill(); g.restore(); g.fillStyle = grad; g.fill(); }, vein = (w = 0.011) => { g.strokeStyle = v; g.lineWidth = w; g.stroke(); };
  const stem = (x0, y0, x1, y1, w = 0.02) => { g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + 0.02, (y0 + y1) / 2, x1, y1); vein(w); };
  // lobed leaves: tips and the bays between them, on one side; mirrored. Straight-edged teeth or round lobes
  const lobed = (tips, round) => { const L = [...tips].reverse().map(([x, y]) => [-x, y]).slice(1), A = [...tips, ...[...tips].slice(0, -1).reverse().map(([x, y]) => [-x, y])]; void L; g.beginPath(); g.moveTo(...A[0]); for (let i = 1; i < A.length; i++) { const p = A[i - 1], q = A[i]; if (round) { const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; g.quadraticCurveTo(p[0], p[1], m[0], m[1]); } else g.lineTo(...q); } g.closePath(); };
  if (id === 'platane' || id === 'vigne') {
    lobed(id === 'platane' ? [[0, 0.3], [0.13, 0.33], [0.3, 0.3], [0.27, 0.22], [0.5, 0.08], [0.38, 0.03], [0.4, -0.06], [0.24, -0.08], [0.3, -0.22], [0.19, -0.2], [0.12, -0.36], [0, -0.5]]
      : [[0, 0.22], [0.05, 0.36], [0.17, 0.38], [0.25, 0.3], [0.36, 0.28], [0.35, 0.16], [0.44, 0.06], [0.36, -0.03], [0.38, -0.14], [0.26, -0.14], [0.26, -0.26], [0.16, -0.26], [0.12, -0.36], [0.05, -0.36], [0, -0.44]]); fill();
    g.beginPath(); for (const [x, y] of [[0, -0.42], [0.26, -0.16], [-0.26, -0.16], [0.36, 0.08], [-0.36, 0.08]]) { g.moveTo(0, 0.24); g.lineTo(x, y); for (const k of [0.4, 0.62, 0.8]) for (const q of [-1, 1]) { const a = Math.atan2(y - 0.24, x) + q * 0.7, px = x * k, py = 0.24 + (y - 0.24) * k, l = 0.13 * (1 - k * 0.6); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); } } vein(0.008); stem(0, 0.24, 0.05, 0.62);
  } else if (id === 'chene') {
    lobed([[0, 0.4], [0.05, 0.36], [0.1, 0.3], [0.05, 0.24], [0.17, 0.2], [0.18, 0.1], [0.08, 0.08], [0.23, 0.02], [0.25, -0.1], [0.1, -0.1], [0.23, -0.18], [0.22, -0.3], [0.09, -0.26], [0.14, -0.38], [0.08, -0.46], [0, -0.47]], true); fill();
    g.beginPath(); g.moveTo(0, 0.4); g.lineTo(0, -0.44); for (const [y, x] of [[0.26, 0.09], [0.14, 0.15], [0.01, 0.2], [-0.14, 0.2], [-0.27, 0.12]]) for (const q of [-1, 1]) { g.moveTo(0, y + 0.03); g.lineTo(q * x, y - 0.08); } vein(0.009); stem(0, 0.4, 0.01, 0.5);
  } else if (id === 'tilleul' || id === 'peuplier') {
    const t = id === 'tilleul'; g.beginPath(); if (t) { g.moveTo(0, 0.22); g.bezierCurveTo(-0.12, 0.42, -0.46, 0.26, -0.37, -0.02); g.bezierCurveTo(-0.3, -0.24, -0.08, -0.3, 0, -0.48); g.bezierCurveTo(0.08, -0.3, 0.32, -0.24, 0.36, 0.0); g.bezierCurveTo(0.42, 0.24, 0.14, 0.38, 0, 0.22); } else { g.moveTo(0, 0.26); g.quadraticCurveTo(-0.3, 0.27, -0.4, 0.12); g.quadraticCurveTo(-0.22, -0.12, 0, -0.44); g.quadraticCurveTo(0.22, -0.12, 0.4, 0.12); g.quadraticCurveTo(0.3, 0.27, 0, 0.26); } g.closePath(); fill();
    g.setLineDash([0.012, 0.022]); g.strokeStyle = PAPER; g.lineWidth = 0.016; g.stroke(); g.setLineDash([]);   // the fine teeth of the margin
    g.beginPath(); g.moveTo(0, 0.24); g.lineTo(0, -0.42); for (const [y, x] of [[0.2, 0.3], [0.08, 0.27], [-0.05, 0.2], [-0.18, 0.12]]) for (const q of [-1, 1]) { g.moveTo(0, y); g.quadraticCurveTo(q * x * 0.6, y - 0.05, q * x, y - 0.13 * (t ? 1.2 : 0.8)); } vein(0.009); stem(0, 0.24, 0.06, 0.6, 0.016);
  } else if (id === 'marronnier') {
    for (const [a, l] of [[-1.95, 0.34], [1.95, 0.34], [-1.25, 0.47], [1.25, 0.47], [-0.62, 0.55], [0.62, 0.55], [0, 0.6]]) { g.save(); g.translate(0, 0.14); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-0.03 * l, -0.4 * l, -0.24 * l, -0.7 * l, 0, -l); g.bezierCurveTo(0.24 * l, -0.7 * l, 0.03 * l, -0.4 * l, 0, 0); fill(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l * 0.96); for (let k = 0.4; k < 0.9; k += 0.13) for (const q of [-1, 1]) { g.moveTo(0, -l * k); g.lineTo(q * 0.12 * l, -l * (k + 0.1)); } vein(0.006); g.restore(); } stem(0, 0.14, 0.04, 0.62, 0.022);
  } else if (id === 'lierre') {
    lobed([[0, 0.2], [0.1, 0.32], [0.28, 0.24], [0.42, 0.1], [0.24, 0.0], [0.33, -0.18], [0.14, -0.16], [0, -0.44]]); fill(); g.beginPath(); for (const [x, y] of [[0, -0.4], [0.28, -0.14], [-0.28, -0.14], [0.36, 0.11], [-0.36, 0.11]]) { g.moveTo(0, 0.2); g.lineTo(x, y); } vein(0.014); stem(0, 0.2, 0.08, 0.6, 0.016);
  } else if (id === 'roseau') {
    for (const [a, l, y] of [[-0.5, 0.75, 0.3], [0.42, 0.66, 0.12], [-0.3, 0.5, -0.05]]) { g.save(); g.translate(0, y); g.rotate(a); g.beginPath(); g.moveTo(-0.018, 0); g.quadraticCurveTo(-0.05, -l * 0.4, 0.05, -l); g.quadraticCurveTo(0.03, -l * 0.4, 0.02, 0); fill(); g.restore(); } stem(0, 0.55, 0.0, -0.28, 0.02);
    const r = rnd(9); g.strokeStyle = '#6f4e46'; g.lineWidth = 0.007; for (let i = 0; i < 60; i++) { const k = r(), y = -0.2 - k * 0.32, l = 0.16 * (1 - k * 0.6), q = r() - 0.35; g.beginPath(); g.moveTo(0, y); g.quadraticCurveTo(q * l, y - 0.05, q * l * 1.5, y - 0.02 + r() * 0.05); g.stroke(); }
  } else {                                                          // a twig: fir needles in two combed rows, box leaves in pairs
    const fir = id === 'sapin'; const twig = (x0, y0, a, L) => { g.save(); g.translate(x0, y0); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); vein(0.016);
      if (fir) { g.strokeStyle = c; g.lineWidth = 0.017; for (let y = 0.02; y < L; y += 0.026) for (const q of [-1, 1]) { const l = 0.13 * Math.min(1, (L - y) * 5 + 0.35); g.beginPath(); g.moveTo(0, -y); g.lineTo(q * l, -y - 0.045); g.stroke(); } }
      else { for (let y = 0.05; y < L; y += 0.085) for (const q of [-1, 1]) { g.save(); g.translate(0, -y); g.rotate(q * 0.95); g.beginPath(); g.ellipse(0, -0.065, 0.038, 0.066, 0, 0, 7); g.fillStyle = c; g.fill(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -0.12); g.strokeStyle = '#a9b080'; g.lineWidth = 0.006; g.stroke(); g.restore(); } g.beginPath(); g.ellipse(0, -L - 0.03, 0.03, 0.055, 0, 0, 7); g.fillStyle = c; g.fill(); } g.restore(); };
    twig(0, 0.5, 0, 0.92); twig(0, 0.2, 0.75, 0.42); twig(0, 0.05, -0.75, 0.38);
  }
  g.restore();
}
// a strip of gummed paper holds it to the page
function tape(g, x, y, w, a) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = 'rgba(226,214,172,0.82)'; g.fillRect(-w / 2, -6, w, 12); g.strokeStyle = 'rgba(150,130,80,0.3)'; g.lineWidth = 1; g.strokeRect(-w / 2, -6, w, 12); g.restore(); }

// ---------------------------------------------------------------- an old card's picture: the grey photograph printed in sepia, foxed and worn (also on the cards lying in the town)
export function paintCard(g, i, img, x, y, w, h) {
  const c = CARDS[i], r = rnd(i * 77 + 5), m = Math.round(w * 0.025), cap = Math.round(h * 0.1); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#ddcca4'; g.fillRect(x, y, w, h);
  if (img) { g.drawImage(img, x + m, y + m, w - 2 * m, h - 2 * m - cap); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#e3bf8a'; g.fillRect(x, y, w, h); g.globalCompositeOperation = 'lighten'; g.fillStyle = '#3a2616'; g.fillRect(x + m, y + m, w - 2 * m, h - 2 * m - cap); g.globalCompositeOperation = 'source-over'; }
  g.fillStyle = '#4a2f1c'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = serif(cap * 0.62, 'italic'); g.fillText(`${i + 1}. CENDREVOIR — ${c.cap}`, x + m * 1.5, y + h - m - cap * 0.22, w - m * 3);
  for (let k = 0; k < 16; k++) { g.fillStyle = `rgba(110,70,30,${0.05 + r() * 0.12})`; g.beginPath(); g.arc(x + r() * w, y + r() * h, (0.003 + r() * 0.012) * w, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(90,60,30,0.25)'; for (const [a, b] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { g.beginPath(); g.arc(a, b, w * (0.02 + r() * 0.025), 0, 7); g.fill(); } g.strokeStyle = 'rgba(80,55,25,0.35)'; g.lineWidth = Math.max(1, w * 0.004); g.strokeRect(x, y, w, h); g.restore();
}
// a round rubber stamp, a little crooked, its ink uneven
function rubber(g, x, y, r, top, mid, col, k) { g.save(); g.translate(x, y); g.rotate((k * 0.37 % 1 - 0.5) * 0.5); g.globalAlpha = 0.8; g.strokeStyle = g.fillStyle = col; g.lineWidth = r * 0.06; g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); g.lineWidth = r * 0.025; g.beginPath(); g.arc(0, 0, r * 0.68, 0, 7); g.stroke();
  g.font = serif(r * 0.2, 'bold'); g.textAlign = 'center'; g.textBaseline = 'middle'; const n = top.length, st = Math.min(0.26, 5.2 / n); for (let i = 0; i < n; i++) { g.save(); g.rotate((i - (n - 1) / 2) * st); g.fillText(top[i], 0, -r * 0.835); g.restore(); }
  g.font = serif(r * 0.27, 'bold'); const L = mid.split('|'); L.forEach((t, i) => g.fillText(t, 0, (i - (L.length - 1) / 2) * r * 0.32, r * 1.22)); const q = rnd(k * 31 + 7); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.5; g.fillStyle = PAPER; for (let i = 0; i < 46; i++) g.fillRect((q() - 0.5) * 2 * r, (q() - 0.5) * 2 * r, r * 0.05 * q() + 0.6, r * 0.05 * q() + 0.6); g.restore(); }

// the paper a note is written on (also drawn small on the doors): torn school page, squared page, kraft, the back of a bill
export function paintNote(g, e, x, y, w, h, big) {
  const r = rnd(e.look * 13 + 3), k = e.look % 4, cols = ['#f4efe0', '#eef0ec', '#c9a878', '#efe4c4'], board = e.kind === 'board'; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = board ? '#f7f5ee' : cols[k]; g.fillRect(x, y, w, h); const u = w / 100;
  if (!board && k === 0) { g.strokeStyle = 'rgba(90,120,170,0.35)'; g.lineWidth = u * 0.4; for (let v = 14; v < h / u; v += 8) { g.beginPath(); g.moveTo(x, y + v * u); g.lineTo(x + w, y + v * u); g.stroke(); } g.strokeStyle = 'rgba(190,70,60,0.5)'; g.beginPath(); g.moveTo(x + 13 * u, y); g.lineTo(x + 13 * u, y + h); g.stroke(); }
  if (!board && k === 1) { g.strokeStyle = 'rgba(120,130,150,0.28)'; g.lineWidth = u * 0.35; for (let v = 0; v < Math.max(100, h / u); v += 6) { g.beginPath(); g.moveTo(x, y + v * u); g.lineTo(x + w, y + v * u); g.moveTo(x + v * u, y); g.lineTo(x + v * u, y + h); g.stroke(); } }
  if (!board && k === 2) for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(90,60,30,${r() * 0.12})`; g.fillRect(x + r() * w, y + r() * h, u * 3 * r(), u * 0.5); }
  if (!board && k === 3) { g.fillStyle = 'rgba(120,100,70,0.35)'; g.font = sans(4.4 * u); g.textAlign = 'left'; g.save(); g.translate(x + w - 3 * u, y + h - 3 * u); g.rotate(-Math.PI / 2); g.fillText('QUINCAILLERIE BAUMANN · FACTURE', 0, 0); g.restore(); }
  const ink = board ? '#1f2c4a' : ['#27314e', '#1d1d24', '#2b1d12', '#3a2a5a'][k], x0 = x + (k === 0 && !board ? 17 : 8) * u, ww = x + w - 6 * u - x0; g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; let yy = y + 16 * u;
  if (board) { g.fillStyle = '#1f3b7a'; g.fillRect(x, y, w, 13 * u); g.fillStyle = '#fff'; g.font = sans(6 * u, 'bold'); g.fillText('MAIRIE · COUP DE MAIN', x + 6 * u, y + 9 * u); g.fillStyle = ink; yy = y + 26 * u; }
  const px = board ? 8 : 9.4, f = board ? serif(px * u) : hand(px * u, e.look); g.font = f; yy = wrap(g, e.fr, x0, yy, ww, px * 1.32 * u) + 3 * u;
  g.font = board ? serif(5.6 * u, 'italic') : hand(6.8 * u, e.look); const money = e.kind === 'board' ? 'Dédommagement dans l’enveloppe jointe.' : e.pay ? 'L’argent est dans l’enveloppe, servez-vous.' : 'Un petit merci dans l’enveloppe.'; yy = wrap(g, money, x0, yy, ww, 8.6 * u) + 5 * u;
  g.font = board ? serif(7 * u, 'bold') : hand(9.6 * u, e.look); g.textAlign = 'right'; g.fillText(e.who, x + w - 8 * u, Math.min(y + h - 6 * u, yy + 4 * u)); void big; g.restore();
}

export function makeNotebook(THREE, camera, a) {
  const { G, DAY, euro } = a, bh = a.touch ? 62 : 46, B = { on: false, xr: false, page: 'faire', sub: null, sel: 0, items: [], keys: false, scroll: 0 }, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); let tex = null, sheet = null;
  const TABS = [['faire', 'À faire', '#b9583f'], ['cartes', 'Cartes', '#a98a4a'], ['herbier', 'Herbier', '#5f7a4a'], ['courrier', 'Courrier', '#3f5f8a'], ['carnet', 'Carnet', '#7a5470']];
  const push = (x, y, w, h, act, kind) => B.items.push({ x, y, w, h, act, kind });
  const btn = (x, y, w, t, act, strong) => { g.fillStyle = strong ? '#dcb765' : '#e2d6b8'; g.fillRect(x, y, w, bh); g.strokeStyle = '#8a7a5e'; g.lineWidth = 1.5; g.strokeRect(x, y, w, bh); g.fillStyle = '#2e2620'; g.font = serif(a.touch ? 23 : 20, 'bold'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + w / 2, y + bh / 2 + 1, w - 12); push(x, y, w, bh, act, t); };
  const head = (t, s) => { g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = INK; g.font = serif(31, 'bold'); g.fillText(t, 74, 116); g.fillStyle = PENCIL; g.font = serif(17, 'italic'); g.fillText(s, 74, 142, W - 100); };
  const go = (page, sub = null) => { B.page = page; B.sub = sub; B.scroll = 0; B.sel = 0; draw(); };
  function paper() {                                                 // the page: Seyès ruling, the red margin, a sewn cloth spine
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H); g.lineWidth = 1; for (let y = 70, k = 0; y < H; y += 8, k++) { g.strokeStyle = k % 4 ? 'rgba(140,160,200,0.13)' : 'rgba(110,130,190,0.32)'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.strokeStyle = 'rgba(200,80,70,0.5)'; g.beginPath(); g.moveTo(60, 58); g.lineTo(60, H); g.stroke(); const s = g.createLinearGradient(0, 0, 26, 0); s.addColorStop(0, 'rgba(60,45,30,0.55)'); s.addColorStop(0.25, 'rgba(60,45,30,0.2)'); s.addColorStop(1, 'rgba(60,45,30,0)'); g.fillStyle = s; g.fillRect(0, 0, 26, H); g.strokeStyle = 'rgba(240,235,220,0.9)'; g.lineWidth = 2; for (let y = 90; y < H; y += 150) { g.beginPath(); g.moveTo(5, y); g.lineTo(5, y + 60); g.stroke(); }
    g.fillStyle = '#3a2f28'; g.fillRect(0, 0, W, 6);
    TABS.forEach(([id, t, c], i) => { const w = (W - 74) / 5, x = 8 + i * (w + 2), on = B.page === id; g.fillStyle = c; g.fillRect(x, on ? 6 : 10, w, on ? 52 : 44); if (!on) { g.fillStyle = 'rgba(243,236,217,0.35)'; g.fillRect(x, 10, w, 44); } g.fillStyle = on ? '#fff8e6' : '#2e2620'; g.font = serif(20, 'bold'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + w / 2, 33, w - 8); push(x, 6, w, 52, () => go(id), 'tab-' + id); });
    g.fillStyle = '#3a2f28'; g.fillRect(W - 52, 6, 46, 48); g.fillStyle = PAPER; g.font = sans(26, 'bold'); g.fillText('×', W - 29, 31); push(W - 52, 6, 46, 48, () => B.close(), 'x');
  }
  // ------------------------------------------------ À faire
  function faire() {
    const L = G.open(), day = DAY.D.day; head('À faire', dayName(day) + ` · ${G.S.n} small ${G.S.n === 1 ? 'favour' : 'favours'} done so far`); const news = G.hints(); let y = 164; const V = 3, top = Math.min(B.scroll, Math.max(0, L.length - V)); B.scroll = top;
    if (!L.length) { g.fillStyle = INK; g.font = hand(23, 0); y = wrap(g, 'Nothing promised to anyone.', 74, 200, W - 110, 30) + 6; }
    L.slice(top, top + V).forEach((e, i) => {
      const h = 176, done = e.st === 'done'; g.save(); g.translate(74, y); g.rotate(((e.look % 7) - 3) * 0.0022); g.fillStyle = 'rgba(60,45,30,0.14)'; g.fillRect(4, 5, W - 104, h - 10); g.fillStyle = e.kind === 'slate' ? '#2f3533' : ['#fbf6e6', '#f0f2ee', '#dcc091', '#f3e6c0'][e.look % 4]; g.fillRect(0, 0, W - 104, h - 10); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      const ch = e.kind === 'slate'; g.fillStyle = ch ? '#eef0ea' : INK; g.font = hand(24, e.look); wrap(g, e.fr, 14, 31, W - 134, 29, 2); g.fillStyle = ch ? '#c8ccc4' : '#5b5346'; g.font = serif(20, 'italic'); const y2 = wrap(g, e.en, 14, 90, W - 134, 23, 2);
      g.font = serif(18.5, 'bold'); g.fillStyle = done ? '#3f7a45' : ch ? '#e8d28a' : RED; g.fillText(done ? '✓ Done: your envelope is waiting, ' + e.addr : `${e.who}, ${e.addr} · ${G.whereTo(e)}`, 14, Math.max(y2 + 8, 148), W - 134); if (done) { g.strokeStyle = '#3f7a45'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(14, 23); g.lineTo(Math.min(W - 124, 14 + e.fr.length * 10.5), 21); g.stroke(); } g.restore(); if (!done) push(74, y, W - 104, h - 10, () => B.show({ note: e }), 'n' + e.id); y += h + 4; });
    if (L.length > V) { btn(74, y, 150, '▲', () => { B.scroll = Math.max(0, B.scroll - 1); draw(); }); btn(236, y, 150, '▼', () => { B.scroll++; draw(); }); y += bh + 8; }
    y = Math.max(y + 22, 560); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = PENCIL; g.font = serif(18, 'bold'); g.fillText('Heard this morning', 74, y); g.font = hand(22, 1); y += 32;
    if (news.length) for (const t of news.slice(0, L.length > V ? 2 : 5)) y = wrap(g, '· ' + t, 74, y, W - 110, 26) + 4; else y = wrap(g, '· No other notes today that you have not seen.', 74, y, W - 110, 26);
    g.fillStyle = PENCIL; g.font = serif(17.5, 'italic'); if (y < H - 90) wrap(g, 'Notes hang on front doors, on the slate in your flat and by the mairie’s board. Put the thing down where it is wanted and take the envelope. Nothing is urgent.', 74, H - 82, W - 110, 21);
  }
  // ------------------------------------------------ Cartes, Herbier
  function cartes() {
    const n = G.S.cards.length; head('Cartes anciennes', `${n} of 12 · postcards of the town from about 1910, left where they were taken`); const w = 172, h = 111, sp = 184;
    CARDS.forEach((c, i) => { const x = 74 + (i % 3) * sp, y = 164 + Math.floor(i / 3) * 172, has = G.S.cards.includes(i); if (has) { paintCard(g, i, G.img(i), x, y, w, h); for (const [a1, b1] of [[x, y], [x + w, y + h]]) tape(g, a1, b1, 34, -0.7); } else { g.strokeStyle = 'rgba(120,105,80,0.6)'; g.setLineDash([5, 5]); g.lineWidth = 1.5; g.strokeRect(x, y, w, h); g.setLineDash([]); g.fillStyle = 'rgba(120,105,80,0.75)'; g.font = serif(30, 'italic'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x + w / 2, y + h / 2); }
      g.fillStyle = has ? INK : PENCIL; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = has ? serif(16, 'bold') : serif(15.5, 'italic'); wrap(g, has ? c.cap : c.hint, x, y + h + 17, w + 6, 16, 3); push(x, y, w, h, has ? () => B.show({ card: i }) : () => { }, 'c' + i); });
  }
  function herbier() {
    const n = G.S.leaves.length; head('Herbier', `${n} of 10 · one leaf of each kind, taken under the tree`);
    LEAVES.forEach(([id, fr, la, en, hint], i) => { const x = 74 + (i % 2) * 278, y = 160 + Math.floor(i / 2) * 142, has = G.S.leaves.includes(id), c = [x + 62, y + 66]; if (has) { drawLeaf(g, id, c[0], c[1], 104, ((i * 37) % 10 - 5) * 0.05); tape(g, c[0] + 4, c[1] + 40, 30, 0.12 + i * 0.05); } else { g.strokeStyle = 'rgba(120,105,80,0.45)'; g.setLineDash([4, 5]); g.beginPath(); g.ellipse(c[0], c[1], 40, 52, 0, 0, 7); g.stroke(); g.setLineDash([]); }
      g.textAlign = 'left'; g.textBaseline = 'alphabetic'; if (has) { g.fillStyle = INK; g.font = hand(20, 1); g.fillText(fr, x + 128, y + 34, 148); g.font = serif(16, 'italic'); g.fillStyle = PENCIL; g.fillText(la, x + 128, y + 54, 148); g.font = serif(17); g.fillText(en, x + 128, y + 74, 148); g.font = serif(15); wrap(g, dayName(G.S.when?.[id] ?? 0), x + 128, y + 94, 146, 15, 2); } else { g.fillStyle = PENCIL; g.font = serif(16.5, 'italic'); wrap(g, hint, x + 122, y + 30, 154, 19, 6); } });
  }
  // ------------------------------------------------ Courrier: write, posted, answers
  function courrier() {
    if (B.sub === 'write') return write(); const M = G.S.mail, un = M.filter(m => !m.read).length; head('Courrier', `${G.S.sent} posted · ${M.length} answered${un ? ` · ${un} not read yet` : ''}`); let y = 166;
    g.textAlign = 'left'; g.fillStyle = PENCIL; g.font = serif(18.5, 'italic'); y = wrap(g, 'A picture postcard (tabac, kiosk, tourist office), a stamp, a few words, and one of the two yellow letter boxes: by the phone box on Place du Pétrin or on the wall of La Poste. The answer drops through your own letter plate with the next post, half past ten, never on a Sunday.', 74, y + 6, W - 110, 23) + 8;
    const c = G.blank(); btn(74, y, 330, c ? 'Write a postcard' : 'No blank postcard in your bag', c ? () => go('courrier', 'write') : () => { }, !!c); y += bh + 30;
    const V = 7, top = Math.min(B.scroll, Math.max(0, M.length - V)); B.scroll = top; [...M].reverse().slice(top, top + V).forEach(m => { g.fillStyle = m.read ? '#efe6cd' : '#fffaf0'; g.fillRect(74, y, W - 104, 54); g.strokeStyle = 'rgba(120,105,80,0.5)'; g.lineWidth = 1; g.strokeRect(74, y, W - 104, 54); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = INK; g.font = hand(21, 2); g.fillText(PEOPLE.find(p => p.id === m.to)?.name ?? '', 88, y + 26); g.fillStyle = PENCIL; g.font = serif(15, 'italic'); g.fillText(`${dayName(m.on)} · about “${TOPICS.find(t => t.id === m.l)?.en ?? ''}”`, 88, y + 45, W - 134); const mm = m; push(74, y, W - 104, 54, () => { mm.read = 1; G.changed(); B.show({ mail: mm }); }, 'm' + m.on + m.to); y += 60; });
    if (M.length > V) { btn(74, y, 150, '▲', () => { B.scroll = Math.max(0, B.scroll - 1); draw(); }); btn(236, y, 150, '▼', () => { B.scroll++; draw(); }); } else if (!M.length) { g.fillStyle = PENCIL; g.font = hand(21, 0); g.textAlign = 'left'; g.fillText('No letters yet.', 74, y + 16); }
  }
  function write() {
    const w = B.w ??= { to: 0, l: 0 }, p = PEOPLE[w.to], t = TOPICS[w.l]; head('Une carte postale', 'Choose who it is for and what you tell them'); const bw = (W - 114) / 2; let y = 160;
    PEOPLE.forEach((q, i) => btn(74 + (i % 2) * (bw + 8), y + Math.floor(i / 2) * (bh + 6), bw, q.name, () => { w.to = i; draw(); }, i === w.to)); y += 2 * (bh + 6) + 12;
    TOPICS.forEach((q, i) => { const on = i === w.l, h = a.touch ? 52 : 42; g.fillStyle = on ? '#dcb765' : 'rgba(226,214,184,0.7)'; g.fillRect(74, y, W - 104, h); g.fillStyle = '#2e2620'; g.font = serif(15.5, on ? 'bold' : ''); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(q.en, 84, y + h / 2, W - 126); push(74, y, W - 104, h, () => { w.l = i; draw(); }, 't' + i); y += h + 5; });
    y += 10; const ch = Math.min(232, H - bh - 26 - y); card(74, y, W - 104, ch, p, t.fr, DAY.D.day, false); y += ch + 12; btn(74, Math.min(y, H - bh - 14), 270, 'Write it', () => { B.say = G.write(p.id, t.id); B.close(); }, true); btn(356, Math.min(y, H - bh - 14), 180, 'Back', () => go('courrier'));
  }
  // the back of a postcard: the message left, the address right
  function card(x, y, w, h, p, text, day, stamp) { g.fillStyle = 'rgba(60,45,30,0.18)'; g.fillRect(x + 4, y + 5, w, h); g.fillStyle = '#fbf7ea'; g.fillRect(x, y, w, h); g.strokeStyle = '#b8ab8c'; g.lineWidth = 1; g.beginPath(); g.moveTo(x + w * 0.56, y + 14); g.lineTo(x + w * 0.56, y + h - 14); g.stroke(); g.fillStyle = INK; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = hand(20, 0); const t = dateOf(day); g.fillText(`Cendrevoir, le ${t.d}/${t.m}`, x + 14, y + 30, w * 0.5); wrap(g, text, x + 14, y + 62, w * 0.52, 26); g.fillText(p.fr, x + w * 0.6, y + h * 0.62, w * 0.36); g.fillText(p.town, x + w * 0.6, y + h * 0.78, w * 0.36); g.strokeStyle = '#b8ab8c'; g.strokeRect(x + w - 62, y + 14, 46, 56); if (stamp) { g.fillStyle = '#8a3a3a'; g.fillRect(x + w - 59, y + 17, 40, 50); } }
  // ------------------------------------------------ Carnet: places, stamps, the flat
  function carnet() {
    const n = G.S.places.length; head('Carnet', `${n} of ${PLACES.length} places walked to`); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; const rows = Math.ceil(PLACES.length / 2);
    PLACES.forEach((p, i) => { const x = 74 + Math.floor(i / rows) * 280, y = 172 + (i % rows) * 26, has = G.S.places.includes(p[0]); g.strokeStyle = PENCIL; g.lineWidth = 1.2; g.strokeRect(x, y - 12, 13, 13); if (has) { g.strokeStyle = '#3f7a45'; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 1, y - 7); g.lineTo(x + 5, y - 1); g.lineTo(x + 16, y - 16); g.stroke(); } g.fillStyle = has ? INK : PENCIL; g.font = serif(18, has ? '' : 'italic'); g.fillText(p[1], x + 24, y, 246); });
    let y = 172 + rows * 26 + 24; g.fillStyle = INK; g.font = serif(20, 'bold'); g.fillText('Tampons', 74, y); STAMPS.forEach((s, i) => { const x = 74 + 58 + (i % 4) * 134, yy = y + 74 + Math.floor(i / 4) * 126, on = G.S.stamps[s.id] !== undefined; if (on) rubber(g, x, yy, 54, s.top, s.mid, s.col, i + 1); else { g.strokeStyle = 'rgba(120,105,80,0.4)'; g.setLineDash([3, 5]); g.lineWidth = 1.3; g.beginPath(); g.arc(x, yy, 50, 0, 7); g.stroke(); g.setLineDash([]); g.fillStyle = PENCIL; g.font = serif(13, 'italic'); g.textAlign = 'center'; wrap(g, s.how, x, yy - 8, 84, 15, 4); g.textAlign = 'left'; } });
    y += 74 + 126 + 82; g.fillStyle = INK; g.font = serif(20, 'bold'); g.fillText('Chez moi', 74, y); g.font = serif(16.5); g.fillStyle = PENCIL; const own = PIECES.filter(p => G.S.pieces.includes(p.n)), next = PIECES.find(p => !G.S.pieces.includes(p.n)); wrap(g, (own.length ? 'In your flat: ' + own.map(p => p.t.toLowerCase()).join(', ') + '. ' : '') + (next ? G.S.n >= next.need ? 'Madame Bauer at the Antiquités has something put aside for you.' : 'Madame Bauer keeps her best pieces for people she has heard good things about.' : 'The flat is furnished, as Madame Bauer sees it.'), 74, y + 24, W - 110, 21);
  }
  // ------------------------------------------------ one thing large
  function large() {
    const o = B.big; g.fillStyle = '#4a4038'; g.fillRect(0, 0, W, H); const r = rnd(4); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(20,14,8,${r() * 0.12})`; g.fillRect(0, r() * H, W, 1 + r() * 3); }   // an oak table
    g.textBaseline = 'alphabetic'; let y0 = 60, foot = '', en = '';
    if (o.card !== undefined) { const c = CARDS[o.card]; paintCard(g, o.card, G.img(o.card), 30, 150, 580, 373); en = c.en; foot = `Old postcard ${o.card + 1} of 12`; y0 = 590; }
    else if (o.leaf) { const l = LEAVES.find(q => q[0] === o.leaf); g.fillStyle = PAPER; g.fillRect(90, 70, 460, 500); drawLeaf(g, o.leaf, 320, 300, 340, 0.12); tape(g, 330, 440, 90, 0.1); g.fillStyle = INK; g.font = hand(30, 1); g.textAlign = 'center'; g.fillText(l[1], 320, 530); g.font = serif(18, 'italic'); g.fillText(l[2], 320, 556); en = `A leaf of the ${l[3]}, pressed between two pages.`; foot = `Herbarium: ${G.S.leaves.length} of 10`; y0 = 640; }
    else if (o.mail) { const m = G.reply(o.mail); g.fillStyle = '#f8f3e4'; g.fillRect(50, 70, 540, 470); g.fillStyle = INK; g.textAlign = 'left'; let y = 128; m.fr.forEach((t, i) => { g.font = hand(26, 2); y = wrap(g, t, 84, y, 470, 36) + 12; void i; }); en = m.en.join(' ') + (m.note ? ' (A ten-euro note was folded inside.)' : ''); foot = m.who + ' · ' + dayName(o.mail.on); y0 = 596; }
    else { const e = o.note; if (e.kind === 'slate') paintSlate(g, e, 110, 60, 420, 520); else { g.save(); g.translate(320, 320); g.rotate(((e.look % 5) - 2) * 0.012); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-206, -252, 424, 516); paintNote(g, e, -212, -260, 424, 516, true); g.restore(); } en = e.en; foot = `${e.who} · ${e.addr} · ${G.whereTo(e)}`; y0 = 640; }
    g.textAlign = 'center'; g.fillStyle = '#f2e9d2'; g.font = serif(27, 'italic'); const y = wrap(g, en, W / 2, y0, W - 60, 34); g.font = serif(21); g.fillStyle = '#d6c9a8'; wrap(g, foot, W / 2, y + 12, W - 60, 27);
    const kept = o.note && B.back; btn(kept ? W / 2 - 270 : W / 2 - 130, H - bh - 30, 260, o.note && !kept ? 'Into the notebook' : 'Close', () => B.close(), true); if (kept) btn(W / 2 + 10, H - bh - 30, 260, 'Give the note back', () => { G.back(o.note); B.close(); });   // no promise is for ever
  }
  function draw() {
    B.items = []; g.setLineDash([]); if (B.big) large(); else { paper(); ({ faire, cartes, herbier, courrier, carnet })[B.page](); }
    B.sel = Math.max(0, Math.min(B.items.length - 1, B.sel)); const it = B.items[B.sel]; if (it && B.keys) { g.strokeStyle = '#1d3a7a'; g.lineWidth = 4; g.strokeRect(it.x - 2, it.y - 2, it.w + 4, it.h + 4); }
    if (!B.big) { g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillStyle = PENCIL; g.font = serif(13, 'italic'); g.fillText(B.xr ? 'right stick: move · trigger: choose · grip: close' : a.touch ? '' : 'click, or arrows and Enter · J or Esc closes', W - 14, H - 12); } if (tex) tex.needsUpdate = true;
  }
  // ------------------------------------------------ the page on a screen, the sheet in the headset
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(10,8,6,.55);z-index:25';
  cv.style.cssText = 'max-height:97vh;max-width:97vw;width:auto;height:auto;box-shadow:0 10px 40px rgba(0,0,0,.6);cursor:pointer;touch-action:none'; el.appendChild(cv); document.body.appendChild(el);
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (e.target !== cv) { B.close(); return; } const r = cv.getBoundingClientRect(); B.tap((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); });
  for (const t of ['touchstart', 'touchmove', 'mousedown', 'click']) el.addEventListener(t, e => e.stopPropagation());
  B.tap = (x, y) => { B.keys = false; const k = B.items.findIndex(i => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h); if (k >= 0) { B.sel = k; B.items[k].act(); } };
  function up(xr) {
    B.on = true; B.xr = xr; B.keys = xr; if (xr && !sheet) { tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.48 * H / W), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, depthTest: false, fog: false })); sheet.renderOrder = 999; sheet.position.set(0, -0.05, -0.74); camera.add(sheet); }
    if (sheet) sheet.visible = xr; el.style.display = xr ? 'none' : 'flex'; if (!xr) document.exitPointerLock?.(); draw();
  }
  B.open = (xr = false, page) => { B.big = null; if (page) { B.page = page; } B.sub = null; B.sel = 0; B.scroll = 0; up(xr); };
  B.write = xr => { B.big = null; B.page = 'courrier'; B.sub = 'write'; B.sel = 0; up(xr); };
  B.show = (big, xr = B.on ? B.xr : a.xrOn()) => { B.back = B.on && !B.big ? B.page : null; B.big = big; B.sel = 0; up(xr); };
  B.close = () => { if (!B.on) return; if (B.big && B.back) { const p = B.back; B.big = null; B.back = null; go(p); return; } B.on = false; B.big = null; if (sheet) sheet.visible = false; el.style.display = 'none'; a.closed?.(B.xr); if (B.say) { a.say(B.say); B.say = ''; } };
  B.move = (dx, dy) => { B.keys = true; const b = B.items[B.sel]; if (!b) return; const cx = b.x + b.w / 2, cy = b.y + b.h / 2; let best = -1, bs = 1e9; B.items.forEach((i, k) => { if (k === B.sel) return; const x = i.x + i.w / 2 - cx, y = i.y + i.h / 2 - cy, al = x * dx + y * dy, ac = Math.abs(x * dy) + Math.abs(y * dx); if (al < 8) return; const s = al + ac * 2.2; if (s < bs) { bs = s; best = k; } }); if (best >= 0) { B.sel = best; draw(); } };
  B.pick = () => B.items[B.sel]?.act();
  B.key = c => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] }[c]; if (m) B.move(...m); else if (c === 'Enter' || c === 'KeyE' || c === 'Space') { if (B.big && (!B.keys || B.items.length < 2)) B.close(); else if (B.keys) B.pick(); else { B.keys = true; draw(); } } else if (/^Digit[1-5]$/.test(c) && !B.big) go(TABS[+c[5] - 1][0]); else if (c === 'KeyJ' || c === 'Escape' || c === 'KeyQ' || c === 'KeyB') B.close(); };
  B.draw = () => { if (B.on) draw(); }; B.canvas = cv; return B;
}
// the slate in your flat: oak frame, black slate, chalk (e null: wiped)
export function paintSlate(g, e, x, y, w, h) {
  const u = w / 100, r = rnd(12); g.save(); g.fillStyle = '#8a6440'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(40,24,10,0.35)'; for (let i = 0; i < 40; i++) g.fillRect(x + r() * w, y, u * 0.4, h); g.fillStyle = '#2f3533'; g.fillRect(x + 7 * u, y + 7 * u, w - 14 * u, h - 14 * u); g.beginPath(); g.rect(x + 7 * u, y + 7 * u, w - 14 * u, h - 14 * u); g.clip();
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(220,225,220,${0.02 + r() * 0.05})`; g.lineWidth = u * (2 + r() * 7); g.beginPath(); const yy = y + r() * h; g.moveTo(x, yy); g.quadraticCurveTo(x + w / 2, yy + (r() - 0.5) * 30 * u, x + w, yy + (r() - 0.5) * 16 * u); g.stroke(); }
  if (e) { g.fillStyle = 'rgba(240,242,236,0.92)'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = hand(10.5 * u, 1); let yy = wrap(g, e.fr, x + 13 * u, y + 25 * u, w - 26 * u, 14 * u) + 5 * u; g.font = hand(7.2 * u, 1); yy = wrap(g, 'À poser sur la table, l’argent est derrière l’ardoise.', x + 13 * u, yy, w - 26 * u, 9.4 * u) + 8 * u; g.font = hand(9 * u, 1); g.textAlign = 'right'; g.fillText('Mme Kieffer', x + w - 12 * u, yy); for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(47,53,51,0.5)'; g.fillRect(x + r() * w, y + r() * h, u * 0.6, u * 0.6); } }
  g.restore();
}
