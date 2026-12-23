/** Finger poses. Every joint has curl (toward the palm), spread (toward the thumb side) and roll. Written in degrees, kept in radians. */
export const FINGER_JOINTS = [
  'index_1',
  'index_2',
  'index_3',
  'middle_1',
  'middle_2',
  'middle_3',
  'ring_0',
  'ring_1',
  'ring_2',
  'ring_3',
  'pinky_0',
  'pinky_1',
  'pinky_2',
  'pinky_3',
  'thumb_1',
  'thumb_2',
  'thumb_3',
] as const;
export const POSE_SIZE = FINGER_JOINTS.length * 3;

/** knuckle, middle joint, end joint, spread. */
type Finger = readonly [number, number, number, number?];
type Turn = readonly [number, number, number];
interface Shape {
  index: Finger;
  middle: Finger;
  ring: Finger;
  pinky: Finger;
  /** base, knuckle, end */ thumb: readonly [Turn, number, number];
  /** how far the outer edge of the palm folds in */ cup?: number;
}

const RAD = Math.PI / 180;
function pose(s: Shape): Float32Array {
  const out = new Float32Array(POSE_SIZE),
    put = (name: (typeof FINGER_JOINTS)[number], c: number, sp = 0, r = 0): void => {
      const i = FINGER_JOINTS.indexOf(name) * 3;
      out[i] = c * RAD;
      out[i + 1] = sp * RAD;
      out[i + 2] = r * RAD;
    };
  for (const f of ['index', 'middle', 'ring', 'pinky'] as const) {
    const [a, b, c, sp = 0] = s[f];
    put(`${f}_1`, a, sp);
    put(`${f}_2`, b);
    put(`${f}_3`, c);
  }
  put('ring_0', (s.cup ?? 0) * 0.45);
  put('pinky_0', s.cup ?? 0);
  put('thumb_1', ...s.thumb[0]);
  put('thumb_2', s.thumb[1]);
  put('thumb_3', s.thumb[2]);
  return out;
}

export const POSES = {
  /** Hanging in the air, on its way somewhere. */
  relaxed: pose({
    index: [16, 24, 12, -3],
    middle: [22, 28, 14, -1],
    ring: [26, 30, 16, 1],
    pinky: [27, 30, 16, 3],
    thumb: [[6, 4, 0], 12, 12],
    cup: 4,
  }),
  /** Palm up on the bedding: an open invitation. */
  offer: pose({ index: [6, 12, 7, -2], middle: [9, 15, 8, 0], ring: [12, 18, 10, 2], pinky: [14, 21, 11, 3], thumb: [[0, -6, 0], 4, 8], cup: 8 }),
  /** A treat between thumb and forefinger, the others folded loosely out of the way. */
  pinch: pose({
    index: [33.7, 52, 40, -12],
    middle: [47, 48, 24, 0],
    ring: [56, 56, 30, -1],
    pinky: [58, 56, 30, -2],
    thumb: [[8.2, -3.6, -7.3], 45, -10],
    cup: 6,
  }),
  /** Flat and light over a back. */
  stroke: pose({
    index: [12, 16, 8, -4],
    middle: [14, 18, 9, -2],
    ring: [17, 20, 10, 1],
    pinky: [20, 24, 12, 3],
    thumb: [[10, 8, 0], 10, 8],
    cup: 10,
  }),
  /** One half of a bowl made of two hands. */
  cup: pose({
    index: [22, 24, 14, -5],
    middle: [24, 26, 15, -3],
    ring: [26, 28, 16, -2],
    pinky: [30, 30, 18, -1],
    thumb: [[2, -2, 0], 8, 14],
    cup: 18,
  }),
  /** Under a warm weight: flat enough to carry, the fingertips just up on the far side. */
  cradle: pose({
    index: [12, 26, 20, -5],
    middle: [14, 30, 22, -2],
    ring: [16, 32, 22, 1],
    pinky: [18, 32, 22, 4],
    thumb: [[-4, -4, 0], 4, 10],
    cup: 12,
  }),
  /** Closed around a body, about to lift. */
  scoop: pose({
    index: [30, 34, 18, -4],
    middle: [34, 36, 20, -2],
    ring: [36, 38, 20, 0],
    pinky: [38, 38, 22, 2],
    thumb: [[18, 6, 0], 16, 18],
    cup: 16,
  }),
  /** Clicker on the middle joints of the fingers, thumb just off its button. */
  clicker: pose({
    index: [46, 56, 30, 2],
    middle: [52, 60, 32, 0],
    ring: [58, 64, 34, -1],
    pinky: [60, 64, 34, -2],
    thumb: [[-6, -7, 14], 41, 43],
    cup: 8,
  }),
  clickerDown: pose({
    index: [47, 57, 31, 2],
    middle: [53, 61, 33, 0],
    ring: [59, 65, 35, -1],
    pinky: [61, 65, 35, -2],
    thumb: [[-4, -7, 14], 51, 60],
    cup: 8,
  }),
  /** Finger through the bars of the door leaf. */
  hook: pose({ index: [34, 62, 34, 0], middle: [40, 66, 36, 0], ring: [56, 66, 36, 0], pinky: [60, 64, 34, 0], thumb: [[20, 0, 0], 26, 24], cup: 6 }),
  /** Round the handle of the brush. */
  grip: pose({
    index: [58, 66, 34, 0],
    middle: [62, 70, 36, 0],
    ring: [64, 72, 38, 0],
    pinky: [66, 72, 38, 0],
    thumb: [[30, 4, 0], 30, 30],
    cup: 14,
  }),
  /** Hand signs that go with the cues. */
  point: pose({ index: [6, 6, 4, 0], middle: [62, 78, 44, 0], ring: [66, 80, 44, 0], pinky: [66, 76, 42, 0], thumb: [[30, 0, 0], 34, 34], cup: 8 }),
  beckon: pose({
    index: [52, 62, 34, 0],
    middle: [54, 64, 34, 0],
    ring: [56, 66, 36, 0],
    pinky: [58, 66, 36, 0],
    thumb: [[8, 0, 0], 12, 12],
    cup: 8,
  }),
} as const;
export type PoseId = keyof typeof POSES;
