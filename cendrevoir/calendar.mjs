// Cendrevoir: the calendar. An almanac page for travelling through the year, drawn once per change on one canvas: the
// month with its Sundays and public holidays in red, the market days marked, the moon's phases, today ringed; under it
// day, month and season steps and the way back to 2 October 2026. Picking a day keeps the hour.
// - Computer: C (or the pause menu) opens it as a page: click, or the arrow keys and Enter; Esc or C closes.
//   Holding [ or ] runs the days back or on, slowly at first, then faster (scrub).
// - Phone: MENU > Calendar, or a tap on the clock line. - Quest: hold Y; the right stick moves the ring, the trigger
//   picks, Y or the grip closes (the page hangs in front of you).
import { feastName } from './feastplan.mjs';
import { dateOf, dayOf, holiday, marketUp, MO, WD, MAXDAY } from './season.mjs';
import { moonPos } from './moon.mjs';
import { solar } from './daytime.mjs';

const W = 880, SEASONS = [['Spring', 4, 24], ['Summer', 7, 18], ['Autumn', 10, 28], ['Winter', 1, 16]];
// the moon's age as a share of its lit side, waxing positive: -1..1 (from the sun's and the moon's places at local noon)
export function moonPhase(day) {
  const d = Math.PI / 180, m = moonPos(day, 720), s = solar(dateOf(day).doy, 720), v = o => [Math.cos(o.el * d) * Math.sin(o.az * d), Math.sin(o.el * d), Math.cos(o.el * d) * Math.cos(o.az * d)], a = v(m), b = v(s), c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { lit: (1 - c) / 2, waxing: ((s.az - m.az + 540) % 360) - 180 > 0 };                  // a waxing moon follows the sun across the sky
}
const PH = new Map();                                   // new, first quarter, full, last quarter: the day the share crosses
function phaseMark(day) {
  if (PH.has(day)) return PH.get(day); const p = [-1, 0, 1].map(k => moonPhase(day + k).lit), wx = moonPhase(day).waxing; let r = '';
  if (p[1] >= p[0] && p[1] > p[2]) r = 'full'; else if (p[1] <= p[0] && p[1] < p[2]) r = 'new'; else if ((p[1] - 0.5) * (p[2] - 0.5) <= 0 && Math.abs(p[1] - 0.5) < 0.12) r = wx ? 'first' : 'last';
  if (PH.size > 400) PH.clear(); PH.set(day, r); return r;
}
export function makeCalendar(THREE, camera, a) {
  const bh = a.touch ? 88 : 58, H = a.touch ? 1096 : 1000;                                   // on a phone the buttons are a thumb high
  const { DAY, arrived } = a, C = { on: false, xr: false, sel: 0, items: [], view: null };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const F = (px, b = '') => `${b} ${px}px Georgia, 'Times New Roman', serif`, ink = '#2e2620', red = '#a02a1e', pale = '#9a8d78';
  let tex = null, sheet = null;
  function view(day) { const t = dateOf(day); C.view = { y: t.y, m: t.m }; }
  const push = (x, y, w, h, act, kind) => C.items.push({ x, y, w, h, act, kind });
  function layout() {
    C.items = []; const { y, m } = C.view, first = dayOf(y, m, 1), lead = (dateOf(first).wd + 6) % 7, n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    push(40, 40, 90, 74, () => turn(-1), 'prev'); push(W - 130, 40, 90, 74, () => turn(1), 'next');
    C.cells = []; for (let d = 1; d <= n; d++) { const k = lead + d - 1, day = first + d - 1; C.cells.push({ d, day, x: 40 + (k % 7) * 114.5, y: 232 + Math.floor(k / 7) * 84 }); }
    for (const c of C.cells) if (c.day >= 0 && c.day <= MAXDAY) push(c.x, c.y, 110, 80, () => go(c.day), 'day' + c.day);
    const row = (yy, list) => { const w = (W - 80 - (list.length - 1) * 12) / list.length; list.forEach(([t, f], i) => { push(40 + i * (w + 12), yy, w, bh, f, t); }); };
    row(748, [['− day', () => go(DAY.D.day - 1)], ['+ day', () => go(DAY.D.day + 1)], ['− month', () => month(-1)], ['+ month', () => month(1)]]);
    row(760 + bh, SEASONS.map(([n, mm, dd]) => [n, () => season(mm, dd)]));
    row(772 + 2 * bh, [['2 October 2026', () => go(0)], ['Close', () => C.close()]]);
    C.sel = Math.min(C.sel, C.items.length - 1);
  }
  function draw() {
    layout(); const { y, m } = C.view, today = DAY.D.day, it = C.items[C.sel];
    g.fillStyle = '#efe6d2'; g.fillRect(0, 0, W, H); g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(14, 14, W - 28, H - 28); g.lineWidth = 1; g.strokeRect(22, 22, W - 44, H - 44);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink; g.font = F(46, 'bold'); g.fillText(`${MO[m - 1]} ${y}`, W / 2, 78);
    g.font = F(22, 'italic'); g.fillStyle = '#6a5c4a'; g.fillText(DAY.label(), W / 2, 128);
    g.font = F(20, 'bold'); for (let k = 0; k < 7; k++) { g.fillStyle = k === 6 ? red : ink; g.fillText(WD[(k + 1) % 7].slice(0, 3), 40 + k * 114.5 + 55, 200); }
    g.strokeStyle = ink; g.beginPath(); g.moveTo(40, 220); g.lineTo(W - 40, 220); g.stroke();
    for (const c of C.cells) {
      const h = holiday(c.day), sun = dateOf(c.day).wd === 0, off = c.day < 0 || c.day > MAXDAY, x = c.x, yy = c.y;
      if (c.day === today) { g.fillStyle = '#e2c47e'; g.fillRect(x + 2, yy + 2, 106, 76); }
      g.strokeStyle = 'rgba(80,64,44,0.25)'; g.lineWidth = 1; g.strokeRect(x + 1, yy + 1, 108, 78);
      g.fillStyle = off ? '#cabfa8' : h || sun ? red : ink; g.font = F(32, 'bold'); g.textAlign = 'left'; g.fillText(String(c.d), x + 10, yy + 26);
      if (off) continue;
      if (h) { g.font = F(14.5); g.fillText(h.length > 17 ? h.replace('Lundi de ', 'L. de ').slice(0, 17) : h, x + 6, yy + 62, 100); }
      if (marketUp(c.day, 720)) { g.fillStyle = '#4a6a38'; g.font = F(18, 'italic'); g.fillText('marché', x + 9, yy + 58); }
      const fe = feastName(c.day); if (fe && fe !== h) { g.fillStyle = '#6a2f5a'; g.font = F(13.5, 'italic'); g.fillText(fe, x + 6, yy + (h ? 46 : marketUp(c.day, 720) ? 73 : 64), 100); }           // the town's own feasts, in plum
      const p = phaseMark(c.day); if (p) { const cx = x + 90, cy = yy + 22, r = 9; g.lineWidth = 1.4; g.strokeStyle = '#4a4034'; g.fillStyle = p === 'full' ? '#fbf6e6' : p === 'new' ? '#3a3440' : '#fbf6e6'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.stroke();
        if (p === 'first' || p === 'last') { g.fillStyle = '#3a3440'; g.beginPath(); g.arc(cx, cy, r, p === 'first' ? Math.PI / 2 : -Math.PI / 2, p === 'first' ? Math.PI * 1.5 : Math.PI / 2); g.fill(); } }
    }
    g.textAlign = 'center';
    for (const b of C.items) { if (b.kind.startsWith('day')) continue; const ar = b.kind === 'prev' || b.kind === 'next'; g.fillStyle = b.kind === 'Close' ? '#c9b48a' : '#ddd0b2'; g.fillRect(b.x, b.y, b.w, b.h); g.strokeStyle = '#8a7a5e'; g.lineWidth = 1.5; g.strokeRect(b.x, b.y, b.w, b.h);
      g.fillStyle = ink; g.font = F(ar ? 40 : 23, 'bold'); g.fillText(ar ? (b.kind === 'prev' ? '‹' : '›') : b.kind, b.x + b.w / 2, b.y + b.h / 2 + 1); }
    if (it && C.keys) { g.strokeStyle = '#1d3a7a'; g.lineWidth = 5; g.strokeRect(it.x - 1, it.y - 1, it.w + 2, it.h + 2); }
    g.font = F(15, 'italic'); g.fillStyle = pale; g.fillText(C.xr ? 'Right stick: move · trigger: choose · Y or grip: close' : a.touch ? 'Tap a day' : 'Click a day · arrows and Enter · C or Esc closes', W / 2, H - 38);
    if (tex) tex.needsUpdate = true;
  }
  const at = () => { C.keep = C.items[C.sel]?.kind; };
  function again() { layout(); const k = C.items.findIndex(i => i.kind === C.keep); if (k >= 0) C.sel = k; draw(); }
  function turn(n) { const m0 = C.view.m - 1 + n, y = C.view.y + Math.floor(m0 / 12), m = ((m0 % 12) + 12) % 12 + 1; if (dayOf(y, m, 28) < 0 || dayOf(y, m, 1) > MAXDAY) return; at(); C.view = { y, m }; again(); }
  function go(day) { at(); if (day < 0 || day > MAXDAY) return; DAY.goto(day); arrived(); view(DAY.D.day); if (C.on) { if (/^day/.test(C.keep || '')) C.keep = 'day' + DAY.D.day; again(); } }
  function month(n) { at(); DAY.month(n); arrived(); view(DAY.D.day); if (C.on) again(); }
  function season(m, d) { at(); let y = dateOf(DAY.D.day).y, day = dayOf(y, m, d); while (day <= DAY.D.day) day = dayOf(++y, m, d); go(Math.min(MAXDAY, day)); }   // the next one to come
  C.go = go; C.month = month; C.season = i => season(SEASONS[i][1], SEASONS[i][2]);
  // ---- the page on a screen
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(10,8,6,.55);z-index:25';
  cv.style.cssText = 'max-height:96vh;max-width:96vw;width:auto;height:auto;box-shadow:0 10px 40px rgba(0,0,0,.6);cursor:pointer;touch-action:none'; el.appendChild(cv); document.body.appendChild(el);
  el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); C.keys = false; if (e.target !== cv) { C.close(); return; }
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H, k = C.items.findIndex(i => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h); if (k >= 0) { C.sel = k; C.items[k].act(); } });
  for (const t of ['touchstart', 'touchmove', 'mousedown', 'click']) el.addEventListener(t, e => e.stopPropagation());
  C.open = (xr = false) => {
    C.on = true; C.xr = xr; C.keys = xr; view(DAY.D.day); layout(); C.sel = Math.max(0, C.items.findIndex(i => i.kind === 'day' + DAY.D.day));
    if (xr && !sheet) { tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5 * H / W), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, depthTest: false, fog: false })); sheet.renderOrder = 999; sheet.position.set(0, -0.04, -0.72); camera.add(sheet); }
    if (sheet) sheet.visible = xr; el.style.display = xr ? 'none' : 'flex'; draw();
  };
  C.close = () => { if (!C.on) return; C.on = false; if (sheet) sheet.visible = false; el.style.display = 'none'; a.closed?.(C.xr); };
  // the ring: to the nearest item that way
  C.move = (dx, dy) => { C.keys = true; const b = C.items[C.sel], cx = b.x + b.w / 2, cy = b.y + b.h / 2; let best = -1, bs = 1e9;
    C.items.forEach((i, k) => { if (k === C.sel) return; const x = i.x + i.w / 2 - cx, y = i.y + i.h / 2 - cy, al = x * dx + y * dy, ac = Math.abs(x * dy) + Math.abs(y * dx); if (al < 8) return; const s = al + ac * 2.2; if (s < bs) { bs = s; best = k; } }); if (best >= 0) { C.sel = best; draw(); } };
  C.pick = () => C.items[C.sel]?.act();
  C.key = code => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] }[code]; if (m) C.move(...m); else if (code === 'Enter' || code === 'KeyE' || code === 'Space') { C.keys = true; C.pick(); } else if (code === 'PageUp') month(-1); else if (code === 'PageDown') month(1); else if (code === 'KeyC' || code === 'Escape') C.close(); };
  // [ or ] held: the days run (six steps a second: a day at a time, then two, then five)
  let held = 0, next = 0;
  C.scrub = (dt, dir) => { if (!dir || C.on) { held = 0; next = 0; return ''; } held += dt; if (held < 0.5 || (next -= dt) > 0) return ''; next = 1 / 6; const n = held < 2.5 ? 1 : held < 5 ? 2 : 5, day = Math.max(0, Math.min(MAXDAY, DAY.D.day + dir * n)); if (day === DAY.D.day) return ''; DAY.goto(day); arrived(); return DAY.dateLabel(); };
  C.canvas = cv; C.draw = draw;
  return C;
}
