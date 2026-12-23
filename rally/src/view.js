// Desktop cameras (cockpit, chase, bonnet) with the player's view settings (src/ui/settings.js):
// field of view, camera shake, chase distance and height. The seat offset (height, fore / aft) moves
// the car's eye point, which the VR rig uses too (applySeat). Nothing here allocates per frame.
import * as THREE from 'three';
import { settings } from './ui/settings.js';

const qY180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const ROUGH = { gravel: 1, mud: 0.7, snow: 0.5, ice: 0.15, sand: 0.8, asphalt: 0.25, grass: 0.9 };

// Bonnet camera point (car space): on the bonnet just ahead of the windscreen's lower edge, measured once
// from the car model (a fixed point sat inside the GLB car's bonnet: the view was the engine bay). Rays
// straight down the centre line find the windscreen (glass) and the bonnet in front of it. Also set as
// car.bonnet for the VR bonnet view. Falls back to the old fixed point without a model.
export function bonnetPoint(car, cogH) {
  if (car.bonnet) return car.bonnet;
  const fall = new THREE.Vector3(0, 0.95 - cogH, 0.9), ext = (car.exterior || []).filter(Boolean);
  if (!ext.length) return (car.bonnet = fall);
  car.root.updateMatrixWorld(true);
  const M = car.root.matrixWorld, inv = M.clone().invert(), rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(0, -1, 0).transformDirection(M);
  const isGlass = ob => { for (let x = ob; x && x !== car.root; x = x.parent) if (/glass/i.test(x.name)) return true; return false; };
  const hitAt = z => { rc.set(o.set(0, 4, z).applyMatrix4(M), d); const h = rc.intersectObjects(ext, true)[0]; return h ? { y: h.point.applyMatrix4(inv).y, glass: isGlass(h.object) } : null; };
  let zg = null;
  for (let z = 2.2; z > -0.5; z -= 0.02) { const h = hitAt(z); if (h?.glass) { zg = z; break; } }   // first glass from the front: the windscreen's lower edge
  const z = zg === null ? null : zg + 0.14, h = z === null ? null : hitAt(z);
  return (car.bonnet = h && !h.glass ? new THREE.Vector3(0, h.y + 0.14, z) : fall);
}

export class DesktopView {
  // car.eye: the driver's eye in car space (after any co-driver mirroring)
  constructor(camera, car, cogH) {
    this.camera = camera; this.car = car; this.cogH = cogH;
    this.eye0 = car.eye ? car.eye.clone() : new THREE.Vector3();
    bonnetPoint(car, cogH);   // car.bonnet: also for the VR bonnet view
    this.chase = new THREE.Vector3(); this.look = new THREE.Vector3(); this.init = false;
    this.vPrev = new THREE.Vector3(); this.acc = new THREE.Vector3(); this.off = new THREE.Vector3(); this.offV = new THREE.Vector3();
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._q = new THREE.Quaternion(); this.t = 0;
    this.applySeat();
  }
  // seat height / fore-aft from the settings onto the eye point (desktop cockpit and the VR rig)
  applySeat() { if (this.car.eye) this.car.eye.set(this.eye0.x, this.eye0.y + settings.seatY, this.eye0.z + settings.seatZ); }
  reset() { this.init = false; }
  // mode 0 cockpit, 1 chase, 2 bonnet
  update(dt, veh, mode) {
    const cam = this.camera, S = settings; this.t += dt;
    // body-frame acceleration (smoothed) and road vibration drive a sprung head offset
    if (dt > 0) { this._a.copy(veh.v).sub(this.vPrev).divideScalar(dt); this.vPrev.copy(veh.v); this.acc.lerp(this._a, 1 - Math.exp(-dt * 20)); }
    if (mode !== 1) {
      const k = S.shake, eye = mode === 0 ? this.car.eye : this._b.copy(bonnetPoint(this.car, this.cogH));
      if (k > 0 && dt > 0) {
        this._q.copy(veh.q).invert(); const a = this._a.copy(this.acc).applyQuaternion(this._q);   // car frame
        const sp = Math.abs(veh.speed), rough = ROUGH[veh.wheels[0].surf] ?? 0.5;
        const vib = 0.0016 * k * rough * Math.min(1, sp / 25);
        const tx = -a.x * 0.0012 * k + vib * Math.sin(this.t * 37.1) * Math.sin(this.t * 11.3), ty = -Math.max(-12, Math.min(12, a.y)) * 0.002 * k + vib * Math.sin(this.t * 43.7 + 1.3), tz = -a.z * 0.0010 * k;
        // critically damped spring toward the target (about 9 Hz): the head lags the body a little. The exact solution
        // over the frame, so it is stable at any frame rate (a plain step blows up below ~68 fps)
        const w = 56, e = Math.exp(-w * dt);
        const ax = (c, t) => { const d = this.off[c] - t, j = (this.offV[c] + w * d) * dt; this.off[c] = t + (d + j) * e; this.offV[c] = (this.offV[c] - w * j) * e; };
        ax('x', tx); ax('y', ty); ax('z', tz);
        this.off.clampLength(0, 0.05);
      } else { this.off.set(0, 0, 0); this.offV.set(0, 0, 0); }
      cam.position.copy(eye).add(this.off).applyQuaternion(veh.q).add(veh.p); cam.quaternion.copy(veh.q).multiply(qY180);
      cam.fov = S.fov;
    } else {
      const f = veh.forward, dir = veh.v.lengthSq() > 4 ? this._a.copy(veh.v).setY(0).normalize() : this._a.copy(f).setY(0).normalize();
      dir.lerp(this._b.copy(f).setY(0).normalize(), 0.5).normalize();
      // gamepad right stick X orbits round the car, springs back behind when let go
      const gp = navigator.getGamepads?.()[0], rx = gp?.axes?.[2] || 0;
      if (Math.abs(rx) > 0.15) { this.orbit = (this.orbit || 0) - (rx - Math.sign(rx) * 0.15) / 0.85 * dt * 2.5; this.orbitT = 0; }
      else { this.orbitT = (this.orbitT || 0) + dt; if (this.orbitT > 1.5) this.orbit = (this.orbit || 0) * Math.exp(-dt * 1.5); }
      if (this.orbit) dir.applyAxisAngle(this._up || (this._up = new THREE.Vector3(0, 1, 0)), this.orbit);
      const want = this._b.copy(veh.p).addScaledVector(dir, -S.chaseDist); want.y += S.chaseHeight;
      if (!this.init) { this.chase.copy(want); this.look.copy(veh.p); this.init = true; }
      this.chase.lerp(want, 1 - Math.exp(-dt * 6)); cam.position.copy(this.chase);
      this.look.lerp(this._b.copy(veh.p).setY(veh.p.y + 0.8), 1 - Math.exp(-dt * 12)); cam.lookAt(this.look);
      cam.fov = S.fov - 6 + Math.min(10, Math.abs(veh.speed) * 0.15);
    }
    cam.updateProjectionMatrix();
  }
}
// Desktop HUD line for the driver aids: the braking cue (distance to the braking point and the corner's
// safe speed) and lamps for the aids acting now. Empty when nothing to show.
export function hudAids(veh, speedOut) {
  const A = veh.assist; if (!A) return '';
  let s = '';
  if (settings.brakeCue && A.cue) { const v = speedOut(A.vCorner); s += `<span style="color:${A.cue === 2 ? '#ff5a3c' : '#ffcf4a'}">${A.cue === 2 ? 'BRAKE' : 'brake in ' + Math.round(A.cueDist) + ' m'} · ${Math.round(v.v)} ${v.unit}</span> `; }
  for (const [k, t] of [['abs', 'ABS'], ['tc', 'TC'], ['esc', 'ESC'], ['brake', 'BA']]) if (A.on[k] > 0) s += `<span style="color:#ffcf4a">${t}</span> `;
  if (veh.stalled) s += '<span style="color:#ff5a3c">STALLED: clutch in</span>';
  return s;
}
