// Road-following driver, used by the physics tests (headless stage runs) and the ?auto demo.
// Steering: road curvature feed-forward plus heading / offset feedback (linearised pure pursuit). Speed: a profile built once per
// road (corner speed from horizontal curvature, crests and the surface's grip, then braking
// distances worked backwards), scaled by the driver's aggression k (fraction of the tyre's peak
// grip it dares to use). Threshold braking and a little traction control, like a driver feeling
// the wheels; no handbrake.
import { DS } from '../gen/road.js';
import { TYRE, CAR } from './vehicle.js';

const SURFNAME = ['gravel', 'asphalt', 'mud', 'snow', 'ice', 'sand'];
const G = 11.5, VCAP = 57 /* m/s: the club driver's top speed (autopilot, par times) */, cache = new WeakMap();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
// grip: the weather's grip factor per surface (veh.gripNow, src/car/grip.js gripFactors), or a number = an
// old-style wetness 0..1 (tarmac -32 %, gravel -10 % when soaked)
const wetMu = (s, grip) => TYRE[s].mu * (typeof grip === 'number' ? (s === 'asphalt' ? 1 - 0.32 * grip : s === 'gravel' ? 1 - 0.1 * grip : 1) : grip?.[s] ?? 1);
const gripOf = veh => veh.gripNow || veh.weather?.wet || 0;
// v^2 allowed at each sample when using all the grip (k = 1); v^2 scales linearly with k. Cached per road
// and grip table (veh.gripNow is replaced, not changed, when the conditions move).
export { gripOf };
// cap: the speed the driver never passes; the driver aids pass the car's own top speed.
export const VFREE = 150;   // m/s: above any car here, no cap on a straight
export function speedProfile(road, grip = 0, cap = VCAP) {
  let m = cache.get(road); if (!m) cache.set(road, m = {});
  const c = m[cap]; if (c && c.wet === grip) return c.v2;
  const wet = grip;
  const N = road.N, v2 = new Float32Array(N), mu = new Float32Array(N);
  for (let n = 0; n < N; n++) {
    const f = wetMu(SURFNAME[road.surf[n]] || 'gravel', wet); mu[n] = f;
    let kh = 0; for (let j = Math.max(0, n - 2); j <= Math.min(N - 1, n + 2); j++) kh = Math.max(kh, Math.abs(road.curv[j]));
    const a = Math.max(0, n - 3), b = Math.min(N - 1, n + 3), kv = (road.y[b] - 2 * road.y[n] + road.y[a]) / ((b - n) * (n - a) * DS * DS || 1);
    // m v^2 kh <= mu m (g + v^2 kv): crests (kv < 0) unload the tyres, dips load them. On a straight
    // crest nothing limits it: the car flies (rally drivers keep it flat over straight jumps).
    const den = kh > 0.002 ? kh - f * kv : kh;
    v2[n] = den > 1e-6 ? Math.min(cap * cap, f * G / den) : cap * cap;
  }
  for (let n = N - 2; n >= 0; n--) v2[n] = Math.min(v2[n], v2[n + 1] + 2 * 0.75 * mu[n] * G * DS);   // brake in time
  m[cap] = { wet, v2 };
  return v2;
}
const OUT = { steer: 0, throttle: 0, brake: 0, handbrake: 0, vt: 0, steerAt: 1, direct: false };
// controller gains: look-ahead L = L0 + L1 v (m), yaw-rate gain Kr (s), slip catch Kb beyond bN (rad), feed-forward lead (s)
export const AP = { L0: 10, L1: 0.7, Kr: 1.3, Kb: 1.5, bN: 0.14, lead: 0.3 };   // tuned by a sweep over seven stages (Kr raised 1.0 -> 1.3 for the lower yaw inertia)
export function autopilot(veh, road, k = 0.65) {
  const v = Math.max(0, veh.speed), av = Math.max(3, v), v2 = speedProfile(road, gripOf(veh));
  const n0 = Math.max(0, Math.min(road.N - 1, Math.floor(veh.s / DS)));
  // target speed: the limit a short reaction time ahead
  let lim = Infinity; const na = Math.min(road.N - 1, n0 + Math.ceil((3 + v * 0.2) / DS));
  for (let n = n0; n <= na; n++) lim = Math.min(lim, v2[n]);
  const vt = Math.sqrt(k * lim);
  // path following: road curvature a little ahead as feed-forward, plus corrections for heading and
  // lateral offset measured at the car on its course (velocity direction: a sliding car crabs, its
  // nose lies), as a linearised pure pursuit with look-ahead L, held to what the tyres can give
  // (asking for more only washes the front out). The steering then tracks the yaw rate that curvature
  // needs (oversteer -> counter-steer) and catches body slip beyond a normal drift. Left positive.
  const f = veh.forward, cv = Math.hypot(veh.v.x, veh.v.z), slow = cv < 3 || v < 2;
  const nose = Math.atan2(f.z, f.x), course = slow ? nose : Math.atan2(veh.v.z, veh.v.x);
  const nl = Math.min(road.N - 1, n0 + Math.round((2 + av * AP.lead) / DS));
  const kRoad = -(road.curv[nl] + road.curv[Math.min(road.N - 1, nl + 1)]) / 2;
  const eHead = -wrap(course - road.heading[n0]), eLat = -veh.d, L = AP.L0 + av * AP.L1;
  const mu = wetMu(veh.wheels[0].surf in TYRE ? veh.wheels[0].surf : 'gravel', gripOf(veh));
  const kLim = 1.3 * mu * G / (av * av) + 0.004;
  const kap = Math.max(-kLim, Math.min(kLim, kRoad - 2 * eHead / L - 2 * eLat / (L * L)));
  const beta = -wrap(course - nose), bEx = beta - Math.max(-AP.bN, Math.min(AP.bN, beta));   // course left of nose; beyond 8 deg
  const wb = CAR.front + CAR.rear, delta = Math.atan(wb * kap) + AP.Kr * (kap * av - veh.w.y) + AP.Kb * bEx;
  const lock = CAR.maxSteer * (1 - Math.min(0.45, av / 90));
  OUT.steer = Math.max(-1, Math.min(1, delta / lock));
  // speed: throttle / threshold brake, easing off when the wheels slip too much
  const e = vt - v; let thr = e > 1.5 ? 1 : e > 0 ? 0.35 + 0.43 * e : 0, brk = e < -0.8 ? Math.min(1, (-e - 0.8) * 0.3 + 0.25) : 0;
  let kMin = 0, kMax = 0; const W = veh.wheels;
  for (let i = 0; i < 4; i++) { const w = W[i]; if (w.contact) { kMin = Math.min(kMin, w.kappa); kMax = Math.max(kMax, w.kappa); } }
  if (brk > 0 && kMin < -0.18) brk *= 0.55;
  // traction: keep the driven wheels near peak slip. Two driven wheels (RWD / FWD) carry all the torque,
  // so they get a proportional cut; a RWD car also lifts earlier when the tail steps out.
  const two = veh.drive !== 'awd', kT = two ? 0.14 : 0.35;
  if (thr > 0 && kMax > kT && v > 4) thr *= two ? Math.max(0.15, 1 - (kMax - kT) * 4) : 0.7;
  const bL = veh.drive === 'rwd' ? 0.12 : 0.2;
  if (Math.abs(beta) > bL && v > 5) thr *= Math.max(0, 1 - (Math.abs(beta) - bL) * 3);     // lift to catch a slide
  OUT.throttle = thr; OUT.brake = brk; OUT.handbrake = 0; OUT.vt = vt;
  return OUT;
}
