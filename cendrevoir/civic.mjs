// Cendrevoir: civic details. A heritage plaque on the town face of each land gate (the gate's name in French and in
// Alsatian German, its century: Alsace signs its heritage bilingual), and a recycling point (point d'apport volontaire)
// against the low garden wall at the south edge of Place du Marche: three bell banks, green for glass, yellow for
// packaging, blue for paper, with their slots, labels and lifting knobs, a couple of bottles left beside the glass bank.
import { bakeParts } from './melt.mjs';
import { makeFront } from './mairie.mjs';
import { makeVillageSchool } from './hvlife.mjs';
// the school on Rue des Jardins (the big block south-west) and the gendarmerie on the south quay: public fronts like the
// mairie's (plaque, the motto every French school must show, flags, a glazed notice board) plus their own details
const SCHOOL = { id: 'ilot-o-s.0', plaque: 'ÉCOLE PRIMAIRE', plaqueW: 2.7, plaqueY: 3.75, bandY: 7.17, bandW: 9, flags: ['fr', 'eu'],
  board: { title: 'ÉCOLE PRIMAIRE', col: '#2f6b3a', sheets: [[8, 30, 66, 70, 'Menus cantine', 10, '#fbf6e6'], [84, 28, 68, 56, 'Sortie scolaire', 6], [84, 92, 68, 50, 'Réunion parents', 5, '#e8eef8'], [8, 110, 66, 76, 'Vacances de la', 9, '#fdeede'], [84, 150, 68, 40, 'Kermesse', 3, '#eaf4e2']] } };
const GEND = { id: 'ilot-e-n.1', plaque: '', plaqueW: 2.2, plaqueY: 3.6, flags: ['fr'],
  board: { title: 'GENDARMERIE', col: '#0b2a5c', sheets: [[8, 30, 66, 60, "Horaires d'accueil", 8], [84, 28, 68, 50, 'URGENCE : 17', 4, '#fde8e8'], [84, 86, 68, 60, 'Tranquillité vacances', 6], [8, 98, 66, 88, 'AVIS DE RECHERCHE', 9, '#f3efe2'], [84, 154, 68, 36, 'Recrutement', 3, '#e6ecf6']] } };
export function makeCivic(THREE, scene, P, T, uW) {
  const fronts = [];
  // the school: children's paintings stuck inside the ground-floor windows
  SCHOOL.extra = (G, at, yaw, d) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
    for (let i = 0; i < 8; i++) { const x = i * 32; g.fillStyle = ['#fdfbf3', '#fff7d6', '#eef6ff', '#fdf0f4'][i % 4]; g.fillRect(x + 1, 1, 30, 62);
      const c = ['#e23a2a', '#2a6fe2', '#f0b51c', '#2aa64a', '#a33ad1', '#ef7a1a']; g.lineWidth = 2;
      g.fillStyle = c[i % 6]; g.beginPath(); g.arc(x + 9, 12, 5, 0, 7); g.fill();                                        // a sun
      g.fillStyle = c[(i + 2) % 6]; g.fillRect(x + 6, 34, 18, 16); g.fillStyle = c[(i + 3) % 6]; g.beginPath(); g.moveTo(x + 4, 35); g.lineTo(x + 15, 24); g.lineTo(x + 26, 35); g.fill();   // a house
      g.strokeStyle = '#2aa64a'; g.beginPath(); g.moveTo(x + 2, 56); for (let k = 0; k < 7; k++) g.lineTo(x + 3 + k * 4, 52 + (k % 2) * 4); g.stroke();   // grass
      g.fillStyle = '#333'; g.fillRect(x + 22, 40, 2, 10); g.beginPath(); g.arc(x + 23, 37, 3, 0, 7); g.fill(); }    // a stick figure
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    const m = new THREE.MeshLambertMaterial({ map: tex });
    let k = 0;
    for (const w of T.windows ?? []) {
      const q = w.q, cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][2] + q[2][2]) / 2, rx = cx - d.o[0], rz = cz - d.o[1];
      if (Math.abs(rx * d.n[0] + rz * d.n[1]) > 0.4 || Math.abs(rx * d.r[0] + rz * d.r[1]) > 11 || q[0][1] > 2) continue;
      for (const [dx, dy] of [[-0.24, 0.75], [0.2, 1.15], [-0.1, 1.55]]) {
        if ((k++ * 7) % 5 === 4) continue;
        const pg = new THREE.PlaneGeometry(0.3, 0.42), uv = pg.attributes.uv, c = k % 8;
        for (let n = 0; n < uv.count; n++) uv.setX(n, (c + uv.getX(n)) / 8);
        const p = new THREE.Mesh(pg, m), sx = rx * d.r[0] + rz * d.r[1];
        p.position.copy(at(sx + dx, q[0][1] + dy, 0.06)); p.rotation.set(0, yaw, (k % 3 - 1) * 0.05); G.add(p);
      }
    }
  };
  // the gendarmerie: the blue GENDARMERIE NATIONALE sign over the door, a blue lantern on a bracket beside it
  GEND.extra = (G, at, yaw, d, s, text) => {
    const sign = text(512, 104, (g, w, h) => { g.fillStyle = '#123a7a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e9edf3'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#ffffff'; g.font = 'bold 38px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GENDARMERIE', w / 2 + 34, 40);
      g.font = '22px sans-serif'; g.fillText('NATIONALE', w / 2 + 34, 76);
      ['#1f4fa8', '#ffffff', '#e1242a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(38 + i * 12, 82); g.quadraticCurveTo(30 + i * 14, 50, 46 + i * 12, 22 + i * 4); g.quadraticCurveTo(52 + i * 12, 54, 48 + i * 12, 82); g.fill(); }); });   // the tricolour flame
    const edge = new THREE.MeshLambertMaterial({ color: 0xd8dde4 });
    const sm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.04), [edge, edge, edge, edge, new THREE.MeshLambertMaterial({ map: sign }), edge]);
    sm.position.copy(at(s, 3.75, 0.02)); sm.rotation.y = yaw; sm.castShadow = true; G.add(sm);
    const iron = new THREE.MeshLambertMaterial({ color: 0x1e1f21 }), ls = s + 1.45;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.4), iron); arm.position.copy(at(ls, 2.75, 0.2)); arm.rotation.y = yaw; G.add(arm);
    const lt = text(64, 64, g => { g.fillStyle = '#2f62c8'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#ffffff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('GENDARMERIE', 32, 36); });
    const lm = new THREE.MeshBasicMaterial({ map: lt, color: 0xb8c8ff }), top = new THREE.MeshLambertMaterial({ color: 0x1a2438 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), [lm, lm, top, top, lm, lm]); box.position.copy(at(ls, 2.55, 0.42)); box.rotation.y = yaw; G.add(box);
  };
  fronts.push(makeFront(THREE, scene, T, uW, SCHOOL), makeFront(THREE, scene, T, uW, GEND), makeVillageSchool(THREE, scene, T, uW));
  const G = new THREE.Group(); scene.add(G);
  const stone = new THREE.MeshLambertMaterial({ color: 0xcbbfa8 });
  // gate plaques: the gateway is drawn on the plot's north face (box[1]); the plaque left of the arch
  const gates = P.LANDMARKS.filter(l => l.gate);
  const pcv = document.createElement('canvas'); pcv.width = 128; pcv.height = 64 * gates.length; const pg = pcv.getContext('2d');
  gates.forEach((l, i) => {
    const y = i * 64; pg.fillStyle = '#2f3a4a'; pg.fillRect(0, y, 128, 64); pg.strokeStyle = '#d9cfb8'; pg.lineWidth = 2; pg.strokeRect(4, y + 4, 120, 56);
    pg.fillStyle = '#efe6d0'; pg.textAlign = 'center'; pg.font = 'bold 12px serif';
    pg.fillText(l.name.toUpperCase(), 64, y + 22);
    pg.font = 'italic 10px serif'; pg.fillText(l.id === 'porte-moulin' ? 'Millertor' : 'Schleisetor', 64, y + 37);
    pg.font = '9px serif'; pg.fillText('XIVe siècle', 64, y + 51);
  });
  const ptex = new THREE.CanvasTexture(pcv); ptex.colorSpace = THREE.SRGBColorSpace; ptex.magFilter = THREE.NearestFilter;
  const pmat = new THREE.MeshLambertMaterial({ map: ptex });
  gates.forEach((l, i) => {
    const gx = (l.box[0] + l.box[2]) / 2, zf = l.box[1], side = l.id === 'porte-moulin' ? 1 : -1;   // the side of the arch with more wall
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.34, 0.05), stone); frame.position.set(gx + side * 3.45, 2.35, zf - 0.025); G.add(frame);
    const g = new THREE.PlaneGeometry(0.5, 0.26), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, (gates.length - 1 - i + uv.getY(k)) / gates.length);
    const p = new THREE.Mesh(g, pmat); p.position.set(gx + side * 3.45, 2.35, zf - 0.052); p.rotation.y = Math.PI; G.add(p);
  });
  // recycling banks: a slightly tapered body with a domed roof, a plinth ring, the lifting knob; label panels
  const lcv = document.createElement('canvas'); lcv.width = 192; lcv.height = 64; const lg = lcv.getContext('2d');
  [['VERRE', '#3b6a36'], ['EMBALLAGES', '#b8901a'], ['PAPIERS', '#2c5288']].forEach(([t, c], i) => {
    const x = i * 64; lg.fillStyle = '#f2f0e8'; lg.fillRect(x + 2, 2, 60, 60); lg.fillStyle = c; lg.fillRect(x + 2, 2, 60, 14);
    lg.fillStyle = '#ffffff'; lg.font = 'bold 9px sans-serif'; lg.textAlign = 'center'; lg.fillText(t, x + 32, 13);
    lg.fillStyle = c;
    if (i === 0) { lg.fillRect(x + 22, 28, 8, 26); lg.fillRect(x + 24, 20, 4, 9); lg.fillRect(x + 36, 34, 10, 20); }      // bottles and a jar
    else if (i === 1) { lg.fillRect(x + 16, 30, 14, 24); lg.fillRect(x + 34, 24, 8, 30); lg.beginPath(); lg.arc(x + 48, 46, 7, 0, 7); lg.fill(); }   // carton, bottle, can
    else { for (let k = 0; k < 4; k++) lg.fillRect(x + 16, 24 + k * 8, 32, 4); }                                         // paper
  });
  const ltex = new THREE.CanvasTexture(lcv); ltex.colorSpace = THREE.SRGBColorSpace; ltex.magFilter = THREE.NearestFilter;
  const lmat = new THREE.MeshLambertMaterial({ map: ltex });
  const black = new THREE.MeshLambertMaterial({ color: 0x18191a }), grey = new THREE.MeshLambertMaterial({ color: 0x6e6f6c });
  const body = new THREE.LatheGeometry([[0.001, 1.62], [0.22, 1.6], [0.42, 1.54], [0.56, 1.42], [0.6, 1.3], [0.62, 0.12], [0.6, 0.06], [0.001, 0.06]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
  const banks = [['#3f6e3a', 'glass'], ['#d6ae22', 'pack'], ['#2f5a90', 'paper']];
  const RC = P.FEATURES.find(f => f.kind === 'recycle'), x0 = RC.x - 1.38, z0 = RC.z;
  banks.forEach(([c, k], i) => {
    const B = new THREE.Group(); B.position.set(x0 + i * 1.38, 0, z0); B.rotation.y = Math.PI + (i - 1) * 0.06; G.add(B);   // openings face the square (north)
    const m = new THREE.MeshLambertMaterial({ color: c }), shell = new THREE.Mesh(body, m); shell.castShadow = true; B.add(shell);
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.62, 0.08, 20), grey); plinth.position.y = 0.04; B.add(plinth);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 6), grey); knob.position.y = 1.7; B.add(knob);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 5), grey); cap.position.y = 1.79; cap.scale.y = 0.6; B.add(cap);
    // the opening on the front (local -z after the turn faces north): round rubber collars for glass, a slot otherwise
    const op = k === 'glass' ? new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 14), black) : new THREE.Mesh(new THREE.BoxGeometry(k === 'paper' ? 0.42 : 0.3, k === 'paper' ? 0.05 : 0.16, 0.06), black);
    if (k === 'glass') op.rotation.x = Math.PI / 2;
    op.position.set(0, 1.32, 0.59); B.add(op);
    if (k === 'glass') { const op2 = op.clone(); op2.position.x = 0.28; op2.position.z = 0.53; op2.rotation.z = 0; op2.rotation.set(Math.PI / 2, 0, -0.45); B.add(op2); }
    const lab = new THREE.PlaneGeometry(0.42, 0.42), uv = lab.attributes.uv;
    for (let n = 0; n < uv.count; n++) uv.setX(n, (i + uv.getX(n)) / 3);
    const L = new THREE.Mesh(lab, lmat); L.position.set(0, 0.82, 0.618); B.add(L);
  });
  // bottles left beside the glass bank
  const bot = new THREE.LatheGeometry([[0.001, 0], [0.036, 0], [0.037, 0.2], [0.014, 0.25], [0.013, 0.3], [0.001, 0.3]].map(([r, y]) => new THREE.Vector2(r, y)), 8);
  const bm = new THREE.MeshPhongMaterial({ color: 0x2f5a26, shininess: 80, specular: 0x667766 });
  [[-0.72, 0.18, 0, 0], [-0.83, 0.1, 0, 0], [-0.7, 0.33, Math.PI / 2, 0.9]].forEach(([dx, dz, lay, yaw]) => {
    const b = new THREE.Mesh(bot, bm); b.position.set(x0 + dx, lay ? 0.036 : 0, z0 - 0.5 - dz); b.rotation.set(0, yaw, lay); G.add(b);
  });
  G.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  bakeParts(THREE, [G]);
  return { fronts, group: G, banks: banks.map((_, i) => [x0 + i * 1.38, z0]) };
}
