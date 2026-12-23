// Driver aids, run inside Vehicle.step() at 240 Hz (src/car/vehicle.js). Each has a level:
// 0 off, 1 low (rally setting: lets the car slide, steps in late), 2 high (road-car setting).
//   tc     traction control: cuts engine torque (ignition) while a driven wheel spins past the tyre's
//          peak slip; at a launch it meters the auto clutch's bite instead (tqLim, N m)
//   abs    anti-lock brakes: dumps and reapplies each wheel's brake pressure around peak slip
//   esc    stability: yaw rate against the steering's reference; brakes the outer front wheel on
//          oversteer, the inner rear on understeer, and trims the throttle
//   brake  timed corner braking: the speed the road allows here (corner speeds from the road's
//          curvature and crests, the same curvature the pacenotes are called from, with braking
//          distances worked back from each corner at this car's grip) against the car's speed;
//          brakes from the right point (high) or only when the driver is clearly late (low). Also
//          drives the HUD cue: cue 1 = braking point within ~1.5 s, 2 = brake now; cueDist (m).
//   cs     counter-steer assist (pads, keys, VR stick; never the VR wheel: veh.in.direct): once the tail is
//          out, vehicle.js adds the angle that points the front wheels along the front axle's path, as a
//          castoring wheel does under its self-aligning torque, faded in over a band of tail-out angle csA (rad):
//          low from about 11 to 23 deg (big slides only), high from 6 to 13 deg. Always the full angle: a part of it
//          leaves the fronts at their peak slip on tarmac, which pulls the nose in further.
//   autoClutch  true: the ECU launches and stops the car; false: the clutch pedal (veh.in.clutch,
//          1 = engaged) does, and the engine can stall.
// Gearbox auto / manual is veh.auto (applyAssists sets it).
// Nothing here allocates per step; results go to fields the vehicle reads: thr, brk (pedals after
// the aids), tcK (engine torque factor), tqLim (most torque through the slipping clutch), absK[4] (brake pressure factors), escT[4] (extra brake
// torque, N m). on.* flags (seconds left to show) light the HUD's assist lamps.
import { DS } from '../gen/road.js';
import { speedProfile, gripOf, VFREE } from './autopilot.js';

const G = 11.5; // matches vehicle.js g
// Peak of the Pacejka curve sin(C atan(s - E (s - atan s))) in normalised slip s (= kappa * B):
// C atan(u) = pi / 2 at u = tan(pi / 2C); solve s - E (s - atan s) = u by Newton. Cached on the
// surface table entry the first time a wheel meets it.
function peakKappa(S) {
  if (S._kPk) return S._kPk;
  const u = Math.tan(Math.PI / (2 * S.Cx)); let s = u;
  for (let i = 0; i < 20; i++) { const f = s - S.Ex * (s - Math.atan(s)) - u, d = 1 - S.Ex * (1 - 1 / (1 + s * s)); s -= f / d; }
  return (S._kPk = Math.max(0.05, s / S.Bx));
}
const LV = { off: 0, low: 1, high: 2 };
export const ASSIST_LEVELS = ['off', 'low', 'high'];
const lv = v => typeof v === 'number' ? Math.max(0, Math.min(2, v | 0)) : LV[v] ?? 0;

export class Assists {
  constructor() {
    this.tc = 0; this.abs = 0; this.esc = 0; this.brake = 0; this.cs = 0; this.csA = [0, 0]; this.autoClutch = true; this.cueOn = false; this.active = false;
    this.tcK = 1; this.trim = 1; this.tqLim = Infinity; this.absK = new Float64Array(4).fill(1); this.escT = new Float64Array(4);
    this.thr = 0; this.brk = 0; this.cue = 0; this.cueDist = 0; this.vSafe = 0; this.vCorner = 0;
    this.on = { tc: 0, abs: 0, esc: 0, brake: 0 };
    this.n = 0;
  }
  // levels: { tc, abs, esc, brake, cs: 'off' | 'low' | 'high' (or 0-2), autoClutch: bool, cue: bool (braking cue
  // for the HUD even with the braking aid off) }
  set(o = {}) {
    for (const k of ['tc', 'abs', 'esc', 'brake', 'cs']) if (k in o) this[k] = lv(o[k]);
    this.csA = this.cs === 2 ? [0.1, 0.22] : [0.2, 0.4];
    if ('autoClutch' in o) this.autoClutch = !!o.autoClutch;
    if ('cue' in o) this.cueOn = !!o.cue;
    this.active = !!(this.tc || this.abs || this.esc || this.brake || this.cueOn);
    this.reset();
  }
  reset() { this.tcK = 1; this.trim = 1; this.tqLim = Infinity; this.absK.fill(1); this.escT.fill(0); this.cue = 0; this.cueDist = 0; this.vSafe = 0; this.vCorner = 0; this.n = 0; }
  update(veh, dt) {
    const W = veh.wheels, sp = veh.speed, on = this.on;
    let thr = veh.thrIn, brk = veh.brkIn;
    on.tc = Math.max(0, on.tc - dt); on.abs = Math.max(0, on.abs - dt); on.esc = Math.max(0, on.esc - dt); on.brake = Math.max(0, on.brake - dt);
    // ---- timed corner braking (needs the stage road; heavy part every 4th step)
    if ((this.brake || this.cueOn) && veh.road) {
      if ((this.n++ & 3) === 0) this.scanRoad(veh);
      const ex = sp - this.vSafe;
      if (this.brake && sp > 4 && this.vSafe > 0) {
        // high: brakes from the braking point to the safe speed and feathers the throttle near it; low: a later,
        // harder stop when the driver is clearly late (it uses more of the grip: k in scanRoad)
        const start = this.brake === 2 ? 0 : 0.4, gain = 0.6;
        if (ex > start) { const b = Math.min(1, (ex - start) * gain + 0.15); if (b > brk) brk = b; thr = 0; on.brake = 0.4; }
        else if (this.brake === 2 && ex > -1.5) thr = Math.min(thr, 0.1 + 0.6 * (-ex / 1.5));
        else if (ex > 0) thr = 0;   // low: no faster than the safe speed
      }
    } else this.cue = 0;
    // ---- stability
    this.escT.fill(0);
    if (this.esc && sp > 5 && veh.hbIn < 0.1 && veh.gear !== 0) {
      const wb = veh.C.front + veh.C.rear;
      let mu = 0, nc = 0; for (let i = 0; i < 4; i++) if (W[i].fz > 0) { mu += W[i].D / W[i].fz; nc++; }
      mu = nc ? mu / nc : 0.7;
      const rMax = mu * G / sp, rRaw = sp * Math.tan(veh.steer) / (wb * (1 + sp * sp / 625));
      const rRef = rRaw > rMax ? rMax : rRaw < -rMax ? -rMax : rRaw, r = veh.yawRate;
      const beta = Math.atan2(veh.vLat, sp), bMax = this.esc === 2 ? 0.14 : 0.42, eMax = this.esc === 2 ? 0.12 : 0.45;
      const dir = r >= 0 ? 1 : -1;
      // oversteer: yawing past the reference, or the tail out beyond the allowed slip angle
      const over = Math.max((r - rRef) * dir - eMax, -beta * dir - bMax);
      // understeer: yawing less than the steering asks (same direction)
      const under = rRef * dir > 0 ? Math.abs(rRef) - Math.abs(r) - eMax * 1.5 : 0;
      if (over > 0) { this.escT[dir > 0 ? 1 : 0] = Math.min(1600, over * 5000); thr *= Math.max(0.2, 1 - over * 2.5); on.esc = 0.4; }
      else if (under > 0 && sp > 8) { const rd = rRef > 0 ? 1 : -1; this.escT[rd > 0 ? 2 : 3] = Math.min(900, under * 3000); thr *= Math.max(0.4, 1 - under * 1.5); on.esc = 0.4; }
    }
    // ---- traction control: model-based torque limit (the engine torque the driven tyres can put down at
    // their present loads and grip, through this gear) trimmed by the measured slip of the driven wheels
    // against the tyre's peak (carcass slip: what makes the force), like an ECU with wheel speed sensors
    const C = veh.C, gr = Math.abs(C.gears[veh.gear] * C.final);
    if (this.tc && thr > 0.02 && gr > 0 && veh.tqMax > 1) {
      const awd = veh.drive === 'awd', fwd = veh.drive === 'fwd', sg = veh.gear === 0 ? -1 : 1, mul = this.tc === 2 ? 1.1 : 1.7;
      let worst = 0, fMax = 0;
      for (let i = 0; i < 4; i++) { const wh = W[i]; if (!(awd || (fwd ? wh.front : !wh.front))) continue;
        fMax += wh.D * wh.mx;
        if (!wh.contact || wh.D <= 0) continue;
        const e = wh.kappa * sg / (peakKappa(wh.S) * mul); if (e > worst) worst = e; }
      const ff = fMax * C.wheelR / (gr * veh.U.eta * veh.tqMax) * (this.tc === 2 ? 1.05 : 1.35);
      this.trim += dt * (worst > 1 ? -6 * Math.min(1, worst - 1) : 3 * (1 - worst)); this.trim = this.trim < 0.4 ? 0.4 : this.trim > 1.5 ? 1.5 : this.trim;
      const k = ff * this.trim;
      if (veh.locked || !this.autoClutch) { this.tcK = k > 1 ? 1 : k < 0.05 ? 0.05 : k; this.tqLim = Infinity; }
      else {   // launch: a slipping clutch meters the torque, so the aid sets its bite and the engine only holds the start
        // revs (cutting the engine under a closed clutch dragged it down to idle and the launch bogged)
        this.tqLim = Math.max(20, k * veh.tqMax); const cap = Math.min(this.tqLim, C.clutchT * veh.clutch), tgt = Math.max(veh.U.startRpm - 400, veh.inRpm + 50);
        const e = (cap + 0.35 * (tgt - veh.rpm)) / veh.tqMax; this.tcK = e > 1 ? 1 : e < 0.05 ? 0.05 : e;
      }
      if (k < 0.98) on.tc = 0.4;
    } else { this.tcK = 1; this.trim = 1; this.tqLim = Infinity; }
    // ---- ABS: per wheel dump / hold / reapply around the peak braking slip
    if (this.abs && brk > 0.02) {
      const mul = this.abs === 2 ? 1.0 : 1.6, R = C_R(veh);
      for (let i = 0; i < 4; i++) { const wh = W[i];
        if (!wh.contact || wh.D <= 0 || Math.abs(wh.vx) < 1.5) { this.absK[i] = Math.min(1, this.absK[i] + dt * 6); continue; }
        const vx = wh.vx, sr = (wh.omega * R - vx) / Math.abs(vx) * (vx > 0 ? 1 : -1), lim = peakKappa(wh.S) * mul;
        if (sr < -lim) { this.absK[i] = Math.max(0.05, this.absK[i] - dt * 14); on.abs = 0.4; }
        else if (sr > -0.6 * lim) this.absK[i] = Math.min(1, this.absK[i] + dt * 5);
      }
    } else this.absK.fill(1);
    this.thr = thr; this.brk = brk;
  }
  // Safe speed here and the distance to the next braking point. speedProfile() gives v^2 at every
  // road sample with all the grip used (corners, crests) and braking distances already worked back
  // at 0.75 g * mu; k is the share of it the aid allows, scaled by this car's tyre grip.
  scanRoad(veh) {
    const road = veh.road, v2 = speedProfile(road, gripOf(veh), VFREE), N = road.N;
    const n0 = Math.max(0, Math.min(N - 1, Math.floor(veh.s / DS)));
    const C = veh.C, grip = (C.gripY[0] + C.gripY[1]) * 0.5 * (veh.tyreMod?.[veh.wheels[0].surf]?.grip ?? 1);
    const k = (this.brake === 2 ? 0.74 : 0.84) * grip, sp = veh.speed;   // the cue alone uses the low level's margin
    // heading against the road: driving the stage backwards means no assist
    const h = road.heading[n0], f = veh.forward;
    if (f.x * Math.cos(h) + f.z * Math.sin(h) < 0.3) { this.vSafe = 0; this.cue = 0; return; }
    this.vSafe = Math.sqrt(k * v2[n0]);
    // distance to the braking point: first sample ahead whose allowed speed is below ours
    let dist = -1, vMin = Infinity; const look = Math.min(N - 1, n0 + Math.ceil((sp * 4 + 30) / DS)), s2 = sp * sp;
    for (let n = n0; n <= look; n++) { const a = k * v2[n]; if (a < vMin) vMin = a; if (dist < 0 && a < s2) dist = (n - n0) * DS; }
    this.vCorner = Math.sqrt(vMin);
    this.cueDist = dist;
    this.cue = dist < 0 ? 0 : dist <= sp * 0.25 ? 2 : dist <= sp * 1.5 ? 1 : 0;
  }
}
const C_R = veh => veh.C.wheelR;

// Settings (src/ui/settings.js keys) -> one car's aids and gearbox mode. key: the setting that just
// changed (the gearbox mode is set only at the start or when it is the one changed: a manual shift
// on the auto box keeps it manual until then, as before).
export function applyAssists(veh, s, key) {
  veh.assist.set({ tc: s.tc, abs: s.abs, esc: s.esc, brake: s.brakeAssist, cs: s.counterSteer || 'off', autoClutch: s.autoClutch !== false, cue: !!s.brakeCue });
  if (key === undefined || key === 'gears') veh.auto = s.gears !== 'manual';
}
