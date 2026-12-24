// Cendrevoir: red squirrels in the plane trees (two in the churchyard, one under the boules court's trees).
// On the ground they move in bounds (an arc every ~40 cm, the tail streaming), stop to sit up and nibble with the tail
// curled up the back, cache a seed, then bound to the next spot near their tree or across to the next tree. Now and then
// one runs up a trunk in a slight spiral and disappears into the crown for a while, then comes down head first.
// Come within 5 m (8 m if you run) and it races to the nearest trunk, climbs, and stops 2 m up on the side of the
// trunk away from you, peering round it. Bodies: fauna.mjs.
import { fauna, COL } from './fauna.mjs';
import { POSES } from './fauna-shapes.mjs';
import { treeScale, hash } from './street-plan.mjs';
export function makeSquirrels(THREE, scene, P, groundAt) {
  const R = (a, b) => { const h = Math.sin(a * 39.71 + b * 83.13) * 43758.5453; return h - Math.floor(h); }, K = fauna(THREE, scene), F = K.add('squirrel', 3, { range: 80 }), PO = POSES.squirrel, ease = (a, b, k) => a + (b - a) * Math.min(1, k);
  const gnd = (x, z) => groundAt(x, z) + (K.snow ? K.snow(x, z) * 0.7 : 0);
  // home trees (plan TREES): each squirrel keeps to a group of trees
  const trees = P.TREES.filter(t => t.kind === 'plane'), byNear = (x, z) => trees.slice().sort((a, b) => Math.hypot(a.p[0] - x, a.p[1] - z) - Math.hypot(b.p[0] - x, b.p[1] - z));
  const groves = [[64, -114.25], [78, -114.25], [21, -43.4]].map(c => byNear(...c).filter(t => Math.hypot(t.p[0] - c[0], t.p[1] - c[1]) < 16).slice(0, 3));
  const onGrave = (x, z) => (P.GRAVES ?? []).some(g => Math.abs(x - g.p[0]) < 0.75 && z > g.p[1] - 0.45 && z < g.p[1] + 2.15);
  const blocked = (x, z) => onGrave(x, z) || (P.FEATURES ?? []).some(f => f.kind === 'boules' ? false : f.w && Math.abs(x - f.x) < f.w / 2 + 0.2 && Math.abs(z - f.z) < f.w / 2 + 0.2);
  const trunkR = () => 0.26;                                                 // (near enough for a foot of the tree)
  // the bark itself, as index.html stands each tree: its size, its turn, its small lean, six flat sides. Gives the point (x, z) at height h on the side a (cos, sin)
  const bark = (tr, h, a, o) => { const [x, z] = tr.p, k = treeScale(tr), ex = (hash(x, 11) - 0.5) * 0.06, ey = hash(x, 3) * 6.28, ez = (hash(z, 13) - 0.5) * 0.06, phi = Math.atan2(Math.cos(a), Math.sin(a)) - ey, seg = Math.PI / 3, w = ((phi % seg) + seg) % seg - seg / 2, R0 = (0.23 - 0.016 * h) * k * 0.866 / Math.cos(w) - 0.004;
    o[0] = x - ez * h * Math.cos(ey) + Math.cos(a) * R0; o[1] = z + ez * h * Math.sin(ey) + ex * h + Math.sin(a) * R0; return o; }, bk = [0, 0];
  const sq = groves.map((g, i) => { F.color(i, COL(['#8d5530', '#7c4a30', '#99633a'][i % 3]), COL('#dcd6c8'), 1 + i * 5, 0);
    const t0 = g[0].p, a = R(i, 1) * 6.28; return { i, g, yaw: a, v: 0, q: { x: 0, y: 0, z: 0, yaw: 0, sc: 1 + 0.06 * (i - 1), pose: PO.sit, hy: 0, hp: 0, hr: 0, eL: 0, eR: 0, ts: [0, 0, 0, 0], tu: [0, 0, 0, 0], gnd, air: false, hop: 0, M: null, rate: 9, breath: 0 }, m: new Float64Array(9), x: t0[0] + Math.cos(a) * 2, z: t0[1] + Math.sin(a) * 2, y: 0, st: 'sit', wait: 2 + R(i, 2) * 4, tree: null, h: 0, ang: 0, fwd: [0, -1], ph: 0, tgt: null, t: R(i, 3) * 9 }; });
  const pick = s => { for (let k = 0; k < 12; k++) { const tr = s.g[Math.floor(R(s.t, k) * s.g.length)].p, a = R(k, s.t) * 6.28, r = 0.8 + R(s.t + 1, k) * 3.2, x = tr[0] + Math.cos(a) * r, z = tr[1] + Math.sin(a) * r; if (!blocked(x, z)) return [x, z]; } return [s.x, s.z]; };
  function update(dt, pos, running, rain = 0) {
    for (const s of sq) {
      s.t += dt; s.wait -= dt;
      const dx = pos.x - s.x, dz = pos.z - s.z, near = Math.hypot(dx, dz) < (running ? 8 : 5) && Math.abs(pos.y - s.y) < 2;   // pos: the player's feet
      if (near && (s.st === 'sit' || s.st === 'hop')) { const tr = byNear(s.x, s.z)[0]; s.tree = tr; s.st = 'flee'; s.away = Math.atan2(-(pos.z - tr.p[1]), -(pos.x - tr.p[0])); }   // the side of the trunk away from you
      if (rain > 0.2 && s.st === 'sit') { s.tree = byNear(s.x, s.z)[0]; s.st = 'flee'; s.away = R(s.t, 9) * 6.28; s.up = true; }   // up into the crown out of the rain
      if (s.st === 'sit' && s.wait <= 0) { if (R(s.t, 7) < 0.22) { s.tree = s.g[Math.floor(R(s.t, 8) * s.g.length)]; s.st = 'flee'; s.away = R(s.t, 9) * 6.28; s.up = true; } else { s.tgt = pick(s); s.st = 'hop'; } }
      if (s.st === 'hop' || s.st === 'flee') {                       // bounding over the ground to a spot or to the foot of a trunk
        const [tx, tz] = s.st === 'flee' ? [s.tree.p[0] + Math.cos(s.away) * trunkR(0), s.tree.p[1] + Math.sin(s.away) * trunkR(0)] : s.tgt;
        const ex = tx - s.x, ez = tz - s.z, l = Math.hypot(ex, ez), sp = s.st === 'flee' ? 3.6 : 1.4;
        if (l < 0.08) { if (s.st === 'flee') { s.st = 'climb'; s.h = 0.05; s.ang = s.away; s.top = s.up ? 4.6 : 1.9 + R(s.t, 5) * 0.6; s.up = false; } else { s.st = 'sit'; s.wait = 2 + R(s.t, 11) * 6; } }
        else { const st = Math.min(l, sp * dt); s.x += ex / l * st; s.z += ez / l * st; s.fwd = [ex / l, ez / l]; s.ph = (s.ph + st / 0.38) % 1; }
        s.y = ease(s.y, gnd(s.x, s.z), dt * 16);
      } else if (s.st === 'climb') {                                  // up the trunk in a slight spiral; into the crown, or clinging to watch
        s.h = Math.min(s.top, s.h + dt * (s.top > 4 ? 1.6 : 2.4)); s.ang += dt * (s.top > 4 ? 0.5 : 0.15);
        if (s.h >= s.top) { if (s.top > 4) { s.st = 'crown'; scene.userData.shake?.(s.tree.p[0], s.tree.p[1], 0.4); s.wait = 20 + R(s.t, 12) * 40; } else { s.st = 'cling'; s.wait = 6 + R(s.t, 13) * 8; } }
      } else if (s.st === 'cling') {                                  // peering round the trunk; keeps on the far side while you move
        const away = Math.atan2(-(pos.z - s.tree.p[1]), -(pos.x - s.tree.p[0])); let da = ((away - s.ang + Math.PI) % 6.283 + 6.283) % 6.283 - Math.PI; s.ang += Math.max(-1.5 * dt, Math.min(1.5 * dt, da));
        if (s.wait <= 0 && !near) { s.st = 'down'; } else if (s.wait <= 0) s.wait = 3;
      } else if (s.st === 'crown') { if (s.wait <= 0 && rain < 0.1) { s.st = 'down'; s.h = 4.6; } }
      else if (s.st === 'down') { s.h -= dt * 1.4; if (s.h <= 0.05) { s.st = 'hop'; s.x = s.tree.p[0] + Math.cos(s.ang) * (trunkR(0) + 0.12); s.z = s.tree.p[1] + Math.sin(s.ang) * (trunkR(0) + 0.12); s.tgt = pick(s); } }
      // pose
      const hidden = s.st === 'crown' || (s.h > 3.9 && (s.st === 'climb' || s.st === 'down')), q = s.q; if (hidden) { F.hide(s.i); continue; }
      const flick = Math.max(0, Math.sin(s.t * 1.1 + s.i)) * Math.sin(s.t * 19) * 0.3;
      if (s.st === 'climb' || s.st === 'cling' || s.st === 'down') {
        const ty = groundAt(s.tree.p[0], s.tree.p[1]), ox = Math.cos(s.ang), oz = Math.sin(s.ang), f = s.st === 'down' ? -1 : 1, w = s.st === 'cling' ? Math.sin(s.t * 0.7) * 0.3 : 0, hop = s.st === 'cling' ? 0 : Math.abs(Math.sin(s.t * 13));
        bark(s.tree, s.h, s.ang, bk); s.x = bk[0]; s.z = bk[1]; s.y = ty;
        const m = s.m, tx = -oz, tz = ox, c = Math.cos(w), sn = Math.sin(w); m[3] = ox; m[4] = 0; m[5] = oz; m[6] = tx * sn; m[7] = f * c; m[8] = tz * sn; m[0] = m[4] * m[8] - m[5] * m[7]; m[1] = m[5] * m[6] - m[3] * m[8]; m[2] = m[3] * m[7] - m[4] * m[6];   // belly to the bark, nose up (or down)
        q.M = m; q.pose = PO.cling; q.stretch = 0.12 * hop; q.x = s.x; q.y = ty + s.h; q.z = s.z; q.hop = 0; q.hy = s.st === 'cling' ? Math.sin(s.t * 1.3) * 0.7 : 0; q.hp = s.st === 'cling' ? -0.35 : 0; q.shk = 0; q.tu[0] = 0; q.tu[1] = 0; q.tu[3] = flick * 1.4; s.fwd[0] = ox; s.fwd[1] = oz; s.yaw = Math.atan2(ox, oz);
      } else {                                                          // on the ground: bounds with the tail streaming, sits up nibbling with the tail up its back
        const sit = s.st === 'sit', to = Math.atan2(s.fwd[0], s.fwd[1]), d = Math.atan2(Math.sin(to - s.yaw), Math.cos(to - s.yaw)); s.yaw += Math.max(-1, Math.min(1, d * 4)) * dt * 11; const bnd = sit ? 0 : Math.abs(Math.sin(Math.PI * s.ph));
        q.M = null; q.stretch = 0; q.pose = sit ? PO.sit : PO.run; q.x = s.x; q.y = s.y; q.z = s.z; q.hop = bnd * (s.st === 'flee' ? 0.07 : 0.045); q.hy = sit ? Math.sin(s.t * 0.8) * 0.5 * (Math.sin(s.t * 0.31) > 0 ? 1 : 0.2) : 0; q.hp = sit ? 0.1 + 0.07 * Math.sin(s.t * 21) * (Math.sin(s.t * 0.9) > -0.3 ? 1 : 0) : 0; q.shk = 1; q.tu[0] = sit ? 0 : 0.35 * Math.sin(s.ph * 6.283); q.tu[1] = sit ? 0 : 0.2 * Math.sin(s.ph * 6.283 - 0.8); q.tu[3] = flick;
      }
      q.yaw = s.yaw; F.quad(s.i, q, dt);
    }
    F.end(pos.x, pos.z);
  }
  return { update, list: sq };
}
