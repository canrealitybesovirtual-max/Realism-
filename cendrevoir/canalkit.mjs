// Cendrevoir: what finishes the canal's stone and its boats. Dressed granite along every water's edge (coping slabs, each its
// own length and tone, a worn arris), stone voussoirs round the bridges' brick arches, a cordon under the parapets, quoins and
// coping round the lock, iron ladders up the walls, the lock's level boards, a board behind each lifebuoy, the boats' names,
// and their ensigns on the town's one wind. Static parts are one mesh per 60 m of canal.
import { WINDGLSL } from './wind.mjs';
import { wets } from './wet.mjs';
export function makeCanalKit(THREE, scene, P, { BOATS, CRUISE, uW, shade = m => m, noSnow = f => f() }) {
  const C = P.CANAL, yW = C.yWharf, H = (a, b = 0) => { const h = Math.sin(a * 91.7 + b * 47.3 + 3.1) * 43758.5453; return h - Math.floor(h); };
  const [wx0, wx1] = C.wharfX, lx1 = C.gates[1][0], LK = C.lock, lav = P.FEATURES.find(f => f.kind === 'lavoir');
  // ------------------------------------------------ stone: bush-hammered granite, light enough for each slab's own tone
  const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d'), im = g.createImageData(32, 32);
  for (let i = 0; i < 1024; i++) { const v = 214 + H(i, 1) * 24 - (H(i, 2) < 0.1 ? 26 : 0); im.data.set([v, v * 0.985, v * 0.95, 255], i * 4); } g.putImageData(im, 0, 0);
  const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.NearestFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.anisotropy = 4;
  const stoneM = shade(wets(new THREE.MeshLambertMaterial({ map: tx, vertexColors: true }), 0.45)), ironM = shade(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const bags = new Map(), bag = (k, x) => { const key = k + Math.floor((x + 120) / 60); let b = bags.get(key); if (!b) bags.set(key, b = { k, p: [], n: [], c: [], u: [] }); return b; };
  const quad = (k, a, b, c, d, n, col) => { const B = bag(k, a[0]), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];   // wound to face n
    const f = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2] > 0;
    for (const v of f ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) { B.p.push(...v); B.n.push(...n); B.c.push(...col); B.u.push(...(Math.abs(n[1]) > 0.6 ? [v[0], v[2]] : Math.abs(n[0]) > 0.6 ? [v[2], v[1]] : [v[0], v[1]]).map(q => q * 1.7)); } };
  const box = (k, x0, y0, z0, x1, y1, z1, col, skip = '') => {
    const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    for (const [a, b, c, d, n, f] of [[0, 1, 2, 3, [0, 0, -1], 'n'], [4, 5, 6, 7, [0, 0, 1], 's'], [0, 3, 7, 4, [-1, 0, 0], 'w'], [1, 2, 6, 5, [1, 0, 0], 'e'], [3, 2, 6, 7, [0, 1, 0], 't'], [0, 1, 5, 4, [0, -1, 0], 'b']]) if (!skip.includes(f)) quad(k, v[a], v[b], v[c], v[d], n, col); };
  const tone = (i, base = [0.5, 0.485, 0.45]) => { const t = 0.84 + 0.3 * H(i, 5), w = (H(i, 6) - 0.5) * 0.05; return [base[0] * t + w, base[1] * t, base[2] * t - w]; };
  const J = 0.012;                                             // a joint
  // coping along z = sd * z0 from x0 to x1: top at y, `back` wide, `deep` down the face, the arris taken off
  let id = 0;
  function coping(x0, x1, sd, z0, back, y, deep) {
    const ch = 0.02, zf = z0 - 0.012;
    quad('stone', [x0, y - 0.012, sd * z0], [x1, y - 0.012, sd * z0], [x1, y - 0.012, sd * (z0 + back)], [x0, y - 0.012, sd * (z0 + back)], [0, 1, 0], [0.09, 0.088, 0.08]);   // the joints' bed
    for (let x = x0, n = 0; x < x1 - 1e-4; n++) { id++; let l = 0.85 + 0.55 * H(id, 7); if (x1 - x - l < 0.5) l = x1 - x; const a = x + J / 2, b = x + l - J / 2, c = tone(id), d = c.map(v => v * 0.86); x += l;
      quad('stone', [a, y, sd * (zf + ch)], [b, y, sd * (zf + ch)], [b, y, sd * (z0 + back)], [a, y, sd * (z0 + back)], [0, 1, 0], c);
      quad('stone', [a, y - ch, sd * zf], [b, y - ch, sd * zf], [b, y, sd * (zf + ch)], [a, y, sd * (zf + ch)], [0, 0.707, -sd * 0.707], c.map(v => v * 1.12));
      quad('stone', [a, y - deep, sd * zf], [b, y - deep, sd * zf], [b, y - ch, sd * zf], [a, y - ch, sd * zf], [0, 0, -sd], d); }
  }
  for (const s of [-1, 1]) {
    coping(wx0, wx1, s, C.water, 0.42, yW, 0.26);
    coping(wx1, lx1, s, C.water, 0.34, 0.012, 0.3);
    for (let z = C.water, k = 0; z < C.wharf; k++) { const l = Math.min(0.9, C.wharf - z), c = tone(700 + k + s * 9); const a = Math.min(s * (z + J / 2), s * (z + l - J / 2)), b = Math.max(s * (z + J / 2), s * (z + l - J / 2)); z += l;   // the lock's end wall over the wharf
      box('stone', wx1 - 0.015, -0.28, a, wx1 + 0.3, 0.012, b, c, 'eb'); }
    for (const x of [LK.x0, LK.x1]) for (let y = C.yBed, k = 0; y < -0.3; k++) { const h = Math.min(0.42, -0.3 - y), w = k % 2 ? 0.62 : 0.44, c = tone(800 + k + x + s * 31, [0.4, 0.39, 0.36]); y += h; box('stone', x - 0.12, y - h + J, Math.min(s * (C.water - 0.012), s * C.water), x + w, y, Math.max(s * (C.water - 0.012), s * C.water), c, s > 0 ? 's' : 'n'); }   // quoins at the gates
    // the cordon: a stone course between the brick and the parapet, broken by the bridges, the stair landings and the lavoir
    const gaps = [...P.BRIDGES.map(b => [b.x - b.w / 2, b.x + b.w / 2]), ...P.STAIRS.filter(t => t.side === s).map(t => [t.xs - P.STAIR.w, t.xs]), ...(lav && lav.side === s ? [[lav.x - lav.w / 2 - 0.4, lav.x + lav.w / 2 + 0.4]] : []), [wx1, 1e9]].sort((a, b) => a[0] - b[0]);
    let x = wx0; for (const [g0, g1] of gaps) { while (x < g0 - 0.02) { id++; const l = Math.min(1.1 + 0.5 * H(id, 8), g0 - x), c = tone(id, [0.46, 0.44, 0.4]), z = s * C.wharf, zf = s * (C.wharf - 0.045), a = x + J / 2, b = x + l - J / 2; x += l;
      quad('stone', [a, -0.12, zf], [b, -0.12, zf], [b, 0, zf], [a, 0, zf], [0, 0, -s], c); quad('stone', [a, 0, zf], [b, 0, zf], [b, 0, z], [a, 0, z], [0, 0.3, -s * 0.954], c.map(v => v * 0.45));   // (grimy; lit from the canal's side: the street lamps behind the parapet have no shadows)
      quad('stone', [a, -0.16, z], [b, -0.16, z], [b, -0.12, zf], [a, -0.12, zf], [0, -0.8, -s * 0.6], c.map(v => v * 0.6)); } x = Math.max(x, g1); }
  }
  // capstones on the parapets: granite slabs 10 cm thick, a hair proud of the wall under them, the arrises taken off; over the bridges they follow the hump
  const T = C.parapetT / 2, cap = (len, at, key) => { const G = [[-T - 0.006, -0.1], [-T - 0.006, -0.016], [-T + 0.012, 0], [T - 0.012, 0], [T + 0.006, -0.016], [T + 0.006, -0.1]];   // the section: across, up
    const face = (t0, t1, u, v, c) => { const a = at(t0, ...u), b = at(t1, ...u), d = at(t1, ...v), e = at(t0, ...v), p = b.map((q, k) => q - a[k]), r = e.map((q, k) => q - a[k]), n = [p[1] * r[2] - p[2] * r[1], p[2] * r[0] - p[0] * r[2], p[0] * r[1] - p[1] * r[0]], m = at((t0 + t1) / 2, 0, -0.05), sg = n[0] * (a[0] - m[0]) + n[1] * (a[1] - m[1]) + n[2] * (a[2] - m[2]) < 0 ? -1 : 1, h = Math.hypot(...n) * sg; quad('stone', a, b, d, e, n.map(q => q / h), c); };
    face(0, len, [-T, -0.012], [T, -0.012], [0.09, 0.088, 0.08]);
    for (let t = 0, k = 0; t < len - 1e-4; k++) { let l = 0.95 + 0.5 * H(k + key, 11); if (len - t - l < 0.6) l = len - t; const a = t + J / 2, b = t + l - J / 2, c = tone(k * 1.7 + key, [0.53, 0.505, 0.455]); t += l;
      for (let i = 0; i < 5; i++) face(a, b, G[i], G[i + 1], i === 2 ? c : i === 1 || i === 3 ? c.map(v => v * 1.1) : c.map(v => v * 0.9));
      for (const e of [a, b]) if (e < J || e > len - J) quad('stone', at(e, -T, -0.1), at(e, T, -0.1), at(e, T, -0.006), at(e, -T, -0.006), at(e === a ? 0 : 1, 0, 0).map((v, q) => (e === a ? -1 : 1) * Math.abs(at(1, 0, 0)[q] - at(0, 0, 0)[q])), c.map(v => v * 0.88)); } };
  for (const s of [-1, 1]) P.parapetRuns(s).forEach(([x0, x1], i) => cap(x1 - x0, (t, u, y) => [x0 + t, C.parapetH + y, s * (C.wharf + T) + u], 100 * i + 37 * s));
  { const h = P.BRIDGE.hump, Z = C.wharf + C.parapetT; for (const b of P.BRIDGES) for (const sx of [-1, 1]) cap(2 * Z, (t, u, y) => { const z = t - Z; return [b.x + sx * (b.w / 2 - T) + u, 0.95 + h * Math.cos(Math.PI * Math.min(C.wharf, Math.abs(z)) / (2 * C.wharf)) ** 2 + y, z]; }, b.x * 3 + sx * 51); }
  // ------------------------------------------------ the bridges: voussoirs round the arches (build.mjs shapes), a cordon under the parapet
  const BR = P.BRIDGE, zp = C.water - BR.pier, rise = BR.waterCrown - BR.waterSpring, R = (zp * zp + rise * rise) / (2 * rise), cy = BR.waterCrown - R, aw = Math.asin(zp / R), deckY = z => BR.hump * Math.cos(Math.PI * z / (2 * C.wharf)) ** 2;
  const ring = (xf, sx, cz, cy, r, th, a0, a1, n, key) => { for (let k = 0; k < n; k++) {
    const q = J / r / 2, a = a0 + (a1 - a0) * k / n + q, b = a0 + (a1 - a0) * (k + 1) / n - q, mid = k === (n - 1) / 2, o = xf + sx * (mid && key ? 0.06 : 0.03), ro = r + th * (mid && key ? 1.18 : k % 2 ? 1 : 0.9), c = tone(k + xf * 3 + cz * 7, [0.47, 0.43, 0.38]);
    const at = (rr, t, x) => [x, cy + rr * Math.sin(t), Math.max(-C.wharf + 0.005, Math.min(C.wharf - 0.005, cz + rr * Math.cos(t)))], m = (a + b) / 2;
    quad('stone', at(r, a, o), at(ro, a, o), at(ro, b, o), at(r, b, o), [sx, 0, 0], c); quad('stone', at(r, a, xf), at(r, b, xf), at(r, b, o), at(r, a, o), [0, -Math.sin(m), -Math.cos(m)], c.map(v => v * 0.7)); quad('stone', at(ro, a, xf), at(ro, b, xf), at(ro, b, o), at(ro, a, o), [0, Math.sin(m), Math.cos(m)], c); } };
  for (const b of P.BRIDGES) for (const sx of [-1, 1]) { const xf = b.x + sx * b.w / 2;
    ring(xf, sx, 0, cy, R - 0.004, 0.42, Math.PI / 2 - aw, Math.PI / 2 + aw, 27, true);
    for (const s of [-1, 1]) ring(xf, sx, s * (C.wharf + C.water) / 2, -0.4 - BR.wharfArchR, (C.wharf - C.water) / 2 - 0.004, 0.27, 0, Math.PI, 17, false);
    for (let k = 0; k < 14; k++) { const z0 = -C.wharf + 2 * C.wharf * k / 14 + J / 2, z1 = -C.wharf + 2 * C.wharf * (k + 1) / 14 - J / 2, y0 = deckY(z0), y1 = deckY(z1), o = xf + sx * 0.045, c = tone(k + xf, [0.46, 0.44, 0.4]);
      quad('stone', [o, y0 - 0.12, z0], [o, y0, z0], [o, y1, z1], [o, y1 - 0.12, z1], [sx, 0, 0], c); quad('stone', [o, y0, z0], [xf, y0, z0], [xf, y1, z1], [o, y1, z1], [0, 1, 0], c); quad('stone', [xf, y0 - 0.15, z0], [o, y0 - 0.12, z0], [o, y1 - 0.12, z1], [xf, y1 - 0.15, z1], [0, -1, 0], c.map(v => v * 0.6)); } }
  // ------------------------------------------------ ladders out of the water (galvanised, dulled), the lock's level boards, lifebuoy boards
  const zinc = [0.3, 0.31, 0.31], ladder = (x, s, top, bot) => { const z = s * (C.water - 0.075), T = 0.016;
    for (const d of [-0.2, 0.2]) { box('iron', x + d - 0.02, bot, z - T, x + d + 0.02, top - 0.06, z + T, zinc); for (let y = top - 0.35; y > bot; y -= 1.4) box('iron', x + d - 0.015, y, Math.min(z, s * C.water), x + d + 0.015, y + 0.03, Math.max(z, s * C.water), zinc); }
    for (let y = top - 0.16; y > bot; y -= 0.28) box('iron', x - 0.2, y - 0.014, z - 0.014, x + 0.2, y + 0.014, z + 0.014, zinc.map(v => v * 0.9)); };
  for (const [x, s] of [[-64, -1], [-14, -1], [58, -1], [-90, 1], [-14, 1], [60, 1]]) ladder(x, s, yW, C.yWater - 0.9);
  ladder(105, -1, 0, C.yWaterLow - 0.8); ladder(103, 1, 0, C.yWaterLow - 0.8);
  // one canvas for everything painted or lettered: the level board, the buoy board, the names
  const lc = document.createElement('canvas'); lc.width = 512; lc.height = 256; const l = lc.getContext('2d'); l.textAlign = 'center'; l.textBaseline = 'middle';
  l.fillStyle = '#d9d7cc'; l.fillRect(0, 0, 32, 256); l.fillStyle = '#1c1c1c'; for (let k = 0; k < 32; k++) { if (k % 2) l.fillRect(k % 10 < 5 ? 0 : 0, k * 8, k % 5 ? 11 : 18, 8); } l.font = 'bold 15px sans-serif'; for (let k = 0; k < 6; k++) l.fillText(String(30 - k * 5), 22, 20 + k * 40);   // decimetres
  l.fillStyle = '#d8d6cd'; l.fillRect(40, 0, 128, 150); l.fillStyle = '#a8241f'; l.fillRect(40, 0, 128, 26); l.fillStyle = '#efece2'; l.font = 'bold 15px sans-serif'; l.fillText('BOUÉE', 104, 14); l.fillStyle = '#333'; l.font = 'bold 9px sans-serif'; l.fillText('NOYADE : APPELEZ LE 112', 104, 141); l.strokeStyle = '#8d8b82'; l.strokeRect(41, 1, 126, 148);
  const word = (t, y, h, col, f = 'bold') => { l.fillStyle = col; l.font = `${f} ${h}px Georgia, serif`; l.fillText(t, 340, y, 330); };
  for (const [y, h, c] of [[0, 44, '#13231a'], [44, 44, '#bfc0bb'], [88, 44, '#c9c8c0'], [132, 44, '#28475f'], [176, 44, '#33492f']]) { l.fillStyle = c; l.fillRect(175, y, 330, h); }
  word('MARIE-LOUISE', 22, 40, '#e6dcbc'); word('VAL D’ILL', 66, 40, '#1f3f78', 'italic bold'); word('N° 1', 110, 40, '#22384a'); word('N° 2', 154, 40, '#ece6d2'); word('N° 3', 198, 40, '#ece6d2'); word('STRASBOURG', 236, 30, '#e6dcbc');
  const lt = new THREE.CanvasTexture(lc); lt.colorSpace = THREE.SRGBColorSpace; lt.magFilter = THREE.NearestFilter; lt.minFilter = THREE.LinearMipmapLinearFilter; lt.anisotropy = 4;
  const signM = shade(new THREE.MeshLambertMaterial({ map: lt, alphaTest: 0.45 }));
  const card = (list) => { const p = [], n = [], u = []; for (const [c, e, w, h, nn, r] of list) { const at = (a, b) => [c[0] + e[0] * w * a / 2, c[1] + h * b / 2, c[2] + e[2] * w * a / 2], [u0, v0, u1, v1] = r; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { p.push(...at(a, b)); n.push(...nn); u.push((a < 0 ? u0 : u1) / 512, 1 - (b < 0 ? v1 : v0) / 256); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return q; };
  const flat = [], face = s => [-s, 0, 0];                      // to the reader's right when the wall on side s is faced
  for (const [x, s, top] of [[97.1, -1, C.yWater + 0.72], [100.4, 1, -1.9], [111.3, -1, C.yWaterLow + 1.2]]) flat.push([[x, top - 1.28, s * (C.water - 0.02)], face(s), 0.24, 2.56, [0, 0, -s], [0, 0, 32, 256]]);
  for (const q of P.PROPS.filter(q => q.m === 'lifebuoy')) { const s = Math.sign(q.p[1]); flat.push([[q.p[0], q.y + 0.02, s * (C.wharf - 0.022)], face(s), 0.86, 1.0, [0, 0, -s], [40, 0, 168, 150]]); box('iron', q.p[0] - 0.43, q.y - 0.48, Math.min(s * (C.wharf - 0.02), s * C.wharf), q.p[0] + 0.43, q.y + 0.52, Math.max(s * (C.wharf - 0.02), s * C.wharf), [0.42, 0.41, 0.38], s > 0 ? 'ns' : 'ns'); }
  const signs = new THREE.Mesh(card(flat), signM); signs.receiveShadow = true; scene.add(signs);
  for (const b of bags.values()) { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); const m = new THREE.Mesh(q, b.k === 'stone' ? stoneM : ironM); m.castShadow = false; m.receiveShadow = true; m.name = 'canal ' + b.k; scene.add(m); }
  // ------------------------------------------------ the boats: names, ensigns
  const uT = { fr: ['#1f3f86', '#e8e6de', '#b8302c'] }, fc = document.createElement('canvas'); fc.width = 48; fc.height = 32; { const f = fc.getContext('2d'); uT.fr.forEach((c, i) => { f.fillStyle = c; f.fillRect(i * 16, 0, 16, 32); }); }
  const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.magFilter = THREE.NearestFilter;
  // the cloth hangs from its staff on the moving hull and blows in the town's wind: bent in world axes, turned back into the hull's own
  const clothM = new THREE.MeshLambertMaterial({ map: ft, color: 0xd8d8d8, side: THREE.DoubleSide });
  clothM.onBeforeCompile = s => { s.uniforms.uW = uW; s.uniforms.uWind = uW.rec.uWind; s.uniforms.uWi = uW.rec.uWi; s.uniforms.uWP = uW.phase;
    s.vertexShader = WINDGLSL + `uniform vec4 uW; uniform float uWP; vec3 enN; vec3 ensign(vec3 q, vec2 at) { float u = uv.x, L = q.x, t = uW.x, w = max(windAt(at).y, 0.0), g = 1.4 * w / (w + 2.6), dr = mix(1.3, 0.12, smoothstep(0.1, 1.0, g));
      vec2 d = normalize(uW.yz + vec2(sin(t * 0.23), cos(t * 0.19)) * 0.2); vec3 fl = vec3(d.x * cos(dr), -sin(dr), d.y * cos(dr)), sd = vec3(-d.y, 0.0, d.x); float a = (0.025 + 0.06 * g) * u, k = 9.0, h = k * L - uWP * 1.3 + at.x;
      enN = normalize(sd - fl * a * k * cos(h)); return fl * L + sd * a * sin(h) + vec3(0.0, q.y * cos(dr * 0.3), 0.0); }\n` + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'mat3 mR = mat3(modelMatrix); vec3 enO = ensign(position, modelMatrix[3].xz) * mR; vec3 objectNormal = enN * mR;').replace('#include <begin_vertex>', 'vec3 transformed = enO;'); };
  clothM.customProgramCacheKey = () => 'ensign1';
  const dress = b => { const e = b.ensign, B = b.B; if (e) { const m = new THREE.Mesh(new THREE.PlaneGeometry(e[3], e[3] * 0.66, 12, 5).translate(e[3] / 2, -e[3] * 0.33, 0), clothM); m.position.set(e[0], e[1], e[2]); m.frustumCulled = false; m.name = 'ensign'; b.g.add(m); }
    const L = B.len, W = B.beam / 2, F = b.F, two = (x, y, z, w, h, r) => [[[x, y, z], [1, 0, 0], w, h, [0, 0, 1], r], [[x, y, -z], [-1, 0, 0], w, h, [0, 0, -1], r]], aft = (y, w, h, r) => [[-L / 2 - 0.006, y, 0], [0, 0, -1], w, h, [-1, 0, 0], r];
    const list = B.kind === 'barge' ? two(-L * 0.315, F + 1.005, (W - 0.08) * 0.86 + 0.014, 1.9, 0.26, [175, 0, 505, 44]) : B.kind === 'cruiser' ? two(L * 0.12, F + 0.27, W - 0.3 + 0.012, 1.1, 0.16, [220, 44, 460, 88]) : B.kind === 'row' ? [aft(F * 0.62, 0.36, 0.13, [280, 88 + 44 * (B.n - 1), 400, 132 + 44 * (B.n - 1)])] : [];
    if (list.length) { const m = new THREE.Mesh(card(list), signM); m.name = 'boat name'; b.g.add(m); } };
  noSnow(() => { for (const b of BOATS.list) dress(b); });
  return { bags, tris: [...bags.values()].reduce((s, b) => s + b.p.length / 9, 0), CRUISE };
}
