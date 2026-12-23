// Cendrevoir: what the bodies (bodies.mjs) are given to play with, and three things that only give way a little:
// - loose things you can kick: windfall apples, the pumpkins on the doorsteps (heavy: they roll over once or twice), crumpled
//   paper by the bins, a drinks can or two in the gutter, a child's football in the Cour Est and a rubber ball in the Villa's
//   forecourt, fruit that rolled off the market tables (while the market stands);
// - the cafe terraces' wooden chairs: lean on one and it scrapes along, up to a forearm's length, never into a wall, a table or a
//   doorway; it is set straight again when you sit down on it, and by the waiter once you have gone;
// - flower pots: too heavy to move, they rock on their foot when you catch one with yours.
import { PHYS } from './bodies.mjs';
import { pendulum, swingStep } from './swing.mjs';
const H = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
export const HOME = 0.42;                                    // how far a chair goes from its place
export function makePlaythings(THREE, o) {
  const { RAPIER, world, scene, P, T, BODIES, FALL, LITTER, CLUT, WIND, groundAt, chairs, day, market } = o, CD = RAPIER.ColliderDesc, meshes = [];
  const lam = q => new THREE.MeshLambertMaterial(q), ball = r => s => CD.ball(r * s.x);
  BODIES.source({ name: 'apple', soft: 0.034, im: FALL.meshOf.apple, phys: PHYS.apple, near: 0.3, r: s => 0.034 * s.x, col: ball(0.034), mass: s => 0.15 * s.x ** 3 });
  BODIES.source({ name: 'paper', im: LITTER?.ballIm, phys: PHYS.paper, near: 0.3, r: s => 0.027 * s.x, col: ball(0.028), mass: () => 0.006 });
  { const im = CLUT.year?.pumpkins, p = im?.geometry.attributes.position; if (p) { const c = 0.68; BODIES.source({ name: 'pumpkin', im, phys: PHYS.pumpkin, near: 0.42, r: s => c * s.y, mass: s => 4.19 * s.x * s.y * s.z * 0.68 * 520,
      col: s => { const a = []; for (let i = 0; i < p.count; i += 2) a.push(p.getX(i) * s.x, (p.getY(i) - c) * s.y, p.getZ(i) * s.z); return CD.convexHull(new Float32Array(a)) ?? CD.ball(s.x * 0.8); } }); } }
  // our own: a mesh per kind, one instance per thing, standing on whatever is under it
  function lay(name, geo, mat, list, phys, near, r, col, mass, off) {
    const im = new THREE.InstancedMesh(geo, mat, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    list.forEach((t, i) => { q.setFromEuler(e.set(t.rx ?? 0, t.yaw ?? 0, t.rz ?? 0, 'YXZ')); v.set(0, -r, 0).applyQuaternion(q); const y = (t.y ?? groundAt(t.x, t.z)) + (t.h ?? r); im.setMatrixAt(i, m.compose(v.add(new THREE.Vector3(t.x, y, t.z)), q, s)); if (t.c) im.setColorAt(i, new THREE.Color(t.c)); });
    im.receiveShadow = true; im.frustumCulled = false; im.name = 'loose ' + name; scene.add(im); meshes.push(im); im.userData.home = im.instanceMatrix.array.slice(); return BODIES.source({ name, im, phys, near, r: () => r, col, mass: () => mass, off, soft: r, lie: name === 'can' ? 0.033 : r }); }
  // a football: 22 cm, stitched panels, the white gone grey and scuffed
  const ballTex = (f) => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; f(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t; };
  const fb = ballTex(g => { g.fillStyle = '#c9c4b6'; g.fillRect(0, 0, 128, 64); for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${H(i, 1) < 0.5 ? '90,84,70' : '225,222,210'},0.22)`; g.fillRect(H(i, 2) * 128, H(i, 3) * 64, 2 + H(i, 4) * 3, 1); }
    g.strokeStyle = 'rgba(70,64,54,0.75)'; g.lineWidth = 1; const pent = (x, y, r) => { g.fillStyle = '#2e2d2b'; g.beginPath(); for (let k = 0; k < 5; k++) g.lineTo(x + Math.sin(k * 1.2566) * r, y - Math.cos(k * 1.2566) * r); g.closePath(); g.fill(); for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(x + Math.sin(k * 1.2566) * r, y - Math.cos(k * 1.2566) * r); g.lineTo(x + Math.sin(k * 1.2566) * r * 2.1, y - Math.cos(k * 1.2566) * r * 2.1); g.stroke(); } };
    for (let k = 0; k < 5; k++) { pent(12.8 + k * 25.6, 23, 6); pent(k * 25.6, 41, 6); pent(128 + k * 25.6, 41, 6); } g.fillStyle = '#2e2d2b'; g.fillRect(0, 0, 128, 5); g.fillRect(0, 59, 128, 5); });
  const fr = (id, u, v) => { const r = P.SPACES.find(s => s.id === id)?.rect ?? [0, 0, 1, 1]; return { x: r[0] + (r[2] - r[0]) * u, z: r[1] + (r[3] - r[1]) * v }; };
  lay('football', new THREE.SphereGeometry(0.11, 14, 10).translate(0, 0.11, 0), lam({ map: fb }), [{ ...fr('cour-est', 0.62, 0.42), rx: 0.7, yaw: 2 }], PHYS.football, 0.36, 0.11, () => CD.ball(0.11), 0.43);
  // a rubber ball: 17 cm, faded red with a cream band
  const rb = ballTex(g => { g.fillStyle = '#9c3f35'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#d8ccb0'; g.fillRect(0, 27, 128, 10); for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(60,40,34,0.18)'; g.fillRect(H(i, 5) * 128, H(i, 6) * 64, 2, 1); } });
  lay('rubber', new THREE.SphereGeometry(0.085, 12, 9).translate(0, 0.085, 0), lam({ map: rb }), [{ ...fr('parvis-villa', 0.2, 0.3), rx: 0.4, rz: 0.5 }], PHYS.rubber, 0.33, 0.085, () => CD.ball(0.085), 0.19);
  // drinks cans: 66 x 115 mm, 15 g, some trodden flat in the middle; in the gutter side of a bin
  const canG = new THREE.LatheGeometry([[0, 0.002], [0.024, 0], [0.032, 0.008], [0.033, 0.014], [0.033, 0.1], [0.027, 0.113], [0.0265, 0.115], [0.0255, 0.111], [0, 0.111]].map(p => new THREE.Vector2(...p)), 12).toNonIndexed(); canG.computeVertexNormals(); { const p = canG.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = Math.hypot(p.getX(i), p.getZ(i)), side = y > 0.0135 && y < 0.1005 && r > 0.032, k = side ? (y > 0.09 ? 0.62 : 1) : 1; c.set(side ? [k, k, k] : [0.62, 0.63, 0.64], i * 3); if (side && y < 0.09 && y > 0.02) p.setX(i, p.getX(i) * 0.9); } canG.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const cans = (P.BINS ?? []).filter((b, i) => H(i, 21) < 0.45).map((b, i) => { let x = 0, z = 0; const a = H(i, 22) * 6.28; for (let k = 0; k < 14; k++) { const q = a + k * 0.9, d = 0.6 + H(i, 23 + k) * 1.3; x = b.p[0] + Math.cos(q) * d; z = b.p[1] + Math.sin(q) * d; if (Math.abs(groundAt(x, z) - P.terrainY(x, z)) < 0.16) break; } return { x, z, rx: Math.PI / 2, yaw: a * 2, h: 0.033, c: ['#8a2f2c', '#3d5c46', '#c2b69a', '#2f4a6b', '#a9782f'][i % 5] }; });
  if (cans.length) lay('can', canG, new THREE.MeshLambertMaterial({ vertexColors: true }), cans, PHYS.can, 0.3, 0.0575, () => CD.cylinder(0.0575, 0.033), 0.015);
  // fruit that rolled off the market tables
  const st = P.MARKET ?? []; const fruit = []; st.forEach((m, i) => { if (m.kind !== 'fruit' && m.kind !== 'veg') return; for (let k = 0; k < 3; k++) fruit.push({ x: m.x - 1.1 + H(i, k) * 2.2, z: m.z + (m.face > 0 ? 1 : -1) * (0.72 + H(k, i) * 0.55), yaw: H(i, k + 5) * 6, rz: H(k, 3) * 2, c: m.kind === 'fruit' ? ['#b8412c', '#c9812a', '#a9a43c'][k] : ['#b7432f', '#c06a28', '#9a7a4a'][k] }); });
  const fruitS = fruit.length ? lay('fruit', new THREE.SphereGeometry(0.037, 9, 7).scale(1, 0.93, 1).translate(0, 0.037, 0), lam({}), fruit, PHYS.orange, 0.3, 0.037, () => CD.ball(0.036), 0.16, () => !market()) : null;

  // ------------------------------------------------ the terrace chairs
  const CH = (chairs?.list ?? []).map(c => ({ ...c, x: 0, z: 0, a: 0, vx: 0, vz: 0, w: 0, base: null })), pos = chairs?.mesh.geometry.attributes.position, nor = chairs?.mesh.geometry.attributes.normal, _q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); let awayT = 0, sitting = null, shadow = 0;
  for (const c of CH) { c.base = [pos.array.slice(c.v0 * 3, (c.v0 + c.vn) * 3), nor.array.slice(c.v0 * 3, (c.v0 + c.vn) * 3)]; const t = c.col.translation(); c.cy = t.y; c.shape = new RAPIER.Cuboid(0.2, 0.36, 0.23); const tb = P.PROPS.filter(q => /table/.test(q.m)).sort((a, b) => Math.hypot(a.p[0] - c.e.p[0], a.p[1] - c.e.p[1]) - Math.hypot(b.p[0] - c.e.p[0], b.p[1] - c.e.p[1]))[0]; c.tb = tb ? [tb.p[0] - c.e.p[0], tb.p[1] - c.e.p[1]] : [99, 0]; c.home = null; }
  function lookChair(c) { const [p0, n0] = c.base, cs = Math.cos(c.a), sn = Math.sin(c.a), px = c.e.p[0], pz = c.e.p[1]; for (let i = 0; i < c.vn; i++) { const x = p0[i * 3] - px, z = p0[i * 3 + 2] - pz, k = (c.v0 + i) * 3; pos.array[k] = px + c.x + x * cs + z * sn; pos.array[k + 2] = pz + c.z - x * sn + z * cs; const a = n0[i * 3], b = n0[i * 3 + 2]; nor.array[k] = a * cs + b * sn; nor.array[k + 2] = -a * sn + b * cs; }
    for (const q of [pos, nor]) { q.addUpdateRange?.(c.v0 * 3, c.vn * 3); q.needsUpdate = true; } _q.setFromAxisAngle(Y, (c.e.yaw || 0) + c.a); c.col.setTranslation({ x: px + c.x, y: c.cy, z: pz + c.z }); c.col.setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w }); shadow = 0.4; }
  // (it stands with its seat under the table: that table is minded by distance, everything else by its box)
  const homes = c => { const L = new Set(); _q.setFromAxisAngle(Y, c.e.yaw || 0); world.intersectionsWithShape({ x: c.e.p[0], y: c.cy + 0.06, z: c.e.p[1] }, { x: _q.x, y: _q.y, z: _q.z, w: _q.w }, c.shape, q => { L.add(q.handle); return true; }); return L; };
  const freeAt = (c, x, z, a) => { if (Math.hypot(c.tb[0] - x, c.tb[1] - z) < Math.hypot(c.tb[0], c.tb[1]) - 0.05) return false; c.home ??= homes(c); _q.setFromAxisAngle(Y, (c.e.yaw || 0) + a); return !world.intersectionWithShape({ x: c.e.p[0] + x, y: c.cy + 0.06, z: c.e.p[1] + z }, { x: _q.x, y: _q.y, z: _q.z, w: _q.w }, c.shape, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, c.col, undefined, q => q !== o.pcol && !c.home.has(q.handle)); };
  function chairStep(c, dt, me, wish) {
    const X = c.e.p[0] + c.x, Z = c.e.p[1] + c.z, dx = X - me.x, dz = Z - me.z, l = Math.hypot(dx, dz); if (sitting === c || awayT > 6 && l > 9) { const d = Math.hypot(c.x, c.z), k = sitting === c ? Math.min(1, dt * 9) : 1; if (d > 1e-3 || Math.abs(c.a) > 1e-3) { c.x -= c.x * k; c.z -= c.z * k; c.a -= c.a * k; if (Math.hypot(c.x, c.z) < 0.004) c.x = c.z = c.a = 0; lookChair(c); } c.vx = c.vz = c.w = 0; return; }
    const wl = Math.hypot(wish.x, wish.z), on = wl > 0.2 && l < 0.62 && Math.abs(me.y - (c.e.y ?? 0)) < 0.5 && (wish.x * dx + wish.z * dz) / (wl * l) > 0.35;
    // leaning on it: it gives after a moment, off-centre it turns; the wooden feet drag hard
    if (on) { c.lean = Math.min(1, (c.lean ?? 0) + dt * 4); const f = 3.4 * c.lean * dt; c.vx += wish.x / wl * f; c.vz += wish.z / wl * f; c.w += (wish.x * dz - wish.z * dx) / (wl * l) * f * -1.6; } else c.lean = 0;
    let v = Math.hypot(c.vx, c.vz); if (v < 1e-3 && Math.abs(c.w) < 1e-3) { c.vx = c.vz = c.w = 0; return; } const k = Math.min(Math.max(0, 1 - 2.1 * dt / Math.max(v, 1e-3)), 0.62 / Math.max(v, 1e-3)); c.vx *= k; c.vz *= k; c.w *= Math.max(0, 1 - 6 * dt); c.w = Math.max(-1.2, Math.min(1.2, c.w));
    let x = c.x + c.vx * dt, z = c.z + c.vz * dt, a = Math.max(-0.5, Math.min(0.5, c.a + c.w * dt)); const d = Math.hypot(x, z); if (d > HOME) { x *= HOME / d; z *= HOME / d; }
    if (freeAt(c, x, z, a)) { c.x = x; c.z = z; c.a = a; lookChair(c); } else if (freeAt(c, x, z, c.a)) { c.x = x; c.z = z; c.w = 0; lookChair(c); } else { c.vx = c.vz = c.w = 0; } }

  // ------------------------------------------------ the pot you caught with your foot: it rocks (drawn by the pots' own shader)
  const POT = { u: { value: new THREE.Vector4(0, 0, 1, 0) }, uA: { value: 0 }, p: pendulum(0.06, { z0: 0.085, max: 0.09 }), x: 1e9, z: 0, t: 0 }, pots = CLUT.potAll ?? [];
  const rock = `{ vec2 pd = wM[3].xz - uPot.xy; if (dot(pd, pd) < 0.0016) wo += vec3(uPot.z, 0.0, uPot.w) * ((wp.y - wM[3].y) * uPotA); }`, decl = 'uniform vec4 uPot; uniform float uPotA;\n';
  for (const m of [CLUT.hang?.pot, CLUT.year?.plantMat]) WIND.hook(m, 'rock', rock, { uPot: POT.u, uPotA: POT.uA }, decl);
  function potStep(dt) {
    const f = BODIES.foot; if (f.s > 0.9 && (POT.t -= dt) <= 0) for (const t of pots) { const dx = t.x - f.x, dz = t.z - f.z; if (dx * dx + dz * dz > 0.2 || Math.abs(t.y - f.y) > 0.3) continue; if (dx * f.vx + dz * f.vz <= 0) continue; POT.t = 0.5; if (POT.x !== t.x) { POT.p.a = 0; POT.x = t.x; } POT.u.value.set(t.x, t.z, f.vx / f.s, f.vz / f.s); POT.p.v += Math.min(1.1, 0.28 * f.s) / Math.max(0.8, t.size ?? 1); break; }
    if (Math.abs(POT.p.a) + Math.abs(POT.p.v) > 1e-4) { POT.uA.value = Math.abs(swingStep(POT.p, dt, null)) < 2e-4 && Math.abs(POT.p.v) < 2e-3 ? (POT.p.a = POT.p.v = 0) : POT.p.a; } }

  let dayN = -1, up = null, loadT = 0.6, saved = null;
  function update(dt, me, wish, seat) {
    if (saved && (loadT -= dt) <= 0) { BODIES.load(saved, day()); saved = null; }
    if (dayN !== day()) { const first = dayN < 0; dayN = day(); if (!first) for (const im of meshes) { im.instanceMatrix.array.set(im.userData.home); im.instanceMatrix.needsUpdate = true; } }      // tidied in the night
    if (fruitS && up !== market()) { up = market(); fruitS.im.visible = up; }
    let nearest = 1e9; sitting = null; for (const c of CH) { const d = Math.hypot(c.e.p[0] - me.x, c.e.p[1] - me.z); nearest = Math.min(nearest, d); if (seat && Math.abs(seat.p[0] - c.e.p[0]) + Math.abs(seat.p[1] - c.e.p[1]) < 0.1) sitting = c; } awayT = nearest > 9 ? awayT + dt : 0;
    if (nearest < 3 || awayT > 6 && awayT < 7 || sitting) for (const c of CH) chairStep(c, dt, me, wish);
    if (shadow > 0 && (shadow -= dt) <= 0) o.shadows?.();
    potStep(dt);
  }
  return { update, CH, POT, meshes, load: s => { saved = s; }, save: () => BODIES.save(day()) };
}
