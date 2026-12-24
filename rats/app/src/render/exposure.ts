import { MathUtils } from 'three';

/** Exposed light on a rat in the open middle of the cage by the reading lamp: what an eye that looks closely settles toward. */
const EASY = 5;
/** Never a whole stop up, and a little down right beside the lamp: evening stays evening, and the lit side of the cage brighter than the far one. */
const MOST = 1.8,
  LEAST = 0.78;

/**
 * By lamplight a cage is full of deep shade, behind the wheel, in the doorway of the box, under the hammock, and that is where rats are.
 * Factor on the exposure for someone who looks closely at a spot with this much light on it (`there`, already exposed). It makes up for a good
 * half of the difference, so a shade still looks like one.
 */
export const closeFit = (there: number): number => MathUtils.clamp(Math.pow(EASY / Math.max(there, 1e-3), 0.6), LEAST, MOST);
/** Light on a body of what is around it, half of it turned to the lamp. `free`: how much of the body the lamp reaches; what keeps the lamp off
 *  it, a wheel or a wall of its box, keeps off half of the rest as well. */
export const lightOn = (around: number, lamp: number, free: number): number => 0.62 * around * (0.5 + 0.5 * free) + 0.5 * lamp * free;
