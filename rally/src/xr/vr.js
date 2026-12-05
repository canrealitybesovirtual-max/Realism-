// VR seat: session start (frame rate, foveation), seated recentre, rig placement (horizon lock),
// the grabbable steering wheel, a world-space dash HUD, controller haptics and a jolt vignette.
// main.js owns the loop; it calls preInput() before Input.read(), place() for the rig, update()
// after car.sync(), impact() per crash, key() per input event.
import * as THREE from 'three';
import { WheelGrab, WHEEL, steerFromWheel, wheelFromRoad } from './wheel.js';
import { CAR } from '../car/vehicle.js';

const OPT_KEY = 'rally.vr';
const DEF = { horizon: false, vignette: true, haptics: true };
export function vrOptions() { try { return { ...DEF, ...JSON.parse(localStorage.getItem(OPT_KEY) || '{}') }; } catch { return { ...DEF }; } }
export function saveVrOptions(o) { try { localStorage.setItem(OPT_KEY, JSON.stringify(o)); } catch { /* private mode */ } }
const SESSION_INIT = { optionalFeatures: ['local-floor', 'hand-tracking', 'layers'] };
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
// dash display, relative to the driver's eye (car space): toward the centre, down, forward
const HUD_POS = { dx: 0.33, dy: -0.1, dz: 0.6 };
const clamp01 = x => x < 0 ? 0 : x > 1 ? 1 : x;

export class VRSeat {
  constructor({ renderer, rig, camera, scene, car, q, input, noWheel = false }) {
    Object.assign(this, { renderer, rig, camera, car, q, input, noWheel });
    this._v = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4(); this._m2 = new THREE.Matrix4(); this._hx = new THREE.Vector3(); this._hy = new THREE.Vector3();
    this.opt = vrOptions();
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
    // gloves (children of the car, so they ride with it)
    this.gloves = {}; for (const side of ['left', 'right']) { const g = makeGlove(side); g.visible = false; car.root.add(g); this.gloves[side] = g; }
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
    const r = this.renderer; let s = req ? await req : null;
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
    for (const g of Object.values(this.gloves)) g.visible = false;
    this.hud.mesh.visible = false; this.vig.visible = false; this.input.vrWheel = null; this.held = false; this.selfOn = false;
    this.grab = new WheelGrab(this.radius); this.theta = this.self = 0;   // a later session starts with empty hands
  }
  recentre() { this.recentrePending = true; }
  doRecentre(pose) {
    const t = pose.transform, h = this._v.set(t.position.x, t.position.y, t.position.z), qh = this._q.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(qh), yaw = Math.atan2(-f.x, -f.z);
    this.seat.quaternion.setFromAxisAngle(UP, -yaw);
    this.seat.position.copy(h).applyQuaternion(this.seat.quaternion).negate();
    this.seat.updateMatrix(); this.recentrePending = false;
  }
  key(e) {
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
      h.grip = src.gamepad?.buttons?.[1]?.value ?? 0;
      // reference space -> seat -> rig -> car
      h.pc.set(t.position.x, t.position.y, t.position.z).applyMatrix4(this.seat.matrix).applyMatrix4(this.rigInCar);
      h.qc.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w).premultiply(this.seat.quaternion).premultiply(this._q.setFromRotationMatrix(this.rigInCar));
      h.p = h.p || new THREE.Vector3(); h.p.copy(h.pc).applyMatrix4(this.wheelInv);
    }
    const inp = { left: { grip: H.left.ok ? H.left.grip : 0, p: H.left.ok ? H.left.p : null }, right: { grip: H.right.ok ? H.right.grip : 0, p: H.right.ok ? H.right.p : null } };
    if (this.noWheel) { this.input.vrWheel = null; return; }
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
  // ---- rig: the headset's seated origin is the driver's eye
  place(veh) {
    const car = this.car, rig = this.rig;
    rig.position.copy(car.eye).applyQuaternion(veh.q).add(veh.p);
    rig.quaternion.copy(veh.q).multiply(qY180);
    if (this.opt.horizon) {   // keep the head level: drop the car's roll, keep its heading and pitch
      const back = this._v.set(0, 0, -1).applyQuaternion(veh.q);   // rig +z = car backward
      if (Math.abs(back.y) < 0.95) { const x = this._hx.crossVectors(UP, back).normalize(), y = this._hy.crossVectors(back, x); rig.quaternion.setFromRotationMatrix(this._m.makeBasis(x, y, back)); }
    }
    rig.updateMatrix();
    // rig in car space (for the hands)
    const carM = this._m2.compose(veh.p, veh.q, this._v.set(1, 1, 1));
    this.rigInCar.copy(carM).invert().multiply(rig.matrix);
  }
  // ---- after car.sync: wheel and gloves, HUD, haptics, vignette, foveation
  update(dt, veh, st, road, note) {
    const xr = this.renderer.xr, on = xr.isPresenting;
    this.note = note;
    if (!on) return;
    if (st.phase !== this.lastPhase) { if (st.phase === 'count' && this.lastPhase !== 'count') this.recentre(); this.lastPhase = st.phase; }
    // the visible wheel follows the hands (the car's rack lags them a little)
    if (this.car.sw && (this.held || this.selfOn)) this.car.sw.rotation.z = -this.theta;
    this.updateGloves();
    this.hud.mesh.visible = true; this.drawHud(veh, st, road);
    this.haptics(dt, veh);
    this.vignette(dt, veh);
    this.foveation(dt);
  }
  updateGloves() {
    const r = this.radius, W = this.wheelM;
    for (const side of ['left', 'right']) {
      const g = this.gloves[side], h = this.hands[side], gh = this.grab.hands[side];
      g.visible = h.ok; if (!h.ok) continue;
      if (gh.held && !this.noWheel) {   // on the rim, palm to the hub, fingers round the rim
        const a = gh.alpha + this.theta;
        // glove frame: x along the rim tangent, y out from the hub (palm, -y, on the rim), z toward the driver
        g.position.set(Math.cos(a) * (r + 0.02), Math.sin(a) * (r + 0.02), 0.01).applyMatrix4(W);
        g.quaternion.copy(this.wheelQ).multiply(this._q.setFromAxisAngle(this._v.set(0, 0, 1), a - Math.PI / 2));
      } else { g.position.copy(h.pc); g.quaternion.copy(h.qc); }
    }
  }
  // ---- HUD
  drawHud(veh, st, road) {
    const H = this.hud, now = performance.now(); if (now - H.t < 60) return;
    const kmh = Math.round(Math.abs(veh.speed) * 3.6), gear = veh.gear === 0 ? 'R' : veh.gear === 1 ? 'N' : String(veh.gear - 1);
    const pace = (typeof document !== 'undefined' && document.getElementById('pace')?.textContent) || '', msg = (typeof document !== 'undefined' && document.getElementById('note')?.textContent) || '';
    const time = fmt(st.t || 0), prog = `${(veh.s / 1000).toFixed(2)} / ${(road.L / 1000).toFixed(1)} km`;
    const key = [kmh, gear, time, prog, pace, msg, Math.round(veh.rpm / 250)].join('|'); if (key === H.key) return;
    H.key = key; H.t = now;
    const x = H.ctx, w = H.cv.width, h = H.cv.height;
    x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(6,8,11,0.82)'; roundRect(x, 4, 4, w - 8, h - 8, 28); x.fill();
    x.strokeStyle = 'rgba(212,160,23,0.6)'; x.lineWidth = 3; x.stroke();
    // rpm bar
    const f = Math.min(1, veh.rpm / 7600); for (let i = 0; i < 24; i++) { x.fillStyle = i / 24 < f ? (i > 20 ? '#ff3b30' : i > 16 ? '#ffc400' : '#3ccf5a') : '#1c2228'; x.fillRect(34 + i * 40, 26, 32, 22); }
    x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillStyle = '#f2f4f6';
    x.font = 'bold 150px ui-monospace,monospace'; x.fillText(String(kmh), 30, 205);
    x.font = '36px system-ui,sans-serif'; x.fillStyle = '#8d99a6'; x.fillText('km/h', 34, 248);
    x.textAlign = 'center'; x.font = 'bold 150px ui-monospace,monospace'; x.fillStyle = '#ffcf4a'; x.fillText(gear + (veh.auto ? '' : ''), 470, 205);
    x.font = '30px system-ui'; x.fillStyle = '#8d99a6'; x.fillText(veh.auto ? 'auto' : 'manual', 470, 248);
    x.textAlign = 'right'; x.fillStyle = '#f2f4f6'; x.font = 'bold 76px ui-monospace,monospace'; x.fillText(time, w - 30, 150);
    x.font = '34px ui-monospace,monospace'; x.fillStyle = '#8d99a6'; x.fillText(prog, w - 30, 205);
    if (st.best) x.fillText('best ' + fmt(st.best), w - 30, 248);
    // pacenote / message strip
    x.textAlign = 'center'; const line = msg || pace;
    if (line) { x.fillStyle = msg ? '#f2f4f6' : '#ffcf4a'; let fs = 70; x.font = `bold ${fs}px system-ui,sans-serif`; while (x.measureText(line).width > w - 60 && fs > 30) { fs -= 4; x.font = `bold ${fs}px system-ui,sans-serif`; } x.fillText(line, w / 2, 360); }
    if (pace && msg) { x.font = 'bold 46px system-ui'; x.fillStyle = '#ffcf4a'; x.fillText(pace.slice(0, 40), w / 2, 440); }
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
    if (!this.opt.vignette) { this.vig.visible = false; this.vigS = 0; return; }
    if (this.haveV && dt > 0) { const a = this._v.copy(veh.v).sub(this.vPrev).divideScalar(dt); this.aS.lerp(a, 1 - Math.exp(-dt / 0.06)); }
    this.vPrev.copy(veh.v); this.haveV = true;
    const fwd = this._m.makeRotationFromQuaternion(veh.q), up = this._hy.setFromMatrixColumn(fwd, 1), yawRate = veh.w.dot(up);
    const rollPitch = Math.sqrt(Math.max(0, veh.w.lengthSq() - yawRate * yawRate));
    const want = Math.min(0.85, clamp01((this.aS.length() - 14) / 24) + clamp01((rollPitch - 1.3) / 3));
    this.vigS += (want - this.vigS) * (1 - Math.exp(-dt * (want > this.vigS ? 14 : 1.6)));
    this.vig.material.uniforms.s.value = this.vigS; this.vig.visible = this.vigS > 0.02;
  }
  // ---- fixed foveation from the quality profile, raised while frames are late
  foveation(dt) {
    const xr = this.renderer.xr, target = 1 / (this.rate || (/quest/i.test(this.q.name) ? 72 : 90));
    this.dtAvg = this.dtAvg ? this.dtAvg * 0.95 + dt * 0.05 : dt;
    const base = this.q.foveation || 0;
    if (this.dtAvg > target * 1.15) { this.slowT += dt; this.fastT = 0; } else if (this.dtAvg < target * 1.04) { this.fastT += dt; this.slowT = 0; } else { this.slowT = this.fastT = 0; }
    if (this.slowT > 1.5 && this.fov < 1) { this.fov = Math.min(1, this.fov + 0.15); xr.setFoveation(this.fov); this.slowT = 0; }
    else if (this.fastT > 10 && this.fov > base) { this.fov = Math.max(base, this.fov - 0.1); xr.setFoveation(this.fov); this.fastT = 0; }
  }
}

// glove: palm underside -y, fingers toward -z curling down, cuff toward +z
function makeGlove(side) {
  const g = new THREE.Group(); g.name = 'vr-glove-' + side;
  const m = new THREE.MeshStandardMaterial({ color: 0x1b1d21, roughness: 0.8 }), acc = new THREE.MeshStandardMaterial({ color: 0xb51f1f, roughness: 0.6 });
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.028, 0.085), m); palm.position.set(0, 0, 0.01); g.add(palm);
  const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.024, 0.06), m); fingers.position.set(0, -0.012, -0.055); fingers.rotation.x = 0.6; g.add(fingers);
  const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.05), m); thumb.position.set(side === 'left' ? 0.045 : -0.045, 0, -0.01); thumb.rotation.y = side === 'left' ? -0.5 : 0.5; g.add(thumb);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.06, 12), m); cuff.rotation.x = Math.PI / 2; cuff.scale.set(1, 1, 0.75); cuff.position.set(0, 0.004, 0.075); g.add(cuff);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0385, 0.0385, 0.012, 12), acc); band.rotation.x = Math.PI / 2; band.scale.set(1, 1, 0.75); band.position.set(0, 0.004, 0.05); g.add(band);
  return g;
}
function makeHud() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 480;
  const ctx = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, fog: false, depthWrite: false, depthTest: false });   // no depth test: stays readable whatever the cockpit model does
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.15), mat); mesh.name = 'vr-hud'; mesh.renderOrder = 50;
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
function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export { WHEEL };
// menu: VR comfort selects (index.html) <-> saved options
if (typeof document !== 'undefined' && document.getElementById?.('vrHorizon')) {
  const o = vrOptions(), h = document.getElementById('vrHorizon'), v = document.getElementById('vrVignette');
  h.value = o.horizon ? '1' : '0'; if (v) v.value = o.vignette ? '1' : '0';
  const save = () => saveVrOptions({ ...vrOptions(), horizon: h.value === '1', vignette: !v || v.value === '1' });
  h.onchange = save; if (v) v.onchange = save;
}
