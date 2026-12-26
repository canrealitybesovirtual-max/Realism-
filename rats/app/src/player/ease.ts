import { Vector3 } from 'three';

/** A number that follows another with a soft start and a soft stop, whatever the goal does meanwhile (critically damped). */
export class Ease {
  private speed = 0;
  constructor(public x: number) {}
  /** `time` is about how many seconds it takes to get there, 0 = at once. */
  to(goal: number, time: number, dt: number): number {
    if (time <= 0) {
      this.set(goal);
      return goal;
    }
    const w = 4 / time,
      d = this.x - goal,
      n = (this.speed + w * d) * dt,
      e = Math.exp(-w * dt);
    this.speed = (this.speed - w * n) * e;
    this.x = goal + (d + n) * e;
    return this.x;
  }
  set(x: number): void {
    this.x = x;
    this.speed = 0;
  }
}

const v = new Vector3(),
  w = new Vector3(),
  n = new Vector3();
/** The same for a place, no faster than `top` (m/s): moves `at`, which has the speed `vel`, toward `goal`. `k`: how eagerly, 1/s. */
export function glide(at: Vector3, vel: Vector3, goal: Vector3, k: number, top: number, dt: number): void {
  const x = v.subVectors(at, goal),
    len = x.length(),
    most = (2 * top) / k;
  if (len > most) x.multiplyScalar(most / len);
  w.copy(at).sub(x);
  const e = Math.exp(-k * dt);
  n.copy(vel).addScaledVector(x, k).multiplyScalar(dt);
  vel.addScaledVector(n, -k).multiplyScalar(e);
  at.copy(w).add(x.add(n).multiplyScalar(e));
}
