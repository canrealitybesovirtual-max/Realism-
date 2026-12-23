// Cendrevoir: a hire cruiser passing through (a 9.3 m canal holiday boat, short enough for the town lock). By day only
// (09:00 to 18:30, when the locks work): it comes in through the west water gate (the portcullis lifts for it and drops
// behind it), crosses the town at canal speed, waits in the upper pool while the lock keeper sets the lock, goes down
// in the chamber and out by the east water gate; a while later it comes back up the other way. It slows to a walking
// pace in the lock and near moored boats, stops for your rowboat if you are in its way, bobs, and pushes a small bow
// wave. The two portcullises are drawn here (a lattice of square iron bars; their colliders stay in build.mjs).
import { buildBoat } from './boats.mjs';

import { WATER } from './watersim.mjs';
export function makeCruiser(THREE, scene, P, BOATS, LOCK, ROW) {
  const C = P.CANAL, W = C.water, B = { id: 'cruiser', kind: 'cruiser', len: 9.3, beam: 3.0, dir: 1 };
  const geo = buildBoat(THREE, B), hl = B.len / 2;
  const mat = BOATS.list[0]?.g.children[0]?.material ?? new THREE.MeshLambertMaterial({ vertexColors: true });
  const glassM = new THREE.MeshPhongMaterial({ color: 0x1d2a30, specular: 0x8899a0, shininess: 80 });
  const g = new THREE.Group(); g.rotation.order = 'YXZ';
  const hull = new THREE.Mesh(geo.hull, mat); hull.castShadow = true; hull.receiveShadow = true; g.add(hull);
  if (geo.glass) g.add(new THREE.Mesh(geo.glass, glassM));
  // the bow wave: two ripple strips in a V from the stem, scaled by speed
  const wcv = document.createElement('canvas'); wcv.width = 64; wcv.height = 16; const wg = wcv.getContext('2d');
  for (let x = 0; x < 64; x++) for (let y = 0; y < 16; y++) { const a = Math.max(0, Math.sin(x * 0.55) * 0.5 + 0.5) * Math.exp(-Math.abs(y - 8) / 3) * (1 - x / 70); wg.fillStyle = `rgba(235,240,240,${a * 0.75})`; wg.fillRect(x, y, 1, 1); }
  const wtex = new THREE.CanvasTexture(wcv); wtex.colorSpace = THREE.SRGBColorSpace;
  const wm = new THREE.MeshBasicMaterial({ map: wtex, transparent: true, depthWrite: false, opacity: 0 });
  const wave = new THREE.Group(); g.add(wave);
  for (const sd of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.7).rotateX(-Math.PI / 2).translate(-3, 0.02, 0), wm); m.position.set(hl - 0.3, 0, 0); m.rotation.y = sd * 0.42; wave.add(m); }
  scene.add(g); g.visible = false;
  const boat = { B, g, lines: [], x: -140, z: -0.15, yaw: 0, len: B.len, beam: B.beam, F: geo.F, free: true, ph: 1.3, ensign: geo.ensign };
  BOATS.list.push(boat);
  // the portcullises: square bars up to the arch, cross bars; they rise straight up into the masonry
  const ys = C.yWater + 1.3, yc0 = -0.4, rise = yc0 - ys, R = (W * W + rise * rise) / (2 * rise), cy = yc0 - R;
  const yA = z => cy + Math.sqrt(Math.max(0, R * R - z * z)), iron = new THREE.MeshLambertMaterial({ color: 0x2a2826 });
  const parts = [];
  for (let z = -W + 0.15; z < W - 0.1; z += 0.3) { const h = yA(z) - C.yBed; parts.push(new THREE.BoxGeometry(0.06, h, 0.06).translate(0, C.yBed + h / 2, z)); }
  for (let y = C.yWater + 0.5; y < yc0 - 0.3; y += 0.7) { const zz = Math.sqrt(Math.max(0, R * R - (y - cy) ** 2)); parts.push(new THREE.BoxGeometry(0.08, 0.08, 2 * zz).translate(0, y, 0)); }
  const pos = [], nor = [];
  for (const p of parts) { const n = p.toNonIndexed(); pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const gates = C.gates.map(([a, b]) => { const m = new THREE.Mesh(pg, iron); m.position.x = (a + b) / 2; m.castShadow = true; scene.add(m); return { m, x: (a + b) / 2, lift: 0, want: 0 }; });
  const LIFT = 5.3;                                           // the bottom bars clear a cabin roof in the upper pool
  const LK = C.lock, vd = LOCK.vd, HI = C.yWater, LO = C.yWaterLow;
  // the route: 'down' from the west (-140) to the east (+140), 'up' back; the stop points in the lock
  const ST = { mode: 'wait', dir: 1, t: 40, v: 0, leg: 0, go: false };
  const waitUp = LK.x0 - vd - hl - 2, inDown = LK.x0 + hl + 0.85, waitLow = LK.x1 + hl + 6.4, inUp = LK.x1 - vd - hl - 0.85;
  const westOut = C.gates[0][0] - hl - 3, eastOut = C.gates[1][1] + hl + 3;
  // legs: [target x, max speed, condition to start, what to do on arrival]
  function legs(dir) {
    return dir > 0 ? [
      { x: waitUp, v: 1.5, go: () => true },
      { x: inDown, v: 0.6, go: () => LOCK.S.gate.up > 0.98 && Math.abs(LOCK.S.level - HI) < 0.02, lock: true },
      { x: eastOut, v: 1.2, go: () => LOCK.S.gate.low > 0.98 && Math.abs(LOCK.S.level - LO) < 0.02, lock: true },
    ] : [
      { x: waitLow, v: 1.2, go: () => true },
      { x: inUp, v: 0.6, go: () => LOCK.S.gate.low > 0.98 && Math.abs(LOCK.S.level - LO) < 0.02, lock: true },
      { x: westOut, v: 1.5, go: () => LOCK.S.gate.up > 0.98 && Math.abs(LOCK.S.level - HI) < 0.02, lock: true },
    ];
  }
  const lockBusy = () => ROW?.R?.on && ROW.boat && ROW.boat.x > LK.x0 - 22 && ROW.boat.x < LK.x1 + 10;   // you are using the lock
  let t = 0;
  let FAR = false;                                           // you are out by the canal: it comes from and goes well past the walls
  function update(dt, minute, far = false, cruising = true) {   // cruising: the hire season, April to October
    FAR = far;
    t += dt; const day = cruising && minute >= 540 && minute <= 1110; if (!cruising && ST.mode !== 'wait') { ST.mode = 'wait'; ST.t = 0; boat.x = ST.dir * -140; LOCK.S.came = 0; }
    // portcullises: lift when the boat is within 30 m of a gate and heading for it, drop once it is 4 m past
    for (const G of gates) {
      const d = boat.x - G.x, lockBetween = (boat.x < LK.x1 && G.x > LK.x1) || (boat.x > LK.x0 && G.x < LK.x0);
      const near = g.visible && Math.abs(d) < 30 && (Math.abs(d) < hl + 4 || (Math.sign(-d) === ST.dir && (!lockBetween || (ST.leg === 2 && ST.go))));
      G.want = near ? 1 : 0; G.lift += Math.sign(G.want - G.lift) * Math.min(Math.abs(G.want - G.lift), dt / 14);
      G.m.position.y = LIFT * G.lift * G.lift * (3 - 2 * G.lift);
    }
    if (ST.mode === 'wait') {                                 // out of town: wait, then come in from the side it left by
      g.visible = false; ST.t -= dt;
      if (ST.t <= 0 && day) { ST.mode = 'run'; ST.leg = 0; ST.v = 0; ST.go = false; boat.x = (ST.dir > 0 ? -1 : 1) * (FAR ? 395 : 140); boat.yaw = ST.dir > 0 ? 0 : Math.PI; g.visible = true; }
      return;
    }
    const L = legs(ST.dir)[ST.leg], gate = ST.dir > 0 ? gates[0] : gates[1];
    // may it move? a gate it must pass under is not yet up; the lock is not set; your rowboat is in the way
    let vmax = L.v;
    const ahead = boat.x + ST.dir * hl;
    for (const G of gates) if ((G.x - ahead) * ST.dir > -0.5 && (G.x - ahead) * ST.dir < 3 && G.lift < 0.97) vmax = 0;
    if (L.lock) { if (lockBusy()) { if (!ST.go) vmax = 0; } else { LOCK.keeper(boat); if (!ST.go && L.go()) ST.go = true; if (!ST.go) vmax = 0; } }
    else if (ST.leg === 0 && ST.dir > 0 && boat.x > waitUp - 30 && !lockBusy()) LOCK.keeper(boat);       // ask for the lock as it comes up
    else if (ST.leg === 0 && ST.dir < 0 && boat.x < waitLow + 30 && !lockBusy()) LOCK.keeper(boat);
    if (ROW?.R?.on && ROW.boat) { const dx = (ROW.boat.x - boat.x) * ST.dir, dz = Math.abs(ROW.boat.z - boat.z); if (dx > 0 && dx < hl + 7 && dz < 2.6) vmax = 0; }
    for (const o of BOATS.list) if (o !== boat && !o.B.hire && Math.abs(o.x - boat.x) < o.len / 2 + hl + 4) vmax = Math.min(vmax, 0.9);   // slow past moored boats
    if (ST.hold?.(boat.x, ST.dir, hl)) vmax = 0;                       // somebody has a fish on ahead (fishing.mjs)
    const end = ST.leg === 2 && FAR && (boat.x - (ST.dir > 0 ? C.gates[1][1] : C.gates[0][0])) * ST.dir > -30 ? 395 * ST.dir : L.x, dist = Math.max(0, (end - boat.x) * ST.dir), brake = Math.sqrt(Math.max(0, 2 * 0.12 * dist));
    const target = Math.max(0, Math.min(vmax, brake));
    ST.v += Math.sign(target - ST.v) * Math.min(Math.abs(target - ST.v), dt * (target > ST.v ? 0.12 : 0.3));
    boat.x += ST.dir * ST.v * dt;
    if (dist < 0.05 && ST.v < 0.05) {
      ST.v = 0; if (ST.leg < 2) boat.x = L.x;
      ST.go = false; if (ST.leg < 2) ST.leg++;
      else { ST.mode = 'wait'; ST.t = 150 + Math.random() * 150; ST.dir = -ST.dir; LOCK.S.came = 0; }
    }
    // pose: the level where it floats, a gentle heave and roll, bow up a little under way
    const y = LOCK.levelAt(boat.x), k = 1 / Math.sqrt(B.len);
    g.position.set(boat.x, y + 0.02 * Math.sin(t * 1.4 + 1.3), boat.z);
    g.rotation.y = boat.yaw; g.rotation.z = 0.04 * k * Math.sin(t * 1.1) + ST.v * 0.012; g.rotation.x = 0.02 * k * Math.sin(t * 0.8);
    wm.opacity = Math.min(1, ST.v / 1.2) * 0.8 * (1 - 0.8 * WATER.k(boat.x)); wave.scale.set(1, 1, 0.6 + ST.v * 0.4);
  }
  return { update, boat, ST, gates };
}
