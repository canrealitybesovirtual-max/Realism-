// Cendrevoir: two grey herons fishing from the wharf edges (real size: stands about 0.9 m, wings 1.8 m across, a
// dagger of a yellow beak). They stand still for minutes, stalk a few slow steps along the edge, now and then strike
// at the water. Come within 10 m on the wharf (7 m from the street above) and one takes off with slow deep beats,
// neck drawn in and legs trailing, low along the canal to another quiet stretch of wharf, and lands there. Body: fauna.mjs.
import { fauna, COL } from './fauna.mjs';
import { WATER } from './watersim.mjs';
export function makeHerons(THREE, scene, P) {
  const C = P.CANAL, yW = C.yWharf, yWater = C.yWater, edge = C.water + 0.18, [wx0, wx1] = C.wharfX;
  const quiet = (x, s) => (P.BOATS ?? []).every(b => Math.abs(b.x - x) > b.len / 2 + 5 || Math.sign(b.z) !== s) && (P.BRIDGES ?? []).every(b => Math.abs(b.x - x) > b.w / 2 + 5)
    && (P.STAIRS ?? []).every(st => Math.abs(st.xs - x) > 9) && (P.FEATURES ?? []).every(f => f.kind !== 'lavoir' || f.side !== s || Math.abs(f.x - x) > f.w / 2 + 4) && x > wx0 + 6 && x < wx1 - 6;
  const spots = []; for (const s of [-1, 1]) for (let x = wx0 + 6; x < wx1 - 6; x += 3) if (quiet(x, s)) spots.push({ x, s });
  const near = (x, s) => spots.filter(p => p.s === s).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  const K = fauna(THREE, scene), B = K.add('heron', 2, { range: 170 }), ease = (a, b, k) => a + (b - a) * Math.min(1, k), herons = [], snow = (x, z) => K.snow ? K.snow(x, z) * 0.7 : 0;
  // the neck's shapes: at ease (an S), drawn in (hunched), stretched to look, bent over the water, the strike, folded for flight
  const NK = { ease: [0, 0, 0, 0, 0], hunch: [-0.55, -0.75, 0.85, 1.35, -0.75], tall: [0.1, -0.35, -0.35, 0.35, 0.25], fish: [0.75, 0.5, 0.3, 0.05, -0.75], strike: [1.2, 0.95, 0.45, -0.4, -0.65], fly: [0, -1, 0.7, 1.6, -1.6] };
  for (const [hx, s] of [[-86, 1], [64, -1]]) { const sp = near(hx, s); if (!sp) continue; const i = herons.length; B.color(i, COL(i ? '#7d8790' : '#858f98'), [1, 1, 1], 2 + i, 0);
    herons.push({ i, G: { position: new THREE.Vector3(sp.x, yW, s * edge) }, x: sp.x, s: sp.s, yaw: s > 0 ? 0 : Math.PI, st: 'stand', nk: 'ease', t: 4 + i * 7, k: 0, ph: i * 3, w: 0, hit: false, one: 0, q: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, sc: 1 - i * 0.05, nk: [0, 0, 0, 0, 0], hy: 0, hr: 0, open: 0, f1: 0, f2: 0, tw: 0, fan: 0, legs: 0, trail: 1, crouch: 0, air: false, gnd: () => yW + snow(sp.x, sp.s * edge) } }); }
  const face = s => (s > 0 ? Math.PI : 0), turn = (h, want, r) => { const d = Math.atan2(Math.sin(want - h.yaw), Math.cos(want - h.yaw)); h.yaw += Math.sign(d) * Math.min(Math.abs(d), r); return Math.abs(d); };
  for (const h of herons) h.yaw = face(h.s);                                                                      // (yaw 0 = +z) facing the water
  const update = (dt, pos) => {
    for (const h of herons) { const q = h.q, p = h.G.position; h.t -= dt; h.ph += dt;
      const dx = pos.x - p.x, dz = pos.z - p.z, dh = Math.hypot(dx, dz), dy = pos.y - p.y; let want = h.nk, kn = 3;
      if (h.st !== 'fly' && dh < (dy > 2 ? 7 : 10)) {                                                         // flushed: off along the canal
        const far = spots.filter(o => Math.abs(o.x - h.x) > 25 && Math.abs(o.x - pos.x) > 22 && !herons.some(o2 => o2 !== h && Math.abs((o2.st === 'fly' ? o2.tx : o2.x) - o.x) < 8)), tg = far[Math.floor(Math.random() * far.length)];
        if (tg) Object.assign(h, { st: 'fly', k: 0, fx: h.x, fz: h.s * edge, tx: tg.x, ts: tg.s, dur: 4.5 + Math.abs(tg.x - h.x) / 7.5, one: 0 });
      } else if (h.st !== 'fly' && dh < 19) { h.nk = 'tall'; if (h.st === 'stalk') h.st = 'stand'; h.t = Math.max(h.t, 1.5); h.one = 0; }     // it has seen you: up goes the neck
      if (h.st === 'fly') {
        h.k += dt / h.dur; const k = Math.min(1, h.k), e = k * k * (3 - 2 * k), zt = h.ts * edge, ox = p.x, oz = p.z, oy = p.y;
        p.set(h.fx + (h.tx - h.fx) * e, yW + (1 - (1 - Math.min(1, Math.min(k, 1 - k) * 4.5)) ** 2) * 2.3, (h.fz + (zt - h.fz) * e) * (1 - 0.85 * Math.sin(Math.PI * k)));   // out over the middle of the canal, down to the far edge
        { let b = 0; for (const B0 of P.BRIDGES) b = Math.max(b, 1 - Math.max(0, Math.abs(p.x - B0.x) - B0.w / 2 - 1) / 7); b *= Math.min(1, Math.min(k, 1 - k) * 7); if (b > 0) { b = b * b * (3 - 2 * b); p.z *= 1 - 0.85 * b; p.y -= 0.75 * b; } }   // and through a bridge by the middle of its arch
        const vx = p.x - ox, vz = p.z - oz, air = Math.min(1, h.k * h.dur * 1.4), land = Math.max(0, 1 - (1 - k) * h.dur / 1.3), turnTo = land > 0.5 ? face(h.ts) : Math.hypot(vx, vz) > 1e-4 ? Math.atan2(vx, vz) : h.yaw; turn(h, turnTo, dt * 2.6);
        h.w += dt * (10.5 + 5 * (1 - air) + 3 * land); q.f1 = Math.sin(h.w) * (0.62 + 0.15 * (1 - air)) + 0.1; q.f2 = Math.sin(h.w - 1.0) * 0.42 - 0.15; q.tw = Math.cos(h.w) * -0.14; q.open = ease(q.open, 1, dt * 7); q.fan = land; q.air = true;
        q.pitch = ease(q.pitch, 0.4 * air - 0.75 * land - Math.max(0, (p.y - oy) / Math.max(dt, 1e-3)) * 0.12, dt * 5); q.legs = 2; q.trail = Math.min(air, 1 - land); if (q.trail < 0.02) q.legs = 0; want = land > 0.2 ? 'ease' : 'fly'; kn = 3.5; q.one = 0; q.crouch = 0;
        if (k >= 1) { Object.assign(h, { st: 'stand', x: h.tx, s: h.ts, t: 6 + Math.random() * 10, nk: 'tall' }); p.set(h.x, yW, zt); q.air = false; }
      } else {
        if (h.t <= 0) {                                                                                       // the next thing: wait (hunched, on one leg), stalk, strike
          const r = Math.random(); h.st = r < 0.25 ? 'stalk' : r < 0.48 ? 'strike' : 'stand'; h.t = h.st === 'strike' ? 5 : h.st === 'stalk' ? 4 + Math.random() * 4 : 10 + Math.random() * 26; h.hit = false; h.nk = h.st === 'stand' ? (Math.random() < 0.5 ? 'hunch' : 'ease') : 'fish'; h.one = h.nk === 'hunch' && Math.random() < 0.7 ? 1 + (h.i % 2) : 0;
          h.dir = Math.random() < 0.5 ? -1 : 1; if (!quiet(h.x + h.dir * 4, h.s)) h.dir = -h.dir;
        }
        want = h.nk; const off = turn(h, h.st === 'stalk' ? h.dir * Math.PI / 2 : face(h.s), dt * 1.1);     // along the edge while stalking, else facing the water
        if (h.st === 'stalk' && off < 0.3) { const step = Math.max(0, Math.sin(h.ph * 2.1)); h.x += h.dir * 0.34 * step * dt; if (!quiet(h.x + h.dir * 1.5, h.s)) h.dir = -h.dir; }
        if (h.st === 'strike') { const u = 5 - h.t; want = u < 3 ? 'fish' : u < 3.45 ? 'strike' : u < 4.1 ? 'fish' : 'tall'; kn = u > 3 && u < 3.5 ? 26 : 2.4; if (u > 3.12 && !h.hit) { h.hit = true; WATER.drop(h.x, h.s * (C.water - 0.3), 0.2, 0.04); } }   // leans out over the water, the stab, up with the bill to the sky to swallow
        p.set(h.x, yW, h.s * edge); q.air = false; q.legs = 0; q.one = h.one; q.pitch = ease(q.pitch, h.st === 'strike' && want === 'strike' ? 0.42 : want === 'fish' ? 0.16 : 0, dt * (want === 'strike' ? 14 : 2)); q.crouch = ease(q.crouch, h.one ? 0.03 : 0, dt * 2); q.open = ease(q.open, 0, dt * 5); q.f1 = ease(q.f1, 0.5, dt * 5); q.f2 = ease(q.f2, 0, dt * 5); q.fan = ease(q.fan, 0, dt * 4);
      }
      const W = NK[want]; for (let j = 0; j < 5; j++) q.nk[j] = ease(q.nk[j], W[j], dt * kn); q.hy = ease(q.hy, h.st === 'fly' || want === 'strike' ? 0 : Math.sin(h.ph * 0.23) * 0.6 + Math.sin(h.ph * 0.61) * 0.25, dt * 2);
      const sn = q.air ? 0 : snow(p.x, p.z); q.x = p.x; q.y = p.y + sn; q.z = p.z; q.yaw = h.yaw; q.shk = q.air ? 0 : 1; B.bird(h.i, q, dt);
    }
    B.end(pos.x, pos.z);
  };
  return { update, list: herons, herons: herons.map(h => [h.x, h.s]), spots: spots.length };
}
