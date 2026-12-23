import type { Housing } from '../core/types';
import { CAGE, cageFloor } from './kinds';

const NX = 44,
  NZ = 72;
/** Low rolling surface: rats and hands leave bedding deeper toward the corners. */
const roll = (x: number, z: number): number => 0.0022 * Math.sin(x * 21 + 1.3) * Math.cos(z * 17 - 0.7) + 0.0016 * Math.sin(x * 9 - z * 13);

/** Depth of the bedding over the cage tray: a height field that rats dig into and that slowly settles back. */
export class Bedding {
  readonly nx = NX;
  readonly nz = NZ;
  /** Dug offset in metres (negative = hollow), row-major nz*nx. */
  readonly dug = new Float32Array(NX * NZ);
  /** Bumped when `dug` changes, for the renderer. */
  version = 1;
  private kind: Housing['bedding'] = 'none';
  private base = 0;

  set(h: Housing): void {
    if (this.kind !== h.bedding) {
      this.kind = h.bedding;
      this.smooth();
    }
    this.base = cageFloor(h) - CAGE.y;
  }
  /** Fresh or raked bedding is level again. */
  smooth(): void {
    this.dug.fill(0);
    this.version++;
  }

  /** Height above the table top at a world position. */
  height(x: number, z: number): number {
    return this.kind === 'none' ? this.base : this.base + roll(x, z) + this.offset(x, z);
  }
  offset(x: number, z: number): number {
    const fx = ((x - CAGE.x0) / (CAGE.x1 - CAGE.x0)) * (NX - 1),
      fz = ((z - CAGE.z0) / (CAGE.z1 - CAGE.z0)) * (NZ - 1);
    const i = Math.min(Math.max(Math.floor(fx), 0), NX - 2),
      j = Math.min(Math.max(Math.floor(fz), 0), NZ - 2),
      a = Math.min(Math.max(fx - i, 0), 1),
      b = Math.min(Math.max(fz - j, 0), 1),
      k = j * NX + i,
      d = this.dug;
    return (d[k]! * (1 - a) + d[k + 1]! * a) * (1 - b) + (d[k + NX]! * (1 - a) + d[k + NX + 1]! * a) * b;
  }
  /** Scrape at (x, z), throwing material back along -fwd. */
  dig(x: number, z: number, fx: number, fz: number, amount: number): void {
    if (this.kind === 'none') return;
    const sx = (CAGE.x1 - CAGE.x0) / (NX - 1),
      sz = (CAGE.z1 - CAGE.z0) / (NZ - 1);
    for (let j = 0; j < NZ; j++) {
      const dz = CAGE.z0 + j * sz - z;
      if (Math.abs(dz) > 0.17) continue;
      for (let i = 0; i < NX; i++) {
        const dx = CAGE.x0 + i * sx - x,
          d2 = dx * dx + dz * dz;
        if (d2 > 0.03) continue;
        const hx = dx + fx * 0.1,
          hz = dz + fz * 0.1,
          hole = Math.exp(-d2 / 0.0011),
          heap = Math.exp(-(hx * hx + hz * hz) / 0.0016) * 0.7,
          k = j * NX + i;
        this.dug[k] = Math.min(Math.max(this.dug[k]! + amount * (heap - hole), -0.0145), 0.016);
      }
    }
    this.version++;
  }
  /** Loose material slumps a little with every step taken over it. */
  settle(amount: number): void {
    let moved = 0;
    const d = this.dug;
    for (let k = 0; k < d.length; k++) {
      const v = d[k]!;
      if (v !== 0) {
        d[k] = Math.abs(v) < 2e-5 ? 0 : v * (1 - amount);
        moved += Math.abs(v);
      }
    }
    if (moved > 0) this.version++;
  }
}

/** Same rolling surface for the shader (keep in step with `roll`). */
export const ROLL_GLSL = 'float roll(vec2 p){ return 0.0022*sin(p.x*21.0+1.3)*cos(p.y*17.0-0.7)+0.0016*sin(p.x*9.0-p.y*13.0); }';
