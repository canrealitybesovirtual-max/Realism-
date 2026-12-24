// Cendrevoir: things thrown into the canal. Hold something, G (PUT, the right grip), look at the water instead of a table: it
// goes in on a true arc with a splash its size. What is lighter than water rides the live surface, drifts with the current and
// turns; paper soaks and goes down after a while; the rest sinks at once. Bread brings the ducks: those near paddle over, bolder
// than usual, and peck until it is gone. Rubbish and glass stay in your hand (that is what the bins are for), and so does the rod.
import { WATER } from './watersim.mjs';
import { specOf, title, isRubbish, isGlass } from './goods.mjs';

const BREAD = new Set(['boule', 'loaf', 'bretzel', 'bundt', 'croissant', 'painchoc', 'scones', 'galette', 'crepe', 'eclair', 'tart', 'pizza', 'popcorn', 'macarons']);
const LIGHT = new Set(['ball', 'bouquet', 'stem', 'bunch', 'wreath', 'stick', 'board', 'train', 'top', 'teddy', 'cabbage', 'squash', 'yarn', 'twine', 'spool', 'brush', 'bucket', 'cone', 'beanie', 'framed', 'ribbon', 'grapes', 'butter']);
const PAPER = new Set(['papers', 'sheet', 'slip', 'book', 'mapfold', 'folded', 'carton', 'parcel', 'roll', 'pouch', 'crumple']);
// how it takes the water: how much of its height is under, and how many seconds it stays up
export function floats(it) { const f = specOf(it).f; return BREAD.has(f) ? { sub: 0.5, up: 150, bread: true } : LIGHT.has(f) ? { sub: 0.45, up: 240 } : PAPER.has(f) ? { sub: 0.6, up: 45 } : null; }
export function refuses(it) { const s = specOf(it); return isRubbish(it) || isGlass(it) ? 'Not in the canal: there are bins on the quays' : s.f === 'canne' ? 'Not the rod' : /^CLE DE CHAMBRE|^PECHE|^PERMIS/.test(it.n) ? 'You still need that' : ''; }

export function makeAfloat(THREE, o) {
  const { P, LOCK, BOATS, ITEMS, ducks, swans, say, spray } = o, C = P.CANAL, W = C.water, MAX = 6, L = [], pool = [], S = { n: 0 };
  const X0 = -112, X1 = 114, OUT = { x: 0, y: 0, z: 0 }, V = new THREE.Vector3(), E = new THREE.Euler();
  const boatAt = (x, z, m = 0) => { for (const b of BOATS.list) { if (!b.g.visible) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw); if (Math.abs((x - b.x) * c - (z - b.z) * s) < b.len / 2 + m && Math.abs((x - b.x) * s + (z - b.z) * c) < b.beam / 2 + m) return b; } return null; };
  const edge = x => { for (const b of P.BRIDGES) if (Math.abs(x - b.x) < b.w / 2 + 0.2) return W - P.BRIDGE.pier - 0.15; return W - 0.15; };
  // where a look (origin, direction) meets the canal, within an easy throw; stop = how far the look is free
  function aim(a, d, stop) {
    if (d.y > -0.03 || (Math.abs(a.z) > 8.6 && a.y < 0.5)) return null; let t = (LOCK.levelAt(a.x) - a.y) / d.y; t = (LOCK.levelAt(a.x + d.x * t) - a.y) / d.y; const x = a.x + d.x * t, z = a.z + d.z * t;
    if (t < 0 || t > 13 || t > stop + 0.05 || Math.abs(z) > edge(x) || x < X0 || x > X1 || boatAt(x, z, 0.1)) return null;
    // the quay's edge or its parapet between your hand and the water
    if (Math.abs(a.z) > W) { const u = (Math.abs(a.z) - W) / Math.abs(a.z - z), y = a.y + d.y * t * u; if (y < C.yWharf + 0.02 && a.x > C.wharfX[0]) return null; }
    OUT.x = x; OUT.y = a.y + d.y * t; OUT.z = z; return OUT; }
  function toss(it, from, to) {
    let q = L.length >= MAX ? L.shift() : null; const h = q ? q.h : pool.pop() ?? ITEMS.holder(ITEMS.mats.outM, 0, false); if (!h.g.parent) o.scene.add(h.g);
    if (q) q.gone = true; from.updateWorldMatrix(true, false); V.setFromMatrixPosition(from.matrixWorld); h.set(it, ''); h.g.visible = true; h.g.scale.setScalar(1);
    const b = h.box, far = Math.hypot(to.x - V.x, to.z - V.z), T = 0.38 + far * 0.075; from.getWorldQuaternion(h.g.quaternion); E.setFromQuaternion(h.g.quaternion, 'YXZ');
    q = { it, h, f: floats(it), sz: h.size, tall: b[4] - b[1], x: V.x, y: V.y, z: V.z, vx: (to.x - V.x) / T, vy: (to.y - V.y) / T + 4.905 * T, vz: (to.z - V.z) / T, yaw: E.y, rx: E.x, rz: E.z, w: 1.5 + (S.n * 2.4 % 2), t: 0, in: false, sink: 0, eat: 0, kin: 0, used: 0, a0: 0, gone: false }; S.n++; h.g.position.copy(V);
    L.push(q); return q; }
  function end(q) { q.gone = true; q.h.g.visible = false; pool.push(q.h); }
  let tick = 0;
  function update(dt, pos) {
    if (!L.length) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i], g = q.h.g; q.t += dt;
      if (!q.in) {                                              // through the air
        q.vy -= 9.81 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rx += q.w * 2 * dt; q.yaw += q.w * dt; const lv = LOCK.levelAt(q.x);
        if (q.y <= lv + 0.02) { q.in = true; q.t = 0; const k = Math.min(1, q.sz * 2.2); WATER.drop(q.x, q.z, 0.14 + q.sz * 0.6, 0.035 + 0.11 * k); spray?.(q.x, lv, q.z, 0.5 + 1.5 * k); q.vx *= 0.25; q.vz *= 0.25; q.dip = -Math.min(0.12, 0.03 + q.sz * 0.25); q.vd = 0; }
      } else if (!q.f || q.t > q.f.up || q.eat >= 1) {                                           // down it goes
        q.sink += dt * (q.f ? 0.08 : 0.7); q.y -= dt * (q.f ? 0.08 : 0.7); q.x += q.vx * dt; q.z += q.vz * dt; if (q.sink > 0.15 + q.tall || q.eat >= 1) { end(q); L.splice(i, 1); continue; }
      } else {                                                                                   // on the water: up and down with it, along with the current, down the slope of a wave
        const e = 0.15, h = WATER.h(q.x, q.z), sx = (WATER.h(q.x + e, q.z) - WATER.h(q.x - e, q.z)) / (2 * e), sz = (WATER.h(q.x, q.z + e) - WATER.h(q.x, q.z - e)) / (2 * e), u = WATER.flow(q.x, q.z);
        q.vx += ((u - q.vx) * 0.9 - 9.81 * sx * 0.35) * dt; q.vz += (-q.vz * 0.9 - 9.81 * sz * 0.35) * dt; let x = LOCK.clampBoat(q.x + q.vx * dt, q.sz / 2), z = q.z + q.vz * dt; const zm = edge(x) - q.sz * 0.3;
        if (Math.abs(z) > zm) { if (Math.abs(z) - zm > 0.3) { x = q.x; q.vx *= -0.3; } else z = Math.sign(z) * zm; q.vz *= -0.3; } const b = boatAt(x, z, q.sz * 0.3); if (b) { const s = Math.sign(z - b.z) || 1; z += s * dt * 0.5; q.vx *= 0.9; }
        q.x = x; q.z = z; q.vd += (-q.dip * 60 - q.vd * 3.2) * dt; q.dip += q.vd * dt; q.w *= 1 - dt * 0.6; q.yaw += (q.w * 0.5 + 0.05) * dt; const k = Math.min(1, dt * 4); q.rx += (sz * 0.8 - Math.atan2(Math.sin(q.rx), Math.cos(q.rx))) * k; q.rz += (-sx * 0.8 - Math.atan2(Math.sin(q.rz), Math.cos(q.rz))) * k;
        g.scale.setScalar(1 - 0.6 * q.eat); q.y = LOCK.levelAt(q.x) + h + q.dip + q.tall * g.scale.x * (0.5 - q.f.sub);
        if (Math.hypot(q.x - pos.x, q.z - pos.z) > 70) { end(q); L.splice(i, 1); continue; }
      }
      g.position.set(q.x, q.y, q.z); E.set(q.rx, q.yaw, q.rz, 'YXZ'); g.quaternion.setFromEuler(E);
    }
    if ((tick -= dt) <= 0) { tick = 0.5; for (const q of L) if (q.in && q.f?.bread && q.t > 0.8 && q.t < q.f.up && q.eat < 1 && LOCK.levelAt(q.x) === C.yWater) for (const d of swans ?? []) if (!d.gone && !d.bread && d.busk < 0.2 && Math.hypot(d.x - q.x, d.z - q.z) < 14 && swans.filter(e => e.bread === q).length < 3) d.bread = q; for (const q of L) if (q.in && q.f?.bread && q.t > 0.8 && q.t < q.f.up) for (const d of ducks) if (d.st !== 'fly' && (!d.feed || d.feed.gone) && Math.hypot(d.x - q.x, d.z - q.z) < 18 && LOCK.levelAt(q.x) === C.yWater && q.kin < 5) { d.feed = q; const a = Math.atan2(d.z - q.z, d.x - q.x), n = q.kin++; if (n === 0) q.a0 = a; let best = 0, bd = 9; for (let k = 0; k < 5; k++) if (!(q.used & 1 << k)) { const e = q.a0 + k * 1.2566, f = Math.abs(Math.atan2(Math.sin(e - a), Math.cos(e - a))); if (f < bd) { bd = f; best = k; } } q.used |= 1 << best; d.fa = q.a0 + best * 1.2566; } }       // life.mjs steers them
  }
  return { S, L, aim, toss, update };
}
