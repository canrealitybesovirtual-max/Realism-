// Cendrevoir: small loose things with real weight. The town's walls, floors, steps and furniture are the physics engine's fixed
// colliders already; here a thing that is kicked, thrown or knocked gets a body of its own for as long as it moves: its mass,
// its grip, how it bounces, how soon a rough or lumpy thing stops rolling, and the drag of the air on what is light. Once it lies
// still the body is gone and only its picture stays where it came to rest. The sun, the leaves, the walker and every other ray in
// the game look straight through these bodies (hands off: world.castRay and its kin leave moving bodies out here).
//   LOOSE things (windfall apples, pumpkins, paper balls, cans, balls, fallen fruit) lie in their instanced meshes until you
//   walk into them or something rolls against them. Where they end up is kept until the night, when the town is tidied.
import { WATER } from './watersim.mjs';
const MINE = 0x0004fff7, FENCE = 0x0010, NOT_FENCE = 0xffffffff & ~FENCE;      // members of group 4, meeting everything but the walker (8); FENCE: colliders only these bodies feel
export const PLAYER_GROUP = 0x0008ffff, FENCE_GROUP = 0x00100004;

export function makeBodies(THREE, o) {
  const { RAPIER, world, P, LOCK, WIND, spray, lite } = o, MAX = lite ? 14 : 26, live = [], S = { live: 0, kicks: 0, ms: 0 }, SRC = [], C = P.CANAL;
  // every ray and shape the game asks about: the standing town only
  for (const k of ['castRay', 'castRayAndGetNormal']) { const f = world[k].bind(world); world[k] = (r, t, s, fl, g, ...m) => f(r, t, s, (fl ?? 0) | RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC, ((g ?? 0xffffffff) & ~FENCE) >>> 0, ...m); }
  const _step = world.step.bind(world); let dt = 1 / 60;
  world.step = (...a) => { const n = live.length && dt > 0.019 ? Math.ceil(dt / 0.017) : 1, h = Math.max(1e-3, dt) / n; world.timestep = h; for (let i = 0; i < n; i++) { if (live.length) before(h); _step(...a); if (live.length) after(h); } };
  const _d = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }), V = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), K = new THREE.Vector3(), O3 = new THREE.Vector3(), zero = { x: 0, y: 0, z: 0 }, tmp = { x: 0, y: 0, z: 0 }, tm2 = { x: 0, y: 0, z: 0 };
  const inCanal = (x, y, z) => Math.abs(z) < 8.6 && x > -119 && x < 119 && y < LOCK.levelAt(x) + 0.02 && Math.abs(z) < C.water + 0.05;

  // desc: { col: a ColliderDesc (its own origin = the thing's), mass, r (its half height, for the feet and the water), fr, re, roll,
  // air (drag, 1/m), float (its density against water's), pos, q, v, w, keep, show(pos, q), rest(b), hit(b, dv), wet(b) }
  function spawn(d) {
    if (live.length >= MAX) { const old = live.find(b => !b.keep && b.d.src) ?? live.find(b => !b.keep); if (!old) return null; settle(old); }
    const bd = RAPIER.RigidBodyDesc.dynamic().setTranslation(d.pos.x, d.pos.y, d.pos.z).setCcdEnabled(true).setLinearDamping(0).setAngularDamping(0.25); if (d.q) bd.setRotation({ x: d.q.x, y: d.q.y, z: d.q.z, w: d.q.w });
    const rb = world.createRigidBody(bd); d.col.setMass(d.mass).setFriction(d.fr ?? 0.6).setRestitution(d.re ?? 0.2).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max).setRestitutionCombineRule(d.reMul ? RAPIER.CoefficientCombineRule.Multiply : RAPIER.CoefficientCombineRule.Max).setCollisionGroups(MINE); const co = world.createCollider(d.col, rb);
    if (d.v) rb.setLinvel(d.v, true); if (d.w) rb.setAngvel(d.w, true);
    const b = { d, rb, co, keep: !!d.keep, t: 0, still: 0, on: true, vx: d.v?.x ?? 0, vy: d.v?.y ?? 0, vz: d.v?.z ?? 0, dv: 0, water: 0, x: d.pos.x, y: d.pos.y, z: d.pos.z, touch: 0 }; live.push(b); return b; }
  function kill(b) { if (!b.on) return; b.on = false; world.removeRigidBody(b.rb); const i = live.indexOf(b); if (i >= 0) live.splice(i, 1); }
  function settle(b) { let t = b.rb.translation(); const q = b.rb.rotation(); if (!b.touch && !b.water && t.y > -20) t = down(b, t); b.d.show?.(t, q, b); b.d.rest?.(b, t, q); kill(b); }
  // taken out of the air (too far off, too many on the move): it lies where it would have come down
  function down(b, t) { _d.origin.x = t.x; _d.origin.y = t.y; _d.origin.z = t.z; const h = world.castRay(_d, 40, true, undefined, undefined, o.pcol); if (h && t.y - h.timeOfImpact > -20) { t = { x: t.x, y: t.y - h.timeOfImpact + b.d.r, z: t.z }; if (inCanal(t.x, t.y - b.d.r, t.z)) b.water = 1; } return t; }
  function touching(b) { let n = 0; world.contactPairsWith(b.co, () => { n++; }); return n > 0; }

  // the forces the engine does not know: rolling that dies out, the air, water
  function before(h) {
    for (const b of live) {
      if (b.rb.isSleeping()) continue; const d = b.d, v = b.rb.linvel(), sp = Math.hypot(v.x, v.y, v.z); b.vx = v.x; b.vy = v.y; b.vz = v.z; const t = b.rb.translation();
      if (b.touch && !b.water) { const l = Math.hypot(v.x, v.z), sn = o.snow ? snowAt(t, d.r) : 0, roll = ((d.rollAt?.(t.x, t.z) ?? d.roll ?? 0.05) + sn) * 9.81 * h; if (l > 1e-4) { const k = Math.max(0, 1 - roll / l), w = b.rb.angvel(); tmp.x = v.x * k; tmp.y = v.y; tmp.z = v.z * k; b.rb.setLinvel(tmp, true); tmp.x = w.x * k; tmp.y = w.y * Math.max(0, 1 - h * 4); tmp.z = w.z * k; b.rb.setAngvel(tmp, true); } }
      if (d.air) { const W = blowAt(t), rx = v.x - W[0], rz = v.z - W[1], rs = Math.hypot(rx, v.y, rz), k = Math.min(0.5, d.air * rs * h) * d.mass; tmp.x = -rx * k; tmp.y = -v.y * k; tmp.z = -rz * k; b.rb.applyImpulse(tmp, true); }
      if (inCanal(t.x, t.y - d.r, t.z)) wade(b, t, v, sp, h); else if (b.water && t.y > LOCK.levelAt(t.x) + d.r + 0.3) b.water = 0;
    } }
  const snowAt = (t, r) => { const s = o.snow(t.x, t.z); return s < 0.006 || t.y > P.terrainY(t.x, t.z) + 0.4 || o.sheltered?.(t) ? 0 : Math.min(0.9, 0.4 * s / r); };                     // it ploughs through snow, and soon sticks in it
  const _b = [0, 0]; function blowAt(t) { const out = o.sheltered?.(t) ? 0 : 0.35; _b[0] = WIND.blow.x * out; _b[1] = WIND.blow.z * out; return _b; }
  function wade(b, t, v, sp, h) {
    const lv = LOCK.levelAt(t.x), d = b.d, r = d.r;
    if (!b.water) { b.water = 1e-6; const k = Math.min(1, r * 5); WATER.drop(t.x, t.z, 0.1 + r, 0.02 + 0.09 * k); spray?.(t.x, lv, t.z, 0.3 + 1.6 * k); if (d.wet?.(b, t) === true) { b.gone = true; return; } }
    b.water += h; const sub = Math.max(0, Math.min(1, (lv + WATER.h(t.x, t.z) + r - t.y) / (2 * r))), up = 9.81 * sub / Math.max(0.2, d.float ?? 2.5), dr = Math.min(0.6, (1.6 + 3 * sp) * sub * h), u = WATER.flow(t.x, t.z);
    tmp.x = v.x + (u - v.x) * dr; tmp.y = v.y + up * h - v.y * dr * 1.3; tmp.z = v.z - v.z * dr; b.rb.setLinvel(tmp, true); const w = b.rb.angvel(); tmp.x = w.x * (1 - dr); tmp.y = w.y * (1 - dr); tmp.z = w.z * (1 - dr); b.rb.setAngvel(tmp, true); }
  function after(h) {
    for (let i = live.length - 1; i >= 0; i--) { const b = live[i]; if (b.gone) { kill(b); continue; } if (b.rb.isSleeping()) continue; const v = b.rb.linvel(); b.dv = Math.hypot(v.x - b.vx, v.y - b.vy + (b.touch ? 0 : 9.81 * h), v.z - b.vz); b.touch = touching(b) ? 1 : 0;
      b.blow = (b.blow ?? 0) * 0.55 + (b.dv > 0.15 ? b.dv : 0);                                 // (a blow that lands on a neck or a corner is spread over a few steps)
      if (b.blow > 0.6) { b.d.hit?.(b, b.blow, v); if (b.dv > 1.5 && !b.water) o.struck?.(b, b.dv); } } }

  // ------------------------------------------------ the loose things
  // kind: { name, im, list: [{ x, y, z }] or null (read from the mesh), col(scale) -> ColliderDesc, mass(scale), r(scale): half its height, ... }
  function source(k) { if (!k.im) return null; const n = k.im.instanceMatrix.count, s = { ...k, n, p: new Float32Array(n * 3), busy: new Uint8Array(n), moved: new Map(), was: new Map(), ver: -1 }; SRC.push(s); return s; }
  // where they lie now (the season's tidying puts them back: then what was moved is forgotten)
  function read(s) { const a = s.im.instanceMatrix.array; for (let i = 0; i < s.n; i++) { s.p[i * 3] = a[i * 16 + 12]; s.p[i * 3 + 1] = a[i * 16 + 13]; s.p[i * 3 + 2] = a[i * 16 + 14]; } s.ver = s.im.instanceMatrix.version; }
  function put(s, i) { if (!s.was.has(i)) s.was.set(i, s.im.instanceMatrix.array.slice(i * 16, i * 16 + 16)); M.toArray(s.im.instanceMatrix.array, i * 16); s.im.instanceMatrix.needsUpdate = true; s.p[i * 3] = V.x; s.p[i * 3 + 1] = V.y; s.p[i * 3 + 2] = V.z; s.ver = s.im.instanceMatrix.version; }
  function wake(s, i, v = null) {
    if (s.busy[i] || i >= s.im.count) return null; M.fromArray(s.im.instanceMatrix.array, i * 16).decompose(V, Q, K); if (K.y < 1e-3) return null; const sc = K.clone(), r = s.r(sc); O3.set(0, r, 0).applyQuaternion(Q); tm2.x = V.x + O3.x; tm2.y = V.y + O3.y + 0.004; tm2.z = V.z + O3.z;
    const b = spawn({ ...s.phys, col: s.col(sc), mass: s.mass(sc), r, pos: tm2, q: Q, v, src: s, idx: i,
      show: (t, q) => { Q.set(q.x, q.y, q.z, q.w); O3.set(0, r, 0).applyQuaternion(Q); V.set(t.x - O3.x, t.y - O3.y, t.z - O3.z); M.compose(V, Q, sc); put(s, i); },
      rest: (b, t) => { s.busy[i] = 0; if (b.water || t.y < -20) { K.setScalar(1e-4); M.compose(V.set(t.x, t.y - 5, t.z), Q, K); put(s, i); } if (s.im.castShadow) o.recast?.(); s.moved.set(i, [...s.im.instanceMatrix.array.subarray(i * 16, i * 16 + 16)].map(x => +x.toFixed(4))); } });
    if (b) { s.busy[i] = 1; S.kicks++; } return b; }

  // your feet: what they strike goes the way you were going, by how heavy it is against a leg; the walker is never stopped by it
  const SHOVE = 62, foot = { x: 0, y: 0, z: 0, vx: 0, vz: 0, s: 0, ok: false };
  function push(b) {
    if (b.d.firm) return;                                   // (a boule lying in play: you step over it)
    const t = b.rb.translation(), r = b.d.r, dx = t.x - foot.x, dz = t.z - foot.z, l = Math.hypot(dx, dz), low = t.y - r - foot.y; if (l > 0.2 + (b.d.wide ?? r) || low > 0.45 || low < -0.6 || foot.s < 0.25) return;
    const nx = l > 0.02 ? dx / l : foot.vx / foot.s, nz = l > 0.02 ? dz / l : foot.vz / foot.s, v = b.rb.linvel(), ux = foot.vx * 0.7 / foot.s + nx * 0.5, uz = foot.vz * 0.7 / foot.s + nz * 0.5, ul = Math.hypot(ux, uz) || 1, cl = foot.vx * nx + foot.vz * nz - (v.x * nx + v.z * nz); if (cl <= 0.05) return;
    let k = cl * 1.25 * 3.2 / (3.2 + b.d.mass) * b.d.mass; if (b.d.mass > 2) k = Math.min(k, SHOVE * dt); tmp.x = ux / ul * k; tmp.y = b.d.mass < 1 ? k * 0.12 * Math.min(1, foot.s / 4) : 0; tmp.z = uz / ul * k; b.rb.applyImpulse(tmp, true); b.still = 0; b.t = Math.min(b.t, 6); S.kicks++; o.kicked?.(b); }
  function pre(d, pos) { dt = Math.min(0.1, Math.max(0, d)); const T0 = performance.now(), ax = pos.x - foot.x, az = pos.z - foot.z, l = Math.hypot(ax, az); foot.s = 0; if (foot.ok && d > 0 && l < 1) { foot.vx = ax / d; foot.vz = az / d; foot.s = l / d; } foot.x = pos.x; foot.y = pos.y; foot.z = pos.z; foot.ok = true;
    if (foot.s > 0.25 || live.length) for (const s of SRC) { if (s.im.instanceMatrix.version !== s.ver) { read(s); if (s.moved.size) s.moved.clear(); s.was.clear(); } if (!s.im.visible || s.off?.()) continue; const n = Math.min(s.n, s.im.count), p = s.p; for (let i = 0; i < n; i++) { if (s.busy[i]) continue; const ex = p[i * 3] - pos.x, ez = p[i * 3 + 2] - pos.z, d2 = ex * ex + ez * ez; if (d2 > 225) continue;
        if (foot.s > 0.25 && d2 < s.near * s.near && Math.abs(p[i * 3 + 1] - pos.y) < 0.35 && ex * foot.vx + ez * foot.vz > 0) { wake(s, i); continue; }
        for (const b of live) if (!b.rb.isSleeping()) { const q = b.x - p[i * 3], w = b.z - p[i * 3 + 2]; if (q * q + w * w < 0.3 && Math.abs(b.y - p[i * 3 + 1]) < 0.7) { wake(s, i); break; } } } }
    for (const b of live) push(b); S.ms = performance.now() - T0; }
  function update(d) {
    for (let i = live.length - 1; i >= 0; i--) { const b = live[i]; if (!b) continue; const t = b.rb.translation(), q = b.rb.rotation(); b.x = t.x; b.y = t.y; b.z = t.z; b.d.show?.(t, q, b); b.t += d; const sl = b.rb.isSleeping(), v = b.rb.linvel(), w = b.rb.angvel(), slow = Math.hypot(v.x, v.y, v.z) < 0.035 && Math.hypot(w.x, w.y, w.z) < 0.35 && b.touch;
      b.still = slow || sl ? b.still + d : 0; const gone = Math.hypot(t.x - foot.x, t.z - foot.z), far = gone > (b.water ? 60 : 45) || gone > 24 && slow;
      if (b.keep) { if (t.y < -20) { b.d.lost?.(b); } continue; } if (sl || b.still > 0.5 || b.t > (b.water ? 180 : 16) && (b.water || Math.hypot(v.x, v.y, v.z) < 0.25) || b.t > 60 || far || t.y < -20 || b.water > 0 && t.y < LOCK.levelAt(t.x) - 0.7) settle(b); }
    S.live = live.length; shadows(); }
  // ------------------------------------------------ the soft shadow under each (the sun's map is too coarse for a ball): dark where
  // it touches, wide and faint under what is in the air
  const BL = 48, blob = o.scene ? new THREE.InstancedMesh((() => { const p = [0, 0, 0], c = [0.38, 0.38, 0.38], ix = [], n = 12; for (const [r, v] of [[0.62, 0.55], [1, 1]]) for (let i = 0; i < n; i++) { const a = i / n * 6.2832; p.push(Math.cos(a) * r, 0, Math.sin(a) * r); c.push(v, v, v); } for (let i = 0; i < n; i++) { const j = (i + 1) % n; ix.push(0, 1 + j, 1 + i, 1 + i, 1 + j, 1 + n + j, 1 + i, 1 + n + j, 1 + n + i); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g; })(),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, fog: false, toneMapped: false }), BL) : null, _r = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  if (blob) { blob.frustumCulled = false; blob.renderOrder = 2; blob.userData.goods = 1; blob.count = 0; o.scene.add(blob); const f = new Float32Array(BL * 3).fill(1); blob.instanceColor = new THREE.InstancedBufferAttribute(f, 3); }
  function shadows() { if (!blob) return; let n = 0; const add = (x, y, z, r) => { if (n < BL) { M.makeScale(r, 1, r).setPosition(x, y + 0.0035, z); blob.setMatrixAt(n++, M); } };
    for (const b of live) { if (b.d.shade === false || b.water) continue; _r.origin.x = b.x; _r.origin.y = b.y; _r.origin.z = b.z; const h = world.castRay(_r, 3, true, undefined, undefined, o.pcol), up = h ? h.timeOfImpact - b.d.r : 9; if (h && up < 0.35) add(b.x, b.y - h.timeOfImpact, b.z, (b.d.wide ?? b.d.r) * 1.35 * (1 - up * 2.2)); }
    for (const s of SRC) { if (!s.soft || !s.im.visible) continue; const c = Math.min(s.n, s.im.count), p = s.p, a = s.im.instanceMatrix.array; for (let i = 0; i < c; i++) { if (s.busy[i]) continue; const ex = p[i * 3] - foot.x, ez = p[i * 3 + 2] - foot.z; if (ex * ex + ez * ez > 200) continue; const r = s.soft, k = i * 16; add(p[i * 3] + a[k + 4] * r, p[i * 3 + 1] + a[k + 5] * r - (s.lie ?? r), p[i * 3 + 2] + a[k + 6] * r, r * 1.35); } }
    blob.count = n; blob.visible = n > 0; if (n) blob.instanceMatrix.needsUpdate = true; }
  // ------------------------------------------------ remembered till the night
  function tidy() { for (const b of [...live]) if (b.d.src) settle(b); for (const s of SRC) { for (const [i, a] of s.was) if (!s.busy[i]) { s.im.instanceMatrix.array.set(a, i * 16); s.moved.delete(i); s.was.delete(i); } s.im.instanceMatrix.needsUpdate = true; read(s); } }
  function save(day) { const m = {}; for (const s of SRC) if (s.moved.size) m[s.name] = [...s.moved].slice(-40); return { v: 1, day, m }; }
  function load(s, day) { if (!s || s.v !== 1 || s.day !== day || !s.m) return; for (const q of SRC) { const L = s.m[q.name]; if (!Array.isArray(L)) continue; read(q); for (const e of L) { const [i, a] = Array.isArray(e) ? e : []; if (!(i >= 0 && i < q.n) || !Array.isArray(a) || a.length !== 16 || !a.every(Number.isFinite)) continue; M.fromArray(a); V.setFromMatrixPosition(M); put(q, i); q.moved.set(i, a); } } }
  return { S, SRC, live, spawn, kill, settle, source, wake, pre, update, tidy, save, load, foot, inCanal, get dt() { return dt; } };
}
// what each kind is: how heavy, how it grips and bounces (sizes in metres, masses in kg)
export const PHYS = {
  apple: { fr: 0.55, re: 0.28, roll: 0.07, float: 0.8 }, orange: { fr: 0.55, re: 0.35, roll: 0.05, float: 0.87 }, pumpkin: { fr: 0.75, re: 0.08, roll: 0.13, float: 0.75 },
  paper: { fr: 0.6, re: 0.25, roll: 0.22, air: 1.5, float: 0.7 }, can: { fr: 0.45, re: 0.32, roll: 0.035, float: 0.35 }, football: { fr: 0.6, re: 0.68, roll: 0.035, air: 0.011, float: 0.12 }, rubber: { fr: 0.8, re: 0.74, roll: 0.03, air: 0.01, float: 0.15 },
};
