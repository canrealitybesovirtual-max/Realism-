import type { GameState, PlacedItem, Rat } from '../core/types';
import { BOTTLE_ML, BOWL_G } from './catalog';
import { nursing } from './family';
import { fittings, type Fittings } from './housing';
import { ageDays, ramp, SOLID_FOOD_DAY, WEANED_DAY } from './lifecycle';

/**
 * Pellets (g) a rat needs in a day: about 16 g for a 330 g adult (5 g per 100 g, PMC7158576), by metabolic size; nursing
 * roughly doubles it.
 */
export function foodPerDay(s: GameState, r: Rat): number {
  const d = ageDays(r, s.time.bio);
  if (d < SOLID_FOOD_DAY - 2) return 0;
  const growing = d < 70 ? 1.35 - 0.35 * ramp(d, 40, 70) : 1, solid = ramp(d, SOLID_FOOD_DAY - 2, WEANED_DAY + 4);
  return 16 * Math.pow(r.weight / 0.33, 0.7) * solid * growing * (r.pregnancy ? 1.15 : nursing(s, r) ? 1.9 : 1);
}
/** Water runs at about 10-12 ml per 100 g of rat, roughly twice the weight of dry food. */
export const waterPerDay = (food: number): number => food * 2;

const total = (items: readonly PlacedItem[]): number => { let n = 0; for (const i of items) n += i.amount; return n; };
/** Take up to `want` from several bowls or bottles; returns the share of it that was there. */
export function take(items: readonly PlacedItem[], want: number): number {
  if (want <= 0) return 1;
  let left = want;
  for (const i of items) {
    const x = Math.min(i.amount, left);
    i.amount -= x; left -= x;
    if (left <= 0) break;
  }
  return 1 - Math.max(0, left) / want;
}

/** Topping up from the cupboard. Shared by the refill command and the daily routine. */
export function fillBowl(s: GameState, bowl: PlacedItem): number {
  const stock = s.economy.stock['food'] ?? 0;
  if (stock <= 0) return 0;
  // Pellets that have sat for days are thrown out rather than buried, once there are fresh ones to replace them.
  if (bowl.wear > 0.6) bowl.amount = 0;
  const add = Math.min(BOWL_G - bowl.amount, stock);
  if (add > 0) { bowl.wear *= bowl.amount / (bowl.amount + add); bowl.amount += add; s.economy.stock['food'] = stock - add; }
  return add;
}
export function fillBottle(bottle: PlacedItem): void { bottle.amount = BOTTLE_ML; bottle.wear = 0; }

export interface Supplies { foodDay: number; waterDay: number; bowls: number; bottles: number }
/** What the cage gets through in a day, and what stands ready. */
export function supplies(s: GameState, f: Fittings = fittings(s), foodDay = 0): Supplies {
  if (!foodDay) for (const id in s.rats) foodDay += foodPerDay(s, s.rats[id]!);
  return { foodDay, waterDay: waterPerDay(foodDay), bowls: total(f.bowls), bottles: total(f.bottles) };
}
