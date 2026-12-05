// VR steering wheel grab (pure maths, no three / DOM, so Node can test it).
// Hands are given in the wheel's own frame: origin at the hub, +z along the column toward the
// driver, +x to the driver's right, +y up the wheel face. A wheel angle theta > 0 is counter-
// clockwise as the driver sees it (= steering left), the same sign as the vehicle's steer input.
// One hand: the wheel follows that hand's angle around the hub. Two hands: the wheel follows the
// angle of the line between the hands (does not depend on where the hub is, so a small recentre
// error does not bias the steering). Hands that reach the lock slip on the rim (re-anchored).

// Steering ratio: the cockpit wheel turns 2.4 rad (137 deg) each side at full lock (CAR.maxSteer
// at the road wheels), the same mapping src/car/carModel.js uses for the visible wheel
// (sw.rotation.z = -veh.steer / CAR.maxSteer * 2.4): about 275 deg lock to lock, a quick rally rack.
export const WHEEL = {
  lock: 2.4,           // rad of wheel rotation at full lock, each side
  grabBand: 0.085,     // m: a closed hand within this of the rim centre line grabs it
  grabDepth: 0.11,     // m: and within this of the wheel plane
  pullOff: 0.26,       // m: a held hand this far from the rim lets go (no wheel on a stretched arm)
  gripOn: 0.6, gripOff: 0.35,   // squeeze value hysteresis
};

const TAU = Math.PI * 2;
export const wrapPi = a => a - TAU * Math.floor((a + Math.PI) / TAU);
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const smooth01 = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// The vehicle (src/car/vehicle.js step()) scales the steer input down with speed:
// road angle = steer * maxSteer * (1 - min(0.45, |v| / 90)). A real wheel has a fixed ratio, so
// the VR wheel divides that factor out: road angle = theta / lock * maxSteer at every speed (up to
// the vehicle's own limit). Keep in step with vehicle.js.
export const speedFactor = speed => 1 - Math.min(0.45, Math.abs(speed) / 90);
export const steerFromWheel = (theta, speed, lock = WHEEL.lock) => clamp(theta / lock / speedFactor(speed), -1, 1);
// What the wheel shows for a road-wheel angle (the car's current steering).
export const wheelFromRoad = (roadSteer, maxSteer, lock = WHEEL.lock) => roadSteer / maxSteer * lock;

export class WheelGrab {
  constructor(radius = 0.17, opts = {}) {
    this.o = { ...WHEEL, ...opts }; this.r = radius;
    this.theta = 0;                 // wheel angle (rad)
    this.hands = {}; for (const h of ['left', 'right']) this.hands[h] = { held: false, phi: 0, u: 0, du: 0, off: 0, d: 0, alpha: 0 };
    this.pair = { u: 0, prev: 0, off: 0, on: false };
    this.mode = '';                 // '', 'left', 'right', 'both'
    this.ev = [];                   // { type: 'grab' | 'release' | 'lock', hand }
    this.atLock = false;
  }
  get held() { return this.hands.left.held || this.hands.right.held; }
  // distance of a point to the rim centre line (a circle of radius r in the z = 0 plane)
  rimDist(p) { const rho = Math.hypot(p.x, p.y); return Math.hypot(rho - this.r, p.z); }
  canGrab(p) { const rho = Math.hypot(p.x, p.y); return Math.abs(rho - this.r) < this.o.grabBand && Math.abs(p.z) < this.o.grabDepth; }
  // input: { left: { grip: 0..1, p: {x,y,z} | null }, right: ... }; free: wheel angle to show when nobody holds it
  update(input, free = this.theta) {
    const o = this.o, H = this.hands;
    // grab / release
    for (const side of ['left', 'right']) {
      const h = H[side], i = input[side] || {}, p = i.p;
      if (h.held) {
        if (!p || (i.grip ?? 0) < o.gripOff || this.rimDist(p) > o.pullOff) { h.held = false; this.ev.push({ type: 'release', hand: side }); }
      } else if (p && (i.grip ?? 0) > o.gripOn && this.canGrab(p)) { h.held = true; h.phi = Math.atan2(p.y, p.x); h.u = h.phi; this.ev.push({ type: 'grab', hand: side }); }
    }
    // unwrapped hand angles. A tracked hand near the hub has no usable angle (a 1 mm move there
    // swings atan2 by radians, and a hand pushed through the hub would flip the wheel half a turn):
    // its angle steps count less and less inside 0.6 r and not at all inside 0.3 r.
    for (const side of ['left', 'right']) {
      const h = H[side], p = input[side]?.p; h.du = 0; if (!h.held || !p) continue;
      const a = Math.atan2(p.y, p.x); h.d = Math.hypot(p.x, p.y);
      h.du = wrapPi(a - h.phi) * smooth01((h.d - 0.3 * this.r) / (0.3 * this.r)); h.u += h.du; h.phi = a;
    }
    const both = H.left.held && H.right.held, mode = both ? 'both' : H.left.held ? 'left' : H.right.held ? 'right' : '';
    if (both) {   // the line between the hands; with the hands close together its angle is noise, so it fades to the hands' own mean
      const L = input.left.p, R = input.right.p, a = Math.atan2(R.y - L.y, R.x - L.x), sep = Math.hypot(R.x - L.x, R.y - L.y);
      if (this.mode !== 'both') { this.pair.u = a; this.pair.prev = a; }
      else { const k = smooth01((sep - 0.04) / 0.12); this.pair.u += k * wrapPi(a - this.pair.prev) + (1 - k) * 0.5 * (H.left.du + H.right.du); this.pair.prev = a; }
    }
    if (mode !== this.mode) {   // hands changed: re-anchor so the wheel does not jump
      if (mode === 'both') this.pair.off = this.theta - this.pair.u;
      else if (mode) H[mode].off = this.theta - H[mode].u;
      this.mode = mode;
    }
    let th = mode === 'both' ? this.pair.u + this.pair.off : mode ? H[mode].u + H[mode].off : free;
    // the steering lock: hands slip on the rim past it
    const lim = o.lock, hit = Math.abs(th) > lim;
    if (hit) {
      th = clamp(th, -lim, lim);
      if (mode === 'both') this.pair.off = th - this.pair.u; else if (mode) H[mode].off = th - H[mode].u;
      if (!this.atLock && mode) this.ev.push({ type: 'lock', hand: mode });
    }
    this.atLock = hit && !!mode;
    this.theta = th;
    for (const side of ['left', 'right']) { const h = H[side]; if (h.held) h.alpha = h.u - th; }   // where the hand sits on the rim, in the turning wheel's frame
    return th;
  }
  events() { const e = this.ev; this.ev = []; return e; }
}
