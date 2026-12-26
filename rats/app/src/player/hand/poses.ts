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
/** The same hand about to close, or just let go: knuckles and thumb a little straighter. */
const loose = (s: Shape): Shape => {
  const off = ([a, b, c, sp]: Finger): Finger => [a - 15, b - 6, c - 4, sp],
    [[c, sp, r], u, w] = s.thumb;
  return { ...s, index: off(s.index), middle: off(s.middle), ring: off(s.ring), pinky: off(s.pinky), thumb: [[c - 14, sp - 4, r], u - 8, w - 6] };
};
/** Holds on the things of the cage, bent until the finger pads lie on them without going in. */
const RIM: Shape = {
    index: [30.3, 36.7, 21.5, -4.2],
    middle: [37.9, 35.7, 19.9, -2],
    ring: [46.8, 59.7, 35.9, 0],
    pinky: [48.9, 53, 31.7, 1.9],
    thumb: [[20.5, 4.4, 5.1], 14.1, 18],
    cup: 6,
  },
  BOARD: Shape = {
    index: [44.1, 57.4, 34.5, -12.6],
    middle: [50, 56.7, 34, 0],
    ring: [56, 55.6, 33.4, 0.1],
    pinky: [60.1, 57.7, 34.6, 0.1],
    thumb: [[0.1, -6, 3.2], 24.1, 14],
    cup: 8,
  },
  BLOCK: Shape = {
    index: [51.6, 23.4, 14.2, -14],
    middle: [47.1, 35.3, 21.2, -0.3],
    ring: [52, 46.5, 27.3, 0.7],
    pinky: [56.2, 53.7, 32.2, 0.3],
    thumb: [[3.6, 16, -8.9], -10, 9.2],
    cup: 8,
  },
  ROUND: Shape = {
    index: [25.2, 31.6, 10.1, -14],
    middle: [32.2, 26.5, 16, -1.9],
    ring: [25.9, 16.3, 10.2, -0.1],
    pinky: [12, 18, 10, 4],
    thumb: [[18, 11.7, -1.8], 43.7, 58.6],
    cup: 18,
  },
  FLASK: Shape = {
    index: [28.3, 5.5, 26.4, -14],
    middle: [29.9, 17.4, 12.5, -4.2],
    ring: [23.2, 21.1, 12.7, 0],
    pinky: [16.7, 15.1, 9, 2],
    thumb: [[18, 16, -20], 41.3, 26.3],
  },
  SPAN: Shape = {
    index: [10.4, 26.8, 19.8, -14],
    middle: [14, 30.6, 17.3, -2.1],
    ring: [16, 20.8, 12.6, -4],
    pinky: [8, 13.8, 8.3, 5.8],
    thumb: [[-12, 16, -9], 10.8, -7.5],
  };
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
  /** Flat and light over a back, the thumb beside the hand: out of the way of flanks and neighbours. */
  stroke: pose({
    index: [12, 16, 8, -4],
    middle: [14, 18, 9, -2],
    ring: [17, 20, 10, 1],
    pinky: [20, 24, 12, 3],
    thumb: [[0, -12, -20], 8, 8],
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
  /** Shut round something loose: food, paper. */
  handful: pose({
    index: [44, 58, 32, -2],
    middle: [48, 62, 34, 0],
    ring: [52, 64, 34, 0],
    pinky: [56, 64, 34, 1],
    thumb: [[24, 2, 0], 24, 26],
    cup: 16,
  }),
  /** Slid flat under a body, and how far the fingers can close round it from there. */
  under: pose({ index: [-9, 6, 3, -4], middle: [-9, 7, 4, -1], ring: [-10, 9, 5, 2], pinky: [-12, 10, 6, 5], thumb: [[-12, -14, 0], 2, 6], cup: 1 }),
  wrap: pose({
    index: [58, 62, 34, -4],
    middle: [60, 64, 36, -1],
    ring: [62, 66, 36, 2],
    pinky: [64, 66, 36, 5],
    thumb: [[30, 6, 0], 26, 30],
    cup: 1,
  }),
  /** Spread over a back, thumb and fingers either side, and closed round it. */
  span: pose({ index: [4, 14, 8, 2], middle: [6, 18, 10, 0], ring: [8, 20, 11, 0], pinky: [12, 22, 12, -2], thumb: [[-10, -14, 0], 2, 6], cup: 12 }),
  clasp: pose({
    index: [66, 62, 34, 2],
    middle: [68, 64, 36, 0],
    ring: [70, 66, 36, 0],
    pinky: [72, 66, 36, -2],
    thumb: [[40, 10, 0], 34, 34],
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
  /** Fingertips hooked behind an edge, to draw it along. */
  pull: pose({ index: [18, 60, 10, 0], middle: [18, 62, 10, 0], ring: [22, 62, 12, 0], pinky: [26, 60, 12, 0], thumb: [[6, 4, 0], 10, 10], cup: 4 }),
  /** Fingers laid flat against something, to push it. */
  press: pose({ index: [16, 20, 10, -3], middle: [13, 18, 8, -1], ring: [9, 15, 6, 1], pinky: [6, 14, 6, 3], thumb: [[-2, -6, 0], 6, 10], cup: 2 }),
  /** Loosely shut, the middle joints of the fingers foremost: to knock with. */
  knock: pose({
    index: [44, 92, 44, 0],
    middle: [46, 94, 46, 0],
    ring: [56, 92, 46, 0],
    pinky: [62, 88, 44, 0],
    thumb: [[22, 0, 0], 26, 28],
    cup: 8,
  }),
  /** Round the handle of the brush or the scoop. */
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
  /** Over the edge of an upright wall, thumb outside: a bowl, a dig box, the doorway of a nest box. */
  rim: pose(RIM),
  rimLoose: pose(loose(RIM)),
  /** A flat board or a hem between thumb and bent forefinger. */
  board: pose(BOARD),
  boardLoose: pose(loose(BOARD)),
  /** From above: a block that lies along the arm, one across it or a ball, and something as wide as the hand spans. */
  block: pose(BLOCK),
  blockLoose: pose(loose(BLOCK)),
  round: pose(ROUND),
  roundLoose: pose(loose(ROUND)),
  wide: pose(SPAN),
  wideLoose: pose(loose(SPAN)),
  /** Round a bottle. */
  flask: pose(FLASK),
  flaskLoose: pose(loose(FLASK)),
} as const;
export type PoseId = keyof typeof POSES;
