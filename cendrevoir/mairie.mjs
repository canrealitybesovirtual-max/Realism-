// Cendrevoir: the mairie, in the grey house beside the municipal workshop on Place du Marche (plot marche-e.9), as in
// many small communes: a sandstone plaque with MAIRIE over the door, the motto LIBERTE EGALITE FRATERNITE on a band
// between the first and second floors, two flags (the tricolour and the European flag) on staffs fanned out from an
// iron bracket over the door and hanging limp or lifting in the gusts (shared wind uniform), and a glazed municipal
// notice board on the pier beside the door with the week's notices pinned in it.
const MAIRIE = { id: 'marche-e.9', plaque: 'MAIRIE', plaqueW: 1.5, plaqueY: 3.62, bandY: 6.55, bandW: 8.1, flags: ['fr', 'eu'],
  board: { title: 'AFFICHAGE MUNICIPAL', col: '#1f3b7a', sheets: [[8, 30, 66, 80, 'ARRÊTÉ MUNICIPAL', 11], [84, 28, 68, 58, 'CONSEIL MUNICIPAL', 7], [84, 94, 68, 46, 'Collecte des', 5, '#e7f0e0'], [8, 120, 66, 66, 'ÉTAT CIVIL', 8], [84, 148, 68, 42, 'Marché du vendredi', 4, '#fbf1d4']] } };
import { bakeParts } from './melt.mjs';
import { WINDGLSL } from './wind.mjs';
export const makeMairie = (THREE, scene, T, uW) => makeFront(THREE, scene, T, uW, MAIRIE);
// a public building's front from a house door (T.houseDoors): C = { id, plaque, plaqueW, plaqueY, band (motto) at bandY, bandW,
// flags ['fr', 'eu'] or ['fr'], base (the street's height, if not 0), out (how far the upper floor juts), board { title, col, sheets }, plaqueCol / plaqueInk for a painted panel, extra(G, at, yaw, d) }
export function makeFront(THREE, scene, T, uW, C) {
  const d = (T.houseDoors ?? []).find(q => q.id === C.id); if (!d) return null;
  const s = (d.s0 + d.s1) / 2, at = (ss, y, o) => new THREE.Vector3(d.o[0] + d.r[0] * ss + d.n[0] * (o + (y > 2.6 ? C.out ?? 0 : 0)), y + (C.base ?? 0), d.o[1] + d.r[1] * ss + d.n[1] * (o + (y > 2.6 ? C.out ?? 0 : 0)));
  const G = new THREE.Group(); scene.add(G);
  const yaw = Math.atan2(d.n[0], d.n[1]);                                   // a plane facing out of the facade
  const text = (w, h, draw) => { const C = document.createElement('canvas'); C.width = w; C.height = h; draw(C.getContext('2d'), w, h); const t = new THREE.CanvasTexture(C); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const slab = (ss, y, w, h, depth, tex, edge) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), [edge, edge, edge, edge, new THREE.MeshLambertMaterial({ map: tex }), edge]);
    m.position.copy(at(ss, y, depth / 2)); m.rotation.y = yaw; m.castShadow = true; m.receiveShadow = true; G.add(m); return m; };
  const stone = new THREE.MeshLambertMaterial({ color: 0xc9b89a });
  const carve = (g, w, h, txt, px, track) => { g.fillStyle = '#cdbd9f'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / 6; i++) { const v = 180 + Math.random() * 40; g.fillStyle = `rgba(${v},${v * 0.93},${v * 0.8},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    g.font = `${px}px "Times New Roman", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = track;
    g.fillStyle = 'rgba(70,52,30,0.85)'; g.fillText(txt, w / 2 + 1, h / 2 + 1, w - 36);                       // the cut's shadow
    g.fillStyle = '#b88a2e'; g.fillText(txt, w / 2, h / 2, w - 36); };                                     // gilt in the letters
  // MAIRIE over the door: 1.5 x 0.42 m, a moulded frame
  const pw = Math.round(C.plaqueW * 256);
  if (C.plaque) slab(s, C.plaqueY, C.plaqueW, 0.42, 0.05, text(pw, 108, (g, w, h) => { carve(g, w, h, C.plaque, 74, '14px'); g.strokeStyle = 'rgba(120,100,70,0.8)'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12); }), stone);
  // the motto on a band across the facade between the first and second floors
  if (C.bandY) slab(0, C.bandY, C.bandW, 0.3, 0.04, text(1024, 38, (g, w, h) => carve(g, w, h, 'LIBERTÉ  ·  ÉGALITÉ  ·  FRATERNITÉ', 26, '6px')), stone);   // centred on the facade
  // the flags: an iron bracket over the plaque, two staffs rising 40 deg out of the wall and fanned 32 deg apart
  const iron = new THREE.MeshLambertMaterial({ color: 0x1e1f21 }), white = new THREE.MeshLambertMaterial({ color: 0xdedcd6 }), gilt = new THREE.MeshPhongMaterial({ color: 0xc09030, shininess: 60 });
  const base = at(s, C.plaqueY + 0.48, 0.04), br = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.06), iron); br.position.copy(base); br.rotation.y = yaw; G.add(br);
  const out = new THREE.Vector3(d.n[0], 0, d.n[1]), side = new THREE.Vector3(d.r[0], 0, d.r[1]), staffs = [];
  for (const [k, fan] of (C.flags.length > 1 ? [[0, -0.28], [1, 0.28]] : [[0, 0]])) {
    const dir = out.clone().multiplyScalar(Math.cos(0.7) * Math.cos(fan)).add(side.clone().multiplyScalar(Math.cos(0.7) * Math.sin(fan))).add(new THREE.Vector3(0, Math.sin(0.7), 0)).normalize();
    const L = 1.9, a = base.clone().add(side.clone().multiplyScalar(fan > 0 ? 0.12 : fan < 0 ? -0.12 : 0)), b = a.clone().addScaledVector(dir, L);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, L, 8).translate(0, L / 2, 0), white); st.position.copy(a); st.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); st.castShadow = true; G.add(st);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 8), gilt); tip.position.copy(b).addScaledVector(dir, 0.06); tip.quaternion.copy(st.quaternion); G.add(tip);   // the gilt spear point
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), iron); sock.position.copy(a).addScaledVector(dir, 0.07); sock.quaternion.copy(st.quaternion); G.add(sock);
    staffs.push({ k, a: a.clone().addScaledVector(dir, 0.95), dir });          // the hoist runs 0.8 m up the staff from here
  }
  // cloth: a grid per flag; hoist edge on the staff (u = 0), the fly hangs down and away; bent on the GPU by the wind
  const cv = text(192, 64, (g) => { ['#0055a4', '#ffffff', '#ef4135'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 32, 0, 32, 64); });
    g.fillStyle = '#003399'; g.fillRect(96, 0, 96, 64); g.fillStyle = '#ffcc00';
    for (let k = 0; k < 12; k++) { const an = k / 12 * 6.2832, x = 144 + Math.sin(an) * 21, y = 32 - Math.cos(an) * 21; g.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? 1.6 : 3.8, b2 = j / 10 * 6.2832 - Math.PI / 2; g.lineTo(x + Math.cos(b2) * r, y + Math.sin(b2) * r); } g.fill(); } });
  cv.magFilter = THREE.NearestFilter;
  const NU = 10, NV = 12, pos = [], uv = [], aF = [], aH = [], aD = [], idx = [];
  for (const f of staffs) { const base0 = pos.length / 3;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { pos.push(f.a.x, f.a.y, f.a.z); uv.push((f.k * 96 + (i / NU) * 96) / 192, 1 - j / NV); aF.push(i / NU, j / NV, f.k * 2.1, 0); aD.push(f.dir.x, f.dir.y, f.dir.z); }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = base0 + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, e = c + 1; idx.push(a, c, b, b, c, e); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aF', new THREE.Float32BufferAttribute(aF, 4)); geo.setAttribute('aD', new THREE.Float32BufferAttribute(aD, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ map: cv, side: THREE.DoubleSide });
  // hoist: 0.8 m along the staff (v); fly: 1.2 m hanging straight down from the staff (u = 0 at the staff), with folds that
  // deepen toward the free edge, swinging out with the wind and the gusts (a flag on a slanted staff mostly hangs)
  mat.onBeforeCompile = sh => { sh.uniforms.uW = uW; sh.uniforms.uWind = uW.rec.uWind; sh.uniforms.uWi = uW.rec.uWi; sh.uniforms.uWF = uW.fold;
    sh.vertexShader = WINDGLSL + `uniform vec4 uW; uniform float uWF; attribute vec4 aF; attribute vec3 aD;\n` + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `float t = uW.x, wq = max(windAt((modelMatrix * vec4(position, 1.0)).xz).y, 0.0), gst = 1.4 * wq / (wq + 3.2), u = aF.x, v = aF.y;
        vec3 down = vec3(0.0, -1.0, 0.0), hor = normalize(cross(aD, down)), wind = vec3(uW.y, 0.0, uW.z);
        float swing = (0.15 + 0.5 * gst) * (0.6 + 0.4 * sin(t * 0.9 + aF.z)) * sign(dot(hor, wind));
        float fold = 0.06 * u * sin(v * 11.0 + u * 3.0 - uWF + aF.z) * (0.4 + gst);
        vec3 hang = normalize(down + hor * swing);
        vec3 fO = aD * (0.8 * (1.0 - v)) + hang * (1.2 * u) + hor * fold;   // 2:3, the hoist (0.8 m) on the staff
        vec3 objectNormal = normalize(hor + down * 0.0 + aD * 0.0 - hang * fold * 3.0);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + fO;'); };
  mat.customProgramCacheKey = () => 'mairieflags3';
  const cloth = new THREE.Mesh(geo, mat); cloth.frustumCulled = false; cloth.receiveShadow = true; cloth.castShadow = true; G.add(cloth);
  // the notice board on the pier beside the door: oak frame, glass door with a lock, cork, notices
  const nb = text(160, 200, g => { g.fillStyle = '#a57b4c'; g.fillRect(0, 0, 160, 200); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(70,45,20,${Math.random() * 0.3})`; g.fillRect(Math.random() * 160, Math.random() * 200, 1, 1); }
    g.fillStyle = C.board.col; g.fillRect(0, 0, 160, 22); g.fillStyle = '#ffffff'; g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillText(C.board.title, 80, 15, 150);
    const sheet = (x, y, w, h, title, lines, col = '#f7f5ee') => { g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x + 2, y + 2, w, h); g.fillStyle = col; g.fillRect(x, y, w, h);
      g.fillStyle = '#c02a2a'; g.beginPath(); g.arc(x + w / 2, y + 3, 2, 0, 6.3); g.fill(); g.fillStyle = '#222'; g.font = 'bold 7px sans-serif'; g.textAlign = 'left'; g.fillText(title, x + 4, y + 13);
      g.fillStyle = '#666'; for (let k = 0; k < lines; k++) g.fillRect(x + 4, y + 19 + k * 5, w - 8 - (k * 7) % 12, 1.5); };
    for (const a of C.board.sheets) sheet(...a); });
  const nbW = 0.78, nbH = 0.98, ss = d.s1 + 0.57;                             // centred on the 1.15 m pier between the door and the first window
  const frame = new THREE.MeshLambertMaterial({ color: 0x4e3a26 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(nbW, nbH, 0.07), [frame, frame, frame, frame, new THREE.MeshLambertMaterial({ map: nb }), frame]); board.position.copy(at(ss, 1.62, 0.035)); board.rotation.y = yaw; board.castShadow = true; G.add(board);
  const gl = new THREE.Mesh(new THREE.PlaneGeometry(nbW - 0.08, nbH - 0.08), new THREE.MeshPhongMaterial({ color: 0xcfe0e6, transparent: true, opacity: 0.18, shininess: 120, specular: 0xffffff, depthWrite: false }));
  gl.position.copy(at(ss, 1.62, 0.073)); gl.rotation.y = yaw; G.add(gl);
  C.extra?.(G, at, yaw, d, s, text);
  bakeParts(THREE, [G]);
  return { at: [d.o[0], d.o[1]] };
}
