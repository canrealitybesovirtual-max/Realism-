/* CQC learning bot (the emote wheel's Auto run, or ?bot at load): plays the game in front of you and learns after every death.
 *
 * It plays through the game's own desktop inputs (look, WASD, trigger, ADS, reload, rack, doors) with human limits:
 * it only knows about a man it can see (in the camera's view and a clear line from its eye) or one that just shot it,
 * reacts after a human reaction time, turns at a human speed and aims with a tremor. It never sees through walls.
 *
 * Learning: twelve tactics (door pause, slicing the pie, entry speed, corner clearing, head or chest, trigger cadence,
 * aim tolerance, when to break contact, when to reload, search pace, scan time, contact distance) are drawn per life
 * from a learned distribution. After each death the life is scored (rooms cleared, kills) and the distribution moves
 * toward the best recent lives (cross-entropy method). It also remembers where in a room type it was shot from,
 * measured from the door it came in by, and checks those spots first next time. The brain is kept in localStorage.
 *
 * The overlay shows the life, what it is doing, the last deaths and the tactics it has learned so far.
 */
import QA from './qa.js';
const D = window.__cqcDev, T = D.THREE;
const KEY = 'cqc.learnbot.v1';

// ------------------------------------------------------------------------------------------------- the tactics learned
// name, low, high, start (in its own units), what it means
const PARAMS = [
  ['doorPause', 0, 2, 0.4, 's waiting at an opened door, watching'],
  ['pie', 0, 1, 0.3, 'slicing the pie: how far it steps across the doorway before going in'],
  ['entryRun', 0, 1, 0.5, 'chance of running through the door (else walking)'],
  ['corner', 0, 1, 0.5, 'after entry: 0 stops inside the door, 1 goes along the wall to the corner'],
  ['headAim', 0, 1, 0.3, 'chance of aiming at the head (else the chest)'],
  ['cadence', 0.08, 0.5, 0.22, 's between trigger pulls'],
  ['aimTol', 0.3, 3, 1.2, 'fires when the aim is within this many target radii'],
  ['retreatHp', 0, 70, 30, 'health under which it breaks contact to recover'],
  ['reloadAt', 0, 0.6, 0.3, 'tactical reload below this share of a magazine, out of contact'],
  ['searchRun', 0, 1, 0.3, 'chance of running while searching a room'],
  ['scanTime', 0.5, 4, 1.5, 's scanning the room from the door before searching'],
  ['standoff', 2, 12, 6, 'm it tries to keep from a man it is fighting'],
];
const NP = PARAMS.length;
const norm = (i, v) => (v - PARAMS[i][1]) / (PARAMS[i][2] - PARAMS[i][1]);
const real = (i, u) => PARAMS[i][1] + Math.min(1, Math.max(0, u)) * (PARAMS[i][2] - PARAMS[i][1]);

// Human limits: not learned (a bot that learns to aim faster than a person is not a realistic player).
const HUMAN = {
  react: 0.22,        // s simple visual reaction; + up to 0.2 s for a man at the edge of the view (choice + peripheral)
  reactJit: 0.04,     // s standard deviation
  turnMax: 9.4,       // rad/s at most (~540 deg/s, a fast flick)
  turnK: 11,          // 1/s: how hard it closes the aim error (critically damped feel)
  tremor: 0.0026,     // rad standing still aiming (~0.15 deg)
  tremorMove: 0.011,  // rad while moving
  hurtFlinch: 0.03,   // rad of aim thrown off by a hit
  memory: 4,          // s it remembers where a man was after losing sight of him
};
const CEM = { window: 16, elite: 0.3, minLives: 4, alpha: 0.4, sigma0: 0.25, sigmaMin: 0.04, sigmaMax: 0.35, decay: 0.97 };

// ------------------------------------------------------------------------------------------------- the brain (saved)
function freshBrain() {
  return { v: 1, life: 0, mu: PARAMS.map((p, i) => norm(i, p[3])), sigma: PARAMS.map(() => CEM.sigma0), lives: [], threat: {}, best: null };
}
function loadBrain() {
  try { const b = JSON.parse(localStorage.getItem(KEY)); if (b && b.v === 1 && b.mu && b.mu.length === NP) return b; } catch (e) { /* none or bad */ }
  return freshBrain();
}
const saveBrain = () => { try { localStorage.setItem(KEY, JSON.stringify(B)); } catch (e) { /* storage full: keep going */ } };
let B = loadBrain();

const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function sampleTheta() { return B.mu.map((m, i) => clamp(m + B.sigma[i] * gauss(), 0, 1)); }

// Cross-entropy update after a death: the mean and spread move toward the best recent lives.
function learn() {
  const recent = B.lives.slice(-CEM.window);
  if (recent.length < CEM.minLives) return;
  const elite = recent.slice().sort((a, b) => b.F - a.F).slice(0, Math.max(2, Math.ceil(recent.length * CEM.elite)));
  for (let i = 0; i < NP; i++) {
    const m = elite.reduce((s, l) => s + l.theta[i], 0) / elite.length;
    const sd = Math.sqrt(elite.reduce((s, l) => s + (l.theta[i] - m) ** 2, 0) / elite.length);
    B.mu[i] += CEM.alpha * (m - B.mu[i]);
    B.sigma[i] = clamp(0.8 * B.sigma[i] + 0.2 * sd, CEM.sigmaMin, CEM.sigmaMax);
  }
}

// Threat memory: per room type, 8 sectors around the door it came in by (0 = straight in, counting to its right).
const SECTOR_NAMES = ['ahead', 'ahead-right', 'right', 'back-right', 'behind', 'back-left', 'left', 'ahead-left'];
function threatOf(type) { return B.threat[type] || (B.threat[type] = new Array(8).fill(0)); }
function threatAdd(type, sector, w) { const t = threatOf(type); t[sector] += w; const a = threatOf('*'); a[sector] += w; }
function threatOrder(type) {   // sectors by danger: this room type's own memory, then all rooms'
  const t = threatOf(type), a = threatOf('*');
  return [0, 1, 7, 2, 6].map((s) => ({ s, w: t[s] * 2 + a[s] })).sort((x, y) => y.w - x.w).map((x) => x.s);
}

// ------------------------------------------------------------------------------------------------- one life
const BOT = window.__cqcLearnBot = { on: false, st: 'start', theta: null, P: null, lifeRec: null, log: [] };
const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), dir = new T.Vector3(), frustum = new T.Frustum(), pm = new T.Matrix4();
let gt = 0, lastT = 0, stT = 0, ticks = 0;
const say = (m) => { BOT.log.push(m); if (BOT.log.length > 6) BOT.log.shift(); hudDirty = true; };
const setSt = (s, why) => { BOT.st = s; stT = gt; if (why) say(why); hudDirty = true; };
const el = () => gt - stT;
const head = () => D.headWorld(new T.Vector3());
const gun = () => D.gunOf(D.deskHand);
const room = () => D.stream.current;
const typeOf = (R) => (R && R.plan && R.plan.type) || (R && R.type) || (R && R.kind) || '?';

function newLife() {
  B.life++;
  const theta = sampleTheta();
  BOT.theta = theta; BOT.P = {}; PARAMS.forEach((p, i) => { BOT.P[p[0]] = real(i, theta[i]); });
  BOT.lifeRec = { n: B.life, t0: gt, rooms: 0, kills0: D.loop.run.kills, hits: [], phase: 'start', shots: 0 };
  BOT.contact = null; BOT.seen = new Map(); BOT.path = null; BOT.hurtDir = null; BOT.entry = null;
  hudDirty = true;
}

function endLife(cause) {
  const L = BOT.lifeRec; if (!L) return;
  const kills = D.loop.run.kills - L.kills0, secs = gt - L.t0;
  const F = 3 * L.rooms + kills;
  B.lives.push({ n: L.n, theta: BOT.theta, F, rooms: L.rooms, kills, secs: Math.round(secs), cause });
  const last = L.hits[L.hits.length - 1], hitParts = {};
  for (const h of L.hits) hitParts[h.part] = (hitParts[h.part] || 0) + 1;
  QA.life({ n: L.n, rooms: L.rooms, kills, secs: Math.round(secs), shots: L.shots, hitParts, room: last ? last.type : typeOf(room()), dir: last && last.sector >= 0 ? SECTOR_NAMES[last.sector] : '', cause });
  if (B.lives.length > 200) B.lives.shift();
  if (!B.best || F > B.best.F) B.best = { n: L.n, F, rooms: L.rooms, kills };
  for (const k of Object.keys(B.threat)) B.threat[k] = B.threat[k].map((x) => x * CEM.decay);
  learn();
  saveBrain();
  say(`life ${L.n} over: ${cause}. ${L.rooms} rooms, ${kills} kills`);
  BOT.lifeRec = null;
}

// The game calls this from playerHit (part, the round's direction, damage).
window.__cqcBotHit = (part, d, dmg) => {
  if (!BOT.on || !BOT.lifeRec) return;
  const h = head(), from = d && isFinite(d.x) ? v1.set(-d.x, -d.y, -d.z).normalize() : null;
  // Who fired: the live man best lined up with where the round came from.
  let shooter = null, best = 0.94;
  if (from) for (const e of D.ENEMY.list) {
    if (e.dead || e.net || e.puppet) continue;
    const a = headOf(e, v2).sub(h).normalize().dot(from);
    if (a > best) { best = a; shooter = e; }
  }
  BOT.hurtDir = from ? from.clone() : null; BOT.hurtT = gt;
  BOT.aimKick = HUMAN.hurtFlinch;
  const R = room(), ent = BOT.entry && BOT.entry.R === R ? BOT.entry : null;
  const sw = shooter ? shooter.root.getWorldPosition(v3) : null, sector = ent && sw ? sectorOf(ent, sw.x, sw.z) : -1;
  const rec = { part, dmg: Math.round(dmg), phase: BOT.st, type: typeOf(R), sector };
  BOT.lifeRec.hits.push(rec);
  if (sector >= 0) threatAdd(rec.type, sector, 1);
  if (shooter && !BOT.contact) BOT.seen.set(shooter, { first: gt, react: gt + reaction(0.5), last: gt });   // heard and felt it: turns to it
};

function sectorOf(ent, wx, wz) {   // the 8-way sector of a world point around the entry spot, 0 = straight into the room
  const a = Math.atan2(wx - ent.x, wz - ent.z) - ent.yaw;
  return ((Math.round(-a / (Math.PI / 4)) % 8) + 8) % 8;
}

// ------------------------------------------------------------------------------------------------- senses
function headOf(e, out) {
  const hb = (e.hit || []).find((x) => x.part === 'head');
  if (hb && e.B[hb.b]) { const b = e.B[hb.b]; b.updateMatrixWorld(true); return out.set((hb.a[0] + hb.c[0]) / 2, (hb.a[1] + hb.c[1]) / 2, (hb.a[2] + hb.c[2]) / 2).applyMatrix4(b.matrixWorld); }
  return e.B.head.getWorldPosition(out);
}
function chestOf(e, out) { headOf(e, out); const f = e.root.getWorldPosition(v3); return out.lerp(f, 0.27); }   // the sternum: a quarter of the way from head to feet
function clearLine(from, to) {
  dir.copy(to).sub(from); const d = dir.length(); if (d < 0.05) return true; dir.multiplyScalar(1 / d);
  const hit = D.getWorld().castRayAndGetNormal(D.rapierRay(from, dir), d, true, undefined, D.RAY_GROUPS);
  return !hit || (hit.timeOfImpact ?? hit.toi) > d - 0.3;
}
function reaction(offCentre) { return Math.max(0.15, HUMAN.react + 0.2 * clamp(offCentre, 0, 1) + HUMAN.reactJit * gauss()); }

function look() {   // every 3rd frame: who it can see; a man must be seen for its reaction time before it acts on him
  const h = head(), cam = D.camera;
  cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
  const fwd = cam.getWorldDirection(v3).clone();
  for (const e of D.ENEMY.list) {
    if (e.dead || e.surr || e.net || e.puppet || !e.room || !e.room.active || !e.root.visible) { BOT.seen.delete(e); continue; }
    const p = chestOf(e, v1), hp = headOf(e, v2);
    if (p.distanceTo(h) > 45) continue;
    const vis = (frustum.containsPoint(hp) && clearLine(h, hp)) || (frustum.containsPoint(p) && clearLine(h, p));
    const s = BOT.seen.get(e);
    if (vis) {
      if (!s) BOT.seen.set(e, { first: gt, react: gt + reaction(1 - fwd.dot(v3.copy(p).sub(h).normalize())), last: gt });
      else s.last = gt;
    } else if (s && gt - s.last > HUMAN.memory) BOT.seen.delete(e);
  }
}
function pickContact() {   // the nearest man it has reacted to and saw lately
  const h = head(); let best = null, bd = 1e9;
  for (const [e, s] of BOT.seen) { if (gt < s.react || e.dead || e.surr) continue; const d = chestOf(e, v1).distanceTo(h) + (gt - s.last) * 3; if (d < bd) { bd = d; best = e; } }
  return best;
}

// ------------------------------------------------------------------------------------------------- body: aim and move
function aimToward(p, dt, moving) {   // human turn: speed-capped, eased in and out, with a slow wandering tremor
  const h = head(), dx = p.x - h.x, dy = p.y - h.y, dz = p.z - h.z;
  // tremor: a slow wander of the aim point (Ornstein-Uhlenbeck, ~0.3 s), not fresh noise every frame (that shook the
  // view and the gun in the arms view, and the third-person camera with it)
  const A = BOT.aimS || (BOT.aimS = { vy: 0, vp: 0, ty: 0, tp: 0 });
  const trem = moving ? HUMAN.tremorMove : HUMAN.tremor, ds = Math.sqrt(Math.max(dt, 0)) * 2.4;
  A.ty += -A.ty * Math.min(1, dt * 3.3) + gauss() * trem * ds; A.tp += -A.tp * Math.min(1, dt * 3.3) + gauss() * trem * ds;
  const wy = Math.atan2(-dx, -dz) + A.ty, wp = Math.atan2(dy, Math.hypot(dx, dz)) + A.tp;
  let ey = wy - D.look.yaw; ey = Math.atan2(Math.sin(ey), Math.cos(ey));
  const ep = wp - D.look.pitch;
  // turn speed eases toward what closes the error (HUMAN.turnK) under the cap: no instant starts and stops
  const ease = 1 - Math.exp(-dt * 16), cap = HUMAN.turnMax;
  A.vy += (clamp(ey * HUMAN.turnK, -cap, cap) - A.vy) * ease; A.vp += (clamp(ep * HUMAN.turnK, -cap, cap) - A.vp) * ease;
  D.look.yaw += clamp(A.vy * dt, -Math.abs(ey), Math.abs(ey)); D.look.pitch += clamp(A.vp * dt, -Math.abs(ep), Math.abs(ep));
  D.look.yaw += (BOT.aimKick || 0) * gauss();
  BOT.aimKick = 0;
  D.applyLook();
  return Math.hypot(ey - A.ty, ep - A.tp);   // aim error before this frame's turn (to the target itself)
}
const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft'];
function release() { for (const k of KEYS) D.keys.delete(k); }
function moveWorld(tx, tz, run) {   // press WASD for a world direction relative to where it is looking (strafes while aiming)
  const h = head(), dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz);
  release(); if (d < 0.15) return true;
  const fx = -Math.sin(D.look.yaw), fz = -Math.cos(D.look.yaw), f = (dx * fx + dz * fz) / d, r = (dx * -fz + dz * fx) / d;
  if (f > 0.38) D.keys.add('KeyW'); else if (f < -0.38) D.keys.add('KeyS');
  if (r > 0.38) D.keys.add('KeyD'); else if (r < -0.38) D.keys.add('KeyA');
  if (run && f > 0.7) D.keys.add('ShiftLeft');
  return false;
}
function pathTo(R, lx, lz) {
  const h = head(); let P = null;
  try { P = D.findPath(R, D.rLX(R, h.x), D.rLZ(R, h.z), lx, lz); } catch (e) { P = null; }
  BOT.path = (P || [{ x: lx, y: lz }]).map((q) => new T.Vector3(D.rWX(R, q.x), 0, D.rWZ(R, q.y))); BOT.pi = 0; BOT.prog = { t: gt, x: h.x, z: h.z };
}
function followPath(run, faceWay, dt) {   // true at the end; faceWay: turn to look where it walks (no contact)
  if (!BOT.path || BOT.pi >= BOT.path.length) { release(); return true; }
  const p = BOT.path[BOT.pi], h = head();
  if (Math.hypot(p.x - h.x, p.z - h.z) < (BOT.pi === BOT.path.length - 1 ? 0.3 : 0.45)) { BOT.pi++; return followPath(run, faceWay, dt); }
  if (faceWay) aimToward(v1.set(p.x, h.y, p.z), dt, true);
  moveWorld(p.x, p.z, run);
  if (Math.hypot(h.x - BOT.prog.x, h.z - BOT.prog.z) > 0.3) BOT.prog = { t: gt, x: h.x, z: h.z };
  else if (gt - BOT.prog.t > 4) { BOT.prog = { t: gt, x: h.x, z: h.z }; BOT.stuck = true; QA.note('stuck', `no progress for 4 s on a path (${BOT.st})`, { x: h.x, z: h.z }); }
  return false;
}
function exitPts(R) {
  const E = D.exitLeaf(R);
  const alongZ = Math.abs(Math.abs(E.z) - R.d / 2) < Math.abs(Math.abs(E.x) - R.w / 2);
  const sx = alongZ ? 0 : Math.sign(E.x), sz = alongZ ? Math.sign(E.z) : 0;
  return { sx, sz, inX: E.x - sx * 0.9, inZ: E.z - sz * 0.9, E,
    mid: new T.Vector3(D.rWX(R, E.x + sx * 0.2), 0, D.rWZ(R, E.z + sz * 0.2)), out: new T.Vector3(D.rWX(R, E.x + sx * 1.1), 0, D.rWZ(R, E.z + sz * 1.1)) };
}

// ------------------------------------------------------------------------------------------------- the gun
function gunCare(contact) {
  const g = gun(); if (!g || g.task) return;
  const mag = g.mag ? g.mag.item.rounds : 0;
  const md = D.WEAPON_DEFS[g.type], cap = md && D.MAG_DEFS[md.magType] ? D.MAG_DEFS[md.magType].capacity : 30;
  if (!g.chambered && mag > 0) { if (gt - (BOT.fixT || 0) > 1.2) { BOT.fixT = gt; D.deskRack(); } return; }
  const empty = !g.chambered && mag === 0, low = mag < BOT.P.reloadAt * cap;
  if ((empty || (low && !contact)) && gt - (BOT.fixT || 0) > 2.5) { BOT.fixT = gt; D.deskReload(); if (empty) say('reloading (empty)'); }
}

// ------------------------------------------------------------------------------------------------- the fight, every state
function fight(e, dt) {   // engage one man: aim at head or chest, fire when on target, keep the standoff, break contact when hurt
  const h = head(), P = BOT.P;
  if (!BOT.aimPart || BOT.aimFor !== e) { BOT.aimFor = e; BOT.aimPart = Math.random() < P.headAim ? 'head' : 'chest'; }
  const tp = BOT.aimPart === 'head' ? headOf(e, v2) : chestOf(e, v2);
  const dist = tp.distanceTo(h), radius = BOT.aimPart === 'head' ? 0.09 : 0.16;
  const moving = D.keys.size > 0;
  const err = aimToward(tp, dt, moving);
  D.deskInput.ads = true;
  const seen = BOT.seen.get(e), visibleNow = seen && gt - seen.last < 0.2;
  const onTarget = err < P.aimTol * Math.atan(radius / Math.max(dist, 0.5));
  const g = gun();
  D.deskInput.fire = false;
  if (visibleNow && onTarget && g && !g.task && D.canFire(g) && gt - (BOT.lastShot || 0) >= P.cadence) { D.deskInput.fire = true; BOT.lastShot = gt; BOT.lifeRec.shots++; }
  // Hurt and under fire: back out of his sight to recover (the game regenerates health after a few seconds).
  const hp = D.playerState.hp;
  if (hp < P.retreatHp && BOT.entry && BOT.entry.R === room()) {
    if (BOT.st !== 'recover') { setSt('recover', `breaking contact at ${Math.round(hp)} hp`); BOT.path = null; }
    return;
  }
  // Keep the standoff: close in when he is far or out of sight, hold and fight when close enough.
  if (!visibleNow || dist > P.standoff + 1.5) {
    if (!BOT.path || gt - (BOT.pathT || 0) > 1.5) { BOT.pathT = gt; const R = room(), w = e.root.getWorldPosition(v3); pathTo(R, D.rLX(R, w.x), D.rLZ(R, w.z)); }
    followPath(false, false, dt);
  } else if (dist < P.standoff - 1.5 && BOT.entry) { moveWorld(BOT.entry.x, BOT.entry.z, false); }
  else release();
}

function step(dt) {
  const R = room(), P = BOT.P, now = gt;
  if (ticks % 3 === 0 && BOT.lifeRec) look();
  // death and the new life
  if (D.playerState.dead) {
    if (BOT.lifeRec) {
      const last = BOT.lifeRec.hits[BOT.lifeRec.hits.length - 1];
      const cause = last ? `shot in the ${last.part}${last.sector >= 0 ? ' from ' + SECTOR_NAMES[last.sector] : ''} in a ${last.type} while ${last.phase}` : 'down';
      if (last && last.sector >= 0) threatAdd(last.type, last.sector, 3);
      endLife(cause);
    }
    release(); D.deskInput.fire = false; D.deskInput.ads = false; setSt('dead'); return;
  }
  if (!BOT.lifeRec) { newLife(); setSt('grab', `life ${B.life}: new tactics`); }
  { const m = R && D.roomMem(R), plan = m && m.plan;   // a room counts once, cleared in this life after it came in
    if (plan && plan.cleared && BOT.entry && BOT.entry.R === R && !BOT.entry.wasClear && !BOT.entry.counted) { BOT.entry.counted = true; BOT.lifeRec.rooms++; say(`slot ${R.slot} cleared`); } }
  const contact = pickContact();
  BOT.contact = contact;
  gunCare(contact);

  switch (BOT.st) {
    case 'grab': {   // the safe room: take the AKM if it holds nothing
      release(); D.deskInput.fire = false; D.deskInput.ads = false;
      if (gun()) { setSt('toDoor'); BOT.path = null; return; }
      if (!R || R.kind !== 'safe' || el() < 1.5) return;
      const h = head(), ps = D.props.filter((p) => p.item && p.item.kind === 'gun').sort((a, b) => (b.item.type === 'akmn') - (a.item.type === 'akmn') || a.root.position.distanceTo(h) - b.root.position.distanceTo(h));
      if (ps.length) D.itemGrab(D.deskHand, ps[0]);
      return;
    }
    case 'toDoor': {
      D.deskInput.fire = false; D.deskInput.ads = false;
      if (contact) { setSt('fight', 'contact'); return; }
      if (!BOT.path || BOT.stuck) { BOT.stuck = false; const X = exitPts(R); pathTo(R, X.inX, X.inZ); BOT.exitR = R; }
      if (followPath(R.kind === 'safe', true, dt)) { setSt('open'); BOT.pressT = -9; }
      return;
    }
    case 'open': {   // gun up while the door opens: a man behind it is fought from here
      release();
      D.deskInput.ads = true;
      if (contact) { fight(contact, dt); return; }
      const door = BOT.exitR && BOT.exitR.door, nxt = BOT.exitR && D.stream.rooms.get(BOT.exitR.slot + 1);
      if (!door) { setSt('toDoor'); BOT.path = null; return; }
      const X = exitPts(BOT.exitR); aimToward(v1.set(X.mid.x, head().y, X.mid.z), dt, false);
      if (door.mode === 'locked' || !nxt || !nxt.active) return;
      if (Math.abs(door.angle) > 0.7) { setSt('doorway'); BOT.doorX = X; BOT.pieSide = Math.random() < 0.5 ? -1 : 1; return; }
      if (now - BOT.pressT > 2.5 && Math.abs(door.angle) < 0.4) { D.doorPress(door, null, 'push'); BOT.pressT = now; }
      return;
    }
    case 'doorway': {   // door open: wait and watch, slice the pie across the opening, engage anything seen through it
      D.deskInput.ads = true;
      if (contact) { fight(contact, dt); return; }
      const X = BOT.doorX, Rx = BOT.exitR, h = head();
      const into = v3.set(X.out.x - X.mid.x, 0, X.out.z - X.mid.z).normalize();
      const slice = el() > P.doorPause ? Math.min(1, (el() - P.doorPause) / 1.2) * P.pie : 0;
      // slicing: a step sideways (across the door) at 1 m back, looking through the opening at a sweeping angle
      const side = new T.Vector3(-into.z, 0, into.x).multiplyScalar(BOT.pieSide * 0.9 * slice);
      const stand = v2.set(X.mid.x - into.x * 1.0, 0, X.mid.z - into.z * 1.0).add(side);
      moveWorld(stand.x, stand.z, false);
      aimToward(v1.set(X.out.x + into.x * 2 - side.x * 2.5, h.y, X.out.z + into.z * 2 - side.z * 2.5), dt, true);
      if (el() > P.doorPause + (P.pie > 0.1 ? 1.4 : 0)) {
        BOT.path = [X.mid, X.out]; BOT.pi = 0; BOT.prog = { t: gt, x: h.x, z: h.z };
        BOT.entryRun = Math.random() < P.entryRun; setSt('enter', null); BOT.lifeRec.phase = 'entering'; BOT.fromSlot = Rx.slot;
      }
      return;
    }
    case 'enter': {
      if (contact) { fight(contact, dt); return; }
      const done = followPath(BOT.entryRun, true, dt);
      if (R && R.slot === BOT.fromSlot + 1 && done) {
        const h = head();
        BOT.entry = { R, x: h.x, z: h.z, yaw: Math.atan2(BOT.doorX.out.x - BOT.doorX.mid.x, BOT.doorX.out.z - BOT.doorX.mid.z), wasClear: roomClear(R) };
        BOT.path = null;
        if (R.kind === 'stair') { setSt('stairs'); return; }
        // corner: move along the entry wall to the side the memory says is safer
        const ord = threatOrder(typeOf(R)), dangerRight = ord.indexOf(2) < ord.indexOf(6);
        BOT.scanOrder = ord; BOT.scanI = 0;
        if (P.corner > 0.35) {
          const ent = BOT.entry, s = dangerRight ? 1 : -1, d = 0.8 + 2.2 * P.corner;   // along the wall away from the dangerous side, facing it
          const cx = ent.x + Math.cos(ent.yaw) * d * s + Math.sin(ent.yaw) * 0.6, cz = ent.z - Math.sin(ent.yaw) * d * s + Math.cos(ent.yaw) * 0.6;
          pathTo(R, D.rLX(R, cx), D.rLZ(R, cz));
        }
        setSt('scan', `in ${typeOf(R)} (slot ${R.slot}), checking ${SECTOR_NAMES[ord[0]]} first`);
      } else if (el() > 25) { setSt('toDoor', 'could not get through the door'); BOT.path = null; }
      return;
    }
    case 'scan': {   // inside: clear the dangerous sectors first, then search
      D.deskInput.ads = true;
      if (contact) { setSt('fight'); return; }
      if (roomClear(R)) { setSt('toDoor'); BOT.path = null; return; }
      if (BOT.path) followPath(false, false, dt); else release();
      const ent = BOT.entry, per = P.scanTime / 3, s = BOT.scanOrder[Math.min(2, Math.floor(el() / per))];
      const a = ent.yaw - s * (Math.PI / 4), h = head();
      aimToward(v1.set(ent.x + Math.sin(a) * 6, h.y, ent.z + Math.cos(a) * 6), dt, !!BOT.path);
      if (el() > P.scanTime) setSt('search');
      return;
    }
    case 'search': {   // no contact: walk the room toward where men were last heard (the game's men make noise)
      if (contact) { setSt('fight'); return; }
      if (roomClear(R)) { setSt('toDoor'); BOT.path = null; return; }
      D.deskInput.ads = false; D.deskInput.fire = false;
      if (!BOT.path || BOT.stuck || gt - (BOT.pathT || 0) > 6) {
        BOT.stuck = false; BOT.pathT = gt;
        const alive = D.ENEMY.list.filter((e) => e.room === R && !e.dead && !e.surr && !e.net && !e.puppet);
        if (!alive.length) return;
        const h = head(); alive.sort((a, b) => a.root.position.distanceTo(h) - b.root.position.distanceTo(h));
        const e = alive[0], j = 2.5;   // heard, not seen: a few metres off
        const w = e.root.getWorldPosition(v3);
        pathTo(R, D.rLX(R, w.x) + (Math.random() - 0.5) * j, D.rLZ(R, w.z) + (Math.random() - 0.5) * j);
        BOT.searchRun = Math.random() < P.searchRun;
      }
      followPath(BOT.searchRun, true, dt);
      return;
    }
    case 'fight': {
      BOT.lifeRec.phase = 'fighting';
      if (contact) { fight(contact, dt); return; }
      D.deskInput.fire = false;
      if (BOT.hurtDir && gt - BOT.hurtT < 1.5) { aimToward(v1.copy(head()).addScaledVector(BOT.hurtDir, 5), dt, false); return; }   // turn to where it came from
      setSt(R && R.kind !== 'safe' && !roomClear(R) ? 'search' : 'toDoor'); BOT.path = null;
      return;
    }
    case 'recover': {   // back toward the entry door out of sight until health is back over the line
      BOT.lifeRec.phase = 'recovering';
      D.deskInput.fire = false;
      const ent = BOT.entry;
      if (contact) aimToward(chestOf(contact, v2), dt, true);
      if (ent && moveWorld(ent.x, ent.z, false)) release();
      if (D.playerState.hp > Math.min(95, BOT.P.retreatHp + 35) || el() > 20) setSt(contact ? 'fight' : 'search', 'back in');
      return;
    }
    case 'stairs': {   // the stairwell's own route (as tools/autorun.js)
      D.deskInput.ads = false;
      if (contact) { fight(contact, dt); return; }
      if (!BOT.path) {
        const S = R.stair, X = (q) => S.xp - S.side * q; let pts = null;
        if (S && S.u) {
          const zF = (-S.d / 2 + S.zF) / 2, zN = (S.zN + S.zc) / 2, zC = (S.zc + S.d / 2) / 2, sP = -S.pad / 2, sL = S.run + S.mid / 2;
          pts = [[X(sP), zC]];
          for (let l = 0; l < (S.k || 1); l++) pts.push(...(S.up ? [[X(sP), zF], [X(sL), zF], [X(sL), zN], [X(sP), zN]] : [[X(sP), zN], [X(sL), zN], [X(sL), zF], [X(sP), zF]]));
          pts.push([X(sP), zC], [R.exitX, zC]);
        } else if (S) {
          const zL = S.zs * S.uLo, zH = -zL, sP = -S.pad / 2, sL = S.run + S.mid / 2, E = D.exitLeaf(R);
          pts = [[X(sP), zL], [X(sL), zL], [X(sL), zH], [X(sP), zH], [E.x, E.z - Math.sign(E.z) * 0.9]];
        }
        if (!pts) { setSt('toDoor'); return; }
        BOT.path = pts.map((q) => new T.Vector3(D.rWX(R, q[0]), 0, D.rWZ(R, q[1]))); BOT.pi = 0; BOT.prog = { t: gt, x: head().x, z: head().z };
      }
      if (followPath(false, true, dt)) { BOT.exitR = R; setSt('open'); BOT.pressT = -9; }
      return;
    }
    case 'dead': return;
  }
}
function roomClear(R) { const m = R && D.roomMem(R), plan = m && m.plan; return !plan || plan.cleared; }

// ------------------------------------------------------------------------------------------------- overlay
let hud = null, hudDirty = true, hudT = 0;
function hudBuild() {
  hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;right:8px;top:8px;z-index:99999;width:300px;max-height:calc(100vh - 16px);overflow:auto;padding:8px 10px;background:rgba(10,12,14,.72);color:#dfe4e8;font:12px/1.35 ui-monospace,Menlo,Consolas,monospace;border-radius:6px;pointer-events:auto;user-select:none';
  hud.innerHTML = '<div id="lbTop"></div><canvas id="lbSpark" width="310" height="44" style="display:block;margin:6px 0"></canvas><div id="lbBody"></div>' +
    '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px"><button id="lbPause">Pause bot</button><button id="lbView"></button><button id="lbMin">Less</button><button id="lbReset">Reset brain</button><button id="lbEReset">Reset enemies</button><button id="lbExport">Export brain</button></div>' +
    '<div id="lbQa" style="margin-top:6px;color:#f0c48a"></div><div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:6px"><button id="lbCopy">Copy QA report</button><button id="lbDl">Download QA</button><button id="lbClr">Clear QA</button></div>';
  document.body.appendChild(hud);
  hud.querySelector('#lbPause').onclick = () => BOT.setOn(!BOT.on, true);
  hud.querySelector('#lbView').onclick = () => { D.autoRunView(); hudDirty = true; };
  hud.querySelector('#lbMin').onclick = (ev) => { const m = hud.dataset.min !== '1'; hud.dataset.min = m ? '1' : '0'; ev.target.textContent = m ? 'More' : 'Less';
    for (const id of ['#lbSpark', '#lbBody']) hud.querySelector(id).style.display = m ? 'none' : ''; };
  hud.querySelector('#lbReset').onclick = () => { if (!confirm('Forget everything the bot has learned?')) return; B = freshBrain(); saveBrain(); BOT.lifeRec = null; hudDirty = true; };
  hud.querySelector('#lbEReset').onclick = () => { if (confirm('Forget what the enemies have learned?')) { D.elearnReset(); hudDirty = true; } };
  const dl = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  hud.querySelector('#lbExport').onclick = () => dl('cqc-learnbot-brain.json', JSON.stringify(B), 'application/json');
  hud.querySelector('#lbCopy').onclick = (ev) => { QA.save(); const r = QA.report();
    (navigator.clipboard ? navigator.clipboard.writeText(r) : Promise.reject()).then(() => { ev.target.textContent = 'Copied'; }, () => dl('cqc-qa-report.md', r, 'text/markdown'))
      .finally(() => setTimeout(() => { ev.target.textContent = 'Copy QA report'; }, 1500)); };
  hud.querySelector('#lbDl').onclick = () => { QA.save(); const day = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'); dl(`cqc-qa-${day}.md`, QA.report(), 'text/markdown'); dl(`cqc-qa-${day}.json`, QA.json(), 'application/json'); };
  hud.querySelector('#lbClr').onclick = () => { if (confirm('Clear the QA report?')) { QA.clear(); hudDirty = true; } };
  for (const b of hud.querySelectorAll('button')) b.style.cssText = 'font:11px system-ui;padding:3px 6px;background:#2a3036;color:#dfe4e8;border:1px solid #444;border-radius:4px;cursor:pointer';
  hud.dataset.min = '1'; hud.querySelector('#lbMin').textContent = 'More';   // starts small, top right: the view (and your body in 3rd person, left of centre) stays clear
  for (const id of ['#lbSpark', '#lbBody']) hud.querySelector(id).style.display = 'none';
}
// The enemies learn too (index.html ELEARN): each role's doctrine, shown under the bot's own.
function enemyHtml() {
  const T = D.elearnText ? D.elearnText() : [];
  return T.length ? `<div style="margin:4px 0 2px;color:#f99">enemy doctrine (learned)</div><div style="font-size:10.5px;color:#cbb">${T.map((t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join('<br>')}</div>` : '';
}
function hudDraw() {
  if (!hud) hudBuild();
  if (BOT.on) for (const id of ['hud', 'hint']) { const el = document.getElementById(id); if (el && !el.classList.contains('hidden')) el.classList.add('hidden'); }
  const L = BOT.lifeRec, P = BOT.P || {};
  const kills = L ? D.loop.run.kills - L.kills0 : 0;
  hud.querySelector('#lbPause').textContent = BOT.on ? 'Pause bot' : 'Resume bot';
  hud.querySelector('#lbView').textContent = 'View: ' + (D.BCAM.view === '3p' ? '3rd person' : '1st person') + ' (`)';
  hud.querySelector('#lbTop').innerHTML = `<b>LEARNING BOT</b> ${BOT.on ? '' : '(paused)'}<br>life ${B.life} · this life ${L ? L.rooms : 0} rooms, ${kills} kills · hp ${Math.round(D.playerState.hp)}<br>` +
    `doing: ${BOT.st}${BOT.contact ? ' (contact)' : ''} · best: life ${B.best ? B.best.n + ', ' + B.best.rooms + ' rooms, ' + B.best.kills + ' kills' : '-'}`;
  const deaths = B.lives.slice(-3).reverse().map((l) => `<div style="color:#e0a0a0">✝ ${l.n}: ${l.cause} (${l.rooms}r ${l.kills}k)</div>`).join('');
  const bars = PARAMS.map((p, i) => { const m = B.mu[i], s = B.sigma[i];
    const val = real(i, m), u = p[2] - p[1] >= 10 ? Math.round(val) : val.toFixed(2);
    return `<div title="${p[4]}" style="display:flex;align-items:center;gap:6px"><span style="width:72px">${p[0]}</span><span style="flex:1;height:7px;background:#333;position:relative;border-radius:3px">` +
      `<span style="position:absolute;left:${Math.max(0, m - s) * 100}%;width:${Math.min(1, 2 * s) * 100}%;top:0;bottom:0;background:#3c5568;border-radius:3px"></span>` +
      `<span style="position:absolute;left:calc(${m * 100}% - 1px);width:3px;top:-1px;bottom:-1px;background:#9fd3ff"></span></span><span style="width:34px;text-align:right">${u}</span></div>`; }).join('');
  { const I = Object.values(QA.data.issues), by = {}; for (const i of I) by[i.kind] = (by[i.kind] || 0) + i.n;
    hud.querySelector('#lbQa').textContent = I.length ? 'QA: ' + Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · ') + ` (${I.length} kinds)` : 'QA: nothing found yet'; }
  hud.querySelector('#lbBody').innerHTML = deaths + `<div style="margin:4px 0 2px;color:#9fb">learned tactics (line = mean, band = spread)</div>` + bars +
    `<div style="margin-top:4px;color:#aab">${BOT.log.slice(-3).join('<br>')}</div>` + enemyHtml();
  const c = hud.querySelector('#lbSpark'), x = c.getContext('2d'), Ls = B.lives.slice(-60);
  x.clearRect(0, 0, c.width, c.height); x.fillStyle = '#1b1f23'; x.fillRect(0, 0, c.width, c.height);
  if (Ls.length) {
    const mx = Math.max(3, ...Ls.map((l) => l.F)), w = c.width / Math.max(Ls.length, 20);
    Ls.forEach((l, i) => { const hgt = (l.F / mx) * (c.height - 4); x.fillStyle = '#5fa8d8'; x.fillRect(i * w + 1, c.height - hgt - 2, Math.max(1, w - 2), hgt); });
    let avg = 0; x.strokeStyle = '#ffd36a'; x.beginPath();   // running average of the last 5 lives
    Ls.forEach((l, i) => { const win = Ls.slice(Math.max(0, i - 4), i + 1); avg = win.reduce((s, q) => s + q.F, 0) / win.length; const y = c.height - 2 - (avg / mx) * (c.height - 4); if (i) x.lineTo(i * w + w / 2, y); else x.moveTo(w / 2, y); });
    x.stroke(); x.fillStyle = '#aab'; x.fillText('score per life (3 per room + kills), yellow = average of 5', 4, 10);
  }
  hudDirty = false;
}

// ------------------------------------------------------------------------------------------------- start
// Called from the top of the game's frame (tickSafe) with its time, so the inputs are set before the frame reads them.
window.__cqcBotTick = (t) => {
  const dt = lastT ? Math.min((t - lastT) / 1000, 0.1) : 0; lastT = t; gt += dt; ticks++;
  if (BOT.on && dt > 0 && D.isStarted()) {
    try { step(dt); } catch (e) { say('bot error: ' + e.message); console.error('[learnbot]', e); }
    if (el() > 60 && !/^(dead|fight)$/.test(BOT.st)) { QA.note('stuck', `over 60 s in state ${BOT.st}`, { secs: el() }); stT = gt; BOT.path = null; BOT.stuck = true; }
    QA.tick(dt);
  }
  if (!hudOff && (hudDirty || gt - hudT > 0.5)) { hudT = gt; hudDraw(); }
};
// Starting and stopping (the emote wheel's Auto run, ?bot, the overlay's Pause). The bot is a player: never god mode or
// unlimited ammo while it runs (yours come back when it stops). Practice mode cannot kill it, so it cannot learn there.
let modWas = null, hudOff = true;
QA.setWhere(() => { const R = room(); return { room: typeOf(R), slot: R ? R.slot : null, st: BOT.st, hp: Math.round(D.playerState.hp), life: B.life }; });
BOT.stats = () => {   // the headset panel (index.html VRW)
  const L = BOT.lifeRec, I = Object.values(QA.data.issues), by = {}; for (const i of I) by[i.kind] = (by[i.kind] || 0) + i.n;
  const d = B.lives[B.lives.length - 1];
  return { life: B.life, rooms: L ? L.rooms : 0, kills: L ? D.loop.run.kills - L.kills0 : 0, hp: Math.round(D.playerState.hp), st: BOT.st + (BOT.contact ? ' (contact)' : ''),
    best: B.best ? `life ${B.best.n}: ${B.best.rooms} rooms, ${B.best.kills} kills` : '-', last: d ? d.cause : '', qa: I.length ? Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · ') : 'nothing yet',
    en: D.elearnText ? D.elearnText().map((t) => t.split(' |')[0]).join(' · ') : '' };
};
BOT.setOn = (v, keepHud = false) => {
  v = !!v; if (v === BOT.on) { if (hud) hud.style.display = v || keepHud ? '' : 'none'; return; }
  BOT.on = v; hudDirty = true;
  if (v) {
    modWas = { god: D.MOD.god, ammo: D.MOD.ammo }; D.MOD.god = false; D.MOD.ammo = false;
    if (D.isStarted() && D.MENU.mode === 'practice') say('practice mode: it cannot die here, so it cannot learn');
    if (!BOT.lifeRec) setSt('start');
    hudOff = false;
    for (const id of ['hud', 'hint']) { const el = document.getElementById(id); if (el) el.classList.add('hidden'); }   // the controls help panel stayed over the view (the bot never clicks it away)
  } else {
    release(); D.deskInput.fire = false; D.deskInput.ads = false;
    if (modWas) { D.MOD.god = modWas.god; D.MOD.ammo = modWas.ammo; modWas = null; }
    hudOff = !keepHud;
  }
  if (hud) hud.style.display = hudOff ? 'none' : '';
};
addEventListener('keydown', (e) => { if (e.code === 'Backquote' && !e.repeat && BOT.on) { D.autoRunView(); hudDirty = true; } });
// ?bot: a single-player game on the computer, as a player would start one from the title (not practice).
if (/[?&]bot\b/.test(location.search)) (async () => {
  if (D.MENU.mode === 'practice') { D.MENU.mode = 'standard'; D.MENU.modeNext = 'standard'; }
  const wait = (f) => new Promise((res) => { const t = setInterval(() => { if (f()) { clearInterval(t); res(); } }, 300); });
  await wait(() => D.isReady && D.isReady());
  if (!D.isStarted()) {
    const pc = document.getElementById('playPC'); if (pc && pc.offsetParent) pc.click();
    await new Promise((r) => setTimeout(r, 500));
    const solo = document.querySelector('[data-play="solo"]'); if (solo && solo.offsetParent) solo.click();
  }
})();
export default BOT;
