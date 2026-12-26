/** The line along a rat's body where a hand strokes it: on the fur, on whatever side of its trunk is up. */
import { Vector3 } from 'three';

/** Its trunk every two centimetres from between the ears to the root of the tail, rest pose, metres: height of the back and of its middle, half its width, the bones it hangs on, and the share of the second. */
const TRUNK: readonly (readonly [back: number, middle: number, wide: number, bone: string, other: string, share: number])[] = [
  [0.0657, 0.045, 0.021, 'head', 'neck', 0.05],
  [0.0696, 0.046, 0.022, 'neck', 'spine4', 0.14],
  [0.0736, 0.046, 0.027, 'spine4', 'spine3', 0.32],
  [0.0812, 0.047, 0.034, 'spine3', 'spine2', 0.47],
  [0.0863, 0.049, 0.036, 'spine2', 'spine1', 0.28],
  [0.088, 0.052, 0.039, 'spine1', 'pelvis', 0.08],
  [0.0854, 0.052, 0.04, 'pelvis', 'spine1', 0.08],
  [0.0701, 0.046, 0.029, 'pelvis', 'tail1', 0.05],
];
const FIRST = 0.06,
  STEP = 0.02,
  FROM = 0.05,
  LENGTH = 0.115;

const next = new Vector3(),
  back = new Vector3(),
  flank = new Vector3(),
  b = new Vector3();
/** Where a point of the rest pose is now, carried by one bone. */
type At = (bone: string, x: number, y: number, z: number, out: Vector3) => Vector3;
function station(i: number, at: At, out: Vector3): Vector3 {
  const [top, middle, wide, bone, other, share] = TRUNK[i]!,
    z = FIRST - STEP * i;
  at(bone, 0, middle, z, out).lerp(at(other, 0, middle, z, b), share);
  at(bone, 0, top, z, back)
    .lerp(at(other, 0, top, z, b), share)
    .sub(out);
  at(bone, wide, middle, z, flank)
    .lerp(at(other, wide, middle, z, b), share)
    .sub(out);
  // Highest point of an oval with these two half axes: the back of one that stands, the flank of one that has rolled over.
  const up = 1 / Math.hypot(back.y, flank.y);
  return out.addScaledVector(back, back.y * up).addScaledVector(flank, flank.y * up);
}
/** 0: between the ears .. 1: the root of the tail. */
export function ridge(along: number, at: At, out: Vector3): Vector3 {
  const k = Math.min(TRUNK.length - 1.001, Math.max(0, (FIRST - FROM + LENGTH * along) / STEP)),
    i = Math.floor(k);
  return station(i, at, out).lerp(station(i + 1, at, next), k - i);
}
