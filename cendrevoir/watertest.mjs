// Checks for the live water (node test.mjs): it stays calm and finite, makes and loses no water, waves run at the speed of real
// deep water waves, turn back off stone, a hull leaves a wake and still water does not move by itself; the flat trains match the shader.
import { floats, refuses } from './afloat.mjs';
import { makeSim, trains, WATER, WAVE_GLSL } from './watersim.mjs';
export function testWater(fail) {
  const lines = [];
  for (const [name, o] of [['full', { nx: 288, nz: 60, dx: 1 / 6, terms: 3, hz: 60 }], ['lite', { nx: 144, nz: 40, dx: 0.25, terms: 2, hz: 30 }]]) {
    const dt = 1 / o.hz, mk = (q = {}) => { const S = makeSim({ ...o, z0: -5, ...q }); return S; };
    // undamped, closed, with piers and a hull in it: a minute and a half may not grow
    const A = mk({ damp: 0, relax: 0 }); A.setEnds(false, false, 1); A.setSolid((x, z) => (x > 20 && x < 30 && Math.abs(z) > 4.4) || (x > 10 && x < 14 && z > 2 && z < 4)); A.drop(16, 0, 0.45, 0.1);
    const sum = S => S.h.reduce((a, b) => a + b, 0) * o.dx * o.dx, v0 = sum(A); let m0 = 0, m1 = 0; for (let i = 0; i < 90 * o.hz; i++) { A.step(dt); if (i < 5 * o.hz) m0 = Math.max(m0, A.amp); if (i > 60 * o.hz) m1 = Math.max(m1, A.amp); }
    if (!(m1 < m0) || !Number.isFinite(A.amp)) fail('water', name, 'grows by itself', m0, m1); if (Math.abs(sum(A) - v0) > 0.02) fail('water', name, 'gains or loses water', v0, sum(A));
    if (A.h.some((v, k) => A.solid[k] && Math.abs(v) > 1e-9)) fail('water', name, 'moves inside stone');
    // a standing wave across the canal: its period against the real one (w^2 = g k)
    const err = []; for (const n of [1, 2, 6]) { const B = mk({ damp: 0, relax: 0 }), k = n * Math.PI / 10; B.setEnds(false, false, 1); for (let j = 0; j < o.nz; j++) for (let i = 0; i < o.nx; i++) B.h[j * o.nx + i] = 0.02 * Math.cos(k * (j + 0.5) * o.dx);
      let t = 0, was = B.h[50]; const z = []; while (z.length < 5 && t < 60) { B.step(dt); t += dt; const q = B.h[50]; if (Math.sign(q) !== Math.sign(was)) z.push(t); was = q; } const T = (z[4] - z[0]) / 2, Tr = 2 * Math.PI / Math.sqrt(9.81 * k); err.push((T / Tr - 1) * 100); if (Math.abs(T / Tr - 1) > 0.1) fail('water', name, 'wave period', n, T, Tr); }
    // a rowboat's wake and one sent back by the wall; sliding the window keeps the water where it is
    const R = mk(); let a = { x: 6, z: 0, yaw: 0 }; for (let i = 0; i < 9 * o.hz; i++) { const b = { x: a.x + 1.2 * dt, z: 0, yaw: 0 }; R.hull(a, b, 3.9, 1.3, 0.1); R.step(dt); a = b; }
    const wake = Math.max(...Array.from({ length: 20 }, (_, i) => Math.abs(R.at(a.x - 2.4 - i * 0.2, 0.6)))); if (wake < 0.004 || wake > 0.08) fail('water', name, 'wake of a rowboat', wake);
    const h1 = R.at(12, 1); R.shift(24); if (Math.abs(R.at(12, 1) - h1) > 1e-6) fail('water', name, 'jumps when the window slides'); R.shift(-24);
    const D = mk(); D.setSolid(() => false); D.drop(24, 3.5, 0.35, 0.1); for (let i = 0; i < 3 * o.hz; i++) D.step(dt); if (Math.abs(D.at(24, 4.95)) + Math.abs(D.at(23, 4.95)) + Math.abs(D.at(25.5, 4.95)) < 1e-4) fail('water', name, 'dies at the wall');
    const Z = mk(); for (let i = 0; i < o.hz; i++) Z.step(dt); if (Z.amp > 1e-6) fail('water', name, 'still water stirs', Z.amp);
    lines.push(`${name}: periods off by ${err.map(e => e.toFixed(1) + ' %').join(', ')}, rowboat wake ${(wake * 100).toFixed(1)} cm`);
  }
  let hi = 0; for (let i = 0; i < 4000; i++) hi = Math.max(hi, Math.abs(trains(i * 0.37, i * 0.11, i * 0.2))); if (hi < 0.02 || hi > 0.056) fail('water: height of the ambient waves', hi);
  if (WATER.h(0, 0) !== 0 || WATER.flow(0) !== 0 || !/wvH/.test(WAVE_GLSL)) fail('water: flat defaults');
  // thrown in: bread floats and is bread, iron goes down, rubbish, glass and the rod stay out
  for (const [n, k] of [['BAGUETTE', 'bread'], ['CROISSANT', 'bread'], ['BALLE', 'up'], ['JOURNAL', 'up'], ['CADENAS', null]]) { const q = floats({ n }); if (k ? !q?.[k] : q) fail('afloat:', n, JSON.stringify(q)); if (refuses({ n })) fail('afloat: refuses', n); }
  if (!refuses({ n: '', k: '~crumple' }) || !refuses({ n: 'CANNE A PECHE' })) fail('afloat: rubbish or the rod goes in');
  console.log('live water: ' + lines.join('; '));
}
