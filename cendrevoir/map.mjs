// Cendrevoir: the town plan you carry (N on a computer, MAP on a phone, the left trigger in the headset). Drawn once at
// load from the plan itself, as an old hand-tinted town plan on worn paper: blocks in carmine with ink outlines, the
// canal in blue with its wharves, streets and squares in pale stone, gardens and the terrace in green, trees, the walls
// and gates, the church, the bridges, names along the streets, the shops numbered with a key, a title cartouche, a
// scale bar and a north arrow (north up). "Vous etes ici": a red arrow at you, turned the way you look, redrawn 4 times
// a second while the plan is open. On a computer and phone it is a page overlay; in the headset a sheet held in front.
import { LANES, FIELDS, KIND, PLOTS, NLIM, brookZ, inTownBox, hedgeRuns } from './outland.mjs';
import { layoutLand } from './outlay.mjs';
// Outside the walls the sheet turns over: the country round the town (lanes, fields, hedges, the brook, the wine road).
export function makeMap(THREE, P, T, camera) {
  const TW = P.TOWN, S = 3.6, W = 1024, mx = (W - (TW.x1 - TW.x0) * S) / 2, my = 140, mapB = my + (TW.z1 - TW.z0) * S;
  const NSHOP = Object.keys(P.SHOPS).length, KROWS = Math.ceil(NSHOP / 3), H = Math.ceil(mapB + 46 + KROWS * 14 + 24);
  const X = x => mx + (x - TW.x0) * S, Y = z => my + (z - TW.z0) * S;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const base = document.createElement('canvas'); base.width = W; base.height = H; const g = base.getContext('2d');
  const ink = '#3a2b20', paper = '#e9ddc2';
  // ---- paper: cream with fibres, foxing spots, darker edges, a fold across the middle
  g.fillStyle = paper; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 9000; k++) { g.fillStyle = `rgba(${120 + rnd() * 60},${90 + rnd() * 50},${50 + rnd() * 30},${0.04 + rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1); }
  for (let k = 0; k < 26; k++) { const x = rnd() * W, y = rnd() * H, r = 3 + rnd() * 14, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(150,100,50,0.18)'); gr.addColorStop(1, 'rgba(150,100,50,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
  { const gr = g.createRadialGradient(W / 2, H / 2, W * 0.35, W / 2, H / 2, W * 0.72); gr.addColorStop(0, 'rgba(90,60,30,0)'); gr.addColorStop(1, 'rgba(90,60,30,0.38)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
  // ---- outside the walls: fields in light ochre with hatching
  g.save(); g.beginPath(); g.rect(24, my - 30, W - 48, mapB - my + 60); g.clip(); g.fillStyle = 'rgba(176,164,110,0.28)'; g.fill();
  g.strokeStyle = 'rgba(110,100,60,0.16)'; g.lineWidth = 1; for (let k = -H; k < W; k += 9) { g.beginPath(); g.moveTo(k, my - 30); g.lineTo(k + H, my - 30 + H); g.stroke(); } g.restore();
  // ---- inside the walls: the town's ground in pale stone
  const wx0 = -TW.wallIn, wx1 = TW.wallIn, wz0 = -TW.wallInN, wz1 = TW.wallInS;
  g.fillStyle = '#e4d3b0'; g.fillRect(X(wx0), Y(wz0), (wx1 - wx0) * S, (wz1 - wz0) * S);
  // ---- gardens and green spaces, then paved spaces and streets
  const green = '#aeb983', stone = '#f2e8d2';
  for (const s of P.SPACES) if (s.rect && (s.kind === 'garden' || s.kind === 'park')) { g.fillStyle = green; g.fillRect(X(s.rect[0]), Y(s.rect[1]), (s.rect[2] - s.rect[0]) * S, (s.rect[3] - s.rect[1]) * S); }
  const strokeWay = (w, col, extra) => { g.strokeStyle = col; g.lineWidth = (w.w + extra) * S; g.lineCap = 'square'; g.lineJoin = 'round'; g.beginPath(); w.pts.forEach(([x, z], k) => k ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.stroke(); };
  for (const w of P.WAYS) strokeWay(w, 'rgba(70,50,30,0.5)', 0.5);
  for (const s of P.SPACES) if (s.rect && s.kind !== 'garden' && s.kind !== 'park') { g.fillStyle = stone; g.fillRect(X(s.rect[0]), Y(s.rect[1]), (s.rect[2] - s.rect[0]) * S, (s.rect[3] - s.rect[1]) * S); }
  for (const w of P.WAYS) strokeWay(w, stone, 0);
  // ---- the canal: wharves, the water with ripple strokes, the quay edges
  const C = P.CANAL, cx0 = X(C.gates[0][0]), cx1 = X(C.gates[1][1]);
  g.fillStyle = '#d8ccb0'; g.fillRect(cx0, Y(-C.wharf), cx1 - cx0, C.wharf * 2 * S);
  g.fillStyle = '#9cb8bd'; g.fillRect(cx0, Y(-C.water), cx1 - cx0, C.water * 2 * S);
  g.strokeStyle = 'rgba(60,90,100,0.45)'; g.lineWidth = 1; for (let x = cx0 + 6; x < cx1; x += 14) for (const z of [-2.6, 0, 2.6]) { const y = Y(z + (Math.floor(x / 14) % 2 ? 0.6 : -0.6)); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 4, y - 2, x + 8, y); g.stroke(); }
  g.strokeStyle = ink; g.lineWidth = 1.4; for (const z of [-C.water, C.water, -C.wharf, C.wharf]) { g.beginPath(); g.moveTo(cx0, Y(z)); g.lineTo(cx1, Y(z)); g.stroke(); }
  // the lock: two gate lines
  for (const x of [C.lock.x0, C.lock.x1]) { g.lineWidth = 2.2; g.beginPath(); g.moveTo(X(x), Y(-C.water)); g.lineTo(X(x + 1.5), Y(0)); g.lineTo(X(x), Y(C.water)); g.stroke(); }
  // ---- trees: little crowns with a shadow
  for (const t of P.TREES) { const x = X(t.p[0]), y = Y(t.p[1]), r = (t.kind === 'pine' ? 1.6 : 2.4) * S * 0.55; g.fillStyle = 'rgba(60,50,30,0.25)'; g.beginPath(); g.arc(x + 1.5, y + 1.5, r, 0, 7); g.fill(); g.fillStyle = t.kind === 'pine' ? '#5f7a52' : '#7f9a5c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = 'rgba(50,60,30,0.7)'; g.lineWidth = 0.8; g.stroke(); }
  // ---- the blocks: carmine wash, hatched, ink outline; landmarks darker; the church darkest with its cross
  const poly = p => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [p.cx + p.ux * p.hw * a - p.uz * p.hd * b, p.cz + p.uz * p.hw * a + p.ux * p.hd * b]); g.beginPath(); c.forEach(([x, z], k) => k ? g.lineTo(X(x), Y(z)) : g.moveTo(X(x), Y(z))); g.closePath(); };
  for (const p of T.plots) {
    const ch = /eglise/.test(p.id); poly(p); g.fillStyle = ch ? '#8e5c4c' : p.landmark ? '#b4705e' : '#c98d78'; g.fill();
    g.save(); g.clip(); g.strokeStyle = 'rgba(120,50,40,0.35)'; g.lineWidth = 1; const x0 = X(p.cx) - 60, y0 = Y(p.cz) - 60; for (let k = 0; k < 120; k += 4) { g.beginPath(); g.moveTo(x0 + k, y0); g.lineTo(x0 + k + 120, y0 + 120); g.stroke(); } g.restore();
    poly(p); g.strokeStyle = ink; g.lineWidth = 1.1; g.stroke();
  }
  { const c = P.CHURCH, x = X(c.x0 + 30), y = Y(c.zc); g.strokeStyle = '#f3e6cc'; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 9, y); g.lineTo(x + 9, y); g.moveTo(x - 3, y - 6); g.lineTo(x - 3, y + 6); g.stroke(); }
  // ---- bridges across the canal
  for (const b of P.BRIDGES) { g.fillStyle = '#e8dcc0'; g.fillRect(X(b.x - b.w / 2), Y(-C.wharf), b.w * S, C.wharf * 2 * S); g.strokeStyle = ink; g.lineWidth = 1.6; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(b.x + s * b.w / 2), Y(-C.wharf - 0.5)); g.lineTo(X(b.x + s * b.w / 2), Y(C.wharf + 0.5)); g.stroke(); } }
  // ---- the town wall: a thick ink band with towers at the corners, gates left open
  g.strokeStyle = ink; g.lineWidth = TW.wallT * S + 1.5; g.strokeRect(X(wx0) - TW.wallT * S / 2, Y(wz0) - TW.wallT * S / 2, (wx1 - wx0 + TW.wallT) * S, (wz1 - wz0 + TW.wallT) * S);
  for (const [x, z] of [[wx0, wz0], [wx1, wz0], [wx0, wz1], [wx1, wz1]]) { g.fillStyle = ink; g.beginPath(); g.arc(X(x), Y(z), 6, 0, 7); g.fill(); }
  for (const gt of C.gates) { g.fillStyle = '#9cb8bd'; g.fillRect(X(gt[0]) - 1, Y(-C.water), (gt[1] - gt[0]) * S + 2, C.water * 2 * S); }
  // ---- names: squares and courts upright, streets along their line
  const label = (txt, x, y, a = 0, sz = 13, it = false, col = ink) => { g.save(); g.translate(x, y); g.rotate(a); g.font = `${it ? 'italic ' : ''}${sz}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(242,232,210,0.9)'; g.strokeText(txt, 0, 0); g.fillStyle = col; g.fillText(txt, 0, 0); g.restore(); };
  for (const s of P.SPACES) if (s.rect && s.name && !/walk|apron|lane/.test(s.kind)) { const w = (s.rect[2] - s.rect[0]) * S; label(s.name, X((s.rect[0] + s.rect[2]) / 2), Y((s.rect[1] + s.rect[3]) / 2), 0, w > 160 ? 14 : 11, false); }
  for (const w of P.WAYS) {
    let best = 0, bk = 0; for (let k = 1; k < w.pts.length; k++) { const L = Math.hypot(w.pts[k][0] - w.pts[k - 1][0], w.pts[k][1] - w.pts[k - 1][1]); if (L > best) { best = L; bk = k; } }
    const [a, b] = [w.pts[bk - 1], w.pts[bk]]; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    if (w.kind === 'passage') continue; const f = w.kind === 'quay' ? 0.3 : 0.5;
    label(w.name, X(a[0] + (b[0] - a[0]) * f), Y(a[1] + (b[1] - a[1]) * f), ang, w.kind === 'alley' || w.kind === 'path' ? 9 : 11, true);
  }
  label('Canal du Val', X(-50), Y(0), 0, 12, true, '#2e4a55');
  for (const b of P.BRIDGES) label(b.name, X(b.x), Y(C.wharf + 3.4), 0, 9, true);
  { const c = P.CHURCH; label('Église Saint-Val', X(c.x0 + 34), Y(c.zc - 14), 0, 12, false, '#5a2a20'); }
  for (const p of T.plots) if (p.landmark && p.name && !/eglise|porte/.test(p.id)) label(p.name, X(p.cx), Y(p.cz), 0, 9, true, '#4a1e16');
  label('Porte du Moulin', X(-78), Y(103.5), 0, 10, false); label("Porte de l'Écluse", X(78), Y(103.5), 0, 10, false);
  // ---- shops: numbered dots and a key
  const shops = []; for (const id of Object.keys(P.SHOPS)) { const d = T.doors.find(d => d.id === id || d.id === P.SHOPS[id].door); if (d && !d.y) shops.push({ id, name: P.SHOPS[id].name || d.name, p: d.p }); }
  shops.sort((a, b) => a.p[1] - b.p[1] || a.p[0] - b.p[0]);
  shops.forEach((s, k) => { const x = X(s.p[0]), y = Y(s.p[1]); g.fillStyle = '#7a2418'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.font = 'bold 8px Georgia, serif'; g.fillStyle = '#f3e6cc'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k + 1), x, y + 0.5); });
  // ---- title cartouche, north arrow, scale bar, key
  g.fillStyle = 'rgba(242,232,210,0.85)'; g.strokeStyle = ink; g.lineWidth = 2; g.fillRect(W / 2 - 240, 22, 480, 92); g.strokeRect(W / 2 - 240, 22, 480, 92); g.lineWidth = 0.8; g.strokeRect(W / 2 - 234, 28, 468, 80);
  g.font = 'italic 15px Georgia, serif'; g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('Plan de la ville de', W / 2, 52);
  g.font = 'bold 30px Georgia, serif'; g.fillText('CENDREVOIR-SUR-VAL', W / 2, 86); g.font = 'italic 11px Georgia, serif'; g.fillText('Haut-Rhin · levé de la ville et du canal · 2026', W / 2, 102);
  { const x = W - 70, y = 70; g.fillStyle = ink; g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x + 9, y + 6); g.lineTo(x, y - 2); g.lineTo(x - 9, y + 6); g.closePath(); g.fill(); g.font = 'bold 16px Georgia, serif'; g.textAlign = 'center'; g.fillText('N', x, y + 26); }
  { const x = 60, y = 64, L = 50 * S; g.fillStyle = ink; for (let k = 0; k < 5; k++) { if (k % 2 === 0) g.fillRect(x + k * L / 5, y, L / 5, 6); } g.strokeStyle = ink; g.lineWidth = 1; g.strokeRect(x, y, L, 6); g.font = '11px Georgia, serif'; g.textAlign = 'center'; g.fillText('0', x, y + 20); g.fillText('50 m', x + L, y + 20); }
  { const n = shops.length, cols = 3, cw = 300, x0 = W / 2 - cw * cols / 2 + 70, y0 = mapB + 46, rows = Math.ceil(n / cols); g.fillStyle = 'rgba(242,232,210,0.9)'; g.fillRect(x0 - 12, y0 - 14, cw * cols - 60, rows * 13 + 18); g.strokeStyle = ink; g.lineWidth = 1; g.strokeRect(x0 - 12, y0 - 14, cw * cols - 60, rows * 13 + 18);
    g.font = '10px Georgia, serif'; g.textAlign = 'left'; g.fillStyle = ink; shops.forEach((s, k) => { const c = Math.floor(k / rows), r = k % rows; g.fillText(`${k + 1}. ${s.name}`, x0 + c * (cw - 20), y0 + r * 13); }); }
  // ---- the sheet you hold: the plan plus "vous etes ici"
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c2 = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6 * H / W), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, depthTest: false }));
  sheet.renderOrder = 999; sheet.position.set(0, -0.12, -0.55); sheet.rotation.x = -0.25; sheet.visible = false; camera.add(sheet);
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(10,8,6,.55);z-index:20';
  cv.style.cssText = 'max-height:94vh;max-width:94vw;width:auto;height:auto;box-shadow:0 10px 40px rgba(0,0,0,.6);image-rendering:auto'; el.appendChild(cv); document.body.appendChild(el);
  el.addEventListener('pointerdown', e => { e.preventDefault(); M.toggle(false); });   // a click or a tap puts it away
  const M = { on: false, t: 9, shops };
  // ---- the back of the sheet: the environs, drawn the first time you open the plan out there
  let env = null; const eS = (W - 60) / 640, eY0 = 150, EX = x => W / 2 + x * eS, EY = z => eY0 + (z + 320) * eS;
  function environs() {
    env = document.createElement('canvas'); env.width = W; env.height = H; const g = env.getContext('2d'), O = layoutLand();
    g.fillStyle = paper; g.fillRect(0, 0, W, H); for (let k = 0; k < 9000; k++) { g.fillStyle = `rgba(${120 + rnd() * 60},${90 + rnd() * 50},${50 + rnd() * 30},${0.04 + rnd() * 0.05})`; g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1); }
    g.save(); g.beginPath(); g.rect(30, eY0, W - 60, 640 * eS); g.clip(); g.fillStyle = '#d9d2a6'; g.fillRect(30, eY0, W - 60, 640 * eS);
    const wash = { [KIND.meadow]: '#b9c48c', [KIND.mown]: '#c6cd98', [KIND.plough]: '#c3a582', [KIND.stubble]: '#dcc98e', [KIND.wheat]: '#bccb86', [KIND.cabbage]: '#9fb79a', [KIND.vine]: '#c9b679', [KIND.orchard]: '#aebf80' };
    for (const f of FIELDS) { g.fillStyle = wash[f[4]] || '#b9c48c'; g.fillRect(EX(f[0]), EY(f[1]), (f[2] - f[0]) * eS, (f[3] - f[1]) * eS); g.strokeStyle = 'rgba(80,60,30,.28)'; g.lineWidth = 0.8; const st = f[4] === KIND.vine ? 5 : f[4] === KIND.plough || f[4] === KIND.cabbage ? 7 : 0; if (st) for (let q = 0; q < (f[5] ? f[2] - f[0] : f[3] - f[1]) * eS; q += st) { g.beginPath(); if (f[5]) { g.moveTo(EX(f[0]) + q, EY(f[1])); g.lineTo(EX(f[0]) + q, EY(f[3])); } else { g.moveTo(EX(f[0]), EY(f[1]) + q); g.lineTo(EX(f[2]), EY(f[1]) + q); } g.stroke(); } }
    g.fillStyle = '#c9b679'; g.beginPath(); g.moveTo(30, eY0); for (let x = -320; x <= 320; x += 20) g.lineTo(EX(x), EY(NLIM(x))); g.lineTo(W - 30, eY0); g.fill();
    for (const q of PLOTS) { g.fillStyle = '#a98f68'; g.fillRect(EX(q.x0), EY(q.z0), (q.x1 - q.x0) * eS, (q.z1 - q.z0) * eS); }
    const path = (pts, w, c, dash = []) => { g.setLineDash(dash); g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, z], k) => k ? g.lineTo(EX(x), EY(z)) : g.moveTo(EX(x), EY(z))); g.stroke(); g.setLineDash([]); };
    g.fillStyle = '#9cb8bd'; g.fillRect(EX(-330), EY(-5), 660 * eS, 10 * eS); path([[-330, -5], [330, -5]], 1.2, ink); path([[-330, 5], [330, 5]], 1.2, ink);
    { const b = []; for (let x = -330; x <= 330; x += 8) b.push([x, brookZ(x)]); path(b, 6, '#9cb8bd'); }
    for (const L of LANES) { if (L.kind === 1) { path(L.pts, 8, 'rgba(70,50,30,.75)'); path(L.pts, 6, '#f2e8d2'); } else if (L.kind === 2) { path(L.pts, 4.4, 'rgba(70,50,30,.6)'); path(L.pts, 3, '#efe3c8'); } else path(L.pts, 2, '#7a5a3a', [5, 4]); }
    for (const [a, b, c, d] of hedgeRuns()) path([[a, b], [c, d]], 3, '#6d8450'); for (const t of O.trees) { g.fillStyle = t.kind === 'poplar' ? '#94994a' : '#6d8450'; g.beginPath(); g.arc(EX(t.x), EY(t.z), t.kind === 'apple' ? 2.6 : 4, 0, 7); g.fill(); }
    { const k = eS / S, x = EX(TW.x0), y = EY(TW.z0); g.drawImage(base, X(TW.x0), Y(TW.z0), (TW.x1 - TW.x0) * S, (TW.z1 - TW.z0) * S, x, y, (TW.x1 - TW.x0) * eS, (TW.z1 - TW.z0) * eS); g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(x, y, (TW.x1 - TW.x0) * eS, (TW.z1 - TW.z0) * eS); }
    const lab = (t, x, z, a = 0, sz = 13, c = ink) => { g.save(); g.translate(EX(x), EY(z)); g.rotate(a); g.font = `italic ${sz}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(242,232,210,.9)'; g.strokeText(t, 0, 0); g.fillStyle = c; g.fillText(t, 0, 0); g.restore(); };
    lab('Route des Vins', -40, -300, 0, 14); lab('Haut-Val', -262, -307, 0, 12); lab('Château du Haut-Val', 176, -309, 0, 12); lab('Calvaire', 88, -277, 0, 11); lab('Jardins familiaux', 0, -161.5, 0, 12); lab('Poterne', 84, -131, 0, 10); lab('Canal du Val', -220, 0, 0, 13, '#2e4a55'); lab('Canal du Val', 220, 0, 0, 13, '#2e4a55'); lab('Halage', -220, -14, 0, 10); lab('Halage', 220, -14, 0, 10); lab('Le verger', -230, 150, 0, 13); lab('Abri à foin', -206, 203, 0, 10); lab('Ruches', -277, 170, 0, 10); lab('Choux', -38, 250, 0, 12); lab('Route de Colmar', -88, 240, Math.PI / 2 + 0.12, 12); lab('Route de Sainte-Odile', 91, 238, Math.PI / 2 - 0.2, 12); lab('Le Rothbach', 210, 309, 0, 12, '#2e4a55'); lab('Vignes', -222, -245, 0, 13); lab('Vignes', 215, -245, 0, 13);
    g.restore(); g.strokeStyle = ink; g.lineWidth = 2; g.strokeRect(30, eY0, W - 60, 640 * eS); g.lineWidth = 0.8; g.strokeRect(25, eY0 - 5, W - 50, 640 * eS + 10);
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = 'italic 15px Georgia, serif'; g.fillText('Les environs de', W / 2, 52); g.font = 'bold 30px Georgia, serif'; g.fillText('CENDREVOIR-SUR-VAL', W / 2, 86); g.font = 'italic 11px Georgia, serif'; g.fillText('la ville hors les murs · 2026', W / 2, 106);
    { const L = 100 * eS, x = 60, y = 100; for (let k = 0; k < 4; k++) if (k % 2 === 0) g.fillRect(x + k * L / 4, y, L / 4, 6); g.lineWidth = 1; g.strokeRect(x, y, L, 6); g.font = '11px Georgia, serif'; g.fillText('100 m', x + L / 2, y - 6); } { const x = W - 70, y = 80; g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x + 9, y + 6); g.lineTo(x, y - 2); g.lineTo(x - 9, y + 6); g.closePath(); g.fill(); g.font = 'bold 16px Georgia, serif'; g.fillText('N', x, y + 24); }
  }
  function draw(pos, yaw) {
    const out = !inTownBox(pos.x, pos.z, 0.3); if (out && !env) environs();
    c2.drawImage(out ? env : base, 0, 0); const x = out ? EX(pos.x) : X(pos.x), y = out ? EY(pos.z) : Y(pos.z);
    c2.save(); c2.translate(x, y); c2.rotate(-yaw); c2.fillStyle = '#c0281c'; c2.strokeStyle = '#fff6e0'; c2.lineWidth = 2;
    c2.beginPath(); c2.moveTo(0, -13); c2.lineTo(8, 9); c2.lineTo(0, 4); c2.lineTo(-8, 9); c2.closePath(); c2.fill(); c2.stroke(); c2.restore();
    c2.font = 'italic bold 12px Georgia, serif'; c2.textAlign = 'center'; c2.lineWidth = 3; c2.strokeStyle = 'rgba(242,232,210,0.95)'; c2.strokeText('Vous êtes ici', x, y - 18); c2.fillStyle = '#c0281c'; c2.fillText('Vous êtes ici', x, y - 18);
    tex.needsUpdate = true;
  }
  M.toggle = (xr) => { M.on = !M.on; M.t = 9; el.style.display = M.on && !xr ? 'flex' : 'none'; sheet.visible = M.on && !!xr; return M.on; };
  M.update = (dt, pos, yaw, xr) => { if (!M.on) return; sheet.visible = !!xr; el.style.display = xr ? 'none' : 'flex'; if ((M.t += dt) > 0.25) { M.t = 0; draw(pos, yaw); } };
  M.canvas = cv; M.base = base;
  return M;
}
