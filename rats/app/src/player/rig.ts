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
  /** Speed left over from what went before, which runs out in a moment. */
  private readonly swing = view();
  /** How far the way swings out into the room, metres. */
  private bow = 0;
  /** The lens at departure. */
  private fov = 62;
  /** Seconds it takes per degree. */
  private lens = LENS;
  /** Where a way onward begins: before the cage made it give way, if it still does. */
  private x = 0;
  private t = 1;
  private T = 1;
  private first = true;
  /** How far the eye keeps from the wire, and how far past the ends of the cage and over its top it still gives way. */
  private apart = APART;
  private round = ROUND;

  /** A new mode has filled in `want`; travel there from wherever the camera is. */
  begin(quick: boolean): void {
    const { now, want, off, rate, live, swing } = this;
    if (this.first) return;
    for (const k of KEYS) off[k] = k === 'yaw' ? wrap(now[k] - want[k]) : now[k] - want[k];
    off.x = this.x - want.x;
    // The speed the camera had carries over as far as one could still call it calm, and little of it away from where one goes; what is more
    // than that runs out within a moment, for nobody's head stops dead.
    for (const k of KEYS) {
      const most = live[k] * off[k] > 0 ? 0.6 : 1.2,
        all = k === 'fov' ? 90 : 2.6;
      rate[k] = quick || k === 'fov' ? 0 : clamp(live[k], -most, most);
      swing[k] = clamp(live[k], -all, all) - rate[k];
    }
    this.fov = now.fov;
    this.lens = quick ? 0 : LENS;
    this.t = this.bow = 0;
    const turn = Math.abs(off.yaw) + Math.abs(off.pitch),
      straight = Math.hypot(off.x, off.y, off.z);
    // (A way that swings out takes longer, and a longer one swings out a little less or more.)
    for (let i = 0; i < 3; i++) {
      const far = straight + 1.5 * this.bow;
      this.T = quick ? 0.3 : Math.max(clamp(0.5 + 0.38 * far + 0.36 * turn, 0.55, 2.1 + this.bow), Math.abs(off.fov) * LENS);
      if (i < 2) this.bow = this.detour();
    }
  }
  /** How far something still is from where it goes, `t` seconds after departure on a way that takes `T`. */
  private left(k: keyof View, x0: number, T: number, t: number): number {
    if (t >= T) return 0;
    const v0 = this.rate[k],
      R = Math.min(RUN_OUT, this.T);
    return (
      ((-(6 * v0 * T + 12 * x0) / (2 * T ** 5)) * t + (16 * v0 * T + 30 * x0) / (2 * T ** 4)) * t ** 4 -
      ((12 * v0 * T + 20 * x0) / (2 * T ** 3)) * t ** 3 +
      v0 * t +
      x0 +
      (t < R ? this.swing[k] * t * (1 - t / R) ** 3 : 0)
    );
  }
  /** From the alcove beside the cage the straight way leads through the wall and the wire: how far one has to swing out into the room to get round. */
  private detour(): number {
    const { now, want, off, T } = this,
      beside = (v: View): number => (v.z > CAGE.z0 - APART && v.z < CORNER ? v.x : Infinity),
      x1 = Math.min(CAGE.x1 + APART, beside(now), beside(want));
    let bow = 0;
    for (let i = 1; i < 24; i++) {
      const t = i / 24,
        z = want.z + this.left('z', off.z, T, t * T);
      if (z > CAGE.z0 - APART && z < CORNER) bow = Math.max(bow, (x1 - want.x - this.left('x', off.x, T, t * T)) / hump(t));
    }
    return Math.min(bow, 1.6);
  }
  /** 0..1 how much of the journey is done. */
  get arrived(): number {
    return this.t >= this.T ? 1 : this.t / this.T;
  }

  /** `close`: leaning in, the eye may come right up to the wire. */
  update(dt: number, camera: PerspectiveCamera, housing: Housing, close = false): void {
    const { want, now, was, off, T } = this;
    for (const k of KEYS) was[k] = now[k];
    this.t += dt;
    const t = Math.min(this.t, T);
    this.apart = close ? Math.max(0.028, this.apart - dt * 0.3) : Math.min(APART, this.apart + dt * 0.12);
    // (On the way there one still comes round the corner in good time; the last bit of the way brings the eye up to the ends of the cage.)
    // (And on foot beside it one keeps off by oneself.)
    if (close) this.round = Math.min(this.round, ROUND + (NEAR - ROUND) * smooth(0.5, 1, t / T));
    else this.round = t < T ? Math.min(ROUND, this.round + dt * 0.25) : Math.max(NEAR, this.round - dt * 0.25);
    for (const k of KEYS) {
      // (Where one goes the picture may still be changing: the lens goes from the one to the other, never past them, and as long as that takes.)
      const x0 = k === 'fov' ? this.fov - want.fov : off[k];
      now[k] = want[k] + this.left(k, x0, k === 'fov' ? Math.max(T, Math.abs(x0) * this.lens) : T, this.t);
    }
    now.x += this.bow * hump(t / T);
    this.x = now.x;
    now.yaw = wrap(now.yaw);
    // (On the way one comes round the corner of the cage in a bend, not along its edges.)
    outOfTheCage(now, housing, this.apart, this.round, BEND * smooth(0, 0.15, t / T) * smooth(1, 0.8, t / T));
    if (now.x >= CAGE.x1 + this.apart) this.x = now.x;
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
/** Seconds that a speed left over takes to run out, and seconds a change of lens takes at least, per degree: slow enough to be a movement. */
const RUN_OUT = 0.5,
  LENS = 0.026,
  BEND = 0.12;
/** 0 at both ends, 1 half way, softly. */
const hump = (t: number): number => 64 * (t * (1 - t)) ** 3;
/** Where the wall behind the cage ends and the alcove begins, with room for a head. */
const CORNER = 0.75;
/**
 * The eye stays outside the wire, whatever way it takes, `m` metres away from it. It only ever gives way toward the room, and does so
 * less and less past the ends and over the top of the cage, so that a way round a corner stays round; it leaves the wire softly, over `bend` metres.
 */
function outOfTheCage(v: View, h: Housing, m: number, round: number, bend: number): void {
  const x1 = CAGE.x1 + m,
    // Round the corner as well, where past the end turns into over the top.
    out = -Math.hypot(Math.max(0, CAGE.z0 - v.z, v.z - CAGE.z1), Math.max(0, v.y - cageTop(h)));
  if (v.x >= x1 + bend || v.x < CAGE.x0 - 0.1 || v.y < CAGE.y - 0.3 || out < -round - m) return;
  const k = smooth(-round - m, -m, out),
    // Beside it, that is in the alcove, the less the farther back one stands: behind it there is nothing to get round.
    deep = smooth(CAGE.x0 - 0.1, CAGE.x0 + 0.55, v.x);
  const near = Math.max(0, v.x - x1 + bend),
    x = x1 + (near && (near * near) / (4 * bend));
  v.x += (x - v.x) * k * (deep + (1 - deep) * smooth(0.5, 1, k));
}
const ROUND = 0.3,
  NEAR = 0.04;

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
