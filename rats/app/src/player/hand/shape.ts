/**
 * The hand as a handful of balls, for working out how it lies against a body: where the fingers of a pose really are, how far a hand may still
 * come before it touches, and how far each finger can close. Hand space as in model.ts: fingers along -Z, back of the hand +Y; the right hand.
 */
import { Euler, Quaternion, Vector3 } from 'three';
import { FINGER_JOINTS } from './poses';

type Joint = readonly [parent: number, at: readonly [number, number, number], turn: readonly [number, number, number, number]];
/** The joints of hand.glb in the order of FINGER_JOINTS: what each hangs on (-1 the hand itself), where, and how it is turned at rest. */
export const JOINTS: readonly Joint[] = [
  [-1, [-0.03988, 0.01195, -0.08548], [-0.01883, -0.21572, 0.02921, -0.97584]],
  [0, [0, 0, -0.04116], [0.131, 0.04053, -0.00224, -0.99055]],
  [1, [0, 0, -0.02623], [-0.02302, 0.01834, 0.00098, -0.99957]],
  [-1, [-0.02055, 0.01482, -0.08885], [-0.01047, -0.09735, 0.01922, -0.99501]],
  [3, [0, 0, -0.04507], [0.11876, -0.01256, 0.00111, -0.99284]],
  [4, [0, 0, -0.03113], [0.00648, 0.02375, 0.00088, -0.9997]],
  [-1, [-0.002, 0.006, -0.03], [0.03819, -0.01732, 0.00066, 0.99912]],
  [6, [0, 0, -0.06266], [0.02599, -0.05438, 0.0532, -0.99676]],
  [7, [0, 0, -0.04118], [-0.18595, 0.01637, -0.00098, 0.98242]],
  [8, [0, 0, -0.02596], [0.01043, 0.01383, 0.00163, 0.99985]],
  [-1, [0.011, 0.003, -0.027], [0.0033, 0.06078, 0.0002, -0.99815]],
  [10, [0, 0, -0.06119], [-0.01092, 0.06629, 0.06241, -0.99579]],
  [11, [0, 0, -0.03587], [0.12112, -0.0471, 0.00323, -0.99151]],
  [12, [0, 0, -0.01734], [0.00216, 0.01119, 0.00057, 0.99993]],
  [-1, [-0.02619, -0.011, -0.013], [0.19639, 0.34474, 0.47134, 0.78767]],
  [14, [0, 0, -0.04898], [-0.08768, 0.00709, -0.00044, 0.99612]],
  [15, [0, 0, -0.03238], [0.07149, -0.00225, 0.0001, 0.99744]],
];
/** Balls that fill the skin on the side that holds: the joint they ride on, their middle in its frame, and their radius (m). The fingers come last. */
const BALLS: readonly [joint: number, x: number, y: number, z: number, r: number][] = [
  // Heel of the hand and the ball of the thumb.
  [-1, -0.004, -0.004, -0.028, 0.02],
  [-1, -0.02, -0.004, -0.042, 0.02],
  [14, 0.004, -0.012, -0.01, 0.0165],
  [14, 0.009, -0.011, -0.036, 0.018],
  [10, 0.003, -0.01, -0.002, 0.0165],
  [10, 0.002, -0.008, -0.02, 0.0155],
  [10, 0, -0.004, -0.04, 0.0135],
  // Under the knuckles.
  [0, 0.001, -0.004, -0.002, 0.0115],
  [3, 0.001, -0.005, -0.002, 0.0125],
  [6, 0, -0.004, -0.058, 0.0125],
  [11, 0, -0.001, -0.002, 0.0105],
  // Index, middle, ring, little finger, thumb: along each bone.
  [0, 0, -0.001, -0.018, 0.0095],
  [1, 0, 0, 0, 0.0085],
  [1, 0, 0, -0.013, 0.0075],
  [2, 0, -0.001, -0.002, 0.007],
  [2, 0, -0.0015, -0.015, 0.006],
  [3, 0, -0.001, -0.022, 0.0095],
  [4, 0, 0, 0, 0.0085],
  [4, 0, 0, -0.016, 0.0075],
  [5, 0, -0.001, -0.002, 0.007],
  [5, 0, -0.0015, -0.018, 0.006],
  [7, 0, -0.001, -0.02, 0.009],
  [8, 0, 0, 0, 0.008],
  [8, 0, 0, -0.013, 0.0068],
  [9, 0, -0.001, -0.002, 0.0065],
  [9, 0, -0.001, -0.015, 0.0055],
  [11, 0, -0.001, -0.018, 0.0078],
  [12, 0, 0, 0, 0.0072],
  [12, 0, 0, -0.009, 0.0064],
  [13, 0, -0.001, -0.002, 0.006],
  [13, 0, -0.001, -0.013, 0.0052],
  [15, 0, 0, -0.008, 0.0095],
  [15, 0, 0, -0.022, 0.0085],
  [16, 0, -0.001, -0.004, 0.0078],
  [16, 0, -0.001, -0.017, 0.006],
];
/** How many of them belong to the palm. */
export const PALM = 11;
/** First ball and number of balls of each finger, thumb last, and its joints in FINGER_JOINTS. */
export const FINGERS = [
  { ball: 11, n: 5, joint: 0, joints: 3 },
  { ball: 16, n: 5, joint: 3, joints: 3 },
  { ball: 21, n: 5, joint: 7, joints: 3 },
  { ball: 26, n: 5, joint: 11, joints: 3 },
  { ball: 31, n: 4, joint: 14, joints: 3 },
] as const;

const N = FINGER_JOINTS.length,
  P = Array.from({ length: N }, () => new Vector3()),
  Q = Array.from({ length: N }, () => new Quaternion()),
  AT = JOINTS.map(([, a]) => new Vector3(...a)),
  REST = JOINTS.map(([, , r]) => new Quaternion(...r)),
  bend = new Quaternion(),
  e = new Euler(0, 0, 0, 'YXZ'),
  v = new Vector3();
/** Where the balls of a right hand are with its fingers bent like that: x y z r each, hand space. `from`..`to`: only those joints and what hangs on them. */
export function balls(pose: Float32Array, out: Float64Array, finger = -1): Float64Array {
  const f = finger < 0 ? null : FINGERS[finger]!,
    j0 = f ? f.joint : 0,
    j1 = f ? f.joint + f.joints : N;
  for (let i = j0; i < j1; i++) {
    const [parent] = JOINTS[i]!,
      k = i * 3;
    Q[i]!.copy(REST[i]!).multiply(bend.setFromEuler(e.set(-pose[k]!, pose[k + 1]!, pose[k + 2]!)));
    P[i]!.copy(AT[i]!);
    if (parent >= 0) {
      P[i]!.applyQuaternion(Q[parent]!).add(P[parent]!);
      Q[i]!.premultiply(Q[parent]!);
    }
  }
  for (let b = f ? f.ball : 0, end = f ? f.ball + f.n : BALLS.length; b < end; b++) {
    const [j, x, y, z, r] = BALLS[b]!;
    v.set(x, y, z);
    if (j >= 0) v.applyQuaternion(Q[j]!).add(P[j]!);
    v.toArray(out, b * 4);
    out[b * 4 + 3] = r;
  }
  return out;
}
export const COUNT = BALLS.length;
