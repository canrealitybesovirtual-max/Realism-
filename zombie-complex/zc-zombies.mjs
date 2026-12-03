// Zombies for one level of the complex (CQC's Zombie Complex map, Floor 100 first). The game supplies what it owns:
//   host.los(from, to)        -> true when nothing static is between (a ray)
//   host.hurt(dmg, fromPos)   -> the player takes a hit
//   host.sound(kind, pos)     -> 'groan' | 'scream' | 'attack' | 'hit' | 'die' at a point
//   host.door(pos, dir)       -> opens a shut door in front of pos (the complex's pushDoors)
//   host.drawn(globalCell)    -> that cell is drawn this frame (portal culling): only then posed and animated
// Each zombie is a copy (SkeletonUtils.clone: shared geometry and materials) of one skinned template per model kind
// (zc-npc.mjs skinProto: the zombie pack's X Bot skeleton and clips). Walking: a flow field on the level's walking grid
// (zc-world navGrid), rebuilt toward the player every 0.4 s (Dijkstra, 8 neighbours, no corner cutting); a zombie that
// sees the player within 8 m walks straight at him. Hits come from the game (hit(z, part, dmg, dir)).
import * as THREE from 'three';
import { clone as skelClone } from 'three/addons/utils/SkeletonUtils.js';
import { skinProto, loadZanim } from './zc-npc.mjs';

const BASE = new URL('./', import.meta.url).href;
export const ZCFG = {
  hp: 100, headK: 4, reach: 1.15, dmg: [14, 22], hear: 22, sight: 18, close: 8,
  walk: [0.55, 1.0], run: 2.9, runShare: 0.18, turn: 3.2, sepR: 0.55, flowDt: 0.4, flowMax: 260,
  corpseMax: 10, corpseT: 90
};

export async function createZombies({ scene, KIT, grid, host, kinds = ['zf1', 'zgirl', 'zwoman'], seed = null }) {
  const Z = await loadZanim(BASE + 'models/npc/');
  const T = {};                                            // template per kind
  for (const k of kinds) {
    const P = await KIT.proto(k); if (!P) continue;
    const S = skinProto(P, Z.J, Z.Qa, Z.Ha, [0.55, 0.14]);
    const by = {}; for (const c of S.clips) by[c.name] = c;
    T[k] = { S, by, H: S.H };
  }
  const tk = Object.keys(T); if (!tk.length) throw new Error('no zombie models');
  const G = grid, NX = G.nx, NZ = G.nz, NC = NX * NZ;
  const flow = new Float32Array(NC).fill(1e9), heap = new Int32Array(NC * 8), hkey = new Float32Array(NC * 8);
  const list = [];
  // cells joined to the seed (the player's start): zombies spawn only there (no zombie stuck behind a locked door)
  const reach = new Uint8Array(NC);
  const cellOf = (x, z) => { const i = Math.floor((x - G.x0) / G.cs), k = Math.floor((z - G.z0) / G.cs); return i < 0 || k < 0 || i >= NX || k >= NZ ? -1 : k * NX + i; };
  const freeAt = (x, z) => { const c = cellOf(x, z); return c >= 0 && G.free[c] === 1; };
  const cx = c => G.x0 + ((c % NX) + 0.5) * G.cs, cz = c => G.z0 + (Math.floor(c / NX) + 0.5) * G.cs;
  const nearFree = (x, z, R = 6) => {                       // the free cell nearest (x, z)
    const c0 = cellOf(x, z); if (c0 >= 0 && G.free[c0]) return c0;
    const i0 = Math.floor((x - G.x0) / G.cs), k0 = Math.floor((z - G.z0) / G.cs);
    for (let r = 1; r < R; r++) for (let k = k0 - r; k <= k0 + r; k++) for (let i = i0 - r; i <= i0 + r; i++) {
      if (i < 0 || k < 0 || i >= NX || k >= NZ || (Math.abs(i - i0) !== r && Math.abs(k - k0) !== r)) continue;
      if (G.free[k * NX + i]) return k * NX + i;
    }
    return -1;
  };
  if (seed) { const s0 = nearFree(seed.x, seed.z, 8); if (s0 >= 0) { const st = [s0]; reach[s0] = 1;
    while (st.length) { const c = st.pop(), i = c % NX, k = (c - i) / NX; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + a, kk = k + b; if (ii < 0 || kk < 0 || ii >= NX || kk >= NZ) continue; const o = kk * NX + ii; if (G.free[o] && !reach[o]) { reach[o] = 1; st.push(o); } } } } }
  else reach.set(G.free);
  // flow field toward the player's cell (distance in metres along the grid)
  let flowAt = -1, flowT = 0;
  function buildFlow(goal) {
    flow.fill(1e9); if (goal < 0) return;
    let n = 0; const push = (c, d) => { let i = n++; heap[i] = c; hkey[i] = d; while (i > 0) { const p = (i - 1) >> 1; if (hkey[p] <= hkey[i]) break; const tc = heap[p], td = hkey[p]; heap[p] = heap[i]; hkey[p] = hkey[i]; heap[i] = tc; hkey[i] = td; i = p; } };
    const pop = () => { const c = heap[0]; n--; if (n > 0) { heap[0] = heap[n]; hkey[0] = hkey[n]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < n && hkey[l] < hkey[m]) m = l; if (r < n && hkey[r] < hkey[m]) m = r; if (m === i) break; const tc = heap[m], td = hkey[m]; heap[m] = heap[i]; hkey[m] = hkey[i]; heap[i] = tc; hkey[i] = td; i = m; } } return c; };
    flow[goal] = 0; push(goal, 0);
    const cs = G.cs, dg = cs * Math.SQRT2;
    while (n > 0 && n < heap.length - 8) {
      const top = hkey[0], c = pop(); if (top > flow[c]) continue; if (top > ZCFG.flowMax * cs) break;
      const i = c % NX, k = (c - i) / NX;
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        if (!di && !dk) continue; const a = i + di, b = k + dk; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
        const o = b * NX + a; if (!G.free[o]) continue;
        if (di && dk && (!G.free[k * NX + a] || !G.free[b * NX + i])) continue;   // no corner cutting
        const d = top + (di && dk ? dg : cs); if (d < flow[o]) { flow[o] = d; push(o, d); }
      }
    }
  }
  // the next point to walk to from (x, z): a few cells down the gradient
  const _t = { x: 0, z: 0 };
  function flowStep(x, z, steps = 3) {
    let c = cellOf(x, z); if (c < 0 || flow[c] >= 1e9) { c = nearFree(x, z, 4); if (c < 0) return null; }
    for (let s = 0; s < steps; s++) {
      const i = c % NX, k = (c - i) / NX; let best = c, bd = flow[c];
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) { const a = i + di, b = k + dk; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const o = b * NX + a; if (flow[o] < bd) { bd = flow[o]; best = o; } }
      if (best === c) break; c = best;
    }
    _t.x = cx(c); _t.z = cz(c); return _t;
  }

  function spawn(x, z, yaw = Math.random() * 6.28, kind = null) {
    const k = kind && T[kind] ? kind : tk[Math.floor(Math.random() * tk.length)], t = T[k];
    const root = skelClone(t.S.root); root.position.set(x, G.y, z); root.rotation.y = yaw;
    root.traverse(o => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; } });
    scene.add(root);
    const bone = n => { let b = null; root.traverse(o => { if (!b && o.isBone && o.name === n) b = o; }); return b; };
    const mixer = new THREE.AnimationMixer(root);
    const z0 = { k, t, root, mixer, act: null, clip: '', hp: ZCFG.hp, st: 'idle', stT: 0, yaw, speed: 0, vx: 0, vz: 0,
      head: bone('Head'), hips: bone('Hips'), runner: Math.random() < ZCFG.runShare, walkV: ZCFG.walk[0] + Math.random() * (ZCFG.walk[1] - ZCFG.walk[0]),
      atkT: 0, atkHit: false, stuckT: 0, noGo: 0, losT: Math.random() * 0.3, sees: false, groanT: 3 + Math.random() * 8, deadT: 0, cell: cellOf(x, z), id: list.length, drawn: true };
    play(z0, 'idle', true);
    list.push(z0);
    return z0;
  }
  function play(z, name, loop, fade = 0.25, ts = 1) {
    const c = z.t.by[name] || z.t.by.idle; if (!c || z.clip === name) return;
    const a = z.mixer.clipAction(c); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = !loop; a.timeScale = ts; a.play();
    if (z.act && z.act !== a) z.act.crossFadeTo(a, fade, false);
    z.act = a; z.clip = name;
  }
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function alert(z) { if (z.st === 'idle') { z.st = 'notice'; z.stT = 0; if (Math.random() < 0.45) { play(z, 'scream', false, 0.2); host.sound('scream', z.root.position); } } }
  // a round, a fragment, a blast: dmg in hit points, part 'head' | 'body', dir = the push
  function hit(z, part, dmg, dir) {
    if (z.st === 'dead') return false;
    z.hp -= part === 'head' ? dmg * ZCFG.headK : dmg;
    if (z.hp <= 0) { die(z, part, dir); return true; }
    host.sound('hit', z.root.position);
    if (z.st === 'idle' || z.st === 'notice') { z.st = 'chase'; z.stT = 0; }
    if (Math.random() < 0.4 && z.st !== 'attack') { z.st = 'stagger'; z.stT = 0; play(z, pick(['hit reaction', 'hit reaction 3']), false, 0.1); }
    return true;
  }
  function die(z, part, dir) {
    z.st = 'dead'; z.stT = 0; z.deadT = 0; z.speed = 0; z.hp = 0;
    play(z, part === 'head' || Math.random() < 0.5 ? 'death' : 'dying', false, 0.12);
    host.sound('die', z.root.position);
    const dead = list.filter(q => q.st === 'dead'); if (dead.length > ZCFG.corpseMax) remove(dead[0]);
  }
  function remove(z) { const i = list.indexOf(z); if (i >= 0) list.splice(i, 1); scene.remove(z.root); z.mixer.stopAllAction(); z.removed = true; }
  function hear(pos, r = ZCFG.hear) { for (const z of list) if (z.st !== 'dead' && z.root.position.distanceToSquared(pos) < r * r) { alert(z); if (z.st === 'notice') z.stT = 1; } }

  const _v = new THREE.Vector3(), _h = new THREE.Vector3();
  // player = feet position (world), eye = head (world)
  function update(dt, player, eye) {
    if ((flowT -= dt) <= 0) { flowT = ZCFG.flowDt; const pc = nearFree(player.x, player.z, 5); if (pc >= 0) { buildFlow(pc); flowAt = pc; } }
    for (const z of list) {
      z.stT += dt;
      const p = z.root.position, dx = player.x - p.x, dz = player.z - p.z, dist = Math.hypot(dx, dz), sameFloor = Math.abs(player.y - G.y) < 1.2;
      z.drawn = host.drawn(G.cell[cellOf(p.x, p.z)] ?? -1) || dist < 6;
      if (z.st === 'dead') { z.deadT += dt; if (z.deadT > ZCFG.corpseT) { remove(z); continue; } if (z.drawn && z.deadT < 6) z.mixer.update(dt); z.root.visible = z.drawn; continue; }
      // senses (4 Hz): sight within range and line of sight
      if ((z.losT -= dt) <= 0) { z.losT = 0.25; _h.set(p.x, G.y + z.t.H * 0.9, p.z); z.sees = sameFloor && dist < ZCFG.sight && host.los(_h, eye); if (z.sees) alert(z); }
      if ((z.groanT -= dt) <= 0) { z.groanT = (z.st === 'idle' ? 7 : 3) + Math.random() * 6; if (dist < 25) host.sound('groan', p); }
      let want = 0, tx = p.x, tz = p.z;
      if (z.st === 'notice') { if (z.stT > (z.clip === 'scream' ? 1.6 : 0.4)) { z.st = 'chase'; z.stT = 0; } }
      else if (z.st === 'stagger') { if (z.stT > 0.9) { z.st = 'chase'; z.stT = 0; } }
      else if (z.st === 'attack') {
        const c = z.act && z.act.getClip(), d = c ? c.duration : 1;
        if (!z.atkHit && z.stT > d * 0.42) { z.atkHit = true; if (dist < ZCFG.reach + 0.35 && sameFloor) host.hurt(ZCFG.dmg[0] + Math.random() * (ZCFG.dmg[1] - ZCFG.dmg[0]), p); }
        if (z.stT > Math.min(d, 1.6)) { z.st = 'chase'; z.stT = 0; }
        z.yaw = turnTo(z.yaw, Math.atan2(dx, dz), dt * 2);
      } else if (z.st === 'chase') {
        if (dist < ZCFG.reach && sameFloor) { z.st = 'attack'; z.stT = 0; z.atkHit = false; play(z, pick(['punch', 'attack 2', 'headbutt']), false, 0.15, 1.25); host.sound('attack', p); }
        else {
          want = z.runner ? ZCFG.run : z.walkV;
          if (z.sees && dist < ZCFG.close) { tx = player.x; tz = player.z; }
          else { const s = flowStep(p.x, p.z, z.stuckT > 0 ? 1 : 3); if (s) { tx = s.x; tz = s.z; } else want = 0; }   // caught on a corner: one cell at a time
        }
      }
      // move: toward (tx, tz), apart from the others, never into a blocked cell (slide along x or z)
      let mx = tx - p.x, mz = tz - p.z; const ml = Math.hypot(mx, mz);
      if (ml > 0.05 && want > 0) { mx /= ml; mz /= ml; } else { mx = mz = 0; want = 0; }
      for (const o of list) { if (o === z || o.st === 'dead') continue; const ox = p.x - o.root.position.x, oz = p.z - o.root.position.z, d2 = ox * ox + oz * oz; if (d2 > 1e-6 && d2 < ZCFG.sepR * ZCFG.sepR) { const d = Math.sqrt(d2), k = (ZCFG.sepR - d) / ZCFG.sepR; mx += ox / d * k * 1.5; mz += oz / d * k * 1.5; } }
      z.speed += (want - z.speed) * Math.min(1, dt * 4);
      if (want > 0) z.yaw = turnTo(z.yaw, Math.atan2(mx, mz), dt * ZCFG.turn);
      const sp = z.speed * dt, nx = p.x + mx * sp, nz = p.z + mz * sp, ox = p.x, oz = p.z;
      if (sp > 0) {
        if (freeAt(nx, nz)) { p.x = nx; p.z = nz; } else if (freeAt(nx, p.z)) p.x = nx; else if (freeAt(p.x, nz)) p.z = nz;
        if (z.speed > 0.2) { _v.set(Math.sin(z.yaw), 0, Math.cos(z.yaw)); host.door(p, _v); }
      }
      // no headway while trying to walk: steer cell by cell for a while
      if (want > 0 && Math.hypot(p.x - ox, p.z - oz) < sp * 0.3) { if ((z.noGo = (z.noGo || 0) + dt) > 0.6) { z.stuckT = 2.5; z.noGo = 0; } } else z.noGo = 0;
      if (z.stuckT > 0) z.stuckT -= dt;
      p.y = G.y; z.root.rotation.y = z.yaw;
      // clips by what he does
      if (z.st === 'chase' || z.st === 'idle') {
        if (z.speed > 1.8) play(z, 'run', true, 0.25, z.speed / 3.1);
        else if (z.speed > 0.15) play(z, z.walkV < 0.75 ? 'walk 2' : 'walk', true, 0.3, z.walkV < 0.75 ? z.speed / 0.34 * 0.35 : z.speed / 1.0);
        else if (z.st === 'idle') play(z, z.id % 3 === 0 ? 'idle 2' : z.id % 3 === 1 ? 'idle 3' : 'idle', true, 0.4);
        else play(z, 'idle 4', true, 0.3);
      }
      z.root.visible = z.drawn;
      if (z.drawn) z.mixer.update(dt);
    }
  }
  function turnTo(a, b, k) { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + Math.max(-k, Math.min(k, d)); }
  // free spawn spots at least minD from (x, z) along the grid, spread out
  function spots(n, x, z, minD = 12) {
    const out = [], tries = 4000;
    for (let t = 0; t < tries && out.length < n; t++) {
      const c = Math.floor(Math.random() * NC); if (!G.free[c] || !reach[c]) continue;
      const px = cx(c), pz = cz(c); if (Math.hypot(px - x, pz - z) < minD) continue;
      if (out.some(o => Math.hypot(o[0] - px, o[1] - pz) < 3)) continue;
      out.push([px, pz]);
    }
    return out;
  }
  const dbg = (px, pz) => { let free = 0, reach = 0; for (let c = 0; c < NC; c++) { if (G.free[c]) free++; if (flow[c] < 1e9) reach++; }
    return { nx: NX, nz: NZ, free, reach, flowAt, pc: cellOf(px, pz), pfree: G.free[cellOf(px, pz)], zs: list.map(z => { const c = cellOf(z.root.position.x, z.root.position.z); return [c, G.free[c], Math.round(flow[c]), +z.speed.toFixed(2)]; }) }; };
  const probe = i => { const z = list[i], p = z.root.position, c = cellOf(p.x, p.z), ii = c % NX, kk = (c - ii) / NX, nb = [];
    for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) { const o = (kk + dk) * NX + ii + di; nb.push(G.free[o] ? Math.round(flow[o] * 10) / 10 : '#'); }
    const s = flowStep(p.x, p.z, 1); return { st: z.st, speed: z.speed, runner: z.runner, walkV: z.walkV, stuckT: z.stuckT, f: Math.round(flow[c] * 10) / 10, nb, step: s && [s.x - p.x, s.z - p.z], p: [p.x, p.z] }; };
  return { list, spawn, hit, hear, update, spots, kinds: tk, remove, dbg, probe, alive: () => list.filter(z => z.st !== 'dead').length };
}
