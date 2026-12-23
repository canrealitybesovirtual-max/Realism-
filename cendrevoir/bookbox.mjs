// Cendrevoir: the old France Telecom phone box on Place du Petrin, turned into a book exchange ("boite a livres") as many
// French towns did once the phones went: grey anodised aluminium frame, glazed on three sides and the door, a white roof
// cap with the old blue TELEPHONE band painted over by a hand-lettered sign, the handset gone (its bracket left), oak
// shelves screwed in with books of every size and colour, a note taped on the glass. Plan FEATURES kind 'bookbox'.
import { bakeParts } from './melt.mjs';
export function makeBookBox(THREE, scene, P, mergeGeometries) {
  const f = (P.FEATURES ?? []).find(q => q.kind === 'bookbox'); if (!f) return null;
  const R = (a, b) => { const h = Math.sin(a * 63.71 + b * 17.37) * 43758.5453; return h - Math.floor(h); };
  const G = new THREE.Group(); G.position.set(f.x, P.terrainY(f.x, f.z), f.z); G.rotation.y = Math.atan2(f.n[0], f.n[1]); scene.add(G);   // local +z = the door side
  const W = 0.96, D = 0.96, H = 2.32, fr = 0.045;                                           // outer size; frame section
  const alu = new THREE.MeshPhongMaterial({ color: 0x8e9296, shininess: 30, specular: 0x555555 }), dark = new THREE.MeshLambertMaterial({ color: 0x3a3c3f });
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; G.add(m); return m; };
  const bx = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // plinth, floor, four corner posts, top and bottom rails and a mid rail on each side, roof cap
  add(bx(W + 0.04, 0.08, D + 0.04), dark, 0, 0.04, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(bx(fr, H - 0.3, fr), alu, sx * (W - fr) / 2, 0.08 + (H - 0.3) / 2, sz * (D - fr) / 2);
  for (const y of [0.11, 0.95, H - 0.24]) { add(bx(W, 0.05, fr), alu, 0, y, -(D - fr) / 2); add(bx(fr, 0.05, D), alu, -(W - fr) / 2, y, 0); add(bx(fr, 0.05, D), alu, (W - fr) / 2, y, 0);
    add(bx(0.06, 0.05, 0.03), alu, 0, y, (D - fr) / 2); }                                  // door rails (the door itself below)
  // roof: white cap with a sloped top and the sign band all round (canvas), a drip edge
  const SC = document.createElement('canvas'); SC.width = 512; SC.height = 48; const s = SC.getContext('2d');
  s.fillStyle = '#f2f1ec'; s.fillRect(0, 0, 512, 48); s.fillStyle = '#2a4f9a'; s.fillRect(0, 6, 512, 36);       // the old blue band
  s.fillStyle = '#e8e2cf'; s.fillRect(14, 9, 484, 30);                                       // a cream board painted over it
  s.fillStyle = '#2b2a28'; s.font = 'bold 22px Georgia, serif'; s.textAlign = 'center'; s.fillText('BOÎTE À LIVRES', 256, 31);
  s.fillStyle = '#9a3a2a'; s.font = 'italic 12px Georgia, serif'; s.fillText('prenez · déposez · partagez', 440, 36);
  for (let i = 0; i < 300; i++) { s.fillStyle = `rgba(80,70,50,${R(i, 1) * 0.15})`; s.fillRect(R(i, 2) * 512, R(i, 3) * 48, 2, 1); }   // weather
  const sT = new THREE.CanvasTexture(SC); sT.colorSpace = THREE.SRGBColorSpace; sT.anisotropy = 4;
  const band = new THREE.MeshLambertMaterial({ map: sT }), white = new THREE.MeshLambertMaterial({ color: 0xeeede8 });
  const bandG = bx(W + 0.02, 0.2, D + 0.02); add(bandG, [band, band, white, white, band, band], 0, H - 0.12, 0);
  const cap = new THREE.CylinderGeometry(0.02, (W + 0.08) * Math.SQRT1_2, 0.1, 4, 1).rotateY(Math.PI / 4); add(cap, white, 0, H + 0.03, 0);
  add(bx(W + 0.08, 0.025, D + 0.08), alu, 0, H - 0.015, 0).userData.cover = 1;             // the rain stops here (rainfall.mjs)
  // glass: three walls and the door, in two panes each (above / below the mid rail), slightly smoky and scratched
  const glass = new THREE.MeshPhongMaterial({ color: 0xbfd0d6, transparent: true, opacity: 0.22, shininess: 100, specular: 0xffffff, depthWrite: false, side: THREE.DoubleSide });
  const pane = (w, h) => new THREE.PlaneGeometry(w, h);
  for (const [y0, y1] of [[0.135, 0.925], [0.975, H - 0.265]]) { const h = y1 - y0, y = (y0 + y1) / 2;
    add(pane(W - 2 * fr, h), glass, 0, y, -(D - fr) / 2);
    add(pane(D - 2 * fr, h), glass, -(W - fr) / 2, y, 0, Math.PI / 2); add(pane(D - 2 * fr, h), glass, (W - fr) / 2, y, 0, Math.PI / 2);
    add(pane(W - 0.2, h), glass, 0.03, y, (D - fr) / 2 + 0.005); }
  // the door: hinged on the left, frame stiles, a long vertical pull bar on the right
  add(bx(0.04, H - 0.36, 0.035), alu, -W / 2 + 0.1, 0.08 + (H - 0.36) / 2, D / 2 - 0.01); add(bx(0.04, H - 0.36, 0.035), alu, W / 2 - 0.06, 0.08 + (H - 0.36) / 2, D / 2 - 0.01);
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), new THREE.MeshPhongMaterial({ color: 0xc8cacc, shininess: 80 }), W / 2 - 0.12, 1.05, D / 2 + 0.035);
  for (const y of [0.95, 1.15]) add(bx(0.02, 0.02, 0.04), alu, W / 2 - 0.12, y, D / 2 + 0.015);
  // inside: the phone's empty bracket on the back, three oak shelves on the back and side walls, books on them
  add(bx(0.22, 0.32, 0.03), dark, 0, 1.45, -D / 2 + 0.06); add(bx(0.08, 0.12, 0.02), alu, 0, 1.45, -D / 2 + 0.08);
  const oak = new THREE.MeshLambertMaterial({ color: 0x9a7448 }), shelves = [0.48, 0.86, 1.24, 1.62];
  for (const y of shelves) { add(bx(W - 0.12, 0.022, 0.26), oak, 0, y, -D / 2 + 0.17); add(bx(0.24, 0.022, D - 0.5), oak, -W / 2 + 0.16, y, 0.02); }
  for (const x of [-W / 2 + 0.07, W / 2 - 0.07]) add(bx(0.022, 1.2, 0.26), oak, x, 1.06, -D / 2 + 0.17);   // uprights
  const books = [], BC = ['#7a2a26', '#2a4a6a', '#e8e2cf', '#3a5a3a', '#c8a45a', '#5a3a5a', '#2a2a2a', '#b85a2a', '#e0c8a0', '#4a6a8a', '#8a8a7a', '#c03a3a'];
  const row = (y, x0, x1, z, along) => { let t = x0; for (let k = 0; t < x1 - 0.03; k++) { const w = 0.018 + R(y * 31 + k, 1) * 0.03, h = 0.16 + R(k, y) * 0.12, d = 0.11 + R(k + 7, y) * 0.07;
      if (R(k, y * 7) < 0.07) { t += 0.05; continue; }                                    // a gap where someone took one
      const lean = R(k + 3, y) < 0.12 ? 0.25 : 0; books.push({ x: along ? t + w / 2 : x0, z: along ? z : t + w / 2, y: y + 0.011, w, h, d, along, lean, c: BC[Math.floor(R(k, y + 3) * BC.length)] }); t += w + 0.002; } };
  for (const y of shelves) { row(y, -W / 2 + 0.09, W / 2 - 0.09, -D / 2 + 0.17, true); if (y < 1.6) row(y, -D / 2 + 0.35, D / 2 - 0.16, -W / 2 + 0.16, false); }
  const bk = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), books.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  books.forEach((b, i) => { e.set(0, b.along ? 0 : Math.PI / 2, b.lean); q.setFromEuler(e); p.set(b.along ? b.x : b.z, b.y, b.along ? b.z : b.x);
    if (!b.along) p.set(-W / 2 + 0.16, b.y, b.z); bk.setMatrixAt(i, m4.compose(p, q, sc.set(b.w, b.h, b.d))); bk.setColorAt(i, c.set(b.c).multiplyScalar(0.8 + R(i, 9) * 0.25)); });
  bk.receiveShadow = true; G.add(bk);
  // a note taped inside the door glass
  const NC = document.createElement('canvas'); NC.width = 64; NC.height = 80; const n = NC.getContext('2d'); n.fillStyle = '#f6f3e8'; n.fillRect(0, 0, 64, 80);
  n.fillStyle = '#2a3a8a'; n.font = '9px sans-serif'; ['Merci de', 'laisser les', 'livres', 'au sec !', '', '- la mairie'].forEach((t, i) => n.fillText(t, 6, 14 + i * 11));
  n.fillStyle = 'rgba(230,225,190,0.8)'; n.fillRect(20, 0, 24, 5);
  const nT = new THREE.CanvasTexture(NC); nT.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(0.15, 0.19), new THREE.MeshLambertMaterial({ map: nT }), -0.18, 1.5, D / 2 - 0.03);
  bakeParts(THREE, [G]);                                                                    // 55 little boxes, 9 draws
  return { group: G, books: books.length };
}
