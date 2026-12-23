// Everything written on the car: door plates with the start number, rally plates on the bonnet and the roof, the crew's
// names and the number on the rear side windows and the tail screen, the registration plate, and the sponsors' vinyl. An
// invented event, invented people, invented firms. The livery map itself carries no lettering (tools/build_livery.py: 4 mm
// to the pixel is too coarse for it); this is one canvas at about 1 mm per pixel, laid on the car as one mesh: each decal is
// projected along its direction onto the panels (paint or glass) and clipped to its rectangle, so it follows their curve.
// One draw, about 1700 triangles, seen from outside only.
import * as THREE from 'three';

const W = 1024, H = 800, NUM = '14', CREW = ['E. NYGAARD', 'T. HOLMBERG'], EVENT = 'NORDSKOG RALLY';
const FONT = '"Arial Black", "Helvetica Neue", Arial, "Liberation Sans", sans-serif', COND = '"Arial Narrow", "Helvetica Neue", Arial, "Liberation Sans Narrow", "Liberation Sans", sans-serif';
// uv: its rectangle on the canvas (px); c: centre, n: outward, s: size (m), rot: turned by (rad), on: which panels (null: a flat plate of its own)
const D = [
  ...[1, -1].map(k => ({ uv: [0, 0, 640, 194], c: [.82 * k, .762, .41], n: [k, .12, 0], s: [.56, .17], on: 'paint' })),
  { uv: [644, 0, 380, 80], c: [0, .7575, -1.8135], n: [0, .286, -.958], s: [.50, .105], on: null },
  { uv: [644, 84, 380, 190], c: [-.42, .86, 1.42], n: [0, .964, .265], s: [.30, .15], on: 'paint' },
  ...[1, -1].map(k => ({ uv: [0, 200, 500, 238], c: [.665 * k, 1.13, -.6], n: [k * .93, .37, 0], s: [.42, .2], on: 'glass' })),
  { uv: [504, 280, 512, 58], c: [0, 1.225, -1.475], n: [0, .784, -.621], s: [.62, .07], on: 'glass' },
  { uv: [504, 342, 160, 120], c: [.36, 1.095, -1.64], n: [0, .784, -.621], s: [.17, .1275], on: 'glass' },
  { uv: [644, 84, 380, 190], c: [0, 1.408, -.62], n: [0, 1, -.03], s: [.64, .32], on: 'paint' },   // (read from behind; n must not be straight up: put's axes come from it)
  // sponsors: strips on the doors and roof rails, the name on doors, bumpers, bonnet and tail, the lamp maker's beside the intake
  // and before the rear wheels
  ...[1, -1].map(k => ({ uv: [4, 442, 496, 36], c: [.5665 * k, 1.349, -.6275], n: [.72 * k, .69, 0], s: [.59, .048], rot: -.025 * k, on: 'paint' })),
  ...[1, -1].map(k => ({ uv: [4, 442, 496, 36], c: [.826 * k, .735, -.432], n: [k, .11, 0], s: [.69, .05], rot: .166 * k, on: 'paint' })),
  { uv: [504, 468, 516, 38], c: [0, .62, -1.82], n: [0, -.24, -.97], s: [.88, .07], on: 'paint' },
  ...[1, -1].flatMap(k => [
    { uv: [0, 516, 1024, 160], c: [.8145 * k, .345, .345], n: [k, -.09, 0], s: [.84, .131], rot: .028 * k, on: 'paint' },
    { uv: [0, 684, 640, 100], c: [.652 * k, .452, 1.883], n: [.61 * k, .01, .79], s: [.45, .0703], rot: .05 * k, on: 'paint' },
    { uv: [648, 684, 376, 54], c: [.607 * k, .312, 1.904], n: [.63 * k, -.15, .76], s: [.32, .046], rot: .075 * k, on: 'paint' },
    { uv: [648, 684, 376, 54], c: [.826 * k, .57, -.632], n: [.98 * k, .06, .18], s: [.37, .053], rot: .068 * k, on: 'paint' },
  ]),
  { uv: [0, 516, 1024, 160], c: [0, .85, 1.584], n: [0, .958, .287], s: [.62, .097], rot: Math.PI / 2, on: 'paint' },
  { uv: [0, 516, 1024, 160], c: [.33, .877, -1.815], n: [.17, -.06, -.98], s: [.35, .0547], on: 'paint' },
  { uv: [648, 742, 376, 54], c: [-.35, .877, -1.815], n: [-.2, -.06, -.98], s: [.30, .043], on: 'paint' },
  { uv: [0, 516, 1024, 160], c: [0, .487, -1.9], n: [0, .02, -1], s: [.66, .103], on: 'paint' },
];

function sheet() {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const text = (s, px, py, size, col, font = FONT, wt = 900, align = 'center', max) => { x.font = `${wt} ${size}px ${font}`; x.fillStyle = col; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(s, px, py, max); };
  const plate = (px, py, w, h, r, col) => { x.fillStyle = col; x.beginPath(); x.roundRect(px, py, w, h, r); x.fill(); };
  const mark = (px, py, s, a, b) => { for (let i = 0; i < 3; i++) { x.fillStyle = i === 1 ? b : a; x.beginPath(); x.moveTo(px + i * s * .42, py + s); x.lineTo(px + s * (.5 + i * .42), py); x.lineTo(px + s * (.78 + i * .42), py); x.lineTo(px + s * (.28 + i * .42), py + s); x.fill(); } };   // three slanted bars: the event's mark
  // letters stand on clear film: its colour is theirs (almost no alpha), or their edges would blend to black
  x.fillStyle = 'rgba(255,255,255,.012)'; x.fillRect(0, 196, W, H - 196);
  // door plate: the event left, the number right
  plate(0, 0, 640, 194, 10, '#f4f4f1'); x.fillStyle = '#0d2f6b'; x.fillRect(0, 0, 640, 10); x.fillRect(0, 142, 380, 52); x.fillStyle = '#f2c40f'; x.fillRect(380, 10, 260, 184);
  mark(24, 30, 62, '#0d2f6b', '#d22a1e'); text('NORDSKOG', 262, 48, 38, '#0d2f6b', FONT, 900, 'center', 220); text('RALLY', 262, 88, 34, '#d22a1e', FONT, 900, 'center', 220);
  text('gravel & snow trophy', 190, 122, 21, '#33383d', COND, 700); text('RALLYE No. 27', 190, 169, 29, '#ffffff', COND, 700); text(NUM, 510, 108, 168, '#0b0b0c', FONT, 900, 'center', 240);
  // registration plate (an invented series)
  plate(644, 0, 380, 80, 8, '#101112'); plate(647, 3, 374, 74, 6, '#eef0ee'); x.fillStyle = '#1d3f94'; x.fillRect(650, 6, 34, 68); text('NS', 667, 58, 17, '#ffffff', COND, 700); mark(655, 18, 14, '#f2c40f', '#ffffff');
  text('NR 1427 K', 852, 43, 62, '#121314', COND, 700, 'center', 310); for (const px of [700, 1006]) { x.fillStyle = '#8b8e90'; x.beginPath(); x.arc(px, 14, 4, 0, 7); x.fill(); }
  // bonnet plate
  plate(644, 84, 380, 190, 8, '#f4f4f1'); x.fillStyle = '#0d2f6b'; x.fillRect(644, 84, 380, 46); text(EVENT, 834, 108, 31, '#ffffff', FONT, 900, 'center', 356);
  mark(664, 152, 70, '#0d2f6b', '#d22a1e'); text(NUM, 920, 192, 120, '#0b0b0c'); text('OFFICIAL ENTRY', 740, 252, 19, '#33383d', COND, 700);
  // rear side windows: number and names
  text(NUM, 118, 320, 206, '#e3f22a', FONT, 900, 'center', 220);
  for (let i = 0; i < 2; i++) { const y = 268 + i * 96; text(CREW[i], 244, y, 44, '#ffffff', COND, 700, 'left', 248); x.fillStyle = '#c8202c'; x.fillRect(244, y + 28, 46, 28); x.fillStyle = '#ffffff'; x.fillRect(258, y + 28, 10, 28); x.fillRect(244, y + 37, 46, 10); x.fillStyle = '#17346e'; x.fillRect(261, y + 28, 4, 28); x.fillRect(244, y + 40, 46, 4); text(i ? 'CO-DRIVER' : 'DRIVER', 302, y + 43, 20, '#e8eaea', COND, 700, 'left'); }
  // tail screen
  text(`${CREW[0].slice(3)}  /  ${CREW[1].slice(3)}`, 760, 310, 46, '#ffffff', COND, 700, 'center', 500); text(NUM, 584, 404, 118, '#e3f22a', FONT, 900, 'center', 150);
  for (const [px, py, w, h, s] of [[4, 442, 496, 36, 'FJELLGRIP  RALLY TYRES'], [504, 468, 516, 38, 'NORDSKOG MOTOR CLUB']]) { plate(px, py, w, h, 6, '#111213'); mark(px + 14, py + 8, h - 16, '#f2c40f', '#ffffff'); text(s, px + w / 2 + 18, py + h / 2 + 1, h * .66, '#f4f4f1', FONT, 900, 'center', w - 90); }
  // the sponsors' vinyl: cut letters, no plate. A troll's mountain with a slash of road through it stands before the name
  const peak = (px, py, s, col, line) => { x.fillStyle = col; x.strokeStyle = line; for (const q of [[0, 1, .42, 0, .6, .42, .3, 1], [.42, 1, .66, .52, .78, .3, 1.16, 1]]) { x.beginPath(); for (let i = 0; i < 8; i += 2) x.lineTo(px + q[i] * s, py + q[i + 1] * s); x.closePath(); x.stroke(); x.fill(); } };
  const film = (px, py, w, h, col) => { x.clearRect(px, py, w, h); x.fillStyle = col; x.fillRect(px, py, w, h); };
  // (a thin keyline in the other tone: the car can be painted any colour in the garage, white and black included)
  const name = (px, py, size, max, sx, sy, s, col, line) => { x.strokeStyle = line; x.lineJoin = 'round'; x.lineWidth = size * .045; x.font = `italic 900 ${size}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeText('TROLLDRIV', px, py, max); peak(sx, sy, s, col, line); text('TROLLDRIV', px, py, size, col, FONT, 'italic 900', 'center', max); };
  film(0, 516, 1024, 160, 'rgba(18,18,19,.012)'); name(586, 600, 146, 850, 10, 534, 118, '#f4f4f1', '#141516');
  film(0, 684, 640, 100, 'rgba(255,255,255,.012)'); name(366, 737, 92, 536, 6, 696, 74, '#141516', '#f4f4f1');
  film(648, 684, 376, 54, 'rgba(255,255,255,.012)'); x.fillStyle = '#f2c40f'; x.beginPath(); x.arc(674, 711, 20, 0, 7); x.fill(); x.fillStyle = '#141516'; for (const dy of [-9, 0, 9]) x.fillRect(674, 709.5 + dy, 22, 3); text('NORDGLØD', 816, 713, 41, '#f4f4f1', FONT, 900, 'center', 230); text('LAMPS', 976, 714, 26, '#f2c40f', COND, 700, 'center', 80);
  film(648, 742, 376, 54, 'rgba(255,255,255,.012)'); text('RALLY TEAM', 836, 770, 44, '#f4f4f1', FONT, 'italic 900', 'center', 350);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// groups: { paint, glass } (Object3D trees whose matrices up to `model` place them in the model frame)
export function carDecals(groups, model, material) {
  const P = [], N = [], U = [], v = [0, 1, 2].map(() => new THREE.Vector3()), nn = [0, 1, 2].map(() => new THREE.Vector3()), M = new THREE.Matrix4(), NM = new THREE.Matrix3(), G = new THREE.Vector3(), e = new THREE.Vector3();
  const frames = D.map(d => { const n = new THREE.Vector3(...d.n).normalize(), r = new THREE.Vector3(0, 1, 0).cross(n).normalize(), u = n.clone().cross(r), c = new THREE.Vector3(...d.c); return { d, n, r, u, c, R: Math.hypot(...d.s) / 2 + .02 }; });
  for (const f of frames) if (f.d.rot) { const r = f.r.clone(), C = Math.cos(f.d.rot), S = Math.sin(f.d.rot); f.r.multiplyScalar(C).addScaledVector(f.u, S); f.u.multiplyScalar(C).addScaledVector(r, -S); }
  const put = (f, a, b, w, nx) => {   // a, b: 0..1 across / up the decal, w: height over its plane
    const [px, py, pw, ph] = f.d.uv; const q = f.c.clone().addScaledVector(f.r, (a - .5) * f.d.s[0]).addScaledVector(f.u, (b - .5) * f.d.s[1]).addScaledVector(f.n, w).addScaledVector(nx, .0015);
    P.push(q.x, q.y, q.z); N.push(nx.x, nx.y, nx.z); U.push((px + a * pw) / W, 1 - (py + (1 - b) * ph) / H);
  };
  for (const f of frames) if (!f.d.on) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) put(f, a, b, .004, f.n);
  for (const [kind, top] of Object.entries(groups)) top?.traverse(o => {
    if (!o.isMesh) return; const g = o.geometry, p = g.attributes.position, nr = g.attributes.normal, ix = g.index, nt = (ix ? ix.count : p.count) / 3;
    M.identity(); for (let x = o; x && x !== model; x = x.parent) { x.updateMatrix(); M.premultiply(x.matrix); } NM.getNormalMatrix(M);
    for (let t = 0; t < nt; t++) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, ix ? ix.getX(t * 3 + k) : t * 3 + k).applyMatrix4(M);
      for (const f of frames) {
        if (f.d.on !== kind) continue; const lim = f.R + v[0].distanceTo(v[1]) + v[0].distanceTo(v[2]); if (v[0].distanceTo(f.c) > lim) continue;
        G.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize(); if (G.dot(f.n) < .5) continue;
        for (let k = 0; k < 3; k++) nn[k].fromBufferAttribute(nr, ix ? ix.getX(t * 3 + k) : t * 3 + k).applyMatrix3(NM).normalize();
        let poly = v.map((q, k) => { e.subVectors(q, f.c); return { a: e.dot(f.r) / f.d.s[0] + .5, b: e.dot(f.u) / f.d.s[1] + .5, w: e.dot(f.n), n: nn[k].clone() }; });
        if (poly.some(q => Math.abs(q.w) > .09)) continue;
        for (const [key, side, at] of [['a', 1, 0], ['a', -1, 1], ['b', 1, 0], ['b', -1, 1]]) {   // Sutherland-Hodgman against the rectangle
          const out = []; for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length], da = (A[key] - at) * side, db = (B[key] - at) * side; if (da >= 0) out.push(A); if (da * db < 0) { const s = da / (da - db); out.push({ a: A.a + (B.a - A.a) * s, b: A.b + (B.b - A.b) * s, w: A.w + (B.w - A.w) * s, n: A.n.clone().lerp(B.n, s).normalize() }); } }
          poly = out; if (poly.length < 3) break;
        }
        for (let i = 1; i + 1 < poly.length; i++) for (const q of [poly[0], poly[i], poly[i + 1]]) put(f, q.a, q.b, q.w, q.n);
      }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeBoundingSphere();
  material.map = sheet();
  const m = new THREE.Mesh(g, material); m.name = 'decals'; m.renderOrder = 3; m.castShadow = false; m.receiveShadow = true; return m;   // after the glass (2): the names stand on it
}
