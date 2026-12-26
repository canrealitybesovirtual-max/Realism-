/** How a hand lies against a body: how far it may still come before it touches, and how far each finger can close on it. Both as balls. */
import { Quaternion, Vector3 } from 'three';
import { FINGERS, COUNT, PALM, balls } from './shape';
import { POSES, POSE_SIZE } from './poses';

/** A body as balls in the world, x y z r each. */
export interface Lump {
  readonly at: Float64Array;
  n: number;
}
/** Fur gives this much under a hand (m). */
const PRESS = 0.0015;
/** Of each bent finger only this much carries; its end closes round what lies there, and does not lift it. */
const CARRIES = 2;

/** Whether a ball carries. */
const CARRY = Array.from({ length: COUNT }, (_, i) => i < PALM || FINGERS.some(f => i >= f.ball && i < f.ball + CARRIES));

const own = new Float64Array(COUNT * 4),
  here = new Float64Array(COUNT * 4),
  v = new Vector3();
/** Balls `from` up to `to` of a hand in the world. */
function put(at: Vector3, turn: Quaternion, side: number, from: number, to: number): void {
  for (let i = from * 4; i < to * 4; i += 4) {
    v.set(own[i]! * side, own[i + 1]!, own[i + 2]!)
      .applyQuaternion(turn)
      .add(at)
      .toArray(here, i);
    here[i + 3] = own[i + 3]!;
  }
}

/** The back of a flat hand and of the wrist, right hand: what comes to lie on the ground when the palm looks up. */
const BACK = [
  [0, 0.026, 0.07],
  [-0.001, 0.02, 0],
  [-0.03, 0.022, -0.06],
  [-0.021, 0.025, -0.1],
  [-0.03, 0.024, -0.135],
  [-0.034, 0.02, -0.17],
].map(([x, y, z]) => new Vector3(x, y, z));
/** Height of the lowest point of a hand that comes with its palm up and its fingers flat. */
export function lowest(at: Vector3, turn: Quaternion, side: number): number {
  let y = Infinity;
  for (const b of BACK) y = Math.min(y, v.set(b.x * side, b.y, b.z).applyQuaternion(turn).y);
  return at.y + y;
}

/** The same of a hand however it is turned and bent. */
export function bottom(at: Vector3, turn: Quaternion, side: number, pose: Float32Array): number {
  balls(pose, own);
  put(at, turn, side, 0, COUNT);
  let y = Infinity;
  for (let i = 0; i < COUNT * 4; i += 4) y = Math.min(y, here[i + 1]! - here[i + 3]!);
  return y;
}

/**
 * How far a hand can move straight up (`way` 1) or down (-1) before it touches: below 0 it is in the body by that much. `none` when they would pass each other.
 * `whole`: with flat fingers, which carry to their ends; bent ones lie round the body, and lift it no more than halfway along.
 */
export function room(at: Vector3, turn: Quaternion, side: number, pose: Float32Array, body: Lump, way: 1 | -1, none: number, whole = false): number {
  balls(pose, own);
  put(at, turn, side, 0, COUNT);
  let least = Infinity;
  for (let i = 0; i < COUNT; i++) {
    if (!whole && !CARRY[i]) continue;
    const k = i * 4;
    for (let j = 0; j < body.n * 4; j += 4) {
      const R = here[k + 3]! + body.at[j + 3]! - PRESS,
        dx = here[k]! - body.at[j]!,
        dz = here[k + 2]! - body.at[j + 2]!,
        h = R * R - dx * dx - dz * dz;
      if (h > 0) least = Math.min(least, (body.at[j + 1]! - here[k + 1]!) * way - Math.sqrt(h));
    }
  }
  return least === Infinity ? none : least;
}
const trial = new Float32Array(POSE_SIZE),
  STEPS = 7;
/**
 * Closes every finger from `open` toward `shut` until it touches; one that meets nothing stays at `rest` of the way. One that is in the body even when it
 * is open straightens until it lies on it. The palm is that of `open`.
 */
export function close(
  at: Vector3,
  turn: Quaternion,
  side: number,
  open: Float32Array,
  shut: Float32Array,
  body: Lump,
  rest: number,
  out: Float32Array,
): void {
  balls(open, own);
  out.set(open);
  for (let f = 0; f < FINGERS.length; f++) {
    const lifts = !free(f, 0, at, turn, side, open, shut, body),
      from = lifts ? POSES.under : open,
      to = lifts ? open : shut;
    let t = 0,
      met = false;
    for (let s = 1; s <= STEPS && !met; s++) {
      met = !free(f, s / STEPS, at, turn, side, from, to, body);
      if (!met) t = s / STEPS;
    }
    if (!met) t = rest;
    else for (let d = 0.5 / STEPS, k = 0; k < 3; k++, d /= 2) if (free(f, t + d, at, turn, side, from, to, body)) t += d;
    const { joint, joints } = FINGERS[f]!;
    for (let k = joint * 3; k < (joint + joints) * 3; k++) out[k] = from[k]! + (to[k]! - from[k]!) * t;
  }
}
/** Whether a finger closed so far is still clear of the body. */
function free(f: number, t: number, at: Vector3, turn: Quaternion, side: number, open: Float32Array, shut: Float32Array, body: Lump): boolean {
  const { ball, n, joint, joints } = FINGERS[f]!;
  for (let k = joint * 3; k < (joint + joints) * 3; k++) trial[k] = open[k]! + (shut[k]! - open[k]!) * t;
  balls(trial, own, f);
  put(at, turn, side, ball, ball + n);
  for (let i = ball * 4; i < (ball + n) * 4; i += 4)
    for (let j = 0; j < body.n * 4; j += 4) {
      const R = here[i + 3]! + body.at[j + 3]! - PRESS;
      if ((here[i]! - body.at[j]!) ** 2 + (here[i + 1]! - body.at[j + 1]!) ** 2 + (here[i + 2]! - body.at[j + 2]!) ** 2 < R * R) return false;
    }
  return true;
}
