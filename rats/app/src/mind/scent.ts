import type { Where } from '../core/types';
import { CAGE, MAZE, MAZE_X0, MAZE_Z0 } from '../world/kinds';
import { len } from './util';

/** What is in the air: food, rats, and you. */
export const SMELL = { food: 0, rat: 1, player: 2 } as const;
export type Smell = (typeof SMELL)[keyof typeof SMELL];
/** Share lost per second: food keeps giving off scent from its source, rat scent clings, yours thins out over a minute. */
const FADE = [0.09, 0.025, 0.045];
/** How far still indoor air carries a scent (m2/s, eddies included). */
const SPREAD = 0.0055;

/** The air over one zone: a grid per scent that spreads, fades and is fed by its sources. Walls of a wire cage do not stop it. */
class Air {
  readonly nx: number;
  readonly nz: number;
  private a: Float32Array[];
  private b: Float32Array;
  private t = 0;
  private readonly every: number;
  still = true;
  constructor(
    readonly x0: number,
    readonly z0: number,
    x1: number,
    z1: number,
    readonly h: number,
  ) {
    this.nx = Math.max(3, Math.ceil((x1 - x0) / h));
    this.nz = Math.max(3, Math.ceil((z1 - z0) / h));
    this.a = FADE.map(() => new Float32Array(this.nx * this.nz));
    this.b = new Float32Array(this.nx * this.nz);
    this.every = Math.min(0.25, (0.2 * h * h) / SPREAD);
  }
  add(s: Smell, x: number, z: number, amount: number): void {
    const i = Math.floor((x - this.x0) / this.h),
      j = Math.floor((z - this.z0) / this.h);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return;
    const k = j * this.nx + i;
    this.a[s]![k] = this.a[s]![k]! + amount / (this.h * this.h * 400);
    this.still = false;
  }
  step(dt: number): void {
    if (this.still) return;
    this.t += dt;
    if (this.t < this.every) return;
    const T = this.every;
    this.t = Math.min(this.t - T, T);
    const { nx, nz } = this,
      k = (SPREAD * T) / (this.h * this.h);
    let any = 0;
    for (let s = 0; s < 3; s++) {
      const a = this.a[s]!,
        b = this.b,
        keep = 1 - FADE[s]! * T;
      for (let j = 0, c = 0; j < nz; j++)
        for (let i = 0; i < nx; i++, c++) {
          const v = a[c]!,
            l = i ? a[c - 1]! : v,
            r = i < nx - 1 ? a[c + 1]! : v,
            u = j ? a[c - nx]! : v,
            d = j < nz - 1 ? a[c + nx]! : v,
            w = (v + k * (l + r + u + d - 4 * v)) * keep;
          b[c] = w > 1e-7 ? w : 0;
          if (w > 1e-4) any = 1;
        }
      this.a[s] = b;
      this.b = a;
    }
    this.still = !any;
  }
  at(s: Smell, x: number, z: number): number {
    const a = this.a[s]!,
      nx = this.nx,
      fx = Math.min(Math.max((x - this.x0) / this.h - 0.5, 0), nx - 1.001),
      fz = Math.min(Math.max((z - this.z0) / this.h - 0.5, 0), this.nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (a[k]! * (1 - u) + a[k + 1]! * u) * (1 - v) + (a[k + nx]! * (1 - u) + a[k + nx + 1]! * u) * v;
  }
}

/** Scent in every place a rat can be. */
export class Scents {
  private readonly airs: Partial<Record<Where, Air>> = {
    cage: new Air(CAGE.x0, CAGE.z0, CAGE.x1, CAGE.z1, 0.05),
    bed: new Air(-1.16, -1.7, 0.54, 0.19, 0.09),
    desk: new Air(-2.87, -1.92, -1.47, -1.42, 0.07),
    floor: new Air(-3.55, -1.95, 1.75, 1.72, 0.15),
    maze: new Air(MAZE_X0, MAZE_Z0, MAZE_X0 + MAZE.size, MAZE_Z0 + MAZE.size, 0.075),
  };
  add(zone: Where, s: Smell, x: number, z: number, amount: number): void {
    this.airs[zone]?.add(s, x, z, amount);
  }
  step(dt: number): void {
    for (const z in this.airs) this.airs[z as Where]!.step(dt);
  }
  /** Strength at a nose, 0..1 on the logarithmic scale noses work on. */
  smell(zone: Where, s: Smell, x: number, z: number): number {
    const v = this.airs[zone]?.at(s, x, z) ?? 0;
    return v <= 0 ? 0 : Math.min(1, Math.log1p(v * 60) / 6);
  }
  /** Which way it gets stronger, comparing left with right and here with ahead as a sniffing rat does; returns the steepness. */
  gradient(zone: Where, s: Smell, x: number, z: number, out: { x: number; z: number }): number {
    const a = this.airs[zone];
    if (!a) return (out.x = out.z = 0);
    const e = a.h,
      gx = a.at(s, x + e, z) - a.at(s, x - e, z),
      gz = a.at(s, x, z + e) - a.at(s, x, z - e),
      l = len(gx, gz),
      c = a.at(s, x, z) + 1e-6;
    if (l < 1e-7) return (out.x = out.z = 0);
    out.x = gx / l;
    out.z = gz / l;
    return Math.min(1, l / c);
  }
}
