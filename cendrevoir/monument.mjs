// Cendrevoir: the war memorial's details (the stonework is in build.mjs, FEATURES kind 'monument').
// Polished black granite tablets with gilt capitals on the four faces of the die (front: the dedication; sides: the dead of
// 1914-1918, many from the same families; back: 1939-1945 and the civilian victims), a bronze croix de guerre with crossed
// swords and a palm on the obelisk, iron chains hanging between the corner posts, and a laurel wreath with a tricolour
// ribbon leaning on the front step.
import { bakeParts } from './melt.mjs';
export function makeMonument(THREE, scene, P) {
  const f = (P.FEATURES ?? []).find(q => q.kind === 'monument'); if (!f) return null;
  const R = (a, b) => { const h = Math.sin(a * 78.233 + b * 12.9898) * 43758.5453; return h - Math.floor(h); };
  // ------------------------------------------------ tablets: one 1024 x 256 canvas, four 256 px cells
  const C = document.createElement('canvas'); C.width = 1024; C.height = 256; const g = C.getContext('2d');
  const W1 = ['BAUMANN Joseph', 'BAUMANN Charles', 'BLOCH Simon', 'ERHARD Louis', 'FRITSCH Albert', 'FRITSCH Eugène', 'GERBER Paul', 'HERTZ Émile', 'HUBER Xavier', 'KIEFFER Alphonse',
    'KLEIN Pierre', 'KLEIN Jean', 'LANG Antoine', 'MEYER Lucien', 'MULLER Camille', 'MULLER Auguste', 'RITTER Georges', 'SCHAEFFER Michel', 'SCHMITT Florent', 'STOLL René', 'WEISS Henri',
    'WENDLING Robert', 'WOLF Aloyse', 'ZIMMERMANN Frédéric'];
  const W2 = ['ADAM Marcel', 'GERBER André', 'HUBER Joseph', 'KIEFFER Paul', 'MEYER Roger', 'STOLL Marcel', 'WEISS Charles'], CIV = ['BRAUN Marie', 'FRITSCH Anne', 'LANG Lucie'];
  const cell = (k, draw) => { g.save(); g.translate(k * 256, 0);
    const gr = g.createLinearGradient(0, 0, 256, 256); gr.addColorStop(0, '#1a1b1e'); gr.addColorStop(0.5, '#0e0f11'); gr.addColorStop(1, '#17181b'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { g.fillStyle = R(i, k) < 0.5 ? 'rgba(80,84,92,0.35)' : 'rgba(0,0,0,0.4)'; g.fillRect(R(k, i) * 256, R(i + 9, k) * 256, 1, 1); }   // granite grain
    g.strokeStyle = '#9a7a3a'; g.lineWidth = 2; g.strokeRect(9, 9, 238, 238);                                // gilt border line
    g.fillStyle = '#c9a24a'; g.textAlign = 'center'; draw(); g.restore(); };
  const T = (txt, x, y, px, w = 'normal') => { g.font = `${w} ${px}px "Times New Roman", Georgia, serif`; g.fillText(txt, x, y); };
  const list = (names, x, y0, dy, px = 11) => names.forEach((n, i) => { g.textAlign = 'left'; T(n, x, y0 + i * dy, px); g.textAlign = 'center'; });
  cell(0, () => { T('À NOS MORTS', 128, 82, 30, 'bold'); g.fillRect(78, 104, 100, 2); T('1914', 74, 158, 30); T('1918', 182, 158, 30); g.fillRect(118, 150, 20, 2);
    T('LA COMMUNE DE CENDREVOIR', 128, 206, 13); T('RECONNAISSANTE', 128, 226, 13); });
  cell(1, () => { T('1914 - 1918', 128, 36, 18, 'bold'); list(W1.slice(0, 12), 44, 62, 15.5); });
  cell(2, () => { T('1914 - 1918', 128, 36, 18, 'bold'); list(W1.slice(12), 44, 62, 15.5); });
  cell(3, () => { T('1939 - 1945', 128, 36, 18, 'bold'); list(W2, 44, 62, 15.5); T('VICTIMES CIVILES', 128, 190, 12, 'bold'); list(CIV, 44, 208, 14.5, 10); });
  const tex = new THREE.CanvasTexture(C); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const tabMat = new THREE.MeshPhongMaterial({ map: tex, shininess: 90, specular: 0x3a3a3a });
  const edgeMat = new THREE.MeshPhongMaterial({ color: 0x141518, shininess: 90, specular: 0x3a3a3a });
  const G = new THREE.Group(); G.position.set(f.x, 0, f.z); scene.add(G);
  // the die is 1.3 m square (x, z +-0.65), 0.7..1.96 m; a tablet 0.92 x 0.92 m stands 18 mm proud on each face
  const faces = [[-1, 0, 0], [0, -1, 1], [0, 1, 2], [1, 0, 3]];                 // [nx, nz, cell]: front (west), north, south, back (east)
  for (const [nx, nz, k] of faces) {
    const yaw = Math.atan2(nx, nz), y = 1.33, d = 0.65;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.018), edgeMat); slab.position.set(nx * (d + 0.009), y, nz * (d + 0.009)); slab.rotation.y = yaw; G.add(slab);
    const pl = new THREE.PlaneGeometry(0.92, 0.92), uv = pl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 4);
    const m = new THREE.Mesh(pl, tabMat); m.position.set(nx * (d + 0.0185), y, nz * (d + 0.0185)); m.rotation.y = yaw; G.add(m);
    for (const sx of [-0.4, 0.4]) for (const sy of [-0.4, 0.4]) { const r = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4, 0, 6.3, 0, 1.6), new THREE.MeshPhongMaterial({ color: 0x8a6a2a, shininess: 60 }));   // brass rosette screws
      r.rotation.x = Math.PI / 2; r.position.set(0, 0, 0); const o = new THREE.Object3D(); o.position.set(nx * (d + 0.018) + Math.cos(yaw) * sx, y + sy, nz * (d + 0.018) - Math.sin(yaw) * sx); o.rotation.y = yaw; o.add(r); G.add(o); }
  }
  // ------------------------------------------------ bronze: croix de guerre (cross patee), crossed swords, a palm, on the obelisk front
  const bronze = new THREE.MeshPhongMaterial({ color: 0x4f6a52, shininess: 25, specular: 0x334433 });   // verdigris over brown
  const bronzeDark = new THREE.MeshPhongMaterial({ color: 0x3a3426, shininess: 40, specular: 0x443a22 });
  const B = new THREE.Group();
  const cs = new THREE.Shape(); { const a = 0.13, b = 0.035, c = 0.075;                     // cross patee: four arms flaring outward
    cs.moveTo(-b, b); cs.lineTo(-c, a); cs.lineTo(c, a); cs.lineTo(b, b); cs.lineTo(a, c); cs.lineTo(a, -c); cs.lineTo(b, -b); cs.lineTo(c, -a); cs.lineTo(-c, -a); cs.lineTo(-b, -b); cs.lineTo(-a, -c); cs.lineTo(-a, c); cs.closePath(); }
  const cross = new THREE.Mesh(new THREE.ExtrudeGeometry(cs, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 }), bronze); B.add(cross);
  const medal = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 16).rotateX(Math.PI / 2).translate(0, 0, 0.02), bronzeDark); B.add(medal);
  for (const s of [-1, 1]) {                                                                // crossed swords behind the cross, hilts down
    const sw = new THREE.Group(), blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.42, 0.008), bronze); blade.position.y = 0.06; sw.add(blade);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.012, 0.012), bronzeDark); guard.position.y = -0.15; sw.add(guard);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 6), bronzeDark); grip.position.y = -0.19; sw.add(grip);
    sw.rotation.z = s * 0.62; sw.position.z = -0.006; B.add(sw); }
  const leafG = new THREE.SphereGeometry(1, 6, 4).scale(0.012, 0.034, 0.006);                // the palm under the cross
  for (let i = 0; i < 14; i++) { const t = i / 13, side = i % 2 ? 1 : -1, l = new THREE.Mesh(leafG, bronze);
    l.position.set(side * (0.03 + 0.02 * Math.sin(t * 3)), -0.17 - t * 0.2, 0.004); l.rotation.z = side * (0.9 - t * 0.3); B.add(l); }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.24, 5), bronze); stem.position.set(0, -0.26, 0); B.add(stem);
  { const y = 3.4, r0 = 0.38, r1 = 0.24, t = (y - 2.56) / 3.54, hr = r0 + (r1 - r0) * t, tilt = Math.atan((r0 - r1) / 3.54);
    B.position.set(-hr - 0.002, y, 0); B.rotation.set(0, -Math.PI / 2, 0); B.rotateX(-tilt); G.add(B); }
  // ------------------------------------------------ chains: links on a catenary between the corner post tops, a ring on each post
  const W2h = f.w / 2 - 0.2, link = new THREE.TorusGeometry(0.02, 0.0055, 4, 8).scale(1.45, 1, 1), iron = new THREE.MeshLambertMaterial({ color: 0x232426 });
  const pts = [], corners = [[-W2h, -W2h], [W2h, -W2h], [W2h, W2h], [-W2h, W2h]];
  for (let k = 0; k < 4; k++) { const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4], L = Math.hypot(bx - ax, bz - az) - 0.26, n = Math.round(L / 0.052), dx = (bx - ax) / (L + 0.26), dz = (bz - az) / (L + 0.26);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, s = 0.13 + u * L, sag = 0.16 * 4 * u * (1 - u); pts.push([ax + dx * s, 0.74 - sag, az + dz * s, Math.atan2(dz, dx), i % 2, 0.16 * 4 * (1 - 2 * u) / L]); } }
  const ch = new THREE.InstancedMesh(link, iron, pts.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  pts.forEach((t, i) => { e.set(t[4] ? Math.PI / 2 : 0, -t[3], -Math.atan(t[5]) * 0, 'YXZ'); e.set(0, -t[3], 0); q.setFromEuler(e);
    const slope = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.atan(-t[5]));
    const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), t[4] ? Math.PI / 2 : 0);
    q.multiply(slope).multiply(roll); ch.setMatrixAt(i, m4.compose(p.set(t[0], t[1], t[2]), q, one)); });
  ch.castShadow = true; G.add(ch);
  for (const [cx, cz] of corners) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 4, 10), iron); ring.position.set(cx - Math.sign(cx) * 0.125, 0.76, cz); ring.rotation.y = Math.PI / 2; G.add(ring);
    const r2 = ring.clone(); r2.position.set(cx, 0.76, cz - Math.sign(cz) * 0.125); r2.rotation.y = 0; G.add(r2); }
  // ------------------------------------------------ the wreath: laurel leaves round a ring, a tricolour ribbon, leaning on the front step
  const WR = new THREE.Group(), leaf = new THREE.SphereGeometry(1, 5, 3).scale(0.018, 0.045, 0.008);
  const laurel = new THREE.MeshPhongMaterial({ color: 0x2f4a26, shininess: 35, specular: 0x223322 }), laurel2 = new THREE.MeshPhongMaterial({ color: 0x3d5a2e, shininess: 35, specular: 0x223322 });
  const LN = 150, lm = new THREE.InstancedMesh(leaf, laurel, LN), lm2 = new THREE.InstancedMesh(leaf, laurel2, LN);
  for (let i = 0; i < LN * 2; i++) { const a = (i / (LN * 2)) * 6.283 + R(i, 1) * 0.05, rr = 0.26 + (R(i, 2) - 0.5) * 0.09, z = (R(i, 3) - 0.5) * 0.07;
    e.set((R(i, 4) - 0.5) * 0.8, (R(i, 5) - 0.5) * 0.8, a + 0.6 + (R(i, 6) - 0.5) * 0.6); q.setFromEuler(e);
    (i % 2 ? lm2 : lm).setMatrixAt(i >> 1, m4.compose(p.set(Math.cos(a) * rr, Math.sin(a) * rr, z), q, one)); }
  WR.add(lm, lm2);
  const TRI = ['#1f3a8a', '#f2f0ea', '#c4232b'];                                            // the ribbon: a bow at the bottom, two tails
  TRI.forEach((c, k) => { const mat = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const tail = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.15), mat); tail.position.set(s * 0.06 + (k - 1) * 0.022, -0.27, 0.045 + s * 0.002); tail.rotation.z = s * 0.18; WR.add(tail); }
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 3, 8, Math.PI), mat); bow.position.set((k - 1) * 0.02, -0.27, 0.05); bow.scale.set(1.2, 0.6, 1); WR.add(bow); });
  WR.position.set(-1.45, 0.46, 0.15); WR.rotation.set(0, -Math.PI / 2, 0); WR.rotateX(-0.28); G.add(WR);   // against the first step's riser, its foot on the platform
  G.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  bakeParts(THREE, [G]);
  return { group: G, links: pts.length, chain: iron, top: 0.74 + P.terrainY(f.x, f.z) };
}
