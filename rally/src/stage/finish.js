// The end of a stage, shared by the timing (src/main.js, src/net/net.js), the dressing
// (src/stage/dressing.js), the co-driver (src/pacenotes.js) and the maps (src/ui/map.js):
//   flying finish  FINISH_BACK m before the end of the road: the stage clock stops at this line
//   stop control   STOP_AFTER m after the flying finish (FIA: a stop board 100-500 m on), marshals
//   run-off        the last 40 m of road: cones, the end-of-stage tent
// stopControl() is the gentle auto-brake after the finish: a car still going brakes to a stop at the
// stop board, so nobody drives off the end of the road.
export const FINISH_BACK = 280;   // m before the end of the road
export const STOP_AFTER = 240;    // m after the flying finish
const DECEL = 3.2;                // m/s^2: the braking curve to the stop board (a firm road-car stop)

export const finishS = road => road.L >= 1500 ? road.L - FINISH_BACK : road.L * 0.8;
export const stopS = road => Math.min(road.L - 40, finishS(road) + STOP_AFTER);

// After the finish line, every frame. I: the car's input for this frame (changed in place); s: the car's
// stage metres; v: its forward speed (m/s). Below the braking curve to the stop board the player drives
// (and brakes) as they like; above it the throttle is cut and the brakes come on harder the further
// over it the car is. Stopped near (or past) the board: held on the handbrake. Returns true when stopped.
export function stopControl(I, s, v, stop) {
  const d = stop - 2 - s, vMax = Math.sqrt(2 * DECEL * Math.max(0, d));
  if (v > vMax + 0.3) { I.throttle = 0; I.brake = Math.max(I.brake || 0, Math.min(1, 0.3 + (v - vMax) * 0.14)); }
  if (d < 12 && Math.abs(v) < 0.8) { I.throttle = 0; I.brake = 1; I.handbrake = 1; return true; }
  return false;
}
