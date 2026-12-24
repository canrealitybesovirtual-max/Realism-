// Cendrevoir: the hens of the Ferme du Breuil lay (ferme.mjs hangs this in): a nest box of three compartments on the hen
// house's east wall, a tarred lid that lifts (E), straw, and the eggs of the day: two or three between eight and noon,
// one or two when the days shorten, none in the dark of the winter. What you take goes in your bag; what you leave the
// farmer gathers in the evening.
import { COOP, Y0 } from './fermeplan.mjs';
import { Soup } from './outside.mjs';
import { PRO, SHELL as SH } from './eggkit.mjs';

const hash = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
// the minutes of the day `day` (sd = its day of the year) at which an egg is laid
export function laid(day, sd) { const h = hash(day, 5), n = sd > 318 || sd < 32 ? 0 : sd > 288 || sd < 56 ? (h < 0.6 ? 1 : 2) : h < 0.5 ? 2 : 3; return Array.from({ length: n }, (_, i) => 478 + i * 74 + Math.floor(hash(day, 9 + i) * 56)); }
export const GATHERED = 19 * 60 + 15, SPOT = [COOP.x1 + 0.92, 195.7];

export function makeEggs(THREE, { g, mesh, PL, DAY, SEAS, say, ITEMS, world, RAPIER, body }) {
  const x0 = COOP.x1, z0 = 195.04, z1 = 196.36, yf = Y0 + 0.8, D = 0.44, WD = [0.2, 0.15, 0.095], DK = [0.1, 0.075, 0.05], TAR = [0.045, 0.045, 0.048], ST = [0.5, 0.36, 0.13], s = new Soup();
  s.box(x0, yf - 0.03, z0, x0 + D, yf, z1, WD, ''); s.box(x0 + D - 0.022, yf, z0, x0 + D, yf + 0.13, z1, WD, '');                                        // floor, front board
  for (const [a, b] of [[z0, z0 + 0.022], [z0 + 0.436, z0 + 0.454], [z0 + 0.866, z0 + 0.884], [z1 - 0.022, z1]]) { s.box(x0, yf, a, x0 + D - 0.022, yf + 0.2, b, WD, ''); s.box(x0, yf + 0.2, a, x0 + D * 0.5, yf + 0.3, b, WD, ''); }     // sides and partitions, higher at the wall
  s.box(x0 + 0.001, yf, z0 + 0.02, x0 + 0.006, yf + 0.34, z1 - 0.02, DK, ''); s.box(x0, yf + 0.38, z0 - 0.02, x0 + 0.03, yf + 0.42, z1 + 0.02, WD, '');        // the dark wall behind, the hinge batten
  for (const z of [z0 + 0.12, z1 - 0.12]) s.bar([x0 + 0.02, yf - 0.36, z], [x0 + D - 0.06, yf - 0.03, z], 0.035, WD);
  mesh(s);
  const st = new Soup(); st.rough = true; for (let c = 0; c < 3; c++) { const zc = z0 + 0.225 + c * 0.43; for (let k = 0; k < 34; k++) { const a = hash(k, c) * 6.283, r = 0.05 + 0.13 * hash(k, c + 7), x = x0 + 0.215 + Math.cos(a) * r, z = zc + Math.sin(a) * r, t = a + 1.57 + (hash(k, 3) - 0.5), l = 0.05 + 0.05 * hash(k, 4), y = yf + 0.062 + r * r * 1.5 + 0.012 * hash(k, 6), q = 0.75 + 0.5 * hash(k, c + 2);
    st.bar([x - Math.cos(t) * l, y, z - Math.sin(t) * l], [x + Math.cos(t) * l, y + 0.008 * hash(k, 8), z + Math.sin(t) * l], 0.009, ST.map(v => v * q)); } st.box(x0 + 0.02, yf, zc - 0.19, x0 + D - 0.03, yf + 0.06, zc + 0.19, ST.map(v => v * 0.55), ''); }
  mesh(st);
  if (world) world.createCollider(RAPIER.ColliderDesc.cuboid(D / 2, 0.24, (z1 - z0) / 2).setTranslation(x0 + D / 2, yf + 0.17, (z0 + z1) / 2), body);
  // the lid: three boards under tarred felt on two strap hinges
  const ls = new Soup(); for (let k = 0; k < 3; k++) ls.box(0.004 + k * 0.166, -0.022, z0 - 0.035, 0.166 + k * 0.166, 0, z1 + 0.035, WD, ''); ls.box(0, 0, z0 - 0.04, 0.505, 0.006, z1 + 0.04, TAR, ''); ls.box(0.502, -0.024, z0 - 0.04, 0.508, 0.006, z1 + 0.04, TAR, ''); for (const z of [z0 + 0.2, z1 - 0.2]) ls.box(0, 0.006, z - 0.018, 0.3, 0.011, z + 0.018, [0.07, 0.066, 0.062], ''); ls.box(0.47, 0.006, (z0 + z1) / 2 - 0.05, 0.495, 0.03, (z0 + z1) / 2 + 0.05, WD, '');
  const lid = mesh(ls), piv = new THREE.Group(); lid.removeFromParent(); piv.add(lid); g.add(piv); piv.position.set(x0 + 0.03, yf + 0.385, 0); const SHUT = -0.36, OPEN = 1.42; piv.rotation.z = SHUT;
  // the eggs: each where a hen sat, on its side in the hollow
  const eg = new THREE.LatheGeometry(PRO.map(q => new THREE.Vector2(q[0], q[1] - 0.026)), 12).rotateX(Math.PI / 2 - 0.12), im = new THREE.InstancedMesh(eg, new THREE.MeshLambertMaterial(), 3), m = new THREE.Matrix4(), e = new THREE.Euler(), c = new THREE.Color(); im.count = 0; im.receiveShadow = true; g.add(im);
  const S = { k: 0, to: 0, day: -1, taken: 0, n: -1, last: null, d0: -1, L: [] };
  function have() { const D0 = DAY.D.day, t = DAY.D.min; if (S.d0 !== D0 || S.sd !== SEAS.S.sd) { S.d0 = D0; S.sd = SEAS.S.sd; S.L = laid(D0, S.sd); S.n = -1; } if (S.day !== D0) { S.day = D0; S.taken = 0; } if (t > GATHERED) return 0; let n = 0; for (const q of S.L) if (t >= q) n++; return Math.max(0, n - S.taken); }
  function lay(n) { S.n = n; for (let i = 0; i < n; i++) { const k = i + S.taken, b = Math.floor(hash(S.d0, 40 + k) * 3), h = hash(S.d0, 50 + k); im.setMatrixAt(i, m.makeRotationFromEuler(e.set(0, h * 6.28, 0)).setPosition(x0 + 0.2 + 0.05 * (h - 0.5) + 0.03 * i, yf + 0.092, z0 + 0.225 + b * 0.43 + (i - 1) * 0.052)); im.setColorAt(i, c.set(SH[Math.floor(hash(S.d0, 60 + k) * 4)])); } im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; im.computeBoundingSphere(); }
  const near = () => Math.abs(PL.pos.y - Y0) < 1 && Math.hypot(PL.pos.x - SPOT[0], PL.pos.z - SPOT[1]) < 1.15;
  const tell = (k, t) => { if (S.last !== k) { S.last = k; say(t); } return true; };
  function prompt() { if (!near()) { S.last = null; return false; } const n = have(); if (!S.to) return tell('s', 'The hens\u2019 nest boxes (E: lift the lid)');
    if (n) return tell('n' + n, `${n === 1 ? 'An egg' : n === 2 ? 'Two eggs' : 'Three eggs'} in the straw (E: take ${n === 1 ? 'it' : 'them'})`); return tell('e', `${S.taken ? 'Only straw left' : !S.L.length ? 'No eggs: the hens do not lay in the dark of the winter' : DAY.D.min > GATHERED ? 'Gathered for tonight' : 'Nothing laid yet'} (E: shut the lid)`); }
  function use() { if (!near()) return false; S.last = null; if (!S.to) { S.to = 1; return true; } const n = have(); if (!n) { S.to = 0; return true; }
    const B = ITEMS().bag(); for (let i = 0; i < n; i++) B.push({ n: 'OEUF FERMIER', from: 'FERME DU BREUIL', p: 0, i: 1 + Math.floor(hash(S.d0, 70 + i + S.taken) * 90), d: DAY.D.day }); S.taken += n; lay(0); S.last = 'e'; say(`${n === 1 ? 'A fresh egg, still warm' : n + ' fresh eggs, still warm'} · in your bag`); return true; }
  function update(dt) { const n = have(); if (n !== S.n) lay(n); if (S.to && Math.hypot(PL.pos.x - SPOT[0], PL.pos.z - SPOT[1]) > 3.2) S.to = 0; if (S.k !== S.to) { const v = (S.to ? 2.2 : 3) * dt; S.k = Math.abs(S.to - S.k) <= v ? S.to : S.k + Math.sign(S.to - S.k) * v; piv.rotation.z = SHUT + (OPEN - SHUT) * S.k * S.k * (3 - 2 * S.k); } }
  return { prompt, use, update, S, save: () => ({ d: S.day, n: S.taken }), load: q => { if (q && Number.isFinite(q.d)) { S.day = q.d; S.taken = Math.max(0, q.n | 0); S.n = -1; } } };
}
