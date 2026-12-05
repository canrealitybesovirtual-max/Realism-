// Pre-stage: before the countdown the player stands next to the car at the start and can walk round
// it, open the garage (tuning, tyres, upgrades, repairs) and then get in at the driver's door.
//   Desktop: W A S D / arrows walk, the mouse looks (click the view for pointer lock, or drag), Shift
//   walks faster, G garage, F / Enter at the door gets in. Pad: left stick walks, right stick looks,
//   Y garage, A gets in. Touch / mouse: the on-screen Garage and Get in buttons.
//   VR: left stick walks (where the head looks), right stick snap-turns 30 deg, A gets in near the
//   door, the headset moves the head freely inside the rig.
// The player is a 0.3 m capsule kept outside the car's footprint, feet on the stage terrain
// (veh.gc: the same ground the car stands on). Allocation-free per frame.
import * as THREE from 'three';
import { el, icon, ensureStyle } from './panel.js';
import { settings, change as setSetting, onSettings } from './settings.js';

const EYE = 1.68, WALK = 1.5, RUN = 3.2, R = 0.3, HALF = { x: 0.95, z: 2.1 }, DOOR_D = 1.05, LOOK = 0.0024;
const CSS = `#prestage{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:12px;padding:10px 12px 10px 18px;background:#10151be6;border:1px solid var(--line,#26313c);border-radius:var(--r-l,16px);box-shadow:var(--sh);animation:ui-pop .3s var(--ease,ease) both;font:600 13px var(--font,system-ui);color:var(--ink-2,#b8c2cc)}
#prestage b{display:block;font:italic 900 15px var(--font,system-ui);letter-spacing:.08em;text-transform:uppercase;color:var(--accent,#ffc21a)}
#prestage button{display:inline-flex;align-items:center;gap:7px;padding:10px 14px;border-radius:var(--r-m,10px);border:1px solid var(--line-2,#34424f);background:var(--panel-2,#161d25);color:var(--ink,#eef1f4);font:700 14px var(--font,system-ui);cursor:pointer}
#prestage button svg{width:18px;height:18px}#prestage button.go{background:linear-gradient(180deg,#ffd24a,var(--accent,#ffc21a));color:var(--accent-ink,#141006);border-color:var(--accent,#ffc21a)}
#prestage button:focus-visible{outline:2px solid var(--accent,#ffc21a);outline-offset:2px}
#prestage .hint{max-width:330px}@media (max-width:640px){#prestage .hint{display:none}}
#preSeat{position:absolute;bottom:calc(100% + 8px);right:0;display:grid;grid-template-columns:auto 150px 56px;gap:8px 10px;align-items:center;padding:12px 14px;background:#10151bf2;border:1px solid var(--line,#26313c);border-radius:var(--r-m,10px);box-shadow:var(--sh)}
#preSeat[hidden]{display:none}#preSeat output{font:12px var(--mono,monospace);color:var(--accent,#ffc21a);text-align:right}`;
// the pre-stage seat adjustment: desktop cockpit eye (View tab) or, in the headset, the VR seat offset (VR tab)
const SEAT = [['Seat height', 'seatY', 'vrSeatY', -0.1], ['Seat fore / aft', 'seatZ', 'vrSeatZ', -0.15]];

export class PreStage {
  // o: { camera, rig, car, veh, renderer, onGetIn(), onGarage(), onHint(text) (VR) }
  constructor(o) {
    Object.assign(this, o); ensureStyle();
    this.active = false; this.p = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.keys = new Set(); this.near = false;
    this._v = new THREE.Vector3(); this._e = new THREE.Euler(0, 0, 0, 'YXZ'); this._q = new THREE.Quaternion(); this._inv = new THREE.Quaternion(); this.prevPad = {};
    document.head.append(el('style', { textContent: CSS }));
    this.hint = el('div', { className: 'hint' });
    this.inBtn = el('button', { className: 'go', id: 'preGetIn', onclick: () => this.getIn() }, icon('door'), 'Get in');
    // seat: height and fore / aft sliders (the player sets them before getting in; also in the settings)
    this.seatUi = el('div', { id: 'preSeat', hidden: true }); this.seatSync = [];
    for (const [label, dk, vk, lo] of SEAT) {
      const r = el('input', { type: 'range', min: lo, max: -lo, step: 0.005, 'aria-label': label }), out = el('output');
      const key = () => (this.renderer.xr.isPresenting ? vk : dk), sync = () => { const v = settings[key()] || 0; r.value = v; out.textContent = (v >= 0 ? '+' : '') + Math.round(v * 1000) + ' mm'; };
      r.oninput = () => { const k = key(), v = Math.max(k === vk ? -0.15 : lo, Math.min(k === vk ? 0.15 : -lo, +r.value)); setSetting(k, v); sync(); };
      r.onkeydown = e => e.stopPropagation();   // arrow keys move the slider, not the player
      this.seatUi.append(el('span', { textContent: label }), r, out); this.seatSync.push(sync);
    }
    onSettings(k => { if (/seat/i.test(k)) for (const f of this.seatSync) f(); });
    this.seatBtn = el('button', { id: 'preSeatBtn', onclick: () => { this.seatUi.hidden = !this.seatUi.hidden; for (const f of this.seatSync) f(); } }, icon('car'), 'Seat');
    this.ui = el('div', { id: 'prestage', hidden: true }, el('div', {}, el('b', { textContent: 'Pre-stage' }), this.hint),
      this.onGarage ? el('button', { id: 'preGarage', onclick: () => this.garage() }, icon('wrench'), 'Garage') : null, this.seatBtn, this.inBtn, this.seatUi);
    document.body.appendChild(this.ui);
    const cv = this.renderer.domElement;
    this.onKey = e => { if (!this.active || this.paused?.()) return; if (e.type === 'keydown') { this.keys.add(e.code); if (e.code === 'KeyG') this.garage(); if ((e.code === 'KeyF' || e.code === 'Enter') && this.near) this.getIn(); } else this.keys.delete(e.code); };
    this.onMove = e => { if (!this.active || this.paused?.() || !(document.pointerLockElement === cv || e.buttons & 1)) return; this.yaw -= e.movementX * LOOK; this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * LOOK, -1.3, 1.3); };
    this.onClick = () => { if (this.active && !this.renderer.xr.isPresenting && !this.paused?.()) cv.requestPointerLock?.()?.catch?.(() => {}); };
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey); addEventListener('mousemove', this.onMove); cv.addEventListener('click', this.onClick);
  }
  // Stand beside the driver's door, a step back, looking at the car.
  begin() {
    const v = this.veh, side = Math.sign(this.car.eye?.x || 1);
    this.local(side * (HALF.x + 1.6), -0.6, this.p); this.p.y = v.gc.height(this.p.x, this.p.z);
    this.yaw = Math.atan2(v.p.x - this.p.x, v.p.z - this.p.z); this.pitch = -0.12;   // looking at the car
    const b = this.board;   // the stage map board (src/ui/mapboard.js) stands at the roadside ahead of the driver's door, facing the player
    if (b) {
      this.local(side * 3.2, HALF.z + 1.2, b.position); b.position.y = v.gc.height(b.position.x, b.position.z) + 1.75;
      b.rotation.set(0, Math.atan2(this.p.x - b.position.x, this.p.z - b.position.z), 0);
      const yb = Math.atan2(b.position.x - this.p.x, b.position.z - this.p.z); let d = yb - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * 0.5;   // car and board both in view
    }
    this.active = true; this.ui.hidden = false; this.keys.clear();
    if (this.renderer.xr.isPresenting) { this.rig.quaternion.setFromAxisAngle(this._v.set(0, 1, 0), this.yaw + Math.PI); }
    this.car.setView?.('chase');
    this.driverVis(false);   // the player is the driver: the seat is empty until they get in
  }
  driverVis(v) { const d = this.car.crew?.driver?.root; if (d) d.visible = v; }
  // seated: false while the first-person entry (src/ui/entry.js) still has the player outside the seat
  end(seated = true) { if (seated) this.driverVis(true); this.active = false; this.ui.hidden = true; if (document.pointerLockElement) document.exitPointerLock?.(); }
  // the stage may still be streaming in: walking is allowed, getting in waits for it (canGetIn)
  getIn() { if (!this.active) return; if (this.canGetIn && !this.canGetIn()) { this.onHint?.('The stage is still loading: the map board shows how far'); return; } this.end(!this.entry); this.onGetIn?.(); }
  garage() { if (!this.active || !this.onGarage) return; if (document.pointerLockElement) document.exitPointerLock?.(); this.keys.clear(); this.onGarage?.(); }
  // car-local (x left, z forward) -> world, ground level of the car
  local(x, z, out) { return out.set(x, 0, z).applyQuaternion(this.veh.q).add(this.veh.p); }
  // per frame while active; xr: the WebXR manager when presenting
  update(dt, xr) {
    if (!this.active) return;
    let mx = 0, mz = 0, turn = 0, speed = WALK;
    if (!this.paused?.()) {
      const k = this.keys;
      mz = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      if (k.has('ShiftLeft') || k.has('ShiftRight')) speed = RUN;
      if (xr) ({ mx, mz, turn } = this.xrSticks(xr, mx, mz)); else this.pad(dt, v => { mx += v.x; mz += v.z; });
    }
    // walk relative to where the player looks (VR: the headset's yaw)
    const yaw = xr ? this.headYaw(xr) : this.yaw, len = Math.hypot(mx, mz);
    if (len > 0.05) {
      const s = speed * dt / Math.max(1, len), sn = Math.sin(yaw), cs = Math.cos(yaw);
      this.p.x += (mz * sn - mx * cs) * s; this.p.z += (mz * cs + mx * sn) * s;   // forward (sin yaw, cos yaw), right (-cos yaw, sin yaw)
    }
    this.collide();
    this.p.y = this.veh.gc.height(this.p.x, this.p.z);
    // near the driver's door?
    const side = Math.sign(this.car.eye?.x || 1), door = this.local(side * (HALF.x + 0.35), (this.car.eye?.z ?? 0) - 0.2, this._v);
    const near = Math.hypot(door.x - this.p.x, door.z - this.p.z) < DOOR_D, ready = !this.canGetIn || this.canGetIn();
    if (near !== this.near || ready !== this.ready || !this.hint.textContent) {
      this.near = near; this.ready = ready; this.inBtn.classList.toggle('go', near && ready); this.inBtn.disabled = !ready;
      this.hint.textContent = !ready ? (xr ? 'Stage loading: walk round the car, left stick walks, right stick turns' : 'Stage loading: walk round the car (W A S D, mouse looks)' + (this.onGarage ? ', G garage' : ''))
        : xr ? (near ? 'A: get in' : 'Left stick walk · right stick turn · A at the door gets in') : near ? 'At the door: F or Enter to get in' : `W A S D walk, mouse looks (click)${this.onGarage ? ', G garage' : ''}. Walk to the driver's door.`;
      if (xr) this.onHint?.(this.hint.textContent);   // the headset has no DOM: main.js shows it as a note
    }
    if (xr) {
      if (turn) this.rig.quaternion.premultiply(this._q.setFromAxisAngle(this._v.set(0, 1, 0), turn));
      this.rig.position.set(this.p.x, this.p.y + EYE, this.p.z);   // 'local' space: its origin is the head at session start
    } else {
      this.rig.position.set(0, 0, 0); this.rig.quaternion.identity();
      this.camera.position.set(this.p.x, this.p.y + EYE, this.p.z);
      this.camera.quaternion.setFromEuler(this._e.set(this.pitch, this.yaw + Math.PI, 0));
    }
  }
  // the player never walks into the car: push out of its footprint (rounded box, car space)
  collide() {
    const v = this.veh, d = this._v.subVectors(this.p, v.p); d.y = 0;
    this._inv.copy(v.q).invert(); d.applyQuaternion(this._inv);
    const hx = HALF.x + R, hz = HALF.z + R;
    if (Math.abs(d.x) < hx && Math.abs(d.z) < hz) {
      if (hx - Math.abs(d.x) < hz - Math.abs(d.z)) d.x = Math.sign(d.x || 1) * hx; else d.z = Math.sign(d.z || 1) * hz;
      d.y = 0; d.applyQuaternion(v.q); this.p.x = v.p.x + d.x; this.p.z = v.p.z + d.z;
    }
  }
  // standard gamepad: left stick walk, right stick look, A get in (at the door), Y garage
  pad(dt, add) {
    for (const g of navigator.getGamepads?.() || []) {
      if (!g || g.mapping !== 'standard') continue;
      const dz = a => Math.abs(a) < 0.15 ? 0 : a, ax = g.axes;
      add({ x: dz(ax[0]), z: -dz(ax[1]) });
      this.yaw -= dz(ax[2]) * 2.4 * dt; this.pitch = THREE.MathUtils.clamp(this.pitch - dz(ax[3]) * 1.8 * dt, -1.3, 1.3);
      const a = g.buttons[0]?.pressed, y = g.buttons[3]?.pressed;
      if (a && !this.prevPad.a && this.near) this.getIn(); if (y && !this.prevPad.y) this.garage();
      this.prevPad.a = a; this.prevPad.y = y; return;
    }
  }
  xrSticks(xr, mx, mz) {
    let turn = 0;
    for (const s of xr.getSession?.()?.inputSources || []) {
      const g = s.gamepad; if (!g) continue; const ax = g.axes, x = ax[2] || 0, y = ax[3] || 0;
      if (s.handedness === 'left') { if (Math.hypot(x, y) > 0.15) { mx = x; mz = -y; } }
      else if (s.handedness === 'right') {
        if (Math.abs(x) > 0.7 && !this.snapped) { turn = -Math.sign(x) * Math.PI / 6; this.snapped = true; } else if (Math.abs(x) < 0.3) this.snapped = false;
        const a = g.buttons[4]?.pressed; if (a && !this.prevPad.xa && this.near) this.getIn(); this.prevPad.xa = a;
      }
    }
    return { mx, mz, turn };
  }
  // yaw of the headset in the world (VR walking follows the head)
  // The user camera (child of the rig) carries the head pose WebXR gave last frame; the XR ArrayCamera
  // must not be asked: getWorldDirection() recomposes its world matrix from its rig-local pose, which
  // dropped the rig's turn (the walk went off by the rig yaw: backwards / sideways) and broke its matrix.
  headYaw() { this.camera.getWorldDirection(this._v); return Math.atan2(this._v.x, this._v.z); }
  dispose() { removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); removeEventListener('mousemove', this.onMove); this.renderer.domElement.removeEventListener('click', this.onClick); this.ui.remove(); }
}
