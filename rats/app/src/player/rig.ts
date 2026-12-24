/**
 * The camera. Every mode only says where it would like the eye to be; changing modes keeps the present position, direction and speed and lets the
 * difference die away on a smooth curve, so any move can be broken off half way without a jolt. The horizon never tips.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { Housing } from '../core/types';
import { CAGE, MAZE, cageTop } from '../world/kinds';

const RAD = Math.PI / 180,
  TAU = Math.PI * 2;
export const wrap = (a: number): number => {
  a %= TAU;
  return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;
};
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

export interface View {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov: number;
}
const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'fov'] as const;
const view = (): View => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 62 });

/** Where the camera looks from and to, as yaw and pitch. */
export function facing(out: View, eye: Vector3, at: Vector3): View {
  const dx = at.x - eye.x,
    dy = at.y - eye.y,
    dz = at.z - eye.z;
  out.x = eye.x;
  out.y = eye.y;
  out.z = eye.z;
  out.yaw = Math.atan2(-dx, -dz);
  out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  return out;
}

export class Rig {
  /** What the present mode wants this frame. Filled in before `update`. */
  readonly want = view();
  readonly now = view();
  private readonly was = view();
  private readonly off = view();
  private readonly rate = view();
  private readonly live = view();
  private t = 1;
  private T = 1;
  private first = true;
  /** How far the eye keeps from the wire, and how far past the ends of the cage and over its top it still gives way. */
  private apart = APART;
  private round = ROUND;

  /** A new mode has filled in `want`; travel there from wherever the camera is. */
  begin(quick: boolean): void {
    const { now, want, off, rate } = this;
    if (this.first) return;
    for (const k of KEYS) off[k] = k === 'yaw' ? wrap(now[k] - want[k]) : now[k] - want[k];
    // The speed the camera had carries over, but only what one could still call calm, and little of it away from where one goes.
    const far = Math.hypot(off.x, off.y, off.z),
      turn = Math.abs(off.yaw) + Math.abs(off.pitch);
    this.T = quick ? 0.3 : clamp(0.5 + 0.38 * far + 0.36 * turn, 0.55, 2.1);
    this.t = 0;
    for (const k of KEYS) {
      const most = this.live[k] * off[k] > 0 ? 0.6 : 1.2;
      rate[k] = quick || k === 'fov' ? 0 : clamp(this.live[k], -most, most);
    }
  }
  /** 0..1 how much of the journey is done. */
  get arrived(): number {
    return this.t >= this.T ? 1 : this.t / this.T;
  }

  /** `close`: leaning in, the eye may come right up to the wire. */
  update(dt: number, camera: PerspectiveCamera, housing: Housing, close = false): void {
    const { want, now, was, off, rate, T } = this;
    this.apart = close ? 0.028 : Math.min(APART, this.apart + dt * 0.12);
    this.round = close ? 0.04 : Math.min(ROUND, this.round + dt * 0.25);
    for (const k of KEYS) was[k] = now[k];
    this.t += dt;
    const t = Math.min(this.t, T),
      done = t >= T;
    for (const k of KEYS) {
      let d = 0;
      if (!done) {
        const x0 = off[k],
          v0 = rate[k];
        d =
          ((-(6 * v0 * T + 12 * x0) / (2 * T ** 5)) * t + (16 * v0 * T + 30 * x0) / (2 * T ** 4)) * t ** 4 -
          ((12 * v0 * T + 20 * x0) / (2 * T ** 3)) * t ** 3 +
          v0 * t +
          x0;
      }
      now[k] = want[k] + d;
    }
    now.yaw = wrap(now.yaw);
    outOfTheCage(now, housing, this.apart, this.round);
    if (dt > 0 && !this.first) for (const k of KEYS) this.live[k] = (k === 'yaw' ? wrap(now[k] - was[k]) : now[k] - was[k]) / dt;
    this.first = false;
    camera.position.set(now.x, now.y, now.z);
    camera.rotation.set(now.pitch, now.yaw, 0, 'YXZ');
    if (Math.abs(camera.fov - now.fov) > 1e-3) {
      camera.fov = now.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}

const APART = 0.09;
/**
 * The eye stays outside the wire, whatever way it takes, `m` metres away from it. It only ever gives way toward the room, and does so
 * less and less past the ends and over the top of the cage, so that a way round a corner stays round.
 */
function outOfTheCage(v: View, h: Housing, m: number, round: number): void {
  const x1 = CAGE.x1 + m,
    // Round the corner as well, where past the end turns into over the top.
    out = -Math.hypot(Math.max(0, CAGE.z0 - v.z, v.z - CAGE.z1), Math.max(0, v.y - cageTop(h)));
  if (v.x >= x1 || v.x < CAGE.x0 - 0.1 || v.y < CAGE.y - 0.3 || out < -round - m) return;
  v.x += (x1 - v.x) * smooth(-round - m, -m, out);
}
const ROUND = 0.3;

/** Wide screens frame by height; narrow ones need more height to show as much of the width. */
export const fovFor = (deg: number, aspect: number, asIf = 1.35, most = 86): number =>
  Math.min(most, (2 * Math.atan(Math.tan((deg * RAD) / 2) * Math.max(1, asIf / aspect))) / RAD);

/** The board seen from above the foot of the bed, a little aslant so the walls keep their height. */
export function mazeView(out: View, aspect: number, eye = new Vector3(), at = new Vector3()): void {
  const tan = (MAZE.size / 2 + 0.13) / Math.min(1, aspect);
  let h = tan / Math.tan(25 * RAD),
    fov = 50;
  if (h > 2.3) {
    fov = (2 * Math.atan(tan / 2.3)) / RAD;
    h = 2.3;
  }
  at.set(MAZE.x, MAZE.y + 0.02, MAZE.z - 0.075);
  eye.set(MAZE.x, MAZE.y + h * 0.965, MAZE.z - h * 0.26);
  facing(out, eye, at);
  out.fov = Math.min(80, fov);
}

/** Behind the start screen: a slow, small drift with the cage and the evening light in view. */
export function introView(out: View, t: number, aspect: number, still: boolean, eye = new Vector3(), at = new Vector3()): void {
  const s = still ? 0 : 1;
  at.set(CAGE.x + 0.04, 0.99, CAGE.z - 0.12);
  eye.set(CAGE.x + 1.54 + 0.05 * Math.sin(t * 0.11) * s, 1.3 + 0.025 * Math.sin(t * 0.083 + 1) * s, CAGE.z + 0.42 + 0.12 * Math.sin(t * 0.067) * s);
  facing(out, eye, at);
  out.fov = fovFor(47, aspect);
}

/** Places to sit. The eye is that of a seated person; one can look all round. */
export const SEATS = {
  stool: { x: -2.166, y: 1.2, z: -1.25, outX: -1.72, outZ: -0.95, lookX: -2.45, lookZ: CAGE.z - 0.1, lookY: 0.98 },
  bed: { x: -1.12, y: 1.23, z: -0.28, outX: -1.6, outZ: -0.1, lookX: -2.5, lookZ: CAGE.z - 0.03, lookY: 0.98 },
} as const;
export type Seat = keyof typeof SEATS;
