// Cendrevoir: take a rowboat out (step 8d). The blue hire boat (No 2) by the Location de barques: step down from the
// wharf (E / trigger) and you sit on the middle thwart facing the stern, as a rower does, with the oars in their
// rowlocks. Row with W / S (or the left stick forward / back), A / D (stick sideways) pull one oar harder to turn; the
// oars sweep, dip, drive and feather in a real stroke (catch, drive, release, recovery), the boat surges on each drive
// and glides between, slows by the water's drag, and turns about its middle. It stays in the canal between the walls,
// bumps off the moored boats, and can't go through the lock until the lock works. Bring it alongside a wharf and
// E / trigger again to step out; it stays where you left it, drifting on the water.

import { WATER } from './watersim.mjs';
export function makeRowing(THREE, scene, P, boats, sfx = {}, lock = null) {
  const b = boats.list.find(x => x.B.hire); if (!b) return null;
  const Y = P.CANAL.yWater, L = b.len, W = b.beam / 2, F = b.F, ZM = P.CANAL.water - W - 0.08;
  const X0 = P.CANAL.wharfX[0] - 2, X1 = P.CANAL.lock.x0 - L / 2 - 0.3, lvl = x => lock ? lock.levelAt(x) : Y;
  const R = { on: false, boat: b, v: 0, u: 0, w: 0, ph: 0, prevPh: 0, side: [0, 0], oarA: [0, 0], oarE: [0.3, 0.3], rel: 0 };
  // oars: shaft, loom, a spoon blade; pivot at the rowlock, out along +z (the port oar is the same mirrored)
  const oarM = new THREE.MeshLambertMaterial({ color: 0xa47a48, side: THREE.DoubleSide }), bladeM = new THREE.MeshLambertMaterial({ color: 0x2f5f86, side: THREE.DoubleSide });
  const shaft = new THREE.CylinderGeometry(0.022, 0.026, 2.25, 6).rotateX(Math.PI / 2).translate(0, 0, 0.3);
  const blade = new THREE.BoxGeometry(0.15, 0.012, 0.55).translate(0, 0, 1.43 + 0.275 - 0.05), grip = new THREE.CylinderGeometry(0.028, 0.028, 0.14, 6).rotateX(Math.PI / 2).translate(0, 0, -0.78);
  const oars = [1, -1].map(sd => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(shaft, oarM), new THREE.Mesh(blade, bladeM), new THREE.Mesh(grip, oarM));
    g.rotation.order = 'YXZ'; g.scale.z = sd; g.position.set(L * 0.02, F + 0.06, sd * (W - 0.02)); b.g.add(g); return { g, sd };
  });
  // the wake: a V of ripples spreading behind the stern, by speed
  const wakeTex = (() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const cx = cv.getContext('2d'), im = cx.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
      const u = (x - 32) / 32, v = y / 127, arm = Math.abs(Math.abs(u) - v * 0.55), a = (Math.max(0, 1 - arm * 10) + 0.5 * Math.max(0, 1 - Math.abs(Math.abs(u) - v * 0.55 + 0.1) * 16) + 0.25 * Math.max(0, 1 - Math.abs(u) * 6)) * (1 - v) * Math.min(1, v * 8);
      im.data.set([232, 238, 240, Math.min(255, a * 170)], (y * 64 + x) * 4);
    }
    cx.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(-0.5, 0, 0), new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0.6 }));
  wake.renderOrder = 3; wake.visible = false; scene.add(wake);
  const seat = new THREE.Vector3();

  function seatWorld(out = seat) { return out.set(b.x, lvl(b.x) + (R.hy ?? 0) * 0.6, b.z); }           // the middle thwart (the rower's eye is added by the game)
  function canBoard(pos) { return !R.on && pos.y < -2.4 && Math.hypot(pos.x - b.x, pos.z - b.z) < 2.6 && Math.abs(b.z) + W > P.CANAL.water - 0.7; }
  function board() {
    R.on = true; b.free = true; for (const l of b.lines) { l.lg.setDrawRange(0, 0); } b.lines.length = 0;   // untied
    R.v = 0; R.w = 0; R.u = 1.7 * Math.sign(-b.z || 1) * Math.sign(Math.cos(b.yaw) || 1);   // a push off the wharf with the hand
    wake.visible = true; sfx.creak?.(b.x, b.z); return seatWorld();
  }
  // step out: only alongside a wharf, onto it beside the boat
  function exitPoint() {
    const sd = Math.sign(b.z) || 1, ext = Math.abs(Math.sin(b.yaw)) * L / 2 + Math.abs(Math.cos(b.yaw)) * W, gap = P.CANAL.water - (Math.abs(b.z) + ext);
    if (gap > 0.85 || b.x < P.CANAL.wharfX[0] + 1 || b.x > P.CANAL.wharfX[1] - 1) return null;
    return [b.x, sd * (P.CANAL.water + 0.7)];
  }
  function leave() { const e = exitPoint(); if (!e) return null; R.on = false; R.v = R.w = 0; b.free = false; wake.visible = false; for (const o of oars) o.g.rotation.set(0, 0, 0); return e; }

  // one frame of rowing: f (-1..1 pull / back water), r (-1..1 turn to starboard)
  function update(dt, f, r) {
    if (!R.on) return 0;
    const pP = Math.max(-1, Math.min(1, f + r)), pS = Math.max(-1, Math.min(1, f - r)), rowing = Math.abs(pP) + Math.abs(pS) > 0.1;
    R.prevPh = R.ph;
    if (rowing) R.ph = (R.ph + dt / 1.45) % 1; else R.ph = Math.max(0, R.ph - dt * 0.6) * (R.ph > 0.5 ? 1 : 0) || 0;
    const drive = R.ph < 0.42, prof = drive ? Math.sin(Math.PI * R.ph / 0.42) : 0;
    if (rowing && R.prevPh > R.ph) sfx.splash?.(b.x, b.z, 0.35);                       // the catch
    // thrust on the drive, the water's drag always
    R.v += (pP + pS) * 0.5 * 2.6 * prof * dt; R.w += -(pP - pS) * 1.5 * prof * dt;
    R.v -= (R.v * 0.38 + Math.sign(R.v) * R.v * R.v * 0.22) * dt; R.w -= R.w * 1.7 * dt; R.u -= R.u * 0.9 * dt;   // sideways the hull grips the water
    b.yaw += R.w * dt; const cur = WATER.flow(b.x, b.z), c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    let nx = b.x + (c * R.v + s * R.u + cur) * dt, nz = b.z + (-s * R.v + c * R.u) * dt;
    // the walls: the boat's ends must stay clear of the quay walls; bumping slows it and turns it off the wall
    const ext = Math.abs(s) * L / 2 + Math.abs(c) * W;
    // under a bridge its piers stand 0.6 m out from the walls: met end-on they stop the boat, inside it they are the wall
    const pierZ = P.CANAL.water - P.BRIDGE.pier - ext - 0.05, hx = Math.abs(c) * L / 2 + Math.abs(s) * W, under = (x, zz = nz) => P.BRIDGES.some(br => Math.abs(x - br.x) < br.w / 2 + hx) || (P.FEATURES ?? []).some(f => f.kind === 'lavoir' && Math.sign(zz) === f.side && Math.abs(x - f.x) < f.w / 2 + hx);   // the lavoir's step stands out like a pier
    let wallZ = P.CANAL.water - ext - 0.05;
    if (Math.abs(nz) > pierZ && under(nx)) { if (!under(b.x, b.z)) { nx = b.x; if (Math.abs(R.v) > 0.3) sfx.bump?.(nx, nz); R.v = -R.v * 0.2; } else wallZ = pierZ; }
    if (Math.abs(nz) > wallZ) { nz = Math.sign(nz) * wallZ; if (Math.abs(R.v) > 0.3) sfx.bump?.(nx, nz); R.v *= 0.5; R.u = 0; R.w += Math.sign(nz) * Math.sign(R.v || 1) * c * 0.2; }
    { const cx = lock ? lock.clampBoat(Math.max(X0, nx), L / 2) : Math.max(X0, Math.min(X1, nx));       // the west water gate, the lock's closed gates
      if (Math.abs(cx - nx) > 1e-4) { nx = cx; if (Math.abs(R.v) > 0.3) sfx.bump?.(nx, nz); R.v = -R.v * 0.2; } }
    for (const o of boats.list) {                                                       // the moored boats (they lie along the canal): out the short way
      if (o === b) continue;
      const cy = Math.abs(Math.cos(b.yaw - o.yaw)), sy = Math.abs(Math.sin(b.yaw - o.yaw)), hx = o.len / 2 + L / 2 * cy + W * sy, hz = o.beam / 2 + W * cy + L / 2 * sy, dx = nx - o.x, dz = nz - o.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        if (hx - Math.abs(dx) < hz - Math.abs(dz)) { nx = o.x + Math.sign(dx) * hx; if (Math.abs(R.v) > 0.25) sfx.bump?.(nx, nz); R.u += (Math.sign(-o.z) * c * (0.6 + Math.abs(R.v)) - R.u) * Math.min(1, dt * 3) * (Math.abs(R.u) < 0.6 ? 1 : 0); R.v *= -0.2; }      // end on: she slides off along the other's stem toward open water, never stuck behind it
        else { nz = o.z + Math.sign(dz) * hz; if (Math.abs(R.v) > 0.25 && R.u * c * Math.sign(dz) < -0.1) sfx.bump?.(nx, nz); R.v *= 1 - 0.8 * dt; if (R.u * c * Math.sign(dz) < 0) R.u = 0; }
      }
    }
    b.x = nx; b.z = nz;
    // the boat: surge squat on the drive, roll from uneven pulls, a little heave
    const t = performance.now() / 1000;
    // she rides the live water a hand's breadth out from her sides (her own bow wave does not lift her)
    { const l = L * 0.4, q = W + 0.35, e = (a, d) => WATER.h(b.x + c * a + s * d, b.z - s * a + c * d), p1 = e(0, q), p2 = e(0, -q), y = (p1 + p2 + e(l, q) + e(-l, q) + e(l, -q) + e(-l, -q)) / 6, k = Math.min(1, dt * 6);
      R.hy = (R.hy ?? 0) + (y - (R.hy ?? 0)) * k; R.hr = (R.hr ?? 0) + ((p2 - p1) / (2 * q) - (R.hr ?? 0)) * k; }
    b.g.position.set(b.x, lvl(b.x) + 0.02 * Math.sin(t * 1.7) - prof * 0.012 + R.hy, b.z);
    b.g.rotation.set(0.01 * Math.sin(t * 1.1) - prof * 0.015 + R.hr, b.yaw, (pP - pS) * prof * 0.03 + 0.02 * Math.sin(t * 1.3));
    // the oars through the stroke: catch near the bow (a +), drive to the stern in the water, release, feathered back
    [pS, pP].forEach((p, k) => {
      const o = oars[k]; let a, e;
      if (Math.abs(p) < 0.1) { a = 0.05; e = rowing ? 0.29 : 0.31; }                    // held flat on the water
      else {
        const ph = p > 0 ? R.ph : (R.ph < 0.42 ? 0.42 - R.ph : R.ph), d = ph < 0.42 ? ph / 0.42 : (ph - 0.42) / 0.58;
        if (ph < 0.42) { a = 0.62 - 1.12 * d; e = 0.33; } else { a = -0.5 + 1.12 * (0.5 - 0.5 * Math.cos(Math.PI * d)); e = 0.12 + 0.05 * Math.sin(Math.PI * d); }
        if (p < 0) a = -a + 0.1;
      }
      R.oarA[k] += (a - R.oarA[k]) * Math.min(1, dt * 14); R.oarE[k] += (e - R.oarE[k]) * Math.min(1, dt * 14);
      o.g.rotation.set(o.sd * R.oarE[k], o.sd * R.oarA[k], 0, 'YXZ');
    });
    // the wake follows the stern
    const sp = Math.abs(R.v); wake.position.set(b.x - c * L * 0.45 * Math.sign(R.v || 1), lvl(b.x) + 0.015, b.z + s * L * 0.45 * Math.sign(R.v || 1)); wake.rotation.y = b.yaw + (R.v < 0 ? Math.PI : 0);
    wake.scale.set(0.6 + sp * 4, 1, 0.6 + sp * 2.2); wake.material.opacity = Math.min(0.6, sp * 0.8) * (1 - 0.85 * WATER.k(b.x));   // the live water draws the real one
    return R.w * dt;                                                                     // the yaw turned this frame (the rower turns with it)
  }
  return { R, oars, canBoard, board, leave, exitPoint, update, seatWorld, boat: b };
}
