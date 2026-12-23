// Cendrevoir: what stands on the squares and the Belvedere that has no kit of its own: the terrace's viewing table and
// coin telescope, the bandstand's lantern, the firs' boughs, and the parts of a market stall (cloths that hang in folds,
// slatted crates, chalked price slates, cheeses). Everything static is merged; clutter.mjs places the stalls.
const h1 = (a, b) => { const x = Math.sin(a * 91.17 + b * 47.31 + 3.7) * 43758.5453; return x - Math.floor(x); };
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const texOf = (THREE, c, near = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (near) t.magFilter = THREE.NearestFilter; t.anisotropy = 4; return t; };
export function paint(THREE, g, c, k = 1) { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c).multiplyScalar(k); for (let i = 0; i < n; i++) a.set([q.r, q.g, q.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }

// cut stone without joints: a fine speckle with a few darker crystals and lichen, 64 px = 2 m, near white (the colour comes from the piece)
export function grainTex(THREE) { return texOf(THREE, canvas(64, 64, g => { const d = g.createImageData(64, 64);
  for (let i = 0; i < 4096; i++) { const x = i % 64, y = i >> 6, big = h1(x >> 3, y >> 3), v = (226 + 20 * h1(x, y) - (h1(y, x + 9) > 0.93 ? 16 : 0) - 12 * big) * (h1(x >> 1, (y >> 1) + 70) > 0.975 ? 0.93 : 1); d.data.set([v, v * 0.985, v * 0.955, 255], i * 4); }
  g.putImageData(d, 0, 0); })); }
// a bed of small white marble pebbles
export function pebbleTex(THREE) { return texOf(THREE, canvas(64, 64, g => { g.fillStyle = '#8f8b82'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 620; i++) { const v = 176 + Math.floor(h1(i, 1) * 66); g.fillStyle = `rgb(${v},${v - 3},${v - 10})`; const x = h1(i, 2) * 64, y = h1(i, 3) * 64, w = 1.4 + h1(i, 4) * 1.6; for (const [a, b] of [[0, 0], [-64, 0], [0, -64]]) g.fillRect(x + a, y + b, w, w * 0.8); g.fillStyle = 'rgba(40,38,34,0.35)'; g.fillRect(x, y + w * 0.8, w, 0.6); } })); }

// ---------------------------------------------------------------- firs
// a bough card seen from above: the stem from the trunk (v 0) to the tip, side twigs slanting forward, needles on every twig
export function boughArt(p, r, hex, mul) {
  const t = ['#31492f', '#3b5637', '#466440', '#2a4029', '#527048'].map(hex);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.set(x, y, hex('#2c4229'), 0);
  const dab = (x, y, k) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < p.w && y < p.h) p.set(x, y, mul(t[Math.floor(r() * t.length)], k)); };
  for (let y = 1; y < 63; y++) { const w = y < 6 ? 1 : 2; for (let x = -w; x <= w; x++) dab(32 + x, y, 0.8 + r() * 0.3); }
  for (let y = 9; y < 66; y += 4.4) for (const s of [-1, 1]) { const y0 = y + (s > 0 ? 2 : 0), L = Math.min(29, 5 + (y0 - 5) * 0.62) * (y0 > 54 ? 0.8 : 1) * (0.85 + r() * 0.25);        // twigs longest two thirds of the way in
    for (let i = 0; i < L; i += 0.7) { const x = 32 + s * i, yy = y0 - i * 0.55, w = 2.3 * (1 - 0.5 * i / L); for (let n = -w; n <= w; n += 0.8) if (r() < 0.86) dab(x + (r() - 0.5), yy + n, 0.72 + 0.4 * (i / L) + r() * 0.22); } }
  for (let y = 4; y < 64; y++) { p.set(32, y, hex('#4a3d2e')); if (y > 30) p.set(31, y, hex('#3b3025')); }
}
// one fir: whorls of real boughs from b0 up, drooping low down and rising toward the top; returns { boughs, core, top }
export function firGeo(THREE, merge, seed, b0, H, R0) {
  const out = [], up = new THREE.Vector3(0, 1, 0); let y = b0, k = 0;
  while (y < H - 0.25) { const f = (y - b0) / (H - b0), R = R0 * Math.pow(1 - f, 0.88) * (0.9 + 0.2 * h1(seed, k)) + 0.18, n = Math.max(5, Math.round(9 - 4 * f)), a0 = h1(seed, k + 40) * 6.28;
    for (let j = 0; j < n; j++) { const a = a0 + (j + (h1(seed + j, k) - 0.5) * 0.5) * 6.283 / n, L = R * (0.82 + 0.3 * h1(seed + j, k + 9)), W = Math.max(0.5, L * 0.78), dr = 0.42 - 0.85 * f + (h1(seed + j, k + 20) - 0.5) * 0.18;     // angle below level
      for (const c of [0, 1]) { const g = new THREE.PlaneGeometry(W * (c ? 0.62 : 1), L, 2, 2), p = g.attributes.position;                                                      // the bough, and a narrower one hanging under it on edge
        for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getY(i) / L + 0.5, lift = 0.16 * L * v * v;                                                      // y: out along the bough, tips turned up
          p.setXYZ(i, c ? u * 0.45 : u, (c ? -Math.abs(u) * 0.75 - 0.02 : -Math.abs(u) * 0.22) + lift, v * L); }
        g.rotateX(dr).rotateY(a).translate(0, y + (h1(seed + j, k + 30) - 0.5) * 0.18, 0); out.push(g); } }
    y += (0.62 - 0.26 * f) * (0.85 + 0.3 * h1(seed, k + 60)); k++; }
  for (let j = 0; j < 3; j++) { const g = new THREE.PlaneGeometry(0.5, 1.1).translate(0, H + 0.1, 0).rotateY(j * Math.PI / 3); out.push(g); }                                       // the leader
  const boughs = merge(out), p = boughs.attributes.position, nr = boughs.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i), 0, p.getZ(i)); const r = v.length(); v.normalize().multiplyScalar(0.75).addScaledVector(up, 0.35 + 0.4 * Math.min(1, r / R0)).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }          // lit as one tree, not card by card
  return { boughs, core: new THREE.ConeGeometry(R0 * 0.3, H - b0 - 0.5, 7).translate(0, b0 + 0.45 + (H - b0) / 2, 0), top: H + 0.6 };
}

// ---------------------------------------------------------------- the market stall's parts (local: the front looks +z)
// a cloth thrown over the board: the front falls in soft folds to a hand above the ground, the ends hang short
export function stallCloth(THREE, merge, seed, col, stripe) {
  const parts = [], W = 2.74, sheet = (w, h, nx, at, face) => { const g = new THREE.PlaneGeometry(w, h, nx, 2), p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color(col), b = new THREE.Color(stripe ?? col), q = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), low = 0.5 - y / h, ph = Math.sin(x * 11 + seed * 5) * 0.6 + Math.sin(x * 23.7 + seed * 2.3) * 0.4; p.setZ(i, ph * 0.028 * low); if (low > 0.9) p.setY(i, y + (h1(seed, Math.round(x * 6)) - 0.5) * 0.03);
      q.copy(stripe && Math.round((x + W) / (W / 24)) % 4 < 2 ? b : a).multiplyScalar(1 - 0.3 * low * (0.5 - 0.5 * ph) - 0.1 * low); c.set([q.r, q.g, q.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return at(g); };
  parts.push(sheet(W, 0.8, 48, g => g.translate(0, 0.485, 0.52)));
  for (const s of [-1, 1]) parts.push(sheet(1.04, 0.3, 12, g => g.rotateY(s * Math.PI / 2).translate(s * 1.375, 0.735, 0)));
  const top = paint(THREE, new THREE.BoxGeometry(W, 0.012, 1.05).translate(0, 0.885, 0), col, 0.96); return merge([...parts.map(g => { g.deleteAttribute('uv'); return g.toNonIndexed(); }), (top.deleteAttribute('uv'), top)]);
}
// a slatted fruit crate 0.56 x 0.2 x 0.38 m, floor at y 0; `full` closes the inside under the heaped goods
export function crate(THREE, merge, full, k = 1) {
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), g = [];
  for (const y of [0.05, 0.15]) { for (const s of [-1, 1]) { g.push(B(0.56, 0.075, 0.012, 0, y, s * 0.184)); g.push(B(0.012, 0.075, 0.356, s * 0.274, y, 0)); } }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.push(B(0.03, 0.2, 0.03, sx * 0.253, 0.1, sz * 0.163));
  const a = paint(THREE, merge(g), '#a98a62', k), b = paint(THREE, B(0.53, full ? 0.19 : 0.012, 0.35, 0, full ? 0.1 : 0.012, 0), full ? '#2e241a' : '#8a7050', k); return merge([a, b]);
}
// chalked slates (prices): 8 cells on one canvas, written by the stall's trade
const PRICES = ['2,20 €|le kg', '3,50 €|le kg', '1,80 €|la pièce', '4,90 €|la barq.', '26 €|le kg', '7,50 €|le pot', '12 €|le bouquet', '1,30 €|pièce'];
export function slateMat(THREE) { return new THREE.MeshLambertMaterial({ map: texOf(THREE, canvas(256, 64, g => PRICES.forEach((t, i) => { const x = (i % 4) * 64, y = (i >> 2) * 32, [a, b] = t.split('|');
  g.fillStyle = '#7a5f42'; g.fillRect(x, y, 64, 32); g.fillStyle = '#25282a'; g.fillRect(x + 2, y + 2, 60, 28); g.fillStyle = '#eceae2'; g.textAlign = 'center'; g.font = 'bold 15px "Comic Sans MS", cursive, sans-serif'; g.fillText(a, x + 32, y + 16, 56); g.font = '10px "Comic Sans MS", cursive, sans-serif'; g.fillText(b, x + 32, y + 27, 54); })), false), side: THREE.DoubleSide }); }
export function slate(THREE, i, x, y, z, lean = -0.3) { const g = new THREE.PlaneGeometry(0.17, 0.085), uv = g.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, 1 - ((i >> 2) + 1 - uv.getY(k)) / 2); return g.rotateX(lean).rotateY((h1(i, x) - 0.5) * 0.3).translate(x, y, z); }
// a cheesemonger's table: straw mats, whole wheels stacked, a cut Comte with its wedge, Munsters, goat's cheeses in rows
export function cheeses(THREE, merge, seed) {
  const g = [], C = (r, h, x, y, z, c, a = 0, L = 6.2832) => { const q = new THREE.CylinderGeometry(r, r, h, L > 6 ? 16 : 12, 1, false, a, L).translate(x, y + h / 2, z); g.push(paint(THREE, q, c)); }, Y = 0.892;
  for (const [x, w] of [[-0.88, 0.8], [0.02, 0.86], [0.9, 0.72]]) g.push(paint(THREE, new THREE.BoxGeometry(w, 0.018, 0.86).translate(x, Y + 0.004, 0), '#a58a54'));
  const y = Y + 0.013; C(0.27, 0.1, -0.95, y, -0.12, '#a87a3c'); C(0.27, 0.1, -0.95, y + 0.1, -0.12, '#b4864a'); C(0.2, 0.08, -0.93, y + 0.2, -0.13, '#8f8672');
  C(0.28, 0.11, -0.02, y, -0.1, '#a5743a', 0.5, 5.2); for (const a of [0.5, 5.7]) { const f = new THREE.PlaneGeometry(0.28, 0.11).translate(0.14, y + 0.055, 0).rotateY(a - Math.PI / 2).translate(-0.02, 0, -0.1); g.push(paint(THREE, f, '#e6cf8a')); g.push(paint(THREE, f.clone().scale(1, 1, 1).toNonIndexed(), '#e6cf8a')); }       // the cut faces
  g.push(paint(THREE, new THREE.CircleGeometry(0.262, 14, 0.5 - Math.PI / 2, 5.2).rotateX(-Math.PI / 2).translate(-0.02, y + 0.1115, -0.1), '#c2954e'));
  for (let i = 0; i < 3; i++) C(0.2, 0.05, 0.3 - i * 0.05, y, 0.26 + i * 0.02 - (i % 2) * 0.03, i ? '#e2c67c' : '#dcbc6c', 1.2 + i * 1.7, 0.5);                                     // wedges set out for sale
  for (let i = 0; i < 6; i++) C(0.075, 0.03, -1.1 + (i % 3) * 0.17, y + (i > 2 ? 0.03 : 0), 0.32, i % 2 ? '#c4702c' : '#ce7f38');                                                       // Munster
  for (let i = 0; i < 12; i++) C(0.038, 0.04, 0.64 + (i % 6) * 0.095, y, i < 6 ? 0.34 : 0.22, h1(i, seed) < 0.3 ? '#7d7f7c' : '#e6e0cf');                                                    // chevre, some in ash
  C(0.17, 0.13, 0.75, y, -0.16, '#8a4a28'); C(0.16, 0.12, 1.12, y, -0.14, '#d9c48c');
  return merge(g.map(q => { q.deleteAttribute('uv'); return q.index ? q.toNonIndexed() : q; }));
}

// a ball lit like a real one: darker underneath, where it lies on its neighbours
function ball(THREE, w = 7, h = 5, low = 0.45) { const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) c.fill(low + (1 - low) * Math.min(1, Math.max(0, p.getY(i) * 0.8 + 0.55)), i * 3, i * 3 + 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; }
// the four crates of a baker's stall: sticks, floured rounds, batards, rolls (local: the crate's floor at y 0)
export function loaves(THREE, k, seed) {
  const out = [], G = (rx, ry, rz, x, y, z, yaw, hex, dust = 0) => { const g = ball(THREE, 10, 7, 0.5).toNonIndexed(), c = g.attributes.color, p = g.attributes.position, q = new THREE.Color(hex), w = new THREE.Color('#c9b48e');
    for (let i = 0; i < c.count; i++) { const v = c.getX(i), up = Math.max(0, p.getY(i)), slash = dust && up > 0.55 && Math.abs(Math.sin(p.getX(i) * (rx > 0.1 && rz < 0.07 ? 7 : 4))) < 0.35 ? 1 : 0, f = Math.max(slash * 0.75, dust * up * 0.5); c.setXYZ(i, (q.r + (w.r - q.r) * f) * v, (q.g + (w.g - q.g) * f) * v, (q.b + (w.b - q.b) * f) * v); }      // flour and the pale cuts of the blade
    out.push(g.scale(rx, ry, rz).rotateY(yaw).translate(x, y, z)); }, r = i => h1(seed + i, k * 7 + i);
  const T = ['#a8743a', '#b07e42', '#9a6630', '#a46c34'];
  if (k === 0) for (let i = 0; i < 8; i++) G(0.29 + 0.02 * r(i), 0.03, 0.034, (r(i + 3) - 0.5) * 0.04, i < 5 ? 0.05 : 0.1, -0.13 + (i < 5 ? i * 0.065 : 0.035 + (i - 5) * 0.075), (r(i) - 0.5) * 0.08, T[i % 4], 1);
  else if (k === 1) for (let i = 0; i < 5; i++) G(0.105 + 0.012 * r(i), 0.062, 0.1, [-0.14, 0.09, -0.12, 0.13, 0][i], i > 3 ? 0.135 : 0.065, [-0.08, -0.09, 0.1, 0.09, 0][i], r(i) * 3, ['#7c4f28', '#8a5a2e', '#74492a'][i % 3], 1);
  else if (k === 2) for (let i = 0; i < 6; i++) G(0.15 + 0.015 * r(i), 0.045, 0.055, (i % 2 ? 0.04 : -0.04) + (i > 3 ? 0.02 : 0), i > 3 ? 0.12 : 0.055, i > 3 ? -0.05 + (i - 4) * 0.12 : -0.13 + i * 0.088, 0.12 * (r(i) - 0.5), T[(i + 1) % 4], 1);
  else for (let i = 0; i < 21; i++) G(0.04 + 0.006 * r(i), 0.032, 0.036, i < 15 ? -0.18 + (i % 5) * 0.09 : -0.13 + (i % 3) * 0.12, i < 15 ? 0.045 : 0.09, i < 15 ? -0.1 + Math.floor(i / 5) * 0.095 : -0.05 + Math.floor((i - 15) / 3) * 0.09, r(i) * 3, i % 3 ? T[i % 4] : '#8d5a2c', i % 2);
  return out;
}
// the fruit and vegetables lying in the market's crates, real pieces over the painted filling, in the colours and sizes the season's
// stall list gives each kind (marketyear.mjs): [colour, colour, radius in 1.7 cm, shape: 0 round, 1 sticks, 2 long, 3 bunches, 4 heads, 5 roots, 6 caps].
// One instanced mesh for the whole market, made again when the list changes, drawn only from close by.
export function makeHeaps(THREE, scene, cells, base) {
  const MAX = 4600, im = new THREE.InstancedMesh(ball(THREE, 6, 5), new THREE.MeshLambertMaterial({ vertexColors: true }), MAX), m = new THREE.Matrix4(), l = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  im.name = 'market heaps'; im.receiveShadow = true; im.userData.heaps = 1; im.count = 0; scene.add(im); const box = new THREE.Box3(), Z = { im, up: true, gourds: true, list: {} };
  const dull = k => { const g = k.r * 0.3 + k.g * 0.59 + k.b * 0.11; k.r += (g - k.r) * 0.3; k.g += (g - k.g) * 0.3; k.b += (g - k.b) * 0.3; return k; };       // (the painted cells were drawn loud to read as a flat pattern)
  function fill() { let n = 0; box.makeEmpty();
    for (const { gi, fr, m4, s: sd } of cells) { if (fr && Z.gourds) continue; const [a, b, r, sh = 0] = Z.list[gi] ?? base[gi]; box.expandByPoint(p.setFromMatrixPosition(m4));
      const R = sh === 4 ? r * 0.0155 : sh === 3 ? 0.0135 : r * 0.0108, put = (x, y, z, sx, sy, sz, rx, ry, rz, hx, k) => { if (n >= MAX) return; l.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz)); im.setMatrixAt(n, m.multiplyMatrices(m4, l)); im.setColorAt(n++, dull(c.set(hx)).multiplyScalar(0.82 + 0.3 * h1(sd + k, 5))); }, H = (k, j) => h1(sd * 1.7 + k, j);
      if (sh === 1) { const N = Math.floor(0.5 / (R * 2.1)); for (let k = 0; k < N; k++) put(-0.25 + (k + 0.5) * 0.5 / N, 0.215 + H(k, 1) * R, (H(k, 2) - 0.5) * 0.03, R, R, 0.15, 0, (H(k, 3) - 0.5) * 0.1, 0, H(k, 4) < 0.6 ? a : b, k); continue; }
      if (sh === 3) { for (let g = 0; g < 6; g++) for (let k = 0; k < 13; k++) { const t = k / 13, w = 0.05 * (1 - t * 0.75), an = k * 2.4; put(-0.17 + (g % 3) * 0.17 + Math.cos(an) * w, 0.225 + 0.022 * (1 - t) + 0.012 * Math.sin(an * 1.7), (g < 3 ? -0.13 : 0.03) + t * 0.12 + Math.sin(an) * w * 0.5, R, R, R, 0, 0, 0, H(g, 1) < 0.5 ? a : b, k); } continue; }
      const long = sh === 2 || sh === 5, sx = long ? 0.075 : R * (sh === 6 ? 1.25 : 1), nx = Math.max(2, Math.floor(0.5 / (sx * 2 * (long ? 0.92 : 1)))), nz = Math.max(2, Math.floor(0.33 / (R * (long ? 1.75 : 1.8))));
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx - (j & 1 && nx > 3 ? 1 : 0); i++) { const k = j * 31 + i, x = (i + 0.5 + (j & 1 && nx > 3 ? 0.5 : 0) + (H(k, 1) - 0.5) * 0.22) * 0.5 / nx - 0.25, z = (j + 0.5 + (H(k, 2) - 0.5) * 0.22) * 0.33 / nz - 0.165, f = 0.86 + 0.26 * H(k, 3);
        const y = 0.212 + R * 0.35 + 0.028 * (1 - (x / 0.25) ** 2) * (1 - (z / 0.17) ** 2) + H(k, 4) * R * 0.3;
        if (long) put(x, y, z, sx * f, R * f, R * f, 0, (H(k, 5) - 0.5) * 0.5, (H(k, 6) - 0.5) * 0.16, H(k, 7) < 0.55 ? a : b, k);
        else put(x, y, z, sx * f, R * f * (sh === 6 ? 0.7 : 0.94), sx * f, (H(k, 5) - 0.5) * 0.9, H(k, 6) * 6, (H(k, 8) - 0.5) * 0.9, H(k, 7) < 0.55 ? a : b, k); } }
    im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); }
  Z.set = L => { Z.list = Object.fromEntries(Object.entries(L).filter(([, v]) => v)); fill(); };
  Z.show = (up, g) => { Z.up = up; if (g !== Z.gourds) { Z.gourds = g; fill(); } };
  Z.near = (x, z) => { im.visible = Z.up && x > box.min.x - 15 && x < box.max.x + 15 && z > box.min.z - 13 && z < box.max.z + 13; };        // further off the painted filling does
  fill(); return Z;
}

// ---------------------------------------------------------------- the terrace's fixtures and the bandstand's lantern
export function makeSquares(THREE, scene, P, M, merge) {
  const PT = P.PARTERRE, Z = {}, bag = { stone: [], iron: [] }, put = (k, g, c, m) => { g = paint(THREE, g, c, m); bag[k].push(g); };
  const cyl = (r0, r1, h, x, y, z, n = 16) => new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z);
  { // table d'orientation: a turned sandstone drum, an enamelled lava disc in a bronze rim (names along the true bearings)
    const [x, z] = PT.viewing, y = PT.y, S = '#b59d80';
    for (const [r0, r1, h, a, k] of [[0.44, 0.44, 0.1, 0, 0.92], [0.44, 0.36, 0.05, 0.1, 0.96], [0.33, 0.29, 0.62, 0.15, 1], [0.29, 0.35, 0.03, 0.77, 0.9], [0.35, 0.47, 0.12, 0.8, 0.95], [0.5, 0.5, 0.07, 0.92, 1]]) put('stone', cyl(r0, r1, h, x, y + a, z, 20), S, k);
    put('iron', new THREE.TorusGeometry(0.445, 0.016, 6, 28).rotateX(Math.PI / 2).translate(x, y + 0.995, z), '#8a6a34');
    const c = canvas(512, 512, g => { const cx = 256, INK = '#22365e'; g.fillStyle = '#efe9d8'; g.beginPath(); g.arc(cx, cx, 256, 0, 7); g.fill();
      const at = d => d * Math.PI / 180 - Math.PI / 2; g.strokeStyle = INK; for (const [r, w] of [[250, 5], [196, 2], [92, 2], [60, 4]]) { g.lineWidth = w; g.beginPath(); g.arc(cx, cx, r, 0, 7); g.stroke(); }
      const ridge = d => 14 + 12 * Math.sin(d * 0.07 + 1) + 9 * Math.sin(d * 0.19) + (Math.abs(((d + 180) % 360) - 180) < 60 ? 26 : 0);                       // the skyline, higher to the north
      g.beginPath(); for (let d = 0; d <= 360; d += 2) { const r = 196 + ridge(d), a = at(d); g.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r); } g.closePath(); g.lineWidth = 2; g.stroke(); g.moveTo(cx + 196, cx); g.arc(cx, cx, 196, 0, 7); g.fillStyle = '#8fb0b8'; g.fill('evenodd');
      g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [t, d] of [['N', 0], ['E', 90], ['S', 180], ['O', 270]]) { const a = at(d); g.font = 'bold 30px Georgia, serif'; g.fillText(t, cx + Math.cos(a) * 76, cx + Math.sin(a) * 76); }
      for (let d = 0; d < 360; d += 10) { const a = at(d), r = d % 90 ? 52 : 46; g.beginPath(); g.moveTo(cx + Math.cos(a) * 58, cx + Math.sin(a) * 58); g.lineTo(cx + Math.cos(a) * r, cx + Math.sin(a) * r); g.stroke(); }
      g.fillStyle = '#b03a2c'; g.beginPath(); g.moveTo(cx, cx - 44); g.lineTo(cx + 9, cx); g.lineTo(cx - 9, cx); g.fill(); g.fillStyle = INK; g.beginPath(); g.moveTo(cx, cx + 44); g.lineTo(cx + 9, cx); g.lineTo(cx - 9, cx); g.fill();
      for (const [t, u, d] of [['Château du Haut-Val', '650 m', 6], ['Église Saint-Val', '55 m', 110], ['Écluse 12', '155 m', 133], ['Sainte-Odile', '9 km', 153], ['Villa Jaune', '200 m', 177], ['Lac du Val', '1 km', 268], ['Haut-Val', '450 m', 297], ['Chaumes du Val', '1 180 m', 326]]) { const a = at(d), rt = Math.cos(a) < -0.02;
        g.save(); g.translate(cx + Math.cos(a) * 144, cx + Math.sin(a) * 144); g.rotate(a + (rt ? Math.PI : 0)); g.font = '15px Georgia, serif'; g.fillText(t, 0, -7, 98); g.font = 'italic 13px Georgia, serif'; g.fillText(u, 0, 9); g.restore(); } });
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.44, 32).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: texOf(THREE, c, false) })); e.position.set(x, y + 0.996, z); e.receiveShadow = true; scene.add(e); }
  { // longue-vue: a cast column on a bolted foot, a fork, the long barrel aimed over the wall at the castle, the coin box under it
    const [x, z] = PT.telescope, y = PT.y, G = '#4f6a62', D = '#23282a', add = (g, c, m) => put('iron', g.rotateY(Math.PI).translate(x, y, z), c, m), tilt = g => g.translate(0, 0, 0).rotateX(-0.06).translate(0, 1.42, 0);
    add(cyl(0.17, 0.17, 0.025, 0, 0, 0), G, 0.8); for (let k = 0; k < 4; k++) add(cyl(0.014, 0.014, 0.02, Math.cos(k * 1.571 + 0.78) * 0.135, 0.025, Math.sin(k * 1.571 + 0.78) * 0.135, 6), '#8c9092');
    add(cyl(0.1, 0.06, 0.12, 0, 0.025, 0), G); add(cyl(0.055, 0.05, 1.0, 0, 0.14, 0, 14), G); add(cyl(0.07, 0.07, 0.05, 0, 1.12, 0, 14), G, 0.85); add(cyl(0.075, 0.075, 0.03, 0, 0.16, 0, 14), G, 0.85);
    for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.018, 0.27, 0.07).translate(s * 0.108, 1.31, 0), G, 0.9); add(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 10).rotateZ(Math.PI / 2).translate(s * 0.126, 1.42, 0), '#8c9092'); }       // the fork and its pivots
    add(new THREE.BoxGeometry(0.234, 0.02, 0.08).translate(0, 1.18, 0), G, 0.9);
    const zc = (r0, r1, L, a, n = 14) => new THREE.CylinderGeometry(r1, r0, L, n).rotateX(Math.PI / 2).translate(0, 0, a + L / 2);
    add(tilt(zc(0.078, 0.088, 0.46, -0.16)), G, 1.05); add(tilt(zc(0.099, 0.103, 0.13, 0.3)), G, 0.9); add(tilt(zc(0.09, 0.09, 0.004, 0.35)), '#3a4c56', 1.4); add(tilt(zc(0.05, 0.078, 0.07, -0.23)), G); add(tilt(zc(0.032, 0.034, 0.11, -0.34)), D); add(tilt(zc(0.046, 0.036, 0.035, -0.37)), D, 0.8);       // barrel, hood, lens, eyepiece, rubber cup
    add(tilt(new THREE.BoxGeometry(0.016, 0.03, 0.2).translate(0, 0.095, 0.02)), D);
    add(new THREE.BoxGeometry(0.13, 0.17, 0.12).translate(0, 1.03, -0.1), G, 0.82); add(new THREE.BoxGeometry(0.1, 0.055, 0.004).translate(0, 1.06, -0.161), '#d8c25a'); add(new THREE.BoxGeometry(0.03, 0.005, 0.004).translate(0.02, 1.0, -0.161), '#0c0d0e'); add(cyl(0.012, 0.012, 0.01, -0.03, 0.995, -0.16, 8), '#a7abab'); }   // coin box: the 1 euro plate, the slot
  // the market fountain's column: a turned shaft with entasis on its square base, a leafed capital, a carved pine cone (the
  // old sign of plenty on Alsace fountains), from one lathe profile and cone scales laid in spirals
  { const q = P.FEATURES.find(k => k.kind === 'basin'), S = '#b98f76';
    if (q) { const lathe = pts => new THREE.LatheGeometry(pts.map(([a, y]) => new THREE.Vector2(a, y)), 16).translate(q.x, 0, q.z);
      put('stone', lathe([[0.34, 1.45], [0.36, 1.5], [0.34, 1.56], [0.27, 1.58], [0.29, 1.64], [0.26, 1.69], [0.215, 1.73], [0.222, 2.3], [0.21, 2.9], [0.185, 3.42], [0.22, 3.44], [0.22, 3.48], [0.185, 3.5], [0.2, 3.58], [0.27, 3.72], [0.35, 3.8]]), S);
      put('stone', new THREE.BoxGeometry(0.74, 0.07, 0.74).translate(q.x, 3.835, q.z), S, 0.95); put('stone', new THREE.BoxGeometry(0.82, 0.05, 0.82).translate(q.x, 3.895, q.z), S);
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, g = new THREE.BoxGeometry(0.13, 0.27, 0.05).translate(0, 0.135, 0).rotateX(0.42).translate(0, 3.5, 0.19).rotateY(a).translate(q.x, 0, q.z); put('stone', g, S, 0.9); }                     // the capital's leaves
      put('stone', lathe([[0.3, 3.92], [0.3, 3.98], [0.2, 4.02], [0.13, 4.1], [0.12, 4.16], [0.2, 4.2], [0.24, 4.3], [0.235, 4.45], [0.19, 4.62], [0.11, 4.76], [0, 4.84]]), S, 0.88);
      for (let k = 0; k < 74; k++) { const t = k / 74, y = 4.24 + t * 0.52, r = 0.245 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.4 + t * 0.6)), 0.7) + 0.005, s = 0.075 * (1 - 0.5 * t);
        put('stone', new THREE.ConeGeometry(s, s * 1.5, 4).rotateX(0.85 - t * 0.6).translate(0, y, r).rotateY(k * 2.39996).translate(q.x, 0, q.z), S, 0.92 + 0.12 * h1(k, 4)); } } }
  // wrought-iron bars with a spear tip between the posts of the churchyard and villa railings, 12.5 cm apart, a lower rail
  { const bars = []; for (const f of P.FEATURES.filter(q => q.kind === 'railing')) { const [x0, z0] = f.a, [x1, z1] = f.b, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L;
      for (const [a, b] of f.gap ? [[0, f.gap[0] - x0], [f.gap[1] - x0, L]] : [[0, L]]) { const n = Math.max(1, Math.round((b - a) / 1.2)) * 9, st = (b - a) / n; for (let i = 1; i < n; i++) if (i % 9) bars.push([x0 + ux * (a + i * st), z0 + uz * (a + i * st), f.h]);
        const m = (a + b) / 2; for (const y of [0.14]) put('iron', new THREE.BoxGeometry(b - a, 0.03, 0.02).rotateY(-Math.atan2(uz, ux)).translate(x0 + ux * m, P.terrainY(x0 + ux * m, z0 + uz * m) + y, z0 + uz * m), '#2b2e30'); } }
    const g = merge([new THREE.CylinderGeometry(0.008, 0.008, 1, 4, 1, true).translate(0, 0.5, 0), new THREE.ConeGeometry(0.019, 0.1, 4).translate(0, 1.05, 0)]), im = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0x26292b }), bars.length), m4 = new THREE.Matrix4();
    bars.forEach(([x, z, h], i) => im.setMatrixAt(i, m4.makeScale(1, h, 1).setPosition(x, P.terrainY(x, z), z))); im.computeBoundingSphere(); im.receiveShadow = true; scene.add(im); }
  for (const g of bag.stone) { const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) { const f = Math.floor(i / 3) * 3, ax = Math.abs(n.getX(f)) > Math.abs(n.getZ(f)); uv.setXY(i, (Math.abs(n.getY(f)) > 0.7 ? p.getX(i) : ax ? p.getZ(i) : p.getX(i)) / 2, (Math.abs(n.getY(f)) > 0.7 ? p.getZ(i) : p.getY(i)) / 2); } }          // the grain in metres, never stretched
  // looking through the coin telescope (computer and phone): E / USE puts your eye to it, look about slowly at four times
  // the size; E again or a step away leaves it. (In the headset the lens cannot narrow your view: no prompt there.)
  { const [tx, tz] = PT.telescope, S = { on: false, k: 1 }; let was = false, at0 = null, el = null, cam = null, keep = null;
    const mask = v => { if (!el && v) { el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;background:radial-gradient(circle at 50% 50%,transparent 0,transparent 43vmin,rgba(4,6,8,.55) 45.5vmin,#040608 47.5vmin)'; document.body.prepend(el); } if (el) el.style.display = v ? '' : 'none'; };
    S.close = (p, y) => Math.hypot(p.x - tx, p.z - tz) < 2 && Math.abs(p.y - PT.y) < 0.6;
    S.prompt = (p, say) => { const c = S.close(p); if (c && !was) say('Longue-vue (E: look through it)'); was = c; return c; };
    S.leave = () => { if (!S.on) return; S.on = false; S.k = 1; cam.fov = keep[0]; cam.near = keep[1]; cam.updateProjectionMatrix(); mask(false); };
    S.use = (PL, camera, say) => { if (S.on) { S.leave(); return true; } if (!S.close(PL.pos) || PL.sit) return false; cam = camera; keep = [camera.fov, camera.near]; S.on = true; at0 = [PL.pos.x, PL.pos.z]; camera.fov = keep[0] / 4; camera.near = 14;             // (past the fir and the parapet close by)
      camera.updateProjectionMatrix(); S.k = 1 / 4; mask(true); say('Look about (E: step back)'); return true; };
    S.update = (PL, xr) => { if (S.on && (xr || Math.hypot(PL.pos.x - at0[0], PL.pos.z - at0[1]) > 0.12)) S.leave(); };
    Z.scope = S; }
  // the oak leaves of the west portal stand in the same floodlight as the wall round them
  const flood = (m, M) => { if (!M.oakdoor) return m; m.onBeforeCompile = M.oakdoor.onBeforeCompile; const k = M.oakdoor.customProgramCacheKey(); m.customProgramCacheKey = () => k + '|leaf'; return m; };       // the walls' own shader: boards and straps keep their relief in the light
  Z.doors = (list, M) => { let own; for (const D of list) if (D.I?.id === 'eglise') D.g?.traverse(o => { if (o.isMesh && !o.material.transparent) o.material = own ??= flood(o.material.clone(), M); }); Z.dm = own ? [own] : []; Z.fl = () => { const k = M.weatherU?.uFlood.value ?? 0; return k; }; };
  const grain = grainTex(THREE), mats = { stone: new THREE.MeshLambertMaterial({ map: grain, vertexColors: true }), iron: M.steel ? new THREE.MeshLambertMaterial({ map: M.steel.map, vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true }) };
  for (const k of ['stone', 'iron']) { const m = new THREE.Mesh(merge(bag[k]), mats[k]); m.castShadow = m.receiveShadow = true; m.userData.squares = k; scene.add(m); }
  // the bandstand's lantern: an opal globe on its rod, lit from dusk till the last cafe shuts; its light on the floor boards, the ceiling and the setts round the base
  const f = P.FEATURES.find(q => q.kind === 'bandstand');
  if (f) { const y0 = P.terrainY(f.x, f.z), yc = y0 + f.h + 2.77, off = new THREE.Color(0xb9b6ab), on = new THREE.Color(0xffe2ae), gm = new THREE.MeshBasicMaterial({ color: off.clone() }), g = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 9), gm); g.position.set(f.x, yc - 0.7, f.z); scene.add(g);
    const cols = (gg, fn) => { const p = gg.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = fn(Math.hypot(p.getX(i), p.getZ(i))); c.set([v, v * 0.74, v * 0.42], i * 3); } gg.setAttribute('color', new THREE.BufferAttribute(c, 3)); gg.deleteAttribute('uv'); gg.deleteAttribute('normal'); return gg.toNonIndexed(); };
    const ring = (r0, r1, n, up, y, fn) => cols(new THREE.RingGeometry(r0, r1, 32, n).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate(0, y, 0), fn), d1 = 2.05, d2 = 0.7;
    const L = merge([ring(0, 3.55, 6, true, f.h + 0.012, r => 0.2 / (1 + r * r / (d1 * d1)) ** 1.5), ring(0.3, 4.0, 6, false, f.h + 2.74, r => 0.17 / (1 + r * r / (d2 * d2 * 6)) ** 1.2), ring(3.85, 10.5, 8, true, 0.035, r => 0.07 * Math.max(0, 1 - (r - 3.85) / 6.65) ** 2)]);        // (the cheek walls and steps keep their own shade)
    const mm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }), glow = new THREE.Mesh(L, mm); glow.position.set(f.x, y0, f.z); glow.renderOrder = 2; glow.visible = false; scene.add(glow); Z.glow = glow;
    Z.update = (night, min) => { Z.fl?.(); const k = night * (min > 1410 || min < 330 ? 0 : 1); if (Math.abs(k - (Z.k ?? -1)) < 0.004) return; Z.k = k; gm.color.lerpColors(off, on, k); if (k < 0.5) gm.color.multiplyScalar(1 - 0.75 * Math.min(1, night) * (1 - k)); mm.opacity = k; glow.visible = k > 0.01; }; }
  return Z;
}
