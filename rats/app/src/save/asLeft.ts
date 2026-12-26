import type { GameState, PlacedItem, RatId, RatRuntime } from '../core/types';

/**
 * The home as it is to be kept. A ball that a rat is just carrying about is nowhere in the state: kept at that moment it would be gone for good, so in
 * what is kept it lies where the rat is.
 */
export function asLeft(s: GameState, rats: ReadonlyMap<RatId, RatRuntime>): GameState {
  const balls: PlacedItem[] = [];
  for (const { act, rat } of rats.values())
    if (act.holding === 'ball') {
      const [x, y, z] = rat.pos;
      balls.push({ id: `i${s.next + balls.length}`, kind: 'ball', zone: rat.where, x, y, z, yaw: 0, wear: 0, amount: 0, variant: 0 });
    }
  return balls.length ? { ...s, next: s.next + balls.length, items: [...s.items, ...balls] } : s;
}
