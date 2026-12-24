// Cendrevoir: the hill of the Chateau du Haut-Val and the wine village, drawn (the ground itself: upland.mjs; the ruin:
// castle.mjs; the houses: hautval.mjs; vines, trees, fences and signs: outlay.mjs and outside.mjs with the rest of the land).
// - their ground in outside.mjs's own material, each with maps baked round its middle; always there (it is the valley's slope);
// - near you the real castle, village, vines and trees, far off valley.mjs's plain ones; never both;
// - what is small: plants on the walls, swallows' nests, the visitors' panels (read them with E), the fountain's water;
// - the two places, once walked to, are in the place keys (6 and 7) and on the signposts (E / the trigger / USE).
import { buildUp, upDist, upKind, upGroundY, upBand } from './upland.mjs';
import { UPLANES, STREET, HOUSES, COURT, SQUARE } from './upplan.mjs';
import { groundMaterial, UPS, upNormal, Soup } from './outside.mjs';
import { hexRGB } from './build.mjs';
import { hsh, groundY, VROW, EDGE, LANES } from './outland.mjs';
import { AIR_FAR } from './air.mjs';

const MID = { 1: [85, -494, 202], 2: [-474, -372, 206] };                      // each ground's map: its middle and half its side
function bake(THREE, R, N, vines) {
  const [cx, cz, H] = MID[R], S = 2 * H / N, d = new Uint8Array(N * N * 4), k = new Uint8Array(N * N * 4), best = new Float32Array(N * N).fill(9), X = i => cx - H + (i + 0.5) * S, Z = j => cz - H + (j + 0.5) * S;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j * N + i) * 4; d[o] = d[o + 1] = d[o + 3] = k[o + 3] = 255; k[o] = upKind(X(i), Z(j)); k[o + 2] = 255; }
  // worked strips only where vines stand: a bank too steep or a headland left out is grass
  { const has = new Set(vines.map(v => Math.round(v.x / VROW) + ',' + Math.round(v.z / 5 * 2))), on = (x, z) => { const r = Math.round(x / VROW); for (const e of [0, -1, 1]) for (let q = -1; q <= 1; q++) if (has.has((r + e) + ',' + (Math.round(z / 2.5) + q))) return true; return false; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = (j * N + i) * 4; if (k[o] === 6 && upBand(X(i), Z(j)) === R && !on(X(i), Z(j))) k[o] = 0; } }
  for (const L of UPLANES) for (let q = 0; q + 1 < L.pts.length; q++) {         // the nearest lane, written as outside.mjs's bakeMaps does
    const [ax, az] = L.pts[q], [bx, bz] = L.pts[q + 1], ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez, l = Math.sqrt(l2) || 1, m = 9;
    for (let j = Math.max(0, Math.floor((Math.min(az, bz) - m - cz + H) / S)); j < N && Z(j) < Math.max(az, bz) + m; j++) for (let i = Math.max(0, Math.floor((Math.min(ax, bx) - m - cx + H) / S)); i < N && X(i) < Math.max(ax, bx) + m; i++) {
      const x = X(i), z = Z(j), t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)), dx = x - ax - ex * t, dz = z - az - ez * t, D = Math.hypot(dx, dz), e = D - L.hw, o = j * N + i; if (e >= best[o]) continue; best[o] = e;
      d[o * 4] = Math.max(0, Math.min(255, Math.round((e / 8 * 0.5 + 0.5) * 255))); d[o * 4 + 1] = Math.max(0, Math.min(255, Math.round(((dx * ez - dz * ex >= 0 ? 1 : -1) * D / 9 * 0.5 + 0.5) * 255))); k[o * 4 + 1] = L.kind * 40; }
  }
  if (R === 2) { const [x0, z0, x1, z1] = [SQUARE.x0, SQUARE.z0 + 12, SQUARE.x1, SQUARE.z1 + 2]; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = X(i), z = Z(j), o = j * N + i; if (x < x0 + 1 || x > x1 - 1 || z < z0 || z > z1) continue; const e = -Math.min(x - x0 - 1, x1 - 1 - x, z - z0, z1 - z, 2.6); if (e < best[o]) { best[o] = e; d[o * 4] = Math.round((e / 8 * 0.5 + 0.5) * 255); d[o * 4 + 1] = 127; k[o * 4 + 1] = 200; } } }   // the square is setts too
  const tx = (a, f) => { const t = new THREE.DataTexture(a, N, N); t.magFilter = t.minFilter = f; t.needsUpdate = true; return t; };
  return { lane: tx(d, THREE.LinearFilter), kind: tx(k, THREE.NearestFilter), R: H, cx, cz };
}
// the blades' map (grass.mjs use()): height in 1/256 m, how tall
function grassMap(R) {
  const [cx, cz, H] = MID[R], C = 1.25, N = Math.ceil(2 * H / C), x0 = cx - H, z0 = cz - H, d = new Uint8Array(N * N * 4), seg = LANES.flatMap(L => L.pts.slice(1).map((b, i) => [L.pts[i], b, L.hw]));
  const lane = new Float32Array(N * N).fill(9);                    // (no blades on the ways: a square of this map is wider than the green strip between the ruts, which the ground draws)
  for (const [a, b, hw] of seg) for (let j = Math.max(0, Math.floor((Math.min(a[1], b[1]) - 6 - z0) / C)); j < N && z0 + j * C < Math.max(a[1], b[1]) + 6; j++) for (let i = Math.max(0, Math.floor((Math.min(a[0], b[0]) - 6 - x0) / C)); i < N && x0 + i * C < Math.max(a[0], b[0]) + 6; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C, ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1))), e = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) - hw; if (e < lane[j * N + i]) lane[j * N + i] = e; }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + (i + 0.5) * C, z = z0 + (j + 0.5) * C, o = j * N + i, y = upGroundY(x, z) ?? groundY(x, z); if (y === null || y === undefined) continue; const q = Math.max(0, Math.min(65535, Math.round((y + 6) * 256))), kd = upKind(x, z), e = lane[o]; let h = kd === 6 ? 0.3 : kd === 11 ? (hsh(x, z) < 0.35 ? 0.34 : 0) : 0.5;
    if (e < 0.25) h = 0; else if (e < 0.8 && h) h = Math.min(h, 0.34);
    const lx = x - COURT.x, lz = z - COURT.z; if (Math.abs(lx) < 60 && Math.abs(lz) < 60 && ((lx > -12.5 && lx < 0.5 && lz > -10.5 && lz < 2.5) || (lx > 5 && lx < 28 && lz > -15 && lz < -1) || (lx > 11 && lx < 28 && lz > 25 && lz < 33))) h = 0;   // the keep, the hall, the chapel have floors
    if (x > -663 && x < -503 && (z > -411 && z < -390 || HOUSES.some(g => Math.abs(x - g.x) < g.w / 2 + 3.7 && Math.abs(z - g.cz) < g.d / 2 + 0.8) || (Math.abs(x + 573) < 5 && z > -431 && z < -410))) h = 0;
    d[o * 4] = q >> 8; d[o * 4 + 1] = q & 255; d[o * 4 + 2] = h > 0 ? 255 : 0; d[o * 4 + 3] = Math.round(h * 0.49 * 255);
  }
  return { data: d, NX: N, NZ: N, C, x0, z0, k: 256, y0: 6 };
}

// the visitors' panels: French text, an English line under it
const PANEL = {
  chateau: ['CHÂTEAU DU HAUT-VAL', 'XIIe - XVIIe siècle · grès rose des Vosges', ['Bâti vers 1190 par les sires du Haut-Val pour tenir le', 'passage de la vallée, agrandi d\'une basse-cour et d\'un', 'bastion à canons vers 1490. Incendié en juin 1633 par les', 'troupes suédoises, il n\'a jamais été relevé : ses pierres ont', 'servi aux maisons du village. Classé en 1898.'], 'Built about 1190 to hold the valley road. Burnt in 1633, never rebuilt.'],
  donjon: ['LE DONJON', '31 mètres · murs de 2,20 m', ['Une tour carrée, dernier refuge du château. Son entrée', 'd\'origine s\'ouvre à douze mètres du sol : on y montait par', 'une échelle que l\'on retirait. La porte basse et l\'escalier', 'de bois datent de 1902.', '154 marches. Tenez les enfants par la main.'], 'The keep. The first door is 12 m up. 154 steps to the top.'],
  vue: ['LA VUE', 'altitude 203 m au-dessus du canal', ['S     Cendrevoir-sur-Val, église Saint-Val, 0,6 km', 'S-E  Sainte-Odile, 0,8 km', 'O     Haut-Val et ses vignes, 0,6 km', 'O     Lac du Val, 1,2 km', 'N     Crête des Chaumes, 520 m'], 'South: Cendrevoir. West: Haut-Val and the lake. North: the high meadows.'],
};
export function makeUplands(THREE, scene, o) {
  const { P, M, tex, T, OUT, VALLEY, GRASSOUT, PL, say, renderer, camera, teleport, lite } = o, U = buildUp(), S = { found: { chateau: false, village: false }, near: { 1: null, 2: null }, read: null }, C = hexRGB;
  // ---- the ground
  const pos = new THREE.BufferAttribute(U.pos, 3), nor = new THREE.BufferAttribute(U.nor, 3), uv = new THREE.BufferAttribute(new Float32Array(U.pos.length / 3 * 2), 2);
  for (const R of [1, 2]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('uv', uv); g.setIndex(new THREE.BufferAttribute(new Uint32Array(U.part[R]), 1));
    const b = new THREE.Box3(), v = new THREE.Vector3(); for (const i of U.part[R]) b.expandByPoint(v.fromArray(U.pos, i * 3)); g.boundingBox = b; g.boundingSphere = b.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, groundMaterial(THREE, M, tex, bake(THREE, R, lite ? 512 : 1024, OUT.O.up.vines[R]), P, OUT.gmat.userData.U)); m.matrixAutoUpdate = false; m.receiveShadow = true; m.name = 'hill ground'; m.userData.cover = 1; scene.add(m); }
  // ---- what is drawn near only: the castle's and the village's meshes (index.html made them from T.parts), the small things
  const near = { 1: [], 2: [] }, N1 = new THREE.Group(), N2 = new THREE.Group(); scene.add(N1, N2); near[1].push(N1, ...o.meshes('castle')); near[2].push(N2, ...o.meshes('haut-val'));
  const canvas = (w, h, fn, px = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (px) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; } return t; };
  // plants from one canvas: wallflower gone to seed, hart's-tongue and wall fern, a tussock of grass, geraniums for the barrels
  const pt = canvas(256, 64, g => { let sd = 11; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647, blade = (x, y, a, l, w, c) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.moveTo(-w / 2, 0); g.quadraticCurveTo(-w * 0.7, -l * 0.6, 0, -l); g.quadraticCurveTo(w * 0.7, -l * 0.6, w / 2, 0); g.fill(); g.restore(); };
    for (let k = 0; k < 26; k++) blade(32 + (r() - 0.5) * 8, 63, (r() - 0.5) * 1.9, 24 + r() * 32, 3, ['#5d6b3c', '#6f7a48', '#7d7a4c'][k % 3]); for (let k = 0; k < 9; k++) { const x = 12 + r() * 40, y = 6 + r() * 22; g.fillStyle = k % 3 ? '#a8843a' : '#8a6a44'; g.fillRect(x, y, 3, 3); g.fillRect(x + 2, y + 2, 2, 2); }
    for (let k = 0; k < 13; k++) { const a = (k / 12 - 0.5) * 2.5, l = 34 + r() * 22, c = ['#4c6a38', '#3f5a30', '#5b7440'][k % 3]; for (let j = 0; j < 11; j++) { const t = (j + 1) / 12, x = 96 + Math.sin(a) * l * t, y = 62 - Math.cos(a * 0.85) * l * t; for (const s of [-1, 1]) blade(x, y, a + s * 1.25, 9 * (1 - t * 0.75), 3, c); } }
    for (let k = 0; k < 34; k++) blade(160 + (r() - 0.5) * 14, 63, (r() - 0.5) * 1.3, 26 + r() * 34, 2, ['#7d8048', '#96905a', '#6a7440', '#a59a62'][k % 4]);
    for (let k = 0; k < 46; k++) { const x = 224 + (r() - 0.5) * 52, y = 60 - r() * 34; g.fillStyle = ['#46632f', '#55733a', '#3b5529'][k % 3]; g.beginPath(); g.arc(x, y, 4 + r() * 3, 0, 7); g.fill(); } for (let k = 0; k < 15; k++) { const x = 224 + (r() - 0.5) * 50, y = 34 - r() * 26; g.fillStyle = k % 4 ? '#b8392f' : '#c9564a'; for (let j = 0; j < 6; j++) g.fillRect(x + (r() - 0.5) * 8, y + (r() - 0.5) * 6, 3, 3); } });
  const pm = new THREE.MeshLambertMaterial({ map: pt, alphaTest: 0.5, side: THREE.DoubleSide }); upNormal(pm, 'uplandplant1');
  // the barrels follow the town's flower boxes (planting.mjs): heather over the winter, pansies in spring, geraniums from mid-May to October
  let ptWas = 'base', ptKept = null; const ptSeason = sd => { const k = sd >= 138 && sd < 303 ? 'base' : sd >= 303 || sd < 75 ? 'winter' : 'spring'; if (k === ptWas) return; ptWas = k; const g = pt.image.getContext('2d'), im = g.getImageData(192, 0, 64, 64), D = im.data; ptKept ??= D.slice(); D.set(ptKept);
    const F = k === 'winter' ? [[168, 104, 134], [196, 178, 184], [132, 84, 118]] : [[204, 168, 58], [98, 76, 150], [212, 206, 194], [178, 100, 52]]; if (k !== 'base') for (let i = 0; i < D.length; i += 4) { const x = i / 4 % 64, y = Math.floor(i / 256); if (D[i] > D[i + 1] * 1.4) { const c = F[Math.floor(hsh(Math.floor(x / 6), Math.floor(y / 6)) * F.length)]; D[i] = c[0]; D[i + 1] = c[1]; D[i + 2] = c[2]; } else if (k === 'winter') { D[i] *= 1.05; D[i + 1] *= 0.86; } }
    g.putImageData(im, 192, 0); pt.needsUpdate = true; };
  const tufts = (list, grp) => { if (!list.length) return; const p = [], n = [], u = []; for (const [x, y, z, yaw, s, k] of list) for (let q = 0; q < 3; q++) { const a = yaw + q * 1.05, c = Math.cos(a) * 0.24 * s, e = Math.sin(a) * 0.24 * s, h = 0.46 * s, V = [[x - c, y - 0.03, z - e, 0, 0], [x + c, y - 0.03, z + e, 1, 0], [x + c, y + h, z + e, 1, 1], [x - c, y + h, z - e, 0, 1]]; for (const i of [0, 1, 2, 0, 2, 3]) { p.push(V[i][0], V[i][1], V[i][2]); n.push(0, 1, 0); u.push((k + 0.01 + 0.98 * V[i][3]) / 4, V[i][4]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); const m = new THREE.Mesh(g, pm); m.matrixAutoUpdate = false; m.receiveShadow = true; grp.add(m); };
  tufts(T.castle.plants, N1); tufts(T.village.pots.map(q => [q[0], q[1], q[2], q[3], 1.5 * q[4], q[5] < 1 ? 3 : q[5] < 2 ? 2 : 3]), N2);
  // the swallows' nests: half cups of mud under the parapet and in the corbel holes, empty since September, a pale streak below
  { const s = new Soup(), mud = C('#8a7360'), pale = C('#cfc8ba'); for (const [x, y, z, yaw] of T.castle.nests) { s.frame(x, y, z, yaw); const n = 6; for (let j = 0; j < 3; j++) { const f = t => [0.095 * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)), -0.13 + 0.13 * t], [r0, y0] = f(j / 3), [r1, y1] = f((j + 1) / 3); for (let k = 0; k < n; k++) { const a = Math.PI * k / n, b = Math.PI * (k + 1) / n, q = (r, h, t) => [r * Math.cos(t), h, r * Math.sin(t)]; s.quad(q(r0, y0, b), q(r0, y0, a), q(r1, y1, a), q(r1, y1, b), mud.map(v => v * (0.8 + 0.35 * hsh(k + j * 7, x)))); } } s.quad([-0.045, -0.75, 0.006], [0.05, -0.8, 0.006], [0.035, -0.14, 0.006], [-0.03, -0.14, 0.006], pale); }
    const m = new THREE.Mesh(s.geo(THREE), new THREE.MeshLambertMaterial({ vertexColors: true })); m.matrixAutoUpdate = false; N1.add(m); }
  // ---- the panels
  const face = id => canvas(1024, 632, (g, w, h) => { const [t, sub, L, en] = PANEL[id]; g.fillStyle = '#efe9d9'; g.fillRect(0, 0, w, h); g.fillStyle = '#6e2f2a'; g.fillRect(0, 0, w, 118); g.fillStyle = '#f2ead6'; g.textBaseline = 'middle'; g.font = 'bold 58px Georgia, serif'; g.fillText(t, 40, 62); g.fillStyle = '#6e2f2a'; g.font = 'italic 30px Georgia, serif'; g.fillText(sub, 40, 158); g.fillStyle = '#2a2622'; g.font = '34px Georgia, serif'; L.forEach((l, i) => g.fillText(l, 40, 222 + i * 52)); g.fillStyle = '#d9cfb6'; g.fillRect(0, 498, w, 84); g.fillStyle = '#3a3a34'; g.font = '26px sans-serif'; g.fillText(en, 40, 540); g.font = '20px sans-serif'; g.fillStyle = '#6b665a'; g.fillText('Commune de Cendrevoir-sur-Val · Amis du Château du Haut-Val', 40, 608);
    for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(${90 + hsh(k, 1) * 60 | 0},${84 + hsh(k, 2) * 50 | 0},60,${0.03 + 0.07 * hsh(k, 3)})`; g.fillRect(hsh(k, 4) * w, hsh(k, 5) * h, 2 + hsh(k, 6) * 9, 2 + hsh(k, 7) * 14); } }, false);
  const panels = T.castle.panels.map(p => { const t = face(p.id), m = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.655), new THREE.MeshLambertMaterial({ map: t })), h = p.low ? 0.86 : 1.0; m.rotation.order = 'YXZ'; m.rotation.set(0.55 - Math.PI / 2, p.yaw, 0); m.position.set(p.x + Math.sin(p.yaw) * 0.022 * Math.sin(0.55), p.y + h + 0.022 * Math.cos(0.55), p.z + Math.cos(p.yaw) * 0.022 * Math.sin(0.55)); m.updateMatrix(); m.matrixAutoUpdate = false; N1.add(m); return { ...p, t }; });
  const page = document.createElement('div'); page.style.cssText = 'position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(10,10,12,.55);z-index:30;cursor:pointer'; document.body.appendChild(page);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.556), new THREE.MeshBasicMaterial({ depthTest: false, fog: false })); sheet.position.set(0, -0.05, -0.85); sheet.renderOrder = 999; sheet.visible = false; camera.add(sheet);
  const shut = () => { if (!S.read) return false; S.read = null; page.style.display = 'none'; sheet.visible = false; return true; };
  const read = p => { S.read = p; S.rx = PL.pos.x; S.rz = PL.pos.z; if (renderer.xr.isPresenting) { sheet.material.map = p.t; sheet.material.needsUpdate = true; sheet.visible = true; } else { const c = p.t.image; c.style.cssText = 'width:min(92vw,140vh);max-width:1024px;height:auto;box-shadow:0 8px 40px #000a'; page.replaceChildren(c); page.style.display = 'flex'; } };
  page.addEventListener('pointerdown', e => { e.stopPropagation(); shut(); });
  // ---- the fountain: dark water ringed by its two spouts
  const uT = o.uTime, sky = M.water?.userData?.u?.uSkyHor ?? { value: new THREE.Color(0xa9b5be) };
  { const [x, y, z, r] = T.village.water, g = new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2).translate(x, y, z), sp = T.village.spouts.map(q => q[0] + q[3] * 0.3), wm = new THREE.ShaderMaterial({ uniforms: { uT, uSky: sky }, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uT; uniform vec3 uSky; varying vec3 vP; void main() { vec2 q = floor(vP.xz * 40.0) / 40.0; float s = 0.0; ${sp.map(v => `{ float d = distance(q, vec2(${v.toFixed(3)}, ${z.toFixed(3)})); s += sin(d * 38.0 - uT * 9.0) * exp(-d * 2.6); }`).join(' ')}
        vec3 V = normalize(cameraPosition - vP); float fr = 0.06 + 0.94 * pow(1.0 - clamp(V.y + s * 0.06, 0.0, 1.0), 3.0); vec3 c = mix(uSky * vec3(0.10, 0.12, 0.10), uSky, clamp(fr + s * 0.10, 0.0, 1.0)); gl_FragColor = vec4(c, 1.0); #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }`.replace('1.0); #include', '1.0);\n #include') });
    const m = new THREE.Mesh(g, wm); m.matrixAutoUpdate = false; N2.add(m);
    const p = [], u = []; for (const [sx, sy, sz, d] of T.village.spouts) for (const w of [[0, 1], [0.7, 0.7]]) for (let k = 0; k < 7; k++) { const f = t => [sx + d * 0.3 * t, sy - (sy - y) * t * t, sz], a = f(k / 7), b = f((k + 1) / 7), W = q => 0.017 * (1 - 0.45 * q); const v = (c, q, e) => [c[0] + e * W(q) * w[0], c[1], c[2] + e * W(q) * w[1]], A = [v(a, k / 7, -1), v(a, k / 7, 1), v(b, (k + 1) / 7, 1), v(b, (k + 1) / 7, -1)]; for (const i of [0, 1, 2, 0, 2, 3]) { p.push(...A[i]); u.push(i % 3 ? 1 : 0, i < 2 ? k / 7 : (k + 1) / 7); } }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); sg.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    const sm = new THREE.ShaderMaterial({ uniforms: { uT, uSky: sky }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uT; uniform vec3 uSky; varying vec2 vU; void main() { float n = fract(sin(floor(vU.y * 26.0 - uT * 22.0) * 12.98) * 43758.5); gl_FragColor = vec4(uSky * (0.75 + 0.5 * n), 0.5 + 0.3 * n);\n #include <tonemapping_fragment>\n #include <colorspace_fragment>\n }' });
    const st = new THREE.Mesh(sg, sm); st.matrixAutoUpdate = false; N2.add(st); }

  // ---- places, once you have walked there
  const GO = { chateau: { key: 6, id: 'chateau', name: 'Château du Haut-Val', at: [53.4, -600.4, 0.2, COURT.y + 0.3] }, village: { key: 7, id: 'haut-val', name: 'Haut-Val, Rue des Vignerons', at: [-516, -400, Math.PI / 2, STREET.y + 0.2] } };
  const find = (id, quiet) => { if (S.found[id]) return; S.found[id] = true; if (!P.PLACES.some(p => p.id === GO[id].id)) P.PLACES.push(GO[id]); if (!quiet) say(GO[id].name + (o.touch || renderer.xr.isPresenting ? ': the signposts take you back here now' : ': key ' + GO[id].key + ' brings you back here')); };
  const POSTS = [{ x: 124.4, z: -301.8, to: 'chateau', t: 'Château du Haut-Val' }, { x: -279.2, z: -296.6, to: 'village', t: 'Haut-Val' }, { x: -506.8, z: -397.4, at: [-262, -293.2, -Math.PI / 2], t: 'Back down to the wine road', need: 'village' }, { x: 53.6, z: -594.4, at: [123, -296, Math.PI * 0.9], t: 'Back down to the wine road', need: 'chateau' }];
  let last = null;
  const at = () => { const { x, y, z } = PL.pos; for (const p of panels) if (Math.hypot(p.x - x, p.z - z) < 1.7 && Math.abs(p.y - y) < 1.2) return { p }; for (const q of POSTS) if (S.found[q.to ?? q.need] && Math.hypot(q.x - x, q.z - z) < 1.9) return { q }; return null; };
  const prompt = () => { if (PL.pos.z > -285) { last = null; return false; } const a = at(), k = a ? (a.p?.id ?? a.q.t) : null; if (k !== last) { last = k; if (a) say(a.p ? 'The panel (E: read it)' : a.q.t + ' (E: go there)'); } return !!a; };
  const use = () => { if (shut()) return true; if (PL.pos.z > -285) return false; const a = at(); if (!a) return false; if (a.p) read(a.p); else { const g = a.q.at ?? GO[a.q.to].at; teleport(...g); say(a.q.t); last = null; } return true; };
  // ---- near and far
  const maps = {}; const set = (R, on) => { S.near[R] = on; UPS[R] = on; for (const m of near[R]) m.visible = on; for (const m of R === 1 ? VALLEY.far.castle : VALLEY.far.hv) m.visible = !on; for (const m of VALLEY.far.trees) if (m.userData.up === R) m.visible = !on; o.dirty(); };
  function update(eye) {
    for (const R of [1, 2]) { const d = eye.z > -60 ? 1e9 : upDist(eye.x, eye.z, R), on = d < (S.near[R] ? 175 : 150); if (on !== S.near[R]) set(R, on); }
    const { x, y, z } = PL.pos, R = z < -297 ? upBand(x, z) : 0; GRASSOUT.use(R ? (maps[R] ??= grassMap(R)) : null);
    if (R === 1 && !S.found.chateau && z < -594 && y > COURT.y - 3) find('chateau'); if (R === 2 && !S.found.village && x < -512) find('village');
    if (S.read && Math.hypot(x - S.rx, z - S.rz) > 0.5) shut();
  }
  // seen from the hill the town is 500 m off: the street's air would white it out, so from up here it takes the hills' own (only in clear weather)
  // the same out in the fields, a little less: the church stood paler than the castle 600 m behind it (never in rain or mist: the hills go by the weather's own reach)
  const air = eye => { const f = scene.fog, clear = Math.min(1, Math.max(0, (f.far - 600) / 250)), up = Math.min(1, Math.max(0, (eye.y - 18) / 40)), out = Math.min(1, Math.max(0, Math.max(Math.abs(eye.x) - EDGE.x, eye.z - EDGE.zs, EDGE.zn - eye.z) / 50));
    f.far += (Math.max(f.far, AIR_FAR + (1700 - AIR_FAR) * up) - f.far) * Math.max(up, out) * clear; };
  return { S, season: s => ptSeason(s.sd), update, air, prompt, use, shut, reading: () => !!S.read, tris: U.tris, save: () => ({ ...S.found }), load: f => { if (f?.chateau) find('chateau', true); if (f?.village) find('village', true); } };
}
