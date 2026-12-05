// Getting in (first person): after "Get in" at the pre-stage door the view walks to the driver's door, the door
// opens, the head ducks under the roof and slides in over the seat's side bolster into the driver's eye point
// (2.5 s, eased), the door shuts with a thump, the driver's hands reach from the lap to the wheel, then the
// countdown starts (onDone). Desktop: the camera follows the path and pitches down for the duck. VR: the rig
// follows it with the horizon level (yaw only; the car's own small pitch / roll blends in on the last part of the
// slide) and the edges fade to black while the view moves fast. Any key, click, pad button or controller button
// skips to the seat.
//   const entry = new CarEntry({ camera, rig, car, veh, vrs, audio, onDone });
//   entry.begin(xr);  entry.update(dt, xr) each frame while entry.active;  entry.seated: the camera is in the seat
import * as THREE from 'three';

const T = { walk: 0.7, move: 2.5, close: 0.5, hands: 0.55 };   // s
const DOOR_OPEN = [0.15, 0.95];   // s: the door swings open while the view walks up to it
const STAND = 1.62;               // m: standing eye height over the ground
const smoother = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10));
const easeIn = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (2 - x) * x);   // the door accelerates shut
const qY180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

export class CarEntry {
  constructor(o) {
    Object.assign(this, o);
    this.active = false; this.seated = false; this.t = 0;
    this.p0 = new THREE.Vector3(); this.y0 = 0; this.pi0 = 0;
    this.K = [0, 1, 2, 3].map(() => new THREE.Vector3()); this.yaw = [0, 0, 0, 0]; this.pitch = [0, 0, 0, 0];
    this.curve = new THREE.CatmullRomCurve3(this.K.map(k => k), false, 'centripetal');
    this.qEnd = new THREE.Quaternion(); this.pEnd = new THREE.Vector3();
    this._p = new THREE.Vector3(); this._pPrev = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._v = new THREE.Vector3();
    this.vig = 0; this.prevBtn = new Map();
    this.onKey = e => { if (this.active && !e.repeat && !/^(Shift|Control|Alt|Meta|Escape)/.test(e.code) && !this.paused?.()) this.skip(); };
    this.onPtr = () => { if (this.active && this.t > 0.15 && !this.paused?.()) this.skip(); };
    addEventListener('keydown', this.onKey); addEventListener('pointerdown', this.onPtr);
  }
  begin(xr) {
    const car = this.car, v = this.veh, e = car.eye, s = Math.sign(e.x) || 1, root = car.root;
    this.active = true; this.seated = false; this.closed = false; this.t = 0; this.vig = 0; this.xr = !!xr;
    root.updateMatrixWorld(true);
    // start: where the player stands, looking where they look (VR: the rig; desktop: the camera)
    const src = xr ? this.rig : this.camera;
    this.p0.copy(src.position); this._e.setFromQuaternion(src.quaternion, 'YXZ');
    this.y0 = this._e.y - Math.PI; this.pi0 = xr ? 0 : this._e.x;
    // the path in the car frame (x toward the driver's door side, z forward): at the door standing, ducked under
    // the roof line, over the side bolster, the eye point; yaw 0 = along the car, pitch down for the duck
    const [dx, dz] = this.doorXZ(s), gy = v.gc ? v.gc.height(dx, dz) : v.p.y - 0.5, gl = root.worldToLocal(this._v.set(dx, gy, dz)).y;
    this.K[0].set(s * 1.5, gl + STAND, e.z + 0.12); this.K[1].set(s * 1.12, e.y + 0.3, e.z + 0.04);
    this.K[2].set(s * 0.7, e.y + 0.1, e.z + 0.01); this.K[3].copy(e);
    for (const k of this.K) root.localToWorld(k);
    const carYaw = Math.atan2(this._v.set(0, 0, 1).applyQuaternion(v.q).x, this._v.z);
    [-s * 1.3, -s * 1.05, -s * 0.45, 0].forEach((y, i) => { this.yaw[i] = carYaw + y; });
    this.pitch.splice(0, 4, -0.3, -0.5, -0.22, -0.06);
    this.curve.updateArcLengths?.();
    // the end pose: VR as src/xr/vr.js place() puts the rig in the cockpit; desktop the eye looking along the car
    if (xr && this.vrs) {
      const rp = this.rig.position.clone(), rq = this.rig.quaternion.clone(), view = this.vrs.view; this.vrs.view = 0;
      this.vrs.place(v, 0); this.pEnd.copy(this.rig.position); this.qEnd.copy(this.rig.quaternion);
      this.vrs.view = view; this.rig.position.copy(rp); this.rig.quaternion.copy(rq);
    } else { this.pEnd.copy(this.K[3]); this.qEnd.copy(v.q).multiply(qY180); }
    this.driverVis(false);
    this.prevBtn.clear(); this.buttons(xr, true);   // buttons held now (the Get in press) do not skip
    this._pPrev.copy(this.p0);
  }
  doorXZ(s) { const p = this._v.set(s * 1.5, 0, this.car.eye.z).applyMatrix4(this.car.root.matrixWorld); return [p.x, p.z]; }
  driverVis(on) { const d = this.car.crew?.driver?.root; if (d) d.visible = on; }
  get length() { return T.walk + T.move + T.close + T.hands; }
  // pad / controller buttons pressed since the last frame (edges) skip; `init` records what is held now
  buttons(xr, init = false) {
    let hit = false;
    const scan = (key, bs) => { if (!bs) return; for (let i = 0; i < bs.length; i++) { const k = key + i, on = !!bs[i]?.pressed, was = this.prevBtn.get(k); if (on && was === false && !init) hit = true; this.prevBtn.set(k, on); } };
    for (const g of navigator.getGamepads?.() || []) if (g) scan('p' + g.index + ':', g.buttons);
    for (const src of xr?.getSession?.()?.inputSources || []) scan('x' + src.handedness + ':', src.gamepad?.buttons);
    return hit;
  }
  skip() { if (!this.active) return; this.t = Math.max(this.t, T.walk + T.move + T.close); this.audio?.door?.(false); this.finishSeat(true); this.closed = true; this.car.door && (this.car.door.a = 0); this.car.door?.update(); }
  finishSeat(fast) {
    if (this.seated) return; this.seated = true; this.driverVis(true);
    this.car.crew?.handsFromLap?.(fast ? 0.35 : T.hands);
  }
  update(dt, xr) {
    if (!this.active) return false;
    if (this.buttons(xr)) this.skip();
    this.t += dt; const t = this.t, door = this.car.door;
    let p = this._p, yaw, pitch, endK = 0;
    if (t < T.walk) {   // to the door
      const k = smoother(t / T.walk); p.lerpVectors(this.p0, this.K[0], k);
      yaw = this.y0 + angDiff(this.y0, this.yaw[0]) * k; pitch = this.pi0 + (this.pitch[0] - this.pi0) * k;
    } else {            // in: duck, over the bolster, into the seat
      const u = smoother(Math.min(1, (t - T.walk) / T.move));
      this.curve.getPoint(u, p);
      const f = u * 3, i = Math.min(2, Math.floor(f)), k = smoother(f - i);
      yaw = this.yaw[i] + angDiff(this.yaw[i], this.yaw[i + 1]) * k; pitch = this.pitch[i] + (this.pitch[i + 1] - this.pitch[i]) * k;
      endK = smoother((u - 0.75) / 0.25);   // the last quarter blends into the in-car pose
      if (u >= 1) this.finishSeat(false);
    }
    // the door: opens while walking up, shuts once seated (thump as it closes)
    if (door) {
      const tc = t - T.walk - T.move;
      door.a = tc < 0 ? smoother((t - DOOR_OPEN[0]) / (DOOR_OPEN[1] - DOOR_OPEN[0])) : 1 - easeIn(tc / T.close);
      if (!this.opened && t > DOOR_OPEN[0]) { this.opened = true; this.audio?.door?.(true); }
      if (!this.closed && tc >= T.close) { this.closed = true; this.audio?.door?.(false); }
      door.update();
    } else if (!this.closed && t > T.walk + T.move + T.close) { this.closed = true; this.audio?.door?.(false); }
    // pose: level (yaw / pitch) along the path, then the in-car pose
    const q = this._q.setFromEuler(this._e.set(xr ? 0 : pitch, yaw + Math.PI, 0, 'YXZ'));
    if (endK > 0 || this.seated) q.slerp(this.qEnd, this.seated ? 1 : endK);
    if (this.seated) p.copy(this.pEnd); else if (endK > 0) p.lerp(this.pEnd, endK);
    if (xr) { this.rig.position.copy(p); this.rig.quaternion.copy(q); this.rig.updateMatrix(); }
    else { this.rig.position.set(0, 0, 0); this.rig.quaternion.identity(); this.camera.position.copy(p); this.camera.quaternion.copy(q); }
    // VR comfort: the edges fade to black while the view moves fast (the duck and slide)
    const sp = dt > 0 ? this._pPrev.distanceTo(p) / dt : 0; this._pPrev.copy(p);
    const want = xr ? Math.min(0.8, Math.max(0, (sp - 0.25) / 0.7)) : 0;
    this.vig += (want - this.vig) * (1 - Math.exp(-dt * (want > this.vig ? 12 : 4)));
    if (this.vrs) this.vrs.forceVig = this.seated ? 0 : this.vig;
    if (t >= this.length) { this.active = false; if (this.vrs) this.vrs.forceVig = 0; if (door) { door.a = 0; door.update(); } this.onDone?.(); return true; }
    return false;
  }
  // a restart / quit while getting in: put everything back (door shut, driver in the seat, no fade)
  stop() { if (!this.active) return; this.active = false; this.finishSeat(true); if (this.car.door) { this.car.door.a = 0; this.car.door.update(); } if (this.vrs) this.vrs.forceVig = 0; }
  dispose() { removeEventListener('keydown', this.onKey); removeEventListener('pointerdown', this.onPtr); }
}
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
