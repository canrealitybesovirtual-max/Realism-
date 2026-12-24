// Cendrevoir: the street furniture drawn (what stands where, and why: street-plan.mjs). Real sizes: 45 / 50 cm sign plates on 60 mm
// galvanised posts, 0.98 m cast-iron bollards, DN100 hydrant pillars, 1.52 m tree grates in two halves, 50 cm granite corner
// stones. Every sign face, bollard paint job and stone is painted or shaped for itself (seeded): sun-bleached, chipped to
// rust, rain-streaked, with the odd sticker. Castings, posts and iron are merged in 60 m squares of the town (frustum culled;
// past 45 m small parts go and round shapes are simpler); the few flat and printed faces are one mesh each.
import { sent } from './lean.mjs';
import { wets } from './wet.mjs';
import { addDetail } from './detail.mjs';
import { GRATE_R, PIT, GUARD_R, GUARD_H } from './street-plan.mjs';

export function makeStreet(THREE, scene, P, T) {
  const L = T.street, H = (a, b) => { const h = Math.sin(a * 71.37 + b * 193.91) * 43758.5453; return h - Math.floor(h); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z), UPV = V(0, 1, 0), Mat = () => new THREE.Matrix4();
  const lin = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };
  const FAR = 45;                                                                     // m: past this bolts, chains, clamps and the thin tree guards are under a pixel
  // ------------------------------------------------ a small mesh collector: any geometry, placed, coloured per vertex
  class Bag { constructor(cellM = 0) { this.k = cellM; this.q = new Map(); this.l = 0; this.tris = 0; }              // cellM: one mesh per square of the town that size; l: 1 = drawn near only, 2 = far only, 0 = always
    add(geo, m, col = [1, 1, 1], uv = null) { const e = m.elements, key = this.k ? Math.floor(e[12] / this.k) * 1000 + Math.floor(e[14] / this.k) : 0; if (!this.q.has(key)) this.q.set(key, [0, 1, 2].map(() => ({ p: [], n: [], u: [], c: [] }))); const B = this.q.get(key)[this.l];
      const g = geo.index ? geo.toNonIndexed() : geo, ps = g.attributes.position, ns = g.attributes.normal, us = g.attributes.uv, nm = new THREE.Matrix3().getNormalMatrix(m), a = V(), b = V();
      for (let i = 0; i < ps.count; i++) { a.fromBufferAttribute(ps, i); const c = typeof col === 'function' ? col(a.x, a.y, a.z, i) : col, q = uv ? uv(us.getX(i), us.getY(i), a.x, a.y, a.z) : [us.getX(i), us.getY(i)];
        b.fromBufferAttribute(ns, i).applyMatrix3(nm).normalize(); a.applyMatrix4(m); B.p.push(a.x, a.y, a.z); B.n.push(b.x, b.y, b.z); B.u.push(q[0], q[1]); B.c.push(c[0], c[1], c[2]); } if (this.l < 2) this.tris += ps.count / 3; }
    mesh(mat, shadow = true) { for (const [B0, B1, B2] of this.q.values()) { const g = new THREE.BufferGeometry(), all = k => B1[k].concat(B0[k], B2[k]); for (const [k, a, n] of [['position', all('p'), 3], ['normal', all('n'), 3], ['uv', all('u'), 2], ['color', all('c'), 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
      const m = new THREE.Mesh(g, mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m);
      if (this.k) { const n1 = B1.p.length / 3, n0 = B0.p.length / 3, n2 = B2.p.length / 3, near = () => g.setDrawRange(0, n1 + n0); g.computeBoundingSphere(); const c = g.boundingSphere.center, r = g.boundingSphere.radius;   // one buffer: near parts, common parts, far stand-ins
        near(); m.onBeforeShadow = near; m.onBeforeRender = (_r, _s, cam) => { const e = cam.matrixWorld.elements, d = Math.hypot(e[12] - c.x, e[13] - c.y, e[14] - c.z) - r; if (d > FAR) g.setDrawRange(n1, n0 + n2); else near(); }; } } return this.q.size; } }
  const at = (x, y, z, yaw = 0) => Mat().makeRotationY(yaw).setPosition(x, y, z), face = n => Math.atan2(n[0], n[1]);
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const texOf = (c, near = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (near) t.magFilter = THREE.NearestFilter; t.anisotropy = 4; return sent(t); };

  // ------------------------------------------------ the sign atlas: every face its own cell (300 px a metre)
  const AW = 1024, AH = 1920, [ac, g] = canvas(AW, AH), PX = 300; let ay = 0, seed = 1; const shelves = [];
  const cell = (w, h, draw) => { const cw = Math.round(w * PX), ch = Math.round(h * PX); let sh = shelves.find(q => q.h >= ch && q.h < ch * 1.3 && q.x + cw + 2 <= AW); if (!sh) { shelves.push(sh = { x: 0, y: ay, h: ch }); ay += ch + 3; } const x = sh.x, y = sh.y; sh.x += cw + 3;
    if (y + ch > AH) console.error('street: sign atlas full'); g.save(); g.beginPath(); g.rect(x, y, cw, ch); g.clip(); g.translate(x, y); draw(cw, ch); g.restore(); seed++; return [x / AW, 1 - (y + ch) / AH, cw / AW, ch / AH]; };
  const R = k => H(seed, k);
  // years outdoors: the colours bleach, dirt gathers under the top edge and runs, stones have chipped the enamel (rust with a stained halo, running down)
  const age = (w, h, k = 1, edge = true) => { g.fillStyle = `rgba(214,208,192,${0.05 + 0.16 * R(1) * k})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) { const x = R(10 + i) * w, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(52,46,36,0.24)'); gr.addColorStop(0.35 + R(20 + i) * 0.5, 'rgba(52,46,36,0.06)'); gr.addColorStop(1, 'rgba(52,46,36,0)'); g.fillStyle = gr; g.fillRect(x, 0, 1.5 + R(30 + i) * 5, h); }
    const n = Math.floor(R(2) * 5 * k);
    for (let i = 0; i < n; i++) { const sd = Math.floor(R(40 + i) * 4), t = 0.06 + R(140 + i) * 0.88, x = edge ? w * [t, t, 0.02 + R(45 + i) * 0.04, 0.98 - R(45 + i) * 0.04][sd] : w * t, y = edge ? h * [0.03, 0.97 - R(45 + i) * 0.03, t, t][sd] : h * (R(45 + i) < 0.5 ? 0.05 : 0.93), r = 1 + R(50 + i) ** 2 * 5;   // chipped at the rim, where it was knocked
      const gr = g.createLinearGradient(0, y, 0, y + r * (3 + R(60 + i) * 9)); gr.addColorStop(0, 'rgba(122,70,38,0.5)'); gr.addColorStop(1, 'rgba(122,70,38,0)'); g.fillStyle = gr; g.fillRect(x - r * 0.6, y, r * 1.2, r * 12);
      for (let q = 0; q < 5; q++) { g.fillStyle = ['#5d3a28', '#6d4630', '#4a3024', '#7c7a74', '#5d3a28'][q]; g.beginPath(); g.ellipse(x + (R(150 + i * 5 + q) - 0.5) * r * 2, y + (R(180 + i * 5 + q) - 0.5) * r * 1.6, r * (0.25 + R(200 + i * 5 + q) * 0.55), r * (0.2 + R(230 + i * 5 + q) * 0.4), q, 0, 7); g.fill(); } }
    g.fillStyle = 'rgba(92,104,60,0.16)'; for (let i = 0; i < 26; i++) g.fillRect(R(70 + i) * w, h - R(100 + i) ** 2 * h * 0.3, 2, 2); };                       // algae low down
  const txt = (s, x, y, px, col = '#141414', wmax = 1e9, w = 'bold') => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; let f = px; g.font = `${w} ${f}px "Arial Narrow", Arial, sans-serif`; while (g.measureText(s).width > wmax && f > 6) { f--; g.font = `${w} ${f}px "Arial Narrow", Arial, sans-serif`; } g.fillText(s, x, y); };
  const sticker = (w, h, back) => { const k = Math.floor(R(5) * 4), x = back ? w / 2 : w * (R(6) < 0.5 ? 0.15 : 0.85), y = back ? h / 2 : h * (0.8 + R(7) * 0.08); g.save(); g.translate(x, y); g.rotate((R(8) - 0.5) * 0.9);
    if (k === 0) { g.fillStyle = '#e9e4d4'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); g.fillStyle = '#b3282a'; g.fillRect(-11, -3, 22, 6); txt('RCS', 0, 0.5, 7, '#ffffff'); }                 // a football club's roundel
    else if (k === 1) { g.fillStyle = '#d9b73a'; g.fillRect(-14, -8, 28, 16); txt('RADIO', 0, -2, 7); txt('DREYECKLAND', 0, 4, 4); }
    else if (k === 2) { g.fillStyle = '#c8c4b8'; g.fillRect(-10, -12, 20, 21); g.fillStyle = 'rgba(120,112,98,0.7)'; for (let i = 0; i < 5; i++) g.fillRect(-10, -12 + i * 4.4, 20 - R(80 + i) * 12, 1.4); }   // peeled off, the paper left
    else { g.fillStyle = '#2f6b46'; g.fillRect(-12, -7, 24, 14); txt('VELO', 0, -1.5, 7, '#f0efe6'); txt("S'ALSACE", 0, 4.4, 4, '#f0efe6'); } g.restore(); };
  // the silhouettes of the pedestrian-area sign: an adult and a child hand in hand (arrete du 24 novembre 1967, B54)
  const walker = (x, y, s) => { g.lineCap = 'round'; g.lineJoin = 'round'; const l = (w, ...p) => { g.lineWidth = w * s; g.beginPath(); g.moveTo(x + p[0] * s, y + p[1] * s); for (let i = 2; i < p.length; i += 2) g.lineTo(x + p[i] * s, y + p[i + 1] * s); g.stroke(); };
    g.beginPath(); g.arc(x, y - 44 * s, 6 * s, 0, 7); g.fill(); l(12, 0, -31, 0, -17); l(6.5, 0, -14, -7, 0, -13, 14); l(6.5, 1, -14, 6, 0, 11, 14); l(4.6, -4, -31, -12, -21, -14, -11); l(4.6, 4, -31, 11, -22, 15, -13); };
  const ART = {
    B54: (w, h, q, end) => { g.fillStyle = '#e4e2da'; g.fillRect(0, 0, w, h); g.fillStyle = '#235a9c'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 7); g.fill(); g.fillStyle = g.strokeStyle = '#eceae2'; walker(w * 0.4, h * 0.66, w / 105); walker(w * 0.7, h * 0.74, w / 175); if (end) { g.strokeStyle = '#b32a28'; g.lineWidth = w * 0.09; g.beginPath(); g.moveTo(w * 0.06, h * 0.94); g.lineTo(w * 0.94, h * 0.06); g.stroke(); } },
    B55: (w, h) => ART.B54(w, h, null, true),
    C12: (w, h) => { g.fillStyle = '#e4e2da'; g.fillRect(0, 0, w, h); g.fillStyle = '#235a9c'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 6); g.fill(); g.fillStyle = '#eceae2'; g.fillRect(w * 0.44, h * 0.38, w * 0.12, h * 0.48); g.beginPath(); g.moveTo(w * 0.5, h * 0.12); g.lineTo(w * 0.72, h * 0.44); g.lineTo(w * 0.28, h * 0.44); g.fill(); },
    C13a: (w, h) => { g.fillStyle = '#e4e2da'; g.fillRect(0, 0, w, h); g.fillStyle = '#235a9c'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 6); g.fill(); g.fillStyle = '#eceae2'; g.fillRect(w * 0.42, h * 0.32, w * 0.16, h * 0.56); g.fillRect(w * 0.23, h * 0.14, w * 0.54, h * 0.2); g.fillStyle = '#b32a28'; g.fillRect(w * 0.26, h * 0.165, w * 0.48, h * 0.15); },
    disc: (w, h, rim, inn) => { g.fillStyle = '#e6e3da'; g.fillRect(0, 0, w, h); g.fillStyle = rim; g.beginPath(); g.arc(w / 2, h / 2, w * 0.485, 0, 7); g.fill(); g.fillStyle = inn; g.beginPath(); g.arc(w / 2, h / 2, w * 0.385, 0, 7); g.fill(); },
    B1: (w, h) => { g.fillStyle = '#e6e3da'; g.fillRect(0, 0, w, h); g.fillStyle = '#ab2624'; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, 7); g.fill(); g.fillStyle = '#e8e5dc'; g.fillRect(w * 0.13, h * 0.415, w * 0.74, h * 0.17); },
    B13: (w, h, q) => { ART.disc(w, h, '#ab2624', '#e8e5dc'); txt(q.t[0], w / 2, h * 0.52, h * 0.32, '#141414', w * 0.66); },
    B12: (w, h, q) => { ART.disc(w, h, '#ab2624', '#e8e5dc'); txt(q.t[0], w / 2, h * 0.52, h * 0.27, '#141414', w * 0.68); g.fillStyle = '#141414'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2, h / 2 + s * h * 0.19); g.lineTo(w * 0.41, h / 2 + s * h * 0.33); g.lineTo(w * 0.59, h / 2 + s * h * 0.33); g.fill(); } },
    B6a1: (w, h) => { ART.disc(w, h, '#ab2624', '#235a9c'); g.strokeStyle = '#ab2624'; g.lineWidth = w * 0.1; g.beginPath(); g.moveTo(w * 0.2, h * 0.2); g.lineTo(w * 0.8, h * 0.8); g.stroke(); },
    panel: (w, h, q) => { g.fillStyle = '#e6e3da'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1a1a1a'; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6); q.t.forEach((s, i) => txt(s, w / 2, h * ((i + 0.5) / q.t.length * 0.84 + 0.09), h / q.t.length * 0.62, '#161616', w - 16)); },
    panel3: (w, h, q) => ART.panel(w, h, q),
  };
  const F = new Bag(), S = new Bag(60), D = new Bag(), KU = 8 / 9, BARE = () => [8.5 / 9, 0.5];                 // printed faces; castings, iron and steel; flush plates on the ground
  const I = { add: (geo, m, col) => S.add(geo, m, col, BARE) }, C = { add: (geo, m, col, uv) => S.add(geo, m, col, (...a) => { const q = uv(...a); return [q[0] * KU, q[1]]; }) };   // bare metal takes the paint canvas's white column, painted castings one of its eight others
  const cellUV = c => (u, v) => [c[0] + u * c[2], c[1] + v * c[3]], WHITE = [1, 1, 1], ZINC = lin('#8f948f'), DARK = lin('#5d605d');
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 8, o = false) => new THREE.CylinderGeometry(a, b, h, n, 1, o);
  const ROUND = new Set(['B1', 'B13', 'B12', 'B6a1']);
  // a plate: the printed sheet, its folded rim and grey back, on the side `n` of the post
  const plate = (it, x, y, z, n, off, st) => { const yaw = face(n) + (H(x, y) - 0.5) * 0.05, m = Mat().makeRotationY(yaw).multiply(Mat().makeRotationZ((H(z, y) - 0.5) * 0.03)); m.setPosition(x + n[0] * off, y, z + n[1] * off);
    const c = cell(it.w, it.h, (w, h) => { ART[it.art](w, h, it); age(w, h, 1); if (st && (it.art === 'B54' || it.art === 'C12' || it.art === 'C13a')) sticker(w, h); });
    const T1 = (dx, dy, dz) => m.clone().multiply(Mat().makeTranslation(dx, dy, dz));
    if (ROUND.has(it.art)) { F.add(new THREE.CircleGeometry(it.w / 2, 20), T1(0, 0, 0.012), WHITE, cellUV(c)); I.add(cyl(it.w / 2 + 0.004, it.w / 2 + 0.004, 0.022, 20, true).rotateX(Math.PI / 2), T1(0, 0, 0.001), ZINC); I.add(new THREE.CircleGeometry(it.w / 2 + 0.003, 20).rotateY(Math.PI), T1(0, 0, -0.008), ZINC); }
    else { F.add(new THREE.PlaneGeometry(it.w, it.h), T1(0, 0, 0.012), WHITE, cellUV(c)); I.add(box(it.w + 0.008, it.h + 0.008, 0.018), T1(0, 0, 0.001), ZINC); }
    if (it.h > 0.3 && H(x * 1.7, y + n[0]) < 0.7) { const b2 = cell(0.11, 0.095, (w, h) => { g.fillStyle = '#8f948f'; g.fillRect(0, 0, w, h); sticker(w, h, true); }), sd = H(x, z) < 0.5 ? -1 : 1;                                     // backs are where the stickers go
      F.add(new THREE.PlaneGeometry(0.11, 0.095).rotateY(Math.PI), T1(sd * it.w * 0.24, (H(z, x) - 0.5) * 0.14, -0.0105), WHITE, cellUV(b2)); } };
  L.posts.forEach((q, i) => { const [x, z] = q.p, lean = Mat().makeRotationX((H(i, 1) - 0.5) * 0.02).multiply(Mat().makeRotationZ((H(i, 2) - 0.5) * 0.02)).setPosition(x, q.y, z), rust = lin('#6a4632'), dn = lin('#4a4d48');
    I.add(new THREE.CylinderGeometry(0.03, 0.03, q.h, 8, 9).translate(0, q.h / 2, 0), lean, (a, y) => { const k = Math.max(0, 1 - y / 0.35) * 0.75, d = 0.12 * H(Math.round(y * 9), i); return ZINC.map((v, j) => (v * (1 - k) + (y < 0.05 ? dn : rust)[j] * k) * (1 - d)); });
    S.l = 1; I.add(new THREE.SphereGeometry(0.031, 8, 3, 0, 6.3, 0, 1.57).translate(0, q.h, 0), lean, DARK); I.add(cyl(0.05, 0.075, 0.03, 8).translate(0, 0.012, 0), lean, lin('#77756e')); S.l = 0;           // the cap; the mortar collar in the paving
    for (const f of q.f ?? []) for (const it of f.l) { plate(it, x, it.y, z, f.n, 0.042, H(i, it.y) < 0.3); S.l = 1; for (const s of [-1, 1]) if (it.h > 0.2 || s > 0) I.add(box(0.13, 0.03, 0.075), at(x, it.y + (it.h > 0.2 ? s * it.h * 0.27 : 0), z, face(f.n)), DARK); S.l = 0; }   // the clamps behind it
    // direction blades: white with a black border, pointing the way itself; the name reads on both faces
    (q.b ?? []).forEach(([name, km, d], k) => { const y = q.b[k].y, w = 1.1, h = 0.25, a = Math.atan2(-d[1], d[0]), m = Mat().makeRotationY(a + (H(i, k + 9) - 0.5) * 0.04).setPosition(x, y, z), sh = new THREE.Shape(); sh.moveTo(0.02, -h / 2); sh.lineTo(w - 0.13, -h / 2); sh.lineTo(w, 0); sh.lineTo(w - 0.13, h / 2); sh.lineTo(0.02, h / 2);
      const draw = flip => (cw, ch) => { g.fillStyle = '#e8e5dc'; g.fillRect(0, 0, cw, ch); if (flip) { g.translate(cw, 0); g.scale(-1, 1); } g.strokeStyle = '#1a1a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(9, 4); g.lineTo(cw - 40, 4); g.lineTo(cw - 7, ch / 2); g.lineTo(cw - 40, ch - 4); g.lineTo(9, ch - 4); g.closePath(); g.stroke(); if (flip) { g.scale(-1, 1); g.translate(-cw, 0); }
        const x0 = flip ? 38 : 10, ww = cw - 62; g.fillStyle = '#161616'; g.textBaseline = 'middle'; g.font = '600 46px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'left'; let fs = 46; while (g.measureText(name).width > ww - 48) g.font = `600 ${--fs}px "Arial Narrow", Arial, sans-serif`; g.fillText(name, x0 + 6, ch / 2 + 2); g.textAlign = 'right'; g.font = '600 34px "Arial Narrow", Arial, sans-serif'; g.fillText(String(km), x0 + ww + 6, ch / 2 + 3); age(cw, ch, 0.8, false); };
      const c1 = cell(w, h, draw(false)), c2 = cell(w, h, draw(true)), sg = new THREE.ShapeGeometry(sh);
      F.add(sg, m.clone().multiply(Mat().makeTranslation(0, 0, 0.034)), WHITE, (u, v, X, Y) => [c1[0] + X / w * c1[2], c1[1] + (Y / h + 0.5) * c1[3]]);
      F.add(new THREE.ShapeGeometry(new THREE.Shape([...sh.getPoints()].map(p => new THREE.Vector2(-p.x, p.y)).reverse())).rotateY(Math.PI), m.clone().multiply(Mat().makeTranslation(0, 0, -0.034)), WHITE, (u, v, X, Y) => [c2[0] + (1 - X / w) * c2[2], c2[1] + (Y / h + 0.5) * c2[3]]);
      I.add(new THREE.ExtrudeGeometry(sh, { depth: 0.066, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -0.033), m, (X, Y, Z) => Math.abs(Z) > 0.03 ? DARK : ZINC); });
  });
  for (const q of L.walls) for (const it of q.l) { plate(it, q.c[0], it.y, q.c[2], q.n, 0.045, false); for (const s of [-1, 1]) I.add(box(0.03, 0.03, 0.045), at(q.c[0] + q.n[0] * 0.022 - q.n[1] * s * 0.13, it.y, q.c[2] + q.n[1] * 0.022 + q.n[0] * s * 0.13, face(q.n)), DARK); }

  // ------------------------------------------------ painted castings: bollards and hydrants share one canvas, a column each (the paint wraps round)
  const COLS = 8, [pc, b] = canvas(64 * (COLS + 1), 256); b.fillStyle = '#ffffff'; b.fillRect(64 * COLS, 0, 64, 256);
  for (let k = 0; k < COLS; k++) { const X = k * 64, fire = k >= 6, lift = k === 4 || k === 5, r = (a, c) => H(k * 31 + a, c), base = fire ? (k === 6 ? '#a4493d' : '#9a463b') : ['#54685c', '#5b6e63', '#4f6156', '#627368', '#54685c', '#5b6e63'][k], prime = fire ? '#cf9a84' : '#a3aca1';
    b.save(); b.beginPath(); b.rect(X, 0, 64, 256); b.clip(); b.fillStyle = base; b.fillRect(X, 0, 64, 256);
    for (let i = 0; i < 110; i++) { b.fillStyle = `rgba(${r(i, 1) < 0.5 ? '22,24,20' : '196,192,180'},${0.04 + r(i, 2) * 0.07})`; b.fillRect(X + r(i, 3) * 64, r(i, 4) * 256, 2 + r(i, 5) * 9, 4 + r(i, 6) * 26); }        // uneven, chalking paint
    if (!fire) { b.fillStyle = lift ? '#cfcabb' : '#c4c0b0'; b.fillRect(X, 256 - 0.79 * 256, 64, 0.075 * 256); if (lift) { b.fillStyle = '#a5322b'; for (let i = 0; i < 4; i++) b.fillRect(X + i * 16, 256 - 0.79 * 256, 8, 0.075 * 256); } }       // the light ring the blind and the drivers need; red and white on those that lift out
    const chip = (x, y, w) => { b.fillStyle = prime; b.beginPath(); b.ellipse(x, y, w, w * 0.8, r(x, y) * 3, 0, 7); b.fill(); if (w > 1.6) { b.fillStyle = '#5b3b28'; b.beginPath(); b.ellipse(x, y, w * 0.68, w * 0.5, r(y, x) * 3, 0, 7); b.fill(); b.fillStyle = 'rgba(112,62,34,0.4)'; b.fillRect(x - w * 0.3, y, w * 0.6, 4 + r(x, w) * 22); } };
    for (let i = 0; i < (fire ? 12 : 17 + k * 3); i++) chip(X + r(i, 11) * 64, 256 * (r(i, 12) < 0.45 ? 0.02 + r(i, 13) * 0.16 : r(i, 13)), 1.1 + r(i, 14) ** 2 * 4.6);                                   // knocked by carts and bikes, most round the head
    const foot = b.createLinearGradient(0, 226, 0, 256); foot.addColorStop(0, 'rgba(90,56,34,0)'); foot.addColorStop(1, 'rgba(78,50,32,0.85)'); b.fillStyle = foot; b.fillRect(X, 226, 64, 30);                         // rust and dogs at the foot
    if (k === 1 || k === 3) { b.fillStyle = '#d8d2bf'; b.fillRect(X + 20, 96, 15, 11); b.fillStyle = k === 1 ? '#b3452f' : '#2f5a86'; b.fillRect(X + 22, 98, 11, 4); b.fillStyle = 'rgba(70,66,58,0.6)'; b.fillRect(X + 22, 104, 8, 1); }        // a sticker
    b.restore(); }
  const colUV = k => (u, v, x, y) => [(k + 0.02 + (u % 1.0001) * 0.96) / COLS, Math.min(0.995, y)];
  const lathe = (pts, n) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  const bol = lathe([[0.088, 0], [0.088, 0.09], [0.07, 0.115], [0.074, 0.15], [0.056, 0.19], [0.05, 0.68], [0.062, 0.7], [0.062, 0.795], [0.05, 0.815], [0.042, 0.85], [0.058, 0.872], [0.07, 0.905], [0.066, 0.945], [0.045, 0.975], [0.0, 0.985]], 10);
  const bolFar = lathe([[0.088, 0], [0.056, 0.19], [0.05, 0.68], [0.062, 0.75], [0.042, 0.85], [0.068, 0.92], [0.0, 0.985]], 5);
  const BRASS = lin('#b08c42');
  L.bollards.forEach((q, i) => { const [x, z] = q.p, y = P.terrainY(x, z), k = q.lift ? 4 + (i % 2) : Math.floor(H(i, 21) * 4), m = Mat().makeRotationY(H(i, 22) * 6.28);
    const tilt = Mat().makeRotationX((H(i, 23) - 0.5) * 0.035).multiply(Mat().makeRotationZ((H(i, 24) - 0.5) * 0.035)); let w = tilt.multiply(m);
    if (q.lean) w = Mat().makeRotationAxis(V(q.lean[1], 0, -q.lean[0]).normalize(), 0.23).multiply(m);                                                       // a delivery van backed into this one
    w.setPosition(x, q.lean ? y - 0.02 : y, z); const s = 0.92 + 0.12 * H(i, 25); S.l = 1; C.add(bol, w, [s, s, s * 0.98], colUV(k)); S.l = 2; C.add(bolFar, w, [s, s, s * 0.98], colUV(k)); S.l = 1;
    if (q.lean) for (let j = 0; j < 7; j++) { const a = j * 0.9 + H(j, 3) * 0.4, r = 0.13 + H(j, 4) * 0.05; I.add(box(0.1, 0.06, 0.07), Mat().makeRotationFromEuler(new THREE.Euler((H(j, 5) - 0.5) * 0.7, a, (H(j, 6) - 0.5) * 0.7)).setPosition(x + Math.cos(a) * r, y + 0.012, z + Math.sin(a) * r), lin(['#5d646b', '#6b7075', '#535a61'][j % 3])); }   // the setts it heaved up
    if (q.lift) { I.add(cyl(0.115, 0.125, 0.035, 12).translate(0, 0.0175, 0), at(x, y, z), lin('#6d7069')); const s2 = 1; I.add(box(0.05, 0.075, 0.012), at(x + 0.03, y + 0.07, z + s2 * 0.097), DARK); I.add(box(0.045, 0.04, 0.018), at(x + 0.03, y + 0.052, z + s2 * 0.113), BRASS); I.add(new THREE.TorusGeometry(0.015, 0.0035, 4, 8, Math.PI), at(x + 0.03, y + 0.072, z + s2 * 0.113), lin('#a7aaa8')); } S.l = 0; });   // the socket, its hasp and a brass padlock

  // ------------------------------------------------ hydrants: barrel on a bolted flange, bonnet with the square spindle, a DN100 and two DN65 outlets with chained caps
  const pillar = lathe([[0.15, 0.0], [0.15, 0.03], [0.112, 0.035], [0.104, 0.05], [0.1, 0.4], [0.122, 0.425], [0.124, 0.63], [0.104, 0.655], [0.102, 0.8], [0.128, 0.81], [0.128, 0.85], [0.116, 0.875], [0.112, 0.93], [0.09, 0.965], [0.045, 0.98], [0.0, 0.982]], 14);
  const ALU = lin('#9a9c98'), RED = lin('#a3352c');
  L.hydrants.forEach((h, i) => { const [x, z] = h.p, yaw = face(h.n), m = at(x, h.y, z, yaw), T1 = (a, bb, c) => m.clone().multiply(Mat().makeTranslation(a, bb, c)), uv = colUV(6 + (i % 2));
    const s = 0.92 + 0.12 * H(i, 31); S.l = 2; C.add(lathe([[0.13, 0], [0.1, 0.05], [0.12, 0.5], [0.104, 0.7], [0.126, 0.83], [0, 0.98]], 6), m, [s, s, s], uv); S.l = 1; C.add(pillar, m, [s, s, s], uv); C.add(cyl(0.02, 0.026, 0.05, 4).translate(0, 1.0, 0), m, [0.6, 0.6, 0.6], uv);
    for (let k = 0; k < 6; k++) I.add(cyl(0.012, 0.012, 0.025, 6), T1(Math.cos(k * 1.047) * 0.128, 0.04, Math.sin(k * 1.047) * 0.128), DARK);
    const outlet = (a, r, l, y) => { const d = m.clone().multiply(Mat().makeRotationY(a)), Z = (g2, dz) => [g2.rotateX(Math.PI / 2), d.clone().multiply(Mat().makeTranslation(0, y, dz))];
      C.add(...Z(cyl(r, r * 1.12, l, 12), 0.112 + l / 2), [s, s, s], (u, v) => [(6.1 + i % 2 + u * 0.5) / COLS, 0.5 + v * 0.05]);
      I.add(...Z(cyl(r * 1.22, r * 1.22, 0.035, 12), 0.112 + l + 0.0175), ALU); I.add(...Z(cyl(r * 0.5, r * 0.55, 0.02, 8), 0.112 + l + 0.045), ALU);                            // the Guillemin cap
      for (const e of [-1, 1]) I.add(box(0.022, 0.05, 0.03), d.clone().multiply(Mat().makeTranslation(e * r * 1.24, y, 0.112 + l + 0.0175)), ALU);
      for (let k = 0; k < 5; k++) I.add(box(0.008, 0.02, 0.005), d.clone().multiply(Mat().makeTranslation(r * 0.75, y - r - 0.02 - 0.035 * Math.sin((k + 0.5) / 5 * 3.14), 0.118 + l * (k + 0.5) / 5)), DARK); };          // its chain
    outlet(0, 0.064, 0.085, 0.53); outlet(Math.PI / 2, 0.043, 0.065, 0.54); outlet(-Math.PI / 2, 0.043, 0.065, 0.54);
    const c = cell(0.13, 0.09, (w, hh) => { g.fillStyle = '#e8e5da'; g.fillRect(0, 0, w, hh); g.strokeStyle = '#a3352c'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, hh - 2); txt('PI ' + h.no, w / 2, hh * 0.36, 14); txt('Ø100  60 m³/h', w / 2, hh * 0.75, 7, '#141414', w - 5); });
    F.add(new THREE.PlaneGeometry(0.13, 0.09), T1(0, 0.735, 0.1165), WHITE, cellUV(c)); I.add(box(0.136, 0.096, 0.016), T1(0, 0.735, 0.108), DARK);                                       // its number and flow under the bonnet
    // each set in its own bed: a poured slab cracked across, a round collar of new mortar, a long slab with the valve's lid in it, an asphalt patch
    const [pw, pd, seg, tone] = [[0.58, 0.54, 4, '#8b887e'], [0.62, 0.62, 18, '#9a968b'], [0.5, 0.92, 4, '#837f75'], [0.7, 0.6, 7, '#55534f']][i % 4], cz = i % 4 === 2 ? -0.18 : 0;
    const pad = cell(pw, pd, (w, hh) => { const mx = w / 2, my = hh / 2 + cz * PX; g.fillStyle = tone; g.fillRect(0, 0, w, hh); for (let k = 0; k < 520; k++) { g.fillStyle = `rgba(${R(k) < 0.5 ? '60,58,52' : '178,174,160'},${i % 4 === 3 ? 0.2 : 0.35})`; g.fillRect(R(k + 500) * w, R(k + 900) * hh, 1 + R(k + 50) * 2.4, 1 + R(k + 60) * 2.4); }
      for (let k = 0; k < 7; k++) { const a = R(k + 71) * 6.28, d = 18 + R(k + 72) * 26, r = 12 + R(k + 73) * 26, x = mx + Math.cos(a) * d, y = my + Math.sin(a) * d, gr = g.createRadialGradient(x, y, 1, x, y, r); gr.addColorStop(0, `rgba(${R(k + 74) < 0.6 ? '98,56,32' : '70,58,46'},${0.16 + 0.3 * R(k + 75)})`); gr.addColorStop(1, 'rgba(98,56,32,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, hh); }   // rust washed out of the flange, to one side more than the other
      const rx = (R(80) - 0.5) * 1.2; g.strokeStyle = 'rgba(104,60,34,0.2)'; for (let k = 0; k < 5; k++) { g.lineWidth = 2 + R(k + 81) * 4; g.beginPath(); g.moveTo(mx + (R(k + 82) - 0.5) * 50, my + 30); g.lineTo(mx + (R(k + 82) - 0.5) * 60 + rx * 30, hh); g.stroke(); }                                        // and run off toward the gutter
      for (let k = 0; k < 14; k++) { const a = R(k + 91) * 6.28, d = 48 + R(k + 92) * 12; g.fillStyle = i === 1 ? 'rgba(158,58,46,0.75)' : 'rgba(158,58,46,0.35)'; g.beginPath(); g.arc(mx + Math.cos(a) * d, my + Math.sin(a) * d, 0.8 + R(k + 93) * 2, 0, 7); g.fill(); }                            // drips from the last repainting
      if (i % 4 === 0) { g.strokeStyle = 'rgba(44,42,36,0.85)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, hh * 0.72); for (let k = 1; k < 6; k++) g.lineTo(w * k * 0.13, hh * (0.72 + (R(k + 95) - 0.4) * 0.12)); g.lineTo(w * 0.72, hh); g.stroke(); }
      if (i % 4 === 2) { const y = hh - 38; g.fillStyle = '#24221f'; g.beginPath(); g.arc(mx, y, 25, 0, 7); g.fill(); g.fillStyle = '#5a544c'; g.beginPath(); g.arc(mx, y, 23, 0, 7); g.fill(); g.strokeStyle = '#7d766a'; g.lineWidth = 1.5; g.beginPath(); g.arc(mx, y, 19, 0, 7); g.stroke(); txt('INCENDIE', mx, y, 8, '#a39a8c'); g.fillStyle = '#1b1a18'; g.fillRect(mx - 3, y + 9, 6, 5); }     // bouche a cle: where the fire brigade's key shuts the branch
      g.fillStyle = 'rgba(86,98,54,0.5)'; for (let k = 0; k < 40; k++) { const sd = R(k + 41) < 0.5, t = R(k + 42); g.fillRect(sd ? t * w : (R(k + 43) < 0.5 ? 0 : w - 3), sd ? (R(k + 43) < 0.4 ? 0 : hh - 3) : t * hh, 3, 3); }                      // moss in the joint
      if (seg === 4) { g.strokeStyle = 'rgba(40,40,34,0.7)'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, hh - 2); } });
    const pg = seg === 4 ? new THREE.PlaneGeometry(pw, pd) : new THREE.CircleGeometry(0.5, seg, H(i, 33)); if (seg !== 4) { const ps = pg.attributes.position, us = pg.attributes.uv; for (let k = 0; k < ps.count; k++) { const f = k ? 1 - (seg === 7 ? 0.2 * H(k % seg, 34 + i) : 0) : 1, X = ps.getX(k) * f, Y = ps.getY(k) * f; ps.setXY(k, X * pw, Y * pd); us.setXY(k, X + 0.5, Y + 0.5); } }
    D.add(pg.rotateX(-Math.PI / 2), T1(0, 0.006, -cz).multiply(Mat().makeRotationY(seg === 4 ? (H(i, 32) - 0.5) * 0.1 : 0)), WHITE, cellUV(pad)); });
  S.l = 0;
  // flush hydrants: a cast lid in a mortar bed, BOUCHE D'INCENDIE in relief, its red paint worn off where feet go; the yellow plate on the wall
  L.covers.forEach((c, i) => { const y = P.terrainY(...c.p) + 0.006, k = cell(0.62, 0.48, (w, h) => { g.fillStyle = '#86837a'; g.fillRect(0, 0, w, h); for (let j = 0; j < 260; j++) { g.fillStyle = `rgba(${R(j) < 0.5 ? '56,54,48' : '170,166,152'},0.35)`; g.fillRect(R(j + 300) * w, R(j + 700) * h, 2, 2); }
      const x0 = 18, y0 = 16, W = w - 36, HH = h - 32; g.fillStyle = '#1d1c1a'; g.fillRect(x0 - 2, y0 - 2, W + 4, HH + 4); g.fillStyle = '#4b4641'; g.fillRect(x0, y0, W, HH); g.fillStyle = '#8a332a'; g.fillRect(x0 + 2, y0 + 2, W - 4, HH - 4);
      for (let j = 0; j < 150; j++) { const a = R(j + 11) * 6.28, q = R(j + 12) ** 0.7; g.fillStyle = R(j) < 0.7 ? '#544d46' : '#7a6e62'; g.beginPath(); g.ellipse(w / 2 + Math.cos(a) * q * W * 0.46, h / 2 + Math.sin(a) * q * HH * 0.44, 1 + R(j + 13) * 5, 1 + R(j + 14) * 3, a, 0, 7); g.fill(); }
      const rel = (s, yy, px) => { txt(s, w / 2 + 1, yy + 1.2, px, '#231f1c', W - 14); txt(s, w / 2, yy, px, '#a39a8c', W - 14); }; rel('BOUCHE', y0 + HH * 0.2, 19); rel("D'INCENDIE", y0 + HH * 0.42, 19); rel('BAYARD 100', y0 + HH * 0.86, 9);
      g.fillStyle = '#12110f'; g.fillRect(w / 2 - 14, y0 + HH * 0.59, 28, 9); g.strokeStyle = '#8b8274'; g.lineWidth = 1; g.strokeRect(w / 2 - 14.5, y0 + HH * 0.59 - 0.5, 29, 10); });
    D.add(new THREE.PlaneGeometry(0.62, 0.48).rotateX(-Math.PI / 2), at(c.p[0], y, c.p[1], Math.atan2(-c.u[1], c.u[0]) + (i % 2 ? Math.PI : 0)), WHITE, cellUV(k));
    if (!c.plate) return; const p = c.plate, f = v => Math.abs(v).toFixed(1).replace('.', ','), it = { w: 0.22, h: 0.24, t: [] };
    const pcell = cell(it.w, it.h, (w, h) => { g.fillStyle = '#d6b23c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a3352c'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4); txt('BI ' + c.no, w * 0.31, h * 0.2, 15, '#141414', w * 0.42); txt('Ø100', w * 0.75, h * 0.2, 12, '#141414', w * 0.32);
      const ww = w / 2, s = Math.abs(p.side) < 0.1 ? 0 : Math.sign(p.side); g.strokeStyle = '#141414'; g.lineWidth = 2.4; g.beginPath(); if (s) { g.moveTo(ww - s * 14, h * 0.4); g.lineTo(ww - s * 14, h * 0.4); g.moveTo(ww, h * 0.4); g.lineTo(ww + s * 20, h * 0.4); } g.moveTo(ww, h * 0.36); g.lineTo(ww, h * 0.9); g.stroke();
      g.fillStyle = '#141414'; g.beginPath(); g.moveTo(ww, h * 0.95); g.lineTo(ww - 5, h * 0.83); g.lineTo(ww + 5, h * 0.83); g.fill(); if (s) { g.beginPath(); g.moveTo(ww + s * 26, h * 0.4); g.lineTo(ww + s * 17, h * 0.4 - 5); g.lineTo(ww + s * 17, h * 0.4 + 5); g.fill(); txt(f(p.side), ww + s * 16, h * 0.56, 12); }
      txt(f(p.front), ww - (s || 1) * 16, h * 0.7, 14); age(w, h, 0.7); });
    const pm = at(p.c[0] + p.n[0] * 0.012, p.c[1], p.c[2] + p.n[1] * 0.012, face(p.n)); F.add(new THREE.PlaneGeometry(it.w, it.h), pm.clone().multiply(Mat().makeTranslation(0, 0, 0.004)), WHITE, cellUV(pcell)); I.add(box(it.w + 0.004, it.h + 0.004, 0.014), pm.clone().multiply(Mat().makeTranslation(0, 0, -0.004)), ZINC); });

  // ------------------------------------------------ iron guards round the younger trunks: two bowed half-cages, flat bars and three hoops, on short feet
  const OPENBAR = box(0.022, 1, 0.006); OPENBAR.setIndex([...OPENBAR.index.array].filter((v, i) => i < 12 || i >= 24));      // a length of flat bar: no end faces, the next length stands on it
  const GREEN = lin('#40554a'), RUSTY = lin('#5e4330');
  S.l = 1; L.guards.forEach((t, i) => { const y0 = 0.015, n = 12, yaw = H(i, 41) * 6.28, m = at(t.p[0], y0, t.p[1], yaw), col = (x, y, z) => { const k = Math.min(1, Math.max(0, 1 - y / 0.3) * 0.7 + (H(Math.round(x * 40), Math.round(y * 14) + i) < 0.13 ? 0.7 : 0)); return GREEN.map((v, j) => v * (1 - k) + RUSTY[j] * k); };
    const rad = y => GUARD_R - 0.05 + 0.05 * Math.max(0, (y - 1.05) / 0.5) ** 1.5 + 0.03 * Math.max(0, 1 - y / 0.25);
    for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * 6.283, ys = [0, 0.25, 1.05, 1.32, GUARD_H]; for (let s = 0; s < 4; s++) { const [y1, y2] = [ys[s], ys[s + 1]], r1 = rad(y1), r2 = rad(y2), gm = OPENBAR.clone(); const ps = gm.attributes.position; for (let j = 0; j < ps.count; j++) { const up = ps.getY(j) > 0; ps.setXYZ(j, ps.getX(j), up ? y2 : y1, ps.getZ(j) + (up ? r2 : r1)); } gm.computeVertexNormals(); I.add(gm, m.clone().multiply(Mat().makeRotationY(a)), col); } }
    for (const y of [0.2, 0.85, 1.4]) { const r = rad(y) - 0.004; I.add(cyl(r, r, 0.028, 24, true).translate(0, y, 0), m, col); I.add(cyl(r - 0.006, r - 0.006, 0.028, 24, true).translate(0, y, 0).scale(-1, 1, 1), m, col); for (const s of [-1, 1]) I.add(box(0.03, 0.034, 0.03).translate(s * (r + 0.006), y, 0), m, DARK); }   // hoops, bolted where the halves meet
  });
  S.l = 0;
  // scroll guards at the avenue porches: a cast-iron arc from the wall down to the paving, on a stud
  const stone = new Bag();
  for (const [i, c] of L.corners.entries()) { const [x, z] = c.p;
    if (c.iron) { const yaw = Math.atan2(c.out[0], c.out[1]), m = at(x, c.y, z, yaw), pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8, a = t * Math.PI * 0.5; pts.push(V(0, c.h * Math.cos(a) ** 0.8, -0.09 + 0.24 * Math.sin(a))); }
      I.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.03, 6), m, (X, Y) => { const k = Y < 0.12 ? 0.6 : H(Math.round(Y * 30), i) < 0.2 ? 0.5 : 0; return DARK.map((v, j) => v * 0.8 * (1 - k) + RUSTY[j] * k); }); I.add(new THREE.SphereGeometry(0.05, 8, 6), m.clone().multiply(Mat().makeTranslation(0, 0.05, 0.13)), DARK); I.add(box(0.1, 0.14, 0.02), m.clone().multiply(Mat().makeTranslation(0, c.h - 0.05, -0.095)), DARK); continue; }
    // granite: a stump leaning back on the corner, its face worn by a few centuries of cart hubs
    const gm = new THREE.CylinderGeometry(1, 1, 1, 9, 5).translate(0, 0.5, 0), ps = gm.attributes.position, L1 = Math.hypot(...c.l) || 1, lx = c.l[0] / L1, lz = c.l[1] / L1, hh = c.h * (0.88 + 0.24 * H(i, 51)), rr = c.r * (0.92 + 0.2 * H(i, 52));
    for (let j = 0; j < ps.count; j++) { const X = ps.getX(j), Y = ps.getY(j), Z = ps.getZ(j), rd = Math.hypot(X, Z), a = Math.atan2(Z, X), k = rd * rr * (1 - 0.42 * Y - 0.16 * Y ** 6) * (0.93 + 0.12 * H(Math.round(a * 4), i + Math.round(Y * 5))), hub = 0.03 * Math.exp(-((Y - 0.55) ** 2) / 0.03) * Math.max(0, -(Math.cos(a) * lx + Math.sin(a) * lz)); ps.setXYZ(j, Math.cos(a) * k + lx * (Y * 0.06 + hub), Y * hh - (rd < 0.1 && Y > 0.9 ? -0.02 : 0) - 0.02 * (Y < 0.01 ? 1 : 0), Math.sin(a) * k + lz * (Y * 0.06 + hub)); }
    gm.computeVertexNormals(); const tone = 0.86 + 0.24 * H(i, 53);
    stone.add(gm, at(x, c.y, z), (X, Y) => { const f = Math.max(0, 1 - Y / 0.14), t = tone * (0.72 + 0.28 * Math.min(1, Y / 0.2)); return [t * (1 - 0.18 * f), t * (1 - 0.06 * f), t * (1 - 0.26 * f)]; }, (u, v) => [u * 1.4 + H(i, 5), v * 0.7 + H(i, 6)]); }
  const [sc, s] = canvas(64, 64); s.fillStyle = '#a19c92'; s.fillRect(0, 0, 64, 64); for (let i = 0; i < 1500; i++) { s.fillStyle = ['#948f86', '#aca79c', '#85817a', '#a5988d', '#b2ada2'][Math.floor(H(i, 61) * 5)]; s.fillRect(Math.floor(H(i, 62) * 64), Math.floor(H(i, 63) * 64), 1 + Math.floor(H(i, 64) * 2), 1); } for (let i = 0; i < 9; i++) { s.fillStyle = 'rgba(168,170,120,0.45)'; s.beginPath(); s.arc(H(i, 65) * 64, H(i, 66) * 64, 1 + H(i, 67) * 3, 0, 7); s.fill(); }   // vosges granite, lichen
  const sT = texOf(sc); sT.wrapS = sT.wrapT = THREE.RepeatWrapping;

  // ------------------------------------------------ tree grates: cast in two halves, two rings of radial slots; you see down through the slots (parallax to a bed of soil and leaves 5 cm below)
  const [gc, q] = canvas(1024, 1024), RP = 256 / GRATE_R * 0.985;
  for (let k = 0; k < 4; k++) { const cx = (k % 2) * 512 + 256, cy = Math.floor(k / 2) * 512 + 256, r = (a, c) => H(k * 37 + a, c), sq = k === 3, tau = Math.PI * 2; q.save(); q.beginPath(); q.rect(cx - 256, cy - 256, 512, 512); q.clip(); q.translate(cx, cy);
    q.fillStyle = '#6f6961'; q.beginPath(); q.arc(0, 0, GRATE_R * RP, 0, 7); q.fill();
    q.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 700; i++) { const a = r(i, 1) * tau, d = Math.sqrt(r(i, 2)) * GRATE_R * RP; q.fillStyle = r(i, 3) < 0.36 ? 'rgba(118,74,46,0.2)' : r(i, 3) < 0.66 ? 'rgba(52,48,44,0.22)' : 'rgba(166,162,154,0.22)'; q.beginPath(); q.ellipse(Math.cos(a) * d, Math.sin(a) * d, 2 + r(i, 4) * 13, 2 + r(i, 5) * 7, a, 0, 7); q.fill(); }   // rust, dirt, the polish of feet
    const ring = (m, w, c) => { q.strokeStyle = c; q.lineWidth = w; q.beginPath(); q.arc(0, 0, m * RP, 0, 7); q.stroke(); }; ring(GRATE_R - 0.012, 5, 'rgba(24,22,20,0.9)'); ring(GRATE_R - 0.026, 2, 'rgba(172,166,156,0.5)'); ring(0.545, 2, 'rgba(172,166,156,0.35)');
    q.fillStyle = 'rgba(178,172,160,0.75)'; q.font = 'bold 15px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; const legend = (t, a0) => [...t].forEach((ch, i) => { q.save(); q.rotate(a0 + (i - t.length / 2) * 0.066); q.fillText(ch, 0, -0.545 * RP); q.restore(); }); legend('VILLE DE CENDREVOIR', 0); legend('FONDERIE DE NIEDERBRONN', Math.PI);   // cast in relief between the two rings of slots
    q.globalCompositeOperation = 'destination-out'; q.fillStyle = q.strokeStyle = '#000'; q.lineCap = 'round'; const slots = (n, r0, r1, w, off, tw) => { q.lineWidth = w; for (let i = 0; i < n; i++) { const a = (i + off) / n * tau; if (Math.abs(Math.sin(a)) < 0.035) continue; q.beginPath(); q.moveTo(Math.cos(a) * r0 * RP, Math.sin(a) * r0 * RP); q.lineTo(Math.cos(a + tw) * r1 * RP, Math.sin(a + tw) * r1 * RP); q.stroke(); } };
    if (sq) { slots(32, 0.4, 0.5, 11, 0.5, 0.16); slots(44, 0.595, 0.7, 11, 0.5, -0.12); } else { slots(32, 0.385, 0.5, 11, 0.5, 0); slots(48, 0.595, 0.705, 11, 0.5, 0); }
    q.beginPath(); q.arc(0, 0, 0.325 * RP, 0, 7); q.fill(); q.lineWidth = 2; q.beginPath(); q.moveTo(-256, 0); q.lineTo(256, 0); q.stroke();                                            // the trunk's hole; the joint
    if (k === 1) { q.lineWidth = 11; q.beginPath(); q.arc(0, 0, 0.45 * RP, 1.0, 1.24); q.stroke(); }                                                                       // one casting has lost a bar
    q.globalCompositeOperation = 'source-over'; for (const [sx, d] of [[-1, 0.36], [1, 0.36], [-1, 0.72], [1, 0.72]]) for (const sy of [-1, 1]) { q.fillStyle = '#2a2724'; q.beginPath(); q.arc(sx * d * RP, sy * 9, 4, 0, 7); q.fill(); q.fillStyle = '#8b857b'; q.beginPath(); q.arc(sx * d * RP - 0.7, sy * 9 - 0.7, 2.3, 0, 7); q.fill(); }   // the bolts that hold the halves
    ring(0.332, 3, 'rgba(150,144,134,0.5)');
    for (let i = 0; i < 16; i++) { const a = r(i, 81) * tau, d = (0.38 + r(i, 82) * 0.33) * RP; q.save(); q.translate(Math.cos(a) * d, Math.sin(a) * d); q.rotate(a + (r(i, 83) < 0.6 ? 0 : 1.2)); q.fillStyle = ['#a8792e', '#8e5a28', '#b8963e', '#74502c', '#8a8238'][Math.floor(r(i, 84) * 5)]; const l = 9 + r(i, 85) * 9; q.beginPath(); q.moveTo(-l, 0); q.quadraticCurveTo(0, -l * 0.55, l, 0); q.quadraticCurveTo(0, l * 0.5, -l, 0); q.fill(); q.strokeStyle = 'rgba(60,38,20,0.5)'; q.lineWidth = 1; q.beginPath(); q.moveTo(-l, 0); q.lineTo(l, 0); q.stroke(); q.restore(); }   // leaves caught standing in the slots
    q.restore(); }
  const [ec, e] = canvas(256, 256); e.fillStyle = '#2b241c'; e.fillRect(0, 0, 256, 256); const wrap = (x, y, f) => { for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { e.save(); e.translate(x + dx, y + dy); f(); e.restore(); } };
  for (let i = 0; i < 900; i++) { e.fillStyle = ['#3a3126', '#1e1914', '#4a3f31', '#57503f'][Math.floor(H(i, 71) * 4)]; const s2 = 2 + H(i, 74) * 5; e.fillRect(H(i, 72) * 256, H(i, 73) * 256, s2, s2 * 0.8); }
  for (let i = 0; i < 46; i++) { const l = 9 + H(i, 78) * 10; wrap(H(i, 75) * 256, H(i, 76) * 256, () => { e.rotate(H(i, 77) * 6.28); e.fillStyle = ['#7a5426', '#8f6d2c', '#5c3f22', '#6b6230'][i % 4]; e.beginPath(); e.moveTo(-l, 0); e.quadraticCurveTo(0, -l * 0.6, l, 0); e.quadraticCurveTo(0, l * 0.5, -l, 0); e.fill(); }); }
  for (let i = 0; i < 9; i++) wrap(H(i, 91) * 256, H(i, 92) * 256, () => { e.rotate(H(i, 93) * 6.28); e.fillStyle = '#b9b2a0'; e.fillRect(0, 0, 9, 2.6); e.fillStyle = '#a5773f'; e.fillRect(-4, 0, 4, 2.6); });                    // cigarette ends
  const gT = texOf(gc, false), eT = texOf(ec, false); eT.wrapS = eT.wrapT = THREE.RepeatWrapping;
  const grateM = new THREE.MeshLambertMaterial({ map: gT, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -3 }); grateM.defines = { SN_GND: '0.35' };        // trodden and swept with the paving round it
  // local frame per vertex: aL = the point on the grate (m), aC = its cell; the grates only turn about y, so aT = that turn takes the view into it
  grateM.onBeforeCompile = sh => { sh.uniforms.uBed = { value: eT };
    sh.vertexShader = 'attribute vec4 aL; attribute vec2 aT; varying vec4 vL; varying vec2 vT; varying vec3 vGW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aL; vT = aT; vGW = position;');
    sh.fragmentShader = 'uniform sampler2D uBed; varying vec4 vL; varying vec2 vT; varying vec3 vGW;\n' + sh.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nvec4 iron(vec2 p) { return texture2D(map, vL.zw + vec2(p.x, -p.y) * ' + (0.5 / 512 * RP).toFixed(6) + '); }\n').replace('#include <map_fragment>', `
      { vec3 v = normalize(cameraPosition - vGW); vec2 d = vec2(v.x * vT.x - v.z * vT.y, v.x * vT.y + v.z * vT.x) / max(v.y, 0.18);
        vec4 a = iron(vL.xy), w1 = iron(vL.xy - d * 0.012), w2 = iron(vL.xy - d * 0.024); vec2 b = vL.xy - d * 0.05;
        float side = max(w1.a, w2.a) * (1.0 - a.a), lip = length(b) < 0.33 ? 0.85 : 0.4;
        vec3 bed = texture2D(uBed, b * 1.25 + vL.zw * 7.0).rgb * lip; bed = mix(bed, vec3(0.012, 0.01, 0.009), side * 0.85);
        diffuseColor.rgb *= mix(bed, a.rgb / max(a.a, 0.2), smoothstep(0.35, 0.65, a.a)); }`); };
  grateM.customProgramCacheKey = () => 'treegrate1';
  // the canvas is premultiplied on upload by default off; the slots' colour does not matter (alpha is the mask)
  { const pos = [], nor = [], uv = [], col = [], aL = [], aT = [], N = 28;
    L.grates.forEach((t, i) => { const yaw = H(i, 101) * 6.28, c = Math.cos(yaw), sn = Math.sin(yaw), k = t.p[1] < -40 ? 3 : Math.floor(H(i, 102) * 3), cu = (k % 2) * 0.5 + 0.25, cv = 1 - (Math.floor(k / 2) * 0.5 + 0.25), tn = 0.86 + 0.24 * H(i, 103), rs = H(i, 104) * 0.1;
      const put = (r, a, y) => { const lx = Math.cos(a) * r, lz = Math.sin(a) * r; pos.push(t.p[0] + lx * c + lz * sn, y, t.p[1] - lx * sn + lz * c); nor.push(0, 1, 0); uv.push(0, 0); col.push(tn + rs, tn, tn - rs); aL.push(lx, lz, cu, cv); aT.push(c, sn); };
      for (let j = 0; j < N; j++) { const a0 = j / N * 6.2832, a1 = (j + 1) / N * 6.2832; for (const [r, a] of [[0.12, a0], [GRATE_R, a1], [GRATE_R, a0], [0.12, a0], [0.12, a1], [GRATE_R, a1]]) put(r, a, 0.012); } });
    const gg = new THREE.BufferGeometry(); for (const [n, a, sz] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['aL', aL, 4], ['aT', aT, 2]]) gg.setAttribute(n, new THREE.Float32BufferAttribute(a, sz));
    const m = new THREE.Mesh(gg, grateM); m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); }

  // ------------------------------------------------ the limes' pits: a frame of granite setts round trodden gravel, roots, moss and leaves; the soil rises to the trunk
  const [lc, l] = canvas(512, 512);
  for (let k = 0; k < 4; k++) { const X = (k % 2) * 256, Y = Math.floor(k / 2) * 256, r = (a, c) => H(k * 41 + a, c); l.save(); l.beginPath(); l.rect(X, Y, 256, 256); l.clip(); l.translate(X, Y); l.fillStyle = '#6a6252'; l.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) { l.fillStyle = ['#7d7462', '#554e41', '#8d8573', '#4a4336', '#9a927f'][Math.floor(r(i, 1) * 5)]; const s2 = 1 + r(i, 4) * 3.5; l.fillRect(r(i, 2) * 256, r(i, 3) * 256, s2, s2 * 0.8); }
    for (let i = 0; i < 5; i++) { const a = r(i, 5) * 6.28; l.strokeStyle = 'rgba(74,58,42,0.8)'; l.lineWidth = 9 - r(i, 6) * 4; l.lineCap = 'round'; l.beginPath(); l.moveTo(128 + Math.cos(a) * 34, 128 + Math.sin(a) * 34); l.quadraticCurveTo(128 + Math.cos(a + 0.3) * 60, 128 + Math.sin(a + 0.3) * 60, 128 + Math.cos(a) * (76 + r(i, 7) * 16), 128 + Math.sin(a) * (76 + r(i, 7) * 16)); l.stroke(); }   // surface roots
    for (let i = 0; i < 90; i++) { const s0 = Math.floor(r(i, 8) * 4), t = 30 + r(i, 9) * 196, o = 27 + r(i, 10) ** 2 * 34, p = [[t, o], [256 - o, t], [t, 256 - o], [o, t]][s0]; l.fillStyle = `rgba(${70 + r(i, 11) * 34},${92 + r(i, 12) * 26},48,0.6)`; l.beginPath(); l.arc(p[0], p[1], 1.5 + r(i, 13) * 4, 0, 7); l.fill(); }          // moss creeping in from the frame
    l.fillStyle = '#35383b'; for (const f of [[0, 0, 256, 27], [0, 229, 256, 27], [0, 0, 27, 256], [229, 0, 27, 256]]) l.fillRect(...f);
    for (let s0 = 0; s0 < 4; s0++) for (let i = 0; i < 9; i++) { const t = i * 25.6 + 1.5, w = 22.6 + (r(i, s0 + 20) - 0.5) * 3, g0 = 118 + r(i, s0 + 30) * 44, p = [[t, 1.5, w, 23], [231, t, 23, w], [256 - t - w, 231, w, 23], [1.5, 256 - t - w, 23, w]][s0]; l.fillStyle = `rgb(${g0},${g0 - 3},${g0 - 9})`; l.beginPath(); l.roundRect(...p, 4); l.fill(); l.fillStyle = 'rgba(255,255,255,0.1)'; l.fillRect(p[0] + 3, p[1] + 2, p[2] - 7, 3); l.fillStyle = 'rgba(30,30,30,0.16)'; l.fillRect(p[0] + 2, p[1] + p[3] - 5, p[2] - 4, 4); for (let j = 0; j < 9; j++) { l.fillStyle = 'rgba(40,40,38,0.25)'; l.fillRect(p[0] + r(j, i + 40) * (p[2] - 3), p[1] + r(j, i + 50) * (p[3] - 3), 2, 2); } }
    for (let i = 0; i < 26; i++) { l.save(); l.translate(20 + r(i, 60) * 216, 20 + r(i, 61) * 216); l.rotate(r(i, 62) * 6.28); l.fillStyle = ['#b08a34', '#96702c', '#c0a048', '#7c5a2c'][i % 4]; const s2 = 6 + r(i, 63) * 6; l.beginPath(); l.moveTo(-s2, 0); l.bezierCurveTo(-s2 * 0.5, -s2, s2 * 0.7, -s2 * 0.7, s2, 0); l.bezierCurveTo(s2 * 0.7, s2 * 0.7, -s2 * 0.5, s2, -s2, 0); l.fill(); l.restore(); }   // heart-shaped lime leaves
    l.restore(); }
  const PB = new Bag();
  L.pits.forEach((t, i) => { const k = i % 4, turn = Math.floor(H(i, 111) * 4) * Math.PI / 2, gm = new THREE.PlaneGeometry(PIT * 2, PIT * 2, 8, 8).rotateX(-Math.PI / 2), ps = gm.attributes.position; for (let j = 0; j < ps.count; j++) { const X = ps.getX(j), Z = ps.getZ(j), d = Math.max(Math.abs(X), Math.abs(Z)), r = Math.hypot(X, Z); ps.setY(j, d > 0.4 ? 0.012 : 0.004 + 0.05 * Math.max(0, 1 - r / 0.42) + 0.008 * H(j, i)); } gm.computeVertexNormals();
    const tn = 0.88 + 0.2 * H(i, 112); PB.add(gm, at(t.p[0], 0, t.p[1], turn), [tn, tn, tn], (u, v) => [(k % 2) * 0.5 + 0.002 + u * 0.496, 0.5 - Math.floor(k / 2) * 0.5 + 0.002 + v * 0.496]); });

  // ------------------------------------------------ the meshes
  const aT2 = texOf(ac), det = (m, ch, per, amt) => addDetail(THREE, m, ch, per, amt), lam = o => new THREE.MeshLambertMaterial({ vertexColors: true, ...o }), flat = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 };
  F.mesh(lam({ map: aT2 }), true); D.mesh(wets(lam({ map: aT2, ...flat }), 0.42, true), false); stone.mesh(wets(lam({ map: sT }))); PB.mesh(lam({ map: texOf(lc), ...flat }), false); const squares = S.mesh(det(lam({ map: texOf(pc) }), 1, 3, 0.42));
  const tris = F.tris + S.tris + D.tris + stone.tris + PB.tris + L.grates.length * 56;
  return { list: L, tris: Math.round(tris), squares, atlas: ac, atlasUsed: ay };
}
