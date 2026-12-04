// Road-following driver: pure pursuit on the centreline, speed from the curvature ahead.
// Used by tests (headless stage runs) and the ?autopilot demo.
import { DS } from '../gen/road.js';
export function autopilot(veh, road, grip = 0.7) {
  const v = Math.max(3, veh.speed), n0 = Math.max(0, Math.floor(veh.s / DS));
  const look = 7 + v * 0.55, ni = Math.min(road.N - 1, n0 + Math.round(look / DS));
  const tx = road.x[ni] - veh.p.x, tz = road.z[ni] - veh.p.z, f = veh.forward;
  const cross = f.z * tx - f.x * tz, dot = f.x * tx + f.z * tz;     // + = target to the left
  const ang = Math.atan2(cross, dot);
  const wb = 2.5, steer = Math.atan(2 * wb * Math.sin(ang) / look) / 0.56;
  // target speed: the tightest curvature within braking distance
  let vmax = 60; const brake = v * v / (2 * 6) + 20;
  for (let k = n0; k < Math.min(road.N, n0 + brake / DS); k += 2) { const c = Math.abs(road.curv[k]); if (c > 1e-4) vmax = Math.min(vmax, Math.sqrt(grip * 9.81 / c)); }
  return { steer: Math.max(-1, Math.min(1, steer)), throttle: v < vmax - 1 ? 1 : 0, brake: v > vmax + 1.5 ? Math.min(1, (v - vmax) / 6) : 0, handbrake: 0 };
}
