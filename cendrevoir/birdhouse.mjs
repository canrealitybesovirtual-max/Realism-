// Cendrevoir: nest boxes and bird feeders. Wooden tit boxes (a 32 mm hole, a sloping lid with an overhang, a back
// board strapped to the trunk) about 3 m up the churchyard trees, the boules court's planes, the oaks and every fifth
// quay plane, facing east-south-east out of the wind and rain; in the garden apple trees a seed feeder (a clear tube
// with seed, green lid and tray) and a fat ball in its net hang from a branch; a bird table on a post in two back yards.
export function makeBirdhouses(THREE, scene, P, T, crowns = []) {
  const H = (a, b) => { const h = Math.sin(a * 37.31 + b * 211.7) * 43758.5453; return h - Math.floor(h); };
  const hashI = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };   // index.html's tree scale hash
  const face = new THREE.Vector3(Math.sin(115 * Math.PI / 180), 0, -Math.cos(115 * Math.PI / 180));   // east-south-east
  const out = { wood: [], lid: [], dark: [], green: [], clear: [], seed: [], fat: [], metal: [] };
  const put = (k, geo, x, y, z, yaw) => out[k].push(geo.clone().rotateY(yaw).translate(x, y, z).toNonIndexed());
  // a box (local: back on z = 0, front toward +z)
  const boxParts = (k) => { const w = 0.15, h = 0.26, d = 0.15;
    return [['wood', new THREE.BoxGeometry(w, h, d).translate(0, 0, d / 2 + 0.02)], ['wood', new THREE.BoxGeometry(0.17, 0.42, 0.02).translate(0, -0.02, 0.01)],
      ['lid', new THREE.BoxGeometry(0.2, 0.022, 0.21).rotateX(0.22).translate(0, h / 2 + 0.025, d / 2 + 0.045)], ['dark', new THREE.CylinderGeometry(0.016, 0.016, 0.01, 10).rotateX(Math.PI / 2).translate(0, 0.05, d + 0.022)],
      ['metal', new THREE.BoxGeometry(0.03, 0.03, 0.01).translate(0, 0.16, 0.022)]]; };
  let boxes = 0, feeders = 0, tables = 0;
  P.TREES.forEach((t, i) => {
    const church = t.p[1] < -110 && t.p[0] > 40, boules = Math.abs(t.p[1] + 43.4) < 0.5, quay = Math.abs(Math.abs(t.p[1]) - 10.4) < 0.1;
    if (!(church || boules || t.kind === 'oak' || (quay && i % 5 === 2))) return;
    if (t.kind !== 'plane' && t.kind !== 'chestnut' && t.kind !== 'oak') return;
    const r = 0.85 + 0.3 * hashI(t.p[1], t.p[0]), y = P.terrainY(t.p[0], t.p[1]) + 2.8 + H(i, 1) * 0.6, tr = (t.kind === 'oak' ? 0.23 : t.kind === 'chestnut' ? 0.19 : 0.18) * r;
    const dir = face.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (H(i, 2) - 0.5) * 0.6), yaw = Math.atan2(dir.x, dir.z);
    for (const [k, g] of boxParts()) put(k, g, t.p[0] + dir.x * tr, y, t.p[1] + dir.z * tr, yaw);
    boxes++;
  });
  // feeders in the apple trees: hung 0.6-0.9 m out from the trunk on the south side, under the crown
  for (const c of crowns) {
    if (c.kind !== 'apple' || c.t.yard) continue;
    const t = c.t, g0 = P.terrainY(t.p[0], t.p[1]);
    for (let k = 0; k < 2; k++) {
      const a = 2.6 + k * 1.3 + H(t.p[0], k) * 0.5, d = 0.6 + H(k, t.p[1]) * 0.3, x = t.p[0] + Math.cos(a) * d, z = t.p[1] + Math.sin(a) * d, top = g0 + c.cy - c.ry * 0.55;
      put('metal', new THREE.CylinderGeometry(0.0015, 0.0015, 0.2, 3).translate(0, -0.1, 0), x, top, z, 0);                  // the wire
      if (k === 0) {                                                                                                         // a tube seed feeder
        put('green', new THREE.CylinderGeometry(0.035, 0.035, 0.02, 10).translate(0, -0.21, 0), x, top, z, 0);
        put('clear', new THREE.CylinderGeometry(0.03, 0.03, 0.24, 10, 1, true).translate(0, -0.34, 0), x, top, z, 0);
        put('seed', new THREE.CylinderGeometry(0.027, 0.027, 0.15, 8).translate(0, -0.385, 0), x, top, z, 0);
        put('green', new THREE.CylinderGeometry(0.055, 0.04, 0.02, 10).translate(0, -0.47, 0), x, top, z, 0);
        put('metal', new THREE.CylinderGeometry(0.002, 0.002, 0.12, 3).rotateZ(Math.PI / 2).translate(0, -0.42, 0), x, top, z, H(k, 9) * 3);   // a perch
      } else put('fat', new THREE.SphereGeometry(0.04, 8, 6).translate(0, -0.24, 0), x, top, z, 0);                            // a fat ball in its net
      feeders++;
    }
  }
  // bird tables in two back yards: a post, a tray with a raised edge and a small pitched roof on four corner posts
  for (const k of (T.kgardens ?? []).slice(0, 2)) {
    const tx = k.f[0] + k.n[0] * 1.6 + k.a[0] * (k.half - 0.9), tz = k.f[1] + k.n[1] * 1.6 + k.a[1] * (k.half - 0.9), g0 = P.terrainY(tx, tz), yaw = Math.atan2(k.n[0], k.n[1]);
    put('wood', new THREE.BoxGeometry(0.07, 1.4, 0.07).translate(0, 0.7, 0), tx, g0, tz, yaw);
    put('wood', new THREE.BoxGeometry(0.42, 0.025, 0.34).translate(0, 1.41, 0), tx, g0, tz, yaw);
    for (const [ex, ez, w, d] of [[0, 0.16, 0.42, 0.02], [0, -0.16, 0.42, 0.02], [0.2, 0, 0.02, 0.34], [-0.2, 0, 0.02, 0.34]]) put('wood', new THREE.BoxGeometry(w, 0.03, d).translate(ex, 1.44, ez), tx, g0, tz, yaw);
    for (const [ex, ez] of [[0.18, 0.14], [-0.18, 0.14], [0.18, -0.14], [-0.18, -0.14]]) put('wood', new THREE.BoxGeometry(0.02, 0.26, 0.02).translate(ex, 1.55, ez), tx, g0, tz, yaw);
    for (const s of [1, -1]) put('lid', new THREE.BoxGeometry(0.5, 0.02, 0.24).rotateX(s * 0.55).translate(0, 1.74, s * 0.1), tx, g0, tz, yaw);
    put('seed', new THREE.BoxGeometry(0.16, 0.01, 0.12).translate(0.05, 1.43, 0), tx, g0, tz, yaw);
    tables++;
  }
  const M = { wood: new THREE.MeshLambertMaterial({ color: 0x8a6a48 }), lid: new THREE.MeshLambertMaterial({ color: 0x5c4a3a }), dark: new THREE.MeshBasicMaterial({ color: 0x0c0a08 }),
    green: new THREE.MeshLambertMaterial({ color: 0x2f5a34 }), clear: new THREE.MeshPhongMaterial({ color: 0xcfdde0, transparent: true, opacity: 0.35, shininess: 90, depthWrite: false }),
    seed: new THREE.MeshLambertMaterial({ color: 0x9a7a4a }), fat: new THREE.MeshLambertMaterial({ color: 0xc8b070 }), metal: new THREE.MeshLambertMaterial({ color: 0x55585a }) };
  for (const [k, list] of Object.entries(out)) {
    if (!list.length) continue;
    const pos = [], nor = []; for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(geo, M[k]); m.castShadow = k !== 'clear'; m.receiveShadow = true; scene.add(m);
  }
  return { boxes, feeders, tables };
}
