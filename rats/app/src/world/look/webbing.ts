import { BufferGeometry, Vector3, type BufferAttribute } from 'three';
import { hash32 } from '../../core/rng';
import type { GameState } from '../../core/types';
import { D } from '../kinds';
import type { Placed } from '../layout';
import { at, Bucket, lin } from './bucket';
import { moved, rbox, sheet, steps, stitches } from './forms';
import { FLEECE, PI, pick } from './parts';

const { x: HX, z: HZ, drop: DROP } = D.hammock;
/** The webbing is sewn to the cloth at its foot and hangs in a steel ring at its head. */
const HEAD = DROP - 0.034;
/** A body leans on it this high over the corner. */
const LEANT = 0.034;
/** Half the length and the thickness of a grown rat's trunk, and the most a strap gives. */
const TRUNK = { half: 0.072, r: 0.029 } as const;
const GIVES = 0.038;
const CORNERS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
] as const;

/** The four straps of a hammock, taut but soft: whoever sits on the rim beside one or squeezes past pushes it aside. Own frame of the hammock. */
export class Webbing {
  readonly geometry: BufferGeometry;
  private readonly rest: Float32Array;
  /** Where the points of each corner's strap end. */
  private readonly ends: number[] = [];
  /** How far each is pushed aside at `LEANT`, x and z. */
  private readonly push = new Float64Array(8);

  constructor(id: string) {
    const b = new Bucket();
    const colour = pick(FLEECE, hash32(id)).clone().multiplyScalar(0.8);
    const thread = colour.clone().lerp(lin(0xefe9da), 0.55);
    const cloth = { color: colour, rough: 0.9, fine: 2, grain: 'y' as const, extra: 0.25 };
    for (const [sx, sz] of CORNERS) {
      const T = at((sx * HX) / 2, 0, (sz * HZ) / 2, sx * sz * 0.78);
      b.add(band(), T, cloth);
      // The end is folded over and sewn down with a crossed box of stitches.
      b.add(moved(rbox(0.0142, 0.0165, 0.0064, 0.0022, 3), 0, -0.0005, 0), T, cloth);
      for (const face of [-1, 1]) {
        const run = DROP - 0.057;
        for (const s of [-1, 1]) {
          const line = (k: number, o: Vector3): Vector3 => o.set(s * 0.0042, 0.012 + k * run, face * 0.00125);
          b.add(stitches(line, run, 0.0105, 0.00036), T, { color: thread, rough: 0.7 });
        }
        const box = (k: number, o: Vector3): Vector3 => {
          const q = k * 4;
          const f = (q % 1) * 2 - 1;
          const [x, y] = q < 1 ? [f, -1] : q < 2 ? [1, f] : q < 3 ? [-f, 1] : [-1, -f];
          return o.set(x * 0.0046, -0.0005 + y * 0.0055, face * 0.0033);
        };
        b.add(stitches(box, 0.041, 0.0045, 0.00032), T, { color: thread, rough: 0.7 });
      }
      this.ends.push(b.count);
    }
    this.geometry = b.build();
    this.rest = (this.geometry.attributes.position!.array as Float32Array).slice();
  }

  /** Lets every strap give way to the rats that touch it now. */
  yield(p: Pick<Placed, 'x' | 'y' | 'z' | 'yaw'>, state: GameState, dt: number): void {
    const { push } = this;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const ease = Math.min(1, dt * 14);
    let moved = 0;
    for (let k = 0; k < 4; k++) {
      const [sx, sz] = CORNERS[k]!;
      const X = (sx * HX) / 2;
      const Z = (sz * HZ) / 2;
      let wantX = 0;
      let wantZ = 0;
      for (const id in state.rats) {
        const r = state.rats[id]!;
        const up = r.pos[1] - p.y;
        if (r.where !== 'cage' || up < -0.045 || up > 0.03) continue;
        const size = Math.cbrt(r.weight / 0.3);
        // Nearest point of its trunk to the strap, in the frame of the hammock.
        const dx = r.pos[0] - p.x;
        const dz = r.pos[2] - p.z;
        const rx = dx * c - dz * s - X;
        const rz = dx * s + dz * c - Z;
        const fx = Math.sin(r.yaw - p.yaw);
        const fz = Math.cos(r.yaw - p.yaw);
        const t = Math.min(1, Math.max(-1, -(rx * fx + rz * fz) / (TRUNK.half * size))) * TRUNK.half * size;
        const nx = rx + fx * t;
        const nz = rz + fz * t;
        const reach = TRUNK.r * size;
        if (nx * nx + nz * nz > reach * reach) continue;
        // It stays on the side of the body where it is.
        const ox = push[k * 2]! - nx;
        const oz = push[k * 2 + 1]! - nz;
        const o = Math.hypot(ox, oz);
        const ux = o > 1e-4 ? ox / o : sx;
        const uz = o > 1e-4 ? oz / o : 0;
        const gx = nx + ux * reach;
        const gz = nz + uz * reach;
        const k1 = Math.min(1, GIVES / Math.max(1e-6, Math.hypot(gx, gz)));
        if (gx * gx + gz * gz > wantX * wantX + wantZ * wantZ) [wantX, wantZ] = [gx * k1, gz * k1];
      }
      const ax = (wantX - push[k * 2]!) * ease;
      const az = (wantZ - push[k * 2 + 1]!) * ease;
      push[k * 2]! += ax;
      push[k * 2 + 1]! += az;
      moved = Math.max(moved, Math.abs(ax), Math.abs(az));
    }
    if (moved > 5e-5) this.bend();
  }
  private bend(): void {
    const { rest, push } = this;
    const P = this.geometry.attributes.position as BufferAttribute;
    const out = P.array as Float32Array;
    let i = 0;
    for (let k = 0; k < 4; k++)
      for (; i < this.ends[k]!; i++) {
        const g = give(rest[i * 3 + 1]!);
        out[i * 3] = rest[i * 3]! + push[k * 2]! * g;
        out[i * 3 + 2] = rest[i * 3 + 2]! + push[k * 2 + 1]! * g;
      }
    P.needsUpdate = true;
  }
}

/** Shape of a taut strap that is leant on: straight to the body from above and below, round where it lies against it. */
function give(y: number): number {
  const t = y < LEANT ? y / LEANT : (HEAD - y) / (HEAD - LEANT);
  const k = Math.min(1, Math.max(0, t));
  return k * (2 - k) * 0.35 + k * 0.65;
}

/** Flat webbing with rounded edges, from the corner of the cloth up to its ring. */
function band(): BufferGeometry {
  const round = (v: number, p: number): number => Math.sign(v) * Math.abs(v) ** p;
  return sheet(
    steps(16),
    12,
    (u, v, o) => {
      const a = v * 2 * PI;
      return o.set(round(Math.cos(a), 0.3) * 0.0055, -0.004 + u * (HEAD + 0.008), round(Math.sin(a), 0.5) * 0.0011);
    },
    true,
  );
}
