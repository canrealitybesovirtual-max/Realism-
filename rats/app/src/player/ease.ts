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
