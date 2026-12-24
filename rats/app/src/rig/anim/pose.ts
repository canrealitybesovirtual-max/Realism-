/**
 * A pose is a flat list of channels: body, spine, head and face angles, tail shape and one block per paw.
 * Actions write channels; the animator eases between actions on the channels, then solves limbs and tail from the result.
 * Angles follow the rig: +x turns nose down / flexes the back, +y turns to the rat's left, +z rolls the left side up.
 */
let n = 0;
export const C = {
  /** Pelvis shift from rest (m) and trunk turn about the hips. */
  hx: n++,
  hy: n++,
  hz: n++,
  rx: n++,
  ry: n++,
  rz: n++,
  /** Bend of the lower back (spine1-2), upper back (spine3-4), neck, head: totals over each part. */
  lx: n++,
  ly: n++,
  lz: n++,
  ux: n++,
  uy: n++,
  uz: n++,
  nx: n++,
  ny: n++,
  nz: n++,
  dx: n++,
  dy: n++,
  dz: n++,
  /** Bunched up, 0..1: the neck folded away between the shoulders, the spine closer together, belly and jowls spread. */
  bunch: n++,
  jaw: n++,
  lick: n++,
  nosex: n++,
  /** Ears: swivel forward (+) / back, each side, and pinned flat 0..1. Whiskers: forward (+) and spread. */
  earL: n++,
  earR: n++,
  earFlat: n++,
  whisk: n++,
  /** Eyelids 0 open..1 shut; eye bulge 0..1 (bruxing). */
  lid: n++,
  bulge: n++,
  /** How much of the gaze, the sniffing and the small idle motion shows. */
  look: n++,
  sniff: n++,
  idle: n++,
  breath: n++,
  /** Tail: base up/down and sideways, curl per joint sideways / vertically, and how firmly the shape is held (0 limp). */
  tailUp: n++,
  tailSide: n++,
  tailCurl: n++,
  tailCurlX: n++,
  tailHold: n++,
  /** Mouth pulled onto the point being worked on, 0..1. */
  mouth: n++,
  /** Head folded round until a point of it (ctx.tip) meets a point of the rat's own hind quarters (ctx.mark), 0..1. */
  fold: n++,
  paw: n,
} as const;
/** Fields of a paw block. Paws: 0 fore left, 1 fore right, 2 hind left, 3 hind right. */
export const F = {
  /** 0 = planted on the ground, 1 = follows x,y,z. */
  free: 0,
  x: 1,
  y: 2,
  z: 3,
  pitch: 4,
  yaw: 5,
  roll: 6,
  curl: 7,
  /** 0..1 = the target is head-relative (hx,hy,hz from the head joint, in head axes). */
  head: 9,
  hx: 10,
  hy: 11,
  hz: 12,
  /** 0..1 = x,y,z (given as if the rat stood at rest) are carried along by the chest (fore) or the pelvis (hind). */
  body: 13,
  /** Where the planted paw likes to stand (left, forward). */
  sx: 8,
  sz: 14,
  /** Knee or elbow of a free paw swung outward about the line from hip to paw (rad). */
  out: 15,
} as const;
export const PAW = 16;
export const N = C.paw + 4 * PAW;
export type Pose = Float64Array;
export const paw = (i: number): number => C.paw + i * PAW;
