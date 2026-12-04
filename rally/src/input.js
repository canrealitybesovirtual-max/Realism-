// Keyboard, gamepad and VR controller input -> {throttle, brake, steer, handbrake} + events.
// VR wheel steering comes from src/xr/vr.js through this.vrWheel (null = not steering).
export class Input {
  constructor() {
    this.k = new Set(); this.ev = []; this.steerK = 0; this.vrWheel = null; this.xrStick = 0;
    addEventListener('keydown', e => { if (e.repeat) return; this.k.add(e.code); this.ev.push(e.code); });
    addEventListener('keyup', e => this.k.delete(e.code));
    addEventListener('blur', () => this.k.clear());
    this.padPrev = [];
  }
  read(dt, xr) {
    const k = this.k, o = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    const L = k.has('KeyA') || k.has('ArrowLeft'), R = k.has('KeyD') || k.has('ArrowRight');
    // keyboard steering ramps like a hand on a wheel, and self-centres
    const tgt = (L ? 1 : 0) - (R ? 1 : 0);
    this.steerK += (tgt - this.steerK) * Math.min(1, dt * (tgt === 0 ? 6 : 3.2));
    o.steer = this.steerK;
    o.throttle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0; o.brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0; o.handbrake = k.has('Space') ? 1 : 0;
    for (const p of navigator.getGamepads?.() || []) {
      if (!p || p.mapping !== 'standard') continue;
      const b = i => p.buttons[i]?.value || 0, ax = p.axes[0] || 0, dz = Math.abs(ax) < 0.06 ? 0 : (ax - Math.sign(ax) * 0.06) / 0.94;
      if (Math.abs(dz) > 0.01) o.steer = -Math.sign(dz) * Math.pow(Math.abs(dz), 1.4);
      o.throttle = Math.max(o.throttle, b(7)); o.brake = Math.max(o.brake, b(6)); o.handbrake = Math.max(o.handbrake, b(2));
      const pr = this.padPrev; [[0, 'KeyE'], [1, 'KeyQ'], [3, 'KeyC'], [8, 'KeyR'], [9, 'Escape']].forEach(([i, code]) => { const d = b(i) > 0.5; if (d && !pr[i]) this.ev.push(code); pr[i] = d; });
    }
    if (xr) Object.assign(o, this.readXR(xr, o));
    return o;
  }
  // VR controllers (xr-standard mapping: 0 trigger, 1 squeeze, 3 stick click, 4 A / X, 5 B / Y).
  // The squeezes belong to the steering wheel (src/xr/vr.js sets vrWheel while it steers).
  // Right: trigger throttle, A gear up, B gear down, stick click recentre the view.
  // Left: trigger brake, X handbrake, Y reset to road, stick click horizon lock, stick steers when
  // nobody holds the wheel.
  readXR(xr, o) {
    const s = xr.getSession?.(); if (!s) return o;
    this.xrStick = 0;
    const edge = (key, down, code) => { if (down && !this[key]) this.ev.push(code); this[key] = down; };
    for (const src of s.inputSources) {
      const gp = src.gamepad; if (!gp) continue; const b = i => gp.buttons[i]?.value || 0;
      if (src.handedness === 'right') { o.throttle = Math.max(o.throttle, b(0)); edge('xa', b(4) > 0.5, 'KeyE'); edge('xb', b(5) > 0.5, 'KeyQ'); edge('xrs', b(3) > 0.5, 'VRRecentre'); }
      if (src.handedness === 'left') {
        o.brake = Math.max(o.brake, b(0)); o.handbrake = Math.max(o.handbrake, b(4));
        const ax = gp.axes[2] || 0; this.xrStick = ax;
        if (Math.abs(ax) > 0.08 && this.vrWheel == null) o.steer = -Math.sign(ax) * Math.pow((Math.abs(ax) - 0.08) / 0.92, 1.3);
        edge('xy', b(5) > 0.5, 'KeyR'); edge('xls', b(3) > 0.5, 'VRHorizon');
      }
    }
    if (this.vrWheel != null) o.steer = this.vrWheel;
    return o;
  }
  events() { const e = this.ev; this.ev = []; return e; }
}
