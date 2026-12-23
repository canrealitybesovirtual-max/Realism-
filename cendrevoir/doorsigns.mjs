// Cendrevoir: what hangs on a French shop door. Inside the glass, on a cord from a suction hook, the enamel "OUVERT /
// FERME" board, turned over by hand when the shop opens and shuts (it swings round and settles); and on the glass,
// white vinyl lettering with the shop's hours (HORAIRES, weekdays, Saturday, Sunday) taken from plan.mjs SHOPS, the
// shop's name above them. Both are children of the door leaf, so they swing with the door. Every shop door has them.
export function makeDoorSigns(THREE, P, LEAVES, SHOP, mergeGeometries) {
  const SH = P.SHOPS ?? {}, hhmm = h => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  const span = list => !list || !list.length ? 'fermé' : list.map(([a, b]) => hhmm(a) + '–' + hhmm(b)).join(' · ');
  const doors = LEAVES.filter(D => D.L.glass && SHOP.shopOf(D.I.id) && !D.I.church);
  // ---------------------------------------------------------------- the enamel board: OUVERT on one side, FERME on the other
  const bc = document.createElement('canvas'); bc.width = 256; bc.height = 224; const b = bc.getContext('2d');
  const board = (y0, word, sub, red) => {
    b.fillStyle = '#efe8d6'; b.fillRect(0, y0, 256, 112);
    b.strokeStyle = red ? '#8e1e1a' : '#1f5a32'; b.lineWidth = 7; b.strokeRect(6, y0 + 6, 244, 100); b.lineWidth = 2; b.strokeRect(14, y0 + 14, 228, 84);
    b.fillStyle = red ? '#8e1e1a' : '#1f5a32'; b.font = 'bold 44px Georgia, "Times New Roman", serif'; b.textAlign = 'center'; b.textBaseline = 'middle'; b.fillText(word, 128, y0 + 50);
    b.fillStyle = '#3a342c'; b.font = 'italic 19px Georgia, serif'; b.fillText(sub, 128, y0 + 84);
    for (let k = 0; k < 400; k++) { b.fillStyle = `rgba(90,80,60,${Math.random() * 0.07})`; b.fillRect(Math.random() * 256, y0 + Math.random() * 112, 2, 2); }
    for (const [x, y] of [[20, y0 + 18], [236, y0 + 18]]) { b.fillStyle = '#5a5248'; b.beginPath(); b.arc(x, y, 4, 0, 7); b.fill(); }   // the cord's eyelets
  };
  board(0, 'OUVERT', 'Entrez !', false); board(112, 'FERMÉ', 'À bientôt', true);
  const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace; btex.anisotropy = 4;
  const bmat = new THREE.MeshLambertMaterial({ map: btex });
  const BW = 0.3, BH = 0.13;
  const face = v0 => { const g = new THREE.PlaneGeometry(BW, BH), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * 0.5); return g; };
  // both faces of the board in one piece
  const gBoard = mergeGeometries([face(0.5).translate(0, 0, 0.0025), face(0).rotateY(Math.PI).translate(0, 0, -0.0025)]);
  const edge = new THREE.BoxGeometry(BW, BH, 0.004), emat = new THREE.MeshLambertMaterial({ color: 0x4a443c });
  const cordM = new THREE.LineBasicMaterial({ color: 0x3a342c });
  // ---------------------------------------------------------------- the hours in white vinyl, one atlas cell a shop
  const CW = 256, CH = 160, cols = 8, rows = Math.max(1, Math.ceil(doors.length / cols));
  const hc = document.createElement('canvas'); hc.width = CW * cols; hc.height = CH * rows; const h = hc.getContext('2d');
  const fit = (txt, x, y, maxW, size, style) => { let f = size; do { h.font = `${style} ${f}px Helvetica, Arial, sans-serif`; } while (h.measureText(txt).width > maxW && --f > 9); h.fillText(txt, x, y); };
  doors.forEach((D, i) => {
    const sh = SH[SHOP.shopOf(D.I.id)], x0 = (i % cols) * CW, y0 = Math.floor(i / cols) * CH;
    h.fillStyle = '#f6f4ee'; h.textAlign = 'center'; h.textBaseline = 'middle';
    let f = 25; do { h.font = `bold ${f}px Georgia, serif`; } while (h.measureText((sh.title || '').toUpperCase()).width > CW - 16 && --f > 12);
    h.fillText((sh.title || '').toUpperCase(), x0 + CW / 2, y0 + 20);
    h.fillRect(x0 + 60, y0 + 36, CW - 120, 2);
    h.font = 'bold 21px Helvetica, Arial, sans-serif'; h.fillText('HORAIRES', x0 + CW / 2, y0 + 56);
    const short = t => t.replace(/h00/g, 'h').replace(/ · /g, ' / ');
    const lines = [['Lun–Ven', span(sh.hours)], ['Samedi', span(sh.sat ?? sh.hours)], ['Dimanche', span(sh.sun)]];
    lines.forEach(([d, t], k) => { const y = y0 + 86 + k * 24; h.textAlign = 'left'; fit(d, x0 + 10, y, 76, 17, 'bold'); h.textAlign = 'right'; fit(short(t), x0 + CW - 8, y, CW - 100, 17, 'bold'); });
  });
  const htex = new THREE.CanvasTexture(hc); htex.colorSpace = THREE.SRGBColorSpace; htex.anisotropy = 4;
  const hmat = new THREE.MeshBasicMaterial({ map: htex, transparent: true, depthWrite: false, opacity: 0.97, polygonOffset: true, polygonOffsetFactor: -2 });
  // ---------------------------------------------------------------- hang them on every shop door
  const signs = [], zAx = new THREE.Vector3();
  doors.forEach((D, i) => {
    const L = D.L, w = D.w, gy0 = L.glass[0], gy1 = L.glass[1];
    zAx.set(Math.sin(D.base), 0, Math.cos(D.base));                    // the leaf's local +z in the world
    const inS = zAx.x * L.inward[0] + zAx.z * L.inward[1] > 0 ? 1 : -1;  // +1: local +z is the shop side
    // the board, hanging on its cord inside the glass, its face toward the street
    const hook = new THREE.Group(); hook.position.set(w / 2, gy1 - 0.06, inS * 0.035); D.g.add(hook);
    const piv = new THREE.Group(); hook.add(piv);
    const plate = new THREE.Group(); plate.position.y = -0.17; plate.rotation.y = inS > 0 ? Math.PI : 0; piv.add(plate);   // the OUVERT face points along -z when unturned: toward the street
    plate.add(new THREE.Mesh(gBoard, bmat), new THREE.Mesh(edge, emat));
    plate.children[1].userData.near = 9;
    const cord = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-BW / 2 + 0.03, -0.17 + BH / 2 - 0.02, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(BW / 2 - 0.03, -0.17 + BH / 2 - 0.02, 0)]);
    const cl = new THREE.Line(cord, cordM); cl.userData.near = 16; piv.add(cl);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.01, 10).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xd8dcd8, transparent: true, opacity: 0.7 }));
    cup.position.z = -inS * 0.008; hook.add(cup); cup.userData.near = 9;                        // the suction hook on the glass
    // the hours on the glass, street side, at eye height on the latch half
    const u0 = (i % cols) / cols, v0 = 1 - (Math.floor(i / cols) + 1) / rows, sg = new THREE.PlaneGeometry(0.42, 0.42 * CH / CW), uv = sg.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) / cols, v0 + uv.getY(k) / rows);
    const st = new THREE.Mesh(sg, hmat); st.position.set(w / 2, Math.min(gy1 - 0.42, 1.42), -inS * 0.006); if (inS > 0) st.rotation.y = Math.PI;
    D.g.add(st);
    signs.push({ D, hook, piv, plate, inS, open: null, turn: 0, vel: 0, flipT: 1 });
  });
  // ---------------------------------------------------------------- turned over when the shop opens or shuts: a half turn, a swing, settling
  let acc = 1;
  function update(dt, min) {
    acc += dt; const check = acc > 1; if (check) acc = 0;
    for (const s of signs) {
      if (check) { const o = SHOP.litNow(s.D.I.id, min); if (s.open === null) { s.open = o; s.turn = o ? 0 : Math.PI; } else if (o !== s.open) { s.open = o; s.flipT = 0; } }
      const want = s.open ? 0 : Math.PI;
      if (s.flipT < 1) { s.flipT = Math.min(1, s.flipT + dt / 0.7); const e = s.flipT * s.flipT * (3 - 2 * s.flipT); s.turn = s.open ? Math.PI * (1 - e) : Math.PI * e; if (s.flipT >= 1) s.vel = 2.2; }
      else { s.vel += (-(s.turn - want) * 40 - s.vel * 3.2) * dt; s.turn += s.vel * dt; }   // the cord lets it swing a little and settle
      s.piv.rotation.y = s.turn;
      s.piv.rotation.z = Math.sin(s.turn * 3) * 0.02;
    }
  }
  return { signs, update, canvas: hc };
}
