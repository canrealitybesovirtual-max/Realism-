import { LIVE_SPEED, type Bus, type GameState } from '../core/types';

/** How a stretch of time is lived. */
export interface Mode {
  /** Needs come from behaviour (minds); care only runs the body clock. */
  live: boolean;
  /** You are at home while days fly past: bowls are topped up from the cupboard and the cage is cleaned when due. */
  routine: boolean;
  /** Time away: nobody falls ill, dies, or gets worse than hungry. */
  safe: boolean;
}
export const LIVE: Mode = { live: true, routine: false, safe: false };
export const FAST: Mode = { live: false, routine: true, safe: false };
export const AWAY: Mode = { live: false, routine: false, safe: true };

/** Important moments bring fast time back to a pace you can act in. */
export function slow(s: GameState, bus: Bus, mode: Mode): void {
  if (mode.live || mode.safe || s.time.speed <= LIVE_SPEED) return;
  s.time.speed = LIVE_SPEED;
  bus.emit('changed', { what: 'time' });
}
