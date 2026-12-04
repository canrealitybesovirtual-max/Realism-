// Zombies for one level of the complex (CQC's Zombie Complex map, Floor 100 first). The game supplies what it owns:
//   host.los(from, to)        -> true when nothing static is between (a ray)
//   host.hurt(dmg, fromPos)   -> the player takes a hit
//   host.sound(kind, pos)     -> 'groan' | 'scream' | 'attack' | 'hit' | 'die' | 'breath' at a point
//   host.door(pos, dir)       -> opens a shut door in front of pos (the complex's pushDoors)
//   host.drawn(globalCell)    -> that cell is drawn this frame (portal culling): only then posed and animated
// Each zombie is a copy (SkeletonUtils.clone: shared geometry and materials) of one skinned template per model kind
// (zc-npc.mjs skinProto: the zombie pack's X Bot skeleton and clips). Walking: flow fields on the level's walking grid
// (zc-world navGrid): one toward the player (rebuilt every 0.4 s) and one from the last loud noise (path distance =
// who can hear it).
// Behaviour (owner's brief): idle zombies drift between idles. A gunshot is heard along the corridors (path distance:
// pistol ~24 m, rifle ~30 m, AWM ~36 m, a can ~8 m): they walk toward where it came from (not the exact spot), alert,
// and look round there. Seeing you: they startle, turn slowly to you, stare (head on you), scream, then rush. Chasing:
// a slow human walk that speeds up the longer they hunt you; they only sprint (95 % of your sprint) while you sprint
// away from them or after you shoot at them. Every clip of the pack has a use: idles, walks, run, scream, transitions,
// the turn (its turn carried into the root), attacks, hit reactions, knockdowns, get-ups, crawl, deaths.
import * as THREE from 'three';
import { clone as skelClone } from 'three/addons/utils/SkeletonUtils.js';
import { skinProto, loadZanim } from './zc-npc.mjs';

const BASE = new URL('./', import.meta.url).href;
export const ZCFG = {
  hp: 100, headK: 4, reach: 1.15, dmg: [14, 22],
  sight: 22, sightAlert: 28, fov: 1.3, fovAlert: 1.75, near: 3.5,          // m, half-angle (rad) of view, seen anyway within near
  sprintK: 0.98,                                                          // x the player's sprint speed
  walk2V: 0.343, walkV: 0.563, runV: 3.1, crawlV: 0.437,                  // m/s of the clips at time scale 1 (measured)
  chase: { v0: 1.15, v1: 2.0, ramp: 4, jogAt: 6, jog: 2.5, rush: 3.0, rushT: 2.8, near: 0.45 },
  investV: [0.45, 0.8], loseT: 12, searchT: [5, 9], alertT: 60,
  stare: [0.55, 1.3], turnRate: 1.9, enrageT: 9, sprintHold: 1.5,
  turn: 4.6, sepR: 0.55, flowDt: 0.4, flowMax: 260, noiseDt: 0.3,
  knockDmg: 45, corpseMax: 8, corpseT: 90,
  anim: 1.3, roamV: [0.32, 0.62], roamIdle: [4, 11], roamR: 24, stride: { 'walk 2': 0.42, walk: 0.62, run: 0.95, crawl: 0.5 }
};
// attacks: [clip, hit time (s at time scale 1: the peak reach, measured), recover after the hit (s), damage x]
const ATK = [['punch', 0.33, 0.55, 1], ['attack 2', 1.07, 0.7, 1.15], ['headbutt', 0.62, 0.7, 1], ['kick', 0.87, 0.8, 1.1],
  ['kick 2', 1.23, 0.8, 1.1], ['attack', 1.47, 0.8, 1.2], ['punch 2', 1.27, 0.8, 1.1]];
const IDLES = ['idle', 'idle 2', 'idle 3', 'scratch idle', 'agonizing', 'transition 2', 'thriller idle'];
const IDLE_W = [3, 3, 3, 2, 1, 1, 0.25];

export async function createZombies({ scene, KIT, grid, host, kinds = ['zf1', 'zgirl', 'zwoman'], seed = null, safe = [] }) {
  const Z = await loadZanim(BASE + 'models/npc/');
  const T = {};                                            // template per kind
  for (const k of kinds) {
    const P0 = await KIT.proto(k); if (!P0) continue;
    const S = skinProto(P0, Z.J, Z.Qa, Z.Ha, [0.55, 0.14]);
    const by = {}; for (const c of S.clips) by[c.name] = c;
    T[k] = { S, by, H: S.H, face: facings(S, by) };
  }
  const tk = Object.keys(T); if (!tk.length) throw new Error('no zombie models');
  const G = grid, NX = G.nx, NZ = G.nz, NC = NX * NZ;
  // safe rooms ([x0, z0, x1, z1] boxes): their cells are never walkable for a zombie (own copy of the grid's free map),
  // nobody spawns there, and a player standing inside one is out of reach: no chase, no hits, they lose interest
  const FREE = new Uint8Array(G.free); const SAFE = safe.map(b => b.slice());
  for (const b of SAFE) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const x = G.x0 + (i + 0.5) * G.cs, z = G.z0 + (k + 0.5) * G.cs;
    if (x > b[0] - 0.15 && x < b[2] + 0.15 && z > b[1] - 0.15 && z < b[3] + 0.15) FREE[k * NX + i] = 0;
  }
  const inSafe = (x, z, m = 0) => SAFE.some(b => x > b[0] - m && x < b[2] + m && z > b[1] - m && z < b[3] + m);
  let pSafe = false;
  const flow = new Float32Array(NC).fill(1e9), noise = new Float32Array(NC).fill(1e9);
  const heap = new Int32Array(NC * 8), hkey = new Float32Array(NC * 8);
  const list = [], byNid = new Map(); let nidSeq = 0;
  const reach = new Uint8Array(NC);
  const cellOf = (x, z) => { const i = Math.floor((x - G.x0) / G.cs), k = Math.floor((z - G.z0) / G.cs); return i < 0 || k < 0 || i >= NX || k >= NZ ? -1 : k * NX + i; };
  const freeAt = (x, z) => { const c = cellOf(x, z); return c >= 0 && FREE[c] === 1; };
  const cx = c => G.x0 + ((c % NX) + 0.5) * G.cs, cz = c => G.z0 + (Math.floor(c / NX) + 0.5) * G.cs;
  const nearFree = (x, z, R = 6) => {
    const c0 = cellOf(x, z); if (c0 >= 0 && FREE[c0]) return c0;
    const i0 = Math.floor((x - G.x0) / G.cs), k0 = Math.floor((z - G.z0) / G.cs);
    for (let r = 1; r < R; r++) for (let k = k0 - r; k <= k0 + r; k++) for (let i = i0 - r; i <= i0 + r; i++) {
      if (i < 0 || k < 0 || i >= NX || k >= NZ || (Math.abs(i - i0) !== r && Math.abs(k - k0) !== r)) continue;
      if (FREE[k * NX + i]) return k * NX + i;
    }
    return -1;
  };
  const nearFreeAll = (x, z, R) => { const c0 = cellOf(x, z); if (c0 >= 0 && G.free[c0]) return c0; const i0 = Math.floor((x - G.x0) / G.cs), k0 = Math.floor((z - G.z0) / G.cs);
    for (let r = 1; r < R; r++) for (let k = k0 - r; k <= k0 + r; k++) for (let i = i0 - r; i <= i0 + r; i++) { if (i < 0 || k < 0 || i >= NX || k >= NZ || (Math.abs(i - i0) !== r && Math.abs(k - k0) !== r)) continue; if (G.free[k * NX + i]) return k * NX + i; } return -1; };
  if (seed) { const s0 = nearFreeAll(seed.x, seed.z, 8); if (s0 >= 0) { const st = [s0]; reach[s0] = 1;
    while (st.length) { const c = st.pop(), i = c % NX, k = (c - i) / NX; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + a, kk = k + b; if (ii < 0 || kk < 0 || ii >= NX || kk >= NZ) continue; const o = kk * NX + ii; if (G.free[o] && !reach[o]) { reach[o] = 1; st.push(o); } } } } }
  else reach.set(G.free);
  for (let c = 0; c < NC; c++) if (!FREE[c]) reach[c] = 0;           // flood over the whole floor, then the safe rooms out
  // Dijkstra over the grid from one cell into F (metres along the grid), up to maxM
  function dijkstra(F, goal, maxM) {
    F.fill(1e9); if (goal < 0) return;
    let n = 0; const push = (c, d) => { let i = n++; heap[i] = c; hkey[i] = d; while (i > 0) { const p = (i - 1) >> 1; if (hkey[p] <= hkey[i]) break; const tc = heap[p], td = hkey[p]; heap[p] = heap[i]; hkey[p] = hkey[i]; heap[i] = tc; hkey[i] = td; i = p; } };
    const pop = () => { const c = heap[0]; n--; if (n > 0) { heap[0] = heap[n]; hkey[0] = hkey[n]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < n && hkey[l] < hkey[m]) m = l; if (r < n && hkey[r] < hkey[m]) m = r; if (m === i) break; const tc = heap[m], td = hkey[m]; heap[m] = heap[i]; hkey[m] = hkey[i]; heap[i] = tc; hkey[i] = td; i = m; } } return c; };
    F[goal] = 0; push(goal, 0);
    const cs = G.cs, dg = cs * Math.SQRT2;
    while (n > 0 && n < heap.length - 8) {
      const top = hkey[0], c = pop(); if (top > F[c]) continue; if (top > maxM) break;
      const i = c % NX, k = (c - i) / NX;
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
        if (!di && !dk) continue; const a = i + di, b = k + dk; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
        const o = b * NX + a; if (!FREE[o]) continue;
        if (di && dk && (!FREE[k * NX + a] || !FREE[b * NX + i])) continue;   // no corner cutting
        const d = top + (di && dk ? dg : cs); if (d < F[o]) { F[o] = d; push(o, d); }
      }
    }
  }
  let flowAt = -1, flowT = 0;
  // the next point to walk to from (x, z) down field F: a few cells down the gradient
  const _t = { x: 0, z: 0 };
  function fieldStep(F, x, z, steps = 3) {
    let c = cellOf(x, z); if (c < 0 || F[c] >= 1e9) { c = nearFree(x, z, 4); if (c < 0 || F[c] >= 1e9) return null; }
    for (let s = 0; s < steps; s++) {
      const i = c % NX, k = (c - i) / NX; let best = c, bd = F[c];
      for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) { const a = i + di, b = k + dk; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const o = b * NX + a; if (F[o] < bd) { bd = F[o]; best = o; } }
      if (best === c) break; c = best;
    }
    _t.x = cx(c); _t.z = cz(c); return _t;
  }
  const fieldAt = (F, x, z) => { let c = cellOf(x, z); if (c < 0 || F[c] >= 1e9) c = nearFree(x, z, 3); return c < 0 ? 1e9 : F[c]; };

  function spawn(x, z, yaw = Math.random() * 6.28, kind = null) {
    const k = kind && T[kind] ? kind : tk[Math.floor(Math.random() * tk.length)], t = T[k];
    const root = skelClone(t.S.root); root.position.set(x, G.y, z); root.rotation.y = yaw;
    root.traverse(o => { if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; } });
    scene.add(root);
    const bone = n => { let b = null; root.traverse(o => { if (!b && o.isBone && o.name === n) b = o; }); return b; };
    const mixer = new THREE.AnimationMixer(root);
    const z0 = { k, t, root, mixer, act: null, clip: '', clipT: 0, hp: ZCFG.hp, st: 'idle', ph: '', stT: 0, yaw, speed: 0,
      head: bone('Head'), neck: bone('Neck'), hips: bone('Hips'), vk: 0.9 + Math.random() * 0.2,
      atk: null, atkHit: false, stuckT: 0, noGo: 0, losT: Math.random() * 0.3, sees: false, seenAt: -99, lastSeen: new THREE.Vector3(),
      groanT: 3 + Math.random() * 8, deadT: 0, id: list.length, drawn: true, alertT: 0, enrageT: 0, sprintT: 0, rushT: 0, chaseT: 0,
      idleT: 0, idleClip: '', look: 0, lookYaw: 0, lookTarget: null, scanT: 0, inv: null, crawl: false, band: '', bandT: 0,
      turnBase: 0, turnOff: 0, turnRate: 0, stareT: 0, downT: 0, stagT: 0, getup: '' };
    z0.idleT = 9 + Math.random() * 12; z0.idleClip = pickW(IDLES, IDLE_W); play(z0, z0.idleClip, true, 0);
    z0.act.time = Math.random() * z0.act.getClip().duration;
    z0.nid = ++nidSeq; byNid.set(z0.nid, z0);
    list.push(z0);
    return z0;
  }
  // play a clip: a new one fades in over `fade` (between locomotion loops the same foot stays forward); the same one
  // only takes the new time scale. A one-shot holds its last frame.
  const AK = ZCFG.anim || 1;                                      // one-shot clips this much quicker (timers follow)
  const LOCO = { 'walk': 1, 'walk 2': 1, 'run': 1, 'crawl': 1 };
  function play(z, name, loop, fade = 0.25, ts = 1) {
    const c = z.t.by[name]; if (!c) return;
    if (z.clip === name) { if (z.act) z.act.timeScale = ts; return; }
    const a = z.mixer.clipAction(c), old = z.act;
    a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; a.timeScale = ts; a.setEffectiveWeight(1);
    if (old && LOCO[name] && LOCO[z.clip]) a.time = (old.time / old.getClip().duration) * c.duration;
    if (old && old !== a && fade > 0) { a.play(); old.crossFadeTo(a, fade, false); }
    else { if (old && old !== a) old.stop(); a.play(); }
    z.act = a; z.clip = name; z.clipT = 0;
  }
  const clipDur = (z, n) => (z.t.by[n] ? z.t.by[n].duration : 1);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function pickW(a, w) { let s = 0; for (const x of w) s += x; let r = Math.random() * s; for (let i = 0; i < a.length; i++) { r -= w[i]; if (r <= 0) return a[i]; } return a[0]; }
  const P = { vx: 0, vz: 0, sprint: 2.6, speed: 0 };
  // Targets (co-op: the host's zombies hunt both players): [0] the player on this machine, [1] the other player. Each
  // has its own flow field; a zombie goes for the nearer one along the corridors, or the one he sees.
  const mkT = (F, PP) => ({ F, at: -1, t: 0, p: null, e: null, P: PP, safe: false, dead: false });
  const T2 = [mkT(flow, P), mkT(new Float32Array(NC).fill(1e9), { vx: 0, vz: 0, sprint: 2.6, speed: 0 })];
  const sprintV = () => ZCFG.sprintK * P.sprint;

  // ---- state changes ----
  function toChase(z, why) {
    if (z.st === 'dead' || z.st === 'down') return;
    if (z.st !== 'chase') { z.chaseT = 0; z.band = ''; }
    z.st = 'chase'; z.ph = ''; z.stT = 0; z.inv = null; z.turnOff = 0;
    if (why === 'rush') { z.rushT = ZCFG.chase.rushT; z.speed = Math.max(z.speed, 2.0); }   // boom: off the mark at once
  }
  // he sees you: startle, turn to you, stare, scream, rush (a short scream when you are close or he was shot at)
  function notice(z, dist) {
    if (z.st === 'chase' || z.st === 'notice' || z.st === 'attack' || z.st === 'stagger' || z.st === 'down' || z.st === 'dead') return;
    z.alertT = ZCFG.alertT;
    if (z.enrageT > 0 || dist < ZCFG.near + 0.5) {
      if (dist < 2) { toChase(z, 'rush'); return; }
      z.st = 'notice'; z.ph = 'scream'; z.stT = 0.6 / AK; play(z, 'scream', false, 0.15, 1.6 * AK); host.sound('scream', z.root.position); return;
    }
    z.st = 'notice'; z.ph = 'startle'; z.stT = 0; z.inv = null;
    z.stareT = ZCFG.stare[0] + Math.random() * (ZCFG.stare[1] - ZCFG.stare[0]);
    play(z, 'transition', false, 0.15, 1.5 * AK); host.sound('breath', z.root.position); lastFight = clock;
  }
  // a round, a fragment, a blast: dmg in hit points, part 'head' | 'body', dir = the push
  function hit(z, part, dmg, dir) {
    if (z.st === 'dead') return false;
    z.hp -= part === 'head' ? dmg * ZCFG.headK : dmg; z.enrageT = ZCFG.enrageT; z.alertT = ZCFG.alertT;
    if (z.hp <= 0) { die(z, part, dir); return true; }
    host.sound('hit', z.root.position);
    if (z.st === 'down') return true;
    if (dmg >= ZCFG.knockDmg && Math.random() < 0.55 && !z.crawl) { knock(z); return true; }
    if (z.st !== 'attack' && !z.crawl && Math.random() < (z.speed > 2 ? 0.3 : 0.55)) {
      z.st = 'stagger'; z.stT = 0; z.turnOff = 0; const n = part === 'head' ? 'hit reaction 3' : dmg > 30 ? 'hit reaction 2' : 'hit reaction';
      z.stagT = (n === 'hit reaction 2' ? 1.0 : 0.75) / AK; play(z, n, false, 0.08, 1.5 * AK); z.speed *= 0.3;
    } else if (z.st !== 'attack' && z.st !== 'stagger') toChase(z);
    return true;
  }
  function knock(z) { z.st = 'down'; z.ph = 'fall'; z.stT = 0; z.speed = 0; z.turnOff = 0; play(z, 'stumble and fall', false, 0.1, 1.35 * AK); }
  function die(z, part, dir) {
    z.st = 'dead'; z.stT = 0; z.deadT = 0; z.speed = 0; z.hp = 0; z.look = 0; z.turnOff = 0;
    if (host.ragdoll && host.ragdoll(z, part, dir)) { z.rag = true; z.mixer.stopAllAction(); z.act = null; z.clip = ''; }   // the body falls as it was hit (physics)
    else if (z.crawl) { if (z.act) z.act.timeScale = 0; }
    else play(z, part === 'head' || Math.random() < 0.5 ? 'death' : 'dying', false, 0.12);
    host.sound('die', z.root.position);
    const dead = list.filter(q => q.st === 'dead'); if (dead.length > ZCFG.corpseMax) remove(dead[0]);
  }
  function remove(z) { byNid.delete(z.nid); const i = list.indexOf(z); if (i >= 0) list.splice(i, 1); scene.remove(z.root); z.mixer.stopAllAction(); z.removed = true; if (z.rag && host.unrag) host.unrag(z); }

  // ---- what they hear: a noise at pos heard r metres along the corridors ----
  let noiseT = 0, noiseQ = null; const noiseP = new THREE.Vector3();
  function hear(pos, r = 26) {
    if (noiseQ && noiseQ.r >= r) { noiseQ.pos.copy(pos); return; }
    noiseQ = { pos: noiseP.copy(pos), r }; if (noiseT <= 0) flushNoise();
  }
  function flushNoise() {
    if (!noiseQ) return; const { pos, r } = noiseQ; noiseQ = null; noiseT = ZCFG.noiseDt;
    dijkstra(noise, nearFree(pos.x, pos.z, 6), r + 2);
    for (const z of list) {
      if (z.pup || z.st === 'dead' || z.st === 'chase' || z.st === 'attack' || z.st === 'down' || z.st === 'notice' || z.st === 'stagger') continue;
      const pd = fieldAt(noise, z.root.position.x, z.root.position.z); if (pd > r) continue;
      // toward the sound, not to it: the farther away he heard it, the vaguer his idea of where
      const err = 1.2 + pd * 0.14, a = Math.random() * 6.28, e = err * Math.sqrt(Math.random());
      const c = nearFree(pos.x + Math.cos(a) * e, pos.z + Math.sin(a) * e, 6);
      z.inv = { x: c >= 0 ? cx(c) : pos.x, z: c >= 0 ? cz(c) : pos.z, d: pd, r, loud: 1 - pd / r };
      z.alertT = ZCFG.alertT;
      if (z.st !== 'investigate') { z.st = 'investigate'; z.ph = 'turn'; z.stT = 0; play(z, 'transition', false, 0.25, 0.9); host.sound('breath', z.root.position); }
    }
  }
  // a shot at them: the round from origin along dir (unit). Zombies near its line that see the shooter know, and sprint.
  const _o = new THREE.Vector3(), _w = new THREE.Vector3();
  function shotAt(origin, dir, r = 30) {
    for (const z of list) {
      if (z.st === 'dead' || z.pup) continue;
      _w.set(z.root.position.x, G.y + 1.2, z.root.position.z).sub(origin); const along = _w.dot(dir); if (along < 0 || along > 40) continue;
      const off = Math.sqrt(Math.max(0, _w.lengthSq() - along * along)); if (off > 0.9 + along * 0.05) continue;
      _o.set(z.root.position.x, G.y + 1.5, z.root.position.z); if (!host.los(_o, origin)) continue;
      z.enrageT = ZCFG.enrageT; z.alertT = ZCFG.alertT; z.lastSeen.set(origin.x, G.y, origin.z); z.seenAt = clock;
      if (z.st === 'idle' || z.st === 'roam' || z.st === 'investigate' || z.st === 'search' || z.st === 'notice') { lastFight = clock; toChase(z); }
    }
    hear(origin, r);
  }

  // ---- roaming: each zombie walks to a room and rummages there; over time (quiet = more) more of them drift to where
  // you are. One roam route (Dijkstra into the zombie's own field) is made per frame (roamQ).
  let lastFight = -60, roamQ = null;
  const pressure = () => clamp(0.25 + (clock - lastFight) / 240, 0.25, 0.8);
  function roamStart(z, player) {
    z.st = 'roam'; z.ph = 'wait'; z.stT = 0; z.inv = null;
    z.roamV = ZCFG.roamV[0] + Math.random() * (ZCFG.roamV[1] - ZCFG.roamV[0]);
    const p = z.root.position, R = ZCFG.roamR; let c = -1;
    if (Math.random() < pressure()) {                                   // toward you: somewhere near, not on you
      for (let t = 0; t < 40 && c < 0; t++) { const a = Math.random() * 6.28, r = 4 + Math.random() * 7, q = cellOf(player.x + Math.cos(a) * r, player.z + Math.sin(a) * r); if (q >= 0 && FREE[q] && reach[q]) c = q; }
    }
    for (let t = 0; t < 80 && c < 0; t++) { const a = Math.random() * 6.28, r = 5 + Math.random() * R, q = cellOf(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r); if (q >= 0 && FREE[q] && reach[q]) c = q; }
    z.rfC = c; if (c < 0) { z.st = 'idle'; z.idleT = 3; }
  }
  function roamTick() {
    const z = roamQ; if (!z) return; roamQ = null;
    if (z.st !== 'roam' || z.ph !== 'wait' || z.rfC < 0) return;
    if (!z.rf) z.rf = new Float32Array(NC);
    dijkstra(z.rf, z.rfC, 80);
    z.ph = 'walk'; z.stT = 0;
  }
  // a new zombie out of sight and far off (the host decides when): n tries for a cell >= minD from (x, z), not drawn
  // other: the second player { p, e } (co-op / versus): not near him and not in his view either
  function spawnFar(x, z, minD = 18, los = null, other = null) {
    for (let t = 0; t < 400; t++) {
      const c = Math.floor(Math.random() * NC); if (!FREE[c] || !reach[c]) continue;
      const px = cx(c), pz = cz(c); if (Math.hypot(px - x, pz - z) < minD) continue;
      if (drawnAt(px, pz)) continue;
      if (other && other.p) { if (Math.hypot(px - other.p.x, pz - other.p.z) < minD) continue; if (other.e) { _h.set(px, G.y + 1.5, pz); if (host.los(_h, other.e)) continue; } }
      if (list.some(o => !o.removed && Math.hypot(o.root.position.x - px, o.root.position.z - pz) < 2)) continue;
      const zz = spawn(px, pz); zz.idleT = 1 + Math.random() * 4; return zz;
    }
    return null;
  }

  const _v = new THREE.Vector3(), _h = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _ax = new THREE.Vector3();
  let clock = 0;
  // player = feet (world), eye = head (world), info = { vx, vz (his velocity, m/s), sprint (his sprint speed, m/s) }
  // other: the second player { p: feet, e: eye, vx, vz, sprint, dead } or null (one player)
  function update(dt, player0, eye0, info, other = null) {
    clock += dt;
    if (info) { P.vx = info.vx || 0; P.vz = info.vz || 0; if (info.sprint) P.sprint = info.sprint; }
    P.speed = Math.hypot(P.vx, P.vz);
    const NT = other && other.p ? 2 : 1;
    T2[0].p = player0; T2[0].e = eye0; T2[0].dead = !!(info && info.dead);
    if (NT > 1) { const B = T2[1]; B.p = other.p; B.e = other.e; B.dead = !!other.dead; B.P.vx = other.vx || 0; B.P.vz = other.vz || 0; B.P.sprint = other.sprint || P.sprint; B.P.speed = Math.hypot(B.P.vx, B.P.vz); }
    if ((noiseT -= dt) <= 0 && noiseQ) flushNoise();
    roamTick();
    for (const z of list) if (z.st === 'chase' || z.st === 'attack') { lastFight = clock; break; }
    let ai = false; for (const z of list) if (!z.pup) { ai = true; break; }
    for (let ti = 0; ti < NT && ai; ti++) {                          // each target's flow field (none while he is safe or dead)
      const t = T2[ti]; t.safe = t.dead || inSafe(t.p.x, t.p.z, -0.05);
      if (t.safe) { if (t.at !== -2) { t.F.fill(1e9); t.at = -2; } t.t = 0; }
      else if ((t.t -= dt) <= 0) { t.t = ZCFG.flowDt * (ti ? 1.1 : 1); const pc = nearFree(t.p.x, t.p.z, 5); if (pc >= 0) { dijkstra(t.F, pc, ZCFG.flowMax * G.cs); t.at = pc; } }
    }
    pSafe = T2[0].safe; flowAt = T2[0].at;
    for (const z of list) {
      if (z.pup) { pupTick(z, dt, player0); continue; }
      z.stT += dt; z.clipT += dt;
      const p = z.root.position;
      if (NT < 2 || z.st === 'dead') z.ti = 0;
      else if ((z.tiT = (z.tiT || 0) - dt) <= 0) {                   // which player: the nearer along the corridors (a 2 m margin to switch)
        z.tiT = 0.5; const cur = z.ti || 0, cost = t => (t.safe ? 1e9 : Math.min(1e8, fieldAt(t.F, p.x, p.z)));
        const c0 = cost(T2[cur]) - (z.sees ? 3 : 0), c1 = cost(T2[1 - cur]); if (c1 < c0 - 2) { z.ti = 1 - cur; z.sees = false; z.losT = 0; }
      }
      let TG = T2[z.ti || 0], player = TG.p, eye = TG.e, pSafe = TG.safe, flow = TG.F;
      let dx = player.x - p.x, dz = player.z - p.z, dist = Math.hypot(dx, dz), sameFloor = Math.abs(player.y - G.y) < 1.2;
      let toYaw = Math.atan2(dx, dz), angTo = wrap(toYaw - z.yaw);
      z.drawn = drawnAt(p.x, p.z) || Math.hypot(player0.x - p.x, player0.z - p.z) < 6;
      if (z.st === 'dead') { z.deadT += dt; if (z.deadT > ZCFG.corpseT) { remove(z); continue; } if (z.drawn && z.deadT < 6 && !z.rag) z.mixer.update(dt); z.root.visible = z.drawn; continue; }
      if (z.enrageT > 0) z.enrageT -= dt;
      if (z.alertT > 0) z.alertT -= dt;
      if (z.rushT > 0) z.rushT -= dt;
      // senses (4 Hz): sight in range, in his field of view (anywhere when close), line of sight
      if ((z.losT -= dt) <= 0) {
        z.losT = 0.25; const alert = z.alertT > 0 || z.st === 'chase';
        const fov = alert ? ZCFG.fovAlert : ZCFG.fov, rng = alert ? ZCFG.sightAlert : ZCFG.sight;
        let can = z.st !== 'down' && sameFloor && dist < rng && (dist < ZCFG.near || Math.abs(angTo) < fov || z.st === 'chase');
        if (can && pSafe) can = false;
        if (can) { _h.set(p.x, G.y + z.t.H * 0.9, p.z); can = host.los(_h, eye); }
        if (!can && NT > 1 && z.st !== 'chase' && z.st !== 'attack') {   // the other player in view: he is the one
          const o = T2[1 - (z.ti || 0)], ox = o.p.x - p.x, oz = o.p.z - p.z, od = Math.hypot(ox, oz), oa = wrap(Math.atan2(ox, oz) - z.yaw);
          if (!o.safe && Math.abs(o.p.y - G.y) < 1.2 && z.st !== 'down' && od < rng && (od < ZCFG.near || Math.abs(oa) < fov)) {
            _h.set(p.x, G.y + z.t.H * 0.9, p.z);
            if (host.los(_h, o.e)) { can = true; z.ti = 1 - (z.ti || 0); TG = o; player = o.p; eye = o.e; pSafe = o.safe; flow = o.F; dx = ox; dz = oz; dist = od; sameFloor = true; toYaw = Math.atan2(dx, dz); angTo = oa; z.tiT = 2; }
          }
        }
        z.sees = can; if (can) { z.seenAt = clock; z.lastSeen.set(player.x, G.y, player.z); notice(z, dist); }
      }
      if ((z.groanT -= dt) <= 0) { z.groanT = (z.st === 'idle' ? 7 : 3) + Math.random() * 6; if (dist < 25 && z.st !== 'notice') host.sound('groan', p); }
      let want = 0, tx = p.x, tz = p.z, look = 0, faceTo = null;
      switch (z.st) {
        case 'idle': {
          if ((z.idleT -= dt) <= 0) {
            if (Math.random() < 0.8) { roamStart(z, player); break; }       // off scavenging round the rooms
            z.idleT = 6 + Math.random() * 10; z.idleClip = z.alertT > 0 ? pick(['idle 4', 'idle 3', 'scratch idle']) : pickW(IDLES, IDLE_W);
          }
          play(z, z.idleClip, true, 0.6); break;
        }
        case 'roam': {                                                    // shambling to a room, rummaging there a while
          if (z.ph === 'wait') { if (z.rfC < 0) { z.st = 'idle'; z.idleT = 2; break; } if (!roamQ) roamQ = z; break; }
          if (z.ph === 'walk') {
            const left = fieldAt(z.rf, p.x, p.z);
            if (left < 0.9 || left >= 1e9 || z.stT > 70) { z.ph = 'rummage'; z.stT = 0; z.scanT = ZCFG.roamIdle[0] + Math.random() * (ZCFG.roamIdle[1] - ZCFG.roamIdle[0]); z.idleClip = pick(['scratch idle', 'agonizing', 'idle 3', 'idle 2', 'idle']); break; }
            want = z.roamV * z.vk; const s = fieldStep(z.rf, p.x, p.z, z.stuckT > 0 ? 1 : 3); if (s) { tx = s.x; tz = s.z; } else want = 0;
            break;
          }
          play(z, z.idleClip, true, 0.5); look = 0.6; z.lookTarget = null; z.lookYaw = Math.sin(z.stT * 0.7 + z.id * 1.7) * 0.9;
          if (z.stT > z.scanT) roamStart(z, player);
          break;
        }
        case 'investigate': {
          const I = z.inv; if (!I) { z.st = 'idle'; z.idleT = 0; break; }
          if (z.ph === 'turn') {                                         // a beat: turn toward the sound first
            const s = fieldStep(noise, p.x, p.z, 4); faceTo = s ? Math.atan2(s.x - p.x, s.z - p.z) : Math.atan2(I.x - p.x, I.z - p.z);
            z.turnRate = ZCFG.turnRate; look = 0.9; z.lookTarget = null; z.lookYaw = wrap(faceTo - z.yaw);
            if (z.stT > 0.9) z.ph = 'walk';
            break;
          }
          const ex = I.x - p.x, ez = I.z - p.z, ed = Math.hypot(ex, ez);
          if (ed < 0.8 || fieldAt(noise, p.x, p.z) < Math.max(1, I.d * 0.12)) { z.st = 'search'; z.stT = 0; z.scanT = ZCFG.searchT[0] + Math.random() * (ZCFG.searchT[1] - ZCFG.searchT[0]); break; }
          want = (ZCFG.investV[0] + (ZCFG.investV[1] - ZCFG.investV[0]) * Math.max(0, Math.min(1, I.loud + 0.2))) * z.vk;
          if (ed < 2.5 && sightLine(p, I)) { tx = I.x; tz = I.z; } else { const s = fieldStep(noise, p.x, p.z, z.stuckT > 0 ? 1 : 3); if (s) { tx = s.x; tz = s.z; } else { tx = I.x; tz = I.z; } }
          break;
        }
        case 'search': {                                                  // looking round where the sound was
          play(z, 'idle 4', true, 0.4); look = 1; z.lookTarget = null; z.lookYaw = Math.sin(z.stT * 0.9 + z.id) * 1.1;
          if (z.stT > z.scanT) { z.st = 'idle'; z.idleT = 0; z.inv = null; }
          break;
        }
        case 'notice': {
          if (pSafe) { z.st = 'search'; z.stT = 0; z.scanT = 3 + Math.random() * 3; z.turnOff = 0; break; }
          look = 1; z.lookTarget = eye;
          if (z.ph === 'startle') {                                       // the transition clip: he hunches, a breath
            if (z.stT > 0.35 / AK) { z.ph = 'turn'; z.stT = 0; }
          } else if (z.ph === 'turn') {                                   // slowly round to you, head first
            if (Math.abs(angTo) > 1.5 && angTo < 0 && z.t.face.turn) { z.ph = 'turnclip'; z.stT = 0; z.turnBase = z.yaw; play(z, 'turn', false, 0.25, 1.3 * AK); }
            else { faceTo = toYaw; z.turnRate = ZCFG.turnRate; play(z, 'idle 4', true, 0.35); if (Math.abs(angTo) < 0.25 || z.stT > 3) { z.ph = 'stare'; z.stT = 0; } }
          } else if (z.ph === 'turnclip') {                               // the turn clip's own turn carried into the root
            const F = z.t.face.turn, k = Math.min(1, z.stT * 1.3 * AK / F.dur), d = sampleTurn(F, k);   // game time (also when he is not drawn)
            z.yaw = z.turnBase + d; z.turnOff = -d;
            if (k >= 0.97 || Math.abs(wrap(toYaw - z.yaw)) < 0.3) { z.turnOff = 0; z.ph = 'turn'; z.stT = 0; z.clip = ''; play(z, 'idle 4', true, 0); }
          } else if (z.ph === 'stare') {                                  // stock still, eyes on you
            play(z, 'idle 4', true, 0.4); faceTo = toYaw; z.turnRate = 0.6;
            if (!z.sees && clock - z.seenAt > 1.5) {                      // you ducked out of sight: he comes to look
              dijkstra(noise, nearFree(z.lastSeen.x, z.lastSeen.z, 6), 40);
              z.inv = { x: z.lastSeen.x, z: z.lastSeen.z, d: 4, r: 40, loud: 0.5 }; z.st = 'investigate'; z.ph = 'walk'; z.stT = 0; break;
            }
            if (z.stT > z.stareT || dist < 3) { z.ph = 'scream'; z.stT = 0; play(z, 'scream', false, 0.12, 1.3 * AK); host.sound('scream', p); }
          } else if (z.ph === 'scream') {
            faceTo = toYaw; z.turnRate = 2;
            if (z.stT > 1.1 / AK || dist < 2) toChase(z, 'rush');
          }
          break;
        }
        case 'stagger': if (z.stT > z.stagT) toChase(z); break;
        case 'down': {
          if (z.ph === 'fall') { if (z.stT > clipDur(z, 'stumble and fall') / (1.35 * AK) - 0.05) { z.ph = 'lying'; z.stT = 0; z.downT = 0.8 + Math.random() * 1.6; } }
          else if (z.ph === 'lying') {
            if (z.stT > z.downT) {
              if (z.hp < 45 && Math.random() < 0.45) { z.crawl = true; z.st = 'chase'; z.ph = ''; z.stT = 0; z.chaseT = 0; play(z, 'crawl', true, 0.7, 0.85); }
              else { const n = pick(['stand up', 'stand up 3', 'stand up 4']); z.ph = 'getup'; z.stT = 0; z.getup = n; z.yaw += z.t.face.fallTo[n] || 0; play(z, n, false, 0.35, 1.35 * AK); }
            }
          } else if (z.ph === 'getup') {
            if (z.stT > clipDur(z, z.getup) / (1.35 * AK) - 0.05) { z.yaw += z.t.face.off[z.getup] || 0; z.clip = ''; play(z, 'idle 4', true, 0); z.st = 'stagger'; toChase(z); }
          }
          break;
        }
        case 'attack': {
          const A = z.atk, ts = 1.35 * AK;
          if (!z.atkHit && z.stT > A[1] / ts) { z.atkHit = true; if (!pSafe && dist < ZCFG.reach + 0.4 && sameFloor && Math.abs(angTo) < 1.2) host.hurt((ZCFG.dmg[0] + Math.random() * (ZCFG.dmg[1] - ZCFG.dmg[0])) * A[3], p, z.ti || 0); }
          if (z.stT > (A[1] + A[2]) / ts) toChase(z);
          faceTo = toYaw; z.turnRate = 2.2; look = 0.6; z.lookTarget = eye; break;
        }
        case 'chase': {
          z.chaseT += dt; look = 0.55; z.lookTarget = eye;
          if ((pSafe && !z.crawl) || (!z.sees && clock - z.seenAt > ZCFG.loseT && z.enrageT <= 0 && !z.crawl)) { z.st = 'search'; z.stT = 0; z.scanT = 6; break; }
          if (z.crawl) {
            want = ZCFG.crawlV * 0.85;
            if (pSafe) want = 0;
            else if (dist < 1.0 && sameFloor) { want = 0; if (z.stT > 1.6) { z.stT = 0; host.hurt(7 + Math.random() * 4, p, z.ti || 0); host.sound('attack', p); } }
          } else if (dist < ZCFG.reach && sameFloor) {
            z.st = 'attack'; z.stT = 0; z.atkHit = false; z.atk = pick(ATK); play(z, z.atk[0], false, 0.12, 1.35 * AK); host.sound('attack', p); break;
          } else {
            // a slow walk that grows the longer he hunts you, a jog later, the rush after the scream; a sprint
            // (95 % of yours) only while you sprint away from him or after you shot at him
            const C = ZCFG.chase, k = Math.min(1, z.chaseT / C.ramp);
            want = (C.v0 + (C.v1 - C.v0) * k) * z.vk; if (z.chaseT > C.jogAt) want = C.jog * z.vk;
            if (dist < 6) want += C.near;
            if (z.rushT > 0) want = Math.max(want, C.rush);
            const TP = TG.P, away = TP.speed > 0.85 * TP.sprint && (TP.vx * dx + TP.vz * dz) > 0.45 * TP.speed * dist;
            if ((away && (z.sees || clock - z.seenAt < 2)) || z.enrageT > 0) z.sprintT = ZCFG.sprintHold;
            if (z.sprintT > 0) { z.sprintT -= dt; want = sprintV(); }
          }
          if (z.sees && dist < 8) { tx = player.x; tz = player.z; }
          else { const s = fieldStep(flow, p.x, p.z, z.stuckT > 0 ? 1 : 3); if (s) { tx = s.x; tz = s.z; } else want = 0; }
          break;
        }
      }
      // move: toward (tx, tz), apart from the others, never into a blocked cell (slide along x or z)
      let mx = tx - p.x, mz = tz - p.z; const ml = Math.hypot(mx, mz);
      if (ml > 0.05 && want > 0) { mx /= ml; mz /= ml; } else { mx = mz = 0; want = 0; }
      for (const o of list) { if (o === z || o.st === 'dead') continue; const ox = p.x - o.root.position.x, oz = p.z - o.root.position.z, d2 = ox * ox + oz * oz; if (d2 > 1e-6 && d2 < ZCFG.sepR * ZCFG.sepR) { const d = Math.sqrt(d2), k = (ZCFG.sepR - d) / ZCFG.sepR; mx += ox / d * k * 1.5; mz += oz / d * k * 1.5; } }
      // speed up and slow down at a human rate; breaking into a rush or a sprint is quick
      const acc = want > z.speed ? (want > 1.8 ? 3.5 : 1.2) : 2.5;
      z.speed += Math.max(-acc * dt, Math.min(acc * dt, want - z.speed)); if (want === 0 && z.speed < 0.02) z.speed = 0;
      if (want > 0) z.yaw = turnTo(z.yaw, Math.atan2(mx, mz), dt * (z.speed > 1.8 ? ZCFG.turn * 1.3 : ZCFG.turn));
      else if (faceTo != null) z.yaw = turnTo(z.yaw, faceTo, dt * (z.turnRate || ZCFG.turnRate));
      const sp = z.speed * dt, nx = p.x + mx * sp, nz = p.z + mz * sp, ox = p.x, oz = p.z;
      if (sp > 0 && (mx || mz)) {
        if (freeAt(nx, nz)) { p.x = nx; p.z = nz; } else if (freeAt(nx, p.z)) p.x = nx; else if (freeAt(p.x, nz)) p.z = nz;
        if (z.speed > 0.2) { _v.set(Math.sin(z.yaw), 0, Math.cos(z.yaw)); host.door(p, _v); }
      }
      if (want > 0 && Math.hypot(p.x - ox, p.z - oz) < sp * 0.3) { if ((z.noGo += dt) > 0.6) { z.stuckT = 2.5; z.noGo = 0; } } else z.noGo = 0;
      if (z.stuckT > 0) z.stuckT -= dt;
      p.y = G.y; z.root.rotation.y = z.yaw;
      // locomotion clips by the speed he moves at (time scale = speed / the clip's own speed: the feet stay planted)
      { const moved = Math.hypot(p.x - ox, p.z - oz); if (moved > 0 && dist < 26) { z.stepD = (z.stepD || 0) + moved; const sl = ZCFG.stride[z.crawl ? 'crawl' : z.band] || 0.6; if (z.stepD > sl) { z.stepD -= sl; host.sound('step', p, z.crawl ? -1 : z.speed); } } }
      if (z.st === 'chase' || z.st === 'investigate' || (z.st === 'roam' && z.ph === 'walk')) {
        if (z.crawl) play(z, 'crawl', true, 0.4, Math.max(0.4, z.speed / ZCFG.crawlV));
        else if (z.st === 'investigate' && z.ph === 'turn') { /* the transition clip plays */ }
        else {
          const v = z.speed; let band = v < 0.06 ? 'stand' : v < 0.42 ? 'walk 2' : v < 1.35 ? 'walk' : 'run';
          if (z.band && band !== z.band && z.bandT < 0.4) band = z.band;      // hold a band 0.4 s (no flicker)
          if (band !== z.band) { z.band = band; z.bandT = 0; } else z.bandT += dt;
          if (band === 'stand') play(z, 'idle 4', true, 0.35);
          else if (band === 'walk 2') play(z, 'walk 2', true, 0.4, clamp(v / ZCFG.walk2V, 0.6, 1.6));
          else if (band === 'walk') play(z, 'walk', true, 0.4, clamp(v / ZCFG.walkV, 0.7, 2.4));
          else play(z, 'run', true, 0.3, clamp(v / 2.55, 0.85, 1.3));   // the run clip a little quicker than the ground speed: a scrambling run, never slow motion
        }
      }
      z.look += (look - z.look) * Math.min(1, dt * 4);
      z.root.visible = z.drawn;
      if (z.drawn) {
        z.mixer.update(dt);
        if (z.turnOff) counterTurn(z, z.turnOff);
        if (z.look > 0.02) headLook(z);
      }
    }
  }
  // ---- co-op: the joiner's copies of the host's zombies (puppets: no AI; place, turn and clip from the host's state).
  // Their sounds are made here from what they do (a scream or attack clip starting, steps by the distance walked, groans).
  const STRIDE = { run: 1.5, walk: 0.62, 'walk 2': 0.5, crawl: 0.7 };
  function puppet(nid, kind, x, z, yaw) {
    const k = typeof kind === 'number' ? tk[kind] : kind, zz = spawn(x, z, yaw, k);
    byNid.delete(zz.nid); zz.nid = nid; byNid.set(nid, zz); zz.pup = true; zz.tx = x; zz.tz = z; zz.tyaw = yaw; zz.pclip = zz.clip; zz.ploop = true; zz.pts = 1; zz.seen = clock;
    return zz;
  }
  function pupSet(z, x, zz, yaw, clip, ts, loop, stc) { if (stc != null && z.st !== 'dead') z.st = stc === 1 ? 'chase' : 'idle'; z.tx = x; z.tz = zz; z.tyaw = yaw; if (clip) { z.pclip = clip === 'turn' ? 'idle 4' : clip; z.pts = ts; z.ploop = loop; } z.seen = clock; }
  function pupTick(z, dt, me) {
    z.stT += dt; const p = z.root.position;
    if (z.st === 'dead') { z.deadT += dt; if (z.rag) return; z.drawn = drawnAt(p.x, p.z); if (z.drawn && z.deadT < 6) z.mixer.update(dt); z.root.visible = z.drawn; return; }
    const ox = p.x, oz = p.z, ex = z.tx - p.x, ez = z.tz - p.z;
    if (Math.hypot(ex, ez) > 3) { p.x = z.tx; p.z = z.tz; } else { const k = 1 - Math.exp(-dt * 10); p.x += ex * k; p.z += ez * k; }
    z.yaw += wrap(z.tyaw - z.yaw) * (1 - Math.exp(-dt * 12)); p.y = G.y; z.root.rotation.y = z.yaw;
    const moved = Math.hypot(p.x - ox, p.z - oz); if (dt > 0) z.speed += (Math.min(6, moved / dt) - z.speed) * Math.min(1, dt * 8);
    if (z.pclip && z.pclip !== z.clip) {
      const was = z.clip; play(z, z.pclip, z.ploop, 0.2, z.pts);
      if (z.pclip === 'scream') host.sound('scream', p); else if (/punch|attack|headbutt|bite/.test(z.pclip)) host.sound('attack', p);
      else if (/hit reaction/.test(z.pclip)) host.sound('hit', p); else if (z.pclip === 'transition' && was !== 'transition') host.sound('breath', p);
    } else if (z.act) z.act.timeScale = z.pts;
    const md = Math.hypot(me.x - p.x, me.z - p.z);
    if (moved > 0 && md < 26) { z.stepD = (z.stepD || 0) + moved; const sl = STRIDE[z.clip] || 0.6; if (z.stepD > sl) { z.stepD -= sl; host.sound('step', p, z.clip === 'crawl' ? -1 : z.speed); } }
    if ((z.groanT -= dt) <= 0) { z.groanT = 4 + Math.random() * 7; if (md < 25 && z.clip !== 'scream') host.sound('groan', p); }
    z.drawn = drawnAt(p.x, p.z) || md < 6; z.root.visible = z.drawn;
    if (z.drawn) z.mixer.update(dt);
  }
  function pupDie(z, part, dir) { if (z.st === 'dead') return; die(z, part, dir); }
  // the host's zombies as plain numbers: [nid, kind, x cm, z cm, yaw mrad, clip, time scale x100, loop, state (0 calm, 1 hunting, 2 dead)]
  function netState() {
    const out = [];
    for (const z of list) { if (z.pup || z.removed) continue; const p = z.root.position, a = z.act;
      out.push([z.nid, tk.indexOf(z.k), Math.round(p.x * 100), Math.round(p.z * 100), Math.round(wrap(z.yaw) * 1000), z.clip || '', a ? Math.round(a.timeScale * 100) : 100, a && a.loop !== THREE.LoopOnce ? 1 : 0, z.st === 'dead' ? 2 : z.st === 'chase' || z.st === 'attack' || z.st === 'notice' ? 1 : 0]); }
    return out;
  }
  // the turn clip's own rotation taken back out of the hips (the root turns instead)
  function counterTurn(z, a) {
    _q.setFromAxisAngle(_up, a); z.hips.quaternion.premultiply(_q);
    const hx = z.hips.position.x, hz = z.hips.position.z, c = Math.cos(a), s = Math.sin(a);
    z.hips.position.x = hx * c + hz * s; z.hips.position.z = -hx * s + hz * c;
  }
  // neck and head turned toward the target (or by lookYaw when there is none), on top of the clip
  function headLook(z) {
    let a;
    if (z.lookTarget) a = wrap(Math.atan2(z.lookTarget.x - z.root.position.x, z.lookTarget.z - z.root.position.z) - z.yaw);
    else a = z.lookYaw || 0;
    a = clamp(a, -1.3, 1.3) * z.look;
    if (Math.abs(a) < 0.005) return;
    z.root.updateMatrixWorld(true);
    for (const [b, k] of [[z.neck, 0.4], [z.head, 0.6]]) {
      if (!b) continue; b.parent.getWorldQuaternion(_q2); _ax.copy(_up).applyQuaternion(_q2.invert());
      b.quaternion.premultiply(_q.setFromAxisAngle(_ax, a * k)); b.updateMatrixWorld(true);
    }
  }
  function sampleTurn(F, k) { const f = k * (F.d.length - 1), i = Math.min(F.d.length - 2, Math.floor(f)), t = f - i; return F.d[i] + (F.d[i + 1] - F.d[i]) * t; }
  function sightLine(p, I) { const c = cellOf((p.x + I.x) / 2, (p.z + I.z) / 2); return c >= 0 && FREE[c]; }
  function drawnAt(x, z) {
    for (const [a, b] of [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) { const c = cellOf(x + a, z + b); if (c >= 0 && host.drawn(G.cell[c] ?? -1)) return true; }
    return false;
  }
  function turnTo(a, b, k) { const d = wrap(b - a); return a + Math.max(-k, Math.min(k, d)); }
  // free spawn spots at least minD from (x, z), spread out, all joined to the player's start
  function spots(n, x, z, minD = 12) {
    const out = [], tries = 4000;
    for (let t = 0; t < tries && out.length < n; t++) {
      const c = Math.floor(Math.random() * NC); if (!FREE[c] || !reach[c]) continue;
      const px = cx(c), pz = cz(c); if (Math.hypot(px - x, pz - z) < minD) continue;
      if (out.some(o => Math.hypot(o[0] - px, o[1] - pz) < 3)) continue;
      out.push([px, pz]);
    }
    return out;
  }
  const dbg = () => { let free = 0, rch = 0; for (let c = 0; c < NC; c++) { if (FREE[c]) free++; if (flow[c] < 1e9) rch++; }
    return { nx: NX, nz: NZ, free, reach: rch, flowAt, zs: list.map(z => [z.st, z.ph, z.clip, +z.speed.toFixed(2)]) }; };
  const probe = i => { const z = list[i], p = z.root.position; return { st: z.st, ph: z.ph, clip: z.clip, ts: z.act && +z.act.timeScale.toFixed(2), w: z.act && +z.act.getEffectiveWeight().toFixed(2), speed: +z.speed.toFixed(2), sees: z.sees, enrage: +z.enrageT.toFixed(1), sprint: +z.sprintT.toFixed(1), chaseT: +z.chaseT.toFixed(1), p: [+p.x.toFixed(2), +p.z.toFixed(2)], inv: z.inv && [+z.inv.x.toFixed(1), +z.inv.z.toFixed(1), +z.inv.d.toFixed(1)] }; };
  return { list, byNid, puppet, pupSet, pupDie, netState, isSafe: (x, z) => inSafe(x, z, -0.05), spawn, spawnFar, pressure, hit, hear, shotAt, update, spots, kinds: tk, remove, dbg, probe, ZCFG, sprintV, fieldAt: (x, z) => fieldAt(noise, x, z), alive: () => list.filter(z => z.st !== 'dead').length };
}
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Per template: the facing of the body (shoulder line) through the turn clip (its turn goes into the root), and the yaw
// offsets that keep the body still when a fall or get-up ends and the next clip starts (measured from the pose).
function facings(S, by) {
  const root = S.root, bones = S.bones, keep = bones.map(b => [b.quaternion.clone(), b.position.clone()]);
  const mixer = new THREE.AnimationMixer(root), L = S.B('LeftArm'), R = S.B('RightArm'), a = new THREE.Vector3(), b = new THREE.Vector3();
  const F = n => { const c = by[n]; if (!c || !L || !R) return null; return (t) => { mixer.stopAllAction(); const ac = mixer.clipAction(c); ac.reset().play(); mixer.setTime(Math.min(t, c.duration - 1e-3)); root.updateMatrixWorld(true);
    L.getWorldPosition(a); R.getWorldPosition(b); return Math.atan2(-(a.z - b.z), a.x - b.x); }; };   // forward = the shoulder line turned 90 deg
  const out = { off: {}, fallTo: {}, turn: null };
  const ref = F('idle 4'), f0 = ref ? ref(0) : 0;
  const tf = F('turn');
  if (tf) { const dur = by.turn.duration, n = 31, d = new Float32Array(n); let prev = tf(0), acc = 0;
    for (let i = 1; i < n; i++) { const v = tf(dur * i / (n - 1)); acc += Math.atan2(Math.sin(v - prev), Math.cos(v - prev)); prev = v; d[i] = acc; }
    out.turn = { dur, d }; }
  const fall = F('stumble and fall'), fe = fall ? fall(by['stumble and fall'].duration) : 0;
  for (const n of ['stand up', 'stand up 3', 'stand up 4']) { const g = F(n); if (!g) continue; out.off[n] = wrap(g(by[n].duration) - f0); if (fall) out.fallTo[n] = wrap(fe - g(0)); }
  mixer.stopAllAction(); mixer.uncacheRoot(root);
  bones.forEach((bn, i) => { bn.quaternion.copy(keep[i][0]); bn.position.copy(keep[i][1]); }); root.updateMatrixWorld(true);
  return out;
}
