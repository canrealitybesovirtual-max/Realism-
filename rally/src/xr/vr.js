// VR seat: session start (frame rate, foveation), seated recentre and seat height, rig placement
// (horizon lock), the grabbable steering wheel, handbrake and sequential lever, a world-space dash HUD,
// controller haptics and a jolt vignette. The player's arms are the driver character's own
// (src/car/carModel.js crew): crewHands() tells it where each hand is (on the rim where it grips, on a lever,
// free on the controller once it is clearly taken off the wheel, otherwise the wheel animation) and how its
// fingers sit (trigger / grip / thumb on the controller, or the tracked XRHand joints).
// main.js owns the loop; it calls preInput() before Input.read(), place() for the rig, update()
// after car.sync(), impact() per crash, key() per input event.
import * as THREE from 'three';
import { WheelGrab, WHEEL, steerFromWheel, wheelFromRoad } from './wheel.js';
import { CAR } from '../car/vehicle.js';
import { shiftPrefs } from '../car/controls.js';
import { VRPanel } from './vrpanel.js';
import { JOINTS } from '../people/hands.js';
import { settings, change as setSetting, onSettings } from '../ui/settings.js';

const OPT_KEY = 'rally.vr';
// seatY / seatZ: the player's own seat adjustment (m, up / forward from the calibrated eye);
// seqPull: sequential lever pattern, pull back = upshift (rally standard) or push = upshift
const DEF = { horizon: false, vignette: true, haptics: true, seatY: 0, seatZ: 0, seqPull: true };
export function vrOptions() { try { return { ...DEF, ...JSON.parse(localStorage.getItem(OPT_KEY) || '{}') }; } catch { return { ...DEF }; } }
// the seat offset and the lever pattern are also player settings (src/ui/settings.js vrSeatY / vrSeatZ / seqPull,
// mirrored both ways): a change here goes through the settings so the desktop panel and listeners see it
const MIRROR = [['seatY', 'vrSeatY'], ['seatZ', 'vrSeatZ'], ['seqPull', 'seqPull']];
export function saveVrOptions(o) {
  shiftPrefs.pullUp = o.seqPull !== false; try { localStorage.setItem(OPT_KEY, JSON.stringify(o)); } catch { /* private mode */ }
  for (const [ok, sk] of MIRROR) if (ok in o && settings[sk] !== o[ok]) setSetting(sk, ok === 'seqPull' ? o[ok] !== false : THREE.MathUtils.clamp(+o[ok] || 0, -0.15, 0.15));
}
// 'layers' (WebXR Layers / XRProjectionLayer) is off by default: on Quest the system recorder and casting can miss layer content. ?layers turns it back on.
const SESSION_INIT = { optionalFeatures: ['local-floor', 'hand-tracking', ...(new URLSearchParams(globalThis.location?.search || '').has('layers') ? ['layers'] : [])] };
// Ask for the session inside the click handler (WebXR needs the user's gesture; the stage takes
// seconds to generate, so asking later would be refused). Returns a promise of the session or null.
export function requestVR() {
  if (!navigator.xr) return Promise.resolve(null);
  try { return navigator.xr.requestSession('immersive-vr', SESSION_INIT).catch(e => { console.warn('VR request', e); return null; }); } catch (e) { console.warn('VR request', e); return Promise.resolve(null); }
}

const qY180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const UP = new THREE.Vector3(0, 1, 0);
// rumble amplitude per surface (road feel through the rim)
const SURF_RUMBLE = { gravel: 0.32, asphalt: 0.07, mud: 0.2, snow: 0.14, ice: 0.04, sand: 0.24 };
// dash display, relative to the driver's eye (car space): toward the centre, down, forward. Sized and
// placed like a real rally data display (Cosworth / MoTeC class, about 18 x 7 cm) on the top of the
// dash, just right of the steering wheel rim, angled up at the eye
const HUD_POS = { dx: 0.29, dy: -0.21, dz: 0.6 }, HUD_W = 0.18, HUD_H = 0.07;
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
// levers: a squeezing hand this close to the knob grabs it; handbrake full at this pull (m back),
// the sequential lever shifts at this throw (m) and re-arms once back near the middle
const LEVER = { grab: 0.09, hbTravel: 0.11, shiftThrow: 0.035, shiftRearm: 0.015, shiftShow: 0.05 };
// a hand not gripping anything stays on the wheel animation (the character's hand on the turning rim) until its
// controller is this far (m) from where that hand is on the rim; it comes back inside HAND_BACK (hysteresis)
const HAND_OFF = 0.25, HAND_BACK = 0.18;

export class VRSeat {
  constructor({ renderer, rig, camera, scene, car, q, input, noWheel = false }) {
    Object.assign(this, { renderer, rig, camera, car, q, input, noWheel }); this.view = 0;   // 0 cockpit, 1 chase, 2 bonnet (right stick click)
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._hx = new THREE.Vector3(); this._hy = new THREE.Vector3();
    this.opt = vrOptions();
    for (const [ok, sk] of MIRROR) this.opt[ok] = settings[sk];   // the settings panel may have changed them since
    onSettings((k, v) => { const m = MIRROR.find(x => x[1] === k); if (m) this.opt[m[0]] = v; });
    // seat: rig -> seat -> camera; the seat holds the recentre offset (identity on the desktop)
    this.seat = new THREE.Group(); this.seat.name = 'vr-seat';
    rig.remove(camera); this.seat.add(camera); rig.add(this.seat);
    this.rigInCar = new THREE.Matrix4();          // rig pose in car space (last place())
    this.recentrePending = false; this.presentT = 0; this.lastPhase = '';
    // wheel frame in car space
    this.wheelM = new THREE.Matrix4(); this.wheelInv = new THREE.Matrix4(); this.wheelQ = new THREE.Quaternion();
    this.radius = this.measureWheel();
    this.grab = new WheelGrab(this.radius);
    this.self = 0; this.selfOn = false; this.held = false; this.theta = 0;
    this.hands = { left: { grip: 0, p: null, pc: new THREE.Vector3(), qc: new THREE.Quaternion(), ok: false, src: null }, right: { grip: 0, p: null, pc: new THREE.Vector3(), qc: new THREE.Quaternion(), ok: false, src: null } };
    // where the character's hands go (crewHands()); levers held per hand
    this.crew = { eye: new THREE.Vector3(), left: null, right: null };
    const ch = () => ({ p: new THREE.Vector3(), fingers: new THREE.Vector3(), thumb: new THREE.Vector3(), rim: false, away: false, lever: false, trigger: 0, squeeze: 0, touch: false, joints: null, anim: new THREE.Vector3() });
    this._ch = { left: ch(), right: ch() };
    this.lever = { left: null, right: null };   // { name, z0, a0, fired }
    // dash HUD
    this.hud = makeHud(); this.hud.mesh.visible = false; car.root.add(this.hud.mesh); this.placeHud();
    // jolt vignette (drawn in each eye's view space, no lag)
    this.vig = makeVignette(); this.vig.visible = false; scene.add(this.vig); this.vigS = 0;
    this.aPrev = new THREE.Vector3(); this.vPrev = new THREE.Vector3(); this.aS = new THREE.Vector3(); this.haveV = false;
    // haptics state
    this.rumbleT = 0; this.holdOff = 0; this.prevL = [0, 0, 0, 0]; this.prevGear = null;
    // frame rate / foveation
    this.fov = q.foveation || 0; this.slowT = 0; this.fastT = 0; this.dtAvg = 0;
    this.fovEl = null;
    renderer.xr.addEventListener('sessionstart', () => this.onStart());
    renderer.xr.addEventListener('sessionend', () => this.onEnd());
  }
  // ---- wheel geometry from the car model (fallback: the dimensions in carModel.js)
  measureWheel() {
    const car = this.car, sw = car.sw, W = this.wheelM;
    if (sw && sw.parent) {
      car.root.updateMatrixWorld(true);
      const base = new THREE.Matrix4().compose(sw.position, new THREE.Quaternion().setFromEuler(new THREE.Euler(sw.rotation.x, sw.rotation.y, 0, sw.rotation.order)), sw.scale);
      W.copy(car.root.matrixWorld).invert().multiply(sw.parent.matrixWorld).multiply(base);
    } else {
      const e = car.eye || new THREE.Vector3(0.37, 0.63, -0.3);
      W.compose(new THREE.Vector3(e.x, e.y - 0.21, e.z + 0.42), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.42), new THREE.Vector3(1, 1, 1));
    }
    W.multiply(new THREE.Matrix4().makeRotationY(Math.PI));   // our wheel frame: +z toward the driver, +x driver's right
    this.wheelInv.copy(W).invert(); this.wheelQ.setFromRotationMatrix(W);
    // rim radius: outermost point of the wheel group, less the grip tube
    let outer = 0;
    if (sw) {
      sw.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(sw.matrixWorld).invert(), m = new THREE.Matrix4(), p = new THREE.Vector3();
      sw.traverse(o => { const pos = o.geometry?.attributes?.position; if (!pos) return; m.multiplyMatrices(inv, o.matrixWorld); for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(m); outer = Math.max(outer, Math.hypot(p.x, p.y)); } });
    }
    return outer > 0.1 && outer < 0.26 ? outer * 0.92 : 0.17;
  }
  placeHud() {
    const e = this.car.eye || new THREE.Vector3(0.37, 0.63, -0.3), m = this.hud.mesh;
    const side = Math.sign(e.x) || 1;   // toward the centre console (mirrored for the co-driver's seat)
    m.position.set(e.x - side * HUD_POS.dx, e.y + HUD_POS.dy, e.z + HUD_POS.dz);
    m.quaternion.setFromRotationMatrix(this._m.lookAt(e, m.position, UP));
  }
  // ---- session
  async enter(req) {
    const r = this.renderer;
    if (r.xr.isPresenting) { this.onStart(); this.setRate(r.xr.getSession()); return true; }   // the loading screen (src/ui/mapboard.js) already started it
    let s = req ? await req : null;
    if (!s) { this.offerButton(); return false; }
    await this.startSession(s); return true;
  }
  async startSession(s) {
    const r = this.renderer;
    r.xr.setFoveation(this.fov);   // applied to the layer when setSession makes it
    try { await r.xr.setSession(s); } catch (e) { console.warn('VR setSession', e); return; }
    this.setRate(s);
  }
  setRate(s) {
    // Quest standalone 72 Hz, PC VR 90 Hz (or the nearest the headset offers)
    const rates = s.supportedFrameRates; if (!rates || !s.updateTargetFrameRate) return;
    const want = /quest/i.test(this.q.name) ? 72 : 90, list = [...rates];
    const pick = list.includes(want) ? want : list.filter(x => x <= want).sort((a, b) => b - a)[0] || list[0];
    this.rate = pick; s.updateTargetFrameRate(pick).catch(() => {});
  }
  offerButton() {
    if (!navigator.xr || document.getElementById('vrgo')) return;
    Promise.resolve(navigator.xr.isSessionSupported?.('immersive-vr') ?? true).catch(() => false).then(ok => { if (ok && !document.getElementById('vrgo')) this.makeButton(); });   // no headset: no button
  }
  makeButton() {
    const b = document.createElement('button'); b.id = 'vrgo'; b.textContent = 'Enter VR';
    b.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9;padding:12px 18px;font:600 15px system-ui;border-radius:8px;border:1px solid #d4a017;background:#d4a017;color:#111;cursor:pointer';
    b.onclick = async () => { const s = await requestVR(); if (s) { b.remove(); await this.startSession(s); } };
    document.body.appendChild(b);
  }
  onStart() {
    this.presentT = 0; this.recentrePending = true; this.fov = this.q.foveation || 0;
    const ref = this.renderer.xr.getReferenceSpace();
    ref?.addEventListener?.('reset', () => { this.recentrePending = true; });   // system recentre: our seat offset is stale
    this.prevGear = null; this.haveV = false;
  }
  onEnd() {
    this.seat.position.set(0, 0, 0); this.seat.quaternion.identity();
    this.releaseLevers();
    this.hud.mesh.visible = false; this.vig.visible = false; this.input.vrWheel = null; this.held = false; this.selfOn = false;
    this.grab = new WheelGrab(this.radius); this.theta = this.self = 0;   // a later session starts with empty hands
  }
  recentre() { this.recentrePending = true; }
  save() { saveVrOptions(this.opt); }
  // the pause menu (src/ui/pause.js): shown in the headset as an in-world panel (src/xr/vrpanel.js)
  set pause(p) { this._pause = p; if (p && !this.panel && typeof document !== 'undefined') this.panel = new VRPanel(this, p); }
  get pause() { return this._pause; }
  doRecentre(pose) {
    const t = pose.transform, h = this._v.set(t.position.x, t.position.y, t.position.z), qh = this._q.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(qh), yaw = Math.atan2(-f.x, -f.z);
    this.seat.quaternion.setFromAxisAngle(UP, -yaw);
    this.seat.position.copy(h).applyQuaternion(this.seat.quaternion).negate();
    this.seat.updateMatrix(); this.recentrePending = false;
  }
  key(e) {
    if (e === 'VRCam') { this.view = (this.view + 1) % 3; this.chaseInit = false; this.note?.(['Cockpit', 'Chase', 'Bonnet'][this.view] + ' camera'); return true; }
    if (e === 'VRRecentre' || e === 'Home') { this.recentre(); this.note?.('View recentred'); return true; }
    if (e === 'VRHorizon' || e === 'KeyJ') { this.opt.horizon = !this.opt.horizon; saveVrOptions(this.opt); this.note?.('Horizon lock ' + (this.opt.horizon ? 'on' : 'off')); return true; }
    return false;
  }
  // ---- before Input.read: controller poses -> wheel angle -> steering input
  preInput(dt, veh) {
    const r = this.renderer, xr = r.xr;
    if (!xr.isPresenting) { this.input.vrWheel = null; return; }
    this.presentT += dt;
    const frame = xr.getFrame(), ref = xr.getReferenceSpace(); if (!frame || !ref) return;
    if (this.recentrePending && this.presentT > 0.25) { const vp = frame.getViewerPose(ref); if (vp) this.doRecentre(vp); }
    this.seat.updateMatrix();
    const H = this.hands; H.left.ok = H.right.ok = false;
    for (const src of frame.session.inputSources) {
      const h = H[src.handedness]; if (!h || !src.gripSpace) continue;
      const pose = frame.getPose(src.gripSpace, ref); if (!pose) continue;
      const t = pose.transform; h.src = src; h.ok = true;
      const bt = src.gamepad?.buttons;
      h.grip = bt?.[1]?.value ?? 0; h.trigger = bt?.[0]?.value ?? 0;
      h.touch = !!(bt?.[3]?.touched || bt?.[4]?.touched || bt?.[5]?.touched || bt?.[6]?.touched);   // thumb on the stick, A / B or the thumb rest
      // Quest hand tracking: the joints' rotations (reference space; only their relative rotations are used)
      h.joints = src.hand && frame.getJointPose ? this.readJoints(frame, src.hand, ref, h) : null;
      // reference space -> seat -> rig -> car
      h.pc.set(t.position.x, t.position.y, t.position.z).applyMatrix4(this.seat.matrix).applyMatrix4(this.rigInCar);
      h.qc.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w).premultiply(this.seat.quaternion).premultiply(this._q.setFromRotationMatrix(this.rigInCar));
      h.p = h.p || new THREE.Vector3(); h.p.copy(h.pc).applyMatrix4(this.wheelInv);
      // pointing ray (car space) for the in-world pause panel
      const rp = this.panel?.open && src.targetRaySpace ? frame.getPose(src.targetRaySpace, ref) : null;
      if (rp) {
        const r = h.ray || (h.ray = { o: new THREE.Vector3(), d: new THREE.Vector3() }), rt = rp.transform, rq = this._q2 || (this._q2 = new THREE.Quaternion());
        r.o.set(rt.position.x, rt.position.y, rt.position.z).applyMatrix4(this.seat.matrix).applyMatrix4(this.rigInCar);
        rq.set(rt.orientation.x, rt.orientation.y, rt.orientation.z, rt.orientation.w).premultiply(this.seat.quaternion).premultiply(this._q.setFromRotationMatrix(this.rigInCar));
        r.d.set(0, 0, -1).applyQuaternion(rq);
      } else h.ray = null;
    }
    if (this.noWheel || this.view !== 0) { this.input.vrWheel = null; return; }
    this.levers(veh);
    this.seatAdjust(dt, veh);
    // a hand on a lever does not also grab the wheel
    const inp = { left: { grip: H.left.ok && !this.lever.left ? H.left.grip : 0, p: H.left.ok ? H.left.p : null }, right: { grip: H.right.ok && !this.lever.right ? H.right.grip : 0, p: H.right.ok ? H.right.p : null } };
    // nobody holds the wheel: it self-centres (caster) and steers the car until it is near the middle;
    // the stick takes over from there (or at once if the stick is moved)
    const stick = Math.abs(this.input.xrStick || 0) > 0.08;
    let free = this.self;
    if (!this.grab.held) {
      if (stick || !this.selfOn) { free = wheelFromRoad(veh.steer, CAR.maxSteer); this.selfOn = false; }
      else { this.self *= Math.exp(-dt * (1.6 + Math.abs(veh.speed) * 0.1)); free = this.self; if (Math.abs(this.self) < 0.03) this.selfOn = false; }
    }
    const th = this.grab.update(inp, free);
    for (const ev of this.grab.events()) {
      if (ev.type === 'grab') this.pulse(ev.hand, 0.3, 18);
      else if (ev.type === 'lock') this.pulse(ev.hand, 0.7, 35);
      else if (ev.type === 'release' && !this.grab.held) { this.self = this.theta; this.selfOn = true; }
    }
    this.held = this.grab.held; this.theta = th;
    this.input.vrWheel = this.held || this.selfOn ? steerFromWheel(th, veh.speed) : null;
    if (this.held) this.self = th;
  }
  // ---- levers: grab the handbrake / sequential lever knob with a squeeze, move it along the car's axis
  levers(veh) {
    const ctl = this.car.controls; if (!ctl) return;
    const root = this.car.root, knob = this._v;
    let hb = null, sh = null;
    for (const side of ['left', 'right']) {
      const h = this.hands[side], L = this.lever[side];
      if (L) {
        if (!h.ok || h.grip < WHEEL.gripOff) { this.lever[side] = null; continue; }
        const dz = h.pc.z - L.z0;   // car space: + = forward
        if (L.name === 'handbrake') {
          const a = clamp01(L.a0 - dz / LEVER.hbTravel); if (a > 0.98 && L.a < 0.98) this.pulse(side, 0.4, 20); L.a = a; hb = Math.max(hb ?? 0, a);
        } else {
          sh = THREE.MathUtils.clamp(dz / LEVER.shiftShow, -1, 1);
          if (!L.fired && Math.abs(dz) > LEVER.shiftThrow) {   // pull back = upshift (or push, per the option)
            const up = (dz < 0) === (this.opt.seqPull !== false); this.input.ev.push(up ? 'KeyE' : 'KeyQ'); L.fired = true; this.pulse(side, 0.55, 30);
          } else if (L.fired && Math.abs(dz) < LEVER.shiftRearm) L.fired = false;
        }
        continue;
      }
      if (!h.ok || h.grip < WHEEL.gripOn || this.grab.hands[side].held) continue;
      for (const name of ['handbrake', 'shifter']) {
        if (Object.values(this.lever).some(l => l?.name === name)) continue;
        root.worldToLocal(ctl.grip(name, knob));
        if (knob.distanceTo(h.pc) < LEVER.grab) { this.lever[side] = { name, z0: h.pc.z, a0: name === 'handbrake' ? ctl.parts.handbrake.a : 0, a: 0, fired: false }; this.pulse(side, 0.25, 15); break; }
      }
    }
    ctl.hold.handbrake = hb; ctl.hold.shifter = sh;
    this.input.vrHandbrake = hb;
  }
  releaseLevers() {
    this.lever.left = this.lever.right = null; this.input.vrHandbrake = null;
    if (this.car.controls) this.car.controls.hold.handbrake = this.car.controls.hold.shifter = null;
  }
  // ---- seat: right stick up / down = height, left / right = fore / aft, while the car stands in the cockpit view
  // (preInput only calls this in the cockpit view: in the chase view right stick X orbits the camera; not while
  // walking round the car, where it snap-turns). The recentre puts the head at the driver's eye; this is the
  // player's preference from there, saved with the VR options (and the settings' VR tab).
  seatAdjust(dt, veh) {
    const gp = this.hands.right.src?.gamepad, ax = gp?.axes?.[2] || 0, ay = gp?.axes?.[3] || 0, still = Math.abs(veh.speed) < 1 && !this.outside;
    const y = Math.abs(ay) >= 0.5 && Math.abs(ay) >= Math.abs(ax), z = !y && Math.abs(ax) >= 0.5;   // one axis at a time
    if (!still || (!y && !z)) { if (this.seatDirty) { this.seatDirty = false; saveVrOptions(this.opt); } return; }
    if (y) this.opt.seatY = THREE.MathUtils.clamp((this.opt.seatY || 0) - Math.sign(ay) * dt * 0.06, -0.15, 0.15);
    else this.opt.seatZ = THREE.MathUtils.clamp((this.opt.seatZ || 0) + Math.sign(ax) * dt * 0.06, -0.15, 0.15);
    this.seatDirty = true;
    const cm = v => `${v >= 0 ? '+' : ''}${Math.round(v * 100)} cm`;
    this.note?.(y ? `Seat height ${cm(this.opt.seatY)}` : `Seat ${this.opt.seatZ >= 0 ? 'forward' : 'back'} ${cm(this.opt.seatZ)}`, 900);
  }
  // ---- rig: the headset's seated origin is the driver's eye (plus the player's seat adjustment)
  place(veh, dt = 0) {
    const car = this.car, rig = this.rig;
    if (this.view === 1) {   // chase (comfort: heading only, no pitch / roll; position follows with a soft lag)
      const f = this._v.set(0, 0, 1).applyQuaternion(veh.q).setY(0); if (f.lengthSq() < 1e-4) f.set(0, 0, 1); f.normalize();
      const yaw = Math.atan2(f.x, f.z);
      this.chaseYaw = this.chaseInit ? this.chaseYaw + Math.atan2(Math.sin(yaw - this.chaseYaw), Math.cos(yaw - this.chaseYaw)) * (1 - Math.exp(-dt * 4)) : yaw;
      const ax = this.hands.right.src?.gamepad?.axes?.[2] || 0;   // right stick X orbits the camera round the car; it springs back behind when let go
      if (Math.abs(ax) > 0.15) { this.orbit = (this.orbit || 0) - (ax - Math.sign(ax) * 0.15) / 0.85 * dt * 2.2; this.orbitT = 0; }
      else { this.orbitT = (this.orbitT || 0) + dt; if (this.orbitT > 1.5) this.orbit = (this.orbit || 0) * Math.exp(-dt * 1.5); }
      this.orbit = Math.atan2(Math.sin(this.orbit || 0), Math.cos(this.orbit || 0));
      const oy = this.chaseYaw + this.orbit;
      const want = this._hx.set(-Math.sin(oy) * 6.2, 2.1, -Math.cos(oy) * 6.2).add(veh.p);   // eye about 2.6 m over the road, 6 m back
      if (!this.chaseInit) { this.chasePos = (this.chasePos || new THREE.Vector3()).copy(want); this.chaseInit = true; }
      this.chasePos.lerp(want, 1 - Math.exp(-dt * 8)); rig.position.copy(this.chasePos);
      rig.quaternion.setFromAxisAngle(UP, oy + Math.PI).multiply(this._q.setFromAxisAngle(this._hy.set(1, 0, 0), -0.14));   // fixed 8 deg look-down onto the car (no pitch / roll follow: comfort)
    } else {
      const ex = this.view === 2 ? (car.bonnet ? this._hx.copy(car.bonnet) : this._hx.set(0, 0.95 - (car.cogH ?? 0.5), 0.9)) : this._hx.set(car.eye.x, car.eye.y + (this.opt.seatY || 0), car.eye.z + (this.opt.seatZ || 0));
      rig.position.copy(ex).applyQuaternion(veh.q).add(veh.p);
      rig.quaternion.copy(veh.q).multiply(qY180);
    }
    if (this.view === 0 && this.opt.horizon) {   // keep the head level: drop the car's roll, keep its heading and pitch
      const back = this._v.set(0, 0, -1).applyQuaternion(veh.q);   // rig +z = car backward
      if (Math.abs(back.y) < 0.95) { const x = this._hx.crossVectors(UP, back).normalize(), y = this._hy.crossVectors(back, x); rig.quaternion.setFromRotationMatrix(this._m.makeBasis(x, y, back)); }
    }
    rig.updateMatrix();
    // rig in car space (for the hands)
    const carM = this._m2.compose(veh.p, veh.q, this._v.set(1, 1, 1));
    this.rigInCar.copy(carM).invert().multiply(rig.matrix);
  }
  // ---- after car.sync: wheel, the character's hands, HUD, haptics, vignette, foveation
  update(dt, veh, st, road, note) {
    const xr = this.renderer.xr, on = xr.isPresenting;
    this.note = note;
    if (!on) return;
    if (st.phase !== this.lastPhase) { if (st.phase === 'count' && this.lastPhase !== 'count') this.recentre(); this.lastPhase = st.phase; }
    // the visible wheel follows the hands (the car's rack lags them a little)
    if (this.car.sw && (this.held || this.selfOn)) this.car.sw.rotation.z = -this.theta;
    this.updateCrewHands(veh);
    this.hud.mesh.visible = true; this.drawHud(veh, st, road);
    this.haptics(dt, veh);
    this.vignette(dt, veh);
    this.foveation(dt, veh);
    this.panel?.update();
  }
  // tracked hand joints -> quaternions (25, XRHand order = src/people/hands.js JOINTS); null if not all tracked
  readJoints(frame, hand, ref, h) {
    const J = h.jq || (h.jq = JOINTS.map(() => new THREE.Quaternion()));
    for (let i = 0; i < JOINTS.length; i++) {
      const js = hand.get(JOINTS[i]), jp = js && frame.getJointPose(js, ref); if (!jp) return null;
      const o = jp.transform.orientation; J[i].set(o.x, o.y, o.z, o.w);
    }
    return J;
  }
  // where the driver character's hands go: on the rim where the hand holds it, on a lever knob, on the
  // controller (palm centre; grip space -Z runs through the fist, so the fingers point along -Y and the
  // thumb side along -Z) once it is clearly off the wheel, or null: the wheel animation (hand not tracked,
  // or near where the animated hand is on the rim). The animated hand's rim point is the crew's (last frame,
  // it shuffles on big lock); without a crew the home grip at 9 / 3 o'clock on the turning wheel.
  updateCrewHands(veh) {
    const C = this.crew, r = this.radius, W = this.wheelM, root = this.car.root, anim = this.car.crew?.animP;
    C.eye.copy(this.camera.position).applyMatrix4(this.seat.matrix).applyMatrix4(this.rig.matrix);
    const wq = this._q.copy(veh.q);
    for (const side of ['left', 'right']) {
      const h = this.hands[side], gh = this.grab.hands[side], o = this._ch[side];
      C[side] = null; if (!h.ok || this.noWheel) { o.away = false; continue; }
      o.trigger = h.trigger || 0; o.squeeze = h.grip || 0; o.touch = !!h.touch; o.joints = h.joints || null;
      if (gh.held) {   // on the rim, where the hand holds it on the turning wheel
        const a = gh.alpha + this.theta; o.p.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(W); root.localToWorld(o.p); o.rim = true; o.lever = false; o.away = false; C[side] = o; continue;
      }
      const lev = this.lever[side];
      if (!lev) {   // stays on the wheel animation unless the controller is clearly away from that hand's rim point
        if (anim?.[side]) o.anim.copy(anim[side]);
        else { const a = (side === 'left' ? Math.PI : 0) + this.theta; o.anim.set(Math.cos(a) * r, Math.sin(a) * r, 0).applyMatrix4(W); root.localToWorld(o.anim); }
        const d = o.p.copy(h.pc).applyMatrix4(root.matrixWorld).distanceTo(o.anim);
        o.away = o.away ? d > HAND_BACK : d > HAND_OFF;
        if (!o.away) continue;
      }
      if (lev) this.car.controls.grip(lev.name, o.p); else o.p.copy(h.pc).applyMatrix4(root.matrixWorld);
      const hq = this._q2 || (this._q2 = new THREE.Quaternion()); hq.copy(wq).multiply(h.qc);
      o.fingers.set(0, -1, 0).applyQuaternion(hq); o.thumb.set(0, 0, -1).applyQuaternion(hq); o.rim = false; o.lever = !!lev; C[side] = o;
    }
  }
  // for src/car/carModel.js crew.update(): null when not presenting
  crewHands() { return this.renderer.xr.isPresenting && this.view === 0 ? this.crew : null; }
  // ---- HUD
  drawHud(veh, st, road) {
    const H = this.hud, now = performance.now(); if (now - H.t < 60) return;
    const mph = this.units === 'mph', spd = Math.round(Math.abs(veh.speed) * (mph ? 2.236936 : 3.6)), gear = veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : String(veh.gear - 1);
    const pace = (typeof document !== 'undefined' && document.getElementById('pace')?.textContent) || '', msg = (typeof document !== 'undefined' && document.getElementById('note')?.textContent) || '';
    const time = fmt(st.t || 0), prog = `${(veh.s / 1000).toFixed(2)}/${((st.finish || road.L) / 1000).toFixed(1)} km`;
    const sd = st.splitDelta != null && now - st.splitAt < 10000 ? st.splitDelta : null;   // the last split against the best run's (main.js)
    const lights = Math.round(Math.min(1, Math.max(0, (veh.rpm - 4200) / 3200)) * 15);
    const key = [spd, gear, time, prog, pace, msg, lights, st.best, sd].join('|'); if (key === H.key) return;
    H.key = key; H.t = now;
    // layout of a motorsport display (1024 x 398 px = 18 x 7 cm): shift lights across the top, speed |
    // gear | stage time, the call (or a message) in a strip along the bottom
    const x = H.ctx, w = H.cv.width, h = H.cv.height;
    x.fillStyle = '#07090c'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#2a3038'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6);
    for (let i = 0; i < 15; i++) { x.fillStyle = i < lights ? (i >= 12 ? '#ff2a20' : i >= 7 ? '#ffb000' : '#2bff4a') : '#161a1e'; x.fillRect(24 + i * 66, 16, 56, 26); }
    x.textBaseline = 'alphabetic'; x.fillStyle = '#f2f4f6';
    x.textAlign = 'right'; x.font = 'bold 132px ui-monospace,Menlo,monospace'; x.fillText(String(spd), 330, 196);
    x.textAlign = 'left'; x.font = 'bold 30px system-ui,sans-serif'; x.fillStyle = '#8d99a6'; x.fillText(mph ? 'MPH' : 'KM/H', 30, 238);
    x.textAlign = 'center'; x.font = 'bold 190px ui-monospace,Menlo,monospace'; x.fillStyle = lights >= 14 ? '#ff2a20' : '#ffcf4a'; x.fillText(gear, 476, 218);
    x.font = 'bold 26px system-ui,sans-serif'; x.fillStyle = '#8d99a6'; x.fillText(veh.auto ? 'AUTO' : 'SEQ', 476, 250);
    x.textAlign = 'right'; x.fillStyle = '#f2f4f6'; x.font = 'bold 66px ui-monospace,Menlo,monospace'; x.fillText(time, w - 26, 130);
    x.font = 'bold 30px ui-monospace,Menlo,monospace'; x.fillStyle = '#8d99a6'; x.fillText(prog, w - 26, 184);
    if (sd != null) { x.fillStyle = sd < 0 ? '#3ecf6e' : '#ff5a4f'; x.font = 'bold 34px ui-monospace,Menlo,monospace'; x.fillText(`S${st.splitN} ${sd < 0 ? '-' : '+'}${Math.abs(sd).toFixed(2)}`, w - 26, 228); x.fillStyle = '#8d99a6'; x.font = 'bold 30px ui-monospace,Menlo,monospace'; }
    else if (st.best) x.fillText('BEST ' + fmt(st.best), w - 26, 226);
    // the call strip
    x.fillStyle = '#10141a'; x.fillRect(12, 270, w - 24, 116);
    const line = msg || pace;
    if (line) {
      x.textAlign = 'center'; x.fillStyle = msg ? '#f2f4f6' : '#ffcf4a'; let fs = 64; x.font = `bold ${fs}px system-ui,sans-serif`;
      while (x.measureText(line).width > w - 60 && fs > 30) { fs -= 4; x.font = `bold ${fs}px system-ui,sans-serif`; }
      x.fillText(line, w / 2, pace && msg ? 322 : 350);
      if (pace && msg) { x.font = 'bold 40px system-ui,sans-serif'; x.fillStyle = '#ffcf4a'; x.fillText(pace.slice(0, 44), w / 2, 372); }
    }
    H.tex.needsUpdate = true;
  }
  // ---- haptics (Quest Browser: hapticActuators[0].pulse; a new pulse replaces the running one)
  pulse(side, v, ms) {
    if (!this.opt.haptics) return;
    const src = this.hands[side]?.src, gp = src?.gamepad; if (!gp) return;
    const a = gp.hapticActuators?.[0];
    if (a?.pulse) a.pulse(clamp01(v), ms); else gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp01(v), weakMagnitude: clamp01(v) })?.catch?.(() => {});
  }
  impact(k) { const v = 0.35 + k * 0.65, ms = 70 + Math.min(1, k) * 160; this.pulse('left', v, ms); this.pulse('right', v, ms); this.holdOff = Math.max(this.holdOff, ms / 1000); this.vigS = Math.min(0.9, this.vigS + k * 0.5 * (this.opt.vignette ? 1 : 0)); }
  haptics(dt, veh) {
    this.holdOff -= dt;
    if (this.prevGear != null && veh.gear !== this.prevGear) { this.pulse('right', 0.5, 28); this.holdOff = Math.max(this.holdOff, 0.03); }
    this.prevGear = veh.gear;
    // rumble: surface under the front wheels x speed, plus suspension hits and tyre scrub
    let base = 0, hit = 0, scrub = 0, n = 0;
    veh.wheels.forEach((wh, i) => {
      const dL = Math.abs(wh.L - this.prevL[i]) / Math.max(dt, 1e-3); this.prevL[i] = wh.L;
      if (!wh.contact) return;
      if (i < 2) { base += (SURF_RUMBLE[wh.surf] ?? 0.2) * (wh.onRoad ? 1 : 1.6); n++; }
      hit = Math.max(hit, (dL - 0.45) / 2.2); scrub = Math.max(scrub, (wh.slipV || 0) * 0.025);
    });
    if (n) base /= n;
    const sp = Math.min(1, Math.abs(veh.speed) / 22);
    const amp = clamp01(base * (0.25 + 0.75 * sp) * sp + clamp01(hit) * 0.6 + Math.min(0.25, scrub) * sp) * 0.7;
    this.rumbleT -= dt;
    if (this.rumbleT > 0 || this.holdOff > 0) return;
    this.rumbleT = 0.045;
    if (amp < 0.03) return;
    const L = this.grab.hands.left.held, R = this.grab.hands.right.held, any = L || R;
    if (!any || L) this.pulse('left', amp * (any ? 1 : 0.55), 60);
    if (!any || R) this.pulse('right', amp * (any ? 1 : 0.55), 60);
  }
  // ---- comfort vignette on big jolts (landings, crashes, violent roll / pitch rates)
  vignette(dt, veh) {
    const force = this.forceVig || 0;   // getting in (src/ui/entry.js): the edges fade while the view moves, whatever the option
    if (!this.opt.vignette) { this.vigS = 0; this.vig.material.uniforms.s.value = force; this.vig.visible = force > 0.02; return; }
    if (this.haveV && dt > 0) { const a = this._v.copy(veh.v).sub(this.vPrev).divideScalar(dt); this.aS.lerp(a, 1 - Math.exp(-dt / 0.06)); }
    this.vPrev.copy(veh.v); this.haveV = true;
    const fwd = this._m.makeRotationFromQuaternion(veh.q), up = this._hy.setFromMatrixColumn(fwd, 1), yawRate = veh.w.dot(up);
    const rollPitch = Math.sqrt(Math.max(0, veh.w.lengthSq() - yawRate * yawRate));
    const want = Math.min(0.85, clamp01((this.aS.length() - 14) / 24) + clamp01((rollPitch - 1.3) / 3));
    this.vigS += (want - this.vigS) * (1 - Math.exp(-dt * (want > this.vigS ? 14 : 1.6)));
    const s = Math.max(this.vigS, force); this.vig.material.uniforms.s.value = s; this.vig.visible = s > 0.02;
  }
  // ---- fixed foveation from the quality profile, raised while frames are late
  // and with speed: above 100 mph the periphery is a blur anyway, so it is shaded at lower resolution (up to full
  // foveation at 150 mph)
  foveation(dt, veh) {
    const xr = this.renderer.xr, target = 1 / (this.rate || (/quest/i.test(this.q.name) ? 72 : 90));
    this.dtAvg = this.dtAvg ? this.dtAvg * 0.95 + dt * 0.05 : dt;
    const sp = Math.min(1, Math.max(0, ((veh?.v.length() || 0) - 44.7) / 22.3));
    const base = Math.max(this.q.foveation || 0, Math.round(sp * 4) / 4);
    if (this.fov < base) { this.fov = base; xr.setFoveation(this.fov); this.fastT = 0; }
    if (this.dtAvg > target * 1.15) { this.slowT += dt; this.fastT = 0; } else if (this.dtAvg < target * 1.04) { this.fastT += dt; this.slowT = 0; } else { this.slowT = this.fastT = 0; }
    if (this.slowT > 1.5 && this.fov < 1) { this.fov = Math.min(1, this.fov + 0.15); xr.setFoveation(this.fov); this.slowT = 0; }
    else if (this.fastT > 10 && this.fov > base) { this.fov = Math.max(base, this.fov - 0.1); xr.setFoveation(this.fov); this.fastT = 0; }
  }
}

function makeHud() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024 * HUD_H / HUD_W);   // ~5.7 px per mm: crisp at arm's length on Quest 3
  const ctx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false, depthWrite: false, depthTest: false });   // no depth test: stays readable whatever the cockpit model does
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(HUD_W, HUD_H), mat); mesh.name = 'vr-hud'; mesh.renderOrder = 50;
  return { cv, ctx, tex, mesh, key: '', t: 0 };
}
function makeVignette() {
  const geo = new THREE.PlaneGeometry(8, 8);
  const mat = new THREE.ShaderMaterial({
    uniforms: { s: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    vertexShader: 'varying vec2 vD; void main(){ vD = position.xy; gl_Position = projectionMatrix * vec4(position.xy, -1.0, 1.0); }',
    fragmentShader: 'uniform float s; varying vec2 vD; void main(){ float r = length(vD); float inner = mix(1.35, 0.42, s); float a = smoothstep(inner, inner + 0.38, r) * min(1.0, s * 1.6); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
  });
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 999; m.name = 'vr-vignette'; return m;
}
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export { WHEEL };
// menu: VR comfort selects (index.html) <-> saved options
if (typeof document !== 'undefined' && document.getElementById?.('vrHorizon')) {
  const o = vrOptions(), h = document.getElementById('vrHorizon'), v = document.getElementById('vrVignette');
  h.value = o.horizon ? '1' : '0'; if (v) v.value = o.vignette ? '1' : '0';
  const save = () => saveVrOptions({ ...vrOptions(), horizon: h.value === '1', vignette: !v || v.value === '1' });
  h.onchange = save; if (v) v.onchange = save;
}
