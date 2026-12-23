// Cendrevoir: what is fixed beside a front door. Old houses: a brass bell push in a round rose on the jamb's wall, at
// hand height. Apartment blocks: an entry intercom (interphone): a brushed steel panel with the speaker grille, a row of
// name buttons with their labels and a keypad for the door code. On about a third of the houses a meter box (the grey
// recessed electricity / gas cabinets of French facades) low on the wall a step from the door, with its little window;
// never where a pot or pumpkin stands. Placed from the house doors (T.houseDoors: the facade point, its run and normal).
export function makeHouseFront(THREE, scene, P, T, avoid = []) {
  const H = (a, b) => { const h = Math.sin(a * 53.17 + b * 197.31) * 43758.5453; return h - Math.floor(h); };
  const PL = T.plots ?? [], plots = Object.fromEntries(PL.map(p => [p.id, p]));
  const onWall = (d, s) => PL.some(pl => P.inObb(pl, d.o[0] + d.r[0] * s - d.n[0] * 0.15, d.o[1] + d.r[1] * s - d.n[1] * 0.15));   // wall behind it, not the next opening
  const doors = T.houseDoors ?? [], G = { brass: [], steel: [], grey: [], dark: [], label: [] };
  const geoAt = (list, geo, d, s, y, out) => { const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(d.r[0], 0, d.r[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(d.n[0], 0, d.n[1]));
    m.setPosition(d.o[0] + d.r[0] * s + d.n[0] * out, y, d.o[1] + d.r[1] * s + d.n[1] * out); list.push(geo.clone().applyMatrix4(m).toNonIndexed()); };
  const box = (w, h, dp) => new THREE.BoxGeometry(w, h, dp).translate(0, 0, dp / 2);
  const free = (x, z) => avoid.every(([ax, az]) => Math.hypot(x - ax, z - az) > 0.7);
  let bells = 0, phones = 0, meters = 0;
  doors.forEach((d, i) => {
    const p = plots[d.id], block = p?.style === 'block', y0 = d.y ?? 0;
    let side = ['marche-e.9', 'ilot-o-s.0', 'ilot-e-n.1', 'quai-n3.0', 'maison-tourelle'].includes(d.id) ? -1 : H(i, 1) < 0.5 ? 1 : -1,   // the mairie, school and gendarmerie have their notice board on the + side
      s = side > 0 ? d.s1 + 0.3 : d.s0 - 0.3; if (!onWall(d, s)) { side = -side; s = side > 0 ? d.s1 + 0.3 : d.s0 - 0.3; } if (!onWall(d, s)) return;
    if (block) {                                                                          // the intercom
      geoAt(G.steel, box(0.13, 0.3, 0.018), d, s, y0 + 1.35, 0);
      geoAt(G.dark, box(0.07, 0.05, 0.004), d, s, y0 + 1.44, 0.018);                       // speaker grille
      for (let k = 0; k < 6; k++) { geoAt(G.label, box(0.07, 0.016, 0.003), d, s - 0.015, y0 + 1.39 - k * 0.025, 0.018); geoAt(G.dark, box(0.012, 0.012, 0.006), d, s + 0.045, y0 + 1.39 - k * 0.025, 0.018); }
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) geoAt(G.grey, box(0.018, 0.016, 0.006), d, s - 0.025 + c * 0.025, y0 + 1.24 - r * 0.022, 0.018);   // the keypad
      phones++;
    } else {                                                                              // a brass bell push in a rose
      geoAt(G.brass, new THREE.CylinderGeometry(0.03, 0.032, 0.012, 10).rotateX(Math.PI / 2).translate(0, 0, 0.006), d, s, y0 + 1.32, 0);
      geoAt(G.grey, new THREE.CylinderGeometry(0.011, 0.011, 0.01, 8).rotateX(Math.PI / 2).translate(0, 0, 0.016), d, s, y0 + 1.32, 0);
      geoAt(G.label, box(0.08, 0.025, 0.003), d, s, y0 + 1.41, 0);                          // a name card above it
      bells++;
    }
    // the meter box: 0.42 x 0.58 m, door slightly proud of the wall, a reading window, on the far side from the bell
    if (H(i, 2) < 0.34 && !['marche-e.9', 'ilot-o-s.0', 'ilot-e-n.1'].includes(d.id)) {
      const ms = side > 0 ? d.s0 - 0.75 : d.s1 + 0.75, mx = d.o[0] + d.r[0] * ms, mz = d.o[1] + d.r[1] * ms;
      if (!free(mx, mz) || !onWall(d, ms) || !onWall(d, ms + 0.25) || !onWall(d, ms - 0.25)) return;
      geoAt(G.grey, box(0.46, 0.62, 0.025), d, ms, y0 + 0.62, 0);
      geoAt(G.grey, box(0.42, 0.58, 0.012), d, ms, y0 + 0.62, 0.025);
      geoAt(G.dark, box(0.14, 0.09, 0.004), d, ms, y0 + 0.74, 0.037);                       // the reading window
      geoAt(G.dark, box(0.03, 0.03, 0.01), d, ms + 0.16, y0 + 0.6, 0.037);                   // the triangular-key lock
      meters++;
    }
  });
  const M = { brass: new THREE.MeshPhongMaterial({ color: 0xb08a3a, shininess: 70, specular: 0x6a5a30 }), steel: new THREE.MeshPhongMaterial({ color: 0x9a9ea2, shininess: 50, specular: 0x555555 }),
    grey: new THREE.MeshLambertMaterial({ color: 0xbdbab0 }), dark: new THREE.MeshLambertMaterial({ color: 0x26282a }), label: new THREE.MeshLambertMaterial({ color: 0xece6d6 }) };
  for (const [k, list] of Object.entries(G)) {
    if (!list.length) continue;
    const pos = [], nor = []; for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(geo, M[k]); m.receiveShadow = true; scene.add(m);
  }
  return { bells, phones, meters };
}
