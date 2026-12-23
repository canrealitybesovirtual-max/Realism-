// Cendrevoir: somewhere to sit. Every chair, stool, sofa, bench, pew and choir stall is a seat: the interiors record
// theirs as they are built (interior.mjs SEAT, nave.mjs), the cafe terraces and the public benches come from the plan.
// A seat: p (x, z) its middle, y the floor it stands on, h its height, face the way you look, half: a bench or a pew
// has room along its length and you sit where you point. listSeats is plain data (test.mjs checks it); makeSeats finds
// the seat you mean, puts you on it with a short ease of the view and stands you up again where you stood before, so you
// never get up into a table. What you look straight at (strong) comes before the counter and the doors; a seat that is
// only close by (weak) comes after them.
const EYE = 0.74;                                            // a seated grown-up's eyes over the seat

// what is solid at a point: the colliders by 4 m squares; hit(x, z, r, y0, y1, skip) -> the first one touching, or null
export function solids(cols) {
  const G = new Map(), K = 4;
  for (const c of cols) { if (c.t === 'mesh') continue; const r = (c.t === 'box' ? Math.hypot(c.h[0], c.h[2]) : c.r) + 0.4; for (let i = Math.floor((c.c[0] - r) / K); i <= Math.floor((c.c[0] + r) / K); i++) for (let j = Math.floor((c.c[2] - r) / K); j <= Math.floor((c.c[2] + r) / K); j++) { const k = i + ',' + j; (G.get(k) ?? G.set(k, []).get(k)).push(c); } }
  return (x, z, r, y0, y1, skip) => {
    for (const c of G.get(Math.floor(x / K) + ',' + Math.floor(z / K)) ?? []) {
      const hy = c.t === 'box' ? c.h[1] : c.hh; if (c.c[1] - hy > y1 || c.c[1] + hy < y0 || c.tag === skip) continue;
      const dx = x - c.c[0], dz = z - c.c[2]; if (c.t !== 'box') { if (Math.hypot(dx, dz) < c.r + r) return c; continue; }
      const co = Math.cos(c.yaw ?? 0), s = Math.sin(c.yaw ?? 0), u = Math.max(0, Math.abs(dx * co - dz * s) - c.h[0]), v = Math.max(0, Math.abs(dx * s + dz * co) - c.h[2]); if (u * u + v * v < r * r + 1e-9) return c;
    }
    return null;
  };
}
export const OWN = { 'barber chair': 'barber chair', 'choir stall': 'choir stalls' };   // the seat's own collider rises past your head

// of a room's seats, the ones a person can use: headroom (not under a shelf or a low rafter), and for the edge of a bed
// a free place for your knees (not the side against the wall)
const usable = (s, hit) => { const y = s.y, a = y + s.h + EYE; if (s.kind === 'bed') { let n = 0; for (const t of [-s.half, 0, s.half]) if (!hit(s.p[0] - s.face[1] * t + s.face[0] * 0.5, s.p[1] + s.face[0] * t + s.face[1] * 0.5, 0.2, y + 0.33, a)) n++; if (n < 2) return false; } return !hit(s.p[0], s.p[1], 0.11, a - 0.1, a + 0.12, OWN[s.kind]); };
export const fitSeats = (L, hit, id) => L.filter(s => usable(s, hit)).map(s => ({ ...s, id }));       // upstairs (upstairs.mjs: the house you are in)

export function listSeats(P, T) {
  const L = [], hit = solids(T.colliders);
  for (const I of T.interiors) for (const s of I.seats ?? []) L.push({ ...s, id: I.id });
  // the terrace chairs (their local +z faces the table)
  const near = (x, z) => { let b = null, bd = 14; for (const d of P.DOORS) if (d.id === 'cafe' || d.id === 'brasserie') { const q = Math.hypot(d.p[0] - x, d.p[1] - z); if (q < bd) { bd = q; b = d.id; } } return b; };
  for (const q of P.PROPS) if (q.m === 'painted_wooden_chair_01') L.push({ p: [q.p[0] + Math.sin(q.yaw) * 0.02, q.p[1] + Math.cos(q.yaw) * 0.02], y: q.y ?? 0, h: 0.46, face: [Math.sin(q.yaw), Math.cos(q.yaw)], half: 0, kind: 'terrace chair', id: null, shop: near(...q.p) });
  for (const b of P.BENCHES) L.push({ p: [b.p[0] + b.face[0] * 0.05, b.p[1] + b.face[1] * 0.05], y: b.y ?? 0, h: 0.46, face: b.face, half: 0.55, kind: 'bench', id: null, open: true });
  for (const s of T.high?.seats ?? []) L.push(s);                     // the oak benches on the wall-walk
  // a stove bench with a bookcase standing over it is no place to sit
  return L.filter(s => s.kind === 'bed' ? usable(s, hit) : s.kind !== 'stove bench' || !hit(s.p[0], s.p[1], 0.11, s.y + s.h + 0.64, s.y + s.h + 0.86));
}

export function makeSeats(THREE, o) {
  const { P, T, PL, camera, rig, renderer, say, body, pcol } = o, xrOn = () => renderer.xr.isPresenting, L = listSeats(P, T);
  const S = { list: L, hit: null, last: null, lastKind: '', quiet: 0, t: 0 }, _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _h = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  // seats by 8 m squares: only the ones round you are looked at
  const G = new Map(), cell = (x, z) => Math.floor(x / 8) + ',' + Math.floor(z / 8), put = s => { const k = cell(s.p[0], s.p[1]); (G.get(k) ?? G.set(k, []).get(k)).push(s); };
  L.forEach(put); const NONE = [];
  const out = { s: null, x: 0, z: 0, strong: false, d: 0 };
  // where you look from and to: the headset's right controller, else your eyes
  function ray() {
    const c = xrOn() ? o.XR.ctrl.find(q => q.userData.hand === 'right') : null;
    if (c) { c.updateWorldMatrix(true, false); _o.setFromMatrixPosition(c.matrixWorld); _d.set(0, 0, -1).applyQuaternion(_q.setFromRotationMatrix(c.matrixWorld)).normalize(); }
    else { _o.set(PL.pos.x, PL.pos.y + PL.eye, PL.pos.z); _d.set(0, 0, -1).applyEuler(_e.set(PL.pitch, PL.yaw, 0, 'YXZ')); }
  }
  // the seat you mean, or null. taken(s): something else has it (a bed's own, a table laid for no one)
  function pick() {
    ray(); let bs = 1e9; out.s = null; const px = PL.pos.x, pz = PL.pos.z, fl = Math.hypot(_d.x, _d.z) || 1e-6;
    const cx = Math.floor(px / 8), cz = Math.floor(pz / 8);
    const up = o.up?.() ?? null; for (let n = 0; n < 10; n++) for (const s of (n === 9 ? up : G.get(cx + n % 3 - 1 + ',' + (cz + (n / 3 | 0) - 1))) ?? NONE) {
      if (Math.abs(s.y - PL.pos.y) > 0.55) continue;
      let x = s.p[0], z = s.p[1];
      if (s.half > 0) {                                         // along a bench: where your look crosses it, else the nearest place on it
        const ax = -s.face[1], az = s.face[0], y = s.y + s.h, t0 = (px - x) * ax + (pz - z) * az, dn = _d.y < -0.05 ? (y - _o.y) / _d.y : 0, k = dn > 0 && dn < 3 ? (_o.x + _d.x * dn - x) * ax + (_o.z + _d.z * dn - z) * az : t0, t = Math.max(-s.half, Math.min(s.half, k));
        x += ax * t; z += az * t;
      }
      const d = Math.hypot(x - px, z - pz); if (d > 1.75) continue;
      const vx = x - _o.x, vy = s.y + s.h + 0.12 - _o.y, vz = z - _o.z, v = Math.hypot(vx, vy, vz), al = vx * _d.x + vy * _d.y + vz * _d.z, off = Math.sqrt(Math.max(0, v * v - al * al));
      const strong = al > 0 && off < 0.3, turn = (vx * _d.x + vz * _d.z) / fl / (Math.hypot(vx, vz) || 1e-6), weak = s.kind === 'bed' ? false : s.open ? d < 1.1 : d < 1.05 && turn > 0.55; if (!strong && !weak) continue;
      const score = (strong ? off * 2 : 2 + (1 - turn)) + d * 0.35; if (score >= bs) continue;
      if (!o.clear(px, PL.pos.y + 1.42, pz, x, z)) continue;               // a wall or a shut door in between
      bs = score; out.s = s; out.x = x; out.z = z; out.strong = strong; out.d = d;
    }
    return out.s ? out : null;
  }
  const NAME = { bed: 'Edge of the bed', 'terrace chair': 'Chair', banquette: 'Banquette', chair: 'Chair', pew: 'Pew' }, name = s => NAME[s.kind] ?? s.kind[0].toUpperCase() + s.kind.slice(1);
  // the ease: the view starts where your eyes were and settles where they are now
  const E = { x: 0, y: 0, z: 0, yaw: 0, t: 0, len: 0.55 };
  function easeFrom(x, y, z, yaw) { E.x = x; E.y = y; E.z = z; E.yaw = yaw; E.t = E.len; }
  function ease(dt) {
    if (E.t <= 0 || xrOn()) { E.t = 0; return; }
    E.t = Math.max(0, E.t - dt); const k = E.t / E.len, s = k * k * (3 - 2 * k);
    rig.position.x += E.x * s; rig.position.y += E.y * s; rig.position.z += E.z * s; camera.rotation.y += E.yaw * s;
  }
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function sit(h) {
    const s = h.s, two = s.two && (PL.pos.x - h.x) * s.face[0] + (PL.pos.z - h.z) * s.face[1] < 0 ? -1 : 1, fx = s.face[0] * two, fz = s.face[1] * two, yaw = Math.atan2(-fx, -fz), eye = s.h + EYE;
    const from = s.open ? [h.x + fx * 0.75, s.y + 0.05, h.z + fz * 0.75] : [PL.pos.x, PL.pos.y, PL.pos.z], ox = PL.pos.x, oy = PL.pos.y + PL.eye, oz = PL.pos.z, y0 = PL.yaw;
    PL.sit = { seat: s, s: { x: h.x, y: s.y, z: h.z, yaw }, face: [fx, fz], from, drop: 0 }; PL.eye = eye; PL.yaw = yaw; PL.pitch = -0.12; PL.vy = 0;
    PL.pos.set(h.x, s.y, h.z); body.setTranslation(PL.pos, true); body.setNextKinematicTranslation(PL.pos); pcol.setEnabled(false);
    if (xrOn()) {                                               // turn the rig to the seat; a standing player is lowered (on a bar stool: raised) to a seated head
      o.headW(_h); const a = yaw - rig.rotation.y; rig.position.sub(_h).applyAxisAngle(UP, a).add(_h); rig.rotation.y += a; o.headW(_h);
      const hh = _h.y - rig.position.y; PL.sit.drop = hh > 1.35 ? hh - eye : Math.min(0, hh - eye);
    } else easeFrom(ox - h.x, oy - s.y - eye, oz - h.z, wrap(y0 - yaw));
    S.quiet = 1; const w = o.words?.(s); if (w !== '') say(w ?? `${name(s)} · ${xrOn() ? 'stick' : o.touch ? 'thumb stick' : 'W / E'}: stand up${s.open && !xrOn() && !o.touch ? ' · T: let time pass' : ''}`);
  }
  function stand() {
    const q = PL.sit; if (!q) return; const ox = PL.pos.x, oy = PL.pos.y + PL.eye, oz = PL.pos.z; o.onStand?.(q); PL.sit = null; PL.eye = 1.65; pcol.setEnabled(true); const pitch = PL.pitch;
    o.teleport(q.from[0], q.from[2], xrOn() ? rig.rotation.y : PL.yaw, q.from[1] + 0.02); PL.pitch = pitch;
    if (!xrOn()) easeFrom(ox - PL.pos.x, oy - PL.pos.y - PL.eye, oz - PL.pos.z, 0); S.last = null; S.quiet = 1.2;
  }
  // E, before the counter (what you look straight at) and after it and the doors (what is only close by)
  const strong = () => { const h = pick(); if (!h || !h.strong) return false; sit(h); return true; };
  const weak = () => { const h = pick(); if (!h) return false; sit(h); return true; };
  // the word when you come to a seat: once per kind while you stay among them
  function prompt(dt, blocked) {
    S.quiet = Math.max(0, S.quiet - dt); if ((S.t -= dt) > 0) return S.hit; S.t = 0.14; const h = PL.sit ? null : pick(), s = h && (h.strong || !blocked) ? h.s : null; S.hit = s;
    if (s !== S.last) { S.last = s; if (s && S.quiet <= 0 && (s.kind !== S.lastKind || performance.now() - (S.said ?? -1e9) > 9000)) { S.lastKind = s.kind; S.said = performance.now(); say(`${name(s)} (E: sit down)`); } }
    return s;
  }
  return { S, list: L, pick, sit, stand, strong, weak, prompt, ease, add: q => { for (const s of q) { L.push(s); put(s); } } };
}
