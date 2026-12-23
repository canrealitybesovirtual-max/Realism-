// Cendrevoir: the boules court (terrain de petanque) along the quiet south edge of Place du Petrin, under three plane trees
// with two benches for those watching (plan FEATURES kind 'boules', TREES, BENCHES). A 13 x 4 m bed of fine stabilised
// sand-gravel edged with treated timber boards on edge and corner stakes; the throwing circle scratched at the west end,
// dents where boules landed toward the east end, raked smoother down the middle; a small sign of the Amicale bouliste.
import { bakeParts } from './melt.mjs';
import { wets } from './wet.mjs';
export function makeBoules(THREE, scene, P) {
  const f = (P.FEATURES ?? []).find(q => q.kind === 'boules'); if (!f) return null;
  const R = (a, b) => { const h = Math.sin(a * 41.17 + b * 93.71) * 43758.5453; return h - Math.floor(h); };
  const x0 = f.x - f.w / 2, x1 = f.x + f.w / 2, z0 = f.z - f.d / 2, z1 = f.z + f.d / 2, y = P.terrainY(f.x, f.z);
  // the bed: one canvas for the whole court (8 px per 10 cm), warm grey-beige grit, scuffed paths, landing dents, the circle
  const PX = 80, C = document.createElement('canvas'); C.width = Math.round(f.w * PX / 4); C.height = Math.round(f.d * PX / 4); const g = C.getContext('2d'), sx = C.width / f.w, sz = C.height / f.d;
  g.fillStyle = '#b3a487'; g.fillRect(0, 0, C.width, C.height);
  for (let i = 0; i < C.width * C.height * 0.9; i++) { const v = 0.78 + R(i, 1) * 0.4, x = R(i, 2) * C.width, z = R(i, 3) * C.height;
    g.fillStyle = R(i, 4) < 0.08 ? `rgba(240,232,214,0.9)` : `rgb(${(170 * v) | 0},${(155 * v) | 0},${(126 * v) | 0})`; g.fillRect(x, z, 1, 1); }
  const blot = (cx, cz, r, rgba) => { g.fillStyle = rgba; g.beginPath(); g.ellipse((cx - x0) * sx, (cz - z0) * sz, r * sx, r * sz * 0.9, R(cx, cz) * 3, 0, 6.3); g.fill(); };
  for (let i = 0; i < 90; i++) blot(x0 + 0.8 + R(i, 5) * (f.w - 1.6), f.z + (R(i, 6) - 0.5) * 1.6, 0.2 + R(i, 7) * 0.3, 'rgba(90,78,60,0.07)');   // trodden lane down the middle
  for (let i = 0; i < 26; i++) { const cx = x1 - 1.2 - Math.pow(R(i, 8), 1.5) * 4.5, cz = f.z + (R(i, 9) - 0.5) * 2.4;    // landing dents: a dark crescent and a pale lip
    blot(cx, cz, 0.04, 'rgba(70,58,42,0.55)'); blot(cx + 0.02, cz + 0.015, 0.03, 'rgba(225,212,186,0.5)'); }
  const X = x => (x - x0) * sx, Z = z => (z - z0) * sz, cx = x0 + 1.0, cz = f.z + 0.2;
  g.strokeStyle = 'rgba(80,66,48,0.6)'; g.lineWidth = 1; g.beginPath(); g.ellipse(X(cx), Z(cz), 0.25 * sx, 0.25 * sz, 0, 0, 6.3); g.stroke();   // the throwing circle, scratched with a heel
  g.strokeStyle = 'rgba(80,66,48,0.25)'; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(X(cx - 0.4), Z(cz + k * 0.31)); g.lineTo(X(cx + 0.4), Z(cz + k * 0.33)); g.stroke(); }   // scuffs either side
  const tex = new THREE.CanvasTexture(C); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.magFilter = THREE.NearestFilter;
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(f.w - 0.1, f.d - 0.1).rotateX(-Math.PI / 2), wets(new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 }), 0.4, true));
  bed.position.set(f.x, y + 0.006, f.z); bed.receiveShadow = true; scene.add(bed);
  // edging: treated pine boards on edge (15 x 5 cm), stakes at the corners and every 2 m, greyed and checked by the weather
  bed.material.defines = { SN_GND: '0.5' };                                   // snow lies on it as on the setts round it
  const wood = wets(new THREE.MeshLambertMaterial({ color: 0x6b5a44 }), 0.35), parts = [], post = [];
  const board = (ax, az, bx, bz) => parts.push([ax, az, bx, bz]);
  board(x0, z0, x1, z0); board(x0, z1, x1, z1); board(x0, z0, x0, z1); board(x1, z0, x1, z1);
  for (const [ax, az, bx, bz] of parts) { const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2));
    for (let k = 0; k <= n; k++) post.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
  const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.15, 0.05).translate(0, 0.075 - 0.03, 0), wood, parts.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  parts.forEach(([ax, az, bx, bz], i) => { q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(bz - az, bx - ax)); bm.setMatrixAt(i, m4.compose(p.set((ax + bx) / 2, y, (az + bz) / 2), q, s.set(Math.hypot(bx - ax, bz - az) + 0.05, 1, 1)));
    bm.setColorAt(i, c.setRGB(1, 1, 1).multiplyScalar(0.85 + R(i, 11) * 0.25)); });
  bm.castShadow = true; bm.receiveShadow = true; scene.add(bm);
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.2, 0.07).translate(0, 0.07, 0), wood, post.length);
  post.forEach(([px, pz], i) => { pm.setMatrixAt(i, m4.compose(p.set(px + (px > f.x ? 0.06 : px < f.x ? -0.06 : 0) * (Math.abs(px - x0) < 0.01 || Math.abs(px - x1) < 0.01 ? 1 : 0), y, pz + (pz > f.z ? 0.06 : -0.06) * (Math.abs(pz - z0) < 0.01 || Math.abs(pz - z1) < 0.01 ? 1 : 0)), q.identity(), s.set(1, 1, 1)));
    pm.setColorAt(i, c.setRGB(0.8, 0.78, 0.74).multiplyScalar(0.85 + R(i, 12) * 0.2)); });
  pm.castShadow = true; scene.add(pm);
  // the club's sign on a post at the west end, facing the square
  const SC = document.createElement('canvas'); SC.width = 128; SC.height = 64; const t = SC.getContext('2d');
  t.fillStyle = '#2f5a3a'; t.fillRect(0, 0, 128, 64); t.strokeStyle = '#e8e2cf'; t.lineWidth = 2; t.strokeRect(4, 4, 120, 56);
  t.fillStyle = '#e8e2cf'; t.textAlign = 'center'; t.font = 'bold 13px Georgia, serif'; t.fillText('TERRAIN DE', 64, 24); t.fillText('PÉTANQUE', 64, 39); t.font = 'italic 9px Georgia, serif'; t.fillText('Amicale bouliste du Val', 64, 54);
  const st = new THREE.CanvasTexture(SC); st.colorSpace = THREE.SRGBColorSpace;
  const sg = new THREE.Group(); sg.position.set(x0 - 0.35, y, z1 - 0.4); sg.rotation.y = -Math.PI / 2 - 0.35; scene.add(sg);   // turned toward the square's middle
  const sp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.25, 0.06).translate(0, 0.625, 0), wood); sp.castShadow = true; sg.add(sp);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.21, 0.02), [wood, wood, wood, wood, new THREE.MeshLambertMaterial({ map: st }), wood]); plate.position.set(0, 1.12, 0.04); plate.castShadow = true; sg.add(plate); bakeParts(THREE, [sg]);
  return { boards: parts.length, posts: post.length };
}
