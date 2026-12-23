// Keyboard, gamepad and VR controller input -> {throttle, brake, steer, handbrake, clutch} + events.
// VR wheel steering comes from src/xr/vr.js through this.vrWheel (null = not steering).
// clutch is the engagement (1 = pedal up), as veh.in.clutch; it only matters with the auto clutch off.
//
// Steering from keys and sticks is shaped by the player's settings (src/ui/settings.js; the VR
// thumbstick has its own set): deadzone, sensitivity (stick travel to full lock), linearity (response
// curve exponent: > 1 = finer near the centre), less lock at speed (passed on as steerAt, the lock factor:
// src/car/vehicle.js gives the lock back as the car slides, so a slide can always be caught), and a slew limit: the output turns
// toward the target no faster than the steering rate and comes back no faster than the return rate
// (a stick flicked to full lock is a hand turning a wheel, not a step). The VR wheel goes straight
// through (the hands are the rate limit). Pedals from triggers follow the throttle / brake curves.
import { settings } from './ui/settings.js';

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
// stick axis -> shaped steering target (left positive)
function shape(ax, dead, sens, lin) {
  const a = Math.abs(ax); if (a <= dead) return 0;
  const n = Math.min(1, (a - dead) / (1 - dead) * sens);
  return -Math.sign(ax) * Math.pow(n, lin);
}
// move cur toward tgt at most `rate` per second (toward the centre or past it: `ret`)
function slew(cur, tgt, dt, rate, ret) {
  const back = Math.abs(tgt) < Math.abs(cur) || tgt * cur < 0;
  const d = tgt - cur, m = (back ? ret : rate) * dt;
  return cur + clamp(d, -m, m);
}
const pedal = (v, curve) => v <= 0 ? 0 : Math.pow(Math.min(1, v), curve);

// Stick / keys: the share of the lock left at a speed (m/s). The setting k comes in over the first 144 km/h; faster
// still the lock goes on falling as 1 / speed (a real wheel moves a few degrees at 300 km/h; the whole lock a stick
// kept from 144 up put 5 % of its travel past the tyres' limit there).
const lockAt = (speed, k) => { const v = Math.abs(speed) / 40; return v < 1 ? 1 - k * v : (1 - k) / v; };
export class Input {
  constructor() {
    this.k = new Set(); this.ev = []; this.steerK = 0; this.steerP = 0; this.steerX = 0; this.vrWheel = null; this.xrStick = 0; this.clutchK = 0;
    addEventListener('keydown', e => { if (e.repeat) return; this.k.add(e.code); this.ev.push(e.code); });
    addEventListener('keyup', e => this.k.delete(e.code));
    addEventListener('blur', () => this.k.clear());
    this.padPrev = [];
  }
  // speed: the car's forward speed (m/s), for speed-sensitive steering
  read(dt, xr, speed = 0) {
    const S = settings, k = this.k, o = { throttle: 0, brake: 0, steer: 0, handbrake: 0, clutch: 1, direct: false, steerAt: 1 };
    const atSpeed = lockAt(speed, S.steerSpeed);
    // keyboard: a hand on a wheel (rate-limited), self-centring at the return rate
    const L = k.has('KeyA') || k.has('ArrowLeft'), R = k.has('KeyD') || k.has('ArrowRight');
    this.steerK = slew(this.steerK, ((L ? 1 : 0) - (R ? 1 : 0)) * Math.min(1, S.steerSens), dt, S.steerRate, S.steerReturn);
    o.steer = this.steerK; o.steerAt = atSpeed;
    o.throttle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0; o.brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0; o.handbrake = k.has('Space') ? 1 : 0;
    this.clutchK = slew(this.clutchK, k.has('ShiftLeft') ? 1 : 0, dt, 6, 2.5);   // the foot comes up slower than it goes down
    let clutchPedal = this.clutchK;
    for (const p of navigator.getGamepads?.() || []) {
      if (!p || p.mapping !== 'standard') continue;
      const b = i => p.buttons[i]?.value || 0;
      const tgt = shape(p.axes[0] || 0, S.steerDead, S.steerSens, S.steerLin);
      this.steerP = slew(this.steerP, tgt, dt, S.steerRate, S.steerReturn);
      if (Math.abs(this.steerP) > 0.005 || tgt !== 0) o.steer = this.steerP;
      o.throttle = Math.max(o.throttle, pedal(b(7), S.throttleCurve)); o.brake = Math.max(o.brake, pedal(b(6), S.brakeCurve)); o.handbrake = Math.max(o.handbrake, b(2));
      clutchPedal = Math.max(clutchPedal, b(4));   // LB
      const pr = this.padPrev; [[0, 'KeyE'], [1, 'KeyQ'], [3, 'KeyC'], [8, 'KeyR'], [9, 'Escape']].forEach(([i, code]) => { const d = b(i) > 0.5; if (d && !pr[i]) this.ev.push(code); pr[i] = d; });
      this.tapHold('dp', b(12) > 0.5, dt, 'KeyL', 'KeyH');   // D-pad up: tap lamps, hold high beam (src/car/lights.js)
    }
    o.clutch = 1 - clutchPedal;
    if (xr) Object.assign(o, this.readXR(xr, o, dt, speed));
    return o;
  }
  // VR controllers (xr-standard mapping: 0 trigger, 1 squeeze, 3 stick click, 4 A / X, 5 B / Y).
  // The squeezes belong to the steering wheel (src/xr/vr.js sets vrWheel while it steers).
  // Right: trigger throttle, A gear up, B gear down, stick click recentre the view.
  // Left: trigger brake, X handbrake, Y reset to road (hold: pause panel), stick click horizon lock, stick steers when
  // nobody holds the wheel (its own deadzone / sensitivity / curve / rate settings); stick forward: lamps (tap) / high beam (hold).
  readXR(xr, o, dt = 1 / 72, speed = 0) {
    const s = xr.getSession?.(); if (!s) return o;
    const S = settings;
    this.xrStick = 0;
    const edge = (key, down, code) => { if (down && !this[key]) this.ev.push(code); this[key] = down; };
    let stickTgt = null;
    for (const src of s.inputSources) {
      const gp = src.gamepad; if (!gp) continue; const b = i => gp.buttons[i]?.value || 0;
      if (src.handedness === 'right') { o.throttle = Math.max(o.throttle, pedal(b(0), S.throttleCurve)); edge('xa', b(4) > 0.5, 'KeyE'); edge('xb', b(5) > 0.5, 'KeyQ'); const rs = b(3) > 0.5; if (rs) { this.rsT = (this.rsT || 0) + dt; if (this.rsT >= 0.6 && !this.rsHeld) { this.rsHeld = true; this.ev.push('VRRecentre'); } } else { if (this.rsT > 0 && !this.rsHeld) this.ev.push('VRCam'); this.rsT = 0; this.rsHeld = false; } }   // right stick click: tap = next camera, hold 0.6 s = recentre
      if (src.handedness === 'left') {
        o.brake = Math.max(o.brake, pedal(b(0), S.brakeCurve)); o.handbrake = Math.max(o.handbrake, b(4));
        const ax = gp.axes[2] || 0; this.xrStick = ax;
        stickTgt = shape(ax, S.vrSteerDead, S.vrSteerSens, S.vrSteerLin);
        // Y: a tap resets to the road (on release), held 0.6 s opens the in-world pause panel (src/xr/vrpanel.js)
        const y = b(5) > 0.5; if (y) { this.yT = (this.yT || 0) + dt; if (this.yT >= 0.6 && !this.yMenu) { this.yMenu = true; this.ev.push('VRMenu'); } } else { if (this.yT > 0 && !this.yMenu) this.ev.push('KeyR'); this.yT = 0; this.yMenu = false; }
        edge('xls', b(3) > 0.5, 'VRHorizon');
        // stick pushed forward (not sideways: that steers): tap lamps, hold high beam (src/car/lights.js)
        const ay = gp.axes[3] || 0; this.tapHold('lsf', ay < (this.lsf ? -0.55 : -0.8) && Math.abs(ax) < 0.5, dt, 'VRLamp', 'VRLampHigh');
      }
    }
    if (this.vrHandbrake != null) o.handbrake = Math.max(o.handbrake, this.vrHandbrake);   // a VR hand on the handbrake lever (src/xr/vr.js)
    o.direct = this.vrWheel != null;   // the vehicle's counter-steer assist stays out of a hand-held wheel
    if (this.vrWheel != null) { o.steer = this.vrWheel; o.steerAt = 1; this.steerX = this.vrWheel; }   // hands on the wheel: direct
    else if (stickTgt != null) {
      this.steerX = slew(this.steerX, stickTgt, dt, S.vrSteerRate, S.vrSteerReturn);
      if (Math.abs(this.steerX) > 0.005 || stickTgt !== 0) { o.steer = this.steerX; o.steerAt = lockAt(speed, S.vrSteerSpeed); }
    }
    return o;
  }
  // a control with a tap (on release) and a hold (0.5 s) action
  tapHold(key, down, dt, tap, hold) {
    if (down) { this[key + 'T'] = (this[key + 'T'] || 0) + dt; if (this[key + 'T'] >= 0.5 && !this[key + 'H']) { this[key + 'H'] = true; this.ev.push(hold); } }
    else { if (this[key + 'T'] > 0 && !this[key + 'H']) this.ev.push(tap); this[key + 'T'] = 0; this[key + 'H'] = false; }
    this[key] = down;
  }
  events() { const e = this.ev; this.ev = []; return e; }
}
