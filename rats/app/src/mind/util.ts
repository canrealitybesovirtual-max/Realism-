import { HOUR } from '../core/types';

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** Length of a vector. (`Math.hypot` makes garbage on every call.) */
export const len = (x: number, y: number, z = 0): number => Math.sqrt(x * x + y * y + z * z);
/** Smooth 0..1 between a and b. */
export const ramp = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Move x toward `to` with time constant tau. */
export const ease = (x: number, to: number, dt: number, tau: number): number => x + (to - x) * (1 - Math.exp(-dt / tau));
export const toward = (x: number, to: number, step: number): number => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));
/** Angle folded into -PI..PI. */
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export const hourOf = (bio: number): number => (bio / HOUR) % 24;
/**
 * How lively the body clock is, 0..1. Rats are up from dusk, busiest in the first hours of the dark and again before dawn,
 * and mostly asleep from mid-morning to late afternoon.
 */
export function liveliness(bio: number): number {
  const h = hourOf(bio),
    night = h < 12 ? 1 - ramp(h, 6, 9.5) : ramp(h, 15.5, 18.5);
  const dusk = Math.exp(-(((h < 12 ? h + 24 : h) - 20.5) ** 2) / 5),
    dawn = Math.exp(-((h - 5) ** 2) / 3);
  return clamp(0.12 + 0.6 * night + 0.28 * Math.max(dusk, dawn * 0.8));
}
