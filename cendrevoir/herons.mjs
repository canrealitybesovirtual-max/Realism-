// Cendrevoir: two grey herons fishing from the wharf edges (real size: stands about 0.9 m, wings 1.8 m across, a
// dagger of a yellow beak). They stand still for minutes, stalk a few slow steps along the edge, now and then strike
// at the water. Come within 10 m on the wharf (7 m from the street above) and one takes off with slow deep beats,
// neck drawn in and legs trailing, low along the canal to another quiet stretch of wharf, and lands there.
import { bakeParts } from './melt.mjs';
import { WATER } from './watersim.mjs';
export function makeHerons(THREE, scene, P) {
  const C = P.CANAL, yW = C.yWharf, yWater = C.yWater, edge = C.water + 0.18, [wx0, wx1] = C.wharfX;
  const quiet = (x, s) => (P.BOATS ?? []).every(b => Math.abs(b.x - x) > b.len / 2 + 5 || Math.sign(b.z) !== s) && (P.BRIDGES ?? []).every(b => Math.abs(b.x - x) > b.w / 2 + 5)
    && (P.STAIRS ?? []).every(st => Math.abs(st.xs - x) > 9) && (P.FEATURES ?? []).every(f => f.kind !== 'lavoir' || f.side !== s || Math.abs(f.x - x) > f.w / 2 + 4) && x > wx0 + 6 && x < wx1 - 6;
  const spots = []; for (const s of [-1, 1]) for (let x = wx0 + 6; x < wx1 - 6; x += 3) if (quiet(x, s)) spots.push({ x, s });
  const near = (x, s) => spots.filter(p => p.s === s).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  const L = m => new THREE.MeshLambertMaterial({ color: m });
  const grey = L(0x7c8288), dark = L(0x4e5257), pale = L(0xb9bab4), black = L(0x1a1a1c), yel = L(0xb0923e), leg = L(0x5f5a47);
  const ell = (sx, sy, sz, x, y, z, m, rx = 0) => { const o = new THREE.Mesh(new THREE.SphereGeometry(1, 9, 6), m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; return o; };
  const make = () => {
    const G = new THREE.Group(), B = new THREE.Group(); G.add(B); B.position.y = 0.62;                       // B: body, pivots for flight
    B.add(ell(0.11, 0.12, 0.27, 0, 0, 0, grey, -0.35), ell(0.09, 0.09, 0.2, 0, -0.04, 0.06, pale, -0.35));
    for (const sx of [-1, 1]) B.add(ell(0.04, 0.09, 0.24, sx * 0.085, 0.02, -0.05, dark, -0.35));             // folded flight feathers
    B.add(ell(0.05, 0.03, 0.1, 0, -0.07, -0.27, dark, -0.5));
    const Lg = new THREE.Group(); Lg.position.y = -0.1; B.add(Lg);                                              // legs (trail in flight)
    for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.53, 5).translate(0, -0.265, 0), leg); l.position.x = sx * 0.045; Lg.add(l); }
    const N = new THREE.Group(); N.position.set(0, 0.08, 0.2); B.add(N);                                       // neck: strikes and draws in
    const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.32, 6).translate(0, 0.16, 0), pale); nk.rotation.x = 0.15; N.add(nk);
    const H = new THREE.Group(); H.position.set(0, 0.31, 0.05); N.add(H);
    H.add(ell(0.035, 0.04, 0.06, 0, 0, 0, pale), ell(0.012, 0.01, 0.07, 0, 0.025, -0.045, black, 0.4));       // head, black crest plume
    const bk = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.13, 5).rotateX(Math.PI / 2), yel); bk.position.set(0, -0.005, 0.1); H.add(bk);
    const W = [-1, 1].map(sx => { const w = new THREE.Group(); w.position.set(sx * 0.08, 0.03, -0.02); const m = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.36).translate(sx * 0.44, 0, 0).rotateX(-Math.PI / 2), dark);
      m.material.side = THREE.DoubleSide; w.add(m); w.visible = false; B.add(w); return w; });
    G.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return { G, B, N, Lg, W };
  };
  const herons = [];
  for (const [hx, s] of [[-86, 1], [64, -1]]) {
    const sp = near(hx, s); if (!sp) continue; const h = make(); scene.add(h.G);
    Object.assign(h, { x: sp.x, s: sp.s, yaw: 0, st: 'stand', t: 2 + Math.random() * 8, k: 0, fx: 0, tx: 0, ty: 0, ts: 0, ph: Math.random() * 6 });
    herons.push(h);
  }
  bakeParts(THREE, herons.map(h => h.G), { movers: herons.flatMap(h => [h.B, h.N, h.Lg, ...h.W]) });
  const place = h => { const z = h.s * edge; if (h.st !== 'fly') h.G.position.set(h.x, yW, z); h.G.rotation.y = h.yaw; };
  for (const h of herons) { h.yaw = h.s > 0 ? Math.PI : 0; place(h); }                                         // facing the water
  const update = (dt, pos) => {
    for (const h of herons) {
      h.t -= dt; h.ph += dt;
      const dx = pos.x - h.G.position.x, dz = pos.z - h.G.position.z, dh = Math.hypot(dx, dz), dy = pos.y - h.G.position.y;
      if (h.st !== 'fly' && dh < (dy > 2 ? 7 : 10)) {                                                         // flushed: off along the canal
        const far = spots.filter(p => Math.abs(p.x - h.x) > 25 && Math.abs(p.x - pos.x) > 22); const tg = far[Math.floor(Math.random() * far.length)];
        if (tg) { Object.assign(h, { st: 'fly', k: 0, fx: h.x, fz: h.s * edge, tx: tg.x, ts: tg.s, dur: 4 + Math.abs(tg.x - h.x) / 7 }); h.W.forEach(w => (w.visible = true)); }
      }
      if (h.st === 'fly') {
        h.k += dt / h.dur; const k = Math.min(1, h.k), e = k * k * (3 - 2 * k), x = h.fx + (h.tx - h.fx) * e, zt = h.ts * edge;
        const z = (h.fz + (zt - h.fz) * e) * (1 - 0.85 * Math.sin(Math.PI * k));                             // out over the middle of the canal, down to the far edge
        h.G.position.set(x, yW + Math.sin(Math.PI * k) * 2.6, z); h.yaw = h.tx > h.fx ? Math.PI / 2 : -Math.PI / 2; h.G.rotation.y = h.yaw;
        const fl = Math.min(1, k * 6, (1 - k) * 6); h.B.rotation.x = fl * 0.35; h.Lg.rotation.x = fl * 1.5; h.N.rotation.x = -fl * 0.9;
        h.W.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * Math.sin(h.ph * 15) * 0.55 * fl + (i ? -1 : 1) * (1 - fl) * 1.3));
        if (k >= 1) { Object.assign(h, { st: 'stand', x: h.tx, s: h.ts, t: 6 + Math.random() * 10 }); h.yaw = h.s > 0 ? Math.PI : 0; h.B.rotation.x = 0; h.Lg.rotation.x = 0; h.N.rotation.x = 0; h.W.forEach(w => (w.visible = false)); place(h); }
        continue;
      }
      if (h.t <= 0) {                                                                                          // the next thing: wait, stalk, strike
        const r = Math.random(); h.st = r < 0.25 ? 'stalk' : r < 0.45 ? 'strike' : 'stand'; h.t = h.st === 'strike' ? 1.1 : h.st === 'stalk' ? 3 + Math.random() * 3 : 6 + Math.random() * 16;
        h.dir = Math.random() < 0.5 ? -1 : 1; if (!quiet(h.x + h.dir * 4, h.s)) h.dir = -h.dir;
      }
      let neck = 0;
      const want = h.st === 'stalk' ? (h.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : h.s > 0 ? Math.PI : 0;     // along the edge while stalking, else facing the water
      { let d = want - h.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); h.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 1.4); }
      if (h.st === 'stalk') { h.x += h.dir * 0.22 * dt; neck = 0.5; if (!quiet(h.x + h.dir * 1.5, h.s)) h.dir = -h.dir; }
      if (h.st === 'strike') { const u = 1 - h.t / 1.1; if (u > 0.38 && !h.hit) { h.hit = true; WATER.drop(h.x, h.s * (C.water - 0.3), 0.2, 0.04); } else if (u < 0.3) h.hit = false; neck = u < 0.25 ? -0.3 * (u / 0.25) : u < 0.4 ? -0.3 + 2.0 * ((u - 0.25) / 0.15) : 1.7 * (1 - (u - 0.4) / 0.6); }   // draw back, stab at the water, lift
      h.N.rotation.x += (neck - h.N.rotation.x) * Math.min(1, dt * (h.st === 'strike' ? 20 : 3));
      place(h);
    }
  };
  return { update, list: herons, herons: herons.map(h => [h.x, h.s]), spots: spots.length };
}
