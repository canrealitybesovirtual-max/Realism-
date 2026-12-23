/**
 * The camera. Every mode only says where it would like the eye to be; changing modes keeps the present position, direction and speed and lets the
 * difference die away on a smooth curve, so any move can be broken off half way without a jolt. The horizon never tips.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { Housing } from '../core/types';
import { CAGE, MAZE, cageTop } from '../world/kinds';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
export const wrap = (a: number): number => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
export const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

export interface View { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }
const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'fov'] as const;
const view = (): View => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 62 });

/** Where the camera looks from and to, as yaw and pitch. */
export function facing(out: View, eye: Vector3, at: Vector3): View {
  const dx = at.x - eye.x, dy = at.y - eye.y, dz = at.z - eye.z; out.x = eye.x; out.y = eye.y; out.z = eye.z; out.yaw = Math.atan2(-dx, -dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz)); return out;
}

export class Rig {
  /** What the present mode wants this frame. Filled in before `update`. */
  readonly want = view(); readonly now = view();
  private readonly was = view(); private readonly off = view(); private readonly rate = view(); private readonly live = view();
  private t = 1; private T = 1; private first = true;

  /** A new mode has filled in `want`; travel there from wherever the camera is. */
  begin(quick: boolean): void {
    const { now, want, off, rate } = this; if (this.first) return;
    for (const k of KEYS) off[k] = k === 'yaw' ? wrap(now[k] - want[k]) : now[k] - want[k];
    // The speed the camera had carries over, but only what one could still call calm.
    const far = Math.hypot(off.x, off.y, off.z), turn = Math.abs(off.yaw) + Math.abs(off.pitch); this.T = quick ? 0.3 : clamp(0.5 + 0.38 * far + 0.36 * turn, 0.55, 2.1); this.t = 0;
    for (const k of KEYS) rate[k] = quick || k === 'fov' ? 0 : clamp(this.live[k], -1.2, 1.2);
  }
  /** 0..1 how much of the journey is done. */
  get arrived(): number { return this.t >= this.T ? 1 : this.t / this.T; }

  update(dt: number, camera: PerspectiveCamera, housing: Housing): void {
    const { want, now, was, off, rate, T } = this; for (const k of KEYS) was[k] = now[k];
    this.t += dt; const t = Math.min(this.t, T), done = t >= T;
    for (const k of KEYS) {
      let d = 0;
      if (!done) { const x0 = off[k], v0 = rate[k]; d = ((-(6 * v0 * T + 12 * x0) / (2 * T ** 5)) * t + (16 * v0 * T + 30 * x0) / (2 * T ** 4)) * t ** 4 - ((12 * v0 * T + 20 * x0) / (2 * T ** 3)) * t ** 3 + v0 * t + x0; }
      now[k] = want[k] + d;
    }
    now.yaw = wrap(now.yaw); outOfTheCage(now, housing);
    if (dt > 0 && !this.first) for (const k of KEYS) this.live[k] = (k === 'yaw' ? wrap(now[k] - was[k]) : now[k] - was[k]) / dt;
    this.first = false;
    camera.position.set(now.x, now.y, now.z); camera.rotation.set(now.pitch, now.yaw, 0, 'YXZ'); if (Math.abs(camera.fov - now.fov) > 1e-3) { camera.fov = now.fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  }
}

/** The eye stays a hand's width away from the wire, whatever way it takes. */
function outOfTheCage(v: View, h: Housing): void {
  const m = 0.09, x0 = CAGE.x0 - m, x1 = CAGE.x1 + m, z0 = CAGE.z0 - m, z1 = CAGE.z1 + m, top = cageTop(h) + m; if (v.x <= x0 || v.x >= x1 || v.z <= z0 || v.z >= z1 || v.y >= top || v.y < CAGE.y - 0.3) return;
  const a = x1 - v.x, b = z1 - v.z, c = v.z - z0, d = top - v.y, n = Math.min(a, b, c, d); if (n === a) v.x = x1; else if (n === b) v.z = z1; else if (n === c) v.z = z0; else v.y = top;
}

/** Wide screens frame by height; narrow ones need more height to show as much of the width. */
export const fovFor = (deg: number, aspect: number, asIf = 1.35, most = 86): number => Math.min(most, (2 * Math.atan(Math.tan((deg * RAD) / 2) * Math.max(1, asIf / aspect))) / RAD);

/** Close-up of the cage from in front of its door: a small orbit round a point that glides along with the chosen rat. */
export class Lean {
  readonly at = new Vector3(CAGE.x, CAGE.y + 0.13, CAGE.z); zoom = 0.3;
  private yaw = 0.05; private pitch = 0.4; private readonly want = { zoom: 0.3, yaw: 0.05, pitch: 0.4 }; private readonly goal = new Vector3(CAGE.x, CAGE.y + 0.13, CAGE.z); private away = 0;
  private readonly eye = new Vector3();

  /** Start with a view that suits the place one came from. */
  enter(z: number): void { this.want.yaw = clamp((z - CAGE.z) * 0.35, -0.25, 0.25); this.want.pitch = 0.4; this.want.zoom = 0.3; Object.assign(this, this.want); this.goal.set(CAGE.x, CAGE.y + 0.13, clamp(z, CAGE.z - 0.05, CAGE.z + 0.05)); this.at.copy(this.goal); this.away = 0; }
  orbit(dx: number, dy: number): void { this.want.yaw = clamp(this.want.yaw - dx, -0.62, 0.62); this.want.pitch = clamp(this.want.pitch + dy, 0.03, 0.78); }
  pan(dx: number, dy: number): void { const k = 1.25 * (1 - 0.7 * this.zoom); this.goal.z += dx * k; this.goal.y += dy * k; this.away = 3.5; }
  /** Returns true when one leans back further than the closest standing view. */
  closer(by: number): boolean { const z = this.want.zoom + by; this.want.zoom = clamp(z, 0, 1); return z < -0.12; }

  /** `room` holds the view back, for full hands. */
  update(dt: number, h: Housing, follow: Vector3 | null, still: boolean, room: boolean): void {
    const k = 1 - Math.exp(-dt * (still ? 30 : 9)), slow = 1 - Math.exp(-dt * 0.9); this.away = Math.max(0, this.away - dt); this.zoom += ((room ? 0 : this.want.zoom) - this.zoom) * (room ? k * 0.35 : k); this.yaw += (this.want.yaw - this.yaw) * k; this.pitch += (this.want.pitch - this.pitch) * k;
    if (follow && !this.away) {
      // Small steps of the rat are left alone; the view only comes along when it goes somewhere.
      const gap = 0.02 + 0.07 * (1 - this.zoom), dz = follow.z - this.goal.z, dy = follow.y + 0.03 - this.goal.y; if (Math.abs(dz) > gap) this.goal.z += (dz - Math.sign(dz) * gap) * slow * 1.6; if (Math.abs(dy) > gap * 0.6) this.goal.y += (dy - Math.sign(dy) * gap * 0.6) * slow * 1.6;
    }
    const spare = 0.36 * (1 - this.zoom); this.goal.z = clamp(this.goal.z, CAGE.z0 + 0.06 + spare * 0.7, CAGE.z1 - 0.06 - spare * 0.7); this.goal.y = clamp(this.goal.y, CAGE.y + 0.05, cageTop(h) - 0.06); this.at.lerp(this.goal, 1 - Math.exp(-dt * (still ? 30 : 5)));
  }
  view(out: View, aspect: number): void {
    const d = 1.2 - 0.32 * this.zoom, c = Math.cos(this.pitch); this.eye.set(this.at.x + d * c * Math.cos(this.yaw), this.at.y + d * Math.sin(this.pitch), this.at.z + d * c * Math.sin(this.yaw));
    // Room for the hands between eye and bars.
    this.eye.x = Math.max(this.eye.x, CAGE.x1 + 0.5); facing(out, this.eye, this.at); out.fov = fovFor(46 - 29 * this.zoom, aspect);
  }
}

/** The board seen from above the foot of the bed, a little aslant so the walls keep their height. */
export function mazeView(out: View, aspect: number, eye = new Vector3(), at = new Vector3()): void {
  const tan = (MAZE.size / 2 + 0.13) / Math.min(1, aspect); let h = tan / Math.tan(25 * RAD), fov = 50; if (h > 2.3) { fov = (2 * Math.atan(tan / 2.3)) / RAD; h = 2.3; }
  at.set(MAZE.x, MAZE.y + 0.02, MAZE.z - 0.075); eye.set(MAZE.x, MAZE.y + h * 0.965, MAZE.z - h * 0.26); facing(out, eye, at); out.fov = Math.min(80, fov);
}

/** Behind the start screen: a slow, small drift with the cage and the evening light in view. */
export function introView(out: View, t: number, aspect: number, still: boolean, eye = new Vector3(), at = new Vector3()): void {
  const s = still ? 0 : 1; at.set(CAGE.x + 0.12, 0.99, CAGE.z + 0.02); eye.set(-1.28 + 0.05 * Math.sin(t * 0.11) * s, 1.2 + 0.025 * Math.sin(t * 0.083 + 1) * s, CAGE.z + 0.34 + 0.12 * Math.sin(t * 0.067) * s); facing(out, eye, at); out.fov = fovFor(44, aspect);
}

/** Places to sit. The eye is that of a seated person; one can look all round. */
export const SEATS = {
  stool: { x: -2.166, y: 1.2, z: -1.25, outX: -1.72, outZ: -0.95, lookX: -2.45, lookZ: 0.35, lookY: 0.98 },
  bed: { x: -1.12, y: 1.23, z: -0.28, outX: -1.6, outZ: -0.1, lookX: -2.5, lookZ: 0.42, lookY: 0.98 },
} as const;
export type Seat = keyof typeof SEATS;
