// Cendrevoir: petanque on the court of Place du Petrin. Six steel boules (75 mm, 720 g: three bright, three burnished dark) and a
// red-painted boxwood jack (30 mm, 15 g) stand in a rack at the throwing end. E takes them: step into the scratched circle and throw the jack
// (6 to 10 m), then the boules, bright against dark: whoever is not nearest plays, as the rules have it. They fly, bite into the
// grit, roll with real weight and click each other aside. When all six lie, a tape is laid from the jack to the best one and
// the end is counted; first to 13. Alone, both colours are yours; your best boule is kept. No sound, nobody but you.
import { bakeParts } from './melt.mjs';
import { FENCE_GROUP } from './bodies.mjs';
import { count, whoPlays, MARKS } from './petanque-rules.mjs';
export { count, whoPlays };
const RB = 0.0375, RJ = 0.015, COL = ['Bright', 'Dark'];
export function makePetanque(THREE, o) {
  const { RAPIER, world, ground, scene, P, PL, BODIES, WEATHER, say, touch, renderer, XR, camera } = o, f = (P.FEATURES ?? []).find(q => q.kind === 'boules'); if (!f) return null;
  const gy = P.terrainY(f.x, f.z) + 0.006, x0 = f.x - f.w / 2, x1 = f.x + f.w / 2, z0 = f.z - f.d / 2, z1 = f.z + f.d / 2, CX = x0 + 1.0, CZ = f.z + 0.2, xr = () => renderer.xr.isPresenting;
  const S = { on: false, turn: 0, left: [3, 3], jack: null, B: [], score: [0, 0], best: null, wait: 0, state: 'idle', end: 0, t: 0, ends: 0 };
  // the boards round the bed and the bed itself, for the boules only
  { const wall = (cx, cz, hx, hz, h = 0.0625) => world.createCollider(RAPIER.ColliderDesc.cuboid(hx, h, hz).setTranslation(cx, gy + h - 0.006, cz).setFriction(0.6).setRestitution(0.3).setCollisionGroups(FENCE_GROUP), ground);
    wall(f.x, z0, f.w / 2, 0.03); wall(f.x, z1, f.w / 2, 0.03); wall(x0, f.z, 0.03, f.d / 2); wall(x1, f.z, 0.03, f.d / 2); world.createCollider(RAPIER.ColliderDesc.cuboid(f.w / 2, 0.1, f.d / 2).setTranslation(f.x, gy - 0.1, f.z).setFriction(0.85).setRestitution(0.16).setCollisionGroups(FENCE_GROUP), ground); }
  // ------------------------------------------------ the balls: a groove pattern on each pair, scuffed steel
  const tex = (base, line, sc) => { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 64, 32); for (let i = 0; i < 240; i++) { const h = Math.sin(i * 91.7) * 4375.5, k = Math.sin(i * 37.3) * 7351.1; g.fillStyle = `rgba(${sc},${0.12 + 0.2 * (h - Math.floor(h))})`; g.fillRect((h - Math.floor(h)) * 64, (k - Math.floor(k)) * 32, 1 + (i % 3), 1); } g.fillStyle = line; for (const y of [9, 12, 19, 22]) g.fillRect(0, y, 64, 1); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t; };
  const mats = [new THREE.MeshPhongMaterial({ map: tex('#a3a5a4', '#5c5f61', '60,60,60'), shininess: 55, emissive: 0x0d0d0e, specular: 0x8a8c8e }), new THREE.MeshPhongMaterial({ map: tex('#3b3a3c', '#8a8a8c', '150,140,130'), shininess: 40, emissive: 0x0a0a0b, specular: 0x5a5a5e })], jackM = new THREE.MeshLambertMaterial({ color: 0xa9532f }), geo = new THREE.SphereGeometry(RB, 16, 12), jgeo = new THREE.SphereGeometry(RJ, 10, 8);
  // the rack: a wooden tray on two legs by the circle, a round hole for each, a cup for the jack; the tally on a small slate over it
  const RX = x0 - 0.42, RZ = CZ - 1.15, RY = gy + 0.62, rack = new THREE.Group(); rack.position.set(RX, gy, RZ); scene.add(rack); const wood = new THREE.MeshLambertMaterial({ color: 0x75583a }), dark = new THREE.MeshLambertMaterial({ color: 0x2c241b }), box = (w, h, d, x, y, z, m = wood) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; rack.add(q); return q; };
  box(0.2, 0.025, 0.84, 0, 0.6, 0); box(0.022, 0.05, 0.84, 0.1, 0.62, 0); box(0.022, 0.05, 0.84, -0.1, 0.62, 0); for (const z of [-0.41, 0.41]) { box(0.2, 0.05, 0.022, 0, 0.62, z); box(0.05, 0.6, 0.05, 0, 0.3, z * 0.86); box(0.26, 0.03, 0.06, 0, 0.015, z * 0.86); } box(0.02, 0.025, 0.7, 0, 0.2, 0);
  const slotZ = i => -0.33 + i * 0.105, spot = i => new THREE.Vector3(RX, RY + RB - 0.008, RZ + slotZ(i)); for (let i = 0; i < 7; i++) { const h = new THREE.Mesh(new THREE.CircleGeometry(i < 6 ? 0.03 : 0.013, 12).rotateX(-Math.PI / 2), dark); h.position.set(0, 0.6135, slotZ(i)); rack.add(h); }
  for (const z of [-0.36, 0.36]) box(0.03, 0.62, 0.03, -0.1, 0.92, z); const cv = document.createElement('canvas'); cv.width = 160; cv.height = 96; const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace; const slate = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.42, 0.7), [new THREE.MeshLambertMaterial({ map: st }), wood, wood, wood, wood, wood]); slate.position.set(-0.1, 1.04, 0); slate.castShadow = true; rack.add(slate); bakeParts(THREE, [rack]);
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.13, 0.63, 0.43).setTranslation(RX, gy + 0.63, RZ).setCollisionGroups(0x0002ffff), ground);
  function tally() { const g = cv.getContext('2d'); g.fillStyle = '#6b5136'; g.fillRect(0, 0, 160, 96); g.fillStyle = '#23282a'; g.fillRect(5, 5, 150, 86); g.fillStyle = '#dcd9cc'; g.textAlign = 'left'; g.font = 'bold 15px Georgia, serif'; g.fillText('Pétanque', 12, 24); g.font = '13px Georgia, serif'; g.fillText('Claires', 12, 45); g.fillText('Foncées', 12, 66);
    for (const k of [0, 1]) MARKS(S.score[k]).forEach(([a, b, c, d]) => { g.strokeStyle = '#dcd9cc'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(66 + a, 45 + k * 21 + b); g.lineTo(66 + c, 45 + k * 21 + d); g.stroke(); }); g.font = 'italic 11px Georgia, serif'; g.fillStyle = '#b9b7a8'; g.fillText(S.best ? `Record : ${(S.best * 100).toFixed(1).replace('.', ',')} cm` : 'Prenez les boules !', 12, 84); st.needsUpdate = true; }
  const balls = Array.from({ length: 6 }, (_, i) => { const m = new THREE.Mesh(geo, mats[i < 3 ? 0 : 1]); m.position.copy(spot(i)); m.rotation.set(i * 1.3, i * 0.7, i); m.receiveShadow = true; scene.add(m); return { m, i, team: i < 3 ? 0 : 1, b: null, p: null }; }), jack = { m: new THREE.Mesh(jgeo, jackM), b: null, p: null, team: -1 }; jack.m.position.copy(spot(6)).setY(RY + RJ - 0.006); scene.add(jack.m);
  // the one you are about to throw: at the lower right, or in the controller
  const held = new THREE.Mesh(geo, mats[0]); held.visible = false; held.userData.goods = 1; scene.add(held);
  const tapeM = new THREE.MeshBasicMaterial({ color: 0xd8b83a, fog: false }), tape = new THREE.Mesh(new THREE.BoxGeometry(1, 0.0008, 0.013), tapeM); tape.visible = false; scene.add(tape);
  const roll = (x, z) => x > x0 && x < x1 && z > z0 && z < z1 ? 0.095 + 0.05 * (WEATHER?.W.wet ?? 0) : 0.028;                                           // grit holds a boule; the setts do not
  const physB = { fr: 0.55, re: 0.8, reMul: true, mass: 0.72, r: RB, float: 3.3, rollAt: roll, keep: true, firm: true }, physJ = { fr: 0.5, re: 0.75, reMul: true, mass: 0.015, r: RJ, float: 0.9, rollAt: (x, z) => roll(x, z) * 1.7, keep: true, firm: true };
  const inCircle = () => Math.hypot(PL.pos.x - CX, PL.pos.z - CZ) < 0.75 && Math.abs(PL.pos.y - gy) < 0.4, near = () => Math.hypot(PL.pos.x - RX - 0.3, PL.pos.z - RZ) < 1.15 && Math.abs(PL.pos.y - gy) < 0.5, V = new THREE.Vector3(), Q = new THREE.Quaternion(), D = new THREE.Vector3();
  const nextBall = () => balls.find(b => b.team === S.turn && !b.b && !b.p), dist = b => Math.hypot(b.m.position.x - jack.m.position.x, b.m.position.z - jack.m.position.z), out = q => { const p = q.m.position; return p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1 || p.y > gy + 0.3; };
  function rackAll() { for (const q of [...balls, jack]) { if (q.b) BODIES.kill(q.b); q.b = q.p = null; } balls.forEach(b => { b.m.position.copy(spot(b.i)); b.dead = false; }); jack.m.position.copy(spot(6)).setY(RY + RJ - 0.006); tape.visible = false; S.left = [3, 3]; }
  function start() { rackAll(); S.on = true; S.state = 'jack'; S.end = 0; say(inCircle() ? how('jack') : 'Boules in hand: step into the circle'); }
  function stop(quiet) { rackAll(); S.on = false; S.state = 'idle'; held.visible = false; if (!quiet) say('Boules back in the rack'); }
  const how = w => (w === 'jack' ? 'The jack first, 6 to 10 m' : `${COL[S.turn]} to play, ${S.left[S.turn]} left`) + (xr() ? ' (squeeze, swing and let go)' : touch ? ' (hold THROW)' : ' (hold the button, let go)');
  // E: at the rack takes the boules or puts them back; at the end of an end: the next one
  function use() {
    if (S.on && S.state === 'done' && (near() || inCircle() || onCourt())) { if (Math.max(...S.score) >= 13) S.score = [0, 0]; tally(); start(); return true; }
    if (!near()) return false; if (S.on) stop(); else if (o.snow?.(f.x, f.z) > 0.02) say('Snow on the court: no boules until it has melted'); else start(); return true; }
  const onCourt = () => PL.pos.x > x0 - 1 && PL.pos.x < x1 + 1 && PL.pos.z > z0 - 1 && PL.pos.z < z1 + 1;
  const tool = { ramp: 1.9, max: 8.4, lift: 0.5, ready() { tool.max = S.state === 'jack' ? 8.4 : 9.2; return S.on && (S.state === 'jack' || S.state === 'play') && inCircle() ? tool : null; }, from(v) { held.getWorldPosition(v); return v; }, tap() { say(how(S.state)); },
    release(from, v) {
      if (!tool.ready()) return; const jk = S.state === 'jack', q = jk ? jack : nextBall(); if (!q) return; q.m.position.copy(from); const sp = v.length(), back = jk ? 2 : 5;                   // a little backspin, out of the back of the hand
      q.b = BODIES.spawn({ ...(jk ? physJ : physB), col: RAPIER.ColliderDesc.ball(jk ? RJ : RB), pos: from.clone(), v: { x: v.x, y: v.y, z: v.z }, w: { x: -v.z / sp * back, y: 0, z: v.x / sp * back }, show: (t, r) => { q.m.position.set(t.x, t.y, t.z); q.m.quaternion.set(r.x, r.y, r.z, r.w); }, lost: b => { BODIES.kill(b); q.b = null; q.dead = true; q.m.position.set(0, -50, 0); } });
      if (!q.b) return; if (!jk) S.left[S.turn]--; S.state = jk ? 'jackroll' : 'roll'; S.t = 0; held.visible = false; } };
  const still = () => [...balls, jack].every(q => !q.b || q.b.still > 0.35 || q.b.rb.isSleeping());
  function after() {                                       // everything lies still
    seen = 2;
    if (S.state === 'jackroll') { const d = jack.m.position.x - CX, l = Math.hypot(d, jack.m.position.z - CZ); const o_ = jack.dead || out(jack); S.far = l; if (o_ || l < 5.5 || l > 10.6) { if (jack.b) BODIES.kill(jack.b); jack.b = null; jack.dead = false; jack.m.position.copy(spot(6)).setY(RY + RJ - 0.006); S.state = 'jack'; seen = 2; say(l > 10.6 ? 'Too far: the jack again' : o_ ? 'Out of the court: the jack again' : `Too short (${l.toFixed(1)} m): the jack again`); return; } S.turn = S.lead ?? 0; S.state = 'play'; say(`Jack at ${l.toFixed(1)} m. ${how('play')}`); return; }
    for (const b of balls) if (b.b && !b.dead && out(b)) { b.dead = true; say('Out of the court'); }
    if (out(jack)) { S.state = 'done'; S.end = 0; say('The jack is out: a dead end (E: again)'); return; }
    const L = balls.filter(b => (b.b || b.p) && !b.dead).map(b => ({ team: b.team, d: Math.max(0, dist(b) - RB - RJ) })), c = count(L); for (const q of L) if (!S.best || q.d < S.best) { S.best = q.d; S.rec = true; }
    if (S.left[0] + S.left[1] === 0) { S.state = 'done'; S.end = c.points; S.lead = c.team; if (c.points) S.score[c.team] += c.points; const win = Math.max(...S.score) >= 13; measure(c); tally(); say(!c.points ? 'Nobody scores (E: next end)' : `${COL[c.team]}: ${c.points} point${c.points > 1 ? 's' : ''}, ${cm(c.d)} from the jack · ${S.score[0]} : ${S.score[1]}` + (win ? ` · ${COL[c.team]} win the game (E: a new one)` : ' (E: next end)')); o.saved?.(); return; }
    S.turn = whoPlays(L, S.left, S.turn); S.state = 'play'; measure(c); say(`${L.length ? `${COL[c.team]} hold, ${cm(c.d)}` : ''}${L.length ? '. ' : ''}${how('play')}`); }
  let seen = 0;
  const cm = d => d < 1 ? `${(d * 100).toFixed(1)} cm` : `${d.toFixed(2)} m`;
  function measure(c) { const b = balls.filter(q => q.team === c.team && (q.b || q.p) && !q.dead).sort((a, b2) => dist(a) - dist(b2))[0]; if (!b) { tape.visible = false; return; } const a = jack.m.position, e = b.m.position, dx = e.x - a.x, dz = e.z - a.z, l = Math.hypot(dx, dz) || 1, L = Math.max(0.005, l - RB * 0.7 - RJ * 0.7); tape.position.set(a.x + dx / l * (RJ * 0.7 + L / 2), gy + 0.008, a.z + dz / l * (RJ * 0.7 + L / 2)); tape.rotation.y = -Math.atan2(dz, dx); tape.scale.x = L; tape.visible = true; }
  function update(dt) {
    const l = Math.hypot(PL.pos.x - f.x, PL.pos.z - f.z); if (S.on && l > 26) { stop(true); return; } if (!S.on && l > 12) return;
    if (S.on && (S.state === 'jackroll' || S.state === 'roll')) { S.t += dt; tape.visible = false; if (S.t > 0.5 && (still() || S.t > 14)) after(); }
    const r = tool.ready() && !o.holding?.(); held.visible = !!r; if (r) { const jk = S.state === 'jack'; held.geometry = jk ? jgeo : geo; held.material = jk ? jackM : mats[S.turn]; const c = xr() ? XR.ctrl.find(q => q.userData.hand === 'right') ?? camera : camera; c.updateWorldMatrix(true, false); if (c === camera) { const a = camera.aspect; V.set(a > 1 ? 0.2 : 0.1, -0.2, -0.5); } else V.set(0, -0.01, -0.06); held.position.copy(V.applyMatrix4(c.matrixWorld)); held.quaternion.setFromRotationMatrix(c.matrixWorld); const q = jk ? jack : nextBall(); if (q) q.m.visible = false; }
    for (const q of [...balls, jack]) if (q.b || !r || (S.state === 'jack' ? q !== jack : q !== nextBall())) q.m.visible = true;
    const n = S.on && inCircle() ? S.state === 'roll' || S.state === 'jackroll' ? seen : 2 : near() ? 1 : 0; if (n && n !== seen) say(S.on ? S.state === 'done' ? 'Next end (E: play)' : n === 1 ? 'Boules (E: put them back)' : how(S.state) : 'Boules (E: play)'); seen = n; }
  function save() { return { v: 1, best: S.best, score: S.score }; } function load(s) { if (s && s.v === 1) { if (s.best > 0) S.best = s.best; if (Array.isArray(s.score) && s.score.length === 2 && s.score.every(v => v >= 0 && v < 13)) S.score = s.score.map(v => v | 0); } tally(); }
  tally(); const touchB = () => tool.ready() ? [['', null], ['', null], ['', null], ['THROW', () => o.throwing()?.down(true), () => o.throwing()?.up()]] : null;
  return { S, tool, use, update, balls, jack, save, load, near, inCircle, touch: touchB, rack, start, stop, CX, CZ, x0, x1, gy };
}
