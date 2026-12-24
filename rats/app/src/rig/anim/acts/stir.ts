import type { Ctx } from '../ctx';
import { hash, lerp, ss, TAU } from '../math';
import { C, type Pose } from '../pose';

/** Seconds from one small move of a resting rat to the next. */
const EVERY = 3.4;
/** Drawn anew for each of them, -1..1. */
const draw = (c: Ctx, n: number, k: number): number => 2 * hash(n * 13.7 + k * 5.1 + 997 * c.rnd(98)) - 1;

/**
 * An awake rat is never a picture, however comfortable it is: every few seconds it shifts its weight and lays its head another way, and often
 * lifts it for a sniff, licks its lips or heaves a sigh with it. k: how much of that shows.
 */
export function stir(c: Ctx, p: Pose, k: number): void {
  const x = c.t / EVERY + c.rnd(97),
    n = Math.floor(x),
    t = (x - n) * EVERY,
    move = ss(t, 0, 0.75),
    at = (i: number): number => k * lerp(draw(c, n - 1, i), draw(c, n, i), move);
  p[C.hx]! += 0.0035 * at(0);
  p[C.rz]! += 0.045 * at(0);
  p[C.hz]! += 0.003 * at(1);
  p[C.ly]! += 0.07 * at(2);
  p[C.ny]! += 0.2 * at(3);
  p[C.nx]! += 0.07 * at(4);
  p[C.dz]! += 0.09 * at(5);
  const kind = hash(n * 7.3 + 997 * c.rnd(96)),
    on = k * ss(t, 0.15, 0.55) * (1 - ss(t, 1.5, 2.1));
  if (kind < 0.45) {
    // Head up, nose working, eyes open.
    p[C.nx]! -= 0.24 * on;
    p[C.dx]! += 0.08 * on;
    p[C.sniff]! += 0.7 * on;
    p[C.idle]! += 0.35 * on;
    p[C.lid]! *= 1 - 0.8 * on;
    p[C.whisk]! += 0.1 * on;
  } else if (kind < 0.65) {
    const l = Math.sin(TAU * 4 * t);
    p[C.jaw]! += on * (0.07 + 0.06 * l);
    p[C.lick]! += on * ss(l, 0, 0.8);
    p[C.dx]! += 0.02 * on * l;
  } else if (kind < 0.8) {
    // A sigh: the chest fills, and all of it sinks a little further.
    const full = k * ss(t, 0.1, 0.8) * (1 - ss(t, 0.9, 1.9));
    p[C.hy]! += 0.0018 * full;
    p[C.ux]! -= 0.07 * full;
    p[C.lx]! += 0.05 * full;
    p[C.lid]! += (1 - p[C.lid]!) * 0.8 * full;
  }
}
