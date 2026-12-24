import type { Channel } from './channels';

/** A receiver, as the screen sees it (game/telly.ts). */
export interface Tuner {
  readonly video: HTMLVideoElement;
  readonly channel: Channel;
  readonly on: boolean;
  /** There is a picture. */
  readonly ready: boolean;
  /** The film could not be had. */
  readonly lost: boolean;
  /** Goes up with every change of channel. */
  readonly tuned: number;
  /** Mean brightness of the picture, 0..1. */
  readonly glow: number;
}
/** The picture on the wall: middle, width and height in metres. It looks along -Z. */
export const SCREEN = { x: -0.4534, y: 1.3241, z: 1.4584, w: 1.2218, h: 0.69 } as const;
