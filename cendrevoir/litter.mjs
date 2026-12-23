// Cendrevoir: litter where people really leave it (no people in the town, only their traces).
// - Cigarette ends: beside the doors of the bars, cafes and the tabac (smokers stand to the side of the door, ends
//   collect along the kerb), under and in front of some quay benches, round the litter bins, washed to the drain grates.
// - Chewing gum: flattened grey-black spots on the pavement in front of the cafe, the tabac, the cinema, the bar.
// - Paper: cinema ticket stubs, tabac receipts and scratch cards, a crumpled ball by some bins, a bakery paper twist.
// - Crown caps outside the bars.
// Every piece is real size (a cigarette end 4.4 cm, a gum spot 1-3 cm), instanced, its own turn, tint and wear.
export function makeLitter(THREE, scene, P, T, M, mergeGeometries, grates = []) {
  const H = (a, b) => { const h = Math.sin(a * 91.37 + b * 47.13) * 24634.6345; return h - Math.floor(h); };
  const PL = T.plots ?? [], props = P.PROPS ?? [];
  const onPave = (x, z) => PL.some(pl => pl.pave > 0 && P.inObb(pl, x, z, pl.pave));
  const yAt = (x, z) => P.terrainY(x, z) + (onPave(x, z) ? 0.12 : 0);
  const free = (x, z, r = 0.03) => Math.abs(z) > P.CANAL.wharf + P.CANAL.parapetT + 0.08 && !PL.some(pl => P.inObb(pl, x, z, r))
    && !props.some(pp => /planter|barrel|crate|bucket|chalkboard/.test(pp.m) && Math.hypot(pp.p[0] - x, pp.p[1] - z) < 0.45)
    && !(P.FEATURES ?? []).some(f => f.r && Math.hypot(f.x - x, f.z - z) < f.r + 0.45);
  const butts = [], gum = [], paper = [], caps = [], balls = [];
  const put = (list, x, z, extra) => { if (!free(x, z)) return false; list.push({ x, z, y: yAt(x, z), yaw: H(x, z) * 6.283, ...extra }); return true; };
  // a door's frame: o on the facade, n out to the street, r along it; pave = the raised pavement depth in front
  const doorFrame = id => { const d = P.DOORS.find(q => q.id === id); if (!d?.p) return null;
    const [nx, nz] = d.n, host = PL.find(pl => P.inObb(pl, d.p[0] - nx * 0.3, d.p[1] - nz * 0.3));
    return { x: d.p[0], z: d.p[1], nx, nz, rx: -nz, rz: nx, pave: host?.pave > 0 ? host.pave : 0 }; };
  const at = (F, s, o) => [F.x + F.rx * s + F.nx * o, F.z + F.rz * s + F.nz * o];
  // smokers by a door: a loose cloud 0.8-2.6 m to each side against the wall, a line along the kerb, a few further out
  const smokers = (id, n, seed) => { const F = doorFrame(id); if (!F) return;
    for (let k = 0; k < n; k++) { const u = H(seed, k), v = H(k, seed + 1), side = H(seed + k, 3) < 0.5 ? -1 : 1;
      let s, o;
      if (u < 0.5) { s = side * (0.8 + v * 1.8); o = 0.2 + H(k, seed + 2) * 0.9; }                     // against the wall beside the door
      else if (u < 0.8 && F.pave) { s = (v - 0.5) * 5.5; o = F.pave + 0.04 + H(k, seed + 4) * 0.25; }     // flicked into the gutter at the kerb
      else { s = (v - 0.5) * 4; o = 0.6 + H(k, seed + 5) * 2.4; }
      const [x, z] = at(F, s, o); put(butts, x, z, { age: H(x, k) }); } };
  const spots = (list, id, n, seed, depth = 3, width = 5, extra = () => ({})) => { const F = doorFrame(id); if (!F) return;
    for (let k = 0; k < n; k++) { const s = (H(seed, k) - 0.5) * width, o = 0.3 + Math.pow(H(k, seed + 7), 1.4) * depth, [x, z] = at(F, s, o); put(list, x, z, extra(k)); } };
  // bars, cafes, the tabac: smokers' ends, crown caps, gum
  [['cafe', 26], ['brasserie', 22], ['winstub', 20], ['barport', 24], ['velours', 10], ['cercle', 8], ['tabac', 30], ['pizzeria', 8], ['creperie', 5]].forEach(([id, n], i) => smokers(id, n, 11 + i * 7));
  [['barport', 7], ['winstub', 4], ['brasserie', 3], ['cafe', 2]].forEach(([id, n], i) => spots(caps, id, n, 101 + i, 1.8, 4, k => ({ c: k })));
  [['cafe', 38, 4, 7], ['tabac', 24, 3, 5], ['cinema', 30, 4, 6], ['barport', 14, 2.5, 4], ['boulangerie', 10, 2, 4], ['brasserie', 16, 3, 6], ['glacier', 12, 3, 4]]
    .forEach(([id, n, d, w], i) => spots(gum, id, n, 201 + i * 3, d, w, k => ({ r: 0.006 + H(k, i) * 0.009 })));
  // paper: cinema stubs, tabac receipts and scratch cards, a bakery twist
  spots(paper, 'cinema', 7, 301, 3.5, 4, k => ({ kind: 0, c: k }));
  spots(paper, 'tabac', 5, 311, 2.5, 4, k => ({ kind: k % 2 ? 1 : 2, c: k }));
  spots(paper, 'boulangerie', 2, 321, 1.6, 3, k => ({ kind: 3, c: k }));
  spots(paper, 'jouets', 1, 331, 2, 3, () => ({ kind: 4, c: 1 }));
  // quay and fountain benches: ends under the seat and by the feet on half of them, gum by a few
  P.BENCHES.forEach((b, i) => { if (H(i, 41) < 0.45) return; const [fx, fz] = b.face, rx = -fz, rz = fx, n = 1 + Math.floor(H(i, 42) * 3);
    for (let k = 0; k < n; k++) { const s = (H(i, k + 43) - 0.5) * 1.6, o = -0.15 + H(k, i + 44) * 0.75, x = b.p[0] + rx * s + fx * o, z = b.p[1] + rz * s + fz * o;
      if (b.y) butts.push({ x, z, y: b.y, yaw: H(x, z) * 6.283, age: H(z, k) }); else put(butts, x, z, { age: H(z, k) }); }
    if (H(i, 45) < 0.3) { const x = b.p[0] + fx * 0.5, z = b.p[1] + fz * 0.5; put(gum, x, z, { r: 0.009 }); } });
  // litter bins: missed throws round the foot, sometimes a crumpled ball
  (P.BINS ?? []).forEach((b, i) => { const n = 1 + Math.floor(H(i, 51) * 3);
    for (let k = 0; k < n; k++) { const a = H(i, k + 52) * 6.283, r = 0.22 + H(k, i + 53) * 0.35; put(butts, b.p[0] + Math.cos(a) * r, b.p[1] + Math.sin(a) * r, { age: H(k, a) }); }
    if (H(i, 55) < 0.35) { const a = H(i, 56) * 6.283; put(balls, b.p[0] + Math.cos(a) * 0.32, b.p[1] + Math.sin(a) * 0.32, { s: 0.8 + H(i, 57) * 0.5 }); } });
  // drain grates: what the rain carried there, lodged against the bars
  grates.forEach((g, i) => { if (H(i, 61) > 0.32) return; const c = Math.cos(g.yaw), s = Math.sin(g.yaw), n = 1 + (H(i, 62) < 0.3 ? 1 : 0);
    for (let k = 0; k < n; k++) { const t = 0.32 + H(k, i + 63) * 0.06, w = (H(i, k + 64) - 0.5) * 0.2; put(butts, g.x + s * t + c * w, g.z + c * t - s * w, { age: 0.6 + H(k, i) * 0.4 }); } });

  // ------------------------------------------------ geometry
  const col = (g, rgb) => { const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) c.set(rgb, i); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  // cigarette end lying on its side: 2.8 cm of white paper (a scorched end) on a 1.6 cm cork-coloured filter, 8.6 mm across
  const buttG = mergeGeometries([
    col(new THREE.CylinderGeometry(0.0043, 0.0043, 0.026, 7, 1, true).translate(0, 0.013, 0), [0.92, 0.91, 0.87]),
    col(new THREE.CylinderGeometry(0.0043, 0.0042, 0.002, 7).translate(0, 0.027, 0), [0.22, 0.2, 0.18]),
    col(new THREE.CylinderGeometry(0.0044, 0.0044, 0.016, 7).translate(0, -0.008, 0), [0.83, 0.6, 0.34]),
    col(new THREE.CylinderGeometry(0.0045, 0.0045, 0.0015, 7, 1, true).translate(0, 0.0005, 0), [0.95, 0.94, 0.9]),   // the gold-white tipping band
  ].map(g => g.toNonIndexed())).rotateZ(Math.PI / 2).translate(0, 0.0042, 0);
  const mesh = (geo, mat, list, place, tint, shadow = false) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    list.forEach((t, k) => { place(t, p, q, s, k); im.setMatrixAt(k, m4.compose(p, q, s)); if (tint) im.setColorAt(k, tint(t, c, k)); });
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); return im; };
  const Y = new THREE.Vector3(0, 1, 0), e = new THREE.Euler();
  mesh(buttG, new THREE.MeshLambertMaterial({ vertexColors: true }), butts, (t, p, q, s, k) => {
    p.set(t.x, t.y, t.z); e.set(0, t.yaw, (H(k, 7) - 0.5) * 0.08); q.setFromEuler(e);
    const crushed = H(t.x, 3) < 0.45;                                        // stubbed out: shorter, flattened
    s.set(crushed ? 0.6 + H(k, 8) * 0.25 : 0.85 + H(k, 9) * 0.3, crushed ? 0.55 : 1, crushed ? 1.25 : 1); },
    (t, c) => c.setRGB(1, 1, 1).lerp(new THREE.Color(0.55, 0.5, 0.42), t.age * 0.7));          // rain-soaked and grey with age
  // gum: a flattened, slightly irregular disc stuck to the stone, polygon-offset so it never flickers
  const gumG = new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2); { const p = gumG.attributes.position; for (let i = 1; i < p.count; i++) { const k = 0.8 + H(i, 3) * 0.35; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
  const decal = (o = {}) => new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4, ...o });
  mesh(gumG, decal(), gum, (t, p, q, s) => { p.set(t.x, t.y + 0.002, t.z); q.setFromAxisAngle(Y, t.yaw); s.set(t.r * (0.85 + H(t.z, 1) * 0.3), 1, t.r); },
    (t, c, k) => { const g = 0.3 + H(k, 2) * 0.32; return c.setRGB(g, g, g * 0.97); });   // old gum weathers pale grey
  // paper: one 4-cell canvas (cinema stub, receipt, scratch card, bakery twist / sweet wrapper), slips lying flat with a lifted corner
  const PC = document.createElement("canvas"); PC.width = 64; PC.height = 16; const g = PC.getContext("2d");
  g.fillStyle = '#e88aa0'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#7a2a3a'; g.fillRect(2, 3, 9, 1); g.fillRect(2, 6, 6, 1); g.fillRect(2, 9, 8, 1); g.fillRect(13, 0, 1, 16);
  for (let y = 0; y < 16; y += 2) { g.fillStyle = '#f0b8c4'; g.fillRect(15, y, 1, 1); }                                    // torn perforation edge
  g.fillStyle = '#f4f2ea'; g.fillRect(16, 0, 16, 16); g.fillStyle = '#8a8a86'; for (let y = 2; y < 15; y += 2) g.fillRect(18 + (y % 4), y, 8 + ((y * 7) % 4), 1);
  g.fillStyle = '#e6c34a'; g.fillRect(32, 0, 16, 16); g.fillStyle = '#b8b8b4'; g.fillRect(34, 6, 12, 6); g.fillStyle = '#d8d8d2'; g.fillRect(36, 7, 3, 2); g.fillRect(41, 9, 4, 2);   // scratched panel
  g.fillStyle = '#1f5a9a'; g.fillRect(34, 2, 12, 2);
  g.fillStyle = '#efe4c8'; g.fillRect(48, 0, 16, 16); g.fillStyle = '#b98a4a'; g.fillRect(50, 4, 12, 1); g.fillRect(50, 11, 12, 1);
  const pTex = new THREE.CanvasTexture(PC); pTex.magFilter = THREE.NearestFilter; pTex.colorSpace = THREE.SRGBColorSpace;
  const SIZE = [[0.07, 0.03], [0.075, 0.11], [0.1, 0.06], [0.09, 0.07], [0.06, 0.045]];
  const slip = new THREE.PlaneGeometry(1, 1, 2, 1).rotateX(-Math.PI / 2); { const p = slip.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.4 && p.getZ(i) < 0) p.setY(i, 0.12); }   // one corner lifted
  slip.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(paper.map(t => Math.min(t.kind, 3))), 1));
  const pMat = decal({ map: pTex, side: THREE.DoubleSide });
  pMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float cell;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((cell + uv.x) * 0.25, uv.y);'); };
  pMat.customProgramCacheKey = () => 'litter-paper1';
  if (paper.length) { const geo = slip.clone(); geo.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(paper.map(t => Math.min(t.kind, 3))), 1));
    mesh(geo, pMat, paper, (t, p, q, s) => { const [w, d] = SIZE[t.kind]; p.set(t.x, t.y + 0.003, t.z); q.setFromAxisAngle(Y, t.yaw); s.set(w, d, d); },
      (t, c) => c.setRGB(1, 1, 1).multiplyScalar(0.82 + H(t.x, t.c) * 0.18)); }
  // crumpled paper ball: a jittered icosahedron, grey-white
  const ballG = new THREE.IcosahedronGeometry(0.032, 1); { const p = ballG.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.7 + H(i, 9) * 0.5; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.85, p.getZ(i) * k); } ballG.computeVertexNormals(); }
  const ballIm = mesh(ballG.translate(0, 0.026, 0), new THREE.MeshLambertMaterial({ color: 0xe6e2d8, flatShading: true }), balls, (t, p, q, s) => { p.set(t.x, t.y, t.z); q.setFromAxisAngle(Y, t.yaw); s.setScalar(t.s); });
  // crown caps: 26.6 mm with crimped skirt, some lying face down
  const capG = new THREE.CylinderGeometry(0.0135, 0.0145, 0.006, 21); { const p = capG.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 0.0138 && p.getY(i) < 0) { const k = 1 + 0.06 * Math.sign(Math.sin(a * 21)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } } capG.computeVertexNormals(); }
  const CAPC = ['#c8a03a', '#b02a2a', '#2a5a9a', '#c8c8c4', '#1e6a3a'];
  mesh(capG.translate(0, 0.003, 0), new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 60, specular: 0x666666 }), caps, (t, p, q, s, k) => { p.set(t.x, t.y, t.z); e.set(H(k, 4) < 0.3 ? Math.PI : (H(k, 5) - 0.5) * 0.3, t.yaw, 0); q.setFromEuler(e); s.setScalar(1); },
    (t, c, k) => c.set(CAPC[k % CAPC.length]));
  return { ballIm, butts: butts.length, gum: gum.length, paper: paper.length, caps: caps.length, balls: balls.length, list: { butts: butts.slice(0, 12).map(t => [+t.x.toFixed(2), +t.z.toFixed(2), +t.y.toFixed(2)]) } };
}
