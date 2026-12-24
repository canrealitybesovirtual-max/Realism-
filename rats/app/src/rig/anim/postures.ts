/** Building blocks shared by the actions: whole-body postures and ways to place a paw. `k` blends a posture in, 0..1. */
import { lerp } from './math';
import { C, F, paw, type Pose } from './pose';

/** Paw target; x, yaw and roll are given for the left side and mirrored for the right. */
function put(p: Pose, i: number, k: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, body: number): void {
  const o = paw(i),
    s = i & 1 ? -1 : 1;
  p[o + F.free] = k;
  p[o + F.x] = x * s;
  p[o + F.y] = y;
  p[o + F.z] = z;
  p[o + F.pitch] = pitch;
  p[o + F.yaw] = yaw * s;
  p[o + F.roll] = roll * s;
  p[o + F.body] = body;
}
/** Free paw at a point of the model space (a wall, a lever, another rat). */
export const reach = (p: Pose, i: number, k: number, x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0): void =>
  put(p, i, k, x, y, z, pitch, yaw, roll, 0);
/** Free paw carried by the chest or pelvis; the point is where it would be in the standing rat. */
export const tuck = (p: Pose, i: number, k: number, x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0): void =>
  put(p, i, k, x, y, z, pitch, yaw, roll, 1);
/** Free paw at a point relative to the head joint, in head axes: food, muzzle, ears. */
export function face(p: Pose, i: number, k: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number): void {
  const o = paw(i),
    s = i & 1 ? -1 : 1;
  // The path to the face starts from under the chest, not straight through the chin.
  put(p, i, k, 0.012, 0.022, 0.066, pitch, yaw, roll, 1);
  p[o + F.head] = 1;
  p[o + F.hx] = x * s;
  p[o + F.hy] = y;
  p[o + F.hz] = z;
}
/** Where a planted paw likes to stand, relative to its usual place (outward, forward). */
export function stance(p: Pose, i: number, out: number, forward: number): void {
  const o = paw(i);
  p[o + F.sx]! += out * (i & 1 ? -1 : 1);
  p[o + F.sz]! += forward;
}
export const curl = (p: Pose, i: number, c: number): void => {
  p[paw(i) + F.curl] = c;
};

/**
 * Sitting on the haunches. tall 0 = a ball on its rump: thighs beside the belly, feet flat and forward, the back a full round from tail to nape;
 * 1 = up on the hind feet with a straight back.
 */
export function sit(p: Pose, k: number, tall: number): void {
  p[C.rx]! -= k * lerp(0.74, 1.1, tall);
  p[C.hy]! += k * lerp(-0.034, 0.003, tall);
  p[C.hz]! += k * lerp(0.002, -0.011, tall);
  p[C.lx]! += k * lerp(0.63, -0.28, tall);
  p[C.ux]! += k * lerp(0.52, -0.14, tall);
  p[C.nx]! += k * lerp(-0.45, 0.32, tall);
  p[C.dx]! += k * lerp(0.3, 0.54, tall);
  p[C.bunch]! += k * lerp(1, 0.3, tall);
  for (let i = 2; i < 4; i++) stance(p, i, lerp(0.008, 0.005, tall) * k, lerp(0.005, 0.008, tall) * k);
  for (let i = 2; i < 4; i++) p[paw(i) + F.out]! += lerp(0.2, 0, tall) * k;
  p[C.tailHold]! += 0.1 * k;
}
/** Forepaws hanging in front of the chest, wrists loose. */
export function pawsUp(p: Pose, k: number, spread = 0): void {
  for (let i = 0; i < 2; i++) {
    tuck(p, i, k, 0.012 + spread, 0.006, 0.038 - spread * 0.5, 1.45, -0.1, 0);
    curl(p, i, 0.55);
  }
}
/** Belly down, legs folded under: the loaf. */
export function loaf(p: Pose, k: number): void {
  p[C.hy]! -= 0.0145 * k;
  p[C.rx]! -= 0.12 * k;
  p[C.lx]! += 0.16 * k;
  p[C.ux]! += 0.1 * k;
  p[C.nx]! -= 0.1 * k;
  p[C.dx]! += 0.06 * k;
  for (let i = 0; i < 2; i++) stance(p, i, -0.001 * k, -0.006 * k);
  for (let i = 2; i < 4; i++) stance(p, i, 0.003 * k, 0.006 * k);
}
/** Eyes shut, no attention, slow deep breath. */
export function asleep(p: Pose, k: number): void {
  p[C.lid] = Math.max(p[C.lid]!, k);
  p[C.idle]! *= 1 - k;
  p[C.look]! *= 1 - k;
  p[C.sniff]! *= 1 - k;
  p[C.earFlat]! += 0.25 * k;
  p[C.tailHold]! *= 1 - k;
  p[C.whisk]! -= 0.12 * k;
}
